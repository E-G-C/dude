# Dude Canvas round 5, revision 1

Revision of `F5/dude-canvas-r5.html` for the Reviewer's REJECT (`F5/r5-review-reviewer.md`, findings F1 to F10). I accepted all ten after checking each against the source, the repository, and the rev0 screenshots. This revision is ready for independent re-review; it is not self-approved.

All edits are in `F5/harness/src/` and `F5/harness/{build,verify,shots}.mjs`. The HTML is rebuilt from source. I edited nothing outside `F5/`, ran no git, and left `dude-canvas-r5-rev0.html` and `screenshots/` untouched.

## Deliverable

| File | SHA-256 | Bytes | Lines |
|---|---|---|---|
| `dude-canvas-r5.html` (rev1) | `c94ddf8b24d38778b06535069d0b9526f9f8443b3d0d1e3b43f779e9bc0b34a5` | 777,098 | 3,343 |
| `dude-canvas-r5-rev0.html` (unchanged, read-only) | `b0758735571bc963ee90be88030db7e2de6dec6489afd44bc74796185b56f66c` | 723,603 | 3,028 |

- Two consecutive `node harness/build.mjs` runs produced the SHA-256 above. It matches the file that passed the full harness.
- Before any edit, the unmodified source rebuilt rev0 byte for byte.
- The CSP is unchanged. Outside the data block, a scan finds 0 `eval(`, 0 `new Function`, 0 storage or cookie APIs, 0 fetch, XHR, WebSocket, EventSource, or sendBeacon calls, 0 `@import` or `@font-face`, and 0 remote `src` or `href`. The only `<link>` is the `data:` favicon carried over from rev0.

## Findings

Line numbers refer to `harness/src/` after this revision.

### F1 (Blocker): Inbox coverage on snapshots and partial feeds. Accepted.

- **Cause confirmed.** `coverage()` returned `confirmed` whenever State was Healthy.
- **Change.** `r5-core.js:472-479`: `feedAttached()` is true only in scenario 3, or after this page's simulated session delivers a request: Getting started, the guardrail checkpoint after Define, or the import permission. Otherwise `coverage()` returns `unconfirmed`, whatever the connection health. The State control still forces `unconfirmed`, `partial`, or `unavailable`.
- **Every surface uses this state:**
  - Navigator: `Can't confirm`.
  - Top bar: `Inbox · Can't confirm`.
  - Status bar: `Inbox coverage: Can't confirm` (`r5-core.js:348`, `statusHtml`; accessible names in `inboxName`, line 293).
  - Item context: "Requests can't be confirmed in this snapshot" (`r5-item.js:365`).
  - Workbench and Inbox side panes: `coverageLine` (`r5-inbox.js:44`).
  - Inbox Open tab: explains the snapshot and shows no count.
- **Partial coverage** never says "Nothing is waiting on you". An empty partial list says Canvas "can't confirm whether other requests are waiting". The chip, Navigator, and status bar all show "partial".
- **Evidence.** 65/65 checks across 12 snapshot states, the live scenarios, Define 089 attaching the feed, and partial or empty. Captures: `f1-*` (5).

### F2 (Blocker): Illustrative T002 showing real close evidence. Accepted.

- **Cause confirmed.** The task detail filtered the full real log. Activity also showed T002 and T003 closes plus the feature stop.
- **Same defect in 094.** Its Activity listed T002's real close and "Feature 094 … is complete" under an illustrated Blocked T002, so I fixed it too.
- **Change.** `r5-core.js:66-74`: `ILLUS_CUT` and `eventsOf` stop scenario 3's 097 and 094 logs at the claim of the illustrated T002. That keeps 5 of 9 and 5 of 7 events, and the Activity section says so.
- **Task detail (`r5-item.js:257`):**
  - Evidence appears only for a task that is Done in the cut.
  - The canonical unit shows the scenario's glyph, `[~]` or `[ ]`, under the label "Illustrative active cut of 097's canonical unit; real repo tasks are complete."
  - T001 keeps the real `[x]` and its evidence.
  - Scenario 4 shows the complete real record, without labels.
- **Evidence.** 10/10. No page text in scenario 3, including collapsed details, contains a later close. Captures: `f2-*` (4, one in forced colors).

