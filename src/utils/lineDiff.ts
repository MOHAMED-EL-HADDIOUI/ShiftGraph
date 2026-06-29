/**
 * lineDiff.ts — Lightweight LCS-based line diff utility.
 * No external dependencies. Produces a list of annotated diff lines.
 */

export type DiffLineType = "added" | "removed" | "unchanged";

export interface DiffLine {
  type: DiffLineType;
  content: string;
  lineNumber: number | null; // null for removed lines (no line number in new file)
}

/**
 * Build the LCS length table for two arrays of strings.
 */
function lcsTable(a: string[], b: string[]): number[][] {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array(n + 1).fill(0)
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }
  return dp;
}

/**
 * Backtrack through the LCS table to emit diff lines.
 */
function backtrack(
  dp: number[][],
  a: string[],
  b: string[],
  i: number,
  j: number,
  out: DiffLine[],
  newLineCounter: { n: number }
): void {
  if (i === 0 && j === 0) return;
  if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
    backtrack(dp, a, b, i - 1, j - 1, out, newLineCounter);
    newLineCounter.n += 1;
    out.push({ type: "unchanged", content: a[i - 1], lineNumber: newLineCounter.n });
  } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
    backtrack(dp, a, b, i, j - 1, out, newLineCounter);
    newLineCounter.n += 1;
    out.push({ type: "added", content: b[j - 1], lineNumber: newLineCounter.n });
  } else {
    backtrack(dp, a, b, i - 1, j, out, newLineCounter);
    out.push({ type: "removed", content: a[i - 1], lineNumber: null });
  }
}

/**
 * Compute a unified diff between `original` and `suggested` text.
 * Returns an ordered list of annotated lines ready for rendering.
 */
export function computeLineDiff(original: string, suggested: string): DiffLine[] {
  const a = original.split("\n");
  const b = suggested.split("\n");
  const dp = lcsTable(a, b);
  const result: DiffLine[] = [];
  const counter = { n: 0 };
  backtrack(dp, a, b, a.length, b.length, result, counter);
  return result;
}

/**
 * Quick summary stats for a diff result.
 */
export function diffStats(diff: DiffLine[]): { added: number; removed: number; unchanged: number } {
  return diff.reduce(
    (acc, line) => {
      acc[line.type] += 1;
      return acc;
    },
    { added: 0, removed: 0, unchanged: 0 }
  );
}
