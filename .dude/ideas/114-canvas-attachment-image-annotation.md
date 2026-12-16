---
title: Attachment Image Annotation Editor
slug: canvas-attachment-image-annotation
status: defined
spec_path: .dude/specs/114-canvas-attachment-image-annotation/spec.md
depends-on: canvas-rich-new-work-intake
work_intent: create
work_domain: code
---

# Idea: Attachment Image Annotation Editor

## Idea

When attaching images such as screenshots in Canvas `New work`, users should be able to double-click an attached image (or use a keyboard-accessible action on that attachment row) to open Canvas's existing Review annotation editor so they can annotate or redact the screenshot before submitting. Attachment editing should reuse the annotation editor while keeping canonical mockup-approval `Review` semantics separate.

At 2026-12-16T16:53:00Z (`2026-12-16T11:53:00.670-05:00`), immediately after Feature `099-canvas-rich-new-work-intake` (including clipboard screenshot paste) merged in PR #74, the user wrote:

> When attaching images like screenshots, the user might want to edit them out. So when double clicking on the image or on that particular attachment, it will show up the preview editor (The one used to approve the mock-ups or annotate the mock-ups.) where the user can annotate that image to submit.

At 2026-12-16T16:56:53Z (`2026-12-16T11:56:53.969-05:00`), the user confirmed capturing `canvas-attachment-image-annotation`:

> confirmed

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should saving annotations replace the staged image attachment in place (preserving original name/slot) or keep both the original and an annotated copy, and how should undo/discard before submission behave?
   Answer:
2. Besides reusing the existing Review floating toolbar tools (select, shapes, arrow, freehand, text, comments), should attachment editing include an opaque redaction/masking box ("edit them out") or crop tool?
   Answer:
3. How should the Review editor render and export a standalone staged PNG/JPEG/WebP attachment (for example, direct canvas raster export vs local loopback image read) while keeping canonical mockup-approval `preview` requests, `Approve`, and sealed feedback history completely separate?
   Answer:
4. Should opening the editor work on both uploaded/pasted image attachments and attached workspace repo image paths (saving an edited upload without mutating the repo file), and what keyboard and mouse affordances (double-click plus an explicit `Annotate` button) should appear on image attachment rows?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Verified Code And Spec References

