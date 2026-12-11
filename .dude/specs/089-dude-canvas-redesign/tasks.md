<!-- audit log: .dude/ideas/089-dude-canvas-redesign.md#coordinator-log -->
# Tasks: Dude Canvas Redesign

Eight serial open task units deliver Phase 1 design alignment and explicit user approval, Phase 2 server contracts, Phase 3 redesigned Canvas UI, and Phase 4 deterministic build, projection sync, docs, automated browser acceptance, and installed-host smoke. All implementation units (`T002`–`T008`) depend on `T001` so zero product source files change before explicit user approval (`design_status: approved`) of the aligned canonical mock and departures `D1`–`D9`. The coordinator owns task glyphs, board rendering, lint execution, and task closure.

## Phase 1: Design Alignment, Independent Review & Explicit Approval Gate

- [ ] T001@8901a4c2 [US7] Copy preserved brainstorm Rounds 1–5 variants into `.dude/specs/089-dude-canvas-redesign/design/variants/`, align the canonical mock at `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` strictly to 089's eight in-scope surfaces with zero split-out or dead affordances, pass independent review, and stop for explicit user approval (`design_status: approved`) of both the exact mock and departures `D1`–`D9` from 052's baseline before any product UI source change.

    Traces US7: FR-019, FR-029, FR-030; VSC-001 through VSC-006; SC-008. Implements Plan Chosen Structure 1 and Phase 1.

    Exact writer paths:
    - `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`
    - `.dude/specs/089-dude-canvas-redesign/design/variants/**` (read-only preserved copies of Rounds 1–4 and Round 5 rev0–rev8, themes, screenshots, research, and review records)
    - `.dude/specs/089-dude-canvas-redesign/design/screenshots/**`
    - `.dude/specs/089-dude-canvas-redesign/spec.md` (status transition to `design_status: approved`, `approved_direction`, and Revision Log entry only after explicit user approval)

    Acceptance commands:
    1. Run automated mock verification over `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` across Clearline, Dude, Strata, and GitHub-app light/dark at 1440x900, 768x900, 420x800, `<620px` list width, and 200% zoom, verifying 0 overflow, 0 clipping, 0 targets `<24px`, 0 WCAG 2.2 AA contrast failures, 0 anti-vibe violations, 0 console errors, and 0 split-out or dead controls.
    2. Compute and record the exact byte length and SHA-256 of `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`.
    3. Obtain independent Reviewer acceptance and record explicit user approval of both that exact mock and departures `D1`–`D9` before opening `T002`.
    4. Run `node .github/skills/dude-lint/lint.mjs .` with 0 failures.

    Scope: touch zero files under `src/`, `.github/`, `scripts/`, or `docs/`.

## Phase 2: Foundational Server Contracts

- [ ] T002@8902b5d3 [US5] Extend per-user appearance preferences in `canvas-preferences.mjs` and `/api/canvas-preferences` plus `GET /` `#dude-canvas-bootstrap` in `canvas-server.mjs` for Clearline, Dude, and Strata themes, light/dark/system mode, Comfortable/Compact density, text scale, font source, and full GitHub-app theme follow with backward compatibility and server tests.
    deps: T001@8901a4c2

    Traces US5: FR-005, FR-006, FR-008, FR-009; SC-005. Implements Plan Chosen Structure 2.

    Exact writer paths:
    - `src/extensions/dude/lib/canvas-preferences.mjs`
    - `src/extensions/dude/lib/canvas-server.mjs`
    - `src/extensions/dude/canvas-server.test.mjs`

    Acceptance commands:
    1. `node --test src/extensions/dude/canvas-server.test.mjs` (covering absent defaults, legacy 1-key and 2-key reads without disk writes, full 7-key atomic patch saves, malformed/unreadable `preference_unreadable` refusal without silent repair, and zero-flash `#dude-canvas-bootstrap` injection).
    2. `node .github/skills/dude-lint/lint.mjs .` with 0 failures.

    Scope: server preference persistence and bootstrap only; no frontend bundle edits or projection regeneration yet.

