---
title: Canvas Inbox Native Permission Form Fix
slug: canvas-inbox-permission-form
work_type: design
design_status: approved
approved_direction: "Round 2 click-first zero-typing Canvas approval mockup (canvas-permission-approval.html, 140,155 B, sha256:2a4bed087a1d2fc2fa243e2cc5d63817fa5408db56729c0c46fa6bd41aeadbf4) and departures D1-D4 from 057/073/098"
preview_path: .dude/specs/113-canvas-inbox-permission-form/design/canvas-permission-approval.html
---

# Design Proposal: Canvas Inbox Native Permission Form Fix

Replace typed literal confirmation inside Canvas `Inbox` `permission` requests with a high-level, click-first approval surface while keeping every underlying provider security check, bound-import restriction, native-only consent boundary, and chat-only literal confirmation fallback intact.

Design is `approved`. The user's literal reply `approved` at 2026-12-15T22:29:16Z explicitly approves the canonical preview at `preview_path` (`.dude/specs/113-canvas-inbox-permission-form/design/canvas-permission-approval.html`, `140,155` B, `sha256:2a4bed087a1d2fc2fa243e2cc5d63817fa5408db56729c0c46fa6bd41aeadbf4`; verified `108/108` by independent Tester and `APPROVE` with `0` findings by independent Reviewer) and departures `D1`–`D4` from `057`, `073`, and `098`. Preserved round-1 variant remains untouched at `design/variants/round-1/canvas-permission-approval-r1.html`. This approval applies only to this exact mock revision and authorizes Phase 2 implementation (`T001@5a9e3d72`).

## Visual Intent

Draw on established desktop and web approval conventions — GitHub pull request review approvals, VS Code workspace trust and extension install dialogs, and macOS permission sheets — adapted to Canvas's approved `089` and `098` flat 1px Clearline hairline workspace. Approvals present clear human consequences first, move raw technical identifiers into an on-demand disclosure, and ask for one deliberate click-first consent decision rather than manual string transcription.

### Should Feel

- Calm, scannable, and human-readable: a single flat 1px hairline approval surface states what will happen in plain language, lists affected items in a clean decimal-numbered list, and explains owner readiness or eligibility context at a glance.
- Deliberate without typing friction: users review the summary, optionally inspect full technical audit details in one click, check one explicit unchecked consent box, and click a clear primary approval action or a zero-typing `Decline` action from one unified wrapping action bar.
- Transparent and auditable on demand: expanding `Technical details` reveals the complete untruncated operation identifier, request reference and revision, source identity and revision, and each target's exact 64-character revision hash without wrapping overflow or visual clutter.

### Should Never Feel

- Like a chat transcription chore or raw log dump: zero confirmation typing boxes, zero visible raw confirmation phrase blocks in Canvas, zero inline 64-character revision hashes cluttering the high-level scan, and zero stacked accent-barred scope slabs.
- Decorative or ungrounded: zero gradients, zero glass or backdrop blur, zero decorative shadows, zero card-in-card nesting, zero dead controls, and zero unbuildable mockup shortcuts.
- Permissive with high-trust consent: agent-supplied A2UI controls must never replace, mimic, or bypass native `permission` consent controls or native `preview` Review approval, and consent must never be pre-checked.

## Scope And Surfaces

### In Scope

