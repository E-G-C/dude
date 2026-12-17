# Feature Specification: Pack Mini-App Authoring Guide and Skills

**Feature**: `115-pack-mini-app-authoring-docs`
**Owner Ledger**: `.dude/ideas/115-pack-mini-app-authoring-docs.md`
**Declared Prerequisites**: `pack-mini-app-contract`, `canvas-pack-apps-launcher`
**Scope Boundary**: Documentation and `authoring`-pack skill/specialist/manifest updates plus installed `authoring` pack refresh. Zero core runtime, launcher, or mini-app contract code changes.

## Overview

Optional Dude capability packs can ship task-focused Canvas mini-apps alongside their specialists and skills, backed by the shipped pack mini-app contract and Canvas launcher. Today, CLI pack-app commands appear in `docs/commands.md`, while human pack authors and AI specialists lack a dedicated guide and on-demand skill explaining how to lay out, declare, wire, style, and verify a new pack mini-app without reading core runtime code.

This feature closes that discovery gap with two distinct, low-overhead surfaces:

1. A compact, on-demand agent skill (`dude-pack-authoring-app-conventions`) inside `packs/authoring/`, reached through lean pointers in `dude-pack-authoring-pack-conventions` and `Pack Smith` without adding a new specialist agent or bloating non-app pack tasks.
2. A concise human-facing guide (`docs/pack-mini-apps.md`) linked from `docs/README.md`, cross-referencing `docs/commands.md` for `compose` CLI flags (`--no-apps`, `add-app`, `remove-app`) without duplicating CLI flag tables.

## Cross-Feature Continuity

This feature is an ordinary target feature whose prerequisites supply read-only contract facts (no Epic classification or extra combined-check stage applies):

- **`.dude/specs/103-pack-mini-app-contract/spec.md`** (`## Requirements`, FR-001 through FR-015): establishes the single-pack mini-app directory layout, additive `provides.apps` declaration, closed `app.json` v1 schema, single-pack route ownership, static asset and directory hygiene, offline sandbox isolation, narrow typed host bridge, server-side plain UTF-8 file-drop allowlist and caps, non-destructive output boundary, and coordinator-owned Dude routing.
- **`.dude/specs/104-canvas-pack-apps-launcher/spec.md`** (`## Scope And Surfaces`, `## Functional Requirements`): establishes Canvas's `Apps` launcher, live theme-variable forwarding to sandboxed mini-apps, install-time mini-app opt-out and non-overwriting app-only add/remove lifecycle, and the shipped `writing`-pack Prose Polisher mini-app (`packs/writing/apps/dude-pack-writing-prose-polisher/`).

Upstream approvals and test passes supply context only; this feature requires its own fresh verification of every documented contract claim, pack projection, and lint check.

## User Scenarios & Testing

### User Story 1 - Agent On-Demand Discovery and Single-Pass Mini-App Authoring (Priority: P1)

When an implementation specialist or `Pack Smith` needs to add or modify a pack mini-app, the specialist discovers `dude-pack-authoring-app-conventions` on demand and receives a self-contained contract reference plus a minimal working starter skeleton so it can author a valid mini-app in one pass without scanning runtime source code. When a specialist works on a pack with no mini-apps, it pays near-zero token overhead.

**Why this priority**: Accurate on-demand discovery is the primary user goal. Keeping the full contract in a dedicated skill prevents token waste on ordinary pack tasks while giving app-authoring tasks every rule they need upfront.

**Independent Test**: Inspect `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md`, `packs/authoring/skills/dude-pack-authoring-pack-conventions/SKILL.md`, and `packs/authoring/agents/dude-pack-authoring-pack-smith.agent.md` to confirm clear trigger discovery, exact alignment with the shipped `103`/`104` runtime contract, a ~25-line minimal starter skeleton, a pointer to Prose Polisher limited to full file-drop and diff patterns, a two-line pointer in `pack-conventions`, and `Pack Smith` ownership with zero new agents.

**Acceptance Scenarios**:

1. **Given** a specialist tasked with authoring a new pack mini-app, **When** it scans installed skills, **Then** `dude-pack-authoring-app-conventions` surfaces via explicit trigger wording covering pack mini-apps, `app.json`, `provides.apps`, offline sandbox rules, the host bridge, and `--dude-*` theme variables.
2. **Given** a specialist that loads `dude-pack-authoring-app-conventions`, **When** it follows the skill to create a mini-app, **Then** the skill supplies dense, self-contained tables covering directory layout, closed `app.json` v1 fields, the 11 allowed icon names, single-pack route rules, static asset and directory limits, plain UTF-8 file-drop allowlist and byte caps, offline sandbox restrictions, host-bridge client methods and envelopes, forbidden path/command fields, non-destructive output intents, and the 31 host-forwarded `--dude-*` theme variables, plus a ~25-line minimal working starter skeleton inline.
3. **Given** a specialist that needs richer file-drop intake or side-by-side diff patterns beyond the minimal starter, **When** it reads `dude-pack-authoring-app-conventions`, **Then** the skill points to `packs/writing/apps/dude-pack-writing-prose-polisher/` specifically for full file-drop and diff patterns rather than repeating that full application inline.
4. **Given** a specialist working on a pack that ships no mini-apps, **When** it loads `dude-pack-authoring-pack-conventions`, **Then** `pack-conventions` adds only a concise two-line pointer naming optional `provides.apps`, the `apps/dude-pack-<pack>-<app-id>/` layout, and when to load `dude-pack-authoring-app-conventions`, with no bulk contract dump.
5. **Given** a pack-authoring request involving `apps/` or `provides.apps`, **When** `Pack Smith` handles pack layout and manifest composition, **Then** `Pack Smith` covers `apps/` and `provides.apps` in its scope and directs mini-app authoring to `dude-pack-authoring-app-conventions` without introducing a separate App Smith agent.

---

### User Story 2 - Concise Human Pack-Author Documentation (Priority: P2)

A human pack author browsing `docs/` finds a clear, concise mini-app authoring guide linked from `docs/README.md` that explains how pack mini-apps fit into a pack, how to structure and wire a minimal mini-app, how sandbox isolation and host theme variables work, how to verify the pack, and where to look in `docs/commands.md` for `compose` CLI flags (`--no-apps`, `add-app`, `remove-app`).

**Why this priority**: Human maintainers need a readable orientation and quickstart alongside the compact agent skill, without maintaining duplicate CLI reference tables that drift apart.

**Independent Test**: Open `docs/README.md`, follow the link to `docs/pack-mini-apps.md`, verify that all cross-links (`docs/commands.md`, `packs/writing/apps/dude-pack-writing-prose-polisher/`) resolve, confirm `compose` CLI flags are cross-referenced rather than duplicated as a second flag table, and run the cross-file repetition check to confirm the human guide and agent skill stay distinct.

**Acceptance Scenarios**:

1. **Given** a human pack author starting from `docs/README.md`, **When** they scan the index, **Then** they find a direct link to `docs/pack-mini-apps.md` under the advanced topics list.
2. **Given** a pack author reading `docs/pack-mini-apps.md`, **When** they follow the guide, **Then** they get a concise explanation of pack mini-app layout (`apps/dude-pack-<pack>-<app-id>/` and `provides.apps`), `app.json` v1 requirements, single-pack route ownership, offline sandbox and host-bridge interaction, host-supplied `--dude-*` theme variables, verification steps, and a pointer to `packs/writing/apps/dude-pack-writing-prose-polisher/` as the shipped example.
3. **Given** a pack author looking up pack installation and app-only CLI flags (`--no-apps`, `add-app`, `remove-app`), **When** they read `docs/pack-mini-apps.md`, **Then** the guide summarizes when those operations apply and links directly to `docs/commands.md` instead of duplicating the CLI flag table.

---

### User Story 3 - Authoring Pack Registration, Installed Refresh, and Bundle Hygiene (Priority: P3)

Maintainers keep the authoritative `packs/authoring/` catalog manifest and the repository's installed `authoring` pack projection synchronized so `compose verify`, `dude-lint`, and repository contract tests pass with zero failures, zero new orphan references, and zero unrelated profile churn.

**Why this priority**: Updating authoritative pack source without declaring the new skill in `packs/authoring/pack.md` and refreshing the installed projection leaves agents unable to discover the skill in this workspace and breaks pack verification.

**Independent Test**: Register `dude-pack-authoring-app-conventions` in `packs/authoring/pack.md`, run `compose refresh authoring` from the workspace root, and confirm clean passes for `compose verify`, `dude-lint`, repository format/projection tests, and cross-file repetition checks.

**Acceptance Scenarios**:

1. **Given** the updated authoritative files under `packs/authoring/`, **When** `packs/authoring/pack.md` is updated, **Then** `provides.skills` declares `dude-pack-authoring-app-conventions` alongside the existing three convention skills, the pack overview describes it, and `provides.agents` retains the exact five existing smiths.
2. **Given** authoritative updates under `packs/authoring/`, **When** the installed `authoring` pack is refreshed via `compose refresh authoring`, **Then** the new skill and updated skill/agent projections install cleanly under `.github/`, only the `authoring` pack entry updates in the install profile, and no installed `.github/dude-pack-*` file is hand-edited.
3. **Given** all new and updated docs, skills, agent instructions, and manifest files, **When** bundle lint, pack verification, and format-contract tests run, **Then** every check passes with zero failures, zero new orphan handle or skill references, no prohibited filename tokens (`github`, `gh`, `issue`), and neutral treatment of `--dude-*` theme variables without binding mini-apps to a named visual system.

