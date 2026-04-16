import { useEffect, useMemo } from 'react';
import { api, ApiError } from '../../api/api';
import { useObjectExplorerStore } from '../../stores/object-explorer-store';

export default function ObjectExplorerPanel() {
  const tree = useObjectExplorerStore((state) => state.tree);
  const selectedSchema = useObjectExplorerStore((state) => state.selectedSchema);
  const selectedRelation = useObjectExplorerStore((state) => state.selectedRelation);
  const loading = useObjectExplorerStore((state) => state.loading);
  const error = useObjectExplorerStore((state) => state.error);
  const setTree = useObjectExplorerStore((state) => state.setTree);
  const setSelectedSchema = useObjectExplorerStore((state) => state.setSelectedSchema);
  const setSelectedRelation = useObjectExplorerStore((state) => state.setSelectedRelation);
  const setLoading = useObjectExplorerStore((state) => state.setLoading);
  const setError = useObjectExplorerStore((state) => state.setError);

  useEffect(() => {
    let mounted = true;

    async function loadTree() {
      if (tree.length > 0) {
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const schemas = await api.getExplorerTree();
        if (!mounted) {
          return;
        }

        setTree(schemas);
        setLoading(false);
      } catch (errorValue) {
        if (!mounted) {
          return;
        }

        const message =
          errorValue instanceof ApiError ? errorValue.message : 'Unable to load explorer tree';
        setError(message);
      }
    }

    void loadTree();
    return () => {
      mounted = false;
    };
  }, [setError, setLoading, setTree, tree.length]);

  const schemaNode = useMemo(() => {
    return tree.find((entry) => entry.name === selectedSchema) ?? tree[0] ?? null;
  }, [selectedSchema, tree]);

  return (
    <section className="panel panel-explorer">
      <div className="panel-header">
        <h2>Object Explorer</h2>
        <span className="panel-meta">{loading ? 'Loading...' : `${tree.length} schemas`}</span>
      </div>

      {error ? <div className="panel-error">{error}</div> : null}

      <div className="explorer-body">
        <div className="schema-list">
          {tree.map((schema) => (
            <button
              key={schema.name}
              className={schema.name === schemaNode?.name ? 'schema-item schema-item-active' : 'schema-item'}
              onClick={() => setSelectedSchema(schema.name)}
              type="button"
            >
              <strong>{schema.name}</strong>
              <span>{schema.objects.tables.length} tables</span>
            </button>
          ))}
        </div>

        <div className="explorer-object-list">
          <div className="object-list-header">
            <strong>{schemaNode?.name ?? 'No schema selected'}</strong>
            {schemaNode ? (
              <span>
                {schemaNode.objects.views.length} views · {schemaNode.objects.functions.length} functions
              </span>
            ) : null}
          </div>

          {schemaNode?.objects.tables.length ? (
            schemaNode.objects.tables.map((table) => {
              const isActive =
                selectedRelation?.schema === table.schema && selectedRelation?.table === table.name;

              return (
                <button
                  key={`${table.schema}.${table.name}`}
                  className={isActive ? 'object-item object-item-active' : 'object-item'}
                  onClick={() =>
                    setSelectedRelation({
                      schema: table.schema,
                      table: table.name,
                    })
                  }
                  type="button"
                >
                  <span>{table.name}</span>
                  <small>{table.hasPrimaryKey ? 'PK' : 'No key'}</small>
                </button>
              );
            })
          ) : (
            <div className="empty-state">Select a schema to browse its tables.</div>
          )}
        </div>
      </div>
    </section>
  );
}
