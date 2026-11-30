# Setup And First Feature

[Back to root README](../README.md) | [Docs index](README.md) | [Workflow modes](workflow.md)

Use the root README for the short spec-driven quick start, pack model, and basic
repository layout. This page carries the deeper setup material: prerequisites,
first real feature setup, guardrails, advanced memory seeding, roster changes,
and workflow boundaries.

## Prerequisites

- GitHub Copilot (VS Code or CLI)
- Node.js >= 24 for both the runtime that hosts Dude's extension and the `node`
  on `PATH` that runs the bundle-maintenance scripts (lint, upgrade, pack
  compose). These are separate: the Copilot CLI can host extensions on a runtime
  embedded in its own executable, and updating one does not update the other.
- Beads only if you install the **beads pack** for tracked execution:
  `go install github.com/steveyegge/beads/cmd/bd@latest`
- On Windows, if you use the beads pack, keep the manual Dolt server-mode steps from [Workflow modes and lifecycle](workflow.md)
  handy before you run `bd init`. If embedded Dolt or CGO fails, switch to that
  path immediately instead of retrying plain `bd init`.

## First-Time Setup

You do not need to seed every bundle memory file, decide the final roster, or
pre-write every guardrail before the first feature. Dude can learn from one real
feature as long as you provide the desired outcome and any hard constraints.

The minimum useful setup is:

- download the latest `dude-bundle-*.zip` from [GitHub Releases](https://github.com/E-G-C/dude/releases/latest), then unpack it at the repository root so `.github/` engine files and seeded `.dude/metadata/` both land in place
- install the packs needed for the work; software implementation normally starts with `@dude add pack coding`
- copy the Dude repository's `packs/` folder (the default `packs_path`) into your repository root only when you want a vendored or offline pack catalog; the release zip does not include it
- optionally remember one to three durable constraints

Then start your first feature by writing the idea down and handing it over:

```text
@dude brainstorm expense entry with receipt upload and manager approval
@dude ship expense-entry
```

Core alone can capture and define the feature. Software execution needs the
coding pack or an equivalent project-local implementation and testing roster.

`@dude ship [<target>]` takes one optional target and no flags, runs only the
stages the target is still missing, and continues until the target is done or
an existing Work stop fires. It runs the same brainstorm and define stages you
would run by hand. During explicit Ship, the definition owner may make a
qualifying guardrail disposition under Ship-authorized authority; that is not
direct user ratification. The complete policy is in the
[Ship command reference](commands.md#dude-ship).

Shipping a bare name with no idea file behind it also works, but the name then
becomes the entire idea, so Dude has to interview you before it can define
anything.

New installs seed an empty installed-pack map and do not need profile conversion.
The bundle uses `.dude/metadata/bundle-manifest.md` as the sole manifest for
bundle upgrades. The separate pack profile records installed membership, each
pack's exact safe file list, and its source identity.

If you are not sure which artifact is live after any step, run `@dude status`.
In Definition Only it points you back to the current idea file or
generated package; in Lightweight Execution it points to `tasks.md` and the
generated board view there; after tracked execution starts, it also reports
Beads state.

### Driving the stages yourself

The lifecycle is `brainstorm -> idea -> define -> spec -> work`. Brainstorm and
define are distinct; definition never starts implicitly during intake.

```text
@dude brainstorm expense-entry
@dude define expense-entry
@dude work expense-entry
```

Run them separately when you want to read and correct the idea file before any
spec exists. Explicit `@dude brainstorm` and `@dude define` also remain the only
ways to change intent or deliberately refresh a package. Reach for `@dude work`
instead when you want the advanced form with your own recovery settings.

### Editing rule of thumb

- Read the user-controlled `## Idea`, edit it if needed, answer the
  `**Your answer:**` slots in the immediately following `## Open Questions`,
  and update `## Assumptions` or `## Deferred Clarifications` when needed in
  `.dude/ideas/<NNN>-<slug>.md`. Use the exact unnumbered `<slug>` in commands;
  the lifecycle number belongs to the physical ledger.
- Leave managed `## Normalized Intent`, `## Constraints`, and
  `## Definition Checklist` sections, `status:`, the exact `spec_path:`, and
  the append-only `## Coordinator Log` to Dude.
- Leave any generated board region in `tasks.md` to Dude.
- Refresh generated artifacts with `@dude define <slug>` instead of
  hand-maintaining `spec.md`, `plan.md`, or `tasks.md`.
- On Windows tracked execution, switch to the manual Dolt server-mode path as
  soon as plain `bd init` shows embedded-Dolt or CGO problems.

Optional starter prompts:

```text
@dude remember: audit events must be retained for 90 days
@dude remember: admin actions require an audit trail
```

If no project-specific guardrails exist yet, Dude can infer a short candidate
set once it understands the repo and feature, then present those guardrails for
your approval before planning continues. Add decisions, context, and lessons
incrementally as they emerge.

Depending on current project guardrails, ordinary `@dude define` either
completes the package immediately or pauses briefly to ask whether inferred rules
should be accepted. This is normal. Reply `accept`, `edit`, `reject`, or `skip`;
rerun `@dude define <slug>` later if you leave and come back.

### Guardrails explained

Guardrails are durable project rules that shape planning and execution across
features. Typical examples are compatibility promises, audit retention,
accessibility expectations, or security rules such as never logging secrets.

If ordinary `@dude define` pauses for guardrails, the workflow is waiting for
approval, not failing. Accept, edit, reject, or skip the proposed rules in the
same conversation, or rerun `@dude define <slug>` later to resume from that
checkpoint. `skip` means continue with bundle defaults only and do not add new
project-specific guardrails for that pause. In clearly solo or exploratory repos,
the inferred candidate set should usually stay short, and `skip` is a normal
response when bundle defaults are enough. If no project-specific guardrails are
inferred beyond bundle defaults, definition should continue without a separate
pause. Explicit Ship has only the narrow Ship-authorized definition-owner
exception described in the [command reference](commands.md#dude-ship); it is not
direct user ratification.

Informal, typo-heavy, dictated, or speech-to-text input is valid during
brainstorm. Initial capture may conservatively clean clear spelling, grammar,
punctuation, transcription, filler, and repetition problems while preserving
meaning, tone, uncertainty, incomplete thought, and creative intent. Later
brainstorm reruns preserve `## Idea`, answered questions, assumptions, and user
edits unless you provide or request a revision. When intent changes after
definition, edit `## Idea` and rerun `@dude define <slug>`.

### Advanced setup

If you already know durable project guardrails or want to seed bundle memory
more deliberately from day one:

- add a few real project guardrails to `.dude/memory/guardrails.md`
- capture durable decisions in `.dude/memory/decisions.md` as they are made
- capture important domain facts in `.dude/memory/context.md`
- capture repeated solved patterns in `.dude/memory/lessons.md`

More example prompts:

```text
@dude remember: public APIs stay backward compatible for one release
@dude remember: audit events must be retained for 90 days
```

### Optional: customize the roster after your first feature

Once you have completed your first successful `brainstorm -> define` loop, you can
prune agents that do not fit your project. For example, if you installed the
web pack on a backend-only project:

```text
@dude remove the frontend agent, this is a backend-only project
```

Dude will delete the `.github/agents/dude-pack-web-frontend.agent.md` file and
update its routing automatically. The Dynamic Roster Rule in
`dude-generic-routing` adapts based on whichever agents remain.

### Solo developer path

If you are using Dude solo, you can keep the default roster for the first
feature or remove roles you do not want after the first successful
`brainstorm -> define` loop:

```text
@dude remove the tester agent
@dude remove the reviewer agent
```

The current delivery pipeline already adapts when those roles are absent. Dude
still uses `dude-verification-before-completion` before close, but it does not
require a separate solo-only workflow or command surface.

If you are only using Dude for feature definition, you can stop at the
  `.dude/specs/<feature>/` package. Tracked-execution rules (from the beads pack) apply
only once you install it, choose tracked execution, and import tasks.

## Operational Skills

Dude includes explicit operational skills for common failure modes:

- `dude-systematic-debugging` — investigate root cause before changing code
- `dude-pack-practices-tdd` — optional tests-first implementation aid (practices pack)
- `dude-verification-before-completion` — require fresh evidence before saying
  something is done or fixed
- `dude-receiving-code-review` — handle review feedback technically instead of
  reflexively
- `dude-lint` — static validator for the bundle itself, run on Node
  (`node .github/skills/dude-lint/lint.mjs`). Other skills load it as their final
  verification step after writing idea, definition, agent, skill, memory, or
  task files. See [Validating bundle hygiene](commands.md#validating-bundle-hygiene)
  for direct invocation.
- `dude-bundle-import` — import one focused agent or skill with reviewed
  adaptation, or one bounded clean local/public-GitHub directory through
  read-only analysis and planning before exact-plan apply. See
  [Importing agents and skills](commands.md#importing-agents-and-skills).
- `dude-bundle-upgrade` — update the installed Dude bundle from upstream using a
  seeded manifest, a preview of the exact file changes, and an explicit
  `confirm upgrade` gate, leaving the changes uncommitted on the current branch.
  See [Upgrading the bundle](commands.md#upgrading-the-bundle).

These skills strengthen execution discipline without changing the main workflow.

The practices pack's `dude-pack-practices-tdd` is available when the user or
project wants tests-first work, once the pack is installed. There is no global
TDD requirement.

## Workflow Boundaries

Dude focuses on pre-spec collaboration under `.dude/ideas/<NNN>-<slug>.md`, native
feature definition under `.dude/specs/<feature>/`, and optional tracked
execution in Beads.

### Worktrees are optional, not part of the core workflow

Git worktrees can still be useful, but they are not part of Dude's default
operating model. In a downstream Git repository, Dude may suggest a worktree
when isolated branch work has a concrete benefit, for example during a risky
high-churn refactor or for truly independent parallel implementation tasks.
Dude should not suggest worktrees for every parallel split. It should offer the
option with a brief reason, not assume it silently.

That offer should be honest about the cost: another directory, another branch,
and usually a later merge step. It should also offer the simpler fallback of
staying in the current checkout and running sequentially when that tradeoff is
better for the user.

Worktrees help isolate checkouts; they do not make overlapping file edits safe.
If two tasks still compete for the same files or artifacts, keep them
sequential instead of treating worktrees as a conflict fix.

### Execution stays in @dude, with Beads optional

Dude does not add a separate plan executor or branch-completion workflow.

Use the three-lane flow in [Workflow modes and lifecycle](workflow.md) as the
authoritative user-facing model: stop after `@dude define` for Definition Only,
continue from `tasks.md` for Lightweight Execution, or continue to `@dude track`
when you want Tracked Execution in Beads. This keeps one definition path and
one live execution board at a time.