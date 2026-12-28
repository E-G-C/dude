---
title: Canvas Next Action Representation
slug: canvas-next-actions
status: draft
spec_path:
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Canvas Next Action Representation

## Idea

Routine coordinator `Next:` actions emitted in chat should have an accurate status and direct representation in Dude Canvas so users can run ordinary workflow steps from Canvas without falling back to chat.

At 2026-12-15T18:49:55Z (`2026-12-15T13:49:55.187-05:00`), while viewing `.dude/specs/099-canvas-rich-new-work-intake/plan.md` with Dude Canvas open, the user wrote:

> @dude flag the Next action like the this one should have. a representation in the Dude canvas, capture the details and example from this session  to tackle this new requirement later,

Session example (`099-canvas-rich-new-work-intake`): immediately after first definition of Feature `099-canvas-rich-new-work-intake` (`.dude/ideas/099-canvas-rich-new-work-intake.md` -> `.dude/specs/099-canvas-rich-new-work-intake/spec.md`), the feature was at `Stage: Defined`, `work_type: design`, `design_status: exploring`, and `preview_path: .dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html`, with no mockup file created on disk yet. The coordinator's chat response ended with: `Next: Review the definition package and tell me when to start building the Phase 1 UI mockup at .dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html`

At that exact moment in Dude Canvas, `Status & Next step` (`StatusCard`) rendered the headline `Waiting on you: approve the design` (`Who acts: You`, with the note `Design status is exploring; execution waits for design approval, the only required gate.`), even though no mockup existed yet for the user to review or approve. `Open in Review` did not appear (`preview.records.length === 0`), `Start work` was filtered out behind `hasDesignGate(p)`, and the `Design` tab showed only `design_status: exploring` plus a muted unavailable reason (`preview.reason`).

The closed item-level direct lifecycle actions (`define`, `ship`, `work`, `flag`, `reopen`, `brainstorm`, `track`) had no action to start or continue building the Phase 1 UI mockup, and Canvas had no general way to surface or invoke coordinator `Next:` steps. Seeing a concrete `Next:` action in chat, the user looked to Canvas to act on it and found neither an accurate status nor a button to start that step, working against `089-dude-canvas-redesign`'s goal that routine lifecycle steps run from Canvas while chat stays secondary.

Broader scope to evaluate at definition time: audit every workflow state where Dude emits a routine coordinator `Next:` step so chat's `Next:` has an honest Canvas representation where appropriate. States to cover include `design_status: exploring` with no mockup file on disk yet (build the UI mockup / start design exploration), `design_status: exploring` with an existing unproposed mockup (continue design iteration or propose for review), `design_status: proposed` (open in Review), reopened `design-gap` refinement, post-definition and post-review transitions, and any other workflow states where chat's `Next:` has no Canvas equivalent.

`Status & Next step` and relevant tabs (such as `Design`) should accurately distinguish "needs a mockup built or explored" from "ready for your design approval", and expose bounded, honest Canvas actions that keep canonical read-back alongside existing session and write-gate safeguards.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Which routine coordinator `Next:` transitions belong in Canvas's closed lifecycle action allowlist, and which should remain chat-only?
   Answer: Dude Camba abstracts user interaction into a user-friendly, chat-free approach. Actions should ideally use a UI for selection; chat is only a fallback. Prioritize UI over chat.
2. How should `Status & Next step` and the `Design` tab distinguish `design_status: exploring` before any mockup exists on disk, `design_status: exploring` with an existing unproposed mockup, and `design_status: proposed` ready for design approval?
   Recommendation: Canvas asks the user to approve the design only while a mockup is up for review, and shows `Open in Review` with it. Otherwise, it says that there is no mockup yet or that the mockup isn't up for review. `Status & Next step` and the `Design` tab say the same.
   Rationale: The question is still valid. Today, Canvas says "Waiting on you: approve the design" even before there is a mockup, as it did on the page of idea 121. In express shipping, the message would always be wrong, because the Reviewer approves the mockup in your place. A design now usually stays `exploring` until you approve it, so its status can't show whether there is something to review.
   Answer: Canvas asks the user to approve the design only while a mockup is up for review, and shows `Open in Review` with it. Otherwise, it says that there is no mockup yet or that the mockup isn't up for review. `Status & Next step` and the `Design` tab say the same.
