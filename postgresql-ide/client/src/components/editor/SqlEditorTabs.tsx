import { useMemo, useRef } from 'react';
import Editor from '@monaco-editor/react';
import type { editor as MonacoEditorNamespace } from 'monaco-editor';
import { api, ApiError } from '../../api/api';
import { useEditorStore } from '../../stores/editor-store';
import { useQueryResultStore } from '../../stores/query-result-store';

export default function SqlEditorTabs() {
  const tabs = useEditorStore((state) => state.tabs);
  const activeTabId = useEditorStore((state) => state.activeTabId);
  const updateTabContent = useEditorStore((state) => state.updateTabContent);
  const setActiveTab = useEditorStore((state) => state.setActiveTab);
  const addTab = useEditorStore((state) => state.addTab);
  const closeTab = useEditorStore((state) => state.closeTab);
  const setSelectedSql = useEditorStore((state) => state.setSelectedSql);

  const isRunning = useQueryResultStore((state) => state.isRunning);
  const setRunning = useQueryResultStore((state) => state.setRunning);
  const setResult = useQueryResultStore((state) => state.setResult);
  const setError = useQueryResultStore((state) => state.setError);

  const editorRef = useRef<MonacoEditorNamespace.IStandaloneCodeEditor | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const activeTab = useMemo(() => {
    return tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  }, [activeTabId, tabs]);

  async function handleRun() {
    if (!activeTab) {
      return;
    }

    const editorInstance = editorRef.current;
    const selection = editorInstance?.getSelection();
    const model = editorInstance?.getModel();
    const selectedText = selection && model ? model.getValueInRange(selection).trim() : '';
    const sql = selectedText || activeTab.content.trim();

    setSelectedSql(selectedText);

    if (!sql) {
      setError('No SQL to execute');
      return;
    }

    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();

    setRunning(true);
    setError(null);

    try {
      const result = await api.executeSql({ sql }, abortControllerRef.current.signal);
      setResult(result);
    } catch (errorValue) {
      if (errorValue instanceof DOMException && errorValue.name === 'AbortError') {
        setError('Request cancelled in the browser.');
        return;
      }

      const message =
        errorValue instanceof ApiError ? errorValue.message : 'Query execution failed';

      setError(message);
    } finally {
      setRunning(false);
    }
  }

  function handleCancel() {
    abortControllerRef.current?.abort();
  }

  return (
    <section className="panel panel-editor">
      <div className="tabs-row">
        <div className="tab-list">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              className={tab.id === activeTabId ? 'tab-item tab-item-active' : 'tab-item'}
            >
              <button className="tab-button" onClick={() => setActiveTab(tab.id)} type="button">
                {tab.title}
              </button>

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
          <button className="primary-button" onClick={() => void handleRun()} type="button">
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
          onChange={(value) => updateTabContent(activeTab.id, value ?? '')}
          onMount={(editorInstance) => {
            editorRef.current = editorInstance;
          }}
          options={{
            automaticLayout: true,
            fontSize: 14,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            wordWrap: 'on',
            tabSize: 2,
          }}
          theme="vs-dark"
          value={activeTab.content}
        />
      </div>
    </section>
  );
}
