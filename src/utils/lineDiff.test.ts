import { describe, it, expect } from "vitest";
import { computeLineDiff, diffStats } from "./lineDiff";

describe("computeLineDiff", () => {
  it("returns unchanged lines for identical input", () => {
    const diff = computeLineDiff("a\nb\nc", "a\nb\nc");
    expect(diff.filter((d) => d.type === "unchanged")).toHaveLength(3);
    expect(diff.filter((d) => d.type !== "unchanged")).toHaveLength(0);
  });

  it("tags added lines", () => {
    const diff = computeLineDiff("a\nc", "a\nb\nc");
    expect(diff.some((d) => d.type === "added" && d.content === "b")).toBe(true);
  });

  it("tags removed lines with null line number", () => {
    const diff = computeLineDiff("a\nb\nc", "a\nc");
    const removed = diff.filter((d) => d.type === "removed");
    expect(removed).toHaveLength(1);
    expect(removed[0].content).toBe("b");
    expect(removed[0].lineNumber).toBeNull();
  });

  it("handles empty original", () => {
    const diff = computeLineDiff("", "x\ny");
    expect(diff.filter((d) => d.type === "added")).toHaveLength(2);
  });
});

describe("diffStats", () => {
  it("counts line types", () => {
    const diff = computeLineDiff("a\nb\nc", "a\nx\nc");
    const stats = diffStats(diff);
    expect(stats.added).toBe(1);
    expect(stats.removed).toBe(1);
    expect(stats.unchanged).toBe(2);
  });
});
