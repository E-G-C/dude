# Implementation Plan: Inbox Structured Input (A2UI)

**Spec:** `.dude/specs/098-canvas-inbox-a2ui-input/spec.md`
**Owner:** `.dude/ideas/098-canvas-inbox-a2ui-input.md`

Implement an owned, protocol-faithful A2UI v1.0 structured-input engine cleanly separated into reusable all-internal Dude modules—a zero-dependency ESM protocol/validation core (`src/extensions/dude/lib/a2ui.mjs`) and a surface-agnostic Canvas shadcn/ui renderer SDK (`src/extensions/dude/frontend/a2ui/catalog.jsx`, `src/extensions/dude/frontend/a2ui/surface.jsx`)—wired into Canvas `Inbox` as its first production consumer (`src/extensions/dude/lib/needs-you.mjs`, `src/extensions/dude/frontend/needs-you.jsx`, `src/extensions/dude/frontend/use-canvas-data.js`, `src/extensions/dude/frontend/styles.css`), plus UI-first agent handoff guidance (`src/skills/dude-work-intake/SKILL.md`, `docs/commands.md`).

The specification passed the definition gate before planning began: every requirement is technology-agnostic and testable, every success criterion is measurable, and zero unresolved clarification markers remain. The mandatory pre-Work UI mockup approval loop for `.dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html` (`174,137` B, `sha256:2b5ba0e0c212da7701af04a600bf51b257f7d422249aae108528fd63244708e1`) is complete (`design_status: approved` after independent verification, independent review, and explicit user approval), so the package is ready for implementation. This plan contains no active `ObjectiveRegistry` region.

## Technical Context

**Language/Version**: JavaScript (ES Modules, `@ts-check` JSDoc) and React `19.2.8` JSX on Node.js `>=24`
**Primary Dependencies**: Scoped under `scripts/dude-canvas-ui/package.json`: `react` (`19.2.8`, MIT), `react-dom` (`19.2.8`, MIT), `@base-ui/react` (`1.9.0`, MIT), `lucide-react` (`1.91.0`, ISC), `clsx` (`2.1.1`, MIT), `tailwind-merge` (`3.7.3`, MIT), `marked` (`18.1.0`, MIT), `tailwindcss` (`4.3.5`, MIT), and `esbuild` (`0.28.2`, MIT). **ZERO new npm runtime dependencies** (MIT/ISC-only; no `@a2ui/react`, `zod`, `markdown-it`, or `Apache-2.0` packages). Zero runtime dependency on optional installed packs (`Clearline`, `Strata`).
**Storage**: Transient in-memory provider receipts within `NEEDS_YOU_LIMITS` (`64` records, `2 MiB` retained bytes, `128 KiB` body bytes, `32 KiB` text bytes) in `src/extensions/dude/lib/needs-you.mjs` plus tab-local per-request draft state in `src/extensions/dude/frontend/`; zero new disk files or repository state.
**Testing**: `node --test` (`src/extensions/dude/a2ui.test.mjs`, `src/extensions/dude/needs-you.test.mjs`, `src/extensions/dude/canvas-server.test.mjs`, `scripts/dude-canvas-ui/build.test.mjs`, `scripts/build-dev.test.mjs`, `scripts/build-release.test.mjs`, `src/skills/dude-work/host-adapter.test.mjs`), headless Chromium CDP (`DUDE_CANVAS_BROWSER_REQUIRED=1` on `scripts/dude-canvas-ui/browser.test.mjs` and `scripts/dude-canvas-ui/t011-browser.test.mjs`), and `node .github/skills/dude-lint/lint.mjs .`.
**Target Platform**: GitHub Copilot desktop app embedded iframe Canvas (macOS and Windows) served over local loopback HTTP (`127.0.0.1`).
**Project Type**: Embedded loopback web extension (Node.js provider + esbuild browser ESM bundle + deterministic static Tailwind CSS v4 stylesheet + separately served static Review runtime).
**Performance Goals**: Stay strictly within the `358,400` B combined `app.js + app.css` deterministic `gzip -9 -n` ceiling (current `main` baseline `322,069` B, leaving `36,331` B headroom); bounded O(N) envelope parsing, DAG cycle detection, and safe regex evaluation with zero main-thread stalls; deterministic bit-identical dual-build asset output.
**Constraints**: Mandatory pre-Work UI mockup approval gate (`design_status: approved` on `.dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html`) before any `src/` UI edit; component work under `src/extensions/dude/frontend` routes through `dude-pack-shadcn-specialist` (`.dude/memory/decisions.md`); strict `.github/extensions/dude/lib/**` projection allowlist (`scripts/build-release.mjs` / `scripts/build-dev.mjs`); `src/extensions/dude/ui/review/*` untouched; all-internal Dude module boundary with zero external pack plugin loaders or standalone npm packaging.

