# Retrospective: Express Shipping for Work Items

## 2026-12-27T18:09:36Z — Ship completion

- Target: `.dude/specs/121-canvas-direct-fix/spec.md` (T001@fbd5df08, T002@a53d000f)
- Dispatch outcome: completed
- Only the dialog waited for the mockup approval. When round 1 changed the default, T002 updated Canvas and chat without reopening T001.
- Testing the first keystroke found a focus bug that screenshots couldn't show. The new browser test covers it.
- Minor: For a small unfinished prerequisite, rule 3 of `### Express Shipping` allows skipping the spec, but the prerequisite would then end as Closed, and Ship refuses to go on after a Closed one. Prerequisites should stay on the normal path.
- Suggestion: No check followed a complete express run. Next time, follow one small item with an open question to its result, and compare the report with Activity.
