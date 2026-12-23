const TOKEN_STORAGE_KEY = 'collabboard_token';

let inMemoryToken = null;
let onUnauthorizedCallback = null;

// Initialize from localStorage if available
try {
  inMemoryToken = localStorage.getItem(TOKEN_STORAGE_KEY);
} catch {
  inMemoryToken = null;
}

export function getAuthToken() {
  if (inMemoryToken) return inMemoryToken;
  try {
    const stored = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (stored) {
      inMemoryToken = stored;
    }
    return stored;
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  inMemoryToken = token || null;
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function clearAuthToken() {
  setAuthToken(null);
}

export function setUnauthorizedHandler(handler) {
  onUnauthorizedCallback = handler;
}

export async function apiFetch(url, options = {}) {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers
  });

  const isAuthEndpoint = url.includes('/api/auth/login') || url.includes('/api/auth/register');
  if (response.status === 401 && !isAuthEndpoint) {
    clearAuthToken();
    if (typeof onUnauthorizedCallback === 'function') {
      onUnauthorizedCallback();
    }
  }

  return response;
}