1. **High-level click-first native Canvas `permission` approval surface:** One flat 1px hairline `Action summary` surface showing plain-language consequences (`What will happen`), a decimal-numbered list of affected items with count, and owner readiness or eligibility context; a collapsed-by-default `Technical details` disclosure holding the full untruncated scope identity, operation identifier, request and source identities and revisions, and every target's exact 64-character revision hash; an unchecked deliberate consent checkbox; and one unified wrapping action row containing the primary consent action (exact label, such as `Approve` or `Send permission`, finalized during Phase 1 mockup approval), zero-typing `Decline` with an optional reason note, and applicable `Defer` and session-only `Save as work item` actions with mutually exclusive secondary panels.
2. **Zero typing on Canvas approvals:** Remove the `Enter the exact confirmation` input and visible `Required literal confirmation` phrase block from Canvas's `permission` view. Canvas binds and submits the exact operation, ordered targets with exact revisions, and request confirmation token only after explicit click-first user consent (checkbox checked plus primary click). Server-side validation, freshness (`source_changed`), one-shot delivery, and owner revalidation remain unchanged, and chat-only sessions without Canvas retain literal typed confirmation.
3. **Handoff guidance alignment:** Route non-destructive approvals (such as Ship prerequisite plans) through click-first A2UI `scope_choice` requests instead of `permission`, while keeping high-trust `permission` approval consent controls strictly native so agent-supplied A2UI payloads cannot forge or bypass consent.
4. **Safe cross-platform compressed asset headroom:** Reclaim comfortable multi-kilobyte headroom within Canvas's combined compressed asset budget alongside Phase 2 UI changes so asset-budget checks pass reliably across supported build compression environments.

### Out of Scope

- Removing or weakening server-side confirmation binding, exact operation/target/revision matching, freshness (`source_changed`), one-shot delivery, or owner revalidation.
- Allowing agent-supplied A2UI controls to replace native `permission` consent or native `preview` Review approval.
- Removing literal typed confirmation in chat-only sessions where Canvas is unavailable or not open.
- Changing non-Inbox Canvas views (`Workbench`, `Work item`, `New work`, `Review`, `Specialists`, `Skills`, `Packs`, `Memory`, `Settings`) or inventing a new visual palette, typography scale, or token system.
- Adding invented category badges to native `permission` summary surfaces or `You sent` summaries to native `permission` receipts (`You sent` summaries apply only to structured `scope_choice` receipts).

## Brand Fit

- Honor Canvas's multi-theme system with zero runtime dependency on optional installed packs: Clearline light (default), Clearline dark, Dude light and dark, Strata light and dark, and `Follow GitHub app theme` (including contrast-safe fallback on deficient host palettes).
- Reuse Canvas's shipped flat 1px hairline rules, plane shifts, typography scale, focus rings, and Comfortable/Compact density spacing; invent no ad-hoc color palette, typography system, or shadow language.
- Meet WCAG 2.2 AA across every supported theme, mode, and host-following palette: at least `4.5:1` contrast for normal text and at least `3:1` for large text, essential surface borders, interactive control strokes, and visible keyboard focus indicators.
- Maintain at least `24x24px` interactive hit targets, full keyboard operability and accessible names, crisp system-color borders under `forced-colors: active`, zero reliance on color alone to convey consent state, errors, or disabled controls, and clean reflow with zero horizontal overflow or clipping at `1440x900`, `768x900`, `360x900`, and `200%` zoom.

## Continuity And Departures

### Preserved Continuity

- Retains the approved Canvas workspace vision (`.dude/ideas/052-dude-canvas-ui.md` and `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`) and the flat 1px hairline `Inbox` shell and theme/density system from `089` and `098`.
- Preserves every security boundary from `057`, `073`, and `098` unchanged: exact operation, ordered targets, exact target revision binding, provider confirmation validation, `source_changed` staleness checks, one-shot delivery, owner revalidation, bound-import restriction to approve and decline only, strict native rejection of agent-supplied A2UI payloads on `permission` and `preview`, and literal typed confirmation in chat-only sessions without Canvas.

### Explicit Departures

Feature `113` supersedes four Canvas `Inbox` behaviors from `057`, `073`, and `098`:

1. **D1 - Click-first Canvas consent (zero typing):** Replaces Canvas's `Enter the exact confirmation` typing box and visible `Required literal confirmation` phrase block (`057`, `073`, `098`) with an unchecked deliberate consent checkbox plus an explicit `Approve` click. Canvas still binds and submits the exact operation, ordered targets with exact revisions, and confirmation token underneath, while chat-only sessions without Canvas keep literal typed confirmation unchanged.
2. **D2 - Collapsed `Technical details` disclosure:** Replaces the stacked accent-barred `Request scope` slab and inline 64-character target revision hashes (`057`, `073`) with a quiet header scope indicator and a collapsed `Technical details` disclosure inside the `Action summary` surface holding full untruncated scope identity, operation identifier, request and source identities and revisions, and every target's exact revision on demand.
3. **D3 - Zero-typing `Decline`:** Supersedes mandatory decline reason text in Canvas (`057`, `073`) with an optional decline reason field and an immediately enabled `Confirm decline` control, recording a clear default reason when left blank while preserving any user-entered note verbatim.
4. **D4 - Non-destructive approvals routed to structured choices:** Routes non-destructive approvals, such as Ship prerequisite plans, through click-first structured choices (`scope_choice`) instead of high-trust `permission` requests, while keeping high-trust `permission` consent strictly native.

