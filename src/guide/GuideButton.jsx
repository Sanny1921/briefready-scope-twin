import { useTour } from './TourContext.jsx'

/*
  The one control that is always there. It opens the written guide, which is
  also where the tour is started, resumed or restarted.
*/
export default function GuideButton({ block = false }) {
  const { openPanel } = useTour()
  return (
    <button
      type="button"
      className={`s-guide-btn${block ? ' s-guide-block' : ''}`}
      data-tour="help"
      onClick={openPanel}
      aria-label="Open the user guide"
    >
      <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <circle cx="7" cy="7" r="5.6" stroke="currentColor" strokeWidth="1.4" />
        <path d="M5.4 5.4a1.7 1.7 0 1 1 2.3 1.6c-.5.2-.7.6-.7 1.1v.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="7" cy="10.1" r="0.75" fill="currentColor" />
      </svg>
      <span className="s-guide-label">Guide</span>
    </button>
  )
}
