# Implementation Plan: Pele Mermaid Diagram Engine

## Technical Context

- **Language/Version**: JavaScript (ES2022 modules and JSX), CSS, Node.js 24+.
- **Primary Dependencies**: React 19.2.8, marked 18.1.0, esbuild 0.28.2, Tailwind 4.3.5, Pele 1.13.0.
- **Storage**: Keep the viewer theme in memory for this page only. Never write back to Markdown.
- **Testing**: `node:test`, Canvas browser fixtures, macOS WebKit, and the installed-host check.
- **Target Platform**: The built Canvas app in WebKit and Chromium.
- **Project Type**: Desktop extension with one startup bundle and two on-demand local modules.
- **Performance Goals**: Load Pele on first render and the viewer on first open, each once per page.
- **Constraints**: No external assets, extension APIs, or author-controlled render options.

## Guardrail Check

- For T001, use the approved round 3 preview identified in `spec.md`.
  T002 changes Review's checks, not the design. Neither task depends on the other.
- Preserve `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html` as adapted
  by `.dude/specs/089-dude-canvas-redesign/spec.md` (FR-006, FR-007, FR-018, VSC-002, VSC-003).
  Q2 leaves `diagrams.jsx` unchanged (T006 and T008 in `.dude/ideas/089-dude-canvas-redesign.md`).

## Evidence for the choice

The full module loaded in 10 to 16 ms and drew 15 of 16 blocks in both engines
(`.dude/ideas/101-canvas-pele-diagrams.md`, "Measured on 2026-12-24"). Keep it separate:
`app.js` and `app.css` start at 412,739 B. Reserving 1,024 B under the 415,744 B limit
leaves 414,720 B maximum, or 1,981 B for the reader and opener. Measure on the first build.

## Phase 1: Review drawings with text (T002@7be925d1)

Coder: US4, FR-015 through FR-017, SC-006.

The Coder found 13 drawing-related refusals among 128 mockups. Only 101 round 1 and
100 round 2 failed for text alone. The ten 089 files have no SVG text: all need fill
patterns and nine also need arrowhead markers. 027 needs text, links, and an arrowhead marker.
With the fix, `scripts/dude-canvas-ui/send-from-webkit.mjs` delivered both text-only cases
at all three SC-006 sizes. At `1200x800`, 91 of 128 arrived, including all 89 previous successes.

1. In `src/extensions/dude/ui/review/inspector.mjs`, accept `text` and `tspan`. When comparing
   WebKit with Chromium, omit shape numbers only in drawings with text. Keep the parts, IDs,
   classes, and all text. Use `bridge.mjs` and `engine.mjs` to keep the numbers at Pause
   within one browser. Preserve symbol and mark checks; refuse Pause after unrecorded wheel or pinch zoom.
2. Keep all other refusals from `.dude/specs/100-canvas-interactive-review/spec.md` FR-027.
   Update `other-svg` and `docs/commands.md`. In `lib/review/data.mjs`, report that changes
   to size or position alone in drawings with text can go unnoticed unless a marked part
   moves more than 10 px.
3. Project the four modules with the coordinator's scoped script. Refresh the `engine.mjs`
   checksum in `t012-installed-host.mjs`. Test changed labels, measured text, and retained
   refusals. Exercise Pause in the editor: the WebKit delivery check alone does not run it.

## Phase 2: Read and expand diagrams (T001@4fc71b2e)

To try the viewer, hover over this diagram or press Tab until the top-right button appears, then select it.

```mermaid
flowchart LR
    A["Mermaid block"] --> B["Load Pele once per page"]
    B --> C{"Can Pele draw it?"}
    C -->|"Yes"| D["Diagram with source below"]
    C -->|"No"| E["One line above the text says why"]
    D -->|"Select the corner button"| F["Full-window viewer"]
    F --> G["Zoom, move, copy, or save"]
```

### Coder first: local delivery and help (FR-003, FR-014)

1. Pin `pele` to `1.13.0` in `scripts/dude-canvas-ui/package.json` and its lockfile.
   Emit `src/extensions/dude/ui/assets/pele.js`: full MIT notice as a comment, then unchanged `dist/pele.js`.
2. In `build.mjs`, bundle `viewer.mjs` with `viewer.css` embedded as text into one module,
   `src/extensions/dude/ui/assets/viewer.js`. Retain Expand's MIT notice. No CSS sidecar.
