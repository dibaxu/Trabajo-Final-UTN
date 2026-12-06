import { readFile } from 'node:fs/promises';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Pool } from 'pg';
import { DatabaseService } from '../dist/infrastructure/database/database.service.js';
import { AuthRepository } from '../dist/modules/auth/auth.repository.js';
import { ProductsService } from '../dist/modules/products/products.service.js';
import { InventoryService } from '../dist/modules/inventory/inventory.service.js';
import { SalesService } from '../dist/modules/sales/sales.service.js';
import { CostsService } from '../dist/modules/costs/costs.service.js';
import { ExpensesService } from '../dist/modules/expenses/expenses.service.js';
import { ReportsService } from '../dist/modules/reports/reports.service.js';

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
const a = '11111111-1111-4111-8111-111111111111';
const b = '22222222-2222-4222-8222-222222222222';
const pending = '33333333-3333-4333-8333-333333333333';
const sid = '44444444-4444-4444-8444-444444444444';

describe.skipIf(!databaseUrl)(
  'Módulos de negocio en PostgreSQL real aislado',
  () => {
    let pool: Pool;
    let repository: AuthRepository;
    let products: ProductsService;
    let inventory: InventoryService;
    let sales: SalesService;
    let costs: CostsService;
    let expenses: ExpensesService;
    let reports: ReportsService;
    let ownsSchema = false;

    beforeAll(async () => {
      const url = new URL(databaseUrl!);
      if (
        !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
        url.pathname !== '/auth_test'
      ) {
        throw new Error(
          'Las pruebas requieren una base local vacía llamada auth_test.',
        );
      }
      pool = new Pool({ connectionString: databaseUrl });
      const existing = await pool.query(
        "SELECT to_regclass('public.profiles') AS profiles, to_regnamespace('auth') AS auth",
      );
      const publicObjects = await pool.query(`SELECT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
      UNION ALL SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
    ) AS present`);
      if (
        existing.rows[0].profiles ||
        existing.rows[0].auth ||
        publicObjects.rows[0].present
      )
        throw new Error('La base auth_test debe estar vacía.');
      ownsSchema = true;
      // Contrato mínimo de las tablas administradas por Supabase. No pretende simular su motor Auth.
      await pool.query(`CREATE SCHEMA auth;
      DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF; END $$;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, email text UNIQUE, email_confirmed_at timestamptz);
      CREATE TABLE auth.sessions (id uuid PRIMARY KEY, user_id uuid REFERENCES auth.users(id), not_after timestamptz);`);
      for (const file of [
        '20261009231732_schema_inicial.sql',
        '20261017211747_acceso_por_invitacion.sql',
        '20261117000442_catalogo_productos.sql',
        '20261121200218_inventario_movimientos.sql',
        '20261122133649_ventas_anulaciones_devoluciones.sql',
        '20261129020511_costos_estimaciones.sql',
        '20261206140124_gastos_operativos.sql',
      ]) {
        await pool.query(
          await readFile(
            new URL(`../supabase/migrations/${file}`, import.meta.url),
            'utf8',
          ),
        );
      }
      const database = new DatabaseService(pool);
      repository = new AuthRepository(database);
      inventory = new InventoryService(database);
      costs = new CostsService(database);
      products = new ProductsService(database, inventory, costs);
      sales = new SalesService(database, inventory, costs);
      expenses = new ExpensesService(database);
      reports = new ReportsService(database);
    });

    beforeEach(async () => {
      await pool.query(
        'TRUNCATE public.expenses, public.cost_estimates, public.cost_settings, public.sales, public.stock_movements, public.products, public.product_categories, public.profiles, auth.sessions, auth.users CASCADE',
      );
      await pool.query('UPDATE public.expense_categories SET is_active = true');
      await pool.query(
        `INSERT INTO auth.users VALUES ($1, 'a@example.com', now()), ($2, 'b@example.com', now()), ($3, 'pending@example.com', NULL)`,
        [a, b, pending],
      );
      await pool.query(
        `INSERT INTO public.profiles (id, role_id, display_name)
      SELECT u.id, r.id, u.email FROM auth.users u CROSS JOIN public.roles r
      WHERE r.code = 'ADMINISTRADOR' AND u.id IN ($1, $2)`,
        [a, b],
      );
    });

    it('provisiona solo el rol elegido por el servidor', async () => {
      await repository.provisionMember(pending, 'Persona', a);
      expect(await repository.findMember(pending)).toMatchObject({
        role: 'ADMINISTRADOR',
        isActive: true,
        emailConfirmed: false,
        invitedBy: a,
        displayName: 'Persona',
      });
    });

    it('un reintento no cambia el invitador, nombre ni estado del perfil', async () => {
      await repository.provisionMember(pending, 'Primero', a);
      await repository.provisionMember(pending, 'Segundo', b);
      expect(await repository.findMember(pending)).toMatchObject({
        displayName: 'Primero',
        invitedBy: a,
      });
      await repository.setStatus(a, pending, false);
      await expect(
        repository.provisionMember(pending, 'Segundo', b),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect((await repository.findMember(pending))?.isActive).toBe(false);
    });

    it('no crea perfiles en nombre de un administrador desactivado', async () => {
      await repository.setStatus(a, b, false);
      await expect(
        repository.provisionMember(pending, 'Persona', b),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(await repository.findMember(pending)).toBeUndefined();
    });

    it('comprueba la sesión, su usuario y su vencimiento y detecta la revocación', async () => {
      await pool.query(
        'INSERT INTO auth.sessions (id, user_id) VALUES ($1, $2)',
        [sid, a],
      );
      expect(await repository.isSessionActive(a, sid)).toBe(true);
      expect(await repository.isSessionActive(b, sid)).toBe(false);
      await pool.query(
        "UPDATE auth.sessions SET not_after = now() - interval '1 minute'",
      );
      expect(await repository.isSessionActive(a, sid)).toBe(false);
      await pool.query('DELETE FROM auth.sessions');
      expect(await repository.isSessionActive(a, sid)).toBe(false);
    });

    it('impide desactivar el propio acceso', async () => {
      await expect(repository.setStatus(a, a, false)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect((await repository.findMember(a))?.isActive).toBe(true);
    });

    it('conserva un administrador activo ante desactivaciones simultáneas', async () => {
      const results = await Promise.allSettled([
        repository.setStatus(a, b, false),
        repository.setStatus(b, a, false),
      ]);
      expect(
        results.filter((result) => result.status === 'fulfilled'),
      ).toHaveLength(1);
      expect(
        (await repository.listMembers()).filter((member) => member.isActive),
      ).toHaveLength(1);
    });

    it('permite reactivar explícitamente un perfil sin cambiar su identidad', async () => {
      await repository.setStatus(a, b, false);
      const result = await repository.setStatus(a, b, true);
      expect(result).toMatchObject({
        id: b,
        isActive: true,
        role: 'ADMINISTRADOR',
      });
    });

    it('mantiene RLS y los permisos bloqueados para clientes de la Data API', async () => {
      const rls = await pool.query(
        "SELECT relrowsecurity FROM pg_class WHERE oid = 'public.profiles'::regclass",
      );
      expect(rls.rows[0].relrowsecurity).toBe(true);
      const privilege = await pool.query(
        "SELECT has_table_privilege('authenticated', 'public.profiles', 'SELECT') AS allowed",
      );
      expect(privilege.rows[0].allowed).toBe(false);
    });

    it('persiste el catálogo, filtra por SKU y estado y conserva campos omitidos', async () => {
      const category = await products.createCategory({ name: 'Macetas' });
      const product = await products.createProduct(
        {
          name: 'Maceta geométrica',
          sku: 'MAC-01',
          categoryId: category.id,
          manualCost: 10.25,
        },
        a,
      );
      expect(product).toMatchObject({
        categoryName: 'Macetas',
        manualCost: 10.25,
        referenceSalePrice: 0,
        imageUrl: null,
        stock: 0,
      });
      await products.updateCategory(category.id, { isActive: false });
      const edited = await products.updateProduct(product.id, {
        categoryId: category.id,
        manualCost: null,
      });
      expect(edited).toMatchObject({ manualCost: null, sku: 'MAC-01' });
      await expect(
        products.createProduct({ name: 'Otra', categoryId: category.id }, a),
      ).rejects.toBeInstanceOf(BadRequestException);
      await products.setProductStatus(product.id, false);
      const matching = await products.listProducts({
        search: 'mac-01',
        categoryId: category.id,
        status: 'inactive',
      });
      expect(matching.map(({ id }) => id)).toEqual([product.id]);
      expect(await products.listProducts({ status: 'active' })).toEqual([]);
      expect(await products.getProduct(product.id)).toMatchObject({
        isActive: false,
      });
    });

    it('garantiza unicidad de categorías y SKU sin distinguir mayúsculas con escrituras simultáneas', async () => {
      const category = await products.createCategory({ name: 'Macetas' });
      await expect(
        products.createCategory({ name: 'macetas' }),
      ).rejects.toBeInstanceOf(ConflictException);
      const results = await Promise.allSettled([
        products.createProduct(
          { name: 'Primero', categoryId: category.id, sku: 'MAC-01' },
          a,
        ),
        products.createProduct(
          { name: 'Segundo', categoryId: category.id, sku: 'mac-01' },
          b,
        ),
      ]);
      expect(
        results.filter(({ status }) => status === 'fulfilled'),
      ).toHaveLength(1);
      expect(results).toContainEqual(
        expect.objectContaining({
          status: 'rejected',
          reason: expect.any(ConflictException),
        }),
      );
      expect(await products.listProducts({})).toHaveLength(1);
    });

    it('registra producción y ajustes conservando el saldo del catálogo y el historial', async () => {
      const category = await products.createCategory({ name: 'Macetas' });
      const product = await products.createProduct(
        { name: 'Maceta', sku: 'MAC', categoryId: category.id },
        a,
      );
      const empty = await products.createProduct(
        { name: 'Sin producir', categoryId: category.id },
        a,
      );
      expect(await inventory.listStock({ availability: 'out' })).toHaveLength(
        2,
      );
      expect(await inventory.getBalances([product.id, empty.id])).toEqual(
        new Map([
          [product.id, 0],
          [empty.id, 0],
        ]),
      );
      const production = await inventory.registerProduction(
        { productId: product.id, quantity: 10, note: ' Lote PLA ' },
        a,
      );
      expect(production).toMatchObject({
        stockBefore: 0,
        stockAfter: 10,
        movement: {
          productId: product.id,
          type: 'PRODUCCION',
          quantityDelta: 10,
          reason: 'Lote PLA',
          createdBy: a,
        },
      });
      const adjustment = await inventory.adjustStock(
        {
          productId: product.id,
          quantity: 2,
          direction: 'DECREASE',
          reason: 'Daños',
        },
        b,
      );
      expect(adjustment).toMatchObject({
        stockBefore: 10,
        stockAfter: 8,
        movement: { quantityDelta: -2 },
      });
      await inventory.adjustStock(
        {
          productId: product.id,
          quantity: 1,
          direction: 'INCREASE',
          reason: 'Conteo',
        },
        a,
      );
      expect(await products.getProduct(product.id)).toMatchObject({ stock: 9 });
      expect(
        (await products.listProducts({})).find(({ id }) => id === product.id)
          ?.stock,
      ).toBe(9);
      expect(
        await inventory.listStock({
          search: 'mac',
          categoryId: category.id,
          availability: 'available',
        }),
      ).toEqual([expect.objectContaining({ id: product.id, stock: 9 })]);
      expect(
        await inventory.listMovements({ productId: product.id }),
      ).toHaveLength(3);
      expect(
        await inventory.listMovements({ type: 'AJUSTE_NEGATIVO' }),
      ).toEqual([expect.objectContaining({ createdBy: b, quantityDelta: -2 })]);
      await products.setProductStatus(product.id, false);
      expect(await inventory.listStock({ availability: 'available' })).toEqual(
        [],
      );
      expect(
        await inventory.listMovements({ productId: product.id }),
      ).toHaveLength(3);
    });

    it('serializa reducciones simultáneas y revierte operaciones fallidas', async () => {
      const category = await products.createCategory({ name: 'Macetas' });
      const product = await products.createProduct(
        { name: 'Maceta', categoryId: category.id },
        a,
      );
      await inventory.registerProduction(
        { productId: product.id, quantity: 5 },
        a,
      );
      const input = {
        productId: product.id,
        quantity: 4,
        direction: 'DECREASE' as const,
        reason: 'Conteo',
      };
      const results = await Promise.allSettled([
        inventory.adjustStock(input, a),
        inventory.adjustStock(input, b),
      ]);
      expect(
        results.filter(({ status }) => status === 'fulfilled'),
      ).toHaveLength(1);
      expect(results).toContainEqual(
        expect.objectContaining({
          status: 'rejected',
          reason: expect.any(ConflictException),
        }),
      );
      expect((await products.getProduct(product.id)).stock).toBe(1);
      expect(await inventory.listMovements({})).toHaveLength(2);
      // La FK falla después del cálculo del saldo; la transacción debe revertirse.
      await expect(
        inventory.registerProduction(
          { productId: product.id, quantity: 10 },
          pending,
        ),
      ).rejects.toMatchObject({ code: '23503' });
      expect((await products.getProduct(product.id)).stock).toBe(1);
      expect(await inventory.listMovements({})).toHaveLength(2);
    });

    it('coordina producciones simultáneas y conserva saldos numéricos mayores que integer', async () => {
      const category = await products.createCategory({ name: 'Macetas' });
      const product = await products.createProduct(
        { name: 'Maceta', categoryId: category.id },
        a,
      );
      const results = await Promise.all([
        inventory.registerProduction(
          { productId: product.id, quantity: 2_147_483_647 },
          a,
        ),
        inventory.registerProduction({ productId: product.id, quantity: 1 }, b),
      ]);
      expect(
        results
          .map(({ stockAfter }) => stockAfter)
          .sort((x, y) => x - y)
          .at(-1),
      ).toBe(2_147_483_648);
      expect((await products.getProduct(product.id)).stock).toBe(2_147_483_648);
    });

    it('rechaza productos inexistentes e inactivos sin registrar movimientos', async () => {
      await expect(
        inventory.registerProduction(
          { productId: Number.MAX_SAFE_INTEGER, quantity: 1 },
          a,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      const category = await products.createCategory({ name: 'Macetas' });
      const product = await products.createProduct(
        { name: 'Maceta', categoryId: category.id, isActive: false },
        a,
      );
      await expect(
        inventory.registerProduction({ productId: product.id, quantity: 1 }, a),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        inventory.adjustStock(
          {
            productId: product.id,
            quantity: 1,
            direction: 'INCREASE',
            reason: 'Conteo',
          },
          a,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(await inventory.listMovements({})).toEqual([]);
    });

    it('filtra días completos de Buenos Aires y ordena empates por identificador', async () => {
      const category = await products.createCategory({ name: 'Macetas' });
      const product = await products.createProduct(
        { name: 'Maceta', categoryId: category.id },
        a,
      );
      await pool.query(
        `INSERT INTO public.stock_movements (product_id, movement_type, quantity_delta, occurred_at, created_by)
         SELECT $1, 'PRODUCCION', 1, instant::timestamptz, $2 FROM unnest(ARRAY[
           '2026-11-21T02:59:59.999Z', '2026-11-21T03:00:00Z',
           '2026-11-22T02:59:59.999Z', '2026-11-22T02:59:59.999Z', '2026-11-22T03:00:00Z'
         ]) AS instant`,
        [product.id, a],
      );
      const rows = await inventory.listMovements({
        from: '2026-11-21',
        to: '2026-11-21',
        productId: product.id,
      });
      expect(rows).toHaveLength(3);
      expect(rows[0].id).toBeGreaterThan(rows[1].id);
      expect(rows[2].occurredAt).toBe('2026-11-21T03:00:00.000Z');
      expect(
        await inventory.listMovements({ from: '2026-11-22' }),
      ).toHaveLength(1);
      expect(await inventory.listMovements({ to: '2026-11-20' })).toHaveLength(
        1,
      );
    });

    it('protege la tabla con RLS, permisos y restricciones de signo y motivo', async () => {
      const {
        rows: [rls],
      } = await pool.query(
        "SELECT relrowsecurity FROM pg_class WHERE oid = 'public.stock_movements'::regclass",
      );
      expect(rls.relrowsecurity).toBe(true);
      for (const role of ['anon', 'authenticated']) {
        const {
          rows: [privilege],
        } = await pool.query(
          "SELECT has_table_privilege($1, 'public.stock_movements', 'SELECT,INSERT,UPDATE,DELETE') AS allowed",
          [role],
        );
        expect(privilege.allowed).toBe(false);
      }
      const category = await products.createCategory({ name: 'Macetas' });
      const product = await products.createProduct(
        { name: 'Maceta', categoryId: category.id },
        a,
      );
      for (const [type, delta, reason] of [
        ['PRODUCCION', 0, null],
        ['PRODUCCION', -1, null],
        ['AJUSTE_NEGATIVO', 1, 'Conteo'],
        ['AJUSTE_POSITIVO', 1, null],
        ['AJUSTE_NEGATIVO', -1, ' '],
        ['VENTA', -1, 'Venta'],
      ]) {
        await expect(
          pool.query(
            'INSERT INTO public.stock_movements (product_id, movement_type, quantity_delta, reason, created_by) VALUES ($1, $2, $3, $4, $5)',
            [product.id, type, delta, reason, a],
          ),
        ).rejects.toMatchObject({ code: '23514' });
      }
      expect(await inventory.listMovements({})).toEqual([]);
    });

    async function stockedProduct(name = 'Maceta', stock = 10) {
      const category =
        (await products.listCategories())[0] ??
        (await products.createCategory({ name: 'Macetas' }));
      const product = await products.createProduct(
        { name, categoryId: category.id, manualCost: 500 },
        a,
      );
      await inventory.registerProduction(
        { productId: product.id, quantity: stock },
        a,
      );
      return product;
    }

    function saleItem(productId: number, quantity = 1) {
      return {
        productId,
        quantity,
        unitPrice: 0.3,
        unitCost: 0.1,
        costSource: 'MANUAL' as const,
      };
    }

    it('confirma ventas con centavos exactos, acumula duplicados y conserva el costo histórico', async () => {
      const product = await stockedProduct();
      const sale = await sales.create(
        {
          saleType: 'MINORISTA',
          items: [saleItem(product.id, 2), saleItem(product.id)],
        },
        a,
      );
      expect(sale).toMatchObject({
        status: 'CONFIRMADA',
        saleType: 'MINORISTA',
        totalAmount: 0.9,
        totalCost: 0.3,
        grossMargin: 0.6,
        units: 3,
        itemCount: 1,
        items: [
          expect.objectContaining({
            quantity: 3,
            costSource: 'MANUAL',
            unitCost: 0.1,
            costEstimateId: null,
          }),
        ],
      });
      expect((await products.getProduct(product.id)).stock).toBe(7);
      expect(await inventory.listMovements({ type: 'VENTA' })).toEqual([
        expect.objectContaining({
          saleId: sale.id,
          saleItemId: sale.items[0].id,
          returnId: null,
          quantityDelta: -3,
        }),
      ]);
      await products.updateProduct(product.id, { manualCost: 999 });
      expect((await sales.get(sale.id)).items[0].unitCost).toBe(0.1);
      expect(await sales.list({ saleType: 'MAYORISTA' })).toEqual([]);
      expect(
        await sales.list({ saleType: 'MINORISTA', status: 'CONFIRMADA' }),
      ).toHaveLength(1);
    });

    it('rechaza diferencias de precio o costo en duplicados, costos ausentes y totales fuera de rango', async () => {
      const product = await stockedProduct();
      for (const items of [
        [saleItem(product.id), { ...saleItem(product.id), unitCost: 0.2 }],
        [saleItem(product.id), { ...saleItem(product.id), unitPrice: 0.4 }],
        [
          {
            ...saleItem(product.id),
            quantity: 2_147_483_647,
            unitPrice: 9_999_999_999.99,
          },
        ],
      ]) {
        await expect(
          sales.create({ saleType: 'MINORISTA', items }, a),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
      expect(await sales.list({})).toEqual([]);
      expect((await products.getProduct(product.id)).stock).toBe(10);
    });

    it('revierte toda la venta si falta stock de un producto y detecta productos inactivos o inexistentes', async () => {
      const first = await stockedProduct('Primero', 5);
      const second = await stockedProduct('Segundo', 1);
      await expect(
        sales.create(
          {
            saleType: 'MAYORISTA',
            items: [saleItem(first.id), saleItem(second.id, 2)],
          },
          a,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(await sales.list({})).toEqual([]);
      expect((await products.getProduct(first.id)).stock).toBe(5);
      expect(await inventory.listMovements({ type: 'VENTA' })).toEqual([]);
      await products.setProductStatus(second.id, false);
      await expect(
        sales.create(
          { saleType: 'MINORISTA', items: [saleItem(second.id)] },
          a,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        sales.create(
          { saleType: 'MINORISTA', items: [saleItem(Number.MAX_SAFE_INTEGER)] },
          a,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('revierte cabecera, detalles y movimientos ante un fallo posterior a la escritura', async () => {
      const product = await stockedProduct();
      // El trigger de prueba provoca un fallo cuando los detalles ya se insertaron.
      await pool.query(`CREATE FUNCTION public.fail_sale_movement() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN IF NEW.movement_type = 'VENTA' THEN RAISE EXCEPTION 'Fallo de prueba'; END IF; RETURN NEW; END $$;
        CREATE TRIGGER fail_sale_movement BEFORE INSERT ON public.stock_movements
        FOR EACH ROW EXECUTE FUNCTION public.fail_sale_movement();`);
      try {
        await expect(
          sales.create(
            { saleType: 'MINORISTA', items: [saleItem(product.id)] },
            a,
          ),
        ).rejects.toMatchObject({ code: 'P0001' });
        expect(await sales.list({})).toEqual([]);
        expect((await products.getProduct(product.id)).stock).toBe(10);
        expect(
          (await pool.query('SELECT * FROM public.sale_items')).rows,
        ).toEqual([]);
      } finally {
        await pool.query(
          'DROP TRIGGER fail_sale_movement ON public.stock_movements; DROP FUNCTION public.fail_sale_movement()',
        );
      }
    });

    it('impide que ventas simultáneas consuman las mismas últimas unidades', async () => {
      const product = await stockedProduct('Última unidad', 1);
      const input = {
        saleType: 'MINORISTA' as const,
        items: [saleItem(product.id)],
      };
      const outcomes = await Promise.allSettled([
        sales.create(input, a),
        sales.create(input, b),
      ]);
      expect(
        outcomes.filter(({ status }) => status === 'fulfilled'),
      ).toHaveLength(1);
      expect(outcomes).toContainEqual(
        expect.objectContaining({
          status: 'rejected',
          reason: expect.any(ConflictException),
        }),
      );
      expect((await products.getProduct(product.id)).stock).toBe(0);
      expect(await sales.list({})).toHaveLength(1);
    });

    it('ordena los bloqueos en ventas simultáneas que seleccionan productos en orden inverso', async () => {
      const first = await stockedProduct('Primero', 2);
      const second = await stockedProduct('Segundo', 2);
      await Promise.all([
        sales.create(
          {
            saleType: 'MAYORISTA',
            items: [saleItem(first.id), saleItem(second.id)],
          },
          a,
        ),
        sales.create(
          {
            saleType: 'MINORISTA',
            items: [saleItem(second.id), saleItem(first.id)],
          },
          b,
        ),
      ]);
      expect((await products.getProduct(first.id)).stock).toBe(0);
      expect((await products.getProduct(second.id)).stock).toBe(0);
    });

    it('anula una sola vez y restituye productos desactivados conservando los importes', async () => {
      const product = await stockedProduct();
      const sale = await sales.create(
        { saleType: 'MAYORISTA', items: [saleItem(product.id, 3)] },
        a,
      );
      await products.setProductStatus(product.id, false);
      const cancelled = await sales.cancel(sale.id, 'Error de carga', b);
      expect(cancelled).toMatchObject({
        status: 'ANULADA',
        cancelledBy: b,
        cancellationReason: 'Error de carga',
        totalAmount: 0.9,
      });
      expect((await products.getProduct(product.id)).stock).toBe(10);
      await expect(
        sales.cancel(sale.id, 'Reintento', b),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        sales.createReturn(
          sale.id,
          {
            reason: 'Devolución',
            items: [{ saleItemId: sale.items[0].id, quantity: 1 }],
          },
          b,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(await inventory.listMovements({ type: 'ANULACION' })).toHaveLength(
        1,
      );
    });

    it('registra devoluciones parciales y totales, sin superar la venta ni permitir anularla', async () => {
      const product = await stockedProduct();
      const sale = await sales.create(
        { saleType: 'MINORISTA', items: [saleItem(product.id, 3)] },
        a,
      );
      const itemId = sale.items[0].id;
      const partial = await sales.createReturn(
        sale.id,
        {
          reason: 'Devolución parcial',
          items: [{ saleItemId: itemId, quantity: 1 }],
        },
        b,
      );
      expect(partial).toMatchObject({
        status: 'PARCIALMENTE_DEVUELTA',
        totalAmount: 0.9,
        items: [expect.objectContaining({ returnedQuantity: 1 })],
      });
      await expect(sales.cancel(sale.id, 'Error', b)).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(
        sales.createReturn(
          sale.id,
          { reason: 'Exceso', items: [{ saleItemId: itemId, quantity: 3 }] },
          b,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        sales.createReturn(
          sale.id,
          {
            reason: 'Ajeno',
            items: [{ saleItemId: Number.MAX_SAFE_INTEGER, quantity: 1 }],
          },
          b,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      const complete = await sales.createReturn(
        sale.id,
        {
          reason: 'Resto',
          items: [
            { saleItemId: itemId, quantity: 1 },
            { saleItemId: itemId, quantity: 1 },
          ],
        },
        b,
      );
      expect(complete.status).toBe('DEVUELTA');
      expect(complete.items[0].returnedQuantity).toBe(3);
      expect(complete.returns).toHaveLength(2);
      expect((await products.getProduct(product.id)).stock).toBe(10);
      expect(await inventory.listMovements({ type: 'DEVOLUCION' })).toEqual([
        expect.objectContaining({
          returnId: complete.returns[1].id,
          saleId: sale.id,
        }),
        expect.objectContaining({
          returnId: complete.returns[0].id,
          saleId: sale.id,
        }),
      ]);
    });

    it('serializa devoluciones y anulaciones simultáneas sin duplicar restituciones', async () => {
      const product = await stockedProduct('Última unidad', 1);
      const sale = await sales.create(
        { saleType: 'MINORISTA', items: [saleItem(product.id)] },
        a,
      );
      const outcomes = await Promise.allSettled([
        sales.cancel(sale.id, 'Error', a),
        sales.createReturn(
          sale.id,
          {
            reason: 'Devuelto',
            items: [{ saleItemId: sale.items[0].id, quantity: 1 }],
          },
          b,
        ),
      ]);
      expect(
        outcomes.filter(({ status }) => status === 'fulfilled'),
      ).toHaveLength(1);
      expect((await products.getProduct(product.id)).stock).toBe(1);
    });

    it('filtra ventas por días completos y conserva permisos RLS en las tablas nuevas', async () => {
      const product = await stockedProduct();
      const first = await sales.create(
        { saleType: 'MINORISTA', items: [saleItem(product.id)] },
        a,
      );
      const second = await sales.create(
        { saleType: 'MAYORISTA', items: [saleItem(product.id)] },
        b,
      );
      await pool.query(
        "UPDATE public.sales SET sold_at = '2026-11-22T02:59:59.999Z' WHERE id = $1",
        [first.id],
      );
      await pool.query(
        "UPDATE public.sales SET sold_at = '2026-11-22T03:00:00Z' WHERE id = $1",
        [second.id],
      );
      expect(
        (await sales.list({ from: '2026-11-22', to: '2026-11-22' })).map(
          ({ id }) => id,
        ),
      ).toEqual([second.id]);
      for (const table of [
        'sales',
        'sale_items',
        'sale_returns',
        'sale_return_items',
      ]) {
        const {
          rows: [row],
        } = await pool.query(
          "SELECT relrowsecurity, has_table_privilege('authenticated', oid, 'SELECT,INSERT,UPDATE,DELETE') AS allowed FROM pg_class WHERE oid = $1::regclass",
          [`public.${table}`],
        );
        expect(row).toMatchObject({ relrowsecurity: true, allowed: false });
      }
    });

    const rates = {
      filamentPricePerKg: 20000,
      electricityPricePerKwh: 100,
      wearCostPerHour: 50,
      laborCostPerHour: 4000,
    };

    it('elige tarifas vigentes por fecha e ID y conserva configuraciones futuras e históricas', async () => {
      expect(await costs.currentSetting()).toBeNull();
      const past = await costs.createSetting(
        { ...rates, effectiveFrom: '2020-01-01T00:00:00Z' },
        a,
      );
      const current = await costs.createSetting(
        {
          ...rates,
          filamentPricePerKg: 30000,
          effectiveFrom: past.effectiveFrom,
        },
        b,
      );
      const future = await costs.createSetting(
        { ...rates, effectiveFrom: '2099-01-01T00:00:00Z' },
        a,
      );
      expect((await costs.currentSetting())?.id).toBe(current.id);
      expect((await costs.listSettings()).map(({ id }) => id)).toEqual([
        future.id,
        current.id,
        past.id,
      ]);
      const preview = await costs.preview({
        params: { weightGrams: 100, filamentPricePerKg: 0 },
      });
      expect(preview).toMatchObject({
        costSettingId: current.id,
        params: { filamentPricePerKg: 0, kwhCost: 100 },
        result: { total: 0 },
      });
      expect(
        await costs.preview({ costSettingId: null, params: { extras: 1.005 } }),
      ).toMatchObject({
        costSettingId: null,
        params: { filamentPricePerKg: 0 },
        result: { total: 1.01 },
      });
      await expect(
        costs.preview({ costSettingId: Number.MAX_SAFE_INTEGER, params: {} }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('guarda la instantánea completa y permite cambiar la vigente sin alterar tarifas ni estimaciones históricas', async () => {
      const product = await stockedProduct();
      expect(await products.getProduct(product.id)).toMatchObject({
        currentCost: 500,
        currentEstimateId: null,
      });
      const setting = await costs.createSetting(rates, a);
      const first = await costs.createEstimate(
        {
          productId: product.id,
          params: {
            weightGrams: 100,
            printHours: 2,
            printMinutes: 30,
            powerWatts: 200,
            laborHours: 0.5,
            extras: 300,
          },
        },
        a,
      );
      expect(first).toMatchObject({
        costSettingId: setting.id,
        isCurrent: true,
        result: { total: 4475 },
      });
      const second = await costs.createEstimate(
        {
          productId: product.id,
          costSettingId: setting.id,
          params: { weightGrams: 100, filamentPricePerKg: 5000, extras: 1.005 },
        },
        b,
      );
      expect(second).toMatchObject({
        isCurrent: false,
        params: { extras: 1.005, filamentPricePerKg: 5000 },
        result: { total: 501.01, breakdown: { extras: 1.01 } },
      });
      await costs.createSetting({ ...rates, filamentPricePerKg: 99999 }, a);
      await costs.setCurrent(second.id);
      const history = await costs.listEstimates({ productId: product.id });
      expect(history.find(({ id }) => id === first.id)).toMatchObject({
        isCurrent: false,
        result: { total: 4475, suggestedPrices: first.result.suggestedPrices },
      });
      expect(await products.getProduct(product.id)).toMatchObject({
        currentCost: 501.01,
        currentEstimateId: second.id,
        manualCost: 500,
      });
      expect((await products.listProducts({}))[0]).toMatchObject({
        currentCost: 501.01,
        currentEstimateId: second.id,
      });
      expect(
        (await costs.listSettings()).find(({ id }) => id === setting.id)
          ?.filamentPricePerKg,
      ).toBe(20000);
      await costs.setCurrent(first.id);
      expect((await products.getProduct(product.id)).currentCost).toBe(4475);
      await expect(
        costs.setCurrent(Number.MAX_SAFE_INTEGER),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('serializa las primeras estimaciones y los cambios de vigencia simultáneos', async () => {
      const product = await stockedProduct();
      const [first, second] = await Promise.all([
        costs.createEstimate(
          {
            productId: product.id,
            costSettingId: null,
            params: { extras: 10 },
          },
          a,
        ),
        costs.createEstimate(
          {
            productId: product.id,
            costSettingId: null,
            params: { extras: 20 },
          },
          b,
        ),
      ]);
      expect([first, second].filter(({ isCurrent }) => isCurrent)).toHaveLength(
        1,
      );
      await Promise.all([
        costs.setCurrent(first.id),
        costs.setCurrent(second.id),
      ]);
      const history = await costs.listEstimates({ productId: product.id });
      expect(history.filter(({ isCurrent }) => isCurrent)).toHaveLength(1);
      const chosen = history.find(({ isCurrent }) => isCurrent)!;
      expect(await products.getProduct(product.id)).toMatchObject({
        currentEstimateId: chosen.id,
        currentCost: chosen.result.total,
      });
    });

    it('aplica estimaciones históricas en ventas y conserva costos tras cambiar la vigente', async () => {
      const product = await stockedProduct();
      const first = await costs.createEstimate(
        {
          productId: product.id,
          costSettingId: null,
          params: { extras: 1.005 },
        },
        a,
      );
      const second = await costs.createEstimate(
        { productId: product.id, costSettingId: null, params: { extras: 3 } },
        a,
      );
      await costs.setCurrent(second.id);
      const sale = await sales.create(
        {
          saleType: 'MINORISTA',
          items: [
            {
              productId: product.id,
              quantity: 2,
              unitPrice: 10,
              costSource: 'ESTIMACION',
              costEstimateId: first.id,
            },
          ],
        },
        a,
      );
      expect(sale).toMatchObject({
        totalCost: 2.02,
        grossMargin: 17.98,
        items: [
          expect.objectContaining({
            costSource: 'ESTIMACION',
            costEstimateId: first.id,
            unitCost: 1.01,
          }),
        ],
      });
      await costs.setCurrent(first.id);
      expect((await sales.get(sale.id)).items[0].unitCost).toBe(1.01);
      await sales.cancel(sale.id, 'Error de carga', b);
      expect((await sales.get(sale.id)).items[0].costEstimateId).toBe(first.id);
      expect((await products.getProduct(product.id)).stock).toBe(10);
    });

    it('rechaza estimaciones ajenas o inexistentes y datos de costo incompatibles sin consumir stock', async () => {
      const product = await stockedProduct('Primero');
      const other = await stockedProduct('Segundo');
      const estimate = await costs.createEstimate(
        { productId: product.id, params: { extras: 10 }, costSettingId: null },
        a,
      );
      for (const item of [
        {
          productId: other.id,
          quantity: 1,
          unitPrice: 20,
          costSource: 'ESTIMACION' as const,
          costEstimateId: estimate.id,
        },
        {
          productId: product.id,
          quantity: 1,
          unitPrice: 20,
          costSource: 'ESTIMACION' as const,
          costEstimateId: Number.MAX_SAFE_INTEGER,
        },
        {
          productId: product.id,
          quantity: 1,
          unitPrice: 20,
          costSource: 'ESTIMACION' as const,
          costEstimateId: estimate.id,
          unitCost: 0,
        },
        { ...saleItem(product.id), costEstimateId: estimate.id },
      ]) {
        await expect(
          sales.create({ saleType: 'MINORISTA', items: [item] }, a),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
      expect(await sales.list({})).toEqual([]);
      expect((await products.getProduct(product.id)).stock).toBe(10);
      await expect(
        costs.createEstimate(
          { productId: Number.MAX_SAFE_INTEGER, params: {} },
          a,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('protege la vigencia única, RLS y la relación entre estimación y producto en la base', async () => {
      const product = await stockedProduct('Primero');
      const other = await stockedProduct('Segundo');
      const first = await costs.createEstimate(
        { productId: product.id, costSettingId: null, params: {} },
        a,
      );
      const second = await costs.createEstimate(
        { productId: product.id, costSettingId: null, params: {} },
        a,
      );
      await expect(
        pool.query(
          'UPDATE public.cost_estimates SET is_current = true WHERE id = $1',
          [second.id],
        ),
      ).rejects.toMatchObject({ code: '23505' });
      const sale = await sales.create(
        { saleType: 'MINORISTA', items: [saleItem(other.id)] },
        a,
      );
      await expect(
        pool.query(
          "UPDATE public.sale_items SET cost_source = 'ESTIMACION', cost_estimate_id = $1 WHERE id = $2",
          [first.id, sale.items[0].id],
        ),
      ).rejects.toMatchObject({ code: '23503' });
      for (const table of ['cost_settings', 'cost_estimates']) {
        const {
          rows: [row],
        } = await pool.query(
          "SELECT relrowsecurity, has_table_privilege('authenticated', oid, 'SELECT,INSERT,UPDATE,DELETE') AS allowed FROM pg_class WHERE oid = $1::regclass",
          [`public.${table}`],
        );
        expect(row).toMatchObject({ relrowsecurity: true, allowed: false });
      }
    });

    async function expenseCategory(name = 'Insumos') {
      return (await expenses.listCategories()).find(
        (category) => category.name === name,
      )!;
    }

    it('registra las cinco categorías iniciales y conserva fechas e importes al editar parcialmente', async () => {
      expect(
        (await expenses.listCategories()).map(({ name }) => name).sort(),
      ).toEqual(['Feria', 'Insumos', 'Otros', 'Servicios', 'Transporte']);
      const category = await expenseCategory('Transporte');
      const created = await expenses.create(
        {
          categoryId: category.id,
          incurredOn: '2026-12-06',
          amount: 1500.5,
          description: ' Traslado a feria ',
        },
        a,
      );
      expect(created).toMatchObject({
        categoryName: 'Transporte',
        incurredOn: '2026-12-06',
        amount: 1500.5,
        description: 'Traslado a feria',
        status: 'ACTIVO',
        createdBy: a,
        voidedAt: null,
        voidedBy: null,
        voidedByName: null,
      });
      const edited = await expenses.update(created.id, { amount: 0.01 });
      expect(edited).toMatchObject({
        incurredOn: created.incurredOn,
        description: created.description,
        amount: 0.01,
        createdBy: a,
        createdAt: created.createdAt,
      });
      await expenses.update(created.id, { description: null });
      expect((await expenses.get(created.id)).description).toBeNull();
      await expenses.update(created.id, { amount: 9_999_999_999.99 });
      expect((await expenses.get(created.id)).amount).toBe(9_999_999_999.99);
      await expect(expenses.update(created.id, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('filtra fechas de calendario inclusivas, categoría y estado y ordena por fecha e ID', async () => {
      const category = await expenseCategory();
      const other = await expenseCategory('Otros');
      await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-05', amount: 10 },
        a,
      );
      const first = await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 20 },
        a,
      );
      const second = await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 30 },
        b,
      );
      const third = await expenses.create(
        { categoryId: other.id, incurredOn: '2026-12-06', amount: 40 },
        a,
      );
      await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-07', amount: 50 },
        a,
      );
      await expenses.void(first.id, b);
      expect(
        (await expenses.list({ from: '2026-12-06', to: '2026-12-06' })).map(
          ({ id }) => id,
        ),
      ).toEqual([third.id, second.id, first.id]);
      expect(
        (
          await expenses.list({
            from: '2026-12-06',
            to: '2026-12-06',
            categoryId: category.id,
            status: 'ACTIVO',
          })
        ).map(({ id }) => id),
      ).toEqual([second.id]);
      expect(
        (await expenses.list({ status: 'ANULADO' })).map(({ id }) => id),
      ).toEqual([first.id]);
      expect(await expenses.list({ from: '2027-01-01' })).toEqual([]);
      await expect(
        expenses.list({ from: '2026-12-07', to: '2026-12-06' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await pool.query("SET TIME ZONE 'Pacific/Auckland'");
      try {
        expect((await expenses.get(second.id)).incurredOn).toBe('2026-12-06');
      } finally {
        await pool.query("SET TIME ZONE 'America/Argentina/Buenos_Aires'");
      }
    });

    it('mantiene categorías históricas inactivas y valida las nuevas asignaciones', async () => {
      const category = await expenseCategory();
      const other = await expenseCategory('Otros');
      const created = await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 10 },
        a,
      );
      await pool.query(
        'UPDATE public.expense_categories SET is_active = false WHERE id = ANY($1::bigint[])',
        [[category.id, other.id]],
      );
      expect(
        (
          await expenses.update(created.id, {
            categoryId: category.id,
            description: 'Actualizado',
          })
        ).categoryId,
      ).toBe(category.id);
      await expect(
        expenses.create(
          { categoryId: category.id, incurredOn: '2026-12-06', amount: 10 },
          a,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        expenses.update(created.id, { categoryId: other.id }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        expenses.create(
          {
            categoryId: Number.MAX_SAFE_INTEGER,
            incurredOn: '2026-12-06',
            amount: 10,
          },
          a,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect((await expenses.list({}))[0].categoryName).toBe(category.name);
    });

    it('anula conservando los datos originales y bloquea las modificaciones posteriores', async () => {
      const category = await expenseCategory();
      const created = await expenses.create(
        {
          categoryId: category.id,
          incurredOn: '2026-12-06',
          amount: 100.01,
          description: 'Compra',
        },
        a,
      );
      const voided = await expenses.void(created.id, b);
      expect(voided).toMatchObject({
        status: 'ANULADO',
        voidedBy: b,
        createdBy: a,
        createdAt: created.createdAt,
        amount: 100.01,
        description: 'Compra',
        incurredOn: '2026-12-06',
      });
      expect(Number.isFinite(Date.parse(voided.voidedAt!))).toBe(true);
      await expect(expenses.void(created.id, a)).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(
        expenses.update(created.id, { amount: 200 }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(await expenses.list({ status: 'ACTIVO' })).toEqual([]);
      expect(await expenses.get(created.id)).toEqual(voided);
    });

    it('serializa anulaciones simultáneas y coordina edición con anulación', async () => {
      const category = await expenseCategory();
      const created = await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 10 },
        a,
      );
      const outcomes = await Promise.allSettled([
        expenses.void(created.id, a),
        expenses.void(created.id, b),
      ]);
      expect(
        outcomes.filter(({ status }) => status === 'fulfilled'),
      ).toHaveLength(1);
      expect(outcomes).toContainEqual(
        expect.objectContaining({
          status: 'rejected',
          reason: expect.any(ConflictException),
        }),
      );
      const next = await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 10 },
        a,
      );
      const edits = await Promise.allSettled([
        expenses.update(next.id, { amount: 20 }),
        expenses.void(next.id, b),
      ]);
      expect(edits[1].status).toBe('fulfilled');
      const final = await expenses.get(next.id);
      expect(final).toMatchObject({ status: 'ANULADO', voidedBy: b });
      expect([10, 20]).toContain(final.amount);
      await expect(
        expenses.update(next.id, { amount: 30 }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect((await expenses.get(next.id)).amount).toBe(final.amount);
    });

    it('revierte escrituras fallidas y devuelve 404 para gastos inexistentes', async () => {
      const category = await expenseCategory();
      const created = await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 10 },
        a,
      );
      await expect(expenses.void(created.id, pending)).rejects.toMatchObject({
        code: '23503',
      });
      expect(await expenses.get(created.id)).toMatchObject({
        status: 'ACTIVO',
        voidedBy: null,
        voidedAt: null,
      });
      await expect(
        expenses.create(
          { categoryId: category.id, incurredOn: '2026-12-06', amount: 10 },
          pending,
        ),
      ).rejects.toMatchObject({ code: '23503' });
      expect(await expenses.list({})).toHaveLength(1);
      await expect(
        expenses.get(Number.MAX_SAFE_INTEGER),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        expenses.update(Number.MAX_SAFE_INTEGER, { amount: 1 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        expenses.void(Number.MAX_SAFE_INTEGER, a),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('protege gastos con RLS y restricciones de importe y estado', async () => {
      for (const table of ['expenses', 'expense_categories']) {
        const {
          rows: [row],
        } = await pool.query(
          "SELECT relrowsecurity, has_table_privilege('anon', oid, 'SELECT,INSERT,UPDATE,DELETE') AS anon, has_table_privilege('authenticated', oid, 'SELECT,INSERT,UPDATE,DELETE') AS authenticated FROM pg_class WHERE oid = $1::regclass",
          [`public.${table}`],
        );
        expect(row).toMatchObject({
          relrowsecurity: true,
          anon: false,
          authenticated: false,
        });
      }
      const category = await expenseCategory();
      await expect(
        pool.query(
          "INSERT INTO public.expenses (category_id, incurred_on, amount, created_by) VALUES ($1, '2026-12-06', 0, $2)",
          [category.id, a],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      const created = await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 10 },
        a,
      );
      await expect(
        pool.query(
          "UPDATE public.expenses SET status = 'ANULADO' WHERE id = $1",
          [created.id],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      expect((await expenses.get(created.id)).status).toBe('ACTIVO');
    });

    const december = { from: '2026-12-01', to: '2026-12-31' };

    async function datedSale(
      type: 'MAYORISTA' | 'MINORISTA',
      items: {
        productId: number;
        quantity: number;
        unitPrice: number;
        unitCost: number;
        costSource: 'MANUAL';
      }[],
      date = '2026-12-06T15:00:00Z',
    ) {
      const sale = await sales.create({ saleType: type, items }, a);
      await pool.query('UPDATE public.sales SET sold_at = $2 WHERE id = $1', [
        sale.id,
        date,
      ]);
      return sale;
    }

    it('devuelve reportes vacíos con ambos tipos y todos los indicadores en cero', async () => {
      expect(await reports.summary(december)).toMatchObject({
        ...december,
        saleType: null,
        revenue: 0,
        cogs: 0,
        grossMargin: 0,
        units: 0,
        salesCount: 0,
        expenses: 0,
        netResult: 0,
        byProduct: [],
        expensesByCategory: [],
        byType: {
          MAYORISTA: { salesCount: 0, revenue: 0 },
          MINORISTA: { salesCount: 0, revenue: 0 },
        },
      });
    });

    it('concilia ventas, devoluciones, anulaciones y gastos con los desgloses', async () => {
      const first = await stockedProduct('Llaveros', 20);
      const second = await stockedProduct('Macetas', 20);
      const wholesale = await datedSale('MAYORISTA', [
        { ...saleItem(first.id, 4), unitPrice: 10, unitCost: 4 },
        { ...saleItem(second.id, 2), unitPrice: 20, unitCost: 5 },
      ]);
      await datedSale('MINORISTA', [
        { ...saleItem(first.id, 3), unitPrice: 12, unitCost: 4 },
      ]);
      const cancelled = await datedSale('MINORISTA', [
        { ...saleItem(second.id), unitPrice: 99, unitCost: 10 },
      ]);
      await sales.cancel(cancelled.id, 'Error', b);
      const fullyReturned = await datedSale('MINORISTA', [
        { ...saleItem(second.id, 2), unitPrice: 30, unitCost: 7 },
      ]);
      await sales.createReturn(
        fullyReturned.id,
        {
          reason: 'Devolución total',
          items: [{ saleItemId: fullyReturned.items[0].id, quantity: 2 }],
        },
        b,
      );
      const firstItemId = wholesale.items.find(
        ({ productId }) => productId === first.id,
      )!.id;
      await sales.createReturn(
        wholesale.id,
        {
          reason: 'Primera devolución',
          items: [{ saleItemId: firstItemId, quantity: 1 }],
        },
        b,
      );
      await sales.createReturn(
        wholesale.id,
        {
          reason: 'Segunda devolución',
          items: [{ saleItemId: firstItemId, quantity: 1 }],
        },
        b,
      );
      const transport = await expenseCategory('Transporte');
      const fair = await expenseCategory('Feria');
      for (const amount of [5, 2])
        await expenses.create(
          { categoryId: transport.id, incurredOn: '2026-12-06', amount },
          a,
        );
      await expenses.create(
        { categoryId: fair.id, incurredOn: '2026-12-06', amount: 8 },
        a,
      );
      const voided = await expenses.create(
        { categoryId: transport.id, incurredOn: '2026-12-06', amount: 99 },
        a,
      );
      await expenses.void(voided.id, b);
      await products.setProductStatus(first.id, false);
      await products.setProductStatus(second.id, false);
      await pool.query(
        'UPDATE public.expense_categories SET is_active = false WHERE id = $1',
        [transport.id],
      );
      const report = await reports.summary(december);
      expect(report).toMatchObject({
        revenue: 96,
        cogs: 30,
        grossMargin: 66,
        units: 7,
        salesCount: 3,
        expenses: 15,
        netResult: 51,
        byType: {
          MAYORISTA: {
            revenue: 60,
            cogs: 18,
            grossMargin: 42,
            units: 4,
            salesCount: 1,
          },
          MINORISTA: {
            revenue: 36,
            cogs: 12,
            grossMargin: 24,
            units: 3,
            salesCount: 2,
          },
        },
        byProduct: [
          {
            productId: first.id,
            productName: 'Llaveros',
            units: 5,
            revenue: 56,
            cogs: 20,
            grossMargin: 36,
          },
          {
            productId: second.id,
            productName: 'Macetas',
            units: 2,
            revenue: 40,
            cogs: 10,
            grossMargin: 30,
          },
        ],
        expensesByCategory: [
          { name: 'Feria', amount: 8 },
          { name: 'Transporte', amount: 7 },
        ],
      });
      const recordedSales = (await sales.list(december)).filter(
        ({ status }) => status !== 'ANULADA',
      );
      expect(report.salesCount).toBe(recordedSales.length);
      const netRevenue = recordedSales
        .flatMap(({ items }) => items)
        .reduce(
          (sum, item) =>
            sum + (item.quantity - item.returnedQuantity) * item.unitPrice,
          0,
        );
      expect(report.revenue).toBe(netRevenue);
      const activeExpenses = await expenses.list({
        ...december,
        status: 'ACTIVO',
      });
      expect(report.expenses).toBe(
        activeExpenses.reduce((sum, item) => sum + item.amount, 0),
      );
      expect(
        report.byProduct.reduce((sum, product) => sum + product.revenue, 0),
      ).toBe(report.revenue);
    });

    it('calcula pérdidas y refleja modificaciones y anulaciones de gastos', async () => {
      const category = await expenseCategory();
      const expense = await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 10.25 },
        a,
      );
      expect(await reports.summary(december)).toMatchObject({
        revenue: 0,
        cogs: 0,
        grossMargin: 0,
        expenses: 10.25,
        netResult: -10.25,
      });
      await expenses.update(expense.id, { amount: 20.1 });
      expect((await reports.summary(december)).netResult).toBe(-20.1);
      await expenses.void(expense.id, b);
      expect(await reports.summary(december)).toMatchObject({
        expenses: 0,
        netResult: 0,
        expensesByCategory: [],
      });
    });

    it('aplica los límites inclusivos de Buenos Aires y las fechas de gastos sin desplazarlas', async () => {
      const product = await stockedProduct();
      for (const date of [
        '2026-12-01T02:59:59.999Z',
        '2026-12-01T03:00:00Z',
        '2027-01-01T02:59:59.999Z',
        '2027-01-01T03:00:00Z',
      ])
        await datedSale(
          'MAYORISTA',
          [{ ...saleItem(product.id), unitPrice: 10, unitCost: 4 }],
          date,
        );
      const category = await expenseCategory();
      for (const [date, amount] of [
        ['2026-11-30', 100],
        ['2026-12-01', 1],
        ['2026-12-31', 2],
        ['2027-01-01', 100],
      ] as const)
        await expenses.create(
          { categoryId: category.id, incurredOn: date, amount },
          a,
        );
      expect(await reports.summary(december)).toMatchObject({
        revenue: 20,
        cogs: 8,
        units: 2,
        salesCount: 2,
        expenses: 3,
        netResult: 9,
      });
    });

    it('imputa devoluciones posteriores al período de la venta original', async () => {
      const product = await stockedProduct();
      const sale = await datedSale(
        'MINORISTA',
        [{ ...saleItem(product.id, 3), unitPrice: 10, unitCost: 4 }],
        '2026-11-10T15:00:00Z',
      );
      await sales.createReturn(
        sale.id,
        {
          reason: 'Devolución posterior',
          items: [{ saleItemId: sale.items[0].id, quantity: 1 }],
        },
        b,
      );
      await pool.query(
        "UPDATE public.sale_returns SET returned_at = '2026-12-15T15:00:00Z' WHERE sale_id = $1",
        [sale.id],
      );
      const november = { from: '2026-11-01', to: '2026-11-30' };
      expect(await reports.summary(november)).toMatchObject({
        revenue: 20,
        cogs: 8,
        units: 2,
        salesCount: 1,
      });
      expect(await reports.summary(december)).toMatchObject({
        revenue: 0,
        cogs: 0,
        units: 0,
        salesCount: 0,
      });
      await sales.createReturn(
        sale.id,
        {
          reason: 'Devolución restante',
          items: [{ saleItemId: sale.items[0].id, quantity: 2 }],
        },
        b,
      );
      expect(await reports.summary(november)).toMatchObject({
        revenue: 0,
        cogs: 0,
        units: 0,
        salesCount: 1,
        byProduct: [],
      });
    });

    it('filtra ventas por tipo y conserva los gastos globales del período', async () => {
      const first = await stockedProduct('Primero');
      const second = await stockedProduct('Segundo');
      await datedSale('MAYORISTA', [
        { ...saleItem(first.id), unitPrice: 10, unitCost: 4 },
      ]);
      await datedSale('MINORISTA', [
        { ...saleItem(second.id), unitPrice: 20, unitCost: 5 },
      ]);
      const category = await expenseCategory();
      await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 3 },
        a,
      );
      const report = await reports.summary({
        ...december,
        saleType: 'MAYORISTA',
      });
      expect(report).toMatchObject({
        saleType: 'MAYORISTA',
        revenue: 10,
        cogs: 4,
        expenses: 3,
        netResult: 3,
        salesCount: 1,
        byType: {
          MAYORISTA: { salesCount: 1 },
          MINORISTA: { salesCount: 0, revenue: 0 },
        },
      });
      expect(report.byProduct.map(({ productId }) => productId)).toEqual([
        first.id,
      ]);
    });

    it('conserva centavos al conciliar tipos, productos y gastos', async () => {
      const product = await stockedProduct();
      await datedSale('MAYORISTA', [
        { ...saleItem(product.id), unitPrice: 0.1, unitCost: 0.05 },
      ]);
      await datedSale('MINORISTA', [
        { ...saleItem(product.id), unitPrice: 0.2, unitCost: 0.1 },
      ]);
      const category = await expenseCategory();
      await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 0.4 },
        a,
      );
      expect(await reports.summary(december)).toMatchObject({
        revenue: 0.3,
        cogs: 0.15,
        grossMargin: 0.15,
        expenses: 0.4,
        netResult: -0.25,
        byProduct: [{ revenue: 0.3, cogs: 0.15, grossMargin: 0.15 }],
      });
    });

    it('consulta datos confirmados sin bloquearse ante cambios pendientes de otras transacciones', async () => {
      const product = await stockedProduct();
      const sale = await datedSale('MINORISTA', [
        { ...saleItem(product.id), unitPrice: 10, unitCost: 4 },
      ]);
      const category = await expenseCategory();
      const expense = await expenses.create(
        { categoryId: category.id, incurredOn: '2026-12-06', amount: 2 },
        a,
      );
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          "UPDATE public.sales SET status = 'ANULADA', cancelled_by = $2, cancelled_at = now(), cancellation_reason = 'Pendiente' WHERE id = $1",
          [sale.id, b],
        );
        await client.query(
          'UPDATE public.expenses SET amount = 200 WHERE id = $1',
          [expense.id],
        );
        expect(await reports.summary(december)).toMatchObject({
          revenue: 10,
          cogs: 4,
          expenses: 2,
          netResult: 4,
        });
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    });

    afterAll(async () => {
      if (ownsSchema)
        await pool.query(
          'DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA auth CASCADE',
        );
      if (pool) await pool.end();
    });
  },
);
