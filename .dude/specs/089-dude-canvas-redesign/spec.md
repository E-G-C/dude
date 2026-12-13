---
title: Dude Canvas Redesign
slug: dude-canvas-redesign
work_type: design
design_status: approved
approved_direction: "Aligned Phase 1 canonical mock (SHA-256 09f5f27899548c92a5d4d5778d13df1aca621181f49fa27c8406398ff4a2798c, 846,586 bytes) and departures D1-D9 from 052 baseline"
preview_path: .dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html
---

# Design Proposal: Dude Canvas Redesign

Replace the current Dude Canvas interface with a three-pane, multi-theme desktop workspace that acts as the primary graphical layer over the active Dude session. Users navigate work in a flat, ruled workspace using Clearline light and system/host fonts by default, switch themes or follow the GitHub app's full appearance across projects on the same computer, see 067's work classification, shared stage rule, and read-only progress report truthfully, group work logically, read state through accessible visual diagrams, act on routine lifecycle steps directly from Canvas, triage agent requests in an email-client `Inbox`, and keep the shipped floating-toolbar Review and maintenance workflows intact.

Design is `approved`. The user's literal chat reply `approved` at 2026-12-11T20:25:02Z (2026-12-11T15:25:02-05:00) explicitly approves the Phase 1 aligned canonical mock at `preview_path` (`.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`, SHA-256 `09f5f27899548c92a5d4d5778d13df1aca621181f49fa27c8406398ff4a2798c`, `846,586` bytes; verified `408/408` by independent Tester with 0 console errors and `APPROVE` with 0 findings by independent Reviewer) and departures `D1`–`D9` from 052's baseline. Preserved historical variants under `design/variants/` remain untouched, and the seven split-out future capabilities (`098`–`109`) stay outside 089's implementation scope. This approval applies only to this exact mock revision and authorizes Phase 2–4 implementation (`T002`–`T008`).

## Visual Intent

Follow GitHub Desktop and GHCapp for a calm three-pane flat workspace separated by 1px rules with collapsible sidebar groups and modal drawers below 1080px. Follow VS Code webview theming and user settings for per-user appearance preferences across projects and full host-theme following. Follow GitHub Issues for separating work classification from workflow stage, paired with Gmail's silent automatic categories so people never pick or confirm a classification at capture. Follow standard email clients for `Inbox` triage with bold unread items and read/unread distinction.

### Should Feel

- Calm, structured, and immediately scannable, with work records, current stage, and the next human or agent step leading every view.
- Visually at home inside the GitHub app when following its full colors, tone, and fonts, and equally clean in Clearline light by default or in Dude and Strata light and dark modes.
- Direct and capable: routine lifecycle steps run from Canvas controls, while chat stays secondary for novel, ambiguous, or multi-turn work.
- Honest about recorded evidence, missing data, partial request coverage, and delivery uncertainty.

### Should Never Feel

- Vibe-coded or decorative: zero gradients, zero glass or backdrop blur, zero decorative pane or row shadows, zero glowing accents or dark-neon surfaces, zero emoji or sparkles, zero card soup, and zero terminal-prompt styling.
- Verbose or patronizing: zero AI-slop `Why` or `What` narration blocks, zero redundant fixed process steppers, and zero repeated explanations of internal workflow mechanics.
- Like a ticket form or a quiz about Dude internals: zero classification pickers, placeholders, warnings, or edit controls in Canvas, and zero dead or out-of-scope controls.

## Scope And Surfaces

### In Scope (Eight Cohesive Surfaces)

