import { z } from "zod";
export const clauseSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(160),
  legalText: z.string().trim().min(1).max(5000),
  reviewStatus: z.literal("advocate_reviewed"),
}).strict();

export const explanationsSchema = z.object({
  explanations: z.array(z.object({
    clauseId: z.string().min(1).max(100),
    explanation: z.string().trim().min(1).max(1200),
  }).strict()).max(20),
}).strict();

export const questionnaireGuidanceSchema = z.object({
  guidance: z.array(z.object({
    fieldKey: z.string(),
    explanation: z.string().trim().min(1).max(700),
    questions: z.array(z.string().trim().min(1).max(220)).max(3),
  }).strict()).max(10),
}).strict();

export const singleExplanationSchema = z.object({clauseId:z.string().min(1).max(100),summary:z.string().trim().min(1).max(1200),practicalEffect:z.string().trim().min(1).max(1200),thingsToCheck:z.array(z.string().trim().min(1).max(300)).max(5),sourceIds:z.array(z.string().min(1).max(100)).min(1).max(20)}).strict();
