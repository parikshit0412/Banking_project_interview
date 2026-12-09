import type {
  AgentFinding,
  DocumentCompletenessOutput,
  IdentityConsistencyOutput,
  RiskIndicatorOutput,
} from '@onboarding/shared';
import { FileCheck2, Fingerprint, ShieldAlert } from 'lucide-react';
import type { FullWorkflowRun } from '../api/client.js';

interface AgentFindingsPanelProps {
  run: FullWorkflowRun;
}

const SEVERITY_STYLE: Record<string, string> = {
  INFO: 'border-slate-700 bg-slate-800/80 text-slate-300',
  LOW: 'border-sky-800 bg-sky-950/60 text-sky-300',
  MEDIUM: 'border-amber-800 bg-amber-950/60 text-amber-300',
  HIGH: 'border-orange-700 bg-orange-950/60 text-orange-300',
  CRITICAL: 'border-rose-700 bg-rose-950/70 text-rose-300',
};

function FindingsList({ findings }: { findings: AgentFinding[] }) {
  return (
    <div className="mt-3 space-y-1.5">
      {findings.map((f) => (
        <div key={f.id} className="rounded-md border border-slate-800 bg-slate-950/70 p-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-slate-100">{f.title}</span>
            <span
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                SEVERITY_STYLE[f.severity] ?? SEVERITY_STYLE.INFO
              }`}
            >
              {f.id} · {f.severity}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">{f.detail}</p>
        </div>
      ))}
    </div>
  );
}

export function AgentFindingsPanel({ run }: AgentFindingsPanelProps) {
  const getLatest = <T,>(agentName: string): { ok: true; data: T } | { ok: false; error: string } | null => {
    const attempts = run.executions.filter((e) => e.agentName === agentName);
    if (attempts.length === 0) return null;
    const succeeded = attempts.find((a) => a.status === 'SUCCEEDED' && a.outputPayload);
    if (succeeded) {
      return { ok: true, data: succeeded.outputPayload as T };
    }
    const last = attempts[attempts.length - 1];
    return { ok: false, error: last?.errorMessage ?? 'Agent failed' };
  };

  const doc = getLatest<DocumentCompletenessOutput>('DOCUMENT_COMPLETENESS');
  const id = getLatest<IdentityConsistencyOutput>('IDENTITY_CONSISTENCY');
  const risk = getLatest<RiskIndicatorOutput>('RISK_INDICATOR');

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      {/* Document Completeness Agent */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-indigo-400" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Document Completeness
            </h4>
          </div>
          {doc?.ok && (
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
              {doc.data.status} ({doc.data.completenessScore}%)
            </span>
          )}
        </div>
        {!doc && <p className="mt-3 text-xs text-slate-500">Pending execution...</p>}
        {doc && !doc.ok && (
          <div className="mt-3 rounded border border-rose-800 bg-rose-950/50 p-2.5 text-xs text-rose-200">
            Agent degraded: {doc.error}
          </div>
        )}
        {doc?.ok && (
          <>
            <p className="mt-2 text-xs text-slate-300">{doc.data.summary}</p>
            <FindingsList findings={doc.data.findings} />
          </>
        )}
      </div>

      {/* Identity Consistency Agent */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Fingerprint className="h-4 w-4 text-sky-400" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Identity Consistency
            </h4>
          </div>
          {id?.ok && (
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-sky-300">
              {id.data.consistencyStatus}
            </span>
          )}
        </div>
        {!id && <p className="mt-3 text-xs text-slate-500">Pending execution...</p>}
        {id && !id.ok && (
          <div className="mt-3 rounded border border-rose-800 bg-rose-950/50 p-2.5 text-xs text-rose-200">
            Agent degraded: {id.error}
          </div>
        )}
        {id?.ok && (
          <>
            <p className="mt-2 text-xs text-slate-300">{id.data.summary}</p>
            <FindingsList findings={id.data.findings} />
          </>
        )}
      </div>

      {/* Risk Indicator Agent */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Risk Indicator Analysis
            </h4>
          </div>
          {risk?.ok && (
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-amber-300">
              {risk.data.riskLevel} ({risk.data.riskScore}/100)
            </span>
          )}
        </div>
        {!risk && <p className="mt-3 text-xs text-slate-500">Pending Stage 2 hand-off...</p>}
        {risk && !risk.ok && (
          <div className="mt-3 rounded border border-rose-800 bg-rose-950/50 p-2.5 text-xs text-rose-200">
            Agent degraded: {risk.error}
          </div>
        )}
        {risk?.ok && (
          <>
            <p className="mt-2 text-xs text-slate-300">{risk.data.summary}</p>
            {risk.data.compoundedRisks.length > 0 && (
              <div className="mt-2 rounded border border-amber-800/60 bg-amber-950/30 p-2 text-[11px] text-amber-200">
                <div className="font-semibold">Compounded Hand-off Risks:</div>
                <ul className="mt-1 list-disc pl-4">
                  {risk.data.compoundedRisks.map((c) => (
                    <li key={c.id}>{c.description}</li>
                  ))}
                </ul>
              </div>
            )}
            <FindingsList findings={risk.data.findings} />
          </>
        )}
      </div>
    </div>
  );
}

