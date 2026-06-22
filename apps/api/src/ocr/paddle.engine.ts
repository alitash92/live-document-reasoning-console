import type { FieldCandidate } from '../types.js';
import type { OCRProvider } from './ocr-provider.interface.js';

/**
 * PaddleEngine — GPU layout analysis (PaddleOCR) as used in the production
 * deployment. Import-guarded stub; the demo replays committed fixture
 * candidates through MockPaddleEngine instead, so no CUDA install is required.
 */
export class PaddleEngine implements OCRProvider {
  readonly name = 'PaddleOCR-GPU';

  constructor(private readonly endpoint = process.env.PADDLE_OCR_URL) {
    if (!this.endpoint) {
      throw new Error(
        'PaddleEngine requires PADDLE_OCR_URL pointing at a PaddleOCR service ' +
          '(GPU deployment). The demo runs MockPaddleEngine by default — no CUDA needed.',
      );
    }
  }

  async extract(): Promise<FieldCandidate[]> {
    throw new Error(
      'PaddleEngine.extract: live GPU OCR calls are intentionally not wired in this ' +
        'demo repo. See README — "What runs locally vs what is mocked".',
    );
  }
}
