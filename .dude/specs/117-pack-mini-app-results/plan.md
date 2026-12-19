# Implementation Plan: Bidirectional Pack Mini-Apps on AG-UI and A2UI

**Feature**: `117-pack-mini-app-results`
**Owner Ledger**: `.dude/ideas/117-pack-mini-app-results.md`
**Spec**: `.dude/specs/117-pack-mini-app-results/spec.md`
**Declared Prerequisites (completed, read-only context)**:
- `.dude/specs/098-canvas-inbox-a2ui-input/spec.md`
- `.dude/specs/105-pack-mini-apps/spec.md` (and `.dude/specs/104-canvas-pack-apps-launcher/spec.md` Round 7 visual baseline)
- `.dude/specs/118-agui-a2ui-runtime/spec.md` and `.dude/specs/118-agui-a2ui-runtime/retrospective.md`

## Technical Context

**Language/Version**: JavaScript ESM (`// @ts-check`, Node.js `>= 24`), React JSX + Tailwind CSS v4 + Base UI shadcn/ui primitives (compiled offline via `scripts/dude-canvas-ui/build.mjs` using esbuild)
**Primary Dependencies**: Zero new third-party runtime dependencies; Node built-ins (`node:crypto`, `node:fs`, `node:path`, `node:http`) on the server and existing bundled React / `lucide-react` / `@base-ui/react` primitives in Canvas
**Storage**: In-memory session-only state (server `(threadId, surfaceId)` run store in `ag-ui-runs.mjs` + above-tab React state `declarativeDrafts` in `app.jsx`); zero disk writes, zero `localStorage` persistence
**Testing**: `node --test` unit/contract/server/build suites plus real headless Chromium CDP acceptance (`scripts/dude-canvas-ui/browser.test.mjs`), `compose.mjs verify --root .`, and `dude-lint`
**Target Platform**: Local loopback Dude Canvas extension hosted inside GitHub Copilot desktop/CLI (macOS/Linux/Windows) with a host-agnostic AG-UI/A2UI decoupling boundary
**Project Type**: Local web application extension (Canvas loopback HTTP/SSE server + offline bundled React UI) plus CLI pack engine (`dude-engine`, `dude-compose`, `dude-lint`) and optional capability packs (`packs/writing`, `packs/authoring`)
**Performance Goals**: Instant initial declarative surface mount from `/api/pack-apps` (zero extra asset fetch), bounded linear-time LCS line diff (`n * m <= 250,000` with linear fallback for large files), deterministic offline rebuild within the deliberately recalibrated combined `gzip -9 -n` ceiling (`>= 1,024 B` cross-platform BSD/GNU gzip headroom)
**Constraints**: Mandatory UI mockup approval (`design_status: approved`) before any product UI edit; `src/extensions/dude/frontend` component work routed to `shadcn UI Specialist`; authoritative `SKILL.md` edits routed to `Skill Smith`; zero Prose Polisher-specific logic in core; zero external network requests or offline-excluded A2UI capabilities; fail-closed user-activation checks on local actions; zero machine-specific paths in `.dude/metadata/profile.md`

## Architecture & Chosen Structure

Keep the design flat, minimal, and strictly decoupled along four clean layers:

1. **Shared zero-Node `dude:mini-app` catalog protocol (`src/extensions/dude/lib/mini-app-catalog.mjs`)** — one pure ESM module imported identically by server validation (`pack-app.mjs`, `ag-ui-runs.mjs`, `extension.mjs`) and the browser renderer (`mini-app-catalog.jsx`), guaranteeing zero schema drift and zero circular imports (`a2ui.mjs` -> `mini-app-catalog.mjs` -> `{pack-app.mjs, ag-ui-runs.mjs, mini-app-catalog.jsx}`).
2. **Additive manifest & headless runtime layer (`pack-app.mjs`, `pack-apps.mjs`, `compose.mjs`, `lint.mjs`, `a2ui.mjs`, `ag-ui.mjs`, `ag-ui-runs.mjs`, `canvas-server.mjs`, `extension.mjs`)** — supports `kind: "declarative"` alongside backward-compatible `kind: "iframe"`, and lands all six `118` retrospective runtime polish items so full multi-turn Markdown documents stream and iterate cleanly.
3. **Canvas declarative UI layer (`src/extensions/dude/frontend/`)** — extends `098`'s `A2uiSurface` and `catalog.jsx` cleanly for per-component `@catalogId` lookup and `maxStringBytes`, adds `a2ui/mini-app-catalog.jsx` implementing the five trusted domain widgets, wires `DeclarativeAppHost` into `apps.jsx` alongside `IframePackAppHost`, adds `readAguiSurface` + `startAguiRun` (reusing shared `parseAguiSseChunk`) in `use-canvas-data.js`, and stores unsent edits above the tab switch in `app.jsx`.
4. **Shipped pack & authoring layer (`packs/writing/apps/dude-pack-writing-prose-polisher/`, `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md`, `docs/pack-mini-apps.md`)** — migrates Prose Polisher to declarative JSON with zero HTML/JS/CSS and updates authoring guidance + projections.

## Detailed Technical Design

### 1. Core-Owned `dude:mini-app` Catalog Protocol (`src/extensions/dude/lib/mini-app-catalog.mjs`)

