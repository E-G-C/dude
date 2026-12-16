---
title: Canvas Inbox request titles and bodies
slug: canvas-inbox-request-titles
work_type: design
design_status: approved
approved_direction: "Revised Inbox title/body mockup: Work > Inbox left rail, center filters; 121486 B; sha256:63e37fdb27d3448a6612a66ccda01695dbb0dc879d06ed9d3c4194dc9d3e3084"
preview_path: .dude/specs/114-canvas-inbox-request-titles/design/inbox-request-titles.html
---

# Design Proposal: Canvas Inbox Request Titles and Bodies

Separate every Canvas Inbox request into a concise, bounded title (at most 60 characters) and a dedicated request body for full descriptions and extra details. Enforce the 60-character title limit in the existing Inbox request schema, preserve full request descriptions without silent truncation or loss, and maintain conservative backward compatibility for existing callers that omit the new title field.

Design is `approved`. The user explicitly approved the revised standalone offline mockup at `preview_path` (`.dude/specs/114-canvas-inbox-request-titles/design/inbox-request-titles.html`) in chat after reviewing it directly in the browser. The earlier uncommitted font-size reduction (16px detail heading) was not approval and did not solve oversized titles because full descriptions remained inside the title text. The revised mockup passed interactive verification and independent review; production UI edits may now proceed through the existing Ship workflow.

## Visual Intent

Draw on established desktop email and issue-inbox conventions (Apple Mail, Linear Inbox, and GitHub Notifications) adapted to Canvas's flat 1px Clearline hairline workspace. A scannable subject line names the request at a glance in lists, accessible controls, and headers, while the full message body sits directly beneath the heading in the open request view so users read complete context without facing a wall of heading text.

### Should Feel

- Scannable at a glance: Inbox list rows, open-request detail headings, and Review headers show a short single-line subject (at most 60 characters) that fits cleanly on labels and narrow panes.
- Complete and calm in detail: opening a request shows the concise title followed by a clear, readable request body carrying the full description and extra context before the response controls.
- Consistent across every Inbox surface: list labels, read/unread toggle accessible names, Inbox search, History receipts, and Review headers all reflect the same concise title while preserving access to the full body text.

### Should Never Feel

- Like a full paragraph forced into a heading or list label, or another font-size workaround that leaves multi-sentence prose inside the title.
- Lossy or surprising: extra details and long descriptions must never be silently cut off or dropped when a request is validated or displayed.
- Decorative or inconsistent with Canvas: zero gradients, zero glass or backdrop blur, zero decorative shadows, zero card-in-card nesting, and zero dead controls.

## Scope And Surfaces

### In Scope

1. **Bounded Inbox request title and separate body contract:** Extend the existing Inbox request schema with a single-line title capped at 60 characters while retaining the full request description as the request body. Reject explicitly supplied titles that exceed 60 characters, are blank, or contain line breaks or control characters rather than silently truncating them.
2. **Conservative backward compatibility for existing callers:** Continue admitting legacy requests that omit the explicit title field and supply only the full description text. Derive a bounded display label (at most 60 characters) for list, heading, and accessible-name surfaces while rendering the complete, untruncated description in the request body so zero information is lost.
3. **Canvas Inbox list, detail, search, history, and accessible-label surfaces:** Display the concise title in Inbox list rows (pending and History), read/unread toggle accessible labels, and the open-request detail heading; display the full request body in the open-request detail view (omitting redundant duplication when title and body are identical); match Inbox search filters against both title and full body text.
4. **Canvas Review header and context parity:** Display the concise request title in the Review header so long descriptions no longer crowd the Review toolbar, while keeping the full request body available in the request context without data loss.
5. **Producer handoff guidance:** Update request-authoring guidance so workflow owners supply a concise title (at most 60 characters) and place detailed explanations in the request body on every Inbox request class.

### Out of Scope

- Creating a second Inbox, request store, transport channel, or approval workflow.
- Weakening or changing existing request security bindings (exact scope, source, revision, operation/target/confirmation checks, one-shot delivery, owner revalidation, native-only `permission` and `preview` consent boundaries, or A2UI validation).
- Reverting unrelated worktree edits or treating the prior unapproved CSS font-size pass as design approval.
- Redesigning non-Inbox Canvas views (`Workbench`, `Work item`, `New work`, `Specialists`, `Skills`, `Packs`, `Memory`, `Settings`) or introducing a new color palette or typography system.

## Brand Fit

