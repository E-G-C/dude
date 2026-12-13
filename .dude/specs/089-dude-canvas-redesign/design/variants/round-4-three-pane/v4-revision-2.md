# Dude Canvas round 4, revision 2: re-review fixes 1-3

I accepted all three fixes and applied them to `dude-canvas-r4.html`. No fix is challenged. Three harness sections are new (`dates`, `stored`, and `recent`). Together with the updated `copy` section, they fail on revision 1 and pass on revision 2. The full harness passes on revision 2 with 0 console errors. Every section that already existed in revision 1 gives the same result as before, except two counts that the grid was expected to move (explained below). This goes to the coordinator for independent re-review; I have not approved it.

## Files

| File | SHA-256 | Size |
|---|---|---|
| `F4/dude-canvas-r4-rev1.html` (revision 1 copy, read-only) | `3136aca8694583f2cf47229c0bf95468e2a39212e678f680cd00144e1c4d2497` | 686,772 bytes |
| `F4/dude-canvas-r4.html` (revision 2) | `4824eff7bbd49ecd2128cef715ddef80fe5ee0f43369f607a940aeea7343ca24` | 690,127 bytes, 2,727 lines |

I made the copy before editing and confirmed its hash. It and `dude-canvas-r4-rev0.html` (`a94a7bb4…a8d0`) are read-only and unchanged. The CSP meta tag and the embedded data block are byte-identical to revision 1. A scan outside the data block finds no `fetch`, XHR, WebSocket, EventSource, `sendBeacon`, storage API, cookie access, `eval`, `new Function`, `@import`, `@font-face`, or remote URL.

## Changed areas

Line numbers refer to revision 2.

| Lines | Change | Fix |
|---|---|---|
| 15, 17 | Source header comment: reads "Dec 6-8 local time"; revision 2 entry | 1 |
| 424-426 | `.act-row` border rule; `scroll-margin-block: 6px` on grid buttons | 3 |
| 784-788 | `LATER_READ = 'Dec 8'`, with a comment on the local-date basis | 1 |
| 978-979 | `S.raFocus`: the cell that holds the grid's Tab stop | 3 |
| 1556 | Stored as › Description wording | 2 |
| 1578 | Item Activity scope labels use `LATER_READ` (were hard-coded "Dec 9") | 1 |
| 1628 | Task Activity scope label uses `LATER_READ` | 1 |
| 1748-1762 | Recent activity rendered as a grid (`RA_HELP`, `recentHtml`) | 3 (and the scope label via `LATER_READ`) |
| 1926 | Mock strip: "Everything else is real data read Dec 6-8." | 1 |
| 1992 | Design notes B: four labels use `LATER_READ`; one new sentence on local time | 1 |
| 2447-2466 | `raKey` (arrow, Home, End) and `raRove` (roving tabindex) | 3 |
| 2538 | Keydown hook for the grid | 3 |
| 2580 | Focusin hook that moves the Tab stop | 3 |

## Fix 1. Read dates use the local date: accepted

The read files' own timestamps in `dude-data/` support the change. Converted to the mock's fixed zone (America/New_York), only the later reads were labelled with a UTC date:

| Read | File time (UTC) | Local date | Label before | Label now |
|---|---|---|---|---|
| Records (work index) | Dec 7 02:09:59 | Dec 6, 9:09 PM | Dec 6 | Dec 6 |
| Packs | Dec 7 02:11:10 | Dec 6 | Dec 6 | Dec 6 |
| Team (agents, skills, memory) | Dec 8 12:48:56 | Dec 8, 7:48 AM | Dec 8 | Dec 8 |
| Tasks, recent activity | Dec 9 04:18:30 | Dec 8, 11:18 PM | Dec 9 | Dec 8 |
| Full events, milestones | Dec 9 04:35:54 | Dec 8, 11:35 PM | Dec 9 | Dec 8 |

Changes:
- `LATER_READ` is now `'Dec 8'`.
- The three remaining hard-coded later-read labels now use the constant: the item Activity scope (both branches) and the task Activity scope.
- The mock strip's range reads "Dec 6-8".
- Design notes B uses the constant for its four later-read labels.
- Design notes B also gains one sentence: "All dates are in local time, which the mock fixes to America/New_York. The later reads ran on Dec 8 between 11:18 and 11:35 PM; their data notes give the UTC date, one day later." It explains why the UI and the data notes differ, without repeating the UTC date.

