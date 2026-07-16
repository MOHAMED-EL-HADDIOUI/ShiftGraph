# Security Policy

## Reporting Vulnerabilities

If you discover a security vulnerability, please report it responsibly by opening a GitHub issue with the "security" label.

## Security Measures

### Path Traversal Protection

All file I/O operations validate paths using canonicalization:

```rust
let root_canonical = root.canonicalize()?;
let full_canonical = full_path.canonicalize()?;

if !full_canonical.starts_with(&root_canonical) {
    return Err("Access denied: path traversal detected".into());
}
```

### File Size Limits

Files are read with a 1MB maximum buffer to prevent memory exhaustion:

```rust
let mut buffer = vec![0u8; 1024 * 1024];
let bytes_read = file.read(&mut buffer)?;
```

### Input Validation

- File paths are canonicalized before access
- UTF-8 encoding is validated; non-UTF-8 files are skipped
- Regex patterns are compiled with error handling
- API keys are validated before use

### Secure Storage

- API keys stored in Tauri app-data directory (platform-specific)
- Scan cache contains only file metadata (hashes, sizes), never file contents
- No secrets appear in logs or error messages

### Network Security

- AI API requests use HTTPS with TLS
- API keys transmitted via headers, not URLs
- Timeouts prevent hanging connections (35 seconds)

## Platform Security

### Windows
- Application runs without elevated privileges
- Installer uses standard Windows security模型

### macOS
- Application sandbox compatible
- Uses standard application directories

### Linux
- Follows XDG Base Directory specification
- No root access required

## Dependency Security

- Dependencies are pinned in `Cargo.lock` and `package.lock`
- Regular updates via `cargo update` and `npm update`
- No known vulnerabilities in current dependencies
