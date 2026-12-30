---
title: Six Small Canvas Fixes
slug: canvas-small-fixes
status: resolved
spec_path:
work_intent: fix
work_domain: code
---

# Idea: Six Small Canvas Fixes

## Idea

Fix six small flaws in Canvas and its guide. Dude noticed the first three during ideas 123 and 124 and left them alone then. While testing idea 127, Dude noticed the other three.

1. The guide says that installed mini-apps run in an isolated iframe, a closed-off page inside Canvas. That's true only for one of the two kinds of apps. Canvas shows the other kind itself. The Prose Polisher, the only app in the packs today, is of that kind.
2. When the system uses its own high-contrast colors, the check mark in a selected chip (a small button for an answer in a form) is hard to see. Its contrast is 1.89:1, and the accessibility guidelines (WCAG) ask for at least 3:1.
3. Since 2026-12-28, the mark in an unselected chip is round if the user can pick only one, and square if they can pick several. The theme Dude has such soft corners that the two look almost the same. In Clearline and Strata, the difference is clear.
4. In the macOS app, the answers on the page with an idea's questions overlap when you make Canvas narrower.
5. The three buttons for `New work` on a card can then grow to 260 pixels high instead of 44.
6. In the dark Clearline theme, a selected radio button has a contrast of 2.84:1 against the highlighted line. The accessibility guidelines ask for at least 3:1.

On 2026-12-28, Dude offered in chat to save this idea and `pack-source-updates`, and the user replied "save both" (15:29Z). Dude's list had only points 1 and 2. Point 3 wasn't in it, although Dude had told the user about it earlier that day. The user can drop it.

At 2026-12-30T19:36:28Z, the user chose "Fix all six" when a card in Canvas asked "Fix six small flaws in Canvas next?"

## Open Questions

No open questions.

## Assumptions

Dude proposes these fixes. You can change any of them.

- The guide gets a short correction and a link to `docs/pack-mini-apps.md`, which explains both kinds.
- With high-contrast colors, the check mark gets the color of the chip's text.
- In the theme Dude, the square mark gets sharper corners. Clearline and Strata stay as they are.

<!-- dude:managed:start -->
## Resolved

Resolved on 2026-12-30. In Canvas, the user chose to have all six fixed directly, without a package.

- **Works now:**
  1. The guide explains what users see in each kind of mini-app: Dude's result in a declarative app and only a `sent` receipt in an iframe app. Dude corrected three more passages that repeated the mistake or were out of date (`docs/README.md` and the section on tests in `docs/commands.md`).
  2. With the system's high-contrast colors, the check mark matches the chip's text color. Its contrast is at least 8.73:1 instead of 1.89:1, even in a disabled chip.
  3. In the theme Dude, the square mark's corner radius is 3 pixels instead of 6. Clearline and Strata are unchanged.
  4. Answers no longer overlap, nor do radio buttons or checkboxes in forms. The shared radio group no longer uses a grid. The top of `styles.css` explains why: if a grid item's `min-height` is anything other than `auto`, even `0`, WebKit keeps the row's old height as the window narrows or widens.
  5. The three ways of `New work` stay 44 pixels high.
  6. Selected radio buttons and checkboxes have a contrast of at least 4.97:1 in every theme, including in forms. In dark Clearline, a selected radio button's contrast rose from 2.84:1 to 5.87:1 outside forms and from 2.66:1 to 5.51:1 in forms. Their shade also changed slightly in Dude and light Clearline.
- **Four more fixes:** At 2026-12-30T21:10:21Z, the user chose "Fix the last two of the same kind first" on a Canvas card. Dude searched every Canvas page for the same cause and fixed the heights of `Inbox` messages, the row for a selected GitHub issue in `New work`, `Apps` tiles, and form buttons.
- **Checked:** The Tester measured the original six in WebKit and Chromium. The first 252 pairs of before-and-after pictures showed only the changes in points 3 and 6. Another 216 pairs matched exactly. In all four new cases, resizing the window in WebKit now gives the same heights as opening the page at the new width. The old version failed all four. All 243 browser tests passed when the author ran them. The Code Reviewer approved both rounds. Nobody has tried the fixes in the Copilot app itself or with Windows high-contrast colors.
- **Left alone:** The filters in `Packs` still get too tall at widths of 300 pixels or less.