## Proposed Direction

Build one standalone offline HTML mockup at [`canvas-permission-approval.html`](design/canvas-permission-approval.html) (zero external network fetches, zero dead affordances per Functional Realism) presenting all four buildable states for explicit user review before any Phase 2 UI source edits:

1. **Non-destructive Ship plan approval via A2UI `scope_choice`:** Demonstrates how non-destructive approvals use click-first structured options inside `Options from <owner>` with an optional collapsed note and a `You sent` receipt summary after submission, instead of triggering a high-trust `permission` gate.
2. **Bound-import native click-first `permission` approval:** Demonstrates plain-language consequences, numbered affected items, readiness/eligibility context, collapsed `Technical details` disclosure expanding to full untruncated request/source IDs, operation identifier, and 64-character revisions, unchecked consent checkbox, and an action bar restricted strictly to the primary consent button and zero-typing `Decline`.
3. **Multi-target non-import native click-first `permission` approval:** Demonstrates multiple affected items, unified single wrapping action bar (primary consent, zero-typing `Decline`, `Defer`, and session-only `Save as work item` plus disclaimer), and mutually exclusive secondary panels.
4. **Settled read-only history states:** Demonstrates approved/acknowledged, declined, and stale (`source_changed`) native `permission` records retaining the plain-language `Action summary`, expandable `Technical details`, safeguard notice, and response status (without invented category badges or `You sent` summaries) while withholding active submission controls.

**Functional Realism and approval lock:** Every control in the mockup maps directly to a buildable Canvas Inbox and provider capability (zero Copy buttons for hidden confirmation tokens, zero non-functional links, zero invented fields or category badges, and zero agent-supplied controls on `permission`). Phase 1 review locks the exact primary consent label (for example `Approve` vs `Send permission`) and consent/decline microcopy before Phase 2 starts. No Phase 2 UI source edit occurs until `canvas-permission-approval.html` passes automated verification, independent review, and explicit user approval (`design_status: approved`).

## User Scenarios & Testing

### US1 - High-level click-first native permission approval with collapsed technical details and zero typing (P1)

A user opens a pending `permission` request in Canvas `Inbox`, understands what will happen and which items are affected without wading through raw hashes or stacked slabs, optionally expands `Technical details` to inspect exact identifiers and 64-character revisions, checks the consent box, and approves in one click with zero typing.

**Independent test:** Open pending session-scoped, source-backed, and bound-import `permission` requests in Canvas `Inbox` and verify the plain-language summary hierarchy, decimal-numbered affected items, collapsed-by-default and expanded `Technical details` completeness, absence of any confirmation typing input or visible literal confirmation block, unchecked-consent refusal behavior, and submitted provider payload.

1. Given an open `permission` request in Canvas `Inbox`, when the user views the approval surface, then Canvas displays plain-language consequences (`What will happen`), a decimal-numbered affected-items list with count and complete item descriptions, and owner eligibility context inside one flat 1px hairline surface, with zero confirmation text input and zero visible `Required literal confirmation` phrase block.
2. Given an open `permission` request, when the user views it initially, then `Technical details` is collapsed so raw 64-character revision hashes, request/source IDs, and technical operation identifiers stay out of the primary scan; when the user expands `Technical details`, then Canvas displays the full untruncated operation identifier, scope/request/source identities and revisions, and every target's exact `Revision: <revision>` line.
3. Given a current `permission` request with the consent checkbox unchecked, when the user activates the primary approval button, then Canvas blocks submission, displays a clear validation notice asking for explicit consent, and sends nothing to the provider.
4. Given a current `permission` request after the user explicitly checks the consent checkbox and activates the primary approval button (by pointer or keyboard), then Canvas submits the consent response containing the request's exact operation, ordered targets with exact revisions, and bound confirmation token, while displaying the safeguard notice that the operation owner revalidates safety and Canvas does not execute the operation.

