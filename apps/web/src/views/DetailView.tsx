import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchRun,
  streamRun,
  type ExtractedField,
  type PhaseRecord,
  type RoutingDecision,
  type TraceEvent,
} from '../api';
import TracePanel from '../components/TracePanel';
import FieldsPanel from '../components/FieldsPanel';
import RepairPanel from '../components/RepairPanel';
import RoutingBanner from '../components/RoutingBanner';
import CostFooter from '../components/CostFooter';

const TOTAL_PHASES = 7;

interface RunView {
  document: string;
  documentType: string;
  phases: PhaseRecord[];
  fields: ExtractedField[];
  flagged: string[];
  routing?: RoutingDecision;
  runningCostUsd: number;
  running: boolean;
}

const EMPTY: RunView = {
  document: '',
  documentType: '',
  phases: [],
  fields: [],
  flagged: [],
  runningCostUsd: 0,
  running: false,
};

interface Props {
  docId: string;
  freeze: boolean;
  focusRepair: boolean;
  onBack: () => void;
}

/**
 * The rich 7-phase trace console for a single document. Streams the selected
 * document's reasoning trace live over SSE (one event per phase); a back action
 * returns to the inbox.
 */
export default function DetailView({ docId, freeze, focusRepair, onBack }: Props) {
  const [run, setRun] = useState<RunView>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [runKey, setRunKey] = useState(0); // bump to replay
  const disposer = useRef<(() => void) | null>(null);

  const apply = useCallback((e: TraceEvent) => {
    setRun((prev) => {
      switch (e.type) {
        case 'run-start':
          return { ...EMPTY, document: e.document, documentType: e.documentType, running: true };
        case 'phase':
          return { ...prev, phases: [...prev.phases, e.record], runningCostUsd: e.runningCostUsd };
        case 'fields':
          return { ...prev, fields: e.fields };
        case 'flagged':
          return { ...prev, flagged: e.flagged };
        case 'routing':
          return { ...prev, routing: e.routing };
        case 'run-end':
          return { ...prev, running: false };
        default:
          return prev;
      }
    });
  }, []);

  useEffect(() => {
    setError(null);
    if (freeze) {
      fetchRun(docId)
        .then(({ state }) =>
          setRun({
            document: state.document,
            documentType: state.documentType,
            phases: state.phases,
            fields: state.fields,
            flagged: state.flagged,
            routing: state.routing,
            runningCostUsd: state.costUsd,
            running: false,
          }),
        )
        .catch((err: Error) => setError(err.message));
      return;
    }

    disposer.current?.();
    setRun(EMPTY);
    disposer.current = streamRun(apply, {
      docId,
      onError: () => setError('trace stream interrupted'),
    });
    return () => disposer.current?.();
  }, [apply, freeze, runKey, docId]);

  if (error) {
    return (
      <div className="boot-error">
        Trace API unreachable ({error}). Start the server: <b>npm run serve</b> → then open{' '}
        <b>http://localhost:4820</b>
      </div>
    );
  }

  const completed = run.phases.length;

  return (
    <div className="detail">
      <div className="detail-bar">
        <button className="btn ghost back-btn" onClick={onBack} aria-label="Back to inbox">
          ← Inbox
        </button>
        <div className="detail-doc">
          <span className="doc-name">{run.document || 'loading…'}</span>
          {run.documentType && <span className="doc-type">{run.documentType}</span>}
        </div>
        <span className={`live-pill${run.running ? ' on' : ''}`}>
          <span className="live-dot" />
          {run.running
            ? `streaming · ${completed}/${TOTAL_PHASES}`
            : completed
              ? 'trace complete'
              : 'idle'}
        </span>
        {!freeze && (
          <span className="replay-wrap">
            <button
              className="btn"
              onClick={() => setRunKey((k) => k + 1)}
              disabled={run.running}
              title="Re-stream this document's committed fixture run from phase 1"
            >
              ↻ Replay
            </button>
            <span
              className="replay-note"
              title="This view streams one committed fixture run; replaying re-streams the same trace."
            >
              fixture replay · deterministic
            </span>
          </span>
        )}
      </div>

      <div className="detail-grid">
        <TracePanel phases={run.phases} totalPhases={TOTAL_PHASES} running={run.running} />

        <div className="col">
          {run.routing && <RoutingBanner routing={run.routing} />}
          <RepairPanel
            fields={run.fields}
            flagged={run.flagged}
            judging={run.running && completed >= 5 && completed < 7}
            highlight={focusRepair}
          />
        </div>

        <FieldsPanel fields={run.fields} flagged={run.flagged} />
      </div>

      <CostFooter
        phases={run.phases}
        runningCostUsd={run.runningCostUsd}
        finalConfidence={run.routing?.finalConfidence}
        running={run.running}
      />
    </div>
  );
}
