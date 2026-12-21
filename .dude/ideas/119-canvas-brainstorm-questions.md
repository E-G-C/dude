---
title: Canvas Brainstorming Questions UI
slug: canvas-brainstorm-questions
status: defined
spec_path: .dude/specs/119-canvas-brainstorm-questions/spec.md
work_intent: create
work_domain: code
---

# Idea: Canvas Brainstorming Questions UI

## Idea

Implement the Canvas brainstorming questions UI originally proposed in the `089-dude-canvas-redesign` mockup so users can inspect and answer recorded brainstorming questions inside Dude Canvas without falling back to Markdown files or chat.

At 2026-12-20T02:55:51Z, the user wrote:

> The 089-dude-canvas-redesign.md mockup originally proposed a UI for brainstorming questions, but this requirement was lost; users currently must use markdown or chat instead. To restore the intended high-level abstraction and UX, let’s implement the UI.

At 2026-12-20T03:22:10Z, the user added:

> You could use some learnings from this exact session, for example. The answer to the questions should offer as well answer recommendations , In the same way I'm asking you to analyze and advise.

At 2026-12-20T03:26:57Z, the user confirmed:

> - accepted the recommendations for Q1 through Q5.
> - yes, v1 should  include optional clickable choices

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should this feature restore the `089` Round 5 mockup flow (listing each recorded question and answer on the work item Overview with an `Answer in a note` button that pre-fills `Keep brainstorming`), or provide inline per-question answer inputs that also support submitting several answers in one batch?
   Answer: Use inline per-question answer inputs directly beneath each question, supporting both single-question immediate submission and drafting several answers to send together in one batch (GitHub PR review pattern). Keep `Keep brainstorming` alongside the list for open-ended thoughts outside a specific question.
2. Should users be able to revise existing answers and add or edit `## Assumptions` from Canvas, or should the UI focus on viewing assumptions and answering unanswered questions?
   Answer: Support answering open questions, revising existing answers through a compact inline `Edit` action (Linear/Notion read-by-default inline editing), and viewing, adding, or editing `## Assumptions` in the same section.
3. Should submitted answers always go through the active Dude session (`brainstorm` handoff so Dude and the Spec Lead record the update, append to the log, and continue brainstorming with canonical read-back), or should Canvas also write answers directly to the ledger file without a session turn?
   Answer: Route every answer and assumption submission through the active Dude session (`brainstorm` handoff to Spec Lead, showing saved state only after canonical read-back), while preserving unsent drafts in the Canvas panel while reading or while the session is busy (GitHub pending review draft pattern). No direct local file writes from Canvas without a session turn in v1.
4. Should recorded brainstorming questions stay strictly on the work item `Overview` tab (expanded while `Captured`, collapsed into a disclosure once `Defined`, and separate from `Inbox` requests), or should unanswered questions also surface in `Inbox` or use structured A2UI choice controls when a question presents discrete options?
   Answer: Keep recorded brainstorming questions on the work item `Overview` tab (expanded while `Captured`, collapsed into a disclosure once `Defined` or later), with open-question counts on the Status card, Captured timeline step, and Workbench Captured rows; keep `Inbox` strictly for live requests actively waiting on the user (GitHub Issues vs Notifications / Linear Backlog vs Inbox). Include inline free-text as the deterministic baseline across all existing ledger files, and include optional clickable choices in v1 via a lightweight optional `Options:` bullet convention paired with a custom-answer field (while live A2UI forms remain in `Inbox` for active blocking prompts).
5. Should Canvas support both upfront recorded answer recommendations on question cards (with one-click accept or edit before submitting, kept distinct from a recorded user `Answer:`) and an on-demand `Ask Dude to recommend` action (for one question or all unanswered questions, with an optional guiding note), or only one of those two modes?
   Answer: Support both upfront recorded answer recommendations on question cards (`Recommendation:` plus short rationale in Markdown, rendered like GitHub PR suggested changes with `Use recommendation`, `Edit`, and `Write my own`, visually distinct from accepted answers and superseded once a user `Answer:` is recorded) and an on-demand `Ask Dude to recommend` action per unanswered question and in the section header (`Recommend for all open`) with an optional guiding note, routed through the active Dude session so Spec Lead writes recommendations only and leaves `Answer:` blank.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Settled v1 scope (Q1-Q5 resolved 2026-12-20T03:26:57Z)

