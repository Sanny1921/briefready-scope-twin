/*
  The written guide behind the Help button. Every sentence here describes what
  this build actually does: a section for a feature that does not exist yet
  says so instead of describing a screen the user will never find.
*/
export const GUIDE_SECTIONS = [
  {
    id: 'getting-started',
    title: 'Getting started',
    stepId: 'brief',
    intro: 'Scope Twin turns a client brief into a testable scope, then lets you try a change before you commit to it.',
    points: [
      'Paste the brief and press Analyse brief. You get requirements marked confirmed, unclear or missing, a dependency graph and an effort range.',
      'Describe one new requirement in Simulate a change to see its impact without touching the project.',
      'Apply the change to move the scope and produce an updated brief you can send to the client.',
      'Nothing needs an account. Analysed briefs are saved in this browser under Projects.',
    ],
  },
  {
    id: 'brief-analysis',
    title: 'Project brief analysis',
    stepId: 'analysis',
    intro: 'The brief is read in two passes: a rules pass that always runs, then a model pass when one is available.',
    points: [
      'Every requirement keeps a quote from the brief as evidence, so you can check the reading instead of trusting it.',
      'Reading usually takes five to ten seconds. If the model is unavailable the rules pass still returns a scope, and the interface says so.',
      'A longer, more specific brief produces a sharper scope. Vague sentences come back as unclear rather than being filled in silently.',
    ],
  },
  {
    id: 'requirements',
    title: 'Requirements and ambiguity',
    stepId: 'analysis',
    intro: 'Four states, and each one tells you what to do next.',
    points: [
      'Confirmed: the brief states it. Safe to build.',
      'Unclear: the brief mentions it but leaves the detail open. It needs a client answer.',
      'Missing: the project implies it and the brief never says it. Also a client question.',
      'Proposed: suggested by Scope Twin, never counted as agreed. Assumptions and clarification questions sit with the requirement.',
    ],
  },
  {
    id: 'graph',
    title: 'Dependency graph',
    stepId: 'graph',
    intro: 'The graph is the same scope drawn as work that depends on other work.',
    points: [
      'Each card is a requirement, coloured by state. A line means one requirement cannot be finished before the other.',
      'Requirements with the most lines pointing at them are the ones to settle first; they decide the implementation order.',
      'Select a card to read its evidence, what it needs, what it unlocks and how confident the reading is.',
    ],
  },
  {
    id: 'effort',
    title: 'Effort estimation',
    stepId: 'effort',
    intro: 'Effort is a range in hours, built from work items rather than a single guess.',
    points: [
      'Work shared by several requirements is counted once, so reused work is never charged twice.',
      'The cost line is hours multiplied by the rate you set in the rail. Change the rate and the figure follows.',
      'It is an illustrative planning assumption, not a quote and not a delivery commitment.',
    ],
  },
  {
    id: 'personas',
    title: 'Four reviewers',
    stepId: 'personas',
    intro: 'The same plan read by five different interests, then their answers to each other.',
    points: [
      'The client, the developer, the person using it and whoever guards the data each raise their own findings on the same requirements. There is no investor voice: a shop owner paying for their own site has none.',
      'Every finding names its requirement, how much it matters and what that reviewer wants. Where two of them disagree, the other answers, and an answer left unsettled says the client decides.',
      'The questions at the end are the ones to take back to the client before anything is quoted.',
    ],
  },
  {
    id: 'simulation',
    title: 'Scope Twin simulation',
    stepId: 'simulate',
    intro: 'Optional. One change at a time, compared against the baseline you already have.',
    points: [
      'You do not have to simulate anything: the client brief is ready to send straight after the analysis, from Export in the header.',
      'Type one new requirement and press Simulate impact. The baseline is not modified: the change is built beside it.',
      'The result lists the effort delta, dependencies added, requirements affected, new risks and the decisions still open.',
      'Apply merges the change and changes the fingerprint. Discard leaves the baseline exactly as it was.',
    ],
  },
  {
    id: 'scenarios',
    title: 'Scenario comparison',
    intro: 'Side-by-side saved scenarios are not in this build yet.',
    points: [
      'There is no scenario store to create, name and compare several what-if versions in one view.',
      'What you can do today: every analysed brief is saved under Projects, so you can reopen one, apply a change and compare versions by their baseline fingerprints.',
      'The walkthrough skips this step rather than showing a screen that does not exist.',
    ],
  },
  {
    id: 'client-brief',
    title: 'Client brief and export',
    stepId: 'brief-document',
    intro: 'The client-ready brief is written as soon as the brief is analysed, and updated when you apply a change.',
    points: [
      'Export in the header opens it at any point after the analysis: PDF, Word, Markdown or a share link.',
      'It consolidates confirmed requirements, open questions, proposed items and the illustrative effort range.',
      'It is the original brief plus what the applied change added, with the new fingerprint, so the client can see both versions.',
      'Copy brief puts the whole document on your clipboard to send for approval or correction.',
    ],
  },
  {
    id: 'faq',
    title: 'Frequently asked questions',
    intro: 'The short answers.',
    points: [
      'Does it need an account? No. There is no sign-in, and nothing about the guide is sent anywhere.',
      'Where is my work kept? Analysed briefs are saved in this browser on this device. Clearing site data clears them.',
      'Can I undo an applied change? Not inside the app. Applying rewrites the working project and its saved copy, so keep the previous fingerprint if you may need to go back.',
      'Why is a requirement marked missing? The brief never mentions work the rest of the project implies. It is a question for the client, not a guess.',
      'How do I see this tour again? Press Guide in the header, then Start guided tour.',
    ],
  },
]
