import {
  DocumentCompletenessInputSchema,
  DocumentCompletenessOutputSchema,
  type DocumentCompletenessInput,
  type DocumentCompletenessOutput,
} from '@onboarding/shared';
import type { AgentDefinition } from './base.js';

export const DocumentCompletenessAgent: AgentDefinition<
  DocumentCompletenessInput,
  DocumentCompletenessOutput
> = {
  name: 'DOCUMENT_COMPLETENESS',
  role: 'KYC/KYB Document Completeness Specialist',
  goal: 'Verify that all required onboarding documents for the customer and account type are provided, unexpired (reference date 2026-12-09), readable, and verified.',
  instructions: [
    'Required documents for INDIVIDUAL/SOLE_TRADER: GOVERNMENT_ID, PROOF_OF_ADDRESS, PROOF_OF_INCOME.',
    'Required documents for CORPORATE: GOVERNMENT_ID, PROOF_OF_ADDRESS, COMPANY_REGISTRATION, TAX_CERTIFICATE.',
    'Flag any document with status MISSING, EXPIRED, UNREADABLE, verifiedByUploadMetadata=false, or expiryDate prior to 2026-12-09.',
    'Also flag if addressDetails.proofOfAddressType is NONE.',
    'Return status COMPLETE only when 100% of required documents are provided, valid, and verified.',
    'Assign deterministic finding IDs like DOC-01, DOC-02.',
  ].join('\n'),
  outputSchemaDescription: `{
  "status": "COMPLETE" | "PARTIAL" | "INCOMPLETE",
  "completenessScore": number (0 to 100),
  "requiredDocuments": string[],
  "missingDocuments": string[],
  "deficientDocuments": [{ "documentId": string, "type": string, "reason": string }],
  "findings": [{ "id": string, "severity": "INFO"|"LOW"|"MEDIUM"|"HIGH"|"CRITICAL", "title": string, "detail": string, "fieldRef"?: string }],
  "summary": string
}`,
  inputSchema: DocumentCompletenessInputSchema,
  outputSchema: DocumentCompletenessOutputSchema,
  criticality: 'REQUIRED_OR_DEGRADE',
};