Unchanged: "Records read Dec 6", recorded event dates, `<time datetime>` values (still the original UTC timestamps), the embedded data, and its `note` strings ("Read 2026-12-09").

Fresh evidence: `dates` 15/15 (revision 1: 6/15) and `copy` 22/22 (revision 1: 16/22 under the new expectations).
- The expected days are derived from the read files' times, not hard-coded. The first check confirms that the four later reads fall on Dec 8 local time and the records read on Dec 6.
- No "Dec 9" appears in the rendered text of 34 states: every flow step with the mock strip open, a 420px drawer, Design notes, the theme comparison, 097's Package tab, T002's Activity tab, and the log-count fallback. Revision 1 has 76 hits. The scan reads `innerText` plus `aria-label`, `title`, and tooltip text. It also finds no rendered "2026-12-09" or "12/09".
- Dec 8 appears where each later read is named:
  - Backlog and Board reads lines: "Records read Dec 6 · tasks read Dec 8"
  - Situation: "Dates recorded in the item's log, read Dec 8" and "Task states read Dec 8"
  - Completion notes, for items and tasks: "From the item's log, read Dec 8"
  - Activity scope: "9 events from the item's log, full text, read Dec 8"
  - Task Activity scope: "Events that name T002@g7p3m9s1, full text, read Dec 8"
  - Log-count fallback, for 007: "The Dec 8 read counted 1 log event, …"
  - Package: "3 of 3 done · read Dec 8"
  - The Recent activity scope, the strip range, and Design notes B
- Dec 6 stays for records: the footer ("Records read Dec 6, 9:09 PM"), the What you asked for source line, and Design notes. Team ("Read Dec 8 · a new read") and Packs ("Read Dec 6") are unchanged.
- Every `<time datetime>` keeps a UTC ISO value and shows that time in local time. The data notes still say "Read 2026-12-09", and `readAt` is unchanged.
- One branch can't be reached with this data. "Latest events only, first sentence of each" covers items that have recent events but no full log, and every item in recent activity has its full log. A source scan therefore confirms that the branch uses `LATER_READ` and that no "Dec 9" or "Dec 6-9" remains outside comments and data.

## Fix 2. Stored as wording: accepted

Stored as › Description now reads "`## Idea` in `<file>` · your request and any brainstorm notes added by Dude" (line 1556). The section, its rows, and the file locator are unchanged.

Fresh evidence: `stored` 5/5 (revision 1: 2/5). The exact text is confirmed for 097 and 089 with the section open and visible, and for all 104 records rendered in turn. "written by you" appears nowhere. The rows stay Title, Description, Stage, Classification (where classified), and Paths. Revision 1 passes only the two row-structure checks.

## Fix 3. Recent activity keyboard: accepted

Pattern: the WAI-ARIA Authoring Practices Guide (APG) Grid pattern, used as a layout grid with a roving tabindex. Each row has two cells, each holding one button: the event, which opens its item, and its Show recorded text disclosure. The disclosure follows the APG Disclosure pattern. I didn't use a listbox: APG listbox options present their children as plain content, so a nested disclosure button would be hidden from assistive technology.

| Key | On an event (first cell) | On Show recorded text (second cell) |
|---|---|---|
| Tab, Shift+Tab | Enters the list on the last-focused cell (the first event until then); the next press leaves the list | Same |
| Down, Up | Next or previous event; stops at the first and last rows | Next or previous row's Show recorded text; stops at the ends |
| Right, Left | Right moves to its Show recorded text; Left stays | Left moves to its event; Right stays |
| Home, End | Home: first event. End: the last row's Show recorded text | Same |
| Enter, Space | Opens the item (unchanged) | Shows or hides the recorded text (unchanged) |

Home and End use APG's layout-grid option for rows of fewer than three cells: they move to the first and last cell of the grid. The code also accepts Ctrl+Home and Ctrl+End, which APG lists as optional, but the harness can't send Ctrl, so they are untested. Alt, Cmd, and Shift with arrows are left to the browser; Cmd+Left is Back in Chrome on macOS.

ARIA:
- `role="grid"` is named by the "Recent activity" heading (`aria-labelledby`). It is described by the scope line and a visually hidden key summary (`aria-describedby`), like the Backlog tree grid's help text.
- Each of the 60 rows is `role="row"` with two `role="gridcell"` elements.
- Each disclosure has `aria-expanded` and `aria-controls="rxt-N"`. Its region is always in the page and `hidden` when closed, so the reference resolves in both states. Revision 1 rendered the region and the attribute only while open.

