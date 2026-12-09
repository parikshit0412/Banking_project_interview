import type {
  AgentFinding,
  DegradedAgentNotice,
  DocumentCompletenessInput,
  DocumentCompletenessOutput,
  IdentityConsistencyInput,
  IdentityConsistencyOutput,
  RecommendationInput,
  RecommendationOutput,
  RiskIndicatorInput,
  RiskIndicatorOutput,
} from '@onboarding/shared';
import { finishRunTree, startChildRunTree } from '../observability/langsmith.js';
import {
  ProviderError,
  type AgentReasoningRequest,
  type AgentReasoningResponse,
  type ReasoningProvider,
} from './reasoningProvider.js';

function isDegraded<T>(val: T | DegradedAgentNotice): val is DegradedAgentNotice {
  return typeof val === 'object' && val !== null && 'failed' in val && (val as { failed?: unknown }).failed === true;
}

export class MockReasoningProvider implements ReasoningProvider {
  public readonly id = 'mock:rule-grounded-v1';

  async executeStructured<TInput, TOutput>(
    request: AgentReasoningRequest<TInput, TOutput>
  ): Promise<AgentReasoningResponse<TOutput>> {
    const llmRun = await startChildRunTree(request.parentRunTree, {
      name: this.id,
      runType: 'llm',
      inputs: request.input,
      metadata: {
        ls_provider: 'mock',
        ls_model_name: 'rule-grounded-v1',
        agentName: request.agentName,
        attempt: request.attempt,
      },
    });

    // Small simulated realistic latency
    await new Promise((resolve) => setTimeout(resolve, 60));

    let rawOutput: unknown;
    switch (request.agentName) {
      case 'DOCUMENT_COMPLETENESS':
        rawOutput = this.evaluateDocuments(request.input as DocumentCompletenessInput);
        break;
      case 'IDENTITY_CONSISTENCY':
        rawOutput = this.evaluateIdentity(request.input as IdentityConsistencyInput);
        break;
      case 'RISK_INDICATOR':
        rawOutput = this.evaluateRisk(request.input as RiskIndicatorInput);
        break;
      case 'RECOMMENDATION':
        rawOutput = this.evaluateRecommendation(request.input as RecommendationInput);
        break;
      default:
        await finishRunTree(llmRun, { error: `Unsupported agent: ${String(request.agentName)}` });
        throw new ProviderError('CONFIG_OR_AUTH', `Unsupported agent: ${String(request.agentName)}`, false);
    }

    const parsed = request.outputSchema.safeParse(rawOutput);
    if (!parsed.success) {
      await finishRunTree(llmRun, { error: parsed.error.message });
      throw new ProviderError(
        'SCHEMA_VALIDATION',
        `Mock provider produced invalid schema: ${parsed.error.message}`,
        false
      );
    }

    await finishRunTree(llmRun, { outputs: parsed.data });

    return {
      output: parsed.data,
      providerUsed: this.id,
      rawText: JSON.stringify(parsed.data),
    };
  }

