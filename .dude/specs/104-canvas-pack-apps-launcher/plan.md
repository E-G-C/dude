# Implementation Plan: Pack Apps Launcher UI

**Feature**: `104-canvas-pack-apps-launcher`
**Specification**: `.dude/specs/104-canvas-pack-apps-launcher/spec.md`
**Owner Ledger**: `.dude/ideas/104-canvas-pack-apps-launcher.md`
**Design Gate**: `work_type: design`, `design_status: exploring` (reopened for Round 7 mockup update; Round 6 preserved under `design/variants/round-6/pack-apps-launcher-r6.html` alongside Rounds 1-5), `preview_path: .dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html`. Explicit user approval (`design_status: approved`) of the Round 7 canonical mockup is mandatory before claiming `T001` or editing any product UI source file.

## Technical Context

**Language/Version**: JavaScript (ESM + React JSX with `// @ts-check` JSDoc on runtime modules), CSS (Tailwind CSS v4), Node.js >= 24.
**Primary Dependencies**: Owned shadcn/ui Base UI primitives under `src/extensions/dude/frontend/components/ui/` (`@base-ui/react`, `lucide-react`, React, Tailwind CSS v4 already pinned in `scripts/dude-canvas-ui/package.json`, including already-bundled `components/ui/checkbox.jsx`, `tabs.jsx`, `badge.jsx`, `notice.jsx`, `button.jsx`, `input.jsx`); zero new npm dependencies; Node built-ins only (`node:*`) for engine profile, Compose, pack-apps discovery, pack-action child, bridge, pack, and test harnesses.
**Storage**: Filesystem artifacts only. Optional canonical `exclude_apps?: true` boolean on `ProfileEntry` inside `.dude/metadata/profile.md` (omitted when apps are included so existing profiles remain byte-for-byte identical). Authoritative Prose Polisher source lives under `packs/writing/apps/dude-pack-writing-prose-polisher/` with additive `provides.apps` in `packs/writing/pack.md`. No new persistent state file, cache, database, or edit to this repository's `.dude/metadata/profile.md`.
**Testing**: `node --test` (`profile.test.mjs`, `pack-manifest.test.mjs`, `compose.test.mjs`, `pack-app-bridge.test.mjs`, `pack-apps.test.mjs`, `pack-app.test.mjs`, isolated `canvas-server.test.mjs`, `build.test.mjs`, `build-dev.test.mjs`, `build-release.test.mjs`, `current-format-contract.test.mjs`, Chromium CDP `browser.test.mjs` and `t011-browser.test.mjs`), deterministic dual `node scripts/dude-canvas-ui/build.mjs`, `node scripts/build-dev.mjs`, `node .github/skills/dude-compose/compose.mjs verify --root .`, and `node .github/skills/dude-lint/lint.mjs .`.
**Target Platform**: macOS, Linux, and Windows (Node.js >= 24) plus Chromium/WebView hosts loading Dude Canvas over loopback `127.0.0.1`.
**Project Type**: Engine profile & Compose CLI (`src/skills/dude-engine/lib/profile.mjs`, `src/skills/dude-compose/`), Canvas pack-apps & pack-action backend (`src/extensions/dude/lib/{pack-apps,packs,pack-action,canvas-server}.mjs`), Canvas frontend UI (`src/extensions/dude/frontend/`, routed to `dude-pack-shadcn-specialist` per `.dude/memory/decisions.md`), pure browser+Node bridge module (`src/extensions/dude/lib/pack-app-bridge.mjs`), and optional capability-pack mini-app (`packs/writing/apps/dude-pack-writing-prose-polisher/`).
**Performance Goals**: Combined deterministic `gzip -9 -n` of `app.js + app.css <= 358,400` B (unchanged hard ceiling; `10,663` B macOS headroom after Feature `113`), zero bridge validator bytes bundled into `app.js` (runtime dynamic import matching `review.jsx`), zero Prose Polisher bytes bundled into `app.js`, single shared `PackActionDialog` reused across `Apps` and `Settings > Packs` (avoiding duplicated dialog code and reusing already-bundled `components/ui/checkbox.jsx` and `tabs.jsx`), and deterministic bit-identical dual builds.
**Constraints**: Preserve `100%` of Feature `103`'s unit and E2E tests (including zero-`packs/` workspaces and `pack-apps.mjs`'s zero-dependency static test against `dude-compose`/`pack-sources`/`catalog-reader`/literal `'packs'`), keep `readPackAppAsset` and `verifyPackAppInvocation` strictly bound to installed apps in `profile.md` + `.github/apps/`, preserve core standalone independence (local catalog read is strictly optional read-only and returns `available: []` when absent, with zero network fetches), single-pack isolation (Prose Polisher routes strictly to `writing`-pack skills), mandatory Round 7 UI mockup approval before UI source edits, zero new HTTP routes (reuse `GET /api/pack-apps` and `POST /api/packs/action`), zero breaking changes to non-app pack profile bytes or preview JSON shapes, zero raw hex/rgb/hsl in CSS `border` rules and zero gradients/blur in `styles.css` (`build.test.mjs` assertions), untouched `src/extensions/dude/ui/review/*`, and untouched `.dude/metadata/profile.md`.

## Cross-Feature Prerequisite Context

Read-only completed prerequisite packages supplied by `ship-plan` `skipped`:

1. **`.dude/specs/089-dude-canvas-redesign/spec.md`** (`## Scope And Surfaces`, `## Brand Fit`):
   - Three-pane shell in `src/extensions/dude/frontend/app.jsx` (`Rail`, `<main id="dude-main">`, `<aside id="dude-context-pane">`, `<ModalDrawer>` below `1080px` via `DOCKED = '(min-width: 1080px)'`).
   - Multi-theme CSS-variable engine in `src/extensions/dude/frontend/theme.js` (`useCanvasTheme()` returning `{ variables, hostTone, tone, density, followed }`) and `src/extensions/dude/frontend/styles.css`.
2. **`.dude/specs/103-pack-mini-app-contract/spec.md`**, **`plan.md`**, and **`retrospective.md`**:
   - Authoritative `app.json` v1 schema, single-pack route ownership, and plain UTF-8 text file-drop allowlist (`src/skills/dude-engine/lib/pack-app.mjs`).
   - Shipped Canvas runtime routes (`src/extensions/dude/lib/canvas-server.mjs`, `pack-apps.mjs`, `needs-you.mjs`):
     - `GET /api/pack-apps` -> `{ coverage, profileRevision, items, invalid }` (extended additively in `104` with read-only `available` and `catalogCoverage`, while `readInstalledPackApps` stays unchanged for `103` unit tests)
     - `GET /pack-app/<pack>/<app-id>/<asset>` -> static assets strictly for installed apps with offline sandbox CSP (`sandbox allow-scripts; default-src 'none'; script-src ${origin}/pack-app/${pack}/${appId}/ ${origin}/pack-app-bridge/bridge.mjs; ...`)
     - `GET /pack-app-bridge/bridge.mjs` -> read-only pure ESM bridge module (`Access-Control-Allow-Origin: *`, `Origin: null` allowed)
     - `POST /api/pack-apps/invoke` -> same-origin, write-gated, server-validated coordinator prompt strictly for installed apps returning `{ status, receiptId, pack, appId, appRevision, routes, mode, promptSummary, applied: false, reason }`
   - Downstream handoff items from `103/retrospective.md` directly addressed here:
     1. Cache frozen `init` envelope in `createPackAppClient` for late `onInit` subscribers and register `pendingInvokes` before `postToParent`.
     2. Add `apps: ['App', '']` to `ITEM_KINDS` in `src/extensions/dude/frontend/settings.jsx`.

## Architecture Overview