### US2 - Zero-typing decline, unified action bar, bound-import restrictions, and non-destructive A2UI `scope_choice` routing (P1)

A user can decline a permission request without mandatory typing, use any permitted secondary action from one clean wrapping row without stacked panels, see strict approve/decline boundaries on bound imports, and receive non-destructive plan approvals through click-first A2UI `scope_choice` instead of `permission`.

**Independent test:** Exercise zero-typing decline (blank note and custom note), non-import session and source-backed action bars, sequential toggling of `Decline`, `Defer`, and `Save as work item`, bound-import button restrictions and focus movement, read-only settled/stale states, and handoff guidance contracts for `scope_choice` vs `permission`.

1. Given a current `permission` request, when the user chooses `Decline` and confirms without typing a reason note, then Canvas submits a valid decline response carrying a clear non-empty default decline message; when the user optionally types a reason note before confirming, then Canvas transmits that note verbatim.
2. Given a current session-scoped non-import `permission` request at desktop width, when the user views the actions, then the primary approval button, `Decline`, `Defer`, and `Save as work item` sit in one unified wrapping row with the `Save as work item` disclaimer directly below; on a source-backed non-import request, `Save as work item` and its disclaimer are omitted.
3. Given open secondary controls on a current non-import `permission` request, when the user toggles `Decline`, then `Defer`, and then `Save as work item`, each activation opens only its own panel below the action row, closes any previously open panel, and updates expanded state accurately.
4. Given a bound-import `permission` request opened from Add/import, when the user views the Inbox detail view, then the action bar contains only the primary approval button and `Decline` (omitting `Defer` and `Save as work item`), and submitting moves focus to the response status.
5. Given a non-pending, stale (`source_changed`), or unavailable `permission` request, when the user views it in `Inbox`, then the plain-language summary, expandable `Technical details`, safeguard notice, and response status remain readable while active consent submission controls are withheld or disabled.
6. Given a workflow owner requesting approval for a non-destructive plan (such as a Ship prerequisite plan), when the owner follows Dude's handoff guidance, then the owner publishes a click-first A2UI `scope_choice` request rather than `permission`; if any caller attaches an A2UI payload to a `permission` or `preview` request, the provider rejects it before admission.

### US3 - Underlying security binding, chat-only literal fallback, accessibility, multi-theme parity, and safe asset headroom (P1)

Provider safety enforcement and chat-only literal confirmation remain untouched, every user can operate Canvas approvals across themes, high-contrast mode, viewports, and zoom levels without overflow or contrast failures, and Canvas ships with comfortable compressed asset headroom across build platforms.

**Independent test:** Run provider permission-binding and staleness tests, inspect chat-only guidance parity, audit rendered Canvas permissions across Clearline, Dude, and Strata (light and dark), GitHub-app theme following, `forced-colors: active`, `1440x900`, `768x900`, `360x900`, and `200%` zoom, and verify deterministic asset builds and multi-kilobyte compressed budget headroom.

1. Given a permission consent response submitted to the provider with an altered operation, reordered or modified targets, wrong revision, mismatched confirmation token, or drifted source (`source_changed`), when the provider validates it, then the provider refuses the response without consuming a pending request and preserves one-shot delivery and owner revalidation.
2. Given a chat-only session where Canvas is unavailable or not open, when a high-trust `permission` approval is requested, then the workflow retains explicit literal typed confirmation.
3. Given Clearline, Dude, and Strata in light and dark modes, GitHub-app theme following (including contrast-deficient fallback), `forced-colors: active`, viewports `1440x900`, `768x900`, `360x900`, and `200%` zoom, when a `permission` request with 64-character revision hashes is rendered (both with `Technical details` collapsed and expanded), then normal text meets `>= 4.5:1` contrast, essential borders and focus indicators meet `>= 3:1`, interactive controls meet `>= 24x24px`, forced-colors mode draws crisp system-color borders, and zero horizontal overflow or clipping occurs.
4. Given rebuilt Canvas runtime assets, when deterministic build and compressed-budget verification runs, then combined compressed asset size stays safely under the budget ceiling with comfortable multi-kilobyte headroom across supported compression environments.

