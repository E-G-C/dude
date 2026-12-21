---
title: Canvas Brainstorming Questions UI
slug: canvas-brainstorm-questions
work_type: design
design_status: approved
approved_direction: "Round 2 decluttered hairline Canvas brainstorming questions mockup (canvas-brainstorm-questions.html, 145,580 B, sha256:60374bd9d41b15533d7b5bbdf26cceded54bc846ffca79e50b37f42fb33d958a) and departures D1-D3 from 089"
preview_path: .dude/specs/119-canvas-brainstorm-questions/design/canvas-brainstorm-questions.html
---

# Design Proposal: Canvas Brainstorming Questions UI

Let users inspect, answer, batch-submit, revise, and request advisory recommendations for recorded brainstorming questions and assumptions inside Dude Canvas without falling back to raw ledger files or chat.

Design is `approved`. The user's literal reply `Approved.` at 2026-12-20T23:49:02Z explicitly approves the canonical Round 2 preview at `preview_path` (`.dude/specs/119-canvas-brainstorm-questions/design/canvas-brainstorm-questions.html`, `145,580` B, `sha256:60374bd9d41b15533d7b5bbdf26cceded54bc846ffca79e50b37f42fb33d958a`; verified `13/13` by independent Tester and `APPROVE` with `0` blocking findings by independent Reviewer) and departures `D1`-`D3` from `089`. The preserved Round 1 variant remains untouched at `design/variants/round-1/canvas-brainstorm-questions-r1.html`. This approval applies only to this exact mock revision and authorizes Phase 2 implementation (`T001@d7b52f18` and `T002@e8c63a24`).

## Visual Intent

Draw on four familiar software conventions adapted to Canvas's flat 1px Clearline hairline workspace: GitHub pull request pending reviews (drafting answers across several questions to send in one batch while preserving unsent drafts), GitHub pull request suggested changes (advisory recommendations kept visually distinct from accepted user answers with one-click accept, edit, or custom override), Linear and Notion read-by-default inline editing (compact `Edit` affordances that reveal inputs on demand), and the GitHub Issues versus Notifications / Linear Backlog versus Inbox separation (recorded ledger questions stay on the work item Overview while Inbox remains strictly for live blocking requests waiting on the user).

### Should Feel

- Direct, quiet, and scannable: numbered questions (`Q1`, `Q2`, ...) read as one clean flat 1px hairline list on the work item `Overview`, with clear visual distinction between unanswered questions, advisory recommendations, and recorded user answers.
- Fast for both single decisions and full brainstorming sweeps: users can answer one question immediately, click an optional choice, accept or edit an advisory recommendation, or stage several answers and assumption edits into a visible pending batch bar to send in one session turn.
- Honest about ownership and persistence: advisory recommendations clearly identify themselves as proposals rather than recorded user answers, saved state appears only after canonical workspace read-back confirms the change, and unsent drafts remain intact while reading other tabs or waiting on a busy session.

### Should Never Feel

- Like an Inbox interruption or modal survey wizard: recorded brainstorming questions must never appear as `Waiting for you` items in `Inbox` or block unrelated Canvas browsing.
- Decorative or visually noisy: zero gradients, zero backdrop blur, zero decorative shadows, zero card-in-card clutter, zero dead controls, and zero invented counts when ledger formatting is unrecognized.
- Ambiguous about who spoke: an advisory recommendation must never look like an accepted user answer, auto-submit itself, or reduce the unanswered-question count before the user submits an answer and canonical read-back confirms it.

## Scope And Surfaces

### In Scope

