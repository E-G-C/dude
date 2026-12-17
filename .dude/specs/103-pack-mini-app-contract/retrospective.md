# Retrospective: Pack Mini-App Contract and Routing

## 2026-12-16T03:07:48Z — Ship completion

- Target: `.dude/ideas/103-pack-mini-app-contract.md` -> `.dude/specs/103-pack-mini-app-contract/spec.md`
- Dispatch outcome: `completed`

### Advisory Observations

- **What worked well:** Centralizing `app.json` v1 validation, single-pack route ownership, no-symlink directory hygiene, and server-side plain-text file-drop checks in `src/skills/dude-engine/lib/pack-app.mjs` avoided duplicated validation across `compose.mjs`, `lint.mjs`, and Canvas `pack-apps.mjs`, while keeping zero runtime reads of `packs/` and zero Canvas UI bundle churn (`1,242` passing tests across 15 suites, `20/20` `compose verify` `[OK]`, `0` `dude-lint` failures).
- **Major issues:** None observed.
- **Minor follow-ups (advisory):**
  1. `readPackAppAsset` (`src/extensions/dude/lib/pack-apps.mjs`) currently calls `validatePackAppDirectory` (hashing every file in the app directory) on every asset request; a lightweight per-request check of `profile.md` + `app.json` + `manifest.entry` would avoid repeated synchronous hashing on larger multi-asset apps.
  2. `validateEntryPath` and `validatePackAppDirectory` (`src/skills/dude-engine/lib/pack-app.mjs`) accept spaces and non-ASCII filenames that `readInstalledPackApps` percent-encodes in `framePath`, whereas `validateRequestedAssetPath` rejects `%`; tightening both to one shared safe ASCII segment grammar would align install, lint, discovery, and asset serving.
  3. `createPackAppClient` (`src/extensions/dude/lib/pack-app-bridge.mjs`) accepts any non-null `http(s)://` parent origin rather than restricting parent binding to loopback HTTP origins (`127.0.0.1`, `localhost`, `[::1]`) matching `pack-apps.mjs`.
- **Downstream handoff notes for Feature `104` (`canvas-pack-apps-launcher`):**
  1. Cache the frozen `init` envelope in `createPackAppClient` for late `onInit` subscribers (and register `pendingInvokes` before `postToParent`).
  2. Add `apps: ['App', '']` to `ITEM_KINDS` in `src/extensions/dude/frontend/settings.jsx` alongside full Chromium `browser.test.mjs` verification and plain-text-only file-drop copy alignment for Prose Polisher.
