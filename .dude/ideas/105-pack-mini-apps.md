---
title: Pack Mini-Apps
slug: pack-mini-apps
status: draft
spec_path:
depends-on: pack-mini-app-contract, canvas-pack-apps-launcher
work_intent: create
work_domain: code
---

# Idea: Pack Mini-Apps

## Idea

This idea is an ordinary target feature under Feature `094-epic-continuity` representing the Pack Mini-Apps Epic split out from `.dude/ideas/089-dude-canvas-redesign.md`. It connects the pack runtime contract (`pack-mini-app-contract`) with the Canvas launcher interface (`canvas-pack-apps-launcher`) so users can install a pack containing a mini-app, launch it from Canvas, drop a file into it, receive a Dude-routed result without typing chat commands, and uninstall the pack cleanly.

At 2026-12-10T14:45:22Z in `089-dude-canvas-redesign`, the user described the end-to-end capability:

> - Add a section for "extensions" that'll be an equivalent to Github app canvas, these are small apps that follow dude's routing , these can be deployed as part of a pack. For example if a pack defines a writing styles in their agent, this small app can provide a drag/drop component for the user to drop external files to be rewriten or reviewd, that's just an exaple

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should the combined end-to-end check install and remove the real `writing` pack carrying Prose Polisher, or a dedicated fixture pack exercised through `compose add` and `compose remove`?
   Answer:
2. What check should confirm that removing the pack clears its mini-app from both the left-rail section and the launcher grid without leaving orphaned projected files or requiring a manual Canvas restart?
   Answer:
3. What observable evidence should verify that a dropped sample Markdown file followed Dude's declared pack routing rather than running outside coordinator authority?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Feature 094 Shared-Outcome Target (Epic 2)

This draft follows `.dude/specs/094-epic-continuity/spec.md`: it acts as an ordinary target feature declaring its prerequisite slugs in `depends-on:`, without creating a separate Epic record or identity. Completing the two prerequisites satisfies dependencies only; claiming the combined outcome requires this target's own definition, Work verification, and independent review to accept the combined check.

- **Shared outcome:** Let users install a pack that ships a mini-app, discover and launch it from Canvas's left-rail `Apps` section or launcher grid, drop a file into the app, and receive a Dude-routed result without manual chat commands.
- **Candidate combined end-to-end check:** Install a pack declaring Prose Polisher, verify it appears under `Apps` and in the launcher grid, launch it, drop a sample Markdown file, confirm routed execution, and remove the pack cleanly.
- **Declared prerequisites:** `pack-mini-app-contract` and `canvas-pack-apps-launcher`.

### Preserved Prototype And Research References

- Preserved Round 5 prototype (`Apps` rail section, launcher grid, and Prose Polisher drag-and-drop flow): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`).
- Research report: `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/research-pele-launchos.md`.
- Continuity pattern: `.dude/specs/094-epic-continuity/spec.md`.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
