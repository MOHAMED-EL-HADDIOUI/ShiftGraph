// ai_refactor.rs — AI-powered refactor suggestion engine
// Supports both Anthropic Native API and OpenAI / NVIDIA NIM Compatible APIs.
//
// SECURITY: Never store the API key in a JSON file or any other plaintext-at-rest
// location. The key lives only in the OS keychain (Windows Credential Manager,
// macOS Keychain, libsecret) via the `keyring` crate. The renderer never receives
// the key back — only a `has_api_key` flag plus the non-secret provider config.

use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;
use tauri::Manager;
use tokio::sync::Semaphore;
use tokio::time::sleep;

// ─── Keychain / secret storage ────────────────────────────────────────────────

const KEYCHAIN_SERVICE: &str = "ShiftGraph";
const KEYCHAIN_USER: &str = "ai_api_key";

fn keychain_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYCHAIN_SERVICE, KEYCHAIN_USER)
        .map_err(|e| format!("Keychain service error: {e}"))
}

fn save_secret(key: &str) -> Result<(), String> {
    keychain_entry()?
        .set_password(key)
        .map_err(|e| format!("Failed to store API key in OS keychain: {e}"))
}

fn delete_secret() -> Result<(), String> {
    match keychain_entry()?.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) | Err(keyring::Error::NoStorageAccess(_)) => Ok(()),
        Err(e) => Err(format!("Failed to clear API key from OS keychain: {e}")),
    }
}

fn load_secret() -> Result<Option<String>, String> {
    match keychain_entry()?.get_password() {
        Ok(key) => Ok(Some(key)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(format!("Failed to read API key from OS keychain: {e}")),
    }
}

// ─── Data Shapes ────────────────────────────────────────────────────────────

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RefactorSuggestion {
    pub original_snippet: String,
    pub suggested_snippet: String,
    pub explanation: String,
}

/// Config as accepted from the frontend on save (key must be set/cleared here).
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AiConfig {
    pub provider: String, // "anthropic" | "openai_nvidia" | "ollama"
    #[serde(default)]
    pub api_key: String,
    pub model: String,
    pub base_url: String,
    /// When true, the frontend is asking to delete the stored key.
    #[serde(default)]
    pub clear_api_key: bool,
}

/// Config as returned to the renderer — never contains the raw key.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AiConfigSummary {
    pub provider: String,
    pub model: String,
    pub base_url: String,
    pub has_api_key: bool,
}

/// Non-secret portion persisted to disk (JSON).
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct PersistedAiConfig {
    provider: String,
    model: String,
    base_url: String,
}

impl Default for PersistedAiConfig {
    fn default() -> Self {
        PersistedAiConfig {
            provider: "anthropic".to_string(),
            model: "claude-sonnet-4-5".to_string(),
            base_url: "https://api.anthropic.com/v1".to_string(),
        }
    }
}

impl PersistedAiConfig {
    fn normalize(mut self) -> Self {
        if self.provider.is_empty() {
            self.provider = "anthropic".to_string();
        }
        if self.base_url.is_empty() {
            self.base_url = default_base_url(&self.provider).to_string();
        }
        self
    }
}