- `src/extensions/dude/frontend/new-work.jsx`: `uploadFiles` and `pasteImages` stage uploaded or clipboard-pasted images (normalizing unnamed clipboard images to `pasted-screenshot.<ext>`) through `data.uploadNewWorkAttachment`, storing `{ id, kind: 'upload', name, fk, bytes }` rows (`fk === 'image'` for images) alongside `{ id: 'repo:<path>', kind: 'repo_path', path, name }` workspace file references up to `MAX_ATT = 5` and `MAX_UP = 10 * 1024 * 1024` (10 MiB). `Attachments` renders each row (`li.dude-nw-att-row`) with filename, kind/size metadata, and a `Remove` button; image rows currently have no preview, double-click handler, or `Annotate` button.
- `src/extensions/dude/lib/new-work-intake.mjs`: `createIntakeStagingStore` validates and stores uploads in a session-scoped OS temp directory (`dude-intake-*`, outside `.dude/`) and exposes `stageUpload`, `removeUpload`, `resolveSubmissionAttachments`, and `dispose`, keeping `tempPath` private to the server. Alongside `src/extensions/dude/lib/canvas-server.mjs`'s five closed `/api/new-work/*` routes (`issues`, `files`, `attachments`, `attachments/remove`, `submit`), there is currently no loopback route to read staged image bytes back into the browser or replace a staged upload in place.
- `src/extensions/dude/frontend/review.jsx` and `src/extensions/dude/ui/review/*`: `ReviewWorkspace` dynamically loads `/review/engine.mjs` (`mountReview`) outside the esbuild `app.js` bundle and wraps it in Base UI chrome with the draggable seven-tool floating toolbar (`Select`, `Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`). Shipped `ui/review/geometry.mjs` and `ui/review/shapes.mjs` do not currently include freehand, text, opaque redaction, or crop tools. `ui/review/engine.mjs` requires a canonical `/review-source/<submissionId>/...` HTML iframe paired with `ui/review/bridge.mjs` and `ui/review/inspector.mjs` for DOM-anchored geometry, while `ui/review/shapes.mjs` (`markerSvg`) and `ui/review/capture.mjs` (`compositePage`) already composite SVG annotations onto a raster image via an HTML `<canvas>`.
- `src/extensions/dude/lib/review.mjs`: `createReview` binds strictly to feature-scoped `preview` requests (`request.class === 'preview'`, `request.scope.kind === 'feature'`), checks exact `resolveFeatureOwner` ownership and `preview_path` under `<specDir>/design/`, serves `/review-source/<submissionId>/...`, and writes sealed feedback under `<specDir>/reviews/<submissionId>/`. Keeping attachment image editing separate from `createReview`, `/api/needs-you/review/*`, `Approve`, and sealed review history preserves canonical mockup-approval boundaries.
- `.dude/specs/099-canvas-rich-new-work-intake/spec.md` (declared prerequisite `depends-on: canvas-rich-new-work-intake`): defines the three-mode `New work` intake (`Describe work`, `GitHub issue`, `Report a problem`), attachment limits (up to `5` files, PNG/JPEG/WebP up to `4 MiB`, UTF-8 text up to `256 KiB`, `10 MiB` total), atomic git-tracked `.dude/attachments/<NNN>-<slug>/` persistence for captured ledgers and `@dude flag`, and automatic session-temp cleanup when standalone direct fixes create no ledger.
- `.dude/ideas/059-annotation-direct-manipulation.md` (related context, defined): defines direct manipulation of selected Review annotation handles and borders while a drawing tool stays armed in `ui/review/engine.mjs`. Any shared annotation engine reuse for attachment images should remain compatible with those handle and border gesture rules.
- `.dude/ideas/100-canvas-interactive-review.md` (related context, draft): defines Play/Pause mode and multi-snapshot capture for interactive HTML mockups in canonical Review. Noted strictly as related context; this draft declares no dependency on `100`.

### Applicable Guardrails And Build Constraints For Future Definition

- Mandatory UI mockup approval (`.dude/memory/guardrails.md`): run `dude-pack-design-workflow` (`design_status`: `exploring -> proposed -> approved`) with preserved variants and explicit user approval against the `052` / `089` Canvas baseline before editing UI source, and complete automated browser verification before requesting host smoke.
- Canvas runtime gzip budget (`scripts/dude-canvas-ui/build.test.mjs` and `.dude/memory/context.md`): keep combined `app.js` + `app.css` deterministic `gzip -9 -n` size within `APP_GZIP_BUDGET_BYTES = 368_640` B with cross-platform headroom margin across macOS BSD `gzip` and Linux CI GNU `gzip`, and update all pinned SHA-256 and raw byte-size checks on UI rebuilds. Reusing the separately shipped `/review/*` runtime modules loaded outside the `app.js` esbuild bundle avoids duplicating annotation engine bytes inside `app.js`.

### Definition Readiness

