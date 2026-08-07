import { describe, it, expect } from "vitest";
import { buildGraph, runLayout, ITERATIONS } from "./graphLayout";
import type { ScannedFile } from "../types";

const makeFile = (overrides: Partial<ScannedFile>): ScannedFile => ({
  path: "/src/a.ts",
  name: "a.ts",
  size: 100,
  status: "Legacy",
  violations: [],
  incomingDeps: 0,
  outgoingDeps: 0,
  priorityScore: 0,
  incomingList: [],
  outgoingList: [],
  ...overrides,
});

describe("buildGraph", () => {
  it("returns empty graph for no files", () => {
    const graph = buildGraph([], 800, 600);
    expect(graph.nodes).toHaveLength(0);
    expect(graph.edges).toHaveLength(0);
  });

  it("includes files with dependencies", () => {
    const files = [
      makeFile({ path: "/src/a.ts", name: "a.ts", outgoingList: ["/src/b.ts"], outgoingDeps: 1 }),
      makeFile({ path: "/src/b.ts", name: "b.ts", incomingList: ["/src/a.ts"], incomingDeps: 1 }),
      makeFile({ path: "/src/isolated.ts", name: "isolated.ts" }),
    ];
    const graph = buildGraph(files, 800, 600);
    expect(graph.nodes.map((n) => n.id).sort()).toEqual(["/src/a.ts", "/src/b.ts"]);
    expect(graph.edges).toContainEqual({ source: "/src/a.ts", target: "/src/b.ts" });
  });

  it("includes violation files", () => {
    const files = [
      makeFile({ path: "/src/bad.ts", name: "bad.ts", violations: ["use-class-components"] }),
    ];
    const graph = buildGraph(files, 800, 600);
    expect(graph.nodes.map((n) => n.id)).toContain("/src/bad.ts");
  });

  it("deduplicates edges", () => {
    const files = [
      makeFile({
        path: "/src/a.ts",
        name: "a.ts",
        outgoingList: ["/src/b.ts", "/src/b.ts"],
        outgoingDeps: 2,
      }),
      makeFile({ path: "/src/b.ts", name: "b.ts", incomingList: ["/src/a.ts"], incomingDeps: 1 }),
    ];
    const graph = buildGraph(files, 800, 600);
    expect(graph.edges).toHaveLength(1);
  });
});

describe("runLayout", () => {
  it("runs a fixed number of iterations deterministically", () => {
    expect(ITERATIONS).toBeGreaterThan(0);
    const nodes = [
      {
        id: "n1",
        label: "n1",
        status: "Legacy" as const,
        priorityScore: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
      },
    ];
    runLayout(nodes, [], 800, 600);
    expect(nodes[0].x).toBeGreaterThan(0);
    expect(nodes[0].y).toBeGreaterThan(0);
  });

  it("keeps nodes within canvas bounds", () => {
    const nodes = Array.from({ length: 20 }, (_, i) => ({
      id: `n${i}`,
      label: `n${i}`,
      status: "Legacy" as const,
      priorityScore: 0,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
    }));
    runLayout(nodes, [], 800, 600);
    for (const n of nodes) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x).toBeLessThanOrEqual(800);
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.y).toBeLessThanOrEqual(600);
    }
  });

  it("handles empty node list", () => {
    expect(runLayout([], [], 800, 600)).toEqual([]);
  });
});