1. **Work item `Overview` section (`Recorded questions and assumptions`):** Expanded by default while the work item is in `Captured`, and collapsed into an on-demand disclosure once the work item is `Defined` or later. Displays each numbered recorded question (`Q1`, `Q2`, ...), answered/unanswered counts, an explicit boundary note separating recorded questions from `Inbox`, inline per-question answering and batch drafting, read-by-default inline `Edit` on recorded answers, optional clickable choices paired with a custom-answer field, upfront advisory recommendation blocks, on-demand recommendation requests (per unanswered question and for all open questions, with an optional guiding note), an inline `Assumptions` subsection supporting view, add, and edit, and continued access to `Keep brainstorming` for open-ended notes outside specific questions.
2. **Secondary open-question counts and strict `Inbox` separation:** Surface canonical open-question counts on the `Status` card, the `Captured` step of the lifecycle timeline, and `Workbench` `Captured` rows (List and Board views). Keep `Inbox` strictly limited to live requests actively waiting on the user.
3. **Accurate ledger reading and graceful fallback:** Read multi-sentence prompts (including sentences ending in periods after `?`), single-line and multi-line recorded user answers, optional discrete choice lists, optional advisory recommendations with rationale, and recorded assumptions (distinguishing real assumptions from empty placeholder lines), falling back honestly to a bounded raw view without inventing zero counts when a ledger uses unrecognized formatting.
4. **Session-routed writes and brainstorming workflow rules:** Route every answer, answer revision, assumption update, batch submission, and recommendation request through the active Dude session's brainstorming handoff as literal user data, with zero direct local file writes from Canvas in v1. Document the optional additive conventions for discrete choices and advisory recommendations in brainstorming workflow instructions, enforcing that recommendation-only refreshes leave user answers blank and preserve user-owned text verbatim.

### Out of Scope

- Direct local workspace file writes from Canvas bypassing the active Dude session.
- Surfacing unanswered ledger questions inside `Inbox` or treating them as live `Waiting for you` requests.
- Running live interactive A2UI forms inside the `Overview` questions section (live A2UI forms stay in `Inbox` for active blocking prompts).
- Migrating or rewriting existing idea ledger files to add choices or recommendations.
- Auto-accepting or auto-recording an advisory recommendation as a user answer, or allowing a recommendation to lower open-question counts.
- Deleting, reordering, or renumbering recorded questions from Canvas, or altering unrelated Canvas views (`New work`, `Review`, `Specialists`, `Skills`, `Packs`, `Memory`, `Settings`).

## Brand Fit

- Honor Canvas's full theme system with zero runtime dependency on optional installed packs: Clearline light (default), Clearline dark, Dude light and dark, Strata light and dark, and `Follow GitHub app theme` (including contrast-safe fallback on deficient host palettes).
- Reuse Canvas's flat 1px hairline borders, plane shifts, typography scale, focus rings, disclosure styles, and Comfortable/Compact density spacing; invent no separate color palette, font stack, or shadow language.
- Satisfy WCAG 2.2 AA across every supported theme, mode, and host-following palette: at least `4.5:1` contrast for normal text and at least `3:1` for large text, essential surface borders, interactive strokes, and visible keyboard focus indicators.
- Maintain at least `24x24px` interactive hit targets, complete keyboard navigation and accessible labels, crisp system-color borders under `forced-colors: active`, zero reliance on color alone to distinguish answered vs unanswered vs advisory recommendation vs staged-in-batch states, and clean reflow with zero horizontal overflow or clipping at `1440x900`, `768x900`, `360x900`, and `200%` zoom.

## Continuity And Departures

### Preserved Continuity

- Retains the approved Canvas workspace direction from `.dude/ideas/052-dude-canvas-ui.md` and `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`.
- Retains the `089` five-tab work item workspace, lifecycle timeline, `Status` card with direct lifecycle actions (`Keep brainstorming` preserved for open-ended thoughts), chronological numbered `Workbench` rows (lifecycle numbers show capture chronology only), and the strict `Inbox` boundary from `.dude/specs/089-dude-canvas-redesign/spec.md`.

### Explicit Departures

Feature `119` introduces three explicit departures relative to the shipped `089` placeholder and the `089` Round 5 design mockup:

1. **D1 - Structured Overview section and secondary counts replacing `089`'s count-only shipped placeholder:** Replaces the single-sentence count line shipped under `Recorded questions` with the full `Recorded questions and assumptions` section (expanded while `Captured`, collapsed into a disclosure once `Defined` or later) and surfaces canonical open-question counts on the `Status` card and `Workbench` `Captured` rows alongside the `Captured` timeline step.
2. **D2 - Inline answering, batch drafting, answer editing, and inline assumptions replacing `089` Round 5's `Answer in a note` jump:** Replaces the `089` Round 5 mockup's `Answer in a note` button (which pre-filled `Keep brainstorming`) with inline per-question answer controls supporting immediate single-question send and multi-item batch submission, read-by-default inline `Edit` for recorded answers, and viewing, adding, and editing `Assumptions` directly in the section while keeping `Keep brainstorming` alongside for open-ended thoughts.
3. **D3 - Optional clickable choices and advisory recommendations:** Extends `089`'s plain question list with optional clickable choices (paired with a custom-answer field) when a question lists discrete choices, upfront advisory recommendation blocks (`Use recommendation`, `Edit`, `Write my own`) kept visually distinct from user answers, and on-demand recommendation requests (`Ask Dude to recommend` per open question and `Recommend for all open` in the section header) with an optional guiding note.

## Proposed Direction

Build one standalone offline HTML mockup at [`canvas-brainstorm-questions.html`](design/canvas-brainstorm-questions.html) (zero external network fetches, zero optional-pack runtime dependencies, zero dead controls per Functional Realism) covering all buildable states for explicit user approval before any Phase 2 UI source edits:

1. **Captured work item (`Overview` expanded default):** Shows `Recorded questions and assumptions` with summary counts, `Recommend for all open` (with optional guiding note), explicit `Inbox` boundary text, and `Keep brainstorming` access. Demonstrates numbered questions covering every buildable combination:
   - An open multi-sentence question with an upfront advisory `Recommendation` and rationale (`Use recommendation`, `Edit`, `Write my own`), optional clickable choices plus a custom-answer option, inline free-text answer box, immediate `Send answer`, `Add to batch`, and `Ask Dude to recommend`.
   - An open free-text question without options or recommendation, demonstrating the deterministic baseline for existing ledgers and on-demand `Ask Dude to recommend` with an optional guiding note.
   - An answered question with multi-line recorded answer text, superseded earlier recommendation tucked away, and compact read-by-default `Edit` revealing inline revision controls.
   - An active pending batch bar (`Send all (N)` and `Clear batch`) holding staged answers and assumption edits together.
   - An inline `Assumptions` subsection listing recorded assumptions with compact `Edit` actions plus `+ Add assumption`.
2. **Defined (or later) work item (`Overview` collapsed disclosure default):** Shows `Recorded questions and assumptions` collapsed into a single hairline disclosure header carrying answered/unanswered counts and expanding on demand to the full read/edit view.
3. **Secondary counts and `Inbox` boundary views:** Demonstrates open-question counts on the `Status` card, `Captured` timeline step, and `Workbench` `Captured` rows (List and Board) while confirming zero ledger questions appear in `Inbox`.
4. **Empty, fallback, session-blocked, and read-back states:** Demonstrates zero recorded questions and empty assumptions cleanly, an unrecognized-format fallback notice plus bounded read-only excerpt (never showing fake `0`), preserved unsent drafts when the session is busy or an `Inbox` request is waiting (with clear disable reason), and post-submission `Waiting for recorded workspace update...` transitioning to confirmed canonical read-back.

**Functional Realism and approval lock:** Every control in the mockup maps directly to a buildable Canvas capability routed through the active Dude session's brainstorming handoff and canonical ledger read-back. Phase 1 review locks the visual hierarchy of advisory recommendations versus accepted answers, pending batch bar layout, optional choice controls, and exact button microcopy before Phase 2 starts. No Phase 2 UI source edits occur until `canvas-brainstorm-questions.html` passes automated checks, independent review, and explicit user approval (`design_status: approved`).

## User Scenarios & Testing

### US1 - Inline answering, batch submission, answer editing, and assumptions on Overview (P1)

A user opens a `Captured` work item in Canvas, reads each recorded brainstorming question and assumption on `Overview`, answers one question immediately or drafts several answers and assumption edits to send in one batch through the active Dude session, revises an existing answer via inline `Edit`, and sees saved state only after canonical workspace read-back.

