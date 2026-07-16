// ai_refactor.rs — AI-powered refactor suggestion engine
// Supports both Anthropic Native API and OpenAI / NVIDIA NIM Compatible APIs.
// API keys are stored in the Tauri app-data directory as JSON (unencrypted at rest).

use serde::{Deserialize, Serialize};
use std::path::Path;
use tauri::Manager;

// ─── Data Shapes ────────────────────────────────────────────────────────────

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RefactorSuggestion {
    pub original_snippet: String,
    pub suggested_snippet: String,
    pub explanation: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AiConfig {
    pub provider: String, // "anthropic" | "openai_nvidia" | "ollama"
    pub api_key: String,
    pub model: String,
    pub base_url: String,
}

impl Default for AiConfig {
    fn default() -> Self {
        AiConfig {
            provider: "anthropic".to_string(),
            api_key: String::new(),
            model: "claude-sonnet-4-5".to_string(),
            base_url: "https://api.anthropic.com/v1".to_string(),
        }
    }
}

// Anthropic API shapes
#[derive(Serialize)]
struct AnthropicRequest {
    model: String,
    max_tokens: u32,
    messages: Vec<AnthropicMessage>,
}

#[derive(Serialize)]
struct AnthropicMessage {
    role: String,
    content: String,
}

#[derive(Deserialize)]
struct AnthropicResponse {
    content: Vec<AnthropicContent>,
}

#[derive(Deserialize)]
struct AnthropicContent {
    text: String,
}

// OpenAI / NVIDIA API compatible shapes
#[derive(Serialize)]
struct OpenAiRequest {
    model: String,
    messages: Vec<OpenAiMessage>,
    max_tokens: u32,
    temperature: f32,
}

#[derive(Serialize, Deserialize)]
struct OpenAiMessage {
    role: String,
    content: String,
}

#[derive(Deserialize)]
struct OpenAiResponse {
    choices: Vec<OpenAiChoice>,
}

#[derive(Deserialize)]
struct OpenAiChoice {
    message: OpenAiResponseMessage,
}

#[derive(Deserialize)]
struct OpenAiResponseMessage {
    content: Option<String>,
}

#[derive(Deserialize)]
struct OpenAiModelsResponse {
    data: Vec<OpenAiModelItem>,
}

#[derive(Deserialize)]
struct OpenAiModelItem {
    id: String,
}

// ─── Config persistence ──────────────────────────────────────────────────────

fn config_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Cannot resolve app-data dir: {e}"))?;
    std::fs::create_dir_all(&data_dir).map_err(|e| format!("Cannot create app-data dir: {e}"))?;
    Ok(data_dir.join("ai_config.json"))
}

