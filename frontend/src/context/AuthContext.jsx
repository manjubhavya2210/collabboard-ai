import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  apiFetch,
  getAuthToken,
  setAuthToken,
  clearAuthToken,
  setUnauthorizedHandler
} from '../utils/api';
import { disconnectActiveSocket } from '../utils/socket';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getAuthToken());
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getAuthToken()));

  const logout = useCallback(() => {
    disconnectActiveSocket();
    clearAuthToken();
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Verify existing token on mount
  useEffect(() => {
    let isMounted = true;

    async function verifySession() {
      const currentToken = getAuthToken();
      if (!currentToken) {
        if (isMounted) setLoading(false);
        return;
      }

      try {
        const res = await apiFetch('/api/auth/me');
        if (res.ok) {
          const data = await res.json();
          if (isMounted) {
            setUser(data.user);
            setToken(currentToken);
          }
        } else {
          logout();
        }
      } catch {
        logout();
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    verifySession();
    return () => {
      isMounted = false;
    };
  }, [logout]);

  const login = useCallback(async (email, password) => {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Login failed');
    }

    setAuthToken(data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (name, email, password, confirmPassword) => {
    const body = { name, email, password };
    if (confirmPassword !== undefined) {
      body.confirmPassword = confirmPassword;
    }

    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body)
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Registration failed');
    }

    setAuthToken(data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const updateUser = useCallback((nextUser) => {
    if (!nextUser) return;
    setUser(nextUser);
  }, []);

  const refreshSession = useCallback((nextToken, nextUser) => {
    if (nextToken) {
      setAuthToken(nextToken);
      setToken(nextToken);
    }
    if (nextUser) {
      setUser(nextUser);
    }
  }, []);

  const value = {
    user,
    token,
    isAuthenticated: Boolean(token && user),
    loading,
    login,
    register,
    logout,
    updateUser,
    refreshSession
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
