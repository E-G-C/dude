---
title: Diagram Viewer for Canvas's Own Diagrams
slug: canvas-diagram-viewer
work_type: design
design_status: approved
approved_direction: "Round 2: the Workbench map on the page is the new drawing; the other four diagrams get the corner button"
preview_path: .dude/specs/120-canvas-diagram-viewer/design/canvas-diagram-viewer.html
---

# Design Proposal: Diagram Viewer for Canvas's Own Diagrams

Pan, zoom, and open features directly in Workbench `Map`.

## Visual Intent

The map fills the space below the filters. A small toolbar offers zoom, fit, copy, and save.
The corner button appears on hover or focus. It opens the same drawing full-window.

## Scope And Surfaces

On scrolling pages, `Declared prerequisites`, task flow, the design loop, and the
`Specialists` team map gain only the corner button. Exclude the lifecycle timeline,
progress bars, board, and editing.

The user approved the [round 2 mockup](design/canvas-diagram-viewer.html) (sha256 cc43c6e4f485b5df7bb3e71bdbc0adf0009384013ce2a993d48b97791e764ad8) on 2026-12-26T17:36:42Z.

## Build requirements that override the mockup

- Reserve white boxes on gray group backgrounds for Canvas drawings. Keep document diagrams unchanged.
- In forced colors, use system colors for outlines and second lines.
- If Pele or the viewer fails to load, say so beside the diagram in one line.
- Keep the Workbench map's position and zoom when the user returns from a feature or Canvas refreshes the data.
- While the map loads for the first time, show a loading message in its frame.

## User Scenarios

### US1 - Explore the map on the page (P1)

**Independent test:** On a large two-group map, drag to pan, zoom by wheel or pinch,
then choose "Fit to screen". Zoom in, Tab to an offscreen feature, and press Enter.

### US2 - Inspect work and people full-window (P2)

**Independent test:** From the viewer, open a prerequisite, a visible task in a filtered
flow, and a specialist. Check the design loop's labeled returns. Clicking a step only closes the viewer.

## Key Entities

A **group** contains related **boxes** under one heading.

## Functional Requirements

- **FR-001:** Show all Workbench groups together, on the page and full-window.
- **FR-002:** Preserve current filters, group headings, arrows, boxes, labels, second lines, and states.
- **FR-003:** On the page, clicking a feature opens it. Clicking empty space does nothing.
- **FR-004:** In the full window, clicking a box closes the viewer, then opens its
  page item if any. Clicking elsewhere on the drawing only closes the viewer.
- **FR-005:** Dragging only pans. It never opens or closes anything.
- **FR-006:** Keep the full-window viewer's zoom, pan, fit, theme, and keyboard controls.
- **FR-007:** Boxes in the full-window viewer never take keyboard focus.
- **FR-008:** Copy or save the whole drawing as PNG or SVG.

## Edge Cases

- Empty maps keep their message. Punctuation in titles stays literal.
- If fitting makes labels too small, start at a readable size with the first prerequisites visible.

## Visual Success Criteria

- **VSC-001:** Match approved light and dark views with the overrides above. Distinguish states
  without color. Contrast: 4.5:1 for normal text, 3:1 for essential lines and focus.

## Measurable Success Criteria

- **SC-001:** Fit shows every group, box, and arrow. Each page feature remains a button with
  its existing screen reader name. Tab brings each focused button into view. Enter opens its feature.
- **SC-002:** All four US2 drawings match FR-002. Filtered-out tasks stay absent.
  Keyboard users can operate the viewer and return to the page.

## Assumptions

Arrows replace the map's `Prerequisites`, `Then`, and `Follows` column headings.
Progress bars and person icons stay on the page only.