  private evaluateDocuments(input: DocumentCompletenessInput): DocumentCompletenessOutput {
    const requiredDocuments =
      input.customerProfile.customerType === 'CORPORATE'
        ? ['GOVERNMENT_ID', 'PROOF_OF_ADDRESS', 'COMPANY_REGISTRATION', 'TAX_CERTIFICATE']
        : ['GOVERNMENT_ID', 'PROOF_OF_ADDRESS', 'PROOF_OF_INCOME'];

    const missingDocuments: string[] = [];
    const deficientDocuments: DocumentCompletenessOutput['deficientDocuments'] = [];
    const findings: AgentFinding[] = [];
    const referenceDate = new Date('2026-12-09T00:00:00Z');

    for (const reqType of requiredDocuments) {
      const match = input.supportingDocuments.find((doc) => doc.type === reqType);
      if (!match || match.status === 'MISSING') {
        missingDocuments.push(reqType);
        findings.push({
          id: `DOC-MISS-${reqType}`,
          severity: 'HIGH',
          title: `Missing required document: ${reqType}`,
          detail: `${reqType} is required for ${input.customerProfile.customerType} ${input.customerProfile.accountType} onboarding but was not provided.`,
          fieldRef: `supportingDocuments.${reqType}`,
        });
        continue;
      }

      if (match.status === 'EXPIRED' || match.status === 'UNREADABLE') {
        deficientDocuments.push({
          documentId: match.id,
          type: match.type,
          reason: `Document status is ${match.status}`,
        });
        findings.push({
          id: `DOC-DEF-${match.id}`,
          severity: 'HIGH',
          title: `Deficient ${match.type} (${match.status})`,
          detail: `Document ${match.filename} (${match.id}) has status ${match.status}.`,
          fieldRef: `supportingDocuments.${match.id}`,
        });
        continue;
      }

      if (match.expiryDate) {
        const exp = new Date(match.expiryDate);
        if (!Number.isNaN(exp.getTime()) && exp < referenceDate) {
          deficientDocuments.push({
            documentId: match.id,
            type: match.type,
            reason: `Document expired on ${match.expiryDate}`,
          });
          findings.push({
            id: `DOC-EXP-${match.id}`,
            severity: 'HIGH',
            title: `Expired document: ${match.type}`,
            detail: `Document ${match.filename} expired on ${match.expiryDate}.`,
            fieldRef: `supportingDocuments.${match.id}.expiryDate`,
          });
          continue;
        }
      }

      if (!match.verifiedByUploadMetadata) {
        deficientDocuments.push({
          documentId: match.id,
          type: match.type,
          reason: 'Upload metadata verification failed',
        });
        findings.push({
          id: `DOC-META-${match.id}`,
          severity: 'MEDIUM',
          title: `Unverified upload metadata for ${match.type}`,
          detail: `Document ${match.filename} requires manual metadata check.`,
          fieldRef: `supportingDocuments.${match.id}`,
        });
      }
    }

    if (input.addressDetails.proofOfAddressType === 'NONE') {
      findings.push({
        id: 'DOC-POA-NONE',
        severity: 'HIGH',
        title: 'No proof of address type declared',
        detail: 'Address details specify proofOfAddressType=NONE.',
        fieldRef: 'addressDetails.proofOfAddressType',
      });
    }

    const totalReq = requiredDocuments.length;
    const validCount = Math.max(0, totalReq - missingDocuments.length - deficientDocuments.length);
    const completenessScore = Math.round((validCount / totalReq) * 100);

    let status: DocumentCompletenessOutput['status'] = 'COMPLETE';
    if (missingDocuments.length > 0 && validCount === 0) {
      status = 'INCOMPLETE';
    } else if (missingDocuments.length > 0 || deficientDocuments.length > 0) {
      status = validCount === 0 ? 'INCOMPLETE' : 'PARTIAL';
    }

    if (findings.length === 0) {
      findings.push({
        id: 'DOC-OK-01',
        severity: 'INFO',
        title: 'All required KYC/KYB documents verified',
        detail: `Verified ${validCount}/${totalReq} required documents for ${input.customerProfile.customerType} account.`,
      });
    }

    return {
      status,
      completenessScore,
      requiredDocuments,
      missingDocuments,
      deficientDocuments,
      findings,
      summary:
        status === 'COMPLETE'
          ? `All ${totalReq} required supporting documents are provided, current, and verified.`
          : `Document review ${status}: ${missingDocuments.length} missing, ${deficientDocuments.length} deficient.`,
    };
  }

