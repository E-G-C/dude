---
title: Migrate Dude Canvas Frontend from Fluent UI to shadcn/ui
slug: canvas-shadcn-migration
---

# Migrate Dude Canvas Frontend from Fluent UI to shadcn/ui

## Outcome and scope

Replace the legacy UI component framework and runtime CSS-in-JS layer inside Dude Canvas with an owned component layer and a precompiled static stylesheet (`/assets/app.css`) driven by CSS custom properties. The migration keeps strict behavioral, data-contract, API, accessibility, and visual parity with `089-dude-canvas-redesign` and its Option A polish pass while removing legacy UI runtime overhead and reclaiming compressed bundle headroom ahead of follow-up Canvas features.

### Design continuity and prerequisite references

This feature preserves strict continuity with two completed declared prerequisites (read-only upstream context; upstream approvals and passing runs are context only and do not serve as fresh verification or approval for this feature):

- **Redesigned Canvas contract (`.dude/specs/089-dude-canvas-redesign/spec.md`, `## Scope And Surfaces`, `## Continuity And Departures From 052 Baseline`, `## Functional Requirements`, `## Visual Success Criteria`, and `## Measurable Success Criteria`):** Eight cohesive Canvas surfaces (`Workbench`, five-tab work-item workspace with read-only Kanban `Board`, `Checklist`, `Flow`, and six accessible visual diagrams, eight bounded direct lifecycle actions, email-client `Inbox` and base capture without classification prompts, `Team & knowledge` catalogs, `Settings` with right-pane actual-size `Appearance` live preview, `Packs`, `Sources`, `Accounts`, `About`, `Add/import`, and bundle updates, plus exact preserved floating-toolbar `Review` with `ui/review/*` untouched), the seven-key per-user appearance and update-check preference schema, baked `Clearline` (light default), `Dude`, and `Strata` themes plus full GitHub-app theme following, Web Content Accessibility Guidelines (WCAG) 2.2 AA contrast and native `forced-colors: active` usability, `<1080px` single modal drawers, and docked resizable pane splitters.
- **Approved visual direction (`.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`, `design_status: approved`):** This migration introduces zero visual, layout, navigation, or information-architecture departures from `089`'s approved canonical mockup and Option A polish. Because no UX or visual departure is proposed, no new `work_type: design` mockup gate is triggered, while rendered parity against `089`'s approved mockup remains verifiable across all surfaces and themes.
- **Dude-managed private specialist skill cache (`.dude/specs/110-shadcn-pack-managed-skill/spec.md`, `## User scenarios`, `## Requirements`, and `## Success criteria`):** The `shadcn` pack stores upstream component reference files privately under `.dude/cache/shadcn/` with sibling metadata and automatic Git exclusion (zero files under `.agents/skills/shadcn/`), refreshes automatically with supply-chain checks and `stale-fallback`, neutralizes untrusted upstream directives, and gates package-runner CLI use through `.dude/memory/decisions.md`.

### Out of scope

- Structural Workbench data or information-architecture additions deferred from Option A, including Workbench List 3-level inline treegrid task expansion across all work items and Workbench Board flattened task cards (deferred to a separate follow-up once this migration passes the full automated suite).
- Any server projection, preference schema, catalog, Inbox, capture, lifecycle-action, pack, source, account, import, or bundle-upgrade HTTP API contract change outside adding `/assets/app.css` to the closed static asset allowlist.
- Edits to the nine adopted Review runtime files under `ui/review/*`.
- Any of the seven future Canvas capabilities split out from `089` (`098`-`109`).

## User scenarios

### US1: Zero-FOUC static stylesheet delivery and reclaimed bundle headroom (P1)

A user opens Canvas and sees styled surfaces immediately with zero flash of unstyled content (FOUC), while maintainers verify deterministic, license-audited runtime assets with no legacy UI framework or runtime CSS-in-JS overhead and reclaimed compressed size headroom.

