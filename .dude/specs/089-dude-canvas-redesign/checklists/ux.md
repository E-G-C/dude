# UX Checklist: Dude Canvas Redesign

Spec: `.dude/specs/089-dude-canvas-redesign/spec.md`

Advisory UX verification list for Feature 089. Do not use this file to mirror `tasks.md` completion state.

## Phase 1 design gate and Functional Realism

- [ ] Canonical mock at `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` exposes only 089's eight in-scope surfaces with zero dead or out-of-scope controls.
- [ ] All seven split-out brainstorm prototypes are absent from both the approved canonical mock and the shipped product: active Inbox A2UI interactive controls, Pack Apps / Extensions launcher (`Apps` left-rail section and Prose Polisher), Lightweight Epic / `depends-on:` write-back authoring, 4-mode Rich New Work intake (GitHub issue browser, attachments, standalone bug/flag form), Pele Mermaid diagram engine, interactive Play/Pause and multi-snapshot Review, and `Peers` A2A left-rail section and pairing wizard.
- [ ] Workbench v2's tracked Epic/Bug/Triage/owner/priority/severity/human-editing product model is absent from product chrome.
- [ ] Brainstorm Rounds 1-4 and Round 5 rev0-rev8 remain untouched under `design/variants/`.
- [ ] Explicit user approval of both the exact canonical mock (`design_status: approved`) and all nine 052 baseline departures (`D1`-`D9`) is recorded before any UI source file under `src/` changes.

## Shell, navigation, and responsive layout

- [ ] Three-pane flat ruled layout shows collapsible `Work` and `Team & knowledge` left-rail sections, center active workspace, and contextual right pane (record provenance/links or actual-size Appearance live preview, never stale Recent activity beside New work or Settings).
- [ ] Persistent top bar keeps `Find work`, the `Inbox` chip, `+ New work`, and `Refresh` reachable at 1440x900, 768x900, and 420x800 with zero single-key global shortcut conflicts (WCAG 2.1.4).
- [ ] One active selected record (`Working on`) opens at a time; returning to Workbench restores active grouping/filter scope, scroll position, and focused row.
- [ ] Below 1080px viewport width, left and right side panes fold into modal drawers shown one at a time, supporting Escape dismissal and predictable keyboard focus return.
- [ ] Work lists narrower than 620px switch to compact rows that keep zero-padded lifecycle number, title, quiet classification words, stage, and progress visible.
- [ ] At 1440x900, 768x900, 420x800, and 200% zoom, every surface reflows with zero page-wide horizontal scroll, zero clipped labels, and at least 24x24px interactive hit targets.

## Themes, Appearance, and visual restraint

- [ ] First run with no saved preference opens in Clearline light with system/host fonts and `Comfortable` density (14px base text, 32px controls), writes no preference file on read, and renders without initial-paint flash.
- [ ] Appearance supports Clearline, Dude, and Strata (light, dark, system), `Comfortable` and `Compact` (13px text, 28px controls) density, text scale (`13`-`16`), font source (`system` / `theme`), and `Follow GitHub app theme` (full host colors, tone, fonts, and text sizes) with an actual-size right-pane live preview.
- [ ] Missing or unusable host theme values fall back cleanly to default tokens while keeping the user's choice intact; unreadable preference storage shows a warning with read-only `Retry` without overwriting the file; theme changes and live host updates retain work selection, unsent drafts, and Review markup.
- [ ] Every theme and mode contains zero gradients, zero glass/backdrop blur, zero decorative pane or row shadows, zero glowing/neon surfaces, zero emoji or sparkles, zero uppercase transforms on prose, zero `Why`/`What` narration blocks, and zero redundant four-box receipt steppers.

## Accessibility and visual diagrams

- [ ] Clearline, Dude, Strata (light and dark), full GitHub-app light and dark palettes, and contrast-deficient host fallbacks meet WCAG 2.2 AA contrast (4.5:1 normal text, 3:1 large text, essential interactive strokes, and focus rings; muted-text interactive borders in host-follow mode) and remain usable in forced colors (`forced-colors: active`).
- [ ] All six visual elements (Lifecycle Timeline, interactive Task/Phase Flow DAG, Shared-Outcome/Ship Prerequisite Graph, Contextual Process Loops, hatched Segmented Progress Bars, and collapsible Team Coordination Map) show only recorded dates and states, remain readable in grayscale via non-color shape, typography weight, icon, or hatch cues, and expose complete text/ARIA equivalents.

