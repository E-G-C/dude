# Implementation Plan: Canvas Inbox Request Titles and Bodies

**Owner:** `.dude/ideas/114-canvas-inbox-request-titles.md`
**Spec:** `.dude/specs/114-canvas-inbox-request-titles/spec.md`

Deliver bounded 60-character Inbox request titles and dedicated request body rendering in three serial, design-gated phases: Phase 1 (`T000@4c8a2f19`) builds, verifies, reviews, and obtains explicit user approval via Canvas Review on a standalone offline HTML mockup at `.dude/specs/114-canvas-inbox-request-titles/design/inbox-request-titles.html`; Phase 2 (`T001@9e3d7b51`) extends the existing Needs You request schema and flat SDK tool parameters in `src/extensions/dude/lib/needs-you.mjs` with an optional 60-character `title` field, adds a shared deterministic display helper for legacy `prompt`-only fallback, updates producer guidance in `src/skills/dude-work-intake/SKILL.md`, and adds unit/contract tests in `src/extensions/dude/needs-you.test.mjs`; Phase 3 (`T002@6f1b8d42`) applies the approved title-and-body UI in `src/extensions/dude/frontend/needs-you.jsx`, `src/extensions/dude/frontend/review.jsx`, and `src/extensions/dude/frontend/styles.css` (via `dude-pack-shadcn-specialist`), rebuilds and projects Canvas assets with updated SHA-256/size pins and safe gzip headroom, updates affected tests, and completes independent verification and Design Close Protocol.

The specification passed the definition gate before planning: all ten functional requirements (`FR-001`–`FR-010`) are technology-agnostic and testable, all visual and functional success criteria (`VSC-001`–`VSC-004`, `SC-001`–`SC-005`) are measurable, and zero unresolved clarification markers remain. Because `design_status` is `exploring`, explicit user approval (`design_status: approved`) in Phase 1 is mandatory before any production edits begin. This plan contains no active `ObjectiveRegistry` region.

## Technical Context

**Language/Version**: JavaScript (ES Modules, `@ts-check` JSDoc) and React `19.2.8` JSX on Node.js `>=24`, static Tailwind CSS v4 stylesheet (`src/extensions/dude/frontend/styles.css`), plus one standalone offline Phase 1 HTML mockup under `.dude/specs/114-canvas-inbox-request-titles/design/`
**Primary Dependencies**: Existing scoped Canvas UI stack under `scripts/dude-canvas-ui/package.json` (`react`, `react-dom`, `@base-ui/react`, `lucide-react`, `clsx`, `tailwind-merge`, `esbuild`, `tailwindcss`); zero new npm dependencies and zero runtime or build-time dependency on optional installed packs
**Storage**: Unchanged (transient in-memory provider records in `src/extensions/dude/lib/needs-you.mjs`; zero new state files, preference keys, or HTTP endpoints)
**Testing**: `node --test` running `src/extensions/dude/needs-you.test.mjs`, `scripts/dude-canvas-ui/build.test.mjs`, `scripts/build-dev.test.mjs`, `scripts/build-release.test.mjs`, `scripts/current-format-contract.test.mjs`, real headless Chromium CDP (`DUDE_CANVAS_BROWSER_REQUIRED=1`) on Phase 1 mockup checks plus `scripts/dude-canvas-ui/browser.test.mjs`, `scripts/dude-canvas-ui/t011-browser.test.mjs`, and `scripts/dude-canvas-ui/t012-installed-host.mjs`, visual screenshot comparison against the approved Phase 1 mockup, and `node .github/skills/dude-lint/lint.mjs .`
**Target Platform**: GitHub Copilot desktop app embedded iframe Canvas (macOS and Windows) served by the local loopback HTTP server, plus Linux CI validation (GNU `gzip`)
**Project Type**: Embedded desktop-app web extension (Node.js provider + React/owned shadcn/ui Base UI frontend + static Tailwind CSS v4 `app.css` + esbuild `app.js`)
**Performance Goals**: Preserve comfortable multi-hundred-byte margin above `scripts/dude-canvas-ui/build.test.mjs`'s `> 10,000` B combined `app.js` + `app.css` deterministic `gzip -9 -n` headroom floor under `APP_GZIP_BUDGET_BYTES` (`358,400` B) across macOS BSD `gzip` and Linux CI GNU `gzip`
**Constraints**: Mandatory Phase 1 UI mockup approval gate (`exploring` -> `proposed` -> `approved`) before any production UI source edit; route component work in `src/extensions/dude/frontend` through `dude-pack-shadcn-specialist` (`.dude/memory/decisions.md`); keep `NEEDS_YOU_PARAMETERS` flat `type: "object"` trees with zero `oneOf`/`anyOf`/`not` combinators (`.dude/memory/lessons.md`); preserve every existing security binding, native `permission`/`preview` boundary, and deletion-falsifier sentence in `src/skills/dude-work-intake/SKILL.md`; preserve the prior uncommitted 11-file CSS pass in the worktree without reverting unrelated edits or treating it as design approval

