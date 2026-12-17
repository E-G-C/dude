# Implementation Plan: Pack Mini-App Authoring Guide and Skills

**Feature**: `115-pack-mini-app-authoring-docs`
**Specification**: `.dude/specs/115-pack-mini-app-authoring-docs/spec.md`
**Owner Ledger**: `.dude/ideas/115-pack-mini-app-authoring-docs.md`
**Scope Boundary**: Authoritative `packs/authoring/` markdown artifacts, human-facing documentation under `docs/`, and the refreshed `.github/` projection for `authoring`. Zero edits under `src/`, zero changes to Canvas UI bundles (`app.js`/`app.css`), and zero new agents.

## Technical Context

**Artifact Format**: Markdown with YAML frontmatter for `packs/authoring/` skills, agent source, and `pack.md` manifest; plain Markdown for `docs/pack-mini-apps.md` and `docs/README.md`.
**Primary Dependencies**: Existing repository scripts only (`node .github/skills/dude-compose/compose.mjs`, `node .github/skills/dude-lint/lint.mjs`, `node --test`, `node .github/skills/dude-pack-writing-avoid-ai-tropes/repetition.mjs`). Zero new runtime or package dependencies.
**Projection Mechanism**: `node .github/skills/dude-compose/compose.mjs refresh authoring --root .` projects authoritative `packs/authoring/` files into `.github/` and updates `.dude/metadata/profile.md`. Because `src/` is untouched, `scripts/build-dev.mjs` and `scripts/dude-canvas-ui/build.mjs` are not needed.
**Verification Commands**:
- `node .github/skills/dude-compose/compose.mjs verify --root .`
- `node .github/skills/dude-lint/lint.mjs .`
- `node --test scripts/current-format-contract.test.mjs src/skills/dude-engine/lib/agent-projection.test.mjs`
- `node .github/skills/dude-pack-writing-avoid-ai-tropes/repetition.mjs packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md packs/authoring/skills/dude-pack-authoring-pack-conventions/SKILL.md packs/authoring/agents/dude-pack-authoring-pack-smith.agent.md packs/authoring/pack.md docs/pack-mini-apps.md docs/README.md`
**Constraints**:
- Preserve all five `authoring` agents and `dude-pack-authoring-pack-smith` frontmatter (`model-class: balanced`, `tools: ["read", "search", "edit"]`, `user-invocable: false`) pinned by `src/skills/dude-engine/lib/agent-projection.test.mjs`.
- Keep placeholder forms (`@dude-pack-<pack>-<slug>`, `.github/skills/dude-pack-<pack>-<slug>/`) in authoring docs and skills so `dude-lint` emits zero new orphan warnings or failures.
- Keep new skill/agent filenames free of `github`, `gh`, and `issue` (`scripts/current-format-contract.test.mjs`).
- Keep `--dude-*` theme variables neutral (host-supplied tokens, never bound to a named visual system).
- Follow `.dude/memory/context.md` and `.dude/memory/guardrails.md`: edit authoritative pack files strictly under `packs/authoring/`, refresh via `compose refresh authoring --root .`, and leave unrelated entries in `.dude/metadata/profile.md` untouched.

## Cross-Feature Prerequisite Context

Read-only completed prerequisite packages and verified runtime sources informing this plan:

- **`.dude/specs/103-pack-mini-app-contract/spec.md`** (`## Requirements`, FR-001..FR-015): headless manifest, single-pack isolation, sandbox CSP, bridge protocol, server-side file-drop rules, and coordinator routing.
- **`.dude/specs/104-canvas-pack-apps-launcher/spec.md`** (`## Scope And Surfaces`, `## Functional Requirements`): launcher discovery, theme forwarding, opt-out and app-only Compose lifecycle, and Prose Polisher.
- **Directly verified shipped sources**:
  - `src/skills/dude-engine/lib/pack-app.mjs`
  - `src/extensions/dude/lib/pack-app-bridge.mjs`
  - `src/extensions/dude/lib/pack-apps.mjs`
  - `src/extensions/dude/lib/canvas-server.mjs`
  - `src/extensions/dude/lib/needs-you.mjs`
  - `src/extensions/dude/frontend/apps.jsx`
  - `src/skills/dude-compose/compose.mjs`
  - `packs/writing/pack.md` and `packs/writing/apps/dude-pack-writing-prose-polisher/{app.json,index.html,app.mjs,styles.css}`

