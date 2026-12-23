---
title: Interactive Play/Pause and Multi-Snapshot Review
slug: canvas-interactive-review
work_type: design
design_status: approved
approved_direction: "Play-first Review with a locked snapshot tray and multi-snapshot history (canvas-interactive-review.html, 223,634 B, sha256:3b138e0e5c5c79176c656943a4e5e60705b3fb85813ef315aff98b44e0db747d) and departures D1-D3, with the user's change in FR-025 and the build differences listed in the spec"
preview_path: .dude/specs/100-canvas-interactive-review/design/canvas-interactive-review.html
---

# Design Proposal: Interactive Play/Pause and Multi-Snapshot Review

Let a reviewer open a drawer, change a choice, or follow a link in a mockup before marking what needs work. They can pause on Screen A, continue to Screen B, and send both sets of comments in one review. The recipient can tell which screen each mark belongs to, even when both images have a marker numbered 1.

## Visual Intent

### Should Feel

- As familiar as a media player's Play and Pause controls. The reviewer can tell whether the next click will open something or mark it.
- Like Snagit's capture tray: the screens already collected stay in sight while the reviewer explores another part of the mockup.
- Focused on the mockup. A short label and count identify each screen; the Comments drawer holds the detail.

### Should Never Feel

- Like drawing on a moving target. Resuming the mockup must never move a mark to another screen.
- Like a recording timeline or a second workspace. Avoid decorative effects, stacked panels, and controls with no working action.
- Unclear about what is saved, what will be sent, or whether the reviewer approved anything.

## Scope And Surfaces

### In Scope

- Canvas Review for one current mockup revision with a verified owner: the floating toolbar, live mockup, locked snapshot strip, Comments and geometry drawer, Overall notes, and save and send controls.
- Marking and sending this project's real mockups from the macOS app, including those that share icon drawings or lay out slightly differently during capture.
- Reopening the same pending review, recreating each annotated screen, and delivering one combined report with its labeled images to the original requester.
- Read-only sealed review history for both earlier single-screen reviews and new reviews.

### Out of Scope

- Editing the source mockup, requiring mockup authors to name screens, recording video, or promising to reproduce arbitrary time-dependent interactions.
- Combining revisions or requests, editing sealed history, restoring permissions from saved work, or treating feedback as design approval.
- Changes to attachment markup, other Canvas destinations, or the existing approval process.

## Brand Fit

Use Canvas's flat surfaces, 1px rules, system typography, focus rings, and Comfortable and Compact spacing. Keep the default Clearline light appearance. Cover Clearline, Dude, and Strata in light and dark, including system selection, plus Follow GitHub app theme in light, dark, and contrast-deficient fallback. Use safe contrast pairs for deficient host colors. Keep the mockup's actual host tone independent of the Canvas theme. Require zero optional-pack runtime dependency.

Meet WCAG 2.2 AA: normal text at least 4.5:1, large text, essential strokes, and focus indicators at least 3:1, and control targets `>= 24x24px`. Provide keyboard access, visible focus, accessible names and status changes, and system-color boundaries under `forced-colors: active`. Check `1440x900`, `768x900`, `360x900`, and `200%` zoom. Let the reviewer pan a pinned mockup within its own area without scrolling the whole page sideways.

## Continuity And Departures

### Preserved Continuity

- **052:** Keep the desktop workspace's selected work, context, and honest freshness cues on entry and return.
- **057:** Keep the current preview request, exact revision, retained draft, verified image alignment, and separate owner acknowledgment. Only an explicit approval applies to the revision viewed.
- **059:** Keep all seven tools, direct manipulation of selected shapes and pins, repeat drawing, keyboard alternatives, and comment focus and caret behavior. FR-026 changes 059 FR-012: keeping the first target after a move can make the report name an element the mark has left.
- **089:** Keep the focused Review workspace, Back and Source, Save markup, Comments, Notes and more, Send annotations, and separate approval. Keep the floating toolbar's drag grip, orientation, corner placement, reset, and keyboard movement, the right-side overlay drawer, and sealed history. The redesign excluded interactive capture; its approval does not cover this change.

### Explicit Departures

