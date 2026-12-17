<!-- audit log: .dude/ideas/103-pack-mini-app-contract.md#coordinator-log -->
# Tasks: Pack Mini-App Contract and Routing

**Feature**: `103-pack-mini-app-contract`
**Spec**: `.dude/specs/103-pack-mini-app-contract/spec.md`
**Plan**: `.dude/specs/103-pack-mini-app-contract/plan.md`

## Phase 1: Foundational Schema, Ownership, and Profile Authority

- [x] T001@103a01f1 [US1] Implement shared pack mini-app schema, ownership tier, profile path validation, and manifest helpers
  - Goal: Establish the single source of truth for mini-app declarations (`app.json` v1), single-pack route ownership, app directory hygiene, plain-text file-drop validation, `.github/apps/dude-pack-*` ownership classification, canonical profile path resolution, and additive `pack.md` `provides.apps` parsing.
  - Scope details:
    - Create `src/skills/dude-engine/lib/pack-app.mjs` exporting `PACK_APP_LIMITS`, `PACK_APP_ICONS`, `PACK_APP_OUTPUTS`, `PACK_APP_FILE_DROP_ALLOWLIST`, `PACK_APP_STATIC_MIME`, `parsePackAppManifest(bytes, { expectedPack, expectedId })`, `validatePackAppDirectory(appDirAbs, expectedPack, expectedDirName)`, `validatePackAppRoute(route, packName)`, and `validateDroppedFiles(files, fileDropCapability)` (enforcing 256 KiB per-file/combined cap, max 4 files, closed UTF-8 text extensions and matching MIME types, zero NUL/binary content, sanitized plain basenames, and rejection of any caller-supplied path fields).
    - Update `src/skills/dude-engine/lib/ownership.mjs`: classify `.github/apps/<name>(/.*)?` via `classifyName(name)` in `classifyPath`, extend `belongsToPack` for `.github/apps/dude-pack-<pack>-*`, and keep `enumerateCorePaths` excluding pack apps.
    - Update `src/skills/dude-engine/lib/profile.mjs`: allow `.github/apps/dude-pack-<pack>-<slug>` in `resolveProfileArtifact` and add `validateCanonicalArtifactPath` for `validateCanonicalProfile` without `options.root`, leaving predecessor profile conversion (`PREDECESSOR_KINDS`) unchanged.
    - Update `src/skills/dude-engine/lib/pack-manifest.mjs`: allow `'apps'` in `addProvide` / `listProvide` and export `parsePackApps(content)` returning optional `provides.apps` (`[]` when absent).
    - Add unit tests in `src/skills/dude-engine/lib/pack-app.test.mjs` and extend `ownership.test.mjs`, `profile.test.mjs`, and `pack-manifest.test.mjs`; sync `.github/` via `node scripts/build-dev.mjs`.
  - Writer paths:
    - `src/skills/dude-engine/lib/pack-app.mjs`
    - `src/skills/dude-engine/lib/pack-app.test.mjs`
    - `src/skills/dude-engine/lib/ownership.mjs`
    - `src/skills/dude-engine/lib/ownership.test.mjs`
    - `src/skills/dude-engine/lib/profile.mjs`
    - `src/skills/dude-engine/lib/profile.test.mjs`
    - `src/skills/dude-engine/lib/pack-manifest.mjs`
    - `src/skills/dude-engine/lib/pack-manifest.test.mjs`
    - `.github/skills/dude-engine/lib/pack-app.mjs`
    - `.github/skills/dude-engine/lib/ownership.mjs`
    - `.github/skills/dude-engine/lib/profile.mjs`
    - `.github/skills/dude-engine/lib/pack-manifest.mjs`
  - Verification commands:
    - `node scripts/build-dev.mjs`
    - `node --test src/skills/dude-engine/lib/pack-app.test.mjs src/skills/dude-engine/lib/ownership.test.mjs src/skills/dude-engine/lib/profile.test.mjs src/skills/dude-engine/lib/pack-manifest.test.mjs`
    - `node .github/skills/dude-lint/lint.mjs .`

