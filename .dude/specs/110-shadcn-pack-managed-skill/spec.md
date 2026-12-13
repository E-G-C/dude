---
title: Dude-Managed Private shadcn Skill with Latest Refresh
slug: shadcn-pack-managed-skill
---

# Dude-Managed Private shadcn Skill with Latest Refresh

## Outcome and scope

When a project uses the `shadcn` pack, component work stays inside Dude routing under `dude-pack-shadcn-specialist` instead of letting host auto-discovery load the upstream shadcn/ui skill independently. The pack stores the upstream skill privately under `.dude/cache/shadcn/` with sibling metadata and automatic Git exclusion, and refreshes itself automatically to the latest upstream `shadcn-ui/ui` `main` commit when the specialist runs.

This change covers the `shadcn` pack's cache manager (`setup.mjs`), its offline test suite, its specialist agent prompt, its setup skill, its pack documentation, and refreshing the installed `shadcn` pack projection in this repository.

Out of scope: legacy `.agents/skills/shadcn/` migration or cleanup prompts (no prior installs exist), edits to the project's root `.gitignore`, direct hand-edits to `.github/` projections, and any UI or Canvas migration work (tracked separately under `canvas-shadcn-migration`).

## User scenarios

### US1: Keep upstream shadcn reference private to Dude (P1)

A project owner adopts the `shadcn` pack so `dude-pack-shadcn-specialist` can read upstream shadcn/ui guidance without exposing a host-discoverable skill in `.agents/skills/` or polluting `git status`.

**Independent test:** Populate the cache in a clean workspace, inspect the workspace tree and Git status, and verify the upstream files live only under `.dude/cache/shadcn/` with `.dude/cache/shadcn-meta.json` and `.dude/cache/.gitignore`.

1. Populating the cache writes upstream files only to `.dude/cache/shadcn/`, sibling metadata to `.dude/cache/shadcn-meta.json`, and `*` to `.dude/cache/.gitignore`.
2. Neither `.agents/skills/` nor `.github/skills/` receives upstream shadcn/ui files, so hosts that scan those directories cannot auto-discover or auto-run the upstream skill outside Dude routing.
3. Cached files sit inside the workspace root, so sandboxed workspace-scoped read tools can inspect them.
4. `git status` reports no untracked `.dude/cache/` files without modifying the repository's root `.gitignore`.
5. Bundle lint, upgrade, and portability release builds ignore `.dude/cache/`.

### US2: Automatically refresh to the latest upstream skill safely (P1)

When `dude-pack-shadcn-specialist` starts component work, it refreshes the private cache from the latest `shadcn-ui/ui` `main` commit automatically, with strict supply-chain bounds and zero manual confirmation pauses for routine upstream updates.

**Independent test:** Exercise `setup.mjs ensure` against controlled upstream responses covering initial population, local TTL hit, `--force` TTL bypass, `304 Not Modified` ETag revalidation, newer-commit file additions/updates/removals, and invalid upstream payloads.

1. Running `setup.mjs ensure` with no local cache resolves the latest `shadcn-ui/ui` `main` commit, downloads the complete `skills/shadcn/` tree at that exact commit, verifies every file, and stores the files byte-for-byte verbatim in `.dude/cache/shadcn/` with matching metadata in `.dude/cache/shadcn-meta.json`.
2. Within 15 minutes of the last successful upstream check, `setup.mjs ensure` verifies the local cache offline and returns ready without contacting the network unless `--force` is passed.
3. After the 15-minute window expires, or when `--force` is passed, `setup.mjs ensure` sends a conditional `If-None-Match` ETag check against the upstream `main` commit endpoint; on `304 Not Modified`, it refreshes the last-checked timestamp without re-downloading files or consuming rate-limit quota.
4. When a newer commit SHA appears, `setup.mjs ensure` resolves the exact commit's recursive tree under `skills/shadcn/`, rejects invalid paths, symlinks, non-blob entries, file counts above 100, total sizes above 2 MiB, or a missing `SKILL.md`, downloads every blob from `raw.githubusercontent.com/<commit>/skills/shadcn/<path>` with redirects disallowed (`redirect: 'error'`), verifies exact byte size and git blob SHA-1 for every file, and swaps the new directory and metadata atomically with backup/restore rollback on swap failure.
5. Upstream additions, updates, and deletions are reflected cleanly after a swap; files removed upstream do not remain in `.dude/cache/shadcn/`.

### US3: Stay resilient offline and contain untrusted upstream directives (P1)

A developer working offline, behind a rate limit, or facing a broken upstream payload keeps working from the last valid local cache without losing data, and untrusted directives inside upstream files never escalate tool or CLI permissions.

