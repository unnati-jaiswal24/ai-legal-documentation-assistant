import { call } from '../api/client';
export async function getStudentProfile(studentId) { return (await call('/dashboard')).studentRows.find(s => s.id === studentId) || null; }
export const listStudents = () => call('/students');
export function updateStudentProfile(studentId, updates) {
  const { expertiseIds, verificationStatus, ...fields } = updates;
  return call(`/students/${studentId}/profile`, { method: 'PUT', body: { ...fields,
    ...(expertiseIds !== undefined ? { expertise: expertiseIds } : {}),
    ...(verificationStatus ? { verificationStatus: verificationStatus.toUpperCase() } : {}) } });
}
export function onboardStudent({ fullName, email, password, university, universityId, degree, academicYear, expertiseIds = [], verificationStatus = 'pending' }) {
  return call('/admin/students', { method: 'POST', body: { fullName, email, password,
    university: university || universityId, degree, academicYear: Number(academicYear),
    expertise: expertiseIds, verificationStatus: verificationStatus.toUpperCase() } });
}
