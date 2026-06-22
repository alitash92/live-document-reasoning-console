# ReasonTrace — Architecture

> System design for the ReasonTrace live document reasoning console. This document
> reflects the **actual code** in this repository. ReasonTrace is a multi-screen
> console (Inbox → Detail trace → Review Queue → Overview) over a deterministic
> replay of a committed reference corpus: the pipeline sequencer, SSE streaming, OCR
> merge, judge/repair control flow, routing gate, and cost meter are real,
> executing code; the OCR engines and the vision LLM provider sit behind interfaces
> with mock defaults and import-guarded real implementations. No API keys, no GPU,
> no network are required to run it. The corpus is 7 committed fixture runs
> (`fixtures/reason-trace-run.json` + `fixtures/corpus/*.json`); each row in the inbox
> replays its own run through the same pipeline.

---

## 1. Component diagram

```
┌────────────────────────────────────────────────────────────────────────────┐
│  BROWSER — React + Vite console (apps/web)                                    │
│                                                                              │
│   App.tsx (shell) ─┬─ Sidebar   (Inbox · Review Queue · Overview)            │
│                    ├─ DocTable  (inbox/review rows → drill-in)               │
│                    ├─ KpiStrip  (corpus KPIs, runtime-derived)              │
│                    └─ DetailView (one document's trace console):            │
│                         ├─ TracePanel    (phase waterfall, N/7 progress)    │
│                         ├─ FieldsPanel   (fields · confidence · source bbox)│
│                         ├─ RepairPanel   (flagged · before→after · gate)    │
│                         ├─ RoutingBanner (auto-route / escalate · flags)    │
│                         └─ CostFooter    (running cost · per-phase)         │
│                       ▲                                                       │
│   api.ts: fetchDocuments()/fetchKpis()/fetchReview() = GET /api/documents…   │
│           streamRun(docId) = EventSource(/api/run/:id/stream)                 │
│           fetchRun(docId)  = GET /api/run/:id   (frozen snapshot)             │
└───────────────────────┬──────────────────────────────────────────────────────┘
                        │  Server-Sent Events (one event per phase)
                        │  Vite dev proxy /api → :4820 (buffering disabled)
┌───────────────────────┴──────────────────────────────────────────────────────┐
│  API — Express server (apps/api/src/server.ts)                               │
│                                                                              │
│   GET /api/health           → { ok, mode:'mock', threshold, port }           │
│   GET /api/documents        → corpusSummaries()  (the inbox list)            │
│   GET /api/kpis             → corpusKpis()  (runtime-derived overview)        │
│   GET /api/review           → escalated subset of the corpus                 │
│   GET /api/run/:id          → collectRun({fixture}) → { state, metrics }      │
│   GET /api/run/:id/stream   → runPipeline(deps, send) → SSE  (live trace)     │
│   static  apps/web/dist     → serves the built console                       │
│                                  │                                            │
│                                  ▼                                            │
│   pipeline/graph.ts — runPipeline(): ordered walk over one RunState          │
│     Ingest → OCR → Classify → Extract → Judge → Repair → Route               │
│         │            │           │  │       │       │       │                 │
│         │            ▼           ▼  ▼       ▼       ▼       ▼                  │
│         │    ocr/merge.ts     llm.classify/extract/judge/repair   router.ts   │
│         │   (real merge algo)        (LLMClient seam)        (gate, pure)     │
│         │            │                     │                       │          │
│         │   ┌────────┴────────┐    ┌───────┴────────┐    cost/token-meter.ts  │
│         │   ▼                 ▼    ▼                ▼     (price × tokens)     │
│         │  OCRProvider seam        LLMClient seam                             │
│         │   ├ MockPaddleEngine     ├ MockLLMClient  (DEFAULT — replays fixture)│
│         │   ├ MockTextractEngine   └ AnthropicClient (import-guarded stub)    │
│         │   ├ PaddleEngine  (guarded: PADDLE_OCR_URL)                         │
│         │   └ TextractEngine(guarded: AWS_* creds)                            │
│         ▼                                                                     │
│   fixtures.ts → fixtures/reason-trace-run.json + fixtures/corpus/*.json       │
│                 (the committed corpus · single source of truth)              │
│   corpus.ts  → summarize() / corpusKpis()  (inbox + KPIs, runtime-derived)   │
└────────────────────────────────────────────────────────────────────────────┘
                        │
                        ▼
   scripts/demo.mjs — loads the same fixture, derives every headline metric,
                      asserts vs canonical targets, exits non-zero on drift
```

