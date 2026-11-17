import {
  mockTemplate,
  mockState,
  newMockDraft,
  getMockDraft,
  saveMockDraftValues,
  deleteMockDraft,
} from './mock.js';

export const API =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE_URL) ||
  (typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1'
    ? '/api'
    : 'http://localhost:4000/api');

export async function call(path, { method = 'GET', body, auth = true } = {}) {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('token') : null;
  const r = await fetch(`${API}${path}`, {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(auth && token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!r.ok) {
    const payload = await r.json().catch(() => ({}));
    const errorMsg = payload.error || `HTTP ${r.status}`;
    const details = Array.isArray(payload.details) ? payload.details.join(' ') : '';
    throw Object.assign(new Error(details ? `${errorMsg} ${details}` : errorMsg), { status: r.status, code: payload.code, details: payload.details });
  }
  return r.status === 204 ? null : r.json();
}

export async function withMock(real, mock) {
  try {
    return await real();
  } catch (e) {
    if (e.status === 401 || e.status === 404 || e.status === 503 || e instanceof TypeError) {
      return typeof mock === 'function' ? mock() : mock;
    }
    throw e;
  }
}

export const api = {
  me: () => call('/me'),
  updateMe: (body) => call('/me', { method: 'PUT', body }),
  templates: () => withMock(() => call('/templates'), () => [mockTemplate]),
  drafts: () => withMock(() => call('/drafts'), () => mockState.drafts),
  createDraft: (body) => withMock(
    () => call('/drafts', { method: 'POST', body }),
    () => newMockDraft(body?.templateId || mockTemplate.id, body?.template || null),
  ),
  deleteDraft: (id) => withMock(
    () => call(`/drafts/${id}`, { method: 'DELETE' }),
    () => deleteMockDraft(id),
  ),
  draft: (id) => withMock(
    () => call(`/drafts/${id}`),
    () => getMockDraft(id) || newMockDraft(),
  ),
  saveValues: (id, values) => withMock(
    () => call(`/drafts/${id}/values`, { method: 'PUT', body: { values } }),
    () => saveMockDraftValues(id, values),
  ),
  validate: (id) => withMock(() => call(`/drafts/${id}/validate`, { method: 'POST' }), () => ({ status: 'valid' })),
  clauses: (id) => withMock(() => call(`/drafts/${id}/clauses`), () => mockTemplate.clauses),
  generate: (id) => withMock(() => call(`/drafts/${id}/generate`, { method: 'POST' }), () => ({ id: `doc-${Date.now()}`, draftId: id, generatedAt: new Date().toISOString() })),
  versions: (id) => withMock(() => call(`/drafts/${id}/documents`), () => []),
  // Historical content must never fall back to a live draft or mock response.
  version: (id, versionNo) => call(`/drafts/${id}/documents/${versionNo}`),
  experts: () => call('/experts'),
  consult: (id, body) => call(`/drafts/${id}/consultations`, { method: 'POST', body }),
  consultations: () => call('/consultations'),
  students: () => withMock(() => call('/students'), () => []),
  reviewRequests: () => withMock(() => call('/review-requests'), () => []),
  createReviewRequest: (body) => withMock(() => call('/review-requests', { method: 'POST', body }), () => ({ id: `req-${Date.now()}`, ...body })),
  updateReviewRequest: (id, body) => withMock(() => call(`/review-requests/${id}`, { method: 'PUT', body }), () => ({ ok: true })),
  notifications: () => withMock(() => call('/notifications'), () => []),
  markNotificationRead: (id) => withMock(() => call(`/notifications/${id}/read`, { method: 'PUT' }), () => ({ ok: true })),
};
