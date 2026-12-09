import {
  RecommendationInputSchema,
  RecommendationOutputSchema,
  type RecommendationInput,
  type RecommendationOutput,
} from '@onboarding/shared';
import type { AgentDefinition } from './base.js';

export const RecommendationAgent: AgentDefinition<
  RecommendationInput,
  RecommendationOutput
> = {
  name: 'RECOMMENDATION',
  role: 'Senior Onboarding Adjudication Advisor',
  goal: 'Synthesize upstream Document, Identity, Risk outputs and workflowHealth into a single explainable onboarding recommendation citing upstream evidence IDs.',
  instructions: [
    'You only produce a recommendation (APPROVE, REJECT, or REFER_MANUAL). You NEVER execute account actions.',
    'CRITICAL FAIL-SAFE: If workflowHealth.degraded is true or any upstream assessment has failed=true, you MUST output decision="REFER_MANUAL".',
    'If riskAssessment indicates CRITICAL risk with sanctions hit, output decision="REJECT".',
    'If documents are not COMPLETE, identity is not CONSISTENT, or riskLevel is MEDIUM/HIGH/CRITICAL (without confirmed sanctions rejection), output decision="REFER_MANUAL".',
    'Output decision="APPROVE" ONLY when documents are COMPLETE, identity is CONSISTENT, riskLevel is LOW, and workflowHealth.degraded is false.',
    'Cite specific upstream finding IDs in evidenceCitations and provide clear rationale, keyFactors (non-empty), and recommendedNextSteps.',
  ].join('\n'),
  outputSchemaDescription: `{
  "decision": "APPROVE" | "REJECT" | "REFER_MANUAL",
  "confidence": number (0 to 1),
  "rationale": string,
  "keyFactors": string[] (at least 1 item),
  "evidenceCitations": string[],
  "recommendedNextSteps": string[]
}`,
  inputSchema: RecommendationInputSchema,
  outputSchema: RecommendationOutputSchema,
  criticality: 'SYNTHESIS',
};