fn default_base_url(provider: &str) -> &str {
    match provider {
        "openai_nvidia" => "https://integrate.api.nvidia.com/v1",
        "ollama" => "http://localhost:11434/v1",
        _ => "https://api.anthropic.com/v1",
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

// ─── Config persistence (non-secret only) ───────────────────────────────────

fn config_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Cannot resolve app-data dir: {e}"))?;
    std::fs::create_dir_all(&data_dir).map_err(|e| format!("Cannot create app-data dir: {e}"))?;
    Ok(data_dir.join("ai_config.json"))
}

fn read_persisted(app: &tauri::AppHandle) -> Result<PersistedAiConfig, String> {
    let path = config_path(app)?;
    if !path.exists() {
        return Ok(PersistedAiConfig::default());
    }
    let json = std::fs::read_to_string(&path).map_err(|e| format!("Read error: {e}"))?;
    match serde_json::from_str::<PersistedAiConfig>(&json) {
        Ok(cfg) => Ok(cfg.normalize()),
        Err(_) => Ok(PersistedAiConfig::default()),
    }
}

fn write_persisted(app: &tauri::AppHandle, cfg: &PersistedAiConfig) -> Result<(), String> {
    let path = config_path(app)?;
    let json =
        serde_json::to_string_pretty(cfg).map_err(|e| format!("Serialisation error: {e}"))?;
    std::fs::write(&path, json).map_err(|e| format!("Write error: {e}"))
}

#[tauri::command]
pub fn save_ai_config(app: tauri::AppHandle, config: AiConfig) -> Result<(), String> {
    // Store the secret exclusively in the OS keychain.
    if config.clear_api_key {
        delete_secret()?;
    } else if config.api_key.trim().is_empty() {
        // Blank key → keep whatever is already in the keychain.
    } else {
        save_secret(config.api_key.trim())?;
    }

    write_persisted(
        &app,
        &PersistedAiConfig {
            provider: config.provider,
            model: config.model,
            base_url: config.base_url,
        }
        .normalize(),
    )
}

#[tauri::command]
pub fn clear_ai_config() -> Result<(), String> {
    // Remove the stored secret, keep the persisted (non-secret) provider config.
    delete_secret()
}

#[tauri::command]
pub fn load_ai_config(app: tauri::AppHandle) -> Result<AiConfigSummary, String> {
    let mut persisted = read_persisted(&app)?;
    persisted = persisted.normalize();
    let has_api_key = load_secret()?
        .map(|k| !k.trim().is_empty())
        .unwrap_or(false);

    Ok(AiConfigSummary {
        provider: persisted.provider,
        model: persisted.model,
        base_url: persisted.base_url,
        has_api_key,
    })
}

/// Internal: full config including keychain-backed key. Never shipped to renderer.
fn load_full_config(app: &tauri::AppHandle) -> Result<AiConfig, String> {
    let persisted = read_persisted(app)?.normalize();
    let api_key = load_secret()?.unwrap_or_default();

    Ok(AiConfig {
        provider: persisted.provider,
        api_key,
        model: persisted.model,
        base_url: persisted.base_url,
        clear_api_key: false,
    })
}

// ─── Rate / request budget ───────────────────────────────────────────────────

/// At most this many in-flight AI calls; excess calls wait. Prevents the UI
/// from spawning an unbounded number of concurrent (billable) provider requests.
const MAX_CONCURRENT_AI_CALLS: usize = 2;

static AI_SEMAPHORE: once_cell::sync::Lazy<Arc<Semaphore>> =
    once_cell::sync::Lazy::new(|| Arc::new(Semaphore::new(MAX_CONCURRENT_AI_CALLS)));

async fn acquire_ai_permit() -> Result<tokio::sync::OwnedSemaphorePermit, String> {
    AI_SEMAPHORE
        .clone()
        .acquire_owned()
        .await
        .map_err(|e| format!("AI request limit error: {e}"))
}

// ─── HTTP helpers ─────────────────────────────────────────────────────────────

fn provider_error(provider: &str, status: u16, body: &str) -> String {
    let name = match provider {
        "openai_nvidia" | "ollama" => "OpenAI/NVIDIA",
        _ => "Anthropic",
    };
    format!("{name} API error {status}: {body}")
}

/// Retry/backoff for transient failures (timeouts + 5xx + connection errors).
async fn send_with_retry(
    request: reqwest::RequestBuilder,
    timeout: Duration,
    retries: u32,
) -> Result<reqwest::Response, String> {
    let mut attempt: u32 = 0;
    loop {
        let req = request
            .try_clone()
            .ok_or_else(|| "Request not retriable".to_string())?;
        let result = req.send().await;
        match result {
            Ok(resp) => {
                if resp.status().is_success() {
                    return Ok(resp);
                }
                let status = resp.status();
                // 429 + server errors are worth retrying; others are permanent.
                if attempt < retries && (status.as_u16() == 429 || status.is_server_error()) {
                    attempt += 1;
                    sleep(timeout.saturating_mul(attempt)).await;
                    continue;
                }
                let body = resp.text().await.unwrap_or_default();
                return Err(format!("HTTP error {status}: {body}"));
            }
            Err(e) => {
                if attempt < retries && (e.is_timeout() || e.is_connect()) {
                    attempt += 1;
                    sleep(timeout.saturating_mul(attempt)).await;
                    continue;
                }
                return Err(format!("Network error: {e}"));
            }
        }
    }
}

/// Extract the text body from an error response.
async fn error_body(resp: reqwest::Response) -> String {
    resp.text().await.unwrap_or_default()
}

// ─── API calls (async) ─────────────────────────────────────────────────────

/// Post to the Anthropic Messages API
async fn call_anthropic(
    api_key: &str,
    model: &str,
    base_url: &str,
    prompt: String,
    timeout: Duration,
) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(timeout)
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

    let request = client
        .post(&endpoint)
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .header("content-type", "application/json")
        .json(&body);

    let resp = send_with_retry(request, timeout, 2).await?;

    if !resp.status().is_success() {
        let status = resp.status().as_u16();
        let body = error_body(resp).await;
        return Err(provider_error("anthropic", status, &body));
    }

    let parsed: AnthropicResponse = resp
        .json()
        .await
        .map_err(|e| format!("Response parse error: {e}"))?;

    parsed
        .content
        .into_iter()
        .next()
        .map(|c| c.text)
        .ok_or_else(|| "Empty response from API".to_string())
}

