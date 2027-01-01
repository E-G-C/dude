# Retrospective: Visual Epic and Dependency Builder in Canvas

## 2027-01-01T00:11:51Z — Ship completion

- Target: `.dude/specs/107-canvas-visual-epic-builder/spec.md` (T001@e74b19ac, T002@0bc51fd9)
- Dispatch outcome: completed

### Strengths / What worked

- Building the pages alongside T001 meant that they were ready two minutes after it was closed. The early review of the pages caught six problems, including edits that got lost after `Open Inbox`.
- One send created four drafts and nine links. `Workbench` kept Epic 102 separate with and without Beads.

### Major Issues

None observed

### Minor Issues

- **Issue:** Added spaces changed pasted headings, and the old preview limit hid the test scenarios after a long goal. **Impact:** Two of the three findings of the final review were already known. **Recommended fix:** Use a long goal with a `#` heading in the first trial, compare the saved lines exactly, and open the Epic again to read the last scenario.
- **Issue:** If a prerequisite doesn't exist, the dialog drops the edits on send, before the script refuses the change. **Impact:** The files stay safe, but the user loses the edits, and Canvas keeps waiting. **Recommended fix:** Name the missing item and disable `Save` while the edits stay visible.

### Suggestions

- **Issue:** The first four browser tests passed although `Tab` lost the focus and the notice after the send was out of view. **Impact:** Both came up only in the trial of 63 minutes. **Recommended fix:** Write the checks for `Enter`, then `Tab`, and for a visible notice together with the pages. Run test and review at the same time on one finished build, then check only the corrections.
