**Phase 13 – Frontend Core**, because Phases 01–12 are marked DONE and Phase 13 is the first remaining TO DO item in `progress.md`. The frontend files below implement the required Phase 13 scope only: layout, Monaco editor integration, API wiring, and Zustand-based shared state, using current package versions from npm for React, Vite, Monaco, Zustand, Zod, and TypeScript.   ([npm][1])

===== FILE: client/package.json =====
{
"name": "postgresql-ide-client",
"private": true,
"version": "1.0.0",
"type": "module",
"scripts": {
"dev": "vite --host 0.0.0.0 --port 5173",
"build": "tsc -b && vite build",
"preview": "vite preview --host 0.0.0.0 --port 4173"
},
"dependencies": {
"@monaco-editor/react": "^4.7.0",
"monaco-editor": "^0.55.1",
"react": "^19.2.5",
"react-dom": "^19.2.5",
"zod": "^4.3.6",
"zustand": "^5.0.12"
},
"devDependencies": {
"@types/react": "^19.2.14",
"@types/react-dom": "^19.2.3",
"@vitejs/plugin-react": "^6.0.1",
"typescript": "^6.0.2",
"vite": "^8.0.8"
}
}
===== END FILE =====

===== FILE: client/tsconfig.json =====
{
"files": [],
"references": [
{
"path": "./tsconfig.app.json"
},
{
"path": "./tsconfig.node.json"
}
]
}
===== END FILE =====

===== FILE: client/tsconfig.app.json =====
{
"compilerOptions": {
"target": "ES2022",
"useDefineForClassFields": true,
"lib": ["ES2022", "DOM", "DOM.Iterable"],
"module": "ESNext",
"skipLibCheck": true,
"moduleResolution": "Bundler",
"allowImportingTsExtensions": false,
"resolveJsonModule": true,
"isolatedModules": true,
"moduleDetection": "force",
"noEmit": true,
"jsx": "react-jsx",
"strict": true,
"noFallthroughCasesInSwitch": true,
"types": ["vite/client"]
},
"include": ["src"]
}
===== END FILE =====

===== FILE: client/tsconfig.node.json =====
{
"compilerOptions": {
"target": "ES2023",
"lib": ["ES2023"],
"module": "ESNext",
"skipLibCheck": true,
"moduleResolution": "Bundler",
"allowSyntheticDefaultImports": true,
"resolveJsonModule": true,
"isolatedModules": true,
"moduleDetection": "force",
"noEmit": true,
"strict": true,
"types": ["node"]
},
"include": ["vite.config.ts"]
}
===== END FILE =====

===== FILE: client/vite.config.ts =====
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
plugins: [react()],
server: {
host: "0.0.0.0",
port: 5173
},
preview: {
host: "0.0.0.0",
port: 4173
}
});
===== END FILE =====

===== FILE: client/index.html =====

<!doctype html>

<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1.0"
    />
    <title>PostgreSQL IDE</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
===== END FILE =====

===== FILE: client/src/vite-env.d.ts =====
/// <reference types="vite/client" />

interface ImportMetaEnv {
readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
readonly env: ImportMetaEnv;
}
===== END FILE =====

===== FILE: client/src/main.tsx =====
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
<React.StrictMode> <App />
</React.StrictMode>
);
===== END FILE =====

===== FILE: client/src/types/api.ts =====
export type UserRole = "read-only" | "read-write";

export interface AuthUser {
username: string;
role: UserRole;
}

export interface LoginResponse {
token: string;
user: AuthUser;
}

export interface QueryResult {
statementType: string;
columns: string[];
rows: Record<string, unknown>[];
rowCount: number;
executionTimeMs: number;
truncated: boolean;
notices: string[];
planText?: string | null;
transaction?: {
active: boolean;
id?: string | null;
};
}

export interface QueryExecutionRequest {
sql: string;
}

export interface QueryExecutionResponse extends QueryResult {}

export interface HealthResponse {
status: string;
database?: string;
message?: string;
}

export interface ApiErrorPayload {
error: string;
code?: string;
}
===== END FILE =====

===== FILE: client/src/stores/authStore.ts =====
import { create } from "zustand";
import type { AuthUser } from "../types/api";

const TOKEN_STORAGE_KEY = "postgresql-ide-token";

type AuthStatus =
| "idle"
| "loading"
| "authenticated"
| "unauthenticated";

interface AuthState {
token: string | null;
user: AuthUser | null;
status: AuthStatus;
error: string | null;
bootstrapped: boolean;
initializeFromStorage: () => void;
setSession: (token: string, user: AuthUser) => void;
clearSession: () => void;
setStatus: (status: AuthStatus) => void;
setError: (error: string | null) => void;
setUser: (user: AuthUser) => void;
}

