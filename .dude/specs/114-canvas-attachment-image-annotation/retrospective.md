# Retrospective: Attachment Image Annotation Editor

## 2026-12-16T22:51:59Z — Ship completion

- **Target:** `.dude/specs/114-canvas-attachment-image-annotation/spec.md` (`114-canvas-attachment-image-annotation`, owner `.dude/ideas/114-canvas-attachment-image-annotation.md`)
- **Dispatch outcome:** `completed` (`dude-pack-rubber-duck-retrospective`, advisory only)

### Strengths / What worked

- Backend staged image read and atomic in-place replacement (`readImageUpload`, `replaceImageUpload`, `GET /api/new-work/attachments/content`, `POST /api/new-work/attachments/replace`) enforce `reverifyStagedUpload` (`O_NOFOLLOW`, `nlink === 1`, `dev`/`ino`/digest checks), exact loopback `Host`/`Origin` guards, `GATED_ROUTES` + `holdCommit()`, chunk-by-chunk `4 MiB` caps, and atomic temp-file swap with zero `tempPath` disclosure and zero workspace repository mutation.
- Dynamically importing `/review/image-editor.mjs` outside `app.js` reused untouched `geometry.mjs`, `shapes.mjs`, `panel.mjs`, and `styles.css` (all 9 canonical `ui/review/*` files remained byte-identical to `HEAD`), avoided iframes and `/api/needs-you/review/*` coupling, and deduplicated `FloatingPalette` / `useToolsPalette` with `review.jsx`.
- Painting `#14161a` redactions last onto `<canvas>` at integer-aligned `Math.floor`/`Math.ceil` bounds prevents anti-aliased edge leakage, confirmed by end-to-end Chromium pixel readback on committed `.dude/attachments/` output plus 9-theme WCAG 2.2 AA contrast, `forced-colors`, and `1440x900`..`180x450` checks.
- Pre-closure `T003` Code Review caught two real defects (`180x450` stage scroll/badge wrapping and `theme={hostTone}` vs active Canvas `tone`) before `T004` acceptance.

### Major Issues

None observed.

### Minor Issues (advisory)

1. **Single-letter tool shortcuts (`V, R, C, B, O, A, L, H`) ignored while focus sits on a button:** `handleKeyDown` in `src/extensions/dude/ui/review/image-editor.mjs` returns early when `event.target.closest('button,[role="listbox"],[role="option"],[role="menuitem"]')` matches, before checking `IMAGE_SHORTCUTS`. Because `AttachmentEditor` focuses `Back to New work` on open, `Comments` on drawer close, and any clicked palette button, tool shortcuts stay inactive until the user clicks the SVG overlay. Narrowing the guard to keep `[role="listbox"],[role="option"],[role="menuitem"]` guarded while allowing `IMAGE_SHORTCUTS` on ordinary buttons (leaving `Enter` scoped to `overlay`) plus a Chromium assertion would close the gap.
2. **Per-keystroke comment edits fill the 60-step undo stack:** Every `onChange` character in `Comments and geometry` pushes a full `structuredClone(annotations)` onto `past` in `createImageEditorStore`, so a 60+ character comment can evict prior drawing/redaction steps and forces single-character `Undo`. Coalescing consecutive `comment`-only edits on the same `annotation.id` and skipping full SVG `render()` on comment/caret-only updates would preserve drawing history cleanly.
3. **Tight combined `app.js + app.css` gzip headroom (`1,481 B` / `0.4%`):** Combined `gzip -9 -n` is `367,159 B` against `APP_GZIP_BUDGET_BYTES = 368_640` on macOS BSD `gzip`. Verify Linux CI GNU `gzip -9 -n` passes and plan headroom recovery before the next Canvas frontend feature (for example moving static copy/lookup tables into dynamically loaded `/review/image-editor.mjs`, sharing drawer scaffolding with `review.jsx`, or adjusting the budget intentionally).

### Suggestions (advisory)

1. **Pass remaining `10 MiB` per-draft upload headroom to `exportImage({ maxBytes })`:** Calling `exportImage({ maxBytes: Math.min(MAX_IMAGE_BYTES, remaining) })` when `remaining = MAX_DRAFT_BYTES - otherBytes` lets WebP/JPEG fallback kick in before rejecting a PNG-inflated JPEG/WebP screenshot near the `10 MiB` draft cap.
