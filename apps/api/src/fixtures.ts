import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FixtureRun } from './types.js';

/**
 * Fixture corpus loader.
 *
 * The repo ships a corpus of committed recorded runs under fixtures/corpus/ —
 * one JSON file per document. The canonical Prior Authorization run also lives
 * at fixtures/reason-trace-run.json (the single file the demo/CLI and the
 * original tests assert against); it is registered first so it stays the
 * canonical entry. Every Mock* engine and the pipeline read from this loader —
 * nothing about a headline number lives in the UI or in code; it is all derived
 * from these fixtures at runtime.
 */
const CANONICAL_PATH = fileURLToPath(
  new URL('../../../fixtures/reason-trace-run.json', import.meta.url),
);
const CORPUS_DIR = fileURLToPath(new URL('../../../fixtures/corpus', import.meta.url));

/** Derive a stable, URL-safe document id from a fixture's runId. */
function docId(run: FixtureRun): string {
  return run._meta.runId;
}

let corpusCache: FixtureRun[] | null = null;
let byIdCache: Map<string, FixtureRun> | null = null;

/** Load and cache the full corpus, canonical run first, then the rest by name. */
export function loadCorpus(): FixtureRun[] {
  if (corpusCache) return corpusCache;

  const canonical = JSON.parse(readFileSync(CANONICAL_PATH, 'utf8')) as FixtureRun;
  const seen = new Set<string>([docId(canonical)]);
  const runs: FixtureRun[] = [canonical];

  const files = readdirSync(CORPUS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();
  for (const f of files) {
    const run = JSON.parse(readFileSync(`${CORPUS_DIR}/${f}`, 'utf8')) as FixtureRun;
    if (seen.has(docId(run))) continue; // skip a duplicate of the canonical run
    seen.add(docId(run));
    runs.push(run);
  }

  corpusCache = runs;
  byIdCache = new Map(runs.map((r) => [docId(r), r]));
  return runs;
}

/** Look up a single fixture run by its document id (runId). */
export function loadFixtureById(id: string): FixtureRun | undefined {
  loadCorpus();
  return byIdCache!.get(id);
}

/**
 * The canonical fixture run (Prior Authorization). Kept as the default for the
 * mock engines, the CLI demo, and the original deterministic assertions.
 */
export function loadFixture(): FixtureRun {
  return loadCorpus()[0];
}