## Prerequisite Context

Read-only upstream context relied upon by this plan (upstream approvals and historical passing results never substitute for fresh verification or Phase 1 approval of `098`):

- `.dude/specs/089-dude-canvas-redesign/spec.md` (`## Scope And Surfaces`, `FR-023`, `FR-024`, `## Visual Success Criteria`): email-client `Inbox` layout, 6 request classes, 10 receipt outcomes, reserved response region, and multi-theme Clearline/Dude/Strata/GitHub-app appearance system.
- `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`): strict visual and interaction reference for `.sinput`, `.sinput-h`, `.opt`, `.opts.cols`, `.sinote`, and `You sent` `<dl class="kv">`.
- `.dude/specs/111-canvas-shadcn-migration/spec.md` and `plan.md`: shipped owned shadcn/ui `@base-ui/react` (`1.9.0`) + `lucide-react` (`1.91.0`) + Tailwind CSS v4 static `/assets/app.css` + zero-Fluent CSS-variable theme baseline (`322,069` B used of `358,400` B combined gzip ceiling).

## Chosen Structure

### 1. Pre-Work Design Proposal Loop & Explicit Approval Gate

- **Canonical preview artifact:** `.dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html` (standalone, offline, zero-network HTML mockup with zero dead affordances).
- **Exact `rev8` fidelity + additive controls:** Preserve `rev8`'s exact Inbox chrome and hairline `<section class="sinput">` styling (`Options from <owner>`, muted bottom rule `.sinput-h`, flat borderless `.opt` rows with density-aware comfortable/compact padding, multi-column `.opts.cols` checkboxes, labeled dropdown with placeholder, collapsed `<details class="disc sinote">` `Add a note or custom answer (optional)`, and frozen `You sent` `<dl class="kv">`), while demonstrating all 15/18 supported A2UI v1.0 Basic Catalog controls:
  - Interactive (7): `ChoicePicker` (`radio`, `checkboxes`, `select`, `chips`), `CheckBox`, `TextField`, `Slider`, `DateTimeInput`, `Tabs`, `Button`.
  - Layout/Display (8): `Column`, `Row`, `List`, `Card`, `Divider`, `Text`, `Icon`, `Modal`.
  - States: live inline validation across client checks, calm muted per-node degradation for excluded/unsupported nodes (`Image`/`Video`/`AudioPlayer`/`openUrl`/unknown), full-payload fallback to plain-text options or auto-opened note, note-only `fact` reply, `source_changed` draft retention, and `You sent` `<dl class="kv">` receipts in settled requests and `Inbox > History`.
- **Gate verification:** Verify the mockup in headless Chromium across Clearline, Dude, and Strata light & dark themes, GitHub-app light & dark host palettes (plus contrast-deficient host fallback), `1440x900`, `768x900`, `360x900`, `180x450`, `200%` zoom, and `forced-colors: active`; pass independent Reviewer acceptance; and obtain explicit user approval (`design_status: approved` recorded in `spec.md` and `.dude/ideas/098-canvas-inbox-a2ui-input.md` Coordinator Log) **before claiming `T001` or editing any `src/` UI file**.