1. **Three-pane shell and navigation:** Collapsible `Work` and `Team & knowledge` left-rail sections, a center active workspace, and a contextual right pane displaying provenance and links or an actual-size Appearance live preview (never stale Recent activity beside New work or Settings). Below 1080px, side panes fold into modal drawers shown one at a time. A persistent top bar keeps `Find work`, the `Inbox` chip, `+ New work`, and `Refresh` reachable at every width. One active record (`Working on`) opens at a time, with context-preserving return to the work list that restores active scope, scroll position, and focused row.
2. **Themes and Appearance (extending 085):** Clearline light with system/host fonts as the default appearance; selectable Clearline, Dude, and Strata themes in light, dark, or system mode with zero runtime dependency on optional packs; `Follow GitHub app theme` applying the host's full colors, tone, fonts, and text sizes; `Comfortable` (default) and `Compact` density plus text size controls; per-user persistence across projects on this computer with zero repository files; honest fallback when host values are missing; and safe handling of unreadable preferences or failed saves.
3. **Transferred 067 obligations:** Neutral work-item wording across capture entry points, work lists, and item details (never calling a record an idea or a feature because of its lifecycle state); quiet plain-word classification near titles (such as `Fix · Code`) with underlying normalized tokens retained beside the words for downstream readers and zero user prompts, placeholders, warnings, controls, or instructions for unrecorded or unrecognized values; one shared stage rule (`Captured`, `Defined`, `In progress`, `Blocked`, `Completed`, `Closed`, or unavailable); the exact assembled read-only progress report naming each part's source and coverage with unrecorded parts summarized in one plain sentence; live `Waiting for you` supporting detail with explicit unavailable/partial coverage; and base capture with one description field (`Submit`, `Save`, `Cancel`), literal text preservation, confirmed owner read-back before showing `Saved`, zero automatic resend after uncertain delivery, and plain-language disabling reasons in deterministic priority order.
4. **Workbench logical grouping and visual explanation:** A numbered chronological work list keyed by exact record identity where lifecycle numbers indicate capture chronology only (never priority, dependency, readiness, or execution order); logical grouping by `Stage`, `Workstreams / Dependencies` (using declared `depends-on:` links per 094), `Domain & Kind` (067), `Lane & Authority`, and `Epics` across both execution lanes (094 Lightweight shared-outcome target features and Beads epics where present, adding no new Epic schema or Beads dependency); `List`, `Board`, and `Map` views; and six accessible visual elements (Lifecycle Timeline, Task/Phase Flow directed acyclic graph (DAG), Shared-Outcome/Ship Prerequisite Graph, Contextual Process Loops, hatched Segmented Progress Bars, and collapsible Team Coordination Map), each carrying text equivalents and non-color shape or pattern cues.
5. **Direct UI actions over the active session:** Direct Canvas controls for eight bounded routine lifecycle actions (`Define`, `Ship`, `Start/Continue work`, `Flag`, `Reopen`, `Keep brainstorming`, `Track in Beads`, and `Save memory update`) replacing Copy-command crutches, with a collapsed session-prompt disclosure for transparency, explicit confirmation before destructive or consequential actions, canonical read-back before claiming applied state, and zero automatic resend when delivery is uncertain.
6. **Email-client `Inbox` (replacing `Needs you`):** Unread items rendered in bold and read items in regular weight, `All`, `Unread`, `Blocking`, and `History` filters, all six shipped request classes and all ten receipt outcomes in History (`Accepted`, `Applied`, `Permission acknowledged`, `Declined`, `Deferred`, `Stale context`, `Outside input received`, `Cancelled`, `Unavailable`, `Delivery uncertain`), removal of `Why`/`What` blocks and the redundant four-box receipt stepper, reserved primary response layout space for future structured agent controls with free-text entry inside an optional note disclosure, per-request draft preservation, and explicit unavailable or partial coverage reporting.
7. **Five-tab Feature workspace and in-feature Kanban board:** A single-active clickable Lifecycle Timeline jumping directly to the matching tab, one unified `Status & Next step` card stating current state, acting party, and working primary action, and five sub-tabs (`Overview`, `Tasks` offering a four-column read-only Kanban `Board` for `Open`, `In progress`, `Blocked`, and `Done` alongside `Checklist` and `Flow`, `Spec & Plan`, `Design`, and `Activity`), preserving full canonical task bodies, durable keys, status filters, dependencies, and recorded evidence.
8. **Team, Memory, and Maintenance catalogs plus preserved Review:** Searchable read-only `Specialists` (paired with the collapsible Team Coordination Map showing installed roles, never live assignment), `Skills`, and `Memory` (with bounded ask-Dude-to-update action), full shipped `Packs` management (filters, install, refresh, remove, `Sources`, `Accounts`, and `Updates`), shipped `Artifact Import` (073), and the exact preserved Review experience (top identity bar with `Source` popover, action bar with `Save markup`, `Comments`, `Notes and more`, `Send annotations`, and separated `Approve`, floating draggable and repositionable seven-tool toolbar with horizontal/vertical toggle and keyboard nudging, right-side `Comments and geometry` overlay drawer, sealed feedback history, truthful host tone independent of selected theme, and stale-evidence rules).

### Explicitly Out of Scope

Seven future capabilities prototyped in brainstorm Round 5 revision 8 for vision alignment are split out and excluded from this feature's implementation scope and Phase 1 canonical mock:

1. **Inbox Structured Input (A2UI):** Agent-rendered interactive form controls (`a2ui-project/a2ui`). This feature reserves layout space and keeps free text in an optional note disclosure; protocol and renderer integration belong to the split feature.
2. **Pack Apps / Extensions Launcher:** LaunchOS-inspired mini-app grid, left-rail `Apps` section, and `writing`-pack Prose Polisher prototype. Naming (`Apps`, `Extensions`, or `Companions`, Q14) is deferred to that split feature.
3. **Lightweight Epics & Visual Dependency Authoring:** New Markdown Epic schemas or UI authoring controls to create Epics and edit `depends-on:` relationships beyond 094's existing shared-outcome model.
4. **Rich New Work Intake:** Visual GitHub issue search/browser, context attachments (notes, Markdown files, screenshots, repository files), and standalone non-GitHub bug/flag intake forms.
5. **Pele Mermaid Diagram Engine:** Integrating `obsidianmd/pele` for runtime Mermaid rendering.
6. **Interactive Play / Pause & Multi-Snapshot Review:** Live interactive Play/Pause toggle inside Review and collecting multiple paused snapshots into one combined review report.
7. **Peers — Agent-to-Agent Collaboration UI:** Left-rail `Peers` section, `+` pairing button, peer overview, peer detail, transcripts viewer, and four-step pairing wizard.

Also out of scope: Workbench v2's separate Epic/Bug/Triage/owner/priority/severity/human-editing product model, general file editing, arbitrary shell or freeform prompt execution from Canvas, a second live task board, and automatic Git or release operations.

## Brand Fit

- Apply Clearline's calm neutral planes, single focal accent, and restrained spacing by default, using baked validated tokens for Clearline, Dude, and Strata so core remains independent of optional installed packs.
- Use plane changes and 1px rules for structure; avoid decorative drop shadows, gradients, backdrop blur, uppercase label transforms on prose, and emoji across every theme and mode.
- Meet WCAG 2.2 AA across every theme, light and dark mode, and host-following palette: at least 4.5:1 contrast for normal text, 3:1 for large text, essential interactive strokes, and focus indicators, plus 24x24px minimum target sizes and native forced-colors usability.
- Never convey stage, task status, unread state, blockers, or gates by color alone; pair color with text labels, icons, typography weight, or hatch patterns.
- Keep desktop interaction states, keyboard navigation, accessible names, and live-region status announcements intact across every surface.

## Continuity And Departures From 052 Baseline

