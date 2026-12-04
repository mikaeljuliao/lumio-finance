jest.mock('../../src/config/prisma', () => ({
  user: {
    upsert: jest.fn(),
  },
  session: {
    create: jest.fn(),
    findUnique: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
  },
}));

const prisma = require('../../src/config/prisma');
const {
  loginWithPhone,
  getSessionUser,
  invalidateSession,
} = require('../../src/services/auth.service');

describe('Auth Service (Unit)', () => {
  test('throws error when phone number is invalid', async () => {
    await expect(loginWithPhone('123')).rejects.toThrow(
      'Invalid WhatsApp number. Please provide a valid number with country and area code.'
    );
  });

  test('creates a persistent session token for valid phone login', async () => {
    const mockUser = {
      id: 'user-123',
      whatsappId: '5585987237662',
      criadoEm: new Date('2026-12-01T00:00:00Z'),
    };
    prisma.user.upsert.mockResolvedValue(mockUser);
    prisma.session.create.mockResolvedValue({ id: 'sess-1' });

    const result = await loginWithPhone('(85) 98723-7662');

    expect(result.user).toEqual(mockUser);
    expect(typeof result.sessionToken).toBe('string');
    expect(result.sessionToken).toHaveLength(64);
    expect(prisma.session.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        token: result.sessionToken,
        userId: 'user-123',
      }),
    });
  });

  test('returns null for missing or non-existent session token', async () => {
    await expect(getSessionUser(null)).resolves.toBeNull();

    prisma.session.findUnique.mockResolvedValue(null);
    await expect(getSessionUser('unknown-token')).resolves.toBeNull();
  });

  test('deletes expired session and returns null', async () => {
    prisma.session.findUnique.mockResolvedValue({
      token: 'expired-token',
      expiraEm: new Date(Date.now() - 10000),
      user: { id: 'user-123' },
    });
    prisma.session.delete.mockResolvedValue({});

    const user = await getSessionUser('expired-token');

    expect(prisma.session.delete).toHaveBeenCalledWith({ where: { token: 'expired-token' } });
    expect(user).toBeNull();
  });

  test('returns user when session is valid and not expired', async () => {
    const mockUser = { id: 'user-123', whatsappId: '5585987237662' };
    prisma.session.findUnique.mockResolvedValue({
      token: 'valid-token',
      expiraEm: new Date(Date.now() + 60000),
      user: mockUser,
    });

    await expect(getSessionUser('valid-token')).resolves.toEqual(mockUser);
  });

  test('invalidates session token on logout', async () => {
    prisma.session.deleteMany.mockResolvedValue({ count: 1 });

    await invalidateSession('valid-token');

    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { token: 'valid-token' },
    });
  });
});
