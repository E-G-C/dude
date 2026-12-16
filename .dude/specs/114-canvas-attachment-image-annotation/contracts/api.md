# API contract: Attachment Image Annotation Editor

Spec: `.dude/specs/114-canvas-attachment-image-annotation/spec.md`
Plan: `.dude/specs/114-canvas-attachment-image-annotation/plan.md`

This contract defines the two session-staged image loopback routes added to `src/extensions/dude/lib/canvas-server.mjs` (backed by `createIntakeStagingStore` in `src/extensions/dude/lib/new-work-intake.mjs`) and the standalone dynamically imported `/review/image-editor.mjs` module boundary (`src/extensions/dude/ui/review/image-editor.mjs`).

## Shared loopback rules

Both `/api/new-work/attachments/content` and `/api/new-work/attachments/replace` run on the per-instance loopback server (`http://127.0.0.1:<port>/`) and inherit the transport guards in `.dude/specs/099-canvas-rich-new-work-intake/contracts/api.md`:

- **Host and cross-site guard:** `isTrustedRequest(req)` and exact `req.headers.host === new URL(instance.url).host`. Refusals return `403 {"error":"Cross-origin requests are not allowed."}`. Neither route falls under the opaque-origin (`Origin: null`) `sandboxRead` exception reserved for canonical Review static/source reads.
- **Workspace identity:** Both routes require a live bound workspace (`instance.readInput?.root` present and `!instance.signal.aborted`) and matching `instance.needsYou.matchesRoot(root)` when a joined provider is attached. Unbound or aborted instances return `503 {"error":"intake_unavailable"}`; workspace changes return `409 {"error":"identity_mismatch"}`.
- **Mutation and update write gate (`POST`):** `POST /api/new-work/attachments/replace` requires exact `req.url === pathname` (`404 {"error":"Not found."}`), exact `req.headers.origin === new URL(instance.url).origin` (`403 {"error":"Same-origin action required."}`), membership in `GATED_ROUTES`, `requireOpenWriteGate(instance)` checked before and after reading the request body (`409 {"error":"update_in_progress"}` or `409 {"error":"new_session_required"}`), and `holdCommit()` across streaming and commit.
- **Error envelope:** JSON error responses send `Cache-Control: no-store` and `Content-Type: application/json; charset=utf-8`. Codes in `NEW_WORK_MESSAGE_CODES` (`file_too_large`, `attachment_limit_exceeded`, `unsupported_type`, `signature_mismatch`, `attachment_invalid`) include a plain-language `message` field alongside `error`. Early `413` responses also send `Connection: close`.

## Loopback routes

### `GET /api/new-work/attachments/content`

Reads the raw bytes of one session-staged image upload (PNG, JPEG, or WebP) for `New work` inline thumbnails and the Attachment Image Annotation workspace. Refuses text uploads, unknown IDs, workspace repository paths, and tampered temp files; never discloses `tempPath`.

- **Method and URL:** `GET` with exact path part `/api/new-work/attachments/content` (`404 {"error":"Not found."}` on other methods or path suffixes). Rejects any request body (`content-length` nonzero or `transfer-encoding`), `#` fragment, or URL longer than `4,096` bytes (`MAX_BODY_BYTES`) with `400 {"error":"invalid_input"}`.
- **Query parameters:**
  - `attachmentId` (required): lowercase UUID v4 matching `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`.
  - `v` (optional): cache-buster revision integer `0..9999999999` (`^(?:0|[1-9][0-9]{0,9})$`).
  - Missing `attachmentId`, duplicate keys, unknown keys, or invalid values return `400 {"error":"invalid_input"}`.
- **Staging verification (`staging.readImageUpload(attachmentId)`):**
  - Looks up `entries.get(attachmentId)` (`404 {"error":"unknown_attachment"}`).
  - Requires `entry.kind === 'image'` (`415 {"error":"unsupported_type","message":"..."}` for staged text uploads).
  - Re-verifies the staged file on disk via `reverifyStagedUpload(tempDir, workspaceRoot, entry)`: regular, non-symlink, single-link (`nlink === 1`) inside `tempDir` and outside `.dude/`, opened with `O_NOFOLLOW`, `fstat` matching `dev`, `ino`, and `bytes` (`<= 4 MiB`), passing `validateAttachmentBytes()`, and matching `entry.sha256` (`422 {"error":"attachment_invalid","message":"..."}` on any mismatch).
- **Success response (`200`):**
  - Headers:
    - `Content-Type: image/png` | `image/jpeg` | `image/webp` (exact verified `entry.mime`)
    - `Cache-Control: no-store`
    - `X-Content-Type-Options: nosniff`
    - `Content-Disposition: inline`
  - Body: raw verified image bytes (`<= 4,194,304` bytes).
