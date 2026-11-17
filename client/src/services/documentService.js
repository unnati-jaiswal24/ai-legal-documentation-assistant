import { api } from '../api/client';
import { dashboardMockStore } from '../data/dashboardMockStore';
import { documentTypes } from '../data/mockDocuments';

export async function listDocuments() {
  try {
    const draftsRes = await api.drafts().catch(() => []);
    const drafts = Array.isArray(draftsRes) ? draftsRes : draftsRes?.drafts || [];
    if (drafts.length > 0) {
      const docs = drafts.map((d) => ({
        id: String(d.id),
        ownerClientId: d.userId,
        typeId: d.template?.documentTypeId || 'type-freelance',
        title: d.template?.title || d.template?.typeName || 'Untitled Agreement',
        documentType: d.template?.typeName || 'Freelance Service Agreement',
        status: d.status || 'draft',
        createdAt: d.createdAt,
        updatedAt: d.updatedAt || d.createdAt,
      }));
      return {
        documents: docs,
        documentTypes: structuredClone(documentTypes),
      };
    }
  } catch {
    // fallback
  }

  return {
    documents: structuredClone(dashboardMockStore.documents),
    documentTypes: structuredClone(documentTypes),
  };
}

export async function listClientDocuments(clientId) {
  return {
    documents: structuredClone(dashboardMockStore.documents.filter((document) => document.ownerClientId === clientId)),
    documentTypes: structuredClone(documentTypes),
  };
}
