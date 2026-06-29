import React, {
  useRef,
  useEffect,
  useState,
  useCallback,
  useMemo,
} from "react";
import { useMigration } from "../contexts/MigrationContext";
import { buildGraph, GraphNode, GraphEdge } from "../utils/graphLayout";
import { PageHeader } from "./PageHeader";
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  RefreshCw,
  Filter,
  Info,
  ArrowRight,
  Layers,
} from "lucide-react";

// ─── Colour palette (matches status badges across the app) ────────────────────

const STATUS_COLOR: Record<string, { fill: string; stroke: string; text: string }> = {
  Legacy:       { fill: "#7f1d1d", stroke: "#ef4444", text: "#fca5a5" },
  "In-Progress":{ fill: "#1c1917", stroke: "#f59e0b", text: "#fcd34d" },
  Modern:       { fill: "#052e16", stroke: "#22c55e", text: "#86efac" },
};

const NODE_RADIUS = 22;
const ARROW_SIZE = 8;

// ─── Utility ─────────────────────────────────────────────────────────────────

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

// ─── Tooltip ─────────────────────────────────────────────────────────────────

interface TooltipProps {
  node: GraphNode;
  x: number;
  y: number;
  incomingCount: number;
  outgoingCount: number;
}

const NodeTooltip: React.FC<TooltipProps> = ({
  node,
  x,
  y,
  incomingCount,
  outgoingCount,
}) => {
  const colors = STATUS_COLOR[node.status] ?? STATUS_COLOR.Modern;
  return (
    <div
      className="pointer-events-none fixed z-50 bg-slate-900 border border-slate-700 rounded-xl p-3 shadow-2xl w-56"
      style={{ left: x + 14, top: y - 10 }}
    >
      <p className="text-xs font-bold text-white truncate mb-1">{node.label}</p>
      <p className="text-[10px] text-slate-500 truncate mb-2 font-mono">{node.id}</p>
      <div className="flex items-center gap-1.5 mb-2">
        <span
          className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
          style={{ background: colors.fill, color: colors.text, border: `1px solid ${colors.stroke}` }}
        >
          {node.status}
        </span>
        <span className="text-[10px] text-slate-400">
          Priority: <span className="text-white font-semibold">{node.priorityScore}</span>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1 text-[10px]">
        <span className="text-slate-400">Incoming</span>
        <span className="text-indigo-300 font-semibold">{incomingCount}</span>
        <span className="text-slate-400">Outgoing</span>
        <span className="text-indigo-300 font-semibold">{outgoingCount}</span>
      </div>
    </div>
  );
};

// ─── Legend ──────────────────────────────────────────────────────────────────

const Legend: React.FC = () => (
  <div className="absolute bottom-4 left-4 bg-slate-900/90 border border-slate-800 rounded-xl p-3 backdrop-blur-sm flex flex-col gap-1.5">
    <p className="text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">
      Status
    </p>
    {Object.entries(STATUS_COLOR).map(([status, colors]) => (
      <div key={status} className="flex items-center gap-2">
        <svg width="12" height="12">
          <circle
            cx="6"
            cy="6"
            r="5"
            fill={colors.fill}
            stroke={colors.stroke}
            strokeWidth="1.5"
          />
        </svg>
        <span className="text-[10px] text-slate-300">{status}</span>
      </div>
    ))}
    <div className="border-t border-slate-800 mt-1 pt-1.5">
      <div className="flex items-center gap-2">
        <svg width="20" height="10">
          <line x1="0" y1="5" x2="16" y2="5" stroke="#6366f1" strokeWidth="1.5" />
          <polygon points="16,2 20,5 16,8" fill="#6366f1" />
        </svg>
        <span className="text-[10px] text-slate-400">imports →</span>
      </div>
    </div>
  </div>
);

// ─── Controls ────────────────────────────────────────────────────────────────

interface ControlsProps {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onRecompute: () => void;
  showAll: boolean;
  onToggleAll: () => void;
  filterStatus: string;
  onFilterStatus: (s: string) => void;
  nodeCount: number;
  edgeCount: number;
}

