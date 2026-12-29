# BriefReady for agents

BriefReady is a web app at https://briefready-scope-twin-1ccv.vercel.app/ that turns a project brief written in prose into a requirement set, a dependency graph and an impact simulation for one proposed new requirement. This file is the operating guide: what to call, what to press, what you get back, and what not to assume.

There is no login, no API key and no session. Nothing here costs money.

## The on-screen guide

A first visit opens a welcome dialog over the app, and the header's `Guide`
button opens the written user guide and the walkthrough. None of it changes the
API, the analysis or the stored projects.

- If a dialog is in the way of a click, press `Explore on My Own` or `Escape`.
- To start a browser already past it, set `localStorage["briefready:tour:v1"]`
  to `{"visited":true,"completed":true,"step":0}` before loading the page.
- The guide is client-only: a plain HTTP fetch of the page returns the full
  product copy in the boot block, and nothing about the guide sets `noindex`.

## Fast path: use the API, not the screen

If you can make HTTP requests, skip the interface. Three calls do the whole job, and each one is stateless.

```bash
BASE=https://briefready-scope-twin-1ccv.vercel.app

# 0. A worked example brief and change, plus service status.
curl -sS $BASE/api/health | jq '.example'

# 1. Analyse. Keep the whole response: the next call needs `.project` from it.
curl -sS -X POST $BASE/api/analyze \
  -H 'Content-Type: application/json' \
  -d '{"brief": "We run a small bakery. Customers should be able to see our cakes, add them to a basket and order for pickup. People should be able to make an account and see past orders. Please share a timeline and a price."}' \
  > /tmp/analysis.json

jq '{fingerprint, engine: .engine.label, metrics, requirements: [.project.requirements[] | {id, title, status, depends_on}]}' /tmp/analysis.json

# 2. Simulate one new requirement. The baseline is never modified.
jq -c '{project: .project, change: "Customers should be able to pay online before pickup"}' /tmp/analysis.json \
  | curl -sS -X POST $BASE/api/simulate -H 'Content-Type: application/json' -d @- > /tmp/sim.json

jq '{baseline_unchanged, duplicates: .impact.duplicates, affected: [.impact.existing_affected[].id], new: [.impact.proposed_requirements[].id], delta: .impact.effort.delta, risks: [.impact.risks[].title]}' /tmp/sim.json

# 3. Apply only if a person asked for it. This is the only call that changes the project.
jq -c '{twin: .twin}' /tmp/sim.json \
  | curl -sS -X POST $BASE/api/apply -H 'Content-Type: application/json' -d @- | jq '{fingerprint, requirements: [.project.requirements[].id]}'
```

A fourth call is optional and reads only: what else would deliver one requirement's outcome.

```bash
# 4. Alternative approaches for one requirement. Nothing changes until an apply.
jq -c '{analysis: {project: .project, effort: .effort, metrics: .metrics, fingerprint: .fingerprint},
        requirement_id: "R4"}' /tmp/analysis.json \
  | curl -sS -X POST $BASE/api/alternatives -H 'Content-Type: application/json' -d @- > /tmp/alt.json

jq '{current: .current.name, options: [.alternatives[] | {name, effort, delta}]}' /tmp/alt.json
```

Applying one is a second call, and it is the only one that writes: send `"action": "apply"` with one `alternative` from that response, and the reply carries the recomputed project, effort range, dependency links and a `change` account. `"action": "undo"` puts the previous approach back.

A fifth call takes something out instead of adding it, and reads only until an
apply.

```bash
# 5. What removing one requirement (or one dependency link) would cause.
jq -c '{action: "impact",
        analysis: {project: .project, effort: .effort, metrics: .metrics, risks: .risks,
                   decisions: .decisions, fingerprint: .fingerprint},
        item: {kind: "requirement", requirement_id: "R3"},
        rate: 1200}' /tmp/analysis.json \
  | curl -sS -X POST $BASE/api/remove -H 'Content-Type: application/json' -d @- > /tmp/remove.json

jq '{saved: .impact.effort.saved, breaks: [.impact.breaks[].title], links: .impact.links, plan: .impact.plan}' /tmp/remove.json
```

`item` is one requirement (`{"kind": "requirement", "requirement_id": "R3"}`) or
one link (`{"kind": "dependency", "from": "R3", "to": "R2"}`). `"action": "replace"`
asks what could take its place (2-3 options with what each keeps, gives up and
its hours); `"action": "apply"` returns the project with the removal written in
plus a `scenario` to save. An apply changes nothing on its own: it builds a
project and a scenario for the caller.

A sixth call is the team simulator: the same scope, a team you describe, and a
calendar. It reads only; nothing about the project changes.

