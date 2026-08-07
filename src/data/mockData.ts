import { ScannedFile, GitInfo, ProgressSnapshot } from "../types";

export const MOCK_SCANNED_FILES: Omit<
  ScannedFile,
  "incomingDeps" | "outgoingDeps" | "priorityScore" | "incomingList" | "outgoingList"
>[] = [
  {
    path: "src/components/LegacyTable.jsx",
    name: "LegacyTable.jsx",
    size: 15420,
    status: "Legacy",
    violations: ["class-components", "inline-styles"],
  },
  {
    path: "src/components/Header.tsx",
    name: "Header.tsx",
    size: 4210,
    status: "Modern",
    violations: [],
  },
  {
    path: "src/utils/oldHttp.js",
    name: "oldHttp.js",
    size: 8900,
    status: "Legacy",
    violations: ["axios-http"],
  },
  {
    path: "src/index.js",
    name: "index.js",
    size: 2150,
    status: "Legacy",
    violations: ["react-dom-render"],
  },
  {
    path: "src/components/UserProfile.jsx",
    name: "UserProfile.jsx",
    size: 24500,
    status: "In-Progress",
    violations: ["class-components"],
  },
  {
    path: "src/pages/Dashboard.tsx",
    name: "Dashboard.tsx",
    size: 32100,
    status: "In-Progress",
    violations: ["inline-styles"],
  },
  {
    path: "src/App.tsx",
    name: "App.tsx",
    size: 5120,
    status: "Modern",
    violations: [],
  },
  {
    path: "src/contexts/AuthContext.tsx",
    name: "AuthContext.tsx",
    size: 12050,
    status: "Modern",
    violations: [],
  },
];

export const MOCK_CONNECTIONS: Record<string, { outgoing: string[]; incoming: string[] }> = {
  "src/index.js": { outgoing: ["src/App.tsx"], incoming: [] },
  "src/App.tsx": { outgoing: ["src/pages/Dashboard.tsx"], incoming: ["src/index.js"] },
  "src/pages/Dashboard.tsx": { outgoing: ["src/components/Header.tsx"], incoming: ["src/App.tsx"] },
  "src/components/Header.tsx": {
    outgoing: [],
    incoming: ["src/pages/Dashboard.tsx", "src/components/LegacyTable.jsx"],
  },
  "src/components/UserProfile.jsx": { outgoing: ["src/utils/oldHttp.js"], incoming: [] },
  "src/utils/oldHttp.js": { outgoing: [], incoming: ["src/components/UserProfile.jsx"] },
  "src/components/LegacyTable.jsx": { outgoing: ["src/components/Header.tsx"], incoming: [] },
  "src/contexts/AuthContext.tsx": { outgoing: [], incoming: [] },
};

export const MOCK_GIT_INFO: GitInfo = {
  branch: "main",
  isGitRepo: true,
  commits: [
    {
      hash: "a1b2c3d",
      author: "Dev Lead",
      date: "2026-06-28T18:30:00Z",
      message: "refactor(components): migrate Header to TypeScript",
    },
    {
      hash: "e4f5g6h",
      author: "Sarah Code",
      date: "2026-06-27T14:20:00Z",
      message: "feat(auth): add AuthContext provider",
    },
    {
      hash: "i7j8k9l",
      author: "Dev Lead",
      date: "2026-06-25T11:15:00Z",
      message: "chore: update dependencies and build scripts",
    },
    {
      hash: "m0n1o2p",
      author: "Alex Chen",
      date: "2026-06-22T09:45:00Z",
      message: "fix(http): centralize API endpoints",
    },
    {
      hash: "q3r4s5t",
      author: "Sarah Code",
      date: "2026-06-20T16:00:00Z",
      message: "initial commit",
    },
  ],
};

