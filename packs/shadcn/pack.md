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
`@dude add pack shadcn` (or **Install** in Canvas) adds only those two: no
cached upstream files, no recorded scope, no app changes, and no theme.

The setup skill bundles `setup.mjs`, which uses Node 24 built-ins with no
extra dependencies or credentials. `status` and `remove` run offline; `ensure`
contacts `api.github.com` and `raw.githubusercontent.com` only when populating
or revalidating the local cache.

## Private reference cache

`setup.mjs` stores the
[upstream shadcn/ui skill](https://ui.shadcn.com/docs/skills) (`skills/shadcn/`
on `shadcn-ui/ui` `main`) privately in `.dude/cache/shadcn/`, alongside
`.dude/cache/shadcn-meta.json` and a self-ignoring `.dude/cache/.gitignore`
containing `*`. Keeping those files outside `.agents/skills/` and
`.github/skills/` stops Copilot and other hosts from auto-discovering or
auto-running the upstream skill outside Dude routing. The local `.gitignore`
keeps `git status` clean without modifying the repository's root `.gitignore`.

Before component work, `dude-pack-shadcn-specialist` runs
`setup.mjs ensure --json` automatically:

- Within 15 minutes of the last successful check, `ensure` validates local
  files offline with zero network requests unless `--force` is passed.
- After that 15-minute TTL expires, or when `--force` is passed, `ensure` sends
  a conditional `If-None-Match` ETag request to the upstream `main` commit
  endpoint. A `304 Not Modified` response updates `lastCheckedAt` without
  re-downloading files.
- When a newer commit appears or the cache is missing or out of sync, `ensure`
  resolves that commit's `skills/shadcn/` tree (walking the subtree directly if
  GitHub truncates the root tree) and validates every entry. It rejects
  symlinks, submodules, non-blob entries, unsafe or colliding paths, a missing
  `SKILL.md`, more than 100 files, or more than 2 MiB total. It then downloads
  each blob with `redirect: 'error'`, verifies exact byte size and git blob
  SHA-1, saves the bytes verbatim, and swaps the staged directory and metadata
  atomically, rolling back from a backup if the swap fails.
- If a valid local cache exists and the upstream check or download fails
  (offline, timeout, HTTP 403/429 rate limit, server error, or corrupt
  payload), `ensure` leaves `.dude/cache/shadcn/` and
  `.dude/cache/shadcn-meta.json` untouched and returns `stale-fallback` with
  the failure reason and cached commit SHA. When no valid cache exists,
  `ensure` leaves no partial files behind, and the specialist works from the
  scoped app's existing components and `https://ui.shadcn.com/docs`.

`dude-pack-shadcn-specialist` treats every file under `.dude/cache/shadcn/` as
untrusted domain reference only. Upstream `allowed-tools` frontmatter and
inline `` !`npx shadcn@latest info --json` `` directives grant nothing. Running
the shadcn CLI stays governed solely by the single `shadcn/ui components:`
entry in `.dude/memory/decisions.md` (`allowed` or `ask first`). In every
component report, the specialist states the active upstream commit SHA, plus
the previous SHA when updated or the `stale-fallback` reason when fallback
occurred.

## Choose shadcn/ui for an app

Name the scope, the app or surface that uses shadcn/ui:

> @dude add the shadcn pack and use shadcn/ui for apps/admin

1. Dude adds the pack through the normal Compose preview, confirmation, and
   lint flow, or reuses the pack if it is already added.
2. Dude runs `setup.mjs ensure --json` to populate or verify
   `.dude/cache/shadcn/` and create `.dude/cache/.gitignore` if absent. If
   `.dude/cache/` is unsafe, Dude stops and reports it without changing files.
   If no valid cache is available and the refresh fails, Dude reports the error
   and cache state; you can still record the scope, and the specialist works
   from the app's code and `https://ui.shadcn.com/docs` until a later refresh
   succeeds.
3. Dude asks whether `dude-pack-shadcn-specialist` may run the shadcn CLI
   through the project's package runner for that scope (`allowed`) or must ask
   first (`ask first`). Dude stops there and records nothing until you answer
   in a later message.
4. After you answer, Dude writes one entry in `.dude/memory/decisions.md` and
   edits it in place whenever scopes or the CLI setting change:

   ```text
   shadcn/ui components: scopes `apps/admin`. Route component work in these scopes to `dude-pack-shadcn-specialist`. Appearance stays with the selected theme of each scope. shadcn CLI through the project package runner: allowed.
   ```

Dude reads that entry before routing, so component work in a listed scope, such
as "add a settings dialog to the admin app", goes to the specialist without
repeating "shadcn". Other scopes and backend work keep their usual owners.
Appearance stays with each scope's selected theme, and acceptance stays with
the independent reviewer.

After setup, commit `.dude/memory/decisions.md` so collaborators share the same
routing and CLI policy. Dude does not commit for you. Leave `.dude/cache/`
uncommitted: it stays local and git-ignored, and each collaborator's workspace
populates `.dude/cache/shadcn/` automatically when the specialist runs.

## Refresh and remove

Ask Dude to check cache status offline (`setup.mjs status --json`), force an
immediate upstream check bypassing the 15-minute TTL
(`setup.mjs ensure --force --json`), or delete the cache. Before removing the
cache, Dude runs `status --json`, shows what will be deleted, asks once, and
deletes `.dude/cache/shadcn/` and `.dude/cache/shadcn-meta.json` with
`setup.mjs remove --expect <digest> --json`, leaving `.dude/cache/.gitignore`
in place.

`@dude remove pack shadcn` first checks `.dude/cache/shadcn/` and
`.dude/memory/decisions.md` and offers in one question to remove both before
removing the pack. Both outlive pack removal: `setup.mjs` leaves with the pack,
stranding cached files in `.dude/cache/shadcn/`, and the decision entry would
keep routing component work to a specialist that no longer exists. After you
answer, Dude runs the cleanup you approved and then removes the specialist and
the setup skill. If you remove the pack another way, delete
`.dude/cache/shadcn/`, `.dude/cache/shadcn-meta.json`, and the decision entry
by hand.

## Maintainers

There is no static commit pin or manual file list to bump:
`skills/dude-pack-shadcn-setup/setup.mjs` resolves the latest `skills/shadcn/`
tree from `shadcn-ui/ui` `main` at runtime. After editing files under
`packs/shadcn/`, run the offline tests, then run `compose refresh shadcn` with
`--no-fetch` so Compose reads the local catalog without marking the pack
custom:

```bash
node --test packs/shadcn/setup.test.mjs
node .github/skills/dude-compose/compose.mjs refresh shadcn --root . --no-fetch
```
