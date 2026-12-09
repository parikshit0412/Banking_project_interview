import {
  IdentityConsistencyInputSchema,
  IdentityConsistencyOutputSchema,
  type IdentityConsistencyInput,
  type IdentityConsistencyOutput,
} from '@onboarding/shared';
import type { AgentDefinition } from './base.js';

export const IdentityConsistencyAgent: AgentDefinition<
  IdentityConsistencyInput,
  IdentityConsistencyOutput
> = {
  name: 'IDENTITY_CONSISTENCY',
  role: 'Identity & Profile Cross-Verification Specialist',
  goal: 'Cross-examine customer profile, identity document, address, tax residency, and employment fields to detect contradictions or expired identity credentials.',
  instructions: [
    'Compare customerProfile.fullName vs identityDetails.fullNameOnDocument.',
    'Compare customerProfile.dateOfBirth vs identityDetails.dobOnDocument.',
    'Compare customerProfile.residencyCountry vs addressDetails.country and identityDetails.taxResidencyCountry.',
    'Verify identityDetails.expiryDate is not earlier than 2026-12-09.',
    'Record each check in checksPerformed, list mismatches in discrepancies, and emit findings with IDs like ID-01, ID-02.',
    'Set consistencyStatus to CONSISTENT only if all checks pass; MINOR_DISCREPANCY for 1 minor issue; MISMATCH for DOB, country, expiry, or multiple contradictions.',
  ].join('\n'),
  outputSchemaDescription: `{
  "consistencyStatus": "CONSISTENT" | "MINOR_DISCREPANCY" | "MISMATCH",
  "confidence": number (0 to 1),
  "checksPerformed": [{ "checkName": string, "passed": boolean, "observation": string }],
  "discrepancies": [{ "id": string, "fields": string[], "severity": "INFO"|"LOW"|"MEDIUM"|"HIGH"|"CRITICAL", "description": string }],
  "findings": [{ "id": string, "severity": "INFO"|"LOW"|"MEDIUM"|"HIGH"|"CRITICAL", "title": string, "detail": string, "fieldRef"?: string }],
  "summary": string
}`,
  inputSchema: IdentityConsistencyInputSchema,
  outputSchema: IdentityConsistencyOutputSchema,
  criticality: 'REQUIRED_OR_DEGRADE',
};

