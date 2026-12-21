# Implementation Plan: Canvas Brainstorming Questions UI

**Owner:** `.dude/ideas/119-canvas-brainstorm-questions.md`
**Spec:** `.dude/specs/119-canvas-brainstorm-questions/spec.md`

Deliver the Canvas brainstorming questions and assumptions UI in two sequential phases inside one cohesive package: Phase 1 (`T000@c9a41e02`) builds, verifies, reviews, and obtains explicit user approval via Canvas Review on a standalone offline HTML mockup at `.dude/specs/119-canvas-brainstorm-questions/design/canvas-brainstorm-questions.html`; Phase 2 implements the deterministic ledger parser, index counts, bounded `brainstorm` session handoff, and Spec Lead Markdown conventions (`T001@d7b52f18`), followed by the approved shadcn/ui Canvas frontend, bundle rebuild, gzip budget management, integrity pin synchronization, real-browser testing, and Design Close Protocol (`T002@e8c63a24`).

The specification passed the definition gate before planning: all fifteen requirements (`FR-001`-`FR-015`) are technology-agnostic and testable, all visual and functional success criteria (`VSC-001`-`VSC-005`, `SC-001`-`SC-006`) are measurable, and zero unresolved clarification markers remain. Because `design_status` is `exploring`, explicit user approval (`design_status: approved`) on the Phase 1 mockup gates all Phase 2 code edits. This plan contains zero active objective registry regions.

## Technical Context

**Language/Version**: JavaScript (ES Modules, `@ts-check` JSDoc) and React `19.2.8` JSX on Node.js `>=24`, static Tailwind CSS v4 stylesheet (`src/extensions/dude/frontend/styles.css`), plus one standalone offline Phase 1 HTML mockup under `.dude/specs/119-canvas-brainstorm-questions/design/`
**Primary Dependencies**: Existing scoped Canvas UI stack under `scripts/dude-canvas-ui/package.json` (`react`, `react-dom`, `@base-ui/react`, `lucide-react`, `clsx`, `tailwind-merge`, `esbuild`, `tailwindcss`); zero new npm dependencies and zero runtime or build-time dependency on optional installed packs
**Storage**: Canonical `.dude/ideas/<NNN>-<slug>.md` ledgers read through `src/extensions/dude/lib/projection.mjs` (read-only from Canvas); tab-local unsent drafts held in React memory (`itemViews` in `app.jsx` keyed by `[rootKey, ideaPath, specPath]`); zero new workspace state files, preference keys, or HTTP endpoints
**Testing**: `node --test` running `src/extensions/dude/projection.test.mjs`, `src/extensions/dude/needs-you.test.mjs`, `src/extensions/dude/canvas-server.test.mjs`, `scripts/dude-canvas-ui/build.test.mjs`, `scripts/build-dev.test.mjs`, `scripts/build-release.test.mjs`, `scripts/current-format-contract.test.mjs`, real headless Chromium CDP (`DUDE_CANVAS_BROWSER_REQUIRED=1`) on Phase 1 mockup checks plus `scripts/dude-canvas-ui/browser.test.mjs`, `scripts/dude-canvas-ui/t011-browser.test.mjs`, and `scripts/dude-canvas-ui/t012-installed-host.mjs`, visual screenshot comparison against the approved Phase 1 mockup, and `node .github/skills/dude-lint/lint.mjs .`
**Target Platform**: GitHub Copilot desktop app embedded iframe Canvas (macOS and Windows) served by the local loopback HTTP server, plus Linux CI validation (GNU `gzip`)
**Project Type**: Embedded desktop-app web extension (Node.js projection & Needs You provider + React/owned shadcn/ui Base UI frontend + static Tailwind CSS v4 `app.css` + esbuild `app.js`) + core skill/agent Markdown instructions projected via `scripts/build-dev.mjs`
**Performance Goals**: Zero extra disk reads during `readWorkIndex` (reuse `base.ideaBytes` already captured by `discoveryProjection`); linear-time bounded Markdown scanning in `projection.mjs`; deterministic `app.js` + `app.css` builds preserving `>= 1,024` B (target `>= 2,048` B) combined `gzip -9 -n` headroom beneath `APP_GZIP_BUDGET_BYTES` across macOS BSD `gzip` and Linux GNU `gzip`
**Constraints**: Mandatory Phase 1 UI mockup approval gate (`exploring` -> `proposed` -> `approved`) before any Phase 2 code edit; route frontend component work in `src/extensions/dude/frontend` through `dude-pack-shadcn-specialist` (`.dude/memory/decisions.md`); keep `projection.contexts` untouched by answer edits (preserving `projection.test.mjs:875`); keep existing `{ action: 'brainstorm', target, note }` callers 100% backward-compatible; preserve every contract assertion in `scripts/current-format-contract.test.mjs`; zero direct workspace file writes from Canvas; synchronize all five `app.js` SHA-256 pins and both `app.css` SHA-256 pins

