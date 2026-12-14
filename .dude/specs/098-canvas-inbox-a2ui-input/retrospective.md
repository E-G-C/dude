# Retrospective: Inbox Structured Input (A2UI)

## 2026-12-14T19:58:59Z — Ship completion

- **Target:** `.dude/specs/098-canvas-inbox-a2ui-input/spec.md` (owner: `.dude/ideas/098-canvas-inbox-a2ui-input.md`; tasks `T001@9801a2c4`, `T002@9802b3d5`, `T003@9803c4e6`)
- **Dispatch outcome:** `completed`

### Advisory Observations

**Strengths**
- Clean all-internal reusable SDK boundary (`src/extensions/dude/lib/a2ui.mjs` pure zero-Node-builtin ESM shared across Node and esbuild; `src/extensions/dude/frontend/a2ui/{catalog,surface}.jsx` zero Inbox imports, zero new npm packages, verified standalone with custom component/function extensions under `SC-004`).
- Independent `Code Reviewer`, `Reviewer`, and `Tester` gates caught consequential security, accessibility, and contract defects before closure (ReDoS bypasses resolved via bounded linear-time Thompson NFA, read-only `dataModel` tampering, `Object.prototype` collisions, Markdown `<a>` link bypass via `allowLinks={false}`, mid-keystroke decimal truncation, button foreground contrast, `acknowledgment.source` schema deadlock, and a pre-existing Base UI `FloatingFocusManager` focus-steal flake in `browser.test.mjs`).
- Full pre-Work mockup approval loop and multi-theme/responsive/forced-colors Chromium matrix verified all 4 eligible classes, 13 functions, 8 themes + deficient-host fallback, `1440..180` + `200%` zoom, anti-vibe rules, and offline CSP safety.

**Major follow-up candidates (advisory only)**
1. **Explicit A2UI tool-schema properties & authoring example (`src/extensions/dude/lib/needs-you.mjs`, `src/skills/dude-work-intake/SKILL.md`):** `NEEDS_YOU_PARAMETERS` removed all `oneOf`/`anyOf`/`not` combinators, but `a2uiComponentSchema`, `dataModel`, and `updateDataModel` still use `additionalProperties: true` with minimal declared properties, and `SKILL.md` omits a concrete A2UI payload example. Declaring explicit flat component properties, adding a compact canonical example in `SKILL.md`, and running a live multi-model tool-call smoke check (Gemini, Claude, GPT) will harden agent authoring reliability.
2. **Simplify regex gating & reclaim gzip headroom (`src/extensions/dude/lib/a2ui.mjs`):** With `compileLinearRegex` already enforcing strict linear-time Thompson NFA execution, the retained ~385-line `isSafeRegexPattern` heuristic falsely rejects safe repeated-group patterns (such as Dude's slug regex `^[a-z0-9]+(-[a-z0-9]+)*$`), double-compiles the NFA on every check without caching, and contributed to `+25,721` B combined gzip growth (`347,790` B / `358,400` B ceiling, leaving `10,610` B headroom). Consolidating onto `compileLinearRegex` budgets plus a small bounded matcher cache will both stop false rejections and recover bundle headroom ahead of `099`, `102`, `103`, and `109`.

**Minor follow-up candidates (advisory only)**
1. **Unify `maxExpandedNodes` (`256`) in `parseA2uiSurface` (`lib/a2ui.mjs`):** Enforce expanded-tree bounds on server admission so diamond DAGs fail at `needs-you.mjs` instead of silently falling back in the browser, removing duplicate helpers from `surface.jsx` and `needs-you.jsx`.
2. **Unset `Slider` readout & first-touch commit (`frontend/a2ui/catalog.jsx`):** Show an explicit unset readout (`Not set`) when a `Slider` path is `undefined` and commit `node.min` on first interaction so selecting `min` works in one step and matches `dataModel`.
3. **Align `DateTimeInput` timezone-offset handling (`lib/a2ui.mjs`, `catalog.jsx`):** Reject timezone offsets on `DateTimeInput` `min`/`max` and values (matching native `datetime-local`), or normalize explicitly against a documented timezone cue.
4. **Closed-`Modal` validation cue (`catalog.jsx`, `needs-you.jsx`):** Surface `hasSubtreeErrors` on `Modal` trigger buttons (`data-a2ui-modal-has-error="true"`) and extend `focusFirstInvalid` so invalid controls inside closed modals guide keyboard focus cleanly.
5. **Wire `renderA2uiTextFallback` into unavailable tool returns (`lib/needs-you.mjs`):** Include `textFallback: renderA2uiTextFallback(parsedSurface)` on `unavailable` / `outside_input_available` tool results when `request.a2ui` is present so chat-only sessions receive deterministic numbered options automatically.
6. **Normalize omitted `CheckBox` initial state (`lib/a2ui.mjs`):** Treat `initial === undefined` as `false` in `inspectStructuredState` and `buildA2uiSummary` so toggling an uninitialized checkbox on and off on a `fact` request preserves note-only submission.

**Process suggestion (advisory only)**
- Generalize the recursive schema portability assertion across all registered Dude SDK tools to flag both `oneOf`/`anyOf`/`not` combinators and `type: 'object'` schemas missing explicit `properties`.
