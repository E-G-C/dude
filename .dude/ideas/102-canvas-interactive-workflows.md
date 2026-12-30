---
title: Interactive Canvas Workflows
slug: canvas-interactive-workflows
status: draft
spec_path:
depends-on: canvas-inbox-a2ui-input, canvas-rich-new-work-intake, canvas-interactive-review, canvas-pele-diagrams, canvas-workbench-pinned-items
epic: true
work_intent: create
work_domain: code
---

# Idea: Interactive Canvas Workflows

## Idea

This idea is an ordinary target feature under Feature `094-epic-continuity` representing the Interactive Canvas Workflows Epic split out from `.dude/ideas/089-dude-canvas-redesign.md`. Its declared prerequisites (`canvas-inbox-a2ui-input`, `canvas-rich-new-work-intake`, `canvas-interactive-review`, and `canvas-pele-diagrams`) each deliver one interactive workflow capability on top of `089-dude-canvas-redesign`, and this target holds their shared outcome and combined verification.

At 2026-12-09T16:54:13Z and 2026-12-10T14:45:22Z in `089-dude-canvas-redesign`, the user set the direction for moving routine workflows into Canvas and splitting distinct capabilities cleanly:

> Chat should be seconday, last option and maybe  complementary. the whole idea is to provide abstraction via user interface, So the user does not need to remember every command. So the Copy option defeats the purpose
>
> some of the things described deserved their own feature and you should split them, we are adding them here so we can "see" a prototype of how they would look and fit in the mockup

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the three-Epic split plan, the user confirmed:

> Looks good to me. Capture them.

At 2026-12-13T23:31:18Z (`2026-12-13T18:31:18-05:00`), the user requested adding Workbench pinned items (`.dude/ideas/112-canvas-workbench-pinned-items.md`, `canvas-workbench-pinned-items`) under this Epic:

> Capture this as a brainstorm. Find the right epic if we have any where it fits and put it under it.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should the combined end-to-end verification run entirely in Canvas's automated browser harness against realistic fixtures, or also include a host smoke checklist for behaviors unique to the embedded host?
   Answer:
2. Which cross-surface invariants (such as Clearline light/dark and GitHub-app theme parity, keyboard focus continuity, and consistent delivery-uncertain handling across intake, Inbox, diagrams, and Review) should this target verify together?
   Answer:
3. Should the combined flow verify that rich intake, Pele diagram inspection, an A2UI Inbox reply, and a two-snapshot Play/Pause Review report work in one continuous Canvas session without reloading the app?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Feature 094 Shared-Outcome Target (Epic 1)

This draft follows `.dude/specs/094-epic-continuity/spec.md`: it represents an Epic as an ordinary target feature declaring its prerequisite slugs in `depends-on:`, with no separate Epic record, schema, or board. Completing the five prerequisites satisfies those dependencies only; claiming the combined outcome requires this target's own definition, Work verification, and independent review to pass its combined check.

- **Shared outcome:** Deliver the complete interactive Canvas workflow upgrade on top of `089-dude-canvas-redesign` so users can visually pick GitHub issues or attach context in `New work`, answer agent requests with one-click A2UI controls in `Inbox`, inspect Pele-rendered diagrams across Workbench and Feature views, review interactive HTML mockups using Play/Pause multi-snapshot reports, and pin active items from Workbench to resume work quickly.
- **Candidate combined end-to-end check:** Run combined end-to-end verification on the redesigned Canvas exercising pinning active items from Workbench to resume work quickly alongside rich intake, an A2UI `Inbox` reply, Pele diagram inspection, and a two-snapshot Play/Pause `Review` submission.
- **Declared prerequisites:** `canvas-inbox-a2ui-input`, `canvas-rich-new-work-intake`, `canvas-interactive-review`, `canvas-pele-diagrams`, and `canvas-workbench-pinned-items` (each depending on `dude-canvas-redesign`).

### Preserved Prototype And Research References

- Preserved Round 5 prototype covering the original four interactive surfaces: `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`).
- Research report: `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/research-pele-launchos.md`.
- Continuity pattern: `.dude/specs/094-epic-continuity/spec.md`.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-13T23:34:16Z - brainstorm: Added canvas-workbench-pinned-items (.dude/ideas/112-canvas-workbench-pinned-items.md) as a declared prerequisite in .dude/ideas/102-canvas-interactive-workflows.md.
- 2026-12-30T01:39:11Z - brainstorm: Changed epic from none to `true`.
