/*
  The small picture in the welcome modal: a brief turning into linked
  requirements, then into outcomes. Drawn in the product's own colours, so it
  reads as part of the interface rather than an illustration bolted on.
*/
export default function BriefVisual() {
  return (
    <svg className="guide-visual" viewBox="0 0 320 132" role="img" aria-label="A project brief becoming connected requirements, then a simulated outcome">
      <defs>
        <linearGradient id="guide-visual-brief" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#f0f3f7" />
        </linearGradient>
      </defs>

      {/* the brief */}
      <g className="gv-brief">
        <rect x="4" y="18" width="72" height="96" rx="10" fill="url(#guide-visual-brief)" stroke="#e2e7ee" />
        <rect x="14" y="32" width="44" height="5" rx="2.5" fill="#192e50" opacity="0.75" />
        <rect x="14" y="44" width="52" height="4" rx="2" fill="#98a2b3" opacity="0.55" />
        <rect x="14" y="55" width="40" height="4" rx="2" fill="#98a2b3" opacity="0.55" />
        <rect x="14" y="66" width="48" height="4" rx="2" fill="#98a2b3" opacity="0.4" />
        <rect x="14" y="84" width="30" height="12" rx="6" fill="#f47716" opacity="0.16" />
      </g>

      {/* brief -> requirements */}
      <path d="M78 66h24" stroke="#d8dee7" strokeWidth="1.5" strokeDasharray="3 3" />
      <path d="M100 66l6-3.5v7L100 66z" fill="#d8dee7" />

      {/* requirements */}
      <g className="gv-reqs">
        {[
          { y: 30, colour: '#16845b', width: 44 },
          { y: 62, colour: '#d99120', width: 52 },
          { y: 94, colour: '#3166c8', width: 38 },
        ].map((node, index) => (
          <g key={node.y} className={`gv-node gv-node-${index}`}>
            <circle cx="118" cy={node.y} r="6.5" fill={node.colour} />
            <rect x="132" y={node.y - 6} width={node.width} height="12" rx="4" fill="#ffffff" stroke="#e2e7ee" />
            <rect x="138" y={node.y - 2} width={node.width - 14} height="4" rx="2" fill={node.colour} opacity="0.45" />
          </g>
        ))}
        <path d="M118 30v64" stroke="#e2e7ee" strokeWidth="1.5" strokeDasharray="3 3" />
        <path d="M118 30l60 32M118 94l60-32" stroke="#e2e7ee" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.7" />
      </g>

      {/* requirements -> outcomes */}
      <path d="M204 66h20" stroke="#d8dee7" strokeWidth="1.5" strokeDasharray="3 3" />
      <path d="M220 66l6-3.5v7L220 66z" fill="#d8dee7" />

      {/* outcomes */}
      <g className="gv-outcomes">
        <rect x="228" y="24" width="88" height="84" rx="10" fill="#192e50" />
        <rect x="238" y="40" width="34" height="6" rx="3" fill="#ffffff" opacity="0.28" />
        <rect x="238" y="58" width="52" height="6" rx="3" fill="#ffffff" opacity="0.55" />
        <rect x="238" y="74" width="68" height="6" rx="3" fill="#f47716" />
        <rect x="238" y="90" width="44" height="6" rx="3" fill="#ffffff" opacity="0.35" />
      </g>
    </svg>
  )
}
