# Feature Specification: Pack Mini-App Contract and Routing

**Feature**: `103-pack-mini-app-contract`
**Owner Ledger**: `.dude/ideas/103-pack-mini-app-contract.md`
**Scope Boundary**: Headless pack and runtime contract only (no Canvas visual interface changes; the launcher interface and its mockup approval gate belong to `canvas-pack-apps-launcher`).

## Overview

Optional Dude capability packs can ship small, task-focused mini-apps alongside their specialists and skills, such as a `writing`-pack drag-and-drop prose rewriter. Each mini-app lives inside its owning pack's source directory under its own folder, deploys and uninstalls transactionally with that pack, runs inside an isolated offline sandbox, validates dropped files safely before handing them off, and routes execution strictly through Dude's coordinator and the owning pack's declared capabilities.

This specification defines the headless contract shared by pack management and the local Canvas runtime. Core Dude and Canvas continue to work identically when zero pack mini-apps are installed, and core never reads optional pack source directories at runtime.

## User Scenarios & Testing

### User Story 1 - Declare and Transactionally Deploy Pack Mini-Apps (Priority: P1)

A pack author adds a mini-app in its own directory inside a pack's source folder and declares its metadata, entry document, Dude routing targets, optional modes, and least-privilege capabilities. Users install, preview, refresh, verify, and remove that pack through standard pack management without leaving orphaned files, breaking core upgrades, or violating single-pack isolation.

**Why this priority**: Pack authors and users cannot ship or manage mini-apps until the pack declaration, ownership boundaries, and transactional lifecycle exist.

**Independent Test**: Create a self-contained test pack declaring one mini-app with pack-owned skill routes, run preview, install, verification, refresh, and removal against an isolated workspace, and confirm atomic installation, clean upgrade preservation, zero leftovers on removal, and rollback on failure.

**Acceptance Scenarios**:

1. **Given** a valid pack containing one mini-app in its own directory under the pack source folder, **When** a user previews and installs the pack, **Then** the preview lists the mini-app and its destination, the install deploys the mini-app into the pack's reserved namespace, records its exact installed location in the workspace's installed-pack authority, and passes bundle verification with zero failures.
2. **Given** an installed pack with a mini-app whose authoritative source changes, **When** a user refreshes the pack, **Then** the installed mini-app updates atomically and restores all prior mini-app files and installed-pack metadata if an error occurs mid-transaction.
3. **Given** an installed pack with a mini-app, **When** a user removes the pack, **Then** every projected mini-app file and directory recorded for that pack is deleted with zero leftovers, and unrelated installed packs, local customizations, and core files remain untouched.
4. **Given** a pack whose mini-app claims more than one owning pack or declares a routing target belonging to another optional pack, **When** installation, refresh, or verification runs, **Then** the operation refuses before writing any workspace file and reports the ownership violation.
5. **Given** an existing pack with no mini-apps or a workspace with zero installed packs, **When** pack install, refresh, remove, verify, or core bundle upgrade runs, **Then** behavior stays identical to the pre-feature baseline and installed pack mini-apps survive a core upgrade untouched.

---

### User Story 2 - Discover Installed Pack Mini-Apps Without Core Coupling (Priority: P1)

The Canvas runtime enumerates mini-apps supplied by currently installed packs so a future launcher interface can list, search, filter, and inspect them without reading optional pack source catalogs or restarting after pack changes.

**Why this priority**: The launcher feature (`canvas-pack-apps-launcher`) depends on one authoritative, profile-backed discovery contract whose metadata matches the approved `r5-rev8` reference shape.

**Independent Test**: Query the discovery interface against workspaces with zero installed packs, one installed pack shipping a valid mini-app, an unrecorded leftover mini-app directory, a malformed installed mini-app declaration, and a pack removed after discovery, confirming exact coverage states and live reflection with no pack catalog directory present.

**Acceptance Scenarios**:

1. **Given** a workspace with no installed mini-apps and no local pack catalog directory, **When** discovery runs, **Then** it succeeds with an explicit empty coverage state, an empty app list, and zero runtime dependency on optional pack source directories.
2. **Given** an installed pack whose mini-app declaration is recorded in the installed-pack authority, **When** discovery runs, **Then** it returns the validated metadata for that app: identifier, display label, category, icon token, single owning pack, short description, search aliases, accepted input summary, entry document location, verified Dude routing targets, optional modes, declared capabilities, and current declaration revision.
3. **Given** a leftover mini-app directory on disk that is not recorded in the installed-pack authority, **When** discovery runs, **Then** the leftover directory is excluded as unowned residue rather than exposed as an installed app.
4. **Given** an installed mini-app whose declaration is corrupt, missing its entry document, or missing a declared routing target, **When** discovery runs, **Then** that app is withheld with an explicit diagnostic while valid mini-apps from other installed packs remain discoverable.
5. **Given** a running Canvas host where a pack containing a mini-app is installed, refreshed, or removed, **When** discovery runs again without restarting the host, **Then** the returned app list and revisions immediately reflect the current installed state.

---

### User Story 3 - Isolate Mini-App Execution in an Offline Sandbox and Narrow Bridge (Priority: P1)

When a mini-app is opened, the runtime serves its entry document and local static assets strictly from its validated installed directory inside an opaque offline sandbox, allowing communication with the host only over a narrow typed message protocol.

**Why this priority**: Installed pack code must never read arbitrary workspace files, contact external hosts, impersonate the Canvas host, or bypass coordinator authority.

**Independent Test**: Request valid assets, path-traversal attempts, symbolic links, disallowed asset types, and uninstalled-app assets from the runtime, inspect the returned isolation policies, and validate allowed versus forged or malformed host-bridge messages.

**Acceptance Scenarios**:

1. **Given** an installed and valid pack mini-app, **When** its entry document and local assets are requested, **Then** the runtime serves them exclusively from that mini-app's installed root with strict offline isolation that blocks external network requests, top-level navigation, popups, direct host API access, and parent document access.
2. **Given** a request containing parent-directory traversal, encoded traversal, a symbolic link inside the mini-app root, an unallowlisted file type, or an identifier for a removed pack, **When** asset serving runs, **Then** the runtime refuses the request without disclosing host files.
3. **Given** a sandboxed mini-app exchanging messages with the host, **When** messages match the narrow typed bridge contract on the active launch channel and verified parent origin, **Then** ready, invocation, output-intent, initialization, theme, result, and error envelopes pass validation; any message with an unknown type, wrong channel, unexpected origin, oversized payload, or disallowed path or command field is rejected.

---

### User Story 4 - Validate Dropped Files and Route Invocations Under Dude Coordinator Authority (Priority: P1)

When a user drops a file or enters structured options into a mini-app and triggers a Dude action, the runtime enforces file-drop security limits server-side and forwards a bounded, coordinator-owned request targeting only that mini-app's verified declared Dude routes.

**Why this priority**: Safe file handling and coordinator-owned routing are the core reason pack mini-apps exist instead of uncontained scripts.

**Independent Test**: Submit valid plain-text dropped files, disallowed or binary files, oversized payloads, external path fields, foreign-pack route overrides, stale app revisions, and invocations during busy or waiting session states, verifying exact accept/refuse outcomes and the bounded coordinator handoff envelope.

**Acceptance Scenarios**:

1. **Given** an installed mini-app declaring plain-text file drop (such as `.md` and `.txt`), structured modes (such as `full`, `plain`, `tropes`), and pack-owned skill routes, **When** the host submits a valid invocation with a dropped UTF-8 file copy and selected mode while the joined Dude session is idle with no pending human request, **Then** the runtime validates the file server-side and delivers one bounded coordinator request naming only the verified owning pack, app, declared routes, and mode, with dropped file content fenced strictly as untrusted literal data.
2. **Given** a dropped file with an undeclared or unsupported extension (including binary archives or executables), a mismatched media type, invalid UTF-8 bytes, NUL bytes, an excess byte size, too many files, or any caller-supplied filesystem path field, **When** invocation validation runs, **Then** the runtime refuses the request with a specific error code before contacting the joined session.
3. **Given** an invocation naming a routing target outside the mini-app's declared routes, a foreign pack's skill or agent, an undeclared mode, or a stale declaration revision after a pack refresh or removal, **When** invocation validation runs, **Then** the runtime refuses before dispatching to the session.
4. **Given** a joined Dude session that has a pending human request, an unreconciled action, queued outside input, an active turn, or an unavailable provider, **When** an invocation arrives, **Then** the runtime enforces the existing session guards and reports blocked, busy, or unavailable without queueing behind waiters or claiming applied state.
5. **Given** a session send whose delivery outcome cannot be confirmed, **When** the send fails or times out, **Then** the runtime reports an uncertain outcome without replaying the invocation or reporting that the request was applied.

---

### Edge Cases

- **Pack removed while mini-app is open**: Subsequent asset reads fail as not found, and subsequent invocations fail with a stale or missing app refusal rather than serving cached files or dispatching stale routes.
- **Pack refreshed while mini-app is open**: The mini-app declaration revision changes; an invocation carrying the prior revision is refused so the user reloads the refreshed contract.
- **Mini-app declares zero file-drop capability**: Invocations with structured text or mode options still succeed when declared routes are valid, while any attached dropped file is rejected as disabled.
- **Bundle update in progress**: Once a Canvas bundle update begins writing files, serving mini-app assets and admitting mini-app invocations stop under the existing update write gate.
- **Direct call from sandboxed origin to host APIs**: Requests originating from an opaque sandbox origin can read only allowlisted static mini-app assets and the read-only bridge helper; every discovery or invocation API rejects opaque origins.
- **Disguised path in dropped filename**: A filename containing directory separators, parent segments, drive letters, or control characters is rejected rather than stripped into a guessed path.
- **Non-destructive output boundary**: A mini-app can declare only non-destructive output intents (copy, diff display, or host-mediated download); neither the mini-app nor the invocation endpoint directly overwrites repository or external user files.

## Requirements

### Functional Requirements