**Independent test:** Build the Canvas assets twice in clean disposable copies, inspect the emitted file set, third-party legal inventory, and compressed byte totals, and request `/` and `/assets/app.css` from the local Canvas server under both active and post-upgrade inert states.

1. The local Canvas server exposes `/assets/app.css` with `text/css; charset=utf-8` inside its closed static asset allowlist, rejects unlisted or malformed asset paths (such as `/assets/app.css/` or `/assets/app.css.map`) with `404`, and withholds `/assets/app.css` with `404` when the post-upgrade inert write gate is active.
2. The Canvas HTML shell links `/assets/app.css` beside its small inline first-paint surface and theme fallback so initial paint renders styled surfaces before application JavaScript executes, with zero FOUC and zero flash across Clearline light, Dude, Strata, dark mode, and full GitHub-app theme following.
3. Clean builds emit exactly three deterministic runtime assets (`app.css`, `app.js`, and `app.js.LEGAL.txt`) with zero source maps, zero runtime network or optional-pack reads, and exact byte equality between authored source assets and generated workspace projections.
4. Built `app.js` and `app.js.LEGAL.txt` contain zero legacy UI framework or runtime CSS-in-JS packages, carry complete third-party license text for every npm package contributing bytes to `app.js`, and keep combined deterministic `app.js` + `app.css` `gzip -9 -n` size at or below `358,400` bytes with materially reclaimed headroom compared to the pre-migration `358,327`-byte (`73`-byte margin) baseline.

### US2: Visual, theme, and behavioral parity across all eight Canvas surfaces (P1)

A user navigates every redesigned Canvas surface across all supported themes, modes, densities, text sizes, and host-following states and experiences the same workflows, visual restraint, and truthful data contracts established by `089` and Option A.

**Independent test:** Exercise all eight Canvas surfaces across Clearline light/dark, Dude light/dark, Strata light/dark, system mode, `Comfortable`/`Compact` density, `13`-`16` px text scales, `System / host fonts` and `Theme fonts`, and full GitHub-app light/dark/deficient-host palettes, comparing rendered appearance and behavior against `089`'s approved direction and behavioral suite.

1. **Shell and Workbench:** The three-pane flat ruled shell preserves collapsible `Work` and `Team & knowledge` left-rail sections, the persistent top bar (`Find work`, `Inbox` chip, `+ New work`, `Refresh`), contextual right pane, chronological numbered rows keyed by exact record identity, neutral 067 work-item wording and quiet plain-word classification (zero prompts, placeholders, or warnings for unrecorded or unrecognized values), shared stage consistency, `Stage`/`Workstreams / Dependencies`/`Domain & Kind`/`Lane & Authority`/`Epics` grouping, `List`/`Board`/`Map` views, and context-preserving return to Workbench.
2. **Five-tab work-item workspace, diagrams, and direct actions:** Opening a work item renders the clickable single-active Lifecycle Timeline, unified `Status & Next step` card, assembled read-only 067 progress report, five sub-tabs (`Overview`, `Tasks` with four-column read-only Kanban `Board`, `Checklist`, and `Flow`, `Spec & Plan`, `Design`, and `Activity`), all six inline accessible visual diagrams with text equivalents and non-color shape/pattern cues, and all eight bounded direct lifecycle actions (`Define`, `Ship`, `Start/Continue work`, `Flag`, `Reopen`, `Keep brainstorming`, `Track in Beads`, `Save memory update`) with confirmation dialogs, collapsed session-prompt disclosure, canonical read-back, and zero automatic replay on uncertain delivery.
3. **Email-client Inbox and base capture:** `Inbox` renders bold unread vs regular read rows, `All`/`Unread`/`Blocking`/`History` filters, all six shipped request classes and ten receipt outcomes, reserved response layout space with free text inside an optional note disclosure, per-request draft preservation, explicit partial/unavailable coverage, and zero `Why`/`What` blocks or four-box receipt steppers. `+ New work` exposes one description field (`Submit`, `Save`, `Cancel`) with literal text preservation, deterministic disabling order, and read-back before showing `Saved`.
4. **Team & knowledge, Settings, and preserved Review:** Searchable read-only `Specialists` (with collapsible Team Coordination Map), `Skills`, and `Memory` (with bounded `Save memory update`), `Settings` (`Appearance` with actual-size right-pane live preview and non-destructive `Retry` on unreadable preferences, `Packs`, `Sources`, `Accounts`, `About`, `Add/import`, and bundle updates), and floating-toolbar `Review` (with `Source` popover, action bar, draggable/repositionable seven-tool toolbar with orientation toggle, corner menu, and keyboard nudging, right-side `Comments and geometry` overlay drawer, sealed history, truthful host tone independent of Canvas theme, stale-evidence rules, and `ui/review/*` untouched) all operate with zero regression.
5. **Visual restraint and theme fidelity:** All baked themes (Clearline, Dude, Strata) render identically whether or not optional visual packs are installed; `Follow GitHub app theme` applies documented host colors, tone, fonts, and sizes with WCAG 2.2 AA contrast-safe replacements where host colors are deficient; and every surface keeps 1px rules and plane changes with zero gradients, zero backdrop blur, zero decorative pane or row shadows, zero emoji, and zero dead controls.

