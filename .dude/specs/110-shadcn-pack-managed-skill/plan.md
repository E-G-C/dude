# Dude-Managed Private shadcn Skill with Latest Refresh: implementation plan

Move the `shadcn` pack's upstream skill cache to `.dude/cache/shadcn/`, replace the hardcoded commit manifest in `setup.mjs` with bounded automatic refresh from `shadcn-ui/ui` `main`, update the pack's specialist, setup skill, and docs, and refresh the installed workspace pack through `dude-compose`. Keep the package lean with two sequential tasks and no extra supporting artifacts.

**Owner:** `.dude/ideas/110-shadcn-pack-managed-skill.md`
**Spec:** `.dude/specs/110-shadcn-pack-managed-skill/spec.md`

## Technical Context

**Language/Version**: JavaScript ES modules (`// @ts-check`) on Node.js >= 24.

**Primary Dependencies**: Node.js built-ins only (`node:crypto`, `node:fs`, `node:path`, `node:url`, `node:http`, `node:test`, `node:assert/strict`, global `fetch`, `AbortSignal.timeout`). Zero third-party packages.

**Storage**: Workspace-local private cache directory `.dude/cache/shadcn/`, sibling JSON metadata `.dude/cache/shadcn-meta.json`, and self-ignoring `.dude/cache/.gitignore` (`*\n`). Pack installation profile stays in `.dude/metadata/profile.md` (maintained only by `dude-compose`). Scope and CLI routing stays in `.dude/memory/decisions.md`.

**Testing**: Offline deterministic unit and CLI tests in `packs/shadcn/setup.test.mjs` via `node --test packs/shadcn/setup.test.mjs` using injected `fetchImpl` and loopback `node:http` fixtures; live smoke test of projected `.github/skills/dude-pack-shadcn-setup/setup.mjs` (`status --json` and `ensure --json`); bundle hygiene via `node .github/skills/dude-lint/lint.mjs .`.

**Target Platform**: Cross-platform macOS, Linux, and Windows on Node.js >= 24 and Dude-supported Copilot hosts.

**Project Type**: Optional Dude capability pack (`packs/shadcn/`) projected into `.github/` via `dude-compose`.

**Performance Goals**: Zero network requests on local TTL hits (15-minute default); zero GitHub rate-limit consumption on conditional ETag `304 Not Modified` responses; strict resource bounds (`<= 100` files, `<= 2 MiB` total skill content, 30-second timeout per HTTP request).

**Constraints**: Edit authoritative pack source only under `packs/shadcn/`; re-project into `.github/` only through `dude-compose`; never write `.agents/skills/` or root `.gitignore`; keep downloaded upstream bytes verbatim; zero new dependencies; apply YAGNI (no static commit fallback table, no legacy `.agents/skills/shadcn/` cleanup workflow).

## Chosen structure

Authoritative source changes live exclusively under `packs/shadcn/`:

| Path | Role |
| --- | --- |
| `packs/shadcn/skills/dude-pack-shadcn-setup/setup.mjs` | Private cache manager: `status`, `ensure [--force]`, and `remove --expect <digest>` with ETag/TTL caching, strict upstream validation, atomic swap/rollback, and `stale-fallback`. |
| `packs/shadcn/setup.test.mjs` | Offline deterministic tests covering all APIs, CLI flags/exit codes, loopback `redirect: 'error'` and ETag/tree flows, bounds, rollback, and `stale-fallback`. |
| `packs/shadcn/agents/dude-pack-shadcn-specialist.agent.md` | Specialist instructions: run `setup.mjs ensure --json` on startup, read `.dude/cache/shadcn/`, enforce untrusted-reference neutralization and `.dude/memory/decisions.md` CLI gating, report active/updated commit SHA or fallback status. |
| `packs/shadcn/skills/dude-pack-shadcn-setup/SKILL.md` | Setup, cache inspection/refresh/removal, neutralization explanation, scope/CLI decision recording, and pack-removal cache cleanup. |
| `packs/shadcn/pack.md` | Pack overview updated for private `.dude/cache/shadcn/` storage, automatic latest refresh, and maintainer guidance. |

