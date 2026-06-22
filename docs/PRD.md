# ReasonTrace — Product Requirements Document

> **Document status:** BMAD-style PRD for a portfolio demo. ReasonTrace is the
> anonymized, fixture-driven rebuild of a production document-reasoning engagement.
> All document content, field values, and processing metrics in this repo are
> **synthetic fixtures** committed to source control. The app runs fully offline —
> no API keys, no GPU, no cloud services. This PRD describes what the code in this
> repository **actually does**; where a capability is mocked or guarded, it says so.

---

## 1. Goals & Background

### Goals

- **G1 — Make AI document reasoning auditable in real time.** Surface every phase
  of a document-processing pipeline as it runs, rather than returning an opaque
  JSON blob at the end.
- **G2 — Prove honesty about confidence.** Every extracted field carries its
  confidence, source bounding box, producing engine, and repair state, so a
  reviewer can see *why* a value was trusted and *what was done* when it wasn't.
- **G3 — Demonstrate a deterministic routing gate.** A document either auto-routes
  cleanly or escalates with the specific weak fields attached — never a generic
  "low confidence" label.
- **G4 — Run with zero setup.** The whole experience — pipeline, streaming console,
  metrics, tests — executes from a committed fixture with no keys and no GPU, while
  the seams for real OCR/LLM backends remain visible in the type system.

### Background

Enterprise document workflows are full of "confident AI": systems that extract
fields and route them downstream without surfacing how certain they were or what
they did when the OCR smudged a critical field. The failure mode is **silent
corruption** — a coinsurance percentage transposed by a print defect, a signature
block that reads as two plausible names — both routed without a flag.

ReasonTrace inverts that. It is a **glass-box** reasoning console: a 7-phase
pipeline whose every decision, OCR disagreement, judge flag, and repair delta is
streamed to the operator live and is reconstructable from a committed record. The
demo domain is **healthcare Prior Authorization** (a synthetic `Prior_Authorization_PA-2024-0147.pdf`),
chosen because it is a high-stakes mixed-format document where extraction errors
carry real downstream cost.

### What this is, precisely (no overclaiming)

ReasonTrace is a **deterministic replay** of one recorded reference run
(`fixtures/reason-trace-run.json`). The following are **real, executing code** in
this repo:

- the 7-phase pipeline sequencer and run-state accumulation (`pipeline/graph.ts`);
- the SSE streaming layer that emits one event per phase (`server.ts`, `api.ts`);
- the dual-engine field-level **OCR merge** algorithm (`ocr/merge.ts`);
- the **judge → flag → targeted repair** control flow (`pipeline/graph.ts`, `llm/mock-llm.client.ts`);
- the **confidence routing gate** (`pipeline/router.ts`);
- the **token cost meter** that prices each phase from token counts (`cost/token-meter.ts`);
- the React + Vite streaming console UI (`apps/web`).

The following are **mocked or import-guarded** behind named interfaces:

- **OCR engines** (PaddleOCR-GPU, AWS Textract) — `MockPaddleEngine` / `MockTextractEngine`
  replay fixture candidates; the real `PaddleEngine` / `TextractEngine` are
  import-guarded stubs that throw a clear setup message when constructed without
  their endpoint/credentials.
- **Vision LLM provider** (a frontier vision LLM, used for Classify / Extract /
  Judge / Repair / Route) — `MockLLMClient` replays fixture responses; the real
  client (`anthropic.client.ts`) is an import-guarded stub requiring a provider API
  key and `MOCK_MODE=false`.

There is **no live document upload** and **no evaluation harness** in this repo. The
demo processes the one committed fixture document; "Replay trace" re-streams the
same recorded run.

---

## 2. Problem Statement

Reviewers of automated document pipelines cannot trust what they cannot see. Three
gaps cause silent failure:

1. **Black-box extraction.** A field value arrives with no provenance — no source
   location, no producing engine, no record of whether it was corrected.
