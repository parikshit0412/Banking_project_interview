import type { ProviderMode } from '@onboarding/shared';
import { env, hasValidGroqKey } from '../config/env.js';
import { GroqReasoningProvider } from './groqProvider.js';
import { MockReasoningProvider } from './mockProvider.js';
import type { ReasoningProvider } from './reasoningProvider.js';

export interface ResolvedProvider {
  provider: ReasoningProvider;
  effectiveMode: ProviderMode;
  fallbackNotice?: string;
}

export function resolveReasoningProvider(
  requestedMode?: ProviderMode,
  customGroqKey?: string
): ResolvedProvider {
  const desired = requestedMode ?? env.AI_PROVIDER;
  if (desired === 'mock') {
    return {
      provider: new MockReasoningProvider(),
      effectiveMode: 'mock',
    };
  }

  const keyToUse = customGroqKey?.trim() || env.GROQ_API_KEY?.trim();
  if (hasValidGroqKey(keyToUse) && keyToUse) {
    return {
      provider: new GroqReasoningProvider(keyToUse, env.GROQ_MODEL),
      effectiveMode: 'groq',
    };
  }

  return {
    provider: new MockReasoningProvider(),
    effectiveMode: 'mock',
    fallbackNotice:
      'GROQ_API_KEY is not configured; supervisor safely fell back to deterministic MockReasoningProvider.',
  };
}

