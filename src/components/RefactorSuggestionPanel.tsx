import React, { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useMigration } from "../contexts/MigrationContext";
import { useWorkspace } from "../hooks/useWorkspace";
import { useGraph } from "../hooks/useGraph";
import { computeLineDiff, diffStats } from "../utils/lineDiff";
import {
  Sparkles,
  Loader2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertTriangle,
  Settings,
  ChevronDown,
  ChevronRight,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface RefactorSuggestion {
  originalSnippet: string;
  suggestedSnippet: string;
  explanation: string;
}

interface Props {
  violationRuleId: string;
  violationRuleName: string;
  legacyPattern: string;
  targetPattern: string;
  filePath: string;        // relative path within workspace
}

type PanelState = "idle" | "loading" | "done" | "error";

// ─── Inline Notice ────────────────────────────────────────────────────────────

const InlineNotice: React.FC<{ type: "warning" | "error"; message: string }> = ({
  type,
  message,
}) => (
  <div
    className={`flex items-start gap-2 text-[11px] rounded-lg p-3 mt-2 border ${
      type === "warning"
        ? "bg-amber-950/20 border-amber-800/30 text-amber-300"
        : "bg-rose-950/20 border-rose-800/30 text-rose-300"
    }`}
  >
    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
    <span>{message}</span>
  </div>
);

// ─── Diff Viewer ──────────────────────────────────────────────────────────────

const DiffViewer: React.FC<{ original: string; suggested: string }> = ({
  original,
  suggested,
}) => {
  const diff = computeLineDiff(original, suggested);
  const stats = diffStats(diff);

  return (
    <div className="mt-2 rounded-lg overflow-hidden border border-slate-800 text-[10px] font-mono">
      {/* Stats bar */}
      <div className="flex items-center gap-3 bg-slate-900 px-3 py-1.5 border-b border-slate-800">
        <span className="text-emerald-400">+{stats.added}</span>
        <span className="text-rose-400">−{stats.removed}</span>
        <span className="text-slate-500">{stats.unchanged} unchanged</span>
      </div>

      {/* Lines */}
      <div className="max-h-52 overflow-y-auto bg-slate-950">
        {diff.map((line, idx) => (
          <div
            key={idx}
            className={`flex leading-5 px-1 ${
              line.type === "added"
                ? "bg-emerald-950/40 text-emerald-300"
                : line.type === "removed"
                ? "bg-rose-950/40 text-rose-300 line-through opacity-70"
                : "text-slate-400"
            }`}
          >
            <span className="w-5 flex-shrink-0 text-center select-none opacity-40">
              {line.type === "added" ? "+" : line.type === "removed" ? "−" : " "}
            </span>
            <span className="whitespace-pre-wrap break-all">{line.content}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── Confirm Modal ────────────────────────────────────────────────────────────

const ConfirmModal: React.FC<{
  fileName: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ fileName, onConfirm, onCancel }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
    <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-full max-w-sm shadow-2xl">
      <h3 className="text-sm font-bold text-white mb-2">Apply Refactor?</h3>
      <p className="text-xs text-slate-400 mb-5">
        This will overwrite{" "}
        <span className="font-mono text-indigo-300">{fileName}</span> on disk.
        The change cannot be automatically undone (use git to revert).
      </p>
      <div className="flex gap-3 justify-end">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-xs rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 transition"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          className="px-4 py-2 text-xs rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition"
        >
          Apply Change
        </button>
      </div>
    </div>
  </div>
);

// ─── Main Component ───────────────────────────────────────────────────────────

const isTauri = () =>
  typeof window !== "undefined" &&
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ !== undefined;

export const RefactorSuggestionPanel: React.FC<Props> = ({
  violationRuleId: _violationRuleId,
  violationRuleName,
  legacyPattern,
  targetPattern,
  filePath,
}) => {
  const { setCurrentView } = useMigration();
  const { activeWorkspace, scanWorkspace } = useWorkspace();
  const { scanResult } = useGraph();

  const [panelState, setPanelState] = useState<PanelState>("idle");
  const [suggestion, setSuggestion] = useState<RefactorSuggestion | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [expanded, setExpanded] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [applied, setApplied] = useState(false);

  // Grab AST tokens for this file from the scan result
  const fileData = scanResult?.files.find((f) => f.path === filePath);
  const astClasses = fileData?.astSummary?.classes ?? [];
  const astFunctions = fileData?.astSummary?.functions ?? [];

  const fileName = filePath.split("/").pop() ?? filePath;
  const absolutePath = activeWorkspace ? `${activeWorkspace}/${filePath}` : filePath;

  const requestSuggestion = async () => {
    if (!isTauri()) {
      // Browser mock
      setSuggestion({
        originalSnippet:
          'class LegacyComp extends React.Component {\n  render() {\n    return <div>{this.props.title}</div>;\n  }\n}',
        suggestedSnippet:
          'const LegacyComp: React.FC<{ title: string }> = ({ title }) => {\n  return <div>{title}</div>;\n};',
        explanation:
          "Converted class component to functional component with typed props.",
      });
      setPanelState("done");
      setExpanded(true);
      return;
    }

    setPanelState("loading");
    setErrorMsg("");
    setSuggestion(null);

    try {
      const result = await invoke<RefactorSuggestion>("suggest_refactor", {
        args: {
          filePath: absolutePath,
          workspacePath: activeWorkspace ?? "",
          violationRuleName,
          legacyPattern,
          targetPattern,
          astClasses,
          astFunctions,
        },
      });
      setSuggestion(result);
      setPanelState("done");
      setExpanded(true);
    } catch (err: unknown) {
      const msg = String(err);
      if (msg === "NO_API_KEY") {
        setErrorMsg("NO_API_KEY");
      } else {
        setErrorMsg(msg);
      }
      setPanelState("error");
    }
  };

  const handleApply = async () => {
    if (!suggestion || !activeWorkspace) return;
    setShowConfirm(false);
    try {
      await invoke("apply_file_content", {
        workspacePath: activeWorkspace,
        relativePath: filePath,
        newContent: suggestion.suggestedSnippet,
      });
      setApplied(true);
      setPanelState("idle");
      setSuggestion(null);
      // Re-scan so dashboard reflects the new status
      if (activeWorkspace) scanWorkspace(activeWorkspace);
    } catch (err: unknown) {
      setErrorMsg(`Apply failed: ${String(err)}`);
      setPanelState("error");
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  if (applied) {
    return (
      <div className="flex items-center gap-2 mt-2 text-[11px] text-emerald-400 bg-emerald-950/20 border border-emerald-800/30 rounded-lg p-2">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Refactor applied — file saved to disk.
      </div>
    );
  }

  return (
    <div className="mt-2">
      {/* Trigger row */}
      {panelState === "idle" && (
        <button
          onClick={requestSuggestion}
          className="flex items-center gap-1.5 text-[10px] font-semibold text-indigo-400 hover:text-indigo-300 px-2 py-1 rounded-lg bg-indigo-950/30 border border-indigo-900/40 hover:bg-indigo-950/50 transition w-full justify-center mt-1"
        >
          <Sparkles className="w-3 h-3" />
          Suggest AI Refactor
        </button>
      )}

      {/* Loading */}
      {panelState === "loading" && (
        <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />
          Calling Anthropic API…
        </div>
      )}

      {/* Error states */}
      {panelState === "error" && (
        <>
          {errorMsg === "NO_API_KEY" ? (
            <div className="mt-2">
              <InlineNotice
                type="warning"
                message="No API key configured. Add your Anthropic key in Settings."
              />
              <button
                onClick={() => setCurrentView("settings")}
                className="flex items-center gap-1 text-[10px] text-indigo-400 hover:text-indigo-300 mt-1 px-2 py-1 transition"
              >
                <Settings className="w-3 h-3" /> Open Settings
              </button>
            </div>
          ) : (
            <InlineNotice type="error" message={errorMsg} />
          )}
          <button
            onClick={requestSuggestion}
            className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-slate-300 mt-2 transition"
          >
            <RefreshCw className="w-3 h-3" /> Retry
          </button>
        </>
      )}

      {/* Suggestion ready */}
      {panelState === "done" && suggestion && (
        <div className="mt-2">
          {/* Collapsible header */}
          <button
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1.5 w-full text-[10px] font-semibold text-indigo-300 hover:text-indigo-200 transition"
          >
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            <Sparkles className="w-3 h-3" />
            AI Suggestion — {fileName}
          </button>

          {expanded && (
            <>
              {/* Explanation */}
              <p className="text-[10px] text-slate-400 italic mt-1.5 mb-1">
                {suggestion.explanation}
              </p>

              {/* Diff viewer */}
              <DiffViewer
                original={suggestion.originalSnippet}
                suggested={suggestion.suggestedSnippet}
              />

              {/* Actions */}
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => setShowConfirm(true)}
                  className="flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-lg bg-emerald-900/40 border border-emerald-800/40 text-emerald-400 hover:bg-emerald-900/60 transition"
                >
                  <CheckCircle2 className="w-3 h-3" /> Apply
                </button>
                <button
                  onClick={requestSuggestion}
                  className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 transition"
                >
                  <RefreshCw className="w-3 h-3" /> Regenerate
                </button>
                <button
                  onClick={() => {
                    setSuggestion(null);
                    setPanelState("idle");
                  }}
                  className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 hover:text-rose-400 hover:border-rose-900/50 transition"
                >
                  <XCircle className="w-3 h-3" /> Reject
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Confirm modal */}
      {showConfirm && (
        <ConfirmModal
          fileName={fileName}
          onConfirm={handleApply}
          onCancel={() => setShowConfirm(false)}
        />
      )}
    </div>
  );
};