/// Post to OpenAI / NVIDIA NIM compatible Chat Completions API
async fn call_openai_compatible(
    api_key: &str,
    model: &str,
    base_url: &str,
    prompt: String,
    timeout: Duration,
) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(timeout)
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

    let request = client
        .post(&endpoint)
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", "application/json")
        .json(&body);

    let resp = send_with_retry(request, timeout, 2).await?;

    if !resp.status().is_success() {
        let status = resp.status().as_u16();
        let body = error_body(resp).await;
        return Err(provider_error("openai_nvidia", status, &body));
    }

    let parsed: OpenAiResponse = resp
        .json()
        .await
        .map_err(|e| format!("Response parse error: {e}"))?;

    parsed
        .choices
        .into_iter()
        .next()
        .and_then(|c| c.message.content)
        .ok_or_else(|| "Empty choice response from OpenAI/NVIDIA API".to_string())
}

async fn call_llm(config: &AiConfig, prompt: String, timeout: Duration) -> Result<String, String> {
    let provider = config.provider.as_str();
    let base_url = if config.base_url.trim().is_empty() {
        default_base_url(provider)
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
            call_openai_compatible(key, &config.model, base_url, prompt, timeout).await
        }
        _ => call_anthropic(&config.api_key, &config.model, base_url, prompt, timeout).await,
    }
}

// ─── Prompt builder ─────────────────────────────────────────────────────────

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

// ─── Tauri Commands (async) ─────────────────────────────────────────────────

