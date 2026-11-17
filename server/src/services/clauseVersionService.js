import { z } from "zod";
import { prisma } from "../lib/db.js";
import { legalSourceSnapshotSchema, snapshotLegalSource } from "./legalSourceSnapshot.js";

export class ClauseVersionError extends Error {
  constructor(message, code, status = 409) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// Shared by catalog and assembly. There is deliberately no live-text fallback.
export function pinnedClauseMaterial(link) {
  const version = link.clauseVersion;
  if (!link.clauseVersionId || !version || version.clauseVersionId !== link.clauseVersionId
    || version.clauseId !== link.clauseId || !["APPROVED", "ARCHIVED"].includes(version.status)) {
    throw new ClauseVersionError("Template clause has no approved version pin.", "invalid_clause_version");
  }
  return {
    version,
    texts: version.texts,
    sources: version.sources.map((source) => {
      const parsed = legalSourceSnapshotSchema.safeParse(source.sourceSnapshot);
      if (!parsed.success || parsed.data.sectionId !== source.sectionId) {
        throw new ClauseVersionError("Clause source snapshot is invalid.", "invalid_clause_source");
      }
      return { ...parsed.data, note: source.note ?? null };
    }),
  };
}

const textSchema = z.object({
  languageCode: z.string().trim().min(1).max(20),
  title: z.string().trim().min(1).max(500),
  legalText: z.string().trim().min(1).max(50000),
  plainText: z.string().max(50000),
}).strict();
const inputSchema = z.object({
  clauseId: z.number().int().positive(),
  fromVersionId: z.number().int().positive(),
  // PostgreSQL/legacy seed IDs include UUID-shaped values with reserved version bits.
  createdByUserId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
  changeSummary: z.string().trim().min(1).max(2000),
  texts: z.array(textSchema).min(1).max(50).optional(),
  sources: z.array(z.object({ sectionId: z.number().int().positive(), note: z.string().max(2000).nullable().optional() }).strict()).max(100).optional(),
}).strict();

/** Human authoring primitive for the later Admin Studio. Never approves/publishes.
 * Every edit creates a new DRAFT and leaves its source version/pins untouched.
 */
export async function createClauseDraftVersion(input, { db = prisma } = {}) {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new ClauseVersionError("Invalid clause draft input.", "invalid_input", 400);
  const data = parsed.data;
  if (data.texts && new Set(data.texts.map((t) => t.languageCode)).size !== data.texts.length
    || data.sources && new Set(data.sources.map((s) => s.sectionId)).size !== data.sources.length) {
    throw new ClauseVersionError("Duplicate languages or source sections.", "invalid_input", 400);
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await db.$transaction(async (tx) => {
        const actor = await tx.user.findUnique({
          where: { userId: data.createdByUserId }, include: { userRoles: { include: { role: true } } },
        });
        if (!actor?.userRoles.some(({ role }) => role.roleName === "ADMIN")) {
          throw new ClauseVersionError("Admin authorization required.", "forbidden", 403);
        }
        const clause = await tx.clause.findUnique({ where: { clauseId: data.clauseId } });
        if (!clause) throw new ClauseVersionError("Clause not found.", "clause_not_found", 404);
        // A no-op row write locks the stable clause for sequential version allocation.
        await tx.clause.update({ where: { clauseId: clause.clauseId }, data: { clauseCode: clause.clauseCode } });
        const base = await tx.clauseVersion.findFirst({
          where: { clauseVersionId: data.fromVersionId, clauseId: data.clauseId },
          include: { texts: true, sources: true },
        });
        if (!base) throw new ClauseVersionError("Source clause version not found.", "version_not_found", 404);
        const latest = await tx.clauseVersion.findFirst({ where: { clauseId: data.clauseId }, orderBy: { versionNo: "desc" } });
        const texts = data.texts ?? base.texts.map(({ languageCode, title, legalText, plainText }) => ({ languageCode, title, legalText, plainText }));
        const languages = await tx.language.findMany({ where: { languageCode: { in: texts.map((t) => t.languageCode) } } });
        if (languages.length !== texts.length) throw new ClauseVersionError("Unknown clause language.", "invalid_language", 400);
        let sources;
        if (data.sources) {
          const sections = await tx.actSection.findMany({ where: { sectionId: { in: data.sources.map((s) => s.sectionId) } }, include: { act: true } });
          if (sections.length !== data.sources.length) throw new ClauseVersionError("Unknown legal source.", "invalid_source", 400);
          sources = data.sources.map(({ sectionId, note }) => ({
            sectionId, note: note ?? null, sourceSnapshot: snapshotLegalSource(sections.find((s) => s.sectionId === sectionId)),
          }));
        } else {
          sources = base.sources.map(({ sectionId, note, sourceSnapshot }) => ({ sectionId, note, sourceSnapshot }));
        }
        const version = await tx.clauseVersion.create({ data: {
          clauseId: data.clauseId, versionNo: latest.versionNo + 1, status: "DRAFT",
          createdByUserId: data.createdByUserId, changeSummary: data.changeSummary,
          texts: { create: texts }, sources: { create: sources },
        }, include: { texts: true, sources: true } });
        await tx.auditLog.create({ data: {
          userId: data.createdByUserId, action: "CLAUSE_VERSION_CREATED", entityType: "ClauseVersion", entityId: String(version.clauseVersionId),
        } });
        return version;
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error.code !== "P2034" || attempt === 2) throw error;
    }
  }
}
