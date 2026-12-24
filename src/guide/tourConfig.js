/*
  One list drives the whole walkthrough: the welcome modal's promise, the
  spotlight steps, the progress dots and the "show me" buttons in the guide
  panel. Every step points at a real component through a data attribute, never
  at a CSS class or an index, so the layout can change without breaking the
  tour.

  A step can be gated:
  - `when`      the step is only part of the run while this is true.
  - `waitOn`    when the gate is not met yet, the tour stops here and asks the
                user to do the thing that unlocks it, instead of inventing a
                screen that does not exist. When the state arrives the step
                turns into its normal self.
  - `enter`/`exit` named navigation actions the app hands to the tour.
*/

export const TOUR_STEPS = [
  {
    id: 'brief',
    eyebrow: 'Step 1 · Project brief input',
    title: 'Every scope starts with the brief',
    points: [
      'Paste the client brief into this box. A rough paragraph is enough to begin; nothing is judged on polish.',
      'How complete the brief is decides how much Scope Twin can confirm. Missing sentences come back as missing requirements, not as guesses.',
      'Press Analyse brief when it is in. Reading usually takes five to ten seconds.',
    ],
    targets: ['[data-tour="brief-input"]', '[data-tour="analyse"]'],
    placement: 'right',
    when: (state) => !state.hasAnalysis,
  },
  {
    id: 'analysis',
    eyebrow: 'Step 2 · Project analysis',
    title: 'Confirmed, unclear and missing',
    points: [
      'Every requirement is read straight from the brief and marked: confirmed when the words are there, unclear when they are vague, missing when the brief never mentions work that this project implies.',
      'The panel also lists the assumptions behind each one and the questions a client still has to answer.',
      'Effort and risk sit on top of that reading, never instead of it.',
    ],
    targets: ['[data-tour="status-mix"]', '[data-tour="stage-head"]'],
    placement: 'left',
    waitOn: 'analysis',
    waitTitle: 'Analyse a brief to carry on',
    waitBody: 'Paste the client brief and press Analyse brief. The tour picks up here as soon as the requirements appear.',
    enter: 'openInspector',
  },
  {
    id: 'graph',
    eyebrow: 'Step 3 · Dependency graph',
    title: 'See what needs what',
    points: [
      'Each card is one requirement. The lines between them are the dependencies Scope Twin read from the brief.',
      'A requirement that others point at has to be settled first, so the order on screen is also an implementation order.',
      'Select any card to open its evidence, what it needs, what it unlocks and how confident the reading is.',
    ],
    targets: ['[data-tour="graph"]'],
    placement: 'right',
    waitOn: 'analysis',
    enter: 'closeInspector',
  },
  {
    id: 'effort',
    eyebrow: 'Step 4 · Effort estimation',
    title: 'Hours, and what those hours cost',
    points: [
      'Effort is a range, built from work items. Work shared by several requirements is counted once, so reused work is never charged twice.',
      'The cost line is only hours multiplied by the rate you set. Change the rate and the number follows.',
      'These are planning assumptions, not a delivery commitment or a quote.',
    ],
    targets: ['[data-tour="effort"]', '[data-tour="cost"]'],
    placement: 'right',
    waitOn: 'analysis',
  },
  {
    id: 'simulate',
    eyebrow: 'Step 5 · Simulate a change',
    title: 'Try the change before you commit to it',
    points: [
      'Type one new requirement here, for example: Add subscription-based payments to the existing e-commerce platform.',
      'Press Simulate impact. The project is not touched: Scope Twin builds the change beside your baseline and compares the two.',
      'Nothing runs on its own. The field only runs when you press the button.',
    ],
    targets: ['[data-tour="change-input"]', '[data-tour="simulate-button"]'],
    placement: 'top',
    waitOn: 'analysis',
    enter: 'prepareSimulation',
  },
  {
    id: 'impact',
    eyebrow: 'Step 6 · Simulation results',
    title: 'What the change would do',
    points: [
      'The comparison is against the baseline fingerprint shown above it, which has not moved.',
      'You get the effort delta, the dependencies the change adds, the requirements it touches, new risks and the decisions still open.',
      'Until you apply it, everything here is hypothetical.',
    ],
    targets: ['[data-tour="impact"]'],
    placement: 'left',
    waitOn: 'sim',
    waitTitle: 'Simulate a change to carry on',
    waitBody: 'Type one new requirement in Simulate a change and press Simulate impact. The tour continues with the result.',
    enter: 'openInspector',
  },
  {
    id: 'apply',
    eyebrow: 'Step 7 · Apply or discard',
    title: 'Apply, and only then the scope moves',
    points: [
      'Apply merges the requirement into the working project, changes the baseline fingerprint and updates the client brief.',
      'It asks once before it does that.',
      'Discard throws the simulation away and leaves the baseline exactly as it was.',
    ],
    targets: ['[data-tour="apply"]', '[data-tour="discard"]'],
    placement: 'left',
    waitOn: 'sim',
    waitTitle: 'Apply the change to carry on',
    waitBody: 'Press Apply to project and confirm. The tour continues with the updated brief.',
    enter: 'openInspector',
  },
  {
    id: 'brief-document',
    eyebrow: 'Step 8 · Updated client brief',
    title: 'The brief you can send',
    points: [
      'Confirmed requirements, open questions, acceptance criteria and the illustrative effort are consolidated into one document.',
      'It is the original brief plus what the applied change added, so the client can compare the two without hunting for edits.',
      'Copy brief puts the whole thing on your clipboard to send for approval or correction.',
    ],
    targets: ['[data-tour="brief-document"]'],
    placement: 'center',
    waitOn: 'applied',
    waitTitle: 'Apply a change to see the updated brief',
    waitBody: 'The updated brief is written when a simulated change is applied. The tour waits for that.',
    enter: 'openUpdatedBrief',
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
