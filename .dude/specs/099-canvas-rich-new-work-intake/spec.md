---
title: Rich New Work Intake
slug: canvas-rich-new-work-intake
work_type: design
design_status: approved
approved_direction: rev8-faithful three-mode Rich New Work Intake and repo-scope Settings > Accounts disclosure with nine disclosed deviations (rich-new-work-intake.html, sha256:ce6c2c78d85ad4e04a73759653b986e8650216a694ad1b3429f5c674a5aba5e6)
preview_path: .dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html
---

# Design Proposal: Rich New Work Intake

Expand Canvas `New work` from a single text box into three focused intake modes (`Describe work`, `GitHub issue`, and `Report a problem`) paired with context attachments that travel across computers with git, visual open-issue browsing and preview for public and private `github.com` repositories, and context-first non-GitHub problem reporting, while preserving neutral wording and zero classification prompts.

Design status is `approved` for the canonical Phase 1 preview at `preview_path` (`.dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html`, `166,944` B, `sha256:ce6c2c78d85ad4e04a73759653b986e8650216a694ad1b3429f5c674a5aba5e6`), following independent headless Chromium verification (`93/93` passed), independent Reviewer acceptance (`APPROVE`), and explicit user approval in chat (`"aproved"` at `2026-12-15T22:27:13Z`, including the 9 disclosed `rev8` deviations). This approval covers only this exact preview revision and unblocks implementation tasks `T001`–`T004`.

## Visual Intent