1. **D1 - Play first.** Put Play/Pause beside the grip. Open in Play instead of intercepting the first click for markup. Choosing a tool in Play pauses first, then selects that tool (FR-025).
2. **D2 - Locked snapshot tray.** Replace the single changing view with an ordered strip of named screens, each with its own marks. Show which screen is paused. Offer inline rename, explicit Retake and Remove, and matching groups in Comments.
3. **D3 - Multi-snapshot sealed history.** Replace the single image above the report with one labeled card per submitted screen, in report order. Keep the recorded review context above the cards.

## Proposed Direction

Phase 1 produces one standalone offline HTML mockup of D1-D3. The reviewer can try the following states:

1. Open in Play with an empty strip, operate the mockup, pause on Screen A, mark it, resume, and capture Screen B. Return to A through either the strip or its comment. Try resuming and pausing without a change. In the build, also try choosing a tool in Play to pause and select it (FR-025).
2. Collapse and expand the strip and drawer, rename a screen, cancel or confirm Retake, remove an empty or annotated screen, and reach eight screens with new capture disabled. Show scoped comments, geometry, and separate Overall notes.
3. Show loading, unsaved, saving, saved, reopened, and conflicting drafts. Demonstrate unavailable capture, replay failure, changed source, blocked marks, sending, uncertain delivery, and sealed feedback distinct from approval.
4. Inspect earlier single-screen and new multi-screen history, including the recorded report, missing evidence, and partial history.

Every action must have a buildable outcome. Identify demonstrations of saved or delivered results as examples. Preserve earlier variants for comparison. After interactive checks and independent review, present the exact proposed mockup and departures for explicit user approval. No Phase 2 code edits may begin before that approval.

### Approved details

- At its default spot, the toolbar has its own lane so it does not cover the mockup. The vertical toolbar sits on the left and uses two columns when the Review area is shorter than 460 px. The horizontal toolbar moves from today's bottom right to the top.
- On the grip, Enter or Space opens the positions menu instead of resetting the toolbar. Home still returns it to its default spot.
- The collapsed strip shows each screen's number, label, and mark count. The expanded strip in VSC-002 adds recorded step counts. Neither shows thumbnails. Each screen has one menu for Rename and Retake and a close button for Remove (FR-010).
- The Comments drawer covers the right side. Choosing a comment or opening Comments with a mark already selected pans the Review area just enough to show the mark beside the drawer. Nothing moves if too little room remains beside the drawer, including when it fills the width.
- Comments lists each mark under its screen and edits the selected mark in place. The drawer closes from its header, has no Done button, and keeps what was typed.
- Back followed by Open Review keeps the workspace as the reviewer left it. A page reload starts in Play with the last saved draft for the same pending request (FR-016).
- Approval stays on the preview request. Review has no Approve control.

### Where the build must differ from the mockup

The user requested the first change and knew of the next eleven problems when approving the mockup in chat. The coordinator later identified the sample list as a demo. Keyboard comments and moved marks follow FR-026's target rule of 2026-12-23. While testing the Review screens on 2026-12-23, the frontend specialist found that reviewers could get stuck in Play. The build therefore adds a "Start again" button that is not in the approved mockup. The final visual check found the last two issues. Follow these requirements instead of the unchanged mockup; Design Close must not count these differences as mismatches.

