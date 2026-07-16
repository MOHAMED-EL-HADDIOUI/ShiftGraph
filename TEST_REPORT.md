# Test Report

## Summary

- **Rust Tests**: 70 passed, 0 failed
- **TypeScript**: 0 errors
- **Clippy**: 0 warnings
- **Build**: Successful (MSI + NSIS)

## Rust Test Coverage

### lib.rs (41 tests)

| Category | Tests | Coverage |
|----------|-------|----------|
| Comment Stripping | 5 | Block comments, line comments, nested, multiline, empty |
| Import Extraction | 4 | ES6 imports, require, dynamic, relative-only |
| AST Summary | 4 | Classes, functions, deduplication, comment ignoring |
| Import Resolution | 3 | Direct file, index file, not found |
| Priority Scoring | 5 | Formula, leaf, hub, zero deps, edge cases |
| Status Classification | 4 | Legacy, in-progress, modern, priority |
| Path Standardization | 1 | Windows backslash conversion |
| Extension Matching | 2 | Case insensitive, no match |
| Regex Compilation | 2 | Valid patterns, invalid regex error |
| Scan Structure | 2 | File structure, empty directory |
| Dependency Graph | 2 | Single file, circular dependencies |
| File Filtering | 2 | node_modules, .git exclusion |
| Violation Detection | 2 | Class component, modern function |
| Path Security | 3 | Apply success, traversal block, double-dots |

### scan.rs (29 tests)

| Category | Tests | Coverage |
|----------|-------|----------|
| Cache Operations | 4 | New cache, file needs scan, insert/lookup |
| Cache Keys | 2 | Deterministic, different workspaces |
| File Classification | 6 | Modern, legacy, in-progress, no rules, extension mismatch, case insensitive |
| Hash Computation | 2 | Deterministic, different inputs |
| Serialization | 3 | Cached entry, scan cache roundtrip |
| Scan Results | 4 | Empty, multiple statuses, totals consistent, multiple rules |

### ai_refactor.rs (tests)

| Category | Tests | Coverage |
|----------|-------|----------|
| Config | 3 | Default, Ollama provider, model defaults |
| Prompt Building | 2 | Empty AST, all parts present |
| JSON Parsing | 3 | No fences, markdown fences, plain fences |

## Security Tests

- Path traversal detection: `../../../etc/passwd` blocked
- Double-dot traversal: `src/../../secret.txt` blocked
- Canonical path validation: `starts_with()` check verified

## Build Verification

| Command | Status |
|---------|--------|
| `cargo fmt --check` | ✅ Clean |
| `cargo clippy --all-targets` | ✅ 0 warnings |
| `cargo test --lib` | ✅ 70 passed |
| `npm run lint` | ✅ 0 errors |
| `npm run build` | ✅ Built |
| `npx tauri build` | ✅ MSI + NSIS produced |