- **Surface placement and counts:** Render `Recorded questions and assumptions` on the work item `Overview` tab, expanded while `Captured` and collapsed into a disclosure once `Defined` or later. Surface open-question counts on the Status card, the `Captured` timeline step, and `Workbench` `Captured` rows. Keep `Inbox` strictly for live requests actively waiting on the user (never surface unanswered ledger questions as `Waiting for you` items). Keep `Keep brainstorming` alongside the list for open-ended notes outside a specific question.
- **Inline answering, batch drafting, editing, and assumptions:** Place inline per-question answer inputs directly beneath each question, supporting single-question immediate submission and drafting several answers to send together in one batch (GitHub PR review pattern). Support revising recorded answers through a compact inline `Edit` action (read-by-default inline editing), plus viewing, adding, and editing `## Assumptions` in the same section.
- **Optional clickable choices:** Keep inline free-text as the deterministic baseline across all existing ledger files, and render optional clickable choices in v1 when a question includes a lightweight `Options:` bullet list, paired with a custom-answer field. Keep live A2UI forms in `Inbox` for active blocking prompts.
- **Advisory answer recommendations:** Support both upfront recorded recommendations (`Recommendation:` plus a short rationale, rendered like GitHub PR suggested changes with `Use recommendation`, `Edit`, and `Write my own`, visually distinct from recorded answers and superseded once a user `Answer:` exists) and on-demand `Ask Dude to recommend` per unanswered question and in the section header (`Recommend for all open`) with an optional guiding note. Recommendations stay advisory: Canvas never auto-records a recommendation as an accepted answer, and `unansweredQuestions` remains based strictly on recorded user `Answer:` values.
- **Session-routed writes and draft preservation:** Route every answer, assumption, and recommendation request through the active Dude session (`brainstorm` handoff to Spec Lead), showing saved state only after canonical read-back. Preserve unsent drafts in the Canvas panel while reading or while the session is busy. No direct local file writes from Canvas without a session turn in v1.

### 089 mockup origin and current baseline gaps

- **089 mockup origin:** The `089` Round 5 mockup (`.dude/specs/089-dude-canvas-redesign/design/source/src/r5-item.js`, `r5-events.js`, `r5-diagrams.js`, `r5-work.js`, `r5.css`, and `design/data/r5-extras.json`, informed by Round 3's concept plan and Round 4's UX blueprint scenario `S3`) proposed the `Recorded questions and assumptions` Overview section, the Inbox boundary notice, numbered `Q1`/`Q2` rows, inline `## Assumptions`, and counts across Status, Timeline, and Workbench. `.dude/specs/089-dude-canvas-redesign/spec.md` and `plan.md` shipped `Keep brainstorming` (`FR-020`) and the five-tab Feature workspace (`FR-025`) without structured `## Open Questions` or `## Assumptions` projection.
- **Current shipped baseline and parser gaps:**
  - `src/extensions/dude/lib/projection.mjs` (`countOpenQuestions`, lines 785-819) projects only an integer `unansweredQuestions` count on the selected work projection. It misses multi-sentence questions ending with a period after `?` (`^\s*\d+\.\s+.+\?\s*$`), checks only single-line `^\s*Answer:\s*\S` markers, and omits individual prompts, answers, options, recommendations, totals, and `## Assumptions`.
  - `src/extensions/dude/frontend/feature-view.jsx` (lines 398 and 442-443) renders one summary sentence under `Recorded questions` and the `Captured` timeline open count; `StatusCard` and `Workbench` rows display no question counts.
  - `src/extensions/dude/lib/needs-you.mjs` already provides the closed `brainstorm` lifecycle action on `POST /api/actions/lifecycle` accepting an optional literal user `note` for a validated `idea` or `feature` target over the joined Copilot session.

### Optional Markdown format and expected touchpoints

