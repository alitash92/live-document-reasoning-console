import type { DocSummary } from '../api';

const GATE = 0.9;

const TYPE_CHIP: Record<string, string> = {
  'Prior Authorization': 'chip-pa',
  Referral: 'chip-ref',
  'Lab Report': 'chip-lab',
  'Discharge Summary': 'chip-dis',
  'Insurance Claim': 'chip-clm',
  'Patient Intake': 'chip-int',
};

function confClass(c: number): string {
  return c >= GATE ? 'hi' : c >= 0.8 ? 'mid' : 'lo';
}

/** Relative time from an ISO timestamp, against a fixed corpus "now". */
function ago(iso: string): string {
  // The corpus is a captured batch; anchor "now" to the newest doc + a beat so
  // timestamps read as a recent run rather than drifting with wall-clock.
  const t = new Date(iso).getTime();
  const now = CORPUS_NOW;
  const min = Math.max(1, Math.round((now - t) / 60000));
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  return `${Math.round(hr / 24)} d ago`;
}

// Anchored relative-time base: the newest fixture capturedAt + 7 min.
const CORPUS_NOW = new Date('2024-03-18T15:02:18.330Z').getTime();

interface Props {
  docs: DocSummary[];
  onOpen: (id: string) => void;
}

/** The inbox/review document table — one clickable row per corpus document. */
export default function DocTable({ docs, onOpen }: Props) {
  return (
    <table className="doc-table">
      <thead>
        <tr>
          <th>Document</th>
          <th>Type</th>
          <th>Final confidence</th>
          <th>Status</th>
          <th className="num">Cost</th>
          <th className="num">Captured</th>
        </tr>
      </thead>
      <tbody>
        {docs.map((d, i) => {
          const escalate = d.decision === 'escalate';
          return (
            <tr
              key={d.id}
              className="doc-row rise"
              style={{ animationDelay: `${80 + i * 70}ms` }}
              onClick={() => onOpen(d.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpen(d.id);
                }
              }}
              tabIndex={0}
              role="button"
              aria-label={`Open ${d.document} trace`}
              title="Open the 7-phase reasoning trace"
            >
              <td>
                <div className="doc">
                  <div className="doc-icon">{d.documentType.slice(0, 2).toUpperCase()}</div>
                  <div className="doc-text">
                    <div className="doc-name">{d.document}</div>
                    <div className="doc-meta">
                      {d.fieldCount} fields · {d.repairedCount} repaired
                      {d.flaggedFields.length > 0 ? ` · ${d.flaggedFields.length} flagged` : ''}
                    </div>
                  </div>
                </div>
              </td>
              <td>
                <span className={`chip ${TYPE_CHIP[d.documentType] ?? 'chip-ref'}`}>
                  {d.documentType}
                </span>
              </td>
              <td>
                <div className="conf">
                  <div className="conf-bar">
                    <div
                      className={`conf-fill ${confClass(d.finalConfidence)}`}
                      style={{ width: `${d.finalConfidence * 100}%` }}
                    />
                  </div>
                  <span className={`conf-num ${confClass(d.finalConfidence)}`}>
                    {d.finalConfidence.toFixed(2)}
                  </span>
                </div>
              </td>
              <td>
                {escalate ? (
                  <div className="status warn">
                    <span className="dot" /> Human review → {d.queue}
                  </div>
                ) : (
                  <div className="status ok">
                    <span className="dot" /> Auto-routed → {d.queue}
                  </div>
                )}
              </td>
              <td className="num mono">${d.costUsd.toFixed(4)}</td>
              <td className="num mono ink-faint">{ago(d.capturedAt)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
