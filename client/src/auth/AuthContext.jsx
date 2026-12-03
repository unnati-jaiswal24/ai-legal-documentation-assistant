import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import * as auth from '../api/auth';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('token')));

  useEffect(() => {
    if (!localStorage.getItem('token')) return;

    let active = true;
    auth.me()
      .then((response) => {
        if (active) setUser(response.user || response);
      })
      .catch(() => {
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

  function persistSession(response) {
    if (response.token) localStorage.setItem('token', response.token);
    if (response.user) localStorage.setItem('mock-user', JSON.stringify(response.user));
    setUser(response.user);
    return response.user;
  }

  async function login(credentials) {
    const response = await auth.login(credentials);
    return persistSession(response);
  }

  async function signup(details) {
    const response = await auth.signup(details);
    return persistSession(response);
  }

  async function loginWithGoogle(payload) {
    const response = await auth.googleLogin(payload);
    return persistSession(response);
  }

  function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('mock-user');
    setUser(null);
  }

  const value = useMemo(() => ({ user, loading, login, signup, loginWithGoogle, logout, setUser }), [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
