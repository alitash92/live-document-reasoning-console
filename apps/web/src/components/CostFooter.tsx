import type { PhaseRecord } from '../api';

interface Props {
  phases: PhaseRecord[];
  runningCostUsd: number;
  finalConfidence?: number;
  running: boolean;
}

/**
 * Live running-cost footer. Every figure is summed from the streamed phase
 * records — nothing here is a literal in the markup.
 */
export default function CostFooter({ phases, runningCostUsd, finalConfidence, running }: Props) {
  const durationMs = phases.reduce((s, p) => s + p.durationMs, 0);
  const tokens = phases.reduce((s, p) => s + p.tokensIn + p.tokensOut, 0);
  const llmPhases = phases.filter((p) => p.model).length;

  return (
    <footer className="cost-footer">
      <div className="cf-stat">
        <span className="cf-label">elapsed</span>
        <span className="cf-value">{(durationMs / 1000).toFixed(1)}s</span>
        <span className="cf-sub">Σ {phases.length} phases</span>
      </div>
      <div className="cf-stat">
        <span className="cf-label">tokens</span>
        <span className="cf-value">{tokens.toLocaleString()}</span>
        <span className="cf-sub">{llmPhases} LLM phase{llmPhases === 1 ? '' : 's'}</span>
      </div>
      <div className="cf-stat cost">
        <span className="cf-label">running cost{running ? ' ●' : ''}</span>
        <span className="cf-value">${runningCostUsd.toFixed(4)}</span>
        <span className="cf-sub">Σ costUsd</span>
      </div>
      <div className="cf-stat">
        <span className="cf-label">final confidence</span>
        <span className="cf-value">{finalConfidence !== undefined ? finalConfidence.toFixed(2) : '—'}</span>
        <span className="cf-sub">judge · post-repair</span>
      </div>
      <div className="cf-note mono">
        mock engines · zero keys · numbers computed from fixtures/reason-trace-run.json
      </div>
    </footer>
  );
}