3. Register `/assets/pele.js` and `/assets/viewer.js` in the fixed route and type lists in
   `src/extensions/dude/lib/canvas-server.mjs` (`text/javascript; charset=utf-8`).
4. Cover Mermaid fences, source, errors, the viewer, and export in `docs/commands.md`.

### Then the shadcn specialist: reader and viewer (FR-001 through FR-013, FR-018 through FR-021)

1. In `src/extensions/dude/frontend/markdown.jsx`, handle only `code` tokens with
   `lang === 'mermaid'` in a small component. Reuse the code block for `token.text`.
2. Dynamically import `/assets/pele.js` on the first block, as in `loadReviewEngine()`.
   Use `mount()` with `zoom: false` inline. Both drawings keep accessible metadata,
   `fontSize` in computed pixels and `{ links: false, images: false }`, even in issues.
3. Keep source visible while loading. Redraw on `useAppearanceSettings()` changes in
   `useEffect`, after the parent's layout effect sets the size. Ignore late imports and
   call `destroy()` on cleanup. In `styles.css`, map `--pele-*` to Canvas colors and fonts.
4. On success put the code in closed `details` labeled "Mermaid source". On a throw or
   `onError`, show it directly with one plain-text line from `code`, block-relative `line`,
   and `snippet`: "Can't draw this diagram: syntax error on line 4, near …".
   Use `PeleError.message` only without a line. For load failures, name the unavailable renderer.
5. Show the top-right opener after 0.1 s of hover or immediately on keyboard focus.
   There are no links to cover. On first activation, dynamically import `/assets/viewer.js`.
   In `markdown.jsx`, call `render()` again with `maxWidth: window.innerWidth` so Pele
   turns charts top-down only when the window is narrower than 640 px.
   Pass that SVG and the opening button to the viewer.
6. Port the approved round 3 mockup's `viewer.mjs` into `src/extensions/dude/frontend/viewer.mjs`
   and `viewer.css` with Expand's MIT notice. Use plain JavaScript without React or Pele.
   Zoom at the pointer by wheel step (1.1×) or trackpad distance. Buttons and keys zoom at center (1.2×).
   On open and Fit, center the whole drawing above the toolbar, even below 0.2×.
   Refit on resize unless the reader has zoomed or panned since opening or the last Fit.
   Keep pan bounds and the 3 px drag threshold.
   Include the toolbar in the focus loop. Auto follows Canvas; dark/light affect only the viewer.
7. Resolve SVG colors. PNGs use the viewer background and at least 2× natural size at any zoom,
   capped at 4,096 px on the long edge. Revoke object URLs 1 s after the click to avoid WebKit
   canceling the download. Confirm copies on success and briefly explain copy or save failures.

## Reader verification

Rebuild with `node scripts/dude-canvas-ui/build.mjs`, then use the script the coordinator supplies to update only `.github/extensions/dude/` from the build output; do not run `scripts/build-dev.mjs` in the user's checkout.
Refresh affected size and hash pins from those outputs. Never hand-edit generated files.

- `build.test.mjs`: verify all five outputs, both notices, exact Pele bytes, a self-contained
  viewer, and the combined `gzip -9 -n` startup margin (SC-005).
- `canvas-server.test.mjs`: check both routes, types, and bytes. Extend the exact asset lists in
  `build-dev.test.mjs` and `build-release.test.mjs`. Check installed and served bytes in `t012-installed-host.mjs`.
- Run the same built Canvas fixture in Chromium (`t011-browser.test.mjs`) and macOS WebKit.
  Open the 16 blocks in Spec & Plan: 15 diagrams and the `docs/prd-drafts.md` source with
  line 13. Check plain code, failed loading, and zero then one request per module at its trigger (SC-001, SC-002).
- In New work, show the five hostile diagrams in a GitHub issue body. Check both views
  for no active author content or diagram-initiated requests (SC-003).
- Check US3, all eight controls, focus return, and theme across openings. Resize before and
  after zooming or panning. Check fit above the toolbar even below 0.2×. Compare PNG sizes
  at two zoom levels. Check export colors, PNG backgrounds, and failures (SC-004).
- Compare wide and narrow screens with the approved mockup. Switch themes live. Measure text
  and line contrast on flowchart, state, entity-relationship, and sequence diagrams in Clearline,
  Dude, Strata, and GitHub app light and dark, plus the low-contrast host fallback.
  Include forced-colors usability (VSC-001 through VSC-003).
