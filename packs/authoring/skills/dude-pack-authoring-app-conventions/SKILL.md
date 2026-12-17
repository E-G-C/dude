---
name: dude-pack-authoring-app-conventions
description: "Use when authoring, updating, or validating a Dude pack Canvas mini-app: apps/ layout, provides.apps, app.json v1 schema, single-pack routes, offline CSP, /pack-app-bridge/bridge.mjs, --dude-* theme tokens, or file-drop and output limits. Do NOT use for general pack.md work without mini-apps (dude-pack-authoring-pack-conventions)."
argument-hint: "the owning pack name and mini-app id or capability"
---

# App Conventions

## Purpose

Author, update, and validate optional Dude pack Canvas mini-apps against the `app.json` v1, offline sandbox, file-drop, theme-token, and host-bridge contracts.

## Layout, Assets, and Limits

- Source directory: `packs/<pack>/apps/dude-pack-<pack>-<app-id>/`; installed projection: `.github/apps/dude-pack-<pack>-<app-id>/`.
- `pack.md` binding: declare exact directory names in optional `provides.apps`. When `apps/` on disk or `provides.apps` is non-empty, both sets must match exactly.
- Directory hygiene: ship regular files and directories only; reject symlinks (`O_NOFOLLOW`, `nlink === 1`), hidden `.` entries, traversal, and unallowlisted extensions.
- Static assets (`PACK_APP_STATIC_MIME`, 17 extensions): `.html`, `.htm`, `.mjs`, `.js`, `.css`, `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.woff`, `.woff2`, `.ttf`, `.otf`, `.json`, `.txt`.
- Revision and raw `app.json`: Canvas hashes code-point-sorted relative paths and file bytes (including `app.json`) into a deterministic `sha256:<64-hex>` revision. `GET /pack-app/<pack>/<app-id>/app.json` returns `403 forbidden_asset`; read app metadata from the bridge `init` message (`payload.app`).

| Limit (`PACK_APP_LIMITS`) | Value | Rule |
| --- | --- | --- |
| `maxManifestBytes` | `16,384` (16 KiB) | Max UTF-8 bytes for `app.json`. |
| `maxAssetBytes` | `4,194,304` (4 MiB) | Max bytes for any single static asset. |
| `maxAppTotalBytes` | `16,777,216` (16 MiB) | Max combined bytes across the app directory. |
| `maxAppFiles` | `128` | Max regular files in the app directory. |
| `maxAppDepth` | `8` | Max relative directory depth (including `entry`). |
| `maxDropFileBytes` | `262,144` (256 KiB) | Max UTF-8 bytes per dropped file and combined per invocation. |
| `maxDropFiles` | `4` | Max dropped files per invocation (`1` when `fileDrop.maxFiles` is omitted). |
| `maxInputTextBytes` | `8,192` (8 KiB) | Max UTF-8 bytes for `invoke` `payload.input`. |
| `maxInvokeBodyBytes` | `327,680` (320 KiB) | Max JSON body size for `POST /api/pack-apps/invoke`. |

## Closed `app.json` v1 Schema and Route Ownership

Reject unknown keys and prototype keys (`__proto__`, `constructor`, `prototype`) in `app.json` and every nested object.

