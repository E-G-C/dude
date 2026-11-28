---
name: shadcn
description: "Build and adapt shadcn/ui components for a project, app, or surface that has chosen them."
use-cases: [ui]
provides:
  agents: [dude-pack-shadcn-specialist]
  skills: [dude-pack-shadcn-setup]
---

# shadcn/ui components

The pack provides the
[component specialist](agents/dude-pack-shadcn-specialist.agent.md) and the
[setup skill](skills/dude-pack-shadcn-setup/SKILL.md) that Dude runs. A plain
`@dude add pack shadcn` (or **Install** in Canvas) installs those two and
nothing else: no upstream skill, no recorded scope, no app changes, no theme.

The setup skill includes a Node installer, `setup.mjs`, for the
[upstream shadcn skill](https://ui.shadcn.com/docs/skills). Setup needs only
Node, which Dude's tooling already requires, and network access to
`raw.githubusercontent.com`.

## Choose shadcn/ui for an app

Name the scope, the app or surface that uses shadcn/ui:

> @dude add the shadcn pack and use shadcn/ui for apps/admin

1. Dude adds the pack through the normal Compose preview, confirmation, and
   lint, or reuses the installed pack.
2. Dude follows the setup skill and checks for the upstream skill with
   `setup.mjs status`. If it is missing, Dude shows the source (the
   `shadcn-ui/ui` repository, `skills/shadcn`, and a pinned commit), every file
   it will write, and the destination `.agents/skills/shadcn/`.
3. Dude explains the effects. Hosts that read `.agents/skills/`, including
   Copilot, may load the skill for any matching work in the repository. The
   skill also asks hosts to pre-approve shadcn CLI commands (`npx shadcn@latest`
   and its pnpm and bun equivalents) and to run `npx shadcn@latest info --json`
   when it loads. A host that honors those requests may download and run the
   latest shadcn CLI without asking. Copilot's handling of them is not
   verified.

   Dude then asks one question: install the skill, and may the specialist run
   the shadcn CLI through the project's package runner for that scope, or ask
   first? Dude stops there and installs only after you answer yes in a later
   message.
4. Dude records one entry, including your CLI answer, in
   `.dude/memory/decisions.md` and edits it in place when you add scopes:

   ```text
   shadcn/ui components: scopes `apps/admin`. Route component work in these scopes to `dude-pack-shadcn-specialist`. Appearance stays with the selected theme of each scope. shadcn CLI through the project package runner: allowed.
   ```

Dude reads that entry before routing, so component work in a listed scope, such
as "add a settings dialog to the admin app", goes to the specialist
without repeating "shadcn". Other scopes and backend work keep their usual
owners. Appearance stays with each scope's selected theme, and acceptance stays
with the independent reviewer.

If you decline or the install fails, the upstream skill stays as it was and
Dude reports its actual state. Dude still records the scope if you want
shadcn/ui there, and the specialist then works from the app's code and the
official docs.

After setup, commit `.agents/skills/shadcn/` and `.dude/memory/decisions.md` so
collaborators get the same skill and routing. Dude does not commit for you.

## Update and remove

After a pack refresh moves the pinned commit, Dude shows what will change and
asks before replacing the installed skill. Dude can also remove the installed
skill after showing what it will delete.

`@dude remove pack shadcn` first offers to remove the upstream skill and the
decision entry, because both outlive the pack: Copilot keeps loading the skill
from `.agents/skills/shadcn/`, and the entry would route component work to a
specialist that no longer exists. Dude shows what it will delete and asks once,
then removes the specialist and the setup skill. If you remove the pack some
other way, delete `.agents/skills/shadcn/` and the entry by hand.

## Maintainers

To move the pin, change the commit and the file list in
`skills/dude-pack-shadcn-setup/setup.mjs`. Build the list from the `blob`
entries under `skills/shadcn/` in
`https://api.github.com/repos/shadcn-ui/ui/git/trees/<commit>?recursive=1`. Run
the pack's tests, then refresh the pack.
