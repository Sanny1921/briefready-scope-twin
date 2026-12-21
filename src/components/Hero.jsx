export default function Hero() {
  return (
    <section className="wrap pt-7 pb-5">
      <h1 className="max-w-3xl text-[clamp(24px,3.1vw,36px)] font-bold leading-[1.12] tracking-[-0.02em]">
        Turn a vague brief into a testable scope, then simulate any change before you commit.
      </h1>
      <p className="mt-2.5 max-w-2xl text-[13.5px] leading-relaxed text-[var(--muted)]">
        Paste a brief. BriefReady marks every requirement <span className="text-emerald-300">Confirmed</span>,{' '}
        <span className="text-amber-300">Unclear</span> or <span className="text-red-300">Missing</span>, links them
        into a dependency graph, and shows what one new requirement really affects. The original brief stays untouched
        until you apply.
      </p>
    </section>
  )
}