| Mockup | Required build behavior | Requirement |
| --- | --- | --- |
| All seven tools are off in Play. | Let the reviewer choose a tool to pause and select it. | FR-025 (user change) |
| Approval is possible before the design appears or while a response is being prepared. | Enable approval only after displaying the exact current revision and only while no response is outstanding. | 057 continuity; FR-002, FR-022, FR-023 |
| A late save or send changes whichever example is open. | Apply the result only to the review and operation that started it. | FR-015; "finishes after navigation" edge case applied to Send as well |
| A one-pixel move bypasses an ambiguous target. Removing a mark or screen can leave "Show the mark" with no destination. A replay failure still blocks Send after the screen loses its last mark. | Check every mark on submitted screens only. Block Send while a current target is ambiguous. Clear the blocker and its action when the mark or screen is gone. | FR-017, FR-019, FR-026 |
| The report claims verified alignment even for comment pins without targets and shapes moved past the screen edge. | Reject any mark with invalid geometry and any comment pin without a target. Report only what was verified. | FR-019, FR-021 |
| After a response, the mockup still accepts input and offers Open Review. History omits uncertain deliveries, counts an incomplete record as sealed, and shows dates and an acknowledgment absent from the seal. | End live interaction and remove Open Review after a response. Keep sealed feedback in read-only history even when delivery is uncertain. Count only complete, verified seals and show only recorded facts. | FR-002, FR-016, FR-023, FR-024, VSC-005 |
| Changing tools clears the selected mark, and Select shows no resize handles. | Keep the selection across tool changes. Show working resize handles on the selected shape with Select and with every drawing tool. | FR-007; 059 FR-001 through FR-003 and FR-008 |
| Comments opens on the second press. Canceled drags persist, a gesture with no net change can be undone, and arrowheads land at the end of the drag. | Open Comments on the second release of two qualifying unmoved presses. Discard canceled drags, keep unchanged gestures out of Undo, and put the arrowhead where the drag starts. | FR-007; 059 FR-003 through FR-010 |
| Edits to one field merge across Pause. Scrolling away and back counts as a change. Names accept Unicode line and paragraph separators. "Too large" flags an image within the limit. | End the edit group at Pause, compare final scroll positions, reject both separators, and report only limits actually exceeded. | FR-005, FR-009, FR-013, FR-020 |
| Going Back during Send loses keyboard focus when Send finishes. | Never move focus on a late result. | "finishes after navigation" edge case |
| In narrow windows, Back then Open Review loses the pan position. | Restore the Review area's pan position. | Approved details |
| The recorded report is a keyboard stop without a role, so a screen reader may miss it. | Give the report a role and an accessible name. | Brand Fit (accessibility) |
| A list beside the open record switches among three sample reviews. | Keep the list in the work item's Design view and open one record at a time. | 089 continuity; D3 |
| A keyboard comment lands beside the chosen element. | Place a fully visible pin at a point that hits the chosen target. | FR-026 |
| A moved mark keeps its first target. | Determine the target at the new point. | FR-026 |
| The step-limit message suggests starting again but offers no button. | Offer "Start again" in the notice as soon as a form submission or step 101 disables Pause, or when Pause, a tool choice, or Retake fails to reproduce the screen. The button restarts Play on the original mockup and keeps the entire draft. | FR-013; "mockup reloads" edge case |
| The mockup draws its own tooltips, dialogs, and notices and puts the mock area on a card with margins and a caption. Clicking to comment shows only a pin, and every mark is a Tab stop. | Use Canvas's existing tooltips, dialogs, and notices, and let the mock area fill the available panel space. Open Comments for each new comment and let keyboard users select and edit every mark there. | Continuity with 052, 059, and 089; VSC-004 |
| Comments names targets like "Role field". History shows each screen's viewport and its own facts above the cards. The conflict notice lists unsaved changes, and each theme uses a different red for marks. | Show the element's own text in Comments. Keep Canvas's existing history details above the cards and put each viewport in the report. List unsaved changes in "Load the newer draft?" so screen readers do not repeat them with every keystroke. Use one red for marks with at least 3:1 contrast on light and dark pages. | 089 continuity; VSC-003, VSC-004 |
| With a drawing tool active, a corner handle covers the selected mark's number, and the selected outline is not today's dashed one. | Keep today's selected-mark style, with the number outside the corner. | 059 continuity; FR-007 |
| At 200% zoom, opening Comments can leave the bottom of the focused comment box below the visible area. | Bring the whole focused field into view when it fits. | VSC-004 |

## User Scenarios & Testing

### US1 - Reach a screen and mark it without changing it (P1)

**Independent test:** Open a fresh preview with a working drawer, a field, a tab, and a scrollable list. Use both the pointer and keyboard.

1. Given the mockup opens in Play, when the reviewer opens the drawer, types, changes tabs, and scrolls the list, then the mockup responds and no mark appears.
2. Given that view, when the reviewer pauses, then Screen A locks in place. Drawing and editing a comment do not activate the mockup. Shrinking the panel lets the reviewer pan without moving the list inside it.
3. Given Screen A, when the reviewer resumes and immediately pauses, then the same screen and marks return. After a new interaction or a change of scroll position, Pause adds Screen B without changing A.
4. Given different marks on A and B, when the reviewer selects A or its comment, then Review recreates A in Pause, with the correct mark, field, and selection.
5. Given a fresh view in Play, when the reviewer chooses Comment on the toolbar, then Screen A locks with Comment selected and the next press on a target places a pin. If Pause is unavailable, Comment is unavailable for the same reason. Review explains why and stays in Play without changing tools.

### US2 - Organize and resume a draft (P1)

