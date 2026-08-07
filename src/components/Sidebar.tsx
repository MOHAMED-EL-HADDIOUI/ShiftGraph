import React from "react";
import { useMigration } from "../contexts/MigrationContext";
import { useWorkspace } from "../hooks/useWorkspace";
import {
  FolderCode,
  BarChart3,
  Files,
  Settings,
  Activity,
  FileSpreadsheet,
  Network,
  Search,
} from "lucide-react";

export const Sidebar: React.FC = () => {
  const { currentView, setCurrentView } = useMigration();
  const { activeWorkspace, projectName, scanning } = useWorkspace();

  const navItems = [
    { id: "workspaces" as const, label: "Workspaces", icon: FolderCode },
    { id: "dashboard" as const, label: "Dashboard", icon: BarChart3, disabled: !activeWorkspace },
    { id: "explorer" as const, label: "File Explorer", icon: Files, disabled: !activeWorkspace },
    { id: "graph" as const, label: "Dependency Graph", icon: Network, disabled: !activeWorkspace },
    {
      id: "reports" as const,
      label: "Reports & Git",
      icon: FileSpreadsheet,
      disabled: !activeWorkspace,
    },
    { id: "settings" as const, label: "Settings", icon: Settings },
  ];

  const triggerCommandPalette = () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
  };

  return (
    <aside className="w-64 border-r border-slate-800 bg-slate-950 flex flex-col justify-between select-none">
      {/* Brand Logo & Command Search Trigger */}
      <div className="p-6 border-b border-slate-900 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent">
              ShiftGraph
            </h1>
            <span className="text-[10px] text-slate-400 font-medium tracking-wider uppercase">
              Migration Tracker
            </span>
          </div>
        </div>

        <button
          onClick={triggerCommandPalette}
          className="w-full flex items-center justify-between px-3 py-2 bg-slate-900/80 hover:bg-slate-900 border border-slate-800/80 rounded-xl text-xs text-slate-400 hover:text-slate-200 transition duration-150 group cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-400 transition" />
            <span>Search...</span>
          </div>
          <kbd className="px-1.5 py-0.5 text-[9px] font-mono font-semibold text-slate-400 bg-slate-950 border border-slate-800 rounded">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-4 py-6 space-y-1.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentView === item.id;

          return (
            <button
              key={item.id}
              onClick={() => !item.disabled && setCurrentView(item.id)}
              disabled={item.disabled}
              aria-current={isActive ? "page" : undefined}
              className={`w-full flex items-center gap-3.5 px-4 py-3 rounded-lg text-sm font-medium transition-all duration-200 cursor-pointer relative focus-visible:outline-2 focus-visible:outline-indigo-400 focus-visible:outline-offset-2 ${
                item.disabled
                  ? "opacity-35 cursor-not-allowed text-slate-500"
                  : isActive
                    ? "bg-indigo-600/10 text-indigo-400 font-semibold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/50"
              }`}
            >
              {isActive && (
                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-indigo-500 rounded-r-full" />
              )}
              <Icon className={`w-5 h-5 ${isActive ? "text-indigo-400" : "text-slate-400"}`} />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Workspace Status Card */}
      <div className="p-4 border-t border-slate-900 bg-slate-950/50">
        {activeWorkspace ? (
          <div className="p-3 rounded-lg bg-slate-900/40 border border-slate-800/60">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold text-indigo-400 uppercase tracking-wider">
                Workspace
              </span>
              <span
                className={`w-2 h-2 rounded-full ${scanning ? "bg-amber-400 animate-pulse" : "bg-emerald-400"}`}
              />
            </div>
            <div
              className="text-sm font-semibold text-slate-200 truncate"
              title={projectName || ""}
            >
              {projectName}
            </div>
            <div className="text-[10px] text-slate-400 truncate" title={activeWorkspace}>
              {activeWorkspace}
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-lg bg-slate-900/20 border border-dashed border-slate-800 text-center">
            <div className="text-xs font-semibold text-slate-400 mb-1">No Workspace</div>
            <p className="text-[10px] text-slate-400 leading-normal">
              Pick a local project folder to get started.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};
