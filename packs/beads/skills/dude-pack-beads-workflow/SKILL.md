---
name: "dude-pack-beads-workflow"
description: "Use when working with Beads issue tracking: @dude track, bd ready, bd create, bd update, bd close, claiming tasks, resume-first execution, pending work, blocked work, discovered bugs, execution status, mirroring Beads state back to tasks.md, or running @dude sync Beads to tasks.md. Do NOT use to get ideas, Epics, dependencies, or their tasks into Beads (dude-pack-beads-spec-import)."
---

# Beads Workflow

Standard workflow for all Dude specialists when working on tasks tracked in Beads. This skill applies only after Beads import; when Beads is unavailable or intentionally not used, load `dude-lightweight-execution` instead.

## Board And Work

- After import, Beads is the live board and source of truth. Create no tasks outside it.
- `tasks.md` is not used for readiness or completion decisions. It may be kept as a one-way, non-authoritative portability mirror of Beads state so the feature can later be reconciled back to Lightweight Execution.
- The owning idea keeps the user's feature intent under `## Idea` and the coordinator's append-only execution audit under `## Coordinator Log`; neither section becomes an execution board.
- An issue is **executable** when the first line of its description is `spec: <spec_path>` and neither `type` nor `issue_type` equals `epic`, case-insensitively. Missing or unknown issue types remain executable for compatibility.
- Claim, close, or mirror only executable issues whose `spec_path` is exactly that of one uniquely owning idea (`dude-pack-beads-spec-import`, `## Canonical Feature Identity`). An unsupported alternate identity stops the operation without translation.
- The entries of Epics and features have the first line `idea: <idea path>`. They are never work, and only `copy-ideas.mjs` (`dude-pack-beads-spec-import`) creates, links, or closes them.
- A feature is `active` when it currently has ready or in-progress Beads work.
- If tracked execution is being enabled on Windows and Beads is not initialized yet, point the user to the Dolt server-mode setup instead of retrying plain `bd init` after embedded-Dolt or CGO failures.
- Always use the `--json` flag for reliable output parsing.

## Beads-To-Markdown Mirror

The mirror is one-way: Beads -> `tasks.md`. While tracked execution is active, never use `tasks.md` to override Beads.

### Mechanical helper (`beads.mjs mirror`)

The glyph-application core of the mirror is scripted:

```bash
node .github/skills/dude-pack-beads-workflow/beads.mjs mirror .dude/specs/<feature>/tasks.md --from bd-list.json --spec .dude/specs/<feature>/spec.md --write
```

Given captured `bd list --all --limit 0 --json` bytes, it accepts only a JSON
array or an `{issues: [...]}` envelope of issue objects. A description is a
string or missing, because Beads leaves out an empty one.
Before mapping or applying state, it rejects every `tasks.md`
parser warning and any unbalanced, duplicate, nested, reversed, or stray exact
board-fence marker. It skips epics and entries, maps each task key + status to a
canonical glyph, and applies the batch to `tasks.md` (skipping keys with no
matching header). An executable issue with an `unsupported` status (see the table
below) stops the whole batch before any dry-run report or write: the helper names
its issue ID, durable key, and normalized status and leaves `tasks.md` and its
owner ledger unchanged.

Write mode requires canonical sibling
`.dude/specs/<feature>/{spec.md,tasks.md}` regular files and exactly one direct
numbered `.dude/ideas/<NNN>-<slug>.md` owner with `status: defined` and that
exact `spec_path`.
Issue descriptions must carry that exact value on their first line. Duplicate
or conflicting task-key mappings are refused. Successful writes report the
exact `idea_path`; the helper does not append its `## Coordinator Log`.

Inspection-only mirror is intentionally less restrictive: without `--write`, it
may parse and report without an idea owner. When `--spec` is supplied, it still
validates the canonical sibling `.dude/specs/<feature>/{spec.md,tasks.md}`
identity, but unique idea ownership is a write-only requirement. This preserves
spec-less inspection while keeping every mutation fail-closed. It does **not**
resolve ambiguity, append discovered-work sections, or manage
`(Beads: <id>)` tags — those match and reconcile rules below stay with the
coordinator. Run `dude-lint` after.

Epics and entries never participate in mirror writes or mirror verification. A **representable** issue is an executable issue whose Beads status maps to a markdown glyph in the table below. Any other status of an executable issue is `unsupported`; it is reported and never silently mirrored or ignored.

