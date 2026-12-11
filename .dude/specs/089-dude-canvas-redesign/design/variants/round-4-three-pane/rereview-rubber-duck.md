# Rubber Duck re-review of round-4 revision 1, verbatim

Reviewer: built-in rubber-duck agent, a fresh instance dispatched by the coordinator on 2026-12-09 after the reviser (Coder) produced revision 1 in response to `build-review-rubber-duck.md`. The first dispatch failed on a network error before the reviewer did any work, and the second produced this review. Subject: `dude-canvas-r4.html` revision 1 (SHA-256 3136aca8694583f2cf47229c0bf95468e2a39212e678f680cd00144e1c4d2497). Its two must-fix items, and the recommended Recent activity change, were applied in revision 2 (`v4-revision-2.md`), and the coordinator verified them in the rendered output.

## Verdict

**ESCALATE: revision 1 is not ready to show unchanged; M3 remains partially resolved on re-review.** M1 and M2 work in fresh reproductions of the requested flows. The prose is readable and the quoted content is intact, but the read-date and authorship labels remain inaccurate. The two factual corrections below must precede presentation; approval of the direction remains the user's decision.

## Finding status table

Line references are to the revision-1 HTML.

| Finding | Status | Fresh evidence |
|---|---|---|
| **M1: Cross-links and return focus** | **Resolved** | At 420, sequential Backlog -> reopen -> Board -> parent -> Needs you navigation closed the drawer and focused visible, non-inert destinations. Parent followed by Escape, Close, or backdrop returned to the original T002 row. Busy-day and v2 links also landed correctly. |
| **M2: Active answer across breakpoints** | **Resolved** | Typed at 1440, resized to 760, then back: the answer field retained focus, draft, and caret position 5. A subsequent resize to 420 preserved selection 3-7; dismissal returned to the request row. |
| **M3: Local read qualification** | **Partially resolved** | Backlog, both Board scopes, Situation, and completion notes now identify their reads locally. However, the displayed **Dec 9** conflicts with the mock's New York date convention. See lines 718-720 and 784-785. |
| **M4: Machine-first copy** | **Resolved** | Default activity rows omit settlement machinery. Completion excerpts matched their external source events. Request quotations and commentary retained their words; provenance formatting is qualified below. |
| **m1: Compact targets** | **Resolved** | Independent 16-state sample across both densities: 904 targets checked, zero undersized non-exempt targets, and zero spacing-test failures. |
| **m2: Narrow Review** | **Resolved** | At 420 and 280, Fit/Actual size and item/revision context were visible. Actual size produced the 1100px artwork at 100%, with internal scrolling and no page overflow. |
| **m3: Duplication** | **Resolved** | Captured started collapsed; expansion survived Team -> Workbench navigation. Next explained defining without repeating "Captured." |
| **Accent reporting** | **Resolved** | Fresh pixel samples reproduced saturated-accent maxima of **1.06% light / 1.10% dark**, separately from **8.66% selection fill**. This supports an explicit selection exception, not an unconditional pass against the original selection-inclusive 5% rule. Keep full-row selection. |

## Spot-checks you ran

- Viewed all ten required revision-1 screenshots, the user reference, two rev0 comparisons, and the revision-1 dark Details screenshot.
- Used Chromium/CDP with `Emulation.setDeviceMetricsOverride`; resize probes confirmed the page remained visible and actually changed layout.
- Compared all **104 descriptions** with the original intent read (`work-index.raw.json`). All **42 quote-containing descriptions** preserved quotations and surrounding commentary. **The entire visible section is not literally verbatim:** 17 provenance introductions are reformatted/rephrased; their original timestamps remain in `<time datetime>`.
- Checked **37 rendered completion-note instances covering 27 distinct events** against the external full-event read (`item-events-full.json`): zero excerpt/full-text mismatches; omission marks represented real gaps.
- Verified actual request -> Review -> return flows at 420 and 280. Both Back to request and Escape restored **Open review**.
- Found no page overflow or sampled anti-vibe violations across the 16-state geometry sample. Dark-feed contrast minimum was **5.28:1**; no runtime errors occurred.
- Both supplied HTML hashes remained unchanged. Browser runtime directories were removed. This was focused verification, not a complete harness or screen-reader certification.

## Regressions or new issues

### Blocker

None found.

### Major

- **Blocking: M3 read-date accuracy.** New qualifiers use Dec 9 while other displayed dates use New York time. The supplied later read times fall on **Dec 8 locally**, so these labels overstate freshness by one calendar day. Correct the display labels consistently.

### Minor

- **Blocking before presentation: Description authorship.** Line 1550 still says "written by you," contradicting the newly explicit "Dude's note" attribution. This wording predates revision 1, but the contradiction is now visible.
- **Non-blocking: Recent activity keyboard regression.** The default feed has **120 Tab stops**. Fresh traversal was `ra:0 -> rx:0 -> ra:1`; Arrow Down did not move between events. Lines 1747-1748 introduce the second stop per row. This is excessive navigation cost, not a focus trap.

## Open-item recommendations

1. **Read dates: yes, use Dec 8.** Keep Records on Dec 6. Change later task/log/activity read labels consistently, including hard-coded Activity and Design notes text. Preserve recorded event dates and original UTC provenance.
2. **Stored as wording:** replace "written by you" with **"your request and any brainstorm notes added by Dude."** Keep the existing section/file locator.
3. **Recent activity:** use a **single roving-focus entry point** for the list. Provide arrow navigation and keyboard access to both item navigation and disclosure; Tab should leave the composite. Do not merely remove the disclosure buttons from keyboard access.

## Must-fix-before-showing (smallest fixes)

1. Change `LATER_READ` and remaining hard-coded later-read display labels from **Dec 9** to **Dec 8**.
2. Replace the Description row's **"written by you"** with the mixed-authorship wording above.
