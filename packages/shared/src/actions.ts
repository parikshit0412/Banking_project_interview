import { z } from 'zod';
import { RecommendationDecisionSchema } from './agents.js';

export const ActionExecutionModeSchema = z.enum(['AUTO_POLICY', 'HUMAN_DECISION']);
export type ActionExecutionMode = z.infer<typeof ActionExecutionModeSchema>;

export const CaseActionStatusSchema = z.enum(['PENDING_APPROVAL', 'EXECUTED', 'OVERRIDDEN']);
export type CaseActionStatus = z.infer<typeof CaseActionStatusSchema>;

export const PolicyCheckResultSchema = z.object({
  rule: z.string(),
  passed: z.boolean(),
  detail: z.string(),
});
export type PolicyCheckResult = z.infer<typeof PolicyCheckResultSchema>;

export const RecommendationRecordSchema = z.object({
  id: z.string(),
  runId: z.string(),
  decision: RecommendationDecisionSchema,
  confidence: z.number(),
  summaryRationale: z.string(),
  keyFactors: z.array(z.string()),
  evidenceRefs: z.array(z.string()),
  recommendedNextSteps: z.array(z.string()),
  createdAt: z.string(),
});
export type RecommendationRecord = z.infer<typeof RecommendationRecordSchema>;

export const CaseActionRecordSchema = z.object({
  id: z.string(),
  caseId: z.string(),
  runId: z.string(),
  recommendationId: z.string(),
  actionType: RecommendationDecisionSchema,
  executionMode: ActionExecutionModeSchema,
  status: CaseActionStatusSchema,
  actorType: z.enum(['SYSTEM_POLICY', 'HUMAN_REVIEWER']),
  actorNote: z.string().nullable(),
  policyChecks: z.array(PolicyCheckResultSchema),
  exceptionReasons: z.array(z.string()),
  createdAt: z.string(),
  executedAt: z.string().nullable(),
});
export type CaseActionRecord = z.infer<typeof CaseActionRecordSchema>;

export const HumanActionRequestSchema = z.object({
  actionType: RecommendationDecisionSchema,
  actorNote: z.string().min(1, 'An audit note is required for human decisions.'),
});
export type HumanActionRequest = z.infer<typeof HumanActionRequestSchema>;

