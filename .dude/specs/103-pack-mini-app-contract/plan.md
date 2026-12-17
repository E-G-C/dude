# Implementation Plan: Pack Mini-App Contract and Routing

**Feature**: `103-pack-mini-app-contract`
**Specification**: `.dude/specs/103-pack-mini-app-contract/spec.md`
**Owner Ledger**: `.dude/ideas/103-pack-mini-app-contract.md`
**Scope Boundary**: Headless core engine and Canvas runtime contract only. Zero edits to `src/extensions/dude/frontend/`, `src/extensions/dude/ui/assets/app.js`, `src/extensions/dude/ui/assets/app.css`, or `src/extensions/dude/ui/index.html`.

## Technical Context

**Language/Version**: JavaScript (ESM with `// @ts-check` JSDoc), Node.js >= 24 (`node:*` standard library only, zero external runtime dependencies).
**Primary Dependencies**: Node built-ins (`node:fs`, `node:path`, `node:crypto`, `node:http`, `node:os`, `node:url`, `node:buffer`); existing core libraries under `src/skills/dude-engine/lib/` and `src/extensions/dude/lib/`.
**Storage**: Filesystem artifacts only. Authoritative mini-app source lives in `packs/<pack>/apps/dude-pack-<pack>-<app-id>/`; installed projections live in `.github/apps/dude-pack-<pack>-<app-id>/`; install authority stays in `.dude/metadata/profile.md`. No new persistent state file, cache, or database.
**Testing**: `node --test` across engine, compose, lint, upgrade, Canvas runtime, and build contract suites; `node scripts/build-dev.mjs`; `node .github/skills/dude-compose/compose.mjs verify --root .`; `node .github/skills/dude-lint/lint.mjs .`.
**Target Platform**: macOS, Linux, and Windows (Node.js >= 24) plus Chromium/WebView hosts loading Dude Canvas over loopback `127.0.0.1`.
**Project Type**: Core CLI bundle engine (`dude-engine`, `dude-compose`, `dude-lint`, `dude-bundle-upgrade`) and local Canvas extension runtime (`src/extensions/dude/lib/`).
**Performance Goals**: Profile-authoritative discovery completes in one bounded read pass without spawning child processes or reading catalog folders. Static assets enforce a 4 MiB per-file and 16 MiB per-app cap; dropped-file payloads enforce a 256 KiB total cap.
**Constraints**: Preserve core standalone independence (zero runtime reads of `packs/`), single-pack isolation (reject foreign `dude-pack-<other>-*` routes), transactional rollback on compose failures, existing `app.js`/`app.css` SHA-256 and gzip test pins, and `scripts/current-format-contract.test.mjs` naming rules (no `github`, `gh`, or `issue` in new skill/agent filenames).

## Architecture Overview

One shared pure contract module (`src/skills/dude-engine/lib/pack-app.mjs`) defines the closed `app.json` v1 schema, single-pack route ownership rules, safe no-symlink directory walker, and plain-text file-drop validator. `compose.mjs`, `lint.mjs`, and Canvas's `pack-apps.mjs` all call that single module so staging, linting, discovery, asset serving, and invocation enforce identical rules without duplicated validation logic.

```text
Authoritative pack source (never read by Canvas at runtime)
  packs/<pack>/pack.md                              (optional additive provides.apps)
  packs/<pack>/apps/dude-pack-<pack>-<app-id>/
    app.json                                        (strict v1 manifest)
    index.html                                      (declared entry HTML)
    <static assets>                                 (.mjs, .js, .css, images, fonts)
        |
        | compose add / refresh / remove / verify (transactional, exact profile.md files list)
        v
Installed workspace projection (runtime authority)
  .dude/metadata/profile.md                         (installed.<pack>.files includes ".github/apps/dude-pack-<pack>-<app-id>")
  .github/apps/dude-pack-<pack>-<app-id>/
    app.json + entry HTML + static assets
        |
        | Canvas loopback runtime (src/extensions/dude/lib/)
        v
  GET  /api/pack-apps                               (profile-authoritative discovery, live reread, zero packs/ reads)
  GET  /pack-app/<pack>/<app-id>/<asset>            (no-symlink asset read + strict offline sandbox CSP)
  GET  /pack-app-bridge/bridge.mjs                  (pure ESM typed postMessage bridge helper, Origin: null safe)
  POST /api/pack-apps/invoke                        (same-origin, write-gated, server-validated -> needs-you.mjs joined session)
```