3. Should starting or continuing a design mockup be a dedicated closed action (or pair of actions) in `LIFECYCLE_ACTIONS`, or an extension of an existing lifecycle action?
   Recommendation: One new action: a button that asks Dude to put a mockup up for review. Dude makes a new mockup or continues the existing one, but doesn't build the feature. The button appears while the design isn't approved and no mockup is up for review.
   Rationale: The question is still valid: none of the others has an answer yet, and Canvas has no button for just the mockup. `Ship` makes a mockup too, as it did for idea 121, but it also builds the feature, and `Start work` stays hidden until you approve the design. One action is enough, because Dude can see whether a mockup already exists. Restarting the app ends an open review, and the same button brings it back.
   Answer: One new action: a button that asks Dude to put a mockup up for review. Dude makes a new mockup or continues the existing one, but doesn't build the feature. The button appears while the design isn't approved and no mockup is up for review.
4. Should Canvas derive every `Next` status and action strictly from canonical workspace files and live provider feeds (without parsing ephemeral chat text), and how should states whose `Next:` step stays chat-only be displayed?
   Recommendation: Yes. Canvas bases the status and the next step only on the project's files and Dude's open requests in the `Inbox`, never on text in chat. It doesn't show steps that exist only in chat, so it never says that the user has nothing left to do.
   Rationale: The question is still valid. No answer is recorded yet, but the recommendations for questions 2 and 3 need only files and open requests, and Canvas already works that way. A step that exists only in chat, such as restarting the app, isn't recorded anywhere, so Canvas can't know when it applies or is done. Today, Canvas says "Who acts: No one" for a completed item, even if the next step in chat is to commit the change. Question 1 decides which steps get a button.
   Answer: Yes. Canvas bases the status and the next step only on the project's files and Dude's open requests in the `Inbox`, never on text in chat. It doesn't show steps that exist only in chat, so it never says that the user has nothing left to do.
5. The answer to question 1 also covers delivering changes (commit, push, PR, merge) and the small questions at the end of Dude's replies. Should this idea be split?
   Options:
   - Yes. This idea keeps the design status and the mockup button. Delivering changes and the small questions become ideas of their own.
   - No. Everything stays in this idea.
   Recommendation: Yes. This idea keeps the design status and the mockup button. Delivering changes and the small questions become ideas of their own.
   Rationale: Your answers settle the design status and the mockup button, so they can be built first. The other two still need decisions, for example how far one click on a delivery button goes. In one feature, everything would wait for those decisions.
   Answer: No. Everything stays in this idea.
6. How far should Dude go when the user delivers changes from Canvas?
   Options:
   - The user chooses the last step in a dialog: commit, push, pull request, or merge. The next step is selected at first: the commit, or the push if everything is already committed.
   - Always up to the merge, after one confirmation.
   - Only up to the pull request. The user merges on GitHub.
   Recommendation: The user chooses the last step in a dialog: commit, push, pull request, or merge. The next step is selected at first: the commit, or the push if everything is already committed.
   Rationale: Each step needs the one before it, so you only choose where Dude stops. In the days up to December 27, you asked for all four every time. On December 28, you asked twice for only a commit: "Fix both, then commit" and "commit, don't push just yet". So the dialog starts with the smallest step: a wrong click on the commit can be undone on your computer, while a merge reaches GitHub. If someone else has to review, you can stop at the pull request.
   Answer:
7. When should Canvas offer to deliver changes?
   Options:
   - Only when there is something to deliver: changed files or unpushed commits. Canvas reads both from Git and shows how many there are.
   - Always. Dude checks whether there is anything to deliver.
   Recommendation: Only when there is something to deliver: changed files or unpushed commits. Canvas reads both from Git and shows how many there are.
   Rationale: You see at a glance what isn't delivered yet, and Canvas shows no button that does nothing. Unpushed commits count, because you can stop after the commit. This adds Git to the sources in your answer to question 4, which names only files and open requests.
   Answer:

## Assumptions

Dude proposes these. You can change any of them.

- Delivering from Canvas works like typing `commit, push, PR, merge` in chat, up to the step you choose. Dude decides how to split the changes into commits, waits for the checks before a merge, and stops with a report if one fails.
- The dialog leaves out steps that don't work in the project, such as a pull request if the project isn't on GitHub.
- Dude's small questions appear in the `Inbox` with buttons for the answers, and Dude still asks them in chat. They don't keep Dude waiting or block other actions in Canvas. They stay until you answer them in Canvas or in chat, dismiss them, or restart the app.
- The idea is built as one feature in three steps: the design status with the mockup button, delivering changes, and the small questions. One mockup shows all three and is approved before the page changes.

