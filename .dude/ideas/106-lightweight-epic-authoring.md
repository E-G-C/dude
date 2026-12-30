---
title: Lightweight Epics and Dependency Authoring
slug: lightweight-epic-authoring
status: defined
spec_path: .dude/specs/106-lightweight-epic-authoring/spec.md
depends-on: epic-continuity
work_intent: create
work_domain: code
---

# Idea: Lightweight Epics and Dependency Authoring

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md`. It makes Epics a first-class optional choice in either Lightweight Execution (Markdown, with no Beads dependency) or Beads, extending Feature `094-epic-continuity` with explicit Epic authoring and `depends-on:` feature dependency declaration.

At 2026-12-09T21:50:56Z in `089-dude-canvas-redesign`, the user wrote:

> I see Epics associated only wiht beads, that should not be the case. It should an option in either beads or lightweight excecution ( no beads) s

At 2026-12-10T14:45:22Z, while discussing `New work`, the user asked:

> Epics for example, how to declare one? how to declare dependencies between features in a UI in the new work screen?

The visual Canvas builder for Epics and dependencies is tracked separately in `canvas-visual-epic-builder`.

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

At 2026-12-29T17:55:46Z, after reading the recommendation for question 4 (record Epics only in the idea files), the user wrote:

> expand more in #4 , I think when epics  are declared in an idea, they should be transalated as peics in beads as well , feel free to explore [gastownhall/beads](https://github.com/gastownhall/beads) for clarifications and aditoinal context

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should Lightweight Epics use `094-epic-continuity`'s ordinary-target-plus-`depends-on:` model directly, or add optional Lightweight Epic grouping metadata so an Epic is distinguishable from an ordinary feature that happens to have prerequisites?
   Recommendation: Give each Epic a mark, including 102, 105, and 108. Canvas then shows only marked items as Epics. Apart from the mark, an Epic stays an ordinary item that needs its features.
   Rationale: Today, Canvas can only guess. With all items shown, it finds 10 Epics, but only 102 and 108 are real, and 105 is missing. Once you can add dependencies with a click, as planned in idea 107, it would be wrong even more often.
   Answer: Give each Epic a mark, including 102, 105, and 108. Canvas then shows only marked items as Epics. Apart from the mark, an Epic stays an ordinary item that needs its features.
2. What validation, `dude-lint`, and `atomic-file-batch.mjs` rules are needed for authoring and preserving `depends-on:` metadata (including closing the documented `atomic-file-batch.mjs` definition-recovery gap for `depends-on:` on owner ledgers)?
   Recommendation: No new checks are needed. But Dude must also be able to correct a mistake in a definition by itself if the item has dependencies or is an Epic.
   Rationale: None of the 35 dependencies in this project is broken, and before a Ship, Dude already refuses broken ones and says why. But if an item has dependencies, Dude can't correct its definition by itself and would have to stop and ask you. As far as the logs show, that hasn't happened yet, but 21 of the 31 newest items have dependencies.
   Answer: No new checks are needed. But Dude must also be able to correct a mistake in a definition by itself if the item has dependencies or is an Epic.
3. What CLI or chat authoring surface (such as explicit brainstorm options, dependency editing, or `backlog.mjs` validation helpers) should declare or update an Epic and its `depends-on:` prerequisites without requiring Beads?
   Recommendation: No new command. In chat, Dude records dependencies and Epics from the conversation and tells the user which ones. In Canvas, the user can select them with the buttons from idea 107. Either way, the same script checks and saves them.
   Rationale: All 35 dependencies and all three Epics came from conversations, so a command would only be one more thing to remember. Dude needs judgment only to understand what you mean. The script does the rest the same way every time and never saves a broken dependency. So far, Dude writes everything into the idea by hand, and its instructions don't say when to record something or that it should tell you.
   Answer: No new command. In chat, Dude records dependencies and Epics from the conversation and tells the user which ones. In Canvas, the user can select them with the buttons from idea 107. Either way, the same script checks and saves them.
4. When a repository also uses Beads, how should lane-agnostic Epic declarations stay consistent between Markdown ledgers and Beads without turning Beads into a requirement?
   Recommendation: A script copies each Epic to Beads as an epic, with its features below it and their tasks below those. The same ideas always give the same result there. If a feature needs another one, Beads makes it wait, too. The idea decides what belongs together, so Canvas shows the same Epics with and without Beads. When the idea changes, the script updates Beads, but a change made directly in Beads doesn't go back into the idea.
   Rationale: Today, Beads doesn't know that one feature waits for another, so it can offer tasks too early. Dude creates an epic there for every single feature, so you can't tell which ones are real Epics. It also enters and connects the tasks by hand, so the result can vary. The new structure worked in a trial with the current version of Beads, which created all of it in one step.
   Answer: A script copies each Epic to Beads as an epic, with its features below it and their tasks below those. The same ideas always give the same result there. If a feature needs another one, Beads makes it wait, too. The idea decides what belongs together, so Canvas shows the same Epics with and without Beads. When the idea changes, the script updates Beads, but a change made directly in Beads doesn't go back into the idea.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (core Markdown and execution-lane half of `Features to split out from 089`, item 3, and `Revision 3 (user choices + lane-agnostic Epics)`).

### Existing Continuity Baseline And Gaps

- Feature `094-epic-continuity` (`.dude/specs/094-epic-continuity/spec.md`) models an Epic in Lightweight Execution as an ordinary target feature that declares member slugs via `depends-on:` and holds the shared goal and combined acceptance check in its own definition, with no separate Epic record.
- Known authoring gaps noted in `.dude/ideas/094-epic-continuity.md` and `.github/skills/dude-lightweight-execution/SKILL.md`: `dude-feature-definition` Brainstorm does not yet specify explicit `depends-on:` authoring workflows, and `atomic-file-batch.mjs` definition recovery still rejects `depends-on:` on an owner ledger.
- Dependency planning and validation baseline: `.github/skills/dude-lightweight-execution/backlog.mjs` (`ship-plan`, missing-prerequisite and cycle diagnostics), `.dude/specs/088-multi-feature-ship/spec.md`, and `.dude/ideas/066-canvas-without-beads.md`.

### Which Steps Are Scripts

A guardrail in `.dude/memory/guardrails.md` applies here: "Prefer deterministic scripts for reproducible parsing, counting, budgeting, validation, state transitions, and rendering; reserve model reasoning for semantic diagnosis and recovery decisions."

Only one step needs judgment: understanding from the user's words, in chat or in `Describe work` (answer 5 in idea 107), that something is an Epic or that one item needs another. With the buttons from idea 107, the user selects it. Everything after that is a script with a fixed result, and the definition must not leave any of it to the agent:

- Saving: One script for chat and Canvas writes the mark and the dependencies into an existing idea. A first capture runs the same check, because only 3 of the 35 dependencies were added after the capture. The check looks at the new values before anything is saved, so a name without an idea, a new dependency on a Closed item, or a loop never gets into the idea. It isn't the check that a Ship uses today (`planShipRun` in `backlog.mjs`), because that one follows the whole chain and would refuse a change here for a Closed item further down.
- Copying to Beads: A script reads the ideas and the board, works out the difference, and makes only the missing changes, so a second run changes nothing. That includes closing a feature's entry once its tasks are done. The script has to recognize entries by a fixed key. Today, that is the spec path, but an idea gets one only when it is defined, and Epic 105 was defined after 103 and 104 were completed. So drafts need a key, too. The trial in `### Epics In Beads` shows that `external_ref` can be that key.
- Showing and ordering: Canvas groups by the mark instead of guessing. The order for a Ship already comes from `planShipRun`. Once work is in Beads, Ship makes no such plan, and the order comes from the copied dependencies.

