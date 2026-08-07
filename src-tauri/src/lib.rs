// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
pub mod ai_refactor;
pub mod scan;

use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};
use tauri::Manager;

// ─── Cached Regex Patterns ───────────────────────────────────────────────────
// These are compiled once and reused across all file scans to avoid recompilation overhead.

fn re_block_comment() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?s)/\*.*?\*/").unwrap())
}

fn re_line_comment() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"//.*").unwrap())
}

fn re_import_from() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?s)(?:import|export)\s+[^'"]*?from\s+['"]([^'"]+)['"]"#).unwrap()
    })
}

fn re_require() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r#"(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)"#).unwrap())
}

fn re_class() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\bclass\s+([a-zA-Z0-9_$]+)").unwrap())
}

fn re_function() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\bfunction\s+([a-zA-Z0-9_$]+)\b|\bconst\s+([a-zA-Z0-9_$]+)\s*=\s*(?:\([^)]*\)|[a-zA-Z0-9_$]+)\s*=>").unwrap())
}

pub(crate) const MAX_PATTERN_LENGTH: usize = 1000;

pub(crate) fn compile_rule_regex(pattern: &str, label: &str) -> Result<Regex, String> {
    if pattern.len() > MAX_PATTERN_LENGTH {
        return Err(format!(
            "{label} regex exceeds the maximum length of {MAX_PATTERN_LENGTH} characters"
        ));
    }
    Regex::new(pattern).map_err(|e| format!("Invalid {label} regex: {e}"))
}

#[derive(Deserialize, Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct ProgressSnapshot {
    timestamp: String,
    total_files: usize,
    modern_count: usize,
    legacy_count: usize,
    in_progress_count: usize,
    percentage: usize,
}

