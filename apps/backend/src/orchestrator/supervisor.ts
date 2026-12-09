import type { PrismaClient } from '@prisma/client';
import {
  AddressDetailsSchema,
  CustomerProfileSchema,
  EmploymentOrCompanySchema,
  IdentityDetailsSchema,
  RiskIndicatorsSchema,
  SimulationFlagsSchema,
  SupportingDocumentSchema,
  type AgentName,
  type AutonomyMode,
  type DegradedAgentNotice,
  type DocumentCompletenessOutput,
  type IdentityConsistencyOutput,
  type ProviderMode,
  type RecommendationOutput,
  type RiskIndicatorOutput,
  type SimulationFlags,
  type WorkflowHealth,
} from '@onboarding/shared';
import { z } from 'zod';
import type { AgentDefinition } from '../agents/base.js';
import { DocumentCompletenessAgent } from '../agents/documentCompleteness.js';
import { IdentityConsistencyAgent } from '../agents/identityConsistency.js';
import { RecommendationAgent } from '../agents/recommendation.js';
import { RiskIndicatorAgent } from '../agents/riskIndicator.js';
import { redactPiiForLog, safeJsonParse } from '../db/prisma.js';
import {
  finishRunTree,
  startChildRunTree,
  startRootRunTree,
} from '../observability/langsmith.js';
import { FaultInjectingProvider } from '../providers/faultInjector.js';
import { ProviderError, type ReasoningProvider } from '../providers/reasoningProvider.js';
import { evaluateAutonomyPolicy } from './autonomyGate.js';

export interface SupervisorConfig {
  maxAgentRetries: number;
  maxWorkflowSteps: number;
  workflowTimeoutMs: number;
  autoApproveConfidenceThreshold: number;
  retryBaseDelayMs?: number;
}

export interface RunExecutionOptions {
  caseId: string;
  providerRequested: ProviderMode;
  baseProvider: ReasoningProvider;
  fallbackNotice?: string;
  overrideSimulationFlags?: SimulationFlags | null;
  preCreatedRunId?: string;
}

function isDegraded<T>(val: T | DegradedAgentNotice): val is DegradedAgentNotice {
  return typeof val === 'object' && val !== null && 'failed' in val && (val as { failed?: unknown }).failed === true;
}

export class WorkflowSupervisor {
  private readonly prisma: PrismaClient;
  private readonly config: SupervisorConfig;

  constructor(prisma: PrismaClient, config: SupervisorConfig) {
    this.prisma = prisma;
    this.config = config;
  }

  async createRunShell(caseId: string, autonomyMode: AutonomyMode, providerRequested: ProviderMode): Promise<string> {
    const run = await this.prisma.workflowRun.create({
      data: {
        caseId,
        status: 'QUEUED',
        currentStage: 'INITIALIZING',
        autonomyMode,
        providerRequested,
        stepCount: 0,
      },
    });
    return run.id;
  }

  private async emitEvent(
    runId: string,
    eventType: string,
    actor: string,
    message: string,
    metadata?: unknown
  ): Promise<void> {
    await this.prisma.workflowEvent.create({
      data: {
        runId,
        eventType,
        actor,
        message,
        metadata: metadata ? JSON.stringify(metadata) : null,
      },
    });
  }

