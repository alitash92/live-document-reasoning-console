import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { collectRun, headlineMetrics } from '../apps/api/src/pipeline/graph.js';

describe('end-to-end pipeline (mock engines, zero keys)', () => {
  it('streams exactly 7 phase events in order', async () => {
    const { events } = await collectRun({ phaseDelayMs: 0 });
    const phaseEvents = events.filter((e) => e.type === 'phase');
    assert.equal(phaseEvents.length, 7);
    const names = phaseEvents.map((e) => (e.type === 'phase' ? e.record.phase : ''));
    assert.deepEqual(names, [
      'Ingest & Normalize',
      'OCR',
      'Classify',
      'Extract',
      'Self-Critique / Judge',
      'Repair',
      'Route / Escalate',
    ]);
  });

  it('computes the canonical headline metrics from the fixture', async () => {
    const { state } = await collectRun({ phaseDelayMs: 0 });
    const m = headlineMetrics(state);
    assert.equal(m.totalDurationMs / 1000, 9.6);
    assert.equal(m.totalTokens, 14210);
    assert.ok(Math.abs(m.totalCostUsd - 0.03793) < 1e-6, `cost ${m.totalCostUsd}`);
    assert.equal(m.finalConfidence, 0.96);
    assert.equal(m.fieldCount, 8);
  });

  it('repairs exactly the two judge-flagged fields with real confidence deltas', async () => {
    const { state } = await collectRun({ phaseDelayMs: 0 });
    const repaired = state.fields.filter((f) => f.phaseRepairedIn === 'Repair');
    assert.deepEqual(repaired.map((f) => f.field).sort(), [
      'coinsurance_pct',
      'physician_signature',
    ]);

    const coins = repaired.find((f) => f.field === 'coinsurance_pct')!;
    assert.equal(coins.confidenceBefore, 0.71);
    assert.equal(coins.confidence, 0.91); // clears the 0.90 gate
    assert.equal(coins.humanReviewRequired, false);

    const sig = repaired.find((f) => f.field === 'physician_signature')!;
    assert.equal(sig.confidenceBefore, 0.68);
    assert.equal(sig.confidence, 0.82); // raised but still escalated
    assert.equal(sig.humanReviewRequired, true);
  });

  it('auto-routes the document but escalates the sub-gate signature field', async () => {
    const { state } = await collectRun({ phaseDelayMs: 0 });
    assert.equal(state.routing?.decision, 'auto-route');
    assert.equal(state.routing?.queue, 'Authorizations');
    assert.deepEqual(state.routing?.humanFlaggedFields, ['physician_signature']);
  });
});
