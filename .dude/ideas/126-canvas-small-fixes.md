---
title: Small Canvas Fixes from the A2UI Work
slug: canvas-small-fixes
status: draft
spec_path:
work_intent: fix
work_domain: code
---

# Idea: Small Canvas Fixes from the A2UI Work

## Idea

Fix three small flaws in Canvas and its guide. Dude noticed them during ideas 123 and 124 and left them alone then.

1. The guide says that installed mini-apps run in an isolated iframe, a closed-off page inside Canvas. That's true only for one of the two kinds of apps. Canvas shows the other kind itself. The Prose Polisher, the only app in the packs today, is of that kind.
2. When the system uses its own high-contrast colors, the check mark in a selected chip (a small button for an answer in a form) is hard to see. Its contrast is 1.89:1, and the accessibility guidelines (WCAG) ask for at least 3:1.
3. Since 2026-12-28, the mark in an unselected chip is round if the user can pick only one, and square if they can pick several. The theme Dude has such soft corners that the two look almost the same. In Clearline and Strata, the difference is clear.

On 2026-12-28, Dude offered in chat to save this idea and `pack-source-updates`, and the user replied "save both" (15:29Z). Dude's list had only points 1 and 2. Point 3 wasn't in it, although Dude had told the user about it earlier that day. The user can drop it.

## Open Questions

No open questions.

## Assumptions

Dude proposes these fixes. You can change any of them.

- The guide gets a short correction and a link to `docs/pack-mini-apps.md`, which explains both kinds.
- With high-contrast colors, the check mark gets the color of the chip's text.
- In the theme Dude, the square mark gets sharper corners. Clearline and Strata stay as they are.

<!-- dude:managed:start -->
## Brainstorm Notes

Dude checked the three places at commit `79c87f8`:

1. `docs/commands.md`, `#### Apps`, line 1443: "Installed mini-apps run in an isolated `sandbox="allow-scripts"` offline iframe bound to a per-launch typed bridge." That holds only for apps with `"kind": "iframe"`. Canvas shows apps with `"kind": "declarative"` itself, as A2UI 1.0. The same paragraph mentions "the iframe" once more, and the `sent` receipts in it also belong only to iframe apps.
2. `src/extensions/dude/frontend/styles.css`: The mark keeps the accent color (`.dude-a2ui-chip[aria-pressed="true"] .dude-a2ui-chip-mark`, line 2530), while the chip gets `Highlight` and `HighlightText` with `forced-colors: active` (line 6546). It was like that before idea 124. The `Tester` measured the contrast in Chromium. If the mark inherits the chip's color, it also fits a disabled chip, which has other colors. Nobody has tested that yet.
3. The same file, line 2527: `min(var(--dude-radius-sm, 2px), 3px)` worked in a test copy.

Points 2 and 3 change how something looks, so a normal run needs a mockup that the user approves. Express shipping would fit: there, an item this small needs neither a spec nor a mockup, but the run has to be allowed to change how something looks.

At that commit, the page of Canvas has 1,662 bytes left below its limit of 413 KiB (compressed). A test wants at least 1,024 of them to stay free, so these fixes can use 638 (`scripts/dude-canvas-ui/build.test.mjs`).
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-28T15:36:00Z - brainstorm: Captured after the user replied "save both" in chat, without open questions. Point 3 wasn't in the list that the user saw, and the idea says so.
