# BriefReady, Scope Twin

**Team POINTLESS.EXE, CodeWarriors India 2026**

- Live: https://briefready-scope-twin-1ccv.vercel.app
- Repo: https://github.com/Sanny1921/briefready-scope-twin
- Build described here: branch `round-3`, app code as of commit `4a050fe`, with the documentation and this PDF in the documentation commits that follow on the same branch

BriefReady turns a client brief into a scope you can test: every requirement is marked Confirmed, Unclear or Missing against the brief's own words, the dependencies between requirements are drawn, a proposed change can be simulated before anyone commits to it, and the result exports as one page the client can answer.

## 1. What round 3 adds

**Improvement 1, the model on a leash, and the leash is measurable.** Extraction runs through one pinned model with a fixed list of known-supported fallbacks, a strict response schema, one repair attempt when the response does not match it, and a confidence floor below which the line is not shown as the model's work. Every call is recorded with what happened to it, so "the model decided this" is a row in a table rather than a claim in a document. When no key is configured, or the chain is exhausted, the deterministic reader answers instead and the interface says which path ran. Each requirement then shows the split: what the rules read, and what the engine computed.

**Improvement 2, scenario history and comparison on a real store.** Projects and scenarios live in Postgres (Supabase, reached from the Python functions over its connection pooler, with SQLite as the fallback so the app runs with no database). A simulation is saved with its own numbers, several variants are kept side by side, two are compared on requirement count, dependency links, effort delta and risk, and one is promoted back to the baseline.

**Improvement 3, the brief that writes itself back.** The exported document carries the confirmed requirements with acceptance criteria, the open questions, the risks and the effort range, plus what changed against the original brief. It is built on the server, not printed from the page: PDF through print CSS, Word, Markdown, and a read-only share link at `/s/<id>` that reads its snapshot back from the store.

## 2. Feature list

Every line below works on the build this document describes, and each was checked in a browser rather than inferred from the code.

- **Brief intake.** Paste a brief, or load the example. Analyse returns the requirement set with the sentence each one came from.
- **Requirement explorer.** Selecting a requirement shows its status, confidence, quoted evidence, the assumptions behind it, and the split between the rules and the engine.
- **Dependency graph.** 22 links across the 13 requirements of the demo brief, with affected items highlighted when a change is simulated.
- **Add a requirement.** A change in plain language is read against the existing scope: it can extend an item, add one, or be flagged as a question the brief never answers.
- **Simulate impact.** Baseline unchanged; requirement count, links, effort range, new risks and open decisions are shown before anything is applied.
- **Apply or discard.** Applying moves the baseline and rewrites the brief. Discarding leaves the project untouched.
- **Scenarios.** A simulation is saved with its numbers and kept in the store, so two options can be compared later.
- **Compare.** Two scenarios, side by side, on the numbers that decide the conversation.
- **Export.** One page: acceptance criteria, open questions, risks, effort range, and the diff against the original brief. PDF, Word, Markdown, and a share link.
- **Advisor.** For any requirement: is it needed (essential, useful, optional, undecided) with reasons, what breaks without it and which requirements depend on it, and the other ways to get the same outcome with their effort delta, privacy line, trade-off and added risk. Six categories have a written library; every other requirement still answers, with structural options built from its own work items, and the panel says which kind it is showing.
- **Four reviewers.** The same plan read by four interests - client, developer, user, security - each raising findings on named requirements with a severity and what it wants, then answering each other where they disagree. A summary page comes first: what to confirm with the client, what is likely to break, what the user will ask, and the risks. Each finding can be marked resolved, and the sheet counts what is still open. There is no investor voice: on a project paid for by its owner there is no investor in the room.
- **Projects.** Save, open and delete projects held in the store.
- **Guide.** A first-visit welcome, and an eleven-step tour that walks a real first run: it spotlights Use example brief and waits for that tap, then spotlights Analyse brief and waits for that press, then explains the screens the run produced. A searchable guide sits behind the Guide button for anyone who wants the tour again.

## 3. Architecture and implementation

**Front end.** React with Vite, Tailwind for the shell and hand-written CSS for the workspace. One screen: a left step rail, the working canvas, a right inspector, and sheets for projects, scenarios, export and add-ons. No client-side state library; the analysis payload is the single source the panels read from.

**Server.** Python functions on Vercel, one module per job: `analyze`, `simulate`, `apply`, `projects`, `scenarios`, `compare`, `export`, `advisor`, `health`, `models`. Standard library only, no third-party Python packages, no build step for the functions. The public contract is described in `public/openapi.json` (10 paths) and summarised for machines in `llms.txt` and `llms-full.txt`.

**The engine.** Requirement extraction, dependency links and effort are computed deterministically from work items and rule tables, so the same brief produces the same answer twice. The model sits in front of that engine, not in place of it: its output must pass the schema, and anything it cannot answer falls back to the rules.