## Upstream References & Compatibility

Read-only context applied by this plan (upstream approvals and historical runs are context only and never substitute for Phase 1 approval or fresh verification of `114`):

- `.dude/ideas/052-dude-canvas-ui.md` and `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`: broader Canvas workspace continuity baseline.
- `.dude/specs/057-dude-canvas-needs-you/spec.md`: Needs You provider architecture, request classes, staleness checks, and receipt/acknowledgment contract (preserved unchanged).
- `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`, `.dude/specs/098-canvas-inbox-a2ui-input/spec.md`, and `.dude/specs/113-canvas-inbox-permission-form/spec.md`: flat 1px Clearline hairline Inbox visual system, A2UI structured input, and click-first native `permission` approval surface (all preserved; `114` harmonizes title-and-body hierarchy above those surfaces).
- **Existing uncommitted worktree baseline:** The worktree currently holds an unapproved 16px `.dude-request-title` CSS pass across 11 modified UI/test files (including `scripts/dude-canvas-ui/build.test.mjs` asserting `<h1 className="dude-title dude-request-title">{request.prompt}</h1>`). Phase 3 preserves unrelated worktree changes and updates only the assertions and styles directly governed by the Phase 1 approved direction.

## Schema & Compatibility Contract

No separate supporting `contracts/schemas.md` file is needed; this section is the authoritative contract for `114`:

1. **Provider limit constant (`src/extensions/dude/lib/needs-you.mjs`):**
   - Add `titleChars: 60` to `NEEDS_YOU_LIMITS` (automatically surfaced to Canvas via `data.needs.limits`).
2. **Runtime validation (`parseRequest` in `src/extensions/dude/lib/needs-you.mjs`):**
   - Update `object(value, [...required], ['a2ui', 'title'])` so `title` is an optional property on `RequestBase` across all six request classes (`onboarding`, `fact`, `preview`, `manual_observation`, `permission`, `scope_choice`).
   - Add `requestTitle(value)`:
     - Require `typeof value === 'string'`.
     - Require `value.trim().length > 0`.
     - Reject control characters and line breaks (`!/[\p{Cc}\u2028\u2029]/u.test(value)`).
     - Require `[...value].length <= NEEDS_YOU_LIMITS.titleChars` (60 Unicode code points) and `Buffer.byteLength(value) <= 256` (defensive byte cap well above 60 4-byte code points).
     - Throw `NeedsYouError('invalid_input', 400)` on any violation — never silently truncate or mutate `title`.
   - When `title` is supplied, attach `title: requestTitle(record.title)` to `base`; when omitted, omit `title` from `base` so legacy request fingerprints (`digest(requestJson)`) and existing caller payloads remain byte-identical.
   - Keep `prompt: text(record.prompt)` required (`1..NEEDS_YOU_LIMITS.textBytes`) as the request body, and keep `whyHuman`, `unblocks`, `blocking`, `fields`, `a2ui`, and all response/receipt/acknowledgment schemas unchanged.
