import { useState } from 'react';
import { CreateOnboardingCaseSchema, type CreateOnboardingCaseInput } from '@onboarding/shared';
import { X } from 'lucide-react';

interface CaseFormModalProps {
  initialTab: 'form' | 'json';
  onClose: () => void;
  onCreate: (input: CreateOnboardingCaseInput) => Promise<void>;
}

const SAMPLE_TEMPLATE: CreateOnboardingCaseInput = {
  referenceCode: 'SYNTH-CUSTOM-01',
  autonomyMode: 'HUMAN_REVIEW_ON_EXCEPTION',
  customerProfile: {
    fullName: 'Jordan Mercer',
    dateOfBirth: '1991-08-14',
    nationality: 'United Kingdom',
    residencyCountry: 'United Kingdom',
    customerType: 'INDIVIDUAL',
    accountType: 'CHECKING',
    expectedMonthlyVolumeUsd: 4000,
    email: 'jordan.mercer@synthetic-example.test',
    phone: '+44-7700-900777',
  },
  identityDetails: {
    documentType: 'PASSPORT',
    documentNumber: 'SYNTH-UK-102938',
    issuingCountry: 'United Kingdom',
    issueDate: '2022-01-10',
    expiryDate: '2032-01-10',
    fullNameOnDocument: 'Jordan Mercer',
    dobOnDocument: '1991-08-14',
    taxIdProvided: true,
    taxResidencyCountry: 'United Kingdom',
  },
  addressDetails: {
    street: '10 Bridge Street',
    city: 'Leeds',
    postalCode: 'LS1 4AA',
    country: 'United Kingdom',
    residencyMonths: 30,
    proofOfAddressType: 'UTILITY_BILL',
    proofOfAddressDate: '2026-11-01',
  },
  employmentOrCompany: {
    employmentStatus: 'EMPLOYED',
    employerOrCompanyName: 'Pennine Analytics Ltd',
    industrySector: 'Data Services',
    annualIncomeOrTurnoverUsd: 88000,
    sourceOfFunds: 'Salaried income',
    companyRegistrationNumber: null,
    countryOfIncorporation: null,
  },
  supportingDocuments: [
    {
      id: 'DOC-C01',
      type: 'GOVERNMENT_ID',
      filename: 'jordan_passport.pdf',
      status: 'PROVIDED',
      issuedDate: '2022-01-10',
      expiryDate: '2032-01-10',
      verifiedByUploadMetadata: true,
    },
    {
      id: 'DOC-C02',
      type: 'PROOF_OF_ADDRESS',
      filename: 'jordan_utility_bill.pdf',
      status: 'PROVIDED',
      issuedDate: '2026-11-01',
      expiryDate: null,
      verifiedByUploadMetadata: true,
    },
    {
      id: 'DOC-C03',
      type: 'PROOF_OF_INCOME',
      filename: 'jordan_payslip.pdf',
      status: 'PROVIDED',
      issuedDate: '2026-11-25',
      expiryDate: null,
      verifiedByUploadMetadata: true,
    },
  ],
  riskIndicators: {
    pepFlag: false,
    sanctionsHitFlag: false,
    adverseMediaFlag: false,
    highRiskJurisdictionFlag: false,
    cashIntensiveBusinessFlag: false,
    priorRejectionFlag: false,
    riskNotes: 'Synthetic custom case.',
  },
};

