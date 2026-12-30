# Retrospective: Lightweight Epics and Dependency Authoring

## 2026-12-30T03:03:26Z — Ship completion

- Target: `.dude/specs/106-lightweight-epic-authoring/spec.md` (T001@7c1e94ab, T002@d52b08f6)
- Dispatch outcome: completed

### Strengths / What worked

- Checking the proposal against the user's answers prevented an unwanted lint rule for dependencies. The independent review also caught that the copy to Beads was missing after the first capture of an Epic.
- Measuring Beads before the plan was final exposed the limits of parent links. The trial with a real board confirmed the intended order of tasks, and repeated copies wrote nothing.
- Comparing Canvas before and after on a copy of the project showed the actual improvement: three intended Epics instead of ten guesses, with all 35 dependencies preserved.

### Major Issues

None observed

### Minor Issues

- **Issue:** The first trial missed bug reports that quote a task's key. **Impact:** The false duplicate stopped later copies and cost about 25 minutes to fix. **Recommended fix:** Put both a mere mention and a real duplicate into the first trial. The mention failed 22 of 46 checks before the correction and none afterwards.

### Suggestions

- **Issue:** Scripts and Chromium stood in for chat and the Canvas inside the app. **Impact:** Whether Dude recognizes Epics and dependencies in a real chat, and reports them correctly, is unverified. **Recommended fix:** Describe a shared goal for two features in chat, then remove one, and compare both replies with the group in Canvas (three items, then two).