3. **Flat SDK tool JSON Schema (`NEEDS_YOU_PARAMETERS` in `src/extensions/dude/lib/needs-you.mjs`):**
   - Add `const titleSchema = { type: 'string', minLength: 1, maxLength: NEEDS_YOU_LIMITS.titleChars };`
   - Add `title: titleSchema` to `requestSchema.properties` (kept out of `requestSchema.required` for backward compatibility).
   - Zero `oneOf`, `anyOf`, or `not` combinators (verified by the existing recursive flat-schema test in `src/extensions/dude/needs-you.test.mjs`).
4. **Shared deterministic display fallback helper (pure JS, bundled cleanly into frontend and importable by tests):**
   - Provide a small pure helper `resolveRequestDisplay(request, maxChars = 60)` (e.g., in `src/extensions/dude/lib/request-display.mjs` or exported from a small frontend/shared utility imported by both `needs-you.jsx` and `review.jsx` without pulling Node-only modules into the browser bundle):
     - If `typeof request.title === 'string' && request.title.trim().length > 0`:
       - `title = request.title.trim()`
       - `const promptText = typeof request.prompt === 'string' ? request.prompt.trim() : ''`
       - `body = promptText && promptText !== title ? request.prompt : null`
       - Return `{ title, body, fallback: false }`.
     - Otherwise (legacy `prompt`-only request):
       - Extract the first non-empty line of `request.prompt`, collapse internal runs of whitespace to single spaces, and trim.
       - If `[...firstLine].length <= maxChars` and `request.prompt.trim() === firstLine`:
         - Return `{ title: firstLine, body: null, fallback: true }` (no duplicate body).
       - Otherwise:
         - Clip `firstLine` cleanly at `maxChars - 1` Unicode code points (preferring a word boundary when at least half the budget remains) and append `'…'` so `[...title].length <= maxChars`, and set `body = request.prompt` (the complete, untruncated original text).
         - Return `{ title, body, fallback: true }`.
   - Zero silent data loss: whenever `prompt` contains any detail not shown verbatim in `title`, `body` carries the entire original `request.prompt`.

## Chosen Structure

### Phase 1 (`T000@4c8a2f19`): Standalone Offline Mockup, Verification, Review & Canvas Review Approval Gate

1. **Canonical mockup artifact (`.dude/specs/114-canvas-inbox-request-titles/design/inbox-request-titles.html`):**
   - Author one self-contained offline HTML file with zero external network fetches, zero optional-pack dependencies, and embedded Clearline, Dude, Strata (light & dark) and GitHub-app follow CSS variables matching shipped Canvas tokens.
   - Keep demo state switchers outside `.app` in `.mockstrip` and verify every rendered field against `needs-you.mjs` and `needs-you.jsx` (zero invented badges, zero dead affordances per Functional Realism).
   - Demonstrate all four buildable states:
     1. **Inbox list (All & History) + body-aware search:** Unread and read rows across `fact`, `scope_choice`, `permission`, and `preview` showing `<= 60`-char titles fitting cleanly on labels, plus working search filtering across both title and body text.
     2. **Open request detail (explicit title + full body):** Concise `<h1>` title followed by a calm, readable request body (`.dude-request-body`) above both an A2UI `scope_choice` response surface and a click-first native `permission` surface, plus a clear visual proposal for whether `whyHuman`/`unblocks` appear as quiet supporting context or stay omitted.
     3. **Legacy prompt-only fallback state:** A `> 60`-character legacy request showing the derived `<= 60`-character label in the list and detail `<h1>` with the full, untruncated text preserved in `.dude-request-body`.
     4. **Review header parity & narrow viewport (`360x900`):** Review top bar showing the concise `<= 60`-character title without crowding controls, with full request description accessible in the Review request context popover/disclosure.
