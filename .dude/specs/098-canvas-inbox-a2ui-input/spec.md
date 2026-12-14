---
title: Inbox Structured Input (A2UI)
slug: canvas-inbox-a2ui-input
work_type: design
design_status: approved
approved_direction: rev8-faithful Inbox A2UI v1.0 surface with six disclosed deviations (inbox-a2ui-input.html, sha256:2b5ba0e0c212da7701af04a600bf51b257f7d422249aae108528fd63244708e1)
preview_path: .dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html
---

# Design Proposal: Inbox Structured Input (A2UI)

Enable agents to present click-first structured options and interactive input controls inside Canvas `Inbox` using the A2UI v1.0 Basic Catalog so users can pick answers and click submit instead of typing long prose, while keeping an optional free-text note available, preserving plain-text parity for chat-only sessions, and establishing a clean, all-internal reusable structured-UI abstraction boundary inside Dude with Inbox as its first production consumer.

Design is `approved`. The canonical preview at `preview_path` (`.dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html`, `174,137` B, `sha256:2b5ba0e0c212da7701af04a600bf51b257f7d422249aae108528fd63244708e1`) passed independent verification, independent review, and explicit user approval (including its six disclosed `rev8` deviations).

## Visual Intent

Preserve `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`) as the strict visual and interaction reference for Inbox structured input. Follow established desktop form-sheet and email-client reply conventions (similar to GitHub Desktop dialogs and restrained Linear/macOS preference sheets) where choices sit inside one flat hairline container with immediate scan clarity, zero card-in-card clutter, and an optional disclosure for extra notes. Any visual or interaction departure from `rev8` must be called out explicitly in the Phase 1 mockup for user approval before implementation.

### Should Feel

- Immediate and click-first: bounded options, checkboxes, dropdowns, chips, sliders, dates, and tabs appear directly inside one calm flat hairline response surface titled `Options from <owner>` with a muted bottom rule under its header.
- Uncluttered and density-aware: flat, borderless option rows inside the response surface (never nested cards inside cards), responsive multi-column checkbox grids where width permits, labeled dropdowns with an explicit placeholder option, clear per-option consequence descriptions on scope choices, and comfortable/compact rhythm matching the user's chosen Canvas density.
- Forgiving and transparent: a collapsed optional note disclosure (`Add a note or custom answer (optional)`) stays directly beneath the structured surface (auto-opening when a draft note exists or fallback needs text), inline validation explains what needs attention without clearing user choices, unsupported nodes annotate calmly without dropping working controls, and settled replies display a frozen `You sent` label-value summary in receipts and `Inbox > History`.

### Should Never Feel

- Decorative or vibe-coded: zero gradients, zero glass or backdrop blur, zero decorative pane or option shadows, zero glowing accents, zero emoji or sparkles, and zero card-in-card nesting.
- Like a raw developer JSON dump or an unapproved departure from `rev8`: zero raw A2UI payloads shown to users in Canvas or chat, zero surprise chrome or unrequested layout changes, and zero dead or out-of-scope controls.
- Permissive with high-trust gates: structured agent controls must never replace, mimic, or bypass native literal `permission` confirmation or native canonical `preview` Review approval.

## Scope And Surfaces

### In Scope

1. **Inbox structured response surface:** Rendering supported A2UI v1.0 Basic Catalog controls inside the reserved primary response space of `fact`, `scope_choice`, `onboarding`, and `manual_observation` requests, paired with the collapsed optional free-text note disclosure (`Add a note or custom answer (optional)`), inline validation, per-node degradation, full-payload fallback, and per-request tab draft retention across stale-context refusals.
2. **Frozen `You sent` summary in settled receipts and `Inbox > History`:** Displaying server-derived label-value rows summarizing what the user selected and any optional note sent, alongside the recorded receipt outcome and owner acknowledgment note.
3. **Reusable all-internal Dude structured-UI abstraction boundary:** A surface-agnostic internal protocol/validation core, extensible component and function catalog registry, and reusable surface host with Inbox as its first production consumer so future Dude surfaces can reuse the same layer without Inbox-specific transport coupling.
4. **Dual-channel agent handoff with chat text fallback:** Optional structured `a2ui` request payloads on eligible Inbox classes as the agent authoring default whenever bounded options or structured fields exist, paired with required plain-text fields and a shared deterministic plain-text formatter so chat-only sessions present clean numbered options with zero raw A2UI JSON.

