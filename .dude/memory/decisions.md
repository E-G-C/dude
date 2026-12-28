# Dude Decisions

Durable project and process decisions that Dude should preserve.

## Entries

### Lanes And Onboarding

- Brainstorm-first workflow: `@dude brainstorm <idea>` assigns the next permanent lifecycle number and captures one flat `.dude/ideas/<NNN>-<slug>.md` ledger with user-controlled `## Idea`; the exact unnumbered frontmatter `slug:` remains the semantic selector, and `@dude define <slug>` reuses that number for `.dude/specs/<NNN>-<slug>/`. `@dude track` remains the normal handoff into Beads, with explicit manual import as a fallback.
- First-run default and onboarding: in a fresh repo with no active `.dude/ideas/` or `.dude/specs/` artifacts, open with the three onboarding questions (one feature vs many, implement-now vs define, hard constraints); skip any already answered by the first request. Default to Definition Only for a single small feature, or Lightweight Execution when implementation is requested without Beads, and ask humans only outcome-changing questions.

### Lightweight And Tracked Execution

- Lightweight Execution and task units: without an active Beads import, `.dude/specs/<feature>/tasks.md` is the live board. Canonical state lives in phased task units below the derived Dude board fence using durable IDs (`T001@a1b2c3d4`), four glyphs (`[ ]`, `[~]`, `[!]`, `[x]`), and optional `deps:`/`blocked-by:` lines; supporting checklists stay advisory. Only the coordinator mutates task glyphs, metadata, and `bd close` after fresh verification evidence or routed workflow changes.
- After Beads import: Beads is the sole live execution board and source of truth, and `tasks.md` is a one-way, non-authoritative mirror. On close, the coordinator mirrors matching durable task keys to `tasks.md`, regenerates the derived board, logs the write-back in the uniquely owning idea's Coordinator Log, and runs `dude-lint`. Parallel execution stays an internal coordination decision.
- Optional continuous work: `@dude work` is an execution accelerator inside whichever lane is currently live (`bd ready` or `tasks.md`), not a separate workflow lane. It never imports features, auto-commits, edits user intent, or creates a new state file; its sole definition-write exception is Work-authorized unchanged-intent derived-artifact repair in Lightweight under autonomous recovery. `dude-work` owns current budgets, recovery, and stop rules.

### Definition Packages

- Definition packages and lifecycle numbering: create only artifacts that materially apply (lean by default). First brainstorm allocates `max(valid direct idea and package numbers) + 1`, never reuses lower gaps, and stops at `999`; first definition reuses that ledger's number. `status:`, `spec_path:`, and `## Coordinator Log` are Dude-maintained workflow metadata.

### Guardrails

- Project-wide guardrails live in `.dude/memory/guardrails.md`. When only bundle defaults exist, `@dude-spec-lead` may infer minimal candidate guardrails from repo and definition context (kept minimal for solo or exploratory repos); outside explicit Ship, `skip` continues with bundle defaults only, and zero candidates means no pause.

### Optional Disciplines

- Optional disciplines (worktrees, TDD) are opt-in and not part of the default workflow. Recommend a worktree only when isolation materially reduces risk or checkout contention for risky/high-churn or independent parallel work; if declined, do not repeat the suggestion in the same session unless conditions change.

### Verbs And Blockage

- Maintenance verbs and blockage classification: `hire`, `remember`, `remove`, single-artifact `import` (`dude-bundle-import`, separate from whole-bundle `dude-portability`), explicit manual import, and explicit `sync Beads to tasks.md` remain coordinator-maintenance verbs; `@dude status` is read-only across all lanes. Prefer typed blocker prefixes (`spec-gap`, `plan-gap`, `contract-mismatch`, `test-failure`, `external-dependency`), while accepting clear plain-language reports.

### Identity And Reconciliation

- Canonical feature identity and reconciliation: the uniquely owning idea's exact `spec_path` must match the sibling spec or Beads `spec:` prefix (`dude-pack-beads-spec-import` `## Canonical Feature Identity`). Matching numbers, slugs, or filenames never infer ownership, and lifecycle numbers show capture chronology only. If `spec_path` changes after import or checked Lightweight history exists, reconcile by durable task key and pause `@dude track` to confirm any ambiguous checkmarks.

### Architecture And Packs

- Generic-core refactor: the coordinator core is domain-agnostic (`dude`, `dude-spec-lead`, `dude-reviewer`; legacy `dude-lead` and `dude-tester` were removed and fail `dude-lint`). Software specialists live in the `coding` pack and bundle-authoring smiths live in the `authoring` pack. Vocabulary A stands: keep `spec.md`, `plan.md`, and `tasks.md`, with domain artifacts optional.
- Pack catalog fetch policy (Feature 096): releases do not vendor the pack catalog; the local catalog is the folder named by the bundle manifest's `packs_path` (default `packs/`). When absent locally, `compose add` and `compose list` fall back to fetching that same folder from `source_repo` / `source_ref` (`source_ref: main` intentionally tracks the latest catalog, overridable via `--ref`; `--no-fetch` forces local-only). `--source` is read as given for a custom pack or folder of packs rather than a catalog root.

### Release

- Tag-driven release versioning is the project standard for both GitHub Actions and Azure Pipelines: derive the package version from the `v*` tag before packaging, and sync `package.json` plus `package-lock.json` back to the default branch (direct push when allowed, PR fallback when branch protection blocks it). Package version write-back applies to npm projects using the release pack, not to the Dude source manifest (see [context.md](context.md)).

### Current-Only Supersessions

- Current-only workflow: `@dude brainstorm <idea>` is the sole intake command, and `@dude define <slug>` promotes that exact ledger with the same lifecycle number. The supported lifecycle verbs are `brainstorm`, `define`, `track`, `work`, `flag`, `status`, `diff`, and `self-check` with no active compatibility aliases; project state uses canonical `.dude/` surfaces only, and older layouts require external/manual recovery.

### UI Components And Canvas Approvals

- shadcn/ui components: scopes `src/extensions/dude/frontend`. Route component work in these scopes to `dude-pack-shadcn-specialist`. Appearance stays with the selected theme of each scope. shadcn CLI through the project package runner: allowed.
- Click-first Canvas approvals (Feature 113): route non-destructive approvals and plan confirmations (such as Ship prerequisite plans) through click-first A2UI `scope_choice`. Keep Canvas `permission` approvals click-first (`Action summary`, collapsed `Technical details` for untruncated IDs and 64-character target revisions, unchecked deliberate consent checkbox plus `Approve`, and zero-typing `Decline` with optional note), binding `{ operation, targets, confirmation }` underneath while reserving literal typed confirmation for Side chats and chat-only sessions without Canvas.
