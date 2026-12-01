import { prisma } from '../lib/db.js';
import { listReviewRequests } from './reviewWorkflowService.js';

export const publicUserSelect = {
  userId: true, fullName: true, email: true, languageCode: true, createdAt: true,
  userRoles: { select: { role: { select: { roleName: true } } } },
};
export function dashboardUser(user) {
  const roles = user.userRoles.map(link => link.role.roleName);
  return { id: user.userId, fullName: user.fullName, email: user.email, languageCode: user.languageCode,
    createdAt: user.createdAt, roles, role: ['ADMIN', 'EXPERT', 'CLIENT'].find(role => roles.includes(role)) || 'CLIENT' };
}

export function dashboardAnalytics(users, students, documents, requests, range = '6m', now = new Date()) {
  const months = { '30d': 1, '90d': 3, '6m': 6, '12m': 12 }[range] || 6;
  const start = new Date(now);
  if (range === '30d' || range === '90d') start.setUTCDate(start.getUTCDate() - (range === '30d' ? 30 : 90));
  else start.setUTCMonth(start.getUTCMonth() - months);
  const periodUsers = users.filter(user => new Date(user.createdAt) >= start);
  const periodDocuments = documents.filter(doc => new Date(doc.createdAt) >= start);
  const periodRequests = requests.filter(req => new Date(req.requestedAt) >= start);
  const completed = periodRequests.filter(req => req.status === 'completed' && req.review);
  const hours = completed.map(req => (new Date(req.review.completedAt) - new Date(req.requestedAt)) / 3600000);
  const buckets = [];
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  while (cursor <= now) {
    const key = cursor.toISOString().slice(0, 7);
    buckets.push({ key, label: cursor.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }) });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  const inMonth = (value, key) => new Date(value).toISOString().startsWith(key);
  const distribution = (rows, key) => [...new Set(rows.map(row => row[key]))].map(value => ({ [key]: value, count: rows.filter(row => row[key] === value).length }));
  return {
    summary: { totalUsers: users.length, totalClients: users.filter(u => u.roles.includes('CLIENT')).length,
      totalExperts: students.length, verifiedExperts: students.filter(s => s.verificationStatus === 'verified').length,
      pendingVerifications: students.filter(s => s.verificationStatus === 'pending').length,
      totalDocuments: documents.length, totalReviewRequests: requests.length,
      completedReviews: requests.filter(req => req.status === 'completed').length,
      reviewCompletionRate: periodRequests.length ? Math.round(completed.length / periodRequests.length * 100) : 0,
      averageTurnaroundHours: hours.length ? Math.round(hours.reduce((a, b) => a + b, 0) / hours.length * 10) / 10 : null },
    registrations: buckets.map(({ key, label }) => ({ label, clients: periodUsers.filter(u => u.roles.includes('CLIENT') && inMonth(u.createdAt, key)).length, experts: periodUsers.filter(u => u.roles.includes('EXPERT') && inMonth(u.createdAt, key)).length })),
    documentCreations: buckets.map(({ key, label }) => ({ label, count: periodDocuments.filter(doc => inMonth(doc.createdAt, key)).length })),
    documentTypes: distribution(periodDocuments, 'typeId'), documentStatuses: distribution(periodDocuments, 'status'),
    reviewStatuses: distribution(periodRequests, 'status').map(row => ({ ...row, label: row.status })),
  };
}