### Out of Scope

- External media components (`Image`, `Video`, `AudioPlayer`) and `openUrl` execution under Canvas's offline security policy.
- Structured `a2ui` payloads on `permission` (operation-specific literal confirmation stays strictly native) or `preview` (canonical visual Review annotation and revision approval stay strictly native).
- Pack-facing external plugin APIs, third-party catalog loaders, manifest schemas, or isolation bridges (belonging to `103-pack-mini-app-contract`).
- Standalone external packaging, new workflow lanes, persistent disk storage for transient drafts, or changes to unrelated Canvas views (`Workbench`, `Feature`, `Review`, `Settings`, `Packs`).

## Brand Fit

- Honor Canvas's shipped multi-theme system without runtime dependency on optional installed packs: Clearline light (default), Clearline dark, Dude light and dark, Strata light and dark, and `Follow GitHub app theme` (including contrast-safe substitution on deficient host palettes).
- Use existing flat 1px rules, plane shifts, typography scale, focus rings, and `Comfortable`/`Compact` density tokens; invent no ad-hoc palette, typography system, or ornamental shadow language.
- Meet WCAG 2.2 AA across every supported theme, mode, and host-following palette: at least `4.5:1` contrast for normal text and `3:1` for large text, essential interactive strokes, control boundaries, and visible focus indicators.
- Remain fully usable under native `forced-colors` mode with zero reliance on color alone to convey selected state, validation errors, disabled state, or degraded nodes.
- Maintain at least `24x24px` hit areas on every interactive target, full keyboard operability and accessible names across all controls, and clean reflow without page-wide horizontal scroll or clipped labels at `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom.

## Proposed Direction

Extend `dude-canvas-r5-rev8.html`'s exact Inbox structured-input presentation into a dedicated, standalone offline mockup at [`inbox-a2ui-input.html`](design/inbox-a2ui-input.html) covering both the `rev8` baseline interactions and the additive A2UI v1.0 Basic Catalog controls for explicit user review before any UI code changes:

- **`rev8`-faithful core presentation:** Hairline response container titled `Options from <owner>` with a muted bottom rule under its header; flat borderless radio rows (with per-option consequence descriptions on `scope_choice`), responsive multi-column checkbox grids, and labeled placeholder-led dropdowns; collapsed optional note disclosure (`Add a note or custom answer (optional)`) directly below where a note alone can answer a `fact` request; and frozen `You sent` label-value summaries in settled receipts and `Inbox > History`.
- **Additive A2UI v1.0 controls reviewed in Phase 1:** `ChoicePicker` `chips` variant, `Slider` with clear numeric readout, `DateTimeInput` inside a labeled field, `Tabs` for compact grouped input sections, and `Modal` for focused secondary detail, plus calm muted per-node degradation notices, full-payload fallback, and inline check validation errors—all styled strictly with `rev8`'s flat 1px hairline discipline and existing theme tokens.
- **Approval gate:** No product UI source edit occurs until `.dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html` passes automated multi-theme/breakpoint verification, independent review, and explicit user approval (`design_status: approved`).

### Explicit deviations from dude-canvas-r5-rev8.html

The canonical mockup ([`inbox-a2ui-input.html`](design/inbox-a2ui-input.html), `174,137` B, SHA-256 `2b5ba0e0c212da7701af04a600bf51b257f7d422249aae108528fd63244708e1`) discloses 6 verified departures from `dude-canvas-r5-rev8.html`:

1. Removed `rev8`'s prototype dashed tag (`Structured input · A2UI (separate future feature)`) from `.sinput-h` so the hairline header reads `Options from <owner>` (in-scope `098`).
2. Added flat hairline styling reusing `--d-*` theme tokens for the 5 additive A2UI v1.0 controls (`ChoicePicker` `chips` and `filterable`, `Slider`, `DateTimeInput`, `Tabs`, and `Modal`), plus `Card`, inline validation errors, per-node degradation notices, and full-payload fallback notices (in-scope `098`).
3. Used a `2px` blur-free inset stroke (`1px` border plus `1px` inset solid stroke) with `--d-accent-fg` on active chips for `>= 3:1` dark-theme contrast and `--d-danger-fg` on invalid inputs (WCAG / in-scope `098`).
4. Widened `.sep` pane splitter hit boxes to `24px` (`margin-inline: -11.5px`, keeping the centered `1px` visual hairline) and `#nav` right padding to `12px` for `24x24px` WCAG targets with zero overlap (WCAG).
5. Aligned `--ctl` (`32px`/`28px`), `--row` (`36px`/`30px`), `.sinput .opts.cols` (`220px` min), and the compact-mode right modal drawer (`drawer-r`) with shipped Canvas (`089`/`111`), and added a muted top rule above `You sent` plus `Back to History` on settled receipts (shipped-Canvas alignment).
6. Scoped the standalone mockup's `#nav` rail to Inbox tabs and `Scopes in Inbox` for zero dead links; shipped Canvas keeps its workspace Navigator unchanged (mockup-only shell scoping).