Workspace projections refreshed exclusively through `dude-compose` (never hand-edited):

- `.github/agents/dude-pack-shadcn-specialist.agent.md`
- `.github/skills/dude-pack-shadcn-setup/SKILL.md`
- `.github/skills/dude-pack-shadcn-setup/setup.mjs`
- `.dude/metadata/profile.md` (maintained only by `compose.mjs` if updated)

No separate supporting artifacts (`research.md`, `data-model.md`, `contracts/`, or `checklists/`) are needed because the full CLI, API, and metadata contracts fit cleanly in this plan. No `ObjectiveRegistry` is used.

## Exact `setup.mjs` CLI, API, and metadata contract

### Paths and bounds

- `CACHE_DIR = '.dude/cache'`
- `DESTINATION = '.dude/cache/shadcn'`
- `META_PATH = '.dude/cache/shadcn-meta.json'`
- `GITIGNORE_PATH = '.dude/cache/.gitignore'` (contents: `*\n`)
- `UPSTREAM = { repository: 'shadcn-ui/ui', branch: 'main', path: 'skills/shadcn' }`
- `DEFAULT_TTL_MS = 15 * 60 * 1000` (15 minutes)
- `FETCH_TIMEOUT_MS = 30_000`
- `MAX_FILES = 100`
- `MAX_TOTAL_BYTES = 2 * 1024 * 1024` (2,097,152 bytes)
- `MAX_COMMIT_JSON_BYTES = 256 * 1024` and `MAX_TREE_JSON_BYTES = 16 * 1024 * 1024` (stream-bounded API JSON reads so an oversized upstream response cannot exhaust memory)
- Staging/backup sibling prefixes under `.dude/cache/`: `.shadcn-staging-<hex>`, `.shadcn-backup-<hex>`, `.shadcn-meta-<hex>.json`.

### Metadata schema (`.dude/cache/shadcn-meta.json`)

```json
{
  "version": 1,
  "source": {
    "repository": "shadcn-ui/ui",
    "branch": "main",
    "path": "skills/shadcn",
    "commit": "1ce6afd323885eb1844bf4812f1555ca9dba01fc",
    "url": "https://github.com/shadcn-ui/ui/tree/1ce6afd323885eb1844bf4812f1555ca9dba01fc/skills/shadcn"
  },
  "etag": "W/\"...\"",
  "lastCheckedAt": "2026-12-12T21:00:00.000Z",
  "updatedAt": "2026-12-12T21:00:00.000Z",
  "totalBytes": 165000,
  "files": [
    {
      "path": "SKILL.md",
      "sha": "54da13fb6fdca971ec9ee4651cf5ff2cdab2236d",
      "size": 21606
    }
  ]
}
```

Strict validation on read:
- `version === 1`
- `source.repository === 'shadcn-ui/ui'`, `source.branch === 'main'`, `source.path === 'skills/shadcn'`, `source.commit` matches `/^[0-9a-f]{40}$/`, `source.url` equals `https://github.com/shadcn-ui/ui/tree/${commit}/skills/shadcn`
- `etag` is a non-empty string or `null`
- `lastCheckedAt` and `updatedAt` parse to finite timestamps (`Number.isFinite(Date.parse(...))`)
- `files` is a non-empty array of `<= MAX_FILES` sorted unique entries with validated POSIX relative paths, 40-hex `sha`, non-negative integer `size`, `SKILL.md` present, and exact sum equal to `totalBytes <= MAX_TOTAL_BYTES`.

### CLI commands and exit codes

Exit codes: `0` success, `1` usage error, `2` refused or failed operation. JSON failures always emit `{ ok: false, error, mutation }` where `mutation` is `'none' | 'restored' | 'moved'`.

```text
node setup.mjs status [--root <dir>] [--json]
node setup.mjs ensure [--force] [--root <dir>] [--json]
node setup.mjs remove --expect <digest> [--root <dir>] [--json]
```

Old static `install` and `install --replace` subcommands are retired because there is no embedded commit pin and no existing install to migrate.

