# Implementation Plan: Dude Canvas Redesign

Spec: `.dude/specs/089-dude-canvas-redesign/spec.md`
Owner: `.dude/ideas/089-dude-canvas-redesign.md`

Rebuild Dude Canvas into the redesigned three-pane, multi-theme workspace defined in `spec.md` while keeping the single-bundle frontend architecture, strict core runtime projection allowlist, and zero new npm dependencies. Phase 1 aligns the canonical design mock strictly to 089's eight in-scope surfaces, passes independent review, and stops for explicit user approval (`design_status: approved`) before any product source edit starts. Phases 2 through 4 then extend per-user preferences, wire 067's shared stage/progress/classification and bounded Team/Memory catalog readers into the loopback Canvas server, add a closed direct lifecycle action bridge reusing the existing `session.send` guardrails, build the baked multi-theme and three-pane React frontend while preserving `ReviewWorkspace` unchanged, regenerate deterministic assets and `.github/extensions/dude/**` projections, and complete full automated browser verification before installed-host smoke.

The specification passed the definition gate before this plan was written: every requirement is technology-agnostic and testable, every criterion is measurable, and zero unresolved clarification markers remain. Design is `proposed`; this plan authorizes zero UI source changes until explicit approval of the Phase 1 canonical mock is recorded. This plan contains no active ObjectiveRegistry region.

## Technical Context

**Language/Version**: JavaScript (ES Modules, `@ts-check` JSDoc) and React 19 (`19.2.8`) JSX on Node.js `>=24`
**Primary Dependencies**: `react` (`19.2.8`), `react-dom` (`19.2.8`), `@fluentui/react-components` (`9.74.7`), `@fluentui/react-icons`, `marked` (`18.1.0`), and `esbuild` (`0.28.2`, maintainer dev build only under `scripts/dude-canvas-ui/`); zero new npm dependencies (pure deterministic inline SVG visuals; `obsidianmd/pele` stays split out; zero runtime dependency on optional Clearline or Strata packs)
**Storage**: Per-user `$COPILOT_HOME/extensions/dude/artifacts/canvas-preferences.json` (fallback `~/.copilot/extensions/dude/artifacts/canvas-preferences.json`), extended backward-compatibly from 085/072; read-only repository projections from `.dude/` and `.github/`; zero new repository state or second task board
**Testing**: `node --test` (`src/extensions/dude/*.test.mjs`, `scripts/dude-canvas-ui/{build,browser,t011-browser}.test.mjs`, `scripts/build-dev.test.mjs`), `scripts/dude-canvas-ui/t012-installed-host.mjs`, and `node .github/skills/dude-lint/lint.mjs .`
**Target Platform**: GitHub Copilot desktop app embedded iframe Canvas (macOS and Windows) backed by the local loopback HTTP server (`127.0.0.1`)
**Project Type**: Embedded desktop-app web extension (Node loopback HTTP server + single-file esbuild browser ESM bundle + separately served static Review runtime)
**Performance Goals**: Measure and report built `src/extensions/dude/ui/assets/app.js` raw and gzip byte delta against current baseline; zero initial-paint theme flash via server-injected `#dude-canvas-bootstrap`; bit-identical deterministic dual-build reproducibility
**Constraints**: Strict core runtime projection allowlist in `scripts/build-release.mjs` (`src/extensions/dude/extension.mjs`, `lib/**`, `lib/review/{browser,data,png}.mjs`, `ui/index.html`, `ui/assets/**`, `ui/review/{9 fixed files}` -> `.github/extensions/dude/**`), install-free and network-free for consumers, mandatory UI mockup approval gate (`design_status: approved`) before any `src/` UI edits, and complete automated browser verification (`DUDE_CANVAS_BROWSER_REQUIRED=1`) before human host smoke

## Chosen Structure

### 1. Design Gate & Canonical Mock Alignment (`.dude/specs/089-dude-canvas-redesign/design/`)

Before any `src/` edit begins:

- Copy preserved brainstorm artifacts from the session folder into `.dude/specs/089-dude-canvas-redesign/design/variants/`:
  - `round-1-zoob/`, `round-2-zoob/`, `round-3-fresh/`, `round-4-three-pane/`, and `round-5-revisions/` (preserving `rev0` through `rev8`, theme JSONs, screenshots, research reports, audit/review records, and data snapshots).