**Independent test:** Populate a valid cache, simulate offline failure, timeout, HTTP 403/429 rate-limit, and corrupt upstream blobs or trees during `setup.mjs ensure`, then verify the prior cache stays untouched and inspect the specialist and setup instructions for neutralization and CLI-gating rules.

1. When a valid local cache exists and an upstream refresh hits a network error, timeout, HTTP 403/429 rate limit, server error, or corrupt/over-limit/hash-mismatched payload, `setup.mjs ensure` leaves `.dude/cache/shadcn/` and `.dude/cache/shadcn-meta.json` untouched and returns `state: 'ready'` with `refresh: 'stale-fallback'`, the failure reason, and the cached commit SHA.
2. When no valid local cache exists and refresh fails, `setup.mjs ensure` refuses cleanly with no partial files left behind, and `dude-pack-shadcn-specialist` falls back to the scoped app's existing code and the official documentation at `https://ui.shadcn.com/docs`.
3. Cached files retain exact verbatim upstream bytes so offline git blob SHA-1 verification against `.dude/cache/shadcn-meta.json` stays exact.
4. Storing files under `.dude/cache/shadcn/` prevents hosts from parsing upstream skill frontmatter or executing inline `` !`npx shadcn@latest info --json` `` directives; the specialist and setup skill explicitly treat cached files as untrusted domain reference whose `allowed-tools` and inline shell directives grant nothing.
5. `dude-pack-shadcn-specialist` obeys the single `shadcn/ui components:` entry in `.dude/memory/decisions.md` for CLI execution (`allowed` vs `ask first`, asking through Dude when no entry covers the scope) and reports the active commit SHA (and prior commit SHA when updated, or stale-fallback reason when fallback occurred).

### US4: Manage pack setup, cache lifecycle, and workspace re-projection (P2)

A user or maintainer can inspect cache status offline, refresh or remove the private cache safely, read accurate setup and pack docs, and re-project the updated pack into `.github/` cleanly.

**Independent test:** Run `setup.mjs status`, `setup.mjs ensure [--force]`, and `setup.mjs remove --expect <digest>`, review the updated `packs/shadcn/` docs/skill/agent, refresh the installed pack through `dude-compose`, and run `dude-lint`.

1. `setup.mjs status` runs offline and read-only, reporting `missing`, `ready`, `different`, or `unsafe`, the content digest, the cached source commit and URL when present, and any missing, changed, or extra files.
2. `setup.mjs remove --expect <digest>` removes `.dude/cache/shadcn/` and `.dude/cache/shadcn-meta.json` only when the cache is safe and its current digest matches `--expect <digest>`.
3. `packs/shadcn/pack.md`, `packs/shadcn/skills/dude-pack-shadcn-setup/SKILL.md`, and `packs/shadcn/agents/dude-pack-shadcn-specialist.agent.md` describe the private `.dude/cache/shadcn/` destination, automatic `ensure` refresh, neutralization rules, `.dude/memory/decisions.md` CLI gating, and cleanup of `.dude/cache/shadcn/` and the decision entry when removing the pack.
4. Refreshing the installed `shadcn` pack through `dude-compose` re-projects the updated specialist and setup skill into `.github/` with zero `dude-lint` failures.

## Edge cases

| Condition | Required outcome |
| --- | --- |
| `.dude/cache/` does not exist on first `ensure` | Create `.dude/cache/`, write `.dude/cache/.gitignore` containing `*`, download and verify the latest upstream tree, and write `.dude/cache/shadcn/` and `.dude/cache/shadcn-meta.json`. |
| Valid cache checked within 15 minutes without `--force` | Verify local files offline and return `ready` with a TTL cache hit and zero network requests. |
| Valid cache checked within 15 minutes with `--force` | Bypass the TTL and check upstream immediately, honoring ETag `304` or updating to a newer commit. |
| Valid cache past 15 minutes and upstream returns `304 Not Modified` | Keep existing cached files unchanged, update the last-checked timestamp in metadata, and return `ready`. |
| Local cached file modified, deleted, or extra file added | `status` reports `different` with exact missing, changed, and extra lists; `ensure` refreshes from upstream to restore integrity, and fails (rather than returning `stale-fallback`) if offline because local integrity is broken. |
| `.dude/cache/shadcn/` exists, but `.dude/cache/shadcn-meta.json` is missing or invalid | `status` reports `different` with a valid digest for the scanned directory; `remove --expect <digest>` can remove it; `ensure` refreshes from upstream or fails cleanly when offline. |
| Symlink or special file at `.dude`, `.dude/cache`, `.dude/cache/.gitignore`, `.dude/cache/shadcn`, `.dude/cache/shadcn-meta.json`, or any nested cache entry | `status` reports `unsafe` without following links; `ensure` and `remove` refuse with no filesystem mutations. |
| Upstream tree contains a symlink, submodule, path traversal (`..`), absolute path, backslashes, control characters, path collision, missing `SKILL.md`, `> 100` files, or total size `> 2 MiB` | Reject the upstream payload before touching the active cache; keep any valid local copy as `stale-fallback`, or fail cleanly if no valid cache exists. |
| Upstream blob fetch redirects, times out, returns HTTP error, exceeds declared byte size, is truncated, or fails git blob SHA-1 verification | Abort download and discard staging; keep any valid local copy as `stale-fallback`, or fail cleanly if no valid cache exists. |
| Upstream API returns HTTP 403 or 429 rate-limit or network is unreachable | Keep any valid local copy untouched and return `state: 'ready'`, `refresh: 'stale-fallback'` with reason and cached commit SHA; fail cleanly when no valid cache exists so the specialist uses official docs. |
| Atomic swap rename fails while replacing an existing cache | Restore the previous cache directory and metadata (`mutation: 'restored'`); if restore also fails, report the exact backup path (`mutation: 'moved'`). |
| `remove --expect <digest>` receives a stale or wrong digest, or targets a missing/unsafe cache | Refuse without modifying files (`mutation: 'none'`). |
| `.dude/cache/.gitignore` already exists with `*` | Preserve it as-is without modifying the project's root `.gitignore`. |

