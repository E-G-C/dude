---
title: Lightweight Epics and Dependency Authoring
slug: lightweight-epic-authoring
---

# Lightweight Epics and Dependency Authoring

An idea can say that it's an Epic. Dude records Epics and dependencies during the conversation,
Canvas shows the Epics with and without Beads, and a script copies them to Beads.

## Why

Nothing in an idea says today that it's an Epic, so Canvas has to guess. In this project, it shows
10 Epics, but only 102, 105, and 108 are meant as Epics, and 105 isn't among the 10. Dude writes
dependencies into the ideas by hand, and its instructions don't say when. Beads doesn't know that one
feature waits for another, so it can offer tasks too early.

## Scope

In scope are the mark for an Epic, recording Epics and dependencies in chat, Dude's own corrections
of their definitions, the groups under `Epics` in `Workbench`, and the copy in Beads.

Out of scope:

- Buttons in Canvas for Epics and dependencies (idea 107), and any new command.
- Taking over Epics or dependencies that someone changes in Beads.
- A drawing of the Beads board in Canvas.

This spec amends two earlier ones, which stay unchanged as history:

- In `094-epic-continuity`, an Epic has no mark. Now it has one, but it's still an ordinary item
  without a record of its own.
- FR-017 of `089-dude-canvas-redesign` has Canvas show the epics from Beads and rules out a new Epic
  schema. Now Canvas shows only the Epics from the ideas, and the mark is new stored data.

## User Scenarios

### US1 - Plan an Epic in chat, without Beads (P1)

**Independent test:** In a project without Beads, tell Dude that two existing items belong to a new
shared goal. The reply names the new Epic and its two features. `Epics` in `Workbench` has one group
with these three items, and an ordinary item that needs another one has no group. Then tell Dude that
one of the features no longer belongs to the Epic. The reply says so, and the group has two items.

### US2 - Work on an Epic in Beads (P2)

**Independent test:** An Epic has two features with open tasks, and the second one needs the first.
After `@dude track`, Beads has an epic with both features below it and offers only tasks of the first
one. When these are closed, it offers the tasks of the second one. The Epic's own check comes last.
Copying again changes nothing.

## Key Entities

- An **Epic** is an item whose idea has the mark. Its **features** are exactly the items that it needs
  itself. What these need in turn doesn't belong to it.
- An **entry** stands for one item in Beads.
- An item is **finished** when it's Closed or Completed. For tasks on the board, the board says which
  are done.

## Functional Requirements

Recording:

- **FR-001:** If the conversation or the ideas make clear that one item needs another one first, Dude records this dependency.
- **FR-002:** If the user wants several features to reach one shared goal, Dude records the item with this goal as an Epic that needs these features.
- **FR-003:** If neither is clear, Dude records nothing. Similar names, numbers, or topics aren't enough.
- **FR-004:** Dude's reply names every Epic and every dependency that it recorded or removed.
- **FR-005:** The user can have both changed for any item at any time by saying so in chat.

Saving:

- **FR-006:** One script makes every change to the mark and the dependencies of an existing idea. Dude never edits them by hand.
- **FR-007:** The script adds one line with the old and the new values to the idea's log and changes nothing else in the idea.
- **FR-008:** The script and the first capture of an idea refuse a dependency on an item that doesn't exist, and one that would make an item wait for itself, directly or through others.
- **FR-009:** Both refuse a new dependency on a Closed item. A dependency on an item that was closed later stays valid and can be removed.
- **FR-010:** The mark is either there or not. Any other value is an error.
- **FR-011:** If something is refused or a check fails, the idea stays as it was, and Dude says why.

Defining:

- **FR-012:** Defining an item and correcting its definition leave the mark and the dependencies as they are.
- **FR-013:** Dude can correct a mistake in a definition by itself, also for an Epic and for an item with dependencies.
- **FR-014:** The definition of an Epic has a check that all its features work together. An ordinary item gets no such check just because it needs others.

Canvas:

- **FR-015:** `Epics` in `Workbench` has one group for each Epic, with the Epic and its features, whether or not the project uses Beads. All other items are under "Not in an epic".
- **FR-016:** The texts in this view say what an Epic is. They contain no feature numbers and no names of execution lanes.

Beads:

- **FR-017:** A script copies the ideas to Beads. It runs with `@dude track`. While the work is in Beads, it also runs after Dude records or changes an Epic or a dependency, even in a first capture, and after a task or an item is closed.
- **FR-018:** These items have an entry, and drafts count, too:
  - every defined item with open tasks
  - every unfinished Epic and all its features
  - every unfinished item that one of these needs
- **FR-019:** An Epic is an epic in Beads, and any other item is a feature. Features are below their Epic, and tasks are below the entry of their item.
- **FR-020:** In Beads, an ordinary item waits for the items that it needs. The Epic's own tasks wait for all its features.
- **FR-021:** Beads offers only tasks as work, never an entry.
- **FR-022:** The script closes an entry when its item is finished and opens it again when the item is no longer finished.
- **FR-023:** The script creates only what's missing and removes links to entries that the ideas don't have. If nothing is different, it changes nothing.
- **FR-024:** The script changes neither the state of a task nor any issue that someone else created in Beads.
- **FR-025:** On a board that Dude filled before this feature, the script takes over the entries and the tasks and creates none of them twice.
- **FR-026:** If the ideas have a mistake, or if Beads has two entries for one item, the script changes nothing and says what's wrong.

## Edge Cases

- An Epic without features has a group with only itself.
- An ordinary item can need an Epic. Then it also waits for the Epic's own check.
- An item can belong to several Epics. Canvas shows it in each group. In Beads, it's below the Epic
  that was captured first, and the tasks of the other Epics wait for it.
- `@dude ship` still refuses an item that needs a Closed one. In Beads, the Closed one counts as
  finished.
- If someone writes a wrong dependency into an idea by hand, `@dude ship` refuses it as before, and so
  does the copy to Beads.
- If Beads reports an error in the middle of a copy, the next run does the rest.

## Measurable Success Criteria

- **SC-001:** With the scope `All`, `Epics` in this project has exactly three groups: 102 with five features, 105 with two, and 108 with two.
- **SC-002:** All 35 dependencies in this project stay as they are.
- **SC-003:** In a trial with the current version of Beads, tasks are offered in the right order, and a second run changes nothing.
- **SC-004:** On two empty boards, the same ideas give the same entries, links, and states.

## Assumptions

- The user's answers leave two points open. The Reviewer decided them in the user's place:
  - `@dude import tasks from .dude/specs/<feature>/ into Beads` copies everything, like `@dude track`.
    After any import, Dude works only on what is in Beads.
  - In Beads, an item that belongs to several Epics is below the one that was captured first.
- Idea 107 uses the same script for its buttons.
