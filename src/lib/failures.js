// Plain-English failure descriptions for every call and screen.
//
// Nothing here shows a code, a stack or an internal term. The technical error
// stays in the console (logged by the caller) so it can still be debugged.

const NETWORK = 'Check your connection, then try again.'

const SENTENCES = {
  analyse: {
    network: 'The brief could not be sent for analysis. ' + NETWORK,
    timeout: 'The analysis took longer than we allow and was stopped. Nothing you typed is lost. Try again.',
    shape: 'The analysis came back in a form this screen could not read. Try again, and if it repeats, start over.',
    server: 'The analysis could not run on this brief. Try again in a moment.',
    unknown: 'The analysis could not finish. Nothing you typed is lost. Try again.',
  },
  simulate: {
    network: 'The change could not be sent. ' + NETWORK,
    timeout: 'Simulating the change took longer than we allow and was stopped. Your project is unchanged. Try again.',
    shape: 'The simulated result came back in a form this screen could not read. Try again.',
    server: 'The change could not be simulated. Your project is unchanged. Try again.',
    unknown: 'The change could not be simulated. Your project is unchanged. Try again.',
  },
  apply: {
    network: 'The change could not be sent. ' + NETWORK,
    timeout: 'Applying the change took longer than we allow and was stopped. Your project is unchanged. Try again.',
    shape: 'The applied result came back in a form this screen could not read. Try again.',
    server: 'The change could not be applied. Your project is unchanged. Try again.',
    unknown: 'The change could not be applied. Your project is unchanged. Try again.',
  },
  projects: {
    unknown: 'Your projects could not be saved on this device. The project you are working on stays open in this session.',
  },
  brief: {
    network: 'The brief could not be built. Check your connection, then try again.',
    timeout: 'Building the brief took longer than we allow and was stopped. Try again.',
    shape: 'The brief came back in a form this screen could not read. Try again, and if it repeats, close and open the sheet.',
    server: 'The brief could not be built. Try again in a moment.',
    unknown: 'The brief could not be built. Try again.',
  },
  share: {
    network: 'The link could not be created. Check your connection, then try again.',
    timeout: 'Creating the link took longer than we allow and was stopped. Nothing was sent to anyone. Try again.',
    shape: 'The link could not be created, because the reply carried no link. Try again, and if it repeats, close and open the sheet.',
    server: 'The link could not be created. Nothing was sent to anyone. Try again in a moment.',
    unknown: 'The link could not be created. Nothing was sent to anyone. Try again.',
  },
  answer: {
    network: 'Your answer could not be sent. Check your connection, then try again.',
    timeout: 'Sending your answer took longer than we allow and was stopped. Nothing was saved. Try again.',
    shape: 'Your answer could not be saved, because the reply came back in a form this page could not read. Try again.',
    server: 'Your answer could not be saved. Try again in a moment, or send it to whoever shared this brief.',
    unknown: 'Your answer could not be saved. Try again.',
  },
  file: {
    network: 'The file could not be prepared. Check your connection, then try again.',
    timeout: 'Preparing the file took longer than we allow and was stopped. Try again.',
    shape: 'The file came back in a form this browser could not save. Try again.',
    server: 'The file could not be prepared. Try again in a moment.',
    unknown: 'The file could not be prepared. Try again.',
  },
  team: {
    network: 'The team could not be sent for scheduling. Check your connection, then try again.',
    timeout: 'Scheduling took longer than we allow and was stopped. Your team and your project are unchanged. Try again.',
    shape: 'The schedule came back in a form this screen could not read. Try again, and if it repeats, close and open the sheet.',
    server: 'This team could not be scheduled. Try again in a moment.',
    unknown: 'This team could not be scheduled. Your project is unchanged. Try again.',
  },
  crash: {
    unknown: 'Something in this screen broke. Every analysed brief is saved on this device, so your projects are still in the list.',
  },
  page: {
    unknown: 'The page could not finish loading. Check your connection, then reload.',
  },
}

function kindOf(error) {
  const code = error && error.code
  if (code === 'timeout' || code === 'network' || code === 'shape' || code === 'server') return code
  return 'unknown'
}

export function describe(kind, error) {
  const table = SENTENCES[kind] || SENTENCES.analyse
  const key = kindOf(error)
  const sentence = table[key] || table.unknown
  // A server message written for people ("The brief is too short to analyse…")
  // is the most useful sentence there is, so it wins when it is plainly prose.
  const serverText = error && error.code === 'server' ? String(error.message || '').trim() : ''
  const usable = serverText && serverText.length < 160 && !/error|undefined|null|stack|http \d/i.test(serverText)
  return {
    kind,
    code: key,
    sentence: usable ? serverText : sentence,
    canRetry: kind !== 'page',
    canStartOver: true,
  }
}

// Log the technical detail for us, keep it off the screen.
export function logFailure(where, error) {
  if (typeof console === 'undefined') return
  console.error('[BriefReady] ' + where + ' failed:', error)
}
