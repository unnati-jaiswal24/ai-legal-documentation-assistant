import bcrypt from "bcryptjs";
import { prisma } from "../lib/db.js";

async function seedStudents() {
  console.log("Seeding verified experts into PostgreSQL...");

  // Legacy script name; all created accounts now use EXPERT.
  let studentRole = await prisma.role.findUnique({ where: { roleName: "EXPERT" } });
  if (!studentRole) {
    studentRole = await prisma.role.create({ data: { roleName: "EXPERT" } });
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash("Student@123", salt);

  const students = [
    {
      fullName: "Ishita Kapoor",
      email: "ishita.kapoor@nlsiu.ac.in",
      university: "National Law School of India University, Bengaluru",
      degree: "B.A. LL.B. (Hons.)",
      academicYear: 4,
      expertise: ["Contracts", "Freelance Agreements", "IP Licensing"],
      completedReviews: 14,
      rating: 4.9,
    },
    {
      fullName: "Aarav Mehta",
      email: "aarav.mehta@nludelhi.ac.in",
      university: "National Law University, Delhi",
      degree: "B.A. LL.B. (Hons.)",
      academicYear: 5,
      expertise: ["Service Contracts", "Dispute Resolution", "Confidentiality"],
      completedReviews: 9,
      rating: 4.8,
    },
    {
      fullName: "Meera Das",
      email: "meera.das@slspune.ac.in",
      university: "Symbiosis Law School, Pune",
      degree: "B.B.A. LL.B.",
      academicYear: 3,
      expertise: ["Freelance Agreements", "Non-Disclosure Agreements"],
      completedReviews: 6,
      rating: 5.0,
    },
  ];

  for (const s of students) {
    let user = await prisma.user.findUnique({ where: { email: s.email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          fullName: s.fullName,
          email: s.email,
          passwordHash,
          languageCode: "en",
          userRoles: {
            create: [{ roleId: studentRole.roleId }],
          },
        },
      });
    }

    await prisma.expert.upsert({where:{userId:user.userId},create:{userId:user.userId,verificationStatus:'VERIFIED'},update:{}});
    const existingProfile = await prisma.studentProfile.findUnique({ where: { userId: user.userId } });
    if (!existingProfile) {
      await prisma.studentProfile.create({
        data: {
          userId: user.userId,
          university: s.university,
          degree: s.degree,
          academicYear: s.academicYear,
          verificationStatus: "VERIFIED",
          expertise: s.expertise,
          completedReviews: s.completedReviews,
          rating: s.rating,
        },
      });
    }
  }

  console.log("Successfully seeded verified experts.");
  process.exit(0);
}

seedStudents().catch((err) => {
  console.error("Failed to seed students:", err);
  process.exit(1);
});

