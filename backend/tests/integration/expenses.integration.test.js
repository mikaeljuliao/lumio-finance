const request = require('supertest');
const { generateAccessToken } = require('../../src/services/jwt.service');

const mockEmit = jest.fn();
const mockTo = jest.fn(() => ({ emit: mockEmit }));

jest.mock('../../src/socket', () => ({
  getSocketIo: jest.fn(() => ({ to: mockTo })),
}));

const mockExpensesStore = [];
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
  gasto: {
    create: jest.fn(async ({ data }) => {
      const created = {
        id: mockExpensesStore.length + 1,
        ...data,
        criadoEm: new Date('2026-12-03T12:00:00Z'),
      };
      mockExpensesStore.push(created);
      return created;
    }),
    findMany: jest.fn(async ({ where }) => {
      return mockExpensesStore.filter((item) => {
        if (item.userId !== where.userId) return false;
        if (where.data?.gte && where.data?.lte) {
          return item.data >= where.data.gte && item.data <= where.data.lte;
        }
        return true;
      });
    }),
    updateMany: jest.fn(async ({ where, data }) => {
      let count = 0;
      for (const item of mockExpensesStore) {
        if (item.id === where.id && item.userId === where.userId) {
          if (data.valor !== undefined) item.valor = data.valor;
          if (data.categoria !== undefined) item.categoria = data.categoria;
          if (data.descricao !== undefined) item.descricao = data.descricao;
          if (data.data !== undefined) item.data = data.data;
          count++;
        }
      }
      return { count };
    }),
    deleteMany: jest.fn(async ({ where }) => {
      let count = 0;
      for (let i = mockExpensesStore.length - 1; i >= 0; i--) {
        const item = mockExpensesStore[i];
        const matchesUser = item.userId === where.userId;
        const matchesId = where.id === undefined || item.id === where.id;
        const matchesDate =
          !where.data || (item.data >= where.data.gte && item.data <= where.data.lte);
        if (matchesUser && matchesId && matchesDate) {
          mockExpensesStore.splice(i, 1);
          count++;
        }
      }
      return { count };
    }),
  },
  limite: { upsert: jest.fn(), deleteMany: jest.fn(), findMany: jest.fn() },
  user: { upsert: jest.fn(), findUnique: jest.fn() },
}));

const app = require('../../src/app');
const user1Token = generateAccessToken({ id: 'user-1', whatsappId: '5585987237662' });

describe('Expenses API (Integration)', () => {
  beforeEach(() => {
    mockExpensesStore.length = 0;
    mockEmit.mockClear();
    mockTo.mockClear();
  });

  test('blocks unauthenticated requests across all /api/gastos endpoints', async () => {
    expect((await request(app).get('/api/gastos')).status).toBe(401);
    expect((await request(app).post('/api/gastos').send({ valor: 10 })).status).toBe(401);
    expect((await request(app).put('/api/gastos/1').send({ valor: 20 })).status).toBe(401);
    expect((await request(app).delete('/api/gastos/1')).status).toBe(401);
    expect((await request(app).delete('/api/gastos?mes=12&ano=2026')).status).toBe(401);
  });

  test('POST /api/gastos returns 400 when valor is missing', async () => {
    const res = await request(app)
      .post('/api/gastos')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ categoria: 'mercado', descricao: 'Sem valor' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Amount must be a number greater than zero.');
  });

  test('POST /api/gastos creates expense, emits socket event, and GET returns user expenses', async () => {
    const createRes = await request(app)
      .post('/api/gastos')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        valor: 75.5,
        categoria: 'alimentação',
        descricao: 'Almoço executivo',
        data: '2026-12-03',
      });

    expect(createRes.status).toBe(200);
    expect(createRes.body).toEqual(
      expect.objectContaining({
        id: 1,
        valor: 75.5,
        categoria: 'alimentação',
        descricao: 'Almoço executivo',
      })
    );
    expect(mockTo).toHaveBeenCalledWith('user:user-1');
    expect(mockEmit).toHaveBeenCalledWith('novo_gasto', createRes.body);

    const listRes = await request(app)
      .get('/api/gastos?mes=12&ano=2026')
      .set('Authorization', `Bearer ${user1Token}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].descricao).toBe('Almoço executivo');
  });

  test('PUT, DELETE by id, and DELETE by month manage authenticated user expenses', async () => {
    const created = await request(app)
      .post('/api/gastos')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        valor: 40,
        categoria: 'transporte',
        descricao: 'Uber',
        data: '2026-12-03',
      });

    const expenseId = created.body.id;

    const updateRes = await request(app)
      .put(`/api/gastos/${expenseId}`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ valor: 55, descricao: 'Uber Aeroporto' });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body).toEqual({ success: true });
    expect(mockExpensesStore[0].valor).toBe(55);
    expect(mockExpensesStore[0].descricao).toBe('Uber Aeroporto');

    const deleteRes = await request(app)
      .delete(`/api/gastos/${expenseId}`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(deleteRes.status).toBe(200);
    expect(mockExpensesStore).toHaveLength(0);

    await request(app)
      .post('/api/gastos')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ valor: 120, categoria: 'mercado', descricao: 'Compras', data: '2026-12-10' });

    const clearRes = await request(app)
      .delete('/api/gastos?mes=12&ano=2026')
      .set('Authorization', `Bearer ${user1Token}`);
    expect(clearRes.status).toBe(200);
    expect(mockExpensesStore).toHaveLength(0);
  });
});