### Programmatic ESM API

- `status(root)` -> `Status`
  - Offline and read-only. Never creates directories or follows symlinks.
  - Checks `.dude`, `.dude/cache`, `.dude/cache/.gitignore`, `.dude/cache/shadcn`, `.dude/cache/shadcn-meta.json`, and every descendant of `.dude/cache/shadcn/` via `lstatSync`. Any symlink or wrong entry type produces `state: 'unsafe'` with `reason` and `digest: null`.
  - When `.dude/cache/shadcn/` does not exist, returns `state: 'missing'`, `digest: null`, `source` (repository/branch/path, `commit: null`, `url: null`), `destination: '.dude/cache/shadcn'`, `files: []`, `totalBytes: 0`.
  - When `.dude/cache/shadcn/` exists and metadata is missing or invalid, computes the directory `digest` (`sha256:` over sorted `<posix path>\0<sha256 hex>\n` lines) and returns `state: 'different'`, `reason: 'cache metadata is missing or invalid'`, `extra: [...scannedPaths]`, so `remove --expect <digest>` works safely and `ensure` knows local integrity is unproven.
  - When `.dude/cache/shadcn/` exists and metadata is valid, compares every regular file's byte length and git blob SHA-1 (`sha1("blob <size>\0" + bytes)`) against `meta.files`, ignoring empty directories. Zero differences -> `state: 'ready'`; otherwise `state: 'different'` with sorted `missing`, `changed`, and `extra` arrays.

