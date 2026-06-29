import React, { createContext, useContext, useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";

export interface MigrationRule {
  id: string;
  name: string;
  description: string;
  legacyPattern: string;
  targetPattern: string;
  extensions: string[];
  enabled: boolean;
}

export interface ScannedFile {
  path: string;
  name: string;
  size: number;
  status: "Legacy" | "In-Progress" | "Modern";
  violations: string[];
  incomingDeps: number;
  outgoingDeps: number;
  priorityScore: number;
  incomingList: string[];
  outgoingList: string[];
  astSummary?: {
    classes: string[];
    functions: string[];
    imports: string[];
  };
}

export interface ScanResult {
  files: ScannedFile[];
  totalFiles: number;
  legacyCount: number;
  inProgressCount: number;
  modernCount: number;
  totalSize: number;
}

export interface GitCommit {
  hash: string;
  author: string;
  date: string;
  message: string;
}

export interface GitInfo {
  branch: string;
  commits: GitCommit[];
  isGitRepo: boolean;
}

export interface ProgressSnapshot {
  timestamp: string;
  totalFiles: number;
  modernCount: number;
  legacyCount: number;
  inProgressCount: number;
  percentage: number;
}

interface MigrationContextType {
  activeWorkspace: string | null;
  projectName: string | null;
  rules: MigrationRule[];
  scanResult: ScanResult | null;
  scanning: boolean;
  scanStep: string | null;
  error: string | null;
  currentView: "workspaces" | "dashboard" | "explorer" | "settings" | "reports" | "graph";
  selectedFilePath: string | null;
  selectedFileContent: string | null;
  selectedFileLoading: boolean;
  gitInfo: GitInfo | null;
  gitLoading: boolean;
  progressHistory: ProgressSnapshot[];
  setCurrentView: (view: "workspaces" | "dashboard" | "explorer" | "settings" | "reports" | "graph") => void;
  selectWorkspace: () => Promise<void>;
  scanWorkspace: (path: string) => Promise<void>;
  toggleRule: (id: string) => void;
  addRule: (rule: Omit<MigrationRule, "id" | "enabled">) => void;
  setSelectedFilePath: (path: string | null) => void;
  loadSelectedFileContent: (path: string) => Promise<void>;
  fetchGitInfo: (path: string) => Promise<void>;
  exportReport: () => Promise<void>;
  apiKey: string;
  aiProvider: string;
  aiModel: string;
  baseUrl: string;
  aiTestStatus: "idle" | "testing" | "ok" | "error";
  aiTestMessage: string;
  saveAiConfig: (provider: string, key: string, model: string, baseUrl: string) => Promise<void>;
  testAiConnection: () => Promise<void>;
  fetchAvailableModels: () => Promise<string[]>;
  theme: "dark" | "light";
  toggleTheme: () => void;
}

const MigrationContext = createContext<MigrationContextType | undefined>(undefined);

const DEFAULT_RULES: MigrationRule[] = [
  {
    id: "class-components",
    name: "React Class Components",
    description: "Detects legacy class components and encourages refactoring to functional components.",
    legacyPattern: "class\\s+\\w+\\s+extends\\s+(React\\.)?Component",
    targetPattern: "(const|function)\\s+\\w+\\s*(\\(|:\\s*(React\\.)?FC)",
    extensions: [".jsx", ".tsx", ".js", ".ts"],
    enabled: true,
  },
  {
    id: "react-dom-render",
    name: "Legacy ReactDOM Render",
    description: "Detects legacy ReactDOM.render and encourages React 18+ createRoot.",
    legacyPattern: "ReactDOM\\.render\\(",
    targetPattern: "createRoot\\(",
    extensions: [".js", ".ts", ".jsx", ".tsx"],
    enabled: true,
  },
  {
    id: "axios-http",
    name: "Direct Axios Imports",
    description: "Encourages the use of a centralized HTTP utility wrapper rather than raw Axios.",
    legacyPattern: "import\\s+axios\\s+from\\s+['\"]axios['\"]",
    targetPattern: "import\\s+\\w+\\s+from\\s+['\"].*\\/utils\\/http['\"]",
    extensions: [".js", ".ts", ".jsx", ".tsx"],
    enabled: true,
  },
  {
    id: "inline-styles",
    name: "CSS Inline Styles",
    description: "Warns on inline JSX style props; suggests moving styling to Tailwind CSS or CSS Modules.",
    legacyPattern: "style\\s*=\\s*\\{\\{\\s*[a-zA-Z]+",
    targetPattern: "className\\s*=\\s*['\"]",
    extensions: [".jsx", ".tsx"],
    enabled: true,
  },
];

// Helper to check if running inside Tauri
const isTauriVal = () => {
  return typeof window !== "undefined" && (window as any).__TAURI_INTERNALS__ !== undefined;
};

export const MigrationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeWorkspace, setActiveWorkspace] = useState<string | null>(null);
  const [projectName, setProjectName] = useState<string | null>(null);
  const [rules, setRules] = useState<MigrationRule[]>(DEFAULT_RULES);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanStep, setScanStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentView, setCurrentView] = useState<"workspaces" | "dashboard" | "explorer" | "settings" | "reports" | "graph">("workspaces");
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [selectedFileContent, setSelectedFileContent] = useState<string | null>(null);
  const [selectedFileLoading, setSelectedFileLoading] = useState(false);
  const [gitInfo, setGitInfo] = useState<GitInfo | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [progressHistory, setProgressHistory] = useState<ProgressSnapshot[]>([
    { timestamp: "Jun 01", totalFiles: 8, modernCount: 1, legacyCount: 5, inProgressCount: 2, percentage: 12 },
    { timestamp: "Jun 10", totalFiles: 8, modernCount: 2, legacyCount: 4, inProgressCount: 2, percentage: 25 },
    { timestamp: "Jun 18", totalFiles: 8, modernCount: 3, legacyCount: 3, inProgressCount: 2, percentage: 37 },
    { timestamp: "Jun 25", totalFiles: 8, modernCount: 4, legacyCount: 2, inProgressCount: 2, percentage: 50 },
  ]);
  const [apiKey, setApiKey] = useState("");
  const [aiProvider, setAiProvider] = useState("anthropic");
  const [aiModel, setAiModel] = useState("claude-sonnet-4-5");
  const [baseUrl, setBaseUrl] = useState("https://api.anthropic.com/v1");
  const [aiTestStatus, setAiTestStatus] = useState<"idle" | "testing" | "ok" | "error">("idle");
  const [aiTestMessage, setAiTestMessage] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    return (localStorage.getItem("shiftgraph_theme") as "dark" | "light") || "dark";
  });

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      localStorage.setItem("shiftgraph_theme", next);
      return next;
    });
  };

  // Load AI config and persistent scan history on mount
  useEffect(() => {
    if (isTauriVal()) {
      invoke<{ provider?: string; apiKey?: string; model?: string; baseUrl?: string }>("load_ai_config")
        .then((cfg) => {
          setAiProvider(cfg.provider ?? "anthropic");
          setApiKey(cfg.apiKey ?? "");
          setAiModel(cfg.model ?? "claude-sonnet-4-5");
          setBaseUrl(cfg.baseUrl ?? (cfg.provider === "openai_nvidia" ? "https://integrate.api.nvidia.com/v1" : "https://api.anthropic.com/v1"));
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
  }, []);

  // Trigger rescanning when rules change
  useEffect(() => {
    if (activeWorkspace) {
      scanWorkspace(activeWorkspace);
    }
  }, [rules]);

  const selectWorkspace = async () => {
    setError(null);
    if (isTauriVal()) {
      try {
        const selected = await open({
          directory: true,
          multiple: false,
          title: "Select Project Directory to Scan",
        });

        if (selected && typeof selected === "string") {
          setActiveWorkspace(selected);
          // Parse project name from path
          const parts = selected.split(/[/\\]/);
          setProjectName(parts[parts.length - 1] || selected);
          await scanWorkspace(selected);
        }
      } catch (err: any) {
        console.error("Tauri dialog error:", err);
        setError(`Failed to select directory: ${err.message || err}`);
      }
    } else {
      // Browser Mock Workspace selection
      const mockPaths = [
        "C:/Users/developer/projects/legacy-crm-app",
        "C:/Users/developer/projects/old-dashboard",
        "/Users/dev/repos/react-15-ecom",
      ];
      const randomPath = mockPaths[Math.floor(Math.random() * mockPaths.length)];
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
    
    // Asynchronous git fetch
    setScanStep("Reading repository commit feed...");
    fetchGitInfo(path);

    // Filter active rules to send to scanner
    const activeRules = rules.filter((r) => r.enabled);

    if (isTauriVal()) {
      try {
        setScanStep("Running parallel workspace file indexer & AST matchers...");
        const result = await invoke<ScanResult>("scan_project", {
          path,
          rules: activeRules,
        });
        
        setScanStep("Finalizing dashboard metrics...");
        setScanResult(result);
        if (result.totalFiles > 0) {
          const pct = Math.round((result.modernCount / result.totalFiles) * 100);
          const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const newSnapshot: ProgressSnapshot = {
            timestamp: nowStr,
            totalFiles: result.totalFiles,
            modernCount: result.modernCount,
            legacyCount: result.legacyCount,
            inProgressCount: result.inProgressCount,
            percentage: pct
          };
          setProgressHistory(prev => {
            const updated = [...prev.slice(-19), newSnapshot];
            if (isTauriVal()) {
              invoke("save_scan_history", { history: updated }).catch(console.error);
            }
            return updated;
          });
        }
      } catch (err: any) {
        console.error("Tauri scan error:", err);
        setError(`Scan failed: ${err.message || err}`);
      } finally {
        setScanning(false);
        setScanStep(null);
      }
    } else {
      // Browser Mock Scanning progress animation
      setScanStep("Running parallel workspace file indexer & AST matchers...");
      await new Promise((resolve) => setTimeout(resolve, 800));
      setScanStep("Finalizing dashboard metrics...");
      await new Promise((resolve) => setTimeout(resolve, 400));
      setScanStep(null);

      const mockFiles: Omit<ScannedFile, "incomingDeps" | "outgoingDeps" | "priorityScore" | "incomingList" | "outgoingList">[] = [
        {
          path: "src/components/LegacyTable.jsx",
          name: "LegacyTable.jsx",
          size: 15420,
          status: "Legacy",
          violations: ["class-components", "inline-styles"],
        },
        {
          path: "src/components/Header.tsx",
          name: "Header.tsx",
          size: 4210,
          status: "Modern",
          violations: [],
        },
        {
          path: "src/utils/oldHttp.js",
          name: "oldHttp.js",
          size: 8900,
          status: "Legacy",
          violations: ["axios-http"],
        },
        {
          path: "src/index.js",
          name: "index.js",
          size: 2150,
          status: "Legacy",
          violations: ["react-dom-render"],
        },
        {
          path: "src/components/UserProfile.jsx",
          name: "UserProfile.jsx",
          size: 24500,
          status: "In-Progress",
          violations: ["class-components"], // Contains class component but has some modern structures too
        },
        {
          path: "src/pages/Dashboard.tsx",
          name: "Dashboard.tsx",
          size: 32100,
          status: "In-Progress",
          violations: ["inline-styles"], // Uses modern TS function but has inline styles
        },
        {
          path: "src/App.tsx",
          name: "App.tsx",
          size: 5120,
          status: "Modern",
          violations: [],
        },
        {
          path: "src/contexts/AuthContext.tsx",
          name: "AuthContext.tsx",
          size: 12050,
          status: "Modern",
          violations: [],
        },
      ];

      // Filter based on mock rules enabled
      const enabledIds = activeRules.map((r) => r.id);

      const mockConnections: Record<string, { outgoing: string[], incoming: string[] }> = {
        "src/index.js": { outgoing: ["src/App.tsx"], incoming: [] },
        "src/App.tsx": { outgoing: ["src/pages/Dashboard.tsx"], incoming: ["src/index.js"] },
        "src/pages/Dashboard.tsx": { outgoing: ["src/components/Header.tsx"], incoming: ["src/App.tsx"] },
        "src/components/Header.tsx": { outgoing: [], incoming: ["src/pages/Dashboard.tsx", "src/components/LegacyTable.jsx"] },
        "src/components/UserProfile.jsx": { outgoing: ["src/utils/oldHttp.js"], incoming: [] },
        "src/utils/oldHttp.js": { outgoing: [], incoming: ["src/components/UserProfile.jsx"] },
        "src/components/LegacyTable.jsx": { outgoing: ["src/components/Header.tsx"], incoming: [] },
        "src/contexts/AuthContext.tsx": { outgoing: [], incoming: [] }
      };

      const filteredFiles = mockFiles.map((f) => {
        const activeViolations = f.violations.filter((v) => enabledIds.includes(v));
        let status: "Legacy" | "In-Progress" | "Modern" = "Modern";
        
        // Custom logic matching rule settings
        if (f.path.includes("UserProfile")) {
          status = enabledIds.includes("class-components") ? "In-Progress" : "Modern";
        } else if (f.path.includes("Dashboard")) {
          status = enabledIds.includes("inline-styles") ? "In-Progress" : "Modern";
        } else if (activeViolations.length > 0) {
          status = "Legacy";
        }

        const conn = mockConnections[f.path] || { outgoing: [], incoming: [] };

        return {
          ...f,
          violations: activeViolations,
          status,
          incomingList: conn.incoming,
          outgoingList: conn.outgoing,
          incomingDeps: conn.incoming.length,
          outgoingDeps: conn.outgoing.length,
          priorityScore: conn.outgoing.length - conn.incoming.length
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

    if (isTauriVal()) {
      try {
        const content = await invoke<string>("read_file_content", {
          basePath: activeWorkspace,
          relativePath: filePath,
        });
        setSelectedFileContent(content);
      } catch (err: any) {
        console.error("Read file error:", err);
        setSelectedFileContent(`// Error reading file: ${err.message || err}`);
      } finally {
        setSelectedFileLoading(false);
      }
    } else {
      // Mock File Content Web Loader
      await new Promise((resolve) => setTimeout(resolve, 400));
      
      const fileContents: Record<string, string> = {
        "src/components/LegacyTable.jsx": `import React from 'react';\nimport axios from 'axios';\n\nclass LegacyTable extends React.Component {\n  constructor(props) {\n    super(props);\n    this.state = { data: [] };\n  }\n\n  componentDidMount() {\n    axios.get('/api/users')\n      .then(res => this.setState({ data: res.data }));\n  }\n\n  render() {\n    return (\n      <div style={{ padding: '20px', backgroundColor: '#fff' }}>\n        <h2 style={{ fontSize: '18px', color: '#333' }}>User Records</h2>\n        <table>\n          <tbody>\n            {this.state.data.map(item => (\n              <tr key={item.id}><td>{item.name}</td></tr>\n            ))}\n          </tbody>\n        </table>\n      </div>\n    );\n  }\n}\n\nexport default LegacyTable;`,
        "src/components/Header.tsx": `import React from 'react';\nimport { Link } from 'react-router-dom';\n\ninterface HeaderProps {\n  title: string;\n}\n\nexport const Header: React.FC<HeaderProps> = ({ title }) => {\n  return (\n    <header className="flex items-center justify-between p-4 bg-slate-900 border-b border-slate-800">\n      <h1 className="text-xl font-semibold text-white">{title}</h1>\n      <nav>\n        <Link to="/dashboard" className="text-indigo-400 hover:text-indigo-300">Dashboard</Link>\n      </nav>\n    </header>\n  );\n};`,
        "src/utils/oldHttp.js": `import axios from 'axios';\n\n// Raw un-wrapped Axios config\nexport const get = (url) => {\n  return axios.get(url);\n};\n\nexport const post = (url, data) => {\n  return axios.post(url, data);\n};`,
        "src/index.js": `import React from 'react';\nimport ReactDOM from 'react-dom';\nimport App from './App';\n\nReactDOM.render(\n  <React.StrictMode>\n    <App />\n  </React.StrictMode>,\n  document.getElementById('root')\n);`,
        "src/components/UserProfile.jsx": `import React, { useState, useEffect } from 'react';\nimport { fetchUser } from '../utils/http';\n\n// Mixed File: Uses hooks but also has a class component inside it!\nclass UserDetailsPanel extends React.Component {\n  render() {\n    return <div>Details: {this.props.user.details}</div>;\n  }\n}\n\nexport function UserProfile({ userId }) {\n  const [user, setUser] = useState(null);\n\n  useEffect(() => {\n    fetchUser(userId).then(data => setUser(data));\n  }, [userId]);\n\n  if (!user) return <div>Loading...</div>;\n\n  return (\n    <div className="p-6 border rounded-lg bg-slate-800">\n      <h3>{user.name}</h3>\n      <UserDetailsPanel user={user} />\n    </div>\n  );\n}`,
        "src/pages/Dashboard.tsx": `import React from 'react';\nimport { Header } from '../components/Header';\n\n// In-Progress component: Modern React but uses inline CSS styles\nexport const Dashboard = () => {\n  return (\n    <div className="min-h-screen bg-slate-950 text-slate-100">\n      <Header title="System Dashboard" />\n      <main style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>\n        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>\n          <div className="p-4 bg-slate-900 rounded-lg border border-slate-800">\n            <h4>Database Status</h4>\n            <p className="text-emerald-400">Connected</p>\n          </div>\n          <div className="p-4 bg-slate-900 rounded-lg border border-slate-800">\n            <h4>Pending Tasks</h4>\n            <p className="text-amber-400">12 Files Left</p>\n          </div>\n        </div>\n      </main>\n    </div>\n  );\n};`,
        "src/App.tsx": `import React from 'react';\nimport { Dashboard } from './pages/Dashboard';\n\nexport default function App() {\n  return <Dashboard />;\n}`,
        "src/contexts/AuthContext.tsx": `import React, { createContext, useContext, useState } from 'react';\n\nconst AuthContext = createContext(undefined);\n\nexport const AuthProvider = ({ children }) => {\n  const [user, setUser] = useState(null);\n  return (\n    <AuthContext.Provider value={{ user, setUser }}>\n      {children}\n    </AuthContext.Provider>\n  );\n};`
      };

      setSelectedFileContent(fileContents[filePath] || `// Content for mock file: ${filePath}`);
      setSelectedFileLoading(false);
    }
  };

  const toggleRule = (id: string) => {
    setRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const addRule = (newRule: Omit<MigrationRule, "id" | "enabled">) => {
    const id = newRule.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const rule: MigrationRule = {
      ...newRule,
      id,
      enabled: true,
    };
    setRules((prev) => [...prev, rule]);
  };

  const fetchGitInfo = async (path: string) => {
    setGitLoading(true);
    if (isTauriVal()) {
      try {
        const info = await invoke<GitInfo>("get_git_info", { path });
        setGitInfo(info);
      } catch (err: any) {
        console.error("Git fetch error:", err);
        setGitInfo(null);
      } finally {
        setGitLoading(false);
      }
    } else {
      // Mock Git info for browser dev
      await new Promise((resolve) => setTimeout(resolve, 500));
      setGitInfo({
        branch: "main",
        isGitRepo: true,
        commits: [
          { hash: "a1b2c3d", author: "Dev Lead", date: "2026-06-28T18:30:00Z", message: "refactor(components): migrate Header to TypeScript" },
          { hash: "e4f5g6h", author: "Sarah Code", date: "2026-06-27T14:20:00Z", message: "feat(auth): add AuthContext provider" },
          { hash: "i7j8k9l", author: "Dev Lead", date: "2026-06-25T11:15:00Z", message: "chore: update dependencies and build scripts" },
          { hash: "m0n1o2p", author: "Alex Chen", date: "2026-06-22T09:45:00Z", message: "fix(http): centralize API endpoints" },
          { hash: "q3r4s5t", author: "Sarah Code", date: "2026-06-20T16:00:00Z", message: "initial commit" },
        ],
      });
      setGitLoading(false);
    }
  };

  const exportReport = async () => {
    if (!scanResult) return;
    const now = new Date().toLocaleString();
    const progressPercent = scanResult.totalFiles > 0 ? Math.round((scanResult.modernCount / scanResult.totalFiles) * 100) : 0;
    
    const remainingLegacy = scanResult.files.filter(f => f.status !== "Modern");
    const topRecommendations = [...remainingLegacy].sort((a, b) => b.priorityScore - a.priorityScore).slice(0, 5);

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
    topRecommendations.forEach(f => {
      markdown += `| \`${f.path}\` | ${f.status} | ${f.priorityScore} | ${f.incomingDeps} | ${f.outgoingDeps} |\n`;
    });
    markdown += `\n## All Remaining Non-Modern Files\n\n`;
    remainingLegacy.forEach(f => {
      markdown += `- \`${f.path}\` (${f.status}) - Violations: ${f.violations.join(", ") || "None"}\n`;
    });

    if (isTauriVal()) {
      try {
        const filePath = await save({
          title: "Save ShiftGraph Migration Report",
          defaultPath: `${projectName || "ShiftGraph"}-migration-report.md`,
          filters: [{ name: "Markdown", extensions: ["md"] }],
        });
        if (filePath) {
          await invoke("save_report_to_file", { filePath, content: markdown });
        }
      } catch (err: any) {
        console.error("Export report error:", err);
      }
    } else {
      // Browser fallback download
      const blob = new Blob([markdown], { type: "text/markdown" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${projectName || "ShiftGraph"}-migration-report.md`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const saveAiConfig = async (provider: string, key: string, model: string, url: string) => {
    setAiProvider(provider);
    setApiKey(key);
    setAiModel(model);
    setBaseUrl(url);
    if (isTauriVal()) {
      await invoke("save_ai_config", { config: { provider, apiKey: key, model, baseUrl: url } });
    }
  };

  const testAiConnection = async () => {
    setAiTestStatus("testing");
    setAiTestMessage("");
    try {
      if (!isTauriVal()) {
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
      setAiTestMessage(
        msg === "NO_API_KEY" ? "No API key configured." : msg
      );
    }
  };

  const fetchAvailableModels = async (): Promise<string[]> => {
    if (!isTauriVal()) {
      return ["meta/llama-3.3-70b-instruct", "nvidia/llama-3.1-nemotron-70b-instruct", "deepseek-ai/deepseek-r1"];
    }
    return await invoke<string[]>("fetch_available_models");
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
        setCurrentView,
        selectWorkspace,
        scanWorkspace,
        toggleRule,
        addRule,
        setSelectedFilePath,
        loadSelectedFileContent,
        fetchGitInfo,
        exportReport,
        apiKey,
        aiProvider,
        aiModel,
        baseUrl,
        aiTestStatus,
        aiTestMessage,
        saveAiConfig,
        testAiConnection,
        fetchAvailableModels,
        theme,
        toggleTheme,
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
