---
title: Inbox Structured Input (A2UI)
slug: canvas-inbox-a2ui-input
status: defined
spec_path: .dude/specs/098-canvas-inbox-a2ui-input/spec.md
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Inbox Structured Input (A2UI)

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md` so `089` can reserve space in Canvas `Inbox` for structured agent controls while A2UI protocol handling and rendering ship on their own.

At 2026-12-09T20:44:35Z, while reviewing the Round 5 redesign in `089-dude-canvas-redesign`, the user wrote:

> Inbox feels right. Now, when the agents needs input form the user, and please mark this as to be split for later into it's own feature , we will use https://github.com/a2ui-project/a2ui so the user does not have to type much of the answer, for example If the agent needs something, we'll provide options to the user in a UI manner. For example, a checkbox or a combo box or other selections. So the user does not have to type much back. If the user wants to provide a text answer, that's okay. but the default would be agent will provide the users with the options so they can just choose and click a button and that'll be all
>
> I'm clarifying this because the UI needs to provide the space for the options or whatever UI element is needed to be provided to the user needs space. Right now it's just a big text box for the user to write on. So that should change somehow.

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

At 2026-12-13T23:00:54Z (`2026-12-13T18:00:54-05:00`), refreshing this brainstorm, the user wrote:

> keep the approved mockup (`dude-canvas-r5-rev8.html`) as reference, any unapproved deviation will be noted and reviewd and probably reworked

At 2026-12-14T02:37:17Z (`2026-12-13T21:37:17-05:00`), refreshing this brainstorm, the user wrote:

> creare a reusable api/layer of abstraction / sort of sdk or framework that can be extendted / re-used for use in Dude

## Open Questions

For definition; no answer is needed to capture this idea.

1. Which A2UI component subset (such as radio groups, checkboxes, dropdowns/combo boxes, and single-click submit actions) should Canvas support first, and how should unsupported or invalid payloads fall back to plain-text entry?
   Answer: Support 15 of the 18 upstream A2UI v1.0 Basic Catalog components—all 7 interactive controls (`ChoicePicker` rendered as radio rows, multi-column checkboxes, searchable select, or chips; `CheckBox`; `TextField`; `Slider`; `DateTimeInput`; `Tabs`; `Button`) and all 8 layout/display controls (`Column`, `Row`, `List`, `Card`, `Divider`, `Text` via Canvas's safe `markdown.jsx`, `Icon` via bundled `lucide-react`, `Modal`)—plus 13 of 14 client-side validation/formatting/boolean functions (`required`, `regex`, `length`, `numeric`, `email`, `format*`, `pluralize`, `and`, `or`, `not`). Exclude external media (`Image`, `Video`, `AudioPlayer`) and `openUrl` execution under Canvas's offline CSP, and keep `permission` confirmation and `preview` Review approval strictly native. Render inside `rev8`'s hairline `<section class="sinput">` (`Options from <owner>`) with the collapsed optional note disclosure preserved below. Degrade gracefully per node (annotate an unsupported node without dropping valid controls) and fall back to plain-text options or an auto-opened note box if an entire payload is invalid. Additive A2UI controls beyond `rev8` (`chips`, `Slider`, `DateTimeInput`, `Tabs`, `Modal`) go through `098`'s mandatory UI mockup approval before UI edits.
2. How should agents emit structured A2UI payloads through Dude's `Needs You` / `Inbox` handoff so chat-only sessions still receive readable text options when Canvas is not open?
   Answer: Add an optional `a2ui` v1.0 surface payload to `dude_needs_you` (`op: 'request'`) for `fact`, `scope_choice`, `onboarding`, and `manual_observation` (schema-rejected on `permission` and `preview`), while keeping `prompt` and plain-text fallback fields required. Make A2UI the agent default whenever bounded options or structured fields exist so Canvas users click instead of type, and share a deterministic text formatter so chat-only sessions present readable numbered options with zero raw A2UI JSON.
3. How should selected control values and any optional free-text note serialize back into the existing `Inbox` response receipt, stale-context check, and audit history?
   Answer: Submit the typed A2UI `dataModel` plus any verbatim optional free-text note bound to `requestHandle`, `revision`, and `surfaceId`. Validate every submitted value server-side in `needs-you.mjs` against the admitted surface and derive human-readable `summary` label/value rows on the server (never trusting client-built summaries). Allow note-only replies on `fact` requests (matching `rev8`), preserve all A2UI and note drafts in tab state on `source_changed`, keep existing one-shot delivery and delivery-uncertain guards unchanged, and freeze `summary` onto receipts to render `rev8`'s `You sent` `<dl class="kv">` in `Inbox > History`.
4. Should Canvas bundle a pinned A2UI package or implement a narrow schema-validated subset rendered with Clearline and GitHub-app theme tokens?
   Answer: Implement an owned, protocol-faithful A2UI v1.0 validator (`lib/a2ui.mjs`) and React renderer (`frontend/a2ui-surface.jsx`) mapped directly onto Canvas's owned shadcn/ui `@base-ui/react` primitives and Clearline/Dude/Strata/GitHub-app CSS variables, verified against upstream A2UI v1.0 schema/conformance fixtures—rather than bundling `@a2ui/react` (whose `markdown-it` + `zod` dependency closure exceeds the remaining `36,331` B gzip headroom, duplicates `markdown.jsx`, introduces `Apache-2.0`, and currently lacks a standalone `v1_0` export).
5. Should 098 keep this reusable A2UI layer as a clean internal Dude Canvas module/SDK boundary (surface-agnostic protocol validator, extensible component/function registry, and `<A2uiSurface>` host, with Inbox as its first production consumer—avoiding speculative unused plugin loaders or standalone npm packaging), or should 098 also expose a pack-facing extension API ahead of `103-pack-mini-app-contract`?
   Answer: Keep 098's reusable A2UI layer all internal—a clean internal Dude Canvas module/SDK boundary (surface-agnostic protocol/validation core, extensible component/function catalog registry, and `<A2uiSurface>` React host) with Inbox as its first production consumer—avoiding speculative unused plugin loaders or standalone npm packaging, and leaving pack-facing isolation, manifest, and bridge contracts to 103-pack-mini-app-contract.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (`Features to split out from 089`, item 1). Feature `089` shipped the reserved Inbox response layout and optional note disclosure; this feature covers adopting `https://github.com/a2ui-project/a2ui` for structured agent-supplied controls, validation, and reply submission while keeping optional free-text answers available.

