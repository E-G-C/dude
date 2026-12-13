# Constructive UX improvement and scenario representation blueprint

Read-only proposal. No files changed or created. Idea 089 remains draft with an empty `spec_path`; this response grants no design or implementation approval.

**Capability labels**
- **Shipped:** existing Canvas behavior, relocated without reducing it.
- **New read:** proposed presentation of existing source material; unavailable evidence stays unavailable.
- **Proposed send:** a new Canvas action into the active session, requiring the Canvas owner’s capability declaration.
- **Chat-only:** retain the documented chat route under YAGNI.
- Appearance additions are **Proposed action—local**, not session sends.

The shipped inventory establishes the existing boundary. Before depicting new lifecycle sending as operational, obtain the Canvas owner’s declaration of supported submission, acknowledgment, result, and failure behavior. Until then, show working **Copy command** controls.

## 1. Core UX reframe

- **Give the selected work the center pane.** Follow **GHCapp’s pane geometry and VS Code’s editor/secondary-sidebar convention**: lists help users find work; reading, answering, and planning receive the main width. The right pane supplies context, not the primary task. This addresses M2 and M9 without abandoning three panes.
- **Make each item a useful thinking and action workspace.** Follow **Linear/GitHub Issues**: intent, recorded questions, assumptions, current situation, and a contextual next action belong together. Distinguish recorded unanswered questions from owner-issued Needs-you requests. Show commands and their actual outcomes, addressing M1, M4, M6, and M7.
- **Expose catalogs by their real contents.** Follow **VS Code Extensions**: named destinations, local search, useful filters, readable details, and preview-confirm-result management. Remove the misleading `Team 19` umbrella and ordinary Triage stub. Restore routine Refresh. This addresses M3, M8, and N1.
- **Preserve complete working loops.** Follow **Outlook’s return-to-list behavior and Figma’s current-content/history distinction**: retain selection and drafts, restore request receipts and Review recovery, and make canonical design, variants, and sealed feedback discoverable. B1 is a continuity obligation, not a later implementation detail.
- **Keep the chosen visual direction.** Retain **GHCapp’s flat rows, restrained headers, dividers, and resizable panes**, with Round 3’s jade/stone theme family. Use the right pane for a readable appearance preview. No card dashboard, decorative progress widgets, gradient backgrounds, or color-only status. This addresses M9 and N2.

## 2. Revised three-pane architecture

### Width behavior

| Canvas width | Navigator | Center | Right pane |
|---|---|---|---|
| **Wide ≥1080px** | Docked, approximately 220px; resizable/hideable | Remaining width; primary reading and editing surface | Approximately 300px; contextual, resizable/hideable |
| **Typical 600–900px** | Drawer, opened only for destination changes | Full available width; list-to-detail navigation happens here | Context becomes an inline disclosure; no detail drawer |
| **900–1079px** | Same compact behavior | Same | Same |
| **Narrow <600px** | Same drawer | Single-column flow; controls wrap | Supporting context follows the main content |

At 1280px, the default center receives approximately 758px; at 1440px, approximately 918px, excluding minor chrome. Appearance can allocate about 360–400px to its preview at these widths.

Retain keyboard-operable dividers and menu-based width adjustments. Selecting an item opens it in the center; **Back to work list** restores filter, expansion, scroll, and row focus. No record tabs or persistent layout storage are needed for this slice.

### Exact Navigator

Counts below describe the supplied repository snapshot, not live current totals.

```text
dude                                  [hide navigation]

Work
  Workbench                           11 open
  Needs you                           Can't confirm
  New work                            +

Team & knowledge
  Specialists                         19
  Skills                              38
  Packs                               20
  Memory                              69

Footer
  Settings
```