Reopening requires an explicit `brainstorm canvas-small-fixes`.

## Brainstorm Notes

Dude checked points 1 to 3 at commit `79c87f8`:

1. `docs/commands.md`, `#### Apps`, line 1443: "Installed mini-apps run in an isolated `sandbox="allow-scripts"` offline iframe bound to a per-launch typed bridge." That holds only for apps with `"kind": "iframe"`. Canvas shows apps with `"kind": "declarative"` itself, as A2UI 1.0. The same paragraph mentions "the iframe" once more, and the `sent` receipts in it also belong only to iframe apps.
2. `src/extensions/dude/frontend/styles.css`: The mark keeps the accent color (`.dude-a2ui-chip[aria-pressed="true"] .dude-a2ui-chip-mark`, line 2530), while the chip gets `Highlight` and `HighlightText` with `forced-colors: active` (line 6546). It was like that before idea 124. The `Tester` measured the contrast in Chromium. If the mark inherits the chip's color, it also fits a disabled chip, which has other colors. Nobody had tested that yet.
3. The same file, line 2527: `min(var(--dude-radius-sm, 2px), 3px)` worked in a test copy.

Dude found the other three while testing `127-canvas-horizontal-answer-cards` on 2026-12-30:

4. `src/extensions/dude/frontend/components/ui/radio-group.jsx` laid out the answers in a grid. When Canvas got narrower, WebKit, the engine in the macOS app, kept the rows at their old heights. An answer that needed another line ran into the next one. That didn't happen in Chromium.
5. WebKit kept the old row heights in the grid for the three `New work` buttons, too (`.dude-next-tiles` in `src/extensions/dude/frontend/styles.css`).
6. In the same file, `.dude-rqa-choice-sel` sets the background of the selected line. In dark Clearline, the radio button's contrast against that background was 2.84:1.

The user chose the direct fix. Dude would fix all six right away, without a spec or a mockup, and show the user pictures from before and after. The text under "Fix all six" said: "A few details then look slightly different. I ask you again before a merge."

After 127, Canvas's compressed page had 1,843 bytes left below the 422 KiB limit. The test in `scripts/dude-canvas-ui/build.test.mjs` requires at least 1,024 bytes to stay free, so these fixes could use 819 bytes.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-28T15:36:00Z - brainstorm: Captured after the user replied "save both" in chat, without open questions. Point 3 wasn't in the list that the user saw, and the idea says so.
- 2026-12-30T19:54:27Z - brainstorm: Added points 4 to 6 from testing idea 127 and recorded the user's choice to fix all six now. Dude will ask again before merging.
- 2026-12-30T20:46:16Z - work: All six points are fixed. The Tester passed every point and command, and a Code Reviewer approved the change. After the review, one sentence in the guide was corrected, because it promised too much about drafts, and the contract tests pass (252). The exact contrast of a selected radio button in dark Clearline is 5.87:1 on the page for questions and on the card, and 5.51:1 in forms.
- 2026-12-30T20:46:16Z - work: This idea is resolved without a package. The user gets pictures from before and after and decides about the merge. Nothing is committed yet.
- 2026-12-30T22:34:53Z - work: On the card in Canvas, the user chose to have the last two flaws of the same kind fixed before the merge. A search through all pages found four places in all, and they are fixed. The Tester passed all four, and the Code Reviewer approved. Nothing is committed yet.
- 2026-12-30T22:35:38Z - work: On the card in Canvas, the user chose to commit, push, and merge it.
