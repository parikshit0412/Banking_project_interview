import type {
  AgentExecutionRecord,
  AutonomyMode,
  CaseActionRecord,
  CreateOnboardingCaseInput,
  HumanActionRequest,
  OnboardingCase,
  ProviderMode,
  RecommendationRecord,
  TriggerReviewRequest,
  WorkflowEventRecord,
  WorkflowRunRecord,
} from '@onboarding/shared';

export interface FullWorkflowRun extends WorkflowRunRecord {
  executions: AgentExecutionRecord[];
  events: WorkflowEventRecord[];
  recommendation: RecommendationRecord | null;
  actions: CaseActionRecord[];
}

export interface CaseSummary extends OnboardingCase {
  latestRun: FullWorkflowRun | null;
}

export interface CaseDetail extends OnboardingCase {
  runs: FullWorkflowRun[];
}

export interface HealthInfo {
  status: string;
  defaultProvider: ProviderMode;
  groqConfigured: boolean;
  groqModel: string;
  autoApproveThreshold: number;
  langsmithEnabled: boolean;
  langsmithProject: string;
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string; issues?: Array<{ message: string; path: string[] }> };
      if (body.error) msg = body.error;
      if (body.issues?.length) {
        msg += `: ${body.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(', ')}`;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export async function fetchHealth(): Promise<HealthInfo> {
  const res = await fetch('/api/health');
  return handleJson<HealthInfo>(res);
}

export async function fetchCases(): Promise<CaseSummary[]> {
  const res = await fetch('/api/cases');
  return handleJson<CaseSummary[]>(res);
}

export async function fetchCaseDetail(id: string): Promise<CaseDetail> {
  const res = await fetch(`/api/cases/${encodeURIComponent(id)}`);
  return handleJson<CaseDetail>(res);
}

export async function createCase(input: CreateOnboardingCaseInput): Promise<OnboardingCase> {
  const res = await fetch('/api/cases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handleJson<OnboardingCase>(res);
}

export async function updateAutonomyMode(id: string, autonomyMode: AutonomyMode): Promise<OnboardingCase> {
  const res = await fetch(`/api/cases/${encodeURIComponent(id)}/autonomy-mode`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ autonomyMode }),
  });
  return handleJson<OnboardingCase>(res);
}

export async function triggerReview(
  id: string,
  payload: TriggerReviewRequest,
  customGroqKey?: string
): Promise<{ runId: string; providerMode: ProviderMode; fallbackNotice: string | null }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (customGroqKey?.trim()) {
    headers['x-groq-api-key'] = customGroqKey.trim();
  }
  const res = await fetch(`/api/cases/${encodeURIComponent(id)}/review?async=true`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function fetchRun(runId: string): Promise<FullWorkflowRun> {
  const res = await fetch(`/api/runs/${encodeURIComponent(runId)}`);
  return handleJson<FullWorkflowRun>(res);
}

export async function submitHumanAction(
  caseId: string,
  payload: HumanActionRequest
): Promise<{ caseStatus: string; run: FullWorkflowRun | null }> {
  const res = await fetch(`/api/cases/${encodeURIComponent(caseId)}/actions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

