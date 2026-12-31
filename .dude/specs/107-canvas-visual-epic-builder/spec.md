---
title: Visual Epic and Dependency Builder in Canvas
slug: canvas-visual-epic-builder
work_type: design
design_status: approved
approved_direction: "Round 4: one search with checkboxes for every list, rows that name what a feature waits for, the same kind of mark for features and Epics, and a live diagram"
preview_path: .dude/specs/107-canvas-visual-epic-builder/design/epic-builder.html
---

# Design Proposal: Visual Epic and Dependency Builder in Canvas

Plan an Epic in Canvas instead of describing links in chat. Change links later on the item's page.

## Visual Intent

Keep search results separate from chosen features. Edit links in the rows. The read-only diagram
shows which features can start together and what comes next. It redraws after each edit, with
arrows from prerequisite to waiting item and the Epic last.

## Scope And Surfaces

The fourth `New work` tab amends FR-001 and `Proposed Direction` in
[099](../099-canvas-rich-new-work-intake/spec.md). `Describe work` gets no picker.
`Start new work` keeps its three choices. `Workbench` stays read-only. Only chat can turn
an existing item into an Epic or back.

An Epic can be chosen like any other item, as a feature of this Epic or as something that one
of its features waits for. That one Epic as a whole waits for another, and links such as
'is related to', aren't part of this; the user will be asked whether they become an idea of their own.

## Brand Fit

- Use a combobox with a create option, as for GitHub labels, Linear relations, and Notion. `Find work` and the `GitHub issue` filter already pair search with a list.
- Use a checkbox menu like GitHub's assignee picker for `Waits for`. The row names one end of the link.
- Follow the `Ship` dialog to keep the item in view.
- Use the arrows, stages, and text equivalents of Canvas's prerequisite graph and task flow.

## Proposed Direction

For 130+ items, `Features` search replaces the 089 prototype's tiles. Pair one layer with
`Feature` and a stack with `Epic`. Give both marks the same position and style so either
kind is easy to spot.

`Waits for` replaces two selectors per link. Above the checkboxes: "What has to be done first? Select all that apply."
The row shows exactly what will be saved: `nothing`, one number (or `New`) and title, or the
count and names of several.

## Build requirements that override the mockup

- After `Create Epic`, show the same send status as the other `New work` tabs, then `Saved` with a link to the Epic after confirmation and read-back (FR-016). The mockup only says that nothing was sent.
- The mockup shows Clearline in light and dark. The build must support the other themes too (VSC-002).

## User Scenarios

### US1 - Plan an Epic (P1)

**Independent test:** For `Share a work list`, pick 089 `Dude Canvas Redesign`. Add three titles.
Set `Export the list` and `Choose the columns` to wait for 089. In Export's `Waits for`, also pick
Epic 102 `Interactive Canvas Workflows` without adding it to this Epic. Set `Print the export`
to wait for Export and Choose. Fill `Goal` and enter two lines in `Test scenarios`:

```text
Choose three columns and check that the export contains only those columns.
Print the export and compare the printed rows with the file.
```

Create the Epic. Open it from `Workbench` and read the goal and both scenarios on separate lines.

### US2 - Change prerequisites (P1)

**Independent test:** On an ordinary item, replace a Closed prerequisite with a new title. Cancel
and reopen the dialog. The old link remains. Repeat and save. The new draft takes its place.
The old item stays Closed.

## Key Entities

As in [106](../106-lightweight-epic-authoring/spec.md), an Epic is an ordinary item marked as an
Epic. Its features are exactly its own prerequisites, with or without Beads. An ordinary feature
can wait for another Epic without making it a member.

## Functional Requirements

