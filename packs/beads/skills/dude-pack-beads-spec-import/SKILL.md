---
name: "dude-pack-beads-spec-import"
description: "Use when ideas, Epics, dependencies, or tasks have to get into Beads: at the start of @dude track, for @dude import tasks from .dude/specs/<feature>/ into Beads, and, while the work is in Beads, after an Epic or a dependency was recorded or changed in an idea and after a task or an item was closed. Also when copy-ideas.mjs stops with [FAIL]."
---

# Spec Import To Beads

`copy-ideas.mjs` copies the ideas to Beads: entries for Epics and features, the dependencies between them, and their open tasks. Never do this by hand with `bd`. Run the script, report its result, and handle what `## What Needs Judgment` names.

## When To Run

- At the start of `@dude track` and for `@dude import tasks from .dude/specs/<feature>/ into Beads`. Only these two start a board. Both copy everything, not only `<feature>`. The import ends with your report; `@dude track` continues with `### Work Loop` in `dude-pack-beads-workflow`.
- While the work is in Beads (Tracked Execution):
  - after a first capture that records an Epic or a dependency
  - after `set-dependencies.mjs` (`dude-feature-definition`, `### Dependencies And Epics`) has changed an idea
  - after a task is closed and mirrored, also when it was closed by hand and `@dude sync Beads to tasks.md` mirrors it
  - after an item ends as Closed

Never skip the last two. An entry closes only through this script, and the features that wait for it start only then.

## Import Algorithm

1. Run the script:

   ```bash
   node .github/skills/dude-pack-beads-workflow/copy-ideas.mjs --root . --write
   ```

   It runs `dude-lint`, compares the ideas and their `tasks.md` files with the board, makes only the missing changes, and fails if something is still different afterwards. A second run changes nothing. Without `--write`, it only prints the changes. `--bd <command>` names another `bd` program.
2. Report its line with the numbers, not every change. After `@dude track` or an import, add how many tasks are ready (`bd ready --json`).
3. On `[FAIL]`, report the reason, correct it, and run the script again. In the first three cases below, it has written nothing.
   - Lint fails, or a `tasks.md` is malformed: correct it through `dude-feature-definition`.
   - A dependency is wrong: correct it with `set-dependencies.mjs`.
   - Two issues stand for the same item or task, or a `(Beads: <id>)` tag names no issue: ask the user what is right, and never guess.
   - Beads reports an error, or something is still different: run it once more, because the next run does the rest. If that fails, too, stop and report it.

## What Is In Beads

| In the ideas | In Beads |
| --- | --- |
| Epic (`epic: true`) | `epic` |
| Any other item | `feature`, below its Epic if it has one |
| Task that is not done | `task`, below the entry of its item |
| An ordinary item needs others | Its entry waits for their entries |
| An Epic needs its features | The Epic's own tasks wait for the entries of all its features |

- An entry is an `epic` or a `feature` with the reference `dude:<slug>` (`external_ref`) and the first line `idea: <idea path>`. It is never work: it is `deferred` while its item is unfinished and `closed` once it is finished.
- An item has an entry if it is defined and has open tasks, if it is an unfinished Epic or a feature of one, or if it is unfinished and one of these needs it. Drafts count, too.
- The script changes neither the state of a task nor an issue that someone else made. On a board that Dude filled earlier, it takes over the old feature entries (type `epic`, first line `spec: ...`) and the tasks.
- The ideas decide about Epics and the dependencies between items. If someone changes these directly in Beads, the next run undoes it, so make the change in the idea.

## Canonical Feature Identity

A feature is identified by the exact `spec_path:` of the one defined idea that owns it, such as `.dude/specs/001-feature-name/spec.md`. Never infer the owner from a number, slug, file name, or folder. In Beads, `spec: <spec_path>` is the whole first line of the description of each of its tasks. Compare the whole line, because `.dude/specs/x/spec.md-collision` is a different feature, and search all issues with `bd list --all --limit 0 --json`.

## Task Headers

Every canonical task header in `tasks.md` matches this pattern (Python `re` syntax):

```
^- \[( |~|!|x)\] (T\d{3,}@[a-z0-9]{8}) (\[P\] )?\[(US\d+|Shared)\] (.+)$
```

Indented `deps: ...` and `blocked-by: ...` lines belong to the header above them. The script copies `[ ]`, `[~]`, and `[!]` tasks with their state; `[x]` tasks stay in `tasks.md` as history. A task with a `(Beads: <id>)` tag, such as discovered work, already has its issue.

`[P]` marks an independence candidate; import metadata never authorizes dispatch or fan-out.

## What Needs Judgment

- `[P]` tasks do not depend on sibling tasks unless `deps:` or the source text states a real blocker. The script does not search the text for blockers, so add such a blocker to `deps:` before the task is copied.
- After a re-definition, the script adds the new tasks but leaves the text, state, and links of existing ones as they are. Carry changes over with `bd`, and close a dropped task with that reason, because an open one keeps its item unfinished.
- If a re-definition leaves `[x]` tasks that no longer match the current ones one-to-one by task key, or an item's `spec_path:` has changed since its tasks were copied, settle that with the user before the next run: say which keys survived, changed, or are ambiguous, and ask which completions still count.
