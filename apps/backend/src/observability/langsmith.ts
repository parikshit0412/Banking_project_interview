import { Client, RunTree } from 'langsmith';
import { env, isLangSmithEnabled } from '../config/env.js';
import { redactPiiForLog } from '../db/prisma.js';

let cachedClient: Client | null = null;

export function getLangSmithClient(): Client | null {
  if (!isLangSmithEnabled()) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = new Client({
      apiKey: env.LANGSMITH_API_KEY,
      apiUrl: env.LANGSMITH_ENDPOINT,
    });
  }
  return cachedClient;
}

export function sanitizeForTrace(payload: unknown): Record<string, unknown> {
  try {
    const redacted = JSON.parse(redactPiiForLog(payload)) as unknown;
    if (typeof redacted === 'object' && redacted !== null && !Array.isArray(redacted)) {
      return redacted as Record<string, unknown>;
    }
    return { data: redacted };
  } catch {
    return { data: String(payload) };
  }
}

export async function startRootRunTree(params: {
  name: string;
  inputs: unknown;
  tags?: string[];
  metadata?: Record<string, unknown>;
}): Promise<RunTree | null> {
  const client = getLangSmithClient();
  if (!client) return null;

  try {
    const tree = new RunTree({
      name: params.name,
      run_type: 'chain',
      project_name: env.LANGSMITH_PROJECT,
      client,
      tracingEnabled: true,
      inputs: sanitizeForTrace(params.inputs),
      tags: params.tags,
      extra: params.metadata ? { metadata: params.metadata } : undefined,
    });
    await tree.postRun();
    return tree;
  } catch (err) {
    console.warn('[langsmith] Failed to start root trace:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function startChildRunTree(
  parent: RunTree | null | undefined,
  params: {
    name: string;
    runType: 'chain' | 'llm' | 'tool';
    inputs: unknown;
    tags?: string[];
    metadata?: Record<string, unknown>;
  }
): Promise<RunTree | null> {
  if (!parent) return null;

  try {
    const child = parent.createChild({
      name: params.name,
      run_type: params.runType,
      inputs: sanitizeForTrace(params.inputs),
      tags: params.tags,
      extra: params.metadata ? { metadata: params.metadata } : undefined,
    });
    await child.postRun();
    return child;
  } catch (err) {
    console.warn('[langsmith] Failed to start child trace:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function finishRunTree(
  tree: RunTree | null | undefined,
  params: {
    outputs?: unknown;
    error?: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  if (!tree) return;

  try {
    await tree.end(
      params.outputs !== undefined ? sanitizeForTrace(params.outputs) : undefined,
      params.error,
      undefined,
      params.metadata
    );
    await tree.patchRun({ excludeInputs: true });
  } catch (err) {
    console.warn('[langsmith] Failed to finish trace:', err instanceof Error ? err.message : err);
  }
}