- Honor Canvas's multi-theme system with zero runtime dependency on optional installed packs: Clearline light (default), Clearline dark, Dude light and dark, Strata light and dark, and `Follow GitHub app theme` (including contrast-safe fallback on deficient host palettes).
- Reuse Canvas's flat 1px hairline rules, plane shifts, typography scale, focus rings, and Comfortable/Compact density spacing.
- Meet WCAG 2.2 AA across every supported theme, mode, and host-following palette: at least `4.5:1` contrast for normal text and at least `3:1` for large text, essential borders, interactive control strokes, and visible keyboard focus indicators.
- Maintain at least `24x24px` interactive hit targets, full keyboard operability and accessible names, crisp system-color borders under `forced-colors: active`, and clean reflow with zero horizontal overflow or clipping at `1440x900`, `768x900`, `360x900`, and `200%` zoom.

## Continuity And Departures

### Preserved Continuity

- Retains the approved Canvas workspace vision (`.dude/ideas/052-dude-canvas-ui.md` and `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`), the flat 1px hairline Inbox shell (`089`), A2UI structured input (`098`), and click-first native `permission` approvals (`113`).
- Preserves all existing Needs You request classes (`onboarding`, `fact`, `preview`, `manual_observation`, `permission`, `scope_choice`), response/receipt semantics, staleness checks, and security boundaries unchanged.

### Explicit Departures

- **D1 - Separate bounded title and request body:** Departs from displaying the full request description as both the Inbox list label and the open-request heading (`057`, `098`, `113`). Concise titles (at most 60 characters) identify requests on labels and headers, while full descriptions render in a dedicated body region inside the open request view.

## Proposed Direction

Build one standalone offline HTML mockup at [`inbox-request-titles.html`](design/inbox-request-titles.html) (zero external network fetches, zero dead affordances per Functional Realism) demonstrating all buildable states inside Canvas's flat 1px Clearline hairline workspace for explicit user review before any production UI source edit:

1. **Inbox list view (All and History tabs):** Shows multiple request classes (`fact`, `scope_choice`, `permission`, `preview`) with concise `<= 60`-character titles fitting cleanly on unread and read rows alongside owner, class, scope, and status metadata, plus working search filtering across both title and body text.
2. **Open request detail view (explicit title + full body):** Shows the concise heading paired with a distinct, readable request body carrying multi-sentence context and details above the response controls (covering both a standard/A2UI request and a click-first `permission` request so the title-and-body hierarchy harmonizes with `098` and `113`).
3. **Legacy prompt-only fallback state:** Demonstrates an older caller sending a long (`> 60`-character) description without an explicit title: the list label and heading display a bounded `<= 60`-character derived label while the full, untruncated text renders cleanly in the request body below.
4. **Compact and Review header parity:** Demonstrates narrow-pane (`360x900`) wrapping and a Review header strip showing the concise title without crowding the Review toolbar, with the full body accessible on demand.

Navigation follows the `089` rev8 reference: the left rail shows `Work` with `Inbox` as one top-level destination; `All`, `Unread`, `Blocking`, and `History` remain center tabs. Inbox filter rows, scope groups, and a duplicate `Mark all read` action do not belong in the left rail.

Phase 1 review locks the exact title/body spacing, typography hierarchy, and whether supporting context (`whyHuman` / `unblocks`) appears inside the body region or stays secondary before production UI edits begin.

## User Scenarios & Testing

### US1 - Concise bounded titles and full request bodies in Canvas Inbox (P1)

A user opens Canvas Inbox, scans concise request titles (`<= 60` characters) on list rows without long paragraphs overflowing the labels, opens a request to read its full description and extra details in the request body, and responds normally.

**Independent test:** Publish requests with explicit titles (1 to 60 characters) and multi-sentence bodies across Inbox classes, inspect list rows, read/unread toggle accessible names, detail headings, detail body text, and settled History rows, and confirm exact content preservation without truncation.

1. Given a pending Inbox request with an explicit title of 60 characters or fewer and a longer description in its body, when the user views the Inbox list, then the row label and its read/unread toggle accessible name show the concise title without cramming the full body into the row label.
2. Given that same request opened in the Inbox detail view, when the user reads the request, then the heading shows the concise title and the request body directly beneath it shows the full description verbatim without truncation or data loss.
3. Given an Inbox request whose body text is identical to its title after trimming, when the user opens the detail view, then Canvas displays the title once without repeating the identical string as a redundant body paragraph.
4. Given a settled request in `Inbox > History`, when the user views the History list and opens the settled record, then both list and detail views preserve the same concise title and full body alongside the receipt outcome and acknowledgment note.

### US2 - Schema enforcement and conservative backward compatibility without data loss (P1)

Workflow owners authoring new requests are held to the 60-character single-line title contract at validation time, while existing callers that omit the title field continue working without losing any part of their description.

**Independent test:** Submit valid titles (1 and 60 characters, including multibyte Unicode characters), invalid titles (empty/whitespace-only, 61 characters, newline-containing, control-character-containing), and legacy requests omitting `title` (both `<= 60` and `> 60` characters) to the request validator and UI, verifying rejection vs admission and zero data loss.