| Key | Req | Rule |
| --- | --- | --- |
| `schemaVersion` | Yes | Literal integer `1`. |
| `id` | Yes | Slug `/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/`, `1..64` chars; must equal `<app-id>` directory suffix. |
| `pack` | Yes | Single owning pack `/^[a-z][a-z0-9-]*[a-z0-9]$/`; must match owning pack directory. |
| `name` | Yes | Single-line non-blank string, no control chars, `1..80` chars. |
| `category` | Yes | Single-line non-blank string, no control chars, `1..40` chars. |
| `icon` | Yes | `PACK_APP_ICONS` (11): `pen`, `eye`, `palette`, `pack`, `tag`, `link`, `book`, `file`, `code`, `wrench`, `sparkles`. |
| `description` | Yes | Single-line non-blank string, no control chars, `1..280` chars. |
| `keywords` | Yes | `0..20` unique single-line non-blank strings, `1..40` chars each. |
| `accepts` | Yes | Single-line non-blank string, no control chars, `1..160` chars. |
| `entry` | Yes | Relative POSIX `.html` path (`1..256` chars, depth `<= 8`, no leading `/`, `\`, `..`, dot segments, `% ? # :`); must exist as a regular non-symlink file. |
| `routes` | Yes | `1..8` unique `{ kind: "skill" \| "agent", name }` objects. |
| `capabilities` | Yes | Closed `{ invokeRoutes: boolean, output: ("copy" \| "diff" \| "download")[], fileDrop?: { extensions, mimeTypes, maxBytes?, maxFiles? } }`. Unique `PACK_APP_OUTPUTS` (3): `copy`, `diff`, `download`. `maxBytes`: int `1..262144`; `maxFiles`: int `1..4` (defaults to `1` when omitted). |
| `modes` | No | `1..8` unique `{ id, label, description }` objects (`id` slug `1..64`; `label` `1..60`; `description` `1..200`). |

Single-pack route ownership (`validatePackAppRoute`):
- Allowed pack routes: `dude-pack-<pack>-<slug>` (`skill` or `agent`) owned by the same `<pack>`.
- Allowed core routes: `dude` (`kind: "agent"` only) or `dude-<slug>` (excluding `dude-pack-*` and `dude-local-*`).
- Rejected routes: foreign `dude-pack-<other>-*`, `dude-local` / `dude-local-*`, and outside namespaces.
- Live existence: declared routes must exist on disk at `.github/skills/<name>/SKILL.md` or `.github/agents/<name>.agent.md`.

## Plain UTF-8 File-Drop Allowlist

`PACK_APP_FILE_DROP_ALLOWLIST` allows 10 extensions (optional `charset=utf-8` accepted on dropped MIME types):

| Extensions | Permitted MIME Types |
| --- | --- |
| `.md`, `.markdown` | `text/markdown`, `text/plain` |
| `.txt` | `text/plain` |
| `.json` | `application/json`, `text/plain` |
| `.yml`, `.yaml` | `text/yaml`, `application/x-yaml`, `text/plain` |
| `.csv` | `text/csv`, `text/plain` |
| `.css` | `text/css`, `text/plain` |
| `.html` | `text/html`, `text/plain` |
| `.xml` | `application/xml`, `text/xml`, `text/plain` |

- Declare a subset of extensions and their permitted MIME types in `capabilities.fileDrop`. Server-side validation enforces declared limits and hard caps (`<= 256 KiB` per file and combined; `<= 4` files, defaulting to `1` if `maxFiles` is omitted).
- The mini-app submits closed `{ name, mimeType, content }` objects in `invoke({ files })` with a plain basename `name` (`<= 128` chars, no `/`, `\`, `..`, `:`, leading `.`, or control chars). Canvas validates them server-side, forwards frozen read-only UTF-8 copies `{ name, extension, mimeType, byteLength, sha256, content }` to `@dude`, and returns only the invocation status payload (`{ status, receiptId?, applied: false, message? }`) to the iframe.
- Reject binary files (such as `.docx` or PDFs), NUL or binary control bytes, invalid UTF-8, and path keys (`path`, `filePath`, `fullPath`, `savePath`, `targetPath`, `webkitRelativePath`).

## Offline Sandbox, CSP, and Theme Tokens

- Iframe sandbox: Canvas mounts installed apps in `<iframe sandbox="allow-scripts" src="/pack-app/<pack>/<app-id>/<entry>">` with an opaque origin (no `allow-same-origin`, `allow-top-navigation`, `allow-popups`, or `allow-downloads`).
- HTML CSP (`buildPackAppHtmlCsp`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `<base>` = `<origin>/pack-app/<pack>/<app-id>/`): `sandbox allow-scripts; default-src 'none'; script-src <base> <origin>/pack-app-bridge/bridge.mjs; style-src 'unsafe-inline' <base>; img-src data: <base>; font-src data: <base>; connect-src 'none'; worker-src 'none'; frame-src 'none'; child-src 'none'; object-src 'none'; media-src 'none'; base-uri 'none'; form-action 'none'`
- Constraints: load JavaScript only from external `./` modules (`<script type="module" src="./app.mjs"></script>`) and `/pack-app-bridge/bridge.mjs`; use zero inline `<script>` or inline event handlers, zero `fetch()`/`XHR`/`WebSocket` or direct `/api/*` calls, and zero `localStorage` or `document.cookie` access.
- Host-supplied Canvas theme variables: `init` (`payload.theme`) and `theme` (`payload`) deliver `{ appearance, theme, tokens }` (`appearance`: `"light"` or `"dark"` from Canvas; schema also allows `"system"`). Apply `tokens` via `document.documentElement.style.setProperty(k, v)` with neutral `:root` fallbacks; never couple a mini-app to a named visual system.

| Group (31 tokens) | `--dude-*` CSS Variables |
| --- | --- |
| Backgrounds (6) | `--dude-bg-surface`, `--dude-bg-sunken`, `--dude-bg-raised`, `--dude-bg-selected`, `--dude-bg-hover`, `--dude-bg-disabled` |
| Foregrounds (4) | `--dude-fg-default`, `--dude-fg-muted`, `--dude-fg-disabled`, `--dude-fg-on-accent` |
| Borders (4) | `--dude-border-default`, `--dude-border-muted`, `--dude-border-control`, `--dude-border-control-hover` |
| Accent & focus (4) | `--dude-accent-emphasis`, `--dude-accent-emphasis-hover`, `--dude-accent-subtle`, `--dude-focus-ring` |
| Status (6) | `--dude-success-fg`, `--dude-success-subtle`, `--dude-attention-fg`, `--dude-attention-subtle`, `--dude-danger-fg`, `--dude-danger-subtle` |
| Radii (3) | `--dude-radius-sm`, `--dude-radius-md`, `--dude-radius-lg` |
| Typography (4) | `--dude-font-ui`, `--dude-font-mono`, `--dude-text-200`, `--dude-text-300` |

## Bridge Client API (`/pack-app-bridge/bridge.mjs`)

Import `createPackAppClient` and `PackAppBridgeError` from `/pack-app-bridge/bridge.mjs` (protocol `"dude-pack-app"`, version `1`, per-launch UUID v4 `channel`). The client binds immutably to the first valid `init` from `parentWindow` on an `http(s)://` origin and auto-posts `ready`.

| Method (`createPackAppClient(opts?)`) | Behavior |
| --- | --- |
| `isReady()`, `getChannel()`, `getParentOrigin()`, `ready()` | Inspect launch binding or explicitly resend `ready`. |
| `invoke(payload, { requestId? })` -> `Promise<ResultPayload>` | Async. Posts `{ route?, mode?, input?, files? }` (auto-generates `req-<seq>` if omitted; requires `invokeRoutes: true` and declared `route`/`mode`; omitting `route` targets all declared routes). Resolves with `result.payload` or rejects with `PackAppBridgeError(code, message)`. |
| `output(payload, { requestId? })` -> `Envelope` | Sync. Posts `{ intent: "copy", content, mimeType? }` or `{ intent: "download", content, filename, mimeType? }`; `"diff"` in `capabilities.output` renders inside the iframe and is not posted over `client.output()`. Pass `requestId` in the second options argument (not inside the closed first payload object, which rejects unknown keys) and subscribe to `onResult`/`onError` for host `ok` or errors (`clipboard_unavailable`, `download_unavailable`, `unsupported_output`). |
| `onInit(fn)` | Subscribes `(payload, msg) => void`; replays cached `init` immediately for late listeners. Returns unsubscribe. |
| `onTheme(fn)`, `onResult(fn)`, `onError(fn)` | Subscribes to `theme` (`(payload, msg)`), `result` (`(msg)`), or `error` (`(msg)`). Return unsubscribe. |
| `dispose()` | Removes listener, clears callbacks, and rejects pending `invoke()` calls with `bridge_disposed`. |

- Closed envelopes: App -> Host: `ready`, `invoke`, `output`. Host -> App: `init` (`{ app: { id, pack, name, revision, routes, capabilities, modes? }, theme? }`), `theme` (`{ appearance, theme?, tokens? }`), `result` (`requestId` + `{ status, receiptId?, applied?, message?, data? }`), `error` (`requestId?` + `{ code, message }`).
- `BRIDGE_LIMITS`: `maxEnvelopeBytes` `327,680`, `maxOutputBytes` `262,144`, `maxInputTextBytes` `8,192`, `maxDropFileBytes` `262,144`, `maxDropFiles` `4`, `maxResultBytes` `262,144`, `maxErrorMessageLength` `512`, `maxFilenameLength` `128`, `maxThemeTokens` `64`, `maxDepth` `12`.
- `OUTPUT_MIME_ALLOWLIST` (10): `text/plain`, `text/markdown`, `application/json`, `text/yaml`, `application/x-yaml`, `text/csv`, `text/css`, `text/html`, `application/xml`, `text/xml`. Download `filename` must be a plain basename (`<= 128` chars, no `/`, `\`, `..`, `:`, leading `.`, or control chars).
- `RESULT_STATUS_VALUES` (6): `sent`, `blocked_by_pending`, `busy`, `unavailable`, `uncertain`, `ok`. Invocations hand off to `@dude` with fenced literal JSON data and return `applied: false`; show handoff status truthfully and never report a file write as applied.
- Forbidden keys rejected recursively anywhere in an envelope: prototype (`forbidden_key`): `__proto__`, `constructor`, `prototype`; path (`external_path_rejected`): `path`, `filePath`, `fullPath`, `savePath`, `targetPath`, `webkitRelativePath`, `overwritePath`, `outputPath`, `writePath`; command (`forbidden_field`): `command`, `shell`, `prompt`, `exec`, `cwd`, `env`, `argv`, `args`.
- Lifecycle errors to handle: `app_changed` (pack refreshed while open; reload app), `app_removed` (app or pack removed while open), `route_unavailable` (declared route missing on disk).

## Minimal Starter Skeleton

`app.json`, `index.html`, and `app.mjs` under `packs/<pack>/apps/dude-pack-<pack>-<app-id>/`:

```json
{
  "schemaVersion": 1, "id": "<app-id>", "pack": "<pack>", "name": "<App Name>",
  "category": "<Category>", "icon": "wrench", "description": "<Short summary>",
  "keywords": ["<topic>"], "accepts": "Short text input", "entry": "index.html",
  "routes": [{ "kind": "skill", "name": "dude-pack-<pack>-<slug>" }],
  "capabilities": { "invokeRoutes": true, "output": ["copy"] }
}
```

```html
<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Pack Mini-App</title>
<style>:root{--dude-bg-surface:#fff;--dude-fg-default:#201f1e}body{margin:16px;background:var(--dude-bg-surface);color:var(--dude-fg-default);font:var(--dude-text-300,14px)/1.4 var(--dude-font-ui,system-ui)}</style>
</head><body><textarea id="in" rows="4"></textarea><button id="run" type="button">Send to Dude</button>
<p id="out" role="status"></p><script type="module" src="./app.mjs"></script></body></html>
```

```js
import { createPackAppClient } from '/pack-app-bridge/bridge.mjs';
const client = createPackAppClient();
const applyTheme = (t) => {
  if (!t) return;
  document.documentElement.style.colorScheme = t.appearance === 'dark' ? 'dark' : 'light';
  for (const [k, v] of Object.entries(t.tokens ?? {})) document.documentElement.style.setProperty(k, v);
};
client.onInit((p) => applyTheme(p.theme));
client.onTheme(applyTheme);
document.getElementById('run').addEventListener('click', async () => {
  const out = document.getElementById('out');
  try { const r = await client.invoke({ input: document.getElementById('in').value }); out.textContent = `${r.status} (applied: ${Boolean(r.applied)})`; }
  catch (e) { out.textContent = `${e.code || 'error'}: ${e.message}`; }
});
```

## Reference and Verification

- See `packs/writing/apps/dude-pack-writing-prose-polisher/` for full file-drop intake and Before/After line diff patterns.
- Checklist: `provides.apps` matches `apps/`; `app.json` passes closed v1 schema and single-pack route ownership; no symlinks, dotfiles, inline scripts, `/api/*` fetches, or raw `app.json` reads; `--dude-*` fallbacks stay visually neutral; `applied: false` handoffs and `app_changed`/`app_removed`/`route_unavailable` errors display honestly.
- Project and verify after editing authoritative `packs/<pack>/` files: run `node .github/skills/dude-compose/compose.mjs refresh <pack> --root .` for an installed pack with apps enabled, `compose.mjs add-app <pack> --root .` if installed with `--no-apps`, or `compose.mjs add <pack> --root .` for a new pack, then run `node .github/skills/dude-compose/compose.mjs verify --root .` and `node .github/skills/dude-lint/lint.mjs .` (or run `compose.mjs verify --root .` alone without installing).