## Edge Cases

| Condition | Required behavior |
| --- | --- |
| User clicks primary approval button with consent checkbox unchecked | Block submission, show a clear validation notice requiring explicit consent, and send no provider request. |
| User declines without entering an optional reason note | Submit a valid decline response using a clear non-empty default decline reason without forcing any typing. |
| User declines after entering a custom optional reason note | Submit the user's entered note verbatim without rewriting or truncating it (rejecting only if over the provider UTF-8 byte limit). |
| User expands `Technical details` with multiple 64-character revision hashes at `360x900` or `200%` zoom | Wrap long paths, IDs, and 64-character hashes cleanly onto their own lines with zero horizontal page overflow and zero truncation. |
| Request is a bound-import `permission` | Show only the primary approval button and `Decline` in the action row; omit `Defer` and `Save as work item`; move focus to response status on submit. |
| Request is a source-backed non-import `permission` | Show primary approval button, `Decline`, and `Defer` in the unified action row; omit `Save as work item` and its disclaimer. |
| User opens `Decline`, then clicks `Defer` or `Save as work item` | Close the open secondary panel and open only the newly chosen panel cleanly below the action row with accurate expanded state. |
| Request is non-pending, stale (`source_changed`), or coverage is unavailable | Keep the plain-language summary, expandable `Technical details`, safeguard notice, and status visible; withhold active consent controls so stale consent cannot be sent. |
| Caller attaches an A2UI payload to `permission` or `preview` | Reject the request on provider admission; never render agent-supplied interactive controls on `permission` or `preview`. |
| Chat-only session without Canvas open | Retain literal typed confirmation for high-trust `permission` requests; never waive confirmation outside Canvas's native click-first consent flow. |
| System `forced-colors: active` mode enabled | Draw crisp system-color borders on the approval surface, `Technical details` disclosure, operation badge, and interactive controls without relying on background tint alone. |

## Requirements

- **FR-001:** Canvas must render `permission` requests in `Inbox` as one flat 1px hairline approval surface presenting plain-language consequences (`What will happen`), a decimal-numbered list of affected items with count and complete item descriptions, and owner eligibility context without stacked accent-barred slabs or inline raw revision hashes.
- **FR-002:** Canvas must place technical permission metadata — the exact operation identifier, full scope/request/source identities and revisions, and every target's exact untruncated 64-character `Revision: <revision>` — inside a collapsed-by-default `Technical details` disclosure that displays every value without truncation when expanded.
- **FR-003:** Canvas must omit the `Enter the exact confirmation` input and visible `Required literal confirmation` phrase block from the `permission` UI, require an unchecked deliberate consent checkbox plus explicit primary button click before submitting, block submission with a clear validation notice when consent is unchecked, and retain the safeguard notice stating that the operation owner revalidates safety and Canvas does not execute the operation.
- **FR-004:** After explicit click-first user consent in Canvas, Canvas must bind and submit the request's exact operation, ordered targets with exact revisions, and request confirmation token; the provider must continue enforcing exact operation/target/revision/confirmation matching, freshness (`source_changed`), one-shot delivery, and owner revalidation unchanged; chat-only sessions without Canvas must retain literal typed confirmation.
- **FR-005:** Canvas must support zero-typing `Decline` on pending `permission` requests, making any decline reason note optional, submitting a clear non-empty default decline message when left blank, and preserving any user-entered note verbatim.
- **FR-006:** Canvas must render the primary approval button, `Decline`, and any applicable `Defer` and session-only `Save as work item` buttons in one unified wrapping action row, keeping bound-import requests restricted strictly to the primary approval button and `Decline` (with focus moving to response status on submit), omitting `Save as work item` and its disclaimer on source-backed requests, and preserving deferral and capture on non-permission request classes including `preview`.
- **FR-007:** Activating `Decline`, `Defer`, or `Save as work item` must open only its own secondary panel below the action row, close any other open secondary panel, and expose accurate expanded state on each toggle button.
- **FR-008:** When a `permission` request is no longer pending, stale (`source_changed`), or has unavailable feed coverage, Canvas must keep the plain-language summary, expandable `Technical details`, safeguard notice, and response status visible while withholding active consent submission controls.
- **FR-009:** Handoff guidance must direct owners to route non-destructive approvals (such as Ship prerequisite plans) through click-first A2UI `scope_choice` requests rather than `permission`, while the handoff provider must continue rejecting any agent-supplied A2UI payload on `permission` and `preview` requests so high-trust consent stays strictly native.
- **FR-010:** The click-first approval design must pass automated multi-theme/breakpoint verification, independent review, and explicit user approval (`design_status: approved`) on the standalone offline mockup at `preview_path` before any Phase 2 UI source edits, and must satisfy WCAG 2.2 AA contrast (`>= 4.5:1` normal text, `>= 3:1` borders and focus indicators), `>= 24x24px` hit targets, crisp `forced-colors: active` system-color borders, zero reliance on color alone, and zero horizontal overflow across Clearline, Dude, and Strata (light and dark), GitHub-app theme following, `1440x900`, `768x900`, `360x900`, and `200%` zoom.
- **FR-011:** Shipped Canvas assets must reclaim and maintain comfortable multi-kilobyte combined compressed asset headroom beneath the budget ceiling across supported build compression environments.