- **Additive ledger Markdown conventions:** Both `Options:` (bullet list of discrete choices) and `Recommendation:` (proposal plus short rationale) are optional fields beneath numbered items in `## Open Questions`, so existing ledgers render cleanly as free-text questions without migration. Recommendation writes occur only through explicit `brainstorm` refresh, preserve existing user answers and wording verbatim, and leave `Answer:` blank.
- **Projection (`src/extensions/dude/lib/projection.mjs`, `src/extensions/dude/projection.test.mjs`):** Deterministically parse and bound `## Open Questions` (number, multi-sentence prompt, optional `Options:` items, optional advisory `Recommendation:` and rationale, recorded multi-line or single-line `Answer:`, strict user-answer totals/answered/unanswered counts, and graceful fallback for unrecognized Markdown) and `## Assumptions`, plus index-level counts for `Workbench` `Captured` rows.
- **Session handoff (`src/extensions/dude/lib/needs-you.mjs`, `src/extensions/dude/lib/canvas-server.mjs`):** Carry structured or formatted single-answer, batch-answer, assumption-edit, and on-demand recommendation requests through the existing `brainstorm` lifecycle action over the joined session.
- **Brainstorm workflow instructions (`src/skills/dude-feature-definition/SKILL.md`, `src/agents/dude-spec-lead.agent.md`):** Document the optional `Options:` and `Recommendation:` conventions and the advisory ownership rule (recommendation-only refreshes leave `Answer:` blank and never alter user-owned text), then re-project `.github/` with `node scripts/build-dev.mjs`.
- **Frontend and bundle build (`src/extensions/dude/frontend/feature-view.jsx`, `src/extensions/dude/frontend/workbench.jsx`):** Route component work to `dude-pack-shadcn-specialist`, preserving `052`/`089` continuity and Canvas themes. Rebuild with `node scripts/dude-canvas-ui/build.mjs`, project with `node scripts/build-dev.mjs`, and update every pinned `app.js` / `app.css` SHA-256 hash and raw byte size across test scripts (`git grep <old hash>`).
- **Tight gzip budget:** `scripts/dude-canvas-ui/build.test.mjs` currently enforces `APP_GZIP_BUDGET_BYTES = 399_360` with `1,531 B` of combined `gzip -9 -n` headroom left after `117`. Definition planning should explicitly address whether to reclaim bundle bytes or recalibrate `APP_GZIP_BUDGET_BYTES` while keeping a `>= 1,024 B` BSD/GNU gzip margin.
- **Mandatory UI mockup approval gate:** Run `dude-pack-design-workflow` (`design_status`: `exploring -> proposed -> approved`) with preserved variants and obtain explicit user approval before editing UI source.

### Packaging assessment

