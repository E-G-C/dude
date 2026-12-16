# Retrospective: Canvas Inbox Native Permission Form Fix

## 2026-12-15T23:16:36Z — Feature completion

- **Target:** `.dude/specs/113-canvas-inbox-permission-form/spec.md` (owner: `.dude/ideas/113-canvas-inbox-permission-form.md`)
- **Dispatch outcome:** `completed` (single Rubber Duck Retrospective dispatch run prior to user re-scope; preserved without rerunning per the single-dispatch rule)
- **Advisory observations:**
  - **Null-safe non-pending guard:** `src/extensions/dude/lib/needs-you.mjs` strips `fields.confirmation` to `null` once a permission request stops waiting; guarding read-only permission renders avoids runtime `TypeError` on settled History items.
  - **Major — Cross-compressor gzip headroom margin:** The initial layout pass left only `12` bytes of margin above `scripts/dude-canvas-ui/build.test.mjs`'s `> 10,000` B combined `gzip -9 -n` headroom floor (`348,388` / `358,400` B on macOS Apple BSD `gzip`), risking Linux CI GNU `gzip` failures. Recommended retiring the redundant ~385-line `isSafeRegexPattern` static heuristic in `src/extensions/dude/lib/a2ui.mjs` (already noted in Feature `098`'s retrospective) or recalibrating the floor. (Note: addressed during the re-scoped Phase 2 by retiring the redundant static heuristic in `a2ui.mjs`, raising combined macOS `gzip -9 -n` headroom to `10,663` B.)
  - **Regression & boundary discipline:** Focused Chromium regression coverage across themes, viewports, `200%` zoom, and `forced-colors`, paired with keeping native-only `permission` enforcement and asset pins aligned, prevented silent regressions.
