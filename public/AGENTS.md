# BriefReady for agents

BriefReady is a web app at https://briefready-scope-twin-1ccv.vercel.app/ that turns a project brief written in prose into a requirement set, a dependency graph and an impact simulation for one proposed new requirement. This file is the operating guide: what to call, what to press, what you get back, and what not to assume.

There is no login, no API key and no session. Nothing here costs money.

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

Reloading the page restores the last run from `localStorage` (`briefready:last-run:v1`), so a fresh tab is not a fresh state. "Start over" in the header clears it.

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
| 400 | Request body must be valid JSON. | Body did not parse |
| 400 | Request body must be a JSON object. | Body parsed but was an array or a scalar |
| 400 | Request body is too large. | Body over 96 KB |
| 404 | Not found | Unknown `/api/...` route |

A 500 returns `{"error": "Unexpected server error."}` and means a bug, not bad input.

## Do not

- Do not expect an analysis to exist before "Analyse brief" is pressed: no request fires on load, on focus or on refresh.
- Do not simulate twice to "check" a result. The same brief and change give the same answer; the fingerprint is there to compare.
- Do not press Apply unless a person asked for the change to be committed. Simulate is free and reversible; Apply is not.
- Do not read effort as a price or a deadline.
- Do not assume server-side history. There is none: the project lives in the browser for the UI, and in the JSON you pass to `/api/simulate` for the API.

## Where the rest is written down

- `/llms.txt` — the short version, for a reader that only wants the shape of the thing.
- `/llms-full.txt` — every field, real response bodies, limits.
- `/openapi.json` — the API as OpenAPI 3.1.
- `/api/health` — live status and a worked example.
