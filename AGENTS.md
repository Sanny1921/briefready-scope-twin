# BriefReady — notes for an agent working in this repo

Two guides live in this repository and they are not the same thing:

- **This file** — how the code is built, changed and shipped.
- **`public/AGENTS.md`** — how an outside agent drives the running app and its API. It is published at `/AGENTS.md`, so keep it accurate for strangers.

Keep this file current in the same commit as every change. A change that alters
behaviour and leaves this file stale is an unfinished change.

## Stack

- Frontend: React 18 + Vite, plain CSS in `src/index.css` and `src/shell.css`, React Flow for the graph, Recharts for the small charts.
- Backend: Python standard library only, one file per route in `api/` (Vercel serverless functions). No pip dependencies.
- Hosting: Vercel, static frontend plus the Python API on one domain.

## Layout

```
api/            Python engine, extractor, model client, one file per endpoint
src/            React app, one component per file, styles in index.css / shell.css
src/lib/        projects.js (saved projects), failures.js (error sentences)
src/guide/      the walkthrough and the written user guide: tourConfig.js (the
                ordered steps), TourContext.jsx (state, storage, targets),
                Spotlight.jsx, Tooltip.jsx, WelcomeModal.jsx, CompletionModal.jsx,
                GuidePanel.jsx, guideContent.js, guide.css
tests/          engine and API tests (python -m unittest)
public/         static assets, AGENTS.md, llms.txt, llms-full.txt, openapi.json
dev.py          local server: built frontend + API on one port
```

## Commands

```bash
npm install
npm run build                          # dist/
python3 dev.py                         # http://127.0.0.1:8000, frontend + API
python3 -m unittest discover -s tests  # engine + API tests
```

A model key in the environment enables the model pass. Without it the
deterministic extractor runs and the UI says so. The key name never appears in
the interface.

## How a change ships

- Work on a branch. Keep one preview deployment live for the owner to look at, and
  add every fix to that same preview.
- Promote the preview to production once, and only when the owner says go.
- Never merge or revert `main` without telling the owner first; another teammate
  pushes to this repository.
- If a teammate's branch conflicts with the work, say so instead of resolving it.

## The guide and the walkthrough

- `src/guide/` holds the whole onboarding layer: `tourConfig.js` (one ordered
  list of steps), `TourContext.jsx` (state, storage, target measurement),
  `Spotlight.jsx`, `Tooltip.jsx`, `WelcomeModal.jsx`, `CompletionModal.jsx`,
  `GuidePanel.jsx` (the searchable written guide) and `guide.css`.
- A step points at a real component through a `data-tour` attribute. Never
  target a CSS class or an index: the layout changes, the attributes do not.
  Adding a step means adding a `data-tour` where it belongs.
- A step can be gated with `when` (only part of the run while true) or
  `waitOn` (the tour stops and asks for the interaction that produces the
  screen, instead of inventing one). A step whose component is not there is
  skipped; there is no dummy interface and no mock result.
- The dim never takes a click. The highlighted control has to stay usable,
  because two steps wait for the user to press the real button.
- The tour never runs an analysis, a simulation or an apply. It may open or
  close a panel, scroll, and fill the change field with the example, nothing
  more.
- Progress and completion live in `localStorage` under `briefready:tour:v1`.
  The welcome appears once; `Guide` in the header reopens the panel, resumes a
  paused run or restarts it.
- `src/guide/guideContent.js` is the written guide. A section for a feature
  that is not built yet must say so.
- The welcome is first visit only. The visit is claimed in
  `localStorage["briefready:tour:v1"]` the moment the welcome is shown, so a
  reload, a second tab, finishing, skipping or exiting never brings it back;
  clearing site data makes the next visit a first visit again. Another open tab
  follows the same key through the `storage` event.
- The guide is client-only and must stay out of `index.html`. The served HTML
  keeps the full product copy in the boot block, the head keeps
  `index, follow`, and nothing in the guide sets `noindex`, hides the app with
  `aria-hidden` or marks it `inert`. A crawler that never runs JavaScript gets
  the page; one that does still finds the app text in the DOM under a
  dismissible dialog.

## Header behaviour

- Desktop: `Guide`, `Projects · N` and `New brief` sit inline in the header.
- `Guide` is the one control that is always there: it opens the user guide,
  where the tour starts, resumes or restarts. On a phone it keeps its icon.
- At 820px and below the header keeps the brand, the `SCOPE TWIN` chip and a
  burger button. The burger holds `New brief` and `Projects · N`, and closes on
  an outside tap, Escape, a choice, or when the window widens past 820px.
- There is no simulate action in the header. The change field at the bottom of
  the workspace (`#change-input` plus `Simulate impact`) is the only way to run a
  simulation, and it sits where the user writes the change.

## Starting fresh, and what is never lost

- The app always opens on a blank brief. Nothing from an earlier visit is
  restored into the working area; past work comes back only from the Projects
  list, by pressing Open.
- `New brief` is the single action that clears the working area. It asks first
  only when something not yet in Projects would be lost: typed text that has not
  been analysed, or an analysis that could not be saved. If the project in front
  of the user is already saved, it clears without a question.
- There is no `Start over` anywhere. Error panels use the same words, `New brief`,
  for the same action.

## Project history

- `src/lib/projects.js`: storage key `briefready:projects:v1`, newest first, last
  20 kept. The id is a hash of the brief, so analysing the same brief twice
  updates one entry instead of adding a second.
- `App.jsx` saves every finished analysis automatically (`stage.key === 'done'`);
  nothing to press.
- Reopening a project keeps its original saved date.
- Local only. There is no server-side store: a Vercel function has nowhere to
  keep it, so a project does not follow the user to another device.
- If the browser refuses storage, the app keeps working: the Projects panel says
  what could not be read or saved, in plain words, with a way to try again.

## Error handling standard

- `src/lib/failures.js` holds one plain sentence per failure kind; `describe(kind, error)`
  returns it, `logFailure()` sends the technical detail to the console.
- Never render an exception, stack trace, code, status number or provider name.
  Say what failed and what to do next, in one sentence.
- Every error state carries a way forward: `Try again`, `New brief`, or `Reload`.
- Panels use the shared `Failure` component: light red, readable at 390px.
  A crash is caught by `ErrorBoundary`, which keeps the frame and never shows raw text.

## Product rules that must not drift

- No model, provider or key names anywhere the user can see. The interface says
  only what work is happening.
- Nothing runs on its own: analysis and simulation fire on an explicit tap only,
  and example controls only fill inputs.
- Effort is always a range, computed by the work-item model with shared work
  counted once, and always labelled illustrative.
- English interface. One typeface, settled; do not change it.
- No invented metrics, testimonials or logos.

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
  (66vh, at least 360px), so every card is readable and none is cut.
- `Simulate a change` is the second section, in normal flow under the graph, not
  pinned to the viewport. Reaching it is a scroll, never a tap on a bar.
- `Reset view` sits in the graph toolbar row, not floating over the canvas.