export async function getDashboard(user, { db = prisma, range = '6m' } = {}) {
  const admin = user.roles.includes('ADMIN');
  const [rawUsers, profiles, drafts, types, notifications, requests] = await Promise.all([
    db.user.findMany({ where: { deletedAt: null, ...(!admin ? { userId: user.id } : {}) }, select: publicUserSelect, orderBy: { createdAt: 'desc' } }),
    db.studentProfile.findMany({ where: { user: { deletedAt: null, userRoles: { some: { role: { roleName: 'EXPERT' } } } }, ...(!admin ? user.roles.includes('EXPERT') ? { userId: user.id } : { OR: [{ userId: user.id }, { verificationStatus: 'VERIFIED' }] } : {}) }, include: { user: { select: { fullName: true, expert: true } } } }),
    db.draft.findMany({ where: admin ? {} : { userId: user.id }, select: { draftId: true, userId: true, status: true, createdAt: true, updatedAt: true, template: { select: { title: true, documentTypeId: true } } }, orderBy: { createdAt: 'desc' } }),
    db.documentType.findMany({ select: { documentTypeId: true, typeName: true } }),
    db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 30 }),
    admin ? db.reviewRequest.findMany({ include: { client: { select: { fullName: true } }, student: { select: { user: { select: { fullName: true, expert: true } } } }, review: true, documentVersion: { select: { versionNo: true } } }, orderBy: { requestedAt: 'desc' } }) : listReviewRequests(user, { db }),
  ]);
  const users = rawUsers.map(dashboardUser);
  const students = profiles.map(s => {
    const completed = requests.filter(r => (r.studentId === s.studentId) && r.status === 'completed' && r.review);
    const withDeadline = completed.filter(r => r.requestedCompletionAt);
    return { id: s.studentId, userId: s.userId, name: s.user.fullName, university: s.university, universityId: s.university,
      degree: s.degree, academicYear: s.academicYear, expertId:s.user.expert?.expertId, isAvailable:s.user.expert?.isAvailable??false, verificationStatus: (s.user.expert?.verificationStatus||'PENDING').toLowerCase(),
      expertise: s.expertise, expertiseIds: s.expertise, completedReviews: completed.length,
      rating: null, completionRate: withDeadline.length ? Math.round(withDeadline.filter(r => new Date(r.review.completedAt) <= new Date(r.requestedCompletionAt)).length / withDeadline.length * 100) : null };
  });
  const clients = users.filter(u => u.roles.includes('CLIENT')).map(u => ({ id: u.id, userId: u.id, name: u.fullName, email: u.email }));
  const documents = drafts.map(d => ({ id: d.draftId, ownerClientId: d.userId, typeId: d.template.documentTypeId,
    title: d.template.title || types.find(t => t.documentTypeId === d.template.documentTypeId)?.typeName || 'Agreement',
    documentType: types.find(t => t.documentTypeId === d.template.documentTypeId)?.typeName || 'Agreement',
    clientName: users.find(u => u.id === d.userId)?.fullName || 'Deleted user', status: d.status.toLowerCase(), createdAt: d.createdAt, updatedAt: d.updatedAt }));
  const requestRows = admin ? requests.map(r => ({ id: r.requestId, clientId: r.clientId, studentId: r.studentId, reviewerId:r.studentId, documentId: r.draftId,
    documentTitle: r.documentTitle, clientName: r.client.fullName, studentName: r.student?.user.fullName || 'Unassigned', expertName:r.student?.user.fullName||'Unassigned',
    status: r.status, requestedAt: r.requestedAt, requestedCompletionAt: r.requestedCompletionAt, review: r.review,
    versionNo: r.documentVersion?.versionNo ?? null })) : requests;
  const universities = [...new Set(students.map(s => s.university))].map(name => ({ id: name, name }));
  const expertiseAreas = [...new Set(students.flatMap(s => s.expertise))].map(name => ({ id: name, name }));
  const studentRows = students.map(s => ({ ...s, name: s.name, email: users.find(u => u.id === s.userId)?.email || '' }));
  return { users, experts:students, expertRows:studentRows, students, studentRows, clients, clientRows: clients, documents, documentsWithTypes: documents,
    documentTypes: types.map(t => ({ id: t.documentTypeId, name: t.typeName })), reviewRequests: requestRows, requestRows,
    reviews: requestRows.filter(r => r.review).map(r => r.review), activity: [],
    notifications: notifications.map(n => ({ ...n, id: n.notificationId })), universities, expertiseAreas,
    analytics: admin ? dashboardAnalytics(users, students, documents, requestRows, range) : null };
}
