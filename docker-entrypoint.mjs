import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = '/app/data';
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'file:/app/data/dev.db';
}

console.log(`[entrypoint] Syncing Prisma schema (${process.env.DATABASE_URL})...`);
execSync('npx prisma db push --skip-generate --schema=apps/backend/prisma/schema.prisma', {
  stdio: 'inherit',
  env: process.env,
});

console.log('[entrypoint] Seeding synthetic onboarding cases (idempotent)...');
execSync('npm run db:seed', {
  stdio: 'inherit',
  env: process.env,
});

console.log('[entrypoint] Starting backend + frontend server...');
await import(path.resolve('/app/apps/backend/dist/index.js'));