  private evaluateIdentity(input: IdentityConsistencyInput): IdentityConsistencyOutput {
    const checksPerformed: IdentityConsistencyOutput['checksPerformed'] = [];
    const discrepancies: IdentityConsistencyOutput['discrepancies'] = [];
    const findings: AgentFinding[] = [];

    const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

    // Check 1: Name consistency
    const nameMatch = normalize(input.customerProfile.fullName) === normalize(input.identityDetails.fullNameOnDocument);
    checksPerformed.push({
      checkName: 'PROFILE_VS_ID_NAME',
      passed: nameMatch,
      observation: nameMatch
        ? 'Full name matches identity document exactly.'
        : `Profile name "${input.customerProfile.fullName}" differs from ID name "${input.identityDetails.fullNameOnDocument}".`,
    });
    if (!nameMatch) {
      discrepancies.push({
        id: 'ID-DISC-NAME',
        fields: ['customerProfile.fullName', 'identityDetails.fullNameOnDocument'],
        severity: 'MEDIUM',
        description: `Name mismatch between profile (${input.customerProfile.fullName}) and ID (${input.identityDetails.fullNameOnDocument}).`,
      });
      findings.push({
        id: 'ID-01',
        severity: 'MEDIUM',
        title: 'Applicant name discrepancy across profile and ID',
        detail: `Profile lists "${input.customerProfile.fullName}", while ID lists "${input.identityDetails.fullNameOnDocument}".`,
        fieldRef: 'identityDetails.fullNameOnDocument',
      });
    }

    // Check 2: DOB consistency
    const dobMatch = input.customerProfile.dateOfBirth === input.identityDetails.dobOnDocument;
    checksPerformed.push({
      checkName: 'PROFILE_VS_ID_DOB',
      passed: dobMatch,
      observation: dobMatch
        ? 'Date of birth matches identity document.'
        : `Profile DOB (${input.customerProfile.dateOfBirth}) differs from ID DOB (${input.identityDetails.dobOnDocument}).`,
    });
    if (!dobMatch) {
      discrepancies.push({
        id: 'ID-DISC-DOB',
        fields: ['customerProfile.dateOfBirth', 'identityDetails.dobOnDocument'],
        severity: 'HIGH',
        description: `DOB mismatch: profile ${input.customerProfile.dateOfBirth} vs document ${input.identityDetails.dobOnDocument}.`,
      });
      findings.push({
        id: 'ID-02',
        severity: 'HIGH',
        title: 'Date of birth mismatch',
        detail: `Declared DOB (${input.customerProfile.dateOfBirth}) does not match ID DOB (${input.identityDetails.dobOnDocument}).`,
        fieldRef: 'identityDetails.dobOnDocument',
      });
    }

    // Check 3: Residency country vs Address country
    const countryMatch =
      normalize(input.customerProfile.residencyCountry) === normalize(input.addressDetails.country);
    checksPerformed.push({
      checkName: 'RESIDENCY_VS_ADDRESS_COUNTRY',
      passed: countryMatch,
      observation: countryMatch
        ? 'Residency country aligns with physical address country.'
        : `Residency (${input.customerProfile.residencyCountry}) differs from address country (${input.addressDetails.country}).`,
    });
    if (!countryMatch) {
      discrepancies.push({
        id: 'ID-DISC-COUNTRY',
        fields: ['customerProfile.residencyCountry', 'addressDetails.country'],
        severity: 'HIGH',
        description: `Residency country (${input.customerProfile.residencyCountry}) contradicts address country (${input.addressDetails.country}).`,
      });
      findings.push({
        id: 'ID-03',
        severity: 'HIGH',
        title: 'Cross-border address vs residency contradiction',
        detail: `Residency declared as ${input.customerProfile.residencyCountry}, but address is in ${input.addressDetails.country}.`,
        fieldRef: 'addressDetails.country',
      });
    }

    // Check 4: Tax residency alignment
    const taxAligned =
      normalize(input.identityDetails.taxResidencyCountry) === normalize(input.customerProfile.residencyCountry);
    checksPerformed.push({
      checkName: 'TAX_VS_RESIDENCY_COUNTRY',
      passed: taxAligned,
      observation: taxAligned
        ? 'Tax residency aligns with declared residency country.'
        : `Tax residency (${input.identityDetails.taxResidencyCountry}) differs from residency (${input.customerProfile.residencyCountry}).`,
    });
    if (!taxAligned) {
      discrepancies.push({
        id: 'ID-DISC-TAX',
        fields: ['identityDetails.taxResidencyCountry', 'customerProfile.residencyCountry'],
        severity: 'MEDIUM',
        description: `Tax residency (${input.identityDetails.taxResidencyCountry}) differs from residency (${input.customerProfile.residencyCountry}).`,
      });
      findings.push({
        id: 'ID-04',
        severity: 'MEDIUM',
        title: 'Tax residency mismatch',
        detail: `Tax residency is ${input.identityDetails.taxResidencyCountry} while residency is ${input.customerProfile.residencyCountry}.`,
        fieldRef: 'identityDetails.taxResidencyCountry',
      });
    }

    // Check 5: ID expiry date
    const idExpired = new Date(input.identityDetails.expiryDate) < new Date('2026-12-09T00:00:00Z');
    checksPerformed.push({
      checkName: 'IDENTITY_DOCUMENT_VALIDITY',
      passed: !idExpired,
      observation: idExpired
        ? `Identity document expired on ${input.identityDetails.expiryDate}.`
        : `Identity document valid until ${input.identityDetails.expiryDate}.`,
    });
    if (idExpired) {
      discrepancies.push({
        id: 'ID-DISC-EXPIRED',
        fields: ['identityDetails.expiryDate'],
        severity: 'HIGH',
        description: `Primary identity document expired on ${input.identityDetails.expiryDate}.`,
      });
      findings.push({
        id: 'ID-05',
        severity: 'HIGH',
        title: 'Primary identity document expired',
        detail: `ID expiry date ${input.identityDetails.expiryDate} is in the past.`,
        fieldRef: 'identityDetails.expiryDate',
      });
    }

    const hasHigh = discrepancies.some((d) => d.severity === 'HIGH' || d.severity === 'CRITICAL');
    let consistencyStatus: IdentityConsistencyOutput['consistencyStatus'] = 'CONSISTENT';
    if (hasHigh || discrepancies.length >= 2) {
      consistencyStatus = 'MISMATCH';
    } else if (discrepancies.length === 1) {
      consistencyStatus = 'MINOR_DISCREPANCY';
    }

    if (findings.length === 0) {
      findings.push({
        id: 'ID-OK-01',
        severity: 'INFO',
        title: 'All identity consistency checks passed',
        detail: `Verified ${checksPerformed.length} cross-field identity checks with zero contradictions.`,
      });
    }

    const confidence = consistencyStatus === 'CONSISTENT' ? 0.96 : consistencyStatus === 'MINOR_DISCREPANCY' ? 0.72 : 0.38;

    return {
      consistencyStatus,
      confidence,
      checksPerformed,
      discrepancies,
      findings,
      summary:
        consistencyStatus === 'CONSISTENT'
          ? 'Profile, identity document, address, and tax residency details are fully consistent.'
          : `Detected ${discrepancies.length} identity/profile discrepancies (${consistencyStatus}).`,
    };
  }