## Transferred 067 truth and base capture

- [ ] Capture entry points, work lists, and item details use neutral work-item wording (never calling a record an idea or feature due to lifecycle state) and show mockup/Review guidance only when `work_type: design` or a live preview request exists (or state uncertainty when request coverage is partial or unavailable).
- [ ] Recorded classification appears only as quiet plain words near titles (such as `Fix · Code`) with underlying normalized tokens retained beside them; unrecorded, unrecognized, or unreadable classification renders zero text, placeholder, warning, picker, edit control, or instruction.
- [ ] Workbench views (`List`, `Board`, `Map`) and Feature details display the exact same shared 067 stage (`Captured`, `Defined`, `In progress`, `Blocked`, `Completed`, `Closed`, or unavailable) with zero legacy labels (`Idea`, `Verified`, `Completed without a package`).
- [ ] Feature details show the exact assembled read-only 067 progress report (stage, all current phases or `not exposed` for tracked work with zero Markdown backfill, recorded design checkpoints `Proposed` and `Approved`, design approval as sole required gate, sources, coverage, and unknowns in one plain sentence) plus live owner-qualified `Waiting for you` supporting detail without adding gates or changing stage.
- [ ] `+ New work` shows one description field with `Submit`, `Save`, and `Cancel`, zero classification prompts or placeholders, literal text preservation, `Saved` only after owner read-back, no automatic resend after uncertain delivery, and one plain-language disabling notice in deterministic priority order (no connection, unfinished import, pending Inbox request, unconfirmed earlier capture, busy session).

## Email-client Inbox, Feature workspace, direct actions, and Review

- [ ] `Inbox` (replacing `Needs you`) renders unread items in bold and read items in regular weight, supports `All`, `Unread`, `Blocking`, and `History` filters, displays all six request classes and all ten receipt outcomes in History, omits `Why`/`What` blocks and the four-box stepper, reserves primary response space for future structured controls with free text inside an optional note disclosure, preserves per-request drafts, reports partial/unavailable coverage explicitly (never `None`), and keeps the `Save as work item` disclaimer that it neither answers the request nor grants permission.
- [ ] Feature workspace displays one single-active clickable Lifecycle Timeline jumping directly to the matching tab, one unified `Status & Next step` card (current state, acting party, working primary action), and five sub-tabs: `Overview`, `Tasks`, `Spec & Plan`, `Design`, and `Activity`.
- [ ] `Tasks` offers a four-column read-only Kanban `Board` (`Open`, `In progress`, `Blocked`, `Done`) alongside `Checklist` and `Flow`, preserving canonical task bodies, durable keys, status filters, phases, `[P]` flags, dependencies, and recorded evidence with zero task-editing controls.
- [ ] Direct lifecycle controls cover the eight bounded actions (`Define`, `Ship`, `Start/Continue work`, `Flag`, `Reopen`, `Keep brainstorming`, `Track in Beads`, `Save memory update`) with a collapsed session-prompt disclosure, confirmation dialogs before `Ship`, `Reopen`, `Track in Beads`, and `Save memory update`, canonical read-back before reporting applied state, and plain-language blocked/busy/offline/uncertain messages.
- [ ] `Specialists` (with collapsible Team Coordination Map showing installed roles, never live assignment), `Skills`, `Memory`, `Packs`, `Sources`, `Accounts`, `Updates`, and `Artifact Import` remain searchable and complete.
- [ ] Preserved `Review` keeps the exact top identity bar with `Source` popover, action bar (`Save markup`, `Comments`, `Notes and more`, `Send annotations`, separated `Approve`), floating draggable/repositionable seven-tool toolbar (horizontal/vertical toggle, corner menu, keyboard nudging), right-side `Comments and geometry` overlay drawer, sealed feedback history, truthful host tone independent of selected theme, and stale-evidence rules.
