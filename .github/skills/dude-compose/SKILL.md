---
name: dude-compose
description: "Use when installing, removing, refreshing, previewing a refresh for, or listing optional Dude packs. Triggers: @dude add pack <name>, @dude remove pack <name>, @dude list packs, install pack, enable pack, uninstall pack, refresh an installed pack, preview `refresh <name> --dry-run`, re-project a pack after editing its source, the pack source or model mapping changed, which packs are available, compose the bundle, add tracked execution, add release tooling, add web specialists, add TDD. Do NOT use for upgrading the bundle itself (dude-bundle-upgrade) or importing an agent or skill from an external repository (dude-bundle-import)."
---

# Pack Compose

Install and remove optional **capability packs** from the pack catalog
(`packs/<name>/` by default; see Catalog Resolution) or a custom location into
a project's `.github/`. Packs are how the lean Dude core gains domain- or
workflow-specific powers (tracked execution, release tooling, web specialists,
TDD) without bloating every install.

Installed pack artifacts use the reserved `dude-pack-<name>-*` namespace, which
the engine treats as a distinct ownership tier and **preserves across
`@dude upgrade`**. The composer records every install in
`.dude/metadata/profile.md` so removal is exact. The namespace applies to every
category: agents, skill directories, `.instructions.md` files, `.prompt.md`
files, and mini-app directories under `.github/apps/dude-pack-<pack>-<app-id>/`.
New packs must use that namespace.

A pack `agents/<stem>.agent.md` source is projected, not copied. It installs one
Copilot profile at `.github/agents/<stem>.agent.md`. The destination stem must
carry the `dude-pack-<name>-` prefix.

## When To Run

- `@dude add pack <name>` / `install the <name> pack` / `enable <name>`
- `@dude remove pack <name>` / `uninstall the <name> pack`
- `refresh the <name> pack` after editing its source or a model mapping (see
  Refresh Flow)
- `@dude list packs` / `which packs are available` / `what packs are installed`
- Another skill (e.g. `dude-work`, routing) detects the user wants a capability
  that lives in a pack and the pack is not yet installed.

## Engine

The deterministic file work is done by a dependency-free Node script. Targets
Node >= 24.

```bash
node .github/skills/dude-compose/compose.mjs list            # catalog (local or fetched) + installed flag
node .github/skills/dude-compose/compose.mjs list --use-case ui --json  # exact discovery matches
node .github/skills/dude-compose/compose.mjs status          # installed packs
node .github/skills/dude-compose/compose.mjs add <name>      # install (local or fetched)
node .github/skills/dude-compose/compose.mjs add <name> --no-apps  # install non-app artifacts only
node .github/skills/dude-compose/compose.mjs add <name> --dry-run  # read-only add preview
node .github/skills/dude-compose/compose.mjs remove <name>   # uninstall
node .github/skills/dude-compose/compose.mjs remove <name> --dry-run  # read-only remove preview
node .github/skills/dude-compose/compose.mjs refresh <name>  # re-project an installed pack from current source
node .github/skills/dude-compose/compose.mjs refresh <name> --dry-run  # read-only refresh preview
node .github/skills/dude-compose/compose.mjs add-app <name>  # install only mini-app(s) for an installed pack
node .github/skills/dude-compose/compose.mjs add-app <name> --dry-run  # read-only app-only add preview
node .github/skills/dude-compose/compose.mjs remove-app <name>  # remove only mini-app(s) from an installed pack
node .github/skills/dude-compose/compose.mjs remove-app <name> --dry-run  # read-only app-only remove preview
node .github/skills/dude-compose/compose.mjs verify          # temp-install + lint every pack
```

Flags: `--root <dir>` (bundle root, default cwd), `--packs-path <path>` (the
catalog folder for `list`, `add`, `refresh`, `add-app`, and `verify`, relative
to a repository root, for this invocation only; default the bundle manifest's
`packs_path`, else `packs`), `--library <dir>` (local catalog directory, in
place of `<root>/<catalog folder>`), `--source <location>` / `--ref <ref>` (for
`list`, `add`, `refresh`, and `add-app`: a custom location, a local folder or
repository URL holding one pack or a folder of packs, read as given; an
explicit `--source` is exclusive, see Catalog Resolution), `--no-fetch` (never
fetch — require the pack locally), `--no-apps` (for `add` and `add --dry-run`
only: install non-app artifacts only and record `exclude_apps: true`; refuses
packs that ship only mini-apps before writing), `--json` (machine output),
`--use-case <id>` (exact discovery filter for `list` only), `--dry-run`
(read-only preview for `add`, `remove`, `refresh`, `add-app`, and
`remove-app`), `--force` (overwrite existing destinations on add).
Exit codes: `0` ok, `1` usage, `2` operation error.

