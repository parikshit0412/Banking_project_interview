import { Router } from 'express';
import {
  AutonomyModeSchema,
  CreateOnboardingCaseSchema,
  TriggerReviewRequestSchema,
} from '@onboarding/shared';
import type { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';
import { WorkflowSupervisor } from '../orchestrator/supervisor.js';
import { resolveReasoningProvider } from '../providers/factory.js';
import { serializeCase, serializeRun } from '../services/caseSerializer.js';

export function createCasesRouter(prisma: PrismaClient): Router {
  const router = Router();

  const supervisor = new WorkflowSupervisor(prisma, {
    maxAgentRetries: env.MAX_AGENT_RETRIES,
    maxWorkflowSteps: env.MAX_WORKFLOW_STEPS,
    workflowTimeoutMs: env.WORKFLOW_TIMEOUT_MS,
    autoApproveConfidenceThreshold: env.AUTO_APPROVE_CONFIDENCE_THRESHOLD,
  });

  // List all cases with latest run summary
  router.get('/', async (_req, res) => {
    const cases = await prisma.onboardingCase.findMany({
      orderBy: [{ referenceCode: 'asc' }],
      include: {
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
          include: {
            recommendation: true,
            actions: true,
          },
        },
      },
    });

    res.json(
      cases.map((c) => {
        const latestRun = c.runs[0] ? serializeRun(c.runs[0]) : null;
        return {
          ...serializeCase(c),
          latestRun,
        };
      })
    );
  });

  // Create synthetic onboarding case (form or JSON upload)
  router.post('/', async (req, res) => {
    const parsed = CreateOnboardingCaseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid onboarding case payload',
        issues: parsed.error.issues,
      });
      return;
    }

    const input = parsed.data;
    const referenceCode =
      input.referenceCode ?? `SYNTH-${Math.floor(1000 + Math.random() * 9000)}`;

    const created = await prisma.onboardingCase.create({
      data: {
        referenceCode,
        accountType: input.customerProfile.accountType,
        autonomyMode: input.autonomyMode,
        caseStatus: 'NEW',
        customerProfile: JSON.stringify(input.customerProfile),
        identityDetails: JSON.stringify(input.identityDetails),
        addressDetails: JSON.stringify(input.addressDetails),
        employmentOrCompany: JSON.stringify(input.employmentOrCompany),
        supportingDocuments: JSON.stringify(input.supportingDocuments),
        riskIndicators: JSON.stringify(input.riskIndicators),
        simulationFlags: input.simulationFlags ? JSON.stringify(input.simulationFlags) : null,
      },
    });

    res.status(201).json(serializeCase(created));
  });

  // Get full case details including runs, executions, events, recommendations, and actions
  router.get('/:id', async (req, res) => {
    const found = await prisma.onboardingCase.findUnique({
      where: { id: req.params.id },
      include: {
        runs: {
          orderBy: { startedAt: 'desc' },
          include: {
            executions: { orderBy: [{ stepOrder: 'asc' }, { attempt: 'asc' }] },
            events: { orderBy: { createdAt: 'asc' } },
            recommendation: true,
            actions: { orderBy: { createdAt: 'desc' } },
          },
        },
      },
    });

    if (!found) {
      res.status(404).json({ error: 'Case not found' });
      return;
    }

    res.json({
      ...serializeCase(found),
      runs: found.runs.map((r) => serializeRun(r)),
    });
  });

  // Update autonomy mode for a case
  router.patch('/:id/autonomy-mode', async (req, res) => {
    const bodySchema = AutonomyModeSchema;
    const modeParsed = bodySchema.safeParse(req.body?.autonomyMode);
    if (!modeParsed.success) {
      res.status(400).json({ error: 'Invalid autonomyMode', issues: modeParsed.error.issues });
      return;
    }

    const existing = await prisma.onboardingCase.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: 'Case not found' });
      return;
    }

    const updated = await prisma.onboardingCase.update({
      where: { id: existing.id },
      data: { autonomyMode: modeParsed.data },
    });

    res.json(serializeCase(updated));
  });

  // Trigger multi-agent review workflow
  router.post('/:id/review', async (req, res) => {
    const existing = await prisma.onboardingCase.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: 'Case not found' });
      return;
    }

    const parsed = TriggerReviewRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid review request', issues: parsed.error.issues });
      return;
    }

    const customGroqKey = req.header('x-groq-api-key') || undefined;
    const resolved = resolveReasoningProvider(parsed.data.providerMode, customGroqKey);
    const overrideSim =
      parsed.data.injectFaultOnAgent !== undefined || parsed.data.faultMode !== undefined
        ? {
            injectFaultOnAgent: parsed.data.injectFaultOnAgent ?? null,
            faultMode: parsed.data.faultMode ?? null,
          }
        : undefined;

    const isAsync = req.query.async === 'true';

    if (isAsync) {
      const runId = await supervisor.createRunShell(
        existing.id,
        existing.autonomyMode as 'HUMAN_APPROVAL_REQUIRED' | 'HUMAN_REVIEW_ON_EXCEPTION',
        resolved.effectiveMode
      );

      void supervisor
        .executeCaseReview({
          caseId: existing.id,
          providerRequested: resolved.effectiveMode,
          baseProvider: resolved.provider,
          fallbackNotice: resolved.fallbackNotice,
          overrideSimulationFlags: overrideSim,
          preCreatedRunId: runId,
        })
        .catch((err) => {
          console.error(`Async workflow run ${runId} crashed:`, err);
        });

      res.status(202).json({
        runId,
        providerMode: resolved.effectiveMode,
        fallbackNotice: resolved.fallbackNotice ?? null,
      });
      return;
    }

    const { runId } = await supervisor.executeCaseReview({
      caseId: existing.id,
      providerRequested: resolved.effectiveMode,
      baseProvider: resolved.provider,
      fallbackNotice: resolved.fallbackNotice,
      overrideSimulationFlags: overrideSim,
    });

    const run = await prisma.workflowRun.findUnique({
      where: { id: runId },
      include: {
        executions: { orderBy: [{ stepOrder: 'asc' }, { attempt: 'asc' }] },
        events: { orderBy: { createdAt: 'asc' } },
        recommendation: true,
        actions: { orderBy: { createdAt: 'desc' } },
      },
    });

    res.status(201).json({
      runId,
      providerMode: resolved.effectiveMode,
      fallbackNotice: resolved.fallbackNotice ?? null,
      run: run ? serializeRun(run) : null,
    });
  });

  return router;
}

