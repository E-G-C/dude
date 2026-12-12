---
title: Dude-Managed Private shadcn Skill with Latest Refresh
slug: shadcn-pack-managed-skill
status: draft
spec_path:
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
   Answer:
2. How should automatic refresh handle upstream changes: refresh automatically from `shadcn-ui/ui` `main` whenever `dude-pack-shadcn-specialist` starts (with blob-SHA verification and fallback to the last valid local copy when offline or rate-limited), or pause for confirmation whenever the fetched commit or diff changes because upstream `SKILL.md` is untrusted external prompt text?
   Answer:
3. Should existing installations that already have `.agents/skills/shadcn/` receive an explicit cleanup prompt or stay untouched?
   Answer:
4. Should the pack strip or document neutralization of upstream `allowed-tools` and inline `` !`npx shadcn@latest info --json` `` frontmatter and body directives even inside the private path?
   Answer:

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

### Guardrails and verification expectations

- **Pack lifecycle:** Edit authoritative source only under `packs/shadcn/` and re-project via `compose refresh shadcn`. Never hand-edit installed `.github/` projections.
- **Supply-chain and offline handling:** Refreshing from `shadcn-ui/ui` `main` fetches external prompt text (`SKILL.md` and rule files) over the network. Definition must cover git blob SHA-1 verification, atomic staging and rollback, and fallback to the last valid local copy when offline or rate-limited.
- **Deterministic tests:** Keep `packs/shadcn/setup.test.mjs` offline and deterministic with injected `fetch` or loopback HTTP fixtures covering fresh refresh, unchanged cache hits, upstream file additions or updates, offline and rate-limit fallback, and corrupt payload rejection.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-12T20:42:03Z - brainstorm: Captured first draft per user confirmation of the two-idea split with canvas-shadcn-migration.
