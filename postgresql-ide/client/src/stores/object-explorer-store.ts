import { create } from 'zustand';
import type { ExplorerSchemaNode } from '../types/api';
import type { GridRelationRef } from '../types/data-grid';

interface ObjectExplorerState {
  tree: ExplorerSchemaNode[];
  selectedSchema: string | null;
  selectedRelation: GridRelationRef | null;
  loading: boolean;
  error: string | null;
  setTree: (tree: ExplorerSchemaNode[]) => void;
  setSelectedSchema: (schema: string | null) => void;
  setSelectedRelation: (relation: GridRelationRef | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  clear: () => void;
}

export const useObjectExplorerStore = create<ObjectExplorerState>((set) => ({
  tree: [],
  selectedSchema: null,
  selectedRelation: null,
  loading: false,
  error: null,
  setTree: (tree) =>
    set((state) => ({
      tree,
      selectedSchema:
        state.selectedSchema && tree.some((schema) => schema.name === state.selectedSchema)
          ? state.selectedSchema
          : tree[0]?.name ?? null,
      error: null,
    })),
  setSelectedSchema: (schema) => set({ selectedSchema: schema }),
  setSelectedRelation: (relation) => set({ selectedRelation: relation }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error, loading: false }),
  clear: () => set({ tree: [], selectedSchema: null, selectedRelation: null, error: null }),
}));
