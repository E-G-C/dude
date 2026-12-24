---
title: Pele Mermaid Diagram Engine
slug: canvas-pele-diagrams
work_type: design
design_status: approved
approved_direction: "Round 3 shows Mermaid diagrams inline and opens them in Expand's full-window viewer (canvas-pele-diagrams.html, 258,748 B, sha256:ee388339329db4b452f7e811134b35a50f9082d4a12f86a38dbb1d274c5c66b0)."
preview_path: .dude/specs/101-canvas-pele-diagrams/design/canvas-pele-diagrams.html
---

# Design Proposal: Pele Mermaid Diagram Engine

Read a Mermaid diagram in place, expand it to inspect small labels, and return to the
same spot. Reviewers must also be able to pause and mark a mockup that contains those labels.

## Visual Intent

Use the user's [Expand viewer](https://github.com/E-G-C/expand) with Canvas colors.
Give the drawing the whole Canvas window, with a plain background, no frame or title,
and a floating toolbar at the bottom center. Keep "Mermaid source" in the document.

## Scope And Surfaces

Render only fenced `mermaid` blocks where Canvas already displays Markdown, including specs,
plans, pack documents, installed agents and skills, memory, and GitHub issue bodies and comments.

Keep Canvas's own task flows, prerequisite graphs, timelines, and boards unchanged.
Do not add diagram viewing to ideas or other files outside the Markdown reader.
Exclude node selection, opening Dude records, editing, and Expand's image and table features.

## Preview and approval

The user approved this exact [round 3 preview](design/canvas-pele-diagrams.html) for
the reader and viewer. Review's text check is independent.

### Where the build differs from the mockup

- The reader uses the column width. The viewer turns left-to-right charts top-down only
  when the Canvas window itself is narrower than 640 px.
- Diagram text follows "Text size". The first drawing can shift the text below it once as it loads.
- Charts with several series keep Pele's series colors because Canvas has no palette for them.
- At 2026-12-24T04:36:44Z, the user confirmed that copying from the mockup works in the
  Copilot app: "I see the copy to clipboard works". After the build, the user tries the PNG
  and SVG downloads there. The task can close before this check. Any failure becomes follow-up work.

## User Scenarios

### US1 - Read a diagram in context (P1)

**Independent test:** Open a plan with a flowchart between paragraphs and an ordinary
code sample. Only the chart becomes a drawing. Open "Mermaid source" and compare the
text to the plan. Change the theme and check that the chart follows the document colors.

### US2 - Read a document even when a diagram fails (P1)

**Independent test:** Open a malformed block followed by a valid one. The first shows
an explanation above the original code, with no "Expand" button. The second still draws.

### US3 - Inspect and share a diagram in Expand's viewer (P2)

**Independent test:** Open a small diagram and a wide one from a narrow plan column.

1. Hover over the drawing or Tab to its top-right button. Open it without changing the document.
2. The wheel zooms at the pointer. Trackpad zoom follows scroll distance. Drag at any zoom.
3. Toolbar, left to right: "Zoom in", "Zoom out", "Fit to screen" | "Copy as PNG",
   "Download as PNG", "Download as SVG" | theme | "Close viewer". Each button has a tooltip.
4. Buttons and `+`/`-` zoom around the center. `0` fits and arrows pan, even after resizing.
5. Focus stays inside. Escape, "Close viewer", or a click on the drawing or background
   without dragging closes the viewer and returns focus to the opening button.

### US4 - Send a mark on a drawing with text (P1)

**Independent test:** Open a mockup whose script measures text to lay out an inline SVG.

1. Pause, mark the drawing, and send. The requester receives the report and marked image.
2. Repeat with only a label changed in the fresh capture. Review refuses Send and keeps the marks.

## Key Entities

- **Mermaid block:** The author's text inside a fence marked `mermaid`. Line 1 is
  the first line inside the fence.
- **Diagram:** A read-only view of one block. Its source stays with that block,
  even if several diagrams appear on the same page.

## Functional Requirements

