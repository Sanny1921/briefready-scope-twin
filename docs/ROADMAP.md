# Roadmap

What comes next, in the order it would actually be built, with the reason each
line is not in this build. Nothing here is promised by the interface.

## Next, in order

1. **A second reviewer on the exported brief.** Today the client opens the link
   and replies by email. Next: the same page carries approve and correct
   buttons, and a correction writes back to the requirement it names, so the
   plan and the client's answer stay in one place. The export already stores a
   snapshot per share link; the missing half is a write path and an owner check
   on the token that created it.
2. **Alternatives for the remaining categories.** The advisor is curated for six
   (Authentication, Payments, Content & Pages, Admin & Back Office, Reporting &
   Analytics, Notifications). Search, Reviews, Data & Integration,
   Infrastructure, Product Catalog, Shopping Cart, Checkout, Subscriptions and
   Other have no entry, and the panel says so. Each new category is a written
   library plus its work items, not a code change.
3. **Real acceptance-criteria editing.** The criteria are curated per work item
   and read well, but a client will want to change a line. That needs a per
   requirement edit path stored beside the project, and a diff against the
   curated default so the change is visible.
4. **Effort calibration.** The band is the engine's own arithmetic on work items,
   give or take a sixth. After a few real projects the ratio should come from
   recorded actuals per work item rather than a constant.
5. **Multi-user projects.** Today a project belongs to a browser token. Teams
   need an invite, a role and an audit line per change. That is a real
   authentication feature, not a flag.
6. **A change log per project.** Every simulation, promotion and export is
   already stored with a timestamp. A single timeline over them would answer
   "what changed since the client last looked" without a diff run.

## Deliberately not on the roadmap

- Generating the requirement set with no deterministic engine behind it. The
  rule path is what makes the same brief produce the same answer, and it is what
  the model falls back to.
- A chat interface over the brief. The questions this app asks are the ones a
  client can answer in a sentence, and a chat window would hide the scope behind
  a conversation.
- Estimating in money. Rates vary per market and per team; the hour range with a
  visible rate control is the honest version.
