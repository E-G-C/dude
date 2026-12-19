# Feature Specification: AG-UI and A2UI Runtime Foundation

**Feature**: `118-agui-a2ui-runtime`
**Owner Ledger**: `.dude/ideas/118-agui-a2ui-runtime.md`
**Scope Boundary**: Headless runtime foundation only. Zero visual interface edits and no UI mockup approval gate; visual rendering, the domain component catalog, and sample-app migration belong to `pack-mini-app-results` (`117`).

## Overview

Pack mini-apps currently invoke Dude one way, returning output in the chat transcript while the open app stays static. This feature builds the reusable, host-agnostic runtime underneath bidirectional mini-apps using two open protocols: Agent-User Interaction Protocol (AG-UI) 1.0 for run lifecycle and streamed updates, and Agent-to-User Interface (A2UI) 1.0 for declarative surfaces and structured user actions.

The runtime upgrades Dude's internal A2UI core to official A2UI 1.0 while keeping existing Inbox structured input and `a2ui_submit` receipts unchanged. It introduces a zero-dependency AG-UI 1.0 protocol core, an in-memory per-surface run store that preserves user edits and restores state across panel reloads, a thin swappable host session adapter that isolates Copilot-specific transport from core modules, a single run-bound coordinator tool that keeps the chat footprint to one status line, and conformance fixtures pinned to upstream protocol revisions. Every capability is generic across pack mini-apps and contains zero sample-app-specific logic.

## User Scenarios & Testing

### User Story 1 - Official A2UI 1.0 Wire Support with Inbox Compatibility (Priority: P1)

A Dude surface consumer or mini-app runtime parses and validates official A2UI 1.0 payloads, including `@path` bindings, `@call` expressions, inline surface initialization, multiple surfaces per message stream, per-component `@catalogId` declarations, explicit `null` data-model deletions, and renderer-to-agent `action` envelopes, while existing Inbox requests using legacy `path` and `call` keys continue to pass unchanged.

**Why this priority**: Declarative mini-apps and upstream conformance depend on official A2UI 1.0 wire semantics, and Inbox is already a live production consumer that must keep working without regressions.

**Independent Test**: Run the A2UI protocol test suite directly against official A2UI 1.0 single-surface and multi-surface message streams, inline initialization, `@catalogId` composition, `null` deletion, `action` envelopes, mixed-alias rejections, offline exclusions, and the full existing Inbox validation and receipt suite without starting a browser.

**Acceptance Scenarios**:

1. **Given** an A2UI 1.0 surface using `{"@path": "/draft/text"}` bindings and `{"@call": "formatString", "args": {...}}` expressions across labels, values, checks, and actions, **When** the A2UI core parses and evaluates it, **Then** every binding resolves against the data model and every validation and formatting function produces the exact expected result.
2. **Given** a `createSurface` message containing inline `components` and inline `dataModel`, **When** the A2UI core processes it, **Then** the surface initializes with those components and data-model values without requiring separate follow-up messages.
3. **Given** an A2UI 1.0 message stream that creates and updates two distinct `surfaceId` values and deletes one of them, **When** the multi-surface parser processes the stream, **Then** each surface maintains its own isolated component graph and data model, deleted surfaces are reported as removed, and single-surface Inbox parsing continues to reject multi-surface envelopes as before.
4. **Given** an `updateDataModel` message with an explicit `value: null` targeting a non-root pointer or targeting the root pointer, **When** applied to a surface data model, **Then** the non-root key is deleted from its parent object and a root `null` clears the data model to an empty object, while an `updateDataModel` missing `value` is refused.
5. **Given** a component carrying `@catalogId` alongside Basic Catalog components in the same surface, **When** parsed against a registry declaring that catalog, **Then** the component validates under its declared catalog; when parsed against a registry lacking that catalog, a non-root component degrades calmly in place under partial degradation without blocking sibling controls, and excluded offline capabilities (`Image`, `Video`, `AudioPlayer`, `openUrl`) remain impossible to enable in any catalog.
6. **Given** a renderer-to-agent `action` envelope (`version: "1.0"`, `action: { name, surfaceId, sourceComponentId, timestamp, context }`), **When** validated, **Then** valid bounded actions pass and surface-bound validation confirms matching `surfaceId` and declared non-excluded actions, while legacy Inbox `path`/`call` surfaces and `a2ui_submit` receipts remain 100% compatible.

