# Retrospective: Dude-Managed Private shadcn Skill with Latest Refresh

## 2026-12-12T22:24:32Z — Ship completion

- **Target:** `.dude/ideas/110-shadcn-pack-managed-skill.md` (`.dude/specs/110-shadcn-pack-managed-skill/spec.md`)
- **Dispatch outcome:** `completed` (`dude-pack-rubber-duck-retrospective`, advisory only)

### What worked

- **Supply-chain and filesystem hardening:** `packs/shadcn/skills/dude-pack-shadcn-setup/setup.mjs` uses Node built-ins only, `lstatSync` symlink and entry-type verification across `.dude/`, `.dude/cache/`, `.gitignore`, metadata, and nested cache files, `redirect: 'error'`, bounded streaming reads (`readAtMost`), exact byte-size and git blob SHA-1 verification, atomic staging/swap with `restored`/`moved` rollback, and `stale-fallback` preservation.
- **Deterministic offline coverage:** `packs/shadcn/setup.test.mjs` (`18/18` passing) covers loopback HTTP (`304 Not Modified`, redirect refusal, real `AbortSignal.timeout`), truncated-tree subtree fallback, exact 100-file / 2 MiB limits, symlink hazards, rename/delete rollback, CLI exit codes `0`/`1`/`2`, and real `git status --short` invisibility.
- **Clean review and projection discipline:** Independent review caught case-insensitive directory prefix collisions in `validateFileSet` before close; `compose.mjs refresh shadcn --root . --no-fetch` projected cleanly (`20/20` `[OK]` in `compose.mjs verify`, `0` `dude-lint` failures, live upstream fetch verified).

### Advisory observations for follow-up

1. **`driver.mjs` `snapshot`/`diff` scans `.dude/cache/` (Major):** `scanWorkspace()` in `src/skills/dude-work/driver.mjs` skips `.git` and `node_modules` but hashes `.dude/cache/`. When `dude-pack-shadcn-specialist` runs `setup.mjs ensure --json` on startup during autonomous Work/Ship, creating or updating `.dude/cache/` (including `lastCheckedAt` in `shadcn-meta.json`) inside an attempt will trip `driver.mjs diff` as unauthorized writes. Consider excluding exact `.dude/cache` in `driver.mjs` `scanWorkspace()` in a follow-up; tactically, pre-warm `.dude/cache/shadcn/` right before each `driver.mjs snapshot` during `111`.
2. **Path-scoped commit polling for `skills/shadcn` (Minor):** `fetchCommit` polls repo-wide `GET /repos/shadcn-ui/ui/commits/main`, so unrelated monorepo commits bust the ETag and trigger full tree + blob re-downloads even when zero files under `skills/shadcn/` changed. Switching to `GET /repos/shadcn-ui/ui/commits?sha=main&path=skills/shadcn&per_page=1` (or comparing resolved `files` against `validMeta.files` before downloading blobs) avoids unnecessary API quota usage and cache churn.
3. **Worktree absolute path in `.dude/metadata/profile.md` (Minor):** Refreshing inside a worktree leaves `installed.shadcn.source.location` pointing at the temporary worktree path; review/clean that hunk before final merge if needed.
4. **`setup.mjs remove` vs CI `--ignored` drift check (Suggestion):** `setup.mjs remove --expect <digest>` preserves `.dude/cache/.gitignore`, so local CI `--ignored` checks still see `.dude/cache/` until `.dude/cache/` itself is removed; consider cleaning up `.dude/cache/.gitignore` and empty `.dude/cache/` on `remove` when no other entries remain.
