---
title: Pack Apps Launcher UI
slug: canvas-pack-apps-launcher
status: draft
spec_path:
depends-on: dude-canvas-redesign, pack-mini-app-contract
work_intent: create
work_domain: code
---

# Idea: Pack Apps Launcher UI

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md`. It adds a top-level collapsible left-rail section (working title `Apps`, with `Apps`, `Extensions`, and `Companions` still open) listing installed pack mini-apps underneath, a LaunchOS-inspired center icon grid with labels and live type-to-search, a right-pane app description and Dude-routing inspector, and a sample `writing`-pack Prose Polisher drag-and-drop interface.

At 2026-12-10T14:45:22Z in `089-dude-canvas-redesign`, the user wrote:

> - Add a section for "extensions" that'll be an equivalent to Github app canvas, these are small apps that follow dude's routing , these can be deployed as part of a pack. For example if a pack defines a writing styles in their agent, this small app can provide a drag/drop component for the user to drop external files to be rewriten or reviewd, that's just an exaple, the implementation cluld take inspiration from the previois macos launcher app for example https://launchosapp.com  in the case of Dude the user clocks on the left rail icon, and in hte middle rails is presented with a grid of icons with a corresponding label and in the right rail a descripton of the "app" . you could suggest a name for this feature, exmple, apps/extensions/companions..

At 2026-12-10T20:36:00Z, accompanying an annotated left-rail screenshot, the user added:

> - apps should be it's own section at the same level as work and expadable
> - installed apps should be listed under apps

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Which name fits the pack mini-apps launcher best: `Apps`, `Extensions`, or `Companions`? (Carried from Question 14 in `.dude/ideas/089-dude-canvas-redesign.md`.)
   Answer:
2. When no installed pack declares a mini-app, should the left-rail section stay hidden, stay collapsed with an empty state linking to pack catalogs, or stay visible without items?
   Answer:
3. Should the sample `writing`-pack Prose Polisher drag-and-drop interface ship inside the `writing` pack alongside this launcher, and which output actions (copy text, diff view, save to a new file) should it provide first?
   Answer:
4. Should the launcher grid display one flat searchable grid with optional pack filter chips, or group icons under pack headings by default?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (Canvas UI half of `Features to split out from 089`, item 2, and `Diagram and launcher inspiration (Pele and LaunchOS)`). Depends on `dude-canvas-redesign` for the three-pane workspace and `pack-mini-app-contract` for manifest discovery, sandboxing, and Dude routing.

### LaunchOS Interaction Reference

Preserved from `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/research-pele-launchos.md` (SHA-256 `133b1a2ea01afdcd23afd9eebdab36c328439d96e6c103951c68bc7422ebf4e2`):

- LaunchOS (`https://launchosapp.com`) is closed-source commercial software; copy no marketing CSS or visual assets. Adapt only its interaction model into Canvas's flat Clearline and GitHub-app surfaces with zero glassmorphism or backdrop blur.
- Interaction details to carry into definition: live type-to-search across app name, owning pack, and aliases; a vertically scrolling responsive CSS icon grid (`repeat(auto-fill, minmax(Npx, 1fr))`) with icon and short label tiles; roving-tabindex 2D arrow navigation that updates the right-pane description, owning pack, and Dude-routing details; `Enter` to launch; layered `Escape` (clear search -> deselect -> close open app); and pack grouping/filtering.

### Preserved Prototype References

- Preserved Round 5 prototype (`rev4` through `rev8` collapsible `Apps` rail section, launcher grid, right-pane inspector, and `writing`-pack Prose Polisher drag-and-drop prototype): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`), source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-apps.js`, and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev4/r5v4-apps-launcher-1440.png`, `rev4/r5v4-apps-prose-polisher-1440.png`, and `rev5/r5v5-nav-sections-apps-1440.png`.
- Round 5 `rev8` is an unapproved brainstorm prototype; production UI changes require explicit mockup approval before UI source is written.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
