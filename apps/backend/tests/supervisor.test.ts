import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { SYNTHETIC_CASES } from '../prisma/seed.js';
import { WorkflowSupervisor } from '../src/orchestrator/supervisor.js';
import { MockReasoningProvider } from '../src/providers/mockProvider.js';
import { createTestPrisma, resetTestDb } from './testDb.js';

describe('WorkflowSupervisor Orchestration', () => {
  let prisma: PrismaClient;
  let supervisor: WorkflowSupervisor;

  beforeAll(() => {
    prisma = createTestPrisma();
    supervisor = new WorkflowSupervisor(prisma, {
      maxAgentRetries: 2,
      maxWorkflowSteps: 12,
      workflowTimeoutMs: 15000,
      autoApproveConfidenceThreshold: 0.85,
      retryBaseDelayMs: 5,
    });
  });

  beforeEach(async () => {
    await resetTestDb(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function insertCase(index: number) {
    const sample = SYNTHETIC_CASES[index]!;
    return prisma.onboardingCase.create({
      data: {
        referenceCode: sample.referenceCode,
        accountType: sample.customerProfile.accountType,
        autonomyMode: sample.autonomyMode,
        caseStatus: 'NEW',
        customerProfile: JSON.stringify(sample.customerProfile),
        identityDetails: JSON.stringify(sample.identityDetails),
        addressDetails: JSON.stringify(sample.addressDetails),
        employmentOrCompany: JSON.stringify(sample.employmentOrCompany),
        supportingDocuments: JSON.stringify(sample.supportingDocuments),
        riskIndicators: JSON.stringify(sample.riskIndicators),
        simulationFlags: sample.simulationFlags ? JSON.stringify(sample.simulationFlags) : null,
      },
    });
  }

  it('auto-executes clean case (SYNTH-001) in HUMAN_REVIEW_ON_EXCEPTION mode', async () => {
    const created = await insertCase(0);
    const { runId } = await supervisor.executeCaseReview({
      caseId: created.id,
      providerRequested: 'mock',
      baseProvider: new MockReasoningProvider(),
    });

    const run = await prisma.workflowRun.findUniqueOrThrow({
      where: { id: runId },
      include: { executions: true, recommendation: true, actions: true, events: true },
    });

    expect(run.status).toBe('COMPLETED_AUTO_EXECUTED');
    expect(run.executions.filter((e) => e.status === 'SUCCEEDED')).toHaveLength(4);
    expect(run.recommendation?.decision).toBe('APPROVE');
    expect(run.actions[0]?.status).toBe('EXECUTED');
    expect(run.actions[0]?.executionMode).toBe('AUTO_POLICY');
    expect(run.events.length).toBeGreaterThanOrEqual(6);
  });

  it('recovers from transient fault via retry on SYNTH-006', async () => {
    const created = await insertCase(5); // SYNTH-006 has TRANSIENT_ONCE on RISK_INDICATOR
    const { runId } = await supervisor.executeCaseReview({
      caseId: created.id,
      providerRequested: 'mock',
      baseProvider: new MockReasoningProvider(),
    });

    const run = await prisma.workflowRun.findUniqueOrThrow({
      where: { id: runId },
      include: { executions: true, recommendation: true, actions: true },
    });

    const riskExecutions = run.executions.filter((e) => e.agentName === 'RISK_INDICATOR');
    expect(riskExecutions).toHaveLength(2);
    expect(riskExecutions[0]?.status).toBe('RETRYING');
    expect(riskExecutions[1]?.status).toBe('SUCCEEDED');
    expect(riskExecutions[1]?.attempt).toBe(2);
    expect(run.recommendation?.decision).toBe('APPROVE');
    expect(run.status).toBe('COMPLETED_AUTO_EXECUTED');
  });

  it('never auto-approves when an upstream agent fails persistently', async () => {
    const created = await insertCase(0);
    const { runId } = await supervisor.executeCaseReview({
      caseId: created.id,
      providerRequested: 'mock',
      baseProvider: new MockReasoningProvider(),
      overrideSimulationFlags: {
        injectFaultOnAgent: 'RISK_INDICATOR',
        faultMode: 'PERSISTENT_FAILURE',
      },
    });

    const run = await prisma.workflowRun.findUniqueOrThrow({
      where: { id: runId },
      include: { executions: true, recommendation: true, actions: true },
    });

    const riskExecutions = run.executions.filter((e) => e.agentName === 'RISK_INDICATOR');
    expect(riskExecutions).toHaveLength(3); // 1 initial + 2 retries
    expect(riskExecutions[2]?.status).toBe('FAILED');
    expect(run.recommendation?.decision).toBe('REFER_MANUAL');
    expect(run.status).toBe('AWAITING_HUMAN_APPROVAL');
    expect(run.actions[0]?.status).toBe('PENDING_APPROVAL');
  });

  it('falls back safely to TERMINATED_SAFE_REFER if RecommendationAgent fails persistently', async () => {
    const created = await insertCase(0);
    const { runId } = await supervisor.executeCaseReview({
      caseId: created.id,
      providerRequested: 'mock',
      baseProvider: new MockReasoningProvider(),
      overrideSimulationFlags: {
        injectFaultOnAgent: 'RECOMMENDATION',
        faultMode: 'PERSISTENT_FAILURE',
      },
    });

    const run = await prisma.workflowRun.findUniqueOrThrow({
      where: { id: runId },
      include: { recommendation: true, actions: true },
    });

    expect(run.status).toBe('TERMINATED_SAFE_REFER');
    expect(run.terminationReason).toBe('RECOMMENDATION_AGENT_FAILED_SAFE_REFER');
    expect(run.recommendation?.decision).toBe('REFER_MANUAL');
    expect(run.actions[0]?.status).toBe('PENDING_APPROVAL');
  });
});

