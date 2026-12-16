---
title: Attachment Image Annotation Editor
slug: canvas-attachment-image-annotation
work_type: design
design_status: approved
approved_direction: Standalone Attachment Image Annotation workspace reusing shipped Review tools plus opaque #14161a Redact box, 44x32 inline thumbnails, double-click and Annotate triggers, and conditional comment legend export (attachment-image-annotation.html, sha256:664cc19cf4dbe468355c9be47a2e2b3c41e5fc9b1429b64305a51e065cd24e41)
preview_path: .dude/specs/114-canvas-attachment-image-annotation/design/attachment-image-annotation.html
---

# Design Proposal: Attachment Image Annotation Editor

Let users annotate and redact uploaded or clipboard-pasted images inside Canvas `New work` before submitting them to Dude. Double-clicking an image attachment row (or its thumbnail) or activating its keyboard-accessible `Annotate` action opens a dedicated image annotation workspace that reuses Canvas's familiar Review drawing tools plus an opaque redaction mask box, replaces the staged image in place on save, and keeps canonical mockup-approval `Review` requests, approval actions, and sealed feedback history completely separate.

This feature builds directly on the completed `Rich New Work Intake` prerequisite (`.dude/specs/099-canvas-rich-new-work-intake/spec.md`) for one shared user outcome: a user attaches or pastes a screenshot in `New work`, masks sensitive regions or highlights the defect, saves the edited image in place, and submits the request so only the redacted, annotated image reaches Dude and any committed project attachment folder.

Design status is `approved` for the canonical Phase 1 preview at `preview_path` (`.dude/specs/114-canvas-attachment-image-annotation/design/attachment-image-annotation.html`, `185,048` B, `sha256:664cc19cf4dbe468355c9be47a2e2b3c41e5fc9b1429b64305a51e065cd24e41`), following independent headless Chromium verification (`61/61` passed), independent Reviewer acceptance (`APPROVE`), and explicit user approval in chat (`"approved"` at `2026-12-16T18:48:47Z`). This approval covers only this exact preview revision and unblocks implementation tasks `T001`–`T004`.

## Visual Intent

Extend the approved Canvas workspace baseline (`.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`, `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html`, and `.dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html`) and Canvas's shipped Review annotation stage. Follow established screenshot-markup conventions from Snagit and macOS Preview: a crisp inline thumbnail in the attachment list confirms which image is staged, double-clicking the thumbnail or row opens the focused editor immediately, the draggable floating palette keeps drawing tools out of the way of the region being marked, selected shapes keep live resize handles and movable borders while the drawing tool stays armed, and opaque redaction boxes cover sensitive content with zero transparency.

### Should Feel

- Immediate and familiar: opening an attached screenshot lands in the same calm, focused stage and floating tool palette already used in Review, with clear `Back to New work` / `Cancel` and `Save annotated image` controls in the header.
- Trustworthy for redaction: the `Redact` tool draws a solid opaque mask with sharp corners and no numbered badge over the hidden area, and saving replaces the staged attachment in place so the unredacted image is not submitted by mistake.
- Clear about scope: header copy and controls describe local attachment editing only (`Save annotated image`, `Comments`, `Cancel`), never showing design-approval wording, `Send annotations`, `Approve`, or sealed review history controls.
- Predictable across keyboard and pointer input: every image attachment row shows a small thumbnail preview, opens on double-click, and exposes a keyboard-accessible `Annotate` button beside `Remove`, while text files and repository-path references stay uncluttered.

### Should Never Feel

- Like canonical design approval: zero `Approve` controls, zero `Send annotations` controls, zero `Notes and more` mockup element pickers, zero sealed feedback notices, and zero confusion between editing a draft screenshot and approving a design mockup.
- Risky about losing work: accidental clicks on `Cancel` or `Back to New work` while unsaved annotations exist ask before discarding, while failed saves (oversized export, aggregate limit reached, or unavailable session) keep all working annotations and the original staged image intact.
- Visually noisy: zero gradients, zero backdrop blur, zero decorative drop shadows, zero card-in-card nesting, and zero dead controls.

