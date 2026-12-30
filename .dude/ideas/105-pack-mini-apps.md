---
title: Pack Mini-Apps
slug: pack-mini-apps
status: defined
spec_path: .dude/specs/105-pack-mini-apps/spec.md
depends-on: pack-mini-app-contract, canvas-pack-apps-launcher
epic: true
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
## Definition Notes

### Feature 094 Shared-Outcome Target (Epic 2)

This defined target follows `.dude/specs/094-epic-continuity/spec.md` as an ordinary feature declaring its prerequisites in `depends-on:`, with no separate Epic record or identity. Completed prerequisite records supply read-only context only; claiming the shared outcome requires this target's own combined acceptance verification and independent review.

- **Exact package**: `.dude/specs/105-pack-mini-apps/spec.md` (with `plan.md` and `tasks.md`; lean package, zero UI source changes, zero mockup required).
- **Declared completed prerequisites (read-only context)**:
  - `.dude/specs/103-pack-mini-app-contract/spec.md` (`pack-mini-app-contract`)
  - `.dude/specs/104-canvas-pack-apps-launcher/spec.md` (`canvas-pack-apps-launcher`)
- **Shared outcome**: Users can install a real pack carrying a mini-app (`writing` / Prose Polisher) — including opting out of the mini-app at install time and explicitly adding or removing it later without overwriting customized skills — discover and launch it from Canvas's left-rail `Apps` section or center `Apps` launcher, drop a real Markdown file into the isolated offline sandbox, receive a Dude-routed coordinator handoff with non-destructive Before/After diff, Copy, and Download outputs without typing chat commands, and remove the pack cleanly with zero leftover files or Canvas restart.
- **Explicit Ship pre-Work dispositions**: Open Questions 1-3 were resolved conservatively under explicit Ship as Ship-authorized definition-owner actions documented in `.dude/specs/105-pack-mini-apps/spec.md` (`## Assumptions`); user-owned sections in this ledger remain unchanged.

### Preserved Prototype And Research References

- Preserved Round 5 prototype (`Apps` rail section, launcher grid, and Prose Polisher drag-and-drop flow): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`).
- Research report: `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/research-pele-launchos.md`.
- Continuity pattern: `.dude/specs/094-epic-continuity/spec.md`.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-17T00:28:47Z - define: Defined shared-outcome target package at .dude/specs/105-pack-mini-apps/ (spec.md, plan.md, tasks.md) under explicit Ship.
- 2026-12-17T00:36:31Z - work: Claimed T001@1051e2e1 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-17T01:26:54Z - close: Settled T001@1051e2e1 [x] on recovery attempt 2 (caffeinate -di) after independent Tester (105 T001 1/1, full sequential Chromium browser.test.mjs 140/140, build/pack-apps/compose 249/249, compose verify 20/20 [OK], dude-lint 0 failures) and Code Reviewer acceptance.
- 2026-12-17T01:26:54Z - close: Completed feature 105-pack-mini-apps (1/1 task [x], no ready task; combined real-pack writing/Prose Polisher end-to-end check verified across 103 and 104) under explicit Ship; recorded advisory Rubber Duck retrospective in .dude/specs/105-pack-mini-apps/retrospective.md.
- 2026-12-18T03:06:13Z - flag: Classified as spec-gap on completed target .dude/specs/105-pack-mini-apps/spec.md (no open task in tasks.md to mark blocked; committed attachment .dude/attachments/105-pack-mini-apps/image-4.png). Routed read-only to Spec Lead: 103/104/105 specified a one-way session.send handoff to chat with no receipt-correlated result-return channel into open mini-apps; Spec Lead recommended keeping 103-105 intact and capturing a dedicated follow-up feature via brainstorm and define.
- 2026-12-30T01:39:11Z - brainstorm: Changed epic from none to `true`.