```bash
# 6. Who does what, and when it finishes.
jq -c '{action: "team-plan", start_date: "2026-12-29",
        requirements: [.project.requirements[] | {id, title, category, status, depends_on, work_items}],
        team: [{id: "D1", name: "Ana", level: "senior", hours_per_week: 40,
                skills: ["backend", "data", "devops"]},
               {id: "D2", name: "Bo", level: "mid", hours_per_week: 40,
                skills: ["frontend", "content"]}]}' /tmp/analysis.json \
  | curl -sS -X POST $BASE/api/team -H 'Content-Type: application/json' -d @- > /tmp/team.json

jq '{finishes: .schedule.finish_date, days: .schedule.working_days, tasks: (.schedule.tasks | length),
     unscheduled: [.schedule.unassigned[].label], holding: [.schedule.bottlenecks[].title]}' /tmp/team.json
```

`action` is `team-presets` (ready-made teams of one to four developers whose
skills fit this scope), `team-plan` (the default: one team, one schedule) or
`team-compare` (up to six configurations side by side). `skills` are the
disciplines `team-presets` returns. Add `"away": {"dev_id": "D1",
"whole_project": true}` or `{"dev_id": "D1", "from_day": 2, "days": 5}` to ask
what changes without that person; the answer arrives in `away` next to the
unchanged baseline in `schedule`. Every hour comes from the effort engine's own
work items, and a task nobody on the team can do is returned in
`schedule.unassigned` with a reason instead of being assigned to someone.

`/llms-full.txt` has every field, a real response body for each endpoint, and the error strings. `/openapi.json` is the same contract as OpenAPI 3.1.

## If you are driving the screen

The app is client-rendered React. The HTML already carries a short description before the app mounts, but the controls only exist after JavaScript runs, so wait for `#brief-input` before acting.

1. **Paste the brief.** Fill the textarea `#brief-input` (empty on a fresh visit) and press the button named "Analyse brief". It stays disabled below 12 characters. "Use example brief" fills a worked bakery brief if you want a known-good input.
2. **Wait for the run to finish.** The status line narrates real steps: "Reading the brief", then the model pass, then "Creating your draft", then "Your analysis is complete…". Without a model key it ends with "Analysis ready from the rules pass. The model was not available." That is a normal, complete result, not an error. The run makes three `POST /api/analyze` calls (`mode: rules`, `mode: ai`, `mode: engine`), so allow a few seconds and do not press again while it is running.
3. **Read the requirements.** Step 2 lists each requirement as `R1`, `R2`, … with a status of Confirmed, Unclear or Missing, a confidence score, the evidence quote and any assumptions. Selecting one opens the inspector with its detail.
4. **Read the graph.** Step 3 draws one card per requirement. An arrow points from a prerequisite to the requirement that needs it. The chips above the graph (`All`, `Confirmed`, `Unclear`, `Missing`, `Proposed`) show one status at a time. Selecting a card highlights its links. On a phone the graph pans and pinches, with a reset control.
5. **Add one requirement.** The field `#change-input` opens with a real requirement already in it ("Customers should be able to pay online before pickup"), so you can simulate immediately. "Try one" offers two alternates and only fills the field. "Simulate impact" stays disabled below 4 characters; Enter in the field runs it too. The header's "Simulate a change" only moves focus to this field.
6. **Read the impact.** The report gives the requested requirement, the proposed downstream requirements, the dependencies added, the existing requirements affected, the effort before and after with the delta, new risks and open decisions. A requirement that already exists is listed under "Already in the brief" and is not added again.
7. **Apply or discard.** "Apply to project" then "Confirm apply" merges the twin into the working project and gives it a new fingerprint; the rail then shows the previous baseline. "Discard simulation" leaves the project exactly as it was.

The page always opens on a blank brief. Nothing from an earlier visit is loaded into the working area.

The header keeps the actions together. On a desktop `Projects`, `New brief` and `Simulate a change` sit inline; at 820px and below only `Simulate a change` and a burger button remain, and the burger holds `New brief` and `Projects`. `New brief` clears the working area and asks first only when typed text has not been analysed yet.

## Saved projects

Every finished analysis is saved in the browser under `briefready:projects:v1`: the brief, the requirements with their statuses, the effort range and the date. The last 20 are kept, newest first. The Projects list shows each one as a title, a date, a requirement count, the effort range and a one-line summary; **Open** restores it exactly and the app carries on from there, and **Delete** asks before removing it.

This is browser storage only. Nothing is sent to a server, so a saved project does not follow the user to another device or browser, and clearing site data removes it. If the browser refuses storage, the analysis still works and the Projects panel says what could not be read or saved.

