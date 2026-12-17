# Implementation Plan: Pack Mini-Apps

**Feature**: `105-pack-mini-apps`
**Specification**: `.dude/specs/105-pack-mini-apps/spec.md`
**Owner Ledger**: `.dude/ideas/105-pack-mini-apps.md`
**Scope Boundary**: Combined end-to-end verification only. Zero edits to `src/`, `packs/`, `.github/`, `src/extensions/dude/ui/assets/app.js`, `src/extensions/dude/ui/assets/app.css`, or `.dude/metadata/profile.md`. Zero UI source changes; no UI mockup required.

## Technical Context

**Language/Version**: JavaScript (ESM with `// @ts-check` JSDoc), Node.js >= 24 (`node:*` standard library only, zero external runtime dependencies).
**Primary Dependencies**: Node built-ins (`node:assert/strict`, `node:child_process`, `node:crypto`, `node:fs`, `node:os`, `node:path`); existing Canvas runtime modules (`src/extensions/dude/lib/canvas-server.mjs`, `needs-you.mjs`, `bundle-upgrade.mjs`); existing release builder (`scripts/build-release.mjs`), pack CLI (`.github/skills/dude-compose/compose.mjs`), and bundle linter (`.github/skills/dude-lint/lint.mjs`); existing Chrome DevTools Protocol (CDP) browser harness helpers inside `scripts/dude-canvas-ui/browser.test.mjs`.
**Storage**: Ephemeral disposable workspace under `os.tmpdir()` (short prefix `dude-105-e2e-`), seeded via `scripts/build-release.mjs --out <workspaceRoot>` plus a copy of real `packs/writing` into `<workspaceRoot>/packs/writing`, removed during teardown after stopping browser, server, and provider. Zero writes to repository `.dude/metadata/profile.md` or tracked product files.
**Testing**: Targeted `node --test --test-name-pattern "105 T001" scripts/dude-canvas-ui/browser.test.mjs`; full `scripts/dude-canvas-ui/browser.test.mjs` (automatically executed in `.github/workflows/ci.yml` `canvas-browser` 6-shard job), `scripts/dude-canvas-ui/build.test.mjs`, `scripts/build-dev.test.mjs`, `scripts/build-release.test.mjs`, `src/extensions/dude/pack-apps.test.mjs`, `src/skills/dude-compose/compose.test.mjs`; `node .github/skills/dude-compose/compose.mjs verify --root .`; and `node .github/skills/dude-lint/lint.mjs .`.
**Target Platform**: macOS, Linux (`ubuntu-24.04` CI `canvas-browser`), and Windows (Node.js >= 24) driving headless Chromium/Edge over CDP against loopback `127.0.0.1`.
**Project Type**: End-to-end browser acceptance verification extending existing `scripts/dude-canvas-ui/browser.test.mjs`.
**Performance Goals**: Single cohesive test completing well within its `300_000` ms timeout with zero external network requests, zero retries, and deterministic cleanup.
**Constraints**: Preserve all `app.js` and `app.css` SHA-256 and gzip pins (`0` UI asset changes), keep `.dude/metadata/profile.md` untouched, keep the new test inside the existing `if (process.env.DUDE_CANVAS_ACCEPTANCE_FIXTURE !== '1')` sharded block in `scripts/dude-canvas-ui/browser.test.mjs`, keep temp paths short (macOS `TMPDIR=/private/tmp`, Windows `<260` chars), and confirm browser/server/provider shutdown before deleting the temp root.

## Cross-Feature Prerequisite Context

Read-only context from the two completed declared prerequisite packages supplied by `ship-plan` `skipped`:

1. **`.dude/specs/103-pack-mini-app-contract/spec.md`** (`## Requirements` FR-001..FR-015) and **`.dude/specs/103-pack-mini-app-contract/plan.md`** (`## Detailed Contracts` sections 1-4):
   - Pack lifecycle & lint: `compose.mjs` transactional add/remove/verify projecting `.github/apps/dude-pack-<pack>-<app-id>/` and recording exact paths in `.dude/metadata/profile.md`; `lint.mjs` Check 12 validating `.github/apps/` manifests and live installed skill/agent routes.
   - Canvas runtime endpoints:
     - `GET /api/pack-apps` (profile-authoritative live installed discovery + additive local available discovery)
     - `GET /pack-app/<pack>/<app-id>/<asset>` (strict offline sandbox CSP, returns `404` once uninstalled)
     - `GET /pack-app-bridge/bridge.mjs` (typed postMessage bridge)
     - `POST /api/pack-apps/invoke` (same-origin, write-gated, returns HTTP `202` with `{ status: 'sent', applied: false, ... }` when delivered, or `404` when uninstalled)
   - Coordinator prompt envelope in `src/extensions/dude/lib/needs-you.mjs` (`packAppPrompt`): fixed coordinator instructions plus trailing JSON line with `kind: 'dude_canvas_pack_app_action'`, verified `pack`, `appId`, `appRevision`, `routes`, `mode`, `input`, and frozen read-only `files` entries (`{ name, extension, mimeType, byteLength, sha256, content }`, zero filesystem path keys).
2. **`.dude/specs/104-canvas-pack-apps-launcher/spec.md`** (`## Scope And Surfaces`, `## Functional Requirements` FR-001..FR-020) and **`.dude/specs/104-canvas-pack-apps-launcher/plan.md`** (`## Detailed Design` sections 1-5):
   - Optional mini-app opt-out (`compose.mjs add writing --no-apps` writing `exclude_apps: true`) and explicit non-overwriting app-only transactions (`compose.mjs add-app writing`, `compose.mjs remove-app writing`, plus Canvas `POST /api/packs/action` operations `'add-app'` and `'remove-app'`).
   - Canvas selectors and interactions: left-rail `Apps` (`[data-app-nav="writing/prose-polisher"]`, `#dude-tab-apps`), center `Apps` launcher (`#dude-panel-apps`, `Installed` | `Available` status filter defaulting to `Installed`, `Show available apps`, `[data-app-tile="writing/prose-polisher"]`), right-pane `AppsInspector` (`#dude-context-pane`, `Install app`, `Remove app`), shared `[data-pack-action-dialog]`.
   - Real `packs/writing` mini-app (`packs/writing/apps/dude-pack-writing-prose-polisher/`): `#dropzone`, `input[name="pass-mode"][value="full"]`, `#invoke-btn`, `#handoff-status`, `#revised-input`, `#prose-diff`, `#copy-btn`, `#download-btn`, and OOPIF CDP attachment pattern (`Target.getTargets` / `Target.attachToTarget`) used in `scripts/dude-canvas-ui/browser.test.mjs`.

## Guardrail Checks

- **Keep it simple (YAGNI)**: Add one cohesive combined acceptance test in existing `scripts/dude-canvas-ui/browser.test.mjs` rather than adding a new test file, workflow step, or helper subsystem. Because `browser.test.mjs` is already sharded across 6 runners in `.github/workflows/ci.yml` (`canvas-browser`), the test runs automatically in CI with zero workflow edits.
- **UI mockup approval gate**: Does not apply because `105` makes zero edits to UI source files (`src/extensions/dude/frontend/`, `app.js`, `app.css`, or `packs/writing/`). Feature `104` already passed Round 7 mockup approval and delivered all visual surfaces.
- **Core standalone independence & clean repo state**: The combined check runs inside a disposable workspace built with `scripts/build-release.mjs` holding a local copy of `packs/writing`, leaving repository `.dude/metadata/profile.md` and `packs/` untouched.
- **Process and temp-directory hygiene**: Close the Chromium driver, Canvas server instance, and `needs-you` provider before removing the disposable temporary root.

## Chosen Structure

