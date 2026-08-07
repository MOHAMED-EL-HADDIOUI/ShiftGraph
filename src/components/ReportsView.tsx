import React, { useState } from "react";
import { useMigration } from "../contexts/MigrationContext";
import {
  GitBranch,
  GitCommit as GitCommitIcon,
  Download,
  TrendingUp,
  HelpCircle,
  CheckCircle,
  RefreshCw,
  Calendar,
  User,
  FileJson,
} from "lucide-react";
import { PageHeader } from "./PageHeader";

export const ReportsView: React.FC = () => {
  const {
    gitInfo,
    gitLoading,
    progressHistory,
    exportReport,
    scanResult,
    projectName,
    activeWorkspace,
  } = useMigration();
  const [exporting, setExporting] = useState(false);
  const [exportFormat, setExportFormat] = useState<"md" | "json">("md");
  const [exportedSuccess, setExportedSuccess] = useState(false);

  if (!scanResult || !activeWorkspace) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 bg-slate-900/10 select-none">
        <HelpCircle className="w-16 h-16 text-slate-700 mb-3" />
        <p className="text-sm">Please open a workspace first to view reports and git progress.</p>
      </div>
    );
  }

  const handleExport = async (format: "md" | "json") => {
    setExportFormat(format);
    setExporting(true);
    setExportedSuccess(false);
    try {
      await exportReport(format);
      setExportedSuccess(true);
      setTimeout(() => setExportedSuccess(false), 4000);
    } finally {
      setExporting(false);
    }
  };

  // SVG Line Chart calculations
  const chartWidth = 500;
  const chartHeight = 160;
  const padding = 30;

  const points = progressHistory.map((snapshot, idx) => {
    const x =
      padding + (idx / Math.max(progressHistory.length - 1, 1)) * (chartWidth - padding * 2);
    const y = chartHeight - padding - (snapshot.percentage / 100) * (chartHeight - padding * 2);
    return { x, y, ...snapshot };
  });

  const pathD = points.reduce((acc, pt, i) => `${acc} ${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`, "");
  const areaD =
    points.length > 0
      ? `${pathD} L ${points[points.length - 1].x} ${chartHeight - padding} L ${points[0].x} ${chartHeight - padding} Z`
      : "";

  return (
    <div className="flex-1 p-8 overflow-y-auto bg-slate-900/10 space-y-8 select-none">
      <PageHeader
        title="Reports & Git History"
        description="Track migration velocity over time, query git commit timelines, and export status summaries."
      >
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleExport("md")}
            disabled={exporting}
            className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition duration-200 cursor-pointer shadow-lg shadow-indigo-500/20 disabled:opacity-50"
          >
            {exporting && exportFormat === "md" ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : exportedSuccess && exportFormat === "md" ? (
              <CheckCircle className="w-4 h-4 text-emerald-300" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            {exportedSuccess && exportFormat === "md" ? "Exported!" : "Export .md"}
          </button>
          <button
            onClick={() => handleExport("json")}
            disabled={exporting}
            className="bg-slate-700 hover:bg-slate-600 text-white px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition duration-200 cursor-pointer shadow-lg disabled:opacity-50"
          >
            {exporting && exportFormat === "json" ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : exportedSuccess && exportFormat === "json" ? (
              <CheckCircle className="w-4 h-4 text-emerald-300" />
            ) : (
              <FileJson className="w-4 h-4" />
            )}
            {exportedSuccess && exportFormat === "json" ? "Exported!" : "Export .json"}
          </button>
        </div>
      </PageHeader>

      {/* Grid: Trend Chart & Git Branch Header */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Migration Velocity Chart */}
        <div className="lg:col-span-2 glass-panel border border-slate-800/80 rounded-2xl p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-400" />
                Migration Trend Over Time
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Historical percentage of modernized files across recent scans
              </p>
            </div>
            <span className="text-xs font-bold text-indigo-400 bg-indigo-500/10 px-2.5 py-1 rounded-full border border-indigo-500/20">
              Current:{" "}
              {Math.round((scanResult.modernCount / Math.max(scanResult.totalFiles, 1)) * 100)}%
            </span>
          </div>

          {/* SVG Line Chart */}
          <div className="w-full overflow-x-auto py-2">
            <svg
              className="w-full h-44 overflow-visible"
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            >
              {/* Grid lines */}
              {[0, 25, 50, 75, 100].map((val) => {
                const y = chartHeight - padding - (val / 100) * (chartHeight - padding * 2);
                return (
                  <g key={val}>
                    <line
                      x1={padding}
                      y1={y}
                      x2={chartWidth - padding}
                      y2={y}
                      className="stroke-slate-800/60"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padding - 8}
                      y={y + 3}
                      className="text-[9px] fill-slate-600 font-mono"
                      textAnchor="end"
                    >
                      {val}%
                    </text>
                  </g>
                );
              })}

              {/* Area gradient */}
              <defs>
                <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6366f1" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#6366f1" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Area under curve */}
              {areaD && <path d={areaD} fill="url(#chartGrad)" />}

              {/* Trend line */}
              {pathD && (
                <path
                  d={pathD}
                  fill="none"
                  stroke="#6366f1"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Data Dots & Tooltip highlights */}
              {points.map((pt, i) => (
                <g key={i} className="group cursor-pointer">
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="4"
                    className="fill-indigo-500 stroke-slate-950 stroke-2 group-hover:r-6 transition-all"
                  />
                  <text
                    x={pt.x}
                    y={chartHeight - 8}
                    className="text-[9px] fill-slate-500 font-mono"
                    textAnchor="middle"
                  >
                    {pt.timestamp}
                  </text>
                  <title>{`${pt.timestamp}: ${pt.percentage}% modernized (${pt.modernCount}/${pt.totalFiles} files)`}</title>
                </g>
              ))}
            </svg>
          </div>
        </div>

        {/* Workspace & Git Overview Panel */}
        <div className="glass-panel border border-slate-800/80 rounded-2xl p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">
              Git Workspace Info
            </h3>

            {gitLoading ? (
              <div className="py-8 text-center text-slate-400 flex items-center justify-center gap-2 text-xs">
                <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
                Reading git repository...
              </div>
            ) : gitInfo && gitInfo.isGitRepo ? (
              <div className="space-y-4">
                <div className="p-3 bg-slate-950/50 border border-slate-800/80 rounded-xl flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center flex-shrink-0">
                    <GitBranch className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">
                      Active Branch
                    </span>
                    <span className="text-sm font-bold text-white font-mono truncate block">
                      {gitInfo.branch}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="p-2.5 bg-slate-950/30 border border-slate-800/50 rounded-lg">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">
                      Tracked Commits
                    </span>
                    <span className="text-lg font-bold text-slate-200 mt-0.5 block">
                      {gitInfo.commits.length}
                    </span>
                  </div>
                  <div className="p-2.5 bg-slate-950/30 border border-slate-800/50 rounded-lg">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">
                      Status
                    </span>
                    <span className="text-xs font-bold text-emerald-400 mt-1 block">
                      Clean Tracking
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-slate-950/30 border border-slate-800/50 rounded-xl text-center">
                <GitCommitIcon className="w-8 h-8 text-slate-700 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-400">Not a Git Repository</p>
                <p className="text-[10px] text-slate-400 mt-1 leading-normal">
                  Standard file migration scanning is active, but no local `.git` commit history was
                  detected in this folder.
                </p>
              </div>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800/60 text-[11px] text-slate-400 flex items-center justify-between">
            <span>Scan Engine v2.0</span>
            <span className="font-mono text-indigo-400/80">{projectName}</span>
          </div>
        </div>
      </div>

      {/* Git Commits Feed */}
      <div className="glass-panel border border-slate-800/80 rounded-2xl p-6">
        <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
          <GitCommitIcon className="w-4 h-4 text-indigo-400" />
          Recent Git Commit Feed
        </h3>

        {gitInfo && gitInfo.commits.length > 0 ? (
          <div className="divide-y divide-slate-800/60">
            {gitInfo.commits.map((commit) => (
              <div
                key={commit.hash}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="font-mono text-xs text-indigo-400 bg-indigo-500/10 px-2 py-1 rounded border border-indigo-500/20 flex-shrink-0 mt-0.5">
                    {commit.hash}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-200 truncate">
                      {commit.message}
                    </p>
                    <div className="flex items-center gap-4 mt-1 text-[10px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <User className="w-3 h-3 text-slate-500" />
                        {commit.author}
                      </span>
                      <span className="flex items-center gap-1 font-mono">
                        <Calendar className="w-3 h-3 text-slate-500" />
                        {commit.date.split("T")[0]}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-xs text-slate-400">
            No git commit records available to display.
          </div>
        )}
      </div>
    </div>
  );
};
