# Retrospective: Pack Mini-App Authoring Guide and Skills

## 2026-12-17T03:44:53Z — Ship completion

- **Target:** `.dude/specs/115-pack-mini-app-authoring-docs/spec.md` (owner: `.dude/ideas/115-pack-mini-app-authoring-docs.md`)
- **Dispatch outcome:** `completed`

### Advisory observations

- **Strengths / What worked:**
  - Audience split kept token overhead low: `dude-pack-authoring-app-conventions` carries verified contract tables and a 25-line starter skeleton on demand, `dude-pack-authoring-pack-conventions` adds only a two-line pointer, `Pack Smith` absorbs `apps/` and `provides.apps` without adding a sixth agent, and `docs/pack-mini-apps.md` stays concise by cross-referencing `docs/commands.md#pack-discovery` with zero unintended prose duplication (`repetition.mjs` exit 0).
  - Pre-flighting `compose refresh authoring --dry-run --json` before `T004`'s Assessment exposed all re-projected agent paths and the `.dude/metadata/profile.md` delta upfront, preventing an unauthorized-diff refusal during autonomous Work.
  - Independent `Reviewer` caught two prose-level runtime contract bugs in `docs/pack-mini-apps.md` that automated constant and lint checks could not detect.

- **Major advisory finding:**
  - **File-drop wording in `dude-pack-authoring-app-conventions/SKILL.md` (line 87):** The inverted file-drop data-flow statement fixed in `docs/pack-mini-apps.md` during `T004` attempt 2 still appears at line 87 of `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` (and its projected `.github/skills/dude-pack-authoring-app-conventions/SKILL.md`): `"Canvas returns frozen read-only copies { name, extension, mimeType, byteLength, sha256, content }."` In runtime, `validateDroppedFiles()` produces those frozen copies server-side and `packAppPrompt()` forwards them to `@dude`, while `PackAppHost` returns only `{ status, receiptId?, applied: false, message? }` to the iframe.
  - **Recommended follow-up:** Clarify line 87 of `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` to match `docs/pack-mini-apps.md` and re-project with `compose.mjs refresh authoring --root .`.

- **Minor advisory findings:**
  - **Worktree `profile.md` path and `agent-smith` model projection:** Running `compose refresh authoring --root .` in this temporary worktree rewrote `installed.authoring.source.location` in `.dude/metadata/profile.md` to the worktree path (`/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-animated-dollop/packs`) and re-projected `.github/agents/dude-pack-authoring-agent-smith.agent.md` from `gpt-6.2-astra` to canonical `claude-opus-5.6`. Avoid committing the ephemeral worktree path (refresh from the primary checkout or stage only the `installed.authoring.files` addition), and confirm whether the `agent-smith` model refresh belongs in the commit.
  - **Projection commands for new or `--no-apps` packs:** `docs/pack-mini-apps.md` (lines 33, 46-47, 200-214) and `SKILL.md` (line 172) instruct `compose.mjs refresh <pack> --root .` for existing or new packs, but `refresh` fails on uninstalled packs and preserves `exclude_apps: true` on packs installed with `--no-apps`. Distinguish `refresh <pack>`, `add-app <pack>`, and `add <pack>` / `verify`.

- **Suggestions:**
  - Note in `output()` docs (both `SKILL.md` and `docs/pack-mini-apps.md`) that `"diff"` in `capabilities.output` is rendered in-iframe rather than posted over `client.output()`.
  - When independent review flags a `plan.md`-derived contract error in a multi-surface documentation or skill feature, grep already-closed surfaces for the same wording before completion.
