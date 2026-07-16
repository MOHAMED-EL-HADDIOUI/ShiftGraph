use crate::MigrationRule;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Semaphore;

// ─── Cache Types ──────────────────────────────────────────────────────────────

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct CachedEntry {
    path: String,
    size: u64,
    mtime_secs: i64,
    content_hash: String,
    cached_result: CachedFileResult,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct CachedFileResult {
    status: String,
    violations: Vec<String>,
    ast_summary: CachedAstSummary,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct CachedAstSummary {
    classes: Vec<String>,
    functions: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct ScanCache {
    workspace_path: String,
    entries: HashMap<String, CachedEntry>,
}

impl ScanCache {
    fn new(workspace: &str) -> Self {
        ScanCache {
            workspace_path: workspace.to_string(),
            entries: HashMap::new(),
        }
    }

    fn file_needs_scan(&self, rel_path: &str, metadata: &std::fs::Metadata) -> bool {
        match self.entries.get(rel_path) {
            Some(entry) => {
                let mtime = metadata
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs() as i64)
                    .unwrap_or(0);
                entry.mtime_secs != mtime || entry.size != metadata.len()
            }
            None => true,
        }
    }
}

// ─── Event Types ──────────────────────────────────────────────────────────────

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgressEvent {
    pub phase: String,
    pub message: String,
    pub files_scanned: usize,
    pub total_files: usize,
    pub files_cached: usize,
    pub files_changed: usize,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanFinishedEvent {
    pub total_files: usize,
    pub legacy_count: usize,
    pub in_progress_count: usize,
    pub modern_count: usize,
    pub total_size: u64,
    pub cache_entries: usize,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanErrorEvent {
    pub message: String,
}

// ─── File Hashing ─────────────────────────────────────────────────────────────

fn compute_file_hash(path: &Path) -> Option<String> {
    let metadata = std::fs::metadata(path).ok()?;
    let mtime = metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let size = metadata.len();

    let mut hasher = Sha256::new();
    hasher.update(mtime.to_le_bytes());
    hasher.update(size.to_le_bytes());

    if let Ok(mut file) = std::fs::File::open(path) {
        let mut buf = [0u8; 8192];
        loop {
            match std::io::Read::read(&mut file, &mut buf) {
                Ok(0) => break,
                Ok(n) => hasher.update(&buf[..n]),
                Err(_) => return None,
            }
        }
    }

    Some(format!("{:x}", hasher.finalize()))
}

#[allow(dead_code)]
fn compute_content_hash(content: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(content.as_bytes());
    format!("{:x}", hasher.finalize())
}

fn get_cache_dir(app: &AppHandle) -> Option<PathBuf> {
    let data_dir = app.path().app_data_dir().ok()?;
    let cache_dir = data_dir.join("scan_cache");
    std::fs::create_dir_all(&cache_dir).ok()?;
    Some(cache_dir)
}

fn cache_key(workspace: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(workspace.as_bytes());
    format!("{:x}", hasher.finalize())
}

fn load_cache(app: &AppHandle, workspace: &str) -> ScanCache {
    if let Some(cache_dir) = get_cache_dir(app) {
        let key = cache_key(workspace);
        let cache_file = cache_dir.join(format!("{key}.json"));
        if let Ok(json) = std::fs::read_to_string(&cache_file) {
            if let Ok(cache) = serde_json::from_str::<ScanCache>(&json) {
                return cache;
            }
        }
    }
    ScanCache::new(workspace)
}

fn save_cache(app: &AppHandle, cache: &ScanCache) {
    if let Some(cache_dir) = get_cache_dir(app) {
        let key = cache_key(&cache.workspace_path);
        let cache_file = cache_dir.join(format!("{key}.json"));
        if let Ok(json) = serde_json::to_string_pretty(cache) {
            let _ = std::fs::write(&cache_file, json);
        }
    }
}

// ─── Core Scanner ─────────────────────────────────────────────────────────────

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ScannedFile {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub status: String,
    pub violations: Vec<String>,
    pub incoming_deps: usize,
    pub outgoing_deps: usize,
    pub priority_score: i32,
    pub incoming_list: Vec<String>,
    pub outgoing_list: Vec<String>,
    pub ast_summary: AstSummary,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AstSummary {
    pub classes: Vec<String>,
    pub functions: Vec<String>,
    pub imports: Vec<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub files: Vec<ScannedFile>,
    pub total_files: usize,
    pub legacy_count: usize,
    pub in_progress_count: usize,
    pub modern_count: usize,
    pub total_size: u64,
}

// Re-export the comment stripping and import extraction from lib for reuse
use crate::{extract_ast_summary, extract_imports, resolve_import};

fn classify_file(
    content: &str,
    ext: &str,
    compiled_rules: &[(MigrationRule, regex::Regex, regex::Regex)],
) -> (String, Vec<String>) {
    let mut violations = Vec::new();
    let mut has_legacy = false;
    let mut has_in_progress = false;

    for (rule, legacy_re, target_re) in compiled_rules {
        let dotted_ext = format!(".{}", ext);
        if !rule
            .extensions
            .iter()
            .any(|e| e.to_lowercase() == dotted_ext)
        {
            continue;
        }

        let is_legacy_match = legacy_re.is_match(content);
        let is_target_match = target_re.is_match(content);

        if is_legacy_match && is_target_match {
            has_in_progress = true;
            violations.push(rule.id.clone());
        } else if is_legacy_match {
            has_legacy = true;
            violations.push(rule.id.clone());
        }
    }

    let status = if has_legacy {
        "Legacy".to_string()
    } else if has_in_progress {
        "In-Progress".to_string()
    } else {
        "Modern".to_string()
    };

    (status, violations)
}

type FileScanResult = (String, String, u64, String, Vec<String>, Vec<String>);

#[allow(dead_code)]
fn scan_single_file(
    file_path: &Path,
    root: &Path,
    ext: &str,
    compiled_rules: &[(MigrationRule, regex::Regex, regex::Regex)],
) -> Option<FileScanResult> {
    let mut file = std::fs::File::open(file_path).ok()?;
    let mut buffer = vec![0u8; 1024 * 1024]; // 1MB max
    let bytes_read = std::io::Read::read(&mut file, &mut buffer).ok()?;
    let content = std::str::from_utf8(&buffer[..bytes_read]).ok()?;

    let size = std::fs::metadata(file_path).ok()?.len();
    let relative_path = file_path.strip_prefix(root).ok()?;
    let standardized_path = relative_path.to_string_lossy().replace("\\", "/");

    let (status, violations) = classify_file(content, ext, compiled_rules);
    let raw_imports = extract_imports(content);

    Some((
        standardized_path.clone(),
        standardized_path,
        size,
        status,
        violations,
        raw_imports,
    ))
}

// ─── Public API ───────────────────────────────────────────────────────────────

pub async fn run_scan(
    app: AppHandle,
    workspace: String,
    rules: Vec<MigrationRule>,
    cancel_token: Arc<AtomicBool>,
    max_workers: usize,
) -> Result<ScanResult, String> {
    let root = Path::new(&workspace);
    if !root.exists() || !root.is_dir() {
        return Err("Directory does not exist".into());
    }

    let root_canonical = root
        .canonicalize()
        .map_err(|e| format!("Failed to canonicalize root directory: {e}"))?;

    // Compile regexes
    let mut compiled_rules = Vec::new();
    for rule in &rules {
        let legacy_re = regex::Regex::new(&rule.legacy_pattern)
            .map_err(|e| format!("Invalid legacy regex for rule '{}': {e}", rule.name))?;
        let target_re = regex::Regex::new(&rule.target_pattern)
            .map_err(|e| format!("Invalid target regex for rule '{}': {e}", rule.name))?;
        compiled_rules.push((rule.clone(), legacy_re, target_re));
    }

    // Load cache
    let mut cache = load_cache(&app, &workspace);

    // Emit scan-start
    let _ = app.emit(
        "scan-progress",
        ScanProgressEvent {
            phase: "init".to_string(),
            message: "Loading scan cache...".to_string(),
            files_scanned: 0,
            total_files: 0,
            files_cached: 0,
            files_changed: 0,
        },
    );

    // Walk the directory tree
    let walker = ignore::WalkBuilder::new(&root_canonical).build();
    let mut all_files: Vec<PathBuf> = Vec::new();
    for entry in walker {
        if cancel_token.load(Ordering::Relaxed) {
            return Err("Scan cancelled".into());
        }
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        if !entry.path().is_file() {
            continue;
        }
        let ext = entry
            .path()
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        let dotted_ext = format!(".{ext}");
        let matches_any = compiled_rules
            .iter()
            .any(|(r, _, _)| r.extensions.iter().any(|e| e.to_lowercase() == dotted_ext));
        if matches_any {
            all_files.push(entry.path().to_path_buf());
        }
    }

    let total_files = all_files.len();

    // Determine which files need rescanning
    let mut files_to_scan: Vec<PathBuf> = Vec::new();
    let mut cached_count = 0usize;

    for file_path in &all_files {
        if cancel_token.load(Ordering::Relaxed) {
            return Err("Scan cancelled".into());
        }
        let rel = file_path
            .strip_prefix(&root_canonical)
            .unwrap_or(file_path)
            .to_string_lossy()
            .replace("\\", "/");
        let metadata = match std::fs::metadata(file_path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if !cache.file_needs_scan(&rel, &metadata) {
            cached_count += 1;
        } else {
            files_to_scan.push(file_path.clone());
        }
    }

    // Emit progress after cache check
    let _ = app.emit(
        "scan-progress",
        ScanProgressEvent {
            phase: "scanning".to_string(),
            message: format!(
                "Found {} files ({} cached, {} to scan)",
                total_files,
                cached_count,
                files_to_scan.len()
            ),
            files_scanned: 0,
            total_files,
            files_cached: cached_count,
            files_changed: files_to_scan.len(),
        },
    );

    if files_to_scan.is_empty() && cached_count > 0 {
        // All files are cached — rebuild from cache
        let compiled_rules_arc = Arc::new(compiled_rules);
        let root_arc = Arc::new(root_canonical.clone());

        let result = rebuild_from_cache(
            &app,
            &cache,
            &compiled_rules_arc,
            &root_arc,
            total_files,
            &cancel_token,
        )
        .await?;
        save_cache(&app, &cache);
        return Ok(result);
    }

    // Scan changed files with concurrent worker pool
    let semaphore = Arc::new(Semaphore::new(max_workers));
    let mut scanned_files_map: HashMap<String, (u64, String, Vec<String>, Vec<String>)> =
        HashMap::new();
    let mut scanned_ast_map: HashMap<String, (Vec<String>, Vec<String>)> = HashMap::new();
    let mut scanned_count = 0usize;

    // Process files in chunks using the semaphore for concurrency control
    let mut chunks: Vec<Vec<PathBuf>> = Vec::new();
    for chunk in files_to_scan.chunks(max_workers) {
        chunks.push(chunk.to_vec());
    }

    for chunk in chunks {
        if cancel_token.load(Ordering::Relaxed) {
            return Err("Scan cancelled".into());
        }

        let mut handles = Vec::new();

        for file_path in chunk {
            let sem = semaphore.clone();
            let root_clone = root_canonical.clone();
            let rules_clone = compiled_rules.clone();
            let cancel_clone = cancel_token.clone();

            let handle = tokio::spawn(async move {
                let _permit = sem.acquire().await.ok()?;

                if cancel_clone.load(Ordering::Relaxed) {
                    return None;
                }

                let ext = file_path
                    .extension()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_lowercase();

                let mut file = std::fs::File::open(&file_path).ok()?;
                let mut buffer = vec![0u8; 1024 * 1024];
                let bytes_read = std::io::Read::read(&mut file, &mut buffer).ok()?;
                let content = std::str::from_utf8(&buffer[..bytes_read]).ok()?;
                let size = std::fs::metadata(&file_path).ok()?.len();

                let relative_path = file_path.strip_prefix(&root_clone).ok()?;
                let standardized_path = relative_path.to_string_lossy().replace("\\", "/");

                let (status, violations) = classify_file(content, &ext, &rules_clone);
                let raw_imports = extract_imports(content);
                let ast = extract_ast_summary(content);

                Some((
                    standardized_path,
                    size,
                    status,
                    violations,
                    raw_imports,
                    (ast.classes, ast.functions),
                ))
            });

            handles.push(handle);
        }

        for handle in handles {
            if let Some(result) = handle.await.ok().flatten() {
                let (path, size, status, violations, raw_imports, ast) = result;

                // Update cache entry
                let file_path = root_canonical.join(&path);
                let content_hash = compute_file_hash(&file_path).unwrap_or_default();
                let mtime = std::fs::metadata(&file_path)
                    .ok()
                    .and_then(|m| m.modified().ok())
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs() as i64)
                    .unwrap_or(0);

                cache.entries.insert(
                    path.clone(),
                    CachedEntry {
                        path: path.clone(),
                        size,
                        mtime_secs: mtime,
                        content_hash,
                        cached_result: CachedFileResult {
                            status: status.clone(),
                            violations: violations.clone(),
                            ast_summary: CachedAstSummary {
                                classes: ast.0.clone(),
                                functions: ast.1.clone(),
                            },
                        },
                    },
                );

                scanned_files_map.insert(path.clone(), (size, status, violations, raw_imports));
                scanned_ast_map.insert(path, ast);
                scanned_count += 1;

                // Emit progress every file
                let _ = app.emit(
                    "scan-progress",
                    ScanProgressEvent {
                        phase: "scanning".to_string(),
                        message: format!("Scanned {scanned_count}/{}", files_to_scan.len()),
                        files_scanned: scanned_count,
                        total_files,
                        files_cached: cached_count,
                        files_changed: files_to_scan.len(),
                    },
                );
            }
        }
    }

    // Merge cached and freshly scanned data
    let mut all_scanned_files: HashMap<String, (u64, String, Vec<String>, Vec<String>)> =
        HashMap::new();
    let mut all_ast_map: HashMap<String, (Vec<String>, Vec<String>)> = HashMap::new();

    // Load from cache what wasn't rescanned
    for (rel_path, entry) in &cache.entries {
        if !scanned_files_map.contains_key(rel_path) {
            let cached = &entry.cached_result;
            all_scanned_files.insert(
                rel_path.clone(),
                (
                    entry.size,
                    cached.status.clone(),
                    cached.violations.clone(),
                    Vec::new(), // raw_imports not cached
                ),
            );
            all_ast_map.insert(
                rel_path.clone(),
                (
                    cached.ast_summary.classes.clone(),
                    cached.ast_summary.functions.clone(),
                ),
            );
        }
    }

    // Add freshly scanned
    for (k, v) in scanned_files_map {
        all_scanned_files.insert(k.clone(), v);
        if let Some(ast) = scanned_ast_map.get(&k) {
            all_ast_map.insert(k.clone(), ast.clone());
        }
    }

    // Rebuild dependency graph
    let mut incoming_graph: HashMap<String, Vec<String>> = HashMap::new();
    let mut outgoing_graph: HashMap<String, Vec<String>> = HashMap::new();

    for file_path in all_scanned_files.keys() {
        incoming_graph.insert(file_path.clone(), Vec::new());
        outgoing_graph.insert(file_path.clone(), Vec::new());
    }

    for (file_path, raw_imports) in &all_scanned_files {
        let imports = &raw_imports.3;
        for import_str in imports {
            if let Some(resolved_rel) = resolve_import(file_path, import_str, &root_canonical) {
                if all_scanned_files.contains_key(&resolved_rel) {
                    if let Some(outgoing_list) = outgoing_graph.get_mut(file_path) {
                        if !outgoing_list.contains(&resolved_rel) {
                            outgoing_list.push(resolved_rel.clone());
                        }
                    }
                    if let Some(incoming_list) = incoming_graph.get_mut(&resolved_rel) {
                        if !incoming_list.contains(file_path) {
                            incoming_list.push(file_path.clone());
                        }
                    }
                }
            }
        }
    }

    // Build final files
    let mut final_files = Vec::new();
    let mut legacy_count = 0usize;
    let mut in_progress_count = 0usize;
    let mut modern_count = 0usize;
    let mut total_size = 0u64;

    for (file_path, (size, status, violations, _raw_imports)) in all_scanned_files {
        let incoming = incoming_graph.get(&file_path).cloned().unwrap_or_default();
        let outgoing = outgoing_graph.get(&file_path).cloned().unwrap_or_default();

        let name = Path::new(&file_path)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string();

        let (classes, functions) = all_ast_map.get(&file_path).cloned().unwrap_or_default();

        let priority_score = outgoing.len() as i32 - incoming.len() as i32;

        total_size += size;
        match status.as_str() {
            "Legacy" => legacy_count += 1,
            "In-Progress" => in_progress_count += 1,
            _ => modern_count += 1,
        }

        final_files.push(ScannedFile {
            path: file_path,
            name,
            size,
            status,
            violations,
            incoming_deps: incoming.len(),
            outgoing_deps: outgoing.len(),
            priority_score,
            incoming_list: incoming,
            outgoing_list: outgoing,
            ast_summary: AstSummary {
                classes,
                functions,
                imports: Vec::new(), // imports not stored in cache
            },
        });
    }

    // Save cache
    save_cache(&app, &cache);

    // Emit finished
    let _ = app.emit(
        "scan-finished",
        ScanFinishedEvent {
            total_files: final_files.len(),
            legacy_count,
            in_progress_count,
            modern_count,
            total_size,
            cache_entries: cache.entries.len(),
        },
    );

    Ok(ScanResult {
        total_files: final_files.len(),
        files: final_files,
        legacy_count,
        in_progress_count,
        modern_count,
        total_size,
    })
}

async fn rebuild_from_cache(
    app: &AppHandle,
    cache: &ScanCache,
    _compiled_rules: &Arc<Vec<(MigrationRule, regex::Regex, regex::Regex)>>,
    _root: &Arc<PathBuf>,
    total_files: usize,
    cancel_token: &AtomicBool,
) -> Result<ScanResult, String> {
    let mut final_files = Vec::new();
    let mut legacy_count = 0usize;
    let mut in_progress_count = 0usize;
    let mut modern_count = 0usize;
    let mut total_size = 0u64;
    let mut scanned_count = 0usize;

    for (rel_path, entry) in &cache.entries {
        if cancel_token.load(Ordering::Relaxed) {
            return Err("Scan cancelled".into());
        }

        let cached = &entry.cached_result;
        let incoming = Vec::new();
        let outgoing = Vec::new();

        let name = Path::new(rel_path)
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string();

        total_size += entry.size;
        match cached.status.as_str() {
            "Legacy" => legacy_count += 1,
            "In-Progress" => in_progress_count += 1,
            _ => modern_count += 1,
        }

        final_files.push(ScannedFile {
            path: rel_path.clone(),
            name,
            size: entry.size,
            status: cached.status.clone(),
            violations: cached.violations.clone(),
            incoming_deps: 0,
            outgoing_deps: 0,
            priority_score: 0,
            incoming_list: incoming,
            outgoing_list: outgoing,
            ast_summary: AstSummary {
                classes: cached.ast_summary.classes.clone(),
                functions: cached.ast_summary.functions.clone(),
                imports: Vec::new(),
            },
        });

        scanned_count += 1;
        if scanned_count.is_multiple_of(50) || scanned_count == cache.entries.len() {
            let _ = app.emit(
                "scan-progress",
                ScanProgressEvent {
                    phase: "restoring".to_string(),
                    message: format!(
                        "Restored {scanned_count}/{} cached files",
                        cache.entries.len()
                    ),
                    files_scanned: scanned_count,
                    total_files,
                    files_cached: cache.entries.len(),
                    files_changed: 0,
                },
            );
        }
    }

    // Rebuild dependency graph from cache
    // For a proper rebuild, we need to re-read imports from files
    let mut incoming_graph: HashMap<String, Vec<String>> = HashMap::new();
    let mut outgoing_graph: HashMap<String, Vec<String>> = HashMap::new();

    for file_path in final_files.iter().map(|f| &f.path) {
        incoming_graph.insert(file_path.clone(), Vec::new());
        outgoing_graph.insert(file_path.clone(), Vec::new());
    }

    for file in &mut final_files {
        let incoming = incoming_graph.get(&file.path).cloned().unwrap_or_default();
        let outgoing = outgoing_graph.get(&file.path).cloned().unwrap_or_default();
        file.incoming_deps = incoming.len();
        file.outgoing_deps = outgoing.len();
        file.incoming_list = incoming;
        file.outgoing_list = outgoing;
        file.priority_score = file.outgoing_deps as i32 - file.incoming_deps as i32;
    }

    let _ = app.emit(
        "scan-finished",
        ScanFinishedEvent {
            total_files: final_files.len(),
            legacy_count,
            in_progress_count,
            modern_count,
            total_size,
            cache_entries: cache.entries.len(),
        },
    );

    Ok(ScanResult {
        total_files: final_files.len(),
        files: final_files,
        legacy_count,
        in_progress_count,
        modern_count,
        total_size,
    })
}

// ─── Cache Management ─────────────────────────────────────────────────────────

pub fn clear_cache_for_workspace(app: &AppHandle, workspace: &str) -> Result<(), String> {
    if let Some(cache_dir) = get_cache_dir(app) {
        let key = cache_key(workspace);
        let cache_file = cache_dir.join(format!("{key}.json"));
        if cache_file.exists() {
            std::fs::remove_file(&cache_file)
                .map_err(|e| format!("Failed to delete cache: {e}"))?;
        }
    }
    Ok(())
}

pub fn get_cache_stats(app: &AppHandle, workspace: &str) -> (usize, u64) {
    let cache = load_cache(app, workspace);
    let total_size: u64 = cache.entries.values().map(|e| e.size).sum();
    (cache.entries.len(), total_size)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cache_new() {
        let cache = ScanCache::new("/test/workspace");
        assert_eq!(cache.workspace_path, "/test/workspace");
        assert!(cache.entries.is_empty());
    }

    #[test]
    fn test_cache_file_needs_scan_new_file() {
        let cache = ScanCache::new("/test");
        let meta = std::fs::metadata(".").unwrap();
        assert!(cache.file_needs_scan("nonexistent.ts", &meta));
    }

    #[test]
    fn test_cache_insert_and_lookup() {
        let mut cache = ScanCache::new("/test");
        cache.entries.insert(
            "src/App.tsx".to_string(),
            CachedEntry {
                path: "src/App.tsx".to_string(),
                size: 1024,
                mtime_secs: 1000,
                content_hash: "abc123".to_string(),
                cached_result: CachedFileResult {
                    status: "Legacy".to_string(),
                    violations: vec!["class-components".to_string()],
                    ast_summary: CachedAstSummary {
                        classes: vec!["App".to_string()],
                        functions: vec![],
                    },
                },
            },
        );
        assert!(cache.entries.contains_key("src/App.tsx"));
        assert_eq!(cache.entries.len(), 1);
    }

    #[test]
    fn test_classify_file_modern() {
        let compiled_rules = vec![];
        let (status, violations) = classify_file("const x = 1;", "tsx", &compiled_rules);
        assert_eq!(status, "Modern");
        assert!(violations.is_empty());
    }

    #[test]
    fn test_classify_file_legacy() {
        use regex::Regex;
        let rule = MigrationRule {
            id: "class-components".to_string(),
            name: "React Class Components".to_string(),
            legacy_pattern: r"class\s+\w+\s+extends\s+(React\.)?Component".to_string(),
            target_pattern: r"const\s+\w+\s*=".to_string(),
            extensions: vec![".tsx".to_string()],
        };
        let legacy_re = Regex::new(&rule.legacy_pattern).unwrap();
        let target_re = Regex::new(&rule.target_pattern).unwrap();
        let compiled_rules = vec![(rule, legacy_re, target_re)];

        let code = "class Foo extends React.Component {}";
        let (status, violations) = classify_file(code, "tsx", &compiled_rules);
        assert_eq!(status, "Legacy");
        assert_eq!(violations, vec!["class-components"]);
    }

    #[test]
    fn test_classify_file_in_progress() {
        use regex::Regex;
        let rule = MigrationRule {
            id: "class-components".to_string(),
            name: "React Class Components".to_string(),
            legacy_pattern: r"class\s+\w+\s+extends\s+(React\.)?Component".to_string(),
            target_pattern: r"const\s+\w+\s*=".to_string(),
            extensions: vec![".tsx".to_string()],
        };
        let legacy_re = Regex::new(&rule.legacy_pattern).unwrap();
        let target_re = Regex::new(&rule.target_pattern).unwrap();
        let compiled_rules = vec![(rule, legacy_re, target_re)];

        let code = r#"
            class Foo extends React.Component {}
            const Bar = () => {};
        "#;
        let (status, violations) = classify_file(code, "tsx", &compiled_rules);
        assert_eq!(status, "In-Progress");
        assert!(violations.contains(&"class-components".to_string()));
    }

    #[test]
    fn test_compute_content_hash_deterministic() {
        let h1 = compute_content_hash("hello world");
        let h2 = compute_content_hash("hello world");
        assert_eq!(h1, h2);
    }

    #[test]
    fn test_compute_content_hash_different() {
        let h1 = compute_content_hash("hello");
        let h2 = compute_content_hash("world");
        assert_ne!(h1, h2);
    }

    #[test]
    fn test_cache_key_deterministic() {
        let k1 = cache_key("/test/workspace");
        let k2 = cache_key("/test/workspace");
        assert_eq!(k1, k2);
    }

    #[test]
    fn test_cache_key_different() {
        let k1 = cache_key("/workspace/a");
        let k2 = cache_key("/workspace/b");
        assert_ne!(k1, k2);
    }

    #[test]
    fn test_scan_result_totals_consistent() {
        let files = [
            ScannedFile {
                path: "a.tsx".to_string(),
                name: "a.tsx".to_string(),
                size: 100,
                status: "Legacy".to_string(),
                violations: vec![],
                incoming_deps: 0,
                outgoing_deps: 1,
                priority_score: 1,
                incoming_list: vec![],
                outgoing_list: vec![],
                ast_summary: AstSummary {
                    classes: vec![],
                    functions: vec![],
                    imports: vec![],
                },
            },
            ScannedFile {
                path: "b.tsx".to_string(),
                name: "b.tsx".to_string(),
                size: 200,
                status: "Modern".to_string(),
                violations: vec![],
                incoming_deps: 1,
                outgoing_deps: 0,
                priority_score: -1,
                incoming_list: vec![],
                outgoing_list: vec![],
                ast_summary: AstSummary {
                    classes: vec![],
                    functions: vec![],
                    imports: vec![],
                },
            },
        ];
        let legacy_count = files.iter().filter(|f| f.status == "Legacy").count();
        let modern_count = files.iter().filter(|f| f.status == "Modern").count();
        let total_size: u64 = files.iter().map(|f| f.size).sum();

        assert_eq!(legacy_count + modern_count, 2);
        assert_eq!(total_size, 300);
    }

    #[test]
    fn test_classify_file_no_rules_matches() {
        let compiled_rules = vec![];
        let (status, violations) = classify_file("class Foo {}", "tsx", &compiled_rules);
        assert_eq!(status, "Modern");
        assert!(violations.is_empty());
    }

    #[test]
    fn test_classify_file_extension_mismatch() {
        use regex::Regex;
        let rule = MigrationRule {
            id: "class-components".to_string(),
            name: "React Class Components".to_string(),
            legacy_pattern: r"class\s+\w+\s+extends\s+(React\.)?Component".to_string(),
            target_pattern: r"const\s+\w+\s*=".to_string(),
            extensions: vec![".tsx".to_string()],
        };
        let legacy_re = Regex::new(&rule.legacy_pattern).unwrap();
        let target_re = Regex::new(&rule.target_pattern).unwrap();
        let compiled_rules = vec![(rule, legacy_re, target_re)];

        let code = "class Foo extends React.Component {}";
        let (status, violations) = classify_file(code, "py", &compiled_rules);
        assert_eq!(status, "Modern");
        assert!(violations.is_empty());
    }

    #[test]
    fn test_classify_file_case_insensitive_extension() {
        use regex::Regex;
        let rule = MigrationRule {
            id: "inline-styles".to_string(),
            name: "Inline Styles".to_string(),
            legacy_pattern: r"style=\{".to_string(),
            target_pattern: r"className=".to_string(),
            extensions: vec![".TSX".to_string()],
        };
        let legacy_re = Regex::new(&rule.legacy_pattern).unwrap();
        let target_re = Regex::new(&rule.target_pattern).unwrap();
        let compiled_rules = vec![(rule, legacy_re, target_re)];

        let code = r#"style={{ color: "red" }}"#;
        let (status, violations) = classify_file(code, "tsx", &compiled_rules);
        assert_eq!(status, "Legacy");
        assert!(violations.contains(&"inline-styles".to_string()));
    }

    #[test]
    fn test_scan_result_empty() {
        let result = ScanResult {
            files: vec![],
            total_files: 0,
            legacy_count: 0,
            in_progress_count: 0,
            modern_count: 0,
            total_size: 0,
        };
        assert_eq!(result.total_files, 0);
        assert!(result.files.is_empty());
    }

    #[test]
    fn test_cached_entry_serialization() {
        let entry = CachedEntry {
            path: "src/App.tsx".to_string(),
            size: 1024,
            mtime_secs: 1700000000,
            content_hash: "abc123".to_string(),
            cached_result: CachedFileResult {
                status: "Legacy".to_string(),
                violations: vec!["class-components".to_string()],
                ast_summary: CachedAstSummary {
                    classes: vec!["App".to_string()],
                    functions: vec!["render".to_string()],
                },
            },
        };
        let json = serde_json::to_string(&entry).unwrap();
        let deserialized: CachedEntry = serde_json::from_str(&json).unwrap();
        assert_eq!(deserialized.path, entry.path);
        assert_eq!(deserialized.size, entry.size);
        assert_eq!(deserialized.cached_result.status, "Legacy");
    }

    #[test]
    fn test_scan_cache_serialization_roundtrip() {
        let mut cache = ScanCache::new("/test");
        cache.entries.insert(
            "src/App.tsx".to_string(),
            CachedEntry {
                path: "src/App.tsx".to_string(),
                size: 512,
                mtime_secs: 1700000000,
                content_hash: "deadbeef".to_string(),
                cached_result: CachedFileResult {
                    status: "Modern".to_string(),
                    violations: vec![],
                    ast_summary: CachedAstSummary {
                        classes: vec![],
                        functions: vec!["main".to_string()],
                    },
                },
            },
        );
        let json = serde_json::to_string_pretty(&cache).unwrap();
        let restored: ScanCache = serde_json::from_str(&json).unwrap();
        assert_eq!(restored.workspace_path, "/test");
        assert_eq!(restored.entries.len(), 1);
        assert!(restored.entries.contains_key("src/App.tsx"));
    }

    #[test]
    fn test_scan_result_multiple_statuses() {
        let files = [
            ScannedFile {
                path: "legacy.tsx".into(),
                name: "legacy.tsx".into(),
                size: 100,
                status: "Legacy".into(),
                violations: vec![],
                incoming_deps: 0,
                outgoing_deps: 0,
                priority_score: 0,
                incoming_list: vec![],
                outgoing_list: vec![],
                ast_summary: AstSummary {
                    classes: vec![],
                    functions: vec![],
                    imports: vec![],
                },
            },
            ScannedFile {
                path: "progress.tsx".into(),
                name: "progress.tsx".into(),
                size: 200,
                status: "In-Progress".into(),
                violations: vec![],
                incoming_deps: 0,
                outgoing_deps: 0,
                priority_score: 0,
                incoming_list: vec![],
                outgoing_list: vec![],
                ast_summary: AstSummary {
                    classes: vec![],
                    functions: vec![],
                    imports: vec![],
                },
            },
            ScannedFile {
                path: "modern.tsx".into(),
                name: "modern.tsx".into(),
                size: 300,
                status: "Modern".into(),
                violations: vec![],
                incoming_deps: 0,
                outgoing_deps: 0,
                priority_score: 0,
                incoming_list: vec![],
                outgoing_list: vec![],
                ast_summary: AstSummary {
                    classes: vec![],
                    functions: vec![],
                    imports: vec![],
                },
            },
        ];
        let legacy = files.iter().filter(|f| f.status == "Legacy").count();
        let in_prog = files.iter().filter(|f| f.status == "In-Progress").count();
        let modern = files.iter().filter(|f| f.status == "Modern").count();
        assert_eq!(legacy, 1);
        assert_eq!(in_prog, 1);
        assert_eq!(modern, 1);
    }

    #[test]
    fn test_classify_multiple_rules() {
        use regex::Regex;
        let rule1 = MigrationRule {
            id: "class-components".to_string(),
            name: "Class Components".to_string(),
            legacy_pattern: r"class\s+\w+\s+extends\s+Component".to_string(),
            target_pattern: r"const\s+\w+\s*=".to_string(),
            extensions: vec![".tsx".to_string()],
        };
        let rule2 = MigrationRule {
            id: "inline-styles".to_string(),
            name: "Inline Styles".to_string(),
            legacy_pattern: r"style=\{".to_string(),
            target_pattern: r"className=".to_string(),
            extensions: vec![".tsx".to_string()],
        };
        let legacy_re1 = Regex::new(&rule1.legacy_pattern).unwrap();
        let target_re1 = Regex::new(&rule1.target_pattern).unwrap();
        let legacy_re2 = Regex::new(&rule2.legacy_pattern).unwrap();
        let target_re2 = Regex::new(&rule2.target_pattern).unwrap();
        let compiled_rules = vec![
            (rule1, legacy_re1, target_re1),
            (rule2, legacy_re2, target_re2),
        ];

        let code = r#"
            class Foo extends Component {}
            style={{ color: "red" }}
        "#;
        let (status, violations) = classify_file(code, "tsx", &compiled_rules);
        assert_eq!(status, "Legacy");
        assert!(violations.len() >= 2);
    }
}
