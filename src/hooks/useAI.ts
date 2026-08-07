import { useMigration } from "../contexts/MigrationContext";

export function useAI() {
  const ctx = useMigration();
  return {
    apiKey: ctx.apiKey,
    hasAiKey: ctx.hasAiKey,
    aiProvider: ctx.aiProvider,
    aiModel: ctx.aiModel,
    baseUrl: ctx.baseUrl,
    aiTestStatus: ctx.aiTestStatus,
    aiTestMessage: ctx.aiTestMessage,
    saveAiConfig: ctx.saveAiConfig,
    clearAiConfig: ctx.clearAiConfig,
    testAiConnection: ctx.testAiConnection,
    fetchAvailableModels: ctx.fetchAvailableModels,
  };
}
