const request = require('supertest');
const jwt = require('jsonwebtoken');
const { getAccessTokenSecret } = require('../../src/services/jwt.service');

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
        whatsappLid: null,
        criadoEm: new Date('2026-12-01T10:00:00Z'),
      };
      mockUsersStore.set(where.whatsappId, user);
      return user;
    }),
    findUnique: jest.fn(async ({ where }) => {
      return Array.from(mockUsersStore.values()).find((u) => u.id === where.id) || null;
    }),
  },
  session: {
    create: jest.fn(async ({ data }) => {
      const user = Array.from(mockUsersStore.values()).find((u) => u.id === data.userId);
      const session = { ...data, user };
      mockSessionsStore.set(data.token, session);
      return session;
    }),
    findUnique: jest.fn(async ({ where }) => mockSessionsStore.get(where.token) || null),
    delete: jest.fn(async ({ where }) => {
      mockSessionsStore.delete(where.token);
      return {};
    }),
    deleteMany: jest.fn(async ({ where }) => {
      if (where.token) {
        const existed = mockSessionsStore.delete(where.token);
        return { count: existed ? 1 : 0 };
      }
      if (where.userId) {
        let count = 0;
        for (const [k, v] of mockSessionsStore.entries()) {
          if (v.userId === where.userId) {
            mockSessionsStore.delete(k);
            count++;
          }
        }
        return { count };
      }
      return { count: 0 };
    }),
  },
  gasto: { create: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  limite: { upsert: jest.fn(), deleteMany: jest.fn(), findMany: jest.fn() },
}));

const app = require('../../src/app');

describe('JWT Auth Endpoints (Integration)', () => {
  beforeEach(() => {
    mockUsersStore.clear();
    mockSessionsStore.clear();
  });

  test('POST /api/auth/login-start issues JWT accessToken, refreshToken, and cookies', async () => {
    const res = await request(app)
      .post('/api/auth/login-start')
      .send({ phone: '(85) 98723-7662' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.token).toBe(res.body.accessToken);
    expect(res.body.user.whatsappId).toBe('5585987237662');

    const cookies = res.headers['set-cookie'].join(';');
    expect(cookies).toContain(`lumio_session=${res.body.accessToken}`);
    expect(cookies).toContain(`lumio_refresh=${res.body.refreshToken}`);
  });

  test('GET /api/auth/me rejects missing, malformed, and expired JWTs', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);

    const invalidRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(invalidRes.status).toBe(401);
    expect(invalidRes.body.error).toBe('Invalid authentication token.');

    const expiredJwt = jwt.sign(
      { sub: 'user-1', whatsappId: '5585987237662', type: 'access' },
      getAccessTokenSecret(),
      { expiresIn: -10, issuer: 'lumio-api', audience: 'lumio-web' }
    );
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredJwt}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error).toBe('Access token has expired.');
  });

  test('GET /api/auth/me accepts valid JWT via Bearer header or cookie', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login-start')
      .send({ phone: '11999998888' });
    const { accessToken } = loginRes.body;

    const bearerRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(bearerRes.status).toBe(200);
    expect(bearerRes.body.user.whatsappId).toBe('5511999998888');

    const cookieRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`lumio_session=${accessToken}`]);
    expect(cookieRes.status).toBe(200);
    expect(cookieRes.body.user.whatsappId).toBe('5511999998888');
  });

  test('POST /api/auth/refresh rotates refresh token and blocks replay attacks', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login-start')
      .send({ phone: '11999998888' });
    const firstRefresh = loginRes.body.refreshToken;

    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();
    expect(refreshRes.body.refreshToken).not.toBe(firstRefresh);

    // Replaying the already-rotated firstRefresh should fail and revoke active sessions
    const replayRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(replayRes.status).toBe(401);

    // Even the rotated token is now revoked due to replay detection
    const afterReplayRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: refreshRes.body.refreshToken });
    expect(afterReplayRes.status).toBe(401);
  });

  test('POST /api/auth/logout revokes refresh session and clears auth cookies', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login-start')
      .send({ phone: '11999998888' });
    const { refreshToken } = loginRes.body;

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .send({ refreshToken });
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.success).toBe(true);

    const refreshAfterLogout = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken });
    expect(refreshAfterLogout.status).toBe(401);
  });
});