### US3: Desktop WCAG 2.2 AA accessibility, keyboard operation, drawers, splitters, and forced colors (P1)

A keyboard, assistive-technology, narrow-viewport, zoom, or high-contrast user operates every migrated Canvas control reliably without focus loss, clipped controls, broken contrast, or unusable high-contrast rendering.

**Independent test:** Drive keyboard navigation, focus visibility, ARIA roles/announcements, narrow `<1080px` modal drawers, docked `PaneSplitter` keyboard and pointer resizing, `200%` zoom / `420px` reflow, contrast audits, and `forced-colors: active` media emulation across every migrated view and dialog.

1. Every interactive control, menu, popover, combobox (`Find work`), tab list, switch, radio group, accordion, dialog, and drawer exposes accurate ARIA roles, labels, states, and live-region announcements (`status` and `alert`) and retains clear `:focus-visible` keyboard focus indicators meeting `3:1` contrast (including after returning from Review and across host themes).
2. Below `1080px` viewport width, side panes fold into modal drawers shown one at a time, trapping focus inside the active drawer, marking background content inert, dismissing cleanly on `Escape` or scrim click, and restoring focus to the triggering control.
3. At `1080px` and wider, docked navigation and context pane splitters (`PaneSplitter`) remain operable by both pointer drag and keyboard (`ArrowLeft`, `ArrowRight`, `Home`) within bounded widths without layout breakage.
4. Across all baked themes, dark modes, host-following palettes, `1440x900`, `768x900`, `420x800`, `<620px` list width, and `200%` zoom, normal text maintains `>= 4.5:1` contrast, large text, essential interactive strokes, and focus rings maintain `>= 3:1` contrast, interactive targets stay at least `24x24px`, zero horizontal page overflow occurs, and `forced-colors: active` keeps borders, focus outlines, selected indicators, and status/diagram cues legible using system colors and non-color patterns.

### US4: Combined outcome verification with `089` and `110` and maintainer documentation (P2)

A maintainer verifies that `089`'s redesigned surfaces, `110`'s private self-refreshing shadcn specialist cache, and `111`'s migrated component and stylesheet stack work cleanly together across all automated test suites, real installed-host validation, bundle linting, and updated maintainer docs.