**Independent test:** Start with a pending review containing an empty screen, two marked screens, and Overall notes. Use each management action and reopen after a confirmed save.

1. Given a custom label, when the reviewer clears it, then the screen gets an available default name. An invalid name leaves the last valid label intact.
2. Given a marked screen, when the reviewer cancels Retake in Play, then nothing changes. Confirming instead replaces only that screen, in place, retaining its name and clearing its old marks.
3. Given Remove in the strip or drawer, when the reviewer removes an empty screen, then one activation suffices. A marked screen requires one confirmation with its label and mark count. Focus moves to a neighbor or back to Play.
4. Given eight screens, when the reviewer wants another, then the disabled capture action explains how to remove or retake a screen. None disappears automatically.
5. Given the same request is still waiting, when the reviewer reloads and reopens it, then Review starts in Play with the saved strip and Overall notes visible. Selecting a screen restores its recorded view and edits. A competing save cannot overwrite newer work.

### US3 - Send one review the recipient can match to the mockup (P1)

**Independent test:** For the combined check with 089, enter Review from a current Canvas preview, check Source, reposition the floating toolbar by pointer and keyboard, change its orientation, and mark two different screens. Edit both through Comments, save, go Back, return, send once, and open the resulting history.

1. Given marker 1 on each screen, when the reviewer sends, then the requester receives one report and two actual labeled images in strip order. The first marker on each image matches only its own screen's first comment. Overall notes appear once.
2. Given a changed target, an unstable second screen, or a failed image, when Review tries to prepare the submission, then it names the problem, retains the draft, and delivers nothing from either screen.
3. Given a successful delivery, when the reviewer reads the receipt and reopens history, then the same images and report appear. The receipt shows the owner's current response. Neither sending nor reading feedback approves the design.

### US4 - Inspect feedback on an older revision (P2)

**Independent test:** Open a work item with earlier single-screen feedback, a later multi-screen review, and an incomplete record after the mockup has changed.

1. Given an earlier review, when the reader opens it, then one card shows the original image and the unchanged report follows. Information never recorded is identified as unavailable.
2. Given a multi-screen review, when the reader compares two similarly named screens, then each card identifies the correct screen, image, dimensions, action summary, and verification fingerprint.
3. Given an incomplete record, when the reader opens history, then Canvas reports incomplete coverage without presenting that record as verified. No historical view permits editing, resending, or approval.

## Edge Cases

| Condition | Required behavior |
| --- | --- |
| The reviewer scrolls only a nested list or pans only the outer Review area. | A changed list position makes a new screen on Pause. Outer panning alone does not. |
| The mockup reloads, leaves the page, or stops responding during Play. | Tell the reviewer and restart Play on the original mockup. Keep the entire draft, including unsaved edits and notes. Clear only the current recording and the link to the screen just left. A jump within the same page keeps both. |
| The strip is full and the reviewer just left an unchanged screen. | Keep new capture disabled. Allow a return to that screen without allocating a ninth place. |
| Labels repeat, contain line breaks or control characters, or exceed the naming limit. | Distinguish repeated names by position and screen number. Reject invalid input without truncating or splitting a heading. |
| A screen has no marks, or a numbered pin has no comment text. | Show which screens Send includes. An empty screen stays in the draft; a valid pin counts even without prose. Notes alone cannot be sent as annotations. |
| Actions exceed the replay limit, a timer changes the screen, or a target is missing or ambiguous. | Refuse the affected capture or replay. Never substitute an initial screen, shorten the action sequence, or move a mark to a similar target. |
| The app and the capture browser lay out the same mockup slightly differently. | Accept only the differences allowed by FR-026. Keep the mark where the reviewer put it and report any change in position or bounds under FR-021. |
| The source, assets, display scale, theme, recorded viewport dimensions, or permission change. | Keep the original work. Hide misleading marks and block unsafe changes and sending. Saved evidence cannot revive an expired request. |
| A save, replay, or history read finishes after navigation. | Update only the still-current review and screen. Never replace another draft, move its focus, or send from it. |
| A size limit, timeout, unavailable capture, incomplete seal, or damaged image prevents verification. | Explain the specific failure. Keep the last valid work and send no partial or report-only result. |
| Delivery cannot be confirmed. | Retain the evidence, show the uncertainty, and never resend automatically. |

## Functional Requirements

### Entry and interaction

