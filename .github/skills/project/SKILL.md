---
name: "project"
description: "Project-specific domain knowledge, conventions, and patterns. Update this skill as the project evolves so Dude and specialists can use it as shared context."
---

# Project Knowledge

## Project Shape

- **Domain**: reusable Dude bundle for markdown-based multi-agent feature definition plus optional lightweight or Beads-tracked execution
- **Primary artifacts**: core source under `src/`, pack source under `packs/` (the catalog folder that `packs_path` names), generated dogfood engine files under `.github/`, user docs, and project state under `.dude/`
- **Coordinator**: `@dude` owns routing, memory, skills, and team management
- **Current roster**: core is the coordinator, `@dude-spec-lead` (definition), and `@dude-reviewer` (readiness). Domain specialists come from installed packs — this repo uses the `authoring` pack (bundle-authoring smiths) and the `coding` pack (coder, tester, architect, code-reviewer).
- **Default first-run path**: ask whether the user wants to implement now or just define; if they want implementation and do not explicitly ask for Beads, default to Lightweight Execution, otherwise start with Definition Only

## Working Conventions

- The human decides desired outcome, hard constraints, and approvals; Dude owns normalization, routing, metadata bookkeeping, and handoff.
- If the user's first substantive request already answers the three onboarding questions, treat onboarding as satisfied and move directly to the next workflow step.
- `@dude brainstorm <idea>` is the sole intake command; it creates or refreshes one direct `.dude/ideas/<NNN>-<slug>.md` working ledger before definition. The normal selector is the exact unnumbered frontmatter `slug:`; an explicit idea path must match the direct ledger exactly.
- First definition reuses the selected ledger's `<NNN>` and exact slug for `.dude/specs/<NNN>-<slug>/`. For package-bound work, carry the resolved exact owner path and require exact `spec_path:` ownership; never infer an owner from a number, slug, filename, or package name.
- A lifecycle number records capture chronology only. It never determines priority, dependency, backlog or roadmap order, task phase, readiness, dispatch, or execution order.
- Refresh `.dude/specs/<feature>/` artifacts via `@dude define` instead of hand-maintaining generated state.
- `@dude status` is a read-only orientation command across definition, Lightweight Execution, and Tracked Execution; it must not import or mutate work.
- `status:`, `spec_path:`, and `## Coordinator Log` are Dude-maintained workflow metadata.
- `@dude track` means import or resume tracked execution in Beads; it does not compile the app.
- When Beads is unavailable or intentionally not used, `.dude/specs/<feature>/tasks.md` is the first-class markdown execution board.
- Supporting checklist files are advisory during Lightweight Execution; `tasks.md` remains the single live execution board before import, and any Dude-generated board region inside that file is derived guidance rather than a second board.
- In Lightweight Execution, canonical task headers may use `[ ]`, `[~]`, `[!]`, and `[x]`, with optional indented `deps:` and `blocked-by:` metadata lines.
- In Lightweight Execution, only the coordinator mutates task-state glyphs or task metadata after routed workflow changes and fresh verification evidence.
- Lightweight task lines use durable task IDs such as `T001@a1b2c3d4`.
- One bounded task may combine closely related code, tests, and docs when one fresh verification step proves the slice.
- Once imported, Beads is the only live execution board and source of truth. `tasks.md` may be kept updated only as a one-way, non-authoritative Beads mirror for portability and fallback.
- After Dude closes Beads work, mirror the Beads result back to the matching canonical task unit in `tasks.md` when the durable task key maps cleanly. Regenerate any derived board region, record the write-back in the uniquely owning idea's Coordinator Log, and run `dude-lint`.
- Use explicit `@dude sync Beads to tasks.md` for stale mirrors, manual Beads changes, or planned fallback from Tracked Execution to Lightweight Execution.
- Typed `@dude flag` prefixes are preferred, but plain-language blocker reports should still be classified when the intended type is clear.
- Guardrail ratification accepts `accept`, `edit`, `reject`, or `skip`; `skip` means continue with bundle defaults only.
- For clearly solo, exploratory, or hobby-style repos, inferred candidate guardrails should stay minimal.
- If guardrail inference yields no new project-specific entries beyond bundle defaults, continue definition without a separate guardrail pause.
- Surface the Windows Dolt server-mode path early whenever tracked execution is being enabled.
- Users may not know when worktrees would help; if a risky/high-churn change or truly independent parallel work would materially reduce risk or checkout contention, Dude may suggest them briefly with the concrete benefit and a simpler fallback instead of waiting for the user to ask.
- Ask the smallest set of questions that materially change scope, constraints, approvals, or routing.
- New Dude project-state reads and writes use only the current `.dude/ideas/`, `.dude/specs/`, `.dude/metadata/`, `.dude/memory/`, and `.dude/state/` surfaces. Older Dude layouts require external or manual recovery rather than an in-bundle migration workflow.

## Domain Knowledge

- This repository's primary deliverable is the reusable Dude bundle itself. Edit core in `src/`, catalog packs in `packs/`, and docs directly; rebuild generated `.github/` core output with `node scripts/build-dev.mjs`.
- `.dude/metadata/bundle-manifest.md` is the sole manifest for source dogfood, upgrades, and releases; no alternate compatibility manifest endpoint is read or emitted.
- First-time users are often unfamiliar with Beads, guardrails, `spec_path`, when `tasks.md` is live versus mirrored, what `[ ]` / `[~]` / `[!]` / `[x]` mean, and why a generated board region may appear there; prefer plain language, short examples, and explicit file ownership.
- Guardrail ratification is a normal pause point in definition, not a failure state.
- A lean definition package is valid; omit placeholder artifacts for domains that do not materially apply.
- If an idea clearly spans several bounded outcomes, split or narrow it before definition instead of letting one idea ledger become a roadmap.
