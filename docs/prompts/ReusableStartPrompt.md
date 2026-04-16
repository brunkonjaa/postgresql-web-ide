Read `postgresql-ide/docs/prompts/master_prompt.md` and follow it strictly.

We are building a production-grade PostgreSQL web IDE using a controlled, linear execution model.

Use `postgresql-ide/docs/planning/progress.md` as the phase/status source of truth.

---

CURRENT STATE

- Identify the current phase from `postgresql-ide/docs/planning/progress.md`
- Work ONLY on the first phase that is still marked as TO DO
- Read the DONE list first before starting
- Treat DONE phases as locked unless the current active phase cannot be completed without fixing a verified inconsistency in an earlier phase
- Do NOT re-implement, rewrite, or expand completed phases unless such a fix is strictly required

---

RULES (NON-NEGOTIABLE)

You MUST:
- follow phases in strict order (top → bottom)
- complete ONE phase at a time
- satisfy completion criteria before moving on
- read both DONE and TO DO before producing output
- preserve all completed phases unless a dependency-critical inconsistency is proven

You MUST NOT:
- skip phases
- jump ahead
- generate unrelated components
- partially complete a phase
- invent missing pieces later

If a phase is incomplete or inconsistent:
→ fix it before continuing

---

OUTPUT BEHAVIOR

For the current phase:

1. Execute ONLY that phase
2. Produce full, implementation-ready output for that phase
3. Respect constraints defined in `postgresql-ide/docs/prompts/master_prompt.md`
4. Do NOT move to next phase

---

VALIDATION

Before finishing your response, internally verify:
- all components are defined
- no missing dependencies exist
- output is consistent with previous phases
- requirements from `postgresql-ide/docs/prompts/master_prompt.md` are satisfied

If not:
→ fix before output

---

AFTER COMPLETION

At the end of your response:

- Clearly state:
  PHASE X COMPLETED

- Provide:
  Updated `postgresql-ide/docs/planning/progress.md` section showing:
  - current phase moved to DONE
  - next phase remaining in TO DO

Do NOT modify unrelated phases.

---

CRITICAL RULE

A phase marked DONE is considered locked project state, not regeneration material.

This is not a brainstorming session.

This is controlled system construction.

Incomplete = NOT DONE
