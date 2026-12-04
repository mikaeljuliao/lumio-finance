const { verifyAccessToken } = require('../services/jwt.service');

function parseCookies(cookieHeader) {
  const list = {};
  if (!cookieHeader) return list;

  cookieHeader.split(';').forEach((cookie) => {
    const parts = cookie.split('=');
    if (parts.length >= 2) {
      const key = parts.shift().trim();
      const value = decodeURIComponent(parts.join('=').trim());
      list[key] = value;
    }
  });

  return list;
}

function extractBearerOrCookieToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)) {
    const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearerToken && bearerToken !== 'null' && bearerToken !== 'undefined') {
      return bearerToken;
    }
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies.lumio_session || cookies.lumio_session_token;
  if (cookieToken && cookieToken !== 'null' && cookieToken !== 'undefined') {
    return cookieToken;
  }

  return null;
}

/**
 * Express middleware that enforces stateless JWT authentication on protected endpoints.
 */
function requireAuth(req, res, next) {
  try {
    const token = extractBearerOrCookieToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Unauthenticated. Please log in.' });
    }

    const verification = verifyAccessToken(token);
    if (!verification.valid) {
      const message =
        verification.reason === 'expired'
          ? 'Access token has expired.'
          : 'Invalid authentication token.';
      return res.status(401).json({ error: message });
    }

    req.user = {
      id: verification.payload.sub,
      whatsappId: verification.payload.whatsappId,
    };
    req.userId = verification.payload.sub;
    next();
  } catch (err) {
    console.error('[AUTH MIDDLEWARE] Failed to validate JWT:', err.message);
    res.status(401).json({ error: 'Authentication failed.' });
  }
}

module.exports = {
  parseCookies,
  extractBearerOrCookieToken,
  requireAuth,
};