When the coordinator changes Beads execution state, mirror the result to the matching canonical task unit in `.dude/specs/<feature>/tasks.md` when both of these are true:

- the issue is executable (see `## Board And Work`), and its `spec_path` is this feature's
- exactly one canonical task header in that feature's `tasks.md` matches the Beads issue by one of the following channels, evaluated in this order:
  1. **durable key** — the Beads issue has an original task key in its `Task:` line or at the start of its title, such as `T012@a1b2c3d4`, and exactly one task header carries the same durable key
  2. **Beads tag** — exactly one task header in the feature's `tasks.md` carries a previously generated `(Beads: <id>)` tag whose `<id>` is the closed/updated Beads issue ID (recognized by the regex `\(Beads:\s*([A-Za-z0-9_-]+)(?:\s*;[^)]*)?\)`)

Mirror status mapping:

| Beads status | Markdown glyph |
|--------------|----------------|
| `open` | `[ ]` |
| `in_progress` / `in-progress` / `inprogress` | `[~]` |
| `blocked` | `[!]` |
| `closed` / `done` | `[x]` |
| any other status (`deferred`, `paused`, future/unknown, or missing) | `unsupported` |

Dude uses `deferred` only for entries, which have no task header in `tasks.md`. For an executable issue with an `unsupported` status, ask whether to keep it only in Beads, reopen it, or represent it as blocked.

Mirror only the task-state glyph and Beads-derived blocker metadata when needed. Preserve the task key, labels, description, explicit `deps:`, and human-authored task text. If a generated board region is present, regenerate it as a complete replacement from the canonical task units.

Before every mirror or sync mutation, resolve exactly one direct regular numbered `.dude/ideas/<NNN>-<slug>.md` ledger with `status: defined` whose exact canonical `spec_path` equals the feature spec. Carry that exact path; never infer it from the number, slug, filename, or feature directory or translate an alternate identity. Missing, malformed, dangling, noncanonical, or duplicate ownership stops the write. For mechanical mirror writes, require the exact `idea_path` returned by the helper; if it is absent or differs from the coordinator's resolved owner, stop.

The coordinator, not `beads.mjs`, appends exactly one concise UTC line to that idea's append-only `## Coordinator Log` for each successful mirror, explicit sync, Beads close, or derived-board regeneration event. If one coordinator operation produces several of those events, append one line per event; never combine them or let the helper write them. Use one of these stable forms:

```text
2026-05-19T14:22:00Z — mirrored Beads close dude-abc to tasks.md T012@a1b2c3d4
2026-05-19T14:23:00Z — mirrored Beads status in_progress dude-def to tasks.md T013@77aa11bb
2026-05-19T14:24:00Z — appended discovered Beads issue dude-xyz to tasks.md as T9001@4f2a91c0
2026-05-19T14:25:00Z — sync reported mirror drift: 2 stale, 0 ambiguous, 1 unsupported
```

Report-only entries (the last form) are appended only by explicit `@dude sync` runs that surface drift, never by `@dude status`.

After mutating `tasks.md`, run the `dude-lint` skill (`node .github/skills/dude-lint/lint.mjs`) and fix any `[FAIL]` before reporting the mirror as successful.

If the task key is missing, `tasks.md` is missing, the key maps to zero or multiple task headers, the board fence is malformed, or the unique defined idea owner cannot be identified, do not guess. Keep the Beads state as authoritative, report that the Beads operation succeeded but markdown mirroring was skipped, and ask the user to run an explicit Beads-to-markdown sync or reconcile the task identity.

`@dude sync Beads to tasks.md` is the explicit reconciliation command for manual Beads changes, machine switching, or stale mirrors. It scans Beads issues by exact first-line `spec: <spec_path>` equality, applies the status mapping above to every unambiguous task key, regenerates the board region, appends exactly one UTC line per sync or board event to the uniquely owning idea's Coordinator Log, runs `dude-lint`, and reports imported, mirrored, skipped, ambiguous, unsupported, and appended counts. It is mutating and must not run as part of `@dude status`. Its last step is to run `copy-ideas.mjs` (`dude-pack-beads-spec-import`, `## Import Algorithm`), because a task closed by hand can finish its item.

### Discovered Beads Work