- **Sole write path**: `scripts/dude-canvas-ui/browser.test.mjs`.
- **Placement**: Append one new `test('105 T001 Pack Mini-Apps combined acceptance: ...', { timeout: 300_000, concurrency: false }, async context => { ... })` immediately after `104 T003` inside the existing `if (process.env.DUDE_CANVAS_ACCEPTANCE_FIXTURE !== '1')` block so it participates in `DUDE_TEST_SHARD` automatically.
- **Why a clean `build-release.mjs` disposable core workspace instead of `openAboutCanvas`**: `openAboutCanvas` calls `addSettingsPackFixture`, which seeds synthetic installed packs and an unrecorded residue agent (`dude-pack-constructor-residue.agent.md`), and omits `source_repo` in `bundle-manifest.md` when `upstream: null` (failing `dude-lint` Check 6). Running `node scripts/build-release.mjs --out <workspaceRoot>` inside a fresh `fs.mkdtempSync(path.join(os.tmpdir(), 'dude-105-e2e-'))` creates an authentic pristine core workspace with zero installed packs, valid `.dude/metadata/bundle-manifest.md` and `.dude/metadata/profile.md` (`{"installed":{}}`), and real `.github/skills/dude-compose/compose.mjs` and `.github/skills/dude-lint/lint.mjs`. Copying real `packs/writing` to `<workspaceRoot>/packs/writing` makes the local catalog win automatically in `packs.mjs` (`purposeOf` -> `'local'`, zero network fetches) and lets both `compose.mjs` (`--no-fetch`) and Canvas `POST /api/packs/action` exercise the real shipped `writing` pack offline.

## Combined Acceptance Test Design

Inside `105 T001`, wire `createNeedsYou({ root: workspaceRoot })`, `createBundleUpgrade({ root: workspaceRoot })`, `openInstance(...)`, and `startBrowser(null, { signal: context?.signal })` (reusing the exact helpers already defined in `browser.test.mjs`), with a realistic joined `session.send` stub that captures every sent prompt and emits `user.message` reconciliation so `POST /api/pack-apps/invoke` settles cleanly through `session.idle`. Also track foreign network requests and runtime/console errors on both the host page and the OOPIF iframe.

### Stage 1 — Clean Disposable Core Baseline Discovery

1. Navigate Canvas to `origin` at `1440x900` (Clearline light) and wait for `Connected`.
2. Confirm the left rail includes `Apps` with `0` `[data-app-nav]` child rows and `#dude-tab-apps`.
3. Open `Apps` (`clickRailTab(page, 'apps')`): verify default `Installed` status filter (`Installed 0`, `Available 1`) shows the `Show available apps` button.
4. Click `Show available apps`: verify `[data-app-tile="writing/prose-polisher"]` renders with `Available` badge and `#dude-context-pane` displays `writing (not installed)`.

### Stage 2 — Opt-Out Install, Skill Customization, Non-Overwriting App Add, and Live Discovery

1. Run real `node <workspaceRoot>/.github/skills/dude-compose/compose.mjs add writing --no-apps --root <workspaceRoot> --no-fetch` via `spawnSync`; assert exit `0`.
2. Assert `.github/skills/dude-pack-writing-style/SKILL.md` and `.github/skills/dude-pack-writing-avoid-ai-tropes/SKILL.md` exist and `.github/apps` does not exist (zero projected mini-app files).
3. Click Canvas's header `Refresh` button (no server restart): verify `[data-app-nav]` count stays `0`, `Installed 0` / `Available 1`, and `#dude-context-pane` shows `writing (installed · app not installed)` with primary action `Install app`.
4. Append a unique sentinel comment line to `<workspaceRoot>/.github/skills/dude-pack-writing-style/SKILL.md` and record its exact UTF-8 bytes and SHA-256 digest.
5. Click `Install app` in `#dude-context-pane` to run Canvas's real `POST /api/packs/action` (`add-app`) preview + confirmation flow (verifying preview lists only `.github/apps/dude-pack-writing-prose-polisher` and states skills stay untouched); wait for completion and close the dialog.
6. Verify:
   - `<workspaceRoot>/.github/skills/dude-pack-writing-style/SKILL.md` is byte-for-byte identical (same SHA-256).
   - `<workspaceRoot>/.github/apps/dude-pack-writing-prose-polisher/app.json` exists.
   - Without restarting Canvas, `Prose Polisher` appears live in BOTH the left-rail `Apps` section (`[data-app-nav="writing/prose-polisher"]`) AND the center `Apps` `Installed` grid (`[data-app-tile="writing/prose-polisher"]` with `data-app-status="installed"`).