1. Given a request with an explicit title of 1 to 60 Unicode characters on a single line and a non-empty body, when the provider validates the request, then the provider admits it with both title and body preserved verbatim.
2. Given a request with an explicit title exceeding 60 characters, empty/whitespace-only, or containing a line break or control character, when the provider validates the request, then the provider rejects the request as invalid input instead of silently truncating or rewriting the title.
3. Given a legacy request that omits `title` and supplies a description longer than 60 characters (or spanning multiple lines), when the provider validates and Canvas displays it, then the provider admits the request, Canvas derives a bounded display title of at most 60 characters for list labels, accessible names, and headings, and Canvas renders the complete, untruncated original description in the request body.
4. Given a legacy request that omits `title` and supplies a single-line description of 60 characters or fewer, when Canvas displays it, then Canvas uses that description as the title without duplicating it as a redundant body paragraph.

### US3 - Inbox search, Review header parity, accessibility, and multi-theme compliance (P2)

Users can find requests by words that live only in the request body, see concise titles in the Review header without losing full review instructions, and operate every surface across all Canvas themes, high-contrast mode, viewports, and zoom levels.

**Independent test:** Filter Inbox by a term appearing only in the request body and by a term appearing only in the title; open a `preview` request in Review and inspect its header and full description access; audit contrast, hit targets, keyboard focus, and overflow across all themes, `forced-colors: active`, `1440x900`, `768x900`, `360x900`, and `200%` zoom.

1. Given an Inbox request whose search keyword appears only in the request body and not in the 60-character title, when the user enters that keyword in `Filter inbox`, then the request remains matched in the filtered list.
2. Given an active `preview` request opened in Canvas Review, when the user views the Review workspace, then the Review header shows the concise title (`<= 60` characters) so the toolbar stays uncluttered, while the full request body remains accessible without loss.
3. Given Clearline, Dude, and Strata (light and dark), GitHub-app theme following (including contrast-deficient fallback), `forced-colors: active`, viewports `1440x900`, `768x900`, `360x900`, and `200%` zoom, when Inbox list, Inbox detail, and Review render titled requests, then normal text meets `>= 4.5:1` contrast, essential borders and focus indicators meet `>= 3:1`, interactive targets meet `>= 24x24px`, and zero horizontal overflow or clipping occurs.

## Edge Cases

- **Exact 60-character boundary and multibyte Unicode:** A title of exactly 60 Unicode characters (including accented characters or symbols) is accepted; a title of 61 Unicode characters is rejected with an invalid-input error rather than silently shortened.
- **Line breaks or control characters in `title`:** Titles containing `\n`, `\r`, Unicode line separators, or control characters are rejected because titles must fit cleanly on single-line labels.
- **Long unspaced tokens in body text:** Long paths, URLs, or revision strings inside the request body must wrap cleanly without causing horizontal overflow at `360x900` or `200%` zoom.
- **Legacy multi-line description without `title`:** Derived fallback titles take the first non-empty line, normalize internal line breaks, and bound the label to at most 60 characters (ending with an ellipsis when shortened) while displaying the complete multi-line original text in the body.
- **Settled, stale (`source_changed`), or unavailable requests:** Concise titles and full request bodies remain readable in read-only states without exposing active submission controls.
- **Native `permission` and `preview` boundaries:** Separating title and body must preserve every existing `permission` consent check, `Technical details` disclosure, `preview` artifact revision binding, and rejection of structured A2UI payloads on `permission` and `preview`.

## Functional Requirements

- **FR-001:** The Inbox request schema must support an explicit `title` field bounded to 1 through 60 Unicode characters on a single line (no line breaks or control characters) alongside the full request description body.
- **FR-002:** When a caller supplies `title`, the provider must reject any blank, multi-line, control-character, or `> 60`-character value as invalid input and must never silently truncate `title`.
- **FR-003:** The provider must keep `title` optional for backward compatibility with existing callers that supply only the description body, preserving existing request bindings, response/receipt behavior, and security checks unchanged.
- **FR-004:** For any legacy request that omits `title`, Canvas must derive a deterministic display title of at most 60 characters for list labels, headings, and accessible names while displaying the complete, untruncated description in the open request body whenever the full text differs from the display title.
- **FR-005:** Canvas Inbox list rows (pending and History) and read/unread toggle accessible names must display the request's concise title (`<= 60` characters).
- **FR-006:** Canvas Inbox open-request detail views must display the concise title as the heading and the full request description in a dedicated request body region beneath the heading, omitting redundant body duplication when the trimmed description equals the title.
- **FR-007:** Canvas Inbox search filtering (`Filter inbox`) must match against both the concise title and the full request body in addition to existing owner, class, scope, and outcome fields.
- **FR-008:** Canvas Review must display the concise request title in the Review header while keeping the full request description accessible without data loss.
- **FR-009:** The request tool parameter schema must remain flat and combinator-free (no union or negation combinators) so every supported host model runtime preserves the `title` and body fields reliably.
- **FR-010:** Workflow handoff guidance must instruct request owners to supply a concise `title` (at most 60 characters) and place full descriptions and extra details in the request body.

