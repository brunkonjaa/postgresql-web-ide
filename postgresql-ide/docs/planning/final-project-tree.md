# Final Project Tree (LOCKED)

This structure is authoritative.
No additional top-level folders or alternative file placements are allowed.

This file defines the **allowed final filesystem structure**.
It does **not** mean every listed file must be materialized immediately.

If a file is listed here but marked `create-later` in `docs/planning/resolved-files.md`, then:
- the path is reserved
- the file must not be created yet
- the file is only materialized when its scheduled phase becomes active

---

/postgresql-ide

  ─────────────────────────────
  CLIENT (React + Vite + TS)
  ─────────────────────────────

  /client
    /src

      # API layer (single entry only)
      /api
        api.ts

      # UI Components (strictly grouped by domain)
      /components
        /auth
          LoginForm.tsx

        /editor
          SqlEditorTabs.tsx

        /explorer
          ObjectExplorerPanel.tsx

        /grid
          DataGridPanel.tsx
          DataGridToolbar.tsx
          DataGridFilterBuilder.tsx

        /layout
          AppLayout.tsx

        /results
          QueryResultsPanel.tsx

      # Global state (Zustand only)
      /stores
        auth-store.ts
        editor-store.ts
        query-result-store.ts
        object-explorer-store.ts
        transaction-store.ts
        data-grid-store.ts

      # Types (shared frontend contracts)
      /types
        api.ts
        data-grid.ts

      # Utilities (pure functions only)
      /utils
        format.ts

      # Root files (mandatory)
      App.tsx
      main.tsx
      index.css

    # Build + tooling
    package.json
    tsconfig.json
    tsconfig.app.json
    tsconfig.node.json
    vite.config.ts
    index.html
    Dockerfile

  ─────────────────────────────
  SERVER (Fastify + TS ONLY)
  ─────────────────────────────

  /server
    /src

      # Configuration
      /config
        env.ts

      # Database
      /db
        pool.ts

      # Middleware (auth + role only)
      /middleware
        auth-middleware.ts
        role-middleware.ts

      # Fastify plugins
      /plugins
        jwt-plugin.ts
        error-handler.ts

      # Routes (ONE FILE PER DOMAIN)
      /routes
        auth.ts
        query.ts
        transaction.ts
        explorer.ts
        grid.ts
        history.ts
        snippets.ts
        export.ts
        analysis.ts
        health.ts
        index.ts

      # Services (business logic only)
      /services
        auth-service.ts
        query-service.ts
        transaction-service.ts
        explorer-service.ts
        data-grid-service.ts
        history-service.ts
        export-service.ts
        query-analysis-service.ts

      # Validation (Zod only)
      /validators
        auth-validator.ts
        query-validator.ts
        grid-validator.ts
        history-validator.ts
        analysis-validator.ts

      # Types (backend contracts)
      /types
        auth.ts
        query.ts
        data-grid.ts
        history.ts

      # Utilities (safe, pure helpers)
      /utils
        sql-safety.ts
        request-user.ts

      # Entry points (mandatory)
      app.ts
      server.ts

    package.json
    tsconfig.json
    Dockerfile

  ─────────────────────────────
  INFRASTRUCTURE
  ─────────────────────────────

  /docker
    /postgres
      init.sql

  docker-compose.yml

  ─────────────────────────────
  ROOT CONFIG
  ─────────────────────────────

  .env.example
  README.md

  # Control documents (DO NOT DELETE)
  docs/prompts/master_prompt.md
  docs/planning/progress.md
  docs/planning/reconcile_progress.md
  docs/planning/resolved-files.md
  docs/planning/final-project-tree.md
```
