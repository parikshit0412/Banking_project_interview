import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { env, hasValidGroqKey } from './config/env.js';
import { createActionsRouter } from './routes/actions.js';
import { createCasesRouter } from './routes/cases.js';
import { createRunsRouter } from './routes/runs.js';

export function createApp(prisma: PrismaClient) {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      defaultProvider: env.AI_PROVIDER,
      groqConfigured: hasValidGroqKey(),
      groqModel: env.GROQ_MODEL,
      autoApproveThreshold: env.AUTO_APPROVE_CONFIDENCE_THRESHOLD,
    });
  });

  app.use('/api/cases', createCasesRouter(prisma));
  app.use('/api/cases', createActionsRouter(prisma));
  app.use('/api/runs', createRunsRouter(prisma));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  return app;
}