### 2. All-Internal Reusable Dude A2UI v1.0 Protocol Core (`src/extensions/dude/lib/a2ui.mjs`)

Pure, zero-Node-builtin ESM (`@ts-check` JSDoc) imported directly by both Node (`src/extensions/dude/lib/needs-you.mjs`) and the esbuild browser bundle (`src/extensions/dude/frontend/a2ui/*`) so protocol parsing, JSON-Pointer resolution, function evaluation, and check enforcement stay single-source-of-truth across server and browser.

- **Bounded protocol constants (`A2UI_LIMITS`, `DEFAULT_A2UI_CATALOG_ID`):**
  - `DEFAULT_A2UI_CATALOG_ID = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json'`.
  - Strict bounds: `maxPayloadBytes: 64 * 1024`, `maxComponents: 64`, `maxDepth: 8`, `maxListItems: 50`, `maxChecksPerComponent: 8`, `maxRegexPatternLength: 160`, `maxRegexInputLength: 4096`, `maxStringLength: 4096`, `maxDataModelDepth: 8`, `maxDataModelKeys: 128`.
  - Reject prototype-pollution keys (`__proto__`, `constructor`, `prototype`) in every object and JSON Pointer segment.
- **Extensible catalog & function registry (`createA2uiRegistry`):**
  - Factory accepting optional internal `{ catalogId?, components?, functions? }` overrides/extensions on top of the frozen Basic Catalog default so future internal Dude surfaces can register custom internal controls or validators without modifying the core or adding speculative external plugin loaders.
  - Default component descriptors for all 15 supported Basic Catalog components (`ChoicePicker`, `CheckBox`, `TextField`, `Slider`, `DateTimeInput`, `Tabs`, `Button`, `Column`, `Row`, `List`, `Card`, `Divider`, `Text`, `Icon`, `Modal`) plus explicit exclusion descriptors (`excluded: true`, reason) for `Image`, `Video`, `AudioPlayer` and action/function `openUrl`.
  - Default function registry implementing all 13 standard A2UI v1.0 client-side functions:
    - Validation: `required`, `regex` (guarded by bounded pattern/input length and static rejection of nested-quantifier / catastrophic-backtracking patterns), `length`, `numeric`, `email`.
    - Formatting: `formatString`, `formatNumber`, `formatCurrency`, `formatDate`, `pluralize`.
    - Boolean logic: `and`, `or`, `not`.
- **Envelope & surface parser (`parseA2uiSurface(input, registry?)`):**
  - Accepts an A2UI v1.0 message sequence or normalized single-surface envelope (`version: "1.0"`, `createSurface` with inline or subsequent `updateComponents`, `updateDataModel`, and optional `deleteSurface`).
  - Enforces a single canonical root component `'root'`, unique component IDs, acyclic reachability within `maxDepth`, bounded list/option arrays, and schema-checked properties per known component while recording per-node degradation metadata for excluded (`Image`/`Video`/`AudioPlayer`/`openUrl`) or unrecognized components when `allowPartialDegradation` is enabled (preserving valid sibling controls per FR-006).
  - Returns an immutable normalized surface `{ version: '1.0', surfaceId, catalogId, rootId: 'root', componentsById, initialDataModel, degradedNodes, submitActions }`.
- **JSON-Pointer data-model & dynamic resolver (`getPointer`, `setPointer`, `resolveDynamic`):**
  - RFC 6901 pointer parsing (`/`-delimited, `~1` -> `/`, `~0` -> `~`, safe segment validation) over cloned plain JSON objects.
  - Resolves literal values, `{ path }` data-model bindings, and `{ call, args }` function expressions cleanly without side effects or mutating caller state.
