import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../../../.env');
const localEnvPath = path.resolve(process.cwd(), '.env');

if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}
if (fs.existsSync(localEnvPath)) {
  dotenv.config({ path: localEnvPath, override: false });
}

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1).default('file:./dev.db'),
  AI_PROVIDER: z.enum(['groq', 'mock']).default('groq'),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().min(1).default('llama-3.3-70b-versatile'),
  MAX_AGENT_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  MAX_WORKFLOW_STEPS: z.coerce.number().int().min(4).max(30).default(12),
  WORKFLOW_TIMEOUT_MS: z.coerce.number().int().min(1000).max(180000).default(45000),
  AUTO_APPROVE_CONFIDENCE_THRESHOLD: z.coerce.number().min(0.5).max(1).default(0.85),
  LANGSMITH_TRACING: z.string().optional().default('false'),
  LANGSMITH_API_KEY: z.string().optional(),
  LANGSMITH_PROJECT: z.string().min(1).default('multi-agent-onboarding-reviewer'),
  LANGSMITH_ENDPOINT: z.string().url().default('https://api.smith.langchain.com'),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(): AppEnv {
  return EnvSchema.parse(process.env);
}

export const env = loadEnv();

export function hasValidGroqKey(apiKey = env.GROQ_API_KEY): boolean {
  if (!apiKey) return false;
  const trimmed = apiKey.trim();
  return trimmed.length > 10 && !trimmed.includes('your_groq_api_key');
}

export function isLangSmithEnabled(): boolean {
  if (env.NODE_ENV === 'test') return false;
  const enabledFlag = env.LANGSMITH_TRACING.toLowerCase() === 'true';
  const key = env.LANGSMITH_API_KEY?.trim() ?? '';
  return enabledFlag && key.length > 10 && !key.includes('your_langsmith_api_key');
}
