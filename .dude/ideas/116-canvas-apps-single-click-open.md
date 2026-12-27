---
title: Single-Click Launch for Installed Apps in Canvas Apps View
slug: canvas-apps-single-click-open
status: resolved
spec_path:
depends-on: canvas-pack-apps-launcher
work_intent: fix
---

# Idea: Single-Click Launch for Installed Apps in Canvas Apps View

## Idea

In the Canvas `All apps` (`Apps`) center view, clicking an installed app tile should open that app right away instead of requiring a double-click.

At 2026-12-18T02:51:11Z, the user reported:

> when clickin on all apps all the installed apps are shown, when clicking on a specific app it shoul open, now i have to double click it

Attached screenshot `image.png` (`123,222` bytes) shows the Canvas `Apps` center view (`Installed 1 | Available 0`) with the `Prose Polisher` (`writing`, `Installed`) tile marked by callout arrow `1` and footer caption `1. Need to double click to launch it`.

## Open Questions

For definition; no answer is needed to capture this idea.

1. When single-clicking an installed app tile opens it immediately, how should users inspect or manage that app's metadata and `Remove app` action: through the open app's right-pane inspector, a secondary action button on the tile, or from the `Packs` view?
   Recommendation: Use the right pane next to the open app for its details and `Remove app`, and add no extra button to the tile. To remove an app without opening it, or to remove a whole pack, go to `Packs`.
   Rationale: All of this already works, and the tile is itself a button, so a second button inside it would not work well with a keyboard or a screen reader.
   Answer: Use the right pane next to the open app for its details and `Remove app`, and add no extra button to the tile. To remove an app without opening it, or to remove a whole pack, go to `Packs`.
2. Should keyboard navigation with Arrow keys continue moving focus across tiles without opening them, launching an installed app only on `Enter`, `Space`, or pointer click?
   Recommendation: Yes, keep the keyboard controls as they are: the arrow keys, `Home`, and `End` only move between tiles, and `Enter` or `Space` opens the app.
   Rationale: Arrow keys normally only move in lists and grids, and the right pane updates as you move, so you can read an app's details before you open it.
   Answer: Yes, keep the keyboard controls as they are: the arrow keys, `Home`, and `End` only move between tiles, and `Enter` or `Space` opens the app.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Resolved

Resolved on 2026-12-27 after the user said "fix it" and the direct fix was built.

- **Works now:** One click on an installed tile in `Apps` opens the app. For the next half second, the `Apps` area ignores the mouse, so the second click of a double-click presses nothing in that app. The keyboard, `Available` tiles, right pane, and left rail work as before.
- **Checked:** All 5 checks passed, in WebKit and Chromium, and the Code Reviewer accepted the change. Nobody has tried it in the Copilot app yet.
- **Out of date:** In feature 104's spec, FR-004, US1 scenario 3, SC-002, `In Scope`, and `Proposed Direction` still say that one click only selects an installed tile. This idea replaces that rule.
- Attachment: `.dude/attachments/116-canvas-apps-single-click-open/image.png` (`123,222` bytes, `sha256:a2eff7cb24d1e972a689687d271a17519de2c3a0f55c46955841da17e5e4d087`).

Reopening requires an explicit `brainstorm canvas-apps-single-click-open`.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-18T02:51:11Z - brainstorm: Captured standalone problem from Canvas New Work intake (save only) with attached screenshot image.png.
- 2026-12-26T23:08:26Z - brainstorm: The user asked through Canvas for recommendations on all open questions. Q1 and Q2 now each have one, and both answers are still open.
- 2026-12-27T00:47:29Z - brainstorm: The user answered both questions through Canvas by accepting the recommendations. No question is open.
- 2026-12-27T01:33:55Z - work: The user said "fix it" in chat after Dude recommended fixing this directly, without a spec or a mockup, and then closing this idea. The fix in `src/extensions/dude/frontend/apps.jsx`, with its browser test and `docs/commands.md`, was built, tested (5 of 5 rows passed), and accepted by the Code Reviewer. This idea is resolved without a package. The fix is not committed yet.
