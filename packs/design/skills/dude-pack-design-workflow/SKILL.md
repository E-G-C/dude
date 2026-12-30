---
name: "dude-pack-design-workflow"
description: "Use when agreeing a visual direction before changing a rendered surface (a site, app, document, or other artifact): mood, layout, look-and-feel, mockups, tokens, typography, spacing, color system, brand direction, preview approval, and applying an approved visual spec."
---

# Design Proposal Workflow

Use this skill when the user wants to agree on a visual direction before changing a site or other rendered artifact.

## Purpose

Visual work needs a proposal loop before execution. The user approves what they can see, then Dude applies the approved design through the active execution lane.

This is not a separate execution lane. When no tracked lane is active, approved design work defaults to Lightweight Execution from `.dude/specs/<feature>/tasks.md`; the user does not need to choose a mode. Once `@dude track` activates tracked execution, Beads is the authoritative live board and `tasks.md` is a one-way mirror/portability snapshot only.

## When This Activates

Load this skill for requests involving:

- visual design proposal, mockup, moodboard, design direction, look and feel
- page/section layout, card treatment, masthead, hero, nav, editorial or magazine treatment
- rendered surfaces where the main question is visual direction
- brand fit, tokens, typography, spacing, color system
- "show me options", "agree on the visual elements", "before we ship it"

If the request is only a small implementation fix with no open visual direction, route normally to the owning specialist and use the standard execution path.

A change to this workflow or other non-rendered workflow prose does not itself
activate a preview or design-approval gate.

## Core Model

The approved proposal is the spec.

```text
.dude/ideas/<NNN>-<slug>.md           # canonical direct idea ledger and audit companion
  -> .dude/specs/<feature>/spec.md        # design proposal, then approved design spec
  -> .dude/specs/<feature>/design/        # primary mock, supporting files, screenshots, references
  -> .dude/specs/<feature>/tasks.md       # canonical task units applied through the active execution lane
```

The uniquely owning idea's `spec_path` still points exactly to `.dude/specs/<feature>/spec.md`. Resolve that owner only from direct numbered `.dude/ideas/<NNN>-<slug>.md` ledgers by exact `spec_path` equality. Carry the resolved exact owner path; never infer it from a number, slug, filename, or package name. An idea can be `status: defined` once `spec.md` exists even while the design proposal has `design_status: exploring` or `design_status: proposed`; the design approval gate remains `design_status` inside `spec.md`. Exact-file identity semantics are unchanged.

For a raw or draft design idea, capture the numbered direct ledger with
`@dude brainstorm <idea>` when needed, then explicitly run `@dude define <slug>`
before the first managed render, export, or capture. Definition establishes a
lean design package with `design_status: exploring` and a `preview_path` that
records the selected primary artifact's exact workspace-relative filename and
actual extension under `.dude/specs/<feature>/design/`; it may stay lean while
the direction develops. Brainstorm alone creates no design package or mock. Do
not render, export, or capture a temporary mock as a shortcut.

## Mutation Preconditions And Ownership

This workflow mutates idea, spec, or task state before showing a mock and during settle, approval, task generation, design close, and refinement. Before any such mutation:

- Resolve exactly one companion idea from direct numbered `.dude/ideas/<NNN>-<slug>.md` ledgers whose `spec_path` exactly equals the current package's `.dude/specs/<feature>/spec.md`.
- If zero or multiple ideas claim that exact path, report canonical idea ownership as ambiguous and stop before any idea, spec, log, status, routing, or task mutation. Never infer ownership from a slug, directory name, or alternate path; exact canonical `spec_path` equality is the only owner match.

Only the coordinator appends to `## Coordinator Log` or mutates idea `status`, design `design_status`, task glyphs, or task metadata. During definition, `@dude-spec-lead` maintains idea metadata and the design-shaped `spec.md` within that ownership boundary.

## Mock Iteration

Exploration is normally a **live mock loop**, not a writing exercise. During `design_status: exploring`:

- The first actual output is the canonical primary mock under `.dude/specs/<feature>/design/`. Select its format for the target and intended output. HTML, PDF, PNG/JPEG, SVG, other images or documents, slides or decks, canvas exports, and MCP or other tool output are illustrative examples, not an allowlist. Keep every required asset, source, export, variant, page, or other supporting file beside it under that `design/` directory.
- `preview_path` identifies that primary artifact by its exact workspace-relative filename and actual extension through `design_status: exploring`, `proposed`, and `approved`. It is the sole orientation entrypoint and live authority; supporting files do not become a second live authority. Every design-loop response that creates, updates, or resumes the mock reports the exact current `preview_path`.
- **Edit or compose -> render, export, or capture as appropriate -> inspect -> user corrects -> repeat.** Capture and retain screenshot evidence wherever it applies. Directly inspect an inherently viewable artifact when that establishes its visible output without a separate image screenshot solely duplicating it, but direct inspection never waives otherwise applicable screenshot evidence. Refinements remain ungated; only direction sign-off is gated.
- **Show it early.** Open the first complete mock where the user will review it and try its main path once. Fix only what stops the user from seeing it or could mislead the decision, including controls that do nothing in an interactive mock. Then show it with its other known problems, during unattended work such as Ship too. Where Dude Canvas is available, also send each shown version of an HTML mock as a `preview` request (`dude-work-intake` `## Needs You Handoff`), even while Canvas is closed, but first tell the user that it will wait in `Inbox`. In a Side chat, give only the link to the file, because the user would never see the request. Wait for test rounds, independent review, or polish only if an accepted plan already requires it. Full theme, size, and accessibility checks belong to the **Design Close Protocol**.
- **Name the pattern and check the limits before the first showing.** Other polish can wait, but a mock with only easy content misleads. For each new way to interact, name the common pattern and any place the product already uses it. If the design differs on purpose, say why and show the common pattern beside it. Show each new part at its limits: the most entries and longest text that the spec and product allow (or a realistic maximum if nothing limits them), no entries if that can happen, and the narrowest window or page. If it breaks there, change the design or write a smaller limit into `spec.md` for the product to enforce. Never show the mock without stating the pattern and limits in the message (one or two sentences) and any `preview` request's `prompt` (a few words).
- **Before showing it,** outside any Work claim, record the known problems in `spec.md` as build requirements that override the mock and have the coordinator use the active lane to block any existing task that waits for the decision. Later idea or spec edits, even log entries, can invalidate the pending request; then ask again.
- **Ask for a decision, not a test.** One explicit approval of the exact version shown covers **Settle** and the **Approval Gate**; the coordinator records both. While waiting, continue with ready work that the design cannot change, but edit no source of the designed surface.
- Export or save MCP and other tool output into `design/` before treating it as the current mock. If accepted current content arrives from an external or scratch location, copy, move, save, or export its primary artifact and every required supporting file into `design/` before continuing. The external or scratch source may remain as inert input after handoff, but the canonical `preview_path` artifact set is the sole live authority and receives all later edits.
- Record useful external sources, sessions, or tool references under `design/references/` only as context. A reference or external session cannot become `preview_path`, replace the artifact set, or hold live authority.
- **Mirror:** if the mock already backs real proposal artifacts (a `proposed/` template or style-source tree), mirror each accepted mock change into those artifacts in the same turn. Those artifacts do not become another live authority. If there is no proposal artifact yet, the primary artifact identified by `preview_path` remains the sole live mock.
- **Provenance:** every field shown in the mock must map to a real content or front-matter source, or be dropped. Do not ship invented sample values such as fake counts or estimated reading times into the real templates.
- **Buildable affordances:** every actionable element (button, link, form field, share / submit / feedback control) must map to a capability the target can actually deliver, not just look real. See **Functional Realism** below. Do not mock affordances outside the target's declared capability envelope — submit feedback, share or send to an external service, email-this, like / save, login — as if they already worked.

**Settle.** When the user stops correcting a surface and moves on, or asks to wire it in, the direction has *settled* (`design_status: proposed`). At settle, backfill `spec.md` **Visual Intent**, **Proposed Direction**, and the **Revision Log** (retroactive entries are fine), and have the coordinator append the settle event to the uniquely owning companion idea's `## Coordinator Log`. Settle happens **before** approval; approval is the next gate.

