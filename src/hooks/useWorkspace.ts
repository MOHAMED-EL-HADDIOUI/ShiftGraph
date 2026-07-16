import { useMigration } from "../contexts/MigrationContext";

export function useWorkspace() {
  const ctx = useMigration();
  return {
    activeWorkspace: ctx.activeWorkspace,
    projectName: ctx.projectName,
    scanning: ctx.scanning,
    scanStep: ctx.scanStep,
    error: ctx.error,
    scanResult: ctx.scanResult,
    selectWorkspace: ctx.selectWorkspace,
    scanWorkspace: ctx.scanWorkspace,
    setCurrentView: ctx.setCurrentView,
  };
}
