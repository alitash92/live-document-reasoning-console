import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DISAGREEMENT_TOLERANCE, mergeFields } from '../apps/api/src/ocr/merge.js';
import type { FieldCandidate } from '../apps/api/src/types.js';

const c = (field: string, value: string, confidence: number, engine = 'e'): FieldCandidate => ({
  field,
  value,
  confidence,
  engine,
});

describe('dual-engine OCR field merge', () => {
  it('keeps the higher-confidence candidate on full agreement, no flag', () => {
    const out = mergeFields(
      [c('pa_number', 'PA-1', 0.99, 'paddle')],
      [c('pa_number', 'PA-1', 0.97, 'textract')],
    );
    assert.equal(out.fields.length, 1);
    assert.equal(out.fields[0].value, 'PA-1');
    assert.equal(out.fields[0].confidence, 0.99);
    assert.equal(out.disagreements.length, 0);
  });

  it('flags a value disagreement and forwards it (the coinsurance smudge case)', () => {
    const out = mergeFields(
      [c('coinsurance_pct', '12.5', 0.71, 'paddle')],
      [c('coinsurance_pct', '72.5', 0.58, 'textract')],
    );
    assert.deepEqual(out.disagreements, ['coinsurance_pct']);
    // higher-confidence read wins the merge slot
    assert.equal(out.fields[0].value, '12.5');
  });

  it('flags a confidence gap wider than the tolerance even when values match', () => {
    const gap = DISAGREEMENT_TOLERANCE + 0.05;
    const out = mergeFields([c('f', 'x', 0.95)], [c('f', 'x', 0.95 - gap)]);
    assert.deepEqual(out.disagreements, ['f']);
  });
});