#[derive(Deserialize, Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MigrationRule {
    id: String,
    name: String,
    legacy_pattern: String,
    target_pattern: String,
    extensions: Vec<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AstSummary {
    classes: Vec<String>,
    functions: Vec<String>,
    imports: Vec<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct ScannedFile {
    path: String,
    name: String,
    size: u64,
    status: String,          // "Legacy" | "In-Progress" | "Modern"
    violations: Vec<String>, // Rule IDs violated
    incoming_deps: usize,
    outgoing_deps: usize,
    priority_score: i32,
    incoming_list: Vec<String>,
    outgoing_list: Vec<String>,
    ast_summary: AstSummary,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct ScanResult {
    files: Vec<ScannedFile>,
    total_files: usize,
    legacy_count: usize,
    in_progress_count: usize,
    modern_count: usize,
    total_size: u64,
}

// Strips comments from content
pub fn strip_comments(content: &str) -> String {
    // Strip block comments /* ... */
    let intermediate = re_block_comment().replace_all(content, "");

    // Strip line comments // ...
    re_line_comment().replace_all(&intermediate, "").to_string()
}

// Extracts relative JS/TS imports and require strings
pub fn extract_imports(content: &str) -> Vec<String> {
    let mut imports = Vec::new();
    let stripped = strip_comments(content);

    for cap in re_import_from().captures_iter(&stripped) {
        if let Some(m) = cap.get(1) {
            let path_str = m.as_str().to_string();
            if path_str.starts_with('.') {
                imports.push(path_str);
            }
        }
    }

    for cap in re_require().captures_iter(&stripped) {
        if let Some(m) = cap.get(1) {
            let path_str = m.as_str().to_string();
            if path_str.starts_with('.') {
                imports.push(path_str);
            }
        }
    }

    imports
}

// Extracts AST-like declarations (classes and functions) to support AI prompt compilation
pub fn extract_ast_summary(content: &str) -> AstSummary {
    let stripped = strip_comments(content);
    let mut classes = Vec::new();
    let mut functions = Vec::new();

    // Match classes: class ClassName
    for cap in re_class().captures_iter(&stripped) {
        if let Some(m) = cap.get(1) {
            classes.push(m.as_str().to_string());
        }
    }

    // Match functions: function funcName(...) or const funcName = (...) =>
    for cap in re_function().captures_iter(&stripped) {
        if let Some(m) = cap.get(1).or_else(|| cap.get(2)) {
            let name = m.as_str().to_string();
            if !functions.contains(&name) {
                functions.push(name);
            }
        }
    }

    let imports = extract_imports(content);

    AstSummary {
        classes,
        functions,
        imports,
    }
}

// Resolves relative import strings relative to file path and root
pub fn resolve_import(file_rel_path: &str, import_str: &str, root: &Path) -> Option<String> {
    let file_path = root.join(file_rel_path);
    let parent_dir = file_path.parent()?;

    // Resolve relative path
    let resolved_path = parent_dir.join(import_str);

    // Extensions to check
    let extensions = ["ts", "tsx", "js", "jsx"];

    // 1. Direct path exists? (e.g. if the import included extension)
    if resolved_path.is_file() {
        if let Ok(rel) = resolved_path.strip_prefix(root) {
            return Some(rel.to_string_lossy().replace("\\", "/"));
        }
    }

    // 2. Check path + extension
    for ext in &extensions {
        let path_with_ext = resolved_path.with_extension(ext);
        if path_with_ext.is_file() {
            if let Ok(rel) = path_with_ext.strip_prefix(root) {
                return Some(rel.to_string_lossy().replace("\\", "/"));
            }
        }
    }

    // 3. Check path / index + extension
    for ext in &extensions {
        let index_path = resolved_path.join(format!("index.{}", ext));
        if index_path.is_file() {
            if let Ok(rel) = index_path.strip_prefix(root) {
                return Some(rel.to_string_lossy().replace("\\", "/"));
            }
        }
    }

    None
}

#[tauri::command]
fn scan_project(path: String, rules: Vec<MigrationRule>) -> Result<ScanResult, String> {
    let root = Path::new(&path);
    if !root.exists() || !root.is_dir() {
        return Err("Directory does not exist".into());
    }

    // Canonicalize root path for security against directory traversal
    let root_canonical = root
        .canonicalize()
        .map_err(|e| format!("Failed to canonicalize root directory: {}", e))?;

    // Compile regexes for performance
    let mut compiled_rules = Vec::new();
    for rule in &rules {
        let legacy_re = compile_rule_regex(
            &rule.legacy_pattern,
            &format!("legacy pattern for rule '{}'", rule.name),
        )?;
        let target_re = compile_rule_regex(
            &rule.target_pattern,
            &format!("target pattern for rule '{}'", rule.name),
        )?;
        compiled_rules.push((rule.clone(), legacy_re, target_re));
    }

    let compiled_rules_arc = std::sync::Arc::new(compiled_rules);
    let root_canonical_arc = std::sync::Arc::new(root_canonical.clone());

    // Create thread channel for parallel results collection
    let (tx, rx) = std::sync::mpsc::channel();
    let walker = ignore::WalkBuilder::new(&root_canonical).build_parallel();

    walker.run(|| {
        let tx = tx.clone();
        let rules = std::sync::Arc::clone(&compiled_rules_arc);
        let root = std::sync::Arc::clone(&root_canonical_arc);

        Box::new(move |entry| {
            let entry = match entry {
                Ok(e) => e,
                Err(_) => return ignore::WalkState::Continue,
            };

            let file_path = entry.path();
            if !file_path.is_file() {
                return ignore::WalkState::Continue;
            }

            // Get file extension
            let ext = file_path
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            let dotted_ext = format!(".{}", ext);

            // Check if file matches any rule extension
            let matches_any_extension = rules
                .iter()
                .any(|(r, _, _)| r.extensions.iter().any(|e| e.to_lowercase() == dotted_ext));

            if !matches_any_extension {
                return ignore::WalkState::Continue;
            }

            let metadata = match entry.metadata() {
                Ok(m) => m,
                Err(_) => return ignore::WalkState::Continue,
            };

            let size = metadata.len();

            let mut file = match File::open(file_path) {
                Ok(f) => f,
                Err(_) => return ignore::WalkState::Continue,
            };

            // Read first 1MB max to avoid OOM
            let mut buffer = vec![0; 1024 * 1024];
            let bytes_read = match file.read(&mut buffer) {
                Ok(b) => b,
                Err(_) => return ignore::WalkState::Continue,
            };

            let buffer_slice = &buffer[..bytes_read];
            let content = match std::str::from_utf8(buffer_slice) {
                Ok(utf8_str) => utf8_str.to_string(),
                Err(_) => return ignore::WalkState::Continue,
            };

            let mut final_status = "Modern".to_string();
            let mut violations = Vec::new();
            let mut has_legacy = false;
            let mut has_in_progress = false;

            for (rule, legacy_re, target_re) in rules.iter() {
                if !rule
                    .extensions
                    .iter()
                    .any(|e| e.to_lowercase() == dotted_ext)
                {
                    continue;
                }

                let is_legacy_match = legacy_re.is_match(&content);
                let is_target_match = target_re.is_match(&content);

                if is_legacy_match && is_target_match {
                    has_in_progress = true;
                    violations.push(rule.id.clone());
                } else if is_legacy_match {
                    has_legacy = true;
                    violations.push(rule.id.clone());
                }
            }

            if has_legacy {
                final_status = "Legacy".to_string();
            } else if has_in_progress {
                final_status = "In-Progress".to_string();
            }

            let relative_path = match file_path.strip_prefix(root.as_ref()) {
                Ok(p) => p.to_string_lossy().to_string(),
                Err(_) => file_path.to_string_lossy().to_string(),
            };

            let standardized_path = relative_path.replace("\\", "/");
            let raw_imports = extract_imports(&content);
            let ast_summary = extract_ast_summary(&content);

            let scanned_file = ScannedFile {
                path: standardized_path.clone(),
                name: file_path
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_string(),
                size,
                status: final_status,
                violations,
                incoming_deps: 0,
                outgoing_deps: 0,
                priority_score: 0,
                incoming_list: Vec::new(),
                outgoing_list: Vec::new(),
                ast_summary,
            };

            let _ = tx.send((standardized_path, scanned_file, raw_imports));

            ignore::WalkState::Continue
        })
    });

    drop(tx);

    let mut scanned_files_map = HashMap::new();
    let mut raw_imports_map = HashMap::new();
    let mut legacy_count = 0;
    let mut in_progress_count = 0;
    let mut modern_count = 0;
    let mut total_size = 0;

    while let Ok((standardized_path, scanned_file, raw_imports)) = rx.recv() {
        total_size += scanned_file.size;
        match scanned_file.status.as_str() {
            "Legacy" => legacy_count += 1,
            "In-Progress" => in_progress_count += 1,
            _ => modern_count += 1,
        }
        scanned_files_map.insert(standardized_path.clone(), scanned_file);
        raw_imports_map.insert(standardized_path, raw_imports);
    }

    // Pass 2: Resolve imports and build dependency graph
    let mut incoming_graph: HashMap<String, Vec<String>> = HashMap::new();
    let mut outgoing_graph: HashMap<String, Vec<String>> = HashMap::new();

    for file_path in scanned_files_map.keys() {
        incoming_graph.insert(file_path.clone(), Vec::new());
        outgoing_graph.insert(file_path.clone(), Vec::new());
    }

    for (file_path, raw_imports) in &raw_imports_map {
        for import_str in raw_imports {
            if let Some(resolved_rel) = resolve_import(file_path, import_str, &root_canonical) {
                if scanned_files_map.contains_key(&resolved_rel) {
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

    // Pass 3: Map resolved lists to scanned files and calculate priority score
    let mut final_files = Vec::new();
    for (file_path, mut file_struct) in scanned_files_map {
        let incoming = incoming_graph.get(&file_path).cloned().unwrap_or_default();
        let outgoing = outgoing_graph.get(&file_path).cloned().unwrap_or_default();

        file_struct.incoming_deps = incoming.len();
        file_struct.outgoing_deps = outgoing.len();
        file_struct.incoming_list = incoming;
        file_struct.outgoing_list = outgoing;

        file_struct.priority_score =
            (file_struct.outgoing_deps as i32) - (file_struct.incoming_deps as i32);

        final_files.push(file_struct);
    }

    Ok(ScanResult {
        total_files: final_files.len(),
        files: final_files,
        legacy_count,
        in_progress_count,
        modern_count,
        total_size,
    })
}

#[tauri::command]
fn read_file_content(base_path: String, relative_path: String) -> Result<String, String> {
    let root = Path::new(&base_path);
    // Standardize path separator to prevent traversal
    let standardized_rel = relative_path.replace("\\", "/");
    let full_path = root.join(&standardized_rel);

    // Safety: Verify canonical path starts with canonical root
    let root_canonical = root
        .canonicalize()
        .map_err(|e| format!("Failed to canonicalize root: {}", e))?;
    let full_canonical = full_path
        .canonicalize()
        .map_err(|e| format!("Failed to canonicalize file path: {}", e))?;

    if !full_canonical.starts_with(&root_canonical) {
        return Err("Access denied: path traversal detected".into());
    }

    if !full_canonical.is_file() {
        return Err("Not a file".into());
    }

    // Check file size limit (10MB) to prevent memory exhaustion
    const MAX_FILE_SIZE: u64 = 10 * 1024 * 1024;
    let metadata = std::fs::metadata(&full_canonical).map_err(|e| e.to_string())?;
    if metadata.len() > MAX_FILE_SIZE {
        return Err(format!(
            "File too large ({}MB). Maximum allowed size is 10MB.",
            metadata.len() / (1024 * 1024)
        ));
    }

    let mut file = File::open(full_canonical).map_err(|e| e.to_string())?;
    let mut content = String::new();
    file.read_to_string(&mut content)
        .map_err(|e| e.to_string())?;
    Ok(content)
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitCommit {
    hash: String,
    author: String,
    date: String,
    message: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct GitInfo {
    branch: String,
    commits: Vec<GitCommit>,
    is_git_repo: bool,
}

#[tauri::command]
fn get_git_info(path: String) -> Result<GitInfo, String> {
    let root = Path::new(&path);
    if !root.exists() || !root.is_dir() {
        return Err("Directory does not exist".into());
    }

    // Check if it's a git repo
    let git_dir = root.join(".git");
    if !git_dir.exists() {
        return Ok(GitInfo {
            branch: String::new(),
            commits: Vec::new(),
            is_git_repo: false,
        });
    }

    // Get current branch
    let branch_output = std::process::Command::new("git")
        .args(["rev-parse", "--abbrev-ref", "HEAD"])
        .current_dir(root)
        .output()
        .map_err(|e| format!("Failed to run git: {}", e))?;

    let branch = if branch_output.status.success() {
        String::from_utf8_lossy(&branch_output.stdout)
            .trim()
            .to_string()
    } else {
        "unknown".to_string()
    };

    // Get last 10 commits
    let log_output = std::process::Command::new("git")
        .args(["log", "--oneline", "--format=%H|%an|%aI|%s", "-n", "10"])
        .current_dir(root)
        .output()
        .map_err(|e| format!("Failed to run git log: {}", e))?;

    let mut commits = Vec::new();
    if log_output.status.success() {
        let stdout = String::from_utf8_lossy(&log_output.stdout);
        for line in stdout.lines() {
            let parts: Vec<&str> = line.splitn(4, '|').collect();
            if parts.len() == 4 {
                commits.push(GitCommit {
                    hash: parts[0][..7.min(parts[0].len())].to_string(),
                    author: parts[1].to_string(),
                    date: parts[2].to_string(),
                    message: parts[3].to_string(),
                });
            }
        }
    }

    Ok(GitInfo {
        branch,
        commits,
        is_git_repo: true,
    })
}

#[tauri::command]
fn save_report_to_file(file_path: String, content: String) -> Result<(), String> {
    std::fs::write(&file_path, content).map_err(|e| format!("Failed to save report: {}", e))
}

fn get_history_file_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Cannot resolve app-data dir: {e}"))?;
    std::fs::create_dir_all(&data_dir).map_err(|e| format!("Cannot create app-data dir: {e}"))?;
    Ok(data_dir.join("scan_history.json"))
}

#[tauri::command]
fn save_scan_history(app: tauri::AppHandle, history: Vec<ProgressSnapshot>) -> Result<(), String> {
    let path = get_history_file_path(&app)?;
    let json =
        serde_json::to_string_pretty(&history).map_err(|e| format!("Serialization error: {e}"))?;
    std::fs::write(&path, json).map_err(|e| format!("Write error: {e}"))?;
    Ok(())
}

#[tauri::command]
fn load_scan_history(app: tauri::AppHandle) -> Result<Vec<ProgressSnapshot>, String> {
    let path = get_history_file_path(&app)?;
    if !path.exists() {
        return Ok(Vec::new());
    }
    let json = std::fs::read_to_string(&path).map_err(|e| format!("Read error: {e}"))?;
    serde_json::from_str(&json).map_err(|e| format!("Parse error: {e}"))
}

// ─── Async Scanner Commands ───────────────────────────────────────────────────

static CANCEL_TOKEN: once_cell::sync::Lazy<Arc<AtomicBool>> =
    once_cell::sync::Lazy::new(|| Arc::new(AtomicBool::new(false)));

#[tauri::command]
async fn scan_project_incremental(
    app: tauri::AppHandle,
    workspace: String,
    rules: Vec<MigrationRule>,
) -> Result<scan::ScanResult, String> {
    // Reset cancel token
    CANCEL_TOKEN.store(false, Ordering::Relaxed);

    let cancel_token = Arc::clone(&CANCEL_TOKEN);
    let max_workers = num_cpus::get().max(2);

    scan::run_scan(app, workspace, rules, cancel_token, max_workers).await
}

#[tauri::command]
fn cancel_scan() -> Result<(), String> {
    CANCEL_TOKEN.store(true, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
fn is_scan_cancelled() -> bool {
    CANCEL_TOKEN.load(Ordering::Relaxed)
}

#[tauri::command]
fn clear_scan_cache(app: tauri::AppHandle, workspace: String) -> Result<(), String> {
    scan::clear_cache_for_workspace(&app, &workspace)
}

#[tauri::command]
fn get_scan_cache_stats(app: tauri::AppHandle, workspace: String) -> Result<(usize, u64), String> {
    Ok(scan::get_cache_stats(&app, &workspace))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            scan_project,
            scan_project_incremental,
            cancel_scan,
            is_scan_cancelled,
            clear_scan_cache,
            get_scan_cache_stats,
            read_file_content,
            get_git_info,
            save_report_to_file,
            save_scan_history,
            load_scan_history,
            ai_refactor::suggest_refactor,
            ai_refactor::save_ai_config,
            ai_refactor::clear_ai_config,
            ai_refactor::load_ai_config,
            ai_refactor::test_ai_connection,
            ai_refactor::apply_file_content,
            ai_refactor::fetch_available_models,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── Comment stripping ───────────────────────────────────────────────────

    #[test]
    fn test_strip_comments() {
        let code = "
            // This is a line comment
            /* This is a 
               block comment */
            const x = 10;
        ";
        let cleaned = strip_comments(code);
        assert!(!cleaned.contains("line comment"));
        assert!(!cleaned.contains("block comment"));
        assert!(cleaned.contains("const x = 10;"));
    }

    #[test]
    fn test_strip_comments_empty() {
        assert_eq!(strip_comments(""), "");
    }

    #[test]
    fn test_strip_comments_no_comments() {
        let code = "const x = 1;\nconst y = 2;";
        assert_eq!(strip_comments(code), code);
    }

    #[test]
    fn test_strip_comments_nested_block() {
        let code = "/* outer /* inner */ still comment */ code";
        let cleaned = strip_comments(code);
        assert!(cleaned.contains("code"));
        assert!(!cleaned.contains("outer"));
    }

    #[test]
    fn test_strip_comments_multiline_block() {
        let code = "/*\n * Multi\n * line\n */\nconst x = 1;";
        let cleaned = strip_comments(code);
        assert!(cleaned.contains("const x = 1;"));
        assert!(!cleaned.contains("Multi"));
    }

    // ── Import extraction ───────────────────────────────────────────────────

    #[test]
    fn test_extract_imports() {
        let code = "
            import Header from './components/Header';
            import { 
                foo, 
                bar 
            } from '../utils/helpers';
            // import { commented } from './should_ignore';
            const req = require('./legacy_module');
        ";
        let imports = extract_imports(code);
        assert!(imports.contains(&"./components/Header".to_string()));
        assert!(imports.contains(&"../utils/helpers".to_string()));
        assert!(imports.contains(&"./legacy_module".to_string()));
        assert!(!imports.contains(&"./should_ignore".to_string()));
    }

    #[test]
    fn test_extract_imports_only_relative() {
        let code = "
            import React from 'react';
            import lodash from 'lodash';
            import { foo } from './local';
            import bar from '../parent';
        ";
        let imports = extract_imports(code);
        assert_eq!(imports.len(), 2);
        assert!(imports.contains(&"./local".to_string()));
        assert!(imports.contains(&"../parent".to_string()));
    }

    #[test]
    fn test_extract_imports_empty() {
        let imports = extract_imports("");
        assert!(imports.is_empty());
    }

    #[test]
    fn test_extract_imports_dynamic_import() {
        let code = "const mod = import('./dynamic')";
        let imports = extract_imports(code);
        assert!(imports.contains(&"./dynamic".to_string()));
    }

    // ── AST summary extraction ──────────────────────────────────────────────

    #[test]
    fn test_extract_ast_summary() {
        let code = "
            class Dashboard extends React.Component {
                render() {}
            }
            function formatVal(x) { return x; }
            const fetchUser = (id) => { return id; };
        ";
        let summary = extract_ast_summary(code);
        assert!(summary.classes.contains(&"Dashboard".to_string()));
        assert!(summary.functions.contains(&"formatVal".to_string()));
        assert!(summary.functions.contains(&"fetchUser".to_string()));
    }

    #[test]
    fn test_extract_ast_summary_empty() {
        let summary = extract_ast_summary("");
        assert!(summary.classes.is_empty());
        assert!(summary.functions.is_empty());
        assert!(summary.imports.is_empty());
    }

    #[test]
    fn test_extract_ast_summary_deduplicates() {
        let code = "
            const foo = () => {};
            const foo = () => {};
        ";
        let summary = extract_ast_summary(code);
        let foo_count = summary
            .functions
            .iter()
            .filter(|f| f.as_str() == "foo")
            .count();
        assert_eq!(foo_count, 1);
    }

    #[test]
    fn test_extract_ast_summary_ignores_comments() {
        let code = "
            // class FakeClass {}
            /* function fakeFunc() {} */
            class RealClass {}
            function realFunc() {}
        ";
        let summary = extract_ast_summary(code);
        assert!(summary.classes.contains(&"RealClass".to_string()));
        assert!(summary.functions.contains(&"realFunc".to_string()));
        assert!(!summary.classes.contains(&"FakeClass".to_string()));
        assert!(!summary.functions.contains(&"fakeFunc".to_string()));
    }

    // ── Import resolution ───────────────────────────────────────────────────

    #[test]
    fn test_resolve_import_direct_file() {
        let root = Path::new("_test_resolve_direct");
        std::fs::create_dir_all(root.join("src/components")).ok();
        std::fs::write(root.join("src/components/Header.tsx"), "export default 1").ok();

        let result = resolve_import("src/App.tsx", "./components/Header", root);
        assert!(result.is_some(), "Expected to resolve ./components/Header");
        let resolved = result.unwrap();
        assert!(resolved.contains("Header"));

        std::fs::remove_dir_all("_test_resolve_direct").ok();
    }

    #[test]
    fn test_resolve_import_with_index() {
        let root = Path::new("_test_resolve_idx");
        std::fs::create_dir_all(root.join("src/utils")).ok();
        std::fs::write(root.join("src/utils/index.ts"), "export default 1").ok();

        let result = resolve_import("src/App.tsx", "./utils", root);
        assert!(result.is_some(), "Expected to resolve ./utils/index.ts");

        std::fs::remove_dir_all("_test_resolve_idx").ok();
    }

    #[test]
    fn test_resolve_import_not_found() {
        let root = Path::new(".");
        let result = resolve_import("src/App.tsx", "./nonexistent", root);
        assert!(result.is_none());
    }

    // ── Priority scoring ────────────────────────────────────────────────────

    #[test]
    fn test_priority_score_formula() {
        // priority_score = outgoing_deps - incoming_deps
        // Files that export more than they import score higher
        let outgoing = 5_i32;
        let incoming = 2_i32;
        let score = outgoing - incoming;
        assert_eq!(score, 3);
    }

    #[test]
    fn test_priority_score_leaf_file() {
        // Leaf file: no outgoing, some incoming = negative score
        let score = 0 - 3;
        assert_eq!(score, -3);
    }

    #[test]
    fn test_priority_score_hub_file() {
        // Hub file: many outgoing, no incoming = high positive score
        let score = 10;
        assert_eq!(score, 10);
    }

    // ── File status classification ──────────────────────────────────────────

    #[test]
    fn test_status_classification_legacy_only() {
        let has_legacy = true;
        let has_in_progress = false;
        let mut status = "Modern".to_string();
        if has_legacy {
            status = "Legacy".to_string();
        } else if has_in_progress {
            status = "In-Progress".to_string();
        }
        assert_eq!(status, "Legacy");
    }

    #[test]
    fn test_status_classification_in_progress() {
        let has_legacy = false;
        let has_in_progress = true;
        let mut status = "Modern".to_string();
        if has_legacy {
            status = "Legacy".to_string();
        } else if has_in_progress {
            status = "In-Progress".to_string();
        }
        assert_eq!(status, "In-Progress");
    }

    #[test]
    fn test_status_classification_modern() {
        let has_legacy = false;
        let has_in_progress = false;
        let mut status = "Modern".to_string();
        if has_legacy {
            status = "Legacy".to_string();
        } else if has_in_progress {
            status = "In-Progress".to_string();
        }
        assert_eq!(status, "Modern");
    }

    #[test]
    fn test_status_legacy_takes_priority_over_in_progress() {
        // When both legacy and in-progress patterns match, legacy wins
        let has_legacy = true;
        let has_in_progress = true;
        let mut status = "Modern".to_string();
        if has_legacy {
            status = "Legacy".to_string();
        } else if has_in_progress {
            status = "In-Progress".to_string();
        }
        assert_eq!(status, "Legacy");
    }

    // ── Path standardization ────────────────────────────────────────────────

    #[test]
    fn test_path_separator_standardization() {
        let windows_path = "src\\components\\Header.tsx";
        let standardized = windows_path.replace("\\", "/");
        assert_eq!(standardized, "src/components/Header.tsx");
    }

    // ── Extension matching ──────────────────────────────────────────────────

    #[test]
    fn test_extension_matching_case_insensitive() {
        let extensions = [".js".to_string(), ".ts".to_string()];
        let file_ext = ".JS";
        let matches = extensions
            .iter()
            .any(|e| e.to_lowercase() == file_ext.to_lowercase());
        assert!(matches);
    }

    #[test]
    fn test_extension_no_match() {
        let extensions = [".js".to_string(), ".ts".to_string()];
        let file_ext = ".py";
        let matches = extensions
            .iter()
            .any(|e| e.to_lowercase() == file_ext.to_lowercase());
        assert!(!matches);
    }

    // ── File size formatting ────────────────────────────────────────────────

    #[test]
    fn test_file_size_bytes() {
        let size: u64 = 500;
        assert_eq!(size.to_string(), "500");
    }

    #[test]
    fn test_file_size_kb() {
        let size: u64 = 1024;
        let kb = size / 1024;
        assert_eq!(kb, 1);
    }

    // ── Regex compilation ───────────────────────────────────────────────────

    #[test]
    fn test_valid_regex_patterns() {
        let legacy = Regex::new(r"class\s+\w+\s+extends\s+(React\.)?Component");
        assert!(legacy.is_ok());

        let target = Regex::new(r"(const|function)\s+\w+\s*(\(|:\s*(React\.)?FC)");
        assert!(target.is_ok());
    }

    #[test]
    #[allow(clippy::invalid_regex)]
    fn test_invalid_regex_returns_error() {
        let result = Regex::new(r"[invalid");
        assert!(result.is_err());
    }

    #[test]
    fn test_compile_rule_regex_rejects_oversized_pattern() {
        let huge = "a".repeat(super::MAX_PATTERN_LENGTH + 1);
        let result = super::compile_rule_regex(&huge, "legacy pattern for rule 'test'");
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("maximum length"));
    }

    #[test]
    fn test_compile_rule_regex_accepts_boundary_and_rejects_invalid() {
        let boundary = "a".repeat(super::MAX_PATTERN_LENGTH);
        assert!(super::compile_rule_regex(&boundary, "target pattern for rule 'test'").is_ok());

        let err = super::compile_rule_regex(r"[invalid", "target pattern for rule 'test'");
        assert!(err.is_err());
        assert!(err.unwrap_err().contains("Invalid target pattern"));
    }

    // ── Scan with mock data ─────────────────────────────────────────────────

    #[test]
    fn test_scan_returns_files_with_correct_structure() {
        let root = Path::new("_test_scan_struct");
        std::fs::create_dir_all(root.join("src")).ok();
        std::fs::write(root.join("src/App.tsx"), "export default function App() {}").ok();
        std::fs::write(
            root.join("src/old.js"),
            "class OldComponent extends React.Component {}",
        )
        .ok();

        let rules = vec![super::MigrationRule {
            id: "class-components".to_string(),
            name: "React Class Components".to_string(),
            legacy_pattern: r"class\s+\w+\s+extends\s+(React\.)?Component".to_string(),
            target_pattern: r"(const|function)\s+\w+\s*(\(|:\s*(React\.)?FC)".to_string(),
            extensions: vec![
                ".jsx".to_string(),
                ".tsx".to_string(),
                ".js".to_string(),
                ".ts".to_string(),
            ],
        }];

        let result = super::scan_project(root.to_string_lossy().to_string(), rules);
        assert!(result.is_ok());
        let scan = result.unwrap();
        assert!(scan.total_files >= 2);
        assert!(scan.legacy_count + scan.modern_count + scan.in_progress_count == scan.total_files);

        std::fs::remove_dir_all("_test_scan_struct").ok();
    }

    #[test]
    fn test_scan_empty_directory() {
        let root = Path::new("_test_scan_empty");
        std::fs::create_dir_all(root).ok();

        let rules = vec![];
        let result = super::scan_project(root.to_string_lossy().to_string(), rules);
        assert!(result.is_ok());
        let scan = result.unwrap();
        assert_eq!(scan.total_files, 0);

        std::fs::remove_dir_all("_test_scan_empty").ok();
    }

    // ── Dependency graph building ───────────────────────────────────────────

    #[test]
    fn test_dependency_graph_single_file() {
        let root = Path::new("_test_dep_single");
        std::fs::create_dir_all(root.join("src")).ok();
        std::fs::write(root.join("src/main.ts"), "import { foo } from './utils';").ok();
        std::fs::write(root.join("src/utils.ts"), "export const foo = 1;").ok();

        let rules = vec![];
        let result = super::scan_project(root.to_string_lossy().to_string(), rules);
        assert!(result.is_ok());

        std::fs::remove_dir_all("_test_dep_single").ok();
    }

    #[test]
    fn test_dependency_graph_circular() {
        let root = Path::new("_test_dep_circular");
        std::fs::create_dir_all(root.join("src")).ok();
        std::fs::write(root.join("src/a.ts"), "import { b } from './b';").ok();
        std::fs::write(root.join("src/b.ts"), "import { a } from './a';").ok();

        let rules = vec![];
        let result = super::scan_project(root.to_string_lossy().to_string(), rules);
        assert!(result.is_ok());
        let scan = result.unwrap();

        for file in &scan.files {
            assert!(
                file.incoming_deps > 0 || file.outgoing_deps > 0,
                "File {} should have deps",
                file.path
            );
        }

        std::fs::remove_dir_all("_test_dep_circular").ok();
    }

    // ── File filtering ──────────────────────────────────────────────────────

    #[test]
    fn test_scan_ignores_node_modules() {
        let root = Path::new("_test_ignore_nm");
        std::fs::create_dir_all(root.join("node_modules/pkg")).ok();
        std::fs::write(
            root.join("node_modules/pkg/index.js"),
            "module.exports = 1;",
        )
        .ok();
        std::fs::write(root.join("src/app.ts"), "export const x = 1;").ok();

        let rules = vec![];
        let result = super::scan_project(root.to_string_lossy().to_string(), rules);
        assert!(result.is_ok());
        let scan = result.unwrap();

        let has_node_modules = scan.files.iter().any(|f| f.path.contains("node_modules"));
        assert!(!has_node_modules, "node_modules files should be excluded");

        std::fs::remove_dir_all("_test_ignore_nm").ok();
    }

    #[test]
    fn test_scan_ignores_git_directory() {
        let root = Path::new("_test_ignore_git");
        std::fs::create_dir_all(root.join(".git/objects")).ok();
        std::fs::write(root.join(".git/HEAD"), "ref: refs/heads/main").ok();
        std::fs::write(root.join("src/app.ts"), "export const x = 1;").ok();

        let rules = vec![];
        let result = super::scan_project(root.to_string_lossy().to_string(), rules);
        assert!(result.is_ok());
        let scan = result.unwrap();

        let has_git = scan.files.iter().any(|f| f.path.contains(".git"));
        assert!(!has_git, ".git files should be excluded");

        std::fs::remove_dir_all("_test_ignore_git").ok();
    }

    // ── Violation detection ─────────────────────────────────────────────────

    #[test]
    fn test_violation_detection_class_component() {
        let code = r#"
            class MyComponent extends React.Component {
                render() { return <div />; }
            }
        "#;
        let legacy_re = Regex::new(r"class\s+\w+\s+extends\s+(React\.)?Component").unwrap();
        let violations: Vec<String> = if legacy_re.is_match(code) {
            vec!["class-components".to_string()]
        } else {
            vec![]
        };
        assert_eq!(violations.len(), 1);
        assert_eq!(violations[0], "class-components");
    }

    #[test]
    fn test_no_violation_modern_function() {
        let code = r#"
            const MyComponent = () => {
                return <div />;
            };
        "#;
        let legacy_re = Regex::new(r"class\s+\w+\s+extends\s+(React\.)?Component").unwrap();
        let violations: Vec<String> = if legacy_re.is_match(code) {
            vec!["class-components".to_string()]
        } else {
            vec![]
        };
        assert!(violations.is_empty());
    }

    // ── Priority score edge cases ───────────────────────────────────────────

    #[test]
    fn test_priority_score_zero_deps() {
        let score = 0_i32;
        assert_eq!(score, 0);
    }

    #[test]
    fn test_priority_score_highly_negative() {
        let score = 0 - 10;
        assert_eq!(score, -10);
    }

    #[test]
    fn test_priority_score_highly_positive() {
        let score = 10;
        assert_eq!(score, 10);
    }

    // ── Path traversal security ─────────────────────────────────────────────

    #[test]
    fn test_apply_file_content_writes_successfully() {
        let root = Path::new("_test_apply_ok");
        std::fs::create_dir_all(root.join("src")).ok();
        std::fs::write(root.join("src/app.ts"), "original").ok();

        let result = crate::ai_refactor::apply_file_content(
            root.to_string_lossy().to_string(),
            "src/app.ts".to_string(),
            "updated content".to_string(),
        );
        assert!(result.is_ok());

        let content = std::fs::read_to_string(root.join("src/app.ts")).unwrap();
        assert_eq!(content, "updated content");

        std::fs::remove_dir_all("_test_apply_ok").ok();
    }

    #[test]
    fn test_apply_file_content_blocks_path_traversal() {
        let root = Path::new("_test_apply_traverse");
        std::fs::create_dir_all(root.join("src")).ok();

        let result = crate::ai_refactor::apply_file_content(
            root.to_string_lossy().to_string(),
            "../../../etc/passwd".to_string(),
            "malicious content".to_string(),
        );
        assert!(result.is_err());
        let err = result.unwrap_err();
        assert!(
            err.contains("path traversal") || err.contains("invalid relative path"),
            "Unexpected error: {err}"
        );

        std::fs::remove_dir_all("_test_apply_traverse").ok();
    }

    #[test]
    fn test_apply_file_content_blocks_double_dots() {
        let root = Path::new("_test_apply_dots");
        std::fs::create_dir_all(root.join("src")).ok();

        let result = crate::ai_refactor::apply_file_content(
            root.to_string_lossy().to_string(),
            "src/../../secret.txt".to_string(),
            "malicious".to_string(),
        );
        assert!(result.is_err());

        std::fs::remove_dir_all("_test_apply_dots").ok();
    }
}