**Independent test:** Open a `Captured` work item with open and answered questions and recorded assumptions; exercise single-question send, multi-question + assumption batch staging and submission, inline revision of a recorded answer, adding and editing an assumption, tab switching and session-busy draft preservation, canonical read-back confirmation, and the collapsed disclosure behavior on a `Defined` work item.

1. Given a `Captured` work item with recorded questions and assumptions, when the user opens `Overview`, then `Recorded questions and assumptions` is expanded by default, displays each numbered question (`Q1`, `Q2`, ...) with full prompt text and answer status, displays recorded assumptions below, keeps `Keep brainstorming` accessible for open-ended notes, and clearly states that recorded questions are not `Inbox` requests.
2. Given an unanswered question, when the user types an answer in the inline field beneath that question and activates immediate send while the session is ready, then Canvas routes that single answer as literal user data through the active session's brainstorming handoff, shows a waiting-for-read-back status, and confirms saved state only once a healthy canonical repository reread reflects the updated ledger.
3. Given multiple unanswered questions and an assumption edit or addition, when the user stages each update into the pending batch and activates the batch send action, then Canvas sends all staged question answers and assumption updates together in one session turn and clears only the submitted batch after accepted delivery.
4. Given an already-answered question or a recorded assumption, when the user activates its compact inline `Edit` action, then Canvas opens an inline input pre-filled with the current recorded text so the user can send the revision immediately, add it to the pending batch, or cancel without modifying anything.
5. Given unsent drafts or staged batch items in the panel, when the user switches to another tab on the same work item and returns, or when the session is busy, disconnected, blocked by a waiting `Inbox` request, or returns uncertain delivery, then Canvas preserves every unsent draft verbatim, explains why sending is unavailable, and never automatically replays an uncertain send.
6. Given a work item in `Defined`, `In progress`, `Blocked`, `Completed`, or `Closed`, when the user opens `Overview`, then `Recorded questions and assumptions` renders collapsed inside a disclosure carrying its answered/unanswered summary and expands cleanly on click or keyboard activation.

### US2 - Accurate multi-sentence/multi-line parsing, secondary open-question counts, graceful fallback, and strict Inbox boundary (P1)

A user scans `Workbench` and opens a `Captured` work item to see accurate open-question counts across the `Status` card, `Captured` timeline step, and `Workbench` `Captured` rows without seeing ledger questions leak into `Inbox`, even when ledgers contain multi-sentence prompts, multi-line answers, empty sections, or non-standard Markdown.

**Independent test:** Project idea ledgers containing multi-sentence questions ending in periods after `?`, multi-line and bold-prefixed answers, blank `Answer:` markers, non-answer working assumptions, empty sections, and unrecognized freeform Markdown; verify exact counts on `Status` card, `Captured` timeline step, and `Workbench` `Captured` rows, honest fallback display, and zero ledger questions in `Inbox`.

1. Given a ledger whose numbered question contains multiple sentences ending with a period after `?`, and another whose answer spans multiple indented lines or uses a bold `Answer:` marker, when Canvas reads the workspace, then both questions parse completely with accurate answered and unanswered counts.
2. Given a ledger whose question has an empty `Answer:` marker or only a `Working assumption:` note, when Canvas reads the workspace, then Canvas treats that question as unanswered and includes it in open-question counts.
3. Given a `Captured` work item with open questions, when the user views `Workbench` (List or Board) and the work item's `Overview`, then the exact open-question count appears on the `Workbench` `Captured` row, the `Status` card, and the `Captured` timeline step, while `Inbox` shows zero items created from ledger questions.
4. Given a ledger whose `Open Questions` section contains unrecognized unnumbered prose rather than numbered items or an explicit empty marker, when the user views `Overview`, then Canvas shows an honest format-fallback notice with a bounded read-only excerpt and withholds any invented zero count across `Status`, timeline, and `Workbench`.

### US3 - Optional clickable choices paired with custom free-text answers (P2)

When a recorded question includes discrete choices, a user can pick an option with one click or choose a custom answer without migrating any existing free-text ledger.