## Upstream References & Continuity

Read-only upstream context informing this plan (historical evidence never substitutes for Phase 1 approval or fresh verification of `119`):

- `.dude/ideas/052-dude-canvas-ui.md` and `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`: broader Canvas workspace baseline.
- `.dude/specs/089-dude-canvas-redesign/spec.md` and `.dude/specs/089-dude-canvas-redesign/design/source/src/{r5-item.js,r5-work.js,r5.css}`: origin of `Recorded questions and assumptions`, `Inbox` separation, and secondary counts across Status, Timeline, and Workbench; `119` supersedes the shipped count-only placeholder (`feature-view.jsx:442-443` and static assertion `scripts/dude-canvas-ui/build.test.mjs:1285`) and `089` Round 5's `Answer in a note` jump (`D1`-`D3`).
- `.dude/specs/113-canvas-inbox-permission-form/{spec.md,plan.md,tasks.md}`: canonical hybrid design+software pattern, flat 1px Clearline hairline disclosure conventions, `forced-colors: active` handling, and Canvas asset pin synchronization discipline.

## Architecture & Module Boundaries

### 1. Deterministic Ledger Parser & Projection Schema (`src/extensions/dude/lib/projection.mjs`)

Replace the narrow single-line regex in `countOpenQuestions` (`projection.mjs:785-819`) with one bounded, deterministic parser `parseBrainstormLedger(bytes, ideaPath)` built strictly on `scanMarkdownVisibility(bytes, ideaPath, 'generic')` (ignoring fenced code blocks and hidden syntax consistently with `dude-engine`). Retain `countOpenQuestions(bytes)` as a thin delegate returning `parseBrainstormLedger(bytes, 'selected idea').questions.counts?.unanswered ?? null` so `unansweredQuestions` preserves its exact `number | null` contract across all existing callers and tests.

**Bounds:**
- `MAX_BRAINSTORM_QUESTIONS = 64`
- `MAX_BRAINSTORM_OPTIONS = 12` (matching `NEEDS_YOU_LIMITS.options`)
- `MAX_BRAINSTORM_ASSUMPTIONS = 64`
- `MAX_BRAINSTORM_FIELD_CHARS = 4_096` (per prompt, answer, recommendation, rationale, option text, or assumption entry, with lossless truncation only past cap)
- `MAX_BRAINSTORM_FALLBACK_CHARS = 8_192` (for raw unrecognized-section excerpts, paired with `truncated: boolean`)

**`## Open Questions` grammar:**
1. Locate the unique `^ {0,3}##[ \t]+Open Questions(?:[ \t]+#+)?[ \t]*$` heading; stop at the next `^ {0,3}##[ \t]+\S`, `<!-- dude:managed:start -->`, or EOF. Zero or multiple headings produce `{ state: 'unavailable', items: [], counts: null, truncated: false, rawExcerpt: null }`.
2. Scan top-level numbered entries matching `^ {0,3}(\d+)\.[ \t]+(\S.*)$`. Ignore optional `^ {0,3}###[ \t]+` subheadings (such as `### Active` / `### Resolved` in existing ledgers) as structural dividers so they never bleed into a prior question's answer.
3. When zero numbered entries are found:
   - If trimmed non-blank content (ignoring blank lines) is empty or matches `/^(?:-\s*)?None\.?$/i` or `/^No (?:current )?open questions\b/i` -> `{ state: 'parsed', items: [], counts: { total: 0, answered: 0, unanswered: 0 }, truncated: false, rawExcerpt: null }`.
   - Otherwise -> `{ state: 'fallback', items: [], counts: null, truncated: false, rawExcerpt: { text, truncated } }` (yielding `unansweredQuestions: null`, never fabricating `0`).
