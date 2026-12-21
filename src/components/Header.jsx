export default function Header() {
  return (
    <header className="site-header">
      <div className="wrap header-inner">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
              <path d="M5 6h14M5 12h9M5 18h12" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </span>
          <div>
            <div className="brand-name">
              BriefReady <span className="pill pill-teal">Scope Twin</span>
            </div>
            <div className="brand-tag">Simulate before you commit</div>
          </div>
        </div>
        <div className="brand-event">
          <div className="eyebrow">CodeWarriors India 2026</div>
          <div className="mono" style={{ fontSize: 12 }}>
            Team POINTLESS.EXE
          </div>
        </div>
      </div>
    </header>
  )
}
