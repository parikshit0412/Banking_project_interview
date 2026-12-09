import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Clock, RefreshCw, XCircle } from 'lucide-react';
import type { FullWorkflowRun } from '../api/client.js';

interface ExecutionTraceProps {
  run: FullWorkflowRun;
}

export function ExecutionTrace({ run }: ExecutionTraceProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">Supervisor Execution Trace</h3>
          <p className="text-xs text-slate-400">
            Run <span className="font-mono text-slate-300">{run.id.slice(0, 12)}</span> · Stage:{' '}
            <span className="font-mono text-indigo-300">{run.currentStage}</span> · Steps:{' '}
            {run.stepCount}
          </p>
        </div>
        <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono text-[11px] text-slate-200">
          {run.status}
        </span>
      </div>

      <div className="space-y-2">
        {run.executions.length === 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-400">
            <Clock className="h-4 w-4 animate-spin text-indigo-400" />
            Orchestrator initializing Stage 1 agents...
          </div>
        )}

        {run.executions.map((exec) => {
          const isExpanded = expandedId === exec.id;
          const Icon =
            exec.status === 'SUCCEEDED'
              ? CheckCircle2
              : exec.status === 'RETRYING'
              ? RefreshCw
              : exec.status === 'FAILED'
              ? XCircle
              : AlertTriangle;

          const iconColor =
            exec.status === 'SUCCEEDED'
              ? 'text-emerald-400'
              : exec.status === 'RETRYING'
              ? 'text-amber-400'
              : 'text-rose-400';

          return (
            <div
              key={exec.id}
              className="rounded-lg border border-slate-800 bg-slate-950/70 transition hover:border-slate-700"
            >
              <button
                type="button"
                onClick={() => setExpandedId(isExpanded ? null : exec.id)}
                className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-100">
                        Step {exec.stepOrder}: {exec.agentName}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                        Attempt {exec.attempt}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          exec.status === 'SUCCEEDED'
                            ? 'bg-emerald-950 text-emerald-300'
                            : exec.status === 'RETRYING'
                            ? 'bg-amber-950 text-amber-300'
                            : 'bg-rose-950 text-rose-300'
                        }`}
                      >
                        {exec.status}
                      </span>
                    </div>
                    {exec.errorMessage && (
                      <p className="mt-0.5 text-[11px] text-rose-300">{exec.errorMessage}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 text-[11px] text-slate-400">
                  <span className="hidden rounded bg-slate-900 px-2 py-0.5 font-mono text-slate-400 sm:inline">
                    {exec.providerUsed}
                  </span>
                  <span className="font-mono">{exec.latencyMs}ms</span>
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </div>
              </button>

              {isExpanded && (
                <div className="grid grid-cols-1 gap-3 border-t border-slate-800 p-3 lg:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Typed Input Contract
                    </div>
                    <pre className="max-h-52 overflow-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-300">
                      {JSON.stringify(exec.inputPayload, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Typed Output Contract
                    </div>
                    <pre className="max-h-52 overflow-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-300">
                      {exec.outputPayload
                        ? JSON.stringify(exec.outputPayload, null, 2)
                        : exec.errorMessage ?? 'No output (failed)'}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

