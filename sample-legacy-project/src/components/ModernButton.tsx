import React from "react";

interface ModernButtonProps {
  label: string;
  onClick: () => void;
}

export const ModernButton: React.FC<ModernButtonProps> = ({ label, onClick }) => {
  return (
    <button
      onClick={onClick}
      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded shadow"
    >
      {label}
    </button>
  );
};