## Scope And Surfaces

### In Scope

1. **Image attachment row affordances in `New work` (`Describe work` and `Report a problem`):**
   - For every uploaded or clipboard-pasted image attachment (PNG, JPEG, WebP), render a crisp bordered inline thumbnail beside the filename and metadata, open the annotation editor on double-click of the thumbnail or row, and show a keyboard-accessible `Annotate` button beside `Remove` while the draft is editable.
   - Keep non-image uploaded attachments (text, logs, code) and workspace repository-path references unchanged with zero thumbnail, zero double-click editor trigger, and zero `Annotate` button.
   - Refresh the inline thumbnail and byte-size metadata immediately after saving an annotated image.
   - Hide `Annotate` and ignore double-click once a `New work` draft has been submitted and locked.
2. **Focused Attachment Image Annotation workspace:**
   - Dedicated full-stage editor displaying the staged raster image at its natural aspect ratio without clipping or distorting pixels, keeping the user's unsent `New work` text, selected mode, problem target, and other attachments intact while open.
   - Reuses the draggable, re-orientable floating annotation palette (vertical/horizontal switch, drag grip, corner parking menu, keyboard arrow parking) with the seven familiar Review tools (`Select`, `Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`), an eighth opaque `Redact` masking box tool, and `Undo` / `Redo` controls.
   - Supports direct manipulation matching Review's gesture model: while a drawing tool stays armed, the currently selected annotation keeps its corner or endpoint resize handles and movable border; while `Comment` is armed, existing pins can be selected, dragged, or double-pressed to edit their text; keyboard shortcuts switch tools, undo/redo, delete the selected annotation, and open the selected annotation's comment.
   - Side `Comments and geometry` drawer letting keyboard and assistive-technology users select annotations, add or edit optional comment text, adjust exact coordinates, and delete annotations without dragging small handles.
3. **In-place raster export and replacement:**
   - Saving composites the original image and all current annotations at full natural resolution, permanently overwriting redacted pixels with solid opaque fills, and appends a readable numbered comment legend below the image only when at least one annotation has non-empty comment text (leaving original dimensions unchanged when no comments were entered).
   - Replaces the staged image attachment in place (preserving its attachment slot and list position, updating byte size and extension when format normalization applies, and discarding the prior unredacted staged bytes) subject to the existing `4 MiB` per-image and `10 MiB` aggregate submission limits.
   - Canceling or returning with no edits closes immediately; canceling with unsaved annotations offers a confirmation dialog (`Keep editing` / `Discard changes`) and leaves the original staged image untouched on discard.
4. **Strict separation from canonical mockup `Review`:**
   - Operates purely on session-staged `New work` image uploads and never reads, opens, saves, seals, approves, or records canonical feature design-review requests or sealed review history.
   - Leaves canonical `Review` tools, mockup element anchoring, capture, approval, and history behavior unchanged.

### Out of Scope

- Annotating or mutating workspace repository-path image references (`Repo path · not copied` rows stay read-only path references with zero copying and zero repository file mutation).
- Annotating non-image attachments (text, Markdown, logs, code).
- Crop, freehand brush/pen drawing, inline rich-text box editing, blur/pixelate filters, layer blending, or multi-color pen pickers in v1.
- Persisting editable vector sidecar files or keeping unredacted original copies after an in-place save (redaction must remove hidden pixels from the staged upload).
- Any change to canonical mockup-approval `Review` requests, `Approve`, `Send annotations`, or sealed review history.
- Any automatic Git commit, branch, or push action.

## Brand Fit