## Functional Realism

A mock is a proposal for something the target can actually become, not just a picture. Every element a viewer could act on — button, link, form field, share / submit / feedback control, toggle, menu — must map to a capability the real target can deliver. If an element cannot be wired to something real, it does not belong in the mock, however good it looks.

What the target can deliver is not assumed. The **capability envelope** is whatever the actual target's implementation owner declares, meaning the installed specialist who owns that surface. Some targets are static with no backend; others have a server, a datastore, authentication, or live data. Validate each actionable element against the declared envelope for this target, never against a fixed assumption. A dynamic target may legitimately build affordances a static one cannot, and a static target cannot build affordances that need a server.

If no implementation owner has declared an envelope, request one before evaluating realism. Ask the owner of the actual target what it can deliver rather than assuming a default technology or a static, backend-free surface.

An actionable element is valid only when it maps to something inside the declared envelope, for example:

- a link to a place that exists (or will exist) on the target
- a real destination the envelope supports, such as an email link or a deep link to a real external service
- behavior the envelope runs locally in the rendered surface (expand / collapse, copy, filtering already-rendered content)
- content or data that genuinely exists on the surface

When a design idea wants a capability outside the declared envelope, resolve it **before** drawing it as a finished affordance:

1. replace it with a real equivalent the envelope does support, or
2. drop the element and record the limitation under `## Scope And Surfaces` (out of scope) or `## Assumptions`, or
3. flag it as `design-gap` and route it back instead of approving a mock that cannot be built.

Fail fast on the page, not after approval. A great-looking mock with an affordance that can't exist forces the whole loop again — approve, try to build, discover it's impossible, strip it, redo the mock. Catch it while it is still a cheap edit.

## Design-Shaped `spec.md`

Design `spec.md` uses standard frontmatter plus the design status:

```yaml
---
title: Feature title
slug: feature-title
work_type: design
design_status: exploring # exploring | proposed | approved
approved_direction:
preview_path: .dude/specs/001-feature-title/design/<actual-primary-artifact>
---
```

Use these sections, omitting sections that do not materially apply:

```markdown
# Design Proposal: Feature Title

## Visual Intent

### Should Feel
- ...

### Should Never Feel
- ...

## Scope And Surfaces
- Surface(s) in scope
- Out of scope
- Internal/external scope guard

## Brand Fit
- Existing tokens/patterns to reuse
- Common pattern for each new way to interact, and where the product already uses it
- Explicit "do not invent" constraints
- Accessibility constraints, including WCAG AA contrast

## Direction Options

### Option A - <name>
- Mood
- Layout
- Components
- Color / type / spacing approach
- Primary mock: [`<actual-primary-artifact>`](design/<actual-primary-artifact>)

### Option B - <name>
- ...

## Proposed Direction
- Selected option or hybrid
- Why it fits the site
- What changed from earlier rounds

## Visual Success Criteria
- VSC-001: The preview is scannable in <specific context>.
- VSC-002: The surface uses existing brand tokens, not raw brand hex values.
- VSC-003: The rendered result matches the approved primary mock identified by `preview_path` at the agreed breakpoints.
- VSC-004: Brand check passes and contrast is WCAG AA.

## Revision Log
- YYYY-MM-DD HH:MM UTC - proposed Option A
- YYYY-MM-DD HH:MM UTC - user requested ...
- YYYY-MM-DD HH:MM UTC - approved Option A

## Assumptions
- ...
```

`plan.md` is optional and lean for design work. Use it only when the implementation "how" matters, for example which concrete surfaces, components, or style sources will realize the approved look.

## Preview Assets

Store rendered proposal assets under:

```text
.dude/specs/<feature>/design/
  <actual-primary-artifact>              # exact filename and extension in preview_path
  <required-supporting-files>/
  screenshots/
  references/                            # external context only; never live authority
```

`design/` contains the primary mock and its required supporting files, not
product source. Apply an approved design in the target's normal source location;
do not turn the primary mock into product source.

