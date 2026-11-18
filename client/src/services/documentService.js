import { call } from '../api/client';
export async function listDocuments() { const data = await call('/dashboard'); return { documents: data.documents, documentTypes: data.documentTypes }; }
export async function listClientDocuments(clientId) { const data = await listDocuments(); return { ...data, documents: data.documents.filter(d => d.ownerClientId === clientId) }; }
