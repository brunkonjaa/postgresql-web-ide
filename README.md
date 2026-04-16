# PostgreSQL Web IDE

A browser-based PostgreSQL workspace for querying, exploring, and gradually growing into a fuller IDE experience.

![Status](https://img.shields.io/badge/status-work%20in%20progress-2f6fed)
![Frontend](https://img.shields.io/badge/frontend-React%20%2B%20Vite-61dafb)
![Backend](https://img.shields.io/badge/backend-Fastify%20%2B%20TypeScript-1f2937)
![Database](https://img.shields.io/badge/database-PostgreSQL-336791)
![AI-Assisted](https://img.shields.io/badge/process-AI--assisted%20build-0f766e)

## Project Snapshot

- Status: active work in progress
- Main app folder: `postgresql-ide/`
- Frontend build: working
- Backend build: working
- Full local runtime: requires a reachable PostgreSQL instance

## What This Repo Is

This repository is the build space for a browser-based PostgreSQL IDE focused on practical database work:

- browse database objects
- write and run SQL
- inspect query results
- explore schemas and tables
- work toward grid editing, exports, query analysis, and transaction tooling

The main project lives in `postgresql-ide/`.

## How This Started

This project began in a very ordinary moment.

I was eating breakfast, thinking about going into town to buy more vape liquid, when I came across a social media post saying that a web-based PostgreSQL IDE would be a great thing to build for personal use.

That was enough to change the direction of the day.

I stayed home, followed the idea, and roughly 24 hours later this repository existed.

So this project did not begin as a formal product plan. It began as curiosity, momentum, and the decision to actually stay with an idea long enough to turn it into something real.

## Why This Project Matters To Me

This repository is not only about building a PostgreSQL web IDE.

It is also a personal project about learning how to use AI properly as a real tool.

Part of the goal here has been to move away from unhelpful patterns like:

- "you silly AI, that's not what I asked"
- "make me a ready-made project and somehow make it all work"

Instead, I wanted to practice a better way of working:

- thinking through the architecture first
- writing clearer prompts
- setting constraints and structure
- iterating deliberately
- reviewing and correcting outputs with intention

So in a very real sense, this project is doing two jobs at once:

1. building the software itself
2. teaching me how to work with AI more meaningfully, patiently, and effectively

I see that second part as just as important as the code.

## Current Stack

- Frontend: React, Vite, TypeScript, Zustand, Monaco Editor
- Backend: Fastify, TypeScript, `pg`, Zod, JWT
- Database: PostgreSQL

## Screenshots

UI screenshots are still to come.

Once the next round of PostgreSQL-backed flows is in place, this section will show:

- the main IDE layout
- the SQL editor and results flow
- schema browsing and object exploration
- the grid editing experience

## Feature Checklist

### Current foundation

- [x] React + Vite frontend scaffold
- [x] Fastify + TypeScript backend scaffold
- [x] shared project structure for client/server work
- [x] auth flow foundation
- [x] SQL editor shell
- [x] object explorer shell
- [x] query results panel
- [x] data grid foundation
- [x] backend route/service/validator structure

### Still in progress

- [ ] full PostgreSQL-backed end-to-end local flow
- [ ] polished database connection/setup workflow
- [ ] exports fully tested against a live database
- [ ] transaction workflow fully exercised
- [ ] query analysis workflow fully exercised
- [ ] repo packaging for easier first-run onboarding

## Repository Layout

```text
.
├── README.md
├── .gitignore
├── docs
│   ├── prompts
│   │   ├── MASTER PROMPT.md
│   │   └── ReusableStartPrompt.md
│   └── session
│       └── next_session.md
└── postgresql-ide
    ├── client
    ├── server
    ├── .env.example
    ├── docs
    │   ├── planning
    │   │   ├── final-project-tree.md
    │   │   ├── progress.md
    │   │   ├── reconcile_progress.md
    │   │   └── resolved-files.md
    │   └── prompts
    │       ├── CLI_AI_First_Prompt.txt
    │       └── master_prompt.md
    └── test_files_used_in_production
```

## Status

This project is not a finished product yet.

Right now:

- the codebase is structured and buildable
- the frontend can be served locally
- the backend needs a reachable PostgreSQL instance to run end-to-end

## Current Limitations

- no finished infrastructure setup yet
- no final Docker-based local workflow yet
- backend runtime still depends on having PostgreSQL available and reachable
- documentation is improving, but first-run setup is not fully polished yet

## Getting Started

### 1. Go into the project

```bash
cd postgresql-ide
```

### 2. Install dependencies

```bash
cd client && npm install
cd ../server && npm install
cd ..
```

### 3. Configure environment

Copy the example file and adjust it for your PostgreSQL instance:

```bash
cp .env.example .env
```

Important values:

- `DB_HOST`
- `DB_PORT`
- `DB_USER`
- `DB_PASSWORD`
- `DB_NAME`
- `JWT_SECRET`
- `QUERY_TIMEOUT_MS`
- `MAX_RESULT_ROWS`

### 4. Run the backend

```bash
cd server
npm run dev
```

### 5. Run the frontend

In a second terminal:

```bash
cd client
npm run dev
```

## Build Commands

Frontend:

```bash
cd postgresql-ide/client
npm run build
```

Backend:

```bash
cd postgresql-ide/server
npm run build
```

## Notes

- The project structure was built from the planning and control documents inside `postgresql-ide/docs/`
- Some infrastructure files are still intentionally deferred
- This repo is best understood as an actively built scaffold moving toward a fuller IDE

## Roadmap

### Near-term

- get the backend running cleanly against a real PostgreSQL instance
- verify login, health, query execution, and grid flows end to end
- improve setup ergonomics so the project is easier to run on a fresh machine

### After that

- tighten the UI and workflow polish
- expand data editing and analysis behavior
- add missing infrastructure/docs pieces
- continue shaping the repo into a cleaner, more complete developer tool

## Near-Term Goal

Continue building on top of the current scaffold toward the next implementation phases, with PostgreSQL-backed end-to-end flows as the next practical milestone.
