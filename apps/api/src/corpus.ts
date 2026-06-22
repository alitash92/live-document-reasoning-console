import type { FixtureRun } from './types.js';
import { loadCorpus } from './fixtures.js';
import { AUTO_ROUTE_THRESHOLD } from './pipeline/router.js';

/** One inbox row — every value is derived from the committed fixture at runtime. */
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

/** Corpus-wide KPIs — all computed from the fixtures, none hardcoded. */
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

/** Derive a single inbox summary from a fixture run. */
export function summarize(run: FixtureRun): DocSummary {
  const phases = run.phases;
  const costUsd = phases.reduce((s, p) => s + p.costUsd, 0);
  const totalTokens = phases.reduce((s, p) => s + p.tokensIn + p.tokensOut, 0);
  const totalDurationMs = phases.reduce((s, p) => s + p.durationMs, 0);
  const fields = run.document.extractedFields;
  return {
    id: run._meta.runId,
    document: run._meta.document,
    documentType: run._meta.documentType,
    capturedAt: run._meta.capturedAt,
    decision: run.document.routingDecision === 'auto-route' ? 'auto-route' : 'escalate',
    queue: run.document.routingQueue,
    finalConfidence: run.document.finalConfidence,
    costUsd: Number(costUsd.toFixed(6)),
    totalTokens,
    totalDurationMs,
    fieldCount: fields.length,
    repairedCount: fields.filter((f) => f.phaseRepairedIn !== null).length,
    flaggedFields: run.document.humanFlaggedFields,
  };
}

/** The whole corpus as inbox summaries, newest first. */
export function corpusSummaries(): DocSummary[] {
  return loadCorpus()
    .map(summarize)
    .sort((a, b) => +new Date(b.capturedAt) - +new Date(a.capturedAt));
}

/** Corpus-wide KPIs computed from every fixture's derived summary. */
export function corpusKpis(): CorpusKpis {
  const sums = corpusSummaries();
  const n = sums.length;
  const auto = sums.filter((s) => s.decision === 'auto-route').length;
  const totalCostUsd = sums.reduce((a, s) => a + s.costUsd, 0);
  const avgConfidence = n ? sums.reduce((a, s) => a + s.finalConfidence, 0) / n : 0;
  return {
    totalDocs: n,
    autoRoutedPct: n ? Math.round((auto / n) * 100) : 0,
    escalatedCount: n - auto,
    avgConfidence: Number(avgConfidence.toFixed(4)),
    totalCostUsd: Number(totalCostUsd.toFixed(6)),
    avgCostUsd: n ? Number((totalCostUsd / n).toFixed(6)) : 0,
    totalTokens: sums.reduce((a, s) => a + s.totalTokens, 0),
    repairedFieldCount: sums.reduce((a, s) => a + s.repairedCount, 0),
    flaggedFieldCount: sums.reduce((a, s) => a + s.flaggedFields.length, 0),
  };
}

export { AUTO_ROUTE_THRESHOLD };
