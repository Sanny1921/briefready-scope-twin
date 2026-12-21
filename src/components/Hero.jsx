export default function Hero() {
  return (
    <section className="wrap pt-12 pb-7">
      <div className="eyebrow">Requirement intelligence · dependency graph · isolated what-if</div>
      <h1 className="h-display mt-3 max-w-3xl">
        A vague brief is a promise you cannot test.
        <span className="text-[var(--accent)]"> Scope Twin</span> shows what a change really costs.
      </h1>
      <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-[var(--muted)]">
        Paste a project brief. BriefReady turns it into requirements marked Confirmed, Unclear or Missing, links
        them into a dependency graph, and simulates a new requirement in an isolated copy. The original brief is
        never modified until you apply the change.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        {['Evidence on every requirement', 'Deterministic impact engine', 'Baseline always recoverable'].map((item) => (
          <span key={item} className="pill pill-neutral">
            {item}
          </span>
        ))}
      </div>
    </section>
  )
}
