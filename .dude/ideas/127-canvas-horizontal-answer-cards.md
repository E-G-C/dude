---
title: Choose and Submit an Answer in Canvas
slug: canvas-horizontal-answer-cards
status: draft
spec_path:
depends-on: canvas-next-actions
work_intent: fix
work_domain: code
---

# Idea: Choose and Submit an Answer in Canvas

## Idea

In Canvas, the answers on the card for Dude's next step should be a choice: the user picks one and then submits it, whether the answers have an explanation or not. The details are up to Dude, as long as they follow good practice for user experience and user interfaces.

At 2026-12-30T12:20:00Z, the user reported in Canvas, with a screenshot:

> The screenshot shows the card representation; vertical cards are suboptimal here as they consume more space, making horizontal cards the better choice.

At 2026-12-30T12:29:31Z, the user wrote in chat, with this idea open beside it, right after seeing a card with three small answer buttons in a row:

> shluld  be a choice and and submit , not exactly horizontal buttons per-se
>
> using best user experience/ user interfaces practices

The screenshot from the first message, `image.png`, shows `Workbench` with Dude's card "Merge 106? Your new model needs a decision". Its four answers stand side by side as narrow columns of equal height. The first one has 20 lines in all, because its explanation is long. The other three are partly empty, and the card fills most of the window.

## Open Questions

No open questions.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Dude first understood that each answer should become a wide, flat card. The user's second message corrects that.

Dude proposes a single choice with a button, as in Fluent 2, GitHub Primer, and the GOV.UK Design System, and as Canvas already has it on the page where the user answers an idea's questions. The mockup shows the details for approval. Points 7 and 8 come from a look back at 113, which the user asked for.

1. The answers stand below each other, one per line: a radio button, the answer, and its explanation below it in quieter text. The whole line can be clicked.
2. Dude's suggestion only has the mark "Suggested". Nothing is selected from the start, as on the page with an idea's questions, and the button waits for a choice. Otherwise, one click would still be enough for a merge. This costs one more click than today.
3. The user's own answer is the last choice. Selecting it opens the text field right below it, but the focus stays on the choice.
4. One main button sends the choice. So a wrong click no longer answers, which matters for a merge.
5. It works with the keyboard alone: the arrow keys change the choice, and `Tab` goes on to the button. If a text field is open, `Tab` leads into it first.
6. This applies as soon as a card has two or more answers, also for "Try it out" (`It works`, `Something is wrong` with its text field). A card with only one answer or button keeps it (`Define`, `Got it`, `Open in Review`), and buttons that only open another place stay buttons (`Ship`, `Choose in a form`, `Answer the questions`, and the three ways of `New work`).
7. An explanation gets a limit of its own, as labels have one with 60 characters. About 120 characters are enough for one sentence. The tool refuses a longer one, so it doesn't depend on Dude's care. Today, 2,048 bytes are allowed (`parseNextAnswer` in `src/extensions/dude/lib/needs-you.mjs`), and the explanation of the first answer in the screenshot has 180 characters.
8. The mockup also shows the limits: one to four answers plus the user's own, explanations with the longest allowed text, and a narrow and a wide window. The approved mockup of 113 had only one card with explanations, two short ones of about 60 characters each, so nobody saw the tall columns.

Dude checked this at commit `191ebf0`:

- The card comes from `113-canvas-next-actions`, which is completed. Its spec promises "Answer a decision with one click" (US1, SC-001), and its approved mockup shows tiles and buttons, which the built pages have to match (FR-003, VSC-001). This idea changes both, so its definition has to say so.
- The answers are built in `src/extensions/dude/frontend/next-card.jsx` (`stepCard`, and lines 184 to 218), and a click sends one at once. An answer with an explanation (`detail`) is a tile, and one without is a small button in a row. If the middle area of Canvas is at least 520 px wide, the tiles are columns, all as tall as the tallest one (`styles.css`, lines 6996 to 6999). If it's narrower, each tile has a row of its own.
- The parts exist: `src/extensions/dude/frontend/components/ui/radio-group.jsx`, used in `brainstorm-questions.jsx` (lines 791 to 824, with the custom answer as the last choice), in the `Ship` dialog (`feature-view.jsx`, `ShipChoice`), in forms (`a2ui/catalog.jsx`), and for the options of a request in `Inbox` (`needs-you.jsx`, `radios`). The page with an idea's questions differs from point 3: when the user selects the custom answer, the focus jumps into its text field (line 722).
- Canvas's page has about 1,000 compressed bytes left that a change may use (`scripts/dude-canvas-ui/build.test.mjs`). The styles used only by these tiles go away, which gives some back. The three ways of `New work` use the same classes (`.dude-next-tiles` and `.dude-next-tile`), so those stay.
- The tests in `scripts/dude-canvas-ui/t011-browser.test.mjs` look for the tiles and expect that a click on an answer sends it at once, so they change, too.

This idea changes how something looks and works, so a normal run needs a mockup that the user approves.

Attachment: `.dude/attachments/127-canvas-horizontal-answer-cards/image.png` (1400 x 1842 pixels, 345,748 bytes, `sha256:517413b909b75a4d20fb4fc553ebba735f2dd6a665b2499e3be02f9f600ec3d9`).
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-30T12:22:00Z - brainstorm: Captured from `Report a problem` in Canvas, with one screenshot and no open questions. The user chose `Save for later`, so nothing is discussed, defined, or built now.
- 2026-12-30T12:34:00Z - brainstorm: In chat, the user corrected Dude's first reading: the answers should be a choice that the user then submits, not wide, flat cards. The title, the idea, and the notes follow that, and the notes have Dude's proposal for the mockup, with two points from a look back at 113. The slug stays, and no question is open.