## User Scenarios & Testing

### US1 - Reusable Internal A2UI v1.0 Protocol & Provider Contract (P1)

A Dude feature or Inbox owner validates an A2UI v1.0 structured surface, accepts a user's structured submission bound to the exact pending request, validates every value server-side, freezes a trustworthy human-readable summary onto the receipt, and formats readable text options for chat-only sessions—all through an internal surface-agnostic module boundary.

**Independent test:** Exercise the protocol validator, function evaluator, text formatter, and Inbox provider contract directly against valid A2UI v1.0 conformance fixtures (all 15 supported components and 13 functions), excluded media/`openUrl` nodes, malformed/cyclic/oversized envelopes, `permission`/`preview` rejection, tampered client submissions, note-only `fact` replies, stale-context `source_changed` refusals, and receipt read-backs without requiring a browser.

1. Given a valid A2UI v1.0 surface containing supported interactive, layout, and display components plus validation checks, when the internal protocol core parses it, then it normalizes the surface against the default catalog registry, resolves dynamic data-model pointers, and exposes deterministic check evaluation without any Inbox-specific coupling.
2. Given an eligible request (`fact`, `scope_choice`, `onboarding`, or `manual_observation`) with both required plain-text fields and an optional `a2ui` surface, when published through the handoff provider, then the request is admitted and retains its validated surface alongside its revision and scope bindings.
3. Given a `permission` or `preview` request carrying an `a2ui` payload, when published through the handoff provider, then the provider rejects the request before admission so native consent confirmation and Review approval remain unchanged.
4. Given a pending structured request, when a user submits a typed `dataModel` and optional verbatim note bound to the exact request handle, revision, and surface identity, then the server revalidates every submitted value against the admitted surface, rejects invalid or out-of-range values without consuming the request, derives a frozen label-value `summary` exclusively on the server (ignoring any client-supplied summary), records it on the receipt, and returns the typed `dataModel`, verbatim note, and server-derived `summary` to the waiting owner.
5. Given a pending `fact` request with an admitted structured surface, when the user submits only a non-empty optional note with no structured selection, then the server accepts the reply, preserves the note verbatim, and records the note in the frozen receipt `summary`.

### US2 - Click-First Structured Inbox Rendering & Graceful Fallback (P1)

A user opens an Inbox request in Canvas, answers by clicking structured controls (or optionally adding a note), sees clear inline validation if anything is missing, never loses unsent choices when context changes, and falls back smoothly when an agent sends an unsupported node or malformed payload.

**Independent test:** Open Inbox fixtures in Canvas covering all 15 supported A2UI v1.0 controls, live validation across all 13 standard functions, a surface containing one excluded/unsupported node alongside valid controls, an invalid full surface payload, a note-only `fact` reply, a `source_changed` stale-context refusal, and native `permission`/`preview` requests across Clearline, Dude, Strata (light/dark), GitHub-app follow, forced colors, and responsive breakpoints (`1440x900`, `768x900`, `360x900`, `180x450`, `200%` zoom).

