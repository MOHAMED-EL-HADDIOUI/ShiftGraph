/**
 * graphLayout.ts — Pure-TypeScript force-directed graph layout engine.
 *
 * Algorithm: Fruchterman-Reingold (spring + repulsion) with a simple Barnes-Hut
 * approximation (grid cells) skipped for simplicity at N < 2000 nodes.
 * Runs a fixed number of iterations synchronously — result is stable enough for
 * interactive use after ~120 steps.
 *
 * No external dependencies.
 */

export interface GraphNode {
  id: string;
  label: string;
  status: "Legacy" | "In-Progress" | "Modern";
  priorityScore: number;
  /** Absolute position — mutated by layout() */
  x: number;
  y: number;
  /** Velocity — mutated by layout() */
  vx: number;
  vy: number;
}

export interface GraphEdge {
  source: string; // node id
  target: string; // node id
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

const IDEAL_EDGE_LENGTH = 120;     // spring rest length (px)
const REPULSION_STRENGTH = 8000;   // k² in F-R formula
const SPRING_STRENGTH = 0.04;      // how hard edges pull
const DAMPING = 0.82;              // velocity dampening per step
const MAX_DISPLACEMENT = 30;       // clip per-step movement (cooling)
const ITERATIONS = 180;            // iterations to run

// ─── Helpers ──────────────────────────────────────────────────────────────────

function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy) || 0.001;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// ─── Layout ───────────────────────────────────────────────────────────────────

/**
 * Run force-directed layout on `nodes` using `edges`.
 * Mutates node x/y in place and returns the same array.
 * `width` and `height` are the canvas dimensions — nodes are kept inside.
 */
export function runLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  width: number,
  height: number
): GraphNode[] {
  if (nodes.length === 0) return nodes;

  // Initialise positions in a circle if they're at origin
  const cx = width / 2;
  const cy = height / 2;
  const initRadius = Math.min(width, height) * 0.36;
  nodes.forEach((n, i) => {
    if (n.x === 0 && n.y === 0) {
      const angle = (2 * Math.PI * i) / nodes.length;
      n.x = cx + initRadius * Math.cos(angle);
      n.y = cy + initRadius * Math.sin(angle);
    }
    n.vx = 0;
    n.vy = 0;
  });

  // Build id → index map for fast lookup
  const idx = new Map<string, number>();
  nodes.forEach((n, i) => idx.set(n.id, i));

  for (let iter = 0; iter < ITERATIONS; iter++) {
    // Cooling factor — displacement shrinks as we converge
    const cool = MAX_DISPLACEMENT * (1 - iter / ITERATIONS);

    // Repulsion: every pair
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const d = dist(a.x, a.y, b.x, b.y);
        const force = REPULSION_STRENGTH / (d * d);
        const dx = (a.x - b.x) / d;
        const dy = (a.y - b.y) / d;
        a.vx += dx * force;
        a.vy += dy * force;
        b.vx -= dx * force;
        b.vy -= dy * force;
      }
    }

    // Spring attraction: edges
    for (const edge of edges) {
      const ai = idx.get(edge.source);
      const bi = idx.get(edge.target);
      if (ai === undefined || bi === undefined) continue;
      const a = nodes[ai];
      const b = nodes[bi];
      const d = dist(a.x, a.y, b.x, b.y);
      const displacement = d - IDEAL_EDGE_LENGTH;
      const force = SPRING_STRENGTH * displacement;
      const dx = (b.x - a.x) / d;
      const dy = (b.y - a.y) / d;
      a.vx += dx * force;
      a.vy += dy * force;
      b.vx -= dx * force;
      b.vy -= dy * force;
    }

    // Gravity toward centre (weak — prevents isolated nodes drifting)
    for (const n of nodes) {
      n.vx += (cx - n.x) * 0.003;
      n.vy += (cy - n.y) * 0.003;
    }

    // Apply velocity with damping and cooling clamp
    for (const n of nodes) {
      n.vx *= DAMPING;
      n.vy *= DAMPING;
      const speed = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
      if (speed > cool) {
        n.vx = (n.vx / speed) * cool;
        n.vy = (n.vy / speed) * cool;
      }
      n.x = clamp(n.x + n.vx, 40, width - 40);
      n.y = clamp(n.y + n.vy, 40, height - 40);
    }
  }

  return nodes;
}

// ─── Builder ──────────────────────────────────────────────────────────────────

import type { ScannedFile } from "../contexts/MigrationContext";

/**
 * Convert a list of ScannedFile objects into a GraphData object ready for layout.
 * Only includes files that have at least one dependency relationship, plus any
 * files with violations (always interesting), unless showAll is true.
 */
export function buildGraph(
  files: ScannedFile[],
  width: number,
  height: number,
  showAll = false
): GraphData {
  // Determine which file paths to include
  const connected = new Set<string>();
  files.forEach((f) => {
    if (
      showAll ||
      f.incomingDeps > 0 ||
      f.outgoingDeps > 0 ||
      f.violations.length > 0
    ) {
      connected.add(f.path);
    }
  });

  // If nothing connected, show all
  if (connected.size === 0 && files.length > 0) {
    files.forEach((f) => connected.add(f.path));
  }

  const included = files.filter((f) => connected.has(f.path));

  const nodes: GraphNode[] = included.map((f) => ({
    id: f.path,
    label: f.name,
    status: f.status,
    priorityScore: f.priorityScore,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
  }));

  const edges: GraphEdge[] = [];
  const pathSet = new Set(included.map((f) => f.path));

  included.forEach((f) => {
    f.outgoingList.forEach((dep) => {
      if (pathSet.has(dep) && dep !== f.path) {
        edges.push({ source: f.path, target: dep });
      }
    });
  });

  // Remove duplicate edges
  const edgeSet = new Set<string>();
  const uniqueEdges: GraphEdge[] = [];
  for (const e of edges) {
    const key = `${e.source}→${e.target}`;
    if (!edgeSet.has(key)) {
      edgeSet.add(key);
      uniqueEdges.push(e);
    }
  }

  runLayout(nodes, uniqueEdges, width, height);

  return { nodes, edges: uniqueEdges };
}