- Author the 089-scoped canonical mock at `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` starting from Round 5 rev8 and removing all seven split-out future prototypes (`A2UI` active controls, `Apps` rail section and Prose Polisher, Lightweight Epic / `depends-on:` write-back authoring, 4-mode Rich New Work intake, Pele Mermaid engine, interactive Play/Pause & multi-snapshot Review, and `Peers` A2A rail section & pairing wizard), keeping Workbench v2 comparison clearly excluded from product chrome.
- Verify Functional Realism (every actionable element maps to a buildable 089 capability), WCAG 2.2 AA contrast across all themes/modes, 1440/768/420/`<620px`/200% reflow, anti-vibe rules, and explicit disclosure of departures `D1`–`D9` from `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`.
- Run independent Reviewer acceptance and stop for explicit user approval (`design_status: approved`, recorded `approved_direction`, Revision Log entry, and coordinator log event) before touching any `src/` file.

### 2. Extended Per-User Appearance Preferences (`src/extensions/dude/lib/canvas-preferences.mjs`, `src/extensions/dude/lib/canvas-server.mjs`)

Extend `canvas-preferences.json` backward-compatibly while keeping atomic sibling-temp-file renames, serialized in-process saves, strict schema validation, and non-destructive `preference_unreadable` error handling:

```text
CanvasPreferences = {
  followAppTheme: boolean,                // default: false
  checkForUpdatesOnSessionStart: boolean, // default: true
  theme: 'clearline' | 'dude' | 'strata', // default: 'clearline'
  mode: 'light' | 'dark' | 'system',      // default: 'light'
  density: 'comfortable' | 'compact',     // default: 'comfortable'
  textScale: 13 | 14 | 15 | 16,           // default: 14
  fontSource: 'system' | 'theme',         // default: 'system'
}
```

- `parseStored()` accepts three valid stored shapes: the legacy 1-key `{followAppTheme}` document, the 085/072 2-key `{followAppTheme, checkForUpdatesOnSessionStart}` document, and the complete 7-key 089 document, filling omitted newer keys with defaults on read without mutating disk on read. Any unknown key, wrong type, array, or malformed JSON still returns `preference_unreadable` without silent repair.
- `parseCanvasPreferencePatch()` accepts one known key with its validated scalar value (allowing single-control instant saves without race resets).
- `GET /` injects the full validated appearance bootstrap (or `{ preferenceError: 'preference_unreadable' }`) into `#dude-canvas-bootstrap` so initial document paint renders Clearline light or the user's saved theme with zero flash.

### 3. Read-Only Projection, 067 Transfer & Catalog Readers (`src/extensions/dude/lib/projection.mjs`, `src/extensions/dude/lib/project-artifacts.mjs`, `src/extensions/dude/lib/canvas-server.mjs`)

Wire 067's shared engine logic directly into Canvas projections and add bounded read-only catalog readers:

- **067 Stage, Classification, and Progress Report:** Reuse `readWorkClassification` from `src/skills/dude-engine/lib/feature.mjs` and `workStage` / `workProgress` from `src/skills/dude-engine/lib/work-progress.mjs` inside `src/extensions/dude/lib/projection.mjs`:
  - Expose `workIntent`, `workDomain`, and `classificationWords` on every work-index item and selected-record context (empty array when unrecorded, unrecognized, or unreadable).
  - Expose `stage` (`Captured`, `Defined`, `In progress`, `Blocked`, `Completed`, `Closed`, or `null` when unavailable) identically on `GET /api/work-index` items and `GET /api/projection` / `POST /api/refresh` details, replacing legacy labels (`Idea`, `Verified`, `Completed without a package`).
  - Expose `design` (`null` or `{ status: 'exploring' | 'proposed' | 'approved' | 'unrecognized' | 'unavailable', reason, source }`) from spec frontmatter bytes already read.
  - Join the assembled `progress` report with the live Needs-You/Inbox provider `read()` at the `canvas-server.mjs` response boundary (`GET /api/projection` and `POST /api/refresh`), never caching live request state into the disk projection. When no provider is joined or coverage is partial/unavailable, `progress.requests` reports that state and reason explicitly.
- **Workbench Grouping & Feature Tab Data:**
  - Expose declared `depends-on:` prerequisite slugs from ledger frontmatter (`feature.mjs`) and lane-agnostic Epic metadata (094 Lightweight shared-outcome target features with declared prerequisites, plus Beads epic type/parent links when tracked work is authoritative; zero new Epic schema).
  - Expose full canonical task entries (durable key, phase heading, `[P]` flag, `deps:`, `blocked-by:`, body lines, and recorded evidence notes) in the selected projection for the `Tasks` Kanban `Board`, `Checklist`, and `Flow` views. Tracked tasks retain `phase: null` with zero Markdown backfill.
  - Add bounded safe read-only excerpts of `spec.md` and `plan.md` (capped byte reads through `resolveMutationPath` with no-symlink enforcement) for the `Spec & Plan` tab.
