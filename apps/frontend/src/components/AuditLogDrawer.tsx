import type { CaseDetail, FullWorkflowRun } from '../api/client.js';

interface AuditLogDrawerProps {
  caseDetail: CaseDetail;
  activeRun: FullWorkflowRun | null;
}

export function AuditLogDrawer({ caseDetail, activeRun }: AuditLogDrawerProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Synthetic Case Structured Data */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="mb-2 text-sm font-semibold text-white">Synthetic Onboarding Case Dossier</h3>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="font-semibold text-indigo-300">Customer Profile</div>
            <div className="mt-1 space-y-0.5 text-slate-300">
              <div>Name: {caseDetail.customerProfile.fullName}</div>
              <div>DOB: {caseDetail.customerProfile.dateOfBirth}</div>
              <div>Residency: {caseDetail.customerProfile.residencyCountry}</div>
              <div>
                Volume: ${caseDetail.customerProfile.expectedMonthlyVolumeUsd.toLocaleString()}/mo
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="font-semibold text-sky-300">Identity & Address</div>
            <div className="mt-1 space-y-0.5 text-slate-300">
              <div>
                ID: {caseDetail.identityDetails.documentType} (Exp:{' '}
                {caseDetail.identityDetails.expiryDate})
              </div>
              <div>Name on ID: {caseDetail.identityDetails.fullNameOnDocument}</div>
              <div>DOB on ID: {caseDetail.identityDetails.dobOnDocument}</div>
              <div>Address Country: {caseDetail.addressDetails.country}</div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="font-semibold text-emerald-300">Employment & Documents</div>
            <div className="mt-1 space-y-0.5 text-slate-300">
              <div>Entity: {caseDetail.employmentOrCompany.employerOrCompanyName}</div>
              <div>
                Income: $
                {caseDetail.employmentOrCompany.annualIncomeOrTurnoverUsd.toLocaleString()}/yr
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {caseDetail.supportingDocuments.map((d) => (
                  <span
                    key={d.id}
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      d.status === 'PROVIDED'
                        ? 'bg-emerald-950 text-emerald-300'
                        : 'bg-rose-950 text-rose-300'
                    }`}
                  >
                    {d.type}: {d.status}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="font-semibold text-amber-300">Risk Indicators</div>
            <div className="mt-1 space-y-0.5 text-slate-300">
              <div>
                Flags:{' '}
                {[
                  caseDetail.riskIndicators.pepFlag && 'PEP',
                  caseDetail.riskIndicators.sanctionsHitFlag && 'SANCTIONS',
                  caseDetail.riskIndicators.adverseMediaFlag && 'ADVERSE_MEDIA',
                  caseDetail.riskIndicators.highRiskJurisdictionFlag && 'HIGH_RISK_JUR',
                  caseDetail.riskIndicators.cashIntensiveBusinessFlag && 'CASH_INTENSIVE',
                  caseDetail.riskIndicators.priorRejectionFlag && 'PRIOR_REJECTION',
                ]
                  .filter(Boolean)
                  .join(', ') || 'None'}
              </div>
              <div className="text-slate-400">{caseDetail.riskIndicators.riskNotes}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Append-Only Audit Events */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="mb-2 text-sm font-semibold text-white">Append-Only Workflow Audit Log</h3>
        {!activeRun || activeRun.events.length === 0 ? (
          <p className="text-xs text-slate-500">Run a multi-agent review to record audit events.</p>
        ) : (
          <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
            {activeRun.events.map((ev) => (
              <div
                key={ev.id}
                className="rounded border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-indigo-300">
                    {ev.eventType} · {ev.actor}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(ev.createdAt).toLocaleTimeString()}
                  </span>
                </div>
                <p className="mt-0.5 text-slate-300">{ev.message}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

