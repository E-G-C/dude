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
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (runtime/contract half of `Features to split out from 089`, item 2). `103` defines the headless pack and runtime contract (manifest, sandboxing, lifecycle transactions, and Dude routing) with no UI source changes; `104` (`canvas-pack-apps-launcher`) owns the Canvas launcher UI and its design-approval gate; `105` (`pack-mini-apps`) owns the combined end-to-end check across both.

### Selected Mockup Baseline And Feature Boundary

- **Selected contract reference shape for `103`:** In Question 5 (2026-12-15T17:38:26Z), the user selected `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`, source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-apps.js`, and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev4/r5v4-apps-launcher-1440.png`, `rev4/r5v4-apps-prose-polisher-1440.png`, and `rev5/r5v5-nav-sections-apps-1440.png`) as the target Apps and Prose Polisher shape inside `089`'s approved shell. `103`'s contract will align with those fields and routed flows while enforcing one owning pack per mini-app under the standalone-pack guardrail.
- **Approved `089` Phase 1 workspace shell:** `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` (SHA-256 `09f5f27899548c92a5d4d5778d13df1aca621181f49fa27c8406398ff4a2798c`; `.dude/specs/089-dude-canvas-redesign/spec.md`, `design_status: approved`) defines the three-pane workspace, flat Clearline/Dude/Strata/GitHub-app themes, and direct session-action model that `104` and installed mini-apps will live inside. Phase 1 excluded `r5-apps.js` and removed the Apps launcher and Prose Polisher prototype when that work split into `103`, `104`, and `105`.
- **Where formal UI mockup approval belongs (`dude-pack-design-workflow`):** `103` is the headless contract feature (`work_domain: code`, no UI source changes). `.dude/ideas/104-canvas-pack-apps-launcher.md` (`canvas-pack-apps-launcher`) is the Canvas UI feature that owns the launcher UI, the Prose Polisher screen, and the mandatory UI mockup approval gate (`design_status: approved` with an exact `preview_path` inside `.dude/specs/104-canvas-pack-apps-launcher/spec.md`). This brainstorm reply settles `103`'s contract baseline; it does not set `design_status: approved` on `104`. Formal UI approval happens after `104` is defined with its own scoped `.dude/specs/104-canvas-pack-apps-launcher/design/` artifact (aligned to `r5-rev8`'s Apps and Prose Polisher design) and approved there.

### Contract Shape From `r5-rev8` And Current Packs

- **Current `pack.md` baseline:** Today's pack manifests (such as `packs/writing/pack.md`) declare `name`, `description`, `use-cases`, and `provides` (`agents`, `skills`), and project `agents`, `skills`, `instructions`, and `prompts` into `.github/`. Keep `103`'s manifest extension minimal and additive so packs without mini-apps stay unchanged.
- **Per-app metadata illustrated in `r5-apps.js`:** `id`, `name` (label), `cat` (category), `icon`, single owning `pack`, `desc` (short description), `keywords` (search aliases), `accepts` (human-readable accepted inputs), and `routes` (declared Dude skills or agents owned by that pack).
- **Single-pack ownership correction:** The prototype's `token-studio` example listed `pack: 'clearline & strata'` and routed across both packs, which breaks the standalone-pack guardrail. `103`'s contract requires one owning pack per mini-app, routing only through skills or agents owned by that pack or core.
- **Routed flow illustrated by Prose Polisher:** File drop or file picker input (`.md`, `.txt`, `.docx` in `r5-apps.js`), structured option selection (`full`, `plain`, `tropes`), Dude execution routed through declared pack skills (`dude-pack-writing-style`, `dude-pack-writing-avoid-ai-tropes`), and structured before/after diff plus change-summary output.

### Core Pack Guardrails To Preserve

- **Core standalone independence:** Dude and Canvas run identically when zero pack mini-apps are installed; core never depends at runtime on an optional pack.
- **Pack isolation:** Standalone packs cannot name, route to, validate through, or ambiently activate another pack.
- **Transactional lifecycle:** Authoritative mini-app source lives under `packs/<name>/`; `compose` install, refresh, and remove record every projected file in the profile's exact safe `files` list and restore prior bytes on caught failure.
- **Mandatory UI mockup approval:** Any feature that changes UI requires explicit mockup approval (`exploring -> proposed -> approved`) in its owning design spec before UI source is written. Keeping `103` headless leaves that gate with `104` unless Open Question 6 changes the boundary.

### Related References

- Sibling split records: `.dude/ideas/104-canvas-pack-apps-launcher.md` and `.dude/ideas/105-pack-mini-apps.md`.
- Related pack transaction and metadata records: `.dude/ideas/031-transactional-pack-refresh.md`, `.dude/ideas/041-pack-discovery-metadata.md`, and `.dude/ideas/083-one-step-pack-actions.md`.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-15T17:22:48Z - brainstorm: Recorded Canvas brainstorm note on approved mockup alignment and refreshed managed Brainstorm Notes with verified 089 approved-mock vs r5-rev8 prototype contract boundaries.
- 2026-12-15T17:38:26Z - brainstorm: Recorded Canvas Inbox response selecting dude-canvas-r5-rev8.html as 103's contract reference shape and noting 104 as the UI feature owning formal design-workflow mockup approval.