- **Client URL helper (`use-canvas-data.js`):** `attachmentContentUrl(attachmentId, rev = 0)` returns `` `/api/new-work/attachments/content?attachmentId=${encodeURIComponent(attachmentId)}&v=${rev}` ``.
- **Error HTTP statuses:**

| Status | `error` | Meaning |
| --- | --- | --- |
| `400` | `invalid_input` | Non-empty body, `#` fragment, oversized URL, missing/invalid `attachmentId`, invalid `v`, or duplicate/unknown query key. |
| `403` | `Cross-origin requests are not allowed.` | Host, `Origin`, or `Sec-Fetch-Site` guard failed (including opaque `Origin: null`). |
| `404` | `Not found.` \| `unknown_attachment` | Wrong method/path suffix, or `attachmentId` does not exist in session staging. |
| `409` | `identity_mismatch` | Workspace root changed (`!matchesRoot(root)`). |
| `415` | `unsupported_type` | Staged entry is a text attachment (`kind !== 'image'`). Includes `message`. |
| `422` | `attachment_invalid` | On-disk staged file failed `reverifyStagedUpload` (missing, symlink, hard-linked, outside `tempDir`, size/signature/digest mismatch). Includes `message`. |
| `503` | `intake_unavailable` | Instance unbound, aborted, or staging store disposed. |

### `POST /api/new-work/attachments/replace`

Atomically replaces one existing session-staged image upload in place with exported annotated and redacted image bytes under the same `attachmentId`. Never writes inside `.dude/` or the workspace repository, and never returns `tempPath`.

- **Method and URL:** `POST` with exact `req.url === '/api/new-work/attachments/replace'` (query strings, suffixes, or other methods return `404 {"error":"Not found."}`).
- **Headers:**
  - `Origin`: exact `new URL(instance.url).origin` (`403 {"error":"Same-origin action required."}`).
  - `X-Dude-Attachment-Id`: required UUID v4 identifying an existing staged image upload (`400 {"error":"invalid_input"}` if missing or malformed).
  - `Content-Type`: base MIME type (parameters ignored, no control characters) strictly matching `image/png`, `image/jpeg`, or `image/webp` (`415 {"error":"unsupported_type","message":"..."}` otherwise).
  - `Content-Length`: optional non-negative safe integer; malformed values return `400 {"error":"invalid_input"}`, and declared values `> 4,194,304` bytes fail before streaming with `413 {"error":"file_too_large","message":"..."}` and `Connection: close`.
- **Guards and streaming:**
  - Member of `GATED_ROUTES`; checks `requireOpenWriteGate(instance)` before and after reading the body (`409`).
  - Holds `holdCommit()` across `readBoundedBinaryBody(req, ATTACHMENT_LIMITS.maxImageBytes, 'image')` and `staging.replaceImageUpload(...)`.
  - `readBoundedBinaryBody` enforces the `4 MiB` (`4,194,304` bytes) cap chunk-by-chunk even when `Content-Length` is omitted or falsified.
  - Rechecks `!instance.signal.aborted` (`503`) and `instance.readInput?.root === root` / `matchesRoot(root)` (`409`) after streaming before committing the replacement.
- **Atomic in-place replacement (`staging.replaceImageUpload({ attachmentId, contentType, bytes })`):**
  - Looks up `existing = entries.get(attachmentId)` (`404 unknown_attachment`) and requires `existing.kind === 'image'` (`415 unsupported_type`).
  - Preserves the existing sanitized stem and updates the extension only when the exported MIME maps to a different canonical extension (`.png`, `.jpg`, `.webp`; for example, `photo.jpg` exported as `image/png` becomes `photo.png`). Runs `sanitizeAttachmentFilename` against all other staged entry names so collisions receive deterministic `-2`/`-3` suffixes (for example, `photo-2.png`).
  - Validates bytes through `validateAttachmentBytes({ filename: nextName, mime: normalizedMime, bytes })`: exact magic-byte match (`.png`: `89 50 4E 47 0D 0A 1A 0A`; `.jpg`/`.jpeg`: `FF D8 FF`; `.webp`: `RIFF` + `WEBP`) and `<= 4 MiB` (`422 signature_mismatch` / `413 file_too_large`).
  - Enforces the session staging byte limit using net delta: `stagedBytes - existing.bytes + validated.bytes <= maxStagedBytes` (`409 staging_limit_reached`, leaving the existing file unchanged). The `10 MiB` per-draft aggregate upload cap is also checked in the `New work` editor UI before saving and re-enforced on `POST /api/new-work/submit` (`413 attachment_limit_exceeded`).
  - Writes the new bytes to a unique temp file `<tempDir>/<attachmentId>-<randomUUID()><validated.ext>` (`flag: 'wx', mode: 0o600`), swaps `entries.set(attachmentId, ...)` and `stagedBytes`, and best-effort unlinks the superseded `existing.tempPath`. On any failure before commit, unlinks any newly written temp file and keeps `existing` intact.
