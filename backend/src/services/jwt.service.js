const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const DEV_FALLBACK_SECRET = 'lumio-dev-jwt-secret-change-in-production';
const TOKEN_ISSUER = 'lumio-api';
const TOKEN_AUDIENCE = 'lumio-web';
let hasWarnedMissingSecret = false;

/**
 * Returns the signing secret for short-lived JWT access tokens.
 * @returns {string}
 */
function getAccessTokenSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim()) {
    return process.env.JWT_SECRET.trim();
  }

  if (process.env.NODE_ENV === 'production' && !hasWarnedMissingSecret) {
    hasWarnedMissingSecret = true;
    console.warn('[JWT] JWT_SECRET is not set in production. Falling back to default secret.');
  }

  return DEV_FALLBACK_SECRET;
}

/**
 * Returns the signing secret for refresh tokens.
 * Uses JWT_REFRESH_SECRET if provided, otherwise derives a distinct key from JWT_SECRET.
 * @returns {string}
 */
function getRefreshTokenSecret() {
  if (process.env.JWT_REFRESH_SECRET && process.env.JWT_REFRESH_SECRET.trim()) {
    return process.env.JWT_REFRESH_SECRET.trim();
  }

  return `${getAccessTokenSecret()}:refresh`;
}

function getAccessTokenExpiresIn() {
  return process.env.JWT_ACCESS_EXPIRES_IN || '15m';
}

function getRefreshTokenExpiresIn() {
  return process.env.JWT_REFRESH_EXPIRES_IN || '30d';
}

/**
 * Generates a short-lived stateless JWT access token for API and Socket.IO authorization.
 * @param {{ id: string, whatsappId: string }} user
 * @returns {string}
 */
function generateAccessToken(user) {
  if (!user || !user.id) {
    throw new Error('User with valid id is required to generate an access token.');
  }

  return jwt.sign(
    {
      sub: user.id,
      whatsappId: user.whatsappId,
      type: 'access',
      jti: crypto.randomUUID(),
    },
    getAccessTokenSecret(),
    {
      expiresIn: getAccessTokenExpiresIn(),
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    }
  );
}

/**
 * Generates a long-lived JWT refresh token persisted in the database for rotation and revocation.
 * @param {{ id: string, whatsappId: string }} user
 * @returns {string}
 */
function generateRefreshToken(user) {
  if (!user || !user.id) {
    throw new Error('User with valid id is required to generate a refresh token.');
  }

  return jwt.sign(
    {
      sub: user.id,
      whatsappId: user.whatsappId,
      type: 'refresh',
      jti: crypto.randomUUID(),
    },
    getRefreshTokenSecret(),
    {
      expiresIn: getRefreshTokenExpiresIn(),
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    }
  );
}

function verifyTypedToken(token, secret, expectedType) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'missing' };
  }

  try {
    const payload = jwt.verify(token, secret, {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });

    if (!payload || payload.type !== expectedType || !payload.sub) {
      return { valid: false, reason: 'invalid' };
    }

    return { valid: true, payload };
  } catch (err) {
    if (err && err.name === 'TokenExpiredError') {
      return { valid: false, reason: 'expired' };
    }
    return { valid: false, reason: 'invalid' };
  }
}

/**
 * Verifies a JWT access token statelessly.
 * @param {string} token
 * @returns {{ valid: boolean, payload?: object, reason?: string }}
 */
function verifyAccessToken(token) {
  return verifyTypedToken(token, getAccessTokenSecret(), 'access');
}

/**
 * Verifies a JWT refresh token.
 * @param {string} token
 * @returns {{ valid: boolean, payload?: object, reason?: string }}
 */
function verifyRefreshToken(token) {
  return verifyTypedToken(token, getRefreshTokenSecret(), 'refresh');
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  getAccessTokenSecret,
  getRefreshTokenSecret,
  getAccessTokenExpiresIn,
  getRefreshTokenExpiresIn,
};
