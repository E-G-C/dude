# Workflow Modes And Lifecycle

[Back to root README](../README.md) | [Docs index](README.md) | [Commands](commands.md)

## Simple Model

Dude uses one spec-driven path:
`brainstorm -> idea -> define -> spec -> work`. The idea preserves intent, the
specification defines the outcome, the plan chooses an implementation, and the
task list drives verified execution. Brainstorm and define are distinct:
`@dude brainstorm <idea>` creates or refreshes one flat
`.dude/ideas/<NNN>-<slug>.md` file and does not create a spec package.

When brainstorm first captures an idea, it gives the ledger a three-digit
lifecycle number, one higher than the highest number already in the workspace.
The package later keeps that number. Inventory lists ideas in capture order and
never recycles a gap. Numbers are local to the workspace, so ideas with
different slugs can share one after branches merge; see
[Definition Rules](reference.md#definition-rules). A first capture can take
optional number advice from an approved two-Dude
[collaboration](agent-to-agent-communication.md#collaboration-between-two-dudes),
which informs the choice without reserving a number. Scheduling still follows
priority, dependencies, and execution state. Commands use the exact unnumbered
frontmatter slug.

### Ship: one verb across the lifecycle

`@dude ship [<target>]` accepts exactly one optional target and no flags. It
resolves only the lifecycle stages its target is still missing, then advances
inside whichever execution lane is already live until done or an existing Work
stop applies. It adds no lane, board, or state of its own.

Imported tracked work keeps precedence over local candidates: Ship never invokes
`track`, imports work, or falls back from tracked work to Lightweight Execution.
Ambiguous selection stops before any mutation with exactly one disambiguation
question, and ownership or resolver diagnostics stay hard refusals. `@dude work`
is the advanced form when you need to set the budgets or policy yourself, and the
[command reference](commands.md#dude-ship) owns the full contract.

Before answerability, the existing pre-Work stage owner applies its eligibility,
prerequisite, authority, and safety gates. A checkpoint label alone does not stop
Ship. Eligible definition dispositions remain with the definition owner and are
Ship-authorized, rather than user ratification.

When Work begins, pre-Work answerability ends. Ship returns each Work outcome
unchanged, with no reclassification, retry, or override; Work keeps its existing
authority, audit, and reporting.

After an earlier Work hard stop, a new Ship request for the same in-progress
task hands Work the old run's terminal evidence. Work alone decides whether a
fresh run may start, and Ship asks you for no technical fact or cleanup consent.

### GitHub Issue Intake

An explicit GitHub issue adds raw input to this lifecycle. It creates no GitHub
lane, tracker, or command. Use this six-outcome model:

1. **Inspect or ask a direct question.** Answer directly and admit no work. A
   discovered or merely displayed issue remains unadmitted and has no execution
   authority.
2. **Ship an issue.** `@dude ship issue <number>` fetches, classifies, and
   executes the existing route appropriate to the issue's substance.
3. **Feature request.** Brainstorm it. When a feature is captured, its accepted
   idea includes `Origin: <canonical issue URL>` as visible prose, and Ship continues
   through the usual define and Work stages. The Dude idea and package are authoritative
   for intent and execution; later GitHub edits do not silently rewrite either.
4. **Bounded bug or chore.** Use systematic debugging, implementation, testing,
   and independent review without an idea or specification package.
   If unresolved product intent, architecture, or multi-stage planning
   crosses the existing direct-task boundary, return to brainstorm and explicit definition.
5. **Blocker against active work.** Use existing flag behavior only for a clear
   blocker tied to actual active work. A standalone bounded bug or chore uses the
   direct route instead.
6. **Ambiguous intake.** Ask exactly one classification question. Without an
   answer, admit no work and grant no execution authority.

Contextual admission authorizes one existing route for the current request. It
creates no persistent issue authority, lane, tracker, cache, registry, admission
record, daemon, poller, or automatic processing.

### Driving the stages yourself

Ship runs the same stages you can run one at a time. After `@dude define`,
choose one of three paths:

| Path | Use it when | Live place |
|---|---|---|
| Definition Only | You only need the plan | `.dude/specs/<feature>/` |
| Lightweight Execution | You want to implement without an issue tracker (core default) | `.dude/specs/<feature>/tasks.md` |
| Tracked Execution (beads pack) | You want issue tracking on a board — install with `@dude add pack beads` | the tracked board |

The core supplies the Lightweight lane, but implementation still needs a
specialist that matches the work. Install the `coding` pack for software
projects, another domain pack for its specialty, or provide an equivalent
project-local roster. Without one, Dude can define the feature but fails closed
before dispatching implementation to an invented agent.

```mermaid
graph LR
  INPUT["Idea"] --> BRAINSTORM["@dude brainstorm"]
  BRAINSTORM --> IDEA[".dude/ideas/<NNN>-<slug>.md"]
  IDEA --> DEFINE["@dude define <slug>"]
  DEFINE --> PACKAGE[".dude/specs/<feature>/"]
  PACKAGE --> STOP["Definition Only"]
  PACKAGE --> TASKS["tasks.md"]
  TASKS --> DONE["Feature done"]
  PACKAGE -.->|optional: beads pack| TRACK["@dude track"]
  TASKS -.->|optional: beads pack| TRACK
  TRACK -.-> BOARD["Tracked board"]
  BOARD -.-> DONE
```

Key rules:

- `@dude brainstorm` creates or refreshes the idea only.
- `@dude define <slug>` consumes that idea and creates or refreshes the package.
- Lightweight Execution from `tasks.md` is the core default and can finish the feature on its own.
- Tracked execution is optional and comes from the **beads pack** (`@dude add pack beads`); it is not the final destination.
- `tasks.md` is live until you import to a tracked board.
- Once `@dude track` runs (beads pack), the tracked board is live and authoritative.
- While the tracked board is live, `tasks.md` may be kept as a one-way mirror for portability, but it is not used to choose ready work or decide completion.
- `@dude status` is always read-only.
- `@dude work` is an optional accelerator (not a new lane in the diagram above): it repeats iterations inside whichever execution lane is already live and stops on the first natural boundary. See [Optional Continuous Work](#optional-continuous-work).
- `@dude ship` is the usual one-verb path across this lifecycle, and it is an accelerator rather than a fourth lane. See [Ship: one verb across the lifecycle](#ship-one-verb-across-the-lifecycle).
- Empty or missing `.dude/ideas/` and `.dude/specs/` directories are valid;
  Dude creates them when brainstorm or definition starts.

### Completion closeout timing and evidence

Existing workflow owners still decide whether work is verified and ready to
close. Once a Work or Ship run successfully closes at least one bounded task or
feature, Dude includes exactly one `Completion Closeout:` in that run's final
response. Several successful closes share one closeout. When later work blocks
or fails, the success claims cover only the closed targets, and normal stop and
blocker reporting still covers everything unfinished. No successful close means
no success closeout.

After a close outside Work and Ship, such as a direct fix, a merged pull
request, or a release, there is no block. Dude says in the reply what closed,
links what was delivered, and mentions uncommitted changes or a failed check.
The evidence rules below apply to those statements too.

For repository-backed work, Dude observes mutable worktree and branch state
after the close and before composing the response, using read-only operations.
The result retains the observed scope and distinguishes a named branch, detached
HEAD, unborn branch, or unavailable state. A failed observation is reported as
unavailable with its observed reason; it never becomes an inferred branch or
clean-worktree claim. Evidence captured earlier can be reused only for immutable
delivery facts.

After identifying the closed scope, the closeout uses this order and includes
only applicable categories:

1. Freshly observed repository state.
2. Relevant, evidenced delivery identities and links, such as commits, pull
   requests, tags, or releases. A URL appears only when the evidence contains
   the actual URL; Dude does not construct one from a recognizable identity.
3. An exact optional cleanup action and exact target, labeled optional and left
   unexecuted.
4. Learning already retained or already proposed by the existing learning and
   memory authorities, with that disposition unchanged.

Unsupported categories disappear entirely rather than leaving headings or
placeholders. This keeps a bounded-task closeout small while allowing a feature
closeout to include its evidenced delivery and follow-up facts.

Closeout rendering is read-only and grants no authority. It performs no cleanup,
Git or delivery change, release action, workflow transition, learning promotion,
or memory persistence. It adds no hook, workflow stage, state, or report
artifact. The behavior works without optional packs. Advisory pack input may
contribute only evidence that reached Dude before close; pack absence, failure,
or silence cannot delay the closeout or add authority.

### Optional retrospective at feature completion

With `rubber-duck` installed, the coordinator runs its read-only retrospective
exactly once when successful work is about to complete a feature. It runs after
final Reviewer approval and before close. A Ship invocation that completes its
feature uses this same single pass.

No retrospective runs for ordinary or bounded task closes, successful release
runs, or failed, blocked, cancelled, or abandoned feature or Ship endings.
Findings are advisory and cannot block or delay close.

The coordinator records each result as a dated, append-only entry in
`.dude/specs/<NNN>-<slug>/retrospective.md`; the Rubber Duck does not write the
file. This fixed feature-package path is the durable discovery point. The
`Completion Closeout:` remains independent: it neither requires nor
links the file and works unchanged when `rubber-duck` is not installed.

## Who Owns What

| Part | Owns | Plain-English version |
|---|---|---|
| **@dude** | routing, handoff, memory, team management | the coordinator |
| **@dude-spec-lead** | idea and definition package | what to build |
| **@dude-pack-coding-architect** _(coding pack)_ | architecture and execution tradeoffs | how to build after import |
| **Specialists** | implementation, verification, review | the actual work |
| **`.dude/memory/guardrails.md`** | durable project rules | rules Dude should keep respecting |

During `@dude define`, Dude may pause if it finds new project guardrails that
need your approval. Reply `accept`, `edit`, `reject`, or `skip` to continue.

When execution finds a broken assumption or missing definition, use
`@dude flag ...` to route the problem back to the right owner. `@dude status` is
read-only and can orient you in any lane; once tracked execution has started,
it also reports Beads state without mutating it.

### File lifecycle and rerun model

| Artifact                                         | Purpose                      | Human edits                                                               | Dude maintains                                                                                                     | How to keep it fresh                                            |
| ------------------------------------------------ | ---------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `.dude/ideas/<NNN>-<slug>.md`                     | Pre-spec collaboration                     | `## Idea`, `**Your answer:**` slots in the immediately following `## Open Questions`, assumption overrides, and items in `## Deferred Clarifications` | Content inside `<!-- dude:managed:start --> ... <!-- dude:managed:end -->` fences (`## Normalized Intent`, `## Constraints`, `## Definition Checklist`, `## Coordinator Log`), plus `status` and the exact `spec_path` | Rerun brainstorm to re-normalize; after intent changes, rerun `@dude define <slug>` |
| `.dude/specs/<feature>/spec.md`, `plan.md`             | Generated definition package               | Prefer editing `## Idea` instead of hand-editing these files             | the definition package contents                                                                                    | Rerun `@dude define <slug>` when scope or assumptions change                        |
| `.dude/specs/<feature>/tasks.md`                       | Canonical phased task units plus a derived board view; live in Lightweight Execution and mirrored from Beads in Tracked Execution | Do not self-check `[x]`; let Dude mutate task state after routed outcomes and verification. Avoid rewriting task meaning by hand or editing the generated board region directly. | task selection via the generated board view when live, durable-key-first reconciliation, optional `deps:` metadata, coordinator-owned state updates in Lightweight Execution, and one-way Beads-derived mirror writes in Tracked Execution | Rerun `@dude define <slug>` when scope changes; preserve durable task keys and surviving task state when tasks still mean the same work. Use `@dude sync Beads to tasks.md` to refresh the mirror from Beads. |
| Beads issues                                     | Live execution state after import          | through Dude's execution flow                                                 | issue state, dependencies, close decisions, and authoritative state while tracked execution is active                                                                     | Use `@dude track`, `@dude status`, `@dude sync Beads to tasks.md`, and Beads commands                                  |

`spec_path`, `status`, and `## Coordinator Log` are workflow metadata. Let Dude
maintain them so define and track stay consistent. Valid status values are
`draft|defined|resolved`.

A `resolved` ledger is terminal and package-less: it records an outcome that
finished without the idea ever owning a `.dude/specs/**` package. Its
`spec_path:` is empty, and it never resolves as a defined owner. A routine
`@dude brainstorm` rerun retains exact `status: resolved` and its empty
`spec_path:`. It stays terminal until an explicit `@dude brainstorm <slug>`
lifecycle request reopens it to draft. `@dude define` and `@dude ship` refuse
package creation until it is reopened. The backlog places a valid resolved
ledger in Completed with no task counts only when its status scalar is exactly
`resolved`, its unnormalized `spec_path:` is exactly empty, it has no owner
claim, and it has no owner or metadata diagnostic. Any other resolved-shaped
ledger is unavailable, not Completed.

### Ownership and escalation

- During definition, `@dude-spec-lead` owns what to build.
- The unique companion for a defined package is the one flat
  `.dude/ideas/*.md` file with `status: defined` whose exact `spec_path:` equals
  the sibling `.dude/specs/<feature>/spec.md`. Never infer it from a matching
  basename or alternate path. Its append-only Coordinator Log records task and
  audit mutations.
- In Lightweight Execution, `.dude/specs/<feature>/tasks.md` is the live markdown
  execution board and implementation specialists work from it under Dude's
  coordination. Dude owns canonical task-state updates (`[~]`, `[!]`, `[x]`)
  after routed outcomes and verification.
- After `@dude track`, a planning specialist (e.g. the coding pack's architect) owns how to build it and implementation
  specialists own domain work inside their scope.
- After import, `spec.md`, `plan.md`, and `tasks.md` remain reference artifacts;
  Beads becomes the live execution board. `tasks.md` may receive one-way mirror
  updates from Beads, but Beads remains the authority.
- If execution uncovers a real definition problem, use `@dude flag ...` instead
  of patching spec artifacts silently. Typed blockage prefixes are preferred,
  but plain-language flagging is valid when the blocker is obvious.
- `@dude-reviewer` owns independent readiness judgment when that role is present.
- Only `@dude` closes Beads work, after implementation evidence and any required
  verification or review.

### Definition Only

This lane produces an idea and a reusable definition package without Beads
execution tracking.

1. Unpack the release bundle so `.github/` and seeded `.dude/metadata/` both land in the target repository.

```bash
cp -r .github .dude my-project/
cd my-project
```

```powershell
Copy-Item -Path .github,.dude -Destination my-project -Recurse
Set-Location my-project
```

2. Brainstorm the idea.

```text
@dude brainstorm authentication
```

This creates or refreshes `.dude/ideas/001-authentication.md` without creating a
spec package. If the idea already exists, brainstorm re-normalizes it in place
and preserves `## Idea`, answered questions, assumptions, and user edits unless
you provide or request a revision.

If you want Dude to restate where you are before editing, run:

```text
@dude status
```

At this point, it should point you to `.dude/ideas/001-authentication.md` as the live
collaboration surface.

Inside `.dude/ideas/<NNN>-<slug>.md`:

- read the user-controlled `## Idea` first, then edit it if the desired outcome changed
- answer each `## Open Questions` prompt by replacing its `**Your answer:** _Type your answer here._` placeholder
- update `## Assumptions` only when you want to override a default
- promote items from `## Deferred Clarifications` back into the active set when their priority rises
- leave anything inside `<!-- dude:managed:start --> ... <!-- dude:managed:end -->` fences (`## Normalized Intent`, `## Constraints`, `## Definition Checklist`, `## Coordinator Log`), as well as `status` and `spec_path`, to Dude. Hand-edits inside the fences will be reset on the next brainstorm or define.

Active `## Open Questions` appear immediately after `## Idea`. Informal,
typo-heavy, dictated, or speech-to-text input is valid; initial capture may
conservatively clean clear spelling, grammar, punctuation, transcription,
filler, or repetition problems while preserving meaning, tone, uncertainty,
incomplete thought, and creative intent.

To answer clarifications, edit `.dude/ideas/<NNN>-<slug>.md` directly: replace the
`**Your answer:**` placeholder below each relevant question or adjust
`## Assumptions`, then rerun
brainstorm to re-normalize the file or `@dude define <slug>` to
continue.

3. Define the feature package.

```text
@dude define authentication
```

This creates or refreshes `.dude/specs/<feature>/`, updates that same idea to
`status: defined` with the exact workspace-relative `spec_path:` to `spec.md`,
and appends the definition event to `## Coordinator Log`. If you edit the idea
and run define again, Dude re-reads it and resumes the definition workflow
instead of starting over.

For Definition Only, read `spec.md` first, then `plan.md`. Move to `tasks.md`
only if you want execution context. If you are continuing in Lightweight
Execution, reverse that order: use `tasks.md` as the live markdown execution
board and read
`spec.md` and `plan.md` for context.

Two normal outcomes are possible:

- If guardrails are already ratified, or bundle defaults are acceptable for this
  feature, Dude completes the definition package and you can stop here,
  continue in Lightweight Execution, or continue to `@dude track`.
- If project-specific guardrails still need approval, Dude pauses at the normal
  checkpoint before `plan.md`. The pause reply will literally say "This is a
  normal checkpoint, not an error." Reply `accept`, `edit`, `reject`, or `skip`
  to continue.

If you respond in the same conversation, Dude can continue the paused definition
immediately. If you return later, rerun `@dude define <slug>` to resume.

If you are unsure whether the live artifact is still the idea or the
generated package, run `@dude status` here. After a completed definition pass,
it should report Definition Only with `.dude/specs/<feature>/` as the live artifact
until you choose Lightweight Execution or `@dude track`.

4. Once definition is complete, stop here if you only want the reusable package
  under `.dude/specs/<feature>`, or continue to Lightweight Execution or Tracked
   Execution.

### Lightweight Execution

This lane continues implementation from the defined package when Beads is
unavailable or you do not want it yet.

1. Complete the Definition Only lane first.
2. Treat `.dude/specs/<feature>/tasks.md` as the live markdown execution board.

In this lane:

- task headers may use `[ ]`, `[~]`, `[!]`, and `[x]`
- new or refreshed task headers should prefer durable IDs such as
  `T001@a1b2c3d4`
- optional indented `deps:` lines add explicit blockers by durable task key
- optional indented `blocked-by:` lines summarize blockers when tasks are `[!]`
- Dude owns task-state changes in the file after routed outcomes, and marks
  `[x]` only after implementation evidence and any required verification or
  review
- if you self-check `[x]` by hand without verification evidence on record, Dude
  will downgrade it back to `[~]` on the next pass and post a one-line note. To
  accept your manual completion, say so explicitly ("I verified this manually")
  so Dude can record the evidence in `## Coordinator Log`.
- `tasks.md` may include a Dude-generated board region inside the same file,
  fenced by `<!-- dude:board:start -->` / `<!-- dude:board:end -->`, with
  `## Ready Now`, `## In Progress`, `## Blocked`, and `## Done`. The fenced
  region is regenerated wholesale on every refresh; do not hand-edit inside it.
- `spec.md`, `plan.md`, and related artifacts stay as reference context
- supporting checklist files stay advisory reference instead of becoming a
  second execution board
- if you rerun `@dude define <slug>`, surviving `[x]`, `[~]`, or `[!]`
  state should be preserved by durable task key when the task still means the
  same work
- if a non-open task was split, merged, or materially re-scoped, Dude posts a
  reconciliation table (kept / changed / dropped / new) before writing the new
  file. If any dropped row previously held `[x]`, `[~]`, or `[!]` state, Dude
  pauses and asks you to confirm before discarding that history.
- one bounded task may still include closely related code, tests, and docs when
  one verification step proves the slice

3. Continue execution from the ready-now task or ready set, or resume any
  existing `[~]` task first. `[P]` is only an independence candidate; it
  neither proves safety nor authorizes fan-out.

Illustrative prompts:

```text
@dude status
@dude work authentication
```

`@dude status` should now report Lightweight Execution with
`.dude/specs/<feature>/tasks.md` as the live artifact, plus counts for not started,
in progress, blocked, and done tasks, along with the ready-now task or ready
set.

4. Use `@dude flag ...` for real blockers or definition gaps.

In this lane, `@dude flag ...` still routes `spec-gap`, `plan-gap`,
`contract-mismatch`, `test-failure`, and `external-dependency` to the right
owner. It does not create a Beads issue. The blocked task stays unchecked until
the blocker is resolved or the plan changes. Typed prefixes are preferred for
predictability, but plain-language blocker reports are valid when the intended
type is clear.

5. If you later want Beads-backed tracking, switch to Tracked Execution.

Run `@dude track` only after Beads is ready. Checked `- [x]` tasks stay in
`tasks.md` as completion history; `[ ]`, `[~]`, and `[!]` tasks move to Beads
with their state and their order. Dude tells you how many are new there and how
many tasks are ready.

### Optional Continuous Work

`@dude work` is an optional accelerator that runs the next few ready tasks
back-to-back inside whichever execution lane is already live. It is **not a new
lane**: it does not replace Lightweight or Tracked Execution, it iterates
inside one of them and stops on the first natural boundary.

It keeps going without making you re-issue one verb per task:

```text
@dude work
@dude work expense-entry
```

Work is sequential and processes one task at a time. Users do not configure
concurrency. Outside `@dude work`, internal coordinator dispatch may fan out
only when existing dependency, blocker, and known-disjoint-write checks prove
it safe.

The optional feature selector must precede all flags. It disambiguates
Lightweight work only and is ignored in Tracked Execution. Overall work defaults
to three authorizations; `--until blocked` implies 25 only when no explicit
`--max` is present. With `--recover-on-block`, recovery defaults to `1` cycle per
exact target. The overall and exact-target
recovery budgets are independent; finite values must be positive, while
`unlimited` removes only the corresponding numeric cap. Recovery cycles without recovery opt-in, and recovery
combined with `--until blocked`, are rejected before mutation. See the
[complete grammar and flag rules](commands.md#dude-work).

Lane detection runs once at the start:

- When tracked execution is available and initialized, first query the complete
  Beads inventory with `bd list --all --limit 0 --json`.
- If that succeeds and returns one or more issues, select Tracked Execution as
  the active lane, regardless of whether any issue is ready or in progress, and even
  when no work is currently executable. Resume an executable in-progress issue
  first; otherwise use `bd ready --json`. If neither has executable work, stop
  `@dude work` with `no ready Beads work`; do **not** fall through to Lightweight.
  The `<feature>` argument is informational; Beads decides the ready order.
- Select Lightweight Execution only when Beads is uninitialized or the complete inventory is empty.
  Unavailable Beads is uninitialized for tracked execution. Then use the named
  `<feature>` (or the single unambiguous defined feature with non-`[x]` task units).
- If no execution lane is live, `@dude work` refuses with a one-line message
  pointing to `@dude define` or `@dude track`.

Each iteration still runs the active lane's close protocol (Lightweight Close
Protocol or Beads Close Protocol). `dude-verification-before-completion`,
coordinator-only mutation of task glyphs, and `dude-lint` after every write
all still apply per iteration. Lane state and close decisions remain
coordinator-owned.

Before each task start or resume, and after each block or failure, Work inspects
all available current-format history exactly bound to that target. A requested
feature-only inspection is read-only, and unavailable optional session history
alone does not block it. All non-owner admitted evidence remains complete. An
owner-log item carries exact owner identity, complete-log digest, byte length,
and event-count metadata plus the maximal whole-event suffix for that fresh
packet; omitted owner events are not inspected text. One bounded complete
evidence packet receives one evidence-bound Assessment carrying its Inspection's
`evidenceHash`; Work freshly re-inspects before authorization, and drift refuses
without changing counters. Overflow is reported by descriptor only, with no
model call, recovery, evidence splitting, or batching.

Ordinary Work performs the post-block inspection and stops. Only explicit
recovery can authorize another attempt. Overall and exact-target recovery
budgets remain independent; no-progress, intent, approval, dependency,
identity, reconciliation, authority, safety, verification, and review stops
remain in force even with unlimited numeric budgets.

Ordinary Work does not revise definitions. Under explicit `--policy autonomous`
Work with recovery opted in, an unchanged-intent derived definition defect may
be repaired only inside an existing Lightweight package across exactly four
paths: the exact owner idea ledger plus sibling
`spec.md`, `plan.md`, and `tasks.md`. It preserves the complete user-owned Idea,
Open Questions, and Assumptions sections; supporting contracts remain an
explicit-definition concern. Tracked definition recovery is inspection-first:
only after a fresh Inspection and Assessment validation does it refuse as
unsupported, before any write. Findings stay transient unless the current
memory or skill owner freshly inspects its artifacts, duplicates, overlaps, and
destination and accepts them for durable retention; caller claims are not
authority.

Autonomous work modes: `guarded` is the default; `autonomous` is an explicit
opt-in that auto-authorizes the next guarded attempt at recoverable post-block,
post-failure, and post-review checkpoints. Every settled hard stop, both numeric
budgets, fresh verification, and independent review still apply; scheduling
stays sequential, with no concurrency or fan-out.

An unattended `autonomous` run never ends just to summarize. Progress is
surfaced inline and the loop moves straight on to the next ready task. When the
run does end, the report gives the one stop condition behind it, the affected
work item, the cause, and the owner's next move; if evidence for any of those is
missing, it says so and marks the halt unresolved. Nothing here changes
`guarded`.

Repeated failure under `autonomous` requires learning before anything else
happens to that task. A proven repeat, meaning the same normalized result twice
or the same approach twice, seals retry, escalation, block, close, and
no-progress until Work records a learning result in existing run and lane
history and either selects a materially different alternative or proves none
exists. A terminal stop returns through the runner result; no post-stop
suspension or scheduling route is created. Nothing in this path is concurrent,
and guarded runs never enter it.

Objective Registry acquisition at a glance: an autonomous Inspection reads the
plan-owned registry only through the `definition-plan` evidence item and
validates its evaluation contracts. This is inspection evidence only. Production
Work does not start candidate execution, checkpoints, retention gates,
comparisons, evaluation sequences, or sequence settlement.

With no registry, `autonomous` still yields a present `definition-plan` evidence
item with `registryHash: null` and follows the ordinary autonomous path.
Existing optional evaluation-sequence and learning-review references in
`RunState` remain validated and carried, while ordinary audit and
learning-review projection continue on their live paths.

Work reaches its runtime through one host adapter boundary. Recovery is accepted
only for persistent-shell death and replaceable adapter-worker death, and only
while the active coordinator turn supervising the invocation and its
independently retained invocation identity both survive. Losing that supervisor,
its coordinator context, or that identity is a hard stop. Cross-conversation,
VS Code restart, machine restart, and cross-machine resume are out of scope, and
the age of a claim or checkpoint never authorizes takeover.

That host adapter also composes the lane effect for autonomous Lightweight work:
it prepares the projection, issues the permit, applies exactly one permit-bound
mutation through the lane's own owner, commits the receipt, and derives a
read-only run audit. No board command line and no direct file edit sits on that
path. It is the single narrow exception, and it carries one ordinary accepted
completion; every other permit, close, and governance boundary is unchanged.

The adapter keeps exactly ten semantic operations. Its production runner
constructs only `review-learning`, `bind-alternative`, `verify-no-progress`, and
`controlled-end`, then returns completion or a named hard stop through the
terminal result path.

When the host adapter corrects a host incident automatically, it reports one
typed inline notice covering the incident class, the preserved accepted state,
and the resumed operation. That notice renders exactly once, on the first
successful corrected or resumed outcome, and a run whose first successful
outcome is an end omits it.

With the bundled driver, the original owner of a hard stop, while it is still
live, can retire its own run, keep that run's evidence outside the workspace,
and remove its own claim and checkpoint when every effect it entered is
accounted for as built-in and settled. A later explicit request can then start
a fresh run of the same in-progress task, or it gets the one missing proof that
prevents that. See
[terminal stops and fresh admission](commands.md#terminal-stops-and-fresh-admission).

Any other leftover ownership claims and checkpoints are cleaned up by hand.
The refusal names the bounded ownership-claim and checkpoint pair for its
canonical workspace-target key. Confirm independently that no invocation remains
for that key, remove only that pair, and let the next load and claim preflight
prove both artifacts absent before a fresh claim. Partial cleanup, a changed
artifact, reappearance, or failed absence validation is a hard stop that keeps
blocking replacement work.

Work never starts a board in Beads, auto-commits, creates a lane or board, or
bypasses the active lane's close protocol. Use
[`@dude flag ...`](commands.md#dude-flag) for definition gaps and `@dude track`
to enable Beads. The
[command reference](commands.md#dude-work) owns public usage details; the
[Work skill](../.github/skills/dude-work/SKILL.md) owns the protocol.

### Tracked Execution

This lane copies your plan from the ideas to Beads and tracks implementation
there.

This lane is optional. Definition Only and Lightweight Execution work without
Beads or Dolt.

1. Complete the Definition Only lane first. You can come here directly after
   definition or after some Lightweight Execution if you later decide you want
   Beads.
2. Initialize Beads in the target repository.

If you are on macOS/Linux, or plain `bd init` already works in your Windows
environment, use:

```bash
bd init
```

If you are on Windows and want the shortest reliable path, start with server
mode instead of retrying plain `bd init` after embedded-Dolt or CGO failures:

```powershell
dolt sql-server -H 127.0.0.1 -P 3308 --data-dir "$HOME\.beads\shared-server\dolt"
bd init --server --server-host 127.0.0.1 --server-port 3308 --non-interactive
```

Keep the Dolt server running while you initialize and use the Beads-backed repo.

Quick Windows troubleshooting:

- If `bd init` fails with an embedded-Dolt or CGO error, use the server-mode
  commands above instead of retrying plain `bd init`.
- If `bd init --server ...` says the server is unreachable, confirm the Dolt
  process is still running and verify the port with
  `Test-NetConnection 127.0.0.1 -Port 3308`.
- If `bd init --shared-server` says `dolt` is not installed or not on `PATH`,
  either add `dolt.exe` to `PATH` or keep using the explicit
  `dolt sql-server ...` process.

3. Start or continue tracked execution.

```text
@dude track
@dude status
```

`@dude track` means resume or import tracked execution work, not compile the
app. It copies whatever is missing in Beads, resumes in-progress work, and then
routes the next ready task. Follow with `@dude status` when you want an explicit
confirmation that Beads is now the live board and to see what is ready next
without mutating anything.

### After `@dude track`: what changes?

- Beads is now the live board and source of truth for execution state.
- If you were using Lightweight Execution first, checked tasks remain in
  `tasks.md` as history and only remaining open work should have moved into
  Beads.
- After Dude closes Beads work, Dude mirrors the result back to the matching
  canonical task unit in `tasks.md` when the durable task key maps cleanly. It
  then regenerates any derived board region, records the sync in the uniquely
  owning idea's `## Coordinator Log`, and runs the Dude linter.
- `tasks.md` is a portability mirror in this lane. It is not used to choose ready
  work, override Beads, or decide completion while tracked execution is active.
- If checked Lightweight history no longer maps one-to-one to the current task
  keys after a re-define, Dude should pause import, report which checked IDs
  still survive versus which are changed or ambiguous, and ask you to confirm
  which completions still count before creating more Beads work.
- `spec.md`, `plan.md`, `tasks.md`, and related artifacts stay as reference
  context.
- If the intended feature meaning changes, update the owning idea's `## Idea`
  and rerun `@dude define <slug>` before another import or reconciliation step.
- If execution reveals a missing requirement or mismatch, use `@dude flag ...`
  so the issue routes back to the right owner.

### What you see in Beads

Beads shows the plan from your ideas on three levels:

| In Beads | What it stands for |
| --- | --- |
| `epic` | An idea that is marked as an Epic. Its features are below it. |
| `feature` | Any other idea with open tasks. An Epic's feature is there even if it is finished or still a draft, and so is an unfinished idea that another one on the board needs. |
| `task` | An open task from `tasks.md`, below the epic or feature that it belongs to. |

An epic or a feature is never work by itself. It stays `deferred` until its
tasks are done, and then Dude closes it. A new task opens it again. `bd ready`
offers only tasks, in the right order: the tasks of a feature wait until every
idea that it needs is finished, and an Epic's own tasks wait for all its
features.

The ideas decide about Epics and dependencies. If you change one of them
directly in Beads, the change doesn't come back to the idea, and the next copy
undoes it. Tell Dude in chat instead, for example "Checkout needs the payment
API first." Dude then changes the idea and Beads. Whether a task is done is
decided only in Beads, and issues that you create there yourself stay as they
are.

Dude repeats the copy after it has recorded or changed an Epic or a dependency
and after a task or an idea is closed. A copy changes only what is different. If
the ideas contain a mistake, such as a dependency on an idea that doesn't exist,
the copy stops before it changes anything, and Dude tells you what is wrong.

### Beads-To-Markdown Sync

Dude mirrors Beads state back to `tasks.md` after coordinator-owned Beads closes.

**Automatic vs manual at a glance:**

| Trigger | Mode | Who initiates |
|---|---|---|
| Dude closes or updates a Beads issue itself | automatic close-time mirror | Dude |
| You ran `bd update`/`bd close`/`bd create` directly | manual sync | you |
| Discovered Beads issue (`bd create ... --deps discovered-from:<id>`) needs a markdown header | manual sync | you |
| Switching machines or falling back to Lightweight Execution | manual sync | you |
| `@dude status` reports `Mirror: stale — run @dude sync Beads to tasks.md` | manual sync | you |

If Beads was changed manually, or you want to switch machines before continuing
without Beads, run:

```text
@dude sync Beads to tasks.md
```

That command is mutating. It reads Beads issues grouped by their `spec:` prefix,
maps durable task keys back to canonical task units, updates glyphs, refreshes
the derived board region, records Coordinator Log entries, and reports anything
that could not be mapped safely. `@dude status` never performs this sync.

Beads work discovered mid-flight (created with `bd create ... --deps
discovered-from:<id>`) has no matching task header in `tasks.md`. Close-time
auto-mirror does not append new task headers; it reports the markdown mirror as
skipped and points to explicit sync. The explicit `@dude sync Beads to tasks.md`
command is the one that surfaces them: open, in-progress, and blocked discovered
issues are appended under a `## Discovered During Execution` section as normal
canonical task headers in the reserved `T9001`-`T9999` range (for example,
`T9001@xxxxxxxx [Shared] ...`). The durable suffix is derived deterministically
from the Beads issue ID, and the task text keeps a stable `(Beads: <id>)` tag so
later sync and status checks can match it again. Closed discovered issues are
reported as skipped instead of back-filled.

`@dude status` reports a trustworthy `Mirror:` line per active feature when
tracked execution is live. It reads Beads and `tasks.md`, verifies that each
representable executable Beads issue has one matching canonical task header with
the expected glyph, and reports `verified current`, `stale — run @dude sync
Beads to tasks.md`, `unsupported`, `not present`, or `unknown`. It never uses
file modification time alone, and it never runs the sync.

If Beads is unavailable and you already have a recent mirror, you can choose to
resume Lightweight Execution from that snapshot. Dude should tell you that the
snapshot is only as current as the last successful mirror or sync.

### Before you run `@dude track`

- The current answers live in `.dude/ideas/<NNN>-<slug>.md`, not only in chat.
- For each package that you want to work on, exactly one flat idea shows
  `status: defined` and has `spec_path:` equal to its
  `.dude/specs/<feature>/spec.md` path.
- If the idea changed, rerun `@dude define <slug>` first so the
  generated package is fresh.
- If you are switching from Lightweight Execution, `tasks.md` accurately marks
  task state with `[ ]`, `[~]`, `[!]`, and `[x]`, and any durable task keys
  still reflect the surviving task meanings.
- If you are switching back from Beads to Lightweight Execution, run
  `@dude sync Beads to tasks.md` first while Beads is still available.
- If `spec_path` or task meaning changed materially during re-define,
  reconcile that before import instead of carrying stale completion history.
- If Dude cannot reconcile checked history one-to-one after a re-define, expect
  `@dude track` to pause and ask which completions survive.
- On Windows, you already know whether you are taking the plain `bd init` path
  or the Dolt server-mode path.
- You are ready for Beads to become the live execution board after import.

### Quick answers for common stalls

- `@dude brainstorm` looked like a no-op: check `.dude/ideas/`; if the file
  already existed, Dude re-normalized it in place while preserving user edits.
- `@dude define` paused before `plan.md`: see [Setup and first feature](setup.md);
  that checkpoint is normal, not a failure.
- `spec.md` changed but `plan.md` or `tasks.md` did not: rerun
  `@dude define <slug>` to refresh the generated package.
- You do not have Beads yet: stay in Lightweight Execution and use `tasks.md` as
  the live markdown execution board until you are ready for `@dude track`.
- `@dude track` did not compile anything: that is expected; see [Commands and prompt shapes](commands.md).
- `@dude track` imported work but `tasks.md` is still present: that is expected;
  see `After @dude track: what changes?` above.
- You used Beads on one machine but need to continue without it elsewhere: run
  `@dude sync Beads to tasks.md` before leaving the Beads-capable machine, then
  continue in Lightweight Execution from the mirrored snapshot.
- `bd init` failed on Windows: use the manual Dolt server-mode path in
  `Tracked Execution` instead of retrying plain `bd init`.

## Advanced: Manual Import

`@dude track` copies the ideas to Beads and goes on with the work. If you only
want the copy, name a defined package:

```text
@dude import tasks from .dude/specs/<feature>/ into Beads
```

This makes the same copy as `@dude track`, not only of the named package, because
an item can wait for others. From then on, Dude works only on what is in Beads.
If the package doesn't exist yet, run `@dude brainstorm <idea>` and
`@dude define <slug>` first. Beads remains optional; without the beads pack, keep
using `tasks.md` in Lightweight Execution.

If you are switching from Lightweight Execution to Beads later, only the
remaining `[ ]`, `[~]`, and `[!]` tasks move there. Checked `[x]` tasks stay in
`tasks.md` as completion history, and any generated board region stays derived
and non-canonical.
