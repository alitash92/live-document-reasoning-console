import type { RoutingDecision } from '../api';

interface Props {
  routing: RoutingDecision;
}

/** The terminal routing decision: auto-route vs escalate, plus flagged fields. */
export default function RoutingBanner({ routing }: Props) {
  const auto = routing.decision === 'auto-route';
  return (
    <section className={`routing rise${auto ? ' auto' : ' escalate'}`}>
      <div className="routing-left">
        <div className="routing-kicker">{auto ? 'auto-routed' : 'escalated'}</div>
        <div className="routing-queue">→ {routing.queue}</div>
        <div className="routing-reason">{routing.reason}</div>
      </div>
      <div className="routing-right">
        <div className="routing-conf">{routing.finalConfidence.toFixed(2)}</div>
        <div className="routing-conf-label">final confidence</div>
      </div>
      {routing.humanFlaggedFields.length > 0 && (
        <div className="routing-flags">
          {routing.humanFlaggedFields.map((f) => (
            <span className="flag-chip" key={f}>
              ⚑ {f}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
