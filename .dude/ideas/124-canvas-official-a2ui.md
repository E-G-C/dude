---
title: Official A2UI 1.0 Support in Canvas
slug: canvas-official-a2ui
status: resolved
spec_path:
work_intent: fix
work_domain: code
---

# Idea: Official A2UI 1.0 Support in Canvas

## Idea

Canvas should show forms and mini-apps correctly when they follow the official A2UI 1.0 spec. Today it does so only in part, because Dude built its own version of A2UI and partly used outdated names.

Dude tested the 43 official example screens on 2026-12-27, and only 4 of them are fully right. What goes wrong (the groups overlap):

- Canvas refuses 12 screens. It doesn't know lists that repeat one component for each entry in the data, it expects `tabItems` where the official name is `tabs`, and it allows no empty labels.
- Rules for form fields never run if they use the official name `@checks`. The user can then send a form with a required field left empty.
- 22 screens lose fields, mostly for alignment and spacing.
- 10 screens show wrong text, because Canvas doesn't know the official date patterns or functions inside a text. For example, a time in the format `h:mm a` appears as "Jan 15, 2026", and `${formatDate(...)}` appears as raw code.
- 10 screens show a dot instead of an official icon.

The goal: all 43 official screens work in Canvas, except for the parts that Canvas leaves out on purpose (images, video, audio, and links that open a website). What works today keeps working, including the old field names.

Dude had asked in chat whether to save this fix as an idea of its own. At 2026-12-27T22:45:50Z, the user replied:

> is it worth to save the A2UI fix as an idea of its own? or can we just express ship it? if the later  go for it

Dude chose express shipping, because the official spec already says what is right and the 43 screens serve as the test. The run needs a short idea anyway, because express shipping records its decisions there.

## Open Questions

No open questions for the user. In an express run, a separate Reviewer decides open points, and the decisions are in the log below.

## Assumptions

Dude proposes these. The user can change any of them.

- The user ruled nothing out, so Dude may change how something looks, add or rearrange screens, and change the architecture, a public interface, or stored data.
- The AG-UI differences from idea 123 aren't part of this. They matter only once another app or agent connects to Canvas.
- Lookahead in `regex` patterns stays refused. The engine that Canvas uses can't freeze the page, but it doesn't support lookahead.

<!-- dude:managed:start -->
## Resolved

Resolved on 2026-12-28 (UTC) after the express run that the user started in chat.

- **Works now:** `Inbox` forms and mini-apps can follow the official A2UI 1.0: rules in `@checks`, tabs, lists that repeat their parts for each entry, alignment, chips, slider steps, dates in the official formats, functions inside a text, all 59 icons, and names for screen readers. All 43 official screens show correctly, except for images, video, audio, and links that open a website. The old names still work.
- **New:** A button whose rule isn't met is blocked and shows the reason below it. In a form, a click on a button counts as an answer even if all fields are empty, and `You sent` and `History` name that button. If it belongs to an entry in a list, Dude learns which one. In a mini-app, the button's `context` has to name the entry. If Canvas refuses a form, the agent gets the reason.
- **Different for existing forms and mini-apps:** The parts of a row line up at the top unless `align` says otherwise. Canvas now also refuses a form if an official field has a wrong value (such as `"justify": "space-between"` instead of `"spaceBetween"`), if a rule or a `${...}` in a text calls an unknown function, or if the form shows more than 256 parts. A text bound to a yes/no value, a list, or an object shows that value instead of staying empty. `Send response`, the button that Canvas adds below every form, no longer sends an empty answer from a form with only buttons. The user has to click one of them or add a note.
- **Checked:** The complete browser suites (279 tests) passed on the first finished version. Before the last changes, 3,532 checks by the Tester in Chromium and WebKit, 742 tests in the project, and 18 browser cases passed without failures. After them, 699 tests in the project (those for the affected files), another 1,035 checks by a Tester, and the 7 browser cases for forms did too. The Code Reviewer approved the final version. On 2026-12-28, the user answered one test form with chips and a slider in the Copilot app's `Inbox`, the chosen values arrived in the chat, and the user wrote "looks good" about how this form looks and works. The app's date picker, mini-apps in the app, a real screen reader, and Windows are still untested.
- **Known limits:** In a mini-app, a user's edit inside a list can land on another entry if the agent then sends a different list. If a row wraps next to a taller part, its lines spread out. A button with only an icon and no name appears in `You sent` under its ID.
- **Size:** The page grew by 6 KiB (compressed), and its limit is 413 KiB now.
- **Where Canvas still differs on purpose:** `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` has the full list, and `src/skills/dude-work-intake/SKILL.md` has the points for forms.
- **Out of date:** This idea replaces three statements in older specs. In feature 098's spec, the edge case about note-only replies says that a `fact` request without a note needs a selection in the form. Now a click on a button is enough, unless a rule fails. VSC-001 in the same spec says that forms match the approved mockup, but the mockup centers the parts of a row. In feature 118's spec, `Overview`, US1, and FR-001 say that existing forms and their receipts stay unchanged, and the changes above are exceptions.

