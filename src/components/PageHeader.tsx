import React from "react";
import { Activity } from "lucide-react";

interface PageHeaderProps {
  title: string;
  description: string;
  children?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, children }) => {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 select-none">
      <div className="flex items-center gap-4">
        {/* ShiftGraph Brand Logo */}
        <div className="flex items-center gap-2.5 bg-slate-950/80 px-3 py-2 rounded-xl border border-slate-800/80 shadow-sm flex-shrink-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center shadow-md shadow-indigo-500/20">
            <Activity className="w-4 h-4 text-white" />
          </div>
          <span className="text-sm font-black bg-gradient-to-r from-white via-slate-200 to-indigo-300 bg-clip-text text-transparent tracking-tight">
            ShiftGraph
          </span>
        </div>

        <div className="h-8 w-px bg-slate-800/80 hidden sm:block" />

        {/* Page Name & Subtitle */}
        <div>
          <h2 className="text-xl font-extrabold text-white tracking-tight flex items-center gap-2">
            {title}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {description}
          </p>
        </div>
      </div>

      {children && <div className="flex items-center gap-3">{children}</div>}
    </div>
  );
};
