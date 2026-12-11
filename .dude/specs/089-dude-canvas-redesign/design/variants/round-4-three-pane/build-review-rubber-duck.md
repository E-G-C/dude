# Rubber Duck independent review of the round-4 build (rev0), verbatim

Reviewer: built-in rubber-duck agent, dispatched by the coordinator on 2026-12-09 after the builder delivered round 4. Subject: `dude-canvas-r4.html` rev0 (SHA-256 a94a7bb4c469b2f196658d95125b73874995cd3cbf79b50031f198b95099a8d0), with the brief `round-4-plan-r2.md`, the critique `plan-critique-rubber-duck.md`, the research `research-vibe-coded-ui.md`, and the builder's report.

## 1. Verdict

Round 4 convincingly follows GHCapp's pane structure, typography, and restrained chrome while keeping round 3's jade recognizable. It is a strong candidate direction, but **not ready to show unchanged as an interactive mock, and not approval-ready: REJECT**. The principal failures are compact-panel navigation, focus transitions, and incomplete read-time qualifications. Prose is mostly direct, but activity and completion notes still make readers decipher execution logs.

## 2. Independent spot checks

I reviewed the required screenshots and references and probed the exact supplied HTML; its SHA-256 remains unchanged. These are independent spot checks, not certification of the builder's entire suite. All review browser profiles were removed.

| Builder claim | Result | Observed evidence |
|---|---|---|
| All 104 records and 443 tasks are keyboard-reachable | **Pass** | Browser key-event traversal reached **895 rows**, including all records/tasks and three distinct 089 identities. CDP Home/End reached the boundaries; arrows opened no Inspector. |
| Task data matches the source | **Pass** | Compared all **87 packages / 443 tasks** against the supplied task data using exact package paths: **zero key, state, title, or count differences**. |
| Filter "097" reveals collapsed Completed and survives Inspector dismissal | **Pass** | "Showing 1 match"; Completed expanded to "1 of 87." Enter opened Details; Escape restored the originating row with the filter intact. |
| Review returns focus at 420px | **Pass** | Review made the shell inert; Escape returned to **Open review** inside the request drawer. |
| Drawer clamps at 360px | **Pass** | Inspector width **320px**, leaving 40px outside; zero page overflow. |
| First screens work at 280x450 | **Pass** | Four complete work rows and the filter were visible. Inspector identity, description start, and Next sentence fit; Next ended approximately **431px** into the Canvas. |
| Separators and no-drag resizing work | **Pass** | Named separators exposed current/min/max values. Home reached 220px; End preserved a 480px center. Pointer drag added exactly 60px. All six width presets were available and worked. |
| No gradients, glass, uppercase transforms, tracking, or row/pane shadows | **Pass, sampled** | Zero violations across eight representative flow states. |
| App-light contrast reaches the reported minimum | **Pass, sampled** | Selected "Awaiting triage": **4.526:1**, matching rounded 4.53. Sampled muted text on selection: **4.737:1**. |
| Accent remains below 5% | **Qualified** | Across six sampled light/dark states, saturated accent stayed below **0.81%**; selected-row fill reached **8.65%**, corroborating the disclosed exception. |
| Targets are always at least 24px | **Fails the brief in Compact density** | Backlog, Board, and Triage buttons measured **20px high**. This is a literal brief failure, not by itself a complete WCAG target-spacing assessment. |
| Inspector navigation/focus always works | **Fail** | Compact cross-links left their destination behind an inert center; nested parent navigation could return focus to `body`. |
| Responsive transitions retain usable focus | **Fail** | Resizing a focused Response from 1440 to 760 hid the form and moved focus to `body`. The draft survived. |
| Q-A geometry is accurate | **Pass** | At 900: center 900->659px, rows remain 385px total. At 760: center 760->519px, rows stack and grow 385->570px, approximately **48%**. |

No console errors occurred during these probes.

## 3. Findings

### Blocker

No Blocker-severity flaw found in the visual direction or separation of the two work models.

### Major (blocking approval)

**M1. Inspector cross-links fail at the widths Canvas normally occupies.**

At 420px, selecting **Appears in -> Backlog**, **Board**, or the equivalent v2 links changes the center behind the Inspector but leaves the modal drawer open. The center remains inert and focus falls to `body`. Separately, opening a task's parent and dismissing Details also loses focus because its remembered opener no longer exists.

**Impact:** Navigation appears ineffective, and keyboard users lose their place.

**Fix:** Close the drawer before focusing an external destination. Preserve the original list-row return target through navigation inside the Inspector; validate that target and fall back to the Workbench heading when absent. Add these transitions to the existing harness.

Evidence: cross-link handlers, rev0 lines 2164-2175; return handling, rev0 lines 2033-2049.

**M2. Crossing the drawer breakpoint abandons an active response.**

Reproduction: focus **Your answer** at 1440px, type, then resize to 760px. Details disappears and focus becomes `body`; reopening Details recovers the draft.

**Impact:** Maximizing/restoring the host interrupts the primary response workflow without a meaningful focus destination.

**Fix:** Carry the focused Inspector into its drawer, preserving the field and caret, or deliberately focus the visible **Open details** control. Never silently leave focus on `body`. Test both resize directions with an active draft.