1. Given an open `fact`, `scope_choice`, `onboarding`, or `manual_observation` request with an admitted A2UI v1.0 surface, when the user opens it in `Inbox`, then Canvas renders the structured controls inside `rev8`'s hairline `Options from <owner>` surface with flat borderless option rows and keeps `Add a note or custom answer (optional)` collapsed underneath unless a draft note already exists.
2. Given controls with client-side checks (`required`, `regex`, `length`, `numeric`, `email`, boolean combinators) or formatted labels (`format*`, `pluralize`), when the user interacts or attempts to submit incomplete or invalid input, then Canvas displays clear inline validation messages without wiping valid selections or firing an invalid submission.
3. Given a surface that mixes valid interactive controls with one excluded (`Image`, `Video`, `AudioPlayer`, `openUrl`) or unrecognized node, when Canvas renders the surface, then the unsupported node degrades in place to a calm muted annotation while every valid control remains interactive and submittable without triggering any external network request.
4. Given a request whose structured payload cannot be parsed or rendered as a whole, when the user opens it in `Inbox`, then Canvas falls back cleanly to the request's plain-text options (or an auto-opened free-text note box when no fixed options exist) so the user can still answer.
5. Given unsent structured selections and a draft note on a pending request, when the user navigates away and returns or when the underlying source drifts (`source_changed`), then Canvas retains both the structured selections and the draft note in tab state, shows the draft indicator in the Inbox list, refuses stale submission, and never automatically replays an uncertain send.
6. Given the reusable internal surface host mounted with a custom internal catalog override or extension, when rendered in isolation, then the host renders through the supplied registry without depending on Inbox transport or receipt state.

### US3 - Dual-Channel Agent Authoring, Receipts, History & Chat Parity (P2)

An agent emits structured A2UI choices by default when bounded options or structured fields exist; Canvas users click and later review frozen `You sent` summaries in `Inbox > History`, while chat-only users without Canvas see readable numbered options with zero raw A2UI JSON.

**Independent test:** Author structured requests across `fact`, `scope_choice`, `onboarding`, and `manual_observation`, format them with the shared chat text formatter, complete responses in Canvas through owner acknowledgment (`Accepted` and `Applied`), and inspect both settled request views and `Inbox > History`.

1. Given an admitted A2UI surface on an eligible request, when formatted for a chat-only session where Canvas is unavailable or not open, then the deterministic text formatter emits concise, numbered human-readable options and field prompts containing zero raw A2UI JSON syntax.
2. Given an answered structured request in Canvas, when the user views the settled request or opens its entry in `Inbox > History`, then Canvas displays a frozen `You sent` label-value summary matching the server-derived `summary` rows (including any verbatim note) alongside the recorded receipt outcome and owner acknowledgment note.
3. Given an agent consulting Dude's handoff guidance when a current human-only clarification has bounded choices or structured fields, then the guidance directs the agent to supply an optional A2UI v1.0 surface by default while always supplying required plain-text `prompt` and fallback fields and never attaching A2UI to `permission` or `preview`.

### Edge Cases

