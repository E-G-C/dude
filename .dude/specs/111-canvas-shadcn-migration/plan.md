# Implementation Plan: Migrate Dude Canvas Frontend from Fluent UI to shadcn/ui

**Owner:** `.dude/ideas/111-canvas-shadcn-migration.md`
**Spec:** `.dude/specs/111-canvas-shadcn-migration/spec.md`

Replace `@fluentui/react-components`, `@fluentui/react-icons`, `@griffel/*`, `tabster`, and `keyborg` in the Dude Canvas frontend with owned shadcn/ui components built on `@base-ui/react`, `lucide-react` icons, Tailwind CSS v4 compiled to a deterministic static `/assets/app.css`, and a zero-Fluent CSS-variable theme engine in `src/extensions/dude/frontend/theme.js`. Keep all server API contracts, 067 truth/capture rules, 8 direct lifecycle actions, 5-tab `FeatureView`, inline SVG `diagrams.jsx`, zero-dependency `PaneSplitter`, and 9-file `src/extensions/dude/ui/review/*` runtime intact across a clean four-task phased migration.

The specification passed the definition gate before planning began: every requirement is technology-agnostic and testable, every success criterion is measurable, and zero unresolved clarification markers remain. This migration preserves strict visual and UX continuity with `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` (`design_status: approved`) and Option A polish, so no new `work_type: design` mockup gate is triggered. This plan contains no active `ObjectiveRegistry` region.

## Technical Context

**Language/Version**: JavaScript (ES Modules, `@ts-check` JSDoc) and React `19.2.8` JSX on Node.js `>=24`
**Primary Dependencies**: Scoped under `scripts/dude-canvas-ui/package.json`. Runtime dependencies: `react` (`19.2.8`, MIT), `react-dom` (`19.2.8`, MIT), `@base-ui/react` (`1.9.0`, MIT), `lucide-react` (`1.91.0`, ISC), `clsx` (MIT), `tailwind-merge` (MIT), and `marked` (`18.1.0`, MIT). Maintainer devDependencies: `esbuild` (`0.28.2`, MIT) and Tailwind CSS v4 (`tailwindcss` plus `@tailwindcss/node` or `@tailwindcss/cli`, MIT). After `T003` completes, zero `@fluentui/react-components`, `@fluentui/react-icons`, `@griffel/*`, `tabster`, or `keyborg` packages remain in `package.json`, `package-lock.json`, `app.js`, or `app.js.LEGAL.txt`. Zero runtime reads of optional Clearline or Strata packs.
**Storage**: Unchanged from `089`: per-user `$COPILOT_HOME/extensions/dude/artifacts/canvas-preferences.json` (7-key schema), read-only `.dude/` and `.github/` workspace projections, zero new repository state or second task board, and local Git-ignored `.dude/cache/shadcn/` managed by `110`.
**Testing**: `node --test` (`src/extensions/dude/*.test.mjs`, `scripts/dude-canvas-ui/{build,browser,t011-browser}.test.mjs`, `scripts/build-dev.test.mjs`, `scripts/build-release.test.mjs`, `src/skills/dude-work/host-adapter.test.mjs`, `packs/shadcn/setup.test.mjs`), real Chromium CDP (`DUDE_CANVAS_BROWSER_REQUIRED=1`), explicit installed-host `node scripts/dude-canvas-ui/t012-installed-host.mjs`, `node .github/skills/dude-pack-shadcn-setup/setup.mjs status --json`, `node .github/skills/dude-compose/compose.mjs verify`, and `node .github/skills/dude-lint/lint.mjs .`.
**Target Platform**: GitHub Copilot desktop app embedded iframe Canvas (macOS and Windows) backed by the local loopback HTTP server (`127.0.0.1`).
**Project Type**: Embedded desktop-app web extension (Node loopback HTTP server + esbuild browser ESM bundle + deterministic static Tailwind CSS v4 stylesheet + separately served static Review runtime).
**Performance Goals**: Combined deterministic `gzip -9 -n` size of `app.js` + `app.css` `<= 358,400` bytes with materially reclaimed headroom over the `358,327`-byte (`73` B margin) Fluent baseline; zero FOUC on initial paint via `<link rel="stylesheet" href="/assets/app.css" />` paired with server-injected `#dude-canvas-bootstrap` and inline first-paint fallback; bit-identical deterministic dual-build reproducibility.
**Constraints**: Closed static asset allowlist in `src/extensions/dude/lib/canvas-server.mjs`; strict core projection allowlist in `scripts/build-release.mjs` (`ui/assets/**` projects `app.css`, `app.js`, and `app.js.LEGAL.txt` automatically into `.github/extensions/dude/ui/assets/` and `dist/`); install-free and network-free consumer runtime; `src/extensions/dude/ui/review/*` untouched; zero unapproved UX/IA departures from `089` + Option A; full automated browser verification (`DUDE_CANVAS_BROWSER_REQUIRED=1`) and `t012-installed-host.mjs` required before completion.

