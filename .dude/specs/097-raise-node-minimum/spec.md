---
title: Raise the Node.js minimum to 24
slug: raise-node-minimum
---

# Raise the Node.js minimum to 24

## Outcome and scope

Dude users have one minimum runtime requirement: Node.js 24, both in the extension host and for `node` on `PATH`. Node 20 and 22 support ends. Maintainers validate and release on Node 24 alone, reducing repeated verification and CI runner use without removing existing checks.

Update Dude's current support guidance, its own package requirements, and existing runtime checks and messages. The only Canvas-visible change is the minimum-version number in the existing update-helper start-failure message.

Leave working deadline handling, build targets, third-party dependency requirements, the docsy user-site example, accurate browser-harness capability notes, and historical evidence unchanged. Add no runtime version guard, dependency, compatibility layer, visual design, or interaction change. Node 26 receives no CI coverage.

## User scenarios

### US1: Know which runtime to use (P1)

A user can identify the supported minimum without confusing Copilot's embedded runtime with the executable used by maintenance helpers.

**Independent test:** Read current setup and runtime guidance, inspect Dude's own package requirements, and exercise the existing version check with controlled runtime versions.

1. Guidance consistently requires Node.js 24 or later for the extension host and `node` on `PATH`.
2. A user with a compatible Copilot host but Node 22 on `PATH` is told to update the separate PATH runtime; the host's runtime does not satisfy that requirement.
3. The existing version check rejects Node 20 and 22 and accepts Node 24. Existing prerequisite messages name 24.
4. No new startup or runtime version check appears. The Canvas failure message otherwise keeps its current wording and behavior.

### US2: Validate one runtime baseline (P2)

A maintainer spends less time repeating the same checks across retired runtimes while retaining the existing release checks.

**Independent test:** Inspect all CI and release runtime selections, then run the existing validation sequence on Node 24.

1. The repeated validation job has one runtime entry, Node 24, instead of two.
2. Browser acceptance and release jobs also select Node 24; their existing checks remain.
3. Node 26 has no CI job. A minimum of 24 does not imply tested coverage for every later release.
4. Maintained source, distributed core, and the installed affected pack agree on the new minimum, without changing excluded surfaces.

## Edge cases

| Condition | Required outcome |
| --- | --- |
| Copilot CLI embeds Node 24, but `node` on `PATH` is Node 22 | The PATH runtime remains unsupported; documentation distinguishes the two runtimes. No automatic installation or new guard is added. |
| An extension host embeds an older runtime | That host does not meet the minimum. Installing a newer PATH executable alone does not change the embedded host. |
| A user runs Node 26 | It meets the declared minimum but has no CI coverage in this change. |
| The existing qualifier checks Node 20 or 22 | Its runtime check reports the version as unsupported and names the new minimum. |
| An update helper cannot start | Keep the existing failure path and wording, changing only the stated version from 20 to 24. |
| A retained example, dependency, capability note, or historical record mentions Node 20 or 22 | Preserve it when it describes that independent fact rather than Dude's supported minimum. |

## Requirements

- **FR-001:** Dude's current support guidance must state Node.js 24 as the minimum for both the extension host and `node` on `PATH`.
- **FR-002:** Dude-owned package runtime declarations must require Node.js 24 or later.
- **FR-003:** Existing Dude runtime version checks must reject versions below 24.
- **FR-004:** Existing prerequisite messages that state Dude's supported minimum must name Node.js 24.
- **FR-005:** Every Dude CI and release job that selects a Node runtime must select major version 24 only.
- **FR-006:** CI and release jobs must retain their existing checks, including browser acceptance.
- **FR-007:** This change must add no runtime version guard.
- **FR-008:** The Canvas update-helper start-failure message must change only its minimum-version number.
- **FR-009:** This change must leave the excluded surfaces in Outcome and scope unchanged.
- **FR-010:** Distributed core and the affected installed pack must reflect the runtime guidance in their authoritative sources.

## Relevant entities

No new entities or stored state are needed. The existing extension-host runtime, PATH runtime, package requirements, and CI/release runtime selections have distinct roles but share the minimum of 24.

## Success criteria

- **SC-001:** All in-scope current support guidance and both Dude-owned package declarations agree on 24; none still presents 20 or 22 as a supported Dude minimum.
- **SC-002:** Controlled checks classify Node 20 and 22 as unsupported and Node 24 and 26 as meeting the minimum; changed prerequisite messages name 24, with no added version guard.
- **SC-003:** The validation runtime count falls from two to one. All CI and release runtime selections are 24, with zero removed verification steps.
- **SC-004:** The existing validation sequence on Node 24 has zero new failures, zero bundle/release lint failures, zero pack-verification failures, and zero generated-output drift. Report evidenced baseline failures and optional skips separately; they are not passing coverage.
- **SC-005:** The scoped diff preserves every exclusion and all Canvas wording except the version number, while distributed and installed copies agree with their sources.

## Assumptions

- The accepted ledger fixes Node 24 and CI on 24 alone. No further version choice is needed.
- The coordinator's 2026-11-30 inspection found Node v24.22.3 embedded in Copilot CLI 1.0.115-7. This is the basis for the chosen baseline, not a promise about every Copilot host or future CLI release.
- Existing deadline handling works on Node 24, as recorded in the ledger. Removing it is unnecessary for this change.
- A smaller runtime matrix reduces repeated validation work. Actual elapsed-time and runner-minute savings depend on scheduling and are not a benchmark commitment.
- No feature prerequisite is declared. Related historical verification supplies context, not fresh evidence or a new dependency.
