---
title: Pack Mini-App Contract and Routing
slug: pack-mini-app-contract
status: draft
spec_path:
work_intent: create
work_domain: code
---

# Idea: Pack Mini-App Contract and Routing

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md`. It defines the core pack and runtime contract so Dude packs can declare, isolate, and deploy small focused apps (such as a `writing`-pack drag-and-drop file rewriter or reviewer) that follow Dude's routing and authority rules safely without breaking core standalone independence or pack install, refresh, and remove transactions.

At 2026-12-10T14:45:22Z in `089-dude-canvas-redesign`, the user wrote:

> - Add a section for "extensions" that'll be an equivalent to Github app canvas, these are small apps that follow dude's routing , these can be deployed as part of a pack. For example if a pack defines a writing styles in their agent, this small app can provide a drag/drop component for the user to drop external files to be rewriten or reviewd, that's just an exaple, the implementation cluld take inspiration from the previois macos launcher app for example https://launchosapp.com  in the case of Dude the user clocks on the left rail icon, and in hte middle rails is presented with a grid of icons with a corresponding label and in the right rail a descripton of the "app" . you could suggest a name for this feature, exmple, apps/extensions/companions..

The Canvas launcher interface is tracked separately in `canvas-pack-apps-launcher`.

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. What manifest schema in `pack.md` (or a sibling pack file) should declare a mini-app's identifier, label, icon, description, entry asset, declared Dude routing target, and allowed capabilities?
   Answer:
2. What isolation and sandbox boundary (such as a sandboxed iframe, strict CSP, and a narrow typed message bridge) should contain pack mini-app code so an installed app cannot read arbitrary files or bypass coordinator authority?
   Answer:
3. What file-drop security limits (allowed extensions or MIME types, maximum byte size, read-only input copies versus explicit save targets, and external path handling) should apply to dropped files?
   Answer:
4. How should a mini-app invoke Dude's routing and specialist dispatch safely while preserving existing approval gates and transactional pack install, refresh, and remove guarantees?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (runtime/contract half of `Features to split out from 089`, item 2). This core feature requires no Canvas UI prerequisite and defines the pack manifest, sandboxing, transaction, and routing boundaries consumed by `canvas-pack-apps-launcher`.

### Core Pack Guardrails To Preserve

- **Core standalone independence:** Dude and Canvas must continue to run identically when zero pack mini-apps are installed; core never depends at runtime on an optional pack.
- **Pack isolation:** Standalone packs cannot name, route to, validate through, or ambiently activate another pack.
- **Transactional lifecycle:** Authoritative mini-app source lives under `packs/<name>/`; `compose` install, refresh, and remove must record every projected file in the profile's exact safe `files` list and restore prior bytes on caught failure.

### Preserved Prototype And Related References

- Preserved Round 5 prototype (illustrating the `writing`-pack Prose Polisher routing metadata and file-drop workflow from `rev4` through `rev8`): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`) and source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-apps.js`.
- Related pack transaction and metadata records: `.dude/ideas/031-transactional-pack-refresh.md`, `.dude/ideas/041-pack-discovery-metadata.md`, and `.dude/ideas/083-one-step-pack-actions.md`.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