  private evaluateRisk(input: RiskIndicatorInput): RiskIndicatorOutput {
    const triggeredIndicators: string[] = [];
    const compoundedRisks: RiskIndicatorOutput['compoundedRisks'] = [];
    const mitigatingFactors: string[] = [];
    const findings: AgentFinding[] = [];
    let score = 5;

    const r = input.riskIndicators;
    if (r.sanctionsHitFlag) {
      triggeredIndicators.push('SANCTIONS_HIT');
      score += 65;
      findings.push({
        id: 'RISK-SANC-01',
        severity: 'CRITICAL',
        title: 'Sanctions screening watchlist hit',
        detail: 'Case flagged with sanctionsHitFlag=true; strict compliance escalation or rejection required.',
        fieldRef: 'riskIndicators.sanctionsHitFlag',
      });
    }
    if (r.pepFlag) {
      triggeredIndicators.push('PEP_EXPOSURE');
      score += 25;
      findings.push({
        id: 'RISK-PEP-01',
        severity: 'HIGH',
        title: 'Politically Exposed Person (PEP)',
        detail: 'Enhanced Due Diligence (EDD) and senior compliance sign-off mandatory.',
        fieldRef: 'riskIndicators.pepFlag',
      });
    }
    if (r.highRiskJurisdictionFlag) {
      triggeredIndicators.push('HIGH_RISK_JURISDICTION');
      score += 20;
      findings.push({
        id: 'RISK-JUR-01',
        severity: 'HIGH',
        title: 'High-risk jurisdiction nexus',
        detail: 'Customer or corporate entity linked to elevated-risk jurisdiction.',
        fieldRef: 'riskIndicators.highRiskJurisdictionFlag',
      });
    }
    if (r.adverseMediaFlag) {
      triggeredIndicators.push('ADVERSE_MEDIA');
      score += 15;
      findings.push({
        id: 'RISK-MED-01',
        severity: 'MEDIUM',
        title: 'Adverse media alert',
        detail: 'Screening identified adverse media requiring analyst disposition.',
        fieldRef: 'riskIndicators.adverseMediaFlag',
      });
    }
    if (r.cashIntensiveBusinessFlag) {
      triggeredIndicators.push('CASH_INTENSIVE_BUSINESS');
      score += 15;
      findings.push({
        id: 'RISK-CASH-01',
        severity: 'MEDIUM',
        title: 'Cash-intensive business model',
        detail: `${input.employmentOrCompany.industrySector} carries elevated cash-structuring risk.`,
        fieldRef: 'riskIndicators.cashIntensiveBusinessFlag',
      });
    }
    if (r.priorRejectionFlag) {
      triggeredIndicators.push('PRIOR_REJECTION');
      score += 15;
      findings.push({
        id: 'RISK-PRIOR-01',
        severity: 'HIGH',
        title: 'Prior onboarding rejection on file',
        detail: 'Applicant has a historical declined onboarding record.',
        fieldRef: 'riskIndicators.priorRejectionFlag',
      });
    }

    // Economic profile vs expected volume check (genuine cross-field reasoning)
    const annualizedExpected = input.customerProfile.expectedMonthlyVolumeUsd * 12;
    const declaredIncome = Math.max(1, input.employmentOrCompany.annualIncomeOrTurnoverUsd);
    if (annualizedExpected > declaredIncome * 1.25) {
      triggeredIndicators.push('VOLUME_INCOME_MISMATCH');
      score += 22;
      compoundedRisks.push({
        id: 'COMP-VOL-01',
        severity: 'HIGH',
        description: `Annualized expected volume ($${annualizedExpected.toLocaleString()}) exceeds declared annual income/turnover ($${declaredIncome.toLocaleString()}).`,
      });
      findings.push({
        id: 'RISK-VOL-01',
        severity: 'HIGH',
        title: 'Expected transaction volume disproportionate to income',
        detail: `Projected annual flow ($${annualizedExpected.toLocaleString()}) significantly exceeds declared turnover ($${declaredIncome.toLocaleString()}).`,
        fieldRef: 'customerProfile.expectedMonthlyVolumeUsd',
      });
    }

    // Cross-agent hand-off compounding from Stage 1
    if (isDegraded(input.documentAssessment)) {
      score += 20;
      compoundedRisks.push({
        id: 'COMP-DEG-DOC',
        severity: 'HIGH',
        description: `Document Completeness Agent failed (${input.documentAssessment.reason}); risk cannot be fully cleared.`,
      });
    } else if (input.documentAssessment.status !== 'COMPLETE') {
      score += 12;
      compoundedRisks.push({
        id: 'COMP-DOC-01',
        severity: 'MEDIUM',
        description: `Incomplete documentation (${input.documentAssessment.status}) prevents full KYC verification.`,
      });
    } else {
      mitigatingFactors.push('Supporting KYC/KYB document package is complete and verified.');
    }

    if (isDegraded(input.identityAssessment)) {
      score += 20;
      compoundedRisks.push({
        id: 'COMP-DEG-ID',
        severity: 'HIGH',
        description: `Identity Consistency Agent failed (${input.identityAssessment.reason}); identity assurance is degraded.`,
      });
    } else if (input.identityAssessment.consistencyStatus !== 'CONSISTENT') {
      score += input.identityAssessment.consistencyStatus === 'MISMATCH' ? 25 : 10;
      compoundedRisks.push({
        id: 'COMP-ID-01',
        severity: input.identityAssessment.consistencyStatus === 'MISMATCH' ? 'HIGH' : 'MEDIUM',
        description: `Upstream identity check returned ${input.identityAssessment.consistencyStatus}, elevating impersonation/KYC risk.`,
      });
    } else {
      mitigatingFactors.push('Identity and residency records are fully consistent across all fields.');
    }

    const riskScore = Math.min(100, score);
    let riskLevel: RiskIndicatorOutput['riskLevel'] = 'LOW';
    if (r.sanctionsHitFlag || riskScore >= 80) {
      riskLevel = 'CRITICAL';
    } else if (riskScore >= 50) {
      riskLevel = 'HIGH';
    } else if (riskScore >= 25) {
      riskLevel = 'MEDIUM';
    }

    if (findings.length === 0) {
      findings.push({
        id: 'RISK-OK-01',
        severity: 'INFO',
        title: 'Low baseline KYC/AML risk',
        detail: 'No sanctions, PEP, adverse media, or volume/income anomalies detected.',
      });
    }

    return {
      riskLevel,
      riskScore,
      triggeredIndicators,
      compoundedRisks,
      mitigatingFactors,
      findings,
      summary: `Risk assessment rated ${riskLevel} (score ${riskScore}/100) with ${triggeredIndicators.length} triggered indicators and ${compoundedRisks.length} compounded risks.`,
    };
  }

