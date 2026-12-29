import { useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlow, Background, BackgroundVariant, Handle, MarkerType, Position } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import GraphToolbar from './GraphToolbar.jsx'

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

// Phone layout runs top to bottom: a 390px portrait screen has no room for a
// left-to-right flow, so dependency depth becomes a row instead of a column.
const V_NODE_HEIGHT = 120
const V_ROW_GAP = 58
const V_SIB_GAP = 18
const V_LANE_STEP = 14
const V_STUB = 14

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
  // Vertical flow enters from the top and leaves from the bottom, so links
  // spread across the card's width instead of down its side.
  const vertical = Boolean(data.vertical)
  const inPos = vertical ? Position.Top : Position.Left
  const outPos = vertical ? Position.Bottom : Position.Right
  const spread = (index, count) =>
    vertical
      ? { left: `${((index + 1) / (count + 1)) * 100}%` }
      : { top: `${((index + 1) / (count + 1)) * 100}%` }

  return (
    <div className={classes.join(' ')}>
      {Array.from({ length: inCount }).map((_, index) => (
        <Handle
          key={`t${index}`}
          id={`t${index}`}
          type="target"
          position={inPos}
          className="rf-handle"
          isConnectable={false}
          style={spread(index, inCount)}
        />
      ))}
      {Array.from({ length: outCount }).map((_, index) => (
        <Handle
          key={`s${index}`}
          id={`s${index}`}
          type="source"
          position={outPos}
          className="rf-handle"
          isConnectable={false}
          style={spread(index, outCount)}
        />
      ))}
      <div className={`req-head status-bg-${status}`}>
        <span className="req-id">{data.id}</span>
        <span className={`req-status status-${status}`}>
          <i className="req-dot" aria-hidden="true" />
          {STATUS_LABEL[status] || status}
        </span>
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
  // A link that skips a column curves straight from one card to the other:
  // no lane along an edge of the canvas, no right angles.
  if (data && data.curve) {
    const dx = Math.max(70, Math.abs(targetX - sourceX) * 0.45)
    const d = `M ${sourceX},${sourceY} C ${sourceX + dx},${sourceY} ${targetX - dx},${targetY} ${targetX},${targetY}`
    return (
      <path className="react-flow__edge-path" d={d} fill="none" style={style} markerEnd={markerEnd} />
    )
  }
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

// Top-to-bottom counterpart of the router above: a link drops into its own
// lane inside the gap between two rows, then turns down into the card below.
// Links that skip a row take a lane at the side of the column instead.
function VRoutedEdge({ sourceX, sourceY, targetX, targetY, style, markerEnd, data }) {
  const info = data || {}
  if (info.curve) {
    const dy = Math.max(50, Math.abs(targetY - sourceY) * 0.45)
    const d = `M ${sourceX},${sourceY} C ${sourceX},${sourceY + dy} ${targetX},${targetY - dy} ${targetX},${targetY}`
    return (
      <path className="react-flow__edge-path" d={d} fill="none" style={style} markerEnd={markerEnd} />
    )
  }
  const midY = info.laneY !== undefined ? info.laneY : (sourceY + targetY) / 2
  const points =
    info.laneX !== undefined
      ? [
          [sourceX, sourceY],
          [sourceX, info.stubY],
          [info.laneX, info.stubY],
          [info.laneX, targetY - V_STUB],
          [targetX, targetY - V_STUB],
          [targetX, targetY],
        ]
      : [
          [sourceX, sourceY],
          [sourceX, midY],
          [targetX, midY],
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

const edgeTypes = { routed: RoutedEdge, vrouted: VRoutedEdge }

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

function layoutGraphVertical(nodes, edges, nodeWidth) {
  const depth = depthMap(nodes, edges)
  const rows = new Map()
  nodes.forEach((node) => {
    const row = depth.get(node.id) || 0
    if (!rows.has(row)) rows.set(row, [])
    rows.get(row).push(node.id)
  })

  const positions = new Map()
  const rowTop = new Map()
  const rowBottom = new Map()
  let y = 0

  ;[...rows.keys()]
    .sort((a, b) => a - b)
    .forEach((row) => {
      const ids = rows.get(row)
      rowTop.set(row, y)
      ids.forEach((id, index) => {
        positions.set(id, { x: 0, y: y + index * (V_NODE_HEIGHT + V_SIB_GAP) })
      })
      const height = ids.length * (V_NODE_HEIGHT + V_SIB_GAP) - V_SIB_GAP
      rowBottom.set(row, y + height)
      y += height + V_ROW_GAP
    })

  return {
    positions,
    depth,
    rowTop,
    rowBottom,
    width: nodeWidth,
    height: Math.max(0, y - V_ROW_GAP),
  }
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
  effort = null,
  onOpenDrawer,
  drawerOpen = false,
  inspectorCollapsed = false,
  onReopenInspector,
  reopenLabel = '',
}) {
  const [vw, setVw] = useState(() => (typeof window === 'undefined' ? 1024 : window.innerWidth))
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(externalSelected)

  // Below 1024px a fitted graph would be shrunk past reading size, so the
  // canvas opens at a readable zoom and is panned instead of restacked. The
  // layout itself stays a left-to-right flow at every width, and Fit view
  // still fits every node when the whole picture is what you want.
  const compact = vw <= 1024
  // A phone keeps the canvas it had before the graph-first redesign: the same
  // left-to-right flow of two-column rows, opened at 0.8 zoom at the top of the
  // picture and panned across, with long links on a bus of lanes. Laptop and
  // wider screens keep the centred view rule and the curved links.
  const phone = vw <= 820
  // The one-column phone layout is retired in favour of the flow above; the
  // vertical layout stays in the file for the day a column is wanted again.
  const vertical = false

  // Keep the graph highlight in step with the rail and the inspector.
  useEffect(() => {
    setSelected(externalSelected)
  }, [externalSelected])

  const flowRef = useRef(null)
  const sectionRef = useRef(null)
  const canvasRef = useRef(null)
  // Two ways to fill the screen. The browser's own fullscreen is preferred, so
  // Escape and the operating system keep working. Where the browser refuses it
  // (a page inside an iframe without allowfullscreen, or a policy that blocks
  // it) the same button expands the canvas in place instead, and Escape or the
  // button brings it back. Either way the button does something and says which
  // state it is in.
  const [nativeFullscreen, setNativeFullscreen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const fullscreen = nativeFullscreen || expanded
  const [layoutNonce, setLayoutNonce] = useState(0)
  const [box, setBox] = useState({ w: 0, h: 0 })

  // Keep the icon and the label in step with the browser, whichever way the
  // reader leaves fullscreen (the button, Escape, or the system UI).
  useEffect(() => {
    const read = () =>
      setNativeFullscreen(Boolean(document.fullscreenElement || document.webkitFullscreenElement))
    read()
    document.addEventListener('fullscreenchange', read)
    document.addEventListener('webkitfullscreenchange', read)
    return () => {
      document.removeEventListener('fullscreenchange', read)
      document.removeEventListener('webkitfullscreenchange', read)
    }
  }, [])

  // The in-place expansion is a page state, so Escape has to be handled here.
  useEffect(() => {
    if (!expanded) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded])

  useEffect(() => () => {
    if (inertiaRef.current) cancelAnimationFrame(inertiaRef.current)
  }, [])

  // Phone: open at 0.8 zoom at the top of the flow, never shrunk to fit.
  // Desktop: fit the whole picture, and refit when the graph changes.
  const startViewport = useMemo(
    () => (phone ? { x: 14, y: 14, zoom: 0.8 } : { x: 16, y: 14, zoom: 1 }),
    [phone],
  )

  // A fitted graph on a wide, short canvas is shrunk past reading size. The
  // view rule is one line: zoom as far out as the fit allows, but never past
  // this, and centre the picture on both axes whatever it lands on.
  const READABLE = 0.62

  const applyViewRef = useRef(null)
  applyViewRef.current = (instance) => {
    if (!instance) return
    const pad = bare ? 0.06 : 0.1
    if (vertical || phone) {
      instance.setViewport(startViewport)
      return
    }
    const w = box.w
    const h = box.h
    const positions = [...layoutInfo.positions.values()]
    if (!w || !h || !positions.length) {
      instance.fitView({ padding: pad })
      return
    }
    const minX = Math.min(...positions.map((p) => p.x))
    const maxX = Math.max(...positions.map((p) => p.x)) + NODE_WIDTH
    const minY = Math.min(...positions.map((p) => p.y))
    const maxY = Math.max(...positions.map((p) => p.y)) + NODE_HEIGHT
    const fit = Math.min((w * (1 - 2 * pad)) / (maxX - minX), (h * (1 - 2 * pad)) / (maxY - minY))
    // Never below the readable floor, never blown up past life size.
    const zoom = Math.min(Math.max(fit, READABLE), 1)
    instance.setViewport({
      x: (w - (maxX - minX) * zoom) / 2 - minX * zoom,
      y: (h - (maxY - minY) * zoom) / 2 - minY * zoom,
      zoom,
    })
  }

  // On a phone the view is set once per graph, not on every canvas resize: the
  // browser chrome sliding away changes the height, and the pan the user made
  // has to survive it.
  const phoneViewRef = useRef('')

  useEffect(() => {
    if (phone) {
      const signature = `${phone}:${bare}:${graph.nodes.length}:${graph.edges.length}:${layoutNonce}`
      if (phoneViewRef.current === signature) return undefined
      phoneViewRef.current = signature
    } else {
      phoneViewRef.current = ''
    }
    const fit = () => {
      if (applyViewRef.current) applyViewRef.current(flowRef.current)
    }
    const first = setTimeout(fit, 90)
    const second = setTimeout(fit, 400)
    return () => {
      clearTimeout(first)
      clearTimeout(second)
    }
  }, [graph.nodes.length, graph.edges.length, bare, compact, startViewport, layoutNonce, box.w, box.h, phone])

  useEffect(() => {
    const onResize = () => {
      const next = window.innerWidth
      setVw(next)
      if (flowRef.current && next > 1024) {
        setTimeout(() => flowRef.current && flowRef.current.fitView({ padding: 0.08, minZoom: READABLE }), 80)
      }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const pressRef = useRef({ x: 0, y: 0 })
  const draggedRef = useRef(false)
  const lastMoveRef = useRef({ x: 0, y: 0, t: 0 })
  const velRef = useRef({ x: 0, y: 0 })
  const inertiaRef = useRef(0)
  const pointerCountRef = useRef(0)

  const affected = useMemo(() => new Set(affectedIds), [affectedIds])
  const added = useMemo(() => new Set(newIds), [newIds])

  // One column on a phone, as wide as the canvas allows.
  const nodeW = vertical ? Math.max(232, Math.min(420, Math.round((box.w || 340) - 40))) : NODE_WIDTH

  // The layout is computed from the graph, never stored: Auto layout re-runs
  // this and fits the result, which is what the button promises.
  const layoutInfo = useMemo(
    () =>
      vertical
        ? layoutGraphVertical(graph.nodes, graph.edges, nodeW)
        : layoutGraph(graph.nodes, graph.edges),
    [graph, layoutNonce, vertical, nodeW],
  )

  // Bringing a card into view: the zoom is left alone, only the pan moves, and
  // only when the card is actually out of sight. Used by selection from
  // anywhere (canvas, drawer, inspector) and by a fresh simulation, so the
  // requirement it proposed is on screen instead of off to the right.
  const revealRef = useRef(null)
  revealRef.current = (id) => {
    const instance = flowRef.current
    if (!instance || !id) return
    const pos = layoutInfo.positions.get(id)
    if (!pos || !box.w || !box.h) return
    const { x, y, zoom } = instance.getViewport()
    const cardW = (vertical ? nodeW : NODE_WIDTH) * zoom
    const cardH = (vertical ? V_NODE_HEIGHT : NODE_HEIGHT) * zoom
    const left = x + pos.x * zoom
    const top = y + pos.y * zoom
    const pad = 24
    // The requirements drawer covers the left of the canvas, so the visible
    // area starts where it ends while it is open.
    const insetLeft = !vertical && drawerOpen ? 344 : pad
    let dx = 0
    let dy = 0
    if (left < insetLeft) dx = insetLeft - left
    else if (left + cardW > box.w - pad) dx = box.w - pad - (left + cardW)
    if (top < pad) dy = pad - top
    else if (top + cardH > box.h - pad) dy = box.h - pad - (top + cardH)
    if (dx || dy) instance.setViewport({ x: x + dx, y: y + dy, zoom })
  }

  useEffect(() => {
    if (selected && revealRef.current) revealRef.current(selected)
  }, [selected, layoutInfo, box, drawerOpen])

  // The fit for a new graph lands a few hundred milliseconds after the change,
  // so the reveal waits for it instead of being overwritten by it.
  useEffect(() => {
    if (!newIds.length) return undefined
    const id = setTimeout(() => {
      if (revealRef.current) revealRef.current(newIds[newIds.length - 1])
    }, 520)
    return () => clearTimeout(id)
  }, [newIds, layoutInfo, box])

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
            vertical,
            affected: affected.has(node.id),
            proposed: node.proposed || added.has(node.id),
            dimmed: !matches || (neighbours ? !neighbours.has(node.id) : false),
            selected: selected === node.id,
            inCount: handleCounts.inCount.get(node.id) || 1,
            outCount: handleCounts.outCount.get(node.id) || 1,
          },
          draggable: false,
          selectable: true,
          // The status chips hide every card that is not that status; the
          // picture then holds only the requirements you asked to see.
          hidden: !matches,
        }
      }),
    [graph, affected, added, filter, neighbours, selected, layoutInfo, handleCounts, vertical],
  )

  // Links follow their cards: a link whose ends are both hidden goes too.
  const visibleIds = useMemo(
    () => new Set(nodes.filter((node) => !node.hidden).map((node) => node.id)),
    [nodes],
  )

  const nothingMatches = filter !== 'all' && visibleIds.size === 0

  // Routing: each link owns a lane, so no two links share a segment.
  const routing = useMemo(() => {
    if (vertical) return { map: new Map(), longCount: 0 }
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

    // The phone draws long links the way it did before the redesign: they arch
    // around the cards on lanes of their own, half above the graph and half
    // below, so one bundle never turns into a wall of lines.
    if (phone) {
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
    }

    // Long links curve from card to card, over whatever sits between them.
    longEdges.forEach((item) => {
      result.set(item.key, {
        sourceHandle: item.sourceHandle,
        targetHandle: item.targetHandle,
        curve: true,
      })
    })

    return { map: result, longCount: longEdges.length }
  }, [orderedEdges, layoutInfo, vertical, phone])

  // Vertical routing: the same idea with rows instead of columns. Adjacent
  // rows get a lane each inside the gap; links that skip a row run down the
  // side of the column so they never cross the cards.
  const routingV = useMemo(() => {
    if (!vertical) return { map: new Map(), longCount: 0 }
    const { depth, rowTop, rowBottom } = layoutInfo
    const yOf = (id) => (layoutInfo.positions.get(id) || { y: 0 }).y
    const outIndex = new Map()
    const inIndex = new Map()
    const byGap = new Map()
    const longEdges = []

    orderedEdges.forEach((edge) => {
      const fromRow = depth.get(edge.to) || 0
      const toRow = depth.get(edge.from) || 0
      const span = toRow - fromRow
      const key = `${edge.from}->${edge.to}`
      const sourceHandle = `s${outIndex.get(edge.to) || 0}`
      const targetHandle = `t${inIndex.get(edge.from) || 0}`
      outIndex.set(edge.to, (outIndex.get(edge.to) || 0) + 1)
      inIndex.set(edge.from, (inIndex.get(edge.from) || 0) + 1)
      if (span <= 1) {
        const list = byGap.get(fromRow) || []
        list.push({ edge, key, sourceHandle, targetHandle, fromRow })
        byGap.set(fromRow, list)
      } else {
        longEdges.push({ edge, key, sourceHandle, targetHandle, fromRow, toRow })
      }
    })

    const result = new Map()
    byGap.forEach((list, fromRow) => {
      list.sort((a, b) => {
        const ay = yOf(a.edge.to)
        const by = yOf(b.edge.to)
        if (ay !== by) return ay - by
        return a.key < b.key ? -1 : 1
      })
      const top = rowBottom.get(fromRow) || 0
      const nextTop = rowTop.get(fromRow + 1)
      const bottom = nextTop !== undefined ? nextTop : top + V_ROW_GAP
      list.forEach((item, index) => {
        const laneY = top + ((bottom - top) * (index + 1)) / (list.length + 1)
        result.set(item.key, { sourceHandle: item.sourceHandle, targetHandle: item.targetHandle, laneY })
      })
    })

    longEdges.forEach((item) => {
      result.set(item.key, {
        sourceHandle: item.sourceHandle,
        targetHandle: item.targetHandle,
        curve: true,
      })
    })

    return { map: result, longCount: longEdges.length }
  }, [orderedEdges, layoutInfo, vertical])

  const activeRouting = vertical ? routingV : routing

  const longLanes = Math.ceil((vertical ? routingV.longCount : routing.longCount) / 2)

  const edges = useMemo(
    () =>
      orderedEdges
        .filter((edge) => visibleIds.has(edge.from) && visibleIds.has(edge.to))
        .map((edge) => {
        const isNew = added.has(edge.from) || added.has(edge.to)
        const connected = selected ? edge.from === selected || edge.to === selected : false
        const dim = Boolean(selected) && !connected
        const route = activeRouting.map.get(`${edge.from}->${edge.to}`) || {}
        // Links that skip a column are drawn quietly until you select a node:
        // the default view reads as a flow, selection reveals the long links.
        const isLong = route.curve === true || route.lane !== undefined || route.laneX !== undefined
        return {
          id: `${edge.from}-${edge.to}`,
          source: edge.to,
          target: edge.from,
          sourceHandle: route.sourceHandle,
          targetHandle: route.targetHandle,
          animated: false,
          type: vertical ? 'vrouted' : 'routed',
          data: route,
          style: {
            stroke: connected
              ? 'rgba(244,119,22,0.95)'
              : isLong
                ? isNew
                  ? 'rgba(244,119,22,0.3)'
                  : 'rgba(25,46,80,0.14)'
                : isNew
                  ? 'rgba(244,119,22,0.45)'
                  : dim
                    ? 'rgba(25,46,80,0.12)'
                    : 'rgba(25,46,80,0.32)',
            strokeWidth: connected ? 2.4 : isLong ? 1.1 : isNew ? 1.5 : 1.2,
            opacity: dim ? 0.45 : 1,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: connected
              ? 'rgba(244,119,22,0.95)'
              : isLong
                ? 'rgba(25,46,80,0.30)'
                : isNew
                  ? 'rgba(244,119,22,0.5)'
                  : 'rgba(25,46,80,0.45)',
            width: 14,
            height: 14,
          },
        }
      }),
    [orderedEdges, added, selected, activeRouting, vertical, visibleIds],
  )

  const translateExtent = useMemo(() => {
    if (!layoutInfo.positions.size) return undefined
    const points = [...layoutInfo.positions.values()]
    const margin = 190
    if (vertical) {
      return [
        [-margin, -margin],
        [layoutInfo.width + margin, layoutInfo.height + margin],
      ]
    }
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
  }, [layoutInfo, vertical, longLanes])

  const onPointerDown = (event) => {
    pointerCountRef.current += 1
    pressRef.current = { x: event.clientX, y: event.clientY }
    draggedRef.current = false
    lastMoveRef.current = { x: event.clientX, y: event.clientY, t: performance.now() }
    velRef.current = { x: 0, y: 0 }
    if (inertiaRef.current) {
      cancelAnimationFrame(inertiaRef.current)
      inertiaRef.current = 0
    }
  }

  const onPointerMove = (event) => {
    if (!event.buttons) return
    const now = performance.now()
    const last = lastMoveRef.current
    const dt = now - last.t
    if (dt > 0) {
      velRef.current = {
        x: 0.7 * velRef.current.x + 0.3 * ((event.clientX - last.x) / dt),
        y: 0.7 * velRef.current.y + 0.3 * ((event.clientY - last.y) / dt),
      }
    }
    lastMoveRef.current = { x: event.clientX, y: event.clientY, t: now }
    const dx = event.clientX - pressRef.current.x
    const dy = event.clientY - pressRef.current.y
    if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) draggedRef.current = true
  }

  // A flick keeps the canvas moving and settles, like a native scroll view.
  // Reduced motion turns it off: panning still works, it just stops dead.
  const onPointerUp = () => {
    pointerCountRef.current = Math.max(0, pointerCountRef.current - 1)
    const flow = flowRef.current
    const { x: vx, y: vy } = velRef.current
    velRef.current = { x: 0, y: 0 }
    // A pinch is not a flick: only a one-finger drag gets momentum, and the
    // fling is capped so a fast gesture cannot throw the canvas off screen.
    if (!flow || !draggedRef.current || pointerCountRef.current > 0) return
    const speed = Math.hypot(vx, vy)
    if (speed < 0.25) return
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const scale = Math.min(1, 3 / speed)
    let { x, y, zoom } = flow.getViewport()
    let stepX = vx * scale * 14
    let stepY = vy * scale * 14
    let travelled = 0
    const step = () => {
      stepX *= 0.92
      stepY *= 0.92
      x += stepX
      y += stepY
      travelled += Math.hypot(stepX, stepY)
      flow.setViewport({ x, y, zoom })
      if (Math.hypot(stepX, stepY) > 0.4 && travelled < 420) {
        inertiaRef.current = requestAnimationFrame(step)
      } else {
        inertiaRef.current = 0
      }
    }
    inertiaRef.current = requestAnimationFrame(step)
  }

  const onNodeClick = (_event, node) => {
    // A press that moved is a pan, not a selection.
    if (draggedRef.current) return
    setSelected(node.id)
    if (onSelect) onSelect(node.id)
  }

  const compactTopInset = Math.max(80, -LANE_TOP + longLanes * LANE_STEP + 26)

  const handleFit = () => {
    const instance = flowRef.current
    if (!instance) return
    if (compact) instance.setViewport(startViewport)
    else instance.fitView({ padding: bare ? 0.06 : 0.1 })
  }

  const handleAutoLayout = () => {
    setLayoutNonce((value) => value + 1)
  }

  const handleFullscreen = async () => {
    const node = sectionRef.current
    if (!node) return
    const leaving = document.exitFullscreen || document.webkitExitFullscreen
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (leaving) await leaving.call(document).catch(() => {})
      return
    }
    if (expanded) {
      setExpanded(false)
      return
    }
    const ask = node.requestFullscreen || node.webkitRequestFullscreen
    if (!ask) {
      setExpanded(true)
      return
    }
    try {
      const started = ask.call(node)
      if (started && typeof started.then === 'function') await started
    } catch (problem) {
      // Refused by the browser or a policy: fill the screen in place instead of
      // leaving the button looking dead.
      setExpanded(true)
    }
  }

  // A canvas that changes size has to be fitted again, or the picture sits
  // off-centre until the next gesture. The canvas is measured rather than
  // assumed, so a window resize, fullscreen, a folded inspector or a drawer
  // all land on the same fit.
  useEffect(() => {
    const node = canvasRef.current
    if (!node || typeof ResizeObserver === 'undefined') return undefined
    let last = { w: 0, h: 0 }
    let id = 0
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0].contentRect
      if (Math.abs(rect.width - last.w) < 2 && Math.abs(rect.height - last.h) < 2) return
      last = { w: rect.width, h: rect.height }
      setBox({ w: rect.width, h: rect.height })
      clearTimeout(id)
      id = setTimeout(() => {
        // The phone keeps the pan it was given; only its measurements change.
        if (phone) return
        if (applyViewRef.current) applyViewRef.current(flowRef.current)
      }, 160)
    })
    observer.observe(node)
    return () => {
      clearTimeout(id)
      observer.disconnect()
    }
  }, [compact, startViewport, bare, fullscreen, inspectorCollapsed, phone])

  const sectionClass = [bare ? 's-graph' : 'section section-canvas', vertical ? 'is-vertical' : '']
    .filter(Boolean)
    .join(' ')
  const sectionStyle = bare
    ? { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, '--vnode-w': `${nodeW}px` }
    : { '--vnode-w': `${nodeW}px` }

  return (
    <section
      className={sectionClass}
      aria-labelledby="graph-heading"
      style={sectionStyle}
      ref={sectionRef}
      data-fullscreen={fullscreen ? 'true' : undefined}
      data-expanded={expanded ? 'true' : undefined}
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

      {bare ? (
        <GraphToolbar
          requirements={graph.nodes.length}
          dependencies={graph.edges.length}
          low={effort ? effort.low : 0}
          high={effort ? effort.high : 0}
          filter={filter}
          onFilter={setFilter}
          onOpenDrawer={onOpenDrawer}
          drawerOpen={drawerOpen}
          onFit={handleFit}
          onAutoLayout={handleAutoLayout}
          onFullscreen={handleFullscreen}
          fullscreen={fullscreen}
          chipLabel={inspectorCollapsed && reopenLabel ? reopenLabel : ''}
          onChip={onReopenInspector}
        />
      ) : null}

      <div className="graph-toolbar" hidden={bare ? true : undefined}>
        {compact ? (
          <button
            type="button"
            className="graph-reset"
            onClick={() => flowRef.current && flowRef.current.setViewport(startViewport)}
            aria-label="Reset the graph view"
          >
            Reset view
          </button>
        ) : null}
        <div className="row" role="group" aria-label="Show only requirements with this status" style={{ gap: 6 }}>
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
        ref={canvasRef}
        className={`graph-canvas${nothingMatches ? ' is-empty' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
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
          fitViewOptions={{ padding: 0.1, minZoom: READABLE }}
          defaultViewport={compact ? startViewport : undefined}
          onInit={(instance) => {
            flowRef.current = instance
            if (compact) {
              setTimeout(() => instance.setViewport(startViewport), 60)
              return
            }
            const fit = () => {
              if (applyViewRef.current) applyViewRef.current(instance)
            }
            setTimeout(fit, 60)
            setTimeout(fit, 320)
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
          minZoom={compact ? 0.35 : bare ? 0.2 : 0.3}
          maxZoom={1.6}
        >
          {phone ? (
            <Background variant={BackgroundVariant.Cross} gap={18} size={5} color="rgba(25,46,80,0.10)" />
          ) : (
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} color="rgba(25,46,80,0.16)" />
          )}
          {/* No floating zoom control: it sat on top of cards. Zoom stays on
              the wheel, the pinch and the toolbar's Fit view. */}
        </ReactFlow>
        {nothingMatches ? (
          <div className="graph-empty" role="status">
            No requirement is {FILTERS.find((item) => item.key === filter)?.label.toLowerCase()} in this brief yet.
            Choose another status, or add a requirement and simulate it.
          </div>
        ) : null}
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
