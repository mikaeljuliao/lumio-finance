const request = require('supertest');

const mockUsersStore = new Map();
const mockSessionsStore = new Map();

jest.mock('../../src/config/prisma', () => ({
  user: {
    upsert: jest.fn(async ({ where, create }) => {
      if (mockUsersStore.has(where.whatsappId)) {
        return mockUsersStore.get(where.whatsappId);
      }
      const user = {
        id: `user-${mockUsersStore.size + 1}`,
        whatsappId: create.whatsappId,
        whatsappLid: create.whatsappLid || null,
        criadoEm: new Date('2026-12-01T10:00:00Z'),
      };
      mockUsersStore.set(where.whatsappId, user);
      return user;
    }),
  },
  session: {
    create: jest.fn(async ({ data }) => {
      const user = Array.from(mockUsersStore.values()).find((u) => u.id === data.userId);
      const session = { ...data, user };
      mockSessionsStore.set(data.token, session);
      return session;
    }),
    findUnique: jest.fn(async ({ where }) => {
      return mockSessionsStore.get(where.token) || null;
    }),
    delete: jest.fn(async ({ where }) => {
      mockSessionsStore.delete(where.token);
      return {};
    }),
    deleteMany: jest.fn(async ({ where }) => {
      const existed = mockSessionsStore.delete(where.token);
      return { count: existed ? 1 : 0 };
    }),
  },
  gasto: { create: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  limite: { upsert: jest.fn(), deleteMany: jest.fn(), findMany: jest.fn() },
}));

const app = require('../../src/app');

describe('Auth API (Integration)', () => {
  beforeEach(() => {
    mockUsersStore.clear();
    mockSessionsStore.clear();
  });

  test('POST /api/auth/login-start rejects missing or invalid phone', async () => {
    const missingRes = await request(app).post('/api/auth/login-start').send({});
    expect(missingRes.status).toBe(400);
    expect(missingRes.body.error).toBe('Telefone é obrigatório');

    const invalidRes = await request(app).post('/api/auth/login-start').send({ phone: '123' });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.error).toMatch(/Invalid WhatsApp number/i);
  });

  test('POST /api/auth/login-start authenticates user, sets session cookie, and returns token', async () => {
    const res = await request(app)
      .post('/api/auth/login-start')
      .send({ phone: '(85) 98723-7662' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        whatsappId: '5585987237662',
      })
    );
    expect(typeof res.body.token).toBe('string');
    expect(res.headers['set-cookie'][0]).toContain(`lumio_session=${res.body.token}`);
  });

  test('GET /api/auth/me blocks unauthenticated or invalid token requests with 401', async () => {
    const noAuthRes = await request(app).get('/api/auth/me');
    expect(noAuthRes.status).toBe(401);

    const invalidTokenRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid-token');
    expect(invalidTokenRes.status).toBe(401);
  });

  test('GET /api/auth/me accepts Bearer token and cookie authentication', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login-start')
      .send({ phone: '11999998888' });
    const { token } = loginRes.body;

    const bearerRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(bearerRes.status).toBe(200);
    expect(bearerRes.body.user.whatsappId).toBe('5511999998888');

    const cookieRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`lumio_session=${token}`]);
    expect(cookieRes.status).toBe(200);
    expect(cookieRes.body.user.whatsappId).toBe('5511999998888');
  });

  test('POST /api/auth/logout invalidates active session and blocks subsequent /me calls', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login-start')
      .send({ phone: '11999998888' });
    const { token } = loginRes.body;

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.success).toBe(true);
    expect(logoutRes.headers['set-cookie'][0]).toContain('Max-Age=0');

    const afterLogoutRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(afterLogoutRes.status).toBe(401);
  });
});
