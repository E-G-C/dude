# Implementation Plan: Attachment Image Annotation Editor

**Spec:** `.dude/specs/114-canvas-attachment-image-annotation/spec.md`
**Owner:** `.dude/ideas/114-canvas-attachment-image-annotation.md`

Add an in-place screenshot annotation and redaction editor to Canvas `New work` by extending session-scoped attachment staging with bounded loopback read and replace routes, shipping a standalone dynamically imported raster annotation module (`/review/image-editor.mjs`) outside the `app.js` esbuild bundle that reuses the nine untouched canonical Review modules (`geometry.mjs`, `shapes.mjs`, `panel.mjs`, `styles.css`), and wiring inline image thumbnails, double-click triggers, keyboard-accessible `Annotate` buttons, and a focused `AttachmentEditor` workspace inside Canvas's Base UI / shadcn frontend.

The specification passed the definition gate before planning began: requirements are technology-agnostic and testable, success criteria are measurable, and zero unresolved clarification markers remain. The mandatory pre-Work UI mockup approval gate for `.dude/specs/114-canvas-attachment-image-annotation/design/attachment-image-annotation.html` (`design_status: exploring` -> `proposed` -> `approved`) must complete before claiming `T001` or editing any Canvas UI source. This plan contains zero active `ObjectiveRegistry` regions.

## Technical Context

**Language/Version**: JavaScript (ES Modules, `@ts-check` JSDoc) and React `19.2.8` JSX on Node.js `>=24`
**Primary Dependencies**: Existing scoped build/runtime packages under `scripts/dude-canvas-ui/package.json` (`react` `19.2.8`, `react-dom` `19.2.8`, `@base-ui/react` `1.9.0`, `lucide-react` `1.91.0`, `clsx` `2.1.1`, `tailwind-merge` `3.7.3`, `marked` `18.1.0`, `tailwindcss` `4.3.5`, `esbuild` `0.28.2`, all MIT/ISC). **Zero new npm runtime dependencies.** Zero runtime dependency on optional installed packs.
**Storage**: Reuses Feature `099`'s session-scoped OS temporary directory (`dude-intake-*`, outside `.dude/`) via `createIntakeStagingStore` in `src/extensions/dude/lib/new-work-intake.mjs`; atomic temp-file write + unlink of superseded temp file on in-place replacement; automatic full cleanup on `session.shutdown` or provider disposal. Zero writes to `.dude/specs/*/reviews/`, `.dude/ideas/`, or workspace repository files during editing; committed submissions continue through `099`'s `--attachments` manifest into `.dude/attachments/<NNN>-<slug>/`.
**Testing**: `node --test` (`src/extensions/dude/{new-work-intake,canvas-server,image-editor,review}.test.mjs`, `scripts/dude-canvas-ui/build.test.mjs`, `scripts/{build-dev,build-release,current-format-contract}.test.mjs`), headless Chromium CDP (`DUDE_CANVAS_BROWSER_REQUIRED=1` on `scripts/dude-canvas-ui/browser.test.mjs` and `scripts/dude-canvas-ui/t011-browser.test.mjs`), and `node .github/skills/dude-lint/lint.mjs .`.
**Target Platform**: GitHub Copilot desktop app embedded iframe Canvas (macOS and Windows) served over local loopback HTTP (`127.0.0.1`).
**Project Type**: Embedded loopback web extension (Node.js server + dynamically loaded browser ESM review/editor modules + esbuild browser ESM bundle + static Tailwind CSS v4 stylesheet).
**Performance Goals**: Keep combined deterministic `gzip -9 -n` of `app.js + app.css` strictly within `APP_GZIP_BUDGET_BYTES = 368_640` B (current combined `~359,600` B -> `~9,040` B headroom; keep multi-hundred-byte safety margin across macOS BSD `gzip` and Linux CI GNU `gzip` by placing the raster annotation engine outside `app.js` in `/review/image-editor.mjs` and keeping the React shell lean); bounded `<= 4 MiB` binary read/replace streaming cap; full-resolution client `<canvas>` export with zero headless-browser spawn latency; deterministic bit-identical dual-build asset output.
**Constraints**: Mandatory pre-Work UI mockup approval gate (`design_status: approved` on `.dude/specs/114-canvas-attachment-image-annotation/design/attachment-image-annotation.html`) before claiming `T001` or writing UI source; route component work under `src/extensions/dude/frontend` through `dude-pack-shadcn-specialist` (`.dude/memory/decisions.md`); keep all nine existing `src/extensions/dude/ui/review/*` canonical Review files byte-identical (preserving `SOURCE_REVIEW_MODULES` SHA-256 hashes in `t012-installed-host.mjs` and `lib/review/data.mjs` closed `TOOLS`); keep all new filenames free of `github`/`gh`/`issue` tokens (`scripts/current-format-contract.test.mjs`); keep `review.jsx`'s canonical `<Drawer>` markup untouched (`build.test.mjs` `T012 comment drawer` regex check) and preserve `app.jsx`'s `assertT011WorkspaceContract` patterns.

