# ReasonTrace — Live Document Reasoning Console

**Document inbox · 7-phase AI pipeline · glass-box explainability · live streaming trace · confidence-gated routing**

> Demo project — an anonymized rebuild of a production engagement. All document content,
> field values, and processing metrics are synthetic fixtures committed to this repo.
> Runs fully offline: no API keys, no GPU, no cloud services required.

![ReasonTrace console — streaming 7-phase trace, extracted fields with confidence scores, repair loop, routing decision](./screenshots/console.png)

## The app

ReasonTrace is a multi-screen console, not a single dashboard. Its shell mirrors a real
document-intelligence product:

- **Inbox** — a list of every document in the corpus (name, type, final confidence, status,
  cost, captured-time). Each row drills into that document's trace.
- **Detail (trace console)** — clicking a row streams *that* document's 7-phase reasoning
  trace live over SSE: the phase waterfall, the self-critique → repair loop, the glass-box
  extracted-fields table, the routing decision, and the running-cost footer. A back action
  returns to the inbox.
- **Review Queue** — the escalated subset (final confidence below the 0.90 gate), each with
  the specific weak fields that travel with it.
- **Overview** — corpus KPIs (document count, auto-route %, average confidence, total cost),
  all computed at runtime from the fixtures — nothing hardcoded.

The corpus ships **7 synthetic healthcare documents** (Prior Authorization, Referral, Lab
Report, Discharge Summary, Insurance Claim, Patient Intake, plus a second amended Prior
Authorization). Confidence varies by document: five auto-route and two escalate to human
review. Patients and identifiers are fictional — no real PHI. Each document has its own
committed trace fixture under `fixtures/corpus/`.

## Outcome

