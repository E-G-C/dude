---
title: Pack Mini-App Authoring Guide and Skills
slug: pack-mini-app-authoring-docs
status: defined
spec_path: .dude/specs/115-pack-mini-app-authoring-docs/spec.md
depends-on: pack-mini-app-contract, canvas-pack-apps-launcher
work_intent: create
work_domain: writing
---

# Idea: Pack Mini-App Authoring Guide and Skills

## Idea

Document the pack mini-app interfaces and runtime APIs so future agents and pack authors can find and follow them quickly when creating new pack mini-apps.

At 2026-12-17T01:40:25Z (`2026-12-16T20:40:25.020-05:00`), the user asked:

> For the apps, do we have documented the interfaces for future agents to discover and be able to quickly and effciently  understand  these interface and APIs needed to create new apps?

After reviewing the repository, the coordinator proposed option #1, and at 2026-12-17T01:44:30Z (`2026-12-16T20:44:30.862-05:00`), the user confirmed:

> First, I would like you to commit your changes pull the latest code from origin main and merge here then we're going to brainstorm idea with  everything you say in number one

Agreed option #1 scope:

- Add a concise mini-app authoring guide in `docs/` and link it from `docs/README.md`.
- Update `packs/authoring` (`Pack Smith`, `dude-pack-authoring-pack-conventions`, and a dedicated mini-app authoring skill) so future agents auto-load the `app.json` v1 schema, single-pack route rules, offline sandbox CSP, `/pack-app-bridge/bridge.mjs` client API, `--dude-*` theme tokens, and file-drop and output limits on demand.
- Refresh the installed `authoring` pack from the authoritative source under `packs/authoring/`.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should mini-app authoring conventions live in a dedicated skill (for example, `dude-pack-authoring-app-conventions`) alongside `dude-pack-authoring-pack-conventions`, or extend `dude-pack-authoring-pack-conventions` alone?
   Answer: Dedicated skill (dude-pack-authoring-app-conventions) alongside dude-pack-authoring-pack-conventions, with a concise two-line pointer in pack-conventions covering provides.apps and when to load dude-pack-authoring-app-conventions so non-app pack tasks pay near-zero token overhead.
2. Should `Pack Smith` (`dude-pack-authoring-pack-smith`) own mini-app authoring directly using the conventions skill, or should `packs/authoring` add a separate app smith specialist?
   Answer: Keep Pack Smith (dude-pack-authoring-pack-smith) owning pack manifest/layout/provides.apps with a pointer to dude-pack-authoring-app-conventions, and add no new App Smith agent; existing implementation specialists (such as Coder or an installed UI specialist) load the skill when building the mini-app itself.
3. How much starter boilerplate (minimal `app.json`, `index.html`, and bridge wiring) should the guide and skill include inline versus pointing authors and agents to `packs/writing/apps/dude-pack-writing-prose-polisher/` as the live reference?
   Answer: Include a dense, self-contained contract reference (closed app.json v1 tables, 11 icons, file-drop allowlist and byte caps, CSP rules, createPackAppClient signatures, curated --dude-* theme tokens) plus a ~25-line minimal starter skeleton inline in the skill for single-pass accuracy, and point to packs/writing/apps/dude-pack-writing-prose-polisher/ only for full file-drop and diff patterns.
4. Should `docs/pack-mini-apps.md` serve both human pack authors and agent discovery in one guide while cross-referencing `docs/commands.md` for `compose` CLI flags (`--no-apps`, `add-app`, `remove-app`) instead of duplicating them?
   Answer: Yes — add one concise docs/pack-mini-apps.md linked from docs/README.md for human pack authors, cross-referencing docs/commands.md for compose CLI flags (--no-apps, add-app, remove-app) instead of duplicating them, while keeping dude-pack-authoring-app-conventions as the compact agent-facing reference.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Scope and Related Completed Features

- **Prerequisites:** Builds on the shipped contract and launcher from `.dude/specs/103-pack-mini-app-contract/spec.md` (`pack-mini-app-contract`), `.dude/specs/104-canvas-pack-apps-launcher/spec.md` (`canvas-pack-apps-launcher`), and the combined check in `.dude/specs/105-pack-mini-apps/spec.md` (`pack-mini-apps`).
- **Current gap:** `docs/commands.md` documents the `compose` CLI flags (`--no-apps`, `add-app`, `remove-app`), while `docs/` and `packs/authoring/` currently have no guide or skill covering the mini-app directory layout, `app.json` v1 schema, offline sandbox CSP, `/pack-app-bridge/bridge.mjs` client API, or `--dude-*` theme tokens.

### Verified Pack and Documentation Touchpoints

All four open questions are resolved, separating the human-facing guide from the compact agent skill and keeping non-app pack tasks lean:

- `packs/authoring/pack.md`: register `dude-pack-authoring-app-conventions` in `provides.skills` and the pack overview. Add no new agent (keep the existing five smiths).
- `packs/authoring/agents/dude-pack-authoring-pack-smith.agent.md`: keep `Pack Smith` (`dude-pack-authoring-pack-smith`) owning pack manifests, directory layout, and `provides.apps`, with a pointer to `dude-pack-authoring-app-conventions`. Add no App Smith agent; existing implementation specialists load `dude-pack-authoring-app-conventions` when building the mini-app itself.
- `packs/authoring/skills/dude-pack-authoring-pack-conventions/SKILL.md`: add a concise two-line pointer covering optional `provides.apps` in `pack.md`, the `apps/dude-pack-<pack>-<app-id>/` layout, and when to load `dude-pack-authoring-app-conventions`, keeping token overhead near zero for non-app pack tasks.
- `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md`: dedicated compact agent-facing skill with a clear trigger `description:`. Include a dense, self-contained contract reference (closed `app.json` v1 tables, 11 icons, file-drop allowlist and byte caps, CSP rules, `createPackAppClient` signatures, and curated `--dude-*` theme tokens) plus a ~25-line minimal starter skeleton inline for single-pass accuracy, pointing to `packs/writing/apps/dude-pack-writing-prose-polisher/` only for full file-drop and diff patterns.
- `docs/pack-mini-apps.md` and `docs/README.md`: add one concise guide for human pack authors linked from `docs/README.md`, cross-referencing `docs/commands.md` for `compose` CLI flags (`--no-apps`, `add-app`, `remove-app`) instead of duplicating them.
- Installed pack projection: refresh via `compose refresh authoring` after editing authoritative source under `packs/authoring/`.
- Live reference example: `packs/writing/pack.md` (`provides.apps`) and `packs/writing/apps/dude-pack-writing-prose-polisher/` (`app.json`, `index.html`, `app.mjs`, `styles.css`), referenced only for full file-drop and diff patterns.

### Shipped Contract Interfaces To Document

#### 1. Manifest, Directory Hygiene, and File-Drop Contract (`src/skills/dude-engine/lib/pack-app.mjs`)

- **Exports:** `PackAppError`, `PACK_APP_LIMITS`, `PACK_APP_ICONS`, `PACK_APP_OUTPUTS`, `PACK_APP_FILE_DROP_ALLOWLIST`, `PACK_APP_STATIC_MIME`, `validatePackAppRoute`, `parsePackAppManifest`, `validatePackAppDirectory`, and `validateDroppedFiles`.
- **Layout and static assets:** Authoritative source lives in `packs/<pack>/apps/dude-pack-<pack>-<app-id>/`, declared in `pack.md` under `provides.apps`, and projected to `.github/apps/dude-pack-<pack>-<app-id>/`. Symlinks, hidden entries (`.`), non-regular files, and unallowlisted extensions fail validation. Allowed static asset extensions (`PACK_APP_STATIC_MIME`): `.html`, `.htm`, `.mjs`, `.js`, `.css`, `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.woff`, `.woff2`, `.ttf`, `.otf`, `.json`, `.txt`.
- **Closed `app.json` v1 schema:**
  - Required keys: `schemaVersion` (`1`), `id` (slug `1..64` matching the directory suffix), `pack` (owning pack name), `name` (`1..80`), `category` (`1..40`), `icon`, `description` (`1..280`), `keywords` (`0..20` unique strings, `1..40` chars each), `accepts` (`1..160`), `entry` (relative POSIX `.html` path inside the app directory), `routes` (`1..8` unique `{ kind: "skill" | "agent", name }` objects), and `capabilities` (`{ invokeRoutes: boolean, output: ("copy" | "diff" | "download")[], fileDrop?: { extensions, mimeTypes, maxBytes?, maxFiles? } }`).
  - Optional key: `modes` (`1..8` unique `{ id, label, description }` objects; `id` slug `1..64`, `label` `1..60`, `description` `1..200`).
  - Closed icon allowlist (`PACK_APP_ICONS`): `pen`, `eye`, `palette`, `pack`, `tag`, `link`, `book`, `file`, `code`, `wrench`, `sparkles`.
  - Closed output allowlist (`PACK_APP_OUTPUTS`): `copy`, `diff`, `download`.
  - Unknown keys and prototype-pollution keys (`__proto__`, `constructor`, `prototype`) are rejected.
