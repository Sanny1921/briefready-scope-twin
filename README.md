# BriefReady — Scope Twin

Requirement intelligence and change-impact simulation for project briefs.
Built for **CodeWarriors India 2026** by **Team POINTLESS.EXE**.

Paste a project brief. BriefReady turns it into structured requirements marked
**Confirmed / Unclear / Missing** with evidence, assumptions and confidence,
links them into a dependency graph, and then simulates **one new requirement**
in an isolated copy — showing the requirements it drags in, the dependencies it
adds, the existing items it touches, an effort range and the new risks — without
modifying the original brief. Apply or discard.

## What is built

1. Brief → requirements, each with category, status, evidence quote, assumptions and confidence.
2. Dependency graph over those requirements (directed, cycle-checked).
3. Scope Twin: add one requirement → requested requirement, proposed downstream requirements, dependency delta, affected existing items, effort delta (shared work counted once), new risks, unresolved decisions.
4. Apply → updated project and updated brief with clarification questions. Discard → baseline unchanged.
5. One seeded example that works end to end with no setup: the e-commerce brief, then "subscription payments with recurring billing".
6. **The model on a leash** (improvement 1). The model is pinned to one supported model with a fixed fallback list, answers against a strict schema, and gets exactly one repair attempt. A per-line confidence floor sends anything doubtful back to the rule path. Every requirement records which fields the reader decided and which the engine computed, and the Inspector shows that split as two boxes, line by line. `/api/health` returns the extraction audit.
7. **Scenario history and comparison** (improvement 2). Projects and scenarios live in a real store (Supabase Postgres, with SQLite as the fallback so the app runs with no database). A simulation can be saved under a name, several can be compared side by side on requirements, links, effort delta, risks and open decisions, and one can be promoted to the working plan.
8. **The exported brief** (improvement 3). One page for the client: the scope grouped by what the brief said, plain acceptance criteria per requirement, one numbered question list, the risks, the effort range, and a diff that names what came from the brief and what we had to assume. It leaves as a PDF (through the browser's own print path, one clean set of pages), a Word document, Markdown, or a link at `/s/<id>` that opens the same document with no account.
9. **The requirement advisor**. On any requirement: is it actually needed (with reasons), how critical it is on a business axis and a technical axis, what removing it costs (computed by re-running the engine without it: effort saved, links lost, what breaks, risks introduced), the narrower version to keep if scope has to shrink, and a curated library of alternatives across six categories, each with advantages, disadvantages, a privacy line, a trade-off and a cost from its own work items.

Declared out, in the app and in the submission in the same words: alternatives
are curated for six categories (Authentication, Payments, Content & Pages, Admin
& Back Office, Reporting & Analytics, Notifications). Other categories show no
alternatives rather than a generated guess. There is no multi-user workspace,
no billing, no document signing and no mobile app. `docs/NOT-BUILT.md` keeps the
list and the reason for each line.

## How it works

- **AI (Google Gemini)** does exactly one job: read the brief, extract requirements, classify ambiguity, quote evidence. If the key is missing or the call fails, a deterministic rule-based extractor takes over and the UI says which one ran.
- **Deterministic Python** does everything else: dependency rules, graph traversal, cycle detection, change detection, impact propagation, effort (work items shared across requirements are counted once), risk rules and clarification questions. Same brief in, same result out.
- Effort numbers are **illustrative** engineering-hour ranges, labelled as such everywhere.

## Stack

- Frontend: React + Vite + Tailwind CSS + React Flow + Recharts
- Backend: Python (stdlib only) as Vercel serverless functions in `api/`
- Hosting: Vercel (static frontend + Python API on one domain)

## API

| Route | Body | Returns |
| --- | --- | --- |
| `POST /api/analyze` | `{brief}` | requirements, graph, metrics, effort, risks, questions |
| `POST /api/simulate` | `{project, change}` | Scope Twin impact, twin project, baseline fingerprint |
| `POST /api/apply` | `{twin}` | updated project + updated brief |
| `POST /api/projects` | `{action, owner_token, analysis, project_id}` | save, list or fetch a project |
| `POST /api/scenarios` | `{action, project_id, name, snapshot, impact, scenario_id}` | save, list, delete, promote or record decisions |
| `POST /api/compare` | `{scenario_ids: [..]}` | two to four scenarios side by side |
| `POST /api/export` | `{action: "build"\|"share"\|"get", analysis, project, baseline_requirements, share_id}` | the client brief, a share link, or a shared brief |
| `POST /api/advisor` | `{analysis, project, requirement_id}` | necessity, criticality, removal consequences, alternatives |
| `GET /api/health` | — | service status, whether Gemini is configured, extraction audit |

## Where the data lives

Projects, scenarios, decisions and shared briefs go to Postgres (Supabase) when
it is configured, and to a local SQLite file when it is not, so the app runs and
the tests pass on a machine with no database and no secrets. The connection is
assembled at runtime from `SUPABASE_DB_HOST`, `SUPABASE_DB_PORT`,
`SUPABASE_DB_USER`, `SUPABASE_DB_NAME` and `SUPABASE_DB_PASSWORD` (or a single
`DATABASE_URL`). No credential is written to a file or a log, and a project is
keyed to a browser token, never to an email address.

## For agents, crawlers and search engines

The app is meant to be readable by a machine without a click:

| Path | What it is |
| --- | --- |
| `/llms.txt` | The short guide: what BriefReady does, the API at a glance, the rules it holds to. |
| `/llms-full.txt` | The full contract: every endpoint with a real response body, every field, the error strings, the limits. |
| `/AGENTS.md` | Step-by-step instructions for an agent driving the app or the API. |
| `/openapi.json` | The same API as an OpenAPI 3.1 document. |
| `/robots.txt`, `/sitemap.xml` | Crawler policy (everything public is allowed, AI crawlers included) and the sitemap. |
| `/api/health` | Live status plus a worked example brief and change. |

`index.html` carries the product description, the Open Graph and Twitter cards, a
JSON-LD `WebApplication` block and a readable first paint, so a reader that never
runs JavaScript still gets the page. React replaces it on mount.

The onboarding layer lives in `src/guide/`: a first-visit welcome, a spotlight
walkthrough over the real controls, a completion modal and a searchable user
guide behind the header's `Guide` button. It is client-only, needs no backend
and is remembered in `localStorage` under `briefready:tour:v1`.

## Run locally

```bash
npm install
npm run build
python3 dev.py            # http://127.0.0.1:8000  (frontend + API on one port)
python3 -m pytest -q      # engine, store, export, advisor and end-to-end API tests
```

Set `GEMINI_API_KEY_1` (and optionally `GEMINI_API_KEY_2` as the second key) to
use Gemini extraction. Without it the app runs on the rule-based extractor and
says so on screen and in `/api/health`.

## Layout

```
api/            Python engine, extractor, Gemini client, one file per endpoint
src/            React app, one component per file
src/guide/      first-visit tour, spotlight and tooltip, welcome and completion
                modals, and the searchable user guide (tourConfig.js is the step list)
tests/          engine, store, export, advisor and API tests
docs/           roadmap, the declared-out list, and the decisions behind them
dev.py          local server (built frontend + API)
```
