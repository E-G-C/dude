# Authoring pack mini-apps

[Back to root README](../README.md) | [Docs index](README.md) | [Commands](commands.md)

Optional Dude packs can ship focused Canvas mini-apps alongside their agents,
skills, instructions, and prompts. New mini-apps should use
`kind: "declarative"`, which defines the interface in a single A2UI 1.0 JSON
file (`surface.json`) rendered natively by Canvas with zero pack HTML, CSS, or
JavaScript. Declarative apps exchange structured actions and results with
`@dude` over AG-UI 1.0 runs so users inspect output and run follow-up passes in
place while original files stay untouched on disk.

Packs that need custom rendering outside the built-in widget catalog can still
use `kind: "iframe"` (an offline sandboxed iframe backed by a typed host
bridge). Custom iframe apps remain one-way for now: they hand work to `@dude`
and display a delivery receipt without streaming structured results back into
the frame.

This guide covers layout, authoring workflow, declarative surfaces, bidirectional
runs, and iframe sandboxing for human pack authors. AI specialists building or
validating a mini-app should load `dude-pack-authoring-app-conventions` from
[`packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md`](../packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md),
which holds the compact field tables, declarative starter skeleton, and all 31
theme variables.

## Where mini-apps live

Keep authoritative files inside the owning pack under the catalog directory:

- Authoritative source: `packs/<pack>/apps/dude-pack-<pack>-<app-id>/`
- Manifest entry in `packs/<pack>/pack.md`: list each directory name under
  optional `provides.apps`
- Installed projection: `.github/apps/dude-pack-<pack>-<app-id>/`