**Independent test (Combined Outcome / Cross-Feature Continuity acceptance scenario):** After syncing generated projections and updating asset hash pins and maintainer docs, verify in one end-to-end pass that:
1. `110`'s private cache is `ready` under `.dude/cache/shadcn/` (with zero `.agents/skills/shadcn/` directory and clean `git status --short` for `.dude/cache/`) and pack verification passes.
2. `111`'s built assets (`app.css`, `app.js`, `app.js.LEGAL.txt`) contain zero legacy UI framework or CSS-in-JS runtime packages, match between source and generated projections, and stay under the `358,400`-byte combined `gzip -9 -n` ceiling with materially reclaimed headroom.
3. All `089` surfaces, themes, accessibility behaviors, direct lifecycle actions, Inbox, capture, catalogs, Settings, and preserved Review pass the complete automated server, build, projection, browser, `t011`, and real installed-host `t012` verification suites with zero failures.
4. `docs/commands.md` accurately documents the `/assets/app.css` output and combined `app.js` + `app.css` gzip budget, and `dude-lint` passes with `0` failures.

## Edge cases

| Condition | Required behavior |
| --- | --- |
| Browser loads `/` before `app.js` executes | Inline first-paint surface/theme fallback and linked `/assets/app.css` paint the saved theme (or Clearline light default) immediately with zero FOUC and zero flash. |
| Request for `/assets/app.css/`, `/assets/app.css.map`, `/assets/nested/app.css`, or any unlisted asset path | Server refuses with `404` under the closed static asset allowlist. |
| Post-upgrade inert write gate is active | Server serves the inert HTML notice and refuses `/assets/app.css`, `/assets/app.js`, `/assets/app.js.LEGAL.txt`, and Review assets with `404`. |
| Unreadable or malformed per-user preference store on startup or later read | Canvas renders Clearline light defaults (or last confirmed choice on later failure), warns without overwriting or claiming defaults are saved, and offers read-only `Retry` restoring focus to the originating control. |
| Host supplies partial, translucent, invalid, or contrast-deficient theme variables while `Follow GitHub app theme` is enabled | Missing or invalid host tokens fall back to Clearline for the resolved host tone; translucent tokens composite onto the resolved surface; deficient text (`< 4.5:1`) and interactive stroke/focus (`< 3:1`) pairs receive computed contrast-safe replacements without modifying host variables. |
| Optional Clearline or Strata packs are uninstalled or absent | Baked theme palettes render identically with zero runtime dependency on optional packs. |
| `forced-colors: active` mode or grayscale display | Controls, selection indicators, borders, focus rings, segmented progress bars, pills, and all six inline SVG diagrams remain distinguishable through system colors, borders, typography weight, shapes, line styles, and hatch patterns. |
| Review opened while user selects a dark Canvas theme inside a light host (or vice versa) | Review continues to receive truthful host tone independently of the selected Canvas theme, retains floating 7-tool toolbar positioning and keyboard nudging, and leaves `ui/review/*` untouched. |
| Clean build encounters stale files or a symlinked asset boundary | Build removes stale asset files before writing `app.css`, `app.js`, and `app.js.LEGAL.txt`, and refuses symlinked or non-directory asset boundaries before mutating files. |
| Automated test selectors previously relied on legacy framework class names | Tests migrate to semantic ARIA roles/labels, explicit Canvas data attributes, CSS custom properties, and native `:focus-visible` checks without weakening any behavioral, geometry, focus, contrast, or error-handling assertion. |

## Requirements

### Static stylesheet delivery, build determinism, and bundle budget

- **FR-001:** The Canvas server must serve `/assets/app.css` with `Content-Type: text/css; charset=utf-8` as an exact entry in its closed static asset allowlist, refusing malformed or unlisted asset paths and withholding `/assets/app.css` during the post-upgrade inert write gate.
- **FR-002:** The Canvas HTML shell must load `/assets/app.css` via a same-origin stylesheet link beside its inline first-paint surface and theme fallback, with zero external network references and zero FOUC before application JavaScript executes.
- **FR-003:** The Canvas UI build must emit exactly `app.css`, `app.js`, and `app.js.LEGAL.txt` deterministically across clean runs, remove stale outputs, reject unsafe or symlinked output boundaries, emit zero source maps, and project identical bytes into the generated workspace bundle.
- **FR-004:** The built runtime and third-party legal inventory must contain zero legacy UI framework or runtime CSS-in-JS dependencies, include complete license notices for every npm package contributing bytes to `app.js`, and keep combined deterministic `gzip -9 -n` size of `app.js` + `app.css` at or below `358,400` bytes while materially increasing headroom over the `73`-byte pre-migration margin.

