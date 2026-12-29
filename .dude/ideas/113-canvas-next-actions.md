---
title: Canvas Next Action Representation
slug: canvas-next-actions
status: defined
spec_path: .dude/specs/113-canvas-next-actions/spec.md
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

At 2026-12-28T15:25:01Z, the user wrote in chat (shortened to the parts about this idea):

> Goal: when your `Next:` needs something from me, show it visually in Canvas. I want to see at a glance what you need and why, and answer with a click instead of typing in chat.

> In question 7, also count work that is pushed but not merged yet.

> For each kind of `Next:` (a small question, a choice, an approval, delivering changes, starting a mockup), decide whether a form in `Inbox` or a normal Canvas control fits better.

At 2026-12-28T15:49:22Z, the user replied in chat to questions 6 and 7 instead of filling in the form in `Inbox`:

> Why are you obsessed with the Commit, push, PR, merge process. The next step is much more than that. It's whatever is needed from the user, it  could be an informational note , a mockup review, a decision to make among other cases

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
   - The user chooses the last step in a dialog: commit, push, pull request, or merge. The next step is selected at first: the commit, the push if everything is committed, the pull request if everything is pushed, or the merge if a pull request is already open.
   - Always up to the merge, after one confirmation.
   - Only up to the pull request. The user merges on GitHub.
   Recommendation: The user chooses the last step in a dialog: commit, push, pull request, or merge. The next step is selected at first: the commit, the push if everything is committed, the pull request if everything is pushed, or the merge if a pull request is already open.
   Rationale: Each step needs the one before it, so you only choose where Dude stops. In the days up to December 27, you asked for all four every time. On December 28, you asked twice for only a commit: "Fix both, then commit" and "commit, don't push just yet". So the dialog starts with the next step: if you confirm it by mistake, Dude goes only one step further. Git doesn't know about pull requests, so Canvas asks GitHub whether one is open. If someone else has to review, you can stop at the pull request.
   Answer: Why are you obsessed with the Commit, push, PR, merge process. The next step is much more than that. It's whatever is needed from the user, it  could be an informational note , a mockup review, a decision to make among other cases
7. When should Canvas offer to deliver changes?
   Options:
   - Only when there is something to deliver: changed files, commits that aren't pushed, or pushed work that isn't merged yet. Canvas reads all three from Git and shows them.
   - Always. Dude checks whether there is anything to deliver.
   Recommendation: Only when there is something to deliver: changed files, commits that aren't pushed, or pushed work that isn't merged yet. Canvas reads all three from Git and shows them.
   Rationale: You see at a glance what isn't delivered yet. All three count, because you can stop after any step. Canvas shows no button that does nothing, unless you merge on GitHub yourself: Git learns about the merge only at the next fetch, so Canvas still offers the work until then. If you click, Dude fetches first and sees that nothing is left, and the offer disappears. This adds Git to the sources in your answer to question 4, which names only files and open requests.
   Answer: Why are you obsessed with the Commit, push, PR, merge process. The next step is much more than that. It's whatever is needed from the user, it  could be an informational note , a mockup review, a decision to make among other cases

## Assumptions

Dude proposes these. You can change any of them.

- Dude passes the `Next:` of each reply to Canvas, unless it says `none`. Chat still shows it, and Canvas never reads the text there.
- Canvas shows the current one as a card at the top of its pages, except in `Inbox` and Review. The card says what kind it is, what Dude needs, and why. A request that Dude waits for in the middle of its work, such as a mockup review or a permission, gets the same card.
- For a decision that one click can answer, the card has a button for each answer and a field for an answer of your own. Delivering changes is just one of these decisions.
- A note has only `Got it`, and nothing is sent to Dude. Something to try comes with its steps and answers such as `It works` and `Something is wrong`. For a mockup, a permission, the open questions of an idea, or a form with several answers, the card opens the right page.
- Dude gets your answer at once and starts on it, even while background agents are still working. You see what was sent.
- Only one card is current. It stays until you answer it or write in chat, or until Dude sends a newer one. A note also goes away when Dude starts working again. After a restart of the app, the card is back, unless Dude was waiting for the answer in the middle of its work.
- In `Inbox`, the page of a request starts with what Dude needs and why. Paths, IDs, and checksums move into collapsed technical details, and a form with a button of its own no longer gets a second blue button, `Send response`.

