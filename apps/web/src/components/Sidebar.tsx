export type ViewId = 'inbox' | 'review' | 'overview';

interface NavDef {
  id: ViewId;
  label: string;
  glyph: string;
  section?: string;
  badge?: number;
  badgeClass?: string;
}

interface Props {
  active: ViewId;
  inboxCount: number;
  reviewCount: number;
  open?: boolean;
  onNavigate: (id: ViewId) => void;
  onClose?: () => void;
}

/** Left rail navigation for the console app shell. */
export default function Sidebar({
  active,
  inboxCount,
  reviewCount,
  open = false,
  onNavigate,
  onClose,
}: Props) {
  const items: NavDef[] = [
    { id: 'inbox', label: 'Inbox', glyph: '◰', section: 'Workspace', badge: inboxCount },
    {
      id: 'review',
      label: 'Review Queue',
      glyph: '⚑',
      badge: reviewCount > 0 ? reviewCount : undefined,
      badgeClass: 'amber',
    },
    { id: 'overview', label: 'Overview', glyph: '◴', section: 'Analytics' },
  ];

  return (
    <aside className={`sidebar${open ? ' open' : ''}`} aria-label="Primary navigation">
      <div className="logo">
        <div className="logo-mark">RT</div>
        <div>
          <div className="logo-name">ReasonTrace</div>
          <div className="logo-env">document reasoning console</div>
        </div>
        {onClose && (
          <button className="nav-close" aria-label="Close navigation" onClick={onClose}>
            ✕
          </button>
        )}
      </div>

      <nav className="nav">
        {items.map((item) => {
          const isActive = item.id === active;
          return (
            <span key={item.id}>
              {item.section && <div className="nav-section">{item.section}</div>}
              <button
                type="button"
                className={`nav-item${isActive ? ' active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onNavigate(item.id)}
              >
                <span className="glyph" aria-hidden="true">{item.glyph}</span>
                {item.label}
                {item.badge !== undefined && (
                  <span className={`nav-badge${item.badgeClass ? ` ${item.badgeClass}` : ''}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            </span>
          );
        })}
      </nav>

      <div className="sidebar-foot">
        <div><span className="ok">●</span> mock engines · zero keys</div>
        <div>deterministic fixture replay</div>
      </div>
    </aside>
  );
}