---

### User Story 2 - Zero-Dependency AG-UI 1.0 Core and In-Memory Surface Run Store (Priority: P1)

A runtime host or client validates AG-UI 1.0 `RunAgentInput` requests and four-event streams (`RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`, and `ACTIVITY_SNAPSHOT` carrying `activityType: "a2ui-surface"`), encodes and parses Server-Sent Events (SSE) frames identically in server and browser environments, and maintains per-`(threadId, surfaceId)` in-memory state that applies only new operations, protects user-edited fields, rejects overlapping runs, and clears on session end or app update and removal.

**Why this priority**: Shared, dependency-free AG-UI framing and deterministic surface state management form the core contract between the host runtime and future browser UI surfaces.

**Independent Test**: Exercise the AG-UI protocol validator, incremental SSE parser, and `(threadId, surfaceId)` run store directly in unit tests with valid and invalid inputs, fragmented SSE chunks, concurrent action attempts, overlapping user edits, session shutdown, and app revision changes, confirming zero external dependencies and zero filesystem writes.

**Acceptance Scenarios**:

1. **Given** a valid AG-UI 1.0 `RunAgentInput` carrying `threadId`, `runId`, `messages`, `state`, `tools`, `context`, and `forwardedProps` (including an A2UI user action and verified app metadata), **When** validated, **Then** the input is accepted; any payload with unsupported keys, prototype-pollution keys, caller-supplied filesystem path keys on app payloads, or byte size past the runtime cap is refused.
2. **Given** AG-UI 1.0 events of types `RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`, and `ACTIVITY_SNAPSHOT` (`activityType: "a2ui-surface"`, cumulative `content.a2ui_operations`, `replace: true`), **When** encoded to SSE `data: <json>\n\n` frames and parsed back across arbitrary chunk boundaries, **Then** each event round-trips losslessly, while deferred or unknown event types (`STATE_*`, `ACTIVITY_DELTA`, `TEXT_MESSAGE_*`, `CUSTOM`, `RAW`) are rejected deterministically.
3. **Given** a `(threadId, surfaceId)` store entry that already applied operations `0..k-1` and records user-edited JSON pointers (such as `/draft/body`), **When** a cumulative `ACTIVITY_SNAPSHOT` arrives with operations `0..m` (`m > k-1`) including an agent update targeting `/draft/body`, an ancestor `/draft`, or a descendant `/draft/body/note`, **Then** the store applies only the new operations `k..m` and preserves the user-edited value at `/draft/body` untouched while accepting updates to unrelated fields.
4. **Given** a `(threadId, surfaceId)` entry with an active run in progress, **When** a second run starts for the same `(threadId, surfaceId)`, **Then** the store rejects the second run as busy without mutating the active run or queueing behind it.
5. **Given** stored surface snapshots for an installed app across one or more threads, **When** the session ends or the app's installed revision changes or the app is removed, **Then** the affected entries are evicted from memory immediately and zero state is written to disk.

---

### User Story 3 - Thin Swappable Host Session Adapter (Priority: P1)

Core handoff and AG-UI runtime modules interact with an agent session strictly through a narrow, host-agnostic session transport contract rather than directly importing or calling Copilot SDK APIs, so Copilot is one swappable backend and a future independent application can supply its own silent or direct adapter without changing core modules or mini-apps.

**Why this priority**: Decoupling core runtime logic from Copilot prevents host-specific assumptions from spreading into the AG-UI/A2UI protocol layer or future mini-apps.

**Independent Test**: Inspect core runtime modules to verify zero Copilot SDK imports or direct session-send calls, verify the extracted Copilot adapter preserves all existing handoff and session-guard tests, and run a complete AG-UI mini-app run through a standalone non-Copilot test adapter with zero chat-transcript dependencies.

**Acceptance Scenarios**:

1. **Given** the core protocol, handoff, run-coordinator, and local server modules, **When** inspected statically and executed in tests, **Then** none import the Copilot SDK or invoke host-specific send, queue, or event shapes directly; all Copilot session wiring lives solely inside the thin Copilot host adapter.
2. **Given** a Copilot host session wrapped by the thin Copilot host adapter, **When** existing Inbox, capture, import, lifecycle, pack-app, and New Work handoffs execute, **Then** every existing session-guard, idle-boundary, queue-check, uncertain-delivery, and shutdown behavior passes identically.
3. **Given** a custom non-Copilot host adapter implementing only the narrow session transport interface, **When** bound to the AG-UI run coordinator and exercised end to end, **Then** a mini-app run starts, reads input, emits A2UI 1.0 snapshots, and finishes cleanly without any Copilot session object, Copilot event names, or chat transcript.

