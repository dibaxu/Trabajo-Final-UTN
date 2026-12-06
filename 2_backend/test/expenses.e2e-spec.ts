import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { configureApp } from '../dist/config/configure-app.js';
import { DATABASE_POOL } from '../dist/infrastructure/database/database.provider.js';
import { AuthService } from '../dist/modules/auth/auth.service.js';
import { ExpensesService } from '../dist/modules/expenses/expenses.service.js';

const actorId = '11111111-1111-4111-8111-111111111111';
const expense = {
  id: 1,
  categoryId: 3,
  categoryName: 'Transporte',
  incurredOn: '2026-12-06',
  amount: 1500.5,
  description: 'Traslado',
  status: 'ACTIVO',
  createdBy: actorId,
  createdByName: 'Pedro',
  voidedBy: null,
  voidedByName: null,
  voidedAt: null,
  createdAt: '2026-12-06T15:00:00.000Z',
  updatedAt: '2026-12-06T15:00:00.000Z',
};

describe('Gastos por HTTP', () => {
  let app: INestApplication;
  const expenses = {
    listCategories: vi.fn(async () => [
      { id: 3, name: 'Transporte', isActive: true },
    ]),
    list: vi.fn(async () => [expense]),
    get: vi.fn(async () => expense),
    create: vi.fn(async () => expense),
    update: vi.fn(async () => ({ ...expense, description: null })),
    void: vi.fn(async () => ({
      ...expense,
      status: 'ANULADO',
      voidedBy: actorId,
      voidedByName: 'Pedro',
      voidedAt: '2026-12-06T16:00:00.000Z',
    })),
  };

  beforeAll(async () => {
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
      .useValue({
        query: vi.fn(async () => ({ rows: [] })),
        on: vi.fn(),
        end: vi.fn(async () => undefined),
      })
      .overrideProvider(AuthService)
      .useValue({
        authenticate: vi.fn(async (token: string) => ({
          id: actorId,
          role: token === 'admin' ? 'ADMINISTRADOR' : 'OPERADOR',
        })),
      })
      .overrideProvider(ExpensesService)
      .useValue(expenses)
      .compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => vi.clearAllMocks());

  it('requiere administrador en todas las operaciones', async () => {
    for (const path of [
      '/api/expense-categories',
      '/api/expenses',
      '/api/expenses/1',
    ]) {
      await request(app.getHttpServer()).get(path).expect(401);
      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', 'Bearer operador')
        .expect(403);
    }
    await request(app.getHttpServer())
      .post('/api/expenses')
      .set('Authorization', 'Bearer operador')
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .patch('/api/expenses/1')
      .set('Authorization', 'Bearer operador')
      .send({ amount: 1 })
      .expect(403);
    await request(app.getHttpServer())
      .post('/api/expenses/1/void')
      .set('Authorization', 'Bearer operador')
      .expect(403);
    expect(expenses.create).not.toHaveBeenCalled();
    expect(expenses.update).not.toHaveBeenCalled();
    expect(expenses.void).not.toHaveBeenCalled();
  });

  it('valida fechas, importes y datos reservados del servidor', async () => {
    const input = { categoryId: 3, incurredOn: '2026-12-06', amount: 10 };
    for (const patch of [
      { categoryId: 0 },
      { categoryId: '3' },
      { incurredOn: '2026-02-30' },
      { incurredOn: '0000-01-01' },
      { incurredOn: '2026-12-06T00:00:00Z' },
      { amount: 0 },
      { amount: -1 },
      { amount: 0.001 },
      { amount: 1e-7 },
      { amount: '10' },
      { amount: 10_000_000_000 },
      { description: 'a'.repeat(201) },
      { createdBy: actorId },
      { status: 'ANULADO' },
      { voidedAt: '2026-12-06T00:00:00Z' },
    ]) {
      await request(app.getHttpServer())
        .post('/api/expenses')
        .set('Authorization', 'Bearer admin')
        .send({ ...input, ...patch })
        .expect(400);
    }
    await request(app.getHttpServer())
      .patch('/api/expenses/1')
      .set('Authorization', 'Bearer admin')
      .send({ amount: null })
      .expect(400);
    await request(app.getHttpServer())
      .post('/api/expenses/1/void')
      .set('Authorization', 'Bearer admin')
      .send({ voidedBy: actorId })
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/expenses/0')
      .set('Authorization', 'Bearer admin')
      .expect(400);
    for (const query of ['from=2026-02-30', 'categoryId=0', 'status=OTHER']) {
      await request(app.getHttpServer())
        .get(`/api/expenses?${query}`)
        .set('Authorization', 'Bearer admin')
        .expect(400);
    }
    expect(expenses.create).not.toHaveBeenCalled();
    expect(expenses.update).not.toHaveBeenCalled();
    expect(expenses.void).not.toHaveBeenCalled();
  });

  it('expone consultas y transforma los filtros e identificadores', async () => {
    await request(app.getHttpServer())
      .get('/api/expense-categories')
      .set('Authorization', 'Bearer admin')
      .expect(200)
      .expect([{ id: 3, name: 'Transporte', isActive: true }]);
    await request(app.getHttpServer())
      .get(
        '/api/expenses?from=2026-12-01&to=2026-12-31&categoryId=3&status=ACTIVO',
      )
      .set('Authorization', 'Bearer admin')
      .expect(200)
      .expect([expense]);
    expect(expenses.list).toHaveBeenCalledWith(
      expect.objectContaining({
        from: '2026-12-01',
        to: '2026-12-31',
        categoryId: 3,
        status: 'ACTIVO',
      }),
    );
    await request(app.getHttpServer())
      .get('/api/expenses/1')
      .set('Authorization', 'Bearer admin')
      .expect(200)
      .expect(expense);
    expect(expenses.get).toHaveBeenCalledWith(1);
  });

  it('conecta creación, edición parcial y anulación con el actor autenticado', async () => {
    await request(app.getHttpServer())
      .post('/api/expenses')
      .set('Authorization', 'Bearer admin')
      .send({
        categoryId: 3,
        incurredOn: '2026-12-06',
        amount: 1500.5,
        description: ' Traslado ',
      })
      .expect(201)
      .expect(expense);
    expect(expenses.create).toHaveBeenCalledWith(
      expect.objectContaining({
        categoryId: 3,
        incurredOn: '2026-12-06',
        amount: 1500.5,
        description: 'Traslado',
      }),
      actorId,
    );
    await request(app.getHttpServer())
      .patch('/api/expenses/1')
      .set('Authorization', 'Bearer admin')
      .send({ description: null })
      .expect(200)
      .expect({ ...expense, description: null });
    expect(expenses.update).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ description: null }),
    );
    const { body } = await request(app.getHttpServer())
      .post('/api/expenses/1/void')
      .set('Authorization', 'Bearer admin')
      .expect(200);
    expect(body).toMatchObject({ status: 'ANULADO', voidedBy: actorId });
    expect(expenses.void).toHaveBeenCalledWith(1, actorId);
  });

  afterAll(async () => {
    if (app) await app.close();
    vi.unstubAllEnvs();
  });
});
