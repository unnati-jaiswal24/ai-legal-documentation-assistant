import { call } from '../api/client';
export async function markNotificationsRead(ids) {
  await Promise.all(ids.map(id => call(`/notifications/${id}/read`, { method: 'PUT' })));
}
