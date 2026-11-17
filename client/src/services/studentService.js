import { api } from '../api/client';
import { dashboardMockStore, saveStoredOnboardedStudents } from '../data/dashboardMockStore';

export async function getStudentProfile(studentId) {
  try {
    const list = await listStudents();
    return list.find((profile) => String(profile.id) === String(studentId)) || null;
  } catch {
    return structuredClone(dashboardMockStore.students.find((profile) => profile.id === studentId) || null);
  }
}

export async function listStudents() {
  try {
    const dbStudents = await api.students();
    if (Array.isArray(dbStudents) && dbStudents.length > 0) {
      return dbStudents.map((s) => ({
        id: s.id,
        userId: s.userId,
        name: s.name,
        fullName: s.name,
        email: s.email,
        university: s.university,
        degree: s.degree,
        academicYear: s.academicYear,
        expertise: Array.isArray(s.expertise) ? s.expertise : [],
        verificationStatus: s.verificationStatus || 'verified',
        completedReviews: s.completedReviews || 0,
        rating: s.rating || 5.0,
      }));
    }
  } catch {
    // fallback to local mock store
  }
  return structuredClone(dashboardMockStore.students);
}

export async function updateStudentProfile(studentId, updates) {
  const profile = dashboardMockStore.students.find((item) => item.id === studentId);
  if (!profile) throw new Error('The student profile could not be found.');
  Object.assign(profile, updates);
  saveStoredOnboardedStudents(dashboardMockStore.students);
  return structuredClone(profile);
}

export async function onboardStudent({ fullName, email, password, universityId, degree, academicYear, expertiseIds, verificationStatus = 'verified' }) {
  const userId = `user-student-${Date.now()}`;
  const studentId = `student-${Date.now()}`;
  const newUser = {
    id: userId,
    fullName,
    email,
    password: password || 'password123',
    role: 'LAW_STUDENT',
    status: 'active',
    createdAt: new Date().toISOString(),
  };
  const newStudent = {
    id: studentId,
    userId,
    universityId: universityId || 'university-nlsiu',
    degree: degree || 'B.A. LL.B. (Hons.)',
    academicYear: Number(academicYear) || 3,
    graduationYear: new Date().getFullYear() + (5 - (Number(academicYear) || 3)),
    expertiseIds: expertiseIds || ['expertise-contracts'],
    verificationStatus,
    completedReviews: 0,
    rating: null,
    completionRate: null,
  };

  dashboardMockStore.users.push(newUser);
  dashboardMockStore.students.push(newStudent);
  saveStoredOnboardedStudents(dashboardMockStore.students);

  try {
    const raw = localStorage.getItem('saraldocs_registered_users');
    const users = raw ? JSON.parse(raw) : [];
    users.push(newUser);
    localStorage.setItem('saraldocs_registered_users', JSON.stringify(users));
  } catch {}

  return { user: newUser, student: newStudent };
}
