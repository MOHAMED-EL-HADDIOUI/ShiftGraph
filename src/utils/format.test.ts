import { describe, it, expect } from "vitest";
import { formatSize, formatPercent, truncate } from "./format";

describe("formatSize", () => {
  it("formats zero bytes", () => {
    expect(formatSize(0)).toBe("0 Bytes");
  });

  it("formats bytes", () => {
    expect(formatSize(512)).toBe("512 Bytes");
  });

  it("formats kilobytes", () => {
    expect(formatSize(2048)).toBe("2 KB");
  });

  it("formats megabytes", () => {
    expect(formatSize(3 * 1024 * 1024)).toBe("3 MB");
  });

  it("formats gigabytes", () => {
    expect(formatSize(2 * 1024 * 1024 * 1024)).toBe("2 GB");
  });
});

describe("formatPercent", () => {
  it("returns 0% when total is zero", () => {
    expect(formatPercent(5, 0)).toBe("0%");
  });

  it("rounds to whole percent", () => {
    expect(formatPercent(1, 3)).toBe("33%");
  });

  it("returns 100% for full value", () => {
    expect(formatPercent(3, 3)).toBe("100%");
  });
});

describe("truncate", () => {
  it("returns string unchanged when short enough", () => {
    expect(truncate("hello", 10)).toBe("hello");
  });

  it("appends ellipsis when string exceeds limit", () => {
    expect(truncate("hello world", 8)).toBe("hello w\u2026");
  });

  it("handles empty string", () => {
    expect(truncate("", 3)).toBe("");
  });
});
