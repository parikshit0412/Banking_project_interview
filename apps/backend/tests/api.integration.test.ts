import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { SYNTHETIC_CASES } from '../prisma/seed.js';
import { createApp } from '../src/app.js';
import { createTestPrisma, resetTestDb } from './testDb.js';

describe('Onboarding Reviewer API Integration', () => {
  let prisma: PrismaClient;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    prisma = createTestPrisma();
    app = createApp(prisma);
  });

  beforeEach(async () => {
    await resetTestDb(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates a case, runs multi-agent review in Mode 1, and records human approval action', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const payload = {
      ...SYNTHETIC_CASES[0]!,
      referenceCode: 'SYNTH-API-01',
      autonomyMode: 'HUMAN_APPROVAL_REQUIRED',
    };

    const createRes = await request(app).post('/api/cases').send(payload);
    expect(createRes.status).toBe(201);
    const caseId = createRes.body.id as string;

    const reviewRes = await request(app)
      .post(`/api/cases/${caseId}/review`)
      .send({ providerMode: 'mock' });
    expect(reviewRes.status).toBe(201);
    expect(reviewRes.body.run.status).toBe('AWAITING_HUMAN_APPROVAL');
    expect(reviewRes.body.run.recommendation.decision).toBe('APPROVE');
    expect(reviewRes.body.run.actions[0].status).toBe('PENDING_APPROVAL');

    const actionRes = await request(app)
      .post(`/api/cases/${caseId}/actions`)
      .send({
        actionType: 'APPROVE',
        actorNote: 'Verified synthetic KYC trace and signed off.',
      });
    expect(actionRes.status).toBe(200);
    expect(actionRes.body.caseStatus).toBe('APPROVED');
    expect(actionRes.body.run.status).toBe('COMPLETED_HUMAN_APPROVED');
    expect(actionRes.body.run.actions[0].status).toBe('EXECUTED');
  });
});

