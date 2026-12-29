# BriefReady — Scope Twin

Requirement intelligence and change-impact simulation for project briefs.
Built for **CodeWarriors India 2026** by **Team POINTLESS.EXE**.

Live: **https://briefready-scope-twin-1ccv.vercel.app**

Paste a project brief. BriefReady turns it into structured requirements marked
**Confirmed / Unclear / Missing** with evidence, assumptions and confidence,
links them into a dependency graph, and then lets anyone ask the question a
client actually asks: *what happens if we change this?* Add a requirement in an
isolated copy, or take one out, and see the consequences — hours, money,
dependencies, downstream lines, risks and open questions — before anything is
committed. Save the result as a scenario, compare scenarios side by side,
promote one as the new baseline, and send the client a brief with the change log
and a PDF.

## What is in this build

- **Brief → requirements.** Category, status, confidence, the sentence from the
  brief it came from, and the assumptions made where the brief was silent.
- **The plan.** A directed, cycle-checked dependency graph with a build order and
  blockers; effort as engineering-hour ranges built from work items (shared work
  counted once); an editable hourly rate for cost; risks, open decisions and the
  questions to ask before build.
- **Scope Twin.** Simulate one new requirement in an isolated copy: proposed
  downstream requirements, dependency delta, affected existing lines, effort
  delta, new risks and questions. Apply or discard; the baseline never moves.
- **Take something out.** Remove a requirement or a dependency link and read the
  consequences as the difference between two real engine runs, then see what
  could take its place. Nothing changes until it is promoted.
- **Scenarios.** Save, compare two to four side by side (requirements, links,
  effort, cost, complexity, risks, decisions), and promote one as the baseline.
- **Requirement advisor.** Necessity and criticality on two axes, the
  consequences of removing it, and alternative approaches with advantages,
  trade-offs and their own effort.
- **Review.** Four reviewer lenses — client, developer, user, security — with
  conflicts, a debate pass, missing requirements and one consolidated
  assessment.
- **Team simulator.** The same scope, given to a team you describe: who, which
  skills, how many hours a week, how experienced. It puts every work item on a
  calendar in dependency order, shows who does what and what holds the date,
  answers "what if this person is away", and compares team sizes side by side.
  The hours are the effort panel's own, and a task nobody can do is reported
  rather than reassigned.
- **The client document.** An updated brief with acceptance criteria, questions,
  risks and the effort range; two versions (a one-to-two page client brief and
  the full scope); a two-column change log, the brief as received against the
  updated brief; export as PDF, Word or Markdown; a share link that opens the
  same document with no account.

What is deliberately not built is listed in [`docs/NOT-BUILT.md`](docs/NOT-BUILT.md),
and the interface never shows a control for it. What comes next is in
[`docs/ROADMAP.md`](docs/ROADMAP.md).

## Stack

- Front end: React 18 + Vite + Tailwind, React Flow for the graph, Recharts for
  effort. Built to static assets.
- Back end: Python, **standard library only**, as Vercel serverless functions in
  `api/`. The PDF and Word files are written by hand in `api/render.py` — no
  reportlab, no python-docx.
- Store: Postgres (Supabase, through the transaction pooler) when configured,
  SQLite otherwise. No account, no cookies: a project belongs to a browser token.
- Model: Google Gemini over a fixed fallback chain, used for exactly two jobs
  (reading a brief, writing alternatives). Every number in the product is
  computed by the deterministic engine, so the app works with no key at all.

## Run it locally

Requires Node 18+ and Python 3.10+. No key, no database and no account needed.

```bash
git clone https://github.com/Sanny1921/briefready-scope-twin.git
cd briefready-scope-twin
npm install
npm run build            # writes dist/
python3 dev.py           # http://127.0.0.1:8000
```

`dev.py` serves the built front end and the API on one port, the same shape as
the deployed app. Open http://127.0.0.1:8000 and the seeded example is already
in place.

`npm run dev` (Vite's own server) gives you the front end with hot reload but no
API; use `dev.py` when you need the real endpoints.

### Tests

```bash
python3 -m unittest discover -s tests
```

136 tests: the rule extractor, the engine and its graph, effort arithmetic, the
removal engine, alternative approaches, the reviewer lenses, the brief document
and its diff, the store (SQLite), and the API handlers end to end.

### Optional: a model key

Without a key the deterministic rule extractor answers and the interface says
so. To use the model:

```bash
export GEMINI_API_KEY=...        # first key in the chain
export GEMINI_API_KEY_2=...      # optional second key
export GROQ_API_KEY=...          # optional fallback
python3 dev.py
```

### Optional: Postgres instead of SQLite

With nothing set, the store is a SQLite file at `/tmp/briefready-round3.db`.
Point it at Postgres either with a DSN:

```bash
export DATABASE_URL='postgresql://user:password@host:6543/postgres?sslmode=require'
```

or with the Supabase parts (`SUPABASE_DB_HOST`, `SUPABASE_DB_PASSWORD`,
`SUPABASE_DB_USER`, `SUPABASE_DB_PORT`, `SUPABASE_DB_NAME`). Tables are created
on first use.

## Layout

```
api/            Python engine, extractors, model clients, one file per endpoint
src/            React app, one component per surface
src/guide/      first-visit tour, spotlight walkthrough, searchable guide
src/lib/        request helper, failure sentences, export helpers, projects
tests/          engine, store and end-to-end API tests
public/         llms.txt, llms-full.txt, AGENTS.md, openapi.json, robots, sitemap
docs/           NOT-BUILT.md and ROADMAP.md
dev.py          local server: built front end plus API on one port
```

## API

| Route | Body | Returns |
| --- | --- | --- |
| `POST /api/analyze` | `{brief}` | requirements, graph, metrics, effort, risks, questions |
| `POST /api/simulate` | `{project, change}` | Scope Twin impact, twin project, baseline fingerprint |
| `POST /api/apply` | `{twin}` | updated project and updated brief |
| `POST /api/scenarios` | `{action: save \| list \| delete \| promote \| impact \| replace \| apply}` | scenarios, or a removal report |
| `POST /api/compare` | `{scenario_ids, rate}` | two to four scenarios side by side, one named practical |
| `POST /api/advisor` | `{analysis, requirement_id}` | necessity, criticality, consequences, what to cut first |
| `POST /api/alternatives` | `{analysis, requirement_id, action}` | alternative approaches; apply or undo |
| `POST /api/personas` | `{analysis}` | four reviewer lenses, conflicts, debate, consolidated assessment |
| `POST /api/export` | `{action: build \| share \| get \| download, format}` | the document, a share link, or a PDF / DOCX / Markdown file |
| `GET /api/health` | — | status, the model chain, a worked example |

`/llms-full.txt` is the full contract — every endpoint with a real response
body, the error strings and the limits. `/openapi.json` is the same API as an
OpenAPI 3.1 document.

## Deploying

The app deploys to Vercel as a static build plus the Python functions in `api/`.
The Hobby plan allows **twelve serverless functions per deployment**, and this
repository is at exactly twelve; a new route needs to ride on an existing
function (removal, for example, rides on `/api/scenarios`). No build step beyond
`npm run build` is needed, and no environment variable is required for the app
to work.
