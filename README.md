# Multi-Agent Onboarding Case Reviewer

A full-stack TypeScript application where specialised AI agents collaborate under a stateful workflow supervisor to review synthetic banking onboarding cases, produce explainable recommendations, and enforce a strict architectural boundary between AI recommendations and executable account actions.

> **Synthetic Data Only**: All seeded and sample cases (`SYNTH-001` through `SYNTH-006`) use completely fictional data. No real customer or banking information is used.

---

## 1. Architecture

The repository is organized as an **npm workspaces** monorepo with strict TypeScript compilation and runtime Zod validation across boundaries:

```text
├── packages/shared/           # Single source of truth: Zod schemas & TS domain/agent/action types
├── apps/backend/              # Node.js + Express + TypeScript API, Prisma + SQLite, Supervisor, Agents, Groq & LangSmith
├── apps/frontend/             # React + Vite + TypeScript + Tailwind CSS operator workbench
├── samples/                   # Sample JSON payload for UI upload testing
├── Dockerfile                 # Multi-stage production container (API + static frontend)
├── docker-compose.yml         # Local containerized runtime with persistent SQLite volume
└── render.yaml                # Render Docker Web Service blueprint
```

```mermaid
flowchart LR
    UI["React Operator Workbench"] -->|"REST API"| API["Express Backend API"]
    API --> Sup["WorkflowSupervisor (State Machine)"]
    Sup -->|"Stage 1a"| Doc["Document Completeness Agent"]
    Sup -->|"Stage 1b"| Id["Identity Consistency Agent"]
    Doc -->|"Typed Output"| Sup
    Id -->|"Typed Output"| Sup
    Sup -->|"Stage 2 (Case + Stage 1)"| Risk["Risk Indicator Agent"]
    Risk -->|"Typed Output"| Sup
    Sup -->|"Stage 3 (All Findings + Health)"| Rec["Recommendation Agent"]
    Rec -->|"Advisory Decision"| Gate["Autonomy Policy Gate"]
    Gate -->|"Mode 1 or Exception"| Human["Human Approval Queue"]
    Gate -->|"Mode 2 Clean Pass"| Auto["Auto-Executed CaseAction"]
    Sup --> DB[("SQLite via Prisma")]
    Sup -.->|"Optional PII-Redacted Traces"| LS["LangSmith Observability"]
```

---

## 2. Agent Responsibilities

Each agent implements a formal `AgentDefinition<TInput, TOutput>` contract ([base.ts](apps/backend/src/agents/base.ts)) defining its `name`, `role`, `goal`, `instructions`, `inputSchema`, `outputSchema`, and `criticality`:

| Agent | Role & Goal | Key Typed Output |
| :--- | :--- | :--- |
| **Document Completeness Agent** (`DOCUMENT_COMPLETENESS`) | Verify required KYC/KYB documents exist for the customer/account type, are unexpired, readable, and verified. | `status` (`COMPLETE \| PARTIAL \| INCOMPLETE`), `completenessScore`, `missingDocuments[]`, `deficientDocuments[]`, `findings[]` (`DOC-*`) |
| **Identity Consistency Agent** (`IDENTITY_CONSISTENCY`) | Cross-check profile, identity document, address, tax residency, and document expiry for contradictions. | `consistencyStatus` (`CONSISTENT \| MINOR_DISCREPANCY \| MISMATCH`), `checksPerformed[]`, `discrepancies[]`, `confidence`, `findings[]` (`ID-*`) |
| **Risk Indicator Agent** (`RISK_INDICATOR`) | Evaluate AML/KYC flags (sanctions, PEP, adverse media, high-risk jurisdiction, cash-intensive business, prior rejections), expected volume vs. income ratios, **and** compounded anomalies from Stage 1 outputs. | `riskLevel` (`LOW \| MEDIUM \| HIGH \| CRITICAL`), `riskScore`, `triggeredIndicators[]`, `compoundedRisks[]`, `mitigatingFactors[]`, `findings[]` (`RISK-*`) |
| **Recommendation Agent** (`RECOMMENDATION`) | Synthesize upstream typed outputs and `workflowHealth` into an explainable onboarding decision citing upstream evidence IDs. | `decision` (`APPROVE \| REJECT \| REFER_MANUAL`), `confidence`, `rationale`, `keyFactors[]`, `evidenceCitations[]`, `recommendedNextSteps[]` |

---

## 3. Workflow & Orchestration Approach

The `WorkflowSupervisor` ([supervisor.ts](apps/backend/src/orchestrator/supervisor.ts)) coordinates execution as a persisted, staged DAG:

1. **Stage 1 (`RUNNING_STAGE_1`)**: Executes `DOCUMENT_COMPLETENESS` and `IDENTITY_CONSISTENCY` concurrently with Zod-validated inputs and outputs.
2. **Stage 2 (`RUNNING_STAGE_2`)**: Hands Stage 1 typed outputs (or `DegradedAgentNotice` markers on unrecovered failure) to `RISK_INDICATOR` so upstream anomalies compound AML/KYC risk.
3. **Stage 3 (`RUNNING_STAGE_3`)**: Hands all three upstream outputs plus `workflowHealth` (`degraded`, `failedAgents`, `totalRetries`) to `RECOMMENDATION`.
4. **Stage 4 (`EVALUATING_POLICY`)**: Passes the advisory recommendation to `evaluateAutonomyPolicy` ([autonomyGate.ts](apps/backend/src/orchestrator/autonomyGate.ts)).

