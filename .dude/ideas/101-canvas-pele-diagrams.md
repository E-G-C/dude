---
title: Pele Mermaid Diagram Engine
slug: canvas-pele-diagrams
status: draft
spec_path:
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

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should Canvas bundle modular `pele/core` + `pele/diagrams/<type>` chunks (~12-17 kB gzipped per diagram type) with `pele/lazy` for extra Mermaid types, or include the full ~273 kB gzipped bundle for fenced Mermaid blocks inside user specs and plans?
   Answer:
2. Which Canvas views should render live Pele diagrams in the first increment (for example, `backlog.mjs flowchart` task DAGs, prerequisite/Ship graphs, `backlog.mjs kanban`, and Mermaid blocks inside Spec & Plan previews)?
   Answer:
3. How should interactive node selection (opening canonical task detail from a flowchart node), zoom/pan on tall diagrams (`maxWidth` + `mount()`), keyboard access, and text alternatives work together?
   Answer:
4. Should raw Mermaid source disclosures stay available beside rendered diagrams, and how should `PeleError` syntax diagnostics display?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (`Features to split out from 089`, item 5, and `Diagram and launcher inspiration (Pele and LaunchOS)`).

### Preserved Pele Research Facts

Recorded from `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/research-pele-launchos.md` (SHA-256 `133b1a2ea01afdcd23afd9eebdab36c328439d96e6c103951c68bc7422ebf4e2`):

- **Package and license:** npm `pele` **v1.13.0** (`https://github.com/obsidianmd/pele`, `https://pele.run/#install-title`, `https://pele.run/compatibility`), **MIT** license (`Copyright (c) 2026 kepano`). Pin the exact package version and retain the MIT license notice.
- **Architecture and size:** Pure TypeScript compiled by esbuild, **0 runtime dependencies**, no WebAssembly, and no DOM required for `render()`. Modular imports (`pele/core`, `pele/diagrams/<type>`, `pele/lazy`) weigh about **12-17 kB gzipped** per diagram type (~273 kB gzipped for the full `dist/pele.js` bundle).
- **API and security:** Synchronous `render(src, { images: false, links: false })` and `mount(el, text, opts)`. Passing `{ images: false, links: false }` blocks outbound `http`/`https` image fetches and link hazards. Never let diagram authors supply render options, and display `PeleError` text through `textContent`.
- **Content Security Policy (CSP) and theming:** Uses no `eval`, `new Function`, network requests, or injected `<style>` blocks. Emits inline `style="..."` attributes on root `<svg>` and node rectangles, which is compatible with Canvas's existing `style-src 'unsafe-inline'` policy. Live theming works without re-rendering via `--pele-*` CSS variables (`--pele-bg`, `--pele-fg`, `--pele-muted`, `--pele-line`, `--pele-surface`, `--pele-surface-alt`, `--pele-border`, `--pele-accent`, `--pele-critical`, `--pele-error`, `--pele-font`, `--pele-font-mono`, `--pele-radius`, `--pele-series-1` through `--pele-series-8`).
- **Mermaid and Dude compatibility:** Targets Mermaid 12.1.0 diagram types (Flowchart, Timeline, State, Gantt, Kanban, Mindmap, Architecture, Block, Agentflow, C4, and others). Verified in Node against live `backlog.mjs flowchart` output and directly compatible with `backlog.mjs kanban` after stripping code fences.

### Preserved Prototype References

- Preserved Round 5 prototype (Mermaid source disclosures and diagram surfaces from `rev4` through `rev8`): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`) and source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-diagrams.js`.
- Round 5 `rev8` is an unapproved brainstorm prototype; production UI changes require explicit mockup approval before UI source is written.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
