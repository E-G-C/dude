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
- 2026-12-31T19:18:27Z - ship: Express run, started by the user in the Ship dialog in Canvas. Changes to the look, the screens, and the architecture are allowed. Commit, push, and merge stay with the user.
- 2026-12-31T19:18:27Z - ship: Decision by Dude in this express run: the definition and the mockup that the user approved stay as they are, so the run starts with the tasks.
- 2026-12-31T19:18:27Z - ship: Decision by Dude in this express run: the page and the script don't share their check for loops, although the plan says so. The script checks finished links with `assertDependencies`, and the page works out what can still be chosen. The limits, the counting of characters, the slugs, and the shape of the requests are shared.
- 2026-12-31T19:18:28Z - work: Claimed T001@e74b19ac for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-31T20:50:21Z - work: Closed T001@e74b19ac. The script saves a whole plan, or all links of one item, in one step, and Canvas can hand both requests to Dude. Its test passed 16 checks, nine of them trials on a copy of this project. The first review found two gaps: a `depends-on:` line that can't be read was replaced without a word, and a comment without an end made a saved Epic unreadable. Both are fixed and tested, and the second review approved the task.
- 2026-12-31T20:50:21Z - ship: Decision by Dude in this express run: a pasted line that starts with `#` or `##` in the goal or the test scenarios gets four spaces in front of it in the idea file, because it would otherwise start a section of the file. All other text stays as typed.
- 2026-12-31T20:50:21Z - ship: Decision by Dude in this express run: the message to Dude has the whole request besides the file, because the temporary folder can be gone before the script runs. The script still reads only the file.
- 2026-12-31T20:50:21Z - ship: Decision by Dude in this express run: the script doesn't check whether a feature was completed or became an Epic between the click and the save. That's rare, and only its list of prerequisites would change.
- 2026-12-31T20:50:44Z - work: Claimed T002@0bc51fd9 for the user-authorized autonomous Work invocation; implementation has not started.
- 2027-01-01T00:11:52Z - work: Closed T002@0bc51fd9. `New work` has the tab `Plan an Epic` with a live diagram, and an item's page has `Edit prerequisites` or, on an Epic, `Edit features`. The guide describes both. The Tester tried them in Chromium and in WebKit, the engine of the app, through the page, the request file, and the script on a copy of this project, and the existing browser tests still pass. Design check: matches the approved spec. Compared with the approved mockup, only the time and 107's own stage differ. The reviews and tests found more than a dozen gaps on the way, for example that a loop emptied the whole page, that `Tab` lost the focus, and that nobody saw `Sent to Dude` after `Create Epic`. All of them are fixed and tested again.
- 2027-01-01T00:11:52Z - ship: Decision by Dude in this express run: the pages also show what the mockup left out, because it ended before the send. A plan that was sent is read-only until Dude answers, and opens again with the reason if Dude couldn't save it. After `Save`, the notice stands below `Edit prerequisites`. Nothing is sent while Canvas can't read an item's links, and a closed item or a loop stops `Create Epic` and `Save` with a reason.
- 2027-01-01T00:11:52Z - ship: Decision by a separate Reviewer run in the user's place: three gaps from the final review had to be fixed before the end. The Epic's page shows the whole goal and all test scenarios instead of the first 1,200 characters. A pasted text stays exactly as typed and stands in a code block only if it would break the file, which replaces the four spaces that Dude had decided on earlier in this run. And a link to an item that doesn't exist stops a save instead of getting lost.
- 2027-01-01T00:11:52Z - work: The feature is complete. A new Reviewer run that made none of the other decisions approved the whole change and found nothing beyond the limits. The Rubber Duck retrospective is in the package. Not tested: Canvas inside the Copilot app, and both messages in a real chat with Dude. Nothing is committed, because that stays with the user.
