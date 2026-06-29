<p align="center">
  <img src="src-tauri/icons/128x128.png" alt="ShiftGraph Logo" width="128" height="128" />
</p>

<h1 align="center">ShiftGraph</h1>

<p align="center">
  <strong>Legacy Codebase Migration Tracker</strong><br/>
  A desktop application for tracking and managing legacy-to-modern codebase migrations. Scans local project directories, applies user-defined regex-based migration rules, builds interactive dependency graphs, and optionally uses AI to suggest refactoring changes.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri_2-React_19-TypeScript-blue" alt="Stack" />
  <img src="https://img.shields.io/badge/Tailwind_CSS_4-Vite_7-indigo" alt="Frontend" />
  <img src="https://img.shields.io/badge/Rust-backend-orange" alt="Backend" />
</p>

**Stack:** Tauri 2 (Rust backend) + React 19 + TypeScript + Tailwind CSS 4 + Vite 7

## Quick Start

```bash
npm install
npm run tauri dev
```

For a production build:

```bash
npm run tauri build
```

## Architecture

```
ShiftGraph/
├── src/                          # Frontend (React/TS)
│   ├── main.tsx                  # Entry point
│   ├── App.tsx                   # Root layout + view router
│   ├── App.css                   # Global styles
│   ├── contexts/
│   │   └── MigrationContext.tsx   # Global state provider (all app state)
│   ├── components/
│   │   ├── Sidebar.tsx           # Nav sidebar + workspace status
│   │   ├── WorkspacesView.tsx    # Workspace picker (dialog or manual path)
│   │   ├── DashboardView.tsx     # Migration metrics + progress gauge
│   │   ├── FileExplorerView.tsx  # Tree view + code preview + violations
│   │   ├── DependencyGraphView.tsx # Interactive SVG force-directed graph
│   │   ├── RefactorSuggestionPanel.tsx # AI refactor request/display/apply
│   │   ├── ReportsView.tsx      # Export markdown report + git history
│   │   ├── SettingsView.tsx     # Rules config + AI provider + theme
│   │   ├── CommandPalette.tsx   # Ctrl+K global search/navigate
│   │   └── PageHeader.tsx       # Reusable page header
│   └── utils/
│       ├── graphLayout.ts       # Force-directed graph layout (Fruchterman-Reingold)
│       └── lineDiff.ts          # LCS-based line diff for refactor suggestions
│
├── src-tauri/                   # Backend (Rust/Tauri)
│   ├── src/
│   │   ├── main.rs              # Windows subsystem entry
│   │   ├── lib.rs               # Core: scan, deps, git, file I/O
│   │   └── ai_refactor.rs       # AI refactor engine (Anthropic + OpenAI/NIM)
│   ├── Cargo.toml
│   └── tauri.conf.json
│
├── sample-legacy-project/       # Demo project for testing scans
└── package.json
```

## Core Concepts

### Migration Rules

Each rule defines a **legacy regex pattern** and a **target regex pattern** applied to files with matching extensions. Files are classified as:

| Status | Meaning |
|--------|---------|
| **Legacy** | Matches legacy pattern only |
| **In-Progress** | Matches both legacy and target patterns |
| **Modern** | Matches neither (or only target) |

Four built-in rules ship by default:

| Rule | Detects |
|------|---------|
| `class-components` | React class components → functional |
| `react-dom-render` | `ReactDOM.render()` → `createRoot()` |
| `axios-http` | Direct axios imports → centralized HTTP utility |
| `inline-styles` | JSX `style={{}}` → `className` |

Custom rules can be added from the Settings view with any regex pair and target file extensions.

### Dependency Graph

The Rust backend resolves relative imports (`./`, `../`) across scanned files and builds an incoming/outgoing dependency graph. The **priority score** is computed as:

```
priority_score = outgoing_deps - incoming_deps
```

Files that export more than they import score higher — they are better refactoring targets since changing them affects fewer consumers.

### AI Refactor Engine

Configurable providers:

- **Anthropic Native API** — Claude Sonnet 4.5, Haiku 4.5, Opus 4.5
- **OpenAI-compatible** — NVIDIA NIM, vLLM, Ollama, or any `/v1/chat/completions` endpoint

The AI receives a file snippet, the violated rule, and an AST summary (classes/functions extracted via regex). It returns JSON with `original_snippet`, `suggested_snippet`, and `explanation`. Suggestions include an inline diff viewer, and changes can be applied directly to disk with a confirmation dialog.

## Tauri Commands (Rust → Frontend IPC)

| Command | Purpose |
|---------|---------|
| `scan_project` | Parallel directory walk, classify files, build dependency graph |
| `read_file_content` | Safe file read with path traversal protection |
| `get_git_info` | Branch name + last 10 commits |
| `save_report_to_file` | Write markdown report to disk |
| `save_scan_history` / `load_scan_history` | Persist progress snapshots in app-data |
| `suggest_refactor` | Call LLM API for refactor suggestion |
| `apply_file_content` | Write refactored content to file |
| `save_ai_config` / `load_ai_config` | Persist AI provider settings |
| `test_ai_connection` | Ping the configured LLM endpoint |
| `fetch_available_models` | List models from OpenAI-compatible API |

## Key Technical Details

### Scanning Engine (`lib.rs`)

- Uses `ignore::WalkBuilder` for parallel directory traversal (respects `.gitignore`)
- Files read up to 1 MB; non-UTF-8 files skipped
- Regex compilation happens once, shared across threads via `Arc`
- Path traversal prevented via `canonicalize()` + `starts_with()` checks

### Graph Layout (`graphLayout.ts`)

- Pure-TypeScript Fruchterman-Reingold force-directed layout
- 180 iterations with fixed parameters: repulsion=8000, spring=0.04, damping=0.82
- No external dependencies

### State Management

All state lives in `MigrationContext` (React Context). No Redux or Zustand. Theme preference is persisted to `localStorage`. AI configuration and scan history are persisted to the Tauri app-data directory as JSON.

### Browser Fallback

Every Tauri command has a mock fallback for browser-based development — mock scan data, mock git info, and mock file contents are returned when `__TAURI_INTERNALS__` is not detected. This allows running the frontend standalone via `npm run dev` for UI development without compiling the Rust backend.

## Security Notes

- API keys are stored unencrypted in the Tauri app-data directory (`ai_config.json`)
- CSP is disabled (`"csp": null`) in `tauri.conf.json` for development flexibility
- All file I/O validates paths against canonicalized root to prevent directory traversal attacks
- The `apply_file_content` command enforces the same canonical path check before writing

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