export const authStore = create<AuthState>((set) => ({
token: null,
user: null,
status: "idle",
error: null,
bootstrapped: false,
initializeFromStorage: () => {
const storedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);

```
set({
  token: storedToken,
  user: null,
  error: null,
  status: storedToken ? "loading" : "unauthenticated",
  bootstrapped: true
});
```

},
setSession: (token, user) => {
window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
set({
token,
user,
error: null,
status: "authenticated"
});
},
clearSession: () => {
window.localStorage.removeItem(TOKEN_STORAGE_KEY);
set({
token: null,
user: null,
error: null,
status: "unauthenticated"
});
},
setStatus: (status) => set({ status }),
setError: (error) => set({ error }),
setUser: (user) =>
set({
user,
status: "authenticated",
error: null
})
}));

export function getStoredToken(): string | null {
return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}
===== END FILE =====

===== FILE: client/src/stores/editorStore.ts =====
import { create } from "zustand";

export interface EditorTab {
id: string;
title: string;
content: string;
}

interface EditorState {
tabs: EditorTab[];
activeTabId: string;
selectedSql: string;
addTab: () => void;
closeTab: (tabId: string) => void;
setActiveTab: (tabId: string) => void;
updateTabContent: (tabId: string, content: string) => void;
renameTab: (tabId: string, title: string) => void;
setSelectedSql: (selectedSql: string) => void;
}

function createTab(index: number): EditorTab {
return {
id: crypto.randomUUID(),
title: `Query ${index}`,
content: "select now() as server_time;"
};
}

const initialTab = createTab(1);