Continuity references: `.dude/ideas/052-dude-canvas-ui.md`, `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`, `.dude/specs/062-dude-canvas-workspace-integration/design/workspace-integration.html`, `.dude/specs/057-dude-canvas-needs-you/design/needs-you-workspace.html`, `.dude/specs/063-dude-canvas-settings/design/pack-management.html`, `.dude/specs/073-canvas-artifact-import/spec.md`, `.dude/specs/085-dude-canvas-app-theme/spec.md`, and `.dude/specs/067-work-type-presentation/design/pre-split-spec.md`.

Under the Canvas continuity guardrail, the nine material layout and navigation departures below from 052's baseline require explicit user approval alongside the exact Phase 1 canonical mock before any UI source code changes:

| ID | Baseline (052 / shipped Canvas) | Proposed departure in 089 | Rationale |
| --- | --- | --- | --- |
| D1 | Single vertical-left navigation rail and two-pane Overview/Now flow | Three-pane flat ruled shell with collapsible `Work` and `Team & knowledge` left-rail sections, center workspace, and contextual right pane | Matches user-preferred GHCapp layout while keeping provenance or live Appearance preview beside active work |
| D2 | Single locked light/dark baseline appearance with one host-theme switch (085) | Clearline light default with system/host fonts, selectable Clearline/Dude/Strata light and dark themes, density/text-size choices, and full GitHub-app theme follow | Resolves user dissatisfaction with single locked appearance and fulfills Q8, Q9, and Q13 |
| D3 | Expandable left rail with docked task detail at 1080px+ | Modal side drawers below 1080px, shown one at a time, plus persistent top bar (`Find work`, `Inbox`, `+ New work`, `Refresh`) | Fulfills Q10 ("fold it into a drawer") and protects main workspace width at 768px and 420px |
| D4 | `Needs you` destination with expanded response boxes and receipt stepper | Email-client `Inbox` with bold unread vs regular read items, `All`/`Unread`/`Blocking`/`History` filters, Why/What and 4-box stepper removed, and reserved structured-input space | Fulfills Q12 ("Inbox feels right") and user feedback removing redundant stepper and AI-slop blocks |
| D5 | Read-only lifecycle displays or Copy-command fallback | Direct UI lifecycle actions (`Define`, `Ship`, `Start/Continue work`, `Flag`, `Reopen`, `Keep brainstorming`, `Track in Beads`, `Save memory update`) with collapsed prompt disclosure | Fulfills Q7 rejecting Copy-command crutches and restores 052's goal of Canvas as primary action layer |
| D6 | Single-scroll `Now` item detail view | Five-tab Feature workspace (`Overview`, `Tasks`, `Spec & Plan`, `Design`, `Activity`) with clickable single-active Lifecycle Timeline, unified `Status & Next step` card, and four-column read-only Kanban `Board` | Resolves user-reported disorientation on dense feature pages without removing canonical detail |
| D7 | Flat chronological Overview work table | Workbench logical grouping (`Stage`, `Workstreams / Dependencies`, `Domain & Kind`, `Lane & Authority`, `Epics`), `List`/`Board`/`Map` views, and six accessible visual diagrams | Fulfills user request for logical work grouping and visual progress/process explanation while keeping capture chronology visible |
| D8 | Settings-only Packs/About maintenance | Searchable read-only `Specialists`, `Skills`, and `Memory` catalogs alongside shipped `Packs`, `Sources`, `Accounts`, `Updates`, and `Artifact Import` | Surfaces Dude's full team and knowledge capabilities without granting unsafe direct file editing |
| D9 | Preserved floating-toolbar Review inside legacy shell | Exact preserved floating draggable 7-tool Review chrome, action bar, `Comments and geometry` overlay drawer, and sealed history hosted cleanly inside the redesigned workspace | Preserves familiar Review ergonomics while adopting the new shell and theme foundation |

## Direction Options

Earlier brainstorm explorations remain preserved as read-only historical variants under `.dude/specs/089-dude-canvas-redesign/design/variants/` for comparison:

- **Rounds 1 and 2 (Zoob Visual Exploration):** Warm paper palette, raspberry accent, and compact 13px surfaces (`design/variants/round-1-zoob/`, `design/variants/round-2-zoob/`). Rejected by the user on 2026-12-08 because Round 2 still resembled the existing UI.
- **Round 3 (Fresh Direction):** Tab-bar action layer introducing Dude/Strata/Clearline themes and Team/Memory catalogs (`design/variants/round-3-fresh/`). Considered a step forward in color and scope, superseded by the three-pane request.
- **Round 4 (Three-Pane Workspace):** GHCapp-inspired three-pane shell and anti-vibe discipline (`design/variants/round-4-three-pane/`). Rejected by independent UX audit for 13 shipped-capability regressions, which produced the Round 5 UX blueprint.
- **Round 5 (Direct-Action Workspace, rev0–rev8):** Restores all 13 shipped capabilities inside the GHCapp three-pane shell with Clearline light default, direct lifecycle actions, Workbench grouping, six visual diagrams, email-client `Inbox`, five-tab Feature workspace with in-feature Kanban board, and preserved Review floating toolbar (`design/variants/round-5-revisions/`). Revision 8 also includes visual prototypes of the seven split-out future features.

## Proposed Direction

Select **Round 5, aligned strictly to 089's eight in-scope surfaces**, as the proposed direction at [`dude-canvas-redesign.html`](design/dude-canvas-redesign.html).

