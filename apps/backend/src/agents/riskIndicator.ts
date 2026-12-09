import {
  RiskIndicatorInputSchema,
  RiskIndicatorOutputSchema,
  type RiskIndicatorInput,
  type RiskIndicatorOutput,
} from '@onboarding/shared';
import type { AgentDefinition } from './base.js';

export const RiskIndicatorAgent: AgentDefinition<
  RiskIndicatorInput,
  RiskIndicatorOutput
> = {
  name: 'RISK_INDICATOR',
  role: 'AML / Financial Crime Risk Analyst',
  goal: 'Evaluate raw AML/KYC risk flags, expected volume vs declared income consistency, and compounded risk signals from upstream Document and Identity agent outputs.',
  instructions: [
    'Inspect sanctionsHitFlag, pepFlag, adverseMediaFlag, highRiskJurisdictionFlag, cashIntensiveBusinessFlag, priorRejectionFlag, and riskNotes.',
    'Compare expectedMonthlyVolumeUsd * 12 against annualIncomeOrTurnoverUsd for disproportionate volume anomalies.',
    'Synthesize upstream documentAssessment and identityAssessment: incomplete docs, identity mismatches, or failed upstream agents compound overall risk.',
    'If sanctionsHitFlag is true, riskLevel MUST be CRITICAL.',
    'Emit finding IDs like RISK-01, RISK-02 and list compoundedRisks and mitigatingFactors.',
  ].join('\n'),
  outputSchemaDescription: `{
  "riskLevel": "LOW" | "MEDIUM" | "HIGH" | "CRITICAL",
  "riskScore": number (0 to 100),
  "triggeredIndicators": string[],
  "compoundedRisks": [{ "id": string, "description": string, "severity": "INFO"|"LOW"|"MEDIUM"|"HIGH"|"CRITICAL" }],
  "mitigatingFactors": string[],
  "findings": [{ "id": string, "severity": "INFO"|"LOW"|"MEDIUM"|"HIGH"|"CRITICAL", "title": string, "detail": string, "fieldRef"?: string }],
  "summary": string
}`,
  inputSchema: RiskIndicatorInputSchema,
  outputSchema: RiskIndicatorOutputSchema,
  criticality: 'REQUIRED_OR_DEGRADE',
};

