import { useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlow, Background, BackgroundVariant, Controls, Handle, MarkerType, Position } from '@xyflow/react'
import '@xyflow/react/dist/style.css'

const NODE_WIDTH = 216
const NODE_HEIGHT = 118
const COL_GAP = 88
const ROW_GAP = 30
const DRAG_THRESHOLD_PX = 6

const STATUS_LABEL = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing',
  proposed: 'Proposed',
}

function ReqNode({ data }) {
  const classes = ['req-node', data.status]
  if (data.proposed) classes.push('proposed')
  if (data.affected) classes.push('affected')
  if (data.dimmed) classes.push('dimmed')
  if (data.selected) classes.push('selected')
  const status = data.proposed ? 'proposed' : data.status

  return (
    <div className={classes.join(' ')}>
      <Handle type="target" position={Position.Left} className="rf-handle" isConnectable={false} />
      <Handle type="source" position={Position.Right} className="rf-handle" isConnectable={false} />
      <div className={`req-head status-bg-${status}`}>
        <span className="req-id">{data.id}</span>
        <span className={`req-status status-${status}`}>{STATUS_LABEL[status] || status}</span>
      </div>
      <div className="req-title">{data.title}</div>
      {data.category ? <div className="req-cat">{data.category}</div> : null}
    </div>
  )
}

const nodeTypes = { req: ReqNode }

const EDGE_GAP = 22
const EDGE_RADIUS = 12

function roundedPolyline(points, radius) {
  if (points.length < 2) return ''
  let d = `M ${points[0][0]},${points[0][1]}`
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = points[i - 1]
    const [cx, cy] = points[i]
    const [nx, ny] = points[i + 1]
    const inLen = Math.hypot(cx - px, cy - py)
    const outLen = Math.hypot(nx - cx, ny - cy)
    const r = Math.min(radius, inLen / 2, outLen / 2)
    if (r < 0.5) {
      d += ` L ${cx},${cy}`
      continue
    }
    const ax = cx - ((cx - px) / inLen) * r
    const ay = cy - ((cy - py) / inLen) * r
    const bx = cx + ((nx - cx) / outLen) * r
    const by = cy + ((ny - cy) / outLen) * r
    d += ` L ${ax},${ay} Q ${cx},${cy} ${bx},${by}`
  }
  const last = points[points.length - 1]
  d += ` L ${last[0]},${last[1]}`
  return d
}

function RoutedEdge({ sourceX, sourceY, targetX, targetY, style, markerEnd, data }) {
  const lane = data && data.lane !== undefined ? data.lane : null
  const points =
    lane === null
      ? [
          [sourceX, sourceY],
          [(sourceX + targetX) / 2, sourceY],
          [(sourceX + targetX) / 2, targetY],
          [targetX, targetY],
        ]
      : [
          [sourceX, sourceY],
          [sourceX + EDGE_GAP, sourceY],
          [sourceX + EDGE_GAP, lane],
          [targetX - EDGE_GAP, lane],
          [targetX - EDGE_GAP, targetY],
          [targetX, targetY],
        ]
  return (
    <path
      className="react-flow__edge-path"
      d={roundedPolyline(points, EDGE_RADIUS)}
      fill="none"
      style={style}
      markerEnd={markerEnd}
    />
  )
}

const edgeTypes = { routed: RoutedEdge }

