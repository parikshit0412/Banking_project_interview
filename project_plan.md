# Engineering Plan: Multi-Agent Onboarding Case Reviewer

## 1. Executive Summary & Architectural Philosophy

This plan outlines the architecture and phased implementation of the **Multi-Agent Onboarding Case Reviewer** — a full-stack TypeScript application where specialised AI agents collaborate under a stateful supervisor to review synthetic banking onboarding cases, produce explainable recommendations, and enforce a strict boundary between AI recommendations and executable account actions.

### Key Architectural Decisions

1. **Custom TypeScript State-Machine Orchestrator over Heavy Agent Frameworks**
   - **Decision**: Implement a lightweight, explicit TypeScript orchestrator backed by Zod schemas and persisted workflow state, rather than importing a heavy black-box orchestration framework.
   - **Rationale**: Banking/compliance workflows demand deterministic state transitions, inspectable hand-offs, strict runtime schema enforcement, and straightforward failure recovery. A custom TS orchestrator keeps control flow explicit, debuggable, and testable within a single codebase.

2. **Pluggable AI Reasoning Provider (`Live LLM` + `Deterministic Mock`)**
   - **Decision**: Define an `AIReasoningProvider` interface with two implementations:
     - **LLM Adapter** (e.g., OpenAI / Gemini / Anthropic using structured JSON output).
     - **Deterministic Rule-Grounded Mock Provider** (supports realistic synthetic findings plus explicit fault-injection hooks).
   - **Rationale**: Ensures zero-dependency local execution, fast deterministic automated tests, and the ability to demonstrate agent failures/retries reliably while supporting real LLM reasoning when an API key is configured.

3. **Strict Separation of Recommendation vs. Executable Action**
   - **Decision**: Agents have **read-and-analyze** authority only. They emit a `Recommendation` (`APPROVE | REJECT | REFER_MANUAL`). A separate deterministic **Autonomy Policy Gate** determines whether an action executes automatically (only under strict exception-mode criteria) or waits in a human approval queue.

4. **SQLite + Prisma (or Drizzle) for Local Simplicity with Production Parity**
   - **Decision**: Use **SQLite** via Prisma (or Drizzle) for zero-setup local evaluation, keeping standard relational schema design so switching `DATABASE_URL` to **PostgreSQL** requires minimal effort.

---

## 2. Technology Stack & Repository Layout

### Stack
| Layer | Choice | Purpose |
| :--- | :--- | :--- |
| **Monorepo** | npm workspaces | Share TypeScript types & Zod contracts cleanly between frontend and backend |
| **Frontend** | React + Vite + TypeScript | Fast SPA with strict typing |
| **Styling / State** | Tailwind CSS + TanStack Query | Clean operator workbench UI, polling/SSE trace updates |
| **Backend** | Node.js + Express/Fastify + TypeScript | REST API, orchestrator runtime, policy engine |
| **Database** | SQLite + Prisma ORM | Relational persistence for cases, runs, agent steps, audit logs, and actions |
| **Validation** | Zod | Runtime validation of API payloads and inter-agent contracts |
| **Testing** | Vitest + Supertest | Unit tests for orchestrator/policy gate + API integration tests |

### Proposed Directory Structure