## Exact File Touchpoints

| Path | Ownership / Task | Action |
| --- | --- | --- |
| `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` | `T001` (`Skill Smith`) | Create dedicated on-demand agent skill with verified contract tables, ~25-line starter skeleton, and Prose Polisher pointer |
| `packs/authoring/skills/dude-pack-authoring-pack-conventions/SKILL.md` | `T001` (`Skill Smith`) | Add concise two-line pointer for optional `provides.apps`, `apps/dude-pack-<pack>-<app-id>/`, and when to load `dude-pack-authoring-app-conventions` |
| `packs/authoring/agents/dude-pack-authoring-pack-smith.agent.md` | `T002` (`Agent Smith`) | Add `apps/` and `provides.apps` to `## Scope` and `dude-pack-authoring-app-conventions` to `## Rules`; keep frontmatter and boundary block unchanged |
| `packs/authoring/pack.md` | `T003` (`Pack Smith`) | Add `dude-pack-authoring-app-conventions` to `provides.skills` (sorted) and pack overview; keep `provides.agents` at the exact 5 smiths |
| `docs/pack-mini-apps.md` | `T004` (`Coder`) | Create concise human pack-author guide cross-referencing `docs/commands.md#pack-discovery` and `packs/writing/apps/dude-pack-writing-prose-polisher/` |
| `docs/README.md` | `T004` (`Coder`) | Add link to `docs/pack-mini-apps.md` under `## Advanced Topics` |
| `.github/skills/dude-pack-authoring-app-conventions/SKILL.md` | `T004` (`compose refresh authoring`) | Projected automatically from `packs/authoring/` |
| `.github/skills/dude-pack-authoring-pack-conventions/SKILL.md` | `T004` (`compose refresh authoring`) | Refreshed automatically from `packs/authoring/` |
| `.github/agents/dude-pack-authoring-pack-smith.agent.md` | `T004` (`compose refresh authoring`) | Refreshed automatically from `packs/authoring/` (Copilot projection via `agent-models.json`) |
| `.dude/metadata/profile.md` | `T004` (`compose refresh authoring`) | Updated automatically for `installed.authoring` only (see Profile Refresh Guardrail below) |

## Verified Shipped Contract Reference

Every constant, field rule, header, and signature below was verified directly against shipped repository sources and is the authoritative basis for `T001` and `T004`.

### 1. Manifest, Directory Hygiene, Routes, and File-Drop Contract (`src/skills/dude-engine/lib/pack-app.mjs`)

- **Exports**: `PackAppError`, `PACK_APP_LIMITS`, `PACK_APP_ICONS`, `PACK_APP_OUTPUTS`, `PACK_APP_FILE_DROP_ALLOWLIST`, `PACK_APP_STATIC_MIME`, `validatePackAppRoute`, `parsePackAppManifest`, `validatePackAppDirectory`, `validateDroppedFiles`.
- **Pack layout and `pack.md` binding**:
  - Authoritative source: `packs/<pack>/apps/dude-pack-<pack>-<app-id>/`
  - Installed projection: `.github/apps/dude-pack-<pack>-<app-id>/`
  - `pack.md` optional `provides.apps` list (`parsePackApps` in `src/skills/dude-engine/lib/pack-manifest.mjs`, enforced by `compose.mjs`): when a pack ships any directory under `apps/` or declares a non-empty `provides.apps`, the declared set and on-disk `apps/` directory names must match exactly.
- **Closed `app.json` v1 schema** (unknown keys and prototype-pollution keys `__proto__`, `constructor`, `prototype` are rejected):