Prefer one primary mock at first. Use multiple options only when the direction
is genuinely open. `preview_path` still identifies one current orientation
entrypoint; do not create visual variants just to fill a template or competing
live authorities for one direction.

The ordinary repository or worktree filesystem provides the artifact set's
persistence across a process, session, or computer restart. It does not recover
a deleted file or uncommitted work lost with the disk. This workflow adds no
registry, revision database, cache, state store, daemon, autosave service,
background process, duplicate workflow, command, automatic Git action, manifest
change, or core status/runtime change. Do not edit core absent concrete current
proof and redefinition.

## Resume And Orientation

For an existing design package, design-workflow resume and orientation report
the exact current workspace-relative `preview_path`, including the primary
artifact's actual filename and extension. After a process, session, or computer
restart, and in `exploring`, `proposed`, or `approved`, inspect and continue
that primary artifact and every required supporting file according to the
current state; do not silently recreate, replace, abandon, supersede, or select
another artifact set. If the primary artifact or any required supporting file is
missing, report each missing exact path and stop instead of manufacturing a
replacement.

## Approval Gate

Execution must not touch the live target surface until the proposal is approved.

Accept direct approval phrases such as:

- `approve direction A`
- `approve the proposed direction`
- `approved`
- `use this design`

On approval:

1. Set `design_status: approved` in `spec.md`.
2. Set or update `approved_direction:`.
3. Append a revision-log entry in `spec.md`.
4. Have the coordinator append the approval event to the uniquely owning companion idea's `## Coordinator Log`.
5. Say: `This is a normal checkpoint, not an error.`
6. Then allow implementation through the active execution lane (Lightweight Execution from `tasks.md`, or Beads when tracked execution is active) when the user wants implementation.

If the user asks to implement the designed surface before approval, stop and ask for approval or revision instead of proceeding.

In an express run (`dude-work-intake` `### Express Shipping`), a separate Reviewer run judges screenshots of the exact mock wherever this workflow needs the user's approval, and the user gets no `preview` request. Record the approval as the Reviewer's. Outside an express run, this gate is unchanged.

## Task Generation

Derive the tasks for the designed surface after approval, or block them until then. Tasks that the design cannot change are derived during definition and do not wait. Design tasks should be phrased as applying the approved spec to concrete surfaces, for example:

```markdown
- [ ] T001@a1b2c3d4 [P] [US1] Apply approved news-card visual treatment to the news-card surface and its shared style source
```

Keep task IDs, glyphs, dependencies, board fences, and coordinator-only mutation rules exactly as defined in `dude-feature-definition` and `dude-lightweight-execution`. `tasks.md` holds the canonical task units in either lane, but when `@dude track` has activated tracked execution, execution state is governed by Beads per `dude-pack-beads-workflow` and `tasks.md` is a one-way mirror only.

## Design Close Protocol

When an implementation task applies an approved design, close it only after fresh visual evidence:

1. Render or build the relevant surface using the target owner's build or preview mechanism.
2. Capture or inspect the rendered surface at the relevant breakpoints and in each supported theme.
3. Confirm accessibility and contrast on the rendered surface itself: interactive elements are reachable and show a visible focus state, and text and essential UI meet WCAG AA contrast. Judge this against the accessibility constraints in `spec.md`, not against any theme or external validator.
4. Confirm every displayed field traces to real content, data, or configuration, and every actionable element (link, button, form, share / submit control) resolves to a real destination or local behavior inside the target's declared capability envelope — no invented sample values and no affordances the target cannot deliver. See **Functional Realism**.
5. Compare the result to the approved primary mock identified by `preview_path` in `spec.md`.
6. Classify the result using the Post-Implementation Refinement Loop below.
7. Have the coordinator append the close classification and any routing decision to the uniquely owning companion idea's `## Coordinator Log`.
8. Only when the result matches the approved spec and works in the real rendered context may the coordinator close the task through the active lane: in Lightweight Execution mark the task `[x]` in `tasks.md`; in tracked execution close the Beads issue (`bd close`) and mirror the result one-way to `tasks.md` per `dude-pack-beads-workflow`.