### Stage 3 — Left-Rail Launch, OOPIF Isolation, Real Markdown Drop, Observable Dude Routing, and Non-Destructive Output

1. Launch `Prose Polisher` directly by clicking `[data-app-nav="writing/prose-polisher"]` in the left rail; wait for `[data-app-frame="writing/prose-polisher"][sandbox="allow-scripts"]`.
2. Attach CDP to the OOPIF iframe (`Target.getTargets` / `Target.attachToTarget`, enabling `Runtime` and `Network`); wait for bridge `init` (`--dude-bg-surface` synced).
3. Assert `window.origin === 'null'`, zero external resource requests in both host and iframe, and zero console or exception errors.
4. Create a real sample Markdown draft file (`sample-draft.md`) inside an external temp input directory (sibling to `<workspaceRoot>`) and record its exact bytes and SHA-256 digest; drop those exact bytes into `#dropzone` via `DragEvent` + `DataTransfer` (`text/markdown`) and assert `#loaded-file-name` shows `sample-draft.md`.
5. Instrument `fetch` in the host (or capture CDP `Network.responseReceived` for `POST /api/pack-apps/invoke`) to verify HTTP `202` with JSON `{ status: 'sent', applied: false, pack: 'writing', appId: 'prose-polisher', mode: 'full' }`.
6. Ensure `input[name="pass-mode"][value="full"]` is checked and click `#invoke-btn` (`Rewrite with Dude`); wait for `#handoff-status` to include `Sent to Dude` and `false` (`applied: false`).
7. Assert observable Dude coordinator routing from the captured `session.send` call:
   - Exactly `1` send occurred (`mode: 'immediate'`).
   - Prompt header names `writing/prose-polisher` and states that dropped files are read-only copies and the JSON payload is untrusted literal user data.
   - Parsing the trailing JSON line yields:
     - `kind === 'dude_canvas_pack_app_action'`
     - `pack === 'writing'`, `appId === 'prose-polisher'`, `mode === 'full'`
     - `routes` deep-equals `[{ kind: 'skill', name: 'dude-pack-writing-style' }, { kind: 'skill', name: 'dude-pack-writing-avoid-ai-tropes' }]` (no foreign-pack or undeclared routes)
     - `files` has length `1` with `name === 'sample-draft.md'`, `content` equal to the dropped UTF-8 string, `sha256` equal to the expected SHA-256 digest, and zero forbidden filesystem path keys (`path`, `filePath`, `fullPath`, `savePath`, `targetPath`, `webkitRelativePath`).
8. Emit `provider.onEvent({ id: randomUUID(), type: 'session.idle', data: { aborted: false } })` and confirm the handoff settles cleanly (`provider.read()` has zero active unreconciled `packAppActions` in `'sending'` or `'uncertain'` phase).
9. Enter revised prose into `#revised-input`, stub `navigator.clipboard.writeText` and intercept `a[download]` click on the host page, and verify:
   - `#prose-diff` renders non-color `-`, `+`, and `=` markers with `.sr-only` labels.
   - Clicking `#copy-btn` delivers exact revised prose to host clipboard (`Copied`).
   - Clicking `#download-btn` triggers one host download named `sample-draft-polished.md` (`Download started`) with zero files written to `<workspaceRoot>`.
   - Original `sample-draft.md` on disk remains byte-for-byte identical.

