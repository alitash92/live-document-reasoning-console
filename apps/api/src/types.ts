/** Shared domain types for the ReasonTrace reasoning pipeline. */

/** The seven reasoning phases, in execution order. */
export type PhaseName =
  | 'Ingest & Normalize'
  | 'OCR'
  | 'Classify'
  | 'Extract'
  | 'Self-Critique / Judge'
  | 'Repair'
  | 'Route / Escalate';

export const PHASE_ORDER: PhaseName[] = [
  'Ingest & Normalize',
  'OCR',
  'Classify',
  'Extract',
  'Self-Critique / Judge',
  'Repair',
  'Route / Escalate',
];

/** A pixel-space bounding box on a source page. */
export interface SourceBbox {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One field as reported by a single OCR engine (pre-merge). */
export interface FieldCandidate {
  field: string;
  value: string;
  confidence: number;
  engine: string;
}

/**
 * A field record after the full pipeline — what the console renders.
 * Carries provenance (engine), confidence, source bbox, and repair state.
 */
export interface ExtractedField {
  field: string;
  value: string;
  confidence: number;
  sourceBbox: SourceBbox;
  engine: string;
  /** Which phase repaired this field, or null if never touched by Repair. */
  phaseRepairedIn: string | null;
  repairNote?: string;
  humanReviewRequired?: boolean;
  /** Confidence before Repair (only set on repaired fields) — drives the delta UI. */
  confidenceBefore?: number;
}

/** A completed phase record — appended to run-state after each phase. */
export interface PhaseRecord {
  phase: PhaseName;
  engine: string;
  model: string | null;
  durationMs: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  status: 'ok' | 'error' | 'skipped';
  notes: string;
}

export interface RoutingDecision {
  decision: 'auto-route' | 'escalate';
  queue: string;
  finalConfidence: number;
  humanFlaggedFields: string[];
  reason: string;
}

/** The single object every phase reducer reads and writes. */
export interface RunState {
  runId: string;
  document: string;
  documentType: string;
  capturedAt: string;
  /** Phase records, appended one per completed phase. */
  phases: PhaseRecord[];
  /** Field set, populated by Extract and revised by Repair. */
  fields: ExtractedField[];
  /** Field names the Judge flagged for Repair. */
  flagged: string[];
  routing?: RoutingDecision;
  costUsd: number;
  startedAt: string;
  finishedAt?: string;
}

/** SSE event envelope streamed to the console. */
export type TraceEvent =
  | { type: 'run-start'; runId: string; document: string; documentType: string; totalPhases: number }
  | { type: 'phase'; index: number; record: PhaseRecord; runningCostUsd: number }
  | { type: 'fields'; fields: ExtractedField[] }
  | { type: 'flagged'; flagged: string[] }
  | { type: 'routing'; routing: RoutingDecision }
  | { type: 'run-end'; state: RunState };

/** The committed fixture shape (fixtures/reason-trace-run.json). */
export interface FixturePhase {
  phase: PhaseName;
  engine: string;
  model: string | null;
  durationMs: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  status: 'ok' | 'error' | 'skipped';
  notes: string;
}

export interface FixtureRun {
  _meta: {
    runId: string;
    document: string;
    documentType: string;
    capturedAt: string;
    note: string;
  };
  phases: FixturePhase[];
  document: {
    extractedFields: ExtractedField[];
    finalConfidence: number;
    routingDecision: string;
    routingQueue: string;
    humanFlaggedFields: string[];
  };
}
