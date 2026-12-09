import { z } from 'zod';
import { graphemeString } from './stats.js';

export const AiNominationSchema = z.object({
  title: graphemeString(2, 60),
  winner: graphemeString(1, 80),
  reason: graphemeString(4, 160),
});

export const AiSummarySchema = z.object({
  archetype: graphemeString(2, 80),
  summary: graphemeString(10, 450),
  nominations: z.array(AiNominationSchema).min(2).max(5),
  roast: graphemeString(10, 320),
});

export type AiNomination = z.infer<typeof AiNominationSchema>;
export type AiSummary = z.infer<typeof AiSummarySchema>;