### Owned components, themes, and full `089` parity

- **FR-005:** Every Canvas view must render through owned accessible UI components styled with CSS custom properties and compiled static CSS, using lightweight tree-shaken UI chrome icons while keeping bespoke workflow, status, and DAG SVG visuals inline and preserving Canvas's zero-dependency `PaneSplitter`.
- **FR-006:** The Canvas theme system must compute and apply all baked Clearline (light default), Dude, and Strata light/dark palettes, `Comfortable` and `Compact` densities, `13`-`16` px text scales, `System / host fonts` and `Theme fonts`, and full GitHub-app theme following directly through CSS custom properties without runtime dependency on any legacy UI theme engine or optional installed pack.
- **FR-007:** Every Canvas surface (`Workbench`, five-tab work-item workspace with read-only Kanban `Board`, `Checklist`, `Flow`, and six inline diagrams, eight direct lifecycle actions, email-client `Inbox` and 067 base capture, `Team & knowledge` catalogs, `Settings` including right-pane `Appearance` live preview, `Packs`, `Sources`, `Accounts`, `About`, `Add/import`, and bundle updates, and floating-toolbar `Review`) must preserve strict behavioral, data-contract, API, and visual parity with `.dude/specs/089-dude-canvas-redesign/spec.md` and `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` (plus Option A polish) with zero visual or UX departures and zero edits to `ui/review/*`.
- **FR-008:** Every migrated surface must retain `089`'s flat visual discipline: 1px rules and plane changes, zero gradients, zero backdrop blur, zero decorative pane or row shadows, zero emoji, zero `Why`/`What` Inbox blocks, zero redundant four-box receipt steppers, and zero dead or out-of-scope controls.

### Accessibility, responsive layout, and forced colors

- **FR-009:** Every migrated control, overlay, combobox, menu, tab list, dialog, and live region must satisfy desktop WCAG 2.2 AA accessibility: `>= 4.5:1` normal text contrast, `>= 3:1` large text, essential interactive stroke, and `:focus-visible` indicator contrast, `>= 24x24px` target size, full keyboard operability without single-key global shortcut conflicts, and accurate ARIA names, roles, states, and announcements.
- **FR-010:** Below `1080px`, side panes must fold into single modal drawers with focus trapping, inert background isolation, `Escape` and scrim dismissal, and focus restoration; at `1080px` and wider, docked navigation and context pane splitters must remain pointer- and keyboard-resizable within bounded widths; and all views must reflow without page-wide horizontal scrolling at `1440x900`, `768x900`, `420x800`, `<620px` list width, and `200%` zoom.
- **FR-011:** Native `forced-colors: active` mode must remain legible and operable across every migrated control, selected row, border, focus outline, status pill, progress bar, and inline diagram without relying on color alone.

### Verification, projections, continuity, and documentation

- **FR-012:** Generated workspace projections, SHA-256 asset pins, automated server, build, projection, browser, `t011`, and real installed-host `t012` suites must be updated to verify the migrated stack using semantic accessibility and Canvas data selectors without weakening any behavioral, geometry, focus, contrast, or error-handling assertion.
- **FR-013:** Maintainer documentation (`docs/commands.md`) must reflect the emitted `app.css`, `app.js`, and `app.js.LEGAL.txt` assets and the combined `app.js` + `app.css` `358,400`-byte `gzip -9 -n` budget.
- **FR-014:** Combined cross-feature verification must confirm that `089`'s eight surfaces, `110`'s private `.dude/cache/shadcn/` specialist cache (with zero `.agents/skills/shadcn/` files and clean Git status), and `111`'s migrated component and stylesheet stack operate together cleanly with zero `dude-lint` failures.

