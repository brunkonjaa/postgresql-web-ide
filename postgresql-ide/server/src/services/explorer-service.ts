import type { Pool } from 'pg';

        const IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;
        const OBJECT_TYPES = ['table', 'view', 'materialized_view', 'index', 'function', 'trigger', 'sequence', 'domain'] as const;

        export type ExplorerObjectType = (typeof OBJECT_TYPES)[number];

        export class ExplorerService {
          constructor(private readonly pool: Pool) {}

          private assertIdentifier(value: string) {
            if (!IDENTIFIER_REGEX.test(value)) {
              throw new Error('Invalid identifier');
            }
          }

          async listSchemas(includeSystem: boolean) {
            const result = await this.pool.query(
              `
                SELECT
                  n.nspname AS name,
                  pg_catalog.pg_get_userbyid(n.nspowner) AS owner,
                  CASE
                    WHEN n.nspname IN ('pg_catalog', 'information_schema')
                      OR n.nspname LIKE 'pg_toast%'
                      OR n.nspname LIKE 'pg_temp_%'
                    THEN TRUE
                    ELSE FALSE
                  END AS is_system
                FROM pg_catalog.pg_namespace n
                WHERE ($1::boolean = TRUE)
                   OR (
                        n.nspname NOT IN ('pg_catalog', 'information_schema')
                    AND n.nspname NOT LIKE 'pg_toast%'
                    AND n.nspname NOT LIKE 'pg_temp_%'
                   )
                ORDER BY n.nspname
              `,
              [includeSystem],
            );
            return result.rows.map((row) => ({
              name: row.name,
              owner: row.owner,
              isSystem: row.is_system,
            }));
          }

          async listTables(schema: string) {
            this.assertIdentifier(schema);
            const result = await this.pool.query(
              `
                SELECT t.table_schema AS schema,
                       t.table_name AS name,
                       'table' AS type,
                       pg_catalog.pg_get_userbyid(c.relowner) AS owner,
                       c.reltuples::bigint AS estimated_rows,
                       EXISTS (
                         SELECT 1
                         FROM information_schema.table_constraints tc
                         WHERE tc.table_schema = t.table_schema
                           AND tc.table_name = t.table_name
                           AND tc.constraint_type = 'PRIMARY KEY'
                       ) AS has_primary_key
                FROM information_schema.tables t
                JOIN pg_catalog.pg_class c ON c.relname = t.table_name
                JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace AND n.nspname = t.table_schema
                WHERE t.table_type = 'BASE TABLE'
                  AND t.table_schema = $1
                ORDER BY t.table_name
              `,
              [schema],
            );
            return result.rows.map((row) => ({
              schema: row.schema,
              name: row.name,
              type: row.type,
              owner: row.owner,
              estimatedRows: Number(row.estimated_rows ?? 0),
              hasPrimaryKey: row.has_primary_key,
            }));
          }

          async listViews(schema: string) {
            this.assertIdentifier(schema);
            const result = await this.pool.query(
              `
                SELECT v.table_schema AS schema,
                       v.table_name AS name,
                       'view' AS type,
                       pg_catalog.pg_get_userbyid(c.relowner) AS owner
                FROM information_schema.views v
                JOIN pg_catalog.pg_class c ON c.relname = v.table_name
                JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace AND n.nspname = v.table_schema
                WHERE v.table_schema = $1 AND c.relkind = 'v'
                ORDER BY v.table_name
              `,
              [schema],
            );
            return result.rows;
          }

          async listMaterializedViews(schema: string) {
            this.assertIdentifier(schema);
            const result = await this.pool.query(
              `
                SELECT n.nspname AS schema,
                       c.relname AS name,
                       'materialized_view' AS type,
                       pg_catalog.pg_get_userbyid(c.relowner) AS owner
                FROM pg_catalog.pg_class c
                JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                WHERE c.relkind = 'm' AND n.nspname = $1
                ORDER BY c.relname
              `,
              [schema],
            );
            return result.rows;
          }

          async listIndexes(schema: string, table?: string) {
            this.assertIdentifier(schema);
            if (table) this.assertIdentifier(table);
            const result = await this.pool.query(
              `
                SELECT schemaname AS schema,
                       tablename AS table,
                       indexname AS name,
                       indexdef ILIKE 'CREATE UNIQUE INDEX%' AS is_unique,
                       indexdef ILIKE '%PRIMARY KEY%' AS is_primary,
                       indexdef AS definition,
                       'index' AS type
                FROM pg_catalog.pg_indexes
                WHERE schemaname = $1
                  AND ($2::text IS NULL OR tablename = $2)
                ORDER BY tablename, indexname
              `,
              [schema, table ?? null],
            );
            return result.rows.map((row) => ({
              ...row,
              isUnique: row.is_unique,
              isPrimary: row.is_primary,
            }));
          }

          async listFunctions(schema: string) {
            this.assertIdentifier(schema);
            const result = await this.pool.query(
              `
                SELECT n.nspname AS schema,
                       p.proname AS name,
                       pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
                       pg_catalog.pg_get_function_result(p.oid) AS result_type,
                       l.lanname AS language
                FROM pg_catalog.pg_proc p
                JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
                JOIN pg_catalog.pg_language l ON l.oid = p.prolang
                WHERE n.nspname = $1
                ORDER BY p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid)
              `,
              [schema],
            );
            return result.rows.map((row) => ({
              schema: row.schema,
              name: row.name,
              identityArguments: row.identity_arguments,
              resultType: row.result_type,
              language: row.language,
            }));
          }

          async listTriggers(schema: string, table?: string) {
            this.assertIdentifier(schema);
            if (table) this.assertIdentifier(table);
            const result = await this.pool.query(
              `
                SELECT n.nspname AS schema,
                       c.relname AS table,
                       t.tgname AS name,
                       CASE
                         WHEN (t.tgtype & 2) <> 0 THEN 'BEFORE'
                         WHEN (t.tgtype & 64) <> 0 THEN 'INSTEAD OF'
                         ELSE 'AFTER'
                       END AS timing,
                       array_remove(ARRAY[
                         CASE WHEN (t.tgtype & 4) <> 0 THEN 'INSERT' END,
                         CASE WHEN (t.tgtype & 8) <> 0 THEN 'DELETE' END,
                         CASE WHEN (t.tgtype & 16) <> 0 THEN 'UPDATE' END,
                         CASE WHEN (t.tgtype & 32) <> 0 THEN 'TRUNCATE' END
                       ], NULL) AS events,
                       p.proname AS function_name
                FROM pg_catalog.pg_trigger t
                JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
                JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
                WHERE NOT t.tgisinternal
                  AND n.nspname = $1
                  AND ($2::text IS NULL OR c.relname = $2)
                ORDER BY c.relname, t.tgname
              `,
              [schema, table ?? null],
            );
            return result.rows.map((row) => ({
              schema: row.schema,
              table: row.table,
              name: row.name,
              timing: row.timing,
              events: row.events,
              functionName: row.function_name,
            }));
          }

          async listSequences(schema: string) {
            this.assertIdentifier(schema);
            const result = await this.pool.query(
              `
                SELECT sequence_schema AS schema,
                       sequence_name AS name,
                       data_type,
                       start_value,
                       minimum_value,
                       maximum_value,
                       increment,
                       cycle_option = 'YES' AS cycle,
                       'sequence' AS type
                FROM information_schema.sequences
                WHERE sequence_schema = $1
                ORDER BY sequence_name
              `,
              [schema],
            );
            return result.rows.map((row) => ({
              schema: row.schema,
              name: row.name,
              type: row.type,
              dataType: row.data_type,
              startValue: row.start_value,
              minimumValue: row.minimum_value,
              maximumValue: row.maximum_value,
              increment: row.increment,
              cycle: row.cycle,
            }));
          }

          async listDomains(schema: string) {
            this.assertIdentifier(schema);
            const result = await this.pool.query(
              `
                SELECT d.domain_schema AS schema,
                       d.domain_name AS name,
                       'domain' AS type,
                       d.data_type,
                       d.is_nullable = 'YES' AS nullable,
                       d.domain_default AS default_value,
                       cc.check_clause
                FROM information_schema.domains d
                LEFT JOIN information_schema.domain_constraints dc
                  ON dc.domain_schema = d.domain_schema
                 AND dc.domain_name = d.domain_name
                LEFT JOIN information_schema.check_constraints cc
                  ON cc.constraint_schema = dc.constraint_schema
                 AND cc.constraint_name = dc.constraint_name
                WHERE d.domain_schema = $1
                ORDER BY d.domain_name
              `,
              [schema],
            );
            return result.rows.map((row) => ({
              schema: row.schema,
              name: row.name,
              type: row.type,
              dataType: row.data_type,
              nullable: row.nullable,
              defaultValue: row.default_value,
              checkClause: row.check_clause,
            }));
          }

          async listTableColumns(schema: string, table: string) {
            this.assertIdentifier(schema);
            this.assertIdentifier(table);
            const result = await this.pool.query(
              `
                SELECT c.column_name,
                       c.data_type,
                       c.is_nullable = 'YES' AS is_nullable,
                       c.column_default,
                       EXISTS (
                         SELECT 1
                         FROM information_schema.table_constraints tc
                         JOIN information_schema.key_column_usage kcu
                           ON tc.constraint_name = kcu.constraint_name
                          AND tc.table_schema = kcu.table_schema
                         WHERE tc.constraint_type = 'PRIMARY KEY'
                           AND tc.table_schema = c.table_schema
                           AND tc.table_name = c.table_name
                           AND kcu.column_name = c.column_name
                       ) AS is_primary_key
                FROM information_schema.columns c
                WHERE c.table_schema = $1 AND c.table_name = $2
                ORDER BY c.ordinal_position
              `,
              [schema, table],
            );
            return result.rows.map((row) => ({
              columnName: row.column_name,
              dataType: row.data_type,
              isNullable: row.is_nullable,
              columnDefault: row.column_default,
              isPrimaryKey: row.is_primary_key,
            }));
          }

          async getDefinition(input: { type: ExplorerObjectType; schema: string; name: string; table?: string; identityArguments?: string }) {
            const { type, schema, name } = input;
            this.assertIdentifier(schema);
            this.assertIdentifier(name);

            if (type === 'table') {
              const columns = await this.listTableColumns(schema, name);
              const indexes = await this.listIndexes(schema, name);
              const columnLines = columns.map((column) => {
                const pieces = [`"${column.columnName}" ${column.dataType}`];
                if (!column.isNullable) pieces.push('NOT NULL');
                if (column.columnDefault) pieces.push(`DEFAULT ${column.columnDefault}`);
                return `  ${pieces.join(' ')}`;
              });
              const pk = columns.filter((column) => column.isPrimaryKey).map((column) => `"${column.columnName}"`);
              if (pk.length > 0) {
                columnLines.push(`  CONSTRAINT "${name}_pkey" PRIMARY KEY (${pk.join(', ')})`);
              }
              const indexStatements = indexes.map((index) => index.definition).join('\n');
              return {
                type,
                schema,
                name,
                definition: `CREATE TABLE "${schema}"."${name}" (\n${columnLines.join(',\n')}\n);${indexStatements ? `\n\n${indexStatements};` : ''}`,
              };
            }

            const regclass = `${schema}.${name}`;
            const sqlMap: Record<ExplorerObjectType, { sql: string; params: unknown[]; wrap?: (value: string) => string }> = {
              view: {
                sql: 'SELECT pg_catalog.pg_get_viewdef($1::regclass, true) AS definition',
                params: [regclass],
                wrap: (value) => `CREATE VIEW "${schema}"."${name}" AS\n${value};`,
              },
              materialized_view: {
                sql: 'SELECT pg_catalog.pg_get_viewdef($1::regclass, true) AS definition',
                params: [regclass],
                wrap: (value) => `CREATE MATERIALIZED VIEW "${schema}"."${name}" AS\n${value};`,
              },
              index: {
                sql: `
                  SELECT pg_catalog.pg_get_indexdef(i.indexrelid) AS definition
                  FROM pg_catalog.pg_index i
                  JOIN pg_catalog.pg_class idx ON idx.oid = i.indexrelid
                  JOIN pg_catalog.pg_namespace n ON n.oid = idx.relnamespace
                  WHERE n.nspname = $1 AND idx.relname = $2
                `,
                params: [schema, name],
              },
              function: {
                sql: `
                  SELECT pg_catalog.pg_get_functiondef(p.oid) AS definition
                  FROM pg_catalog.pg_proc p
                  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
                  WHERE n.nspname = $1 AND p.proname = $2
                  ORDER BY p.oid
                  LIMIT 1
                `,
                params: [schema, name],
              },
              trigger: {
                sql: `
                  SELECT pg_catalog.pg_get_triggerdef(t.oid, true) AS definition
                  FROM pg_catalog.pg_trigger t
                  JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
                  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                  WHERE NOT t.tgisinternal AND n.nspname = $1 AND t.tgname = $2 AND ($3::text IS NULL OR c.relname = $3)
                  LIMIT 1
                `,
                params: [schema, name, input.table ?? null],
              },
              sequence: {
                sql: `
                  SELECT 'CREATE SEQUENCE ' || quote_ident(sequence_schema) || '.' || quote_ident(sequence_name)
                    || ' AS ' || data_type
                    || ' START WITH ' || start_value
                    || ' INCREMENT BY ' || increment
                    || ' MINVALUE ' || minimum_value
                    || ' MAXVALUE ' || maximum_value
                    || CASE WHEN cycle_option = 'YES' THEN ' CYCLE' ELSE ' NO CYCLE' END
                    || ';' AS definition
                  FROM information_schema.sequences
                  WHERE sequence_schema = $1 AND sequence_name = $2
                `,
                params: [schema, name],
              },
              domain: {
                sql: `
                  SELECT 'CREATE DOMAIN ' || quote_ident(d.domain_schema) || '.' || quote_ident(d.domain_name)
                    || ' AS ' || d.data_type
                    || CASE WHEN d.domain_default IS NOT NULL THEN ' DEFAULT ' || d.domain_default ELSE '' END
                    || CASE WHEN d.is_nullable = 'NO' THEN ' NOT NULL' ELSE '' END
                    || CASE WHEN cc.check_clause IS NOT NULL THEN ' CHECK (' || cc.check_clause || ')' ELSE '' END
                    || ';' AS definition
                  FROM information_schema.domains d
                  LEFT JOIN information_schema.domain_constraints dc ON dc.domain_schema = d.domain_schema AND dc.domain_name = d.domain_name
                  LEFT JOIN information_schema.check_constraints cc ON cc.constraint_schema = dc.constraint_schema AND cc.constraint_name = dc.constraint_name
                  WHERE d.domain_schema = $1 AND d.domain_name = $2
                `,
                params: [schema, name],
              },
              table: { sql: '', params: [] },
            };

            const config = sqlMap[type];
            const result = await this.pool.query(config.sql, config.params);
            const definition = result.rows[0]?.definition;
            if (!definition) {
              throw new Error('Object definition not found');
            }
            return { type, schema, name, definition: config.wrap ? config.wrap(definition) : definition };
          }

          async getTree(input: { schema?: string; includeSystem: boolean }) {
            const schemas = input.schema
              ? (await this.listSchemas(input.includeSystem)).filter((schema) => schema.name === input.schema)
              : await this.listSchemas(input.includeSystem);

            const result = [];
            for (const schema of schemas) {
              result.push({
                ...schema,
                objects: {
                  tables: await this.listTables(schema.name),
                  views: await this.listViews(schema.name),
                  materializedViews: await this.listMaterializedViews(schema.name),
                  indexes: await this.listIndexes(schema.name),
                  functions: await this.listFunctions(schema.name),
                  triggers: await this.listTriggers(schema.name),
                  sequences: await this.listSequences(schema.name),
                  domains: await this.listDomains(schema.name),
                },
              });
            }

            return { schemas: result };
          }
        }
