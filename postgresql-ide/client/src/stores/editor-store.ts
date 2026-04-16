import { create } from 'zustand';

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
    content: 'select now() as server_time;',
  };
}

const initialTab = createTab(1);

export const useEditorStore = create<EditorState>((set) => ({
  tabs: [initialTab],
  activeTabId: initialTab.id,
  selectedSql: '',
  addTab: () =>
    set((state) => {
      const nextTab = createTab(state.tabs.length + 1);
      return {
        tabs: [...state.tabs, nextTab],
        activeTabId: nextTab.id,
        selectedSql: '',
      };
    }),
  closeTab: (tabId) =>
    set((state) => {
      if (state.tabs.length === 1) {
        return state;
      }

      const nextTabs = state.tabs.filter((tab) => tab.id !== tabId);
      const nextActiveTabId =
        state.activeTabId === tabId ? nextTabs[0].id : state.activeTabId;

      return {
        tabs: nextTabs,
        activeTabId: nextActiveTabId,
        selectedSql: '',
      };
    }),
  setActiveTab: (tabId) => set({ activeTabId: tabId, selectedSql: '' }),
  updateTabContent: (tabId, content) =>
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === tabId ? { ...tab, content } : tab)),
    })),
  renameTab: (tabId, title) =>
    set((state) => ({
      tabs: state.tabs.map((tab) => (tab.id === tabId ? { ...tab, title } : tab)),
    })),
  setSelectedSql: (selectedSql) => set({ selectedSql }),
}));
