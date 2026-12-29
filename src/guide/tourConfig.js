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
    id: 'paste',
    eyebrow: 'Step 1 · The brief',
    title: 'Put the brief in the box',
    points: [
      'Paste your client brief here, or press Use example brief to start from a real one.',
      'A rough paragraph is enough to begin. Nothing is judged on polish.',
      'The tour moves on by itself as soon as there is text in the box, whichever way you put it there.',
    ],
    targets: ['[data-tour="brief-section"]'],
    pointer: '[data-tour="example-brief"]',
    pointerLabel: 'Use the example, or paste your own',
    placement: 'bottom',
    // Only part of the run while the paste box is the screen. With a brief
    // already analysed there is no box to point at, and asking for one is a
    // dead end.
    when: (state) => !state.hasAnalysis,
    waitFor: '[data-tour="brief-input"][data-has-text="true"]',
    waitTitle: 'Put a brief in the box to carry on',
    waitBody: 'Paste your own, or press Use example brief. The tour continues as soon as there is text.',
  },
  {
    id: 'brief',
    eyebrow: 'Step 2 · Analyse it',
    title: 'Now press Analyse brief',
    points: [
      'Reading usually takes five to ten seconds, and the screen says what it is doing while it works.',
      'The brief is read in two passes: a rules pass that always runs, then a model pass when one is available.',
      'If the model is not available the rules pass still returns a scope, and the screen says so.',
    ],
    targets: ['[data-tour="analyse"]'],
    pointer: '[data-tour="analyse"]',
    pointerLabel: 'Press Analyse brief',
    placement: 'top',
    when: (state) => !state.hasAnalysis,
    waitOn: 'analysis',
    waitTitle: 'Press Analyse brief to carry on',
    waitBody: 'The tour waits for the real press, then moves on with you.',
  },
  {
    id: 'analysis',
    eyebrow: 'Step 3 · What came back',
    title: 'Confirmed, unclear and missing',
    points: [
      'Every requirement read from the brief is marked confirmed when the words are there, unclear when they are vague, missing when the brief never mentions work the project implies.',
      'The panel counts the three states, so you can see how much of this scope is settled before you read a single card.',
      'Missing and unclear both mean a question for the client. Neither is a guess.',
    ],
    targets: ['[data-tour="status-mix"]', '[data-tour="requirements-list"]'],
    // A requirement card, not the whole list: the list's box starts at the
    // panel's own heading, so pointing at it landed on "Illustrative effort".
    pointer: '[data-tour="requirements-list"] .s-req, [data-tour="requirements-list"] .s-req-row',
    pointerLabel: 'Pick a requirement',
    placement: 'left',
    waitOn: 'analysis',
    enter: 'openInspector',
  },
  {
    id: 'evidence',
    eyebrow: 'Step 4 · The evidence',
    title: 'Every requirement keeps its sentence',
    points: [
      'Select a requirement in the graph or the list. The panel opens with the exact words it came from.',
      'Below the quote: the category, how confident the reading is, what it needs and what it unlocks.',
      'If the reading is wrong, the quote shows you where it went wrong, which is the point of keeping it.',
    ],
    targets: ['[data-tour="graph"]'],
    // A card, not the whole canvas: the canvas is the region the step talks
    // about, but the thing the person must press is one of the cards in it.
    pointer: '[data-tour="graph"] .react-flow__node',
    pointerLabel: 'Select a card',
    placement: 'right',
    waitFor: '[data-tour="advisor"]',
    waitTitle: 'Select a requirement to carry on',
    waitBody: 'Click any card in the graph. The tour continues when its evidence is on screen.',
    enter: 'closeInspector',
  },
  {
    id: 'graph',
    eyebrow: 'Step 5 · The graph',
    title: 'See what needs what',
    points: [
      'Each card is one requirement. The lines between them are the dependencies read from the brief.',
      'A requirement that others point at has to be settled first, so the order on screen is also an implementation order.',
      'Filter by state to see only what still needs an answer.',
    ],
    targets: ['[data-tour="graph"]'],
    pointer: '[data-tour="graph"] .react-flow__node',
    pointerLabel: 'The dependency graph',
    placement: 'left',
    waitOn: 'analysis',
  },
  {
    id: 'alternatives',
    eyebrow: 'Step 6 · Alternatives',
    title: 'Ask what else would do the job',
    points: [
      'Inside a requirement, this button answers three questions: is it needed, how critical is it, and what else gets you the same outcome.',
      'Each option shows the hours it adds or saves, the links it changes, and what you give up.',
      'It is computed from your project, not a model opinion, so it costs no model call.',
    ],
    targets: ['[data-tour="advisor-panel"]'],
    pointer: '[data-tour="advisor"]',
    pointerLabel: 'Open the alternatives',
    placement: 'left',
    waitFor: '[data-tour="advisor-panel"] .ways-alt',
    waitTitle: 'Open the alternatives to carry on',
    waitBody: 'Press the button. The tour continues when the options are on screen.',
  },
  {
    id: 'type-change',
    eyebrow: 'Step 7 · Type a change',
    title: 'Type one new requirement',
    points: [
      'Write one requirement the brief does not cover, for example a way to pay online before pickup.',
      'Press Try one if you want an example filled in for you.',
      'The tour moves on as soon as there is something in the field. It never types for you.',
    ],
    targets: ['[data-tour="simulate"]'],
    pointer: '[data-tour="change-input"]',
    pointerLabel: 'Type the change here',
    placement: 'top',
    // The alternatives opened in the phone drawer cover the composer, so the
    // tour closes that drawer before it asks for a press on the bar.
    enter: 'closeInspector',
    waitFor: '[data-tour="change-input"][data-has-text="true"]',
    waitTitle: 'Type a change to carry on',
    waitBody: 'Put one requirement in the field, or press Try one. The tour continues as soon as there is text.',
  },
  {
    id: 'simulate',
    eyebrow: 'Step 8 · Simulate it',
    title: 'Now press Simulate impact',
    points: [
      'The project is not touched: the change is built beside your baseline and the two are compared.',
      'Nothing runs on its own. The field only runs when you press the button.',
      'The result lists the effort delta, the links added, the requirements affected and the risks.',
    ],
    targets: ['[data-tour="simulate"]'],
    pointer: '[data-tour="simulate-button"]',
    pointerLabel: 'Press Simulate impact',
    placement: 'top',
    waitOn: 'sim',
    waitTitle: 'Press Simulate impact to carry on',
    waitBody: 'The tour continues with the result as soon as the simulation returns.',
  },
  {
    id: 'impact',
    eyebrow: 'Step 9 · The impact',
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
    eyebrow: 'Step 10 · Keep the change',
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
    eyebrow: 'Step 11 · Compare and promote',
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
    eyebrow: 'Step 12 · Share it',
    title: 'Send the client something they can read',
    points: [
      'Client brief is one page: what we understood, what we still need, the time and the money, and what changed.',
      'Create a share link gives them a page with no account and nothing to install. Copy link puts it on your clipboard.',
      'If they need a file, PDF, Word and Markdown download the same document you see here.',
    ],
    targets: ['[data-tour="export-sheet"]'],
    pointer: '.xp-share-cta',
    pointerLabel: 'Create the share link',
    placement: 'bottom',
    enter: 'openExport',
    exit: 'closeSheets',
    waitFor: '.xp-link-input',
    waitTitle: 'Create a share link to finish',
    waitBody: 'Press Create a share link. The tour finishes once the link is on screen.',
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
  primary: 'Back to the app',
  secondary: 'Restart Tour',
}

export const STORAGE_KEY = 'briefready:tour:v1'

export function stepIndexById(id) {
  return TOUR_STEPS.findIndex((step) => step.id === id)
}