---

### User Story 4 - AG-UI Run Transport, Single Run-Bound Coordinator Tool, and Safe Termination (Priority: P1)

A Canvas client starts a mini-app run by posting an AG-UI `RunAgentInput` to the loopback server and consuming the streamed SSE events; the coordinator reads input and returns A2UI 1.0 surface updates through one flat-schema run-bound tool while keeping the Copilot chat footprint to a minimal pointer prompt and one status line; tab switches and panel reloads rehydrate the active run and latest snapshot from server memory; and any session idle, abort, error, or shutdown without a result terminates the run with `RUN_ERROR`.

**Why this priority**: This transport and tool loop is the headless bidirectional channel that downstream declarative mini-apps consume.

**Independent Test**: Start an in-process loopback Canvas server bound to a mock host session and an installed fixture mini-app; post `RunAgentInput` to the AG-UI run endpoint, verify the minimal pointer prompt contains no dropped file contents, invoke the run-bound tool (`read`, `emit`, `finish`, and `fail`), verify streamed SSE events and snapshot rehydration across client disconnect, and verify guaranteed `RUN_ERROR` termination when the session goes idle without finishing.

**Acceptance Scenarios**:

1. **Given** a valid installed pack mini-app with a matching declaration revision and an idle host session, **When** a same-origin client posts an AG-UI `RunAgentInput` to the run endpoint, **Then** the server verifies pack authority, declaration revision, declared routes, mode, text bounds, and dropped-file safety before streaming `RUN_STARTED`, dispatches a minimal pointer prompt naming only the run identity and app (containing zero raw user prose or dropped file contents), streams every validated `ACTIVITY_SNAPSHOT` emitted through the run-bound tool, and closes the stream with `RUN_FINISHED`.
2. **Given** an active run, **When** the coordinator invokes the single run-bound tool (`read`, `emit`, `finish`, or `fail`) with the exact active `runId` and matching session/workspace identity, **Then** `read` returns the verified routes, mode, literal user input, read-only dropped file copies, user action, and current surface snapshot; `emit` validates and broadcasts A2UI 1.0 operations while preserving user-edited paths; `finish` emits any final operations and ends the run with `RUN_FINISHED`; and `fail` ends the run with `RUN_ERROR`.
3. **Given** a call to the run-bound tool with an unknown, already-finished, or cross-session `runId`, an invalid or oversized A2UI operation, a foreign `surfaceId`, or an app whose installed revision changed mid-run, **When** the tool executes, **Then** the runtime refuses the call without mutating state (and terminates the run with `RUN_ERROR` if the app was refreshed or removed mid-run).
4. **Given** an active run whose SSE client disconnects (such as on a tab switch or panel reload), **When** the client queries the read-only surface state endpoint for `(threadId, surfaceId)`, **Then** the server returns the active run state (or latest completed run outcome) and the latest cumulative `ACTIVITY_SNAPSHOT` and data model from memory, clearing stale entries first if the app was updated or removed.
5. **Given** an active run where the host session transitions to idle without calling `finish` or `fail` (or encounters abort, session error, workspace change, or shutdown), **When** that host event arrives, **Then** the runtime immediately emits `RUN_ERROR`, closes the active SSE stream, clears the active run lock while keeping the last valid snapshot intact (unless the session ended), and notifies Canvas invalidation subscribers so the app never hangs.
6. **Given** the coordinator's agent instructions, **When** a mini-app run pointer prompt arrives, **Then** the instructions direct the coordinator to read run input through the run-bound tool, route strictly through verified declared pack or core targets without writing workspace files, emit A2UI 1.0 results and completion through the run-bound tool, and reply in chat with one concise status line.

---

### User Story 5 - Pinned Upstream Conformance and Core Genericity Verification (Priority: P2)

Maintainers run automated conformance tests pinned to `ag-ui-protocol/ag-ui` `main@a2fb96ee` and `a2ui-project/a2ui` `main@1dec625a` alongside core projection, release-parity, and offline bundle checks, confirming wire alignment, Inbox regression safety, and zero sample-app-specific logic inside core runtime modules.

