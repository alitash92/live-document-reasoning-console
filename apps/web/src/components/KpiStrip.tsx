import type { CorpusKpis } from '../api';

interface Props {
  kpis: CorpusKpis;
}

/** The corpus KPI strip — every figure is computed at runtime from the fixtures. */
export default function KpiStrip({ kpis }: Props) {
  const cards = [
    {
      label: 'Documents in corpus',
      value: String(kpis.totalDocs),
      sub: `${kpis.escalatedCount} escalated to human review`,
    },
    {
      label: 'Auto-routed, zero touch',
      value: `${kpis.autoRoutedPct}%`,
      sub: `gate ≥ 0.90 · ${kpis.totalDocs - kpis.escalatedCount}/${kpis.totalDocs} clean`,
    },
    {
      label: 'Avg final confidence',
      value: kpis.avgConfidence.toFixed(2),
      sub: `${kpis.repairedFieldCount} fields repaired by self-critique`,
    },
    {
      label: 'Total processing cost',
      value: `$${kpis.totalCostUsd.toFixed(4)}`,
      sub: `avg $${kpis.avgCostUsd.toFixed(4)}/doc · ${(kpis.totalTokens / 1000).toFixed(1)}k tokens`,
    },
  ];

  return (
    <section className="kpis">
      {cards.map((c, i) => (
        <div className="kpi rise" style={{ animationDelay: `${i * 80}ms` }} key={c.label}>
          <div className="kpi-label">{c.label}</div>
          <div className="kpi-value">{c.value}</div>
          <div className="kpi-sub">{c.sub}</div>
        </div>
      ))}
    </section>
  );
}