---

### Edge Cases

- **Token overhead for non-app packs**: Loading `dude-pack-authoring-pack-conventions` for a pack with zero mini-apps must not pull in `app.json` field tables, file-drop tables, or bridge starter code; only the two-line pointer appears there.
- **Orphan reference lint hygiene**: Any example handle or installed skill path in `packs/authoring/` must use placeholder forms (`@dude-pack-<pack>-<slug>`, `.github/skills/dude-pack-<pack>-<slug>/`) so `dude-lint` emits zero new orphan warnings or failures on workspaces where optional packs such as `writing` are not installed.
- **Visual-system neutrality**: Authoring docs and skills must present `--dude-*` CSS variables strictly as host-supplied Canvas theme tokens rather than coupling mini-apps to a named visual system, preserving the pack neutrality rule.
- **Filename hygiene**: New skill or agent paths must not include `github`, `gh`, or `issue` segments so repository contract checks pass without exemptions.
- **Contract accuracy against shipped runtime**: Every limit, allowlist, icon token, output token, theme variable name, sandbox policy restriction, and bridge method documented in the skill and guide must match the shipped `103` and `104` runtime contracts; no undocumented or removed capability (such as `.docx` drops, cross-pack routes, or direct filesystem writes) may be advertised.
- **Authoritative-source workflow and profile scope**: All pack edits must occur under `packs/authoring/` and project into `.github/` solely through `compose refresh authoring`, leaving all unrelated installed pack records intact.
- **Cross-file prose duplication**: The agent skill (`dude-pack-authoring-app-conventions`) and human guide (`docs/pack-mini-apps.md`) serve distinct audiences and must avoid copy-pasted prose paragraphs that fail cross-file repetition review.

## Requirements

### Functional Requirements

- **FR-001 (Dedicated On-Demand Agent Skill)**: `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` MUST exist with frontmatter `name: dude-pack-authoring-app-conventions`, a clear `Use when` trigger `description:` (redirecting general pack-manifest work to `dude-pack-authoring-pack-conventions`), and a dense, self-contained contract reference covering directory layout, `provides.apps`, the closed `app.json` v1 schema, the 11 icon tokens, single-pack route ownership, static asset allowlist and directory caps, plain UTF-8 file-drop allowlist and byte caps, offline sandbox and CSP restrictions, host-bridge client methods and message envelopes, forbidden path/command fields, non-destructive output intents, and the 31 host-forwarded `--dude-*` theme variables.
- **FR-002 (Inline Starter Skeleton and Reference Pointer)**: `dude-pack-authoring-app-conventions` MUST include a ~25-line minimal working starter skeleton inline (`app.json`, entry HTML, and bridge wiring) sufficient for single-pass authoring, and MUST reference `packs/writing/apps/dude-pack-writing-prose-polisher/` only for full file-drop and diff patterns.
- **FR-003 (Lean Pack-Conventions Pointer)**: `packs/authoring/skills/dude-pack-authoring-pack-conventions/SKILL.md` MUST add only a concise two-line pointer covering optional `provides.apps`, the `apps/dude-pack-<pack>-<app-id>/` layout, and when to load `dude-pack-authoring-app-conventions`, without duplicating the mini-app contract tables or starter code.
- **FR-004 (Pack Smith Ownership Without a New Agent)**: `packs/authoring/agents/dude-pack-authoring-pack-smith.agent.md` MUST include `apps/` and `provides.apps` in `## Scope` and direct mini-app authoring to `dude-pack-authoring-app-conventions` in `## Rules`, while preserving its existing frontmatter metadata and coordinator-only boundary block; `packs/authoring/` MUST NOT add an App Smith or any sixth agent.
- **FR-005 (Authoring Pack Manifest Registration)**: `packs/authoring/pack.md` MUST register `dude-pack-authoring-app-conventions` in `provides.skills`, describe it in the pack overview, and keep `provides.agents` unchanged at the five existing smiths.
- **FR-006 (Concise Human Authoring Guide and Docs Index Link)**: `docs/pack-mini-apps.md` MUST provide a concise human-facing guide covering pack mini-app structure, quickstart workflow, `app.json` v1 essentials, single-pack route ownership, offline sandbox and host-bridge model, `--dude-*` theme variables, verification steps, and the `packs/writing/apps/dude-pack-writing-prose-polisher/` example; `docs/README.md` MUST link to `docs/pack-mini-apps.md`.
- **FR-007 (Single Source of Truth for Compose CLI Flags)**: `docs/pack-mini-apps.md` MUST cross-reference `docs/commands.md` for `compose` CLI flags (`--no-apps`, `add-app`, `remove-app`) instead of duplicating CLI flag reference tables.
- **FR-008 (Authoritative Source Refresh)**: All `authoring` pack edits MUST be authored strictly under `packs/authoring/` and projected into `.github/` via `compose refresh authoring`, without hand-editing installed `.github/` pack files or altering unrelated packs in the install profile.
- **FR-009 (Lint, Naming, and Visual-Neutrality Hygiene)**: Every new and updated artifact MUST use placeholder handles (`@dude-pack-<pack>-<slug>`, `.github/skills/dude-pack-<pack>-<slug>/`) for non-core example references so zero new orphan lint findings occur, MUST avoid `github`, `gh`, and `issue` in new skill or agent filenames, and MUST describe `--dude-*` tokens neutrally as host-supplied theme variables without binding mini-apps to a named visual system.
- **FR-010 (Prose Quality and Contract Accuracy)**: Every documented field, limit, allowlist, token, policy restriction, and bridge signature MUST match the shipped `103` and `104` runtime contracts verified from repository sources, and all new and updated prose MUST follow `dude-pack-writing-style` and `dude-pack-writing-avoid-ai-tropes` without cross-file boilerplate duplication.

