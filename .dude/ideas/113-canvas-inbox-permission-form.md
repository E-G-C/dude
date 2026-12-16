---
title: Canvas Inbox Native Permission Form Fix
slug: canvas-inbox-permission-form
status: defined
spec_path: .dude/specs/113-canvas-inbox-permission-form/spec.md
work_intent: fix
work_domain: code
---

# Idea: Canvas Inbox Native Permission Form Fix

## Idea

Fix the native Canvas Inbox `permission` request form so it aligns with the approved `089` and `098` flat hairline Inbox design while preserving every native safety and confirmation boundary.

While viewing a live Canvas `permission` request screenshot, the user asked:

> Why it renders so badly? It shouldn't the A2UI get a better user interface for this approval?
> That's exactly the whole purpose of the new EOI design. Why is it so bad? What happened?

At 2026-12-15T19:48:41Z (`2026-12-15T14:48:41.275-05:00`), after the root cause was identified, the user directed:

> fix   Capture and fix the native permission issue

At 2026-12-15T20:45:10Z, immediately after inspecting the rendered permission screenshots, the user directed:

> User should not be typing. The whole point of a2ui  is to avoid chat interface and having the user entering literally string of text. So anything that needs to be approved should be reframed in a high level way that should be comfortable for the user. I'm telling you this because I'm seeing the mockups you are creating.

At 2026-12-15T20:54:53Z (`2026-12-15T15:54:53.641-05:00`), choosing Option 1 to re-scope `113`, the user directed:

> Re-scope 113 now to remove typed confirmation from Canvas approvals

## Open Questions

None. The user's explicit re-scope choice settled the direction; no open questions block re-definition.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Defined outcome

Re-defined `.dude/specs/113-canvas-inbox-permission-form/` (`spec.md`, `plan.md`, `tasks.md`) as a design-gated feature (`work_type: design`, `design_status: exploring`, `preview_path: .dude/specs/113-canvas-inbox-permission-form/design/canvas-permission-approval.html`) delivering click-first, zero-typing Canvas approvals while preserving every provider security binding and chat-only literal confirmation fallback:

- **Phase 1 (`T000@b7c4e109`):** Produce, verify across themes/viewports/forced-colors, independently review, settle (`design_status: proposed`), and obtain explicit user approval via Canvas Review (`design_status: approved`) on the standalone offline HTML mockup at `.dude/specs/113-canvas-inbox-permission-form/design/canvas-permission-approval.html` before any Phase 2 UI source edits.
- **Phase 2 (`T001@5a9e3d72`, `deps: T000@b7c4e109`):** Implement the approved click-first native Canvas `permission` UI via `dude-pack-shadcn-specialist` (plain-language summary, affected items list, collapsed `Technical details` disclosure, zero confirmation typing, zero-typing `Decline` with optional note, unified wrapping action bar, and bound-import restrictions), update `dude-work-intake` handoff guidance to route non-destructive approvals to A2UI `scope_choice`, reclaim multi-KB combined gzip headroom across macOS and Linux CI, rebuild and project assets with updated pins, update superseded `057`/`073`/`098`/`113` browser tests, and complete independent Tester and Code Reviewer verification.

## Brainstorm Notes

### Zero-typing, high-level click-first Canvas approvals

Earlier inspection of `src/extensions/dude/frontend/needs-you.jsx` and `src/extensions/dude/frontend/styles.css` found legacy `057` permission markup left un-migrated after `098` (`FR-004`) kept `permission` requests strictly native: stacked `.dude-scope.dude-needs-scope` slabs dumped raw hashes and IDs directly into the form, a multi-line `<Textarea>` required typing a literal phrase, and `Defer` and `Save as work item` split onto a separate row. Under the user's re-scope directive, `113` replaces typed confirmation in Canvas with a high-level, click-first approval experience:

- **Plain-language approval summary:** Reframe Canvas `permission` approvals around a comfortable, plain-language summary of what will happen, affected items, and readiness or eligibility context. Follow familiar desktop and web approval conventions (GitHub pull request approvals, VS Code workspace trust and extension install confirmations, and macOS permission sheets) inside Canvas's flat 1px Clearline hairline workspace from `089` and `098`.
- **Collapsed technical details:** Tuck raw 64-character `sha256:` target revisions, request and source IDs, and technical operation identifiers behind a collapsed `Technical details` disclosure. When expanded, every field displays without truncation and remains bound identically in the provider payload.
- **Click-first consent and unified action row:** Remove the `Enter the exact confirmation` text box and the visible `Required literal confirmation` phrase block from Canvas's permission UI. Replace typed transcription with an unchecked deliberate consent checkbox paired with explicit primary consent and `Decline` buttons. Make any decline note optional so declining requires no mandatory typing, sending a clear default when left blank. Keep `Defer` and session-only `Save as work item` in the same unified wrapping row for non-import requests; bound-import requests keep only the approve and decline controls.
- **Preserved provider security:** Keep full validation in `src/extensions/dude/lib/needs-you.mjs`: exact `operation`, exact `targets` (with exact revisions), exact `confirmation` binding, freshness (`source_changed`), one-shot delivery, and owner revalidation. Canvas attaches the request's bound `confirmation` token only after explicit user consent (checkbox plus primary click). Chat-only sessions without Canvas retain literal typed confirmation.
- **Handoff guidance alignment:** Update `src/skills/dude-work-intake/SKILL.md` (projected to `.github/skills/dude-work-intake/SKILL.md`) so non-destructive approvals, such as Ship prerequisite plans, are sent as click-first A2UI `scope_choice` requests. High-trust `permission` approvals remain strictly native click-first so agent-supplied A2UI controls cannot forge or bypass consent.

