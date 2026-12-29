# What is not in this build

The list a judge should read before testing. Each line is a boundary the app
states, in its own words, where a user would meet it.

## The two gaps

| Not built | Where the app says so | Why |
| --- | --- | --- |
| Alternatives for every category | The advisor panel names the categories it does not cover instead of offering an option | Six categories have a written answer (Authentication, Payments, Content & Pages, Admin & Back Office, Reporting & Analytics, Notifications). Search, Reviews, Data & Integration, Infrastructure, Product Catalog, Shopping Cart, Checkout, Subscriptions and Other have none yet. Each new category is a written library plus its work items, not a code change. |
| Editing acceptance criteria in place | The brief shows the criteria as the plan states them | The criteria are curated per work item. Editing them needs a stored per-project override and a diff against the default; neither exists yet. |

## Also true, and smaller

| Not built | Where the app says so | Why |
| --- | --- | --- |
| A model-written persona review | The reviewer sheet states the findings as rules over the analysis | The four lenses are deterministic rules, so the same brief always produces the same review. Each finding is written from its requirement's own title, effort and work items, but no model reads the brief for this, so a finding can miss a point a person would make. |
| Alternatives with no model at all | The advisor panel: "No approaches came back" with Try again | The approaches are written by the model from this brief, this requirement and the plan around it. There is no per-category library behind it, so when no model answers the panel says so instead of inventing an option. The arithmetic half — hours, links, necessity, criticality — still runs without a model. |
| Money estimates beyond the rate control | The effort panel: hours, with a visible rate | Rates vary per market and per team. An hour range with a rate you can see is the honest version. |
| Multi-user projects and roles | Projects are listed for the browser that created them | A project is keyed to a browser token. Teams need invites, roles and an audit trail. |
| Calendars, holidays and half-days in the team simulator | The panel's "How these dates are worked out" lists the rules it does use | The schedule is working days from a start date: a working day is the developer's weekly hours divided by five, weekends are skipped, and no holiday calendar, leave balance or part-day is modelled. It also assumes one task at a time per developer, and that the estimated hours are the hours. |
| A mobile app | The interface is responsive to a phone width | The workflow is a desk activity: a brief, a graph and a document. |
| A video walkthrough inside the app | No link to one anywhere in the interface | The interface carries its own walkthrough: the first-visit tour and the searchable guide behind the Guide button. |
| Live collaboration | Nothing claims it | Out of scope for this event; see the roadmap. |

## Known limits, not gaps

- **A shared brief takes six to eight seconds to open** on the hosted database.
  It is two round trips to a pooled Postgres; the document is correct, just not
  cached yet.
- **No inbox of every share link.** An answer is read on the link it belongs to,
  from the export sheet. A single list of every link and every answer is roadmap
  item 6.
- **Effort is illustrative engineering hours**, labelled as such everywhere, and
  the band is the engine's own arithmetic on work items rather than measured
  actuals.

## Half-working things that are not shipped

Nothing in the interface is a stub. Where a feature could not be finished, it is
listed above rather than shown greyed out, because a greyed-out button reads as a
bug and a working-looking button that fails reads worse.