- Retains Round 5's three-pane GHCapp shell, collapsible `Work` and `Team & knowledge` rail sections, Clearline light default with system/host fonts, Dude/Strata/full-GitHub-app appearance system with actual-size live preview, 067 neutral wording/quiet classification/shared stage/assembled progress report, Workbench logical grouping and six visual diagrams, eight direct lifecycle actions with collapsed prompt disclosure, email-client `Inbox` (with reserved structured-input space and collapsed free-text note), five-tab Feature workspace with four-column Kanban `Board`, Team/Skills/Memory/Maintenance catalogs, and exact preserved floating-toolbar Review.
- Removes all seven split-out future prototypes (`A2UI` active controls, `Apps` rail section and Prose Polisher, Lightweight Epic / `depends-on:` write-back authoring, 4-mode Rich New Work intake, Pele Mermaid engine, Play/Pause multi-snapshot Review, and `Peers` rail section/wizard) and isolates Workbench v2 out of product chrome during Phase 1 so every visible control maps to a buildable 089 capability.
- Round 5 revision 8 remains preserved untouched under `design/variants/round-5-revisions/` as the multi-feature vision reference. Nothing in `design/` is approved until Phase 1 completes independent review and records explicit user approval (`design_status: approved`).

## User Scenarios

### US1 - Navigate the workspace, group work logically, and read 067 truth (P1)

The user opens Canvas, locates work items across chronological and grouped views, and inspects recorded classification, stage, and progress without misleading labels.

**Independent test:** Prepare records spanning every 067 stage (`Captured`, `Defined`, `In progress`, `Blocked`, `Completed`, `Closed`), one unreadable record, records with recorded, unrecorded, and unrecognized classifications, records sharing a lifecycle number across different slugs, declared `depends-on:` prerequisites, and both Lightweight and tracked records. Open Workbench in `List`, `Board`, and `Map` views at 1440px, 768px, and 420px.

1. Left navigation displays collapsible `Work` and `Team & knowledge` sections; below 1080px, side panes fold into modal drawers shown one at a time while the top bar retains `Find work`, `Inbox`, `+ New work`, and `Refresh`.
2. Every work row shows its zero-padded lifecycle number in capture order, title, neutral work-item wording (never calling a record an idea or feature due to lifecycle state), shared stage, progress, and any recorded classification as quiet plain words (`Fix · Code`) with zero text, placeholder, warning, or control when unrecorded or unrecognized.
3. Switching Workbench grouping across `Stage`, `Workstreams / Dependencies`, `Domain & Kind`, `Lane & Authority`, and `Epics` organizes records honestly from recorded evidence without inferring epics or dependencies from numbers or names.
4. Opening one record updates `Working on`, and returning to Workbench restores active grouping/filter scope, scroll position, and focused row.
5. Opening an unreadable record reports its stage and progress as unavailable and says nothing about classification.

### US2 - Inspect a feature across five tabs, Kanban board, and visual diagrams (P1)

The user opens a defined feature and immediately understands where it stands, who acts next, its task dependencies, and its supporting artifacts without scrolling through conflicting status blocks.

**Independent test:** Open a design feature awaiting approval, an active Lightweight feature with two concurrent phases and `deps:` links, a blocked feature, a completed feature, a resolved-without-package item, and an authoritative tracked feature.

1. The header displays a single-active clickable Lifecycle Timeline where dates appear only when recorded and clicking a milestone jumps to its corresponding tab; when design approval is open, execution clearly reads as paused on the design gate.
2. One unified `Status & Next step` card states current status, acting party, and the working primary action, paired with the exact assembled read-only 067 progress report naming each part's source, coverage, and unknowns in one plain sentence.
3. Five sub-tabs (`Overview`, `Tasks`, `Spec & Plan`, `Design`, and `Activity`) organize all canonical content without dropping task details, recorded dates, or evidence.
4. Inside `Tasks`, switching between four-column read-only Kanban `Board` (`Open`, `In progress`, `Blocked`, `Done`), `Checklist`, and `Flow` preserves full canonical task bodies, durable keys, status filters, phases, parallel signals, dependencies, and evidence; tracked work shows phases as `not exposed` without Markdown backfill.
5. All visual diagrams (Lifecycle Timeline, Task/Phase Flow DAG, Shared-Outcome/Ship Prerequisite Graph, Contextual Process Loops, and hatched Segmented Progress Bars) remain readable in grayscale and expose complete text equivalents.

### US3 - Triage email-client Inbox and capture work in your own words (P1)

The user handles pending agent requests in `Inbox` and captures new work without filling in internal classification forms.

**Independent test:** Seed open blocking and advisory requests across all six request classes, read and unread items, History entries spanning all ten receipt outcomes, a partial/unavailable request feed state, and base capture under idle, busy, pending-request, active-import, offline, and uncertain-delivery conditions.

1. `Inbox` shows unread requests in bold and read requests in regular weight, supports `All`, `Unread`, `Blocking`, and `History` filters, omits `Why`/`What` blocks and the four-box receipt stepper, and reserves primary response layout space for future structured controls with free-text entry inside an optional note disclosure.
2. History accurately displays all ten receipt outcomes; when request coverage is partial or unavailable, `Inbox` and item details report that state explicitly rather than showing `None`.
3. `+ New work` asks only for the user's description with `Submit`, `Save`, and `Cancel`, zero classification fields or instructions, and carries literal text unchanged; `Saved` appears only after owner confirmation and canonical read-back.
4. When capture cannot send, one plain-language notice names the first applicable blocker in order (no connection, unfinished import, pending Inbox request, unconfirmed earlier capture, busy session), keeps the draft intact, and never resends automatically after uncertain delivery.
5. `Save as work item` from an Inbox request keeps the text for later and explicitly states that it neither answers the request nor grants permission.

### US4 - Trigger routine lifecycle actions directly over the active session (P1)

The user advances routine work from Canvas without copying and pasting commands into chat.