| Condition | Required behavior |
| --- | --- |
| Malformed, cyclic, oversized, or deeply nested A2UI payload | Reject invalid envelopes on provider admission (or fall back cleanly to plain-text options / auto-opened note box if unrenderable on the client) without crashing Inbox or stranding the user. |
| Single unsupported or excluded node (`Image`, `Video`, `AudioPlayer`, `openUrl`, unknown component) inside an otherwise valid surface | Annotate that individual node with a calm muted explanation in place, make zero network requests or URL navigations, and keep all valid sibling controls interactive and submittable. |
| Structured `a2ui` payload attached to `permission` or `preview` | Reject the request at schema/admission time; native literal consent confirmation and native canonical Review approval remain the sole allowed interactions. |
| Note-only reply on a `fact` request vs choice request | Accept a non-empty verbatim note alone on `fact` requests (matching `rev8`); require valid structured selection (plus optional note) when required controls are present on other classes or on `fact` requests when no note is entered. |
| Client submits tampered values or client-built `summary` | Revalidate all values server-side against the admitted surface's choices, bounds, types, and checks; refuse invalid input with zero consumption; ignore/reject client summaries and always derive frozen `summary` on the server. |
| Stale context (`source_changed`) or temporary session disconnect while drafting | Refuse stale submission, retain every selected structured control value and draft note verbatim in tab state, and require a fresh owner request before sending. |
| Uncertain delivery after submit | Preserve existing one-shot and delivery-uncertain guards: never automatically replay or resend the structured submission; keep draft evidence visible and instruct the user to reconcile with Dude. |
| Pathological or invalid `regex` check pattern | Reject unsafe or oversized regular expressions cleanly during validation so check evaluation remains bounded and never hangs the interface or provider. |
| Chat-only session without Canvas open | Present required plain-text `prompt` and deterministic numbered fallback options with zero raw A2UI JSON leaked into chat. |

## Requirements

- **FR-001:** The internal structured-UI layer must support 15 of the 18 A2UI v1.0 Basic Catalog components: all 7 interactive controls (`ChoicePicker` rendered as radio rows, multi-column checkboxes, searchable select dropdown, or chips; `CheckBox`; `TextField`; `Slider`; `DateTimeInput`; `Tabs`; `Button`) and all 8 layout/display controls (`Column`, `Row`, `List`, `Card`, `Divider`, `Text` rendered safely as formatted text with no remote fetching or executable markup, `Icon` resolved strictly from a closed bundled icon set, and `Modal`).
- **FR-002:** The internal structured-UI layer must support 13 of the 14 A2UI v1.0 standard client-side validation, formatting, and boolean functions (`required`, `regex`, `length`, `numeric`, `email`, `formatString`, `formatNumber`, `formatCurrency`, `formatDate`, `pluralize`, `and`, `or`, `not`) with bounded pattern evaluation that rejects unsafe or oversized expressions.
- **FR-003:** The structured-UI layer must exclude external media components (`Image`, `Video`, `AudioPlayer`) and `openUrl` execution so surfaces never trigger external network requests, remote media loads, or external URL launches under Canvas's offline security policy.
- **FR-004:** The handoff provider must reject any `a2ui` payload on `permission` and `preview` requests so operation-specific literal consent confirmation and canonical visual Review annotation/approval remain strictly native.
- **FR-005:** The protocol validator must enforce strict A2UI v1.0 envelope and structural bounds—valid version (`1.0`), canonical root component, acyclic component graph, safe property keys, and explicit upper limits on payload bytes, component count, tree nesting depth, and list/option count—before admitting or rendering a surface.
- **FR-006:** When an otherwise valid surface contains an unsupported or excluded node, the renderer must degrade that node in place into a calm muted annotation without dropping valid sibling controls or blocking submission; when an entire surface payload is invalid or unrenderable, Inbox must fall back to the request's plain-text options or an auto-opened free-text note area.
- **FR-007:** The handoff request contract must accept an optional `a2ui` v1.0 surface payload on `fact`, `scope_choice`, `onboarding`, and `manual_observation` requests while keeping `prompt` and class-specific plain-text fallback fields required on every request. The published handoff parameter contract must declare explicit nested object fields across requests and acknowledgments, without union shapes that host runtimes collapse, so every supported host model runtime serializes nested scope, source, class fields, optional `a2ui`, and acknowledgment payloads cleanly while provider runtime validation enforces exact class and acknowledgment rules.
- **FR-008:** Agent handoff guidance must establish structured A2UI controls as the authoring default whenever bounded options or structured fields exist, and a shared deterministic plain-text formatter must convert an admitted A2UI surface into readable numbered options containing zero raw A2UI JSON for chat-only sessions.
- **FR-009:** Inbox structured submissions must transmit the typed `dataModel` and any optional free-text note preserved verbatim (exact wording and intentional whitespace unchanged), bound to the exact pending request identity, request revision, and `surfaceId`, without prefilling or rewriting user-authored text.
- **FR-010:** The handoff provider must validate every submitted structured value server-side against the admitted surface's component definitions, option sets, numeric/date bounds, and check rules, refuse invalid submissions without consuming the pending request, and derive human-readable label-value `summary` rows exclusively on the server (never trusting client-built summaries).
- **FR-011:** Inbox must present the optional note disclosure (`Add a note or custom answer (optional)`) collapsed by default directly below the structured response surface (auto-opening when a draft note exists or fallback requires free text), allow a non-empty note alone to answer a `fact` request (matching `rev8`), and attach any entered note alongside structured selections on all eligible classes.
- **FR-012:** Canvas must preserve all structured control selections and optional note drafts per exact request identity in local tab state across view switches and `source_changed` or unavailable refusals, while keeping existing one-shot delivery, revision binding, distinct `Accepted` vs `Applied` owner acknowledgment, and zero automatic replay on uncertain delivery intact.
- **FR-013:** Settled Inbox requests and `Inbox > History` must render the server-frozen `summary` rows as a `You sent` label-value summary alongside the recorded outcome and any owner acknowledgment note.
- **FR-014:** The protocol/validation core, extensible component and function catalog registry, and surface-agnostic renderer host must be implemented as reusable all-internal Dude modules with Inbox as their first production consumer—free of Inbox-specific transport or receipt coupling and free of speculative unused plugin loaders, pack-facing external APIs, or standalone external packaging (leaving pack-facing contracts to `103-pack-mini-app-contract`).
- **FR-015:** All Inbox structured-input surfaces must adhere to `dude-canvas-r5-rev8.html`'s flat hairline layout, density-aware spacing, and zero-vibe visual rules, and must obtain independent review plus explicit user approval (`design_status: approved`) on `.dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html` (covering both `rev8` baseline controls and additive A2UI controls `chips`, `Slider`, `DateTimeInput`, `Tabs`, and `Modal`) before any product UI source edit begins.