2. **Interactive Chromium verification, independent review, settle & Canvas Review approval:**
   - Run headless Chromium CDP checks (`DUDE_CANVAS_BROWSER_REQUIRED=1`) across all 9 theme modes, `forced-colors: active`, `1440x900`, `768x900`, `360x900`, and `200%` zoom, confirming WCAG 2.2 AA contrast (`>= 4.5:1` text, `>= 3:1` borders/focus), `>= 24x24px` targets, zero horizontal overflow, zero network fetches, and Functional Realism; save and visually inspect screenshots under `.dude/specs/114-canvas-inbox-request-titles/design/screenshots/`.
   - Pass independent `Reviewer` / `Code Reviewer` review.
   - Settle `design_status: proposed` in `spec.md` and log the settle event in `.dude/ideas/114-canvas-inbox-request-titles.md`.
   - Publish via Canvas Review (`dude_needs_you` `op: 'request'`, `class: 'preview'`) and record explicit user approval (`design_status: approved` and `approved_direction:`) before Phase 2 starts.

### Phase 2 (`T001@9e3d7b51`): Provider Schema, Compatibility Helper, Producer Guidance & Unit Tests

1. **Provider schema (`src/extensions/dude/lib/needs-you.mjs`):**
   - Add `titleChars: 60` to `NEEDS_YOU_LIMITS`, `requestTitle()` validation in `parseRequest()`, and optional flat `title: titleSchema` in `NEEDS_YOU_PARAMETERS`.
2. **Shared browser-safe display helper (`src/extensions/dude/lib/request-display.mjs`):**
   - Export `resolveRequestDisplay(request, maxChars = 60)` with zero Node-only imports so both frontend JSX (bundled by esbuild) and Node unit tests import the exact same deterministic logic.
3. **Producer handoff guidance (`src/skills/dude-work-intake/SKILL.md`):**
   - Update `## Needs You Handoff` (`### Publish The Request`) to document `title` (concise single-line subject, `<= 60` characters, required for new authoring; full details and descriptions go in `prompt` as the request body; never cram multi-sentence prose into `title`), while preserving every deletion-falsifier sentence checked by `src/extensions/dude/needs-you.test.mjs` and `scripts/current-format-contract.test.mjs`.
4. **Unit & contract tests (`src/extensions/dude/needs-you.test.mjs`) & projection:**
   - Add unit tests for `title` admission (1 char, 60 chars, multibyte 60 code points), rejection (`""`, whitespace-only, 61 chars, `\n`, `\r`, `\u2028`, control chars), legacy `title`-less admission, flat combinator-free `NEEDS_YOU_PARAMETERS` verification, and `resolveRequestDisplay` behavior (explicit title + body, identical title/body deduplication, legacy short prompt, legacy `> 60`-char & multi-line fallback with zero data loss).
   - Project via `node scripts/build-dev.mjs` so `.github/extensions/dude/lib/needs-you.mjs`, `.github/extensions/dude/lib/request-display.mjs`, and `.github/skills/dude-work-intake/SKILL.md` match `src/`.

### Phase 3 (`T002@6f1b8d42`): Approved Canvas UI, Asset Rebuild, Pins, Browser Tests & Design Close Protocol

1. **Inbox UI (`src/extensions/dude/frontend/needs-you.jsx`, via `dude-pack-shadcn-specialist`):**
   - Use `resolveRequestDisplay(request, data.needs?.limits?.titleChars ?? 60)` for:
     - Inbox list row title (`<span>{display.title}</span>`),
     - Read/unread toggle `aria-label` (`${unread ? 'Mark as read' : 'Mark as unread'}: ${display.title}`),
     - Open-request detail `<h1 className="dude-title dude-request-title">{display.title}</h1>`,
     - Dedicated request body region beneath the header (`.dude-request-body`) rendering `display.body` verbatim when non-null (plus any Phase 1 approved `whyHuman`/`unblocks` treatment),
     - Inbox search filter (`Filter inbox…`) matching against `[item.request.owner, display.title, item.request.prompt, CLASSES[item.request.class], scopeOf(item.request.scope), ...]`.
