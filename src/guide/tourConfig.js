/*
  One list drives the whole walkthrough: the welcome modal's promise, the
  spotlight steps, the pointer, the progress dots and the "show me" buttons in
  the guide panel. Every step points at a real component through a data
  attribute, never at a CSS class or an index, so the layout can change without
  breaking the tour.

  A step is gated in one of two ways, and the tour never pretends otherwise:
  - `waitOn`      a piece of app state that arrives when the person does the
                  thing the step asks for (an analysis, a simulation, an apply).
  - `waitFor`     a selector that only exists once the thing happened, for the
                  actions that do not have a state flag of their own (a
                  requirement opened, the alternatives panel answered, a
                  scenario saved).
  A gated step points at the control that produces the state, waits for the real
  action, and advances by itself when it lands. `enter`/`exit` are named
  navigation actions the app hands to the tour, so the tour can put the screen
  where it is talking about without doing the work for the person.
*/

export const TOUR_STEPS = [
  {
    id: 'brief',
    eyebrow: 'Step 1 · The brief',
    title: 'Start with the example brief',
    points: [
      'The tour put the example brief in the box for you. It is a real client brief, not a demo script.',
      'Press Analyse brief when you are ready. Reading usually takes five to ten seconds.',
      'With your own brief, paste it here instead. A rough paragraph is enough to begin.',
    ],
    targets: ['[data-tour="example-brief"]', '[data-tour="analyse"]'],
    pointer: '[data-tour="analyse"]',
    pointerLabel: 'Press Analyse brief',
    placement: 'right',
    enter: 'fillExample',
    waitOn: 'analysis',
    waitTitle: 'Press Analyse brief to carry on',
    waitBody: 'The tour waits for the real press, then moves on with you.',
  },
  {
    id: 'analysis',
    eyebrow: 'Step 2 · What came back',
    title: 'Confirmed, unclear and missing',
    points: [
      'Every requirement read from the brief is marked confirmed when the words are there, unclear when they are vague, missing when the brief never mentions work the project implies.',
      'The panel counts the three states, so you can see how much of this scope is settled before you read a single card.',
      'Missing and unclear both mean a question for the client. Neither is a guess.',
    ],
    targets: ['[data-tour="status-mix"]', '[data-tour="requirements-list"]'],
    pointer: '[data-tour="requirements-list"]',
    pointerLabel: 'Pick a requirement',
    placement: 'left',
    waitOn: 'analysis',
    enter: 'openInspector',
  },
  {
    id: 'evidence',
    eyebrow: 'Step 3 · The evidence',
    title: 'Every requirement keeps its sentence',
    points: [
      'Select a requirement in the graph or the list. The panel opens with the exact words it came from.',
      'Below the quote: the category, how confident the reading is, what it needs and what it unlocks.',
      'If the reading is wrong, the quote shows you where it went wrong, which is the point of keeping it.',
    ],
    targets: ['[data-tour="graph"]'],
    pointer: '[data-tour="graph"]',
    pointerLabel: 'Select a card',
    placement: 'right',
    waitFor: '[data-tour="status-mix"]',
    waitTitle: 'Select a requirement to carry on',
    waitBody: 'Click any card in the graph. The tour continues when its evidence is on screen.',
    enter: 'closeInspector',
  },
  {
    id: 'graph',
    eyebrow: 'Step 4 · The graph',
    title: 'See what needs what',
    points: [
      'Each card is one requirement. The lines between them are the dependencies read from the brief.',
      'A requirement that others point at has to be settled first, so the order on screen is also an implementation order.',
      'Filter by state to see only what still needs an answer.',
    ],
    targets: ['[data-tour="graph"]'],
    pointer: '[data-tour="graph"]',
    pointerLabel: 'The dependency graph',
    placement: 'left',
    waitOn: 'analysis',
  },
  {
    id: 'alternatives',
    eyebrow: 'Step 5 · Alternatives',
    title: 'Ask what else would do the job',
    points: [
      'Inside a requirement, this button answers three questions: is it needed, how critical is it, and what else gets you the same outcome.',
      'Each option shows the hours it adds or saves, the links it changes, and what you give up.',
      'It is computed from your project, not a model opinion, so it costs no model call.',
    ],
    targets: ['[data-tour="advisor"]'],
    pointer: '[data-tour="advisor"]',
    pointerLabel: 'Open the alternatives',
    placement: 'left',
    waitFor: '[data-tour="advisor-panel"] .adv-option',
    waitTitle: 'Open the alternatives to carry on',
    waitBody: 'Press the button. The tour continues when the options are on screen.',
  },
  {
    id: 'simulate',
    eyebrow: 'Step 6 · Simulate a change',
    title: 'Try the change before you commit to it',
    points: [
      'Type one new requirement here, or press Try one for an example.',
      'Press Simulate impact. The project is not touched: the change is built beside your baseline and compared.',
      'Nothing runs on its own. The field only runs when you press the button.',
    ],
    targets: ['[data-tour="change-input"]', '[data-tour="simulate-button"]'],
    pointer: '[data-tour="simulate-button"]',
    pointerLabel: 'Press Simulate impact',
    placement: 'top',
    waitOn: 'sim',
    waitTitle: 'Simulate a change to carry on',
    waitBody: 'Type a requirement and press Simulate impact. The tour continues with the result.',
    enter: 'prepareSimulation',
  },
  {
    id: 'impact',
    eyebrow: 'Step 7 · The impact',
    title: 'What the change would do',
    points: [
      'Requirements, dependency links and the effort range, before and after, with the change called out on its own line.',
      'Further down: the requirements it touches, the new risks it adds and the decisions still open.',
      'Apply moves the baseline and asks once first. Discard leaves the project exactly as it was.',
    ],
    targets: ['[data-tour="baseline"]', '[data-tour="impact"]'],
    pointer: '[data-tour="impact"]',
    pointerLabel: 'Read the impact',
    placement: 'left',
    waitOn: 'sim',
    enter: 'openInspector',
  },
  {
    id: 'save-scenario',
    eyebrow: 'Step 8 · Keep the change',
    title: 'Save it without applying it',
    points: [
      'A scenario is a simulation you kept. Saving it does not change the project.',
      'Name the change and press Save to Scenarios.',
      'You can keep a few and compare them before deciding which one the project should follow.',
    ],
    targets: ['[data-tour="save-scenario"]'],
    pointer: '[data-tour="save-scenario"]',
    pointerLabel: 'Name it and save',
    placement: 'left',
    waitFor: '[data-tour="scenario-saved"]',
    waitTitle: 'Save a scenario to carry on',
    waitBody: 'Name the change and press Save to Scenarios. The tour continues when it is kept.',
    enter: 'openInspector',
  },
  {
    id: 'scenarios',
    eyebrow: 'Step 9 · Compare and promote',
    title: 'Compare the versions, promote one',
    points: [
      'Every saved scenario is here with its requirement count, its links, its effort change and its risks.',
      'Select two or more and press Compare selected for one table, and a line naming the most practical of them.',
      'Promote the one you pick to make it the working plan. The others stay where they are.',
    ],
    targets: ['[data-tour="scenarios-sheet"]'],
    pointer: '[data-tour="scenarios-sheet"]',
    pointerLabel: 'Scenarios',
    placement: 'center',
    enter: 'openScenarios',
  },
  {
    id: 'share',
    eyebrow: 'Step 10 · Share it',
    title: 'Send the client something they can read',
    points: [
      'Client brief is one page: what we understood, what we still need, the time and the money, and what changed.',
      'Create a share link gives them a page with no account and nothing to install. Copy link puts it on your clipboard.',
      'If they need a file, PDF, Word and Markdown download the same document you see here.',
    ],
    targets: ['[data-tour="export-sheet"]'],
    pointer: '[data-tour="export-sheet"]',
    pointerLabel: 'Share or export',
    placement: 'center',
    enter: 'openExport',
    exit: 'closeSheets',
  },
]

export const WELCOME = {
  title: 'Welcome to Scope Twin',
  subtitle: 'Simulate project changes before committing to them.',
  description:
    'Learn how to transform project briefs into structured requirements, analyse dependencies, predict the impact of changes and make better project decisions.',
  primary: 'Start Guided Tour',
  secondary: 'Explore on My Own',
}

export const COMPLETION = {
  title: "You're ready to simulate.",
  description:
    'Explore different project outcomes, understand the consequences of requirement changes and make informed decisions before development begins.',
  primary: 'Go to Dashboard',
  secondary: 'Restart Tour',
}

export const STORAGE_KEY = 'briefready:tour:v1'

export function stepIndexById(id) {
  return TOUR_STEPS.findIndex((step) => step.id === id)
}