**Why this priority**: Pinned fixtures prevent silent wire drift from upstream AG-UI and A2UI specifications and verify that the framework remains generic before downstream UI work builds on it.

**Independent Test**: Run the full conformance, Inbox, host-adapter, loopback-server, agent-projection, dev-bundle, release-bundle, and offline asset-budget verification suites with zero failures and zero dev-bundle drift.

**Acceptance Scenarios**:

1. **Given** conformance fixtures pinned to `a2ui-project/a2ui` `main@1dec625a` and `ag-ui-protocol/ag-ui` `main@a2fb96ee`, **When** the conformance suites execute, **Then** every official A2UI 1.0 operation, binding, catalog attribute, `null` deletion, and `action` envelope and every AG-UI 1.0 `RunAgentInput`, four-event shape, `a2ui-surface` snapshot, `forwardedProps` action, and SSE frame matches its pinned fixture.
2. **Given** all core runtime modules created or updated by this feature, **When** inspected and tested, **Then** they contain zero Prose Polisher-specific schemas, field names, copy, or branches, zero npm runtime dependencies, zero union combinators (`oneOf`, `anyOf`, `not`) in tool parameter schemas, and zero edits to Canvas visual frontend files.
3. **Given** the upgraded shared A2UI module bundled into the offline Canvas asset, **When** assets are rebuilt, dev and release bundles are projected, and verification runs, **Then** all pinned asset digests, byte sizes, offline gzip budget headroom, agent projections, and release parity assertions pass with zero drift.

---

## Edge Cases

| Condition | Required behavior |
| --- | --- |
| Object mixes `@path` with `path`, or `@call` with `call` | Refuse as an invalid component/expression; accept only one canonical or legacy key per expression object. |
| `updateDataModel` omits `value` or sets `value: null` | Refuse missing `value` as invalid; treat explicit `null` as key deletion at a non-root pointer and root reset to `{}` at `'/'` or `''`, without altering direct pointer-write semantics for Inbox form values. |
| Agent snapshot writes to an ancestor or descendant of a user-edited pointer | Apply the agent's changes to sibling keys while preserving every protected user-edited pointer value unchanged. |
| Second AG-UI run posted for `(threadId, surfaceId)` while a run is active | Refuse before starting a stream (`run_busy` conflict) without cancelling, overwriting, or queueing behind the active run. |
| Host session has a pending human waiter, queued outside input, active send exclusion, or non-idle state | Refuse run admission before streaming (`blocked_by_pending`, `busy`, or `unavailable`) under the same session safety rules as existing handoffs. |
| Host session goes idle without calling `finish` or `fail`, or emits abort, error, workspace change, or shutdown mid-run | Emit `RUN_ERROR` immediately, close the SSE stream, release the active run lock (retaining prior valid snapshot unless session ended), and publish an invalidation hint. |
| SSE client disconnects (tab switch or reload) during an active run | Detach only that subscriber; keep the run and its store entry alive so the client can rehydrate active run state and latest snapshot on return. |
| Pack mini-app is refreshed (revision changes) or removed before or during a run | Clear stored entries for that app immediately; refuse new runs with stale or not-found errors and terminate an in-flight run with `RUN_ERROR` on revision mismatch. |
| Cross-origin, opaque sandbox, non-JSON, oversized (`> 320 KiB` request or `> 256 KiB` payload), or unsafe-key/path-key request to AG-UI endpoints | Refuse before admission with an explicit closed error classification and zero side effects. |
| Canvas bundle update write gate is closed (`applying` or `new_session_required`) | Refuse new AG-UI runs as a gated conflict before and after reading the request body, matching all other gated Canvas actions. |
| Deferred AG-UI event (`STATE_*`, `ACTIVITY_DELTA`, `TEXT_MESSAGE_*`, `CUSTOM`, `RAW`) | Reject deterministically as an unsupported event type rather than silently ignoring or partially processing it. |
| Excluded A2UI capability (`Image`, `Video`, `AudioPlayer`, `openUrl`) in default or custom `@catalogId` | Never allow re-enabling in any catalog; degrade non-root excluded components under partial degradation and reject `openUrl` execution under Canvas's offline policy. |

## Requirements

### Functional Requirements