- **Read-Only Team & Memory Catalog Endpoints:**
  - Add three read-only endpoints in `canvas-server.mjs`, reusing the strict no-symlink, UTF-8, bounded-count, and bounded-byte traversal pattern from `src/extensions/dude/lib/project-artifacts.mjs`:
    - `GET /api/catalog/specialists`: lists installed `.github/agents/*.agent.md` metadata (name, description, tier/namespace, scope summary, coordination boundaries; never live assignment).
    - `GET /api/catalog/skills`: lists installed `.github/skills/*/SKILL.md` metadata (name, description, tier/namespace, file list).
    - `GET /api/catalog/memory`: lists `.dude/memory/*.md` entries with content digest (`sha256`), bounded markdown body, and entry count.
  - Keep all existing shipped routes (`/api/packs`, `/api/packs/sources`, `/api/packs/action`, `/api/updates`, `/api/updates/action`, `/api/github-session`, `/api/imports/request`, `/api/needs-you*`, `/api/about`, `/api/freshness`, `/api/viewport`) unchanged in behavior. If detailed schema tables expand during implementation, capture them in a companion `contracts/api.md` under `.dude/specs/089-dude-canvas-redesign/`.

### 4. Bounded Direct Lifecycle Session-Action Bridge (`src/extensions/dude/lib/needs-you.mjs`, `src/extensions/dude/lib/canvas-server.mjs`)

Extend the existing joined-session provider (`needs-you.mjs`) with a single closed lifecycle action method backing `POST /api/actions/lifecycle`:

- **Closed Action Allowlist (8 Actions):** `define`, `ship`, `work`, `flag`, `reopen`, `brainstorm`, `track`, `memory-update`. Any unrecognized action name, raw command string, or unexpected field fails with `400`.
- **Target & Confirmation Validation:**
  - Lifecycle actions (`define`, `ship`, `work`, `flag`, `reopen`, `brainstorm`, `track`) validate an exact workspace-relative direct `ideaPath` (`.dude/ideas/<NNN>-<slug>.md`) or `specPath` (`.dude/specs/<NNN>-<slug>/spec.md`) against current inventory; `memory-update` validates an exact regular file under `.dude/memory/` (`guardrails.md`, `decisions.md`, `lessons.md`, `context.md`) plus a bounded plain-text requested change.
  - Consequential actions (`ship`, `reopen`, `track`, `memory-update`) require explicit `confirmed: true` in the request payload (set only by the UI confirmation dialog).
- **Security & Session Guards:** Reuse `canvas-server.mjs`'s Host/Origin/CSRF enforcement and `needs-you.mjs`'s exact `idleEventId`, `waiters()`, `sendExclusion()` (pending capture/import/action exclusion), `pendingInput()`, bounded timeout, and `reconcileSend()` guards used by `captureIdea` and `requestImport`. Serialize user-provided text (such as flag reason or memory note) strictly inside a literal JSON payload with explicit instructions that it is literal user data, never tool or routing instructions.
- **Structured Response Contract:** Return `{ status, receiptId, action, target, promptSummary, applied: false }` where `status` is `'sent' | 'blocked_by_pending' | 'busy' | 'unavailable' | 'uncertain'`. Never report `applied: true` on send; Canvas confirms state transitions only on subsequent canonical projection reread and never replays an `'uncertain'` send automatically.

### 5. Baked Multi-Theme & Full Host-Theme System (`src/extensions/dude/frontend/theme.js`, `src/extensions/dude/frontend/styles.js`)

- Bake validated light and dark token maps for `Clearline` (default light), `Dude`, and `Strata` directly into `src/extensions/dude/frontend/theme.js` as frozen JS constants (zero runtime fetches or `.github/skills/dude-pack-*` reads).
- Extend 085's host-theme adapter so `followAppTheme: true` maps full host colors, light/dark tone, font families, and text scales onto both Fluent v9 theme tokens and shell CSS variables while enforcing WCAG 2.2 AA contrast floors (4.5:1 text, 3:1 essential interactive strokes and focus rings, muted-text interactive borders, tone-matched semantic warnings/errors) and falling back cleanly per missing token.
- Apply `fontSource: 'system'` as default, `comfortable` (14px text, 32px controls) and `compact` (13px text, 28px controls) density tokens, `textScale` (`13`–`16`), and strict anti-vibe styling rules in `styles.js` (1px rules, plane-change elevation, 0 gradients, 0 backdrop blur, 0 decorative pane/row shadows, 0 uppercase prose transforms, 0 emoji).