## Phase 2: Transactional Pack Lifecycle, Upgrade Preservation, and Lint

- [x] T002@103b02e2 [US1] Extend compose transactions, bundle upgrade preservation, and dude-lint validation for pack mini-apps
    deps: T001@103a01f1
  - Goal: Project pack mini-apps transactionally across `compose add`, `refresh`, `remove`, `--dry-run`, and `verify`, preserve them across `@dude upgrade`, and validate installed `.github/apps/` in `dude-lint` while keeping zero-app packs unchanged.
  - Scope details:
    - Update `src/skills/dude-compose/compose.mjs`: add `'apps'` to `COPY_DIRS`, `'.github/apps'` to `PACK_INSTALL_LOCATIONS`, and `apps: ['App', '']` to `PREVIEW_KINDS`; require regular non-symlink directories for `apps` in `packArtifacts`; forbid `--force` overwrite for `apps` in `addTargets`; in `stageResolvedPack`, validate `provides.apps` exact-set consistency, call `validatePackAppDirectory`, and confirm every pack-owned route (`dude-pack-<name>-*`) exists in that pack's own `skills/` or `agents/` artifacts before creating `stageRoot`.
    - Update `src/skills/dude-bundle-upgrade/upgrade.mjs`: add `'.github/apps'` to `PACK_LOCATIONS` so core upgrades preserve pack mini-apps and `--all` refreshes them cleanly.
    - Update `src/skills/dude-lint/lint.mjs`: add `.github/apps/` check warning on unreserved project-tier entries and validating every `TIER.PACK` directory with `validatePackAppDirectory` plus live existence of declared installed `.github/skills/<name>/SKILL.md` or `.github/agents/<name>.agent.md` routes.
    - Concisely document `.github/apps/` in `src/skills/dude-compose/SKILL.md` and `src/skills/dude-lint/SKILL.md` using placeholder `<pack>` / `<app-id>` forms and preserving all existing `scripts/current-format-contract.test.mjs` prose checks.
    - Extend `src/skills/dude-compose/compose.test.mjs`, `src/skills/dude-lint/lint.test.mjs`, `src/skills/dude-bundle-upgrade/upgrade.test.mjs`, and `scripts/build-release.test.mjs` (confirming `isReleaseFile` excludes `.github/apps/dude-pack-*`); sync `.github/` via `node scripts/build-dev.mjs`.
  - Writer paths:
    - `src/skills/dude-compose/compose.mjs`
    - `src/skills/dude-compose/compose.test.mjs`
    - `src/skills/dude-compose/SKILL.md`
    - `src/skills/dude-bundle-upgrade/upgrade.mjs`
    - `src/skills/dude-bundle-upgrade/upgrade.test.mjs`
    - `src/skills/dude-lint/lint.mjs`
    - `src/skills/dude-lint/lint.test.mjs`
    - `src/skills/dude-lint/SKILL.md`
    - `scripts/build-release.test.mjs`
    - `.github/skills/dude-compose/compose.mjs`
    - `.github/skills/dude-compose/SKILL.md`
    - `.github/skills/dude-bundle-upgrade/upgrade.mjs`
    - `.github/skills/dude-lint/lint.mjs`
    - `.github/skills/dude-lint/SKILL.md`
  - Verification commands:
    - `node scripts/build-dev.mjs`
    - `node --test src/skills/dude-compose/compose.test.mjs src/skills/dude-lint/lint.test.mjs src/skills/dude-bundle-upgrade/upgrade.test.mjs scripts/build-release.test.mjs`
    - `node .github/skills/dude-compose/compose.mjs verify --root .`
    - `node .github/skills/dude-lint/lint.mjs .`

## Phase 3: Profile-Authoritative Discovery, Sandbox Reader, and Typed Host Bridge