- `Team & knowledge` is a group heading, not a destination with a misleading aggregate count.
- Memory opens **Guardrails / Decisions / Lessons / Context**, with local search and source-backed category counts.
- Specialists and Skills each have local search. Packs has its shipped Installed/Available and source/use-case filters.
- Packs’ count means catalog entries, not installed packs.
- The illustrative busy scenario replaces “Can’t confirm” with its declared request count and blocking/advisory breakdown.
- Settings contains **Appearance, Pack sources, Accounts, About & updates**.
- **Import an agent or skill** appears in Specialists and Skills, opening the same shipped import flow.
- Remove duplicated Captured shortcut lists and ordinary Triage navigation. Workbench remains the complete work inventory.

### Persistent chrome at every width

Keep these available without opening navigation:

**Find work · Needs you/count · New work · Refresh**

A compact status line separately reports:

**Connection: Connected/Disconnected · Work read: timestamp · Request coverage: confirmed/partial/unavailable**

At narrow widths, use accessible icon buttons for Find, New work, and Refresh; retain the visible Needs-you label/count. Allow wrapping at large text sizes rather than hiding controls.

Additional rules:

- **Connected does not mean freshly read.**
- Refresh remains available even when no stale banner exists.
- **Return to 089…** appears while visiting its request or related surface.
- Finder selection, finder query, and unsent drafts remain separate.
- **Clear work selection** resets the lookup to All records without clearing requests, capture text, or Review work.
- Catalog searches remain local; do not introduce universal search.

### Center and right-pane responsibilities

| Destination | Center | Right pane |
|---|---|---|
| **Workbench** | Grouped flat list; optional read-only Board. Opening an item replaces the list with its workspace. | Relevant view/source context; collapse when there is nothing useful. |
| **Work item** | Intent; next action; recorded questions/answers and assumptions; tasks; applicable Package, Design, Activity, and completion material. Long Spec/Plan reading stays here. | Exact source identities, freshness, related current requests, and declared prerequisite links. |
| **Needs you** | Request list, then one full-width response: question → reason → consequence → answer → action. Receipts are a separate section. | Owner/source details and linked work. Never hide the reason or consequence here. |
| **New work** | One description field; Submit, Save, Cancel; then the identified capture result. | Short Submit/Save explanation and problem/issue-reference examples. No Recent activity. |
| **Specialists / Skills / Memory** | Search/filter and rows; selected long content opens in the center. Memory change text stays beside the selected entry. | Source, recorded pack membership, and applicable operations. No invented assignment or routing information. |
| **Packs / maintenance** | Existing catalogs, forms, file previews, confirmations, and results. | Selected source/version/scope information. Long previews receive center width. |
| **Appearance** | Theme, Mode, Fonts, Text size, Density controls. | Sticky, readable live sample. No Recent activity. |

**Captured-list correction:** use a sticky group heading such as **Captured (11) · No tasks yet**. Rows show number, title, recorded classification, and question count where available. Remove the redundant Captured badge and empty Tasks column. In mixed search results, show stage and “No tasks yet” on each applicable row. Accessible row names retain those facts in both layouts.

Use **Resolved without implementation** instead of ambiguous “Closed,” while preserving the underlying lifecycle meaning.

## 3. Complete use-case and scenario playbook

### S1 — First run

- **User job / trigger:** Enter an empty repository and find a sensible first step.
- **UI representation:** Center welcome with **Describe work**; right pane explains the first step. An owner-issued Getting started request opens in the center. At 600–900px, guidance follows the welcome inline.
- **End-to-end flow:** Empty welcome → describe work → answer only unresolved onboarding questions: one feature or several, implement now or define, hard constraints → receive one recommended next step. Default to one small Definition Only feature unless implementation was requested; implementation defaults to Lightweight unless tracking was explicitly requested. Relevant pack guidance leads to the existing pack preview/confirmation flow, not a mandatory setup wizard.
- **Capability boundary:** **Shipped** welcome, capture, request response, and pack operations. The mock illustrates the existing onboarding workflow; Canvas does not invent a request.
- **Addresses:** B1, M7; regressions 1 and 11.

