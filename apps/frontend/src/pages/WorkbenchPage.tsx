import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AgentName,
  AutonomyMode,
  CreateOnboardingCaseInput,
  ProviderMode,
  RecommendationDecision,
} from '@onboarding/shared';
import { Bot, Cpu, KeyRound, Play, Sparkles } from 'lucide-react';
import {
  createCase,
  fetchCaseDetail,
  fetchCases,
  fetchHealth,
  fetchRun,
  submitHumanAction,
  triggerReview,
  updateAutonomyMode,
} from '../api/client.js';
import { AgentFindingsPanel } from '../components/AgentFindingsPanel.tsx';
import { AuditLogDrawer } from '../components/AuditLogDrawer.tsx';
import { CaseFormModal } from '../components/CaseFormModal.tsx';
import { CaseList } from '../components/CaseList.tsx';
import { ExecutionTrace } from '../components/ExecutionTrace.tsx';
import { RecommendationCard } from '../components/RecommendationCard.tsx';

type FaultPreset = 'NONE' | 'TRANSIENT_RISK' | 'INVALID_SCHEMA_ID' | 'PERSISTENT_RISK' | 'PERSISTENT_REC';

const FAULT_MAP: Record<
  FaultPreset,
  { injectFaultOnAgent: AgentName | null; faultMode: 'TRANSIENT_ONCE' | 'PERSISTENT_FAILURE' | 'INVALID_SCHEMA_ONCE' | null }
> = {
  NONE: { injectFaultOnAgent: null, faultMode: null },
  TRANSIENT_RISK: { injectFaultOnAgent: 'RISK_INDICATOR', faultMode: 'TRANSIENT_ONCE' },
  INVALID_SCHEMA_ID: { injectFaultOnAgent: 'IDENTITY_CONSISTENCY', faultMode: 'INVALID_SCHEMA_ONCE' },
  PERSISTENT_RISK: { injectFaultOnAgent: 'RISK_INDICATOR', faultMode: 'PERSISTENT_FAILURE' },
  PERSISTENT_REC: { injectFaultOnAgent: 'RECOMMENDATION', faultMode: 'PERSISTENT_FAILURE' },
};

