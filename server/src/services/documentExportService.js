import { transitionDraft,retryPause,isSerializationConflict,transactionConflict } from './draftStateService.js';
import PDFDocument from "pdfkit";
import { prisma } from "../lib/db.js";
import { loadAgreementDraft, assembleAgreementData } from "./templateEngine.js";
import { validateDraftData } from "./validationService.js";
import { agreementSnapshotSchema, createAgreementSnapshot, hashSnapshot } from "./agreementSnapshot.js";

export class DocumentExportError extends Error {
  constructor(message, code, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** Assemble exactly once inside the transaction that records the version. */
export async function generateDocumentVersion(draftId, userId, { db = prisma } = {}) {
  if (!userId) throw new DocumentExportError("Authentication required.", "authentication_required", 401);
  // Serializable transactions plus a draft row write serialize version allocation.
  // Retry PostgreSQL serialization/deadlock conflicts, never arbitrary failures.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await db.$transaction(async (tx) => {
        const draft = await tx.draft.findFirst({ where: { draftId, userId } });
        if (!draft) throw new DocumentExportError("Draft not found.", "draft_not_found", 404);

        await transitionDraft(tx,draft,"GENERATED",{generation:true});
        const loaded = await loadAgreementDraft(draftId, tx);
        const assembled = assembleAgreementData(loaded, draft.languageCode);
        const validation = validateDraftData(loaded, assembled);
        if (!validation.isValid) throw Object.assign(new DocumentExportError('Resolve validation errors before generating.', 'draft_validation_failed', 422), { details: validation });
        const generatedAt = new Date();
        const snapshot = createAgreementSnapshot(assembled, generatedAt);
        const contentHash = hashSnapshot(snapshot);
        const latest = await tx.documentVersion.findFirst({
          where: { draftId }, orderBy: { versionNo: "desc" },
        });
        const nextVersionNo = (latest?.versionNo || 0) + 1;
        const fileUrl = `/api/drafts/${draftId}/download/${nextVersionNo}/pdf`;
        const version = await tx.documentVersion.create({
          data: {
            draftId,
            versionNo: nextVersionNo,
            generatedAt,
            contentText: snapshot.contentText,
            contentJson: snapshot,
            contentHash,
            templateId: snapshot.template.templateId,
            templateVersionNo: snapshot.template.versionNo,
            generatedByUserId: userId,
            files: { create: [
              { fileFormat: "PDF", fileUrl },
              { fileFormat: "DOCX", fileUrl: `/api/drafts/${draftId}/download/${nextVersionNo}/docx` },
            ] },
          },
          include: { files: true },
        });
        // Failure rolls back generation as well as its status/file metadata.
        await tx.auditLog.create({ data: {
          userId, action: "DOCUMENT_GENERATED", entityType: "DocumentVersion",
          entityId: String(version.versionId),
        } });
        return {
          id: version.versionId,
          draftId,
          versionNo: version.versionNo,
          generatedAt: version.generatedAt.toISOString(),
          status: "GENERATED",
          files: version.files.map((f) => ({ format: f.fileFormat.toLowerCase(), fileUrl: f.fileUrl })),
          fileUrl,
          format: "pdf",
          contentText: snapshot.contentText,
          contentHash,
        };
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (!isSerializationConflict(error)) throw error;
      if(attempt===4)throw transactionConflict();
      await retryPause(attempt);
    }
  }
}

/** Owned historical reads never assemble a live draft or load current clauses. */
export async function getDocumentVersionSnapshot(draftId, versionNo, userId, { db = prisma } = {}) {
  if (!userId) throw new DocumentExportError("Authentication required.", "authentication_required", 401);
  if (!Number.isSafeInteger(versionNo) || versionNo < 1) {
    throw new DocumentExportError("Invalid document version.", "invalid_version", 400);
  }
  const version = await db.documentVersion.findFirst({
    where: { draftId, versionNo, draft: { userId } },
  });
  if (!version) throw new DocumentExportError("Document version not found.", "version_not_found", 404);
  if (!version.contentJson || !version.contentHash || version.contentText === null) {
    throw new DocumentExportError(
      "This legacy version has no saved snapshot. Generate a new version to create an immutable document.",
      "snapshot_unavailable", 409,
    );
  }
  const parsed = agreementSnapshotSchema.safeParse(version.contentJson);
  if (!parsed.success || hashSnapshot(version.contentJson) !== version.contentHash
    || version.contentText !== version.contentJson.contentText
    || version.draftId !== version.contentJson.draftId
    || version.templateId !== version.contentJson.template.templateId
    || version.templateVersionNo !== version.contentJson.template.versionNo
    || version.generatedAt.toISOString() !== version.contentJson.generatedAt) {
    throw new DocumentExportError("Document snapshot integrity check failed.", "snapshot_integrity_error", 409);
  }
  return version;
}

export async function generatePdfBuffer(draftId, versionNo, userId, options) {
  const version = await getDocumentVersionSnapshot(draftId, versionNo, userId, options);
  return renderSnapshotPdf(version.contentJson, version.versionNo);
}

export async function getDocumentExportContent(draftId, versionNo, userId, options) {
  const version = await getDocumentVersionSnapshot(draftId, versionNo, userId, options);
  return version.contentText;
}

/** Pure renderer: accepts persisted content, has no database or model access. */
export function renderSnapshotPdf(snapshot, versionNo) {
  const assembled = {
    templateTitle: snapshot.template.documentType,
    versionNo,
    clauses: snapshot.clauses,
  };
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        margin: 54,
        size: "A4",
        info: {
          Title: assembled.templateTitle || "Legal Agreement",
          Author: "SaralDocs Assistant",
          Subject: "Indian Freelance Service Agreement",
          CreationDate: new Date(snapshot.generatedAt),
          ModDate: new Date(snapshot.generatedAt),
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
        .text(`Name: ${snapshot.fields.client_name || "[CLIENT NAME]"}\nDate: ${snapshot.fields.effective_date || "the Effective Date"}`, 54, y + 17, { width: 186 });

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
        .text(`Name: ${snapshot.fields.freelancer_name || "[FREELANCER NAME]"}\nDate: ${snapshot.fields.effective_date || "the Effective Date"}`, 330, y + 17, { width: 211 });

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