**Independent test:** Render one ledger containing questions with optional choice lists alongside questions without choices; verify clickable choice selection, custom-answer free-text fallback, batch staging of choice-based answers, and unchanged free-text rendering on legacy ledgers.

1. Given an unanswered question that records an optional list of discrete choices, when the user views that question on `Overview`, then Canvas displays each choice as a clickable option alongside a custom-answer option that reveals or focuses the free-text answer input.
2. Given a user selects one of the discrete choices, when the user activates immediate send or `Add to batch`, then Canvas submits or stages the selected choice text through the same session-routed brainstorming handoff as any free-text answer.
3. Given an existing ledger whose questions declare no choice list, when Canvas renders the work item, then every question renders cleanly with the deterministic free-text input and zero errors or migration prompts.

### US4 - Upfront advisory recommendations and on-demand recommendation requests (P2)

A user reviews upfront answer recommendations with short rationales on unanswered questions (accepting, editing, or ignoring them), or asks Dude on demand to recommend an answer for one open question or all open questions with an optional guiding note. Recommendations stay strictly advisory and never alter recorded user answers or answered counts.

**Independent test:** Render open and answered questions with and without recorded recommendations; verify distinct visual treatment, `Use recommendation`, `Edit`, and `Write my own` flows, recommendation superseding once a user answer exists, single-question `Ask Dude to recommend` and section-header `Recommend for all open` handoffs with optional guiding notes, strict unanswered-count invariance, and brainstorming workflow rules preserving blank `Answer:` lines.

1. Given an unanswered question with a recorded advisory recommendation and rationale, when the user views that question on `Overview`, then Canvas renders the recommendation inside a visually distinct advisory block clearly labeled as a proposal rather than a recorded answer, with `Use recommendation`, `Edit`, and `Write my own` actions, and continues counting the question as unanswered.
2. Given an unanswered question with a recorded recommendation, when the user selects `Use recommendation`, then Canvas loads the recommended answer for explicit user submission (immediate send or batch staging) without writing directly to disk; when the user selects `Edit`, Canvas opens the editable answer input pre-filled with the recommendation text; when the user selects `Write my own`, Canvas focuses a blank answer input.
3. Given a question that now has a recorded user answer alongside an earlier recorded recommendation, when Canvas renders the question, then the recorded user answer takes primary prominence and the earlier recommendation is superseded (hidden behind a quiet secondary disclosure or muted reference).
4. Given one or more unanswered questions, when the user activates `Ask Dude to recommend` on a question or `Recommend for all open` in the section header (optionally adding a guiding note), then Canvas sends a recommendation-only brainstorming handoff to the active session instructing Dude to write only advisory recommendations and leave user `Answer:` lines blank.

## Edge Cases

| Condition | Required behavior |
| --- | --- |
| Question prompt has multiple sentences ending with `.` after `?` | Parse the entire multi-sentence prompt as one numbered question and count it accurately. |
| Question has an empty `Answer:` line or only a `Working assumption:` note | Treat the question as unanswered and keep its inline answer controls active. |
| Recorded `Answer:` spans multiple indented lines, paragraphs, or bullets, or uses bold/bulleted `Answer:` formatting | Preserve the complete answer text cleanly in both read view and inline `Edit` pre-fill, and count the question as answered. |
| Question includes a recorded `Recommendation:` but no recorded user `Answer:` | Count the question as unanswered; render the recommendation as advisory only until the user submits an answer and read-back confirms it. |
| Question has both a recorded user `Answer:` and an earlier `Recommendation:` | Display the recorded user answer as the authoritative answer, count the question as answered, and supersede the earlier recommendation. |
| `Open Questions` section is absent, duplicated, or contains unrecognized non-empty unnumbered prose | Return unavailable or honest fallback with a bounded read-only excerpt; never invent a `0` open-question count. |
| `Assumptions` contains empty placeholder text (such as `No user-supplied assumptions recorded.`) | Show the empty-assumptions state cleanly with `+ Add assumption` rather than treating placeholder text as an editable user assumption. |
| `Assumptions` contains non-placeholder plain paragraphs instead of bullets | Display the recorded text cleanly in a bounded read-only fallback block while still allowing `+ Add assumption`. |
| User stages multiple answers and assumption updates, then switches tabs or encounters a busy session / pending `Inbox` request | Preserve all unsent drafts and staged batch items verbatim for that work item, disable send actions with an accessible explanation, and send nothing until the user retries once ready. |
| Session handoff returns uncertain delivery | Keep the user's draft visible, display an uncertain-delivery warning instructing the user to check with Dude in chat, and never automatically replay the send. |
| User submits blank/whitespace-only answer or assumption, or exceeds the bounded session handoff size limit | Block submission client-side (and reject server-side) with a clear validation message while keeping the user's input intact. |
| Work item transitions from `Captured` to `Defined` (or is already `Defined`, `In progress`, `Blocked`, `Completed`, or `Closed`) | Render `Recorded questions and assumptions` collapsed inside a disclosure with accurate answered/unanswered counts; keep read and edit controls usable when expanded. |
| System `forced-colors: active` mode enabled or viewport is `360x900` / `200%` zoom | Draw crisp system-color borders around question cards, advisory recommendation blocks, optional choice controls, batch bar, and inputs; wrap long text and code spans cleanly with zero horizontal page overflow. |

