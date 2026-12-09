import type { SimulationFlags } from '@onboarding/shared';
import {
  ProviderError,
  type AgentReasoningRequest,
  type AgentReasoningResponse,
  type ReasoningProvider,
} from './reasoningProvider.js';

export class FaultInjectingProvider implements ReasoningProvider {
  public readonly id: string;
  private readonly inner: ReasoningProvider;
  private readonly flags?: SimulationFlags | null;

  constructor(inner: ReasoningProvider, flags?: SimulationFlags | null) {
    this.inner = inner;
    this.flags = flags;
    this.id = inner.id;
  }

  async executeStructured<TInput, TOutput>(
    request: AgentReasoningRequest<TInput, TOutput>
  ): Promise<AgentReasoningResponse<TOutput>> {
    const target = this.flags?.injectFaultOnAgent;
    const mode = this.flags?.faultMode;

    if (target && mode && request.agentName === target) {
      if (mode === 'PERSISTENT_FAILURE') {
        throw new ProviderError(
          'TRANSIENT',
          `[Simulated Fault] Persistent upstream failure on ${request.agentName}.`,
          true
        );
      }

      if (mode === 'TRANSIENT_ONCE' && request.attempt === 1) {
        throw new ProviderError(
          'TRANSIENT',
          `[Simulated Fault] Transient timeout on ${request.agentName} (attempt 1).`,
          true
        );
      }

      if (mode === 'INVALID_SCHEMA_ONCE' && request.attempt === 1) {
        throw new ProviderError(
          'SCHEMA_VALIDATION',
          `[Simulated Fault] Malformed structured output from ${request.agentName} on attempt 1.`,
          true
        );
      }
    }

    return this.inner.executeStructured(request);
  }
}

