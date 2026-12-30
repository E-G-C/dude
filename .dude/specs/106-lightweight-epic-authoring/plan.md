# Implementation Plan: Lightweight Epics and Dependency Authoring

## Technical Context

- **Language/Version**: ES2022 JavaScript, JSX, Node.js 24+, Markdown rules.
- **Primary Dependencies**: None added. The `beads` pack uses the project's own `bd`, tried with 1.4.2.
- **Storage**: `epic: true` in an idea's frontmatter, after `depends-on:`. In Beads, `dude:<slug>` in `external_ref`.
- **Testing**: `node:test`, the Canvas browser suites, and one trial with the real Beads program. No test in the repository needs `bd`.
- **Target Platform**: Chat, Canvas, and projects with Beads.
- **Project Type**: Desktop extension, agent rules, and an optional pack.
- **Performance Goals**: Canvas reads no additional file.
- **Constraints**: The core works without the pack. Tasks in Beads keep their text, because the mirror and Canvas read it.

## Guardrail Check

`Workbench` only groups differently and gets shorter texts, so there is no mockup in this express
run. Dude only has to understand what the user means, and scripts do the rest. The change adds no
command and no Epic record. No new guardrail is needed.

## Facts from 2026-12-29

- None of the 35 dependencies in this project names a missing or Closed item, and there is no loop.
- In all 21 ideas with dependencies, `## Coordinator Log` comes after the managed region. The automatic
  repair accepts a log only inside it, so it needs more than the two new keys.
- `app.js` and `app.css` use 430,212 of 432,128 compressed bytes, and 1,024 must stay free.

These calls work with Beads 1.4.2:

| Call | What it does |
| --- | --- |
| `bd list --all --limit 0 --json` | Lists every issue with `external_ref`, `parent`, and `dependencies` (`type`, `depends_on_id`). |
| `bd create --graph <file> --json` | Creates everything or nothing and returns the ID for each key in `ids`. The file has `nodes` (`key`, `title`, `type`, `status`, `priority`, `description`, `external_ref`, `parent_key` or `parent_id`) and `edges` (`from_key` waits for `to_key` or `to_id`). |
| `bd batch`, with one change per line on standard input | Makes all changes or none: `dep add <child> <parent> parent-child`, `dep add <waiting> <needed>`, `dep remove <one> <other>`, `update <id> status=<status>`, `close <id> <reason>`. |
| `bd update <id> --type <type> --title <title> --description <text> --external-ref <reference>` | Changes all four for one issue. Quotes in a title arrive unchanged. |

- `bd ready` doesn't offer a `deferred` entry, but it does offer the tasks below it. If an entry waits
  for one that isn't closed, its tasks wait, too.
- Beads refuses an epic that waits for an entry below it. That's why an Epic's own tasks wait for its
  features, and not its entry.
- In a batch, a closed entry or task can get a parent and stays closed. In a graph file, an edge can
  lead to an existing closed entry (`to_id`) and holds nothing back.
- In a batch, `update <id> status=deferred` opens a closed entry again. What waits for it waits again.
- After `bd update` has changed the type, one batch can replace parent links with `blocks` links in the
  other direction. The way back works, too.
- In a batch, `close` also closes an entry that waits for an open one or has an open one below it, so
  the order of closing doesn't matter.

## Phase 1: Mark, script, and Canvas (T001@7c1e94ab)

1. In `src/skills/dude-engine/lib/feature.mjs`, add `epic` after `depends-on` to
   `CANONICAL_IDEA_KEYS`. Next to `readWorkClassification`, add one reader that returns the
   dependencies and the mark. `inventoryIdeas` reports an `epic:` whose raw value isn't exactly `true`
   as an error, so lint and both publishers refuse it.
2. Also export one list of the keys that must stay byte for byte: all except `status` and
   `spec_path`. `publish-first-definition.mjs` (line 218) and `atomic-file-batch.mjs` (line 830) use
   it, and line 494 of `atomic-file-batch.mjs` uses `CANONICAL_IDEA_KEYS`.
3. Let the automatic repair accept the log in both places: as the last section of the managed region,
   or after it as the last section of the file. That takes a change in `extractManagedCoordinatorLog`
   (`atomic-file-batch.mjs`) and in `assertDefinitionRecoveryOwnerStageConsumedV1`
   (`src/skills/dude-work/recovery.mjs`).
