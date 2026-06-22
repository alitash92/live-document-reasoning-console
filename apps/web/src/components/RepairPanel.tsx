import type { ExtractedField } from '../api';

const GATE = 0.9;

interface Props {
  fields: ExtractedField[];
  flagged: string[];
  judging: boolean;
  highlight: boolean;
}

/**
 * The self-critique + repair loop. Shows each Judge-flagged field, the targeted
 * re-prompt against its source crop, and the confidence delta — making it plain
 * which fields cleared the gate and which stayed escalated.
 */
export default function RepairPanel({ fields, flagged, judging, highlight }: Props) {
  // Repaired fields carry their pre-repair confidence; pending-but-flagged
  // fields are shown as soon as the Judge phase streams.
  const repaired = fields.filter((f) => f.phaseRepairedIn !== null);
  const flaggedSet = new Set(flagged);
  const shown = repaired.length ? repaired : fields.filter((f) => flaggedSet.has(f.field));

  return (
    <section className={`panel repair-panel${highlight ? ' highlight' : ''}`}>
      <div className="panel-head">
        <h3>Self-critique → repair loop</h3>
        <div className="hint">
          {judging ? 'judge scoring fields…' : shown.length ? `${shown.length} flagged · targeted re-prompt` : 'no flags yet'}
        </div>
      </div>

      <div className="repair-body">
        {shown.length === 0 && (
          <div className="fields-empty">
            The Judge cross-examines every field after Extract. Flagged fields appear here.
          </div>
        )}

        {shown.map((f) => {
          const before = f.confidenceBefore;
          const after = f.confidence;
          const cleared = after >= GATE;
          return (
            <div className={`repair-card${cleared ? ' cleared' : ' escalated'}`} key={f.field}>
              <div className="repair-top">
                <span className="repair-field">{f.field}</span>
                <span className={`repair-verdict ${cleared ? 'cleared' : 'escalated'}`}>
                  {cleared ? 'cleared gate' : 'escalated · human review'}
                </span>
              </div>

              {before !== undefined ? (
                <div className="delta">
                  <span className="d-before">{before.toFixed(2)}</span>
                  <span className="d-arrow">→</span>
                  <span className={`d-after ${cleared ? 'hi' : 'mid'}`}>{after.toFixed(2)}</span>
                  <span className="d-gate">
                    {cleared ? `≥ ${GATE.toFixed(2)} gate` : `< ${GATE.toFixed(2)} gate`}
                  </span>
                  <span className="d-track">
                    <span className="d-fill before" style={{ width: `${before * 100}%` }} />
                    <span className={`d-fill after ${cleared ? 'hi' : 'mid'}`} style={{ width: `${after * 100}%` }} />
                    <span className="d-gateline" style={{ left: `${GATE * 100}%` }} />
                  </span>
                </div>
              ) : (
                <div className="delta pending">queued for source-crop re-prompt…</div>
              )}

              {f.repairNote && <div className="repair-note">{f.repairNote}</div>}
              <div className="repair-crop mono">
                source crop p{f.sourceBbox.page} · {f.sourceBbox.x},{f.sourceBbox.y} · {f.sourceBbox.w}×{f.sourceBbox.h}
              </div>
            </div>
          );
        })}
      </div>

      <div className="panel-foot mono">
        <span>one targeted re-prompt per flagged field — not a full document re-pass</span>
      </div>
    </section>
  );
}