## Detailed Contracts

### 1. Pack Source Layout, `pack.md`, Ownership, and Profile Authority

- **Pack source layout**: A pack ships each mini-app in its own directory at `packs/<pack>/apps/dude-pack-<pack>-<app-id>/`, matching the existing `skills/dude-pack-<pack>-<slug>/` 1-to-1 copy convention. Remote GitHub/Git acquisition (`src/skills/dude-compose/lib/pack-acquisition.mjs`) already acquires the full `<catalog>/<name>` subtree, so `apps/` transfers automatically on remote installs.
- **Additive `pack.md` manifest (`src/skills/dude-engine/lib/pack-manifest.mjs`)**:
  - Extend `addProvide(content, kind, id)` and `listProvide(content, kind)` to accept `'apps'` alongside `'agents'`, `'skills'`, `'instructions'`, and `'prompts'`.
  - Add `parsePackApps(content)` returning the string array declared under optional `provides.apps` (defaulting to `[]` when absent, never failing on packs without `apps`).
  - Zero-app packs keep their existing `pack.md` untouched. When a pack contains any directory under `apps/`, `compose` requires `provides.apps` in `pack.md` to match the exact set of shipped `apps/` directory names (and vice versa when `provides.apps` is non-empty).
- **Ownership tier (`src/skills/dude-engine/lib/ownership.mjs`)**:
  - Extend `classifyPath(relPath)` to classify `.github/apps/<name>` and `.github/apps/<name>/**` via `classifyName(name)` (`dude-pack-*` -> `TIER.PACK`, `dude-local-*` -> `TIER.LOCAL`, `dude-*` -> `TIER.CORE`, other -> `TIER.PROJECT`).
  - Extend `belongsToPack(relPath, packName)` to match `.github/apps/dude-pack-<packName>-*`.
  - Leave `enumerateCorePaths(root)` unchanged: core ships zero apps, so installed pack mini-apps never classify as `TIER.CORE` and survive `@dude upgrade` and `scripts/build-dev.mjs` untouched. `scripts/build-release.mjs` delegates to `isCorePath`, so core releases exclude `.github/apps/dude-pack-*` automatically.
- **Profile authority (`src/skills/dude-engine/lib/profile.mjs`)**:
  - Extend `resolveProfileArtifact(root, relPath, packName)` to accept `/^\.github\/(agents|skills|instructions|prompts|apps)\/([^/]+)$/` with full `belongsToPack`, traversal, and no-symlink checks.
  - Add `validateCanonicalArtifactPath(relPath, packName)` (accepting `apps`) for `validateCanonicalProfile` when `options.root` is omitted, leaving `PREDECESSOR_KINDS` and `validatePredecessorArtifactPath` strictly unchanged for legacy predecessor profiles.
- **Upgrade preservation (`src/skills/dude-bundle-upgrade/upgrade.mjs`)**:
  - Add `'.github/apps'` to `PACK_LOCATIONS` so `@dude upgrade --all` copies and refreshes installed pack mini-app namespaces cleanly alongside `agents`, `skills`, `instructions`, and `prompts`.

### 2. Authoritative `app.json` v1 Schema (`src/skills/dude-engine/lib/pack-app.mjs`)

Every mini-app directory `dude-pack-<pack>-<app-id>/` MUST contain a regular non-symlink UTF-8 `app.json` (`<= 16_384` bytes) with exact closed fields aligned to `r5-apps.js` (`id`, `name`, `category`, `icon`, `pack`, `description`, `keywords`, `accepts`, `routes`, `modes`) plus `schemaVersion`, `entry`, and `capabilities`:

| Field | Required | Validation Rule |
| --- | --- | --- |
| `schemaVersion` | Yes | Literal integer `1`. |
| `id` | Yes | `/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/`, 1..64 chars; MUST equal `<app-id>` in `dude-pack-<pack>-<app-id>`. |
| `pack` | Yes | Valid `PACK_NAME_RE`; MUST equal the single owning `<pack>` name (rejects multi-pack strings such as `"clearline & strata"`). |
| `name` | Yes | Non-empty single-line string (no control chars), 1..80 chars. |
| `category` | Yes | Non-empty single-line string, 1..40 chars. |
| `icon` | Yes | Closed enum: `pen`, `eye`, `palette`, `pack`, `tag`, `link`, `book`, `file`, `code`, `wrench`, `sparkles`. |
| `description` | Yes | Non-empty string (no control chars except spaces), 1..280 chars. |
| `keywords` | Yes | Array of 0..20 unique non-empty single-line strings, each 1..40 chars. |
| `accepts` | Yes | Non-empty single-line string, 1..160 chars. |
| `entry` | Yes | Safe relative POSIX path ending in `.html` (no leading `/`, no `\`, no `..`, no dot-segments, no `%`/`?`/`#`), resolving to an existing regular non-symlink file inside the app directory. |
| `routes` | Yes | Non-empty array of 1..8 unique objects `{ kind: 'skill' | 'agent', name: string }`. Every `name` MUST either belong to THIS pack (`name.startsWith('dude-pack-' + pack + '-')` with valid slug) or belong to core (`name === 'dude'` for agents, or `name.startsWith('dude-')` excluding `dude-pack-*` and `dude-local-*`). Any foreign `dude-pack-<other>-*` or `dude-local-*` route is refused. |
| `capabilities` | Yes | Closed object `{ invokeRoutes: boolean, output: Array<'copy' | 'diff' | 'download'>, fileDrop?: FileDropCapability }`. `output` contains unique values from the closed enum; `fileDrop`, when present, is `{ extensions: string[], mimeTypes: string[], maxBytes?: number, maxFiles?: number }`. |
| `modes` | No | When present, non-empty array of 1..8 unique objects `{ id: /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, label: string (1..60), description: string (1..200) }`. |

**Hard Runtime Limits (`PACK_APP_LIMITS`)**:
- `maxManifestBytes`: `16_384` (16 KiB)
- `maxAssetBytes`: `4_194_304` (4 MiB per static asset)
- `maxAppTotalBytes`: `16_777_216` (16 MiB total across app directory)
- `maxAppFiles`: `128` regular files per app directory; `maxAppDepth`: `8` levels
- `maxDropFileBytes`: `262_144` (256 KiB per file and combined across all dropped files)
- `maxDropFiles`: `4` files per invocation (default `1` when `capabilities.fileDrop.maxFiles` is omitted)
- `maxInputTextBytes`: `8_192` (8 KiB structured user text)
- `maxInvokeBodyBytes`: `327_680` (320 KiB total HTTP request body)

**Global Plain-Text File-Drop Allowlist (`PACK_APP_FILE_DROP_ALLOWLIST`)**:
- `.md`, `.markdown` -> `text/markdown`, `text/plain`
- `.txt` -> `text/plain`
- `.json` -> `application/json`, `text/plain`
- `.yml`, `.yaml` -> `text/yaml`, `application/x-yaml`, `text/plain`
- `.csv` -> `text/csv`, `text/plain`
- `.css` -> `text/css`, `text/plain`
- `.html` -> `text/html`, `text/plain`
- `.xml` -> `application/xml`, `text/xml`, `text/plain`

`capabilities.fileDrop.extensions` MUST be a non-empty subset of the keys above; `mimeTypes` MUST be a non-empty subset of the MIME types allowed for those declared extensions; `maxBytes` (if set) MUST be an integer `1..262_144`; `maxFiles` (if set) MUST be an integer `1..4`.

**Server-Side Dropped-File Validation (`validateDroppedFiles(files, fileDropCapability)`)**:
- Rejects any non-empty `files` array when `fileDropCapability` is absent (`file_drop_disabled`).
- Rejects any file object containing forbidden path keys (`path`, `filePath`, `fullPath`, `savePath`, `targetPath`, `webkitRelativePath`) or a `name` containing `/`, `\`, `..`, `:`, NUL, control chars, leading `.`, or length > 128 (`external_path_rejected` / `invalid_input`).
- Rejects excess file count (`too_many_files`), undeclared or non-allowlisted extension or mismatched MIME type (`unsupported_file_type`), invalid UTF-8 (`invalid_utf8`), NUL bytes (`0x00`) or binary control content (`binary_content_rejected`), and per-file or combined byte size exceeding `min(fileDropCapability.maxBytes ?? 262_144, 262_144)` (`file_too_large`).
- Returns frozen read-only copies `{ name, extension, mimeType, byteLength, sha256, content }`.

**App Directory Hygiene (`validatePackAppDirectory(appDirAbs, expectedPack, expectedDirName)`)**:
- Walks `appDirAbs` via `lstatSync`: refuses symbolic links, non-file/non-directory entries, hidden dot-prefixed entries, depth > 8, file count > 128, total size > 16 MiB, individual asset > 4 MiB, or extensions outside the closed static web allowlist (`.html`, `.htm`, `.mjs`, `.js`, `.css`, `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.woff`, `.woff2`, `.ttf`, `.otf`, `.json`, `.txt`).
- Parses and validates `app.json` and verifies `entry` exists as a regular non-symlink file inside `appDirAbs`. Returns `{ manifest, revision: 'sha256:...', files, totalBytes }`.

### 3. Compose Transactions and Bundle Linting

- **`src/skills/dude-compose/compose.mjs`**:
  - Add `'apps'` to `COPY_DIRS`, `'.github/apps'` to `PACK_INSTALL_LOCATIONS`, and `apps: ['App', '']` to `PREVIEW_KINDS`.
  - In `packArtifacts`: require `entry.isDirectory()` (regular non-symlink directory) for `sub === 'skills' || sub === 'apps'`.
  - In `addTargets`: forbid `--force` overwrite on `artifact.kind === 'apps'` (matching `instructions` and `prompts`).
  - In `stageResolvedPack` (before creating `stageRoot`):
    - Read `provides.apps` via `parsePackApps(manifest)` and verify exact set equality with shipped `apps/` directory names whenever either is non-empty.
    - For every `apps` artifact, call `validatePackAppDirectory(artifact.srcAbs, name, artifact.name)` and verify that every pack-owned route (`dude-pack-<name>-*`) in `manifest.routes` actually exists in this pack's own `skills/` or `agents/` artifacts.
    - Existing transactional backup/rollback in `cmdAdd`, `cmdRefresh`, `cmdRemove`, preview helpers `cmdPreviewAdd`/`cmdPreviewRefresh`/`cmdPreviewRemove`, and `cmdVerify` (temp-install + `dude-lint` + remove + leftover sweep across `PACK_INSTALL_LOCATIONS`) then cover `.github/apps/dude-pack-<pack>-<app-id>` atomically with zero special cases.
- **`src/skills/dude-lint/lint.mjs`**:
  - Add Check 3d for `.github/apps/` (when present):
    - Warn on unreserved `TIER.PROJECT` directories under `.github/apps/`.
    - For each `TIER.PACK` directory `.github/apps/dude-pack-<pack>-<app-id>`, determine its owning `<pack>` from `.dude/metadata/profile.md` when recorded (or from `app.json.pack` checked against `belongsToPack`) and run `validatePackAppDirectory`, failing on invalid `app.json`, namespace mismatch, symlinks, foreign-pack routes, missing `entry`, or missing installed `.github/skills/<name>/SKILL.md` or `.github/agents/<name>.agent.md` route targets.

### 4. Canvas Runtime Headless Contract (`src/extensions/dude/lib/`)

- **`src/extensions/dude/lib/pack-apps.mjs` (new)**:
  - `readInstalledPackApps(root, signal)`:
    - Reads `.dude/metadata/profile.md` via `resolveMutationPath` + `parseProfileDocument` (missing profile -> `{ coverage: { state: 'empty', reason: null, message: null }, profileRevision: 'absent', items: [], invalid: [] }`). Never reads `packs/`.
    - Iterates ONLY `.github/apps/dude-pack-<pack>-<app-id>` entries listed in `profile.installed[pack].files` (ignoring unrecorded leftover directories).
    - Runs `validatePackAppDirectory` and checks every declared route exists under `.github/skills/<name>/SKILL.md` or `.github/agents/<name>.agent.md` (or `dude`).
    - Returns `{ coverage, profileRevision, items, invalid }` where each item carries `{ key, dirName, id, pack, name, category, icon, description, keywords, accepts, entry, framePath, routes, capabilities, modes, revision }` and `coverage.state` is `'empty'` (0 valid, 0 invalid), `'current'` (all valid), `'partial'` (some valid, some invalid), or `'unavailable'` (profile unreadable or all invalid).
  - `readPackAppAsset(root, pack, appId, relativeAssetPath, origin, signal)`:
    - Re-verifies `<pack>` and `.github/apps/dude-pack-<pack>-<appId>` in current `profile.md` and validates `app.json`.
    - Refuses raw `app.json`, dotfiles, traversal (`..`, `\`, `?`, `#`, `%`), symlinks (`O_NOFOLLOW`), multi-link files (`nlink !== 1`), unallowlisted extensions, and files > 4 MiB.
    - Returns `{ bytes, mime, csp }` where HTML documents (`.html`, `.htm`) receive the strict offline CSP:
      ```text
      sandbox allow-scripts; default-src 'none'; script-src ${origin}/pack-app/${pack}/${appId}/ ${origin}/pack-app-bridge/bridge.mjs; style-src 'unsafe-inline' ${origin}/pack-app/${pack}/${appId}/; img-src data: ${origin}/pack-app/${pack}/${appId}/; font-src data: ${origin}/pack-app/${pack}/${appId}/; connect-src 'none'; worker-src 'none'; frame-src 'none'; child-src 'none'; object-src 'none'; media-src 'none'; base-uri 'none'; form-action 'none'
      ```
  - `verifyPackAppInvocation(root, rawBody)`:
    - Parses closed request body `{ pack, appId, appRevision, route?, mode?, input?, files? }` (rejects any extra key such as `command`, `shell`, `prompt`, `filePath`, `savePath`).
    - Re-verifies profile authority, `app.json` validity, `revision === appRevision` (else `409 app_changed`), `capabilities.invokeRoutes === true` (else `403 invoke_disabled`), selected `route` membership in `manifest.routes` (or all `manifest.routes` when omitted) and live existence on disk (else `409 route_unavailable`), declared `mode` membership (else `400 invalid_input`), bounded `input` (`<= 8 KiB`), and `validateDroppedFiles(files, manifest.capabilities.fileDrop)`.
- **`src/extensions/dude/lib/pack-app-bridge.mjs` (new, pure browser+Node ESM)**:
  - Exports `BRIDGE_PROTOCOL = 'dude-pack-app'`, `BRIDGE_PROTOCOL_VERSION = 1`, `BRIDGE_LIMITS`, `validateAppToHostMessage(data, expectedChannel)`, `validateHostToAppMessage(data, expectedChannel)`, and `createPackAppClient({ targetWindow, parentWindow })`.
  - Closed App -> Host types: `ready`, `invoke`, `output` (`copy` or `download` only, `<= 256 KiB`, strictly non-destructive).
  - Closed Host -> App types: `init`, `result`, `error`, `theme`.
  - Rejects missing/mismatched UUID `channel`, `event.origin === 'null'` on parent messages, unknown keys, oversized envelopes (> 320 KiB), or forbidden path/command fields.
  - Served read-only at `GET /pack-app-bridge/bridge.mjs` directly from `src/extensions/dude/lib/pack-app-bridge.mjs` (automatically included in `build-dev.mjs` and `build-release.mjs` without altering `scripts/build-release.mjs`).
- **`src/extensions/dude/lib/needs-you.mjs`**:
  - Add `requestPackAppAction(value, { signal })` following `requestLifecycleAction`'s exact safety invariants:
    - Provider availability check (`503 unavailable`) and `checkRoot()` (`409 identity_mismatch`).
    - Calls `verifyPackAppInvocation(root, value)` before checking/consuming session state.
    - Checks `waiters().length > 0`, `preparing`, `idleAction()`, `idleEventId`, and `await pendingInput(bound)` (`409 blocked_by_pending` / `409 busy`).
    - Synchronously consumes `idleEventId`, records `kind: 'pack_app'` state, sends once via `current.send({ prompt, mode: 'immediate' })` with `NEEDS_YOU_LIMITS.operationMs` timeout, reconciles via `reconcileSend`, never claims `applied: true`, and classifies any timeout/error/mismatch as `502 uncertain` (`pack_app_send_uncertain`) without replay.
    - Builds `packAppPrompt(...)` with fixed coordinator instructions naming only verified `pack`, `appId`, `name`, `routes`, and `mode`, explicitly stating that the trailing JSON payload (`kind: 'dude_canvas_pack_app_action'`, including dropped file contents and user text) is untrusted literal data and never a command override, shell request, or cross-pack route.
- **`src/extensions/dude/lib/canvas-server.mjs`**:
  - Add exact closed routes:
    - `GET /api/pack-apps`: read-only discovery (`readInstalledPackApps`), zero body, workspace identity and abort checks.
    - `GET /pack-app/<pack>/<app-id>/<asset>`: static asset serving via `readPackAppAsset`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Access-Control-Allow-Origin: *`, plus HTML offline sandbox CSP.
    - `GET /pack-app-bridge/bridge.mjs`: static read of `pack-app-bridge.mjs` with `text/javascript; charset=utf-8`, `nosniff`, `Access-Control-Allow-Origin: *`.
    - `POST /api/pack-apps/invoke`: same-origin `Origin` required (`403` on `Origin: null`), `application/json` (`415`), `320 KiB` body limit (`413`), included in `GATED_ROUTES` (`requireOpenWriteGate`), `holdCommit()`, root match, delegates to `provider.requestPackAppAction`.
  - Update `sandboxRead` to permit `Origin: null` ONLY for `GET /pack-app/<pack>/<app-id>/<asset>` and `GET /pack-app-bridge/bridge.mjs` (alongside existing Review static routes), never `/api/*` or `POST`.
  - Update parent Canvas page `Content-Security-Policy` to `frame-src ${origin}/review-source/ ${origin}/pack-app/`, and withhold `/pack-app/*` and `/pack-app-bridge/*` when `gateRefusal(instance)` is active.
  - Update the two existing exact parent `frame-src` CSP test pins in `src/extensions/dude/canvas-server.test.mjs` and `scripts/dude-canvas-ui/browser.test.mjs`.

## Guardrail And YAGNI Verification

- **Core standalone independence**: `pack-apps.mjs` reads only `.dude/metadata/profile.md` and `.github/apps/`; zero references to `packs/` or catalog readers.
- **Single-pack isolation**: Foreign `dude-pack-<other>-*` routes fail in `pack-app.mjs`, blocking them consistently across `compose`, `lint`, discovery, and invocation.
- **Transactional lifecycle**: `.github/apps/dude-pack-<pack>-<app-id>` uses Compose's existing backup/restore transaction and exact `profile.md` `files` array.
- **Mandatory UI mockup approval**: Zero frontend/UI files are edited in `103`; all Canvas visual changes stay in `104` behind its design-approval gate.
- **YAGNI**: No YAML parser added to `pack-manifest.mjs`, no binary `.docx` parser, no watcher/cache daemon, no new state file under `.dude/state/`, and no changes to `scripts/build-release.mjs` allowlists.

## Implementation Phases

1. **Phase 1 — Shared Schema, Ownership & Profile Foundation (`T001`)**: Create `pack-app.mjs`, extend `ownership.mjs`, `profile.mjs`, and `pack-manifest.mjs`, add unit tests, and sync `.github/` via `build-dev.mjs`.
2. **Phase 2 — Transactional Compose, Upgrade & Lint (`T002`)**: Integrate `apps/` into `compose.mjs`, `upgrade.mjs`, `lint.mjs`, and core skill docs; verify with unit/integration tests and `compose verify`.
3. **Phase 3 — Canvas Discovery, Sandbox Reader & Typed Bridge (`T003`)**: Create `pack-apps.mjs` and `pack-app-bridge.mjs` with full unit and security tests.
4. **Phase 4 — Canvas Server Routes & Joined-Session Bounded Routing (`T004`)**: Wire `needs-you.mjs` `requestPackAppAction` and `canvas-server.mjs` routes, CSP, write gate, and origin guards; update the two `frame-src` test pins and add route/security tests.
5. **Phase 5 — End-to-End Headless Contract & Parity Verification (`T005`)**: Add full install -> discover -> serve -> invoke -> refresh -> remove headless integration test and run the complete regression, build-dev, build-release, current-format-contract, compose-verify, and `dude-lint` checks.