- Reuse Canvas's shipped multi-theme semantic token system across Clearline (light and dark), Dude (light and dark), Strata (light and dark), and `Follow GitHub app theme` (including contrast-safe fallback on deficient host palettes), with zero runtime dependency on optional installed packs.
- Reuse Canvas's flat `1px` hairline borders, surface plane hierarchy, typography scale, `Comfortable` / `Compact` density tokens, and Review overlay focus-ring and tool-cursor tokens.
- Meet WCAG 2.2 AA across every supported theme and mode: at least `4.5:1` contrast for normal text and comment-legend text, at least `3:1` contrast for large text, control boundaries, essential interactive strokes, and focus rings, and at least `24x24px` hit areas on every interactive target (with `36x36px` tool buttons matching Review).
- Remain fully operable in native `forced-colors: active` mode with non-color cues for active tool selection, selected annotations, validation/save errors, and disabled controls.
- Maintain clean reflow without page-wide horizontal scroll or clipped controls at `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom, keeping the image stage pannable/scrollable without resizing or distorting the image's natural pixel coordinate space.

## Proposed Direction

The verified Phase 1 offline design proposal lives at [`attachment-image-annotation.html`](design/attachment-image-annotation.html) (`185,048` B, `sha256:664cc19cf4dbe468355c9be47a2e2b3c41e5fc9b1429b64305a51e065cd24e41`). It passed independent headless Chromium verification (`61/61` passed) and independent Reviewer acceptance (`APPROVE`), and awaits explicit user approval (`design_status: approved`) before any Canvas UI source file is edited.

The proposed direction covers three states and the visual and interaction details reviewed in Phase 1:

1. **`New work` attachment rows (`Describe work` and `Report a problem`):** Editable uploaded and clipboard-pasted image rows display `44x32` bordered inline thumbnails (`object-fit: contain`) for legible `16:9` screenshot recognition, double-click editor entry, and explicit `Annotate` + `Remove` actions alongside unchanged text-upload and `Repo path · not copied` rows.
2. **Focused Attachment Image Annotation workspace:** Reuses Canvas's Review floating palette (vertical/horizontal, draggable/parkable) with `Select`, `Redact`, `Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`, `Undo`, and `Redo`; mirrors `Undo`/`Redo` buttons in the editor header alongside the floating palette; provides the `Comments and geometry` side drawer, unsaved-changes discard confirmation dialog, and inline save/error states.
   - **Opaque `Redact` boxes:** Solid `#14161a` rectangles with sharp corners, unnumbered and comment-free, drawn above all other marks both live on screen and on export so redactions never leak described secrets into a comment legend or create numbering gaps among visible marks.
   - **Stepped `Escape`:** Pressing `Escape` cancels an active drag, then switches an armed drawing tool to `Select`, then triggers `Back to New work` / discard confirmation (`cancel drag -> Select -> Back/Discard`).
3. **Post-save `New work` state:** Replaced image rows refresh their `44x32` thumbnail and byte-size metadata and display a client-derived `Annotated` badge (`item.rev > 0`, computed in the current tab with no server-persisted flag), with zero canonical `Review` approval or sealed-history chrome.
4. **Mockup-only shell scoping:** In the offline mockup, `GitHub issue` mode displays a short scoping note because it has no attachment list, and the mockup `#nav` rail omits `Settings` and unrelated destinations to avoid dead links. Shipped Canvas keeps its full Navigator (including `Settings`) and existing `GitHub issue` mode unchanged.

## Visual Success Criteria

