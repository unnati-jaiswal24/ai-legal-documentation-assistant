import { PrismaClient } from "@prisma/client";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { snapshotLegalSource } from "../src/services/legalSourceSnapshot.js";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required for database seeding");
const schema = new URL(connectionString).searchParams.get("schema") || "public";
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }, { schema }) });

async function main() {
  const existingTypes = await prisma.documentType.count();
  if (existingTypes > 0) {
    console.log("Database already seeded. Skipping seed.");
    return;
  }

  console.log("Seeding SaralDocs 4NF database...");

  // 1. Languages
  const languages = [
    { languageCode: "en", languageName: "English" },
    { languageCode: "hi", languageName: "Hindi" },
    { languageCode: "kn", languageName: "Kannada" },
  ];
  for (const lang of languages) {
    await prisma.language.upsert({
      where: { languageCode: lang.languageCode },
      update: {},
      create: lang,
    });
  }

  // 2. Roles
  const roles = ["CLIENT", "EXPERT", "ADMIN"];
  const roleMap = {};
  for (const roleName of roles) {
    const r = await prisma.role.upsert({
      where: { roleName },
      update: {},
      create: { roleName },
    });
    roleMap[roleName] = r.roleId;
  }

  // 3. Specializations
  const specializations = [
    "Contract Law & Commercial Agreements",
    "Intellectual Property & Licensing",
    "IT Law & Digital Contracts",
  ];
  const specMap = {};
  for (const name of specializations) {
    const s = await prisma.specialization.upsert({
      where: { specializationName: name },
      update: {},
      create: { specializationName: name },
    });
    specMap[name] = s.specializationId;
  }

  // 4. States
  const states = [
    { stateCode: "KA", stateName: "Karnataka" },
    { stateCode: "MH", stateName: "Maharashtra" },
    { stateCode: "DL", stateName: "Delhi (NCT)" },
    { stateCode: "TN", stateName: "Tamil Nadu" },
    { stateCode: "TS", stateName: "Telangana" },
    { stateCode: "WB", stateName: "West Bengal" },
    { stateCode: "GJ", stateName: "Gujarat" },
    { stateCode: "UP", stateName: "Uttar Pradesh" },
  ];
  for (const st of states) {
    await prisma.state.upsert({
      where: { stateCode: st.stateCode },
      update: {},
      create: st,
    });
  }

  // 5. Users (Advocate, Admin, Demo Client)
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash("password123", salt);

  const advocateUser = await prisma.user.create({
    data: {
      userId: "00000000-0000-0000-0000-000000000001",
      fullName: "Advocate Priya Sharma",
      email: "advocate.priya@saraldocs.in",
      passwordHash,
      languageCode: "en",
      userRoles: {
        create: [{ roleId: roleMap["EXPERT"] }],
      },
    },
  });

  await prisma.user.create({
    data: {
      userId: "00000000-0000-0000-0000-000000000002",
      fullName: "SaralDocs Admin",
      email: "admin@saraldocs.in",
      passwordHash,
      languageCode: "en",
      userRoles: {
        create: [{ roleId: roleMap["ADMIN"] }],
      },
    },
  });

  await prisma.user.create({
    data: {
      userId: "00000000-0000-0000-0000-000000000003",
      fullName: "Aarav Mehta",
      email: "aarav.mehta@example.in",
      passwordHash,
      languageCode: "en",
      userRoles: {
        create: [{ roleId: roleMap["CLIENT"] }],
      },
    },
  });

  // Expert record for advocate
  const expert = await prisma.expert.create({
    data: {
      userId: advocateUser.userId,
      barCouncilId: "KAR/1234/2018",
      verificationStatus: "VERIFIED",
      isAvailable: true,
      specializations: {
        create: Object.values(specMap).map((id) => ({ specializationId: id })),
      },
      languages: {
        create: [{ languageCode: "en" }, { languageCode: "kn" }, { languageCode: "hi" }],
      },
    },
  });

  await prisma.studentProfile.create({data:{userId:advocateUser.userId,verificationStatus:'VERIFIED',expertise:Object.keys(specMap),rating:null}});

  // 6. Acts & Act Sections
  const actContract = await prisma.act.create({
    data: {
      actName: "Indian Contract Act",
      actYear: 1872,
      sections: {
        create: [
          { sectionNo: "Section 10", excerpt: "All agreements are contracts if they are made by free consent of parties competent to contract.", lastReviewed: new Date() },
          { sectionNo: "Section 27", excerpt: "Every agreement by which anyone is restrained from exercising a lawful profession is void.", lastReviewed: new Date() },
          { sectionNo: "Section 73", excerpt: "Compensation for loss or damage caused by breach of contract.", lastReviewed: new Date() },
        ],
      },
    },
    include: { sections: true },
  });

  const actCopyright = await prisma.act.create({
    data: {
      actName: "Copyright Act",
      actYear: 1957,
      sections: {
        create: [
          { sectionNo: "Section 17", excerpt: "First owner of copyright: In a contract for service, ownership vests per agreement.", lastReviewed: new Date() },
        ],
      },
    },
    include: { sections: true },
  });

  const actArbitration = await prisma.act.create({
    data: {
      actName: "Arbitration and Conciliation Act",
      actYear: 1996,
      sections: {
        create: [
          { sectionNo: "Section 7", excerpt: "Arbitration agreement to submit disputes to arbitration.", lastReviewed: new Date() },
        ],
      },
    },
    include: { sections: true },
  });

  const sec10 = actContract.sections.find((s) => s.sectionNo === "Section 10");
  const sec73 = actContract.sections.find((s) => s.sectionNo === "Section 73");
  const sec17 = actCopyright.sections.find((s) => s.sectionNo === "Section 17");
  const sec7 = actArbitration.sections.find((s) => s.sectionNo === "Section 7");

  // 7. Clauses
  const clauseDefinitions = [
    {
      code: "PARTIES_PREAMBLE",
      title: "Parties & Engagement",
      legal: 'This Freelance Service Agreement is entered into on {{effective_date}} by and between {{freelancer_name}} ("Freelancer") and {{client_name}} ("Client"). The Freelancer acts strictly as an independent contractor under Section 10 of the Indian Contract Act, 1872.',
      plain: "Identifies the freelancer and client entering into the contract and confirms an independent contractor relationship.",
      sectionId: sec10.sectionId,
      isOptional: false,
    },
    {
      code: "SCOPE_AND_DELIVERABLES",
      title: "Scope of Work & Deliverables",
      legal: "The Freelancer agrees to perform the following services and supply the deliverables described herein: {{scope_description}}. Key deliverables include: {{deliverables}}.",
      plain: "Outlines the exact services, deliverables, and milestones expected from the freelancer.",
      sectionId: sec10.sectionId,
      isOptional: false,
    },
    {
      code: "FEES_AND_PAYMENT",
      title: "Fees, Taxes & Payment Schedule",
      legal: "In consideration of the Services, the Client shall pay the Freelancer a total agreed fee of INR {{fee_amount}}. Invoices submitted by the Freelancer shall be payable within {{payment_days}} days of receipt. All statutory taxes including GST and TDS deductions shall apply as per Indian tax law.",
      plain: "Specifies the total compensation in Indian Rupees and the number of days the client has to pay invoices.",
      sectionId: sec73.sectionId,
      isOptional: false,
    },
    {
      code: "IP_ASSIGNMENT",
      title: "Intellectual Property Ownership",
      legal: "Subject to full receipt of the agreed compensation, all right, title, and intellectual property interest in the final deliverables shall transfer and vest in the Client pursuant to Section 17 of the Copyright Act, 1957. The Freelancer retains rights to pre-existing background tools and methodologies.",
      plain: "Clarifies that the client owns the finished work product once full payment is made.",
      sectionId: sec17.sectionId,
      isOptional: false,
    },
    {
      code: "CONFIDENTIALITY_NDA",
      title: "Confidentiality & Non-Disclosure",
      legal: "Both parties agree to treat all proprietary and technical information disclosed during this engagement as confidential, and shall not disclose such information to third parties without prior written consent.",
      plain: "Protects confidential business, project, and technical data shared between the parties.",
      sectionId: sec10.sectionId,
      isOptional: true,
    },
    {
      code: "TERMINATION_AND_NOTICE",
      title: "Termination & Notice",
      legal: "Either party may terminate this Agreement by providing {{notice_days}} days written notice. In the event of termination, the Client shall pay for all satisfactory deliverables completed up to the effective termination date.",
      plain: "Explains the advance notice required for either party to exit the contract fairly.",
      sectionId: sec10.sectionId,
      isOptional: false,
    },
    {
      code: "DISPUTE_ARBITRATION",
      title: "Governing Law & Dispute Resolution",
      legal: "This Agreement shall be governed by the laws of India and the jurisdiction of {{governing_law}}. Any dispute arising hereunder shall be referred to arbitration under the Arbitration and Conciliation Act, 1996, seated at {{arbitration_city}}.",
      plain: "Specifies that Indian law governs the contract and designates arbitration for resolving disputes.",
      sectionId: sec7.sectionId,
      isOptional: false,
    },
  ];

  const createdClauses = [];
  for (const c of clauseDefinitions) {
    const clause = await prisma.clause.create({
      data: {
        clauseCode: c.code,
        texts: {
          create: [
            {
              languageCode: "en",
              title: c.title,
              legalText: c.legal,
              plainText: c.plain,
            },
          ],
        },
        sources: {
          create: [{ sectionId: c.sectionId }],
        },
      },
    });
    // Development fixtures, preserving the existing seed's approved-template setup.
    // This is not a production legal approval workflow.
    const section = await prisma.actSection.findUnique({ where: { sectionId: c.sectionId }, include: { act: true } });
    const version = await prisma.clauseVersion.create({ data: {
      clauseId: clause.clauseId, versionNo: 1, status: "DRAFT",
      changeSummary: "Development seed fixture; not a production legal approval.",
      texts: { create: [{ languageCode: "en", title: c.title, legalText: c.legal, plainText: c.plain }] },
      sources: { create: [{ sectionId: c.sectionId, sourceSnapshot: snapshotLegalSource(section) }] },
    } });
    await prisma.clauseVersion.update({ where: { clauseVersionId: version.clauseVersionId }, data: { status: "APPROVED" } });
    createdClauses.push({ ...clause, clauseVersionId: version.clauseVersionId, isOptional: c.isOptional });
  }

  // 8. Document Type
  const docType = await prisma.documentType.create({
    data: {
      typeName: "Freelance Service Agreement",
      code: "FREELANCE_SERVICE_AGREEMENT",
      description: "Independent contractor agreement between an individual service provider and client under Indian law.",
      specializationId: specMap["Contract Law & Commercial Agreements"],
    },
  });

  // 9. Template (DRAFT first to allow adding review, states, and clauses before approving)
  const template = await prisma.template.create({
    data: {
      documentTypeId: docType.documentTypeId,
      title: docType.typeName,
      versionNo: 1,
      status: "DRAFT",
      states: {
        create: [
          { stateCode: "KA" },
          { stateCode: "MH" },
          { stateCode: "DL" },
          { stateCode: "TN" },
        ],
      },
      clauses: {
        create: createdClauses.map((c, index) => ({
          clauseId: c.clauseId,
          clauseVersionId: c.clauseVersionId,
          position: index + 1,
          isOptional: c.isOptional,
        })),
      },
      reviews: {
        create: [
          {
            expertId: expert.expertId,
            outcome: "APPROVED",
            comments: "Reviewed against Indian Contract Act 1872, Copyright Act 1957, and Arbitration Act 1996. Legally compliant.",
          },
        ],
      },
    },
  });

  // 10. Template Fields & Multi-Language Labels
  const fields = [
    { key: "effective_date", type: "date", required: true, label: "Agreement Start Date", help: "Select the date when project work officially begins." },
    { key: "freelancer_name", type: "text", required: true, label: "Freelancer Full Name", help: "Your legal name as it appears on your PAN or official ID." },
    { key: "client_name", type: "text", required: true, label: "Client / Company Name", help: "The legal name of the hiring entity or individual." },
    { key: "scope_description", type: "text", required: true, label: "Scope of Work & Services", help: "Briefly describe the key services and activities you will carry out." },
    { key: "deliverables", type: "text", required: true, label: "Key Deliverables & Output", help: "List the specific deliverables (e.g. Figma files, source code, final reports)." },
    { key: "fee_amount", type: "amount", required: true, label: "Total Contractual Fee (INR)", help: "Total project fee in Indian Rupees." },
    { key: "payment_days", type: "number", required: true, label: "Payment Window (Days)", help: "Number of days allowed for client payment upon invoice receipt (e.g. 15 or 30)." },
    { key: "include_nda", type: "boolean", required: false, label: "Include Mutual NDA Clause", help: "Check yes if you want confidentiality protection for project data." },
    { key: "notice_days", type: "number", required: true, label: "Notice Period for Termination (Days)", help: "Number of days written notice required to terminate this contract." },
    { key: "governing_law", type: "text", required: true, label: "Governing State Law", help: "The Indian state whose courts have jurisdiction (e.g. Karnataka, Maharashtra)." },
    { key: "arbitration_city", type: "text", required: true, label: "Arbitration Seat / City", help: "City where any arbitration proceedings will be conducted (e.g. Bengaluru, Mumbai)." },
  ];

  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    await prisma.templateField.create({
      data: {
        templateId: template.templateId,
        fieldKey: f.key,
        dataType: f.type,
        isRequired: f.required,
        displayOrder: i + 1,
        labels: {
          create: [
            {
              languageCode: "en",
              labelPlain: f.label,
              helpText: f.help,
            },
          ],
        },
      },
    });
  }

  // 11. Finally, set status to APPROVED (satisfies Trigger R5)
  await prisma.template.update({
    where: { templateId: template.templateId },
    data: { status: "APPROVED" },
  });

  console.log("Database seeded successfully with 4NF Freelance Service Agreement template!");
}

main()
  .catch((e) => {
    console.error("Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
