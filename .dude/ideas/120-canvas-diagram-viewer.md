---
title: Diagram Viewer for Canvas's Own Diagrams
slug: canvas-diagram-viewer
status: defined
spec_path: .dude/specs/120-canvas-diagram-viewer/spec.md
work_intent: create
work_domain: code
---

# Idea: Diagram Viewer for Canvas's Own Diagrams

## Idea

Let people open Canvas's own diagrams in the full-window viewer so they can pan and zoom across features on the Workbench map.

At 2026-12-25T23:54:05Z, the user asked:

> I've been opening diagrams for exole workben map, inside a feature Declared prerequisites nad I don't see options for the lightbox, where can I find the feature of hte pele diagrams with  the implemented lightbox?

At 2026-12-26T00:46:58Z, after confirming that saving a diagram worked in the Copilot app ("It worked."), the user wrote:

> Can we render all diagrams, for example the workbench map, using the new viewer? Implementing this would allow panning and zooming across features.

At 2026-12-26T01:24:22Z, the user accepted all three recommendations:

> ship it with your recommendations

At 2026-12-26T01:58:30Z, after seeing round 1 of the mockup, the user asked:

> So the map itself is not rendered in the new view. ?

## Open Questions

For definition; no answer is needed to capture this idea.

1. Which of Canvas's diagrams should open in the viewer?
   Options:
   - The five diagrams with boxes and arrows.
   - All five, plus the lifecycle timeline and progress bars.
   Recommendation: Include the Workbench map, `Declared prerequisites` in a feature, the task flow, the design loop, and the team map in `Specialists`. Leave the lifecycle timeline and progress bars as they are.
   Rationale: Zooming helps you read the boxes, and panning helps you follow the arrows. The timeline is a row of buttons, and the progress bars are small.
   Answer: Include the Workbench map, `Declared prerequisites` in a feature, the task flow, the design loop, and the team map in `Specialists`. Leave the lifecycle timeline and progress bars as they are.
2. How should the viewer show groups of linked features on the Workbench map?
   Options:
   - One picture with all groups.
   - A separate picture for each group.
   Recommendation: Show all groups in one picture.
   Rationale: You can pan and zoom across features without closing the viewer to switch groups.
   Answer: Show all groups in one picture.
3. What should happen when you click a feature, task, or specialist in the viewer?
   Options:
   - Close the viewer and open the item.
   - Just close the viewer.
   Recommendation: Close the viewer and open the item, just as on the page. A click elsewhere on the drawing still closes the viewer.
   Rationale: Once you find the box you want, you can open it without finding it again on the page.
   Answer: Close the viewer and open the item, just as on the page. A click elsewhere on the drawing still closes the viewer.

## Assumptions

You can change either proposal.

- Fill the space below the Workbench filters with the interactive map. Drag to pan, zoom with the wheel or a pinch, or use the small toolbar to zoom, fit, copy, and save. If fitting the whole map makes labels too small, start with the first prerequisites readable. "Fit to screen" shows everything. Each feature stays a button with its current accessible name. Tab brings it into view. Enter or a click opens it. Clicking empty space does nothing. The corner button opens the same drawing full-window. The other four diagrams keep their page layout and gain only the corner button.
- In the viewer, have Pele draw the same boxes, labels, states, and arrows so the existing copy and save controls work without extra code. The layout may differ slightly from the page. A mockup will show the difference before anything is built.

<!-- dude:managed:start -->
## Brainstorm Notes

