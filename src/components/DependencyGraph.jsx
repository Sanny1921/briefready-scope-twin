import { useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlow, Background, BackgroundVariant, Controls, Handle, MarkerType, Position } from '@xyflow/react'
import '@xyflow/react/dist/style.css'

const NODE_WIDTH = 216
const NODE_HEIGHT = 118
const MIN_GAP = 88
const ROW_GAP = 34
const LANE_STEP = 16
const MAX_ROWS = 4
const SUB_GAP = 44
const DRAG_THRESHOLD_PX = 6
const EDGE_RADIUS = 10
const STUB = 12
const LANE_TOP = -46

const STATUS_LABEL = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing',
  proposed: 'Proposed',
}

// One handle per link, spaced down the card edge, so two links never leave or
// arrive at the same point.
function ReqNode({ data }) {
  const classes = ['req-node', data.status]
  if (data.proposed) classes.push('proposed')
  if (data.affected) classes.push('affected')
  if (data.dimmed) classes.push('dimmed')
  if (data.selected) classes.push('selected')
  const status = data.proposed ? 'proposed' : data.status
  const inCount = Math.max(1, data.inCount || 1)
  const outCount = Math.max(1, data.outCount || 1)

  return (
    <div className={classes.join(' ')}>
      {Array.from({ length: inCount }).map((_, index) => (
        <Handle
          key={`t${index}`}
          id={`t${index}`}
          type="target"
          position={Position.Left}
          className="rf-handle"
          isConnectable={false}
          style={{ top: `${((index + 1) / (inCount + 1)) * 100}%` }}
        />
      ))}
      {Array.from({ length: outCount }).map((_, index) => (
        <Handle
          key={`s${index}`}
          id={`s${index}`}
          type="source"
          position={Position.Right}
          className="rf-handle"
          isConnectable={false}
          style={{ top: `${((index + 1) / (outCount + 1)) * 100}%` }}
        />
      ))}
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

// Adjacent columns: run through a lane of this link's own inside the gap.
// Longer spans: arch above the cards on a lane of their own.
function RoutedEdge({ sourceX, sourceY, targetX, targetY, style, markerEnd, data }) {
  const lane = data && data.lane !== undefined ? data.lane : null
  const channelX = data && data.channelX !== undefined ? data.channelX : (sourceX + targetX) / 2
  const stubX = data && data.stubX !== undefined ? data.stubX : sourceX + STUB
  const points =
    lane === null
      ? [
          [sourceX, sourceY],
          [channelX, sourceY],
          [channelX, targetY],
          [targetX, targetY],
        ]
      : [
          [sourceX, sourceY],
          [stubX, sourceY],
          [stubX, lane],
          [channelX, lane],
          [channelX, targetY],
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

function depthMap(nodes, edges) {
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
  return depth
}

function layoutGraph(nodes, edges) {
  const depth = depthMap(nodes, edges)
  const perGap = new Map()
  edges.forEach((edge) => {
    const from = depth.get(edge.to) || 0
    const to = depth.get(edge.from) || 0
    if (to - from === 1) perGap.set(from, (perGap.get(from) || 0) + 1)
  })
  const busiestGap = Math.max(1, ...perGap.values())
  const gap = Math.max(MIN_GAP, 30 + LANE_STEP * busiestGap)

  // Group by dependency depth: one column per depth, left to right.
  const columns = new Map()
  nodes.forEach((node) => {
    const column = depth.get(node.id) || 0
    if (!columns.has(column)) columns.set(column, [])
    columns.get(column).push(node.id)
  })

  const rowHeight = NODE_HEIGHT + ROW_GAP
  const maxRows = Math.max(
    1,
    ...[...columns.values()].map((ids) => Math.min(ids.length, MAX_ROWS)),
  )
  const blockHeight = maxRows * rowHeight - ROW_GAP

  const positions = new Map()
  const xOf = new Map()
  const widthOf = new Map()
  let x = 0

  ;[...columns.keys()]
    .sort((a, b) => a - b)
    .forEach((column) => {
      const ids = columns.get(column)
      // A column with many siblings wraps into sub-columns of at most MAX_ROWS,
      // so one hub never produces a single endless vertical strip.
      const subColumns = Math.ceil(ids.length / MAX_ROWS)
      const rows = Math.min(ids.length, MAX_ROWS)
      const height = rows * rowHeight - ROW_GAP
      const top = (blockHeight - height) / 2
      ids.forEach((id, index) => {
        const sub = Math.floor(index / MAX_ROWS)
        const row = index % MAX_ROWS
        positions.set(id, {
          x: x + sub * (NODE_WIDTH + SUB_GAP),
          y: top + row * rowHeight,
        })
      })
      const width = subColumns * NODE_WIDTH + (subColumns - 1) * SUB_GAP
      xOf.set(column, x)
      widthOf.set(column, width)
      x += width + gap
    })

  return { positions, gap, depth, xOf, widthOf, blockHeight }
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'unclear', label: 'Unclear' },
  { key: 'missing', label: 'Missing' },
  { key: 'proposed', label: 'Proposed' },
]

export default function DependencyGraph({
  graph,
  affectedIds = [],
  newIds = [],
  onSelect,
  bare = false,
  externalSelected = null,
}) {
  const [compact, setCompact] = useState(() => (typeof window === 'undefined' ? false : window.innerWidth < 640))
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(externalSelected)

  // Keep the graph highlight in step with the rail and the inspector.
  useEffect(() => {
    setSelected(externalSelected)
  }, [externalSelected])

  // Refit whenever the graph itself changes, so an applied change never
  // pushes new requirements off the visible canvas.
  useEffect(() => {
    const fit = () => {
      if (flowRef.current) flowRef.current.fitView({ padding: bare ? 0.06 : 0.1 })
    }
    const first = setTimeout(fit, 90)
    const second = setTimeout(fit, 400)
    return () => {
      clearTimeout(first)
      clearTimeout(second)
    }
  }, [graph.nodes.length, graph.edges.length, bare])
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

  const layoutInfo = useMemo(() => layoutGraph(graph.nodes, graph.edges), [graph])

  // Stable order: same brief, same lanes, same picture on every load.
  const orderedEdges = useMemo(
    () =>
      [...graph.edges].sort((a, b) =>
        a.from === b.from ? (a.to < b.to ? -1 : a.to > b.to ? 1 : 0) : a.from < b.from ? -1 : 1,
      ),
    [graph],
  )

  const neighbours = useMemo(() => {
    if (!selected) return null
    const set = new Set([selected])
    graph.edges.forEach((edge) => {
      if (edge.from === selected) set.add(edge.to)
      if (edge.to === selected) set.add(edge.from)
    })
    return set
  }, [selected, graph])

  // How many links touch each card, so every link gets its own handle.
  const handleCounts = useMemo(() => {
    const inCount = new Map()
    const outCount = new Map()
    orderedEdges.forEach((edge) => {
      inCount.set(edge.from, (inCount.get(edge.from) || 0) + 1)
      outCount.set(edge.to, (outCount.get(edge.to) || 0) + 1)
    })
    return { inCount, outCount }
  }, [orderedEdges])

  const nodes = useMemo(
    () =>
      graph.nodes.map((node) => {
        const status = node.proposed || added.has(node.id) ? 'proposed' : node.status
        const matches = filter === 'all' || status === filter
        return {
          id: node.id,
          type: 'req',
          position: layoutInfo.positions.get(node.id) || { x: 0, y: 0 },
          data: {
            ...node,
            status,
            affected: affected.has(node.id),
            proposed: node.proposed || added.has(node.id),
            dimmed: !matches || (neighbours ? !neighbours.has(node.id) : false),
            selected: selected === node.id,
            inCount: handleCounts.inCount.get(node.id) || 1,
            outCount: handleCounts.outCount.get(node.id) || 1,
          },
          draggable: false,
          selectable: true,
        }
      }),
    [graph, affected, added, filter, neighbours, selected, layoutInfo, handleCounts],
  )

  // Routing: each link owns a lane, so no two links share a segment.
  const routing = useMemo(() => {
    const { gap, depth } = layoutInfo
    const columnX = (column) => layoutInfo.xOf.get(column) || 0
    const columnW = (column) => layoutInfo.widthOf.get(column) || NODE_WIDTH
    const rowY = (id) => (layoutInfo.positions.get(id) || { y: 0 }).y
    const outIndex = new Map()
    const inIndex = new Map()
    const byGap = new Map()
    const longEdges = []

    orderedEdges.forEach((edge) => {
      const fromCol = depth.get(edge.to) || 0
      const toCol = depth.get(edge.from) || 0
      const span = toCol - fromCol
      const key = `${edge.from}->${edge.to}`
      const sourceHandle = `s${outIndex.get(edge.to) || 0}`
      const targetHandle = `t${inIndex.get(edge.from) || 0}`
      outIndex.set(edge.to, (outIndex.get(edge.to) || 0) + 1)
      inIndex.set(edge.from, (inIndex.get(edge.from) || 0) + 1)
      if (span <= 1) {
        const list = byGap.get(fromCol) || []
        list.push({ edge, key, sourceHandle, targetHandle, fromCol })
        byGap.set(fromCol, list)
      } else {
        longEdges.push({ edge, key, sourceHandle, targetHandle, fromCol, toCol })
      }
    })

    const result = new Map()
    // Lanes inside a gap, ordered top to bottom by target then source.
    byGap.forEach((list, fromCol) => {
      list.sort((a, b) => {
        const ay = rowY(a.edge.from)
        const by = rowY(b.edge.from)
        if (ay !== by) return ay - by
        const asy = rowY(a.edge.to)
        const bsy = rowY(b.edge.to)
        if (asy !== bsy) return asy - bsy
        return a.key < b.key ? -1 : 1
      })
      list.forEach((item, index) => {
        const channelX = columnX(fromCol) + columnW(fromCol) + (gap * (index + 1)) / (list.length + 1)
        result.set(item.key, { sourceHandle: item.sourceHandle, targetHandle: item.targetHandle, channelX })
      })
    })

    // Long links arch around the cards on lanes of their own. Half go above the
    // graph and half below, so one bundle never turns into a wall of lines.
    longEdges
      .sort((a, b) => (a.toCol !== b.toCol ? a.toCol - b.toCol : rowY(a.edge.from) - rowY(b.edge.from)))
      .forEach((item, index) => {
        const above = index % 2 === 0
        const rank = Math.floor(index / 2)
        result.set(item.key, {
          sourceHandle: item.sourceHandle,
          targetHandle: item.targetHandle,
          lane: above
            ? LANE_TOP - rank * LANE_STEP
            : layoutInfo.blockHeight + 52 + rank * LANE_STEP,
          stubX: columnX(item.fromCol) + columnW(item.fromCol) + STUB + rank * 8,
          channelX: columnX(item.toCol) - 32 - rank * 8,
        })
      })

    return { map: result, longCount: longEdges.length }
  }, [orderedEdges, layoutInfo])

  const longLanes = Math.ceil(routing.longCount / 2)

  const edges = useMemo(
    () =>
      orderedEdges.map((edge) => {
        const isNew = added.has(edge.from) || added.has(edge.to)
        const connected = selected ? edge.from === selected || edge.to === selected : false
        const dim = Boolean(selected) && !connected
        const route = routing.map.get(`${edge.from}->${edge.to}`) || {}
        // Links that skip a column are drawn quietly until you select a node:
        // the default view reads as a flow, selection reveals the long links.
        const isLong = route.lane !== undefined
        return {
          id: `${edge.from}-${edge.to}`,
          source: edge.to,
          target: edge.from,
          sourceHandle: route.sourceHandle,
          targetHandle: route.targetHandle,
          animated: false,
          type: 'routed',
          data: route,
          style: {
            stroke: connected
              ? 'rgba(245,179,1,0.95)'
              : isLong
                ? isNew
                  ? 'rgba(245,179,1,0.2)'
                  : 'rgba(130,142,158,0.26)'
                : isNew
                  ? 'rgba(245,179,1,0.42)'
                  : dim
                    ? 'rgba(148,163,184,0.16)'
                    : 'rgba(130,142,158,0.42)',
            strokeWidth: connected ? 2.4 : isLong ? 1.1 : isNew ? 1.5 : 1.2,
            opacity: dim ? 0.45 : 1,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: connected
              ? 'rgba(245,179,1,0.95)'
              : isLong
                ? 'rgba(160,168,180,0.35)'
                : isNew
                  ? 'rgba(245,179,1,0.5)'
                  : 'rgba(130,142,158,0.6)',
            width: 14,
            height: 14,
          },
        }
      }),
    [orderedEdges, added, selected, routing],
  )

  const translateExtent = useMemo(() => {
    if (!layoutInfo.positions.size) return undefined
    const points = [...layoutInfo.positions.values()]
    const margin = 190
    return [
      [
        Math.min(...points.map((p) => p.x)) - margin,
        Math.min(...points.map((p) => p.y)) + LANE_TOP - longLanes * LANE_STEP - margin,
      ],
      [
        Math.max(...points.map((p) => p.x)) + NODE_WIDTH + margin,
        Math.max(...points.map((p) => p.y)) + NODE_HEIGHT + longLanes * LANE_STEP + margin,
      ],
    ]
  }, [layoutInfo])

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

  const compactTopInset = Math.max(80, -LANE_TOP + longLanes * LANE_STEP + 26)

  return (
    <section
      className={bare ? 's-graph' : 'section section-canvas'}
      aria-labelledby="graph-heading"
      style={bare ? { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 } : undefined}
    >
      {bare ? null : (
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
        </div>
      )}

      <div className="graph-toolbar">
        <div className="row" role="group" aria-label="Highlight requirements by status" style={{ gap: 6 }}>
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
        style={
          bare
            ? { flex: 1, minHeight: 0, height: 'auto' }
            : {
                height: compact
                  ? 'min(560px, 66vh)'
                  : `clamp(280px, ${Math.min(480, 200 + graph.nodes.length * 46)}px, 480px)`,
              }
        }
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView={!compact}
          fitViewOptions={{ padding: 0.1, minZoom: 0.2 }}
          defaultViewport={compact ? { x: 20, y: compactTopInset, zoom: 1 } : undefined}
          onInit={(instance) => {
            flowRef.current = instance
            const fit = () => instance.fitView({ padding: bare ? 0.06 : 0.1 })
            if (bare || !compact) {
              setTimeout(fit, 60)
              setTimeout(fit, 320)
            }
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
          minZoom={bare ? 0.2 : compact ? 0.4 : 0.3}
          maxZoom={1.6}
        >
          <Background variant={BackgroundVariant.Cross} gap={18} size={5} color="rgba(255,255,255,0.10)" />
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </div>

      {bare ? null : (
        <div className="graph-foot">
          {graph.edges.length} dependency links across {graph.nodes.length} requirements. Drag the canvas to pan, scroll
          or pinch to zoom.
        </div>
      )}
    </section>
  )
}
