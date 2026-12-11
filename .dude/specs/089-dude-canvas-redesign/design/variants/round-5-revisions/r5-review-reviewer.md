# Reviewer independent UX audit of Round 5 (rev0), verbatim

Reviewer: Dude `Reviewer` agent (read-only), dispatched by coordinator on 2026-12-09. Subject: `F5/dude-canvas-r5.html` rev0 (SHA-256 `b0758735571bc963ee90be88030db7e2de6dec6489afd44bc74796185b56f66c`) and `F5/harness/src/`.

REJECT

Round 5 substantially improves the workspace, navigation, and discoverability of Dude's capabilities. It is not ready to show as the current candidate: snapshot coverage is overstated, illustrative execution contradicts recorded completion, and several restored workflows stop at success messages rather than usable results. The builder's 183/183 checks miss these semantic and continuation defects. **Prose quality:** labels are generally crisp, but intent attribution and completion summaries regress materially from Round 4.

**Evidence:** reviewed source, assembled HTML excerpts, supplied verification results, and 26 PNGs across all seven scenarios, including every requested narrow/dark/grayscale/forced-colors image. `H` = `F5/dude-canvas-r5.html`; `S` = `F5/harness/src/`; `P` = `F5/screenshots/`. Inspected HTML matches the corresponding source sections; the supplied SHA matches the builder report, but was not independently recomputed. No files changed or tests run.

## Directive and Round-4 resolution

| Requirement | Status | Evidence |
|---|---|---|
| Direct UI actions; no Copy-command crutch | **Partially resolved** | Direct buttons and collapsed Session prompt work structurally; success/read-back and uncertainty branches remain inconsistent. `S/r5-item.js:12-104`; F5-F6 below. |
| Inbox: Open, Blocking/Advisory, History | **Partially resolved** | Rename, grouping, and receipt vocabulary restored. Coverage honesty regressed. `S/r5-inbox.js:5-44`; F1. |
| Logical grouping; List/Board/Map; no ordinary Triage | **Resolved** | Five grouping options, tracked-only epics, explicit board scope, no redundant Captured/Tasks cells. `S/r5-work.js:5-129`; `P/s3-workbench-drawer-760.png`. |
| Six purposeful visual elements | **Partially resolved** | All six exist and remain distinguishable in grayscale/forced colors. State consistency and team connector need correction. `S/r5-diagrams.js:6-204`; F2, F5, F10. |
| B1 - preserve all 13 shipped capabilities | **Partially resolved** | Most entry points restored; history, management continuations, and some controls remain incomplete. Checklist below. |
| M1 - thinking/definition workspace | **Partially resolved** | Questions, assumptions, brainstorming, and reopen restored; intent formatting and checkpoint consequences need correction. `S/r5-item.js:106-120`; F3, F8. |
| M2 - center-pane workspace | **Resolved** | Substantive work now occupies the center; context moves inline at narrow widths. `P/s2-idea-089-questions-1440.png`, `P/n-item-089-280x450-dpr2.png`. |
| M3 - ordinary Refresh | **Resolved** | Persistent toolbar action, including 760px. `S/r5-core.js:305-322`; `P/s3-workbench-drawer-760.png`. |
| M4 - decision context and receipts | **Partially resolved** | Why/Unblocks precede controls; Save as idea and outcome history exist. Unknown coverage and uncertainty handling remain defective. `P/s3-inbox-item-receipt-1440.png`; F1, F6. |
| M5 - complete Review loop | **Partially resolved** | Direct manipulation and tools restored; sealed history is only text, and approval does not consistently update the workspace. F4-F5. |
| M6 - Ship, stops, blockers, closeout | **Partially resolved** | Ordered prerequisite approval, authority, stop explanations, Flag, and retrospective present. Execution/evidence contradictions and raw close summaries remain. `P/s3-ship-plan-1440.png`; F2, F5, F8. |
| M7 - first run and capture | **Resolved** | Empty welcome, three-question onboarding, neutral capture, named read-back, and Cancel-to-Inbox. `P/s1-welcome-dude-light-1440.png`, `P/s1-capture-saved-dude-light-1440.png`. |
| M8 - catalogs and management | **Partially resolved** | Search, filters, scoped memory drafts, and operation dialogs restored; several promised results are absent. F5, F7. |
| M9 - Appearance | **Resolved** | Readable actual-size preview, font choice, fallback disclosure, and narrow jump controls. `S/r5-settings.js:18-43`; `P/s6-appearance-dude-light-1440.png`. |
| N1 - v2 decision story | **Resolved** | Dedicated comparison with intake/planning/execution/evidence and explicit authority differences. `P/s7-compare-v2-1440.png`. |
| N2 - terminology | **Resolved** | "Resolved without implementation," "No tasks yet," and "Canvas theme / Follow GitHub app" replace ambiguous labels. |

