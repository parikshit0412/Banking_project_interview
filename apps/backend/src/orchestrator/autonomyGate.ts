import type {
  ActionExecutionMode,
  AutonomyMode,
  CaseActionStatus,
  CaseStatus,
  DegradedAgentNotice,
  DocumentCompletenessOutput,
  IdentityConsistencyOutput,
  PolicyCheckResult,
  RecommendationOutput,
  RiskIndicatorOutput,
  WorkflowHealth,
  WorkflowRunStatus,
} from '@onboarding/shared';

export interface AutonomyEvaluationInput {
  autonomyMode: AutonomyMode;
  confidenceThreshold: number;
  recommendation: RecommendationOutput;
  workflowHealth: WorkflowHealth;
  documentAssessment: DocumentCompletenessOutput | DegradedAgentNotice;
  identityAssessment: IdentityConsistencyOutput | DegradedAgentNotice;
  riskAssessment: RiskIndicatorOutput | DegradedAgentNotice;
}

export interface AutonomyEvaluationResult {
  shouldAutoExecute: boolean;
  executionMode: ActionExecutionMode;
  actionStatus: CaseActionStatus;
  actorType: 'SYSTEM_POLICY' | 'HUMAN_REVIEWER';
  nextRunStatus: WorkflowRunStatus;
  nextCaseStatus: CaseStatus;
  policyChecks: PolicyCheckResult[];
  exceptionReasons: string[];
  policySummaryNote: string;
}

function isDegraded<T>(v: T | DegradedAgentNotice): v is DegradedAgentNotice {
  return typeof v === 'object' && v !== null && 'failed' in v && (v as { failed?: unknown }).failed === true;
}

export function evaluateAutonomyPolicy(input: AutonomyEvaluationInput): AutonomyEvaluationResult {
  const checks: PolicyCheckResult[] = [];
  const exceptionReasons: string[] = [];

  if (input.autonomyMode === 'HUMAN_APPROVAL_REQUIRED') {
    checks.push({
      rule: 'AUTONOMY_MODE_GATE',
      passed: false,
      detail: 'Case is configured for HUMAN_APPROVAL_REQUIRED; automatic execution is disabled.',
    });
    exceptionReasons.push('Autonomy mode requires mandatory human sign-off for all decisions.');

    return {
      shouldAutoExecute: false,
      executionMode: 'HUMAN_DECISION',
      actionStatus: 'PENDING_APPROVAL',
      actorType: 'HUMAN_REVIEWER',
      nextRunStatus: 'AWAITING_HUMAN_APPROVAL',
      nextCaseStatus: 'AWAITING_HUMAN_APPROVAL',
      policyChecks: checks,
      exceptionReasons,
      policySummaryNote: 'Queued for mandatory human approval per HUMAN_APPROVAL_REQUIRED policy.',
    };
  }

  // Mode 2: HUMAN_REVIEW_ON_EXCEPTION
  const noDegradation = !input.workflowHealth.degraded;
  checks.push({
    rule: 'NO_AGENT_DEGRADATION',
    passed: noDegradation,
    detail: noDegradation
      ? 'All specialised agents completed without unrecovered failures.'
      : `Degraded execution: failed agents [${input.workflowHealth.failedAgents.join(', ')}].`,
  });
  if (!noDegradation) {
    exceptionReasons.push(`Upstream agent failure (${input.workflowHealth.failedAgents.join(', ')})`);
  }

  const decisionApprove = input.recommendation.decision === 'APPROVE';
  checks.push({
    rule: 'RECOMMENDATION_IS_APPROVE',
    passed: decisionApprove,
    detail: `Recommendation decision is ${input.recommendation.decision}.`,
  });
  if (!decisionApprove) {
    exceptionReasons.push(`AI recommended ${input.recommendation.decision}, which requires human disposition.`);
  }

  const confidenceOk = input.recommendation.confidence >= input.confidenceThreshold;
  checks.push({
    rule: 'CONFIDENCE_THRESHOLD',
    passed: confidenceOk,
    detail: `Confidence ${(input.recommendation.confidence * 100).toFixed(0)}% vs threshold ${(input.confidenceThreshold * 100).toFixed(0)}%.`,
  });
  if (!confidenceOk) {
    exceptionReasons.push(
      `Confidence ${(input.recommendation.confidence * 100).toFixed(0)}% is below ${(input.confidenceThreshold * 100).toFixed(0)}% threshold.`
    );
  }

  const docsComplete = !isDegraded(input.documentAssessment) && input.documentAssessment.status === 'COMPLETE';
  checks.push({
    rule: 'DOCUMENTS_COMPLETE',
    passed: docsComplete,
    detail: isDegraded(input.documentAssessment)
      ? 'Document agent degraded.'
      : `Document completeness status is ${input.documentAssessment.status}.`,
  });
  if (!docsComplete) {
    exceptionReasons.push('Supporting documentation is incomplete or unverified.');
  }

  const identityConsistent =
    !isDegraded(input.identityAssessment) && input.identityAssessment.consistencyStatus === 'CONSISTENT';
  checks.push({
    rule: 'IDENTITY_CONSISTENT',
    passed: identityConsistent,
    detail: isDegraded(input.identityAssessment)
      ? 'Identity agent degraded.'
      : `Identity consistency status is ${input.identityAssessment.consistencyStatus}.`,
  });
  if (!identityConsistent) {
    exceptionReasons.push('Identity or residency consistency check raised discrepancies.');
  }

  const lowRisk = !isDegraded(input.riskAssessment) && input.riskAssessment.riskLevel === 'LOW';
  checks.push({
    rule: 'LOW_RISK_ONLY',
    passed: lowRisk,
    detail: isDegraded(input.riskAssessment)
      ? 'Risk agent degraded.'
      : `Risk level is ${input.riskAssessment.riskLevel} (score ${input.riskAssessment.riskScore}/100).`,
  });
  if (!lowRisk) {
    exceptionReasons.push('AML/KYC risk level exceeds LOW threshold.');
  }

  const allPassed = checks.every((c) => c.passed);

  if (allPassed) {
    return {
      shouldAutoExecute: true,
      executionMode: 'AUTO_POLICY',
      actionStatus: 'EXECUTED',
      actorType: 'SYSTEM_POLICY',
      nextRunStatus: 'COMPLETED_AUTO_EXECUTED',
      nextCaseStatus: 'APPROVED',
      policyChecks: checks,
      exceptionReasons: [],
      policySummaryNote:
        'Auto-executed APPROVE under HUMAN_REVIEW_ON_EXCEPTION: all 6 deterministic policy gates passed.',
    };
  }

  return {
    shouldAutoExecute: false,
    executionMode: 'HUMAN_DECISION',
    actionStatus: 'PENDING_APPROVAL',
    actorType: 'HUMAN_REVIEWER',
    nextRunStatus: 'AWAITING_HUMAN_APPROVAL',
    nextCaseStatus: 'AWAITING_HUMAN_APPROVAL',
    policyChecks: checks,
    exceptionReasons,
    policySummaryNote: `Escalated to human exception queue (${exceptionReasons.length} policy exception(s)).`,
  };
}
