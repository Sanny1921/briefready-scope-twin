/*
  The written guide behind the Help button.

  It follows the order a person actually works in: paste the brief, read what
  came back, look at the graph, ask what else would do the job, try a change,
  keep and compare the versions worth keeping, then send the client something.
  Every sentence here describes a screen that exists in this build. A section
  without a `stepId` simply has no walkthrough step to jump to yet; it never
  points at a step that is not there.
*/
export const GUIDE_SECTIONS = [
  {
    id: 'getting-started',
    title: 'The whole flow, in order',
    stepId: 'brief',
    intro: 'Scope Twin turns a client brief into a scope you can check, then lets you test a change before you commit to it.',
    points: [
      'Paste the brief and press Analyse brief. You get requirements marked confirmed, unclear or missing, each with the sentence it came from.',
      'Look at the dependency graph to see what has to be built before what.',
      'Open a requirement and ask what else would do the same job. You get the hours and the trade-offs, not just an opinion.',
      'Type one change and press Simulate impact. You see the before and after without touching the project.',
      'Keep the versions worth keeping, compare them, and promote the one you pick.',
      'Send the client a one page brief or a share link. The full document stays available for your own team.',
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
      'Reading usually takes five to ten seconds, and the screen says what it is doing while it works.',
      'If the model is not available the rules pass still returns a scope, and the screen says that is what happened.',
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
      'Select a requirement to see its evidence, its category, how confident the reading is, what it needs and what it unlocks.',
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
      'Filter by state to see only the requirements that still need an answer.',
      'Select a card to open it in the panel on the right.',
    ],
  },
  {
    id: 'alternatives',
    title: 'Ask what else would do the same job',
    stepId: 'alternatives',
    intro: 'Inside a requirement, "Could this be done another way?" answers three questions: is it needed, how critical is it, and what else gets you the same outcome.',
    points: [
      'Is it needed: essential, useful, optional or undecided, with the reason in plain words. A requirement nothing depends on yet is called optional rather than essential.',
      'How critical: a business level and a technical level, each with its own reason.',
      'If you remove it: the hours saved, how many dependency links are lost, and what breaks.',
      'Other ways to get the same outcome: each option shows the hours it adds or saves, the links it changes, how it works, what it keeps and what you give up.',
      'Some categories have no curated options in this build. The panel says so and builds the options from that requirement\'s own work items instead of inventing one.',
      'All of this is computed from your project. It is not a model opinion and it does not spend a model call.',
    ],
  },
  {
    id: 'simulation',
    title: 'Simulate a change and read the impact',
    stepId: 'simulate',
    intro: 'One change at a time, measured against the baseline you already have.',
    points: [
      'Type one new requirement in Simulate a change and press Simulate impact. The project is not touched: the change is built beside it.',
      'The result shows requirements, dependency links and the effort range before and after, with the change called out on its own line.',
      'Below that: the requirements the change touches, the new risks it adds and the decisions still open.',
      'Apply merges the change and moves the baseline. It asks once before it does that. Discard leaves the baseline exactly as it was.',
      'Nothing runs on its own. The field only runs when you press the button.',
    ],
  },
  {
    id: 'scenarios',
    title: 'Keep, compare and promote a scenario',
    stepId: 'scenarios',
    intro: 'A scenario is a simulation you kept. Keep a few and compare them on the numbers that decide the conversation.',
    points: [
      'In the simulation panel, name the change and press Save to Scenarios. It is kept without being applied, so the project stays as it is.',
      'Open Scenarios from the menu in the header. Each saved scenario shows its requirement count, its links, its effort change and its risks.',
      'Select two or more and press Compare selected. You get one table with the same numbers on every row, and a line under it names the most practical of them and says why.',
      'Promote the one you pick to make it the working plan. The other scenarios stay where they are.',
      'Scenarios live on the server against the project, so they survive a refresh. The first save of a project happens on its own after an analysis; if a scenario is saved before that has finished, the sheet waits for it.',
    ],
  },
  {
    id: 'reviewers',
    title: 'Four reviewers read the plan first',
    intro: 'Before you send anything, the same plan is read four ways: as the client, as the developer, as the user and as security.',
    points: [
      'Open Four reviewers from the menu in the header. The summary comes first: what the four agree on, what is still open and what to settle before building.',
      'Each finding says who raised it, how severe it is and what it would cost to ignore.',
      'Mark a finding resolved once you have dealt with it. The count at the top keeps track of what is left.',
      'Resolved marks are kept on this device, so closing the sheet does not lose your place.',
    ],
  },
  {
    id: 'share-export',
    title: 'Share or export for the client',
    stepId: 'share',
    intro: 'One document, two versions, and one obvious way to send it.',
    points: [
      'Press Share in the header. It is the one way in: the brief, the link and the files are on the same sheet.',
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
      'Can I undo an applied change? Not inside the app. Applying rewrites the working project and its saved copy, so keep the previous fingerprint if you may need to go back.',
      'Why is a requirement marked missing? The brief never mentions work the rest of the project implies. It is a question for the client, not a guess.',
      'Why does the alternatives panel sometimes say there are no curated options? Only some categories have curated options in this build. The panel still gives you options built from that requirement\'s own work items, and says which is which.',
      'What does the recommended line in a comparison mean? It is the saved scenario that does best on the numbers shown: fewer new links, less added effort, fewer open risks. It is a starting point for the conversation, not a decision made for you.',
      'How do I see the walkthrough again? Press Guide in the header, then Start guided tour.',
    ],
  },
]
