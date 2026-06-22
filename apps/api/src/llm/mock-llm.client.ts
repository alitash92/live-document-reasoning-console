import type { ExtractedField, FieldCandidate, FixtureRun, SourceBbox } from '../types.js';
import type {
  ClassifyResult,
  ExtractResult,
  JudgeResult,
  LLMClient,
  RepairResult,
} from './llm-client.interface.js';
import { loadFixture } from '../fixtures.js';
import { AUTO_ROUTE_THRESHOLD } from '../pipeline/router.js';

/** Rough but consistent token estimate: ~4 chars per token. */
export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

/** Pre-repair confidence parsed from a field's recorded repair note ("from X to Y"). */
function preRepairConfidence(f: ExtractedField | undefined): number | null {
  const m = f?.repairNote?.match(/from (\d?\.\d+) to \d?\.\d+/);
  return m ? Number(m[1]) : null;
}

/**
 * The value the Extract phase first saw for a repaired field. We derive it from
 * the recorded repair note's "PaddleOCR" read where the note records one, else
 * fall back to the post-repair value (a clean numeric repair keeps the value).
 */
function preRepairValue(f: ExtractedField): string {
  const note = f.repairNote ?? '';
  const paddle = note.match(/'([^']+)'\s*\(PaddleOCR\)/);
  if (paddle) return paddle[1];
  const best = note.match(/[Bb]est (?:read|partial read)?\s*'([^']+)'/);
  if (best) return best[1];
  return f.value;
}

/**
 * MockLLMClient — deterministic replay of a committed fixture run.
 *
 * Each method returns the recorded result for that phase of the given fixture
 * (defaults to the canonical run). Token counts come straight from the fixture
 * phase records so per-phase cost stays consistent with the committed run; the
 * headline cost is the sum of these.
 */
export class MockLLMClient implements LLMClient {
  private readonly fixture: FixtureRun;

  constructor(fixture: FixtureRun = loadFixture()) {
    this.fixture = fixture;
  }

  private phase(name: string) {
    const p = this.fixture.phases.find((x) => x.phase === name);
    if (!p) throw new Error(`MockLLMClient: no fixture phase "${name}"`);
    return p;
  }

  async classify(_mergedFields: FieldCandidate[]): Promise<ClassifyResult> {
    const p = this.phase('Classify');
    // The fixture records the structured Classify schema in its notes; we parse
    // the doc type and confidence back out rather than hardcoding them.
    const match = p.notes.match(/confidence (\d?\.\d+)/);
    return {
      model: p.model ?? 'claude-3-haiku-20240307',
      tokensIn: p.tokensIn,
      tokensOut: p.tokensOut,
      docType: this.fixture._meta.documentType,
      confidence: match ? Number(match[1]) : 0.94,
      alternates: [{ docType: 'Referral', confidence: 0.04 }],
    };
  }

  async extract(
    _mergedFields: FieldCandidate[],
    _disagreements: string[],
  ): Promise<ExtractResult> {
    const p = this.phase('Extract');
    // Extract returns every field at its pre-repair confidence. For the fields
    // the run later repaired, that means the lower (flagged) score and the read
    // Extract first saw.
    const fields: ExtractedField[] = this.fixture.document.extractedFields.map((f) => {
      const repaired = f.phaseRepairedIn !== null;
      const pre = repaired ? preRepairConfidence(f) : null;
      return {
        field: f.field,
        value: repaired ? preRepairValue(f) : f.value,
        confidence: pre ?? f.confidence,
        sourceBbox: f.sourceBbox,
        engine: repaired ? 'claude-3-5-sonnet-20241022 (Extract phase)' : f.engine,
        phaseRepairedIn: null,
      };
    });
    return {
      model: p.model ?? 'claude-3-5-sonnet-20241022',
      tokensIn: p.tokensIn,
      tokensOut: p.tokensOut,
      fields,
    };
  }

  async judge(fields: ExtractedField[]): Promise<JudgeResult> {
    const p = this.phase('Self-Critique / Judge');
    const flagged = fields
      .filter((f) => f.confidence < AUTO_ROUTE_THRESHOLD)
      .map((f) => ({
        field: f.field,
        confidence: f.confidence,
        reason: `below auto-route threshold (${f.confidence.toFixed(2)} < ${AUTO_ROUTE_THRESHOLD.toFixed(2)})`,
      }));
    const overallMatch = p.notes.match(/confidence scored at (\d?\.\d+)/);
    return {
      model: p.model ?? 'claude-3-5-sonnet-20241022',
      tokensIn: p.tokensIn,
      tokensOut: p.tokensOut,
      overall: overallMatch ? Number(overallMatch[1]) : 0.91,
      flagged,
    };
  }

  async repair(flagged: { field: string; bbox: SourceBbox }[]): Promise<RepairResult> {
    const p = this.phase('Repair');
    const fixes = flagged.map(({ field }) => {
      const f = this.fixture.document.extractedFields.find((x) => x.field === field)!;
      return {
        field,
        value: f.value,
        confidence: f.confidence, // post-repair confidence from the fixture
        note: f.repairNote ?? 'repaired via source-crop re-prompt',
      };
    });
    return {
      model: p.model ?? 'claude-3-5-sonnet-20241022',
      tokensIn: p.tokensIn,
      tokensOut: p.tokensOut,
      fixes,
    };
  }
}
