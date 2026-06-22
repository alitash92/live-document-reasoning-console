import type { FieldCandidate } from '../types.js';
import type { OCRProvider } from './ocr-provider.interface.js';

/**
 * TextractEngine — AWS Textract compliance-grade table/forms extraction.
 * Import-guarded stub; the demo replays committed fixture candidates through
 * MockTextractEngine instead, so no AWS account is required to run it.
 */
export class TextractEngine implements OCRProvider {
  readonly name = 'AWS Textract';

  constructor(
    private readonly accessKeyId = process.env.AWS_ACCESS_KEY_ID,
    private readonly secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY,
  ) {
    if (!this.accessKeyId || !this.secretAccessKey) {
      throw new Error(
        'TextractEngine requires AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY. ' +
          'The demo runs MockTextractEngine by default — no AWS account needed.',
      );
    }
  }

  async extract(): Promise<FieldCandidate[]> {
    throw new Error(
      'TextractEngine.extract: live Textract calls are intentionally not wired in this ' +
        'demo repo. See README — "What runs locally vs what is mocked".',
    );
  }
}
