---
title: Bidirectional Pack Mini-Apps on AG-UI and A2UI
slug: pack-mini-app-results
status: defined
spec_path: .dude/specs/117-pack-mini-app-results/spec.md
depends-on: pack-mini-apps, canvas-inbox-a2ui-input, agui-a2ui-runtime
work_intent: create
---

# Idea: Bidirectional Pack Mini-Apps on AG-UI and A2UI

## Idea

Add a bidirectional request/response channel for pack mini-apps so `@dude` returns structured results directly into open Canvas apps, starting with Prose Polisher. Users should review results and run follow-up passes inside the mini-app. Build this interaction layer on Agent-User Interaction Protocol (AG-UI) and Agent-to-User Interface (A2UI) as reusable framework building blocks underneath the pack mini-app model.

User brainstorm request (`2026-12-18T03:11:23Z`):

> Bidirectional request/response channel for pack mini-apps so @dude returns structured results directly into open Canvas apps (starting with Prose Polisher) instead of making chat the iteration surface

User brainstorm direction (`2026-12-18T03:14:50Z`):

> this is iteration should be done via *AG-UI and A2UI.*
>
> It should also part of the building blocks, reusable framework the mini apps concepts are built upon

User brainstorm direction (`2026-12-18T03:24:16Z`):

> more to breainstom
>
> check and explore, learn from CopilotKit/CopilotKit in adition of a2ui-project/a2ui

User brainstorm direction (`2026-12-18T03:28:05Z`):

> continue brainstorming, Add the notes . The roadmap includes experimenting with an independent application using Dude’s core and our UI; architect the code for decoupling, making Copilot one of several options.

User brainstorm direction (`2026-12-18T03:29:24Z`):

> let's be clear the Prose Polisher is just a sample app right? to showcase the use, but later we'll build more, that's why is important to get it  right

Originating problem flag on `105-pack-mini-apps` (`2026-12-18T03:06:13Z`):

> Mini-apps currently act as chat abstractions (e.g., Prose Polisher): they capture data and send it to the chat, making the chat the iteration surface, which defeats the purpose. Instead, mini-apps should send and receive responses, handling them directly, like any real app.

Observed screenshot reference: `.dude/attachments/105-pack-mini-apps/image-4.png` (723,319 bytes; referenced by path only, not copied).

## Open Questions

For definition; no answer is needed to capture this idea.
Answers 1-6 record the coordinator recommendations the user accepted with "record them" at 2026-12-18T03:51:35Z.

