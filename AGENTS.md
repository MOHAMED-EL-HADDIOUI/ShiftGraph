# ShiftGraph — Agent Guide

## What This Is

Desktop app for tracking legacy-to-modern codebase migrations. Tauri 2 (Rust backend) + React 19 + TypeScript + Tailwind CSS 4 + Vite 7. Single package, no monorepo.

## Commands

| Action | Command |
|--------|---------|
| Frontend-only dev (browser mock mode) | `npm run dev` |
| Full app dev (Tauri + Rust backend) | `npm run tauri dev` |
| Production build | `npm run tauri build` |
| Frontend build | `npm run build` (runs `tsc && vite build`) |
| Type check (frontend) | `npm run lint` (runs `tsc --noEmit`) |
| ESLint | `npm run lint:eslint` (runs ESLint on `src/`) |
| Format code | `npm run format` (Prettier, `src/` only) |
| Check formatting | `npm run format:check` |
| Frontend unit tests | `npm test` (Vitest, run once) / `npm run test:watch` |
| Rust unit tests | `cargo test --lib` (from `src-tauri/`) |
| Rust lints | `cargo clippy --lib` (from `src-tauri/`) |

Notes:
- `npm run lint` runs **only** `tsc --noEmit`; ESLint is available separately as `npm run lint:eslint` (`.eslintrc.cjs`, `@typescript-eslint` + `react-hooks` plugins).
- `npm run build` is a typecheck gate: `tsc && vite build`.
- TypeScript strict mode on (`tsconfig.json`): `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`.
- CI: `.github/workflows/ci.yml` runs frontend (tsc, ESLint, Prettier, Vitest, build) and Rust (rustfmt, clippy `-D warnings`, tests, check) gates.

## Two Processes

- **Frontend** (`src/`): Vite dev server on port 1420, strict port (`vite.config.ts`) — fails if unavailable; HMR on 1421 when `TAURI_DEV_HOST` set.
- **Backend** (`src-tauri/`): Rust binary via Tauri CLI. Commands registered in `src-tauri/src/lib.rs:run()`. `main.rs` is Windows-subsystem entry (no console window in release).

`npm run tauri dev` starts both (beforeDevCommand = `npm run dev`). `npm run dev` starts frontend only with mock data.

## Browser Mock Mode

Every Tauri command has a mock fallback when `window.__TAURI_INTERNALS__` is absent. Detection lives in `src/utils/tauri.ts` (`isTauri()`). `npm run dev` returns mock scan data, git info, and file contents via `src/data/mockData.ts` — no Rust toolchain needed.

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
    MigrationContext.tsx      — Single React Context (state backbone, ~555 lines, event-driven scanning)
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
    Skeleton.tsx               — Loading placeholder
    ErrorBoundary.tsx          — Root error boundary
```

## State Management

All state in `src/contexts/MigrationContext.tsx` — single React Context, no Redux/Zustand. Theme persists to `localStorage`. AI config and scan history persist to Tauri app-data directory as JSON (`save_scan_history` / `load_scan_history`).

Types extracted to `src/types.ts`. Mock data extracted to `src/data/mockData.ts`. Default rules in `src/data/defaultRules.ts`.

## Rust Backend

- `src-tauri/src/lib.rs` — Core: parallel scan entry (`ignore::WalkBuilder`), dependency graph, git info, file I/O. **44 unit tests** covering comment stripping, import extraction, AST summary, import resolution, priority scoring, status classification, file filtering, violation detection, path traversal security.
- `src-tauri/src/scan.rs` — Incremental scanner: file hashing (SHA-256), scan cache (JSON in app-data), cancellation tokens (`AtomicBool`), concurrent worker pool (`tokio::sync::Semaphore`), real-time event emission. **17 unit tests** covering cache operations, file classification, hash computation, serialization.
- `src-tauri/src/ai_refactor.rs` — LLM integration (Anthropic + OpenAI-compatible + Ollama endpoints). API key stored in the OS keychain via `keyring` (never in JSON/JS); async `reqwest` with retry/backoff and a 2-slot concurrency semaphore; path-traversal checks on reads/writes; 10 MB write cap and 2000-char prompt snippet cap. **SSRF guard**: every AI `base_url` is validated on save and immediately before each request — https-only except loopback, private/link-local/metadata (169.254.0.0/16) and reserved ranges blocked, embedded credentials rejected (`validate_ai_base_url`). **Prompt hardening**: scanned file content is wrapped in untrusted-data delimiters with explicit ignore-instructions directives; LLM output is shape-validated and size-capped before display/apply. **Tests: prompt building, config defaults/normalization, fence stripping, SSRF guard, constants** (count varies).
- `src-tauri/src/main.rs` — Windows subsystem entry (no console window in release).

Security: all file I/O uses `canonicalize()` + `starts_with()` to block path traversal. `read_file_content` caps at 10 MB; scan reads files in 1 MB chunks and skips non-UTF-8 content. The AI API key never leaves the Rust process — `load_ai_config` returns only `hasApiKey`, and `save_ai_config` stores the secret via the OS keychain.

## Rust → Frontend IPC

Commands registered in `lib.rs:run()` invoke_handler. Key ones: `scan_project`, `scan_project_incremental` (event-driven), `cancel_scan`, `is_scan_cancelled`, `clear_scan_cache`, `get_scan_cache_stats`, `read_file_content`, `get_git_info`, `save_report_to_file`, `save_scan_history`, `load_scan_history`, `suggest_refactor`, `apply_file_content`, `save_ai_config`, `clear_ai_config`, `load_ai_config`, `test_ai_connection`, `fetch_available_models`. New Tauri commands must be added in **three** places: the `invoke_handler` list in `lib.rs:run()`, the `AppManifest::commands` list in `src-tauri/build.rs`, and an `allow-<command>` entry in `src-tauri/capabilities/default.json` (app ACL is deny-by-default — unlisted commands are rejected). Only `dialog:allow-open`/`dialog:allow-save` and `core:event:default` (scan-progress events) are granted; the unused `tauri-plugin-opener` was removed.

Event channels emitted by scan.rs: `scan-progress` (file-level), `scan-finished` (final summary). No `scan-error` channel exists.

## Key Conventions

- All Rust structs use `#[serde(rename_all = "camelCase")]` for JS-compatible serialization
- File paths in scan results use forward slashes (backslashes standardized on Windows)
- `sample-legacy-project/` contains test data for scan validation
- `docs.html` is a standalone static documentation page (not served by Vite)
- `tauri.conf.json` CSP allows `connect-src` only to `api.anthropic.com`, `api.nvidia.com`, `localhost:11434` — new AI endpoints must be added there
- Migration rule regexes (user-defined) are compiled **only on the Rust side** with the `regex` crate (linear-time, backtracking-free → ReDoS-resistant by design); the frontend never executes them. Patterns are rejected if they exceed `MAX_PATTERN_LENGTH` (1000 chars) via `compile_rule_regex` (`src-tauri/src/lib.rs`) — keep all rule-pattern validation in that helper
- ESLint config at `.eslintrc.cjs`, Prettier config at `.prettierrc`