- **FR-001:** Require independent review and explicit user approval of the exact Phase 1 proposal and D1-D3 before any Phase 2 implementation.
- **FR-002:** Allow live review only for a current preview with one verified owner, the exact mockup revision, and its declared assets.
- **FR-003:** Open in Play and route interaction to the mockup without drawing, intercepting typing with annotation shortcuts, or altering locked screens.
- **FR-004:** Pause must lock the reached screen, including its viewing dimensions and all scroll positions. Within the last 4 CSS px of a scroll area, move back toward the start and lock the position 4 px before the end, or at the start if the area scrolls less than that. Only the outer Review area may pan while paused.
- **FR-005:** Resume Play from the paused screen. On the next Pause, return to the screen just left if neither actions nor scroll changed; otherwise append a new screen.
- **FR-006:** Selecting a locked screen or one of its comments must recreate and verify that screen before enabling edits in Pause.
- **FR-007:** In Pause, retain Select, Comment, Box, Circle, Arrow, Line, and Highlight, including keyboard and direct editing, undo, and redo scoped to the selected screen.
- **FR-008:** Group Comments and geometry by screen, number marks from 1 on each, and keep one separate Overall notes field for the review.
- **FR-025:** In Play, enable all seven tools in FR-007 exactly when Pause is available. Activating one by pointer, touch, Enter, or Space pauses first. Ignore further tool presses until Pause finishes; they cannot change the first choice or start a second Pause. Only after Pause succeeds does Review select that tool for the reviewer's next press on the screen.
  - Use Pause's decision at that moment: lock a new screen or, if neither actions nor scroll positions changed, return to the screen just left (FR-004, FR-005). The same eight-screen and 100-step limits apply (FR-012, FR-013). An unchanged return still works with all eight places full.
  - If Pause is unavailable or fails, stay in Play, keep the previous tool, and give the same reason as Pause.
  - In Play, show no tool as selected. Each available tool's name or tooltip says it pauses first. Keep Undo and Redo disabled. Leave annotation letter shortcuts inactive (FR-003) and do not advertise them.
  - Never record a toolbar activation as a step in the mockup's action trace. Reviewers can still pause first and then annotate as before.

### Draft and tray

- **FR-009:** Assign the next unused default from Screen A through Screen H. Let reviewers rename a screen in place on one line. Trim outer whitespace, reject control characters and overlong names, and restore an available default on blank input.
- **FR-010:** Offer Remove on each screen in both the strip and drawer. Remove an unmarked screen immediately; require one confirmation naming the screen and count for marked screens. Focus the adjacent screen or Play when none remain.
- **FR-011:** Only explicit Retake in Play may replace a locked view. Confirm the replacement before clearing its annotations, preserve its place and label, and never transfer old marks.
- **FR-012:** Keep at most eight snapshots. At eight, disable "Pause & capture this screen" with a keyboard-accessible tooltip explaining Remove and Retake. Never evict a snapshot.
- **FR-013:** Preserve only the reviewer's clicks, form edits, and discrete key presses from opening the mockup to each Pause, up to 100 steps per screen. Count consecutive edits of the same field together. Never save a truncated sequence as reproducible.
- **FR-014:** Limit the whole review to 300 annotations. Reject an excess mark without losing an earlier mark.
- **FR-015:** Automatically save the complete draft with the pending request and provide Save markup. Confirm only the saved changes and refuse to overwrite a newer draft.
- **FR-016:** Reopen the saved screens and shared notes in Play only under the same live request. Keep no separate copy on the reviewing device. Toolbar placement and undo history last only while the workspace stays open.

### Evidence and delivery

