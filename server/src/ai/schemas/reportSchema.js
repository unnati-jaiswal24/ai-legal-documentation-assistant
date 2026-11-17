import { z } from "zod";
const reportInputFieldSchema = z.object({
  key: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  label: z.string().trim().min(1).max(120),
  value: z.union([
    z.string().max(2000),
    z.number().finite(),
    z.boolean(),
  ]),
}).strict();

export const reportInputSchema = z.object({
  templateTitle: z.string().trim().min(1).max(140),
  fields: z.array(reportInputFieldSchema).min(1).max(20),
}).strict();

export const generatedReportSchema = z.object({
  overview: z.string().trim().min(1).max(1200),
  sections: z.array(z.object({
    heading: z.string().trim().min(1).max(100),
    content: z.string().trim().min(1).max(1200),
  }).strict()).min(1).max(6),
}).strict();

