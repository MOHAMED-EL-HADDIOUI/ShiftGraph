import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  MigrationRule,
  ScanResult,
  GitInfo,
  ProgressSnapshot,
  ViewName,
  ScannedFile,
} from "../types";
import { DEFAULT_RULES } from "../data/defaultRules";
import {
  MOCK_SCANNED_FILES,
  MOCK_CONNECTIONS,
  MOCK_GIT_INFO,
  MOCK_FILE_CONTENTS,
  MOCK_WORKSPACE_PATHS,
  MOCK_PROGRESS_HISTORY,
} from "../data/mockData";
import { isTauri } from "../utils/tauri";

interface MigrationContextType {
  activeWorkspace: string | null;
  projectName: string | null;
  rules: MigrationRule[];
  scanResult: ScanResult | null;
  scanning: boolean;
  scanStep: string | null;
  error: string | null;
  currentView: ViewName;
  selectedFilePath: string | null;
  selectedFileContent: string | null;
  selectedFileLoading: boolean;
  gitInfo: GitInfo | null;
  gitLoading: boolean;
  progressHistory: ProgressSnapshot[];
  scanProgress: {
    filesScanned: number;
    totalFiles: number;
    filesCached: number;
    filesChanged: number;
  } | null;
  setCurrentView: (view: ViewName) => void;
  selectWorkspace: () => Promise<void>;
  scanWorkspace: (path: string) => Promise<void>;
  cancelScan: () => Promise<void>;
  toggleRule: (id: string) => void;
  addRule: (rule: Omit<MigrationRule, "id" | "enabled">) => void;
  setSelectedFilePath: (path: string | null) => void;
  loadSelectedFileContent: (path: string) => Promise<void>;
  fetchGitInfo: (path: string) => Promise<void>;
  exportReport: (format?: "md" | "json") => Promise<void>;
  apiKey: string;
  hasAiKey: boolean;
  aiProvider: string;
  aiModel: string;
  baseUrl: string;
  aiTestStatus: "idle" | "testing" | "ok" | "error";
  aiTestMessage: string;
  saveAiConfig: (provider: string, key: string, model: string, baseUrl: string) => Promise<void>;
  clearAiConfig: () => Promise<void>;
  testAiConnection: () => Promise<void>;
  fetchAvailableModels: () => Promise<string[]>;
  theme: "dark" | "light";
  toggleTheme: () => void;
  clearScanCache: () => Promise<void>;
}

const MigrationContext = createContext<MigrationContextType | undefined>(undefined);