### Key Entities

- **Agent Mini-App Conventions Skill**: The dedicated on-demand skill (`dude-pack-authoring-app-conventions`) carrying the compact contract tables, ~25-line starter skeleton, and Prose Polisher pointer for specialists authoring mini-apps.
- **Pack Conventions Pointer**: The two-line addition in `dude-pack-authoring-pack-conventions` connecting `pack.md` `provides.apps` and `apps/` layout to `dude-pack-authoring-app-conventions` with near-zero overhead for non-app packs.
- **Pack Owner Specialist**: Existing `Pack Smith` (`dude-pack-authoring-pack-smith`), which retains ownership of pack manifests, directory layout, and `provides.apps` while delegating mini-app implementation conventions to the skill.
- **Human Authoring Guide**: `docs/pack-mini-apps.md`, indexed from `docs/README.md` and cross-referencing `docs/commands.md` for `compose` CLI flags.
- **Installed Authoring Projection**: The `.github/` skill and agent files plus `authoring` install-profile entry refreshed from `packs/authoring/` via `compose refresh authoring`.

## Success Criteria

- **SC-001**: `dude-pack-authoring-app-conventions` contains complete, runtime-verified tables for every closed `app.json` v1 field, all 11 icon tokens, all 3 output intents, all 10 plain UTF-8 file-drop extensions and MIME pairings, all 17 allowed static asset extensions, all 9 runtime limits, the offline sandbox policy, the bridge client API and forbidden keys, and all 31 host-forwarded `--dude-*` theme variables, plus a ~25-line minimal starter skeleton and a targeted pointer to `packs/writing/apps/dude-pack-writing-prose-polisher/`.
- **SC-002**: `dude-pack-authoring-pack-conventions` adds at most a concise two-line pointer for `provides.apps` and `dude-pack-authoring-app-conventions`, keeping non-app pack guidance lean.
- **SC-003**: `packs/authoring/` keeps exactly five agents (`Pack Smith` updated for `apps/`, `provides.apps`, and `dude-pack-authoring-app-conventions`; zero new agents added) and declares four convention skills in `packs/authoring/pack.md`.
- **SC-004**: `docs/README.md` links directly to `docs/pack-mini-apps.md`, and `docs/pack-mini-apps.md` provides a concise human guide that cross-references `docs/commands.md` for `--no-apps`, `add-app`, and `remove-app` without duplicating CLI flag tables.
- **SC-005**: Running `compose refresh authoring`, `compose verify`, `dude-lint`, and repository format/agent-projection tests passes with zero failures, zero new orphan handle/skill findings, and zero changes to core runtime (`src/`) or unrelated install-profile packs.
- **SC-006**: Cross-file repetition scanning across the new and updated documentation and authoring-pack files reports zero unintended prose duplication, and prose review confirms visual-system neutrality and plain, non-repetitive writing.

## Assumptions

- All four Open Questions in `.dude/ideas/115-pack-mini-app-authoring-docs.md` were explicitly answered by the user; zero unresolved clarification items remain.
- `.dude/memory/guardrails.md` already contains project-specific guardrails, so zero new guardrail candidates were inferred and no Ship guardrail disposition was needed.
- Updating `packs/README.md`'s summary table is outside the agreed option #1 scope and is intentionally excluded under YAGNI.
