# Migration Guide

## Upgrading from Pre-1.0

If you used ShiftGraph before v1.0.0, here's what changed:

### Breaking Changes

- **Scan Command**: `scan_project` replaced by `scan_project_incremental` (async)
- **Event System**: Progress now delivered via Tauri events instead of polling
- **State**: `scanProgress` added to context (new optional state)

### New Features

- **Incremental Scanning**: Rescans are near-instant for unchanged files
- **Cancellation**: Cancel scans mid-flight
- **Real-Time Progress**: Per-file scan progress in the UI

### Migration Steps

1. **Update Dependencies**: Run `npm install` and `cargo update`
2. **Rebuild**: Run `npm run tauri build`
3. **Clear Cache** (optional): Delete `app-data/scan_cache/` directory
4. **Rescan**: Your first scan will rebuild the cache

### Cache Location

Scan cache is stored in:
- **Windows**: `%APPDATA%/com.asus.shiftgraph/scan_cache/`
- **macOS**: `~/Library/Application Support/com.asus.shiftgraph/scan_cache/`
- **Linux**: `~/.local/share/com.asus.shiftgraph/scan_cache/`

## API Changes

### Frontend

```typescript
// Before (pre-1.0)
const result = await invoke<ScanResult>("scan_project", { path, rules });

// After (1.0.0)
const result = await invoke<ScanResult>("scan_project_incremental", { workspace: path, rules });
```

### New Context Values

```typescript
// Added in 1.0.0
scanProgress: { filesScanned: number; totalFiles: number; filesCached: number; filesChanged: number } | null;
cancelScan: () => Promise<void>;
clearScanCache: () => Promise<void>;
```

### New Tauri Commands

```rust
// New in 1.0.0
scan_project_incremental  // Async incremental scan
cancel_scan               // Set cancellation token
is_scan_cancelled        // Check cancellation state
clear_scan_cache         // Delete cache for workspace
get_scan_cache_stats     // Get cache entry count and size
```
