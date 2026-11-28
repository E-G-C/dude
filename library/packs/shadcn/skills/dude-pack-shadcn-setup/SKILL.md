---
name: dude-pack-shadcn-setup
description: "Use when the user chooses shadcn/ui for a project, app, or surface (for example 'use shadcn/ui for apps/admin' or 'add the shadcn pack and use shadcn/ui for apps/admin'), asks to check, install, update, or remove the upstream shadcn skill in `.agents/skills/shadcn/`, or asks to remove the shadcn pack. Do NOT use for a plain pack add (dude-compose) or for a task that only mentions shadcn/ui."
argument-hint: "the app or surface that uses shadcn/ui, for example apps/admin, or check, install, update, or remove the upstream skill"
---

# shadcn/ui Setup

## Purpose

Set up shadcn/ui for the scope the user names, meaning a project, app, or surface
such as `apps/admin`. The procedure adds the `shadcn` pack when it is missing,
checks for and installs the official
[upstream shadcn skill](https://ui.shadcn.com/docs/skills) with the pack's script,
and records the choice so later component work in that scope goes to
`dude-pack-shadcn-specialist` (the specialist). It also updates and removes the
upstream skill on request, and settles it before the pack itself is removed.

The script needs only Node, plus network access to `raw.githubusercontent.com`
when it downloads files. Each install, replacement, and removal needs the user's
explicit yes.

## Procedure

Run every command from the project root. The pack's script, `setup.mjs`, exits `0`
on success, `1` on a usage error, and `2` when it refuses or fails. On `2`, the
`--json` output has `ok: false`, an `error`, and a `mutation`:

- `none`: nothing changed.
- `restored`: a failed replace put the previous copy back.
- `moved`: the replace failed and the previous copy could not be put back. `error`
  names the `.agents/skills/.shadcn-backup-<suffix>` folder that holds it.

A success can carry a `warning` naming a leftover backup folder that could not be
deleted. Report `moved` and any `warning` with the exact path it names, never as
"nothing changed", and tell the user that folder holds another copy of the skill,
which they should delete.

1. If the pack is not installed, add it with the Add Flow in
   `.github/skills/dude-compose/SKILL.md`: preview, confirm, add, and lint. A plain
   add installs only the specialist and this skill. It records no scope and
   installs no upstream skill.

2. If the user is choosing shadcn/ui for part of the project, settle the scope.
   Record only a scope the user names, by its repository path, such as
   `apps/admin`. If the request names none, ask once. A task that only mentions
   shadcn/ui, such as "build this form with shadcn/ui", records nothing.

3. Check the upstream skill:

   ```bash
   node .github/skills/dude-pack-shadcn-setup/setup.mjs status --json
   ```

   It reports one of four states:

   | State | Meaning | Next |
   | --- | --- | --- |
   | `missing` | `.agents/skills/shadcn/` does not exist. | Go to step 4. |
   | `ready` | The folder holds exactly the pinned files. | Reuse it; nothing to install. Go to step 6. |
   | `different` | Files are missing, changed, or extra; the output lists them. | Offer the update (see Update), then go to step 6. |
   | `unsafe` | The folder holds a symlink or other special entry. | Stop and report. Change nothing. |

4. If the state is `missing`, always ask. Never skip the question or answer it for
   the user, even right after the pack add. First show the facts `status` reports:
   the source (`shadcn-ui/ui`, path `skills/shadcn`) at the full pinned commit with
   its browse URL, the destination `.agents/skills/shadcn/`, and every file it will
   write, with the file count and total size. Tell the user:

   - The files are copied unchanged.
   - Copilot and other hosts that read `.agents/skills/` may load the skill for any
     matching work in this repository, including work outside the chosen scope.
   - The skill's frontmatter asks hosts to pre-approve `npx shadcn@latest`,
     `pnpm dlx shadcn@latest`, and `bunx --bun shadcn@latest` commands, and its
     body has an inline `npx shadcn@latest info --json` command meant to run when
     the skill loads. A host that honors them may download and run the latest
     shadcn CLI without asking. This is not verified for Copilot.

   Then ask a single question with two parts: (a) install the skill? (b) may the
   specialist run the shadcn CLI through the project package runner for this
   scope (`allowed`), or must it ask first (`ask first`)? With no scope to record,
   ask only (a).

   End the reply there. Install only after the user answers yes in a later
   message, even when the request already said to install or set up the skill,
   because they have not seen the effects yet.

5. After a yes to (a) in a later message, install:

   ```bash
   node .github/skills/dude-pack-shadcn-setup/setup.mjs install --json
   ```

   Then run `status --json` again and report the skill as ready only if it says
   `ready`. If the user declines, the download fails, or the script refuses, change
   nothing else, report the state a fresh `status` shows, and never say the skill
   is installed. Never edit, replace, or delete `.agents/skills/shadcn/` by hand.

6. After the user answers (b), record the choice for a named scope as one entry in
   `.dude/memory/decisions.md`, through `.github/skills/dude-memory-ledger/SKILL.md`.
   While (b) is open, record nothing and never default the CLI setting; if it was
   not asked yet (for example, the state was `ready` or `different`), ask it now and
   end the reply. Record the entry even if the user declined the upstream install,
   provided they still want shadcn/ui for that scope; the specialist then works from
   the app's code and the official shadcn documentation. Use exactly this shape:

   ```text
   shadcn/ui components: scopes `apps/admin`. Route component work in these scopes to `dude-pack-shadcn-specialist`. Appearance stays with the selected theme of each scope. shadcn CLI through the project package runner: allowed.
   ```

   With several scopes, list each path in backticks, separated by commas, as in
   scopes `apps/admin`, `apps/web`. Write `allowed` if the user approved CLI runs
   and `ask first` if not. Keep one shadcn entry: when scopes or the CLI answer
   change, edit it in place instead of adding a second.

   Dude reads this entry with the rest of project memory before routing, so later
   component work in a listed scope, such as "add a settings dialog to the admin
   app", goes to the specialist without the user repeating "shadcn". Other scopes
   and backend work keep their usual owners, and appearance stays with the
   selected theme of each scope; this skill chooses none.

## Update

A pack refresh can move the pinned commit, so run `status --json` after
refreshing the pack. When it reports `different`:

1. Show the missing, changed, and extra files it lists and the pinned commit with
   its browse URL. Say that replacing overwrites the old content with the pin and
   removes extra files, so local edits in that folder are lost.

2. Ask whether to replace the folder, end the reply, and act only on a yes in a
   later message.

3. After that yes, run this with the digest that `status` reported, then run
   `status --json` and confirm `ready`:

   ```bash
   node .github/skills/dude-pack-shadcn-setup/setup.mjs install --replace --expect <digest> --json
   ```

A decline or failure follows step 5 of the Procedure: change nothing else and
report the actual state.

## Remove

1. Run `status --json`. If it says `missing`, there is nothing to remove; if it
   says `unsafe`, stop and report. Otherwise show the `status` output, including
   any changed or extra files that the removal will delete.

2. Ask whether to remove the upstream skill, end the reply, and act only on a yes
   in a later message.

3. After that yes, run this with the digest that `status` reported, then run
   `status --json` and confirm `missing`:

   ```bash
   node .github/skills/dude-pack-shadcn-setup/setup.mjs remove --expect <digest> --json
   ```

4. Offer separately to update or remove the decision entry, which the removal
   leaves in place.

Removing the pack with Compose deletes the specialist and this skill but not
`.agents/skills/shadcn/` or the decision entry. So when the user asks to remove the
shadcn pack, handle both first. Run step 1 above, read the decision entry, and ask one
question that covers what exists: also remove the upstream skill and the decision
entry? Give the reason: `setup.mjs` leaves with the pack, Copilot keeps loading
`.agents/skills/shadcn/`, and the entry would route work to a specialist that no
longer exists. End the reply.

After the answer, do what the user chose: step 3 above for the upstream skill, and
delete or keep the entry through `.github/skills/dude-memory-ledger/SKILL.md`. Then
remove the pack with the Remove Flow in `.github/skills/dude-compose/SKILL.md`. If
the user keeps either, remove only the pack and report what remains.

## Report

Report the pack state, the upstream skill state from a fresh `status --json`, the
recorded decision, and the next action, if any. Collaborators get the same skill
and routing only if `.agents/skills/shadcn/` and `.dude/memory/decisions.md` are
committed. Dude does not commit them, so say so whenever either changed.
