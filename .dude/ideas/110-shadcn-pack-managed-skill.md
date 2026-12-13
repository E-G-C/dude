---
title: Dude-Managed Private shadcn Skill with Latest Refresh
slug: shadcn-pack-managed-skill
status: defined
spec_path: .dude/specs/110-shadcn-pack-managed-skill/spec.md
work_intent: maintain
work_domain: code
---

# Idea: Dude-Managed Private shadcn Skill with Latest Refresh

## Idea

Update `packs/shadcn/` so the `shadcn` pack stores the upstream shadcn/ui skill reference in a Dude-private path instead of `.agents/skills/shadcn/`. That keeps component work inside Dude routing under `dude-pack-shadcn-specialist` and replaces the static commit pin with automatic refresh to the latest upstream skill.

At 2026-12-12T20:23:15Z (`2026-12-12T15:23:15-05:00`), the user asked:

> If I install shadcn Will they bypass Dude Routing?

At 2026-12-12T20:28:52Z (`2026-12-12T15:28:52-05:00`), the user stated:

> I want the dude specialist to grab the skill and handle it. I don't want the skill by itself. I want dude handle the routing  and handle the skill.

At 2026-12-12T20:31:13Z (`2026-12-12T15:31:13-05:00`), choosing Option 1 (updating `packs/shadcn/` to store the upstream reference privately under Dude instead of `.agents/skills/shadcn/`), the user added:

> 1, But always will use the latest. So it should refresh itself, probably.We do that.

At 2026-12-12T20:41:41Z (`2026-12-12T15:41:41-05:00`), confirming the two-idea split proposal (`shadcn-pack-managed-skill` and `canvas-shadcn-migration`), the user replied:

> I confirm both, go ahead

## Open Questions

For definition; no answer is needed to capture this idea.

1. Which Dude-private destination should store the upstream shadcn reference (for example `.dude/references/shadcn/` or another non-host-discovered path under `.dude/`), and should that folder be committed or gitignored?
   Answer: Store the upstream reference in `.dude/cache/shadcn/` (with sibling metadata at `.dude/cache/shadcn-meta.json` holding commit SHA, ETag, and last-checked timestamp) and keep it gitignored automatically through a self-ignoring `.dude/cache/.gitignore` containing `*`. Placing the copy under `.dude/cache/` keeps it outside `.agents/skills/` and `.github/skills/` so Copilot and other hosts never auto-discover or auto-run it, keeps it inside the workspace root so workspace-scoped `read` tools work in sandboxed hosts, and keeps it ignored by `dude-lint`, `dude-bundle-upgrade`, and `dude-portability` release builds. A self-ignoring `.dude/cache/.gitignore` keeps `git status` clean in every repository without editing the project's root `.gitignore` or committing third-party upstream churn when auto-refresh runs. (Adopted from Dude recommendation per user direction at 2026-12-12T20:56:03Z.)
2. How should automatic refresh handle upstream changes: refresh automatically from `shadcn-ui/ui` `main` whenever `dude-pack-shadcn-specialist` starts (with blob-SHA verification and fallback to the last valid local copy when offline or rate-limited), or pause for confirmation whenever the fetched commit or diff changes because upstream `SKILL.md` is untrusted external prompt text?
   Answer: Refresh automatically from `shadcn-ui/ui` `main` through `setup.mjs ensure` when `dude-pack-shadcn-specialist` starts, with zero manual confirmation pause on ordinary upstream updates. Check GitHub's commits API with conditional `If-None-Match` (ETag) headers and a short local time-to-live (TTL), such as 15 minutes unless `--force` is passed, so unchanged `304 Not Modified` responses consume zero rate-limit quota. When a newer commit SHA appears, resolve the recursive tree at that exact commit, enforce strict path, symlink, file-count, and total-size caps, download blobs from `raw.githubusercontent.com/<commit>/skills/shadcn/<path>` with `redirect: 'error'`, verify exact byte size and git blob SHA-1 for every file, and swap atomically with rollback. If offline, rate-limited, or upstream validation fails, preserve the last valid local copy untouched and report `stale-fallback` (falling back to `ui.shadcn.com/docs` only if no local copy exists yet). Always report the active commit SHA, and any updated commit SHA, in specialist output for transparency. (Adopted from Dude recommendation per user direction at 2026-12-12T20:56:03Z.)
3. Should existing installations that already have `.agents/skills/shadcn/` receive an explicit cleanup prompt or stay untouched?
   Answer:there are no existing installs,I'm the only user and haven't used it yet
4. Should the pack strip or document neutralization of upstream `allowed-tools` and inline `` !`npx shadcn@latest info --json` `` frontmatter and body directives even inside the private path?
   Answer: Preserve upstream files byte-for-byte verbatim inside `.dude/cache/shadcn/` and enforce neutralization in `dude-pack-shadcn-specialist.agent.md` and `dude-pack-shadcn-setup/SKILL.md`. Keeping bytes unmodified preserves exact offline git blob SHA-1 verification against `.dude/cache/shadcn-meta.json` and avoids fragile Markdown rewriting. Storing files under `.dude/cache/shadcn/` prevents hosts from parsing skill frontmatter or executing `` !`...` `` directives, while `dude-pack-shadcn-specialist` treats all cached files strictly as untrusted domain reference and obeys `.dude/memory/decisions.md` for CLI execution. (Adopted from Dude recommendation per user direction at 2026-12-12T20:56:03Z.)

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Captured alongside `canvas-shadcn-migration` after the user confirmed the two-idea split. Storing the upstream reference outside `.agents/skills/shadcn/` prevents hosts that scan `.agents/skills/` from loading the skill directly and bypassing Dude routing.