<!-- dude:managed:start -->
## Brainstorm Notes

Settled by the user's answers of 2026-12-27:

- Canvas comes first, and chat is only the fallback. On 2026-12-09, the user wrote the same about 089: "Chat should be seconday, last option and maybe  complementary."
- The idea isn't split (answer 5).

Settled by the user on 2026-12-28:

- In chat at 15:14:07Z, the user asked to finish this idea with the pack `agent-ui` from idea 123: "Iwant to finisf feature 113 using this new pack". At about 15:17Z, the user added: "prepare the prompt for the main chat  to use the packs that we just created to represent visually  what's needed in the `Next`  request from the user."
- At 15:49:22Z, the user corrected the focus (last quote in `## Idea`). Dude reads it like this: The idea is about every `Next:`, that is, whatever Dude needs from the user or wants the user to know. Delivering changes is one ordinary decision among many. It gets no button, dialog, Git check, or question to GitHub of its own. The options, recommendations, and rationales of questions 6 and 7 no longer apply.
- In the review of round 1 of the mockup, the user wrote: "My only comment is to be explicit and that represent accurately the intention. So work harder on the visual representation of the intention itself. That's all. Overall, good job." At `Got it`: "This should be a button at the bottom of the message as in the other scenarios". At "Share the feature you want to start": "This has not a clear representation, but also a feature that it wants to be worked on, it might probably reuse a link to the new work intake rather than offering an option to create an idea ad hoc." So each card now shows its intention, and its main button leads to the place that Canvas already has for it.

Dude counted all 106 `Next:` lines of one session from 2026-12-20 to 2026-12-28, each by what it mainly asked for. Nine of them mention delivering at all. The last column is Dude's proposal for round 2 of the mockup.

| Lines | What they were about | The card |
| --- | --- | --- |
| 45 | Nothing needed, or what Dude does next | "Nothing to do now": a track of what Dude does now and next, and `Got it`. No card for `Next: none.` |
| 17 | Open questions of an idea | "Answer questions": each question with Dude's recommendation. The button opens them on the idea's page, where the controls from 119 are. |
| 15 | A decision | "Decide": tiles that show what each answer leads to, or simple buttons |
| 8 | A mockup to approve | "Review a mockup": a small picture of it, and `Open in Review` |
| 8 | Something to try | "Try it out": numbered steps, `It works`, and `Something is wrong` |
| 4 | Starting the next stage | "Next stage": the item's stages. `Define` is an answer, and `Ship` opens the dialog from 121. |
| 3 | A permission | "Allow": what happens and what is affected. The button opens the permission in `Inbox`. |
| 3 | A tip | "Good to know", with `Got it` |
| 2 | Delivering changes | "Decide", with a track of where the change stands |
| 1 | The next feature | "Start new work": the three ways of `New work`, each of which opens that page |

The table has no row for two more cases: If Dude needs several answers at once or a date, the card opens a form in `Inbox`, written in A2UI 1.0. To start a mockup, the user has the button from answer 3 on the item's page.

Checked by Dude on 2026-12-28:

- Chat: Since Dude passes the `Next:` itself, answer 4 still holds, and a step such as restarting the app no longer exists only in chat.
- Sending: Canvas treats Dude as idle only when no background agent and no attached shell command is running (`session.idle` in the SDK). Every message from Canvas waits for that today (`lifecycleBlocker` in `src/extensions/dude/frontend/use-canvas-data.js`). The answers to a card don't wait, but the places that a card opens still do, such as `New work` and an idea's page.
- End of a request: A request that Dude waits for ends as soon as anything is in the message queue (`pendingInput` in `src/extensions/dude/lib/needs-you.mjs`). According to the SDK, system items aren't in that queue, so a finished agent shouldn't end a request. What ended the question on 2026-12-22 is unknown. A restart ends a request too, because Canvas keeps requests only in memory (FR-011 of 057).
- `Inbox`: Here, the current `Next:` is a message instead of a card. In 119 (answer 4), the user agreed that `Inbox` holds only requests that wait for them, so a note appears only on the card. In 089, the user had the `Why` and `What` blocks removed, because they "sound very AI slopp". So the card and the page of a request say both in plain sentences without such headings.
- Forms: A form from the end of a reply must not make Dude wait or block other actions, as every request does today, even with `blocking: false`. Since idea 124, a click on a button of a form counts as an answer even without any other input. A note alone can answer a question too, as the user confirmed in 098 (answer 3). The rules for forms and an example are in `src/skills/dude-work-intake/SKILL.md`, `## Needs You Handoff`. If they differ from the pack, they count.
- Side chats: Canvas shows only requests from the main chat. So a `Next:` from a Side chat gets no card, and Dude asks in the chat itself (rule 5 in `### Admit The Request` of the same section). There, Dude also gives only a link to a mockup, so under answer 2, Canvas will say that it isn't up for review.