```text
multi-agent-onboarding-reviewer/
├── .env.example
├── package.json                  # npm workspaces root
├── tsconfig.base.json
├── README.md
├── packages/
│   └── shared/                   # Shared TS types & Zod schemas (single source of truth)
│       ├── package.json
│       └── src/
│           ├── case.ts           # OnboardingCase, CustomerProfile, Documents, RiskIndicators
│           ├── agents.ts         # Typed inputs/outputs for each specialised agent
│           ├── workflow.ts       # WorkflowRun, AgentExecution, AutonomyMode, TerminationReason
│           └── actions.ts        # Recommendation, CaseAction, PolicyDecision
├── apps/
│   ├── backend/
│   │   ├── package.json
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── seed.ts           # Synthetic cases covering all workflow branches
│   │   ├── src/
│   │   │   ├── index.ts
│   │   │   ├── app.ts
│   │   │   ├── config/
│   │   │   ├── db/
│   │   │   ├── agents/
│   │   │   │   ├── base.ts                 # AgentDefinition<TIn, TOut> contract
│   │   │   │   ├── documentCompleteness.ts
│   │   │   │   ├── identityConsistency.ts
│   │   │   │   ├── riskIndicator.ts
│   │   │   │   └── recommendation.ts
│   │   │   ├── providers/
│   │   │   │   ├── reasoningProvider.ts    # Interface
│   │   │   │   ├── mockProvider.ts         # Deterministic + fault-injection mode
│   │   │   │   └── llmProvider.ts          # Real LLM structured JSON adapter
│   │   │   ├── orchestrator/
│   │   │   │   ├── supervisor.ts           # DAG execution, retries, hand-offs, termination
│   │   │   │   └── autonomyGate.ts         # Policy engine: Recommendation -> Action
│   │   │   └── routes/
│   │   │       ├── cases.ts
│   │   │       ├── runs.ts
│   │   │       └── actions.ts
│   │   └── tests/
│   │       ├── supervisor.test.ts
│   │       ├── autonomyGate.test.ts
│   │       └── api.integration.test.ts
│   └── frontend/
│       ├── package.json
│       └── src/
│           ├── api/              # Typed API client using @shared schemas
│           ├── components/
│           │   ├── CaseList.tsx
│           │   ├── CaseFormModal.tsx       # Create / JSON Upload
│           │   ├── ExecutionTrace.tsx      # Step-by-step timeline & hand-offs
│           │   ├── AgentFindingsPanel.tsx  # Structured typed outputs per agent
│           │   ├── RecommendationCard.tsx  # AI recommendation vs Action execution
│           │   └── AuditLogDrawer.tsx
│           └── pages/
│               └── WorkbenchPage.tsx
```

---

## 3. Data Model & Relational Schema

All workflow state, agent inputs/outputs, recommendations, and executed actions are persisted relationally for full auditability and replayability.

```mermaid
erDiagram
    ONBOARDING_CASE ||--o{ WORKFLOW_RUN : "reviewed by"
    WORKFLOW_RUN ||--o{ AGENT_EXECUTION : "contains"
    WORKFLOW_RUN ||--o{ WORKFLOW_EVENT : "emits"
    WORKFLOW_RUN ||--o| RECOMMENDATION : "produces"
    RECOMMENDATION ||--o{ CASE_ACTION : "governs"

    ONBOARDING_CASE {
        string id PK
        string referenceCode
        string accountType
        string autonomyMode
        string caseStatus
        json customerProfile
        json identityDetails
        json addressDetails
        json employmentOrCompany
        json supportingDocuments
        json riskIndicators
        json simulationFlags
        datetime createdAt
    }

    WORKFLOW_RUN {
        string id PK
        string caseId FK
        string status
        string currentStage
        string autonomyMode
        int stepCount
        string terminationReason
        datetime startedAt
        datetime completedAt
    }

    AGENT_EXECUTION {
        string id PK
        string runId FK
        string agentName
        int stepOrder
        int attempt
        string status
        string providerUsed
        json inputPayload
        json outputPayload
        string errorMessage
        int latencyMs
        datetime createdAt
    }

    WORKFLOW_EVENT {
        string id PK
        string runId FK
        string eventType
        string actor
        string message
        json metadata
        datetime createdAt
    }

    RECOMMENDATION {
        string id PK
        string runId FK
        string decision
        float confidence
        string summaryRationale
        json keyFactors
        json evidenceRefs
        datetime createdAt
    }

    CASE_ACTION {
        string id PK
        string caseId FK
        string runId FK
        string recommendationId FK
        string actionType
        string executionMode
        string status
        string actorType
        string actorNote
        datetime createdAt
        datetime executedAt
    }
```