### Visual Reference Constraint (`dude-canvas-r5-rev8.html`)

- **Strict visual and interaction reference:** Per the user's 2026-12-13 directive, `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`) is the user's reference mockup for `098`'s Inbox structured-input layout and interactions. Any visual or interaction deviation from `rev8` must be called out explicitly for user review and approval before implementation; unapproved deviations risk review rejection and rework.
- **Exact Inbox structured-input elements in `dude-canvas-r5-rev8.html`:**
  - Hairline surface `<section class="sinput">` titled `Options from <owner>` (`.sinput-h` header with muted bottom rule; flat borderless `.opt` rows inside with no card-in-card chrome and density-aware spacing).
  - Multi-select checkbox group (`<fieldset class="ansf">` with `<legend class="lab">` label + `.hint`, and responsive multi-column `<div class="opts cols">` checkbox rows) for `fact` requests.
  - Labeled `<select class="input">` dropdown with a leading empty placeholder `<option>` for `fact` requests.
  - Radio option groups (`<div class="opts">` inside `<fieldset class="ansf">`) for `scope_choice` (`Choose one`, with per-option consequence descriptions in `<span class="od">`), `onboarding` (`Choose one`), and `manual_observation` (`What did you see?` below the ordered `Steps` list).
  - Collapsed optional `<details class="disc sinote">` disclosure below `.sinput` labeled `Add a note or custom answer (optional)` (auto-opened when a draft note exists), containing a 3-row `<textarea>` where a note alone can also answer a `fact` request while choice requests send the note alongside the selected option, plus frozen `You sent` `<dl class="kv">` summaries of selected labels and any note in the receipt view.
- **UI mockup approval guardrail:** `rev8` is the user's preserved visual reference from Round 5 of `089` (distinct from `089`'s Phase 1 approved canonical mockup, which deferred A2UI). Under the mandatory UI mockup approval guardrail (`.dude/memory/guardrails.md`), `098`'s definition/design stage will still present an in-scope `098` mockup—preserving `rev8`'s Inbox structured-input layout without unapproved deviations—for explicit user approval (`design_status: approved`) before any UI source edits.

