const request = require('supertest');
const { generateAccessToken } = require('../../src/services/jwt.service');

const mockExpensesStore = [];
const mockLimitsStore = new Map();

jest.mock('../../src/socket', () => ({
  getSocketIo: jest.fn(() => null),
}));

jest.mock('../../src/config/prisma', () => ({
  gasto: {
    create: jest.fn(async ({ data }) => {
      const created = {
        id: mockExpensesStore.length + 1,
        ...data,
        criadoEm: new Date('2026-12-04T12:00:00Z'),
      };
      mockExpensesStore.push(created);
      return created;
    }),
    findMany: jest.fn(async ({ where }) => {
      return mockExpensesStore.filter((item) => item.userId === where.userId);
    }),
    updateMany: jest.fn(async ({ where, data }) => {
      let count = 0;
      for (const item of mockExpensesStore) {
        if (item.id === where.id && item.userId === where.userId) {
          Object.assign(item, data);
          count++;
        }
      }
      return { count };
    }),
    deleteMany: jest.fn(async ({ where }) => {
      let count = 0;
      for (let i = mockExpensesStore.length - 1; i >= 0; i--) {
        if (
          mockExpensesStore[i].userId === where.userId &&
          (where.id === undefined || mockExpensesStore[i].id === where.id)
        ) {
          mockExpensesStore.splice(i, 1);
          count++;
        }
      }
      return { count };
    }),
  },
  limite: {
    findMany: jest.fn(async ({ where }) =>
      Array.from(mockLimitsStore.values()).filter((l) => l.userId === where.userId)
    ),
    upsert: jest.fn(async ({ where, update, create }) => {
      const key = `${where.userId_categoria.userId}:${where.userId_categoria.categoria}`;
      const existing = mockLimitsStore.get(key);
      const record = existing
        ? { ...existing, valor: update.valor }
        : { id: mockLimitsStore.size + 1, ...create };
      mockLimitsStore.set(key, record);
      return record;
    }),
    deleteMany: jest.fn(async ({ where }) => {
      const key = `${where.userId}:${where.categoria}`;
      const deleted = mockLimitsStore.delete(key);
      return { count: deleted ? 1 : 0 };
    }),
  },
  session: { create: jest.fn(), findUnique: jest.fn(), delete: jest.fn(), deleteMany: jest.fn() },
  user: { upsert: jest.fn(), findUnique: jest.fn() },
}));

const app = require('../../src/app');

describe('Protected Endpoints & Multi-User Isolation (Integration)', () => {
  const userAToken = generateAccessToken({ id: 'user-a', whatsappId: '5585987237662' });
  const userBToken = generateAccessToken({ id: 'user-b', whatsappId: '5511999998888' });

  beforeEach(() => {
    mockExpensesStore.length = 0;
    mockLimitsStore.clear();
  });

  test('blocks unauthenticated access to expenses and limits endpoints', async () => {
    expect((await request(app).get('/api/gastos')).status).toBe(401);
    expect((await request(app).post('/api/gastos').send({ valor: 25 })).status).toBe(401);
    expect((await request(app).get('/api/limites')).status).toBe(401);
    expect((await request(app).post('/api/limites').send({ categoria: 'geral', valor: 500 })).status).toBe(401);
  });

  test('prevents user B from updating or deleting user A expenses (404)', async () => {
    const createRes = await request(app)
      .post('/api/gastos')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ valor: 90, categoria: 'mercado', descricao: 'Supermercado', data: '2026-12-04' });
    expect(createRes.status).toBe(200);

    const expenseId = createRes.body.id;

    const updateByB = await request(app)
      .put(`/api/gastos/${expenseId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ valor: 1 });
    expect(updateByB.status).toBe(404);

    const deleteByB = await request(app)
      .delete(`/api/gastos/${expenseId}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(deleteByB.status).toBe(404);

    const deleteByA = await request(app)
      .delete(`/api/gastos/${expenseId}`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(deleteByA.status).toBe(200);
  });

  test('validates payloads and enforces ownership on limits endpoints', async () => {
    const invalidLimit = await request(app)
      .post('/api/limites')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ categoria: '', valor: -10 });
    expect(invalidLimit.status).toBe(400);

    const createdLimit = await request(app)
      .post('/api/limites')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ categoria: 'lazer', valor: 400 });
    expect(createdLimit.status).toBe(200);

    const deleteByB = await request(app)
      .delete('/api/limites/lazer')
      .set('Authorization', `Bearer ${userBToken}`);
    expect(deleteByB.status).toBe(404);

    const deleteByA = await request(app)
      .delete('/api/limites/lazer')
      .set('Authorization', `Bearer ${userAToken}`);
    expect(deleteByA.status).toBe(200);
  });
});