**Independent test:** Trigger each of the eight bounded lifecycle actions (`Define`, `Ship`, `Start/Continue work`, `Flag`, `Reopen`, `Keep brainstorming`, `Track in Beads`, `Save memory update`) across idle, pending-request, busy, offline, cancelled-confirmation, and uncertain-delivery scenarios.

1. Routine lifecycle controls invoke bounded owner actions directly over the joined session rather than relying on Copy-command buttons; a collapsed session-prompt disclosure exposes the bounded intent for transparency.
2. Consequential or destructive actions (`Ship`, `Reopen`, `Track in Beads`, `Save memory update`) require explicit confirmation before sending; cancelling leaves session and workspace state unchanged.
3. Canvas reports an action as applied only after a subsequent canonical read-back reflects the new recorded state.
4. When a session is offline, busy, blocked by a pending Inbox request, or encounters uncertain delivery, Canvas explains the condition in plain words and never replays an uncertain send automatically.

### US5 - Customize themes, density, text size, and full GitHub-app appearance (P2)

The user adjusts Canvas appearance and expects the same choice across projects on this computer without losing active work.

**Independent test:** Start with no saved preference, switch themes and modes, toggle `Follow GitHub app theme` against supplied light/dark and contrast-deficient host palettes, test missing host tokens, unreadable preference storage, and failed saves, and open Canvas in two different projects while holding an unsent Inbox draft and retained Review markup.

1. First run with no stored preference opens in Clearline light with system/host fonts and `Comfortable` density without writing a preference file merely by opening Canvas.
2. Switching Clearline, Dude, or Strata (light, dark, or system), `Comfortable`/`Compact` density, text size, or `Follow GitHub app theme` shows an actual-size live preview in the right pane, persists per user across projects without repository files, and applies on initial paint without flash.
3. `Follow GitHub app theme` applies full host colors, tone, fonts, and text sizes while substituting WCAG 2.2 AA contrast-safe pairs where host colors are deficient and falling back cleanly when host values are unavailable.
4. Appearance changes and live host theme updates preserve work selection, unsent drafts, and retained Review annotations; unreadable stored preferences show a warning with `Retry` (repeating only the read) without silently overwriting the file.

### US6 - Use preserved Review, Team/Memory catalogs, Packs, and Artifact Import (P2)

The user reviews visual mockups, inspects specialists, skills, and memory, manages packs and accounts, and imports local artifacts without regression from shipped Canvas.

**Independent test:** Open a preview request in Review; search Specialists, Skills, and Memory; inspect Packs, Sources, Accounts, Updates, and Artifact Import.

1. Review preserves the top identity bar with `Source` popover, action bar (`Save markup`, `Comments`, `Notes and more`, `Send annotations`, separated `Approve`), floating draggable and repositionable seven-tool toolbar (horizontal/vertical toggle, corner menu, keyboard nudging), right-side `Comments and geometry` overlay drawer, sealed feedback history, truthful host tone independent of selected theme, and stale-evidence rules.
2. `Specialists` (with collapsible Team Coordination Map showing installed roles, never live assignment), `Skills`, and `Memory` (read-only with bounded `Save memory update` action) remain searchable and bounded.
3. Shipped `Packs` (filters, install, refresh, remove), `Sources`, `Accounts`, `Updates`, and `Artifact Import` (073) work end to end without regressions.

### US7 - Complete the design-approval gate before UI source changes (P2)

The user inspects an implementation-accurate canonical mock with zero dead or out-of-scope controls before implementation begins.

**Independent test:** Inspect the Phase 1 canonical mock at `preview_path`, verify every visible control against the 089 scope list, confirm preservation of historical variants, and run independent review.

1. `design/dude-canvas-redesign.html` renders all eight in-scope surfaces with zero controls, navigation entries, or interactive workflows belonging to the seven split-out features or Workbench v2's product model.
2. Earlier brainstorm rounds (Rounds 1–4 and Round 5 rev0–rev8) remain preserved untouched under `design/variants/`.
3. Explicit user approval of both the exact canonical mock (`design_status: approved`) and departures `D1`–`D9` is recorded before any product UI source edit occurs.

## Edge Cases

| Condition | Required behavior |
| --- | --- |
| Unrecorded or unrecognized classification | Show nothing for classification on that item: zero placeholder, warning, or control. Other items and workflows continue normally. |
| Record, task file, or spec cannot be read | Report stage, tasks, or affected progress parts as unavailable with the reason; show unaffected parts where readable; never mention classification. |
| Partial or unavailable Inbox request source | Report coverage explicitly as partial or unavailable with reason in `Inbox` and item details; never show `None` or imply no preview request is waiting. |
| Tracked work (Beads) is authoritative | Derive stage only from tracked task states; show phases as `not exposed`; never backfill phases or stage from Markdown mirrors. |
| Duplicate lifecycle numbers across distinct slugs | Key every selection, navigation, action, and read-back by exact record identity, never by lifecycle number alone. |
| Direct lifecycle action sent while offline, busy, or with pending Inbox request | Block the send before dispatch, explain the exact condition and next step in plain language, and leave workspace state unchanged. |
| Uncertain delivery on capture or direct lifecycle action | Never automatically resend; retain user draft or input and state clearly that delivery could not be confirmed until reconciled. |
| Stored preferences malformed or unreadable | Show a preference warning with `Retry` (repeating only the read) and use the last confirmed state (or Clearline light defaults on first load) without calling it saved or overwriting the file. |
| Host theme missing or contrast-deficient while Follow GitHub app is on | Fall back missing tokens honestly to default appearance; substitute WCAG 2.2 AA contrast-safe foreground/border/focus tokens where host colors fail. |
| Viewport narrower than 1080px, 420px width, `<620px` list width, or 200% zoom | Fold side panes into modal drawers (one at a time), switch wide tables to compact rows preserving number, title, classification words, stage, and progress, and reflow without horizontal page scroll or clipped targets. |
| Host light/dark tone changes during open Review | Pass truthful host tone to Review independently of the selected Canvas theme; enforce existing stale-evidence rules on bound annotations without retargeting them. |
| Implementation attempted while `design_status` is not `approved` | Refuse UI source changes until Phase 1 aligns the canonical mock, passes independent review, and records explicit user approval of that exact revision. |

