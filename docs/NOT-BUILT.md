# What is not in this build

The list a judge should read before testing. Each line is a boundary the app
itself states, in the same words, where a user would meet it.

| Not built | Where the app says so | Why |
| --- | --- | --- |
| Alternatives without a model | The advisor panel: "No approaches came back" with Try again | The approaches are written by the model from this brief, this requirement and the plan around it. There is no per-category library behind it, so when no model answers, the panel says so instead of inventing an option. The arithmetic half (hours, links, necessity, criticality) still runs without a model. |
| A fifth reviewer lens | The reviewer sheet names four: client, developer, user, security | A fifth lens was asked for and not built. Adding one means a fifth rule set and a fifth tab; the sheet, the summary and the debate are built for four. |
| A model-written persona review | The reviewer sheet states the findings as rules over the analysis | The four lenses are deterministic rules, so the same brief always produces the same review. Each finding is written from its requirement's own title, effort and work items, but no model reads the brief for this, so a finding can miss a point a person would make. |
| Editing acceptance criteria | The exported brief shows the criteria as the plan states them | The criteria are curated per work item. Editing them needs a stored per-project override and a diff against the default; neither exists yet. |
| Client approval from the shared page | The shared page's footer asks the client to approve or correct | The link is read-only. A write path needs an owner check on the token that created it. |
| Multi-user projects and roles | Projects are listed for the browser that created them | A project is keyed to a browser token. Teams need invites, roles and an audit trail. |
| Money estimates | The effort panel: hours only, with a visible rate control | Rates vary per market and per team. The rate control is the honest version. |
| Calendars, holidays and half-days in the team simulator | The panel's "How these dates are worked out" lists the rules it does use | The schedule is working days from a start date: a working day is the developer's weekly hours divided by five, weekends are skipped, and no holiday calendar, leave balance or part-day is modelled. It also assumes one task at a time per developer, and that the estimated hours are the hours. |
| A mobile app | The interface is responsive to a phone width | The workflow is a desk activity: a brief, a graph and a document. |
| A video walkthrough inside the app | No link to one anywhere in the interface | The interface carries its own walkthrough: the first-visit tour and the searchable guide behind the Guide button. |
| Live collaboration | Nothing claims it | Out of scope for this event; see the roadmap. |

## Half-working things that are not shipped

Nothing in the interface is a stub. Where a feature could not be finished, it is
listed above rather than shown greyed out, because a greyed-out button reads as
a bug and a working-looking button that fails reads worse.