<!-- dude:managed:start -->
## Brainstorm Notes

Settled by the user's answers of 2026-12-27:

- Canvas comes first, and chat is only the fallback. On 2026-12-09, the user wrote the same about 089: "Chat should be seconday, last option and maybe  complementary."
- The idea isn't split. The design status with the mockup button, delivering changes, and the small questions all belong to it.

Settled by the user on 2026-12-28:

- In chat at 15:14:07Z, the user asked to finish this idea with the pack `agent-ui` from idea 123: "Iwant to finisf feature 113 using this new pack". The pack is installed here. It has one skill for A2UI 1.0, one for AG-UI 1.0, and the Agent UI Specialist, which gives advice and compares code with the official examples.
- At about 15:17Z, the user widened the wish in chat: "prepare the prompt for the main chat  to use the packs that we just created to represent visually  what's needed in the `Next`  request from the user." Dude reads it like this: Whenever a `Next:` needs something from the user, Canvas shows it visually, using the pack. That covers more than the small questions in the assumptions.

Still open: which kinds of `Next:` become an A2UI form in `Inbox`, and which stay an ordinary control of Canvas. It's about small questions, choices, approvals, delivering changes, and starting a mockup, which gets the button from answer 3 in any case. The definition decides it, and the mockup shows it.

Checked by Dude on 2026-12-28:

- The pack: In Dude's view so far, it helps most with the small questions. A button for each answer needs an A2UI form, because an ordinary question in `Inbox` shows its answers as radio buttons above `Send response`. The design status, the mockup button, and the dialog for delivering changes fit better as ordinary parts of Canvas, because they depend on the state of the project and not on a request from Dude.
- Asking without waiting: This is up to Canvas's own code (see "Inbox requests" below). If Dude doesn't wait, a click has to start a new turn. Canvas already does that for buttons such as `Define` and, over AG-UI, for mini-apps, so the AG-UI skill may help here.
- Limits: `preview` and `permission` requests can't have a form, so approving a mockup and granting a permission keep their own displays. Answer 4 still holds: Canvas doesn't show steps that exist only in chat. A `Next:` has to reach it as a request from Dude or through the project's files.
- One click: Since idea 124, a click on a button of a form counts as an answer even without any other input, and Dude learns which button it was. So one click can answer a small question. The rules for these forms and an example are in `src/skills/dude-work-intake/SKILL.md`, `## Needs You Handoff`. If they differ from the pack, they count.
- Side chats: Canvas shows only requests from the main chat, so in a Side chat, Dude asks only in the chat itself (rule 5 in `### Admit The Request` of the same section). The assumption that small questions appear in the `Inbox` therefore holds only for the main chat. In a Side chat, Dude also gives only a link to a mockup, so under answer 2, Canvas will say that it isn't up for review.

Proposed by Dude in addition to the assumptions, and not confirmed by the user yet. The numbers come from the `Next:` lines of 32 replies from 2026-12-24 to 2026-12-27:

- Canvas already has controls for answering questions, `Define`, `Ship`, and approving a mockup. The button from question 3 adds starting and continuing one.
- Delivering changes: Six replies asked for `commit, push, PR, merge`, and Canvas has nothing for it. A commit covers the whole workspace, so the button belongs to the workspace and not to an item's page. Its dialog has one choice, how far Dude goes (question 6), because four checkboxes would allow combinations that make no sense.
- Small questions: Nine replies ended with a question that the user could only answer in chat, such as "split off the councils?", "delete the merged branches?", or "drop this rule?". Under answer 1, the user should be able to reply with a click. If the user replies in chat instead, Dude has to withdraw the request, because Canvas doesn't read chat.
- Steps outside Dude, such as restarting the app, stay in chat.

References:

