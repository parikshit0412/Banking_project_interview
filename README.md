# Multi-Agent Onboarding Case Reviewer

A full-stack TypeScript application where specialised AI agents collaborate under a stateful workflow supervisor to review synthetic banking onboarding cases, produce explainable recommendations, and enforce a strict architectural boundary between AI recommendations and executable account actions.

> **Synthetic Data Only**: All seeded and sample cases (`SYNTH-001` through `SYNTH-006`) use completely fictional data. No real customer or banking PII is used.

---

## 1. Architecture

The repository is structured as an npm workspaces monorepo with strict end-to-end TypeScript and runtime Zod contracts:

- **`packages/shared`**: Single source of truth for domain schemas, agent input/output contracts, workflow states, and action/policy types.
- **`apps/backend`**: Node.js + Express + TypeScript API, Prisma + SQLite relational persistence, pluggable `GroqReasoningProvider` (`groq-sdk`) and `MockReasoningProvider`, `WorkflowSupervisor` state machine, and deterministic `AutonomyGate`.
- **`apps/frontend`**: React + Vite + TypeScript + Tailwind CSS operator workbench with case queue, structured/JSON case ingestion, live execution trace timeline, structured agent findings, recommendation vs. action execution panel, and append-only audit log.

---

## 2. Agent Responsibilities

Each agent implements a formal `AgentDefinition<TInput, TOutput>` contract (`apps/backend/src/agents/base.ts`) with an explicit role, goal, instructions, Zod input/output schemas, and criticality:

1. **Document Completeness Agent (`DOCUMENT_COMPLETENESS`)**
   - **Goal**: Verify that required KYC/KYB documents exist for the customer/account type, are unexpired, readable, and verified.
   - **Output**: `status` (`COMPLETE | PARTIAL | INCOMPLETE`), `completenessScore`, `missingDocuments`, `deficientDocuments`, and finding IDs (`DOC-*`).
2. **Identity Consistency Agent (`IDENTITY_CONSISTENCY`)**
   - **Goal**: Cross-check customer profile, identity document, address, tax residency, and validity dates for contradictions.
   - **Output**: `consistencyStatus` (`CONSISTENT | MINOR_DISCREPANCY | MISMATCH`), `checksPerformed`, `discrepancies`, `confidence`, and finding IDs (`ID-*`).
3. **Risk Indicator Agent (`RISK_INDICATOR`)**
   - **Goal**: Evaluate raw AML/KYC flags (sanctions, PEP, adverse media, high-risk jurisdiction, cash-intensive business, prior rejections), expected volume vs. income ratios, **and** compounded risks from Stage 1 Document & Identity findings.
   - **Output**: `riskLevel` (`LOW | MEDIUM | HIGH | CRITICAL`), `riskScore`, `triggeredIndicators`, `compoundedRisks`, `mitigatingFactors`, and finding IDs (`RISK-*`).
4. **Recommendation Agent (`RECOMMENDATION`)**
   - **Goal**: Synthesize all upstream typed outputs plus `workflowHealth` (whether any upstream agent failed) into `APPROVE`, `REJECT`, or `REFER_MANUAL` with calibrated confidence, rationale, and evidence citations.

---

## 3. Workflow & Orchestration Approach

The `WorkflowSupervisor` (`apps/backend/src/orchestrator/supervisor.ts`) coordinates a staged DAG:

1. **Stage 1**: Runs `DOCUMENT_COMPLETENESS` and `IDENTITY_CONSISTENCY` concurrently with Zod-validated inputs/outputs.
2. **Stage 2**: Hands Stage 1 typed outputs (or `DegradedAgentNotice` markers on unrecovered failure) to `RISK_INDICATOR` so upstream anomalies compound risk accurately.
3. **Stage 3**: Hands all three upstream outputs plus `workflowHealth` to `RECOMMENDATION`.
4. **Stage 4 (Autonomy Policy Gate)**: Evaluates the recommendation against the active autonomy mode (`apps/backend/src/orchestrator/autonomyGate.ts`).

### Failure, Retry & Termination Guarantees
- **Schema Validation & Retries**: Every LLM response is parsed with Zod. Failures (`TRANSIENT`, `RATE_LIMIT`, `SCHEMA_VALIDATION`) trigger bounded retries (`MAX_AGENT_RETRIES=2`) with exponential delay and validation-error feedback on retry.
- **Fail-Safe Degradation**: If any Stage 1/2 agent exhausts retries, `workflowHealth.degraded` is set to `true` and auto-approval is strictly blocked (`REFER_MANUAL`). If `RECOMMENDATION` fails, the run enters `TERMINATED_SAFE_REFER` and queues for human review.
- **Termination Guards**: Enforces `MAX_WORKFLOW_STEPS` and `WORKFLOW_TIMEOUT_MS` ceilings.

### Separation of Recommendations vs. Executable Actions
Agents only emit a `Recommendation` record. Account status (`APPROVED | REJECTED | REFERRED_MANUAL`) is mutated solely through `CaseAction`:
- **Mode 1 (`HUMAN_APPROVAL_REQUIRED`)**: Always creates a `PENDING_APPROVAL` action requiring human confirmation or override with a mandatory audit note.
- **Mode 2 (`HUMAN_REVIEW_ON_EXCEPTION`)**: Auto-executes `APPROVE` **only** when all 6 deterministic policy rules pass (`noDegradation`, `decision === 'APPROVE'`, `confidence >= 0.85`, `COMPLETE` docs, `CONSISTENT` identity, `LOW` risk). Any exception routes to `PENDING_APPROVAL`.

