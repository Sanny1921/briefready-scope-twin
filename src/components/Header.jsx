export default function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[rgba(8,11,18,0.82)] backdrop-blur">
      <div className="wrap flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-b from-orange-400 to-orange-600 shadow-lg shadow-orange-900/40">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M5 6h14M5 12h9M5 18h12" stroke="#14090a" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </span>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold tracking-tight">BriefReady</span>
              <span className="pill pill-proposed">Scope Twin</span>
            </div>
            <div className="text-[11px] text-[var(--muted)]">Simulate before you commit</div>
          </div>
        </div>

        <div className="hidden items-center gap-3 text-right sm:flex">
          <div className="leading-tight">
            <div className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">CodeWarriors India 2026</div>
            <div className="mono text-[12px] text-slate-200">Team POINTLESS.EXE</div>
          </div>
        </div>
      </div>
    </header>
  )
}