**The store.** Four tables in Postgres: `projects`, `scenarios`, `brief_exports`, `decisions`. The same interface runs on SQLite when no connection string is configured, which is how the tests and the local build work. The connection string is assembled at runtime from environment variables; no credential is written to a file or a log.

**Deployment.** Vercel, with Supabase as a separate project for round 3. Model keys are configured for the production environment only, so the preview build and the local build run the deterministic rule path. The numbers in section 6 come from that path.

## 4. Testing

**Unit tests.** 87 tests in eight files, all passing:

- `test_engine.py` (18): extraction, status bands, effort ranges, dependency links. Assertions are on bands and properties rather than exact strings, so a wording change does not fail the suite and a behaviour change does.
- `test_leash.py` (14): the schema contract, the single repair attempt, the confidence floor, the audit record, and the fallback when the chain is exhausted.
- `test_advise.py` (13): necessity levels and their reasons, the removal impact, curated alternatives and their deltas, and the generated options that answer a category with no library.
- `test_personas.py` (10): the five lenses, findings citing real requirements, conflicts pairing two reviewers, the debate answering by finding id, the consolidated counts summing to the finding count.
- `test_briefdoc.py` (12): document assembly, the assumption lines, the diff against the original brief, and the share snapshot.
- `test_store.py` (8) and `test_store_api.py` (8): the store interface on SQLite, and the endpoints that use it.
- `test_graph_unfamiliar.py` (4): a brief the rule tables were not written for, so the graph degrades instead of inventing links.

**Browser passes.** Every module was driven with real clicks and read back as a screenshot: eleven module captures, a recorded journey through the whole flow, and a stranger pass on a fresh browser with no stored state. The stranger pass checks the first-visit welcome and tour, the empty states before a brief is analysed, the phone width (390 px, no horizontal overflow), the full flow from the example brief, and a clean console.

**What the tests do not cover.** The model path itself needs keys and network, so it is exercised by hand rather than in the suite. The exported PDF is checked by eye, because print CSS is browser-specific.

## 5. What is not built

The full list is in `docs/NOT-BUILT.md`, and each line is also stated inside the app where a user meets it: alternatives for categories outside the six curated ones, editing acceptance criteria, client approval from the shared page, multi-user projects and roles, money estimates, a mobile app, a video walkthrough inside the app, and live collaboration. Nothing in the interface is a stub: where a feature could not be finished it is declared, not greyed out.

## 6. Numbers from the demo run

- Demo brief: e-commerce site with authentication, product listings, cart and checkout, plus subscription billing.
- Requirements: 13. Dependency links: 22. Effort: 194 to 262 hours.
- Exported brief: 6 requirements in the brief, 7 not in the brief, 0 awaiting an answer, 22 open questions.
- Scenario "With loyalty points": 14 requirements, 2 links, +3 to +5 hours.
- Scenario "With reviews": 15 requirements, 4 links, +13 to +19 hours.
- Advisor on User authentication: essential, 3 requirements need it first; removing it saves 21 to 27 hours and loses 6 links, breaking Shopping cart, Checkout, Payments, Subscription payments, Delivery and returns, and Product admin. Alternatives offered: magic-link sign-in (-5 to -7 hours), passkeys with an email fallback (+2 to +6 hours), anonymous sessions with an optional account (-7 to -9 hours).

## 7. Roadmap

In the order it would be built, with the reason each line is not here yet. The full version is in `docs/ROADMAP.md`.

1. **A second reviewer on the exported brief.** The shared page already stores a snapshot per link; the missing half is approve and correct buttons with a write path and an owner check on the token that created the link.
2. **Alternatives for the remaining categories.** The advisor is curated for six; each new category is a written library plus its work items, not a code change.
3. **Real acceptance-criteria editing.** Needs a per-requirement override stored beside the project and a diff against the curated default.
4. **Effort calibration.** The band is the engine's own arithmetic on work items; after a few real projects the ratio should come from recorded actuals.
5. **Multi-user projects.** Today a project belongs to a browser token. Teams need an invite, a role and an audit line per change.
6. **A change log per project.** Every simulation, promotion and export is already stored with a timestamp; one timeline over them would answer "what changed since the client last looked".

Deliberately not on the roadmap: generating the requirement set with no deterministic engine behind it, a chat interface over the brief, and estimating in money rather than hours with a visible rate control.

## 8. Links

- Live: https://briefready-scope-twin-1ccv.vercel.app
- Repo: https://github.com/Sanny1921/briefready-scope-twin
- Walkthrough: recorded from the build described here, with the actions, the cursor and the changed panel called out.
- Sample export: the PDF this build produces from the demo brief.
