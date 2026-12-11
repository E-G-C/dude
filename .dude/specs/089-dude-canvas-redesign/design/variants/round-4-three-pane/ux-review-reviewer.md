REJECT

Round 4 is a promising visual direction, but it is not ready for approval as Dude’s everyday working interface. It makes browsing clearer while leaving several routine workflows incomplete and removing or stubbing capabilities already available in Canvas. Keep the restrained GHCapp-inspired shell; revise how people capture, decide, resume, review, and confirm outcomes within it. **Prose quality:** mostly direct and non-promotional, but important explanations are hidden, some action labels overpromise, and implementation terminology still competes with the user’s next action.

References below: **H** = `F4/dude-canvas-r4.html`; **FE** = `R/src/extensions/dude/frontend/`. Ratings concern UX coverage, not whether a standalone mock makes real backend calls. Earlier screenshots were used for layouts retained in revision 2, not their superseded date labels.

## Scenario coverage matrix

| Scenario | Rating | What Round 4 represents | Main UX gap |
|---|---|---|---|
| **S1 — First run** | **Missing or Regressed** | Three populated scenarios; one “Getting started” request asks implement versus define. `H:862–864,943–951` | No empty-repository experience, complete three-question orientation, or first-pack choice. Even today’s welcome-and-capture entry is absent. |
| **S2 — Capture** | **Partial** | One description field; Brainstorm, Save for later, Cancel; same-tab draft retention and disabled reasons. `H:1327–1347,2399–2405` | No issue-reference example or intake explanation, no identifiable saved-item result, and no request-side Save as idea. Cancel goes to Workbench rather than Needs you. |
| **S3 — Brainstorm and questions** | **Weak** | Captured intent excerpt, activity, and a proposed Define action. `H:1434–1473,1562–1604` | Cannot inspect answered versus unanswered questions or assumptions, continue refining an existing item, or understand resolve/reopen. For 089, the central decision material is missing. |
| **S4 — Define and checkpoints** | **Weak** | Exact Define command; Package contains tasks and spec/plan excerpts for 097 only. `H:1468–1473,1598–1604,1891–1903` | No guardrail accept/edit/reject/skip state, paused-definition continuation, re-definition comparison, or dropped-task reconciliation. |
| **S5 — Design loop** | **Partial** | Full-Canvas Review, annotations, return to request, separate exact-revision approval. `H:1683–1690,1827–1847` | No item-level exploring/proposed/approved state, canonical-versus-variant navigation, saved/sealed review history, or design-gap/reapproval journey. |
| **S6 — Ship and Work** | **Weak** | Lane label, recorded active task, task dependencies, proposed Start/Continue work. `H:749,1474–1486,1606–1622` | Ship is absent. No prerequisite-plan approval, run-stop explanation, iteration-cap outcome, terminal-resolution guidance, or representative tracked-authority scenario. |
| **S7 — Blockers and rejection** | **Weak** | One illustrative `spec-gap`, routed to Spec Lead. `H:799,1480–1482,1512` | No flag entry, reviewer-rejection/revision story, or distinction among `plan-gap`, `contract-mismatch`, `test-failure`, and `external-dependency`. Ownership is shown without a useful continuation. |
| **S8 — Needs you** | **Partial** | All six classes: Clarification, Scope choice, Design review, Permission, Host observation, Getting started; drafts, Defer, uncertainty. `H:1676–1726` | Why/unblocks are hidden in About. Save as idea is missing; the lifecycle stops at awaiting acknowledgment instead of demonstrating Accepted, Applied, and complete receipts. |
| **S9 — Completion** | **Partial** | Task totals, recorded journey dates, attributed completion-note excerpts and full-text disclosures. `H:1488–1492,1528–1549` | Cannot readily distinguish verification evidence, independent review, feature close, and delivery closeout. No branch/worktree/PR/optional-cleanup presentation or retrospective discovery. |
| **S10 — Team and maintenance** | **Partial** | Real specialist, skill, pack, and memory lists; descriptions; proposed memory-change command. `H:1298–1325,1729–1745` | No search/filter across the catalogs. Pack dialogs are stubs; imports disappear; sources, accounts, and updates are placeholder sections. |
| **S11 — Appearance** | **Partial** | Dude/Strata/Clearline, host colors/fonts, light/dark/system/host tone, size and density; changes apply live. `H:1355–1380,2019–2026,2567–2569` | Preview is too small to judge typography; lower controls scroll away from it. Fonts are preset preferences, not an independently demonstrated font choice; the actual fallback face is not identified. |
| **S12 — Beside chat** | **Weak** | Drawers, retained selections/drafts, read dates, stale banner, Copy fallback. `H:1065–1072,1456–1467,2292–2298`; `r4-f1-backlog-drawers-dude-light-760.png` | No ordinary Refresh control. Needs-you count and connection status disappear with navigation; switching from a detail drawer to another destination requires repeated dismissal/navigation. |
| **S13 — Workbench v2** | **Partial** | Separate labeled sample with epics/features/tasks/bugs, rollups, triage, evidence, and disabled editing. `H:1220–1265,1632–1665` | Honest separation, but limited ability to evaluate the proposed end-to-end model. File a bug switches into a different capture model; blocked children can appear under Open parents. |
| **S14 — Occasional capabilities** | **Partial** | A2A, lint, and self-check explicitly deferred; tracked lane named. `H:749,2005–2006` | Boundary is reasonable but poorly discoverable. No contextual guidance for status, Beads mirror sync, or diff when those would explain the current work. |