Beads issues created mid-flight (for example with `bd create ... --deps discovered-from:<id>`) carry the feature's exact `spec: <spec_path>` first line but have no matching task header in `tasks.md` until the first sync. The close-time auto-mirror never appends new headers; once a discovered issue has been surfaced by `@dude sync Beads to tasks.md`, however, the `(Beads: <id>)` tag arm of the mirror match rules above lets later close-time mirror writes update that appended header (for example, flipping it to `[x]` when the discovered Beads issue closes).

`@dude sync Beads to tasks.md` is the only path that surfaces discovered work in `tasks.md`. When the sync finds an executable open, in-progress, or blocked Beads issue with the feature's exact `spec: <spec_path>` first line and no matching durable key or previously generated `(Beads: <id>)` tag in that feature's `tasks.md`, it appends a new canonical task unit under a `## Discovered During Execution` section (creating that section if it does not yet exist). If `## Lightweight Execution History` is present, insert `## Discovered During Execution` immediately above it; otherwise append `## Discovered During Execution` as the final section in the file. The history block, when present, must remain the terminal archive section. The appended unit must use the normal task-header schema so `dude-lint`, Lightweight Execution, and future imports still understand it:

- TNNN is allocated from the **reserved discovered range `T9001`–`T9999`**, using the next free integer above the highest existing `T9NNN` header in that file (start at `T9001` when none exists). Spec-derived tasks emitted by `dude-feature-definition` stay below `T9000`, so re-defining the feature cannot collide with appended discovered work.
- the durable suffix is **the first 8 hex characters of `sha256(<beads-id>)` (lowercase)** — this is a rule, not an example, so two machines syncing the same Beads database always produce the same header. On the rare event of a collision against an existing suffix in the same file, append `-1`, `-2`, ... to the Beads ID input before hashing and record the salt in the matching parenthetical (e.g. `Beads: dude-xyz; suffix-salt: 1`).
- `[Shared]` as the story label unless the Beads issue unambiguously maps to a specific user story
- the Beads issue title as the task text, ending with a stable `(Beads: <id>)` tag and, when present, `; discovered from: <parent-id>` inside the same parenthetical
- the original status glyph from the mapping above

Do not introduce a separate `D...` task namespace or new metadata keys such as `discovered-from:`; those are not part of the canonical task format. The generated `(Beads: <id>)` tag is the future matching anchor when the Beads issue itself still lacks a generated task key, and the close-time mirror match rules above explicitly accept it as the second match channel.

The sync report lists every appended entry separately from regular mirror writes so the user can keep, retitle, or remove them before continuing. Closed Beads issues with no matching task header are reported as skipped rather than appended, because back-filling completed history into `tasks.md` is the user's decision.

### Mirror Verification

`@dude status` is read-only and does not perform a sync. When tracked execution is active, treat the mirror line as a trustworthy portability check, not a cheap mtime hint. Query Beads with `bd list --all --limit 0 --json`, group issues by exact first-line `spec:` identity, read the matching `tasks.md`, and verify the markdown snapshot against Beads without writing anything.

- `Mirror: verified current` when every executable, representable Beads issue for the feature maps to exactly one canonical task header by durable task key or generated `(Beads: <id>)` tag, and each mapped header has the glyph required by the status mapping above
- `Mirror: stale — run @dude sync Beads to tasks.md` when any executable open, in-progress, blocked, or closed Beads issue is missing from `tasks.md`, maps ambiguously, or has a mismatched glyph
- `Mirror: unsupported — executable Beads task <id> status outside supported set` when the feature contains an executable issue with an `unsupported` status
- `Mirror: not present` when no `tasks.md` exists for the active feature
- `Mirror: unknown — <reason>` when Beads or the filesystem cannot be read well enough to verify the snapshot

When more than one condition would apply for a single feature, report the most actionable one in this priority order: `unknown` > `stale` > `unsupported` > `not present` > `verified current`. Additional non-actionable conditions for the same feature may be appended as a secondary `Mirror notes:` line so nothing is hidden.

The check is informational but must be accurate: do not report `verified current` from file modification times alone.

## Autonomous Work Lane Wrapper

Autonomous `dude-work` never drives Beads through the commands in this skill. It calls the separate `applyTrackedWorkRequest` boundary in `beads.mjs` with one closed `work-project`, `work-transition`, `work-prove-poststate`, or `work-reconcile-owner` request. Manual, guarded, non-Work, mirror, and coordinator-maintenance authority is unchanged.