## Applicable Entities

- **Permission Request:** An owner-issued high-trust `Inbox` request naming an exact operation, ordered targets with exact revisions, plain-language consequences, owner eligibility context, and a bound confirmation token.
- **Permission Target:** One affected item inside a permission request pairing a human-readable target description with its exact expected revision hash.
- **Permission Response:** An explicit user submission (`consent`, `decline`, `defer`, or non-answering `capture_only`) validated by the provider against the active request and bound-import rules.
- **Non-Destructive Scope Choice:** An owner-issued `scope_choice` request carrying click-first A2UI options and consequences for non-destructive approvals such as Ship prerequisite plans.

## Visual Success Criteria

- **VSC-001:** Rendered native Canvas `permission` views and settled read-only states match the explicitly approved Phase 1 mockup at `.dude/specs/113-canvas-inbox-permission-form/design/canvas-permission-approval.html` across all four reviewed states without unapproved deviations.
- **VSC-002:** Pending `permission` requests scan cleanly around plain-language consequences, decimal-numbered affected items, and eligibility context, with raw 64-character revision hashes, request/source IDs, and technical operation identifiers collapsed under `Technical details` by default and zero confirmation typing boxes or raw literal phrase blocks visible in Canvas.
- **VSC-003:** Every supported theme and mode (Clearline, Dude, and Strata in light and dark, plus GitHub-app light/dark host palettes and contrast-deficient host fallback) passes WCAG 2.2 AA contrast (`>= 4.5:1` normal text, `>= 3:1` essential borders, interactive strokes, and keyboard focus rings), draws crisp system-color borders in `forced-colors: active`, and never relies on color alone to signal consent state, validation errors, or disabled actions.
- **VSC-004:** Across `1440x900`, `768x900`, `360x900`, and `200%` zoom — both with `Technical details` collapsed and expanded with 64-character revision hashes — every interactive control meets `>= 24x24px` hit area with zero horizontal page overflow and zero clipped text.
- **VSC-005:** Both the Phase 1 mockup and shipped Canvas maintain Clearline's flat 1px hairline discipline (zero gradients, zero backdrop blur, zero decorative shadows, zero card-in-card nesting, zero external network requests) and satisfy Functional Realism with zero dead or unbuildable controls.

## Success Criteria

