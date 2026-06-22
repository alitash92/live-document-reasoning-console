import type { FieldCandidate } from '../types.js';

/**
 * OCRProvider — the seam between the pipeline and any OCR backend.
 *
 * Implementations:
 *  - MockPaddleEngine / MockTextractEngine (DEFAULT) — replay committed layout
 *    candidates derived from the fixture; deterministic, key-free.
 *  - PaddleEngine  — GPU layout analysis (needs PADDLE_OCR_URL).
 *  - TextractEngine — AWS Textract compliance-grade tables (needs AWS creds).
 *
 * The pipeline only ever talks to this interface, so swapping a real engine in
 * is a constructor argument, not a refactor.
 */
export interface OCRProvider {
  readonly name: string;
  extract(): Promise<FieldCandidate[]>;
}
