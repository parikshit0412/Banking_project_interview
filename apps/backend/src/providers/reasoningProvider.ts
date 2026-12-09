import type { AgentName } from '@onboarding/shared';
import type { RunTree } from 'langsmith';
import type { ZodType } from 'zod';

export type ProviderErrorCode =
  | 'TRANSIENT'
  | 'RATE_LIMIT'
  | 'SCHEMA_VALIDATION'
  | 'CONFIG_OR_AUTH';

export class ProviderError extends Error {
  public readonly code: ProviderErrorCode;
  public readonly retryable: boolean;

  constructor(code: ProviderErrorCode, message: string, retryable = true) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.retryable = retryable;
  }
}

export interface AgentReasoningRequest<TInput, TOutput> {
  agentName: AgentName;
  role: string;
  goal: string;
  instructions: string;
  outputSchemaDescription: string;
  input: TInput;
  inputSchema: ZodType<TInput>;
  outputSchema: ZodType<TOutput>;
  attempt: number;
  previousError?: string;
  parentRunTree?: RunTree | null;
}

export interface AgentReasoningResponse<TOutput> {
  output: TOutput;
  providerUsed: string;
  rawText?: string;
}

export interface ReasoningProvider {
  readonly id: string;
  executeStructured<TInput, TOutput>(
    request: AgentReasoningRequest<TInput, TOutput>
  ): Promise<AgentReasoningResponse<TOutput>>;
}

