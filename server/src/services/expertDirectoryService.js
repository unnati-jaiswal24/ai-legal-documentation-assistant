import { prisma } from '../lib/db.js';

// Both consultations and version reviews use these same EXPERT identities.
export async function expertDirectory({ db = prisma } = {}) {
  const experts = await db.expert.findMany({
    where: { verificationStatus: 'VERIFIED', user: { deletedAt: null, userRoles: { some: { role: { roleName: 'EXPERT' } } } } },
    include: { user: { select: { userId: true, fullName: true, studentProfile: true } }, specializations: { include: { specialization: true } }, languages: true },
    orderBy: { expertId: 'asc' },
  });
  return experts.map(expert => {
    const profile = expert.user.studentProfile;
    const expertise = [...new Set([...(profile?.expertise || []), ...expert.specializations.map(s => s.specialization.specializationName)])];
    return { id: expert.expertId, expertId: expert.expertId, reviewerId: profile?.studentId || null,
      userId: expert.userId, name: expert.user.fullName, barCouncilId: expert.barCouncilId,
      expertise, specialization: expertise.join(', '), isAvailable: expert.isAvailable,
      verificationStatus: 'verified', university: profile?.university || null, degree: profile?.degree || null,
      academicYear: profile?.academicYear || null, languages: expert.languages.map(l => l.languageCode) };
  });
}