## Visual Success Criteria

- **VSC-001:** Rendered Inbox structured-input views and `Inbox > History` `You sent` receipts match the explicitly approved Phase 1 mockup at `.dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html` and preserve `dude-canvas-r5-rev8.html`'s flat hairline `Options from <owner>` surface, borderless option rows, collapsed `Add a note or custom answer (optional)` disclosure, and `You sent` summary without unapproved deviations.
- **VSC-002:** Every supported theme and mode (Clearline, Dude, and Strata in light and dark, plus GitHub-app light/dark host palettes and contrast-deficient host fallback) passes WCAG 2.2 AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text, essential control strokes, and focus indicators), remains fully legible and operable in `forced-colors` mode, and never relies on color alone for selection, validation errors, or degraded nodes.
- **VSC-003:** Across `1440x900`, `768x900`, `360x900`, `180x450`, and `200%` zoom, all 15 supported controls, inline errors, degraded-node captions, optional note disclosures, and `You sent` summaries reflow cleanly with zero horizontal page overflow, zero clipped labels, and `>= 24x24px` interactive hit targets.
- **VSC-004:** Automated visual audits confirm zero gradients, zero backdrop blur or glass effects, zero decorative shadows, zero card-in-card option boxes, zero emoji or sparkles, and zero external network requests when rendering valid or degraded surfaces.
- **VSC-005:** Both the approved Phase 1 mockup and the shipped product contain zero dead or out-of-scope controls: every visible structured control works end to end, and excluded capabilities (`Image`, `Video`, `AudioPlayer`, `openUrl`, and native `permission`/`preview` overrides) never appear as active affordances.

## Success Criteria