### Epics In Beads (checked 2026-12-29)

How it translates:

| In Dude | In Beads |
| --- | --- |
| Epic | `epic` |
| Its features | `feature` with the epic as parent |
| Their tasks | `task` with their feature as parent |
| The Epic's own tasks (the combined check) | `task` directly below the epic, waiting for all its features |
| `depends-on:` of an ordinary item | `blocks` dependency between the two features |

The mark recommended in question 1 decides whether `depends-on:` becomes parent links (Epic) or `blocks` (ordinary item). Beads refuses an epic that is blocked by its own child, so an Epic must never get both.

- Tried with Beads 1.4.2 (the latest release) in a temporary folder, with Epic 105, features 103 and 104, and 104 needing 103: `bd ready` offered only the tasks of 103. The task of 104 came after the entry of 103 was closed, and the combined check came last. Then `bd epic close-eligible` closed the epic. Moving 104 out of the epic and removing its dependency later worked, too. An ordinary item can also need an Epic, as 117 needs 105: Beads accepted the `blocks` dependency from the `feature` to the `epic`, and `bd ready` offered the task of 117 only after Epic 105 was closed.
- Beads can create all of it in one call: `bd create --graph plan.json` takes a key for each entry, `parent_key`, and `edges`. With Epic 105, features 103 and 104, and their tasks, all six entries and three dependencies were there after the call, and the result named the ID of each key. With a mistake in the plan, Beads refused it and created nothing.
- For later changes, `bd batch` makes several changes in one transaction, all or nothing. Tried by removing 104's dependency on 103.
- Also tried with 1.4.2: adding to work that is already in Beads works. That is the usual case, because features are defined one after another. The first plan created only feature 103 and set the status of its tasks in the same step: one started, one blocked, and one open. A later plan added a task below 103, with `parent_id` for the existing feature and `to_id` for a dependency on an existing task. Then Epic 105 and feature 104 arrived: `bd batch` moved 103 below the Epic (`dep add <103> <105> parent-child`), and `bd ready` held the task of 104 back.
- `bd list --all --limit 0 --json` returns everything that the script needs to compare: `external_ref`, `parent`, and `dependencies` of each entry. `external_ref` can be the fixed key, also for a draft. Beads accepts the same value twice, so the script has to look for it before it creates an entry.
- What Dude's `beads` pack does differently today:
  - Its import is only half a script. `beads.mjs plan-import` works out the plan, but the agent runs every `bd create` itself, matches each task key to its new Beads ID, and then runs `bd dep`. The commands name the dependencies only in comments. If the feature is already in Beads, `plan-import` stops with an error, so it can't bring over later changes.
  - It creates one deferred `epic` per feature, with no parent links and no dependencies between features.
  - Its rule that a parent link "blocks readiness" isn't true for 1.4.2. Only a blocked parent holds its children back, and parents that are just `deferred` don't hide them either.
  - It has no rule for closing a feature's entry when its tasks are done. But the entry has to be closed, or the features that wait for it never start.
  - It treats every type except `epic` as a task that can be worked on, so `feature` entries have to be left out as well.
  - It says that Beads has no `--spec-id`, but 1.4.2 has it.