- [ ] T003@8903c6e4 [US1] Extend read-only projections and server routes in `projection.mjs`, `project-artifacts.mjs`, and `canvas-server.mjs` to expose 067's shared classification, stage, and assembled progress report joined with live request coverage, declared `depends-on:` and lane-agnostic Epic metadata, canonical task details and bounded spec/plan excerpts, and read-only Specialists, Skills, and Memory catalog endpoints with unit and server tests.
    deps: T002@8902b5d3

    Traces US1, US2, US6: FR-010 through FR-014, FR-016, FR-017, FR-026, FR-027; SC-001, SC-002, SC-007. Implements Plan Chosen Structure 3.

    Exact writer paths:
    - `src/extensions/dude/lib/projection.mjs`
    - `src/extensions/dude/lib/project-artifacts.mjs`
    - `src/extensions/dude/lib/canvas-server.mjs`
    - `src/extensions/dude/projection.test.mjs`
    - `src/extensions/dude/work-index.test.mjs`
    - `src/extensions/dude/canvas-server.test.mjs`

    Acceptance commands:
    1. `node --test src/extensions/dude/projection.test.mjs`
    2. `node --test src/extensions/dude/work-index.test.mjs`
    3. `node --test src/extensions/dude/canvas-server.test.mjs` (covering identical 067 stage across work-index and projection, quiet `classificationWords` + normalized tokens, tracked `phase: null` / `not-exposed` without Markdown backfill, partial/unavailable request coverage on `progress.requests`, duplicate lifecycle numbers keyed by `ideaPath`, `depends-on:` / lane-agnostic Epic metadata, bounded spec/plan excerpts, and safe no-symlink `/api/catalog/{specialists,skills,memory}` routes).
    4. `node .github/skills/dude-lint/lint.mjs .` with 0 failures.

    Scope: read-only server projection and catalog endpoints; never mutate `.dude/` or `.github/` files and never cache live request feed state inside disk projections.

- [ ] T004@8904d7f5 [US4] Add the closed, validated direct lifecycle session-action endpoint (`POST /api/actions/lifecycle`) in `needs-you.mjs` and `canvas-server.mjs` for the eight bounded intents (`define`, `ship`, `work`, `flag`, `reopen`, `brainstorm`, `track`, `memory-update`) reusing existing `session.send`, Host/Origin/CSRF, idle/queue/pending-waiter, and uncertain-delivery guards, with isolated server and provider tests.
    deps: T003@8903c6e4

    Traces US4: FR-020, FR-021, FR-022; SC-003. Implements Plan Chosen Structure 4.

    Exact writer paths:
    - `src/extensions/dude/lib/needs-you.mjs`
    - `src/extensions/dude/lib/canvas-server.mjs`
    - `src/extensions/dude/needs-you.test.mjs`
    - `src/extensions/dude/canvas-server.test.mjs`

    Acceptance commands:
    1. `node --test src/extensions/dude/needs-you.test.mjs`
    2. `node --test src/extensions/dude/canvas-server.test.mjs` (covering all 8 allowed actions, `400` rejection of arbitrary commands/unknown actions/unsafe paths/unconfirmed consequential actions, pending-request/active-import/busy/offline guards, uncertain-delivery non-replay, and `applied: false` prior to canonical reread).
    3. `node .github/skills/dude-lint/lint.mjs .` with 0 failures.

    Scope: keep `POST /api/needs-you/capture` and existing Inbox/Review/Import contracts backward-compatible; serialize user notes strictly as literal JSON data.

## Phase 3: Core Redesign UI

