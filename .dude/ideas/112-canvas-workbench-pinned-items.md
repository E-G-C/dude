---
title: Workbench Pinned Items
slug: canvas-workbench-pinned-items
status: draft
spec_path:
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Workbench Pinned Items

## Idea

Allow users to pin work items from the Canvas Workbench so they can quickly get back on track without having to remember what they were working on.

At 2026-12-13T23:31:18Z (`2026-12-13T18:31:18-05:00`), the user wrote:

> @Dude I see a user experience gap, when working on something unless the user "remember" what they working it takes some time to get back ontrack I was thinking on a  feature where we can pin items from the workbench
>
> Capture this as a brainstorm. Find the right epic if we have any where it fits and put it under it.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Where should pinned work items appear for instant re-orientation (such as a `Pinned` section at the top of Workbench, a compact list in the left rail under `Work`, the right `Working on` pane, or a combination), and what should happen to the trailing thought ("as means...") if you had a specific visual or interaction cue in mind?
   Answer:
2. How should pins persist—local per-user Canvas preferences (keeping git working trees clean, like Appearance settings) or workspace-tracked files—and should users be able to pin multiple items or reorder them?
   Answer:
3. What should happen to a pinned item when it reaches `Completed` or `Closed` (stay pinned with its stage badge until unpinned, auto-unpin, or surface a quick unpin action)?
   Answer:
4. Should pinning stay strictly a personal navigation shortcut (never affecting `.dude/state/backlog-order.md`, priority, or execution order), and should clicking a pinned item restore the last viewed tab or task within that work item?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Epic Placement

- **Paired Epic:** `.dude/ideas/102-canvas-interactive-workflows.md` (`Interactive Canvas Workflows`, slug `canvas-interactive-workflows`).
- **Why `102` fits:** Under `.dude/specs/094-epic-continuity/spec.md`, `102-canvas-interactive-workflows.md` is the shared-outcome target for interactive Canvas workflow capabilities built on `089-dude-canvas-redesign`. Pinning items from Workbench is a Canvas interactive-workflow enhancement in that same family, whereas `.dude/ideas/105-pack-mini-apps.md` covers pack-deployed mini-apps and `.dude/ideas/108-lane-agnostic-epic-planning.md` covers Markdown/Beads Epic authoring and visual dependency planning.

### Shipped Canvas Baseline Context

- **`089-dude-canvas-redesign`:** Provides the Workbench view (`src/extensions/dude/frontend/workbench.jsx`) plus the shell's left rail under `Work` and right `Working on` pane (`src/extensions/dude/frontend/app.jsx`).
- **`111-canvas-shadcn-migration`:** Migrated `src/extensions/dude/frontend` onto owned shadcn/ui `@base-ui/react` primitives and Tailwind CSS v4 CSS variables across Canvas themes (with component work in that scope routed through `dude-pack-shadcn-specialist` per `.dude/memory/decisions.md`).
- **Local preference persistence reference:** Canvas already stores per-user appearance and session-update preferences outside repositories through `src/extensions/dude/lib/canvas-preferences.mjs` and `/api/canvas-preferences` in `src/extensions/dude/lib/canvas-server.mjs`. This is noted as neutral context if local per-user persistence is chosen at definition and plan time, without prescribing an implementation approach here.
- **Chronology guardrail:** Consistent with `.dude/memory/guardrails.md`, any compact or pinned work-item display should keep each item's existing zero-padded lifecycle number visible as capture chronology only—never as priority, dependency, readiness, or execution order.

### Design Gate Reminder

- Under the mandatory UI mockup approval guardrail (`.dude/memory/guardrails.md`), UI source edits require an approved in-scope mockup (`design_status: approved`) aligned with `089-dude-canvas-redesign`'s flat ruled visual system and the preserved `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` reference before editing UI code.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-13T23:31:48Z - brainstorm: Captured first draft for canvas-workbench-pinned-items and paired it with Epic canvas-interactive-workflows.