- **FR-001 (A2UI 1.0 Bindings & Legacy Alias)**: The shared A2UI core MUST accept official A2UI 1.0 `{"@path": "<pointer>"}` path bindings and `{"@call": "<fn>", "args"?: {...}, "returnType"?: "..."}` function calls across dynamic values, checks, and button actions, while continuing to accept legacy `{"path": ...}` and `{"call": ...}` as input aliases so existing Inbox surfaces and `a2ui_submit` receipts work unchanged. Mixed `@path`/`path` or `@call`/`call` keys on the same object MUST be refused.
- **FR-002 (A2UI 1.0 Operations, Multi-Surface Streams & Catalog Composition)**: The shared A2UI core MUST support inline `components` and `dataModel` on `createSurface`, explicit `value: null` key deletion (and root reset) with required `value` on `updateDataModel`, per-component `@catalogId` resolution and capability reporting (`supportedCatalogIds`), multi-surface message streams (including optional pre-`root` progressive accumulation) via a dedicated multi-surface entry point while preserving single-surface enforcement on existing Inbox parsing, and official A2UI 1.0 renderer-to-agent `action` envelope construction and validation.
- **FR-003 (Offline Security Preservation in A2UI)**: Offline exclusions (`Image`, `Video`, `AudioPlayer`, and `openUrl`), linear-time regex evaluation, prototype-safe key/pointer checks, and structural size/depth/count limits from `.dude/specs/098-canvas-inbox-a2ui-input/spec.md` MUST remain enforced across both Basic Catalog and custom `@catalogId` registries.
- **FR-004 (Zero-Dependency AG-UI 1.0 Protocol Core)**: The runtime MUST provide a pure, zero-dependency AG-UI 1.0 module running identically in server and browser environments without runtime-specific built-ins, validating `RunAgentInput` (including `forwardedProps` actions and app metadata) and exactly four AG-UI 1.0 event types (`RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`, and `ACTIVITY_SNAPSHOT` with `activityType: "a2ui-surface"`, cumulative `content.a2ui_operations`, and `replace: true`), rejecting deferred or unknown event types, and providing lossless SSE encoding and chunk-safe parsing.
- **FR-005 (In-Memory `(threadId, surfaceId)` Run Store)**: The runtime MUST maintain an in-memory store keyed strictly by `(threadId, surfaceId)` holding the active run, latest terminal run outcome, latest cumulative `ACTIVITY_SNAPSHOT`, parsed surface/data model, applied operation count, and protected user-edited JSON pointers. The store MUST apply only new operations beyond the already-applied count, NEVER overwrite protected user-edited fields (including across ancestor or descendant updates), refuse a second concurrent run while a run is active (`run_busy`), enforce bounded surface and operation caps, clear affected entries on session end, workspace change, or app update/removal, and perform zero disk writes.
- **FR-006 (Thin Swappable Host Session Adapter)**: All Copilot-specific session send (`send` with immediate mode), queue inspection, idle-metadata probing, and event-shape translation MUST be extracted into one thin host adapter implementing a narrow host-agnostic session transport contract. Core protocol, handoff, run-coordinator, and local server modules MUST carry zero Copilot SDK imports or direct Copilot session calls so a different host backend can replace Copilot without modifying core modules or mini-apps.
- **FR-007 (AG-UI HTTP/SSE Run & Rehydration Endpoints)**: The local loopback server MUST expose a same-origin, write-gated AG-UI run endpoint accepting `POST` `RunAgentInput` JSON (`<= 320 KiB` request body, `<= 256 KiB` plain UTF-8 text/file/operation payloads) and streaming SSE `data: <json>\n\n` events, plus a read-only surface state endpoint returning in-memory active run and latest snapshot state for `(threadId, surfaceId)` rehydration across tab switches, app reopens, and panel reloads. Both endpoints MUST enforce loopback `Host`, same-origin/trust guards (rejecting opaque sandbox origins), and invalidation hints on the existing server event stream without putting payload data in invalidation notices.
- **FR-008 (Pack Mini-App Authority & Safety Reuse)**: Every pack mini-app AG-UI run MUST reuse `.dude/specs/103-pack-mini-app-contract/spec.md` server-side verification of installed-pack profile authority, exact declaration revision, declared same-pack or core routes, declared mode membership, bounded plain UTF-8 text input, read-only dropped-file allowlist and caps, and rejection of any caller-supplied filesystem path, command, or write-target fields before dispatching to the host session.
- **FR-009 (Single Flat-Schema Run-Bound Coordinator Tool)**: The runtime MUST register one run-bound coordinator tool supporting bounded `read`, `emit`, `finish`, and `fail` operations bound strictly to the exact active `runId`, session, workspace, surface, and verified app revision. Its published parameter schema MUST be a frozen flat object tree with explicit nested properties and zero `oneOf`, `anyOf`, or `not` combinators, and zero filesystem path or command fields.
- **FR-010 (Minimal Chat Footprint & Guaranteed Termination)**: Under the Copilot host adapter, the dispatched run prompt MUST be a concise pointer naming only the run identity and app (never embedding dropped file bytes or bulk user input), and coordinator instructions MUST direct the coordinator to read input and emit A2UI 1.0 results through the run-bound tool and reply in chat with one concise status line. If the host session transitions to idle without calling `finish` or `fail`, or aborts, errors, changes workspace, shuts down, or fails dispatch, the runtime MUST terminate the run with `RUN_ERROR` and close its active SSE stream so the app never hangs.
- **FR-011 (Coordinator Agent Instructions & Tool Projection)**: The coordinator agent definition MUST declare access to the run-bound mini-app tool and include concise instructions for handling mini-app run pointer prompts strictly through verified declared routes, non-destructive tool outputs, and one-line chat replies, with agent projection and release tests updated to project and verify the tool grant cleanly.
- **FR-012 (Pinned Upstream Conformance & Core Genericity)**: Automated conformance tests MUST pin wire fixtures to `ag-ui-protocol/ag-ui` `main@a2fb96ee` and `a2ui-project/a2ui` `main@1dec625a`. Core runtime modules MUST contain zero Prose Polisher-specific logic, schemas, field names, or branches, and all authored guidance MUST use placeholder handles only (`@dude-pack-<pack>-<slug>`, `.github/skills/dude-pack-<pack>-<slug>/`).
- **FR-013 (Headless Boundary & Offline Asset Parity)**: This feature MUST make zero edits to Canvas visual frontend views or styling (requiring no UI mockup). Because the shared A2UI module is bundled into the committed offline Canvas runtime asset, the feature MUST rebuild the offline asset, synchronize development and release projections, update all pinned asset digests and size assertions, and preserve positive compressed-size budget headroom across platforms.