## Functional Requirements

### Shell, Navigation, and Continuity

- **FR-001:** Canvas provides a three-pane workspace with collapsible `Work` and `Team & knowledge` left-rail sections, a center active workspace, a contextual right pane showing provenance/links or an actual-size Appearance live preview (never stale Recent activity beside New work or Settings), and a persistent top bar with `Find work`, the `Inbox` chip, `+ New work`, and `Refresh`.
- **FR-002:** Below 1080px viewport width, Canvas folds side panes into modal drawers shown one at a time, supporting Escape dismissal and predictable keyboard focus return.
- **FR-003:** Canvas maintains one active selected record (`Working on`) at a time and restores active list grouping/filter scope, scroll position, and focused row when returning to Workbench.
- **FR-004:** `Find work` searches across work records and catalogs and reveals the selected destination at every viewport width without single-key global shortcut conflicts (WCAG 2.1.4).

### Themes, Appearance, and Preferences

- **FR-005:** Canvas defaults to Clearline light with system/host fonts and `Comfortable` density, and lets users choose Clearline, Dude, or Strata themes in light, dark, or system mode, `Comfortable` or `Compact` density, and text size.
- **FR-006:** Canvas ships baked, validated token definitions for Clearline, Dude, and Strata and never reads optional installed packs at runtime; appearance output is identical whether or not those packs are installed.
- **FR-007:** Enabling `Follow GitHub app theme` applies the host's full colors, tone, fonts, and text sizes while keeping Canvas controls and layout; missing or unusable host values fall back to default tokens, and deficient pairings receive WCAG 2.2 AA contrast-safe replacements.
- **FR-008:** Appearance preferences persist per user across projects on the same computer with zero repository files, apply on first visible paint without flash, and synchronize in already-open instances on visible refocus or Appearance entry.
- **FR-009:** An unreadable or malformed preference store displays a warning with `Retry` (repeating only the read) without claiming defaults are saved or silently repairing the file; failed or uncertain saves preserve the last confirmed choice without automatic replay, and appearance changes preserve work selection, unsent drafts, and retained Review work.

### Transferred 067 Obligations

- **FR-010:** Canvas uses neutral work-item wording across capture entry points, work lists, and details, never labels a record an idea or feature based on lifecycle state, and shows mockup/Review guidance only when the definition uses the design workflow or a current preview request exists (or states uncertainty when request coverage is partial or unavailable).
- **FR-011:** Where classification is recorded, Canvas displays it only as quiet plain words near the title (such as `Fix · Code`), retains underlying normalized tokens beside the words for downstream readers, and displays zero text, placeholder, warning, control, or instruction when classification is unrecorded or unrecognized.
- **FR-012:** Work lists and item details derive stage through one shared stage rule (`Captured`, `Defined`, `In progress`, `Blocked`, `Completed`, `Closed`, or unavailable); open or ready tasks alone never establish `In progress`, `Completed` and `Closed` claim no verification or release, and dependency or order notes appear beside the stage without altering it.
- **FR-013:** Item details display the exact assembled read-only progress report for the selected record (stage, all current phases or `not exposed` for authoritative tracked work never backfilled from Markdown mirrors, recorded design status and checkpoints `Proposed` and `Approved`, design approval as the sole required gate, sources, coverage, and unknowns summarized in one plain sentence) without deriving additional phases, checkpoints, gates, percentages, or live-activity claims.
- **FR-014:** Canvas displays `Waiting for you` with request kind and owner only for a live, owner-qualified request matching that exact record (whether blocking or advisory), as supporting detail that adds no required gate or blocker and leaves the stage unchanged; partial or unavailable request sources are reported explicitly, and blank answer slots, history, or inventory never indicate a waiting request.
- **FR-015:** Base work capture asks only for a description with `Submit`, `Save`, and `Cancel`, includes zero classification fields, prompts, or category explanations, preserves literal text unchanged, reports `Saved` only after owner confirmation and canonical read-back, never resends after uncertain delivery, avoids internal jargon, and lists the first applicable disabling condition in fixed order (no connection, unfinished import, pending Inbox request, unconfirmed earlier capture, busy session) linked to the disabled actions.

### Workbench Grouping and Visual Explanation

- **FR-016:** Work lists present each item's zero-padded lifecycle number alongside its name, stage, and progress in capture chronology, keyed by exact record identity, while never implying priority, dependency, readiness, or execution order from lifecycle numbers.
- **FR-017:** Workbench supports grouping by `Stage`, `Workstreams / Dependencies` (declared `depends-on:` prerequisites per 094), `Domain & Kind` (067), `Lane & Authority`, and `Epics` across both execution lanes (094 Lightweight shared-outcome features and Beads epics where present, with no new Epic schema or Beads dependency), across `List`, `Board`, and `Map` views.
- **FR-018:** Canvas provides six accessible visual elements (Lifecycle Timeline, interactive Task/Phase Flow DAG, Shared-Outcome/Ship Prerequisite Graph, Contextual Process Loops, hatched Segmented Progress Bars, and collapsible Team Coordination Map) showing only recorded dates and states with text equivalents and non-color shape or pattern cues.
- **FR-019:** Every surface adheres to flat, restrained visual rules: zero gradients, glass/blur effects, decorative pane or row shadows, emoji, sparkles, or AI-slop narration blocks.