---

## 4. Setup Instructions

### Prerequisites
- Node.js >= 20
- npm >= 10

### Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env and set GROQ_API_KEY="gsk_..." (optional; falls back safely to mock mode if unset)

# 3. Generate Prisma client, push SQLite schema, and seed synthetic cases
npm run db:generate --workspace=@onboarding/backend
npm run db:push
npm run db:seed

# 4. Run automated tests
npm test

# 5. Start backend and frontend in separate terminals
npm run dev:backend
npm run dev:frontend
```

- Backend API: `http://localhost:4000`
- Frontend Workbench: `http://localhost:5173`
- Sample upload JSON: `samples/synthetic_case_upload.json`

### Docker & Render Deployment

Run the full production bundle (Express API + built React UI + SQLite with persistent volume) in Docker:

```bash
docker compose up --build -d
```

Then open `http://localhost:4000` (health check: `http://localhost:4000/api/health`).

For **Render**, this repository includes [Dockerfile](Dockerfile) and [render.yaml](render.yaml):
1. Push the repo to GitHub and create a **Web Service** (or Blueprint) on Render using the Docker runtime.
2. Set `GROQ_API_KEY` in Render's Environment Variables.
3. Render injects `$PORT` automatically; `docker-entrypoint.mjs` pushes the Prisma schema, seeds the 6 synthetic cases idempotently, and starts the unified server.

---

## 5. Assumptions & Known Limitations

- **Synthetic Document Verification**: Supporting documents are represented via structured metadata (`status`, `expiryDate`, `verifiedByUploadMetadata`) rather than running OCR/binary PDF extraction.
- **Single-Node SQLite**: Default local DB is SQLite (`file:./dev.db`). Switching `DATABASE_URL` and Prisma provider to PostgreSQL prepares it for multi-instance deployment.
- **In-Process Async Execution**: Long-running reviews run asynchronously in-process with frontend polling; production workloads would offload runs to a durable job queue (e.g., BullMQ / Temporal).
- **Single Reviewer Role**: Operator actions record `HUMAN_REVIEWER` without multi-user authentication/SSO in this local prototype.

---

## 6. Security Considerations

- **No Direct State Mutation by LLMs**: Agents have zero tool/database write privileges; outputs are strictly advisory JSON validated via Zod.
- **Prompt Injection Mitigation**: Untrusted case strings (`riskNotes`, `employerOrCompanyName`) are isolated in structured user payloads with explicit system-prompt instructions and strict schema parsing.
- **PII Hygiene**: Log redaction helpers (`redactPiiForLog` & `sanitizeForTrace`) mask document numbers, emails, and phone numbers in stdout logs and LangSmith trace payloads.
- **LangSmith Observability**: Optional hierarchical tracing (`LANGSMITH_TRACING=true`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`) captures root workflow runs, per-agent stages, Groq LLM token usage/latency, and Autonomy Policy Gate evaluations.
- **Audit Immutability**: `WorkflowEvent`, `AgentExecution`, and `CaseAction` provide an append-only trace of every hand-off, retry, policy check, and human override.

---

## 7. Productionisation & Safe Progressive Autonomy

### Productionisation Path
1. **Database & Queueing**: Migrate Prisma datasource to PostgreSQL with connection pooling; run orchestrator executions on a durable worker queue (Temporal / BullMQ) with idempotency keys.
2. **Auth & Dual Control**: Add OIDC/SSO + RBAC (`Analyst`, `SeniorComplianceOfficer`) and require four-eyes approval for high-risk overrides.
3. **Observability**: Export OpenTelemetry traces, token/latency budgets, and structured audit sinks to immutable WORM/SIEM storage.

### Increasing Autonomy Safely Over Time
1. **Shadow Mode**: Run multi-agent workflows silently alongside human analysts to benchmark precision/recall and false-approval rates.
2. **Human-in-the-Loop (`HUMAN_APPROVAL_REQUIRED`)**: Require 100% human sign-off while calibrating confidence scores and rationale quality.
3. **Exception-Based STP (`HUMAN_REVIEW_ON_EXCEPTION`)**: Enable straight-through approval only for low-risk, high-confidence, zero-discrepancy cases under deterministic policy gates.
4. **Tiered Autonomy + QA Sampling**: Introduce automated quality-assurance sampling (e.g., 5–10% random human audits of auto-approved cases) and automated rollback to Mode 1 if override or drift metrics spike.

---

## 8. AI Development Tool Disclosure

- Built with AI coding assistance (Antigravity / Gemini) for scaffolding, TypeScript boilerplate, and test generation.
- Architectural decisions—specifically the custom TypeScript state-machine orchestrator, staged DAG cross-agent hand-off (`Stage 1 -> Risk -> Recommendation`), strict Zod contract validation, deterministic `AutonomyGate` separation between AI recommendations and executable actions, fault-injection design, and Groq + fallback provider architecture—were designed and verified directly.

#   B a n k i n g _ p r o j e c t _ i n t e r v i e w  
 