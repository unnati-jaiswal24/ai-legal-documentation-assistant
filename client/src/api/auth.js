import { call, withMock } from './client';

export const login = (data) =>
  withMock(
    () => call('/auth/login', { method: 'POST', body: data, auth: false }),
    () => {
      let matched = null;
      try {
        const registered = JSON.parse(localStorage.getItem('saraldocs_registered_users') || '[]');
        matched = registered.find((u) => u.email?.toLowerCase() === data.email?.toLowerCase());
      } catch {}

      if (matched) {
        return {
          token: 'mock-token',
          user: {
            id: matched.id,
            fullName: matched.fullName,
            email: matched.email,
            role: matched.role || 'CLIENT',
            preferredLanguage: 'en',
          },
        };
      }

      const stored = JSON.parse(localStorage.getItem('mock-user') || 'null');
      const role = stored?.email?.toLowerCase() === data.email?.toLowerCase() ? (stored.role || 'CLIENT') : 'CLIENT';
      return {
        token: 'mock-token',
        user: {
          id: stored?.id || `local-${Date.now()}`,
          fullName: stored?.fullName || data.email.split('@')[0],
          email: data.email,
          role,
          preferredLanguage: 'en',
        },
      };
    },
  );

export const signup = (data) =>
  withMock(
    () => call('/auth/signup', { method: 'POST', body: data, auth: false }),
    () => {
      const role = data.role || 'CLIENT';
      const id = `local-${Date.now()}`;
      const user = { id, fullName: data.fullName, email: data.email, role, preferredLanguage: 'en' };
      try {
        const raw = localStorage.getItem('saraldocs_registered_users');
        const users = raw ? JSON.parse(raw) : [];
        users.push(user);
        localStorage.setItem('saraldocs_registered_users', JSON.stringify(users));
      } catch {}
      return {
        token: 'mock-token',
        user,
      };
    },
  );

export const me = () =>
  withMock(
    () => call('/me'),
    () => ({ user: JSON.parse(localStorage.getItem('mock-user') || 'null') }),
  );

export const updateMe = (data) =>
  withMock(
    () => call('/me', { method: 'PUT', body: data }),
    () => ({ user: { id: 'mock-user', ...data } }),
  );

export const logout = () =>
  withMock(
    () => call('/auth/logout', { method: 'POST', auth: true }),
    () => ({ ok: true }),
  );

export const forgotPassword = (data) =>
  call('/auth/forgot-password', { method: 'POST', body: data, auth: false });

export const resetPassword = (data) =>
  call('/auth/reset-password', { method: 'POST', body: data, auth: false });