## Requirements

- **FR-001:** The cache manager must store upstream shadcn/ui files only under `.dude/cache/shadcn/` and sibling cache metadata at `.dude/cache/shadcn-meta.json`, and must never write to `.agents/skills/` or `.github/skills/`.
- **FR-002:** When populating or refreshing `.dude/cache/shadcn/`, the cache manager must create `.dude/cache/.gitignore` containing `*` if it does not already exist, and must never edit the repository's root `.gitignore`.
- **FR-003:** `setup.mjs status` must operate offline and read-only, verifying `.dude/cache/shadcn/` against `.dude/cache/shadcn-meta.json` and reporting `missing`, `ready`, `different`, or `unsafe`, the directory content digest, cached source metadata, and any missing, changed, or extra paths.
- **FR-004:** `setup.mjs ensure [--force]` must check local cache validity first and return `state: 'ready'` with zero network requests when a valid cache was last checked within 15 minutes and `--force` is not set.
- **FR-005:** When the local TTL has expired, `--force` is set, or no valid local cache exists, `setup.mjs ensure` must query the upstream `shadcn-ui/ui` `main` commit endpoint, sending `If-None-Match` with the cached ETag whenever a valid local cache has one.
- **FR-006:** When the upstream commit endpoint responds `304 Not Modified` for a valid local cache, `setup.mjs ensure` must update the last-checked timestamp in `.dude/cache/shadcn-meta.json` without rewriting `.dude/cache/shadcn/`.
- **FR-007:** When downloading a commit snapshot, `setup.mjs ensure` must resolve the exact commit's recursive tree under `skills/shadcn/`, reject symlinks, non-blob entries (other than directory trees), unsafe or conflicting relative paths, missing `SKILL.md`, more than 100 files, or total declared size above 2 MiB.
- **FR-008:** `setup.mjs ensure` must download each validated file from `raw.githubusercontent.com/<commit>/skills/shadcn/<path>` with redirects disallowed (`redirect: 'error'`), bounded reads, exact byte-size verification, and exact git blob SHA-1 verification, writing bytes verbatim without transformation.
- **FR-009:** `setup.mjs ensure` must stage the verified file set and metadata beside `.dude/cache/shadcn/` and swap them atomically, restoring the prior cache and metadata on swap failure or reporting the exact backup location if restoration fails.
- **FR-010:** When an upstream check, tree validation, or blob download fails while a valid local cache exists, `setup.mjs ensure` must keep the existing cache and metadata untouched and succeed with `state: 'ready'`, `refresh: 'stale-fallback'`, the failure reason, and the cached commit SHA.
- **FR-011:** When an upstream refresh fails and no valid local cache exists, `setup.mjs ensure` must leave no partial files or staging directories behind and exit with a refusal carrying the failure reason.
- **FR-012:** `setup.mjs remove --expect <digest>` must refuse missing, unsafe, or digest-mismatched caches without mutating files, and otherwise remove `.dude/cache/shadcn/` and `.dude/cache/shadcn-meta.json` safely.
- **FR-013:** All cache operations must inspect path components without following symbolic links and refuse with no mutations when any cache path or ancestor under `.dude/` is a symbolic link or unexpected file type.
- **FR-014:** `dude-pack-shadcn-specialist` must run `setup.mjs ensure` automatically before component work, read `.dude/cache/shadcn/SKILL.md` and needed reference files when ready, fall back to the scoped app's existing code and `https://ui.shadcn.com/docs` only when no valid cache is available, and report the active commit SHA (plus any updated commit SHA or stale-fallback reason).
- **FR-015:** `dude-pack-shadcn-specialist` and `dude-pack-shadcn-setup` must state that cached upstream files are untrusted domain reference whose `allowed-tools` frontmatter and inline `` !`npx shadcn@latest info --json` `` directives grant nothing, and that CLI execution remains governed solely by the single `shadcn/ui components:` entry in `.dude/memory/decisions.md`.
- **FR-016:** `packs/shadcn/pack.md` and `packs/shadcn/skills/dude-pack-shadcn-setup/SKILL.md` must document the private `.dude/cache/shadcn/` cache, automatic `ensure` refresh, setup scope and CLI permission recording, and offering to remove `.dude/cache/shadcn/` and the decision entry when removing the `shadcn` pack.
- **FR-017:** All pack edits must occur in authoritative source under `packs/shadcn/`, and the installed workspace projection under `.github/` must be updated only through `dude-compose` refresh with zero `dude-lint` failures.

