import { z } from 'zod';
import {
  AddressDetailsSchema,
  CustomerProfileSchema,
  EmploymentOrCompanySchema,
  IdentityDetailsSchema,
  RiskIndicatorsSchema,
  SupportingDocumentSchema,
} from './case.js';

export const AgentNameSchema = z.enum([
  'DOCUMENT_COMPLETENESS',
  'IDENTITY_CONSISTENCY',
  'RISK_INDICATOR',
  'RECOMMENDATION',
]);
export type AgentName = z.infer<typeof AgentNameSchema>;

export const SeveritySchema = z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export type Severity = z.infer<typeof SeveritySchema>;

export const AgentFindingSchema = z.object({
  id: z.string().min(1),
  severity: SeveritySchema,
  title: z.string().min(1),
  detail: z.string().min(1),
  fieldRef: z.string().optional(),
});
export type AgentFinding = z.infer<typeof AgentFindingSchema>;

// 1. Document Completeness Agent
export const DocumentCompletenessInputSchema = z.object({
  referenceCode: z.string(),
  customerProfile: CustomerProfileSchema,
  addressDetails: AddressDetailsSchema,
  supportingDocuments: z.array(SupportingDocumentSchema),
});
export type DocumentCompletenessInput = z.infer<typeof DocumentCompletenessInputSchema>;

export const DocumentCompletenessOutputSchema = z.object({
  status: z.enum(['COMPLETE', 'PARTIAL', 'INCOMPLETE']),
  completenessScore: z.number().min(0).max(100),
  requiredDocuments: z.array(z.string()),
  missingDocuments: z.array(z.string()),
  deficientDocuments: z.array(
    z.object({
      documentId: z.string(),
      type: z.string(),
      reason: z.string(),
    })
  ),
  findings: z.array(AgentFindingSchema),
  summary: z.string().min(1),
});
export type DocumentCompletenessOutput = z.infer<typeof DocumentCompletenessOutputSchema>;

// 2. Identity Consistency Agent
export const IdentityConsistencyInputSchema = z.object({
  referenceCode: z.string(),
  customerProfile: CustomerProfileSchema,
  identityDetails: IdentityDetailsSchema,
  addressDetails: AddressDetailsSchema,
  employmentOrCompany: EmploymentOrCompanySchema,
});
export type IdentityConsistencyInput = z.infer<typeof IdentityConsistencyInputSchema>;

export const IdentityConsistencyOutputSchema = z.object({
  consistencyStatus: z.enum(['CONSISTENT', 'MINOR_DISCREPANCY', 'MISMATCH']),
  confidence: z.number().min(0).max(1),
  checksPerformed: z.array(
    z.object({
      checkName: z.string(),
      passed: z.boolean(),
      observation: z.string(),
    })
  ),
  discrepancies: z.array(
    z.object({
      id: z.string(),
      fields: z.array(z.string()),
      severity: SeveritySchema,
      description: z.string(),
    })
  ),
  findings: z.array(AgentFindingSchema),
  summary: z.string().min(1),
});
export type IdentityConsistencyOutput = z.infer<typeof IdentityConsistencyOutputSchema>;

// Degraded marker when an upstream agent fails after exhausting retries
export const DegradedAgentNoticeSchema = z.object({
  agentName: AgentNameSchema,
  failed: z.literal(true),
  reason: z.string(),
});
export type DegradedAgentNotice = z.infer<typeof DegradedAgentNoticeSchema>;

// 3. Risk Indicator Agent (receives Stage 1 typed findings + raw risk indicators)
export const RiskIndicatorInputSchema = z.object({
  referenceCode: z.string(),
  customerProfile: CustomerProfileSchema,
  employmentOrCompany: EmploymentOrCompanySchema,
  riskIndicators: RiskIndicatorsSchema,
  documentAssessment: DocumentCompletenessOutputSchema.or(DegradedAgentNoticeSchema),
  identityAssessment: IdentityConsistencyOutputSchema.or(DegradedAgentNoticeSchema),
});
export type RiskIndicatorInput = z.infer<typeof RiskIndicatorInputSchema>;

export const RiskIndicatorOutputSchema = z.object({
  riskLevel: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  riskScore: z.number().min(0).max(100),
  triggeredIndicators: z.array(z.string()),
  compoundedRisks: z.array(
    z.object({
      id: z.string(),
      description: z.string(),
      severity: SeveritySchema,
    })
  ),
  mitigatingFactors: z.array(z.string()),
  findings: z.array(AgentFindingSchema),
  summary: z.string().min(1),
});
export type RiskIndicatorOutput = z.infer<typeof RiskIndicatorOutputSchema>;

// 4. Recommendation Agent
export const WorkflowHealthSchema = z.object({
  degraded: z.boolean(),
  failedAgents: z.array(AgentNameSchema),
  totalRetries: z.number().int().nonnegative(),
});
export type WorkflowHealth = z.infer<typeof WorkflowHealthSchema>;

export const RecommendationDecisionSchema = z.enum(['APPROVE', 'REJECT', 'REFER_MANUAL']);
export type RecommendationDecision = z.infer<typeof RecommendationDecisionSchema>;

export const RecommendationInputSchema = z.object({
  referenceCode: z.string(),
  customerType: CustomerProfileSchema.shape.customerType,
  accountType: CustomerProfileSchema.shape.accountType,
  documentAssessment: DocumentCompletenessOutputSchema.or(DegradedAgentNoticeSchema),
  identityAssessment: IdentityConsistencyOutputSchema.or(DegradedAgentNoticeSchema),
  riskAssessment: RiskIndicatorOutputSchema.or(DegradedAgentNoticeSchema),
  workflowHealth: WorkflowHealthSchema,
});
export type RecommendationInput = z.infer<typeof RecommendationInputSchema>;

export const RecommendationOutputSchema = z.object({
  decision: RecommendationDecisionSchema,
  confidence: z.number().min(0).max(1),
  rationale: z.string().min(1),
  keyFactors: z.array(z.string()).min(1),
  evidenceCitations: z.array(z.string()),
  recommendedNextSteps: z.array(z.string()),
});
export type RecommendationOutput = z.infer<typeof RecommendationOutputSchema>;

