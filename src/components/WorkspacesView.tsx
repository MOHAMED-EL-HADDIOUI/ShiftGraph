import React, { useState } from "react";
import { useMigration } from "../contexts/MigrationContext";
import { FolderOpen, ArrowRight, RefreshCw, AlertTriangle, X } from "lucide-react";
import { PageHeader } from "./PageHeader";

export const WorkspacesView: React.FC = () => {
  const {
    activeWorkspace,
    projectName,
    selectWorkspace,
    scanWorkspace,
    cancelScan,
    scanning,
    scanStep,
    error,
    scanResult,
    scanProgress,
    setCurrentView,
  } = useMigration();

  const [manualPath, setManualPath] = useState("");

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualPath.trim()) {
      scanWorkspace(manualPath.trim());
    }
  };

  return (
    <div className="flex-1 p-8 overflow-y-auto bg-slate-900/10 flex flex-col justify-start">
      <PageHeader
        title="Workspaces"
        description="Select or manage the local codebase directory to monitor and refactor."
      />

      {/* Main layout grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Selector Panel */}
        <div className="lg:col-span-2 space-y-6">
          {/* Large Clickable Selector Area */}
          <div
            onClick={() => !scanning && selectWorkspace()}
            className={`glass-panel border rounded-2xl p-10 flex flex-col items-center justify-center text-center cursor-pointer group transition-all duration-300 relative overflow-hidden ${
              scanning
                ? "border-amber-500/20 bg-amber-500/5 cursor-not-allowed"
                : "border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/20"
            }`}
          >
            {/* Background glowing circle */}
            <div className="absolute -top-24 -left-24 w-48 h-48 rounded-full bg-indigo-600/10 blur-3xl group-hover:bg-indigo-600/20 transition-all duration-300" />
            <div className="absolute -bottom-24 -right-24 w-48 h-48 rounded-full bg-indigo-600/10 blur-3xl group-hover:bg-indigo-600/20 transition-all duration-300" />

            <div className="relative z-10 flex flex-col items-center">
              <div
                className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-6 shadow-md transition-all duration-300 ${
                  scanning
                    ? "bg-amber-600/20 text-amber-400 animate-spin"
                    : "bg-slate-800 text-slate-400 group-hover:bg-indigo-600/20 group-hover:text-indigo-400"
                }`}
              >
                {scanning ? <RefreshCw className="w-8 h-8" /> : <FolderOpen className="w-8 h-8" />}
              </div>

              {scanning ? (
                <>
                  <h3 className="text-lg font-semibold text-slate-200">Analyzing Project...</h3>
                  <div className="mt-3 px-3 py-1 bg-slate-900 border border-slate-800 rounded-lg text-xs font-mono text-indigo-400">
                    {scanStep || "Working..."}
                  </div>
                  {/* Real-time progress */}
                  {scanProgress && (
                    <div className="mt-3 text-xs text-slate-400 space-y-1">
                      <div>
                        Scanned: {scanProgress.filesScanned} / {scanProgress.totalFiles}
                      </div>
                      {scanProgress.filesCached > 0 && (
                        <div className="text-emerald-500">
                          Cached: {scanProgress.filesCached} files (skipped)
                        </div>
                      )}
                      {scanProgress.filesChanged > 0 && (
                        <div className="text-amber-500">
                          Changed: {scanProgress.filesChanged} files
                        </div>
                      )}
                    </div>
                  )}
                  {/* Progress bar */}
                  <div className="w-64 h-1.5 bg-slate-800 rounded-full mt-4 overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 rounded-full transition-all duration-300"
                      style={{
                        width: scanProgress
                          ? `${Math.min(100, Math.round((scanProgress.filesScanned / Math.max(scanProgress.totalFiles, 1)) * 100))}%`
                          : "60%",
                      }}
                    />
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      cancelScan();
                    }}
                    className="mt-4 px-4 py-1.5 bg-red-600/20 hover:bg-red-600/30 text-red-400 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel Scan
                  </button>
                  <p className="text-sm text-slate-400 max-w-sm mt-3 leading-relaxed">
                    Reading directory contents and applying migration rules. Incremental scanning
                    skips unchanged files.
                  </p>
                </>
              ) : (
                <>
                  <h3 className="text-lg font-semibold text-slate-200 group-hover:text-white transition-all duration-200">
                    Open Local Folder
                  </h3>
                  <p className="text-sm text-slate-400 max-w-sm mt-2 leading-relaxed">
                    Click here to choose a local project. ShiftGraph will automatically traverse all
                    folders and respect your `.gitignore`.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Manual Input Fallback */}
          <form
            onSubmit={handleManualSubmit}
            className="glass-panel border border-slate-800/80 rounded-xl p-5 flex flex-col sm:flex-row gap-3 items-center"
          >
            <div className="flex-1 w-full">
              <label
                htmlFor="manual-path"
                className="block text-xs font-semibold text-slate-400 uppercase mb-1.5"
              >
                Paste Folder Path
              </label>
              <input
                id="manual-path"
                type="text"
                value={manualPath}
                onChange={(e) => setManualPath(e.target.value)}
                placeholder="e.g. C:\Users\name\projects\my-app"
                disabled={scanning}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 transition duration-200 disabled:opacity-50"
              />
            </div>
            <button
              type="submit"
              disabled={scanning || !manualPath.trim()}
              className="w-full sm:w-auto mt-5 sm:mt-0 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg px-5 py-2 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Scan Path
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Error Message */}
          {error && (
            <div className="bg-red-950/20 border border-red-800/40 rounded-xl p-4 flex gap-3 text-red-400">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <div>
                <h4 className="text-sm font-semibold">Error Loading Workspace</h4>
                <p className="text-xs text-red-500/80 mt-1">{error}</p>
              </div>
            </div>
          )}
        </div>

        {/* Current Info Panel */}
        <div className="space-y-6">
          <div className="glass-panel border border-slate-800/80 rounded-2xl p-6 h-full flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-4">
                Active Workspace Details
              </h3>

              {activeWorkspace && scanResult ? (
                <div className="space-y-5">
                  <div>
                    <div className="text-[10px] font-semibold text-slate-400 uppercase">
                      Project Name
                    </div>
                    <div className="text-lg font-bold text-white mt-0.5">{projectName}</div>
                  </div>

                  <div>
                    <div className="text-[10px] font-semibold text-slate-400 uppercase">
                      Directory Path
                    </div>
                    <div className="text-xs text-slate-400 bg-slate-950/40 border border-slate-900 px-2 py-1.5 rounded mt-1 font-mono break-all leading-normal select-text">
                      {activeWorkspace}
                    </div>
                  </div>

                  <div className="border-t border-slate-800/50 pt-4 grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-[10px] font-semibold text-slate-400 uppercase">
                        Total Files
                      </div>
                      <div className="text-xl font-bold text-slate-200 mt-0.5">
                        {scanResult.totalFiles}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold text-slate-400 uppercase">
                        Modern Files
                      </div>
                      <div className="text-xl font-bold text-emerald-400 mt-0.5">
                        {scanResult.modernCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold text-slate-400 uppercase">
                        In-Progress
                      </div>
                      <div className="text-xl font-bold text-amber-400 mt-0.5">
                        {scanResult.inProgressCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold text-slate-400 uppercase">
                        Legacy Files
                      </div>
                      <div className="text-xl font-bold text-rose-400 mt-0.5">
                        {scanResult.legacyCount}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center py-10">
                  <FolderOpen className="w-12 h-12 text-slate-700 mx-auto mb-3" />
                  <p className="text-sm text-slate-400">No project folder scanned yet.</p>
                </div>
              )}
            </div>

            {activeWorkspace && scanResult && (
              <button
                onClick={() => setCurrentView("dashboard")}
                className="w-full mt-6 bg-slate-800 hover:bg-slate-700 text-white rounded-xl py-3 text-sm font-semibold transition duration-200 flex items-center justify-center gap-2 cursor-pointer"
              >
                Go to Dashboard
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