---

## 2. The 7-phase pipeline as typed reducers over run-state

The pipeline is a single ordered walk (`runPipeline` in `pipeline/graph.ts`) over one
mutable `RunState` object. Each phase reads the state, calls its
(mock-by-default) dependency, mutates the relevant slice, and **appends exactly one
`PhaseRecord`** via a `commit()` helper that also accrues cost and emits a stream
event. Conceptually each phase is a reducer `RunState → RunState` plus a side-effect
emit.

`RunState` (the single object every phase reads/writes — `types.ts`):

```
runId, document, documentType, capturedAt
phases:  PhaseRecord[]      // appended one-per-phase
fields:  ExtractedField[]   // populated by Extract, revised by Repair
flagged: string[]           // judge-flagged field names
routing?: RoutingDecision
costUsd: number             // accrued as phases commit
startedAt / finishedAt
```

| # | Phase | Reads | Calls | Writes / effect |
|---|---|---|---|---|
| 1 | **Ingest & Normalize** | fixture meta | — (internal) | commit record (no model, cost 0) |
| 2 | **OCR** | — | `paddle.extract()` ∥ `textract.extract()` → `mergeFields()` | commit record; notes embed the **computed** merge result (resolved vs disagreed fields) |
| 3 | **Classify** | merged fields | `llm.classify()` | commit record (doc type + confidence) |
| 4 | **Extract** | merged fields, disagreements | `llm.extract()` | `state.fields = …`; emit `fields`; commit |
| 5 | **Self-Critique / Judge** | `state.fields` | `llm.judge()` | `state.flagged = …`; emit `flagged`; commit |
| 6 | **Repair** | `state.fields`, `state.flagged` | `llm.repair(cropTargets)` | mutate each flagged field (`confidenceBefore`, new `confidence`/`value`, `phaseRepairedIn='Repair'`, `humanReviewRequired = conf < 0.9`); emit updated `fields`; commit. **Skipped** (status `skipped`, 0 ms) when nothing is flagged |
| 7 | **Route / Escalate** | final confidence, `state.fields` | `route()` (pure) | `state.routing = …`; commit; emit `routing` |

Two things are worth calling out as **real computation, not replay**:

- **Phase 2 / OCR** runs the genuine `mergeFields` algorithm over per-engine
  candidates. The disagreement on `coinsurance_pct` (`12.5` vs `72.5`) and
  `physician_signature` (`J. Morales` vs `I. Morosov`) is *re-derived at runtime* by
  the merge logic, then written into the phase notes — the flag is computed, not
  asserted.
- **Phase 6 / Repair** mutates the live field set and sets the human-review flag from
  the post-repair confidence, so the before→after deltas the UI renders are produced
  by the control flow, not read from a string.

The recorded **timing / token / cost** values for each phase come from the committed
fixture (a real reference run); the merge, judge-flagging, repair-delta computation,
cost accumulation, and routing gate are computed at runtime.

---

## 3. SSE streaming design

The live trace is a single HTTP `GET /api/run/stream` held open as
`text/event-stream`. The server sets `Cache-Control: no-cache, no-transform` and
`X-Accel-Buffering: no` so phase events are not buffered by any proxy, and the Vite
dev proxy is configured the same way. `runPipeline` is handed a `send()` closure that
writes each `TraceEvent` as a named SSE frame (`event: <type>\n data: <json>\n\n`);
a per-phase `PHASE_DELAY_MS` (default 850 ms, overridable via `?delay=`) paces the
trace so it renders live.

**Event sequence** (`TraceEvent` union, `types.ts`):

