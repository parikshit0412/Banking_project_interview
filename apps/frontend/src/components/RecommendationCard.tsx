import { useState } from 'react';
import type { RecommendationDecision } from '@onboarding/shared';
import { CheckCircle2, Lock, Scale, ShieldCheck, XCircle } from 'lucide-react';
import type { FullWorkflowRun } from '../api/client.js';

interface RecommendationCardProps {
  run: FullWorkflowRun;
  onHumanAction: (actionType: RecommendationDecision, note: string) => Promise<void>;
}

export function RecommendationCard({ run, onHumanAction }: RecommendationCardProps) {
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rec = run.recommendation;
  const action = run.actions[0] ?? null;

  if (!rec) {
    return null;
  }

  const handleDecision = async (decision: RecommendationDecision) => {
    if (!note.trim()) {
      setError('Please enter an audit rationale note before executing a human decision.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onHumanAction(decision, note.trim());
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to execute action');
    } finally {
      setSubmitting(false);
    }
  };

  const decisionBadge =
    rec.decision === 'APPROVE'
      ? 'border-emerald-700 bg-emerald-950/70 text-emerald-300'
      : rec.decision === 'REJECT'
      ? 'border-rose-700 bg-rose-950/70 text-rose-300'
      : 'border-amber-700 bg-amber-950/70 text-amber-300';

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Left: AI Recommendation (Advisory Only) */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-indigo-400" />
            <h3 className="text-sm font-semibold text-white">AI Recommendation (Advisory)</h3>
          </div>
          <span className={`rounded-full border px-3 py-0.5 text-xs font-bold ${decisionBadge}`}>
            {rec.decision} · {Math.round(rec.confidence * 100)}%
          </span>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-slate-200">{rec.summaryRationale}</p>

        <div className="mt-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Key Decision Factors
          </div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-300">
            {rec.keyFactors.map((factor, i) => (
              <li key={i}>{factor}</li>
            ))}
          </ul>
        </div>

        {rec.evidenceRefs.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {rec.evidenceRefs.map((ref) => (
              <span
                key={ref}
                className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300"
              >
                {ref}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Right: Executable Action & Autonomy Policy Gate */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">
              Autonomy Policy Gate & Action Execution
            </h3>
          </div>
          {action && (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                action.status === 'EXECUTED'
                  ? 'border-emerald-700 bg-emerald-950/70 text-emerald-300'
                  : action.status === 'OVERRIDDEN'
                  ? 'border-violet-700 bg-violet-950/70 text-violet-300'
                  : 'border-amber-700 bg-amber-950/70 text-amber-300'
              }`}
            >
              {action.status}
            </span>
          )}
        </div>

        {action && (
          <div className="mt-3 space-y-3">
            <div className="space-y-1">
              {action.policyChecks.map((check) => (
                <div
                  key={check.rule}
                  className="flex items-start justify-between gap-2 rounded bg-slate-950/70 px-2.5 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-1.5">
                    {check.passed ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    )}
                    <span className="font-mono text-[11px] text-slate-200">{check.rule}</span>
                  </div>
                  <span className="text-right text-[11px] text-slate-400">{check.detail}</span>
                </div>
              ))}
            </div>

            {action.status !== 'PENDING_APPROVAL' ? (
              <div className="rounded-lg border border-emerald-800/60 bg-emerald-950/30 p-3 text-xs text-emerald-200">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="h-4 w-4" />
                  Action Executed: {action.actionType} ({action.executionMode})
                </div>
                {action.actorNote && <p className="mt-1 text-slate-300">Note: {action.actorNote}</p>}
              </div>
            ) : (
              <div className="space-y-2.5 rounded-lg border border-amber-700/60 bg-amber-950/25 p-3">
                <div className="text-xs font-semibold text-amber-200">
                  Human Sign-Off Required (AI cannot mutate account state)
                </div>
                {action.exceptionReasons.length > 0 && (
                  <ul className="list-disc pl-4 text-[11px] text-amber-300/90">
                    {action.exceptionReasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                )}
                {error && <p className="text-xs text-rose-300">{error}</p>}
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Enter compliance reviewer rationale (required for audit log)..."
                  className="w-full rounded border border-slate-700 bg-slate-950 p-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDecision('APPROVE')}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    Approve Account
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDecision('REFER_MANUAL')}
                    className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500 disabled:opacity-50"
                  >
                    Keep in Manual EDD
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDecision('REJECT')}
                    className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    Reject Onboarding
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

