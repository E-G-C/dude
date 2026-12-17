# Retrospective: Pack Mini-Apps

## 2026-12-17T01:26:54Z — Ship completion

- Target: `.dude/ideas/105-pack-mini-apps.md` -> `.dude/specs/105-pack-mini-apps/spec.md`
- Dispatch outcome: `completed`

### Advisory Observations

- **What worked well:** `105 T001` exercised the real shipped `packs/writing` pack (Prose Polisher) across Features `103` and `104` inside an authentic `build-release.mjs` zero-pack workspace without altering repository `.dude/metadata/profile.md`, `src/`, `packs/`, or asset pins. Isolating the Attempt 1 `T010` timeout with `pmset -g log` evidence (`Display is turned off` under `caffeinate -i`) avoided unnecessary code churn and passed all 5 verification checks under `caffeinate -di` (`105 T001` `1/1`, sequential `browser.test.mjs` `140/140`, build/pack/compose `249/249`, `compose verify` `20/20`, `dude-lint` `0` failures) plus independent Code Review (`0` findings).
- **Major follow-up (advisory):**
  1. `dude-lint` Check 12 (`.github/apps/` validation) was not exercised while real `packs/writing`'s Prose Polisher was installed, because `105 T001` runs `lint.mjs` only after `compose remove writing` and `compose.mjs verify --root .` short-circuits `writing` via `alreadyInstalled: true` when `.dude/metadata/profile.md` already lists `writing`. Adding an in-installed-state `lint.mjs` check in `105 T001` and making `cmdVerify` verify each catalog pack from an uninstalled temp state would close that gap.
- **Minor follow-ups & suggestions (advisory):**
  1. Update `.dude/memory/lessons.md` from `caffeinate -i` to `caffeinate -di` for long macOS sequential Chromium runs so display sleep cannot throttle `--headless=new` compositing.
  2. Add `'lib/pack-apps.mjs'` and `'lib/pack-app-bridge.mjs'` explicitly to `T011`'s `runtime` byte-parity list in `scripts/build-release.test.mjs`.
  3. Consider a bounded follow-up idea for a receipt-correlated, coordinator-owned non-destructive result-return channel so Dude replies can populate an open mini-app's output workspace without manual copy-paste from chat.
