# What is not in this build

The list a judge should read before testing. Each line is a boundary the app
itself states, in the same words, where a user would meet it.

| Not built | Where the app says so | Why |
| --- | --- | --- |
| Alternatives for categories outside the six | The advisor panel: "No curated alternatives for this category yet. Curated in this build: …" | A curated option needs a written advantage, disadvantage, privacy line and trade-off. A generated one reads as a guess, and a half-right option is worse than none. |
| Editing acceptance criteria | The exported brief shows the criteria as the plan states them | The criteria are curated per work item. Editing them needs a stored per-project override and a diff against the default; neither exists yet. |
| Client approval from the shared page | The shared page's footer asks the client to approve or correct | The link is read-only. A write path needs an owner check on the token that created it. |
| Multi-user projects and roles | Projects are listed for the browser that created them | A project is keyed to a browser token. Teams need invites, roles and an audit trail. |
| Money estimates | The effort panel: hours only, with a visible rate control | Rates vary per market and per team. The rate control is the honest version. |
| A mobile app | The interface is responsive to a phone width | The workflow is a desk activity: a brief, a graph and a document. |
| A video walkthrough inside the app | No link to one anywhere in the interface | The interface carries its own walkthrough: the first-visit tour and the searchable guide behind the Guide button. |
| The five-persona review (Client, Developer, User, Security, Investor) | Nowhere in the interface | It was specified after the build window opened and is being built now; until it is proved in a browser it is not claimed anywhere in the app. |
| Live collaboration | Nothing claims it | Out of scope for this event; see the roadmap. |

## Half-working things that are not shipped

Nothing in the interface is a stub. Where a feature could not be finished, it is
listed above rather than shown greyed out, because a greyed-out button reads as
a bug and a working-looking button that fails reads worse.
