import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_ROUTE_THRESHOLD, route } from '../apps/api/src/pipeline/router.js';
import type { ExtractedField } from '../apps/api/src/types.js';

const bbox = { page: 1, x: 0, y: 0, w: 10, h: 10 };
const field = (name: string, confidence: number): ExtractedField => ({
  field: name,
  value: 'v',
  confidence,
  sourceBbox: bbox,
  engine: 'mock',
  phaseRepairedIn: null,
});

describe('confidence routing gate', () => {
  it('auto-routes at exactly the threshold', () => {
    const d = route(AUTO_ROUTE_THRESHOLD, [field('a', 0.95)], 'Authorizations');
    assert.equal(d.decision, 'auto-route');
    assert.equal(d.queue, 'Authorizations');
    assert.equal(d.humanFlaggedFields.length, 0);
  });

  it('escalates just below the threshold', () => {
    const d = route(0.89, [field('a', 0.89)], 'Authorizations');
    assert.equal(d.decision, 'escalate');
    assert.match(d.reason, /0\.89 < 0\.90/);
  });

  it('auto-routes the document but attaches sub-gate fields to human review', () => {
    // The canonical case: final 0.96 clears the gate, but physician_signature
    // at 0.82 is still below it — the doc routes, the weak field travels with it.
    const d = route(
      0.96,
      [field('coinsurance_pct', 0.91), field('physician_signature', 0.82)],
      'Authorizations',
    );
    assert.equal(d.decision, 'auto-route');
    assert.deepEqual(d.humanFlaggedFields, ['physician_signature']);
    assert.match(d.reason, /human-review sub-queue/);
  });
});
