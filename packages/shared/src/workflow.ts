import { z } from 'zod';
import { AgentNameSchema } from './agents.js';
import { AutonomyModeSchema } from './case.js';

export const WorkflowRunStatusSchema = z.enum([
  'QUEUED',
  'RUNNING_STAGE_1',
  'RUNNING_STAGE_2',
  'RUNNING_STAGE_3',
  'EVALUATING_POLICY',
  'AWAITING_HUMAN_APPROVAL',
  'COMPLETED_AUTO_EXECUTED',
  'COMPLETED_HUMAN_APPROVED',
  'COMPLETED_HUMAN_REJECTED',
  'COMPLETED_HUMAN_REFERRED',
  'TERMINATED_SAFE_REFER',
]);
export type WorkflowRunStatus = z.infer<typeof WorkflowRunStatusSchema>;

export const AgentExecutionStatusSchema = z.enum([
  'STARTED',
  'SUCCEEDED',
  'RETRYING',
  'FAILED',
]);
export type AgentExecutionStatus = z.infer<typeof AgentExecutionStatusSchema>;

export const ProviderModeSchema = z.enum(['groq', 'mock']);
export type ProviderMode = z.infer<typeof ProviderModeSchema>;

export const AgentExecutionRecordSchema = z.object({
  id: z.string(),
  runId: z.string(),
  agentName: AgentNameSchema,
  stepOrder: z.number().int(),
  attempt: z.number().int(),
  status: AgentExecutionStatusSchema,
  providerUsed: z.string(),
  inputPayload: z.unknown(),
  outputPayload: z.unknown().nullable(),
  errorMessage: z.string().nullable(),
  latencyMs: z.number().int(),
  createdAt: z.string(),
});
export type AgentExecutionRecord = z.infer<typeof AgentExecutionRecordSchema>;

export const WorkflowEventRecordSchema = z.object({
  id: z.string(),
  runId: z.string(),
  eventType: z.string(),
  actor: z.string(),
  message: z.string(),
  metadata: z.unknown().nullable(),
  createdAt: z.string(),
});
export type WorkflowEventRecord = z.infer<typeof WorkflowEventRecordSchema>;

export const WorkflowRunRecordSchema = z.object({
  id: z.string(),
  caseId: z.string(),
  status: WorkflowRunStatusSchema,
  currentStage: z.string(),
  autonomyMode: AutonomyModeSchema,
  providerRequested: ProviderModeSchema,
  stepCount: z.number().int(),
  terminationReason: z.string().nullable(),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
});
export type WorkflowRunRecord = z.infer<typeof WorkflowRunRecordSchema>;

export const TriggerReviewRequestSchema = z.object({
  providerMode: ProviderModeSchema.optional(),
  injectFaultOnAgent: AgentNameSchema.nullable().optional(),
  faultMode: z.enum(['TRANSIENT_ONCE', 'PERSISTENT_FAILURE', 'INVALID_SCHEMA_ONCE']).nullable().optional(),
});
export type TriggerReviewRequest = z.infer<typeof TriggerReviewRequestSchema>;

