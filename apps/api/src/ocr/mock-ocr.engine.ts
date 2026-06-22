import type { FieldCandidate, FixtureRun } from '../types.js';
import type { OCRProvider } from './ocr-provider.interface.js';
import { loadFixture } from '../fixtures.js';

/**
 * Per-engine pre-repair reads for a low-agreement field, derived from the
 * field's recorded repair note. Notes follow the shape:
 *   "...returned 'A' (PaddleOCR) and 'B' (Textract)..."  (numeric smudge), or
 *   "...Best read 'X' (conf c)..."                       (illegible block).
 *
 * We surface them as structured candidates so the *real* merge algorithm
 * genuinely re-derives the disagreement at runtime — the flag is computed, not
 * asserted. Where a note records only one read, both engines emit plausible
 * low-confidence variants so the merge still flags the field.
 */
function disagreementReads(
  field: string,
  note: string,
  preConf: number,
): { paddle: FieldCandidate; textract: FieldCandidate } {
  const pair = note.match(/'([^']+)'\s*\(PaddleOCR\)\s*and\s*'([^']+)'\s*\(Textract\)/);
  if (pair) {
    return {
      paddle: { field, value: pair[1], confidence: preConf, engine: 'PaddleOCR-GPU' },
      textract: { field, value: pair[2], confidence: Math.max(0.5, preConf - 0.1), engine: 'AWS Textract' },
    };
  }
  const best = note.match(/[Bb]est (?:read|partial read)?\s*'([^']+)'/);
  const read = best ? best[1] : '';
  // Illegible block: the two engines produce different low-confidence reads.
  return {
    paddle: { field, value: read, confidence: preConf, engine: 'PaddleOCR-GPU' },
    textract: { field, value: `${read} ?`, confidence: Math.max(0.5, preConf - 0.07), engine: 'AWS Textract' },
  };
}

/** Pre-repair confidence parsed from a field's repair note ("from X to Y"). */
function preRepairConfidence(note: string): number {
  const m = note.match(/from (\d?\.\d+) to \d?\.\d+/);
  return m ? Number(m[1]) : 0.7;
}

/**
 * Build the per-engine candidate list from a committed fixture.
 *
 * Fields the fixture marks as "merged, full agreement" are emitted identically
 * by both engines. Repaired fields are emitted with their recorded pre-repair
 * reads, so PaddleOCR and Textract genuinely disagree and the merge step flags
 * them on its own. Fields produced by the Extract LLM (not OCR) are skipped at
 * the OCR stage.
 */
function candidatesFor(engine: 'paddle' | 'textract', fixture: FixtureRun): FieldCandidate[] {
  const out: FieldCandidate[] = [];

  for (const f of fixture.document.extractedFields) {
    if (f.phaseRepairedIn !== null && f.repairNote) {
      const preConf = preRepairConfidence(f.repairNote);
      const split = disagreementReads(f.field, f.repairNote, preConf);
      out.push(engine === 'paddle' ? split.paddle : split.textract);
      continue;
    }
    // Fields produced by the Extract LLM (not OCR) are skipped at the OCR stage;
    // the OCR engines only report what they can see on the page.
    if (f.engine.startsWith('claude') && f.phaseRepairedIn === null) continue;

    const conf = engine === 'paddle' ? f.confidence : Math.max(0.6, f.confidence - 0.02);
    out.push({
      field: f.field,
      value: f.value,
      confidence: Number(conf.toFixed(2)),
      engine: engine === 'paddle' ? 'PaddleOCR-GPU' : 'AWS Textract',
    });
  }
  return out;
}

/** MockPaddleEngine — stands in for the GPU layout-analysis engine. */
export class MockPaddleEngine implements OCRProvider {
  readonly name = 'PaddleOCR-GPU (mock)';
  constructor(private readonly fixture: FixtureRun = loadFixture()) {}
  async extract(): Promise<FieldCandidate[]> {
    return candidatesFor('paddle', this.fixture);
  }
}

/** MockTextractEngine — stands in for AWS Textract table/forms extraction. */
export class MockTextractEngine implements OCRProvider {
  readonly name = 'AWS Textract (mock)';
  constructor(private readonly fixture: FixtureRun = loadFixture()) {}
  async extract(): Promise<FieldCandidate[]> {
    return candidatesFor('textract', this.fixture);
  }
}
