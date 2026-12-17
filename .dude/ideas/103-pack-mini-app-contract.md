---
title: Pack Mini-App Contract and Routing
slug: pack-mini-app-contract
status: defined
spec_path: .dude/specs/103-pack-mini-app-contract/spec.md
work_intent: create
work_domain: code
---

# Idea: Pack Mini-App Contract and Routing

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md`. It defines the core pack and runtime contract so Dude packs can declare, isolate, and deploy small focused apps (such as a `writing`-pack drag-and-drop file rewriter or reviewer) that follow Dude's routing and authority rules safely without breaking core standalone independence or pack install, refresh, and remove transactions.

At 2026-12-10T14:45:22Z in `089-dude-canvas-redesign`, the user wrote:

> - Add a section for "extensions" that'll be an equivalent to Github app canvas, these are small apps that follow dude's routing , these live in pack source code directory ,  under their own directory and are deployed as part of a pack. For example if a pack defines a writing styles in their agent, this small app can provide a drag/drop component for the user to drop external files to be rewriten or reviewd, that's just an exaple, the implementation cluld take inspiration from the previois macos launcher app for example https://launchosapp.com  in the case of Dude the user clocks on the left rail icon, and in hte middle rails is presented with a grid of icons with a corresponding label and in the right rail a descripton of the "app" . you could suggest a name for this feature, exmple, apps/extensions/companions..

The Canvas launcher interface is tracked separately in `canvas-pack-apps-launcher`.

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

At 2026-12-15T17:21:40Z (`2026-12-15T12:21:40.125-05:00`), via Dude Canvas (`brainstorm`), the user added:

> this feature needs to follow the approved mockup 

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
5. The approved `089` Phase 1 mock (`dude-canvas-redesign.html`) omits the Pack Apps launcher, while the preserved `r5-rev8` prototype (`dude-canvas-r5-rev8.html` and `r5-apps.js`) is unapproved. Should `103`'s contract align with `r5-rev8`'s Apps and Prose Polisher fields and routed flow inside `089`'s approved shell and session-action model (enforcing one owning pack per mini-app), align only with `089`'s approved shell model, or wait for a new approved Pack Apps mockup?
   Answer: Via Canvas Inbox (2026-12-15T17:38:26Z): "dude-canvas-r5-rev8.htm is the approved mockup if you don’t have then assume this message as the appropriate approval. If this is nnot the correct feature then point me out where do I need to state this fact"
6. Should `103` stay strictly the headless pack and runtime contract while `104` (`canvas-pack-apps-launcher`) owns the Canvas launcher UI and its mandatory UI mockup approval gate?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Definition Summary

Defined lean headless package at `.dude/specs/103-pack-mini-app-contract/` (`spec.md`, `plan.md`, `tasks.md`) under explicit Ship.

- **Scope boundary**: Strictly headless pack and runtime contract (zero Canvas frontend UI changes; `104-canvas-pack-apps-launcher` owns the launcher interface, Prose Polisher UI, and mandatory UI mockup approval gate; `105-pack-mini-apps` owns the combined end-to-end check).
- **Pack & lifecycle contract**: Authoritative mini-apps live in `packs/<pack>/apps/dude-pack-<pack>-<app-id>/` (`app.json` v1 aligned to `r5-apps.js` with strict single-pack ownership + entry HTML + static assets) with optional additive `provides.apps` in `pack.md`, projected transactionally by `compose` into `.github/apps/dude-pack-<pack>-<app-id>`, recorded in `.dude/metadata/profile.md`, preserved across `@dude upgrade`, and validated by `dude-lint` and `compose verify`.
- **Canvas runtime contract**: Profile-authoritative live discovery (`GET /api/pack-apps`, zero runtime `packs/` reads), offline opaque-origin sandboxed asset serving (`GET /pack-app/<pack>/<app-id>/<asset>` with strict CSP and no path traversal or symlinks), closed typed `postMessage` bridge (`GET /pack-app-bridge/bridge.mjs`), server-side plain-text file-drop validation (256 KiB cap, max 4 files, read-only copies, no external paths, non-destructive output), and coordinator-owned joined-session routing (`POST /api/pack-apps/invoke` reusing `needs-you.mjs` idle/waiter/uncertain-delivery guards).
- **Tasks**: 5 sequential/phased canonical units (`T001@103a01f1` through `T005@103e05b5`).
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-15T17:22:48Z - brainstorm: Recorded Canvas brainstorm note on approved mockup alignment and refreshed managed Brainstorm Notes with verified 089 approved-mock vs r5-rev8 prototype contract boundaries.
- 2026-12-15T17:38:26Z - brainstorm: Recorded Canvas Inbox response selecting dude-canvas-r5-rev8.html as 103's contract reference shape and noting 104 as the UI feature owning formal design-workflow mockup approval.
- 2026-12-16T00:29:09Z - define: Defined lean headless package at .dude/specs/103-pack-mini-app-contract/ (spec.md, plan.md, tasks.md) under explicit Ship.
- 2026-12-16T00:41:43Z - work: Claimed T001@103a01f1 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T01:06:34Z - close: Settled T001@103a01f1 [x] after independent Tester (52/52 tests, build-dev, dude-lint 0 failures) and Code Reviewer acceptance.
- 2026-12-16T01:07:00Z - work: Claimed T002@103b02e2 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T01:29:08Z - close: Settled T002@103b02e2 [x] after independent Tester (554 pass / 0 fail / 2 Windows-only skips, compose verify 20/20 [OK], build-dev, dude-lint 0 failures) and Code Reviewer acceptance.
- 2026-12-16T01:29:26Z - work: Claimed T003@103c03d3 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T01:50:27Z - close: Settled T003@103c03d3 [x] after independent Tester (19/19 tests, build-dev, dude-lint 0 failures) and Code Reviewer acceptance.
- 2026-12-16T01:50:58Z - work: Claimed T004@103d04c4 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T02:34:02Z - close: Settled T004@103d04c4 [x] after independent Tester (567 pass / 0 fail / 13 macOS platform skips, browser.test.mjs syntax OK, build-dev, dude-lint 0 failures) and Code Reviewer acceptance.
- 2026-12-16T02:34:21Z - work: Claimed T005@103e05b5 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T03:07:48Z - close: Settled T005@103e05b5 [x] after independent Tester (1,242 pass / 0 fail / 15 macOS platform skips across 15 suites, compose verify 20/20 [OK], build-dev, dude-lint 0 failures) and Code Reviewer acceptance.
- 2026-12-16T03:07:48Z - close: Completed feature 103-pack-mini-app-contract (5/5 tasks [x], no ready task) under explicit Ship; recorded advisory Rubber Duck retrospective in .dude/specs/103-pack-mini-app-contract/retrospective.md.
