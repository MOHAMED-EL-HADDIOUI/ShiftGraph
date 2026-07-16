import { useMigration } from "../contexts/MigrationContext";

export function useGraph() {
  const ctx = useMigration();
  return {
    scanResult: ctx.scanResult,
    activeWorkspace: ctx.activeWorkspace,
    setCurrentView: ctx.setCurrentView,
    selectedFilePath: ctx.selectedFilePath,
    selectedFileContent: ctx.selectedFileContent,
    selectedFileLoading: ctx.selectedFileLoading,
    setSelectedFilePath: ctx.setSelectedFilePath,
    loadSelectedFileContent: ctx.loadSelectedFileContent,
  };
}