- **Single cohesive definition package:** All five resolved questions serve one user outcome (inspecting, answering, editing, and getting advisory recommendations on recorded brainstorming questions and assumptions in Canvas) and share the same ledger parser, `brainstorm` session handoff, and `Overview` UI surface. Splitting the parser or Spec Lead Markdown conventions into a separate headless feature would have no production caller until the UI ships.
- **Phased delivery inside one package:** Phase 1 satisfies the mandatory UI mockup and approval gate. Phase 2 can organize implementation into prioritized stories within the same package (Story 1: projection fixes, Overview section, inline/batch answers, answer editing, assumptions, and secondary counts; Story 2: optional `Options:` clickable choices; Story 3: upfront `Recommendation:` cards and on-demand `Ask Dude to recommend` plus Spec Lead skill instructions) without creating a multi-feature chain.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-20T02:55:51Z - brainstorm: Captured first draft for Canvas Brainstorming Questions UI based on the omitted 089 mockup requirement.
- 2026-12-20T03:22:10Z - brainstorm: Appended user requirement for brainstorming answer recommendations, added Q5, and updated managed brainstorm notes with advisory-ownership and touchpoint details.
- 2026-12-20T03:26:57Z - brainstorm: Recorded user acceptance of recommendations for Q1-Q5 (including optional clickable choices in v1) and refreshed managed brainstorm notes with settled v1 scope, optional Markdown format touchpoints, and single-package assessment.
- 2026-12-20T03:37:03Z - define: Created first definition package at .dude/specs/119-canvas-brainstorm-questions/spec.md (design_status: exploring) with spec.md, plan.md, and tasks.md.
- 2026-12-20T04:20:36Z - work: Claimed T000@c9a41e02 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-20T23:49:02Z - design: Recorded explicit user approval ("Approved.") for Round 2 canonical preview .dude/specs/119-canvas-brainstorm-questions/design/canvas-brainstorm-questions.html (145,580 B, sha256:60374bd9d41b15533d7b5bbdf26cceded54bc846ffca79e50b37f42fb33d958a; Round 1 preserved at design/variants/round-1/canvas-brainstorm-questions-r1.html; independent Tester 13/13, independent Reviewer APPROVE with 0 blocking findings) and departures D1-D3; set design_status: approved on .dude/specs/119-canvas-brainstorm-questions/spec.md. T000@c9a41e02 remains [~] because the autonomous Work runner process (pid 88006) terminated during session interruption, leaving orphan ownership pair ef29d424ce9e9a05b1a1734744770a5cecb2f722efa9221e73102b21f5b2f50b awaiting operator absence confirmation and manual cleanup.
- 2026-12-20T23:51:36Z - close: After user confirmation that no old Work invocation remained for ef29d424ce9e9a05b1a1734744770a5cecb2f722efa9221e73102b21f5b2f50b, removed the orphan checkpoint and claim pair (proved absent via driver.mjs ownership), closed T000@c9a41e02 ([x]) in Lightweight Execution after independent Tester (13/13 headless Chromium CDP + dude-lint), independent Reviewer (APPROVE, 0 blocking findings), and explicit user approval (design_status: approved), and rendered the derived board.
- 2026-12-20T23:51:59Z - work: Claimed T001@d7b52f18 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-21T01:14:49Z - close: Closed T001@d7b52f18 ([x]) in Lightweight Execution after Coder resolved both blocking parser findings and both non-blocking items in projection.mjs and projection.test.mjs, regenerated .github/ via build-dev.mjs, independent Tester passed projection (109/109), needs-you (271/271), build-dev (32/32), build-release (27/27), current-format-contract (248/248), live behavioral/parity probe (9/9), dude-lint (0 failures), git diff --check, and the 119 T001 canvas-server HTTP test (sole canvas-server failure was pre-existing intermittent Darwin T008 packs.mjs flake), and independent Code Reviewer returned APPROVE with 0 blocking findings; rendered derived board.
- 2026-12-21T01:15:36Z - work: Claimed T002@e8c63a24 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-21T03:20:23Z - design: Design Close Protocol classification for T002@e8c63a24: Matches approved spec (live Canvas captures dc-01..dc-06 including dc-04-defined-expanded-1440.png verified side by side against approved Round 2 canvas-brainstorm-questions.html across Clearline light/dark, 360px mobile, collapsed and expanded Defined disclosures, Workbench counts/fallback, and forced-colors: active; design_status: approved retained).
- 2026-12-21T03:20:23Z - close: Closed T002@e8c63a24 ([x]) on autonomous Work recovery attempt 2 (address-review, runner settled ended/task-settled, acceptedRevision 4, ownership absent) after shadcn UI Specialist fixed both blocking Attempt 1 review findings and both polish items, rebuilt deterministic Canvas assets (app.js 1,288,805 B / 385,280 B gzip, app.css 154,254 B / 23,935 B gzip, combined 409,215 / 411,648 B = 2,433 B headroom) and synchronized all 5 app.js and 2 app.css pins, independent Tester passed 11/11 checks (build.test 37/37, build-dev 32/32, build-release 27/27, current-format-contract 248/248, full Chromium browser.test 153/153, full Chromium t011-browser 32/32, t012 syntax+pins, live dc-04 collapsed/expanded captures, dude-lint 0 failures, git diff --check), and independent Code Reviewer returned APPROVE (Matches approved spec, 0 blocking findings).
- 2026-12-21T03:20:23Z - work: Completed feature 119-canvas-brainstorm-questions (3/3 tasks [x], no ready task remaining); recorded advisory Ship completion retrospective in .dude/specs/119-canvas-brainstorm-questions/retrospective.md.