**Product-truth correction:** the research inventory’s “multi-feature Ship is draft” statement is too broad. Current `docs/commands.md:181–214,305–335` describes executing a target’s declared prerequisite plan, with exact-plan approval when it includes unrequested features. Ship still accepts **one target**; that does not authorize an arbitrary multi-select Ship UI or turn dependencies into epics.

**YAGNI disposition for S14:**

- **Canvas now:** retain shipped maintenance operations and show the actual execution authority. Contextual command-copy guidance for Status or Beads sync is sufficient where relevant.
- **Possible later slice:** a task-scoped Diff summary, if its source and supported interaction are declared. Do not invent a second change ledger.
- **Chat-only for now:** Self-check, Lint, and A2A setup/pairing/transport management. Their absence is not a blocker. Human permissions or observations arising from them can use existing Needs-you classes.

## Prioritized UX findings

### Blocker B1 — The redesign does not preserve the shipped working product

**Evidence:** request actions omit capture, request phases omit accepted/applied outcomes, Review omits saved/history workflows, and management sections are placeholders. `H:748,1703–1726,1827–1847,1355–1362,2398`. The exact regression list follows below.

**User impact:** S1, S2, S5, S8, S10, and S12 cannot be evaluated end to end. Approval would leave essential behavior to be rediscovered during implementation, contrary to the Canvas continuity guardrail.

**Constructive direction:** restore representative screens and transitions for existing capabilities before whole-redesign approval. They can remain simulations; they must show the real choices, consequences, pending states, results, and return paths. Where an existing control is deliberately replaced, demonstrate the equivalent user outcome rather than asserting “unchanged.”

### Major M1 — Captured work has a Define button, but no usable thinking workspace

**Evidence:** Details renders the `## Idea` excerpt, Next, Situation, completion notes, and Stored as; Package tells a captured item that it has no package. There is no questions or assumptions surface. `H:1434–1454,1468–1473,1562–1604`. Meanwhile, 089 contains 11 questions, including unanswered product decisions. `R/.dude/ideas/089-dude-canvas-redesign.md:60–94`.

The proposed action then opens a Send dialog whose result is “Not sent.” `H:1895–1903,2346–2348`.

**User impact:** S3 and S4 remain chat/file work. A user cannot decide whether to keep brainstorming, define, or reopen a resolved item from the information presented. This misses 052’s explicit direction that questions become answer controls and commands become task-specific actions.

**Constructive direction:** explore a Linear/GitHub issue-style work detail with captured intent, recorded questions and answers, assumptions, and contextual continuation. Keep **recorded unanswered questions separate from live Needs-you requests**; blank answer slots must not manufacture a waiting state.

Planning authority must settle Q7. If Copy is the accepted first slice, make the action clearly copy-oriented rather than leading through Send → Not sent. If session sending is required, obtain the Canvas owner’s capability declaration and mock the acknowledgment/result journey; do not imply it is already shipped.

### Major M2 — The shell gives supporting lists more room than the work itself

**Evidence:** at 1440px, selecting 097 leaves most of the center empty while the substantive detail is confined to the right pane; completion notes begin below the visible fold. `screenshots-rev2/r4-f1-details-dude-light-1440.png`. Needs-you answering has the same imbalance. `screenshots-rev1/r4-f3-response-dude-light-1440.png`.

At 760px, navigation, request count, connection status, and capture entry disappear behind a drawer. `screenshots-rev2/r4-f1-backlog-drawers-dude-light-760.png`; `H:1084–1111,1118–1127`.

