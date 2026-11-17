import { api } from '../api/client';
import { dashboardMockStore } from '../data/dashboardMockStore';

export async function listNotifications(userId) {
  try {
    const list = await api.notifications();
    if (Array.isArray(list) && list.length > 0) {
      return list;
    }
  } catch {
    // fallback
  }
  return structuredClone(dashboardMockStore.notifications.filter((item) => item.userId === userId));
}

export async function listUsers() {
  return structuredClone(dashboardMockStore.users);
}

export async function getUser(userId) {
  return structuredClone(dashboardMockStore.users.find((user) => user.id === userId) || null);
}

export async function updateUserProfile(userId, updates) {
  try {
    if (updates.fullName) {
      await api.updateMe({ fullName: updates.fullName });
    }
  } catch {
    // continue to local sync
  }

  let user = dashboardMockStore.users.find((item) => item.id === userId);
  if (!user) {
    user = { id: userId, ...updates };
    dashboardMockStore.users.push(user);
  } else {
    Object.assign(user, updates);
  }

  if (typeof localStorage !== 'undefined') {
    try {
      const stored = JSON.parse(localStorage.getItem('mock-user') || 'null');
      if (stored) {
        Object.assign(stored, updates);
        localStorage.setItem('mock-user', JSON.stringify(stored));
      }
      const registered = JSON.parse(localStorage.getItem('saraldocs_registered_users') || '[]');
      const regUser = registered.find((u) => u.id === userId);
      if (regUser) {
        Object.assign(regUser, updates);
        localStorage.setItem('saraldocs_registered_users', JSON.stringify(registered));
      }
    } catch {}
  }

  return structuredClone(user);
}
