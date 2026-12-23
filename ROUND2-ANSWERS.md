# BriefReady — Round 2 submission answers

Live link: https://briefready-scope-twin-1ccv.vercel.app
Repo (public): https://github.com/Sanny1921/briefready-scope-twin
Team POINTLESS.EXE — CodeWarriors India 2026

---

## 1. Features completed (one per line, all working in the live link)

- Paste any project brief and analyse it in one click
- Opens on a blank brief with no setup and no sign-in; one click fills an example brief, and nothing is analysed until you press Analyse
- Every analysed brief is saved in the browser on this device and reopens from Projects
- The header holds Projects and New brief, folded into a burger on a phone; the change field at the bottom of the workspace is the only place a simulation starts
- Requirements extracted from the brief, each with a short title and a category
- Every requirement marked Confirmed, Unclear or Missing
- Evidence: the exact phrase from the brief quoted against each requirement
- Assumptions listed per requirement, so the client can correct them
- Confidence score (0-100%) on every requirement
- Dependency graph over the requirements, drawn as a directed graph
- Cycle detection, so a circular dependency is reported instead of silently drawn
- Blocker detection: unsettled requirements that other requirements depend on
- Project effort range in engineering hours, labelled illustrative
- Shared work counted once, so adding a requirement that reuses existing work does not double count
- Scope Twin: add one new requirement and simulate its impact in an isolated copy
- Impact report: the requested requirement, proposed downstream requirements, dependencies added, existing items affected, effort before and after with the delta, new risks, unresolved decisions
- Baseline stays untouched during simulation; a fingerprint of the original brief is shown before and after
- Apply: merges the simulated change into the working project
- Discard: throws the simulation away and keeps the original brief exactly as it was
- Updated brief on apply: requirements grouped as Confirmed / Unclear / Missing / Proposed, plus clarification questions
- Copy the updated brief to the clipboard as plain text
- Requirement table filterable by status (All / Confirmed / Unclear / Missing)
- Works in a normal browser on desktop and on a phone, no account, no install

---

## 2. Technology and implementation details

Stack
- Frontend: React 18 + Vite, Tailwind CSS, React Flow for the dependency graph, Recharts for the effort comparison. One component per file.
- Backend: Python 3 serverless functions on Vercel (one function per endpoint), standard library only, no third-party Python packages.
- AI: Google Gemini, used only for requirement extraction and ambiguity classification. Two free-tier keys from two separate Google projects, and the chain walks the light models on both keys before it touches the larger flash models, because Google meters each model separately.
- Hosting: Vercel free plan. Static frontend on the edge plus the Python API on the same domain, so there is one URL and no cold start for the page.

Architecture
- The frontend holds no business logic. It calls four JSON endpoints and renders what comes back.
  - POST /api/analyze — brief in, requirements + dependency graph + effort + risks + questions out
  - POST /api/simulate — current project + one new requirement in, Scope Twin impact out
  - POST /api/apply — the simulated twin in, updated project + updated brief out
  - GET /api/health — service status and which extraction engine is configured
- The project is plain JSON that travels between the browser and the API. Nothing is stored server-side, so the baseline can never be mutated behind the user's back: apply and discard are decisions made in the client, and the API returns a fingerprint of the baseline so the UI can prove the original did not change.

How the AI and the rules split
- Gemini reads the brief and returns structured JSON: title, category (from a fixed list), status (confirmed / unclear / missing), confidence, the evidence quote and the assumptions. It also classifies ambiguity.
- Everything else is deterministic Python: dependency rules between categories, graph construction, cycle detection, topological order, downstream closure, change detection against the baseline, impact propagation, effort estimation from a work-item model, risk rules and clarification-question generation.
- The model is asked for JSON with a response schema, and the response is validated field by field: unknown categories are mapped, statuses normalised, confidence clamped, and any evidence that is not actually quoted from the brief is penalised. A response that fails validation is rejected rather than shown.
- If the AI call fails for any reason (no key, quota, bad model name, timeout, invalid JSON), the app falls back to a rule-based extractor and the UI says which engine produced the result. The demo never depends on the AI being available.

Effort model (the part that is usually faked)
- Each category is broken into work items with an hour figure. Two requirements that need the same work item share it, so it is counted once. Adding "subscription payments with recurring billing" to the e-commerce example returns 163-221 h before and 257-347 h after, a delta of 94-126 h: the shared work items are counted once, and the new billing work is added on top. The UI lists each line as new work or "counted once".

Scope Twin mechanics
- Simulating builds a deep copy of the project, adds the requested requirement, infers its dependencies against the copy, hangs the proposed downstream requirements off the requested one, recomputes effort over the union of work items, diffs the dependency set against the baseline, and collects the new risks and open decisions.
- The baseline object is never written to during this. The response carries both fingerprints, so "Baseline unchanged" is a computed fact, not a label.

