# Dude Canvas round 4, revision 1: response to the independent review

I accepted all seven findings (M1-M4, m1-m3) and the accent-reporting recommendation after reproducing each one on rev0; none is challenged. Two reached further than reported. M1 also lost focus in the docked layout. m1 also hid 93 WCAG 2.5.8 failures in Compact density, which the builder's matrix never ran. The builder's full harness, extended with 118 new checks in four sections, passes on the revised file with 0 console errors across the whole session. The result goes to the coordinator for independent re-review; I have not approved it.

## Files

| File | SHA-256 | Size |
|---|---|---|
| `F4/dude-canvas-r4-rev0.html` (rev0 copy, read-only) | `a94a7bb4c469b2f196658d95125b73874995cd3cbf79b50031f198b95099a8d0` | 671,884 bytes |
| `F4/dude-canvas-r4.html` (revision 1) | `3136aca8694583f2cf47229c0bf95468e2a39212e678f680cd00144e1c4d2497` | 686,772 bytes, 2,693 lines |

The CSP meta tag and the embedded data block (418,842 bytes) are byte-identical to rev0. A scan of both files outside the data block finds no `fetch`, XHR, WebSocket, EventSource, `sendBeacon`, storage API, cookie access, `eval`, `new Function`, `@import`, `@font-face`, or remote URL.

