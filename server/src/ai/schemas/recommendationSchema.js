import { z } from 'zod';
export const recommendationSchema=z.object({recommendations:z.array(z.object({templateClauseId:z.string().min(1).max(100),recommended:z.boolean(),confidence:z.number().min(0).max(1),reason:z.string().trim().min(1).max(700),evidenceFieldKeys:z.array(z.string().min(1).max(80)).min(1).max(20)}).strict()).max(100)}).strict();