Evidence: render focus restoration, rev0 lines 1978-1985.

**M3. Later-read facts lack their local read-time qualification.**

Backlog/Board task facts and Details completion notes use the December 9 reads, but these surfaces do not identify that read locally. The persistent footer says **Records read Dec 6**, while Details' visible description attribution also says December 6. Activity and Package provide later-read labels, but users should not need another tab to discover the mixed snapshot.

**Impact:** Correct event dates can still appear to belong to the wrong snapshot.

**Fix:** Distinguish inventory and task read dates near the list/Board scope, and identify the December 9 source read beside completion notes. Keep event dates separate from read dates.

Evidence: `screenshots/r4-f1-details-dude-light-1440.png`; Situation and completion-note rendering, rev0 lines 1424-1447.

**M4. Machine-first copy undermines the otherwise human-readable interface.**

The default Recent activity pane exposes strings such as:

> ended/task-settled, no-change, final attempt 303887e7342f

Completion notes repeat this settlement boilerplate before reaching useful information. "What you asked for" also begins with raw ISO timestamps and mixes quoted user words with coordinator commentary.

**Impact:** The chrome is calm, but understanding the work still requires reading internal machinery. This fails the research's plain-language goal; removing terminal styling did not remove the reading burden.

**Fix:** Lead activity with event, task/item, and recorded time. Put raw extracts behind expansion. For completion notes, choose useful **verbatim, explicitly labelled excerpts** from the available full text; retain raw text and attribution without manufacturing verification results. Format timestamps as provenance and distinguish user quotation from commentary.

Evidence: `screenshots/r4-f1-backlog-dude-light-1440.png`, `screenshots/r4-f1-task-dude-light-1440.png`.

### Minor (non-blocking)

**m1. Compact density escapes the reported target-size coverage.** Segmented buttons become 20px high because their minimum subtracts 4px from the 24px control token. Clamp actionable targets to at least 24px and run both densities through the existing checks. Evidence: button sizing, rev0 line 160.

**m2. Narrow Review fits the image but makes it unreadable by default.** At 420px the artwork scale is 0.313; at 280px it is 0.186, making nominal 14px artifact text effectively 4.4px and 2.6px. Actual size exists, but is hidden under More; item/revision context also disappears from the narrow header. Expose the existing Fit/Actual size choice and retain compact item/revision context. Evidence: `screenshots/r4-f3-review-dude-light-420.png`.

**m3. Process duplication remains, although the card-based tells are gone.** The default Navigator repeats all 11 Captured records already visible in the Workbench, often with less readable, truncated titles. Captured state is also restated in the Inspector's Next sentence. This follows the brief, so it is partly a brief refinement rather than builder noncompliance. Start Captured collapsed, preserve the user's expansion choice, and let Next explain the action rather than repeat the stage.

## 4. Must fix before showing

The short subset that visibly breaks or misqualifies the demonstration:

1. Repair compact Inspector cross-links and their return-focus targets.
2. Give breakpoint transitions an explicit, usable focus destination.
3. Show the correct local read scope beside later-read task facts and completion notes.

The raw-log copy remains an approval issue, but it does not prevent an honestly labelled direction discussion.

## 5. What works and must be kept

- **GHCapp fidelity is genuine:** tinted navigation, 35px rows, 54px headers, system typography, quiet icons, flat selection, and thin pane boundaries. A 400px details Inspector instead of GHCapp's larger app host is a justified adaptation.
- **Round 3's colors remain recognizable.** The lighter, less saturated dark treatment improves restraint without abandoning jade.
- **The model correction holds:** real/Busy-day work uses feature -> phase -> task; no inferred Epic parentage. The v2 sample is visibly a different proposal, including its different rollup and disabled editing.
- **Important context is restored:** What you asked for, task-parent links, Stored as, recorded completion notes, excerpt labels, and full-text access where available. Completion milestones do not use `lastEvent`.
- **Discovery is substantially stronger:** the complete filter, exact identities, keyboard tree, explicit Board scope, honest 443-task empty state, and truthful real Triage explanation.
- **The main visual tells are absent:** centered islands, nested floating cards, work-card grids, monogram avatars, decorative progress journeys, stripes, and terminal prompts. Team and Appearance benefit particularly from plain rows. The remaining tells concern repetition and machine-first content.

**Accent recommendation:** Keep full-row selection. Treat its low-chroma fill as a separately reported neutral selection surface, with an explicit exception to the accent budget. Do not weaken selection or add a decorative stripe to satisfy pixel arithmetic. **As currently written, however, the brief includes selection, so the 5% rule is not an unconditional pass.**

**Q-A recommendation:** Drawers below 900px are supported by the evidence. Docking from 900px is a defensible *option*, not yet a universal default: in the v2 Backlog, docking at 900 also removes **Owner and Priority**, not merely Last recorded. Keep the drawers baseline until the user chooses the tradeoff.

## 6. Questions only the user can answer

1. At approximately 900px, is persistent navigation worth losing work columns, including Owner and Priority in the v2 proposal?
2. Should Workbench v2 remain presentation inspiration, or should its different epic/bug/triage/editing model be explored as a future product change?
