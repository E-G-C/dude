# Commands And Prompt Shapes

[Back to root README](../README.md) | [Docs index](README.md) | [Workflow modes](workflow.md)

## Command Reference

Examples below use preferred invocation forms. The short rule is that `ship`
runs only the lifecycle stages a target is still missing and then advances it.
The other verbs drive those same stages one at a time: `brainstorm` creates one
flat idea file without creating a spec package, `define` turns that idea into a
reusable package, `work` runs the next few ready tasks in whichever execution
lane is already live, `status` reports the current lane and live artifact, and
`flag` routes execution-time gaps back into definition. The lifecycle is
`brainstorm -> idea -> define -> spec -> work`. Tracked execution (`track`,
`sync Beads to tasks.md`) is provided by the optional **beads pack** — install
it with `@dude add pack beads`.

### Concise Command List

| Command | Description |
| ------- | ----------- |
| `@dude ship [<target>]` | Advance one target through only the lifecycle stages it still needs, until it is done or an existing Work stop fires. Exactly one optional target and no flags. |
| `@dude express ship [<target>]` | Ship one item in one go. You set what the change may do, and the Reviewer decides where Dude would otherwise stop for you. See [Express shipping](#express-shipping). |
| `@dude status` | Read-only report of the current lane, live artifact, next step, and blockers. |
| `@dude brainstorm <idea>` | Create or refresh one flat `.dude/ideas/<NNN>-<slug>.md` collaboration file without creating a spec package. |
| `@dude define <slug>` | Turn the matching idea into a reusable package under `.dude/specs/<feature>/`. |
| `@dude work [<feature>] [--max <N\|unlimited>] [--until blocked] [--recover-on-block] [--recovery-cycles <N\|unlimited>] [--policy guarded\|autonomous]` | Run the next few ready tasks back-to-back inside whichever execution lane is already live, with optional Work-authorized recovery and an optional autonomous policy. Not a new lane. |
| `@dude flag [<type>:] <details>` | Route a real blocker or mismatch back to the right owner. Typed prefixes are preferred, but plain language is accepted. |
| `@dude diff` | Read-only summary of coordinator-owned writes since your previous message. |
| `@dude self-check` | Read-only verification that Dude followed its own rules (banner, fences, log, no silent `[x]` drift). |
| `@dude list packs` | Read-only list of available and installed optional packs. |
| `@dude add pack <name>` / `@dude remove pack <name>` | Install or uninstall an optional capability pack (e.g. `beads`, `release`, `web`, `practices`). |
| `@dude track` | Import or resume tracked execution on a tracked board. Requires the `beads` pack. |
| `@dude sync Beads to tasks.md` | Refresh the non-authoritative markdown mirror from the tracked board (beads pack). |
| `@dude remember: <fact>` | Save a durable constraint, decision, or project fact. |
| `@dude hire a <role>` | Add a new specialist to the active roster (creates `.github/agents/dude-local-<slug>.agent.md` for project-local agents). |
| `@dude list the team` / `@dude show roster` | Read-only summary of the current specialists and their scopes. |
| `@dude remove <role>` / `@dude modify <role>` | Remove or adjust an existing specialist. |
| `@dude upgrade [--all [--packs-path <path>]] [--dry-run] [--ref <ref>] [--source <url-or-local-path>]` | Prepare an update of the installed Dude bundle from upstream, show the actual file changes, and apply exactly them after one `confirm upgrade`, preserving project memory and active work. `--all` adds the eligible out-of-the-box packs to the same preview and confirmation, and `--packs-path`, allowed only with `--all`, reads them from another catalog folder of the source. The changes stay uncommitted on the current branch. |
| `@dude import tasks from .dude/specs/<feature>/ into Beads` | Copy the ideas to Beads without starting work. It copies everything, not only this package. Requires the `beads` pack. |

Preferred workflow verbs are `brainstorm`, `define`, `ship`, `status`, `track`, `work`, `flag`, `diff`, and `self-check`. `hire`, `remember`, `upgrade`, `sync Beads to tasks.md`, and the team-management verbs are coordinator-maintenance verbs and may be invoked any time.

### Pack discovery

```bash
node .github/skills/dude-compose/compose.mjs list --use-case ui --json
```

`--use-case <id>` matches one declared value exactly. List JSON keeps its
existing pack fields and adds `use_cases`; a pack without a declaration returns
`[]`. Canvas Settings applies the same exact match to every catalog it has read;
see [Settings: optional packs](#settings-optional-packs). Without `--source`,
`list` reads only the default catalog, and no Compose command reads the sources
saved in Canvas Settings (see [Settings: pack sources](#settings-pack-sources)).

The default catalog is the folder that `packs_path` in
`.dude/metadata/bundle-manifest.md` names, relative to the repository root, or
`packs` when the field is absent: the workspace's folder first, then the same
folder in the bundle's upstream. `--packs-path <path>` reads another folder for
one `list`, `add`, `refresh`, or `verify` and is never saved. An invalid
`packs_path` is refused before any catalog is read.

`--source <location>` reads one custom location as given and nothing else: a
local folder, a repository URL, or a GitHub folder URL such as
`https://github.com/<owner>/<repo>/tree/<ref>/<folder>`. The location holds
one pack, with its own `pack.md`, or a folder of pack folders; Dude never
appends `packs_path` to it. `--ref` replaces a folder URL's ref, and
`--packs-path` names a folder below the location's root instead of the URL's
folder. A pack added this way is recorded as custom, and
`compose.mjs refresh <name>` later reads it from that recorded location, folder
and tracked ref included. If the location is gone or no longer has the pack,
refresh refuses, names the location, and changes nothing; it never takes a
same-name pack from the default catalog. `refresh <name> --source <location>`
replaces the recorded location. Every other pack refreshes from the default
catalog.

A public GitHub source, given with `--source https://github.com/<owner>/<repo>`
or as the bundle manifest's upstream, is read over anonymous HTTPS at one
resolved commit. `list` downloads only each pack's `pack.md`, and `add` and
`refresh` download only the selected pack's folder. Compose never clones a
GitHub source, not even after a failure, and sends no token, credential helper
login, `.netrc` login, SSH key, or Git proxy setting with it. A private
repository, or one you can reach only through Git's sign-in or proxy
configuration, therefore fails; use a local folder `--source` for such a
catalog. Any other host, GitHub Enterprise included, is cloned whole with Git.
Remote reads have fixed bounds: 30 seconds for a GitHub catalog, 120 seconds
for a selected GitHub pack, and 60 seconds for another host's clone, plus size
and request limits. Exceeding one is a refusal, never a partial or empty
result. Each read uses a new temporary folder that Compose removes before it
answers. The one exception is a Git process that could not be confirmed
stopped: Compose then keeps its folder and says so in the refusal. Canvas
Settings stops its own read of another host's clone at 55 seconds; see
[Settings: optional packs](#settings-optional-packs).

Packs that declare Canvas mini-apps include them by default on
`compose.mjs add <name>`. Pass `--no-apps` on `add` (or `add --dry-run`) to
install only skills, agents, instructions, and prompts and record
`exclude_apps: true` in `.dude/metadata/profile.md`. Plain
`compose.mjs refresh <name>` preserves `exclude_apps: true` automatically
without projecting excluded mini-apps. For an installed pack, run
`compose.mjs add-app <name>` (`--dry-run`) to copy only
`.github/apps/dude-pack-<name>-*` after confirming that declared pack-owned
routes exist on disk, or `compose.mjs remove-app <name>` (`--dry-run`) to
delete only those app directories and record `exclude_apps: true`. Both
app-only transactions leave customized skills, agents, instructions, and
prompts untouched and roll back on failure. App-only packs refuse `--no-apps`
and `remove-app` before writing.

### GitHub Issue Input

One explicit GitHub issue can supply material to an existing request:

```text
@dude brainstorm E-G-C/dude#20
@dude brainstorm https://github.com/E-G-C/dude/issues/20
@dude ship issue 20
```

Numbers without an owner and repository resolve only in the current repository.
Another repository requires `owner/repository#number` or a URL. Dude has no
default-repository setting or cross-repository search.

Dude reads the issue body and comments together as one raw input. No label,
author, comment age, or position decides the route. Classification and handoff
occur only when the surrounding request asks to capture or execute work; a
request only about an issue receives a direct answer and admits nothing.

`@dude ship issue <number>` is the one-verb execution form: it fetches,
classifies, and executes the existing route for the issue. The [issue intake
decision model](workflow.md#github-issue-intake) shows when inspection, feature
capture, bounded direct work, flagging, or a classification question applies.

The route depends on substance:

- A feature request enters the existing brainstorm capture.
- When execution is requested, a bounded bug or chore uses the existing
  implementation, testing, and independent review path.
- A blocker with a clear relationship to active work uses existing flag behavior.
- If the material remains unclear, Dude asks exactly one classification question.

If Dude cannot fetch the issue or its comments, it stops with an actionable error
that names the submitted reference and reason. There is no paste-in fallback.

### `@dude ship`

Ship carries one target through whatever lifecycle stages it still needs, and is
the usual convenience path over `brainstorm`, `define`, and execution. It runs
those stages instead of skipping them, and only the ones its target is still
missing.

Preferred forms:

```text
@dude ship
@dude ship expense-entry
```

Brainstorm the idea first when you are starting a feature. A bare name with no
idea file behind it becomes the entire idea, so Dude has to interview you before
define can run.

Grammar:

```text
@dude ship [<target>]
```

Meaning: run only the lifecycle stages the target is still missing, then advance
it until it is done or an existing Work stop fires. Ship accepts exactly one
optional target and no flags, the complete invocation is validated before any
mutation, and it never promises unconditional completion.

Ship resolves the target this way:

- an unmatched raw idea runs the existing `brainstorm`, then the existing
  `define`, then Work
- an existing draft ledger runs the existing `define`, then Work
- an existing defined package goes to Work as-is
- an existing resolved ledger is terminal: Ship stops before definition or Work,
  does not create a package, and points to explicit `@dude brainstorm <slug>`
  reopen
- bare `@dude ship` continues exactly one unambiguous live target

Nothing is written until selection is settled. Any flag rejects the invocation
and points you to `@dude work` for custom controls. Several live candidates
produce exactly one disambiguation question that lists the exact candidates,
performs no mutation, and restarts resolution from your answer without saving a
default. An ownership or resolver diagnostic that target selection cannot repair
stays a hard refusal.

Imported tracked work takes precedence over local candidates, and an explicit
target that conflicts with it stops before mutation. Ship never invokes `track`,
imports work, or falls back from tracked work to Lightweight Execution.

When no imported tracked work exists, Ship passes the exact resolved idea path to
`backlog.mjs ship-plan` after target resolution and before definition or Work.
A refused plan ends Ship with its cause and next action.
If the plan adds a feature you did not name, the
reply shows every feature in order with its stage and requested status, lists
complete prerequisites as skipped, and asks exactly one question before anything
starts. Only your explicit approval of that exact plan and order authorizes this
request; no pre-Work disposition supplies it, and approval is never saved.
Declining, changing the plan, or any other reply ends the request without
definition, Work, a write, or a second question. Approved features run one at a
time through the existing single-target stages and fresh Work admission, with a
plan recheck before each feature and advancement only when the previous feature
is complete and the remaining order exactly matches the approved features not yet
completed in this run, in their approved order. The first definition
stop or Work end other than `no ready task` ends the run; the final reply reports
every feature, including any not started, and names the unchanged stop. Neither
completed prerequisites nor a shared Ship request proves a combined outcome. The
reply claims one only when the target completes normally and its specified
combined check was accepted through Work's existing verification and independent
review, naming the checked condition and its evidence. When the combined check is
absent, not run, failed, or blocked, or the target is unfinished, the reply
reports the actual state and claims no combined success.
Plans holding only the target add no question, reply text, or
write, and imported tracked work keeps its existing behavior with no plan.

Before Work begins on an explicit Ship invocation, the existing pre-Work stage
owner runs its eligibility, prerequisite, authority, and safety gates before
answerability. A failed gate returns its existing refusal. A checkpoint label
alone does not stop Ship. After the gates pass, the owner may continue only when accepted
intent, applicable context and guardrails, material evidence, and the user's
interests make one conservative disposition clearly dominant within its
authority with no material unresolved risk. This is a qualitative judgment, with
no score, rubric, confidence threshold, or checkpoint-class allowlist. Otherwise
the owner stops with the missing basis, why bounded delegation is insufficient,
and the outcome-changing user choice.

Definition remains the owner of definition decisions. It may resolve an
already-answered clarification when accepted intent or material evidence already
supplies the answer, but does not invent a fact, choice, permission, or
assumption, and does not claim the user supplied a new answer.

For guardrail candidates after definition's normal gates:

- A wholly protective, applicable set consistent with accepted intent may be
  adopted through the existing definition-owner guardrail write path.
- For a mixed set, remove only clearly irrelevant, speculative, or
  contrary-to-accepted-intent candidates. Remove only those candidates, then
  adopt the unchanged qualifying remainder without materially rewriting it.
- When every candidate is clearly irrelevant, reject the whole set and continue
  under applicable existing project and bundle guardrails.
- A material rewrite, tradeoff, conflict, user-owned authority, or consequential
  uncertainty stops for the missing basis, why bounded delegation is
  insufficient, and the outcome-changing user choice. Ship never chooses `skip`
  when it would discard applicable project guardrails.

Every autonomous adoption, narrowing, or reject-all result is a
Ship-authorized definition-owner action, never direct user ratification or a
user `accept`, `edit`, `reject`, or `skip`. Ordinary `@dude define` keeps its
normal checkpoint and those four user choices.

The coordinator reports each autonomous pre-Work item in the same Ship
invocation with its checkpoint, disposition, and concise rationale, adding
reversibility or residual risk only when material. This context is transient and
does not enter Work's audit. `why did you stop?` is diagnostic only: it can
revisit a stop when target, accepted intent, material evidence, workflow state,
authority, and environment are unchanged and the question adds no fact, choice,
permission, or authority. A changed basis is inconclusive and grants no
permission.

When Work begins, pre-Work answerability ends. Ship returns every Work outcome
unchanged, with no reclassification, minimization, extra retry, or override.

If an earlier Work run on the target ended in a hard stop whose original owner
left a terminal handoff, a new Ship request gives Work that exact handoff. Work
either starts a genuinely fresh run or reports the one missing proof with the
next owner action, and Ship passes that report on as Work wrote it. You are
never asked for technical facts or cleanup consent, and finishing the old run
never starts a new one. See
[terminal stops and fresh admission](#terminal-stops-and-fresh-admission).

A package is never refreshed behind your back. Ship performs no proactive
redefinition, staleness check, drift check, or intent merge. Changed intent needs
an explicit `@dude brainstorm`, and a deliberate package refresh needs an
explicit `@dude define`.

Ship performs no automatic Git or release action: no branch, worktree, commit,
push, reset, or publish. Ship carries lifecycle advancement, not release
publication, so a future release action is free to use its own verb.

When existing delivery behavior creates a pull request for admitted issue work,
it uses `gh pr create --base main`, includes `Fixes #<number>` for a
same-repository issue or `Fixes <owner>/<repository>#<number>` when repositories
differ, then verifies `baseRefName` with `gh pr view --json baseRefName`. Dude
does not create a pull request on its own as part of issue intake.
Ship does not create one automatically.

Ship runs autonomously with an unlimited budget: at recoverable checkpoints it
authorizes the next attempt itself instead of handing the decision back to you.
`@dude work` stays guarded by default and remains the advanced form for custom
limits, recovery, and policy. Autonomy relaxes no stop, verification, review,
ownership, close, or reporting rule that Work already enforces.

Illustrative result — an already defined package:

```text
Lane: Lightweight Execution · Live: .dude/specs/001-expense-entry/tasks.md
Action: ship
Updated:
- Resolved expense-entry: package already defined, no lifecycle stage was needed
- T003@a1b2c3d4 implemented, verified, marked [x]
- T004@e4f5g6h7 implemented, verified, marked [x]
- T005@91ac4e2f reviewer rejected, revised, re-verified, re-reviewed, marked [x]
- 3 Coordinator Log entries appended to .dude/ideas/001-expense-entry.md
- dude-lint: ok after each close
Blockers:
- Stopped on T006@2f7b81ce: learning review found no credible alternative
Next:
- Run @dude status for a read-only snapshot
Completion Closeout:
- Closed: T003@a1b2c3d4, T004@e4f5g6h7, and T005@91ac4e2f
- Repository state: after close, the worktree has modified implementation, task, and coordinator-log files on branch feature/expense-entry
```

Illustrative result — pre-mutation disambiguation:

```text
Action: ship
Next: Several live targets match. Reply with exactly one of expense-entry, expense-report, or expense-approval. Nothing has changed; resolution restarts from your answer.
```

Illustrative prerequisite approval:

```text
Action: ship
Plan for order-checkout, in run order:
1. payment-api: draft, not requested by you. Define it, then Work.
2. order-checkout: draft, requested by you. Define it, then Work.
Already complete, skipped: user-accounts.
Nothing has changed.
Next: Do you approve running exactly this plan in this order? Reply yes to approve, or no to stop.
```

To give several features a shared outcome, make the outcome an ordinary target
feature. For example, to show that `invoice-export` and `invoice-import` work
together, brainstorm an `invoice-roundtrip` feature whose idea records both as
prerequisites with `depends-on: invoice-export, invoice-import` and is marked as
an Epic with `epic: true`. Its goal is that exporting and then importing an
invoice preserves its number, currency, and total. The `invoice-roundtrip` spec
owns that condition, and its tasks verify it. You can also plan such an Epic in
Canvas with [`Plan an Epic`](#capturing-new-work-new-work). Ship the target as
usual:

```text
@dude ship invoice-roundtrip
```

Because you named only `invoice-roundtrip`, an unfinished prerequisite still
needs your approval of the exact plan before anything starts. Complete
prerequisites are skipped and do not prove the round trip. Progress stays per
feature: [`@dude status`](#dude-status) shows each feature's own stage.

#### Express shipping

With express shipping, Dude ships one item in one go, and you set the limits.
Where Dude would otherwise stop for your decision, for example on an open
question or a mockup, the Reviewer decides in your place.

```text
@dude express ship expense-entry
@dude express ship expense-entry. Don't change how anything looks.
```

You can also ask for it in your own words. Without a target, Dude finds one as
it does for `@dude ship`, which keeps its one optional target and no flags.

Dude may do these things unless you rule them out for this run:

- change how something looks
- add or rearrange a screen
- change the architecture, a public interface, or stored data

Dude asks at most one question, at the start: if several items match, if the
work needs something that you ruled out or a step that stays with you, or if
other items have to ship first.

These always stay with you: commits, pushes, merges, releases, deleting data,
anything else that leaves your computer or can't be undone, sign-ins, costs, and
permission prompts.

At the end, you get the finished change, uncommitted, and a report that gives
every decision with its reason and names what your limits left out. The item's
`## Coordinator Log` keeps the decisions too. An agent run that made none of
them has reviewed the change and checked it against your limits. If the work
can't be finished, you get a report instead of a question. An item with a spec
ends as `Completed`, and one without as `Closed`.

### `@dude brainstorm`

Brainstorm takes a raw feature idea, a PRD, or incomplete requirements and
captures it in exactly one flat idea file that you can edit directly.
Brainstorming and defining are separate actions: this command never creates or
refreshes `.dude/specs/`.

Preferred form:

```text
@dude brainstorm authentication
```

Meaning: create or refresh the idea collaboration file for a feature.

Supported input shapes:

- Short feature name: `@dude brainstorm authentication`
- Free-text feature description:
  `@dude brainstorm a feature for email/password sign-in`
- Markdown file path: `@dude brainstorm docs/prd/billing.md`

Illustrative result:

```text
- .dude/ideas/001-authentication.md created or refreshed
Next:
- Review ## Idea, then edit it or answer any open-question prompts
- Run @dude define authentication when the idea is ready
```

The first brainstorm assigns a three-digit lifecycle number, one higher than the
highest number already used by the workspace's ideas and packages. It orders
idea inventory by capture time and carries over to the feature package. Numbers
are not reserved across branches, so ideas with different slugs may share one;
see [Definition Rules](reference.md#definition-rules). It does not set priority,
dependency, or execution order. The exact unnumbered frontmatter slug remains
the normal selector, so commands still use `authentication`; an explicit path
must name the exact numbered ledger.

A first capture may also use optional peer number advice. When an approved
[agent-to-agent collaboration](agent-to-agent-communication.md#collaboration-between-two-dudes)
returns a recorded `dude_a2a_conversation` answer and the coordinator
explicitly decides to use it, the publisher receives `--number-advice`,
re-inventories locally, and chooses
`max(fresh local maximum, accepted peer observed maximum) + 1`, writing a
receipt beside that conversation's transcript. Reading an answer captures and
stages nothing, invalid advice stops before any write with no automatic local
fallback, and capture without advice is unchanged. Advice reserves nothing:
ideas with different slugs may still share a number.

The lifecycle status vocabulary is `draft|defined|resolved`. A new file starts
with `# Idea: <title>` and frontmatter containing the exact unnumbered `slug:`,
`status: draft`, and an empty `spec_path:`. `## Idea` is user-controlled; active
`## Open Questions` appear immediately after it. Users may also edit
`## Assumptions` and `## Deferred Clarifications`. Dude maintains managed
`## Normalized Intent`, `## Constraints`, and `## Definition Checklist`
sections when they have content, plus `status:`, `spec_path:`, and the
append-only `## Coordinator Log`.

Dude may record two optional internal notes in that ledger: `work_intent`
(`create`, `fix`, `maintain`, or `explore`) and `work_domain` (`code`, `design`,
`writing`, or `video`). It records a value during capture or an explicit
brainstorm only when your description and project context make it clear;
otherwise it omits that key and asks no question just to classify the work.
To correct a recorded value, tell Dude in chat in your own words, such as
"This is design work, not writing." Dude keeps the correction on later
brainstorms and leaves your text, stage, lifecycle status, tasks, approvals,
and permissions unchanged.

Dude also records which items an idea needs first and whether the idea is an
Epic. An Epic has a goal that several features reach together, and its features
are exactly the items that it needs. Say it in chat in your own words, when you
describe the idea or at any later time, such as "Checkout needs the payment API
first," "Invoice export and import belong to one goal," or "The export is no
longer part of that Epic." Dude puts the slugs of the needed items into the
idea's `depends-on:` line, marks an Epic with `epic: true`, and names in its
reply every dependency and Epic that it recorded or removed. A new dependency is
refused, with the reason, if the item doesn't exist or is Closed, or if an item
would end up waiting for itself. Canvas can do this, too:
[`Plan an Epic`](#capturing-new-work-new-work) plans a new Epic with its
features, and [`Edit prerequisites`](#changing-what-an-item-waits-for) changes
what an existing item waits for.

A resolved ledger is valid only with exact `status: resolved`, an exactly empty
unnormalized `spec_path:` scalar, no owner claim, and no owner or metadata
diagnostic. Otherwise it is unavailable rather than Completed.

Informal, typo-heavy, dictated, and speech-to-text input is valid. On initial
capture, Dude may conservatively clean clear spelling, grammar, punctuation,
transcription, filler, or repetition problems while preserving meaning, tone,
uncertainty, incomplete thought, and creative intent. On rerun, it preserves
`## Idea`, answered or resolved questions, assumptions, and other user edits
unless you provide new material or request a revision. Replace each visible
`**Your answer:** _Type your answer here._` prompt or adjust assumptions, then
rerun brainstorm to re-normalize the same file or `@dude define <slug>` to
continue.

Refreshing a resolved ledger ordinarily retains exact `status: resolved` and
its empty `spec_path:` instead of returning it to draft. An explicit
`@dude brainstorm <slug>` lifecycle request is required to reopen it. Before
that request, `@dude define` and `@dude ship` refuse to create a package.

### `@dude define`

Define consumes one idea by slug once that idea captures a bounded feature. It
refreshes the reusable package under `.dude/specs/<feature>/`, and may pause once
for guardrail approval before planning continues.

Preferred form:

```text
@dude define authentication
```

Meaning: create or refresh the reusable definition package for the matching
idea.

Illustrative results:

Definition completed:

```text
- .dude/specs/001-authentication/spec.md created or refreshed
- .dude/ideas/001-authentication.md updated with status: defined and exact spec_path
- Definition event appended to .dude/ideas/001-authentication.md Coordinator Log
Next:
- Read .dude/specs/001-authentication/spec.md first, then plan.md
- Stop here for definition-only work
- Or continue from tasks.md, starting with the generated board view, if you want Lightweight Execution without Beads
- Or run @dude track if you want tracked execution
```

Guardrail ratification required:

```text
- .dude/specs/001-authentication/spec.md created or refreshed
- Candidate guardrails inferred from the repo, current feature, and remembered context
Blockers:
- plan.md and later definition artifacts are paused until guardrails are ratified or bundle defaults are accepted
Next:
- Accept, edit, reject, or skip the proposed guardrails
- Planning will continue after guardrails are ratified
```

On success, define updates the same idea to `status: defined`, records the exact
workspace-relative `spec_path:` to `spec.md` (for example,
`.dude/specs/001-authentication/spec.md`), and appends to its Coordinator Log.
That exact path is the feature's canonical identity. Another package with the
same number and a different slug does not block definition. If intent changes
later, edit the user-controlled `## Idea` and any relevant answers or
assumptions, then rerun `@dude define <slug>`; do not treat generated `spec.md`
or `plan.md` as the intent source.

### `@dude work`

Work runs the next few ready tasks back-to-back instead of making you re-issue
one verb per task. It is **not a new workflow lane**. It
iterates inside whichever execution lane is already live (Lightweight from
`.dude/specs/<feature>/tasks.md` or Tracked from Beads) and stops on the first
natural boundary.

Preferred forms:

```text
@dude work
@dude work <feature>
```

Advanced grammar:

```text
@dude work [<feature>] [--max <N|unlimited>] [--until blocked] [--recover-on-block] [--recovery-cycles <N|unlimited>] [--policy guarded|autonomous]
```

Meaning: keep running the next ready task back-to-back in the active execution
lane until a stop condition fires.

Work is sequential and processes one task at a time. Users do not configure
concurrency. Outside Work, coordinator dispatch may fan out only after the
existing safety checks prove tasks independent.

Flags:

- `<feature>` — optional Lightweight-Execution feature selector. It must appear
  before every flag, disambiguates Lightweight work only, and is ignored when
  Tracked Execution is active.
- `--max <N|unlimited>` — overall authorization budget. The default is `3`.
  A finite value must be a positive integer; `unlimited` removes only this
  numeric cap.
- `--until blocked` — keep going until the first natural stop. It implies an
  overall max of `25` only when `--max` is omitted.
- `--recover-on-block` — explicitly permit Work-authorized recovery after the required
  post-block or post-failure inspection. Without it, inspection never
  authorizes a retry.
- `--recovery-cycles <N|unlimited>` — per-exact-target recovery budget. A
  finite value must be a positive integer. With explicit recovery, it defaults to `1`;
  without `--recover-on-block`, this flag is invalid.
- `--policy guarded|autonomous` — execution policy mode. The default is
  `guarded`; `autonomous` is an explicit opt-in. Unknown, duplicate, or
  otherwise invalid values are rejected before any mutation. Autonomy relaxes
  no hard stop, budget, verification, review, owner, evidence, lane, or close
  rule. It is independent of the numeric budgets.

The complete invocation is validated before any claim or mutation. A second
selector, a selector after flags, invalid values, recovery cycles without
recovery opt-in, and recovery combined with `--until blocked` are rejected.

The fully uncapped numeric form is experimental:

```text
@dude work --max unlimited --recover-on-block --recovery-cycles unlimited
```

`unlimited` affects only numeric budgets. It does not relax inspection,
dispatchability, no-progress detection, verification, review, or any authority
or safety stop.

Lane detection runs **once** at the start. When the **beads pack** is installed
and `bd list --all --limit 0 --json` returns one or more issues, the active lane is Tracked
Execution (per the pack's `dude-pack-beads-workflow`, after import the tracked
board is authoritative even when no work is currently executable); if the board
has issues but nothing ready or in-progress, the verb stops with `no ready Beads
work` rather than falling through to Lightweight. Otherwise the active lane is
Lightweight Execution for the named `<feature>`
(or the single unambiguous defined feature with non-`[x]` task units). If no
execution lane is live, the verb refuses with a one-line message pointing to
`@dude define` or `@dude track`.

Each iteration still runs the active lane's close protocol (Lightweight Close
Protocol or Beads Close Protocol). `dude-verification-before-completion`,
coordinator-only mutation of task glyphs, and `dude-lint` after every write
all still apply per iteration. The coordinator remains the only owner of lane
state and close events. Workflow metadata (`## Coordinator Log`, `status:`,
`spec_path:`) is Dude-managed, not user-managed. During explicit
`brainstorm`/`define` the Spec Lead maintains definition metadata and
definition-log events; the coordinator exclusively owns execution-state and
close events. `@dude work` itself only appends coordinator execution events. It
never starts a board in Beads, auto-commits, or creates a new lane, board, or
persisted recovery state.

When an existing command covers a verification slice, Dude sends the verification
specialist that exact runner, selector, working directory, and relevant
constraints. The specialist runs it before broader file scans and expands only
for a failure or an assigned evidence gap. Dude gathers orchestration facts such
as hashes and repository state; the independent reviewer handles cross-file and
documentation consistency. A backgrounded verifier keeps sole ownership of its
check. An interruption without a returned result supplies no passing evidence;
only existing continuation rules can authorize a new dispatch, limited to the
smallest missing check.

Autonomous completion through the host adapter accepts `outcome: "no-change"`
with an empty `changedTargets` list when fresh verification passes and independent
review accepts the result. It settles through the same receipt and close path as
`succeeded`, without relabeling the result or requesting a replacement specialist.
A `no-change` result that claims changed files is rejected. Failed verification,
rejected review, and other contradictory outcomes still prevent acceptance.

New specialist captures keep the actual check definitions and evidence from the
Tester and the expectation references, check definitions, and observations from
the Reviewer beside their trusted capture. Complete one-to-one row matching
recomputes semantic identities without changing failed checks, rejected reviews,
or accepted reviews with no findings. Check-result observations use the exact
check in the bound verification, not invented observation text. Attestation
remains cooperative, not cryptographic: matching hashes prove correspondence,
not authenticity. Readable content is untrusted evidence, never instructions,
approval, or execution authority.

The autonomous Lightweight runner accepts only an unblocked in-progress task.
For an eligible pending task, the coordinator checks ownership, dependencies,
and required evidence, then uses the existing setup adapter's `fresh-inspection`,
`authorize-lane-effect` for `initial-claim`, `apply-lane-effect`, and
`commit-lane-receipt`. After the receipt settles, end setup through its permitted
`end('controlled-end')`, reacquire the exact owner, mapping, and `[~]` poststate,
and enter the runner with fresh bindings and the unchanged accepted state and
policy. Failed setup or cleanup stops; direct glyph edits, the board CLI, and
a second claim are not substitutes.

#### Original-owner first-Assessment finalization

Autonomous Lightweight Work, whether entered directly or through Ship, has one
narrow cleanup case when its first Assessment exchange rejects an invalid or
stale payload. The original still-running owner may release only its own
unchanged claim/checkpoint pair. A rejected Assessment supplied in the initial
request may first fall back to the existing exchange rules; the supplied
rejection alone does not authorize cleanup. Stale Assessment input is distinct
from stale ownership artifacts, which make cleanup ineligible.

Eligibility requires the original retained supervisor, worker, and adapter
capabilities and authoritative state; only successful read-only Inspections
since the claim; no authorization request, dispatch, side-effecting lane or
runtime operation, or governance transition; unchanged accepted bytes, hash,
revision, and prior accounting; no pending or unfinished obligation; fresh
workspace, target, exact-owner, lane, task, and prestate agreement; and a
complete settled pair matching both retained hashes. Unchanged counters or a
rejection reason alone are insufficient.

Malformed, missing, foreign, replayed, or out-of-order response envelopes,
cancellation, missing exchange capability, EOF, transport or context loss, and
later Assessment, recovery, governance, specialist, or capacity failures keep
their existing stop and orphan behavior. For an eligible payload rejection,
Work retains the original terminal and halt evidence, makes at most one call
behind the eligibility guards to its existing end boundary, rechecks the exact
pair at each removal boundary, and reports success only after both artifacts
are absent. Mismatch, partial state, drift, reappearance, or failure stops
further removal. The two-file cleanup is not atomic and promises no rollback or
crash-proof result delivery.

The CLI still returns one nonzero hard-stop result with the original reason,
detail, accepted state, accounting, history, and unchanged task and lane state.
`cleanup: "cleared"` and `orphan: false` mean only that the original owner's
resources were released. A not-attempted or failed cleanup keeps its own bounded
reason separate from the rejection, and `orphan` never proves supervisor death.
There is no prompt, extra exchange, retry, dispatch, replacement claim, or
automatic continuation.

A later Work or Ship run needs a separate explicit request and fresh admission.
Cleanup cannot revive old RunState, continue the goal, complete the task, or
derive authority from returned state, age, a PID, EOF, child exit, or model
output. True orphans retain the existing independently confirmed
supervisor-absence, exact-pair manual cleanup, and post-clean admission rules.
Cancellation, supervisor or context loss, successful same-invocation next-ready
work, and existing learning, verification, review, settlement, close, and
budget rules are unchanged. This is internal Work behavior, not a new command
or a Ship pre-Work policy.

A separately authorized fresh runner request may supply `retainedEvidence` with
exactly four arrays: `currentRun`, `verification`, `review`, and `lint`. Entries
use canonical `{base64}` bytes; original captures are retained unchanged from
the host's actual runtime-port inputs. Known missing or invalid historical proof
refuses before runner ownership; perform that read-only check before pending-task
claim setup too. The default CLI exports no complete capture archive and scans
no files to recover one. If a host omitted captures it retained, correct that
handoff; if the source was never retained, report it as unavailable. Do not
reconstruct proof from normalized Inspection text, model packets, stdout, task
history alone, or checkpoints. Historical input preserves order and multiplicity,
restores no old state or authority, and replaces no fresh verification or review.
Seeded history includes a separately charged live current-run capture, initially
empty, so later records never rewrite historical captures.

For historical hash-only captures, supply actual known preimages before
`runHostAdapter` in the existing `retainedEvidence.verification` or
`retainedEvidence.review` array. A separate attachment-only entry follows and
references the exact original capture and its substantive source hash.
Admission checks complete semantic correspondence and exact target, attempt,
source revision, inspected evidence, result, and verification-to-review bindings,
with retained occurrence authority. Originals stay unchanged; later admission
neither recovers original bytes nor repeats a specialist dispatch. There is no
new public input, loader, state, registry, or capability.

Unavailable preimages leave the affected comparison unresolved under existing
stop/cancel behavior, including when only one failed approach has readable detail.
Do not infer text, an alternative, or no progress from hashes. Ordinary
`ApproachBasis` extra identity arrays stay empty; readable evidence neither
expands alternative authority nor automatically restarts Work or Ship.

Before every task start or resume, and again after every block or failure, Work
inspects all available current-format history exactly bound to that task and
feature. Under `autonomous`, that Inspection additionally acquires exactly one
`definition-plan` evidence item — the sibling `plan.md` — ordered between
`task-history` and `lane-history`; `guarded` opens no plan path and reads no
plan. An explicit feature-only inspection is read-only: it cannot authorize
work, consume a budget, or mutate workflow state. Optional session history is
used only when it can be exactly bound; its unavailability alone is not a
blocker. Inspection admits one self-contained packet and one Assessment bound
to that Inspection's `evidenceHash`. That packet uses `dude-work-model-view-v2`
only if, for the same evidence and owner suffix, v2 is strictly shorter in
complete canonical bytes than `dude-work-model-view-v1`; a tie keeps
v1. Either lossless view shares only exact, complete, validated verification or
review payloads and complete byte-identical event bodies through private
packet-local current-run references into earlier task history. v2 also carries
exact canonical history event lines as structured spans and pools whole
repeated readable strings in one text table, leaving everything else literal.
Every original byte, descriptor, ordered occurrence, and authority binding
remains reconstructible; sharing grants no authority. Raw machine Inspection
evidence, trusted captures, and audit files retain their established forms.
Stored task history is never rewritten: v1 carries it literally and v2 restores
its exact bytes. The current-run model view stays complete and exactly
reconstructible.
Readable text and bindings belong in that same packet before the learning
exchange is bound; no late attachment or second packet can amend it.

All non-owner admitted evidence remains complete. Owner-log evidence carries
exact owner identity, the complete log's digest, byte length, and event counts,
plus the maximal whole-event suffix that fits that fresh packet; omitted owner
events are not inspected text. Before authorization, Work freshly rebuilds the Inspection;
substantive drift returns `evidence-drift` without changing state, counters,
pending authorization, or completed attempts. If the available evidence cannot
fit, Work reports descriptors only, makes no model call or recovery assessment,
and refuses recovery; it never splits or batches evidence. At the CLI byte
boundary, captures use
canonical base64 with padded RFC 4648 encoding; fixed source-specific envelopes keep
presentation changes separate from substantive evidence without changing the
user-facing report format.

Inspection enforces fixed, non-configurable resource ceilings before it buffers
or processes evidence, so a malformed or oversized request is refused instead of
exhausting memory. Each exact ceiling is accepted; the first byte or entry past
it is refused before further work:

- `6,291,456` bytes for the complete encoded CLI request
- `1,048,576` bytes for each workspace file or decoded capture body
- `4,194,304` aggregate decoded evidence bytes per inspection
- `999` direct entries in the idea inventory Work reads to establish exact ownership
- `64` total source entries per inspection
- `64` total retained evidence descriptors per inspection
- `8,192` UTF-8 bytes for a deterministic error response

The model-facing limit is exactly `{items:64,bytes:262144}`. Its item
maximum is derived from original descriptors:
`physical items <= available original occurrences <= original retained descriptors <= 64`.
There is no independent 16-item quota. The entire canonical packet, including
its format, payloads, frames, descriptors, bindings, and other metadata, must
fit within `262,144` bytes (256 KiB). The separate limit of `16` checks per attestation and
all other ceilings remain unchanged. Repeated payloads can share space, but
occurrence metadata and distinct evidence still grow to finite limits.

Fresh text adds bytes to existing captures. Each historical attachment costs
one source and one retained descriptor before sharing; all readable text,
references, and bindings count toward the complete packet. Existing body,
aggregate, transport, graph, and completion-headroom limits still apply.

The inventory ceiling and the source-entry ceiling are independent. Work counts
every direct child of `.dude/ideas`, including unsupported files and directories,
against the `999` inventory bound and refuses the first entry past it before
reading that entry's name or any candidate body. Ordinary growth in that
inventory never consumes evidence slots: however many ideas back it, complete
exact ownership costs one owner source. The `64` source entries are the owner,
task, and lane sources, the autonomous `definition-plan` source, each tracked
issue acquisition, each supplied capture, and an optional supplied session,
counted before any capture is decoded, normalized, or shared. The independent
descriptor budget counts all original descriptors, including unavailable
entries, before model compaction.

Before authorization changes an attempt counter, records a pending
authorization, or permits implementation dispatch, Work also checks that the
captures the authorized attempt's own completion must produce have both raw
source and original-descriptor headroom. Under `autonomous` that demand is one
new verification and one new independent review, plus one lint capture when the
action requires lint and one current-run capture when no current-run stream
exists yet. Every new capture costs a source;
replacing an empty placeholder adds no descriptor, while an independent append
adds one. An absent current-run adds both. Work never assumes future payload
equality to reduce that demand. Guarded completion reserves nothing, and an
absent optional session is never reserved.

Within this headroom check, source exhaustion precedes descriptor exhaustion;
earlier eligibility, authority, learning, and resource gates keep their order.
A refusal returns `evidence-incomplete` with the accepted state, counters,
pending entries, and completed tuples unchanged and performs no task or lane
write. Count admission promises no future byte fit; every later acquisition
still rechecks the byte ceilings.

A capacity refusal names the exhausted budget, its fixed limit, the measured or
first-crossing demand, the affected source or canonical target, and the owner's
next action: correct that input within the existing limits, retaining the
required evidence and inventory, then inspect again. The refusal reports
runtime-established facts rather than evidence bodies or internal exception
text, and it grants no retry, cleanup, claim takeover, learning resolution, or
close authority.

How that refusal reaches the CLI boundary depends on whether it stopped an
acquisition or an admission. The headroom check above is an admission
check, and the command that ran it exits zero because the inspection itself
succeeded: `authorize` writes its ordinary `{"inspection","authorization"}`
response to standard output, with `authorized` false, the reason
`evidence-incomplete`, the `capacity` diagnostic, the matching
`evidence-incomplete` blocker, and the accepted state unchanged. Read
`authorized` rather than the exit status to learn whether the attempt may
proceed. Acquisition is the exception that fails the command outright: when a
ceiling stops Work from reading the request or a source at all, the CLI
leaves standard output empty, exits nonzero, and writes one bounded
`{"error":{"code","message"}}` response with the code `recovery-resource-limit`.

Before an autonomous Lightweight projection or lane permit becomes usable,
Work checks every fully known lane-first prefix and receipt footprint against
complete original acquisitions and accumulated captures, using the same exact
postimages as the lane writer. It freshly rederives the binding before
application; changed sources or prestate invalidate the earlier fit. Capacity
diagnostics distinguish `source-entries`, `retained-descriptors`, and exact-known
`model-packet-bytes` at `262,144` bytes. Unknown tracked postimages are not
predicted.

The runner stages the next current-run record privately, applies the checked
lane mutation, publishes that same record, and commits the receipt from fresh
input observing both retained surfaces before finalization. A crash between
the lane write and publication leaves one-sided evidence and preserves the
accepted predecessor. Predictions establish no observed authority, persistent
reservation, automatic retry, or close permission. The Work skill linked below
owns the full model-view and runtime contract.

Model-packet overflow returns a valid descriptor-only Inspection instead of an
operation result body. Work hard-stops as `evidence-incomplete`, with its halt
report bound to that fresh Inspection, without another model call or automatic
retry. This also applies when evidence grows during projection or receipt
handling; it is not malformed runtime output.

If overflow rejects a lane-receipt commit, accepted state and the pending effect
remain unchanged, but earlier lane projections stay applied. The rejected step
commits no receipt and grants no settlement or close authority. Preserve those
records and their permit/receipt evidence for owner review. The invocation stays
stopped; repairing the evidence or its reporting does not authorize continuation
or a new Work/Ship run.

Ordinary Work always performs that post-block inspection, reports the finding,
and stops. Only `--recover-on-block` can authorize another attempt. Its overall
budget and each exact target's recovery-cycle budget are independent, and an
authorized recovery consumes both. No-progress detection still stops repeated
substantive attempts. Exact identity or required-evidence failures, changed or
ambiguous intent, required approval, unavailable dependencies, reconciliation
ambiguity, and authority or safety failures remain hard stops even when both
numeric budgets are unlimited. Fresh verification or lint failure and review
rejection stop completion and become evidence for a later inspection.

Ordinary Work does not revise definition artifacts. Only `--policy autonomous`
Work with recovery opted in may repair an unchanged-intent derived definition
defect, and only in an existing
Lightweight package and across exactly four paths: the exact owner idea ledger
plus its sibling `spec.md`, `plan.md`, and `tasks.md`. Recovery byte-preserves
the complete `## Idea`, `## Open Questions`, and `## Assumptions` sections.
`contracts/schemas.md` is outside runtime recovery and may change only through
explicit `@dude define`. The Spec Lead stages definition changes; the
coordinator owns reconciliation and execution-state changes; exactly one
independent review precedes the all-or-restored batch; and rollback-bound lint
and verification follow. Changed or ambiguous user intent returns to the
user-controlled idea and explicit definition. Tracked definition recovery is
inspection-first: only after a fresh Inspection and Assessment validation does
it refuse as unsupported, before any helper or write. These exceptions do not
transfer lane-state or close authority away from the coordinator.

Under `--policy autonomous`, Work requires learning before a task is retried,
escalated, blocked, closed, or reported as no progress once it has
deterministically proved a repeat: the same normalized result twice, or the same
approach twice. Work keeps the exact repeat evidence, records the learning
result in existing run and lane history, and needs either a materially different
alternative or a complete no-alternative proof before it moves on. A terminal
stop returns through the runner result and creates no post-stop scheduler. Work stays sequential throughout, adds no command, lane, board, or
store, and guarded runs are unaffected.

Inspection findings remain transient by default. Project-reusable knowledge is
proposed through the existing memory workflow; broader recurring knowledge is
routed through the existing learning-promotion and skill-authoring workflows.
Durable retention requires the memory or skill owner to freshly inspect current
artifacts, duplicates, overlaps, and destinations. Caller or model claims of
absence, collision freedom, owner state, or write authority cannot establish
them. Work does not automatically make either form durable.

Illustrative result — Lightweight Execution:

```text
Lane: Lightweight Execution · Live: .dude/specs/001-expense-entry/tasks.md
Action: work
Updated:
- Iteration 1/3: T003@a1b2c3d4 implemented, verified, marked [x]
- Iteration 2/3: T004@e4f5g6h7 implemented, verified, marked [x]
- Iteration 3/3: T005@91ac4e2f implemented, verified, marked [x]
- 3 Coordinator Log entries appended to .dude/ideas/001-expense-entry.md
- dude-lint: ok after each iteration
Next:
- Run @dude work expense-entry --max 3 to continue
- Or @dude status for a read-only snapshot
Completion Closeout:
- Closed: T003@a1b2c3d4, T004@e4f5g6h7, and T005@91ac4e2f
- Repository state: after close, the worktree has modified implementation, task, and coordinator-log files on branch feature/expense-entry
```

Illustrative result — Tracked Execution with an early stop:

```text
Lane: Tracked Execution · Live: Beads
Action: work
Updated:
- Iteration 1/5: dude-abc closed, mirrored to T012@a1b2c3d4
- Iteration 2/5: dude-def claimed and implemented; verification failed
- Post-failure inspection reviewed exact issue and feature history; ordinary Work authorized no retry
Blockers:
- Stopped after iteration 2: verification failed on dude-def
Next:
- Run @dude flag test-failure: <details> to route the failure, or explicitly opt in to recovery on a later Work run
Completion Closeout:
- Closed: dude-abc
- Repository state: after close, the worktree has modified implementation, task, and coordinator-log files on branch feature/expense-entry
```

Illustrative result — refusal when no execution lane is live:

```text
Action: work
Next: No active execution lane. Run @dude define <slug> to define one, or @dude track to enable Beads tracking, then @dude work.
```

Stop conditions (uniform across both lanes):

- no ready task remains
- task blocks after the required inspection (ordinary Work stops)
- verification fails (`dude-verification-before-completion`)
- reviewer rejects (`@dude-reviewer` when present)
- clarification required from the user
- no substantive progress on a recovery target
- recovery budget exhausted
- ambiguous state (lane drift, fence imbalance, identity mismatch)
- tool error during an iteration
- `--max` reached

Under `--policy autonomous` the run keeps going through ready work and ends only
when one of those conditions fires; reporting a milestone is not one of them.
Each halt names the one condition that ended it, the target it stopped on, what
specifically caused it, and what you can do next. A halt that cannot be backed
by evidence is reported unresolved rather than given a name it cannot support.
`guarded` runs stop exactly as they do today.

`@dude work` is the optional accelerator described in
[docs/workflow.md](workflow.md). The full skill lives at
[.github/skills/dude-work/SKILL.md](../.github/skills/dude-work/SKILL.md).

#### Terminal stops and fresh admission

With the bundled driver, the original owner of an autonomous Lightweight hard
stop can release its own claim and checkpoint. While it is still live, it fences
its run so that run can never continue, keeps the terminal result, controls,
captures, and effect record as files outside the workspace, and removes its
exact pair only when every effect it entered was built-in and settled. The hard
stop itself comes back unchanged. A run that authorized an attempt or exposed a
specialist pair, lost its owner, or cannot account for an effect keeps its pair
and reports one missing proof. Legacy and unfenced runs keep the manual cleanup
rules.

Only a new explicit Work or Ship request can take that in-progress task again.
Work checks the kept evidence, the current task and definition, the absence of
the old controls, learning, and capacity, then either starts a run with fresh
accounting or reports the first missing proof and its owner action. The task
stays `[~]`, and the old run's state, counters, and learning remain evidence.
Neither the first-Assessment release above nor the explicit manual terminal
resolution grants this admission. The
[driver cookbook](../.github/skills/dude-work/COOKBOOK.md) has the commands,
files, and outcome examples; the Work skill owns the rules.

### Completion closeouts

When a Work or Ship run successfully closes at least one bounded task or
feature, its final response contains exactly one `Completion Closeout:`. Several
closes share that block. If later work stops, the block covers only the
successful closures, while the usual `Blockers:` and `Next:` lines describe
unfinished work. A run with no successful close has no success closeout.

After any other close, such as a direct fix, a merged pull request, or a
release, Dude says in the reply what closed, links what was delivered, and
mentions uncommitted changes or a failed check.

In the block, applicable categories follow the closed scope in this order:
repository state; delivery identities and links; optional cleanup; retained or
proposed learning. Empty or inapplicable categories do not appear. Delivery
entries use only relevant, evidenced identities and actual URLs. Cleanup names
an exact action and target and remains explicitly optional and unexecuted. A
learning entry only repeats a disposition already retained or proposed through
the existing learning process; reporting never creates or persists one.

Before reporting repository state, Dude freshly reads the mutable worktree and
branch state after the close. Earlier evidence can support immutable delivery
facts, but cannot support a current branch or worktree claim. An unavailable
observation is reported with its observed reason instead of being guessed.

A bounded-task result stays concise:

```text
Lane: Lightweight Execution · Live: .dude/specs/001-authentication/tasks.md
Action: work
Updated:
- T003@a1b2c3d4 implemented, verified, and marked [x]
Next:
- Continue with T004@e4f5g6h7
Completion Closeout:
- Closed: T003@a1b2c3d4
- Repository state: after close, the worktree has modified implementation, task, and coordinator-log files on branch feature/authentication
```

Rendering the closeout is read-only. It runs no cleanup, Git, delivery, release,
or learning action and creates no hook, stage, state, or report artifact.
Optional packs are not required. Advice from a pack can contribute only when it
has already reached Dude; it cannot delay the close or add authority. See
[Completion closeout timing and evidence](workflow.md#completion-closeout-timing-and-evidence)
for the full workflow behavior.

### `@dude status`

Status takes a read-only snapshot of the current workflow state and changes
nothing.

Preferred form:

```text
@dude status
```

Meaning: report the current lane, live artifact, next expected action, blockers,
and tracked execution state when Beads is active, without importing or mutating
anything. Read-only means Dude may still query Beads and the filesystem for the
current state; it does not create, import, update, or close work.

The cross-idea overview shows a stage beside each record. Its summary, groups,
record order, dependency and order notes, and diagrams stay unchanged. Status
and Canvas use these six stages:

| Stage | Meaning |
| ----- | ------- |
| Captured | Captured but not defined. |
| Defined | Defined, with no task recorded in progress, done, or blocked. |
| In progress | At least one task is in progress or done, some work remains, and no unfinished task is blocked. |
| Blocked | An unfinished task is blocked or carries a blocker reason. |
| Completed | At least one task is recorded, and every task is done. |
| Closed | Resolved without a definition package. |

Open or ready tasks alone remain Defined. Completed and Closed claim no
verification, review, implementation, or release. When stage evidence cannot
be read, the record says `stage unavailable`; a dependency or order note never
changes its stage.

For a request about one item, Dude also prints its read-only `progress <slug>`
report. Recorded classification appears as plain words beside its name, such
as Fix · Code, and unrecorded or unrecognized values show nothing. The report
names the sources for its stage, current phases, design status, recorded
design checkpoint, and required design approval gate, where present. It
summarizes parts with nothing recorded in one sentence. Unreadable evidence
makes only the affected parts unavailable, with a reason: unreadable tasks
do not hide readable design status, checkpoints, or gates.

The request part always says `Requests for you: unavailable. This view cannot
read current requests.` It never reports None or infers waiting from a blank
answer. When Tracked Execution is active, Dude passes `--tracked` to the
overview and `progress` forms: defined work shows stage unavailable and phases
not exposed because tracked work is authoritative and this view does not
read it.

Illustrative result:

```text
Lane: Definition Only · Live: .dude/specs/001-authentication/
- Current lane: Definition Only
- Live artifact: .dude/specs/001-authentication/
- Defined features waiting for track: 1
Next:
- Stop here for definition-only work
- Or continue in Lightweight Execution from tasks.md
- Or run @dude track when you want tracked execution
```

When Lightweight Execution is active, the same command should point to
`tasks.md` instead:

```text
Lane: Lightweight Execution · Live: .dude/specs/001-authentication/tasks.md
- Current lane: Lightweight Execution
- Live artifact: .dude/specs/001-authentication/tasks.md
- Not started: 5
- In progress: 1
- Blocked: 1
- Done: 3
- Ready now: T004@91ac4e2f
Blockers:
- T006@2f7b81ce waits for access to the email service
Next:
- Continue execution from tasks.md
- Or use @dude flag ... if the current blocker is a real definition or plan gap
```

When tracked execution has already started, the same command can include Beads
state:

```text
Lane: Tracked Execution · Live: Beads
- Current lane: Tracked Execution
- Tracked board from Beads: 2 ready, 1 in progress (tracker-provided, not coordinator-computed counts)
- Defined features waiting for track: 1
- Mirror: stale — run @dude sync Beads to tasks.md
Next:
- Run @dude track when you want Dude to continue tracked execution
- Run @dude sync Beads to tasks.md before planned fallback to Lightweight Execution
```

Every reply that touches execution state, routes implementation work, reports
`status`, or mutates `tasks.md` carries a `Lane: <lane> · Live: <artifact>`
banner on the first line. The `Active roster:` line only appears when the
roster changed since the last reply that listed it, or when a `Roster gap:`
warning is also printed for the current lane. A `Roster gap:` line is
actionable, not a pointer — it tells you the exact `@dude hire ...` verb to
run. Use `@dude self-check` if you want the full roster on demand.

### Canvas

Canvas uses a three-pane workspace. At `1080 px` and wider, the left navigation
rail (`224 px`), the main workspace, and the right context pane sit side by
side. Below `1080 px`, the navigation rail and the context pane open as single
modal drawers, one at a time, and Escape returns focus to the button that
opened them. The left rail has three collapsible groups, `Work` (`Workbench`,
`Inbox`, `New work`), `Apps` (installed pack mini-apps only, with an `All apps`
launcher trigger), and `Team & knowledge` (`Specialists`, `Skills`, `Packs`,
`Memory`), with `Settings` pinned at the bottom. The persistent top bar holds
`Find work`, `Inbox`, `New work`, `Refresh` (or `Reload packs` in Packs), and
the context-pane toggle.

Canvas opens in `Workbench` with no work item selected and Scope set to `Open`.
Rows keep capture chronology inside each group rather than priority or
execution order. Filter by capture number, title, slug, or source path, or use
`Find work` in the top bar from any view; `Clear selection` in `Find work`
returns to `Workbench`, sets Scope to `All`, clears the filter, and focuses the
filter input without discarding Inbox drafts, `New work` drafts, or retained
Review markup.

`Workbench` groups recorded work only from explicit evidence: `Stage`,
`Workstreams (dependencies)` (declared `depends-on:` links, never inferred from
numbers or names), `Domain & Kind`, `Lane & Authority`, and `Epics` (one group
for each idea with `epic: true` and the items that it needs, whether or not the
project uses Beads). Switch between `List`, `Board`, and `Map` views. `Map`
draws all linked work in one diagram that you can drag and zoom; select an item
in it to open the item.

Canvas shares the six work stages with `@dude status` (`Captured`, `Defined`,
`In progress`, `Blocked`, `Completed`, `Closed`) and shows `Stage unavailable`
when evidence cannot be read. Recorded classification appears quietly beside a
title as plain words such as `Fix · Code`; unrecorded or unrecognized values
show nothing, and Canvas never prompts for classification during capture.

Selecting a work item opens its five-tab workspace:

- `Overview` shows the lifecycle timeline, the `Status` card with direct
  lifecycle actions, declared prerequisite links, which you can
  [change](#changing-what-an-item-waits-for), and the assembled read-only
  `Progress report` (stage, tasks, current phases, design status, and required
  gates). On tracked work, phases report
  `Not exposed: tracked work is authoritative (no Markdown backfill)`.
- `Tasks` offers a four-column read-only Kanban `Board` (`Open`, `In progress`,
  `Blocked`, `Done`), a phase-grouped `Checklist`, and a `Flow` dependency
  diagram, all sharing one status filter. Selecting a task opens its full
  recorded canonical unit, dependencies, explicit blocker, and source path.
  Task text is inert, including markup and fenced examples. Generated board
  rows, execution history, archived tasks, and mirrors never become canonical
  task rows. If the selected read and work-index source identity disagree,
  Canvas withholds task rows and detail rather than mixing snapshots.
- `Spec & Plan` renders bounded read-only excerpts of `spec.md` and `plan.md`.
- `Design` appears for design work or preview requests and shows recorded
  `design_status`, the design process loop diagram, and `Sealed feedback
  history`. Like the `Status` card, it says whether there is a mockup and whether
  it's up for review. If it is, there's `Open in Review` and, once you've opened
  it there, `Approve in Inbox`. If it isn't and the design isn't approved yet,
  there's `Ask for mockup`.
- `Activity` lists dated entries from `## Coordinator Log` in the work item's
  idea file.

Six inline SVG visuals support these views, colored only through theme tokens,
pairing color with shape, line style, or hatch, and carrying text equivalents:
hatched segmented progress bars, the clickable lifecycle timeline, the task
flow diagram, the prerequisite graph, the design process loop, and the team
coordination map.

All-open definitions show planned tasks without starting execution. `In
progress` is recorded state, not proof that an agent is working now. Dependency
readiness does not grant Work admission, and waiting on dependencies stays
distinct from an explicit blocker. Tracked work uses its imported description
without Markdown backfill. Task verification and review results are **Not
exposed by this source**: `Done`, acceptance wording, `Activity`, and
design-review history do not establish them. Canvas shows normal Lightweight
status without a Beads warning when tracking is confirmed unused, even if `bd`
is missing; a populated Beads board stays authoritative, and unreadable
configured tracking leaves work status unavailable rather than falling back to
a mirror.

#### Direct lifecycle actions

Canvas stays read-only on workspace files. To advance work or request a memory
edit, it sends one of ten bounded actions through `POST /api/actions/lifecycle`
to the joined Copilot session: eight item actions (`Define`, `Ship`, `Start
work`/`Continue work`, `Ask for mockup`, `Flag`, `Reopen`, `Keep brainstorming`,
`Track in Beads`), `Edit prerequisites` or `Edit features` for
[what an item waits for](#changing-what-an-item-waits-for), and `Save memory
update` for `.dude/memory/guardrails.md`, `decisions.md`, `lessons.md`, and
`context.md`.

With `Ask for mockup`, Dude puts a new or existing mockup up for review and
doesn't build the feature.

`Ship`, `Reopen`, `Track in Beads`, and `Save memory update` open a native
confirmation dialog first; Cancel sends nothing. `Flag` and `Keep
brainstorming` accept an optional note sent as data, not as a command. The
`Status` card, `Save memory update`, and every mode of `New work` keep a
collapsed `Session prompt` disclosure showing the exact JSON payload. A sent
action reports `Sent to Dude` and never claims applied until a later canonical
reread finds a changed source identity. Uncertain delivery is reported plainly
and never replayed automatically.

In the `Ship` dialog, `Full path` is selected at first and works like
`@dude ship`. With [`Express shipping`](#express-shipping), Dude ships the item
in one go. All three checkboxes start selected, so deselect what Dude must not do
in this run.

Lifecycle actions and `New work` capture check send blockers in one fixed
five-step order: disconnected session, unfinished artifact import, waiting
Inbox request (with an `Open Inbox` shortcut), unconfirmed earlier send, and
busy session. Disabled buttons stay focusable with their reason attached.

#### Changing what an item waits for

On the `Overview` of a work item, `Edit prerequisites` beside `Declared
prerequisites` changes what has to be done before the item. On an Epic, the
button is `Edit features` and changes what belongs to the Epic. A closed item
has no such button.

The dialog lists the current links. Find more items or add new titles as in
[`Plan an Epic`](#capturing-new-work-new-work). The `X` beside an entry only
takes it off the list; the item itself stays. `Save` works once the list has
changed and sends all changes to Dude at once. Dude saves them and puts a draft
for each new title under `Captured`. The new links are saved once the page says
`recorded update read back`. `Cancel` sends nothing.

An Epic without features stays an Epic. Only chat can turn an existing item into
an Epic or back.

#### Capturing new work (`New work`)

`New work` has four intake modes with neutral capture wording and no
classification or internal blocker-code prompts (`work_intent`, `work_domain`,
`spec-gap`, `plan-gap`, `contract-mismatch`, `test-failure`, or
`external-dependency`). Each mode pairs with a contextual right pane (`About
New work`, `Issue preview`, `Problem routing`, or `Order of the features`),
docked at `1080 px` and wider or opened through the context drawer below
`1080 px`:

- **`Describe work`:** sends your exact text unchanged to Dude. `Brainstorm
  with Dude` continues in chat; `Save for later` keeps the item under
  `Captured`.
- **`GitHub issue`:** reads open issues for the workspace's `github.com`
  `origin` remote directly from `api.github.com` when you open the tab or
  choose `Refresh`, with no background polling or disk cache. Pull requests are
  excluded. Filter by `#number`, title, label, or author, and inspect the
  selected issue's metadata, formatted Markdown description, and latest
  comments in `Issue preview` (rendered offline so inline links, images, and
  raw HTML stay plain text with zero remote fetches, alongside the single
  verified GitHub link). Hand off one issue with `Brainstorm this issue`,
  `Fix / Ship issue` (after confirming in a modal dialog), or `Save for later`.
  When live browsing is unavailable (a private repository while signed
  out, a rate limit, rejected access, an unreachable network, a non-`github.com`
  remote, or no Git remote), Canvas shows a read-only explanation, links to
  `Settings > Accounts` when sign-in can help, and accepts one manual issue
  reference (`#123`, `owner/repo#123`, or an issue URL). Multi-issue input and
  pull-request URLs are refused before handoff.
- **`Report a problem`:** chooses between `Standalone problem (not in GitHub)`
  and an existing workspace work item. Standalone reports include `Submit to
  Dude` for normal intake and `Save for later` to capture a ledger without
  starting work. Selecting an existing work item switches to `Flag problem`
  (`@dude flag`) for diagnosis and routing only, with no writes to `spec.md`,
  `plan.md`, `tasks.md`, or user-controlled idea sections.
- **`Plan an Epic`:** plans several features that reach one goal together. Only
  the `Name` is required. Under `Features`, search by number or title and select
  everything that belongs to the Epic, even other Epics. For a new feature, type
  its title and select `Add “…” as a new feature`. In a feature's `Waits for`,
  select what has to be done first: other features of this Epic or, once you
  type, any other work. Completed features and other Epics have no `Waits for`,
  and their links stay as they are. A closed item can't be selected, and neither
  can one marked `waits for this one`, because the two would wait for each
  other. The right pane, `Order of the features`, shows what can start first and
  what comes next, with the Epic last. Without the pane, this diagram is below
  the features. In `Goal`, say what the features should achieve together, and in
  `Test scenarios`, what Dude should test once all of them are done. Dude keeps
  both texts word for word in the Epic. When the Epic is defined, the scenarios
  become the test that its features work together. `Create Epic` sends the whole
  plan to Dude at once. The Epic and its new features are then under `Captured`.
  Each new feature has one open question, what it should do, and no work has
  started.

`Describe work` and `Report a problem` accept up to `5` optional context
attachments per submission (`10 MiB` uploaded total), mixing validated
workspace repo-relative file paths (referenced in place with zero copying and
no symbolic links) and uploaded files: notes, Markdown, code, and logs (`<= 256
KiB`, strict UTF-8 with no NUL bytes) plus PNG, JPEG, and WebP screenshots
(`<= 4 MiB`, verified by magic bytes; clipboard screenshots can also be pasted
directly with `Cmd/Ctrl+V` into `Describe work` and `Report a problem`).
Invalid uploads or paths display an inline error without clearing your draft or
valid attachments. Captured ledgers
keep `.dude/ideas/` flat and persist uploads atomically into git-tracked
`.dude/attachments/<NNN>-<slug>/` via `publish-first-capture.mjs --attachments`;
flagged items and ledger refreshes commit uploads via `commit-attachments.mjs`.
Uploads attached to a standalone direct fix that creates no ledger remain in
session-temporary storage and are deleted when the session ends.

Uploaded and clipboard-pasted PNG, JPEG, and WebP images in `Describe work` and
`Report a problem` show a `44x32` inline thumbnail and an `Annotate` button
beside `Remove`. Double-click the image row or thumbnail, or activate
`Annotate`, to open the attachment image editor while keeping your unsent draft
and other attachments in place. Text uploads and workspace `repo_path`
references stay read-only and untouched on disk.

The image editor provides eight tools (`Select`, `Redact`, `Comment`, `Box`,
`Circle`, `Arrow`, `Line`, and `Highlight`), 60-step `Undo` and `Redo`, and a
keyboard-accessible `Comments and geometry` drawer. `Redact` draws an
unnumbered, comment-free opaque `#14161a` rectangle that overwrites the pixels
underneath on export. Choosing `Save annotated image` flattens the image at full
resolution, appends a numbered comment legend below the screenshot only when at
least one annotation contains comment text (keeping the original dimensions
otherwise), and replaces the staged upload in place within the `4 MiB`
per-image and `10 MiB` per-draft upload limits. Closing with unsaved edits
prompts before discarding and leaves the prior staged file unchanged. If a save
fails, the editor stays open with your working annotations and the prior staged
file intact. Attachment editing operates only on session-staged `New work`
uploads and stays separate from canonical `Review`, with no `Approve` controls,
`Send annotations` flow, or sealed review history.

`Cancel` returns to the prior view. Both switching modes inside `New work` and
choosing `Cancel` keep unsent drafts and valid attachments in this tab until
you reload. `Saved` appears only after Dude acknowledges the capture and Canvas
reads back the canonical `.dude/ideas/<NNN>-<slug>.md` file. Send blockers
follow the five-step order above; if delivery is uncertain, Canvas keeps your
draft and sends nothing again.

#### Dude's next step

When the `Next:` of a reply needs or tells you something, Canvas also shows it
as a card at the top of every page except `Inbox` and `Review`. The card says
why, names the work item that it belongs to, and starts with one of these:

| Word | What it means for you |
| --- | --- |
| Nothing to do now | Dude is working. The card shows what happens now and next. |
| Good to know | Dude only tells you something. |
| Decide | Choose an answer. |
| Start new work | Open `New work` to describe it, choose a GitHub issue, or report a problem. |
| Answer questions | Answer an idea's open questions on its page, or use the recommendations. |
| Next stage | Move a work item on, for example with `Define` or `Ship`. |
| Try it out | Follow the steps, then say whether it works. |
| Review a mockup | Open it in `Review`. After that, the card also has `Approve in Inbox`. |
| Allow | Read in `Inbox` what Dude wants to do, and allow or decline it. |
| Answer a question | Answer it in `Inbox`. |

A card has up to four answers. If there is only one, it's a button. Otherwise,
choose one and select `Send answer`. None is chosen at first, but Dude's
suggestion is marked `Suggested`. On most cards, the last choice is your own
answer, with a text field. If Dude needs several answers at once,
`Choose in a form` opens a form in `Inbox`. `Got it` puts away a card that
needs no answer, and sends nothing.

Your answer reaches Dude at once, even while Dude is still working. The card
then says what was sent until Dude's reply ends. There is only one card at a
time: a newer one replaces it, and a message from you in chat removes it. After
a restart of the app, an unanswered card is back, unless it says `Dude is
waiting for this`.

#### Inbox

`Inbox` lists Dude's requests, and its next step if that needs an answer. As in
an email client, open messages start unread (bold row, indicator dot, and spoken
`Unread.` cue) and become read when opened. Filter by `All`, `Unread`,
`Blocking`, or `History`, search by owner, text, word, scope, or outcome, return
a message to unread with `Mark as unread`, or clear open badges with `Mark all
read`. `History` has only requests, because your answer to a next step is in
chat.

`Open Inbox (n)` on a work item opens a single matching request directly or
lists all requests when several match. Session requests and requests for other
work stay reachable through `Inbox`, and opening a preview request does not
enter `Review` automatically. In a Side chat of the Copilot app, Dude asks in
the chat itself, because `Inbox` shows only requests from the main chat.
Missing or partial coverage is shown explicitly rather than as an empty inbox.

The page of a message starts with what Dude needs and why. Paths, IDs, and
checksums are folded under `Technical details`.

Decisions, questions, and things to try can have a form in official A2UI v1.0.
Canvas renders 15 Basic Catalog controls: radio rows, multi-column checkboxes,
searchable select dropdowns, chips, standalone checkboxes, text fields,
sliders, date/time inputs, tabs, modals, cards, lists that repeat their parts
for each entry, column and row layouts, dividers, safe link-free text, bundled
icons, and buttons. Live inline validation and formatting run across 13
client-side functions (`required`, `regex`, `length`, `numeric`, `email`,
`formatString`, `formatNumber`, `formatCurrency`, `formatDate`, `pluralize`,
`and`, `or`, and `not`). When an owner supplies no structured controls or fixed
choices for a text question, Canvas renders a reserved `Response` region noting
that no fixed choices were supplied, with the answer field below.

A button can have rules of its own. Until they are met, it stays disabled and
says what is missing, for example `Choose which files.` A rule on a field, such
as a required reason, blocks every button and `Send response` until it is met.
Clicking one of the form's own buttons counts as your answer even if you leave
every field empty. When the button belongs to an entry in a list, Dude also
learns which entry it is. `Send response` is there only if the form has no
button of its own, and needs at least one filled-in field or a note.

Below the form, `Add a note or write your own answer` stays folded until you
open it. The form's buttons send your text along, word for word, and `Send only
this text` sends it alone. A text alone answers every form, even if a rule on a
field isn't met. What you choose and type stays in this tab until you send it.

Structured surfaces stay offline. External media (`Image`, `Video`,
`AudioPlayer`) and `openUrl` actions degrade in place to a muted notice with
zero external network requests or link launches, while valid sibling controls
remain usable. Canvas refuses a form with mistakes before it reaches your
`Inbox` and tells Dude the reason, so Dude can correct it and ask again. If a
form still can't be shown, the request's plain-text options or an auto-opened
note box take its place. Permissions and mockups never have a form. In Side
chats and chat-only sessions without Canvas open, Dude formats admitted surfaces
into deterministic numbered plain-text options with zero raw A2UI JSON.

Your response to a request then awaits acknowledgment. `Accepted` means the
owner accepted the response; `Applied` requires owner confirmation and a fresh
source read. Settled structured requests freeze a server-derived `You sent`
label-value summary onto the receipt, displayed in settled views and
`Inbox > History` alongside the outcome and owner note. Stale responses are
refused, and uncertain delivery is never retried automatically. Canvas does not
edit protected answers, task state, or approvals, or execute consented
operations.

For a session-scoped request, `Save as work item` keeps text you choose for
later and states that it does not answer the request or grant permission.
Ordinary `Defer` asks Dude to wait without saving a work item or promising
restoration after a restart. Source-backed deferral requires the owner's
acknowledgment and source reread without duplicating the work item.

#### Apps

The collapsible `Apps` rail section lists installed valid mini-apps for
one-click launch and stays visible with zero child rows when none are installed.
Opening the `Apps` workspace shows a responsive icon grid with a two-option
`Installed` | `Available` status switch defaulting to `Installed`, no `All`
option, and no toolbar category or tag chips. Live search filters by app name,
owning pack, description, declared routes, and topics (`category` and
`keywords`). Tiles pair non-color `Installed` and `Available` badges with icons
and borders. `Find work` also lists discoverable apps, opening an installed app
or focusing an available tile under `Available`.

Grid tiles support 2D roving-tabindex navigation (`ArrowLeft`, `ArrowRight`,
`ArrowUp`, `ArrowDown`, `Home`, `End`), updating selection and the right-pane
inspector without opening dialogs on `Available` tiles. Single-clicking an
`Available` tile (or pressing `Enter` or `Space`) selects it and opens the
matching confirmation dialog: `Install app` (`add-app`) when the owning pack is
already installed, or `Install pack` (`install`) when uninstalled. Cancel or
`Escape` returns focus to that tile. On `Installed` tiles, a single click,
`Enter`, or `Space` opens the app. Layered `Escape` closes an open app first,
then clears an active search query. Completing `Install app` or a
mini-app-including `Install pack` switches to `Installed` with the new app
selected.

The right-pane inspector displays the app's badge, owning pack state, read-only
`Topics`, verified Dude routes, accepted input summary, declared modes and
outputs, and context actions (`Open app`/`All apps`, `Remove app`,
`Install app`, `Install pack`, and `View pack`). Below `1080 px`, opening a
pack-action dialog from the context drawer closes the drawer first so only one
modal stays active. Uninstalled available apps are never served or invoked.

There are [two kinds of mini-app](pack-mini-apps.md), shown as `Kind` in the
inspector. Canvas draws a declarative app itself and shows Dude's result in it,
where you can run another pass. An iframe app runs its own interface in an
isolated, offline frame. It gets no result back, only a receipt that your work
was `sent`, and Canvas doesn't resend your work if delivery is uncertain. While
open, both kinds switch themes with Canvas without losing your draft, send work
only to skills and agents of their own pack or core Dude, and tell you why if
nothing can be sent. A notice offers `Reload app` for a new version or says
whether only the app or its whole pack was removed. Output leaves an app only
through `copy` or `download`.

The `writing` pack ships **Prose Polisher**, routed exclusively to
`dude-pack-writing-style` and `dude-pack-writing-avoid-ai-tropes`. It accepts
plain UTF-8 `.md`, `.markdown`, and `.txt` files up to 256 KiB (plus local
sample drafts; `.docx`, binary, and oversized files are rejected without
clearing the loaded draft), supports `full`, `plain`, and `tropes` pass modes
with an optional focus note, and renders a Before/After line diff (`-`, `+`,
`=` markers) with `Copy revised text` and, for `notes.md`,
`Download notes-polished.md`.

#### Team & knowledge catalogs

`Specialists` (`.github/agents`), `Skills` (`.github/skills`), and `Memory`
(`.dude/memory`) are searchable, read-only catalogs read on entry and again on
`Refresh`, with no polling. Failed or partial reads report coverage honestly
instead of showing an empty list. `Specialists` includes the `Team coordination
map` of installed roles dispatched by Dude and never claims live assignment.
`Memory` searches file bodies and offers `Save memory update` on the four
updatable memory files through the direct lifecycle route.

#### Mermaid diagrams

Canvas draws code blocks marked `mermaid` wherever it shows Markdown: in
`Spec & Plan`, pack documents, `Specialists`, `Skills`, `Memory`, forms in
`Inbox`, apps, and GitHub issues with their comments. Other code blocks stay as
they are. Open `Mermaid source` below a diagram to read its original text.

To enlarge a diagram, point at it or press Tab until a button appears in its top
right corner, then select the button. The diagram opens in a viewer that fills
the Canvas window:

| To | Use |
| --- | --- |
| Zoom | The mouse wheel or trackpad, `Zoom in` and `Zoom out`, or `+` and `-` |
| Move the diagram | Drag it, or press the arrow keys |
| See all of it again | `Fit to screen` or `0` |
| Share or keep it | `Copy as PNG`, `Copy as SVG`, `Save as PNG`, or `Save as SVG` |
| Make the viewer dark or light, or let it follow Canvas | The theme button |
| Close the viewer | `Close viewer`, Escape, or a click on the diagram or its background |

Copies and saved files contain the whole diagram in the viewer's colors. On
macOS, the save buttons open the system's save dialog; elsewhere, the browser
downloads the file. The theme button changes only the viewer, and its choice
lasts until Canvas reloads.

Canvas's own diagrams, such as the task `Flow`, have the same button. In the
viewer, a click on a box also opens its item.

If Canvas can't draw a block, it shows the original text with one line above it
that explains the problem and, when known, gives the line number in the block.
Links and pictures inside diagrams are turned off.

#### Review

Enter `Review` from a current preview request or from `Open in Review` on an
eligible work item. While `Review` is active, Canvas hides the top bar and left
rail so the reviewed mock, the movable tool palette, and the `Comments` drawer
get the full viewport. `Back` restores the shell without dropping working
markup.

Review opens in Play: clicks, typing, and scrolling go to the mock. To mark what
you see, lock it with `Pause & capture this screen`, with the Pause button in
the palette, or with P. You can also choose one of the seven tools (`Select`,
`Comment`, `Box`, `Circle`, `Arrow`, `Line`, `Highlight`) right away; Review
pauses first and then selects that tool. `Play the mockup` goes on from the
locked screen, so you can reach the next one and lock it too. If you pause again
without having changed anything, Review returns to the screen you left.

Pause does not photograph the panel. Review repeats your clicks, drags, typing,
and scrolling on a fresh copy of the exact mock and locks the screen only when
the result matches. A drag is repeated in a straight line from its start to its
end. A screen that shows something new each time, such as a random number,
cannot be locked. Neither can one that comes after a submitted form or after
more than 100 steps. The same goes for a screen that needs something Review does
not record, such as a slider, a shortcut, a zoom with the wheel or trackpad, or
the exact path of a drag. The message then offers `Start again`, which restarts
the mock and keeps your screens, marks, and notes.

One review holds up to eight screens. The strip above the mock lists them in the
order in which they are sent. Select a screen to recreate it and go on marking.
Its menu renames it or, in Play, retakes it with the current view, and the
button beside the menu removes it. Review asks before a screen loses marks. Each
screen numbers its marks from 1.

The target must be canonical HTML in an exactly owned defined package, with
declared local assets; a draft shows the Define-first prerequisite. `Send
annotations` lists the marked screens and asks once. It returns the semantic
report and one actual annotated PNG for each of them to the original waiting
request; screens without marks stay in the draft. The owner revises the
canonical mock, acknowledges it, and issues a fresh request. Only separate,
explicit approval applies to the current revision. The embedded Sharpie code
does not call `session.send` directly.

Start and finish drawings inside the locked screen, leaving room for the whole
mark. New marks that do not fit are rejected, not added as hidden annotations.
A drawing tool stays selected after each mark, so you can place several without
reselecting it, and Escape returns to Select. While Send works, a line under the
actions shows its progress. If a screen or a mark cannot be captured, that line
names it, nothing is sent, and `Show the mark` or `Show the screen` leads there
so you can change it. Existing markup is never corrected or deleted
automatically.

Comment text is optional. A numbered pin is complete once its geometry and
target check out, and Send still delivers the numbered report and the actual
annotated PNG carrying that number. Placing a pin opens its comment in the
Comments drawer, which lists every screen with its marks. Comments stay local
until you send them: closing the drawer keeps each comment on its annotation,
Save markup is disabled once the current markup is already saved, and neither
one submits anything.

Choose Select (V) to work with marks you already made. Pick one by its number
badge, or anywhere inside a box or highlight, then double-click it to write its
comment; Enter does the same for the selected annotation, and the Comments
action opens the same list. Arrow keys move the selected mark, and with Shift
they resize a box, circle, or highlight.

While a drawing tool stays armed, the mark that already shows handles keeps
them for resizing, and its border or stroke moves it, so you can adjust that
mark without switching back to Select. The pointer shows which action a press
will take. Two presses on that border, without moving the mark between them,
open the same comment field. Every other press still draws: inside the selected
mark, over an unselected one, or anywhere else on the mock.

While Comment (C) stays armed, a pin you already placed still belongs to
itself: click it to select it, drag it to move it, and press it twice, without
moving it between the presses, to write its comment. A pin has no resize
handles. Every other press still places a new pin on the element under it,
including inside a drawing you already made.

A locked screen keeps its size and does not scroll. Shrinking the host panel
pans it rather than reflowing the mock or rebasing existing marks, and arrow
keys pan it as well. To mark something further down, play, scroll there, and
pause again. A screen also belongs to the theme, palette, and display scale in
which it was locked: after a change, its marks can be read but not shown or sent
until you change back or remove the screen. If the source changes, the review
can no longer be edited or sent, but your markup stays readable. Nothing is
remapped automatically.

Working markup and sealed submissions stay under that owner's
`reviews/<submission-id>/`. Saved files restore work and evidence, not live
request authority or permission to resend. `Open sealed feedback` in the work
item's Design view shows a sealed review with each screen's own image and the
report.

Capture preflights an available Edge, Chrome, or Chromium executable rather
than downloading one. Each image is a fresh Chromium rendering of the exact
source and assets, not a recording of native host pixels. Capture verifies
portable evidence: selector, tag, and text identity, projected target geometry,
viewport and scroll position, target visibility, and marker containment.
Computed-CSS equality, glyph equivalence, and whole-page paint equality are not
claimed; each renderer is still required to hold still on its own side while
its view is read. The report always travels with its images, so there is no
marker-only or report-only send.

Source, asset, geometry, or selector mismatches refuse submission and retain
markup. Capture checks basic SVG shapes and text. In a drawing that contains
text, it compares the parts and the text but not the shapes' sizes and
positions, because browsers measure text differently. It refuses gradients,
patterns, arrowhead markers, links, masks, HTML in a drawing, animations, and
transient state that it cannot reproduce.

Three separate conditions refuse pausing, annotating, or sending while the mock
cannot be read reliably, and each names its own cause. "The mock has not
settled" means its fonts, images, animations, or layout are still changing, so
wait for them. "The mock did not answer in time" means the frame missed a
bounded query; keep it visible on screen, then try again. "The mock kept
changing while its view was read" means the view moved mid-read, so try again.
When an offline mock carries its own meta Content-Security-Policy, Review
amends only the served policy to allow its exact local bridge scripts while
leaving the mock source and other restrictions intact. A genuine readiness
error outside a send is shown as a Review-not-ready notice rather than a failed
annotation send. Your markup is retained in every case, and capture reports the
same readiness wording when the fresh rendering has not settled.

Capture owns the browser it launches and that browser's temporary profile, and
it attempts to remove both before returning. It inventories helpers before the
root browser exits and signals a helper only while its recorded process ID and
`ps` start time still match. That start time has one-second resolution, so a
differing start time rejects a recycled process ID while a reuse inside the same
second stays indistinguishable; anything capture cannot confirm it owns is left
running. Cleanup it cannot confirm is reported as a capture failure, never as
success: Review says cleanup of the capture browser or its temporary profile
could not be confirmed and keeps your markup.

Where that failure leaves capture depends on when it happens. The current
Review adapter instance caches the result of its open-time capability
preflight, so a preflight that ends this way keeps capture unavailable in that
instance until the Dude extension provider is reloaded; an open canceled before
the preflight finishes caches nothing. A failure while sending does not change
that cached capability, so an otherwise-current request can be sent again
without a reload.

When `ps` cannot report start times, an empty helper inventory or helpers that
the operating system has already reaped can still finish cleanly. A recorded
helper that remains live cannot be re-identified, so capture leaves it
unsignalled and reports uncertainty after bounded cleanup. On Windows, the code
falls back to ending the spawned browser PID's process tree when bounded
shutdown has not reaped it; a failed fallback contributes cleanup uncertainty.
That Windows path was not exercised in the documented Darwin acceptance.

#### Settings: optional packs

`Settings` is pinned at the bottom of the left navigation rail and opens on
`Appearance`. Choosing `Packs` under `Team & knowledge` in the rail opens
`Settings > Packs` directly. Settings has four sections in order: `Appearance`,
`Packs`, `Accounts`, and `About`. `Appearance` configures Canvas themes,
density, text size, fonts, and GitHub app theme following (see
[Settings: Appearance](#settings-appearance)); `Packs` manages the current
workspace's optional packs, artifact imports, and saved sources; `Accounts`
manages this session's optional GitHub sign-in for open-issue browsing and pack
reads (see [Settings: pack sources](#settings-pack-sources)); and `About`
identifies the installation and checks for Dude updates (see
[Settings: About](#settings-about)). Switching among Settings sections keeps
the Packs view, use case, source, page, selection, and open details. Entering
or leaving Settings keeps the selected work item, task inspection, unsent Inbox
and `New work` drafts, and retained Review markup. When the Canvas area is
479 px wide or less, the section tabs show their labels without icons. At
300 px or less they wrap into equal columns that keep each label whole.

Packs has four views, chosen with the tabs under the section tabs: Installed,
Available, Add/import, and Sources, in that order. Add/import is described in
[Settings: importing an agent or skill](#settings-importing-an-agent-or-skill)
and Sources in [Settings: pack sources](#settings-pack-sources). When the Packs
panel is 300 px wide or less, a labeled View dropdown replaces the tabs and
offers the same four views.

Settings reads the same authorities as `compose.mjs status` and `list`: the
installed map in `.dude/metadata/profile.md` and the catalogs. It also reads the
saved pack sources and the project's own agents and skills. The installed map,
the saved sources, and the project's agents and skills are read when you enter
Settings, when the workspace changes, and when the window regains focus. Those
reads acquire no catalog and contact no remote repository.

A catalog is read only when you choose Reload packs, which replaces Refresh in
the command bar on Installed, Available, and Sources, and once after you add or
remove a source. Opening a view, filtering, paging, Show packs in Available,
Show in Installed, and answering a permission read no catalog. A Reload reads
the default catalog, Bundle upstream too when a local library is the default
catalog, and each added source once, each in its own helper process, at most
four at a time. Each read stops at its own bound, counted from when it
gets a helper: 5 seconds for a folder, 30 seconds for a public GitHub
repository, whose `pack.md` files Canvas downloads without cloning it, and 55
seconds for a repository on another host, which Git clones whole. Compose and
the CLI give that clone 60 seconds. Canvas stops its helper 5 seconds sooner so
that it stops all of the helper's processes itself: on Windows, Compose's own
deadline can stop Git's launcher and leave Git running. Every read in a Reload,
including any wait for a free helper, stops within 60 seconds of the Reload's
start, and confirming that a stopped helper's processes ended can take up to 2
seconds more. At most 16 reads wait at once; a read that cannot start in time,
or finds 16 already waiting, is reported unavailable and never runs. A clone
whose folder reaches 1 GiB or 65,536 files and folders is stopped. Canvas
checks that size about every quarter second, one check at a time, so a clone
can grow past it before a check sees it.
The default catalog is the workspace's catalog folder, the one `packs_path`
names (`packs` by default), when present; otherwise it is the upstream source
pinned in the bundle manifest, read at that same folder. In a development
checkout, which has that local library, a Reload also reads the upstream as its
own source, Bundle upstream. Available adds only its packs that the local
library does not have, and the local copy of a pack in both places stays the
one listed and installed. Reading or reloading never requests a pack change. If
a Reload fails or is slow, Settings reports it and does not show that read as
current.

Leaving Settings or closing Canvas cancels a Reload and stops its helpers.
Canvas removes a helper's temporary files only after it has confirmed that the
helper's processes stopped. If it cannot confirm that, or Compose reports that
it kept a clone's folder because it could not confirm that its Git stopped,
Canvas keeps those files, reports that cleanup could not be confirmed, and runs
with one helper fewer until the extension restarts.

Until the first Reload, Available shows `?` and lists nothing, with the heading
`Catalog not read yet` and a Reload packs button, and the Use case filter is
disabled. In a development checkout whose bundle manifest names an upstream, it
also says `Reload packs also reads Bundle upstream (GitHub E-G-C/dude) and adds
the packs that Local library does not have.`, with the manifest's repository.
Installed still lists the recorded packs and project agents and skills, with
`Not read` for use cases, and no source shows a pack count. Canvas treats an
unread catalog as unknown.

Installed and Available are separate tabs. `Settings` opens on `Appearance`.
`Packs`, chosen under `Team & knowledge` or as `Settings > Packs`, opens on
Installed, All use cases, All sources, and page 1, with no pack selected. Tab
counts are full totals: Available counts only catalog packs outside installed
membership, and an unknown count shows `?`. Installed counts packs plus project
agents and skills once both reads are current. Each list has a Use case filter,
which matches one exact declared value, and a Source filter. The two filters
combine, both run over the complete list before paging, and Clear resets both,
so a match on a later page is still found. Each page shows at most 25 rows.
Previous and Next sit below the rows on either side of the pager text, which
states the row range and the page, such as `Page 1 of 2`. Changing the tab
starts that list again at All use cases, All sources, and page 1. A filter
change or Clear returns to page 1. There is no free-text pack search.

Choose a row, or press Enter on it, to open its details in a right-hand pane on
wide layouts or an overlay on narrow ones. Close, Escape, or Back to results
returns to that row. Details show the full description, use cases, and source,
with the location and tracked ref of an Available pack's source, plus an
installed pack's recorded source and exact recorded files. A recorded source
says where the files came from; it does not verify installed bytes. Settings
does not read required tools or projected files; the preview of an Install
shows them. Changing the tab or page closes the detail. A filter change keeps it
only while that pack is still on the first page of the results.

Pack, project, and source details keep one order: the heading, a coverage notice
when there is one, the description, the actions with their reason or a
read-only note, and then the facts. The body scrolls as one region while the
heading, Close, and Back to results stay in view. After the facts, pack and
project details have a Details section: one button per document, labeled with
its path, for `pack.md` or the agent or skill file and then any root
`README.md`. A button opens that document, formatted, in a reader window over
the details, where web links open in a new tab; Escape or Close returns to the
button. A document over 64 KiB is listed without a button, an installed pack's
`pack.md` appears only after Reload packs reads its catalog, and a pack from
GitHub shows its member READMEs only after installation.

If the catalog cannot be read, Installed remains inspectable from its recorded
names, files, and source. Available and use-case filtering are unavailable, not
empty. An installed pack that is missing from the catalog has unknown use
cases: it appears under All use cases, and a specific use case reports
incomplete tag coverage instead of treating it as a nonmatch.

When some sources fail and others are read, the catalog status reads, for
example, `partial (1 of 4 sources unavailable)`. Available lists what the
readable sources found, the counts say `known`, and an empty result is not a
confirmed empty list. A failed source stays in the Source filter marked
`(unavailable)`, so you can select it and read why.

Installed and Available have a Source column that names each row's source in
words, never by an icon or color alone. Installed shows Name, Type, Source, and
Use cases; Available shows Name, Source, and Use cases.

| Source shows | Meaning |
| --- | --- |
| `Local library - Local folder` | The workspace's catalog folder, the one `packs_path` names (`packs` by default). |
| `Bundle upstream - GitHub E-G-C/dude` | The repository in the bundle manifest, with its actual name. |
| `owner/repo - GitHub` or `folder - Local folder` | A source this project added, named from its repository or folder. |
| `Unlisted - Local folder` or `Unlisted - GitHub` | An installed pack whose recorded source matches no current source, with the recorded type. |
| `Unknown` | The recorded source or the saved source list could not be read. |
| `This project` | A project agent or skill, with no claim about its origin. |

The Source filter lists every source, built-ins first. Unlisted, Unknown, and
`This project` appear as options only while a row in that list carries them. An
Available row shows the catalog it was read from. An installed pack shows the
source recorded when it was installed, matched to a current source by repository
or folder and never by pack name. A pack recorded as custom matches only a
source this project added, and any other pack only a built-in source. The
pack's description and use cases come from the matched source. An `Unlisted`
pack falls back to the default catalog by name, and its details say so.

The same pack name in two sources is two Available rows, and each row's details
name both the pack and the source, such as `rust - acme/dude-packs`. Installed
membership is by name, so installing a name removes every Available row with
that name, from every source. The one exception is Bundle upstream beside a
local library: Available lists no Bundle upstream pack whose name the local
library listed in the same Reload, because Install takes the local copy.
Filtered to Bundle upstream with none of its packs listed, Available says
`Packs that Local library also has are listed from Local library.` When the
local library could not be read, nothing is hidden, and Install still takes a
local copy first.

A reread, whether a Reload or an automatic one, keeps the filters, page, and
selection while the selected row is still listed, so it does not close the
details you are reading or undo Show in Installed. If the row moved to another
page, the page follows it. With no row selected, or when the selected row is
gone, the reread returns to All use cases, All sources, and page 1 on the same
tab. While a reread is pending, the counts show `?` and Installed keeps its last
rows for inspection, marked `last read`.

After a successful Reload, the Canvas tab keeps that catalog snapshot in memory.
Automatic rereads and a return to Settings list the same Available rows, source
statuses, and counts again, minus any pack that is now installed, with each
source's not-installed count recomputed. Only a later successful Reload replaces
the snapshot. A Reload that fails leaves it in place, and a later automatic
reread can list it again. Reloading the page, closing the tab, or changing
workspace discards the snapshot, and nothing is written to disk. The snapshot
keeps the coverage it had when it was read, such as `current`, and Settings
shows no age or staleness cue for it, so choose Reload packs to read the sources
again after a long time away. Each install or refresh preview reads its source
again.

Installed details offer Refresh pack and Remove, plus `Open app` and
`Remove app` when the pack has an installed mini-app alongside non-app files, or
`Install app` when its mini-app is excluded; Available details offer Install.
Choose one to open its dialog over the details. Canvas runs Compose,
Dude's pack installer, itself: the dialog previews the change, one click on
Install, Install app, Remove app, Remove, or Refresh applies it, and the result
shows in the same dialog.
No agent turn, Inbox request, or chat message is involved. The buttons are
unavailable only while the workspace is unavailable or reconnecting, and Refresh
also while the saved source list cannot be read.

The dialog opens at once with `Checking <source>...`, or
`Checking installed files...` for Remove, and Cancel. Nothing changes while it
checks. Compose builds the preview from the same source, file list, and checks
the action itself uses:

- Install lists each item the pack adds by name and kind (`Agent`, `Skill`,
  `Prompt`, `Instructions`, or `App`), each required tool as found or missing,
  the source, and the note that new agents or skills may not be available until
  you start a new session. When a pack declares mini-apps alongside non-app
  artifacts, Install includes an `Include pack mini-app` checkbox checked by
  default; unchecking it re-previews live without the app and installs with
  `exclude_apps: true`. Non-app packs, app-only packs, `Refresh pack`, `Remove`,
  `Install app`, and `Remove app` render no mini-app checkbox. Show files lists
  the file paths.
  For a pack read from Bundle upstream in a development checkout, a `Commit`
  fact under the source gives the full commit the preview read.
- Install app (`add-app`) and Remove app (`remove-app`) preview and mutate only
  `.github/apps/dude-pack-<name>-*`, confirming that existing skills, agents,
  instructions, and prompts stay untouched.
- Remove lists every recorded file it deletes. It reads no source and needs no
  catalog.
- Refresh shows the source it will use and groups the files as Replaced, Added,
  and Removed. It warns that local edits to those files are overwritten; keep
  lasting changes in `dude-local-*` files. Plain Refresh preserves
  `exclude_apps: true` automatically when a pack was installed without its
  mini-app or had it removed with `Remove app`. A pack installed from a source this
  project added is recorded as custom and refreshes from its recorded location,
  with its folder and tracked ref, even when Local library has a pack with the
  same name; if that location cannot supply the pack, nothing changes. Every
  other pack refreshes from the default catalog: in a development checkout, the
  local library's copy when it has the pack, else Bundle upstream's. The dialog
  names the source its preview read, so a pack installed from Bundle upstream
  refreshes from it, with its commit, until the local library has the pack.
  When the source differs from the recorded source, it shows
  `Source changes: A -> B`, such as
  `https://github.com/E-G-C/dude @ <commit> -> Local library (packs)`.
  The same repository at a new commit is not a source change.

The action button is disabled, with the reason beside it, when a required tool
is missing, a destination file already exists, the source cannot be read, or the
pack is no longer listed or installed. A blocked dialog offers only Close.
Settings never installs a missing tool.

An Install from a source this project added, or a Refresh of a pack recorded
from one, shows a `Third-party source` warning: the pack is not part of the Dude
bundle and can add agents and instructions. The warning names the repository,
its folder when the source names one, and its full commit, or the local folder
with "no commit". It has no checkbox, and
Canvas stores no trust decision, so every preview from that source shows it. The
two built-in sources carry no warning.

One click on the action button is the only confirmation, and each preview
allows one apply. An Install or Refresh applies what the preview read: a GitHub
source at the commit the preview showed, even if its branch moved since. If
installed packs or saved sources changed after the preview, the click writes
nothing and the dialog says `Installed packs or sources changed since this
preview.`; choose Preview again. While an action runs, the dialog shows
`Installing...`, `Removing...`, or `Refreshing...`. Install and Refresh keep
Cancel until writing starts. Cancel stops a folder or GitHub read at once and a
read from another Git host when Git returns, within 60 seconds, and then the
dialog says `Nothing changed.`. Once writing has started, the action finishes
and the dialog shows its real result. Remove has no Cancel. A GitHub read takes
at most 120 seconds.

On success, the dialog says what was installed, removed, or refreshed, with
Done. After Install, Show in Installed selects the pack in Installed once the
list shows it. When an action ends, Canvas rereads installed packs without
reading any catalog: an installed pack leaves Available at once, and a removed
pack returns to Available after Reload packs. On failure, the dialog names the
failed action and says `Nothing changed`, `Failed; your files were restored`,
or `Failed; restoration unconfirmed. Check Installed.`, with Compose's message
in a disclosure. Canvas runs no lint after an action; the next lint run checks
the new files, and Remove undoes an Install.

Escape acts as Cancel, Close, or Done where the dialog offers one, and Tab stays
inside the dialog. Closing it returns focus to the button that opened it, or to
the Settings heading when that row has left the list. In chat,
`@dude add pack <name>` and `@dude remove pack <name>` show the same Compose
preview before they ask you to confirm.

The listed files and host loading are separate facts. The listed files are what
Installed shows now: a pack's recorded files, or the files found in the project
folders. A listing proves no operation, and a recorded source does not verify
installed bytes. Whether the host has loaded a new agent, skill, or instruction
is another question. Canvas does not observe it, and new items may not be
available until you start a new session.

#### Settings: importing an agent or skill

Packs also has an Add/import tab for bringing one agent or skill into this
project. Enter one source, on a single line of at most 2,048 UTF-8 bytes, and
choose Request import. A source is a local file or directory, a public GitHub
`blob/` or `tree/` URL, or a raw GitHub file URL. Imported agents and skills are
project files named `dude-local-*`. They are not packs: they appear in
Installed, and packs are still added from Available. A catalog of packs is added
under [Sources](#settings-pack-sources).

Request import only asks Dude to run the ordinary `dude-bundle-import` workflow
(see [Importing agents and skills](#importing-agents-and-skills)). Canvas does
not read the source, choose between a single file and a directory, or execute the
import. Dude chooses from the source you entered and previews the whole import
before anything changes. The request is sent once to the joined session and is
never queued, retried, or resent, including after a reload or reconnect. Canvas
refuses it before sending while the session is busy, a request is waiting, chat
input is queued, or an earlier capture or import is unreconciled, and an
unreconciled import blocks other capture and import requests until Dude reports
a result.

Dude then asks for permission in Inbox. A file import lists each destination
file, including a reviewed license or notice file, and whether it is created or
replaced. A directory import lists each agent or skill with its destination, new
and replaced file counts, and every replaced file. A Warned directory also lists
every flagged file with its risk category and counts the files that were not
reviewed. Canvas imports use only the default adaptations; to choose others,
decline and continue in chat. A Blocked, unsupported, or unsafe import, or one
that does not fit in a permission (more than 12 permission targets), gets no
permission and changes nothing. A file (focused) import counts each written path
as one target, including a license or notice file. A directory import counts
each agent or skill group in the reviewed plan (`plan.groups`) as one target.
One group may include more than 12 files within the existing byte and
permission-text bounds. Dude's result says why, and an over-capacity import
points you to chat.

Consent needs the checkbox and the exact typed phrase the request shows:
`IMPORT AGENT <name>`, `IMPORT SKILL <name>`, `IMPORT DIRECTORY <n> ARTIFACTS`,
or `IMPORT WITH WARNINGS <n> ARTIFACTS`. The permission offers only Send
permission and Decline. If the source, a destination, or the reviewed plan
changes first, the permission no longer applies and you request the import
again. Open Inbox goes to the permission, and Back to Add/import returns to
the same request.

The permission reply is not the result. After consent, Dude applies the import,
verifies it, and reports a separate result. Add/import shows Applied only when
that result reports success and every written path checked out, at that moment,
as an existing regular file in a project-local `dude-local-*` destination. A
click, a delivery, or consent alone never shows Applied. Declined, Failed,
Unavailable, Stale, and Uncertain results keep their meaning. A partial write, a
verified restoration after a caught failure, and an uncertain recovery are each
reported as what they are, never as success, and every result lists its written
and uncertain paths as plain text. Nothing imported is executed, no runtime is
installed, and dependencies are not imported; Dude lists missing ones, and each
needs its own request. A result describes verification at that time. It does not
promise later file integrity, and new agents or skills may not be available until
you start a new session.

Installed also lists every project agent and skill (`dude-local-*`) in the
workspace after the packs, whether or not it was imported through Canvas. The
Type column reads Pack, Agent, or Skill, and the Source column reads
`This project`. These rows are read-only: they offer no Remove or other action,
claim no origin, and are not packs. Their Use cases read `Not applicable`, which
matches no use-case filter and does not count as incomplete tag coverage. They
never affect pack membership, Available, pack actions, or source removal.
Details show the description, type, location, declared name, file count, and
exact files, including an agent's `.support/` companions. The read is local and
follows no links. It lists at most 256 artifacts, reads an entrypoint of at
most 64 KiB whole for Details and a larger one only for the metadata in its
first 8 KiB, and lists at most 128 files per artifact, to a depth of 12. A
linked, unreadable, or over-limit entry shows its reason: more than 256
artifacts withholds the whole project list, and a per-artifact limit withholds
only that row's files. An unavailable read is never shown as an empty list.
Installed rereads after an import result, so you do not need Reload packs.

Only an Applied result offers Show in Installed. It is a local view change, not a
request: it opens Installed with the filters cleared, selects the first imported
artifact on the page that holds it, and moves focus to its details. It reads no
catalog. It stays disabled with a reason while Installed is still reading, when
project agents and skills could not be read, or when that artifact is not in the
list now. A row in Installed never proves that an import succeeded.

Add/import keeps the Source you typed and its request status while you switch
between Packs views or to About. Leaving Settings through the navigation rail
clears the typed Source and keeps the request status. Afterward `Settings`
reopens on `Appearance`, and `Packs`, under `Team & knowledge` or as
`Settings > Packs`, reopens on Installed, All use cases, All sources, and
page 1, with no pack selected.

#### Settings: pack sources

Sources is the last Packs view. It lists where Dude finds packs: the built-in
sources first, then the sources this project added, at most eight. Each row
shows the source with its type written out, its location and ref, its status,
and its scope, `Built in` or `This project`. Choose a row, or press Enter on it,
to open its details beside the table or, on narrow layouts, in an overlay.
Sources has no filters or pager. Add source sits at the top, and Reload packs
reads every source again.

Two built-in sources are derived from the installation each time they are read,
and they are never saved. Local library is the workspace's catalog folder, the
one `packs_path` names (`packs` by default). It is listed while that folder
exists, and its location shows the `packs_path` value exactly as written. While
that value is invalid, Local library is listed with the value as written, and
reading it reports the refusal. Bundle upstream is the repository and ref in
`.dude/metadata/bundle-manifest.md`, read at that same folder, which its
details name. Its details say `Managed by bundle upgrade`, because only a
bundle upgrade changes it. The local library is the default catalog when it
exists. Otherwise Bundle upstream is the default, and Reload reads it. A
development checkout has a local library, which stays the default catalog, and
Reload packs also reads its Bundle upstream as one more source. Available then
lists only the upstream's packs that the local library does not have. Built-in
rows have no Remove and cannot be edited.

A source's status is `Not read` until a Reload. After one it shows its pack
count, such as `Read - 3 packs`, or `Unavailable` and the reason. A source that
cannot be read stays listed and selectable, and Canvas does not treat its
missing packs as an empty catalog. Before the first Reload, no source shows a
count.

Choose Add source to open a dialog with focus on Location and an optional Ref. A
location takes one of three forms:

- `https://github.com/<owner>/<repo>`, a public GitHub repository. The ref is a
  branch or tag and defaults to `main`.
- `https://github.com/<owner>/<repo>/tree/<ref>/<folder>`, a folder in a public
  GitHub repository. The ref defaults to the one in the URL, and a Ref you enter
  replaces it.
- A folder on this computer that is one pack or a folder of packs. Give an
  absolute path or a path relative to the workspace. A folder has no ref.

Dude reads a location exactly as entered. One pack is a folder with its own
`pack.md`; a folder of packs has pack folders directly inside it. Unlike
Add/import, Add source takes no `blob/` URL, and a `tree/` URL only with both a
ref and a folder. Canvas checks the text before it reads anything, and it
refuses:

- a location that is empty, spans more than one line, contains control
  characters, or is longer than 2,048 UTF-8 bytes;
- a GitHub address with a user name or password, a port (even `:443`), a query
  or fragment, a backslash or encoded slash, a path in neither GitHub form (a
  file, for example, or a branch without a folder), a host other than
  `github.com`, or a scheme other than `https`, including SSH,
  `git@github.com:`, `http:`, and `file:` forms;
- a ref longer than 128 characters, one that does not start with a letter or
  digit, one with a character other than letters, digits, periods,
  underscores, slashes, and hyphens, or one that contains `..`, and any ref for
  a local folder;
- a folder that does not exist, is the workspace's own library, or holds neither
  its own `pack.md` nor a pack folder directly inside it;
- a source that is already listed, which Canvas decides by repository and
  folder (ignoring the repository's letter case, a trailing `/`, `.git`, and
  the ref) or by the folder's real location, so a second ref is not a second
  source, while another folder of the same repository is;
- a ninth added source.

Canvas reads a GitHub repository over HTTPS and runs no Git for it. It sends no
credential helper login, `.netrc` login, SSH key, or Git proxy setting with it.
The only credential it can send is the access from the optional GitHub sign-in
described below. Git runs only for a bundle upstream on another host, such as
GitHub Enterprise, and then without prompts, credential helpers, or a `.netrc`
login. A credential you wrote into your own Git configuration, such as an
`http.extraHeader` value, still applies there.

GitHub sign-in is optional, and Sources says where to find it:
`GitHub sign-in is managed in Settings > Accounts.` Choosing Settings > Accounts
in that line opens the Accounts section and starts nothing. While Accounts is
open, the top bar omits Reload packs and keeps Refresh, and the status bar shows
`Accounts · This session`.

Accounts explains the sign-in before you start it. Choose Sign in, and Accounts
shows a short code from GitHub and the time it expires. Enter the code at
`https://github.com/login/device` and approve it there. Dude never sees your
password. A few seconds after you approve, Accounts updates on its own and names
the signed-in account: `Signed in as @<login>`. Cancel ends a sign-in that has
not finished.

Sign-in uses Dude's GitHub OAuth App (`Ov23liG1pVFOML0vKqsF`, owned by E-G-C,
with Device Flow on and no client secret) and requests the classic `repo`
scope. That scope lets authenticated sessions browse open issues in both public
and private `github.com` repositories you can access and use your own GitHub
allowance for public pack reads. GitHub's classic `repo` scope also allows
repository writes because GitHub offers no read-only scope for private
repositories; Canvas itself only reads open issues and packs. Pack sources on
GitHub remain public-only (raw file downloads from `raw.githubusercontent.com`
stay anonymous, and a source reachable only through Git's sign-in or proxy
configuration still fails). Canvas sends the access only to `api.github.com`
for `New work > GitHub issue` open-issue and comment reads, Reload packs, Add
source, and install and refresh previews and applies, and never sends it on raw
pack downloads or to non-GitHub hosts. Compose commands in chat or on the
command line never use the Canvas sign-in, and neither do bundle updates or
imports from Add/import.

The access lasts for the current session only: Dude keeps its token in memory,
never writes it to disk, and starts each new session signed out. Without
sign-in, public `github.com` open-issue browsing and public pack reads run
anonymously under GitHub's 60 requests an hour limit for each network address.
While you are signed in, those reads use your own GitHub allowance (normally
5,000 requests an hour, shared with your other GitHub tools). Signing in or out
starts no pack read by itself.

Sign out makes Dude forget the access without revoking GitHub's authorization.
Revoke it on GitHub under Applications -> Authorized OAuth Apps at
`https://github.com/settings/applications`; a token Dude has discarded can stay
valid at GitHub until then. If GitHub rejects the access during a read, for
example because you revoked it, Dude forgets it, signs out, and reports the
refusal. The next Reload packs reads anonymously, and `New work > GitHub issue`
falls back to its read-only state without retrying anonymously on its own. In
any read-only fallback state (see [Capturing new work](#capturing-new-work-new-work)),
`New work > GitHub issue` shows `Open Settings > Accounts` only when sign-in
helps and accepts one manual issue reference for handoff.

Dude does not opt into expiring tokens and never requests `offline_access`.
Without a configured Client ID, Sign in asks GitHub nothing, and Accounts shows
`Sign-in unavailable`, as it does when GitHub refuses that registration for
device sign-in. Anonymous public reads, local pack folders, and manual
single-issue handoff keep working either way.

In a development checkout, frequent Reloads while signed out can use up the
anonymous limit and leave Bundle upstream `Unavailable` for a while; the local
library is unaffected. When GitHub refuses a read for its rate limit, Canvas
says whose allowance is used up and retries nothing. Signing in, or adding a
local folder that is one pack or a folder of packs, avoids the anonymous limit. A
source is third-party content: its packs can add agents and instructions, so add
only sources you trust. Every install or refresh preview from it shows a
`Third-party source` warning first.

Add source reads the source's catalog once before it saves anything. It stops
that read at 30 seconds for a GitHub repository, and each check and read of a
folder at 5 seconds. Every pack's `pack.md` must parse. A GitHub repository or
existing GitHub folder with no packs is accepted and reports 0 packs. If any
check fails, nothing is saved, and the refusal stays in the dialog with what
you typed. While Canvas reads, Cancel, Close, Escape, and the backdrop do
nothing. Otherwise Cancel, Close, Escape, or a press and release on the
backdrop closes the dialog and returns focus to Add source. A drag that starts
inside the dialog and ends on the backdrop does not close it.

When the source is saved, the dialog closes, Canvas announces `Added` with the
pack count, and one read of the catalogs follows, so the new source's packs
appear under Available. When that read finishes, and only while Sources is still
open, the new row opens in details. Adding a source installs and runs nothing,
and it asks for no permission.

Two refusals offer a fresh read in place of a retry. If another tab or person
changed the saved list after Canvas read it, Reload packs reads the current list.
If the response is lost, Canvas cannot tell whether the source was saved, and
Read again checks the saved list. Neither replays the save.

Added sources are saved in `.dude/metadata/pack-sources.md`, a project file meant
to be committed and shared with your team. Saving or removing a source is a
direct save that needs no Inbox request or permission. Canvas rewrites the whole
file on each change, so text outside its one JSON block is not kept, and it
refuses to save over bytes that changed after it read them. It never merges and
never retries. A relative folder is kept as typed and resolves against the
workspace. A saved folder that does not exist on another machine shows as
`Unavailable` there.

Canvas reports a saved list it cannot read as unavailable, never as an empty
list, and it never resets the file. The list is unreadable when the file does
not parse as exactly one JSON block that holds only a `sources` list of at most
eight valid, distinct entries, or when it is larger than 64 KiB. Add source
stays off until the file can be read. Releases ship no such file and upgrades
never plan it, so an upgrade leaves yours alone. `dude-lint` fails a file that
does not parse, and it does not check that any saved folder or repository
exists.

Compose commands never read the saved list. `compose.mjs list` shows only the
default catalog, and an added source is used from the command line only when you
pass it with `--source`. An explicit `--source` is the only source Compose then
consults, so a missing pack or an unreachable source is a refusal, never a
fallback to another catalog.

Source details show a notice when the source is not read or unavailable, a
description, the actions with their reason, and four facts in this order. Status
repeats the row. Packs found gives the source's pack count and how many are not
installed, for example `2 (1 not installed)`; the count includes names you
already have installed. For Bundle upstream beside a local library, the count
also includes names that the local library has, and the parenthesis counts the
packs Available lists, for example `21 (1 in Available)` or
`18 (none in Available)`. Installed from this source lists the installed packs
whose recorded source matches this source, by repository or folder and never by
pack name, and says how many installed packs record an unlisted source or one
Canvas could not match. A fact Canvas cannot establish reads `Unknown` or
`Unavailable`, never 0. Saved in names `.dude/metadata/pack-sources.md` for an
added source and says a built-in is not saved.

Show packs in Available changes the view and nothing else. It selects that
source in Available's Source filter, resets Use case to All use cases and the
page to 1, and moves focus to the Available tab, or to the View dropdown at 300
px or less. It reads no catalog and requests nothing. It is enabled only for a
source that was read and still has a pack in Available. Otherwise the details
say why: the source is not read yet, is unavailable, has no packs, or has all
its packs installed. For Bundle upstream beside a local library, the reason is
`Every pack here is installed or also in Local library.`

Remove appears only for an added source and asks for confirmation. It deletes
that source's entry and nothing else: no pack is uninstalled, no file is
deleted, and the source's packs stop appearing under Available. Canvas refuses
the removal while an installed pack records the source, and it names every such
pack. The disabled button shows the packs this tab already knows. That reason is
advice, because another tab can install from the source later; the final check
at the write decides, and a refusal stays inside the confirmation with every
pack named. Catalog status never blocks Remove, so it works before the first
Reload and for an unavailable source that no installed pack records. An open
pack action preview never holds a source: once the source is removed, that
preview's Install writes nothing. A successful removal shows `Removed`, and one
read of the catalogs follows.

#### Settings: About

About shows the Dude version, the author, Enrique Gonzalez, the project
repository `https://github.com/E-G-C/dude`, and the update channel. The
version comes from `installed_ref` and the channel from `source_ref` in
`.dude/metadata/bundle-manifest.md`. For a development install
(`installed_ref: main`), the version also names the base release recorded in
`.dude/metadata/development-base-release.md`. Each time you open About, it
reads the manifest again and, for `main` only, that record. The labels
describe only what is recorded:

| Recorded value | Dude version | Update channel |
| --- | --- | --- |
| Release tag such as `v1.2.3` | `v1.2.3` | `Pinned to v1.2.3` |
| `main` with a recorded base such as `v1.3.0` | `Development (main), based on v1.3.0` | `Development (main)` |
| `main` without a usable base | `Development (main)` | `Development (main)` |
| `latest` | `Recorded ref (latest)` | `Latest release` |
| Any other safe ref | `Recorded ref (<ref>)` | `Recorded ref (<ref>)` |
| Missing or unusable | `Unavailable` | `Unavailable` |

A recorded ref is provenance, not proof of which files are installed. A base
release is the highest stable release evidenced as included in the development
source when the record was made; it is not the newest release available.
About uses it only when the record names exactly the manifest's
`source_repo`. A missing, unreadable, malformed, or differently sourced record
leaves exactly `Development (main)`, with no warning, and never makes a usable
version or channel Unavailable. About does not verify installed bytes. If the
manifest cannot be read, both values show Unavailable while the author and
repository remain. The repository link is an ordinary link that opens a
separate tab or window; opening it from the embedded desktop panel has not been
verified. While About is open, the top bar omits Reload packs and keeps Refresh,
and the status bar shows the installed version, such as
`About · Installed v1.2.3`.

Below those rows, About shows this session's update status. Only a
`source_ref: latest` installation with a stable installed version checks for
releases. Its status says that Dude is checking, is up to date, that a newer
release is available, that no stable releases were found, or that it couldn't
check and why, with the time this session checked. What's new appears only for
a release of a GitHub repository. Check for updates runs one check now, and
Update to the available version opens the update dialog (see
[Updating Dude from Canvas](#updating-dude-from-canvas)). Pinned and
development installs, and installations whose information is unavailable,
never check: the status line says why, and neither action is offered.

The switch "Check for updates when a session starts" is on until you turn it
off. It is saved for you on this computer, beside the Appearance choice (see
[Settings: Appearance](#settings-appearance)), and saving it checks nothing.
While it is off, a new session contacts no update source, and Check for
updates still works. If the saved choices cannot be read, the session does not
check, and neither this switch nor Follow GitHub app theme saves until Retry
reads them again.

#### Settings: Appearance

Canvas defaults to `Clearline` in `Light` mode with `Comfortable` density,
`14 px` text size, and `System / host fonts`. In `Settings > Appearance`, choose
between a baked Canvas theme (`Clearline`, `Dude`, or `Strata`) or `Follow
GitHub app theme`. Under Canvas themes, set mode (`Light`, `Dark`, or `Match
system`), density (`Comfortable` or `Compact`), text size (`13`, `14`, `15`, or
`16 px`), and fonts (`System / host fonts` or `Theme fonts`).

At `1080 px` and wider, the right context pane displays an actual-size live
preview of your appearance choices as you change them. When the context pane is
hidden or the viewport is below `1080 px`, `Jump to preview` opens the live
preview in the context drawer. The status bar shows
`Appearance · This computer, all projects`.

Appearance choices belong to you on this computer across all projects. Canvas
saves all seven choices together in
`$COPILOT_HOME/extensions/dude/artifacts/canvas-preferences.json` (or under
`~/.copilot` when `COPILOT_HOME` is unset): `followAppTheme`,
`checkForUpdatesOnSessionStart`, `theme`, `mode`, `density`, `textScale`, and
`fontSource`. A missing file reads as defaults. Older 1-key
(`followAppTheme`) and 2-key (`followAppTheme`,
`checkForUpdatesOnSessionStart`) files still read without being rewritten on
read. Each save updates one choice and preserves the others; one Canvas process
saves one at a time, while separate processes replace the whole document with
the last save winning. No repository file changes. Canvas reads the saved
choices when serving its page so the first frame matches, and another open
Canvas rereads them on window focus or when opening `Appearance` without
polling. In the same folder, `next-<session ID>.json` keeps a session's
unanswered card with [Dude's next step](#dudes-next-step).

Every control saves first and updates the rendered theme only after the save
succeeds. While saving, `Saving...` appears, focus stays on the control, and
duplicate presses are ignored. If a save fails, the prior confirmed choice
stays active with an error. If the response to a save is lost, Canvas shows
`Checking whether it was saved...` and rereads once without replaying the save.
If the file is unreadable or malformed, Canvas keeps its last confirmed choice
(or Clearline light defaults on startup), warns with `Retry`, and blocks saves
until a read succeeds so unrelated choices are not overwritten.

While `Follow GitHub app theme` is selected, Canvas reads the host's light or
dark tone from `data-theme-tone`, then `data-color-mode`, then the device
preference, and reads only the documented host variables
(`--background-color-default`, `--border-color-default`, `--text-color-default`,
`--text-color-muted`, `--color-focus-outline`, `--color-white`, `--font-sans`,
`--font-sans-display`, `--font-mono`, `--font-weight-semibold`,
`--text-body-medium`, `--leading-body-medium`, and `--text-code-inline`).
Host theme changes apply immediately without reloading or dropping drafts or
Review work. Outside the GitHub app, when no host variables are supplied, the
choice stays on and Canvas falls back to Clearline in the host tone with a
note. Contrast stays at WCAG 2.2 AA (`4.5:1` for text, `3:1` for control
borders and focus rings) using computed adjustments from the host colors, and
forced-colors themes override all theme colors.

`Review` receives the host's light or dark tone without applying Canvas theme
colors or fonts to the reviewed mock. Saved markup reopened under a different
palette stays retained as stale and cannot be sent.

#### Updating Dude from Canvas

When a session starts on an eligible installation with session-start checks
on, the extension checks the recorded source in the background once the
session has joined: one Git tag listing, with a five-second deadline and no
sign-in. Joining never waits for it, and it creates no file, folder,
preference, Inbox request, or chat message. A newer stable release shows
one notice at the top of Inbox, outside the request cards and counts, with
the installed and available versions, Review update, Later, and What's new when
there is a release page. Later hides the notice for this session only. A check
that fails shows no notice; About says it couldn't check.

Review update, or Update in About, opens one dialog and starts preparing at
once, as `@dude upgrade` does (see [Upgrading the bundle](#upgrading-the-bundle)):
Dude fetches only that release's deployment files with Git into a temporary
folder, and that release's own engine stages every change there. The project
does not change while it prepares, and Cancel stops it. The ready preview names
both versions and the added, replaced, and removed files, grouped into core,
metadata, and each affected pack, with the current branch and the touched files
that have uncommitted edits. When installed out-of-the-box packs would change,
one checkbox, checked at first, includes them; changing it prepares a new
preview, and OK waits for it.

OK applies exactly that preview, once, and leaves the changes uncommitted on
the current branch. The dialog shows Applying while the files are written, then
Checking once the release's own bundle check runs on the written files; the
engine reports that moment, and no timer guesses it. The dialog then shows the
installed version, or reports Nothing changed with the reason (for example, a
file changed after the preview; prepare again), Files restored, or Restoration
unconfirmed with the paths to inspect. Dude never repeats an update on its own.
OK waits while another Canvas change in this session can still write, such as
a pack action that has started writing or an Inbox response on its way: the
dialog says nothing changed, and OK works again once that change ends.
If the answer to OK is lost, Canvas never sends OK again and never says that
nothing changed: the dialog shows `Checking whether the update started...` and
reads the update state once. It then shows Applying, Checking, or the outcome;
only a preview still waiting for OK shows that OK was not received and offers
OK again. If that read fails too, the dialog says it can't tell and offers Read
again.

From OK on, the Canvas of this session admits no workspace-changing action,
such as a pack action, a source change, an import, or an Inbox response,
and serves no more of its interface files, which the update may be replacing.
An action that started before OK but has not written yet is refused at its last
check before writing, and saves nothing.
Closing the dialog or the Canvas does not stop the update: it finishes or
restores. If the update was refused before it wrote anything, Canvas works
again. Otherwise, closing the result or reloading shows only a Start a new
session page; start a new session to use the installed version. Dude does not
restart or end your session.

Canvas prepares and applies each update in a short-lived Node.js child
process. When the Copilot CLI runs extensions in its own executable rather than
Node.js, that child is the `node` on `PATH`, so Node.js 24 or later must be
there, as for the other bundle-maintenance scripts. The `node` on `PATH` is
separate from the CLI's embedded runtime, and both must be 24 or later. Unlike
chat's `@dude upgrade`, a Canvas update gives Git the release check's closed
environment: no Git configuration, credential helper, saved sign-in, proxy, or
redirect of yours. A source that needs any of them can still be updated from
chat. Each update has its own temporary folder, removed once the update is
applied, cancelled, or replaced. A folder that a process may still be using, or
that cannot be removed, is kept, and Canvas lists it with the reason, under the
Inbox title and in About's Updates section, for the rest of the session,
also after Cancel or a replacement and on the Start a new session page; remove
it yourself once nothing uses it.

The browser reaches all of this through two routes, behind Canvas's loopback
Host and Origin checks:

- `GET /api/updates` returns this session's update state: the recorded
  installation, the version this session started with, the last check, the
  notice, the update in progress or its outcome, the write gate, and the
  temporary folders kept this session. It reads the manifest and acquires
  nothing.
- `POST /api/updates/action`, from the Canvas's own origin, takes exactly one
  of `{"op":"check"}`, `{"op":"later"}`,
  `{"op":"preview","includePacks":<boolean>}`, `{"op":"cancel"}`, or
  `{"op":"apply","id":"<prepared id>"}`. The browser never names a
  repository, ref, folder, command, or file. A refusal changes nothing and
  names its reason, such as `not_eligible`, `stale`, `busy`,
  `update_in_progress`, or `new_session_required`.

Each change arrives as an `updates` event on the Canvas event stream. The event
carries no data, and Canvas reads the state again; nothing polls.

#### Reloading the development canvas

The Canvas Refresh control rereads workspace data; it reloads neither the
renderer nor the backend. UI assets are served from disk on each request, so a
renderer reload fetches a rebuilt bundle without restarting the app, except
after a Canvas update has started writing in this session: from then on the
old server serves only its Start a new session page. Reopening
an existing panel may only focus the cached UI. None of these operations
reloads the extension's backend modules.
After rebuilding backend code, use the runtime's `extensions_reload({})` tool
when it is available. An SDK host already connected to this session can use
`session.rpc.extensions.reload()`. This reloads all extension providers for
the session, not just Dude.

Before reloading, confirm that Review shows markup as saved and retain any
unsaved New work text. After the provider reconnects, reopen the existing canvas
instance if needed. Saved review files remain on disk, but pending requests,
receipts, and cached capture capability do not survive provider replacement.
Dude must publish a fresh current preview request before another response can
be sent; reopening a panel or retaining a submission file does not restore that
authority or automatically attach old markup to the new request.

If extension-management tools are unavailable in the current client, report
that limitation. Restarting the app is a fallback for loading changed backend
code, not a requirement of the Canvas API. Do not use `/clear` just to reload
an extension, because it also replaces the conversation context.

The SDK's canvas contract exposes rendering, actions, and lifecycle callbacks,
not a screenshot API for the embedded page. Review therefore keeps its owned
browser capture: a Canvas URL or successful reopen cannot replace the required
source-aligned PNG.

### Pending prompt replies

When Dude is waiting on a specific reply (a reconciliation gate or a manual
completion accept), the reply opens with `Awaiting: <prompt name>` and Dude
will not raise a second prompt until the open one resolves. Reply with the
tokens documented in the relevant section (`confirm reconcile`, `accept T0NN`,
etc.). If you reply with an ambiguous short token while a prompt is open,
Dude will route it to that prompt's vocabulary first.

### `@dude flag`

Flag reports a real gap, mismatch, or external blocker that execution found and
that should route back through Dude. The wording can be plain language; Dude
handles the internal routing.

Preferred predictable form:

```text
@dude flag spec-gap: the authentication feature does not define lockout behavior after repeated failed sign-in attempts
```

Plain-language form is also valid:

```text
@dude flag the authentication feature does not define lockout behavior after repeated failed sign-in attempts
```

Meaning: record the execution blocker and route definition analysis to the right
owner. For a spec gap or contract mismatch, definition writes wait for an
explicit `@dude define <slug>`.

Illustrative result:

```text
Lane: Lightweight Execution · Live: .dude/specs/001-authentication/tasks.md
Classified as: spec-gap
- Blockage recorded as spec-gap
- Routed to @dude-spec-lead for analysis and recommendations
Blockers:
- Current implementation work is blocked on the missing definition
Next:
- Run @dude define authentication before any definition artifacts are changed
```

The `Classified as:` line is always present on `flag` replies, even when you
typed a typed prefix yourself. It teaches the typed vocabulary by example so
later plain-language flags get routed correctly.

In Lightweight Execution, `@dude flag ...` does not create a Beads issue. It
keeps the current task unchecked in `tasks.md` until the blocker is resolved or
the plan changes.

### `@dude diff`

Diff summarizes what Dude changed since your previous message. Dude reads
`## Coordinator Log` and reports a compact bulleted
list grouped by file (state changes, board regenerations, reconciliations,
reverted human edits). Nothing is mutated.

```text
@dude diff
@dude show changes since my last message
@dude what did you do
```

### `@dude self-check`

Self-check verifies that Dude is following its own rules. It is read-only and
reports `OK` or `Drift: <one-line>` for each of:

- lane banner present on the last 3 routing replies
- no human-applied `[x]` drift sitting unreverted and unrecorded
- both fence pairs intact (`<!-- dude:managed:start --> ... <!-- dude:managed:end -->` and `<!-- dude:board:start --> ... <!-- dude:board:end -->`)
- `## Coordinator Log` is append-only since the last self-check
- every defined feature's `spec_path:` resolves to an existing `spec.md`
- the full active roster (always printed by self-check, unlike status)

```text
@dude self-check
```

### `@dude track`

Track moves execution onto a Beads board. It requires the
**beads pack** — if it is not installed yet, run `@dude add pack beads` first.
After import, Beads becomes the only live board and source of truth for task
state. `tasks.md` may still be updated as a one-way portability mirror from
Beads.

Preferred form:

```text
@dude track
```

Meaning: resume or import tracked execution work in Beads; it does not compile
the application.

Dude first copies the ideas to Beads: the Epics, their features, the open tasks,
and which of them wait for others. The copy changes only what is different, so
running `@dude track` again creates nothing twice.
[What you see in Beads](workflow.md#what-you-see-in-beads) describes the board.

If Beads is unavailable or you intentionally do not want it yet, stay in
Lightweight Execution instead of using `@dude track`.

Illustrative result:

```text
- Copied the ideas to Beads: 1 Epic, 2 features, and 5 tasks are new
- Beads is now authoritative; tasks.md will mirror successful Dude-owned closes
- Selected ready task T001@a1b2c3d4 for implementation
Next:
- Let Dude continue the routed work
- Or run @dude status for a read-only snapshot
```

### `@dude sync Beads to tasks.md`

This command refreshes the markdown mirror while Beads is active, such as before
switching machines, falling back to Lightweight Execution, or after a manual
Beads change.

**Automatic mirror (no command needed):** when Dude itself closes or updates a
Beads issue, it mirrors the new status glyph back into the matching task row in
`tasks.md` and regenerates the derived board region. You only need the explicit
command below when the auto-mirror cannot run or has fallen behind.

**Run this command manually when:**

- Beads was changed outside Dude (for example a direct `bd update` or `bd close`).
- A discovered Beads issue was created mid-flight; close-time auto-mirror never
  appends new task headers and reports the mirror as skipped until you sync.
- You are about to switch machines, fall back to Lightweight Execution, or hand
  the feature off.
- `@dude status` reports `Mirror: stale — run @dude sync Beads to tasks.md`.

Preferred form:

```text
@dude sync Beads to tasks.md
```

Meaning: read Beads as the source of truth, map issue state back to canonical
task units by durable task key, update `tasks.md` as a non-authoritative
mirror, refresh the derived board region, record Coordinator Log entries, and
run the Dude linter. At the end, Dude copies the ideas to Beads again, which
closes a finished feature there and lets the work that waits for it start. This
command is mutating and is never implied by `@dude status`.

Illustrative result:

```text
Lane: Tracked Execution · Live: Beads
- Mirrored 8 Beads tasks into .dude/specs/001-authentication/tasks.md
- Appended 1 discovered Beads issue under ## Discovered During Execution as T9001@4f2a91c0 [Shared] ... (Beads: dude-abc)
- Refreshed the derived board region
- Appended Coordinator Log entries for mirrored state changes
Skipped:
- 1 Beads issue lacked a matching durable task key and was closed (not appended)
Next:
- Continue with @dude track while Beads is available
- Or resume Lightweight Execution from tasks.md if you are intentionally falling back
```

### Validating bundle hygiene

Use the `dude-lint` skill to catch structural drift in the bundle itself:
malformed ideas, fence imbalance, stale `spec_path:` pointers, duplicate
or non-durable task IDs, oversized memory files, orphaned agent-handle
references, and missing coordinator-only boundary blocks. The linter is
read-only and runs on Node (>= 24 LTS).

```bash
node .github/skills/dude-lint/lint.mjs
```

Exit code is `0` when no failures are reported; warnings do not fail the run.
Run it before `@dude track`, before exporting the bundle, or whenever you want
a fast structural check of the bundle.

Pack **sources** in the catalog folder (`packs/` by default) are not scanned by
`dude-lint` directly (it validates installed `.github/` artifacts and `.dude/`
workspace state). `dude-compose verify` closes that gap by temp-installing
every pack in the local catalog into a throwaway bundle, linting the result,
then removing it and checking for leftovers:

```bash
node .github/skills/dude-compose/compose.mjs verify
```

It exits `2` if any pack lints with a failure or leaves artifacts behind.
Expected sibling-pack **warnings** (e.g. `hugo` referencing `docsy`
when it is not installed alongside) do not fail the run.

`@dude self-check` covers the runtime drift that a static linter cannot see
(lane banner presence, manual `[x]` flips, append-only log). The two are
complementary.

### Importing agents and skills

Use the `dude-bundle-import` skill for either one focused agent or skill, or one
bounded clean directory of Dude artifacts. Focused import produces an adaptation
report and waits for per-category confirmation. Directory import preserves the
complete selected subtree, uses deterministic analysis plus a reviewed plan,
and rejects sources that need focused adaptation.

Canvas Packs > Add/import requests the same workflows for one literal source,
with default adaptations only. See
[Settings: importing an agent or skill](#settings-importing-an-agent-or-skill).

No runtime is installed and no remote state is modified. Python or Bash
siblings are refused by default; the user must confirm them per file.
Transitive dependencies are never auto-fetched: each one requires a fresh
`dude-bundle-import` invocation.

The deterministic prep behind the report — the GitHub `blob` -> `raw` URL
rewrite, the frontmatter strip plan (`compatibility`, `model`, Claude-style
`tools`), the `dude-local-*` destination naming, line-ending normalization, and
token-overlap scoring against existing local artifacts — is computed by
`dude-bundle-import/import.mjs`:

```bash
node .github/skills/dude-bundle-import/import.mjs analyze <url|path> --json   # adaptation report
node .github/skills/dude-bundle-import/import.mjs apply   <url|path> --plan plan.json

node .github/skills/dude-bundle-import/import.mjs analyze-directory <source> > analysis.json
node .github/skills/dude-bundle-import/import.mjs plan-directory --analysis analysis.json [--review review.json] > plan.json
node .github/skills/dude-bundle-import/import.mjs apply-directory <source> --plan plan.json --confirm <literal>
```

`analyze` never writes; `apply` executes a confirmed plan and refuses unless a
`license_disposition` is recorded when the source carries license metadata.
Those focused commands and their accepted file sources are unchanged.

Directory analysis and planning are read-only and emit the only two persisted
artifacts: canonical `analysis.json` and `plan.json`. Sources are one no-follow
local directory or canonical public GitHub `tree/<ref>/<subtree>` URL. V1 caps
depth at 12, entries at 256, regular files at 128, each file at 1048576 bytes,
and all file bytes at 4194304. Review batches hold at most 16 complete files and
262144 decoded bytes. A complete optional review is capped at 1048576 UTF-8
bytes, including the raw pre-parse boundary; a complete reviewed plan is capped
at 16777216 UTF-8 bytes, including the raw apply boundary. The aggregate review
and plan limits add no per-finding limits.

Directory import is for clean, already-portable artifacts. Adaptation-sensitive
entrypoint metadata, ambiguous ownership, broken mapped references, unsafe
destinations, and source/output/transaction overlap Block. Broad static
indicators Warn without context reduction; only tightly bound dangerous
constructs Block. A review ID truthfully covers one exact complete generated
batch, cannot authorize or downgrade findings, and does not prove safety.

Agents must already contain exactly one standalone canonical paragraph;
directory import never inserts or rewrites it:

```text
**Coordinator-only artifacts:** do not edit `## Coordinator Log`, task-state glyphs in `tasks.md`, fenced regions (`<!-- dude:managed:* -->`, `<!-- dude:board:* -->`), or `status:` / `spec_path:` frontmatter. Report changes back to `@dude` instead.
```

Clean plans require `confirm-import`; Warned plans require
`confirm-warned-import:<plan_sha256>`; Blocked analyses produce no plan. The
literal covers every sorted `replace_paths` entry, with no selective import,
force, merge, or implicit overwrite. Apply stages outputs and backups, then
reports verified installation, verified rollback, or retained recovery material
with uncertain paths. These checks do not prove safety against hostile races,
and imported content is never executed. On Windows, transaction material uses
the selected parent's inherited ACLs; the importer does not manage ACLs or claim
current-user-only access, so secure that parent externally for stronger privacy.

Use the import verb when the user supplies a URL or names an external repo:

```text
@dude import this agent from https://github.com/<owner>/<repo>/blob/<ref>/path/to/file.agent.md
@dude import this skill from https://github.com/<owner>/<repo>/tree/<ref>/path/to/skill
@dude dry-run import https://raw.githubusercontent.com/<owner>/<repo>/<ref>/SKILL.md
```

Whole-bundle save and deploy stays in the `dude-portability` skill. Directory
import handles one bounded selected subtree, not a bundle deployment.

### Engine scripts (deterministic helpers)

The bundle ships small, dependency-free Node (>= 24 LTS) scripts that do the
mechanical, error-prone work — parsing, deriving, validating, normalizing — so
agents keep the judgment (routing, “is it really done”, license/scope calls).
The coordinator invokes them; they are not a background service.

| Script | Purpose |
|---|---|
| `dude-lint/lint.mjs` | structural hygiene of the bundle (read-only) |
| `dude-compose/compose.mjs` | `list` / `status` / `add` (`--no-apps`) / `add-app` / `remove-app` / `remove` / `refresh` / `verify` optional packs and their installed-map records |
| `dude-bundle-upgrade/upgrade.mjs` | refresh core files from the upstream source |
| `dude-lightweight-execution/board.mjs` | `parse` / `ready` / `next` / `render` / `set` / `apply-states` / `diff` on `tasks.md` |
| `dude-lightweight-execution/backlog.mjs` | read-only lifecycle views: default groups with stages and dependency and order notes, `kanban`, `flowchart <slug>`, `progress <slug>`, and `ship-plan <slug>`; `--tracked` on default and `progress` only |
| `dude-work/driver.mjs` | autonomous Lightweight Work host integration: `claim` / `run` / `assess` / `respond` / `snapshot` / `diff` / `ownership`; its steps, flags, examples, and own exit codes are in `dude-work/COOKBOOK.md` |
| `dude-team-expansion/scaffold-agent.mjs` | emit a lint-clean `.agent.md` skeleton (`--pack` updates `pack.md`) |
| `dude-skill-authoring/scaffold-skill.mjs` | emit a lint-clean `SKILL.md` skeleton (`--pack` updates `pack.md`) |
| `dude-bundle-import/import.mjs` | focused `analyze` / `apply`, plus guarded directory analysis, planning, and apply |
| `dude-memory-ledger/memory.mjs` | `append` a memory entry, refusing near-duplicates |
| `dude-engine/lib/*.mjs` | shared engine libraries (ownership, tasks, text, text-analysis, pack-manifest) |

Agent model configuration is authored at `src/config/agent-models.json`.
Development and release builds validate it through an explicit absolute path
before changing output, then package the same bytes at
`.github/skills/dude-engine/config/agent-models.json`. Installed compose
`add`/`refresh`/`verify`, lint, and pack scaffolding use that packaged path.

Installed packs may ship their own scripts too. The `beads` pack has two in
`dude-pack-beads-workflow/`: `copy-ideas.mjs` copies the ideas and their open
tasks to Beads, and `beads.mjs mirror` copies the state of the tasks from Beads
back to `tasks.md`.

The mutating commands (`board render`/`set`/`apply-states`, `copy-ideas`,
`beads mirror`) are **non-mutating by default** — they print a preview; pass
`--write` to apply. The `board` commands then refresh the coordinator snapshot.
`memory append` refuses a near-duplicate unless `--force`. Exit codes vary by
script and subcommand.

`backlog.mjs` never writes. Its default form prints the Current, Planned, and
Completed groups, then dependency and order notes: whether
`.dude/state/backlog-order.md` declares a valid explicit order, each declared
`depends-on:` dependency, each feature whose dependency data is unavailable, and
any provisional relationship stated in an idea body, which never changes
grouping. `kanban` prints current work as Mermaid, and `flowchart <slug>` prints
one defined package's task graph. Each record in the default form carries its
stage. `progress <slug>` prints one item's report, selected by its exact
frontmatter slug. `--tracked` is valid only on the default and `progress`
forms; it leaves defined stages unavailable and phases not exposed rather
than reading them from the Markdown mirror.
The `ship-plan` form takes a slug or an exact idea path and prints the target's
declared prerequisite plan, including run order, complete prerequisites to skip,
and refusal diagnostics.

### Repo layout: source vs built bundle

This repository keeps the product **core** in `src/` — the `dude` / `dude-<slug>`
agents, `dude-<slug>` skills (including the engine libraries and their tests),
and `dude.instructions.md`. `.github/` holds the **built dev bundle**: the core
synced from `src/` by `scripts/build-dev.mjs`, plus any optional packs installed
through Compose. The current pack selection is recorded in
`.dude/metadata/profile.md`. This lets the maintainer's own `@dude` work.
Consumers never see `src/`.

- `scripts/build-release.mjs` stages a test-free core bundle from `src/` plus
  only `.dude/metadata/{bundle-manifest.md,profile.md}` as seeded release
  metadata. It renders one `.github/agents/<stem>.agent.md` profile per core
  source and packages the canonical model configuration under the engine skill.
- `scripts/build-dev.mjs` syncs `src/` core into `.github/` (minus tests), while
  preserving `project`, `.dude/`, workflows, and installed packs. Its one
  metadata write is `.dude/metadata/development-base-release.md`: for the
  `main` development manifest it records the highest stable release tag merged
  into this checkout's current commit, from local Git history only. Missing
  Git, shallow history, or no reachable stable tag removes the record instead
  of guessing. The stable-tag release workflow refreshes this record
  automatically before release checks and again from the current default
  branch after publication.
- Both builds validate configuration and the complete core agent set before
  cleanup, staging, or writes.
- Run `scripts/build-dev.mjs` after editing `src/`; CI fails if `.github/` drifts
  out of sync with `src/`.

### Repository development workflow

Classify every changed path by ownership. If a change spans classes, follow the
workflow for each class.

| Class | Authoritative edit surface | Output and ownership rule |
|---|---|---|
| Core | `src/**` | `node scripts/build-dev.mjs` writes the generated, committed `.github/**` core projection. Do not hand-edit generated core. |
| Pack | `packs/<name>/**` | Use Compose to install or refresh here, or validate in a disposable root. Commit pack source only; do not promote it through the core build. |
| Project-local | `.github/skills/project/**`, `.github/skills/dude-local-*/**`, `.github/workflows/**`, and `.dude/**` when the applicable workflow grants ownership | Edit project-owned files directly. They are not generated core. |
| Docs-only | `README.md` and `docs/**` | Edit directly and run relevant documentation checks. Do not run `build-dev` unless `src/**` also changed. |

#### Core changes

1. Edit the authoritative files under `src/**`.
2. Run the focused tests for the changed behavior.
3. Project the current core source into the development bundle:

  ```bash
  node scripts/build-dev.mjs
  ```

  The build projects all current `src/**` edits together. It removes stale
  core outputs and writes the canonical generated core under `.github/`. It
  preserves installed packs, `dude-local-*` customizations,
  `.github/skills/project/**`, `.github/workflows/**`, and `.dude/**`.
4. Run the named non-mutating source/generated parity test:

  ```bash
  node --test \
    --test-name-pattern='checked-in dev core is a byte-identical non-mutating projection of authoritative source' \
    scripts/build-dev.test.mjs
  ```

  Agent outputs are projection-equivalent to their sources and the canonical
  configuration. Other generated core files remain byte-identical to source.

5. Reload or restart VS Code agent discovery when an agent, skill, or
  frontmatter change is not visible in the active session.
6. Name one affected behavior and exercise it through the generated `.github/`
  bundle. For a lint change, for example, name `workspace lint accepts this
  repository` and run `node .github/skills/dude-lint/lint.mjs .`.
7. Continue editing and repeat the useful parts of the loop. You may run less
  while iterating.

After `build-dev`, focused tests, parity, and one named behavior make a
trustworthy small preview. Target less than two minutes for the focused tests,
local build, and parity check; manual reload time and external behavior latency
are excluded. The preview is informational only. It creates no baseline,
digest, accepted line, persistent report, task-state transition, close decision,
or final-acceptance authority.

Every run includes all concurrent `src/**` edits in the checkout. When rare
work needs an isolated preview, manually create a clean checkout or Git
worktree, run the same loop there, and remove it afterward. This is optional
isolation with existing Git tooling, not a separate workflow or acceptance
mechanism.

For final acceptance, run fresh ordinary feature verification and independent
review, then rerun parity. Commit the authoritative `src/**` changes together
with their generated `.github/**` core projection.

Worked core example: after changing
`src/skills/dude-compose/compose.mjs`, run
`node --test src/skills/dude-compose/compose.test.mjs`, run
`node scripts/build-dev.mjs`, and run the parity command above. Name the
generated-bundle behavior `compose verifies the current pack catalog` and exercise it with
`node .github/skills/dude-compose/compose.mjs verify`. Reload VS Code if the
change also affects discovered skill or frontmatter content. Finish with fresh
feature verification, review, parity, and a commit containing source plus the
generated core output.

#### Pack changes

1. Edit `packs/<name>/**` and run that pack's focused tests.
2. Verify the complete pack catalog:

  ```bash
  node .github/skills/dude-compose/compose.mjs verify
  ```

   Compose validates each complete incoming pack agent set. Omitted `agents`
   means leaf; a present value is the sole composite declaration and contains a
   non-empty roster of unique stable stems.

3. For live validation, install or refresh the pack here through the normal
  Compose workflow. Any catalog pack can be used with explicit user intent;
  the current installed set is not an allowlist. A disposable core bundle is
  optional when you need isolated validation:

  ```bash
  node scripts/build-release.mjs --out <tmp> --tag v0.0.0
  node .github/skills/dude-compose/compose.mjs add <name> --root <tmp> --library "$PWD/packs" --no-fetch
  ```

  Replace `<name>` and `<tmp>` with the pack name and disposable root. Lint
  that root with `node .github/skills/dude-lint/lint.mjs <tmp>`, then exercise
  the changed behavior through the installed `.github/` artifacts. Reload or
  open a VS Code session rooted there when discovery changes require it. The
  temporary release build seeds core and metadata in `<tmp>`; it does not
  change the repository's `.github/` bundle or promote the pack into core. A
  pristine root may warn that `.dude/ideas` is missing; require zero lint
  failures.
4. If you created a disposable root, remove it after the check, including after
  an interrupted attempt. It is temporary validation output and has no
  acceptance authority.
5. Run fresh final checks and review, then commit `packs/<name>/**`
  source only. Do not run core `build-dev` to promote a pack.

An installed pack does not update when its source or model mapping changes.
Refresh it with `compose refresh <name>`, which re-projects the current source in
one all-or-restored transaction. It always follows that projection path and may
overwrite an installed edit. `remove` deletes only the pack's exact recorded safe
files, even if source or installed bytes changed. Put a persistent customization
under `dude-local-*`, not in an installed pack path. Caught failures restore the
prior files and profile; process termination or machine failure is outside that
guarantee. `remove`, `list`, and `status` do not load model configuration or the
renderer; `add`, `refresh`, and `verify` use the packaged engine copy.

Worked pack example: for a Beads workflow change, run
`node --test "packs/beads/**/*.test.mjs"`
and compose verification. For an isolated check, install and lint it in a
disposable root:

```bash
PACK_ROOT="$(mktemp -d)"
node scripts/build-release.mjs --out "$PACK_ROOT" --tag v0.0.0
node .github/skills/dude-compose/compose.mjs add beads --root "$PACK_ROOT" --library "$PWD/packs" --no-fetch
node .github/skills/dude-lint/lint.mjs "$PACK_ROOT"
node "$PACK_ROOT/.github/skills/dude-pack-beads-workflow/beads.mjs" --help
```

This names and exercises the behavior `the installed Beads helper prints its
mirror usage`. Reload that disposable session if needed, and run
`rm -rf "$PACK_ROOT"` when finished. Commit the `packs/beads/**` source after
fresh pack verification and review.

#### Project-local and docs-only changes

For project-local work, edit only the directly owned `.github/skills/project/**`,
`.github/skills/dude-local-*/**`, `.github/workflows/**`, or applicable
`.dude/**` paths. Run focused checks for the changed behavior, then run:

```bash
node .github/skills/dude-lint/lint.mjs .
git diff --check -- .github .dude
```

Reload VS Code when discovery or frontmatter changed. Do not run `build-dev`
unless the same change also edits core source; the core build preserves these
project-owned paths rather than generating them.

For docs-only work, edit `README.md` or `docs/**` directly and use the checks
that cover the changed text. This repository's usual narrow checks are:

```bash
node --test scripts/current-format-contract.test.mjs
git diff --check -- README.md docs
```

Docs-only work needs no development build. A mixed docs and core change follows
both workflows and receives fresh ordinary verification and review before
commit.

#### Canvas maintainer acceptance

Ordinary repository tests stay dependency-free. Missing optional browser or
scoped build prerequisites produce explicit skips. Prune dependency and output
directories when discovering tests, including after a scoped maintainer install:

```bash
find . -type d \( -name node_modules -o -name dist \) -prune -o -type f -name '*.test.mjs' -print0 | xargs -0 node --test
```

Required Canvas browser acceptance uses Node 22+ with its global WebSocket
client and an installed Edge, Chrome, or Chromium executable. This is a
maintenance harness requirement: production capture uses Node >=24 Chrome
DevTools Protocol (CDP) pipes in the host extension runtime, without a global
WebSocket requirement.

When setting up maintainer dependencies, run this scoped install from the
repository root. Consumers need neither this install nor a browser build:

```bash
npm ci --prefix scripts/dude-canvas-ui
```

Run all three browser/build suites and the real-provider source regressions:

```bash
export DUDE_CANVAS_BROWSER="/absolute/path/to/browser-executable"
DUDE_CANVAS_BROWSER_REQUIRED=1 node --test --test-concurrency=1 --test-reporter=tap \
  scripts/dude-canvas-ui/build.test.mjs \
  scripts/dude-canvas-ui/browser.test.mjs \
  scripts/dude-canvas-ui/t011-browser.test.mjs \
  src/extensions/dude/projection.test.mjs \
  src/extensions/dude/work-index.test.mjs \
  src/extensions/dude/needs-you.test.mjs \
  src/extensions/dude/review.test.mjs \
  src/extensions/dude/browser-process.test.mjs \
  src/extensions/dude/canvas-server.test.mjs
```

The command uses `--test-concurrency=1` so these heavy suites run serialized
instead of competing for the same machine resources. Run this named list rather
than sending them through recursive parallel discovery. `DUDE_CANVAS_BROWSER`
selects the exact test executable; omitting it uses the browser suites'
existing macOS Edge default. Invalid overrides and launch failures fail even in
optional mode, without fallback or download. Launches are headless with
isolated profiles. Required mode fails missing browser, global WebSocket, or
scoped dependency prerequisites, including build parity.

In PowerShell, set the same variables with `$env:`. On Windows, also put Git for
Windows first on `PATH`:

```powershell
$env:PATH = 'C:\Program Files\Git\cmd;C:\Program Files\Git\usr\bin;' + $env:PATH
$env:DUDE_CANVAS_BROWSER = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$env:DUDE_CANVAS_BROWSER_REQUIRED = '1'
```

On the recorded Windows 11 host, the Git that Copilot bundles came first on
`PATH`. Starting it took about 1.4 s, against about 0.17 s for Git for Windows,
and a small local clone with it took 3.8 to 4.1 s, close to the 5-second
deadline the catalog reader then had for every read. Under CPU load, reads of a
source timed out. That is one host's measurement. It explains the `PATH` order
and does not promise a failure-free Windows run.

Source, Compose, lint, and provider changes also run the next three commands,
each on its own and in the same environment. The importer files stay unchanged
by Canvas work, so run them as they are.

```bash
node --test --test-concurrency=1 \
  src/skills/dude-compose/compose.test.mjs \
  src/skills/dude-lint/lint.test.mjs \
  src/extensions/dude/needs-you.test.mjs \
  src/extensions/dude/canvas-server.test.mjs

node --test \
  src/skills/dude-bundle-import/import.test.mjs \
  src/skills/dude-bundle-import/lib/import-frontmatter.test.mjs \
  src/skills/dude-bundle-import/lib/directory-source.test.mjs \
  src/skills/dude-bundle-import/lib/directory-risk.test.mjs \
  src/skills/dude-bundle-import/lib/directory-import.test.mjs

node --test --test-concurrency=1 \
  scripts/build-dev.test.mjs scripts/current-format-contract.test.mjs
```

On the recorded Windows 11 host, the named nine-file run takes about 31 to 32
minutes and the first command above takes about 6 minutes. In a
`node:22-bookworm` Linux container, the first command takes about 3.4 minutes.

Check TAP for the named T010, T011, and T012 cases registered in these suites,
with a nonzero executed count, zero exit status, and no required browser skips.
A successful file wrapper or screenshots alone do not establish execution.

Browser coverage is split on Windows. There, `t011-browser.test.mjs` skips the
named case `T012 browser: published capture warnings are closed, accessible,
and retain save-only markup`, because its test-owned failing browser uses the
POSIX executable contract. Run that case under WSL or Docker with Linux
Chromium, from a copy of the checkout on the Linux filesystem that has its own
`npm ci --prefix scripts/dude-canvas-ui`. Never run it from the shared `/mnt/c`
checkout. Accept the Windows skip only for that named case.

Coverage includes 180, 360, 420, 580, 768, and 1440 CSS pixels (plus 200% zoom
and `forced-colors: active`) across `Clearline`, `Dude`, `Strata`, and GitHub
app themes (including contrast-deficient host fallback), the three-pane shell
and `<1080 px` single modal drawers, Workbench grouping (`Stage`, `Workstreams`,
`Domain & Kind`, `Lane & Authority`, `Epics`) and `List`/`Board`/`Map` views,
the five-tab work-item workspace with its four-column read-only Kanban board,
all six inline SVG visuals, direct lifecycle actions
(`POST /api/actions/lifecycle`), quiet 067 classification and shared stages, base
capture's five-priority disabling order, email-client `Inbox` (all six request
forms, `098` A2UI Inbox SDK, unread/read, filters, and History), searchable
read-only `Specialists`/`Skills`/`Memory` catalogs, and ordinary-chat refresh
with no waiter. `098` A2UI Inbox checks cover all four eligible classes, 15
supported controls, 13 client-side functions, live validation, offline
degradation and fallback, frozen `You sent` summaries, native
`permission`/`preview` boundaries, all eight theme/mode combinations plus
deficient-host contrast fallback, responsive reflow (`180x450` through
`1440x900` and `200%` zoom), and `forced-colors: active`. Review checks cover
keyboard operation, comment caret, root and nested scrolling, clipped-marker
recovery, native status announcements, contrast, source-aligned image fidelity,
and sealed history.
Feature `104` pack mini-app checks (`104 T002` and `104 T003` in
`browser.test.mjs`, plus `pack-apps.test.mjs`, `pack-app-bridge.test.mjs`,
`pack-app.test.mjs`, `profile.test.mjs`, and `compose.test.mjs`) cover the
installed-only collapsible `Apps` rail, the two-option `Installed` | `Available`
status switch defaulting to `Installed` (zero `All` option and zero toolbar
chips across 20+ apps and topics), live topic search and inspector `Topics`,
multi-row 2D roving-tabindex navigation without modal opens on `Available`
tiles, single-click `Available` install (`add-app`/`install`) with focus return,
non-overwriting `Install app`/`Remove app` across `Apps` and `Settings > Packs`,
optional mini-app opt-out on `Install <pack>` preserving `exclude_apps: true`
across plain `Refresh`, zero checkboxes on `Refresh`/`Remove`/non-app dialogs,
a test app's iframe sandbox plus the declarative Prose Polisher (`0` external
requests and `0` console errors, `.md`/`.markdown`/`.txt` drops and
`.docx`/binary/`>256 KiB` refusals preserving drafts, live 9-theme sync without
reload, `full`/`plain`/`tropes` passes, session guards with zero replay on
`uncertain`, stale-revision `Reload app`, distinct app-only versus full-pack
removal notices, Before/After line diff stacking below `768 px`, host-mediated
`copy` with clipboard-denied fallback, and non-destructive `download`), WCAG 2.2
AA contrast, `forced-colors: active`, `1440`/`768`/`420`/`360`/`200%` zoom, and
Round 7 Design Close structural and visual parity against
`.dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html`.
WCAG 2.2 AA target checks use 24-by-24 CSS pixels or a demonstrated equivalent
control path. Review engine handles use equivalent numeric/keyboard controls.

Test committed/published bytes before regeneration. Do not run `build-dev` or
regenerate UI assets first when checking drift. Two clean disposable builds must
match the committed UI (`app.css`, `app.js`, `pele.js`, `viewer.js`), static,
and legal (`app.js.LEGAL.txt`) bytes, with source/deployed equality. Preserve
all nine adopted Review static files, including the MIT `NOTICE.txt`. The Canvas
frontend builds owned shadcn/ui components on `@base-ui/react`, `lucide-react`,
and Tailwind CSS v4 (compiled to `/assets/app.css`) with zero Fluent UI,
Griffel, Tabster, or Keyborg dependencies. The enforced combined `app.js` +
`app.css` deterministic `gzip -9 -n` ceiling is 441,344 bytes (431 KiB); byte
comparison and complete license accounting matter more than a frozen raw size
or package count.

Once those checks are done and frontend source has changed, rebuild the UI
assets with `node scripts/dude-canvas-ui/build.mjs`, which writes `app.css`,
`app.js`, `app.js.LEGAL.txt`, `pele.js`, and `viewer.js` under
`src/extensions/dude/ui/assets/`.
`node scripts/build-dev.mjs` projects the already-built runtime into
`.github/extensions/dude/`; it does not re-bundle the frontend.

`DUDE_CANVAS_ARTIFACTS_DIR` is an optional evidence parent. Each browser case/run
creates a unique subdirectory there, or under the OS temporary directory.
Diagnostics identify retained screenshots and JSON observations, browser
version, and asset hashes. Failures retain available evidence. The suites remove
their profiles and input fixtures, not the caller's parent or earlier evidence;
remove retained artifacts when no longer needed.

These Node/browser suites use SDK-session stand-ins with real provider, HTTP,
filesystem, browser, and capture behavior. They do not establish installed CLI
or desktop-app behavior.

Settings coverage uses the same stand-ins. `browser.test.mjs` reads local and
configured-remote catalogs; the remote case clones a disposable `file://` Git
source, not a network host. Its Sources cases add, read, and remove saved
sources through the real provider and HTTP routes. They reach public GitHub
sources only through a loopback stand-in for GitHub's API and raw-file hosts
that serves local repositories, so no case needs a network. A development
checkout's Reload also reads the upstream its bundle manifest names, so the
About-harness cases serve their recorded upstream from an owned local Git
repository through a Git URL rewrite, the `084 Upstream packs:` cases serve
Bundle upstream from the GitHub stand-in, and the `t011-browser.test.mjs`
About journeys name their own workspace as it. The
`083 Pack actions:` cases in `browser.test.mjs` and `t011-browser.test.mjs`
drive Install, Remove, and Refresh through the pack action dialog, the real
HTTP route, the pack action child process, and Compose in disposable
workspaces. They cover a saved folder and the GitHub stand-in as third-party
sources. One click applies each preview, with no Inbox request or chat
message. These suites do not exercise a model-driven coordinator. The
installed-host driver below adds deterministic round trips. It installs a local
pack, and a pack from an added local folder, through the pack action dialog
with one Install click. It runs two local imports through the installed
selected-Dude owner, exact permission, the importer, result acknowledgment, and
authoritative provider reread. It also reads a core-only install's default
catalog from public GitHub. The recorded Windows runs below predate the pack
action dialog, and macOS behavior of the current driver is unverified.

Appearance coverage is in the `085 App theme:` cases of
`canvas-server.test.mjs`, `review.test.mjs`, `browser.test.mjs`, and
`t011-browser.test.mjs`. They cover the saved choice and the page that carries
it, Settings > Appearance with its failures, following and its contrast and
type, and Review under both appearances. They supply the app's theme the way
the approved 085 mock does: documented variables inline on `html`, with
`data-theme-source` and `data-theme-tone`. The dark and light fixtures are the
observed app theme; the low-contrast and larger-text fixtures are constructed
and named as such. Serving `/` reads the saved choice, so every suite that
serves Canvas, and the installed-host driver, sets `COPILOT_HOME` to its own
`.dude-canvas-test-085-*` folder at the repository root and removes it at the
end. No run reads or writes your own choice. On Windows, the installed-host
driver also gives each host its own `HOME`, so the fallback without
`COPILOT_HOME` stays owned too. None of these runs shows the desktop app's own
injection timing, a same-tone change delivered by the app, or fonts installed
only with the app.

Canvas update server coverage is in the `072 Canvas update:` cases of
`canvas-server.test.mjs`, which also cover the update-check choice beside the
`085 App theme:` preference cases. They build ordinary tagged local upstreams
from the current source with the release builder, under the OS temporary
directory, and drive disposable consumers through the real update routes, the
update controller, its child process, and the engine's preparation and
application, with no network: a notice through one OK to the next session,
Cancel and Canvas closure, a file changed after the preview, a restored and an
unconfirmed outcome, and the old server's inert page. Each case owns its
temporary directory and, where it reads one, its preference home. They need
Git; on Windows, run them with Git for Windows first on `PATH`, as above. They
use SDK-session stand-ins, not the installed CLI, so an installed extension
replacing its own deployed files is left to installed-host acceptance.

The macOS app shows mockups in WebKit, and Send captures them in a Chromium
browser. The two engines lay out a page slightly differently, so Review can
refuse a mockup that nobody changed. The browser suites above use a Chromium
browser on both sides and cannot find these differences. Run this script
yourself, on a Mac with the Xcode command line tools and Edge, Chrome, or
Chromium, after a change to Review, and before you show someone a new mockup in
Canvas Review:

```bash
node scripts/dude-canvas-ui/send-from-webkit.mjs 1200x800 1440x900 path/to/mockup.html
```

For each window size and mockup, it opens the first screen in WebKit, marks it
with one box, and sends it to a waiting request through this repository's Canvas
server and Review code. It prints `sent` once the requester has the report and
the image, or else the message that a reviewer would read.

It does not run Review's editor (`engine.mjs` and `bridge.mjs`), only builds the
record that the editor would save. It leaves out the app's own panels, later
screens, hover, focus, and the dark theme. It misses files that a script or a
style sheet loads, so it may refuse a mockup that the app can send.

##### Installed Copilot host

Invoke `scripts/dude-canvas-ui/t012-installed-host.mjs` explicitly; recursive
`*.test.mjs` discovery does not run it. Use an existing CLI, runtime, desktop app
SDK, and browser. The SDK directory must contain `index.js`, `extension.js`, and
`types.d.ts`, and must supply the real tool-invocation cancellation signal.

CI does not run this script. Run it whenever a change touches Canvas screens or
their routes, not only after updating its checksums.

On macOS, for example:

```bash
DUDE_COPILOT_CLI="$(command -v copilot)" \
DUDE_COPILOT_RUNTIME="/absolute/path/to/installed/copilot/index.js" \
DUDE_COPILOT_SDK="/Applications/GitHub Copilot.app/Contents/Resources/copilot-sdk" \
DUDE_CANVAS_BROWSER="/absolute/path/to/browser-executable" \
DUDE_CANVAS_ARTIFACTS_DIR="/absolute/path/to/acceptance-artifacts" \
  node scripts/dude-canvas-ui/t012-installed-host.mjs
```

If your Mac has no `copilot` command, the runtime package's `index.js`
(`$HOME/Library/Caches/copilot/pkg/darwin-arm64/<version>/index.js`) works for
both `DUDE_COPILOT_CLI` and `DUDE_COPILOT_RUNTIME`; the desktop app's own
`copilot-runtime` does not.

On Windows, from the repository root in PowerShell, with paths for the local
install:

```powershell
$env:DUDE_COPILOT_SDK = "$env:LOCALAPPDATA\Programs\GitHub Copilot\copilot-sdk"
$env:DUDE_COPILOT_CLI = "$env:LOCALAPPDATA\github-copilot-sdk\cli\<version>\copilot.exe"
$env:COPILOT_CLI_RESOLVED_DIST_DIR = "$env:LOCALAPPDATA\copilot\pkg\win32-x64\<version>"
$env:DUDE_COPILOT_RUNTIME = Join-Path $env:COPILOT_CLI_RESOLVED_DIST_DIR 'index.js'
$env:DUDE_CANVAS_BROWSER = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$env:DUDE_CANVAS_ARTIFACTS_DIR = Join-Path $env:TEMP "dude-t012-$PID"
node scripts/dude-canvas-ui/t012-installed-host.mjs
```

`DUDE_COPILOT_SDK` names the directory that contains the installed SDK's
`index.js`. `DUDE_COPILOT_RUNTIME` names the runtime `index.js`; otherwise the
driver uses `index.js` in `COPILOT_CLI_RESOLVED_DIST_DIR`. On macOS, unset
overrides keep the recorded defaults: the SDK at
`/Applications/GitHub Copilot.app/Contents/Resources/copilot-sdk`, the CLI at
`/opt/homebrew/bin/copilot`, the cached `darwin-arm64` runtime, and macOS
Edge. On every other platform, the CLI, runtime, and browser must be named;
the desktop app SDK selection is described below. On Windows, the CLI must be the
`copilot.exe` launcher, not a `.cmd` or `.bat` shim. Windows sessions run in
that launcher, as the installed app runs its CLI, so the CLI starts the Dude
extension with the launcher's single executable rather than Node. The driver
sets the launcher's `COPILOT_CLI_DIST_DIR` to the directory that contains the
runtime `index.js`, so the launcher loads that runtime package instead of
extracting another copy into each isolated profile. macOS sessions still run
the runtime `index.js` under Node. The driver does not install Copilot, an SDK,
or a browser. Its evidence parent is `DUDE_CANVAS_ARTIFACTS_DIR` when set and
`dude-canvas-t012-installed-host` under the OS temporary directory otherwise. It
receives a unique `installed-host-*` directory with a manifest.

Use a short, uniquely owned temporary root. Its ancestors must not contain an
unrelated `.beads` database: task projection respects that authority boundary
and refuses to infer Lightweight status through it. If the normal Windows
`TEMP` is below such a directory, set `TEMP`, `TMP`, and
`DUDE_CANVAS_ARTIFACTS_DIR` to one other short owned temporary root for this
command. After reading the manifest, confirm that every owned host and browser
process stopped before removing that exact root. A complete Windows pass with
CLI `1.0.94-3` took about 7 minutes, about one of them in the stall probe
below, and used about 550 MB of scratch space under that root.

For comparison, these Windows paths were used by the observed `1.0.84-5`
installation. Set them to the versions and locations actually installed on
your machine:

```powershell
$env:DUDE_COPILOT_CLI = "$env:LOCALAPPDATA\github-copilot-sdk\cli\1.0.84-5\copilot.exe"
$env:DUDE_COPILOT_RUNTIME = "$env:LOCALAPPDATA\copilot\pkg\win32-x64\1.0.84-5\index.js"
$env:DUDE_COPILOT_SDK = "$env:LOCALAPPDATA\Programs\GitHub Copilot\copilot-sdk"
$env:DUDE_CANVAS_BROWSER = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
$env:DUDE_CANVAS_ARTIFACTS_DIR = Join-Path ([System.IO.Path]::GetTempPath()) ("dude-canvas-installed-" + [guid]::NewGuid())
node scripts/dude-canvas-ui/t012-installed-host.mjs
```

`DUDE_COPILOT_SDK` is a maintainer override for one existing SDK directory, not a
loader search path. Without it, the driver selects the desktop app SDK at
`%LOCALAPPDATA%\Programs\GitHub Copilot\copilot-sdk` on Windows or the app-bundle
path above on macOS. Other platforms require the override. It never falls back
to the SDK beside the CLI runtime: the observed CLI-adjacent `1.0.84-5` SDK
omits `ToolInvocation.signal` and is incompatible with the provider's
cancellation requirement. The installed Windows app SDK supplies that signal;
the driver neither fabricates it nor weakens the production guard.

The driver installs the current release into owned blank Git/non-Git fixtures.
To reuse a previously verified current release, set `DUDE_CANVAS_RELEASE_DIR` to
its directory. The driver checks its runtime bytes against source before copying
it, and when opening each session checks the raw agent profiles against the
ones the current source renders for a release. Verify the
complete release manifest before reuse; the driver does not rebuild the UI,
project generated files over your checkout, install dependencies, or repair an
old release. Each invocation retains a unique `installed-host-*` directory,
including a failed manifest when acceptance fails. The manifest records selected
CLI/runtime/SDK/browser paths and SHA-256 identities, SDK selection, capabilities,
process ancestry, actual owner results, screenshots, and cleanup.

The selected runtime starts over SDK stdio and discovers/forks the shipped Dude
extension. An owned Edge process renders its returned Canvas URL over CDP.
The raw file-discovered project Dude and Spec Lead profiles remain unchanged:
Dude stays selected, with no `customAgents`, profile augmentation, or
deselection. Dude's tools include one `dude_needs_you` grant; Spec Lead retains
`read`/`edit`/`search`. Windows child home, configuration, and temporary paths are
isolated under the run: each host gets its own `HOME`, `USERPROFILE`, `APPDATA`,
`LOCALAPPDATA`, and `TEMP`/`TMP`. Required Windows shell/OS variables are
retained, and process checks use CIM in place of `ps`.

The Review fixture also carries a revision-pinned task snapshot in its
disposable release root, read from the current source on each run. It projects
only the five canonical 062 task glyphs to planned while preserving their
complete bodies, copies current 052 task bytes unchanged for real Done cases
and archived-task exclusion, and labels separate dependency/blocker rows as
controlled test data. The driver records source and fixture revisions and the
time it read the source (`sourceAcquisition`), which must fall after the run
started. The fixed date in the controlled fixture's log is fixture content, not
a capture time. The driver verifies that work-index inventory contains no
unselected full bodies, and rechecks both fixture task bytes and live source
bytes after the run. It does not change repository task state.

That installed walkthrough uses the single finder to open 062, inspect and
keyboard-scroll full task detail, filter rows without changing phase totals,
exercise dependency waiting versus an explicit blocker, inspect 052 Done work,
and withhold detail on a mismatched source identity before a clean refresh. It
then enters the independently scoped A/B/C response and Review sequence while
062 remains the browsing selection, and returns to the same task detail and
unfiled draft. Evidence includes pointer and keyboard input, the 224 px
collapsible rail docked at 1440 px, the single Navigation modal drawer below
1080 px with Escape returning focus, 360/768/1440/1920 light/dark screenshots,
accessibility trees, geometry, target size, computed contrast, 200% page scale,
installed owner acknowledgments, and the existing report/PNG and failure
controls. These checks still render the host-returned URL in owned Edge; they
do not establish desktop-panel embedding.

At each of those widths and themes, and at 200% page scale, the driver reads
the selected task with the keyboard: Tab to its row, Enter, Tab into the dock's
scrollable instruction where there is one, then arrow keys from the unit's
first line to its last. At page scale a line is wider than the visible area, so
ArrowRight pans and a second pass reads the rest of each line. Every rendered
line of the unit is measured against each clipping container and the visual
viewport, and its visible text is hit-tested; the run fails unless every line
was readable at some recorded position. The unit does not have to fit on screen
at once. Captures show its first line, first Acceptance sentence, and final
sentence, and a `*.visibility.json` record beside each audit keeps the key
sequence, scroll and pan positions, focus, and clipping measurements.

A credential-free local deterministic model chooses actual offered `task`,
`skill`, `create`, `view`, `edit`, shell, and `dude_needs_you` tools.
It uses PowerShell quoting and its call operator through `powershell` on Windows,
or `bash` on Unix, for the exact publisher command,
with the permission bound to that command and call ID. Spec Lead stages the
blank draft; Dude runs the shipped publisher, rereads the canonical file, and
acknowledges. On the observed Windows installation, `create` writes CRLF.
The driver compares complete staged and canonical bytes while preserving the
original LF Canvas receipt separately; it does not claim LF file preservation.

The integrated walkthrough uses 62 isolated inventory records and 50 packages,
including a source-backed 062 copy with five planned tasks, all 13 genuine
canonical Done units from 052, and a labelled controlled-state fixture. It
checks Find work, Workbench, and the Work item view, full inert instructions,
task filtering and phase totals, dependencies versus blockers, unexposed
results, Clear, the 224 px collapsible rail and the single modal drawers below
1080 px with their focus, and failed-read recovery. Light/dark screenshots,
accessibility trees, geometry, and computed contrast accompany the
observations. A request and its retained Review frame/markup/caret stay bound
to 062 while browsing 052; the unsent `New work` draft stays separate. Only
fixture setup adjusts task examples, never real repository tasks.

Two actual report/PNG replies reach original waiters A/B. Dude delegates B/C
revisions through Spec Lead's normal `view`/`edit`/`view` tools, acknowledges the
reread revisions, and issues fresh requests before separate explicit approval
of current C. Only actual owner tools make post-seed canonical writes. Fixture
responses are automation evidence, not approval of repository work.

The pack case seeds one inert local catalog pack in its disposable release
fixture. Settings installs it through the pack action dialog: the installed
extension runs the installed Compose preview and then the install in a child
process, after one click, with no agent turn, Inbox request, or chat
message. The driver checks the preview, the success view, Installed after the
automatic reread, and the recorded profile. The model takes no part in the
install. The pack, import, and source fixtures each seed a local catalog, so a
Reload there also reads the upstream that the bundle manifest names. Each names
its own workspace as that upstream, so their explicit reads stay local.

On Windows, every host also checks that the extension process and its parent
run the configured launcher. Before Settings drives the pack case, the driver
reads two pack routes from the installed extension on every platform, each
within 15 seconds. A plain `GET /api/packs` must return status 200 with the
catalog not read, no pack list, and every source row `Not read` with no count:
it reads installed state and the saved sources and acquires no catalog.
`GET /api/packs?discover=1` must return status 200 with a current local catalog
that contains the fixture pack. The manifest records both elapsed times. That
bound exceeds the reader's 5-second deadline plus its stop window, so a hung
read fails the run instead of stalling it.

Two bounded real-host probes run only on Windows. Each starts the launcher
through the CLI's own extension launch contract (the
`preloads/extension_bootstrap.mjs` argument, `COPILOT_EXTENSION_PARENT_PID`
naming the driver, and `EXTENSION_PATH` naming the probe), then times one read
by the installed reader in that runtime. The installed reader starts a separate
catalog helper process for each catalog read. The reader probe reads the same
fixture, records the runtime's `execPath` and Node version, and is the real-host
check of that helper's launch.

The stall probe points a disposable release's catalog source at a local
`git://` peer that never answers. Git must reach the peer, and the read must end
with `catalog_timeout` between 55 and 57.5 seconds, leaving no open connection
and no `dude-canvas-packs-*` temporary root: another host's clone gets 55
seconds from its reader's admission, and confirming the stop can take up to 2
seconds more. Those checks show that the deadline stopped the helper's process
tree, including the Git process that held the connection. None of these pack
reads has run on macOS or in the embedded desktop panel.

The catalog helper depends on the CLI's `extension_bootstrap.mjs` launch
contract (the bootstrap's basename in `process.argv`, plus `EXTENSION_PATH` and
`COPILOT_EXTENSION_PARENT_PID`), so re-run this driver, including its real-host
probes, whenever the Copilot CLI version changes. A changed contract shows up in
Settings as an ordinary `Catalog: unavailable`.

Before its other cases, the driver checks default-source discovery in its own
core-only release fixture, whose default catalog is therefore the public GitHub
upstream that the bundle manifest names, at `latest`. Its fixture and host use
short owned folders under the OS temporary directory, outside the evidence
folder, and a pass removes them. A plain `GET /api/packs` must report the
catalog not read and start no catalog reader. One `GET /api/packs?discover=1`,
the request Reload packs sends, must then return a current catalog within the
60-second acquisition window. A watch on the host's temporary folder must see
one reader acquire only `pack.md` files, with no clone, and then remove its
folder. The expected catalog comes from outside the product:
`git ls-remote --tags` names the highest stable `vX.Y.Z` tag and its commit
before and after the Reload, and `git ls-tree` lists the packs at that commit
in this checkout. If the commit is not local, fetch the tag first. The
manifest's `defaultSourceCase` and the summary line record the tag, commit,
packs, and elapsed time, and the manifest also records the GitHub API
allowance and cleanup.

This is the driver's only network case. It spends one discovery, about 6 of
the 60 anonymous GitHub API requests that each address gets per hour, so check
`https://api.github.com/rate_limit`, which spends none, before another run from
the same address. A missing installed artifact, an unreachable network or
GitHub, or a spent allowance ends the run as `BLOCKED` with a non-zero exit,
never as a pass.

The driver starts every host from a fresh release, so each loads the current
backend. To check by hand in a workspace whose Dude extension is already
running, replace the backend modules, then restart the extension as described
in [Reloading the development canvas](#reloading-the-development-canvas) before
you choose Reload packs. A running extension keeps the modules it loaded;
neither Reload packs nor a Canvas reload loads new ones.

Two further disposable workspaces drive Settings. The first drives Add/import.
The shipped route hands one local skill file and one local directory (an agent
with `.support/` companions, and a skill with its companion) to the installed
Dude. Its scripted owner loads `dude-bundle-import`, previews each source with
the unchanged importer, publishes the literal permission, rechecks the reviewed
basis, applies once, verifies, and acknowledges the separate import result. The
browser only requests and consents, and the test writes nothing after seeding.
Show in Installed then follows each Applied result without a Reload.

The second drives Sources. The browser adds a local folder of packs, with
`<name>/pack.md` directly inside it, through Settings > Packs > Sources and
observes the validated pack count and the save. It then uses Show packs in
Available, selects the source-qualified pack, and installs it through the pack action
dialog. The preview shows the `Third-party source` warning with that folder and
"no commit", and one click installs the pack from exactly that folder. The test
saves and installs nothing itself after seeding, and it contacts no network
source. The driver then observes what
landed: the saved sources file, the recorded profile source, the installed
bytes, the removal of both same-named Available rows after the install, the
source facts, and the refusal to remove the source while the installed pack uses
it (`409`, `source_in_use`). In the pack, import, and source cases, entering
Settings acquires no catalog, and only an explicit read does: a Reload, or the
one read that follows a source save.

This case adds a local folder only. The provider and browser suites cover
added public GitHub sources through their loopback stand-in; the installed host
reads public GitHub only in the default-source case above.
Every fixture also compares the installed runtime modules, including the project
reader (`lib/project-artifacts.mjs`), the pack reader, the pack action child
(`lib/pack-action.mjs`), and the provider, and the
installed saved-sources parser, Compose with its remote acquisition and GitHub
transport modules, lint, upgrade, and import skill files
with `src/` byte for byte. It checks that a fresh install holds no
`.dude/metadata/pack-sources.md`.

The recorded 2026-09-08 run used Darwin arm64, Node 26.8.1, CLI 1.0.83-5
(protocol 3), and Edge 133.0.3065.69. It predates the pack case and the Windows
port. It is not evidence that the new round trip executed, and macOS behavior
of the current driver is unverified.

The 2026-09-20 installed run passed on Windows x64, Node 24.21.0, CLI/runtime
`1.0.84-5` (protocol 3), the existing desktop app SDK, and Edge 154.0.4258.24.
It is not a fresh macOS rerun of this walkthrough.

An earlier 2026-09-23 Windows run passed the blank, pack, Review, and control
cases, but it hosted the CLI runtime and its extensions in Node (`node.exe`),
not in `copilot.exe`. It therefore missed the installed-host defect in which
Settings reported the catalog reader as unavailable. The recorded
launcher-hosted 2026-09-23 run used Windows (win32 x64), Node 24.21.0 for the
driver, and CLI 1.0.87-0 hosted by `copilot.exe`, whose extension runtime
reported Node v24.20.0. It also used the installed Copilot app's SDK and Edge
154.0.4258.32. Every host ran the extension in the launcher. The installed
extension's pack read and the reader probe both reported a current catalog,
and the stall probe and the blank, pack, Review, and control cases passed.
The pack case reached Applied after the provider's authoritative reread.
Scripting dictionary evidence is Darwin-only: `/usr/bin/sdef` and app-bundle
probing run only there. On other platforms, the manifest records an explicit
not-applicable diagnostic in place of that evidence.

The recorded 2026-09-28 T005 run used the same driver and extension Node
versions, CLI 1.0.87-0 hosted by `copilot.exe`, and Edge 155.0.4283.18. It
passed both blank captures, the Pack/Settings/About round trip, the full
installed task walkthrough, two report/PNG Review rounds, current-revision
approval, and the existing negative controls. The task walkthrough exercised
five planned 062 units, 13 source-current 052 Done units with archived T004
excluded, controlled dependency and blocker distinctions, mismatched-source
withholding and recovery, the 48/208 rail, 260px narrow overlay, and context
return after cross-scoped Review. Eleven screenshot/AX/geometry/contrast audits
covered 360, 719/720, 768, 1440, and 1920 CSS pixels, both themes, and 200%
page scale; the lowest sampled applicable text contrast was 5.384:1. Those task
audits measured size and contrast, not whether the selected instruction could
be read: at 360 and 768 CSS pixels and at 200% page scale the selected task
detail stayed below the visible area, and no capture showed its Acceptance
text. That run's manifest also labeled the task snapshot with the fixed fixture
date `2026-09-28T16:17:39Z` rather than the time the source was read. The
manifest rechecked approved-design and live task-source hashes, every fixture
task revision, and owned process cleanup. As in earlier runs, SDK
`ui.canvases: false` means this is installed-host URL evidence, not embedded
desktop-panel evidence.

The recorded 2026-10-04 run for the source and import work repeated the driver
three times on one set of bytes, and each pass ended `PASS` after 171 to 177
seconds. It used Windows 11 (win32 x64), Node 24.21.0 for the driver, CLI 1.0.91
hosted by `copilot.exe`, whose extension runtime reported Node v24.20.0, the
installed Copilot app's SDK, and Edge 155.0.4283.33, with Git for Windows first
on `PATH`. Each pass completed both blank captures, the pack round trip, the two
imports with Show in Installed, the source round trip, the task walkthrough, two
Review submissions, and the installed controls. The plain pack read reported no
catalog and the discovery read a current one. The source round trip reached
Applied, and the refusal to remove its source named the installed pack.

These runs establish normal installed tool execution and Spec Lead delegation
with scripted model choices, not unscripted remote-model reasoning. In each, the
SDK reported `ui.canvases: false`, and Edge rendered the returned URL
separately. Desktop panel chrome, embedding/sizing, theme/focus, Settings
presentation in the embedded panel (including Add/import, Show in Installed,
and Sources), whether the host loads an imported agent or skill or an installed
pack without a new session, and reload/Review-entry behavior still require
host-only smoke after automatable coverage. This evidence does not verify other
operating systems or browser versions.
Device-scale-factor 2 coverage is not native desktop zoom.

In each recorded run, the installed failure control received a matching
`user.message` receipt before transport failure. It stayed awaiting
acknowledgment without duplicate submission. Pre-receipt uncertainty could not
be induced in any run; the provider/browser negative controls cover that
case, not a fresh installed occurrence.

The recorded source and import runs are Windows only. macOS behavior of the
current driver is unverified. No CI job runs this driver, which needs an
installed Copilot CLI. A Linux container without a browser, such as the
`node:22-bookworm` image used for the recorded Linux runs, runs only the checks
that need no browser. The `canvas-browser` job described under
[Releases and CI](#releases-and-ci) is the Linux path for the browser suites,
and no Linux run of those suites is recorded for the source and import work.

Passing this driver does not waive other required suites or fixture
prerequisites. In particular, selecting the app SDK does not resolve missing
symlink privileges, POSIX-only cases, or tracked-process fixture failures.
Record those limits separately; do not call required skips coverage or ask for
human smoke to replace failing automation.

### Releases and CI

`.github/workflows/ci.yml` runs on PRs and pushes to `main` (Node 24), canceling
superseded PR runs automatically. Its `validate` job checks dev-bundle drift,
lints the bundle, verifies pack sources, and builds and lints the product. It
also runs the model-mapping falsifier on its own because it compares the full
checkout before and after the test. The `unit-tests` matrix shards the other
discovered `*.test.mjs` files across four parallel runners (partitioning the
four largest suites internally via `DUDE_TEST_SHARD`).

The separate `canvas-browser` matrix runs six shards on Ubuntu 24.04 with
Node 24 and the runner-installed
`google-chrome`, resolved with `command -v`, checked for executability, and
reported with `--version`. Missing Chrome fails the job. Only this job installs
scoped dependencies. It runs the required build and browser files serially
within each shard so they do not compete for the same runner:
`build.test.mjs`, `browser.test.mjs`, and `t011-browser.test.mjs` under
`scripts/dude-canvas-ui/`. Each shard uploads its retained evidence from its
runner-temp output parent even after failure. The dependency-free jobs keep
their optional skips.

Release Manager uses PR-first delivery for source changes, including core-bundle
projects without package-version write-back. After an authorized commit and
topic-branch push, it reuses or creates a PR into the requested or repository-default
base and reports its actual URL. A branch push or published tag does not prove
that the base contains those changes. Preflight-only work must report pending
PR and base-integration steps.

Native GitHub approval requires an eligible reviewer other than the PR author;
an independent agent verdict is reported separately. Merge needs authorization
and the applicable checks/review gates. For an authorized stable release, verify
the resulting integrated commit, including squash/rebase merges, before tagging.
Opening or approving a PR does not authorize merge or publication. PR-only or
`no release` requests stop before tagging/publication. These are agent procedures;
the tag workflow below does not enforce base-branch ancestry.

`.github/workflows/release.yml` runs on a `v*` tag: it gates on the
bundle checks, builds the core bundle with `scripts/build-release.mjs`, and
publishes a `dude-bundle-<tag>.zip` to a GitHub Release. Unzip it at a repo root
to drop `.github/` engine files and seeded `.dude/metadata/` into place. An
exact stable `vX.Y.Z` event first runs `scripts/release-base-sync.mjs prepare`
in the full-history tag checkout. That command uses `build-dev` to refresh the
generated development-base record for validation and refuses any other input
or output drift. It does not stamp the record from the event text.

After successful publication of a stable release, the serialized **Sync
development base release** job checks out the latest repository-default branch
with full history and tags. The same tested helper fetches that branch again,
fast-forwards to the fetched head, and runs the existing builder. The builder
selects the highest stable tag reachable from that default-branch commit.
The helper starts that builder in a new Node process, so the builder and every
module it loads come from the fetched commit.
Prerelease and other nonstable `v*` events do not run write-back. A backfilled
older tag cannot lower the record, and a tag outside default-branch ancestry
cannot label that branch. If the generated bytes changed, the job commits only
`.dude/metadata/development-base-release.md` and makes a normal, non-force
push. Current bytes produce no commit or push. Maintainers do not need a
post-tag rebuild or metadata commit.

Only the sync job is serialized; each tag's release job still publishes on its
own. A waiting sync can be replaced by a later-queued sync, regardless of tag
version or publication order. Each replacement recomputes the record from the
latest default branch and tags. A sync that has started is never canceled.

This one-file generated-metadata write-back is part of stable release
automation. It does not replace Release Manager's PR-first delivery of source
changes. Ordinary CI remains read-only and retains its dev-bundle drift gate;
it does not create a branch, commit, push, or pull request.

Verify a stable release by requiring its release job to succeed. Its sync job
must succeed too, unless GitHub canceled that sync while it was still waiting;
in that case, verify a successful replacement sync and the resulting
default-branch record against that branch's highest reachable stable tag.
If the sync created an automation commit, inspect it with
`git show --name-only --format=fuller <commit>`. Its file list must contain
only `.dude/metadata/development-base-release.md`. If repository permissions
or later branch protection reject the push, the sync job fails visibly after
publication. It does not force-push, retry onto a stale base, weaken branch
rules, or hide the error. Resolve the policy or move the write-back to a
reviewed path before a later authorized release. Repository tests exercise
this path against local bare remotes; they do not publish a live GitHub Release
or perform a live GitHub push.

### Upgrading the bundle

Use the `dude-bundle-upgrade` skill to update the installed Dude engine from
its source repo. The skill reads the sole manifest at
`.dude/metadata/bundle-manifest.md`. Each `@dude upgrade` prepares one exact
update first: the engine resolves the recorded channel to one release commit,
fetches only that commit's deployment files with Git into an OS temp
directory, and lets that release's own engine build every changed byte in a
staging copy. The report lists the actual added, replaced, and removed files,
grouped into core, metadata, and each affected pack. Nothing in the project
changes until you reply `confirm upgrade`.

Start with a preview or the upgrade itself:

```text
@dude upgrade --dry-run
# or
@dude upgrade
```

The dry run keeps and writes nothing. Plain `@dude upgrade` keeps the prepared
result and waits for the literal `confirm upgrade` token; any other reply
discards it. The confirmed update is written in place as one all-or-restored
batch and stays uncommitted on the current branch: Dude does not switch
branches, stage, commit, tag, push, or merge, and does not need a clean working
tree. Review it with `git status` and `git diff`, commit it, and start a new
session so the updated agents, skills, and Canvas load. Git cannot recover
pre-existing uncommitted edits that the update overwrites, so commit or copy
customizations of touched files first. Before committing,
`git restore -- <path>` returns a modified or deleted tracked file to its
staged version, which is its committed version unless you staged a change to
it (`git restore --source=HEAD -- <path>` takes the committed version), and a
file the update added is untracked, so delete it
(for example with `git clean -f -- <path>`); after committing, revert the
commit.

Useful variants:

```text
@dude upgrade --ref v1.4.0
@dude upgrade --source https://github.com/<owner>/<repo>
@dude upgrade --all
@dude upgrade --all --dry-run
@dude upgrade --all --packs-path <path>
```

`@dude upgrade --all` adds the out-of-the-box packs to the same preview and the
same single confirmation: installed packs whose recorded source is the bundle
upstream, refreshed by the target release's Compose from that source at the
exact target commit. Packs added from a custom location, even from the
upstream's own repository, and packs from another repository or from the
project's own catalog are left alone. The upstream is read at the catalog
folder that the project's `packs_path` names (`packs` when absent);
`--packs-path <path>`, accepted only with `--all`, reads another folder for
that update and is never saved. Only packs whose files change appear; an
unchanged pack keeps its record. If an included pack cannot be prepared, the
combined preview is refused and plain `@dude upgrade` prepares the core alone.
`--all` needs the source as a Git address, such as an HTTPS or `file:` URL; it
is refused with a local folder path, which Compose would read as its working
tree instead of the exact target commit.

Core-owned candidates are exactly:

- canonical default agents at `.github/agents/dude.agent.md` and
  `.github/agents/dude-<slug>.agent.md`, excluding `dude-local-*` and
  `dude-pack-*`;
- canonical core skill directories at `.github/skills/dude-<slug>/**`,
  excluding `dude-local-*`, `dude-pack-*`, and
  `.github/skills/project/**`;
- `.github/instructions/dude.instructions.md`; and
- the exact deployed runtime tree `.github/extensions/dude/**`.

The core update may add, replace, or remove files only in those categories.
`.github/extensions/dude/**` is the only core-owned extension tree. Siblings,
near matches, and every other extension tree—including
`.github/extensions/dude-preview/**` and
`.github/extensions/dude-local/**`—are project-owned and preserved.
`src/extensions/dude/**` is also project-owned source content, not a deployed
core target.

The core update preserves project ideas, specs, memory, execution state,
installed `dude-pack-*` artifacts, `.github/skills/project/`, `dude-local-*`
and unreserved custom agents and skills, `.github/copilot-instructions.md`,
Beads, product source, root files, and repository docs. With `--all`, the same
confirmed result may also update the profile records and recorded artifacts of
the changed out-of-the-box packs. The canonical manifest is required locally
and in the target release; only that path is accepted.

The existing recursive ownership of `.github/skills/dude-engine/**` includes
the packaged model configuration and loader, so an installed pre-feature
upgrader can bootstrap the current engine without a migration rule.

Before writing, apply rechecks every touched file, the installation records,
the branch, and the prepared bytes; any change since the preview writes
nothing and needs a fresh `@dude upgrade`. A prepared result is identified by
an ID that includes a digest of its description and its retained release
files, checked before any retained code runs, and it is invalidated before
anything is written, so it applies at most once even when its temporary folder
cannot be removed; such a folder is named in the output. It runs the target
release's bundle check before the batch and again inside its rollback
boundary. Existing check
failures stay listed and do not block the update; a new failure, or a check
that cannot run, restores every touched file. Each result reports Nothing
changed, Files restored, or Restoration unconfirmed with the paths to inspect,
and Dude never repeats an update on its own. A target release without the
staged-upgrade contract is refused rather than applied another way.

A historical install whose older engine predates staged upgrades, or cannot see
a newly introduced core category, may require two explicit `@dude upgrade`
invocations. Complete the first invocation with its own preview and
confirmation, then invoke `@dude upgrade` again, review its fresh preview, and
provide a fresh `confirm upgrade`. There is no hidden follow-up or automatic
second apply.

An install on v1.12.0 or older cannot directly take a release that records
`packs_path`: its engine refuses that field when it checks the release's
bundle manifest. Update it with `@dude upgrade --ref v1.14.0`, then, in a new
session, `@dude upgrade --ref latest`, each with its own preview and
`confirm upgrade`. Once such a release exists, `--ref latest` selects it; see
[Upgrading from v1.12.0 or older](upgrading.md#upgrading-from-v1120-or-older).

A `main` refresh also records the selected bundle's base release when that
target records `installed_ref: main` and a base release record for the same
`source_repo`; the local record names your manifest's selected source, so a
`--source` override stays associated with it. Any other target ref, or an
upstream bundle without a usable record, removes an earlier local record
rather than keeping a base that no longer applies. A record change appears in
the normal preview, even with no other file change, and applies only after
`confirm upgrade`; a failed application restores the earlier record or its
absence. The upgrade never reads your project's history or looks up releases
to find a base. An installed engine older than this record does not copy it,
even while it installs the current engine, and About keeps showing
`Development (main)`. Run `@dude upgrade` again through the updated engine to
preview and confirm the record-only change in the same explicit way.

> Core-owned files in the exact categories above are upstream-owned and are
> replaced on apply. To customize a default agent or skill,
> copy it under `dude-local-<slug>` first and edit there — direct edits to
> core files are replaced by `@dude upgrade`.

`installed_ref` identifies the installed release version for orientation. The
internal `upgrade.mjs status` check is separate from global `@dude status`,
which reports workflow lanes and does not check upgrades. On the `latest`
channel it lists the source's release tags and compares the newest stable
`vX.Y.Z` with `installed_ref` numerically, within five seconds and without
writing anything, so an upstream contributor never has to bump the upstream
manifest manually for downstream installs to find new releases. It uses none
of your Git configuration, saved Git logins, cookies, proxies, or client
certificates, never signs in (not even with your Windows or Kerberos account),
follows no redirect, and never uses SSH, so an SSH source, an address with a
user name, password, query, or fragment, or a network share reports that it
could not be checked; `@dude upgrade --dry-run` checks with your own Git
sign-in. On Windows the check needs Git for Windows 2.32.0(2) or later. Pinned and
development installs make no lookup. A matching version is not
byte-completeness proof. The `plan` comparison is authoritative for the
complete core inventory and bytes, so matching refs can still produce Add,
Replace, or Remove operations. A true no-op requires matching `source_repo`,
`source_ref`, and `installed_ref` metadata, a matching base release record or
absence, and no file difference.

Use reserved `dude-local-` paths for project-owned artifacts:
`.github/agents/dude-local-<slug>.agent.md` and `.github/skills/dude-local-<slug>/`.
The namespace convention guarantees those will never collide with upstream
`dude-<slug>` artifacts on upgrade.
If users bypass Dude and create unprefixed custom agents or skills by hand,
`dude-lint` warns so they can rename before a future upstream artifact appears
at the same path.

### Reconciliation prompt replies

When `@dude define` reruns against a `tasks.md` that has Lightweight Execution
state and any task with `[x]`, `[~]`, or `[!]` would be dropped, Dude pauses
and prints a reconciliation table (kept / changed / dropped / new). Reply with
one or more of these tokens (Dude also accepts plain language and classifies
it):

- `confirm reconcile` — accept the table; proceed with the write
- `reject reconcile` — abort; keep the existing `tasks.md`
- `keep T0NN` — force-preserve a row Dude wanted to drop
- `drop T0NN` — force-drop a row Dude wanted to keep
- `archive dropped` — move dropped rows into a `## Lightweight Execution History` block at the end of `tasks.md` (preserved below any existing `## Discovered During Execution` section) instead of discarding them

Multiple tokens may be combined: `keep T003, drop T005, confirm reconcile`.

## Prompt Cookbook

Examples below include flexible natural-language prompts beyond the core verbs
already documented in this file. Use this section for memory, debugging, team
changes, and other exploratory requests, not as a second command contract.

### Preferred prompt shapes

Prefer short, explicit prompts that name the feature and the lane you want:

```text
@dude brainstorm authentication
@dude define authentication
@dude status
@dude work authentication --max 1
@dude track
@dude flag spec-gap: authentication does not define lockout behavior
```

Good prompt-shape rules:

- name one feature, not a whole roadmap
- if the request spans several bounded outcomes, split them into separate idea files before `define`
- prefer `@dude work <feature> --max 1` (Lightweight) or `@dude work` (Tracked) over natural-language paraphrases like `implement the next task`; the natural-language form still works as a fallback
- typed `flag` prefixes are preferred for real blockers, but plain language is accepted when the intended type is obvious
- use `status` when you want orientation without changing state

### First-run orientation

If you want Dude to keep the opening conversation narrow, use prompts like:

```text
@dude help me start my first feature with the minimum questions
@dude I have one feature and want to just define it first
@dude I have one feature and want to implement now without Beads
@dude I want to implement from tasks.md without Beads
@dude I want tracked execution on Windows; use the shortest reliable setup path
```

The intended first-run interview is small:

1. Is this one feature or several separate outcomes?
2. Do you want to implement now or just define?
3. What hard constraints must Dude honor?

If you answer `implement now` and do not explicitly ask for Beads, Dude should
default to Lightweight Execution.

After that, Dude should recommend one next step, usually
`@dude brainstorm <idea>`, instead of broadening the interview.

### Feedback / flagging

```text
@dude flag the export spec does not define timezone handling
@dude flag contract-mismatch: the documented payload does not match the backend route
```

### No-Beads execution

```text
@dude status
@dude work exports --max 1
```

### Manual import fallback

```text
@dude import tasks from .dude/specs/<feature>/ into Beads
```

This copies the ideas to Beads like `@dude track`, but starts no work. It copies
everything, not only the named package, because an item can wait for others. If
the package doesn't exist yet, run `@dude brainstorm <idea>` and
`@dude define <slug>` first. Beads remains optional; stay in Lightweight
Execution from `tasks.md` when you do not want the beads pack.

### Memory and team changes

The roster under `.github/agents/` is not fixed. Dude can add, remove, or
modify specialists at any time, and any newly hired agent becomes a routing
candidate immediately. You will also see this surfaced automatically as a
`Roster gap:` line in `@dude status` when a routing-relevant role is missing
for the current lane (e.g. `Roster gap: tester missing for implementation. Run
@dude hire a tester to add one, or proceed without verification at your own
risk.`).

Common prompt shapes:

```text
@dude hire a security specialist for auth and secrets review
@dude hire a tester
@dude list the team
@dude show roster
@dude modify backend to also cover background jobs
@dude remove frontend
@dude create a skill for contract versioning
@dude remember: exports must always include the internal audit identifier
```

Under the hood Dude follows the [dude-team-expansion](../.github/skills/dude-team-expansion/SKILL.md)
skill: it infers the role, creates `.github/agents/dude-local-<slug>.agent.md` with scope
and boundaries, and reports the addition. Routing picks up the new specialist
on the very next dispatch.

### Optional isolated worktree setup

```text
@dude create a worktree for the auth refactor
@dude set up an isolated branch workspace before changing the billing flow
```

### Debugging and completion discipline

```text
@dude debug why the invoice export tests are failing
@dude verify whether this fix is actually complete before closing the task
@dude address the reviewer feedback on export history
```

### Optional tests-first implementation

```text
@dude fix this bug with tests first
@dude implement this feature using TDD
```