### S2 — Capture a problem, idea, or issue reference

- **User job / trigger:** Retain something or start discussing it.
- **UI representation:** **New work**, field **What do you want to do?** Examples include a plain problem and `owner/repo#123`. Wide: explanation on the right. Compact: explanation beneath the field.
- **End-to-end flow:** Enter literal text → **Submit** saves and continues brainstorming, or **Save** retains it and starts nothing else → sending/delivery state → owner confirmation and canonical read-back → **Saved: NNN — title**, the owner’s note, and **Open saved work**. A matched existing item is named accurately. Cancel returns to Needs you and retains the same-tab draft.
- **Capability boundary:** **Shipped**. Preserve known-unsent versus uncertain-delivery handling; never automatically resend. Explain issue intake and report fetch failures without pretending the issue was imported. Disabled reasons retain the existing order: connection, unfinished import, pending request, unconfirmed capture, busy session.
- **Addresses:** B1, M7; regressions 1 and 6.

### S3 — Brainstorm, questions, assumptions, resolve/reopen

- **User job / trigger:** Understand what remains undecided before defining an item.
- **UI representation:** Item center shows full captured intent, **Recorded questions** with answered/unanswered counts, answers, and **Assumptions**. A separate current-request notice links to Needs you. Compact uses the same center sections, not an inspector drawer.
- **End-to-end flow:** Open 089 → inspect unanswered decisions and existing answers → enter a local proposed answer or clarification → copy a scoped brainstorm message, or use an owner-supported proposed send → refresh and read the owner’s recorded result. Unsent text is never displayed as an accepted answer. A resolved item explains that it was not necessarily built; **Copy reopen command** uses explicit `@dude brainstorm <slug>`. Define and Ship remain unavailable until reopening.
- **Capability boundary:** **Shipped** question count/source inspection; **New read** complete questions and assumptions; **Proposed send** refinement. Resolution remains **Chat-only**; no direct metadata editing.
- **Addresses:** M1, N2; regression 5.

### S4 — Define, checkpoints, and re-definition

- **User job / trigger:** Turn captured intent into a package, or deliberately revise an existing definition.
- **UI representation:** Center **Define** action with exact command; Package reading and reconciliation occupy the center. Current owner checkpoints use Needs you. Compact retains full-width forms and a direct return to the item.
- **End-to-end flow:** Inspect intent/questions → **Copy define command**, with immediate “Copied; run in chat, then Refresh.” There is no Send → Not sent detour. If new sending is declared and selected, show submission → acknowledgment → outcome/read-back. A normal guardrail checkpoint states **“This is a normal checkpoint, not an error.”** It offers accept/edit/reject/skip with their actual persistence consequences. Re-definition shows **kept / changed / dropped / new** by durable task identity; dropping non-open work requires the applicable confirmation, with history preserved.
- **Capability boundary:** **Shipped** responses to current owner-issued requests; **New read** Spec/Plan and reconciliation; **Proposed send** Define. Canvas never writes definition/task state itself. Ship-authorized owner guardrail decisions must be attributed as such, never labeled user acceptance.
- **Addresses:** M1, M6; regressions 4 and 5.

### S5 — Design loop and Review

- **User job / trigger:** Explore a direction, give feedback, approve an exact revision, or revisit a design-gap.
- **UI representation:** Item **Design** section shows canonical artifact/path, revision, `exploring` / `proposed` / `approved`, preserved variants, and sealed feedback history. `design-gap` appears as a blocker, not a fourth design status. Review uses full-Canvas focus at both widths.
- **End-to-end flow:** Item or request → Review exact canonical revision → restore saved markup if present → annotate, move/resize, target elements, add overall notes → Save markup or Send annotations → inspect receipt → review the revised artifact → approve that exact revision separately. A later design-gap explains the execution pause, returns the proposal to proposed, and requires reapproval. Variants/history are clearly read-only historical content.
- **Capability boundary:** **Shipped** Review, saved markup, restore, feedback, approval response, and sealed history; **New read** item-level design status/variant navigation. No new revision database or approval authority.
- **Addresses:** B1, M5; regressions 9 and 10.

