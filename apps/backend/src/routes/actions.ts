import { Router } from 'express';
import { HumanActionRequestSchema } from '@onboarding/shared';
import type { PrismaClient } from '@prisma/client';
import { serializeRun } from '../services/caseSerializer.js';

export function createActionsRouter(prisma: PrismaClient): Router {
  const router = Router();

  router.post('/:id/actions', async (req, res) => {
    const parsed = HumanActionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid human action request', issues: parsed.error.issues });
      return;
    }

    const pendingAction = await prisma.caseAction.findFirst({
      where: {
        caseId: req.params.id,
        status: 'PENDING_APPROVAL',
      },
      orderBy: { createdAt: 'desc' },
      include: {
        recommendation: true,
      },
    });

    if (!pendingAction) {
      res.status(404).json({
        error: 'No pending human approval action found for this case.',
      });
      return;
    }

    const isOverride = parsed.data.actionType !== pendingAction.recommendation.decision;
    const nextActionStatus = isOverride ? 'OVERRIDDEN' : 'EXECUTED';

    const nextCaseStatus =
      parsed.data.actionType === 'APPROVE'
        ? 'APPROVED'
        : parsed.data.actionType === 'REJECT'
        ? 'REJECTED'
        : 'REFERRED_MANUAL';

    const nextRunStatus =
      parsed.data.actionType === 'APPROVE'
        ? 'COMPLETED_HUMAN_APPROVED'
        : parsed.data.actionType === 'REJECT'
        ? 'COMPLETED_HUMAN_REJECTED'
        : 'COMPLETED_HUMAN_REFERRED';

    await prisma.$transaction(async (tx) => {
      await tx.caseAction.update({
        where: { id: pendingAction.id },
        data: {
          actionType: parsed.data.actionType,
          status: nextActionStatus,
          actorType: 'HUMAN_REVIEWER',
          actorNote: parsed.data.actorNote,
          executedAt: new Date(),
        },
      });

      await tx.workflowRun.update({
        where: { id: pendingAction.runId },
        data: {
          status: nextRunStatus,
          terminationReason: isOverride ? 'HUMAN_OVERRIDE_EXECUTED' : 'HUMAN_CONFIRMED_EXECUTED',
        },
      });

      await tx.onboardingCase.update({
        where: { id: pendingAction.caseId },
        data: { caseStatus: nextCaseStatus },
      });

      await tx.workflowEvent.create({
        data: {
          runId: pendingAction.runId,
          eventType: isOverride ? 'HUMAN_OVERRIDE_EXECUTED' : 'HUMAN_APPROVAL_EXECUTED',
          actor: 'HUMAN_REVIEWER',
          message: `Human reviewer ${isOverride ? 'overrode AI recommendation with' : 'confirmed'} ${parsed.data.actionType}. Note: ${parsed.data.actorNote}`,
          metadata: JSON.stringify({
            aiRecommended: pendingAction.recommendation.decision,
            humanDecision: parsed.data.actionType,
            actionStatus: nextActionStatus,
          }),
        },
      });
    });

    const updatedRun = await prisma.workflowRun.findUnique({
      where: { id: pendingAction.runId },
      include: {
        executions: { orderBy: [{ stepOrder: 'asc' }, { attempt: 'asc' }] },
        events: { orderBy: { createdAt: 'asc' } },
        recommendation: true,
        actions: { orderBy: { createdAt: 'desc' } },
      },
    });

    res.json({
      caseStatus: nextCaseStatus,
      run: updatedRun ? serializeRun(updatedRun) : null,
    });
  });

  return router;
}