**A Prior Authorization processed end-to-end in 9.6 s across 7 reasoning phases — 8 fields
extracted, 2 repaired by the self-critique loop, final confidence 0.96, routed automatically to
the Authorizations queue — total cost $0.038 per document.** Every number in that sentence is
computed at runtime from a committed fixture; see
[How these numbers are produced](#how-these-numbers-are-produced).

## Challenge

Enterprise document workflows are full of "confident AI" — systems that extract fields and
route them without surfacing how certain they are or what they did when the OCR smudged a
critical field. The result is silent corruption: a retainage percentage transposed by a print
defect, a signature block that reads as two plausible names, both routed without a flag. The
goal here was the opposite: a pipeline where every extraction decision is auditable mid-run,
flagged fields are re-prompted against the source image crop (not just re-classified), and
the confidence gate either routes cleanly or surfaces exactly which fields need a human eye.

The specific constraints:

- **Live, per-phase streaming** — the console updates as each phase completes, not after the
  full run, so reviewers see the reasoning in real time.
- **Glass-box extraction** — every field carries its source bounding box, the engine that
  produced it, and whether it was repaired.
- **Self-critique loop** — a separate Judge call cross-examines the extractor's output;
  low-confidence fields trigger targeted Repair re-prompts against the original image crop,
  not a full re-run.
- **Deterministic routing gate** — `conf >= 0.90` auto-routes; anything below escalates with
  the specific flagged fields attached, not a generic "low confidence" label.

## Approach

- **7-phase typed pipeline** — `Ingest & Normalize → OCR → Classify → Extract →
  Self-Critique/Judge → Repair → Route/Escalate`. Each phase is a pure function over a shared
  run-state object; a phase record (model, durationMs, tokensIn/Out, costUsd, status, notes)
  is appended after every step. This is what streams to the console.
- **Dual-engine OCR with field-level merge** — PaddleOCR (GPU) and AWS Textract run
  concurrently; their outputs are merged field-by-field. Full agreement → high confidence.
  Disagreement → forwarded to Extract for LLM arbitration with both candidates present.
- **Schema-enforced extraction** — the Extract call uses Claude Sonnet 3.5 with a Zod schema
  boundary: the response is parsed against the expected field types and ranges at the API
  boundary, not post-hoc.
- **Judge → targeted Repair** — after extraction, a second Sonnet call reviews all fields,
  scores them individually, and emits a list of flagged fields with reasons. The Repair phase
  re-prompts each flagged field with its source image crop as context — one targeted call per
  field, not a full document re-pass.
- **Cost as a first-class run signal** — every LLM phase records tokensIn, tokensOut, and
  costUsd. The footer shows the live running cost; the summary prints the per-phase breakdown.
- **Mock-first, no apology** — the demo runs against committed fixtures; every external
  engine (PaddleOCR, Textract, Anthropic API) sits behind a named interface with a mock
  default and an import-guarded real implementation that throws a clear setup message.

## Context

ReasonTrace is a document reasoning console for teams that process high-stakes mixed-format
documents — change orders, contracts, insurance claims — where extraction errors have
downstream cost consequences. The console makes the AI's reasoning process visible and
auditable in real time: not a black box that returns a JSON blob, but a trace of every
decision, disagreement, and repair. This repo is the anonymized, fixture-driven demo of that
system.

![Repair loop detail — two flagged fields, source image crops, re-prompt, confidence delta, human escalation flag](./screenshots/repair-detail.png)

The screenshot above shows the imperfection that proves the gate works: `physician_signature`
is repaired from 0.68 to 0.82 confidence — raised by the repair loop, but still below the 0.90
auto-route threshold. It is escalated to the human-review sub-queue with the field, both
candidate reads, and the source crop attached. `coinsurance_pct` (0.71 → 0.91) clears the gate
after repair.

## My Role

**Lead AI Engineer** — pipeline architecture, extraction and judge/repair prompt design,
streaming console UI, confidence routing, cost metering.

## Architecture

```
                     Prior_Authorization_PA-2024-0147.pdf
                                    │
                    ┌───────────────▼───────────────┐
                    │       Ingest & Normalize       │  format detect · PHI mask
                    └───────────────┬───────────────┘
                                    │
                    ┌───────────────▼───────────────┐
                    │      OCR (Dual-engine)         │  PaddleOCR-GPU · AWS Textract
                    │      field-level merge         │  concurrent → agreement/flag
                    └───────────────┬───────────────┘
                                    │
                    ┌───────────────▼───────────────┐
                    │  Classify (Claude Haiku)       │  doc type · conf 0.94
                    └───────────────┬───────────────┘
                                    │
                    ┌───────────────▼───────────────┐
                    │  Extract (Claude Sonnet 3.5)   │  8 fields · Zod schema · bboxes
                    └───────────────┬───────────────┘
                                    │
                    ┌───────────────▼───────────────┐
                    │  Self-Critique / Judge         │  per-field scoring · 2 flagged
                    │  (Claude Sonnet 3.5)           │
                    └───────────────┬───────────────┘
                                    │
                    ┌───────────────▼───────────────┐
                    │  Repair (Claude Sonnet 3.5)    │  2/2 re-prompted · source crop
                    └───────────────┬───────────────┘
                                    │
                    ┌───────────────▼───────────────┐
                    │  Route / Escalate (Haiku)      │  conf ≥ 0.90 → Authorizations queue
                    │                                │  1 field → human-review sub-queue
                    └────────────────────────────────┘
```

### What runs locally vs what is mocked

| Layer | Runs for real | Mocked / guarded |
|---|---|---|
| Pipeline phase sequencer + state accumulation | Yes | — |
| Confidence routing gate (>= 0.90 threshold) | Yes — pure, unit-tested | — |
| Field-level OCR merge algorithm | Yes — real merge logic | OCR outputs come from fixture |
| Judge/Repair logic, flagging, escalation | Yes | LLM responses come from fixture |
| Cost metering (tokensIn/Out × price table) | Yes — computed from fixture records | Real price table committed |
| Source bounding box tracking | Yes | Bbox coords in fixture |
| Streaming phase event emitter | Yes | — |
| PaddleOCR-GPU | — | `MockPaddleEngine` returns fixture layout; real: `install paddlepaddle-gpu + CUDA` |
| AWS Textract | — | `MockTextractEngine` returns fixture; real: `set AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY` |
| Anthropic API (Classify/Extract/Judge/Repair/Route) | — | `MockLLMClient` replays fixture; real: `set ANTHROPIC_API_KEY` |
| Persistence | In-memory run store (default) | Postgres/Redis swap documented |

### How these numbers are produced

`fixtures/reason-trace-run.json` is the canonical committed run; `fixtures/corpus/` holds the
sibling documents. Each is 7 phase objects, with `durationMs`, `tokensIn`, `tokensOut`,
`costUsd`, and `status`. The corpus loader (`apps/api/src/fixtures.ts`) reads them all; the
inbox/Overview KPIs (`apps/api/src/corpus.ts`) are summed from those records at runtime — the
auto-route %, average confidence, and total cost are derived, never literals in the UI.
`scripts/demo.mjs` loads the canonical fixture and computes every headline metric at runtime:

- **9.6 s end-to-end** = `Σ phases[i].durationMs` / 1000
- **14,210 tokens** = `Σ (phases[i].tokensIn + phases[i].tokensOut)`
- **$0.038 cost** = `Σ phases[i].costUsd`
- **0.96 final confidence** = `fixture.document.finalConfidence` (judge score post-repair,
  not an average — it is produced by the Judge phase over the full repaired field set)

The script runs 4 assertions comparing computed values to the canonical targets and exits
non-zero on any mismatch. CI runs it headless — "it works" is proven, not asserted.

OCR timings reflect a GPU reference run (RTX A5000, CUDA 12, PaddleOCR 2.1 s total). The
demo replays fixture outputs on CPU/mock; the phase `notes` field documents this distinction
per phase.

## Quickstart

```bash
git clone https://github.com/ali-t/live-document-reasoning-console
node scripts/demo.mjs        # computes all headline metrics from the fixture, prints assertions
```

To run with a full local server and the streaming console UI:

```bash
npm install
npm run serve                # builds and serves at http://localhost:4820
```

Open **http://localhost:4820** — the **Inbox** lists every document; click a row to stream
its 7-phase trace, or use the left rail for the **Review Queue** and **Overview**. Append
`?screenshot=1` to freeze animations; deep-link a view with `?view=inbox|review|overview` or a
trace with `?doc=<runId>`. `npm test` runs the routing-gate, field-merge, repair-loop, and
corpus suites (no network, no keys).

```
make demo      # same as node scripts/demo.mjs, via Make
make test      # same as npm test
make screenshot  # starts server, freezes at ?screenshot=1, captures
```

## Skills & deliverables

AI Engineering · Document Intelligence · Claude API · PaddleOCR · AWS Textract · LangGraph ·
Node.js · TypeScript · Zod · Streaming SSE · Confidence routing · Prompt/judge/repair design ·
Token cost optimization · Glass-box AI explainability

---

**License:** MIT © Ali T. — demo project with synthetic data; no client code or data included.
