const prisma = require('../config/prisma');
const { findOrCreateUserByWhatsAppId, normalizeWhatsAppId } = require('./user.service');
const {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} = require('./jwt.service');

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Authenticates a user by WhatsApp phone number, issuing a short-lived JWT access token
 * and a stateful refresh token stored in the Session table for rotation and revocation.
 * @param {string} phoneInput
 */
async function loginWithPhone(phoneInput) {
  const whatsappId = normalizeWhatsAppId(phoneInput);
  if (!whatsappId) {
    throw new Error('Invalid WhatsApp number. Please provide a valid number with country and area code.');
  }

  const user = await findOrCreateUserByWhatsAppId(whatsappId);
  if (!user) {
    throw new Error('Failed to register user.');
  }

  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user);
  const sessionExpiresAt = new Date(Date.now() + REFRESH_TTL_MS);

  await prisma.session.create({
    data: {
      token: refreshToken,
      userId: user.id,
      expiraEm: sessionExpiresAt,
    },
  });

  return {
    accessToken,
    refreshToken,
    token: accessToken,
    sessionToken: accessToken,
    user: {
      id: user.id,
      whatsappId: user.whatsappId,
      criadoEm: user.criadoEm,
    },
  };
}

/**
 * Validates and rotates a refresh token, issuing a fresh access/refresh token pair.
 * Revokes all user sessions if a valid refresh JWT is reused after rotation (replay detection).
 * @param {string} refreshToken
 */
async function refreshAuthSession(refreshToken) {
  const verification = verifyRefreshToken(refreshToken);
  if (!verification.valid) {
    return null;
  }

  const existingSession = await prisma.session.findUnique({
    where: { token: refreshToken },
    include: { user: true },
  });

  if (!existingSession) {
    // Replay detection: a cryptographically valid refresh token was presented after rotation/revocation.
    await prisma.session.deleteMany({
      where: { userId: verification.payload.sub },
    }).catch(() => {});
    return null;
  }

  if (existingSession.expiraEm < new Date()) {
    await prisma.session.delete({ where: { token: refreshToken } }).catch(() => {});
    return null;
  }

  const { user } = existingSession;
  const newAccessToken = generateAccessToken(user);
  const newRefreshToken = generateRefreshToken(user);
  const newExpiresAt = new Date(Date.now() + REFRESH_TTL_MS);

  const deleted = await prisma.session.deleteMany({ where: { token: refreshToken } });
  if (!deleted || deleted.count === 0) {
    return null;
  }

  await prisma.session.create({
    data: {
      token: newRefreshToken,
      userId: user.id,
      expiraEm: newExpiresAt,
    },
  });

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    token: newAccessToken,
    user: {
      id: user.id,
      whatsappId: user.whatsappId,
      criadoEm: user.criadoEm,
    },
  };
}

/**
 * Statelessly validates a JWT access token and returns the embedded user identity.
 * @param {string} token
 * @returns {{ id: string, whatsappId: string } | null}
 */
function getUserFromAccessToken(token) {
  const verification = verifyAccessToken(token);
  if (!verification.valid) {
    return null;
  }

  return {
    id: verification.payload.sub,
    whatsappId: verification.payload.whatsappId,
  };
}

/**
 * Backward-compatible helper used by Socket.IO and legacy callers.
 * @param {string} token
 */
async function getSessionUser(token) {
  return getUserFromAccessToken(token);
}

/**
 * Revokes a refresh session token in the database.
 * @param {string} token
 */
async function invalidateSession(token) {
  if (!token) return;
  await prisma.session.deleteMany({
    where: { token },
  }).catch(() => {});
}

module.exports = {
  loginWithPhone,
  refreshAuthSession,
  getUserFromAccessToken,
  getSessionUser,
  invalidateSession,
};