## Prerequisite & Contract Context

Read-only upstream context relied upon by this plan (upstream approvals and historical passing tests never substitute for fresh verification or Phase 1 mockup approval of `114`):

- `.dude/specs/099-canvas-rich-new-work-intake/spec.md` (`US1`, `US3`, `FR-003`–`FR-005`, `FR-015`) and `.dude/specs/099-canvas-rich-new-work-intake/contracts/api.md`: `createIntakeStagingStore`, five existing `/api/new-work/*` routes, `4 MiB` image / `10 MiB` total / `5` attachment caps, `validateAttachmentBytes` magic-byte checks (`src/skills/dude-feature-definition/attachments.mjs`), `New work` `Attachments` component (`src/extensions/dude/frontend/new-work.jsx`), and atomic `.dude/attachments/<NNN>-<slug>/` publishing (`publish-first-capture.mjs --attachments`, `commit-attachments.mjs`).
- `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html` and `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html`: Canvas desktop workspace baseline, theme tokens, flat `1px` hairlines, and accessibility rules.
- `src/extensions/dude/frontend/review.jsx` and `src/extensions/dude/ui/review/{engine,geometry,shapes,panel,capture}.mjs`, `styles.css`, `NOTICE.txt`: Review floating draggable palette (`Move tools`, corner parking, vertical/horizontal switch), `Comments and geometry` drawer, Sharpie-adapted geometry/shape/caret helpers, and HTML `<canvas>` SVG compositing.
- `.dude/ideas/059-annotation-direct-manipulation.md` (related context): Snagit-style direct manipulation of the selected shape's handles and border while a drawing tool stays armed, plus existing `Comment` pin select/drag/double-press semantics.
- `src/extensions/dude/lib/review.mjs` and `src/extensions/dude/lib/review/data.mjs`: canonical mockup-approval Review boundary (`createReview`, `/api/needs-you/review/*`, `/review-source/*`, sealed `.dude/specs/<NNN>-<slug>/reviews/`), kept 100% isolated from attachment image editing.

## Chosen Structure

### 1. Pre-Work Design Proposal Loop & Mandatory Approval Gate

- **Canonical preview artifact:** `.dude/specs/114-canvas-attachment-image-annotation/design/attachment-image-annotation.html` (standalone, offline, zero-network HTML mockup with zero dead affordances).
- **Coverage:** Demonstrates `New work` (`Describe work` and `Report a problem`) attachment rows with bordered inline thumbnails, `Annotate` + `Remove` controls on uploaded/pasted image rows beside unchanged text-upload and `Repo path · not copied` rows; the focused Attachment Image Annotation workspace reusing Review's floating palette (`Select`, `Redact`, `Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`, `Undo`, `Redo`, drag/corner menu, vertical/horizontal toggle), `Comments and geometry` drawer, unsaved-changes discard confirmation modal, inline save/limit error states, and post-save refreshed thumbnail state; zero canonical Review approval, `Send annotations`, or sealed-history controls.
- **Verification & approval gate:** Verify in headless Chromium across Clearline, Dude, and Strata (light and dark), `Follow GitHub app theme` (light, dark, and contrast-deficient fallback), `1440x900`, `768x900`, `360x900`, `180x450`, `200%` zoom, and `forced-colors: active`; pass independent Reviewer acceptance; and record explicit user approval (`design_status: approved` in `spec.md` and `.dude/ideas/114-canvas-attachment-image-annotation.md` Coordinator Log) **before claiming `T001` or editing any UI source file**.

