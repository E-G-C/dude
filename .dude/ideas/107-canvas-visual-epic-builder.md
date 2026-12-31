---
title: Visual Epic and Dependency Builder in Canvas
slug: canvas-visual-epic-builder
status: defined
spec_path: .dude/specs/107-canvas-visual-epic-builder/spec.md
depends-on: dude-canvas-redesign, lightweight-epic-authoring
work_intent: create
work_domain: code
---

# Idea: Visual Epic and Dependency Builder in Canvas

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md`. It adds visual UI in Canvas (`New work -> Epic` and Workbench Epic grouping) so users can declare an Epic across either Lightweight Execution or Beads, pick existing or draft features, wire `depends-on:` prerequisites visually with a live dependency diagram, and record an optional combined check.

At 2026-12-09T16:54:13Z, 2026-12-09T21:50:56Z, and 2026-12-10T14:45:22Z in `089-dude-canvas-redesign`, the user wrote:

> 'd like to adopt the concepts or capabilities options, to "group" or abstract the work in a logical way as Dude supports it currently there is not support in the tha canvas .

> I see Epics associated only wiht beads, that should not be the case. It should an option in either beads or lightweight excecution ( no beads) s

> Epics for example, how to declare one? how to declare dependencies between features in a UI in the new work screen?

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should `New work -> Epic` allow creating new draft prerequisite ideas inline while assembling an Epic, or restrict selection to existing ledgers already in `.dude/ideas/`?
   Recommendation: Allow both. The user can select existing features and add new ones by title. Dude creates the new ones as drafts, together with the Epic.
   Rationale: When Epics 102, 105, and 108 were planned, none of their features existed yet. If you could only select existing ones, you would have to create every feature first.
   Answer: Allow both. The user can select existing features and add new ones by title. Dude creates the new ones as drafts, together with the Epic.
2. Should users also be able to add or remove `depends-on:` links from an existing item's Workbench or Detail view, or keep dependency writes inside `New work` and explicit brainstorm refreshes?
   Recommendation: Yes, with one button on an item's page. It opens the same list of features as in New work, and the user adds or removes links there. Workbench only shows them.
   Rationale: In idea 113, you wrote that actions should ideally use a UI for selection, but with Keep brainstorming you would have to type the change. New work gets the list anyway, so an item's page can reuse it. Links are rarely added later (3 of 35 so far), so one button is enough.
   Answer: Yes, with one button on an item's page. It opens the same list of features as in New work, and the user adds or removes links there. Workbench only shows them.
3. How should the live dependency diagram surface validation errors (dependency cycles, resolved/terminal prerequisites, or missing slugs) before submitting an Epic declaration?
   Recommendation: No error messages are needed, because Canvas only offers links that work. It leaves out features marked Closed and links that would make features wait for each other.
   Rationale: None of the 35 links in this project has any of these errors, so a display for them isn't worth building. Before a Ship, Dude checks the item's links anyway and says what's wrong.
   Answer: No error messages are needed, because Canvas only offers links that work. It leaves out features marked Closed and links that would make features wait for each other.
4. How should the builder pass the optional combined-check description into `lightweight-epic-authoring` so it lands cleanly in the target draft's `## Idea` section without inventing spec commitments prematurely?
   Recommendation: Word for word. Dude adds the text to the Epic's Idea section, labeled "Combined check". It becomes a requirement only when the Epic is defined.
   Rationale: The Idea section is yours, so Dude doesn't rewrite your words. When an Epic is defined, Dude turns its goal into a check that all its features work together. Your text helps with that, but the field can stay empty.
   Answer: Word for word. Dude adds the text to the Epic's Idea section, labeled "Combined check". It becomes a requirement only when the Epic is defined.
5. Should "Describe work" in New work also get the list of features, so that the user can select the ones an ordinary new item needs?
   Options:
   - No. Dude records them from the context, and the user can change them on the item's page.
   - Yes, as an optional section that is folded at first.
   Recommendation: No. Dude records them from the context, and the user can change them on the item's page.
   Rationale: Dude recorded all 26 dependencies of ordinary items from the context, and nothing in the ideas shows that you ever named one. If one is missing, you can add it on the item's page right after the capture. In December, you asked how to declare dependencies in New work. The Epic builder covers that for an Epic and its features, so choose Yes only if you want it for every new item.
   Answer: No. Dude records them from the context, and the user can change them on the item's page.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (Canvas UI half of `Features to split out from 089`, item 3). Depends on `dude-canvas-redesign` for Workbench and `New work`, and on `lightweight-epic-authoring` for lane-agnostic Epic semantics and `depends-on:` write-back validation.