## Key Entities

- **Inbox Request Title (`title`):** Concise single-line subject identifying a request on Inbox list rows, accessible controls, detail headings, and Review headers; 1 to 60 Unicode characters, no line breaks or control characters.
- **Inbox Request Body (`prompt`):** Complete request description carrying full context, explanations, and extra details; preserved verbatim up to the existing provider text byte limit and rendered in the open-request detail body region.
- **Legacy Prompt-Only Request:** A request from an existing caller that omits `title`; admitted unchanged by the provider and rendered with a deterministic `<= 60`-character display title plus the complete untruncated body so zero information is lost.

## Visual Success Criteria

- **VSC-001:** Inbox list labels, open-request headings, and Review headers stay concise (`<= 60` characters) and scannable at `1440x900`, `768x900`, `360x900`, and `200%` zoom without multi-sentence prose crowding the heading or toolbar.
- **VSC-002:** Open-request detail views present a clear visual separation between the concise title and the readable request body using existing Canvas tokens, flat 1px hairline discipline, and Comfortable/Compact density spacing.
- **VSC-003:** The shipped Canvas Inbox and Review surfaces match the explicitly approved primary mockup identified by `preview_path` across agreed breakpoints and states.
- **VSC-004:** Every supported theme, host-following palette, and `forced-colors: active` mode passes WCAG 2.2 AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text, essential borders, and focus indicators) and `>= 24x24px` hit targets with zero horizontal overflow.

## Success Criteria

- **SC-001:** The standalone offline mockup at `preview_path` passes automated multi-theme/breakpoint verification, independent review, and explicit user approval (`design_status: approved`) before any production UI source edit occurs.
- **SC-002:** Automated provider tests verify admission of 1-character and 60-character titles, rejection of 61-character, empty, and multi-line titles without silent truncation, flat combinator-free tool schema compliance, and admission of legacy `title`-less requests.
- **SC-003:** Automated browser tests confirm concise title rendering on Inbox list rows, read/unread toggle accessible names, Inbox detail headings, History receipts, and Review headers; full untruncated body rendering on Inbox detail views (including legacy `> 60`-character fallback); deduplication when title and body match; and Inbox search matching body-only terms.
- **SC-004:** All existing Canvas security, permission-binding, A2UI, Review, asset-determinism, and compressed-asset headroom checks pass with zero regressions.
- **SC-005:** Zero silent data loss occurs across explicit-title and legacy prompt-only requests.

## Revision Log

- 2026-12-16T15:30:38Z - initialized exploring design package for `canvas-inbox-request-titles` (`preview_path`: `.dude/specs/114-canvas-inbox-request-titles/design/inbox-request-titles.html`)
- 2026-12-16T16:16:14Z - proposed the standalone mockup at `preview_path` (123,477 B, `sha256:751f10077a157bd8d681b3e7b0ecdfefd4682f843e1cdd75d2c8d7f97a0c7980`); independent Tester passed 128 matrix checks plus 13 final focused checks, and Reviewer returned `APPROVE`; explicit user approval remains pending
- 2026-12-16T18:16:12Z - revised the proposed mockup after user feedback: Inbox is one `Work` destination in the left rail and filters stay in center tabs; preserved the prior revision at `design/variants/round-1/inbox-request-titles-r1.html`; current mockup is 121,486 B (`sha256:63e37fdb27d3448a6612a66ccda01695dbb0dc879d06ed9d3c4194dc9d3e3084`); independent Tester passed 23 focused checks and Reviewer returned `APPROVE`; explicit user approval remains pending
- 2026-12-16T18:23:54Z - user explicitly approved the revised mockup in chat: "approve the revised mockup"; bound to `preview_path` revision `sha256:63e37fdb27d3448a6612a66ccda01695dbb0dc879d06ed9d3c4194dc9d3e3084`; production UI gate cleared

## Assumptions

- The 60-character title cap is directly answered by the user in `.dude/ideas/114-canvas-inbox-request-titles.md` (`Answer: yes, 60 sounds about right.`).
- Keeping `prompt` as the required request body field and adding `title` as an optional `<= 60`-character field preserves compatibility with existing callers and tests without inventing a second request store or transport.
- The prior uncommitted 16px CSS heading adjustment in the worktree is preserved as current worktree baseline and is not treated as design approval for this feature.
