# Dude Pack Catalog

`packs/` is the central catalog of **optional expansions** for the lean
Dude core. The engine under `.github/` ships only what every project needs;
everything domain- or workflow-specific lives here as an installable **pack**.

## What is a pack?

A pack is a self-contained capability brick — agents, skills, and optionally
scoped instructions or prompts — that you install into a project's `.github/`
only when you need it. Installed pack artifacts use the reserved `dude-pack-*`
namespace, which the engine treats as a distinct ownership tier:

- `dude-*` — core (upstream-owned; replaced by `@dude upgrade`)
- `dude-pack-<pack>-*` — installed pack (preserved across core upgrades)
- `dude-local-*` — project-bespoke (never synced)

## Catalog

| Pack | Provides | Install when |
|---|---|---|
| `authoring` | 5 bundle-authoring smith agents (agent, skill, instruction, prompt, pack) + 3 convention skills | you build or maintain Dude bundles themselves |
| `beads` | tracked execution via Beads (workflow + spec import) | you want a Beads-backed live board instead of `tasks.md` |
| `coding` | coder, tester, architect, and code-reviewer agents + spec-artifacts skill | you use Dude on a software project |
| `release` | release-manager agent + tag / pipeline-parity / writeback skills | you ship versioned releases via GitHub Actions or Azure Pipelines |
| `web` | backend + frontend specialist agents | you build web apps (APIs + UI) |
| `practices` | tests-first (TDD) workflow skill | you want a tests-first implementation discipline |
| `hugo` | 5 Hugo specialist agents + 7 skills + instructions + prompts | you build or maintain Hugo static sites |
| `docsy` | Docsy theme expert + theme skill + Docsy-specific prompts | you use the Docsy Hugo theme (pairs with `hugo`) |
| `rust` | Rust specialist agent + Tauri development skill | you write Rust or build Tauri desktop/mobile apps |
| `fluent-ui` | Fluent UI React v9 specialist agent | you build UIs with `@fluentui/react-components` |
| `shadcn` | shadcn/ui component specialist agent + setup skill that installs the pinned upstream shadcn skill after asking | you choose shadcn/ui for an app or surface |
| `copilot-sdk` | GitHub Copilot SDK specialist agent | you build apps on the Copilot SDK |
| `a2a` | one read-only A2A JavaScript advisor + protocol and JavaScript knowledge skills in catalog source | after disposable Compose and actual-advice validation, you need source-backed A2A protocol or JavaScript SDK advice |
| `agent-ui` | specialist agent + 2 skills for A2UI 1.0 (forms and screens that an agent sends) and AG-UI 1.0 (messages between an agent and an app), each skill with a dated table of its sources | you build or review an agent or app that uses A2UI or AG-UI |
| `newsroom` | newsroom writer + event deep-fetcher agents + article / calendar-event / static-safe-time skills | you publish news & events to a Hugo/Docsy site's News section |
| `writing` | avoid-AI-writing-tropes and professional-style prose-quality skills | you want a canonical guard against AI writing tells and consistent prose voice |
| `design` | design-proposal workflow + frontend-aesthetics judgment guidance | you want a visual design workflow overlaid on the task lifecycle |
| `strata` | Strata visual system: planes-and-rules elevation, two palettes, type scale, 4/8 spacing, motion, token validator | you choose Strata as a project's visual system |
| `clearline` | Clearline visual system: calm neutrals, four accents, Inter type, 8-pt grid, shared left edge, optional brand-mark slot | you choose Clearline as a project's visual system |
| `technical-docs` | 5 technical-document agents + 7 skills (evidence-ledger pipeline) + 2 prompts | you generate or update technical docs from a repo, transcripts, notes, drafts, or existing docs |
| `rubber-duck` | read-only retrospective agent; no skills or external dependencies | you want one advisory record at a pending successful feature completion reached through direct feature work or a Ship invocation that completes its feature |

Packs are added to this table as they are migrated out of core.

