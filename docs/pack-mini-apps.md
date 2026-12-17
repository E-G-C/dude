# Authoring pack mini-apps

[Back to root README](../README.md) | [Docs index](README.md) | [Commands](commands.md)

Optional Dude packs can ship small, task-focused Canvas mini-apps alongside their
agents, skills, instructions, and prompts. Each mini-app runs inside an offline
sandboxed iframe in Canvas and hands structured work to `@dude` through a typed
host bridge, keeping user files untouched on disk.

Human pack authors can use this guide for layout, workflow, and runtime rules.
AI specialists building or validating a mini-app should load the compact
`dude-pack-authoring-app-conventions` skill from
[`packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md`](../packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md),
which holds the full field tables, all 31 theme variables, and a minimal starter
skeleton.

## Where mini-apps live

Keep authoritative source files inside the owning pack under the catalog folder:

- Authoritative source: `packs/<pack>/apps/dude-pack-<pack>-<app-id>/`
- Manifest entry in `packs/<pack>/pack.md`: list each directory name under
  optional `provides.apps`
- Installed projection: `.github/apps/dude-pack-<pack>-<app-id>/`

When a pack contains any directory under `apps/` or declares a non-empty
`provides.apps` list, both sets must match exactly. Never edit files directly
under `.github/apps/`; edit source files under `packs/<pack>/` and project them
with Compose (`refresh <pack>` when installed with apps enabled,
`add-app <pack>` when installed with `--no-apps`, or `add <pack>` for an
uninstalled pack; see [Verify your pack](#verify-your-pack)).

## Quickstart

Follow these steps to add a mini-app to an existing or new pack:

1. Create `packs/<pack>/apps/dude-pack-<pack>-<app-id>/` using regular files and
   subdirectories only. Omit symlinks, hidden dot-prefixed entries, and file
   types outside the static allowlist.
2. Add `app.json` with `schemaVersion: 1`, display metadata, `entry` (a relative
   `.html` path), `routes`, `capabilities`, and optional `modes`.
3. Add your HTML entry, stylesheet, and external ES module script
   (`<script type="module" src="./app.mjs"></script>`). Import
   `createPackAppClient` from `/pack-app-bridge/bridge.mjs` to receive app
   metadata, sync host theme tokens, send invocations, and trigger copy or
   download actions.
4. Add `dude-pack-<pack>-<app-id>` to `provides.apps` in `packs/<pack>/pack.md`.
5. Project the pack according to its install state (`refresh`, `add-app`, or
   `add`) and run the checks in [Verify your pack](#verify-your-pack), or run
   `compose.mjs verify --root .` alone to validate without installing the pack
   locally.

## Manifest, route ownership, and file-drop limits

`app.json` uses a closed v1 schema: Canvas rejects unknown keys and prototype
keys (`__proto__`, `constructor`, `prototype`) at every level.

Required identity and launcher fields are `schemaVersion` (`1`), `id` (slug
matching `<app-id>`), `pack` (owning `<pack>`), `name`, `category`, `icon` (one
of 11 built-in icon names: `pen`, `eye`, `palette`, `pack`, `tag`, `link`,
`book`, `file`, `code`, `wrench`, `sparkles`), `description`, `keywords`
(`0..20`), `accepts`, and `entry` (a relative POSIX `.html` path, depth up to
`8`).

Alongside display metadata, declare:

- `routes`: `1..8` unique `{ kind: "skill" | "agent", name }` targets.
- `capabilities`: `{ invokeRoutes, output, fileDrop? }`, where `invokeRoutes` is
  a boolean, `output` lists unique intents from `copy`, `diff`, and `download`,
  and `fileDrop` is optional.
- `modes` (optional): `1..8` unique `{ id, label, description }` presets when
  the interface offers multiple passes.

### Single-pack route ownership

A mini-app can route work only to its own pack (`dude-pack-<pack>-<slug>`,
either `skill` or `agent`) or to core Dude (`dude` as `kind: "agent"` only, or
`dude-<slug>`). Canvas and `compose` reject routes targeting foreign packs
(`dude-pack-<other>-*`), project-local overrides (`dude-local-*`), or outside
namespaces. Every declared route must also exist on disk at
`.github/skills/<name>/SKILL.md` or `.github/agents/<name>.agent.md` once the
pack is installed.

### Directory and payload limits

| Area | Hard limit |
| --- | --- |
| `app.json` manifest | `16 KiB` UTF-8 |
| Single static asset | `4 MiB` |
| Whole app directory | `16 MiB`, `128` regular files, max depth `8` |
| Allowed static extensions (17) | `.html`, `.htm`, `.mjs`, `.js`, `.css`, `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.woff`, `.woff2`, `.ttf`, `.otf`, `.json`, `.txt` |
| `invoke` `input` text | `8 KiB` UTF-8 |
| `invoke` request body | `320 KiB` JSON |
| `output` content (`copy` or `download`) | `256 KiB` UTF-8 |

To spot pack refreshes while an app is open, Canvas computes a deterministic
`sha256:` revision across every file in the directory (`app.json` included),
ordered by relative path.

### Plain UTF-8 file drop

Mini-apps that accept user files opt in through `capabilities.fileDrop` using a
subset of 10 plain-text extensions (`.md`, `.markdown`, `.txt`, `.json`, `.yml`,
`.yaml`, `.csv`, `.css`, `.html`, `.xml`) and their permitted MIME types.

The mini-app reads user-dropped files inside the iframe and submits
`{ name, mimeType, content }` objects in `client.invoke({ files })`. Canvas
validates them server-side (plain basenames, UTF-8 text, no path fields, and
caps of `256 KiB` per file and combined per invocation, with at most `4` files
and `maxFiles` defaulting to `1` when omitted) and forwards frozen read-only
UTF-8 copies (`{ name, extension, mimeType, byteLength, sha256, content }`) to
`@dude`, leaving original workspace files untouched. Canvas blocks binary
documents (including PDFs and `.docx` files), malformed UTF-8, NUL or binary
control bytes, and filesystem path keys (`path`, `filePath`, `fullPath`,
`savePath`, `targetPath`, `webkitRelativePath`).

## Sandbox, bridge lifecycle, and theming

### Offline iframe sandbox

Canvas mounts each installed mini-app inside `<iframe sandbox="allow-scripts">`
with an opaque origin (`allow-same-origin`, top navigation, popups, and direct
downloads are disabled). HTML responses carry a strict Content Security Policy
(CSP) with `default-src 'none'` and `connect-src 'none'`.

Write mini-app code for that isolation boundary:

- Load JavaScript only from local `./` ES modules and
  `/pack-app-bridge/bridge.mjs`.
- Skip inline `<script>` blocks and inline event attributes.
- Make no `fetch()`, `XHR`, `WebSocket`, or direct `/api/*` calls, and do not
  read `localStorage` or `document.cookie`.
- Do not fetch `./app.json`; `GET /pack-app/<pack>/<app-id>/app.json` returns
  `403` (`forbidden_asset`). Read manifest data from `payload.app` in the bridge
  `init` event.

### Host bridge client (`/pack-app-bridge/bridge.mjs`)

Import `createPackAppClient` and `PackAppBridgeError` from
`/pack-app-bridge/bridge.mjs`. The client locks onto the first valid `init`
envelope from the parent Canvas window on an `http(s)://` origin and posts
`ready` automatically.

- `onInit(fn)` and `onTheme(fn)`: `onInit` receives `{ app, theme }` and
  immediately replays the cached `init` payload to late listeners. `onTheme`
  fires whenever the user changes Canvas appearance or theme.
- `await client.invoke({ route?, mode?, input?, files? }, { requestId? })`:
  async handoff (requires `capabilities.invokeRoutes: true`). Omitting the
  second options argument auto-generates a `requestId`, and leaving out `route`
  targets all declared routes. The Promise resolves with a status payload
  (`sent`, `blocked_by_pending`, `busy`, `unavailable`, `uncertain`, or `ok`) or
  rejects with `PackAppBridgeError`. Canvas fences user text and dropped file
  copies as literal JSON data and routes the request to `@dude` with
  `applied: false`. Display that returned status honestly, and never tell the
  user that a file changed on disk.
- `client.output({ intent, content, filename?, mimeType? }, { requestId? })`:
  synchronous non-destructive output for `"copy"` or `"download"` returning the
  validated outbound envelope. Mini-apps declaring `"diff"` in
  `capabilities.output` render diffs locally inside the iframe instead of
  posting them through `client.output()` (sending `"diff"` throws
  `unsupported_output`). Both bridge intents accept optional plain-text MIME
  types from the allowlist; `"download"` requires a plain basename for
  `filename`, while `"copy"` omits `filename`. Supply `requestId` through the
  options object in the second parameter (putting it inside the closed payload
  object throws `PackAppBridgeError` with code `unknown_key`) and listen via
  `onResult` and `onError` for host confirmation or failures
  (`clipboard_unavailable`, `download_unavailable`, `unsupported_output`);
  omitting the options argument suppresses those host callbacks.
- Rejected keys and lifecycle errors: bridge validation recursively blocks
  prototype, path, and shell or command keys (`command`, `shell`, `prompt`,
  `exec`, `cwd`, `env`, `argv`, `args`). Handle `app_changed` (pack refreshed
  while open; prompt to reload), `app_removed` (pack or app uninstalled while
  open), and `route_unavailable` (declared route missing on disk).

### Host-forwarded `--dude-*` theme variables

Canvas forwards `{ appearance, theme, tokens }` in both `init` (`payload.theme`)
and live `theme` messages. Copy each token onto the root element with
`document.documentElement.style.setProperty(name, value)` and set `colorScheme`
from `appearance` (`"light"` or `"dark"`).

The host currently forwards 31 `--dude-*` CSS variables spanning backgrounds,
foregrounds, borders, accent and focus rings, status colors, border radii, and
UI or monospace typography (see `dude-pack-authoring-app-conventions` for the
complete list). Provide neutral fallback values in `:root` so controls stay
legible before `init` arrives. Treat `--dude-*` strictly as host-supplied theme
tokens; never name or couple a mini-app to a specific visual system.

## Shipped example and Compose CLI lifecycle

Inspect [`packs/writing/apps/dude-pack-writing-prose-polisher/`](../packs/writing/apps/dude-pack-writing-prose-polisher/)
(`app.json`, `index.html`, `styles.css`, `app.mjs`) for a complete shipped
mini-app demonstrating drag-and-drop plain UTF-8 file intake, mode switching,
side-by-side Before/After line diff rendering, and `copy` / `download` output
handling.

By default, `compose.mjs add <pack>` installs a pack's mini-apps alongside its
other artifacts. Users can skip mini-apps at install time with `--no-apps`, add
or remove only `.github/apps/dude-pack-<pack>-*` later with `add-app` or
`remove-app` without overwriting customized skills or agents, and keep that
opt-out across `refresh`. See
[Pack discovery in Commands](commands.md#pack-discovery) for the full Compose
CLI flags and dry-run behavior.

## Verify your pack

After editing authoritative files under `packs/<pack>/`, choose the Compose
projection command that matches the pack's install state from the repository
root:

- Installed pack with apps enabled:
  `node .github/skills/dude-compose/compose.mjs refresh <pack> --root .`
- Installed pack added with `--no-apps` (`exclude_apps: true`):
  `node .github/skills/dude-compose/compose.mjs add-app <pack> --root .`
- New (uninstalled) pack:
  `node .github/skills/dude-compose/compose.mjs add <pack> --root .`

Then run the verification checks from the repository root:

```bash
node .github/skills/dude-compose/compose.mjs verify --root .
node .github/skills/dude-lint/lint.mjs .
```

To validate a new pack without installing it locally, skip the projection step
and run `node .github/skills/dude-compose/compose.mjs verify --root .` alone.
`verify` temp-installs every catalog pack on top of core and checks for zero
failures and zero leftovers, while `dude-lint` validates installed projections,
`app.json`, live route targets, and reference hygiene.
