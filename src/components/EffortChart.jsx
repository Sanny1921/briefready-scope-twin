import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

function Tip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null
  const item = payload.find((entry) => entry.dataKey === 'span')
  if (!item) return null
  const row = item.payload
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[#0f1520] px-2.5 py-1.5 text-[11.5px]">
      <div className="font-semibold">{label}</div>
      <div className="mono text-[var(--muted)]">
        {row.low}–{row.high} h
      </div>
    </div>
  )
}

export default function EffortChart({ before, after }) {
  const data = [
    { name: 'Before', low: before.low, high: before.high, span: before.high - before.low },
    { name: 'After', low: after.low, high: after.high, span: after.high - after.low },
  ]
  const max = Math.max(before.high, after.high) * 1.15

  return (
    <div style={{ height: 168 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barCategoryGap="34%">
          <XAxis dataKey="name" tick={{ fill: '#93a1b5', fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis domain={[0, max]} hide />
          <Tooltip content={<Tip />} cursor={{ fill: 'rgba(148,163,184,0.06)' }} />
          <Bar dataKey="low" stackId="range" fill="rgba(148,163,184,0.18)" isAnimationActive={false} />
          <Bar dataKey="span" stackId="range" radius={[6, 6, 0, 0]} isAnimationActive={false}>
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.name === 'After' ? '#fb923c' : 'rgba(148,163,184,0.55)'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
