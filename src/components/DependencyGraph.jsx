import { useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlow, Background, BackgroundVariant, Controls, Handle, MarkerType, Position } from '@xyflow/react'
import '@xyflow/react/dist/style.css'

const NODE_WIDTH = 208
const X_GAP = 296
const Y_GAP = 104

function ReqNode({ data }) {
  const classes = ['req-node', data.status]
  if (data.proposed) classes.push('proposed')
  if (data.affected) classes.push('affected')
  return (
    <div className={classes.join(' ')}>
      <Handle type="target" position={Position.Left} className="rf-handle" isConnectable={false} />
      <Handle type="source" position={Position.Right} className="rf-handle" isConnectable={false} />
      <div className="req-id">
        {data.id} · {data.category}
      </div>
      <div className="req-title">{data.title}</div>
      {data.proposed ? <div className="mt-1 text-[10px] text-orange-300">proposed</div> : null}
    </div>
  )
}

const nodeTypes = { req: ReqNode }

function layout(nodes, edges, compact = false) {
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
  const positioned = nodes.map((node) => {
    const column = depth.get(node.id) || 0
    const row = columns.get(column) || 0
    columns.set(column, row + 1)
    return {
      id: node.id,
      type: 'req',
      position: compact ? { x: row * 16, y: column * 150 + row * 78 } : { x: column * X_GAP, y: row * Y_GAP },
      data: node,
      draggable: true,
    }
  })
  return positioned
}

export default function DependencyGraph({ graph, affectedIds = [], newIds = [] }) {
  const [compact, setCompact] = useState(() => (typeof window === 'undefined' ? false : window.innerWidth < 640))
  const flowRef = useRef(null)

  useEffect(() => {
    const onResize = () => {
      setCompact(window.innerWidth < 640)
      if (flowRef.current) setTimeout(() => flowRef.current.fitView({ padding: 0.08 }), 80)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const affected = useMemo(() => new Set(affectedIds), [affectedIds])
  const added = useMemo(() => new Set(newIds), [newIds])

  const nodes = useMemo(
    () =>
      layout(
        graph.nodes.map((node) => ({
          ...node,
          affected: affected.has(node.id),
          proposed: node.proposed || added.has(node.id),
        })),
        graph.edges,
        compact,
      ),
    [graph, affected, added, compact],
  )

  const edges = useMemo(
    () =>
      graph.edges.map((edge) => {
        const isNew = added.has(edge.from) || added.has(edge.to)
        return {
          id: `${edge.from}-${edge.to}`,
          source: edge.to,
          target: edge.from,
          animated: isNew,
          style: {
            stroke: isNew ? 'rgba(251,146,60,0.9)' : 'rgba(148,163,184,0.7)',
            strokeWidth: isNew ? 2.2 : 1.7,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isNew ? 'rgba(251,146,60,0.9)' : 'rgba(148,163,184,0.8)',
            width: 14,
            height: 14,
          },
        }
      }),
    [graph, added],
  )

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
        <div>
          <div className="eyebrow">Step 3 · See what needs what</div>
          <h2 className="h-section mt-1">What needs what</h2>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--muted)]">
          <span className="flex items-center gap-1.5">
            <span className="legend-dot" style={{ background: '#34d399' }} /> Confirmed
          </span>
          <span className="flex items-center gap-1.5">
            <span className="legend-dot" style={{ background: '#fbbf24' }} /> Unclear
          </span>
          <span className="flex items-center gap-1.5">
            <span className="legend-dot" style={{ background: '#f87171' }} /> Missing
          </span>
          <span className="flex items-center gap-1.5">
            <span className="legend-dot" style={{ background: '#fb923c' }} /> Proposed / affected
          </span>
        </div>
      </div>

      <div style={{ height: 'min(460px, 62vh)' }} className="bg-[rgba(8,11,18,0.5)]">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.08 }}
          onInit={(instance) => {
            flowRef.current = instance
            // The nodes are measured after the first paint, so fit once more
            // afterwards or the graph can sit clipped at the top edge.
            setTimeout(() => instance.fitView({ padding: 0.08 }), 60)
          }}
          proOptions={{ hideAttribution: true }}
          nodesConnectable={false}
          minZoom={0.35}
          maxZoom={1.4}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="rgba(148,163,184,0.16)" />
          <Controls showInteractive={false} position="bottom-right" />
        </ReactFlow>
      </div>

      <div className="border-t border-[var(--line)] px-5 py-3 text-[11.5px] text-[var(--muted)]">
        Arrows point from a prerequisite to the requirement that needs it. {graph.edges.length} dependency links
        across {graph.nodes.length} requirements.
      </div>
    </div>
  )
}
