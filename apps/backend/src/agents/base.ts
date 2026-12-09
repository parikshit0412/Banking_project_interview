import type { AgentName } from '@onboarding/shared';
import type { ZodType } from 'zod';

export interface AgentDefinition<TInput, TOutput> {
  readonly name: AgentName;
  readonly role: string;
  readonly goal: string;
  readonly instructions: string;
  readonly outputSchemaDescription: string;
  readonly inputSchema: ZodType<TInput>;
  readonly outputSchema: ZodType<TOutput>;
  readonly criticality: 'REQUIRED_OR_DEGRADE' | 'SYNTHESIS';
}