### F3 (Major): Guardrail checkpoint consequences. Accepted.

- **Change.** `r5-core.js:456` proposes the candidate rule from the brief: "Keep Canvas appearance preferences outside the repository…". It is labelled "Proposed, not saved" and "Illustrative checkpoint". The page keeps "This is a normal checkpoint, not an error."
- **Choices.** `r5-inbox.js:85-97` (`GUARD_CHOICES`, `guardResult`) gives the four consequences from `src/skills/dude-feature-definition/SKILL.md:79`:
  - **Accept:** saves the proposed rule.
  - **Edit:** saves only your edited wording.
  - **Reject:** saves nothing and keeps the existing project and bundle guardrails.
  - **Skip:** saves nothing and uses bundle defaults only.
- **Send button.** It names the choice: Accept guardrail, Save edited guardrail, Reject guardrail, or Skip guardrails.
- **Result and Memory.** Each choice produces its exact confirmation. Accept and Edit add the saved rule to Memory as Guardrail 19, raising the count from 69 to 70, labelled "Saved in this page (simulated)", with a "Show in Memory" button. Reject and Skip leave Memory at 69.
- **Evidence.** 21/21. The tests match the exact confirmation sentences. Captures: `f3-*` (6).

### F4 (Major): Sealed history and Overall notes. Accepted.

- **Viewer.** `r5-item.js:286-343` (`ROUNDS`, `sealedOf`, `DIALOGS.sealed`): every preserved variant (rounds 1 to 4) and every sealed-history row is a button. Each opens a read-only dialog with these parts:
  - "Recorded feedback only; read-only", modelled on `review.jsx` `ReviewHistory`.
  - The exact revision.
  - A scaled artifact image with numbered markers.
  - A numbered report.
- **Round 3.** Its record is the real 089 log line, quoted verbatim. Because that feedback was given in chat, the viewer says no markup was recorded and shows no markers.
- **Round 2.** Its 6 annotations are labelled "Illustrative submission".
- **Round 4.** Once sent in this page, it appears with your markers and Overall notes.
- **Save markup.** It now stores Overall notes, and Restore recorded view puts them back (`r5-events.js:129-130`). "Restore recorded view" is the shipped label, so I kept it.
- **Evidence.** 10/10. Captures: `f4-*` (6).

### F5 (Major): The page agrees with success messages. Accepted.

- **Approve r4.** The world now derives `design` from `S.designApproved` (`r5-core.js` `world()`). The timeline reads "Approved (r4)", Execution says the gate is clear, and the Design section reads `design_status: approved · Approved (r4)`. The design loop marks the approved node done. If blocking Inbox items remain, Execution says to answer them first.
- **Continue 097.** `r5-item.js:142` records the run. Execution reads "Stopped at iteration cap (1 task per run)", and the timeline reads "Run ended at the iteration cap".
- **Run cap correction.** In rev0, T003 became In progress after a run that had ended. Now it stays Open. T002's detail says the simulated run recorded no evidence and does not borrow the real close event.
- **Save memory update.** I chose the read-back path. The entry is shown as "Entry after reread" with a "Simulated read-back update" tag and the submitted change. The confirmation says "the reread entry above shows the new wording (simulated read-back update)". The Memory list shows "Updated (simulated)", and the previous wording stays available behind a disclosure.
- **Evidence.** 11/11. Captures: `f5-*` (4).

### F6 (Major): Delivery uncertain on every send. Accepted.

- **Change.** `uncertainNote` (`r5-core.js:76`) supplies one shared wording. These sends now honor State = Delivery uncertain:
  - Ship-plan approval.
  - Review annotation send.
  - Review approval: the Approve button no longer stays live after an uncertain send.
  - Save as idea.
  - Re-definition Keep or Drop.
  - Import send. `needs-you.mjs` has `import_send_uncertain`.
- **Behavior.** Each send keeps your input, disables resend with a stated reason, and records an uncertain receipt where receipts exist. None claims an approval, a sent result, or saved work.
- **Not changed.** Pack and update operations go through `pack-action.mjs`, not `session.send`, so they have no session-delivery branch.
- **Evidence.** 9/9. Captures: `f6-*` (5).

### F7 (Major): Pack files, Add source, Import. Accepted.

