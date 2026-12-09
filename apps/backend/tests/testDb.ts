import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testDbPath = path.resolve(__dirname, '../prisma/test.db');
const testDbUrl = `file:${testDbPath.replace(/\\/g, '/')}`;

let schemaPushed = false;

export function createTestPrisma(): PrismaClient {
  if (!schemaPushed) {
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    execSync('npx prisma db push --skip-generate', {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, DATABASE_URL: testDbUrl },
      stdio: 'pipe',
    });
    schemaPushed = true;
  }

  return new PrismaClient({
    datasources: {
      db: {
        url: testDbUrl,
      },
    },
  });
}

export async function resetTestDb(prisma: PrismaClient): Promise<void> {
  await prisma.caseAction.deleteMany();
  await prisma.recommendation.deleteMany();
  await prisma.workflowEvent.deleteMany();
  await prisma.agentExecution.deleteMany();
  await prisma.workflowRun.deleteMany();
  await prisma.onboardingCase.deleteMany();
}

