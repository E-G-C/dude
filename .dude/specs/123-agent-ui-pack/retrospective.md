# Retrospective: Agent UI Pack for AG-UI and A2UI

## 2026-12-28T09:45:36Z — Ship completion

- Target: `.dude/specs/123-agent-ui-pack/spec.md` (T001@fd833d51, T002@0742293e)
- Dispatch outcome: completed

### Strengths / What worked

- Testing the acceptance criteria before writing the skills caught a false assumption: A2UI's schema alone accepts `checks`. Adding the catalog rejects it.
- The 47 sources record exactly which revisions were checked. The Tester checked all 384 claims, including old table rows. The Reviewer found two missing rules. Pack updates need both checks: what is wrong and what is missing.
- Fresh agents answered all four questions correctly without seeing the expected answers. Running the official examples showed that Canvas accepted only 8 of 31 valid cases, despite an earlier claim that all passed.

### Major Issues

None observed

### Minor Issues

- **Issue:** Phase 2, step 2 and T002 acceptance 2 still prescribe a temporary folder. The working specialist creates none.
- **Impact:** Copilot put scratch folders in the real project twice. Checking only the trial copy missed both writes.
- **Severity: Minor**
- **Recommended fix:** Use the successful method in future trial plans: pipe data and scripts through standard input. Watch both project roots during the trial and inspect tool calls.
- **Evidence:** `.dude/specs/123-agent-ui-pack/plan.md` (Phase 2, step 2), `.dude/specs/123-agent-ui-pack/tasks.md` (T002, acceptance 2)

### Suggestions

- **Issue:** The AG-UI skill has only 47 bytes left below its 20,000-byte limit. The pack test checks source rows but not file size.
- **Impact:** One new source row could put the end of the source table beyond an agent's first read.
- **Severity: Suggestion**
- **Recommended fix:** Check each skill's byte count during updates. Shorten existing text before adding warnings about the two outdated TypeScript pages and explaining `status` snapshots as middleware behavior, not a protocol rule.
- **Evidence:** `packs/agent-ui/skills/dude-pack-agent-ui-ag-ui/SKILL.md`, `packs/agent-ui/agent-ui.test.mjs`