Pointer behavior is unchanged. Layout is unchanged too: apart from the date digit, the Recent activity screenshots are pixel-identical to revision 1.

Fresh evidence: `recent` 25/25 (revision 1: 2/25; its two passes are the pointer checks that show pointer behavior is unchanged).
- One Tab stop: 1 of 120 cells has `tabindex="0"`. Tab stops inside the list fall from 120 to 1, and the whole-page Tab cycle at 1440 from 138 to 19 stops.
- The exact key sequences in the table pass, including the stops at both ends.
- The Tab stop follows focus. Shift+Tab leaves in one step, and Tab re-enters on the last-focused cell, also after switching to Board and back.
- Enter expands a disclosure and Space collapses it. Focus and the Tab stop stay on it, and all 60 `aria-controls` references resolve to the region in the same cell.
- Enter on "Task settled T003 · 097" opens 097 with focus on its heading. Escape then returns to 097's Backlog row.
- Arrows reach all 60 events and all 60 disclosures. At each of the 120 stops, focus is visible and on top, and the whole ring stays inside the Inspector's scroll area. The lowest ring contrast is 7.55:1.
- Tab re-entry onto a cell scrolled out of view, in either direction, brings it into view with its whole ring visible.
- Chromium's accessibility tree contains a grid named "Recent activity" with its description, 60 rows of two cells, and 120 focusable named buttons. The first is "Brainstorm · 089 Dude Canvas Redesign recorded Dec 8, 10:31 AM". Closed disclosures report `expanded: false`. An open one reports `expanded: true` and `controls: rxt-2`. Chromium leaves the relation out while its target is hidden.
- Forced colors: the focused cell keeps a 2px solid outline in the system Highlight color.
- Pointer: clicking Show recorded text expands it and keeps focus on it. Clicking an event opens its item with focus on the heading. The clicked cell becomes the Tab stop.
- Negative check: with the `scroll-margin-block` rule removed in a scratch copy, the ring check fails because the ring is clipped from the tenth row on. With the rule present, nothing is clipped.

## Harness, before and after

Both runs used the same final harness. Revision 1 on this harness matches revision 1's own record on every section that existed then.

