---
name: dude-pack-authoring-app-conventions
description: "Use when authoring, updating, or validating a Dude pack Canvas mini-app: declarative A2UI 1.0 surface JSON (kind: 'declarative'), dude:mini-app catalog, AG-UI 1.0 bidirectional runs, apps/ layout, provides.apps, app.json v1, routes, file-drop/output limits, or one-way kind: 'iframe' CSP, /pack-app-bridge/bridge.mjs, and --dude-* tokens. Do NOT use for general pack.md work without mini-apps (dude-pack-authoring-pack-conventions)."
argument-hint: "the owning pack name and mini-app id or capability"
---

# App Conventions

## Purpose

Author, update, and validate optional Dude pack Canvas mini-apps. Default new mini-apps to `kind: "declarative"` (A2UI 1.0 `surface` JSON + `dude:mini-app` catalog + AG-UI 1.0 bidirectional runs); use `kind: "iframe"` (one-way) only when custom rendering cannot use catalog widgets.

## Layout, Assets, and Limits

- Source: `packs/<pack>/apps/dude-pack-<pack>-<app-id>/`; installed: `.github/apps/dude-pack-<pack>-<app-id>/`. Match `pack.md` `provides.apps` to `apps/` when either is non-empty.
- Hygiene: regular files/dirs only; reject symlinks (`O_NOFOLLOW`, `nlink === 1`), dotfiles, traversal, and unallowlisted extensions. Revision is `sha256:<64-hex>` over code-point-sorted relative paths and bytes (including `app.json`).
- Declarative (`kind: "declarative"`): ship `app.json` + `surface` `.json`; forbid `.html`, `.htm`, `.js`, `.mjs`, `.css` (`disallowed_asset_type`). `/api/pack-apps` returns validated `initialSurface`; `GET /pack-app/<pack>/<app-id>/*` returns `403 forbidden_asset`.
- Iframe (`kind: "iframe"`): `PACK_APP_STATIC_MIME` (17): `.html`, `.htm`, `.mjs`, `.js`, `.css`, `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.woff`, `.woff2`, `.ttf`, `.otf`, `.json`, `.txt`. Raw `app.json` returns `403 forbidden_asset` (read bridge `init` `payload.app`); removed apps return `404 not_found`.

| Limit | Value | Scope |
| --- | --- | --- |
| `maxManifestBytes` / `surface` | `16,384` / `262,144` (256 KiB) | `app.json` / declarative `surface` JSON (`surface_too_large`). |
| `maxAssetBytes` / `maxAppTotalBytes` | `4,194,304` / `16,777,216` | Single asset (4 MiB) / app dir (16 MiB); `maxAppFiles`: `128`, `maxAppDepth`: `8`. |
| `maxDropFileBytes` / `maxDropFiles` | `262,144` / `4` | Per file & combined / count (default `1`); `maxInputTextBytes`: `8,192`. |
| `maxRunBodyBytes` / `maxInvokeBodyBytes` | `327,680` (320 KiB) | `POST /api/ag-ui/runs` & `/api/pack-apps/invoke` (`256 KiB`/AG-UI payload). |
| `A2UI_LIMITS.maxMiniAppStringLength` | `262,144` (256 KiB) | Mini-app `dataModel`/`action.context` strings (UTF-8 BOM `\uFEFF` OK; Inbox/regex: `4,096`). |

## Closed `app.json` v1 Schema and Route Ownership

Reject unknown keys (`invalid_manifest`) and prototype keys (`__proto__`, `constructor`, `prototype` -> `forbidden_key`) anywhere. Single-line strings disallow blanks and control chars.

