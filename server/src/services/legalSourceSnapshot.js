import { z } from "zod";

export const legalSourceSnapshotSchema = z.object({
  sectionId: z.number().int().positive(),
  actId: z.number().int().positive(),
  actName: z.string(),
  actYear: z.number().int(),
  sectionNo: z.string(),
  excerpt: z.string(),
  lastReviewed: z.string().nullable(),
});

export function snapshotLegalSource(section) {
  return legalSourceSnapshotSchema.parse({
    sectionId: section.sectionId, actId: section.actId,
    actName: section.act.actName, actYear: section.act.actYear,
    sectionNo: section.sectionNo, excerpt: section.excerpt,
    lastReviewed: section.lastReviewed?.toISOString().slice(0, 10) || null,
  });
}