### Current pack baseline

Grounded in `packs/shadcn/` (`pack.md`, `skills/dude-pack-shadcn-setup/setup.mjs`, `skills/dude-pack-shadcn-setup/SKILL.md`, `agents/dude-pack-shadcn-specialist.agent.md`, and `setup.test.mjs`):

- `setup.mjs` currently hardcodes `.agents/skills/shadcn/` at static `shadcn-ui/ui` commit `0e5b2e621a9ee4cf6a604bbe6c5c0d5b70561eb4` (`2026-11-25`, 21 files).
- Upstream `shadcn-ui/ui` `main` is at `1ce6afd323885eb1844bf4812f1555ca9dba01fc` (`2026-12-07`, 22 files, adding `rules/ui-sdk.md`).
- `dude-pack-shadcn-specialist.agent.md` currently checks `setup.mjs status` and reads `.agents/skills/shadcn/SKILL.md` when `ready`, leaving install, replace, and remove exclusively to the setup flow.

### Resolved direction

All four open questions are answered. The user answered Q3 directly (no existing `.agents/skills/shadcn/` installs exist, so no legacy cleanup prompt is needed). At 2026-12-12T20:56:03Z (`2026-12-12T15:56:03-05:00`), the user directed Dude to adopt its recommendations for the remaining questions:

> All the others are use your recommendations. Think harder before making a conclusion then  it    for answers.

- Cache location: `.dude/cache/shadcn/` with sibling `.dude/cache/shadcn-meta.json` and a self-ignoring `.dude/cache/.gitignore` containing `*`.
- Refresh path: `setup.mjs ensure` runs automatically when `dude-pack-shadcn-specialist` starts, using conditional ETag checks, a short local TTL (`--force` bypass), strict tree/size caps, exact byte-size and git blob SHA-1 verification, atomic swap with rollback, `stale-fallback` retention on failure, and active/updated commit SHA reporting.
- Neutralization: retain downloaded files verbatim for offline SHA-1 verification and enforce untrusted-reference rules plus `.dude/memory/decisions.md` CLI gating in `dude-pack-shadcn-specialist.agent.md` and `dude-pack-shadcn-setup/SKILL.md`.

### Guardrails and verification expectations

- **Pack lifecycle:** Edit authoritative source only under `packs/shadcn/` and re-project through `compose refresh shadcn`. Never hand-edit installed `.github/` projections.
- **Supply-chain and offline handling:** Refreshing from `shadcn-ui/ui` `main` fetches untrusted external prompt text (`SKILL.md` and rule files) over the network. Definition must cover strict path, symlink, file-count, and total-size caps, `redirect: 'error'` downloads, exact byte-size and git blob SHA-1 verification, atomic staging and rollback, and `stale-fallback` retention when offline, rate-limited, or invalid.
- **Deterministic tests:** Keep `packs/shadcn/setup.test.mjs` offline and deterministic with injected `fetch` or loopback HTTP fixtures covering fresh refresh, TTL and `304 Not Modified` cache hits, upstream file additions or updates, `stale-fallback` offline and rate-limit handling, and corrupt or over-limit payload rejection.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-12T20:42:03Z - brainstorm: Captured first draft per user confirmation of the two-idea split with canvas-shadcn-migration.
- 2026-12-12T20:58:23Z - brainstorm: Refreshed draft ledger with user-delegated recommendations for Q1, Q2, and Q4 (preserving Q3 verbatim) and updated Brainstorm Notes; all open questions resolved for explicit define.
- 2026-12-12T21:07:45Z - define: Published first definition at .dude/specs/110-shadcn-pack-managed-skill/spec.md.
- 2026-12-12T21:15:55Z - work: Claimed T001@8f3a2c71 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-12T22:02:26Z - close: T001@8f3a2c71 settled by autonomous Work (`ended`/`task-settled`; occurrence `c5e5a8950b9a1b19503a3e95705a17264d8dfe5afb400bb41cabde427b3c8730`; `packs/shadcn/setup.test.mjs` 18/18 offline pass, `node --check` exit 0; independent Reviewer accepted with 0 findings after dirPrefixes collision fix).
- 2026-12-12T22:02:46Z - work: Claimed T002@4d9e6b18 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-12T22:24:32Z - close: T002@4d9e6b18 settled by autonomous Work (`ended`/`task-settled`; occurrence `362c3e82cbdc23e008b2faedfb458ac120c442ec26e9565004fe441849f13a77`; `packs/shadcn/setup.test.mjs` 18/18, live `setup.mjs ensure --json` fetched `shadcn-ui/ui` `main` `c666d3cf934de461faf5ebfb24717cf06ab3bbd5` 22 files / 173,348 B with 0 `.dude/cache` entries in `git status --short`, `cached-ttl`, `remove`, `compose.mjs verify` 20/20 `[OK]`, `dude-lint` 0 failures, byte-identical source/projection parity; independent Reviewer accepted with 0 findings).
- 2026-12-12T22:24:32Z - feature-close: Feature 110-shadcn-pack-managed-skill completed (2/2 tasks closed via Lightweight Execution / Ship prerequisite 1 of 2; `no ready task`; advisory Ship completion retrospective recorded in `.dude/specs/110-shadcn-pack-managed-skill/retrospective.md`; no Git commit or push performed).
