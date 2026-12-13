# API Contract: Dude Canvas Redesign

Spec: `.dude/specs/089-dude-canvas-redesign/spec.md`
Plan: `.dude/specs/089-dude-canvas-redesign/plan.md`

This contract defines the loopback HTTP routes added or extended by Feature 089 in `src/extensions/dude/lib/canvas-server.mjs` and the existing shipped routes preserved without behavioral change.

## Shared loopback server rules

Every route below runs on the per-instance loopback server (`http://127.0.0.1:<port>/`).

- **Host and cross-site guard:** All routes (except the opaque Review iframe's `/review-source/*` and `/review/*` static reads) enforce `isTrustedRequest(req)` (`Sec-Fetch-Site` absent, `same-origin`, or `none`; loopback `Host` matching exact `new URL(instance.url).host`; `Origin` absent or `http://${host}`). Failure returns `403 {"error":"Cross-origin requests are not allowed."}`.
- **Mutation and CSRF guards:** State-changing and session-action `POST` routes enforce exact `req.url === pathname` (`404 {"error":"Not found."}` on query strings, suffixes, or other methods), exact same-origin `req.headers.origin === new URL(instance.url).origin` (`403 {"error":"Same-origin action required."}`), and base `Content-Type: application/json` (`415 {"error":"JSON action required."}`).
- **JSON parsing and limits:** Request bodies decode as strict UTF-8 JSON within each route's byte limit. Oversize payloads return `413 {"error":"invalid_input"}`; malformed UTF-8, invalid JSON, or schema mismatches return `400 {"error":"invalid_input"}`.
- **Update write gate:** Workspace-changing routes in `GATED_ROUTES` check the update write gate before and after reading the body (`409 {"error":"<refusal>"}`) and hold an in-process commit slot (`holdCommit()`) while in flight.
- **Caching:** JSON responses send `Cache-Control: no-store` and `Content-Type: application/json; charset=utf-8`.

## Appearance preferences and initial bootstrap

Storage remains per-user at `$COPILOT_HOME/extensions/dude/artifacts/canvas-preferences.json` (fallback `~/.copilot/extensions/dude/artifacts/canvas-preferences.json`), resolved per call outside every repository.

### `CanvasPreferences` schema

| Key | Allowed values | Default |
| --- | --- | --- |
| `followAppTheme` | `boolean` | `false` |
| `checkForUpdatesOnSessionStart` | `boolean` | `true` |
| `theme` | `'clearline' \| 'dude' \| 'strata'` | `'clearline'` |
| `mode` | `'light' \| 'dark' \| 'system'` | `'light'` |
| `density` | `'comfortable' \| 'compact'` | `'comfortable'` |
| `textScale` | `13 \| 14 \| 15 \| 16` | `14` |
| `fontSource` | `'system' \| 'theme'` | `'system'` |

`parseStored()` accepts four states on read without writing to disk:

1. Absent file (`ENOENT`): returns all seven defaults.
2. Legacy 1-key document `{"followAppTheme": <boolean>}`: fills the remaining six keys with defaults.
3. Shipped 2-key document `{"followAppTheme": <boolean>, "checkForUpdatesOnSessionStart": <boolean>}`: fills the remaining five keys with defaults.
4. Complete 7-key document with exact valid types and values.

Any unknown key, other partial subset, wrong type, array, malformed JSON, or non-`ENOENT` I/O failure produces `preference_unreadable`. Reading never repairs or overwrites the file.

### `GET /api/canvas-preferences`

- **Preconditions:** Exact path with zero request body (`content-length` nonzero or `transfer-encoding` -> `400 {"error":"invalid_input"}`). Bound and unbound Canvas instances both answer.
- **Responses:**
  - `200`: complete 7-key `CanvasPreferences` JSON object.
  - `503`: `{"error":"preference_unreadable"}`.

### `POST /api/canvas-preferences`

- **Preconditions:** Mutation guards (`403`, `415`, `404`), body limit `MAX_BODY_BYTES` (4 KiB -> `413`).
- **Request body:** Single-key patch holding exactly one own key from `CanvasPreferences` with a valid scalar value, for example `{"theme":"strata"}` or `{"textScale":15}`. Multiple keys, unknown keys, or invalid values return `400 {"error":"invalid_input"}`.
- **Persistence:** Saves serialize one at a time per process (`saving` queue). Each save rereads the current file, refuses to overwrite an unreadable file, writes the complete 7-key JSON to a unique sibling temp file, and atomically renames it over `canvas-preferences.json`. Saving never starts an update check, pack read, workspace write, or agent turn.
- **Responses:**
  - `200`: complete saved 7-key `CanvasPreferences` JSON object.
  - `503`: `{"error":"preference_unreadable"}` (existing file left untouched).
  - `500`: `{"error":"preference_write_failed"}` (staging file removed; previous file left untouched).

### `GET /` HTML bootstrap payload

`bootstrapPage()` in `canvas-server.mjs` calls `readCanvasPreferences()` while serving `src/extensions/dude/ui/index.html` (`Cache-Control: no-store`, `Content-Security-Policy: frame-src <instance-origin>/review-source/`). It injects validated paint attributes on `<html>` (extending `data-dude-follow-app-theme` for theme, mode, density, text scale, and font source) and replaces the single fixed `<script type="application/json" id="dude-canvas-bootstrap">` slot so initial visible paint applies Clearline light or the saved appearance with zero flash.

Valid read payload:

```json
{
  "followAppTheme": false,
  "checkForUpdatesOnSessionStart": true,
  "theme": "clearline",
  "mode": "light",
  "density": "comfortable",
  "textScale": 14,
  "fontSource": "system",
  "preferenceError": null
}
```

When `readCanvasPreferences()` returns `preference_unreadable`, `GET /` still responds `200 text/html` with the seven default values above and `"preferenceError": "preference_unreadable"`. Canvas uses that signal to display the warning and read-only `Retry` control without treating defaults as saved.

## Extended read-only work index and projection

`GET /api/work-index` and `GET /api/projection` (plus `POST /api/refresh`) keep their existing transport envelopes and identity keys (`ideaPath`, `specPath`) while adopting 067's shared stage, classification, and progress rules from `src/skills/dude-engine/lib/feature.mjs` and `src/skills/dude-engine/lib/work-progress.mjs`.

### `GET /api/work-index` additions

Exact path `req.url === '/api/work-index'` on a bound instance (`200`). Each entry in `items[]` stays keyed by exact `ideaPath` (never lifecycle number alone) and adds:

| Field | Type | Contract |
| --- | --- | --- |
| `workIntent` | `'create' \| 'fix' \| 'maintain' \| 'explore' \| null` | Normalized token from `readWorkClassification()`; `null` when unrecorded, unrecognized, or unreadable. |
| `workDomain` | `'code' \| 'design' \| 'writing' \| 'video' \| null` | Normalized token from `readWorkClassification()`; `null` when unrecorded, unrecognized, or unreadable. |
| `classificationWords` | `string[]` | 0 to 2 quiet plain words mapped from normalized tokens (`Fix`, `New`, `Maintenance`, `Exploration`, `Code`, `Design`, `Writing`, `Video`); `[]` when unrecorded, unrecognized, or unreadable. |
| `stage` | `'Captured' \| 'Defined' \| 'In progress' \| 'Blocked' \| 'Completed' \| 'Closed' \| null` | Shared 067 stage rule (`workStage()`); `null` when unavailable. Replaces legacy `Idea`, `Verified`, and `Completed without a package` labels. |
| `dependsOn` | `string[]` | Declared `depends-on:` prerequisite slugs from ledger frontmatter (094); `[]` when none declared. |
| `epic` | `{ kind: 'shared-outcome' \| 'tracked-epic', key: string, title: string \| null, members?: string[] } \| null` | Lane-agnostic grouping data derived strictly from 094 Lightweight shared-outcome target features with declared prerequisites or Beads epic/parent links when tracked work is authoritative; `null` otherwise. Never inferred from numbers or names; adds no Epic schema. |

### `GET /api/projection` and `POST /api/refresh` additions

`GET /api/projection` returns `200 { projection, freshness }`; `POST /api/refresh` returns `200 { projection, freshness, replaced }`. On `projection` (and `selected`), Feature 089 updates or adds:

- **`stage`, `workIntent`, `workDomain`, `classificationWords`, `dependsOn`, `epic`:** Identical schema and values as `/api/work-index` for the selected record.
- **`design`:** `null` when not a design feature (or draft/resolved), or `{ status: 'exploring' | 'proposed' | 'approved' | 'unrecognized' | 'unavailable', reason: string | null, source: string | null }` parsed from spec frontmatter bytes already read.
- **`progress`:** The assembled read-only 067 progress report returned by `workProgress()`:
  ```json
  {
    "subject": { "ideaPath": "...", "specPath": "...|null", "number": "089|null", "slug": "..." },
    "words": ["Fix", "Code"],
    "stage": { "value": "In progress|null", "reason": "string|null", "source": "string|null" },
    "phases": { "state": "current|none|not-exposed|unavailable", "reason": "string|null", "source": "string|null", "items": ["..."] },
    "design": { "status": "proposed", "reason": null, "source": "..." },
    "checkpoints": [{ "kind": "design-proposed|design-approved", "source": "..." }],
    "gates": [{ "kind": "design-approval", "source": "..." }],
    "requests": { "state": "current|partial|unavailable", "reason": "string|null", "source": "string|null", "items": [] },
    "unknown": ["phases|design|gates"]
  }
  ```
  `canvas-server.mjs` joins `progress.requests` with the live `instance.needsYou.read()` at the HTTP response boundary for `GET /api/projection` and `POST /api/refresh` and never caches live request state into the disk projection. Matching owner-qualified live requests (blocking or advisory) appear in `progress.requests.items` as `{ requestRef, class, owner, blocking }` for `Waiting for you` supporting detail without adding a gate or altering `stage`. Partial or unavailable request coverage sets `progress.requests.state` to `'partial'` or `'unavailable'` with an explicit `reason`.
- **`taskDetails`:** Expands each canonical task unit with durable key (`T001@xxxxxxxx`), `phase` heading (`null` on authoritative tracked work, never backfilled from Markdown mirrors), `parallel` (`[P]` flag), `deps`, `blockedBy`, full canonical body lines, status (`open` | `in-progress` | `blocked` | `done`), and recorded evidence notes.
- **`specExcerpt` and `planExcerpt`:** Bounded safe read-only Markdown excerpts for the `Spec & Plan` tab, read through `resolveMutationPath` with no-symlink enforcement and a capped byte budget (at most 64 KiB each):
  - `{ state: 'read', path: string, contentIdentity: 'sha256:<hex>', text: string, truncated: boolean }`
  - `{ state: 'absent' | 'unavailable', path: string | null, reason: string }`

## Read-only team and memory catalogs

Three read-only routes expose installed Specialists, Skills, and project Memory following `plan.md` Chosen Structure 3 and reusing the containment, `lstat`, UTF-8, and budget rules of `src/extensions/dude/lib/project-artifacts.mjs`.

### Shared catalog preconditions and safety bounds

- **Request rules:** `GET` only, exact `req.url === pathname` (`404` otherwise), zero request body (`400 {"error":"invalid_input"}`).
- **Instance checks:** Unbound or aborted instance returns `503 {"error":"catalog_unavailable"}`; workspace root identity change mid-read returns `409 {"error":"identity_mismatch"}`.
- **Safe-path containment:** Each collection root (`.github/agents`, `.github/skills`, `.dude/memory`) and each entry resolves through `resolveMutationPath`. Every descendant uses `lstat`; symlinks are never followed and are recorded in `notRead` (`reason: 'linked'`).
- **UTF-8 and size bounds:** Raw directory entry bytes pass `isUtf8` before decoding; invalid UTF-8 names withhold that list or entry instead of producing lossy paths. Limits match `project-artifacts.mjs`: at most 256 artifacts per collection, 8 KiB metadata prefix, 64 KiB full document read, 128 files per artifact, depth 12. Oversize documents return `{ tooLarge: true, byteLength }` without silent truncation.
- **Identities and purity:** Every response carries workspace `rootIdentity` (`sha256:<hex>`), collection `coverage: { state: 'current' | 'empty' | 'unavailable' | 'stale', reason: string | null, message: string | null }`, and per-document `contentIdentity` (`sha256:<hex>`). These endpoints never mutate disk, spawn processes, or access the network.

### Routes

| Route | Source directory | Item fields (`items[]`) |
| --- | --- | --- |
| `GET /api/catalog/specialists` | `.github/agents/*.agent.md` (with optional `.support/` file listing) | `key`, `path`, `name`, `declaredName`, `description`, `tier`, `namespace`, `scopeSummary`, `coordinationBoundaries`, `contentIdentity`, `files`, `notRead`. Installed role metadata only; never exposes live task assignment. |
| `GET /api/catalog/skills` | `.github/skills/*/SKILL.md` | `key`, `path`, `name`, `declaredName`, `description`, `tier`, `namespace`, `contentIdentity`, `files`, `documents`, `notRead`. |
| `GET /api/catalog/memory` | Direct regular `.md` files in `.dude/memory/` | `key`, `fileName`, `path`, `contentIdentity`, `entryCount`, `body` (`{ state: 'read', text }` \| `{ state: 'too_large', byteLength }` \| `{ state: 'unavailable', reason, message }`). |

## Direct lifecycle session actions

### `POST /api/actions/lifecycle`

Invokes one of eight closed routine lifecycle actions through the joined session provider (`src/extensions/dude/lib/needs-you.mjs`). This route is registered in `GATED_ROUTES` and guarded by `isTrustedRequest`, exact `Origin` (`403`), `application/json` (`415`), `requireOpenWriteGate` (`409`), `holdCommit()`, `NEEDS_YOU_LIMITS.bodyBytes` (`413`), and `instance.needsYou.matchesRoot(instance.readInput.root)` (`409 {"error":"identity_mismatch"}` or `503 {"error":"provider_unavailable"}`).

### Request schema

Strict closed JSON object. Any unknown field, raw command string, prompt override, or invalid target returns `400 {"error":"invalid_input"}`.

```json
{
  "action": "define | ship | work | flag | reopen | brainstorm | track | memory-update",
  "target": {
    "kind": "idea | feature | memory",
    "ideaPath": ".dude/ideas/089-dude-canvas-redesign.md",
    "specPath": ".dude/specs/089-dude-canvas-redesign/spec.md",
    "memoryPath": ".dude/memory/guardrails.md"
  },
  "confirmed": true,
  "note": "Optional bounded plain text for flag/brainstorm; required for memory-update."
}
```

Validation rules:

| Action | Allowed `target` | `confirmed: true` required | `note` (UTF-8 plain text, max 32 KiB) |
| --- | --- | --- | --- |
| `define` | `{ kind: 'idea', ideaPath }` or `{ kind: 'feature', ideaPath, specPath }` | No | Forbidden |
| `ship` | `{ kind: 'idea', ideaPath }` or `{ kind: 'feature', ideaPath, specPath }` | Yes | Forbidden |
| `work` | `{ kind: 'feature', ideaPath, specPath }` | No | Forbidden |
| `flag` | `{ kind: 'idea', ideaPath }` or `{ kind: 'feature', ideaPath, specPath }` | No | Optional |
| `reopen` | `{ kind: 'idea', ideaPath }` | Yes | Forbidden |
| `brainstorm` | `{ kind: 'idea', ideaPath }` or `{ kind: 'feature', ideaPath, specPath }` | No | Optional |
| `track` | `{ kind: 'feature', ideaPath, specPath }` | Yes | Forbidden |
| `memory-update` | `{ kind: 'memory', memoryPath }` | Yes | Required (non-empty) |

- **Target containment:** `ideaPath` and `specPath` must pass `parseIdeaIdentity` / `parseSpecIdentity`, `resolveMutationPath` (no symlinks), and match an exact current inventory entry. `memoryPath` must match one exact regular direct file: `.dude/memory/guardrails.md`, `.dude/memory/decisions.md`, `.dude/memory/lessons.md`, or `.dude/memory/context.md`.
- **Prompt injection boundary:** The server constructs the bounded session prompt from the closed `action` enum and validated canonical target. Any user-supplied `note` is serialized strictly inside a literal JSON payload labeled as user data, never concatenated as a raw command, shell fragment, or routing instruction.
- **Session preconditions:** Reuses `needs-you.mjs`'s `idleEventId`, `waiters()`, `sendExclusion()` (pending Inbox request, active import, or unconfirmed capture/action), `pendingInput()`, bounded 5,000 ms timeout (`NEEDS_YOU_LIMITS.operationMs`), and `reconcileSend()`.

### Response schema and status mapping

```json
{
  "status": "sent | blocked_by_pending | busy | unavailable | uncertain",
  "receiptId": "uuid-or-null",
  "action": "ship",
  "target": { "kind": "feature", "ideaPath": "...", "specPath": "..." },
  "promptSummary": "Ship feature .dude/specs/089-dude-canvas-redesign/spec.md",
  "applied": false,
  "reason": null
}
```

| HTTP status | `status` | Meaning |
| --- | --- | --- |
| `202` | `sent` | Bounded intent was handed to the joined session. `applied` is always `false`. |
| `409` | `blocked_by_pending` | An open Inbox request, unfinished import, or unconfirmed capture/action blocks dispatch. |
| `409` | `busy` | The joined session is not idle or another send holds the queue. |
| `503` | `unavailable` | No joined session is attached, or the provider/instance is disconnected or closed. |
| `502` | `uncertain` | `session.send` did not confirm delivery before timeout or disconnect. |

### Mandatory read-back and non-replay rules

- `POST /api/actions/lifecycle` never returns `applied: true`. Canvas reports an action as applied only after a subsequent canonical read-back (`GET /api/projection`, `POST /api/refresh`, `GET /api/work-index`, or `GET /api/catalog/memory`) confirms the recorded workspace change.
- On `uncertain`, neither Canvas nor the server automatically resends or replays the action, including across page reloads, reconnects, or SSE invalidation events. Canvas keeps user context intact and states that delivery could not be confirmed until reconciled.

## Preserved shipped routes (unchanged contracts)

Feature 089 preserves the request schemas, guards, status codes, and side-effect boundaries of all existing Canvas routes:

- **Needs You / Inbox handoff:** `GET /api/needs-you`, `POST /api/needs-you/respond`, `POST /api/needs-you/capture-receipt`, `POST /api/needs-you/capture` (all 6 request classes and 10 receipt outcomes unchanged; `Inbox` UI replaces `Needs you` copy without altering protocol contracts).
- **Review:** `GET /api/needs-you/review/history`, `POST /api/needs-you/review/open`, `POST /api/needs-you/review/save`, `POST /api/needs-you/review/seal`, `GET /review-source/<id>/<path>`, and the 9 fixed static assets under `GET /review/*`.
- **Packs and sources:** `GET /api/packs`, `GET /api/packs?discover=1`, `POST /api/packs/sources`, `POST /api/packs/action`.
- **Updates and GitHub sign-in:** `GET /api/updates`, `POST /api/updates/action`, `GET /api/github-session`, `POST /api/github-session`.
- **Artifact import and about:** `POST /api/imports/request`, `GET /api/about`.
- **Events, freshness, refresh, viewport, and static bundle:** `GET /events` (invalidation-only `workspace`, `needs-you`, `updates`, and `github-session` events with zero payload data), `GET /api/freshness`, `POST /api/refresh`, `POST /api/viewport`, `GET /assets/app.js`, and `GET /assets/app.js.LEGAL.txt`.