- **VSC-001:** On `New work`, uploaded/pasted image attachment rows display a legible inline thumbnail and both `Annotate` and `Remove` controls in a single balanced hairline layout, while text uploads and repo-path references show no image-editing controls.
- **VSC-002:** The Attachment Image Annotation workspace reuses Canvas's Review stage framing, floating palette geometry (`36x36px` tool buttons), and `Comments and geometry` drawer without gradients, backdrop blur, decorative shadows, or canonical approval chrome.
- **VSC-003:** Every surface uses existing Canvas semantic tokens across Clearline, Dude, Strata (light and dark), `Follow GitHub app theme`, and `forced-colors: active` with zero raw brand hex rules in component styles.
- **VSC-004:** All normal text meets `>= 4.5:1` WCAG 2.2 AA contrast, all interactive boundaries and focus indicators meet `>= 3:1`, and every interactive control measures at least `24x24px` across `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom without clipped labels or unintended horizontal page overflow.
- **VSC-005:** Active tool state, selected annotation handles, opaque redaction masks, unsaved-changes confirmation, and save/limit error states communicate clearly through text and structure rather than color alone.

## Revision Log

- 2026-12-16 17:07 UTC - initialized design package (`design_status: exploring`) from accepted idea intent, completed `099` prerequisite context, and Ship-authorized definition-owner dispositions; awaiting Phase 1 offline mockup (`attachment-image-annotation.html`), independent verification, review, and user approval.
- 2026-12-16 18:33 UTC - proposed canonical Phase 1 preview attachment-image-annotation.html (185,048 B, sha256:664cc19cf4dbe468355c9be47a2e2b3c41e5fc9b1429b64305a51e065cd24e41) after independent Tester (61/61 pass) and Reviewer (APPROVE) verification.
- 2026-12-16 18:48 UTC - approved canonical Phase 1 preview attachment-image-annotation.html (185,048 B, sha256:664cc19cf4dbe468355c9be47a2e2b3c41e5fc9b1429b64305a51e065cd24e41) per user reply "approved".

## User Scenarios & Testing

### US1 - Open, Redact, Annotate, And Save A Screenshot In Place (P1)

A user attaches or clipboard-pastes a screenshot in `New work` (`Describe work` or `Report a problem`), opens the annotation editor by double-clicking the image row (or thumbnail) or pressing `Annotate`, redacts sensitive text with an opaque mask box and highlights the area of interest, and saves the edited image in place so only the redacted, annotated image stays staged for submission.

**Independent test:** Stage a PNG screenshot containing distinct colored test pixels in `New work`, open the editor via double-click and via the keyboard `Annotate` button, draw an opaque `Redact` box over the sensitive region plus an `Arrow` and `Box`, click `Save annotated image`, verify the attachment count stays `1`, the slot and draft text stay preserved, the thumbnail refreshes, and reading back the staged image bytes confirms the redacted region pixels are completely opaque with zero original pixel values remaining.

1. Given an editable `New work` draft (`Describe work` or `Report a problem`) with an uploaded or clipboard-pasted PNG, JPEG, or WebP image attachment, when the user views the attachment list, then the image row displays a bordered inline thumbnail, filename, size and image type metadata, an `Annotate` button, and a `Remove` button.
2. Given the user double-clicks the image thumbnail or attachment row, or activates its `Annotate` button by keyboard or pointer, when the editor opens, then Canvas displays the full-resolution staged image in the focused annotation workspace with the floating tool palette while preserving all unsent `New work` text, mode selection, problem target, and other attachments.
3. Given the user draws an opaque `Redact` mask and one or more shape/arrow/highlight annotations and activates `Save annotated image`, when saving succeeds, then the staged upload is replaced in place in the same attachment slot, the editor closes, focus returns to that attachment row's `Annotate` button, the inline thumbnail and byte size update to reflect the saved image, and the original unredacted bytes are no longer staged.
4. Given the user opens a saved annotated image a second time, when the editor loads it, then the previously saved redactions and annotations are present as flattened image pixels and the user can add further redactions or annotations and save again.

### US2 - Reuse Review Annotation Tools, Direct Manipulation, Comments Legend & Undo/Discard Safety (P1)

A user marks up a screenshot using the same drawing tools, direct-manipulation handle and border gestures, keyboard shortcuts, undo/redo history, and `Comments and geometry` drawer they already know from Canvas Review, and can safely undo mistakes or discard unsaved edits without altering the staged image.

**Independent test:** Open a staged image in the editor, create annotations across all eight tools (`Select`, `Redact`, `Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`), verify selected-shape corner resizing and border moving while a drawing tool stays armed, edit coordinates and add comment text in the `Comments and geometry` drawer, exercise `Undo` and `Redo`, verify `Cancel` prompts before discarding unsaved edits and leaves original staged bytes untouched on discard, and verify saving annotations with comment text produces a single image containing both numbered markers and a legible numbered legend while saving without comments preserves exact original dimensions.

1. Given the editor is open on a staged image, when the user selects any of the eight tools (`Select`, `Redact`, `Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`) by pointer or keyboard shortcut, then drawing on the image creates the corresponding annotation bounded inside the image area and records an undoable history step.
2. Given a shape or redaction box is selected while a drawing tool remains armed, when the user drags a resize handle or drags its border, then the annotation resizes or moves directly without switching to `Select`, while dragging elsewhere on the image creates a new annotation.
3. Given the user opens `Comments and geometry`, when they select an annotation, type an optional comment, edit coordinates (`X1`/`Y1`/`X2`/`Y2`), or delete an annotation by keyboard, then the overlay updates immediately and every edit participates in `Undo` / `Redo`.
4. Given at least one annotation contains non-empty comment text when the user saves, then the exported image includes a readable numbered legend below the screenshot matching each annotation's number so no typed comment is lost; when no annotation contains comment text, the exported image keeps the exact original image width and height.
5. Given the user has unsaved annotations and activates `Cancel` or `Back to New work`, when the discard confirmation appears, then choosing `Keep editing` returns to the intact annotations, and choosing `Discard changes` closes the editor without mutating the staged image; when no unsaved edits exist, `Cancel` closes immediately without a prompt.

### US3 - Combined `099` + `114` Submission, Limit Enforcement & Error Recovery (P1)

A user annotates and redacts a screenshot in `New work`, submits it through `099`'s intake flow (`Describe work` capture or `Report a problem` flag/standalone), and receives clear recovery behavior if an exported image would exceed size limits or if saving fails.

**Independent test:** Execute the combined `099` + `114` flow by attaching a screenshot in `New work > Describe work`, redacting and annotating it, saving in place, submitting `Save for later` / `Brainstorm with Dude`, and verifying that the resulting staged manifest and committed `.dude/attachments/<NNN>-<slug>/` file contain the exact annotated/redacted image digest and zero unredacted original; separately test a replacement exceeding the `4 MiB` per-image cap or `10 MiB` aggregate submission cap and a closed session write gate, verifying the original staged file and working annotations remain intact with an inline error notice.

1. Given a user annotates and saves a staged screenshot in `New work` and then submits the form (`Brainstorm with Dude`, `Save for later`, `Submit to Dude`, or `Flag problem`), when the submission handoff builds the attachment manifest and commits uploads to `.dude/attachments/<NNN>-<slug>/`, then the committed file matches the saved annotated image bytes and digest and no unredacted original is submitted or committed.
2. Given the user edits a JPEG or WebP screenshot and saves it, when the editor exports a lossless PNG (or falls back to WebP/JPEG only if the PNG would exceed `4 MiB`), then the replaced staged attachment updates its filename extension and media type to match the exported bytes so all image-signature checks pass automatically.
3. Given saving an annotated image fails because the exported image exceeds `4 MiB`, would push the draft's total uploads above `10 MiB`, or encounters a closed update write gate or interrupted local connection, when the error returns, then the editor remains open, keeps all working annotations intact, leaves the previous staged image unmodified, and displays a plain-language error notice.

### US4 - Non-Image Row Isolation & Canonical Review Boundary Preservation (P2)

Text attachments, workspace repository-path references, and canonical mockup-approval `Review` flows stay completely separate and unaffected by attachment image annotation.

**Independent test:** Attach a UTF-8 log file, a workspace repository image path reference, and an uploaded PNG in the same `New work` draft; confirm only the uploaded PNG shows a thumbnail, double-click trigger, and `Annotate` button while the repo image path stays `Repo path · not copied` and untouched on disk; confirm opening and saving an attachment annotation creates zero Review requests, zero sealed review folders under `.dude/specs/`, and leaves canonical `Review` approval and annotation workflows unchanged.

1. Given a `New work` draft containing an uploaded text/log file, a workspace repository image path reference, and an uploaded screenshot, when the attachment list renders, then only the uploaded screenshot displays a thumbnail, responds to double-click, and offers `Annotate`; text uploads and repository-path references offer only `Remove` and never copy or mutate repository files.
2. Given a user opens, annotates, and saves a staged `New work` image attachment, when inspecting workspace state and active Inbox requests, then zero canonical design-review submissions, approvals, or sealed feedback records are created or modified, and canonical `Review` continues functioning identically on feature mockup previews.

## Edge Cases

- **Double-clicking the `Remove` or `Annotate` button:** Double-clicking `Remove` must remove the attachment and must never open the editor; single-clicking `Annotate` opens the editor once without duplicate mounts.
- **Locked submitted draft:** Once `New work` submission succeeds and locks the form, `Annotate` is hidden and double-clicking an image row does nothing.
- **Very small or very large image dimensions:** Small screenshots (for example, `120x80`) render legibly without upscaling distortion; high-resolution screenshots (for example, `2560x1440` or tall scrolling captures) remain scrollable/pannable inside the stage while exporting at full natural pixel resolution without cropping annotations.
- **Non-image or tampered staged ID read attempt:** Attempting to read or replace a text attachment, unknown attachment ID, or forged image signature fails closed with a typed refusal and changes no staged file.
- **Format normalization filename collision:** When saving `photo.jpg` as `photo.png` while another staged attachment is already named `photo.png`, the replacement receives a deterministic non-colliding sanitized name (such as `photo-2.png`) while keeping the same attachment slot and identity.
- **Workspace switch or session shutdown while editing:** Switching workspace root closes and disposes the editor cleanly without writing to the new workspace; session shutdown removes the temporary staging directory containing all original and annotated uploads.
- **Drag-and-drop / floating palette parking on narrow viewports:** At `360x900` and `180x450`, the floating palette stays clamped inside the stage bounds and remains reachable by keyboard arrows, corner menu, and vertical/horizontal orientation toggle without blocking `Save annotated image` or `Cancel`.

## Requirements

- **FR-001 (Image row affordances):** In editable `New work` drafts (`Describe work` and `Report a problem`), every uploaded or clipboard-pasted image attachment row MUST display a bordered inline thumbnail preview, open the Attachment Image Annotation workspace on double-click of the thumbnail or row (excluding the `Remove` button), and expose a keyboard-accessible `Annotate` button (`>= 24x24px` target with explicit accessible name naming the file).
- **FR-002 (Non-image and repo-path isolation):** Text/log uploads and workspace repository-path references (including repository image paths) MUST NOT display an inline thumbnail, `Annotate` button, or double-click editor trigger, and MUST NEVER be copied into staging or mutated on disk by attachment annotation.
- **FR-003 (Draft preservation across editing):** Opening, using, canceling, or saving from the Attachment Image Annotation workspace MUST preserve the user's unsent `New work` mode, description/problem text, selected problem target, and every other attachment intact.
- **FR-004 (Annotation toolset):** The Attachment Image Annotation workspace MUST provide the seven Review annotation tools (`Select`, `Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`) plus an opaque `Redact` masking-box tool, inside a draggable, keyboard-parkable floating palette with vertical/horizontal orientation switching and `Undo` / `Redo` controls.
- **FR-005 (Opaque redaction):** The `Redact` tool MUST render an opaque, solid-filled rectangle with zero transparency and no numbered badge, and saving MUST permanently overwrite the underlying image pixels in the exported raster image so redacted content cannot be recovered from the submitted file.
- **FR-006 (Direct manipulation and keyboard parity):** The editor MUST preserve Review's selected-annotation direct-manipulation rules (resizing via visible corner/endpoint handles and moving via border/stroke while a drawing tool stays armed; selecting, dragging, and double-pressing existing pins while `Comment` stays armed) and provide keyboard shortcuts plus a `Comments and geometry` drawer for selecting annotations, editing comment text and exact coordinates, and deleting annotations.
- **FR-007 (Raster export and comment legend):** Saving MUST composite the full-resolution source image and all current annotations onto a single raster image; when one or more annotations carry non-empty comment text, saving MUST append a readable numbered legend below the image matching each annotation number, and when zero comments exist, saving MUST preserve the image's exact original pixel dimensions.
- **FR-008 (In-place replacement and limit enforcement):** Saving MUST replace the staged image upload in place within the same attachment slot, updating filename extension (with deterministic collision suffixing if needed), media type, byte size, and inline thumbnail preview; exports MUST pass image magic-byte signature validation, stay within the `4 MiB` per-image cap (falling back from PNG to WebP or JPEG only when PNG exceeds `4 MiB`), and respect the `10 MiB` aggregate draft upload limit.
- **FR-009 (Safe cancel and error recovery):** Closing the editor with zero unsaved annotations MUST return immediately without altering the staged upload; closing with unsaved annotations MUST prompt for discard confirmation (`Keep editing` vs `Discard changes`). Any save refusal or connection failure MUST keep the editor open with all working annotations intact, leave the prior staged file unmodified, and show a plain-language inline error.
- **FR-010 (Canonical Review separation and security boundaries):** Attachment image reading and in-place replacement MUST stay strictly within session-scoped staging storage, enforce same-origin/host guards, workspace-identity verification, and update write-gate checks, never disclose temporary filesystem paths to the browser, and never invoke, mutate, or expose canonical mockup-approval `Review` requests, `Approve`, `Send annotations`, or sealed review history.
- **FR-011 (Combined `099` + `114` persistence):** Submitting a `New work` draft containing an annotated staged image MUST hand off and, where applicable, commit the replaced annotated image bytes and digest through `099`'s attachment manifest and `.dude/attachments/<NNN>-<slug>/` persistence path without retaining unredacted copies.
- **FR-012 (Accessibility and visual conformance):** All new and modified Canvas surfaces MUST pass WCAG 2.2 AA contrast (`>= 4.5:1` text, `>= 3:1` control boundaries and focus rings), `>= 24x24px` target sizing, keyboard focus restoration to the attachment row's `Annotate` button on editor close, `forced-colors: active` operability, and clean responsive layout across `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom, with mandatory user approval of the Phase 1 mockup before any UI source edits.

