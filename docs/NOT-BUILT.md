# Limits in this build

Everything committed to after Round 2 is built and live in this build. This page
is not a list of gaps: it is the limits a judge will actually meet while testing,
written in the app's own words, so nothing here reads as a promise that was
dropped and nothing on the other side overclaims.

## The limits a reader will meet

| Limit | Where the app says so | What it means |
| --- | --- | --- |
| The alternatives advisor covers six categories | The advisor panel names the categories it does not cover instead of offering an option | Authentication, Payments, Content & Pages, Admin & Back Office, Reporting & Analytics and Notifications have a written answer. Search, Reviews, Data & Integration, Infrastructure, Product Catalog, Shopping Cart, Checkout, Subscriptions and Other have none yet, and the panel says so rather than inventing one. Each new category is a written library plus its work items, not a code change. |
| Acceptance criteria are curated per work item | The brief shows the criteria as the plan states them | Each work item carries its own "done when" line. Editing that line in place needs a stored per-project override and a diff against the default; the build does not have either, so the criteria are read, not rewritten. |
| A shared brief takes six to eight seconds to open | The share page says it is opening the brief | Two round trips to a pooled Postgres. The document is correct; it is not cached yet. |
| Effort is illustrative engineering hours | Every hour figure is labelled illustrative, with the rate beside it | The band is the engine's own arithmetic over work items, with shared work counted once, not measured actuals. |

## Also true, and smaller

| Limit | Where the app says so | What it means |
| --- | --- | --- |
| A model-written persona review | The reviewer sheet states the findings as rules over the analysis | The four lenses are deterministic rules, so the same brief always produces the same review. Each finding is written from its requirement's own title, effort and work items, but no model reads the brief for this, so a finding can miss a point a person would make. |
| Alternatives with no model at all | The advisor panel: "No approaches came back" with Try again | The approaches are written by the model from this brief, this requirement and the plan around it. There is no per-category library behind it, so when no model answers the panel says so instead of inventing an option. The arithmetic half — hours, links, necessity, criticality — still runs without a model. |
| Money estimates beyond the rate control | The effort panel: hours, with a visible rate | Rates vary per market and per team. An hour range with a rate you can see is the honest version. |
| No inbox of every share link | An answer is read on the link it belongs to, from the export sheet | A single list of every link and every answer is next work; see the roadmap. |
| Calendars, holidays and half-days in the team simulator | The panel's "How these dates are worked out" lists the rules it does use | The schedule is working days from a start date: a working day is the developer's weekly hours divided by five, weekends are skipped, and no holiday calendar, leave balance or part-day is modelled. It also assumes one task at a time per developer, and that the estimated hours are the hours. |
| Projects belong to the browser that made them | Projects are listed for the browser that created them | A project is keyed to a browser token. Invites, roles and an audit trail are next work; see the roadmap. |
| A video walkthrough inside the app | No link to one anywhere in the interface | The interface carries its own walkthrough: the first-visit tour and the searchable guide behind the Guide button. |
| Live collaboration | Nothing claims it | Out of scope for this event; see the roadmap. |

## What is next

In the order the roadmap carries it: multi-user projects with roles, the inbox of
every share link, editing acceptance criteria in place, and the rest of
`docs/ROADMAP.md`. None of it is claimed as built here.

## Half-working things that are not shipped

Nothing in the interface is a stub. Where a feature could not be finished it is
written on this page instead of shown greyed out, because a greyed-out button
reads as a bug and a working-looking button that fails reads worse.