### Mandatory UI mockup approval gate

Removing typed confirmation and reframing `permission` approvals around a plain-language summary and a collapsed `Technical details` disclosure changes the visual layout and interaction model beyond `089` and `098`. Under `dude-pack-design-workflow` and the project UI mockup approval guardrail:

- Re-defining `113` enters `dude-pack-design-workflow` (`work_type: design`, `design_status: exploring`, `preview_path: .dude/specs/113-canvas-inbox-permission-form/design/canvas-permission-approval.html`).
- Phase 1 produces, verifies, reviews, and submits the standalone offline HTML mockup (including via Canvas Review) for explicit user approval (`exploring` -> `proposed` -> `approved`) before Phase 2 UI source edits proceed.
- Retain the approved `089` and `098` flat 1px hairline visual system across Clearline, Dude, Strata (light and dark), GitHub-app follow, and `forced-colors`, and route component work in `src/extensions/dude/frontend` through `dude-pack-shadcn-specialist` per `.dude/memory/decisions.md`.

### Supersession and operational notes

- **Superseded Canvas typed-confirmation UX:** This re-scope explicitly supersedes the Canvas typed-confirmation UX from `057`, `073`, and `098`. Phase 2 updates the corresponding browser tests in `scripts/dude-canvas-ui/browser.test.mjs`, `scripts/dude-canvas-ui/t011-browser.test.mjs`, and `scripts/dude-canvas-ui/t012-installed-host.mjs` to test click-first approval and the expandable `Technical details` disclosure instead of typing into `Enter the exact confirmation`.
- **Cross-compressor gzip headroom risk:** Code Reviewer and Rubber Duck Retrospective flagged a 12-byte gzip headroom margin (`348,388` / `358,400` B on macOS against the `> 10,000` B floor in `scripts/dude-canvas-ui/build.test.mjs`). Reclaim safe multi-KB headroom during Phase 2, for example by retiring the redundant `isSafeRegexPattern` heuristic in `src/extensions/dude/lib/a2ui.mjs` (identified in `098`'s retrospective) or trimming unneeded bytes cleanly, so Linux CI GNU `gzip` passes reliably.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-15T19:51:58Z - brainstorm: Captured first draft for fixing the native Canvas Inbox permission form layout and aligning it with the approved 089/098 flat hairline Inbox surface.
- 2026-12-15T19:54:40Z - define: Created lean definition package at .dude/specs/113-canvas-inbox-permission-form/spec.md for the native Canvas Inbox permission form fix.
- 2026-12-15T20:01:28Z - lightweight: Claimed T001@5a9e3d72 [~], rendered derived board in .dude/specs/113-canvas-inbox-permission-form/tasks.md, and routed src/extensions/dude/frontend component implementation to shadcn UI Specialist (dude-pack-shadcn-specialist).
- 2026-12-15T20:55:38Z - brainstorm: Recorded user re-scope directive removing typed confirmation from Canvas approvals in favor of a high-level click-first approval experience with mandatory Phase 1 mockup approval.
- 2026-12-15T20:58:42Z - define: Re-defined .dude/specs/113-canvas-inbox-permission-form/spec.md as a design-gated feature (design_status: exploring) for click-first zero-typing Canvas approvals with Phase 1 mockup approval before Phase 2 UI changes.
- 2026-12-15T21:13:53Z - reconcile: Applied re-definition reconciliation (new T000@b7c4e109 [ ] for Phase 1 design mockup and approval gate; changed T001@5a9e3d72 [~] -> [ ] with deps: T000@b7c4e109; 0 dropped) and rendered derived board.
- 2026-12-15T21:14:27Z - lightweight: Claimed T000@b7c4e109 [~] (Phase 1 design mockup and explicit user approval gate) and routed standalone HTML mockup authoring to Coder (dude-pack-coding-coder).
- 2026-12-15T22:04:42Z - design: Settled design_status: proposed for .dude/specs/113-canvas-inbox-permission-form/design/canvas-permission-approval.html (sha256:2a4bed087a1d2fc2fa243e2cc5d63817fa5408db56729c0c46fa6bd41aeadbf4) after independent Tester (108/108) and Reviewer (APPROVE); publishing to Canvas Review for explicit user approval.
- 2026-12-15T22:29:16Z - design: Recorded explicit user approval ("approved") for .dude/specs/113-canvas-inbox-permission-form/design/canvas-permission-approval.html (sha256:2a4bed087a1d2fc2fa243e2cc5d63817fa5408db56729c0c46fa6bd41aeadbf4) and departures D1-D4; set design_status: approved.
- 2026-12-15T22:29:16Z - close: Closed T000@b7c4e109 [x] after independent Tester (108/108), independent Reviewer (APPROVE), explicit user approval, and dude-lint (0 failures).
- 2026-12-15T22:29:16Z - lightweight: Claimed T001@5a9e3d72 [~] (Phase 2 approved click-first zero-typing implementation) and rendered derived board in .dude/specs/113-canvas-inbox-permission-form/tasks.md.
- 2026-12-15T23:16:36Z - design: Design Close Protocol classification for T001@5a9e3d72: Matches approved spec (live Canvas renders at 1440x900 light/dark and 360x900 expanded verified side by side against approved canvas-permission-approval.html; design_status: approved retained).
- 2026-12-15T23:16:36Z - close: Closed T001@5a9e3d72 [x] (Feature 113-canvas-inbox-permission-form complete: 2/2 tasks done) after independent Tester (902/902 unit/build/release/contract + 17/17 browser + 5/5 t011 + 10,663 B gzip headroom + live visual match), independent Code Reviewer (APPROVE, 0 blockers), retrospective recorded, and dude-lint (0 failures).
