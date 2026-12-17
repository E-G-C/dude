# Retrospective: Pack Apps Launcher UI

## 2026-12-17T00:21:35Z — Ship completion

- Target: `.dude/ideas/104-canvas-pack-apps-launcher.md` -> `.dude/specs/104-canvas-pack-apps-launcher/spec.md`
- Dispatch outcome: `completed`

### Advisory Observations

- **What worked well:** Canonical `exclude_apps?: true` kept existing profiles byte-identical while explicit `compose add-app` / `remove-app` transactions protected customized skills, agents, instructions, and prompts; runtime dynamic `import('/pack-app-bridge/bridge.mjs')` kept bridge validator bytes out of `app.js`; preserving Rounds 1-7 converged cleanly on the bounded `Installed` | `Available` toolbar and single-click `Available` install flow; and independent Code Review caught 4 genuine `T002` lifecycle bugs before final acceptance (`989` passing tests across 11 suites, `20/20` `compose verify` `[OK]`, `0` `dude-lint` failures).
- **Major follow-ups (advisory):**
  1. `Settings > Packs` (`src/extensions/dude/frontend/settings.jsx:1029-1041`) currently gates the `Install app` card action on local `data.packApps?.available`. In released (zero-local-`packs/`) workspaces where a remote pack was installed with `--no-apps` or had `remove-app` run (`exclude_apps: true`), Canvas does not surface `Install app` even though `POST /api/packs/action` (`add-app`) supports remote sources; checking `packs?.installed?.installed?.[selected.name]?.exclude_apps === true` would expose it.
  2. `AppsInspector` and `PackAppHost` (`src/extensions/dude/frontend/apps.jsx:203-209,250-254`) fall back to unguarded `data.packs.items` (which can be stale after leaving `Settings`) and `InstalledPackAppItem` omits `hasNonAppFiles`, which can cause contradictory pack-installed or removal classifications after external CLI edits or in zero-`packs/` tabs; exposing live `installedPacks` (`{ hasNonAppFiles }`) directly on `readPackApps` (`GET /api/pack-apps`) would make it the single live authority.
- **Minor follow-ups & suggestions (advisory):**
  1. Combined `app.js + app.css` deterministic `gzip -9 -n` headroom is `1,601` B under `358,400` B (`build.test.mjs:981` lowered to `> 1_000`); enabling `jsx: 'automatic'` in `scripts/dude-canvas-ui/build.mjs` (~4 KiB gzip savings) would restore `> 5,000` B headroom for cross-compressor margin and future Canvas work.
  2. Clear `packTarget` in `navigate` (`src/extensions/dude/frontend/app.jsx:555-566`) when leaving `settings` (and after consumption in `Settings`) so stale `View pack` targets do not replay on a later `Settings -> Packs` visit.
  3. Guard `AppsLauncher.activate` and `PackAppHost`'s removal-banner `Install app` button with `packActionReason(data, op)` for parity with `AppsInspector`.
  4. In `PreviewBody` (`settings.jsx:417-450`), derive `Source` from `preview.source` when `preview.source.custom === true` instead of falling back to `Default catalog` when opened from `Apps`.
  5. Add a persistent-tab cross-view browser scenario (`Settings > Packs` -> `Apps` -> external removal -> `Refresh` -> `Settings > Packs`) to catch cross-view stale-cache leaks early.