- **Shared validation & summary engine:**
  - `evaluateA2uiChecks(surface, dataModel, registry?)`: pure evaluator returning per-component and surface-level check failures (`{ valid, errorsByComponentId, errors }`), used live in `<A2uiSurface>` and authoritatively in `needs-you.mjs`.
  - `validateA2uiSubmission(surface, dataModel, text, { allowNoteOnly = false, registry })`: validates types, option membership (`ChoicePicker` single/multi values against declared option values), `CheckBox` booleans, `TextField` strings & byte limits, `Slider` finite min/max/step bounds, `DateTimeInput` ISO date/time syntax & min/max bounds, and all declared `checks` on active/visible components. When `allowNoteOnly` is true (`fact`) and `text?.trim()` is non-empty with no structured values supplied, accepts the note-only reply cleanly.
  - `buildA2uiSummary(surface, dataModel, text)`: deterministic server-side traversal from `'root'` collecting human-readable `{ label, value }` rows for every answered input control (mapping option values to their declared human labels, formatting booleans/ranges/dates clearly) and appending `{ label: 'Note', value: text }` when a non-empty verbatim note is present.
  - `renderA2uiTextFallback(surface)`: deterministic plain-text formatter traversing `'root'` to emit clean numbered options, consequence hints, and field prompts with zero raw JSON for chat-only sessions.

### 3. Thin Inbox Provider Integration (`src/extensions/dude/lib/needs-you.mjs`)

Keep all transport, workspace/session/toolCallId binding, revision checks, `replyBoundary`, `currentRequest`, `source_changed`, one-shot delivery, `acknowledge`, and capacity budgets intact inside `needs-you.mjs`:

- **Tool schema flattening & admission (`NEEDS_YOU_PARAMETERS`, `parseRequest`, `parseAcknowledgment`, `parseImportAcknowledgment`):**
  - Flatten `NEEDS_YOU_PARAMETERS` into plain `type: 'object'` schemas with explicit nested `properties` and zero `oneOf`, `anyOf`, or `not` combinators (covering top-level `op`/`request`/`acknowledgment`, `request.class` enum across all 6 classes, `scope`, `source`, `fields` including nested `input`/`options`/`artifact`/`assets`/`targets`, optional `request.a2ui`, and `acknowledgment` including `preview` and `import_result` fields). Host schema converters (including Gemini) collapse `oneOf` unions on `request` and `acknowledgment` to empty untyped objects and drop nested payloads to `null`; plain `type: 'object'` definitions preserve clean nested serialization across Gemini, Claude, and GPT host runtimes.
  - Keep `invoke`, `parseRequest`, `parseAcknowledgment`, `parseImportAcknowledgment`, and `responseFor` as the authoritative runtime guards enforcing exact operation exclusivity, per-class closed field shapes, exact `acknowledgment` vs `import_result` shapes, UTF-8 byte limits, and strict rejection of `a2ui` on `permission` and `preview` requests with `NeedsYouError('invalid_input', 400)`.
  - Keep `prompt`, `whyHuman`, `unblocks`, `blocking`, and existing class-specific `fields` (`input`, `options`, `steps`/`automationUnavailable`/`evidenceRequired`) required on every request for guaranteed plain-text fallback.
  - When `record.a2ui` is present on `fact`, `scope_choice`, `onboarding`, or `manual_observation`, validate it through `parseA2uiSurface(record.a2ui)` (bounded within `NEEDS_YOU_LIMITS.bodyBytes` and `A2UI_LIMITS`); reject malformed/oversized/cyclic payloads with `NeedsYouError('invalid_input', 400)`. Retain the normalized surface on the admitted `HumanRequest` and expose it in `read()`.
  - Add a recursive schema-shape regression test in `src/extensions/dude/needs-you.test.mjs` (updating the two existing `NEEDS_YOU_PARAMETERS` schema tests that currently inspect `.oneOf`) asserting that `NEEDS_YOU_PARAMETERS` stays frozen, contains zero `oneOf`/`anyOf`/`not` keys anywhere in its tree, and exposes explicit `type: 'object'` nested `properties` for `scope`, `source`, `fields`, `a2ui`, and `acknowledgment` (including `preview`) alongside runtime rejection tests for disallowed combinations.