- **Single-pack route ownership:** Routes may target only the owning pack (`dude-pack-<pack>-<slug>`) or core Dude (`dude` for `kind: "agent"`, or `dude-<slug>`). Foreign `dude-pack-<other>-*` and `dude-local-*` routes fail validation, and declared routes must exist as installed skill or agent files on disk.
- **Hard runtime limits (`PACK_APP_LIMITS`):** `maxManifestBytes` `16,384` (16 KiB), `maxAssetBytes` `4,194,304` (4 MiB), `maxAppTotalBytes` `16,777,216` (16 MiB), `maxAppFiles` `128`, `maxAppDepth` `8`, `maxDropFileBytes` `262,144` (256 KiB), `maxDropFiles` `4`, `maxInputTextBytes` `8,192` (8 KiB), `maxInvokeBodyBytes` `327,680` (320 KiB).
- **Plain UTF-8 file-drop allowlist (`PACK_APP_FILE_DROP_ALLOWLIST`):** `.md`, `.markdown`, `.txt`, `.json`, `.yml`, `.yaml`, `.csv`, `.css`, `.html`, `.xml`, paired only with their allowlisted text, JSON, YAML, CSV, CSS, HTML, or XML MIME types (optional `charset=utf-8`). Binary files, NUL or control bytes, invalid UTF-8, and path fields (`path`, `filePath`, `fullPath`, `savePath`, `targetPath`, `webkitRelativePath`) are rejected. Server-side validation returns frozen read-only copies with SHA-256 digests.
- **Revision hashing:** `validatePackAppDirectory` computes a deterministic `sha256:<64-hex>` revision over sorted relative paths and file bytes.

#### 2. Offline Sandbox, CSP, and Theme Tokens (`src/extensions/dude/lib/pack-apps.mjs`, `src/extensions/dude/lib/canvas-server.mjs`, `src/extensions/dude/frontend/apps.jsx`)

- **Iframe isolation:** Canvas mounts installed apps in `<iframe sandbox="allow-scripts" src="/pack-app/<pack>/<app-id>/<entry>">` with an opaque origin. Uninstalled catalog apps have no `framePath` and cannot be served or invoked.
- **HTML CSP:** `sandbox allow-scripts; default-src 'none'; script-src <base> <origin>/pack-app-bridge/bridge.mjs; style-src 'unsafe-inline' <base>; img-src data: <base>; font-src data: <base>; connect-src 'none'; worker-src 'none'; frame-src 'none'; child-src 'none'; object-src 'none'; media-src 'none'; base-uri 'none'; form-action 'none'` (where `<base>` is `<origin>/pack-app/<pack>/<app-id>/`). Mini-apps run offline with no inline scripts, external requests, or direct `/api/*` calls.
- **Host-forwarded `--dude-*` theme tokens:** `init` and `theme` messages send `appearance` (`light`, `dark`, or `system`), `theme`, and a 31-token subset of `--dude-*` CSS variables (within the 64-token bridge limit): `bg-{surface,sunken,raised,selected,hover,disabled}`, `fg-{default,muted,disabled,on-accent}`, `border-{default,muted,control,control-hover}`, `accent-{emphasis,emphasis-hover,subtle}`, `focus-ring`, `success-{fg,subtle}`, `attention-{fg,subtle}`, `danger-{fg,subtle}`, `radius-{sm,md,lg}`, `font-{ui,mono}`, and `text-{200,300}`.
- **Host endpoints (managed by Canvas, not called from the iframe):** `GET /api/pack-apps`, `GET /pack-app/<pack>/<app-id>/<asset>`, `GET /pack-app-bridge/bridge.mjs`, and `POST /api/pack-apps/invoke` (coordinator-owned joined-session dispatch).

#### 3. Typed Bridge Client and Envelope Contract (`src/extensions/dude/lib/pack-app-bridge.mjs`)

- **Import path:** Mini-apps import `/pack-app-bridge/bridge.mjs`, a zero-dependency browser and Node ESM module exporting `BRIDGE_PROTOCOL` (`"dude-pack-app"`), `BRIDGE_PROTOCOL_VERSION` (`1`), `BRIDGE_LIMITS`, `PackAppBridgeError`, `validateAppToHostMessage`, `validateHostToAppMessage`, and `createPackAppClient`.
- **Envelope and closed message types:** Every envelope carries `protocol`, `version`, per-launch UUID v4 `channel`, and `type`. App -> Host types: `ready`, `invoke`, `output`. Host -> App types: `init`, `result`, `error`, `theme`.
- **Client API (`createPackAppClient()`):** Binds once to the first valid `init` message from `parentWindow` on a verified HTTP(S) origin, auto-posts `ready`, and exposes `isReady()`, `getChannel()`, `getParentOrigin()`, `ready()`, `invoke(payload, { requestId? })`, `output(payload, { requestId? })`, `onInit(listener)`, `onTheme(listener)`, `onResult(listener)`, `onError(listener)`, and `dispose()`.
- **Invocation and result contract:** `invoke` accepts optional `route`, `mode`, `input` (up to `8,192` B), and `files` (up to `4` files, `262,144` B combined UTF-8). Correlated `result` payloads report `status` (`sent`, `blocked_by_pending`, `busy`, `unavailable`, `uncertain`, or `ok`) plus optional `receiptId`, `applied`, `message`, and `data` (up to `262,144` B).
- **Non-destructive output contract:** `output` accepts `intent: "copy"` (`{ intent, content, mimeType? }`) or `intent: "download"` (`{ intent, content, filename, mimeType? }` with a plain basename up to `128` chars), up to `262,144` B (`BRIDGE_LIMITS.maxOutputBytes`), with allowlisted plain-text MIME types. Path keys (`path`, `filePath`, `overwritePath`, `outputPath`, `writePath`, etc.) and command keys (`command`, `shell`, `prompt`, `exec`, `cwd`, `env`, `argv`, `args`) are rejected anywhere in the envelope.

