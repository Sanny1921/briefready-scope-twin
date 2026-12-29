/*
  The written guide behind the Guide button.

  It follows the order a person actually works in: paste the brief, read what
  came back, look at the graph, ask what else would do the job, try a change,
  keep and compare the versions worth keeping, read it five ways, then send the
  client something.

  Every sentence here names a control that exists in this build, in the words
  that control uses. The guide opens from one place only, the Guide button in
  the header, and Share in the header is the only way to export. A section
  without a `stepId` has no walkthrough step to jump to; it never points at a
  step that is not there.
*/
export const GUIDE_SECTIONS = [
  {
    id: 'getting-started',
    title: 'The whole flow, in order',
    stepId: 'brief',
    intro:
      'Scope Twin turns a client brief into a scope you can check, then lets you test a change before you commit to it. This guide and the walkthrough both open from the Guide button in the header.',
    points: [
      'Paste the brief and press Analyse brief. You get requirements marked confirmed, unclear or missing, each with the sentence it came from.',
      'Look at the dependency graph to see what has to be built before what.',
      'Open a requirement and press Could this be done another way? to see the hours, the trade-offs and the privacy line of the other approaches.',
      'Type one change and press Simulate impact. You see the before and after without touching the project.',
      'Save the changes worth keeping as scenarios, compare two to four of them, and promote the one you pick.',
      'Press Share in the header for the client brief, the full document, a share link, a PDF or a Word file. Export lives inside Share, not in a menu of its own.',
      'Nothing needs an account. Analysed briefs are saved in this browser under Projects.',
    ],
  },
  {
    id: 'brief-analysis',
    title: 'Paste the brief and analyse it',
    stepId: 'analysis',
    intro: 'The brief is read in two passes: a rules pass that always runs, then a model pass when one is available.',
    points: [
      'Paste the client brief and press Analyse brief. A rough paragraph is enough to start; nothing is judged on polish.',
      'Reading takes a few seconds, and the screen says what it is doing while it works.',
      'The card above the result says which pass produced it: rule-based extraction, or AI extraction when a model answered.',
      'The band over the list counts the requirements, the status mix, the dependency links, the effort range and the blockers.',
      'A specific brief produces a sharper scope. A vague sentence comes back as unclear instead of being filled in silently.',
    ],
  },
  {
    id: 'requirements',
    title: 'Read the requirements and the words behind them',
    stepId: 'analysis',
    intro: 'Every requirement keeps a quote from the brief, so you can check the reading instead of trusting it.',
    points: [
      'Confirmed means the brief states it. Safe to build.',
      'Unclear means the brief mentions it but leaves the detail open. It needs a client answer.',
      'Missing means the project implies it and the brief never says it. That is a client question, not a guess.',
      'Proposed means Scope Twin suggested it. It is never counted as agreed.',
      'Select a requirement, in the list or on the graph, to open the inspector on the right: its evidence, its category, how confident the reading is, what it depends on, its assumptions and the decision it needs from the client.',
      'The inspector is also where the alternatives advisor lives: under the confidence line there is the button "Could this be done another way?", which asks what else would deliver the same outcome.',
    ],
  },
  {
    id: 'graph',
    title: 'The dependency graph',
    stepId: 'graph',
    intro: 'The graph is the same scope drawn as work that depends on other work.',
    points: [
      'Each card is one requirement, coloured by its state. A line means one requirement cannot be finished before the other.',
      'The requirements with the most lines pointing at them are the ones to settle first. They decide the order of the work.',
      'The filter above the graph shows only the requirements in one state.',
      'Select a card to open it in the inspector on the right.',
    ],
  },
  {
    id: 'alternatives',
    title: 'Ask what else would do the same job',
    stepId: 'alternatives',
    intro:
      'The alternatives advisor lives inside a requirement, behind the button "Could this be done another way?". This is how to find it, and what it answers.',
    points: [
      'Step 1: click a requirement. Click a card in the dependency graph, or a row in the requirements list on the left. Either one opens the inspector on the right-hand side.',
      'Step 2: look under the confidence line in the inspector. The button "Could this be done another way?" sits there, above the other actions for that requirement.',
      'Step 3: press it. The alternatives panel opens in the inspector and stays open until you close it. Everything in it is about that one requirement.',
      'If you cannot see the inspector, the simulation panel may be covering it: press the small arrow at the top right of that panel to collapse it, then click the requirement again.',
      'The tour does the same thing if you would rather be shown: open Guide, find "Ask what else would do the same job", and it puts the spotlight on the button itself.',
      'Other ways to get the same outcome: a table of approaches with the hours each one needs against the current approach, and the change as hours saved or added.',
      'Open an approach for how it would work, its advantages, its trade-offs, what it does with personal data and what it changes.',
      'Apply this approach writes it into the plan; nothing changes until you press it. Undo this change puts the previous approach back, and the original is kept on the requirement.',
      'Is it needed: essential, useful, optional or undecided, with the reasons in plain words. A requirement nothing depends on yet is called optional rather than essential.',
      'How critical: a business level and a technical level, each with its own reason.',
      'If you remove it: the hours saved, how many dependency links are lost, what breaks and what risks it would introduce.',
      'The written approaches come from the model reading this brief and this requirement. The hours, the links and the two levels are computed from your project, not from the model.',
      'If the panel cannot answer, it says so and offers Try again. It never fills the gap with an invented option.',
    ],
  },
  {
    id: 'simulation',
    title: 'Simulate a change and read the impact',
    stepId: 'simulate',
    intro: 'One change at a time, measured against the baseline you already have.',
    points: [
      'Type one new requirement in Simulate a change and press Simulate impact. The project is not touched: the change is built beside it, and the panel says Baseline unchanged.',
      'The result shows the requirements, the dependency links and the effort range before and after, with the change called out on its own line.',
      'Below that: the requirements the change touches, the new risks it adds and the decisions it leaves open.',
      'Apply to project asks once, in a line that says "Apply to the working project?", then merges the change and moves the baseline.',
      'Discard simulation leaves the baseline exactly as it was. Nothing runs on its own: the field only runs when you press the button.',
    ],
  },
  {
    id: 'scenarios',
    title: 'Keep, compare and promote a scenario',
    stepId: 'scenarios',
    intro:
      'A scenario is a simulation you kept. Keep two or more and compare them on the numbers that decide the conversation.',
    points: [
      'In the simulation panel, name the change and press Save to Scenarios. It is kept without being applied, so the project stays as it is.',
      'One simulation is saved once. To keep a second, press Discard simulation, type the next change and simulate that.',
      'Open Scenarios from the More actions menu in the header (the three dots). Each saved scenario shows its requirement count, its links, its effort change and its risks.',
      'Tick two to four scenarios and press Compare. You get seven numbers for each one: requirements, dependency links, effort with the hours it adds, cost at the rate in the rail, complexity, new risks and open decisions.',
      'The lowest value in a row is marked, and only when the scenarios actually differ. Above the table, a line names the most practical scenario and says which numbers decided it.',
      'On a phone the same numbers appear as one card per scenario instead of a table.',
      'Promote to the plan makes the one you pick the working plan. The other scenarios stay where they are.',
      'Scenarios are kept on the server against the project, so they survive a refresh.',
      'Take something out: at the top of the same sheet, pick a requirement or a dependency link and the sheet shows what removing it would cause before anything changes - the hours and the money it takes out, the requirements left without their prerequisite, the risks and the questions that move, and the plan now against the plan without it on the same seven numbers as the comparison.',
      'Under that, What could take its place suggests replacements written from this brief and this plan, each with what it keeps, what it gives up and its own hours. Use this instead counts the one you pick into the numbers above; Nothing replaces it leaves the gap.',
      'Save as a scenario keeps the removal without touching the project. It joins the same list, so it compares and promotes like any other scenario. The working plan moves only when you promote it.',
    ],
  },
  {
    id: 'reviewers',
    title: 'Five reviewers read the plan first',
    intro:
      'Before you send anything, the same plan is read five ways: as the client, as the developer, as the user, as security, and as an investor asking what the spend returns.',
    points: [
      'Open Reviewers from the More actions menu in the header.',
      'Five cards sit at the top, one per reviewer: Client, Developer, User, Security and Investor. Each card carries its open count, a bar of its high, medium and low findings, and the one finding that matters most.',
      "Press a card and the findings below become that reviewer's: each one names its requirement, its severity and what that reviewer wants.",
      'Where two reviewers disagree, the other one answers on the same finding.',
      'Mark a finding resolved once you have dealt with it, and the count at the top keeps track of what is left.',
      'The sheet also groups the summary to take back to the client, the findings in full, where they disagree, what the brief never mentions, the questions for the client and what to settle before building.',
      'Resolved marks are kept on this device, so closing the sheet does not lose your place.',
      'Under the summary, What it costs to keep gives the upkeep hours a year for each line, a debt level with its reason, the lines that depend on a third party, what grows with traffic, and the changes that make it cheaper to keep.',
    ],
  },
  {
    id: 'share-export',
    title: 'Share the brief with the client',
    stepId: 'share',
    intro: 'One document, two versions, and one way in: Share in the header. Export lives inside it.',
    points: [
      'Press Share in the header. The brief, the link and the files are on one sheet.',
      'A share link opens the same document with no account. The client can approve it or ask for corrections on the page itself, and Check for an answer reads their reply back here.',
      'Client brief is one page, maybe two: what we understood, what we still need, the time and the money, and what changed. It has no IDs and no acceptance criteria.',
      'Full document is the whole scope, with every requirement and its acceptance criteria. Keep that one for your own team.',
      'Create a share link gives you a page the client can open with no account and nothing to install. Copy link puts it on your clipboard.',
      'If you need a file instead, PDF, Word and Markdown download the same document you see in the preview.',
    ],
  },
  {
    id: 'faq',
    title: 'Frequently asked questions',
    intro: 'The short answers.',
    points: [
      'Does it need an account? No. There is no sign-in, and nothing about the guide is sent anywhere.',
      'Where is my work kept? Analysed briefs are saved in this browser on this device. Saved scenarios and share links are kept on the server so they survive a refresh and reach another device.',
      'Where is the export button? Inside Share in the header. It used to sit in the menu as well; that copy is gone, so there is one place to send a brief.',
      'Can I undo an applied change? An applied simulation cannot be undone in the app: applying rewrites the working project and its saved copy, so keep the previous fingerprint if you may need to go back. An approach applied inside a requirement can be undone with Undo this change.',
      'Why is a requirement marked missing? The brief never mentions work the rest of the project implies. It is a question for the client, not a guess.',
      'What if the alternatives panel comes back empty? It says the answer had no usable approaches and offers Try again. Nothing is invented to fill the gap.',
      'Can I take something out of the plan to see what happens? Yes, in Scenarios: pick a requirement or a link under Take something out. Nothing changes until you save it as a scenario, and the working plan moves only if you promote that scenario.',
      'Why can I only remove a requirement or a dependency link? Those are the two things the plan holds as its own record, so removing one survives a save and shows up in the comparison. A question for the client belongs to its requirement, and a recorded assumption does not change any of the numbers, so neither can be taken out on its own.',
      'What does the recommended line in a comparison mean? It is the saved scenario that does best on the seven numbers shown, and the line says which numbers decided it. It is a starting point for the conversation, not a decision made for you.',
      'How do I see the walkthrough again? Press Guide in the header. The guide and the walkthrough open from the same drawer.',
    ],
  },
]