### Direct Session Actions

- **FR-020:** Canvas provides direct UI controls for eight bounded routine lifecycle actions (`Define`, `Ship`, `Start/Continue work`, `Flag`, `Reopen`, `Keep brainstorming`, `Track in Beads`, and `Save memory update`) over the active session instead of Copy-command crutches, accompanied by a collapsed session-prompt disclosure.
- **FR-021:** Direct action invocations accept only closed, validated lifecycle intents and exact record or allowed memory targets (rejecting arbitrary commands or prompt injection), require explicit confirmation for consequential actions (`Ship`, `Reopen`, `Track in Beads`, `Save memory update`), and claim applied state only after canonical read-back confirms the update.
- **FR-022:** Direct lifecycle actions enforce connection, pending-request, active-import, and idle-session preconditions, report plain-language reasons when blocked or unavailable, and never automatically replay a send whose delivery is uncertain.

### Email-Client Inbox

- **FR-023:** `Inbox` replaces `Needs you`, renders unread items in bold and read items in regular weight, provides `All`, `Unread`, `Blocking`, and `History` filters, supports all six shipped request classes and all ten receipt outcomes in History, and reports unavailable or partial request coverage explicitly.
- **FR-024:** `Inbox` omits `Why`/`What` blocks and the redundant four-box receipt stepper, reserves primary response layout space for future structured agent controls while placing free-text entry in an optional note disclosure, preserves per-request drafts, and keeps the `Save as work item` deferral disclaimer that it neither answers the request nor grants permission.

### Five-Tab Feature Workspace

- **FR-025:** Each selected work item presents a single-active clickable Lifecycle Timeline that navigates to the corresponding tab, one unified `Status & Next step` card identifying current state, responsible actor, and working primary action, and five sub-tabs: `Overview`, `Tasks`, `Spec & Plan`, `Design`, and `Activity`.
- **FR-026:** The `Tasks` sub-tab offers a four-column read-only Kanban `Board` (`Open`, `In progress`, `Blocked`, `Done`) alongside `Checklist` and `Flow`, preserving full canonical task bodies, durable keys, phases, parallel signals, dependencies, status filters, and recorded completion evidence without creating a second mutable task board.

### Team, Maintenance, Preserved Review, and Design Gate

- **FR-027:** Canvas provides searchable read-only `Specialists` (with collapsible Team Coordination Map showing installed roles, never live assignment), `Skills`, and `Memory` (with bounded `Save memory update` action) catalogs alongside full shipped `Packs` management (filters, install, refresh, remove, `Sources`, `Accounts`, `Updates`) and shipped `Artifact Import` (073).
- **FR-028:** Canvas preserves the shipped `Review` workflow unchanged: top identity bar with `Source` popover, action bar (`Save markup`, `Comments`, `Notes and more`, `Send annotations`, separated `Approve`), floating draggable and repositionable seven-tool toolbar with orientation toggle, corner menu, and keyboard nudging, right-side `Comments and geometry` overlay drawer, sealed feedback history, truthful host tone independent of selected theme, and stale-evidence rules.
- **FR-029:** Both the Phase 1 canonical mock and the shipped product exclude all seven split-out future capabilities and Workbench v2's separate product model, ensuring zero out-of-scope or dead affordances.
- **FR-030:** Independent review of the aligned canonical mock and explicit user approval of both that exact mock (`design_status: approved`) and departures `D1`–`D9` from 052's baseline must be recorded before any product UI source file changes.

## Visual Success Criteria

- **VSC-001:** Rendered product screens match the approved Phase 1 canonical mock at `preview_path` across all eight in-scope surfaces and all themes.
- **VSC-002:** Every theme and mode (Clearline, Dude, Strata in light and dark, plus full GitHub-app light and dark fixtures and deficient-host fallback) meets WCAG 2.2 AA contrast (4.5:1 normal text, 3:1 large text, essential interactive strokes, and focus indicators), remains usable in forced colors, and never relies on color alone for stage, status, unread state, blockers, or gates.
- **VSC-003:** At 1440x900, 768x900, and 420x800, with list content narrower than 620px, and at 200% zoom, all surfaces reflow without page-wide horizontal scrolling or clipped labels; side panes fold into single modal drawers below 1080px; compact rows preserve number, title, classification words, stage, and progress; and interactive targets maintain at least a 24x24px hit area.
- **VSC-004:** Automated visual audits confirm zero gradients, zero backdrop blur/glass effects, zero decorative pane or row shadows, zero emoji, zero `Why`/`What` Inbox blocks, and zero redundant four-box receipt steppers.
- **VSC-005:** Work lists, details, and base capture satisfy 067 quiet classification and no-prompt parity: recorded classification appears only as quiet plain words near titles, unrecorded/unrecognized values show nothing, and capture shows one description field with `Submit`, `Save`, and `Cancel` and plain-language messages free of internal jargon.
- **VSC-006:** Zero dead or out-of-scope affordances appear in either the approved canonical mock or the shipped product: none of the seven split-out future capabilities or Workbench v2's editing/triage model appear as active product controls.

## Measurable Success Criteria