Hard parts worth mentioning
- Keeping the AI on a leash: the model is allowed to interpret prose but never to compute dependencies, effort or risk. The rules are deterministic, so the same requirement set always produces the same graph and the same numbers; the model only decides what the requirements are, so two runs of one brief can return a different set. That is what makes the impact report defensible to a client.
- Making the demo independent of the AI: a rule-based extractor and a validated fallback path mean the live link works even when the model is unavailable, and the UI is honest about which one ran.
- Effort that survives a change: the shared work-item model is what stops "add one feature" from being reported as a full re-estimate.
- Serverless Python with no dependencies: stdlib-only HTTP handlers keep the function cold start near zero and remove a whole class of build failures.

---

## 3. What changed from the original proposal, and why

- Kept the architecture we promised: React + Vite frontend, Python backend, a real dependency graph, deterministic engines for graph traversal, change detection and impact, and the LLM only for extraction and ambiguity. The deck's promise is what got built.
- Dropped the database. The proposal had Supabase for projects, scenarios and scenario history. For a single-session demo that is pure overhead: the project travels as JSON, and the baseline guarantee is stronger when nothing is persisted. Scenario history and multi-project workspaces are therefore not in this build, and the UI does not pretend they are.
- Dropped React Flow's free-form editing. The graph is generated and read-only, because the point of Scope Twin is that dependencies are inferred and explained, not hand-drawn.
- Dropped the roadmap items (impact intelligence dashboards, scenario comparison, deliverables checklist, acceptance criteria). We would rather ship four screens that work end to end than ten that half work.
- Changed how the impact is presented. The deck showed a before/after diagram. In the product we show the requested requirement, the proposed downstream requirements, the exact dependency edges added, the existing items touched, the effort delta, the risks and the open decisions as separate blocks, because a judge or a client needs to see the reasoning, not just the conclusion.
- Replaced "apply / save / discard" with "apply / discard" only. Save-to-compare needs the scenario store we removed, so we cut the button instead of shipping a dead one.
- Made the AI optional by design, which was not in the proposal. The proposal assumed the model always answers; a live demo cannot assume that.

---

## 4. What does NOT work yet

- The AI extraction step works, but it is quota-bound. Google's free tier meters each model separately, and the light models get a far bigger daily allowance than the big flash models, so the chain walks every light model on both keys before it touches a flash model, and it logs Google's own quota figure when a 429 arrives. When every model in the chain is refused, the app falls back to the deterministic rule-based extractor and says so in the UI. The chain is proven on real requests, not simulated: a live request served by the second key on gemini-3.5-flash-lite returned 5 requirements with quoted evidence, one missing-item flag and an effort range of 81-109 h, and the full Scope Twin flow ran on a model-built project. A paid quota or a second free provider (Groq) removes the fallback.
- No server-side persistence. Analysed briefs are saved in the browser on this device, so a refresh keeps the project list, but there is no account, no cross-device sync, no saved scenario history and no scenario comparison.
- One project at a time. There is no multi-project workspace.
- The change input takes one requirement at a time, and it is classified by a deterministic classifier, not by the model. Adding several requirements at once, or editing an existing one, is not supported.
- Proposed downstream requirements come from a rule library keyed by category, not from the model, so they are sensible but not bespoke. The impact report labels them "AI proposals, not yet confirmed", which is a label rather than the source: the proposals themselves are rule-generated. For categories outside the library a new requirement proposes nothing.
- Dependency inference is category-based. Two requirements in the same category are not linked to each other, and a genuinely unusual dependency (say, notifications depending on a specific integration) will be missed.
- Effort numbers are illustrative hour ranges from a fixed table. They are not calibrated to any team, and the UI says so.
- The graph is not editable, nodes cannot be rearranged into a saved layout, and on a narrow phone the graph needs a pinch-zoom to read comfortably.
- The updated brief is shown and copyable, but not downloadable as PDF or DOCX.
- Acceptance criteria are not generated, and there is no separate deliverables checklist screen: the work items live inside the effort report for each requirement.
- No accounts, no sharing, no export to Jira/Linear/Notion.
- The Gemini model list is discovered at runtime, which is resilient but adds about a second to the first AI call on a cold function.

---

## 5. Three improvements for Round 3

1. Make the AI step production-grade and measurable: a project-scoped key with a fixed, supported model, a strict JSON schema with repair-on-failure, a confidence floor that routes anything doubtful to the rule path, and a visible "what the model decided vs what the engine computed" split per requirement. Success looks like the same brief producing a stable, explainable requirement set with the model's contribution auditable line by line.

2. Scenario history and comparison, on a real store: persist projects and scenarios (Supabase or equivalent), then let a user keep several what-if variants, compare them side by side on dependency count, effort delta and risk, and promote one to the baseline. That is the "save to compare later" button the deck promised and this build deliberately dropped.

3. A brief that writes itself back to the client: export the updated brief as a shareable document (PDF/DOCX and a link) with confirmed requirements, open questions, acceptance criteria and the effort range, plus a diff view against the original brief so the client can see exactly what changed and why. Success looks like a client receiving one page they can approve or correct, without a call.
