import { Plus, ShieldAlert, ShieldCheck, Upload } from 'lucide-react';
import type { CaseSummary } from '../api/client.js';

interface CaseListProps {
  cases: CaseSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpenNewModal: (tab: 'form' | 'json') => void;
}

const STATUS_BADGE: Record<string, string> = {
  NEW: 'bg-slate-800 text-slate-300 border-slate-700',
  IN_REVIEW: 'bg-sky-950/70 text-sky-300 border-sky-700/70',
  AWAITING_HUMAN_APPROVAL: 'bg-amber-950/70 text-amber-300 border-amber-700/70',
  APPROVED: 'bg-emerald-950/70 text-emerald-300 border-emerald-700/70',
  REJECTED: 'bg-rose-950/70 text-rose-300 border-rose-700/70',
  REFERRED_MANUAL: 'bg-violet-950/70 text-violet-300 border-violet-700/70',
};

export function CaseList({ cases, selectedId, onSelect, onOpenNewModal }: CaseListProps) {
  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-r border-slate-800 bg-slate-900/60">
      <div className="border-b border-slate-800 p-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Synthetic Case Queue
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">{cases.length} cases loaded</p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => onOpenNewModal('json')}
              title="Upload JSON case"
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Upload className="h-3.5 w-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={() => onOpenNewModal('form')}
              className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              New
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
        {cases.map((c) => {
          const isSelected = c.id === selectedId;
          const profile = c.customerProfile;
          const badgeClass = STATUS_BADGE[c.caseStatus] ?? STATUS_BADGE.NEW;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c.id)}
              className={`w-full rounded-lg border p-3 text-left transition ${
                isSelected
                  ? 'border-indigo-500 bg-indigo-950/35 shadow-sm'
                  : 'border-slate-800/80 bg-slate-900/80 hover:border-slate-700 hover:bg-slate-800/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-indigo-300">
                  {c.referenceCode}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badgeClass}`}
                >
                  {c.caseStatus.replace(/_/g, ' ')}
                </span>
              </div>

              <div className="mt-1.5 truncate text-sm font-medium text-slate-100">
                {profile.fullName}
              </div>

              <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
                <span>
                  {profile.customerType} · {profile.accountType}
                </span>
                <span
                  title={
                    c.autonomyMode === 'HUMAN_REVIEW_ON_EXCEPTION'
                      ? 'Exception-based autonomy'
                      : 'Human approval required'
                  }
                  className="inline-flex items-center gap-1 text-[11px]"
                >
                  {c.autonomyMode === 'HUMAN_REVIEW_ON_EXCEPTION' ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                  )}
                </span>
              </div>

              {c.latestRun?.recommendation && (
                <div className="mt-2 flex items-center justify-between border-t border-slate-800/80 pt-1.5 text-[11px]">
                  <span className="text-slate-500">Latest AI Rec:</span>
                  <span
                    className={`font-semibold ${
                      c.latestRun.recommendation.decision === 'APPROVE'
                        ? 'text-emerald-400'
                        : c.latestRun.recommendation.decision === 'REJECT'
                        ? 'text-rose-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {c.latestRun.recommendation.decision} (
                    {Math.round(c.latestRun.recommendation.confidence * 100)}%)
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
}

