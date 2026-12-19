---
title: Bidirectional Pack Mini-Apps on AG-UI and A2UI
slug: pack-mini-app-results
work_type: design
design_status: approved
approved_direction: Round 3 canonical declarative A2UI mini-app workspace and dude:mini-app catalog (declarative-mini-apps.html, sha256:24e539c84203a71b0ded587d7b83d1db1d8e1319036c0602aeb932b61c08ee42) with shipped Canvas left rail preserved completely unchanged
preview_path: .dude/specs/117-pack-mini-app-results/design/declarative-mini-apps.html
---

# Design Proposal: Bidirectional Pack Mini-Apps on AG-UI and A2UI

Enable pack mini-apps in Dude Canvas to send structured requests to Dude and receive structured results directly back inside the open app, so users review output and run follow-up passes in place instead of iterating in chat. This feature establishes declarative A2UI 1.0 mini-apps (zero pack HTML, JavaScript, or CSS) as the default app kind alongside backward-compatible one-way iframe apps, adds the core-owned trusted `dude:mini-app` domain component catalog, wires Canvas `Apps` to the host-agnostic AG-UI 1.0 run and rehydration channel with in-memory tab and reload recovery, migrates `writing`-pack **Prose Polisher** to the declarative kind as reference showcase #1 with zero app-specific logic in core, updates pack authoring guidance, and verifies the shared user outcome across the headless runtime and Canvas UI together.

## Shared User Outcome

A user opens a declarative pack mini-app from Canvas `Apps`, drops a plain UTF-8 text file or selects a local sample draft, triggers a Dude-routed run, watches in-app progress while Dude processes the request through verified pack skills, inspects the returned structured output (Before/After diff, change notes, and editable revised text) directly inside the open app without copying from chat, runs a second pass on the revised text while keeping unsent edits protected across tab switches and active or latest results restored across panel reloads, and exports results non-destructively with `Copy` or `Download`.

## Cross-Feature Continuity

This feature acts as the ordinary target feature for the shared bidirectional mini-app outcome across its declared completed prerequisites (read-only context; prior approvals and test runs supply contracts only, not fresh approval or verification for this feature):

1. **`.dude/specs/098-canvas-inbox-a2ui-input/spec.md`** (`## Requirements` FR-001..FR-015, `## Visual Success Criteria` VSC-001..VSC-005, `## Success Criteria` SC-004): supplies the surface-agnostic internal A2UI v1.0 host, 15 supported Basic Catalog controls, 13 bounded client-side functions, offline exclusions (`Image`, `Video`, `AudioPlayer`, `openUrl`), per-node calm degradation, and flat 1px hairline visual discipline.
2. **`.dude/specs/105-pack-mini-apps/spec.md`** (`## Shared User Outcome`, `## Requirements` FR-001..FR-006) building on `.dude/specs/104-canvas-pack-apps-launcher/spec.md` (`## Scope And Surfaces`, `## Brand Fit`, `## Visual Success Criteria`): supplies the Canvas `Apps` left-rail section, `Installed` | `Available` launcher grid, contextual right-pane inspector, non-overwriting opt-out/add-app/remove-app lifecycle, and the real `writing`-pack Prose Polisher baseline.
3. **`.dude/specs/118-agui-a2ui-runtime/spec.md`** (`## Requirements` FR-001..FR-013, `## Success Criteria` SC-001..SC-007) and advisory runtime notes in `.dude/specs/118-agui-a2ui-runtime/retrospective.md`: supplies the upgraded A2UI 1.0 core, zero-dependency AG-UI 1.0 four-event SSE framing, in-memory `(threadId, surfaceId)` run store protecting user-edited pointers, thin swappable host session adapter, HTTP/SSE run and surface rehydration endpoints, and single flat-schema run-bound coordinator tool keeping Copilot chat output to one status line.

Claiming the combined outcome across `118` and `117` requires this feature's own combined end-to-end acceptance scenario (`US5`) to pass fresh verification on the real shipped `writing` pack in a clean disposable core workspace.

## Visual Intent

Extend Canvas's approved `Apps` workspace (`.dude/specs/104-canvas-pack-apps-launcher/spec.md`) and `Inbox` A2UI surface language (`.dude/specs/098-canvas-inbox-a2ui-input/spec.md`) so declarative mini-apps feel like native, calm desktop utility sheets (similar to VS Code native webview-free editors and restrained macOS/Linear split-inspector utilities) rather than embedded third-party web pages or chat transcripts.

### Should Feel

- Native and cohesive with Canvas: declarative mini-apps open directly inside the existing `Apps` workspace header (`Apps` back control, icon, title, owning pack, and category) with flat `1px` hairlines, theme-synchronized planes, and `Comfortable` / `Compact` density rhythm matching every other Canvas view.
- Clearly bidirectional and honest about state: users see a calm in-app running indicator while Dude works (with submit actions disabled to prevent overlapping runs), returned structured results populate automatically inside the same workspace, errors explain what failed in place without wiping the draft, and every output action (`Copy`, `Download`) states clearly that original workspace files remain untouched.
- Scannable for multi-pass iteration: input controls (file dropzone, sample draft buttons, focus note, pass mode, primary submit button) flow cleanly into the returned output workspace (Before/After diff with non-color `-` / `+` / `=` markers, change notes, editable revised text, one-click promotion of revised text into the next draft, and non-destructive export buttons) with zero card-in-card clutter.

### Should Never Feel

