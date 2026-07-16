# Changelog

## [1.0.0] - 2026-07-16

### Added

- **Incremental Scanning** — SHA-256 file hashing skips unchanged files on rescan
- **Real-Time Progress** — Tauri event streaming shows per-file scan progress
- **Cancellation Support** — Cancel long-running scans at any time
- **Concurrent Worker Pool** — `tokio::sync::Semaphore` with `num_cpus` workers
- **Scan Cache** — Persistent JSON cache in app-data directory
- **Dependency Graph** — Force-directed SVG graph with pan/zoom/filter
- **AI Refactoring** — Anthropic, NVIDIA NIM, and Ollama integration
- **Migration Rules** — Configurable regex-based pattern detection
- **Reports** — Export Markdown and JSON migration reports
- **Dark/Light Theme** — Persistent theme preference
- **Multi-Workspace** — Track multiple project directories
- **Error Boundary** — Graceful error handling with recovery
- **Loading Skeletons** — Skeleton UI during initial load
- **Command Palette** — Keyboard shortcut navigation

### Architecture

- Rust backend with 70 unit tests
- React 19 frontend with TypeScript strict mode
- Tauri 2 for native desktop performance
- Single React Context state management
- Focused hooks: useWorkspace, useGraph, useAI

### Testing

- 70 Rust unit tests (scanner, imports, AST, caching, security)
- Zero TypeScript errors
- Zero Clippy warnings
- Production build verified (MSI + NSIS installers)

### Security

- Path traversal protection via canonicalization
- 1MB file read limit
- UTF-8 validation
- API keys never logged
- Cache stores only metadata, not file contents
