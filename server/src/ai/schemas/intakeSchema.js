import { z } from 'zod';
export const intakeOutputSchema=z.object({
  fieldSuggestions:z.array(z.object({fieldKey:z.string().regex(/^[a-z][a-z0-9_]{0,79}$/),value:z.union([z.string().max(5000),z.number().finite(),z.boolean()]),confidence:z.number().min(0).max(1),evidence:z.string().trim().min(1).max(500)}).strict()).max(50),
  missingFieldKeys:z.array(z.string().max(80)).max(200),nextQuestion:z.string().trim().min(1).max(1000),
}).strict();
