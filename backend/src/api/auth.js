const express = require('express');
const {
  loginWithPhone,
  refreshAuthSession,
  invalidateSession,
} = require('../services/auth.service');
const { findUserById } = require('../services/user.service');
const { requireAuth, parseCookies } = require('./middlewares');

const router = express.Router();

const ACCESS_COOKIE_MAX_AGE = 15 * 60;
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

function getCookieSecurityAttributes(req) {
  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' ||
    req.secure ||
    process.env.NODE_ENV === 'production';
  const sameSite = isHttps ? 'None' : 'Lax';
  const securePart = isHttps ? '; Secure' : '';
  return { sameSite, securePart };
}

function setAuthCookies(req, res, accessToken, refreshToken) {
  const { sameSite, securePart } = getCookieSecurityAttributes(req);
  res.setHeader('Set-Cookie', [
    `lumio_session=${accessToken}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=${ACCESS_COOKIE_MAX_AGE}${securePart}`,
    `lumio_refresh=${refreshToken}; Path=/api/auth; HttpOnly; SameSite=${sameSite}; Max-Age=${REFRESH_COOKIE_MAX_AGE}${securePart}`,
  ]);
}

function clearAuthCookies(req, res) {
  const { sameSite, securePart } = getCookieSecurityAttributes(req);
  res.setHeader('Set-Cookie', [
    `lumio_session=; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=0${securePart}`,
    `lumio_refresh=; Path=/api/auth; HttpOnly; SameSite=${sameSite}; Max-Age=0${securePart}`,
  ]);
}

router.post('/login-start', async (req, res) => {
  try {
    const { phone } = req.body || {};
    if (!phone) {
      return res.status(400).json({ error: 'Phone number is required.' });
    }

    const result = await loginWithPhone(phone);
    setAuthCookies(req, res, result.accessToken, result.refreshToken);

    res.json({
      success: true,
      user: result.user,
      token: result.accessToken,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  } catch (err) {
    console.error('[AUTH] Login error:', err.message);
    res.status(400).json({ error: err.message });
  }
});

router.post('/refresh', async (req, res) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const refreshToken = cookies.lumio_refresh || req.body?.refreshToken;

    if (!refreshToken) {
      return res.status(401).json({ error: 'Refresh token is required.' });
    }

    const result = await refreshAuthSession(refreshToken);
    if (!result) {
      clearAuthCookies(req, res);
      return res.status(401).json({ error: 'Invalid or expired refresh token.' });
    }

    setAuthCookies(req, res, result.accessToken, result.refreshToken);
    res.json({
      success: true,
      user: result.user,
      token: result.accessToken,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  } catch (err) {
    console.error('[AUTH] Refresh error:', err.message);
    res.status(500).json({ error: 'Failed to refresh authentication session.' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const dbUser = await findUserById(req.userId);
    const user = dbUser
      ? {
          id: dbUser.id,
          whatsappId: dbUser.whatsappId,
          criadoEm: dbUser.criadoEm,
        }
      : req.user;

    res.json({ user });
  } catch (err) {
    console.error('[AUTH] Profile lookup error:', err.message);
    res.status(500).json({ error: 'Failed to load authenticated user.' });
  }
});

router.post('/logout', async (req, res) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const refreshToken = cookies.lumio_refresh || req.body?.refreshToken;

    if (refreshToken) {
      await invalidateSession(refreshToken);
    }

    clearAuthCookies(req, res);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to log out.' });
  }
});

module.exports = router;
