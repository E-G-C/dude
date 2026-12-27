---
title: Express Shipping for Work Items
slug: canvas-direct-fix
work_type: design
design_status: approved
approved_direction: "Round 2: two choices, and all three checkboxes start selected"
preview_path: .dude/specs/121-canvas-direct-fix/design/express-shipping-dialog.html
---

# Design Proposal: Express Shipping for Work Items

Ship a work item in one go. The user sets the limits, and the Reviewer decides in the user's place.

## Visual Intent

The `Ship` dialog stays small: two choices, each with a short line that says who decides.
The checkboxes appear only while "Express shipping" is selected.

## Scope And Surfaces

In scope are the `Ship` dialog of a work item, the same choice in chat, and the text for
Closed items in Canvas.

Out of scope are councils (idea 122), a technical lock for the limits, and shipping an item
that depends on a Closed one. Ship keeps refusing that last case with its existing message.

Express shipping departs from `039-ship-checkpoint-autonomy` in three ways. Decisions can also
come after work has started, they don't need a clearly best choice, and the item's log keeps
them. The full path keeps the rules of 039.

The user approved the [round 2 mockup](design/express-shipping-dialog.html) (sha256 05aaa1a4d5f79b0e692830f7076cb01b053e51da1d092a08badf7db69749fb51) on 2026-12-27T17:23:35Z.

## Build requirements that override the mockup

- While sending is blocked, the dialog shows today's warning with its reason above the buttons. The mockup doesn't show it.
- `Reopen` and `Track in Beads` use the same dialog. They get its spacing and button position and keep their texts.

## User Scenarios

### US1 - Ship an item in one go from Canvas (P1)

**Independent test:** On a small captured item that has an open question and needs no visible
change, open `Ship`, select "Express shipping", deselect "change how something looks", and
confirm. The finished change arrives without another question. The report gives the decision
on the open question with its reason, and nothing looks different.

### US2 - Do the same in chat (P2)

**Independent test:** Send `@dude express ship <target>` without limits. All three changes are
allowed, and Dude finishes as in US1 without asking for limits. `@dude ship <target>` works as
before.

## Key Entities

An **express run** ships one item once. Its **limits** are the changes that the user allows, with
the checkboxes or in the chat message. A **decision** is a choice that the Reviewer makes in the
user's place.

## Functional Requirements

Choosing express shipping:

- **FR-001:** On every item that offers `Ship`, the dialog has two choices: "Full path", which is preselected, and "Express shipping".
- **FR-002:** "Full path" works exactly as `Ship` does today.
- **FR-003:** The dialog names no stages and says nothing about cost.
- **FR-004:** "Express shipping" shows three checkboxes under "Allow Dude to", all of them selected at first: "change how something looks", "add or rearrange a screen", and "change the architecture, a public interface, or stored data".
- **FR-005:** The choice and the limits count for one express run only.
- **FR-006:** In chat, `@dude express ship [<target>]` or the same request in other words starts an express run.
- **FR-007:** In chat, all three changes are allowed, except those that the message rules out.
- **FR-008:** `@dude ship` keeps its one optional target and no flags.

During an express run:

- **FR-009:** At the start, Dude compares the work with the limits. If the work needs more, Dude says what it needs and asks.
- **FR-010:** Dude asks at most that one question.
- **FR-011:** Dude decides for each item whether a spec or a mockup helps.
- **FR-012:** Dude never waits for the user's approval of a spec or a mockup.
- **FR-013:** Where a rule would stop for the user's decision, Dude gives the options to a separate run of the Reviewer, which chooses one. It works from the user's own words, the guardrails, and earlier decisions.
- **FR-014:** If the Reviewer can't decide, the option that is easiest to undo wins.
- **FR-015:** A decision is never recorded as the user's answer or approval.
- **FR-016:** A new guardrail that needs the user's decision is not adopted, and the report names it.
- **FR-017:** These stay with the user, whatever the limits: commit, push, merge, release, deleting data, anything else that leaves the computer or can't be undone, sign-ins, costs, and permission prompts.

At the end:

- **FR-018:** The final independent review comes from an agent run that made none of the decisions.
- **FR-019:** That review compares the finished change with the limits.
- **FR-020:** What goes beyond the limits is taken out before the user gets the result, and the report names what is missing.
- **FR-021:** The report and the item's log give every decision with its reason.
- **FR-022:** If the work can't be finished, the express run ends with a report instead of a question.
- **FR-023:** An item with a spec ends as Completed, and one without ends as Closed.
- **FR-024:** Canvas no longer says that a Closed item was not necessarily implemented.

## Edge Cases

- If the work needs a step that stays with the user, such as deleting data, the question at the start names it. If this shows only later, the report names it.
- If other items have to ship first, the question at the start names them too.
- An express run can wait at a permission prompt.

## Visual Success Criteria

- **VSC-001:** Match the approved mockup in light and dark. Contrast: 4.5:1 for normal text, 3:1 for essential lines and focus.

## Measurable Success Criteria

- **SC-001:** With the keyboard alone, the user can open the dialog, set the limits, and start an express run.
- **SC-002:** On a small item within the limits, an express run asks nothing and ends with the finished change.
- **SC-003:** Every decision in the report is also in the item's log.

## Assumptions

The limits are binding rules. No technical lock enforces them.
The default for chat (FR-007) is Dude's proposal. The user asked for it only in the dialog.
Typing "fix it" in chat works as it does today.
