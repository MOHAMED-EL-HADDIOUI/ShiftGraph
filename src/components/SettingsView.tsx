import React, { useState, useEffect } from "react";
import { useMigration } from "../contexts/MigrationContext";
import { useAI } from "../hooks/useAI";
import {
  Sliders,
  Plus,
  CheckCircle2,
  Lock,
  Sparkles,
  Loader2,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Palette,
  Server,
} from "lucide-react";
import { PageHeader } from "./PageHeader";

export const SettingsView: React.FC = () => {
  const { rules, toggleRule, addRule, theme, toggleTheme } = useMigration();
  const {
    hasAiKey,
    aiProvider,
    aiModel,
    baseUrl,
    aiTestStatus,
    aiTestMessage,
    saveAiConfig,
    clearAiConfig,
    testAiConnection,
  } = useAI();

  // AI config form state
  const [localProvider, setLocalProvider] = useState(aiProvider);
  const [localApiKey, setLocalApiKey] = useState("");
  const [localModel, setLocalModel] = useState(aiModel);
  const [localBaseUrl, setLocalBaseUrl] = useState(baseUrl);
  const [showKey, setShowKey] = useState(false);
  const [aiSaveStatus, setAiSaveStatus] = useState<"idle" | "saved">("idle");
  const [aiSaveError, setAiSaveError] = useState("");

  // Sync context → local when context loads
  useEffect(() => {
    setLocalProvider(aiProvider);
    setLocalModel(aiModel);
    setLocalBaseUrl(baseUrl);
  }, [aiProvider, aiModel, baseUrl]);

  // Default models per provider
  const handleProviderChange = (newProvider: string) => {
    setLocalProvider(newProvider);
    if (newProvider === "openai_nvidia") {
      setLocalModel("meta/llama-3.3-70b-instruct");
      setLocalBaseUrl("https://integrate.api.nvidia.com/v1");
    } else if (newProvider === "ollama") {
      setLocalModel("llama3.1");
      setLocalBaseUrl("http://localhost:11434/v1");
    } else {
      setLocalModel("claude-sonnet-4-5");
      setLocalBaseUrl("https://api.anthropic.com/v1");
    }
  };

  const handleSaveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiSaveError("");
    try {
      await saveAiConfig(localProvider, localApiKey.trim(), localModel, localBaseUrl.trim());
      setAiSaveStatus("saved");
      setTimeout(() => setAiSaveStatus("idle"), 3000);
    } catch (err: unknown) {
      setAiSaveError(String(err));
    }
  };

  // Add rule form state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [legacyPattern, setLegacyPattern] = useState("");
  const [targetPattern, setTargetPattern] = useState("");
  const [extensionsInput, setExtensionsInput] = useState(".js, .ts, .jsx, .tsx");
  const [formSuccess, setFormSuccess] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !legacyPattern.trim() || !targetPattern.trim()) return;

    const extensions = extensionsInput
      .split(",")
      .map((ext) => ext.trim())
      .filter((ext) => ext.startsWith("."));

    addRule({
      name: name.trim(),
      description: description.trim(),
      legacyPattern: legacyPattern.trim(),
      targetPattern: targetPattern.trim(),
      extensions: extensions.length > 0 ? extensions : [".js", ".ts", ".jsx", ".tsx"],
    });

    setName("");
    setDescription("");
    setLegacyPattern("");
    setTargetPattern("");
    setExtensionsInput(".js, .ts, .jsx, .tsx");
    setFormSuccess(true);
    setTimeout(() => setFormSuccess(false), 3000);
  };

  return (
    <div className="flex-1 p-8 overflow-y-auto bg-slate-900/10 select-none space-y-6">
      <PageHeader
        title="Settings"
        description="Configure theme preferences, AI engine providers (Anthropic / NVIDIA OpenAI), and scanner rules."
      />

      {/* ── Theme Preference Section ──────────────────────────────────── */}
      <div className="glass-panel border border-slate-800/80 rounded-2xl p-6">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-1.5 rounded-lg bg-indigo-950/60 text-indigo-400">
            <Palette className="w-4 h-4" />
          </div>
          <h2 className="text-sm font-bold text-white">Appearance & Theme</h2>
        </div>
        <p className="text-[11px] text-slate-400 mb-4">
          Select your preferred application interface color mode.
        </p>

        <div className="grid grid-cols-2 gap-4 max-w-md">
          <button
            type="button"
            onClick={() => theme !== "dark" && toggleTheme()}
            className={`p-4 rounded-xl border flex items-center justify-between transition cursor-pointer ${
              theme === "dark"
                ? "bg-indigo-600/15 border-indigo-500 text-white"
                : "bg-slate-950/40 border-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            <div className="flex items-center gap-3">
              <Moon className="w-5 h-5 text-indigo-400" />
              <div className="text-left">
                <span className="text-xs font-bold block">Dark Mode</span>
                <span className="text-[10px] text-slate-400">Default dark slate UI</span>
              </div>
            </div>
            {theme === "dark" && <CheckCircle2 className="w-4 h-4 text-indigo-400" />}
          </button>

          <button
            type="button"
            onClick={() => theme !== "light" && toggleTheme()}
            className={`p-4 rounded-xl border flex items-center justify-between transition cursor-pointer ${
              theme === "light"
                ? "bg-indigo-600/15 border-indigo-500 text-white"
                : "bg-slate-950/40 border-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            <div className="flex items-center gap-3">
              <Sun className="w-5 h-5 text-amber-400" />
              <div className="text-left">
                <span className="text-xs font-bold block">Light Mode</span>
                <span className="text-[10px] text-slate-400">High contrast light UI</span>
              </div>
            </div>
            {theme === "light" && <CheckCircle2 className="w-4 h-4 text-indigo-400" />}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        {/* Rules Config List */}
        <div className="xl:col-span-2 space-y-6">
          <div className="glass-panel border border-slate-800/80 rounded-2xl p-6">
            <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-indigo-400" />
              Migration Scanner Rules
            </h3>

            <div className="space-y-4">
              {rules.map((rule) => (
                <div
                  key={rule.id}
                  className={`p-4 border rounded-xl flex items-start justify-between gap-4 transition duration-200 ${
                    rule.enabled
                      ? "bg-slate-950/40 border-slate-800"
                      : "bg-slate-950/10 border-slate-900/50 opacity-60"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-200">{rule.name}</h4>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {rule.extensions.join(", ")}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 leading-normal">{rule.description}</p>
                    <div className="flex gap-4 mt-2 text-[10px] font-mono text-slate-400 bg-slate-950/50 px-2 py-1.5 rounded border border-slate-900">
                      <div>
                        <span className="text-rose-400/80">Legacy:</span> {rule.legacyPattern}
                      </div>
                      <div>
                        <span className="text-emerald-400/80">Target:</span> {rule.targetPattern}
                      </div>
                    </div>
                  </div>

                  <label className="relative inline-flex items-center cursor-pointer mt-1">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={() => toggleRule(rule.id)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Add Custom Rule Form */}
        <div className="glass-panel border border-slate-800/80 rounded-2xl p-6 h-fit">
          <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
            <Lock className="w-4 h-4 text-indigo-400" />
            Add Custom Rule
          </h3>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Rule Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Axios to Fetch"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 transition duration-200"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary of legacy replacement"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 transition duration-200"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Target File Extensions
              </label>
              <input
                type="text"
                value={extensionsInput}
                onChange={(e) => setExtensionsInput(e.target.value)}
                placeholder=".js, .ts, .jsx, .tsx"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 transition duration-200 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Legacy Match Pattern (Regex)
              </label>
              <input
                type="text"
                value={legacyPattern}
                onChange={(e) => setLegacyPattern(e.target.value)}
                placeholder="e.g. import axios from"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 transition duration-200 font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                Target Modern Pattern (Regex)
              </label>
              <input
                type="text"
                value={targetPattern}
                onChange={(e) => setTargetPattern(e.target.value)}
                placeholder="e.g. fetch\("
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 transition duration-200 font-mono"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg py-2.5 text-xs font-semibold cursor-pointer transition duration-200 mt-2 flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Rule
            </button>

            {formSuccess && (
              <div className="bg-emerald-950/20 border border-emerald-800/40 rounded-lg p-2.5 flex items-center gap-2 text-emerald-400 text-xs mt-3">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                Rule added and codebase rescanned!
              </div>
            )}
          </form>
        </div>
      </div>

      {/* ── AI Refactoring Configuration Section ──────────────────────── */}
      <div className="bg-slate-900/60 border border-slate-800/60 rounded-2xl p-6 backdrop-blur-sm">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-1.5 rounded-lg bg-indigo-950/60">
            <Sparkles className="w-4 h-4 text-indigo-400" />
          </div>
          <h2 className="text-sm font-bold text-white">AI Refactoring Engine</h2>
        </div>
        <p className="text-[11px] text-slate-400 mb-5">
          Connect your API key to unlock automated AI refactoring suggestions. Supports Anthropic
          Native API as well as OpenAI API compatible endpoints like NVIDIA NIM, vLLM, and Ollama.
        </p>

        <form onSubmit={handleSaveAi} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Provider Selector */}
            <div>
              <label className="block text-[10px] font-semibold text-slate-400 mb-1.5 uppercase tracking-wider flex items-center gap-1">
                <Server className="w-3 h-3 text-indigo-400" /> API Provider / Protocol
              </label>
              <select
                value={localProvider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="w-full bg-slate-800/60 border border-slate-700/50 rounded-lg py-2 px-3 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="anthropic">Anthropic Native API (Claude)</option>
                <option value="openai_nvidia">NVIDIA NIM / OpenAI Compatible API</option>
                <option value="ollama">Ollama (Local LLM)</option>
              </select>
            </div>

            {/* Model Selector */}
            <div>
              <label className="block text-[10px] font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                Model Choice
              </label>
              {localProvider === "openai_nvidia" ? (
                <select
                  value={localModel}
                  onChange={(e) => setLocalModel(e.target.value)}
                  className="w-full bg-slate-800/60 border border-slate-700/50 rounded-lg py-2 px-3 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                >
                  <option value="meta/llama-3.3-70b-instruct">
                    NVIDIA NIM — Llama 3.3 70B Instruct
                  </option>
                  <option value="nvidia/llama-3.1-nemotron-70b-instruct">
                    NVIDIA NIM — Nemotron 70B Instruct
                  </option>
                  <option value="mistralai/mistral-large-2411">
                    NVIDIA NIM — Mistral Large 2411
                  </option>
                  <option value="deepseek-ai/deepseek-r1">NVIDIA NIM — DeepSeek R1</option>
                </select>
              ) : localProvider === "ollama" ? (
                <select
                  value={localModel}
                  onChange={(e) => setLocalModel(e.target.value)}
                  className="w-full bg-slate-800/60 border border-slate-700/50 rounded-lg py-2 px-3 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                >
                  <option value="llama3.1">Llama 3.1</option>
                  <option value="llama3.2">Llama 3.2</option>
                  <option value="codellama">Code Llama</option>
                  <option value="deepseek-coder">DeepSeek Coder</option>
                  <option value="mistral">Mistral</option>
                </select>
              ) : (
                <select
                  value={localModel}
                  onChange={(e) => setLocalModel(e.target.value)}
                  className="w-full bg-slate-800/60 border border-slate-700/50 rounded-lg py-2 px-3 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                >
                  <option value="claude-sonnet-4-5">Claude Sonnet 4.5 (balanced)</option>
                  <option value="claude-haiku-4-5">Claude Haiku 4.5 (fast &amp; cheap)</option>
                  <option value="claude-opus-4-5">Claude Opus 4.5 (most capable)</option>
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* API Key */}
            <div>
              <label className="block text-[10px] font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                API Key / Auth Token
              </label>
              <div className="relative">
                <input
                  type={showKey ? "text" : "password"}
                  value={localApiKey}
                  onChange={(e) => setLocalApiKey(e.target.value)}
                  placeholder={
                    localProvider === "ollama"
                      ? "No key needed for local Ollama"
                      : hasAiKey
                        ? "Key stored in OS keychain — leave blank to keep"
                        : localProvider === "openai_nvidia"
                          ? "nvapi-…"
                          : "sk-ant-…"
                  }
                  className="w-full bg-slate-800/60 border border-slate-700/50 rounded-lg py-2 px-3 pr-9 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-300 transition"
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                >
                  {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Base Endpoint URL */}
            <div>
              <label className="block text-[10px] font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                API Base URL
              </label>
              <input
                type="text"
                value={localBaseUrl}
                onChange={(e) => setLocalBaseUrl(e.target.value)}
                placeholder={
                  localProvider === "ollama"
                    ? "http://localhost:11434/v1"
                    : localProvider === "openai_nvidia"
                      ? "https://integrate.api.nvidia.com/v1"
                      : "https://api.anthropic.com/v1"
                }
                className="w-full bg-slate-800/60 border border-slate-700/50 rounded-lg py-2 px-3 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
            >
              {aiSaveStatus === "saved" ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Saved!
                </>
              ) : (
                "Save Configuration"
              )}
            </button>

            <button
              type="button"
              onClick={testAiConnection}
              disabled={aiTestStatus === "testing"}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 text-xs transition disabled:opacity-50"
            >
              {aiTestStatus === "testing" ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Testing…
                </>
              ) : (
                "Test Connection"
              )}
            </button>

            {hasAiKey && (
              <button
                type="button"
                onClick={async () => {
                  await clearAiConfig();
                  setLocalApiKey("");
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-950/40 border border-rose-800/40 text-rose-300 hover:bg-rose-900/40 text-xs transition"
              >
                <Lock className="w-3.5 h-3.5" /> Remove Key
              </button>
            )}
          </div>

          {aiSaveError && (
            <div className="flex items-center gap-2 text-[11px] text-rose-400 bg-rose-950/20 border border-rose-800/30 rounded-lg p-2.5">
              <span className="flex-shrink-0">✕</span>
              Save failed: {aiSaveError}
            </div>
          )}

          {/* Test result */}
          {aiTestStatus === "ok" && (
            <div className="flex items-center gap-2 text-[11px] text-emerald-400 bg-emerald-950/20 border border-emerald-800/30 rounded-lg p-2.5">
              <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
              Connection successful — API responded:{" "}
              <span className="font-mono ml-1">{aiTestMessage}</span>
            </div>
          )}
          {aiTestStatus === "error" && (
            <div className="flex items-center gap-2 text-[11px] text-rose-400 bg-rose-950/20 border border-rose-800/30 rounded-lg p-2.5">
              <span className="flex-shrink-0">✕</span>
              {aiTestMessage}
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