The boundary accepts identity references plus expected or observed bytes, never caller decisions: no command string, executable, shell fragment, or free-form governance flag. The Work host injects the acquisition and dispatch ports, which receive only the closed capture kind, the canonical target, and the validated mutation object. Before any dispatch the wrapper reacquires the complete list, detail, and history captures and the owner idea, then recomputes the owner binding, the unique issue-to-task mapping, the lane prestate, every event parsed from `mutation.eventLines`, and `mutationIdentity`, and checks the closed transition matrix. Caller-supplied descriptors are compared to those real captures, so no mapping or prestate hash can be chosen.

Tracked lane state and the owner log cannot share one transaction, so the stages are explicit:

- dispatch produces operation evidence and a stage-bound recovery identity, never a receipt;
- an exact fresh poststate — inline or through `work-prove-poststate` — produces the lane receipt without another dispatch;
- an exact owner append or unchanged-owner proof — inline or through `work-reconcile-owner` — produces the owner receipt;
- only the composite receipt is success.

Owner reconciliation accepts only the original preimage or its deterministic single-append postimage, so replaying it never double-appends. Because prior authoritative mutation is possible, neither recovery operation can refuse: it returns its committed, still-pending, or indeterminate outcome, and an indeterminate outcome is a run-wide hard stop.

## Before Starting Work

```bash
# Find your next task (coordinator usually tells you, but you can check)
bd ready --json --limit 5
```

Take only executable issues.

## Claiming a Task

Always claim before starting. This is atomic — prevents two agents from working on the same task.

```bash
bd update <id> --claim --json
```

If the claim fails (someone else got it first), pick the next ready task.

## Reading Context

Every task has a `spec:` line as the first line of its description — the workspace-relative path to the feature's `spec.md`. Always read it before starting:

```bash
bd show <id> --json
# → parse the first line of description for "spec: <path>" → read that spec.md file for acceptance criteria, plan, and contracts
```

Also check for related context:

- `.dude/specs/<feature>/plan.md` — technical architecture
- `.dude/specs/<feature>/contracts/` — API contracts, schemas
- `.dude/specs/<feature>/data-model.md` — entity definitions

## During Work

If you discover a bug, missing requirement, or new task while working, create a linked issue instead of silently expanding scope:

```bash
bd create "<title>" -t bug -p <priority> --description="spec: <spec_path>" --deps discovered-from:<current-task-id> --json
```

Details go below the `spec:` line. Without that line, the issue is not executable. Do not add a `Task:` line or begin the title with a task key, because the issue would then stand for that task. The `discovered-from` link maintains traceability. The new bead enters the ready queue after the current task closes.

## Blockage Escalation

If your work is blocked by a problem in the spec, plan, contracts, or architecture — not just a new task — escalate to the coordinator instead of working around it:

1. Create a Beads issue describing the blockage:
   ```bash
   bd create "Spec gap: <description>" -t bug -p 1 --description="spec: <spec_path>" --deps discovered-from:<current-task-id> --json
   ```
2. Block your current task:
   ```bash
   bd update <current-task-id> --status blocked --json
   ```
3. Report to the coordinator with a structured return:
   - what was attempted
   - what failed or is missing
   - **blockage type**: `spec-gap` | `plan-gap` | `contract-mismatch` | `test-failure` | `external-dependency`
   - the created Beads issue ID

The coordinator triages by blockage type and routes to the right specialist for resolution. Do not try to fix spec, plan, or contract problems yourself — those artifacts belong to other specialists.

## Completing a Task

Use this completion pipeline:

1. The implementation specialist reports what changed and what was verified.
2. A verification specialist validates the work when one is on the roster and verification is relevant or required.
3. `@dude-reviewer` provides independent readiness judgment when that role is present or requested.
4. Only then does the coordinator decide whether to call `bd close`.

When your work is done, **report results to the coordinator**. Do not call `bd close` yourself — the coordinator owns the close decision so the delivery pipeline (verification, review) can run first.

Return to the coordinator:

- what was done
- what was verified
- blockers or follow-up items discovered

The coordinator calls `bd close` after the pipeline completes:

```bash
bd close <id> --reason "Completed: <one-line summary of what was done>" --json
```

This automatically unblocks any tasks that were waiting on this one.

