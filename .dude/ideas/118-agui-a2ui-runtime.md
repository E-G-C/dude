---
title: AG-UI and A2UI Runtime Foundation
slug: agui-a2ui-runtime
status: defined
spec_path: .dude/specs/118-agui-a2ui-runtime/spec.md
depends-on: canvas-inbox-a2ui-input, pack-mini-app-contract
work_intent: create
work_domain: code
---

# Idea: AG-UI and A2UI Runtime Foundation

## Idea

This idea is the headless runtime prerequisite split from `.dude/ideas/117-pack-mini-app-results.md` when the user accepted the two-feature plan (`record them` at `2026-12-18T03:51:35Z`).

Driving user directions preserved verbatim from `.dude/ideas/117-pack-mini-app-results.md`:

User brainstorm direction (`2026-12-18T03:14:50Z`):

> this is iteration should be done via *AG-UI and A2UI.*
>
> It should also part of the building blocks, reusable framework the mini apps concepts are built upon

User brainstorm direction (`2026-12-18T03:28:05Z`):

> continue brainstorming, Add the notes . The roadmap includes experimenting with an independent application using Dude’s core and our UI; architect the code for decoupling, making Copilot one of several options.

User brainstorm direction (`2026-12-18T03:29:24Z`):

> let's be clear the Prose Polisher is just a sample app right? to showcase the use, but later we'll build more, that's why is important to get it  right

Accepted runtime scope:

- Extract a thin Copilot host adapter from `src/extensions/dude/lib/needs-you.mjs` (currently five `send({ prompt, mode: 'immediate' })` calls plus `session.idle` handling on the session injected by `src/extensions/dude/extension.mjs`) so core modules carry zero Copilot SDK imports and Copilot is one swappable backend.
- Add a zero-dependency AG-UI 1.0 module running identically in Node and the browser (matching `a2ui.mjs`), starting with four events: `RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`, and `ACTIVITY_SNAPSHOT`.
- Add a run endpoint following AG-UI's HTTP pattern (`POST` a `RunAgentInput`, receive an SSE event stream) that carries screens in the AG-UI team's `a2ui-middleware` activity shape (`activityType: "a2ui-surface"`, cumulative `ACTIVITY_SNAPSHOT`, and user actions returned through `forwardedProps`).
- Upgrade the shared `src/extensions/dude/lib/a2ui.mjs` to official A2UI 1.0 (`@path`, `@call`, inline `createSurface.components` and `dataModel`, multiple surfaces per stream, and the `action` envelope) while accepting legacy `path` and `call` as an input alias so Inbox and its `a2ui_submit` receipts remain unchanged under existing Inbox tests.
- Add an in-memory run store keyed by thread and surface ID holding the active run and latest snapshot, applying only new operations, never overwriting user-edited fields, rejecting a second action while a run is busy, clearing state on session end or app update/removal, and writing nothing to disk.
- Register one run-bound coordinator tool so the chat prompt names only the run, `@dude` reads run input and writes A2UI operations and results through the tool, replies in chat with one status line, and the run ends with `RUN_ERROR` if the session goes idle without a result.
- Update `src/agents/dude.agent.md` instructions for mini-app runs.
- Add conformance fixtures pinned to `ag-ui-protocol/ag-ui` `main@a2fb96ee` and `a2ui-project/a2ui` `main@1dec625a`.

## Open Questions

For definition; no answer is needed to capture this idea.

No open questions remain; scope follows the user-accepted answers recorded in `.dude/ideas/117-pack-mini-app-results.md` (Open Questions 1, 2, 4, 5, and 6).

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Relationship and Delivery

- Prerequisite of `.dude/ideas/117-pack-mini-app-results.md` (`pack-mini-app-results`, the target carrying the combined end-to-end check). Both features ship together through `@dude ship pack-mini-app-results`.
- Inbox consumes the upgraded `a2ui.mjs` parser immediately without changing its `a2ui_submit` receipt flow; the AG-UI run endpoint and run-bound coordinator tool gain their first production caller when `117` ships in the same Ship run.

### Out of Scope

- Owned by `117`: Canvas rendering of declarative apps, the core-owned `dude:mini-app` catalog, Prose Polisher migration, authoring skill and documentation updates, and any UI change or mockup.
- Deferred: two-way runs for iframe apps (deferred until a real iframe app needs them), `STATE_*`, `ACTIVITY_DELTA`, and `TEXT_MESSAGE_*` events, moving Inbox onto AG-UI, and any second host adapter, standalone application, or multi-provider registry.

### Expected Touchpoints

- `src/extensions/dude/lib/ag-ui.mjs` (new): zero-dependency, host-agnostic AG-UI 1.0 protocol core and `(threadId, surfaceId)` run-store logic running identically in Node and the browser.
- `src/extensions/dude/lib/a2ui.mjs`: official A2UI 1.0 wire support with legacy `path`/`call` input alias preserving `098` Inbox compatibility.
- `src/extensions/dude/lib/needs-you.mjs` and `src/extensions/dude/extension.mjs`: extract the thin Copilot host adapter (`send` + `session.idle`) and register the single run-bound coordinator tool.
- `src/extensions/dude/lib/canvas-server.mjs`: AG-UI HTTP/SSE run endpoint and in-memory run store (existing `GET /events` SSE stream is available for invalidation).
- `src/agents/dude.agent.md`: mini-app run instructions (read input and emit results through the run-bound tool; reply in chat with one status line).
- Tests and conformance fixtures pinned to `ag-ui-protocol/ag-ui` `main@a2fb96ee` and `a2ui-project/a2ui` `main@1dec625a`. See `.dude/ideas/117-pack-mini-app-results.md` `### Upstream Findings` for full protocol notes.