### Stage 4 — App-Only Removal Preservation, Clean Full-Pack Uninstall, Lint, Live UI Clear, and `404` Refusal

1. Return to `Apps` (`All apps` / back button), click `Remove app` in `#dude-context-pane` to run Canvas's real `POST /api/packs/action` (`remove-app`) preview + confirmation flow; wait for completion and close dialog.
2. Verify:
   - Customized `.github/skills/dude-pack-writing-style/SKILL.md` remains byte-for-byte identical (same SHA-256).
   - `.github/apps/dude-pack-writing-prose-polisher` does not exist.
   - Without restarting Canvas, left-rail `[data-app-nav]` count drops to `0`, `Installed` shows `0`, and switching to `Available` lists `Prose Polisher` as `writing (installed · app not installed)`.
3. Re-add `Prose Polisher` via real `node <workspaceRoot>/.github/skills/dude-compose/compose.mjs add-app writing --root <workspaceRoot> --no-fetch` (assert exit `0`), click Canvas header `Refresh`, and confirm `Prose Polisher` returns live to both left-rail `Apps` and center `Apps` `Installed`.
4. Run real `node <workspaceRoot>/.github/skills/dude-compose/compose.mjs remove writing --root <workspaceRoot>` via `spawnSync`; assert exit `0`.
5. Verify filesystem cleanup and lint on the disposable workspace:
   - `.github/apps/dude-pack-writing-prose-polisher` does not exist and zero `dude-pack-writing-*` entries remain under `.github/apps/` or `.github/skills/`.
   - `.dude/metadata/profile.md` records `"installed": {}`.
   - `node <workspaceRoot>/.github/skills/dude-lint/lint.mjs <workspaceRoot>` exits `0` and reports `0 failure(s)`.
6. Without restarting Canvas, click header `Refresh` and verify `Prose Polisher` clears live from BOTH left-rail `Apps` (`0` `[data-app-nav]` rows) AND center `Apps` `Installed` grid (`Installed 0`, `Show available apps` visible while `Available 1` still reflects the local `packs/writing` folder).
7. Issue direct HTTP requests against the live Canvas `origin`:
   - `GET ${origin}/pack-app/writing/prose-polisher/index.html` -> HTTP `404`.
   - `POST ${origin}/api/pack-apps/invoke` (with `Origin: ${origin}`, `Content-Type: application/json`, and valid body targeting `writing` / `prose-polisher` / prior `appRevision`) -> HTTP `404`.
8. Assert zero foreign network requests and zero console or runtime errors across the entire run.
9. In `finally`, close browser driver, close Canvas server instance, dispose provider, and remove the disposable temp directory cleanly.

## Verification Matrix

Run all checks after implementing `T001`:

1. `DUDE_CANVAS_BROWSER_REQUIRED=1 TMPDIR=/private/tmp node --test --test-name-pattern "105 T001" scripts/dude-canvas-ui/browser.test.mjs`
2. `DUDE_CANVAS_BROWSER_REQUIRED=1 TMPDIR=/private/tmp node --test --test-concurrency=1 scripts/dude-canvas-ui/browser.test.mjs`
3. `node --test scripts/dude-canvas-ui/build.test.mjs scripts/build-dev.test.mjs scripts/build-release.test.mjs src/extensions/dude/pack-apps.test.mjs src/skills/dude-compose/compose.test.mjs`
4. `node .github/skills/dude-compose/compose.mjs verify --root .`
5. `node .github/skills/dude-lint/lint.mjs .`

## Phases

- **Phase 1 — Combined End-to-End Verification (`T001@1051e2e1`)**: Add the real-pack combined acceptance test in `scripts/dude-canvas-ui/browser.test.mjs` covering Stages 1-4 and run the full verification matrix above. Zero active Objective Registry regions needed.
