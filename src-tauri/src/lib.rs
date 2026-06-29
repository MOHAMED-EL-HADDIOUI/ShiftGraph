// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
pub mod ai_refactor;

use std::collections::HashMap;
use std::fs::File;
use std::io::Read;
use std::path::Path;
use regex::Regex;
use serde::{Deserialize, Serialize};
use tauri::Manager;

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
struct MigrationRule {
    id: String,
    name: String,
    legacy_pattern: String,
    target_pattern: String,
    extensions: Vec<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct AstSummary {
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
    status: String, // "Legacy" | "In-Progress" | "Modern"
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
fn strip_comments(content: &str) -> String {
    // Strip block comments /* ... */
    let re_block = Regex::new(r"(?s)/\*.*?\*/").unwrap();
    let intermediate = re_block.replace_all(content, "");
    
    // Strip line comments // ...
    let re_line = Regex::new(r"//.*").unwrap();
    re_line.replace_all(&intermediate, "").to_string()
}

// Extracts relative JS/TS imports and require strings
fn extract_imports(content: &str) -> Vec<String> {
    let mut imports = Vec::new();
    let stripped = strip_comments(content);
    
    // Pattern matches: import ... from "path" or export ... from "path" supporting multiline (?s)
    let import_from_re = Regex::new(r#"(?s)(?:import|export)\s+[^'"]*?from\s+['"]([^'"]+)['"]"#).unwrap();
    // Pattern matches: require("path") or import("path")
    let require_re = Regex::new(r#"(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)"#).unwrap();

    for cap in import_from_re.captures_iter(&stripped) {
        if let Some(m) = cap.get(1) {
            let path_str = m.as_str().to_string();
            if path_str.starts_with('.') {
                imports.push(path_str);
            }
        }
    }

    for cap in require_re.captures_iter(&stripped) {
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
fn extract_ast_summary(content: &str) -> AstSummary {
    let stripped = strip_comments(content);
    let mut classes = Vec::new();
    let mut functions = Vec::new();

    // Match classes: class ClassName
    let class_re = Regex::new(r"\bclass\s+([a-zA-Z0-9_$]+)").unwrap();
    for cap in class_re.captures_iter(&stripped) {
        if let Some(m) = cap.get(1) {
            classes.push(m.as_str().to_string());
        }
    }

    // Match functions: function funcName(...) or const funcName = (...) =>
    let func_re = Regex::new(r"\bfunction\s+([a-zA-Z0-9_$]+)\b|\bconst\s+([a-zA-Z0-9_$]+)\s*=\s*(?:\([^)]*\)|[a-zA-Z0-9_$]+)\s*=>").unwrap();
    for cap in func_re.captures_iter(&stripped) {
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
fn resolve_import(file_rel_path: &str, import_str: &str, root: &Path) -> Option<String> {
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
    let root_canonical = root.canonicalize().map_err(|e| format!("Failed to canonicalize root directory: {}", e))?;

    // Compile regexes for performance
    let mut compiled_rules = Vec::new();
    for rule in &rules {
        let legacy_re = Regex::new(&rule.legacy_pattern)
            .map_err(|e| format!("Invalid legacy regex for rule '{}': {}", rule.name, e))?;
        let target_re = Regex::new(&rule.target_pattern)
            .map_err(|e| format!("Invalid target regex for rule '{}': {}", rule.name, e))?;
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
            let ext = file_path.extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            let dotted_ext = format!(".{}", ext);

            // Check if file matches any rule extension
            let matches_any_extension = rules.iter().any(|(r, _, _)| {
                r.extensions.iter().any(|e| e.to_lowercase() == dotted_ext)
            });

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
                if !rule.extensions.iter().any(|e| e.to_lowercase() == dotted_ext) {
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
                name: file_path.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string(),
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
        
        file_struct.priority_score = (file_struct.outgoing_deps as i32) - (file_struct.incoming_deps as i32);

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
    let root_canonical = root.canonicalize().map_err(|e| format!("Failed to canonicalize root: {}", e))?;
    let full_canonical = full_path.canonicalize().map_err(|e| format!("Failed to canonicalize file path: {}", e))?;

    if !full_canonical.starts_with(&root_canonical) {
        return Err("Access denied: path traversal detected".into());
    }

    if !full_canonical.is_file() {
        return Err("Not a file".into());
    }
    
    let mut file = File::open(full_canonical).map_err(|e| e.to_string())?;
    let mut content = String::new();
    file.read_to_string(&mut content).map_err(|e| e.to_string())?;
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
        String::from_utf8_lossy(&branch_output.stdout).trim().to_string()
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
    std::fs::create_dir_all(&data_dir)
        .map_err(|e| format!("Cannot create app-data dir: {e}"))?;
    Ok(data_dir.join("scan_history.json"))
}

#[tauri::command]
fn save_scan_history(app: tauri::AppHandle, history: Vec<ProgressSnapshot>) -> Result<(), String> {
    let path = get_history_file_path(&app)?;
    let json = serde_json::to_string_pretty(&history)
        .map_err(|e| format!("Serialization error: {e}"))?;
    std::fs::write(&path, json).map_err(|e| format!("Write error: {e}"))?;
    Ok(())
}

#[tauri::command]
fn load_scan_history(app: tauri::AppHandle) -> Result<Vec<ProgressSnapshot>, String> {
    let path = get_history_file_path(&app)?;
    if !path.exists() {
        return Ok(Vec::new());
    }
    let json = std::fs::read_to_string(&path)
        .map_err(|e| format!("Read error: {e}"))?;
    serde_json::from_str(&json).map_err(|e| format!("Parse error: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            scan_project,
            read_file_content,
            get_git_info,
            save_report_to_file,
            save_scan_history,
            load_scan_history,
            ai_refactor::suggest_refactor,
            ai_refactor::save_ai_config,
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
}