- **Pack files.** `build.mjs:58-86` reads `.dude/metadata/profile.md` and expands every entry: 11 packs, 36 entries, 73 files. Instructions, prompts, and skill support files are included. Available packs use the same projection from `packs/<name>/`, which reproduces all 11 installed lists exactly, so Install previews are real too. The build fails if profile and data disagree.
- **Previews.** Each preview names its file count and source (`r5-team.js:112-125`).
- **Add source.** It adds two packs labelled "Simulated source" to Available. "Show packs in Available" selects and focuses the first one, and Packs shows 22. Removing the source removes its packs (`r5-events.js:73-90`).
- **Import.** After a written receipt, Specialists lists the imported agent labelled "Simulated import". "Show in Specialists" selects and focuses it, and the team map includes it. An uncertain receipt shows only Close.
- **Evidence.** 9/9. The test recomputes every file list from the repository independently of the build. Captures: `f7-*` (5).

### F8 (Major): Round 4 prose. Accepted.

- **What you asked for.** `r5-item.js:14-90` restores Round 4's `sentencesOf`, `intentBlocks`, `provHtml`, `intentHtml`, `cutText`, and `noteExcerpt`. Provenance reads "You wrote on Oct 29, 8:52 AM", with the ISO time kept in `<time datetime>`. The user's words appear as blockquotes, and "Dude's note:" is shown in secondary text. Every word is verbatim.
- **Closeout.** Each close event shows "Excerpt:" with the verbatim tester or reviewer sentences, before a collapsed "Full text". Task details use the same treatment. No verdict is inferred.
- **Evidence.** 10/10. Each excerpt is checked as a substring of its raw event. Captures: `f8-*` (4, one at 280×450 DPR 2).

### F9 (Minor): Filters affect the Flow diagram. Accepted.

- **Change.** `taskDag` (`r5-work.js:169`) now takes the filter. It shows only matching tasks and their phases, and draws arrows only between shown tasks.
- **Feedback.** A caption reads "Showing 1 of 3 tasks matching Done, in the flow diagram", with "Show all tasks". The checklist uses the same caption, and an empty filter says so.
- **Evidence.** 6/6. Captures: `f9-*` (2).

### F10 (Minor): Team map connector. Accepted.

- **Change.** A `down` edge class (`r5-diagrams.js:128`) always routes from the parent's bottom center to the child's top center. The team map uses it for the four band edges, and the band box is now the anchor (`r5-team.js:24-30`).
- **Evidence.** 3/3. Geometry is checked at 1440 (4 edges), 1280, and 760. The last two show one edge because the map stacks below 820px of center width, as before. Captures: `f10-*` (light, dark, forced).

## Verification

Command: `cd F5/harness && node verify.mjs`, a full run on the final file in 833 s. Results are in `harness/verify-results.json`; rev0's results are kept in `harness/verify-results-rev0.json`. The new `findings` section checks page content after each action.

| Check | Rev0 (builder) | Rev1 |
|---|---|---|
| Flows | 183/183 | 183/183. Two assertions changed to the new truth: the snapshot chip now reads Can't confirm, and the beads preview lists its 4 real files. |
| Findings F1 to F10 (new) | 9/120 when run on rev0, failing in all ten groups; the F4 and F8 groups threw, so fewer checks ran | **154/154** |
| Matrix states × viewports × densities | 29 × 6 × 2 | 42 × 6 × 2, including 13 post-action states |
| Overflow / clipped / text contrast / SVG / input borders | 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 |
| Targets under 24px, per density | 0 of 4,668 | 0 of 7,175 |
| Contrast, 8 looks | 35 states, 0 fails; text min 4.53 | 48 states, 0 fails; text min 4.53 (GitHub app light), SVG min 3.03 (Strata light, same as rev0) |
| Saturated jade per pane | max 0.87%, 0 ≥ 5% | max 1.14%, 0 ≥ 5% |
| Anti-vibe | 0 everywhere; ≤ 1 filled jade button | 0 everywhere; ≤ 1 filled jade button |
| Forced colors | 357 SVG paints, 1,532 texts, 0 outside | 602 SVG paints, 2,727 texts, 0 outside |
| Focus | 9 states, 256 stops, 0 obscured, min ring 6.45 | 12 states, 290 stops, 0 obscured, min ring 6.45 |
| Accessible names | 910, 0 unnamed | 1,388, 0 unnamed |
| Console errors | 0 | 0 (verify and screenshots) |