| Key | Req | Rule |
| --- | --- | --- |
| `schemaVersion` / `kind` | Yes / No | `schemaVersion`: `1`. `kind` (`PACK_APP_KINDS`): `"declarative"` (default recommendation) or `"iframe"` (default if omitted). |
| `id` / `pack` | Yes | `id`: `/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/` (`1..64`, matches `<app-id>`, `id_mismatch`); `pack`: `/^[a-z][a-z0-9-]*[a-z0-9]$/` (`pack_mismatch`). |
| `name` / `category` / `description` / `accepts` | Yes | Single-line strings: `1..80`, `1..40`, `1..280`, `1..160` chars. |
| `icon` / `keywords` | Yes | `icon` (`PACK_APP_ICONS`, 11): `pen`, `eye`, `palette`, `pack`, `tag`, `link`, `book`, `file`, `code`, `wrench`, `sparkles`. `keywords`: `0..20` unique (`1..40` chars). |
| `surface` / `entry` | Cond | Mutually exclusive (`invalid_manifest`). `"declarative"` requires `surface` (relative `.json`, not `app.json`, `missing_surface`, `<= 256 KiB` A2UI 1.0 + capability valid); `"iframe"` (or omitted `kind`) requires `entry` (relative `.html`, `missing_entry`). Both: `1..256` chars, depth `<= 8`, no leading `/`, `\`, `..`, dotfiles, `% ? # :`. |
| `routes` | Yes | `1..8` unique `{ kind: "skill" \| "agent", name }`. |
| `capabilities` | Yes | Closed `{ invokeRoutes: boolean, output: ("copy" \| "diff" \| "download")[], fileDrop?: { extensions, mimeTypes, maxBytes?, maxFiles? } }`. Unique `PACK_APP_OUTPUTS` (3); `maxBytes`: `1..262144`; `maxFiles`: `1..4` (default `1`). |
| `modes` | No | `1..8` unique `{ id, label, description }` (`id` slug `1..64`; `label` `1..60`; `description` `1..200`). |

Routes (`validatePackAppRoute`): allow same-pack `dude-pack-<pack>-<slug>` (`skill`/`agent`) and core `dude` (`agent` only) or `dude-<slug>` (not `dude-pack-*`/`dude-local-*`); reject foreign `dude-pack-<other>-*` and `dude-local*` (`foreign_route`) or outside namespaces (`invalid_route`). Must exist at `.github/skills/dude-pack-<pack>-<slug>/SKILL.md` (or `.github/skills/<name>/SKILL.md`) or `.github/agents/dude-pack-<pack>-<slug>.agent.md` (`@dude-pack-<pack>-<slug>`).

## Declarative A2UI 1.0 Surfaces and `dude:mini-app` Catalog (Default)

- Single-surface (`validateDeclarativeSurfaceBytes`): `surface` JSON (`<= 256 KiB` UTF-8, zero prototype keys) holds an A2UI 1.0 message array (`[{"version": "1.0", "createSurface": {...}}]` or `{"version": "1.0", "messages": [...]}`). Strict parse (`allowPartialDegradation: false`, `allowIncomplete: false`) requires one active surface `surfaceId: "<pack>:<id>"`, canonical `root`, and zero deleted/pending/degraded nodes (`invalid_surface`).
- Composition: official Basic Catalog (`https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json`) + `dude:mini-app` (`"@catalogId": "dude:mini-app"`).

### Official A2UI 1.0 and Where Canvas Differs

Write official A2UI 1.0. If you aren't sure about a name or a value, look it up in the spec (https://a2ui.org/specification/v1.0-a2ui.md) or the Basic Catalog instead of writing from memory. This is the reference list of deliberate differences, for mini-apps and `Inbox` forms:

- Left out: `Image`, `Video`, `AudioPlayer` (`excluded_component`), and `openUrl` (`excluded_action`). A `surface.json` that uses them is refused. During a run and in `Inbox` forms, a muted note takes their place.
- Without effect: `userMessage` on events, `@metadata`, links in `Text`, and unknown fields on Basic Catalog components, so a wrong name goes unnoticed. An icon given as `svgPath` shows a dot.
- Markdown: only a `Text` without a variant or with `body` reads it. Put file names and code in backticks there, or `src/__init__.py` loses its underscores. Captions, the variants `h1` to `h5`, button texts, labels, and options are plain text.
- References: Canvas refuses a component that nothing refers to, and a reference to one that doesn't exist. During a run, send a new component in the same `emit` or `finish` as the one that refers to it.
- Rules (`@checks`): a failing rule on an input blocks every `Button` with an `event`, not only that input. A failing rule on a `Button` disables only that button and shows its `message`. If each entry of a list has its own button, put the rule there, because a rule on an input makes the user fill in every entry first. A result with the `severity` `warning` or `info` doesn't block, but it isn't shown either.
- `required` also fails for blank text, an unticked `CheckBox`, and an empty object. `regex` allows no lookahead and at most 160 characters, and it accepts some patterns that the spec refuses.
- `ChoicePicker`: a single choice is sent as text, unless the data starts with a list, such as `[]`.
- `Slider`: without `steps`, it moves in steps of 1 if `min`, `max`, and the start value are whole numbers. Leave `steps` out for whole numbers, and set it for anything finer, such as `"steps": 10` for 0 to 5 in halves. In a mini-app list, all sliders move freely once the user has changed a free one.
- `DateTimeInput`: the default is a date. `min` and `max` must be fixed values, and each value must match the input: `2026-12-31`, `14:30`, or `2026-12-31T14:30`.
- IDs and event names: only ASCII, starting with a letter or a digit. In IDs, the spec also rules out hyphens and a digit at the start, so `send_button` works everywhere.
- Bindings: an object with `path` as its only key, or with `call` and at most `args` and `returnType`, is read as an expression, even as a button's `context`. For a file, use another key, such as `{"file": "docs/setup.md"}`.
- Limits (`A2UI_LIMITS`): 64 declared and 256 shown components, depth 8, 50 list entries, options, tabs, or children, 8 rules per component, and 128 keys in the whole data. A list with three fields per entry reaches those at about 42 entries. `Inbox` forms: 4,096 bytes per text and 64 KiB in total; mini-apps: see the table above.
- `updateDataModel` with `null` removes a list entry and moves the later ones up, while the spec leaves `null` in its place; sending the whole list without the entry works the same everywhere.
- User edits in a mini-app list stay tied to the position, so an edit can land on another entry when the agent sends a different list. If a list has inputs, the agent keeps the entries in order and only adds new ones at the end. Otherwise, it writes the new list to another path. Put this rule into the skill or agent that the app routes to.
- `setPaths` in a list needs absolute target pointers. Only its values can use relative paths.

These points follow the spec, but they are easy to miss:

- Without `align`, the parts of a `Row` line up at the top. Set `"align": "center"` if an icon or a text stands next to a button or another text.
- A click on a `Button` goes through even if every input is empty, so add a `required` rule for each input you need (in a list, on the entry's button).
- In a list (`"children": {"path": "/items", "componentId": "item"}` on `Row`, `Column`, or `List`), paths without a leading `/` belong to the entry, and `{"@call": "@index", "args": {"offset": 1}}` counts from 1. `sourceComponentId` is the same for every entry, so put what identifies the entry into `context`.

These older names still work: `checks`, `tabItems`, `step`, and `path` and `call` without `@`. Canvas refuses a component that has both names of a field. Also only in Canvas: variants such as `radio`, `select`, `email`, `secondary`, and `h3`, `label` on `Button`, `{key}` in `formatString`, and date presets such as `medium`. New apps use official names only.

### `dude:mini-app` Components (`"@catalogId": "dude:mini-app"`)

Closed prop sets (`invalid_component`), plus `weight` and `@accessibility` on each; string props accept literals, `{"@path": ...}`, or `{"@call": ...}`. Capability mismatches fail static checks and degrade calmly in place at runtime.

| Component | Required Props | Optional Props | Capability & Safety Rules |
| --- | --- | --- | --- |
| `FileDropZone` | `value` (`{"@path": "/..."}` array of `{ name, mimeType, content }`) | `label`, `hint`, `accept` (ext subset), `maxFiles` (`1..4`), `maxBytes` (`1..262144`), `samples` (`<= 8` `{ id, label, name, mimeType, content }`), `@checks` | Requires `capabilities.fileDrop`; props/samples within manifest bounds; plain UTF-8 (`<= 256 KiB`, BOM OK). |
| `DiffViewer` | `before`, `after` | `beforeLabel`, `afterLabel`, `emptyText` | Requires `"diff"` in `capabilities.output`. Bounded LCS (`n * m <= 250,000`, linear fallback), split/unified toggle, `-`/`+`/`=` + SR labels, plain text only. |
| `MarkdownPreview` | `content` | `label`, `emptyText` | No extra capability. Offline Markdown (`allowLinks` off), zero remote media/HTML. |
| `CopyAction` | `label`, `content` | `variant` (`primary` \| `secondary` \| `borderless` \| `default` \| `danger` \| `quiet`) | Requires `"copy"` in `capabilities.output`. Fail-closed direct click (`event.isTrusted === true`; never on render/snapshot), `<= 256 KiB`, honest feedback. |
| `DownloadAction` | `label`, `content`, `filename` | `mimeType` (default `text/plain`), `variant` | Requires `"download"` in `capabilities.output`. Fail-closed direct click, `<= 256 KiB` plain UTF-8, safe basename, `DUDE_MINI_APP_OUTPUT_MIMES`, non-destructive Blob download. |

### `dude:mini-app` Functions (`DUDE_MINI_APP_FUNCTIONS`)

- `deriveFilename({ name?, suffix?, fallback? })`: pure basename sanitizer returning `<stem><suffix><ext>` (`<= 128` chars, safe basename), falling back to sanitized `fallback` or `"output.txt"`.
- `setPaths({ updates?, clearPaths?, resetUserEdits?, when? })`: closed args (`updates`: `<= 32` strict `/` pointers -> bounded plain JSON, strings `<= 256 KiB`; `clearPaths`: `<= 32` strict `/` pointers; `resetUserEdits`: bool, default `false`; `when`: optional boolean). Applied locally by Canvas **only** on direct user-activated `Button` `action.functionCall` click (`isTrusted === true`); if `when` resolves to `false`, Canvas skips local mutation cleanly without modifying the data model or user-edit locks. Surface checks statically validate `setPaths` args (`when` as a boolean literal or dynamic expression; `invalid_pointer`, `invalid_component`, `unsafe_key`).

## Plain UTF-8 File-Drop and Output Allowlists

- `PACK_APP_FILE_DROP_ALLOWLIST` / `DUDE_MINI_APP_FILE_DROP_ALLOWLIST` (10 extensions, optional `charset=utf-8`; all also accept `text/plain`): `.md`/`.markdown` (`text/markdown`), `.txt`, `.json` (`application/json`), `.yml`/`.yaml` (`text/yaml`, `application/x-yaml`), `.csv` (`text/csv`), `.css` (`text/css`), `.html` (`text/html`), `.xml` (`application/xml`, `text/xml`).
- `DUDE_MINI_APP_OUTPUT_MIMES` / `OUTPUT_MIME_ALLOWLIST` (10): `text/plain`, `text/markdown`, `application/json`, `text/yaml`, `application/x-yaml`, `text/csv`, `text/css`, `text/html`, `application/xml`, `text/xml`.
- Rules: declare a subset in `capabilities.fileDrop`; plain basename (`1..128` chars, trimmed, no `/`, `\`, `..`, `:`, leading `.`, control chars); accept UTF-8 BOM (`\uFEFF`); reject binaries (`.docx`, PDFs), NUL/binary control bytes, lone surrogates, and path keys (`path`, `filePath`, `fullPath`, `savePath`, `targetPath`, `webkitRelativePath`, `overwritePath`, `outputPath`, `writePath`). Server passes frozen read-only `{ name, extension, mimeType, byteLength, sha256, content }` to `@dude` with zero workspace writes.

## AG-UI 1.0 Bidirectional Run Lifecycle

- Host-agnostic & in-memory: surfaces, catalog, and Canvas use only AG-UI 1.0 HTTP/SSE and A2UI 1.0 JSON (zero host SDK imports or transcript coupling). Identity: `threadId = "dude-canvas"`, `surfaceId = "<pack>:<id>"`; zero disk writes or `localStorage`.
- `POST /api/ag-ui/runs` (same-origin, write-gated, `<= 320 KiB` `RunAgentInput`):
  - `Button` `action.event: { name, context }` runs checks, locks submits while busy, collects bound `FileDropZone` files, extracts optional declared `mode`/`route`/`input`, and posts `forwardedProps: { a2uiAction, a2uiRendererCapabilities, dudeApp }` (`appRevision`, `surfaceId`, `userEditedPaths`).
  - Pre-stream errors return JSON (`400`/`403`/`404`, `409` `run_busy`/`busy`/`blocked_by_pending`/`stale_revision`/`app_changed`/`identity_mismatch`, `413` `payload_too_large`, `503` `unavailable`/`capacity`).
  - Streams **4 SSE events** (`data: <json>\n\n`; others like `ACTIVITY_DELTA`/`STATE_*`/`TEXT_MESSAGE_*` fail `unsupported_event`): `RUN_STARTED` (`threadId`, `runId`, `parentRunId?`), `ACTIVITY_SNAPSHOT` (`messageId`, `activityType: "a2ui-surface"`, `content: { a2ui_operations }`, `replace: true`, `dude:mini-app` registry; `maxOperationsPerSurface: 256`, `maxEventsPerRun: 64`), `RUN_FINISHED` (`threadId`, `runId`, `result?`), `RUN_ERROR` (`message`, `code?`, `threadId?`, `runId?`; guarantees `session_idle_without_result` on idle without `finish`/`fail`, plus `run_aborted`, `session_error`, `dispatch_failed`, `app_changed`).
- `dude_mini_app_run`: host gets a pointer prompt (`runId`, `threadId`, `surfaceId`, `pack/appId`), never raw prose/files. `@dude` invokes flat-schema `dude_mini_app_run` bound to `(runId, sessionId, workspaceId, providerGeneration, appRevision)`: `read` (`routes`, `mode`/`modeLabel`, `input`, frozen `files`, `a2uiAction`, `a2uiRendererCapabilities`, `supportedCatalogIds`, `userEditedPaths`, `latestSnapshot`, `dataModel`), `emit` (`operations`, `1..128` ops for active `surfaceId`), `finish` (`operations?`, `summary? <= 512` B), `fail` (`errorMessage <= 2,048` B, `errorCode? <= 64` B). `@dude` leaves one status line in chat while results update the app.
- Rehydration (`GET /api/ag-ui/surfaces`): returns `{ surfaces }` or `?threadId=<id>&surfaceId=<id>` (`{ found, entry }`) after reconciling live apps. Tab switches keep server snapshots + above-tab unsent edits; panel reloads restore server snapshots and clear unsent edits; session end or app refresh/removal evicts all state.
- `userEditedPaths` & compaction: local edits protect RFC 6901 pointers (`<= 128`) from agent overwrites. Omitting `userEditedPaths` keeps server locks; sending an explicit array (including `[]` after `setPaths` `resetUserEdits: true`) releases prior locks. Turn start compacts prior completed history into one `createSurface` baseline (keeping `userEditedPaths`) so multi-pass runs stay within `256` ops and `256 KiB`.

## Declarative Starter Skeleton

`app.json` and `surface.json` under `packs/<pack>/apps/dude-pack-<pack>-<app-id>/` (zero HTML, JS, or CSS):

```json
{"schemaVersion":1,"kind":"declarative","id":"<app-id>","pack":"<pack>",
 "name":"<App Name>","category":"<Category>","icon":"wrench",
 "description":"<Short summary>","keywords":["<topic>"],
 "accepts":"Plain UTF-8 Markdown or text draft","surface":"surface.json",
 "routes":[{"kind":"skill","name":"dude-pack-<pack>-<slug>"}],
 "capabilities":{"invokeRoutes":true,"output":["copy","diff","download"],
   "fileDrop":{"extensions":[".md",".txt"],"mimeTypes":["text/markdown","text/plain"],"maxFiles":1}}}
```

```json
[{"version":"1.0","createSurface":{
  "surfaceId":"<pack>:<app-id>",
  "catalogId":"https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
  "components":[
    {"id":"root","component":"Column","children":["drop","note","run","diff","promote","out"]},
    {"id":"drop","component":"FileDropZone","@catalogId":"dude:mini-app","label":"Draft","value":{"@path":"/draft/files"}},
    {"id":"note","component":"TextField","label":"Focus note","value":{"@path":"/draft/note"}},
    {"id":"run","component":"Button","variant":"primary","child":"run_label",
      "@checks":[{"condition":{"@call":"required","args":{"value":{"@path":"/draft/files"}}},"message":"Drop a draft first."}],
      "action":{"event":{"name":"run_pass","context":{"input":{"@path":"/draft/note"}}}}},
    {"id":"run_label","component":"Text","text":"Run with Dude"},
    {"id":"diff","component":"DiffViewer","@catalogId":"dude:mini-app",
      "before":{"@path":"/draft/files/0/content"},"after":{"@path":"/result/revised"}},
    {"id":"promote","component":"Button","child":"promote_label",
      "@checks":[{"condition":{"@call":"required","args":{"value":{"@path":"/result/revised"}}},"message":"Run a pass first."}],
      "action":{"functionCall":{"@call":"setPaths","args":{
        "updates":{"/draft/files/0/content":{"@path":"/result/revised"}},
        "clearPaths":["/result/revised"],"resetUserEdits":true}}}},
    {"id":"promote_label","component":"Text","text":"Use revised as draft"},
    {"id":"out","component":"Row","children":["copy","save"]},
    {"id":"copy","component":"CopyAction","@catalogId":"dude:mini-app","label":"Copy","content":{"@path":"/result/revised"}},
    {"id":"save","component":"DownloadAction","@catalogId":"dude:mini-app","label":"Download",
      "content":{"@path":"/result/revised"},"mimeType":"text/markdown",
      "filename":{"@call":"deriveFilename","args":{"name":{"@path":"/draft/files/0/name"},"suffix":"-revised","fallback":"output.md"}}}
  ],
  "dataModel":{"draft":{"files":[],"note":""},"result":{"revised":""}}
}}]
```

## Custom Sandboxed Iframe Apps (`kind: "iframe"`, One-Way)

`kind: "iframe"` (and omitted `kind`) stays **one-way** for now: invocations hand off to `@dude` with fenced JSON and return `{ status, receiptId?, applied: false, message? }` without streaming results back.

### Offline Sandbox, CSP, and Theme Tokens

- Sandbox: `<iframe sandbox="allow-scripts" src="/pack-app/<pack>/<app-id>/<entry>">` (opaque origin; no `allow-same-origin`/`allow-top-navigation`/`allow-popups`/`allow-downloads`).
- HTML CSP (`buildPackAppHtmlCsp`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `<base>` = `<origin>/pack-app/<pack>/<app-id>/`): `sandbox allow-scripts; default-src 'none'; script-src <base> <origin>/pack-app-bridge/bridge.mjs; style-src 'unsafe-inline' <base>; img-src data: <base>; font-src data: <base>; connect-src 'none'; worker-src 'none'; frame-src 'none'; child-src 'none'; object-src 'none'; media-src 'none'; base-uri 'none'; form-action 'none'`
- Constraints: external `./` ES modules and `/pack-app-bridge/bridge.mjs` only; zero inline `<script>`/handlers, `fetch()`/`XHR`/`WebSocket`/`/api/*`, `localStorage`, or `document.cookie`.
- Theme tokens: `init` (`payload.theme`) & `theme` (`payload`) send `{ appearance, theme, tokens }` (`"light"`/`"dark"`, schema allows `"system"`). Apply via `document.documentElement.style.setProperty(k, v)` with neutral `:root` fallbacks; stay neutral to named visual systems.

| Group (31 tokens) | `--dude-*` CSS Variables |
| --- | --- |
| Backgrounds (6) | `--dude-bg-surface`, `--dude-bg-sunken`, `--dude-bg-raised`, `--dude-bg-selected`, `--dude-bg-hover`, `--dude-bg-disabled` |
| Foregrounds (4) | `--dude-fg-default`, `--dude-fg-muted`, `--dude-fg-disabled`, `--dude-fg-on-accent` |
| Borders (4) | `--dude-border-default`, `--dude-border-muted`, `--dude-border-control`, `--dude-border-control-hover` |
| Accent/focus (4) | `--dude-accent-emphasis`, `--dude-accent-emphasis-hover`, `--dude-accent-subtle`, `--dude-focus-ring` |
| Status (6) | `--dude-success-fg`, `--dude-success-subtle`, `--dude-attention-fg`, `--dude-attention-subtle`, `--dude-danger-fg`, `--dude-danger-subtle` |
| Radii (3) | `--dude-radius-sm`, `--dude-radius-md`, `--dude-radius-lg` |
| Type (4) | `--dude-font-ui`, `--dude-font-mono`, `--dude-text-200`, `--dude-text-300` |

### Bridge Client API (`/pack-app-bridge/bridge.mjs`)

Import `createPackAppClient`, `PackAppBridgeError` (protocol `"dude-pack-app"` v1, UUID v4 `channel`); binds immutably to first valid `init` from `parentWindow` on `http(s)://`, auto-posts `ready`.

- Methods (`createPackAppClient(opts?)`): `isReady()`, `getChannel()`, `getParentOrigin()`, `ready()`; `invoke(payload, { requestId? }) -> Promise<ResultPayload>` (`{ route?, mode?, input?, files? }`, auto `req-<seq>`, needs `invokeRoutes: true` & declared `route`/`mode`, omitted `route` targets all, rejects `PackAppBridgeError(code, message)`); `output(payload, { requestId? }) -> Envelope` (sync `{ intent: "copy", content, mimeType? }` or `{ intent: "download", content, filename, mimeType? }`, `"diff"` stays in-iframe, pass `requestId` in 2nd arg, watch `onResult`/`onError` for `ok`/`clipboard_unavailable`/`download_unavailable`/`unsupported_output`); `onInit(fn)` (replays cached `init`), `onTheme(fn)`, `onResult(fn)`, `onError(fn)` (return unsubscribe); `dispose()` (unbinds, rejects pending `invoke()` with `bridge_disposed`).
- Envelopes: App -> Host `ready`, `invoke`, `output`; Host -> App `init` (`{ app: { id, pack, name, revision, routes, capabilities, modes? }, theme? }`), `theme` (`{ appearance, theme?, tokens? }`), `result` (`requestId` + `{ status, receiptId?, applied?, message?, data? }`), `error` (`requestId?` + `{ code, message }`).
- `BRIDGE_LIMITS`: `maxEnvelopeBytes` `327,680`, `maxOutputBytes`/`maxDropFileBytes`/`maxResultBytes` `262,144`, `maxInputTextBytes` `8,192`, `maxDropFiles` `4`, `maxErrorMessageLength` `512`, `maxFilenameLength` `128`, `maxThemeTokens` `64`, `maxDepth` `12`.
- `RESULT_STATUS_VALUES` (6): `sent`, `blocked_by_pending`, `busy`, `unavailable`, `uncertain`, `ok` (never mark writes applied). Forbidden keys: prototype (`forbidden_key`), path keys above (`external_path_rejected`), command (`forbidden_field`: `command`, `shell`, `prompt`, `exec`, `cwd`, `env`, `argv`, `args`). Lifecycle errors: `app_changed`, `app_removed`, `route_unavailable`.

## Reference and Verification

- Reference: `packs/writing/apps/dude-pack-writing-prose-polisher/` (`app.json` + `surface.json`, zero HTML/JS/CSS: `FileDropZone` samples, `ChoicePicker`, `DiffViewer`, `MarkdownPreview`, `setPaths`, `CopyAction`, `DownloadAction` + `deriveFilename`). Its `surface.json` still uses some older names, such as `checks` and `radio`, so take field names from the skeleton.
- Verify `provides.apps`, closed `app.json` v1, placeholder routes (`@dude-pack-<pack>-<slug>`, `.github/skills/dude-pack-<pack>-<slug>/`), declarative zero-code + capability checks, iframe CSP + neutral `--dude-*` fallbacks, and honest error/handoff states.
- Project/verify after editing `packs/<pack>/`: `node .github/skills/dude-compose/compose.mjs refresh <pack> --root .` (installed), `compose.mjs add-app <pack> --root .` (`--no-apps`), or `compose.mjs add <pack> --root .` (new), then `node .github/skills/dude-compose/compose.mjs verify --root .` and `node .github/skills/dude-lint/lint.mjs .` (or `compose.mjs verify --root .` alone).
