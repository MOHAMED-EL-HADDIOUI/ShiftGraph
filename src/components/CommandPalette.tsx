import React, { useState, useEffect, useRef, useMemo } from "react";
import { useMigration } from "../contexts/MigrationContext";
import {
  Search,
  FolderCode,
  BarChart3,
  Files,
  Network,
  FileSpreadsheet,
  Settings,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowRight,
} from "lucide-react";

interface CommandItem {
  id: string;
  title: string;
  subtitle?: string;
  category: "Navigation" | "Files";
  icon: React.ElementType;
  badge?: { text: string; color: string };
  action: () => void;
}

export const CommandPalette: React.FC = () => {
  const { setCurrentView, activeWorkspace, scanResult, setSelectedFilePath } = useMigration();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Global keyboard shortcut listener (Ctrl+K / Cmd+K / Esc)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Build commands list
  const commands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      {
        id: "nav-workspaces",
        title: "Go to Workspaces",
        subtitle: "Select or switch active project workspace",
        category: "Navigation",
        icon: FolderCode,
        action: () => {
          setCurrentView("workspaces");
          setIsOpen(false);
        },
      },
      {
        id: "nav-dashboard",
        title: "Go to Dashboard",
        subtitle: "View migration metrics and overview",
        category: "Navigation",
        icon: BarChart3,
        badge: !activeWorkspace
          ? { text: "Requires Workspace", color: "bg-slate-800 text-slate-400" }
          : undefined,
        action: () => {
          if (activeWorkspace) {
            setCurrentView("dashboard");
            setIsOpen(false);
          }
        },
      },
      {
        id: "nav-explorer",
        title: "Go to File Explorer",
        subtitle: "Inspect project files and violations",
        category: "Navigation",
        icon: Files,
        badge: !activeWorkspace
          ? { text: "Requires Workspace", color: "bg-slate-800 text-slate-400" }
          : undefined,
        action: () => {
          if (activeWorkspace) {
            setCurrentView("explorer");
            setIsOpen(false);
          }
        },
      },
      {
        id: "nav-graph",
        title: "Go to Dependency Graph",
        subtitle: "Visualize interactive import relationships",
        category: "Navigation",
        icon: Network,
        badge: !activeWorkspace
          ? { text: "Requires Workspace", color: "bg-slate-800 text-slate-400" }
          : undefined,
        action: () => {
          if (activeWorkspace) {
            setCurrentView("graph");
            setIsOpen(false);
          }
        },
      },
      {
        id: "nav-reports",
        title: "Go to Reports & Git",
        subtitle: "Export summary reports and commit history",
        category: "Navigation",
        icon: FileSpreadsheet,
        badge: !activeWorkspace
          ? { text: "Requires Workspace", color: "bg-slate-800 text-slate-400" }
          : undefined,
        action: () => {
          if (activeWorkspace) {
            setCurrentView("reports");
            setIsOpen(false);
          }
        },
      },
      {
        id: "nav-settings",
        title: "Go to Settings",
        subtitle: "Configure rules and AI API key",
        category: "Navigation",
        icon: Settings,
        action: () => {
          setCurrentView("settings");
          setIsOpen(false);
        },
      },
    ];

    // Add scanned files if available
    if (scanResult?.files) {
      scanResult.files.forEach((file) => {
        let badgeColor = "bg-emerald-950/60 text-emerald-400 border border-emerald-800/40";
        if (file.status === "Legacy")
          badgeColor = "bg-rose-950/60 text-rose-400 border border-rose-800/40";
        if (file.status === "In-Progress")
          badgeColor = "bg-amber-950/60 text-amber-400 border border-amber-800/40";

        items.push({
          id: `file-${file.path}`,
          title: file.name,
          subtitle: file.path,
          category: "Files",
          icon:
            file.status === "Legacy"
              ? AlertCircle
              : file.status === "In-Progress"
                ? Clock
                : CheckCircle2,
          badge: { text: file.status, color: badgeColor },
          action: () => {
            setSelectedFilePath(file.path);
            setCurrentView("explorer");
            setIsOpen(false);
          },
        });
      });
    }

    return items;
  }, [activeWorkspace, scanResult, setCurrentView, setSelectedFilePath]);

  // Filter commands by query
  const filteredCommands = useMemo(() => {
    if (!query.trim()) return commands;
    const q = query.toLowerCase();
    return commands.filter(
      (cmd) =>
        cmd.title.toLowerCase().includes(q) ||
        (cmd.subtitle && cmd.subtitle.toLowerCase().includes(q)),
    );
  }, [commands, query]);

  // Reset selected index when filtered list changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [filteredCommands]);

  // Handle arrow keys & enter inside input
  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredCommands.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex(
        (prev) => (prev - 1 + filteredCommands.length) % Math.max(1, filteredCommands.length),
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filteredCommands[selectedIndex]) {
        filteredCommands[selectedIndex].action();
      }
    }
  };

  // Trap Tab focus inside the dialog (UX-5)
  const handleDialogKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const focusables = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>(
        'input, button, [tabindex]:not([tabindex="-1"])',
      ) ?? [],
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey) {
      if (active === first || !dialogRef.current?.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !dialogRef.current?.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  };

  // Scroll active item into view
  useEffect(() => {
    if (listRef.current) {
      const activeEl = listRef.current.children[selectedIndex] as HTMLElement;
      if (activeEl) {
        activeEl.scrollIntoView({ block: "nearest" });
      }
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-20 p-4"
      onClick={() => setIsOpen(false)}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={handleDialogKeyDown}
        className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[70vh] animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Header */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-800/80 bg-slate-950/40">
          <Search className="w-4 h-4 text-indigo-400 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-activedescendant={
              filteredCommands[selectedIndex]
                ? `cmd-${filteredCommands[selectedIndex].id}`
                : undefined
            }
            aria-label="Search commands and files"
            placeholder="Type a command or search files... (Press Esc to close)"
            className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
          />
          <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-semibold font-mono text-slate-400 bg-slate-800 border border-slate-700 rounded-md shadow-sm">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          id="command-palette-listbox"
          role="listbox"
          aria-label="Commands and files"
          className="flex-1 overflow-y-auto p-2 space-y-1"
        >
          {filteredCommands.length === 0 ? (
            <div className="text-center py-10 text-slate-400 text-xs" role="status">
              No matching commands or files found for "
              <span className="text-slate-300">{query}</span>"
            </div>
          ) : (
            filteredCommands.map((cmd, idx) => {
              const Icon = cmd.icon;
              const isSelected = idx === selectedIndex;

              return (
                <button
                  key={cmd.id}
                  id={`cmd-${cmd.id}`}
                  role="option"
                  aria-selected={isSelected}
                  onClick={cmd.action}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition duration-150 cursor-pointer ${
                    isSelected
                      ? "bg-indigo-600/15 border border-indigo-500/30 text-white"
                      : "text-slate-300 hover:bg-slate-800/50 border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 pr-2">
                    <div
                      className={`p-2 rounded-lg flex-shrink-0 ${
                        isSelected
                          ? "bg-indigo-600 text-white shadow-md shadow-indigo-500/20"
                          : "bg-slate-800/80 text-slate-400"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold truncate">{cmd.title}</span>
                        {cmd.badge && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${cmd.badge.color}`}
                          >
                            {cmd.badge.text}
                          </span>
                        )}
                      </div>
                      {cmd.subtitle && (
                        <p className="text-[10px] text-slate-400 truncate font-mono mt-0.5">
                          {cmd.subtitle}
                        </p>
                      )}
                    </div>
                  </div>

                  {isSelected && (
                    <ArrowRight className="w-3.5 h-3.5 text-indigo-400 flex-shrink-0 ml-2" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 bg-slate-950/60 border-t border-slate-800/60 flex items-center justify-between text-[10px] text-slate-400">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="font-mono bg-slate-800 px-1 py-0.5 rounded text-slate-400">↑↓</kbd>{" "}
              Navigate
            </span>
            <span>
              <kbd className="font-mono bg-slate-800 px-1 py-0.5 rounded text-slate-400">↵</kbd>{" "}
              Select
            </span>
          </div>
          <div>ShiftGraph Command Palette</div>
        </div>
      </div>
    </div>
  );
};
