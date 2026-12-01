import { api, call } from './client';

export const templates = () => api.templates();
export const documentTypes = () => call('/document-types');
export const drafts = () => api.drafts();
export const createDraft = (templateId) => api.createDraft({ templateId });
export const draft = (id) => api.draft(id);
export const saveValues = (id, values) => api.saveValues(id, values);
export const validateDraft = (id) => api.validate(id);
export const generate = (id) => api.generate(id);
export const versions = (id) => api.versions(id);

// Clause choices must use the real server; no demo fallback for rule enforcement.
export const saveClauses = (id, clauses) => call(`/drafts/${id}/clauses`, { method: 'PUT', body: { clauses } });

export const fieldSuggestions = id => call(`/drafts/${id}/field-suggestions`);
export const confirmFieldSuggestion = (id,suggestionId,expectedRevision) => call(`/drafts/${id}/field-suggestions/${suggestionId}/confirm`,{method:'POST',body:{expectedRevision}});
export const dismissFieldSuggestion = (id,suggestionId) => call(`/drafts/${id}/field-suggestions/${suggestionId}/dismiss`,{method:'POST',body:{}});