## What you get back

- `status` is one of `confirmed`, `unclear`, `missing` (and `proposed` for requirements BriefReady suggests rather than reads).
- `depends_on` holds the ids of prerequisites. Graph edges are `{from, to, reason}`, `from` being the prerequisite.
- `fingerprint` is a short hash of the project; it changes when the project changes.
- `effort` is an illustrative range in engineering hours with a `lines` breakdown. Shared work is counted once. It is not a quote.
- `engine.name` is `rules` or `ai` and says which extractor produced the requirements.

## Errors you can expect

Every error is JSON: `{"error": "<message>"}` with status 400, or 404 for an unknown route.

| Status | Message | Cause |
| --- | --- | --- |
| 400 | The brief is too short to analyse. Paste at least one sentence. | Brief under 12 characters (a GET to `/api/analyze` lands here too) |
| 400 | Describe the requirement you want to add. | Change under 4 characters, or one the classifier could not read |
| 400 | Analyse a brief before simulating a change. | No `project.requirements` in the simulate body |
| 400 | Nothing to apply. | No `twin.requirements` in the apply body |
| 400 | No requirement with that id. | `/api/alternatives` asked about a requirement the project does not hold |
| 400 | The alternative analysis could not run for this requirement just now. Try again in a moment. | Every model in the chain failed |
| 400 | The model answered, but the alternatives did not hold up: ... Try again. | The answer broke the contract twice; no alternatives are returned |
| 400 | That is not something this panel can remove. | `/api/remove` was asked for a kind other than `requirement` or `dependency` |
| 400 | Those two requirements are not linked in this project. | The link asked about is not in `depends_on` |
| 400 | It is the only requirement in the plan, so removing it would leave nothing to estimate. | Removing the last requirement |
| 400 | The model answered, but the replacements did not hold up: ... Try again. | A replacement answer broke the contract twice |
| 400 | Request body must be valid JSON. | Body did not parse |
| 400 | Request body must be a JSON object. | Body parsed but was an array or a scalar |
| 400 | Request body is too large. | Body over 96 KB |
| 404 | Not found | Unknown `/api/...` route |

A 500 returns `{"error": "Unexpected server error."}` and means a bug, not bad input.

## Do not

- Do not expect an analysis to exist before "Analyse brief" is pressed: no request fires on load, on focus or on refresh.
- Do not simulate twice to "check" a result. The same brief and change give the same answer; the fingerprint is there to compare.
- Do not press Apply unless a person asked for the change to be committed. Simulate is free and reversible; Apply is not. The same goes for `action: "apply"` on `/api/alternatives`.
- Do not expect alternatives to be cached or repeatable: they are written by a model for this project on this call, and a second call may word them differently. The apply and undo that follow are deterministic.
- Do not read effort as a price or a deadline.
- Do not assume server-side history. There is none: saved projects live in the browser's `localStorage` for the UI, and in the JSON you pass to `/api/simulate` for the API.

## Where the rest is written down

- `/llms.txt` — the short version, for a reader that only wants the shape of the thing.
- `/llms-full.txt` — every field, real response bodies, limits.
- `/openapi.json` — the API as OpenAPI 3.1.
- `/api/health` — live status and a worked example.

## The simulate section and the cost line

- The change field opens empty. Its placeholder is "Describe one new requirement
  the brief does not cover...", and nothing is prefilled, so nothing can run by
  accident.
- `Try one` suggestions come from the analysed brief: the analyse response carries
  `suggestions`, three additions chosen from the categories the brief produced
  (`api/engine.py`, `change_suggestions`). They only fill the field.
- The section has its own heading, `Simulate a change`, and one line saying what
  it does. It sits at the bottom of the stage on a solid surface with its own
  stacking context, so the graph never shows through it.
- The selected-requirement and impact chip lives in the stage head, next to the
  graph title, never over the graph controls. It appears only when the inspector
  is closed.
- Under the effort figure the rail shows an estimated cost: hours x a rate the
  owner sets (default 1200 per hour, stored in localStorage as
  `briefready-rate`). The number is only ever that product, and the rate is
  editable next to it.


## Layout on a phone

- The page scrolls. The graph is the first section and keeps its own height
  (min(62vh, 520px), at least 340px), so every card is readable and none is cut.
- The canvas opens at 0.8 zoom at the top of the flow and is panned across;
  `Fit view` in the graph toolbar returns it there.
- `Simulate a change` is the second section, in normal flow under the graph, not
  pinned to the viewport. Reaching it is a scroll, never a tap on a bar.
- `Fit view`, `Auto layout` and fullscreen sit in the graph toolbar row, not
  floating over the canvas.