### 2. Server-Side Staged Image Read & Atomic In-Place Replacement (`src/extensions/dude/lib/new-work-intake.mjs`, `canvas-server.mjs`)

Extend Feature `099`'s session-scoped staging store without exposing `tempPath` or touching `.dude/` or repository files:

- **`src/extensions/dude/lib/new-work-intake.mjs` (`createIntakeStagingStore`):**
  - **`readImageUpload(attachmentId)`:**
    - Validates `attachmentId` against `UUID_V4_RE` (`400 invalid_input`), looks up `entries.get(attachmentId)` (`404 unknown_attachment`), and requires `entry.kind === 'image'` (`415 unsupported_type` for text uploads).
    - Re-verifies the staged file on disk using `reverifyStagedUpload(tempDir, workspaceRoot, entry)` (regular, non-symlink, single-link inside `tempDir` and outside `.dude/`, exact size, magic-byte validation, matching `sha256`), returning `{ attachmentId, name, mime, bytes, sha256, buffer }`.
  - **`replaceImageUpload({ attachmentId, contentType, bytes })`:**
    - Validates `attachmentId` (`400`), looks up existing entry (`404 unknown_attachment`), requires `existing.kind === 'image'` (`415 unsupported_type`), and checks `contentType` against allowed image MIME types (`image/png`, `image/jpeg`, `image/webp` -> `415 unsupported_type` otherwise).
    - Computes target filename keeping the existing stem and updating extension only if the exported MIME uses a different canonical extension (for example, `photo.jpg` exported as `image/png` -> `photo.png`, sanitized via `sanitizeAttachmentFilename` against all *other* staged entry names so collisions receive deterministic `-2`/`-3` suffixes).
    - Validates `bytes` through `validateAttachmentBytes({ filename: nextName, mime: normalizedMime, bytes })` (exact magic-byte signature match, `<= 4 MiB` cap -> `413 file_too_large` / `422 signature_mismatch`).
    - Checks session staging cap accounting for the net delta: `stagedBytes - existing.bytes + validated.bytes <= maxStagedBytes` (`409 staging_limit_reached` if exceeded, leaving existing file untouched).
    - Writes the new bytes atomically to a fresh unique file `<dir>/<attachmentId>-<randomUUID()><validated.ext>` (`flag: 'wx'`, `mode: 0o600`), updates `entries.set(attachmentId, ...)` and `stagedBytes`, best-effort unlinks the superseded `existing.tempPath`, and returns the closed `PublicStagedUpload` shape `{ attachmentId, name: nextName, kind: 'image', mime: validated.mime, bytes: validated.bytes, sha256: validated.sha256 }` (never `tempPath`). On any error before commit, unlinks any new temp file and leaves `existing` unchanged.
