import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import { serializeRun } from '../services/caseSerializer.js';

export function createRunsRouter(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/:runId', async (req, res) => {
    const run = await prisma.workflowRun.findUnique({
      where: { id: req.params.runId },
      include: {
        executions: { orderBy: [{ stepOrder: 'asc' }, { attempt: 'asc' }] },
        events: { orderBy: { createdAt: 'asc' } },
        recommendation: true,
        actions: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!run) {
      res.status(404).json({ error: 'Workflow run not found' });
      return;
    }

    res.json(serializeRun(run));
  });

  return router;
}