### Failure Handling, Retries & Termination Conditions
- **Schema Enforcement & Bounded Retries**: Every LLM response is parsed against its Zod `outputSchema`. Transient errors, rate limits, or malformed JSON trigger up to `MAX_AGENT_RETRIES` retries (`2` by default = `3` total attempts) with exponential backoff and Zod validation error feedback injected into retry prompts.
- **Fail-Safe Degradation (Never Fail Open)**: If any Stage 1 or Stage 2 agent exhausts retries, `workflowHealth.degraded` is set to `true` and auto-approval is strictly blocked (`REFER_MANUAL`). If `RECOMMENDATION` fails, the workflow transitions to `TERMINATED_SAFE_REFER` and queues for human disposition.
- **Termination Guards**: Enforces `MAX_WORKFLOW_STEPS` (`12`) and `WORKFLOW_TIMEOUT_MS` (`45000ms`) ceilings to prevent runaway loops or hung runs.

### Separation of AI Recommendations vs. Executable Actions
Agents only emit an advisory `Recommendation` record. Account state (`APPROVED | REJECTED | REFERRED_MANUAL`) is mutated solely via `CaseAction` after Policy Gate or human evaluation:
- **Mode 1 (`HUMAN_APPROVAL_REQUIRED`)**: Always creates a `PENDING_APPROVAL` action requiring explicit human sign-off or override with a mandatory audit note.
- **Mode 2 (`HUMAN_REVIEW_ON_EXCEPTION`)**: Auto-executes `APPROVE` **only** when all 6 deterministic policy rules pass (`noDegradation`, `decision === 'APPROVE'`, `confidence >= 0.85`, `COMPLETE` documents, `CONSISTENT` identity, and `LOW` risk). Any exception routes to the human approval queue with explicit `exceptionReasons[]`.

---

## 4. Completed Functionality

- **Case Ingestion & Synthetic Scenarios**: Create cases via structured form, upload JSON (sample at `samples/synthetic_case_upload.json`), or review 6 pre-seeded scenarios (`SYNTH-001` clean approval, `SYNTH-002` expired/missing docs, `SYNTH-003` identity/residency mismatch, `SYNTH-004` PEP + sanctions hit, `SYNTH-005` SME volume/turnover anomaly, `SYNTH-006` transient fault-injection recovery).
- **Pluggable Reasoning Providers**:
  - `GroqReasoningProvider` (`groq-sdk` with JSON mode and token usage tracking).
  - `MockReasoningProvider` (deterministic rule-grounded fallback when `AI_PROVIDER=mock` or `GROQ_API_KEY` is omitted).
  - `FaultInjectingProvider` (selectable in UI or case flags to demonstrate transient, invalid-schema, and persistent failures live).
- **Operator Workbench UI**: Case queue, autonomy mode switcher, fault simulation selector, live-polling supervisor execution trace with expandable typed I/O contracts, structured agent findings, advisory recommendation vs. action execution controls, and append-only audit log.
- **Observability**: Local relational trace tables (`WorkflowRun`, `AgentExecution`, `WorkflowEvent`) plus optional hierarchical **LangSmith** tracing (`RunTree` per workflow, agent stage, Groq LLM call, and policy gate).
- **Containerized Runtime**: Unified production `Dockerfile`, `docker-compose.yml`, and `render.yaml` Blueprint.

---

## 5. Setup Instructions

### Prerequisites
- Node.js `>= 20` and npm `>= 10` (or Docker Desktop for containerized execution)

### Local Development

```bash
# 1. Install workspace dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Set GROQ_API_KEY in .env (falls back safely to MockReasoningProvider if omitted)
# Optionally set LANGSMITH_TRACING="true" and LANGSMITH_API_KEY="..."

# 3. Generate Prisma Client, push SQLite schema, and seed synthetic cases
npm run db:generate --workspace=@onboarding/backend
npm run db:push
npm run db:seed

# 4. Run typecheck, build, and automated tests
npm run typecheck
npm run build
npm test

# 5. Start backend (http://localhost:4000) and frontend (http://localhost:5173)
npm run dev:backend
npm run dev:frontend
```

### Docker & Render Deployment

```bash
# Run unified production container (API + built React UI + SQLite volume)
docker compose up --build -d
```

- Open `http://localhost:4000` (health check: `http://localhost:4000/api/health`).
- For **Render**, push the repository to GitHub and deploy via [render.yaml](render.yaml) (or Docker Web Service). Set `GROQ_API_KEY` (and optional `LANGSMITH_TRACING` / `LANGSMITH_API_KEY`) in Render's Environment Variables. `docker-entrypoint.mjs` automatically initializes the SQLite schema, seeds the 6 synthetic cases idempotently, and binds `0.0.0.0:$PORT`.