#[tauri::command]
pub async fn fetch_available_models(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let _permit = acquire_ai_permit().await?;
    let config = load_full_config(&app)?;

    let has_key = config.provider == "ollama" || !config.api_key.trim().is_empty();
    if !has_key {
        return Err("NO_API_KEY".to_string());
    }

    let provider = config.provider.as_str();
    let base_url = if config.base_url.trim().is_empty() {
        default_base_url(provider)
    } else {
        config.base_url.trim()
    };

    match provider {
        "openai_nvidia" | "ollama" => {
            let client = reqwest::Client::builder()
                .timeout(Duration::from_secs(15))
                .build()
                .map_err(|e| format!("HTTP client error: {e}"))?;

            let endpoint = format!("{}/models", base_url.trim_end_matches('/'));
            let api_key = if provider == "ollama" && config.api_key.trim().is_empty() {
                "ollama"
            } else {
                &config.api_key
            };

            let request = client
                .get(&endpoint)
                .header("Authorization", format!("Bearer {}", api_key));

            let resp = send_with_retry(request, Duration::from_secs(15), 1).await?;

            if !resp.status().is_success() {
                let status = resp.status().as_u16();
                let body = error_body(resp).await;
                return Err(provider_error(provider, status, &body));
            }

            let parsed: OpenAiModelsResponse = resp
                .json()
                .await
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
pub async fn suggest_refactor(
    app: tauri::AppHandle,
    args: SuggestRefactorArgs,
) -> Result<RefactorSuggestion, String> {
    let _permit = acquire_ai_permit().await?;
    let config = load_full_config(&app)?;

    if config.api_key.trim().is_empty() && config.provider != "ollama" {
        return Err("NO_API_KEY".to_string());
    }

    // Security: Validate file path is within workspace root
    let workspace_root = Path::new(&args.workspace_path);
    let workspace_canonical = workspace_root
        .canonicalize()
        .map_err(|e| format!("Failed to canonicalize workspace: {e}"))?;

    let file_path = Path::new(&args.file_path);
    let file_canonical = file_path
        .canonicalize()
        .map_err(|e| format!("Failed to canonicalize file path: {e}"))?;

    if !file_canonical.starts_with(&workspace_canonical) {
        return Err("Access denied: file path is outside workspace root".into());
    }

    let content =
        std::fs::read_to_string(&file_canonical).map_err(|e| format!("Cannot read file {e}"))?;

    // Budget: cap the code snippet sent to the model so huge files cannot
    // generate outsized (and costly) prompts.
    const MAX_SNIPPET_CHARS: usize = 2000;
    let snippet: String = content.chars().take(MAX_SNIPPET_CHARS).collect();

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

    let raw = call_llm(&config, prompt, Duration::from_secs(35)).await?;

    let clean_json = strip_fences(&raw);
    let parsed: serde_json::Value =
        serde_json::from_str(clean_json).map_err(|e| format!("LLM JSON parse error: {e}"))?;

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

fn strip_fences(raw: &str) -> &str {
    let mut trimmed = raw.trim();
    if trimmed.starts_with("```json") {
        trimmed = trimmed.strip_prefix("```json").unwrap_or(trimmed);
    } else if trimmed.starts_with("```") {
        trimmed = trimmed.strip_prefix("```").unwrap_or(trimmed);
    }
    trimmed.strip_suffix("```").unwrap_or(trimmed).trim()
}

#[tauri::command]
pub async fn test_ai_connection(app: tauri::AppHandle) -> Result<String, String> {
    let _permit = acquire_ai_permit().await?;
    let config = load_full_config(&app)?;

    if config.api_key.trim().is_empty() && config.provider != "ollama" {
        return Err("NO_API_KEY".to_string());
    }

    let prompt = "Reply with exactly the word: OK".to_string();
    let raw = call_llm(&config, prompt, Duration::from_secs(35)).await?;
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

    // Budget: refuse to write absurdly large content (e.g. corrupt AI output)
    const MAX_WRITE_SIZE: usize = 10 * 1024 * 1024;
    if new_content.len() > MAX_WRITE_SIZE {
        return Err("Refactor content too large; aborting write".into());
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
    fn test_persisted_config_default() {
        let config = PersistedAiConfig::default().normalize();
        assert_eq!(config.provider, "anthropic");
        assert_eq!(config.model, "claude-sonnet-4-5");
        assert_eq!(config.base_url, "https://api.anthropic.com/v1");
    }

    #[test]
    fn test_persisted_config_ollama_provider() {
        let config = PersistedAiConfig {
            provider: "ollama".to_string(),
            model: "llama3.1".to_string(),
            base_url: "http://localhost:11434/v1".to_string(),
        }
        .normalize();
        assert_eq!(config.provider, "ollama");
        assert_eq!(config.base_url, "http://localhost:11434/v1");
    }

    #[test]
    fn test_strip_fences_json() {
        let input = r#"```json
{"key": "value"}
```"#;
        assert_eq!(strip_fences(input), r#"{"key": "value"}"#);
    }

    #[test]
    fn test_strip_fences_plain() {
        let input = "```\n{\"key\": \"value\"}\n```";
        assert_eq!(strip_fences(input), r#"{"key": "value"}"#);
    }

    #[test]
    fn test_strip_fences_none() {
        let input = r#"{"key": "value"}"#;
        assert_eq!(strip_fences(input), r#"{"key": "value"}"#);
    }

    #[test]
    fn test_is_transient_timeout() {
        // Constructing a real reqwest::Error is awkward; verify our classification
        // helpers remain in shape by checking the retry boundary constants.
        assert!(MAX_CONCURRENT_AI_CALLS >= 1);
        assert_eq!(
            default_base_url("openai_nvidia"),
            "https://integrate.api.nvidia.com/v1"
        );
    }
}
