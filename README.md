# ShiftGraph

Migration intelligence platform for tracking legacy-to-modern codebase migrations.

## Overview

ShiftGraph is a desktop application that scans your codebase, identifies legacy patterns (class components, inline styles, deprecated APIs), builds a dependency graph, and provides AI-powered refactoring suggestions to guide your migration journey.

## Features

- **Incremental Scanning** — SHA-256 file hashing skips unchanged files on rescan
- **Real-Time Progress** — Tauri event streaming shows per-file scan progress
- **Cancellation Support** — Cancel long-running scans at any time
- **Dependency Graph** — Force-directed SVG graph with pan/zoom/filter
- **AI Refactoring** — Anthropic, NVIDIA NIM, and Ollama integration
- **Migration Rules** — Configurable regex-based pattern detection
- **Reports** — Export Markdown and JSON migration reports
- **Dark/Light Theme** — Persistent theme preference
- **Multi-Workspace** — Track multiple project directories

## Screenshots

<!-- Add screenshots here -->
<!-- ![Dashboard](docs/screenshots/dashboard.png) -->
<!-- ![File Explorer](docs/screenshots/file-explorer.png) -->
<!-- ![Dependency Graph](docs/screenshots/dependency-graph.png) -->
<!-- ![Settings](docs/screenshots/settings.png) -->

## Architecture

```
src-tauri/           Rust backend (Tauri 2)
  src/lib.rs         Core scanner, IPC commands, tests
  src/scan.rs        Incremental scanner, caching, events
  src/ai_refactor.rs LLM integration (Anthropic/OpenAI/Ollama)
  src/main.rs        Windows subsystem entry

src/                 React frontend (Vite 7 + TypeScript)
  src/contexts/      MigrationContext (single state backbone)
  src/hooks/         useWorkspace, useGraph, useAI
  src/components/    Dashboard, FileExplorer, DependencyGraph, Settings, Reports
  src/utils/         tauri detection, graph layout, line diff, formatting
  src/types.ts       All TypeScript interfaces
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for detailed architecture documentation.

## Installation

### Prerequisites

- [Node.js](https://nodejs.org/) 18+
- [Rust](https://rustup.rs/) (latest stable)
- [Tauri CLI](https://v2.tauri.app/start/prerequisites/)

### Development

```bash
# Install dependencies
npm install

# Frontend-only dev (browser mock mode, no Rust needed)
npm run dev

# Full app dev (Tauri + Rust backend)
npm run tauri dev
```

### Production Build

```bash
npm run tauri build
```

Build outputs:
- `src-tauri/target/release/bundle/msi/ShiftGraph_1.0.0_x64_en-US.msi`
- `src-tauri/target/release/bundle/nsis/ShiftGraph_1.0.0_x64-setup.exe`

## AI Provider Setup

ShiftGraph supports three AI providers for refactoring suggestions:

### Anthropic (Claude)
1. Get an API key from [console.anthropic.com](https://console.anthropic.com/)
2. In Settings, select "Anthropic" and enter your API key
3. Default model: `claude-sonnet-4-5`

### NVIDIA NIM
1. Get an API key from [build.nvidia.com](https://build.nvidia.com/)
2. In Settings, select "NVIDIA NIM" and enter your API key
3. Default endpoint: `https://integrate.api.nvidia.com/v1`

### Ollama (Local)
1. Install [Ollama](https://ollama.ai/) and pull a model: `ollama pull llama3.3`
2. In Settings, select "Ollama" — no API key needed
3. Default endpoint: `http://localhost:11434/v1`

## Workspace Management

1. Click "Open Local Folder" or paste a path
2. ShiftGraph scans the directory using your configured rules
3. View results in Dashboard, File Explorer, or Dependency Graph
4. Select files to get AI-powered refactoring suggestions

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Frontend-only dev server |
| `npm run tauri dev` | Full Tauri dev (frontend + Rust) |
| `npm run tauri build` | Production build |
| `npm run lint` | TypeScript type check |
| `npm run format` | Format code with Prettier |

## Troubleshooting

**Scan is slow on large repositories**
- ShiftGraph uses incremental scanning — second scan is much faster
- Unchanged files are skipped via SHA-256 cache

**AI refactoring not working**
- Check API key in Settings
- Test connection with "Test Connection" button
- Ollama: ensure `ollama serve` is running

**Build fails**
- Ensure Rust toolchain is installed: `rustup update`
- Ensure Node.js 18+ is installed
- Try `cargo clean` in `src-tauri/` and rebuild

## FAQ

**Q: Does ShiftGraph modify my files?**
A: Only when you explicitly apply an AI refactoring suggestion. Scanning is read-only.

**Q: What file types are supported?**
A: `.ts`, `.tsx`, `.js`, `.jsx` files matched by your configured migration rules.

**Q: Is my code sent to AI providers?**
A: Only when you request a refactoring suggestion for a specific file. The file content is sent to the configured provider. Scan data stays local.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run `cargo test --lib` and `npm run lint`
5. Submit a pull request

## License

MIT License

## Acknowledgments

- [Tauri](https://tauri.app/) — Desktop framework
- [React](https://react.dev/) — UI library
- [Tailwind CSS](https://tailwindcss.com/) — Styling
- [Lucide](https://lucide.dev/) — Icons
