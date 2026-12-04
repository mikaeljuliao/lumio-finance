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
  refreshAuthSession,
  getUserFromAccessToken,
  invalidateSession,
} = require('../../src/services/auth.service');
const { generateRefreshToken, verifyAccessToken } = require('../../src/services/jwt.service');

describe('Auth Service with JWT (Unit)', () => {
  test('rejects invalid phone numbers', async () => {
    await expect(loginWithPhone('123')).rejects.toThrow(
      'Invalid WhatsApp number. Please provide a valid number with country and area code.'
    );
  });

  test('issues JWT access and refresh tokens and stores refresh session in database', async () => {
    const mockUser = {
      id: 'user-1',
      whatsappId: '5585987237662',
      criadoEm: new Date('2026-12-01T00:00:00Z'),
    };
    prisma.user.upsert.mockResolvedValue(mockUser);
    prisma.session.create.mockResolvedValue({ id: 'sess-1' });

    const result = await loginWithPhone('(85) 98723-7662');

    expect(verifyAccessToken(result.accessToken).valid).toBe(true);
    expect(result.token).toBe(result.accessToken);
    expect(typeof result.refreshToken).toBe('string');
    expect(prisma.session.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        token: result.refreshToken,
        userId: 'user-1',
      }),
    });
  });

  test('rotates refresh token and issues new token pair when session is valid', async () => {
    const mockUser = {
      id: 'user-1',
      whatsappId: '5585987237662',
      criadoEm: new Date('2026-12-01T00:00:00Z'),
    };
    const oldRefreshToken = generateRefreshToken(mockUser);

    prisma.session.findUnique.mockResolvedValue({
      token: oldRefreshToken,
      userId: 'user-1',
      expiraEm: new Date(Date.now() + 60000),
      user: mockUser,
    });
    prisma.session.deleteMany.mockResolvedValue({ count: 1 });
    prisma.session.create.mockResolvedValue({});

    const rotated = await refreshAuthSession(oldRefreshToken);

    expect(rotated).not.toBeNull();
    expect(rotated.refreshToken).not.toBe(oldRefreshToken);
    expect(verifyAccessToken(rotated.accessToken).valid).toBe(true);
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { token: oldRefreshToken } });
    expect(prisma.session.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        token: rotated.refreshToken,
        userId: 'user-1',
      }),
    });
  });

  test('returns null if concurrent rotation already consumed the refresh token', async () => {
    const mockUser = {
      id: 'user-1',
      whatsappId: '5585987237662',
      criadoEm: new Date('2026-12-01T00:00:00Z'),
    };
    const oldRefreshToken = generateRefreshToken(mockUser);

    prisma.session.findUnique.mockResolvedValue({
      token: oldRefreshToken,
      userId: 'user-1',
      expiraEm: new Date(Date.now() + 60000),
      user: mockUser,
    });
    prisma.session.deleteMany.mockResolvedValue({ count: 0 });

    const result = await refreshAuthSession(oldRefreshToken);
    expect(result).toBeNull();
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  test('revokes all user sessions when a rotated refresh token is replayed', async () => {
    const replayedToken = generateRefreshToken({ id: 'user-1', whatsappId: '5585987237662' });
    prisma.session.findUnique.mockResolvedValue(null);
    prisma.session.deleteMany.mockResolvedValue({ count: 2 });

    const result = await refreshAuthSession(replayedToken);

    expect(result).toBeNull();
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
    });
  });

  test('validates access token statelessly without hitting database', () => {
    expect(getUserFromAccessToken('invalid.jwt.token')).toBeNull();
  });

  test('invalidates refresh session on logout', async () => {
    prisma.session.deleteMany.mockResolvedValue({ count: 1 });
    await invalidateSession('refresh-token-1');
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { token: 'refresh-token-1' },
    });
  });
});