`add <name> --dry-run` runs the add's own source resolution, staging, namespace,
and destination checks, then removes its staging and writes nothing. It returns
`{ items, files, source, conflicts, tools }` (plus `availableApps` and
`includeApps` when the pack declares mini-apps): each item it would add as
`{ kind, name }`, where `kind` is `Agent`, `Skill`, `Prompt`, `Instructions`,
or `App`;
the files and the source identity the add would record (a remote includes
`resolved_commit`); the destinations that conflict; and each `requires.tools`
entry in `pack.md` as `{ name, found }`, found when it is on `PATH` (with
`PATHEXT` on Windows). The preview reports conflicts and missing tools rather
than refusing; `add` itself does not check tools. `remove <name> --dry-run`
returns `{ files }`, the pack's recorded files after the path checks `remove`
makes, and deletes nothing. `add-app <name> --dry-run` returns
`{ items, files, source, conflicts }` for the pack's uninstalled mini-app(s)
after verifying every declared pack-owned route exists live on disk, and
`remove-app <name> --dry-run` returns `{ files }` for its recorded
`.github/apps/` paths.

The command is selected before projection dependencies are loaded. `add` and
`refresh` (each including `--dry-run`), and `verify` load the model configuration and renderer from the
installed engine, using the absolute path
`.github/skills/dude-engine/config/agent-models.json`. `remove`, `list`, and
`status` do not load that configuration or the renderer. `add-app` and
`remove-app` (including `--dry-run`) also do not load that configuration or the
renderer.

## Discovery metadata

`list` retains `name`, `installed`, and `description`, and adds `use_cases` to
each pack result. `list --use-case <id>` returns only packs that declare that
exact value, in catalog order.

External manifests may omit `use-cases`; list returns `use_cases: []` for them.
A present declaration must be a non-empty list of unique lowercase kebab-case
identifiers. `add`, `refresh --dry-run`, and `refresh` validate a present
declaration before staging, so malformed metadata stops before projection or a
profile write.

`verify` deliberately excludes discovery-metadata validation. Use cases are
read-only discovery metadata: they add no profile data, and other Compose
lifecycle behavior is unchanged.

## Add Flow (coordinator)

1. Run `node .github/skills/dude-compose/compose.mjs list --json` to confirm the
   pack is not already installed. If it is not in the local catalog, `add` will
   fetch it from the bundle's configured upstream source (see Catalog
   Resolution) — tell the user it will be fetched. When the user names a custom
   location, pass the same `--source <location>` to `list`, the preview, and
   `add`.
2. **Preview, then confirm.** Run
   `node .github/skills/dude-compose/compose.mjs add <name> --dry-run --json`
   and show its output: the items it adds by kind and name, its files, source,
   conflicts, and required tools as found or missing. Wait for confirmation
   before writing.
3. Run `node .github/skills/dude-compose/compose.mjs add <name> --json`. The
   script parses the complete incoming agent set,
   validates its `agents` declarations once, and renders one Copilot profile per
   source before staging. It then preflights every destination and the next
   profile, copies transactionally, and records the exact file list plus source
   identity. A copy or profile-write failure restores prior files and profile
   bytes.
4. Run `node .github/skills/dude-lint/lint.mjs .` and treat any `[FAIL]` as a
   hard stop — if installing the pack broke hygiene, remove it and report.
5. Tell the user the pack is active and summarize what it added (new agents,
   new skills, any new `@dude` verbs the pack enables).

## Remove Flow (coordinator)

1. Run `status --json` to confirm the pack is installed.
2. Preview the deletion with
   `node .github/skills/dude-compose/compose.mjs remove <name> --dry-run --json`
   and show its output: the pack's recorded files, after the path checks removal
   makes.
