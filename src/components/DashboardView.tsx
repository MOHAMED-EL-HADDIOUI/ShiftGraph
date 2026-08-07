import React, { useMemo } from "react";
import { useMigration } from "../contexts/MigrationContext";
import {
  FileCode,
  CheckCircle,
  HelpCircle,
  HardDrive,
  TrendingUp,
  TrendingDown,
  Clock,
  History,
  AlertTriangle,
  GitBranch,
  Layers,
  Target,
} from "lucide-react";
import { PageHeader } from "./PageHeader";
import { DashboardSkeleton } from "./Skeleton";
import { formatSize } from "../utils/format";

const EXT_LABELS: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript (React)",
  js: "JavaScript",
  jsx: "JavaScript (React)",
  java: "Java",
  py: "Python",
  rb: "Ruby",
  go: "Go",
  rs: "Rust",
  cs: "C#",
  cpp: "C++",
  c: "C",
};

const EXT_COLORS: Record<string, string> = {
  ts: "#3178c6",
  tsx: "#61dafb",
  js: "#f7df1e",
  jsx: "#61dafb",
  java: "#f89820",
  py: "#3776ab",
  rb: "#cc342d",
  go: "#00add8",
  rs: "#dea584",
  cs: "#239120",
  cpp: "#00599c",
  c: "#555555",
};