### Core Case Input Schema (`@shared/case.ts`)
Each synthetic case captures all six required domains:
1. **`customerProfile`**: `fullName`, `dateOfBirth`, `nationality`, `residencyCountry`, `customerType` (`INDIVIDUAL | SOLE_TRADER | CORPORATE`), `accountType` (`CHECKING | SAVINGS | BUSINESS`), `expectedMonthlyVolume`.
2. **`identityDetails`**: `documentType` (`PASSPORT | NATIONAL_ID | DRIVERS_LICENSE`), `documentNumber`, `issuingCountry`, `issueDate`, `expiryDate`, `fullNameOnDocument`, `dobOnDocument`, `taxIdProvided`.
3. **`addressDetails`**: `street`, `city`, `postalCode`, `country`, `residencyMonths`, `proofOfAddressType`, `proofOfAddressDate`.
4. **`employmentOrCompany`**: `employmentStatus`, `employerOrCompanyName`, `industrySector`, `annualIncomeOrTurnover`, `sourceOfFunds`, `companyRegistrationNumber?`.
5. **`supportingDocuments`**: Array of `{ id, type, filename, status: 'PROVIDED' | 'MISSING' | 'EXPIRED' | 'UNREADABLE', issuedDate?, expiryDate?, verifiedByUploadMetadata }`.
6. **`riskIndicators`**: `pepFlag`, `sanctionsHitFlag`, `adverseMediaFlag`, `highRiskJurisdictionFlag`, `cashIntensiveBusinessFlag`, `priorRejectionFlag`, `riskNotes`.

---

## 4. Multi-Agent Design & Typed Contracts

To satisfy the requirement that agents are genuine specialised components—not plain functions labeled "agents"—each agent implements a formal `AgentDefinition<TInput, TOutput>` contract:

- **`name` & `role`**: Explicit domain persona and authority boundary.
- **`goal`**: Clear objective statement used in prompts and audit metadata.
- **`inputSchema` & `outputSchema`**: Strict Zod schemas validated by the orchestrator before and after execution.
- **`retryPolicy` & `criticality`**: Whether failure aborts/escalates or degrades cleanly.

### Agent Collaboration Topology (Staged DAG, Not Flat Parallelism)

```mermaid
flowchart LR
    Case["Synthetic Onboarding Case"] --> Sup["Workflow Supervisor"]
    Sup -->|"Stage 1a"| Doc["Document Completeness Agent"]
    Sup -->|"Stage 1b"| Id["Identity Consistency Agent"]
    Doc -->|"Typed Output"| Sup
    Id -->|"Typed Output"| Sup
    Sup -->|"Stage 2: Case + Stage 1 Findings"| Risk["Risk Indicator Agent"]
    Risk -->|"Typed Risk Assessment"| Sup
    Sup -->|"Stage 3: All Typed Findings + Run Health"| Rec["Recommendation Agent"]
    Rec -->|"Typed Recommendation"| Sup
    Sup -->|"Policy Check"| Gate["Autonomy Policy Gate"]
    Gate -->|"Mode 1 or Exception"| Human["Human Review Queue"]
    Gate -->|"Mode 2 Clean Pass"| Auto["Auto-Executed Action"]
```

Why this topology works well:
- **Stage 1 (`Document Completeness` & `Identity Consistency`)** inspect independent evidentiary dimensions of the case in parallel (or deterministic sequence) and produce typed findings with finding IDs (e.g., `DOC-01`, `ID-02`).
- **Stage 2 (`Risk Indicator Agent`)** receives the raw `riskIndicators` **plus** the typed outputs from Stage 1. This creates a genuine cross-agent hand-off: for example, an identity mismatch combined with a high-risk industry compounds AML risk rather than evaluating flags in isolation.
- **Stage 3 (`Recommendation Agent`)** receives all three upstream typed outputs **plus** workflow health metadata (e.g., whether any upstream agent failed or produced partial output) to emit a calibrated `APPROVE`, `REJECT`, or `REFER_MANUAL` recommendation citing specific evidence IDs.

