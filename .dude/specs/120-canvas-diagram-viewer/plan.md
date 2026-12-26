# Implementation Plan: Diagram Viewer for Canvas's Own Diagrams

## Technical Context

- **Language/Version**: ES2022 JavaScript, JSX, CSS, Node.js 24+.
- **Primary Dependencies**: React 19, Pele 1.13.0, Canvas viewer.
- **Storage**: None added.
- **Testing**: `node:test`, Canvas browser suites.
- **Target Platform**: Canvas in WebKit and Chromium.
- **Project Type**: Desktop extension.
- **Performance Goals**: Load drawing code on demand.
- **Constraints**: Keep filters, navigation, and document diagrams intact.

## Guardrail Check

Wait for explicit round 2 approval. Show the map change within the workspace from
`.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html` as adapted by 089.

## Measurements on 2026-12-26

Pele drew all five diagrams and 11 difficult titles correctly. The 24-feature map
measured 1156 × 1511 px. Five phases spanned 2711 px horizontally, so draw tasks
top to bottom. Startup uses 413,963 of 415,744 compressed bytes. Keep 1,024 B free.

## Phase 1: Open the displayed diagram (T001@c81a7d49)

1. In `workbench.jsx`, replace the column map with one frame below the filters.
   Draw all groups from `workstreams` and declared links. Each feature remains a
   button with its existing accessible name. Tab brings it into view by panning.
   Click and Enter use `onOpen`.
2. Share `viewer.mjs`'s stage, zoom, pan, and toolbar between the page and full window.
   On the page, use frame coordinates for wheel and pinch zoom. Keep zoom, fit, copy,
   and save. Start with readable labels at the first prerequisites if fitting shrinks
   them too far. Fit shows everything. The corner button opens the same drawing.
3. Ignore empty clicks on the page. Keep dismissal and focus trapping full-window only.
   Identify the box before pointer capture. Never activate on drag. Close before calling
   `openViewer`'s optional item callback. Document diagrams omit it.
4. Keep the other four page diagrams in `diagrams.jsx`. Read `Dag` headings, `data-n`,
   labels, second lines, `data-k`, and `data-from`/`data-to` arrows on expansion.
   Share `markdown.jsx`'s opener with links and images off. Keep it visible on tall maps.
5. Use one flowchart generator in `viewer.mjs`. Map short IDs to page items. Encode title
   characters except letters, digits, spaces, periods, and commas as decimal `#code;`.
   Keep uniform spacing, subgraphs, four specialists per row, tier arrows, and dashed
   labeled returns. Pair symbols and words with solid, thick, or dashed outlines.
   Use CSS variables in each box's `style` so themes and exports retain those outlines.
6. Update `docs/commands.md` briefly. Rebuild and sync only Canvas assets and affected pins.

## Verification

In `scripts/dude-canvas-ui/t011-browser.test.mjs`, check US1 in both map views and
US2 on the four other diagrams. Compare light and dark views with the approved mockup.