- **`src/extensions/dude/lib/canvas-server.mjs`:**
  - Add two closed loopback routes under `handleNewWork`:
    - **`GET /api/new-work/attachments/content`:** Requires exact path, zero body, valid query strictly containing `attachmentId=<uuid-v4>` and optional `v=<0..9999999999>` cache-buster (`400 invalid_input` on unknown/duplicate/missing keys or fragment), bound live workspace (`503 intake_unavailable`), and `matchesRoot` (`409 identity_mismatch`). Calls `staging.readImageUpload(attachmentId)` and sends `200` with `Content-Type: <mime>`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`, and raw image bytes.
    - **`POST /api/new-work/attachments/replace`:** Added to `GATED_ROUTES`. Requires exact `req.url === pathname` (`404`), exact `req.headers.origin === new URL(instance.url).origin` (`403`), `requireOpenWriteGate(instance)` before and after body read (`409`), `holdCommit()`, `X-Dude-Attachment-Id` header matching UUID v4 (`400`), `Content-Type` matching `image/png`, `image/jpeg`, or `image/webp` (`415`), `Content-Length` precheck + `readBoundedBinaryBody(req, ATTACHMENT_LIMITS.maxImageBytes, 'image')` (`413 file_too_large`), and bound workspace + `matchesRoot` (`503`/`409`). Calls `staging.replaceImageUpload(...)` and returns `200` JSON `PublicStagedUpload`.

### 3. Standalone Raster Annotation Engine Outside `app.js` (`src/extensions/dude/ui/review/image-editor.mjs`)

Ship the raster annotation engine as one small static ES module served at `/review/image-editor.mjs` so it stays completely outside the `app.js` bundle (zero engine bytes added to `app.js`) while leaving all nine existing canonical Review files (`engine.mjs`, `geometry.mjs`, `shapes.mjs`, `inspector.mjs`, `panel.mjs`, `capture.mjs`, `bridge.mjs`, `styles.css`, `NOTICE.txt`) **100% byte-identical**:

- **Reused imports from sibling static modules:**
  - `./geometry.mjs`: `BOX_TOOLS`, `SEGMENT_TOOLS`, `bounds`, `handlesFor`, `hitTest`, `hitBoundary`, `cursorForHandle`, `withinClip`, `moveBy`, `resizeBy`, `constrainBox`, `constrainSegment`, `paintClip`, `insideClip`, `contains`.
  - `./shapes.mjs`: `SVG_NS`, `el`, `renderAnnotation`, `renderSelection`.
  - `./panel.mjs`: re-export `rememberCaret`, `restoreCaret`.
  - `/review/styles.css`: linked inside the mounted `.dude-review-engine` root, reusing the exact stage, overlay, focus-ring, and transient action cursor rules (`data-tool`, `data-action`).
- **Engine API (`mountImageEditor(container, { imageUrl, imageName, theme, onChange, onMessage })`):**
  - Renders `<div class="dude-review-engine">` -> `<div class="dude-review-frame dude-review-frame-pinned">` containing a direct `<img alt="...">` (zero `<iframe>`, zero `/review-source/`, zero `bridge.mjs`, zero `inspector.mjs`) overlaid with `<svg class="dude-review-overlay">`.
  - Reads natural image dimensions (`naturalWidth`, `naturalHeight`) on `img.onload`, sizes the stage cleanly (displaying scaled down to fit the viewport width when wider than the stage while mapping all pointer events and SVG `viewBox="0 0 <naturalWidth> <naturalHeight>"` strictly in natural pixel coordinates so coordinates and exported pixels stay 1:1 exact!).
  - Supports all 8 tools: `IMAGE_TOOLS = ['select', 'redact', 'comment', 'box', 'circle', 'arrow', 'line', 'highlight']` with shortcuts `V`, `R`, `C`, `B`, `O`, `A`, `L`, `H`, plus `Ctrl/Cmd+Z` (undo), `Ctrl/Cmd+Shift+Z` / `Ctrl+Y` (redo), `Delete`/`Backspace` (delete selected), `Enter` (open comment or geometry drawer for selected annotation), and stepped `Escape` (`cancel drag -> Select -> Back/Discard`).
  - **`redact` handling without mutating `geometry.mjs` or `shapes.mjs`:**
    - Treated as a box-drawing tool (`tool === 'redact' || BOX_TOOLS.has(tool)`), using `bounds`, `handlesFor`, `hitBoundary`, `cursorForHandle`, `moveBy`, `resizeBy`, `constrainBox`, `insideClip`, `withinClip`, and `renderSelection` verbatim.
    - Unnumbered and comment-free: sequential numbering counts only non-redact marks so visible badge numbers stay contiguous and always match the comment legend, and `redact` entries accept no comment text and emit no legend row so hidden secrets are never described in exported legends.
    - For `hitTest`, tests `contains(bounds(a), p, tolerance)` when `a.tool === 'redact'` (no badge hit area), and delegates all 7 Review tools to `hitTest` from `./geometry.mjs`.
    - Top-layer rendering: draws non-redact annotations first via `renderAnnotation` from `./shapes.mjs`, then paints every `redact` box above all other marks as `<g data-annotation="<id>"><rect x y width height fill="#14161a" fill-opacity="1" stroke="none" shape-rendering="crispEdges" /></g>` (solid opaque mask, sharp corners, zero badge) so live overlay order matches exported pixels.
  - **Direct manipulation (`059` compatibility):** Uses the exact `targetAt(p)` classification from `engine.mjs` (visible selection handles resize, border/stroke moves while a drawing tool stays armed; `Comment` pins select/move/double-press to open comment; `Select` uses topmost whole-face/badge hit testing) and updates `overlay.dataset.action` on hover and every render.
  - **History & state:** 60-step `past` / `future` undo/redo stacks; closed `command` dispatcher (`tool`, `select`, `addAtCenter`, `edit`, `delete`, `undo`, `redo`, `caret`); emits `{ ready, error, tool, annotations, selectedId, caret, dirty, canUndo, canRedo, naturalWidth, naturalHeight }`.
  - **Client-side HTML `<canvas>` export (`exportImage({ maxBytes })`):**
    1. Builds the full-resolution offscreen `<canvas>` (`naturalWidth` x `(naturalHeight + legendHeight)`).
    2. Draws the loaded `<img>` at `(0, 0, naturalWidth, naturalHeight)`.
    3. Composites non-redact `renderAnnotation` SVG markers first via an `image/svg+xml` Blob URL drawn onto the `<canvas>` at `(0, 0, naturalWidth, naturalHeight)`, then paints every `redact` rect above all other marks with `ctx.fillStyle = '#14161a'; ctx.fillRect(...)` at integer pixel-aligned `Math.floor`/`Math.ceil` bounds so redactions stay on the top layer and anti-aliasing cannot leak edge pixels of redacted content.
    4. When at least one non-redact annotation has `comment.trim().length > 0`, measures wrapped lines and paints a clean high-contrast numbered footer legend (`#ffffff` background, `1px` top hairline `#d1d1d1`, `#14161a` text, `1. <comment>`, `2. <comment>`, ...) matching the contiguous badge numbers below the screenshot; when zero comments exist, `legendHeight === 0` so output dimensions match `naturalWidth x naturalHeight` exactly.
    5. Calls `canvas.toBlob(cb, 'image/png')`; if `blob.size <= maxBytes` (`4 MiB`), returns `{ blob, mime: 'image/png' }`. If PNG exceeds `4 MiB`, tries `image/webp` (`0.92`) then `image/jpeg` (`0.92`) and returns the first encoded blob `<= maxBytes`; if none fits within `4 MiB`, rejects with coded `file_too_large`.