- `ensure(root, { force = false, fetchImpl = globalThis.fetch, ttlMs = DEFAULT_TTL_MS, now = () => Date.now() } = {})` -> `Promise<EnsureResult>`
  1. Require `typeof fetchImpl === 'function'` up front; if absent, throw `SetupError('fetch is unavailable; use Node.js 24 or later', 'none')`.
  2. Run symlink and path-type preflight across `.dude`, `.dude/cache`, `.dude/cache/.gitignore`, `.dude/cache/shadcn`, and `.dude/cache/shadcn-meta.json`. If `status(root)` reports `unsafe`, throw `SetupError` (`mutation: 'none'`) immediately without touching the network or disk.
  3. Determine `localValid = current.state === 'ready' && validMeta !== null`.
  4. **TTL hit:** If `localValid && !force` and `now() - Date.parse(meta.lastCheckedAt) >= 0` and `< ttlMs`:
     - Ensure `.dude/cache/.gitignore` exists (write `*\n` when absent; refuse if symlink or non-file).
     - Return `{ ...current, refresh: 'cached-ttl' }` with zero `fetchImpl` calls.
  5. **Upstream commit check:** Request `GET https://api.github.com/repos/shadcn-ui/ui/commits/main` with `Accept: application/vnd.github+json`, `User-Agent: dude-pack-shadcn-setup`, `redirect: 'error'`, `signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)`, and `If-None-Match: meta.etag` when `localValid && meta.etag`.
     - On `304 Not Modified` (only valid when `localValid`): atomically write updated `lastCheckedAt` (and response `etag` if present) to `.dude/cache/shadcn-meta.json`, ensure `.dude/cache/.gitignore`, and return `{ ...current, lastCheckedAt, refresh: 'not-modified' }`.
     - On `200 OK`: read bounded JSON (`<= MAX_COMMIT_JSON_BYTES`), validate 40-hex `sha`, extract response `etag` (or `null`), and capture `commit.tree.sha` if present.
     - If `localValid && sha === meta.source.commit`: atomically update `lastCheckedAt` and `etag` in `.dude/cache/shadcn-meta.json`, ensure `.dude/cache/.gitignore`, and return `{ ...current, lastCheckedAt, refresh: 'up-to-date' }`.
  6. **Upstream tree resolution:** Fetch `GET https://api.github.com/repos/shadcn-ui/ui/git/trees/${sha}?recursive=1` (`Accept: application/vnd.github+json`, `User-Agent: dude-pack-shadcn-setup`, `redirect: 'error'`, timeout, bounded JSON `<= MAX_TREE_JSON_BYTES`).
     - If the root recursive response returns `truncated: true`, resolve the `skills/shadcn` subtree SHA directly by walking `git/trees/${rootTreeSha}` -> `skills` -> `shadcn` -> `git/trees/${shadcnTreeSha}?recursive=1` (rejecting if that subtree is missing or still `truncated: true`). That preserves a single API request in the common non-truncated case while staying resilient if the monorepo grows past GitHub's root recursive tree truncation threshold.
     - Filter entries belonging to `skills/shadcn/` (or direct entries if fetched via the `skills/shadcn` subtree SHA):
       - Skip `type === 'tree'`.
       - Reject any entry with `mode === '120000'` (symlink), `mode === '160000'` (gitlink/submodule), or `type !== 'blob'`.
       - Validate relative POSIX path: non-empty, no leading/trailing `/`, no `//`, no `.` or `..` segments, no `\`, no `:`, no ASCII control characters (`0x00`-`0x1f`, `0x7f`), no exact or case-insensitive duplicate paths, no file/directory prefix clash.
       - Validate 40-hex `sha` and non-negative integer `size`.
     - Enforce `files.length >= 1`, `files.length <= MAX_FILES`, `SKILL.md` present, and `totalBytes <= MAX_TOTAL_BYTES`.
  7. **Blob download & verification:** For each validated file, fetch `https://raw.githubusercontent.com/shadcn-ui/ui/${sha}/skills/shadcn/${encodedPath}` with `redirect: 'error'`, `signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)`, and no authorization headers. Stream at most `file.size` bytes (`readAtMost`), verify `bytes.length === file.size`, and verify `gitBlobSha(bytes) === file.sha`. Retain exact verbatim bytes.
  8. **Atomic swap & rollback:**
     - Create `.dude/cache/` if needed and ensure `.dude/cache/.gitignore` exists containing `*\n` (never touching root `.gitignore`).
     - Stage verified files into `.dude/cache/.shadcn-staging-<hex>` and new metadata JSON into `.dude/cache/.shadcn-meta-<hex>.json`.
     - If `.dude/cache/shadcn` does not exist: rename staging -> `.dude/cache/shadcn` and temp meta -> `.dude/cache/shadcn-meta.json` (rolling back directory if meta rename fails). Return `refresh: 'installed'`.
     - If `.dude/cache/shadcn` exists: back up existing metadata bytes (if present) and rename `.dude/cache/shadcn` -> `.dude/cache/.shadcn-backup-<hex>`, then rename staging -> `.dude/cache/shadcn` and temp meta -> `.dude/cache/shadcn-meta.json`. On rename failure, restore previous directory and metadata (`mutation: 'restored'`), or report exact backup path (`mutation: 'moved'`) if restore fails. Delete backup on success (attach `warning` if backup cleanup fails). Return `refresh: 'updated'` (with `previousCommit` when replacing an older valid commit).
  9. **Graceful `stale-fallback`:** Any failure during steps 5, 6, or 7 (network error, timeout, HTTP 403/429 rate-limit, HTTP 5xx/4xx, redirect, invalid/truncated JSON, path/symlink/count/size cap violation, or blob size/SHA-1 mismatch) cleans up any temporary staging artifacts and:
     - If `localValid`: returns `{ ...current, refresh: 'stale-fallback', fallbackReason: describe(error) }` with exit code `0` (`ok: true`), leaving `.dude/cache/shadcn/` and `.dude/cache/shadcn-meta.json` untouched.
     - If `!localValid`: throws `SetupError` (`mutation: 'none'`) -> exit code `2` (`ok: false`).

- `remove(root, { expect })` -> `Status`
  - Calls `status(root)` and requires `expect`, non-missing, non-unsafe, and `current.digest === expect`.
  - Renames `.dude/cache/shadcn` aside to `.dude/cache/.shadcn-backup-<hex>`, removes `.dude/cache/shadcn-meta.json` (if present), and deletes the moved directory (warning if leftover cleanup fails). Leaves `.dude/cache/.gitignore` intact (or safe if `.dude/cache/` remains). Returns `state: 'missing'`, `digest: null`.

