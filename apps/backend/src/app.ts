import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PrismaClient } from '@prisma/client';
import { env, hasValidGroqKey, isLangSmithEnabled } from './config/env.js';
import { createActionsRouter } from './routes/actions.js';
import { createCasesRouter } from './routes/cases.js';
import { createRunsRouter } from './routes/runs.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDistDir = path.resolve(__dirname, '../../frontend/dist');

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
      langsmithEnabled: isLangSmithEnabled(),
      langsmithProject: env.LANGSMITH_PROJECT,
    });
  });

  app.use('/api/cases', createCasesRouter(prisma));
  app.use('/api/cases', createActionsRouter(prisma));
  app.use('/api/runs', createRunsRouter(prisma));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  const indexHtmlPath = path.join(frontendDistDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(frontendDistDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(indexHtmlPath);
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  return app;
}
