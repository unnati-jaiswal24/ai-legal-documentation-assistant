import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import * as auth from '../api/auth';
import { normalizeAuthUser } from './userRoles';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user,setUserState]=useState(null);
  function setUser(value) {
    setUserState(previous => normalizeAuthUser(typeof value === 'function' ? value(previous) : value));
  }
  const [loading,setLoading]=useState(true);
  useEffect(() => {
    let active = true;
    localStorage.removeItem('token');
    localStorage.removeItem('mock-user');
    auth.me()
      .then((response) => {
        if (active && (response.user || response?.id)) {
          setUser(response.user || response);
        }
      })
      .catch(() => {
        if(active)setUser(null);
        localStorage.removeItem('token');
        localStorage.removeItem('mock-user');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function login(credentials) {
    const response = await auth.login(credentials);
    setUser(response.user);
    return normalizeAuthUser(response.user);
  }

  async function signup(details) {
    const response = await auth.signup(details);
    setUser(response.user);
    return normalizeAuthUser(response.user);
  }

  async function logout() {
    try {
      await auth.logout();
    } catch {
      // Clear this browser state even when the server cannot be reached.
    }
    localStorage.removeItem('token');
    localStorage.removeItem('mock-user');
    setUser(null);
  }

  const value = useMemo(() => ({ user, loading, login, signup, logout, setUser }), [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
