# BriefReady for agents

You are operating BriefReady, a web app that turns a project brief into requirements, a dependency graph and an impact simulation. Follow these steps in order. Do not skip a step and do not assume a result you have not read.

## Rules

1. Nothing happens without an explicit action. No request fires on page load, on focus or on refresh. Do not expect an analysis to exist before you press "Analyse brief", and do not expect a simulation before you press "Simulate impact".
2. One press, one run. Pressing "Analyse brief" starts one analysis; pressing "Simulate impact" starts one simulation.
3. The simulation never changes the baseline. Only "Apply to project" (then "Confirm apply") changes it, and the baseline fingerprint changes with it.
4. Effort figures are illustrative ranges in engineering hours, not commitments.

## Steps

1. Open `/`. The brief box is empty.
2. Fill the brief box (`#brief-input`) with the project brief, or press "Use example brief" to load a worked example.
3. Press "Analyse brief" and wait. The requirement list, the dependency graph and the inspector appear.
4. Read the requirements: each is Confirmed, Unclear or Missing, with the evidence quote and its assumptions. The rail lists them as R1..Rn.
5. Read the graph: an arrow points from a prerequisite to the requirement that needs it. The status chips above the graph show one status at a time. Selecting a card highlights its links.
6. Add one new requirement in the field below the graph (`#change-input`). "Try one" offers three examples and only fills the field.
7. Press "Simulate impact" and read the impact report: affected requirements, new links, new requirements, effort before and after with the delta, new risks and open decisions. Requirements already in the brief are listed as already in the brief and are not added again.
8. Press "Apply to project", then "Confirm apply" to merge the change, or "Discard simulation" to leave the project as it was. The rail shows the previous baseline fingerprint after an apply.

## API

- POST /api/analyze {"brief": "<text>"} -> project, graph, metrics, effort, fingerprint
- POST /api/simulate {"project": <project>, "change": "<one requirement>"} -> impact, twin, twin_fingerprint, baseline_unchanged
- POST /api/apply {"twin": <twin>} -> project, fingerprint, brief
- GET /api/health -> service status

All endpoints are same-origin, accept JSON and return JSON. They keep no state between calls.

## Where the rest is written down

- `/llms.txt` - the same facts in plain text, for a reader that wants the data shapes.
- Press `/` in the app (or the ? control on a phone) for a short list of what the current screen can do.