4. Inside each numbered entry (lines until the next top-level numbered entry, `###` subheading, or section end), run a linear state machine over `prompt | options | recommendation | rationale | answer | ignored`:
   - **Prompt (`prompt`):** Captures the numbered line text plus any indented non-blank continuation lines before the first recognized sub-field marker. Does **not** require a trailing `?`, fixing multi-sentence questions ending in `.` (for example `.dude/ideas/017-ship-command.md` and `.dude/ideas/041-pack-discovery-metadata.md`).
   - **Recognized sub-field markers** (optional leading whitespace, optional `- ` or `* ` bullet, optional `**...**` bold wrapper, case-insensitive label, optional space after `:` so `Answer:yes` in `.dude/ideas/014-...` parses cleanly):
     - `Answer:` -> `^[ \t]*(?:[-*][ \t]+)?(?:\*\*)?Answer:(?:\*\*)?[ \t]*(.*)$` — captures inline text plus indented continuation lines (including multi-line paragraphs or nested bullets). Whitespace-only content resolves to `answer: null` (strictly unanswered).
     - `Options:` -> `^[ \t]*(?:[-*][ \t]+)?(?:\*\*)?Options:(?:\*\*)?[ \t]*(.*)$` — captures indented bullet items (`^[ \t]+[-*][ \t]+(\S.*)$`) up to `MAX_BRAINSTORM_OPTIONS`. Each bullet parses optional bold lead-in (`^\*\*(.+?)\*\*[ \t]*(?:[:—–-][ \t]+(.+))?$`) into `{ label, detail }`, or plain `{ label: raw, detail: null }`.
     - `Recommendation:` -> `^[ \t]*(?:[-*][ \t]+)?(?:\*\*)?Recommendation:(?:\*\*)?[ \t]*(.*)$` — captures advisory proposed answer (single-line or indented multi-line continuation).
     - `Rationale:` -> `^[ \t]*(?:[-*][ \t]+)?(?:\*\*)?Rationale:(?:\*\*)?[ \t]*(.*)$` — attaches concise rationale text to `recommendation.rationale` when `Recommendation:` is present (or inline continuation if no separate `Rationale:` marker is used).
     - Any other indented labeled note such as `Working assumption:` (`.dude/ideas/027-...`) does **not** set `answer`, leaving `answer: null` and keeping the question counted as unanswered.
5. **Strict user-answer counts:** `total = allParsedQuestionsCount`, `answered = itemsWithNonNullAnswer`, `unanswered = total - answered`. Advisory recommendations never increment `answered` or decrement `unanswered`.

**`## Assumptions` grammar:**
1. Locate the unique `^ {0,3}##[ \t]+Assumptions(?:[ \t]+#+)?[ \t]*$` heading; stop at the next `^ {0,3}##[ \t]+\S`, `<!-- dude:managed:start -->`, or EOF. Zero or multiple headings produce `{ state: 'unavailable', items: [], truncated: false, rawExcerpt: null }`.
2. Detect empty placeholders cleanly: empty text or single-line match against `/^(?:-\s*)?(?:None\.?|No (?:additional )?(?:user-supplied |user )?assumptions(?: (?:recorded|supplied|have been provided))?\.?)$/i` -> `{ state: 'parsed', items: [], truncated: false, rawExcerpt: null }`.
3. Parse top-level list entries (`^ {0,3}(?:[-*]|\d+\.)[ \t]+(\S.*)$` plus indented continuation lines) into `{ index: 1..N, text }`, ignoring structural `###` subheadings and short lead-in disclaimers ending in `:` before the first list item.
4. If non-empty non-placeholder text contains zero list entries (such as plain explanatory paragraphs in `.dude/ideas/092-...`), return `{ state: 'fallback', items: [], truncated: false, rawExcerpt: { text, truncated } }` so Canvas shows the recorded prose cleanly while still permitting `+ Add assumption`.

