import { z } from 'zod';

export const CustomerTypeSchema = z.enum(['INDIVIDUAL', 'SOLE_TRADER', 'CORPORATE']);
export type CustomerType = z.infer<typeof CustomerTypeSchema>;

export const AccountTypeSchema = z.enum(['CHECKING', 'SAVINGS', 'BUSINESS']);
export type AccountType = z.infer<typeof AccountTypeSchema>;

export const AutonomyModeSchema = z.enum([
  'HUMAN_APPROVAL_REQUIRED',
  'HUMAN_REVIEW_ON_EXCEPTION',
]);
export type AutonomyMode = z.infer<typeof AutonomyModeSchema>;

export const CaseStatusSchema = z.enum([
  'NEW',
  'IN_REVIEW',
  'AWAITING_HUMAN_APPROVAL',
  'APPROVED',
  'REJECTED',
  'REFERRED_MANUAL',
]);
export type CaseStatus = z.infer<typeof CaseStatusSchema>;

export const CustomerProfileSchema = z.object({
  fullName: z.string().min(1),
  dateOfBirth: z.string().min(1),
  nationality: z.string().min(1),
  residencyCountry: z.string().min(1),
  customerType: CustomerTypeSchema,
  accountType: AccountTypeSchema,
  expectedMonthlyVolumeUsd: z.number().nonnegative(),
  email: z.string().email(),
  phone: z.string().min(3),
});
export type CustomerProfile = z.infer<typeof CustomerProfileSchema>;

export const IdentityDetailsSchema = z.object({
  documentType: z.enum(['PASSPORT', 'NATIONAL_ID', 'DRIVERS_LICENSE']),
  documentNumber: z.string().min(1),
  issuingCountry: z.string().min(1),
  issueDate: z.string().min(1),
  expiryDate: z.string().min(1),
  fullNameOnDocument: z.string().min(1),
  dobOnDocument: z.string().min(1),
  taxIdProvided: z.boolean(),
  taxResidencyCountry: z.string().min(1),
});
export type IdentityDetails = z.infer<typeof IdentityDetailsSchema>;

export const AddressDetailsSchema = z.object({
  street: z.string().min(1),
  city: z.string().min(1),
  postalCode: z.string().min(1),
  country: z.string().min(1),
  residencyMonths: z.number().int().nonnegative(),
  proofOfAddressType: z.enum(['UTILITY_BILL', 'BANK_STATEMENT', 'LEASE_AGREEMENT', 'NONE']),
  proofOfAddressDate: z.string().nullable().optional(),
});
export type AddressDetails = z.infer<typeof AddressDetailsSchema>;

export const EmploymentOrCompanySchema = z.object({
  employmentStatus: z.enum(['EMPLOYED', 'SELF_EMPLOYED', 'BUSINESS_OWNER', 'UNEMPLOYED', 'RETIRED']),
  employerOrCompanyName: z.string().min(1),
  industrySector: z.string().min(1),
  annualIncomeOrTurnoverUsd: z.number().nonnegative(),
  sourceOfFunds: z.string().min(1),
  companyRegistrationNumber: z.string().nullable().optional(),
  countryOfIncorporation: z.string().nullable().optional(),
});
export type EmploymentOrCompany = z.infer<typeof EmploymentOrCompanySchema>;

export const SupportingDocumentSchema = z.object({
  id: z.string().min(1),
  type: z.enum([
    'GOVERNMENT_ID',
    'PROOF_OF_ADDRESS',
    'PROOF_OF_INCOME',
    'COMPANY_REGISTRATION',
    'TAX_CERTIFICATE',
    'BANK_REFERENCE',
  ]),
  filename: z.string().min(1),
  status: z.enum(['PROVIDED', 'MISSING', 'EXPIRED', 'UNREADABLE']),
  issuedDate: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
  verifiedByUploadMetadata: z.boolean(),
});
export type SupportingDocument = z.infer<typeof SupportingDocumentSchema>;

export const RiskIndicatorsSchema = z.object({
  pepFlag: z.boolean(),
  sanctionsHitFlag: z.boolean(),
  adverseMediaFlag: z.boolean(),
  highRiskJurisdictionFlag: z.boolean(),
  cashIntensiveBusinessFlag: z.boolean(),
  priorRejectionFlag: z.boolean(),
  riskNotes: z.string(),
});
export type RiskIndicators = z.infer<typeof RiskIndicatorsSchema>;

export const SimulationFlagsSchema = z.object({
  injectFaultOnAgent: z
    .enum(['DOCUMENT_COMPLETENESS', 'IDENTITY_CONSISTENCY', 'RISK_INDICATOR', 'RECOMMENDATION'])
    .nullable()
    .optional(),
  faultMode: z.enum(['TRANSIENT_ONCE', 'PERSISTENT_FAILURE', 'INVALID_SCHEMA_ONCE']).nullable().optional(),
});
export type SimulationFlags = z.infer<typeof SimulationFlagsSchema>;

export const CreateOnboardingCaseSchema = z.object({
  referenceCode: z.string().min(1).optional(),
  autonomyMode: AutonomyModeSchema.default('HUMAN_APPROVAL_REQUIRED'),
  customerProfile: CustomerProfileSchema,
  identityDetails: IdentityDetailsSchema,
  addressDetails: AddressDetailsSchema,
  employmentOrCompany: EmploymentOrCompanySchema,
  supportingDocuments: z.array(SupportingDocumentSchema).min(1),
  riskIndicators: RiskIndicatorsSchema,
  simulationFlags: SimulationFlagsSchema.optional(),
});
export type CreateOnboardingCaseInput = z.infer<typeof CreateOnboardingCaseSchema>;

export const OnboardingCaseSchema = CreateOnboardingCaseSchema.extend({
  id: z.string(),
  referenceCode: z.string(),
  accountType: AccountTypeSchema,
  caseStatus: CaseStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type OnboardingCase = z.infer<typeof OnboardingCaseSchema>;

