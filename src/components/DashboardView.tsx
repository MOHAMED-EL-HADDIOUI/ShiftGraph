import React from "react";
import { useMigration } from "../contexts/MigrationContext";
import { FileCode, CheckCircle, HelpCircle, HardDrive, TrendingUp, TrendingDown, Clock, History } from "lucide-react";
import { PageHeader } from "./PageHeader";

export const DashboardView: React.FC = () => {
  const { scanResult, setCurrentView, setSelectedFilePath, loadSelectedFileContent, progressHistory } = useMigration();

  if (!scanResult) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 bg-slate-900/10">
        <HelpCircle className="w-16 h-16 text-slate-700 mb-3" />
        <p className="text-sm">Please open a workspace first to view dashboard metrics.</p>
      </div>
    );
  }

  const { legacyCount, inProgressCount, modernCount, totalFiles, totalSize, files } = scanResult;

  // Compute delta trends compared to previous snapshot if available
  const prevSnapshot = progressHistory.length >= 2 ? progressHistory[progressHistory.length - 2] : null;
  const modernDelta = prevSnapshot ? modernCount - prevSnapshot.modernCount : 0;
  const legacyDelta = prevSnapshot ? legacyCount - prevSnapshot.legacyCount : 0;

  // Calculate percentage modernized
  // In-progress counts as half-modern or we can count it based on how we define it:
  // Let's do (Modern + In-Progress * 0.5) / Total or simply Modern / Total.
  // Standard: (Modern / Total) * 100
  const progressPercent = totalFiles > 0 ? Math.round((modernCount / totalFiles) * 100) : 0;

  // Format file size
  const formatSize = (bytes: number): string => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  };

  // Recommendations: non-modern files sorted by priorityScore descending
  const recommendations = files
    .filter((f) => f.status !== "Modern")
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 5);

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

      {/* Hero Stats (Progress Gauge & Numeric cards) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Progress Gauge Card */}
        <div className="glass-panel border border-slate-800/80 rounded-2xl p-6 flex flex-col items-center justify-center text-center relative">
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-4 self-start">
            Migration Progress
          </h3>

          <div className="relative w-40 h-40 flex items-center justify-center">
            {/* SVG circle gauge */}
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
              {/* Background Track */}
              <circle
                cx="50"
                cy="50"
                r="40"
                className="stroke-slate-800/40"
                strokeWidth="8"
                fill="transparent"
              />
              {/* Foreground Indicator */}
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
          {/* Card: Total Files */}
          <div className="glass-panel border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
            <div className="flex justify-between items-start">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Codebase Files</span>
              <FileCode className="w-4 h-4 text-slate-500" />
            </div>
            <div className="mt-4">
              <div className="text-2xl font-black text-white">{totalFiles}</div>
              <p className="text-xs text-slate-500 mt-1">Total scanned code files</p>
            </div>
          </div>

          {/* Card: Total Size */}
          <div className="glass-panel border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
            <div className="flex justify-between items-start">
              <span className="text-[11px] font-bold text-slate-500 uppercase">Codebase Size</span>
              <HardDrive className="w-4 h-4 text-slate-500" />
            </div>
            <div className="mt-4">
              <div className="text-2xl font-black text-white">{formatSize(totalSize)}</div>
              <p className="text-xs text-slate-500 mt-1">UTF-8 text content size</p>
            </div>
          </div>

          {/* Card: Modern / In-Progress / Legacy counts with trend comparison */}
          <div className="col-span-2 glass-panel border border-slate-800/80 rounded-xl p-5">
            <div className="flex justify-between items-center mb-4">
              <span className="text-[11px] font-bold text-slate-500 uppercase block">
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
                <span className="block text-[10px] font-bold text-rose-400/85 uppercase">Legacy</span>
                <span className="text-xl font-bold text-rose-400">{legacyCount}</span>
              </div>
              <div className="p-3 bg-amber-500/5 border border-amber-500/10 rounded-lg">
                <span className="block text-[10px] font-bold text-amber-400/85 uppercase">In-Progress</span>
                <span className="text-xl font-bold text-amber-400">{inProgressCount}</span>
              </div>
              <div className="p-3 bg-emerald-500/5 border border-emerald-500/10 rounded-lg">
                <span className="block text-[10px] font-bold text-emerald-400/85 uppercase">Modern</span>
                <span className="text-xl font-bold text-emerald-400">{modernCount}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Scan History & Trend Comparison Timeline Panel */}
      {progressHistory.length > 0 && (
        <div className="glass-panel border border-slate-800/80 rounded-2xl p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-indigo-950/60 text-indigo-400">
                <History className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Scan History & Progress Trends</h3>
                <p className="text-xs text-slate-500">Historical snapshots recorded during project migration runs</p>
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

                {/* Mini progress bar */}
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
                    <span className="text-slate-600 uppercase text-[8px]">Legacy</span>
                  </div>
                  <div>
                    <span className="text-amber-400 font-bold block">{snapshot.inProgressCount}</span>
                    <span className="text-slate-600 uppercase text-[8px]">In-Prog</span>
                  </div>
                  <div>
                    <span className="text-emerald-400 font-bold block">{snapshot.modernCount}</span>
                    <span className="text-slate-600 uppercase text-[8px]">Modern</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Refactor List Section */}
      <div className="glass-panel border border-slate-800/80 rounded-2xl p-6">
        <h3 className="text-base font-bold text-white mb-4">Recommended Next Files to Migrate</h3>

        {recommendations.length > 0 ? (
          <div className="divide-y divide-slate-800/60">
            {recommendations.map((file) => (
              <div key={file.path} className="py-4 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-200 truncate">{file.name}</span>
                    <span
                      className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                        file.status === "Legacy"
                          ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                          : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                      }`}
                    >
                      {file.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 truncate" title={file.path}>
                    {file.path}
                  </p>
                  <div className="flex gap-4 mt-1.5">
                    <span className="text-[10px] text-slate-400 flex items-center gap-1">
                      Size: <span className="font-semibold text-slate-300">{formatSize(file.size)}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 flex items-center gap-1">
                      Rules Violated:{" "}
                      <span className="font-semibold text-rose-400">{file.violations.length}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 flex items-center gap-1">
                      Dependencies:{" "}
                      <span className="font-semibold text-slate-300">In: {file.incomingDeps} | Out: {file.outgoingDeps}</span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4 flex-shrink-0">
                  <div className="text-right hidden sm:block">
                    <span className="text-[10px] font-semibold text-slate-500 uppercase block">
                      Priority Score
                    </span>
                    <span className="text-base font-bold text-indigo-400">{file.priorityScore}</span>
                  </div>
                  <button
                    onClick={() => handleRefactorClick(file.path)}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer transition duration-150"
                  >
                    Refactor
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-10 bg-emerald-950/5 border border-dashed border-emerald-800/30 rounded-xl">
            <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
            <h4 className="text-sm font-semibold text-emerald-400">All Modernized!</h4>
            <p className="text-xs text-slate-500 mt-1">
              No files are marked as Legacy or In-Progress. Exceptional work!
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