### Specialised Agent Contracts

| Agent | Role & Goal | Typed Input | Typed Output |
| :--- | :--- | :--- | :--- |
| **1. Document Completeness Agent** | Verify required onboarding artifacts exist, are current, and meet account-type rules | `customerProfile`, `supportingDocuments`, `addressDetails` | `status: COMPLETE \| PARTIAL \| INCOMPLETE`, `completenessScore (0-100)`, `missingDocuments[]`, `deficientDocuments[]`, `findings[]` |
| **2. Identity Consistency Agent** | Cross-check identity, profile, address, and employment data for contradictions | `customerProfile`, `identityDetails`, `addressDetails`, `employmentOrCompany` | `consistencyStatus: CONSISTENT \| MINOR_DISCREPANCY \| MISMATCH`, `checks[]`, `discrepancies[]`, `confidence (0-1)` |
| **3. Risk Indicator Agent** | Assess AML/KYC, PEP, sanctions, jurisdiction, and compounded anomaly risk | `customerProfile`, `employmentOrCompany`, `riskIndicators`, `docFindings`, `identityFindings` | `riskLevel: LOW \| MEDIUM \| HIGH \| CRITICAL`, `riskScore (0-100)`, `triggeredIndicators[]`, `compoundedRisks[]`, `mitigatingFactors[]` |
| **4. Recommendation Agent** | Synthesize upstream evidence and run health into an explainable onboarding decision | `caseSummary`, `docOutput`, `identityOutput`, `riskOutput`, `workflowHealth` | `decision: APPROVE \| REJECT \| REFER_MANUAL`, `confidence (0-1)`, `rationale`, `evidenceCitations[]`, `recommendedNextSteps[]` |

---

## 5. Orchestration State Machine, Failure Handling & Termination

### Workflow State Machine

```mermaid
stateDiagram-v2
    [*] --> QUEUED
    QUEUED --> RUNNING_STAGE_1 : Supervisor starts run
    RUNNING_STAGE_1 --> RUNNING_STAGE_2 : Doc & Identity valid (or degraded)
    RUNNING_STAGE_1 --> TERMINATED_FAILED : Fatal failure / budget exceeded
    RUNNING_STAGE_2 --> RUNNING_STAGE_3 : Risk output valid (or degraded)
    RUNNING_STAGE_2 --> TERMINATED_FAILED : Fatal failure / budget exceeded
    RUNNING_STAGE_3 --> EVALUATING_POLICY : Recommendation emitted
    RUNNING_STAGE_3 --> TERMINATED_SAFE_REFER : Rec agent failed -> force REFER_MANUAL
    EVALUATING_POLICY --> AWAITING_HUMAN_APPROVAL : Mode 1 OR Mode 2 exception
    EVALUATING_POLICY --> COMPLETED_AUTO_EXECUTED : Mode 2 clean pass
    AWAITING_HUMAN_APPROVAL --> COMPLETED_HUMAN_APPROVED : Human approves / overrides
    AWAITING_HUMAN_APPROVAL --> COMPLETED_HUMAN_REJECTED : Human rejects
    TERMINATED_FAILED --> AWAITING_HUMAN_APPROVAL : Safe escalation fallback
```

### Failure, Retry, and Termination Guarantees

1. **Controlled Hand-Off Validation**: Every agent output is parsed against its Zod `outputSchema`. If an LLM returns malformed JSON or omits required fields, it is treated as a `SCHEMA_VALIDATION_ERROR`, not silently coerced.
2. **Bounded Retries with Backoff**:
   - Each agent step allows up to `MAX_AGENT_RETRIES` (default: `2`, i.e., 3 total attempts) for transient errors (`TIMEOUT`, `RATE_LIMIT`, `SCHEMA_VALIDATION_ERROR`).
   - On schema validation failure in LLM mode, the retry prompt injects the Zod validation error message to guide self-correction.
