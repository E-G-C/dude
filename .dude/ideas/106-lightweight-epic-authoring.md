---
title: Lightweight Epics and Dependency Authoring
slug: lightweight-epic-authoring
status: draft
spec_path:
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

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should Lightweight Epics use `094-epic-continuity`'s ordinary-target-plus-`depends-on:` model directly, or add optional Lightweight Epic grouping metadata so an Epic is distinguishable from an ordinary feature that happens to have prerequisites?
   Answer:
2. What validation, `dude-lint`, and `atomic-file-batch.mjs` rules are needed for authoring and preserving `depends-on:` metadata (including closing the documented `atomic-file-batch.mjs` definition-recovery gap for `depends-on:` on owner ledgers)?
   Answer:
3. What CLI or chat authoring surface (such as explicit brainstorm options, dependency editing, or `backlog.mjs` validation helpers) should declare or update an Epic and its `depends-on:` prerequisites without requiring Beads?
   Answer:
4. When a repository also uses Beads, how should lane-agnostic Epic declarations stay consistent between Markdown ledgers and Beads without turning Beads into a requirement?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (core Markdown and execution-lane half of `Features to split out from 089`, item 3, and `Revision 3 (user choices + lane-agnostic Epics)`).

### Existing Continuity Baseline And Gaps

- Feature `094-epic-continuity` (`.dude/specs/094-epic-continuity/spec.md`) models an Epic in Lightweight Execution as an ordinary target feature that declares member slugs via `depends-on:` and holds the shared goal and combined acceptance check in its own definition, with no separate Epic record.
- Known authoring gaps noted in `.dude/ideas/094-epic-continuity.md` and `.github/skills/dude-lightweight-execution/SKILL.md`: `dude-feature-definition` Brainstorm does not yet specify explicit `depends-on:` authoring workflows, and `atomic-file-batch.mjs` definition recovery still rejects `depends-on:` on an owner ledger.
- Dependency planning and validation baseline: `.github/skills/dude-lightweight-execution/backlog.mjs` (`ship-plan`, missing-prerequisite and cycle diagnostics), `.dude/specs/088-multi-feature-ship/spec.md`, and `.dude/ideas/066-canvas-without-beads.md`.

### Preserved Prototype References

- Preserved Round 5 prototype (lane-agnostic Lightweight and Beads Epics grouping from `rev3` through `rev8`): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`) and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev3/r5v3-epics-lightweight-clearline-1440.png` and `rev3/r5v3-epics-beads-clearline-1440.png`.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
