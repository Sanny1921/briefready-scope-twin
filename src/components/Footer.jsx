export default function Footer() {
  return (
    <footer className="mt-10 border-t border-[var(--line)] py-7">
      <div className="wrap flex flex-col gap-2 text-[11.5px] text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between">
        <div>
          BriefReady · Scope Twin · built for CodeWarriors India 2026 by <span className="text-slate-300">Team POINTLESS.EXE</span>
        </div>
        <div>
          Effort numbers are illustrative. AI suggestions remain proposed until a person confirms them.
        </div>
      </div>
    </footer>
  )
}
