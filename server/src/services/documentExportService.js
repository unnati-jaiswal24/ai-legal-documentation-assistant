import PDFDocument from "pdfkit";
import { prisma, audit } from "../lib/db.js";
import { assembleAgreement } from "./templateEngine.js";

/**
 * Compiles and generates exportable document files for a validated draft.
 * Records the new version in `document_versions` and `document_files`.
 *
 * @param {string} draftId
 * @param {string} userId
 */
export async function generateDocumentVersion(draftId, userId) {
  const assembled = await assembleAgreement(draftId);

  // Determine next version number
  const latestVersion = await prisma.documentVersion.findFirst({
    where: { draftId },
    orderBy: { versionNo: "desc" },
  });

  const nextVersionNo = (latestVersion?.versionNo || 0) + 1;

  // Create version in transaction
  const version = await prisma.documentVersion.create({
    data: {
      draftId,
      versionNo: nextVersionNo,
      files: {
        create: [
          {
            fileFormat: "PDF",
            fileUrl: `/api/drafts/${draftId}/download/${nextVersionNo}/pdf`,
          },
          {
            fileFormat: "DOCX",
            fileUrl: `/api/drafts/${draftId}/download/${nextVersionNo}/docx`,
          },
        ],
      },
    },
    include: {
      files: true,
    },
  });

  // Update draft status to GENERATED
  await prisma.draft.update({
    where: { draftId },
    data: { status: "GENERATED" },
  });

  await audit(prisma, userId, "DOCUMENT_GENERATED", "DocumentVersion", version.versionId);

  return {
    id: version.versionId,
    draftId,
    versionNo: version.versionNo,
    generatedAt: version.generatedAt.toISOString(),
    status: "GENERATED",
    files: version.files.map((f) => ({
      format: f.fileFormat.toLowerCase(),
      fileUrl: f.fileUrl,
    })),
    // Fallback fileUrl for legacy client compatibility
    fileUrl: `/api/drafts/${draftId}/download/${nextVersionNo}/pdf`,
    format: "pdf",
    contentText: assembled.fullDocumentText,
  };
}

/**
 * Generates genuine PDF binary Buffer using PDFKit.
 *
 * @param {string} draftId
 * @returns {Promise<Buffer>}
 */
export async function generatePdfBuffer(draftId) {
  const assembled = await assembleAgreement(draftId);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        margin: 54,
        size: "A4",
        info: {
          Title: assembled.templateTitle || "Legal Agreement",
          Author: "SaralDocs Assistant",
          Subject: "Indian Freelance Service Agreement",
        },
      });

      const buffers = [];
      doc.on("data", (chunk) => buffers.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(buffers)));
      doc.on("error", (err) => reject(err));

      // Title
      doc
        .fontSize(18)
        .font("Helvetica-Bold")
        .fillColor("#1f3a24")
        .text((assembled.templateTitle || "FREELANCE SERVICE AGREEMENT").toUpperCase(), { align: "center" });

      doc.moveDown(0.4);
      doc
        .fontSize(9)
        .font("Helvetica")
        .fillColor("#556054")
        .text(`Governed by the Indian Contract Act, 1872 · Document Version ${assembled.versionNo}.0`, { align: "center" });

      doc.moveDown(0.8);

      // Horizontal divider
      doc
        .strokeColor("#d1dbcf")
        .lineWidth(1)
        .moveTo(54, doc.y)
        .lineTo(doc.page.width - 54, doc.y)
        .stroke();

      doc.moveDown(1);

      // Clauses
      assembled.clauses.forEach((clause, index) => {
        doc
          .fontSize(11)
          .font("Helvetica-Bold")
          .fillColor("#243126")
          .text(`${index + 1}. ${clause.title || clause.clauseCode}`);

        doc.moveDown(0.3);

        doc
          .fontSize(9.5)
          .font("Helvetica")
          .fillColor("#333f34")
          .text(clause.legalText || "", {
            align: "justify",
            lineGap: 2.5,
          });

        if (clause.source) {
          doc.moveDown(0.2);
          doc
            .fontSize(8)
            .font("Helvetica-Oblique")
            .fillColor("#778376")
            .text(`Statutory Reference: ${clause.source}`);
        }

        doc.moveDown(0.9);
      });

      // Signatures
      doc.moveDown(1.5);
      doc
        .fontSize(11)
        .font("Helvetica-Bold")
        .fillColor("#1f3a24")
        .text("SIGNATURES & ACKNOWLEDGEMENT");

      doc.moveDown(0.5);
      doc
        .fontSize(8.5)
        .font("Helvetica")
        .fillColor("#556054")
        .text("IN WITNESS WHEREOF, the parties hereto have executed this Agreement as of the date first above written.");

      doc.moveDown(3);

      const y = doc.y;
      // Client signature box
      doc
        .strokeColor("#9aa698")
        .lineWidth(1)
        .moveTo(54, y)
        .lineTo(240, y)
        .stroke();
      doc
        .fontSize(8.5)
        .font("Helvetica-Bold")
        .fillColor("#243126")
        .text("For Client / Company", 54, y + 6);
      doc
        .fontSize(8)
        .font("Helvetica")
        .fillColor("#6d776b")
        .text("Authorized Signatory", 54, y + 17);

      // Freelancer signature box
      doc
        .strokeColor("#9aa698")
        .lineWidth(1)
        .moveTo(330, y)
        .lineTo(doc.page.width - 54, y)
        .stroke();
      doc
        .fontSize(8.5)
        .font("Helvetica-Bold")
        .fillColor("#243126")
        .text("For Freelancer / Contractor", 330, y + 6);
      doc
        .fontSize(8)
        .font("Helvetica")
        .fillColor("#6d776b")
        .text("Signature & Date", 330, y + 17);

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Returns formatted text/HTML for download.
 *
 * @param {string} draftId
 */
export async function getDocumentExportContent(draftId) {
  const assembled = await assembleAgreement(draftId);
  return assembled.fullDocumentText;
}