State on 2026-12-29:

- Canvas already shows dependencies, read-only: `Workbench` groups by `Epics` and by `Workstreams (dependencies)` and has a map, and an item's page shows its declared prerequisites with a small diagram. What's missing is a way to declare them. For that, Canvas sends Dude a request, and Dude writes the file.
- `.dude/ideas/106-lightweight-epic-authoring.md` comes first. Its question 1 decides how an Epic differs from an ordinary item with a prerequisite. Today, `Workbench` makes a group under `Epics` for every item that has a prerequisite and that no other item depends on. With the scope `All`, that is 10 groups. Only 102, 105, and 108 were meant as Epics, and 105 has no group of its own because 117 depends on it.
- A folded section `Epic & Dependencies (optional)` was planned for `Describe work`. Feature 099 moved it into this idea (`.dude/specs/099-canvas-rich-new-work-intake/spec.md`, line 68 and FR-001). Answer 5 settles its dependency part: `Describe work` doesn't get the list of features. Answer 2 covers its Epic part, because the user can add a new item on the Epic's page.
- Answers 2 and 3 fit together only if the list also shows the links that an item already has, even to a feature that was closed later. Otherwise, the user couldn't remove such a link, and Ship refuses an item that needs a Closed feature.

### Preserved Prototype And Contract References

- Preserved Round 5 prototype (lane-agnostic Epics Workbench grouping with `Follows` dependency heading and `New work -> Epic` builder from `rev3` through `rev8`): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`), source module `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-work.js` for the grouping (`r5-newwork.js` in the same folder no longer has the builder, but the HTML does), and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev3/r5v3-epics-lightweight-clearline-1440.png`, `rev3/r5v3-epics-beads-clearline-1440.png`, `rev4/r5v4-epics-follows-1440.png`, and `rev4/r5v4-newwork-epic-builder-1440.png`.
- Continuity rules to preserve: lifecycle numbers reflect capture chronology only (never priority, dependency, or execution order), and Epic membership comes strictly from explicit `depends-on:` declarations rather than inferred prose or title matching (`.dude/specs/094-epic-continuity/spec.md`).
- Round 5 `rev8` is an unapproved brainstorm prototype; production UI changes require explicit mockup approval before UI source is written.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-29T14:36:58Z - brainstorm: The user asked through Canvas for recommendations on all open questions. Questions 1 to 4 now each have one, and none of them is answered yet.
- 2026-12-29T16:21:25Z - brainstorm: The user answered questions 1 to 4 in Canvas. Question 5 is new and open. It asks whether `Describe work` also gets the list of features, so that the user can select the ones an ordinary new item needs.
- 2026-12-29T17:04:20Z - brainstorm: The user chose the recommendation for question 5 on the card in Canvas, so `Describe work` doesn't get the list of features. No question is open. The new note says that the list also has to show the links that an item already has, even to a feature that was closed later, because the user couldn't remove them otherwise.
- 2026-12-30T23:43:41Z - define: The user chose Define in Canvas. First definition at .dude/specs/107-canvas-visual-epic-builder/spec.md with plan.md and tasks.md. The script and requests (T001@e74b19ac) can proceed without the mockup. The pages (T002@0bc51fd9) wait for the user's approval of it.
- 2026-12-31T14:22:24Z - design: The user approved the fourth version of the mockup in Canvas (`.dude/specs/107-canvas-visual-epic-builder/design/epic-builder.html`, sha256 7e322c3dc98ab6eeeb41f0479a7e812a1e177e674849ab7f3ffadd19455fbaf7), so the direction is settled and approved. T002@0bc51fd9 no longer waits for it. The approval also decides that the saved Epic uses the label "Test scenarios" instead of "Combined check" from answer 4, which the request said. Earlier rounds are in `design/variants/`.