4. Write `src/skills/dude-feature-definition/set-dependencies.mjs`:

   ```text
   node .github/skills/dude-feature-definition/set-dependencies.mjs --root . --idea .dude/ideas/<NNN>-<slug>.md [--depends-on "<slug>, <slug>"] [--epic true|false]
   ```

   - At least one of the two options is needed. `--depends-on` replaces the whole list, and an empty
     value removes the line. `--epic false` removes the mark. What isn't given stays.
   - The check runs before anything is written. It reads the ideas with `collectLifecycleItems` from
     `backlog.mjs` and refuses what FR-008 and FR-009 name. `publish-first-capture.mjs` and the copy to
     Beads import it. It looks only at the item's own dependencies and follows the others just to find
     a loop. `planShipRun` would also refuse a change because of a Closed item further down.
   - Lint doesn't check dependencies. The answer to question 2 rules out new checks, and an old mistake
     in a project would otherwise stop every capture and every close there.
   - The script changes the two lines, puts new ones after `spec_path:` with `depends-on:` first, and
     adds one `brainstorm` line with the UTC time and the old and new values at the end of the log.
   - It writes through `applyAtomicFileBatch`, with the inventory check and `dude-lint` in the rollback,
     like `commit-attachments.mjs`. It prints the recorded values as JSON. If they were already the same,
     it writes nothing.
5. In `src/extensions/dude/lib/projection.mjs`, `item.epic` is `true` or `false` from the idea file, in
   both lanes and for drafts. Remove `computeSharedOutcomeEpics`, `trackedEpicFor`, and
   `issueParentEpicId`. Also remove `epic` from the projection of the selected item, because nothing
   reads it.
6. In `src/extensions/dude/frontend/workbench.jsx`, make one group for each row with the mark, from
   the row and `links.prereqs(row)`. Its second text is only the number of items, and the note above
   the list becomes "An Epic groups the features that one shared goal needs." Then run
   `node scripts/dude-canvas-ui/build.mjs`, sync the assets, and update their hashes and sizes.
7. In `src/skills/dude-feature-definition/SKILL.md`, add `### Dependencies And Epics` at the end of
   `## Brainstorm`:
   - when Dude records a dependency or an Epic (FR-001 to FR-003)
   - how: in the staged ledger for a first capture, with the features before their Epic; for an
     existing idea, the coordinator runs the script
   - that asking for a change in chat counts as an explicit brainstorm of that idea
   - that the reply names what was recorded or removed
   - that definition and re-definition keep both lines byte for byte

   In `## Cross-Feature Continuity`, one new sentence says that `epic: true` records the shared
   outcome, so its definition gets the combined check. It needs its own row in `EPIC_CONTINUITY_RULES`
   in `scripts/current-format-contract.test.mjs`.
8. Remove the "Authoring caveat" from `src/skills/dude-lightweight-execution/SKILL.md`, and name the
   valid value of `epic:` in `src/skills/dude-lint/SKILL.md`.
9. In `docs/commands.md`, say in a few lines under `@dude brainstorm` how to name an Epic or a
   dependency in chat. Add the mark to the `invoice-roundtrip` example, and correct what the page says
   about `Epics` in Canvas.

## After T001: mark the three Epics

This is a step for the coordinator, once T001 is closed. No task may be claimed then, because Work
refuses changed files that its task doesn't list. Run the script with `--epic true` for
`.dude/ideas/102-canvas-interactive-workflows.md`, `.dude/ideas/105-pack-mini-apps.md`, and
`.dude/ideas/108-lane-agnostic-epic-planning.md`. Then check the three groups in Canvas (SC-001).
In each of the three files, only the mark and one log line may be new (SC-002).

## Phase 2: Copy to Beads (T002@d52b08f6)

1. Write `copy-ideas.mjs` next to `beads.mjs` in
   `packs/beads/skills/dude-pack-beads-workflow/`:

   ```text
   node .github/skills/dude-pack-beads-workflow/copy-ideas.mjs --root . [--write] [--bd <command>]
   ```

   1. Run `dude-lint`, then read the ideas, their `tasks.md` files, and the board. Stop with a reason if
      lint fails, if the check from T001 refuses a dependency, if a `tasks.md` has a parser warning, if
      two issues have the same reference or task key, or if a `(Beads: <id>)` tag names no issue.
   2. Work out the difference and print it. Without `--write`, end here.
   3. Correct the type, title, and reference of existing entries with `bd update`. Create all new entries
      and tasks in one `--graph` call. Change links and states in one batch: first remove links, then add
      them, then set states.
   4. Read the board again. If anything is still different, print it and fail.

   Start `bd` without a shell, and pass on its message if a call fails.
