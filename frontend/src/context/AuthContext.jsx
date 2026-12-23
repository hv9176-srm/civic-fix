import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import { clearStoredToken, getStoredToken, getTokenExpiry } from '../services/http';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tokenExpiresAt, setTokenExpiresAt] = useState(getTokenExpiry());

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      if (!getStoredToken()) {
        if (active) setLoading(false);
        return;
      }
      try {
        const me = await api.getMe();
        if (active) {
          setUser(me);
          setTokenExpiresAt(getTokenExpiry());
        }
      } catch {
        clearStoredToken();
        if (active) {
          setUser(null);
          setTokenExpiresAt(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const res = await api.login(credentials);
    setUser(res.user);
    setTokenExpiresAt(getTokenExpiry());
    return res.user;
  }, []);

  const register = useCallback(async (payload) => {
    const res = await api.register(payload);
    setUser(res.user);
    setTokenExpiresAt(getTokenExpiry());
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
    setTokenExpiresAt(null);
  }, []);

  const updatePreferences = useCallback(async (patch) => {
    const updated = await api.updatePreferences(patch);
    setUser(updated);
    return updated;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        loading,
        tokenExpiresAt,
        login,
        register,
        logout,
        updatePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
