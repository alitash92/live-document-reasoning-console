import express from 'express';
import { existsSync } from 'node:fs';
import { collectRun, headlineMetrics, mockDeps, runPipeline } from './pipeline/graph.js';
import { AUTO_ROUTE_THRESHOLD } from './pipeline/router.js';
import { corpusKpis, corpusSummaries } from './corpus.js';
import { loadFixtureById } from './fixtures.js';
import type { TraceEvent } from './types.js';

const PORT = Number(process.env.PORT ?? 4820);
const WEB_DIST = new URL('../../web/dist', import.meta.url).pathname;

/** Wall-clock spacing between streamed phases, so the trace renders live. */
const PHASE_DELAY_MS = Number(process.env.PHASE_DELAY_MS ?? 850);

async function main() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'mock', threshold: AUTO_ROUTE_THRESHOLD, port: PORT });
  });

  // ── Corpus (inbox) ───────────────────────────────────────────────────────
  // The list of every document in the corpus, as inbox summaries derived from
  // the committed fixtures at runtime.
  app.get('/api/documents', (_req, res) => {
    res.json({ documents: corpusSummaries() });
  });

  // Corpus-wide KPIs (total docs, auto-route %, avg confidence, total cost) —
  // computed from the fixtures, nothing hardcoded.
  app.get('/api/kpis', (_req, res) => {
    res.json(corpusKpis());
  });

  // The escalated subset — what the Review Queue view shows.
  app.get('/api/review', (_req, res) => {
    res.json({ documents: corpusSummaries().filter((d) => d.decision === 'escalate') });
  });

  /**
   * THE LIVE TRACE. Streams one Server-Sent Event per pipeline phase as the
   * 7-phase reasoner runs for the selected document, so the console fills in
   * live rather than after the fact. `?delay=` overrides the per-phase spacing
   * (0 = as fast as possible). `:id` selects which corpus document to replay;
   * the unparameterized route replays the canonical run.
   */
  const streamHandler = (resolveFixture: (id?: string) => unknown) =>
    async (req: express.Request, res: express.Response) => {
      const id = req.params.id as string | undefined;
      const fixture = resolveFixture(id) as ReturnType<typeof loadFixtureById>;
      if (id && !fixture) {
        return res.status(404).json({ error: `unknown document ${id}` });
      }

      res.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();

      const delay = req.query.delay !== undefined ? Number(req.query.delay) : PHASE_DELAY_MS;
      let closed = false;
      req.on('close', () => {
        closed = true;
      });

      const send = (event: TraceEvent) => {
        if (closed) return;
        res.write(`event: ${event.type}\n`);
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      };

      try {
        const deps = await mockDeps(fixture ?? undefined);
        await runPipeline(deps, send, {
          phaseDelayMs: Number.isFinite(delay) ? delay : PHASE_DELAY_MS,
          fixture: fixture ?? undefined,
        });
      } catch (err) {
        send({ type: 'run-end', state: { error: String(err) } as never });
      } finally {
        if (!closed) res.end();
      }
    };

  app.get('/api/run/:id/stream', streamHandler((id) => (id ? loadFixtureById(id) : undefined)));
  app.get('/api/run/stream', streamHandler(() => undefined));

  // Non-streaming snapshot of one document: the full recorded run + metrics in
  // one shot. Used by the console for the ?screenshot=1 frozen frame. Registered
  // after the /stream routes so "stream" is never captured as an :id.
  app.get('/api/run/:id', async (req, res) => {
    const fixture = loadFixtureById(req.params.id);
    if (!fixture) return res.status(404).json({ error: `unknown document ${req.params.id}` });
    const { state } = await collectRun({ phaseDelayMs: 0, fixture });
    res.json({ state, metrics: headlineMetrics(state) });
  });

  // Back-compat: the canonical document snapshot.
  app.get('/api/run', async (_req, res) => {
    const { state } = await collectRun({ phaseDelayMs: 0 });
    res.json({ state, metrics: headlineMetrics(state) });
  });

  if (existsSync(WEB_DIST)) {
    app.use(express.static(WEB_DIST));
    app.get('*', (_req, res) => res.sendFile(`${WEB_DIST}/index.html`));
  } else {
    app.get('/', (_req, res) =>
      res
        .type('text/plain')
        .send(
          'ReasonTrace API is up. Run `npm run build` to serve the console, ' +
            'or stream the trace directly at /api/run/stream.',
        ),
    );
  }

  app.listen(PORT, () => {
    console.log(`ReasonTrace · mock mode · http://localhost:${PORT}`);
    console.log(`  console:    http://localhost:${PORT}/  (after npm run build)`);
    console.log(`  inbox API:  http://localhost:${PORT}/api/documents`);
    console.log(`  live trace: http://localhost:${PORT}/api/run/:id/stream`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