## Requirements

- **FR-001:** Canvas must deterministically read and bound each work item's `Open Questions` section (question number, full single- or multi-sentence prompt, optional discrete choices, optional advisory recommendation and rationale, single-line or multi-line recorded user answer, and strict user-answer totals, answered, and unanswered counts) and `Assumptions` section (recorded assumption entries distinct from empty placeholder notices), providing an honest bounded fallback without invented zero counts when formatting is unrecognized.
- **FR-002:** Canvas must render `Recorded questions and assumptions` on the work item `Overview` tab, expanded by default while the work item is `Captured` and collapsed into an on-demand disclosure once the work item is `Defined` or later, while keeping `Keep brainstorming` accessible alongside the section for open-ended thoughts outside specific questions.
- **FR-003:** Canvas must display canonical open-question counts on the `Status` card, the `Captured` lifecycle timeline step, and `Workbench` `Captured` rows (List and Board views), clearly state that recorded questions are not `Inbox` requests, and never surface unanswered ledger questions inside `Inbox` as `Waiting for you` items.
- **FR-004:** Canvas must provide inline answer controls directly beneath each unanswered question supporting both immediate single-question submission and staging multiple answers into a pending batch submitted together in one session turn.
- **FR-005:** Canvas must support revising any recorded answer through a compact read-by-default inline `Edit` action that opens an editable field pre-filled with the current recorded answer and allows immediate submission, adding to the pending batch, or canceling without change.
- **FR-006:** Canvas must display recorded `Assumptions` inside `Recorded questions and assumptions` and allow users to add new assumptions and edit existing assumptions inline, routing those updates through immediate submission or the same pending batch flow.
- **FR-007:** When a recorded question specifies an optional list of discrete choices, Canvas must render clickable choice controls paired with a custom free-text answer option while continuing to render all existing ledgers without choices as free-text inputs with zero migration required.
- **FR-008:** When an unanswered question includes an upfront recorded recommendation (and optional rationale), Canvas must display it in an advisory block visually distinct from recorded user answers with `Use recommendation`, `Edit`, and `Write my own` actions, and must supersede the recommendation visually once a user answer is recorded for that question.
- **FR-009:** Canvas must offer an on-demand `Ask Dude to recommend` action on each unanswered question and a `Recommend for all open` action in the section header when open questions exist, each supporting an optional user guiding note.
- **FR-010:** Advisory recommendations must never be auto-recorded as user answers, must never overwrite or alter existing user answers or user-controlled text, and must never reduce `unanswered` counts; open-question counts must depend strictly on recorded user answers.
- **FR-011:** Every single-question answer, answer revision, assumption addition or edit, multi-item batch submission, and on-demand recommendation request must route through the active Dude session's brainstorming handoff with user text serialized strictly as literal data, performing zero direct local file writes from Canvas in v1 and displaying saved confirmation only after healthy canonical workspace read-back detects a recorded change.
- **FR-012:** Canvas must preserve unsent question drafts, staged batch updates, and assumption drafts per work item while browsing other tabs or when sending is unavailable (session busy, pending `Inbox` request, disconnected, or uncertain delivery), showing a clear reason without automatically replaying uncertain sends.
- **FR-013:** Brainstorming workflow guidance must document the optional additive conventions for discrete choices and advisory recommendations under `Open Questions` and enforce that recommendation-only refreshes write only advisory recommendations, leave user `Answer:` lines blank, preserve user-controlled sections verbatim, and append a normal lifecycle log event.
- **FR-014:** The design must pass automated multi-theme, responsive, contrast, `forced-colors: active`, and Functional Realism verification, independent review, and explicit user approval (`design_status: approved`) on the standalone offline mockup at `preview_path` before any Phase 2 UI source edits begin, and shipped Canvas views must meet WCAG 2.2 AA (`>= 4.5:1` normal text, `>= 3:1` essential borders and focus indicators), `>= 24x24px` interactive targets, keyboard operability, crisp `forced-colors: active` borders, zero reliance on color alone, zero optional-pack runtime dependency, and zero horizontal overflow across all Canvas themes, GitHub-app theme following (including contrast-deficient fallback), `1440x900`, `768x900`, `360x900`, and `200%` zoom.
- **FR-015:** Rebuilt Canvas runtime assets must remain bit-for-bit deterministic, stay within the enforced combined compressed asset budget with at least `1,024` bytes of cross-platform compression headroom, and synchronize every committed asset integrity pin.