- **Success response (`200`, closed `PublicStagedUpload` JSON object):**

```json
{
  "attachmentId": "550e8400-e29b-41d4-a716-446655440000",
  "name": "screenshot.png",
  "kind": "image",
  "mime": "image/png",
  "bytes": 184320,
  "sha256": "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
}
```

- **Client helper (`use-canvas-data.js`):** `replaceNewWorkAttachment(attachmentId, blob, mime, signal = null)` posts `await blob.arrayBuffer()` with `Content-Type: mime` and `X-Dude-Attachment-Id: attachmentId` through `nwFetch` (preserving `404 -> restart_required` handling for older servers lacking the route).
- **Error HTTP statuses:**

| Status | `error` | Meaning |
| --- | --- | --- |
| `400` | `invalid_input` | Missing/malformed `X-Dude-Attachment-Id`, invalid `Content-Length`, or unreadable upload stream. |
| `403` | `Same-origin action required.` \| `Cross-origin requests are not allowed.` | Missing/mismatched `Origin` or host/site guard failed. |
| `404` | `Not found.` \| `unknown_attachment` | Wrong method, query string/suffix, or `attachmentId` not found in session staging. |
| `409` | `update_in_progress` \| `new_session_required` \| `identity_mismatch` \| `staging_limit_reached` | Write gate closed, workspace changed, or session temp byte cap exceeded. |
| `413` | `file_too_large` | Exported image exceeds `4 MiB` (`4,194,304` bytes). Includes `message` and `Connection: close`. |
| `415` | `unsupported_type` | `Content-Type` is not `image/png`, `image/jpeg`, or `image/webp`, or `attachmentId` refers to a text upload. Includes `message`. |
| `422` | `signature_mismatch` | Binary payload magic bytes do not match `Content-Type` and extension. Includes `message`. |
| `503` | `intake_unavailable` | Instance unbound, aborted, staging store disposed, or temp file write failed. |

## Dynamic `/review/image-editor.mjs` mount and export boundary

The raster annotation engine ships as a standalone static ES module outside the esbuild `app.js` bundle so zero engine bytes enter `app.js` and all nine existing canonical Review files under `src/extensions/dude/ui/review/` remain byte-identical.

### Static serving contract

- Registered in `REVIEW_ASSET_ROUTES` (`'/review/image-editor.mjs': 'review/image-editor.mjs'`) with `ASSET_MIME_TYPES` `'text/javascript; charset=utf-8'`, and added to `DUDE_REVIEW_RUNTIME_FILES` in `scripts/build-release.mjs`.
- Served on exact `GET /review/image-editor.mjs` (`req.url === pathname`) only when `instance.needsYou` is attached (plain instances without a joined provider return `404`). Returns `404` once the update write gate closes.
- Sends `Cache-Control: no-store`, `Content-Type: text/javascript; charset=utf-8`, `Content-Security-Policy: frame-src <origin>/review-source/`, `Access-Control-Allow-Origin: *`, and `X-Content-Type-Options: nosniff`.
- Loaded dynamically at runtime by `src/extensions/dude/frontend/attachment-editor.jsx`:

```js
const entry = '/review/image-editor.mjs';
const mod = await import(entry);
```

- Imports only untouched sibling modules `./geometry.mjs`, `./shapes.mjs`, and `./panel.mjs`, and links `/review/styles.css` inside its `.dude-review-engine` root. Never imports `./engine.mjs`, `./bridge.mjs`, `./inspector.mjs`, or `./capture.mjs`, never renders an `<iframe>`, and never calls `/api/needs-you/review/*` or `/review-source/*`.

### Module exports

- `IMAGE_TOOLS`: `Object.freeze(['select', 'redact', 'comment', 'box', 'circle', 'arrow', 'line', 'highlight'])`
- `rememberCaret`, `restoreCaret`: re-exported verbatim from `./panel.mjs`.
- `mountImageEditor(container, options)`: mounts the editor inside `container` (`HTMLElement`).

### `mountImageEditor(container, options)` input