## Cross-Feature Continuity References

Read-only upstream context relied on by this plan (upstream approvals and historical passing evidence do not substitute for fresh verification of `111`):

- `.dude/specs/089-dude-canvas-redesign/spec.md` (`## Scope And Surfaces`, `## Functional Requirements`, `## Visual Success Criteria`, `## Measurable Success Criteria`) and `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` (approved Phase 1 canonical mockup, `design_status: approved`).
- `.dude/specs/110-shadcn-pack-managed-skill/spec.md` (`## User scenarios`, `## Requirements`, `## Success criteria`) and `.dude/specs/110-shadcn-pack-managed-skill/retrospective.md` (`### Advisory observations for follow-up`, item 1 on `driver.mjs` `.dude/cache/` scanning).

## Chosen Structure

### 1. Static Stylesheet Delivery and Build Pipeline

- **`src/extensions/dude/lib/canvas-server.mjs`:**
  - Add `'/assets/app.css': 'assets/app.css'` to `ASSET_ROUTES` and `'/assets/app.css': 'text/css; charset=utf-8'` to `ASSET_MIME_TYPES` (matching `/review/styles.css`).
  - Existing `gateRefusal` already gates `ASSET_ROUTES`, so `/assets/app.css` automatically returns `404` once the post-upgrade inert write gate activates. Existing active CSP (`frame-src <origin>/review-source/`) permits same-origin `<link rel="stylesheet" href="/assets/app.css" />` without relaxing security boundaries.
- **`src/extensions/dude/ui/index.html`:**
  - Add `<link rel="stylesheet" href="/assets/app.css" />` immediately after the small inline first-paint surface/theme fallback `<style>` block and before `<script type="module" src="/assets/app.js"></script>`. Keep the inline first-paint rules intact so Clearline/Dude/Strata/dark/host-follow background and foreground paint with zero flash before CSS or JS executes, and zero FOUC occurs before `app.js` hydrates.
- **`scripts/dude-canvas-ui/package.json` & `scripts/dude-canvas-ui/build.mjs`:**
  - Add `@base-ui/react` (`1.9.0`, MIT), `lucide-react` (`1.91.0`, ISC), `clsx` (MIT), `tailwind-merge` (MIT), and Tailwind CSS v4 (`tailwindcss` + `@tailwindcss/node` or `@tailwindcss/cli`, MIT) under `scripts/dude-canvas-ui/` (exact pinned versions in `package.json` and `package-lock.json`, keeping zero root `package.json`).
  - Extend `build.mjs` `ALLOWED_OUTPUTS` to `new Set(['app.css', 'app.js', 'app.js.LEGAL.txt'])`.
  - Compile `src/extensions/dude/frontend/styles.css` with Tailwind CSS v4 (scanning `src/extensions/dude/frontend/**/*.{js,jsx,css}`) into minified, deterministic `src/extensions/dude/ui/assets/app.css` with zero source maps and zero variable timestamps, verifying deterministic output across repeated runs.
  - Keep `esbuild` bundling `src/extensions/dude/frontend/app.jsx` -> `src/extensions/dude/ui/assets/app.js` + `app.js.LEGAL.txt` with `metafile: true`, `legalComments: 'linked'`, `minify: true`, `treeShaking: true`, `sourcemap: false`, and `collectBundledPackageLicenses`. Note that `build.mjs` already accepts `ISC` (`lucide-react`) alongside strict MIT-term verification for MIT packages.
  - During `T001`-`T002`, retain the temporary `keyborg` alias and `AUDITED_LICENSE_FALLBACKS` (`@fluentui/react-icons@2.0.339`) only while unmigrated views still import Fluent so the app compiles at every phase. In `T003`, once zero Fluent imports remain, remove `@fluentui/react-components` from `package.json`/`package-lock.json` and delete the `keyborg` alias and `AUDITED_LICENSE_FALLBACKS` from `build.mjs`.
  - `scripts/build-release.mjs` (`isDudeExtensionRuntimeFile`) already includes `ui/assets/**`, so `scripts/build-dev.mjs` and `scripts/build-release.mjs` automatically project `app.css`, `app.js`, and `app.js.LEGAL.txt` without widening the release allowlist.