export const editorStore = create<EditorState>((set, get) => ({
tabs: [initialTab],
activeTabId: initialTab.id,
selectedSql: "",
addTab: () =>
set((state) => {
const nextIndex = state.tabs.length + 1;
const nextTab = createTab(nextIndex);

```
  return {
    tabs: [...state.tabs, nextTab],
    activeTabId: nextTab.id,
    selectedSql: ""
  };
}),
```

closeTab: (tabId) =>
set((state) => {
if (state.tabs.length === 1) {
return state;
}

```
  const nextTabs = state.tabs.filter((tab) => tab.id !== tabId);
  const nextActiveTabId =
    state.activeTabId === tabId ? nextTabs[0].id : state.activeTabId;

  return {
    tabs: nextTabs,
    activeTabId: nextActiveTabId,
    selectedSql: ""
  };
}),
```

setActiveTab: (tabId) =>
set({
activeTabId: tabId,
selectedSql: ""
}),
updateTabContent: (tabId, content) =>
set((state) => ({
tabs: state.tabs.map((tab) =>
tab.id === tabId ? { ...tab, content } : tab
)
})),
renameTab: (tabId, title) =>
set((state) => ({
tabs: state.tabs.map((tab) =>
tab.id === tabId ? { ...tab, title } : tab
)
})),
setSelectedSql: (selectedSql) => set({ selectedSql })
}));

export function getActiveEditorTab() {
const { tabs, activeTabId } = get();
return tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
}
===== END FILE =====

===== FILE: client/src/stores/queryResultStore.ts =====
import { create } from "zustand";
import type { QueryExecutionResponse } from "../types/api";

interface QueryResultState {
isRunning: boolean;
result: QueryExecutionResponse | null;
error: string | null;
setRunning: (isRunning: boolean) => void;
setResult: (result: QueryExecutionResponse | null) => void;
setError: (error: string | null) => void;
clear: () => void;
}

export const queryResultStore = create<QueryResultState>((set) => ({
isRunning: false,
result: null,
error: null,
setRunning: (isRunning) => set({ isRunning }),
setResult: (result) =>
set({
result,
error: null,
isRunning: false
}),
setError: (error) =>
set({
error,
result: null,
isRunning: false
}),
clear: () =>
set({
result: null,
error: null,
isRunning: false
})
}));
===== END FILE =====

===== FILE: client/src/stores/objectExplorerStore.ts =====
import { create } from "zustand";

interface ObjectExplorerState {
schemas: string[];
selectedSchema: string | null;
isLoading: boolean;
error: string | null;
setSchemas: (schemas: string[]) => void;
setSelectedSchema: (schema: string | null) => void;
setLoading: (isLoading: boolean) => void;
setError: (error: string | null) => void;
}

export const objectExplorerStore = create<ObjectExplorerState>((set) => ({
schemas: [],
selectedSchema: null,
isLoading: false,
error: null,
setSchemas: (schemas) =>
set((state) => ({
schemas,
selectedSchema:
state.selectedSchema && schemas.includes(state.selectedSchema)
? state.selectedSchema
: schemas[0] ?? null,
error: null
})),
setSelectedSchema: (schema) => set({ selectedSchema: schema }),
setLoading: (isLoading) => set({ isLoading }),
setError: (error) =>
set({
error,
isLoading: false
})
}));
===== END FILE =====

===== FILE: client/src/stores/transactionStore.ts =====
import { create } from "zustand";

interface TransactionState {
active: boolean;
id: string | null;
setTransaction: (active: boolean, id?: string | null) => void;
reset: () => void;
}

export const transactionStore = create<TransactionState>((set) => ({
active: false,
id: null,
setTransaction: (active, id = null) => set({ active, id }),
reset: () => set({ active: false, id: null })
}));
===== END FILE =====

===== FILE: client/src/stores/inlineEditDraftStore.ts =====
import { create } from "zustand";

interface InlineEditDraftState {
drafts: Record<string, unknown>;
setDraft: (key: string, value: unknown) => void;
clearDraft: (key: string) => void;
clearAllDrafts: () => void;
}

export const inlineEditDraftStore = create<InlineEditDraftState>((set) => ({
drafts: {},
setDraft: (key, value) =>
set((state) => ({
drafts: {
...state.drafts,
[key]: value
}
})),
clearDraft: (key) =>
set((state) => {
const nextDrafts = { ...state.drafts };
delete nextDrafts[key];

```
  return {
    drafts: nextDrafts
  };
}),
```

clearAllDrafts: () => set({ drafts: {} })
}));
===== END FILE =====

===== FILE: client/src/lib/api.ts =====
import { z } from "zod";
import { authStore, getStoredToken } from "../stores/authStore";
import type {
ApiErrorPayload,
AuthUser,
HealthResponse,
LoginResponse,
QueryExecutionRequest,
QueryExecutionResponse
} from "../types/api";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "/api").replace(
//$/,
""
);

const authUserSchema = z.object({
username: z.string().min(1),
role: z.union([z.literal("read-only"), z.literal("read-write")])
});

const loginSchema = z.object({
token: z.string().min(1),
user: authUserSchema
});

const meSchema = authUserSchema;

export class ApiError extends Error {
code?: string;

constructor(message: string, code?: string) {
super(message);
this.name = "ApiError";
this.code = code;
}
}

async function parseResponseBody(response: Response): Promise<unknown> {
const contentType = response.headers.get("content-type") ?? "";

if (contentType.includes("application/json")) {
return response.json();
}

const text = await response.text();
return text ? { error: text } : {};
}

async function request<T>(
path: string,
init: RequestInit = {}
): Promise<T> {
const token = getStoredToken();
const headers = new Headers(init.headers);

if (!headers.has("Content-Type") && init.body) {
headers.set("Content-Type", "application/json");
}

if (token) {
headers.set("Authorization", `Bearer ${token}`);
}

const response = await fetch(`${API_BASE_URL}${path}`, {
...init,
headers
});

const body = await parseResponseBody(response);

if (!response.ok) {
const payload = apiErrorSchema.safeParse(body);
const message = payload.success
? payload.data.error
: "Request failed";
const code = payload.success ? payload.data.code : undefined;

```
if (response.status === 401) {
  authStore.getState().clearSession();
}

throw new ApiError(message, code);
```

}

return body as T;
}

const apiErrorSchema = z.object({
error: z.string().min(1),
code: z.string().optional()
});

function normalizeUser(data: unknown): AuthUser {
if (data && typeof data === "object" && "user" in data) {
return authUserSchema.parse((data as { user: unknown }).user);
}

return meSchema.parse(data);
}

function deriveColumns(rows: Record<string, unknown>[]): string[] {
return rows.length > 0 ? Object.keys(rows[0]) : [];
}

function normalizeQueryResponse(data: unknown): QueryExecutionResponse {
const root =
data && typeof data === "object" && "result" in data
? (data as { result: unknown }).result
: data;

if (!root || typeof root !== "object") {
throw new ApiError("Invalid query response shape");
}

const source = root as Record<string, unknown>;
const rows = Array.isArray(source.rows)
? (source.rows as Record<string, unknown>[])
: [];
const columns = Array.isArray(source.columns)
? source.columns
.filter((column): column is string => typeof column === "string")
: deriveColumns(rows);

const transaction =
source.transaction &&
typeof source.transaction === "object"
? {
active: Boolean(
(source.transaction as Record<string, unknown>).active
),
id:
typeof (source.transaction as Record<string, unknown>).id ===
"string"
? ((source.transaction as Record<string, unknown>).id as string)
: null
}
: undefined;

return {
statementType:
typeof source.statementType === "string"
? source.statementType
: "UNKNOWN",
columns,
rows,
rowCount:
typeof source.rowCount === "number"
? source.rowCount
: typeof source.affectedCount === "number"
? source.affectedCount
: rows.length,
executionTimeMs:
typeof source.executionTimeMs === "number"
? source.executionTimeMs
: typeof source.durationMs === "number"
? source.durationMs
: 0,
truncated: Boolean(source.truncated),
notices: Array.isArray(source.notices)
? source.notices.filter(
(notice): notice is string => typeof notice === "string"
)
: [],
planText:
typeof source.planText === "string"
? source.planText
: Array.isArray(source.plan)
? source.plan.join("\n")
: null,
transaction
};
}

export const api = {
async login(username: string, password: string): Promise<LoginResponse> {
const response = await request<unknown>("/auth/login", {
method: "POST",
body: JSON.stringify({ username, password })
});

```
const parsed = loginSchema.safeParse(response);

if (parsed.success) {
  return parsed.data;
}

if (
  response &&
  typeof response === "object" &&
  "token" in response
) {
  const token = (response as { token: unknown }).token;

  if (typeof token === "string") {
    const user = await this.me();
    return { token, user };
  }
}

throw new ApiError("Invalid login response");
```

},

async me(): Promise<AuthUser> {
const response = await request<unknown>("/auth/me", {
method: "GET"
});

```
return normalizeUser(response);
```

},

async getHealth(): Promise<HealthResponse> {
return request<HealthResponse>("/health", {
method: "GET"
});
},

async getSchemas(): Promise<string[]> {
const response = await request<unknown>("/metadata/schemas", {
method: "GET"
});

```
if (Array.isArray(response)) {
  return response.filter(
    (schema): schema is string => typeof schema === "string"
  );
}

if (
  response &&
  typeof response === "object" &&
  "schemas" in response &&
  Array.isArray((response as { schemas: unknown }).schemas)
) {
  return ((response as { schemas: unknown[] }).schemas).filter(
    (schema): schema is string => typeof schema === "string"
  );
}

throw new ApiError("Invalid schemas response");
```

},

async executeSql(
payload: QueryExecutionRequest,
signal?: AbortSignal
): Promise<QueryExecutionResponse> {
const response = await request<unknown>("/query/execute", {
method: "POST",
body: JSON.stringify(payload),
signal
});

```
return normalizeQueryResponse(response);
```

}
};
===== END FILE =====

===== FILE: client/src/components/auth/LoginForm.tsx =====
import { FormEvent, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { authStore } from "../../stores/authStore";

export default function LoginForm() {
const setSession = authStore((state) => state.setSession);
const setStatus = authStore((state) => state.setStatus);
const setError = authStore((state) => state.setError);
const error = authStore((state) => state.error);

const [username, setUsername] = useState("admin");
const [password, setPassword] = useState("admin123");

async function handleSubmit(event: FormEvent<HTMLFormElement>) {
event.preventDefault();
setStatus("loading");
setError(null);

```
try {
  const response = await api.login(username.trim(), password);
  setSession(response.token, response.user);
} catch (errorValue) {
  const message =
    errorValue instanceof ApiError
      ? errorValue.message
      : "Unable to sign in";

  setError(message);
  setStatus("unauthenticated");
}
```

}

return ( <div className="auth-shell"> <div className="auth-card"> <div className="auth-header"> <h1>PostgreSQL IDE</h1> <p>JWT-backed access to query, inspect, and manage PostgreSQL.</p> </div>

```
    <form className="auth-form" onSubmit={handleSubmit}>
      <label className="field">
        <span>Username</span>
        <input
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          required
        />
      </label>

      <label className="field">
        <span>Password</span>
        <input
          autoComplete="current-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>

      {error ? <div className="form-error">{error}</div> : null}

      <button className="primary-button" type="submit">
        Sign in
      </button>
    </form>
  </div>
</div>
```

);
}
===== END FILE =====

===== FILE: client/src/components/explorer/ObjectExplorerPanel.tsx =====
import { useEffect } from "react";
import { api, ApiError } from "../../lib/api";
import { objectExplorerStore } from "../../stores/objectExplorerStore";

export default function ObjectExplorerPanel() {
const schemas = objectExplorerStore((state) => state.schemas);
const selectedSchema = objectExplorerStore(
(state) => state.selectedSchema
);
const isLoading = objectExplorerStore((state) => state.isLoading);
const error = objectExplorerStore((state) => state.error);
const setSchemas = objectExplorerStore((state) => state.setSchemas);
const setSelectedSchema = objectExplorerStore(
(state) => state.setSelectedSchema
);
const setLoading = objectExplorerStore((state) => state.setLoading);
const setError = objectExplorerStore((state) => state.setError);

useEffect(() => {
let mounted = true;

```
async function loadSchemas() {
  if (schemas.length > 0) {
    return;
  }

  setLoading(true);
  setError(null);

  try {
    const nextSchemas = await api.getSchemas();
    if (!mounted) {
      return;
    }

    setSchemas(nextSchemas);
    setLoading(false);
  } catch (errorValue) {
    if (!mounted) {
      return;
    }

    const message =
      errorValue instanceof ApiError
        ? errorValue.message
        : "Unable to load schemas";

    setError(message);
  }
}

void loadSchemas();

return () => {
  mounted = false;
};
```

}, [schemas.length, setError, setLoading, setSchemas]);

return ( <section className="panel panel-explorer"> <div className="panel-header"> <h2>Object Explorer</h2> <span className="panel-meta">
{isLoading ? "Loading..." : `${schemas.length} schemas`} </span> </div>

```
  {error ? <div className="panel-error">{error}</div> : null}

  <div className="schema-list">
    {schemas.map((schema) => (
      <button
        key={schema}
        className={
          schema === selectedSchema
            ? "schema-item schema-item-active"
            : "schema-item"
        }
        onClick={() => setSelectedSchema(schema)}
        type="button"
      >
        {schema}
      </button>
    ))}

    {!isLoading && schemas.length === 0 && !error ? (
      <div className="empty-state">No schemas returned by backend.</div>
    ) : null}
  </div>
</section>
```

);
}
===== END FILE =====

===== FILE: client/src/components/editor/SqlEditorTabs.tsx =====
import { useMemo, useRef } from "react";
import Editor from "@monaco-editor/react";
import type { editor as MonacoEditorNamespace } from "monaco-editor";
import { api, ApiError } from "../../lib/api";
import { editorStore } from "../../stores/editorStore";
import { queryResultStore } from "../../stores/queryResultStore";
import { transactionStore } from "../../stores/transactionStore";

export default function SqlEditorTabs() {
const tabs = editorStore((state) => state.tabs);
const activeTabId = editorStore((state) => state.activeTabId);
const updateTabContent = editorStore((state) => state.updateTabContent);
const setActiveTab = editorStore((state) => state.setActiveTab);
const addTab = editorStore((state) => state.addTab);
const closeTab = editorStore((state) => state.closeTab);
const setSelectedSql = editorStore((state) => state.setSelectedSql);

const isRunning = queryResultStore((state) => state.isRunning);
const setRunning = queryResultStore((state) => state.setRunning);
const setResult = queryResultStore((state) => state.setResult);
const setError = queryResultStore((state) => state.setError);

const setTransaction = transactionStore((state) => state.setTransaction);

const editorRef =
useRef<MonacoEditorNamespace.IStandaloneCodeEditor | null>(null);
const abortControllerRef = useRef<AbortController | null>(null);

const activeTab = useMemo(() => {
return tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
}, [activeTabId, tabs]);

async function handleRun() {
if (!activeTab) {
return;
}

```
const editorInstance = editorRef.current;
const selection = editorInstance?.getSelection();
const model = editorInstance?.getModel();
const selectedText =
  selection && model ? model.getValueInRange(selection).trim() : "";
const sql = selectedText || activeTab.content.trim();

setSelectedSql(selectedText);

if (!sql) {
  setError("No SQL to execute");
  return;
}

abortControllerRef.current?.abort();
abortControllerRef.current = new AbortController();

setRunning(true);
setError(null);

try {
  const result = await api.executeSql(
    { sql },
    abortControllerRef.current.signal
  );

  setResult(result);

  if (result.transaction) {
    setTransaction(result.transaction.active, result.transaction.id);
  }
} catch (errorValue) {
  if (
    errorValue instanceof DOMException &&
    errorValue.name === "AbortError"
  ) {
    setError("Query cancelled");
    return;
  }

  const message =
    errorValue instanceof ApiError
      ? errorValue.message
      : "Query execution failed";

  setError(message);
} finally {
  setRunning(false);
}
```

}

function handleCancel() {
abortControllerRef.current?.abort();
}

return ( <section className="panel panel-editor"> <div className="tabs-row"> <div className="tab-list">
{tabs.map((tab) => (
<div
key={tab.id}
className={
tab.id === activeTabId ? "tab-item tab-item-active" : "tab-item"
}
>
<button
className="tab-button"
onClick={() => setActiveTab(tab.id)}
type="button"
>
{tab.title} </button>

```
          {tabs.length > 1 ? (
            <button
              aria-label={`Close ${tab.title}`}
              className="tab-close"
              onClick={() => closeTab(tab.id)}
              type="button"
            >
              ×
            </button>
          ) : null}
        </div>
      ))}
    </div>

    <div className="editor-actions">
      <button className="secondary-button" onClick={addTab} type="button">
        New Tab
      </button>
      <button className="primary-button" onClick={handleRun} type="button">
        Run SQL
      </button>
      <button
        className="secondary-button"
        disabled={!isRunning}
        onClick={handleCancel}
        type="button"
      >
        Cancel
      </button>
    </div>
  </div>

  <div className="editor-surface">
    <Editor
      key={activeTab.id}
      defaultLanguage="sql"
      height="100%"
      onChange={(value) =>
        updateTabContent(activeTab.id, value ?? "")
      }
      onMount={(editorInstance) => {
        editorRef.current = editorInstance;
      }}
      options={{
        automaticLayout: true,
        fontSize: 14,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        wordWrap: "on",
        tabSize: 2
      }}
      theme="vs-dark"
      value={activeTab.content}
    />
  </div>
</section>
```

);
}
===== END FILE =====

===== FILE: client/src/components/results/ResultsPanel.tsx =====
import { queryResultStore } from "../../stores/queryResultStore";

function renderCellValue(value: unknown) {
if (value === null) {
return "NULL";
}

if (value === undefined) {
return "";
}

if (typeof value === "object") {
return JSON.stringify(value);
}

return String(value);
}

export default function ResultsPanel() {
const isRunning = queryResultStore((state) => state.isRunning);
const result = queryResultStore((state) => state.result);
const error = queryResultStore((state) => state.error);

return ( <section className="panel panel-results"> <div className="panel-header"> <h2>Results</h2>
{result ? ( <span className="panel-meta">
{result.statementType} · {result.rowCount} rows ·{" "}
{result.executionTimeMs} ms </span>
) : null} </div>

```
  {isRunning ? <div className="empty-state">Executing query...</div> : null}

  {!isRunning && error ? <div className="panel-error">{error}</div> : null}

  {!isRunning && !error && !result ? (
    <div className="empty-state">
      Execute a query to view results.
    </div>
  ) : null}

  {!isRunning && !error && result ? (
    <div className="results-content">
      {result.notices.length > 0 ? (
        <div className="notice-list">
          {result.notices.map((notice) => (
            <div key={notice} className="notice-item">
              {notice}
            </div>
          ))}
        </div>
      ) : null}

      {result.planText ? (
        <pre className="plan-output">{result.planText}</pre>
      ) : null}

      {result.columns.length > 0 ? (
        <div className="result-table-wrapper">
          <table className="result-table">
            <thead>
              <tr>
                {result.columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, index) => (
                <tr key={`row-${index}`}>
                  {result.columns.map((column) => (
                    <td key={`${index}-${column}`}>
                      {renderCellValue(row[column])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          Statement completed successfully.
        </div>
      )}

      {result.truncated ? (
        <div className="notice-item">
          Result set truncated by backend row cap.
        </div>
      ) : null}
    </div>
  ) : null}
</section>
```

);
}
===== END FILE =====

===== FILE: client/src/components/layout/AppShell.tsx =====
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import { authStore } from "../../stores/authStore";
import { transactionStore } from "../../stores/transactionStore";
import ObjectExplorerPanel from "../explorer/ObjectExplorerPanel";
import SqlEditorTabs from "../editor/SqlEditorTabs";
import ResultsPanel from "../results/ResultsPanel";

type ThemeMode = "light" | "dark";
type ConnectionState = "checking" | "connected" | "error";

const THEME_STORAGE_KEY = "postgresql-ide-theme";

function getInitialTheme(): ThemeMode {
const stored = window.localStorage.getItem(THEME_STORAGE_KEY);

if (stored === "light" || stored === "dark") {
return stored;
}

return "dark";
}

export default function AppShell() {
const user = authStore((state) => state.user);
const clearSession = authStore((state) => state.clearSession);
const transactionActive = transactionStore((state) => state.active);

const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
const [connectionState, setConnectionState] =
useState<ConnectionState>("checking");

useEffect(() => {
window.localStorage.setItem(THEME_STORAGE_KEY, theme);
document.documentElement.dataset.theme = theme;
}, [theme]);

useEffect(() => {
let mounted = true;

```
async function checkConnection() {
  try {
    await api.getHealth();

    if (mounted) {
      setConnectionState("connected");
    }
  } catch {
    if (mounted) {
      setConnectionState("error");
    }
  }
}

void checkConnection();

return () => {
  mounted = false;
};
```

}, []);

const connectionLabel = useMemo(() => {
if (connectionState === "checking") {
return "Checking";
}

```
if (connectionState === "connected") {
  return "Connected";
}

return "Unavailable";
```

}, [connectionState]);

return ( <div className="app-shell" data-theme={theme}> <header className="topbar"> <div className="topbar-left"> <div className="brand">PostgreSQL IDE</div>
<span className={`status-pill status-${connectionState}`}>
DB {connectionLabel} </span>
<span
className={
transactionActive
? "status-pill status-connected"
: "status-pill"
}
>
Tx {transactionActive ? "Active" : "Idle"} </span> </div>

```
    <div className="topbar-right">
      <span className="user-label">
        {user?.username} · {user?.role}
      </span>
      <button
        className="secondary-button"
        onClick={() =>
          setTheme((current) =>
            current === "dark" ? "light" : "dark"
          )
        }
        type="button"
      >
        {theme === "dark" ? "Light" : "Dark"} Mode
      </button>
      <button
        className="secondary-button"
        onClick={clearSession}
        type="button"
      >
        Sign out
      </button>
    </div>
  </header>

  <main className="workspace">
    <ObjectExplorerPanel />
    <SqlEditorTabs />
    <ResultsPanel />
  </main>
</div>
```

);
}
===== END FILE =====

===== FILE: client/src/App.tsx =====
import { useEffect } from "react";
import LoginForm from "./components/auth/LoginForm";
import AppShell from "./components/layout/AppShell";
import { api, ApiError } from "./lib/api";
import { authStore } from "./stores/authStore";

export default function App() {
const token = authStore((state) => state.token);
const user = authStore((state) => state.user);
const status = authStore((state) => state.status);
const bootstrapped = authStore((state) => state.bootstrapped);
const initializeFromStorage = authStore(
(state) => state.initializeFromStorage
);
const setUser = authStore((state) => state.setUser);
const setStatus = authStore((state) => state.setStatus);
const setError = authStore((state) => state.setError);
const clearSession = authStore((state) => state.clearSession);

useEffect(() => {
initializeFromStorage();
}, [initializeFromStorage]);

useEffect(() => {
let mounted = true;

```
async function hydrateSession() {
  if (!bootstrapped || !token || user) {
    return;
  }

  try {
    const currentUser = await api.me();

    if (!mounted) {
      return;
    }

    setUser(currentUser);
  } catch (errorValue) {
    if (!mounted) {
      return;
    }

    const message =
      errorValue instanceof ApiError
        ? errorValue.message
        : "Session validation failed";

    setError(message);
    clearSession();
  }
}

if (bootstrapped && !token) {
  setStatus("unauthenticated");
  return;
}

void hydrateSession();

return () => {
  mounted = false;
};
```

}, [
bootstrapped,
clearSession,
setError,
setStatus,
setUser,
token,
user
]);

if (!bootstrapped || (token && status === "loading" && !user)) {
return ( <div className="boot-screen"> <div className="boot-card">Loading workspace...</div> </div>
);
}

if (!token || !user) {
return <LoginForm />;
}

return <AppShell />;
}
===== END FILE =====

===== FILE: client/src/index.css =====
:root {
color-scheme: dark;
--bg: #0f172a;
--bg-elevated: #111827;
--bg-panel: #1f2937;
--border: #334155;
--text: #e5e7eb;
--text-muted: #94a3b8;
--accent: #38bdf8;
--accent-strong: #0ea5e9;
--danger: #ef4444;
--success: #22c55e;
--warning: #f59e0b;
font-family:
Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
"Segoe UI", sans-serif;
line-height: 1.5;
font-weight: 400;
}

:root {
color-scheme: light;
--bg: #f8fafc;
--bg-elevated: #ffffff;
--bg-panel: #ffffff;
--border: #dbe2ea;
--text: #0f172a;
--text-muted: #475569;
--accent: #0284c7;
--accent-strong: #0369a1;
--danger: #dc2626;
--success: #16a34a;
--warning: #d97706;
}

* {
  box-sizing: border-box;
  }

html,
body,
#root {
height: 100%;
margin: 0;
}

body {
background: var(--bg);
color: var(--text);
}

button,
input {
font: inherit;
}

button {
cursor: pointer;
}

.auth-shell,
.boot-screen {
align-items: center;
background: var(--bg);
display: flex;
height: 100%;
justify-content: center;
padding: 24px;
}

.auth-card,
.boot-card {
background: var(--bg-elevated);
border: 1px solid var(--border);
border-radius: 16px;
box-shadow: 0 10px 30px rgba(15, 23, 42, 0.22);
padding: 24px;
width: min(420px, 100%);
}

.auth-header h1 {
font-size: 1.75rem;
margin: 0 0 8px;
}

.auth-header p {
color: var(--text-muted);
margin: 0 0 20px;
}

.auth-form {
display: grid;
gap: 16px;
}

.field {
display: grid;
gap: 8px;
}

.field input {
background: var(--bg-panel);
border: 1px solid var(--border);
border-radius: 10px;
color: var(--text);
padding: 10px 12px;
}

.primary-button,
.secondary-button {
border: 1px solid var(--border);
border-radius: 10px;
padding: 10px 14px;
transition:
background-color 0.15s ease,
border-color 0.15s ease,
color 0.15s ease;
}

.primary-button {
background: var(--accent);
border-color: var(--accent);
color: #07121a;
font-weight: 600;
}

.primary-button:hover {
background: var(--accent-strong);
border-color: var(--accent-strong);
color: #ffffff;
}

.secondary-button {
background: var(--bg-panel);
color: var(--text);
}

.secondary-button:hover:not(:disabled) {
border-color: var(--accent);
}

.secondary-button:disabled {
cursor: not-allowed;
opacity: 0.55;
}

.form-error,
.panel-error {
background: rgba(239, 68, 68, 0.12);
border: 1px solid rgba(239, 68, 68, 0.35);
border-radius: 10px;
color: #fecaca;
padding: 10px 12px;
}

:root .form-error,
:root .panel-error {
color: #991b1b;
}

.app-shell {
display: grid;
grid-template-rows: 64px 1fr;
height: 100%;
}

.topbar {
align-items: center;
background: var(--bg-elevated);
border-bottom: 1px solid var(--border);
display: flex;
justify-content: space-between;
padding: 0 16px;
}

.topbar-left,
.topbar-right {
align-items: center;
display: flex;
gap: 12px;
}

.brand {
font-size: 1rem;
font-weight: 700;
}

.user-label,
.panel-meta {
color: var(--text-muted);
font-size: 0.9rem;
}

.status-pill {
background: var(--bg-panel);
border: 1px solid var(--border);
border-radius: 999px;
color: var(--text-muted);
font-size: 0.8rem;
padding: 6px 10px;
}

.status-checking {
border-color: var(--warning);
color: var(--warning);
}

.status-connected {
border-color: var(--success);
color: var(--success);
}

.status-error {
border-color: var(--danger);
color: var(--danger);
}

.workspace {
display: grid;
gap: 12px;
grid-template-areas:
"explorer editor"
"explorer results";
grid-template-columns: 280px 1fr;
grid-template-rows: minmax(320px, 1fr) minmax(220px, 280px);
padding: 12px;
}

.panel {
background: var(--bg-elevated);
border: 1px solid var(--border);
border-radius: 14px;
display: flex;
flex-direction: column;
min-height: 0;
overflow: hidden;
}

.panel-explorer {
grid-area: explorer;
}

.panel-editor {
grid-area: editor;
}

.panel-results {
grid-area: results;
}

.panel-header {
align-items: center;
border-bottom: 1px solid var(--border);
display: flex;
justify-content: space-between;
padding: 12px 14px;
}

.panel-header h2 {
font-size: 1rem;
margin: 0;
}

.schema-list {
display: grid;
gap: 8px;
overflow: auto;
padding: 12px;
}

.schema-item {
background: var(--bg-panel);
border: 1px solid var(--border);
border-radius: 10px;
color: var(--text);
padding: 10px 12px;
text-align: left;
}

.schema-item-active {
border-color: var(--accent);
color: var(--accent);
}

.tabs-row {
align-items: center;
border-bottom: 1px solid var(--border);
display: flex;
gap: 12px;
justify-content: space-between;
padding: 10px 12px;
}

.tab-list {
display: flex;
flex-wrap: wrap;
gap: 8px;
}

.tab-item {
align-items: center;
background: var(--bg-panel);
border: 1px solid var(--border);
border-radius: 10px;
display: flex;
overflow: hidden;
}

.tab-item-active {
border-color: var(--accent);
}

.tab-button,
.tab-close {
background: transparent;
border: 0;
color: var(--text);
padding: 8px 10px;
}

.tab-button {
font-weight: 500;
}

.tab-close {
color: var(--text-muted);
width: 36px;
}

.editor-actions {
display: flex;
gap: 8px;
}

.editor-surface {
flex: 1;
min-height: 0;
}

.empty-state {
color: var(--text-muted);
padding: 16px;
}

.results-content {
display: grid;
gap: 12px;
min-height: 0;
overflow: auto;
padding: 12px;
}

.notice-list {
display: grid;
gap: 8px;
}

.notice-item {
background: rgba(2, 132, 199, 0.12);
border: 1px solid rgba(2, 132, 199, 0.3);
border-radius: 10px;
color: var(--text);
padding: 10px 12px;
}

.plan-output {
background: var(--bg-panel);
border: 1px solid var(--border);
border-radius: 10px;
margin: 0;
overflow: auto;
padding: 12px;
white-space: pre-wrap;
}

.result-table-wrapper {
overflow: auto;
}

.result-table {
border-collapse: collapse;
min-width: 100%;
}

.result-table th,
.result-table td {
border-bottom: 1px solid var(--border);
padding: 10px 12px;
text-align: left;
vertical-align: top;
}

.result-table th {
background: var(--bg-panel);
position: sticky;
top: 0;
}

@media (max-width: 1100px) {
.workspace {
grid-template-areas:
"editor"
"results"
"explorer";
grid-template-columns: 1fr;
grid-template-rows: minmax(320px, 1fr) 260px 220px;
}

.topbar {
gap: 12px;
height: auto;
min-height: 64px;
padding: 12px 16px;
}

.topbar,
.topbar-left,
.topbar-right {
flex-wrap: wrap;
}
}
===== END FILE =====

**PHASE 13 COMPLETED**