- Page: In `src/extensions/dude/frontend/feature-view.jsx`, `StatusCard` says "Waiting on you: approve the design" until the design is approved, and the timeline marks "Design approval" the same way. The loop diagram on the `Design` tab (`ProcessLoopDiagram` in `diagrams.jsx`) puts the approval at `Proposed`, a step that is now usually skipped. All three have to follow answer 2, and the change needs an approved mockup that builds on 052 and 089.
- Buttons: While the design isn't approved, `StatusCard` shows only one action as a button: `Ship`, or `Flag` once a task is blocked, with `Ship` in the menu. The mockup button has to come first in both cases. Its label is still open. "Continue mockup" would mislead after a restart, when the mockup may be finished. `Ship` also makes the mockup on its way.
- Data: `previewEligibility` in `needs-you.jsx` knows whether a review is open, and the `Design` tab shows its `reason` if none is. Canvas doesn't read yet whether the file at `preview_path` exists. `workProgress` in `src/skills/dude-engine/lib/work-progress.mjs` reports the same gate for `exploring` and `proposed`.
- Running tasks: Tasks that don't depend on the mockup can run while it waits, as T001 of 121 did. Canvas still says that execution is paused, and it hides `Start work`.
- Express shipping: In an express run (121), the Reviewer approves the mockup, so Canvas must not ask the user.
- Nothing left to do: Completed and closed items say "Who acts: No one". The progress report ("Nothing is waiting for you on this work item.") and an empty `Inbox` ("Nothing is waiting on you.") make the same claim. All three have to change with answer 4.
- Inbox requests: `request.blocking` already exists, but it only affects the label ("Blocking" or "Advisory") and a filter. With both values, Dude waits, and Canvas says "A request is waiting for you in Inbox. Finish it first; nothing is sent." (`lifecycleBlocker` in `src/extensions/dude/frontend/use-canvas-data.js`). The small questions can become advisory requests that really don't wait. On an item's page, an open request also moves all actions but one into the menu.
- Git: Canvas doesn't read Git for work items. It already runs one local command for its data, `bd` in `src/extensions/dude/lib/projection.mjs`, and can read the Git status the same way.
- Sending: In `src/extensions/dude/lib/needs-you.mjs`, `LIFECYCLE_ACTIONS` and `parseLifecycleActionBody` accept only fixed actions and fields, and `LIFECYCLE_ACTION_INSTRUCTIONS` holds what Dude is told. The mockup and delivery actions have to be added there. The delivery action can carry how far to go in a field with fixed values, as `ship` does with `express` since 121.
- Delivery rules: Dude has no procedure for delivering, only single rules. `## GitHub Issue Intake` in `src/skills/dude-work-intake/SKILL.md` covers pull requests for issues, a guardrail tells Dude to do only what was asked, and a lesson tells Dude to show all changes before a merge. For that, the dialog can list them.
- Earlier work: FR-020 and FR-025 of `089-dude-canvas-redesign` describe the eight actions and the `Status & Next step` card, and this idea changes both. 099, the example under `## Idea`, is done, and its mockup exists by now. This idea isn't part of 102 and doesn't depend on it.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-15T18:50:14Z - brainstorm: Captured first draft from session flag requesting Canvas representation for coordinator Next actions.
- 2026-12-27T20:22:18Z - brainstorm: The user asked through Canvas for a recommendation on question 2. The question is still valid and now has one. Its answer is still open.
- 2026-12-27T20:35:31Z - brainstorm: The user asked through Canvas for a recommendation on question 3. The question is still valid and now has one, which builds on the recommendation for question 2. All four answers are still open.
- 2026-12-27T20:47:14Z - brainstorm: The user asked through Canvas for a recommendation on question 4. The question is still valid and now has one, which builds on the recommendations for questions 2 and 3. All four answers are still open.
- 2026-12-27T21:08:18Z - brainstorm: The user answered questions 1 to 4 through Canvas. Answer 1 puts Canvas before chat and widens the idea. Question 5 is new and open: whether to split the idea.
- 2026-12-27T21:20:19Z - brainstorm: The user answered question 5 through Canvas: everything stays in this idea. Questions 6 and 7 about delivering are new and open. The assumptions now propose how delivering and the small questions work.
- 2026-12-28T15:18:00Z - brainstorm: In chat, the user asked to finish this idea with the pack `agent-ui`. The notes now say what the pack helps with, that one click can answer a small question since idea 124, and what is different in a Side chat. Questions 6 and 7 are still open.
- 2026-12-28T15:21:00Z - brainstorm: In chat, the user widened the wish. As Dude reads it, Canvas should show visually whatever a `Next:` needs from the user. The notes now say so and leave open which kinds of `Next:` become a form. For question 6, Dude now recommends that the dialog starts with the next step instead of the merge, because the user asked twice for only a commit on 2026-12-28. Questions 6 and 7 are still open.
