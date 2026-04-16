# reconcile_progress.md (FINAL ENFORCED VERSION)

## Execution Position

This file governs the FINAL reconciliation and materialization phase.

It operates AFTER Phase 01–14 completion.
It operates BEFORE any filesystem build (CLI AI or fresh chat).

This file is NOT advisory.
This file is ENFORCEMENT.

---

## AUTHORITY ORDER (STRICT AND FINAL)

The system MUST be interpreted in this exact order:

1. docs/prompts/master_prompt.md
2. docs/planning/reconcile_progress.md
3. docs/planning/final-project-tree.md
4. docs/planning/resolved-files.md
5. docs/planning/progress.md (status only)

No file outside this list has ANY authority over build output.

---

## CORE EXECUTION RULE

CLI AI MUST NOT:

* re-run phase logic
* re-interpret phase outputs
* generate alternative implementations
* merge systems heuristically
* guess missing pieces

CLI AI MUST:

1. read control files
2. apply ALL resolutions deterministically
3. materialize final filesystem EXACTLY

---

## ZERO-AMBIGUITY RULE

At the end of reconciliation:

* every file has EXACTLY one canonical source
* every route has EXACTLY one owner
* every service has EXACTLY one implementation

If ANY ambiguity exists → BUILD MUST STOP

---

## PHASE FILE HANDLING (STRICT)

Phase files (Phase01Test.md → Phase14Test.md):

* are HISTORICAL ONLY
* are NOT executable instructions
* are NOT authoritative

They may ONLY be used for:

* extracting logic
* resolving conflicts already defined in `docs/planning/resolved-files.md`

If a phase artifact is NOT explicitly:

* referenced
* merged
* or retired

→ it MUST be treated as RETIRED

---

## FILE SYSTEM MATERIALIZATION RULE

CLI AI MUST:

* create ONLY files listed in `docs/planning/final-project-tree.md`
* NEVER create files outside the tree
* NEVER duplicate file paths

If a file is NOT in the tree:
→ it MUST NOT exist

---

## CREATE-LATER ENFORCEMENT

If `docs/planning/resolved-files.md` marks a file as `create-later`:

CLI AI MUST:

* NOT create it
* NOT stub it
* NOT partially implement it

Violations include:

* docker-compose.yml
* Dockerfiles
* init.sql
* README.md

---

## LANGUAGE ENFORCEMENT

Backend MUST be:

* TypeScript ONLY

MANDATORY:

* ALL `.js` files MUST NOT exist
* ALL runtime code MUST be `.ts`

If `.js` is encountered:
→ it MUST be ignored or retired

---

## API ENFORCEMENT

ALL routes MUST:

* use `/api/v1/...`

FORBIDDEN:

* `/api/*` (non-versioned)
* `/metadata/*`
* `/data/*`
* `/health`

If detected:
→ they MUST NOT be materialized

---

## ROLE SYSTEM ENFORCEMENT

ONLY allowed values:

* read_only
* read_write

FORBIDDEN:

* read-only
* read-write

If found:
→ MUST be converted

---

## DUPLICATE SYSTEM ELIMINATION

For each concern:

* query
* transaction
* grid
* explorer
* history
* analysis

There MUST be:

* ONE route file
* ONE service file

If multiple exist:
→ ONLY canonical one from `docs/planning/resolved-files.md` survives

ALL others → MUST be retired

---

## IMPORT / DEPENDENCY SAFETY

After renaming and consolidation:

CLI AI MUST ensure:

* ALL imports resolve
* NO missing files
* NO circular dependencies

If import points to retired file:
→ MUST be rewritten to canonical file

---

## QUERY CONTRACT ENFORCEMENT

FINAL response shape is FIXED:

{
"executionId": "string",
"command": "string",
"rowCount": 0,
"rows": [],
"affectedCount": 0,
"executionTimeMs": 0,
"limited": false
}

ANY deviation is INVALID

---

## FRONTEND API ENFORCEMENT

Frontend MUST:

* use ONLY client/src/api/api.ts
* call ONLY `/api/v1/...`

FORBIDDEN:

* direct fetch calls outside API client
* legacy endpoint usage

---

## FAILURE CONDITIONS (HARD STOP)

Build MUST STOP if ANY of the following occur:

* duplicate files for same concern
* mixed JS/TS backend
* non-versioned routes exist
* unresolved phase artifacts remain
* create-later files are generated
* imports reference non-existent files

---

## FINAL GUARANTEE

If ALL rules are followed:

* system is deterministic
* system is conflict-free
* system is fully materializable

If ANY rule is violated:
→ system is UNSAFE for CLI AI
