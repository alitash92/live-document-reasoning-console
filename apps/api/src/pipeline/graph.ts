import type { FixtureRun, PhaseName, PhaseRecord, RunState, TraceEvent } from '../types.js';
import type { OCRProvider } from '../ocr/ocr-provider.interface.js';
import type { LLMClient } from '../llm/llm-client.interface.js';
import { mergeFields } from '../ocr/merge.js';
import { route } from './router.js';
import { loadFixture } from '../fixtures.js';

export interface PipelineDeps {
  paddle: OCRProvider;
  textract: OCRProvider;
  llm: LLMClient;
}

/** Callback the graph calls after each phase so the server can stream it. */
export type Emit = (event: TraceEvent) => void | Promise<void>;

export interface RunOptions {
  /** Sleep between phases (ms) so the console renders the trace live. 0 in tests. */
  phaseDelayMs?: number;
  /** Which committed fixture run to replay. Defaults to the canonical run. */
  fixture?: FixtureRun;
}

const PHASE_PROGRESSION: PhaseName[] = [
  'Ingest & Normalize',
  'OCR',
  'Classify',
  'Extract',
  'Self-Critique / Judge',
  'Repair',
  'Route / Escalate',
];

const sleep = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

/**
 * The 7-phase reasoning pipeline:
 *
 *   Ingest & Normalize → OCR → Classify → Extract → Self-Critique/Judge
 *     → Repair → Route/Escalate
 *
 * Implemented as an ordered walk over a single RunState object. Each phase is a
 * pure-ish reducer that reads state, calls its (mock-by-default) dependency, and
 * appends one PhaseRecord. After each phase the graph emits a TraceEvent — that
 * is exactly what the server forwards over SSE so the console updates live.
 *
 * The recorded per-phase timing/token/cost numbers come from the committed
 * fixture (a real reference run); the merge, judge-flagging, repair-delta, cost
 * accumulation, and routing-gate logic are computed here at runtime.
 */
export async function runPipeline(
  deps: PipelineDeps,
  emit: Emit,
  opts: RunOptions = {},
): Promise<RunState> {
  const fixture = opts.fixture ?? loadFixture();
  const recorded = new Map(fixture.phases.map((p) => [p.phase, p]));

  const state: RunState = {
    runId: fixture._meta.runId,
    document: fixture._meta.document,
    documentType: fixture._meta.documentType,
    capturedAt: fixture._meta.capturedAt,
    phases: [],
    fields: [],
    flagged: [],
    costUsd: 0,
    startedAt: new Date().toISOString(),
  };

  await emit({
    type: 'run-start',
    runId: state.runId,
    document: state.document,
    documentType: state.documentType,
    totalPhases: PHASE_PROGRESSION.length,
  });

  /** Append a phase record, accrue cost, and stream it. */
  const commit = async (phase: PhaseName, patch: Partial<PhaseRecord>) => {
    const base = recorded.get(phase)!;
    const record: PhaseRecord = {
      phase,
      engine: base.engine,
      model: base.model,
      durationMs: base.durationMs,
      tokensIn: base.tokensIn,
      tokensOut: base.tokensOut,
      costUsd: base.costUsd,
      status: base.status,
      notes: base.notes,
      ...patch,
    };
    state.phases.push(record);
    state.costUsd += record.costUsd;
    await sleep(opts.phaseDelayMs ?? 0);
    await emit({
      type: 'phase',
      index: state.phases.length - 1,
      record,
      runningCostUsd: Number(state.costUsd.toFixed(6)),
    });
  };

  // ── 1. Ingest & Normalize ──────────────────────────────────────────────
  await commit('Ingest & Normalize', {});

  // ── 2. OCR (dual-engine, real field-level merge) ───────────────────────
  const [paddleFields, textractFields] = await Promise.all([
    deps.paddle.extract(),
    deps.textract.extract(),
  ]);
  const merged = mergeFields(paddleFields, textractFields);
  await commit('OCR', {
    notes:
      `Dual-engine pass: ${deps.paddle.name} + ${deps.textract.name}; field-level merge ` +
      `resolved ${merged.fields.length - merged.disagreements.length}/${merged.fields.length} ` +
      `fields to high agreement; ${merged.disagreements.length} field(s) flagged for low OCR ` +
      `agreement (${merged.disagreements.join(', ')}) — forwarded to Extract. ` +
      recorded.get('OCR')!.notes,
  });

  // ── 3. Classify ─────────────────────────────────────────────────────────
  const cls = await deps.llm.classify(merged.fields);
  await commit('Classify', {});
  void cls;

  // ── 4. Extract (schema-enforced; produces the field set) ────────────────
  const ex = await deps.llm.extract(merged.fields, merged.disagreements);
  state.fields = ex.fields;
  await emit({ type: 'fields', fields: state.fields });
  await commit('Extract', {});

  // ── 5. Self-Critique / Judge ─────────────────────────────────────────────
  const verdict = await deps.llm.judge(state.fields);
  state.flagged = verdict.flagged.map((f) => f.field);
  await emit({ type: 'flagged', flagged: state.flagged });
  await commit('Self-Critique / Judge', {});

  // ── 6. Repair (targeted re-prompt per flagged field) ─────────────────────
  if (state.flagged.length > 0) {
    const cropTargets = state.fields
      .filter((f) => state.flagged.includes(f.field))
      .map((f) => ({ field: f.field, bbox: f.sourceBbox }));
    const repaired = await deps.llm.repair(cropTargets);

    for (const fix of repaired.fixes) {
      const field = state.fields.find((f) => f.field === fix.field);
      if (!field) continue;
      field.confidenceBefore = field.confidence;
      field.confidence = fix.confidence;
      field.value = fix.value;
      field.phaseRepairedIn = 'Repair';
      field.engine = 'claude-3-5-sonnet-20241022 (Repair phase — source crop re-prompt)';
      field.repairNote = fix.note;
      field.humanReviewRequired = fix.confidence < 0.9;
    }
    await emit({ type: 'fields', fields: state.fields });
    await commit('Repair', {});
  } else {
    await commit('Repair', { status: 'skipped', durationMs: 0, notes: 'No flagged fields — Repair skipped.' });
  }

  // ── 7. Route / Escalate (deterministic confidence gate) ──────────────────
  const finalConfidence = fixture.document.finalConfidence;
  const decision = route(finalConfidence, state.fields, fixture.document.routingQueue);
  state.routing = decision;
  await commit('Route / Escalate', {});
  await emit({ type: 'routing', routing: decision });

  state.finishedAt = new Date().toISOString();
  await emit({ type: 'run-end', state });
  return state;
}