- **Structured response validation & server-frozen receipt summary (`responseFor`, `respond`, `ReceiptState`, `receiptView`):**
  - Add `action: 'a2ui_submit'` to `HumanResponse` and `responseFor(request, value)` for `fact`, `scope_choice`, `onboarding`, and `manual_observation` when `request.a2ui` is present (accepting `['class', 'action', 'surfaceId', 'actionName', 'dataModel']`, optional `'text'`, and for `manual_observation` optional `'evidence'` verified through existing `fileRevision` + `scopedPath` + `digest` drift checks; explicitly rejecting any client-supplied `summary` field).
  - Verify `response.surfaceId === request.a2ui.surfaceId`, verify `actionName` is a valid non-excluded submit action on the surface (or canonical default submit), validate `dataModel` and optional verbatim `text` via `validateA2uiSubmission(request.a2ui, response.dataModel, response.text, { allowNoteOnly: request.class === 'fact' })`, and reject invalid submissions with `NeedsYouError('invalid_input', 400)` without consuming the waiter.
  - Derive frozen `summary = buildA2uiSummary(request.a2ui, validatedDataModel, validatedText)` exclusively on the server, attach frozen `summary` to `ReceiptState` (`newReceipt` / `receiptView`), expose `receipt.summary` in `read()`, and include `{ class, action: 'a2ui_submit', surfaceId, actionName, dataModel, ...(text !== undefined ? { text } : {}), ...(evidence ? { evidence } : {}), summary }` in `toolResult` returned to the waiting owner.
  - Also derive server-side `summary` rows for ordinary non-A2UI Inbox responses (`choose`, `answer`, `clarify`, `manual_observation`) only if needed for History consistency, or keep `summary` additive/nullable (`summary: null` when absent) so existing tests and contracts stay 100% backward compatible.
- **HTTP server pass-through:** `src/extensions/dude/lib/canvas-server.mjs` already routes `POST /api/needs-you/respond` directly to `provider.respond(body, { signal })` with Host/Origin/CSRF, `NEEDS_YOU_LIMITS.bodyBytes`, and post-upgrade write gating; zero new HTTP endpoints are needed (YAGNI).
- **Projection allowlist:** `scripts/build-release.mjs` (`isDudeExtensionRuntimeFile`) already projects all non-test files under `lib/`, so `node scripts/build-dev.mjs` automatically copies `src/extensions/dude/lib/a2ui.mjs` to `.github/extensions/dude/lib/a2ui.mjs`. Update the runtime parity lists in `scripts/build-dev.test.mjs`, `scripts/build-release.test.mjs`, `scripts/dude-canvas-ui/t012-installed-host.mjs`, and `src/skills/dude-work/host-adapter.test.mjs` (if enumerated) to assert byte-exact parity for `lib/a2ui.mjs`.

### 4. All-Internal Reusable Canvas shadcn/ui Renderer SDK (`src/extensions/dude/frontend/a2ui/`)

Authored under `dude-pack-shadcn-specialist` scope (`src/extensions/dude/frontend`), adding zero new npm runtime dependencies and consuming existing owned `components/ui/*` primitives and `styles.css` CSS variables:

- **`src/extensions/dude/frontend/a2ui/catalog.jsx`:**
  - Exports `createDefaultA2uiRendererRegistry(extensions?)` mapping all 15 supported A2UI v1.0 Basic Catalog components onto owned Canvas primitives:
    - `ChoicePicker`:
      - `radio` variant -> owned `RadioGroup` / `RadioGroupItem` rendered as `rev8` flat borderless `.opt` rows (with `<span className="od">` consequence/description text).
      - `checkboxes` variant -> owned `Checkbox` rows inside `<fieldset className="ansf">` + responsive multi-column `.opts.cols` grid.
      - `select` variant -> owned Base UI `Select` (`SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem`) with empty placeholder option and optional client-side search filter for long lists.
      - `chips` variant -> accessible toggle button group (`aria-pressed`) styled with hairline theme tokens (`--dude-border-control`, `--dude-bg-selected`, `--dude-accent-fg`) and `>= 24x24px` targets.
    - `CheckBox` -> owned `Checkbox` + `FieldLabel` / `FieldDescription`.
    - `TextField` -> owned `Input` (single-line / number / email) or `Textarea` (multiline) inside `Field` with `FieldLabel`, `FieldDescription`, and `FieldError`.
    - `Slider` -> accessible `<input type="range">` inside `Field` styled cleanly with Canvas theme CSS variables and live numeric readout (`output`).
    - `DateTimeInput` -> native `<input type="date" | "time" | "datetime-local">` inside `Field` styled with `.dude-input` / theme CSS variables so zero date-picker library bytes are added.
    - `Tabs` -> owned `components/ui/tabs.jsx` (`Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`).
    - `Button` -> owned `components/ui/button.jsx` dispatching surface actions (`onAction`) while rejecting `openUrl` with calm muted degradation.
    - `Column`, `Row`, `List`, `Card`, `Divider` -> restrained flat hairline layout primitives honoring density custom properties (`--d-gap`, `--d-pad`, `--dude-border-default`, `--dude-border-muted`) with zero decorative shadows or gradients.
    - `Text` -> Canvas's safe `Markdown` (`src/extensions/dude/frontend/markdown.jsx`) for formatted markdown variants and semantic headings/captions with zero HTML injection or remote fetches.
    - `Icon` -> closed allowlist of already-bundled `lucide-react` icons (degrading unknown icon names cleanly without external icon requests).
    - `Modal` -> owned `components/ui/dialog.jsx` (`Dialog`, `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogClose`) for focused secondary content.
- **`src/extensions/dude/frontend/a2ui/surface.jsx`:**
  - Exports surface-agnostic `<A2uiSurface surface={...} dataModel={...} onChange={...} onAction={...} registry={...} disabled={...} showValidation={...} fallback={...} />`.
  - Resolves dynamic `{ path }` / `{ call, args }` bindings against `dataModel` via `src/extensions/dude/lib/a2ui.mjs`, evaluates live `evaluateA2uiChecks` inline field errors, handles conditional visibility cleanly, renders degraded/excluded single nodes (`Image`, `Video`, `AudioPlayer`, `openUrl`, unknown component) as calm muted captions (`data-a2ui-degraded="true"`) without discarding sibling controls, and renders `fallback` if the root surface cannot be parsed or rendered.
  - Imports zero Inbox transport, receipt, or `use-canvas-data.js` modules so any future internal Dude view can mount `<A2uiSurface>` directly.

### 5. Thin Inbox UI Adapter (`src/extensions/dude/frontend/needs-you.jsx`, `use-canvas-data.js`, `styles.css`)