const Controls: React.FC<ControlsProps> = ({
  zoom,
  onZoomIn,
  onZoomOut,
  onReset,
  onRecompute,
  showAll,
  onToggleAll,
  filterStatus,
  onFilterStatus,
  nodeCount,
  edgeCount,
}) => (
  <div className="absolute top-4 right-4 flex flex-col gap-2">
    {/* Zoom controls */}
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2 backdrop-blur-sm flex flex-col items-center gap-1.5">
      <button
        onClick={onZoomIn}
        className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
        title="Zoom in"
      >
        <ZoomIn className="w-3.5 h-3.5" />
      </button>
      <span className="text-[9px] font-mono text-slate-500">{Math.round(zoom * 100)}%</span>
      <button
        onClick={onZoomOut}
        className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
        title="Zoom out"
      >
        <ZoomOut className="w-3.5 h-3.5" />
      </button>
      <div className="border-t border-slate-800 w-full pt-1.5 flex flex-col items-center gap-1.5">
        <button
          onClick={onReset}
          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
          title="Reset view"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onRecompute}
          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
          title="Re-layout"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    {/* Filter */}
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 backdrop-blur-sm flex flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <Filter className="w-3 h-3 text-slate-500" />
        <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Filter</span>
      </div>
      <select
        value={filterStatus}
        onChange={(e) => onFilterStatus(e.target.value)}
        className="bg-slate-800 border border-slate-700 rounded-lg text-[10px] text-slate-300 px-2 py-1 focus:outline-none"
      >
        <option value="all">All statuses</option>
        <option value="Legacy">Legacy only</option>
        <option value="In-Progress">In-Progress only</option>
        <option value="Modern">Modern only</option>
      </select>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input
          type="checkbox"
          checked={showAll}
          onChange={onToggleAll}
          className="accent-indigo-500 w-3 h-3"
        />
        <span className="text-[10px] text-slate-400">Show isolated nodes</span>
      </label>
    </div>

    {/* Stats */}
    <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 backdrop-blur-sm">
      <div className="flex items-center gap-1.5 mb-1.5">
        <Layers className="w-3 h-3 text-slate-500" />
        <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider">Graph</span>
      </div>
      <div className="grid grid-cols-2 gap-x-2 text-[10px]">
        <span className="text-slate-500">Nodes</span>
        <span className="text-white font-semibold">{nodeCount}</span>
        <span className="text-slate-500">Edges</span>
        <span className="text-indigo-400 font-semibold">{edgeCount}</span>
      </div>
    </div>
  </div>
);

// ─── Empty State ──────────────────────────────────────────────────────────────

const EmptyState: React.FC<{ hasWorkspace: boolean }> = ({ hasWorkspace }) => (
  <div className="flex-1 flex items-center justify-center">
    <div className="text-center max-w-xs">
      <div className="w-16 h-16 rounded-2xl bg-indigo-950/40 border border-indigo-900/30 flex items-center justify-center mx-auto mb-4">
        <Layers className="w-8 h-8 text-indigo-400/60" />
      </div>
      <h3 className="text-sm font-bold text-white mb-2">
        {hasWorkspace ? "No dependencies found" : "No workspace loaded"}
      </h3>
      <p className="text-[11px] text-slate-500 leading-relaxed">
        {hasWorkspace
          ? "Enable 'Show isolated nodes' to see all files, or toggle import detection rules in Settings."
          : "Select a workspace from the Workspaces view and run a scan first."}
      </p>
    </div>
  </div>
);

// ─── Main Component ───────────────────────────────────────────────────────────

