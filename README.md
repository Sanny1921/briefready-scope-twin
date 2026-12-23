# BriefReady — Scope Twin

Requirement intelligence and change-impact simulation for project briefs.
Built for **CodeWarriors India 2026** by **Team POINTLESS.EXE**.

Paste a project brief. BriefReady turns it into structured requirements marked
**Confirmed / Unclear / Missing** with evidence, assumptions and confidence,
links them into a dependency graph, and then simulates **one new requirement**
in an isolated copy — showing the requirements it drags in, the dependencies it
adds, the existing items it touches, an effort range and the new risks — without
modifying the original brief. Apply or discard.

## What is built (MVP scope)

1. Brief → requirements, each with category, status, evidence quote, assumptions and confidence.
2. Dependency graph over those requirements (directed, cycle-checked).
3. Scope Twin: add one requirement → requested requirement, proposed downstream requirements, dependency delta, affected existing items, effort delta (shared work counted once), new risks, unresolved decisions.
4. Apply → updated project and updated brief with clarification questions. Discard → baseline unchanged.
5. A deliverables checklist: every work item the scope implies, grouped by the requirement that asks for it, with the unclear and missing requirements listed as what to settle before you commit.
6. Opens on a blank brief. One click fills the example brief; nothing is analysed until you press Analyse, and one tap runs one analysis.
7. Every analysed brief is saved in the browser on this device and reopens from Projects. Nothing is stored on a server.

Deck-only and deliberately **not** built: scenario history, multi-project
workspaces, scenario comparison, acceptance criteria and the full roadmap. Nothing in the UI claims
they exist.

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
| `GET /api/health` | — | service status, whether Gemini is configured |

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

## Run locally

```bash
npm install
npm run build
python3 dev.py            # http://127.0.0.1:8000  (frontend + API on one port)
python3 -m unittest discover -s tests   # engine + end-to-end API tests
```

Set `GEMINI_API_KEY` in the environment to use Gemini extraction. Without it the
app runs on the rule-based extractor.

## Layout

```
api/            Python engine, extractor, Gemini client, one file per endpoint
src/            React app, one component per file
tests/          engine and API tests
dev.py          local server (built frontend + API)
```
