---
title: Express Shipping for Work Items
slug: canvas-direct-fix
status: defined
spec_path: .dude/specs/121-canvas-direct-fix/spec.md
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Express Shipping for Work Items

## Idea

Add a direct fix option to work items in the Workbench. For a quick fix, Dude then makes the change without a spec or a mockup. Today, Ship first writes a spec, a plan, and tasks for every captured item, so a quick fix has to go through chat.

At 2026-12-27T01:01:50Z, the user wrote:

> also create an idea on adding a direct fix option to thw workbench workitems , take as example the current situation where is a quick fix, no mockup or specs needed given the nature of the the work, an idea could be  an option in the ship comand ( ship option in the specific item being worked on)

The "current situation" was idea 116, "Single-Click Launch for Installed Apps in Canvas Apps View". Both of its questions were answered, and the change is small: one click instead of two, its test, and one sentence in the guide. Nothing looks different. Dude recommended a direct fix without a spec or a mockup, but only in chat. Canvas offered Define, Keep brainstorming, Ship, and Flag, so the user had to go to the chat and type "fix it".

At 2026-12-27T13:05:10Z, the user replied in chat to a sketch of the `Ship` dialog that listed the stages of both choices. The first point breaks off in the original:

> - Full path, I wouldnt mention the stages, the one you lists might be  specific to the coding pack, a lean Dude might define a shorter basic journey in the 
> - At some point  ship was meant to one-shot thigs, however we realized there's time we need to stop for user input ( spec modifications or mockup approval for example) I wonder if   we can add an opiton to one-shot , no human user input required? something like autopilot in Github copilot or Auto mode in Claude? but while these modes are more focused on permissions, I'd like to make it about user input  where somehow ( maybe an agent, agent council...) makes the decisions for  this particualr express shipping option

This widens the idea from quick fixes to any item that should be done in one go.

At 2026-12-27T13:27:56Z, the user asked about a sketch of the `Ship` dialog with the label "The change may" above its three checkboxes:

> - do the options under "The change may" are those informational only or enforced options. is not clear.

At 2026-12-27T13:44:43Z, the user approved in chat the three checkboxes in the `Ship` dialog under the label "Allow Dude to", as binding limits without a technical lock:

> - approved the options for ship as your last proposal

At 2026-12-27T14:46:48Z, the user replied in chat to a sketch of the `Ship` dialog with the setting "Who decides for you: One agent / A council of three agents (costs more)":

> - remove the cost comment,
> - in the council, remove the specific  number of agents, we might need a section to configure the councl, but you are limiting something that can be flexible

At 2026-12-27T14:52:30Z, the user asked in chat whether a pack can bring its own council, and at 2026-12-27T14:53:11Z suggested a generic one:

> Thinking a bit about it, can a pack bring in their own council? Think about it, if a pack defines a visual workflow, the visual council might be very different from a  codiong council  
>
> what do you thinl?

> we could have a genric council

At 2026-12-27T15:03:07Z, the user agreed in chat to move the councils to idea 122 and to ship this idea:

> spit, then ship it

At 2026-12-27T17:13:38Z, the user commented in Canvas on the three checkboxes in round 1 of the mockup:

> By default, these options are selected as the intentions of the user is already an express process. 

## Open Questions

For definition; no answer is needed to capture this idea.

1. Where should the user choose a direct fix instead of the full path (spec, plan, and tasks first)?
   Options:
   - In the Ship dialog, as a choice between the two.
   - On a separate button next to Ship.
   Recommendation: In the Ship dialog, as a choice between the two.
   Rationale: This follows your suggestion, and Ship already opens a dialog where you confirm. Before you choose, the dialog can show what a direct fix leaves out and what stays, as Dude did in chat for idea 116. An item shows at most three actions as buttons, so a new one would end up in the More work actions menu.
   Answer: In the Ship dialog, as a choice between the two.
2. Who decides that an item is small enough for a direct fix?
   Options:
   - The user chooses. Dude checks first and says so if the item is too big.
   - Dude offers a direct fix only on items it finds small enough.
   Recommendation: The user chooses. Dude checks first and says so if the item is too big.
   Rationale: You know what you want fixed. Dude already has a rule for this check: one clear result, nothing left to decide, and no new architecture, public interface, or stored data. Dude suggested the direct fix for idea 116 in chat, but with the second option it would have to judge every captured item in advance.
   Answer: The user chooses. Dude checks first and says so if the item is too big. 
   May not be even related to the size of the efffort , the user maight want to one-shot something , therefore the user is the one deciding.