---

## 6. Automated Tests

Implemented with **Vitest** and **Supertest** (`npm test` runs `4` test files / `12` tests):
- `apps/backend/tests/autonomyGate.test.ts` — Verifies Mode 1 mandatory sign-off, Mode 2 clean auto-execution, confidence-threshold escalation, and degraded-run blocking.
- `apps/backend/tests/supervisor.test.ts` — Verifies staged DAG execution, transient fault retry recovery (`SYNTH-006`), persistent upstream failure safe escalation, and `TERMINATED_SAFE_REFER` fallback if `RecommendationAgent` fails.
- `apps/backend/tests/api.integration.test.ts` — End-to-end API test: `GET /api/health` -> `POST /api/cases` -> `POST /api/cases/:id/review` -> `POST /api/cases/:id/actions`.
- `apps/backend/tests/langsmith.test.ts` — Verifies PII redaction on trace payloads and safe no-op behavior when tracing is disabled.

---

## 7. Assumptions & Known Limitations

### Assumptions
- Supporting documents are evaluated from structured upload metadata (`status`, `expiryDate`, `verifiedByUploadMetadata`) rather than binary OCR/PDF parsing.
- Reference evaluation date for deterministic document expiry checks is `2026-12-09`.
- Single-node SQLite (`file:./dev.db` locally or `/app/data/dev.db` in Docker) is sufficient for prototype persistence.

### Known Limitations
- **Ephemeral Render Disk on Free Tier**: Without an attached Render Persistent Disk or external PostgreSQL instance, SQLite state resets on container redeploy (re-seeding `SYNTH-001`–`SYNTH-006` cleanly on boot).
- **In-Process Async Runs**: Reviews execute in-process with UI polling (`450ms`) rather than an external distributed job queue.
- **No Operator Auth / RBAC**: Human decisions record `HUMAN_REVIEWER` without SSO authentication or multi-user role enforcement.

---

## 8. Security Considerations

- **Zero Direct State Mutation by LLMs**: Agents have no database or tool-write capabilities; they return structured JSON parsed strictly by Zod, while state mutations occur only through `AutonomyGate` or human API actions.
- **Prompt Injection Defense**: Untrusted case strings (`riskNotes`, `employerOrCompanyName`) are isolated in structured user payloads with explicit system-prompt instructions treating case fields strictly as data.
- **PII Hygiene**: `redactPiiForLog` and `sanitizeForTrace` mask `documentNumber`, `email`, and `phone` before stdout logging or LangSmith trace export.
- **Auditability**: `WorkflowEvent`, `AgentExecution`, and `CaseAction` store an append-only record of hand-offs, retries, policy rule evaluations, and human overrides.

---

## 9. Productionisation & Safe Progressive Autonomy

### How the Solution Would Be Productionised
1. **Persistence & Queueing**: Switch Prisma datasource to managed **PostgreSQL** and execute workflows on a durable worker queue (**Temporal** or **BullMQ**) with idempotency keys.
2. **Identity, RBAC & Four-Eyes Control**: Integrate corporate SSO/OIDC with role-based permissions (`Analyst` vs. `ComplianceOfficer`) and require dual-control approval for high-risk overrides.
3. **Compliance Audit & Telemetry**: Stream immutable audit logs to WORM/SIEM storage and monitor LangSmith/OpenTelemetry latency, token budgets, and schema-retry rates with alerting.

### How Autonomy Could Be Increased Safely Over Time
1. **Phase 1 — Shadow Mode**: Run agents asynchronously alongside human reviewers without surfacing decisions to measure agreement rates and false-approval risk.
2. **Phase 2 — Human-in-the-Loop (`HUMAN_APPROVAL_REQUIRED`)**: Present pre-assembled findings and rationale to analysts while requiring 100% human sign-off.
3. **Phase 3 — Exception-Based STP (`HUMAN_REVIEW_ON_EXCEPTION`)**: Enable straight-through approval only for low-risk, high-confidence, complete-doc, consistent-identity cases under strict deterministic policy gates.
4. **Phase 4 — Tiered Autonomy with Continuous QA**: Add mandatory random QA sampling (e.g., 5–10% human re-audit of auto-approved cases), drift detection, and automated fallback to Mode 1 if human override rates or risk exceptions spike.

---

## 10. AI Development Tool Disclosure

- Built with AI coding assistance (**Antigravity / Gemini**) used for boilerplate scaffolding, React UI components, TypeScript/Prisma setup, and test generation.
- Key architectural and engineering decisions—including the custom TypeScript state-machine orchestrator (`WorkflowSupervisor`), staged cross-agent hand-off DAG (`Stage 1 -> Risk -> Recommendation`), strict Zod boundary contracts, deterministic `AutonomyGate` separation between recommendations and executable actions, fail-safe degradation/fault injection, Groq + fallback provider abstraction, and PII-redacted LangSmith tracing—were designed, reviewed, and verified directly.