- First definition package staged at `.dude/specs/114-canvas-attachment-image-annotation/spec.md` (`work_type: design`, `design_status: exploring`, `preview_path: .dude/specs/114-canvas-attachment-image-annotation/design/attachment-image-annotation.html`).
- Completed prerequisite `.dude/specs/099-canvas-rich-new-work-intake/spec.md` verified as read-only context.
- Existing project guardrails in `.dude/memory/guardrails.md` cover this feature with zero new candidate guardrails.
- Open questions 1-4 received conservative Ship-authorized definition-owner dispositions recorded as assumptions in `spec.md` while preserving user-controlled `## Open Questions` and `## Assumptions` unchanged.
- Mandatory pre-Work UI mockup approval (`design_status: approved`) is required before claiming `T001` or editing any Canvas UI source.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-16T16:57:07Z - brainstorm: Captured first draft per user confirmation after Feature 099 merge.
- 2026-12-16T17:07:02Z - define: Published first definition package at .dude/specs/114-canvas-attachment-image-annotation/spec.md (design_status: exploring).
- 2026-12-16T18:33:25Z - design: Settled canonical Phase 1 preview .dude/specs/114-canvas-attachment-image-annotation/design/attachment-image-annotation.html (185,048 B, sha256:664cc19cf4dbe468355c9be47a2e2b3c41e5fc9b1429b64305a51e065cd24e41) to design_status: proposed after independent Tester (61/61 pass) and Reviewer (APPROVE) verification.
- 2026-12-16T18:48:47Z - design: Recorded explicit user approval ("approved") for canonical Phase 1 preview .dude/specs/114-canvas-attachment-image-annotation/design/attachment-image-annotation.html (185,048 B, sha256:664cc19cf4dbe468355c9be47a2e2b3c41e5fc9b1429b64305a51e065cd24e41) (design_status: approved); unblocking autonomous Ship Work tasks T001-T004.
- 2026-12-16T18:51:36Z - work: Claimed T001@1141a7c2 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T19:38:35Z - close: Closed T001@1141a7c2 ([x]) after independent Tester (5/5 checks passed: build-dev + 2/2 parity, new-work-intake 8/8, canvas-server 287/287 + 13 Darwin skips, build/release/contract 307/307, dude-lint 0 failures) and independent Code Reviewer APPROVE; runner settled cleanly (acceptedRevision 2, ownership absent).
- 2026-12-16T19:38:59Z - work: Claimed T002@1142b8d4 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T20:19:52Z - close: Closed T002@1142b8d4 ([x]) after independent Tester (6/6 checks passed: build-dev, 9/9 canonical ui/review/* byte-identical to HEAD + 2/2 parity, image-editor + review 64/64, canvas-server 287/287 + 13 Darwin skips, build/dev/release/contract 343/343, dude-lint 0 failures) and independent Code Reviewer APPROVE; runner settled cleanly (acceptedRevision 2, ownership absent).
- 2026-12-16T20:20:29Z - work: Claimed T003@1143c9e6 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T21:35:15Z - close: Closed T003@1143c9e6 ([x]) after address-review recovery (fixing 180x450 stage/palette scroll & badge wrapping in styles.css and active Canvas theme={tone} in app.jsx), independent Tester (5/5 checks passed: dual deterministic build, 0 new deps, 9/9 canonical ui/review/* byte-identical, combined gzip -9 -n 367,159 B <= 368,640 B with 1,481 B headroom, build-dev parity, build/dev/release 95/95, Chromium t011-browser 32/32, dude-lint 0 failures), and independent Code Reviewer APPROVE (Design Close: Matches approved spec); runner settled cleanly (acceptedRevision 4, ownership absent).
- 2026-12-16T21:35:33Z - work: Claimed T004@1144d1f8 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T22:51:59Z - close: Closed T004@1144d1f8 ([x]) after retry-task serial verification of t011-browser.test.mjs, independent Tester (7/7 checks passed across attempts on unchanged bytes: build-dev zero drift, contract/build/dev/release 343/343, new-work-intake/image-editor/review 72/72, isolated canvas-server 287/287 + 13 expected skips, Chromium browser.test.mjs 146/146 including 3 new 114 T004 tests, serial Chromium t011-browser.test.mjs 32/32, dude-lint 0 failures), and independent Reviewer APPROVE (Design Close: Matches approved spec); runner settled cleanly (acceptedRevision 4, ownership absent).
- 2026-12-16T22:51:59Z - work: Completed explicit Ship invocation for 114-canvas-attachment-image-annotation (4/4 tasks closed, no ready task remaining); recorded advisory Ship completion retrospective in .dude/specs/114-canvas-attachment-image-annotation/retrospective.md.