3. **Graceful Degradation (Never Fail Open)**:
   - If `Document`, `Identity`, or `Risk` fails after exhausting retries, the supervisor records an `AGENT_FAILED` execution entry, constructs a typed `DegradedAgentNotice`, and flags `workflowHealth.degraded = true`.
   - If `RecommendationAgent` fails or `workflowHealth.degraded` is true, the system **never auto-approves**: it enforces a safe fallback to `REFER_MANUAL` with an explicit explanation of which agent failed.
4. **Defined Termination Conditions**:
   - **Normal Completion**: All 4 stages complete and Policy Gate resolves (`COMPLETED_AUTO_EXECUTED` or `AWAITING_HUMAN_APPROVAL`).
   - **Step Ceiling Guard**: `stepCount >= MAX_WORKFLOW_STEPS` (e.g., `12` total executions including retries) terminates the run safely.
   - **Wall-Clock Timeout**: `elapsedMs > WORKFLOW_TIMEOUT_MS` (e.g., `30,000ms`) aborts remaining steps and escalates to manual review.

---

## 6. Autonomy Modes & Separation of Recommendation vs. Action

A core engineering expectation is separating **what the AI recommends** from **what the banking system executes**.

### Mode 1: `HUMAN_APPROVAL_REQUIRED`
- Orchestrator completes analysis and stores a `Recommendation`.
- Autonomy Policy Gate **always** creates a `CaseAction` with `status: PENDING_APPROVAL`.
- A human reviewer must inspect the trace/findings and click **Approve**, **Reject**, or **Refer / Request Info** (with an optional or mandatory override note if diverging from the AI recommendation).
- Only upon human submission does `CaseAction` transition to `EXECUTED` and `OnboardingCase.caseStatus` update.

### Mode 2: `HUMAN_REVIEW_ON_EXCEPTION`
- Autonomy Policy Gate evaluates a transparent, deterministic ruleset:
  - `recommendation.decision === 'APPROVE'`
  - `workflowHealth.degraded === false` (all agents succeeded)
  - `recommendation.confidence >= 0.85`
  - `docOutput.status === 'COMPLETE'`
  - `identityOutput.consistencyStatus === 'CONSISTENT'`
  - `riskOutput.riskLevel === 'LOW'`
- **If all conditions pass**: Policy Gate automatically creates & executes `CaseAction` (`executionMode: AUTO_POLICY`, `status: EXECUTED`) and logs the exact policy checks passed.
- **If any condition fails** (e.g., `REJECT`, `REFER_MANUAL`, medium/high risk, low confidence, discrepancy, or agent failure): Policy Gate blocks auto-execution, marks `status: PENDING_APPROVAL`, and records `exceptionReasons[]` so the human operator immediately sees *why* it dropped into the exception queue.

### Credible Path to Progressive Autonomy
1. **Phase A — Shadow Mode**: Agents run asynchronously on historical/live cases; humans decide independently; system measures agreement rate & false-approval risk.
2. **Phase B — Human-in-the-Loop (Mode 1)**: AI pre-assembles evidence and drafts rationale; 100% human sign-off.
3. **Phase C — Exception-Based STP (Mode 2)**: Low-risk, high-confidence, zero-anomaly cases auto-approve under strict deterministic policy guardrails; all else escalates.
4. **Phase D — Calibrated Tiered Autonomy**: Narrowly scoped auto-rejects (e.g., deterministic confirmed sanctions/expired ID after secondary check) plus continuous drift monitoring and mandatory random 5–10% QA sampling of auto-executed cases.

---

## 7. API & Frontend UX Design

