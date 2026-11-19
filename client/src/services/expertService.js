import { call } from '../api/client';
export async function getExpertProfile(reviewerId) { return (await call('/dashboard')).expertRows.find(s => s.id === reviewerId) || null; }
export const listExperts = async () => (await call('/experts')).filter(e=>e.reviewerId).map(e=>({...e,id:e.reviewerId}));
export function updateExpertProfile(reviewerId, updates) {
  const { expertiseIds, verificationStatus, ...fields } = updates;
  return call(`/expert-profiles/${reviewerId}`, { method: 'PUT', body: { ...fields,
    ...(expertiseIds !== undefined ? { expertise: expertiseIds } : {}),
    ...(verificationStatus ? { verificationStatus: verificationStatus.toUpperCase() } : {}) } });
}
export function onboardExpert({ fullName, email, password, university, universityId, degree, academicYear, expertiseIds = [], verificationStatus = 'pending' }) {
  return call('/admin/experts', { method: 'POST', body: { fullName, email, password,
    university: university || universityId, degree, academicYear: academicYear ? Number(academicYear) : null,
    expertise: expertiseIds, verificationStatus: verificationStatus.toUpperCase() } });
}