| Check | Revision 1 | Revision 2 |
|---|---|---|
| Matrix, Comfortable: states / overflow / clipping; WCAG 2.5.8 failures; strict under 24px | 344 / 0 / 0; 0 of 11,169; 0 | same |
| Matrix, Compact: same measures | 344 / 0 / 0; 0 of 11,169; 0 | same |
| Anti-vibe (gradient, backdrop, uppercase, tracking, row or pane shadow, `transition: all`, emoji); filled accent max; radii | all 0; 1; 0, 6, 8, 14, 999px, 50% | same |
| Lowest contrast, light / dark: Dude, Strata, Clearline, GitHub app; text checks per look | 5.19/5.28, 4.71/6.37, 4.57/4.82, 4.53/4.78; 3,488 (app 3,490); 0 failures | same |
| Saturated accent max; selection fill max; measurements at 5% or more | 1.06% / 1.10%; 8.66%; 11 of 68 | same |
| Interaction (keyboard, pointer, focus restore, panes, tree grid, filter) | 114/114 | 114/114 |
| 280x450 first screen: full Workbench rows / Next sentence bottom | 3 / 431px | 3 / 431px |
| Large text plus 1.4.12 spacing: states / overflow / offenders | 77 / 0 / 0 | 77 / 0 / 0 |
| Focus: Tab stops / obscured / without ring / lowest ring | 454 / 0 / 0 / 6.99 | 245 / 0 / 0 / 6.99 |
| Forced colors: icons / texts outside system colors | 0 of 163 / 0 of 694 | same |
| Failure states | 9/9 | 9/9 |
| Accessible names: nodes / unnamed | 2,670 / 0 | 3,402 / 0 |
| Compact comparison; GHCapp measurements (240/400/798; 35/54/28) | as before | same |
| `crosslinks` / `transitions` / `review` | 62/62 / 18/18 / 16/16 | same |
| `copy` | 16/22 (revision 1's own record: 22/22 under the old "Dec 9" expectations) | 22/22 |
| `dates` (fix 1) | 6/15 | 15/15 |
| `stored` (fix 2) | 2/5 | 5/5 |
| `recent` (fix 3) | 2/25 | 25/25 |
| Tab stops inside Recent activity; whole-page Tab cycle at 1440 | 120; 138 | 1; 19 |
| Console errors, whole session | 0 | 0 |
| Run time | 490 s | 465 s |

I confirmed the two moved counts per state with a separate probe:
- **Focus (454 to 245).** The section caps each state at 90 Tab presses. Three of its twelve states show Recent activity. In revision 1 each spent all 90 presses, with 69 to 72 of them inside the list. In revision 2 they end after 19, 20, and 22 stops. The other nine states give 184 stops in both: 184 + 270 = 454 and 184 + 61 = 245.
- **Names (2,670 to 3,402).** Twelve of the 32 states render the grid, and each adds one named grid and 60 rows, which take their names from their content: 12 × 61 = 732.

Commands: `cd F4/harness && node verify.mjs matrix matrix:compact looks accent interact budget spacing focus forced failure compact ghc names crosslinks transitions review copy dates stored recent`. For revision 1, prefix `R4_MOCK=../dude-canvas-r4-rev1.html R4_RESULTS=./verify-results-rev1.json`. Screenshots: `node shots.mjs`, optionally with name filters.

## Harness changes (`F4/harness/`)

- `verify.mjs`:
  - Expected read days come from the `dude-data` file times, and `copy`'s three M3 checks use them, so they now expect Dec 8.
  - New sections: `dates`, `stored`, and `recent`.
  - `interact` now saves a copy of its check list. Later sections reuse the same array, so the saved list was being overwritten; revision 1's results file shows 22 `copy` checks under `interact` for that reason. The group totals were always right.
- `shots.mjs`:
  - Writes to `screenshots-rev2/` and refuses `screenshots/` and `screenshots-rev1/`.
  - Pins `prefers-color-scheme: dark` for forced-colors captures (see Screenshots).
  - Adds two captures.
- Results:
  - `verify-results.json`: revision 2.
  - `verify-results-rev1.json`: revision 1 on the final harness.
  - `verify-results-rev1-original.json`: revision 1's results file, copied unchanged before any run.
  - The two rev0 files are unchanged.

## Screenshots in `screenshots-rev2/` (46 files, 9.8 MB)

I viewed all 46. Section B of the Design notes is too small to read in the full image, so I also read it in a full-size clip (deleted afterwards).

I captured the whole set, compared each image pixel by pixel with its previous record, and kept only those that changed. Each recapture differs only where a read label renders. For example, the Recent activity scope's last digit accounts for 61 px, and the four Details labels for 237 px. The exceptions are the Design notes image, 21px taller for the new sentence, and three captures that embed changed views: the theme comparison, the composite, and the two Review captures.

Recaptured under their original names (44):
- Required: `r4-f1-backlog-dude-light-1440`, `r4-f1-details-dude-light-1440`, `r4-f1-details-notes-dude-light-1440`, `r4-f1-recent-expanded-dude-light-1440`, `r4-notes-design-notes-dude-light-1440` (now 1440x4369; was 1440x4348).
- Flow 1, 1440 and 1280x800: `r4-f1-filter-dude-light-1440`, `r4-f1-activity-dude-light-1440`, `r4-f1-task-dude-light-1440`, `r4-f1-board-open-dude-light-1440`, `r4-f1-board-selected-dude-light-1440`, `r4-f1-triage-dude-light-1440`, `r4-f1-details-ask-dude-light-1440`, `r4-f1-details-dude-dark-1440`, `r4-f1-details-app-light-1440`, `r4-f1-details-dude-light-1280x800`, `r4-f1-details-dude-dark-1280x800`, `r4-f1-details-gray-dude-light-1280x800`.
- Flow 1, compact and narrow: `r4-f1-backlog-drawers-dude-light-900`, `r4-f1-backlog-docknav-dude-light-900`, `r4-f1-backlog-drawers-dude-light-760`, `r4-f1-backlog-docknav-dude-light-760`, `r4-f1-details-inspdrawer-drawers-dude-light-900`, `r4-f1-details-inspdrawer-docknav-dude-light-760`, `r4-f1-details-inspdrawer-dude-light-420`, `r4-f1-backlog-dude-light-280x450`, `r4-f1-crosslink-before-dude-light-420`, `r4-f1-crosslink-landed-dude-light-420`.
- Flow 1, grayscale and forced colors: `r4-f1-backlog-gray-dude-light-1440`, `r4-f1-backlog-gray-dude-dark-1440`, `r4-f1-backlog-forced-colors-1440`, `r4-f1-details-forced-colors-1440`.
- Flows 3, 5, and 6: `r4-f3-review-dude-light-1440`, `r4-f3-review-dude-light-420`, `r4-f5-draft-dude-light-1440`, `r4-f5-disconnected-dude-light-1440`, `r4-f5-saved-dude-light-1440`, `r4-f6-appearance-dude-light-1440`, `r4-f6-appearance-dude-dark-1440`, `r4-f6-appearance-strata-light-1440`, `r4-f6-appearance-clearline-dark-1440`, `r4-f6-appearance-app-light-host-1440`, `r4-f6-appearance-app-dark-host-1440`.
- Mock-only: `r4-compare-all-themes-both-1440`, `r4-composite-ghcapp-r3-r4-1440`.

New (2):
- `r4-f1-details-stored-dude-light-1440` (fix 2): Stored as open, showing the new Description wording.
- `r4-f1-recent-keyboard-dude-light-1440` (fix 3): Tab into the grid, Down, Down, Right, Enter. The focus ring is on "Hide recorded text", with the recorded text below it.

Not copied, because they are pixel-identical to their previous records (17): `r4-f1-details-inspdrawer-dude-light-280x450`, `r4-f1-details-navdrawer-dude-light-420`, `r4-f2-backlog-dude-light-1440`, `r4-f2-board-dude-light-1440`, `r4-f2-evidence-dude-light-1440`, `r4-f2-triage-dude-light-1440`, `r4-f3-design-dude-light-1440`, `r4-f3-resize-draft-dude-light-1440`, `r4-f3-resize-draft-dude-light-760`, `r4-f3-response-dude-light-1440`, `r4-f3-response-dude-light-420`, `r4-f3-response-gray-dude-light-1440`, `r4-f3-response-gray-dude-dark-1440`, `r4-f3-review-actual-dude-light-420`, `r4-f4-specialists-dude-light-1440`, `r4-f4-packs-dude-light-1440`, `r4-f4-memory-dude-light-1440`.

The forced-colors pair first came out in Chromium's light forced palette, which differs from the dark one in revision 0 and revision 1. A probe showed the cause: when not pinned, the emulated palette follows the color scheme and was light at capture time, and pinning `prefers-color-scheme: dark` reproduces the earlier palette. With it pinned, the pair differs from revision 1 only in the date labels (124 and 238 px). The earlier captures were probably dark because of the host's appearance at night, but I did not observe that directly.

The composite page's caption still says round 4's images come from `screenshots/`; in this capture they come from `screenshots-rev2/`. The page itself is unchanged.

## Open items and residual risks

1. End lands on the last row's Show recorded text, following APG's "last cell in the grid". If the coordinator prefers it to land on the last event, change `End: [last, 1]` to `End: [last, 0]` in `raKey`.
2. No screen reader was run. The grid semantics are verified through Chromium's accessibility tree only, and other engines may expose the hidden `aria-controls` target differently.
3. Two small changes go beyond the literal fixes: the local-time sentence in Design notes B, and the source header's pointer, which said "see Design notes E" for the list of real and illustrative content, now "B".
4. Revision 1's open items 1-3 are resolved by these fixes. Unchanged: the 280x450 first screen shows 3 full Workbench rows (the brief requires 2), and there is no Windows contrast-theme run and no touch or pen testing. Q-A and Q-B remain user decisions.

## Cleanup

- I deleted the 16 Chromium temporary directories my runs created (07:48 to 08:20, with no Chromium process running) and one tool-output cache.
- Every scratch file in `F4/` is deleted: probe scripts, a run log, the Design notes clip, the mutation copy and its results, and a temp-folder snapshot.
- The harness removed its own browser profiles. The 79 Chromium directories that predate this session remain.
- I ran no git. Apart from those temporary files, all deleted, I wrote nothing outside `F4/`.

## Lessons

- Chromium's emulated forced-colors palette follows the color scheme. Pin `prefers-color-scheme` alongside `forced-colors` when captures must be reproducible.
- Chromium omits an `aria-controls` relation from the accessibility tree while its target is hidden. Check the reference in the DOM, and the relation on an open disclosure.
- Derive expected dates from the source records, here the read files' times, so the checks can't inherit a wrong convention from the code they test.
- Save a copy of any array that later sections reuse; a saved reference is rewritten by the next section.