  private evaluateRecommendation(input: RecommendationInput): RecommendationOutput {
    const evidenceCitations: string[] = [];
    const keyFactors: string[] = [];
    const recommendedNextSteps: string[] = [];

    if (!isDegraded(input.documentAssessment)) {
      input.documentAssessment.findings.forEach((f) => evidenceCitations.push(f.id));
    }
    if (!isDegraded(input.identityAssessment)) {
      input.identityAssessment.findings.forEach((f) => evidenceCitations.push(f.id));
    }
    if (!isDegraded(input.riskAssessment)) {
      input.riskAssessment.findings.forEach((f) => evidenceCitations.push(f.id));
    }

    // Never fail open if any upstream agent degraded
    if (
      input.workflowHealth.degraded ||
      isDegraded(input.documentAssessment) ||
      isDegraded(input.identityAssessment) ||
      isDegraded(input.riskAssessment)
    ) {
      keyFactors.push(
        `Workflow degraded: failed agent(s) [${input.workflowHealth.failedAgents.join(', ')}]`
      );
      recommendedNextSteps.push('Assign case to senior onboarding analyst for manual verification.');
      recommendedNextSteps.push('Re-run failed automated agent check once service health is restored.');
      return {
        decision: 'REFER_MANUAL',
        confidence: 0.45,
        rationale:
          'One or more specialised review agents failed after exhausting retries. Per fail-safe policy, automated approval is blocked and the case must be reviewed manually.',
        keyFactors,
        evidenceCitations,
        recommendedNextSteps,
      };
    }

    const doc = input.documentAssessment;
    const id = input.identityAssessment;
    const risk = input.riskAssessment;

    // Critical sanctions / extreme risk -> Reject
    if (risk.riskLevel === 'CRITICAL' && risk.triggeredIndicators.includes('SANCTIONS_HIT')) {
      keyFactors.push(`Critical AML risk (${risk.riskScore}/100): sanctions watchlist hit`);
      if (risk.triggeredIndicators.includes('PEP_EXPOSURE')) {
        keyFactors.push('PEP exposure combined with prior rejection / high-risk jurisdiction');
      }
      recommendedNextSteps.push('Escalate to Financial Crime / Sanctions Compliance for formal rejection sign-off.');
      recommendedNextSteps.push('Preserve immutable audit trail; do not notify applicant prior to compliance clearance.');
      return {
        decision: 'REJECT',
        confidence: 0.94,
        rationale: `Recommend REJECT due to critical sanctions watchlist hit (${risk.riskScore}/100 risk score) and compounding AML indicators despite valid identity/document submission.`,
        keyFactors,
        evidenceCitations,
        recommendedNextSteps,
      };
    }

    // Any doc deficiency, identity mismatch, or medium/high risk -> Refer for manual review
    if (
      doc.status !== 'COMPLETE' ||
      id.consistencyStatus !== 'CONSISTENT' ||
      risk.riskLevel === 'HIGH' ||
      risk.riskLevel === 'MEDIUM' ||
      risk.riskLevel === 'CRITICAL'
    ) {
      if (doc.status !== 'COMPLETE') {
        keyFactors.push(`Documents ${doc.status} (${doc.completenessScore}% complete)`);
        recommendedNextSteps.push('Request replacement/missing KYC documents from applicant.');
      }
      if (id.consistencyStatus !== 'CONSISTENT') {
        keyFactors.push(`Identity consistency: ${id.consistencyStatus} (${id.discrepancies.length} discrepancies)`);
        recommendedNextSteps.push('Verify identity and residency contradictions with supporting evidence.');
      }
      if (risk.riskLevel !== 'LOW') {
        keyFactors.push(`Risk rated ${risk.riskLevel} (score ${risk.riskScore}/100)`);
        recommendedNextSteps.push('Conduct Enhanced Due Diligence (EDD) on source of funds and expected volumes.');
      }

      return {
        decision: 'REFER_MANUAL',
        confidence: 0.88,
        rationale: `Recommend REFER_MANUAL: ${keyFactors.join('; ')}. Human compliance review is required before onboarding action.`,
        keyFactors,
        evidenceCitations,
        recommendedNextSteps,
      };
    }

    // Clean pass
    keyFactors.push('100% document completeness verified');
    keyFactors.push('Zero identity or residency discrepancies');
    keyFactors.push(`Low AML/KYC risk (score ${risk.riskScore}/100)`);
    recommendedNextSteps.push('Proceed with standard account provisioning per active autonomy policy.');

    return {
      decision: 'APPROVE',
      confidence: 0.94,
      rationale:
        'All specialised checks passed cleanly: complete and unexpired documents, consistent identity/address records, and low AML risk score.',
      keyFactors,
      evidenceCitations,
      recommendedNextSteps,
    };
  }
}