```
run-start  { runId, document, documentType, totalPhases:7 }
  phase    { index, record:PhaseRecord, runningCostUsd }   ── Ingest
  phase    …                                                ── OCR
  phase    …                                                ── Classify
  fields   { fields:ExtractedField[] }                      ── (emitted before Extract's phase event)
  phase    …                                                ── Extract
  flagged  { flagged:string[] }                             ── judge's verdict
  phase    …                                                ── Judge
  fields   { fields:ExtractedField[] }                      ── repaired field set
  phase    …                                                ── Repair
  phase    …                                                ── Route
  routing  { routing:RoutingDecision }
run-end    { state:RunState }
```

On the client (`api.ts`), `streamRun()` opens an `EventSource`, registers a handler
per event type, closes on `run-end`, and surfaces errors via `onError`. `App.tsx`
applies events into a `RunView` with a reducer-style `switch`: `phase` appends and
updates the running cost; `fields`/`flagged`/`routing` replace their slice; `run-end`
flips `running` off.

**Snapshot fallback.** `GET /api/run` calls `collectRun({ phaseDelayMs: 0 })` and
returns the full `state` plus derived `headlineMetrics` in one response. The console
uses this for the frozen `?screenshot=1` frame and when `prefers-reduced-motion` is
set, so the UI is fully functional without animation.

---

## 4. Provider seams (OCR + LLM)

Both external dependency families are reached **only** through an interface, so the
pipeline never imports a concrete backend. The default is always a mock; the real
implementation is import-guarded and throws a clear setup message rather than calling
out — this is what makes the repo run key-free and offline.

### OCRProvider (`ocr/ocr-provider.interface.ts`)

```
interface OCRProvider { readonly name: string; extract(): Promise<FieldCandidate[]> }
```

| Implementation | Role | Guard |
|---|---|---|
| `MockPaddleEngine` / `MockTextractEngine` | **DEFAULT** — build per-engine candidates from the fixture; emit the two contested fields with their recorded pre-repair reads so the merge genuinely re-derives the disagreement | none (key-free) |
| `PaddleEngine` | GPU layout analysis (production path) | requires `PADDLE_OCR_URL`; `extract()` is an intentional stub |
| `TextractEngine` | Compliance-grade table/forms extraction | requires `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY`; `extract()` is an intentional stub |

### LLMClient (`llm/llm-client.interface.ts`)

```
interface LLMClient {
  classify(mergedFields)            : Promise<ClassifyResult>
  extract(mergedFields, disagreements): Promise<ExtractResult>
  judge(fields)                     : Promise<JudgeResult>
  repair(flagged[{field,bbox}])     : Promise<RepairResult>   // one re-prompt per field
}
```

| Implementation | Role | Guard |
|---|---|---|
| `MockLLMClient` | **DEFAULT** — replays recorded responses; token counts come from the fixture phase records so cost stays consistent; parses doc-type/confidence and pre-repair reads back out of fixture notes rather than hardcoding | none (key-free) |
| `AnthropicClient` | Real provider client (a frontier vision LLM for Classify/Extract/Judge/Repair/Route) | requires a provider API key + `MOCK_MODE=false`; methods are intentional stubs in this demo |

`mockDeps()` wires the three mocks together and is what the server default, the
`collectRun` snapshot, and the tests all use. Swapping in a real engine is a
constructor substitution behind the same interface — `runPipeline` is unchanged.

> Provider neutrality: the architecture treats the vision LLM as a swappable backend
> behind `LLMClient`. The repo names a specific provider only in the import-guarded
> real client; the pipeline itself depends on the interface, not the vendor.

---

## 5. Data flow (one run)