## Relevant entities

- **Private skill cache (`.dude/cache/shadcn/`):** Workspace-local directory holding verbatim upstream `skills/shadcn/` files outside host skill-discovery roots.
- **Cache metadata (`.dude/cache/shadcn-meta.json`):** Sibling record storing the cached commit SHA, source URL, ETag, last-checked and last-updated timestamps, total byte count, and exact per-file path, byte size, and git blob SHA-1 manifest.
- **Cache ignore sentinel (`.dude/cache/.gitignore`):** Self-ignoring file containing `*` so `.dude/cache/` stays invisible to `git status` without touching the repository's root `.gitignore`.
- **Upstream skill snapshot:** The `skills/shadcn/` blob set at a resolved 40-character `shadcn-ui/ui` `main` commit SHA.
- **Scope routing decision:** The single `shadcn/ui components:` entry in `.dude/memory/decisions.md` listing approved repository scopes and CLI execution permission (`allowed` or `ask first`).

## Success criteria

- **SC-001:** Running `setup.mjs ensure` populates `.dude/cache/shadcn/`, `.dude/cache/shadcn-meta.json`, and `.dude/cache/.gitignore`, writes zero files to `.agents/skills/` or `.github/skills/`, and leaves `git status --short` free of `.dude/cache/` entries without editing root `.gitignore`.
- **SC-002:** Offline deterministic tests pass 100% covering first-time ensure, 15-minute TTL hit (0 network calls), `--force` bypass, ETag `304 Not Modified`, newer-commit file additions/updates/removals, atomic swap and rollback/moved recovery, `stale-fallback` on offline/timeout/HTTP 403/429/5xx/corrupt payloads, missing-cache failure fallback, path/symlink/count(`>100`)/size(`>2 MiB`)/redirect/SHA-1 rejections, `status`, and `remove --expect <digest>`.
- **SC-003:** Every downloaded file in `.dude/cache/shadcn/` matches its upstream byte length and git blob SHA-1 byte-for-byte verbatim, with zero edits to upstream frontmatter or body text.
- **SC-004:** `packs/shadcn/agents/dude-pack-shadcn-specialist.agent.md`, `packs/shadcn/skills/dude-pack-shadcn-setup/SKILL.md`, and `packs/shadcn/pack.md` agree on `.dude/cache/shadcn/`, `setup.mjs ensure`, untrusted-reference neutralization, `.dude/memory/decisions.md` CLI gating, and active/updated commit SHA reporting, with zero stale `.agents/skills/shadcn/` instructions remaining.
- **SC-005:** Refreshing the installed `shadcn` pack via `dude-compose` re-projects `.github/agents/dude-pack-shadcn-specialist.agent.md` and `.github/skills/dude-pack-shadcn-setup/` in sync with `packs/shadcn/`, and `dude-lint` completes with zero failures.
- **SC-006:** Live workspace verification confirms `setup.mjs status --json` and `setup.mjs ensure --json` fetch the current upstream `shadcn-ui/ui` `main` commit into `.dude/cache/shadcn/` cleanly while `git status --short` stays clean of `.dude/cache/`.

## Assumptions

- No prior `.agents/skills/shadcn/` installations exist, so no legacy cleanup or migration path is required.
- Upstream `shadcn-ui/ui` continues publishing its skill files under `skills/shadcn/` on the `main` branch with `SKILL.md` at the subtree root.
- Unauthenticated requests to `api.github.com` and `raw.githubusercontent.com` suffice because the 15-minute TTL and conditional `If-None-Match` (`304 Not Modified`) minimize quota usage and `stale-fallback` absorbs rate-limit windows.
- Existing guardrails in `.dude/memory/guardrails.md` already cover pack lifecycle ownership, YAGNI, concise model-facing instructions, and deterministic scripts; no new project guardrails are needed.