export function CaseFormModal({ initialTab, onClose, onCreate }: CaseFormModalProps) {
  const [tab, setTab] = useState<'form' | 'json'>(initialTab);
  const [draft, setDraft] = useState<CreateOnboardingCaseInput>(() => ({
    ...SAMPLE_TEMPLATE,
    referenceCode: `SYNTH-${Math.floor(100 + Math.random() * 899)}`,
  }));
  const [jsonText, setJsonText] = useState(() =>
    JSON.stringify(
      { ...SAMPLE_TEMPLATE, referenceCode: `SYNTH-${Math.floor(100 + Math.random() * 899)}` },
      null,
      2
    )
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setJsonText(text);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const candidate = tab === 'json' ? JSON.parse(jsonText) : draft;
      const parsed = CreateOnboardingCaseSchema.safeParse(candidate);
      if (!parsed.success) {
        setError(
          parsed.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`).join(' | ')
        );
        return;
      }
      setSubmitting(true);
      await onCreate(parsed.data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse or create case');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h3 className="text-base font-semibold text-white">Create / Upload Synthetic Case</h3>
            <p className="text-xs text-slate-400">
              Synthetic data only — never submit real customer PII.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-slate-800 px-5 pt-3">
          <button
            type="button"
            onClick={() => setTab('form')}
            className={`border-b-2 px-3 pb-2 text-xs font-medium ${
              tab === 'form'
                ? 'border-indigo-500 text-indigo-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Structured Form
          </button>
          <button
            type="button"
            onClick={() => setTab('json')}
            className={`border-b-2 px-3 pb-2 text-xs font-medium ${
              tab === 'json'
                ? 'border-indigo-500 text-indigo-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            JSON Upload / Paste
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
            {error && (
              <div className="rounded-md border border-rose-700/70 bg-rose-950/60 p-3 text-rose-200">
                {error}
              </div>
            )}

            {tab === 'json' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="font-medium text-slate-300">Upload .json file or edit payload</label>
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={handleFileUpload}
                    className="text-xs text-slate-300 file:mr-2 file:rounded file:border-0 file:bg-slate-800 file:px-2.5 file:py-1 file:text-xs file:text-slate-200"
                  />
                </div>
                <textarea
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  rows={18}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-slate-400">Reference Code</label>
                  <input
                    value={draft.referenceCode ?? ''}
                    onChange={(e) => setDraft({ ...draft, referenceCode: e.target.value })}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">Autonomy Mode</label>
                  <select
                    value={draft.autonomyMode}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        autonomyMode: e.target.value as CreateOnboardingCaseInput['autonomyMode'],
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  >
                    <option value="HUMAN_APPROVAL_REQUIRED">Human Approval Required</option>
                    <option value="HUMAN_REVIEW_ON_EXCEPTION">Human Review Only on Exception</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-slate-400">Customer Full Name</label>
                  <input
                    value={draft.customerProfile.fullName}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        customerProfile: { ...draft.customerProfile, fullName: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">Name on ID Document</label>
                  <input
                    value={draft.identityDetails.fullNameOnDocument}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        identityDetails: {
                          ...draft.identityDetails,
                          fullNameOnDocument: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-slate-400">Profile DOB (YYYY-MM-DD)</label>
                  <input
                    value={draft.customerProfile.dateOfBirth}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        customerProfile: { ...draft.customerProfile, dateOfBirth: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">DOB on ID (YYYY-MM-DD)</label>
                  <input
                    value={draft.identityDetails.dobOnDocument}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        identityDetails: { ...draft.identityDetails, dobOnDocument: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-slate-400">Residency Country</label>
                  <input
                    value={draft.customerProfile.residencyCountry}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        customerProfile: {
                          ...draft.customerProfile,
                          residencyCountry: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">Address Country</label>
                  <input
                    value={draft.addressDetails.country}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        addressDetails: { ...draft.addressDetails, country: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-slate-400">Expected Monthly Volume ($)</label>
                  <input
                    type="number"
                    value={draft.customerProfile.expectedMonthlyVolumeUsd}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        customerProfile: {
                          ...draft.customerProfile,
                          expectedMonthlyVolumeUsd: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">Annual Income / Turnover ($)</label>
                  <input
                    type="number"
                    value={draft.employmentOrCompany.annualIncomeOrTurnoverUsd}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        employmentOrCompany: {
                          ...draft.employmentOrCompany,
                          annualIncomeOrTurnoverUsd: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-slate-400">Government ID Status</label>
                  <select
                    value={draft.supportingDocuments[0]?.status ?? 'PROVIDED'}
                    onChange={(e) => {
                      const docs = [...draft.supportingDocuments];
                      if (docs[0]) {
                        docs[0] = {
                          ...docs[0],
                          status: e.target.value as 'PROVIDED' | 'MISSING' | 'EXPIRED' | 'UNREADABLE',
                        };
                      }
                      setDraft({ ...draft, supportingDocuments: docs });
                    }}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  >
                    <option value="PROVIDED">PROVIDED</option>
                    <option value="EXPIRED">EXPIRED</option>
                    <option value="MISSING">MISSING</option>
                    <option value="UNREADABLE">UNREADABLE</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-slate-400">Proof of Address Status</label>
                  <select
                    value={draft.supportingDocuments[1]?.status ?? 'PROVIDED'}
                    onChange={(e) => {
                      const docs = [...draft.supportingDocuments];
                      if (docs[1]) {
                        docs[1] = {
                          ...docs[1],
                          status: e.target.value as 'PROVIDED' | 'MISSING' | 'EXPIRED' | 'UNREADABLE',
                        };
                      }
                      setDraft({ ...draft, supportingDocuments: docs });
                    }}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  >
                    <option value="PROVIDED">PROVIDED</option>
                    <option value="MISSING">MISSING</option>
                    <option value="EXPIRED">EXPIRED</option>
                    <option value="UNREADABLE">UNREADABLE</option>
                  </select>
                </div>

                <div className="col-span-2 grid grid-cols-3 gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  {(
                    [
                      ['pepFlag', 'PEP Flag'],
                      ['sanctionsHitFlag', 'Sanctions Hit'],
                      ['adverseMediaFlag', 'Adverse Media'],
                      ['highRiskJurisdictionFlag', 'High-Risk Jurisdiction'],
                      ['cashIntensiveBusinessFlag', 'Cash-Intensive Biz'],
                      ['priorRejectionFlag', 'Prior Rejection'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-slate-300">
                      <input
                        type="checkbox"
                        checked={draft.riskIndicators[key]}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            riskIndicators: { ...draft.riskIndicators, [key]: e.target.checked },
                          })
                        }
                        className="rounded border-slate-600 bg-slate-900 text-indigo-500"
                      />
                      {label}
                    </label>
                  ))}
                </div>

                <div className="col-span-2">
                  <label className="mb-1 block text-slate-400">Risk Notes</label>
                  <input
                    value={draft.riskIndicators.riskNotes}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        riskIndicators: { ...draft.riskIndicators, riskNotes: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-800 px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Synthetic Case'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

