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
                (removal.py: taking one scope item out; remove.py: its route;
                teamplan.py: the team simulator's scheduler, on /api/team)
src/            React app, one component per file, styles in index.css / shell.css
src/lib/        projects.js (saved projects), failures.js (error sentences)
src/team.css    the team simulator's stylesheet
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

## The team simulator

- `api/teamplan.py` is the whole engine: it takes the requirements (with their
  work items), rebuilds the effort lines with `engine.compute_effort`, and
  schedules them. One task per work item, so the hours on the calendar are the
  hours in the effort panel, shared work counted once.
- The method is list scheduling, not an optimiser: dependency order, longest
  first, each task to the eligible developer who finishes it earliest. Ties go
  to the developer carrying fewer hours, then to the lower id, so the same
  scope and team always give the same calendar.
- Eligibility is a skill match on the work item's discipline
  (`WORK_DISCIPLINE`). A task with no eligible developer is returned in
  `unassigned` with a reason and the dependent tasks in `blocked`; the schedule
  then reports `complete: false` and the panel says there is no date to promise
  instead of showing one.
- A working day is `hours_per_week / 5`; weekends are skipped; a junior takes
  1.3x the hours, a senior 0.85x. Those constants are printed in the panel under
  "How these dates are worked out", because they move the answer.
- The panel is `src/components/TeamSimulator.jsx` in a `Sheet`, opened from the
  overflow menu as `Team simulator`. It reads the project and changes nothing
  in it: no requirement, status, effort or scenario is written.
- `/api/team` is a rewrite to `/api/scenarios` in `vercel.json`, and
  `service.team_plan` rides the `scenarios` branch with a `team-*` verb. The
  hosting plan allows twelve serverless functions and the repository has twelve,
  so a new endpoint would be a thirteenth. Keep it that way: add the verb, not
  the file.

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
  that is not built yet must say so. Every sentence names a control that exists,
  in the words on the screen: a line about a menu entry that was moved or removed
  is a bug, not a rough edge.
- The guide has one entry point: the Guide button in the top navigation
  (`GuideButton`, `data-tour="help"`). It is not repeated in the overflow menu.
  Share in the header is the only way to export; the menu carries no export
  entry either.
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

## Layout and header behaviour

- The workspace is graph-first. One column of fixed bands: a 64px navigation
  bar, a 56px horizontal workflow stepper (`WorkflowStepper`), then the working
  area. There is no left sidebar.
- The working area is the graph card (`DependencyGraph`, bare) with the
  inspector beside it (`RequirementInspector`, about 28% of the width), and the
  simulation in one command bar (`SimulationCommandBar`) under the graph.
- The requirements list lives in a drawer the graph toolbar opens
  (`RequirementsDrawer`). It floats over the canvas, so opening it never
  re-lays out the graph. It keeps its own search and status filter, and a row
  selects the same requirement the canvas and the inspector use.
- The inspector folds to a 46px rail with the `s-insp-expand` button and comes
  back the same way. Its content is the same three states as before: the
  project overview, one requirement, or the simulation panel.
- Desktop: `Guide`, `Projects · N`, the overflow menu and the orange
  `Simulate change` sit in the navigation. `Guide` is the one control that is
  always there: it opens the user guide, where the tour starts, resumes or
  restarts. On a phone it keeps its icon.
- Everything secondary (user guide, add-ons, simulation report, updated brief,
  new brief) lives in the overflow menu; the `Projects` control opens the saved
  projects, newest first.
- `Simulate change` is navigation, not a simulation: it scrolls to the change
  field and focuses it. Nothing runs from the navigation. The change field plus
  `Simulate impact` is still the only way to run a simulation, and it sits where
  the user writes the change.
- At 820px and below the navigation keeps the brand, the project name and icons;
  the stepper scrolls sideways and shows only the active step's label.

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
- `Failure` takes `sentence`, not `message`, and a caller that passes the wrong
  prop renders a title over an empty paragraph. Every panel names the action that
  failed in the title and explains it in the sentence.

## Product rules that must not drift

- No model, provider or key names anywhere the user can see. The interface says
  only what work is happening.
- Nothing runs on its own: analysis and simulation fire on an explicit tap only,
  and example controls only fill inputs.
- Effort is always a range, computed by the work-item model with shared work
  counted once, and always labelled illustrative.
- English interface. One typeface, settled; do not change it.
- No invented metrics, testimonials or logos.

## Alternative approaches ("Could this be done another way?")

- Two halves, two modules. `api/advise.py` answers is-it-needed, how-critical and what-removal-saves, all deterministic. `api/altways.py` answers what else would deliver the outcome, and that half is a model call.
- There is no library of canned alternatives in the repository, and there must never be one again. A list kept in the code is a list for the category, not for this project; it cannot know that this client's search is the one they want to settle later. `propose()` sends the brief, the requirement's own words, evidence and assumptions, its work items, its links, its siblings and the plan's status mix, and refuses to answer when the model cannot: a 400 with one sentence, never a stand-in list.
- `ALTERNATIVE_SCHEMA` plus `problems()`/`clean()` is the contract: 2 or 3 alternatives, a name, an implementation, at least 2 advantages, at least 2 trade-offs, whole-hour effort and four impact sentences. A broken answer goes back to the same model once with the problems listed, exactly like `leash.py` does for extraction. A second failure is an error.
- `providers.ask()` is the one way to ask the chain anything that is not requirement extraction. It walks the same steps, honours the same cooldowns and the same deadline, and returns the raw text; the caller validates.
- Applying is arithmetic and never calls a model. `apply()` replaces the line's work items with one item named after the approach (hours = the middle of its range), recomputes the line's effort with `engine.requirement_effort`, re-runs `engine.apply_dependencies`, and rebuilds the whole analysis with `engine.rebuild` - the same envelope `/api/analyze` returns. `undo()` pops one step and restores the work items, effort and approach exactly.
- The earlier approach lives on the requirement under `approach_history`, newest last. The original is never lost, a second apply keeps both steps, and `project_fingerprint` includes the applied approach name so the baseline in the header moves when the plan really changes.
- The screen: `Advisor.jsx` shows the current approach, a comparison table, one expandable card per alternative and an "Apply this approach" button; `App.jsx` merges the returned analysis back with `mergeAnalysis`. Nothing on the panel changes the project except that one button, and its caption says so.
- The two loads are separate on purpose: the model's half has its own loading line ("Analyzing alternative approaches..."), its own failure panel and its own Try again, and the arithmetic half is not held up by it.

## Taking something out of the scope ("Take something out")

- The other way to make a scenario, inside the Scenarios sheet: pick a
  requirement or a dependency link, see what removing it would cause, see what
  could take its place, then keep it. `src/components/RemovalLab.jsx` is the
  panel, `api/removal.py` is the engine, `api/remove.py` is the route
  (`POST /api/remove`).
- Two kinds only, and that is deliberate. A requirement and a dependency link
  are real fields of the project, so a removal survives a save and moves
  `project_fingerprint`. An open decision is derived from its requirement's
  category and comes back the moment the project is rebuilt; an assumption is
  not part of the fingerprint. A scenario built on either would compare as
  identical to the plan it came from, which is worse than not offering it.
- `impact()` is arithmetic on two real runs: the project is rebuilt without the
  item (only that item changes - the rest keeps its links, so an earlier link
  removal is not silently restored), and every number is the difference. It
  returns the hours saved, the cost at the caller's rate, the links lost, what
  is left without its prerequisite, the risks and decisions that move, the
  seven numbers the comparison uses for the plan now and without it, and a
  `cannot_know` list the panel prints under "What this cannot tell you".
- `replacements()` is a model call with this brief and this plan, held to
  `REPLACEMENT_SCHEMA`: 2-3 replacements, a name, how it works, at least two
  lines on what it keeps and two on what it gives up, whole hours (0 is allowed
  for a stand-in that needs no build). One repair attempt, then an error. There
  is no canned list in the repository, for the same reason `altways.py` has none.
- `apply()` writes the removal (and a chosen replacement, as a proposed line
  with its own work item) and returns the analysis envelope plus `scenario`,
  whose `impact` carries the fields the comparison already reads
  (`effort.before/after/delta`, `dependency_count`, `risks`, `decisions`). It
  never calls a model and never touches the working project: the panel saves the
  scenario through the same `cloudSaveScenario` the simulate flow uses.
- A replacement is written as a `proposed` line with no dependency links yet, so
  it cannot break anything on the way in, and its work item is named after it.

## The exported document

- One document, four ways out. `api/briefdoc.py` `build()` produces the document
  (title, scope groups, questions, risks, diff, effort); everything else renders
  that same object, so the screen, the files and the shared page cannot drift.
- `api/render.py` typesets it twice, standard library only: `pdf_bytes()` builds
  a PDF by hand (A4, margins, running footer with page number and baseline
  fingerprint, no orphaned headings), `docx_bytes()` writes a real OOXML zip with
  named paragraph styles and a footer whose PAGE/NUMPAGES fields Word updates.
  Never ship HTML renamed to `.doc`, and never print the screen to make the PDF:
  the print stylesheet cannot number pages or repeat a footer.
- `POST /api/export` with `action: "download"` and `format: "pdf" | "docx"`
  returns `{filename, mime, base64, bytes}`. The browser decodes the base64 into
  a Blob and saves it (`downloadBriefFile` in `src/lib/exportbrief.js`).
- Both versions download. They do not share a shape: the full scope carries
  `scope`, the client brief carries `build` and `variant: "short"`.
  `service.usable_document()` is the one test for "this is a document, typeset
  it", and it has to accept both, because the sheet and the share page send the
  document they already hold and no analysis. A guard that only looked for
  `scope` sent every client-brief download back through `build_export`, which
  then failed with "analyse a brief first" on a page that had already been
  analysed.
- Markdown comes from `to_markdown()` on the same document: title block, one
  metadata line, one section per group, one block per requirement.
- The date on the document is the reader's date: the client sends `prepared_at`
  in its own timezone, and the server uses it instead of its UTC date.
- The brief document's markup (`bd-*` classes in `BriefDocument.jsx`) is styled
  in `src/index.css`, shared by the export sheet and the page behind a share
  link. A share link is `/s/<id>`, routed in `src/main.jsx` to `SharedBrief` so
  the recipient opens the brief itself and not the app.

## The client brief (the short version)

- A client reads one page, maybe two. `variant: "short"` asks for that version:
  `briefdoc.build_short()` selects from the same `build()` output, so the two
  versions cannot disagree. It never invents a line the full document does not
  have; it chooses, orders and caps.
- The caps are the promise, and they live in `api/briefdoc.py`: at most 9 rows
  under `What we will build`, 6 questions with the remainder counted, 3 risks by
  severity. `render.page_count()` measures the real A4 page count on the file
  the download produces, and the app shows that number instead of a guess; a test
  holds it at two pages or fewer.
- Settled requirements lead the short brief. A brief that settles nothing gets
  the proposal under `What we propose to build` and a line saying so, because a
  page that is honest about being a proposal is still a page a client can answer.
- `POST /api/export` takes `variant: "short" | "full"` on `build`, `share` and
  `download`. A shared document stores its own variant, so the link, the PDF and
  the Word file a client opens are the same version that was sent.

## Where sharing lives

- Sharing is a place in the app, not a hidden menu entry. After an analysis the
  navigation carries one `Share` control, and the fifth workflow step is named
  `Share`. The overflow menu does not repeat it: one entry, one sheet.
- That control opens the export sheet, and the sheet opens on the share block: version
  switch, then `Send it to the client`, then the file row, then the preview. The
  link is created there and copied there; the files sit one row below it.
- A failure belongs to the action that produced it. `ExportBrief` holds one
  failure with the action's name in it (`share`, `pdf`, `docx`, `brief`),
  renders it under the row that failed, gives it that action's title and
  sentence, and offers the same action as `Try again`. A failed link never
  appears under the file row, and a failed file never appears under a link that
  works: the panel says so in words ("The link above still works.").
- The clipboard is not an error path. A browser that refuses
  `navigator.clipboard.writeText` leaves the link on screen and selected, and
  the sheet says copying was not allowed and which keystroke copies it. Only a
  call that really failed raises the red panel.

## Buttons

- One system, in `src/shell.css` (`.s-btn`) and `src/index.css` (`.btn`). A
  control is `min-height`, never a fixed `height`, so a label can never be
  clipped; padding is on the control, so text never sits on the border; labels
  are `nowrap`; the shape follows the size (`--btn-h`, `--btn-pad`,
  `--btn-radius`), and an icon-only control is a real square (`.s-btn-icon`).
- `s-btn-sm` is the compact row variant. Adding a button means using these
  classes; a new bespoke button style is how the overflow came back last time.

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

## The canvas

- The layout is computed from the graph every render (`layoutGraph`), so Auto
  layout is a recompute plus a fit, never a hand-placed diagram.
  `layoutGraphVertical` (one column of full-width cards) is still in the file
  but not used: a phone renders the flow below, not a column.
- One view rule (`applyViewRef`) serves the first paint, a resize, fullscreen
  and Auto layout: fit when the fit is at least 0.62, otherwise open at 0.62
  and pan, anchored on the first column. Fit view itself still fits every node.
- At 820px and below - the shell's phone breakpoint - the canvas is the one it
  was before the graph-first redesign: the same left-to-right flow, opened at
  0.8 zoom at the top of the picture and panned across, with long links on the
  lanes above and below the cards and the cross grid behind them. The phone
  view is set once per graph, so the browser chrome sliding away never throws
  the user's pan away; `Fit view` returns it to the top of the flow.
- Selection from anywhere - the canvas, the requirements drawer, a dependency
  row in the inspector - pans the card into view without changing zoom. A
  simulation pans the requirement it proposed into view the same way.
- Links that skip a column run on a bus of lanes above and below the cards on a
  phone and curve card to card on wider screens; neither draws a frame around
  the picture.

## Layout on a phone

- The page scrolls. The graph card is the first section and keeps its own height
  (`min(62vh, 520px)`, at least 340px), so every card is readable and none is
  cut. The canvas pans; it is never restacked into one tall column.
- `Simulate a scope change` is the second section, in normal flow under the
  graph, not pinned to the viewport. Reaching it is a scroll, never a tap on a
  bar.
- The inspector is a bottom sheet: it opens when a requirement is selected or a
  change is simulated, and the grab handle drags it away.
- The requirements drawer takes the full width of the graph card.
- `Fit view`, `Auto layout` and fullscreen are in the graph toolbar, not
  floating over the canvas.

## The Four reviewers sheet

- `src/components/Personas.jsx` is the whole panel; its styles are the
  `Four reviewers` block at the end of `src/shell.css`. The markup classes are
  prefixed `rv-` so nothing here collides with the rest of the shell.
- The order is fixed: a verdict band (headline, verdict, five stat chips and
  the settled ring, then the open/resolved bar), then one card per reviewer,
  then one collapsible group per kind of finding: what to take back to the
  client, the findings in full, where they disagree, what the brief never
  mentions, the questions, and what to settle before building. Summary and
  findings open by default; the rest show their count and one line until opened.
- A reviewer card carries that reviewer's own numbers - how many it raised, how
  they split by severity, how many are still open, and the finding it leads
  with. The card is the filter: pressing it shows the findings that reviewer
  raised and scrolls to them. There is no separate rail to keep in sync.
- Every finding is a row: severity, the requirement it belongs to, the claim,
  what the reviewer wants, the answering reviewer where there is one, and the
  resolved toggle (kept per project in `localStorage` under
  `briefready:persona-resolved:<fingerprint>`).
- The panel is presentation only: no finding, wording or count is added or
  dropped. The cards go four across, then two below 1080px, then one below
  560px, where the settled ring gives up its place beside the counts.

## Scenarios and the comparison

- `src/components/Scenarios.jsx` keeps the saved what-if simulations of one
  project: save, list, compare two to four, promote one to the working plan.
  The store lives behind `/api/scenarios` and `/api/compare`; a scenario belongs
  to a project id on the server, which is why `App.jsx` remembers the id the
  store gave each saved project (`cloudId` in `src/lib/projects.js`) and drops
  it when a different brief is opened.
- A comparison is read from one model in the component: seven numbers per
  scenario, the lowest value in each row marked, and the recommended scenario
  named above them. It renders as a table above 820px and as one card per
  scenario below that, from the same rows.
- Every action in the sheet names itself while it runs (`busy` holds `save`,
  `compare` or `promote`), and a failed compare or save clears the button and
  says one sentence with a retry. A compare that succeeds scrolls its result
  into view, because the result lands below the list.
