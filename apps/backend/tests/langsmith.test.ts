import { describe, expect, it } from 'vitest';
import { isLangSmithEnabled } from '../src/config/env.js';
import {
  finishRunTree,
  sanitizeForTrace,
  startChildRunTree,
  startRootRunTree,
} from '../src/observability/langsmith.js';

describe('LangSmith Observability Integration', () => {
  it('disables remote tracing safely in test environment', () => {
    expect(isLangSmithEnabled()).toBe(false);
  });

  it('redacts sensitive synthetic PII fields before emitting trace payloads', () => {
    const sanitized = sanitizeForTrace({
      documentNumber: 'SYNTH-UK-884120',
      email: 'elena.vance@synthetic-example.test',
      phone: '+44-7700-900112',
      referenceCode: 'SYNTH-001',
    });

    expect(sanitized.documentNumber).toBe('SYN***');
    expect(sanitized.email).toBe('el***@synthetic-example.test');
    expect(sanitized.phone).toBe('+44***');
    expect(sanitized.referenceCode).toBe('SYNTH-001');
  });

  it('returns null / no-ops cleanly when tracing is disabled', async () => {
    const root = await startRootRunTree({
      name: 'test_root',
      inputs: { hello: 'world' },
    });
    expect(root).toBeNull();

    const child = await startChildRunTree(root, {
      name: 'test_child',
      runType: 'chain',
      inputs: { foo: 'bar' },
    });
    expect(child).toBeNull();

    await expect(finishRunTree(root, { outputs: { ok: true } })).resolves.toBeUndefined();
  });
});

