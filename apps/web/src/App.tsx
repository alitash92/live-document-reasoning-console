import { useEffect, useMemo, useState } from 'react';
import {
  fetchDocuments,
  fetchKpis,
  type CorpusKpis,
  type DocSummary,
} from './api';
import Sidebar, { type ViewId } from './components/Sidebar';
import DocTable from './components/DocTable';
import KpiStrip from './components/KpiStrip';
import DetailView from './views/DetailView';

export default function App() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const freeze =
    params.get('screenshot') === '1' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const focusRepair = params.get('focus') === 'repair';

  // Deep-link support for screenshots: ?view=inbox|review|overview, ?doc=<id>.
  const initialView = (params.get('view') as ViewId | null) ?? 'inbox';
  const initialDoc = params.get('doc');

  const [view, setView] = useState<ViewId>(initialView);
  const [openDoc, setOpenDoc] = useState<string | null>(initialDoc);
  const [docs, setDocs] = useState<DocSummary[] | null>(null);
  const [kpis, setKpis] = useState<CorpusKpis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    if (freeze) document.body.classList.add('freeze');
  }, [freeze]);

  useEffect(() => {
    document.body.classList.toggle('nav-open', navOpen);
  }, [navOpen]);

  useEffect(() => {
    Promise.all([fetchDocuments(), fetchKpis()])
      .then(([d, k]) => {
        setDocs(d);
        setKpis(k);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  function openDocument(id: string) {
    setOpenDoc(id);
  }

  if (error) {
    return (
      <div className="boot-error">
        ReasonTrace API unreachable ({error}). Start the server: <b>npm run serve</b> → then open{' '}
        <b>http://localhost:4820</b>
      </div>
    );
  }

  const reviewDocs = docs?.filter((d) => d.decision === 'escalate') ?? [];

  // ── Detail (drill-in) takes over the workspace ─────────────────────────────
  if (openDoc) {
    return (
      <div className="app">
        <Sidebar
          active={view}
          inboxCount={docs?.length ?? 0}
          reviewCount={reviewDocs.length}
          open={navOpen}
          onNavigate={(v) => {
            setOpenDoc(null);
            setView(v);
            setNavOpen(false);
          }}
          onClose={() => setNavOpen(false)}
        />
        {navOpen && <div className="nav-scrim" onClick={() => setNavOpen(false)} />}
        <main className="main detail-main">
          <DetailView
            docId={openDoc}
            freeze={freeze}
            focusRepair={focusRepair}
            onBack={() => setOpenDoc(null)}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <Sidebar
        active={view}
        inboxCount={docs?.length ?? 0}
        reviewCount={reviewDocs.length}
        open={navOpen}
        onNavigate={(v) => {
          setView(v);
          setNavOpen(false);
        }}
        onClose={() => setNavOpen(false)}
      />
      {navOpen && <div className="nav-scrim" onClick={() => setNavOpen(false)} />}

      <main className="main">
        <div className="topbar">
          <div className="topbar-lead">
            <button
              className="nav-toggle"
              aria-label="Open navigation"
              aria-expanded={navOpen}
              onClick={() => setNavOpen((v) => !v)}
            >
              <span /><span /><span />
            </button>
            <div>
              <h1>
                {view === 'inbox' && 'Document Inbox'}
                {view === 'review' && 'Review Queue'}
                {view === 'overview' && 'Corpus Overview'}
              </h1>
              <div className="sub">
                <span className="live-dot" />
                {view === 'inbox' && 'Every document streams its 7-phase reasoning trace · click a row to drill in'}
                {view === 'review' && 'Documents escalated below the 0.90 confidence gate — with their flagged fields'}
                {view === 'overview' && 'KPIs computed at runtime from the committed fixture corpus'}
              </div>
            </div>
          </div>
          <div className="top-actions">
            <span className="env-pill" title="This demo replays committed fixture runs deterministically — no live model calls, no keys.">
              fixture replay · mock engines
            </span>
          </div>
        </div>

        {!docs || !kpis ? (
          <div className="loading-status" aria-live="polite">
            <span className="spinner" aria-hidden="true" /> Loading corpus…
          </div>
        ) : view === 'overview' ? (
          <div className="view-scroll">
            <KpiStrip kpis={kpis} />
            <div className="panel">
              <div className="panel-head">
                <h3>All documents</h3>
                <div className="hint">{kpis.totalDocs} in corpus · gate ≥ 0.90</div>
              </div>
              <div className="table-wrap">
                <DocTable docs={docs} onOpen={openDocument} />
              </div>
              <div className="panel-foot mono">
                <span>every figure summed from the committed fixtures</span>
                <span>auto-route {kpis.autoRoutedPct}% · {kpis.escalatedCount} escalated · {kpis.repairedFieldCount} fields repaired</span>
              </div>
            </div>
          </div>
        ) : view === 'review' ? (
          <div className="view-scroll">
            <div className="panel">
              <div className="panel-head">
                <h3>Escalated — human review</h3>
                <div className="hint">{reviewDocs.length} below gate · flagged fields attached</div>
              </div>
              {reviewDocs.length === 0 ? (
                <div className="fields-empty">No documents below the gate — the corpus auto-routed clean.</div>
              ) : (
                <div className="table-wrap">
                  <DocTable docs={reviewDocs} onOpen={openDocument} />
                </div>
              )}
              <div className="panel-foot mono">
                <span>conf &lt; 0.90 → escalate · the specific weak fields travel with the document</span>
              </div>
            </div>
            {reviewDocs.length > 0 && (
              <div className="flag-summary">
                {reviewDocs.map((d) => (
                  <div className="flag-card rise" key={d.id} onClick={() => openDocument(d.id)} role="button" tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDocument(d.id); } }}
                    aria-label={`Open ${d.document}`}>
                    <div className="flag-card-top">
                      <span className="flag-card-doc">{d.document}</span>
                      <span className="flag-card-conf">{d.finalConfidence.toFixed(2)}</span>
                    </div>
                    <div className="flag-card-chips">
                      {d.flaggedFields.map((f) => (
                        <span className="flag-chip" key={f}>⚑ {f}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="view-scroll">
            <div className="panel">
              <div className="panel-head">
                <h3>Incoming documents</h3>
                <div className="hint">{docs.length} docs · dual-engine OCR · gate ≥ 0.90</div>
              </div>
              <div className="table-wrap">
                <DocTable docs={docs} onOpen={openDocument} />
              </div>
              <div className="panel-foot mono">
                <span>{docs.length} documents · {docs.filter((d) => d.decision === 'auto-route').length} auto-routed · {reviewDocs.length} escalated</span>
                <span>click any row to stream its 7-phase reasoning trace</span>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
