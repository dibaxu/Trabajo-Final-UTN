import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { configureApp } from '../dist/config/configure-app.js';
import { DATABASE_POOL } from '../dist/infrastructure/database/database.provider.js';
import { AuthService } from '../dist/modules/auth/auth.service.js';

describe('Reportes y dashboard por HTTP', () => {
  let app: INestApplication;
  const empty = { by_type: [], by_product: [], expenses_by_category: [] };
  const query = vi.fn();
  const paths = ['/api/reports/dashboard', '/api/reports/summary'];

  beforeAll(async () => {
    query.mockResolvedValue({ rows: [empty] });
    for (const [name, value] of Object.entries({
      NODE_ENV: 'test',
      PORT: '3000',
      FRONTEND_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://test:test@127.0.0.1:1/test',
      DATABASE_SSL: 'false',
      DATABASE_CA_PATH: '',
      DATABASE_POOL_MAX: '1',
      SUPABASE_URL: 'http://127.0.0.1:1',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      SUPABASE_SECRET_KEY: 'sb_secret_test',
    }))
      vi.stubEnv(name, value);
    const { AppModule } = await import('../dist/app.module.js');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DATABASE_POOL)
      .useValue({ query, on: vi.fn(), end: vi.fn(async () => undefined) })
      .overrideProvider(AuthService)
      .useValue({
        authenticate: vi.fn(async (token: string) => ({
          id: '11111111-1111-4111-8111-111111111111',
          role: token === 'admin' ? 'ADMINISTRADOR' : 'OPERADOR',
        })),
      })
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => vi.clearAllMocks());

  it('requiere una sesión de administrador en ambas rutas', async () => {
    for (const path of paths) {
      await request(app.getHttpServer()).get(path).expect(401);
      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', 'Bearer operador')
        .expect(403);
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('rechaza fechas inválidas, rangos invertidos y filtros desconocidos', async () => {
    for (const path of paths) {
      for (const filter of [
        'from=2026-02-30',
        'to=0000-01-01',
        'from=2026-12-01T00:00:00Z',
        'from=2026-12-31&to=2026-12-01',
        'saleType=OTRO',
        'unknown=true',
      ]) {
        await request(app.getHttpServer())
          .get(`${path}?${filter}`)
          .set('Authorization', 'Bearer admin')
          .expect(400);
      }
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('publica el mismo resumen completo en dashboard y summary con una consulta por solicitud', async () => {
    const responses = [];
    for (const path of paths) {
      const response = await request(app.getHttpServer())
        .get(`${path}?from=2026-12-01&to=2026-12-31`)
        .set('Authorization', 'Bearer admin')
        .expect(200)
        .expect('Cache-Control', 'no-store');
      responses.push(response.body);
    }
    expect(responses[0]).toEqual(responses[1]);
    expect(responses[0]).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
      saleType: null,
      revenue: 0,
      cogs: 0,
      grossMargin: 0,
      expenses: 0,
      netResult: 0,
      salesCount: 0,
      units: 0,
      byType: {
        MAYORISTA: { salesCount: 0, revenue: 0 },
        MINORISTA: { salesCount: 0, revenue: 0 },
      },
      byProduct: [],
      expensesByCategory: [],
    });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenLastCalledWith(expect.any(String), [
      '2026-12-01',
      '2026-12-31',
      null,
    ]);
  });

  it('transmite el tipo de venta y devuelve desgloses numéricos', async () => {
    query.mockResolvedValueOnce({
      rows: [
        {
          by_type: [
            {
              saleType: 'MAYORISTA',
              revenue: '20.00',
              cogs: '4.00',
              units: '2',
              salesCount: '1',
            },
          ],
          by_product: [
            {
              productId: '1',
              productName: 'Pieza',
              units: '2',
              revenue: '20.00',
              cogs: '4.00',
            },
          ],
          expenses_by_category: [{ name: 'Otros', amount: '10.00' }],
        },
      ],
    });
    const { body } = await request(app.getHttpServer())
      .get(
        '/api/reports/summary?from=2026-12-01&to=2026-12-31&saleType=MAYORISTA',
      )
      .set('Authorization', 'Bearer admin')
      .expect(200);
    expect(query).toHaveBeenCalledWith(expect.any(String), [
      '2026-12-01',
      '2026-12-31',
      'MAYORISTA',
    ]);
    expect(body).toMatchObject({
      saleType: 'MAYORISTA',
      revenue: 20,
      cogs: 4,
      grossMargin: 16,
      expenses: 10,
      netResult: 6,
      units: 2,
      salesCount: 1,
      byProduct: [
        {
          productId: 1,
          productName: 'Pieza',
          units: 2,
          revenue: 20,
          cogs: 4,
          grossMargin: 16,
        },
      ],
      byType: { MAYORISTA: { salesCount: 1 }, MINORISTA: { salesCount: 0 } },
    });
  });

  afterAll(async () => {
    if (app) await app.close();
    vi.unstubAllEnvs();
  });
});