### Backend REST Endpoints
- `GET /api/cases` — List synthetic cases with current status, autonomy mode, and latest recommendation.
- `POST /api/cases` — Create a new case from form data or JSON upload (Zod-validated).
- `GET /api/cases/:id` — Full case detail, latest run, agent executions, recommendation, and action history.
- `PATCH /api/cases/:id/autonomy-mode` — Switch between `HUMAN_APPROVAL_REQUIRED` and `HUMAN_REVIEW_ON_EXCEPTION`.
- `POST /api/cases/:id/review` — Trigger a new `WorkflowRun` (accepts optional `providerMode` or `faultInjection` for testing).
- `GET /api/runs/:runId` — Poll (or `GET /api/runs/:runId/stream` via SSE) live execution trace, step statuses, and events.
- `POST /api/cases/:id/actions` — Human decision endpoint (`APPROVE | REJECT | REFER_MANUAL` + `note`) when `PENDING_APPROVAL`.

### Frontend Operator Workbench
1. **Left Rail — Case Queue & Ingestion**:
   - Filterable list of seeded synthetic cases (badge for status: `New`, `Awaiting Human`, `Auto-Approved`, `Rejected`).
   - `+ New Case` (structured multi-section form) & `Upload JSON` button (with sample template download).
2. **Header Bar — Case Context & Controls**:
   - Customer summary, selected **Autonomy Mode toggle**, and **Run Agent Review** CTA (plus optional Demo Fault-Injection toggle to showcase graceful retry/fallback live).
3. **Main Panel — Three Synchronized Views**:
   - **Execution Trace Timeline**: Visual step-by-step trace showing `Supervisor` -> `Document` / `Identity` -> `Risk` -> `Recommendation` -> `Policy Gate`, with status pills, retry attempt badges, latency (`ms`), and expandable raw typed I/O payloads.
   - **Agent Findings Breakdown**: Clean cards for each agent showing score/status, structured findings list, and cross-references.
   - **Recommendation vs. Action Panel**:
     - Left side: **AI Recommendation** (`APPROVE` / `REJECT` / `REFER_MANUAL`), confidence bar, rationale, and cited evidence IDs.
     - Right side: **System Action & Policy Gate** — either shows `Auto-Executed by Policy Gate` with passed checks, or displays `Pending Human Decision` with **Confirm / Override** buttons and audit note input.
4. **Audit Log Tab**: Chronological immutable event feed (`WORKFLOW_EVENT` + `CASE_ACTION`) proving end-to-end explainability.

---

## 8. Curated Synthetic Dataset (Seed Scenarios)

Every seed case uses 100% fictional data (e.g., `SYNTH-001` through `SYNTH-006`) designed to exercise every requirement:

| Case ID | Scenario | Expected Outcome (Mode 2) | What It Demonstrates |
| :--- | :--- | :--- | :--- |
| `SYNTH-001` | **Clean Individual Onboarding** (complete docs, matching ID/address, low risk) | `APPROVE` -> **Auto-Executed** | Straight-through processing in Exception Mode; contrasts directly with Mode 1 |
| `SYNTH-002` | **Missing & Expired Documents** (expired passport, missing proof of address) | `REFER_MANUAL` -> **Exception Queue** | Document Completeness Agent catches deficiencies and blocks auto-approval |
| `SYNTH-003` | **Identity & Employment Mismatch** (DOB typo on ID vs profile, different country on utility bill) | `REFER_MANUAL` -> **Exception Queue** | Identity Consistency Agent flags contradictions; Risk Agent compounds anomaly |
| `SYNTH-004` | **High-Risk PEP + Sanctions Hit** (complete docs, valid ID, but sanctions/PEP flag + high-risk jurisdiction) | `REJECT` or `REFER_MANUAL` -> **Human Review** | Risk Indicator Agent overrides clean docs/identity; demonstrates no silent approval |
| `SYNTH-005` | **Corporate SME Onboarding** (borderline turnover vs declared source of funds, minor media hit) | `REFER_MANUAL` -> **Exception Queue** | Compounded risk reasoning across Employment + Risk agents |
| `SYNTH-006` | **Simulated Agent Failure / Retry** (triggers transient timeout/bad schema on Risk Agent) | Retry recovery OR safe fallback to `REFER_MANUAL` | Failure handling, retry trace visibility, and safe termination |

