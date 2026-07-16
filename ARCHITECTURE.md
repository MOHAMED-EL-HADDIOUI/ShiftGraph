# Architecture

## System Overview

ShiftGraph is a Tauri 2 desktop application with a Rust backend and React frontend.

```
┌─────────────────────────────────────────────────────┐
│                    ShiftGraph                        │
├─────────────────────┬───────────────────────────────┤
│   React Frontend    │      Rust Backend             │
│   (Vite 7 + TS)    │      (Tauri 2)                │
├─────────────────────┼───────────────────────────────┤
│ MigrationContext    │  scan_project_incremental     │
│ useWorkspace        │  scan::run_scan()             │
│ useGraph            │  scan::ScanCache              │
│ useAI               │  ai_refactor::suggest_refactor│
│ Components          │  Tauri IPC Commands           │
│ Event Listeners     │  Event Emission               │
└─────────────────────┴───────────────────────────────┘
```

## Data Flow

1. **Workspace Selection** → User selects directory via dialog or manual input
2. **Incremental Scan** → Rust backend walks directory, checks SHA-256 cache
3. **File Classification** → Each file matched against migration rules (regex)
4. **Dependency Graph** → Import resolution builds incoming/outgoing dependency maps
5. **Event Streaming** → Progress events emitted to frontend via Tauri Event API
6. **Dashboard** → Metrics, language distribution, risk analysis displayed
7. **AI Refactoring** → User selects file, sends to LLM for suggestions
8. **Reports** → Export Markdown or JSON migration reports

## State Management

Single React Context (`MigrationContext.tsx`) with focused hooks:

- `useWorkspace` — Workspace path, scanning state, errors
- `useGraph` — Scan results, file selection, navigation
- `useAI` — AI config, provider, testing

## Scanner Architecture

### Incremental Scanning

```
1. Load cache from app-data/scan_cache/{hash}.json
2. Walk directory tree (ignore::WalkBuilder)
3. For each file: check mtime + size against cache
4. Skip unchanged files, scan only modified/new files
5. Rebuild dependency graph from all files
6. Save updated cache
```

### Concurrency

- **File Walking**: `ignore::WalkBuilder::build_parallel()` (rayon)
- **File Processing**: `tokio::sync::Semaphore` with `num_cpus` workers
- **Cancellation**: `Arc<AtomicBool>` checked at each file boundary

### Event Channels

| Event | Payload | When |
|-------|---------|------|
| `scan-progress` | phase, message, filesScanned, totalFiles, filesCached, filesChanged | Per-file during scan |
| `scan-finished` | totalFiles, legacyCount, inProgressCount, modernCount, totalSize | Scan complete |
| `scan-error` | message | On error |

## Security Model

- **Path Traversal**: All file I/O uses `canonicalize()` + `starts_with()` check
- **File Size**: Limited to 1MB per file read
- **UTF-8**: Non-UTF-8 files silently skipped
- **API Keys**: Stored in app-data directory, never logged
- **Cache**: Contains only file metadata (hashes, sizes), no file contents

## IPC Commands

| Command | Type | Description |
|---------|------|-------------|
| `scan_project` | sync | Legacy full scan |
| `scan_project_incremental` | async | Incremental scan with events |
| `cancel_scan` | sync | Set cancellation token |
| `is_scan_cancelled` | sync | Check cancellation state |
| `clear_scan_cache` | sync | Delete cache for workspace |
| `get_scan_cache_stats` | sync | Get cache entry count and size |
| `read_file_content` | sync | Read file with path validation |
| `get_git_info` | sync | Get branch and recent commits |
| `save_report_to_file` | sync | Write report to disk |
| `save_scan_history` | sync | Persist scan history |
| `load_scan_history` | sync | Load scan history |
| `suggest_refactor` | sync | Get AI refactoring suggestion |
| `apply_file_content` | sync | Write refactored content |
| `save_ai_config` | sync | Persist AI configuration |
| `load_ai_config` | sync | Load AI configuration |
| `test_ai_connection` | sync | Test AI provider connectivity |
| `fetch_available_models` | sync | List available AI models |