### S6 — Ship and Work

- **User job / trigger:** Advance one target through its remaining lifecycle, or run a bounded amount of ready work.
- **UI representation:** Item center contains a compact execution summary: lane and authority, phase/task, last observed run outcome, stop cause, responsible owner, and supported next action. Wide right pane supplies source/dependency context; compact places it inline.
- **End-to-end flow:**
  - **Ship:** disclose `@dude ship <target>` → show the owner-returned ordered declared-prerequisite plan when applicable → identify requested/unrequested features and completed prerequisites skipped → obtain approval of that exact plan/order before anything starts → display per-feature outcomes and anything not started. Declining ends the request. No arbitrary multi-select Ship, inferred epic, or automatic release.
  - **Work:** disclose the supported Work command/budget → show source-backed outcomes → demonstrate cap reached, no ready work, blocker, review rejection, and terminal stop. “No ready work” is not a completion verdict. After a terminal stop, show **Run ended; task remains in progress** where true. Terminal resolution belongs to the owner; a new explicit Work/Ship request still needs fresh admission. Never show an ordinary Resume button for the old terminal run.
- **Capability boundary:** **New read** execution/plan evidence; **Proposed send** Ship/Work, otherwise Copy. Existing request responses are **Shipped** when the owner publishes the checkpoint. Tracked mode names **Beads as authority; tasks.md as mirror**, with no fallback or UI state editing.
- **Addresses:** M6, S14 authority gap; regression 4. Follows the current declared-prerequisite and terminal-admission rules in `docs/commands.md`.

### S7 — Flag, blockers, and review rejection

- **User job / trigger:** Explain a problem and understand who can move it forward.
- **UI representation:** Center **Report a problem** accepts plain text and includes the selected item/task in the disclosed command. Recorded blockers show reason, owner, evidence, and continuation. Compact keeps these in the same page.
- **End-to-end flow:** Describe concern → copy/send the scoped Flag request → owner classifies and routes it → refresh to inspect the outcome. Demonstrate `spec-gap`, `plan-gap`, `contract-mismatch`, `test-failure`, and `external-dependency` as readable reasons, not a taxonomy users must memorize. Review rejection shows actual findings → revision by the responsible owner → fresh verification → independent re-review. External dependency shows what is awaited; it becomes Needs you only if an actual current request exists.
- **Capability boundary:** **Shipped** recorded blocker inspection; **New read** fuller rejection/continuation evidence; **Proposed send** Flag. Flag grants no definition-write authority. Definition changes require their authorized path; do not promise automatic repair.
- **Addresses:** M6.

### S8 — Needs you

- **User job / trigger:** Make a decision, give permission, provide a fact, or review a design.
- **UI representation:** Center form order is **question → why your input is needed → what it unblocks → response → actions**. Technical identity stays in About/right context. All six classes remain: Getting started, Clarification, Scope choice, Design review, Permission, Host observation. Compact opens the response directly in the center.
- **End-to-end flow:** Select request → understand consequence → answer using its class-specific control → send once → Awaiting acknowledgment → Accepted → Applied **only as reported by the owner**. Show permission acknowledgment, decline, deferral, changed source, outside input, cancellation, unavailable, and uncertain-delivery branches. Eligible session requests offer **Save as idea**, explicitly neither answering the request nor granting permission. Defer requests deferral; it does not promise durable capture.
- **Capability boundary:** **Shipped**. Preserve request/revision binding and per-request drafts. A source change requires rereading; uncertain delivery never offers automatic replay.
- **Addresses:** B1, M4; regressions 7 and 8.