After every successful close, also one by `@dude work`, the coordinator must do two things before reporting completion:

1. Run the Beads-to-markdown mirror for the closed issue. The mirror updates the matching canonical task header in `tasks.md` to `[x]`, refreshes the derived board region when present, records exactly one UTC event in the uniquely owning idea's Coordinator Log, and runs `dude-lint`. If mirroring cannot be completed safely, report the skipped mirror separately from the successful Beads close.
2. Run `copy-ideas.mjs` (`dude-pack-beads-spec-import`, `## Import Algorithm`), even if the mirror was skipped. The entry of a finished item closes only this way, and the features that wait for it start only then.

## Status Values

| Status | Meaning |
|--------|---------|
| `open` | Ready to be claimed |
| `in_progress` | Claimed, being worked on |
| `blocked` | Waiting on another task |
| `deferred` | Entry of an unfinished item, or intentionally postponed |
| `closed` | Done |

## Priority Values

| Priority | Meaning |
|----------|---------|
| 0 | Critical — security, data loss, broken builds |
| 1 | High — major features, important bugs |
| 2 | Medium — standard work |
| 3 | Low — polish, optimization |
| 4 | Backlog — future ideas |

## Coordinator Orchestration

These are the coordinator-side flows for tracked execution. Only the coordinator calls `bd close`.

### Work Loop

Use this when the user asks to track work, continue work, or take the next ready issue. Each dispatched specialist follows this skill for claiming and context reading and reports its results back.

1. Copy the ideas to Beads (`dude-pack-beads-spec-import`, `## Import Algorithm`).
2. Run `bd list --status in_progress --json`.
3. If one or more tasks are already in progress, resume or report them before claiming new work.
4. Run `bd ready --json --limit 5` and keep only executable issues. If that leaves none, repeat it with a higher limit.
5. If no executable task is ready, report that all work is done, in progress, or blocked, and name any `[FAIL]` that still keeps work out of Beads.
6. Preserve Beads ready order as the default dispatch order.
7. For each ready task: match it to the best specialist using normal roster-driven routing (load `.github/skills/dude-generic-routing/SKILL.md` and its `## Task Matching` section if useful); include ID, title, description, labels, and the exact `spec: <spec_path>` first line in the delegation; dispatch to the owning specialist.
8. If multiple ready tasks are truly independent, use the normal parallel-dispatch rules; launch at most 2 specialists in parallel by default; do not parallelize tasks that compete for the same artifacts or feature decision point.
9. After delegated work completes, run `bd ready --json` again to check for newly unblocked work.
10. Report round progress, including completed work and newly ready issues.

### Status (tracked)

When `@dude status` runs and a tracked board is initialized, append:

1. Pre-check Beads initialization only if tracked execution has started; if not initialized, report that tracked execution has not started yet and point to setup before any further `bd` commands.
2. Run `bd list --all --limit 0 --json` (filter by status and exact first-line `spec:` identity) and `bd ready --json`.
3. Report the executable issues as total / done / in progress / ready / blocked; who is working on what; which defined features await `@dude track`; what is ready next.
4. Add the `Mirror:` line from `### Mirror Verification` for each active feature.
5. Run `bd graph` when the user asks for dependency shape.

Status is read-only: it never imports, syncs, or mutates work.

### Completion

When a specialist returns from tracked work:

- If complete, run the delivery pipeline (verification via a verification specialist if one is on the roster, then acceptance via the quality authority if assigned), load `dude-verification-before-completion`, call `bd close` with a reason, and do the two things that `## Completing a Task` requires after a close.
- If no verification specialist or quality authority exists, load `dude-verification-before-completion` directly, then close the same way.
- If blocked, call `bd update <id> --status blocked --json` with the blocker reason.
- If new work is uncovered, create linked Beads issues.
- If review rejects an artifact, route revision to a different agent when possible, not the original author.

### Continuous Work

In Tracked Execution, the local `@dude work` host captures the complete Beads list plus detail and history for every selected issue, then must internally supply existing `normalizeRecoveryEvidence` as trusted `normalizeTrackedEvidence` to core recovery through the sealed `collectRecoveryEvidence`, `inspectRecovery`, and `authorizeRecoveryAttempt` wrappers. `dude-work` owns detailed inspection and recovery policy; Beads retains tracked claim, block, coordinator-only close, mirror, history, and lint duties for each authorized action.
