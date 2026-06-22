/**
 * Token cost meter — per-phase, per-model accounting.
 *
 * Prices are USD per million tokens. The per-document cost is computed from the
 * tokens each (mocked) model call reports — never hardcoded into the console.
 */

export interface ModelPrice {
  inPerMTok: number;
  outPerMTok: number;
}

/** Published list prices for the models recorded in the fixture run. */
const PRICES: Record<string, ModelPrice> = {
  'claude-3-haiku': { inPerMTok: 0.25, outPerMTok: 1.25 },
  'claude-3-5-sonnet': { inPerMTok: 3.0, outPerMTok: 15.0 },
};

export function priceFor(model: string): ModelPrice | null {
  const key = Object.keys(PRICES).find((k) => model.startsWith(k));
  return key ? PRICES[key] : null;
}

/**
 * Cost of one model call. Non-LLM phases (Ingest, OCR) have no model and
 * therefore no token cost — they return 0.
 */
export function costUsd(model: string | null, tokensIn: number, tokensOut: number): number {
  if (!model) return 0;
  const p = priceFor(model);
  if (!p) return 0;
  return (tokensIn * p.inPerMTok + tokensOut * p.outPerMTok) / 1_000_000;
}

export function formatUsd(value: number): string {
  return `$${value.toFixed(4)}`;
}