- **SC-001:** Protocol conformance tests verify 100% of the 15 supported A2UI v1.0 Basic Catalog components and 13 supported standard functions, rejection of malformed/cyclic/oversized envelopes and `permission`/`preview` A2UI payloads, bounded regex safety, and deterministic chat text formatting containing zero raw A2UI JSON.
- **SC-002:** Provider contract tests verify a flat published handoff parameter contract with explicit nested object fields and no host-collapsed unions, authoritative runtime enforcement of class-specific and acknowledgment rules (including rejecting `a2ui` on `permission` and `preview`), server-side revalidation of every submitted value, refusal of tampered or out-of-range submissions without consuming the pending request, server-only derivation of frozen `summary` rows, acceptance of note-only `fact` replies with verbatim whitespace preservation, and unchanged stale-context, one-shot, and uncertain-delivery safeguards.
- **SC-003:** Automated real-browser tests verify click-first submission across `fact`, `scope_choice`, `onboarding`, and `manual_observation`, live inline validation, per-node degradation without dropping sibling controls, full-payload fallback to plain-text options or auto-opened note, draft retention across `source_changed`, and `You sent` receipt display in settled views and `Inbox > History`.
- **SC-004:** The reusable internal A2UI core and surface host compile and pass standalone surface-agnostic tests with an injected custom component/function extension, demonstrating zero Inbox transport or receipt dependencies inside the shared A2UI layer while adding zero external runtime packages or speculative pack-plugin loaders.
- **SC-005:** Complete build, server, browser, projection-parity, offline asset-budget, and definition-lint verification pass with zero regressions on native `permission`, native `preview` Review, or other shipped Canvas surfaces.

## Revision Log

- 2026-12-14 02:45 UTC - initial definition created (design_status: exploring)
- 2026-12-14 04:37 UTC - settled canonical preview inbox-a2ui-input.html (174,137 B, sha256:2b5ba0e0c212da7701af04a600bf51b257f7d422249aae108528fd63244708e1) after independent Tester (190/190 pass) and Reviewer (APPROVE) checks; ready for user approval (design_status: proposed)
- 2026-12-14 12:57 UTC - updated FR-007 and SC-002 (re-definition) to require a flat published handoff parameter contract without host-collapsed unions while keeping provider runtime validation authoritative
- 2026-12-14 12:57 UTC - user approved canonical preview inbox-a2ui-input.html (174,137 B, sha256:2b5ba0e0c212da7701af04a600bf51b257f7d422249aae108528fd63244708e1) with six disclosed rev8 deviations (design_status: approved)

## Assumptions

- **Confirmed user decisions from `.dude/ideas/098-canvas-inbox-a2ui-input.md`:**
  - Q1: Support 15/18 A2UI v1.0 Basic Catalog components and 13/14 standard client-side functions; exclude external media (`Image`, `Video`, `AudioPlayer`) and `openUrl`; keep `permission` and `preview` strictly native; degrade per node and fall back cleanly on invalid full payloads; review additive controls (`chips`, `Slider`, `DateTimeInput`, `Tabs`, `Modal`) through `098`'s mandatory UI mockup approval before UI edits.
  - Q2: Add optional `a2ui` v1.0 payloads on `fact`, `scope_choice`, `onboarding`, and `manual_observation` (schema-rejected on `permission` and `preview`), keep plain-text fallback fields required, make A2UI the agent authoring default for bounded options/structured fields, and share a deterministic chat text formatter with zero raw JSON.
  - Q3: Submit typed `dataModel` plus verbatim optional note bound to request handle, revision, and `surfaceId`; validate server-side and derive frozen `summary` exclusively on the server; allow note-only replies on `fact`; preserve all structured and note drafts on `source_changed`; keep one-shot and uncertain-delivery guards unchanged; render `You sent` summaries in receipts and `Inbox > History`.
  - Q4: Build an owned, protocol-faithful A2UI v1.0 validator and renderer on top of Canvas's existing owned UI primitives and multi-theme variables rather than bundling an external A2UI runtime package.
  - Q5: Keep `098`'s reusable A2UI layer strictly internal to Dude (surface-agnostic protocol core, extensible catalog/function registry, and surface host, with Inbox as its first production consumer), leaving pack-facing isolation, manifest, and bridge contracts to `103-pack-mini-app-contract`.
- **Read-only prerequisite context:** `.dude/specs/089-dude-canvas-redesign/spec.md` (`## Scope And Surfaces`, `## Functional Requirements` FR-023/FR-024, `## Visual Success Criteria`) and preserved reference mockup `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` establish the email-client `Inbox` shell, reserved response region, multi-theme system, and visual baseline that `098` extends.