- **Static allowlist & parity registrations (single place per file, keeping existing 9 files untouched):**
  - `src/extensions/dude/lib/canvas-server.mjs`: add `'/review/image-editor.mjs': 'review/image-editor.mjs'` to `REVIEW_ASSET_ROUTES` and `'text/javascript; charset=utf-8'` to `ASSET_MIME_TYPES`.
  - `scripts/build-release.mjs`: add `'image-editor.mjs'` to `DUDE_REVIEW_RUNTIME_FILES`.
  - Parity test allowlists: `src/extensions/dude/canvas-server.test.mjs`, `scripts/dude-canvas-ui/build.test.mjs` (`EXPECTED_REVIEW_STATIC`), `scripts/build-dev.test.mjs` (`REVIEW_UI_FILES`), `scripts/build-release.test.mjs` (`REVIEW_UI_FILES`), and `scripts/dude-canvas-ui/t012-installed-host.mjs` (file list only; `SOURCE_REVIEW_MODULES` hashes for `engine.mjs`, `geometry.mjs`, `styles.css` stay untouched!).

### 4. Canvas Frontend Integration & Gzip Budget Protection (`src/extensions/dude/frontend/`)

Route all frontend component work under `src/extensions/dude/frontend` through `dude-pack-shadcn-specialist` (`.dude/memory/decisions.md`), with zero new npm dependencies and strict adherence to `APP_GZIP_BUDGET_BYTES = 368_640` B:

- **`src/extensions/dude/frontend/use-canvas-data.js`:**
  - Add `attachmentContentUrl(attachmentId, rev = 0)` returning `` `/api/new-work/attachments/content?attachmentId=${encodeURIComponent(attachmentId)}&v=${rev}` ``.
  - Add `replaceNewWorkAttachment(attachmentId, blob, mime, signal = null)` sending `POST /api/new-work/attachments/replace` with `Content-Type: mime`, `X-Dude-Attachment-Id: attachmentId`, and `body: await blob.arrayBuffer()` through `nwFetch` (preserving `404 -> restart_required` handling).
  - Update `scripts/dude-canvas-ui/build.test.mjs` `assertT011WorkspaceContract` to assert both new `/api/new-work/attachments/{content,replace}` URL patterns alongside the existing five `/api/new-work/*` routes.