### B1: all 13 capabilities

| # | Capability | Status / evidence |
|---|---|---|
| 1 | Empty welcome and capture entry | **Resolved** - welcome PNG. |
| 2 | Refresh and Reload packs | **Resolved** - `S/r5-events.js:18,61`. |
| 3 | Global finder and Clear selection | **Resolved** - `S/r5-events.js:14-17,111`. |
| 4 | Full task unit and status filters | **Partially resolved** - full 097 units restored; Flow ignores filters, F9. |
| 5 | Questions, dispositions, source freshness | **Resolved** - questions PNG; `S/r5-item.js:113-120,221-233`. |
| 6 | Named capture result; Cancel to Inbox | **Resolved** - capture PNG; `S/r5-events.js:45`. |
| 7 | Eligible Save as idea | **Resolved** - literal preview and named result, `S/r5-inbox.js:165-173`; uncertainty caveat F6. |
| 8 | Receipt outcome vocabulary | **Resolved** - all ten outcomes represented, `S/r5-inbox.js:5-18,150-163`. |
| 9 | Item-to-Review and sealed history | **Partially resolved** - entry works; historical feedback cannot be opened, F4. |
| 10 | Complete Review tools | **Partially resolved** - move/resize and menus restored; saved notes and uncertainty incomplete, F4/F6. |
| 11 | Pack preview/confirm/result/Installed | **Partially resolved** - transitions exist; "exact files" inventory incomplete, F7. |
| 12 | Sources, accounts, updates | **Partially resolved** - account/update paths present; added-source discovery is a dead end, F7. |
| 13 | Artifact Import 073 | **Partially resolved** - permission/write receipt present; destination does not show the imported artifact, F7. |

## Prioritized findings

### Blocker F1 - Snapshot absence is presented as confirmed Inbox emptiness

`coverage()` returns `confirmed` whenever the mock state is Healthy, regardless of scenario or whether a request feed exists. Consequently, repository snapshots show **Inbox 0**, **Nothing in Inbox**, and **0 open**. Partial coverage with an empty list also falls through to "Nothing is waiting on you."

- **Evidence:** `H:1163-1178`; `S/r5-inbox.js:25-29`; `P/s2-idea-089-questions-1440.png`, `P/s4-closeout-097-1440.png`, `P/s5-packs-1440.png`, `P/s6-appearance-dude-light-1440.png`.
- **Smallest fix:** make snapshot coverage unknown independently of connection health. Apply that result consistently to navigation, toolbar, footer, item context, and Inbox. Partial coverage must never produce an unconditional empty-state claim.

### Blocker F2 - Illustrative active tasks display their actual completed evidence

Scenario 3 overlays T002 as In progress but renders its real `work close ... settled to [x]` event immediately below it. The canonical-unit disclosure likewise retains the real completed glyph. This violates the explicit truth rule; a general "Illustrative" badge does not reconcile mutually exclusive facts.

