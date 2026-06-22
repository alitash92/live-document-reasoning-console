/** Typed client for the ReasonTrace API (mirrors apps/api/src/types.ts). */

export interface SourceBbox {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ExtractedField {
  field: string;
  value: string;
  confidence: number;
  sourceBbox: SourceBbox;
  engine: string;
  phaseRepairedIn: string | null;
  repairNote?: string;
  humanReviewRequired?: boolean;
  confidenceBefore?: number;
}

export interface PhaseRecord {
  phase: string;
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

export interface RunState {
  runId: string;
  document: string;
  documentType: string;
  capturedAt: string;
  phases: PhaseRecord[];
  fields: ExtractedField[];
  flagged: string[];
  routing?: RoutingDecision;
  costUsd: number;
  startedAt: string;
  finishedAt?: string;
}

export type TraceEvent =
  | { type: 'run-start'; runId: string; document: string; documentType: string; totalPhases: number }
  | { type: 'phase'; index: number; record: PhaseRecord; runningCostUsd: number }
  | { type: 'fields'; fields: ExtractedField[] }
  | { type: 'flagged'; flagged: string[] }
  | { type: 'routing'; routing: RoutingDecision }
  | { type: 'run-end'; state: RunState };

/** One inbox row — mirrors apps/api/src/corpus.ts DocSummary. */
export interface DocSummary {
  id: string;
  document: string;
  documentType: string;
  capturedAt: string;
  decision: 'auto-route' | 'escalate';
  queue: string;
  finalConfidence: number;
  costUsd: number;
  totalTokens: number;
  totalDurationMs: number;
  fieldCount: number;
  repairedCount: number;
  flaggedFields: string[];
}

/** Corpus-wide KPIs — mirrors apps/api/src/corpus.ts CorpusKpis. */
export interface CorpusKpis {
  totalDocs: number;
  autoRoutedPct: number;
  escalatedCount: number;
  avgConfidence: number;
  totalCostUsd: number;
  avgCostUsd: number;
  totalTokens: number;
  repairedFieldCount: number;
  flaggedFieldCount: number;
}

export async function fetchDocuments(): Promise<DocSummary[]> {
  const res = await fetch('/api/documents');
  if (!res.ok) throw new Error(`/api/documents → ${res.status}`);
  return (await res.json()).documents as DocSummary[];
}

export async function fetchKpis(): Promise<CorpusKpis> {
  const res = await fetch('/api/kpis');
  if (!res.ok) throw new Error(`/api/kpis → ${res.status}`);
  return res.json();
}

export async function fetchReview(): Promise<DocSummary[]> {
  const res = await fetch('/api/review');
  if (!res.ok) throw new Error(`/api/review → ${res.status}`);
  return (await res.json()).documents as DocSummary[];
}

/**
 * Open the live trace stream for one document. Returns a disposer. `delay`
 * overrides per-phase spacing (ms); pass 0 for the frozen screenshot frame.
 * Omit `docId` to stream the canonical run.
 */
export function streamRun(
  onEvent: (e: TraceEvent) => void,
  opts: { delay?: number; onError?: () => void; docId?: string } = {},
): () => void {
  const params = new URLSearchParams();
  if (opts.delay !== undefined) params.set('delay', String(opts.delay));
  const base = opts.docId ? `/api/run/${encodeURIComponent(opts.docId)}/stream` : '/api/run/stream';
  const url = `${base}${params.toString() ? `?${params}` : ''}`;
  const es = new EventSource(url);

  const handle = (ev: MessageEvent) => {
    try {
      onEvent(JSON.parse(ev.data) as TraceEvent);
    } catch {
      /* ignore malformed frame */
    }
  };

  for (const t of ['run-start', 'phase', 'fields', 'flagged', 'routing', 'run-end'] as const) {
    es.addEventListener(t, handle);
  }
  es.addEventListener('run-end', () => es.close());
  es.onerror = () => {
    es.close();
    opts.onError?.();
  };

  return () => es.close();
}

/** Non-streaming snapshot of the full run (used for the frozen screenshot frame). */
export async function fetchRun(docId?: string): Promise<{ state: RunState; metrics: Metrics }> {
  const url = docId ? `/api/run/${encodeURIComponent(docId)}` : '/api/run';
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.json();
}

export interface Metrics {
  totalDurationMs: number;
  totalTokensIn: number;
  totalTokensOut: number;
  totalTokens: number;
  totalCostUsd: number;
  finalConfidence: number;
  fieldCount: number;
  repairedFields: string[];
  humanFlaggedFields: string[];
}