export const MOCK_FILE_CONTENTS: Record<string, string> = {
  "src/components/LegacyTable.jsx": `import React from 'react';\nimport axios from 'axios';\n\nclass LegacyTable extends React.Component {\n  constructor(props) {\n    super(props);\n    this.state = { data: [] };\n  }\n\n  componentDidMount() {\n    axios.get('/api/users')\n      .then(res => this.setState({ data: res.data }));\n  }\n\n  render() {\n    return (\n      <div style={{ padding: '20px', backgroundColor: '#fff' }}>\n        <h2 style={{ fontSize: '18px', color: '#333' }}>User Records</h2>\n        <table>\n          <tbody>\n            {this.state.data.map(item => (\n              <tr key={item.id}><td>{item.name}</td></tr>\n            ))}\n          </tbody>\n        </table>\n      </div>\n    );\n  }\n}\n\nexport default LegacyTable;`,
  "src/components/Header.tsx": `import React from 'react';\nimport { Link } from 'react-router-dom';\n\ninterface HeaderProps {\n  title: string;\n}\n\nexport const Header: React.FC<HeaderProps> = ({ title }) => {\n  return (\n    <header className="flex items-center justify-between p-4 bg-slate-900 border-b border-slate-800">\n      <h1 className="text-xl font-semibold text-white">{title}</h1>\n      <nav>\n        <Link to="/dashboard" className="text-indigo-400 hover:text-indigo-300">Dashboard</Link>\n      </nav>\n    </header>\n  );\n};`,
  "src/utils/oldHttp.js": `import axios from 'axios';\n\n// Raw un-wrapped Axios config\nexport const get = (url) => {\n  return axios.get(url);\n};\n\nexport const post = (url, data) => {\n  return axios.post(url, data);\n};`,
  "src/index.js": `import React from 'react';\nimport ReactDOM from 'react-dom';\nimport App from './App';\n\nReactDOM.render(\n  <React.StrictMode>\n    <App />\n  </React.StrictMode>,\n  document.getElementById('root')\n);`,
  "src/components/UserProfile.jsx": `import React, { useState, useEffect } from 'react';\nimport { fetchUser } from '../utils/http';\n\n// Mixed File: Uses hooks but also has a class component inside it!\nclass UserDetailsPanel extends React.Component {\n  render() {\n    return <div>Details: {this.props.user.details}</div>;\n  }\n}\n\nexport function UserProfile({ userId }) {\n  const [user, setUser] = useState(null);\n\n  useEffect(() => {\n    fetchUser(userId).then(data => setUser(data));\n  }, [userId]);\n\n  if (!user) return <div>Loading...</div>;\n\n  return (\n    <div className="p-6 border rounded-lg bg-slate-800">\n      <h3>{user.name}</h3>\n      <UserDetailsPanel user={user} />\n    </div>\n  );\n}`,
  "src/pages/Dashboard.tsx": `import React from 'react';\nimport { Header } from '../components/Header';\n\n// In-Progress component: Modern React but uses inline CSS styles\nexport const Dashboard = () => {\n  return (\n    <div className="min-h-screen bg-slate-950 text-slate-100">\n      <Header title="System Dashboard" />\n      <main style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>\n        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>\n          <div className="p-4 bg-slate-900 rounded-lg border border-slate-800">\n            <h4>Database Status</h4>\n            <p className="text-emerald-400">Connected</p>\n          </div>\n          <div className="p-4 bg-slate-900 rounded-lg border border-slate-800">\n            <h4>Pending Tasks</h4>\n            <p className="text-amber-400">12 Files Left</p>\n          </div>\n        </div>\n      </main>\n    </div>\n  );\n};`,
  "src/App.tsx": `import React from 'react';\nimport { Dashboard } from './pages/Dashboard';\n\nexport default function App() {\n  return <Dashboard />;\n}`,
  "src/contexts/AuthContext.tsx": `import React, { createContext, useContext, useState } from 'react';\n\nconst AuthContext = createContext(undefined);\n\nexport const AuthProvider = ({ children }) => {\n  const [user, setUser] = useState(null);\n  return (\n    <AuthContext.Provider value={{ user, setUser }}>\n      {children}\n    </AuthContext.Provider>\n  );\n}`,
};

export const MOCK_WORKSPACE_PATHS = [
  "C:/Users/developer/projects/legacy-crm-app",
  "C:/Users/developer/projects/old-dashboard",
  "/Users/dev/repos/react-15-ecom",
];

export const MOCK_PROGRESS_HISTORY: ProgressSnapshot[] = [
  {
    timestamp: "Jun 01",
    totalFiles: 8,
    modernCount: 1,
    legacyCount: 5,
    inProgressCount: 2,
    percentage: 12,
  },
  {
    timestamp: "Jun 10",
    totalFiles: 8,
    modernCount: 2,
    legacyCount: 4,
    inProgressCount: 2,
    percentage: 25,
  },
  {
    timestamp: "Jun 18",
    totalFiles: 8,
    modernCount: 3,
    legacyCount: 3,
    inProgressCount: 2,
    percentage: 37,
  },
  {
    timestamp: "Jun 25",
    totalFiles: 8,
    modernCount: 4,
    legacyCount: 2,
    inProgressCount: 2,
    percentage: 50,
  },
];