- **Evidence:** state overlay `H:764`; evidence/canonical rendering `H:1763-1778`; `P/fc-item-097-forced-1440.png` shows the contradiction directly.
- **Smallest fix:** use a coherent illustrative cut: omit later close evidence from the active scenario and keep real completed evidence in Scenario 4. Clearly separate any optional historical comparison from current-state evidence.

### Major F3 - Guardrail choices misrepresent the existing checkpoint

The mock asks whether an already-adopted continuity guardrail applies, then describes Reject as creating an exception and Skip as postponing the decision while writing the spec. The actual definition checkpoint concerns **candidate rules**: Reject persists none and retains existing guardrails; Skip persists none and continues with bundle defaults.

- **Evidence:** `S/r5-core.js:439-443`; `S/r5-inbox.js:54-58`; `P/s2-guardrails-1440.png`; repository `src/skills/dude-feature-definition/SKILL.md:79`.
- **Smallest fix:** demonstrate a proposed candidate rule and reproduce the existing four consequences accurately. Do not invent a feature-exemption mechanism for accepted guardrails.

### Major F4 - "Sealed feedback history" remains a placeholder

The historical rows and preserved variants are plain text, with no route to inspect the recorded artifact/report. Save markup snapshots annotations and zoom but omits Overall notes. These do not restore the shipped review-history/recovery outcome.

- **Evidence:** `H:1793-1794`; `S/r5-events.js:99-100`; `P/s3-design-section-1440.png`, `P/s3-review-saved-menu-1440.png`. Shipped history includes the recorded image and report: repository `src/extensions/dude/frontend/review.jsx:108-130`.
- **Smallest fix:** provide one clickable, read-only historical submission with revision, image/markup, and report; make saved/restored markup include Overall notes. No new persistence system is needed for this mock.

### Major F5 - Successful actions do not consistently change what users read next

Three ordinary continuations contradict their own success messages:
- **Approve r4:** Design says Approved, but the timeline and Execution still derive Proposed/design approval required.
- **Continue 097:** the result says the run ended at its cap, while Execution still says "None; running."
- **Save memory update:** the draft is cleared and "reread ... shows the new wording" appears, but the displayed entry remains unchanged.

- **Evidence:** `S/r5-inbox.js:140`; `S/r5-core.js:87`; `S/r5-diagrams.js:71-83`; `S/r5-item.js:67-69,126-131`; `S/r5-events.js:68`; `S/r5-team.js:154-175`. Entry surfaces: `P/s3-design-section-1440.png`, `P/s3-work-active-timeline-1440.png`, `P/s5-memory-entry-1440.png`.
- **Smallest fix:** update the existing in-page fixture state and render all affected surfaces from it. For memory, show the owner-returned wording, or honestly stop at "request accepted," retaining the submitted change.

### Major F6 - Several actions ignore the selected delivery-uncertain branch

Ship-plan approval, Review annotation send, and Save as idea unconditionally manufacture successful outcomes even with `state=uncertain`. Other actions correctly stop at uncertainty, making the failure model inconsistent.

- **Evidence:** `S/r5-events.js:42,85,96`; entry PNGs `P/s3-ship-plan-1440.png`, `P/s3-review-resized-1440.png`, `P/s1-onboarding-dude-light-1440.png`.
- **Smallest fix:** route these existing handlers through the same bounded simulated uncertainty behavior: preserve input, show uncertainty, and do not claim approval, acceptance, or saved work. Request post-action verification captures; the supplied PNGs show entry states, not these outcomes.

### Major F7 - Management flows still contain misleading previews and dead-end results

- **Pack changes:** `packFiles()` reads only agent files and skill `SKILL.md` files, then labels that subset real. Installed instructions, prompts, and supporting files disappear from an allegedly exact replacement/deletion preview.
- **Add source:** success announces two newly found packs, but Available still renders unchanged `DATA.packs`.
- **Import:** "Show in Specialists" only navigates to the unchanged catalog; the reported imported file is never added or selected.