The first full rev1 run surfaced two problems, both resolved before the final run:

- The sealed viewer had a second filled jade button, which the anti-vibe check flagged. It is now a plain button.
- The run's last section (accessible names) aborted with a CDP "Session with given id not found" error after 810 s. Rerunning that section alone, then the whole harness, completed without it. I did not establish the cause; it appears to be a transient browser-session loss, not a page defect.

## Screenshots

`F5/screenshots-rev1/` has 44 PNGs, all captured from the final build with 0 console errors, all viewed. Recapture with `node shots.mjs <dir> rev1`.

- **F1:** `f1-s2-idea-snapshot-1440`, `f1-s4-inbox-snapshot-1440`, `f1-s4-partial-empty-1440`, `f1-s5-packs-snapshot-420`, `f1-s2-after-define-1440`
- **F2:** `f2-s3-097-t002-1440`, `f2-s3-097-t002-forced-1440`, `f2-s3-097-activity-1440`, `f2-s3-094-t002-1440`
- **F3:** `f3-s2-guardrails-1440`, `f3-s2-guardrail-accepted-1440`, `f3-s2-guardrail-edited-1440`, `f3-s2-guardrail-rejected-1440`, `f3-s2-guardrail-skipped-1440`, `f3-s2-guardrail-in-memory-1440`
- **F4:** `f4-s3-design-section-1440`, `f4-s3-sealed-r2-1440`, `f4-s3-sealed-r3-1440`, `f4-s3-variant-r1-420`, `f4-s3-review-notes-restored-1440`, `f4-s3-sealed-r4-sent-1440`
- **F5:** `f5-s3-089-approved-1440`, `f5-s3-089-approved-design-1440`, `f5-s3-097-continued-1440`, `f5-s5-memory-updated-1440`
- **F6:** `f6-s3-ship-uncertain-1440`, `f6-s3-review-uncertain-1440`, `f6-s1-save-idea-uncertain-1440`, `f6-s2-redefine-uncertain-760`, `f6-s5-import-uncertain-1440`
- **F7:** `f7-s5-coding-refresh-preview-1440`, `f7-s5-strata-remove-preview-1440`, `f7-s5-source-added-1440`, `f7-s5-available-simulated-1440`, `f7-s5-imported-selected-1440`
- **F8:** `f8-s2-intent-1440`, `f8-s4-closeout-excerpts-1440`, `f8-s4-closeout-094-1440`, `f8-n-intent-280x450-dpr2`
- **F9:** `f9-s3-flow-done-1440`, `f9-s3-flow-progress-760`
- **F10:** `f10-s5-teammap-1440`, `f10-s5-teammap-dark-1440`, `f10-s5-teammap-forced-1440`

## Limits

- **Simulated content.** These are mock data, labelled where they appear: the candidate guardrail, round 2's six annotations, the two source packs, the imported agent's write, and the memory read-back wording. The read-back appends your words; real Canvas would show the wording Dude wrote.
- **No sealed images.** The sealed viewer's image is a schematic drawn by the mock, and it says so. This read has no recorded PNGs.
- **No coverage indicator in the UI.** "Live feed" is a mock rule: scenario 3, or a request delivered in this page. The real Canvas would need an indicator that a request feed is attached. Design notes B records the rule.
- **Not covered,** as in rev0: no screen reader, no Windows contrast theme (forced colors are emulated), no touch or pen, and the 900–1079px band is not measured separately.
- **Iteration filter.** `verify.mjs` gained an `R5_ONLY` filter for iterating. A full run must leave it unset; this report's run did.
- **Lesson for the next round.** A status word such as "Confirmed & read back" passed 183 checks while the state around it was wrong. Each new action should get a check that reads the surfaces the message claims changed.

## Cleanup

- 0 `r5-chromium-*` profiles remain in `/tmp` or `$TMPDIR`; the harness deletes its own.
- Temporary result files in `/tmp` are deleted.
- New files in `F5/`: `screenshots-rev1/`, `v5-revision-1.md`, and `harness/verify-results-rev0.json`.