3. Run `node .github/skills/dude-compose/compose.mjs remove <name> --json`. The
   script authorizes deletion only from that pack's exact recorded safe paths.
   It validates namespace, ownership, containment, and symbolic-link safety
   before deleting. Changed source or installed bytes do not expand, block, or
   alter that deletion set; a missing listed destination stays missing. A
   released bundle can remove a pack without a local catalog because the exact
   file list is persisted.
4. Run lint and confirm `0 failures`.

Removal rereads its authorized profile bytes before applying changes. It retains
artifact backups and restores them on a caught artifact or profile-write failure,
backing up every existing listed artifact before deleting any and sweeping
transaction residue on rollback. This is not a crash-proof atomicity guarantee.

## Refresh Flow (coordinator)

Use refresh after a pack's authoritative source or a model mapping changed, to
re-project the installed pack in one transaction instead of a manual
remove-then-add. Ordinary `refresh <name>` remains the canonical mutation path;
`--dry-run` prepares and reports that same refresh without applying it.

Refresh reads the source that the installed record selects. A pack marked
custom (see Profile Authority) is read only from its recorded location: a
folder in place, or a repository at its recorded folder and tracked ref, never
at the commit it last resolved. `--ref` and `--packs-path` apply to that
location as they would with `--source`. If the location is unavailable or no
longer holds the pack, refresh refuses, names the location, and changes
nothing; it never takes a same-name pack from the catalog instead. Every other
pack is read from the built-in catalog, whatever location its record names. An
explicit `--source <location>` replaces either selection, and a successful
refresh records it as the pack's custom location.

1. Run `status --json` to confirm the pack is installed. Refresh updates an
   installed pack; it does not install a new one.
2. Preview the change with
   `node .github/skills/dude-compose/compose.mjs refresh <name> --dry-run --json`.
   It returns `{ previewed, replaced, added, removed, files, source }`: edited
   destinations are replacements, new source destinations are additions, and
   destinations the source dropped are removals. The preview uses the same
   source resolution, projection, ownership checks, profile authority, and
   destination classification as refresh. It removes its staging area and
   changes neither artifacts nor the profile. Wait for confirmation.
3. Run `node .github/skills/dude-compose/compose.mjs refresh <name> --json`. The
   script uses the old exact file list for its replaceable destinations, stages
   the current source through that canonical preparation, then applies removals,
   replacements, and additions plus the profile update as one all-or-restored
   transaction. It always reprojects, including when the source and projected
   bytes appear unchanged. A caught failure restores the prior artifacts and
   profile bytes; process termination or machine failure is outside that
   guarantee.
4. Run lint and confirm `0 failures`.

Refresh reports `{ refreshed, replaced, added, removed, files }`; the human line
summarizes the replaced, added, and removed counts. It never takes `--force` and
never hand-edits the profile. When an installed pack records
`exclude_apps: true`, plain `refresh` keeps mini-apps excluded automatically.

## App-Only Transactions (`add-app` / `remove-app`)

Use `add-app <name>` or `remove-app <name>` to install or remove mini-app(s)
for an already-installed pack without touching or overwriting its skills,
agents, instructions, or prompts:

- `add-app <name> [--dry-run]`: requires `<name>` to be installed, resolves its
  recorded custom source or the catalog, validates `provides.apps` and
  `app.json`, verifies every declared pack-owned route already exists live as a
  regular non-symlink file, copies only `.github/apps/dude-pack-<name>-*`,
  preserves `source`, clears `exclude_apps`, and rolls back on failure.
- `remove-app <name> [--dry-run]`: requires `<name>` to have recorded
  `.github/apps/dude-pack-<name>-*` path(s) and at least one non-app file
  (refusing app-only packs before writing), deletes only those app directories,
  records `exclude_apps: true`, and rolls back on failure.

## Profile Authority And Customization

The `installed` map is the one pack authority. Its keys are opt-in membership,
and each entry contains its sorted exact safe `files` list, source identity,
and optional literal `exclude_apps: true` when mini-apps were excluded on
install or removed with `remove-app` (omitted when mini-apps are included;
contradictory records setting `exclude_apps: true` alongside `.github/apps/`
paths are refused). A direct local source records `{ type, location }`; it does not claim
a Git commit. A remote source records its configured repository, its requested
ref (including `latest`), and the concrete commit fetched for that operation,
never the temporary folder it was read from. A pack added or refreshed with
`--source` also records `custom: true` and its full location: the absolute
folder that was read, or the repository, its tracked ref, and, for a folder
below the repository root, `folder`. Only that literal marker makes a pack
custom. An unmarked record, including every install made before the marker
existed, follows the built-in catalog whatever location it names. Source
identity identifies where the projection came from. It does not attest
installed bytes.