3. What if the fix changes how something looks?
   Options:
   - A direct fix also means no mockup. If the fix rearranges a screen or adds a new one, Dude stops and offers the full path.
   - A direct fix is only for changes that look the same as before.
   Recommendation: A direct fix also means no mockup. If the fix rearranges a screen or adds a new one, Dude stops and offers the full path.
   Rationale: Otherwise even a new button label would need a spec and a mockup, but you got the Save as PNG and Copy as SVG buttons without one. This choice adds an exception to your rule that interface work needs an approved mockup. For fixes like idea 116, where nothing looks different, the second option would be enough.
   Answer: let the user choose the scope or blast readio of the effort, add options to the "express shipping”  with checkbox or something.
4. What should Dude do when the work needs more than the user selected?
   Options:
   - At the start, Dude says so and asks. After that, it does only what the boxes allow and tells the user at the end what is missing.
   - Dude never asks. It does only what the boxes allow and tells the user at the end what is missing.
   - Dude stops at any time, says what it needs, and asks.
   Recommendation: At the start, Dude says so and asks. After that, it does only what the boxes allow and tells the user at the end what is missing.
   Rationale: Right after the start, you are usually still there, and later you don't have to be. You already chose that Dude checks first and says so. If you select every box, this never comes up.
   Answer: At the start, Dude says so and asks. After that, it does only what the boxes allow and tells the user at the end what is missing.
5. Who decides in express shipping when Dude would normally ask the user, for example about an open question, a change to the spec, or a mockup?
   Options:
   - The Reviewer, an agent that didn't write what it judges.
   - A council of several agents.
   - Dude itself, following its own recommendations.
   Recommendation: The Reviewer, an agent that didn't write what it judges.
   Rationale: The Reviewer comes with every installation, even without packs. Dude would be judging its own proposals, and a council takes longer. One independent agent is enough, because you see every decision with its reason at the end and can still change it.
   Answer: the user chooses, a single Agent or council
6. Does express shipping leave out the spec and the mockup?
   Options:
   - Dude decides for each item. A small one needs neither. For a bigger one, Dude makes what helps, without waiting for the user's approval.
   - Always. Express shipping has no spec and no mockup.
   Recommendation: Dude decides for each item. A small one needs neither. For a bigger one, Dude makes what helps, without waiting for the user's approval.
   Rationale: A bigger item goes wrong more easily without a plan. A spec or a mockup doesn't cost you a stop, because the agent from question 5 approves it. You find both with the result.
   Answer: Dude decides for each item. A small one needs neither. For a bigger one, Dude makes what helps, without waiting for the user's approval.

## Assumptions

Dude proposes these. You can change any of them.

- Every item that offers Ship gets the express shipping option.
- Nothing is committed unless you ask for it. Everything that leaves your computer or can't be undone also stays your decision, such as a push, a merge, a release, or deleting data. The same goes for sign-ins, costs, and permission prompts.
- With the result, you get every decision that was made for you, each with its reason, and you can change any of them.
- If the work can't be finished, for example because tests keep failing, it ends with a report instead of a question.
- The result still gets an independent review and, where a test specialist is installed, an independent test.
- An item with a spec ends as Completed, and one without ends as Closed. Either way, the result is in the item's log under Activity.
- Typing "fix it" in chat keeps working as it does today.
- The checkboxes for express shipping set binding limits. Dude leaves out what you don't allow, and the independent review checks the finished change against your selection. There is no technical lock that stops Dude from going further.
- In express shipping, the Reviewer decides for you. Every installation has it, and it writes no proposals itself. You can choose a council once idea 122 is built.

<!-- dude:managed:start -->
## Brainstorm Notes

Settled by the user's answers and messages of 2026-12-27:

- In the `Ship` dialog, the user chooses between the full path and express shipping, whatever the size of the item. The dialog names no stages, because they depend on the installed packs.
- The two choices differ in who decides. On the full path, Dude stops when it needs the user's decision. Express shipping is done in one go, and the Reviewer decides in the user's place. The choice between one agent and a council (Q5) follows with idea 122.
- For that one run, the user hands over decisions such as a change to the spec or the approval of a mockup. Permissions are not part of this.
- With checkboxes, the user sets the blast radius, meaning how far the change may go. There are three under the label "Allow Dude to": "change how something looks", "add or rearrange a screen", and "change the architecture, a public interface, or stored data". All three are selected at first, and the user deselects what Dude must not do. The user approved the checkboxes and their label on 2026-12-27, together with the assumption that they set binding limits. The mockup still has to show them in the real dialog.
- At the start, Dude checks whether the work needs more than the boxes allow. If it does, Dude says so and asks. This is the only question that express shipping can still ask. After that, Dude does only what the boxes allow. If a change goes further anyway, that part is taken out before the user gets the result, and the report names what is missing.
- Dude decides for each item whether it needs a spec or a mockup. A small one needs neither. For a bigger one, Dude makes what helps, without waiting for the user's approval.

Proposed by Dude in addition to the assumptions, and not confirmed by the user yet:

- With none of the three checkboxes selected, nothing that they name may change. Everything else the item needs may change, including its tests and docs, as in 116. With all three selected, Dude can do a bigger item in one go.
- In chat, all three changes are allowed, except those that the message rules out. Dude doesn't ask for limits.
- A run can still wait at one of the host's permission prompts, because those stay with the user.
- A decision made for the user is never recorded as the user's answer.

References for the dialog and small items:

- Page: In `src/extensions/dude/frontend/feature-view.jsx`, `CONFIRM` holds the text of the `Ship` dialog: "Dude runs the remaining work up to the next gate or stop." This change to the page needs an approved mockup. `actionsFor` offers `Ship` on captured, defined, in-progress, and blocked items. The first assumption covers all of them, because a defined item can wait for a decision too, such as the approval of a mockup.
- Sending: In `src/extensions/dude/lib/needs-you.mjs`, `LIFECYCLE_ACTIONS` and `parseLifecycleActionBody` accept only fixed actions and fields, and `LIFECYCLE_ACTION_INSTRUCTIONS` holds what Dude is told. FR-020 to FR-022 of `089-dude-canvas-redesign` describe the actions. `113-canvas-next-actions` is a separate idea that may change the same list.
- Chat: `@dude ship` accepts no options, and Canvas works only in a host that supports it, so chat needs its own way to choose express shipping. That also changes `docs/commands.md`.
- Small items: In `src/skills/dude-work-intake/SKILL.md`, `## Ship` takes every captured idea through definition first. `## GitHub Issue Intake` already takes a small bug from the fix to `Tester` and an independent review without an idea or a spec. `## Continuous Reassessment` is the check for Q2 and Q4; for "fix it" in chat, it still stops and asks.
- Ending: An item with a spec ends as `Completed`. One without a spec ends as `status: resolved`, as 116 did, and Canvas shows it as `Closed`. The rules do not say who sets that status after a fix. The item then reads "it was not necessarily implemented" (`STATUS` in `feature-view.jsx`), which does not fit finished work. `Ship` also refuses an item that depends on a `resolved` one (`ship-plan` in `src/skills/dude-lightweight-execution/backlog.mjs`).
- Older specs: Work without its own spec can leave an older spec out of date. 116 did that to the spec of feature 104, and one line in 104's log was enough to say so.

References for the deciding agent:

