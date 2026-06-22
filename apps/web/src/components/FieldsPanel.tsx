import type { ExtractedField } from '../api';

const GATE = 0.9;

function confClass(c: number): string {
  return c >= GATE ? 'hi' : c >= 0.8 ? 'mid' : 'lo';
}

function engineShort(engine: string): string {
  return engine
    .replace('PaddleOCR + Textract (merged, full agreement)', 'paddle + textract (merged)')
    .replace('claude-3-5-sonnet-20241022 (Extract phase)', 'sonnet-3.5 · extract')
    .replace('claude-3-5-sonnet-20241022 (Repair phase — source crop re-prompt)', 'sonnet-3.5 · repair (crop re-prompt)');
}

interface Props {
  fields: ExtractedField[];
  flagged: string[];
}

/** Glass-box extraction table: value, confidence, source bbox, engine, repaired. */
export default function FieldsPanel({ fields, flagged }: Props) {
  const flaggedSet = new Set(flagged);

  return (
    <section className="panel fields-panel">
      <div className="panel-head">
        <h3>Extracted fields</h3>
        <div className="hint">
          {fields.length ? `${fields.length} fields · gate ≥ ${GATE.toFixed(2)}` : 'awaiting Extract phase'}
        </div>
      </div>

      <div className="fields">
        {fields.length === 0 && (
          <div className="fields-empty">Fields appear when the Extract phase streams in.</div>
        )}
        {fields.map((f) => {
          const repaired = f.phaseRepairedIn !== null;
          const human = f.humanReviewRequired;
          return (
            <div className={`field-row${flaggedSet.has(f.field) ? ' was-flagged' : ''}`} key={f.field}>
              <div className="field-id">
                <span className="field-name">{f.field}</span>
                <span className="field-tags">
                  {repaired && <span className="tag repaired">repaired</span>}
                  {human && <span className="tag human">→ human</span>}
                </span>
              </div>

              <div className="field-value" title={f.value}>
                {f.value}
              </div>

              <div className="field-conf">
                <div className="conf-bar">
                  <span className={`conf-fill ${confClass(f.confidence)}`} style={{ width: `${f.confidence * 100}%` }} />
                </div>
                <span className={`conf-num ${confClass(f.confidence)}`}>{f.confidence.toFixed(2)}</span>
              </div>

              <div className="field-meta">
                <span className="bbox" title="source bounding box">
                  p{f.sourceBbox.page} · {f.sourceBbox.x},{f.sourceBbox.y} · {f.sourceBbox.w}×{f.sourceBbox.h}
                </span>
                <span className="engine">{engineShort(f.engine)}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="panel-foot mono">
        <span>every field carries source bbox · producing engine · repair state</span>
      </div>
    </section>
  );
}