```
fixtures/reason-trace-run.json
        │  loadFixture()  (cached, single source of truth)
        ▼
runPipeline() builds RunState ── emits run-start
        │
   OCR  ├─ MockPaddle.extract() ─┐
        │  MockTextract.extract()┘→ mergeFields() ──► merged fields + disagreements (computed)
        │
 Extract├─ llm.extract() ──► state.fields (pre-repair confidences)  ─emit fields─►
        │
  Judge ├─ llm.judge() ──► state.flagged (conf < 0.90)              ─emit flagged─►
        │
 Repair ├─ llm.repair(cropTargets) ──► mutate flagged fields:
        │     confidenceBefore, confidence, value, phaseRepairedIn,
        │     humanReviewRequired = conf < 0.90                     ─emit fields─►
        │
  Route ├─ route(finalConfidence=0.96, fields, queue) ──► RoutingDecision
        │     0.96 ≥ 0.90 → auto-route 'Authorizations'
        │     physician_signature (0.82 < gate) → human-review flag ─emit routing─►
        ▼
   emit run-end { state }   ;   headlineMetrics(state) for the snapshot/footer
```

Every headline number (duration, tokens, cost, final confidence, field/repair counts)
is derived from `state` by `headlineMetrics`, and the same numbers are independently
re-derived and asserted by `scripts/demo.mjs`.

---

## 6. Tech stack

| Layer | Technology | Notes |
|---|---|---|
| Language | TypeScript 5.7 (ESM, `node>=20`) | shared domain types across API and web |
| API server | Express 4.21 | health, snapshot, SSE stream, static serving |
| Streaming | Server-Sent Events | one named event per phase; buffering disabled |
| Schema boundary | Zod 3.24 | schema-enforced extraction at the API boundary (dependency present; real validation lives on the real-client path) |
| Frontend | React 18 + Vite 5 | streaming console; reducer-style event application |
| OCR (mocked) | PaddleOCR-GPU, AWS Textract behind `OCRProvider` | real `mergeFields` over mock candidates |
| LLM (mocked) | frontier vision LLM behind `LLMClient` | `MockLLMClient` default; import-guarded real client |
| Cost meter | custom (`cost/token-meter.ts`) | USD-per-MTok price table × token counts |
| Tests | `node:test` + `tsx` | 10 tests: router gate, OCR merge, e2e pipeline |
| Demo / CI proof | plain Node script (`scripts/demo.mjs`) | zero external deps; asserts metrics vs canonical targets |

---

## 7. Key design decisions & trade-offs

- **Mock-first behind named interfaces (not stubbed-out code paths).** Every external
  backend is a real interface with a mock default and an import-guarded real
  implementation that throws a setup message. *Trade-off:* the demo cannot call live
  models, but it runs anywhere with zero keys and the production seam stays visible
  and honest in the type system.

- **Compute what can be computed; replay only the recorded measurements.** The merge
  flag, judge flagging, repair deltas, routing decision, and cost are computed at
  runtime; only per-phase timing/token/cost (which require real infra) are replayed
  from the fixture. *Trade-off:* timings reflect a GPU reference run rather than the
  CPU replay, which each phase's `notes` field discloses explicitly.

- **Fixture as the single source of truth.** `fixtures.ts` is the only place run data
  enters the system; nothing about a headline number lives in the UI or in code.
  *Trade-off:* one fixed document, but every metric is provably derived, and
  `scripts/demo.mjs` fails CI on any drift.

- **A deliberately tiny, pure routing gate.** `route()` is the only function allowed
  to act on confidences; everything upstream exists to produce honest scores.
  Auto-routing still attaches sub-gate fields as named human-review flags rather than
  collapsing them into a generic "low confidence." *Trade-off:* a single global
  threshold (0.90) rather than per-field-type policies — simple and unit-testable.

- **Targeted repair, not full re-pass.** Repair issues one re-prompt per flagged field
  against its source crop. *Trade-off:* repair quality depends on correct crop
  localization, but cost stays bounded (the Repair phase is the cheapest LLM phase in
  the run) and the loop is auditable field-by-field.

- **SSE over WebSockets.** The trace is a one-directional, short-lived stream of
  discrete phase events; SSE needs no extra protocol and degrades to a one-shot
  snapshot for reduced-motion/screenshot frames. *Trade-off:* no client→server
  channel mid-run, which this read-only console does not need.

- **In-memory run state.** No persistence layer ships; a Postgres/Redis swap is noted
  as a direction. *Trade-off:* nothing survives a restart, acceptable for a
  single-run demo.