- **`src/extensions/dude/frontend/needs-you.jsx`:**
  - For `fact`, `scope_choice`, `onboarding`, and `manual_observation` requests carrying `request.a2ui`:
    - Parse/normalize safely with `parseA2uiSurface`; if valid, render `<A2uiSurface>` inside `rev8`'s hairline `<section className="sinput" aria-labelledby={...}>` with `<div className="sinput-h"><h2 className="lab">Options from {request.owner}</h2></div>`, followed directly by the collapsed optional `<details className="disc sinote">` disclosure labeled `Add a note or custom answer (optional)` (auto-opened when a draft note exists, with 3-row `Textarea` and `rev8` hint noting that a note alone answers `fact` requests while choice requests send the note alongside selections).
    - If `request.a2ui` fails client-side parsing, fall back cleanly to the existing plain-text options (`fields.input.options` / `fields.options`) or an auto-opened free-text note disclosure with a calm muted fallback notice.
    - Keep `permission` and `preview` forms 100% native and unchanged.
  - **Draft preservation & submission:**
    - Store `a2uiModel` alongside `text` and `noteOpen` in `drafts[requestKey(feed, record)]` (managed in tab state); extend `drafted(value)` so non-empty structured edits display `Draft kept` in the Inbox list and survive tab switches and `source_changed` refusals.
    - On `Send response` (or an A2UI `Button` submit action), run `evaluateA2uiChecks` / `validateA2uiSubmission` client-side (allowing note-only `fact` replies when `text.trim()` is non-empty and structured answers are empty), reveal inline field errors on failure without clearing user drafts, and on success send `{ class: cls, action: 'a2ui_submit', surfaceId, actionName, dataModel, ...(text?.trim() ? { text } : {}), ...(manual_observation evidence) }` via `data.respond`.
  - **Frozen `You sent` summary in settled views & `Inbox > History`:**
    - Render server-derived `record.receipt?.summary` as `rev8`'s `<section className="rq-sent" aria-label="You sent"><h3 className="lab">You sent</h3><dl className="kv">...</dl></section>` inside settled request views and History detail (plus concise summary preview in History rows where helpful without crowding).
- **`src/extensions/dude/frontend/use-canvas-data.js`:**
  - Preserve existing one-shot `locks`, `attempts`, `retryable: error.code === 'invalid_input'`, and `connection_lost` -> `uncertain` non-replay semantics; ensure `invalid_input` validation messages from `needs-you.mjs` surface clearly to `RequestForm` without discarding `drafts[selected]`.
- **`src/extensions/dude/frontend/styles.css`:**
  - Add minimal, flat hairline `.sinput`, `.sinput-h`, `.ansf`, `.opts`, `.opts.cols`, `.opt`, `.od`, `.sinote`, `.rq-sent`, `.kv`, and additive A2UI control classes (`chips`, `slider`, `datetime`, degraded-node caption) bound strictly to existing `--dude-*` and `--d-*` theme/density tokens, plus `@media (forced-colors: active)` rules and narrow responsive rules (`360px`, `180px`, `200%` zoom). Zero gradients, blur, or decorative shadows.

### 6. Agent Authoring Guidance, Asset Rebuild, Pins & Acceptance

- **`src/skills/dude-work-intake/SKILL.md` (`## Needs You Handoff`):**
  - Update `### Publish The Request` to direct agents to emit an optional A2UI v1.0 `a2ui` surface by default on `fact`, `scope_choice`, `onboarding`, and `manual_observation` whenever bounded options or structured fields exist; keep required `prompt` and plain-text fallback fields mandatory; explicitly forbid `a2ui` on `permission` and `preview`; and instruct chat-only fallback formatting via the deterministic plain-text formatter with zero raw A2UI JSON.
  - Update `### Return The Result And Acknowledge` to document `action: 'a2ui_submit'` carrying typed `dataModel`, optional verbatim `text`, and server-derived `summary`.
- **`docs/commands.md` (`#### Inbox`):**
  - Document structured A2UI responses inside `Options from <owner>`, the optional note disclosure (including note-only `fact` replies), per-node degradation / fallback behavior, and frozen `You sent` summaries in settled receipts and `Inbox > History`.
- **Deterministic build, projection sync & 5 asset pins:**
  - Run `node scripts/dude-canvas-ui/build.mjs` twice to verify bit-identical `app.css`, `app.js`, and `app.js.LEGAL.txt` with combined `gzip -9 -n <= 358,400` B (target growth well under `15 KB` gzip, preserving generous margin inside the `36,331` B headroom).
  - Run `node scripts/build-dev.mjs` to sync `.github/extensions/dude/**` and `.github/skills/dude-work-intake/SKILL.md`.
  - Update all 5 asset SHA-256/size pins: `scripts/dude-canvas-ui/build.test.mjs`, `scripts/build-dev.test.mjs`, `scripts/dude-canvas-ui/browser.test.mjs`, `scripts/dude-canvas-ui/t011-browser.test.mjs`, and `scripts/dude-canvas-ui/t012-installed-host.mjs`.