## Applicable Entities

- **Recorded Question:** One numbered entry from a work item's `Open Questions` section carrying its recorded number, full prompt text, optional discrete choices, optional advisory recommendation and rationale, and nullable recorded user answer.
- **Optional Choice:** One discrete candidate option listed beneath a recorded question, pairing a readable choice label with optional explanatory detail.
- **Advisory Recommendation:** A non-authoritative proposed answer and optional concise rationale recorded for a question; visually distinct from a user answer and excluded from answered counts.
- **Recorded Assumption:** One recorded entry in a work item's `Assumptions` section, distinct from empty placeholder copy.
- **Pending Brainstorm Draft Batch:** Tab-local unsent answers, answer edits, and assumption additions or edits staged for one work item until sent in a single session turn or cleared by the user.
- **Brainstorm Handoff Submission:** One bounded session request routed to the active Dude session for a validated work item target in either `update` mode (recording literal user answers and assumptions) or `recommend` mode (generating advisory recommendations only).

## Visual Success Criteria

- **VSC-001:** Shipped Canvas `Recorded questions and assumptions` views, secondary counts (`Status` card, `Captured` timeline step, `Workbench` `Captured` rows), collapsed `Defined` disclosure, and fallback/busy/read-back states match the explicitly approved Phase 1 mockup at `.dude/specs/119-canvas-brainstorm-questions/design/canvas-brainstorm-questions.html` without unapproved deviations.
- **VSC-002:** Unanswered questions, advisory recommendations, staged-in-batch drafts, and recorded user answers are distinguishable at a glance using clear structure, labels, and icons (never color alone), with recommendations unmistakably marked as advisory and superseded once a user answer exists.
- **VSC-003:** Every supported theme and mode (Clearline, Dude, and Strata in light and dark, plus GitHub-app light/dark host palettes and contrast-deficient host fallback) passes WCAG 2.2 AA contrast (`>= 4.5:1` normal text, `>= 3:1` essential borders, interactive strokes, and keyboard focus rings) and draws crisp system-color borders under `forced-colors: active`.
- **VSC-004:** At `1440x900`, `768x900`, `360x900`, and `200%` zoom (covering expanded `Captured`, collapsed and expanded `Defined`, an active batch bar, inline edit, optional choices, and long multi-sentence prompts), every interactive control meets `>= 24x24px` hit area with zero horizontal page overflow and zero clipped text.
- **VSC-005:** Both the Phase 1 mockup and shipped Canvas maintain Clearline's flat 1px hairline discipline (zero gradients, zero backdrop blur, zero decorative shadows, zero card-in-card nesting, zero external network fetches) and satisfy Functional Realism with zero dead or unbuildable controls.