- [x] T003@103c03d3 [US2] Implement profile-authoritative mini-app discovery, sandboxed asset serving helper, and typed postMessage bridge
    deps: T001@103a01f1
  - Goal: Build the Canvas library modules that discover installed mini-apps solely from `.dude/metadata/profile.md` and `.github/apps/`, read static assets safely under a strict offline sandbox CSP, verify invocations server-side, and provide the closed typed `postMessage` bridge protocol.
  - Scope details:
    - Create `src/extensions/dude/lib/pack-apps.mjs` implementing:
      - `readInstalledPackApps(root, signal)` reading only `.dude/metadata/profile.md`, recorded `.github/apps/dude-pack-<pack>-<app-id>/app.json`, and installed `.github/{skills,agents}` routes (zero `packs/` reads; ignoring unrecorded leftover directories; returning explicit `coverage` states `empty`, `current`, `partial`, `unavailable`).
      - `readPackAppAsset(root, pack, appId, relativeAssetPath, origin, signal)` re-verifying profile authority and `app.json`, enforcing `O_NOFOLLOW`, `nlink === 1`, allowlisted static asset types (refusing `app.json`, dotfiles, traversal, symlinks, >4 MiB), and building the strict offline HTML CSP (`sandbox allow-scripts; default-src 'none'; script-src ...; connect-src 'none'; ...`).
      - `verifyPackAppInvocation(root, rawBody)` validating closed invocation keys, live profile authority, exact `appRevision` match (`app_changed`), `invokeRoutes`, route membership and existence (`route_unavailable`), declared `mode` membership, `<= 8 KiB` `input`, and server-side `validateDroppedFiles`.
    - Create `src/extensions/dude/lib/pack-app-bridge.mjs` (pure dependency-free browser+Node ESM) exporting `BRIDGE_PROTOCOL`, `BRIDGE_PROTOCOL_VERSION`, `BRIDGE_LIMITS`, `validateAppToHostMessage`, `validateHostToAppMessage`, and `createPackAppClient` bound to a per-launch UUID channel and verified non-null parent origin.
    - Add unit and security tests in `src/extensions/dude/pack-apps.test.mjs` and `src/extensions/dude/pack-app-bridge.test.mjs`; sync `.github/` via `node scripts/build-dev.mjs`.
  - Writer paths:
    - `src/extensions/dude/lib/pack-apps.mjs`
    - `src/extensions/dude/lib/pack-app-bridge.mjs`
    - `src/extensions/dude/pack-apps.test.mjs`
    - `src/extensions/dude/pack-app-bridge.test.mjs`
    - `.github/extensions/dude/lib/pack-apps.mjs`
    - `.github/extensions/dude/lib/pack-app-bridge.mjs`
  - Verification commands:
    - `node scripts/build-dev.mjs`
    - `node --test src/extensions/dude/pack-apps.test.mjs src/extensions/dude/pack-app-bridge.test.mjs`
    - `node .github/skills/dude-lint/lint.mjs .`

## Phase 4: Headless Canvas Server Endpoints and Bounded Joined-Session Routing