- **FR-017:** Identify the annotated screens included in Send, in strip order. Include every marked screen, require at least one, and keep unmarked screens in the draft.
- **FR-018:** Recreate each submitted screen independently from the original verified mockup by repeating its recorded actions offline. Require the same screen, viewing conditions, and scroll positions. The report must state what this comparison does not cover.
- **FR-019:** Verify each mark's position, visibility, and containment on its screen and each target's unique identity and bounds (FR-026). Block the whole submission on mismatch and retain the feedback. Name the failing screen and offer "Show the screen". If a mark caused the failure, name it too and offer "Show the mark" instead.
- **FR-020:** Seal one complete review within the draft, report, individual image, combined image, and evidence limits. Each image must fit within 4096 pixels per side and 16 megapixels. Never overwrite a seal or treat partial evidence as complete.
- **FR-021:** Start the report with shared review context and a screen index, then any requested revision and Overall notes. Before the first screen, explain once what Review checked, what it did not compare, and what it can miss at a mark. Each screen's section refers briefly to that explanation and lists its own limits, such as faster transitions. Give each screen a permanent number, label, image name and fingerprint, viewing details, action summary, alignment results, and numbered marks with geometry, comments, and verified targets where applicable. Record the captured page size and the captured bounds of each marked element in the seal. If the full page size or a target's bounds differ between review and capture, show both measurements.
- **FR-022:** Deliver the report and exactly one matching labeled image per submitted screen together, once, to the original waiting requester. A failed check must not consume an otherwise current request.
- **FR-023:** Distinguish saving, sealing, delivery, and owner acknowledgment. Never retry uncertain delivery automatically or treat feedback as approval of this or a later revision.
- **FR-024:** Show sealed history read-only, with recorded scope and mockup above ordered image cards and the original report and its fingerprint below. Show earlier reviews as one screen without changing their evidence or original claims.
- **FR-026:** A mark's target is the element the browser finds at its exact point: the pin, arrowhead, or center of any other shape.
  - A move, resize, or coordinate edit uses the target at the new point. Refuse invalid placements, restore the previous mark, and explain why. Undo restores the previous target.
  - Free drawings have no verified target. If the target text exceeds Review's limit, the drawing becomes free: its comment and suggestions stay visible and editable, and the report lists it without a target.
  - For a keyboard comment, the center or a sampled point qualifies if the browser finds the chosen element there and the whole pin is visible. Prefer qualifying points with room on all four sides, then the one nearest the center. If none qualifies, refuse and ask the reviewer to choose another part.
  - Keep live comparisons exact. Between app and capture, require the same selector with exactly one match, tag, ordered scroll containers, and text. Only "at" and a comma joining the same date and clock time are equivalent.
  - Left, top, and height may each differ by at most 10 CSS px; width by the larger of 10 CSS px and 15% of the reviewed width. Full page size alone may differ. Viewport size, device scale, theme, and all scroll positions must match exactly.
  - For an attached mark, the same point in the capture must hit the target or another part of the same SVG drawing. Only a point at most 4 CSS px outside the target's captured box may hit one of its containers instead. Refuse all other results.
  - The comparison misses:
    - Another word in the same text element.
    - A container's own text within 4 CSS px beside the target.
    - An element that ignores the pointer.
    - What a script draws on a canvas.
    - The rest of an attached shape: only one point is checked.
    - Another part of the same drawing.
- **FR-027:** Accept an inline SVG icon that reuses a symbol by ID only when that ID is unique on the same page. The drawing is part of the reached screen: changing it or swapping the icon changes the screen. Refuse external references, missing or duplicate IDs, `xlink:href`, targets other than symbols, and nested references. Keep all other existing refusals and tell the reviewer why the mockup was refused.

## Key Entities

- **Review draft:** One pending request's ordered snapshots, shared notes, and saved editing context.
- **Locked snapshot:** A named screen and the actions and viewing conditions needed to reproduce it. Its label and marks remain editable without changing the screen.
- **Annotation:** A screen-local numbered mark, its geometry, optional feedback, and any observed target.
- **Sealed review:** One immutable report and its ordered, verified annotated images for one recorded revision. A receipt records delivery and acknowledgment separately.

## Visual Success Criteria

- **VSC-001:** In both toolbar orientations, the current mode, next action, selected screen, and unavailable tools are identifiable without color. The toolbar remains movable and reachable.
- **VSC-002:** Collapsed and expanded strip and drawer views match the approved proposal. Counts, labels, selection, and focus agree across both surfaces, including eight screens and long labels.
- **VSC-003:** Across the nine appearance checks in Brand Fit and forced colors, all text, essential boundaries, and focus indicators meet the stated contrast and visibility thresholds.
- **VSC-004:** At every specified viewport and zoom, all controls meet the target minimum, work by keyboard, and show visible focus. No page-wide horizontal overflow, clipped actions, or obscured confirmation text occurs.
- **VSC-005:** Single- and multi-screen history, progress, and failure states match the approved proposal. Every card pairs its label and fingerprint with the right image, and no read-only state suggests a live action.

## Success Criteria