### S9 — Completion, closeout, and retrospective

- **User job / trigger:** Determine what finished and what remains to deliver or learn.
- **UI representation:** Center completion section separates task completion, verification evidence, independent review, feature close, and available delivery closeout facts. Right pane supplies exact sources. Compact shows the same sections sequentially.
- **End-to-end flow:** Open completed work → inspect attributed evidence and closed scope → inspect applicable branch/worktree observations, actual commit/PR/release links, optional unexecuted cleanup, and retained/proposed learning → open the existing retrospective if present. A partial-success invocation names closed work separately from its later stop.
- **Capability boundary:** **Shipped** task/activity inspection; **New read** closeout presentation and an existing `retrospective.md`. Do not infer passing verdicts from keywords or current repository state from old notes. No new closeout file, retrospective generator, cleanup action, or mandatory retrospective stage. If the closeout is unavailable to this read, say so.
- **Addresses:** M6; regression 5’s attribution/freshness concern.

### S10 — Team, memory, packs, import, and maintenance

- **User job / trigger:** Find capabilities, change installed tooling, retain knowledge, or maintain Dude.
- **UI representation:** Explicit catalog destinations with local search and relevant filters. Full entry/file content opens in the center; right context shows provenance and operations. Compact uses list → detail → Back.
- **End-to-end flow:**
  - **Packs:** Installed/Available → filter → details → file preview → explicit confirmation → result → Show in Installed.
  - **Sources/accounts/updates:** add/remove/read source; sign in for HTTPS pack-source reads; inspect update preview → confirm → result. Keep “also update installed packs” optional.
  - **Import 073:** enter one agent/skill source → inspect the declared operation → answer any exact permission in Needs you → return to written/uncertain-file receipt. Never silently retry uncertain writes.
  - **Memory:** find entry → inspect full text → enter requested change → disclose command containing its exact source and quoted context → Copy/proposed send. Keep unfinished text per selected entry in the tab.
- **Capability boundary:** **Shipped** management/import operations. **New read** specialist, skill, and memory browsing. **Proposed send** memory change; no direct memory/agent editor or invented assignment.
- **Addresses:** B1, M8; regressions 11–13.

### S11 — Appearance and fonts

- **User job / trigger:** Judge readability while changing the visual settings.
- **UI representation:** Center controls; sticky right preview with an actual-sized **work row, question/answer control, command, and prose paragraph**. At 600–900px, use an inline preview with a persistent **Preview** jump/return control; do not shrink a miniature application.
- **End-to-end flow:** Choose **Appearance source: Canvas theme / Follow GitHub app** → adjust applicable Theme, Mode, Fonts, Text size, Density → see the sample change immediately. Canvas themes remain Dude, Strata, Clearline; modes include light/dark/system/host tone. Host-follow retains full shipped colors/fonts behavior and explains inherited controls.
- **Capability boundary:** **Shipped** host-follow preference. Other choices are **Proposed action—local**. Start with **Theme fonts / System fonts**, independently of theme. Show requested UI/code faces and actual availability. Name an effective face only when it can be established; otherwise say **System fallback; exact face not reported**. Do not claim Inter, Segoe, or Cascadia rendered merely because they appear in a CSS stack. No downloads or font manager.
- **Addresses:** M9, N2. Forced colors remain authoritative; text size and density must not break reflow or focus visibility.

### S12 — Beside chat, narrow-panel use, and freshness

- **User job / trigger:** Move between Canvas and chat without losing context or wondering whether the screen updated.
- **UI representation:** Persistent Find, Needs-you count, capture, Refresh, connection, and read status. Wide keeps supporting panes; compact keeps the main item/request full-width with direct Back/Return controls.
- **End-to-end flow:** Copy a lifecycle command → run it in the active chat → return → ordinary Refresh → inspect the reread item and source status. Open Needs you directly → answer → return to the previous work position. Failed clipboard access exposes selectable command text. Failed reads retain labeled previous data without presenting it as fresh.
- **Capability boundary:** **Shipped** reread, finder, selection clearing, and existing interaction state; redesigned placement is proposed. Draft retention is same-tab only unless a shipped operation explicitly saves it.
- **Addresses:** B1, M2, M3; regressions 2 and 3.