- **FR-001 (Pack Source Layout & Additive Manifest)**: A pack declaring one or more mini-apps MUST store each mini-app in its own namespaced directory inside the pack source directory, list its mini-app identifiers additively in the pack manifest, and keep packs with zero mini-apps completely valid without manifest changes.
- **FR-002 (Authoritative Mini-App Declaration)**: Each mini-app MUST ship one strict structured declaration inside its own directory naming a single owning pack, stable identifier, display label, category, allowlisted icon token, short description, search aliases, human-readable accepted input summary, safe relative entry document, non-empty list of declared Dude routing targets, optional structured execution modes, and explicit least-privilege capabilities.
- **FR-003 (Single-Pack Ownership & Route Isolation)**: Pack staging, bundle linting, runtime discovery, and runtime invocation MUST enforce that every mini-app belongs to exactly one owning pack and routes exclusively through skills or agents owned by that same pack or by core Dude; any cross-pack ownership claim or foreign-pack route MUST be refused before writes or dispatch.
- **FR-004 (Transactional Pack Lifecycle & Upgrade Preservation)**: Pack preview, install, refresh, remove, and verify MUST project each mini-app into the owning pack's reserved namespace, record its exact installed location in the workspace's installed-pack authority, restore prior files and authority state on caught failure, delete all projected mini-app artifacts on removal with zero leftovers, and preserve installed pack mini-apps across core bundle upgrades.
- **FR-005 (Core Standalone Independence)**: Core Dude and Canvas MUST operate identically with zero installed mini-apps and MUST NEVER read optional pack catalog source directories at runtime; runtime discovery MUST read only the workspace's installed-pack authority and recorded installed projections.
- **FR-006 (Profile-Authoritative Live Discovery)**: Runtime discovery MUST expose validated metadata and current declaration revisions for every valid installed mini-app, ignore unrecorded residue directories on disk, withhold invalid installed mini-apps with explicit diagnostics, and reflect pack installs, refreshes, and removals on the next read without a host restart.
- **FR-007 (Contained Static Asset Serving)**: Runtime asset serving MUST serve files strictly from a currently installed and valid mini-app's root directory, refusing path traversal, symbolic links, multi-link files, hidden files, unallowlisted asset types, oversized files, and direct serving of raw declaration metadata.
- **FR-008 (Strict Offline Sandbox Isolation)**: Served mini-app entry documents MUST run in an opaque sandbox without same-origin, top-navigation, popup, or direct download privileges, under an offline policy that blocks external network connections, inline script execution, arbitrary frames, workers, objects, and direct host API calls.
- **FR-009 (Narrow Typed Host Bridge)**: Communication between a sandboxed mini-app and the Canvas host MUST use a closed, versioned, typed message contract bound to a per-launch channel identifier and verified parent origin, permitting only lifecycle readiness, bounded route invocation, non-destructive output intents, host initialization, theme updates, invocation results, and structured errors while rejecting unknown fields, paths, or commands.
- **FR-010 (Server-Side File-Drop Allowlist & Caps)**: The runtime MUST validate every dropped file server-side against both hard non-overridable runtime ceilings (closed plain UTF-8 text extension and matching media-type allowlist, 256 KiB maximum per-file and combined payload size, maximum 4 files per request, valid UTF-8 with zero NUL bytes) and the mini-app's narrower declared file-drop capability limits, refusing unsupported or binary formats cleanly.
- **FR-011 (Read-Only Input Copies & External Path Rejection)**: Dropped files MUST cross the boundary strictly as read-only in-memory content copies with sanitized plain basenames and cryptographic content hashes; any caller-supplied filesystem path, save target, or overwrite field MUST be rejected.
- **FR-012 (Non-Destructive Output Boundary)**: Mini-app capabilities MUST permit only non-destructive output intents (copy, diff display, or host-mediated download) and MUST NEVER grant direct filesystem read, write, or shell execution authority.
- **FR-013 (Bounded Coordinator-Owned Dude Routing)**: Mini-app invocations MUST hand off through the joined Dude session strictly to the mini-app's verified installed declared routes after re-verifying installed pack authority, declaration revision, mode membership, and capabilities, framing all user inputs and dropped file contents strictly as untrusted literal data under normal coordinator ownership and approval rules.
- **FR-014 (Session & Update Safety Guards)**: Mini-app invocations MUST obey the joined session's existing pending-waiter, idle-boundary, queued-input, active-action exclusion, timeout, and uncertain-delivery guards (never claiming applied state from delivery alone and never replaying uncertain sends), and both asset serving and invocation MUST honor the Canvas update write gate.
- **FR-015 (Headless Feature Boundary)**: Feature `103` MUST NOT modify Canvas visual interface components or compiled frontend bundles; launcher presentation, Prose Polisher interface controls, and the mandatory UI mockup approval gate remain strictly in `canvas-pack-apps-launcher` (`104`).

### Key Entities

- **Pack Mini-App Declaration**: The authoritative per-app metadata document stored inside a pack's mini-app directory defining identity, single owning pack, launcher metadata, entry document, declared Dude routes, optional modes, and least-privilege capabilities.
- **Installed Mini-App Record**: The runtime-validated view derived from the workspace's installed-pack authority and projected mini-app declaration, pairing display metadata, verified routes, capabilities, launch asset path, and current revision hash.
- **Sandboxed Runtime Boundary**: The opaque offline execution environment and per-launch typed message channel isolating a mini-app's scripts and styles from the host workspace, network, and Canvas APIs.
- **Read-Only Dropped File Copy**: A validated in-memory payload containing a plain sanitized filename, allowlisted extension and media type, byte length, content hash, and UTF-8 text content with no host filesystem path binding.
- **Routed Pack-App Invocation**: A bounded joined-session handoff carrying a receipt identifier, verified pack/app/revision identity, verified declared Dude routes, optional declared mode, and untrusted JSON data payload under coordinator ownership.