2. **Hidden disagreement.** When two OCR engines read a field differently, the
   conflict is usually resolved silently; the operator never learns a field was
   contested.
3. **Generic escalation.** "Low confidence" routing escalates whole documents with
   no indication of *which* fields are weak, so human reviewers re-check everything.

ReasonTrace addresses all three by making the pipeline's reasoning a first-class,
streamed, per-field artifact.

---

## 3. Target Users

| User | Need | How ReasonTrace serves it |
|---|---|---|
| **Operations reviewer** (clears/escalates documents) | Know which fields are trustworthy and which need eyes | Per-field confidence, repair deltas, and an explicit human-review sub-queue flag |
| **AI/ML engineer** (owns the pipeline) | Inspect per-phase latency, tokens, and cost; verify routing logic | Live phase trace, cost footer, unit-tested gate and merge |
| **Engagement reviewer / hiring manager** (this demo's audience) | Confirm the system does what it claims without standing up infra | Key-free deterministic replay with assertions that fail CI on drift |

---

## 4. Functional Requirements

- **FR1 — Seven-phase pipeline.** The system shall process a document through
  exactly seven ordered phases: `Ingest & Normalize → OCR → Classify → Extract →
  Self-Critique / Judge → Repair → Route / Escalate`.
- **FR2 — Per-phase streaming.** The system shall emit one event as each phase
  completes (over Server-Sent Events), so the console fills in live rather than
  after the full run. A configurable per-phase delay paces the trace for display.
- **FR3 — Dual-engine OCR merge.** The system shall merge two OCR engines'
  field candidates field-by-field: keep the higher-confidence candidate, and flag a
  field as a disagreement when the engines return different values **or** differ in
  confidence by more than the tolerance (0.15). Disagreements are forwarded to
  Extract for arbitration.
- **FR4 — Glass-box field records.** Each extracted field shall carry: value,
  confidence, source bounding box (page + pixel rect), producing engine, and repair
  state (`phaseRepairedIn`, `confidenceBefore`, `repairNote`, `humanReviewRequired`).
- **FR5 — Self-critique judge.** After Extract, a Judge pass shall score fields and
  flag those below the auto-route threshold, each with a reason.
- **FR6 — Targeted repair loop.** For each flagged field, the system shall issue one
  targeted re-prompt against that field's source crop — not a full document re-pass —
  and record the post-repair confidence and a before→after delta. If no fields are
  flagged, Repair is recorded as `skipped`.
- **FR7 — Deterministic routing gate.** The system shall auto-route when the
  document's final confidence is `≥ 0.90`, attaching any individual sub-gate fields
  as human-review flags; otherwise it shall escalate to a Human Review queue. The
  gate is pure and unit-tested.
- **FR8 — Live cost metering.** The system shall accrue per-phase cost from token
  counts and a committed price table, and expose both the running total and a final
  per-phase breakdown.
- **FR9 — Frozen snapshot.** The system shall expose a non-streaming snapshot of the
  full run (the whole state + derived metrics in one response) for a frozen
  "screenshot" frame and as a stream fallback.
- **FR10 — Deterministic replay.** Re-running the pipeline shall reproduce identical
  phase records, fields, deltas, routing, and totals from the committed fixture.

---

## 5. Non-Functional Requirements

- **NFR1 — Zero-dependency to run.** `node scripts/demo.mjs` computes all headline
  metrics from the fixture using only the Node standard library; the server adds only
  Express + Zod at runtime.
- **NFR2 — Key-free and offline.** Default execution requires no API keys, no GPU,
  and no network. All external backends sit behind interfaces with mock defaults.
- **NFR3 — Provider-swappable.** OCR and LLM backends are reached only through the
  `OCRProvider` and `LLMClient` interfaces, so substituting a real engine is a
  constructor argument, not a refactor.
- **NFR4 — Type safety end to end.** Shared domain types (`apps/api/src/types.ts`)
  are mirrored client-side; the project typechecks with `tsc --noEmit`.
- **NFR5 — Tested invariants.** The routing gate, OCR merge, and end-to-end repair/
  routing behavior are covered by the `node:test` suites (10 tests).
- **NFR6 — Honest metrics.** No headline number is hardcoded in the UI; every metric
  is derived at runtime from the fixture. The demo script asserts computed values
  against canonical targets and exits non-zero on any mismatch.
- **NFR7 — Streaming responsiveness.** SSE responses disable proxy/accel buffering so
  phase events reach the browser the instant they are emitted.
- **NFR8 — Reduced-motion / accessibility.** The console honors
  `prefers-reduced-motion` by rendering the frozen snapshot instead of the animated
  stream.

---

## 6. Epics & User Stories

### Epic A — Streaming reasoning trace

**A1 — Live phase trace**
> As an operations reviewer, I want to watch each pipeline phase complete in real
> time so I can follow the reasoning as it happens.

*Acceptance criteria:*
- Exactly 7 phase events are emitted, in the canonical order. *(covered by the e2e test)*
- Each phase event carries the phase record (engine, model, duration, tokens, cost,
  status, notes) and the running cost so far.
- The console header shows `streaming · N/7` while running and `trace complete` after.

**A2 — Replay**
> As a reviewer, I want to replay the trace from phase 1 so I can re-examine the run.

*Acceptance criteria:*
- A "Replay trace" control re-streams the same committed run; it is disabled while a
  run is in progress and is labeled "fixture run · deterministic replay" (no claim of
  a new document).

### Epic B — Dual-engine OCR with field-level merge

**B1 — Merge on agreement**
> As an engineer, I want agreeing OCR reads merged to the higher-confidence candidate
> so clean fields pass through without noise.

*Acceptance criteria:*
- On full agreement, the higher-confidence candidate is kept and no disagreement is
  recorded. *(covered by the merge test)*

**B2 — Flag disagreement**
> As a reviewer, I want contested fields flagged and forwarded to arbitration so
> conflicts aren't resolved silently.

*Acceptance criteria:*
- A value mismatch flags the field (e.g. `coinsurance_pct` read `12.5` vs `72.5`).
- A confidence gap wider than the 0.15 tolerance flags the field even when values match.
- Flagged fields are named in the OCR phase notes and forwarded to Extract.
*(both covered by the merge test)*

### Epic C — Glass-box extraction & self-critique repair

**C1 — Provenance per field**
> As a reviewer, I want each field's source crop and producing engine so I can verify
> it against the document.

*Acceptance criteria:*
- Every field renders its source bounding box (`p{page} · x,y · w×h`) and engine label.

**C2 — Judge flags weak fields**
> As an engineer, I want a separate critique pass to flag low-confidence fields with
> reasons.

*Acceptance criteria:*
- Fields below the 0.90 gate are flagged with a human-readable reason; a `flagged`
  event streams the field names to the console.

**C3 — Targeted repair with confidence delta**
> As a reviewer, I want to see each flagged field re-prompted against its source crop,
> with a before→after confidence delta.

*Acceptance criteria:*
- Exactly the judge-flagged fields are repaired. *(covered by the e2e test)*
- `coinsurance_pct` repairs 0.71 → 0.91 and is marked **cleared** (no human review).
- `physician_signature` repairs 0.68 → 0.82 and is marked **escalated · human review**
  (raised but still below gate).
- Repair issues one re-prompt per flagged field, not a full re-pass; the panel states this.
- If nothing is flagged, Repair is recorded as `skipped`.

### Epic D — Confidence-gated routing

**D1 — Auto-route with sub-gate flags**
> As an operations reviewer, I want a document that clears the gate to auto-route while
> still surfacing any weak field.

*Acceptance criteria:*
- Final confidence 0.96 → `auto-route` to the `Authorizations` queue.
- `physician_signature` (0.82, below gate) is attached as a human-review flag and named
  in the routing reason. *(covered by router + e2e tests)*

**D2 — Escalate below gate**
> As a reviewer, I want a document below the gate escalated to human review.

*Acceptance criteria:*
- Final confidence `< 0.90` → `escalate` to `Human Review`, with the sub-gate fields
  listed in the reason. *(covered by the router test)*

### Epic E — Cost & honesty

**E1 — Live cost footer**
> As an engineer, I want the running per-document cost and a per-phase breakdown.

*Acceptance criteria:*
- Each LLM phase records `tokensIn`, `tokensOut`, `costUsd`; non-LLM phases (Ingest,
  OCR) cost 0. The footer shows the live running total.

**E2 — Metrics derived, not asserted**
> As a reviewer, I want proof the headline numbers come from data, not markup.

*Acceptance criteria:*
- `scripts/demo.mjs` computes duration, tokens, cost, and final confidence from the
  fixture and asserts them against canonical targets, exiting non-zero on mismatch.

---

## 7. Success Metrics

These are the metrics the fixture **actually computes** at runtime (derived in
`pipeline/graph.ts → headlineMetrics`, asserted in `scripts/demo.mjs` and the e2e test):

| Metric | Value | How it is produced |
|---|---|---|
| Reasoning phases | **7**, in fixed order | Length of `PHASE_ORDER`; asserted by the e2e test |
| End-to-end duration | **9.6 s** | `Σ phases[i].durationMs / 1000` (reference-run timings; demo replays on CPU/mock) |
| Total tokens | **14,210** | `Σ (tokensIn + tokensOut)` across phases |
| Total cost | **$0.03793** (`≈ $0.038`) | `Σ phases[i].costUsd`, each priced from tokens × committed price table |
| Final confidence | **0.96** | `fixture.document.finalConfidence` — the Judge's post-repair document score (not an average) |
| Fields extracted | **8** | `fixture.document.extractedFields.length` |
| Fields repaired | **2** (`coinsurance_pct`, `physician_signature`) | Fields with `phaseRepairedIn !== null` |
| Repair deltas | `coinsurance_pct` **0.71 → 0.91 (+0.20)**; `physician_signature` **0.68 → 0.82 (+0.14)** | `confidenceBefore → confidence` per repaired field |
| Auto-route gate | **0.90** | `AUTO_ROUTE_THRESHOLD`; final 0.96 ≥ gate → auto-route to `Authorizations` |
| Human-review flags | **1** (`physician_signature`, 0.82 < gate) | Fields below gate attached to the routing decision |

**Process metric:** the demo's 4 assertions and the 10-test suite pass headless, so
"it works" is verified in CI, not merely claimed.

> Note: the 9.6 s duration reflects a GPU reference run (the OCR phase records a
> ~2.1 s PaddleOCR + Textract pass). The demo itself replays fixture outputs on
> CPU/mock; each phase's `notes` field documents this distinction.

---

## 8. Out of Scope

- **Live document upload / ingestion of arbitrary PDFs.** The demo processes one
  committed fixture document only.
- **Live OCR or live LLM calls.** Real `PaddleEngine`, `TextractEngine`, and the
  provider LLM client are import-guarded stubs; they throw a setup message rather
  than calling out.
- **An evaluation harness / benchmark dataset.** There is a deterministic-replay
  assertion script, not a multi-document eval suite or accuracy benchmark.
- **Persistence.** Runs are in-memory; a Postgres/Redis swap is documented as a
  direction, not implemented.
- **Authentication, multi-tenancy, audit storage, PHI handling at rest.** Ingest
  notes mention PHI log-masking conceptually; no real PHI handling is implemented.
- **Model training or prompt tuning tooling.** Prompts/judge logic shape is described
  in fixture notes; no live prompt execution ships in this repo.
