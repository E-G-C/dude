---
title: Direct Fix Option for Work Items
slug: canvas-direct-fix
status: draft
spec_path:
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Direct Fix Option for Work Items

## Idea

Add a direct fix option to work items in the Workbench. For a quick fix, Dude then makes the change without a spec or a mockup. Today, Ship first writes a spec, a plan, and tasks for every captured item, so a quick fix has to go through chat.

At 2026-12-27T01:01:50Z, the user wrote:

> also create an idea on adding a direct fix option to thw workbench workitems , take as example the current situation where is a quick fix, no mockup or specs needed given the nature of the the work, an idea could be  an option in the ship comand ( ship option in the specific item being worked on)

The "current situation" was idea 116, "Single-Click Launch for Installed Apps in Canvas Apps View". Both of its questions were answered, and the change is small: one click instead of two, its test, and one sentence in the guide. Nothing looks different. Dude recommended a direct fix without a spec or a mockup, but only in chat. Canvas offered Define, Keep brainstorming, Ship, and Flag, so the user had to go to the chat and type "fix it".

## Open Questions

For definition; no answer is needed to capture this idea.

1. Where should the user choose a direct fix instead of the full path (spec, plan, and tasks first)?
   Options:
   - In the Ship dialog, as a choice between the two.
   - On a separate button next to Ship.
   Recommendation: In the Ship dialog, as a choice between the two.
   Rationale: This follows your suggestion, and Ship already opens a dialog where you confirm. An item shows at most three actions as buttons, so a new one would end up in the More work actions menu.
   Answer:
2. Who decides that an item is small enough for a direct fix?
   Options:
   - The user chooses. Dude checks first and says so if the item is too big.
   - Dude offers a direct fix only on items it finds small enough.
   Recommendation: The user chooses. Dude checks first and says so if the item is too big.
   Rationale: You know what you want fixed, and Dude already has a rule for this check: one clear result, nothing left to decide, and no new architecture, public interface, or stored data. With the second option, Dude would have to judge every captured item in advance.
   Answer:
3. What if the fix changes how something looks?
   Options:
   - A direct fix also means no mockup. If the fix rearranges a screen or adds a new one, Dude stops and offers the full path.
   - A direct fix is only for changes that look the same as before.
   Recommendation: A direct fix also means no mockup. If the fix rearranges a screen or adds a new one, Dude stops and offers the full path.
   Rationale: Otherwise even a new button label would need a spec and a mockup. You asked for the Save as PNG and Copy as SVG buttons and got them without a mockup, and after saving a diagram you wrote "It worked." This choice adds an exception to your rule that interface work needs an approved mockup.
   Answer:

## Assumptions

Dude proposes these. You can change any of them.

- Only captured items get the option, because a defined item already has the Start work button.
- The fix still gets an independent test and an independent review.
- The item then ends as Closed, with the result in its log under Activity.
- Nothing is committed unless the user asks for it.
- Typing "fix it" in chat keeps working as it does today.

<!-- dude:managed:start -->
## Brainstorm Notes

References for the definition:

- Page: In `src/extensions/dude/frontend/feature-view.jsx`, `actionsFor` gives a captured item `Define`, `Keep brainstorming`, `Ship`, and `Flag`. `StatusCard` shows the first three as buttons and the rest under `More work actions`. `CONFIRM` holds the text of the `Ship` dialog: "Dude runs the remaining work up to the next gate or stop."
- Sending: In `src/extensions/dude/lib/needs-you.mjs`, `LIFECYCLE_ACTIONS` and `parseLifecycleActionBody` accept only fixed actions and fields, and `LIFECYCLE_ACTION_INSTRUCTIONS` holds what Dude is told. A new option changes these, the page, the rules below, and `docs/commands.md`. FR-020 to FR-022 of feature 089 describe the actions.
- Rules: In `src/skills/dude-work-intake/SKILL.md`, `## Ship` takes every captured idea through definition first, and `@dude ship` accepts no options. `## Continuous Reassessment` is the check for Q2; if the work outgrows it, Dude stops and asks. `## GitHub Issue Intake` already takes a small bug from the fix to `Tester` and an independent review without an idea or a spec.
- Mockups: `.dude/memory/guardrails.md` requires an approved mockup for any feature with a user interface, so this idea needs one for its own change to the page. The recommendation for Q3 needs an exception in that rule, and the user's answer decides it. The design pack (`dude-pack-design-workflow`) already leaves out "a small implementation fix with no open visual direction". The `Save as PNG` and `Copy as SVG` change is in the log of `.dude/ideas/101-canvas-pele-diagrams.md`.
- Ending: An idea without a spec ends as `status: resolved`, and Canvas shows it as `Closed`, like 049 and 054. The rules do not say who sets that status after a fix. The item then reads "it was not necessarily implemented" (`STATUS` in `feature-view.jsx`), which does not fit a finished fix.
- Older specs: A direct fix can leave one out of date. 116 changes what FR-004 of feature 104 says, and FR-019 of feature 101 still describes the download buttons that `Save as` replaced.
- Related: 113 is about showing Dude's next steps in Canvas. It is a separate idea, and nothing depends on this one.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-27T01:03:20Z - brainstorm: Captured the first draft from chat, with three open questions and five proposed assumptions.
