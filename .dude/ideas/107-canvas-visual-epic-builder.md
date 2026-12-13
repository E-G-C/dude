---
title: Visual Epic and Dependency Builder in Canvas
slug: canvas-visual-epic-builder
status: draft
spec_path:
depends-on: dude-canvas-redesign, lightweight-epic-authoring
work_intent: create
work_domain: code
---

# Idea: Visual Epic and Dependency Builder in Canvas

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md`. It adds visual UI in Canvas (`New work -> Epic` and Workbench Epic grouping) so users can declare an Epic across either Lightweight Execution or Beads, pick existing or draft features, wire `depends-on:` prerequisites visually with a live dependency diagram, and record an optional combined check.

At 2026-12-09T16:54:13Z, 2026-12-09T21:50:56Z, and 2026-12-10T14:45:22Z in `089-dude-canvas-redesign`, the user wrote:

> 'd like to adopt the concepts or capabilities options, to "group" or abstract the work in a logical way as Dude supports it currently there is not support in the tha canvas .

> I see Epics associated only wiht beads, that should not be the case. It should an option in either beads or lightweight excecution ( no beads) s

> Epics for example, how to declare one? how to declare dependencies between features in a UI in the new work screen?

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should `New work -> Epic` allow creating new draft prerequisite ideas inline while assembling an Epic, or restrict selection to existing ledgers already in `.dude/ideas/`?
   Answer:
2. Should users also be able to add or remove `depends-on:` links from an existing item's Workbench or Detail view, or keep dependency writes inside `New work` and explicit brainstorm refreshes?
   Answer:
3. How should the live dependency diagram surface validation errors (dependency cycles, resolved/terminal prerequisites, or missing slugs) before submitting an Epic declaration?
   Answer:
4. How should the builder pass the optional combined-check description into `lightweight-epic-authoring` so it lands cleanly in the target draft's `## Idea` section without inventing spec commitments prematurely?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (Canvas UI half of `Features to split out from 089`, item 3). Depends on `dude-canvas-redesign` for Workbench and `New work`, and on `lightweight-epic-authoring` for lane-agnostic Epic semantics and `depends-on:` write-back validation.

### Preserved Prototype And Contract References

- Preserved Round 5 prototype (lane-agnostic Epics Workbench grouping with `Follows` dependency heading and `New work -> Epic` builder from `rev3` through `rev8`): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`), source modules `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-newwork.js` and `r5-work.js`, and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev3/r5v3-epics-lightweight-clearline-1440.png`, `rev3/r5v3-epics-beads-clearline-1440.png`, `rev4/r5v4-epics-follows-1440.png`, and `rev4/r5v4-newwork-epic-builder-1440.png`.
- Continuity rules to preserve: lifecycle numbers reflect capture chronology only (never priority, dependency, or execution order), and Epic membership comes strictly from explicit `depends-on:` declarations rather than inferred prose or title matching (`.dude/specs/094-epic-continuity/spec.md`).
- Round 5 `rev8` is an unapproved brainstorm prototype; production UI changes require explicit mockup approval before UI source is written.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