function layout(nodes, edges) {
  const dependsOn = new Map(nodes.map((node) => [node.id, []]))
  edges.forEach((edge) => {
    if (dependsOn.has(edge.from)) dependsOn.get(edge.from).push(edge.to)
  })

  const depth = new Map()
  const visiting = new Set()
  const resolve = (id) => {
    if (depth.has(id)) return depth.get(id)
    if (visiting.has(id)) return 0
    visiting.add(id)
    const deps = dependsOn.get(id) || []
    const value = deps.length ? 1 + Math.max(...deps.map(resolve)) : 0
    visiting.delete(id)
    depth.set(id, value)
    return value
  }
  nodes.forEach((node) => resolve(node.id))

  const columns = new Map()
  return nodes.map((node) => {
    const column = depth.get(node.id) || 0
    const row = columns.get(column) || 0
    columns.set(column, row + 1)
    return {
      id: node.id,
      type: 'req',
      position: {
        x: column * (NODE_WIDTH + COL_GAP),
        y: row * (NODE_HEIGHT + ROW_GAP),
      },
      data: node,
      draggable: false,
      selectable: true,
    }
  })
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'unclear', label: 'Unclear' },
  { key: 'missing', label: 'Missing' },
  { key: 'proposed', label: 'Proposed' },
]

