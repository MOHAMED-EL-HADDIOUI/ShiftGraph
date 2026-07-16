# ShiftGraph — Agent Guide

## What This Is

Desktop app for tracking legacy-to-modern codebase migrations. Tauri 2 (Rust backend) + React 19 + TypeScript + Tailwind CSS 4 + Vite 7. Single package, no monorepo.

## Commands

| Action | Command |
|--------|---------|
| Frontend-only dev (browser mock mode) | `npm run dev` |
| Full app dev (Tauri + Rust backend) | `npm run tauri dev` |
| Production build | `npm run tauri build` |
| Type check (frontend) | `npm run lint` (runs `tsc --noEmit`) |
| Format code | `npm run format` |
| Check formatting | `npm run format:check` |
| Rust unit tests | `cargo test --lib` (from `src-tauri/`) |
| Rust lints | `cargo clippy --lib` (from `src-tauri/`) |

TypeScript strict mode on (`tsconfig.json`): `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`.

## Two Processes

- **Frontend** (`src/`): Vite dev server on port 1420, strict port — fails if unavailable.
- **Backend** (`src-tauri/`): Rust binary via Tauri CLI. Commands registered in `src-tauri/src/lib.rs:run()`.

`npm run tauri dev` starts both. `npm run dev` starts frontend only with mock data.

## Browser Mock Mode

Every Tauri command has a mock fallback when `window.__TAURI_INTERNALS__` is absent. The mock detection lives in `src/utils/tauri.ts` (`isTauri()`). This allows UI development without the Rust toolchain — `npm run dev` returns mock scan data, git info, and file contents.

## File Structure

```
src/
  types.ts                    — All TypeScript interfaces (ScannedFile, ScanResult, GitInfo, etc.)
  utils/
    tauri.ts                  — isTauri() detection helper
    graphLayout.ts            — Force-directed graph layout engine
    lineDiff.ts               — Line-level diff utility
    format.ts                 — formatSize, formatPercent, truncate utilities
  data/
    defaultRules.ts           — Default migration rules (class components, ReactDOM.render, axios, inline styles)
    mockData.ts               — Mock files, connections, git info, file contents for browser dev
  contexts/
    MigrationContext.tsx       — Single React Context (state backbone, ~500 lines, event-driven scanning)
  hooks/
    useWorkspace.ts           — Workspace selection, scanning, error state
    useGraph.ts               — Scan results, file navigation
    useAI.ts                  — AI config, provider, testing
  components/
    DashboardView.tsx          — Metrics, language distribution, dependency risk, critical files
    FileExplorerView.tsx       — Tree view with status filters (All/Legacy/In-Progress/Modern/High Priority)
    DependencyGraphView.tsx    — SVG force-directed graph with pan/zoom/filter
    SettingsView.tsx           — Theme, rules config, AI providers (Anthropic/NVIDIA NIM/Ollama)
    RefactorSuggestionPanel.tsx — AI refactor request/display/apply with diff viewer
    ReportsView.tsx            — Git history, migration trend chart, MD/JSON export
    Sidebar.tsx                — Navigation sidebar
    CommandPalette.tsx         — Keyboard shortcut command palette
    WorkspacesView.tsx         — Workspace selection screen with real-time progress
    PageHeader.tsx             — Reusable page header component
```

## State Management

All state in `src/contexts/MigrationContext.tsx` — single React Context, no Redux/Zustand. Theme persists to `localStorage`. AI config and scan history persist to Tauri app-data directory as JSON.

Types extracted to `src/types.ts`. Mock data extracted to `src/data/mockData.ts`. Default rules in `src/data/defaultRules.ts`.

## Rust Backend

- `src-tauri/src/lib.rs` — Core: parallel scan (`ignore::WalkBuilder`), dependency graph, git info, file I/O. **41 unit tests** covering comment stripping, import extraction, AST summary, import resolution, priority scoring, status classification, file filtering, violation detection, path traversal security.
- `src-tauri/src/scan.rs` — Incremental scanner: file hashing (SHA-256), scan cache (JSON in app-data), cancellation tokens (`AtomicBool`), concurrent worker pool (`tokio::sync::Semaphore`), real-time Tauri event emission (`scan-progress`, `scan-finished`, `scan-error`). **29 unit tests** covering cache operations, file classification, hash computation, serialization.
- `src-tauri/src/ai_refactor.rs` — LLM integration (Anthropic + OpenAI-compatible + Ollama endpoints)
- `src-tauri/src/main.rs` — Windows subsystem entry (no console window)

Security: all file I/O uses `canonicalize()` + `starts_with()` to block path traversal. Files read up to 1 MB, non-UTF-8 skipped.

## Rust → Frontend IPC

Commands registered in `lib.rs:run()`. Key ones: `scan_project`, `scan_project_incremental` (event-driven), `cancel_scan`, `is_scan_cancelled`, `clear_scan_cache`, `get_scan_cache_stats`, `read_file_content`, `get_git_info`, `suggest_refactor`, `apply_file_content`, `save_ai_config`, `load_ai_config`, `test_ai_connection`, `fetch_available_models`. New Tauri commands must be added to the `invoke_handler` list.

Event channels: `scan-progress` (file-level granularity), `scan-finished` (final summary), `scan-error`.

## Key Conventions

- All Rust structs use `#[serde(rename_all = "camelCase")]` for JS-compatible serialization
- File paths in scan results use forward slashes (backslashes standardized on Windows)
- `sample-legacy-project/` contains test data for scan validation
- `docs.html` is a standalone static documentation page (not served by Vite)
- ESLint config at `.eslintrc.cjs`, Prettier config at `.prettierrc`