| Option | Type | Description |
| --- | --- | --- |
| `imageUrl` | `string` | Same-origin `/api/new-work/attachments/content?attachmentId=<uuid>&v=<rev>` URL loaded into a direct `<img>`. |
| `imageName` | `string` | Sanitized attachment filename used for accessible labeling. |
| `theme` | `'light' \| 'dark'` | Active Canvas color-scheme polarity for palette token resolution. |
| `onChange` | `(state) => void` | Optional state callback invoked whenever editor state changes. |
| `onMessage` | `({ message, error, code }) => void` | Optional notification callback for status and error announcements. |

### Emitted state snapshot

`getState()` and `onChange(state)` return:

```js
{
  ready: boolean,          // true once <img> loads naturalWidth/naturalHeight
  error: { code: string | null, message: string } | null,
  tool: 'select' | 'redact' | 'comment' | 'box' | 'circle' | 'arrow' | 'line' | 'highlight',
  annotations: Array<{
    id: string,
    tool: 'redact' | 'comment' | 'box' | 'circle' | 'arrow' | 'line' | 'highlight',
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    comment: string,
  }>,
  selectedId: string | null,
  caret: { id: string, field: string, start: number, end: number, direction: string } | null,
  dirty: boolean,          // true when working annotations differ from initial empty state
  canUndo: boolean,
  canRedo: boolean,
  naturalWidth: number,
  naturalHeight: number,
}
```

All coordinates (`x1`, `y1`, `x2`, `y2`) are stored and edited strictly in natural image pixels (`0..naturalWidth`, `0..naturalHeight`) mapped 1:1 through the SVG `viewBox="0 0 <naturalWidth> <naturalHeight>"`.

### Returned controller handle

| Method | Signature | Behavior |
| --- | --- | --- |
| `getState` | `() => ImageEditorState` | Returns a cloned snapshot of current editor state. |
| `command` | `(action) => ImageEditorState` | Closed command dispatcher: `{ type: 'tool', tool }`, `{ type: 'select', id }`, `{ type: 'addAtCenter' }`, `{ type: 'edit', id, changes }`, `{ type: 'delete', id }`, `{ type: 'undo' }`, `{ type: 'redo' }`, `{ type: 'caret', caret }`. Maintains 60-step `past`/`future` undo/redo stacks. |
| `handleKeyDown` | `(event) => void` | Handles tool shortcuts (`V` select, `R` redact, `C` comment, `B` box, `O` circle, `A` arrow, `L` line, `H` highlight), `Ctrl/Cmd+Z` (undo), `Ctrl/Cmd+Shift+Z` / `Ctrl+Y` (redo), `Delete`/`Backspace` (delete selected), `Enter` (open comment on overlay), and `Escape` (cancel drag / switch to select). Ignores text inputs, textareas, and selects. |
| `exportImage` | `({ maxBytes }?: { maxBytes?: number }) => Promise<{ blob: Blob, mime: 'image/png' \| 'image/webp' \| 'image/jpeg' }>` | Composites full-resolution raster output on an offscreen HTML `<canvas>` (see export rules below). Default `maxBytes` is `4,194,304` (`4 MiB`). |
| `dispose` | `() => void` | Cancels active drags, aborts event listeners, and removes the `.dude-review-engine` DOM subtree. |

### Raster export rules (`exportImage`)

1. Allocates an offscreen `<canvas>` sized `naturalWidth` by `naturalHeight + legendHeight`. When zero annotations have `comment.trim().length > 0`, `legendHeight` is `0` so output pixel dimensions match the source image exactly.
2. Draws the loaded `<img>` at `(0, 0, naturalWidth, naturalHeight)`.
3. Composites the SVG annotation layer (`redact` solid rects plus `renderAnnotation` from `./shapes.mjs` for the seven Review tools) onto `(0, 0, naturalWidth, naturalHeight)`, then directly paints every `redact` rectangle with `ctx.fillStyle = '#14161a'` using integer-aligned `Math.floor`/`Math.ceil` bounds so anti-aliasing cannot expose edge pixels of redacted content. `redact` draws with `fill-opacity="1"`, sharp corners, and no numbered badge.
4. When at least one annotation has non-empty trimmed comment text, paints a high-contrast numbered footer legend (`#ffffff` background, `1px` `#d1d1d1` top hairline, `#14161a` wrapped text `1. <comment>`, `2. <comment>`, ...) below the image matching each annotation's number.
5. Encodes via `canvas.toBlob(cb, 'image/png')`. If `blob.size <= maxBytes`, returns `{ blob, mime: 'image/png' }`. If PNG exceeds `maxBytes`, retries `image/webp` (quality `0.92`) then `image/jpeg` (quality `0.92`) and returns the first blob `<= maxBytes`. If all encodings exceed `maxBytes`, rejects with an `Error` carrying `code: 'file_too_large'`.