- **SC-001:** The offline proposal passes interactive, accessibility, and visual checks in all specified states, independent review, and explicit approval of that exact revision before implementation starts. The user exception in the 2026-12-22 Revision Log entry covers revision `3b138e0e` only.
- **SC-002:** Starting with no screens, the first Pause creates one, an unchanged return still shows one, and changed interaction or inner scrolling produces two. Returning through either entry restores the same marks and scroll positions with zero cross-screen edits.
- **SC-003:** Reviews can reach 8 screens, 100 actions per screen, and 300 marks in total within the size limits. The next of each is refused without eviction or truncation. All rename, Remove, and Retake checks preserve unaffected work.
- **SC-004:** After a successful save and reload, every saved label, mark, comment, and shared note matches. Conflicting, expired, or superseded operations overwrite zero newer drafts.
- **SC-005:** For one, two, and eight annotated screens, each report entry matches exactly one delivered image and its numbered marks. A failure on any screen produces zero partial deliveries and zero approvals.
- **SC-006:** Earlier reviews remain unchanged after inspection. Missing, altered, or incomplete evidence yields zero false verified results and no restored permission.
- **SC-007:** The combined US3 journey works in the shipped Canvas workspace, including toolbar movement, Comments, return navigation, and sealed history. Fresh comparisons with the approved proposal meet all five visual criteria with no unapproved departures.
- **SC-008:** Record the 42 repository mockups from 2026-12-22 in the macOS app's browser engine and capture in Chromium. At each of `1200x800`, `1440x900`, and `989x728`, the requester must receive the report and image for one mark placed with the pointer on at least 37 mockups. Tally attached marks and free drawings separately. Neither keyboard comments nor sealing alone count. The earlier run sealed 7. Explain each refusal. Send refuses the attachment mockup (114) because the browsers encode its generated picture differently.

## Assumptions

- The user answered all four definition questions and supplied no additional assumptions.
- Review verifies a fresh rendering and mark alignment. It does not promise an exact recording of the host display or guarantee that every interactive mockup can be reproduced.
- The SC-008 run uses a WebKit test program on macOS, not the app itself.

## Revision Log

- 2026-12-21 17:22 UTC - First definition from the four answered questions. Design is exploring; the Phase 1 proposal and departures D1-D3 await review and explicit approval.
- 2026-12-22 17:17 UTC - The user approved the Phase 1 proposal (SHA-256 `3b138e0e5c5c79176c656943a4e5e60705b3fb85813ef315aff98b44e0db747d`) and D1-D3 in chat with one change: choosing a tool in Play pauses first and selects it. The Reviewer has not accepted the mockup. The last verdict was ESCALATE on `e853f24c`, and the blocking issues remain. On `3b138e0e`, 59 of 64 Tester checks passed. The user approved this revision knowing about the eleven problems the build must correct. For `3b138e0e` only, the user's chat approval settles the escalation and replaces Reviewer acceptance, a full pass, and the Canvas request. A changed mockup requires all three again.
- 2026-12-22 17:17 UTC - Added FR-025, Approved details, and the table of required differences from the unchanged mockup for Design Close.
- 2026-12-22 18:17 UTC - Recorded the approval in the frontmatter. The final visual check of `3b138e0e` found no blocking problem in 40 screenshots. It added two small differences for the build and the Comments drawer layout under Approved details.
- 2026-12-22 22:11 UTC - The user chose option 1: fix shared icons and small layout differences in this feature before the Review engine work. Added FR-026, FR-027, and SC-008 and clarified what the report must show. The approved visual design is unchanged.
- 2026-12-23 01:14 UTC - The coordinator told the user in chat that a moved mark now belongs to the element at its new spot, replacing 059's rule; FR-026 was simplified accordingly, and the approved visual design is unchanged.
- 2026-12-23 06:23 UTC - Measurements on the project's mockups prompted corrections to Pause and Play. Pause checks a fresh copy before locking and may stop just short of a scroll area's end. Play restarts if the mockup reloads, leaves the page, or stops responding. The user has not been asked.
- 2026-12-23 13:36 UTC - Added "Start again" to the build differences and clarified how FR-021 separates shared checks from each screen's limits. Updated FR-026's layout limits and keyboard pin placement after measuring 77 marked drafts. The approved mockup is unchanged.
- 2026-12-23 20:06 UTC - Recorded the differences accepted at Design Close for Comments, history details, unsaved changes, and mark contrast.
