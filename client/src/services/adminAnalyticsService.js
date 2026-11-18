import { call } from '../api/client';
export async function getAdminAnalytics({ range = '6m' } = {}) { return (await call(`/dashboard?range=${encodeURIComponent(range)}`)).analytics; }
