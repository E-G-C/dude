---
title: Raise the Node.js minimum to 24
slug: raise-node-minimum
status: defined
spec_path: .dude/specs/097-raise-node-minimum/spec.md
work_intent: maintain
work_domain: code
---

# Idea: Raise the Node.js minimum to 24

## Idea

2026-11-30T14:04:56Z:

> can we deprecate node 20 support? would that help to make things little leaner ?

The coordinator explained Node 20's end of life and the expected savings in local verification time and continuous integration (CI) runner-minutes (2026-11-30 findings: `nodejs/Release`'s `schedule.json` and CI timings).

2026-11-30T14:16:37Z:

> can we raise node version to v26

The coordinator then recommended Node 24 because Copilot CLI embeds Node 24 for Dude, and offered CI on 24 alone or on 24 and 26 (coordinator's Copilot CLI 1.0.115-7 binary inspection, 2026-11-30).

2026-11-30T14:59:49Z:

> @dude ship `raise-node-minimum to Node 24`

## Open Questions

None.

## Assumptions

- Document Node.js 24 as the one minimum for Dude's extension host and `node` on `PATH`; Node 20 and 22 support ends. Basis: the final user request; the coordinator found embedded Node v24.22.3 in Copilot CLI 1.0.115-7, and `docs/commands.md:2026-2029` identifies `PATH`-launched helpers.
- Run Dude's CI and release jobs on Node 24 only, retaining the existing checks and browser acceptance. Basis: the user's leaner goal and final Node 24 choice; `.github/workflows/ci.yml` currently repeats validation on 20 and 22, while browser and release jobs use 22 (`.github/workflows/release.yml`). This leaves Node 26 without CI coverage.
- Leave `deadlineSignal` unchanged. Basis: `src/skills/dude-bundle-upgrade/lib/release-source.mjs:342,695` shows an active release-check deadline helper, and the coordinator reports that it works on Node 24; replacing it is unnecessary for this minimum-version change.
- Update Dude-owned support documentation, package engines, and existing version checks and messages to 24; add no new runtime version guard. Leave build targets unchanged. Basis: the coordinator's 2026-11-30 source sweep and the project's YAGNI guardrail (`.dude/memory/guardrails.md`). The `node20` target in `scripts/dude-a2a/build.mjs:232` controls emitted syntax, which already runs on Node 24. With its build dependencies absent, retargeting would require a networked install and regeneration of the committed runtime bundle, legal notice, and `.github` projections without a demonstrated benefit for the user's leaner goal. The remaining `node20` targets are test-only Canvas sandbox builds (`scripts/dude-canvas-ui/build.test.mjs`).
- The only Canvas-visible change is `20` -> `24` in the existing `START_FAILED` message (`src/extensions/dude/lib/bundle-upgrade.mjs:80`); no UI design or interaction changes are in scope, so the design lane does not apply. Basis: the user's final version choice fixes the wording, and `dude-pack-design-workflow`'s `When This Activates` permits small implementation fixes with no open visual direction.
- Leave the docsy user-site example and the upstream `@a2a-js/sdk` Node 20+ fact unchanged. Basis: `packs/docsy/skills/dude-pack-docsy-theme/SKILL.md:474` configures a Hugo site, and `packs/a2a/skills/dude-pack-a2a-javascript/SKILL.md:24` describes the upstream SDK's requirement, not Dude's minimum.

## Coordinator Log

- 2026-11-30T15:01:37Z - brainstorm: Staged the first capture of `raise-node-minimum` for coordinator publication from the user's three requests: deprecate Node 20 support to make things leaner, raise the version to v26, and ship `raise-node-minimum to Node 24`.
- 2026-11-30T15:10:14Z - define: Staged `.dude/specs/097-raise-node-minimum/spec.md`, `plan.md`, and `tasks.md` for first-definition publication: one Node 24 minimum for host and PATH, CI and release on 24 only, and three bounded source, generation, and acceptance tasks. Preserved the accepted exclusions and user-controlled sections; publication and zero-failure lint remain pending.
- 2026-11-30T15:37:00Z - work: Claimed T001@n4c8r2v6 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-11-30T17:06:07Z - work close: T001@n4c8r2v6 settled to [x] by autonomous Work (ended/task-settled, final attempt 253949186b22, result 690df7050f49). Attempt 1 changed all 39 authorized writers and set CI and release to Node 24 only, with docs, skills, header comments, the START_FAILED number, the A2A check, engines and lock roots, and the shadcn message at 24. Exclusions stayed byte-identical. Tester 6/6 passed, and a revert probe showed the new tests catch the change. dude-pack-coding-reviewer rejected one finding, over-pinned-ci-matrix. Attempt 2 (address-review) scoped that test to the validate job; tester 4/4 passed and the reviewer accepted with no findings. Three src-versus-.github parity failures remain until T002 regenerates core. main has no branch protection, so the renamed validate (node 24) check blocks nothing. Source lint 0 failures.
- 2026-11-30T17:06:16Z - work: Claimed T002@g7p3m9s1 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-11-30T18:22:17Z - work close: T002@g7p3m9s1 settled to [x] by autonomous Work (ended/task-settled, final attempt 65804399e521, result 8f1dc7286584). Attempt 1 (execute-task) ran build-dev and the shadcn refresh, changing 19 authorized .github files that all equal their sources. Its tester passed 5 of 6 rows; the compiled-asset row failed only because the coordinator set its oracle to HEAD, and app.js already differed from HEAD through uncommitted feature 096 work. Reviewer accepted. Attempt 2 (retry-task, no change) corrected that oracle; tester passed 5 of 6, failing only a coordinator probe clause that left out Work's own tasks.md and task-state.json records. Reviewer accepted. Attempt 3 (address-test, no change) corrected the probe; tester passed 6 of 6: build-dev idempotent with 111 outputs, no pending shadcn change, assets unchanged by T002, lint 0 failures, 280/280 tests. Reviewer accepted. Root lint 0 failures.
- 2026-11-30T18:22:23Z - work: Claimed T003@k6t2w8d4 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-11-30T19:50:00Z - work close: T003@k6t2w8d4 settled to [x] by autonomous Work (ended/task-settled, no-change, final attempt 303887e7342f, result dea51a252022). The tester ran read-only Node 24 acceptance equivalent to the five ci.yml validate checks in an outside copy of the reviewed tree with local history and tags (Node v24.22.3, Darwin arm64). Build-dev drift: 0 changes. Unit discovery: 86 files, 5,947 tests, 5,748 pass, 7 fail, 192 skipped. All 7 failures also fail at HEAD on the same Node 24 and platform: six deterministic macOS A2A cases and one intermittent canvas-server 072 maintenance.lock race (HEAD 1/80). That is 0 new failures; the 7 stay failures, not coverage. Bundle lint 0 failures, compose verify all [OK], build-release 114 files with lint 0 failures. The support-version inventory says 24 everywhere and every exclusion is preserved. Working repository byte-unchanged. Tester 7/7; the reviewer accepted with no findings.
- 2026-11-30T19:50:00Z - work stop: no ready task. The Ship invocation closed T001, T002, and T003, and all 3 tasks are [x]. Root and source lint 0 failures.
