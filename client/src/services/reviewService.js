import { api } from '../api/client.js';
import { dashboardMockStore } from '../data/dashboardMockStore.js';

export async function listReviewRequests() {
  try {
    const list = await api.reviewRequests();
    if (Array.isArray(list) && list.length > 0) {
      return list;
    }
  } catch {
    // fallback
  }
  return structuredClone(dashboardMockStore.reviewRequests);
}

export async function listReviews() {
  return structuredClone(dashboardMockStore.reviews);
}

export async function updateReviewRequest(requestId, status) {
  if (!['accepted', 'rejected', 'completed'].includes(status)) {
    throw new Error('Review actions can only accept, reject, or complete a request.');
  }

  try {
    await api.updateReviewRequest(requestId, { status });
  } catch {
    // fallback
  }

  const request = dashboardMockStore.reviewRequests.find((item) => item.id === requestId);
  if (request) {
    request.status = status;
    if (status === 'accepted' && !request.studentId) request.studentId = 'student-1';
  }
  return structuredClone(request || { id: requestId, status });
}

export async function createReviewRequest({ clientId, documentId, studentId = null, description, requestedCompletionAt }) {
  if (studentId && !dashboardMockStore.students.some((student) => student.id === studentId && student.verificationStatus === 'verified')) {
    throw new Error('Only verified students can be selected as reviewers.');
  }

  let createdDbRequest = null;
  try {
    createdDbRequest = await api.createReviewRequest({
      clientId,
      documentId,
      studentId: studentId || null,
      description,
      requestedCompletionAt,
    });
  } catch {
    // continue to local fallback
  }

  const request = createdDbRequest || {
    id: `request-${Date.now()}`,
    clientId,
    documentId,
    studentId,
    status: 'pending',
    requestedAt: new Date().toISOString(),
    requestedCompletionAt,
    description,
  };

  dashboardMockStore.reviewRequests.unshift(request);
  const document = dashboardMockStore.documents.find((item) => item.id === documentId);
  if (document) {
    document.status = 'in_review';
    document.updatedAt = request.requestedAt;
  }

  return structuredClone(request);
}