- Pure zero-Node browser+Node module importing only `./a2ui.mjs` (zero `node:*` imports).
- Exports:
  - `DUDE_MINI_APP_CATALOG_ID = 'dude:mini-app'`
  - `DUDE_MINI_APP_OUTPUT_MIMES`: frozen 10-entry plain-text MIME allowlist matching `pack-app-bridge.mjs` (`text/plain`, `text/markdown`, `application/json`, `text/yaml`, `application/x-yaml`, `text/csv`, `text/css`, `text/html`, `application/xml`, `text/xml`).
  - `DUDE_MINI_APP_COMPONENTS` (5 descriptors registered under catalog `'dude:mini-app'`, never overriding offline exclusions):
    - `FileDropZone` (`kind: 'interactive'`, `requiredCapabilities: ['fileDrop']`): binds `value` (`{"@path": "/..."}` array of `{ name, mimeType, content }`), optional `label`, `hint`, `accept` (subset of `PACK_APP_FILE_DROP_ALLOWLIST`), `maxFiles` (`1..4`), `maxBytes` (`1..262144`), `samples` (bounded array of `{ id, label, name, mimeType, content }` local UTF-8 sample drafts, `<= 8` items), `checks`.
    - `DiffViewer` (`kind: 'display'`, `requiredCapabilities: ['output:diff']`): `before` (dynamic string), `after` (dynamic string), optional `beforeLabel`, `afterLabel`, `emptyText`.
    - `CopyAction` (`kind: 'interactive'`, `requiredCapabilities: ['output:copy']`): `label` (dynamic string), `content` (dynamic string), optional `variant`.
    - `DownloadAction` (`kind: 'interactive'`, `requiredCapabilities: ['output:download']`): `label` (dynamic string), `content` (dynamic string), `filename` (dynamic string), optional `mimeType`, `variant`.
    - `MarkdownPreview` (`kind: 'display'`): `content` (dynamic string), optional `label`, `emptyText`.
  - `DUDE_MINI_APP_FUNCTIONS` (2 small, generic pure functions registered in `'dude:mini-app'`, zero app-specific logic):
    - `deriveFilename({ name, suffix, fallback })`: pure basename sanitizer producing `<stem><suffix><ext>` bounded to `<= 128` chars (no `/`, `\`, `..`, `:`, leading `.`, or control chars) so any declarative mini-app derives non-destructive export names (for example `sample-draft-polished.md`) declaratively.
    - `setPaths({ updates, clearPaths, resetUserEdits })`: validates and returns a normalized local data-model patch descriptor (`{ kind: 'dude:setPaths', updates, clearPaths, resetUserEdits }`) that `DeclarativeAppHost` applies ONLY in direct response to a user-activated `Button` click, allowing any mini-app to promote output into the next input or reset local form state without an unnecessary LLM turn.
  - `validateMiniAppSurfaceCapabilities(surface, manifestCapabilities)`: static/runtime check verifying every `dude:mini-app` widget in `surface` matches declared `manifest.capabilities` (`FileDropZone` -> `capabilities.fileDrop` with `accept`/`maxFiles`/`maxBytes` within manifest bounds and valid `samples`; `DiffViewer` -> `'diff'` in `capabilities.output`; `CopyAction` -> `'copy'` in `capabilities.output`; `DownloadAction` -> `'download'` in `capabilities.output`).
  - `createMiniAppA2uiRegistry()`: returns `createA2uiRegistry({ catalogs: { [DUDE_MINI_APP_CATALOG_ID]: { components: DUDE_MINI_APP_COMPONENTS, functions: DUDE_MINI_APP_FUNCTIONS } } })`.

### 2. Six Runtime Integration Polish Items from `118` Retrospective

All six concrete advisory items from `.dude/specs/118-agui-a2ui-runtime/retrospective.md` land in `T001`:

1. **`maxStringBytes` override in `src/extensions/dude/lib/a2ui.mjs` (and threaded through `ag-ui.mjs`, `ag-ui-runs.mjs`, `surface.jsx`)**:
   - Export `A2UI_LIMITS.maxMiniAppStringLength = 262_144` while keeping `A2UI_LIMITS.maxStringLength = 4096` as the default for Inbox and regex checks.
   - Thread optional `maxStringBytes` (validated integer `1..262_144`, defaulting to `4096`) through `cloneDataModelValue`, `cloneDataModelObject`, `setPointer(dataModel, pointer, value, opts)`, `deletePointer(dataModel, pointer, opts)`, `parseA2uiSurface`, `parseA2uiMessages`, `applyA2uiOperations`, `validateA2uiAction`, and `createA2uiAction`.
   - Keep short component metadata fields (`id`, `catalogId`, `timestamp`, `regex` pattern, check messages) at their existing tight bounds; allow data-model values and `action.context` strings up to `maxStringBytes` (bounded overall by the `256 KiB` payload cap).
   - Inside `ag-ui.mjs`, pass `maxStringBytes: AGUI_LIMITS.maxPayloadBytes` to `validateA2uiAction`, `parseA2uiMessages`, `applyA2uiOperations`, `setPointer`, and `deletePointer` so full Markdown drafts and revised documents flow cleanly without `invalid_data_model`.
2. **UTF-8 BOM handling in `src/extensions/dude/lib/a2ui.mjs`**:
   - Replace `UTF8_DECODER.decode(UTF8_ENCODER.encode(value)) === value` in `isValidUtf8String` with the zero-allocation `hasLoneSurrogate(value)` scan used in `ag-ui.mjs` and `pack-apps.mjs`, preventing `TextDecoder` BOM stripping from falsely rejecting valid Windows UTF-8 BOM (`\uFEFF`) `.md`/`.txt` files.
3. **Custom-catalog SSE encoding & registry wiring (`extension.mjs`, `ag-ui-runs.mjs`, `canvas-server.mjs`)**:
   - In `extension.mjs`, initialize `createAguiRuns({ root, needsYou, registry: createMiniAppA2uiRegistry() })`.
   - In `ag-ui-runs.mjs`, default `registry` to `createMiniAppA2uiRegistry()` when omitted (or keep supplied `registry`) and expose readonly `registry` on the returned coordinator object.
   - In `canvas-server.mjs` `handleAguiRuns`, pass `{ registry: aguiRuns.registry }` to `encodeAguiSseEvent(event, { registry: aguiRuns.registry })`.
4. **Explicit `userEditedPaths` reconciliation in `src/extensions/dude/lib/ag-ui.mjs` (`store.startRun`)**:
   - When `params.userEditedPaths === undefined`: preserve existing `entry.userEditedPaths` (100% compatible with existing `118` tests).
   - When `params.userEditedPaths` is explicitly provided (including `[]`): start from an empty candidate `Map` (seeded only by normalized pointers in `params.userEditedPaths`, taking values from `params.userEditedValues` or the entry's current merged model) so removing pointers or passing `[]` cleanly releases previously locked server pointers on form reset or next-draft promotion.
5. **Multi-turn operation compaction in `src/extensions/dude/lib/ag-ui-runs.mjs`**:
   - At turn start (`startRun`), when `latestBeforeStart?.rawState` already holds a materialized surface for `surfaceId`, build a single baseline operation `[{ version: '1.0', createSurface: { surfaceId, catalogId: rawEntry.catalogId, components: Object.values(rawEntry.componentsById), dataModel: rawEntry.dataModel } }]` as `priorOperations` instead of replaying every raw historical operation from prior turns!
   - Within the turn, `emit` appends incrementally onto that compacted baseline, and `store.applySnapshot` accepts the compacted `createSurface` stream cleanly while preserving `userEditedPaths`. Repeated passes (10+, 50+ turns) never hit `maxOperationsPerSurface` (`256`) or the `256 KiB` snapshot cap.
6. **Negotiated renderer capabilities in `dude_mini_app_run(op: "read")`**:
   - Store validated `forwardedProps.a2uiRendererCapabilities ?? null` on `ActiveRunRecord` and return both `a2uiRendererCapabilities` and effective `supportedCatalogIds` (intersecting renderer capabilities with `registry.supportedCatalogIds` when present, or `registry.supportedCatalogIds` otherwise) in `op: "read"`.

### 3. Additive `app.json` v1 Declarative Kind (`pack-app.mjs`, `pack-apps.mjs`, `compose.mjs`, `lint.mjs`)

- **`src/skills/dude-engine/lib/pack-app.mjs`**:
  - Import `parseA2uiMessages` from `../../../extensions/dude/lib/a2ui.mjs` and `{ createMiniAppA2uiRegistry, validateMiniAppSurfaceCapabilities }` from `../../../extensions/dude/lib/mini-app-catalog.mjs`. (Verified: `src/`, `.github/`, and `dist/.github/` all preserve this exact relative path with zero circular imports.)
  - Add optional `kind: 'iframe' | 'declarative'` (defaults to `'iframe'` when omitted) and optional `surface: string` to `MANIFEST_ALLOWED_KEYS`.
  - Enforce mutual exclusivity:
    - `kind === 'iframe'`: `entry` (relative POSIX `.html` path) required; `surface` forbidden (`invalid_manifest`).
    - `kind === 'declarative'`: `surface` (relative POSIX `.json` path, depth `<= 8`, not `app.json`, same path hygiene as `entry`) required; `entry` forbidden (`invalid_manifest`).
  - In `validatePackAppDirectory`:
    - For `kind === 'declarative'`: reject any `.html`, `.htm`, `.js`, `.mjs`, or `.css` file inside the app directory (`disallowed_asset_type`); verify `manifest.surface` exists (`missing_surface`); verify `<= 256 KiB` UTF-8 JSON with zero prototype keys; parse with `parseA2uiMessages(parsedSurface, { registry: createMiniAppA2uiRegistry(), allowPartialDegradation: false, allowIncomplete: false, maxStringBytes: 262_144 })`; require exactly one surface matching `${manifest.pack}:${manifest.id}` with a canonical `root` component and zero deleted/pending surfaces; run `validateMiniAppSurfaceCapabilities(surface, manifest.capabilities)`; return `initialSurface` (frozen validated A2UI 1.0 message array) alongside `manifest`, `revision`, `files`, and `totalBytes`.
    - For `kind === 'iframe'`: unchanged behavior (`initialSurface: null`).
- **`src/extensions/dude/lib/pack-apps.mjs`**:
  - `InstalledPackAppItem` includes `kind: manifest.kind`. For `'iframe'`, keeps `entry` and `framePath` unchanged. For `'declarative'`, sets `entry: null`, `framePath: null`, `surface: manifest.surface`, and `initialSurface: validated.initialSurface`.
  - `AvailablePackAppItem` adds `kind: manifest.kind` (still omitting `framePath` and `initialSurface`).
  - `readPackAppAsset`: if `installed.validated.manifest.kind === 'declarative'`, throws `PackAppsRuntimeError('forbidden_asset', 403, 'declarative mini-apps do not serve iframe assets')`.
- **`src/skills/dude-compose/compose.mjs` & `src/skills/dude-lint/lint.mjs`**:
  - Both already delegate directory validation to `validatePackAppDirectory`; audit all references to `manifest.entry` (zero breakage) and add tests covering declarative `add`, `refresh` (including iframe -> declarative migration removing obsolete HTML/CSS/JS files cleanly), `add-app`, `remove-app`, `verify`, and `dude-lint` Check 3d.

### 4. Canvas Frontend Implementation (Strictly Gated on `design_status: approved`)

Owned by `shadcn UI Specialist` under `.dude/memory/decisions.md`:

- **`src/extensions/dude/frontend/a2ui/catalog.jsx` & `surface.jsx`**:
  - Extend `createDefaultA2uiRendererRegistry` to accept optional `catalogs` (`{ [catalogId]: { components, protocolComponents?, functions? } }`) and return frozen `{ components, catalogs, protocolRegistry }`.
  - In `A2uiSurface` (`surface.jsx`):
    - Add optional props `maxStringBytes = A2UI_LIMITS.maxStringLength` and `surfaceContext` (carrying `{ appCapabilities }` for `dude:mini-app` widgets without coupling `surface.jsx` to Inbox or any specific app).
    - Resolve renderers honoring `node['@catalogId']` and `surface.catalogId` against `activeRegistry.catalogs` before falling back to `activeRegistry.components`.
    - Use `getA2uiPath(binding)` in `getValue` / `setValue`, pass `{ maxStringBytes }` to `parseA2uiSurface` and `setPointer`, pass optional 2nd arg `pointer` to `onChange(updated, pointer)`, and pass `node.id` as optional 3rd arg to `onAction(name, context, sourceComponentId)` (100% backward-compatible with Inbox).
    - In `ButtonRenderer` (`catalog.jsx`), support both official `action.functionCall['@call']` and legacy `action.functionCall.call`, passing `node.id` and `event.isTrusted` user-activation metadata cleanly into `onAction`.
- **`src/extensions/dude/frontend/a2ui/mini-app-catalog.jsx` (new)**:
  - Five accessible, offline-safe React widgets styled with existing `--dude-*` tokens and flat `1px` hairlines:
    - `FileDropZoneRenderer`: drag-and-drop + hidden `<input type="file">` + optional declared `samples` buttons (100% data-driven from `surface.json`); enforces `appCapabilities.fileDrop` extensions, MIME types, `maxBytes` (`<= 256 KiB`), `maxFiles` (`<= 4`), UTF-8 decoding, NUL/binary-control rejection, basename safety; shows loaded file rows + `Remove` + inline `role="alert"` errors.
    - `DiffViewerRenderer`: bounded LCS aligned line diff (`n * m > 250,000` linear fallback) with `-` / `+` / `=` visual markers, `.dude-visually-hidden` `"Removed:"` / `"Added:"` / `"Unchanged:"` labels, line counts, and plain React text rendering (zero `dangerouslySetInnerHTML`).
    - `CopyActionRenderer`: checks `'copy'` in `appCapabilities.output` (degrades calmly if absent), fail-closed user-click check (never fires on render/snapshot), enforces `<= 256 KiB`, calls `navigator.clipboard.writeText`, displays honest `role="status"` feedback.
    - `DownloadActionRenderer`: checks `'download'` in `appCapabilities.output` (degrades calmly if absent), fail-closed user-click check, validates plain basename (`<= 128` chars) and `DUDE_MINI_APP_OUTPUT_MIMES`, enforces `<= 256 KiB`, downloads via local `Blob` URL and revokes immediately, displays honest `role="status"` feedback.
    - `MarkdownPreviewRenderer`: renders `<Markdown text={content} allowLinks={false} />` inside a flat hairline container.
  - Export `MINI_APP_PROTOCOL_REGISTRY = createMiniAppA2uiRegistry()` and `MINI_APP_RENDERER_REGISTRY`.
- **`src/extensions/dude/frontend/use-canvas-data.js`**:
  - Add `readAguiSurface(threadId, surfaceId, signal)` (`GET /api/ag-ui/surfaces?threadId=...&surfaceId=...`) and `startAguiRun(runInput, { onEvent, signal })` (`POST /api/ag-ui/runs` streaming SSE through shared `parseAguiSseChunk` with `{ registry: MINI_APP_PROTOCOL_REGISTRY, allowPartialDegradation: true, allowIncomplete: true }`).
  - Keep `invokePackApp` untouched for `103` one-way iframe apps.
- **`src/extensions/dude/frontend/app.jsx` & `apps.jsx`**:
  - In `app.jsx`, maintain `declarativeDrafts` state above the `tab` switch keyed by `app.key` (`{ appRevision, dataModel, userEditedPaths, lastRunNotice }`), pruning entries whose installed revision changes or app disappears or session resets. Never write to `localStorage` or disk.
  - In `apps.jsx`, keep `PackAppHost` as the shared workspace shell (header + live `app_changed` / `app_removed` banners) dispatching to `DeclarativeAppHost` when `launched.kind === 'declarative'` and `IframePackAppHost` otherwise.
  - `DeclarativeAppHost`:
    - Uses deterministic session-scoped `threadId = 'dude-canvas'` and `surfaceId = '${launched.pack}:${launched.id}'` so tab switches, reopens, AND panel reloads hit the exact same server memory record (while server `dispose` / `reconcileInstalledApps` evicts it on session end or app change).
    - Rehydrates via `readAguiSurface(threadId, surfaceId)` on mount and whenever `/events` invalidations arrive while a run is active.
    - Merges server `surface` + `dataModel` with above-tab `declarativeDrafts` (re-applying protected `userEditedPaths` over server state without mutating server snapshots).
    - On `Button` event action: runs `evaluateA2uiChecks`, refuses if busy, generically gathers any bound `FileDropZone` files (inspecting `surface.componentsById` for `component === 'FileDropZone'` — zero app-specific field names!), extracts optional `mode`/`route`/`input` from resolved action `context`, constructs `createA2uiAction` + `RunAgentInput` (including `a2uiRendererCapabilities` and explicit `userEditedPaths`), and streams SSE events via `startAguiRun`.
    - On user-activated `setPaths` local function action: applies validated pointer updates/deletions locally to `declarativeDrafts` and reconciles `userEditedPaths` (supporting `resetUserEdits: true` so the next `POST /api/ag-ui/runs` sends explicit `userEditedPaths: []` to unlock stale pointers cleanly).
- **`src/extensions/dude/frontend/styles.css`**:
  - Add compact flat `1px` hairline styles for `.dude-miniapp-*` (dropzone, sample row, file list, diff grid/columns/markers, markdown preview, run status banner) strictly using `--dude-*` variables, placing any Tailwind utility overrides unlayered before `@media (forced-colors: active)`, with zero gradients, blur, or decorative shadows.

### 5. Prose Polisher Declarative Migration (`packs/writing/apps/dude-pack-writing-prose-polisher/`)

- Remove legacy iframe files: `index.html`, `styles.css`, `app.mjs`.
- Update `app.json` to `"kind": "declarative"`, `"surface": "surface.json"` (removing `"entry"`), keeping exact `id`, `pack`, `name`, `category`, `icon`, `keywords`, `accepts`, `routes`, `capabilities`, and `modes`.
- Author `surface.json` as an official A2UI 1.0 `createSurface` message array (`surfaceId: "writing:prose-polisher"`) composing Basic Catalog (`Column`, `Row`, `Card`, `Divider`, `Text`, `ChoicePicker`, `TextField`, `Button`) + `@catalogId: "dude:mini-app"` (`FileDropZone` with local sample drafts `release-notes-draft.md` and `pr-summary.md`, `DiffViewer`, `MarkdownPreview`, `CopyAction`, `DownloadAction`), `deriveFilename` (deriving `<stem>-polished.<ext>`), and `setPaths` (**Use revised as draft** promoting `/result/revised` into `/draft/files/0/content` and clearing `/result/revised` + `/result/notes` with `resetUserEdits: true`).

### 6. Authoring Guidance, Projections, Offline Build, and Combined E2E Verification

- **`packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md`** (`Skill Smith`): document `kind: "declarative"` + `surface` JSON + `dude:mini-app` catalog + AG-UI bidirectional runs as the default, provide a minimal declarative starter skeleton, document `kind: "iframe"` as one-way for now, keep placeholder handles only (`@dude-pack-<pack>-<slug>`).
- **`docs/pack-mini-apps.md`** (`Coder`): align human-facing quickstart, manifest reference, `dude:mini-app` catalog overview, bidirectional iteration lifecycle, and one-way iframe note; run `node .github/skills/dude-compose/compose.mjs refresh authoring --root . --no-fetch` (verifying zero machine-specific path edits in `.dude/metadata/profile.md`).
- **Offline build & gzip budget recalibration**:
  - Current baseline (`118` completion): `APP_GZIP_BUDGET_BYTES = 379_904` (`371 KiB`), shipped combined `gzip -9 -n` = `377,945 B` (`1,959 B` headroom).
  - Adding `ag-ui.mjs` SSE client + `mini-app-catalog.mjs` + `mini-app-catalog.jsx` + `DeclarativeAppHost` + CSS will intentionally exceed the remaining `1,959 B` headroom. Measure the exact built `gzip -9 -n` size of `app.js` + `app.css` and deliberately recalibrate `APP_GZIP_BUDGET_BYTES` in `scripts/dude-canvas-ui/build.test.mjs` to the smallest clean KiB boundary keeping `>= 1,024 B` BSD/GNU gzip headroom, with an explicit rationale comment.
  - Run `node scripts/build-dev.mjs` and update all 5 `app.js` / 2 `app.css` SHA-256 & raw byte-size pins (`scripts/dude-canvas-ui/build.test.mjs`, `scripts/build-dev.test.mjs`, `scripts/dude-canvas-ui/t012-installed-host.mjs`, `scripts/dude-canvas-ui/t011-browser.test.mjs`, `scripts/dude-canvas-ui/browser.test.mjs`) plus the `lib/mini-app-catalog.mjs` runtime entries in `scripts/build-dev.test.mjs` and `scripts/build-release.test.mjs`.
- **Combined Real-Pack E2E Acceptance Check (`118` + `117`) in `scripts/dude-canvas-ui/browser.test.mjs`**:
  - Clean disposable core workspace + local copy of real `packs/writing`.
  - Exercise opt-out install + non-overwriting `add-app` -> launch declarative Prose Polisher -> drop a real `> 4 KiB` UTF-8 BOM-prefixed `.md` draft -> Pass 1 AG-UI SSE run (`POST /api/ag-ui/runs` -> pointer-only prompt -> `dude_mini_app_run(op="read"|"emit"|"finish")` -> auto-populated Before/After `DiffViewer` + `MarkdownPreview` notes + editable revised prose) -> user edit + tab switch to `Workbench` and back (unsent edit preserved, agent cannot overwrite protected pointer!) -> full Canvas panel reload (`GET /api/ag-ui/surfaces` rehydration!) -> click **Use revised as draft** + Pass 2 `Rewrite with Dude` updating the same surface in place (multi-turn compaction!) -> non-destructive `Copy` & derived-filename `Download` (`sample-draft-polished.md`) -> `RUN_ERROR` idle-without-result recovery -> live refresh/remove eviction and `404`/`403` refusals -> zero external network requests, zero console/runtime errors, zero workspace file writes, zero leftovers, `dude-lint` 0 failures -> plus dedicated synthetic `kind: "iframe"` sandbox test preserving `103` coverage and Design Close visual/9-theme/5-breakpoint/`forced-colors` parity verification against `.dude/specs/117-pack-mini-app-results/design/declarative-mini-apps.html`.

## Guardrail & Continuity Checks

- **YAGNI**: Zero third-party npm packages, zero iframe two-way AG-UI plumbing (deferred until a real iframe caller exists), zero `ACTIVITY_DELTA`/`STATE_*`/`TEXT_MESSAGE_*` events, zero Prose Polisher branches in core, zero disk persistence.
- **Core/Pack independence**: Core never reads `packs/`; `mini-app-catalog.mjs` and `mini-app-catalog.jsx` are pure core-owned modules independent of optional packs.
- **Mandatory UI design gate**: `T002` and `T004` UI/visual verification are strictly gated on `design_status: approved` of `.dude/specs/117-pack-mini-app-results/design/declarative-mini-apps.html`.
- **Single-owner specialist routing**: `Coder` owns headless engine/server/pack/docs/E2E (`T001`, `T004`), `shadcn UI Specialist` owns `src/extensions/dude/frontend` (`T002`), and `Skill Smith` owns `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` (`T003`).

## Phases

1. **Phase 0 (Design Gate — outside Work tasks)**: Render, verify, review, and obtain explicit user approval (`design_status: approved`) for `.dude/specs/117-pack-mini-app-results/design/declarative-mini-apps.html`.
2. **Phase 1 (`T001` — Foundational Headless Contract & Runtime Polish)**: Shared `mini-app-catalog.mjs`, additive declarative `app.json` validation across `pack-app.mjs`/`pack-apps.mjs`/`compose.mjs`/`lint.mjs`, all 6 `118` retrospective runtime polish items, unit/contract tests, and dev/release runtime parity.
3. **Phase 2 (`T002` + `T003` — Approved Canvas UI & Authoring Skill)**: Approved declarative Canvas host + `dude:mini-app` React catalog + offline build/gzip recalibration/pin sync (`T002`, gated on `design_status: approved`), parallel with authoritative authoring skill update (`T003`).
4. **Phase 3 (`T004` — Prose Polisher Migration, Docs, Combined E2E & Design Close)**: Migrate real `writing`-pack Prose Polisher to declarative JSON, update `docs/pack-mini-apps.md`, run `compose refresh authoring`, run the combined `118` + `117` real-pack Chromium E2E test + Design Close visual parity checks + full repository verification suite.

## Risks & Mitigations

- **Existing `104`/`105` tests asserting real `writing/prose-polisher` as an iframe (`index.html`)**: `T002` keeps `packs/writing/` untouched so all existing tests stay green after `T002`; `T004` migrates `packs/writing/` and updates real-pack assertions in `pack-apps.test.mjs` and `browser.test.mjs` to declarative A2UI while preserving full `103` OOPIF iframe sandbox coverage with a dedicated synthetic `kind: "iframe"` fixture app.
- **Cross-platform BSD vs. GNU `gzip` divergence**: Keep `>= 1,024 B` positive headroom inside the recalibrated `APP_GZIP_BUDGET_BYTES` ceiling and verify both Node `zlib` and system `gzip -9 -n`.
- **Worktree pack path leakage in `.dude/metadata/profile.md`**: After running `compose refresh authoring --root . --no-fetch` in `T004`, inspect `git diff .dude/metadata/profile.md` to confirm zero machine-specific worktree path changes.
