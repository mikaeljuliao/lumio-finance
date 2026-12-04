const jwt = require('jsonwebtoken');
const {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  getAccessTokenSecret,
} = require('../../src/services/jwt.service');

describe('JWT Service (Unit)', () => {
  const sampleUser = {
    id: 'user-uuid-123',
    whatsappId: '5585987237662',
  };

  test('throws when generating tokens without a valid user id', () => {
    expect(() => generateAccessToken(null)).toThrow('User with valid id is required');
    expect(() => generateRefreshToken({})).toThrow('User with valid id is required');
  });

  test('generates and verifies a valid access token', () => {
    const token = generateAccessToken(sampleUser);
    const result = verifyAccessToken(token);

    expect(result.valid).toBe(true);
    expect(result.payload).toEqual(
      expect.objectContaining({
        sub: 'user-uuid-123',
        whatsappId: '5585987237662',
        type: 'access',
        iss: 'lumio-api',
        aud: 'lumio-web',
        jti: expect.any(String),
      })
    );
  });

  test('generates and verifies a valid refresh token', () => {
    const token = generateRefreshToken(sampleUser);
    const result = verifyRefreshToken(token);

    expect(result.valid).toBe(true);
    expect(result.payload.type).toBe('refresh');
    expect(result.payload.sub).toBe('user-uuid-123');
  });

  test('enforces token type isolation between access and refresh tokens', () => {
    const accessToken = generateAccessToken(sampleUser);
    const refreshToken = generateRefreshToken(sampleUser);

    expect(verifyRefreshToken(accessToken)).toEqual({ valid: false, reason: 'invalid' });
    expect(verifyAccessToken(refreshToken)).toEqual({ valid: false, reason: 'invalid' });
  });

  test('rejects tampered, malformed, and missing tokens', () => {
    const token = generateAccessToken(sampleUser);
    const tampered = `${token.slice(0, -4)}xxxx`;

    expect(verifyAccessToken(tampered)).toEqual({ valid: false, reason: 'invalid' });
    expect(verifyAccessToken('not-a-jwt')).toEqual({ valid: false, reason: 'invalid' });
    expect(verifyAccessToken(null)).toEqual({ valid: false, reason: 'missing' });
  });

  test('reports expired reason when token TTL has elapsed', () => {
    const expiredToken = jwt.sign(
      { sub: sampleUser.id, whatsappId: sampleUser.whatsappId, type: 'access' },
      getAccessTokenSecret(),
      { expiresIn: -10, issuer: 'lumio-api', audience: 'lumio-web' }
    );

    expect(verifyAccessToken(expiredToken)).toEqual({ valid: false, reason: 'expired' });
  });
});