An existing complete predecessor profile can make one in-memory transition to
this shape. The next successful add, remove, or refresh writes the canonical
map. Older, partial, malformed, mixed, or ambiguous profiles refuse rather than
being repaired.

Installed pack output is a replaceable generated projection. Refresh can
overwrite edits, and remove deletes the exact recorded safe files. Put a
persistent project customization under `dude-local-*`, not inside
`dude-pack-<name>-*`. Concrete model mappings live in
`src/config/agent-models.json`; refresh a pack after changing a mapping or pack
source.

## Catalog Resolution

Compose reads packs from the built-in catalog or, with `--source`, from one
custom location.

The built-in catalog is the folder that `packs_path` in
`.dude/metadata/bundle-manifest.md` names, relative to a repository root, or
`packs` when the field is absent. `--packs-path <path>` selects another folder
for one command and is never saved. A `packs_path` that does not name a folder
below the repository root, such as a blank value, an absolute path, a URL, or a
path containing `..`, is refused before any catalog is read, even when the
command overrides it or names a custom source. No other folder is tried.

`list` prefers a whole local catalog. `add`, and `refresh` of a pack that is not
marked custom, prefer the requested local target pack, but fetch that target
when it is absent locally and fetching is enabled, even if other local packs
exist.

1. **Local catalog** — the catalog folder beneath `<root>` (`<root>/packs/` by
   default), or the directory `--library` names. Present in the Dude
   source/dogfood repo and in any install that vendors the catalog. It supplies
   `list` and any requested target it contains (it is the copy you can edit).
2. **Remote catalog** — when `list` has no local catalog, or `add` or `refresh`
   needs a missing local target, `compose.mjs` fetches the same catalog folder
   from the bundle's upstream source. The source is read from
   `.dude/metadata/bundle-manifest.md` (`source_repo` / `source_ref`) — the same
   trusted pin `dude-bundle-upgrade` already uses — and `--ref` overrides its
   ref. An upstream without that folder is refused, naming the source and the
   folder. Local-path sources are read in place. Every remote request resolves
   the ref to one commit and gets current upstream bytes for that invocation in
   a new temporary folder under the OS temp dir, which Compose removes before it
   answers or writes, including after a failure. The one exception is a Git
   clone whose process tree cannot be confirmed stopped: because a process may
   still write to that folder, Compose keeps it and reports the unconfirmed
   cleanup in its refusal. An exact full commit SHA selects exact content but
   never reuses an earlier copy. A required remote fetch failure refuses rather
   than using old fetched bytes.

How a remote source is fetched depends on its host:

- **GitHub.** A public GitHub repository (`https://github.com/<owner>/<repo>`,
  `ssh://git@github.com/<owner>/<repo>`, or `git@github.com:<owner>/<repo>`) is
  read over anonymous HTTPS and never cloned, not even after a failure. `list`
  downloads only each direct `<name>/pack.md` in the selected folder, or a
  single pack's own `pack.md`, and the tree listings that find them. `add` and
  `refresh` download only the selected pack's complete folder, including nested
  skill files, scripts, assets, and shipped notices. Each file is checked
  against its Git object ID at the resolved commit, and a branch, tag, or
  `latest` that moves during the read is refused rather than mixed.
- **Other hosts**, GitHub Enterprise included, are cloned whole with Git, as
  before.

Remote reads have fixed bounds: 30 seconds for a GitHub catalog, 120 seconds
for a selected GitHub pack, and 60 seconds for another host's clone, plus size
and request limits. Exceeding one, a GitHub rate limit, or an incomplete answer
is a refusal, never a partial or empty result. When a stopped clone cannot be
confirmed stopped, the error says so and names the temporary material it kept.