### S13 — Workbench v2 comparison

- **User job / trigger:** Decide whether v2 contributes presentation ideas or requires a different product model.
- **UI representation:** A **mock-strip-only comparison**, absent from ordinary navigation. Wide center compares both routes; right pane explains consequences. Compact switches **Current Dude / v2 proposal** at the same example step.
- **End-to-end flow:** Follow one illustrative defect through intake, planning, execution handoff, and evidence:
  - **Current Dude:** capture or bounded fix → feature/package → phase/task; `depends-on:` remains a prerequisite relationship.
  - **v2:** bug → triage → linked feature/epic → execution/evidence.
  Local **Next example step** controls navigate the story; there are no disabled fake editing controls. Explain affected parent rollups directly: **Open under this proposal’s rule; one child blocked**.
- **Capability boundary:** **New read / mock-only proposed-model comparison**. No v2 editing or triage authority is shipped. Do not route “File a bug” silently into ordinary capture.
- **Addresses:** N1, N2.

### S14 — Occasional and expert capabilities

- **User job / trigger:** Understand a lane discrepancy, inspect changes, or perform less frequent diagnostics.
- **UI representation:** Contextual **Commands in chat** under execution/source details; general command documentation under About. Wide uses right context; compact uses its inline equivalent.
- **End-to-end flow:** Encounter a relevant question → see the exact Status, Beads mirror-sync, or Diff guidance → copy/run in chat → Refresh where applicable. Self-check, Lint, and A2A setup remain documented chat routes. Any resulting human permission/observation uses existing Needs-you classes.
- **Capability boundary:** **Chat-only** for these operations; retain **Shipped** maintenance controls and authority inspection. Defer a task-scoped Diff reader until its source and interaction are declared. No second change ledger, A2A dashboard, or disabled diagnostic buttons.
- **Addresses:** S14’s discoverability gap and M6’s authority concern.

## 4. Shipped-capability restoration map

| # | Regression | Clean placement and required outcome |
|---|---|---|
| 1 | Empty-repository welcome/capture | Workbench empty state → New work; Getting started when owner-issued. |
| 2 | Refresh and Reload packs | Persistent workspace Refresh; explicit Reload packs in Packs/Pack sources. Separate scopes. |
| 3 | Global finder and Clear | One persistent work finder; Clear resets lookup/selection to All while retaining requests and drafts. |
| 4 | Full task instruction, canonical unit, status filters | Item → Tasks in center. Full instruction and read-only canonical unit; All/Pending/In progress/Blocked/Done with counts. |
| 5 | Questions, dispositions, source freshness | Item questions section; attributed owner dispositions; exact source and per-source read status in context. |
| 6 | Identified capture read-back and Cancel | Capture result names canonical saved item and note; Cancel returns to Needs you, retaining text. Preserve capture-request/delivery/prepared states. |
| 7 | Save as idea | Eligible request action with literal intent preview, explicit capture, and canonical read-back; separate from Defer. |
| 8 | Full request receipts | Needs you → Request receipts. Preserve Checking source, Current request, Responding, Awaiting acknowledgment, Accepted, Applied, Permission acknowledged, Declined, Deferred, Stale context, Outside input received, Cancelled, Unavailable, and Delivery uncertain. |
| 9 | Item-to-Review and sealed history | Item → Design → Review current revision / sealed feedback history; direct return to originating item/request. |
| 10 | Complete Review tools | Full-Canvas Review: Save markup, restore recorded view, overall notes, element targeting, move/resize, geometry alternative, undo/redo, toolbar position/orientation. |
| 11 | Complete pack management | Packs → Installed/Available, source/use-case filters → file preview → confirmation → result → Show in Installed. |
| 12 | Sources, accounts, updates | Settings’ real forms and preview-confirm-result flows; account scope explicitly limited to supported pack-source reads. |
| 13 | Artifact Import 073 | Import entry in Specialists/Skills → source/operation → permission handoff → written/uncertain-file receipt → return to catalog. |

