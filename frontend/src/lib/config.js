export function getApiBaseUrl() {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "");
  }
  if (
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
  ) {
    return "http://localhost:3001";
  }
  return "https://lumio-finance-1.onrender.com";
}

const SESSION_KEY = "lumio_session_token";
const REFRESH_KEY = "lumio_refresh_token";
let memoryToken = null;
let memoryRefreshToken = null;
let refreshPromise = null;

export function saveSessionToken(token) {
  if (!token) return;
  memoryToken = token;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(SESSION_KEY, token);
    } catch {}
    try {
      document.cookie = `${SESSION_KEY}=${encodeURIComponent(token)}; path=/; max-age=${15 * 60}; SameSite=Lax`;
    } catch {}
  }
}

export function saveRefreshToken(token) {
  if (!token) return;
  memoryRefreshToken = token;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(REFRESH_KEY, token);
    } catch {}
  }
}

export function saveAuthTokens({ accessToken, refreshToken, token }) {
  const access = accessToken || token;
  if (access) saveSessionToken(access);
  if (refreshToken) saveRefreshToken(refreshToken);
}

export function getSessionToken() {
  if (memoryToken) return memoryToken;
  if (typeof window === "undefined") return null;

  try {
    const fromStorage = localStorage.getItem(SESSION_KEY);
    if (fromStorage && fromStorage !== "null" && fromStorage !== "undefined") {
      memoryToken = fromStorage;
      return fromStorage;
    }
  } catch {}

  try {
    const cookies = document.cookie.split(";");
    for (let c of cookies) {
      const [k, v] = c.trim().split("=");
      if (k === SESSION_KEY && v && v !== "null" && v !== "undefined") {
        const decoded = decodeURIComponent(v);
        memoryToken = decoded;
        return decoded;
      }
    }
  } catch {}

  return null;
}

export function getRefreshToken() {
  if (memoryRefreshToken) return memoryRefreshToken;
  if (typeof window === "undefined") return null;

  try {
    const fromStorage = localStorage.getItem(REFRESH_KEY);
    if (fromStorage && fromStorage !== "null" && fromStorage !== "undefined") {
      memoryRefreshToken = fromStorage;
      return fromStorage;
    }
  } catch {}

  return null;
}

export function clearSessionToken() {
  memoryToken = null;
  memoryRefreshToken = null;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(REFRESH_KEY);
    } catch {}
    try {
      document.cookie = `${SESSION_KEY}=; path=/; max-age=0; SameSite=Lax`;
    } catch {}
  }
}

export function getAuthHeaders(extra = {}) {
  const token = getSessionToken();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const refreshToken = getRefreshToken();
      const res = await fetch(`${getApiBaseUrl()}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      });

      if (!res.ok) {
        clearSessionToken();
        return null;
      }

      const data = await res.json();
      if (data?.accessToken || data?.token) {
        saveAuthTokens(data);
        return data.accessToken || data.token;
      }

      clearSessionToken();
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function authFetch(url, options = {}, isRetry = false) {
  const token = getSessionToken();
  const baseHeaders = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(url, {
    credentials: "include",
    ...options,
    headers: {
      ...baseHeaders,
      ...(options.headers || {}),
    },
  });

  if (
    response.status !== 401 ||
    isRetry ||
    String(url).includes("/api/auth/refresh") ||
    String(url).includes("/api/auth/login-start")
  ) {
    return response;
  }

  const refreshedToken = await refreshAccessToken();
  if (!refreshedToken) {
    return response;
  }

  return fetch(url, {
    credentials: "include",
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${refreshedToken}`,
    },
  });
}