## Success Criteria

- **SC-001:** The standalone offline Phase 1 mockup at `.dude/specs/119-canvas-brainstorm-questions/design/canvas-brainstorm-questions.html` passes automated multi-theme, breakpoint, contrast, `forced-colors: active`, and Functional Realism verification, independent review, and explicit user approval (`design_status: approved`) before any Phase 2 UI source edits begin.
- **SC-002:** Automated unit and contract tests verify deterministic parsing of multi-sentence prompts, multi-line and bold-prefixed answers, blank `Answer:` and `Working assumption:` non-answers, optional choices, advisory recommendations with rationale, strict user-answer counts, `Assumptions` items versus placeholders, graceful unrecognized-format fallback, index-level counts for `Workbench`, bounded `update`/`recommend` session handoff validation, and brainstorming workflow instruction contracts with zero regressions.
- **SC-003:** Automated real-browser tests verify expanded `Captured` vs collapsed `Defined` disclosure, single-question submission, multi-item batch submission (mixing answers and assumptions), inline `Edit` of recorded answers and assumptions, optional clickable choices plus custom free-text fallback, upfront recommendation `Use recommendation`/`Edit`/`Write my own` flows, superseded recommendations on answered questions, single-question and all-open on-demand recommendation handoffs with optional guiding notes, secondary counts across `Status`, timeline, and `Workbench` `Captured` rows, strict `Inbox` separation, draft preservation across tab switches and blocked/busy/uncertain sends, and canonical read-back confirmation.
- **SC-004:** Automated geometry, contrast, accessibility, and screenshot comparison checks across Clearline, Dude, and Strata (light and dark), GitHub-app theme following (including contrast-deficient fallback), `forced-colors: active`, `1440x900`, `768x900`, `360x900`, and `200%` zoom report zero horizontal overflow, zero clipping, `>= 24x24px` targets, and WCAG 2.2 AA compliance.
- **SC-005:** Zero direct workspace file writes occur from Canvas when submitting answers, assumption edits, or recommendation requests; every mutation routes strictly through the active session handoff as literal data, and recommendation-only requests leave user answers untouched.
- **SC-006:** Deterministic asset builds, development projections, synchronized asset integrity and raw byte-size pins, cross-platform combined compressed asset budget headroom (`>= 1,024` B), and definition lint pass with zero failures.

## Assumptions

- No user-supplied assumptions were recorded on `.dude/ideas/119-canvas-brainstorm-questions.md`.
- All five clarifying questions (Q1-Q5) on `.dude/ideas/119-canvas-brainstorm-questions.md` were explicitly answered by the user on `2026-12-20T03:26:57Z`, leaving zero open definition questions.
- Read-only upstream references: `.dude/ideas/052-dude-canvas-ui.md`, `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`, `.dude/specs/089-dude-canvas-redesign/spec.md`, `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`, and `.dude/specs/113-canvas-inbox-permission-form/spec.md` provide continuity context; `119` explicitly discloses departures `D1`-`D3` from `089` above.

## Revision Log

- 2026-12-20 03:37 UTC - initial first definition created (design_status: exploring) from resolved draft ledger .dude/ideas/119-canvas-brainstorm-questions.md
- 2026-12-20 18:18 UTC - user reported Round 1 mockup looked cluttered with screen recording; preserved Round 1 at design/variants/round-1/canvas-brainstorm-questions-r1.html and redesigned decluttered Round 2 at design/canvas-brainstorm-questions.html
- 2026-12-20 23:49 UTC - settled and recorded explicit user approval ("Approved.") for Round 2 preview .dude/specs/119-canvas-brainstorm-questions/design/canvas-brainstorm-questions.html (145,580 B, sha256:60374bd9d41b15533d7b5bbdf26cceded54bc846ffca79e50b37f42fb33d958a) and departures D1-D3; set design_status: approved
