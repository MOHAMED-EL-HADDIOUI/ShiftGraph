<div align="center">

<img src="docs/logo.svg" alt="ShiftGraph Logo" width="140" height="140" />

# ShiftGraph

**Legacy-to-modern codebase migration intelligence, on your desktop.**

[![CI](https://img.shields.io/github/actions/workflow/status/MOHAMED-EL-HADDIOUI/ShiftGraph/ci.yml?branch=main&label=CI&logo=githubactions&logoColor=white)](https://github.com/MOHAMED-EL-HADDIOUI/ShiftGraph/actions)
[![Version](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2FMOHAMED-EL-HADDIOUI%2FShiftGraph%2Fmain%2Fpackage.json&query=version&label=version&color=%236366f1&logo=tauri&logoColor=white)](https://github.com/MOHAMED-EL-HADDIOUI/ShiftGraph/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Tauri 2](https://img.shields.io/badge/Tauri-2-blueviolet?logo=tauri&logoColor=white)](https://tauri.app)
[![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![GitHub](https://img.shields.io/badge/GitHub-Repository-181717?logo=github&logoColor=white)](https://github.com/MOHAMED-EL-HADDIOUI/ShiftGraph.git)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Mohamed%20El%20Haddioui-0A66C2?logo=linkedin&logoColor=white)](https://www.linkedin.com/in/mohamed-el-haddioui-ba8ba8170/)

</div>

---

## What is ShiftGraph?

ShiftGraph is a desktop application built with **Tauri 2** and **React 19** that gives engineering teams a single, data-driven view of their legacy-to-modern codebase migration. It scans a project, detects legacy patterns through configurable rules, builds a dependency graph, and powers AI-assisted refactoring suggestions — all on-device when it matters.

### Core features

| | Feature | Description |
|---|---|---|
| ⚡ | **Incremental scanning** | SHA-256 file hashing so rescans skip unchanged files and finish in seconds. |
| 🕐 | **Real-time progress** | Tauri event streaming streams per-file scan progress into the UI. |
| ⏹ | **Cancellation support** | Stop long-running scans at any time, safely. |
| 🕸️ | **Dependency graph** | Interactive force-directed SVG graph with pan, zoom, and filters. |
| ✨ | **AI refactoring** | Anthropic, NVIDIA NIM, and local Ollama integrations for block-level rewrite suggestions. |
| 🧩 | **Configurable rules** | Regex-based migration patterns for legacy detection (class components, `ReactDOM.render`, inline styles, axios, …). |
| 📊 | **Reports** | Export full migration reports as Markdown or JSON. |
| 🌗 | **Dark / light theme** | Persistent theme preference. |
| 🗂 | **Multi-workspace** | Track several project directories at once. |
| 🔒 | **Security-first** | SSRF-guarded AI endpoints, OS-keychain API-key storage, and path-traversal-safe I/O. |

## Architecture

```
src-tauri/           Rust backend (Tauri 2)
  src/lib.rs         Core scanner, IPC commands, unit tests
  src/scan.rs        Incremental scanner, cache, progress events
  src/ai_refactor.rs LLM integration (Anthropic / NVIDIA NIM / Ollama)
  src/main.rs        Windows-subsystem entry point

src/                 React frontend (Vite 7 + TypeScript strict)
  src/contexts/      MigrationContext — single state backbone
  src/hooks/         useWorkspace, useGraph, useAI
  src/components/    Dashboard, FileExplorer, DependencyGraph, Settings, Reports, …
  src/utils/         Tauri detection, graph layout, line diff, formatting
  src/types.ts       Shared TypeScript interfaces
```

- [ARCHITECTURE.md](ARCHITECTURE.md) — detailed architecture documentation
- [docs.html](docs.html) — standalone static documentation page

---

## Getting started

### Prerequisites

| Tool | Version | Purpose |
|---|---|---|
| [Node.js](https://nodejs.org/) | ≥ 18 | Frontend toolchain, Vite |
| [Rust](https://rustup.rs/) | latest stable | Tauri backend |
| [Tauri CLI](https://v2.tauri.app/start/prerequisites/) | via npm | Build/dev orchestration |

### Development

```bash
# Install dependencies
npm install

# Frontend-only dev — browser mock mode, no Rust toolchain required
npm run dev

# Full desktop dev (Tauri + Rust backend)
npm run tauri dev
```

The frontend has full **browser mock mode**: every Tauri command falls back to mock data when `window.__TAURI_INTERNALS__` is absent, so you can develop the UI with `npm run dev` alone.

### Production build

```bash
npm run tauri build
```

Windows artifacts are emitted to `src-tauri/target/release/bundle/`:

- `msi/ShiftGraph_1.0.0_x64_en-US.msi`
- `nsis/ShiftGraph_1.0.0_x64-setup.exe`

---

## Installing AI providers

ShiftGraph pairs with three providers for refactoring suggestions. API keys are stored in the **OS keychain** (via `keyring`) — never in plain text.

### Anthropic (Claude)

1. Create an API key at [console.anthropic.com](https://console.anthropic.com/).
2. In **Settings → AI**, select *Anthropic* and paste the key.
3. Default model: `claude-sonnet-4-5` (test connection before use).

### NVIDIA NIM

1. Create an API key at [build.nvidia.com](https://build.nvidia.com/).
2. In **Settings → AI**, select *NVIDIA NIM* and paste the key.
3. Default endpoint: `https://integrate.api.nvidia.com/v1`.

### Ollama (local)

1. Install [Ollama](https://ollama.ai/) and pull a model: `ollama pull llama3.3`.
2. In **Settings → AI**, select *Ollama* — no key needed.
3. Default endpoint: `http://localhost:11434/v1`.

> **Endpoint guard:** every AI `base_url` is validated on save and again before each request — HTTPS-only except loopback, with private / link-local / cloud-metadata ranges blocked. Keep custom endpoints out of `src-tauri/tauri.conf.json`'s `connect-src` CSP until you trust them.

---

## Using workspaces

1. Open a folder (or paste a path) from the workspace screen.
2. ShiftGraph incrementally scans the tree using your configured migration rules.
3. Inspect results in the **Dashboard**, **File Explorer**, or **Dependency Graph**.
4. Open a file and request an **AI refactoring** suggestion, review the diff, then apply or discard.

---

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Frontend-only dev server (mock mode) |
| `npm run tauri dev` | Full Tauri development (frontend + Rust) |
| `npm run build` | Typecheck (`tsc`) + production frontend build |
| `npm run tauri build` | Production desktop bundle |
| `npm run lint` | TypeScript type checking (`tsc --noEmit`) |
| `npm run lint:eslint` | ESLint on `src/` |
| `npm test` | Vitest unit tests (frontend) |
| `cargo test --lib` | Rust unit tests (from `src-tauri/`) |
| `npm run format` | Format code with Prettier |

---

## Testing & quality gates

- **Frontend:** Vitest (23 tests) + `tsc` strict + ESLint + Prettier.
- **Backend:** 76 Rust unit tests covering comment stripping, import resolution, priority scoring, status classification, cache operations, AI prompt hardening, SSRF validation, and path-traversal security.
- **CI** (`.github/workflows/ci.yml`) runs both stacks plus [`npm audit`](https://docs.npmjs.com/cli/v10/commands/npm-audit) and [`cargo audit`](https://github.com/rustsec/cargo-audit) on every push to `main`. Dependabot automates dependency bumps for both lockfiles.

```bash
# After your changes:
npm run lint && npm run lint:eslint && npm run format:check && npm test
cargo test --lib && cargo clippy --lib && cargo fmt --check
```

---

## FAQ

**Does ShiftGraph modify my files?**
Only when you explicitly **apply** an AI refactoring suggestion. Scanning is strictly read-only.

**Which file types are supported?**
`.ts`, `.tsx`, `.js`, `.jsx` files matched by your configured migration rules.

**Is my code sent to AI providers?**
Only when you request a suggestion for a single file. Scan data and dependency graphs stay local.

**Why does the first scan take longer?**
The first scan hashes every file. Incremental rescans skip unchanged files via the SHA-256 cache.

---

## Contributing

Contributions are welcome. Be kind, keep it focused, and let CI do the talking:

1. Fork the repository.
2. Create a feature branch.
3. Make your changes and add tests.
4. Run the Quality gates above.
5. Open a pull request.

---

## License

[MIT](LICENSE)

Built with [Tauri](https://tauri.app), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), and [Lucide](https://lucide.dev).