  async executeCaseReview(options: RunExecutionOptions): Promise<{ runId: string }> {
    const onboardingCase = await this.prisma.onboardingCase.findUnique({
      where: { id: options.caseId },
    });

    if (!onboardingCase) {
      throw new Error(`OnboardingCase not found: ${options.caseId}`);
    }

    const customerProfile = CustomerProfileSchema.parse(JSON.parse(onboardingCase.customerProfile));
    const identityDetails = IdentityDetailsSchema.parse(JSON.parse(onboardingCase.identityDetails));
    const addressDetails = AddressDetailsSchema.parse(JSON.parse(onboardingCase.addressDetails));
    const employmentOrCompany = EmploymentOrCompanySchema.parse(JSON.parse(onboardingCase.employmentOrCompany));
    const supportingDocuments = z
      .array(SupportingDocumentSchema)
      .parse(JSON.parse(onboardingCase.supportingDocuments));
    const riskIndicators = RiskIndicatorsSchema.parse(JSON.parse(onboardingCase.riskIndicators));
    const storedSimulationFlags = safeJsonParse<SimulationFlags | null>(
      onboardingCase.simulationFlags,
      null
    );
    const activeSimFlags = options.overrideSimulationFlags ?? storedSimulationFlags;
    const autonomyMode = onboardingCase.autonomyMode as AutonomyMode;

    const provider = new FaultInjectingProvider(options.baseProvider, activeSimFlags);

    const run = options.preCreatedRunId
      ? await this.prisma.workflowRun.findUniqueOrThrow({ where: { id: options.preCreatedRunId } })
      : await this.prisma.workflowRun.create({
          data: {
            caseId: onboardingCase.id,
            status: 'QUEUED',
            currentStage: 'INITIALIZING',
            autonomyMode,
            providerRequested: options.providerRequested,
            stepCount: 0,
          },
        });

    await this.prisma.onboardingCase.update({
      where: { id: onboardingCase.id },
      data: { caseStatus: 'IN_REVIEW' },
    });

    await this.emitEvent(
      run.id,
      'RUN_CREATED',
      'SUPERVISOR',
      `Initialized review workflow for ${onboardingCase.referenceCode} (${autonomyMode}, provider=${provider.id}).`,
      { referenceCode: onboardingCase.referenceCode, autonomyMode, provider: provider.id }
    );

    if (options.fallbackNotice) {
      await this.emitEvent(run.id, 'PROVIDER_FALLBACK', 'SUPERVISOR', options.fallbackNotice);
    }

    const rootTrace = await startRootRunTree({
      name: `onboarding_case_review:${onboardingCase.referenceCode}`,
      inputs: {
        referenceCode: onboardingCase.referenceCode,
        autonomyMode,
        customerType: customerProfile.customerType,
        accountType: customerProfile.accountType,
        providerRequested: options.providerRequested,
      },
      tags: [autonomyMode, options.providerRequested, customerProfile.accountType],
      metadata: {
        caseId: onboardingCase.id,
        runId: run.id,
        referenceCode: onboardingCase.referenceCode,
      },
    });

    if (rootTrace) {
      await this.emitEvent(
        run.id,
        'LANGSMITH_TRACE_STARTED',
        'OBSERVABILITY',
        `LangSmith trace initialized (traceId=${rootTrace.trace_id}).`,
        { traceId: rootTrace.trace_id, rootRunId: rootTrace.id }
      );
    }

    try {
      const startTimeMs = Date.now();
      let stepOrder = 0;
      let totalExecutions = 0;
      let totalRetries = 0;
      const failedAgents: AgentName[] = [];

      const checkTerminationBudget = (): string | null => {
        if (totalExecutions >= this.config.maxWorkflowSteps) {
          return `MAX_WORKFLOW_STEPS (${this.config.maxWorkflowSteps}) reached`;
        }
        if (Date.now() - startTimeMs > this.config.workflowTimeoutMs) {
          return `WORKFLOW_TIMEOUT_MS (${this.config.workflowTimeoutMs}ms) exceeded`;
        }
        return null;
      };

      const runAgentWithRetries = async <TInput, TOutput>(
        agent: AgentDefinition<TInput, TOutput>,
        rawInput: TInput
      ): Promise<TOutput | DegradedAgentNotice> => {
        stepOrder += 1;
        const currentStepOrder = stepOrder;
        const validatedInput = agent.inputSchema.parse(rawInput);

        const agentTrace = await startChildRunTree(rootTrace, {
          name: `agent:${agent.name}`,
          runType: 'chain',
          inputs: validatedInput,
          tags: [agent.name, `step-${currentStepOrder}`],
          metadata: { role: agent.role, stepOrder: currentStepOrder },
        });

        await this.emitEvent(
          run.id,
          'AGENT_HANDOFF',
          'SUPERVISOR',
          `Handing off to ${agent.name} (${agent.role}).`,
          { stepOrder: currentStepOrder, inputPreview: redactPiiForLog(validatedInput) }
        );

        let lastErrorMsg = '';
        const maxAttempts = this.config.maxAgentRetries + 1;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          const budgetReason = checkTerminationBudget();
          if (budgetReason) {
            failedAgents.push(agent.name);
            await this.emitEvent(run.id, 'TERMINATION_GUARD_TRIGGERED', 'SUPERVISOR', budgetReason, {
              agentName: agent.name,
            });
            await finishRunTree(agentTrace, { error: budgetReason });
            return {
              agentName: agent.name,
              failed: true,
              reason: budgetReason,
            };
          }

          totalExecutions += 1;
          if (attempt > 1) {
            totalRetries += 1;
          }

          const attemptStart = Date.now();
          try {
            const result = await provider.executeStructured({
              agentName: agent.name,
              role: agent.role,
              goal: agent.goal,
              instructions: agent.instructions,
              outputSchemaDescription: agent.outputSchemaDescription,
              input: validatedInput,
              inputSchema: agent.inputSchema,
              outputSchema: agent.outputSchema,
              attempt,
              previousError: attempt > 1 ? lastErrorMsg : undefined,
              parentRunTree: agentTrace,
            });

            const latencyMs = Date.now() - attemptStart;
            await this.prisma.agentExecution.create({
              data: {
                runId: run.id,
                agentName: agent.name,
                stepOrder: currentStepOrder,
                attempt,
                status: 'SUCCEEDED',
                providerUsed: result.providerUsed,
                inputPayload: JSON.stringify(validatedInput),
                outputPayload: JSON.stringify(result.output),
                latencyMs,
              },
            });

            await this.prisma.workflowRun.update({
              where: { id: run.id },
              data: { stepCount: totalExecutions },
            });

            await this.emitEvent(
              run.id,
              'AGENT_SUCCEEDED',
              agent.name,
              `${agent.name} completed on attempt ${attempt} (${latencyMs}ms).`
            );

            await finishRunTree(agentTrace, {
              outputs: result.output,
              metadata: { attempt, latencyMs, providerUsed: result.providerUsed },
            });

            return result.output;
          } catch (err: unknown) {
            const latencyMs = Date.now() - attemptStart;
            const isProviderErr = err instanceof ProviderError;
            lastErrorMsg = err instanceof Error ? err.message : 'Unknown agent error';
            const retryable = isProviderErr ? err.retryable : true;
            const willRetry = retryable && attempt < maxAttempts;

            await this.prisma.agentExecution.create({
              data: {
                runId: run.id,
                agentName: agent.name,
                stepOrder: currentStepOrder,
                attempt,
                status: willRetry ? 'RETRYING' : 'FAILED',
                providerUsed: provider.id,
                inputPayload: JSON.stringify(validatedInput),
                outputPayload: null,
                errorMessage: lastErrorMsg,
                latencyMs,
              },
            });

            await this.prisma.workflowRun.update({
              where: { id: run.id },
              data: { stepCount: totalExecutions },
            });

            await this.emitEvent(
              run.id,
              willRetry ? 'AGENT_RETRYING' : 'AGENT_FAILED',
              agent.name,
              `${agent.name} attempt ${attempt} failed: ${lastErrorMsg}${
                willRetry ? ' (retrying...)' : ' (retry budget exhausted)'
              }`
            );

            if (!willRetry) {
              break;
            }

            const delay = (this.config.retryBaseDelayMs ?? 150) * attempt;
            if (delay > 0) {
              await new Promise((r) => setTimeout(r, delay));
            }
          }
        }

        failedAgents.push(agent.name);
        await finishRunTree(agentTrace, {
          error: lastErrorMsg || 'Agent failed after exhausting retries',
        });
        return {
          agentName: agent.name,
          failed: true,
          reason: lastErrorMsg || 'Agent failed after exhausting retries',
        };
      };

      // ---------------- STAGE 1: Document Completeness & Identity Consistency ----------------
      await this.prisma.workflowRun.update({
        where: { id: run.id },
        data: { status: 'RUNNING_STAGE_1', currentStage: 'STAGE_1_DOCUMENT_AND_IDENTITY' },
      });

      const [documentAssessment, identityAssessment] = await Promise.all([
        runAgentWithRetries(DocumentCompletenessAgent, {
          referenceCode: onboardingCase.referenceCode,
          customerProfile,
          addressDetails,
          supportingDocuments,
        }),
        runAgentWithRetries(IdentityConsistencyAgent, {
          referenceCode: onboardingCase.referenceCode,
          customerProfile,
          identityDetails,
          addressDetails,
          employmentOrCompany,
        }),
      ]);

      // ---------------- STAGE 2: Risk Indicator Agent (receives Stage 1 typed outputs) ----------------
      await this.prisma.workflowRun.update({
        where: { id: run.id },
        data: { status: 'RUNNING_STAGE_2', currentStage: 'STAGE_2_RISK_ASSESSMENT' },
      });

      const riskAssessment = await runAgentWithRetries(RiskIndicatorAgent, {
        referenceCode: onboardingCase.referenceCode,
        customerProfile,
        employmentOrCompany,
        riskIndicators,
        documentAssessment,
        identityAssessment,
      });

      // ---------------- STAGE 3: Recommendation Agent ----------------
      await this.prisma.workflowRun.update({
        where: { id: run.id },
        data: { status: 'RUNNING_STAGE_3', currentStage: 'STAGE_3_RECOMMENDATION' },
      });

      const workflowHealth: WorkflowHealth = {
        degraded: failedAgents.length > 0,
        failedAgents: [...failedAgents],
        totalRetries,
      };

      const recResult = await runAgentWithRetries(RecommendationAgent, {
        referenceCode: onboardingCase.referenceCode,
        customerType: customerProfile.customerType,
        accountType: customerProfile.accountType,
        documentAssessment,
        identityAssessment,
        riskAssessment,
        workflowHealth,
      });

      let finalRecommendation: RecommendationOutput;
      let recFailed = false;

      if (isDegraded(recResult)) {
        recFailed = true;
        finalRecommendation = {
          decision: 'REFER_MANUAL',
          confidence: 0,
          rationale: `Fail-safe fallback activated: Recommendation Agent failed (${recResult.reason}). Case must be manually reviewed.`,
          keyFactors: [`Recommendation agent failure: ${recResult.reason}`],
          evidenceCitations: [],
          recommendedNextSteps: ['Assign case to human compliance officer for manual review.'],
        };
      } else if (workflowHealth.degraded && recResult.decision === 'APPROVE') {
        finalRecommendation = {
          ...recResult,
          decision: 'REFER_MANUAL',
          confidence: Math.min(recResult.confidence, 0.5),
          rationale: `Supervisor safety override: AI proposed APPROVE, but upstream agent(s) [${workflowHealth.failedAgents.join(', ')}] failed. Forced REFER_MANUAL.`,
          keyFactors: [
            ...recResult.keyFactors,
            `Supervisor fail-safe: degraded upstream agents [${workflowHealth.failedAgents.join(', ')}]`,
          ],
        };
      } else {
        finalRecommendation = recResult;
      }

      const savedRecommendation = await this.prisma.recommendation.create({
        data: {
          runId: run.id,
          decision: finalRecommendation.decision,
          confidence: finalRecommendation.confidence,
          summaryRationale: finalRecommendation.rationale,
          keyFactors: JSON.stringify(finalRecommendation.keyFactors),
          evidenceRefs: JSON.stringify(finalRecommendation.evidenceCitations),
          recommendedNextSteps: JSON.stringify(finalRecommendation.recommendedNextSteps),
        },
      });

      // ---------------- STAGE 4: Autonomy Policy Gate ----------------
      await this.prisma.workflowRun.update({
        where: { id: run.id },
        data: { status: 'EVALUATING_POLICY', currentStage: 'STAGE_4_AUTONOMY_POLICY_GATE' },
      });

      const policyTrace = await startChildRunTree(rootTrace, {
        name: 'autonomy_policy_gate',
        runType: 'tool',
        inputs: {
          autonomyMode,
          decision: finalRecommendation.decision,
          confidence: finalRecommendation.confidence,
          workflowHealth,
        },
      });

      const policyOutcome = evaluateAutonomyPolicy({
        autonomyMode,
        confidenceThreshold: this.config.autoApproveConfidenceThreshold,
        recommendation: finalRecommendation,
        workflowHealth: {
          degraded: workflowHealth.degraded || recFailed,
          failedAgents: recFailed ? [...workflowHealth.failedAgents, 'RECOMMENDATION'] : workflowHealth.failedAgents,
          totalRetries,
        },
        documentAssessment: documentAssessment as DocumentCompletenessOutput | DegradedAgentNotice,
        identityAssessment: identityAssessment as IdentityConsistencyOutput | DegradedAgentNotice,
        riskAssessment: riskAssessment as RiskIndicatorOutput | DegradedAgentNotice,
      });

      await finishRunTree(policyTrace, {
        outputs: {
          shouldAutoExecute: policyOutcome.shouldAutoExecute,
          actionStatus: policyOutcome.actionStatus,
          exceptionReasons: policyOutcome.exceptionReasons,
          policyChecks: policyOutcome.policyChecks,
        },
      });

      await this.prisma.caseAction.create({
        data: {
          caseId: onboardingCase.id,
          runId: run.id,
          recommendationId: savedRecommendation.id,
          actionType: finalRecommendation.decision,
          executionMode: policyOutcome.executionMode,
          status: policyOutcome.actionStatus,
          actorType: policyOutcome.actorType,
          actorNote: policyOutcome.policySummaryNote,
          policyChecks: JSON.stringify(policyOutcome.policyChecks),
          exceptionReasons: JSON.stringify(policyOutcome.exceptionReasons),
          executedAt: policyOutcome.shouldAutoExecute ? new Date() : null,
        },
      });

      const finalRunStatus = recFailed ? 'TERMINATED_SAFE_REFER' : policyOutcome.nextRunStatus;
      const terminationReason = recFailed
        ? 'RECOMMENDATION_AGENT_FAILED_SAFE_REFER'
        : policyOutcome.shouldAutoExecute
        ? 'AUTO_EXECUTED_BY_POLICY'
        : 'AWAITING_HUMAN_DISPOSITION';

      await this.prisma.workflowRun.update({
        where: { id: run.id },
        data: {
          status: finalRunStatus,
          currentStage: 'COMPLETED',
          terminationReason,
          completedAt: new Date(),
        },
      });

      await this.prisma.onboardingCase.update({
        where: { id: onboardingCase.id },
        data: { caseStatus: policyOutcome.nextCaseStatus },
      });

      await this.emitEvent(
        run.id,
        policyOutcome.shouldAutoExecute ? 'ACTION_AUTO_EXECUTED' : 'ACTION_PENDING_HUMAN',
        'AUTONOMY_GATE',
        policyOutcome.policySummaryNote,
        {
          decision: finalRecommendation.decision,
          exceptionReasons: policyOutcome.exceptionReasons,
        }
      );

      await finishRunTree(rootTrace, {
        outputs: {
          finalRunStatus,
          terminationReason,
          recommendation: finalRecommendation,
          actionStatus: policyOutcome.actionStatus,
          shouldAutoExecute: policyOutcome.shouldAutoExecute,
        },
      });

      return { runId: run.id };
    } catch (err) {
      await finishRunTree(rootTrace, {
        error: err instanceof Error ? err.message : 'Unexpected workflow supervisor error',
      });
      throw err;
    }
  }
}
