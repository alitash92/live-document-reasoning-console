import type { FieldCandidate } from '../types.js';

/** Engines disagreeing on value, or by more than this confidence delta, get flagged. */
export const DISAGREEMENT_TOLERANCE = 0.15;

export interface MergeOutcome {
  /** One merged candidate per field name (higher-confidence wins). */
  fields: FieldCandidate[];
  /** Field names where the engines disagreed — forwarded to Extract for arbitration. */
  disagreements: string[];
}

/**
 * Field-level dual-engine OCR merge.
 *
 * For every field name present in either engine's output:
 *  - both engines agree on value  → keep the higher-confidence candidate
 *  - engines disagree on value    → keep the higher-confidence candidate AND
 *    record a disagreement (Extract arbitrates with both candidates present)
 *  - only one engine saw the field → keep it as-is
 *
 * This is the only honest framing of "dual-engine OCR" in a key-free demo: the
 * merge logic is real and unit-tested; the engine outputs behind it are mocks
 * replaying committed fixture candidates.
 */
export function mergeFields(a: FieldCandidate[], b: FieldCandidate[]): MergeOutcome {
  const byName = new Map<string, FieldCandidate[]>();
  for (const candidate of [...a, ...b]) {
    const list = byName.get(candidate.field) ?? [];
    list.push(candidate);
    byName.set(candidate.field, list);
  }

  const fields: FieldCandidate[] = [];
  const disagreements: string[] = [];

  for (const [field, candidates] of byName) {
    const winner = [...candidates].sort((x, y) => y.confidence - x.confidence)[0];
    const valueDisagreement =
      candidates.length > 1 && new Set(candidates.map((c) => c.value)).size > 1;
    const confidenceGap =
      candidates.length > 1 &&
      Math.max(...candidates.map((c) => c.confidence)) -
        Math.min(...candidates.map((c) => c.confidence)) >
        DISAGREEMENT_TOLERANCE;

    if (valueDisagreement || confidenceGap) disagreements.push(field);
    fields.push({ ...winner });
  }

  return { fields, disagreements };
}