export function WorkbenchPage() {
  const queryClient = useQueryClient();
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [modalTab, setModalTab] = useState<'form' | 'json' | null>(null);
  const [providerMode, setProviderMode] = useState<ProviderMode>('groq');
  const [customGroqKey, setCustomGroqKey] = useState('');
  const [faultPreset, setFaultPreset] = useState<FaultPreset>('NONE');
  const [pollingRunId, setPollingRunId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const healthQuery = useQuery({ queryKey: ['health'], queryFn: fetchHealth });
  const casesQuery = useQuery({ queryKey: ['cases'], queryFn: fetchCases });

  useEffect(() => {
    if (!selectedCaseId && casesQuery.data && casesQuery.data.length > 0) {
      setSelectedCaseId(casesQuery.data[0]!.id);
    }
  }, [casesQuery.data, selectedCaseId]);

  const caseDetailQuery = useQuery({
    queryKey: ['case', selectedCaseId],
    queryFn: () => fetchCaseDetail(selectedCaseId!),
    enabled: Boolean(selectedCaseId),
  });

  const activeRunQuery = useQuery({
    queryKey: ['run', pollingRunId],
    queryFn: () => fetchRun(pollingRunId!),
    enabled: Boolean(pollingRunId),
    refetchInterval: (query) => (query.state.data?.completedAt ? false : 450),
  });

  useEffect(() => {
    if (activeRunQuery.data?.completedAt && pollingRunId) {
      void queryClient.invalidateQueries({ queryKey: ['cases'] });
      void queryClient.invalidateQueries({ queryKey: ['case', selectedCaseId] });
    }
  }, [activeRunQuery.data?.completedAt, pollingRunId, queryClient, selectedCaseId]);

  const handleCreateCase = async (input: CreateOnboardingCaseInput) => {
    const created = await createCase(input);
    await queryClient.invalidateQueries({ queryKey: ['cases'] });
    setSelectedCaseId(created.id);
    setPollingRunId(null);
  };

  const handleAutonomyChange = async (mode: AutonomyMode) => {
    if (!selectedCaseId) return;
    await updateAutonomyMode(selectedCaseId, mode);
    await queryClient.invalidateQueries({ queryKey: ['cases'] });
    await queryClient.invalidateQueries({ queryKey: ['case', selectedCaseId] });
  };

  const handleRunReview = async () => {
    if (!selectedCaseId) return;
    setBannerMsg(null);
    const faultCfg =
      faultPreset === 'NONE' && caseDetailQuery.data?.simulationFlags
        ? caseDetailQuery.data.simulationFlags
        : FAULT_MAP[faultPreset];

    const res = await triggerReview(
      selectedCaseId,
      {
        providerMode,
        injectFaultOnAgent: faultCfg.injectFaultOnAgent ?? null,
        faultMode: faultCfg.faultMode ?? null,
      },
      customGroqKey
    );

    if (res.fallbackNotice) {
      setBannerMsg(res.fallbackNotice);
    }
    setPollingRunId(res.runId);
  };

  const handleHumanAction = async (actionType: RecommendationDecision, note: string) => {
    if (!selectedCaseId) return;
    await submitHumanAction(selectedCaseId, { actionType, actorNote: note });
    await queryClient.invalidateQueries({ queryKey: ['cases'] });
    await queryClient.invalidateQueries({ queryKey: ['case', selectedCaseId] });
    if (pollingRunId) {
      await queryClient.invalidateQueries({ queryKey: ['run', pollingRunId] });
    }
  };

  const caseDetail = caseDetailQuery.data;
  const displayedRun =
    pollingRunId && activeRunQuery.data && activeRunQuery.data.caseId === selectedCaseId
      ? activeRunQuery.data
      : caseDetail?.runs[0] ?? null;

  const isRunning = Boolean(displayedRun && !displayedRun.completedAt);

  return (
    <div className="flex h-screen flex-col bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/90 px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600/20 text-indigo-400 ring-1 ring-indigo-500/40">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white">
              Multi-Agent Onboarding Case Reviewer
            </h1>
            <p className="text-[11px] text-slate-400">
              Synthetic Banking KYC/AML · Stateful Supervisor · Groq + Deterministic Policy Gate
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5">
            <Cpu className="h-3.5 w-3.5 text-indigo-400" />
            <span className="text-slate-400">Engine:</span>
            <select
              value={providerMode}
              onChange={(e) => setProviderMode(e.target.value as ProviderMode)}
              className="bg-transparent font-medium text-slate-100 focus:outline-none"
            >
              <option value="groq" className="bg-slate-900">
                Groq ({healthQuery.data?.groqModel ?? 'llama-3.3-70b-versatile'})
              </option>
              <option value="mock" className="bg-slate-900">
                Deterministic Mock
              </option>
            </select>
          </div>

          {providerMode === 'groq' && !healthQuery.data?.groqConfigured && (
            <div className="flex items-center gap-1.5 rounded-lg border border-amber-700/60 bg-amber-950/30 px-2.5 py-1">
              <KeyRound className="h-3.5 w-3.5 text-amber-400" />
              <input
                type="password"
                value={customGroqKey}
                onChange={(e) => setCustomGroqKey(e.target.value)}
                placeholder="Optional Groq API key (or set in .env)"
                className="w-56 bg-transparent text-xs text-amber-100 placeholder:text-amber-300/60 focus:outline-none"
              />
            </div>
          )}

          {healthQuery.data?.groqConfigured && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-700/70 bg-emerald-950/50 px-2.5 py-1 text-[11px] text-emerald-300">
              <Sparkles className="h-3 w-3" />
              Groq API Key Ready
            </span>
          )}

          {healthQuery.data && (
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] ${
                healthQuery.data.langsmithEnabled
                  ? 'border-sky-700/70 bg-sky-950/50 text-sky-300'
                  : 'border-slate-700 bg-slate-800/70 text-slate-400'
              }`}
              title={`LangSmith Project: ${healthQuery.data.langsmithProject}`}
            >
              LangSmith: {healthQuery.data.langsmithEnabled ? healthQuery.data.langsmithProject : 'Off'}
            </span>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 overflow-hidden">
        <CaseList
          cases={casesQuery.data ?? []}
          selectedId={selectedCaseId}
          onSelect={(id) => {
            setSelectedCaseId(id);
            setPollingRunId(null);
            setBannerMsg(null);
          }}
          onOpenNewModal={(tab) => setModalTab(tab)}
        />

        <main className="flex-1 overflow-y-auto p-5">
          {!caseDetail ? (
            <div className="flex h-full items-center justify-center text-sm text-slate-500">
              Select or create a synthetic onboarding case to begin.
            </div>
          ) : (
            <div className="mx-auto max-w-6xl space-y-5">
              {/* Case Control Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/80 p-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-bold text-indigo-300">
                      {caseDetail.referenceCode}
                    </span>
                    <h2 className="text-lg font-semibold text-white">
                      {caseDetail.customerProfile.fullName}
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {caseDetail.customerProfile.customerType} ·{' '}
                    {caseDetail.customerProfile.accountType} ·{' '}
                    {caseDetail.customerProfile.residencyCountry}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex flex-col text-xs">
                    <span className="mb-0.5 text-[10px] uppercase tracking-wider text-slate-400">
                      Autonomy Mode
                    </span>
                    <select
                      value={caseDetail.autonomyMode}
                      onChange={(e) => handleAutonomyChange(e.target.value as AutonomyMode)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-100"
                    >
                      <option value="HUMAN_APPROVAL_REQUIRED">1. Human Approval Required</option>
                      <option value="HUMAN_REVIEW_ON_EXCEPTION">
                        2. Human Review Only on Exception
                      </option>
                    </select>
                  </div>

                  <div className="flex flex-col text-xs">
                    <span className="mb-0.5 text-[10px] uppercase tracking-wider text-slate-400">
                      Fault Simulation
                    </span>
                    <select
                      value={faultPreset}
                      onChange={(e) => setFaultPreset(e.target.value as FaultPreset)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                    >
                      <option value="NONE">Normal (Use Case Flags)</option>
                      <option value="TRANSIENT_RISK">Transient Failure Once (Risk)</option>
                      <option value="INVALID_SCHEMA_ID">Bad Schema Once (Identity)</option>
                      <option value="PERSISTENT_RISK">Persistent Failure (Risk)</option>
                      <option value="PERSISTENT_REC">Persistent Failure (Rec)</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={handleRunReview}
                    className="mt-3.5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {isRunning ? 'Agents Reviewing...' : 'Run Multi-Agent Review'}
                  </button>
                </div>
              </div>

              {bannerMsg && (
                <div className="rounded-lg border border-amber-700/70 bg-amber-950/40 px-4 py-2.5 text-xs text-amber-200">
                  {bannerMsg}
                </div>
              )}

              {displayedRun ? (
                <>
                  <RecommendationCard run={displayedRun} onHumanAction={handleHumanAction} />
                  <AgentFindingsPanel run={displayedRun} />
                  <ExecutionTrace run={displayedRun} />
                </>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/40 p-8 text-center text-xs text-slate-400">
                  No agent workflow runs recorded yet for {caseDetail.referenceCode}. Click{' '}
                  <strong className="text-slate-200">Run Multi-Agent Review</strong> above to start
                  the supervisor orchestrator.
                </div>
              )}

              <AuditLogDrawer caseDetail={caseDetail} activeRun={displayedRun} />
            </div>
          )}
        </main>
      </div>

      {modalTab && (
        <CaseFormModal
          initialTab={modalTab}
          onClose={() => setModalTab(null)}
          onCreate={handleCreateCase}
        />
      )}
    </div>
  );
}