| Key | Required | Exact Rule |
| --- | --- | --- |
| `schemaVersion` | Yes | Literal integer `1`. |
| `id` | Yes | Slug `/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/`, `1..64` chars; must equal `<app-id>` suffix of `dude-pack-<pack>-<app-id>`. |
| `pack` | Yes | Single owning pack matching `PACK_NAME_RE` (`/^[a-z][a-z0-9-]*[a-z0-9]$/`). |
| `name` | Yes | Single-line non-blank string without control chars, `1..80` chars. |
| `category` | Yes | Single-line non-blank string without control chars, `1..40` chars. |
| `icon` | Yes | Closed enum (`PACK_APP_ICONS`, 11 tokens): `pen`, `eye`, `palette`, `pack`, `tag`, `link`, `book`, `file`, `code`, `wrench`, `sparkles`. |
| `description` | Yes | Single-line non-blank string without control chars, `1..280` chars. |
| `keywords` | Yes | Array of `0..20` unique single-line non-blank strings, `1..40` chars each. |
| `accepts` | Yes | Single-line non-blank string without control chars, `1..160` chars. |
| `entry` | Yes | Relative POSIX `.html` path (`1..256` chars, depth `<= 8`, no leading `/`, `\`, `..`, dot segments, or `% ? # :`); must exist as a regular non-symlink file inside the app directory. |
| `routes` | Yes | `1..8` unique `{ kind: "skill" \| "agent", name }` objects. |
| `capabilities` | Yes | Closed object `{ invokeRoutes: boolean, output: ("copy" \| "diff" \| "download")[], fileDrop?: { extensions, mimeTypes, maxBytes?, maxFiles? } }`. `output` values are unique from `PACK_APP_OUTPUTS`. |
| `modes` | No | `1..8` unique `{ id, label, description }` objects (`id`: slug `1..64`; `label`: `1..60`; `description`: `1..200`). |

- **Single-pack route ownership (`validatePackAppRoute`)**:
  - Allowed pack routes: `dude-pack-<pack>-<slug>` (`kind: "skill"` or `"agent"`), where `<pack>` is the single owning pack.
  - Allowed core routes: `dude` (valid only for `kind: "agent"`) or `dude-<slug>` (excluding `dude-pack-*` and `dude-local-*`).
  - Rejected: foreign `dude-pack-<other>-*`, `dude-local` / `dude-local-*`, or any outside namespace.
  - Live existence: `compose` verifies every pack-owned route is shipped by the same pack; `dude-lint` and `pack-apps.mjs` verify every declared route exists on disk at `.github/skills/<name>/SKILL.md` or `.github/agents/<name>.agent.md`.
- **Hard runtime limits (`PACK_APP_LIMITS`)**:
  - `maxManifestBytes`: `16,384` (16 KiB)
  - `maxAssetBytes`: `4,194,304` (4 MiB)
  - `maxAppTotalBytes`: `16,777,216` (16 MiB)
  - `maxAppFiles`: `128`
  - `maxAppDepth`: `8`
  - `maxDropFileBytes`: `262,144` (256 KiB; enforced per file and combined across all files in an invocation)
  - `maxDropFiles`: `4` (runtime default in `validateDroppedFiles` is `1` when `capabilities.fileDrop.maxFiles` is omitted)
  - `maxInputTextBytes`: `8,192` (8 KiB)
  - `maxInvokeBodyBytes`: `327,680` (320 KiB)
- **Directory hygiene and static asset allowlist (`PACK_APP_STATIC_MIME`, 17 extensions)**:
  - No symlinks (`lstatSync` + `O_NOFOLLOW`), no hidden dot-prefixed entries, regular files/directories only.
  - Allowed extensions: `.html`, `.htm`, `.mjs`, `.js`, `.css`, `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.woff`, `.woff2`, `.ttf`, `.otf`, `.json`, `.txt`.
  - Deterministic revision: `sha256:<64-hex>` over code-point-sorted relative paths and file bytes.
  - Note: `app.json` is valid in the app directory and hashed into `revision`, while HTTP serving explicitly refuses raw `app.json` (`403 forbidden_asset`); apps read their metadata from the bridge `init` message (`payload.app`).
- **Plain UTF-8 file-drop allowlist (`PACK_APP_FILE_DROP_ALLOWLIST`, 10 extensions)**:
  - `.md`, `.markdown` -> `text/markdown`, `text/plain`
  - `.txt` -> `text/plain`
  - `.json` -> `application/json`, `text/plain`
  - `.yml`, `.yaml` -> `text/yaml`, `application/x-yaml`, `text/plain`
  - `.csv` -> `text/csv`, `text/plain`
  - `.css` -> `text/css`, `text/plain`
  - `.html` -> `text/html`, `text/plain`
  - `.xml` -> `application/xml`, `text/xml`, `text/plain`
  - Optional `charset=utf-8` parameter is accepted on dropped MIME types. Binary files (including `.docx` and PDFs), NUL or binary control bytes, invalid UTF-8, path separators in `name`, and path fields (`path`, `filePath`, `fullPath`, `savePath`, `targetPath`, `webkitRelativePath`) are rejected. Server-side validation returns frozen read-only copies `{ name, extension, mimeType, byteLength, sha256, content }`.

### 2. Offline Sandbox, CSP, Host Endpoints, and Theme Tokens (`pack-apps.mjs`, `canvas-server.mjs`, `needs-you.mjs`, `apps.jsx`)

- **Iframe isolation (`apps.jsx`)**:
  - Canvas mounts installed apps in `<iframe sandbox="allow-scripts" src="/pack-app/<pack>/<app-id>/<entry>">` (opaque origin; no `allow-same-origin`, `allow-top-navigation`, `allow-popups`, or `allow-downloads`).
  - Uninstalled local catalog apps appear in `GET /api/pack-apps` `available[]` with no `framePath` and return `404` on asset read or invocation.
- **Exact HTML CSP (`buildPackAppHtmlCsp` in `pack-apps.mjs`, attached to `.html` / `.htm` responses by `canvas-server.mjs`)**:
  ```text
  sandbox allow-scripts; default-src 'none'; script-src <base> <origin>/pack-app-bridge/bridge.mjs; style-src 'unsafe-inline' <base>; img-src data: <base>; font-src data: <base>; connect-src 'none'; worker-src 'none'; frame-src 'none'; child-src 'none'; object-src 'none'; media-src 'none'; base-uri 'none'; form-action 'none'
  ```
  where `<base>` is `<origin>/pack-app/<pack>/<app-id>/` on the loopback Canvas `<origin>`.
  - Practical rules for app authors: use external module scripts (`<script type="module" src="./app.mjs"></script>`), no inline `<script>` or inline event handlers, no `fetch()`/`XHR`/`WebSocket` or direct `/api/*` calls, and no `localStorage`/`document.cookie`. `style-src 'unsafe-inline' <base>` permits `document.documentElement.style.setProperty('--dude-...', value)` for live theme sync.
- **Host-forwarded `--dude-*` theme tokens (`buildBridgeTheme` in `apps.jsx`, exact 31-token subset within `BRIDGE_LIMITS.maxThemeTokens = 64`)**:
  - `init` (`payload.theme`) and `theme` (`payload`) send `{ appearance, theme, tokens }`: Canvas emits `appearance: "light" | "dark"` (bridge schema also accepts `"system"`), `theme` (up to 40 chars), and these 31 CSS variables:
    - Backgrounds (6): `--dude-bg-surface`, `--dude-bg-sunken`, `--dude-bg-raised`, `--dude-bg-selected`, `--dude-bg-hover`, `--dude-bg-disabled`
    - Foregrounds (4): `--dude-fg-default`, `--dude-fg-muted`, `--dude-fg-disabled`, `--dude-fg-on-accent`
    - Borders (4): `--dude-border-default`, `--dude-border-muted`, `--dude-border-control`, `--dude-border-control-hover`
    - Accent and focus (4): `--dude-accent-emphasis`, `--dude-accent-emphasis-hover`, `--dude-accent-subtle`, `--dude-focus-ring`
    - Status semantics (6): `--dude-success-fg`, `--dude-success-subtle`, `--dude-attention-fg`, `--dude-attention-subtle`, `--dude-danger-fg`, `--dude-danger-subtle`
    - Radii (3): `--dude-radius-sm`, `--dude-radius-md`, `--dude-radius-lg`
    - Typography (4): `--dude-font-ui`, `--dude-font-mono`, `--dude-text-200`, `--dude-text-300`
  - Document these neutrally as host-supplied Canvas theme variables with local `:root` fallbacks; never bind mini-apps to a named visual system.
- **Canvas-managed endpoints (never called directly from inside the iframe)**:
  - `GET /api/pack-apps`: same-origin discovery (`coverage`, `profileRevision`, `items`, `invalid`, `available`, `catalogCoverage`).
  - `GET /pack-app/<pack>/<app-id>/<asset>`: static asset serving (`Origin: null` allowed, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Access-Control-Allow-Origin: *`, HTML CSP).
  - `GET /pack-app-bridge/bridge.mjs`: pure ESM bridge helper (`Origin: null` allowed).
  - `POST /api/pack-apps/invoke`: same-origin, `application/json`, `<= 320 KiB`, update write-gated, routed through `needs-you.mjs` `requestPackAppAction` (`202` `sent`, `409` `blocked_by_pending` / `busy` / `app_changed` / `route_unavailable`, `502` `uncertain`, `503` `unavailable`; always `applied: false`; user input and dropped file copies fenced as untrusted literal JSON data).

### 3. Typed Bridge Client and Envelope Contract (`src/extensions/dude/lib/pack-app-bridge.mjs`)

- **Import path and exports**: `import { createPackAppClient, PackAppBridgeError } from '/pack-app-bridge/bridge.mjs';` (full exports: `BRIDGE_PROTOCOL` (`"dude-pack-app"`), `BRIDGE_PROTOCOL_VERSION` (`1`), `BRIDGE_LIMITS`, `PackAppBridgeError`, `validateAppToHostMessage`, `validateHostToAppMessage`, `createPackAppClient`).
- **`BRIDGE_LIMITS` (10 keys)**: `maxEnvelopeBytes` `327,680`, `maxOutputBytes` `262,144`, `maxInputTextBytes` `8,192`, `maxDropFileBytes` `262,144`, `maxDropFiles` `4`, `maxResultBytes` `262,144`, `maxErrorMessageLength` `512`, `maxFilenameLength` `128`, `maxThemeTokens` `64`, `maxDepth` `12`.
- **Closed envelope types** (every envelope carries `protocol`, `version`, per-launch UUID v4 `channel`, and `type`):
  - App -> Host: `ready` (no payload), `invoke` (required `requestId` + `payload: { route?, mode?, input?, files? }`), `output` (optional `requestId` + `payload: { intent: "copy", content, mimeType? }` or `{ intent: "download", content, filename, mimeType? }`).
  - Host -> App: `init` (`payload: { app: { id, pack, name, revision, routes, capabilities, modes? }, theme? }`), `theme` (`payload: { appearance, theme?, tokens? }`), `result` (required `requestId` + `payload: { status, receiptId?, applied?, message?, data? }`), `error` (optional `requestId` + `payload: { code, message }`).
- **`createPackAppClient(options?)`**:
  - Optional `{ targetWindow?, parentWindow? }` (defaults to browser `window` and `window.parent`).
  - Binds immutably to the first valid `init` message from `parentWindow` on a verified non-null `http(s)://` origin and auto-posts `ready`.
  - Methods on the frozen client object:
    - `isReady(): boolean`
    - `getChannel(): string | null`
    - `getParentOrigin(): string | null`
    - `ready(): Envelope`
    - `invoke(payload, { requestId? }): Promise<ResultPayload>`: async; resolves with correlated `result.payload` (`status` in `sent`, `blocked_by_pending`, `busy`, `unavailable`, `uncertain`, `ok`) or rejects with `PackAppBridgeError(code, message)`. Auto-generates `req-<seq>` when `requestId` is omitted.
    - `output(payload, { requestId? }): Envelope`: synchronous post returning the validated outbound envelope; pass `requestId` and subscribe to `onResult(msg)` / `onError(msg)` to receive host completion or error (`clipboard_unavailable`, `download_unavailable`, `unsupported_output`).
    - `onInit(listener: (payload, message) => void): () => void`: replays cached `init` immediately for late subscribers.
    - `onTheme(listener: (payload, message) => void): () => void`
    - `onResult(listener: (message) => void): () => void`
    - `onError(listener: (message) => void): () => void`
    - `dispose(): void`
- **Output MIME allowlist (`OUTPUT_MIME_ALLOWLIST`, 10 values)**: `text/plain`, `text/markdown`, `application/json`, `text/yaml`, `application/x-yaml`, `text/csv`, `text/css`, `text/html`, `application/xml`, `text/xml`. Download `filename` must be a plain basename (`<= 128` chars, no `/`, `\`, `..`, `:`, leading `.`, or control chars).
- **Forbidden keys rejected recursively anywhere in a bridge envelope**:
  - Prototype keys (`forbidden_key`): `__proto__`, `constructor`, `prototype`
  - Path keys (`external_path_rejected`): `path`, `filePath`, `fullPath`, `savePath`, `targetPath`, `webkitRelativePath`, `overwritePath`, `outputPath`, `writePath`
  - Command keys (`forbidden_field`): `command`, `shell`, `prompt`, `exec`, `cwd`, `env`, `argv`, `args`
- **Live host lifecycle errors**: `app_changed` (owning pack refreshed while open; user must reload), `app_removed` (app or pack removed while open), `route_unavailable` (declared route missing on disk).

## Artifact Design Details

### 1. `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` (`T001`)

- YAML frontmatter:
  - `name: dude-pack-authoring-app-conventions`
  - `description: "Use when authoring, updating, or reviewing a Dude Canvas pack mini-app: apps/ layout, provides.apps, app.json v1 schema, single-pack route rules, offline sandbox CSP, /pack-app-bridge/bridge.mjs client API, --dude-* theme tokens, or file-drop and output limits. Do NOT use for general pack.md setup without mini-apps (dude-pack-authoring-pack-conventions)."`
  - `argument-hint: "the owning pack name and mini-app id or capability"`
- Compact sections optimized for single-pass agent accuracy:
  1. **Layout and `pack.md` binding**: `packs/<pack>/apps/dude-pack-<pack>-<app-id>/`, exact `provides.apps` match, projected `.github/apps/` path, no symlinks/dotfiles, static asset allowlist and `PACK_APP_LIMITS`.
  2. **Closed `app.json` v1 schema table**: all 12 required keys + optional `modes`, 11 icons, 3 output intents, single-pack route ownership rules.
  3. **File-drop allowlist and caps**: 10 extensions with MIME pairings, 256 KiB combined cap, max 4 files (default `1` if omitted), read-only UTF-8 copies, rejected binary/control/path fields.
  4. **Offline sandbox, CSP, and theme tokens**: exact HTML CSP constraints, opaque iframe caveats (no inline scripts, no `fetch`/`/api/*`, no raw `app.json` fetch), and the 31 host-forwarded `--dude-*` CSS variables grouped cleanly with neutral `:root` fallback guidance.
  5. **Bridge client API (`/pack-app-bridge/bridge.mjs`)**: `createPackAppClient` methods (highlighting async `invoke()` vs sync `output()` + `onResult`/`onError`, late `onInit` replay), closed message types, `BRIDGE_LIMITS`, `OUTPUT_MIME_ALLOWLIST`, `RESULT_STATUS_VALUES` (`applied: false` truthfulness), forbidden path/command keys, and `app_changed`/`app_removed` handling.
  6. **Minimal starter skeleton (~25 lines total across `app.json`, `index.html`, and `app.mjs`)**: concise working baseline using placeholder `<pack>` / `<app-id>` identifiers so an agent can scaffold cleanly in one pass.
  7. **Full reference and verification**: point to `packs/writing/apps/dude-pack-writing-prose-polisher/` specifically for full file-drop intake and Before/After diff patterns; list `compose refresh <pack>`, `compose verify`, and `dude-lint`.
- Keep all example handles and installed paths in placeholder form (`dude-pack-<pack>-<slug>`, `.github/skills/dude-pack-<pack>-<slug>/`).

### 2. `packs/authoring/skills/dude-pack-authoring-pack-conventions/SKILL.md` (`T001`)

- Insert a concise two-line addition in `## Procedure` (after step 3 or step 4) covering optional `provides.apps` in `pack.md` paired with `apps/dude-pack-<pack>-<app-id>/`, and directing specialists to load `dude-pack-authoring-app-conventions` whenever a pack includes a Canvas mini-app.
- Do not duplicate any `app.json`, CSP, file-drop, or bridge detail here so non-app pack tasks pay near-zero token overhead.

### 3. `packs/authoring/agents/dude-pack-authoring-pack-smith.agent.md` (`T002`)

- Keep YAML frontmatter (`name: Pack Smith`, `tools: ["read", "search", "edit"]`, `user-invocable: false`, `model-class: balanced`) and the `**Coordinator-only artifacts:**` block intact (`agent-projection.test.mjs` pins `modelClass` and `tools`).
- Update `## Scope` to include `apps/` and `provides.apps` alongside agents, skills, instructions, and prompts.
- Update `## Rules` to load `dude-pack-authoring-app-conventions` when a pack includes a Canvas mini-app, noting that existing implementation specialists (such as Coder or an installed UI specialist) load that skill when building the mini-app itself. Add no new agent.

### 4. `packs/authoring/pack.md` (`T003`)

- Add `dude-pack-authoring-app-conventions` in alphabetical order inside `provides.skills`:
  `skills: [dude-pack-authoring-app-conventions, dude-pack-authoring-instruction-conventions, dude-pack-authoring-pack-conventions, dude-pack-authoring-prompt-conventions]`
- Keep `provides.agents` unchanged (exact 5 smiths).
- Update the `## Provides` prose to mention `app` alongside `instruction, prompt, and pack authoring` and note `apps/` / `provides.apps` under `dude-pack-authoring-pack-smith`.

### 5. `docs/pack-mini-apps.md` and `docs/README.md` (`T004`)

- **`docs/pack-mini-apps.md`**:
  - Match `docs/` top navigation style: `[Back to root README](../README.md) | [Docs index](README.md) | [Commands](commands.md)`.
  - Concise human-author structure (distinct voice and prose from the dense agent tables in `SKILL.md` so cross-file repetition stays zero):
    1. What a pack mini-app is and where it lives (`packs/<pack>/apps/dude-pack-<pack>-<app-id>/`, `provides.apps`, `.github/apps/` projection).
    2. Quickstart: create directory, declare `app.json` v1 and `provides.apps`, load `/pack-app-bridge/bridge.mjs` from external `.mjs`, sync `--dude-*` theme variables with neutral `:root` fallbacks, refresh and verify.
    3. Core rules at a glance: single-pack route ownership, offline sandbox and CSP limits, plain UTF-8 file-drop safety and non-destructive `copy`/`diff`/`download` outputs, truthful `applied: false` coordinator handoff.
    4. CLI lifecycle cross-reference: short paragraph noting install-time opt-out (`--no-apps`) and non-overwriting app-only transactions (`add-app`, `remove-app`), linking directly to [`docs/commands.md#pack-discovery`](commands.md#pack-discovery) with zero duplicated CLI flag tables.
    5. Live reference and verification: point to `packs/writing/apps/dude-pack-writing-prose-polisher/` for a full file-drop and Before/After diff implementation, and list `compose refresh <pack>`, `compose verify`, and `dude-lint`.
- **`docs/README.md`**:
  - Add one concise bullet under `## Advanced Topics`:
    `- [Authoring pack mini-apps](pack-mini-apps.md) — directory layout, \`app.json\` v1 contract, offline sandbox bridge, and verification for Canvas mini-apps.`

### 6. Installed Projection Refresh and Profile Guardrail (`T004`)

- Run `node .github/skills/dude-compose/compose.mjs refresh authoring --root .` after `T001`..`T003` land.
- Expected projected updates:
  - Created: `.github/skills/dude-pack-authoring-app-conventions/SKILL.md`
  - Updated: `.github/skills/dude-pack-authoring-pack-conventions/SKILL.md`, `.github/agents/dude-pack-authoring-pack-smith.agent.md` (projected through `src/config/agent-models.json`), and `.dude/metadata/profile.md`.
- **Profile guardrail (`.dude/memory/context.md`)**: `compose refresh authoring --root .` adds `.github/skills/dude-pack-authoring-app-conventions` to `installed.authoring.files` and rewrites `installed.authoring.source.location` to `fs.realpathSync('<root>/packs')`, leaving all other installed packs untouched. Verify in `T004` that zero other pack entries in `.dude/metadata/profile.md` changed, and report any worktree-specific `installed.authoring.source.location` delta explicitly in handoff so commit review handles machine-specific paths cleanly.

## Implementation Phases

1. **Phase 1: Agent Conventions Skills (`T001`, parallelizable with `T002`)**: `Skill Smith` authors `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` and adds the two-line pointer in `packs/authoring/skills/dude-pack-authoring-pack-conventions/SKILL.md`, without touching `packs/authoring/pack.md`.
2. **Phase 2: Pack Owner Agent Update (`T002`, parallelizable with `T001`)**: `Agent Smith` updates `packs/authoring/agents/dude-pack-authoring-pack-smith.agent.md` for `apps/`, `provides.apps`, and `dude-pack-authoring-app-conventions` while keeping frontmatter and the 5-agent roster intact.
3. **Phase 3: Authoring Pack Manifest (`T003`, depends on `T001`, `T002`)**: `Pack Smith` registers `dude-pack-authoring-app-conventions` in `packs/authoring/pack.md`.
4. **Phase 4: Human Docs, Projection Refresh, and Full Verification (`T004`, depends on `T003`)**: `Coder` authors `docs/pack-mini-apps.md`, links it from `docs/README.md`, runs `compose refresh authoring --root .`, and validates with `compose verify`, `dude-lint`, `scripts/current-format-contract.test.mjs`, `src/skills/dude-engine/lib/agent-projection.test.mjs`, and `repetition.mjs`.