### Key Entities

- **A2UI 1.0 Message Stream**: An ordered list of version `1.0` operations (`createSurface` with optional inline `components` and `dataModel`, `updateComponents`, `updateDataModel` with explicit `null` deletion, and `deleteSurface`) capable of managing one or more named surfaces and multi-catalog components (`@catalogId`).
- **A2UI 1.0 Action Envelope**: A version `1.0` renderer-to-agent event (`{ version: "1.0", action: { name, surfaceId, sourceComponentId, timestamp, context } }`) carrying a validated user interaction from a surface control back to the host.
- **AG-UI 1.0 Run Input & Four-Event Stream**: A `RunAgentInput` request (`threadId`, `runId`, `messages`, `state`, `tools`, `context`, `forwardedProps`) paired with a streamed sequence of `RUN_STARTED`, zero or more cumulative `ACTIVITY_SNAPSHOT` (`activityType: "a2ui-surface"`) events, and exactly one terminal `RUN_FINISHED` or `RUN_ERROR` event framed as SSE `data: <json>\n\n`.
- **Surface Run Store Entry**: An in-memory record keyed by `(threadId, surfaceId)` holding verified app identity and revision, active run lock, latest terminal run outcome, latest cumulative `ACTIVITY_SNAPSHOT`, applied operation cursor, merged data model, and protected user-edited JSON pointers.
- **Host Session Adapter**: The narrow transport boundary (`sessionId`, immediate prompt send, pending-queue read, optional idle probe, and normalized host lifecycle events) isolating Copilot SDK mechanics from host-agnostic core modules.
- **Run-Bound Coordinator Tool Call**: An authenticated coordinator tool invocation (`read`, `emit`, `finish`, or `fail`) bound to one live `runId` and active surface, mediating all untrusted input reads and validated A2UI 1.0 surface writes without exposing raw payloads in chat.

## Success Criteria

