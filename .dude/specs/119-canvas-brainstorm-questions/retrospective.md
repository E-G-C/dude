# Retrospective: Canvas Brainstorming Questions UI

## 2026-12-21T03:20:23Z — Ship completion

- **Target:** `.dude/specs/119-canvas-brainstorm-questions/spec.md` (`119-canvas-brainstorm-questions`, owner `.dude/ideas/119-canvas-brainstorm-questions.md`)
- **Dispatch outcome:** `completed` (`dude-pack-rubber-duck-retrospective`, advisory only)

### Observations

- **What worked:**
  - The Phase 1 offline mockup approval gate (`T000@c9a41e02`) surfaced Round 1 clutter before production UI code was written, leading to the cleaner Round 2 hairline layout (`design_status: approved`) with Round 1 preserved for comparison.
  - Strict authority and data boundaries held across layers: `parseBrainstormLedger` reuses `scanMarkdownVisibility` and `base.ideaBytes` with zero extra disk reads and unchanged `projection.contexts`, `needs-you.mjs` isolates user text strictly inside literal JSON payloads with zero direct file writes, and `Inbox` stays isolated from ledger questions.
  - Independent Code Reviewer caught real defects on Attempt 1 in both `T001` (nested Markdown sub-lists and same-indent `Options:` marker collisions) and `T002` (expanded `.dude-disclosure` CSS specificity and cross-item in-flight send draft clobber), which Attempt 2 resolved with regression tests.
  - Headless Chromium verification covered all 9 theme modes (including contrast-deficient host fallback), `forced-colors: active`, `1440`/`768`/`360`/`200%` zoom, WCAG 2.2 AA contrast, bit-identical asset builds, and all 5 `app.js` / 2 `app.css` integrity pins.
- **Major issues:** None observed.
- **Minor advisory observations (non-blocking follow-up candidates):**
  1. `FeatureView` unmounts on left-rail tab switches; converting `onItemView` in `src/extensions/dude/frontend/app.jsx` to accept a functional updater would remove the shadow `bqByItemRef` Map in `feature-view.jsx` for rapid unmount/remount-same-item loopback races, and `StatusCard` can also guard on `view.bq?.act?.phase === 'sending'`.
  2. `parseBrainstormLedger` could explicitly downgrade duplicate or out-of-range (`0` or `>= 1000`) question numbers to `state: 'fallback'` so React keys and `needs-you.mjs`'s unique `1..999` validation stay aligned on malformed hand-edited ledgers.
  3. Sending a brainstorm update while `fingerprint()` is `null` (stale or incomplete read) can leave `waitingReadback` visible; falling back to `ideaContentIdentity` or a refresh prompt avoids a sticky waiting badge.
  4. The inline comment above `APP_GZIP_BUDGET_BYTES` in `scripts/dude-canvas-ui/build.test.mjs:42-45` still notes Attempt 1's `408,985 B` (`2,663 B` headroom) instead of Attempt 2's `409,215 B` (`2,433 B` headroom), and line `991` could assert `>= 1_024` to enforce FR-015's cross-platform BSD/GNU gzip margin programmatically.
- **Process suggestions:**
  - Require visual captures and computed-style checks for both collapsed and expanded container states (such as `.dude-disclosure`), held-Promise interleaved navigation tests for async stateful UI components, and nested-indent/reserved-label parser edge cases on Attempt 1.
  - Inspect `esbuild` metafile size deltas per module/stylesheet before recalibrating `APP_GZIP_BUDGET_BYTES` on future Canvas UI features.
