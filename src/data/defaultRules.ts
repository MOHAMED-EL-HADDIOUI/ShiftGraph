import { MigrationRule } from "../types";

export const DEFAULT_RULES: MigrationRule[] = [
  {
    id: "class-components",
    name: "React Class Components",
    description:
      "Detects legacy class components and encourages refactoring to functional components.",
    legacyPattern: "class\\s+\\w+\\s+extends\\s+(React\\.)?Component",
    targetPattern: "(const|function)\\s+\\w+\\s*(\\(|:\\s*(React\\.)?FC)",
    extensions: [".jsx", ".tsx", ".js", ".ts"],
    enabled: true,
  },
  {
    id: "react-dom-render",
    name: "Legacy ReactDOM Render",
    description: "Detects legacy ReactDOM.render and encourages React 18+ createRoot.",
    legacyPattern: "ReactDOM\\.render\\(",
    targetPattern: "createRoot\\(",
    extensions: [".js", ".ts", ".jsx", ".tsx"],
    enabled: true,
  },
  {
    id: "axios-http",
    name: "Direct Axios Imports",
    description: "Encourages the use of a centralized HTTP utility wrapper rather than raw Axios.",
    legacyPattern: "import\\s+axios\\s+from\\s+['\"]axios['\"]",
    targetPattern: "import\\s+\\w+\\s+from\\s+['\"].*\\/utils\\/http['\"]",
    extensions: [".js", ".ts", ".jsx", ".tsx"],
    enabled: true,
  },
  {
    id: "inline-styles",
    name: "CSS Inline Styles",
    description:
      "Warns on inline JSX style props; suggests moving styling to Tailwind CSS or CSS Modules.",
    legacyPattern: "style\\s*=\\s*\\{\\{\\s*[a-zA-Z]+",
    targetPattern: "className\\s*=\\s*['\"]",
    extensions: [".jsx", ".tsx"],
    enabled: true,
  },
];