- Basis: Whoever decides has to work from the user's own words, the guardrails, and earlier decisions, not from Dude's summary. In 120, the first mockup fitted Dude's reading of the request and was still wrong. The user noticed it: "So the map itself is not rendered in the new view. ?"
- Rules that stop for the user and need an exception: `### Pre-Work Answerability` in `dude-work-intake`, `### Explicit Ship` in `dude-feature-definition`, `clarification required` under `## Stops` in `dude-work`, `## Approval Gate` in `dude-pack-design-workflow`, and the mockup rule in `.dude/memory/guardrails.md`. The design pack already leaves out "a small implementation fix with no open visual direction", but not a new screen. The mockup rule is the user's own, and the answers to Q5 and Q6 are the user's exception for express shipping. The text of the guardrail still has to change with this feature.
- The Reviewer: `src/agents/dude-reviewer.agent.md` allows it no architecture decisions, but the third checkbox can call for one. `ESCALATE` has nobody to go to here, so the choice that is easier to undo should win. The Reviewer may not review its own work, so the final review needs a run that made none of these decisions.
- Earlier ideas: 039 sets today's limits, and the spec has to say where it departs from them. Ship decides only before the work starts (FR-001) and only when one choice is clearly best (FR-005), and a central resolver is ruled out (FR-020). It reports such decisions only in the final reply (FR-018), so Canvas would not show them. 013 rejected runs that approve everything and have no independent review (`Cautions (do not import)`). 053 says that a critic must not take the design approval away from the user; here, the user hands it over.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-27T01:03:20Z - brainstorm: Captured the first draft from chat, with three open questions and five proposed assumptions.
- 2026-12-27T12:20:17Z - brainstorm: The user asked through Canvas for recommendations on all open questions. All three recommendations stay the same, and their rationales now include what the direct fix of idea 116 showed. All three answers are still open.
- 2026-12-27T12:39:11Z - brainstorm: The user answered all three questions through Canvas. In the `Ship` dialog, the user can choose express shipping and sets with checkboxes how far the change may go. Two follow-up questions are open.
- 2026-12-27T12:47:15Z - brainstorm: Added a third follow-up question: what Dude should do in express shipping when the item still has open questions. Three follow-up questions are open.
- 2026-12-27T13:06:28Z - brainstorm: In chat, the user suggested a `Ship` dialog that names no stages and express shipping that needs no user input, with an agent or a council deciding. New direction: on the full path, Dude stops for the user's decisions; express shipping is done in one go, and an agent decides in the user's place. The title changed from "Direct Fix Option for Work Items" to "Express Shipping for Work Items". Question 5 is reworked, question 6 now asks who decides, and question 7 is new. Questions 4 to 7 are open.
- 2026-12-27T13:18:41Z - brainstorm: Removed question 4, because the user had already asked for the checkboxes in the answer to question 3. Questions 5 to 7 are now 4 to 6. The assumptions now match the new direction. Three questions are open.
- 2026-12-27T13:29:16Z - brainstorm: The user asked whether the three checkboxes are only informational or enforced. A new assumption says that they set binding limits, without a technical lock. Their label changes from "The change may" to "Allow Dude to", and the notes no longer say that no agent can widen the scope. Three questions are still open.
- 2026-12-27T13:46:11Z - brainstorm: In chat, the user approved the three checkboxes in the `Ship` dialog and their label "Allow Dude to", as binding limits without a technical lock. The notes now list them as settled, and the mockup still has to show them in the real dialog. Questions 4 to 6 are still open, because the message doesn't mention them.
- 2026-12-27T14:33:35Z - brainstorm: The user answered questions 4 to 6 through Canvas. In express shipping, the user chooses whether one agent or a council decides. A new assumption proposes one agent as the default and says what a council is. No question is open.
- 2026-12-27T14:47:48Z - brainstorm: In chat, the user asked to remove the cost comment and the number of agents from the council option in the `Ship` dialog, and suggested a section to configure the council. The assumption about the council no longer has a number. Question 7 is new and open: where the user should choose who is on the council.
- 2026-12-27T14:53:45Z - brainstorm: In chat, the user asked whether a pack can bring its own council and suggested a generic one. A new assumption proposes both and lets Dude pick the council that fits each decision. Question 7 now asks where the user should change who is on a council, and it is still open. The notes drop the choice of another single agent.
- 2026-12-27T15:03:51Z - brainstorm: In chat, the user agreed to split off the councils and to ship this idea. Question 7, the two council assumptions, and the council notes moved to idea 122. A new assumption says that the Reviewer decides in express shipping. No question is open.
- 2026-12-27T15:11:00Z - define: Created the first definition at .dude/specs/121-canvas-direct-fix/spec.md with plan.md and tasks.md. The dialog (T002@a53d000f) waits for the user's approval of its mockup. The message and the rules (T001@fbd5df08) don't wait.
- 2026-12-27T15:22:45Z - block: Set T002@a53d000f to blocked until the user approves the mockup of the `Ship` dialog. T001@fbd5df08 does not wait for it.
- 2026-12-27T15:23:24Z - work: Claimed T001@fbd5df08 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-27T15:51:21Z - work: Closed T001@fbd5df08 (task-settled, 1 attempt). A `ship` message from Canvas can carry the limits of an express run, the rules for express shipping are in `dude-work-intake` with pointers from definition, Work, the design workflow, the coordinator, and the Reviewer, and `@dude express ship` starts it from chat. The guardrail on mockups has its exception. Independent test: 9 of 9 checks passed. Independent review: accepted.
- 2026-12-27T17:14:10Z - define: The user commented in Canvas on round 1 of the mockup, so all three checkboxes now start selected. Dude proposes the same for chat: all three changes are allowed, except those that the message rules out. T002@a53d000f covers both, and T001@fbd5df08 stays done.
- 2026-12-27T17:23:35Z - design: The user approved round 2 of the mockup in Canvas (.dude/specs/121-canvas-direct-fix/design/express-shipping-dialog.html, sha256 05aaa1a4d5f79b0e692830f7076cb01b053e51da1d092a08badf7db69749fb51). design_status is approved, and T002@a53d000f is no longer blocked.
- 2026-12-27T17:23:49Z - work: Claimed T002@a53d000f for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-27T18:09:36Z - work: Closed T002@a53d000f (task-settled, 1 attempt). The `Ship` dialog in Canvas offers "Full path" and "Express shipping" with three checkboxes that start selected, Canvas sends the selection, Closed items have a true text, and chat uses the same default. Independent test: 12 of 12 checks passed. Independent review: accepted. All tasks of 121 are done.
- 2026-12-27T18:09:36Z - design: The built dialog matches the approved mockup (sha256 05aaa1a4d5f79b0e692830f7076cb01b053e51da1d092a08badf7db69749fb51) in light and dark at 1200 and 420 px, in WebKit and Chromium. Close classification: Matches approved spec.
- 2026-12-27T18:12:51Z - fix: Closed the gap that the retrospective found. Rule 3 of `### Express Shipping` in `dude-work-intake` now says that items that have to ship first take the normal stages and end as Completed. `docs/commands.md` gives the current size limit. Contract, dev build, and upgrade tests pass, and the Reviewer approved both changes.