GitHub reads are anonymous: Compose sends no token and uses none of Git's
credential helpers, `.netrc`, SSH keys, or proxy settings for them. A private
GitHub repository, or one reachable only through Git's sign-in or proxy
configuration, therefore fails visibly, and Compose never retries it through
Git. Use a local folder source (`--source <folder>`) or a vendored catalog
folder for such a catalog.

`--no-fetch` disables step 2 (require the pack locally; `list` then shows only
the local catalog, which may be empty). Remote selection uses only the manifest
source pin unless `--ref` or `--source` overrides it; it does not invent
arbitrary URLs. Git is required only for remote sources on other hosts. For a
fully offline/vendored install, use `dude-portability` to vendor the whole
catalog folder once.

An explicit `--source` replaces that order with one custom location, read as
given and never with the catalog folder appended:

- a local folder, read in place, or a repository URL, read at its root and at
  `--ref` (default `main`);
- a GitHub folder URL, `https://github.com/<owner>/<repo>/tree/<ref>/<folder>`,
  read at that folder and ref. `--ref` replaces the URL's ref, and
  `--packs-path` replaces its folder. `tree/<ref>` alone names the repository
  root. The ref is the one path segment after `tree`, so give a ref that
  contains `/` as the repository URL with `--ref` and `--packs-path` instead.

With `--packs-path`, a local folder or repository is read at that folder below
its root instead. A location holding its own `pack.md` is one pack, named by
that file; `add` and `refresh` refuse a different requested name, and its
siblings and parent are never read. Any other location is a folder of direct
pack folders, with no recursive search for another catalog. The local catalog
is skipped, the manifest's upstream is not consulted, `--library` is ignored,
and a missing location, missing pack, or fetch failure is a refusal, never a
reason to try another catalog. A local path that does not exist is refused as a
missing folder, not tried as a remote. With `--no-fetch`, an explicit remote
source is refused rather than fetched; an explicit local folder needs no fetch.
A pack added or refreshed this way is recorded as custom (see Profile
Authority). Calls without `--source` behave exactly as above, and no Compose
call reads or lists `.dude/metadata/pack-sources.md`: Canvas reads that file
and passes exactly one saved source to Compose.

## Verify (pack-source lint)

`node .github/skills/dude-compose/compose.mjs verify` diagnoses the current
profile without rewriting it, then validates every pack in the local catalog
(the selected catalog folder, or `--library`) by temp-installing it into a
throwaway copy of the current bundle, running `dude-lint` against the result,
then removing it and checking for leftovers. It never fetches, and a missing
catalog fails rather than passing over zero packs. Use it before publishing a
pack or in CI. Exit code `2` if any pack lints with a failure or leaves
artifacts behind. The throwaway copy and the leftover sweep cover every install
location: `.github/agents`, `.github/skills`, `.github/instructions`,
`.github/prompts`, and `.github/apps`.

Expected sibling-pack **warnings** (not failures) when a pack references another
pack not installed alongside it: `hugo` -> docsy and `fluent-ui` ->
web. Warnings are fine; only failures block.

## Rules

- Packs are **opt-in**. Never install a pack without explicit user intent.
- Always preview before writing; always lint after.
- A pack ships its artifacts under its own `dude-pack-<name>-*` prefix; the
  composer rejects artifacts outside that namespace, including an agent
  destination whose stem leaves it.
- A pack agent source declares `model-class`, never a concrete `model:` or
  `effort:`; the composer refuses a source it cannot project.
- `agents` is the only composite declaration. Omission means leaf; a present
  value is a non-empty roster of unique stable stems. Only `dude` may use the
  unmixed `["*"]` roster.
- Agent-set validation covers the complete incoming pack only. It does not make
  a cross-pack roster claim.
- Never hand-edit an installed representation. Refresh with `compose refresh
  <pack>`.
- Pack names must not be hyphen-prefixes of one another (e.g. `hugo` /
  `hugo-docsy`); the composer rejects such collisions because `remove` matches
  on the `dude-pack-<name>-` prefix.
- A pack that ships mini-apps under `apps/dude-pack-<pack>-<app-id>/` must
  declare the matching directory names in `pack.md` `provides.apps` and include
  a valid `app.json` whose pack-owned routes exist in that pack's `skills/` or
  `agents/`. `--force` does not overwrite an existing `.github/apps/` target.
- The `installed` map and each pack's exact safe `files` list are removal
   authority. Do not hand-edit the profile.
