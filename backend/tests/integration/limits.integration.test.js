const request = require('supertest');
const { generateAccessToken } = require('../../src/services/jwt.service');

const mockLimitsStore = new Map();
const mockSessionsStore = new Map([
  [
    'valid-user-1-token',
    {
      token: 'valid-user-1-token',
      userId: 'user-1',
      expiraEm: new Date(Date.now() + 60 * 60 * 1000),
      user: { id: 'user-1', whatsappId: '5585987237662', criadoEm: new Date() },
    },
  ],
]);

jest.mock('../../src/config/prisma', () => ({
  session: {
    findUnique: jest.fn(async ({ where }) => mockSessionsStore.get(where.token) || null),
    delete: jest.fn(),
  },
  limite: {
    findMany: jest.fn(async ({ where }) => {
      return Array.from(mockLimitsStore.values()).filter((l) => l.userId === where.userId);
    }),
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
  gasto: { create: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  user: { upsert: jest.fn(), findUnique: jest.fn() },
}));

const app = require('../../src/app');
const user1Token = generateAccessToken({ id: 'user-1', whatsappId: '5585987237662' });

describe('Limits API (Integration)', () => {
  beforeEach(() => {
    mockLimitsStore.clear();
  });

  test('blocks unauthenticated requests across all /api/limites endpoints', async () => {
    expect((await request(app).get('/api/limites')).status).toBe(401);
    expect((await request(app).post('/api/limites').send({ categoria: 'geral', valor: 1000 })).status).toBe(401);
    expect((await request(app).delete('/api/limites/geral')).status).toBe(401);
  });

  test('POST, GET, and DELETE /api/limites persist and return user limits', async () => {
    const createRes = await request(app)
      .post('/api/limites')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ categoria: 'Alimentação', valor: 800 });

    expect(createRes.status).toBe(200);
    expect(createRes.body).toEqual(
      expect.objectContaining({
        userId: 'user-1',
        categoria: 'alimentação',
        valor: 800,
      })
    );

    const listRes = await request(app)
      .get('/api/limites')
      .set('Authorization', `Bearer ${user1Token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toEqual({ alimentação: 800 });

    const deleteRes = await request(app)
      .delete(`/api/limites/${encodeURIComponent('alimentação')}`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body).toEqual({ success: true });

    const listAfterRes = await request(app)
      .get('/api/limites')
      .set('Authorization', `Bearer ${user1Token}`);
    expect(listAfterRes.body).toEqual({});
  });
});