---

## 9. Testing, Security & Documentation Strategy

### Automated Tests (Vitest)
1. **Orchestrator Happy Path & Typed Hand-Offs**: Verifies Stage 1 -> Stage 2 -> Stage 3 state transitions, Zod validation at every boundary, and event persistence.
2. **Failure & Retry Handling**:
   - Case A: Agent fails once with transient/schema error, succeeds on retry 2 -> run completes cleanly with `attempt: 2` recorded.
   - Case B: Agent exhausts all retries -> supervisor records failure, sets `degraded = true`, and forces safe `REFER_MANUAL` recommendation.
3. **Autonomy Policy Gate**:
   - Mode 1 (`HUMAN_APPROVAL_REQUIRED`) always leaves action `PENDING_APPROVAL` even for clean `APPROVE` with 0.99 confidence.
   - Mode 2 (`HUMAN_REVIEW_ON_EXCEPTION`) auto-executes clean low-risk `APPROVE`, but routes degraded runs, low confidence (`< 0.85`), medium/high risk, or `REJECT` to human review.
4. **API Integration Test**: `POST /api/cases` -> `POST /api/cases/:id/review` -> `POST /api/cases/:id/actions` verifying DB state end-to-end.

### Security & Compliance Considerations
- **Synthetic Data Guardrails**: Clear banner and validation noting non-production synthetic usage; zero external transmission when running in Mock mode.
- **Prompt Injection Defense**: Case free-text fields (`riskNotes`, `employerName`) are passed inside structured data blocks with strict system instructions and validated solely through Zod output schemas—agents have zero tool-calling ability to mutate DB state directly.
- **PII Hygiene**: Log redaction helpers mask sensitive fields (`documentNumber`, `taxId`) in application stdout logs while keeping encrypted/access-controlled DB audit records.
- **Immutability & RBAC (Production Path)**: Append-only audit tables, operator SSO/RBAC (`Reviewer` vs `Supervisor` for overrides), and dual-control ("four-eyes") approval for high-value overrides.

---

## 10. Phased Implementation & Commit Roadmap

Executing in vertical slices ensures a working, demonstrable system at every milestone and produces a clean git history:

1. **Phase 1 — Foundation & Shared Contracts** (`chore: init monorepo, tsconfigs, and shared zod schemas`)
   - Initialize git repo, `.gitignore`, `.env.example`, npm workspaces, and `packages/shared` schemas.
2. **Phase 2 — Database & Synthetic Seed** (`feat(db): add prisma schema and synthetic onboarding cases seed`)
   - Define relational models, run initial migration, and write deterministic seed script for `SYNTH-001`..`SYNTH-006`.
3. **Phase 3 — Agents, Reasoning Providers & Orchestrator** (`feat(agents): implement specialised agents, supervisor state machine, and autonomy gate`)
   - Build `AgentDefinition`, 4 specialised agents, `MockProvider` (with fault injection) + optional `LLMProvider`, `Supervisor`, and `AutonomyGate`.
4. **Phase 4 — Backend API & Automated Tests** (`feat(api): add rest endpoints and vitest test suite`)
   - Wire Fastify/Express routes, error handling, and run unit + integration test suite.
5. **Phase 5 — Frontend Workbench UI** (`feat(ui): build case reviewer workbench, trace timeline, and approval controls`)
   - Implement Case Queue, Case Creator/JSON Upload, Live Execution Trace, Findings Cards, Recommendation vs. Action Panel, and Audit Log.
6. **Phase 6 — Hardening & Documentation** (`docs: add architecture README, setup guide, and productionisation notes`)
   - Write comprehensive `README.md` covering architecture, agent responsibilities, orchestration approach, assumptions, limitations, security, productionisation, progressive autonomy, and AI tool disclosure.