### 6. Redesigned Three-Pane Frontend (`src/extensions/dude/frontend/`)

Keep `src/extensions/dude/frontend/app.jsx` as the single esbuild entry point so `scripts/dude-canvas-ui/build.mjs` emits only `app.js` and `app.js.LEGAL.txt` without changing the runtime file allowlist:

- **`app.jsx` & `use-canvas-data.js`:** Three-pane GHCapp shell with collapsible `Work` and `Team & knowledge` left-rail sections, center active workspace, contextual right pane (record provenance/links or actual-size Appearance live preview; never stale Recent activity beside New work or Settings), modal drawer below 1080px with Escape dismissal and focus return, persistent top bar (`Find work`, `Inbox` chip, `+ New work`, `Refresh`), single `Working on` record with context-preserving return (scope, scroll, focused row), and preference bootstrap/refocus sync.
- **`workbench.jsx` (new):** Chronological numbered work list keyed by `ideaPath`, grouping selectors (`Stage`, `Workstreams / Dependencies`, `Domain & Kind`, `Lane & Authority`, `Epics`), `List`/`Board`/`Map` views, 067 quiet classification words (`Fix · Code`) and shared stage, compact row layout below 620px list width, and accessible row names.
- **`feature-view.jsx` (new):** Single-active clickable Lifecycle Timeline, unified `Status & Next step` card, five sub-tabs (`Overview`, `Tasks` with 4-column read-only Kanban `Board` + `Checklist` + `Flow`, `Spec & Plan`, `Design`, `Activity`), exact 067 progress report rendering, and direct lifecycle action controls with confirmation dialogs and collapsed session-prompt disclosures.
- **`diagrams.jsx` (new):** Pure deterministic inline SVG components (zero third-party diagram packages) for Lifecycle Timeline, interactive Task/Phase Flow DAG, Shared-Outcome/Ship Prerequisite Graph, Contextual Process Loops, hatched Segmented Progress Bars, and collapsible Team Coordination Map, each exposing semantic ARIA text equivalents and shape/pattern cues.
- **`needs-you.jsx`:** Email-client `Inbox` (bold unread vs regular read state, `All`/`Unread`/`Blocking`/`History` filters, all 6 request classes and 10 receipt outcomes, Why/What blocks and 4-box stepper removed, reserved response layout space for future structured controls with optional free-text note disclosure, explicit partial/unavailable coverage) and 067 base capture form (one description field, `Submit`/`Save`/`Cancel`, zero classification prompts, plain-language failure ordering without internal jargon, `Save as work item` deferral notice).
- **`team-catalog.jsx` (new):** Searchable read-only `Specialists` (paired with collapsible Team Coordination Map), `Skills`, and `Memory` (with bounded `Save memory update` direct action) views integrating shipped `Packs`, `Sources`, `Accounts`, `Updates`, and `Artifact Import` (`pack-sources.jsx`, `accounts.jsx`, `bundle-upgrade.jsx`, `artifact-import.jsx`).
- **`settings.jsx`:** Appearance controls (`Follow GitHub app theme`, Theme, Mode, Density, Text size, Font source) driving the right-pane actual-size live preview, plus preserved `Packs`, `Updates`, `Accounts`, and `About` (`about.jsx`).
- **`review.jsx`:** Preserve `ReviewWorkspace` unchanged in chrome and behavior—top identity bar with `Source` popover, action bar (`Save markup`, `Comments`, `Notes and more`, `Send annotations`, separated `Approve`), floating draggable/repositionable 7-tool toolbar, right-side `Comments and geometry` `OverlayDrawer`, sealed feedback history, truthful host tone independent of selected theme, and stale-evidence rules (`src/extensions/dude/ui/review/*` untouched).

### 7. Build, Generated Projections, Docs & Full Verification

- Build `src/extensions/dude/ui/assets/app.js` and `app.js.LEGAL.txt` twice with `node scripts/dude-canvas-ui/build.mjs`, verifying bit-identical output and recording raw and gzip byte sizes vs baseline.
- Run `node scripts/build-dev.mjs` to sync `.github/extensions/dude/**` from `src/extensions/dude/**`, confirming zero allowlist drift via `scripts/build-dev.test.mjs`.
- Update bundle hash/size pins in `scripts/build-dev.test.mjs`, `scripts/dude-canvas-ui/build.test.mjs`, `scripts/dude-canvas-ui/browser.test.mjs`, `scripts/dude-canvas-ui/t011-browser.test.mjs`, and `scripts/dude-canvas-ui/t012-installed-host.mjs`.
- Update `docs/commands.md` covering the redesigned workspace, themes, Workbench grouping, 067 wording/classification/stage/progress presentation, direct lifecycle actions, email-client `Inbox`, and updated Canvas maintainer acceptance checks.
- Run complete automated server tests, browser verification (`DUDE_CANVAS_BROWSER_REQUIRED=1` covering 1440/768/420, `<620px` list, 200% zoom, all themes/modes, forced colors, keyboard/focus, 067 capture & classification, direct lifecycle actions, Inbox outcomes, and Review parity), build checks, and `dude-lint` before executing `scripts/dude-canvas-ui/t012-installed-host.mjs` and requesting host-only observation.