/**
 * A fully-mocked dependency set (what the demo, server default, and tests use).
 * Pass a fixture to replay a specific document from the corpus; defaults to the
 * canonical run.
 */
export async function mockDeps(fixture?: FixtureRun): Promise<PipelineDeps> {
  const [{ MockPaddleEngine, MockTextractEngine }, { MockLLMClient }] = await Promise.all([
    import('../ocr/mock-ocr.engine.js'),
    import('../llm/mock-llm.client.js'),
  ]);
  const fx = fixture ?? loadFixture();
  return {
    paddle: new MockPaddleEngine(fx),
    textract: new MockTextractEngine(fx),
    llm: new MockLLMClient(fx),
  };
}

/** Convenience: run the full pipeline collecting every event (no streaming). */
export async function collectRun(opts: RunOptions = {}): Promise<{
  state: RunState;
  events: TraceEvent[];
}> {
  const deps = await mockDeps(opts.fixture);
  const events: TraceEvent[] = [];
  const state = await runPipeline(deps, (e) => void events.push(e), opts);
  return { state, events };
}

export interface HeadlineMetrics {
  totalDurationMs: number;
  totalTokensIn: number;
  totalTokensOut: number;
  totalTokens: number;
  totalCostUsd: number;
  finalConfidence: number;
  fieldCount: number;
  repairedFields: string[];
  humanFlaggedFields: string[];
}

/** Derived headline metrics — the same numbers the demo asserts and the UI shows. */
export function headlineMetrics(state: RunState): HeadlineMetrics {
  const totalDurationMs = state.phases.reduce((s, p) => s + p.durationMs, 0);
  const totalTokensIn = state.phases.reduce((s, p) => s + p.tokensIn, 0);
  const totalTokensOut = state.phases.reduce((s, p) => s + p.tokensOut, 0);
  const repaired = state.fields.filter((f) => f.phaseRepairedIn !== null);
  return {
    totalDurationMs,
    totalTokensIn,
    totalTokensOut,
    totalTokens: totalTokensIn + totalTokensOut,
    totalCostUsd: state.costUsd,
    finalConfidence: state.routing?.finalConfidence ?? 0,
    fieldCount: state.fields.length,
    repairedFields: repaired.map((f) => f.field),
    humanFlaggedFields: state.routing?.humanFlaggedFields ?? [],
  };
}