**Projection & Work Index placement:**
- **Selected projection (`readNowProjection`):** Keep `unansweredQuestions: number | null` unchanged for backward compatibility, and add `brainstorm: { source: { path: idea.ideaPath }, questions, assumptions }` (initialized to `null` in `projectionBase()` and populated across all selected projection return branches — `resolved`, `draft`, `defined` lightweight, `defined` tracked, and degraded/conflict paths where `ideaBytes` was read).
- **Work index (`readWorkIndex`):** Compute `questionCounts: { total, answered, unanswered } | null` per item from the already-captured `base.ideaBytes.get(context.ideaPath)` (zero extra disk reads) and attach it to `index.items[]`. **Do not** add question counts to `discoveryProjection` / `projection.contexts[]`, preserving the invariant verified by `src/extensions/dude/projection.test.mjs:875` that editing an answer does not alter `projection.contexts`. Because `sources` already tracks each `Idea` file's SHA-256 `contentIdentity`, index freshness and conflict checks cover `questionCounts` automatically.

### 2. Bounded Session Handoff (`src/extensions/dude/lib/needs-you.mjs` & `canvas-server.mjs`)

Extend the existing closed `brainstorm` action on `POST /api/actions/lifecycle` rather than adding a new HTTP route or weakening the data-vs-instruction boundary:

- Keep `{ action: 'brainstorm', target, note }` (from `Keep brainstorming`) 100% unchanged so every existing `needs-you.test.mjs` and `canvas-server.test.mjs` test passes untouched.
- Allow one optional bounded `brainstorm` property in `parseLifecycleActionBody` **strictly when `action === 'brainstorm'`** (reject on all other 7 lifecycle actions, and forbid combining unknown keys):
  - **`mode: 'update'`** (single answer, answer revision, assumption add/edit, or combined multi-item batch):
    - `answers`: optional array (`0..32`) of `{ number: int(1..999), prompt: text(<= 2_048), text: text(<= 8_192), action: 'answer' | 'edit' }`, rejecting duplicate `number` entries inside one batch.
    - `assumptions`: optional array (`0..32`) of `{ action: 'add', text: text(<= 4_096) }` or `{ action: 'edit', index: int(1..999), previousText: text(<= 4_096), text: text(<= 4_096) }`.
    - Require `(answers?.length ?? 0) + (assumptions?.length ?? 0) >= 1`.
    - Overall request remains bounded by `NEEDS_YOU_LIMITS.bodyBytes` (`128 KiB`).
  - **`mode: 'recommend'`** (advisory recommendation only):
    - `scope`: `'question'` (requires `number: int(1..999)` and `prompt: text(<= 2_048)`) or `'all_open'` (forbids `number` and `prompt`).
    - `guidance`: optional `text(<= 4_096)`.
    - Strictly forbids `answers` and `assumptions`.
- **Trusted prompt instructions (`lifecyclePrompt` in `needs-you.mjs`):**
  - When `brainstorm` is absent -> emit the exact existing `brainstorm` instruction verbatim.
  - When `brainstorm.mode === 'update'` -> emit a trusted Canvas instruction directing Dude to delegate a normal `brainstorm` refresh to Spec Lead to record each literal user answer/edit under its matching numbered item in `## Open Questions` and each literal assumption addition/edit in `## Assumptions` verbatim, preserving all other user-controlled text, appending one `## Coordinator Log` event, and continuing brainstorming without defining or executing.
  - When `brainstorm.mode === 'recommend'` -> emit a trusted Canvas instruction directing Dude to delegate a recommendation-only `brainstorm` refresh to Spec Lead to record ONLY advisory `Recommendation:` (and concise `Rationale:`) beneath the requested unanswered question(s) in `## Open Questions`, leaving `Answer:` blank, preserving all existing user answers and user-controlled text verbatim, and never recording a recommendation as a user answer.
  - Serialize `brainstorm` strictly inside the literal JSON data payload under `kind: 'dude_canvas_lifecycle_action'`, keeping every user string isolated as data, never shell/routing overrides.
- `canvas-server.mjs` already delegates `/api/actions/lifecycle` JSON parsing (up to `NEEDS_YOU_LIMITS.bodyBytes`), origin/content-type checks, write-gate enforcement, and provider dispatch directly to `provider.requestLifecycleAction(body)`, requiring no route duplication (touch `canvas-server.mjs` only if status/error mapping requires adjustment, and add integration tests in `src/extensions/dude/canvas-server.test.mjs`).

### 3. Brainstorm Workflow Instructions (`src/skills/dude-feature-definition/SKILL.md` & `src/agents/dude-spec-lead.agent.md`)