## Guardrail Checks

| Guardrail | How this plan complies |
| --- | --- |
| UI mockup approval is mandatory | Phase 1 (`T001`) aligns `design/dude-canvas-redesign.html` strictly to 089 scope, preserves Rounds 1–5 variants untouched, passes independent review, and stops for explicit user approval (`design_status: approved`) before `T002`–`T008` touch any `src/` file. |
| Canvas continuity | `spec.md` documents all nine departures (`D1`–`D9`) against `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html` for explicit approval at the `T001` gate while retaining all 13 shipped capabilities (including floating-toolbar Review, Packs, Sources, Accounts, Updates, Artifact Import, and 057/067 capture/response semantics). |
| Canvas work-list presentation | Work lists keep zero-padded lifecycle numbers in capture chronology alongside title, stage, and progress (including compact `<620px` rows), keyed by `ideaPath`, never implying priority or execution order. |
| Core stays runtime-independent of optional packs | Clearline, Dude, and Strata palettes are baked into `src/extensions/dude/frontend/theme.js` as validated constants; core never reads `.github/skills/dude-pack-*` at build or runtime. |
| No dead affordances / Functional Realism | Phase 1 removes all seven split-out prototypes and Workbench v2 editing from the canonical mock so every visible control maps to a real 089 route or local behavior. |
| Keep it simple (YAGNI) | Zero new npm packages (pure inline SVG diagrams instead of Pele), zero new Epic schema, zero second task board, and one closed direct-action endpoint reusing existing `needs-you.mjs` session guards. |
| Deterministic scripts | Theme tokens, stage/progress calculation (`work-progress.mjs`), SVG diagram layout, preference validation, bundle build, and projection sync are deterministic code. |
| Beads authority | Tracked work takes stage strictly from tracked states and reports phases as `not exposed` with zero Markdown backfill; Canvas never mutates task state directly. |
| UI verification handoff | Complete automated browser suites (`browser.test.mjs`, `t011-browser.test.mjs`) execute all user-observable checks (click flows, focus/keyboard, contrast, geometry, screenshots, error transitions) before installed-host smoke (`t012-installed-host.mjs`). |
| Draw on established knowledge | Grounded explicitly in GitHub Desktop/GHCapp three-pane flat layout, VS Code webview theming and per-user settings, GitHub Issues + Gmail silent classification, and email-client Inbox triage. |

## Phases

1. **Phase 1 — Design Alignment, Independent Review & Explicit Approval Gate (`T001`):** Preserve Rounds 1–5 variants under `design/variants/`, align `design/dude-canvas-redesign.html` strictly to 089's eight in-scope surfaces, pass independent review, and obtain explicit user approval (`design_status: approved`) of the exact mock and departures `D1`–`D9` with zero `src/` edits.
2. **Phase 2 — Foundational Server Contracts (`T002`–`T004`):** Extend per-user preferences and zero-flash bootstrap (`T002`), wire 067 projection/progress/grouping and read-only Specialists/Skills/Memory catalog routes (`T003`), and add the closed direct lifecycle session-action endpoint (`T004`), each verified with isolated server and unit tests.
3. **Phase 3 — Core Redesign UI (`T005`–`T007`):** Implement baked multi-theme + full GitHub-app theming and the three-pane GHCapp shell with `<1080px` drawer and Appearance live preview (`T005`), build Workbench grouping, five-tab Feature workspace with in-feature Kanban board, six inline SVG visuals, and direct lifecycle controls (`T006`), and build email-client `Inbox`, 067 base capture, Team/Memory/Maintenance catalogs, and exact preserved `ReviewWorkspace` integration (`T007`).
4. **Phase 4 — Build, Projections, Automated Browser Acceptance, Docs & Host Smoke (`T008`):** Rebuild deterministic `app.js` and legal notice, sync `.github/extensions/dude/**` projections, update hash pins and `docs/commands.md`, pass full automated server/browser/build/lint suites, and complete installed-host validation (`t012-installed-host.mjs`) and final independent review.
