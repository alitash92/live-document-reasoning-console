import type { ExtractedField, RoutingDecision } from '../types.js';

/** The confidence gate: at or above this, a field routes with zero human touch. */
export const AUTO_ROUTE_THRESHOLD = 0.9;

/**
 * The routing gate — deliberately small, pure, and unit-tested.
 *
 * Everything upstream exists to produce honest per-field confidences and one
 * document-level score; this function is the only thing allowed to act on them.
 *
 * A document auto-routes when its final confidence clears the gate. Any
 * individual field still below the gate is attached to the decision as a
 * human-review flag — the document routes, but the specific weak fields travel
 * with it, rather than a generic "low confidence" label.
 */
export function route(
  finalConfidence: number,
  fields: ExtractedField[],
  queue: string,
): RoutingDecision {
  const belowGate = fields.filter((f) => f.confidence < AUTO_ROUTE_THRESHOLD);
  const humanFlaggedFields = belowGate.map((f) => f.field);

  if (finalConfidence >= AUTO_ROUTE_THRESHOLD) {
    return {
      decision: 'auto-route',
      queue,
      finalConfidence,
      humanFlaggedFields,
      reason:
        `confidence ${finalConfidence.toFixed(2)} ≥ ${AUTO_ROUTE_THRESHOLD.toFixed(2)} → auto-route to ${queue}` +
        (humanFlaggedFields.length
          ? ` · ${humanFlaggedFields.length} field(s) below gate → human-review sub-queue (${humanFlaggedFields.join(', ')})`
          : ''),
    };
  }

  return {
    decision: 'escalate',
    queue: 'Human Review',
    finalConfidence,
    humanFlaggedFields,
    reason:
      `confidence ${finalConfidence.toFixed(2)} < ${AUTO_ROUTE_THRESHOLD.toFixed(2)} → escalate` +
      (humanFlaggedFields.length ? ` · flagged: ${humanFlaggedFields.join(', ')}` : ''),
  };
}