## Key Entities

- **Staged Image Attachment:** One session-staged uploaded or clipboard-pasted raster image (PNG, JPEG, or WebP) identified by its session attachment ID, carrying sanitized basename, media type, byte size, content digest, and monotonically incremented client preview revision so thumbnails refresh immediately on in-place save.
- **Working Image Annotation:** One transient in-editor vector mark (`redact`, `comment`, `box`, `circle`, `arrow`, `line`, or `highlight`) defined in natural image pixel coordinates (`x1`, `y1`, `x2`, `y2`) with optional comment text, held strictly in browser tab memory during editing and flattened into raster pixels on save.
- **Exported Annotated Image:** The flattened raster output produced on save (original pixels + opaque redaction fills + vector markup + optional numbered comment legend strip), validated for exact image magic-byte signature and `<= 4 MiB` size before atomically replacing the staged upload.

## Success Criteria

- **SC-001 (In-place redaction & annotation):** 100% of automated browser tests confirm that opening a staged image via double-click or `Annotate`, drawing an opaque `Redact` box plus Review shapes, and clicking `Save annotated image` replaces the staged upload in place without adding a second attachment row, refreshes the inline thumbnail, and leaves zero original pixels visible inside the redacted region.
- **SC-002 (Full toolset, comments legend & discard safety):** Automated tests confirm all 8 tools (`Select`, `Redact`, `Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`), direct-manipulation resize/move while drawing tools stay armed, `Undo`/`Redo`, `Comments and geometry` keyboard editing, comment-legend rendering only when comments exist, and unsaved-edit discard confirmation leaving original staged bytes byte-identical.
- **SC-003 (Combined `099` + `114` end-to-end flow):** An automated combined test verifies that a screenshot uploaded or pasted in `New work`, redacted and annotated in the editor, saved in place, and submitted through `099` intake commits only the annotated/redacted image bytes and digest into `.dude/attachments/<NNN>-<slug>/` (with zero unredacted copy retained).
- **SC-004 (Boundary & limit enforcement):** Automated server and browser tests confirm `100%` fail-closed rejection on cross-origin requests, closed update write gates, text-attachment read/replace attempts, unknown IDs, forged image signatures, exports over `4 MiB`, and drafts over `10 MiB` aggregate uploads, with working annotations and prior staged files preserved on every failure.
- **SC-005 (Zero canonical Review regression):** All existing canonical `Review` unit and browser acceptance suites pass with zero regressions, and attachment editing creates zero canonical review submissions, approvals, or sealed feedback directories.
- **SC-006 (Accessibility, theme & mockup conformance):** Automated browser verification confirms WCAG 2.2 AA contrast, `>= 24x24px` targets, focus restoration, `forced-colors: active`, multi-theme parity (Clearline, Dude, Strata light/dark, and `Follow GitHub app theme`), responsive reflow at `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom, and visual match to the explicitly approved Phase 1 mockup.

## Assumptions

The following four assumptions record conservative **Ship-authorized definition-owner dispositions** made during explicit `@dude ship` pre-Work definition (not direct user-supplied answers; user-controlled `## Open Questions` and `## Assumptions` in `.dude/ideas/114-canvas-attachment-image-annotation.md` remain unchanged):