2. The script compares this:

   | In the ideas | In Beads |
   | --- | --- |
   | Epic | `epic` with the reference `dude:<slug>` and the first line `idea: <idea path>` |
   | Any other item | `feature` with the same reference and first line, below its Epic |
   | Task that isn't done | `task` below its item's entry, with the text, priority, and state that `planImport` gives it today |
   | An ordinary item needs another item | `blocks` link between their entries |
   | An Epic needs its features | `blocks` link from each of the Epic's own tasks to each feature's entry |
   | Order of the tasks in one `tasks.md` | `blocks` links between the tasks, as today |

   - An entry is `deferred` until its item is finished, and then `closed`. What the item needs doesn't
     matter for this, as in `planShipRun`. For tasks on the board, only the board says whether they are
     done. As in Canvas, every issue with the item's `spec:` line counts as one of its tasks, unless
     it's an `epic`.
   - The ideas decide about every link from an entry or a task to an entry, as long as Dude created both.
     The script adds a `blocks` link only while both sides are open. Between tasks, it only adds the
     links of new tasks.
   - A finished item that isn't on the board gets an entry only as a feature of an unfinished Epic.
   - If an item belongs to several Epics on the board, the one with the first path is the parent.
   - A task that's already there, by its key or its `(Beads: <id>)` tag, only gets a parent if it has
     none.
   - On a board that `plan-import` filled, an `epic` without a reference whose first line is
     `spec: <spec path>` is the entry of this item. It gets the type, title, reference, and first line
     of an entry.

   Everything that looks for work looks for the first line `spec: <spec path>`. Entries have another
   first line, so the mirror, Canvas, and `normalizeBeadsIssue` don't need a change.
3. In `beads.mjs`, remove `plan-import` from the command line. `planImport` stays for the tasks and
   loses the entry, the printed commands, and the refusal of a feature that's already in Beads.
4. In the two `SKILL.md` files of the pack, the script replaces the import steps that Dude does by hand.
   Say when it runs: at the start of `@dude track` and, while the work is in Beads, after a first capture
   that records an Epic or a dependency, after `set-dependencies.mjs` has changed an idea, after a task
   is closed and mirrored, and after an item ends as Closed. Only `@dude track` and the manual import
   start a board. Remove what isn't true: that Beads has no `--spec-id`, that a parent link holds a task
   back, and that only an epic groups work. `scripts/current-format-contract.test.mjs` pins the heading
   `## Import Algorithm`, the sentences on `[P]`, and some code in `beads.mjs`.
5. Correct `packs/beads/pack.md` and the parts on importing in `docs/commands.md`, `docs/workflow.md`,
   and `docs/reference.md`.

## Trial with the real Beads (T002@d52b08f6)

The program is `/private/tmp/bd-tool/bin/bd`. Set `HOME` to a temporary folder, as
`/private/tmp/measure-beads.py` does. The project is a new temporary folder with the bundle and the
pack. After each copy, a second run has to print no difference and leave the board as it is.

| Step | Right result |
| --- | --- |
| Item A is on the board as `plan-import` left it: an `epic` without a reference and two tasks without a parent. The ideas have A and B, and B needs A. Copy. | A's old entry is a `feature` with both tasks below it. Beads offers only A's tasks. |
| Close A's tasks and copy. | A's entry is closed, and Beads offers B's task. |
| Add the Epic E, which needs A and B, and the ordinary item X, which needs E, each with one task. Copy. | A and B are below E, and A stays closed. Beads still offers only B's task. |
| Take the mark off E and copy. Put it back and copy. | First, E is a `feature` that waits for B, and only its task is below it. Then it's an `epic` again, with A and B below it. |
| Close B's task and copy. Close E's task and copy. Close X's task and copy. | Beads offers E's task, then X's task, then nothing. All four entries are closed. |
| Add a task to A and copy. | A is `deferred` again, and B, E, and X stay closed. Beads offers only A's new task. |
