const request = require('supertest');

jest.mock('../../src/config/prisma', () => ({
  user: { upsert: jest.fn(), update: jest.fn(), findUnique: jest.fn() },
  session: { create: jest.fn(), findUnique: jest.fn(), delete: jest.fn(), deleteMany: jest.fn() },
  gasto: { create: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  limite: { upsert: jest.fn(), deleteMany: jest.fn(), findMany: jest.fn() },
}));

const app = require('../../src/app');

describe('Health & Root Endpoints (Integration)', () => {
  test('GET /health returns 200 and service status', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(
      expect.objectContaining({
        status: 'ok',
        timestamp: expect.any(String),
      })
    );
  });

  test('GET / returns API metadata and available endpoints', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'online',
      service: 'Lumio API',
      version: '1.0.0',
      endpoints: {
        auth: '/api/auth',
        gastos: '/api/gastos',
        limites: '/api/limites',
        health: '/health',
      },
    });
  });
});