- Testing: This project doesn't use Beads, so a real run can only be tried with a temporary board.
- Earlier spec: FR-017 of `.dude/specs/089-dude-canvas-redesign/spec.md` has Canvas show Beads epics and allows no new Epic schema. The definition has to amend it.

### Preserved Prototype References

- Preserved Round 5 prototype (lane-agnostic Lightweight and Beads Epics grouping from `rev3` through `rev8`): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`) and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev3/r5v3-epics-lightweight-clearline-1440.png` and `rev3/r5v3-epics-beads-clearline-1440.png`.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-29T17:08:34Z - brainstorm: The user asked on a card in Canvas for recommendations on all four open questions. Questions 1 to 4 now each have one, and none of them is answered yet.
- 2026-12-29T17:59:38Z - brainstorm: The user wants Epics from an idea to become epics in Beads, too. Recommendation 4 now says so, and no question is answered yet.
- 2026-12-29T23:11:35Z - brainstorm: The user asked whether the approach is deterministic. Recommendations 3 and 4 now say which steps are scripts, and no question is answered yet.
- 2026-12-29T23:42:24Z - brainstorm: The user accepted the recommendations for questions 1 to 4 on the card in Canvas, so no question is open. Adding to work that is already in Beads was tried and works.
- 2026-12-29T23:58:35Z - define: Created the first definition at .dude/specs/106-lightweight-epic-authoring/spec.md with plan.md and tasks.md. T001@7c1e94ab adds the mark, the script that checks and saves it with the dependencies, the Epics in Canvas, and the rules for Dude. T002@d52b08f6 copies the ideas to Beads. In the notes, the check for saving is corrected: it looks at the new values first and isn't the one that Ship uses.
- 2026-12-30T01:01:03Z - ship: Express run, started by the user in the Ship dialog in Canvas. Changes to the look, the screens, and the architecture are allowed. Commit, push, and merge stay with the user.
- 2026-12-30T01:01:03Z - ship: Decisions by Dude in this express run. The item gets a spec, because it is a bigger one. It gets no mockup, because `Workbench` only groups differently and gets shorter texts. It has two tasks, so that each gets one test and one review.
- 2026-12-30T01:01:03Z - ship: Decision by a separate Reviewer run in the user's place: `@dude import tasks from .dude/specs/<feature>/ into Beads` copies everything, like `@dude track`, because the same ideas have to give the same result, and after any import, Dude works only on what is in Beads.
- 2026-12-30T01:01:03Z - ship: Decision by a separate Reviewer run in the user's place: in Beads, an item in several Epics is below the one that was captured first. Refusing a second Epic would let a limit of Beads restrict projects without it.
- 2026-12-30T01:01:03Z - ship: Decision by a separate Reviewer run in the user's place: a Closed item counts as finished in Beads, because Canvas already leaves Closed items out of "Waiting on". `@dude ship` still refuses them.
- 2026-12-30T01:01:03Z - ship: Decision by a separate Reviewer run in the user's place: `dude-lint` does not check dependencies, because answer 2 says that no new checks are needed.
- 2026-12-30T01:01:08Z - work: Claimed T001@7c1e94ab for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-30T01:39:12Z - work: Closed T001@7c1e94ab. The Tester passed all 16 checks, and an independent Code Reviewer accepted it without findings.
- 2026-12-30T01:39:12Z - work: Marked 102, 105, and 108 as Epics with the new script, as answer 1 asks for. Their dependencies stay as they were.
- 2026-12-30T01:39:18Z - work: Claimed T002@d52b08f6 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-30T03:03:26Z - ship: Two more decisions from the definition. A separate Reviewer run asked in the user's place that the copy to Beads also runs after a new Epic is captured and after an item ends as Closed, or work would start late. Dude decided that an item counts as finished in Beads by its own stage, because Ship and Canvas do the same.
- 2026-12-30T03:03:26Z - work: Closed T002@d52b08f6. In the first round, the Tester passed all 16 checks with the real Beads 1.4.2, and the Code Reviewer rejected it for one problem: a found bug that mentions a task counted as a second issue of this task and stopped every later copy. After the correction, the Tester passed the 7 checks of what was corrected.
- 2026-12-30T03:03:26Z - work: The feature is complete. A new Reviewer run that made none of the decisions approved the whole change, found nothing beyond the limits, and left no findings. The Rubber Duck retrospective is in the package. Not tested: whether Dude recognizes Epics and dependencies in a real chat, and Canvas inside the Copilot app. Nothing is committed, because that stays with the user.
- 2026-12-30T04:10:54Z - work: On the card, the user chose to have the small leftovers fixed before the merge. Canvas now shows titles as written, a Beads issue without a description no longer hides the whole board, two core sentences allow the copy after a close, and three places in the guide are current. The Tester passed all checks, and a Code Reviewer approved.
