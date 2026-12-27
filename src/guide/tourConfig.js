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
    id: 'example',
    label: 'Try it with the sample brief',
    title: 'Start with the example brief',
    points: [
      'One tap fills the box with a real client brief, so the whole flow can be seen without typing a word.',
      'You can paste your own brief instead at any time; the tour only waits for the box to have something in it.',
    ],
    targets: ['[data-tour="example-brief"]'],
    placement: 'bottom',
    waitOn: 'brief',
    waitTargets: ['[data-tour="example-brief"]'],
    waitTitle: 'Tap Use example brief',
    waitBody: 'It puts a real client brief in the box. The tour moves on the moment you tap it.',
    autoNext: true,
  },
  {
    id: 'analyse-action',
    label: 'Read the brief',
    title: 'Now press Analyse brief',
    points: [
      'Reading usually takes five to ten seconds. Nothing is judged on the writing, only on what the brief does and does not say.',
    ],
    targets: ['[data-tour="analyse"]'],
    placement: 'top',
    waitOn: 'analysis',
    waitTargets: ['[data-tour="analyse"]'],
    waitTitle: 'Press Analyse brief',
    waitBody: 'It reads the brief and marks every requirement. The tour picks up as soon as they appear.',
    autoNext: true,
  },
  {
    id: 'analysis',
    label: 'Project analysis',
    title: 'Confirmed, unclear and missing',
    points: [
      'Every requirement read from the brief is listed on the left, marked confirmed when the words are there, unclear when they are vague, missing when the brief never mentions work the project implies.',
      'The panel counts the three states, so you can see how much of this scope is actually settled before you read a single card.',
      'Select any requirement to see the sentence it came from, the assumptions behind it and the question a client still has to answer.',
    ],
    targets: ['[data-tour="status-mix"]', '[data-tour="requirements-list"]'],
    placement: 'left',
    waitOn: 'analysis',
    waitTitle: 'Analyse a brief to carry on',
    waitBody: 'Paste the client brief and press Analyse brief. The tour picks up here as soon as the requirements appear.',
    enter: 'openInspector',
  },
  {
    id: 'personas',
    label: 'Four reviewers',
    title: 'Have four reviewers read the plan',
    points: [
      'One plan, four readers: the client paying for it, the developer who has to build it, the person using it, and whoever guards the data. No investor voice: the owner is paying for this themselves.',
      'Every finding names its requirement, how much it matters and what that reviewer wants. Where two of them disagree, the other one answers, and an answer that is not settled says so.',
      'The questions at the end are the ones to take back to the client before anything is quoted or planned.',
    ],
    targets: ['[data-tour="personas"]'],
    placement: 'left',
    enter: 'openPersonas',
    exit: 'closePersonas',
  },
  {
    id: 'advisor',
    label: 'Requirement advisor',
    title: 'Could this be done another way?',
    points: [
      'Ask this about any requirement: it answers whether the requirement is actually needed, essential, useful, optional or undecided, and gives the reasons.',
      'Then the alternatives. Take login: if the client does not want it, anonymous session tracking, first-party cookies, magic links or passkeys can reach the same outcome.',
      'Each option carries its advantages, its disadvantages, its privacy line and its trade-off, plus the effort, dependencies and risk it recalculates.',
    ],
    targets: ['[data-tour="advisor"]'],
    placement: 'left',
    waitOn: 'advised',
    waitTargets: ['[data-tour="advisor"]'],
    waitTitle: 'Press Could this be done another way?',
    waitBody: 'The requirement is open in the panel. This control answers it: is it needed, what breaks without it, and the alternatives with their trade-offs. The tour moves on once it opens.',
    autoNext: true,
    enter: 'openAdvisor',
  },
  {
    id: 'graph',
    label: 'Dependency graph',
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
    label: 'Effort estimation',
    title: 'Hours, and what those hours cost',
    points: [
      'Effort is a range, built from work items. Work shared by several requirements is counted once, so reused work is never charged twice.',
      'The cost line is only hours multiplied by the rate you set. Change the rate and the number follows.',
      'These are planning assumptions, not a delivery commitment or a quote.',
    ],
    targets: ['[data-tour="effort"]'],
    placement: 'right',
    waitOn: 'analysis',
  },
  {
    id: 'simulate',
    label: 'Simulate a change',
    title: 'Optional: try the change before you commit',
    points: [
      'Optional step. The client brief is already ready to send once the brief is analysed: Export in the header gives PDF, Word, Markdown and a share link, with no simulation.',
      'Type one new requirement here, for example: Add subscription-based payments to the existing e-commerce platform.',
      'Press Simulate impact. The project is not touched: the change is built beside your baseline and compared with it.',
    ],
    targets: ['[data-tour="change-input"]', '[data-tour="simulate-button"]'],
    placement: 'top',
    waitOn: 'sim',
    waitTargets: ['[data-tour="simulate-button"]'],
    waitTitle: 'Press Simulate impact, or skip it',
    waitBody: 'This step is optional: the client brief is already ready to send from Export in the header. Press Simulate impact to try a change and the tour carries on by itself, or press Skip this step to go straight on.',
    autoNext: true,
    enter: 'prepareSimulation',
  },
  {
    id: 'impact',
    label: 'Simulation results',
    title: 'What the change would do',
    points: [
      'The comparison runs against this baseline fingerprint, which has not moved. Only Apply moves it.',
      'Requirements, dependency links and the effort range, before and after, with the change on the right of each line.',
      'Further down the same panel: the requirements the change touches, the new risks and the decisions still open.',
    ],
    targets: ['[data-tour="baseline"]', '[data-tour="impact"]'],
    placement: 'left',
    waitOn: 'sim',
    waitTitle: 'Simulate a change to carry on',
    waitBody: 'Type one new requirement in Simulate a change and press Simulate impact. The tour continues with the result.',
    enter: 'openInspector',
  },
  {
    id: 'apply',
    label: 'Apply or discard',
    title: 'Apply, and only then the scope moves',
    points: [
      'Apply merges the requirement into the working project, changes the baseline fingerprint and updates the client brief. It asks once, and the tour waits for that confirmation.',
      'Discard throws the simulation away and leaves the baseline exactly as it was.',
    ],
    targets: ['[data-tour="confirm-apply"]', '[data-tour="apply"]', '[data-tour="discard"]'],
    placement: 'left',
    waitOn: 'applied',
    waitTargets: ['[data-tour="confirm-apply"]', '[data-tour="apply"]'],
    waitTitle: 'Press Apply to project, then Confirm apply',
    waitBody: 'The requirement is merged in and the baseline fingerprint changes. The tour moves on by itself once it is applied.',
    autoNext: true,
    enter: 'openInspector',
  },
  {
    id: 'brief-document',
    label: 'Updated client brief',
    title: 'The brief you can send',
    points: [
      'The brief was ready to send straight after the analysis. Applying the change updated it in place: new fingerprint, new effort range, not a separate document.',
      'Below it, confirmed requirements, the open questions and the proposed items are grouped, so the client can approve or correct them line by line.',
      'Copy brief copies the whole document. Export in the header also gives PDF, Word, Markdown and a share link.',
    ],
    targets: ['[data-tour="brief-head"]'],
    placement: 'center',
    waitOn: 'applied',
    waitTitle: 'Apply a change to see the updated brief',
    waitBody: 'The brief itself was ready to send as soon as the brief was analysed: Export in the header gives PDF, Word, Markdown and a share link. This last step shows that same brief after an applied change.',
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