- **Acceptance coverage:**
  - Unit/protocol/server tests: `src/extensions/dude/a2ui.test.mjs`, `src/extensions/dude/needs-you.test.mjs`, `src/extensions/dude/canvas-server.test.mjs`.
  - Build/projection tests: `scripts/dude-canvas-ui/build.test.mjs`, `scripts/build-dev.test.mjs`, `scripts/build-release.test.mjs`, `src/skills/dude-work/host-adapter.test.mjs`.
  - Browser CDP tests (`DUDE_CANVAS_BROWSER_REQUIRED=1`): `scripts/dude-canvas-ui/browser.test.mjs` and `scripts/dude-canvas-ui/t011-browser.test.mjs` covering all 15 controls, 13 functions, excluded media/`openUrl` degradation, full-payload fallback, note-only `fact`, `source_changed` draft retention, `You sent` receipts in settled views & History, Clearline/Dude/Strata light & dark, GitHub-app light & dark follow, `1440x900`/`768x900`/`360x900`/`180x450`/`200%` zoom, and `forced-colors: active`.

## Guardrail & Complexity Check

- **YAGNI (governing rule):** Every module, registry seam, component adapter, and function evaluator is actively exercised by `Inbox` and tested directly. No speculative external plugin loader, pack manifest contract, standalone npm package, unused HTTP route, or persistent draft store is introduced.
- **Zero new runtime dependencies & MIT/ISC purity:** Implementing `lib/a2ui.mjs` and `frontend/a2ui/*` on top of existing owned `@base-ui/react`, `lucide-react`, and `marked` keeps `scripts/dude-canvas-ui/package.json` unchanged, avoids `Apache-2.0` / `zod` / `markdown-it` bloat, and stays well inside the `358,400` B combined gzip ceiling (`36,331` B headroom).
- **Core standalone independence:** Zero runtime reads of optional Clearline, Dude, or Strata packs; all structured controls inherit Canvas's baked CSS-variable theme tokens.
- **No dead affordances & native safety preserved:** Excluded media (`Image`, `Video`, `AudioPlayer`) and `openUrl` degrade honestly with zero outbound requests; `permission` and `preview` remain strictly native; `src/extensions/dude/ui/review/*` stays byte-identical.
- **Mandatory UI mockup approval & specialist routing:** Pre-Work design loop reaches explicit user `design_status: approved` on `.dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html` before any `src/` edit; all `src/extensions/dude/frontend` component work routes through `dude-pack-shadcn-specialist`.

## Execution Phases

1. **Pre-Work Design Gate (before `T001`):** Build `.dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html`, verify across all themes/modes/viewports/forced-colors in Chromium, pass independent Reviewer acceptance, and record explicit user approval (`design_status: approved`).
2. **Phase 1 (`T001@9801a2c4` — US1):** Reusable internal A2UI v1.0 protocol core (`lib/a2ui.mjs`), thin Inbox provider contract (`lib/needs-you.mjs`), `.github/` projection sync & runtime-list parity, and protocol/provider/server tests.
3. **Phase 2 (`T002@9802b3d5` — US2):** Reusable internal Canvas shadcn/ui A2UI renderer SDK (`frontend/a2ui/{catalog,surface}.jsx`), thin Inbox UI adapter (`needs-you.jsx`, `use-canvas-data.js`, `styles.css`), asset rebuild under `358,400` B gzip ceiling, `.github/` sync, all 5 asset pins, and focused build/browser tests.
4. **Phase 3 (`T003@9803c4e6` — US3):** UI-first A2UI authoring guidance and chat-fallback docs (`src/skills/dude-work-intake/SKILL.md`, `docs/commands.md`), `.github/` sync, comprehensive multi-theme/responsive/forced-colors/degradation/receipt-history Chromium acceptance coverage, and full build, server, browser, and `dude-lint` verification.
