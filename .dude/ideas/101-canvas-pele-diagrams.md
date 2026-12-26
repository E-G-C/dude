---
title: Pele Mermaid Diagram Engine
slug: canvas-pele-diagrams
status: defined
spec_path: .dude/specs/101-canvas-pele-diagrams/spec.md
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Pele Mermaid Diagram Engine

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md`. It adopts `obsidianmd/pele` in Canvas to render Mermaid diagrams natively across Workbench and Feature views (including `backlog.mjs flowchart`, Kanban, timelines, and prerequisite graphs) and themes them through `--pele-*` CSS custom properties.

At 2026-12-09T16:54:13Z, explaining how visual diagrams should help users scan work in Canvas, the user wrote:

> Use visual elements whenever helps the user to quickly understand the content. For example, when indicating progress, you could do maybe a timeline with different states of what a computer now. Use diagrams whenever it helps, or visual representations per se, when helps the user to understand a process.

At 2026-12-10T14:45:22Z, the user requested `obsidianmd/pele` specifically:

> - For visual elements, are you using mermaid diagrams? if so, use https://github.com/obsidianmd/pele see how to add it to the app https://pele.run/#install-title and the many types of supported diagrams https://pele.run/compatibility

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

At 2026-12-24T02:32:23Z, after seeing the first mockup, the user wrote:

> - @dude flag an error while trying to pause the mockup to anotate
>
> `This screen cannot be locked This view contains something that a fresh capture cannot verify. An SVG drawing contains something that Review cannot check, such as text, a gradient, or an animation.`
>
> - Can we add a lightbox popup for large diagrams to improve navigation and readability? For example, see my browser extension here: https://github.com/E-G-C/expand

At 2026-12-24T03:02:28Z, after seeing the second mockup, the user wrote:

> rejected, see the expand extentension, there is a  pan, zooom, toolbar functionality in the expand extension, copy all that functionality , it provides a better user experience

At 2026-12-24T03:15:24Z, the user added:

> Yes, if you see opportunities to improve the code for the extension, that's fine too.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should Canvas bundle modular `pele/core` + `pele/diagrams/<type>` chunks (~12-17 kB gzipped per diagram type) with `pele/lazy` for extra Mermaid types, or include the full ~273 kB gzipped bundle for fenced Mermaid blocks inside user specs and plans?
   Recommendation: Pin Pele to `1.13.0` and ship the full `dist/pele.js` as one local file separate from `app.js`. Load it only when Canvas needs to render the first Mermaid block on a page.
   Rationale: Most pages have no diagrams, but `app.js` loads every time Canvas starts. Canvas already uses 413 kB of its 416 kB compressed startup budget. Pele's core and the four types Dude uses total 86 kB compressed. Loading one file on demand, as Canvas does for the Review engine, gives users every type Pele supports without a list of types to maintain. The full file is 273 kB compressed and adds about 730 kB to each installation.
   Answer: Pin Pele to `1.13.0` and ship the full `dist/pele.js` as one local file separate from `app.js`. Load it only when Canvas needs to render the first Mermaid block on a page.
2. Which Canvas views should render live Pele diagrams in the first increment (for example, `backlog.mjs flowchart` task DAGs, prerequisite/Ship graphs, `backlog.mjs kanban`, and Mermaid blocks inside Spec & Plan previews)?
   Recommendation: Use Pele only for fenced `mermaid` blocks wherever Canvas already shows Markdown. Keep Canvas's task flows, prerequisite graphs, timelines, and boards unchanged.
   Rationale: None of this project's 16 Mermaid blocks is in a document Canvas displays. When other projects include Mermaid blocks in specs or GitHub issues, Canvas currently shows those blocks as raw text. Canvas's own diagrams already have text versions and keyboard controls.
   Answer: Use Pele only for fenced `mermaid` blocks wherever Canvas already shows Markdown. Keep Canvas's task flows, prerequisite graphs, timelines, and boards unchanged.
3. How should interactive node selection (opening canonical task detail from a flowchart node), zoom/pan on tall diagrams (`maxWidth` + `mount()`), keyboard access, and text alternatives work together?
   Recommendation: Fit each diagram to the column and show Pele's zoom buttons only if the diagram would otherwise be wider. Skip node selection and let readers use the keyboard to zoom and open the Mermaid source as a text alternative.
   Rationale: A node in a Markdown diagram has no task or work item to open. Tall diagrams can scroll with the page, so they need no separate pan controls. Without a title or description from the author, Pele identifies the diagram only by type, such as `flowchart`.
   Answer: Fit each diagram to the column and show Pele's zoom buttons only if the diagram would otherwise be wider. Skip node selection and let readers use the keyboard to zoom and open the Mermaid source as a text alternative.
4. Should raw Mermaid source disclosures stay available beside rendered diagrams, and how should `PeleError` syntax diagnostics display?
   Recommendation: Keep the original text in a collapsed "Mermaid source" section below each diagram. If Pele can't draw the diagram, show the original code block with one plain-text line above it explaining the problem and giving the line number within the block when available.
   Rationale: Canvas already puts a collapsed "Text version" below its design loop diagram. Pele drew 15 of this project's 16 diagrams. The one it couldn't draw had an unquoted `@` in a label. The message and location from `PeleError` tell readers where to look in the source.
   Answer: Keep the original text in a collapsed "Mermaid source" section below each diagram. If Pele can't draw the diagram, show the original code block with one plain-text line above it explaining the problem and giving the line number within the block when available.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (`Features to split out from 089`, item 5, and `Diagram and launcher inspiration (Pele and LaunchOS)`).

### Preserved Pele Research Facts

Recorded from `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/research-pele-launchos.md` (SHA-256 `133b1a2ea01afdcd23afd9eebdab36c328439d96e6c103951c68bc7422ebf4e2`):

- **Package and license:** npm `pele` **v1.13.0** (`https://github.com/obsidianmd/pele`, `https://pele.run/#install-title`, `https://pele.run/compatibility`), **MIT** license (`Copyright (c) 2026 kepano`). Pin the exact package version and retain the MIT license notice.
- **Architecture and size:** Pure TypeScript compiled by esbuild, **0 runtime dependencies**, no WebAssembly, and no DOM required for `render()`. Pele supports modular imports (`pele/core`, `pele/diagrams/<type>`, `pele/lazy`). Core plus flowchart is **62.9 kB gzipped**. See [Measured on 2026-12-24](#measured-on-2026-12-24) for the comparison.
- **API and security:** Synchronous `render(src, { images: false, links: false })` and `mount(el, text, opts)`. Passing `{ images: false, links: false }` blocks outbound `http`/`https` image fetches and link hazards. Never let diagram authors supply render options, and display `PeleError` text through `textContent`.
- **Content Security Policy (CSP) and theming:** Uses no `eval`, `new Function`, network requests, or injected `<style>` blocks. Emits inline `style="..."` attributes on root `<svg>` and node rectangles, which is compatible with Canvas's existing `style-src 'unsafe-inline'` policy. Live theming works without re-rendering via `--pele-*` CSS variables (`--pele-bg`, `--pele-fg`, `--pele-muted`, `--pele-line`, `--pele-surface`, `--pele-surface-alt`, `--pele-border`, `--pele-accent`, `--pele-critical`, `--pele-error`, `--pele-font`, `--pele-font-mono`, `--pele-radius`, `--pele-series-1` through `--pele-series-8`).
- **Mermaid and Dude compatibility:** Targets Mermaid 12.1.0 diagram types (Flowchart, Timeline, State, Gantt, Kanban, Mindmap, Architecture, Block, Agentflow, C4, and others). Verified in Node against live `backlog.mjs flowchart` output and directly compatible with `backlog.mjs kanban` after stripping code fences.

### Measured on 2026-12-24

- **Scope:** `## Idea` predates Feature 089, which added Canvas's own diagrams. The answer to Q2 limits the first increment to fenced `mermaid` blocks in Markdown that Canvas already displays. None of this project's 16 Mermaid blocks is in those documents.
- **Pele 1.13.0:** The full `dist/pele.js` is 729,332 B raw and 273,485 B compressed with `gzip -9`.
- **Modular sizes:** Compressed sizes are 15.6 kB for core alone, 62.9 kB with flowchart, and 85.9 kB with flowchart, state, entity relationship, and kanban. The types share layout code, so the estimate of 12-17 kB per type is too low.
- **Canvas startup:** `app.js` and `app.css` together use 412,739 B of the 415,744 B compressed limit.
- **Rendering:** In WebKit and Chromium, `dist/pele.js` loaded in 10 to 16 ms and rendered 15 of the 16 blocks. WebKit processed all 16 in 56 ms. An unquoted `@` in a label caused the error on line 13 of the block in `docs/prd-drafts.md`.
- **Security:** With `{ links: false, images: false }`, five hostile diagrams with scripts, event handlers, links, images, and styles in labels or settings produced no active elements or network requests in either browser. The Canvas page's current security policy restricts only frames, so keep both options off everywhere, including GitHub issues.
- **Accessibility:** `mount()` adds three buttons labeled "Zoom in", "Zoom out", and "Reset zoom". The SVG has `role="graphics-document document"` and names the diagram type. Only `accTitle` and `accDescr` supply the title and description.

### Preserved Prototype References

- Preserved Round 5 prototype (Mermaid source disclosures and diagram surfaces from `rev4` through `rev8`): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`) and source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-diagrams.js`.
- Round 5 `rev8` is an unapproved brainstorm prototype; production UI changes require explicit mockup approval before UI source is written.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-24T01:35:00Z - brainstorm: Recorded advisory Recommendation and Rationale for Q1 (leaving Answer blank and preserving all user-controlled text verbatim).
- 2026-12-24T01:48:37Z - brainstorm: Recorded advisory Recommendation and Rationale for Q2, Q3, and Q4 and kept the one for Q1 (leaving all Answer lines blank and preserving all user-controlled text verbatim).
- 2026-12-24T01:53:55Z - brainstorm: Recorded 4 literal user answers from Canvas for Q1-Q4 (4 of 4 questions answered; status remains draft with empty spec_path) and added measured facts to the managed notes.
- 2026-12-24T02:10:55Z - define: Created the first definition package at .dude/specs/101-canvas-pele-diagrams/spec.md with plan.md and tasks.md (design_status: exploring; mockup approval pending).
- 2026-12-24T02:11:11Z - lightweight-execution: T001@4fc71b2e set to blocked until the user approves the mockup; board rendered. The Coder prepares the build and server part as a patch outside the repository meanwhile, because the design cannot change it.
- 2026-12-24T02:20:28Z - design: The first mockup is ready for the user at .dude/specs/101-canvas-pele-diagrams/design/canvas-pele-diagrams.html (231,818 B, sha256 41219c49a44fd283b9ae250d093193667bc018851d9d7c0704d322bd2eeb23da). It uses the real Pele 1.13.0 and was tried once in Chromium and WebKit. The Spec Lead recorded where the build will differ from it. Known limit: Review cannot send marks on this mockup, because it refuses drawings that contain text.
- 2026-12-24T02:40:02Z - design: The user reviewed round 1 in Canvas and answered in chat, without approving it. They ask: "Can we add a lightbox popup for large diagrams to improve navigation and readability? For example, see my browser extension here: E-G-C/expand". Round 2 of the mockup adds it; round 1 is kept in design/variants/round-1/.
- 2026-12-24T02:40:02Z - flag: The user could not pause the mockup to annotate it ("This screen cannot be locked ... An SVG drawing contains something that Review cannot check, such as text, a gradient, or an animation."). Classified as: spec-gap. Feature 100 kept this refusal on purpose (FR-027), but 13 of the 128 mockup files in this project are refused for it. A Coder prepares the smallest fix outside the repository; it becomes part of this package.
- 2026-12-24T02:52:13Z - brainstorm: Recorded the user's round 1 feedback about pausing Review and expanding diagrams. Kept the original answer to Q3 as history.
- 2026-12-24T02:52:13Z - define: Revised .dude/specs/101-canvas-pele-diagrams/spec.md and its plan for the round 2 lightbox and Review of inline SVG text. The design remains exploring, pending user approval.
- 2026-12-24T02:52:13Z - execution-reconciliation: T001@4fc71b2e changed (lightbox added) and stays blocked until the user approves round 2; T002@7be925d1 is new and open (Review accepts drawings with text). Nothing was dropped.
- 2026-12-24T02:52:27Z - design: Round 2 of the mockup is ready for the user at .dude/specs/101-canvas-pele-diagrams/design/canvas-pele-diagrams.html (254,152 B, sha256 adfd36223549147a9ad53c031e4607151b3ed1edf366697ca81aa0e62c333b7d). Every diagram has an "Expand" button that opens it in a lightbox; the zoom buttons in the document are gone.
- 2026-12-24T03:04:38Z - design: The user rejected round 2 in chat: "rejected, see the expand extentension, there is a  pan, zooom, toolbar functionality in the expand extension, copy all that functionality , it provides a better user experience". Round 3 carries over the viewer of their own extension E-G-C/expand (full window, free pan, wheel zoom, floating toolbar with copy, download, theme, and close). Round 2 is kept in design/variants/round-2/.
- 2026-12-24T03:40:57Z - brainstorm: Recorded the user's rejection of round 2 and request for Expand's pan, zoom, and toolbar.
- 2026-12-24T03:40:57Z - define: Revised .dude/specs/101-canvas-pele-diagrams/spec.md and its plan for Expand's full-window diagram viewer, theme controls, PNG copy, and PNG/SVG downloads. Round 3 awaits user approval.
- 2026-12-24T03:40:57Z - execution-reconciliation: T001@4fc71b2e changed (the viewer of the Expand extension replaces the dialog) and stays blocked until the user approves round 3; T002@7be925d1 is unchanged. Nothing was dropped.
- 2026-12-24T03:40:57Z - design: Round 3 of the mockup is ready for the user at .dude/specs/101-canvas-pele-diagrams/design/canvas-pele-diagrams.html (258,748 B, sha256 ee388339329db4b452f7e811134b35a50f9082d4a12f86a38dbb1d274c5c66b0). It carries over the viewer of E-G-C/expand with improvements to zoom, fit, focus, and export.
- 2026-12-24T04:00:49Z - define: Corrected .dude/specs/101-canvas-pele-diagrams/spec.md and its plan: only 2 of 13 drawing refusals were for SVG text alone. Documented the comparison limit and updated T002's writer paths and acceptance checks.
- 2026-12-24T04:00:49Z - execution-reconciliation: T002@7be925d1 keeps its key and stays open with corrected facts, acceptance, and writer paths; T001@4fc71b2e is unchanged and stays blocked until the user approves the mockup. The flagged Review error is fixed in a tested patch outside the repository; fill patterns, arrowhead markers, and links in drawings stay refused as a known limit.
- 2026-12-24T04:19:26Z - define: Added T002's Pause refusal for unrecorded wheel or trackpad zoom in a mockup's viewer.
- 2026-12-24T04:42:12Z - design: The user approved round 3 of the mockup at 2026-12-24T04:38:10Z: "in any case I approve it, I'm calling it a day so if somethign isn't working right I'll check in the morning". Approved file: design/canvas-pele-diagrams.html, 258,748 B, sha256 ee388339329db4b452f7e811134b35a50f9082d4a12f86a38dbb1d274c5c66b0. Before that they confirmed that copying works in the Copilot app. design_status is approved in spec.md.
- 2026-12-24T04:42:12Z - lightweight-execution: T001@4fc71b2e unblocked by that approval and set to open; its blocked-by line is removed. T002@7be925d1 is next.
- 2026-12-24T04:42:28Z - lightweight-execution: T001@4fc71b2e now depends on T002@7be925d1, because both change docs/commands.md and scripts/dude-canvas-ui/t012-installed-host.mjs and the Review fix is ready to be checked.
- 2026-12-24T04:42:37Z - work: Claimed T002@7be925d1 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-24T05:10:00Z - work: Closed T002@7be925d1 (task-settled, 1 attempt). Review now pauses, marks, and sends mockups whose drawings contain text: 93 of 130 mockups arrive, all 89 earlier ones among them, and the round 3 mockup works with its viewer open. Tester: 10 of 10 checks passed. Code Reviewer: accepted, no findings. Known limits: patterns, arrowhead markers, and links in drawings stay refused; Pause refuses a zoom made with the wheel or by pinching; only sizes or positions that change in a drawing with text can go unnoticed. A review sent between the merge of Feature 100 and this change can no longer be opened, because the report text changed; none exists on this Mac, and no release contains that format. The fix needs a new Canvas session.
- 2026-12-24T06:40:02Z - work: Claimed T001@4fc71b2e for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-24T09:21:11Z - work: Closed T001@4fc71b2e (task-settled, 1 attempt). Canvas draws fenced `mermaid` blocks with Pele 1.13.0 wherever it shows Markdown and opens them in a full-window viewer carried over from E-G-C/expand, as in the approved mockup. Tester: 16 of 16 rows passed on the final files, in Chromium and WebKit. Code Reviewer: accepted, no findings. Startup files: 413,963 B of 415,744 B. All tasks of this feature are done. Open: the user tries the PNG and SVG downloads in the Copilot app. Small follow-ups, none blocking: screen readers do not hear that a copy worked; an open "Mermaid source" section can stay open in the next GitHub issue; docs/commands.md names an old limit for the startup files (358,400 B); the test "T008 remove deletes only the one saved entry" is unstable, also before this feature.
- 2026-12-24T09:21:11Z - retrospective: Recorded one advisory Ship retrospective in .dude/specs/101-canvas-pele-diagrams/retrospective.md and added its two lessons to existing entries in .dude/memory/lessons.md.
- 2026-12-24T09:23:08Z - define: Added a Mermaid flowchart to Phase 2 of .dude/specs/101-canvas-pele-diagrams/plan.md so readers can try the viewer in Canvas.
- 2026-12-26T00:33:33Z - work: Follow-up to release v2.1.0. The user tried the viewer in the Copilot app: "copy the diagram as png works, but download does not. it could be replaced as " save as " and trigger a save dialog", and asked for "copy to clipboard" "as svg". "Save as PNG" and "Save as SVG" replace the two download buttons of FR-019 and open the system's save dialog on macOS; "Copy as SVG" is new. Focused browser, server, build, and contract tests pass. Code Reviewer: accepted. Open: the user tries the save dialog in the app.
- 2026-12-26T00:48:26Z - work: The user tried saving a diagram in the Copilot app: "It worked." The follow-up to release v2.1.0 is done; it is not committed yet.
- 2026-12-26T20:43:47Z - work: CI on pull request 86 failed one test: canvas-server.mjs must not write files, and "Save as" did. The save dialog and the write are now in lib/save-as.mjs; nothing changes for the user. projection.test.mjs passes 109 of 109. Code Reviewer: accepted.