### Shipped Canvas Baseline And Preserved References

- **Updated shipped Canvas baseline (context for Q4):** Since `098` was split out, `089-dude-canvas-redesign` completed and `111-canvas-shadcn-migration` migrated `src/extensions/dude/frontend` off Fluent UI v9 / Griffel onto owned shadcn/ui `@base-ui/react` primitives (including owned `checkbox.jsx`, `radio-group.jsx`, `select.jsx`, `textarea.jsx`, `field.jsx`, and `button.jsx`), Tailwind CSS v4 compiled to a static `/assets/app.css`, and zero-Fluent CSS variables covering the baked Clearline, Dude, and Strata themes plus GitHub-app theme following (leaving `36,331` B of combined `app.js` + `app.css` gzip headroom: `322,069` B used of the `358,400` B ceiling on `main`). In `.dude/memory/decisions.md`, component work under `src/extensions/dude/frontend` routes through `dude-pack-shadcn-specialist`. Question 4's question text remains unchanged as captured, and its confirmed answer selects an owned validator and React renderer built on top of this shadcn/ui + Tailwind v4 + multi-theme CSS-variable stack.
- **Preserved Round 5 artifacts:** Reference mockup `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (`371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`), initial `rev2` snapshot `dude-canvas-r5-rev2.html` (`dd65e2168765feb0db86508ba0f4400f006146f5976e42ff7a44c14141cd3d55`), prototype source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-inbox.js`, and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev2/r5-inbox-a2ui-1440.png` and `rev4/r5v4-inbox-clean-1440.png`.
- **Existing request/reply baseline:** `src/extensions/dude/lib/needs-you.mjs`, `src/extensions/dude/frontend/needs-you.jsx`, and `.dude/ideas/057-dude-canvas-needs-you.md` (keep existing acknowledgment, operation-specific consent, stale-context, and delivery-uncertain safeguards).

### Reusable Dude A2UI Layer / Internal SDK Direction

- **Architectural boundary (user directive, 2026-12-14):** Separate the A2UI v1.0 engine cleanly from Inbox (`needs-you.mjs` / `needs-you.jsx`) into reusable, surface-agnostic Dude modules:
  1. **Protocol & validation core:** Surface/message envelope validation, catalog/component schema checks, data-model state and binding, 13 standard client-side validation/formatting/boolean functions, deterministic server-side `summary` builder, and chat text-fallback formatter.
  2. **Extensible renderer & catalog registry:** Owned shadcn/ui `@base-ui/react` component adapters mapped by catalog component name and compliant with Clearline/Dude/Strata/GitHub-app theme tokens, plus an `<A2uiSurface>` React host accepting an external surface payload, controlled/draft data model, action callback, and optional catalog extensions or overrides.
  3. **Thin Inbox adapter:** `needs-you.mjs` and `needs-you.jsx` act as the first concrete production consumer binding `dude_needs_you` classes, stale-context revision guards, and `rev8`'s `.sinput` layout without leaking Inbox-specific transport or receipt logic into the A2UI core.
- **Future reuse candidates & YAGNI guardrail:** Future Dude reuse candidates include `099` Rich New Work intake, `102` Interactive Canvas Workflows, `103`/`104` Pack Mini-Apps, and `109` Peers A2A UI. Under Dude's YAGNI guardrail (`.dude/memory/guardrails.md` and Shared Rule 14), `098` builds clean extensible seams actively exercised by Inbox—without adding speculative dead plugin loaders or uncalled pack hooks until their consumer features ship.

### Definition Readiness

- **Definition status:** Defined at `.dude/specs/098-canvas-inbox-a2ui-input/spec.md` (`design_status: approved`). All five open questions are confirmed, and the canonical Phase 1 UI mockup at `.dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html` (`174,137` B, `sha256:2b5ba0e0c212da7701af04a600bf51b257f7d422249aae108528fd63244708e1`, preserving `rev8`'s Inbox structured-input layout plus the additive A2UI controls `chips`, `Slider`, `DateTimeInput`, `Tabs`, and `Modal` with six disclosed deviations) has passed independent verification, independent review, and explicit user approval; ready for implementation.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-13T23:01:05Z - brainstorm: Refreshed .dude/ideas/098-canvas-inbox-a2ui-input.md with user's dude-canvas-r5-rev8.html visual-reference constraint.
- 2026-12-13T23:21:28Z - brainstorm: Recorded user-confirmed answers for Q1-Q4 in .dude/ideas/098-canvas-inbox-a2ui-input.md.
- 2026-12-14T02:37:44Z - brainstorm: Refreshed .dude/ideas/098-canvas-inbox-a2ui-input.md with user's reusable Dude A2UI abstraction/SDK direction and Q5.
- 2026-12-14T02:42:08Z - brainstorm: Recorded user-confirmed answer for Q5 (all-internal Dude A2UI module/SDK boundary) in .dude/ideas/098-canvas-inbox-a2ui-input.md.
- 2026-12-14T02:45:05Z - define: Published first definition package at .dude/specs/098-canvas-inbox-a2ui-input/spec.md (design_status: exploring).
- 2026-12-14T04:37:49Z - design: Settled canonical Phase 1 preview .dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html (174,137 B, sha256:2b5ba0e0c212da7701af04a600bf51b257f7d422249aae108528fd63244708e1) to design_status: proposed after independent Tester (190/190 pass) and Reviewer (APPROVE) verification.
- 2026-12-14T12:57:33Z - define: Re-defined .dude/specs/098-canvas-inbox-a2ui-input/ (spec.md FR-007/SC-002, plan.md Section 3, tasks.md T001@9801a2c4 changed; T002@9802b3d5 and T003@9803c4e6 kept; 0 dropped/new) per user Option 2 selection to flatten NEEDS_YOU_PARAMETERS into plain object schemas free of oneOf/anyOf/not combinators while keeping provider runtime validators authoritative.
- 2026-12-14T12:57:33Z - design: Recorded explicit user approval ("By the way, I approve the mockup") for canonical preview .dude/specs/098-canvas-inbox-a2ui-input/design/inbox-a2ui-input.html (174,137 B, sha256:2b5ba0e0c212da7701af04a600bf51b257f7d422249aae108528fd63244708e1) with six disclosed rev8 deviations (design_status: approved); unblocking autonomous Lightweight Work for T001-T003.
- 2026-12-14T13:00:18Z - work: Claimed T001@9801a2c4 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-14T15:52:59Z - close: Closed T001@9801a2c4 ([x]) after independent Tester (7/7 checks passed: a2ui 14/14, needs-you 259/259, canvas-server 284/284 + 13 Darwin skips, build-dev 32/32, build-release 26/26, parity, dude-lint 0 failures) and independent Code Reviewer APPROVE; runner settled cleanly (acceptedRevision 8, ownership absent).
- 2026-12-14T15:53:34Z - work: Claimed T002@9802b3d5 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-14T17:13:35Z - close: Closed T002@9802b3d5 ([x], design close classification: Matches approved spec) after independent Tester (7/7 checks passed: asset parity, build.test 36/36, build-dev 32/32, build-release 26/26, Chromium browser.test 134/134 across 4 sequential shards, gzip 347,790 B / 358,400 B ceiling, dude-lint 0 failures) and independent Code Reviewer APPROVE; runner settled cleanly (acceptedRevision 4, ownership absent).
- 2026-12-14T17:14:05Z - work: Claimed T003@9803c4e6 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-14T19:58:59Z - close: Closed T003@9803c4e6 ([x]) after independent Tester (8/8 checks passed: 6-file parity, a2ui/needs-you 273/273, canvas-server 284/284 + 13 Darwin skips, build/build-dev/current-format-contract 316/316, build-release 26/26, Chromium browser.test 135/135 across 6 sequential shards, Chromium t011-browser 31/31, dude-lint 0 failures) and independent Reviewer APPROVE; runner settled cleanly (acceptedRevision 6, ownership absent).
- 2026-12-14T19:58:59Z - close: Completed Feature 098-canvas-inbox-a2ui-input via explicit Ship (all 3 canonical tasks T001@9801a2c4, T002@9802b3d5, T003@9803c4e6 [x]; no ready task; advisory Ship completion retrospective recorded in .dude/specs/098-canvas-inbox-a2ui-input/retrospective.md).