- **SC-001:** Every stage fixture (`Captured`, `Defined`, `In progress`, `Blocked`, `Completed`, `Closed`, and unavailable) reports identical stages across Workbench list/board/map views and Feature details, with zero records called an idea or feature based on lifecycle state.
- **SC-002:** All 067 classification, progress report, and capture fixtures pass: zero classification fields or placeholders appear; multiple concurrent phases are all named; tracked work reports phases as `not exposed`; design approval is the sole required gate; `Saved` appears only after read-back; and zero captures or direct lifecycle actions replay after uncertain delivery.
- **SC-003:** All eight bounded direct lifecycle actions (`Define`, `Ship`, `Start/Continue work`, `Flag`, `Reopen`, `Keep brainstorming`, `Track in Beads`, `Save memory update`) succeed through the active-session bridge in idle fixtures, require confirmation on consequential actions, reject arbitrary commands or invalid targets, and report plain-language reasons when offline, busy, or blocked by a pending request.
- **SC-004:** `Inbox` correctly displays unread bold versus read styling, filters across `All`/`Unread`/`Blocking`/`History`, renders all six request classes and all ten receipt outcomes, preserves drafts per request, and reports partial/unavailable request coverage honestly.
- **SC-005:** Appearance preferences default to Clearline light with system/host fonts and `Comfortable` density without writing on read, persist across two distinct project instances and Canvas restarts without repository files, apply on initial paint without flash, survive host theme changes without losing unsent drafts or Review work, and report unreadable preference files cleanly with read-only `Retry`.
- **SC-006:** Preserved Review passes annotation save, restore, draggable/repositionable seven-tool toolbar movement (pointer and keyboard), right-side overlay drawer inspection, sealed feedback history, truthful host tone independence, and stale-evidence rules across all themes and viewports.
- **SC-007:** `Specialists`, `Skills`, `Memory`, `Packs`, `Sources`, `Accounts`, `Updates`, and `Artifact Import` pass full automated regression checks with zero dropped shipped capabilities.
- **SC-008:** Complete automated server, build, projection, and browser verification suites pass with zero failures before installed-host validation; in installed-host smoke, capturing one clearly described defect (`Submit`) and one vague description (`Save`) classifies only the first without asking any classification question.

## Revision Log

- 2026-12-07 to 2026-12-11 - Brainstorm visual exploration Rounds 1–5 (rev0 through rev8) completed outside the repository, capturing user choices on three-pane GHCapp shell, Clearline light default, system/host fonts, full GitHub-app theme follow, `<1080px` drawers, `Inbox` naming and email-client layout, direct lifecycle actions, Workbench grouping, visual diagrams, five-tab Feature workspace with Kanban board, preserved Review floating toolbar, and seven split-out future prototypes.
- 2026-12-11 12:12 UTC - First definition staged with `work_type: design`, `design_status: proposed`, and `preview_path: .dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`. Phase 1 canonical mock alignment (removing the seven split-out prototypes to satisfy Functional Realism), independent review, and explicit user approval of both the exact mock and departures `D1`–`D9` remain required before any UI source changes.
- 2026-12-11 20:25 UTC - Approved by user's literal chat reply `approved` (`2026-12-11T20:25:02Z`): set `design_status: approved` bound to `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` (SHA-256 `09f5f27899548c92a5d4d5778d13df1aca621181f49fa27c8406398ff4a2798c`, `846,586` bytes; Tester `408/408`, 0 console errors; Reviewer `APPROVE`, 0 findings) and departures `D1`–`D9` from 052's baseline.

## Assumptions

The six scope choices below resolve open questions Q3, Q4, Q5, Q6, Q11, and Q14 plus the seven split-out boundaries as definition-owner choices grounded in recorded user directives and project guardrails. None is recorded as a new user answer, and the blank answer slots in `.dude/ideas/089-dude-canvas-redesign.md` remain unchanged. Explicit user approval of the Phase 1 canonical mock confirms or revises these choices before implementation starts.

1. **Q3 (first slice carries 067 concepts):** Include all transferred 067 obligations directly in 089 so users receive neutral wording, quiet classification, the shared stage rule, the assembled progress report, live `Waiting for you`, and base capture together in the redesigned workspace rather than deferring them to a second Canvas rewrite.
2. **Q4 (single selected record vs multi-record tabs):** Retain one active selected record (`Working on`) with fast context-preserving return (restoring grouping/filter scope, scroll position, and focused row), keeping maximum space for content inside the embedded desktop panel.
3. **Q5 (Zoob qualities vs Clearline and GitHub app follow):** Retire Zoob's warm paper palette and raspberry accent in favor of the user's later explicit choices (Clearline light default from Q9, GHCapp three-pane flat ruled surfaces, full GitHub-app theme follow from Q8, and system/host fonts from Q13), keeping only flat ruled panes, monospace identities, and visual restraint.
4. **Q6 (default density):** Default to `Comfortable` density (14px base text and 32px desktop controls) to match desktop readability and WCAG target-size comfort while offering selectable `Compact` density (13px text and 28px controls) in Appearance.
5. **Q11 (Workbench v2 model vs visual inspiration):** Treat Workbench v2 strictly as presentation inspiration and keep Dude's coordinator-only authority and 067 internal-classification rules; exclude Workbench v2's tracked Epic/Bug/Triage/owner/priority/severity/human-editing product model.
6. **Q14 (Pack Apps launcher name) and the seven split-out capabilities:** Defer launcher naming (`Apps`, `Extensions`, or `Companions`) to the split-out Pack Apps / Extensions Launcher feature, and keep all seven brainstorm-prototyped future capabilities (Inbox Structured Input A2UI, Pack Apps Launcher, Lightweight Epics & Visual Dependency Authoring beyond 094, Rich New Work Intake, Pele Mermaid Diagram Engine, Interactive Play/Pause & Multi-Snapshot Review, and Peers A2A Collaboration UI) strictly outside 089's implementation scope and Phase 1 canonical mock.

Existing project and bundle guardrails cover this feature; no new guardrail candidate is introduced.