export const DashboardView: React.FC = () => {
  const {
    scanResult,
    scanning,
    setCurrentView,
    setSelectedFilePath,
    loadSelectedFileContent,
    progressHistory,
  } = useMigration();

  if (scanning && !scanResult) {
    return <DashboardSkeleton />;
  }

  if (!scanResult) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 bg-slate-900/10">
        <HelpCircle className="w-16 h-16 text-slate-700 mb-3" />
        <p className="text-sm">Please open a workspace first to view dashboard metrics.</p>
      </div>
    );
  }

  const { legacyCount, inProgressCount, modernCount, totalFiles, totalSize, files } = scanResult;

  // Compute delta trends
  const prevSnapshot =
    progressHistory.length >= 2 ? progressHistory[progressHistory.length - 2] : null;
  const modernDelta = prevSnapshot ? modernCount - prevSnapshot.modernCount : 0;
  const legacyDelta = prevSnapshot ? legacyCount - prevSnapshot.legacyCount : 0;

  const progressPercent = totalFiles > 0 ? Math.round((modernCount / totalFiles) * 100) : 0;

  // Language distribution
  const langDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    files.forEach((f) => {
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "unknown";
      counts[ext] = (counts[ext] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([ext, count]) => ({
        ext,
        count,
        label: EXT_LABELS[ext] ?? ext.toUpperCase(),
        color: EXT_COLORS[ext] ?? "#64748b",
        pct: Math.round((count / totalFiles) * 100),
      }))
      .sort((a, b) => b.count - a.count);
  }, [files, totalFiles]);

  // Dependency risk: files with many incoming deps that are still legacy/in-progress
  const riskFiles = useMemo(() => {
    return files
      .filter((f) => f.status !== "Modern" && f.incomingDeps > 0)
      .sort((a, b) => {
        const riskA = a.incomingDeps * 2 + (a.status === "Legacy" ? 3 : 1);
        const riskB = b.incomingDeps * 2 + (b.status === "Legacy" ? 3 : 1);
        return riskB - riskA;
      })
      .slice(0, 5);
  }, [files]);

  // Critical files: highest priority score (most outgoing, least incoming)
  const criticalFiles = useMemo(() => {
    return [...files].sort((a, b) => b.priorityScore - a.priorityScore).slice(0, 5);
  }, [files]);

  // Top refactoring targets
  const recommendations = useMemo(() => {
    return files
      .filter((f) => f.status !== "Modern")
      .sort((a, b) => b.priorityScore - a.priorityScore)
      .slice(0, 5);
  }, [files]);

  const handleRefactorClick = (filePath: string) => {
    setSelectedFilePath(filePath);
    loadSelectedFileContent(filePath);
    setCurrentView("explorer");
  };

  return (
    <div className="flex-1 p-8 overflow-y-auto bg-slate-900/10 space-y-8 select-none">
      <PageHeader
        title="Dashboard"
        description="Codebase health overview and migration statistics."
      />

      {/* Hero Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Progress Gauge */}
        <div className="glass-panel border border-slate-800/80 rounded-2xl p-6 flex flex-col items-center justify-center text-center">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4 self-start">
            Migration Progress
          </h3>
          <div className="relative w-40 h-40 flex items-center justify-center">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="40"
                className="stroke-slate-800/40"
                strokeWidth="8"
                fill="transparent"
              />
              <circle
                cx="50"
                cy="50"
                r="40"
                className="stroke-indigo-500 transition-all duration-1000 ease-out"
                strokeWidth="8"
                strokeDasharray={`${2 * Math.PI * 40}`}
                strokeDashoffset={`${2 * Math.PI * 40 * (1 - progressPercent / 100)}`}
                strokeLinecap="round"
                fill="transparent"
              />
            </svg>
            <div className="absolute flex flex-col items-center">
              <span className="text-3xl font-extrabold text-white">{progressPercent}%</span>
              <span className="text-[10px] text-indigo-400 uppercase font-bold tracking-wider mt-0.5">
                Modernized
              </span>
            </div>
          </div>
        </div>

        {/* Numeric Indicators */}
        <div className="md:col-span-2 grid grid-cols-2 gap-4">
          <div className="glass-panel border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
            <div className="flex justify-between items-start">
              <span className="text-[11px] font-bold text-slate-400 uppercase">Codebase Files</span>
              <FileCode className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-4">
              <div className="text-2xl font-black text-white">{totalFiles}</div>
              <p className="text-xs text-slate-400 mt-1">Total scanned code files</p>
            </div>
          </div>

          <div className="glass-panel border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
            <div className="flex justify-between items-start">
              <span className="text-[11px] font-bold text-slate-400 uppercase">Codebase Size</span>
              <HardDrive className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-4">
              <div className="text-2xl font-black text-white">{formatSize(totalSize)}</div>
              <p className="text-xs text-slate-400 mt-1">UTF-8 text content size</p>
            </div>
          </div>

          {/* Status Breakdown */}
          <div className="col-span-2 glass-panel border border-slate-800/80 rounded-xl p-5">
            <div className="flex justify-between items-center mb-4">
              <span className="text-[11px] font-bold text-slate-400 uppercase">
                Migration Status Breakdown
              </span>
              {prevSnapshot && (
                <div className="flex items-center gap-3 text-[10px] font-semibold">
                  {modernDelta > 0 && (
                    <span className="text-emerald-400 flex items-center gap-1 bg-emerald-950/40 border border-emerald-800/40 px-2 py-0.5 rounded-md">
                      <TrendingUp className="w-3 h-3" /> +{modernDelta} Modernized
                    </span>
                  )}
                  {legacyDelta < 0 && (
                    <span className="text-indigo-400 flex items-center gap-1 bg-indigo-950/40 border border-indigo-800/40 px-2 py-0.5 rounded-md">
                      <TrendingDown className="w-3 h-3" /> {legacyDelta} Legacy
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 bg-rose-500/5 border border-rose-500/10 rounded-lg">
                <span className="block text-[10px] font-bold text-rose-400/85 uppercase">
                  Legacy
                </span>
                <span className="text-xl font-bold text-rose-400">{legacyCount}</span>
              </div>
              <div className="p-3 bg-amber-500/5 border border-amber-500/10 rounded-lg">
                <span className="block text-[10px] font-bold text-amber-400/85 uppercase">
                  In-Progress
                </span>
                <span className="text-xl font-bold text-amber-400">{inProgressCount}</span>
              </div>
              <div className="p-3 bg-emerald-500/5 border border-emerald-500/10 rounded-lg">
                <span className="block text-[10px] font-bold text-emerald-400/85 uppercase">
                  Modern
                </span>
                <span className="text-xl font-bold text-emerald-400">{modernCount}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Language Distribution + Dependency Risk */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Language Distribution */}
        <div className="glass-panel border border-slate-800/80 rounded-2xl p-6">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="p-2 rounded-lg bg-indigo-950/60 text-indigo-400">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Language Distribution</h3>
              <p className="text-[10px] text-slate-400">
                File extension breakdown across the codebase
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {langDistribution.map((lang) => (
              <div key={lang.ext} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300 font-medium">{lang.label}</span>
                  <span className="text-slate-400 font-mono">
                    {lang.count} files ({lang.pct}%)
                  </span>
                </div>
                <div className="w-full bg-slate-800/60 h-2 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${lang.pct}%`, backgroundColor: lang.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Dependency Risk */}
        <div className="glass-panel border border-slate-800/80 rounded-2xl p-6">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="p-2 rounded-lg bg-rose-950/60 text-rose-400">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Dependency Risk</h3>
              <p className="text-[10px] text-slate-400">
                Legacy files with high inbound dependencies
              </p>
            </div>
          </div>

          {riskFiles.length > 0 ? (
            <div className="space-y-3">
              {riskFiles.map((file) => {
                const risk = file.incomingDeps * 2 + (file.status === "Legacy" ? 3 : 1);
                return (
                  <div
                    key={file.path}
                    onClick={() => handleRefactorClick(file.path)}
                    className="flex items-center justify-between p-3 bg-slate-950/40 border border-slate-800/60 rounded-xl cursor-pointer hover:border-rose-500/30 transition"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-200 truncate">
                          {file.name}
                        </span>
                        <span
                          className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            file.status === "Legacy"
                              ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                              : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                          }`}
                        >
                          {file.status}
                        </span>
                      </div>
                      <p
                        className="text-[10px] text-slate-400 mt-0.5 truncate font-mono"
                        title={file.path}
                      >
                        {file.path}
                      </p>
                    </div>
                    <div className="text-right flex-shrink-0 ml-3">
                      <span className="text-[9px] text-slate-400 block">Risk Score</span>
                      <span
                        className={`text-sm font-bold ${risk >= 8 ? "text-rose-400" : risk >= 5 ? "text-amber-400" : "text-slate-300"}`}
                      >
                        {risk}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 bg-emerald-950/5 border border-dashed border-emerald-800/20 rounded-xl">
              <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
              <p className="text-xs font-semibold text-emerald-400">No Risk Detected</p>
              <p className="text-[10px] text-slate-400 mt-1">
                No legacy files with inbound dependencies found.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Scan History */}
      {progressHistory.length > 0 && (
        <div className="glass-panel border border-slate-800/80 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-indigo-950/60 text-indigo-400">
                <History className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Scan History & Progress Trends</h3>
                <p className="text-xs text-slate-400">
                  Historical snapshots recorded during project migration runs
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-slate-400 bg-slate-800/60 border border-slate-700/50 px-3 py-1 rounded-lg">
              {progressHistory.length} Recorded Snapshots
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {progressHistory.slice(-4).map((snapshot, idx) => (
              <div
                key={idx}
                className="bg-slate-950/40 border border-slate-800/80 rounded-xl p-4 flex flex-col justify-between space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-indigo-400" />
                    {snapshot.timestamp}
                  </span>
                  <span className="text-xs font-extrabold text-indigo-400 font-mono">
                    {snapshot.percentage}%
                  </span>
                </div>
                <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden flex">
                  <div
                    style={{ width: `${(snapshot.modernCount / snapshot.totalFiles) * 100}%` }}
                    className="bg-emerald-500 h-full"
                  />
                  <div
                    style={{ width: `${(snapshot.inProgressCount / snapshot.totalFiles) * 100}%` }}
                    className="bg-amber-500 h-full"
                  />
                  <div
                    style={{ width: `${(snapshot.legacyCount / snapshot.totalFiles) * 100}%` }}
                    className="bg-rose-500 h-full"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1 text-[10px] text-center pt-1 border-t border-slate-900">
                  <div>
                    <span className="text-rose-400 font-bold block">{snapshot.legacyCount}</span>
                    <span className="text-slate-500 uppercase text-[8px]">Legacy</span>
                  </div>
                  <div>
                    <span className="text-amber-400 font-bold block">
                      {snapshot.inProgressCount}
                    </span>
                    <span className="text-slate-500 uppercase text-[8px]">In-Prog</span>
                  </div>
                  <div>
                    <span className="text-emerald-400 font-bold block">{snapshot.modernCount}</span>
                    <span className="text-slate-500 uppercase text-[8px]">Modern</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Critical Files + Refactoring Targets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Critical Files */}
        <div className="glass-panel border border-slate-800/80 rounded-2xl p-6">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="p-2 rounded-lg bg-amber-950/60 text-amber-400">
              <Target className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Critical Files</h3>
              <p className="text-[10px] text-slate-400">Highest priority targets for migration</p>
            </div>
          </div>

          <div className="space-y-2">
            {criticalFiles.map((file, idx) => (
              <div
                key={file.path}
                onClick={() => handleRefactorClick(file.path)}
                className="flex items-center gap-3 p-2.5 bg-slate-950/40 border border-slate-800/50 rounded-lg cursor-pointer hover:border-indigo-500/30 transition"
              >
                <span className="text-[10px] font-bold text-slate-500 w-4 text-center">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-semibold text-slate-200 truncate block">
                    {file.name}
                  </span>
                  <span className="text-[9px] text-slate-400 truncate block font-mono">
                    {file.path}
                  </span>
                </div>
                <span className="text-xs font-bold text-indigo-400">{file.priorityScore}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Refactoring Targets */}
        <div className="glass-panel border border-slate-800/80 rounded-2xl p-6">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="p-2 rounded-lg bg-indigo-950/60 text-indigo-400">
              <GitBranch className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Recommended Next</h3>
              <p className="text-[10px] text-slate-400">Files with active rule violations</p>
            </div>
          </div>

          {recommendations.length > 0 ? (
            <div className="space-y-2">
              {recommendations.map((file) => (
                <div
                  key={file.path}
                  onClick={() => handleRefactorClick(file.path)}
                  className="flex items-center justify-between p-2.5 bg-slate-950/40 border border-slate-800/50 rounded-lg cursor-pointer hover:border-indigo-500/30 transition"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-200 truncate">
                        {file.name}
                      </span>
                      <span
                        className={`text-[8px] font-bold uppercase px-1.5 py-0.5 rounded ${
                          file.status === "Legacy"
                            ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                            : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                        }`}
                      >
                        {file.status}
                      </span>
                    </div>
                    <div className="flex gap-3 mt-1 text-[9px] text-slate-400">
                      <span>
                        Violations:{" "}
                        <span className="text-rose-400 font-semibold">
                          {file.violations.length}
                        </span>
                      </span>
                      <span>
                        In: {file.incomingDeps} | Out: {file.outgoingDeps}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRefactorClick(file.path);
                    }}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg px-3 py-1.5 text-[10px] font-semibold cursor-pointer transition ml-3 flex-shrink-0"
                  >
                    Refactor
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-10 bg-emerald-950/5 border border-dashed border-emerald-800/30 rounded-xl">
              <CheckCircle className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
              <h4 className="text-xs font-semibold text-emerald-400">All Modernized!</h4>
              <p className="text-[10px] text-slate-400 mt-1">No files with active violations.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