### Constraints

- Zero npm dependencies; host-agnostic core with Copilot wiring isolated inside the thin host adapter.
- Flat SDK tool schemas with explicit nested `properties` and zero `oneOf`, `anyOf`, or `not` combinators.
- Offline operation, 256 KiB plain UTF-8 payload caps, zero filesystem paths or workspace writes, zero Prose Polisher-specific logic, and placeholder handles only (`@dude-pack-<pack>-<slug>`, `.github/skills/dude-pack-<pack>-<slug>/`).
- `src/extensions/dude/lib/a2ui.mjs` is bundled into Canvas `app.js`, so upgrading the parser requires rebuilding Canvas (`node scripts/dude-canvas-ui/build.mjs` then `node scripts/build-dev.mjs`), updating pinned `app.js` and `app.css` SHA-256 hashes and raw byte-size assertions (`git grep <old hash>`), and checking the `378,880 B` `gzip -9 -n` budget (`2,650 B` headroom today; recalibrate explicitly if exceeded).
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-18T03:51:35Z - brainstorm: Captured headless AG-UI and A2UI runtime prerequisite split from .dude/ideas/117-pack-mini-app-results.md after the user accepted the two-feature plan.
- 2026-12-18T10:14:02Z - define: Defined .dude/specs/118-agui-a2ui-runtime/ (spec.md, plan.md, tasks.md) for the headless AG-UI 1.0 and A2UI 1.0 runtime foundation, thin Copilot host adapter, in-memory run store, run-bound coordinator tool, and upstream conformance fixtures.
- 2026-12-18T10:27:42Z - work: Claimed T001@118a01e1 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-18T11:19:08Z - close: Closed T001@118a01e1 ([x]) on recovery attempt 2 after Coder upgraded src/extensions/dude/lib/a2ui.mjs to official A2UI 1.0 with legacy path/call alias and resolved all 5 attempt-1 review/EOF findings, independent Tester passed 7/7 checks (a2ui.test.mjs + needs-you.test.mjs 297/297, 37/37 live probe assertions, git diff --check exit 0), and independent Code Reviewer accepted.
- 2026-12-18T11:19:39Z - work: Claimed T002@118b02d2 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-18T12:09:00Z - close: Closed T002@118b02d2 ([x]) on recovery attempt 2 (address-review) after Coder created zero-dependency src/extensions/dude/lib/ag-ui.mjs and src/extensions/dude/ag-ui.test.mjs and resolved all 3 attempt-1 review findings (bounded array padding, UTF-8 BOM handling, startRun userEditedValues merge order), independent Tester passed 4/4 checks (40/40 tests, live probes, browser esbuild, whitespace clean), and independent Code Reviewer accepted.
- 2026-12-18T12:09:20Z - work: Claimed T003@118c03c3 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-18T13:01:49Z - close: Closed T003@118c03c3 ([x]) on recovery attempt 2 (address-review) after Coder extracted copilot-host-adapter.mjs, decoupled needs-you.mjs, built host-agnostic ag-ui-runs.mjs with flat-schema dude_mini_app_run, wired extension.mjs, and resolved all 4 attempt-1 review findings (cross-app surface ownership, non-destructive app_changed reconciliation, pre-callback store eviction, same-run createSurface reset messageId rotation), independent Tester passed 8/8 checks (308/308 tests, live probes, decoupling/EOF clean), and independent Code Reviewer accepted.
- 2026-12-18T13:02:19Z - work: Claimed T004@118d04b4 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-18T14:01:56Z - close: Closed T004@118d04b4 ([x]) on recovery attempt 2 after Coder added POST /api/ag-ui/runs (SSE) and GET /api/ag-ui/surfaces (rehydration) to canvas-server.mjs, fixed dynamic method lookup in copilot-host-adapter.mjs, pre-stream 503 shutdown handling, and SC-005 HTTP/SSE coverage, independent Tester passed 4/4 checks (ag-ui-runs 32/32, full canvas-server 289/289 with 0 failed, needs-you 269/269, git diff --check exit 0), and independent Code Reviewer accepted.
- 2026-12-18T14:02:27Z - work: Claimed T005@118e05a5 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-18T14:32:45Z - close: Closed T005@118e05a5 ([x]) after Coder allowlisted dude_mini_app_run, updated src/agents/dude.agent.md, rebuilt Canvas assets (app.js 1,177,470 B, combined gzip 377,945 / 379,904 B = 1,959 B headroom), projected .github/ via build-dev.mjs, and synchronized all hash/size/tool/runtime pins; independent Tester passed 7/7 checks (model-mapping 2/2, 11-file core/contract/build/release suite 819/819, Chromium A2UI+104 slice 4/4, zero build-dev drift, compose verify 20/20, dude-lint 0 failures, git diff --check exit 0), independent Code Reviewer accepted, and advisory Rubber Duck retrospective was recorded in .dude/specs/118-agui-a2ui-runtime/retrospective.md. Feature 118-agui-a2ui-runtime complete (5/5 tasks [x]; no ready task).