- **FR-001:** Canvas draws each supported Mermaid block in its original reading position.
- **FR-002:** Canvas leaves all other Markdown and code samples unchanged.
- **FR-003:** Load the renderer at the first Mermaid block and the viewer only on first opening.
- **FR-004:** Fit each drawing to the column on open and resize. Show "Expand" only on hover or focus.
- **FR-005:** Open at natural size if it fits. On opening or "Fit to screen", show the whole diagram, even below 0.2×.
- **FR-006:** Allow panning at every scale and zoom up to 20×. Buttons take larger steps than the wheel.
- **FR-007:** Each successful diagram has a keyboard-operated "Mermaid source" section, initially closed.
- **FR-008:** Opening that section reveals the original block text without rewriting it.
- **FR-009:** Assistive technology can identify the diagram type and any title or description the author supplied.
- **FR-010:** If drawing fails, Canvas shows the original code block in full in place of the diagram.
- **FR-011:** A single plain-text line above that block explains the failure and gives the line within the block when known.
- **FR-012:** Diagram content cannot run code, activate links, load images, or initiate network requests.
- **FR-013:** Inline diagrams follow Canvas appearance and text size without a page reload.
- **FR-014:** Canvas help explains Mermaid blocks, source access, the viewer, and export.
- **FR-015:** Review accepts text in inline SVG drawings at Pause and Send, including layouts based on measured text.
- **FR-016:** A change to the drawing's text counts as a different screen, even if its size stays the same.
- **FR-017:** Only the text refusal in Feature 100 FR-027 changes. Review still refuses fill
  patterns, arrowhead markers, links, gradients, masks, embedded HTML, and animations in drawings.
  Keep all other refusals and name only unsupported features in the message.
- **FR-018:** Copy the whole diagram as PNG. Confirm success briefly on the copy button.
- **FR-019:** Download the whole diagram as PNG or SVG. All exports keep the viewer's colors.
- **FR-020:** PNGs include the viewer background at no less than twice the natural size, regardless of zoom. Cap the long edge at 4,096 px.
- **FR-021:** Cycle the viewer alone through auto, dark, and light. Auto follows Canvas.
  Remember the choice across openings only until the page closes or reloads.

## Edge Cases

- If diagram support cannot load, keep each affected block readable and explain the load failure.
- A syntax error, unsupported type, invalid relationship, or size limit affects only its own block.
- If copying or saving fails, show a short message instead of confirming success.
- Let tall diagrams scroll with the document. Do not add a second vertical reading pane.
- Treat labels, settings, and error messages in GitHub issues as untrusted text.
- After a wheel or pinch zoom in the mockup's viewer, refuse Pause instead of locking the
  earlier view: "Review does not record a zoom with the wheel or trackpad."
- The report explains that changes to size or position alone in a drawing with text can go
  unnoticed between Pause and Send unless a marked part moves more than 10 px along either axis.

## Visual Success Criteria

- **VSC-001:** Match the approved viewer at wide and narrow widths. The 32 px opening button
  never covers the drawing at rest. If the container is under 120 px wide or tall, use
  Expand's 20 px button face with a hit area of at least 24 px.
- **VSC-002:** Flowcharts, state, entity-relationship, and sequence diagrams meet contrast
  requirements in all nine Canvas looks: at least 4.5:1 for normal text and 3:1 for large text,
  essential lines, controls, and focus indicators.
- **VSC-003:** In the reader and viewer, focus stays visible even in forced colors.
  Controls have names and targets at least 24 by 24 pixels. The page never scrolls sideways.

## Measurable Success Criteria

- **SC-001:** In each supported browser engine, a plan containing the project's 16 example
  blocks shows 15 diagrams. The block with an unquoted `@` shows its source and names line 13.
- **SC-002:** No Mermaid means neither component loads. Several diagrams and repeated openings
  need just one local request for the renderer and one for the viewer per page.
- **SC-003:** Five hostile diagrams in a GitHub issue body create zero active elements from
  the author's content and cause zero requests for author-supplied resources.
- **SC-004:** By keyboard alone, open both diagrams, reach all eight controls, zoom, pan, fit,
  change theme, copy, download, close, and read the source. Check focus return and export colors.
- **SC-005:** Compressed startup assets leave at least 1,024 B free under the unchanged 415,744 B limit.
- **SC-006:** Review refused 13 of 128 mockups because of their drawings. Only 101 round 1
  and 100 round 2 failed for SVG text alone. From the Mac app's browser engine, send one
  marked first screen from each at `1200x800`, `1440x900`, and `989x728`. At `1200x800`,
  deliver at least 91 of 128, including all 89 that arrived before. Also pause, mark, and send
  the current 101 mockup with its viewer open. Count only receipt of both report and marked image.

## Revision Log

- 2026-12-24 - The user saw [round 1](design/variants/round-1/canvas-pele-diagrams-r1.html),
  reported that Pause failed, and requested a lightbox. They did not approve round 1.
- 2026-12-24T03:02:28Z - The user rejected [round 2](design/variants/round-2/canvas-pele-diagrams-r2.html)
  and requested Expand's viewer. Round 3 improves zoom, fit, focus, and exports.
- 2026-12-24T04:38:10Z - The user approved round 3: "in any case I approve it, I'm calling it a day so if somethign isn't working right I'll check in the morning"

## Assumptions

Existing document access and excerpt limits still apply. None of the 16 examples is in
a document Canvas currently displays, so the acceptance plan uses copies of those blocks.
