import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadCorpus, loadFixtureById } from '../apps/api/src/fixtures.js';
import { collectRun } from '../apps/api/src/pipeline/graph.js';
import { corpusKpis, corpusSummaries } from '../apps/api/src/corpus.js';

describe('fixture corpus', () => {
  it('loads the canonical run plus the synthetic siblings (7 documents)', () => {
    const corpus = loadCorpus();
    assert.equal(corpus.length, 7);
    // Canonical Prior Authorization is registered first.
    assert.equal(corpus[0]._meta.runId, 'rtr-fixture-001');
    // Every doc has a unique id.
    const ids = new Set(corpus.map((r) => r._meta.runId));
    assert.equal(ids.size, 7);
  });

  it('runs every corpus document end-to-end through the real pipeline', async () => {
    for (const fx of loadCorpus()) {
      const { events, state } = await collectRun({ phaseDelayMs: 0, fixture: fx });
      const phaseEvents = events.filter((e) => e.type === 'phase');
      assert.equal(phaseEvents.length, 7, `${fx._meta.runId}: 7 phases`);
      // The routing decision the pipeline computes matches the fixture's record.
      assert.equal(state.routing?.decision, fx.document.routingDecision, fx._meta.runId);
    }
  });

  it('computes corpus KPIs at runtime (no hardcoded headline numbers)', () => {
    const k = corpusKpis();
    const sums = corpusSummaries();
    assert.equal(k.totalDocs, 7);
    // auto-route % is derived, not asserted as a literal in the UI.
    const auto = sums.filter((s) => s.decision === 'auto-route').length;
    assert.equal(k.autoRoutedPct, Math.round((auto / 7) * 100));
    assert.equal(k.escalatedCount, 7 - auto);
    // Total cost is the sum of every doc's per-phase cost.
    const expectedCost = sums.reduce((a, s) => a + s.costUsd, 0);
    assert.ok(Math.abs(k.totalCostUsd - Number(expectedCost.toFixed(6))) < 1e-6);
    // The corpus has at least one auto-routed and one escalated doc.
    assert.ok(auto >= 1 && k.escalatedCount >= 1);
  });

  it('escalates exactly the documents whose final confidence is below the gate', () => {
    for (const s of corpusSummaries()) {
      const expectEscalate = s.finalConfidence < 0.9;
      assert.equal(s.decision === 'escalate', expectEscalate, s.id);
    }
    // The review queue is the escalated subset.
    const review = corpusSummaries().filter((d) => d.decision === 'escalate');
    assert.ok(review.length >= 1);
    for (const d of review) assert.ok(d.flaggedFields.length >= 1, `${d.id} has flags`);
  });

  it('looks documents up by id and returns undefined for unknown ids', () => {
    assert.ok(loadFixtureById('rtr-fixture-001'));
    assert.equal(loadFixtureById('does-not-exist'), undefined);
  });
});
