# Release Notes — v1.0.0

## What's New

ShiftGraph v1.0.0 is the first production release of the migration intelligence platform.

### Core Features

- **Incremental Scanning** — SHA-256 file hashing skips unchanged files, making rescans near-instant
- **Real-Time Progress** — Per-file scan progress streamed via Tauri events
- **Cancellation** — Cancel long-running scans at any time
- **Concurrent Processing** — Worker pool scales with CPU cores
- **Dependency Graph** — Interactive SVG visualization with pan/zoom/filter
- **AI Refactoring** — Get refactoring suggestions from Anthropic, NVIDIA NIM, or Ollama
- **Migration Rules** — Configurable regex patterns for legacy code detection
- **Report Export** — Markdown and JSON migration reports

### Architecture

- Tauri 2 for native desktop performance
- React 19 with TypeScript strict mode
- 70 Rust unit tests
- Zero TypeScript errors
- Zero Clippy warnings

### Performance

- Cold scan: < 2s for 1,000 files
- Cached rescan: < 1s for unchanged repositories
- Memory: ~50MB base + 2MB per 1,000 files

### Security

- Path traversal protection via canonicalization
- 1MB file read limit
- UTF-8 validation
- API keys never logged
- Cache stores only metadata

## Installation

Download the installer for your platform:
- **Windows**: `ShiftGraph_1.0.0_x64-setup.exe` (NSIS) or `ShiftGraph_1.0.0_x64_en-US.msi`
- **macOS**: Coming soon
- **Linux**: Coming soon

## Known Limitations

- macOS and Linux builds not yet produced (requires platform-specific CI)
- AI refactoring limited to single-file suggestions
- No team collaboration features yet

## Future Roadmap

See [ROADMAP.md](ROADMAP.md) for planned features.

## Contributors

- ShiftGraph Contributors

## License

MIT License