`a2a` now contains its complete planned provider set in catalog source. That
source availability alone does not activate the providers in a host. The
19-pack Compose check completed with 56 warnings, zero failures, and zero
leftovers. A JavaScript-only disposable install preserved its four generated
files and profile through `build-dev`. Fresh advisor discovery and selection,
followed by reads of the shipped guidance, produced three real responses:
protocol guidance, JavaScript guidance, and refusal of an excluded request.
Both disposable installations were removed afterward. A2A is now installed in
this repository's dogfood profile through a separate explicit opt-in to support
Feature 068. A fresh supported Copilot host session discovered and selected the
installed advisor without making a model or advice call. That result does not
prove that an already-running chat hot-reloaded its tool catalog. An existing
chat may require a reload to discover a changed agent catalog. No
other language source was delivered, and Feature 068's scope choices remain
unanswered or deferred; activation neither completes its definition nor starts
implementation.

## Layout

Each pack is a directory:

```text
packs/<name>/
  pack.md              # manifest (schema below)
  agents/              # dude-pack-<name>-*.agent.md   (optional)
  skills/              # dude-pack-<name>-*/SKILL.md   (optional)
  instructions/        # dude-pack-<name>-*.instructions.md (optional)
  prompts/             # dude-pack-<name>-*.prompt.md       (optional)
```

**Naming:** pack source files already carry their **install** names
(`dude-pack-<name>-<slug>`), including instruction and prompt basenames. Installing a pack is a direct copy into `.github/`
with no rename step; authors edit the verbose installed names in place. Pack
names must not be hyphen-prefixes of one another (e.g. `hugo` and `hugo-docsy`)
because removal matches on the `dude-pack-<name>-` prefix.

## `pack.md` manifest schema

```yaml
---
name: <pack-name>                 # matches the directory name
description: <one line>
use-cases: [<lowercase-kebab-case-id>, ...] # optional discovery metadata
provides:
  agents: [dude-pack-<name>-<slug>, ...]
  skills: [dude-pack-<name>-<slug>, ...]
requires:
  tools: [<runtime tools the pack assumes>]   # optional
routing_hints:                    # optional: keyword -> agent handle
  <keyword>: "@dude-pack-<name>-<slug>"
hooks:                            # optional: core extension points it fills
  - <routing | definition-exception | execution-lane | close-protocol>
---

# <Pack Name>

<What it adds, when to install it, and any setup notes.>
```

## Discovery metadata

`use-cases` is optional discovery metadata. A declared list is non-empty and
unique; each value starts with a lowercase letter and uses lowercase letters,
digits, and single hyphens between segments. External packs may omit it; Compose
lists an omitted declaration as `use_cases: []`. Every maintained catalog
manifest declares at least one value.

Use cases are separate from `routing_hints`: they support discovery, while
routing hints map request keywords to agent handles. Use cases do not affect
installation, routing, or the profile. Run
`node .github/skills/dude-compose/compose.mjs list --use-case <id>` for exact
matches; `--json` includes `use_cases` on every pack object.

## Installing / removing

- `@dude add pack <name>` — installs the pack's `dude-pack-<name>-*` artifacts
  into `.github/`, records the exact file list in `.dude/metadata/profile.md`,
  and runs lint. The source is `<name>/` in the project's catalog folder when
  present, otherwise the same folder in the bundle's configured upstream
  (`source_repo` / `source_ref` in the bundle manifest); `--no-fetch` disables
  the fallback. The catalog folder is the manifest's `packs_path`, or `packs`
  when the field is absent.
- Compose's `--source <location>` installs from a custom location instead: a
  folder or repository URL, including a GitHub folder URL
  (`https://github.com/<owner>/<repo>/tree/<ref>/<folder>`), that holds one
  pack or a folder of packs. Dude reads the location as given, records the pack
  as custom, and later refreshes it from that location.
- `@dude remove pack <name>` — deletes exactly what was installed (from the
  profile's removal manifest), updates the profile, and runs lint.

## Verifying a pack

The core linter scans installed `.github/` artifacts and `.dude/` state, not
catalog source directories under `packs/`. Pack sources are therefore
validated by temp-installing and linting; `dude-compose` does this for every
catalog pack in one command:

```bash
node .github/skills/dude-compose/compose.mjs verify
```

It temp-installs each pack into a throwaway copy of the bundle, runs
`dude-lint`, removes the pack, and checks for leftovers. Exit code `2` if any
pack lints with a failure. Sibling-pack **warnings** (e.g. `hugo` referencing
docsy when it is not installed) are expected and do not fail.