- **Evidence:** `H:2208-2216,2233-2243`; `S/r5-settings.js:50-54`; `S/r5-events.js:58,72-74`; `S/r5-team.js:16,90-100`. PNGs: `P/s5-packs-1440.png`, `P/s5-pack-dialog-1440.png`, `P/s5-maintenance-1440.png`, `P/s5-specialists-teammap-1440.png`.
- **Smallest fix:** use a complete bounded file-list fixture for the demonstrated operation; populate the two promised source results; make import's destination expose the reported artifact. Keep all simulated additions explicitly labeled.

### Major F8 - Round 4's human-facing prose treatment was discarded

"What you asked for" now escapes the entire ledger excerpt into one gray box, exposing ISO timestamps and literal `>` markers while mixing the user's words with Dude's notes. Closeout summarizes each event using its first sentence, foregrounding settlement hashes instead of tester/reviewer excerpts.

- **Evidence:** `H:1715-1720,1804-1805`; `P/s2-idea-089-dude-light-1440.png`, `P/s4-closeout-097-1440.png`. The previous treatments remain in `F4/dude-canvas-r4.html:1380-1455,1526-1549`.
- **Smallest fix:** restore those bounded presentation treatments: formatted quotations, readable dates, explicitly attributed notes, and verbatim completion excerpts before expandable raw events. Do not infer a verification verdict from matching words.

### Minor F9 - Task filters silently do nothing in Flow diagram

The filter computes a reduced checklist, but Flow receives the original unfiltered record. Selecting Done can therefore leave In progress and Open nodes visible without explanation.

- **Evidence:** `H:1755-1760`; `S/r5-work.js:168-182`; entry screenshot `P/fc-item-097-forced-1440.png`.
- **Smallest fix:** apply the filter to the diagram, or make these controls explicitly checklist-only. Avoid an enabled control with no visible effect.

### Minor F10 - Team map's fourth connector uses a different attachment convention

Confirmed: the Independent Review & Learning connector exits Dude's right side and enters the band from the left, while the other bands receive top-center arrows.

- **Evidence:** `S/r5-diagrams.js:127-134`; `H:2128`; `P/s5-specialists-teammap-1440.png`.
- **Smallest fix:** give these four parent-to-band edges consistent bottom-to-top anchors. No general graph-layout rewrite is warranted.

## Must fix before showing

1. Correct unknown/partial Inbox coverage and separate illustrative execution from real completion evidence.
2. Restore accurate guardrail consequences and Round 4's intent/completion prose.
3. Complete sealed-history inspection and make approval, Work-stop, and memory results agree with the workspace.
4. Honor uncertainty for every demonstrated send; finish the pack/source/import continuations.
5. Correct the inert Flow filters and fourth team connector, then obtain focused post-action verification.

## What Round 5 gets right - keep

- The center-first workspace and persistent toolbar solve Round 4's largest layout problem.
- Inbox follows a familiar approval-request pattern: question, reason, consequence, then controls.
- Prerequisites remain distinct from epic parentage; tracked authority and mirror status are explicit.
- Diagrams carry useful information without abandoning the restrained GHCapp visual language. Dark, grayscale, and forced-colors screenshots remain readable.
- Capture read-back, searchable catalogs, scoped memory drafts, actual-size Appearance, and the isolated v2 comparison are substantial improvements.
- The mock clearly distinguishes simulated actions from product sends; the underlying `session.send` extension premise is grounded in `needs-you.mjs:1508,1660`.

## Advisory reviser recommendation

Recommend a focused UX/interaction revision, not another visual redesign. Ask a verification specialist to check actual post-action content, not merely the presence of "Confirmed & read back," and bind the final HTML/source parity and screenshots to the resulting SHA. The coordinator should retain assignment and approval authority.