export default function DependencyGraph({ graph, affectedIds = [], newIds = [], onSelect }) {
  const [compact, setCompact] = useState(() => (typeof window === 'undefined' ? false : window.innerWidth < 640))
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const flowRef = useRef(null)
  const pressRef = useRef({ x: 0, y: 0 })
  const draggedRef = useRef(false)

  useEffect(() => {
    const onResize = () => {
      const nextCompact = window.innerWidth < 640
      setCompact(nextCompact)
      if (flowRef.current && !nextCompact) setTimeout(() => flowRef.current.fitView({ padding: 0.08 }), 80)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const affected = useMemo(() => new Set(affectedIds), [affectedIds])
  const added = useMemo(() => new Set(newIds), [newIds])

  const neighbours = useMemo(() => {
    if (!selected) return null
    const set = new Set([selected])
    graph.edges.forEach((edge) => {
      if (edge.from === selected) set.add(edge.to)
      if (edge.to === selected) set.add(edge.from)
    })
    return set
  }, [selected, graph])

  const nodes = useMemo(
    () =>
      layout(
        graph.nodes.map((node) => {
          const status = node.proposed || added.has(node.id) ? 'proposed' : node.status
          const matches = filter === 'all' || status === filter
          return {
            ...node,
            status,
            affected: affected.has(node.id),
            proposed: node.proposed || added.has(node.id),
            dimmed: !matches || (neighbours ? !neighbours.has(node.id) : false),
            selected: selected === node.id,
          }
        }),
        graph.edges,
      ),
    [graph, affected, added, filter, neighbours, selected],
  )

  const translateExtent = useMemo(() => {
    if (!nodes.length) return undefined
    const margin = 130
    const xs = nodes.map((node) => node.position.x)
    const ys = nodes.map((node) => node.position.y)
    return [
      [Math.min(...xs) - margin, Math.min(...ys) - margin],
      [Math.max(...xs) + NODE_WIDTH + margin, Math.max(...ys) + NODE_HEIGHT + margin],
    ]
  }, [nodes])

  const edges = useMemo(() => {
    const columnOf = new Map(
      nodes.map((node) => [node.id, Math.round(node.position.x / (NODE_WIDTH + COL_GAP))]),
    )
    let laneCount = 0
    return graph.edges.map((edge) => {
        const isNew = added.has(edge.from) || added.has(edge.to)
        const connected = selected ? edge.from === selected || edge.to === selected : false
        const dim = Boolean(selected) && !connected
        return {
          id: `${edge.from}-${edge.to}`,
          source: edge.to,
          target: edge.from,
          animated: false,
          type: 'routed',
          data: (() => {
            const span = (columnOf.get(edge.from) || 0) - (columnOf.get(edge.to) || 0)
            if (span <= 1) return {}
            const lane = -40 - laneCount * 16
            laneCount += 1
            return { lane }
          })(),
          style: {
            stroke: connected
              ? 'rgba(13,148,136,0.95)'
              : isNew
                ? 'rgba(37,99,235,0.75)'
                : dim
                  ? 'rgba(148,163,184,0.28)'
                  : 'rgba(100,116,139,0.55)',
            strokeWidth: connected ? 2.4 : isNew ? 2 : 1.4,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: connected ? 'rgba(13,148,136,0.95)' : isNew ? 'rgba(37,99,235,0.8)' : 'rgba(100,116,139,0.6)',
            width: 14,
            height: 14,
          },
        }
      })
  }, [graph, added, selected, filter, nodes])

  const onPointerDown = (event) => {
    pressRef.current = { x: event.clientX, y: event.clientY }
    draggedRef.current = false
  }

  const onPointerMove = (event) => {
    if (!event.buttons) return
    const dx = event.clientX - pressRef.current.x
    const dy = event.clientY - pressRef.current.y
    if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) draggedRef.current = true
  }

  const onNodeClick = (_event, node) => {
    // A press that moved is a pan, not a selection.
    if (draggedRef.current) return
    setSelected(node.id)
    if (onSelect) onSelect(node.id)
  }

  return (
    <section className="section section-canvas" aria-labelledby="graph-heading">
      <div className="section-head">
        <div>
          <div className="eyebrow">Step 3 · See what needs what</div>
          <h2 className="h-section" id="graph-heading">
            What needs what
          </h2>
          <p className="section-desc">
            Arrows point from a prerequisite to the requirement that needs it. Select a requirement to highlight what
            connects to it.
          </p>
        </div>
        <div className="row" role="group" aria-label="Highlight requirements by status">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              className="chip"
              data-active={filter === item.key}
              aria-pressed={filter === item.key}
              onClick={() => setFilter(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="graph-toolbar">
        <div className="legend">
          <span className="legend-item">
            <span className="legend-dot" style={{ background: 'var(--confirmed)' }} aria-hidden="true" /> Confirmed
          </span>
          <span className="legend-item">
            <span className="legend-dot" style={{ background: 'var(--unclear)' }} aria-hidden="true" /> Unclear
          </span>
          <span className="legend-item">
            <span className="legend-dot" style={{ background: 'var(--missing)' }} aria-hidden="true" /> Missing
          </span>
          <span className="legend-item">
            <span className="legend-dot" style={{ background: 'var(--proposed)' }} aria-hidden="true" /> Proposed /
            affected
          </span>
        </div>
        {selected ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>
            Clear highlight
          </button>
        ) : null}
      </div>

      {!graph.edges.length ? (
        <div style={{ padding: '0 24px 16px' }}>
          <div className="empty">
            No dependency links found. Every requirement in this brief stands alone, so a change to one does not drag
            another with it.
          </div>
        </div>
      ) : null}

      <div
        className="graph-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        style={{
          height: compact
            ? 'min(560px, 66vh)'
            : `clamp(280px, ${Math.min(480, 200 + graph.nodes.length * 46)}px, 480px)`,
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView={!compact}
          fitViewOptions={{ padding: 0.08, minZoom: 0.2 }}
          defaultViewport={compact ? { x: 20, y: 112, zoom: 1 } : undefined}
          onInit={(instance) => {
            flowRef.current = instance
            if (!compact) setTimeout(() => instance.fitView({ padding: 0.08 }), 60)
          }}
          onNodeClick={onNodeClick}
          proOptions={{ hideAttribution: true }}
          nodesConnectable={false}
          nodesDraggable={false}
          elementsSelectable
          panOnDrag
          panOnScroll={false}
          selectionOnDrag={false}
          zoomOnScroll
          zoomOnPinch
          zoomOnDoubleClick
          preventScrolling
          translateExtent={translateExtent}
          minZoom={compact ? 0.4 : 0.3}
          maxZoom={1.6}
        >
          <Background variant={BackgroundVariant.Cross} gap={18} size={5} color="rgba(25,46,80,0.11)" />
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </div>

      <div className="graph-foot">
        {graph.edges.length} dependency links across {graph.nodes.length} requirements. Drag the canvas to pan, scroll
        or pinch to zoom.
      </div>
    </section>
  )
}