## Guardrail checks

- **Pack lifecycle rule:** Edit source only under `packs/shadcn/`. Refresh the installed workspace projection with `node .github/skills/dude-compose/compose.mjs refresh shadcn --root . --no-fetch`. Avoid passing `--source ./packs` during workspace refresh because `compose.mjs` marks any `--source` refresh as `"custom": true` in `.dude/metadata/profile.md` with a machine-specific absolute path; `--no-fetch` reads the built-in local `packs/` catalog (`packs_path: "packs"` in `.dude/metadata/bundle-manifest.md`) while keeping `shadcn` unmarked in the profile (matching Feature 096/097).
- **Deterministic scripts:** Keep all caching, ETag/TTL checks, tree validation, SHA-1 hashing, atomic swaps, and error/fallback reporting deterministic inside `setup.mjs`.
- **Concise model-facing instructions:** Update `dude-pack-shadcn-specialist.agent.md` and `dude-pack-shadcn-setup/SKILL.md` cleanly without redundant prose while keeping neutralization, CLI permission gating, and commit SHA reporting explicit.
- **YAGNI:** Drop the retired hardcoded 21-file `MANIFEST`, static `install`/`install --replace` commands, and legacy `.agents/skills/shadcn/` cleanup prompts; add no extra config files or dependencies.
- **No new project guardrails:** `.dude/memory/guardrails.md` already contains the governing project rules.

## Delivery phases

1. **Phase 1 (`T001@8f3a2c71`):** Implement the private `.dude/cache/shadcn/` cache manager (`status`, `ensure [--force]`, `remove --expect <digest>`) in `packs/shadcn/skills/dude-pack-shadcn-setup/setup.mjs` and replace/expand `packs/shadcn/setup.test.mjs` with offline deterministic tests covering every success, cache-hit, validation, rollback, and `stale-fallback` path. Verify with `node --test packs/shadcn/setup.test.mjs`.
2. **Phase 2 (`T002@4d9e6b18`):** Update `packs/shadcn/agents/dude-pack-shadcn-specialist.agent.md`, `packs/shadcn/skills/dude-pack-shadcn-setup/SKILL.md`, and `packs/shadcn/pack.md` for the private cache, automatic `ensure` refresh, untrusted-reference neutralization, `.dude/memory/decisions.md` CLI gating, commit SHA reporting, and pack-removal cache cleanup. Refresh the installed `shadcn` pack in this workspace via `node .github/skills/dude-compose/compose.mjs refresh shadcn --root . --no-fetch`. Verify offline tests, live `status --json` and `ensure --json` against `.dude/cache/shadcn/` with clean `git status --short`, pack verification (`compose.mjs verify`), and `node .github/skills/dude-lint/lint.mjs .` (`0` failures).

## Risks

- **Upstream monorepo growth:** If `shadcn-ui/ui` grows past GitHub's recursive tree truncation threshold, the root `git/trees/<sha>?recursive=1` call would set `truncated: true`. Falling back to walking `commit.tree.sha` -> `skills` -> `shadcn` -> `git/trees/<subtreeSha>?recursive=1` prevents false failures without adding extra calls in the normal case.
- **Local CI drift check with populated cache:** `.github/workflows/ci.yml` checks `git status --porcelain --ignored --untracked-files=all -- src .github .dude` in CI checkouts (where `.dude/cache/` is absent). Locally, populating `.dude/cache/` leaves `git status --short` clean, while `--ignored -- .dude` will list `.dude/cache/` until removed via `setup.mjs remove --expect <digest>` or deleting `.dude/cache/`. This does not affect CI checkouts because `.dude/cache/` is never committed.
- **Unauthenticated GitHub API rate limits (60 req/hr/IP):** The 15-minute TTL plus conditional `If-None-Match` (`304 Not Modified`) prevents steady-state quota consumption; transient 403/429 responses degrade cleanly to `stale-fallback` whenever a valid local cache exists.