- Update `## Brainstorm` in `src/skills/dude-feature-definition/SKILL.md`:
  - Document the additive, optional sub-fields under numbered items in `## Open Questions`: `Options:` (indented `- ` discrete choice bullets; omit when open-ended; no migration of existing ledgers) and `Recommendation:` (advisory proposal plus optional concise `Rationale:`).
  - Document the advisory ownership rule: `Recommendation:` is Spec Lead advisory content, never a user-controlled `Answer:`. On a recommendation-only refresh (for one open question or all open questions), write or refresh only `Recommendation:` / `Rationale:` under unanswered questions, leave `Answer:` blank, preserve every existing user answer, `## Idea`, and `## Assumptions` verbatim, and append one `## Coordinator Log` brainstorm event.
  - Document handling structured Canvas `brainstorm` update payloads: record literal user answers, answer edits, and assumption additions/edits faithfully in `## Open Questions` / `## Assumptions`, append one `## Coordinator Log` event, and do not define or execute.
- Add one concise reinforcement bullet in `src/agents/dude-spec-lead.agent.md` (`## Required Workflow`) stating that `Options:` and `Recommendation:` sub-fields stay advisory, recommendation-only refreshes leave `Answer:` blank, and existing user answers and `## Assumptions` remain preserved verbatim.
- Preserve every exact contract line verified by `scripts/current-format-contract.test.mjs`, then run `node scripts/build-dev.mjs` to project `.github/skills/dude-feature-definition/SKILL.md` and `.github/agents/dude-spec-lead.agent.md`.

### 4. Frontend Component Architecture (`src/extensions/dude/frontend/*`, routed to `dude-pack-shadcn-specialist`)

Reuse already-bundled shadcn/ui primitives (`Button`, `Textarea`, `Field`, `FieldLabel`, `RadioGroup`, `Spinner`, `Notice`, native `<details className="dude-disclosure">`) so zero new npm dependencies enter `app.js`.