### 2. Owned shadcn/ui Base UI component layer

Create the owned shadcn/ui foundation under `src/extensions/dude/frontend/` (routing component authoring to `dude-pack-shadcn-specialist`, with CLI execution `allowed` per answered Q4):

- `src/extensions/dude/frontend/components.json`: shadcn/ui Base UI configuration (`base` style/preset, plain JS/JSX `tsx: false`, `rsc: false`, CSS entry `styles.css`, aliases pointing to `./components/ui` and `./lib/utils`).
- `src/extensions/dude/frontend/lib/utils.js`: exports `cn(...inputs)` combining `clsx` and `tailwind-merge`.
- `src/extensions/dude/frontend/styles.css`: Tailwind v4 `@import "tailwindcss";`, `@theme inline` token bindings to Canvas CSS custom properties, base typography/reset rules, flat 1px ruled layout classes (replacing Griffel `styles.js`), `prefers-reduced-motion: reduce`, narrow `@container` rules for Settings message bars, `PaneSplitter`, `ModalDrawer`, Review floating palette geometry (`TOOLS_COLUMN_FLOOR`), and `@media (forced-colors: active)` rules.
- `src/extensions/dude/frontend/components/ui/*.jsx`: owned accessible UI primitives built on `@base-ui/react` and styled with Tailwind and CSS variables, keeping strictly the subset Canvas uses (YAGNI):
  - Core controls: `button.jsx`, `badge.jsx`, `card.jsx`, `input.jsx`, `textarea.jsx`, `field.jsx`, `separator.jsx`, `spinner.jsx`, `notice.jsx` (replacing Fluent `MessageBar`/`MessageBarTitle`/`MessageBarBody`/`MessageBarActions` with semantic `role="status"`/`role="alert"` and stable `data-dude-notice` / `data-dude-notice-title` attributes), `live-announcer.jsx` (replacing Fluent `AriaLiveAnnouncer` / `AnnounceProvider`).
  - Interactive Base UI primitives: `popover.jsx`, `menu.jsx`, `dialog.jsx` (including overlay drawer variant for Review's `Comments and geometry` drawer), `tabs.jsx`, `select.jsx`, `combobox.jsx` (backing `Find work`), `switch.jsx`, `radio-group.jsx`, `accordion.jsx`, `tooltip.jsx`, `toolbar.jsx`.
- Icons: import only needed icons from `lucide-react` (tree-shaken) for standard UI chrome; keep all bespoke workflow, status, hatch, and DAG SVG graphics inline in `diagrams.jsx`, keep zero-dependency `PaneSplitter` intact in `app.jsx`, and keep `src/extensions/dude/ui/review/*` untouched (retaining dynamic `import('/review/engine.mjs')` in `review.jsx`).

### 3. Zero-Fluent CSS-variable theme engine (`src/extensions/dude/frontend/theme.js`)

Refactor `src/extensions/dude/frontend/theme.js` to emit semantic CSS custom properties directly onto `document.documentElement` / `document.body` (consumed by `styles.css` `@theme inline` and owned components), eliminating `@fluentui/react-components` (`webLightTheme`/`webDarkTheme`) completely in `T003`:

- **Preserved contracts (unchanged):**
  - 7-key per-user preference store (`/api/canvas-preferences`, `#dude-canvas-bootstrap`, `setPreferenceChoice`, `retryPreferenceRead`, `rereadPreference`, focus restoration on `Retry`, `useAppearanceSettings`, `useUpdateCheckSetting`).
  - Baked frozen `BAKED_THEMES` palettes for `Clearline` (light default), `Dude`, and `Strata` in both light and dark modes, plus `SYSTEM_FONTS` and `fontStacks()`.
  - Documented host-attribute watcher (`data-theme-tone`, `data-color-mode`, `MutationObserver`, `prefers-color-scheme`) reading only the documented `--background-color-default`, `--border-color-default`, `--text-color-default`, `--text-color-muted`, `--color-focus-outline`, `--color-white`, `--font-sans`, `--font-sans-display`, `--font-mono`, `--font-weight-semibold`, `--text-body-medium`, `--leading-body-medium`, and `--text-code-inline` variables.
  - WCAG 2.2 AA contrast enforcement (`colorReader()`, `replacementFor()`, `4.5:1` text, `3:1` essential interactive strokes and focus rings, `0.02` rounding spare) on both baked palettes and full GitHub-app `followTheme()`.
  - `Comfortable` (`32px` controls, `14px` base) and `Compact` (`28px` controls, `13px` base) density custom properties (`--d-ctrl-h`, `--d-row-h`, `--d-row-py`, `--d-hdr-h`, `--d-pad`, `--d-gap`), `textScale` (`13`-`16` px), `fontSource` (`system` vs `theme`), and `data-dude-*` root attributes plus `color-scheme`.
  - Truthful `hostTone` returned independently for `ReviewWorkspace`.
- **Direct CSS-variable token output:**
  - Emit semantic custom properties (`--dude-bg-canvas`, `--dude-bg-nav`, `--dude-bg-surface`, `--dude-bg-raised`, `--dude-bg-sunken`, `--dude-bg-hover`, `--dude-bg-pressed`, `--dude-bg-selected`, `--dude-bg-disabled`, `--dude-fg-default`, `--dude-fg-muted`, `--dude-fg-subtle`, `--dude-fg-disabled`, `--dude-fg-on-accent`, `--dude-fg-link`, `--dude-border-default`, `--dude-border-muted`, `--dude-border-control`, `--dude-border-control-hover`, `--dude-border-control-pressed`, `--dude-border-disabled`, `--dude-accent-fg`, `--dude-accent-emphasis`, `--dude-accent-emphasis-hover`, `--dude-accent-emphasis-pressed`, `--dude-accent-subtle`, `--dude-focus-ring`, `--dude-focus-inner`, `--dude-success-fg`, `--dude-success-subtle`, `--dude-attention-fg`, `--dude-attention-subtle`, `--dude-danger-fg`, `--dude-danger-subtle`, `--dude-info-fg`, `--dude-info-subtle`, `--dude-shadow-overlay`, `--dude-scrim`, `--dude-radius-sm/md/lg/xl`, `--dude-font-ui`, `--dude-font-display`, `--dude-font-mono`, `--dude-font-weight-semibold`, `--dude-text-100`..`--dude-text-600`, `--dude-leading-100`..`--dude-leading-600`, `--dude-code-inline`, plus density `--d-*`) onto `document.body` (and root where needed for portals and first paint), and support scoped theme overrides for Settings' right-pane `AppearanceLivePreview`.
  - Keep a temporary thin Fluent compatibility shim in `theme.js` during `T001`-`T002` solely so not-yet-migrated views keep compiling; remove the `@fluentui/react-components` import and Fluent shim cleanly in `T003`.

### 4. Phased four-task migration

1. **Phase 1 (`T001`: Server, Tailwind CSS v4, shadcn/ui foundation, and theme engine):**
   - Extend `canvas-server.mjs` and `canvas-server.test.mjs` for `/assets/app.css` (`text/css; charset=utf-8`).
   - Add `<link rel="stylesheet" href="/assets/app.css" />` in `src/extensions/dude/ui/index.html`.
   - Install `@base-ui/react`, `lucide-react`, `clsx`, `tailwind-merge`, and Tailwind CSS v4 in `scripts/dude-canvas-ui/package.json` / `package-lock.json`, and extend `build.mjs` to emit deterministic `app.css`, `app.js`, and `app.js.LEGAL.txt`.
   - Create `components.json`, `lib/utils.js`, `styles.css`, and owned `components/ui/*.jsx` primitives under `src/extensions/dude/frontend/`, and wire CSS-variable theme emission in `theme.js` while keeping existing Fluent views building cleanly.
2. **Phase 2 (`T002`: Migrate primary `089` workspace and work views):**
   - Migrate `app.jsx` (shell, persistent top bar, `Find work` combobox/popover, collapsible `Rail`, `<1080px` `ModalDrawer`, docked `PaneSplitter`, live announcers, `data-dude-canvas-root`), `workbench.jsx` (`List`/`Board`/`Map`, 5 groupings, 067 truth), `feature-view.jsx` (Lifecycle Timeline, unified `Status & Next step`, 5 tabs, 4-column Kanban `Board`/`Checklist`/`Flow`, 8 direct lifecycle actions + confirmations + collapsed prompt disclosure), `needs-you.jsx` (email-client `Inbox` + 067 base capture + `Notice` + `SelectField` + `ResponseStatus`), `diagrams.jsx` (replace single Fluent `Button`/`Person20Regular` while preserving all 6 inline SVG diagrams verbatim in behavior), `markdown.jsx`, and `team-catalog.jsx`.
   - Leave `use-canvas-data.js` HTTP/SSE/data contracts unchanged.
3. **Phase 3 (`T003`: Migrate Settings, maintenance, and Review chrome and remove Fluent completely):**
   - Migrate `settings.jsx` (including right-pane `AppearanceLivePreview` scoped CSS variables, `Appearance`, `Packs`, `Sources`, `Accounts`, `About`), `pack-sources.jsx`, `accounts.jsx`, `about.jsx`, `artifact-import.jsx`, `bundle-upgrade.jsx`, and `review.jsx` chrome (keeping `src/extensions/dude/ui/review/*` untouched and preserving floating draggable 7-tool palette, orientation toggle, corner menu, keyboard nudging, `Source` popover, `Notes and more` popover, and right-side `Comments and geometry` overlay drawer).
   - Delete `src/extensions/dude/frontend/styles.js`.
   - Remove the temporary Fluent compatibility import/exports from `src/extensions/dude/frontend/theme.js`.
   - Remove `@fluentui/react-components` (and all transitive `@fluentui/*`, `@griffel/*`, `tabster`, `keyborg` entries) from `scripts/dude-canvas-ui/package.json` and `scripts/dude-canvas-ui/package-lock.json`, remove the `keyborg` alias and `AUDITED_LICENSE_FALLBACKS` from `scripts/dude-canvas-ui/build.mjs`, and rebuild zero-Fluent `app.css`, `app.js`, and `app.js.LEGAL.txt`.
4. **Phase 4 (`T004`: Projections, test harness parity, hash pins, docs, and combined verification):**
   - Run `node scripts/dude-canvas-ui/build.mjs` and `node scripts/build-dev.mjs` to sync `.github/extensions/dude/**`.
   - Update `scripts/dude-canvas-ui/build.test.mjs`, `scripts/build-dev.test.mjs`, `scripts/build-release.test.mjs`, `src/skills/dude-work/host-adapter.test.mjs`, `scripts/dude-canvas-ui/browser.test.mjs`, `scripts/dude-canvas-ui/t011-browser.test.mjs`, `scripts/dude-canvas-ui/t012-installed-host.mjs`, and `docs/commands.md`.
   - Update all five `app.js` SHA-256 hash pins (`scripts/build-dev.test.mjs`, `scripts/dude-canvas-ui/build.test.mjs`, `scripts/dude-canvas-ui/browser.test.mjs`, `scripts/dude-canvas-ui/t011-browser.test.mjs`, `scripts/dude-canvas-ui/t012-installed-host.mjs`), verify `app.css` parity/determinism, and enforce combined `app.js` + `app.css` deterministic `gzip -9 -n <= 358,400` bytes.
   - Run the complete automated verification suite (`DUDE_CANVAS_BROWSER_REQUIRED=1`), real installed-host `t012-installed-host.mjs`, Cross-Feature Continuity combined check (`089` + `110` + `111`), and `dude-lint` (`0` failures).

## Operational Notes and Test-Selector Migration Rules

### Coordinator Prerequisite Before `T001`

Before dispatching `dude-pack-shadcn-specialist` for `T001`, the coordinator should record the single `shadcn/ui components:` decision entry in `.dude/memory/decisions.md` per `.github/skills/dude-pack-shadcn-setup/SKILL.md` (`scopes \`src/extensions/dude/frontend\``, `shadcn CLI through the project package runner: allowed`, matching answered Q4).

### `driver.mjs` `.dude/cache/` Hygiene (from `110` Retrospective)

`scanWorkspace()` in `src/skills/dude-work/driver.mjs` skips `.git` and `node_modules` but hashes `.dude/cache/`. When `dude-pack-shadcn-specialist` executes `node .github/skills/dude-pack-shadcn-setup/setup.mjs ensure --json` on startup, creating `.dude/cache/shadcn/` or updating `lastCheckedAt` in `.dude/cache/shadcn-meta.json` inside an attempt will trip `driver.mjs diff` as an unauthorized write. Before running `driver.mjs snapshot` for each attempt in `111`, run `node .github/skills/dude-pack-shadcn-setup/setup.mjs ensure --json` so the cache is warm inside its 15-minute TTL and the specialist's startup check returns a zero-write `refresh: "cached-ttl"` hit.

### Migrating `.fui-*` Selectors in Browser and Installed-Host Suites

`scripts/dude-canvas-ui/browser.test.mjs`, `t011-browser.test.mjs`, and `t012-installed-host.mjs` currently query `.fui-FluentProvider`, `.fui-PopoverSurface`, `.fui-MessageBar`, `.fui-MessageBarTitle`, `.fui-MessageBarBody`, `.fui-Text`, `data-fui-option-value`, `data-fui-focus-visible`, `window.__keyborg`, and `FLUENT_PACKAGE_ROOT` / `FluentSystemIcons-Regular.woff`. When updating these suites in `T004`:

- Replace `.fui-*` class selectors with semantic ARIA roles/labels (`[role="dialog"]`, `[role="alert"]`, `[role="status"]`, `[aria-label="Notes and more"]`) and stable Canvas data attributes (`[data-dude-canvas-root]`, `[data-dude-notice]`, `[data-dude-notice-title]`, `[data-dude-notice-body]`).
- Replace Keyborg / `data-fui-focus-visible` checks with real Chromium `:focus-visible` (`element.matches(':focus-visible')`) plus computed outline width, style, and WCAG `3:1` focus-ring contrast assertions.
- Replace Fluent token custom-property lookups (`--colorNeutralBackground1`, `--colorNeutralForeground1`) with the migrated semantic CSS variables (`--dude-bg-surface`, `--dude-fg-default`, plus computed `backgroundColor` and `color`).
- Never weaken, skip, or delete any behavioral, geometry, focus, contrast, reflow, forced-colors, Review, or error-handling assertion.

## Guardrail Checks

- **YAGNI / keep it simple:** Only the shadcn/ui components used by Canvas are authored; server APIs, projection schemas, and deferred Workbench IA (`3-level treegrid`, flattened task cards) stay untouched.
- **Core stays runtime-independent of optional packs:** Clearline, Dude, and Strata palettes remain baked in `theme.js`; zero runtime reads from `.github/skills/dude-pack-*` or `.dude/cache/shadcn/`.
- **Mandatory UI mockup approval:** Visual and IA continuity stays bound to `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` (`design_status: approved`) with zero unapproved departures.
- **UI verification handoff:** Full automated Chromium CDP (`browser.test.mjs`, `t011-browser.test.mjs` with `DUDE_CANVAS_BROWSER_REQUIRED=1`) and live installed-host (`t012-installed-host.mjs`) runs complete before closure.
- **Deterministic scripts and pack lifecycle rules:** All generated bundles and projections are rebuilt deterministically through `scripts/dude-canvas-ui/build.mjs` and `scripts/build-dev.mjs`; zero hand-edits to `.github/` mirrors or `packs/`.
- **No new project guardrail candidates:** Existing guardrails in `.dude/memory/guardrails.md` cover every requirement.

## Complexity Notes

- Keeping a brief temporary Fluent compatibility layer in `theme.js` and `build.mjs` across `T001`-`T002` and removing it completely in `T003` is justified so every intermediate phase builds cleanly and splits the 16 frontend modules into reviewable, bounded slices rather than one monolithic edit.
- Pre-warming `.dude/cache/shadcn/` before `driver.mjs snapshot` avoids modifying `src/skills/dude-work/driver.mjs` (which is out of scope for `111`).