- [x] T004@103d04c4 [US3] Wire headless Canvas server endpoints and joined-session bounded Dude routing for pack mini-apps
    deps: T002@103b02e2, T003@103c03d3
  - Goal: Expose headless HTTP routes on the Canvas loopback server for mini-app discovery, offline sandboxed asset serving, bridge helper serving, and coordinator-owned Dude routing invocation without modifying any Canvas frontend UI files.
  - Scope details:
    - Update `src/extensions/dude/lib/needs-you.mjs`: add `requestPackAppAction(value, { signal })` reusing the joined session's exact root-identity, pending-waiter, idle-boundary (`idleEventId`), queued-input (`pendingInput`), active-action exclusion, timeout, `reconcileSend`, and `pack_app_send_uncertain` guards; construct `packAppPrompt(...)` targeting only verified declared routes with user text and dropped file copies fenced strictly as untrusted JSON data.
    - Update `src/extensions/dude/lib/canvas-server.mjs`:
      - Add `GET /api/pack-apps`, `GET /pack-app/<pack>/<app-id>/<asset>`, `GET /pack-app-bridge/bridge.mjs`, and `POST /api/pack-apps/invoke` (same-origin `Origin`, `application/json`, `320 KiB` cap, `GATED_ROUTES` update write gate, `holdCommit()`, root match).
      - Extend `sandboxRead` to allow `Origin: null` only for `GET /pack-app/<pack>/<app-id>/<asset>` and `GET /pack-app-bridge/bridge.mjs` (never `/api/*` or `POST`).
      - Extend parent Canvas asset `Content-Security-Policy` to `frame-src ${origin}/review-source/ ${origin}/pack-app/`, and withhold `/pack-app/*` and `/pack-app-bridge/*` while the update write gate is closed.
      - Keep `src/extensions/dude/frontend/`, `ui/assets/app.js`, `ui/assets/app.css`, and `ui/index.html` completely untouched.
    - Extend `src/extensions/dude/needs-you.test.mjs` and `src/extensions/dude/canvas-server.test.mjs` (including updating the parent `frame-src` CSP pin and testing all isolation, origin, file-drop, revision, routing, session-guard, and write-gate cases), and update the parent `frame-src` CSP assertion in `scripts/dude-canvas-ui/browser.test.mjs`; sync `.github/` via `node scripts/build-dev.mjs`.
  - Writer paths:
    - `src/extensions/dude/lib/needs-you.mjs`
    - `src/extensions/dude/lib/canvas-server.mjs`
    - `src/extensions/dude/needs-you.test.mjs`
    - `src/extensions/dude/canvas-server.test.mjs`
    - `scripts/dude-canvas-ui/browser.test.mjs`
    - `.github/extensions/dude/lib/needs-you.mjs`
    - `.github/extensions/dude/lib/canvas-server.mjs`
  - Verification commands:
    - `node scripts/build-dev.mjs`
    - `node --test src/extensions/dude/needs-you.test.mjs src/extensions/dude/canvas-server.test.mjs src/extensions/dude/pack-apps.test.mjs src/extensions/dude/pack-app-bridge.test.mjs`
    - `node .github/skills/dude-lint/lint.mjs .`

## Phase 5: End-to-End Headless Contract Verification and Parity Check

- [x] T005@103e05b5 [US4] Add end-to-end headless contract verification and confirm core dev/release parity
    deps: T004@103d04c4
  - Goal: Prove the complete headless lifecycle (`compose add` -> `dude-lint` -> live discovery -> sandboxed asset + CSP + bridge serving -> bounded Dude routed invocation with dropped `.md` file -> `compose refresh` revision update -> `compose remove` live empty state and `404` cleanup) and confirm zero core/release/UI regressions.
  - Scope details:
    - Add an end-to-end headless integration test in `src/extensions/dude/pack-apps.test.mjs` exercising a disposable Prose Polisher-shaped fixture pack through real `compose` transactions and a live `canvas-server` + `needs-you` provider instance without any `packs/` directory readable at discovery/runtime, proving valid `.md` dispatch, rejection of `.docx`/binary/NUL/oversized/external-path/foreign-route/stale-revision requests, live refresh reflection, and clean removal with zero leftovers.
    - Run the full affected unit, integration, contract, dev-parity, release-parity, UI-bundle-pin, compose-verify, and `dude-lint` checks.
  - Writer paths:
    - `src/extensions/dude/pack-apps.test.mjs`
  - Verification commands:
    - `node scripts/build-dev.mjs`
    - `node --test src/extensions/dude/pack-apps.test.mjs src/extensions/dude/pack-app-bridge.test.mjs src/extensions/dude/canvas-server.test.mjs src/extensions/dude/needs-you.test.mjs src/skills/dude-compose/compose.test.mjs src/skills/dude-lint/lint.test.mjs src/skills/dude-bundle-upgrade/upgrade.test.mjs src/skills/dude-engine/lib/pack-app.test.mjs src/skills/dude-engine/lib/ownership.test.mjs src/skills/dude-engine/lib/profile.test.mjs src/skills/dude-engine/lib/pack-manifest.test.mjs scripts/build-dev.test.mjs scripts/build-release.test.mjs scripts/current-format-contract.test.mjs scripts/dude-canvas-ui/build.test.mjs`
    - `node .github/skills/dude-compose/compose.mjs verify --root .`
    - `node .github/skills/dude-lint/lint.mjs .`

