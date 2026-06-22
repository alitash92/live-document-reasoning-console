import type { PhaseRecord } from '../api';

const PHASE_ORDER = [
  'Ingest & Normalize',
  'OCR',
  'Classify',
  'Extract',
  'Self-Critique / Judge',
  'Repair',
  'Route / Escalate',
];

function shortModel(p: PhaseRecord): string {
  if (!p.model) return p.engine;
  return p.model
    .replace('claude-3-haiku-20240307', 'haiku-3')
    .replace('claude-3-5-sonnet-20241022', 'sonnet-3.5');
}

interface Props {
  phases: PhaseRecord[];
  totalPhases: number;
  running: boolean;
}

/**
 * The live 7-phase trace. Each phase appears the instant its SSE event arrives;
 * the phase currently executing (when streaming) shows a pulsing marker.
 */
export default function TracePanel({ phases, totalPhases, running }: Props) {
  const done = phases.length;

  return (
    <section className="panel trace-panel">
      <div className="panel-head">
        <h3>Reasoning trace</h3>
        <div className="hint">
          {done}/{totalPhases} phases · {running ? 'streaming over SSE' : 'replay'}
        </div>
      </div>

      <div className="trace">
        {PHASE_ORDER.map((name, i) => {
          const rec = phases[i];
          const isDone = !!rec;
          const isActive = running && i === done; // next slot the stream will fill
          const skipped = rec?.status === 'skipped';
          const tokens = rec ? rec.tokensIn + rec.tokensOut : 0;

          return (
            <div
              key={name}
              className={`phase${isDone ? ' done' : ''}${isActive ? ' active' : ''}${
                skipped ? ' skipped' : ''
              }`}
            >
              <div className="phase-rail">{isDone && <span className="rail-fill" />}</div>
              <div className="phase-node">{isDone ? (skipped ? '–' : '✓') : isActive ? '●' : i + 1}</div>

              <div className="phase-body">
                <div className="phase-top">
                  <span className="phase-name">{name}</span>
                  {rec && (
                    <span className="phase-engine">{shortModel(rec)}</span>
                  )}
                </div>
                {rec ? (
                  <>
                    <div className="phase-notes">{rec.notes}</div>
                    <div className="phase-stats">
                      <span className="stat dur">{(rec.durationMs / 1000).toFixed(1)}s</span>
                      {tokens > 0 && <span className="stat tok">{tokens.toLocaleString()} tok</span>}
                      {rec.costUsd > 0 && (
                        <span className="stat cost">${rec.costUsd.toFixed(4)}</span>
                      )}
                      <span className={`stat badge ${skipped ? 'skip' : 'ok'}`}>
                        {skipped ? 'skipped' : rec.status}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="phase-notes pending">
                    {isActive ? 'reasoning…' : 'queued'}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="panel-foot mono">
        <span>one SSE event emitted per completed phase</span>
        <span>merge · judge-flag · repair-delta · gate logic computed at runtime</span>
      </div>
    </section>
  );
}