## 5. Recommended mock scenario pack

Use **seven scenarios**, each with a small step selector. Avoid separate global selectors for every error, lane, and request state.

| Scenario | Journey to demonstrate |
|---|---|
| **1. Empty / first run** | Welcome → three-question orientation → capture → identified saved item → optional first-pack choice. Includes unsent and uncertain capture branches. |
| **2. Thinking / definition** | Real 089 questions and assumptions → refinement → Define Copy/proposed-send comparison → guardrail checkpoint → illustrative package/re-definition reconciliation. Keep real source and illustrative continuation visibly separate. |
| **3. Active / busy workspace** | Declared-prerequisite Ship plan → approval → Work → cap/blocker/rejection/terminal outcomes; include a distinct tracked-authority case. Needs-you branches cover all six classes and full receipts. Design branch covers feedback → revised approval → design-gap → reapproval. |
| **4. Completed / closeout** | Task evidence → independent review → feature close → available delivery closeout → existing retrospective. Include resolved-without-implementation as a contrasting record. |
| **5. Maintenance** | Search Team/Memory → scoped memory-change draft; pack install/refresh/remove; source/account management; Import 073 permission/result; update preview/confirmation. |
| **6. Appearance / host** | Readable sample under every proposed theme/mode; font fallback, size/density, full host-follow, host-tone-only mode, forced colors, and narrow-panel navigation. |
| **7. Workbench v2 comparison** | One defect’s current-Dude and v2 routes, including triage consequences, prerequisite versus parentage, blocked-child rollup, and execution authority. |

For the next mock:

- Make paths clickable through their actual simulated transitions; no “dialog not included” messages.
- Label **repository snapshot**, **illustrative scenario**, and **v2 proposal** on every relevant pane, dialog, and Review focus view.
- Demonstrate every journey at **1440px and approximately 760px**, with 1280/900/600px and narrow reflow checks.
- Keep error branches attached to their journey, including source changes, uncertain delivery, unavailable reads, and import uncertainty.
- Before a new managed render, obtain explicit definition and establish its canonical design artifact. Preserve prior rounds and variants as history. This blueprint does not authorize another scratch mock or approve a revision.

## 6. Prioritized decisions still needed from the user

| Priority | Decision | Recommendation |
|---|---|---|
| **1 — Q7** | Is Copy acceptable for the first usable redesign, or must Define/Ship/Work send inside Canvas? | Restore shipped sends immediately. Use explicit Copy for other commands until the Canvas owner declares a bounded sending capability. Treat Copy as a transitional slice, not a retreat from 052’s action-layer goal. |
| **2 — Q10** | At 600–900px, drawer navigation or permanently docked navigation? | Drawer navigation with persistent Needs you/Refresh/capture/status and full-width center work. Compare the docked alternative without making it the default. |
| **3 — Q11** | Is v2 presentation inspiration, or a proposed new Epic/Bug/Triage product model? | Keep it comparison-only for 089’s initial slice. Adopting its model and editing authority requires an explicit scope decision. |
| **4 — Fonts** | Theme/System font pairs only, or named font families supplied with Canvas? | Start with Theme/System pairs and honest fallback reporting. Named supplied fonts materially expand assets, licensing, and verification scope. |

The three-pane direction, jade colors, neutral capture, and preservation of shipped capabilities do not need to be asked again.

**Next:** decide Q7 first; it determines whether the next mock demonstrates a Copy bridge or an owner-declared lifecycle send-and-result flow.