When a pack has directories under `apps/` or lists entries in `provides.apps`,
both sets must match exactly. Edit source files under `packs/<pack>/` instead
of `.github/apps/`, then project changes with Compose (`refresh <pack>` when
installed with apps enabled, `add-app <pack>` when installed with `--no-apps`,
or `add <pack>` for an uninstalled pack; see
[Verify your pack](#verify-your-pack)).

## Quickstart (declarative default)

Follow these steps to add a declarative mini-app to a pack:

1. Create `packs/<pack>/apps/dude-pack-<pack>-<app-id>/` containing regular
   files only. Omit symlinks, hidden dot-prefixed entries, and any `.html`,
   `.htm`, `.js`, `.mjs`, or `.css` files.
2. Add `app.json` with `"schemaVersion": 1`, `"kind": "declarative"`, display
   metadata, `"surface": "surface.json"`, `"routes"`, `"capabilities"`, and
   optional `"modes"`.
3. Add `surface.json` containing an A2UI 1.0 `createSurface` message array for
   `surfaceId: "<pack>:<app-id>"`. Compose layout and form controls from the
   Basic Catalog together with domain widgets from `"@catalogId": "dude:mini-app"`,
   and use the official field names (see [Official A2UI 1.0](#official-a2ui-10)).
4. List `dude-pack-<pack>-<app-id>` under `provides.apps` in
   `packs/<pack>/pack.md`.
5. Project the pack for its current install state (`refresh`, `add-app`, or
   `add`) and run the checks in [Verify your pack](#verify-your-pack), or run
   `compose.mjs verify --root .` alone to validate without installing locally.

## Manifest, route ownership, and limits

`app.json` uses a closed v1 schema. Canvas and Compose reject unknown keys and
prototype keys (`__proto__`, `constructor`, `prototype`) anywhere in the file.

Required identity and launcher keys are `schemaVersion` (`1`), `id` (lowercase
slug matching `<app-id>`), `pack` (owning `<pack>`), `name`, `category`,
`icon` (one of 11 built-in tokens: `pen`, `eye`, `palette`, `pack`, `tag`,
`link`, `book`, `file`, `code`, `wrench`, `sparkles`), `description`,
`keywords` (`0..20`), and `accepts`.

Choose one app kind and its matching file pointer (`surface` and `entry` are
mutually exclusive):

- `kind: "declarative"` (recommended default): requires `surface`, a relative
  POSIX `.json` path (not `app.json`, depth up to `8`), and forbids `entry`.
- `kind: "iframe"` (also the backward-compatible default when `kind` is
  omitted): requires `entry`, a relative POSIX `.html` path (depth up to `8`),
  and forbids `surface`.

Alongside display metadata, declare:

- `routes`: `1..8` unique `{ kind: "skill" | "agent", name }` targets.
- `capabilities`: `{ invokeRoutes, output, fileDrop? }`, where `invokeRoutes`
  is boolean, `output` lists unique values from `copy`, `diff`, and `download`,
  and `fileDrop` is optional.
- `modes` (optional): `1..8` unique `{ id, label, description }` presets when
  the app offers multiple passes.

### Single-pack route ownership

A mini-app can route work only to its own pack (`dude-pack-<pack>-<slug>`,
`skill` or `agent`) or to core Dude (`dude` as `kind: "agent"` only, or
`dude-<slug>`). Validation rejects routes targeting sibling packs
(`dude-pack-<other>-*`), project-local files (`dude-local-*`), or outside
namespaces. Once installed, every declared route must exist on disk at
`.github/skills/<name>/SKILL.md` or `.github/agents/<name>.agent.md`.

### Directory and payload limits

| Area | Hard limit |
| --- | --- |
| `app.json` manifest | `16 KiB` UTF-8 |
| Declarative `surface` JSON | `256 KiB` UTF-8; `.html`, `.htm`, `.js`, `.mjs`, `.css` forbidden |
| Single iframe static asset | `4 MiB` across 17 allowlisted web extensions |
| Whole app directory | `16 MiB`, `128` regular files, max depth `8` |
| Mini-app data-model / action string | `256 KiB` UTF-8 (Inbox and regex checks stay at `4,096` bytes) |
| Invocation `input` text | `8 KiB` UTF-8 |
| Run or invoke request body | `320 KiB` JSON (`256 KiB` per AG-UI payload) |
| Export content (`copy` or `download`) | `256 KiB` UTF-8 |

Canvas hashes every file in the app directory (including `app.json`) in sorted
relative-path order into a `sha256:` revision so open apps detect pack updates
reliably.

### Plain UTF-8 file drop and non-destructive output

Mini-apps opt into file intake through `capabilities.fileDrop` using a subset
of 10 plain-text extensions (`.md`, `.markdown`, `.txt`, `.json`, `.yml`,
`.yaml`, `.csv`, `.css`, `.html`, `.xml`) and matching media types. Non-destructive
exports (`copy`, `download`) use the matching 10-entry plain-text MIME list.

Both declarative `FileDropZone` widgets and iframe invocations enforce plain
basenames (up to `128` characters, no directory separators or traversal), valid
UTF-8 text (including files starting with a UTF-8 BOM `\uFEFF`), and size caps
of `256 KiB` per file and combined per request with at most `4` files (`maxFiles`
defaults to `1`). Server validation rejects binary formats such as PDFs and
`.docx` archives, NUL or binary control bytes, lone surrogates, and filesystem
path keys (`path`, `filePath`, `fullPath`, `savePath`, `targetPath`,
`webkitRelativePath`, `overwritePath`, `outputPath`, `writePath`). The server
hands `@dude` frozen read-only UTF-8 copies
(`{ name, extension, mimeType, byteLength, sha256, content }`) and never writes
back to user workspace files.

## Declarative surfaces and the `dude:mini-app` catalog

Canvas parses each declarative `surface` file strictly at install, verification,
lint, and discovery time. Every declarative surface must define one active
A2UI 1.0 surface with `surfaceId: "<pack>:<app-id>"`, a canonical `root`
component, and zero degraded nodes. Offline exclusions (`Image`, `Video`,
`AudioPlayer`, and `openUrl`) fail static validation and degrade calmly in place
if emitted dynamically during a run.

Declarative apps never serve files over `/pack-app/<pack>/<app-id>/*` (direct
requests return `403` `forbidden_asset`); `/api/pack-apps` delivers the
validated `initialSurface` directly to Canvas.

Compose surfaces using the 15 Basic Catalog components (`Column`, `Row`, `List`,
`Card`, `Divider`, `Text`, `Icon`, `Modal`, `Tabs`, `Button`, `ChoicePicker`,
`CheckBox`, `TextField`, `Slider`, `DateTimeInput`) plus five core-owned domain
widgets under `"@catalogId": "dude:mini-app"`:

| Widget | Purpose | Required manifest capability |
| --- | --- | --- |
| `FileDropZone` | Drag-and-drop, file picker, and up to `8` local UTF-8 sample drafts bound to a `/...` array of `{ name, mimeType, content }` | `capabilities.fileDrop` (widget bounds and samples must stay within manifest limits) |
| `DiffViewer` | Aligned Before/After line diff with `Split` / `Unified` toggle, `-`/`+`/`=` visual and screen-reader markers, and bounded LCS computation | `"diff"` in `capabilities.output` |
| `MarkdownPreview` | Offline formatted Markdown output with link navigation turned off and zero raw HTML execution | None |
| `CopyAction` | Fail-closed user-click clipboard copy with inline status or fallback notice | `"copy"` in `capabilities.output` |
| `DownloadAction` | Fail-closed user-click Blob download with sanitized basename and allowlisted plain-text MIME | `"download"` in `capabilities.output` |

Two pure client-side helpers are also registered in `dude:mini-app`:

- `deriveFilename({ name?, suffix?, fallback? })`: builds a safe basename
  `<stem><suffix><ext>` within `128` characters so download buttons derive
  non-destructive names such as `sample-draft-polished.md`.
- `setPaths({ updates?, clearPaths?, resetUserEdits?, when? })`: returns a
  validated local data-model patch that Canvas applies only on a direct trusted
  `Button` click (`event.isTrusted === true`). Pass an optional boolean `when`
  guard (literal or dynamic expression) to skip local mutation cleanly when the
  guard evaluates to `false`. Use `setPaths` to promote returned output into the
  next pass's draft or clear stale results without spending an extra agent turn;
  setting `resetUserEdits: true` releases prior client edit locks on the next
  run.

### Official A2UI 1.0

Use the names from the official
[A2UI 1.0 spec](https://a2ui.org/specification/v1.0-a2ui.md) and its
[Basic Catalog](https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json).
Apart from the offline exclusions above, the whole Basic Catalog works in
Canvas: rules in `@checks` on inputs and buttons, tabs, lists that repeat a
component for each entry in the data, alignment and weights, chips, labels for
screen readers, functions inside texts, and the official date patterns and
icons.

Canvas differs from the spec in a few places on purpose. Two of them affect most
apps:

- A failing rule on an input blocks every button that starts a run, not only
  that input. A failing rule on a button disables only that button and shows its
  `message`.
- Without `steps`, a slider with whole numbers moves in steps of 1. Set `steps`
  for anything finer, such as `"steps": 10` for 0 to 5 in halves.

The complete list is in
[`dude-pack-authoring-app-conventions`](../packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md).
Apps that use Canvas's older names, such as `checks` or `tabItems`, keep
working. Use the official names in new apps, and never both names of a field in
one component, because Canvas refuses that.

### Lists with inputs and buttons

Canvas keeps a user's edit in a list by its position. If the agent sends a
shorter list or changes the order, the edit can land on another entry. When a
list has inputs, the agent should keep the entries in order and only add new
ones at the end, or write the new list to another path. Put this rule into the
skill or agent that the app routes to, because that is what the agent reads
during a run.

Every copy of a button in a list reports the same component ID, so put something
that identifies the entry, such as its name, into the button's `context`. A list
can have up to 50 entries, and the whole data up to 128 keys. With three fields
per entry, that is about 42 entries.

## Bidirectional AG-UI runs and session recovery

Declarative mini-apps communicate strictly through Canvas's host-agnostic
AG-UI 1.0 HTTP/SSE endpoints and A2UI 1.0 operations, with zero host SDK imports
in pack definitions or UI components.

When the user clicks a `Button` declaring `action.event`, Canvas checks the
rules of all inputs and of that button, disables submit controls while busy,
collects files from any bound `FileDropZone`, and starts a same-origin
write-gated run at `POST /api/ag-ui/runs`. The server streams four SSE event
types:

- `RUN_STARTED`: transitions the workspace header to running state.
- `ACTIVITY_SNAPSHOT`: delivers cumulative `a2ui-surface` operations
  (`replace: true`) parsed against Basic Catalog plus `dude:mini-app` and
  renders updates directly into the open surface.
- `RUN_FINISHED`: releases the busy lock and marks the surface updated.
- `RUN_ERROR`: releases the busy lock and shows an inline error notice while
  leaving the user's draft untouched. If the host session turns idle before the
  agent calls `finish` or `fail`, the server terminates the run with
  `session_idle_without_result` so the app never hangs.

During a run, the host session receives only a short pointer prompt containing
`runId`, `threadId`, `surfaceId`, and `<pack>/<app-id>`, never raw user prose
or dropped files. `@dude` reads verified routes, negotiated renderer capabilities,
and read-only file copies through the flat-schema `dude_mini_app_run` tool
(`op: "read"`), streams A2UI updates (`op: "emit"`), and concludes with
`op: "finish"` or `op: "fail"`, leaving a single concise status line in chat.

Session state stays strictly in memory (zero disk writes and zero
`localStorage`):

- **Tab switches**: Canvas keeps unsent local edits in an above-tab memory store
  so switching to another view and returning restores both server results and
  local edits. Pointers listed in `userEditedPaths` stay protected from agent
  overwrites until explicitly cleared (for example by `setPaths` with
  `resetUserEdits: true` sending `userEditedPaths: []`).
- **Panel reloads**: `GET /api/ag-ui/surfaces` rehydrates active runs or latest
  completed surface snapshots from server memory while browser-only unsent edits
  clear cleanly.
- **Multi-pass compaction**: at each new turn boundary, the server compacts
  prior completed operations into one `createSurface` baseline so repeated
  passes stay inside operation and byte ceilings.
- **Live pack updates**: refreshing or uninstalling the owning pack evicts stale
  server surfaces and client drafts immediately and displays a reload or removal
  banner without restarting Canvas.

## Custom sandboxed iframe apps (`kind: "iframe"`, one-way)

Use `kind: "iframe"` only when custom rendering cannot be built from Basic
Catalog and `dude:mini-app` widgets. Iframe mini-apps remain one-way for now
and keep the full offline isolation contract:

- **Sandbox and CSP**: Canvas mounts the HTML `entry` inside
  `<iframe sandbox="allow-scripts">` with an opaque origin and strict CSP
  (`default-src 'none'`, `connect-src 'none'`). Load scripts solely from `./`
  ES modules and `/pack-app-bridge/bridge.mjs`. Omit inline `<script>` tags,
  inline handlers, `fetch()`, `XHR`, `WebSocket`, `localStorage`, and
  `document.cookie`. Never fetch `./app.json` (`403` `forbidden_asset`); read
  manifest metadata from `init` `payload.app`.
- **Host bridge (`/pack-app-bridge/bridge.mjs`)**: import
  `createPackAppClient` and `PackAppBridgeError`. Listen with `onInit` and
  `onTheme`, send one-way work handoffs with `await client.invoke({ route?,
  mode?, input?, files? }, { requestId? })` (displaying the returned `sent`,
  `blocked_by_pending`, `busy`, `unavailable`, `uncertain`, or `ok` status
  honestly with `applied: false`), and request host-mediated `"copy"` or
  `"download"` exports via `client.output({ intent, content, filename?,
  mimeType? }, { requestId? })` (passing `requestId` in the second argument and
  rendering `"diff"` locally inside the iframe). Handle `app_changed`,
  `app_removed`, and `route_unavailable` errors cleanly.
- **Theme variables**: copy each forwarded `--dude-*` CSS variable from `init`
  and `theme` messages onto `document.documentElement.style` and set
  `colorScheme` from `appearance`. Supply neutral `:root` fallbacks and keep
  styling independent of any named visual system.

## Shipped example and Compose CLI lifecycle

Inspect [`packs/writing/apps/dude-pack-writing-prose-polisher/`](../packs/writing/apps/dude-pack-writing-prose-polisher/)
(`app.json` and `surface.json`, zero HTML, CSS, or JavaScript) for the shipped
declarative reference mini-app covering plain UTF-8 file drop, local sample
drafts, pass-mode selection, bidirectional AG-UI rewrites, Before/After diffs,
change notes, multi-pass promotion via `setPaths`, and non-destructive `copy`
and derived-filename `download` actions. Its `surface.json` still uses some of
Canvas's older names, such as `checks`, so take field names from the starter
skeleton in `dude-pack-authoring-app-conventions`.

By default, `compose.mjs add <pack>` installs a pack's mini-apps with its other
artifacts. Users can opt out at install time with `--no-apps`, add or remove
`.github/apps/dude-pack-<pack>-*` later with `add-app` or `remove-app` without
overwriting customized skills or agents, and preserve that opt-out across
`refresh`. See [Pack discovery in Commands](commands.md#pack-discovery) for the
full Compose CLI flags and dry-run behavior.

## Verify your pack

After editing files under `packs/<pack>/`, run the Compose projection command
that fits the pack's install state from the repository root:

- Installed pack with apps enabled:
  `node .github/skills/dude-compose/compose.mjs refresh <pack> --root .`
- Installed pack added with `--no-apps` (`exclude_apps: true`):
  `node .github/skills/dude-compose/compose.mjs add-app <pack> --root .`
- New (uninstalled) pack:
  `node .github/skills/dude-compose/compose.mjs add <pack> --root .`

Run both verification checks from the repository root:

```bash
node .github/skills/dude-compose/compose.mjs verify --root .
node .github/skills/dude-lint/lint.mjs .
```

To validate a new pack without installing it locally, run
`node .github/skills/dude-compose/compose.mjs verify --root .` by itself.
`verify` temp-installs each catalog pack on top of core and checks for zero
failures and zero leftovers, while `dude-lint` validates installed projections,
manifests, declarative surfaces, live route targets, and reference hygiene.
