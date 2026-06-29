import React from "react";
import { ModernButton } from "./components/ModernButton";

export default function App() {
  return (
    <div className="app">
      <h1>Legacy CRM Application</h1>
      <ModernButton label="Click Me" onClick={() => alert("Hello!")} />
    </div>
  );
}
