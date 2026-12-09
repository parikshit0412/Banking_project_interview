import { describe, expect, it } from 'vitest';
import type {
  DocumentCompletenessOutput,
  IdentityConsistencyOutput,
  RecommendationOutput,
  RiskIndicatorOutput,
} from '@onboarding/shared';
import { evaluateAutonomyPolicy } from '../src/orchestrator/autonomyGate.js';

const cleanDoc: DocumentCompletenessOutput = {
  status: 'COMPLETE',
  completenessScore: 100,
  requiredDocuments: ['GOVERNMENT_ID', 'PROOF_OF_ADDRESS', 'PROOF_OF_INCOME'],
  missingDocuments: [],
  deficientDocuments: [],
  findings: [{ id: 'DOC-OK-01', severity: 'INFO', title: 'Complete', detail: 'All valid' }],
  summary: 'All docs valid',
};

const cleanId: IdentityConsistencyOutput = {
  consistencyStatus: 'CONSISTENT',
  confidence: 0.96,
  checksPerformed: [{ checkName: 'NAME', passed: true, observation: 'Match' }],
  discrepancies: [],
  findings: [{ id: 'ID-OK-01', severity: 'INFO', title: 'Consistent', detail: 'Match' }],
  summary: 'Consistent',
};

const lowRisk: RiskIndicatorOutput = {
  riskLevel: 'LOW',
  riskScore: 5,
  triggeredIndicators: [],
  compoundedRisks: [],
  mitigatingFactors: ['All clear'],
  findings: [{ id: 'RISK-OK-01', severity: 'INFO', title: 'Low risk', detail: 'No flags' }],
  summary: 'Low risk',
};

const cleanRec: RecommendationOutput = {
  decision: 'APPROVE',
  confidence: 0.94,
  rationale: 'Clean onboarding case',
  keyFactors: ['Complete docs', 'Consistent identity', 'Low risk'],
  evidenceCitations: ['DOC-OK-01', 'ID-OK-01', 'RISK-OK-01'],
  recommendedNextSteps: ['Provision account'],
};

describe('Autonomy Policy Gate', () => {
  it('always requires human sign-off in HUMAN_APPROVAL_REQUIRED mode', () => {
    const result = evaluateAutonomyPolicy({
      autonomyMode: 'HUMAN_APPROVAL_REQUIRED',
      confidenceThreshold: 0.85,
      recommendation: cleanRec,
      workflowHealth: { degraded: false, failedAgents: [], totalRetries: 0 },
      documentAssessment: cleanDoc,
      identityAssessment: cleanId,
      riskAssessment: lowRisk,
    });

    expect(result.shouldAutoExecute).toBe(false);
    expect(result.actionStatus).toBe('PENDING_APPROVAL');
    expect(result.nextCaseStatus).toBe('AWAITING_HUMAN_APPROVAL');
  });

  it('auto-executes clean low-risk APPROVE in HUMAN_REVIEW_ON_EXCEPTION mode', () => {
    const result = evaluateAutonomyPolicy({
      autonomyMode: 'HUMAN_REVIEW_ON_EXCEPTION',
      confidenceThreshold: 0.85,
      recommendation: cleanRec,
      workflowHealth: { degraded: false, failedAgents: [], totalRetries: 0 },
      documentAssessment: cleanDoc,
      identityAssessment: cleanId,
      riskAssessment: lowRisk,
    });

    expect(result.shouldAutoExecute).toBe(true);
    expect(result.actionStatus).toBe('EXECUTED');
    expect(result.executionMode).toBe('AUTO_POLICY');
    expect(result.nextCaseStatus).toBe('APPROVED');
    expect(result.exceptionReasons).toHaveLength(0);
  });

  it('routes to human exception queue when confidence is below threshold', () => {
    const result = evaluateAutonomyPolicy({
      autonomyMode: 'HUMAN_REVIEW_ON_EXCEPTION',
      confidenceThreshold: 0.85,
      recommendation: { ...cleanRec, confidence: 0.72 },
      workflowHealth: { degraded: false, failedAgents: [], totalRetries: 0 },
      documentAssessment: cleanDoc,
      identityAssessment: cleanId,
      riskAssessment: lowRisk,
    });

    expect(result.shouldAutoExecute).toBe(false);
    expect(result.actionStatus).toBe('PENDING_APPROVAL');
    expect(result.exceptionReasons.some((r) => r.includes('threshold'))).toBe(true);
  });

  it('blocks auto-execution when workflow is degraded or risk is elevated', () => {
    const result = evaluateAutonomyPolicy({
      autonomyMode: 'HUMAN_REVIEW_ON_EXCEPTION',
      confidenceThreshold: 0.85,
      recommendation: cleanRec,
      workflowHealth: { degraded: true, failedAgents: ['RISK_INDICATOR'], totalRetries: 2 },
      documentAssessment: cleanDoc,
      identityAssessment: cleanId,
      riskAssessment: { agentName: 'RISK_INDICATOR', failed: true, reason: 'Timeout' },
    });

    expect(result.shouldAutoExecute).toBe(false);
    expect(result.actionStatus).toBe('PENDING_APPROVAL');
    expect(result.exceptionReasons.length).toBeGreaterThanOrEqual(2);
  });
});

