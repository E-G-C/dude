---
title: Interactive Play/Pause and Multi-Snapshot Review
slug: canvas-interactive-review
status: draft
spec_path:
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Interactive Play/Pause and Multi-Snapshot Review

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md`. It adds a Play/Pause mode switch to Canvas Review's floating toolbar, defaulting to Play so the user can click through live interactive HTML mockups before pausing to freeze and annotate multiple named screens (such as Screen A and Screen B) and sending them together in one combined review report.

During the 2026-12-11 brainstorm in `089-dude-canvas-redesign` (exact timestamp not recorded in transcript), the user wrote:

> often when I'm presented with a mockup it's an HTML file which it has some functionality right resembling the real thing so what happened with the mockup and the review is it's presented to me as a static HTML so I can annotate it but I cannot interact with the mockup itself I would like you to maybe add a button in the toolbar so maybe resembling a play button like in music or something that when I play it and I interact with the mockup I am in the live stage where I can click buttons open things and so on so when I get to the part where I want to anottate it up I put some sort of   "pause" ,  so I can annotate it using the toolbar annotation tools. Is that even possible? Ask me any question that you might have.

At 2026-12-11T01:49:52Z (`2026-12-10T20:49:52-05:00`), answering follow-up questions on default mode, multi-snapshot collection, and scope, the user replied:

> 1. default to play
> 2. let you collect multiple paused snapshots (Screen A + Screen B) and send them together in one review report
> 3. split

At 2026-12-11T02:35:03Z (`2026-12-10T21:35:03.318-05:00`), after inspecting the Round 5 `rev7` Review prototype, the user noted:

> - Aceptable the mockup design review. if any change is needed we will tackle later

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. For headless Chromium sealed-PNG capture of each paused interactive screen, should Canvas rely on replayable `?query`/`#hash` URL state, recorded-action replay inside an isolated headless capture, or another deterministic capture contract?
   Answer:
2. How should a combined multi-snapshot report structure its sealed images, per-snapshot comments and geometry, and overall notes so both the sealed history viewer and receiving specialists read each screen unambiguously?
   Answer:
3. What guardrails should bound snapshot count, naming, deletion, and draft persistence across page refreshes when a user pauses multiple screens?
   Answer:
4. When the user resumes Play after annotating Screen A, should Screen A stay locked in the snapshot strip until explicitly updated or removed?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (`Features to split out from 089`, item 6, and `Revision 7 (Play / Pause & Multi-Snapshot Review)`).

### Existing Review Engine And Headless Capture Architecture Note

- **Interactive overlay toggle (`src/extensions/dude/ui/review/engine.mjs`):** Review already renders canonical HTML mockups inside `<iframe sandbox="allow-scripts">`. Toggling `pointer-events` on the SVG annotation overlay switches cleanly between live interactive **Play** (default on open) and frozen **Pause** annotation while preserving the draggable floating toolbar in `src/extensions/dude/frontend/review.jsx`.
- **Headless Chromium capture design note (`src/extensions/dude/lib/review/browser.mjs`):** Production sealed-PNG capture currently opens `${origin}${framePath}` without query or hash parameters and restores only viewport dimensions and scroll offsets. Producing accurate sealed PNGs for multiple paused interactive screens (Screen A, Screen B, and so on) will therefore need either replayable `?query`/`#hash` URL state or recorded-action replay inside isolated headless capture for each paused snapshot.

### Preserved Prototype References

- Preserved Round 5 prototype (Play/Pause and multi-snapshot Review from `rev7` through `rev8`): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`), baseline `dude-canvas-r5-rev7.html` (`17e70ac23a7866b678044e384d13d9f68ea53c09feabab78d0d1e073dc272ffc`), source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-review.js`, and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev7/r5v7-review-play-live-1440.png`, `rev7/r5v7-review-paused-multi-snap-1440.png`, and `rev7/r5v7-review-multi-snap-drawer-1440.png`.
- User feedback on `rev7` accepted the brainstorm direction only; formal in-scope mockup approval is still required before UI source changes.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