**User impact:** S3–S9 suffer from narrow reading/editing space despite ample total width. In S12, routine movement between a request and its work item becomes a drawer-management exercise. Retaining state is good, but it does not remove navigation effort.

**Constructive direction:** compare a resizable Outlook-style list/reading pane or VS Code-style focused work surface against the current inspector-first arrangement. Keep the three-pane visual language, but let long-form work receive the main reading width. At narrow sizes, evaluate a compact persistent Needs-you entry/count and a direct return to the last work context. This does **not** require permanently docking a 240px navigator or deciding Q10 here.

### Major M3 — Ordinary Refresh has vanished precisely where chat fallback needs it

**Evidence:** Refresh is rendered only by stale/conflict banners. `H:1065–1072`. Neither the ordinary center header nor Layout menu supplies it. `H:1118–1127,1868–1882`. Today’s Canvas exposes Refresh routinely. `FE/app.jsx:1055–1060`.

**User impact:** S12’s basic loop—copy command, run it in chat, return and reread—has no obvious final action while the screen appears healthy. “Connected” does not establish that the displayed work reflects the command just completed.

**Constructive direction:** restore an always-available workspace reread action, with its current read state visible beside it. GitHub Desktop’s explicit refresh/fetch convention fits this bounded action. Keep connection status distinct from data freshness; no new synchronization machinery is needed.

### Major M4 — Needs you asks for an answer before explaining the decision

**Evidence:** Response contains the prompt and form; “Why you” and “What it unblocks” live in another tab. `H:1703–1726`. The screenshot shows a large answer box without that context. `r4-f3-response-dude-light-1440.png`.

All past requests are grouped under Sent. Available phases and transitions stop at awaiting acknowledgment or deferral. `H:748,1277–1293,2269–2287`. Save as idea is absent.

**User impact:** S8 users must change tabs to understand why a question matters, then reconstruct the answer context. They also cannot see the full distinction between delivery, acceptance, and application or retain eligible session intent without answering it.

**Constructive direction:** use an approval-request pattern: question, concise reason, consequence/unblocks, answer, action. Keep technical request/source identities in About. Restore eligible Save as idea, and show representative Sent → Accepted → Applied receipts with owner notes; also retain the existing changed-source, declined, cancelled, and uncertain outcomes. Deferral must remain a request, not a promise of durable storage.

### Major M5 — Review is a good viewer, but an incomplete review loop

**Evidence:** the full-window viewer and revision-bound approval are present. `H:1683–1690,1827–1847`. Its More menu contains zoom, Add a box, and About, but no Save markup, restore, overall notes, or history. `H:1884–1907`. Pointer handlers create new shapes but do not move or resize existing annotations. `H:2585–2615`.

The item view has no design-state or canonical/variant entry. `H:1562–1604`.

**User impact:** S5 users can make comments but cannot evaluate the daily sequence: reopen saved markup, compare preserved directions, send feedback, inspect the receipt, review the revised artifact, approve that revision, and understand a later design-gap reopening. Adjusting a misplaced shape requires coordinate editing instead of the shipped direct manipulation.

**Constructive direction:** keep full-Canvas focus and Back to request. Restore the existing review save/recovery/history capabilities and direct editing. Show canonical artifact, revision, design status, and preserved variants as distinct identities, following Figma’s separation of current content and version history. A design-gap example should explain why execution paused and what needs reapproval, without adding a revision database or new authority.

### Major M6 — Delivery is reduced to task state; stops and completion need interpretation

**Evidence:** Next branches principally on captured/in-progress/blocked/done state. In-progress offers Continue work; the illustrative blocker says “nothing here needs you.” `H:1468–1486`. Completion excerpts select the last two sentences mentioning tester or reviewer. `H:1528–1549`.

Current workflow distinguishes run stops, fresh admission after terminal outcomes, closeout facts, and optional retrospectives. `R/docs/workflow.md:128–186,424–518`; `R/docs/commands.md:938–958`.

**User impact:** S6, S7, and S9 cannot answer “Is Dude still running?”, “Why did it stop?”, “Who must act?”, or “What actually finished?” A task remaining In progress after a terminal stop must not look like ordinary continuation. A routed spec-gap also does not itself authorize definition changes.

**Constructive direction:** use a compact execution summary: recorded lane and authority, active task/phase, last run outcome, stop cause, responsible owner, and supported next action. Include representative iteration-cap, reviewer-rejection, external-dependency, and terminal-stop examples; expose a scoped Flag command without asking users to invent internal classifications.