- Decorative or noisy: zero gradients, zero glass or backdrop blur, zero decorative card or tile shadows, zero glowing accents, zero emoji or sparkles, and zero nested card-in-card boxes.
- Like a chat dump or dead prototype: zero instructions telling users to copy-paste results from chat, zero hardcoded fake rewrites presented as live agent output, zero raw A2UI JSON or AG-UI events shown to users, and zero dead or out-of-scope controls.
- Permissive with trust boundaries: zero external network requests, zero remote media or link launches, zero silent automatic clipboard/download triggers without explicit user clicks, and zero direct workspace file writes.

## Scope And Surfaces

### In Scope

1. **Declarative A2UI mini-app kind (`kind: "declarative"`)**: Extend the pack mini-app declaration contract additively so packs can declare declarative A2UI 1.0 JSON surfaces (requiring zero pack HTML, JavaScript, or CSS files) as the default app kind while preserving 100% backward compatibility with existing one-way `kind: "iframe"` apps (`kind` omitted defaults to `"iframe"`). Enforce static surface validation, offline exclusions, and capability alignment during pack validation, installation, linting, and live runtime discovery.
2. **Core-owned trusted `dude:mini-app` domain catalog**: Register five reusable host-rendered widgets (`FileDropZone`, `DiffViewer`, `CopyAction`, `DownloadAction`, `MarkdownPreview`) alongside the A2UI 1.0 Basic Catalog, plus generic pure client helpers (such as derived safe filenames and fail-closed user-triggered local data-model updates for multi-pass form resets or promoting output as the next input). Enforce declared app capabilities, plain UTF-8 limits (`<= 256 KiB`), offline safety, and fail-closed user-activation checks with zero Prose Polisher-specific logic, schemas, field names, or copy anywhere in core.
3. **Canvas declarative AG-UI run host and state recovery**: Mount declarative installed mini-apps directly inside the Canvas `Apps` workspace over the AG-UI 1.0 HTTP/SSE run and surface-rehydration channel. Show honest in-app idle, running/busy, completed, error, stale-revision (`app_changed`), and removed (`app_removed`) states; restore active runs and latest server snapshots across tab switches, app reopens, and panel reloads from server memory; keep unsent user edits in an above-tab client store that survives tab switches (cleared on reload, session end, or app refresh/removal); protect user-edited fields from agent overwrites while allowing explicit release on form reset or next-draft promotion; and leave one-way iframe apps working identically on their existing host bridge.
4. **Runtime integration readiness for multi-turn documents**: Ensure full UTF-8 documents up to `256 KiB` (including Windows UTF-8 BOM-prefixed files) flow cleanly through A2UI data models and actions, stream `dude:mini-app` custom-catalog snapshots over SSE, compact multi-turn surface history at turn boundaries so repeated passes never hit operation-count ceilings, reconcile explicit empty user-edited path lists cleanly, and advertise negotiated catalog capabilities to the coordinator.
5. **Prose Polisher declarative migration (reference showcase #1)**: Migrate `packs/writing`'s Prose Polisher to `kind: "declarative"` with zero custom HTML, JavaScript, or CSS files. Deliver file drop and sample draft loading, pass modes (`Full pass`, `Plain language only`, `Remove AI tropes only`), optional focus note, in-app Dude run execution, auto-populated Before/After line diff and change notes, editable revised text, direct multi-pass iteration ("Use revised as draft" without leaving the app or copying from chat), and non-destructive `Copy` and derived-filename `Download`.
6. **Authoring skill, documentation, and combined end-to-end verification**: Update the pack app authoring skill and user-facing mini-app authoring guide to make declarative A2UI mini-apps the default, document the `dude:mini-app` catalog and AG-UI bidirectional iteration, state plainly that custom iframe apps remain one-way for now, project the updated authoring skill, and verify the combined `118` + `117` user journey on the real shipped `writing` pack inside a clean disposable workspace.

### Out of Scope

- Two-way AG-UI runs for sandboxed iframe apps (deferred under YAGNI until a real iframe app requires them; host-level run handling keeps future addition additive).
- AG-UI delta or transcript events (`ACTIVITY_DELTA`, `STATE_*`, `TEXT_MESSAGE_*`, `CUSTOM`, `RAW`) and migrating `098` Inbox onto AG-UI.
- External media components (`Image`, `Video`, `AudioPlayer`), `openUrl` execution, binary document formats (`.docx`, PDF), direct workspace file writes, or disk persistence of mini-app session state.
- Standalone desktop host packaging, a second production host adapter, or third-party pack-authored custom React catalog loaders.
- Changes to the approved `104` `Apps` launcher grid toolbar (`Installed` | `Available`, searchable `Topics`, zero toolbar category chips) or unrelated Canvas views (`Workbench`, `Inbox`, `New work`, `Review`, `Settings`).

## Brand Fit

- Reuse Canvas's baked multi-theme system with zero runtime dependency on optional installed packs: Clearline light (default), Clearline dark, Dude light and dark, Strata light and dark, and `Follow GitHub app theme` (including contrast-safe substitution on deficient host palettes).
- Use existing flat `1px` hairlines, plane shifts, typography scale, focus rings, and `Comfortable` / `Compact` density tokens; invent no ad-hoc palette, font stack, or ornamental elevation.
- Meet WCAG 2.2 AA across every supported theme, mode, and host-following palette: at least `4.5:1` contrast for normal text and `3:1` for large text, essential interactive strokes, diff/dropzone boundaries, and visible focus indicators.
- Remain fully operable under `forced-colors: active` with zero reliance on color alone for diff additions/removals (`+`, `-`, `=`), file validation errors, running/busy states, disabled controls, or degraded nodes.
- Maintain at least `24x24px` hit areas on every interactive control, full keyboard operability and accessible names across all Basic Catalog and `dude:mini-app` widgets, and clean reflow without page-wide horizontal overflow or clipped labels at `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom.

## Proposed Direction

Proposed Round 3 canonical offline mockup: [`declarative-mini-apps.html`](design/declarative-mini-apps.html) (`59,167` B, `sha256:24e539c84203a71b0ded587d7b83d1db1d8e1319036c0602aeb932b61c08ee42`), verified by independent `Tester` (`159/159` passed) and independent `Reviewer` (`APPROVE`), awaiting explicit user approval (`design_status: proposed` -> `approved`) before any product UI source edit begins. Earlier exploration rounds remain preserved under `design/variants/round-1/` and `design/variants/round-2/`, with 8 refreshed screenshots under `design/screenshots/`.

- **Canonical mockup coverage:** [`declarative-mini-apps.html`](design/declarative-mini-apps.html) renders inside Canvas's shipped three-pane shell (`089` / `104`) across 8 theme options plus `forced-colors: active` and demonstrates:
  - Declarative Prose Polisher inside the `Apps` workspace header (initial `FileDropZone`, local sample draft buttons, pass mode radio options, optional focus note, and `Rewrite with Dude` primary action).
  - Active in-app running state (`RUN_STARTED`) with calm progress feedback and disabled submit controls while keeping navigation to other Canvas views unblocked.
  - Populated returned result state (`ACTIVITY_SNAPSHOT` -> `RUN_FINISHED`) displaying an auto-filled Before/After `DiffViewer` (`-`, `+`, and `=` non-color markers with a `Unified` | `Split` toggle), `MarkdownPreview` change notes, editable revised text, `Use revised as draft` for direct Pass 2 iteration, `Copy revised text`, and `Download as <name>-polished.<ext>`.
  - Restored session state (tab switch and reload recovery) preserving protected unsent local edits.
  - In-app error (`RUN_ERROR`) and live stale-revision (`app_changed`) notices that keep the user's draft untouched.
  - Responsive narrow reflow (`1440px`, `768px`, `360px`, `180px`, `200%` zoom) stacking Before/After diff panes below `768px` with zero horizontal page overflow.
- **Mockup-to-product disclosures (`Reviewer`):**
  1. Mockup-only preview strip and simulated runs: `.pbar` state, theme, density, and simulation controls and local simulated rewrites exist only in the offline mockup; shipped Canvas runs real AG-UI HTTP/SSE turns via `POST /api/ag-ui/runs` and `dude_mini_app_run`.
  2. Mockup-only shell scoping: `#nav` scopes strictly to `Apps` so the standalone HTML has zero dead links; shipped Canvas preserves the full `089` three-pane shell and `104` `Apps` launcher grid unchanged.
  3. `DiffViewer` `Unified` | `Split` toggle: defaults to side-by-side `Split` at `>= 768px` and stacks below `768px`; `T002`'s `DiffViewerRenderer` implements the same local toggle for `VSC-001` parity.
  4. Reused `089`/`104` states: live `app_removed` notices and contrast-deficient GitHub host-theme fallback reuse shipped `PackAppHost` and `theme.js` unchanged; in `T002`, `FileDropZoneRenderer` also disables its file-picker and sample controls while a run is busy.
- **Approval gate:** No product UI source file changes until explicit user approval sets `design_status: approved`.

## User Scenarios & Testing

### US1 - Declarative Mini-App Kind and Core `dude:mini-app` Catalog Validation (Priority: P1)

A pack author defines a mini-app using `kind: "declarative"` and a single A2UI 1.0 JSON surface referencing Basic Catalog and `dude:mini-app` widgets with zero custom HTML, JavaScript, or CSS; pack validation, installation, linting, and runtime discovery enforce every contract rule while existing one-way iframe apps continue working unchanged.

**Why this priority**: Declarative packaging and strict static validation are the foundation that separates safe pack declarations from trusted core host rendering.

**Independent Test**: Run manifest, directory, pack lifecycle, lint, and runtime discovery tests against valid declarative apps, invalid declarative apps (missing surface, unexpected `.html`/`.js`/`.css` assets, excluded offline components, undeclared capability widgets, mixed `entry`+`surface`), and existing iframe apps (both explicit `kind: "iframe"` and omitted `kind`) without starting a browser.

**Acceptance Scenarios**:

1. **Given** a pack mini-app declaring `kind: "declarative"` and a relative `.json` `surface` composed of Basic Catalog and `dude:mini-app` widgets matching its declared `capabilities`, **When** validated by pack contract checks, pack installation/verification, bundle lint, and live runtime discovery, **Then** every check passes, zero HTML/JavaScript/CSS files are required or permitted, and live discovery returns the validated initial surface alongside its deterministic content revision.
2. **Given** a declarative mini-app directory containing any `.html`, `.htm`, `.js`, `.mjs`, or `.css` file, or declaring both `entry` and `surface`, or referencing an offline-excluded capability (`Image`, `Video`, `AudioPlayer`, `openUrl`), or declaring a widget whose capability is omitted from the manifest (such as `FileDropZone` without `fileDrop`, or `DownloadAction` without `download`), **When** validated, **Then** validation refuses the app deterministically before install or runtime exposure.
3. **Given** an existing mini-app with `kind: "iframe"` or omitted `kind` and a valid `.html` `entry`, **When** validated, installed, served, and invoked, **Then** every existing `103` and `104` iframe contract, sandbox CSP, asset-serving rule, and one-way invocation check passes with zero regressions.
4. **Given** a declarative mini-app surface carrying a plain UTF-8 Markdown document larger than `4 KiB` (up to `256 KiB`) or starting with a UTF-8 BOM, **When** parsed, updated across multiple runs, serialized over SSE with `dude:mini-app` components, or cleared via an explicit empty user-edited pointer list, **Then** every document round-trips losslessly, multi-turn history compacts cleanly at turn boundaries without hitting operation ceilings, and negotiated catalog capabilities are exposed to the coordinator.

---

### US2 - Bidirectional Declarative Run Host and Tab/Reload State Recovery (Priority: P1)

A user opens an installed declarative mini-app in Canvas, submits an action to Dude, sees live in-app progress and structured updates streamed directly into the open surface, switches tabs or reloads the Canvas panel without losing active runs or returned results, and recovers cleanly if a run fails or the app changes while open.

**Why this priority**: In-app bidirectional execution with reliable session restore removes chat copy-paste friction and makes declarative mini-apps behave like real interactive tools.

**Independent Test**: Mount a generic declarative mini-app fixture inside Canvas connected to the loopback AG-UI run and surface-rehydration endpoints; verify streaming `RUN_STARTED` -> `ACTIVITY_SNAPSHOT` -> `RUN_FINISHED`, busy double-submit refusal, user-edited field protection, tab-switch preservation of unsent edits, panel-reload restoration from server memory, `RUN_ERROR` handling, and live `app_changed`/`app_removed` eviction.

**Acceptance Scenarios**:

1. **Given** an open declarative mini-app in Canvas `Apps`, **When** the user completes required inputs and triggers an agent action button, **Then** Canvas runs client-side A2UI checks first, disables overlapping submit actions while busy, opens an AG-UI SSE run carrying the verified app revision, declared route/mode/files, official A2UI 1.0 `action`, protected user-edited pointers, and renderer capabilities, displays a calm in-app running indicator on `RUN_STARTED`, applies streamed `ACTIVITY_SNAPSHOT` updates directly into the live surface, and settles cleanly on `RUN_FINISHED`.
2. **Given** the user edits a field in the open declarative mini-app and switches to another Canvas tab (such as `Workbench` or `Inbox`) and returns to `Apps`, **When** the app remounts, **Then** both server-held run/snapshot state and unsent client edits are restored intact, and any incoming agent snapshot leaves user-edited pointers untouched.
3. **Given** a completed or still-running declarative mini-app, **When** the Canvas panel reloads while the same host session remains open, **Then** Canvas rehydrates the active run or latest completed surface snapshot from server memory without persisting anything to disk, while unsent browser-only edits clear cleanly.
4. **Given** a run that terminates with `RUN_ERROR` (including host session idle without result, refusal while another human request is pending, or session busy), **When** the error arrives, **Then** Canvas releases the busy lock, displays an honest in-app alert naming the failure without losing the user's draft or prior valid output, and never automatically replays the run.
5. **Given** an open declarative mini-app whose owning pack is refreshed or removed while open, **When** the live update arrives, **Then** server memory evicts the stale surface immediately, the client clears stale unsent edits, and Canvas displays the honest refresh or removal banner matching `104`'s contract.

---

### US3 - Core-Owned `dude:mini-app` Domain Widgets and Fail-Closed Local Actions (Priority: P1)

Any declarative pack mini-app composes `FileDropZone`, `DiffViewer`, `CopyAction`, `DownloadAction`, and `MarkdownPreview` inside A2UI surfaces with accessible, theme-synced, offline-safe controls and fail-closed user-activation enforcement.

**Why this priority**: These five core-owned widgets eliminate per-app HTML/CSS/JS boilerplate while enforcing Canvas's offline security, WCAG 2.2 AA accessibility, and non-destructive output boundaries consistently across all future mini-apps.

**Independent Test**: Render a generic declarative surface containing all five `dude:mini-app` widgets across supported Canvas themes, `forced-colors: active`, and responsive breakpoints; test valid and invalid file drops, Before/After line diff markers, fail-closed user-click `Copy` and `Download` mediation, offline Markdown rendering, and graceful degradation when a capability is missing.

**Acceptance Scenarios**:

1. **Given** a `FileDropZone` bound to a data-model pointer and governed by `capabilities.fileDrop`, **When** a user drops or picks a valid plain UTF-8 file (or chooses a declared local sample), **Then** the widget validates extension, MIME type, UTF-8 text, absence of NUL/binary control bytes, filename safety, file count, and `<= 256 KiB` size, renders loaded file metadata with a `Remove` control, and refuses binary (such as `.docx`), oversized, or path-bearing drops with an accessible inline alert.
2. **Given** a `DiffViewer` bound to `before` and `after` strings, **When** both values are present, **Then** it renders an aligned side-by-side (or stacked on narrow viewports) line diff with visible `-`, `+`, and `=` markers, screen-reader change labels, line counts, and plain-text rendering free of raw HTML execution.
3. **Given** `CopyAction` and `DownloadAction` bound to text content (and a safe derived basename for download), **When** clicked explicitly by the user, **Then** `CopyAction` writes to the clipboard and `DownloadAction` triggers a non-destructive browser file download (up to `256 KiB`, allowlisted plain-text MIME types, zero direct workspace writes) with honest status feedback; neither control ever fires automatically on render or snapshot arrival, and either degrades calmly if its matching output capability is absent from the app manifest.
4. **Given** a `MarkdownPreview` bound to Markdown text, **When** rendered, **Then** it displays formatted offline Markdown with links disabled (`allowLinks` off), zero remote media loads, and zero HTML injection.

---

### US4 - Prose Polisher Declarative Migration and Multi-Pass In-App Iteration (Priority: P1)

A user installs the real `writing` pack, opens the declarative **Prose Polisher** mini-app, drops a real Markdown draft, runs a first pass with Dude, reviews the returned Before/After diff and change notes directly inside Prose Polisher, promotes the revised text as the next draft, and runs a second pass without leaving the app or copying prose from chat.

**Why this priority**: Migrating Prose Polisher proves that a real shipped pack mini-app delivers full bidirectional multi-pass iteration using strictly declarative A2UI JSON and zero core special-casing.

**Independent Test**: Install the migrated `writing` pack in a disposable workspace, verify Prose Polisher ships zero HTML, JS, or CSS files, run a two-pass workflow inside Canvas with a real Markdown file (including `> 4 KiB` / BOM content), inspect the Before/After diff, change notes, user-edit preservation, `Use revised as draft`, `Copy`, and derived-filename `Download`, and audit core modules for zero Prose Polisher hardcoding.

**Acceptance Scenarios**:

1. **Given** the migrated `writing` pack's Prose Polisher directory, **When** inspected, **Then** it contains strictly `app.json` (`kind: "declarative"`, `surface: "surface.json"`) and `surface.json` with zero `.html`, `.js`, `.mjs`, or `.css` files, while core runtime and frontend modules contain zero Prose Polisher-specific schemas, field names, copy, or branches.
2. **Given** Prose Polisher open in Canvas, **When** the user drops a real Markdown file (or loads a local sample draft), chooses a pass mode (`Full pass`, `Plain language only`, or `Remove AI tropes only`), optionally enters a focus note, and clicks **Rewrite with Dude**, **Then** Dude receives only a minimal pointer prompt naming the run, reads verified `writing`-pack routes and read-only file bytes through the run-bound tool, emits revised prose and change notes directly back into Prose Polisher's surface, and leaves at most a one-line status message in chat.
3. **Given** Pass 1 results loaded inside Prose Polisher, **When** the user inspects the auto-populated Before/After diff and change notes, clicks **Use revised as draft** (or edits the revised prose directly), switches pass mode or adjusts the focus note, and triggers **Rewrite with Dude** a second time, **Then** Pass 2 updates the same open surface in place with the new diff and notes, original dropped files stay byte-for-byte untouched on disk, and **Copy** and **Download** (with derived `<stem>-polished.<ext>` filename) operate non-destructively.

---

### US5 - Authoring Guidance Updates and Combined Real-Pack End-to-End Check (Priority: P1)

Pack authors read updated authoring documentation and skill guidance pointing new mini-apps to declarative A2UI surfaces by default (while explaining that iframe apps remain one-way for now), and an automated combined acceptance check proves `118` + `117` end to end on the real shipped `writing` pack in a clean disposable workspace.

**Why this priority**: Updated authoring conventions ensure future mini-apps follow the declarative framework cleanly, and the combined acceptance scenario is the cross-feature proof that the runtime (`118`) and UI (`117`) achieve the shared user outcome together.

**Independent Test**: Verify updated authoring skill and docs pass bundle lint and pack verification after projection, and run the automated combined real-pack browser acceptance check in a clean disposable core workspace with zero edits to the repository's install profile.

**Acceptance Scenarios**:

1. **Given** the updated pack mini-app authoring skill and user documentation, **When** read and validated via pack verification and bundle linting after projection, **Then** both present declarative A2UI (`kind: "declarative"`, `surface`, `dude:mini-app` catalog, AG-UI bidirectional runs) as the default authoring path with a minimal declarative starter skeleton, state clearly that `kind: "iframe"` apps remain one-way for now, and contain zero uninstalled concrete pack handles.
2. **Given** a clean disposable core workspace with zero installed packs and a local copy of the real shipped `writing` pack (Combined Acceptance Check across `118` + `117`), **When** the user installs `writing` (including opt-out + non-overwriting `add-app`), launches declarative Prose Polisher from Canvas `Apps`, drops a real UTF-8 Markdown draft (including `> 4 KiB` / BOM text), runs Pass 1 end to end through the AG-UI endpoint and run-bound coordinator tool, switches tabs (preserving unsent edits), reloads the Canvas panel (restoring the server snapshot), promotes the revised draft and completes Pass 2 in place, verifies `Copy` and derived-filename `Download`, verifies `RUN_ERROR` recovery on idle-without-result, and removes the app and pack cleanly without restarting Canvas, **Then** every stage succeeds with zero external network requests, zero console or runtime errors, zero workspace file writes, zero leftovers after uninstall, and zero regressions on backward-compatible one-way iframe mini-apps or Inbox A2UI surfaces.

## Edge Cases

| Condition | Required behavior |
| --- | --- |
| Declarative app manifest includes `entry`, omits `surface`, or ships any `.html`/`.htm`/`.js`/`.mjs`/`.css` file | Refuse deterministically during manifest/directory validation, `compose verify`, bundle lint, and runtime discovery. |
| Declarative app `surface.json` uses a `dude:mini-app` widget whose capability is missing from `app.json` (e.g., `CopyAction` without `"copy"` in `capabilities.output`, or `FileDropZone` without `capabilities.fileDrop`) | Refuse at static validation time; if an agent dynamically emits such a widget mid-run, degrade that widget calmly in place without breaking sibling controls. |
| Declarative app `surface.json` or agent snapshot attempts to render `Image`, `Video`, `AudioPlayer`, or `openUrl` | Reject static declarations at validation time and degrade dynamic nodes calmly in place at runtime with zero external requests or URL launches. |
| Dropped `.md` or `.txt` file exceeds `4 KiB` (up to `256 KiB`) or starts with a UTF-8 BOM (`\uFEFF`) | Accept cleanly across `FileDropZone`, AG-UI input, A2UI `dataModel`, `action.context`, SSE frames, `DiffViewer`, `CopyAction`, and `DownloadAction`; reject files `> 256 KiB`, invalid UTF-8, or NUL/binary bytes cleanly. |
| User clicks submit twice rapidly or invokes another action while a run is active | Disable submit controls while running in UI and enforce server-side `run_busy` rejection without cancelling or queueing behind the active run. |
| Agent snapshot tries to overwrite a field the user edited locally | Preserve every protected user-edited pointer value untouched while applying agent updates to all other fields; release previously locked pointers only when the client sends an explicit reconciled `userEditedPaths` list (including `[]`) after form reset or draft promotion. |
| User runs many consecutive passes (10+ turns) on the same open surface | Compact prior surface history into one materialized baseline at turn boundaries so cumulative snapshots never exceed operation-count or payload-byte limits. |
| User switches away from `Apps` during or after a run vs. reloads the Canvas panel | Tab switches restore both server snapshots and unsent client edits; panel reloads restore server active/completed snapshots while clearing unsent browser-only edits; session end or app refresh/removal clears all state with zero disk writes. |
| Host session goes idle without calling `finish` or `fail`, or another Inbox human request is pending | Terminate or refuse with `RUN_ERROR` / honest in-app notice, clear busy state, keep user draft and prior valid result intact, and never auto-replay. |
| Direct HTTP request tries to serve a declarative app's `app.json` or static files through the iframe `/pack-app/` asset route, or requests a removed app | Refuse deterministically (`403` for raw/declarative asset route, `404` for removed/uninstalled apps) without restarting Canvas. |

## Requirements

### Functional Requirements

- **FR-001 (Additive Declarative Manifest Contract)**: The pack mini-app v1 declaration schema MUST support an optional `kind` field accepting `"iframe"` or `"declarative"` (defaulting to `"iframe"` when omitted). `"iframe"` declarations MUST require a valid relative `.html` `entry` and forbid `surface`; `"declarative"` declarations MUST require a valid relative `.json` `surface` (not `app.json`) and forbid `entry`.
- **FR-002 (Zero Pack Code & Static A2UI Validation for Declarative Apps)**: Every declarative mini-app directory MUST reject `.html`, `.htm`, `.js`, `.mjs`, and `.css` files. Validation during pack contract checks, installation/verification, bundle linting, and live runtime discovery MUST parse the declared `surface` JSON strictly against A2UI 1.0 using the Basic Catalog plus the `dude:mini-app` catalog, requiring one valid surface with a canonical `root`, zero offline-excluded components or functions, and full alignment between used `dude:mini-app` widgets and declared manifest capabilities.
- **FR-003 (Backward Compatibility for One-Way Iframe Apps)**: Existing and future `kind: "iframe"` (or omitted-`kind`) mini-apps MUST preserve all `103` and `104` offline sandbox, static asset serving, host bridge, and one-way invocation behaviors with zero regressions.
- **FR-004 (Core-Owned `dude:mini-app` Domain Catalog)**: Core MUST define and register the trusted `dude:mini-app` catalog containing exactly five reusable domain widgets (`FileDropZone`, `DiffViewer`, `CopyAction`, `DownloadAction`, `MarkdownPreview`) plus generic pure helpers (`deriveFilename`, fail-closed local pointer updates) with zero Prose Polisher-specific logic, schemas, field names, copy, or branches.
- **FR-005 (Fail-Closed Local Widget Safety & Offline Policy)**: `FileDropZone` MUST enforce plain UTF-8 text validation against the app's declared `fileDrop` subset and hard `<= 256 KiB` / `<= 4`-file limits while rejecting binary files, invalid UTF-8, NUL/control bytes, and filesystem paths. `CopyAction` and `DownloadAction` MUST enforce declared `capabilities.output`, `<= 256 KiB` limits, safe basenames and allowlisted MIME types, and fail-closed user-click activation (never executing automatically on render or agent snapshot arrival), with zero direct workspace file writes. `DiffViewer` and `MarkdownPreview` MUST render safely without raw HTML execution, remote media, or external URL launches.
- **FR-006 (Multi-Turn Document Runtime Polish)**: The shared A2UI and AG-UI runtime MUST support optional bounded per-string limits up to `256 KiB` for mini-app data models and action contexts while preserving the `4,096 B` default for Inbox and regex validation; accept UTF-8 BOM-prefixed strings cleanly; encode custom-catalog `dude:mini-app` SSE snapshots using the active registry; reconcile explicitly supplied `userEditedPaths` (including `[]`) on run start while preserving existing locks when omitted; compact multi-turn surface history at turn boundaries into one materialized baseline; and expose negotiated renderer capabilities (`a2uiRendererCapabilities` and `supportedCatalogIds`) to the coordinator on run read.
- **FR-007 (Canvas Declarative AG-UI Run Host)**: Opening an installed declarative mini-app in Canvas `Apps` MUST render its validated A2UI surface directly inside the Canvas workspace shell (with no iframe) using the shared surface-agnostic A2UI renderer plus the `dude:mini-app` catalog, execute agent actions via AG-UI HTTP/SSE runs (`RUN_STARTED`, `ACTIVITY_SNAPSHOT`, `RUN_FINISHED`, `RUN_ERROR`), validate checks before sending, disable overlapping submit actions while busy, and report run status and errors honestly in place.
- **FR-008 (In-Memory Tab Switch and Panel Reload Recovery)**: Canvas MUST restore an open declarative mini-app's active run or latest completed surface snapshot from server memory across tab switches, app reopens, and panel reloads using a stable session-scoped thread and surface identity, keep unsent user edits in a client store above the tab level so they survive tab switches (clearing on panel reload), protect user-edited pointers from agent overwrites, write zero session state to disk, and evict both server and client state immediately on session end or app refresh/removal.
- **FR-009 (Live Lifecycle Synchronization)**: Refreshing or removing an open declarative mini-app's pack or app while open MUST display the honest stale-revision or distinct app-only vs. full-pack removal notice in the workspace header, stop further runs, clear stale state, and refuse direct iframe asset requests for declarative or removed apps without restarting Canvas.
- **FR-010 (Host-Agnostic UI & Runtime Boundary)**: All declarative manifest checks, `dude:mini-app` catalog modules, Canvas declarative host components, and pack `surface.json` definitions MUST remain strictly free of Copilot SDK imports or Copilot-specific transcript assumptions, communicating solely through the AG-UI HTTP/SSE endpoints and A2UI 1.0 protocol.
- **FR-011 (Prose Polisher Declarative Reference Showcase #1)**: `packs/writing`'s Prose Polisher MUST migrate to `kind: "declarative"` (`app.json` + `surface.json` only; zero `.html`, `.js`, `.mjs`, or `.css` files), supporting `.md`/`.markdown`/`.txt` file drop and local sample drafts, three pass modes (`full`, `plain`, `tropes`), optional focus note, bidirectional in-app Dude rewrite execution, auto-populated Before/After diff and change notes, editable revised text, one-click promotion of revised text as the next draft for Pass 2+, and non-destructive `Copy` and derived-filename `Download`.
- **FR-012 (Authoring Skill and Documentation Alignment)**: The pack mini-app authoring skill and user-facing mini-app authoring guide MUST present declarative A2UI (`kind: "declarative"`, `surface`, `dude:mini-app` catalog, AG-UI bidirectional iteration) as the default authoring path with a starter skeleton, document that `kind: "iframe"` apps remain one-way for now, use placeholder handles only, and project cleanly via pack refresh without introducing machine-specific profile paths.
- **FR-013 (Mandatory Phase 1 Visual Approval & Design Close)**: No product UI source edit may occur before `.dude/specs/117-pack-mini-app-results/design/declarative-mini-apps.html` passes automated multi-theme/breakpoint verification, independent review, and explicit user approval (`design_status: approved`). Closing UI implementation requires fresh visual evidence confirming parity with the approved canonical mockup.
- **FR-014 (Offline Bundle Budget & Deterministic Asset Parity)**: Rebuilt offline Canvas runtime assets MUST remain deterministic, add zero third-party runtime dependencies, deliberately recalibrate the combined `gzip -9 -n` ceiling with at least `1,024 B` cross-platform BSD/GNU gzip margin, synchronize development and release projections, and update every pinned asset digest and byte-size assertion.
- **FR-015 (Combined Cross-Feature Acceptance Verification)**: An automated real-browser acceptance test MUST prove the complete `118` + `117` user journey on the real shipped `writing` pack inside a clean disposable core workspace (zero edits to the repository's own install profile), covering install/opt-out/add-app, Pass 1 bidirectional run with a real `> 4 KiB`/BOM Markdown file, tab-switch unsent-edit retention, panel-reload snapshot rehydration, Pass 2 multi-pass iteration, non-destructive `Copy`/`Download`, `RUN_ERROR` idle recovery, and clean removal with zero leftovers.

## Visual Success Criteria

- **VSC-001**: Rendered declarative mini-app views (idle, active running, populated diff/notes result, Pass 2 iteration, error, and refresh/removal notices) match the explicitly approved Phase 1 canonical mockup at `.dude/specs/117-pack-mini-app-results/design/declarative-mini-apps.html` with zero unapproved visual or interaction deviations.
- **VSC-002**: Every supported Canvas theme and mode (Clearline, Dude, and Strata in light and dark, plus GitHub-app light/dark host palettes and contrast-deficient fallback) passes WCAG 2.2 AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text, control borders, diff borders, and focus indicators) and remains fully legible and operable under `forced-colors: active`.
- **VSC-003**: Diff additions/removals (`+`, `-`, `=`), file validation errors, active running/busy states, disabled actions, and degraded nodes convey meaning via text, markers, or icons rather than color alone, including screen-reader labels.
- **VSC-004**: Across `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom, all Basic Catalog and `dude:mini-app` widgets (including `FileDropZone` and `DiffViewer`) reflow cleanly with zero page-wide horizontal overflow, zero clipped labels, and `>= 24x24px` interactive hit targets.
- **VSC-005**: Automated visual audits confirm zero gradients, zero backdrop blur or glass effects, zero decorative pane/card shadows, zero card-in-card nesting, zero emoji or sparkles, and zero external network requests.
- **VSC-006**: Every interactive control in both the approved mockup and the shipped product maps to a real buildable capability inside Canvas's declared envelope, with zero dead controls, zero fake hardcoded rewrites, and zero excluded offline capabilities (`Image`, `Video`, `AudioPlayer`, `openUrl`).

## Key Entities

- **Declarative Pack Mini-App**: A pack-owned mini-app declaring `kind: "declarative"` and a validated A2UI 1.0 `surface` JSON file (shipping zero HTML, JavaScript, or CSS) that Canvas renders natively inside the `Apps` workspace.
- **`dude:mini-app` Domain Catalog**: The core-owned trusted A2UI 1.0 catalog (`dude:mini-app`) providing `FileDropZone`, `DiffViewer`, `CopyAction`, `DownloadAction`, `MarkdownPreview`, and generic pure client helpers across all declarative mini-apps.
- **Above-Tab Client Draft Store**: Session-only in-memory browser state held above the Canvas tab switch, preserving unsent user edits and protected JSON pointers across tab changes while clearing on panel reload, app update/removal, or session end.
- **Declarative Run Lifecycle**: One correlated AG-UI 1.0 HTTP/SSE turn (`RUN_STARTED` -> cumulative `ACTIVITY_SNAPSHOT` -> `RUN_FINISHED` | `RUN_ERROR`) updating an existing `(threadId, surfaceId)` surface in place across multi-pass user iterations.

## Success Criteria

- **SC-001**: Manifest, directory, pack lifecycle, lint, and discovery tests pass 100% for valid and invalid `kind: "declarative"` apps (enforcing zero HTML/JS/CSS, valid A2UI 1.0 surfaces, offline exclusions, and capability alignment) while 100% of existing `103`/`104` `kind: "iframe"` and `098` Inbox A2UI tests pass with zero regressions.
- **SC-002**: Runtime tests confirm `<= 256 KiB` strings and UTF-8 BOM-prefixed documents in mini-app streams (keeping `4,096 B` default for Inbox), custom-catalog `dude:mini-app` SSE encoding, explicit `userEditedPaths: []` clearing, multi-turn `createSurface` compaction across 10+ consecutive turns, and negotiated `a2uiRendererCapabilities` + `supportedCatalogIds` in coordinator run reads.
- **SC-003**: Real-browser tests confirm all five `dude:mini-app` widgets (`FileDropZone`, `DiffViewer`, `CopyAction`, `DownloadAction`, `MarkdownPreview`) across 9 theme configurations, `forced-colors: active`, and 5 responsive viewports with WCAG 2.2 AA contrast, non-color markers, fail-closed user-click activation, capability gating, and zero external network requests.
- **SC-004**: Migrated `writing`-pack Prose Polisher ships strictly `app.json` and `surface.json` (zero HTML/JS/CSS), passes pack verification and bundle linting with zero failures, and static audits confirm zero Prose Polisher-specific logic, schemas, field names, or branches anywhere in core runtime or frontend modules.
- **SC-005**: The combined real-pack browser acceptance check (`118` + `117`) in a clean disposable workspace passes all stages end to end: install/opt-out/add-app, Pass 1 bidirectional run with a real `> 4 KiB` / BOM Markdown draft, tab-switch unsent-edit retention, panel-reload server-snapshot rehydration, Pass 2 multi-pass in-app iteration via `Use revised as draft`, non-destructive `Copy` and derived-filename `Download`, `RUN_ERROR` idle recovery, live refresh/removal notices, and clean uninstall with zero leftovers and zero workspace writes.
- **SC-006**: Updated authoring skill and documentation project cleanly, pass pack verification and bundle linting with zero failures and zero uninstalled concrete pack handles, and introduce zero machine-specific profile paths.
- **SC-007**: Rebuilt offline Canvas assets are deterministic, stay within the deliberately recalibrated combined `gzip -9 -n` ceiling with `>= 1,024 B` cross-platform margin, match all pinned hashes and byte sizes across dev and release bundles, and pass the full repository test, lint, and composition suites with zero failures.

## Revision Log

- 2026-12-18 14:33 UTC - initialized design package (design_status: exploring)
- 2026-12-18 - Round 1 offline mockup exploration preserved in `design/variants/round-1/declarative-mini-apps.html`
- 2026-12-18 - Round 2 offline mockup iteration preserved in `design/variants/round-2/declarative-mini-apps.html`
- 2026-12-18 16:47 UTC - proposed Round 3 canonical preview declarative-mini-apps.html (59,167 B, sha256:24e539c84203a71b0ded587d7b83d1db1d8e1319036c0602aeb932b61c08ee42) after independent Tester (159/159 pass) and Reviewer (APPROVE) verification, awaiting explicit user approval.
- 2026-12-18 17:16 UTC - approved Round 3 canonical preview declarative-mini-apps.html (59,167 B, sha256:24e539c84203a71b0ded587d7b83d1db1d8e1319036c0602aeb932b61c08ee42) per explicit user approval in chat ("do no change the left rail , i know the focus is the app itseld but I wanted to mae sure" / "approved"); shipped Canvas left rail (Rail in src/extensions/dude/frontend/app.jsx) must remain completely unchanged.

## Assumptions

- **Confirmed user decisions (zero unresolved clarifications):** All six Open Questions in `.dude/ideas/117-pack-mini-app-results.md` were answered directly by the user (`record them`, `2026-12-18T03:51:35Z`): zero-dependency internal AG-UI/A2UI core, official A2UI 1.0 over AG-UI `a2ui-surface` cumulative snapshots, declarative A2UI mini-apps as default with core-owned `dude:mini-app` catalog and Prose Polisher as showcase #1 alongside one-way `103` iframe apps, one-line Copilot chat footprint with `RUN_ERROR` on idle-without-result, in-memory server snapshot restore plus above-tab client unsent-edit store with zero disk writes, and the two-feature `118` -> `117` Ship chain.
- **Guardrails:** `.dude/memory/guardrails.md` already contains durable project-specific guardrails beyond bundle defaults (including mandatory UI mockup approval, shadcn/ui frontend ownership, core/pack runtime independence, YAGNI, and Canvas continuity), so zero new guardrail candidates were inferred or persisted.
- **Design approval gate:** `design_status` remains `exploring` until `.dude/specs/117-pack-mini-app-results/design/declarative-mini-apps.html` is rendered, verified, reviewed, and explicitly approved by the user (`design_status: approved`), strictly before any product UI source file is edited.