### Guardrails and Verification Gates

- **Pack lifecycle:** Edit authoritative pack files only under `packs/authoring/`, then run `compose refresh authoring` to update the installed projection; never develop by editing installed files under `.github/` in place.
- **Concision and neutrality:** Follow YAGNI, `dude-pack-writing-style`, and `dude-pack-writing-avoid-ai-tropes`. Keep authoring packs neutral on visual systems: `--dude-*` tokens are host-supplied theme variables, so docs and skills should not bind mini-apps to a named visual system.
- **Lint and contract hygiene:** Use placeholder handles (`@dude-pack-<pack>-<slug>`, `.github/skills/dude-pack-<pack>-<slug>/`) in authoring docs and skills so concrete non-existent handles never trip orphan-reference checks. Avoid `github`, `gh`, or `issue` in new skill or agent filenames (`scripts/current-format-contract.test.mjs`).
- **Verification checks for implementation:** `compose verify`, `dude-lint` (`lint.mjs`), and `scripts/current-format-contract.test.mjs`.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-17T02:09:21Z - brainstorm: Captured first draft for agent-discoverable pack mini-app authoring documentation and packs/authoring skill updates per user request.
- 2026-12-17T02:34:07Z - brainstorm: Recorded user-confirmed token-efficient answers to Open Questions 1-4 (dedicated dude-pack-authoring-app-conventions skill, Pack Smith ownership with no new agent, compact inline contract + minimal skeleton referencing Prose Polisher, and concise docs/pack-mini-apps.md cross-referencing docs/commands.md).
- 2026-12-17T02:36:27Z - define: Defined .dude/specs/115-pack-mini-app-authoring-docs/ (spec.md, plan.md, tasks.md) covering dude-pack-authoring-app-conventions, pack-conventions pointer, Pack Smith update, authoring pack manifest, docs/pack-mini-apps.md, docs/README.md link, and compose refresh projection.
- 2026-12-17T02:45:22Z - work: Claimed T001@115a1c01 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-17T03:00:59Z - close: Closed T001@115a1c01 ([x]) after Skill Smith authored packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md and updated packs/authoring/skills/dude-pack-authoring-pack-conventions/SKILL.md, independent Tester passed 9/9 live contract/hygiene checks (current-format-contract 248/248, dude-lint 0 failures), and independent Reviewer accepted.
- 2026-12-17T03:01:16Z - work: Claimed T002@115b2d02 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-17T03:06:11Z - close: Closed T002@115b2d02 ([x]) after Agent Smith updated packs/authoring/agents/dude-pack-authoring-pack-smith.agent.md for apps/, provides.apps, and dude-pack-authoring-app-conventions without adding a new agent, independent Tester passed 5/5 checks (agent-projection 15/15, current-format-contract 248/248, dude-lint 0 failures), and independent Reviewer accepted.
- 2026-12-17T03:06:29Z - work: Claimed T003@115c3e03 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-17T03:14:35Z - close: Closed T003@115c3e03 ([x]) after Pack Smith registered dude-pack-authoring-app-conventions in packs/authoring/pack.md, independent Tester passed 4/4 checks (compose verify 20/20 [OK] with 0 failures/0 leftovers, agent-projection + current-format-contract 263/263, dude-lint 0 failures), and independent Reviewer accepted.
- 2026-12-17T03:15:23Z - work: Claimed T004@115d4f04 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-17T03:44:53Z - close: Closed T004@115d4f04 ([x]) on recovery attempt 2 (address-review) after Coder authored docs/pack-mini-apps.md, linked it from docs/README.md, refreshed installed authoring via compose refresh authoring --root ., and resolved both blocking Reviewer findings (file-drop data flow and two-argument client.output/invoke signatures); independent Tester passed 7/7 checks (compose verify 20/20 [OK], dude-lint 0 failures, current-format-contract + agent-projection 263/263, repetition.mjs exit 0), independent Reviewer accepted, and advisory Rubber Duck retrospective was recorded. Feature 115-pack-mini-app-authoring-docs complete (4/4 tasks [x]; no ready task).
