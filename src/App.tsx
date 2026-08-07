import React from "react";
import { MigrationProvider, useMigration } from "./contexts/MigrationContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Sidebar } from "./components/Sidebar";
import { WorkspacesView } from "./components/WorkspacesView";
import { DashboardView } from "./components/DashboardView";
import { FileExplorerView } from "./components/FileExplorerView";
import { SettingsView } from "./components/SettingsView";
import { ReportsView } from "./components/ReportsView";
import { DependencyGraphView } from "./components/DependencyGraphView";
import { CommandPalette } from "./components/CommandPalette";

const AppContent: React.FC = () => {
  const { currentView, theme } = useMigration();

  const renderView = () => {
    switch (currentView) {
      case "workspaces":
        return <WorkspacesView />;
      case "dashboard":
        return <DashboardView />;
      case "explorer":
        return <FileExplorerView />;
      case "graph":
        return <DependencyGraphView />;
      case "reports":
        return <ReportsView />;
      case "settings":
        return <SettingsView />;
      default:
        return <WorkspacesView />;
    }
  };

  return (
    <div
      className={`flex h-screen w-screen overflow-hidden font-sans antialiased transition-colors duration-200 ${
        theme === "light" ? "bg-slate-100 text-slate-900" : "bg-slate-950 text-slate-100"
      }`}
    >
      {/* Global Command Palette Modal */}
      <CommandPalette />

      {/* Sidebar Panel */}
      <Sidebar />

      {/* Main Panel Content */}
      <main
        className={`flex-1 flex flex-col min-w-0 overflow-hidden ${
          theme === "light" ? "bg-slate-200/40" : "bg-slate-900/20"
        }`}
      >
        {renderView()}
      </main>
    </div>
  );
};

export default function App() {
  return (
    <MigrationProvider>
      <ErrorBoundary>
        <AppContent />
      </ErrorBoundary>
    </MigrationProvider>
  );
}
