# Retrospective: Rich New Work Intake

## 2026-12-16T12:18:21Z — Ship completion

- Target: `.dude/specs/099-canvas-rich-new-work-intake/spec.md` (owner: `.dude/ideas/099-canvas-rich-new-work-intake.md`, `slug: canvas-rich-new-work-intake`)
- Dispatch outcome: `completed`

### Advisory observations

#### Strengths
- Single-source attachment validation (`src/skills/dude-feature-definition/attachments.mjs`) enforces strict UTF-8/NUL checks, PNG/JPEG/WebP magic bytes, `O_NOFOLLOW` + single-link (`nlink === 1`) reads, outside-`.dude/` containment, and SHA-256 re-verification across Canvas staging and atomic `applyAtomicFileBatch` transactions (`publish-first-capture.mjs`, `commit-attachments.mjs`).
- Fail-closed GitHub OAuth `repo`-scope handling (`github-session.mjs`) and `untilSignedOut` / `reportRefusal` (`canvas-server.mjs`) cleanly separate user sign-out (`409 cancelled`) from token revocation (`200 credential_rejected`) without unrequested anonymous retries.
- Phase 1 mockup review and annotated-screenshot feedback caught left-rail mode duplication before UI coding, and `T003`/`T004` independent reviews caught four real runtime defects (401 retry, post-capture deadlock, Chromium `.ts` `video/mp2t` MIME rejection, `180x450` overflow) plus documentation wording defects.
- Neutral module naming (`new-work-intake.mjs`) and targeted skill edits preserved all `034-github-issue-work-intake` contracts and core release `.dude/attachments/` exclusions with zero new npm runtime dependencies.

#### Major follow-up risks (advisory)
1. **Session upload staging retention & error visibility:** `createIntakeStagingStore` holds up to `20` files / `32 MiB` for the session without releasing entries after capture acknowledgment, form reset, or Canvas reload; `'staging_limit_reached'` is absent from `NEW_WORK_MESSAGE_CODES` in `canvas-server.mjs` (displaying `"Not attached."`), and filename collision suffixing deduplicates across all retained session entries rather than the active submission. Candidate follow-up: bind staged `attachmentId`s to submission `receiptId`s and release committed capture uploads on `acknowledge()`, scope collision suffixing per submission, and add `'staging_limit_reached'` to `NEW_WORK_MESSAGE_CODES`.
2. **GitHub issue list pagination, PR filtering, and `256 KiB` body cap:** `readOpenIssues` fetches one page (`per_page=30`) under a `256 KiB` cap and strips pull requests afterward, while `new-work.jsx` hides the manual `Issue reference` field when `state === 'ok'`. On repos with >=30 recently updated PRs or large issue bodies, users can see an empty list or misclassified `unreachable` response with no manual `#<num>` input. Candidate follow-up: keep a compact manual single-issue input accessible even when `state === 'ok'`, return a `truncated` signal, raise `maxResponseBytes` (or tune `per_page`), and distinguish response-size limit errors from `unreachable`.

#### Minor follow-up risks (advisory)
1. **Tight `358,400` B combined gzip headroom (`358,279` B used; `121` B remaining):** Apple/BSD `gzip` vs GNU `gzip` on CI can diverge by a few hundred bytes, and sibling UI work (`107-canvas-visual-epic-builder`) has virtually no remaining bundle margin. Candidate follow-up: audit the esbuild metafile or recalibrate the budget and gate CI on deterministic `zlib.gzipSync`.
2. **Auth-transition UX polish in `new-work.jsx`:** After `credential_rejected` or `cancelled`, re-signing into the same `@login` does not auto-reload `GitHub issue` until `Refresh` is clicked; signing out after viewing a private repo leaves private issue rows in React state under an anonymous badge. Candidate follow-up: track a monotonic sign-in generation for auto-reload on fresh sign-in and clear authenticated issue/comment state on sign-out.
3. **Image MIME normalization in `use-canvas-data.js`:** `uploadNewWorkAttachment` normalizes browser `File.type` for allowed text extensions (`NW_TXT_EXT`) but sends raw `file.type` for allowed image extensions (`NW_IMG`), risking `415` on hosts reporting `image/jpg` or `application/octet-stream`. Candidate follow-up: canonicalize `Content-Type` for allowed image extensions and rely on server-side magic-byte validation (`422 signature_mismatch`).

#### Process suggestions (advisory)
1. When modifying a shared module under `src/extensions/dude/lib/` or `src/skills/dude-engine/lib/` (as `T003` did in `a2ui.mjs`), include every direct consumer's test suite (`needs-you.test.mjs`) in that same task's acceptance commands to avoid deferring regressions into a later task.
2. Capture a dedicated follow-up idea for `a2uiComponentSchema` in `NEEDS_YOU_PARAMETERS` (`src/extensions/dude/lib/needs-you.mjs`), which lists only `id` and `component` and caused Gemini's tool-call layer to strip A2UI component fields during this session.