If visual evidence fails, leave the task open or blocked and route the issue with `@dude flag ...`.

## Post-Implementation Refinement Loop

The real rendered page is the final visual context. Sometimes a proposal looks right in preview but needs adjustment once implemented in the actual site. Treat that as a first-class design refinement, not as a generic implementation failure.

Classify visual review results into exactly one bucket:

| Bucket | Meaning | Coordinator action |
| --- | --- | --- |
| **Matches approved spec** | The implementation matches the approved design and works in context | Keep `design_status: approved`; close the task after verification |
| **Implementation mismatch** | The approved spec is still right, but the page does not match it | Keep `design_status: approved`; keep the task `[~]` and route back to the implementer |
| **Design refinement needed** | The approved spec looked good in preview, but the real page reveals the design needs adjustment | Change `design_status: proposed`; append a revision-log entry; block the current task through the active lane (Lightweight Execution: mark `[!]` with `blocked-by: design-gap: <reason>` in `tasks.md`; tracked execution: `bd update --status blocked` with the same `design-gap` reason, then mirror per `dude-pack-beads-workflow`); stop execution until re-approved |
| **New scope / new idea** | The user wants something beyond the approved proposal | Keep the current work stable; route through `@dude brainstorm <idea>` to create or refresh `.dude/ideas/<NNN>-<slug>.md`, then run `@dude define <slug>` for the new or expanded package |

When reopening an approved proposal for refinement:

1. Change `design_status: approved` to `design_status: proposed`.
2. Keep `approved_direction:` as historical context unless the direction is explicitly withdrawn; add a note in `## Revision Log`.
3. Append a `## Revision Log` entry such as `YYYY-MM-DD HH:MM UTC - reopened after implementation: <reason>`.
4. Have the coordinator append the reopen reason to the uniquely owning companion idea's `## Coordinator Log` at its exact resolved `.dude/ideas/<NNN>-<slug>.md` path.
5. Have the coordinator block the affected task through the active lane. In Lightweight Execution, mark the task `[!]` in `tasks.md` and add:

   ```markdown
   blocked-by: design-gap: approved proposal needs refinement after live-context review
   ```

   In tracked execution, set the Beads issue blocked (`bd update --status blocked`) with the same `design-gap` reason and mirror one-way to `tasks.md` per `dude-pack-beads-workflow`.

6. Say: `This is a normal checkpoint, not an error.`
7. Require explicit re-approval before execution resumes.

Use `design-gap` when reporting or flagging this blocker. A design-gap is a design-specific subtype of `spec-gap`; route it to `@dude-spec-lead` with `dude-pack-design-workflow` loaded, and include the rendered evidence that triggered the refinement.

## Routing

- For every route concerning an existing design package, first resolve its uniquely owning companion idea by exact `spec_path`; the coordinator appends the routed handoff and reason to that idea's `## Coordinator Log`.
- Use `@dude-spec-lead` for maintaining idea metadata and the design-shaped `spec.md` package during definition.
- Route implementation, and any target-specific build or capability decision, to the installed specialist that owns the actual target surface; name no specialist as a default. If no owner is installed for the target, ask which specialist owns it rather than assuming one.
- Use `@dude-reviewer` only when an independent readiness judgment is needed.

## Avoid

- Do not create a separate `design-brief.md` plus `design-proposal.md`; the approved proposal is `spec.md`.
- Do not ask the user to choose an execution lane; without active tracking, execution defaults to Lightweight Execution from `tasks.md`, and when `@dude track` is active, Beads is the live board with `tasks.md` mirror-only.
- Do not implement into the live target surface before `design_status: approved`.
- Do not keep executing when the rendered implementation exposes a `design-gap`; reopen the proposal and require re-approval.
- Do not mock affordances the target cannot deliver (submit feedback, share or send to an external service, email-this, like / save, login) as if they were real; map every actionable element to a real destination or local behavior inside the target's declared capability envelope, or drop it. See **Functional Realism**.
- Do not invent a new color system, typography system, or logo treatment when existing tokens/patterns apply.
