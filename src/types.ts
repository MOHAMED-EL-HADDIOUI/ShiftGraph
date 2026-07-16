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

export type ViewName = "workspaces" | "dashboard" | "explorer" | "settings" | "reports" | "graph";