## Success Criteria

- **SC-001**: A fixture pack declaring a mini-app passes preview, install, bundle lint, refresh, and removal with zero failures, zero leftover files after removal, and complete state restoration when a mid-transaction write fails.
- **SC-002**: All existing zero-app catalog packs continue to pass pack verification and bundle lint with zero regressions, and a core bundle upgrade leaves installed pack mini-apps byte-identical.
- **SC-003**: Runtime discovery returns an empty state in a workspace with no installed mini-apps and no pack catalog directory, and reflects pack install, refresh, and removal immediately on the next discovery read without restarting the host.
- **SC-004**: 100% of tested isolation violations (path traversal, symbolic links, disallowed extensions, raw declaration requests, opaque-origin API calls, inline script/network policy checks, and malformed bridge messages) are refused deterministically.
- **SC-005**: 100% of tested unsafe file drops (unsupported extensions, binary/NUL content, invalid UTF-8, mismatched media types, oversized files, excess file counts, disabled file drop, and external path fields) are refused before reaching the joined session.
- **SC-006**: Valid mini-app invocations deliver one coordinator-owned prompt targeting only verified declared routes with untrusted input fenced strictly as literal structured data, while busy, waiting, stale-revision, foreign-route, and uncertain-delivery conditions obey all existing session safety guarantees.
- **SC-007**: Zero Canvas frontend source or compiled visual bundle files change in this feature, keeping `canvas-pack-apps-launcher` (`104`) unblocked for its mandatory UI mockup approval gate.

## Assumptions

The following conservative pre-Work dispositions were resolved from accepted user intent (including the Question 5 selection of `dude-canvas-r5-rev8.html` / `r5-apps.js` and the approved three-feature split `103 -> 104 -> 105`), project guardrails, and existing bundle conventions:

1. **Manifest schema (Open Question 1)**: Pack manifests use a minimal additive list of namespaced mini-app directory identifiers, while each mini-app stores its structured metadata, routes, modes, and capabilities in a single strict structured declaration inside its own directory so installed consumer workspaces need neither complex manifest parsing nor access to optional pack source catalogs.
2. **Sandbox and bridge boundary (Open Question 2)**: Mini-apps execute in an opaque offline sandbox (local script execution only, no host-origin privileges, no network connections, no inline scripts) served locally by the runtime, communicating with the host solely through a closed, versioned, channel-bound typed message protocol.
3. **File-drop limits and binary formats (Open Question 3)**: This initial contract supports a closed allowlist of plain UTF-8 text formats (including `.md` and `.txt` for Prose Polisher) capped at 256 KiB total and 4 files per invocation, passed strictly as read-only in-memory copies with zero external path trust and non-destructive output intents. Binary archive formats such as `.docx` (shown in the `r5-rev8` prototype copy) are explicitly excluded in this initial zero-dependency contract to avoid binary-parser and archive-bomb risk; they may be added in a future increment with an explicit safe decoder contract.
4. **Dude routing invocation (Open Question 4)**: Mini-app invocations reuse the joined Canvas session's existing idle, pending-waiter, exclusion, staleness, and uncertain-delivery handoff mechanism under coordinator ownership, restricted strictly to verified declared pack or core skills/agents, with all file content isolated as untrusted literal data.
5. **Single-pack ownership alignment with `r5-rev8` (Open Question 5)**: Mini-app metadata fields and Prose Polisher's routed flow align with `r5-apps.js`, except that cross-pack declarations (such as the prototype's multi-pack `token-studio` example) are strictly forbidden to preserve the standalone-pack guardrail.
6. **Strict headless scope boundary (Open Question 6)**: Feature `103` owns only the headless pack and runtime contract; Feature `104` (`canvas-pack-apps-launcher`) owns the Canvas launcher interface, Prose Polisher UI, and formal UI mockup approval gate, and Feature `105` (`pack-mini-apps`) owns the combined end-to-end check.