References:

- Page: In `src/extensions/dude/frontend/feature-view.jsx`, `StatusCard` says "Waiting on you: approve the design" until the design is approved, and the timeline marks "Design approval" the same way. The loop diagram on the `Design` tab (`ProcessLoopDiagram` in `diagrams.jsx`) puts the approval at `Proposed`, a step that is now usually skipped. All three have to follow answer 2, and the change needs an approved mockup that builds on 052 and 089.
- Running tasks: While a mockup waits, Canvas says that execution is paused and hides `Start work`, even if tasks run that don't depend on the mockup. The definition leaves that as it is.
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
- 2026-12-28T15:32:00Z - brainstorm: In chat, the user continued the idea. At the user's request, question 7 now also counts pushed work that isn't merged yet. In question 6, the dialog therefore starts with the next step in all three cases: the commit, the push, or the pull request. Both questions are still open.
- 2026-12-28T15:42:00Z - brainstorm: Question 6 now also covers work whose pull request is already open: the dialog then starts with the merge. Questions 6 and 7 are still open.
- 2026-12-28T16:20:00Z - brainstorm: In chat, the user corrected the focus instead of filling in the form with questions 6 and 7. Both are answered with that message, and the idea now covers every `Next:`. The assumptions are new, and no question is open.
- 2026-12-28T16:39:02Z - define: Created the first definition at .dude/specs/113-canvas-next-actions/spec.md with plan.md and tasks.md. T001@c4e91b07 (the message, the card, and the answer), T002@7d2fa6b3 (the pages), and T003@b85c0e1d (the status of a mockup) are blocked until the user approves the mockup. T004@e6a3974f (the rules for Dude) follows T002@7d2fa6b3. The notes are corrected where the definition decided differently.
- 2026-12-28T17:03:47Z - design: Round 1 of the mockup (sha256 91ef1614d15a0f305271a21fa4c6e06ea2ea4ecb725f50a8b1139e602057d045) goes to the user in Canvas Review. It shows ten real `Next:` lines as cards, a card on the Workbench page, a form in `Inbox`, and the status of a mockup. A measurement showed that an answer reaches Dude at once, even while a background command is running, so the plan no longer starts with it.
- 2026-12-28T17:37:25Z - design: The user reviewed round 1 (reviews/7f0187c4-7170-4ce6-a949-c0bc79de2818) and asked for changes: "be explicit and that represent accurately the intention. So work harder on the visual representation of the intention itself." `Got it` moves to the bottom of the card, and starting a feature leads to `New work` instead of a text field. "Overall, good job." Round 2 follows. Round 1 is kept in design/variants/round-1.
- 2026-12-28T18:23:44Z - design: Round 2 of the mockup (sha256 4224db0a71173215959054b7461ea5d4da22af944ec2670998ce65167f96f725) goes to the user in Canvas Review. Each kind now shows its intention with a shape of its own, all buttons are at the bottom, and "Start new work" leads to the three ways of `New work`. Spec, plan, and tasks follow round 2.
- 2026-12-28T18:29:34Z - design: The user approved round 2 of the mockup (sha256 4224db0a71173215959054b7461ea5d4da22af944ec2670998ce65167f96f725) in Canvas Review, without comments. T001@c4e91b07, T002@7d2fa6b3, and T003@b85c0e1d are released.
- 2026-12-28T18:30:10Z - work: T001@c4e91b07 is in progress in Lightweight Execution. The user asked to build after the approval and not to push.
- 2026-12-28T19:16:07Z - work: T001@c4e91b07 also changes scripts/build-release.test.mjs (its list of operations) and the event type in ag-ui-runs.mjs. Both follow from the new operation and the two new events.
- 2026-12-28T19:49:56Z - work: T001@c4e91b07 is done. The Tester checked all five acceptance points in the tests and in the real runtime: a click reached Dude after 15 ms while a background command was running, and the card was back after a restart. The Tester found one defect: in autopilot, an open question disappeared unanswered. The Coder fixed it, and the message to Dude now names the item. The Tester and the Code Reviewer checked both and approve. Spec, plan, and tasks follow in FR-013, FR-019, and the measurements.
- 2026-12-28T19:49:56Z - work: T002@7d2fa6b3 is in progress.
- 2026-12-28T23:14:56Z - work: T002@7d2fa6b3 is built and passes the Tester's checks of all four acceptance points, but the Code Reviewer rejected it: Canvas goes blank if a new card arrives while Review or the image editor is open. The Tester found that a form in a small window hides why it wasn't sent. These two points and some smaller ones go back to the author, because src/extensions/dude/frontend belongs to the shadcn UI Specialist. One small addition to the approved mockup: once the user has looked at a mockup in Review, its card offers `Approve in Inbox`.
- 2026-12-28T23:36:52Z - define: The user asked in chat what happens with a situation that no kind of card covers. The kinds stay fixed, and Dude writes the content each time, including forms. FR-030 now says what Dude does if no kind fits: "Decide" if it needs an answer, with a form built for this case if needed, or else "Good to know".
- 2026-12-29T02:21:25Z - work: T002@7d2fa6b3 is done. In the second run, the Tester passed all four acceptance points and every correction in WebKit and Chromium. After that came four small corrections. On that final version, the author's tests pass (t011-browser 49, browser 193, build 40, build-dev 32), and the Code Reviewer approves. The Tester's third run was stopped, because the user asked why it takes so long and to keep it pragmatic. From now on: one round of tests and review for each part.
- 2026-12-29T02:21:25Z - work: T004@e6a3974f is in progress before T003@b85c0e1d, because the user can use the card once Dude knows the rules.
- 2026-12-29T02:50:43Z - work: T004@e6a3974f is done. The skill, Dude's instructions, and the guide have the rules for the card. The Reviewer first rejected it, because cards often wouldn't name their work item, and because a deletion would have been an ordinary decision instead of a permission. The Coder fixed that, and the Reviewer approves. The Tester's run passes (needs-you 299, current-format-contract 250, build-dev 32, all again after the fix), and the four examples work in Canvas. The Agent UI Specialist finds no difference from A2UI 1.0.
- 2026-12-29T02:50:43Z - work: T003@b85c0e1d is in progress. The Coder (server and guide) and the shadcn UI Specialist (page) work at the same time, because their files don't overlap.
- 2026-12-29T02:57:15Z - work: T003@b85c0e1d also changes src/extensions/dude/work-index.test.mjs (the new field in its list of keys) and one title in canvas-server.test.mjs.
- 2026-12-29T04:00:35Z - work: T003@b85c0e1d is built. The Tester passes all four acceptance points and the four parts together in the real Canvas, and the Code Reviewer approves. Two small fixes are left: after an approval, the mockup's page in `Inbox` still asked for it, and the card for a next stage ticked off an execution that is still running.
- 2026-12-29T04:15:09Z - work: T003@b85c0e1d is done, and with it the feature. After the two small fixes, the author's tests pass (t011-browser 50, build 40, build-dev 32). Before them, the Tester passed all acceptance points and the four parts together, and the Code Reviewer approved on the condition of the first fix. The Rubber Duck retrospective is in the package. Not checked: the card in the Copilot app itself. The user tries it after a restart. Nothing is committed or pushed.
- 2026-12-29T04:29:50Z - work: The user tried the first real card in the Copilot app and answered it with the button `It works`. The answer reached Dude in chat, so the one point that couldn't be tested outside the app works, too.
- 2026-12-29T04:31:44Z - work: On the card, the user chose to put everything into `main`, and confirmed in chat to leave nothing behind. This feature goes in together with 123, 124, and the captured ideas 125 and 126.
