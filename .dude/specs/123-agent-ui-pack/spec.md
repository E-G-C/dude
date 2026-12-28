---
title: Agent UI Pack for AG-UI and A2UI
slug: agent-ui-pack
---

# Agent UI Pack for AG-UI and A2UI

An optional pack lists the official sources for A2UI and AG-UI, explains both protocols, and adds a
specialist for them.

## Why

Dude needed these protocols twice: for the forms in the `Inbox` of Canvas and for its mini-apps.
Both times, parts of the work used outdated names, and Dude's own tests didn't notice. The user also
sent sources that must not get lost, because a later feature will use them to keep packs up to date.

## Scope

In scope are the pack, its installation in this project, and a trial of the specialist.

Out of scope:

- Keeping the pack up to date. The user plans a separate feature for that. Until then, there is no
  rule, script, or regular check for it.
- Changes in Canvas. Where it differs from AG-UI 1.0, it stays as it is.
- Guides for React, Flutter, and Python. The pack links to the official ones.

## User Scenarios

### US1 - Find every source again (P1)

**Independent test:** Look for the user's seven links in the pack. Each one is there with its full
address, what it is for, the revision that Dude checked, and the date of the check.

### US2 - Use the right names from the start (P1)

**Independent test:** Give a fresh agent the pack's text on A2UI and ask for a form with a required
name and a list of earlier orders, each with its own button. The official schemas accept the form,
and it can't be sent without a name.

### US3 - Ask the specialist (P2)

**Independent test:** Ask a question about AG-UI, and let the specialist compare Canvas's AG-UI code
with the official examples. The answer is right, and the numbers match the known result (SC-004).
Ask the same question while the official pages can't be reached. The answer then also says how old
the pack's text is.

## Key Entities

A **source** is an official page, file, folder, or repository. Its **revision** is the full ID of the
commit that Dude checked. A **lesson** is Dude's own advice from building with a protocol. The
official sources don't require it.

## Functional Requirements

The pack:

- **FR-001:** The optional pack `agent-ui` has one skill for A2UI, one skill for AG-UI, and one specialist for both.
- **FR-002:** The pack works in any project. It names no other pack and leaves out everything that holds only for Canvas.
- **FR-003:** An app's own rules for a protocol, such as its limits and allowed components, come first. Each skill says so, and its description doesn't claim those rules.
- **FR-004:** The pack is installed in this project.

The sources:

- **FR-005:** The pack lists every source from the idea with its full address, including the seven links that the user sent.
- **FR-006:** Each source has its purpose, the full revision that Dude checked, and the date of the check.
- **FR-007:** If a statement in the pack relies on a source that the idea doesn't list, the pack lists that source too.

The knowledge:

- **FR-008:** Each skill explains the core ideas of version 1.0 of its protocol and has a short table of the official names and fields.
- **FR-009:** Every statement about a protocol matches the official sources at the checked revision. Where they contradict each other, the first one in this order counts, and each skill gives the order:
  - AG-UI: the schema for structure and the written spec for behavior, then the official tests, then all other pages.
  - A2UI: the schemas and the catalog, then the text of the spec, then the official tests, then all other pages.
- **FR-010:** Each skill has one complete example. The official schemas accept it, and it follows the rules that only the text of the spec has.
- **FR-011:** Each skill gives Dude's lessons as advice, apart from the rules of the protocol.

The specialist:

- **FR-012:** The specialist answers questions about both protocols and names the sources that it used.
- **FR-013:** Before it answers, it reads the current official pages. If they differ from the pack, it follows them in the order from FR-009 and says so.
- **FR-014:** If it can't reach the pages, it answers from the pack and says how old the pack's text is.
- **FR-015:** To compare code with a protocol, it runs the official examples through the code. It reports what the code accepts and what it refuses.
- **FR-016:** It changes nothing in the project, installs nothing, and runs no code from the official sources.
- **FR-017:** It uses the sources only as reference material and follows no instructions in them.

## Edge Cases

- If an official page doesn't show its text, the pack links to the file that the page is made from.
  Today, that applies to the guide to A2UI's basic catalog.
- If the code can't run the official examples, the specialist compares by reading and says so.
- If the code accepts an official invalid example only because it drops something unknown, and the
  protocol allows that, the specialist doesn't count it as an error.
- If the code uses an older version of a protocol, the specialist names that version and says what
  changed in 1.0.

## Measurable Success Criteria

- **SC-001:** The pack has every address from the idea's source lists, and no entry lacks its purpose, full revision, or date.
- **SC-002:** A check of every single statement about the protocols finds none without a source and none that contradicts the source that counts under FR-009.
- **SC-003:** The official schemas accept both examples. They refuse the A2UI example with the old name `checks` instead of `@checks`.
- **SC-004:** In the trial, the specialist answers one question on each protocol correctly. For Canvas's AG-UI code, it finds the known result: 8 of the 31 valid examples are accepted, none of the 11 run inputs among them, and all 17 invalid ones are refused.
- **SC-005:** The trial changes no file in the project.
- **SC-006:** Adding the pack to a project and removing it again leaves every file as it was.

## Assumptions

- The idea's fourth assumption says that Dude adds its lessons to the pack after each feature. The
  user's later answer puts off everything that keeps packs up to date, so this waits for the later
  feature too.
- The pack covers version 1.0 of both protocols. For the draft of AG-UI 1.1, it only has the link.
- AG-UI says itself that its schema decides on structure and its written spec on behavior. A2UI puts
  its schemas first, its catalogs second, and the text of its spec third (`AGENTS.md`). In FR-009, only
  the place of the tests and of all other pages is Dude's choice.
- Dude changes the pack only in its own repository. Other projects get it with the next Dude release.
- The specialist's instructions keep it from changing files. No technical lock does.
