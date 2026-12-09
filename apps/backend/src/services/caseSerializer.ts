import type {
  AgentExecution,
  CaseAction,
  OnboardingCase,
  Recommendation,
  WorkflowEvent,
  WorkflowRun,
} from '@prisma/client';
import { safeJsonParse } from '../db/prisma.js';

export function serializeCase(record: OnboardingCase) {
  return {
    id: record.id,
    referenceCode: record.referenceCode,
    accountType: record.accountType,
    autonomyMode: record.autonomyMode,
    caseStatus: record.caseStatus,
    customerProfile: safeJsonParse(record.customerProfile, {}),
    identityDetails: safeJsonParse(record.identityDetails, {}),
    addressDetails: safeJsonParse(record.addressDetails, {}),
    employmentOrCompany: safeJsonParse(record.employmentOrCompany, {}),
    supportingDocuments: safeJsonParse(record.supportingDocuments, []),
    riskIndicators: safeJsonParse(record.riskIndicators, {}),
    simulationFlags: safeJsonParse(record.simulationFlags, null),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function serializeRun(
  run: WorkflowRun & {
    executions?: AgentExecution[];
    events?: WorkflowEvent[];
    recommendation?: Recommendation | null;
    actions?: CaseAction[];
  }
) {
  return {
    id: run.id,
    caseId: run.caseId,
    status: run.status,
    currentStage: run.currentStage,
    autonomyMode: run.autonomyMode,
    providerRequested: run.providerRequested,
    stepCount: run.stepCount,
    terminationReason: run.terminationReason,
    startedAt: run.startedAt.toISOString(),
    completedAt: run.completedAt ? run.completedAt.toISOString() : null,
    executions: (run.executions ?? []).map((e) => ({
      id: e.id,
      runId: e.runId,
      agentName: e.agentName,
      stepOrder: e.stepOrder,
      attempt: e.attempt,
      status: e.status,
      providerUsed: e.providerUsed,
      inputPayload: safeJsonParse(e.inputPayload, {}),
      outputPayload: safeJsonParse(e.outputPayload, null),
      errorMessage: e.errorMessage,
      latencyMs: e.latencyMs,
      createdAt: e.createdAt.toISOString(),
    })),
    events: (run.events ?? []).map((ev) => ({
      id: ev.id,
      runId: ev.runId,
      eventType: ev.eventType,
      actor: ev.actor,
      message: ev.message,
      metadata: safeJsonParse(ev.metadata, null),
      createdAt: ev.createdAt.toISOString(),
    })),
    recommendation: run.recommendation
      ? {
          id: run.recommendation.id,
          runId: run.recommendation.runId,
          decision: run.recommendation.decision,
          confidence: run.recommendation.confidence,
          summaryRationale: run.recommendation.summaryRationale,
          keyFactors: safeJsonParse<string[]>(run.recommendation.keyFactors, []),
          evidenceRefs: safeJsonParse<string[]>(run.recommendation.evidenceRefs, []),
          recommendedNextSteps: safeJsonParse<string[]>(
            run.recommendation.recommendedNextSteps,
            []
          ),
          createdAt: run.recommendation.createdAt.toISOString(),
        }
      : null,
    actions: (run.actions ?? []).map((a) => ({
      id: a.id,
      caseId: a.caseId,
      runId: a.runId,
      recommendationId: a.recommendationId,
      actionType: a.actionType,
      executionMode: a.executionMode,
      status: a.status,
      actorType: a.actorType,
      actorNote: a.actorNote,
      policyChecks: safeJsonParse(a.policyChecks, []),
      exceptionReasons: safeJsonParse<string[]>(a.exceptionReasons, []),
      createdAt: a.createdAt.toISOString(),
      executedAt: a.executedAt ? a.executedAt.toISOString() : null,
    })),
  };
}

