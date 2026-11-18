import { api, call } from '../api/client';
export const listNotifications = () => call('/notifications');
export async function listUsers() { return (await call('/dashboard')).users; }
export async function getUser(userId) { return (await listUsers()).find(user => user.id === userId) || null; }
export async function updateUserProfile(_userId, updates) { return (await api.updateMe(updates)).user; }