Reopening requires an explicit `brainstorm canvas-official-a2ui`.

## Brainstorm Notes

- Background, sources, and the first comparison: `.dude/ideas/123-agent-ui-pack.md`. That comparison doesn't cover the wrong text. This fix comes before the pack in idea 123, because the pack will teach the official syntax.
- Affected code: `src/extensions/dude/lib/a2ui.mjs` reads and checks the A2UI data, and `src/extensions/dude/frontend/a2ui/` shows it. The `Inbox` forms and mini-apps such as the Prose Polisher use both.
- When Canvas refuses a form, the agent gets only `invalid_input` today (from `src/extensions/dude/lib/needs-you.mjs`). It should also get the reason, so that it can correct the form.
- The mini-app rules in the `authoring` pack should list where Canvas still differs from the official A2UI on purpose.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-27T22:48:50Z - brainstorm: Captured as the record of an express run that the user started in chat. All three kinds of change are allowed.
- 2026-12-27T23:01:04Z - express: The Reviewer decided in the user's place that the item needs no spec and no mockup. The official spec and the 43 screens define the result, and there is no new screen.
- 2026-12-27T23:01:04Z - express: The Reviewer decided in the user's place to support everything that the 43 screens use, except images, video, audio, and links that open a website. A smaller fix would leave more than half of the screens wrong, and all the official behavior tests would cover cases that nobody needs.
- 2026-12-27T23:01:04Z - express: The Reviewer decided in the user's place that the page of Canvas may grow by at most 8 KiB. Canvas loads from the user's own computer, so nobody will notice.
- 2026-12-28T00:13:43Z - express: The Reviewer decided in the user's place to document a limit in mini-apps instead of fixing it now. Canvas ties a user's edit in a list to the position, so the edit can land on another entry if the agent then sends a different list. No mini-app has inputs in a list yet, and a fix would let the agent overwrite the user's edits, which features 117 and 118 rule out.
- 2026-12-28T00:13:43Z - express: The Reviewer decided in the user's place that a slider with whole numbers moves in steps of 1, unless the agent sets something else. The official spec lets it move freely, but "4.3 people" would be a wrong answer.
- 2026-12-28T00:13:43Z - express: The Reviewer decided in the user's place that a row without an alignment follows the official default. Its parts line up at the top instead of in the middle, which differs from the mockup that the user approved in 098. Two official screens need it, and the Prose Polisher looks the same.
- 2026-12-28T01:38:35Z - express: Dude decided that a click on a button of a form counts as an answer, even if all fields are empty. Until now, Canvas refused that, so `Approve` with an empty comment field couldn't be sent. The independent Code Reviewer found nothing against it.
- 2026-12-28T03:01:56Z - express: Dude decided that `You sent`, `History`, and the summary for the agent name the clicked button, for example `Button: Book now (entry 2)`. The Tester had noticed that Canvas didn't show afterwards what the user had chosen. No requirement asks for it, but since this run, a click alone counts as an answer.
- 2026-12-28T04:39:51Z - express: The Reviewer confirmed in the user's place the two decisions that Dude had made alone: a click on a button counts as an answer, and the clicked button is named. In idea 098, the user wanted to "just choose and click a button and that'll be all". The Reviewer asked for two changes. A form with only buttons can no longer be sent empty with `Send response`, because Dude would get an answer that says neither `Approve` nor `Reject`. And the guide for agents says that an empty field is no answer.
- 2026-12-28T05:49:52Z - close: Closed the express run. Canvas follows the official A2UI 1.0 for forms and mini-apps, and `.github/` is synced. The Tester confirmed every requirement on the final version (1,035 checks and 7 browser cases), 699 tests of the affected files pass, lint reports 0 failures, and the independent Code Reviewer, who made none of the decisions, approved it. All changes stay within what the user allowed. Nothing is committed.
- 2026-12-28T08:06:25Z - fix: Added a missing point to the list of deliberate differences in `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md`. If a mini-app's agent sends `null` for a list entry, Canvas removes the entry, while the spec leaves an empty one. Canvas has done that since feature 118; the review of idea 123 noticed that the list didn't say so. Dude checked the sentence against the code, and `.github/` is refreshed. 297 tests pass, and lint reports 0 failures.
- 2026-12-28T12:00:51Z - check: The user tried one test form in the Copilot app after a restart and wrote "looks good". The answer reached the main chat with the restaurant, the 7 people, and the button `Looks right`. The first attempt never reached the user: Dude had sent the form from a Side chat, but the Canvas panel belongs to the main chat. The user did not change the date. The Spec Lead corrected the last part of "Checked" above.
- 2026-12-28T12:30:36Z - fix: Two small fixes after the user's test, which the user approved with "Fix both, then commit". Chips have a round mark if the user can pick only one, and a square one if they can pick several. In a Side chat, Dude asks in the chat itself, gives only the link to a mockup, and needs the typed confirmation for a permission, because Canvas shows only requests from the main chat. 699 tests of the affected files and 19 browser cases pass, lint reports 0 failures, and the Code Reviewer approved both.