- **FR-001:** Add `Plan an Epic` beside `Describe work`, `GitHub issue`, and `Report a problem`. Switching tabs keeps each draft.
- **FR-002:** Require `Name`. Limit names and new titles to one line and 80 characters. `Goal` and `Test scenarios` are optional, up to 4,000 characters each. Keep both help lines visible after typing: "What the features should achieve together." and "What Dude should test once all features are done, to see that they work together."
- **FR-003:** Search by number or title. List open items before Completed ones, newest first within each group. Numbers show capture chronology only.
- **FR-004:** For a usable title with no exact match, offer `Add “…” as a new feature` last. Picking clears the field and keeps the list open.
- **FR-005:** Limit request size, not row count. Show the kind icon and word in rows, lists, and the dialog. Narrow windows may show just the icon, but screen readers still get the word. Each row shows number or `New`, title, stage, and `Remove` (no deletion). From about six rows on, scroll just the rows. Keep search above and `Test scenarios` and `Create Epic` below. In very low windows, scroll the whole page or dialog.
- **FR-006:** Give each unfinished ordinary feature a searchable `Waits for` menu. Always list the other features in row order and all checked outside work. Show other work, including whole Epics, only while searching. Precheck every existing link, including outside links, and let the user untick it. Removing an existing feature from the Epic keeps it in the other rows' `Waits for` menus as `Other work` without clearing any checks. Completed features and chosen Epics have no menu and keep their links. A chosen Epic's row says `Waits for its own features`.
- **FR-007:** Show the top-to-bottom diagram beside the rows in wide windows and below them in narrow ones. Put the kind icon on the left. The second line shows the kind, stage with its icon, and `Not in this Epic` for outside prerequisites. With `Test scenarios` filled, the last box says `Epic, with test scenarios`. Diagrams on other pages stay unchanged.
- **FR-008:** At `Declared prerequisites`, offer one button unless the item is Closed: `Edit prerequisites` or, on an Epic, `Edit features`. It opens the same picker and current rows in a dialog without `Waits for`. The dialog asks "What has to be done first? Select all that apply." or, on an Epic, "What belongs to this Epic? Select all that apply."
- **FR-009:** Enable `Save` only when this item's links change. Save just those links and any new drafts. `Cancel` discards edits without sending.
- **FR-010:** Never offer new links to missing or Closed work. In both `Waits for` and the edit dialog, show any choice that would close a loop, even through outside items, but disable it and label it `waits for this one`.
- **FR-011:** Offer `Add` only for a title with a Latin letter or digit whose identifier belongs to no item or chosen row. Show an eligible item with that identifier instead, even if spelled differently. If neither an item nor `Add` appears, say why in one line. An unusable `Name` disables `Create Epic` with the reason at the field.
- **FR-012:** Above `Create Epic`, show one sentence: "Dude saves the Epic and its new features under Captured, and no work starts yet." `Create Epic` or `Save` sends one request to Dude. Keep today's blocking reasons, retain unsent input, and never replay uncertain sends.
- **FR-013:** Dude saves new items as drafts and all links in one change or explains why nothing changed. Its reply names each creation and each link added or removed.
- **FR-014:** Each new feature draft names the item it was planned with and asks what the feature should do.
- **FR-015:** Keep user text verbatim. Label supplied texts `Goal` and `Test scenarios` in the Epic's `## Idea`. Preserve line breaks on the Epic's page. Scenarios become requirements only at definition.
- **FR-016:** Show `Saved` only after Dude confirms the Epic and Canvas reads it back. Confirm edits only after rereading the item's links.

## Edge Cases

- A link to a feature closed later stays visible for removal. Saving other changes can leave it in place.
- An Epic can have no features. Removing the last one leaves the Epic itself.

## Visual Success Criteria

- **VSC-001:** Show and try a project with no work, a search with no matches, and 30 rows in both form and dialog (a realistic maximum, not a limit). Try 80-character names and titles and both 4,000-character texts. Keep controls reachable at 360 × 900 and 200% zoom (180 × 450).
- **VSC-002:** Match the approved mockup in each Canvas theme, light and dark. Use existing colors, visible focus, and WCAG AA contrast (4.5:1 for text, 3:1 for essential lines and focus). No state relies on color alone.

## Measurable Success Criteria

- **SC-001:** In US1, one send creates four drafts and nine links. In either lane, `Workbench` under `All` groups the Epic with just its four features. Epic 102 stays in its own group.
- **SC-002:** Both scenarios work with the keyboard alone. No rejected request leaves a partial change.

## Revision Log

- 2026-12-30T23:43:41Z - The user chose Define in Canvas. No mockup has been shown or approved.
- 2026-12-31T00:47:30Z - First mockup, tried at the limits of VSC-001 except the other themes. Not shown yet.
- 2026-12-31T01:24:52Z - The user asked for two things to be clearer in the first mockup: that a feature can wait for several, and what the combined check is for. Round 2 shows checkboxes, names, and visible help, and calls the field Final check. Round 1 is in design/variants/round-1/.
- 2026-12-31T01:41:26Z - Round 2 is ready. Its main path works by mouse and keyboard in both engines, at the limits of VSC-001.
- 2026-12-31T01:51:46Z - The user asked about large numbers of dependencies and about links between Epics. Round 3 has no limit, a list that scrolls by itself, and features that can also wait for other work, including Epics. Round 2 is in design/variants/round-2/.
- 2026-12-31T02:26:26Z - Round 3 is ready. It was tried with 30 features, by mouse and keyboard, in both engines.
- 2026-12-31T03:07:50Z - The user asked to name the field after what it's for, test scenarios, and to mark features like Epics. Round 4 does both. Round 3 is in design/variants/round-3/.
- 2026-12-31T14:22:24Z - The user approved round 4 in Canvas (sha256 7e322c3dc98ab6eeeb41f0479a7e812a1e177e674849ab7f3ffadd19455fbaf7). With it, the saved Epic uses the label `Test scenarios` instead of `Combined check` from answer 4.
