import { documents } from './mockDocuments.js';
import { notifications, recentActivity, reviewRequests, reviews } from './mockReviews.js';
import { clientProfiles, commonUsers, studentProfiles } from './mockUsers.js';

export function getStoredOnboardedStudents() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem('saraldocs_onboarded_students');
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveStoredOnboardedStudents(students) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem('saraldocs_onboarded_students', JSON.stringify(students));
  } catch {}
}

export const dashboardMockStore = {
  users: structuredClone(commonUsers),
  clients: structuredClone(clientProfiles),
  students: getStoredOnboardedStudents(),
  documents: structuredClone(documents),
  reviewRequests: structuredClone(reviewRequests),
  reviews: structuredClone(reviews),
  notifications: structuredClone(notifications),
  activity: structuredClone(recentActivity),
};