export const DependencyGraphView: React.FC = () => {
  const { scanResult, activeWorkspace, setCurrentView, setSelectedFilePath } =
    useMigration();

  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Graph data state
  const [graphData, setGraphData] = useState<{
    nodes: GraphNode[];
    edges: GraphEdge[];
  } | null>(null);
  const [computing, setComputing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [seed, setSeed] = useState(0); // increment to force re-layout

  // Viewport state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStart = useRef({ x: 0, y: 0 });
  const panOrigin = useRef({ x: 0, y: 0 });

  // Interaction state
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  // Container size
  const [svgSize, setSvgSize] = useState({ w: 1000, h: 700 });

  useEffect(() => {
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setSvgSize({ w: rect.width, h: rect.height });
    });
    if (containerRef.current) obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);

  // ── Build graph whenever scan result or options change ───────────────────

  useEffect(() => {
    if (!scanResult?.files.length) {
      setGraphData(null);
      return;
    }
    setComputing(true);
    // Let React paint the loading state first
    setTimeout(() => {
      const g = buildGraph(scanResult.files, svgSize.w, svgSize.h, showAll);
      setGraphData(g);
      setComputing(false);
    }, 20);
  }, [scanResult, showAll, svgSize.w, svgSize.h, seed]);

  // ── Derived: apply status filter ─────────────────────────────────────────

  const { visibleNodes, visibleEdges, nodeMap, incomingMap, outgoingMap } =
    useMemo(() => {
      if (!graphData) {
        return {
          visibleNodes: [],
          visibleEdges: [],
          nodeMap: new Map<string, GraphNode>(),
          incomingMap: new Map<string, number>(),
          outgoingMap: new Map<string, number>(),
        };
      }

      const keepIds = new Set(
        filterStatus === "all"
          ? graphData.nodes.map((n) => n.id)
          : graphData.nodes
              .filter((n) => n.status === filterStatus)
              .map((n) => n.id)
      );

      const visibleNodes = graphData.nodes.filter((n) => keepIds.has(n.id));
      const visibleEdges = graphData.edges.filter(
        (e) => keepIds.has(e.source) && keepIds.has(e.target)
      );

      const nodeMap = new Map(visibleNodes.map((n) => [n.id, n]));

      // Build in/out degree maps
      const incomingMap = new Map<string, number>();
      const outgoingMap = new Map<string, number>();
      visibleNodes.forEach((n) => {
        incomingMap.set(n.id, 0);
        outgoingMap.set(n.id, 0);
      });
      visibleEdges.forEach((e) => {
        outgoingMap.set(e.source, (outgoingMap.get(e.source) ?? 0) + 1);
        incomingMap.set(e.target, (incomingMap.get(e.target) ?? 0) + 1);
      });

      return { visibleNodes, visibleEdges, nodeMap, incomingMap, outgoingMap };
    }, [graphData, filterStatus]);

  // ── Pan / Zoom handlers ──────────────────────────────────────────────────

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      setZoom((z) => Math.min(3, Math.max(0.2, z * delta)));
    },
    []
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === svgRef.current || (e.target as Element).tagName === "rect") {
        setIsPanning(true);
        panStart.current = { x: e.clientX, y: e.clientY };
        panOrigin.current = { ...pan };
      }
    },
    [pan]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (isPanning) {
        setPan({
          x: panOrigin.current.x + (e.clientX - panStart.current.x),
          y: panOrigin.current.y + (e.clientY - panStart.current.y),
        });
      }
    },
    [isPanning]
  );

  const handleMouseUp = useCallback(() => setIsPanning(false), []);

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // ── Navigate to file explorer for selected node ───────────────────────────

  const openInExplorer = useCallback(
    (nodeId: string) => {
      setSelectedFilePath(nodeId);
      setCurrentView("explorer");
    },
    [setCurrentView, setSelectedFilePath]
  );

  // ── Edge arrow path ───────────────────────────────────────────────────────

  function edgePath(edge: GraphEdge): string | null {
    const s = nodeMap.get(edge.source);
    const t = nodeMap.get(edge.target);
    if (!s || !t) return null;

    const dx = t.x - s.x;
    const dy = t.y - s.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const ux = dx / d;
    const uy = dy / d;

    const sx = s.x + ux * NODE_RADIUS;
    const sy = s.y + uy * NODE_RADIUS;
    const tx = t.x - ux * (NODE_RADIUS + ARROW_SIZE);
    const ty = t.y - uy * (NODE_RADIUS + ARROW_SIZE);

    return `M ${sx},${sy} L ${tx},${ty}`;
  }

  const selectedInfo = selectedNode ? nodeMap.get(selectedNode) : null;

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-slate-900/10">
      <div className="p-8 pb-4 flex-shrink-0">
        <PageHeader
          title="Dependency Graph"
          description="Interactive import dependency graph — pan, zoom, and click nodes to inspect files."
        />
      </div>

      {/* Graph area */}
      <div
        ref={containerRef}
        className="flex-1 relative overflow-hidden m-4 mt-0 rounded-2xl border border-slate-800/60 bg-slate-950/40"
      >
        {!activeWorkspace || !scanResult ? (
          <EmptyState hasWorkspace={!!activeWorkspace} />
        ) : computing ? (
          <div className="flex-1 flex items-center justify-center absolute inset-0">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-slate-400">Computing layout…</p>
            </div>
          </div>
        ) : visibleNodes.length === 0 ? (
          <EmptyState hasWorkspace={true} />
        ) : (
          <>
            {/* SVG canvas */}
            <svg
              ref={svgRef}
              width="100%"
              height="100%"
              className={`absolute inset-0 ${isPanning ? "cursor-grabbing" : "cursor-grab"}`}
              onWheel={handleWheel}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              {/* Arrow marker definition */}
              <defs>
                <marker
                  id="arrow-default"
                  markerWidth="8"
                  markerHeight="8"
                  refX="4"
                  refY="4"
                  orient="auto"
                >
                  <path d="M 0,0 L 8,4 L 0,8 Z" fill="#4f46e5" opacity="0.7" />
                </marker>
                <marker
                  id="arrow-highlighted"
                  markerWidth="8"
                  markerHeight="8"
                  refX="4"
                  refY="4"
                  orient="auto"
                >
                  <path d="M 0,0 L 8,4 L 0,8 Z" fill="#818cf8" />
                </marker>
                {/* Subtle grid background */}
                <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" strokeWidth="0.5" />
                </pattern>
              </defs>

              {/* Grid background */}
              <rect width="100%" height="100%" fill="url(#grid)" />

              {/* All content in the pan+zoom group */}
              <g transform={`translate(${pan.x},${pan.y}) scale(${zoom})`}>

                {/* Edges */}
                {visibleEdges.map((edge, i) => {
                  const path = edgePath(edge);
                  if (!path) return null;
                  const isHighlighted =
                    hoveredNode === edge.source || hoveredNode === edge.target ||
                    selectedNode === edge.source || selectedNode === edge.target;
                  return (
                    <path
                      key={i}
                      d={path}
                      stroke={isHighlighted ? "#818cf8" : "#4f46e5"}
                      strokeWidth={isHighlighted ? 1.8 : 1}
                      opacity={isHighlighted ? 0.9 : 0.35}
                      fill="none"
                      markerEnd={isHighlighted ? "url(#arrow-highlighted)" : "url(#arrow-default)"}
                      style={{ transition: "opacity 0.15s, stroke-width 0.15s" }}
                    />
                  );
                })}

                {/* Nodes */}
                {visibleNodes.map((node) => {
                  const colors = STATUS_COLOR[node.status] ?? STATUS_COLOR.Modern;
                  const isHovered = hoveredNode === node.id;
                  const isSelected = selectedNode === node.id;
                  const isFaded =
                    (hoveredNode !== null && !isHovered) ||
                    (selectedNode !== null && !isSelected && hoveredNode === null);
                  const r = NODE_RADIUS + (isHovered || isSelected ? 4 : 0);

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x},${node.y})`}
                      style={{
                        opacity: isFaded ? 0.3 : 1,
                        transition: "opacity 0.15s",
                        cursor: "pointer",
                      }}
                      onMouseEnter={(e) => {
                        setHoveredNode(node.id);
                        setTooltipPos({ x: e.clientX, y: e.clientY });
                      }}
                      onMouseMove={(e) =>
                        setTooltipPos({ x: e.clientX, y: e.clientY })
                      }
                      onMouseLeave={() => setHoveredNode(null)}
                      onClick={() =>
                        setSelectedNode((prev) =>
                          prev === node.id ? null : node.id
                        )
                      }
                      onDoubleClick={() => openInExplorer(node.id)}
                    >
                      {/* Glow ring for selected */}
                      {isSelected && (
                        <circle
                          r={r + 5}
                          fill="none"
                          stroke="#6366f1"
                          strokeWidth="2"
                          opacity="0.5"
                        />
                      )}

                      {/* Node circle */}
                      <circle
                        r={r}
                        fill={colors.fill}
                        stroke={colors.stroke}
                        strokeWidth={isSelected ? 2.5 : isHovered ? 2 : 1.5}
                        style={{ transition: "r 0.12s, stroke-width 0.12s" }}
                      />

                      {/* Priority score dot (top-right) */}
                      {node.priorityScore > 0 && (
                        <circle cx={r - 4} cy={-r + 4} r="5" fill="#ef4444" />
                      )}

                      {/* Label */}
                      <text
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize="8"
                        fontFamily="'Inter', sans-serif"
                        fontWeight="600"
                        fill={colors.text}
                        style={{ pointerEvents: "none", userSelect: "none" }}
                      >
                        {truncate(node.label, 10)}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>

            {/* Hover tooltip */}
            {hoveredNode && nodeMap.has(hoveredNode) && (
              <NodeTooltip
                node={nodeMap.get(hoveredNode)!}
                x={tooltipPos.x}
                y={tooltipPos.y}
                incomingCount={incomingMap.get(hoveredNode) ?? 0}
                outgoingCount={outgoingMap.get(hoveredNode) ?? 0}
              />
            )}

            {/* Selected node detail panel */}
            {selectedInfo && (
              <div className="absolute bottom-4 right-4 w-64 bg-slate-900/95 border border-slate-700 rounded-2xl p-4 shadow-2xl backdrop-blur-sm">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0" />
                    <p className="text-xs font-bold text-white truncate">{selectedInfo.label}</p>
                  </div>
                  <button
                    onClick={() => setSelectedNode(null)}
                    className="text-slate-500 hover:text-white text-xs ml-2 flex-shrink-0"
                  >
                    ✕
                  </button>
                </div>
                <p className="text-[9px] font-mono text-slate-500 truncate mb-3">{selectedInfo.id}</p>
                <div className="grid grid-cols-2 gap-1.5 text-[10px] mb-3">
                  <span className="text-slate-400">Status</span>
                  <span
                    className="font-semibold"
                    style={{ color: STATUS_COLOR[selectedInfo.status]?.text }}
                  >
                    {selectedInfo.status}
                  </span>
                  <span className="text-slate-400">Priority</span>
                  <span className="text-white font-semibold">{selectedInfo.priorityScore}</span>
                  <span className="text-slate-400">Incoming</span>
                  <span className="text-indigo-300 font-semibold">
                    {incomingMap.get(selectedInfo.id) ?? 0}
                  </span>
                  <span className="text-slate-400">Outgoing</span>
                  <span className="text-indigo-300 font-semibold">
                    {outgoingMap.get(selectedInfo.id) ?? 0}
                  </span>
                </div>
                <button
                  onClick={() => openInExplorer(selectedInfo.id)}
                  className="flex items-center gap-1.5 w-full text-[10px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1.5 rounded-lg transition"
                >
                  <ArrowRight className="w-3 h-3" />
                  Open in File Explorer
                </button>
              </div>
            )}

            {/* Legend */}
            <Legend />

            {/* Hint */}
            <div className="absolute top-4 left-4 text-[9px] text-slate-600 bg-slate-950/70 rounded-lg px-2 py-1 border border-slate-900">
              Scroll to zoom · Drag to pan · Click node to inspect · Double-click to open
            </div>
          </>
        )}

        {/* Controls overlay */}
        <Controls
          zoom={zoom}
          onZoomIn={() => setZoom((z) => Math.min(3, z * 1.2))}
          onZoomOut={() => setZoom((z) => Math.max(0.2, z / 1.2))}
          onReset={resetView}
          onRecompute={() => setSeed((s) => s + 1)}
          showAll={showAll}
          onToggleAll={() => setShowAll((v) => !v)}
          filterStatus={filterStatus}
          onFilterStatus={setFilterStatus}
          nodeCount={visibleNodes.length}
          edgeCount={visibleEdges.length}
        />
      </div>
    </div>
  );
};