2. **Review header & context (`src/extensions/dude/frontend/review.jsx`, via `dude-pack-shadcn-specialist`):**
   - Use `resolveRequestDisplay(entry.record.request, data.needs?.limits?.titleChars ?? 60)` to display `display.title` in `<h1 className="dude-review-prompt">{display.title}</h1>` and expose `display.body` cleanly inside the Review request context (as locked in Phase 1) so full review instructions are never lost.
3. **Styles (`src/extensions/dude/frontend/styles.css`, via `dude-pack-shadcn-specialist`):**
   - Apply the Phase 1 approved `.dude-request-title` and `.dude-request-body` styling using existing Canvas tokens, `overflow-wrap: anywhere` / readable line length, Comfortable/Compact density spacing, and `@media (forced-colors: active)` parity.
4. **Asset rebuild, projection & test/pin updates:**
   - Run `node scripts/dude-canvas-ui/build.mjs` twice (verifying deterministic bit-identical `app.js`/`app.css`/`app.js.LEGAL.txt` and comfortable `gzip -9 -n` headroom above the `> 10,000` B floor) and `node scripts/build-dev.mjs`.
   - Update all five `app.js` SHA-256 pins (`scripts/build-dev.test.mjs`, `scripts/dude-canvas-ui/browser.test.mjs`, `scripts/dude-canvas-ui/build.test.mjs` + raw byte size, `scripts/dude-canvas-ui/t011-browser.test.mjs`, `scripts/dude-canvas-ui/t012-installed-host.mjs`) and both `app.css` SHA-256 pins (`scripts/dude-canvas-ui/build.test.mjs` + raw byte size, `scripts/dude-canvas-ui/t012-installed-host.mjs`).
   - Update `scripts/dude-canvas-ui/build.test.mjs` for the approved `.dude-request-title` / `.dude-request-body` markup and CSS rules, and add end-to-end headless Chromium tests in `scripts/dude-canvas-ui/browser.test.mjs` covering explicit title + body, identical title/body deduplication, legacy `> 60`-char fallback without data loss, body-only Inbox search, History rows, read/unread `aria-label`, and Review header + body access.
   - Complete independent `Tester` + `Code Reviewer` verification and the `dude-pack-design-workflow` Design Close Protocol against the approved Phase 1 mockup.

## Guardrail Checks

- **Mandatory UI mockup approval (`.dude/memory/guardrails.md`):** Enforced by `T000@4c8a2f19` (`exploring` -> `proposed` -> `approved`) with `T001` and `T002` explicitly dependent on it; earlier unapproved 16px CSS edit is never treated as approval.
- **YAGNI / Keep it simple:** Reuses the existing `needs-you.mjs` request schema (`title` + `prompt`) and one small pure helper `resolveRequestDisplay` rather than creating a second Inbox, store, transport, or separate schema document.
- **shadcn/ui specialist routing (`.dude/memory/decisions.md`):** All `src/extensions/dude/frontend/*` work in `T002@6f1b8d42` routes to `dude-pack-shadcn-specialist`.
- **Flat SDK tool schema (`.dude/memory/lessons.md`):** `titleSchema` is a plain `{ type: 'string', minLength: 1, maxLength: 60 }` property inside `requestSchema` with zero `oneOf`/`anyOf`/`not` combinators.
- **No optional-pack runtime dependency & no dead affordances:** Standalone mockup and shipped UI embed zero optional-pack reads and zero non-functional controls.
- **Canvas asset pins & gzip headroom (`.dude/memory/context.md`):** `T002@6f1b8d42` updates all 5 `app.js` + 2 `app.css` SHA-256 pins, raw byte sizes, and verifies `gzip -9 -n` headroom above the `> 10,000` B floor.