export const MigrationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeWorkspace, setActiveWorkspace] = useState<string | null>(null);
  const [projectName, setProjectName] = useState<string | null>(null);
  const [rules, setRules] = useState<MigrationRule[]>(DEFAULT_RULES);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanStep, setScanStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentView, setCurrentView] = useState<ViewName>("workspaces");
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [selectedFileContent, setSelectedFileContent] = useState<string | null>(null);
  const [selectedFileLoading, setSelectedFileLoading] = useState(false);
  const [gitInfo, setGitInfo] = useState<GitInfo | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [progressHistory, setProgressHistory] = useState<ProgressSnapshot[]>(MOCK_PROGRESS_HISTORY);
  const [apiKey, setApiKey] = useState("");
  const [hasAiKey, setHasAiKey] = useState(false);
  const [aiProvider, setAiProvider] = useState("anthropic");
  const [aiModel, setAiModel] = useState("claude-sonnet-4-5");
  const [baseUrl, setBaseUrl] = useState("https://api.anthropic.com/v1");
  const [aiTestStatus, setAiTestStatus] = useState<"idle" | "testing" | "ok" | "error">("idle");
  const [aiTestMessage, setAiTestMessage] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    return (localStorage.getItem("shiftgraph_theme") as "dark" | "light") || "dark";
  });
  const [scanProgress, setScanProgress] = useState<{
    filesScanned: number;
    totalFiles: number;
    filesCached: number;
    filesChanged: number;
  } | null>(null);
  const unlistenRef = useRef<(() => void) | null>(null);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      localStorage.setItem("shiftgraph_theme", next);
      return next;
    });
  };

  // Load AI config and persistent scan history on mount
  useEffect(() => {
    if (isTauri()) {
      invoke<{ provider?: string; hasApiKey?: boolean; model?: string; baseUrl?: string }>(
        "load_ai_config",
      )
        .then((cfg) => {
          setAiProvider(cfg.provider ?? "anthropic");
          setApiKey("");
          setHasAiKey(cfg.hasApiKey ?? false);
          setAiModel(cfg.model ?? "claude-sonnet-4-5");
          setBaseUrl(
            cfg.baseUrl ??
              (cfg.provider === "openai_nvidia"
                ? "https://integrate.api.nvidia.com/v1"
                : "https://api.anthropic.com/v1"),
          );
        })
        .catch(console.error);

      invoke<ProgressSnapshot[]>("load_scan_history")
        .then((savedHistory) => {
          if (savedHistory && savedHistory.length > 0) {
            setProgressHistory(savedHistory);
          }
        })
        .catch(console.error);
    }

    // Subscribe to scan events
    const setupListeners = async () => {
      if (unlistenRef.current) {
        unlistenRef.current();
      }

      const unlistenProgress = await listen<{
        phase: string;
        message: string;
        filesScanned: number;
        totalFiles: number;
        filesCached: number;
        filesChanged: number;
      }>("scan-progress", (event) => {
        setScanStep(event.payload.message);
        setScanProgress({
          filesScanned: event.payload.filesScanned,
          totalFiles: event.payload.totalFiles,
          filesCached: event.payload.filesCached,
          filesChanged: event.payload.filesChanged,
        });
      });

      const unlistenFinished = await listen<{
        totalFiles: number;
        legacyCount: number;
        inProgressCount: number;
        modernCount: number;
        totalSize: number;
        cacheEntries: number;
      }>("scan-finished", () => {
        setScanProgress(null);
      });

      unlistenRef.current = () => {
        unlistenProgress();
        unlistenFinished();
      };
    };

    setupListeners();

    return () => {
      if (unlistenRef.current) {
        unlistenRef.current();
      }
    };
  }, []);

  // Trigger rescanning when rules change
  useEffect(() => {
    if (activeWorkspace) {
      scanWorkspace(activeWorkspace);
    }
  }, [rules]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectWorkspace = async () => {
    setError(null);
    if (isTauri()) {
      try {
        const selected = await open({
          directory: true,
          multiple: false,
          title: "Select Project Directory to Scan",
        });

        if (selected && typeof selected === "string") {
          setActiveWorkspace(selected);
          const parts = selected.split(/[/\\]/);
          setProjectName(parts[parts.length - 1] || selected);
          await scanWorkspace(selected);
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("Tauri dialog error:", err);
        setError(`Failed to select directory: ${message}`);
      }
    } else {
      const randomPath =
        MOCK_WORKSPACE_PATHS[Math.floor(Math.random() * MOCK_WORKSPACE_PATHS.length)];
      setActiveWorkspace(randomPath);
      const parts = randomPath.split("/");
      setProjectName(parts[parts.length - 1]);
      await scanWorkspace(randomPath);
    }
  };

  const scanWorkspace = async (path: string) => {
    setScanning(true);
    setError(null);
    setScanStep("Initializing scanning engine...");
    setScanProgress(null);

    setScanStep("Reading repository commit feed...");
    fetchGitInfo(path);

    const activeRules = rules.filter((r) => r.enabled);

    if (isTauri()) {
      try {
        const result = await invoke<ScanResult>("scan_project_incremental", {
          workspace: path,
          rules: activeRules,
        });

        setScanStep("Finalizing dashboard metrics...");
        setScanResult(result);
        if (result.totalFiles > 0) {
          const pct = Math.round((result.modernCount / result.totalFiles) * 100);
          const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          const newSnapshot: ProgressSnapshot = {
            timestamp: nowStr,
            totalFiles: result.totalFiles,
            modernCount: result.modernCount,
            legacyCount: result.legacyCount,
            inProgressCount: result.inProgressCount,
            percentage: pct,
          };
          setProgressHistory((prev) => {
            const updated = [...prev.slice(-19), newSnapshot];
            if (isTauri()) {
              invoke("save_scan_history", { history: updated }).catch(console.error);
            }
            return updated;
          });
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        if (message === "Scan cancelled") {
          setScanStep("Scan cancelled");
        } else {
          console.error("Tauri scan error:", err);
          setError(`Scan failed: ${message}`);
        }
      } finally {
        setScanning(false);
        setScanStep(null);
        setScanProgress(null);
      }
    } else {
      // Browser Mock
      setScanStep("Running parallel workspace file indexer & AST matchers...");
      await new Promise((resolve) => setTimeout(resolve, 800));
      setScanStep("Finalizing dashboard metrics...");
      await new Promise((resolve) => setTimeout(resolve, 400));
      setScanStep(null);

      const enabledIds = activeRules.map((r) => r.id);

      const filteredFiles: ScannedFile[] = MOCK_SCANNED_FILES.map((f) => {
        const activeViolations = f.violations.filter((v) => enabledIds.includes(v));
        let status: "Legacy" | "In-Progress" | "Modern" = "Modern";

        if (f.path.includes("UserProfile")) {
          status = enabledIds.includes("class-components") ? "In-Progress" : "Modern";
        } else if (f.path.includes("Dashboard")) {
          status = enabledIds.includes("inline-styles") ? "In-Progress" : "Modern";
        } else if (activeViolations.length > 0) {
          status = "Legacy";
        }

        const conn = MOCK_CONNECTIONS[f.path] || { outgoing: [], incoming: [] };

        return {
          ...f,
          violations: activeViolations,
          status,
          incomingList: conn.incoming,
          outgoingList: conn.outgoing,
          incomingDeps: conn.incoming.length,
          outgoingDeps: conn.outgoing.length,
          priorityScore: conn.outgoing.length - conn.incoming.length,
        };
      });

      const legacy = filteredFiles.filter((f) => f.status === "Legacy").length;
      const inProgress = filteredFiles.filter((f) => f.status === "In-Progress").length;
      const modern = filteredFiles.filter((f) => f.status === "Modern").length;
      const totalSize = filteredFiles.reduce((acc, f) => acc + f.size, 0);

      setScanResult({
        files: filteredFiles,
        totalFiles: filteredFiles.length,
        legacyCount: legacy,
        inProgressCount: inProgress,
        modernCount: modern,
        totalSize,
      });
      setScanning(false);
    }
  };

  const loadSelectedFileContent = async (filePath: string) => {
    if (!activeWorkspace) return;
    setSelectedFileLoading(true);
    setSelectedFilePath(filePath);

    if (isTauri()) {
      try {
        const content = await invoke<string>("read_file_content", {
          basePath: activeWorkspace,
          relativePath: filePath,
        });
        setSelectedFileContent(content);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("Read file error:", err);
        setSelectedFileContent(`// Error reading file: ${message}`);
      } finally {
        setSelectedFileLoading(false);
      }
    } else {
      await new Promise((resolve) => setTimeout(resolve, 400));
      setSelectedFileContent(
        MOCK_FILE_CONTENTS[filePath] || `// Content for mock file: ${filePath}`,
      );
      setSelectedFileLoading(false);
    }
  };

  const toggleRule = (id: string) => {
    setRules((prev) => prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));
  };

  const addRule = (newRule: Omit<MigrationRule, "id" | "enabled">) => {
    const id = newRule.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const rule: MigrationRule = { ...newRule, id, enabled: true };
    setRules((prev) => [...prev, rule]);
  };

  const fetchGitInfo = async (path: string) => {
    setGitLoading(true);
    if (isTauri()) {
      try {
        const info = await invoke<GitInfo>("get_git_info", { path });
        setGitInfo(info);
      } catch (err: unknown) {
        console.error("Git fetch error:", err);
        setGitInfo(null);
      } finally {
        setGitLoading(false);
      }
    } else {
      await new Promise((resolve) => setTimeout(resolve, 500));
      setGitInfo(MOCK_GIT_INFO);
      setGitLoading(false);
    }
  };

  const exportReport = async (format: "md" | "json" = "md") => {
    if (!scanResult) return;
    const now = new Date().toLocaleString();
    const progressPercent =
      scanResult.totalFiles > 0
        ? Math.round((scanResult.modernCount / scanResult.totalFiles) * 100)
        : 0;

    const remainingLegacy = scanResult.files.filter((f) => f.status !== "Modern");
    const topRecommendations = [...remainingLegacy]
      .sort((a, b) => b.priorityScore - a.priorityScore)
      .slice(0, 5);

    let content: string;
    let ext: string;
    let mimeType: string;

    if (format === "json") {
      const report = {
        project: projectName || "Unknown Workspace",
        scanTimestamp: now,
        activeBranch: gitInfo?.branch || "N/A",
        summary: {
          overallProgress: progressPercent,
          totalFiles: scanResult.totalFiles,
          modernFiles: scanResult.modernCount,
          inProgressFiles: scanResult.inProgressCount,
          legacyFiles: scanResult.legacyCount,
          totalSize: scanResult.totalSize,
        },
        topRecommendations: topRecommendations.map((f) => ({
          path: f.path,
          status: f.status,
          priorityScore: f.priorityScore,
          incomingDeps: f.incomingDeps,
          outgoingDeps: f.outgoingDeps,
          violations: f.violations,
        })),
        allNonModernFiles: remainingLegacy.map((f) => ({
          path: f.path,
          status: f.status,
          priorityScore: f.priorityScore,
          violations: f.violations,
        })),
      };
      content = JSON.stringify(report, null, 2);
      ext = "json";
      mimeType = "application/json";
    } else {
      let markdown = `# ShiftGraph Migration Report\n\n`;
      markdown += `**Project:** ${projectName || "Unknown Workspace"}\n`;
      markdown += `**Scan Timestamp:** ${now}\n`;
      markdown += `**Active Branch:** ${gitInfo?.branch || "N/A"}\n\n`;
      markdown += `## Migration Summary\n\n`;
      markdown += `- **Overall Progress:** ${progressPercent}%\n`;
      markdown += `- **Total Files:** ${scanResult.totalFiles}\n`;
      markdown += `- **Modern Files:** ${scanResult.modernCount}\n`;
      markdown += `- **In-Progress Files:** ${scanResult.inProgressCount}\n`;
      markdown += `- **Legacy Files:** ${scanResult.legacyCount}\n\n`;
      markdown += `## Top Recommended Refactoring Targets\n\n`;
      markdown += `| File | Status | Priority Score | Inbound Deps | Outbound Deps |\n`;
      markdown += `| --- | --- | --- | --- | --- |\n`;
      topRecommendations.forEach((f) => {
        markdown += `| \`${f.path}\` | ${f.status} | ${f.priorityScore} | ${f.incomingDeps} | ${f.outgoingDeps} |\n`;
      });
      markdown += `\n## All Remaining Non-Modern Files\n\n`;
      remainingLegacy.forEach((f) => {
        markdown += `- \`${f.path}\` (${f.status}) - Violations: ${f.violations.join(", ") || "None"}\n`;
      });
      content = markdown;
      ext = "md";
      mimeType = "text/markdown";
    }

    if (isTauri()) {
      try {
        const filePath = await save({
          title: "Save ShiftGraph Migration Report",
          defaultPath: `${projectName || "ShiftGraph"}-migration-report.${ext}`,
          filters: [{ name: format === "json" ? "JSON" : "Markdown", extensions: [ext] }],
        });
        if (filePath) {
          await invoke("save_report_to_file", { filePath, content });
        }
      } catch (err: unknown) {
        console.error("Export report error:", err);
      }
    } else {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${projectName || "ShiftGraph"}-migration-report.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const saveAiConfig = async (provider: string, key: string, model: string, url: string) => {
    setAiProvider(provider);
    setApiKey(key);
    setHasAiKey(key.trim().length > 0);
    setAiModel(model);
    setBaseUrl(url);
    if (isTauri()) {
      await invoke("save_ai_config", { config: { provider, apiKey: key, model, baseUrl: url } });
    }
  };

  const clearAiConfig = async () => {
    setApiKey("");
    setHasAiKey(false);
    if (isTauri()) {
      await invoke("clear_ai_config");
    }
  };

  const testAiConnection = async () => {
    setAiTestStatus("testing");
    setAiTestMessage("");
    try {
      if (!isTauri()) {
        await new Promise((r) => setTimeout(r, 800));
        setAiTestStatus("ok");
        setAiTestMessage("OK (browser mock)");
        return;
      }
      const result = await invoke<string>("test_ai_connection");
      setAiTestStatus("ok");
      setAiTestMessage(result);
    } catch (err: unknown) {
      const msg = String(err);
      setAiTestStatus("error");
      setAiTestMessage(msg === "NO_API_KEY" ? "No API key configured." : msg);
    }
  };

  const fetchAvailableModels = async (): Promise<string[]> => {
    if (!isTauri()) {
      if (aiProvider === "openai_nvidia") {
        return [
          "meta/llama-3.3-70b-instruct",
          "nvidia/llama-3.1-nemotron-70b-instruct",
          "deepseek-ai/deepseek-r1",
          "nvidia/llama-3.3-nemotron-super-49b",
          "mistralai/mistral-7b-instruct-v0.3",
        ];
      }
      if (aiProvider === "ollama") {
        return ["llama3.1", "llama3.2", "mistral", "deepseek-coder-v2", "nomic-embed-text"];
      }
      return ["claude-sonnet-4-5", "claude-opus-4-1", "claude-3-7-sonnet", "claude-3-5-haiku"];
    }
    return await invoke<string[]>("fetch_available_models");
  };

  const cancelScan = async () => {
    if (isTauri()) {
      try {
        await invoke("cancel_scan");
      } catch (err) {
        console.error("Failed to cancel scan:", err);
      }
    }
  };

  const clearScanCache = async () => {
    if (isTauri() && activeWorkspace) {
      try {
        await invoke("clear_scan_cache", { workspace: activeWorkspace });
        // Rescan after clearing cache
        await scanWorkspace(activeWorkspace);
      } catch (err) {
        console.error("Failed to clear scan cache:", err);
      }
    }
  };

  return (
    <MigrationContext.Provider
      value={{
        activeWorkspace,
        projectName,
        rules,
        scanResult,
        scanning,
        scanStep,
        error,
        currentView,
        selectedFilePath,
        selectedFileContent,
        selectedFileLoading,
        gitInfo,
        gitLoading,
        progressHistory,
        scanProgress,
        setCurrentView,
        selectWorkspace,
        scanWorkspace,
        cancelScan,
        toggleRule,
        addRule,
        setSelectedFilePath,
        loadSelectedFileContent,
        fetchGitInfo,
        exportReport,
        apiKey,
        hasAiKey,
        aiProvider,
        aiModel,
        baseUrl,
        aiTestStatus,
        aiTestMessage,
        saveAiConfig,
        clearAiConfig,
        testAiConnection,
        fetchAvailableModels,
        theme,
        toggleTheme,
        clearScanCache,
      }}
    >
      {children}
    </MigrationContext.Provider>
  );
};

export const useMigration = () => {
  const context = useContext(MigrationContext);
  if (context === undefined) {
    throw new Error("useMigration must be used within a MigrationProvider");
  }
  return context;
};