1. AG-UI and A2UI implementation boundary: Should Dude build an all-internal, zero-dependency AG-UI 1.0 and A2UI 1.0 core (mirroring `098`'s browser+Node pattern to stay offline and compact) instead of importing `@ag-ui/*`, `@copilotkit/*`, or `@a2ui/web_core` npm packages?
   Answer: Build the AG-UI and A2UI core in-house with zero npm dependencies, running in Node and the browser like a2ui.mjs. Do not import @ag-ui/*, @copilotkit/*, or @a2ui/web_core; they bring Zod, RxJS, and @a2ui/web_core, and Canvas has 2,650 B of gzip budget left. Start with four AG-UI events (RUN_STARTED, RUN_FINISHED, RUN_ERROR, ACTIVITY_SNAPSHOT) and add others only when an app needs them. Pin conformance fixtures to ag-ui-protocol/ag-ui main@a2fb96ee and a2ui-project/a2ui main@1dec625a to stay wire-compatible.
2. AG-UI activity contract and A2UI v1.0 wire alignment: Should the mini-app runtime adopt the `generative-ui-surface` pattern (named out-of-chat surfaces, `ACTIVITY_SNAPSHOT` plus RFC 6902 `ACTIVITY_DELTA` on `/operations/-`, `(threadId, surfaceId)` store preserving user-owned edits, and official A2UI v1.0 `{"@path":...}` / `{"@call":...}` and `action` envelopes) while keeping `098` Inbox backward-compatible, or upgrade `a2ui.mjs` to accept both wire formats?
   Answer: Upgrade the shared a2ui.mjs to official A2UI 1.0 (@path, @call, inline createSurface components and dataModel, multiple surfaces per stream, and the action envelope) and keep accepting legacy path and call as an input alias, so Inbox and its a2ui_submit receipts stay unchanged under the existing Inbox tests. Start runs through AG-UI's HTTP pattern (POST a RunAgentInput, receive an SSE event stream), so Copilot is one backend behind the endpoint. Carry screens in the AG-UI team's a2ui-middleware activity shape (activityType "a2ui-surface", cumulative ACTIVITY_SNAPSHOT, user actions returned through forwardedProps), with fixtures pinning exact fields. Use CopilotKit's experimental generative-ui-surface only as a behavior reference: key screens by thread and surface ID, apply only new operations, never overwrite user-edited fields, and reject a second action while a run is busy.
3. Mini-app architecture and `dude:mini-app` domain catalog: Should pack mini-apps support both (a) declarative A2UI mini-apps built from the Basic Catalog plus a reusable trusted `dude:mini-app` catalog (`FileDropZone`, `DiffViewer`, `CopyAction`, `DownloadAction`, `MarkdownPreview`) with zero custom HTML/JS per app and (b) custom sandboxed iframe mini-apps subscribing to the same AG-UI event and state bus over `/pack-app-bridge/bridge.mjs`? Should Prose Polisher migrate to the declarative `dude:mini-app` catalog as the flagship proof, or remain a custom iframe app on the AG-UI bridge?
   Answer: Support both app kinds. Declarative A2UI apps are the default: a pack ships a JSON surface that Canvas renders from the Basic Catalog plus a core-owned dude:mini-app catalog (FileDropZone, DiffViewer, CopyAction, DownloadAction, MarkdownPreview), with no pack HTML or JavaScript, and @dude iterates by updating the same surface, as VS Code native contributions, Slack Block Kit, and Adaptive Cards do. Iframe apps stay under the 103 contract for pack-owned custom rendering that no catalog widget covers. Migrate Prose Polisher to the declarative kind as showcase #1. Defer two-way AG-UI runs for iframe apps until the first real iframe app needs them (no production caller, no capability); keep run handling at the host level so adding it later is additive, and have the authoring docs point new apps to the declarative kind and state that iframe apps are one-way for now.
4. Chat transcript visibility (Copilot host adapter): Because this caveat comes from Copilot's `joinSession` / `session.send` adapter (not the host-agnostic AG-UI and A2UI core or future independent-app adapters), is it acceptable for Copilot-hosted AG-UI mini-app runs to still appear in the joined Copilot chat transcript (with `@dude` emitting AG-UI/A2UI updates directly to the app and posting only a one-line status in chat)?
   Answer: Yes. Copilot-hosted runs appear in the joined chat because of session.send; a future standalone-app adapter can run silently without core or app changes. Keep the chat footprint to one line: the prompt only names the run, @dude reads the run input and writes results through one run-bound tool (tool calls appear collapsed), and replies with a single status line. If the session goes idle without a result, the run ends with RUN_ERROR so the app never hangs.
5. Session state persistence across tab switches: Should Canvas retain active and latest completed `(threadId, surfaceId)` AG-UI state and A2UI surface models in session memory so switching away from `Apps` and returning rehydrates the open app (preserving user-owned edits), or reset on unmount?
   Answer: Keep it in memory. The Canvas server holds each app's active run and latest surface snapshot, so tab switches, reopening the app, and panel reloads restore it. Unsent edits live in a client store above the tab level, so they survive tab switches but not reloads. Clear state when the session ends or the app is updated or removed, and write nothing to disk.
6. Feature packaging: Should this ship as one combined feature or split into a two-feature chain (Feature A: reusable internal AG-UI 1.0 and A2UI v1.0 core, `(threadId, surfaceId)` host store, coordinator return tool, and trusted `dude:mini-app` catalog; Feature B: Canvas `Apps` integration, Prose Polisher bidirectional migration or upgrade, and `packs/authoring` plus `docs/pack-mini-apps.md` updates)?
   Answer: Split into two linked features shipped together. Feature A is the new prerequisite agui-a2ui-runtime (no UI changes, no mockup): Copilot adapter extracted from needs-you.mjs, AG-UI module and run endpoint, A2UI 1.0 upgrade with Inbox regression tests, run store, run-bound tool, @dude instructions, and conformance fixtures. Feature B is this idea (mockup approval before UI code): declarative app kind in app.json, the dude:mini-app catalog, Canvas rendering and restore, Prose Polisher migration, authoring skill and docs, and the combined end-to-end check. @dude ship pack-mini-app-results builds A, then B, after one plan approval.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Shipped Baselines and Observed Gap

- **Pack mini-apps baseline:** `.dude/specs/105-pack-mini-apps/spec.md` (`pack-mini-apps`) verified the end-to-end mini-app lifecycle across `.dude/specs/103-pack-mini-app-contract/spec.md` (`pack-mini-app-contract`) and `.dude/specs/104-canvas-pack-apps-launcher/spec.md` (`canvas-pack-apps-launcher`).
- **Reusable internal A2UI SDK baseline:** `.dude/specs/098-canvas-inbox-a2ui-input/spec.md` (`canvas-inbox-a2ui-input`) shipped a surface-agnostic, zero-dependency internal A2UI protocol core (`src/extensions/dude/lib/a2ui.mjs`) and React renderer/catalog host (`src/extensions/dude/frontend/a2ui/surface.jsx`, `src/extensions/dude/frontend/a2ui/catalog.jsx`). `098` `SC-004` verifies that this layer has zero Inbox transport or receipt dependencies and supports injected catalog extensions, making it directly reusable for mini-app surfaces.
- **Authoring documentation baseline:** `.dude/specs/115-pack-mini-app-authoring-docs/spec.md` (`pack-mini-app-authoring-docs`) added `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` and `docs/pack-mini-apps.md`.
- **Gap observed in `.dude/attachments/105-pack-mini-apps/image-4.png`:** `POST /api/pack-apps/invoke` sends a one-way `dude_canvas_pack_app_action` prompt over `session.send` and returns an immediate `sent` delivery receipt (`applied: false`). No correlated channel carries `@dude`'s run progress, shared state, or A2UI surface updates back to the open mini-app. In the screenshot, `@dude` returns the rewritten `release-notes-draft.md` Markdown and a "What I changed" list in the Copilot chat pane while Prose Polisher remains on its input form with no returned draft loaded.

### Upstream Findings (`CopilotKit/CopilotKit`, `ag-ui-protocol/ag-ui`, `a2ui-project/a2ui`)

- **Revisions inspected:** `CopilotKit/CopilotKit` `main@5ea7f883`, `ag-ui-protocol/ag-ui` `main@a2fb96ee`, and `a2ui-project/a2ui` `main@1dec625a`.
- **AG-UI 1.0 transport and event taxonomy:** Server-Sent Events (`data: <json>\n\n`) carrying lifecycle (`RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`, `STEP_STARTED`, `STEP_FINISHED`), streaming (`TEXT_MESSAGE_*`, `TOOL_CALL_*`), shared state (`STATE_SNAPSHOT`, RFC 6902 `STATE_DELTA`), activity (`ACTIVITY_SNAPSHOT`, `ACTIVITY_DELTA`), `CUSTOM`, and `RAW` events. `RunAgentInput` carries `threadId`, `runId`, `messages`, `state`, `tools`, `context`, and `forwardedProps`.
- **Two CopilotKit A2UI-over-AG-UI patterns (neither uses `CUSTOM` events):**
  - `a2ui-surface` (`@ag-ui/a2ui-middleware`): emits cumulative `ACTIVITY_SNAPSHOT` updates (`content.a2ui_operations`, `replace: true`), defaults to A2UI v0.9 (`{ path }`), and returns user actions in `forwardedProps.a2uiAction.userAction`.
  - Experimental native `generative-ui-surface` (`render_ui` + `<GenerativeUISurface id="...">`): emits `ACTIVITY_SNAPSHOT` plus RFC 6902 `ACTIVITY_DELTA` patching `/operations/-`, renders named surfaces outside the chat transcript, keys surface state by `(threadId, surfaceId)` in `surface-manager.ts` while preserving user-owned data paths against agent overwrites, enforces fail-closed caller and user-activation permissions on local `rendererOnly` functions (`dispatcher.ts`), and returns structured A2UI 1.0 actions via `forwardedProps`.
- **Official A2UI v1.0 protocol and custom catalogs (`a2ui-project/a2ui` `specification/v1_0/`):**
  - Defines six agent-to-renderer operations (`createSurface` with optional inline `components` and `dataModel`, `updateComponents`, `updateDataModel` requiring `value` with `null` for deletion, `deleteSurface`, and function RPCs) plus renderer-to-agent `{ version: "1.0", action: { name, surfaceId, sourceComponentId, timestamp, context } }` and `error`.
  - Cross-turn in-app iteration updates the same `surfaceId` through `updateComponents` and `updateDataModel` instead of creating new surfaces or dumping prose to chat.
  - Custom catalogs combine with the Basic Catalog through per-component `@catalogId` and capability negotiation (`a2uiRendererCapabilities: { "1.0": { supportedCatalogIds } }`). Domain widgets (`FileDropZone`, `DiffViewer`, `CopyAction`, `DownloadAction`, `MarkdownPreview`) run as trusted host React components implementing a `dude:mini-app` catalog, letting declarative apps avoid bespoke HTML, CSS, and JS.
- **Verified local compatibility gap in `098`'s `src/extensions/dude/lib/a2ui.mjs`:**
  - Local `a2ui.mjs` checks `version === "1.0"` but still parses v0.9 bindings (`{"path":...}`, `{"call":...}`) rather than upstream v1.0 (`{"@path":...}`, `{"@call":...}`), rejects inline `createSurface.components` and `createSurface.dataModel`, rejects progressive pre-`root` streaming, limits message sequences to one `surfaceId`, and pairs with Inbox's custom `a2ui_submit` envelope (`src/extensions/dude/lib/needs-you.mjs`) instead of v1.0 `action`.
  - Accepted runtime direction (owned by prerequisite `agui-a2ui-runtime`): upgrade `a2ui.mjs` to official A2UI 1.0 with a legacy `path`/`call` input alias so Inbox and its `a2ui_submit` receipts stay unchanged, and start AG-UI with the four-event snapshot-first subset (`RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`, `ACTIVITY_SNAPSHOT` using `activityType: "a2ui-surface"`, actions via `forwardedProps`) plus an in-memory `(threadId, surfaceId)` run store that preserves user-edited fields. Deltas (`ACTIVITY_DELTA`), state events (`STATE_*`), and `TEXT_MESSAGE_*` are deferred until an app needs them.
- **Bundle and offline fit:** Upstream CopilotKit packages depend on `@a2ui/web_core`, Zod, RxJS, and related runtime packages, whereas Canvas runs strictly offline with `2,650 B` remaining in its `378,880 B` `gzip -9 -n` ceiling. This favors an all-internal, zero-dependency, spec-aligned AG-UI 1.0 and A2UI 1.0 core plus a compact static React domain catalog bundled through esbuild.

### AG-UI and A2UI Composition for Pack Mini-Apps

AG-UI owns run lifecycle and cumulative `ACTIVITY_SNAPSHOT` (`activityType: "a2ui-surface"`) transport over HTTP/SSE (with user actions returning through `forwardedProps`, and `ACTIVITY_DELTA`, `STATE_*`, and `TEXT_MESSAGE_*` deferred), while A2UI owns declarative offline, theme-synced surfaces, data models, and bounded client-side validation/formatting on top of `098`'s catalog host.

Declarative A2UI apps are the default app kind: packs declare JSON surfaces composed from the Basic Catalog plus the core-owned `dude:mini-app` domain catalog with no pack HTML or JavaScript, starting with Prose Polisher as showcase #1. Custom sandboxed iframe apps remain on the one-way `103` contract until a real iframe app needs bidirectional AG-UI runs; keeping run handling at the host level makes adding iframe runs additive later.

### Host-Agnostic Decoupling Boundary (Roadmap Direction)

- **AG-UI and A2UI as the decoupling seam:** Keep the reusable AG-UI 1.0 protocol core, A2UI v1.0 surface engine, `(threadId, surfaceId)` state store, trusted `dude:mini-app` React catalog, Canvas frontend (`src/extensions/dude/frontend/`), and pack mini-apps (`packs/*/apps/`) strictly host-agnostic, with zero imports or assumptions from `@github/copilot-sdk`, `joinSession`, `session.send`, or Copilot transcript semantics.
- **Thin swappable agent-host transport adapter:** Isolate all Copilot-specific wiring (`joinSession`, `session.send`, Copilot tool registration, and the Copilot chat-transcript caveat) inside one thin host-transport adapter (extracted in prerequisite `agui-a2ui-runtime`) implementing a narrow agent-run transport interface (`startRun(RunAgentInput)` -> AG-UI event stream plus structured action/result submission).
- **Independent-app readiness without YAGNI violation:** Do not build a second host, standalone desktop app, or speculative multi-provider plugin registry in this two-feature chain. Keep the AG-UI/A2UI protocol modules, HTTP/SSE server routes, React UI surfaces, and pack mini-apps coupled only to that narrow host-transport interface so a future independent application using Dude's core and UI can supply its own AG-UI adapter (including silent or direct runs with zero chat transcript leakage) without rewriting mini-apps or the UI layer.

### Expected Touchpoints

- **Runtime foundation (owned by prerequisite `agui-a2ui-runtime`):** See the `.dude/ideas/` ledger with slug `agui-a2ui-runtime` for the headless runtime touchpoints (`src/extensions/dude/lib/ag-ui.mjs`, the `src/extensions/dude/lib/a2ui.mjs` A2UI 1.0 upgrade, the Copilot host adapter extracted from `src/extensions/dude/lib/needs-you.mjs` and `src/extensions/dude/extension.mjs`, the AG-UI run endpoint and in-memory store in `src/extensions/dude/lib/canvas-server.mjs`, `src/agents/dude.agent.md`, and upstream conformance fixtures).
- **Manifest rules, Canvas frontend, and Prose Polisher (this feature):**
  - `src/extensions/dude/lib/pack-apps.mjs`: manifest validation for the declarative app kind in `app.json` and `dude:mini-app` catalog capabilities, keeping one-way `103` iframe apps intact.
  - `src/extensions/dude/frontend/apps.jsx`, `src/extensions/dude/frontend/app.jsx`, and `src/extensions/dude/frontend/use-canvas-data.js`: render declarative A2UI mini-apps against the AG-UI run endpoint, restore active runs and latest server snapshots across tab switches, reopen, and panel reloads, and hold unsent user edits in a client store above the tab level without Copilot-specific assumptions.
  - `src/extensions/dude/frontend/a2ui/surface.jsx` and `src/extensions/dude/frontend/a2ui/catalog.jsx`: mount `098`'s surface-agnostic `A2uiSurface` and register core-owned trusted `dude:mini-app` domain catalog components (`FileDropZone`, `DiffViewer`, `CopyAction`, `DownloadAction`, `MarkdownPreview`) with fail-closed local action permissions and zero Inbox or Copilot coupling.
  - `packs/writing/apps/dude-pack-writing-prose-polisher/`: migrate Prose Polisher to the declarative app kind as showcase #1, iterating inside the open surface with revised prose, change notes, Before/After diff, and follow-up pass controls.
- **Authoring docs, skills, and verification (this feature):**
  - `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` and `docs/pack-mini-apps.md`: document declarative A2UI apps as the default, the `dude:mini-app` catalog, and one-way `103` iframe apps, then project authoritative edits under `packs/authoring/` with `compose refresh authoring`.
  - Tests covering declarative manifest validation, `dude:mini-app` catalog widgets, Canvas rendering and restore behavior, Prose Polisher migration, and the combined end-to-end check across `agui-a2ui-runtime` and `pack-mini-app-results`.

### Copilot Host Adapter Transcript Constraint

Under the Copilot host adapter, Canvas joins the host Copilot session through `joinSession` (`src/extensions/dude/extension.mjs`) and dispatches runs through `session.send` (`src/extensions/dude/lib/needs-you.mjs`). Because the joined Copilot extension SDK exposes no silent turn channel, Copilot-hosted runs appear in the joined chat transcript; this constraint belongs solely to the Copilot host adapter, not the host-agnostic AG-UI and A2UI core or future standalone-app adapters. Accepted mitigation (implemented in `agui-a2ui-runtime`): send a pointer prompt that names only the run, have `@dude` read run input and write A2UI operations and results through one run-bound tool (collapsed in chat), reply in chat with a single status line, and end the run with `RUN_ERROR` if the session goes idle without a result.

### Applicable Guardrails and Constraints

- **Prose Polisher as reference showcase #1 (zero special-casing in core):** Prose Polisher is a real shipped pack mini-app inside `packs/writing` that validates the AG-UI and A2UI framework end to end as the first reference showcase. Core runtime modules (`src/extensions/dude/lib/ag-ui.mjs`, `src/extensions/dude/lib/a2ui.mjs`, the `(threadId, surfaceId)` state store, the host-transport adapter, the Canvas `Apps` host, and the reusable `dude:mini-app` catalog) must contain zero Prose Polisher-specific schemas, field names, copy, or branches; every capability Prose Polisher uses must work identically for any future pack mini-app built on the same framework.
- **Offline CSP and non-destructive caps:** Preserve the opaque offline iframe sandbox (`sandbox="allow-scripts"`) for one-way `103` iframe apps, offline CSP (excluding A2UI `Image`, `Video`, `AudioPlayer`, and `openUrl`), fail-closed caller/user-activation checks on local renderer actions, 256 KiB plain UTF-8 text payload caps (`320 KiB` invoke body), zero filesystem paths or direct workspace writes, and zero automatic replay of uncertain sends.
- **Flat SDK tool schemas:** Keep Copilot SDK tool parameters as flat `type: "object"` trees with explicit nested `properties` and zero `oneOf`, `anyOf`, or `not` combinators (host runtimes such as Gemini collapse union schemas), keeping runtime parsers authoritative.
- **Mandatory UI mockup approval:** Any material visual or interaction change to Canvas `Apps` or Prose Polisher requires a mockup approved through the design lane (`design_status`: `exploring` -> `proposed` -> `approved`) before editing UI source.
- **Handle and skill hygiene:** Use placeholder references only (`@dude-pack-<pack>-<slug>`, `.github/skills/dude-pack-<pack>-<slug>/`); include zero concrete uninstalled `@dude-pack-*` handles.
- **Canvas bundle budget and asset pins:** `scripts/dude-canvas-ui/build.test.mjs` enforces a combined `app.js` + `app.css` `gzip -9 -n` ceiling of `370 KiB` (`378,880 B`), with the shipped bundle currently at `376,230 B` (`2,650 B` remaining). This feature will exceed the `2,650 B` headroom, so definition must measure the real increase and recalibrate the ceiling deliberately (as commit `4a76b9e` did). Keep multi-hundred-byte margin for macOS BSD vs. Linux GNU `gzip` parity, rebuild Canvas assets with `node scripts/dude-canvas-ui/build.mjs` followed by `node scripts/build-dev.mjs`, and update every pinned `app.js` and `app.css` SHA-256 hash and raw byte-size assertion (`git grep <old hash>`).
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-18T03:11:23Z - brainstorm: Captured first draft for bidirectional pack mini-app request/response results following spec-gap flag on 105-pack-mini-apps.
- 2026-12-18T03:14:50Z - brainstorm: Incorporated user direction to build bidirectional mini-app iteration on AG-UI and A2UI as reusable mini-app framework building blocks, added canvas-inbox-a2ui-input prerequisite, and updated open questions.
- 2026-12-18T03:24:16Z - brainstorm: Incorporated verified upstream findings from CopilotKit/CopilotKit, ag-ui-protocol/ag-ui, and a2ui-project/a2ui (including local a2ui.mjs v0.9-vs-v1.0 drift, generative-ui-surface ACTIVITY_SNAPSHOT/DELTA pattern, and dude:mini-app custom catalog building blocks) and sharpened open questions.
- 2026-12-18T03:28:05Z - brainstorm: Added roadmap note to architect the AG-UI + A2UI mini-app core and UI for host decoupling so Copilot is one swappable adapter alongside a future independent Dude core + UI application.
- 2026-12-18T03:29:24Z - brainstorm: Clarified that Prose Polisher is a real reference showcase app proving the reusable AG-UI + A2UI framework, with zero Prose Polisher-specific logic allowed in core building blocks.
- 2026-12-18T03:51:35Z - brainstorm: Recorded user-accepted answers to Open Questions 1-6 (in-house zero-dependency AG-UI and A2UI core, official A2UI 1.0 with legacy alias over AG-UI a2ui-surface snapshots, declarative-first apps with Prose Polisher as showcase #1, one-line Copilot chat footprint, in-memory run restore, and a two-feature split), aligned notes, and added prerequisite agui-a2ui-runtime.
- 2026-12-18T14:33:15Z - define: Defined design-shaped package .dude/specs/117-pack-mini-app-results/ (spec.md with design_status: exploring, plan.md, tasks.md) covering declarative A2UI pack mini-apps, the core-owned dude:mini-app catalog, Canvas AG-UI bidirectional run host with tab/reload restore, Prose Polisher declarative migration, authoring docs/skill updates, and the combined end-to-end check.
- 2026-12-18T16:47:14Z - design: Settled .dude/specs/117-pack-mini-app-results/spec.md to design_status: proposed for Round 3 canonical preview .dude/specs/117-pack-mini-app-results/design/declarative-mini-apps.html (59,167 B, sha256:24e539c84203a71b0ded587d7b83d1db1d8e1319036c0602aeb932b61c08ee42; Round 1 and Round 2 preserved under design/variants/) after independent Tester (159/159 pass) and Reviewer (APPROVE) verification.
- 2026-12-18T17:16:27Z - design: Recorded explicit user approval in .dude/specs/117-pack-mini-app-results/spec.md (design_status: approved for Round 3 declarative-mini-apps.html, sha256:24e539c84203a71b0ded587d7b83d1db1d8e1319036c0602aeb932b61c08ee42, preserving the shipped Canvas left rail completely unchanged).
- 2026-12-18T17:17:00Z - work: Claimed T001@f1a7c201 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-18T17:57:40Z - close: Closed T001@f1a7c201 ([x]) after Coder implemented shared zero-Node mini-app-catalog.mjs, additive kind:declarative validation across pack-app/pack-apps/compose/lint, all 6 Feature 118 retrospective runtime polish items, rebuilt app.js (combined gzip 378,357 / 379,904 B = 1,547 B headroom), projected .github/, and synced pins; independent Tester passed 8/8 checks (614/614 core/catalog/pack-app/compose/lint tests, 96/96 build/release tests, clean browser esbuild, zero build-dev drift, compose verify 20/20, dude-lint 0 failures, whitespace clean), and independent Code Reviewer accepted.
- 2026-12-18T17:57:59Z - work: Claimed T002@b4d9e812 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-18T19:36:27Z - close: Closed T002@b4d9e812 ([x]) on recovery attempt 3 after shadcn UI Specialist and Coder implemented DeclarativeAppHost, core-owned dude:mini-app React catalog (mini-app-catalog.jsx), @catalogId/maxStringBytes support in surface.jsx/catalog.jsx, AG-UI SSE/rehydration in use-canvas-data.js, above-tab declarativeDrafts in app.jsx (preserving shipped Rail byte-identical), rebuilt Canvas assets (combined gzip 397,787 / 399,360 B = 1,573 B headroom), synced pins, and resolved all attempt-1/attempt-2 review/test findings; independent Tester passed 13/13 checks (96/96 build/release, 6/6 Chromium 098|A2UI|104|105, live Chromium verification of data-only SSE, bounded rehydration, post-reload userEditedPaths, all 3 session-reset paths, forced-colors pressed focus ring, Rail parity, zero build-dev drift, dude-lint 0 failures), and independent Code Reviewer accepted.
- 2026-12-18T19:36:48Z - work: Claimed T003@c8e2d943 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-18T20:05:54Z - close: Closed T003@c8e2d943 ([x]) after Skill Smith updated packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md for declarative-first A2UI mini-apps and dude:mini-app catalog, independent Tester passed 5/5 checks (inline starter app.json+surface.json passed live parsePackAppManifest/parseA2uiMessages/validateMiniAppSurfaceCapabilities with 0 errors, compose verify 20/20, dude-lint 0 failures, current-format-contract 248/248, git diff --check exit 0), and independent Reviewer accepted.
- 2026-12-18T20:06:09Z - work: Claimed T004@d3f6a514 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-18T22:23:49Z - close: Closed T004@d3f6a514 ([x]) on recovery attempt 3 and completed Feature 117 (pack-mini-app-results) with Design Close classification "Matches approved spec" against approved canonical mockup .dude/specs/117-pack-mini-app-results/design/declarative-mini-apps.html (sha256:24e539c84203a71b0ded587d7b83d1db1d8e1319036c0602aeb932b61c08ee42, preserving the shipped Canvas left rail byte-identical). Migrated Prose Polisher to declarative app.json+surface.json (deleting index.html, styles.css, app.mjs), updated docs/pack-mini-apps.md, projected authoring without touching profile.md, added combined 118+117 real-pack Chromium E2E and Design Close parity audit, fixed DiffViewer empty state and setPaths optional when guard, and converted pack-app.mjs extension imports to conditional top-level await dynamic ESM imports failing closed in skills-only environments. Independent Tester passed 10/10 checks (5,634 freshly run tests with 0 failures: 278/278 targeted pack-app/publish-first-capture/compose/lint/pack-apps, 2/2 model-mapping-falsifier, 289/289 full canvas-server, 3,837/3,837 across 83 remaining non-browser Darwin-compatible suites, 1,224/1,224 dude-work, 4/4 Chromium 104|105|117 alongside attempt 2 full 183/183 Chromium on unchanged app.js/app.css, 20/20 compose verify, 0 dude-lint failures, 0 repetition.mjs overlaps, zero build-dev drift), independent Code Reviewer accepted (0 findings) including combined 118+117 outcome (US5, SC-001..SC-007), and advisory Rubber Duck Retrospective completed.