Show Ship separately from budgeted Work. For declared prerequisites, show the actual ordered plan and its approval boundary, not inferred epic relationships. At completion, present source-backed verification/review facts and applicable branch/worktree/PR/optional-cleanup facts before raw logs. Link an existing retrospective when present; do not manufacture one or infer a passing verdict from keyword excerpts.

### Major M7 — First-run and capture have no convincing arrival or completion

**Evidence:** no zero-record scenario exists; onboarding demonstrates only one of the three questions. `H:862–864,943–951`. Saved displays a generic illustrative acknowledgment without identifying the saved item. `H:1339–1340`. Cancel returns to Workbench. `H:2405`.

**User impact:** S1 has no starting path. In S2, users cannot confidently distinguish an unsent local draft from a captured item or know where to resume it. “New idea” and “Your idea” also underrepresent problems and issue references, despite 089’s inherited neutral-capture requirement.

**Constructive direction:** restore the empty-state invitation and demonstrate the existing small onboarding interview, followed by one recommended next step and relevant pack guidance. Avoid a new mandatory setup wizard. Keep one free-text capture field, with examples covering a problem and GitHub issue reference; explain the actual Submit/Save meanings. After read-back, identify and offer the saved item. Keep same-tab draft retention explicit rather than implying restart persistence.

### Major M8 — Team is becoming a catalog at the expense of management

**Evidence:** all entries are rendered as unfiltered lists. `H:1315–1325`. Pack actions only report that their dialog is not included; other management settings are placeholders. `H:1355–1362,2398`; `r4-f4-specialists-dude-light-1440.png`, `r4-f4-packs-dude-light-1440.png`.

Memory’s “change this” command includes only the typed text, not the selected entry; selecting another Team entry clears that text. `H:1742–1745,2334,2550`.

**User impact:** S10 requires scrolling through 19 specialists, 38 skills, 20 packs, or 69 memory entries. Existing install/import/update jobs become dead ends. A request such as “make this optional” loses the referent promised by “change this.”

**Constructive direction:** follow VS Code Extensions: local search, Installed/Available and relevant source/use-case filters, clear details, and existing preview-confirm-result operations. Restore import and maintenance navigation. Include the selected memory entry’s identity/context in the disclosed command and preserve or explicitly discard unfinished change text. This does not require universal search or direct agent/memory editing.

### Major M9 — Appearance changes live, but the user cannot judge the work comfortably

**Evidence:** settings apply immediately. `H:2019–2026,2567–2569`. However, previews are fixed miniature shells, while mode, size, and density sit progressively farther down the settings page. `H:1349–1380`; `r4-f6-appearance-dude-light-1440.png`.

**User impact:** S11 users see changing settings chrome, but not a legible representative work item while adjusting typography and density. Theme descriptions consume more space than the preview; an informational High contrast section precedes the requested choices.

**Constructive direction:** use the unused wide inspector area for a readable live sample containing a work row, question, command, and body text. At narrow widths, provide a compact preview that stays accessible while configuring. Show the effective font/fallback. Planning should decide whether independent font selection belongs in scope; do not add a font manager merely to satisfy the word “fonts.”

### Minor N1 — The v2 comparison needs a decision story, not more disabled fields

**Evidence:** the sample honestly explains different rollups and authority. `H:1220,1632–1665`. File a bug opens ordinary capture and says nothing is filed as a bug. `H:1336,2344`. The screenshot visibly places a blocked task under an Open feature. `r4-f2-backlog-dude-light-1440.png`.

**User impact:** S13 users can inspect the hierarchy but cannot easily judge its triage-to-delivery consequences against Dude’s existing model.

**Constructive direction:** keep the sample separate and read-only. Add a short, clearly illustrative sequence showing proposed triage, linked feature, execution handoff, and evidence, alongside the equivalent current-Dude route. Explain the blocked-child rollup at the affected parent. Keep Triage’s unavailable product model out of ordinary navigation unless the user chooses to explore that proposal. Adopting epics, editable tracked fields, or new triage authority belongs to planning.

### Minor N2 — Several labels hide distinctions the design otherwise handles carefully

**Evidence:** Closed names resolved, package-less ideas; captured rows have blank task progress; “Dude theme” selects a source that then contains another “Dude” theme choice. `H:738,1158–1165,1484–1485,1368–1371`.

**User impact:** S3, S11, and S13 require unnecessary interpretation. The clarification that resolved does not mean built appears only after opening details.

**Constructive direction:** test explicit labels such as “Resolved without implementation,” “No tasks yet,” and “Canvas theme / Follow GitHub app.” Scope “sending is proposed” specifically to lifecycle commands: capture and request responses are already shipped sends.

## Shipped-capability regressions