- [ ] T005@8905e8a6 [Shared] Implement the baked multi-theme token system (`Clearline`, `Dude`, `Strata`, full GitHub-app theme follow with WCAG 2.2 AA contrast guardrails, system/host font default, `Comfortable`/`Compact` density, and strict anti-vibe rules) and the redesigned three-pane GHCapp shell (`Work` and `Team & knowledge` collapsible rail, `<1080px` modal drawer, persistent top bar, `Find work`, and `Settings` Appearance with right-pane actual-size live preview).
    deps: T004@8904d7f5

    Traces US1, US5: FR-001 through FR-009, FR-019; VSC-001 through VSC-004; SC-005. Implements Plan Chosen Structure 5 and shell/Settings parts of 6.

    Exact writer paths:
    - `src/extensions/dude/frontend/theme.js`
    - `src/extensions/dude/frontend/styles.js`
    - `src/extensions/dude/frontend/app.jsx`
    - `src/extensions/dude/frontend/settings.jsx`
    - `src/extensions/dude/frontend/use-canvas-data.js`

    Acceptance commands:
    1. `node scripts/dude-canvas-ui/build.mjs` succeeds cleanly with zero warnings or missing license entries.
    2. Verify zero runtime references to `.github/skills/dude-pack-*` and zero gradients, backdrop-filter, decorative pane/row shadows, or emoji in `src/extensions/dude/frontend/`.
    3. `node --test scripts/dude-canvas-ui/build.test.mjs` (or targeted syntax/bundle smoke ahead of final pin update in `T008`).

    Scope: keep `src/extensions/dude/frontend/app.jsx` as the single bundle entry point and preserve all existing Settings destinations (`Packs`, `Updates`, `Accounts`, `About`) beside `Appearance`.

- [ ] T006@8906f9b7 [US2] Implement Workbench logical grouping (`Stage`, `Workstreams / Dependencies`, `Domain & Kind`, `Lane & Authority`, `Epics`; `List`/`Board`/`Map`), 067 quiet classification, shared stage, and assembled progress report presentation, the five-tab Feature workspace (`Overview`, `Tasks` 4-column read-only Kanban `Board` + `Checklist` + `Flow`, `Spec & Plan`, `Design`, `Activity`), six accessible pure inline SVG visual diagrams, and direct lifecycle action controls with confirmation dialogs and collapsed session-prompt disclosures.
    deps: T005@8905e8a6

    Traces US1, US2, US4: FR-010 through FR-014, FR-016 through FR-022, FR-025, FR-026; VSC-001 through VSC-006; SC-001, SC-002, SC-003. Implements Plan Chosen Structure 6 (`workbench.jsx`, `feature-view.jsx`, `diagrams.jsx`).

    Exact writer paths:
    - `src/extensions/dude/frontend/workbench.jsx` (new)
    - `src/extensions/dude/frontend/feature-view.jsx` (new)
    - `src/extensions/dude/frontend/diagrams.jsx` (new)
    - `src/extensions/dude/frontend/app.jsx`
    - `src/extensions/dude/frontend/styles.js`
    - `src/extensions/dude/frontend/use-canvas-data.js`

    Acceptance commands:
    1. `node scripts/dude-canvas-ui/build.mjs` succeeds cleanly with zero added npm dependencies.
    2. Verify via automated browser checks that Workbench grouping, `<620px` compact rows, 5-tab Feature layout, 4-column Kanban `Board`, all 6 inline SVG diagrams (with text equivalents and non-color hatch/shape cues), 067 quiet classification/stage/progress truth, and direct lifecycle actions match `spec.md` and the approved canonical mock.

    Scope: read-only task board only (no task-state mutation controls); exclude all split-out future features and Workbench v2 editing.

- [ ] T007@8907a1c8 [US3] Implement email-client `Inbox` (bold unread vs regular read items, `All`/`Unread`/`Blocking`/`History`, all 6 request classes and 10 receipt outcomes, Why/What and 4-box stepper removed, reserved response space for future structured controls with optional note disclosure, 067 base capture without classification prompts), searchable read-only `Specialists`/`Skills`/`Memory` catalogs integrated with shipped `Packs`/`Sources`/`Accounts`/`Updates`/`Artifact Import`, and verify exact preserved `ReviewWorkspace` floating 7-tool toolbar and right-side overlay drawer integration.
    deps: T006@8906f9b7

    Traces US3, US6: FR-010, FR-014, FR-015, FR-023, FR-024, FR-027, FR-028, FR-029; VSC-001 through VSC-006; SC-002, SC-004, SC-006, SC-007. Implements Plan Chosen Structure 6 (`needs-you.jsx`, `team-catalog.jsx`, `review.jsx` integration).

    Exact writer paths:
    - `src/extensions/dude/frontend/needs-you.jsx`
    - `src/extensions/dude/frontend/team-catalog.jsx` (new)
    - `src/extensions/dude/frontend/review.jsx` (shell host integration only; preserve floating 7-tool toolbar, action bar, overlay drawer, and sealed history unchanged)
    - `src/extensions/dude/frontend/app.jsx`
    - `src/extensions/dude/frontend/styles.js`
    - `src/extensions/dude/frontend/use-canvas-data.js`

    Acceptance commands:
    1. `node scripts/dude-canvas-ui/build.mjs` succeeds cleanly.
    2. `node --test src/extensions/dude/review.test.mjs` passes with zero regressions.
    3. Verify via automated browser checks that `Inbox` read/unread styling, all 10 receipt outcomes, 067 base capture messaging and priority order, `Specialists`/`Skills`/`Memory`/`Packs`/`Sources`/`Accounts`/`Updates`/`Artifact Import`, and preserved `ReviewWorkspace` floating toolbar movement (pointer + keyboard) and overlay drawer work end to end.

    Scope: leave `src/extensions/dude/ui/review/*` untouched; include zero `A2UI`, `Apps`, `Play/Pause`, or `Peers` controls.