- **`src/extensions/dude/frontend/use-canvas-data.js`:** Extend `lifecycleAction({ action, target, confirmed, note, brainstorm } = {})` to include `brainstorm` in the posted JSON body only when defined (keeping existing callers' request bytes unchanged).
- **`src/extensions/dude/frontend/brainstorm-questions.jsx` (new focused module imported by `feature-view.jsx`):**
  - Renders `Recorded questions and assumptions`, accepting `{ data, row, p, view, onView, onInbox, onKeepBrainstorming }`.
  - **Lifecycle disclosure:** Expanded `<section className="dude-section">` while `stage === 'Captured'`; collapsed `<details className="dude-disclosure">` once `Defined`, `In progress`, `Blocked`, `Completed`, or `Closed`, with answered/unanswered summary in `<summary>`.
  - **Header & boundary notice:** Summary counts, `Recommend for all open` button (with inline optional guiding note composer when `unanswered > 0`), shortcut action to open `Keep brainstorming` for open-ended notes, and explicit Inbox boundary text (`Recorded brainstorming questions are not Inbox requests...`).
  - **Question items:** Number badge (`Q{n}`), full prompt text (rendered safely without `dangerouslySetInnerHTML`), non-color-only status pill (`Answered` / `Unanswered`), read-by-default recorded answer with compact `Edit`, superseded earlier recommendation tucked behind a secondary `<details>` once answered, distinct advisory recommendation surface (`Dude's recommendation · advisory, not recorded as your answer` with `Use recommendation`, `Edit`, `Write my own`), optional clickable choices (`RadioGroup` / option buttons + `Custom answer` toggle), inline free-text `<Textarea>`, `Send answer`, `Add to batch` / `In batch`, and `Ask Dude to recommend` (with optional guiding note).
  - **Pending batch bar:** Visible whenever `>= 1` answers, edits, or assumption changes are staged, showing exact counts, `Send all (N)` primary button, and `Clear batch`.
  - **Assumptions subsection:** Lists recorded assumptions with compact read-by-default `Edit`, empty state or raw fallback excerpt when unrecognized, and `+ Add assumption` inline form supporting immediate send or `Add to batch`.
  - **Draft preservation & read-back:** Store all unsent drafts inside `view.bq` (backed by `itemViews[itemScope]` in `app.jsx`), so drafts survive switching Canvas tabs on the same work item and survive blocked, busy, disconnected, refused, or uncertain send attempts. Clear only submitted items on confirmed `sent`, and compare `fingerprint(data, row, p)` (which already includes the `Idea` source SHA-256 `contentIdentity`) to flip `Sent to Dude. Waiting for recorded workspace update...` -> `Recorded update read back` only on healthy canonical reread.
- **`src/extensions/dude/frontend/feature-view.jsx`:**
  - Replace the single-sentence `Recorded questions` placeholder (`lines 442-443`) with `<BrainstormQuestions ... />`, wiring `onKeepBrainstorming` to open `StatusCard`'s `Keep brainstorming` composer.
  - Surface canonical open-question context inside `StatusCard` when `stage === 'Captured'` and `p?.brainstorm?.questions?.counts?.total > 0` (never inventing `0` when unavailable/fallback).
  - Update `lifecycleSteps` (`Captured` step subtitle) to reflect accurate parsed open-question counts (`p?.brainstorm?.questions?.counts` / `p?.unansweredQuestions`).
- **`src/extensions/dude/frontend/workbench.jsx`:**
  - Map `questionCounts: item?.availability.state === 'current' ? item.questionCounts ?? null : null` in `rowsFor(data)`.
  - On `Captured` rows (List and Board views) where `row.questionCounts?.unanswered > 0`, render `{plural(row.questionCounts.unanswered, 'open question')}` cleanly in `.dude-meta` without touching `Waiting for you` (`Inbox`) flags.
- **`src/extensions/dude/frontend/styles.css`:**
  - Add minimal flat 1px Clearline hairline styles (`.dude-bq-*`) using existing Canvas CSS variables (zero gradients, zero backdrop blur, zero decorative shadows, zero card-in-card nesting), place any narrow-button wrapping overrides unlayered after `@layer utilities` and strictly before `@media (forced-colors: active)`, and add crisp `1px solid CanvasText` rules under `@media (forced-colors: active)` for question items, advisory recommendation surfaces, option controls, batch bar, and disclosures.

### 5. Gzip Budget & Asset Pin Synchronization Plan

- **HEAD (`6ff4c73`) baseline:** Combined `gzip -9 -n` is `397,856 B` (`app.js` raw `1,244,741 B` / gzip `375,663 B`, `app.css` raw `139,675 B` / gzip `22,193 B`), against `APP_GZIP_BUDGET_BYTES = 399_360` (`390 KiB`, `1,504 B` headroom).
- **Disciplined size strategy:**
  1. Reuse existing bundled shadcn/ui primitives and Canvas CSS custom properties so bundle growth stays minimal (estimated `~3.5-5.5 KiB` combined gzip for the full `Recorded questions and assumptions` UI, choices, advisory recommendations, batch bar, assumptions CRUD, and styles, with zero new npm packages).
  2. Run `node scripts/dude-canvas-ui/build.mjs` twice to verify bit-identical output and measure exact `gzip -9 -n` bytes of `app.js` + `app.css`.
  3. Because current headroom (`1,504 B`) is smaller than the legitimate UI feature delta, explicitly recalibrate `APP_GZIP_BUDGET_BYTES` in `scripts/dude-canvas-ui/build.test.mjs` to the smallest clean KiB boundary keeping `>= 2,048 B` (strictly `>= 1,024 B` minimum) of cross-platform BSD/GNU `gzip -9 -n` headroom above the measured combined bytes (expected `~404-408 KiB`), documenting the exact before/after byte delta in the inline comment just as Feature `117` did.
- **Exact pin & static-contract updates:**
  - Run `node scripts/build-dev.mjs` after `build.mjs` to project rebuilt `app.js`, `app.css`, and `app.js.LEGAL.txt` into `.github/extensions/dude/ui/assets/`.
  - Update all **5 `app.js` SHA-256 pins**:
    1. `scripts/build-dev.test.mjs`
    2. `scripts/dude-canvas-ui/build.test.mjs` (plus raw byte size)
    3. `scripts/dude-canvas-ui/browser.test.mjs`
    4. `scripts/dude-canvas-ui/t011-browser.test.mjs`
    5. `scripts/dude-canvas-ui/t012-installed-host.mjs`
  - Update both **`app.css` SHA-256 pins**:
    1. `scripts/dude-canvas-ui/build.test.mjs` (plus raw byte size)
    2. `scripts/dude-canvas-ui/t012-installed-host.mjs`
  - Update the superseded `089` single-sentence placeholder check in `scripts/dude-canvas-ui/build.test.mjs:1285` (`assertT011CurrentWorkAuthority`) to verify the new `Recorded questions and assumptions` Inbox boundary contract instead of the retired `answer with Keep brainstorming.` placeholder line, and confirm `git grep <old hash>` finds zero stale pins.

## Guardrail Checks

- **YAGNI / Simplicity:** Zero new HTTP routes, zero new npm dependencies, zero new persistent state files, zero ledger migration scripts, and zero A2UI duplication on `Overview`; extends the existing `brainstorm` lifecycle action and `projection.mjs` reader directly.
- **Mandatory UI mockup approval gate:** Phase 1 (`T000@c9a41e02`) requires multi-theme/accessibility verification, independent review, `design_status: proposed`, and explicit user approval via Canvas Review (`design_status: approved`) before any Phase 2 edits (`T001@d7b52f18`, `T002@e8c63a24`).
- **Core runtime independence:** Mockup and shipped UI read zero files from optional installed packs; Canvas themes and tokens live in committed core sources.
- **Functional Realism:** Zero dead controls or invented sample counts in either the Phase 1 mockup or shipped Canvas.
- **Specialist routing:** Frontend component edits in `src/extensions/dude/frontend/*` route through `dude-pack-shadcn-specialist`.
- **Deterministic parsing & testing:** All Markdown parsing, counting, batch validation, and gzip budget assertions use deterministic Node scripts and real headless Chromium CDP checks before any human host smoke handoff.

## Phased Delivery Plan

1. **Phase 1 — Design Mockup & Explicit Approval Gate (`T000@c9a41e02`):** Author the standalone offline HTML mockup at `.dude/specs/119-canvas-brainstorm-questions/design/canvas-brainstorm-questions.html` covering every buildable state (`Captured` expanded, `Defined` collapsed disclosure, optional choices + custom answer, upfront advisory recommendations + on-demand recommendation requests, inline answer/assumption editing, pending batch bar, secondary counts, empty/fallback/busy/read-back states); verify interactively in headless Chromium across all 9 theme modes, `forced-colors: active`, `1440x900`, `768x900`, `360x900`, and `200%` zoom; inspect screenshots; obtain independent Reviewer approval; settle `design_status: proposed`; publish via Canvas Review (`dude_needs_you` `class: "preview"`) and record explicit user approval (`design_status: approved`).
2. **Phase 2A — Backend Projection, Session Handoff & Brainstorm Workflow Docs (`T001@d7b52f18`, depends on `T000@c9a41e02`):** Implement `parseBrainstormLedger`, `brainstorm` selected projection, and `questionCounts` work-index enrichment in `projection.mjs`; add bounded optional `brainstorm` (`update` / `recommend`) payload support on `LIFECYCLE_ACTIONS.brainstorm` in `needs-you.mjs`; update `src/skills/dude-feature-definition/SKILL.md` and `src/agents/dude-spec-lead.agent.md`; run `node scripts/build-dev.mjs`; pass unit and contract test suites.
3. **Phase 2B — Approved Canvas UI, Asset Rebuild, Pins, Browser Verification & Design Close (`T002@e8c63a24`, depends on `T001@d7b52f18`):** Implement the approved UI (`brainstorm-questions.jsx`, `feature-view.jsx`, `workbench.jsx`, `use-canvas-data.js`, `styles.css`) via `dude-pack-shadcn-specialist`; rebuild deterministically twice (`build.mjs`), recalibrate `APP_GZIP_BUDGET_BYTES` keeping `>= 1,024` B (target `>= 2,048` B) cross-platform margin, project via `build-dev.mjs`, synchronize all 5 `app.js` and 2 `app.css` pins and update `build.test.mjs:1285`; add and execute headless Chromium interactive browser verification (`browser.test.mjs`, `t011-browser.test.mjs`, `t012-installed-host.mjs`), complete Design Close Protocol screenshot comparison against the approved Phase 1 mockup across all themes and breakpoints, obtain independent Tester and Code Reviewer acceptance, and confirm `node .github/skills/dude-lint/lint.mjs .` reports zero failures.
