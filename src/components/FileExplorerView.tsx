import React, { useState, useEffect } from "react";
import { useMigration } from "../contexts/MigrationContext";
import { useGraph } from "../hooks/useGraph";
import { ScannedFile } from "../types";
import { formatSize } from "../utils/format";
import {
  Folder,
  FileText,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  HardDrive,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Code,
} from "lucide-react";
import { PageHeader } from "./PageHeader";
import { RefactorSuggestionPanel } from "./RefactorSuggestionPanel";

interface TreeNode {
  name: string;
  path: string;
  isFolder: boolean;
  children: Record<string, TreeNode>;
  fileData?: ScannedFile;
}

type StatusFilter = "all" | "Legacy" | "In-Progress" | "Modern" | "high-priority";

const FILTER_TABS: { id: StatusFilter; label: string; color: string }[] = [
  { id: "all", label: "All", color: "text-slate-300" },
  { id: "Legacy", label: "Legacy", color: "text-rose-400" },
  { id: "In-Progress", label: "In-Progress", color: "text-amber-400" },
  { id: "Modern", label: "Modern", color: "text-emerald-400" },
  { id: "high-priority", label: "High Priority", color: "text-indigo-400" },
];

export const FileExplorerView: React.FC = () => {
  const { rules } = useMigration();
  const {
    scanResult,
    selectedFilePath,
    selectedFileContent,
    selectedFileLoading,
    loadSelectedFileContent,
  } = useGraph();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [focusedPath, setFocusedPath] = useState<string | null>(null);

  // Tree representation
  const [treeRoot, setTreeRoot] = useState<TreeNode | null>(null);

  // Filter counts
  const filterCounts = scanResult
    ? {
        all: scanResult.totalFiles,
        Legacy: scanResult.legacyCount,
        "In-Progress": scanResult.inProgressCount,
        Modern: scanResult.modernCount,
        "high-priority": scanResult.files.filter((f) => f.priorityScore >= 2).length,
      }
    : { all: 0, Legacy: 0, "In-Progress": 0, Modern: 0, "high-priority": 0 };

  // Recalculate tree when files, search query, or status filter changes
  useEffect(() => {
    if (!scanResult) return;

    const filtered = scanResult.files.filter((f) => {
      // Search filter
      const matchesSearch =
        f.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        f.path.toLowerCase().includes(searchQuery.toLowerCase());
      if (!matchesSearch) return false;

      // Status filter
      switch (statusFilter) {
        case "all":
          return true;
        case "Legacy":
          return f.status === "Legacy";
        case "In-Progress":
          return f.status === "In-Progress";
        case "Modern":
          return f.status === "Modern";
        case "high-priority":
          return f.priorityScore >= 2;
        default:
          return true;
      }
    });

    const root: TreeNode = { name: "Root", path: "", isFolder: true, children: {} };

    filtered.forEach((file) => {
      const parts = file.path.split("/");
      let current = root;

      parts.forEach((part, index) => {
        const isLast = index === parts.length - 1;
        const pathSoFar = parts.slice(0, index + 1).join("/");

        if (!current.children[part]) {
          current.children[part] = {
            name: part,
            path: pathSoFar,
            isFolder: !isLast,
            children: {},
            fileData: isLast ? file : undefined,
          };
        }
        current = current.children[part];
      });
    });

    setTreeRoot(root);

    // Expand all folders by default on search, otherwise just root
    if (searchQuery.trim() !== "") {
      const expansions: Record<string, boolean> = {};
      const registerExpansions = (node: TreeNode) => {
        if (node.isFolder) {
          expansions[node.path] = true;
          Object.values(node.children).forEach((child) => registerExpansions(child));
        }
      };
      Object.values(root.children).forEach((child) => registerExpansions(child));
      setExpandedFolders(expansions);
    }
  }, [scanResult, searchQuery, statusFilter]);

  if (!scanResult) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 bg-slate-900/10">
        <HelpCircle className="w-16 h-16 text-slate-700 mb-3" />
        <p className="text-sm">Please open a workspace first to view files.</p>
      </div>
    );
  }

  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => ({
      ...prev,
      [path]: !prev[path],
    }));
  };

  // Helper to compile a flat list of visible tree nodes in order of rendering
  const getVisibleNodes = (
    node: TreeNode,
    acc: { path: string; isFolder: boolean }[] = [],
  ): { path: string; isFolder: boolean }[] => {
    if (node.path !== "") {
      acc.push({ path: node.path, isFolder: node.isFolder });
    }
    const isExpanded = expandedFolders[node.path] ?? false;
    if (node.path === "" || (node.isFolder && isExpanded)) {
      Object.values(node.children)
        .sort((a, b) => {
          if (a.isFolder && !b.isFolder) return -1;
          if (!a.isFolder && b.isFolder) return 1;
          return a.name.localeCompare(b.name);
        })
        .forEach((child) => getVisibleNodes(child, acc));
    }
    return acc;
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!treeRoot) return;
    const visible = getVisibleNodes(treeRoot);
    if (visible.length === 0) return;

    const currentIndex = visible.findIndex((v) => v.path === focusedPath);

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (currentIndex < visible.length - 1) {
          const nextNode = visible[currentIndex + 1];
          setFocusedPath(nextNode.path);
        } else {
          setFocusedPath(visible[0].path);
        }
        break;
      case "ArrowUp":
        e.preventDefault();
        if (currentIndex > 0) {
          const prevNode = visible[currentIndex - 1];
          setFocusedPath(prevNode.path);
        } else {
          setFocusedPath(visible[visible.length - 1].path);
        }
        break;
      case "ArrowRight":
        e.preventDefault();
        if (focusedPath) {
          const nodeInfo = visible.find((v) => v.path === focusedPath);
          if (nodeInfo?.isFolder) {
            setExpandedFolders((prev) => ({ ...prev, [focusedPath]: true }));
          }
        }
        break;
      case "ArrowLeft":
        e.preventDefault();
        if (focusedPath) {
          const nodeInfo = visible.find((v) => v.path === focusedPath);
          if (nodeInfo?.isFolder && expandedFolders[focusedPath]) {
            setExpandedFolders((prev) => ({ ...prev, [focusedPath]: false }));
          } else {
            const parts = focusedPath.split("/");
            if (parts.length > 1) {
              const parentPath = parts.slice(0, -1).join("/");
              setFocusedPath(parentPath);
            }
          }
        }
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (focusedPath) {
          const nodeInfo = visible.find((v) => v.path === focusedPath);
          if (nodeInfo?.isFolder) {
            setExpandedFolders((prev) => ({
              ...prev,
              [focusedPath]: !expandedFolders[focusedPath],
            }));
          } else {
            loadSelectedFileContent(focusedPath);
          }
        }
        break;
    }
  };

  // Find selected file metadata
  const selectedFile = scanResult.files.find((f) => f.path === selectedFilePath);

  // Render tree node recursively
  const renderNode = (node: TreeNode, depth: number) => {
    const isExpanded = expandedFolders[node.path] ?? false;
    const isFocused = focusedPath === node.path;

    if (node.isFolder) {
      // Don't render "Root" itself, only children
      if (node.path === "") {
        return (
          <div className="space-y-0.5" role="tree" aria-label="Codebase tree view">
            {Object.values(node.children)
              .sort((a, b) => {
                // Directories first
                if (a.isFolder && !b.isFolder) return -1;
                if (!a.isFolder && b.isFolder) return 1;
                return a.name.localeCompare(b.name);
              })
              .map((child) => (
                <div key={child.path}>{renderNode(child, 0)}</div>
              ))}
          </div>
        );
      }

      return (
        <div className="select-none" role="none">
          <div
            onClick={() => {
              toggleFolder(node.path);
              setFocusedPath(node.path);
            }}
            role="treeitem"
            aria-expanded={isExpanded}
            aria-selected={isFocused}
            className={`flex items-center gap-1.5 py-1 px-2 rounded-lg text-slate-300 hover:bg-slate-800/40 hover:text-white cursor-pointer text-xs font-semibold transition duration-150 ${
              isFocused ? "bg-slate-800/80 text-indigo-400 ring-1 ring-indigo-500/50" : ""
            }`}
            style={{ paddingLeft: `${depth * 12 + 8}px` }}
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            )}
            <Folder className="w-4 h-4 text-indigo-400" />
            <span>{node.name}</span>
          </div>

          {isExpanded && (
            <div className="mt-0.5 space-y-0.5" role="group">
              {Object.values(node.children)
                .sort((a, b) => {
                  if (a.isFolder && !b.isFolder) return -1;
                  if (!a.isFolder && b.isFolder) return 1;
                  return a.name.localeCompare(b.name);
                })
                .map((child) => (
                  <div key={child.path}>{renderNode(child, depth + 1)}</div>
                ))}
            </div>
          )}
        </div>
      );
    } else {
      const file = node.fileData!;
      const isSelected = selectedFilePath === file.path;
      const isFocused = focusedPath === file.path;

      let dotColor = "bg-emerald-400";
      if (file.status === "Legacy") dotColor = "bg-rose-400";
      else if (file.status === "In-Progress") dotColor = "bg-amber-400";

      return (
        <div
          onClick={() => {
            loadSelectedFileContent(file.path);
            setFocusedPath(file.path);
          }}
          role="treeitem"
          aria-selected={isSelected}
          className={`flex items-center justify-between py-1.5 px-2 rounded-lg cursor-pointer text-xs transition duration-150 ${
            isSelected
              ? "bg-indigo-600/15 border-l-2 border-indigo-500 text-indigo-300 font-semibold"
              : "text-slate-400 hover:bg-slate-800/20 hover:text-slate-200"
          } ${isFocused ? "ring-1 ring-indigo-500/50 bg-slate-800/60" : ""}`}
          style={{ paddingLeft: `${depth * 12 + 20}px` }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <FileText
              className={`w-3.5 h-3.5 ${isSelected ? "text-indigo-400" : "text-slate-400"}`}
            />
            <span className="truncate">{node.name}</span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="text-[9px] text-slate-400 font-semibold px-1 py-0.5 bg-slate-900/60 rounded border border-slate-800/50">
              {file.incomingDeps} | {file.outgoingDeps}
            </span>
            <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
          </div>
        </div>
      );
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-slate-900/10">
      {/* Top Header Bar */}
      <div className="p-6 pb-2 border-b border-slate-800/60 bg-slate-950/40 flex-shrink-0">
        <PageHeader
          title="File Explorer"
          description="Browse codebase directory tree, examine rule matching logs, and trace dependency links."
        />
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* File Tree Left Pane */}
        <div
          tabIndex={0}
          onKeyDown={handleKeyDown}
          className="w-80 border-r border-slate-800/80 bg-slate-950/20 p-4 flex flex-col h-full select-none focus:outline-none focus:ring-1 focus:ring-indigo-500/30 rounded-l-xl"
        >
          {/* Search */}
          <div className="mb-3">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search files..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 transition duration-200"
            />
          </div>

          {/* Status Filter Tabs */}
          <div className="flex flex-wrap gap-1.5 mb-4">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold transition cursor-pointer ${
                  statusFilter === tab.id
                    ? "bg-indigo-600/20 border border-indigo-500/40 text-indigo-300"
                    : "bg-slate-900/60 border border-slate-800/50 text-slate-400 hover:text-slate-300"
                }`}
              >
                {tab.label}
                <span className="ml-1 text-[9px] font-mono opacity-60">{filterCounts[tab.id]}</span>
              </button>
            ))}
          </div>

          {/* Tree container */}
          <div className="flex-1 overflow-y-auto pr-1">
            {treeRoot && Object.keys(treeRoot.children).length > 0 ? (
              renderNode(treeRoot, 0)
            ) : (
              <div className="text-center py-10 text-xs text-slate-500">
                No matching files found.
              </div>
            )}
          </div>
        </div>

        {/* File Preview Right Pane */}
        <div className="flex-1 flex flex-col h-full bg-slate-950/40 overflow-hidden">
          {selectedFilePath && selectedFile ? (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* File info bar */}
              <div className="p-4 border-b border-slate-900 bg-slate-950/80 flex items-center justify-between flex-shrink-0 select-none">
                <div>
                  <h3 className="text-sm font-bold text-slate-200">{selectedFile.name}</h3>
                  <p className="text-[10px] text-slate-400 font-mono mt-0.5">{selectedFile.path}</p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-[10px] text-slate-400 flex items-center gap-1">
                    <HardDrive className="w-3 h-3" />
                    {formatSize(selectedFile.size)}
                  </span>
                  <span
                    className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${
                      selectedFile.status === "Legacy"
                        ? "bg-rose-500/10 text-rose-400 border border-rose-500/25"
                        : selectedFile.status === "In-Progress"
                          ? "bg-amber-500/10 text-amber-400 border border-amber-500/25"
                          : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/25"
                    }`}
                  >
                    {selectedFile.status}
                  </span>
                </div>
              </div>

              {/* Code / Violations Grid */}
              <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
                {/* Monospace Code Editor Mock */}
                <div className="flex-1 border-b lg:border-b-0 lg:border-r border-slate-900 overflow-hidden flex flex-col bg-slate-950">
                  <div className="text-[10px] bg-slate-950/60 border-b border-slate-900/60 px-4 py-2 text-slate-400 font-mono flex-shrink-0 select-none">
                    CODE PREVIEW (UTF-8 MODE)
                  </div>

                  <div className="flex-1 overflow-auto p-4 font-mono text-xs text-slate-300 leading-relaxed selection:bg-indigo-600/30">
                    {selectedFileLoading ? (
                      <div className="h-full flex items-center justify-center text-slate-400 select-none">
                        <RefreshCw className="w-5 h-5 animate-spin mr-2" />
                        Loading file content...
                      </div>
                    ) : selectedFileContent ? (
                      <pre className="whitespace-pre">
                        <code>
                          {selectedFileContent.split("\n").map((line, idx) => (
                            <div key={idx} className="flex hover:bg-slate-900/20">
                              <span className="w-8 text-slate-500 text-right pr-3 select-none">
                                {idx + 1}
                              </span>
                              <span>{line}</span>
                            </div>
                          ))}
                        </code>
                      </pre>
                    ) : (
                      <div className="h-full flex items-center justify-center text-slate-400 select-none">
                        Empty file.
                      </div>
                    )}
                  </div>
                </div>

                {/* Sidebar Violations Panel */}
                <div className="w-full lg:w-80 overflow-y-auto bg-slate-950/20 p-4 select-none flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">
                      Scanner Findings
                    </h4>

                    {selectedFile.violations.length > 0 ? (
                      <div className="space-y-4">
                        {selectedFile.violations.map((violationId) => {
                          const ruleObj = rules.find((r) => r.id === violationId);
                          return (
                            <div
                              key={violationId}
                              className="p-3 border border-rose-500/10 bg-rose-500/5 rounded-xl space-y-1.5"
                            >
                              <div className="flex items-center gap-1.5 text-rose-400 font-semibold text-xs">
                                <AlertCircle className="w-4 h-4" />
                                {ruleObj ? ruleObj.name : violationId}
                              </div>
                              <p className="text-[10px] text-slate-400 leading-normal">
                                {ruleObj ? ruleObj.description : "Matches legacy source patterns."}
                              </p>
                              <div className="text-[9px] font-mono text-slate-400 mt-2 bg-slate-950/60 p-1.5 rounded border border-slate-900 overflow-x-auto">
                                <div className="truncate">
                                  <span className="text-rose-400/80">Legacy:</span>{" "}
                                  {ruleObj ? ruleObj.legacyPattern : ""}
                                </div>
                                <div className="truncate mt-0.5">
                                  <span className="text-emerald-400/80">Target:</span>{" "}
                                  {ruleObj ? ruleObj.targetPattern : ""}
                                </div>
                              </div>
                              {/* AI Refactor Suggestion */}
                              <RefactorSuggestionPanel
                                violationRuleId={violationId}
                                violationRuleName={ruleObj ? ruleObj.name : violationId}
                                legacyPattern={ruleObj ? ruleObj.legacyPattern : ""}
                                targetPattern={ruleObj ? ruleObj.targetPattern : ""}
                                filePath={selectedFile.path}
                              />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-center py-8 bg-emerald-950/5 border border-dashed border-emerald-800/20 rounded-xl">
                        <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                        <p className="text-xs font-semibold text-emerald-400">No Rule Violations</p>
                        <p className="text-[10px] text-slate-400 mt-1 max-w-[200px] mx-auto leading-relaxed">
                          This file matches the modern framework target or contains no legacy
                          imports.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Dependency Graph Panel */}
                  <div className="mt-6 pt-6 border-t border-slate-900/80">
                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">
                      Dependency Graph
                    </h4>

                    {/* Incoming dependencies list */}
                    <div className="mb-5">
                      <span className="text-[10px] font-bold text-slate-400 uppercase block mb-2">
                        Imported By ({selectedFile.incomingDeps})
                      </span>
                      {selectedFile.incomingDeps > 0 ? (
                        <div className="space-y-1">
                          {selectedFile.incomingList.map((depPath) => (
                            <div
                              key={depPath}
                              onClick={() => loadSelectedFileContent(depPath)}
                              className="text-xs text-indigo-400 hover:text-indigo-300 truncate cursor-pointer font-mono px-2 py-1.5 bg-slate-950/45 hover:bg-slate-900/50 border border-slate-900 rounded transition"
                              title={depPath}
                            >
                              {depPath.split("/").pop()}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-500 block">
                          No incoming dependencies (leaf node).
                        </span>
                      )}
                    </div>

                    {/* Outgoing dependencies list */}
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block mb-2">
                        Imports ({selectedFile.outgoingDeps})
                      </span>
                      {selectedFile.outgoingDeps > 0 ? (
                        <div className="space-y-1">
                          {selectedFile.outgoingList.map((depPath) => (
                            <div
                              key={depPath}
                              onClick={() => loadSelectedFileContent(depPath)}
                              className="text-xs text-indigo-400 hover:text-indigo-300 truncate cursor-pointer font-mono px-2 py-1.5 bg-slate-950/45 hover:bg-slate-900/50 border border-slate-900 rounded transition"
                              title={depPath}
                            >
                              {depPath.split("/").pop()}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-500 block">
                          Imports no internal workspace files.
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Structural AST Summary (AI-Ready Context) */}
                  {selectedFile.astSummary && (
                    <div className="mt-6 pt-6 border-t border-slate-900/80">
                      <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-1.5">
                        <Code className="w-3.5 h-3.5 text-indigo-400" />
                        Structural AST Tokens
                      </h4>

                      {/* Discovered classes */}
                      <div className="mb-4">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1.5">
                          Classes ({selectedFile.astSummary.classes.length})
                        </span>
                        {selectedFile.astSummary.classes.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {selectedFile.astSummary.classes.map((cls) => (
                              <span
                                key={cls}
                                className="text-[10px] font-mono bg-indigo-950/40 text-indigo-300 border border-indigo-900/50 px-2 py-0.5 rounded"
                              >
                                {cls}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500 block">
                            No classes declared.
                          </span>
                        )}
                      </div>

                      {/* Discovered functions */}
                      <div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1.5">
                          Functions ({selectedFile.astSummary.functions.length})
                        </span>
                        {selectedFile.astSummary.functions.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {selectedFile.astSummary.functions.map((func) => (
                              <span
                                key={func}
                                className="text-[10px] font-mono bg-slate-900 text-slate-400 border border-slate-800 px-2 py-0.5 rounded"
                              >
                                {func}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500 block">
                            No functions declared.
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-8 text-center select-none">
              <FileText className="w-16 h-16 text-slate-800 mb-3" />
              <p className="text-sm">
                Select a file from the explorer tree to preview its content and scan logs.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
