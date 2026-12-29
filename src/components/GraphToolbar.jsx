const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'unclear', label: 'Unclear' },
  { key: 'missing', label: 'Missing' },
  { key: 'proposed', label: 'Proposed' },
]

/*
  The controls that belong to the canvas: what it holds, what it shows, and the
  three view actions. Every button here drives the React Flow instance that the
  graph owns; nothing is a placeholder.
*/
export default function GraphToolbar({
  requirements = 0,
  dependencies = 0,
  low = 0,
  high = 0,
  filter = 'all',
  onFilter,
  onOpenDrawer,
  drawerOpen = false,
  onFit,
  onAutoLayout,
  onFullscreen,
  fullscreen = false,
  chipLabel,
  onChip,
}) {
  return (
    <div className="s-graph-bar" data-tour="stage-head">
      <div className="s-graph-id">
        <span className="s-graph-glyph" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
            <circle cx="4" cy="4" r="2.1" stroke="currentColor" strokeWidth="1.3" />
            <circle cx="12" cy="8" r="2.1" stroke="currentColor" strokeWidth="1.3" />
            <circle cx="4" cy="12" r="2.1" stroke="currentColor" strokeWidth="1.3" />
            <path d="M5.9 4.8 10.2 7M5.9 11.2 10.2 9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </span>
        <div className="s-graph-titles">
          <h2 className="s-graph-title" id="graph-heading">
            Dependency graph
          </h2>
          <div className="s-graph-meta">
            {requirements} requirements · {dependencies} links · {low}–{high} h
          </div>
        </div>
      </div>

      <div className="s-graph-tools">
        <div className="s-filters" role="group" aria-label="Show only requirements with this status">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              className="s-filter"
              data-active={filter === item.key ? 'true' : 'false'}
              aria-pressed={filter === item.key}
              onClick={() => onFilter && onFilter(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <span className="s-tool-div" aria-hidden="true" />

        <button
          type="button"
          className="s-tool-btn"
          data-tour="requirements"
          aria-expanded={drawerOpen ? 'true' : 'false'}
          aria-controls="requirements-drawer"
          title="Show the requirements list"
          onClick={onOpenDrawer}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 4h10M3 8h10M3 12h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <span className="s-tool-label">Requirements</span>
          <span className="s-tool-count">{requirements}</span>
        </button>

        <span className="s-tool-div" aria-hidden="true" />

        <button type="button" className="s-tool-btn s-tool-wide" onClick={onFit} title="Fit every requirement in view" aria-label="Fit view">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M2.5 6V3.5a1 1 0 0 1 1-1H6M10 2.5h2.5a1 1 0 0 1 1 1V6M13.5 10v2.5a1 1 0 0 1-1 1H10M6 13.5H3.5a1 1 0 0 1-1-1V10"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
          <span className="s-tool-label">Fit view</span>
        </button>

        <button
          type="button"
          className="s-tool-btn s-tool-wide"
          aria-label="Auto layout"
          onClick={onAutoLayout}
          title="Re-run the automatic dependency layout and fit it to the canvas"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <rect x="2.2" y="2.2" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
            <rect x="8.8" y="8.8" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
            <path d="M7.2 4.7h3.4a1 1 0 0 1 1 1v3.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
          <span className="s-tool-label">Auto layout</span>
        </button>

        <button
          type="button"
          className="s-tool-btn s-tool-icon s-tool-corner"
          onClick={onFullscreen}
          aria-label={fullscreen ? 'Leave fullscreen' : 'Fullscreen'}
          aria-pressed={fullscreen}
          title={fullscreen ? 'Leave fullscreen (Esc)' : 'Fill the screen with the graph (Esc to leave)'}
        >
          {fullscreen ? (
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M6 2.5v2.4a1 1 0 0 1-1 1H2.5M10 2.5v2.4a1 1 0 0 0 1 1h2.5M6 13.5v-2.4a1 1 0 0 0-1-1H2.5M10 13.5v-2.4a1 1 0 0 1 1-1h2.5"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M2.5 6V3.5a1 1 0 0 1 1-1H6M10 2.5h2.5a1 1 0 0 1 1 1V6M13.5 10v2.5a1 1 0 0 1-1 1H10M6 13.5H3.5a1 1 0 0 1-1-1V10"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
          )}
        </button>

        {chipLabel && onChip ? (
          <button type="button" className="s-head-chip" onClick={onChip}>
            {chipLabel}
          </button>
        ) : null}
      </div>
    </div>
  )
}