```text
Authoritative pack source
  packs/writing/pack.md                                       (additive provides.apps)
  packs/writing/apps/dude-pack-writing-prose-polisher/
    app.json + index.html + styles.css + app.mjs              (0 B inside Canvas app.js)
        |
        | profile.mjs (optional exclude_apps?: true)
        | compose.mjs
        |   add <pack> [--no-apps] [--dry-run]                -> installs pack (skills/agents only with --no-apps)
        |   refresh <pack> [--dry-run]                        -> preserves exclude_apps: true automatically
        |   add-app <pack> [--dry-run]                        -> copies ONLY .github/apps/dude-pack-<pack>-* (0 non-app edits)
        |   remove-app <pack> [--dry-run]                     -> deletes ONLY .github/apps/dude-pack-<pack>-* (0 non-app edits)
        |   remove / verify                                   -> unchanged
        v
Canvas Pack-Apps Discovery & Pack-Action Backend (zero new HTTP routes)
  pack-apps.mjs       --> readInstalledPackApps (exact 103 4-key contract preserved)
                      --> readPackApps = installed + additive local read-only `available` & `catalogCoverage`
                          (uses pack-catalog.mjs + pack-manifest.mjs; zero network; returns available:[] if absent)
                      --> readPackAppAsset & verifyPackAppInvocation strictly installed-only (404 on available apps)
  canvas-server.mjs   --> GET /api/pack-apps calls readPackApps
                      --> parseActionBody adds 'add-app' | 'remove-app'; optional boolean includeApps on 'install' only
  packs.mjs           --> runPackAction supports 5 closed ops, pins 'add-app' like 'refresh', binds install includeApps
  pack-action.mjs     --> dispatches cmdPreviewAddApp/cmdAddApp & cmdPreviewRemoveApp/cmdRemoveApp + install includeApps
        v
Canvas Frontend (src/extensions/dude/frontend/, routed to dude-pack-shadcn-specialist)
  use-canvas-data.js  --> GET /api/pack-apps (items + available + catalogCoverage; refreshed after every packAction apply)
                      --> POST /api/pack-apps/invoke (locked, zero-retry, zero-replay)
                      --> POST /api/packs/action (single closed route for all 5 operations)
  app.jsx             --> Collapsible Rail section "Apps" listing INSTALLED apps only (one-click launch)
                      --> Find work integration (installed + available "App" entries)
                      --> Center #dude-panel-apps + Right pane AppsInspector / ModalDrawer + View pack deep-link
  apps.jsx            --> LaunchOS flat searchable grid with 2-state Installed | Available switch (default: Installed)
                      --> Searchable topics (category + keywords) with zero toolbar category/tag chips + non-color badges
                      --> Single-click Available tile -> select + open add-app/install (focus return, dblclick + backdrop detail>=2 guards);
                          Installed tile click stays selection-only (dblclick or Enter/Space launches);
                          2D roving tabindex arrow keys never open a modal; layered Escape (close open app -> clear search query)
                      --> 3-state AppsInspector (+ Topics row): Installed (Open app, Remove app, View pack),
                          Available+packInstalled (Install app), Available+packNotInstalled (Install pack)
                      --> Closes <1080px right ModalDrawer before opening shared PackActionDialog (single aria-modal)
                      --> Switches to Installed with newly installed app selected after add-app / install (with app)
                      --> PackAppHost: <iframe sandbox="allow-scripts" src={app.framePath}> + dynamic bridge import
                          (distinct app-only vs full-pack removal notice)
  settings.jsx        --> ITEM_KINDS.apps = ['App', '']
                      --> Exports shared PackActionDialog (5 ops; Checkbox ONLY on 'install' for mixed packs;
                          explicit 0-files-overwritten info bar on 'add-app'/'remove-app'; zero checkbox on refresh/remove)
                      --> Installed pack card actions: Install app (when app available) or Open app + Remove app
                          (when app installed and non-app files exist) alongside Refresh pack & Remove pack
  styles.css          --> Flat 1px launcher, status tabs/badges, inspector, iframe host, forced-colors rules
```

## Detailed Design

### 0. Mandatory Pre-Work Design Gate — Round 7 Update (`design/pack-apps-launcher.html`)

Before claiming `T001` or editing any UI source file:

- Preserve the Round 6 canonical file (`189,987` B, `sha256:e26925ce2fc9f7fbadf15bb1d3b7cb7856639234760fb62a8f58cd1ab2a964f1`) untouched at `.dude/specs/104-canvas-pack-apps-launcher/design/variants/round-6/pack-apps-launcher-r6.html` beside Rounds 1-5 (`round-1/` through `round-5/`).
- Update canonical `.dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html` inside `089`'s flat three-pane shell (standalone offline file, zero external URLs, demo scenario switcher placed outside `.app` inside `.mockstrip` per `.dude/memory/lessons.md`) to cover every visual and interactive state:
  1. **`Apps` catalog view following pack philosophy (Round 7 single-click `Available` tile install + simplified toolbar)**: Left rail `Apps` section listing installed apps only (collapsible, zero child rows when none installed); center `Apps` grid with a strictly two-option `Installed` | `Available` status switch defaulting to `Installed` (zero `All` option), live search across app name, owning pack, description, declared routes, and searchable topics (`category` + `keywords`) with zero toolbar category/tag filter chips (preventing toolbar overflow at 20+ apps/topics), non-color `Installed` vs `Available` status badges on tiles, single-click on an `Available` tile selecting it and immediately opening the same install confirmation dialog as the right-pane primary button (`Install app` / `add-app` when the owning pack is installed, or `Install pack` / `install` when uninstalled) with focus returning to that tile on Cancel/`Escape` (plus double-click guard and backdrop `event.detail >= 2` guard so accidental double-click neither double-opens nor dismisses the dialog), single-click on an `Installed` tile staying selection-only (double-click or `Enter`/`Space` launches it), 2D roving-tabindex arrow navigation (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End`) moving focus and updating `AppsInspector` without opening a modal (`Enter`/`Space` opens the install dialog on `Available` tiles), layered `Escape` (`close open app` -> `clear search query`), default `Installed` empty state with `Show available apps` button when locally available apps exist, and automatic switch to `Installed` after `add-app` or `install` (with mini-app included).
  2. **Three-state right-pane `AppsInspector` (with `Topics` row and single-modal compact handoff)**: Displays a read-only `Topics` row listing deduplicated `category` + `keywords` alongside `Provided by pack`, `Routes through`, `Accepts`, `Modes`, and `Output`, and closes the `<1080px` right `ModalDrawer` before mounting `PackActionDialog` so only one `aria-modal="true"` dialog exists at a time:
     - `Installed` (`Prose Polisher` installed): `Open app`, `Remove app` (opens explicit non-overwriting `Remove app from writing` dialog), `View pack`.
     - `Available` with pack installed (`writing` installed skills-only): `Provided by pack: writing (installed · app not installed)` and primary `Install app` (opens explicit non-overwriting `Install app for writing` dialog showing ONLY `.github/apps/dude-pack-writing-prose-polisher` added and stating `0` skills/agents/instructions/prompts overwritten).
     - `Available` with pack not installed (`writing` not installed): `Provided by pack: writing (not installed)` and primary `Install pack` (opens `Install writing` dialog with `Include pack mini-app: Prose Polisher` checkbox checked by default).
  3. **`Settings > Packs` card actions and dialogs**: Installed `writing` (skills-only) card showing `Install app`, `Refresh pack`, and `Remove pack`; installed `writing` (with app) card showing `Open app`, `Remove app`, `Refresh pack`, and `Remove pack`; `Install writing` dialog with live-repreviewing optional mini-app checkbox; `Refresh writing`, `Remove writing`, and non-app pack dialogs showing zero mini-app checkbox.
  4. **Zero-app / zero-catalog empty state, partial-coverage diagnostic notice, distinct app-only vs full-pack open-app removal notices, and open `writing`-pack Prose Polisher screen** (`.md`/`.markdown`/`.txt` dropzone and picker omitting `.docx`, local sample drafts, focus note, `full`/`plain`/`tropes` radios, truthful Dude delivery receipt and session-guard states, side-by-side Before/After line `diff` with `Copy` and `Download`).
- Verify across Clearline/Dude/Strata light and dark, `Follow GitHub app theme`, `1440x900`, `768x900` modal drawers (including single `aria-modal="true"` when opening `PackActionDialog` from the right drawer), `420x800`/`360x900`, `200%` zoom, and `forced-colors: active`; pass independent Reviewer acceptance; and obtain explicit user Round 7 approval recording `design_status: approved` and updated `approved_direction:` in `spec.md` via Canvas Review.

### 1. Explicit App-Only Compose Transactions, Additive Available-App Discovery & Canvas Pack-Action Backend

Keep the design minimal, strictly transactional, and `100%` compatible with Feature `103` and existing Compose/Canvas tests:

- **Canonical profile (`src/skills/dude-engine/lib/profile.mjs`)**:
  - Extend `ProfileEntry` typedef to `{ files: string[], source: ProfileSource, exclude_apps?: true }`, matching the exact literal-`true`-or-absent convention used by `source.custom`.
  - In `validateCanonicalProfile`:
    - If `'exclude_apps' in rawEntry && rawEntry.exclude_apps !== true`, throw `profile.md installed.${name}.exclude_apps must be true, or absent when pack apps are included`.
    - Compute `const excludeApps = rawEntry.exclude_apps === true;` and validate `hasExactFields(rawEntry, ['files', 'source', ...(excludeApps ? ['exclude_apps'] : [])])`.
    - Enforce consistency: if `excludeApps && files.some((relPath) => relPath.startsWith('.github/apps/'))`, throw `profile.md installed.${name} cannot set exclude_apps while recording .github/apps/ files`.
    - Return `{ files, source: validateCanonicalSource(rawEntry.source, name), ...(excludeApps ? { exclude_apps: true } : {}) }`.
  - In `serializeProfileDocument`: emit `exclude_apps: true` only when `entry.exclude_apps === true`, keeping profiles installed with apps byte-for-byte identical. `src/skills/dude-lint/lint.mjs` and `src/skills/dude-bundle-upgrade/upgrade.mjs` automatically preserve `exclude_apps: true` with zero edits.
- **Compose CLI & programmatic API (`src/skills/dude-compose/compose.mjs`, `src/skills/dude-compose/SKILL.md`)**:
  - `parseArgs`, `CATALOG_COMMANDS`, and `HELP`:
    - Add `--no-apps` supported on `add` only (including `add --dry-run`; usage error exit `1` on any other command).
    - Add `add-app` and `remove-app` commands, both supporting `--dry-run`, `--json`, and `--root`.
    - Add `'add-app'` to `CATALOG_COMMANDS` (`['list', 'add', 'refresh', 'add-app', 'verify']`, updating the exact expected usage-error string in `src/skills/dude-compose/compose.test.mjs:5368-5369` for `status`/`remove` with `--packs-path`), so `add-app` supports `--source`/`--ref`/`--packs-path`/`--library`/`--no-fetch` identically to `refresh`. `remove-app` reads only `.dude/metadata/profile.md` (matching `remove`; accepts standard flags without fetching or touching catalogs).
    - Extend `dryRun` allowlist to `['add', 'remove', 'refresh', 'add-app', 'remove-app']`.
  - `stageResolvedPack` and `stagePackFromSource`:
    - Accept `includeApps = true` and `appsOnly = false`.
    - Always validate `pack.md`, `provides.apps` <-> `apps/` parity, namespace ownership, `validatePackAppDirectory`, and pack-owned routes inside the pack source even when `includeApps === false`.
    - Collect `availableApps` (`{ dirName: string, name: string }[]`, sorted by `dirName`, reusing `validated.manifest.name` at zero extra I/O).
    - When `appsOnly === true`: filter strictly to `artifact.kind === 'apps'` (skipping agent parsing/rendering and non-app copying altogether); refuse if zero apps exist (`pack "${name}" declares no mini-app(s)`).
    - When `!appsOnly`: filter `const artifactsToStage = includeApps ? artifacts : artifacts.filter((artifact) => artifact.kind !== 'apps');` and refuse before creating `stageRoot` if `!includeApps && artifactsToStage.length === 0` (`pack "${name}" ships only mini-app(s); excluding apps leaves no installable artifacts`).
  - `prepareAdd`, `cmdAdd`, `cmdPreviewAdd`:
    - Accept `includeApps = true` (set to `false` by CLI `--no-apps`).
    - `cmdAdd` writes `{ files, source: sourceIdentity, ...(includeApps ? {} : { exclude_apps: true }) }` through the existing transactional backup/rollback path.
    - `cmdPreviewAdd` returns `{ items, files, source, conflicts, tools, ...(availableApps.length > 0 ? { availableApps, includeApps } : {}) }`. Omitting `availableApps`/`includeApps` for zero-app packs preserves strict `assert.deepEqual` in `compose.test.mjs:4754`.
  - `prepareRefresh`, `cmdRefresh`, `cmdPreviewRefresh`:
    - Resolve `const effectiveIncludeApps = entry.exclude_apps !== true;` and pass `includeApps: effectiveIncludeApps` to `stagePackFromSource`.
    - Write `{ files: newFiles, source: sourceIdentity, ...(effectiveIncludeApps ? {} : { exclude_apps: true }) }` into `nextProfile.installed[name]`, preserving `exclude_apps: true` automatically across plain refreshes without changing `cmdPreviewRefresh`'s exact return shape (`compose.test.mjs:4152`).
  - **New `prepareAddApp`, `cmdPreviewAddApp`, `cmdAddApp` (exported from `compose.mjs`)**:
    - Requires valid pack name, safe `WORKSPACE_PATHS.PROFILE`, `selectPacksPath(root, packsPath)`, and existing `entry = profile.installed[name]` (refusing uninstalled packs before staging).
    - Verifies every recorded file in `entry.files` still resolves safely via `resolveProfileArtifact`.
    - Resolves pack source with the exact same rule as `prepareRefresh` (explicit `source` if given, else `recordedCustomRead(entry.source, ...)` when `entry.source.custom === true`, else built-in local catalog / upstream when `fetch`).
    - Stages ONLY `apps` artifacts (`appsOnly: true`) via `stagePackFromSource`, validating `pack.md` `provides.apps` parity and `validatePackAppDirectory`.
    - Filters to app destinations not already in `entry.files`: if every declared app is already in `entry.files`, flags `alreadyInstalled: true` (`cmdPreviewAddApp` refuses as already installed; `cmdAddApp` returns `{ addedApp: name, files: [], alreadyInstalled: true }`).
    - **Live route preflight**: for every declared route in each staged app's `validated.manifest.routes`, verifies that every pack-owned route (`route.name.startsWith('dude-pack-' + name + '-')`) already exists LIVE as a regular non-symlink file at `.github/skills/<route.name>/SKILL.md` or `.github/agents/<route.name>.agent.md` (no symlinks in ancestor chain) and is owned in `entry.files`. Refuses before writing if any pack-owned route is missing live on disk.
    - Checks destination conflicts against other packs in `profile.installed` and existing paths on disk (no `--force` overwrite on apps).
    - `cmdPreviewAddApp` returns `{ items: stagedNew.map(app => ({ kind: 'App', name: app.artifact.name })), files: addedFiles, source: sourceIdentity, conflicts: conflicts.map(c => c.relPath) }` without writing.
    - `cmdAddApp` supports optional async `beforeWrite` gate, re-verifies `profileUnchanged` and `resolveProfileArtifact`, copies **ONLY** `.github/apps/dude-pack-<pack>-*` into `.github/apps/`, appends `addedFiles` into `nextProfile.installed[name].files` (sorted), preserves `entry.source` untouched, omits `exclude_apps`, and rolls back copied app directories + empty created `.github/apps` + prior profile bytes on any caught failure. Every `.github/skills/*`, `.github/agents/*`, `.github/instructions/*`, and `.github/prompts/*` file is never opened for write and stays byte-for-byte identical.
  - **New `prepareRemoveApp`, `cmdPreviewRemoveApp`, `cmdRemoveApp` (exported from `compose.mjs`)**:
    - Requires valid pack name, safe `WORKSPACE_PATHS.PROFILE`, and existing `entry = profile.installed[name]` (reads no catalog, makes no network fetch).
    - Partitions `entry.files` into `appFiles` (`.github/apps/...`) and `nonAppFiles`.
    - Refuses before writes if `appFiles.length === 0` (`pack "${name}" has no installed mini-app(s)`) or if `nonAppFiles.length === 0` (`pack "${name}" ships only mini-app(s); use "remove" to uninstall the pack`).
    - Resolves every `appFile` through `resolveProfileArtifact` (symlink-safe).
    - `cmdPreviewRemoveApp` returns `{ files: appFiles }`.
    - `cmdRemoveApp` re-verifies `profileUnchanged`, builds `nextProfile.installed[name] = { files: nonAppFiles, source: entry.source, exclude_apps: true }`, backs up every present `.github/apps/dude-pack-<pack>-*` directory before deleting any, deletes **ONLY** those app directories, writes `nextProfileBody`, and restores backed-up app directories + prior profile bytes on any caught failure. Every `.github/skills/*`, `.github/agents/*`, `.github/instructions/*`, and `.github/prompts/*` file stays byte-for-byte identical.
  - `cmdVerify`: unchanged (`includeApps = true` so full pack + mini-app linting and leftover checks stay enforced).
  - Update `src/skills/dude-compose/SKILL.md` for `add --no-apps`, `add-app`, `remove-app`, `refresh` preserving `exclude_apps`, preview shapes, and canonical `exclude_apps: true`.
- **Additive Available-App Discovery (`src/extensions/dude/lib/pack-apps.mjs`)**:
  - **Keep `readInstalledPackApps(root, signal)` 100% unchanged** in signature and exact frozen 4-key return shape `{ coverage, profileRevision, items, invalid }` (so `pack-apps.test.mjs:219` passes verbatim!).
  - **Preserve zero-dependency static guard (`pack-apps.test.mjs:205`)**: import only `readProjectPacksPath, resolvePackCatalog` from `../../../skills/dude-engine/lib/pack-catalog.mjs` and `parsePackApps` from `../../../skills/dude-engine/lib/pack-manifest.mjs`. Do NOT import `dude-compose`, `pack-sources`, or `catalog-reader`, and do NOT write a literal `'packs'` string anywhere in `pack-apps.mjs` (`pack-catalog.mjs` owns `DEFAULT_PACKS_PATH`).
  - **Export `readPackApps(root, signal)`**:
    - Calls internal profile + installed reader once (producing exact `103` `{ coverage, profileRevision, items, invalid }`) and tracks `installedKeys = new Set([...items, ...invalid].map(a => a.key))`.
    - Discovers read-only `available: AvailablePackAppItem[]` strictly from readable local filesystem sources with zero network fetches, zero child processes, and `O_NOFOLLOW`/non-symlink safety:
      1. Resolve local catalog directory via `readProjectPacksPath(root)` + `resolvePackCatalog(root, packsPath)`. If manifest `packs_path` is unreadable/invalid/symlinked, set `catalogCoverage = { state: 'unavailable', reason: 'catalog_unavailable', message }` and skip local-catalog scanning without breaking installed `items`. If the local catalog directory is absent (`ENOENT`), treat it cleanly as empty (zero errors!).
      2. **Source (a) — already-installed packs whose app is not installed**: for each installed pack `[packName, entry]` in sorted order, inspect its safe local source if available: for `entry.source.type === 'local' && entry.source.custom === true`, inspect `entry.source.location` (supporting single-pack layout `<location>/pack.md` or catalog layout `<location>/<packName>/pack.md`); otherwise inspect `<localCatalogDir>/<packName>` when `localCatalogDir` exists (falling back to local `entry.source.location` if local and readable). Parse `parsePackApps(manifest)` from `<packDir>/pack.md`, validate each declared `<packDir>/apps/<dirName>` via `validatePackAppDirectory(appDirAbs, packName, dirName)` and pack-owned route membership inside `<packDir>`, skip keys already in `installedKeys`, and emit an `AvailablePackAppItem` with `packInstalled: true`.
      3. **Source (b) — uninstalled packs in the local catalog folder**: when `localCatalogDir` exists and is a non-symlink directory, scan direct non-symlink subdirectories matching `PACK_NAME_RE` not present in `profile.installed`. Read `<packDir>/pack.md` via `O_NOFOLLOW` bounded read, skip immediately if `parsePackApps(manifest).length === 0`, validate each declared `<packDir>/apps/<dirName>` via `validatePackAppDirectory` and pack-owned route membership inside `<packDir>`, skip keys already seen, and emit an `AvailablePackAppItem` with `packInstalled: false`.
    - Each `AvailablePackAppItem` contains `{ key, dirName, id, pack, name, category, icon, description, keywords, accepts, routes, capabilities, modes, packInstalled, status: 'available' }` — **NO `framePath`**.
    - Sort `available` deterministically by `(pack, id)` and compute `catalogCoverage` (`{ state: 'current' | 'empty' | 'unavailable', reason, message }`).
    - Return deep-frozen `{ coverage, profileRevision, items, invalid, available, catalogCoverage }`. When no local catalog/source exists, returns `available: []` and `catalogCoverage: { state: 'empty', reason: null, message: null }` cleanly.
  - **Keep `readPackAppAsset` and `verifyPackAppInvocation` 100% unchanged and strictly installed-only**: an uninstalled available app always returns `404 not_found` on `/pack-app/<pack>/<app-id>/*` and `POST /api/pack-apps/invoke`.
- **Canvas Pack Action & Pack-Apps Server Wiring (`src/extensions/dude/lib/{canvas-server,packs,pack-action}.mjs`)**:
  - Reuse `GET /api/pack-apps` and `POST /api/packs/action` (zero new HTTP routes):
    - **`canvas-server.mjs`**:
      - `GET /api/pack-apps` calls `readPackApps(root, ...)` instead of `readInstalledPackApps(root, ...)` (updating the single 4-key `assert.deepEqual` at `src/extensions/dude/canvas-server.test.mjs:16006` to include the additive empty `available: []` and `catalogCoverage: { state: 'empty', reason: null, message: null }`).
      - `parseActionBody` widens closed `operation` allowlist to `'install' | 'remove' | 'refresh' | 'add-app' | 'remove-app'`; allows optional boolean `includeApps` on `op: 'preview'` ONLY for `operation === 'install'` (refusing `includeApps` on `'refresh'`, `'remove'`, `'add-app'`, `'remove-app'`, `'apply'`, `'cancel'`, or non-boolean values with `400 { error: 'invalid_input' }`). Keep `op: 'apply'` strictly `{ op: 'apply', token }`.
      - `handlePackAction` treats `'remove-app'` like `'remove'` (no GitHub access, holds commit from start) and treats `'add-app'` like `'refresh'` (acquires source with session GitHub access when needed, enforces `beforeWrite` gate, supports `cancel` before write).
    - **`packs.mjs`**:
      - Widen `PackOperation` to `'install' | 'remove' | 'refresh' | 'add-app' | 'remove-app'` and add `includeApps: boolean | null` to `PackBinding`.
      - In `runPackAction`: handle `'remove-app'` identically to `'remove'` (no source read, `writable = true`); handle `'add-app'` source resolution and `pinnedTo` identically to `'refresh'` (custom recorded source vs built-in catalog, third-party `sourceKey` preserved, commit-pinned apply); bind `includeApps` on `'install'` preview and forward on `'install'` apply.
      - Leave `joinItems` (`GET /api/packs`) 100% untouched (`canvas-server.test.mjs:1897` unchanged).
    - **`pack-action.mjs`**:
      - Import `cmdAddApp`, `cmdPreviewAddApp`, `cmdRemoveApp`, `cmdPreviewRemoveApp` from `compose.mjs`.
      - Extend `parseRequest` to accept `'add-app'` and `'remove-app'` plus optional boolean `includeApps` on `'install'` only (keeping the 9-key shape valid for existing direct child-launch fixtures at `canvas-server.test.mjs:13288,14519`).
      - Dispatch `'add-app'` to `cmdPreviewAddApp` / `cmdAddApp({ ...args, beforeWrite })` and `'remove-app'` to `cmdPreviewRemoveApp` / `cmdRemoveApp`.
- Project all 8 updated core modules (`profile.mjs`, `compose.mjs`, `compose/SKILL.md`, `pack-apps.mjs`, `packs.mjs`, `pack-action.mjs`, `canvas-server.mjs`, `pack-app-bridge.mjs`) into `.github/` via `node scripts/build-dev.mjs`.

### 2. Bridge Client Polish (`src/extensions/dude/lib/pack-app-bridge.mjs`)

- Inside `createPackAppClient`:
  - Retain `let lastInitMessage = null;` set to the frozen validated `init` envelope (`checked.message`) upon binding. In `onInit(listener)`, add `listener` to `initListeners` and, if `lastInitMessage !== null && !disposed`, invoke `listener(lastInitMessage.payload, lastInitMessage)` immediately so late subscribers never miss `init`. Clear `lastInitMessage = null` in `dispose()`.
  - Inside `invoke(payload, invokeOptions = {})`: pre-validate `requestId` (`REQUEST_ID_RE`) and duplicate check, register the Promise `{ resolve, reject }` in `pendingInvokes` BEFORE calling `postToParent(...)`, and remove `requestId` from `pendingInvokes` if `postToParent(...)` throws synchronously. This eliminates any race with synchronous mock or fast parent responders.
- Sync `.github/extensions/dude/lib/pack-app-bridge.mjs` via `node scripts/build-dev.mjs`.

### 3. Real `writing`-Pack Prose Polisher Mini-App (`packs/writing/`)

- **`packs/writing/pack.md`**:
  - Add `apps:` with `- dude-pack-writing-prose-polisher` under `provides:`.
  - Document `dude-pack-writing-prose-polisher` under `## Provides` while preserving all existing copy and the `ayghri/i-have-adhd` link verified by `scripts/current-format-contract.test.mjs`.
  - Update `src/skills/dude-engine/lib/pack-manifest.test.mjs:382` so catalog `parsePackApps` asserts `['dude-pack-writing-prose-polisher']` for `writing` and `[]` for every remaining zero-app catalog pack.
  - Do **not** modify `.dude/metadata/profile.md` or project into `.github/apps/`.
- **`packs/writing/apps/dude-pack-writing-prose-polisher/app.json`**:
  - `schemaVersion: 1`, `id: "prose-polisher"`, `pack: "writing"`, `name: "Prose Polisher"`, `category: "Writing"`, `icon: "pen"`.
  - `description`: `"Drop Markdown or text files to tighten prose and remove AI writing tells."`
  - `keywords`: `["writing", "edit", "markdown", "tropes", "rewrite", "polish", "plain-language"]`
  - `accepts`: `"Drag & drop .md, .markdown, or .txt files"`
  - `entry`: `"index.html"`
  - `routes`: `[{ "kind": "skill", "name": "dude-pack-writing-style" }, { "kind": "skill", "name": "dude-pack-writing-avoid-ai-tropes" }]`
  - `capabilities`: `{ "invokeRoutes": true, "output": ["copy", "diff", "download"], "fileDrop": { "extensions": [".md", ".markdown", ".txt"], "mimeTypes": ["text/markdown", "text/plain"], "maxBytes": 262144, "maxFiles": 1 } }`
  - `modes`:
    - `full`: `"Full pass (plain language + remove AI tropes)"` -> applies both writing skills.
    - `plain`: `"Plain language only"` -> targets `dude-pack-writing-style`.
    - `tropes`: `"Remove AI tropes only"` -> targets `dude-pack-writing-avoid-ai-tropes`.
- **`index.html`, `styles.css`, `app.mjs`**:
  - Zero inline `<script>` or external URLs (strict `103` CSP compliance). `index.html` loads `./styles.css` and `<script type="module" src="./app.mjs"></script>`.
  - `app.mjs` imports `{ createPackAppClient }` from `/pack-app-bridge/bridge.mjs` (permitted by `script-src ${origin}/pack-app/writing/prose-polisher/ ${origin}/pack-app-bridge/bridge.mjs` and `Access-Control-Allow-Origin: *`).
  - Applies validated `init.theme` and subsequent `theme` envelopes onto `document.documentElement.style` (`--dude-*` custom properties and `color-scheme`), falling back cleanly to baked Clearline light defaults before `init`.
  - Input area: drag-and-drop region + accessible `Choose file` button (`<input type="file" accept=".md,.markdown,.txt">`), two clearly labeled local sample draft buttons (`release-notes-draft.md`, `pr-summary.md`), loaded file chip with byte size and `Remove` button, inline draft preview, optional focus note textarea (`<= 8 KiB` UTF-8 checked), and client-side plain-text pre-checks (extension allowlist, `<= 256 KiB`, valid UTF-8, zero NUL/binary control chars) backed by `103`'s authoritative server validation.
  - Mode radios (`full`, `plain`, `tropes`) + primary `Rewrite with Dude` button: sends `client.invoke({ mode, ...(route ? { route } : {}), ...(note ? { input: note } : {}), files: [{ name, mimeType, content }] })` where `plain` selects `{ kind: 'skill', name: 'dude-pack-writing-style' }`, `tropes` selects `{ kind: 'skill', name: 'dude-pack-writing-avoid-ai-tropes' }`, and `full` omits `route` so both verified routes run.
  - Truthful handoff status region (`role="status"` / `aria-live="polite"`): displays receipt ID, mode, and verified routes on `sent` with explicit note that delivery is not completion (`applied: false`; copy Dude's reply from chat into the Revised panel below to compare, copy, or download); displays plain-language messages for `blocked_by_pending`, `busy`, `unavailable`, `uncertain` (stating zero automatic resend), and structured error codes (`app_changed`, `file_too_large`, `unsupported_file_type`, etc.).
  - Non-destructive output workspace: `Revised text` textarea (also populated automatically if a host `result.data.revised` string is returned), live side-by-side Before/After line diff (`prose-diff` stacking to 1 column below `680px` with non-color markers `-` / `+` / `=` and screen-reader labels), `Copy revised text` (`client.output({ intent: 'copy', content, mimeType })`), and `Download as new file` (`client.output({ intent: 'download', content, filename: derivePolishedFilename(loadedName), mimeType })` producing safe plain basenames such as `release-notes-draft-polished.md`).

### 4. Canvas Data & Invocation Wiring (`src/extensions/dude/frontend/use-canvas-data.js`)

- Add `packApps: null` to `initial`; clear `next.packApps = null` on workspace/root change alongside `packs` and `catalog`.
- Inside `queue`'s full read (`full === true`), fetch `packApps: json('/api/pack-apps', { signal: owner.signal })` in parallel with `orientation` and `index` (zero disk writes, zero network fetches, single bounded local read returning `{ coverage, profileRevision, items, invalid, available, catalogCoverage }`). On error, set `next.issues.packApps` and keep an honest unavailable state rather than claiming empty.
- Update `packActionReason(data, operation)` to treat `'add-app'` like `'refresh'` (requiring readable saved sources when `sources?.state === 'unavailable'`) and `'remove-app'` like `'remove'` (workspace + connected only).
- `packAction(body, signal)` already forwards its closed request body verbatim to `POST /api/packs/action`, covering all five operations (`'install'`, `'refresh'`, `'remove'`, `'add-app'`, `'remove-app'`) and optional `includeApps` on `'install'` preview without an extra transport wrapper. After `packAction` finishes any `apply`, queue a workspace refresh (`queue(true)`) so `packApps` (`items` + `available`) and `packs` update immediately without restarting Canvas.
- Extend `lifecycleUnreconciled(data)` to also return `true` when `data.needs?.packAppActions?.some(item => ['sending', 'uncertain'].includes(item.phase))` so `lifecycleBlocker` reflects unreconciled pack-app sends accurately.
- Add `invokePackApp(payload)` mirroring `lifecycleAction`:
  - Uses synchronous lock `locks.current.has('pack-app')`, increments `work.current.epoch`, posts JSON to `POST /api/pack-apps/invoke` (`cache: 'no-store'`), never retries or replays on network error/unreadable response (`status: 'uncertain'`), maps HTTP `4xx` structured error codes (`app_changed`, `route_unavailable`, `file_too_large`, `unsupported_file_type`, `external_path_rejected`, `binary_content_rejected`, `invalid_utf8`, `too_many_files`, `file_drop_disabled`, `invoke_disabled`, `invalid_input`) into `{ status: 'refused', code, reason }`, and runs `queue(true)` in `finally`.

### 5. Canvas `Apps` Launcher, Inspector, Bridge Host & `Packs` App Actions (`src/extensions/dude/frontend/`)

All component work under `src/extensions/dude/frontend/` routes to `dude-pack-shadcn-specialist` using existing owned `components/ui/*` primitives (`Button`, `Input`, `Badge`, `Notice`, `Tabs`, `Checkbox`) and `lucide-react` icons (zero new npm packages).

- **`src/extensions/dude/frontend/apps.jsx` (new, kept compact for gzip headroom)**:
  - **Runtime dynamic bridge loader**:
    ```js
    export function loadPackAppBridge() {
      const entry = '/pack-app-bridge/bridge.mjs';
      return import(entry);
    }
    ```
    Mirrors `loadReviewEngine()` in `review.jsx`; adds `0` B of bridge validator code to `app.js` and passes `build.test.mjs`'s static-import regex.
  - **Closed icon resolver (`APP_ICONS`)**: Maps all 11 `app.json` icon tokens (`pen`, `eye`, `palette`, `pack`, `tag`, `link`, `book`, `file`, `code`, `wrench`, `sparkles`) to `lucide-react` icons (preferring icons already imported in Canvas to keep bundle growth minimal).
  - **Curated bridge theme tokens (`buildBridgeTheme`)**: Extracts `{ appearance: tone, theme: followed ? 'host' : themeName, tokens }` with a curated `<= 32`-key subset of resolved `--dude-*` surface, foreground, border, accent, status, radius, and font-size variables (reading `getComputedStyle(document.body)` when `followed` emits `var(...)`), dropping any entry whose trimmed value exceeds `128` characters or contains unsafe CSS tokens so every `init` and `theme` message validates cleanly against `BRIDGE_LIMITS.maxThemeTokens (64)` and `validateHostToAppMessage`.
  - **Unified catalog merge (`allApps`)**: Combines installed `items` (tagged `status: 'installed'`) first, followed by read-only `available` items (tagged `status: 'available'`, carrying `packInstalled: boolean`), preserving deterministic sort order within each status group.
  - **`AppsLauncher`**:
    - Displays coverage notice when `data.issues.packApps` or `coverage.state === 'partial' | 'unavailable'` (naming withheld `invalid` app diagnostics), and displays a separate plain-language notice if `catalogCoverage?.state === 'unavailable'` (unreadable local `packs_path`) without hiding installed apps.
    - When `allApps.length === 0` (zero installed AND zero locally available apps) and coverage is `empty`: displays honest empty state explaining that mini-apps shipped by packs appear here, with primary `Open Packs` button calling `onOpenPacks()`.
    - When `allApps.length > 0`:
      - Renders a strictly two-option **status switch** (`Installed`, `Available` with live counts, defaulting to `'installed'`; **zero `All` option**).
      - Renders live type-to-search `<Input type="search">` matching `name`, `pack`, `description`, `routes` names, and searchable topics (`category` and `keywords`), with **zero toolbar category or tag filter chips** so toolbar space stays bounded with 20+ apps and many topics.
      - When `statusFilter === 'installed'` and `items.length === 0` while `available.length > 0`, displays a concise empty state with a `Show available apps` button (switching `statusFilter` to `'available'`) and an `Open Packs` link; when `statusFilter === 'available'` and `available.length === 0` while `items.length > 0`, notes that all locally discoverable apps are already installed with a `Show installed apps` button; when a non-empty search query matches `0` tiles in the active status view, shows a `Clear search` recovery button.
      - Renders one flat responsive CSS grid (`role="listbox"`, `aria-label="Pack apps"`, tiles with `role="option"`, `aria-selected`, roving `tabIndex={selected ? 0 : -1}`), where every tile displays its icon, title, owning pack, and an explicit non-color status badge (`Installed` vs `Available`).
    - Pointer click & double-click handler:
      - On an `Available` tile: single-click selects the tile (`selectedKey = app.key`, updating `AppsInspector`) and immediately opens shared `PackActionDialog` (`operation: app.packInstalled ? 'add-app' : 'install'`), storing the clicked tile as the focus-return target so Cancel or `Escape` restores focus to that tile (never attempting to mount an uninstalled app in an iframe).
      - Double-click guard: if `PackActionDialog` is already open (or when the second click / `dblclick` of an accidental double-click fires on an `Available` tile), return early without re-opening or issuing a duplicate preview request; bind double-click launch strictly to `Installed` tiles.
      - On an `Installed` tile: single-click keeps selection-only behavior (updating `selectedKey` and `AppsInspector` without launching); double-click (`event.detail >= 2` / `onDoubleClick`) launches the installed app.
    - Keyboard handler (arrow-key no-modal rule):
      - In search box: `Enter` activates the selected tile (`Open app` if installed, or primary install dialog if available); `ArrowDown` moves focus to the selected tile.
      - On tile: `ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End` compute live column count from `getBoundingClientRect().top`, update selected app + right-pane inspector, and move roving focus **without opening any modal dialog** on `Available` or `Installed` tiles; `Enter`/`Space` launches an `Installed` tile or opens the install confirmation dialog (`add-app` if `packInstalled`, `install` if not, returning focus to the tile on Cancel/`Escape`) for an `Available` tile.
      - Layered `Escape` scoped to the `Apps` panel: closes open app (returning focus to its tile) -> clears non-empty search query (two layers only; no category filter layer and no status-switch reset).
    - Dialog handoff, backdrop `detail >= 2` guard & post-apply status transition:
      - Renders shared `PackActionDialog` (imported from `./settings.jsx`) when the user activates `Install app`, `Remove app`, or `Install pack` from `AppsInspector` or by clicking/`Enter`/`Space` on an `Available` tile. Before mounting `PackActionDialog`, calls the host's `onBeforeOpenActionDialog()` callback so any open `<1080px` compact right `ModalDrawer` closes first, guaranteeing at most one `aria-modal="true"` surface is active in the DOM.
      - Backdrop `detail >= 2` guard: `PackActionDialog` ignores backdrop dismissal clicks with `event.detail >= 2` (alongside full press-and-release backdrop checks), ensuring the second click of an accidental double-click on an `Available` tile that lands on the newly mounted modal backdrop cannot immediately dismiss the confirmation dialog.
      - On Cancel or `Escape`, `PackActionDialog` returns focus to its opening trigger (the clicked/activated `Available` tile when launched from the grid, or the inspector button / compact drawer trigger when launched from `AppsInspector`).
      - When `PackActionDialog` completes `apply` for `operation === 'add-app'` or for `operation === 'install'` with `includeApps !== false`, automatically switches `appsView.statusFilter` to `'installed'` and selects the newly installed app key so the user sees it immediately in `Installed` (if `install` applied with `includeApps === false`, stays on `'available'` with the refreshed tile showing `installed · app not installed`).
  - **`AppsInspector`** (right context pane & `<1080px` modal drawer):
    - Displays selected or open app's icon, title, non-color status badge (`Installed` vs `Available`), description, and `<dl className="dude-kv">` with:
      - `Provided by pack`:
        - Installed app: `<code>{app.pack}</code>`
        - Available app with `packInstalled: true`: `<code>{app.pack}</code> (installed · app not installed)`
        - Available app with `packInstalled: false`: `<code>{app.pack}</code> (not installed)`
      - `Topics`: deduplicated read-only list combining `app.category` and `app.keywords` (formatted cleanly as searchable topic metadata; zero dead clickable filter chips).
      - `Routes through` (each `kind: name`), `Accepts` (`app.accepts`), `Modes` (labels when present), `Output` (`app.capabilities.output.join(', ')`).
    - Context-accurate actions:
      - `Installed` app: primary `Open app` (or `All apps` when open), secondary `Remove app` (shown unless `data.packs` confirms the owning pack has zero non-app files; closes compact right drawer first and opens shared `PackActionDialog` with `operation: 'remove-app'`), and `View pack` (deep-links into `Settings > Packs` selecting that pack).
      - `Available` app with `packInstalled: true`: primary `Install app` (closes compact right drawer first and opens shared `PackActionDialog` with `operation: 'add-app'`), and `View pack`.
      - `Available` app with `packInstalled: false`: primary `Install pack` (closes compact right drawer first and opens shared `PackActionDialog` with `operation: 'install'`, optional mini-app checkbox checked by default), and `View pack`.
  - **`PackAppHost`**:
    - Renders header (`Apps` back button, icon, `h2` title, owning-pack subtitle, plus `Reload app` button if live discovery reports a changed `revision`).
    - Detects app/pack removal and revision drift cleanly:
      - **App-only removal** (`remove-app`, where the app leaves `data.packApps.items` while the owning pack remains installed in `data.packs` or the app reappears in `data.packApps.available` with `packInstalled: true`): shows a distinct warning `Notice` stating that the mini-app was removed from `<pack>` while the pack's skills, agents, instructions, and prompts remain installed, plus `Back to Apps`.
      - **Full-pack removal** (`remove`, where the owning pack is no longer installed): shows a distinct warning `Notice` stating that the owning pack `<pack>` was removed and the mini-app is no longer installed, plus `Back to Apps`.
      - **Revision drift** (`app.revision !== launchedRevision`): shows a warning `Notice` + `Reload app` button and refuses stale invoke dispatches.
    - Mounts `<iframe ref={frameRef} className="dude-app-frame" sandbox="allow-scripts" src={launchedApp.framePath} title={launchedApp.name} />` with fresh per-launch `channel = crypto.randomUUID()`.
    - On iframe `load` (once `loadPackAppBridge()` resolves), builds and validates the `init` message via `validateHostToAppMessage` and posts it to `frame.contentWindow.postMessage(initMsg, '*')` (targetOrigin `'*'` is required when posting into an opaque `sandbox="allow-scripts"` `Origin: null` frame; the iframe verifies `event.source === window.parent` and `event.origin` and binds strictly to the UUID `channel`).
    - On live theme changes after initialization, validates and posts a `theme` envelope on the bound `channel`.
    - Listens on `window` `message`: ignores any event where `event.source !== frameRef.current?.contentWindow`; validates `event.data` with `bridge.validateAppToHostMessage(event.data, channel)`; rejects forged/malformed messages silently (never calling `/api/pack-apps/invoke` or clipboard/download).
      - `ready`: marks frame ready and replays latest `theme` if theme changed during boot.
      - `invoke`: enforces revision match, calls `data.invokePackApp({ pack, appId, appRevision: launchedRevision, ...payload })`, and posts back a validated `result` envelope (`status`, `receiptId`, `applied: false`, `message`) or `error` envelope (`code`, `message`) correlated by `requestId`.
      - `output`: enforces `launchedApp.capabilities.output.includes(payload.intent)`:
        - `copy`: calls `navigator.clipboard.writeText(payload.content)` (reporting `result` `{ status: 'ok', message: 'Copied to clipboard.' }` or `error` `{ code: 'clipboard_unavailable', message: ... }` honestly without throwing).
        - `download`: creates an ephemeral `Blob([payload.content], { type: payload.mimeType || 'text/plain;charset=utf-8' })`, triggers `<a download={payload.filename}>` click with the already bridge-validated plain basename, immediately revokes the object URL, and reports `result` `{ status: 'ok', message: 'Download started.' }`.
- **`src/extensions/dude/frontend/app.jsx`**:
  - Extend `VIEWS` to include `'apps'` and `TITLES` to include `apps: 'Apps'`.
  - In `Rail`, add collapsible `Apps` section between `Work` and `Team & knowledge`:
    - Section header row: existing collapsible toggle (`id="dude-nav-apps"`, `aria-expanded`, `aria-controls="dude-nav-apps-items"`) plus compact icon button (`id="dude-tab-apps"`, `aria-label="Open all apps"`, `title="All apps"`, `aria-current={current === 'apps' && !openAppKey ? 'page' : undefined}`) opening the `Apps` center view.
    - Section body (`id="dude-nav-apps-items"`): renders one button per currently **installed** valid app (`data.packApps?.items`, `data-app-nav={item.key}`, icon, label, owning pack badge, `aria-current={current === 'apps' && openAppKey === item.key ? 'page' : undefined}`) opening that app directly, and renders empty (zero child rows) when zero apps are installed (never listing uninstalled available apps in the left rail).
  - Track `appsView` state (`{ selectedKey, openKey, query, statusFilter: 'installed' }`), reset cleanly on `rootKey` change (`statusFilter` is strictly `'installed' | 'available'` defaulting to `'installed'`, with zero category filter state).
  - Provide `openPackApp(appKey)` (navigates to `'apps'`, ensures `statusFilter: 'installed'`, and launches that installed app, used by `Settings > Packs` `Open app` button and `Find work`) and `viewPackInSettings(packName)` (navigates to `Settings > Packs` targeting that pack).
  - Extend `findResults` to include matching installed and available apps (prefix `'App'`, meta `'Installed · <pack>'` or `'Available · <pack>'`): picking an installed app opens it directly; picking an available app opens `Apps` switched to `statusFilter: 'available'` with that tile selected.
  - Route `rightKind === 'apps'` to `<AppsInspector ... />` with `rightTitle = activeApp?.name ?? 'Apps'`, folding automatically into `ModalDrawer` below `1080px` and closing that compact drawer before opening `PackActionDialog` so only one `aria-modal="true"` dialog is active at a time.
- **`src/extensions/dude/frontend/settings.jsx`**:
  - Add `apps: ['App', '']` to `ITEM_KINDS`.
  - Import owned `Checkbox` from `./components/ui/checkbox.jsx` (already bundled in `app.js` via `needs-you.jsx` and `bundle-upgrade.jsx`).
  - Export shared **`PackActionDialog`** (used by both `Settings > Packs` and `Apps`) supporting all five closed operations (`install`, `refresh`, `remove`, `add-app`, `remove-app`):
    - Labels & titles:
      - `install`: title `Install <name>`, verb `Install`
      - `refresh`: title `Refresh <name>`, verb `Refresh`
      - `remove`: title `Remove <name>`, verb `Remove`
      - `add-app`: title `Install app for <name>`, verb `Install app`, doing `Installing app...`, done `Installed app for`
      - `remove-app`: title `Remove app from <name>`, verb `Remove app`, doing `Removing app...`, done `Removed app from`
    - Optional mini-app checkbox ONLY on `operation === 'install'`:
      - Parameterize `preview(includeApps = undefined, focusTarget = 'cancel')` so toggling the checkbox aborts any prior in-flight preview and requests `{ op: 'preview', operation: 'install', name, ...(source ? { source } : {}), ...(typeof includeApps === 'boolean' ? { includeApps } : {}) }`; `Preview again` on `phase === 'changed'` preserves the chosen `includeApps`.
      - Compute `showAppsToggle = op === 'install' && Array.isArray(apps) && apps.length > 0 && (current.includeApps === false || (current.preview?.files ?? []).some(f => !f.startsWith('.github/apps/')))`.
      - Render the checkbox block (`data-pack-action-apps-toggle=""`, checkbox `data-pack-action-include-apps=""`) **outside** `<dl className="dude-pack-metadata">` (preserving `browser.test.mjs:18992`'s `<dl dt>` contract): label `Include pack mini-app: <name>` (plural when >1) plus hint `Uncheck to install only this pack's skills, agents, instructions, and prompts.`
      - Zero checkbox rendered for `refresh`, `remove`, `add-app`, `remove-app`, non-app packs, or app-only packs (preserving `t012-installed-host.mjs:6824`'s zero-input assertion for non-app packs).
    - Backdrop `detail >= 2` guard & focus return: ignore backdrop dismissal clicks where `event.detail >= 2` (in addition to matching press-and-release on the backdrop element) so a rapid second click from an `Available` tile double-click never dismisses the freshly opened dialog, and return focus cleanly to the triggering element on Cancel or `Escape`.
    - Explicit non-overwriting previews for `add-app` and `remove-app`:
      - `add-app` preview: shows `Adds <N> app(s)` (listing ONLY `.github/apps/dude-pack-<pack>-*`), `Source` (plus `Third-party source` warning when custom), and an info `ActionBar` (`Skills and agents stay untouched`: `Adds only the mini-app directory below. Existing skills, agents, instructions, and prompts are untouched (0 files overwritten).`). Supports Cancel before write.
      - `remove-app` preview: shows `Deletes <N> recorded app(s)` (listing ONLY `.github/apps/dude-pack-<pack>-*`) and an info `ActionBar` (`Skills and agents stay installed`: `Removes only the mini-app directory below. Existing skills, agents, instructions, and prompts remain untouched.`). No Cancel once deleting (matching `remove`).
  - **`Settings > Packs` installed pack details actions (`data-pack-actions`)**:
    - Derive for the selected installed pack from `data.packApps` (already fetched on workspace load, zero new fields on `GET /api/packs`):
      - `installedPackApps = (data.packApps?.items ?? []).filter(a => a.pack === selected.name)`
      - `availablePackApps = (data.packApps?.available ?? []).filter(a => a.pack === selected.name && a.packInstalled)`
      - `hasNonAppFiles = Array.isArray(selected.pack.files) && selected.pack.files.some(f => !f.startsWith('.github/apps/'))`
    - When `installedPackApps.length > 0`: render **`Open app`** (opens `Apps` directly to that app), **`Remove app`** (when `hasNonAppFiles`; opens `PackActionDialog` with `operation: 'remove-app'`), **`Refresh pack`**, and **`Remove pack`**.
    - When `installedPackApps.length === 0 && availablePackApps.length > 0`: render **`Install app`** (opens `PackActionDialog` with `operation: 'add-app'`), **`Refresh pack`**, and **`Remove pack`**.
    - When neither installed nor available apps exist: render ONLY **`Refresh pack`** and **`Remove pack`** (preserving every existing non-app pack test verbatim!).
- **`src/extensions/dude/frontend/styles.css`**:
  - Add compact flat `1px` rules for `.dude-nav-group-head`, `.dude-nav-app-row`, `.dude-apps-bar`, `.dude-apps-status-tabs`, `.dude-app-grid`, `.dude-app-tile`, `.dude-app-badge`, `.dude-app-ico`, `.dude-app-topics`, `.dude-app-open-head`, `.dude-app-frame`, `.dude-apps-empty`, and `.dude-pack-action-apps` (no toolbar category-chip row styles).
  - Use strictly `var(--dude-*)` border/color tokens (zero raw `#`/`rgb`/`hsl` in `border` declarations per `build.test.mjs:1117`, zero gradients/backdrop-filter/decorative shadows per `build.test.mjs:1104`).
  - Place any Tailwind v4 utility override unlayered before `@media (forced-colors: active)` (per `.dude/memory/lessons.md`), and add `.dude-app-tile`, `.dude-app-badge`, `.dude-app-ico`, `.dude-app-frame`, `.dude-app-tile[aria-selected="true"]`, and `.dude-pack-action-apps` to `@media (forced-colors: active)`.

### 6. Bundle Determinism, Gzip Budget & Exact Test Pin Inventory

- **Hard ceiling (never raised)**: `APP_GZIP_BUDGET_BYTES = 358_400` B (`scripts/dude-canvas-ui/build.test.mjs`).
- **Lean growth budget**: Dynamic `import('/pack-app-bridge/bridge.mjs')` + zero Prose Polisher code in `app.js` + single shared `PackActionDialog` across `Apps` and `Settings > Packs` + reused owned shadcn/ui primitives (`Checkbox`, `Tabs`, `Badge`, `Notice`, `Button`, `Input`) and existing `lucide-react` icons keep `104`'s combined gzip growth lean (target `<= 4.2 KiB`), leaving `~6.4+ KiB` below the unchanged `358,400` B hard ceiling.
- **Cross-compressor headroom margin (`build.test.mjs:981`)**: Maintain multi-hundred-byte margin above `build.test.mjs`'s reclaimed-headroom check across macOS BSD `gzip` and Linux CI GNU `gzip`. If lean `104` launcher + catalog-status + app-action dialog code legitimately consumes `~3.0-4.2 KiB` of the current `10,663` B headroom (leaving `~6.4-7.6 KiB` under the unchanged `358,400` B ceiling), recalibrate ONLY line 981's Feature-111 floor from `> 10_000` to `> 5_000`; never raise `APP_GZIP_BUDGET_BYTES`.
- **Complete test pin & rail/contract coupling inventory (all verified in repository)**:
  1. `src/skills/dude-engine/lib/pack-manifest.test.mjs`: catalog `parsePackApps` check (`:382`) asserts `['dude-pack-writing-prose-polisher']` for `writing` and `[]` for remaining catalog packs.
  2. `src/skills/dude-compose/compose.test.mjs`: `--packs-path` usage-error message assertion (`:5368-5369`) includes `add-app`.
  3. `src/extensions/dude/canvas-server.test.mjs`: zero-`packs/` `GET /api/pack-apps` empty response (`:16006`) expects additive `available: []` and `catalogCoverage: { state: 'empty', reason: null, message: null }` alongside exact `103` `{ coverage, profileRevision, items, invalid }`. (`src/extensions/dude/pack-apps.test.mjs:205` and `:219` stay `100%` untouched and green!)
  4. `scripts/dude-canvas-ui/build.test.mjs`: `app.css` raw size + SHA-256 (`:745`), `app.js` raw size + SHA-256 (`:768`), `app.js.LEGAL.txt` size + SHA-256 (`:788`), headroom floor (`:981`, only if needed), `VIEWS`/`TITLES` source regexes (`:1033-1034`), `use-canvas-data.js` `json('/api/pack-apps')` & `fetch('/api/pack-apps/invoke')` source assertions (`:1054-1089`).
  5. `scripts/build-dev.test.mjs`: `app.js` SHA-256 pin (`:565`).
  6. `scripts/dude-canvas-ui/browser.test.mjs`: `app.js` SHA-256 pin (`:3643`), existing `089` rail assertions (`:13903` rail labels, `:13962` tablists, `:27294` collapsible group headings `['Work', 'Apps', 'Team & knowledge']`), plus full `104` Chromium acceptance coverage (including default-`Installed` 2-state `Installed`/`Available` switching with zero `All` option and zero toolbar category/tag chips, topic-aware search across `category` + `keywords`, `Topics` row in `AppsInspector`, single-clicking an `Available` tile opening `Install app` / `add-app` when the owning pack is installed or `Install pack` / `install` when uninstalled and returning focus to that tile on Cancel/`Escape`, accidental double-click on an `Available` tile neither double-opening nor dismissing via backdrop `detail >= 2`, arrow keys on `Available` tiles moving roving focus and updating `AppsInspector` without opening a modal while `Enter`/`Space` opens the same dialog, single-clicking an `Installed` tile staying selection-only while double-click or `Enter`/`Space` launches it, layered `Escape` closing open app -> clearing search query, automatic switch to `Installed` after `add-app` / mini-app-including `install`, single `aria-modal="true"` when opening `PackActionDialog` from the `<1080px` right drawer, distinct app-only vs full-pack open-app removal notices, explicit non-overwriting `Install app` / `Remove app`, `Install pack` optional checkbox, and `Settings > Packs` card actions).
  7. `scripts/dude-canvas-ui/t011-browser.test.mjs`: `PUBLISHED_APP_SHA256` pin (`:62`), plus rail tab assertions (`:4791`, `:5233`) if `Apps` alters matched `[role="tab"]` selectors.
  8. `scripts/dude-canvas-ui/t012-installed-host.mjs`: `SOURCE_CSS_SHA256` (`:281`), `SOURCE_APP_SHA256` (`:282`), `SOURCE_LEGAL_SHA256` (`:288`).

## Guardrail And YAGNI Verification

- **UI mockup approval mandatory**: Round 7 Design Gate completes (preserving Round 6 under `design/variants/round-6/pack-apps-launcher-r6.html` alongside Rounds 1-5) and records `design_status: approved` before claiming `T001` or touching any UI file.
- **UI component routing**: `src/extensions/dude/frontend/**` work routes through `dude-pack-shadcn-specialist` using existing owned primitives (`Checkbox`, `Tabs`, `Badge`, `Notice`, `Button`, `Input`) and zero new npm dependencies.
- **Core standalone independence & 103 parity**: `readInstalledPackApps` stays unchanged; `readPackApps` discovers `available` strictly from optional local readable sources via `pack-catalog.mjs` (zero network fetches, zero hard dependency on any optional pack, clean `available: []` when absent); `readPackAppAsset` and `verifyPackAppInvocation` stay `100%` installed-only.
- **Pack lifecycle & non-overwriting safety**: `compose add-app` and `compose remove-app` touch ONLY `.github/apps/dude-pack-<pack>-*` and `.dude/metadata/profile.md`, never overwriting customized `.github/skills/*`, `.github/agents/*`, `.github/instructions/*`, or `.github/prompts/*`; Prose Polisher lives strictly under `packs/writing/apps/dude-pack-writing-prose-polisher/` with routes limited to `writing`-pack skills and is verified via `compose verify` in disposable roots without editing `.dude/metadata/profile.md`.
- **No dead affordances**: Only real installed or validated local available apps render; zero placeholder apps, zero `.docx` claim, and zero toolbar category/tag filter chips (inspector `Topics` displays read-only searchable topic metadata, never dead chip buttons); zero-app empty state links directly to `Packs` (and default `Installed` empty state links to `Show available apps` when available apps exist); optional mini-app checkbox renders only on `Install <pack>` when the pack declares mini-apps alongside non-app artifacts; `Remove app` renders only when non-app files exist.
- **YAGNI**: Zero new npm packages, zero new HTTP endpoints (reuses `GET /api/pack-apps` and `POST /api/packs/action`), zero new row fields on `GET /api/packs`, zero category filter state or toolbar chip row, zero refresh checkbox, single shared `PackActionDialog` reused by `Apps` and `Settings > Packs`, zero changes to `lint.mjs`/`upgrade.mjs`, zero new persistent state files (one optional `exclude_apps?: true` boolean on `ProfileEntry`, omitted unless opted out), and zero duplicated bridge validation inside `app.js`.

## Implementation Phases

- **Pre-Work Design Gate (Round 7)**: Preserve Round 6 under `design/variants/round-6/pack-apps-launcher-r6.html` alongside Rounds 1-5, update `.dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html` with single-click `Available` tile install (`Install app` / `add-app` when owning pack is installed, `Install pack` / `install` when uninstalled, focus return to the tile on Cancel/`Escape`, double-click and backdrop `detail >= 2` guards, arrow-key no-modal rule with `Enter`/`Space` opening the dialog, and selection-only single-click with double-click/`Enter`/`Space` launch on `Installed` tiles), alongside the 2-state `Installed` | `Available` switch defaulting to `Installed` (zero `All` option, zero toolbar category/tag chips), searchable topics + `Topics` row in the three-state `AppsInspector`, layered `Escape` (`close open app` -> `clear search query`), automatic switch to `Installed` after `add-app` / mini-app-including `install`, single `aria-modal="true"` compact right-drawer handoff, distinct app-only vs full-pack open-app removal notices, explicit non-overwriting `Install app` / `Remove app` dialogs, `Settings > Packs` card actions, and `Install <pack>` optional checkbox (zero checkbox on `Refresh`/`Remove`/non-app packs); verify across all themes/breakpoints/`forced-colors`, pass independent review, and obtain explicit user approval (`design_status: approved`).
- **Phase 1 — Explicit App-Only Compose Transactions, Additive Available-App Discovery, Real `writing`-Pack Prose Polisher & Bridge Polish (`T001`)**: Add canonical `exclude_apps?: true` to `profile.mjs`, `add --no-apps`, `refresh` preserving `exclude_apps: true`, and transactional `add-app`/`remove-app` to `compose.mjs` & `compose/SKILL.md`, additive local `available`/`catalogCoverage` discovery (`readPackApps`) to `pack-apps.mjs` while keeping `readInstalledPackApps`/`readPackAppAsset`/`verifyPackAppInvocation` strictly `103`-compatible, `'add-app'`/`'remove-app'` + `install`-only `includeApps` to `canvas-server.mjs`/`packs.mjs`/`pack-action.mjs`, polish `pack-app-bridge.mjs`, author `packs/writing/apps/dude-pack-writing-prose-polisher/` + `packs/writing/pack.md`, update `pack-manifest.test.mjs`, add unit/server/compose tests, sync all 8 core `.github/` mirrors via `build-dev.mjs`, and verify with isolated `canvas-server.test.mjs`, `compose verify --root .`, and `dude-lint`.
- **Phase 2 — Canvas `Apps` Catalog & Launcher UI, 3-State Inspector, Sandboxed Bridge Host, Shared `PackActionDialog`, `Packs` App Actions & Asset Rebuild (`T002`)**: Implement `apps.jsx` (2-state `Installed`/`Available` switch defaulting to `Installed` with zero `All` option and zero toolbar category/tag chips, topic-aware search across `category` + `keywords`, non-color badges, single-click on an `Available` tile selecting it and opening `PackActionDialog` (`add-app`/`install`) with focus return to the tile on Cancel/`Escape` plus double-click guard, arrow-key no-modal rule with `Enter`/`Space` opening the dialog, selection-only single-click with double-click/`Enter`/`Space` launch on `Installed` tiles, layered `Escape` closing open app -> clearing search query, automatic switch to `Installed` after `add-app` / mini-app-including `install`, compact `<1080px` right-drawer close before `PackActionDialog` for single `aria-modal="true"`, 3-state `AppsInspector` with `Topics` row, `PackAppHost` with distinct app-only vs full-pack removal notices), integrate into `app.jsx` (installed-only `Apps` rail, `Find work`, `View pack` deep-link), `use-canvas-data.js`, `settings.jsx` (`ITEM_KINDS.apps`, exported shared `PackActionDialog` with backdrop `detail >= 2` guard, installed pack card `Install app` / `Open app` + `Remove app`), and `styles.css` (routed to `dude-pack-shadcn-specialist`), rebuild `app.css`/`app.js`/`app.js.LEGAL.txt` deterministically under `358,400` B, sync `.github/`, update all 5 `app.js` + 2 `app.css` pins and static/rail contracts, and run focused build and browser tests.
- **Phase 3 — Full Chromium Acceptance, Round 7 Design Close Parity & Docs (`T003`)**: Add complete multi-theme/responsive/forced-colors/keyboard/sandboxed-bridge/Prose-Polisher, default-`Installed` 2-state `Installed`/`Available` discovery (verifying zero `All` option and zero toolbar category/tag chips), topic-aware search + `Topics` inspector row, single-click `Available` tile install (`add-app` and `install`) with tile focus return on Cancel/`Escape`, double-click and backdrop `detail >= 2` guards, arrow-key no-modal rule + `Enter`/`Space` activation on `Available` tiles, selection-only single-click vs double-click/`Enter`/`Space` launch on `Installed` tiles, layered `Escape` (`close open app` -> `clear search query`), automatic switch to `Installed` after `add-app` / mini-app-including `install`, single `aria-modal="true"` compact drawer -> `PackActionDialog` handoff, distinct app-only vs full-pack open-app removal notices, explicit non-overwriting `Install app`/`Remove app` (proving customized pack skills stay byte-for-byte untouched), `Install pack` optional checkbox, and `Settings > Packs` card-action acceptance plus Round 7 Design Close screenshot parity checks to `scripts/dude-canvas-ui/browser.test.mjs`, update `docs/commands.md` (Canvas `Apps`, Prose Polisher, Compose `add --no-apps`, `add-app`, `remove-app`, and `Packs` actions), and pass complete unit, server, build, browser (`browser.test.mjs` + `t011-browser.test.mjs`), `compose verify`, and `dude-lint` checks.