- The user accepted Q1-Q3 on 2026-12-26: five diagrams, one picture for all Workbench groups, and the same item destinations as on the page.
- Round 2 replaces only the Workbench map's column layout. The other four diagrams sit on scrolling pages and keep their existing controls.
- Pele 1.13.0 drew all five from project data. The Workbench sample had 24 linked features in one group. The plan records the measurements and how the viewer uses the current page.
- Approval of the mockup is still required before implementation.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-26T00:49:57Z - brainstorm: Captured the first draft of Diagram Viewer for Canvas's Own Diagrams with three open questions and two proposed assumptions.
- 2026-12-26T01:31:29Z - brainstorm: Recorded the user's acceptance of all three recommendations as the answers to Q1, Q2, and Q3.
- 2026-12-26T01:31:30Z - define: Created the first definition at .dude/specs/120-canvas-diagram-viewer/spec.md with plan.md and tasks.md. The design is exploring and awaits mockup approval.
- 2026-12-26T01:55:30Z - design: The mockup is ready for the user at .dude/specs/120-canvas-diagram-viewer/design/canvas-diagram-viewer.html (658,362 B, sha256 f29e4084e065d99e4155234e2363c0391d5fa3b53569dec638fae06550269143). It uses the real viewer and this project's data. Tried in WebKit and Chromium, light and dark, at 1200 and 420 px; Review can send its first screen. Three points that the build must handle are in spec.md under "Build requirements that override the mockup". T001@c81a7d49 waits for the user's approval.
- 2026-12-26T01:59:18Z - design: The user looked at round 1 of the mockup and asked: "So the map itself is not rendered in the new view. ?" They expect the Workbench map on the page to be the new drawing, with panning and zooming there. Round 2 shows that; round 1 is kept as a variant.
- 2026-12-26T02:08:06Z - brainstorm: Recorded the user's round 1 feedback and corrected the first assumption to put pan and zoom directly on the Workbench map. The three answers still apply.
- 2026-12-26T02:08:06Z - define: Revised spec.md and plan.md for round 2: the Workbench map on the page is the new drawing, and the other four diagrams keep the corner button.
- 2026-12-26T02:08:06Z - execution-reconciliation: T001@c81a7d49 keeps its key and stays blocked until the user approves the mockup; its text and writer paths now cover the map on the page.
- 2026-12-26T02:10:54Z - design: Round 2 of the mockup is ready for the user at .dude/specs/120-canvas-diagram-viewer/design/canvas-diagram-viewer.html (662,487 B, sha256 cc43c6e4f485b5df7bb3e71bdbc0adf0009384013ce2a993d48b97791e764ad8). The Workbench map on the page is the new drawing, with drag, wheel and pinch zoom, a toolbar, and keyboard access to all 24 features. Round 1 is kept in design/variants/round-1/. T001@c81a7d49 waits for the user's approval.
- 2026-12-26T17:36:42Z - design: The user approved round 2 of the mockup in chat: "mokup approved" (sha256 cc43c6e4f485b5df7bb3e71bdbc0adf0009384013ce2a993d48b97791e764ad8). design_status is approved; T001@c81a7d49 no longer waits for a design decision.
- 2026-12-26T17:36:42Z - flag: While reviewing that mockup in Canvas, the user dragged the map and could not pause: "This screen cannot be locked Review does not record a drag, and without it this screen is different, so nothing was locked. You are still in Play." Classified as spec-gap in Review (feature 100), which records no drags. It does not block T001@c81a7d49.
- 2026-12-26T17:37:58Z - lightweight-execution: T001@c81a7d49 unblocked by that approval and set to open; its blocked-by line is removed, and src/extensions/dude/frontend/app.jsx joins its writer paths in case the map's position is kept there.
- 2026-12-26T17:38:04Z - work: Claimed T001@c81a7d49 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-26T19:54:30Z - work: Closed T001@c81a7d49 (task-settled, 1 attempt). The Workbench `Map` view is now an interactive drawing on the page: drag, wheel and pinch zoom, a toolbar with fit, copy, and save, and features as buttons. `Declared prerequisites`, the task `Flow`, the design loop, and the `Specialists` team map have a corner button for the full-window viewer. Tester: 10 of 10 rows passed; 234 of 234 browser cases, again with permanent scroll bars; the first Tester lost its connection, and a second one completed the rows and returned the record. Code Reviewer: accepted, no findings. Not tried: the Copilot app itself, the real clipboard and save dialog from the map, a trackpad, a touch screen, and a screen reader. All tasks of this feature are done.
- 2026-12-26T19:54:30Z - design: The built views match the approved mockup (sha256 cc43c6e4f485b5df7bb3e71bdbc0adf0009384013ce2a993d48b97791e764ad8) in light and dark at 1200 and 420 px, in WebKit and Chromium; at most 0.006 % of the pixels differ clearly. The five build requirements in spec.md are met.
- 2026-12-26T19:54:30Z - retrospective: Recorded one advisory Ship retrospective in .dude/specs/120-canvas-diagram-viewer/retrospective.md.
- 2026-12-26T19:59:59Z - lightweight-execution: Rendered the board in tasks.md; T001@c81a7d49 is listed under Done.
- 2026-12-26T20:18:46Z - flag: Resolved the spec-gap that the user reported while reviewing the mockup: Review now locks and sends a screen after a drag. The fix is logged in .dude/ideas/100-canvas-interactive-review.md. Feature 120 and this fix are not committed yet.