## Lightweight Execution History

- dude-run-event: {"basis":{"action":"execute-task","assumptionIdentities":[],"evidenceAcquisitionIdentities":[],"materialInputs":{"checks":["verification"],"operations":["execute-task"],"targets":[".github/skills/dude-engine/lib/ownership.mjs",".github/skills/dude-engine/lib/pack-app.mjs",".github/skills/dude-engine/lib/pack-manifest.mjs",".github/skills/dude-engine/lib/profile.mjs","src/skills/dude-engine/lib/ownership.mjs","src/skills/dude-engine/lib/ownership.test.mjs","src/skills/dude-engine/lib/pack-app.mjs","src/skills/dude-engine/lib/pack-app.test.mjs","src/skills/dude-engine/lib/pack-manifest.mjs","src/skills/dude-engine/lib/pack-manifest.test.mjs","src/skills/dude-engine/lib/profile.mjs","src/skills/dude-engine/lib/profile.test.mjs"]},"mechanismIdentities":[],"target":{"lane":"lightweight","specPath":".dude/specs/103-pack-mini-app-contract/spec.md","taskKey":"T001@103a01f1"},"validationPlanIdentities":[],"version":1},"eventHash":"150dd788278b32eb1eb7e94b28d0a95be15be8ed3bc93e871930cf29de3125c1","occurrence":{"attemptIdentity":"183f2986cbe59fa0ce7a0187891e82a5c917521a8c5ffb123ba740e0b544f120","authorizationEvidenceHash":"fc74275a3f770ded953740745d7acc78df8d85334d708c682e8c6b45522b7296","basisIdentity":"e7b52699eca41b52e5597fc1820adfa538701fddf4dc7625328b831a109a9e9e","chronology":{"attemptOrdinal":1},"disposition":"accepted","resultIdentity":"39f4172de1492904e012cc3aa8f7bb2de2fd05956a902c5f2a553eab7a87e3f3","version":1},"occurrenceIdentity":"5b58126bc10b1fee3e2ea0e56a4f9afa615cd4b5ebae6477e1643e156eaa4a2d","reviewEnvelopeIdentity":"f0614ddec1d39663d41d6cfd0efd0d46da054a01b2de86096e9b9ebcee233e5f","target":{"lane":"lightweight","specPath":".dude/specs/103-pack-mini-app-contract/spec.md","taskKey":"T001@103a01f1"},"type":"approach-occurrence","verificationEnvelopeIdentity":"0be4793877c1f5d6ecc40b5a6275cb0d0871ca389457d3f592de365b96986cba","version":1}
- dude-run-event: {"basis":{"action":"execute-task","assumptionIdentities":[],"evidenceAcquisitionIdentities":[],"materialInputs":{"checks":["verification"],"operations":["execute-task"],"targets":[".github/skills/dude-bundle-upgrade/upgrade.mjs",".github/skills/dude-compose/SKILL.md",".github/skills/dude-compose/compose.mjs",".github/skills/dude-lint/SKILL.md",".github/skills/dude-lint/lint.mjs","scripts/build-release.test.mjs","src/skills/dude-bundle-upgrade/upgrade.mjs","src/skills/dude-bundle-upgrade/upgrade.test.mjs","src/skills/dude-compose/SKILL.md","src/skills/dude-compose/compose.mjs","src/skills/dude-compose/compose.test.mjs","src/skills/dude-lint/SKILL.md","src/skills/dude-lint/lint.mjs","src/skills/dude-lint/lint.test.mjs"]},"mechanismIdentities":[],"target":{"lane":"lightweight","specPath":".dude/specs/103-pack-mini-app-contract/spec.md","taskKey":"T002@103b02e2"},"validationPlanIdentities":[],"version":1},"eventHash":"d689357e33fb4463117e5abd5ef1265c6335762aa16125992a9659df16fbbb69","occurrence":{"attemptIdentity":"1f191a1c281b4eb1c2e246dccdfa97a95f816540f2714136616ac81c7f313233","authorizationEvidenceHash":"88228cc19a2c3b2170c1ed16d27a257df5d3d86d33e0960a2197af68ced93023","basisIdentity":"5593ff70008f971067b331d4dc7f8cd67da89f5befe15ebb9afed488fd5c586e","chronology":{"attemptOrdinal":2},"disposition":"accepted","resultIdentity":"a9fbd6fd48190536e02a6901048dcffd80e3f384718adcd8b142b53df6052bc0","version":1},"occurrenceIdentity":"85417ee9ac6a0a582895472c86efa6c9cd9f97c4c29b0f390cb8aaee39db694d","reviewEnvelopeIdentity":"e427dc353793ba34c26a2f144f2cdc719724539c062e6330987e627eed2cf537","target":{"lane":"lightweight","specPath":".dude/specs/103-pack-mini-app-contract/spec.md","taskKey":"T002@103b02e2"},"type":"approach-occurrence","verificationEnvelopeIdentity":"b5b27466aa7dccfa1b70c3985ac7302abb464bdc3bff4a8231194c7c66c9d51e","version":1}
- dude-run-event: {"basis":{"action":"execute-task","assumptionIdentities":[],"evidenceAcquisitionIdentities":[],"materialInputs":{"checks":["verification"],"operations":["execute-task"],"targets":[".github/extensions/dude/lib/pack-app-bridge.mjs",".github/extensions/dude/lib/pack-apps.mjs","src/extensions/dude/lib/pack-app-bridge.mjs","src/extensions/dude/lib/pack-apps.mjs","src/extensions/dude/pack-app-bridge.test.mjs","src/extensions/dude/pack-apps.test.mjs"]},"mechanismIdentities":[],"target":{"lane":"lightweight","specPath":".dude/specs/103-pack-mini-app-contract/spec.md","taskKey":"T003@103c03d3"},"validationPlanIdentities":[],"version":1},"eventHash":"687342d7e08f5c70f445ffbfae101a7c0a7e5e3c1e835a88bdf90eee64fb9d05","occurrence":{"attemptIdentity":"ea48c80f891527fe758508ea41a4f3d3c245829e02d99c4e696e36437023805b","authorizationEvidenceHash":"537d1c2210a7f97d413c86d6add459263c75e881bcd94be946dceee4b2c1f34c","basisIdentity":"a6de100687da2423c90c5a820c559664c228cf02db01548dc1f142efa7cc175d","chronology":{"attemptOrdinal":3},"disposition":"accepted","resultIdentity":"07c968b5386527d4a07c7625b6a108b16ca73b3aa5b15205af8d70b83e9e72cf","version":1},"occurrenceIdentity":"ddc47a66cd3e4528b5ad2910eebc980f9844b6d0087ed6d84b971f2ec59bf573","reviewEnvelopeIdentity":"51164ae022a2b85d031d2c43ca75bcee9fc6b989e929b3526b1f896fde3fe732","target":{"lane":"lightweight","specPath":".dude/specs/103-pack-mini-app-contract/spec.md","taskKey":"T003@103c03d3"},"type":"approach-occurrence","verificationEnvelopeIdentity":"0d799740f3ded717c877875d91f1c5a79a3b8f291257fb282bf7c6df3e680a47","version":1}
- dude-run-event: {"basis":{"action":"execute-task","assumptionIdentities":[],"evidenceAcquisitionIdentities":[],"materialInputs":{"checks":["verification"],"operations":["execute-task"],"targets":[".github/extensions/dude/lib/canvas-server.mjs",".github/extensions/dude/lib/needs-you.mjs","scripts/dude-canvas-ui/browser.test.mjs","src/extensions/dude/canvas-server.test.mjs","src/extensions/dude/lib/canvas-server.mjs","src/extensions/dude/lib/needs-you.mjs","src/extensions/dude/needs-you.test.mjs"]},"mechanismIdentities":[],"target":{"lane":"lightweight","specPath":".dude/specs/103-pack-mini-app-contract/spec.md","taskKey":"T004@103d04c4"},"validationPlanIdentities":[],"version":1},"eventHash":"7668dcde2614625c47fd2ef403cfa9267d8a642b50c2447cf1345c79a635a802","occurrence":{"attemptIdentity":"1f0b9733c2552f066bab50a446224a25b36ffb9962fb921efd62a7e338b79693","authorizationEvidenceHash":"20dd88999fd9c61144eca7178158013f280909539e88c1d82aad892a3f564340","basisIdentity":"d6a66797581bcc2ccd2b23bb988385ee77a9c9e71d9f00b27d1c91057c226c36","chronology":{"attemptOrdinal":4},"disposition":"accepted","resultIdentity":"9ca62feaa8f0e83164276d2906992efdb2d76530cbbaef06fd7315ee7e6fb127","version":1},"occurrenceIdentity":"ceb89e9a9ac1e091893f8d5c79b1cf4c13558801518cbf6b112d05a7e00e1a23","reviewEnvelopeIdentity":"8273ac5f53a9b2e182c331a2f4ce3d5951779354941d5a34fd2806dfc6c2e8cb","target":{"lane":"lightweight","specPath":".dude/specs/103-pack-mini-app-contract/spec.md","taskKey":"T004@103d04c4"},"type":"approach-occurrence","verificationEnvelopeIdentity":"b85cba0d0c7c8b1148ddb0eb9fa1340a9876bf21ba7ecacd23c12f8d5bd068cf","version":1}
- dude-run-event: {"basis":{"action":"execute-task","assumptionIdentities":[],"evidenceAcquisitionIdentities":[],"materialInputs":{"checks":["verification"],"operations":["execute-task"],"targets":["src/extensions/dude/pack-apps.test.mjs"]},"mechanismIdentities":[],"target":{"lane":"lightweight","specPath":".dude/specs/103-pack-mini-app-contract/spec.md","taskKey":"T005@103e05b5"},"validationPlanIdentities":[],"version":1},"eventHash":"2c28b205175ead3ec21adcc66d028ebfbb3b5c045c9791266e438a1dc0420e60","occurrence":{"attemptIdentity":"7e009b7b8e9f110eec844001aab8f7308e7559f7224f013627e2e8afb22e12a9","authorizationEvidenceHash":"ecd5cc577c1ba6d5165b74ea3812a66d85699c9827e3f3999d9cd846c8b378b9","basisIdentity":"30865318899cd874fe72815575c8a29a6ab42132657204cc22cac60bdde18cf0","chronology":{"attemptOrdinal":5},"disposition":"accepted","resultIdentity":"86b1b5c935f2d0cf5339193df80057fddb8fe1616fbb7dc4f548f4d4ae6b295e","version":1},"occurrenceIdentity":"93f5685f317be69e8d6124aeddcfad7bf7f596ec4e952f209f006e32df49fcd8","reviewEnvelopeIdentity":"cf899e10b0336cc391d5f7361db524391230c41df39be6fd96329e92260424f4","target":{"lane":"lightweight","specPath":".dude/specs/103-pack-mini-app-contract/spec.md","taskKey":"T005@103e05b5"},"type":"approach-occurrence","verificationEnvelopeIdentity":"0391fb7494cf46712fc500ad60e2d25b9a0f031a99ad2dcfc31add8b1480356a","version":1}
