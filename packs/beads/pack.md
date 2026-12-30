---
name: beads
description: "Current-only tracked execution via Beads: Epics, features, tasks, and dependencies copied from the ideas, Beads-authoritative work, and a one-way tasks.md mirror."
use-cases: [work-tracking]
provides:
  agents: []
  skills: [dude-pack-beads-workflow, dude-pack-beads-spec-import]
requires:
  tools: [bd]
hooks:
  - execution-lane
  - definition-exception
---

# Beads Pack

Adds **Tracked Execution** for current-format packages at
`.dude/specs/<feature>/`.

## Provides

- `dude-pack-beads-workflow` — claim / execute / close discipline, the ready
  loop, and the one-way Beads → `tasks.md` mirror. The mirror accepts only the
  supported executable status set (`open`, the in-progress spellings, `blocked`,
  `closed`, `done`) and rejects every other executable status — `deferred` on a
  non-epic issue, `paused`, any future or unknown value, or a missing status —
  before any dry-run report or write, naming the issue id, task key, and
  normalized status and leaving `tasks.md` and its owner ledger unchanged.
- `dude-pack-beads-spec-import` — when and how the ideas get into Beads. The
  script `copy-ideas.mjs` copies Epics, features, open tasks, and dependencies,
  and makes only the missing changes.

## Requires

- The `bd` (Beads) CLI on PATH. The copy of the ideas uses `bd create --graph`
  and `bd batch` and was tried with Beads 1.4.2. On Windows, prefer Dolt server
  mode for `bd init` rather than retrying embedded-Dolt after a CGO failure.

## Tracking your plan

`@dude track` copies the ideas to Beads: each Epic as an `epic`, any other item
as a `feature` below its Epic, and each open task below its item. Beads then
offers only the tasks whose dependencies are finished. The ideas decide about
Epics and dependencies, so a change that someone makes to them directly in Beads
doesn't last. If the ideas contain a mistake, the copy stops before it changes
anything.

Every package in `.dude/specs/` needs exactly one defined flat
`.dude/ideas/*.md` ledger whose exact `spec_path` points to it. Retired paths or
identities are not translated.

After `@dude track`, Tracked Execution is the active lane. Beads is the sole live
board and authority for the readiness, state, and completion of tasks. `tasks.md`
remains reference and portability evidence and may receive only one-way,
non-authoritative Beads-derived mirror updates.

## Install / remove

```bash
@dude add pack beads
@dude remove pack beads
```