- **`src/extensions/dude/frontend/attachment-editor.jsx` (new focused component, zero impact on `review.jsx`'s `<Drawer>` regex checks in `build.test.mjs`):**
  - Dynamically loads `/review/image-editor.mjs` at runtime (`const entry = '/review/image-editor.mjs'; return import(entry);`) — zero engine bytes in `app.js`.
  - Renders the focused full-stage workspace matching `ReviewWorkspace`'s visual chrome:
    - Top header: `Back to New work` / `Cancel`, filename + natural pixel dimensions badge, `Undo` / `Redo` icon buttons (mirroring the floating palette controls), `Comments (N)` toggle button, and primary `Save annotated image` button (with inline spinner while saving and inline error `Notice` if save fails, keeping all annotations intact).
    - Stage (`dude-canvas-band`) hosting `mountImageEditor` + draggable/keyboard-parkable floating palette (`Move tools` grip + corner menu, `Select (V)`, `Redact (R)`, `Comment (C)`, `Box (B)`, `Circle (O)`, `Arrow (A)`, `Line (L)`, `Highlight (H)`, `Undo`, `Redo`, vertical/horizontal toggle). Reuse palette helper constants/math exported cleanly from `review.jsx` (without touching `ReviewWorkspace`'s `<Drawer>` block!) so zero palette logic is duplicated in `app.js`.
    - `Comments and geometry` Base UI `Drawer` for keyboard selection, optional comment text on non-redact annotations (omitted for comment-free `redact` marks, which show `"Opaque mask · no number"` in the list and focus `X1` directly), `X1`/`Y1`/`X2`/`Y2` numeric inputs, `Delete annotation`, and `Done` (honest local-only copy: `"Comments are saved into the image legend when you click Save annotated image."`).
    - Native `<dialog className="dude-confirm">` discard prompt when closing with unsaved annotations (`Keep editing` / `Discard changes`), also reachable through stepped `Escape` (`cancel drag -> Select -> Back/Discard`).
    - Zero `Approve`, zero `Send annotations`, zero sealed-history UI, zero `/api/needs-you/review/*` calls.
- **`src/extensions/dude/frontend/new-work.jsx`:**
  - Extend uploaded attachment state items with `rev: 0` (incremented on each successful in-place replace).
  - In `Attachments`:
    - For rows with `item.kind === 'upload' && item.fk === 'image'`:
      - Render a crisp `44x32` bordered `object-fit: contain` `<img className="dude-nw-att-thumb" src={data.attachmentContentUrl(item.id, item.rev || 0)} alt="" />` in the leading thumbnail column (replacing the generic `FileText` icon only for staged image rows) for legible `16:9` screenshot recognition.
      - When `(item.rev || 0) > 0`, display a client-derived `Annotated` badge on the row (computed purely from `item.rev > 0` in the current tab with zero server-stored flag).
      - Attach `onDoubleClick` on the row (guarding against `!locked` and clicks inside the `Remove` button) to call `onAnnotate(scope, item, triggerEl)`.
      - When `!locked`, render an explicit keyboard-accessible `Annotate` button (`size="xs"`, `aria-label={`Annotate ${item.name}`}`, `data-nw-annotate={item.id}`) beside `Remove`.
    - Keep text uploads and `repo_path` rows 100% unchanged.
    - Show a polite status announcement (`role="status"`) when an edited image finishes saving back into the row.
- **`src/extensions/dude/frontend/app.jsx`:**
  - Track `const [editingAttachment, setEditingAttachment] = useState(null);` (`{ scope, item, otherBytes, returnId }`), cleared on `rootChanged` and on navigation away from `new`.
  - When `editingAttachment` is active, hide the normal topbar/rail/panels (just like `reviewActive`, preserving exact `build.test.mjs` regex patterns on `<footer className={cn('dude-statusbar', reviewActive && 'dude-focused-footer', ...)}>` and `<ReviewWorkspace ... active={reviewActive && !history} />`), mount `<AttachmentEditor>`, update the matching attachment entry in `newWork[scope].att` on save (preserving slot order, updating `name`, `bytes`, `rev: (a.rev || 0) + 1`), and restore keyboard focus to `[data-nw-annotate="<id>"]` when returning to `New work`.
- **`src/extensions/dude/frontend/styles.css`:**
  - Add minimal semantic-token styles for `.dude-nw-att-thumb` (`44x32` bordered `object-fit: contain`), `.dude-nw-att-actions`, `.dude-nw-att-image`, and `.dude-review-frame img` (natural-ratio display without distortion), including `@container` compact-width wrapping and `@media (forced-colors: active)` rules, with zero raw hex values, gradients, or backdrop blur.
- **Asset rebuild & pin synchronization:**
  - Run `node scripts/dude-canvas-ui/build.mjs` twice to verify deterministic bit-identical `app.js`, `app.css`, and `app.js.LEGAL.txt`, verify combined `gzip -9 -n <= 368_640` B with healthy headroom margin (no `a2ui.mjs` or dependency changes needed because the annotation engine stays outside `app.js`), project via `node scripts/build-dev.mjs`, and update all 5 asset SHA-256 pins (`scripts/dude-canvas-ui/build.test.mjs` [plus raw byte sizes], `scripts/build-dev.test.mjs`, `scripts/dude-canvas-ui/browser.test.mjs`, `scripts/dude-canvas-ui/t011-browser.test.mjs`, `scripts/dude-canvas-ui/t012-installed-host.mjs`).

### 5. Documentation & Comprehensive Verification (`docs/commands.md`, `browser.test.mjs`)

- Update `docs/commands.md` under the Canvas `New work` section to document screenshot annotation and opaque redaction (double-click or `Annotate` button, 8 tools, in-place replacement, and separation from canonical `Review`), keeping all `034` GitHub-issue documentation untouched.
- Add end-to-end headless Chromium tests in `scripts/dude-canvas-ui/browser.test.mjs` covering US1–US4, the combined `099` + `114` upload -> redact/annotate -> save -> submit -> `.dude/attachments/<NNN>-<slug>/` pixel/digest check, multi-theme parity, `Follow GitHub app theme`, `forced-colors: active`, responsive breakpoints (`1440x900`, `768x900`, `360x900`, `180x450`, `200%` zoom), contrast, target sizes, and focus restoration.

## Guardrail Checks & Complexity Justification

- **YAGNI / Simplicity:** Zero new npm dependencies, zero vector sidecar format, zero crop/freehand/text over-engineering, zero new repo-file content endpoint, zero canonical `Review` engine duplication.
- **Mandatory UI mockup approval:** Enforced as an explicit pre-Work gate before claiming `T001` or writing any UI source.
- **UI verification handoff:** Full automated headless Chromium verification script runs across realistic data, themes, viewports, keyboard/focus, contrast, and error transitions before requesting any human host smoke.
- **Bundle budget & pin hygiene:** Dynamically loading `/review/image-editor.mjs` keeps annotation engine code out of `app.js`, protecting `APP_GZIP_BUDGET_BYTES = 368_640` B; all 5 asset SHA-256 pins and all 5 `ui/review/*` file-list allowlists are enumerated explicitly in task writer paths.
- **No justified complexity exceptions:** Every component maps directly to one proven requirement (`FR-001`–`FR-012`).

## Phases

1. **Pre-Work Design Gate:** Author, browser-verify, independently review, and obtain explicit user approval of `.dude/specs/114-canvas-attachment-image-annotation/design/attachment-image-annotation.html` (`design_status: approved`).
2. **Phase 1 (`T001`):** Staged image read and atomic in-place replacement in `new-work-intake.mjs` and `canvas-server.mjs` with unit and server tests.
3. **Phase 2 (`T002`):** Standalone `/review/image-editor.mjs` raster annotation engine (reusing untouched `geometry.mjs`, `shapes.mjs`, `panel.mjs`, `styles.css`), static route/release registration, and engine unit tests.
4. **Phase 3 (`T003`):** `New work` image attachment affordances and `AttachmentEditor` React workspace (`dude-pack-shadcn-specialist`), gzip-budgeted bundle build, `.github/` projection, and asset pin updates.
5. **Phase 4 (`T004`):** Comprehensive headless Chromium acceptance (including combined `099` + `114` end-to-end redaction/persistence verification), `docs/commands.md` update, and full regression + `dude-lint` sign-off.