## Phase 4: Build, Projections, Automated Browser Acceptance, Docs & Host Smoke

- [ ] T008@8908b2d9 [Shared] Rebuild deterministic `app.js` and `app.js.LEGAL.txt`, sync `.github/extensions/dude/**` runtime projections, update bundle hash/size pins and `docs/commands.md`, pass complete automated server, browser, build, projection, and lint verification, then execute installed-host validation (`t012-installed-host.mjs`) and final independent Reviewer acceptance.
    deps: T007@8907a1c8

    Traces US1 through US7: FR-001 through FR-030; VSC-001 through VSC-006; SC-001 through SC-008. Implements Plan Chosen Structure 7 and Phase 4.

    Exact writer paths:
    - `src/extensions/dude/ui/assets/app.js` (generated)
    - `src/extensions/dude/ui/assets/app.js.LEGAL.txt` (generated)
    - `.github/extensions/dude/**` (generated via `node scripts/build-dev.mjs`)
    - `scripts/build-dev.test.mjs`
    - `scripts/dude-canvas-ui/build.test.mjs`
    - `scripts/dude-canvas-ui/browser.test.mjs`
    - `scripts/dude-canvas-ui/t011-browser.test.mjs`
    - `scripts/dude-canvas-ui/t012-installed-host.mjs`
    - `docs/commands.md`

    Acceptance commands:
    1. Run `node scripts/dude-canvas-ui/build.mjs` twice and verify bit-identical SHA-256 on `src/extensions/dude/ui/assets/app.js` and `app.js.LEGAL.txt`; record raw and gzip byte delta vs baseline.
    2. Run `node scripts/build-dev.mjs`, then `node --test scripts/build-dev.test.mjs`.
    3. Run `node --test scripts/dude-canvas-ui/build.test.mjs`.
    4. Run all server and extension suites (`node --test src/extensions/dude/canvas-server.test.mjs`, `projection.test.mjs`, `work-index.test.mjs`, `needs-you.test.mjs`, `review.test.mjs`, `browser-process.test.mjs`).
    5. Run full automated browser verification serially with `DUDE_CANVAS_BROWSER_REQUIRED=1`: `DUDE_CANVAS_BROWSER_REQUIRED=1 node --test scripts/dude-canvas-ui/browser.test.mjs` and `DUDE_CANVAS_BROWSER_REQUIRED=1 node --test scripts/dude-canvas-ui/t011-browser.test.mjs` (covering 1440/768/420, `<620px` list, 200% zoom, Clearline/Dude/Strata/GitHub-app light & dark, forced colors, keyboard/focus, contrast, 067 capture & classification, direct lifecycle actions, Inbox outcomes, Team/Maintenance catalogs, and Review floating-toolbar parity).
    6. Run `node .github/skills/dude-lint/lint.mjs .` with 0 failures.
    7. Only after steps 1–6 pass completely, execute `node scripts/dude-canvas-ui/t012-installed-host.mjs` and complete installed-host validation (including capturing one clearly described defect with `Submit` and one vague description with `Save` to confirm only the first receives an internal classification with zero classification questions asked) plus Design Close Protocol comparison against the approved canonical mock.

    Scope: record executed, failed, and skipped counts for every command (zero skips accepted as coverage); preserve every unrelated file and historical design hash.
