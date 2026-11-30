---
name: "dude-skill-authoring"
description: "Use when the user wants Dude to create a reusable skill, codify a team convention, save recurring workflow knowledge, or add a new `.github/skills/dude-local-<name>/SKILL.md` file. Do NOT use to add an agent (dude-team-expansion) or to record a decision or fact (dude-memory-ledger)."
---

## Purpose

Create focused reusable skills that improve how Dude works across repeated tasks.

For broad recurring recovery learning routed by `dude-work` (`## Inspection And Recovery`), this skill owns overlap checks, scaffolding, reusable content, and lint. Recovery advice alone never authorizes a skill write.

## Workflow

When the user supplies a URL or names an external repository as the source of the skill (e.g. "import this skill from `<url>`", "bring in the `<name>` skill from `<repo>`"), do not author from scratch here. Route to the `dude-bundle-import` skill instead, which fetches, adapts, and writes the SKILL.md (and confirmed sibling files) with explicit per-category confirmation. This skill stays focused on authoring new skills from scratch in the local bundle.

When the user asks for a skill:

1. Name the skill for the recurring pattern, not the immediate task.
2. Check `.github/skills/` to avoid duplicates.
3. For project-local skills, use the reserved namespace `.github/skills/dude-local-<name>/SKILL.md`. Only omit `dude-local-` when the user explicitly says they are adding a new upstream/base Dude skill that will be shipped in the bundle manifest.
4. Create the selected `SKILL.md` path.
5. Include YAML frontmatter with:
   - `name` matching the skill directory name, including `dude-local-` for project-local skills
   - `description` (include explicit trigger phrases)
6. Write sections that make the skill practical:
   - purpose
   - rules or workflow
   - examples or anti-patterns when useful
7. Make the description explicit enough that Copilot can discover it later.
8. Run the `dude-lint` skill (`node .github/skills/dude-lint/lint.mjs`) to confirm the new file did not introduce orphan `@<role>` references and that the bundle still passes structural checks. Fix any `[FAIL]` before announcing the skill.

## Scaffolder (`scaffold-skill.mjs`)

To create the skill directory + `SKILL.md` with the frontmatter `name:` already
matching the directory (the rule dude-lint enforces) and LF endings, use the
scaffolder instead of hand-writing the skeleton:

```bash
node .github/skills/dude-skill-authoring/scaffold-skill.mjs <slug> [--desc "..."] [--arg-hint "..."]
node .github/skills/dude-skill-authoring/scaffold-skill.mjs <slug> --pack <name>   # dude-pack-<name>-<slug> + pack.md provides
```

Local (default) writes `.github/skills/dude-local-<slug>/SKILL.md`; `--pack`
writes the pack skill into that existing pack's source folder in the catalog
that `packs_path` selects (`packs` when absent) and inserts the id into its
`pack.md` `provides.skills`. Then write the purpose/procedure content.

## Description Rules

- Start descriptions with `Use when`.
- Describe triggering conditions, symptoms, or contexts.
- Do NOT summarize the full workflow in the description.
- Keep descriptions in third person and concrete enough for discovery.
- Include likely search terms or synonyms when useful.
- When another skill is genuinely confusable with this one, end the description with a short `Do NOT use for` clause naming that sibling, so a misfire redirects instead of just failing. Skip it when no such sibling exists, and never write one that lets a safety gate be bypassed.
- For an imported skill, keep the upstream description as written and append a `Use when` clause in this project's vocabulary; wording from the origin system may never match a task phrased here.
- Do not rewrite the upstream sentence. Preserving it keeps the original meaning and makes the local addition visible on a later re-import.

Good:

- `Use when receiving review feedback or rejection findings, especially before implementing suggested changes or disputing them.`
- `Use when encountering a bug, failing test, unexpected behavior, or repeated unsuccessful fixes, before proposing or implementing a change.`

Bad:

- `Use for debugging by reproducing, tracing, and fixing root cause.`
- `I can help with reviews and debugging.`

## Authoring Rules

- Prefer small, focused skills over broad umbrella skills.
- use `dude-local-` for project-local skill directories so upstream Dude releases never claim the same path by accident.
- Put heavy references or scripts in supporting files only when they materially reduce noise in `SKILL.md`.
- Avoid project status, one-off outputs, or current-task summaries.
- When a skill changes behavior in a critical way, sanity-check it against at least one realistic trigger scenario before considering it done.
- If the skill overlaps heavily with an agent's permanent role, tighten the scope or move the rule to the agent instead.

## Good Skill Targets

- domain-specific conventions (naming rules, style guides, quality standards)
- recurring coordination patterns (handoff protocols, review checklists)
- validation or constraint rules that specialists often forget
- process steps that repeat across tasks (release, onboarding, intake)
- debugging or troubleshooting procedures that recur

## Bad Skill Targets

- one-off task output
- project status snapshots
- content that belongs in a specific agent instead of shared workflow knowledge