These are **omissions or stubs in the proposed replacement**, not claims that production files were changed.

| Shipped capability | Round 4 treatment | Source evidence |
|---|---|---|
| Empty-repository welcome and direct capture entry | No corresponding scenario or welcome state | `FE/app.jsx:309–337` → `H:943–951,1143–1181` |
| Ordinary workspace Refresh; Settings Reload packs | Refresh only in exceptional banners; no catalog reload | `FE/app.jsx:1055–1060` → `H:1065–1072,1315–1325` |
| Global work lookup and explicit Clear selection | Local Backlog filter remains; Clear filter does not clear selection | `FE/app.jsx:185–199` → `H:1143–1152,2338` |
| Full current-task instruction and read-only canonical task unit; status filters with counts | Titles, states, dependencies, and notes remain, but full instruction and filters disappear | `FE/app.jsx:114–154,428–439,467–483` → `H:1606–1622` |
| Open-question count, recorded owner dispositions, detailed source identity/freshness | Intent and read dates remain; these inspection capabilities do not | `FE/app.jsx:518–545` → `H:1506–1517,1555–1568` |
| Capture result naming the canonical saved item and owner note; Cancel to Needs you | Generic Saved example; Cancel to Workbench | `FE/needs-you.jsx:167–174`; `FE/app.jsx:1107` → `H:1340,2405` |
| Save as idea for eligible unfiled/session requests | Missing—not replaced by Defer | `FE/needs-you.jsx:397–424` → `H:1703–1721` |
| Complete request receipts and outcome vocabulary | Sent list exists, but Accepted, Applied, permission acknowledgment, changed-source, outside-input, cancelled, and unavailable outcomes are not represented | `FE/needs-you.jsx:33–40,493–501` → `H:748,1277–1293` |
| Direct item-to-Review entry and sealed feedback history | Generic request navigation remains; dedicated Review/history entries disappear | `FE/app.jsx:301–307,546–550`; `FE/review.jsx:108–125` → `H:1494–1504,1562–1604` |
| Review Save markup, restore recorded view, overall notes, element targeting, and direct annotation move/resize | Omitted; geometry fields survive. Tool reposition/orientation controls also disappear | `FE/review.jsx:599,643–695,740–815` → `H:1818–1847,1884–1890,2585–2615` |
| Pack Installed/Available views, source/use-case filters, file preview, confirmation, result, Show in Installed | Combined list; operation dialogs acknowledged as stubs | `FE/settings.jsx:1235–1278,660`; `D/canvas-inventory.md §6` → `H:1315–1325,1733–1740,2398` |
| Pack-source add/remove/reload, GitHub sign-in, About/update preview-confirm flow | Explicit placeholder sections, not silently retained functionality | `FE/pack-sources.jsx:379–500`; `FE/accounts.jsx:144`; `FE/about.jsx:174–226` → `H:1355–1362` |
| External agent/skill import, permission handoff, and written/uncertain-file receipt | No import entry or flow; only an “import pending” blocking message remains | `FE/artifact-import.jsx:138–189` → `H:1327–1332,1315–1325` |

The grouped Backlog still exposes all records; it should not be described as losing discovery altogether. Likewise, mock-only persistence and absent network execution are not, by themselves, regressions. The missing user-facing paths above are the problem.

## What Round 4 gets right — keep

- Flat rows, restrained color, system typography, and dividers fit the supplied GHCapp reference better than another dashboard/card redesign.
- Real records, lifecycle numbers, durable task keys, and exact-path identity avoid invented hierarchy and priority.
- Current Dude and Workbench v2 remain visibly separate; editing tracked work is not falsely granted.
- Unknown request coverage is distinguished from an empty inbox.
- All six request classes have purpose-specific controls; permission consequences and revision-bound approval remain explicit.
- Review receives the available width and has a clear return path.
- Copy fallback, source attribution, per-request drafts, and retained work context are useful foundations.
- Appearance genuinely changes live; preserve that while improving its preview.

## Advisory recommendation to @dude

Route this back through planning for a **focused interaction revision**, not another visual reskin. Resolve the first-slice scope and Q7, Q10, and Q11 with the Canvas implementation owner; preserve shipped capabilities regardless of the eventual layout choice.

A UX/interaction specialist is a suitable reviser. After revision, request a verification specialist to walk the agreed scenarios at approximately 760px and 1440px, especially capture-to-resume, questions-to-definition, Ship-to-stop/closeout, and feedback-to-revised approval. Preserve the explored variants and establish the canonical design package before seeking exact-revision approval; do not start UI implementation from this verdict.