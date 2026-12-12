# Retrospective: Dude Canvas Redesign

## 2026-12-12T13:15:30Z — Ship completion

- **Target:** `.dude/ideas/089-dude-canvas-redesign.md` (`.dude/specs/089-dude-canvas-redesign/spec.md`)
- **Dispatch outcome:** `completed` (`dude-pack-rubber-duck-retrospective`, advisory only)

### What worked

- **Design gate and scope control:** Keeping Rounds 1–5 variants preserved, aligning the Phase 1 canonical mock strictly to 089's eight surfaces, splitting 12 follow-up ideas (`.dude/ideas/098-*.md`–`109-*.md`) cleanly out of scope, and gating `src/` edits behind `design_status: approved` kept scope clean and prevented dead affordances.
- **Clean runtime and security boundaries:** HTTP-boundary `progress.requests` joining (`joinLiveRequests`), baked theme tokens in `theme.js` with zero runtime pack reads, preserved `ReviewWorkspace`/`ui/review/*`, and bounded no-symlink UTF-8 checks on `/api/catalog/*` and `canvas-preferences.mjs` held up cleanly.
- **Review findings turned into regression checks:** Independent Reviewer rounds caught real defects (host status contrast, `Mark as unread` remount reversion, live SSE `/api/projection` sync, malformed `depends-on:` stage parity), and `T008` upgraded `assertT011CompiledBorders` to scan all of `styles.js` against Griffel's dropped shorthands.

### Advisory observations for follow-up

1. **Direct lifecycle `uncertain`/`sending` reconciliation gap (Major):** `kind: 'lifecycle'` records in `src/extensions/dude/lib/needs-you.mjs` have no owner acknowledgment/reconciliation path (`idleAction()` keeps blocking lifecycle actions, captures, and imports for the rest of the host session after any `uncertain` or uncorrelated `sending` outcome), `requestLifecycleAction()` can return `202 { status: 'sent' }` while `record.phase` is still `'sending'`, and `importActionReason()` / `IMPORT_MESSAGES` omit `lifecycleActions` / `lifecycle_unreconciled`. Consider adding explicit owner reconciliation and settling uncorrelated `'sending'` to `'uncertain'` on `session.idle` in a follow-up fix.
2. **`Captured` -> `Defined` active-view promotion on direct `Define` / `Ship` (Major):** `App` (`src/extensions/dude/frontend/app.jsx`) resolves `selectedRow` with strict `sameContext` (`ideaPath` + `specPath`) and keys `itemScope` on `[rootKey, ideaPath, specPath]`, so when direct `Define` or `Ship` promotes a `Captured` work item from `specPath: null` to a new `spec.md`, the open `FeatureView` unmounts with `"The selected source is unavailable"` until re-selected from Workbench. Consider promoting `specPath: null` selections for the exact same `ideaPath` while preserving strict `(ideaPath, specPath)` agreement in `currentOrientation`.
3. **Bundle gzip headroom before `098`–`109` (Minor):** `app.js` `gzip -9 -n` sits at `357,446` B (`954` B under `APP_GZIP_BUDGET_BYTES = 358_400`), and `shellVariables()` in `theme.js` sets 24 unused `--d-*` custom properties. Trimming unused custom properties reclaims immediate space; before building `098`–`109`, revisit the gzip budget, heavy Fluent dependencies, or chunking.
4. **Installed-host coverage of new routes (Minor):** `t012-installed-host.mjs` validated `SC-008` capture classification and existing Canvas workflows on the live Copilot CLI host, but did not yet invoke `POST /api/actions/lifecycle` or `/api/catalog/*` against the real CLI runtime.
5. **Unit-test mirror coupling across phased tasks (Suggestion):** `src/extensions/dude/projection.test.mjs:3569-3581` checks `.github/extensions/dude/` parity during server-only unit runs, causing friction when `.github/` sync is deferred to a later task. Include generated `.github/` targets in runtime-editing tasks or keep mirror parity centralized in `scripts/build-dev.test.mjs`.
