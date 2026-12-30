---
title: Lane-Agnostic Epics and Visual Planning
slug: lane-agnostic-epic-planning
status: draft
spec_path:
depends-on: lightweight-epic-authoring, canvas-visual-epic-builder
epic: true
work_intent: create
work_domain: code
---

# Idea: Lane-Agnostic Epics and Visual Planning

## Idea

This idea is an ordinary target feature under Feature `094-epic-continuity` representing the Lane-Agnostic Epics and Visual Planning Epic split out from `.dude/ideas/089-dude-canvas-redesign.md`. It connects Markdown/lane-agnostic Epic authoring (`lightweight-epic-authoring`) with Canvas's visual Epic and dependency builder (`canvas-visual-epic-builder`) so users can plan an Epic visually without Beads and rely on consistent Workbench grouping, `@dude status`, and `@dude ship` ordering.

At 2026-12-09T21:50:56Z and 2026-12-10T14:45:22Z in `089-dude-canvas-redesign`, the user wrote:

> I see Epics associated only wiht beads, that should not be the case. It should an option in either beads or lightweight excecution ( no beads) s

> Epics for example, how to declare one? how to declare dependencies between features in a UI in the new work screen?

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should the combined check verify both a Lightweight-only workspace (no `.beads/` database present) and a Beads-enabled workspace to confirm lane-agnostic behavior in both environments?
   Answer:
2. Which exact fields must agree between `backlog.mjs ship-plan`, `@dude status`, and Canvas Workbench Epic grouping (prerequisite order, completed-prerequisite skipping, cycle diagnostics, and combined-check visibility)?
   Answer:
3. Should the combined verification include a read-only `@dude ship` plan check against the Canvas-authored Lightweight Epic without triggering live execution?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Feature 094 Shared-Outcome Target (Epic 3)

This draft follows `.dude/specs/094-epic-continuity/spec.md`: it models an Epic as an ordinary target feature declaring its prerequisite slugs in `depends-on:`. Completing the prerequisites satisfies dependencies only; claiming the combined outcome requires this target's own definition, Work verification, and independent review to pass its combined check.

- **Shared outcome:** Let users declare a lane-agnostic Epic and feature dependencies visually in Canvas without Beads, see the Epic grouped consistently in Workbench, and have `@dude status` and `@dude ship` honor its prerequisite order and combined check.
- **Candidate combined end-to-end check:** Author a Lightweight Epic with two prerequisite features in Canvas, verify `backlog.mjs ship-plan` and Workbench grouping agree, and confirm no Beads database is required.
- **Declared prerequisites:** `lightweight-epic-authoring` and `canvas-visual-epic-builder`.

### Preserved Prototype And Continuity References

- Preserved Round 5 prototype (lane-agnostic Epics grouping and `New work -> Epic` builder): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`).
- Continuity and multi-feature Ship contracts: `.dude/specs/094-epic-continuity/spec.md`, `.dude/specs/088-multi-feature-ship/spec.md`, and `.github/skills/dude-lightweight-execution/backlog.mjs`.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-30T01:39:11Z - brainstorm: Changed epic from none to `true`.