#[tauri::command]
pub fn save_ai_config(app: tauri::AppHandle, config: AiConfig) -> Result<(), String> {
    let path = config_path(&app)?;
    let json =
        serde_json::to_string_pretty(&config).map_err(|e| format!("Serialisation error: {e}"))?;
    std::fs::write(&path, json).map_err(|e| format!("Write error: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn load_ai_config(app: tauri::AppHandle) -> Result<AiConfig, String> {
    let path = config_path(&app)?;
    if !path.exists() {
        return Ok(AiConfig::default());
    }
    let json = std::fs::read_to_string(&path).map_err(|e| format!("Read error: {e}"))?;

    let mut cfg: AiConfig = serde_json::from_str(&json).unwrap_or_else(|_| AiConfig::default());
    if cfg.provider.is_empty() {
        cfg.provider = "anthropic".to_string();
    }
    if cfg.base_url.is_empty() {
        cfg.base_url = match cfg.provider.as_str() {
            "openai_nvidia" => "https://integrate.api.nvidia.com/v1".to_string(),
            "ollama" => "http://localhost:11434/v1".to_string(),
            _ => "https://api.anthropic.com/v1".to_string(),
        };
    }
    Ok(cfg)
}

// ─── API helpers ─────────────────────────────────────────────────────────────

fn build_prompt(
    file_name: &str,
    violation_rule_name: &str,
    legacy_pattern: &str,
    target_pattern: &str,
    file_snippet: &str,
    ast_classes: &[String],
    ast_functions: &[String],
) -> String {
    let classes = if ast_classes.is_empty() {
        "none".to_string()
    } else {
        ast_classes.join(", ")
    };
    let functions = if ast_functions.is_empty() {
        "none".to_string()
    } else {
        ast_functions.join(", ")
    };

    format!(
        "You are a senior JavaScript/TypeScript engineer performing a codebase migration.\n\
         \n\
         FILE: {file_name}\n\
         VIOLATION: {violation_rule_name}\n\
         LEGACY PATTERN (regex): {legacy_pattern}\n\
         TARGET PATTERN (regex): {target_pattern}\n\
         AST CLASSES: {classes}\n\
         AST FUNCTIONS: {functions}\n\
         \n\
         SOURCE SNIPPET:\n\
         ```\n\
         {file_snippet}\n\
         ```\n\
         \n\
         Produce a JSON object (and ONLY that JSON object) with exactly three keys:\n\
         - \"original_snippet\": the exact lines from the snippet that must change (string)\n\
         - \"suggested_snippet\": the replacement code that satisfies the target pattern (string)\n\
         - \"explanation\": one concise sentence explaining the change\n\
         \n\
         Rules:\n\
         - Output ONLY valid JSON. No markdown fences, no commentary.\n\
         - Keep the suggested snippet minimal; do not rewrite the entire file.\n\
         - Preserve indentation and surrounding logic.\n\
         - If the snippet already satisfies the target, set suggested_snippet equal to original_snippet."
    )
}

/// Post to the Anthropic Messages API
fn call_anthropic(
    api_key: &str,
    model: &str,
    base_url: &str,
    prompt: String,
) -> Result<String, String> {
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(35))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let body = AnthropicRequest {
        model: model.to_string(),
        max_tokens: 1024,
        messages: vec![AnthropicMessage {
            role: "user".to_string(),
            content: prompt,
        }],
    };

    let endpoint = format!("{}/messages", base_url.trim_end_matches('/'));

    let resp = client
        .post(&endpoint)
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .header("content-type", "application/json")
        .json(&body)
        .send()
        .map_err(|e| format!("Network error: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().unwrap_or_default();
        return Err(format!("Anthropic API error {status}: {text}"));
    }

    let parsed: AnthropicResponse = resp
        .json()
        .map_err(|e| format!("Response parse error: {e}"))?;

    parsed
        .content
        .into_iter()
        .next()
        .map(|c| c.text)
        .ok_or_else(|| "Empty response from API".to_string())
}

/// Post to OpenAI / NVIDIA NIM compatible Chat Completions API
fn call_openai_compatible(
    api_key: &str,
    model: &str,
    base_url: &str,
    prompt: String,
) -> Result<String, String> {
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(35))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let body = OpenAiRequest {
        model: model.to_string(),
        messages: vec![OpenAiMessage {
            role: "user".to_string(),
            content: prompt,
        }],
        max_tokens: 1024,
        temperature: 0.2,
    };

    let endpoint = format!("{}/chat/completions", base_url.trim_end_matches('/'));

    let resp = client
        .post(&endpoint)
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .json(&body)
        .send()
        .map_err(|e| format!("Network error: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().unwrap_or_default();
        return Err(format!("OpenAI/NVIDIA API error {status}: {text}"));
    }

    let parsed: OpenAiResponse = resp
        .json()
        .map_err(|e| format!("Response parse error: {e}"))?;

    parsed
        .choices
        .into_iter()
        .next()
        .and_then(|c| c.message.content)
        .ok_or_else(|| "Empty choice response from OpenAI/NVIDIA API".to_string())
}

fn call_llm(config: &AiConfig, prompt: String) -> Result<String, String> {
    let provider = config.provider.as_str();
    let base_url = if config.base_url.trim().is_empty() {
        match provider {
            "openai_nvidia" => "https://integrate.api.nvidia.com/v1",
            "ollama" => "http://localhost:11434/v1",
            _ => "https://api.anthropic.com/v1",
        }
    } else {
        config.base_url.trim()
    };

    match provider {
        "openai_nvidia" | "ollama" => {
            // Ollama uses OpenAI-compatible API; for Ollama, api_key can be empty
            let key = if provider == "ollama" && config.api_key.trim().is_empty() {
                "ollama"
            } else {
                &config.api_key
            };
            call_openai_compatible(key, &config.model, base_url, prompt)
        }
        _ => call_anthropic(&config.api_key, &config.model, base_url, prompt),
    }
}

// ─── Tauri Commands ──────────────────────────────────────────────────────────

#[tauri::command]
pub fn fetch_available_models(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let config = load_ai_config(app)?;
    if config.api_key.trim().is_empty() && config.provider != "ollama" {
        return Err("NO_API_KEY".to_string());
    }

    let provider = config.provider.as_str();
    let base_url = if config.base_url.trim().is_empty() {
        match provider {
            "openai_nvidia" => "https://integrate.api.nvidia.com/v1",
            "ollama" => "http://localhost:11434/v1",
            _ => "https://api.anthropic.com/v1",
        }
    } else {
        config.base_url.trim()
    };

    match provider {
        "openai_nvidia" | "ollama" => {
            let client = reqwest::blocking::Client::builder()
                .timeout(std::time::Duration::from_secs(15))
                .build()
                .map_err(|e| format!("HTTP client error: {e}"))?;

            let endpoint = format!("{}/models", base_url.trim_end_matches('/'));
            let api_key = if provider == "ollama" && config.api_key.trim().is_empty() {
                "ollama"
            } else {
                &config.api_key
            };
            let resp = client
                .get(&endpoint)
                .header("Authorization", format!("Bearer {}", api_key))
                .send()
                .map_err(|e| format!("Network error: {e}"))?;

            if !resp.status().is_success() {
                let status = resp.status();
                let text = resp.text().unwrap_or_default();
                return Err(format!("Fetch models error {status}: {text}"));
            }

            let parsed: OpenAiModelsResponse = resp
                .json()
                .map_err(|e| format!("Failed to parse models JSON response: {e}"))?;

            let mut models: Vec<String> = parsed.data.into_iter().map(|m| m.id).collect();
            models.sort();
            Ok(models)
        }
        _ => Ok(vec![
            "claude-sonnet-4-5".to_string(),
            "claude-haiku-4-5".to_string(),
            "claude-opus-4-5".to_string(),
        ]),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestRefactorArgs {
    pub file_path: String,
    pub workspace_path: String,
    pub violation_rule_name: String,
    pub legacy_pattern: String,
    pub target_pattern: String,
    pub ast_classes: Vec<String>,
    pub ast_functions: Vec<String>,
}

#[tauri::command]
pub fn suggest_refactor(
    app: tauri::AppHandle,
    args: SuggestRefactorArgs,
) -> Result<RefactorSuggestion, String> {
    let config = load_ai_config(app)?;
    if config.api_key.trim().is_empty() && config.provider != "ollama" {
        return Err("NO_API_KEY".to_string());
    }

    let content =
        std::fs::read_to_string(&args.file_path).map_err(|e| format!("Cannot read file: {e}"))?;
    let snippet: String = content.chars().take(2000).collect();

    let file_name = Path::new(&args.file_path)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("unknown");

    let prompt = build_prompt(
        file_name,
        &args.violation_rule_name,
        &args.legacy_pattern,
        &args.target_pattern,
        &snippet,
        &args.ast_classes,
        &args.ast_functions,
    );

    let raw = call_llm(&config, prompt)?;

    let raw_trimmed = raw.trim();
    let clean_json = if raw_trimmed.starts_with("```json") {
        raw_trimmed.strip_prefix("```json").unwrap_or(raw_trimmed)
    } else if raw_trimmed.starts_with("```") {
        raw_trimmed.strip_prefix("```").unwrap_or(raw_trimmed)
    } else {
        raw_trimmed
    };
    let clean_json = clean_json.strip_suffix("```").unwrap_or(clean_json).trim();

    let parsed: serde_json::Value = serde_json::from_str(clean_json)
        .map_err(|e| format!("LLM JSON parse error: {e}. Raw: {raw}"))?;

    Ok(RefactorSuggestion {
        original_snippet: parsed["original_snippet"]
            .as_str()
            .unwrap_or("")
            .to_string(),
        suggested_snippet: parsed["suggested_snippet"]
            .as_str()
            .unwrap_or("")
            .to_string(),
        explanation: parsed["explanation"].as_str().unwrap_or("").to_string(),
    })
}

#[tauri::command]
pub fn test_ai_connection(app: tauri::AppHandle) -> Result<String, String> {
    let config = load_ai_config(app)?;
    if config.api_key.trim().is_empty() && config.provider != "ollama" {
        return Err("NO_API_KEY".to_string());
    }

    let prompt = "Reply with exactly the word: OK".to_string();
    let raw = call_llm(&config, prompt)?;
    Ok(raw.trim().to_string())
}

#[tauri::command]
pub fn apply_file_content(
    workspace_path: String,
    relative_path: String,
    new_content: String,
) -> Result<(), String> {
    let root = Path::new(&workspace_path);
    let root_canonical = root
        .canonicalize()
        .map_err(|e| format!("Cannot canonicalize workspace: {e}"))?;

    let full_path = root.join(&relative_path);
    let full_canonical = full_path
        .canonicalize()
        .map_err(|e| format!("Cannot canonicalize target path: {e}"))?;

    if !full_canonical.starts_with(&root_canonical) {
        return Err("Access denied: path traversal detected".into());
    }

    std::fs::write(&full_canonical, new_content).map_err(|e| format!("Write error: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_build_prompt_contains_all_parts() {
        let prompt = build_prompt(
            "App.tsx",
            "class-components",
            r"class\s+\w+\s+extends\s+Component",
            r"(const|function)\s+\w+",
            "class App extends Component { render() {} }",
            &["App".to_string()],
            &["render".to_string()],
        );

        assert!(prompt.contains("App.tsx"));
        assert!(prompt.contains("class-components"));
        assert!(prompt.contains("class\\s+\\w+\\s+extends\\s+Component"));
        assert!(prompt.contains("App"));
        assert!(prompt.contains("render"));
        assert!(prompt.contains("class App extends Component"));
    }

    #[test]
    fn test_build_prompt_empty_ast() {
        let prompt = build_prompt(
            "file.js",
            "test-rule",
            "legacy",
            "target",
            "code here",
            &[],
            &[],
        );

        assert!(prompt.contains("none"));
        assert!(prompt.contains("file.js"));
    }

    #[test]
    fn test_ai_config_default() {
        let config = AiConfig::default();
        assert_eq!(config.provider, "anthropic");
        assert!(config.api_key.is_empty());
        assert_eq!(config.model, "claude-sonnet-4-5");
        assert_eq!(config.base_url, "https://api.anthropic.com/v1");
    }

    #[test]
    fn test_ai_config_ollama_provider() {
        let config = AiConfig {
            provider: "ollama".to_string(),
            api_key: String::new(),
            model: "llama3.1".to_string(),
            base_url: "http://localhost:11434/v1".to_string(),
        };
        assert_eq!(config.provider, "ollama");
        assert!(config.api_key.is_empty());
    }

    #[test]
    fn test_json_strip_markdown_fences() {
        let input = r#"```json
{"key": "value"}
```"#;
        let trimmed = input.trim();
        let clean = if trimmed.starts_with("```json") {
            trimmed.strip_prefix("```json").unwrap_or(trimmed)
        } else if trimmed.starts_with("```") {
            trimmed.strip_prefix("```").unwrap_or(trimmed)
        } else {
            trimmed
        };
        let clean = clean.strip_suffix("```").unwrap_or(clean).trim();
        assert_eq!(clean, r#"{"key": "value"}"#);
    }

    #[test]
    fn test_json_strip_plain_fences() {
        let input = "```\n{\"key\": \"value\"}\n```";
        let trimmed = input.trim();
        let clean = if trimmed.starts_with("```json") {
            trimmed.strip_prefix("```json").unwrap_or(trimmed)
        } else if trimmed.starts_with("```") {
            trimmed.strip_prefix("```").unwrap_or(trimmed)
        } else {
            trimmed
        };
        let clean = clean.strip_suffix("```").unwrap_or(clean).trim();
        assert_eq!(clean, r#"{"key": "value"}"#);
    }

    #[test]
    fn test_json_no_fences() {
        let input = r#"{"key": "value"}"#;
        let trimmed = input.trim();
        let clean = if trimmed.starts_with("```json") {
            trimmed.strip_prefix("```json").unwrap_or(trimmed)
        } else if trimmed.starts_with("```") {
            trimmed.strip_prefix("```").unwrap_or(trimmed)
        } else {
            trimmed
        };
        let clean = clean.strip_suffix("```").unwrap_or(clean).trim();
        assert_eq!(clean, r#"{"key": "value"}"#);
    }
}