- **SC-001**: 100% of A2UI 1.0 conformance fixtures pinned to `a2ui-project/a2ui` `main@1dec625a` (`@path`, `@call`, inline `createSurface`, multi-surface streams, `@catalogId`, `updateDataModel` `null` deletion, and `action` envelopes) pass alongside 100% of existing `098` Inbox A2UI and `a2ui_submit` tests with zero regressions.
- **SC-002**: 100% of AG-UI 1.0 conformance fixtures pinned to `ag-ui-protocol/ag-ui` `main@a2fb96ee` (`RunAgentInput`, `RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`, `ACTIVITY_SNAPSHOT` with `activityType: "a2ui-surface"`, `forwardedProps` actions, and chunked SSE framing) pass, deferred event types are rejected, and the module contains zero external dependencies and zero server-only built-in imports.
- **SC-003**: Run-store tests confirm incremental new-operations-only application, preservation of user-edited pointers across direct, ancestor, and descendant agent updates, busy-run rejection on overlapping runs, immediate eviction on session end or app revision/removal change, and zero filesystem writes.
- **SC-004**: Static and runtime decoupling tests prove zero Copilot SDK imports or direct Copilot session calls inside core runtime modules, full preservation of existing Copilot-hosted handoff tests through the extracted adapter, and complete end-to-end AG-UI run execution through a standalone non-Copilot test adapter with zero chat transcript.
- **SC-005**: Loopback HTTP/SSE integration tests confirm end-to-end `POST` run streaming, pointer-only prompt hygiene (zero dropped file contents in the prompt), recursive flat-schema verification of the run-bound tool (zero `oneOf`/`anyOf`/`not`), client-disconnect rehydration via the surface read endpoint, guaranteed `RUN_ERROR` termination on idle-without-result/abort/error/shutdown, and deterministic refusal of invalid origins, write-gate blocks, foreign routes, stale revisions, and unsafe dropped files.
- **SC-006**: Static inspection confirms zero Prose Polisher-specific logic in core runtime modules and zero edits to Canvas visual frontend files.
- **SC-007**: Rebuilt offline Canvas assets, development-bundle sync, release-bundle parity, agent projection, bundle lint, and pack verification all pass with zero failures, zero bundle drift, and positive compressed-size budget headroom.

## Out of Scope

- **Owned by `pack-mini-app-results` (`117`)**: Declarative app declaration kind, the core-owned `dude:mini-app` domain component catalog (`FileDropZone`, `DiffViewer`, `CopyAction`, `DownloadAction`, `MarkdownPreview`), Canvas `Apps` declarative rendering and client-side unsent-edit store, Prose Polisher migration to declarative A2UI, authoring skill and documentation updates, UI mockup approval, and the combined end-to-end check across `118` and `117`.
- **Deferred (YAGNI)**: Two-way AG-UI runs for sandboxed iframe apps (deferred until a real iframe app requires them), `STATE_*`, `ACTIVITY_DELTA`, and `TEXT_MESSAGE_*` AG-UI events, migrating `098` Inbox onto AG-UI, and building a second production host adapter, standalone desktop application, or multi-provider plugin registry.

## Assumptions

- **Confirmed user decisions**: Scope reflects the user-accepted answers to Open Questions 1, 2, 4, 5, and 6 recorded in `.dude/ideas/117-pack-mini-app-results.md` (`2026-12-18T03:51:35Z`) and carried into `.dude/ideas/118-agui-a2ui-runtime.md`.
- **Read-only prerequisite context**:
  - `.dude/specs/098-canvas-inbox-a2ui-input/spec.md` (`## Requirements` FR-001..FR-014, `## Success Criteria` SC-001..SC-005) establishes the reusable surface-agnostic internal A2UI core, offline exclusions, bounded regex safety, and Inbox `a2ui_submit` contract preserved by this feature.
  - `.dude/specs/103-pack-mini-app-contract/spec.md` (`## Requirements` FR-003..FR-014, `## Success Criteria` SC-003..SC-007) establishes profile-authoritative mini-app discovery, single-pack route ownership, 256 KiB plain UTF-8 dropped-file validation, and session/update safety guards reused by this feature.
- **Guardrails**: `.dude/memory/guardrails.md` already contains durable project-specific guardrails beyond bundle defaults, so no new guardrail candidates are inferred or added.
- **First production caller**: Inbox consumes the upgraded A2UI 1.0 module immediately; the AG-UI run endpoint and run-bound coordinator tool gain their first production UI caller when `pack-mini-app-results` (`117`) ships immediately after `118` in the same user-approved Ship plan.