## Relevant entities

- **Static stylesheet asset (`/assets/app.css`):** Precompiled, deterministic CSS file served by the Canvas server inside its closed static asset allowlist and projected beside `app.js` and `app.js.LEGAL.txt`.
- **Owned UI component set:** Project-owned accessible component primitives and layout chrome built on headless primitives and styled via semantic CSS custom properties.
- **CSS-variable theme state:** Confirmed per-user appearance preferences (`theme`, `mode`, `density`, `textScale`, `fontSource`, `followAppTheme`, `checkForUpdatesOnSessionStart`) and computed contrast-checked custom properties applied to the document root and body.
- **Preserved Review runtime (`ui/review/*`):** Separately shipped nine-file static Review engine and styles kept byte-identical while hosted inside the migrated Canvas Review chrome.
- **Private shadcn reference cache (`.dude/cache/shadcn/`):** Workspace-local, Git-ignored reference cache managed by `110` so component work stays inside Dude specialist routing.

## Success criteria

- **SC-001:** Clean dual builds emit byte-identical `app.css`, `app.js`, and `app.js.LEGAL.txt` matching generated workspace projections byte-for-byte, with zero source maps, zero legacy UI framework or runtime CSS-in-JS entries in `app.js` or `app.js.LEGAL.txt`, complete verified third-party licenses for every bundled npm package, and combined deterministic `gzip -9 -n` size of `app.js` + `app.css` `<= 358,400` bytes with materially reclaimed headroom over the `73`-byte pre-migration margin.
- **SC-002:** Canvas server tests pass 100%, confirming `/assets/app.css` serves with `text/css; charset=utf-8`, rejects unlisted/malformed paths with `404`, and returns `404` under the post-upgrade inert write gate, while `index.html` links `/assets/app.css` beside the inline first-paint fallback with zero external URLs and zero FOUC.
- **SC-003:** All automated browser and `t011` checks pass 100% (`DUDE_CANVAS_BROWSER_REQUIRED=1`) across all eight `089` Canvas surfaces, all baked themes (Clearline, Dude, Strata light/dark), `followAppTheme` (light/dark/deficient/missing host tokens), `Comfortable`/`Compact` density, `13`-`16` px text scale, `1440`/`768`/`420`/`<620px`/`200%` viewports, `<1080px` modal drawers, docked `PaneSplitter`, keyboard `:focus-visible` indicators, `forced-colors: active` legibility, anti-vibe audits, and preserved floating-toolbar Review with `ui/review/*` byte-identical.
- **SC-004:** Real installed-host verification (`t012`) passes 100% against the live Copilot host, serving the verified `app.css`, `app.js`, and `app.js.LEGAL.txt` assets and completing end-to-end host checks without regressions.
- **SC-005:** Combined cross-feature continuity verification passes 100%: `110`'s private cache status is `ready` under `.dude/cache/shadcn/` with zero `.agents/skills/shadcn/` directory and clean `git status --short` for `.dude/cache/`, pack verification passes, `docs/commands.md` matches the built asset contract, and `dude-lint` finishes with `0` failures.

## Assumptions

- All four open questions in `.dude/ideas/111-canvas-shadcn-migration.md` are resolved by user answers and user-directed adoption of Dude's recommendations; zero unresolved clarifications remain.
- Workbench List 3-level inline treegrid task expansion and Workbench Board flattened task cards stay deferred to a follow-up feature so this migration holds `089` + Option A server and interaction contracts steady as a regression oracle.
- Existing project and bundle guardrails in `.dude/memory/guardrails.md` cover this migration completely; no new project guardrail candidate is introduced.