- **Q1 disposition (in-place replacement + undo/discard):** Saving replaces the staged image attachment in place (preserving the attachment slot and removing unredacted staged bytes so redacted secrets cannot leak or consume an extra slot under `099`'s 5-file / `10 MiB` cap). Local 60-step `Undo`/`Redo` operates while the editor is open; `Cancel` discards unsaved edits (with confirmation when dirty) and keeps the original staged upload intact. Users who want an unedited copy can re-attach the original file from disk.
- **Q2 disposition (7 shipped Review tools + opaque `Redact` box; defer crop/freehand/inline text):** Attachment editing reuses Canvas's 7 shipped Review tools (`Select`, `Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`) and adds one opaque `Redact` masking box directly fulfilling `"edit them out"`, plus an automatic numbered legend strip on export only when comments carry text so typed notes are never silently dropped. Speculative crop, freehand brush, and inline text-box tools are deferred out of v1 under the project YAGNI rule.
- **Q3 disposition (standalone raster rendering and export separate from canonical Review):** Staged images load and save back through bounded local session-staging read and replacement paths and export directly at full natural pixel resolution without invoking canonical mockup `Review` capture, `Approve`, or sealed feedback history.
- **Q4 disposition (staged image uploads in v1; inline thumbnail + double-click + `Annotate` button):** v1 scopes editing to uploaded and clipboard-pasted image attachments across `Describe work` and `Report a problem`, presenting an inline thumbnail, double-click trigger on the thumbnail/row, and a keyboard-accessible `Annotate` button. Workspace repository-path references (`Repo path · not copied`) remain read-only path references with zero copying and zero mutation of repository files.