- **SC-001:** The standalone offline Phase 1 mockup at `.dude/specs/113-canvas-inbox-permission-form/design/canvas-permission-approval.html` passes automated theme/viewport/contrast/`forced-colors`/Functional-Realism verification, independent review, and explicit user approval (`design_status: approved`) before any Phase 2 UI source edits begin.
- **SC-002:** Automated real-browser tests verify zero confirmation typing input and zero visible `Required literal confirmation` phrase block in Canvas, plain-language summary and numbered affected items, collapsed `Technical details` expanding to full untruncated IDs/operation/64-character revisions, checkbox-gated click-first consent submitting the exact bound operation, targets, and confirmation token, zero-typing `Decline` (optional note or non-empty default), unified wrapping action bar with mutually exclusive secondary panels, strict bound-import action restrictions, and read-only settled states.
- **SC-003:** Provider, server, and contract verification suites confirm zero regressions in exact operation/target/revision/confirmation validation, `source_changed` staleness refusal, one-shot delivery, owner revalidation, strict rejection of `a2ui` on `permission` and `preview`, chat-only literal confirmation fallback, and updated handoff guidance routing non-destructive approvals to A2UI `scope_choice`.
- **SC-004:** Automated geometry, contrast, accessibility, and screenshot comparison checks across Clearline, Dude, and Strata (light and dark), GitHub-app theme following, `forced-colors: active`, `1440x900`, `768x900`, `360x900`, and `200%` zoom report zero horizontal overflow, zero clipping, `>= 24x24px` targets, and WCAG 2.2 AA compliance.
- **SC-005:** Deterministic asset builds, development projections, asset checksum and raw byte-size pins, multi-kilobyte cross-platform compressed asset budget headroom, and definition lint pass with zero failures.

## Revision Log

- 2026-12-15 19:54 UTC - initial layout-only definition created
- 2026-12-15 20:58 UTC - re-defined as a design-gated feature (design_status: exploring) per user re-scope directive removing typed confirmation from Canvas approvals in favor of high-level click-first approvals with collapsed Technical details, zero-typing Decline, A2UI scope_choice guidance for non-destructive approvals, safe asset headroom, and mandatory Phase 1 mockup approval
- 2026-12-15 21:42 UTC - expanded Continuity And Departures to disclose all four product departures (D1-D4) from 057, 073, and 098 and clarified that native permission surfaces and receipts omit invented category badges and You sent summaries (keeping design_status: exploring)
- 2026-12-15 22:04 UTC - settled canonical preview canvas-permission-approval.html (140,155 B, sha256:2a4bed087a1d2fc2fa243e2cc5d63817fa5408db56729c0c46fa6bd41aeadbf4; round 1 preserved at design/variants/round-1/canvas-permission-approval-r1.html) after independent Tester (108/108 pass) and Reviewer (APPROVE) checks; ready for explicit user approval (design_status: proposed)
- 2026-12-15 22:29 UTC - user explicitly approved canonical preview canvas-permission-approval.html (140,155 B, sha256:2a4bed087a1d2fc2fa243e2cc5d63817fa5408db56729c0c46fa6bd41aeadbf4) and departures D1-D4 from 057/073/098 (design_status: approved)

## Assumptions

- No user-supplied assumptions were recorded on the source idea ledger.
- Confirmed user re-scope direction from `.dude/ideas/113-canvas-inbox-permission-form.md` (2026-12-15T20:45:10Z and 2026-12-15T20:54:53Z): remove typed literal confirmation from Canvas approvals, reframe approvals at a comfortable high level, route non-destructive approvals through A2UI `scope_choice`, preserve server-side confirmation/revision validation and chat-only literal confirmation, and require Phase 1 mockup approval before Phase 2 UI source edits.
- Read-only upstream references: `.dude/ideas/052-dude-canvas-ui.md`, `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`, `.dude/specs/057-dude-canvas-needs-you/spec.md`, `.dude/specs/073-dude-canvas-artifact-import/spec.md`, `.dude/specs/089-dude-canvas-redesign/spec.md`, and `.dude/specs/098-canvas-inbox-a2ui-input/spec.md` provide continuity context; `113` explicitly supersedes the `057`, `073`, and `098` Canvas behaviors disclosed in `## Continuity And Departures` (D1-D4).