Use `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`) as the visual and interaction baseline for `New work`. Follow established desktop productivity conventions (GitHub Desktop and GitHub's native app issue list with side preview, plus restrained macOS/Windows form sheets) so users switch intake modes with a single segmented strip, browse issues visually beside a live preview pane, attach files without leaving the form, and report problems without guessing internal workflow labels.

### Should Feel

- Direct and low-friction: a compact three-mode segmented switcher sits at the top of `New work` (`Describe work`, `GitHub issue`, `Report a problem`) inside one calm hairline layout with predictable primary, secondary, and cancel actions.
- Visually scannable: open GitHub issues render as compact, selectable list rows showing `#number`, title, labels, author, relative age, and comment count, paired with a contextual right pane that shows the selected issue's full description and latest comments without leaving the screen.
- Calm and transparent about limits and fallbacks: attachment caps, file-type rejections, GitHub rate limits, signed-out private-repo blocks, and session-disabling reasons appear inline in plain language with the immediate next action (such as opening `Settings > Accounts` or entering a single issue reference manually) while keeping every unsent word and attachment intact.
- Free of internal jargon: users never choose `work_intent`, `work_domain`, or typed blocker codes (`spec-gap`, `plan-gap`, `contract-mismatch`, `test-failure`, `external-dependency`).

### Should Never Feel

- Decorative or cluttered: zero gradients, zero glass or backdrop blur, zero decorative card shadows, zero emoji, zero card-in-card nesting, and zero dead or out-of-scope controls (no Epic builder or dependency pickers inside `New work`).
- Like a hidden sync engine or second issue tracker: displaying or selecting an issue never admits or starts work, and Canvas never promises live bidirectional sync with GitHub.
- Risky or ambiguous about permissions: `Settings > Accounts` states plainly that GitHub sign-in requests private-repository access (`repo` scope) for the current session only, never saves credentials to disk, and shows exactly where to revoke authorization on GitHub.

## Scope And Surfaces

### In Scope

1. **`New work` mode 1 (`Describe work`) with context attachments:** Neutral plain-language description field, drag-and-drop and file-picker upload for notes, Markdown, code, logs, and screenshots, safe workspace repository file reference picker (path reference only, zero copying), explicit attachment list with per-item removal and limit feedback, `Brainstorm with Dude`, `Save for later`, and `Cancel`.
2. **`New work` mode 2 (`GitHub issue`):** Visual browser for open issues in the current `github.com` repository (excluding pull requests), live text filter by `#number`, title, label, or author, contextual right-pane issue preview (metadata, labels, safely rendered body, latest comments, and external GitHub link), explicit read-only fallback with a link to `Settings > Accounts` and a single-issue manual reference field (`#123`, `owner/repo#123`, or issue URL) whenever live browsing is unavailable, and single-issue handoff (`Brainstorm this issue`, `Fix / Ship issue`, `Save for later`, `Cancel`).
3. **`New work` mode 3 (`Report a problem`):** One factual context selector (`Standalone problem (not in GitHub)` versus choosing an existing workspace work item), plain-language problem description, optional screenshot, log, and repository-file attachments, zero internal blocker-code or classification controls, `Submit to Dude` plus `Save for later` for standalone problems, and `Flag problem` (`@dude flag`, diagnosis and routing only with zero definition writes) for existing workspace items.
4. **Contextual right pane for `New work`:** Mode-specific guidance and live detail (`About New work` in `Describe work`, `Issue preview` in `GitHub issue`, `Problem routing` in `Report a problem`) docked on wide screens and reachable through the context drawer on compact widths.
5. **Session-only GitHub OAuth `repo`-scope expansion and truthful `Settings > Accounts` consent copy:** Expanding Canvas's optional session-only GitHub sign-in so authenticated sessions read open issues in both public and private `github.com` repositories while signed-out sessions continue browsing public repositories anonymously (`60 requests/hour`).
6. **Portable git-tracked attachment persistence and session-temp cleanup:** Keeping `.dude/ideas/` strictly flat `.md` files while committing uploaded attachments atomically into `.dude/attachments/<NNN>-<slug>/` for captured ledgers and flagged workspace items, referencing repo files by validated path without copying, and cleaning up session-temporary uploads when a standalone direct fix creates no numbered ledger.
7. **Bounded loopback intake handoff:** Validated local HTTP endpoints handing literal structured JSON data to the joined Dude session under existing idle, pending-request, unfinished-import, unconfirmed-send, write-gate, and uncertain-delivery protections, without Canvas mutating `.dude/` directly.

### Out of Scope

- Epic creation, `New work -> Epic` tab, inline Epic assignment, and visual `depends-on:` wiring (owned by `canvas-visual-epic-builder`).
- Multi-issue batch selection, GitHub execution lanes, bidirectional GitHub sync, persistent disk caches of GitHub issues, background pollers, daemons, cross-repository search, or default-repository settings.
- GitHub Enterprise or other non-`github.com` live API browsing (those workspaces use the read-only explanation plus single-issue manual reference handoff).
- Persisting GitHub credentials to disk, invoking local CLI tools from Canvas to query GitHub, or asking users for `work_intent`, `work_domain`, or internal blocker codes.
- Automatic Git commits, branches, pushes, or pull-request creation on intake submission.
- Changes to unrelated Canvas views (`Workbench`, `Work item`, `Inbox`, `Review`, `Packs`, `Specialists`, `Skills`, `Memory`, `Appearance`, `About`).

## Brand Fit

- Reuse Canvas's shipped multi-theme token system without runtime dependence on optional installed packs: Clearline light (default), Clearline dark, Dude light and dark, Strata light and dark, and `Follow GitHub app theme` (including contrast-safe fallback on deficient host palettes).
- Follow existing flat `1px` hairline borders, surface plane hierarchy, typography scale, focus indicators, and `Comfortable`/`Compact` density tokens; invent no ad-hoc palette, typography scale, or ornamental shadow style.
- Meet WCAG 2.2 AA across every supported theme, mode, and host-following palette: at least `4.5:1` contrast for normal text and `3:1` for large text, essential interactive strokes, control boundaries, and visible focus rings.
- Remain fully operable under native `forced-colors` mode with zero reliance on color alone to signal selected tabs, selected issue rows, attached files, validation errors, disabled controls, or fallback notices.
- Maintain at least `24x24px` hit areas on every interactive target, complete keyboard navigation across mode tabs, dropzone triggers, repo-file picker, issue listbox, manual fallback field, and contextual right pane, and clean reflow without page-wide horizontal scroll or clipped text at `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom.

## Proposed Direction

The canonical standalone, offline, zero-network Phase 1 mockup at [`rich-new-work-intake.html`](design/rich-new-work-intake.html) (`166,944` B, `sha256:ce6c2c78d85ad4e04a73759653b986e8650216a694ad1b3429f5c674a5aba5e6`) adapts `dude-canvas-r5-rev8.html`'s `New work` surface to the confirmed three-mode scope and updated `Settings > Accounts` disclosure with zero dead affordances.

### Explicit deviations from `dude-canvas-r5-rev8.html`

1. **Three modes instead of four (`107` boundary):** Removes the `New Epic` tab from the `New work` mode switcher and removes the collapsible `Epic & Dependencies (optional)` disclosure from mode 1 (`Describe work`), keeping those capabilities in `canvas-visual-epic-builder`.
2. **Neutral first-tab label (`067` compliance):** Renames `Idea / Feature` to `Describe work` and keeps neutral plain-language field labels (`Describe the work`, zero `work_intent`/`work_domain` cues).
3. **Direct `api.github.com` browsing and read-only fallback (`Q1`):** Replaces `rev8`'s `gh issue list` qualifier note with direct `api.github.com` browsing status (authenticated `@login` or anonymous `60 requests/hour` public allowance) plus truthful read-only fallback states (private repo while signed out, rate-limited, offline/unreachable, non-`github.com` host) showing a `Settings > Accounts` link when sign-in helps and a single-issue manual reference field (`#123`, `owner/repo#123`, or issue URL).
4. **Standalone problem `Save for later` action (`Q3`):** In `Report a problem`, shows `Save for later` alongside `Submit to Dude` when `Standalone problem` is selected, and switches to `Flag problem` when an existing workspace work item is selected.
5. **Real attachment controls with repo-file picker and mode/target-aware caps (`Q2`):** Replaces `rev8`'s static sample-preset buttons with a working file upload dropzone and picker, a workspace repository-file reference picker, mode- and target-aware cap hints (`<= 5` attachments, `<= 256 KiB` text/logs, `<= 4 MiB` PNG/JPEG/WebP, `<= 10 MiB` total), and clear inline validation on rejected files.
6. **Updated `Settings > Accounts` disclosure (`Q1`):** Shows the truthful `repo`-scope consent disclosure in the mockup's Accounts preview state so both `New work` and the revised sign-in disclosure receive explicit user approval together.
7. **WCAG 2.2 AA conformance and non-color state cues:** Secondary buttons and the active mode segment use `--d-border-control` (`>= 3:1` boundary contrast), selected issue rows pair a border, a `2px` left accent bar, and a `Selected` pill (for `forced-colors: active`), `.sep` splitters keep `24px` hit targets around `1px` visual hairlines, `.pad-link` links enforce `>= 24px` height, and the 5-step deterministic disabled-send priority list is rendered in plain language.
8. **Native `Fix / Ship issue` confirmation dialog:** Adds a native modal confirmation dialog (`Fix / Ship this issue?` in the mockup; shipped Canvas confirmation pattern `Confirm: Fix / Ship issue`) before handing off autonomous `Ship` execution, matching `089` FR-021 safety rules (whereas `rev8` dispatched `Fix / Ship issue` without a confirmation modal).
9. **Mockup-only shell scoping:** To avoid dead links while matching `rev8`, `#nav` holds one collapsible `Work` group with a single `New work` row (showing a `Draft` cue when any mode holds unsent work) and one bottom-pinned `Settings` footer row (`Accounts` / `Waiting` / `@octocat`), with zero intake-mode rows in `#nav` (mode switching lives strictly in the center 3-mode segmented tabs). The standalone shell uses a simplified top bar (`+ New work`, `Refresh`, and `< 1080px` drawer toggles) and includes a mockup-only `About GitHub sign-in` right pane on `Settings > Accounts` (all required `repo`-scope consent copy lives in the main Accounts sheet). Shipped Canvas retains its full workspace Navigator and `rightKind = null` on `Settings > Accounts`.

## Visual Success Criteria

- **VSC-001:** Every `New work` mode (`Describe work`, `GitHub issue`, `Report a problem`) and its contextual right pane (`About New work`, `Issue preview`, `Problem routing`) is scannable on first load at `1440x900` with zero card-in-card nesting, gradients, backdrop blur, or decorative shadows.
- **VSC-002:** Every surface reuses existing Canvas semantic theme tokens across Clearline, Dude, Strata (light and dark), `Follow GitHub app theme`, and `forced-colors: active` with zero raw brand hex rules in component styles.
- **VSC-003:** Shipped Canvas `New work` and `Settings > Accounts` match the approved canonical mockup identified by `preview_path` across `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom without horizontal overflow, clipped labels, or dead controls.
- **VSC-004:** All normal text meets `>= 4.5:1` WCAG 2.2 AA contrast, all interactive boundaries and focus rings meet `>= 3:1`, and every clickable or focusable target measures at least `24x24px`.
- **VSC-005:** Every empty, loading, signed-out fallback, validation-error, disabled-reason, sending, saved, and uncertain-delivery state communicates its status through plain text and structure rather than color alone.

## Revision Log

- 2026-12-15 18:19 UTC - initialized design package (`design_status: exploring`) from user-confirmed Q1-Q4 answers and `rev8` baseline; awaiting Phase 1 offline mockup (`rich-new-work-intake.html`), independent verification, review, and user approval.
- 2026-12-15 20:51 UTC - proposed canonical Phase 1 preview rich-new-work-intake.html (165,677 B, sha256:89fe7c573cf7976b79758ed02e80a99fcc311792e5c00c106cbe6ecc7da06155) after independent Tester (91/91 pass) and Reviewer (APPROVE) verification, including disclosed rev8 deviations 1-9.
- 2026-12-15 22:07 UTC - user flagged duplicated mode list in left rail (annotated screenshot referencing dude-canvas-r5-rev8.html); removed intake-mode rows from #nav to match rev8 (single Work > New work row + bottom Settings footer, center-only 3-mode tabs, simplified top bar) and re-proposed canonical preview rich-new-work-intake.html (166,944 B, sha256:ce6c2c78d85ad4e04a73759653b986e8650216a694ad1b3429f5c674a5aba5e6) after independent Tester (93/93 pass) and Reviewer (APPROVE) verification.
- 2026-12-15 22:27 UTC - approved canonical Phase 1 preview rich-new-work-intake.html (166,944 B, sha256:ce6c2c78d85ad4e04a73759653b986e8650216a694ad1b3429f5c674a5aba5e6) and disclosed rev8 deviations 1-9 per user reply "aproved".

## User Scenarios & Testing

### US1 - Describe Work With Context Attachments & Portable Persistence (P1)

A user describes new work in plain language, attaches existing notes, Markdown files, error logs, screenshots, and workspace repository file references, and hands the request to Dude so uploaded context travels across computers with git while `.dude/ideas/` stays clean and flat.

**Independent test:** Submit a `Describe work` request carrying mixed attachments (a UTF-8 Markdown note, a valid PNG screenshot, and a workspace repo-relative file path), test rejections for oversized files, wrong file signatures, a sixth attachment, and symlink/traversal paths, and verify atomic ledger creation in `.dude/ideas/<NNN>-<slug>.md` alongside `.dude/attachments/<NNN>-<slug>/` with rollback on lint failure and zero copying of referenced repo files.

1. Given an idle joined session on `New work > Describe work`, when the user enters a plain-language description and attaches up to `5` items combining valid uploaded notes/logs (`<= 256 KiB` UTF-8), valid PNG/JPEG/WebP screenshots (`<= 4 MiB` each, `<= 10 MiB` total), and workspace repository file paths, then Canvas lists each attachment with its sanitized name, kind, size or repo path, and a `Remove` control without asking any classification question.
2. Given the user chooses `Brainstorm with Dude` or `Save for later`, when Dude captures the new numbered idea ledger, then `.dude/ideas/<NNN>-<slug>.md` remains a direct flat regular `.md` file referencing the attached repo paths and persisted attachment paths, and all uploaded files commit atomically into git-tracked `.dude/attachments/<NNN>-<slug>/` under the newly allocated `<NNN>-<slug>`.
3. Given an attachment commit or post-write validation fails during first capture, when rollback runs, then neither the new idea ledger nor any file under `.dude/attachments/<NNN>-<slug>/` remains on disk.
4. Given the user attempts to attach a sixth file, a text file over `256 KiB`, an image over `4 MiB`, an aggregate upload over `10 MiB`, a file with disallowed type or forged image magic bytes, invalid UTF-8 text, or a path outside the workspace or through a symbolic link, then Canvas rejects that attachment with a specific plain-language error while preserving the draft description and all already-valid attachments.

### US2 - Visual GitHub Issue Browsing, Private-Repo Sign-In Disclosure & Read-Only Fallback (P1)

A user opens `New work > GitHub issue`, visually scans and filters open issues from the current `github.com` repository, reads the selected issue's description and latest comments in the right pane, and hands one chosen issue to Dude, or uses the read-only fallback and manual single-issue reference field when live browsing is unavailable.

**Independent test:** Exercise `GitHub issue` mode against public and private `github.com` repository fixtures (both signed out and signed in with `repo` scope), pull-request filtering, query filtering, right-pane preview, rate-limit, revoked-credential, offline, and non-`github.com` fallback states, `Settings > Accounts` truthful `repo`-scope copy, and single-issue handoff (`Brainstorm this issue`, `Fix / Ship issue`, `Save for later`) plus multi-issue rejection.

1. Given a workspace with a `github.com` repository remote and an authenticated Canvas GitHub session (`repo` scope), when the user opens `New work > GitHub issue`, then Canvas fetches open issues directly from GitHub's API (excluding pull requests), allows filtering by `#number`, title, label, or author, and renders the selected issue's metadata, labels, formatted description, latest comments, and GitHub link in the right pane without invoking any local CLI tool.
2. Given a signed-out session and a public `github.com` repository, when the user opens `New work > GitHub issue`, then Canvas browses open issues anonymously within GitHub's `60 requests/hour` allowance and shows an optional link to `Settings > Accounts`.
3. Given a signed-out user viewing a private repository, a rate-limited response, a rejected/revoked credential, an offline network, or a non-`github.com` repository host, when Canvas cannot list issues, then it shows a clear read-only explanation (linking to `Settings > Accounts` whenever sign-in can help) alongside a single-issue manual reference field accepting `#123`, `owner/repo#123`, or an issue URL.
4. Given the user inspects `Settings > Accounts` before or during sign-in, when reading the consent copy, then Canvas discloses plainly that sign-in requests `repo` scope for session-only access to public and private `github.com` repositories, keeps the token in memory only (never saved to disk, never exposed in page data, logs, or errors, never sent on raw pack downloads or non-GitHub hosts), and links to GitHub's Applications / Authorized OAuth Apps settings for revocation.
5. Given one selected issue or one valid manual issue reference, when the user chooses `Brainstorm this issue`, `Fix / Ship issue`, or `Save for later`, then Canvas hands that single issue reference and chosen action to the joined session so Dude runs its existing single-issue intake rules; browsing or selecting an issue alone never admits or executes work, and entering multiple issue references is refused before handoff.

### US3 - Non-GitHub Problem Reporting (`@dude flag` & Standalone Problems) (P1)

A user reports a bug or blocker that does not live in GitHub by choosing whether it is a standalone problem or affects an existing workspace work item, attaching screenshots, logs, or repo files, and sending it to Dude without ever picking an internal blocker code or work classification.

**Independent test:** Submit a problem report targeting an existing workspace work item (confirming `@dude flag` routing, zero definition writes, and git-tracked `.dude/attachments/<NNN>-<slug>/` persistence) and submit standalone problems through both `Submit to Dude` (verifying direct-fix session-temp cleanup when no ledger is created) and `Save for later` (verifying numbered ledger capture plus `.dude/attachments/<NNN>-<slug>/` persistence), confirming zero blocker-code or classification controls appear anywhere.

1. Given `New work > Report a problem`, when the user views the form, then it shows one factual context selector (`Standalone problem (not in GitHub)` or an existing workspace work item), a plain-language problem description field, and optional attachment controls, with zero internal blocker-code (`spec-gap`, `plan-gap`, `contract-mismatch`, `test-failure`, `external-dependency`) or `work_intent`/`work_domain` controls.
2. Given the user selects an existing workspace work item and clicks `Flag problem`, when Dude handles the handoff, then it routes strictly through `@dude flag` for diagnosis and routing with zero writes to definition artifacts (`spec.md`, `plan.md`, `tasks.md`) or user-controlled idea sections, carries attached repository paths into the handoff, and persists uploaded screenshots or logs into `.dude/attachments/<NNN>-<slug>/` keyed to that exact target item.
3. Given the user selects `Standalone problem` and clicks `Submit to Dude`, when Dude handles the report directly as a bounded fix without creating a numbered idea ledger, then uploaded attachments remain only in session-scoped temporary staging for the specialist to inspect and are deleted automatically when the session ends so no orphaned files accumulate in `.dude/attachments/`.
4. Given the user selects `Standalone problem` and clicks `Save for later`, when Dude captures the report, then it creates one flat `.dude/ideas/<NNN>-<slug>.md` ledger and commits uploaded files atomically into `.dude/attachments/<NNN>-<slug>/` without starting implementation.

### US4 - Bounded Session Handoff, Contextual Right Pane & Continuity (P2)

A user switches between the three `New work` modes, checks mode-specific guidance or live issue previews in the right pane across wide and narrow viewports, cancels without losing unsent drafts, and receives deterministic disabling reasons and safe non-replay behavior whenever the session cannot accept a send.

**Independent test:** Exercise mode switching, `Cancel` draft retention, contextual right-pane rendering at desktop (`1440x900`) and compact (`768x900`, `360x900`) widths, every session-blocker condition in deterministic priority order, write-gate refusal, and uncertain-delivery non-replay across all three modes.

1. Given a user switches between `Describe work`, `GitHub issue`, and `Report a problem`, or clicks `Cancel` and reopens `New work`, when returning to a mode, then unsent text, issue filter/selection, manual reference, problem target, and valid staged attachments remain intact in tab state.
2. Given the session is disconnected, has an unfinished artifact import, has a pending Inbox request, has an unconfirmed earlier send, or is busy, when the user opens any `New work` mode, then submission buttons disable with the first applicable plain-language reason in deterministic priority order (including an `Open Inbox` shortcut when a pending Inbox request blocks sending) while keeping every draft intact.
3. Given an intake submission is sent through Canvas's bounded loopback endpoint and delivery cannot be confirmed, when the error returns, then Canvas marks the send as delivery-uncertain, never replays or resends it automatically, keeps the user's draft visible, and directs the user to check with Dude in chat.
4. Given an open `New work` screen on wide (`>= 1080px`) or narrow (`< 1080px`) viewports, when the user switches modes, then the contextual right pane (docked on wide viewports, modal drawer on narrow viewports) updates to `About New work`, `Issue preview`, or `Problem routing` cleanly with full keyboard access.

### Edge Cases

| Condition | Required behavior |
| --- | --- |
| Uploaded file has `.png` extension but non-PNG bytes (or SVG/HTML disguised as an image) | Reject before staging with a plain-language mismatch error; retain existing draft and valid attachments. |
| Uploaded text/log file contains NUL bytes or invalid UTF-8 | Reject before staging with a plain-language encoding error; retain existing draft and valid attachments. |
| Uploaded filename contains path separators, `..`, spaces, or duplicates an earlier upload | Sanitize to a safe ASCII basename with canonical extension and deterministic suffix (`-2`, `-3`) if colliding; never honor client directory segments. |
| Referenced workspace file is a symbolic link, directory, hard-linked outside boundary, or escapes workspace root | Refuse during picker listing and re-refuse on submission before handoff. |
| Submission exceeds `5` total attachments, `256 KiB` text, `4 MiB` image, or `10 MiB` total uploaded bytes | Reject the offending addition or submission cleanly before handoff with exact limit wording; never silently truncate or drop files. |
| GitHub `/issues` response includes pull requests | Filter out pull requests so only genuine open issues appear in the visual browser. |
| Repository is private while user is signed out | Show read-only explanation with link to `Settings > Accounts` and keep the single-issue manual reference field usable. |
| User signs out or GitHub revokes token (`401`) while an issue read is in flight | Abort the in-flight read immediately, forget the session token (for revocation), report the closed outcome without retrying, and show the read-only fallback. |
| Workspace has no Git remote or uses a non-`github.com` host (such as GitHub Enterprise) | Make zero API calls to non-`github.com` hosts, explain why live browsing is unavailable, and offer the single-issue manual reference field. |
| User enters two issue references (for example `#12 and #13`) in the manual reference field | Refuse before handoff with a single-issue explanation, preserving `034` single-issue rules. |
| Standalone problem is resolved as a bounded direct fix without creating an idea ledger | Leave `.dude/attachments/` untouched and delete session-scoped staged files automatically on session shutdown. |
| `@dude flag` targets an existing workspace item whose ledger or package drifted | Refuse stale/invalid target before handoff; never mutate definition files (`spec.md`, `plan.md`, `tasks.md`) during flag. |
| Canvas update write gate closes after an upgrade begins | Refuse all staging and submission writes immediately without mutating workspace files or sending to the session. |
| Delivery of an intake submission to the joined session cannot be confirmed | Mark delivery uncertain, keep draft intact, never auto-retry, and instruct the user to reconcile in chat. |

## Requirements

- **FR-001:** Canvas `New work` must provide a three-mode switcher (`Describe work`, `GitHub issue`, `Report a problem`) and must exclude Epic creation, inline Epic linking, and visual `depends-on:` controls (deferred to `canvas-visual-epic-builder`).
- **FR-002:** Canvas `New work` must use neutral wording and must never present `work_intent`, `work_domain`, or internal blocker-code (`spec-gap`, `plan-gap`, `contract-mismatch`, `test-failure`, `external-dependency`) prompts, fields, or selectors in any mode.
- **FR-003:** `Describe work` and `Report a problem` must accept optional context attachments combining uploaded files (UTF-8 notes, Markdown, code, and log files up to `256 KiB` each; PNG, JPEG, and WebP screenshots verified by content signature up to `4 MiB` each) and validated workspace repository file references (by repo-relative path without copying).
- **FR-004:** Context attachment validation must enforce at most `5` attachments total per submission, at most `10 MiB` aggregate uploaded bytes per submission, safe sanitized basenames, zero symbolic-link traversal or workspace escape, and explicit plain-language rejection without clearing unsent drafts or valid attachments.
- **FR-005:** Captured work items must keep `.dude/ideas/` strictly flat regular `.md` files and must persist uploaded attachments atomically into git-tracked `.dude/attachments/<NNN>-<slug>/` linked from the captured ledger so attachments travel across computers with git; rollback on failure must leave zero partial ledger or attachment files.
- **FR-006:** When a standalone non-GitHub problem is resolved as a bounded direct fix without creating a numbered idea ledger, uploaded files must remain only in session-scoped temporary staging and must be deleted automatically on session end so no orphaned files remain in `.dude/attachments/`.
- **FR-007:** Release bundle packaging must exclude `.dude/attachments/`, emitting only canonical bundle metadata under `.dude/`.
- **FR-008:** Canvas's optional session-only GitHub sign-in under `Settings > Accounts` must request `repo` scope through Dude's existing GitHub OAuth App so authenticated sessions can read open issues in both public and private `github.com` repositories directly through GitHub's API without invoking local CLI tools.
- **FR-009:** GitHub sign-in must remain optional and memory-only for the running session (never written to disk, never exposed in page data, logs, or error payloads, never sent on raw file downloads or non-GitHub hosts, forgotten on sign-out, credential rejection, or session end), and `Settings > Accounts` must truthfully disclose private-repository `repo`-scope access and GitHub's Applications / Authorized OAuth Apps revocation path.
- **FR-010:** Signed-out sessions must still browse open issues on public `github.com` repositories anonymously within GitHub's `60 requests/hour` allowance without requiring sign-in.
- **FR-011:** `New work > GitHub issue` must fetch open issues only on explicit user navigation or reload (zero startup polling, zero background poller, zero persistent disk cache), exclude pull requests from the issue list, support filtering by `#number`, title, label, or author, and display the selected issue's details and latest comments in the contextual right pane using safe offline formatting with no remote media fetching or executable markup.
- **FR-012:** Whenever live GitHub issue browsing is unavailable (private repository while signed out, rate-limited, revoked credential, offline/unreachable, no remote, or non-`github.com` host), `New work > GitHub issue` must display an explicit read-only explanation (linking to `Settings > Accounts` when sign-in helps) plus a single-issue manual reference field accepting `#123`, `owner/repo#123`, or a single issue URL.
- **FR-013:** `New work > GitHub issue` must permit submitting strictly one issue reference per action (`Brainstorm this issue`, `Fix / Ship issue`, or `Save for later`), must reject multi-issue input before handoff, and must preserve all `034-github-issue-work-intake` rules (browsing or selecting an issue never grants admission or execution authority, and Dude owns post-capture intent with zero GitHub sync).
- **FR-014:** `New work > Report a problem` must provide one factual context selector (`Standalone problem` versus choosing an existing workspace work item). Choosing an existing workspace work item must route strictly through `@dude flag` (diagnosis and routing only, zero writes to definition artifacts `spec.md`, `plan.md`, `tasks.md` or user-controlled idea sections) while persisting uploaded files to `.dude/attachments/<NNN>-<slug>/` for that exact item and carrying all attachments in the flag handoff.
- **FR-015:** Choosing `Standalone problem` in `Report a problem` must offer `Submit to Dude` (normal Dude intake: bounded direct fix or capture under existing rules) and `Save for later` (creates a numbered `.dude/ideas/<NNN>-<slug>.md` ledger and persists uploaded files to `.dude/attachments/<NNN>-<slug>/` without starting work).
- **FR-016:** Rich intake staging and submission must run through bounded Canvas loopback endpoints enforcing same-origin CSRF checks, the update write gate, strict payload schemas, one-shot receipts, and joined-session idle, waiter, unfinished-import, unconfirmed-send, and uncertain-delivery guards, handing structured literal JSON data to the joined session without Canvas mutating `.dude/` ledgers directly and without ever replaying an uncertain send.
- **FR-017:** All three `New work` modes must enforce the deterministic disabling-reason priority order (disconnected -> unfinished import -> pending Inbox request -> unconfirmed earlier send -> busy session -> missing required mode input), retain unsent drafts and valid attachments in tab state across mode switches, `Cancel`, and refusals, and report `Saved` only after owner acknowledgment and canonical read-back.
- **FR-018:** `New work` must display a contextual right pane (`About New work`, `Issue preview`, or `Problem routing`) docked on wide viewports and accessible via the context drawer on compact viewports, meeting WCAG 2.2 AA contrast (`>= 4.5:1` text, `>= 3:1` UI boundaries/focus), `>= 24x24px` target geometry, keyboard operability, and `forced-colors` usability across all Canvas themes.

## Key Entities

- **Intake Submission:** One bounded, one-shot request from `New work` carrying mode (`describe_work`, `github_issue`, `problem_standalone`, `problem_flag`), action (`brainstorm`, `save`, `ship`, `submit`, `flag`), literal user text or single validated issue reference, optional validated workspace target identity, and validated attachment descriptors.
- **Context Attachment:** Either a validated workspace repository file reference (`repo_path` relative to workspace root, never copied) or a validated uploaded file (`text` UTF-8 `<= 256 KiB`, or `image` PNG/JPEG/WebP `<= 4 MiB` with verified signature, sanitized basename, byte size, and SHA-256 digest) staged in session-temporary storage until either committed atomically to `.dude/attachments/<NNN>-<slug>/` or cleaned up on session end.
- **GitHub Issue Summary & Preview:** Transient, uncached open-issue metadata (`number`, `title`, `labels`, `author`, `createdAt`/`updatedAt`, `commentCount`, `url`, `body`) and on-demand latest comments fetched directly from `github.com` for read-only display and single-issue selection.
- **GitHub Session Access:** Optional, memory-only session credential (`repo` scope) held by Canvas's account controller, bounded strictly to `github.com` REST API metadata calls and released on sign-out, rejection, or session end.
- **Problem Target:** Either `standalone` (no existing workspace item) or an exact validated existing workspace record (`ideaPath` and optional owned `specPath`) routed strictly to `@dude flag`.

## Success Criteria

- **SC-001:** Users can complete all three `New work` flows (`Describe work` with attachments, `GitHub issue` visual selection or manual single-issue fallback, and `Report a problem` standalone or `@dude flag`) end-to-end in Canvas with zero classification prompts (`work_intent`, `work_domain`) and zero internal blocker-code prompts.
- **SC-002:** 100% of tested invalid attachments (disallowed extensions, forged PNG/JPEG/WebP headers, invalid UTF-8 / NUL bytes, >5 files, >256 KiB text, >4 MiB image, >10 MiB aggregate, symlink/traversal repo paths) are rejected before handoff without clearing the user's draft or valid attachments.
- **SC-003:** Captured ledgers keep `.dude/ideas/` strictly flat `.md` files with zero subdirectories or binary files, persist valid uploaded attachments atomically into `.dude/attachments/<NNN>-<slug>/` with clean rollback on failure, clean up 100% of session-temp uploads on session end when standalone direct fixes create no ledger, and exclude `.dude/attachments/` from release bundles.
- **SC-004:** Authenticated sessions browse open issues in both public and private `github.com` repositories without invoking local CLI tools; signed-out sessions browse public repositories anonymously and display an actionable read-only fallback plus single-issue manual reference field across private-signed-out, rate-limited, revoked, offline, and non-`github.com` conditions; multi-issue submissions are rejected 100% of the time; zero GitHub tokens appear in page data, disk files, logs, raw pack downloads, or error responses.
- **SC-005:** Flagging an existing workspace item from `Report a problem` produces zero writes to `spec.md`, `plan.md`, `tasks.md`, or user-controlled idea sections while persisting uploaded screenshots/logs to `.dude/attachments/<NNN>-<slug>/` and delivering them in the `@dude flag` handoff.
- **SC-006:** Automated headless browser verification passes across Clearline, Dude, and Strata (light and dark), `Follow GitHub app theme` (including deficient-host fallback), `forced-colors: active`, and `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom with zero WCAG 2.2 AA contrast failures, zero targets smaller than `24x24px`, zero horizontal overflow, and zero gradients, backdrop blur, or decorative shadows.
- **SC-007:** Existing GitHub issue intake, Canvas, build, and workspace structural checks continue to pass with zero failures after updates.

## Assumptions

- Dude's registered GitHub OAuth App (`Settings > Accounts`) supports Device Flow with `repo` scope enabled on GitHub without requiring a client secret or new app registration.
- Users who rely on GitHub Enterprise or other non-`github.com` hosts use the manual single-issue reference field so Dude's existing `034` intake handles retrieval in their configured environment.
- Workspace repositories using git-tracked `.dude/attachments/<NNN>-<slug>/` treat committed attachments as ordinary repository files; Dude never performs automatic Git commits or pushes on the user's behalf.
- Sibling Epic declaration and visual `depends-on:` authoring remain cleanly separated in `.dude/ideas/107-canvas-visual-epic-builder.md`.