Results in `F4/harness/`: `verify-results.json` (revision 1), `verify-results-rev0.json` (rev0, fresh run with the same final harness), and `verify-results-rev0-builder.json` (the builder's original results, preserved unchanged).

## Findings

Line numbers refer to the revised `dude-canvas-r4.html`.

### M1. Compact cross-links and return focus: accepted

Evidence (rev0): at 420 and 760, all 32 cross-link and dismissal checks failed as the review described. The Details drawer stayed open, the work surface stayed inert, and focus ended on `body`. Parent-then-dismiss failed because `select()` replaced the remembered row with the `t-parent` link, and `closeDrawer()` checked for the opener before the render that removed it. A docked variant also failed: at 1440, clicking "Part of 097" dropped focus to `body`, and Escape then went to the heading instead of the task row.

Changes:
- Focus targets are now a candidate list checked after each render. The first one that exists, is enabled and visible, and is outside inert content wins. Otherwise focus goes to the open dialog, Review, the open drawer, or the work surface heading (`afterRender`, `focusKey`, `focusableKey`, `fallbackFocus`, lines 2135-2157). A guard at the end of `render()` applies that fallback whenever a render drops focus that was inside Canvas onto `body` (lines 2093-2095).
- `closeDrawer()` returns to the drawer's opener, then the remembered list row, then the heading (line 2177).
- `select()` takes a `keepReturn` flag. Parent, child, dependency, breadcrumb, and same-number links inside the Inspector keep the original row as the return target and move focus to the new heading (lines 2194-2202). A request's link to its work item switches to the Workbench, reveals the item, and makes its Backlog row the return target (`sel-item`, line 2313).
- `show-in` and `v2-show` close a Details drawer first, then focus the destination (lines 2203-2214, 2339-2365). Destinations: the item's or task's Backlog row; the task's Board card, or the item's first card in column order (`boardCardFor`); the first waiting request in Needs you, or the Needs you heading when requests can't be confirmed; and for v2, the Backlog row, Board card, or Triage row. The task's Board link now carries `data-task` (line 1613).
- The docked Escape path uses the same existence check (line 2483). `applyStep` records the return row that a user's click would have recorded for flow 1's task step and flows 2, 3, and 4 (lines 2597-2618).

The Inspector has no Back control; its parent links and v2 breadcrumbs are the in-Inspector navigation, and both are covered.

Verification: `crosslinks` 62/62 (rev0: 27/62). At both 420 and 760 the section checks 097's Backlog, Board, and Needs you links; T002's Backlog and Board links; busy-day 089's Needs you link (lands on `rq:fact`); the v2 Backlog, Board, and Triage links; a parent link followed by Escape, Close, and the backdrop; a v2 breadcrumb followed by Escape; a parent link followed by a Backlog link; request, then item, then Escape; and a missing return target falling back to the heading. Regressions run at 1440 docked and at 760 with docked navigation. Each landing check asserts that the drawer is closed, the work surface is not inert, focus is on the expected element, the focused element is visible and unobscured, and focus is not on `body`.

### M2. Breakpoint transitions: accepted (the preferred option)

Evidence (rev0): after typing in Your answer at 1440 and resizing to 760, the Inspector disappeared and focus was on `body` within 50 ms; the draft survived only in state. The same loss happened in the Navigator, in Review's comments panel at its own 900px breakpoint, in an open Layout options menu, and on docked-only controls.

Changes: `carryAcrossBreakpoint` (lines 2097-2116), called from `render()` before the rebuild (line 2055).
- When the layout mode changes while focus is in the docked Inspector with something selected, the Inspector opens as its drawer.
- Going wide, a Details drawer returns to the docked pane, reopening it if the user had hidden it. The Navigator behaves the same way.
- Below 900, Review's comments panel moves into its drawer.
- `render()`'s existing focus restore then lands on the same control with the same caret or selection range.
- An open menu closes and returns focus to its button. A control with no counterpart in the new layout (a divider, a Recent activity row) hands focus to the heading through the guard above.
- On dismissal, a drawer opened this way returns focus to the remembered list row.

Verification: `transitions` 18/18 (rev0: 3/18).
- 1440 -> 760 -> 1440 with the caret at position 5.
- 760 -> 1440 -> 420 with characters 3-7 selected.
- Escape from the carried drawer lands on `rq:fact`; a hidden docked Inspector reopens.
- Navigator and Review comment field in both directions.
- Divider, Recent activity row, and Hide details land on visible controls.
- Layout options menu, and the docked-navigation alternative.

Each resize check also records `document.visibilityState` as `visible` (see Lessons).

### M3. Local read scope: accepted, with two coupled corrections

Changes:
- "Records read Dec 6 · tasks read Dec 9" now appears, in the quiet `.fcount` style used by Team's read label, beside the Backlog count and beside the Board scope control (`READS_LINE`, lines 781-785; 1144; 1178).
- "From the item's log, read Dec 9" sits beside Recorded completion notes for items and tasks, only where log text was read (`notesTitle`, line 1528; 1561; 1616).
- Situation: "Dates recorded in the item's log, read Dec 9" under the journey, and "Task states read Dec 9" under the task counts (lines 1500-1503). Event dates stay in their own "recorded <date>" lines.
- The footer is unchanged: "Records read Dec 6, 9:09 PM", with nothing about tasks.
- Coupled correction 1: rev0 labelled facts from `milestones.json` "parsed Dec 8" (Activity fallback text, Design notes B). The full-events file, written to disk in the same second, was labelled "read Dec 9", and your brief states milestones were read 2026-12-09. Both places now say Dec 9 (lines 1573, 1980).
- Coupled correction 2: the Package tab's "read 12/09" now reads "read Dec 9" (line 1598). Its `.hn` label had no style, because the selector matched only `.isec-h`; it now uses the muted style (line 357).

Verification: the six M3 checks in `copy` pass on revision 1 and fail on rev0.

### M4. Machine-first copy: accepted, with two stated limits

Recent activity (`recentHtml`, lines 1743-1748; styles, lines 433-436): each row reads label, task key, item, and recorded time, for example "Task settled T003 · 097 Raise the Node.js minimum to 24" over "recorded Nov 30, 2:50 PM". The recorded extract sits behind "Show recorded text" and is attributed "First sentence of the work close event, recorded by Dude". The disclosure uses the secondary text tone because it repeats on 60 rows, so it adds no accent.

Recorded completion notes (`sentencesOf`, `noteExcerpt`, `completionNotes`, lines 1513-1541):
- The header reads "Task settled T003 · recorded Nov 30, 2:50 PM by Dude".
- "Excerpt:" is verbatim: the last two recorded sentences that name the tester or the reviewer, in recorded order, with "…" only where sentences were skipped. A note without such sentences shows its first sentence after the settlement line. For 097 T003: "The tester ran read-only Node 24 acceptance equivalent to the five ci.yml validate checks in an outside copy of the reviewed tree with local history and tags (Node v24.22.3, Darwin arm64). … Tester 7/7; the reviewer accepted with no findings."
- "Show full text" keeps the raw note, attributed "Full text of the work close event, recorded by Dude".
- Nothing is restructured into results or verdicts. I read the rule's output for all 12 notes of 094-097.

What you asked for (`intentBlocks`, `provHtml`, `intentHtml`, `cutText`, `askHtml`, lines 1374-1446; styles, lines 370-374):
- "2026-11-30T14:04:56Z:" reads "You wrote on Nov 30, 9:04 AM", with the original timestamp kept in `<time datetime>`. "At <time>, <context>, the user replied:" reads "You replied on <date>, <context>".
- Quote lines keep the primary text tone and their left rule. The surrounding paragraphs use secondary text, and each run of them starts with "Dude's note:".
- "Show more" now cuts at block boundaries, never separates a provenance line from its quote, and never leaves a code span open.

Limits:
1. Times use the mock's fixed America/New_York zone, like every other date in the mock, so the example reads 9:04 AM. The brief's example, "2:04 PM", is the UTC time.
2. Only a timestamp line that introduces a quote becomes provenance. A timestamp inside a sentence of Dude's commentary keeps its original form, because no words of the commentary may change. 62 of the 104 descriptions contain no quoted lines. Their author can't be told apart, so they render unchanged, with no "Dude's note" label.

Verification: the M4 checks in `copy` pass. Across all 104 descriptions, every source word appears once and in order, with provenance lines compared against their original text. All 42 quoted descriptions keep the user's words unchanged, the 17 provenance lines show no raw ISO timestamp, and 119 note paragraphs render as Dude's notes. Negative check: an earlier draft of the excerpt rule matched sentences by text, so after the repeated sentence "Reviewer accepted." it marked a gap that wasn't there. A scratch copy with that code failed the excerpt check, so the check catches the defect. The scratch copy was then deleted.

### m1. 24px targets in both densities: accepted

Evidence (rev0):
- Comfortable passed WCAG 2.5.8 (0 of 10,608 failing) but had 124 targets under 24px tall when the spacing exception isn't applied (19 distinct, all standalone links).
- Compact density had never been run. It had 93 WCAG 2.5.8 failures and 200 targets under 24px. The WCAG failures were segmented buttons 20px tall: the view switch, Board scope, Triage filters, Team tabs, and Settings tabs.

Changes: `.seg button` and `.cmd .btn` now use `min-height: max(24px, calc(var(--ctl) - 4px))` (lines 164, 383). Standalone links in lists, headers, and disclosures get `inline-flex` with a 24px minimum, while links inside sentences stay inline (lines 95-97). Dependency links take the class `tl` (line 1610).

Verification: `matrix` and `matrix:compact`, 344 states each: 0 WCAG 2.5.8 failures of 11,169 targets and 0 targets under 24px in both densities, with 0 overflow and 0 clipping in both.

### m2. Narrow Review: accepted

Changes: in `reviewHtml` and `rvMenuHtml` (lines 1819-1822, 1872-1876; `rv-zoom`, line 2384), below 1080 the header shows a Fit | Actual size segmented control (`aria-pressed`), and More keeps its other items. The narrow header keeps "089 · revision illustrative-r4", and the status bar still says "example request". Choosing a size keeps focus on that button. Fit stays the default.

Verification: `review` 16/16 (rev0: 5/13). At 280x450, 420, and 760 the control is visible, the context is present, Actual size shows the 1100px artifact at 100% with no page overflow, and Fit returns to the fitted scale. At 1080 and 1440 the full context shows and More still lists both sizes.

### m3. Captured group and Next sentence: accepted

Changes: `fresh()` starts with Captured collapsed (lines 975-976). The user's choice stays in memory across destinations and in the compact drawer. 089's Next sentence now reads "Defining it writes a spec, a plan, and tasks for you to review before any work starts." (line 1467).

Verification: the four m3 checks in `copy` pass. As a side effect, Navigator ellipsis clips drop from 977 to 68 across the matrix, and truncated labels with docked navigation drop from 7 to 0 at 760 and 900.

### Accent reporting: accepted

The harness now reports saturated accent (CIELAB chroma 15 or more, within 35° of the accent hue) and the selection fill separately. Results on revision 1 are unchanged from rev0:

| Mode | Saturated accent, max pane share | Panes at 5% or more | Selection fill, max pane share | Measurements at 5% or more |
|---|---|---|---|---|
| Light | 1.06% (Inspector, Review) | 0 of 68 | 8.66% (center, one selected task row) | 11 of 68 |
| Dark | 1.10% (Inspector, Review) | 0 of 68 | 8.66% (center, one selected task row) | 11 of 68 |

The selection fill's chroma is 7.0 in light and 11.8 in dark, against 29.8 and 26.4 for the accent; GHCapp's `#E9E6F2` is 6.3. Design notes D now states that the full-row selection fill is a neutral selection surface, reported separately and exempt from the 5% budget (line 1988). Selection is unchanged.

## Harness results, before and after

Both runs used the same final harness and logged 0 console errors over the whole session. The rev0 run took 449 s and the revision-1 run 447 s.

| Check | Builder's report (rev0) | rev0, fresh | Revision 1 |
|---|---|---|---|
| Matrix, Comfortable: states / overflow / clipping offenders | 344 / 0 / 0 | 344 / 0 / 0 | 344 / 0 / 0 |
| WCAG 2.5.8 failures, Comfortable | 0 of 10,608 | 0 of 10,608 | 0 of 11,169 |
| Targets under 24px, no spacing exception, Comfortable | not measured | 124 (19 distinct) | 0 |
| Matrix, Compact density: overflow / clipping offenders | not run | 0 / 0 | 0 / 0 |
| WCAG 2.5.8 failures, Compact | not run | 93 of 10,608 | 0 of 11,169 |
| Targets under 24px, Compact | not run | 200 (41 distinct) | 0 |
| Navigator ellipsis clips (allowed) | 977 | 977 | 68 |
| Anti-vibe: gradient, backdrop, uppercase, letter-spacing, row or pane shadow, `transition: all`, emoji | all 0 | all 0 | all 0 in both densities |
| Filled accent buttons per view; radii | max 1; 0, 6, 8, 14, 999px, 50% | same | same |
| Lowest contrast: Dude, Strata, Clearline, GitHub app (light / dark) | 5.19/5.28, 4.71/6.37, 4.57/4.82, 4.53/4.78; 0 failures | same | same; 0 failures |
| Text checks per look | 3,901 (app 3,903) | same | 3,488 (app 3,490) |
| Saturated accent, max pane share | 1.06% / 1.10% | same | same |
| Selection fill, max pane share; measurements at 5% or more | 8.66%; 11 of 68 | 8.66%; 11 of 68 | 8.66%; 11 of 68 |
| Interaction: keyboard, pointer, focus restore, panes, tree grid, filter | 114/114 | 114/114 | 114/114 |
| 280x450 first screen: full Workbench rows / Next sentence bottom | 4 / 431px | 4 / 431px | 3 / 431px |
| Large text plus 1.4.12 spacing: states / overflow / offenders | 77 / 0 / 0 | same | same |
| Focus: Tab stops / obscured / without ring / lowest ring | 487 / 0 / 0 / 6.99 | same | 454 / 0 / 0 / 6.99 |
| Forced colors: icons / texts outside system colors | 0 of 159 / 0 of 782 | same | 0 of 163 / 0 of 694 |
| Failure states | 9/9 | 9/9 | 9/9 |
| Accessible names: nodes / unnamed | 2,225 / 0 | same | 2,670 / 0 |
| Compact comparison and GHCapp measurements (240/400/798; 35/54/28) | as reported | same | same |
| `crosslinks` (M1) | not run | 27/62 | 62/62 |
| `transitions` (M2) | not run | 3/18 | 18/18 |
| `review` (m2) | not run | 5/13 | 16/16 |
| `copy` (M3, M4, m3) | not run | 4/22 | 22/22 |
| Console errors | 0 (page loads only) | 0 (whole session) | 0 (whole session) |

The counts that moved reflect content changes, not regressions. Captured now starts collapsed, which removes 11 Navigator rows and their truncated titles from most states. Recent activity shows its 60 extracts only on request, which lowers text checks. Each Recent activity row gained a disclosure button, which raises targets and named nodes.

## Harness changes (`F4/harness/`)

- `cdp.mjs`: `R4_MOCK` selects the file under test. `goto()` now brings the tab to the front after each load; without that, some rev0 resize checks passed without any re-render (see Lessons).
- `verify.mjs`: `R4_RESULTS` selects the results file. Console errors and exceptions are collected for the whole session. Added `matrix:compact`, the strict target measure, separate accent and selection-fill maxima, and four sections: `crosslinks`, `transitions`, `review`, and `copy` (lines 717-1043).
- `vlib.mjs`: `targets()` also reports targets under 24px without the spacing exception.
- `shots.mjs`: writes to `screenshots-rev1/` and refuses to write into `screenshots/`. Supports scripted steps for interaction states. For the composite capture, it points the page's round-4 images at the output folder in the live page; `compare-ghcapp-r4.html` itself is unchanged.

To run: `cd F4/harness && node verify.mjs matrix matrix:compact looks accent interact budget spacing focus forced failure compact ghc names crosslinks transitions review copy`. For rev0, prefix the command with `R4_MOCK=../dude-canvas-r4-rev0.html R4_RESULTS=./verify-results-rev0.json`. Screenshots: `node shots.mjs`.

## Screenshots in `screenshots-rev1/` (58 files, 12 MB)

I viewed all 58. A pixel comparison against `screenshots/` found 50 of the 53 originals changed. The other three are pixel-identical, so I didn't copy them: `r4-f2-board-dude-light-1440`, `r4-f2-triage-dude-light-1440`, and `r4-f3-response-dude-light-420`.

Recaptured under their original names (50):
- Flow 1: `r4-f1-backlog-dude-light-1440`, `r4-f1-filter-dude-light-1440`, `r4-f1-details-dude-light-1440`, `r4-f1-details-dude-dark-1440`, `r4-f1-details-app-light-1440`, `r4-f1-details-dude-light-1280x800`, `r4-f1-details-dude-dark-1280x800`, `r4-f1-details-gray-dude-light-1280x800`, `r4-f1-activity-dude-light-1440`, `r4-f1-task-dude-light-1440`, `r4-f1-board-open-dude-light-1440`, `r4-f1-board-selected-dude-light-1440`, `r4-f1-triage-dude-light-1440`
- Flow 1, compact and narrow: `r4-f1-backlog-drawers-dude-light-900`, `r4-f1-backlog-docknav-dude-light-900`, `r4-f1-backlog-drawers-dude-light-760`, `r4-f1-backlog-docknav-dude-light-760`, `r4-f1-details-inspdrawer-drawers-dude-light-900`, `r4-f1-details-inspdrawer-docknav-dude-light-760`, `r4-f1-details-navdrawer-dude-light-420`, `r4-f1-details-inspdrawer-dude-light-420`, `r4-f1-backlog-dude-light-280x450`, `r4-f1-details-inspdrawer-dude-light-280x450`
- Flow 1, grayscale and forced colors: `r4-f1-backlog-gray-dude-light-1440`, `r4-f1-backlog-gray-dude-dark-1440`, `r4-f1-backlog-forced-colors-1440`, `r4-f1-details-forced-colors-1440`
- Flow 2: `r4-f2-backlog-dude-light-1440`, `r4-f2-evidence-dude-light-1440`
- Flow 3: `r4-f3-response-dude-light-1440`, `r4-f3-design-dude-light-1440`, `r4-f3-review-dude-light-1440`, `r4-f3-review-dude-light-420` (m2: Fit by default, with the control and context visible), `r4-f3-response-gray-dude-light-1440`, `r4-f3-response-gray-dude-dark-1440`
- Flows 4 and 5: `r4-f4-specialists-dude-light-1440`, `r4-f4-packs-dude-light-1440`, `r4-f4-memory-dude-light-1440`, `r4-f5-draft-dude-light-1440`, `r4-f5-disconnected-dude-light-1440`, `r4-f5-saved-dude-light-1440`
- Flow 6: `r4-f6-appearance-dude-light-1440`, `r4-f6-appearance-dude-dark-1440`, `r4-f6-appearance-strata-light-1440`, `r4-f6-appearance-clearline-dark-1440`, `r4-f6-appearance-app-light-host-1440`, `r4-f6-appearance-app-dark-host-1440`
- Mock-only: `r4-compare-all-themes-both-1440`, `r4-composite-ghcapp-r3-r4-1440`, `r4-notes-design-notes-dude-light-1440` (now 1440x4348; was 1440x3996)

New (8):
- `r4-f1-crosslink-before-dude-light-420` (M1): 097's Details drawer, focus on Appears in > Backlog.
- `r4-f1-crosslink-landed-dude-light-420` (M1): after Enter, the drawer is closed and the focus ring is on 097's Backlog row.
- `r4-f3-resize-draft-dude-light-1440` (M2): an answer typed in the docked Inspector.
- `r4-f3-resize-draft-dude-light-760` (M2): the same window at 760, with the Details drawer open, the field focused, and the draft intact.
- `r4-f1-recent-expanded-dude-light-1440` (M4): Recent activity with one row's recorded text shown.
- `r4-f1-details-ask-dude-light-1440` (M4): What you asked for, expanded.
- `r4-f1-details-notes-dude-light-1440` (M4): 097's completion notes, one with its full text shown.
- `r4-f3-review-actual-dude-light-420` (m2): narrow Review at Actual size.

The composite page's caption still says round 4's images come from `screenshots/`. In this capture they come from `screenshots-rev1/`.

## Open items

1. Read-date convention. Records are labelled by local date: the 2026-12-07T02:09Z read shows as Dec 6. The later reads are labelled Dec 9, as the brief states and as their data notes record ("Read 2026-12-09"), but their files were written Dec 8 between 11:18 and 11:35 PM local time. If the mock should use local dates throughout, those labels become Dec 8.
2. Stored as > Description still says "written by you", as brief section 6 specifies. Now that What you asked for labels Dude's notes, that line overstates the user's authorship of the commentary. The wording needs a decision at brief level.
3. Each Recent activity row now has two Tab stops (the row and its disclosure), which makes 120 in the default docked Inspector.
4. The 280x450 Workbench first screen shows 3 full rows instead of 4 because of the reads line; the brief requires at least 2.
5. Unchanged from the builder's report: no screen reader run, no Windows contrast-theme run, and no touch or pen testing. Q-A and Q-B remain user decisions.

Cleanup: deleted the 34 Chromium temp directories my runs created, the builder's leftover profile `r4-chromium-3E8uyP`, two tool output caches, and my scratch folder. The 73 Chromium singleton directories that predate this session remain. I ran no git and wrote nothing outside `F4/`.

## Lessons

- In headless Chromium, an unhandled Escape can leave the tab hidden, which pauses requestAnimationFrame and ResizeObserver. Resize tests then pass or fail by accident. Bring the tab to the front after each navigation, and record `visibilityState` in the check.
- Collect console errors for the whole session. The original runner never saw errors raised during interactions between page loads.
- Put every setting that changes geometry, such as density, on the matrix axis. Compact density hid 93 WCAG failures.
- Restore focus from a list of candidates checked after the render (exists, enabled, visible, not inert), with a final guard that never leaves focus on `body`.
- Select sentences by position. Matching by text broke on a repeated "Reviewer accepted." and marked a gap that wasn't there.
