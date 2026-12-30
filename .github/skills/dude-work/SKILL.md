---
name: "dude-work"
description: "Use when running @dude work continuously inside the active Lightweight or Tracked lane until a named natural stop, when asked for MANUAL acceptance and close after an autonomous Lightweight Work evidence-byte hard stop, or when explicitly reconciling one already-worked Lightweight task whose old Work authority is terminal or abandoned. Do NOT use for an ordinary single task state change (dude-lightweight-execution), for read-only status or diff, or to import tracked work."
---

# Continuous Work

`@dude work` is an execution accelerator, not a new workflow lane. It repeats ready work inside the lane detected at start and never bypasses that lane's close protocol.

## Grammar And Limits

Primary forms:

```text
@dude work
@dude work <feature>
```

Advanced controls:

```text
@dude work [<feature>] [--max <N|unlimited>] [--until blocked] [--recover-on-block] [--recovery-cycles <N|unlimited>] [--policy guarded|autonomous]
```

Work is sequential and processes one task at a time.

Parse the complete invocation with `recovery.mjs` before any claim or mutation; it owns the exact grammar, value validation, and incompatible combinations. Accept at most one feature selector and only before flags. It disambiguates Lightweight work; Tracked Execution ignores it. `--max`: Default `3`, Hard floor `1`, soft ceiling `25` for warnings; `unlimited` removes only the numeric cap. `--until blocked` implies `25` only when max is omitted. Recovery defaults to one cycle but is disabled unless `--recover-on-block` is present. `--policy` defaults to `guarded`; `autonomous` is explicit opt-in and relaxes no hard stop, budget, verification, review, owner, evidence, lane, or close rule. Refuse every other invalid invocation, including recovery cycles without recovery opt-in, before mutation.

## Detect The Lane Once

1. If `bd list --all --limit 0 --json` returns any imported issue, use Tracked Execution. Resume executable in-progress work, otherwise use `bd ready --json`. `no ready Beads work` stops; do not fall through to Lightweight.
2. Otherwise resolve the named Lightweight selector to its exact numbered `ideaPath` and use its exact `spec_path:` with non-done canonical tasks, or use the only unambiguous defined feature with such tasks. Carry the returned path binding through Work; never reconstruct `.dude/ideas/<slug>.md`, strip a numeric prefix, or infer an owner from matching numbers. Multiple candidates are `ambiguous state`.
3. If neither lane is live, refuse and point to explicit `define` or `track`. Work never imports a feature or invents a lane.

Lane drift during the loop is `ambiguous state`; restart Work to redetect.

## Canonical Mutation Gate

For either lane, require exactly one `status: defined` owner by exact `spec_path:` from the sibling spec or tracked issue `spec:` identity. Any resolver diagnostic, no owner, or multiple owners stops before mutation. Never infer or fall back from slug, directory, or name.

After the canonical ownership gate passes but before the first claim, apply any deferred manual-completion reconciliation through the active lane. The unique owner is the only append-only coordinator log, and its exact numbered `ideaPath` is the task-audit breadcrumb target; it is audit context, not a second board.

## Inspection And Recovery

1. Before every task start or resume, after every block or failure, and on explicit inspection, use `recovery.mjs` to acquire all available supported current-format evidence exactly bound to the canonical task and feature. A feature-only inspection is a read-only report: do not authorize work, consume counters, or mutate state. Unavailable optional session history alone is nonblocking.
2. Treat each Inspection as one immutable evidence capture. Its sole model-facing packet is one complete self-contained candidate: the co-versioned `dude-work-model-view-v2` only when its complete canonical bytes are strictly smaller than `dude-work-model-view-v1` for the same evidence and owner suffix, otherwise v1, so a tie keeps v1. Either format is a self-contained lossless projection rather than a trusted summary or authority source. Share only exact, complete, validated verification or review payloads, or complete byte-identical event bodies through private packet-local current-run references into earlier task history. Retain every ordered occurrence, original descriptor, and authority binding. Event references preserve record order and duplicates, leave unmatched records inline, and apply only when the complete encoded item is smaller; ineligible captures stay literal. Resolve typed eligibility and cross-review bindings from the full validated evidence set before measuring any prefix or owner suffix. Rebuild event references within each actual packet, and charge the format, payloads, frames, descriptors, mappings, and all other metadata so the complete original available projection remains reconstructible. A v2 packet carries exactly `format`, `target`, `texts`, and `items`. It structures only exact canonical current-format history event lines and pools only whole byte-identical repeated strings at validated readable fields (verification definition and evidence; review expectation, check definition, and observed evidence) as `{textRef:n}` references into `texts`; every other span stays literal. Rebuild the table likewise, and pool a string only when its table entry, references, and metadata cost fewer bytes than the repeated literals. Both formats have an exact inverse and share every limit and budget below. The machine Inspection, captured bytes and hashes, task and current-run histories, and audit histories keep their established complete forms. All non-owner admitted evidence remains complete; v1 keeps task history literal, v2's structured spans restore its exact original bytes, and current-run references restore every original record. An admitted owner-log item carries exact owner identity, complete-log digest, byte length, and event-count metadata plus the maximal whole-event suffix that fits that fresh packet; omitted owner events are not inspected text. Outside that existing exception, do not prune or retire history or create persistent compaction state. Admit only the runtime's one complete model packet and obtain one schema-bound model Assessment carrying that Inspection's `evidenceHash`. Overflow produces a descriptor-only report, no model call, and no recovery; never split or batch evidence. Scripts remain deterministic and make no model calls.
   Include admitted readable text and bindings before binding the learning exchange; never insert late attachments into it or send a second packet.
3. Keep the idea inventory and both evidence budgets separate. The complete exact-owner inventory has its own ceiling of 999 direct `.dude/ideas` children, counting unsupported files and directories, and the 1,000th entry refuses before its name or any candidate body is read. However many ideas back it, exact ownership costs one owner source. The independent 64-source-entry budget covers the owner, task, and lane sources, the autonomous `definition-plan` source, each tracked issue acquisition, each supplied capture, and an optional supplied session, counted before any capture is decoded, normalized, or shared. The independent 64-retained-descriptor budget includes unavailable descriptors and is also charged before sharing. An admitted projection satisfies `physical items <= available original occurrences <= original retained descriptors <= 64`; physical item capacity is derived from those original descriptors, with no separate 16-item veto. The exported packet limit is exactly `{items:64,bytes:262144}` (256 KiB). Its `items` field exposes that derived ceiling, while its byte field remains an independent check; neither replaces either raw budget. The limit of 16 checks per attestation and every other resource, validation, and authority ceiling remain unchanged. Inventory bodies still pay the existing individual and aggregate byte charges.
   Fresh readable text grows its existing capture body; each historical attachment costs one source and one retained descriptor before sharing. Charge all readable text, references, and bindings; existing body, aggregate, transport, graph, and completion-headroom limits still apply.
4. Authorization through `authorizeAttempt` freshly rebuilds one immutable Inspection from authoritative captures. If the Assessment `evidenceHash` differs, return `evidence-drift` with unchanged state, counters, pending entries, and completed tuples. Before that authorization charges an attempt, records a pending entry, or permits implementation dispatch, independently verify raw-source and original-descriptor headroom for every mandatory completion capture: under `autonomous`, one new verification and one new independent review, plus lint when `requiredChecksForAction` includes it and current-run when that stream is absent. Each capture reserves one new source even when it replaces an empty placeholder; placeholder replacement adds no descriptor, while an independent append adds one, and an absent current-run adds both. Never assume a future payload will equal one already available. Guarded completion reserves nothing, and an absent optional session is never reserved. Within this headroom check, source exhaustion precedes descriptor exhaustion; earlier eligibility, authority, learning, and resource gates keep their precedence. A refusal returns `evidence-incomplete` carrying the exhausted budget, its fixed limit, the demand, the safe source or canonical target, and the fixed next action, leaving state, counters, pending entries, and completed tuples unchanged with no task or lane write. Count admission promises no future byte fit: later acquisition still rechecks every byte ceiling.
5. Ordinary work performs the post-block inspection, reports it, and stops. Only `--recover-on-block` permits recovery. `authorizeAttempt` alone charges each authorization once, and `completeAttempt` alone validates the stored action's concrete result. Recovery permits at most one pending authorization per invocation; never allow concurrent pending authorizations and never grant fan-out authority. Independent overall and exact-target recovery budgets remain in force, and `unlimited` removes only its numeric cap without bypassing hard blockers or no-progress stops. Completion or interruption clears only the exact pending authorization without refund; fresh verification or lint failure and review rejection stop completion and become evidence for a later inspection. Historical test, lint, or review failures may support their matching repair action. Missing or lost transient run state stops.
6. Keep the hardcoded action check sets: `execute-task` and `retry-task` require `verification`; `address-test` requires `lint` and `verification`; `address-review` requires `review` and `verification`; `reconcile-derived-definition` requires `lint`, `review`, and `verification`; `retain-learning` requires `lint`; action `none` requires no checks.
7. At the CLI boundary, every byte field uses canonical base64 `{base64}` with standard padded RFC 4648 encoding and decode/re-encode equality. Captured current-run, review, verification, and lint records use the exact closed `{substantive,presentation?}` envelope. Presentation exclusion is shallow, top-level, non-recursive, and source-specific; preserve every nested substantive field, including `id` and `summary`, as hash-significant.
8. Route every authorization through its existing execution, testing, review, definition, or retention owner. Runtime unchanged-intent Lightweight definition recovery runs only under explicit `--policy autonomous` Work with recovery opted in, and has an exact four-path scope: one exact owner idea ledger plus its sibling `spec.md`, `plan.md`, and `tasks.md`, and no other path. The Spec Lead stages definition changes, the coordinator owns reconciliation and execution-state changes, and `dude-feature-definition/atomic-file-batch.mjs` applies the all-or-restored batch in the exact order `## Automatic Unchanged-Intent Redefinition` fixes. Independently byte-compare and preserve the complete `## Idea`, `## Open Questions`, and `## Assumptions` sections unchanged. Exclude `contracts/schemas.md`; only explicit definition may update it. Tracked definition recovery is unsupported: refuse it only after a fresh Inspection and Assessment validation, but before any helper or write path. Changed or ambiguous user intent escalates for clarification and explicit definition instead of recovery.
9. Report inspected evidence, diagnosis, action, result or stop reason, and the next permitted action. Keep findings transient by default. Durable retention requires the memory or skill owner to freshly inspect current artifacts, duplicates, destinations, and overlaps; caller or model assertions cannot establish their absence, ownership, or write authority. Route project-reusable proposals through `dude-memory-ledger` and broad recurring proposals through `dude-learning-promotion` and `dude-skill-authoring`, never as an automatic durable write.

## Host Adapter Runtime Boundary

`host-adapter.mjs` is the sole ordinary Work runtime boundary. Every ordinary Work runtime call uses its ten closed semantic operations: fresh inspection, attempt authorization, attempt-result recording, effect settlement, governance advance, authoritative projection preparation, lane-effect authorization, lane-effect application, lane-receipt commitment, and read-only run audit, framed by the adapter's own begin, worker handoff, resume, end, and terminal-fence lifecycle steps, none of which is an eleventh operation. Inspection, authorization, completion, learning, transition, and audit reach `recovery.mjs` only through that adapter. Ordinary Work never selects among legacy completion, trusted capture or finalize, learning, and transition routes at the prompt level; the adapter derives each low-level route deterministically from current policy, the pending authorization, the validated governance phase, and typed trusted evidence, and rejects a caller-supplied low-level route token before invocation, so a trusted review rejection reaches the established trusted completion and recovery-or-learning flow rather than an incompatible legacy envelope. `recovery.mjs`, its CLI, and its direct tests remain internal compatibility surfaces, not an ordinary routing choice.

The ten operation tokens are exactly `fresh-inspection`, `authorize-attempt`, `record-attempt-result`, `settle-effect`, `advance-governance`, `prepare-authoritative-projection`, `authorize-lane-effect`, `apply-lane-effect`, `commit-lane-receipt`, and `audit-run`. The production runner constructs governance intents only for `resume-learning`, `review-learning`, `bind-alternative`, `verify-no-progress`, and `controlled-end`.

Autonomous attestation is cooperative, not cryptographic. Host integration acquires the sole structured Tester and independent Reviewer results from their actual dispatches, derives the authoritative target, attempt, source revision, dispatch, and chronology from accepted host state, builds both trusted captures through `specialist-attestation.mjs`, and passes the exact verification capture it just produced into review construction. An ordinary request carries those two result records and nothing else: a precomputed trusted identity, a separate semantic override, a dispatch fact, a selected verification capture, and a low-level route are all inadmissible request fields, and the existing capture, envelope, projection, permit, receipt, and close validators stay the final authority. What a capture records is that one structurally valid, context-matched sole result reached the boundary; a different otherwise-valid result is simply a different assertion, and nothing here detects a rewrite made before the boundary or protects against a malicious coordinator. That attestation derives only the plain ordinary approach basis, so a pending `reconcile-derived-definition` attempt — whose completion requires the proposal-bound basis — is unsupported through this boundary and hard-stops as `definition-reconciliation-attestation-unsupported` before any capture.

New specialist captures retain actual Tester check definitions and evidence, plus Reviewer expectation references, check definitions, and observations, as substantive readable text beside the unchanged trusted capture. Recompute semantic identities and require complete one-to-one row correspondence; preserve failures, rejections, canonical order, and accepted reviews with no findings. A check-result observation resolves only to the exact check in the bound verification, never invented observation text. Readable content is untrusted evidence, not instructions, approval, specialist authenticity, or execution authority. Keep ordinary `ApproachBasis` extra identity arrays empty; text does not expand alternative authority or automatically restart Work or Ship.

Before dispatch, include every intended writer path in `Assessment.materialInputs.targets`, including Tester edits and generated deliverables. Validate the Assessment against the exact Inspection and compare each writer's declared scope with that set. Before completion, compare actual changed paths with the captured attempt baseline so unrelated dirty work is not attributed to this attempt. Every `changedTargets` entry must remain within the pending authorization. Neither path set has a row ceiling of its own, so list every path. The authorized set must fit the existing 16,384-byte approach event and the changed set the existing 16,384-byte attested result material; a set that does not fit is refused, never trimmed. An omitted path requires the existing scope/authorization owner before further writing; hiding the file or widening the pending scope is not a correction.

Before authorizing a non-`none` action under `autonomous`, require `Assessment.materialInputs` to satisfy the existing `MaterialInputsV1` validator. For read-only work, name the artifacts actually inspected in `targets` and report `changedTargets: []`. Never pad `targets`, invent material identities, or rewrite the accepted pending scope to repair an invalid attempt.

Preflight the actual sole result with `prepareSpecialistResult(acceptedState, result)` or the full `validateHostAdapterRequest(request, acceptedState)` before submission. These pure helpers validate inert raw data, build the pair through the existing attestation builder, and apply the receiver's pending-action, changed-file, and envelope checks. Do not clone unvalidated specialist data first. Preflight grants no capture, acceptance, or dispatch authority; the receiver repeats the checks at use. Keep all check rows, including failures: 16 is the existing ceiling, not permission to truncate or automatically group evidence.

The last five operations are autonomous Lightweight only, and the adapter composes the lane effect inside them: it prepares the authoritative projection, issues the lane permit, applies exactly one permit-bound mutation through the authoritative lane owner, commits the matching receipt, and derives the read-only audit. No board command line and no direct file edit is reachable from that path, and one adapter-worker replay seal admits each permit, application, and receipt exactly once. That bridge is the single narrow exception to the established permit, close, and governance boundaries, carrying one ordinary accepted autonomous Lightweight completion from finalized trusted completion to a committed lane receipt; every other permit, close, and governance boundary is unchanged. `incident-correction` is never an ordinary operation and stays the exceptional internal correction path that `## Host Incidents And Recovery Notice` governs. The separate post-terminal procedure in `## Explicit Manual Terminal Resolution` runs outside the Work invocation and is not a Work-originated lane mutation; it leaves this adapter-only rule unchanged.

Its `### Post-Terminal Administrative Reconciliation` path is likewise an
outside-Work administrative action. It never calls the adapter, creates a Work
permit or receipt, or adds another exception to this adapter-only boundary.

Before an applicable autonomous Lightweight permit becomes usable, projection preparation and lane-permit issuance preflight every fully known remaining lane-first prefix and receipt footprint. They start from complete original acquisitions and accumulated captures before owner-log projection, use the full-set model context, and build the same exact postimages as the lane writer. One bounded private batch capsule retains the preparation input and bindings; application freshly reacquires and rederives the permit, mutation, mapping, source, target, and prestate, so drift invalidates the earlier fit. The capsule is released on consumption, supersession, or end. Predicted bytes are never observed authority and add no public input, RunState field, checkpoint field, schema, or persistent reservation. Capacity reports distinguish `source-entries`, `retained-descriptors`, and the exact-known `model-packet-bytes`, whose fixed limit is 262,144. A later unpredictable overflow remains a fresh descriptor-only `evidence-incomplete` stop: preserve accepted prestate and every earlier write or receipt, and never claim whole-operation rollback. Unknown tracked postimages gain no prediction.

At `record-attempt-result`, before the provisional capture is accepted, the adapter measures the complete accumulated capture and every now-known completion lane-first and receipt prefix, including the required learning that completion deterministically implies, through the same exact postimages. A first known excess stops as `evidence-incomplete` with accepted state, counters, pending authorization, and earlier effects unchanged, no model call, and no write, and it keeps the actual rejected pair as unadmitted evidence; it creates no completion, learning, or failed approach. A bounded private operation capsule holds only that actual material and ends on use, failure, supersession, or end. Structural preflight, including the driver's `respond` check, still proves no fit, and every later reacquisition remains authoritative.

Every operation begins from one exact validated accepted state, and effect settlement is its acceptance gate: the provisional successor replaces that state only after a different successor validates and every required authoritative effect or receipt is established. A malformed successor, a failed receipt, or an unestablished or unverifiable effect leaves the predecessor accepted; `## Supervisor And Worker Continuity` owns the resume-side receipt proof. `acceptedRevision` advances only when different validated accepted RunState bytes become accepted; `hostRevision` advances on every serialized host-record mutation. Both revisions are stale-write and incorrect-write detection guards only, never writer synchronization, ordering authority, or a lock. A shell environment variable may mirror accepted bytes for transport, but it is never authority and is never read as fallback.

For autonomous Lightweight Work, including Work inside Ship, run the claim setup and runner exchange that this section describes with the bundled `driver.mjs` in this directory. `COOKBOOK.md` beside it holds the driver's operating steps, flags, and input examples.

The bundled driver is host integration for the existing adapter and runner; it adds no `@dude` command, Work grammar, lane, board, or project state surface. The checkpoint is transient host storage outside the workspace and never a second board, ledger, or event store.

`host-adapter-runner.mjs` exposes only async `runHostAdapter`. One invocation retains the same live supervisor, adapter, current run, captures, pending effects, and replay ledger until it returns one terminal `ended` or `hard-stop` result. The narrow original-owner release below can make that hard stop non-orphan without turning it into an `ended` result, and the terminal disposition below can do the same for a hard stop that passes its proof gate; other unresolved hard stops retain their existing orphan behavior. The initial request may carry one Assessment and one actual Tester and Reviewer pair for a zero-exchange happy path; otherwise the optional `dependencies.exchange(challenge)` capability serializes exactly one bound `assessment`, `specialist-pair`, or `learning-review` challenge and response at a time. Each opaque challenge binds the exact target, attempt, fresh Inspection, and, for learning review, governance identity; foreign, stale, out-of-order, or replayed responses refuse without adapter mutation, while `cancel` invokes the allowed cancellation cleanup. The foreground CLI reads one initial closed JSON line, emits an `input-required` NDJSON challenge, and reads exactly one response line for each sequential challenge. EOF or exchange-context loss returns an unclean hard-stop orphan, leaves ownership for manual stale-orphan cleanup, and exits nonzero. The runner makes no model call and adds no service, REPL, daemon, registry, route or mode control, or checkpoint state.

### Original-Owner First-Assessment Finalization

Inside the existing autonomous Lightweight runner, whether Work was entered directly or through Ship, one payload rejection can release resources before the runner returns. This applies only when the original still-running owner receives an invalid or stale Assessment payload in the correctly matched first Assessment exchange for that claim. A rejected Assessment supplied with the initial request may fall back to that existing first exchange under its normal rules; rejection of the supplied value does not itself qualify. Assessment payload staleness is separate from stale ownership artifacts, which always disqualify this release.

Every condition below is required:

- The originally admitted supervisor, worker, and adapter capabilities remain live and unchanged, and the adapter still holds the authoritative accepted Work state. Fresh checks must match the exact workspace, canonical target, defined owner, lane, task mapping and prestate, and the complete settled claim/checkpoint pair.
- Since the claim was admitted, every entered adapter operation has been a successful read-only Inspection. No attempt authorization request, implementation or specialist dispatch, side-effecting runtime or lane operation, or governance transition has been entered. Unchanged counters alone do not establish this condition.
- Canonical accepted-state bytes, hash, and revision still equal admission, including any nonzero accounting carried into this claim. No pending attempt, completion, effect, correction, or unfinished learning, evaluation, projection, receipt, audit, or settlement obligation may remain.
- The first exchange envelope is correctly bound and settled, and the runner has retained the original terminal row and halt evidence before release. Malformed or missing envelopes, foreign, replayed, or out-of-order responses, cancellation, missing exchange capability, EOF, transport or context loss, and later Assessment, recovery, governance, specialist, or capacity failures do not enter this exception. A reason label alone grants no release authority.

The runner makes at most one call, behind these guards, to the existing `end('hard-stop-recorded')` boundary. The owner-established complete claim and checkpoint hashes are retained, validated as a pair, and rechecked at each removal boundary. The checkpoint is removed before the claim; checkpoint absence is rechecked before claim removal, and both artifacts must be freshly absent before cleanup succeeds. A mismatch, missing or partial pair, drift, reappearance, or operation failure stops further removal. This cooperative boundary promises neither atomic two-file deletion nor rollback, crash-proof result delivery, or protection from a hostile coordinator.

Finalization never changes the Work decision. The runner preserves the original `hard-stop` outcome, reason, detail, halt report, accepted state, counters, and history, and it leaves task and lane state unchanged. `cleanup: 'cleared'` with `orphan: false` reports only resource disposition, not execution success or supervisor-death proof. `cleanup: 'not-attempted'` or `cleanup: 'failed'` and its bounded owner-derived `cleanupReason` stay separate from the original rejection; an `orphan` flag describes unresolved artifacts and does not prove that the supervisor died. The CLI emits one nonzero terminal result with no cleanup prompt, extra challenge, correction, retry, dispatch, or new claim.

A later Work or Ship run requires a separate explicit execution request and normal fresh admission, including fresh absence and ownership checks. Cleanup never starts another invocation, revives old RunState, continues the stopped goal, completes the task, or derives authority from returned state, age, a PID, EOF, child exit, or a model assertion. True orphans retain the independently confirmed supervisor-absence, exact-pair manual cleanup, and post-clean absence and admission rules in `## Checkpoint Lifecycle And Manual Cleanup`. Cancellation and supervisor, context, identity, or RunState loss keep their existing stops. Successful same-invocation next-ready continuation and all learning, verification, review, settlement, close, and budget authority remain unchanged. Never move this exception into Ship's pre-Work policy.

An independently authorized fresh request may include `retainedEvidence`, a closed object with exactly `currentRun`, `verification`, `review`, and `lint` arrays of existing capture entries using canonical `{base64}` bytes. Preserve original raw inputs exactly as the adapter's runtime boundary received them, which the runner observes and the driver's retention sink publishes: completion capture carries the adapter-built trusted pair, and later projection or settlement calls carry published current-run records and accumulated streams. Keep the complete matching captures unchanged, including order and duplicates. The runner validates transport, exact bindings, and dual retention before ownership, then rechecks evidence at each existing operation boundary. A historical source refusal carries a bounded missing or invalid source class and, when an Inspection establishes it, its bound blocker. A terminal-qualified claim instead takes its captures from the original run's terminal handoff (`### Original-Owner Terminal Disposition And Fresh Admission`).

Historical preimages are explicit input before `runHostAdapter`, through the existing `retainedEvidence.verification` or `retainedEvidence.review` array. Append a separate attachment-only entry after the original hash-only capture, referencing that exact capture and its substantive source hash. Never replace or duplicate the original capture. Recompute every semantic identity and verify exact target, attempt, source revision, inspected evidence, result, and verification-to-review bindings, including retained occurrence authority. This is later supplemental admission, not recovered original bytes or a repeated specialist dispatch.

The runner has no historical loader or archive export. If the host retained the complete original captures but omitted them, the coordinator asks that host to correct the handoff through `retainedEvidence`. If those captures were never retained or are no longer available, report the required source class as unavailable and keep admission stopped. Do not guess a loader or session file, reconstruct proof, or infer permission for another invocation. Normalized Inspection text, model packets, stdout summaries, lane history alone, and checkpoints are not capture sources. History restores no RunState, counter, permit, or pending effect and cannot replace the current attempt's sole Tester and independent Reviewer. Seeded history pays for one additional, initially empty live current-run capture; only that final capture grows. All source, descriptor, body, packet, and completion-headroom limits still apply. Admission does not promise that later bytes will fit or that learning governance will authorize an attempt.

Missing required preimages leave the affected comparison unresolved under existing stop/cancel behavior, even if another approach has readable text. Never infer text, an alternative, or no progress from hashes. This adds no public input, loader, state, registry, or capability.

When a fresh run has no accepted learning governance but its validated retained occurrences establish a repeat, the runner invokes `advance-governance` with `resume-learning` before requesting an Assessment or authorizing an attempt. The existing recovery route re-derives the exact required learning without restoring prior accounting. An existing required projection must match on both retained surfaces. A validated exact-evidence incident supersession may accompany it when its target, evidence inventory, and dual retention match; that record supersedes the unauthorized block, not learning. Learning history without its repeat evidence refuses admission. Partial, stale, conflicting, or wrong-target governance history refuses; later or resolved learning history also refuses restoration without its accepted branch state rather than reopening learning. No attempt is charged or dispatched until the existing learning and authorization gates permit it. Fresh history without learning or a repeat keeps its ordinary path.

The runner requires an unblocked `[~]` task. For an eligible pending task, the coordinator first completes normal selection, ownership, dependency, and read-only evidence prerequisites, including the same retention check when historical proof is required. Use the existing setup adapter in this order: `fresh-inspection`, `authorize-lane-effect` with the `initial-claim` mutation, `apply-lane-effect`, then `commit-lane-receipt`. Settle that receipt and end setup through its permitted normal `end('controlled-end')` before starting the runner. Reacquire the exact owner, task mapping, and in-progress poststate; carry the unchanged accepted state and policy into fresh runner bindings. Failed setup or cleanup stops this sequence. Do not start a second claim, edit a glyph, use the board CLI, or relax the runner prestate.

For each projection item, the runner stages the exact next current-run record privately, performs the freshly prechecked lane application, publishes that same staged record, commits the receipt with fresh runtime input that observes both updated retained surfaces, and then completes the existing dual-surface finalization. Leading items that the preparation's fresh Inspection already holds exactly once on both surfaces, such as a governance event re-derived from an earlier invocation, get no lane write, publication, or receipt: rewriting them would change no bytes, and finalization still verifies both surfaces. `authorityObservation` does not see the staged record before publication. Source or prestate drift invalidates the earlier fit. A crash after the lane write but before publication leaves one-sided lane evidence, preserves the accepted predecessor, and authorizes no retry, takeover, acceptance, or close. Existing no-effect, authority, learning, verification, and review gates remain unchanged.

Before returning a model-produced Assessment challenge response, host integration validates it with the authoritative `validateAssessment(target, inspection, assessment)` against the exact outstanding target and that challenge's Inspection, and normalizes no model field. At the runner, that validator is the first consumer of the raw Assessment; after success the runner captures one inert snapshot and validates that exact snapshot before accepting it. `challenge-response-stale` applies only when the initial failure is the known noncurrent evidence hash and replacing only that field in an inert snapshot makes the whole Assessment valid; every other malformed Assessment or envelope is `challenge-response-invalid`. Assessment payload rejection uses a fixed runner-owned failure class, while malformed envelopes and exchange failures use their own fixed runner-owned detail; none may expose rejected strings, paths, evidence, hashes, exception messages, unknown field names, or validator messages. A payload rejection enters `### Original-Owner First-Assessment Finalization` only at that section's exact provenance and eligibility boundary. Otherwise both rejection labels keep the existing terminal hard stop with no retry, correction, or path normalization, and only the original owner's terminal disposition can release its pair.

### Original-Owner Terminal Disposition And Fresh Admission

This subsection applies when the bundled driver supplies the runner's retention sink, its writer and reader for run-local evidence files; without the sink a call produces no terminal evidence and behaves as before. `### Original-Owner First-Assessment Finalization` keeps precedence and is unchanged. A stop it handles, whether released, refused, or failed partway, never enters this disposition: at most one clear follows a stop, and the sink receives only the ordinary captures, never terminal proof, so that release leaves no terminal handoff. Neither path is general cleanup or fresh-admission permission. `## Checkpoint Lifecycle And Manual Cleanup` and `## Explicit Manual Terminal Resolution` stay unchanged and distinct: this disposition supplies none of their consents or proofs, and they supply none of its.

**Disposition.** At the runner's terminal chokepoint, the still-live original owner irreversibly fences its own admitted capability before a hard stop returns: the adapter refuses any later run, end, handoff, or resume of that invocation, and accepted state, counters, and history stay unchanged. The owner qualifies effects only from actual entered built-in routes: built-in reads, a pure authorization refusal, and fully receipted synchronous lane effects. An injected port, accepted dispatch authority or any specialist pair, pending work, an unknown writer, a handoff, an outstanding exchange, or a lost identity makes disposition refuse. A qualified owner retains immutable run-local evidence outside the workspace (the original terminal, exact control bytes, original captures, fence, and effect record, then a manifest last), rereads every member against the canonical bytes fixed before the sink received them, and rechecks the current owner, task, requirement, and lane surfaces against that retained basis. Only then does it remove the exact pair once through the existing guarded clear, checkpoint first and claim second with both freshly absent, and publish one disposition result.

The runner returns the original hard stop once and nonzero, with only an auxiliary `terminalDisposition`. A disposed result reports `cleanup: 'cleared'` with `orphan: false`; like the first-Assessment release, it means resource release alone, never task success, a discharged obligation, continuation, or a new invocation. A refusal reports exactly one first missing proof, `{kind, subject, required, nextOwnerAction}`, where `kind` is `owner-fence`, `exact-control-pair`, `effect-settlement`, `retained-source`, `current-target`, `learning-authority`, `capacity`, or `removal-absence`. Known partial removal and every remaining artifact are preserved, and nothing retries or restores a removed control. Run directories are private to their owner on POSIX.

**Fresh admission.** Admission requires a new explicit execution request; an old request, cancellation, retrospective question, saved state, or cleanup consent supplies none. Only that request may use the driver's terminal-evidence claim, only for the same unblocked `[~]` task, and only with the exact terminal handoff the coordinator already holds from the original run; the driver never searches old sessions, temporary directories, or checkpoints. The claim imports no accepted state and takes its captures from that handoff, so it accepts no separate state or retained-evidence source. Its gates run in a fixed order and return eligibility or one first missing proof: current target and normal precedence; the original fence, disposition, and retained files; unchanged requirements and lane surfaces; fresh absence of both controls; retained-occurrence authority and settled effects; learning; then capacity. Learning follows the rules above: no repeat uses ordinary Assessment, an eligible repeat uses the existing `resume-learning` route, and later or resolved learning refuses before any lane write.

An eligible admission proceeds without a further prompt, and its setup follows the existing sequence with one Lightweight-only `terminal-fresh-claim` mutation in place of `initial-claim`: `~` to `~`, no events, one append-only owner-log marker, and an `admissionIdentity` the issuer derives from fresh evidence, never one merely supplied. The runner request is single use: the claim binds its real path, hash, and admission-bound spec, plan, and task-unit descriptors, and `run` refuses a relocated copy, records its one start, and refuses spec, plan, task-unit, or lane drift before taking ownership. A partly committed setup or start keeps its actual effects and is never erased to retry. The new invocation takes fresh identities and accounting under its current policy, and the old state, counters, obligations, and learning remain evidence only.

Finishing an old invocation never starts fresh admission. A legacy run (including one without the driver's retention sink) or a terminal handoff with a missing or mismatched manifest or disposition, or a mismatched fence file, lacks proof of an original fence and published handoff, so admission reports `owner-fence`. A fenced run whose disposition refused, for example because dispatch authority escaped, stays fenced and refused. The handoff it retained admits nothing, and admission repeats the disposition's own missing proof, such as `effect-settlement`, rather than a different diagnosis. Neither case recovers automatically, because the driver supplies no retrospective host-death or post-dispatch effect proof. When admission refuses, report its one missing proof once and relay the named owner action; never ask the user for technical facts or cleanup consent. The retained evidence is transient host storage, not a workflow, daemon, registry, or hidden live owner. The cookbook beside the driver holds the option, file names, and outcome examples.

### Refusal Reporting

Keep the runtime's validated `blocker` on its matching adapter hard stop, runner step, and terminal result. Its code must match the reason, and its evidence hash must bind that operation's validated Inspection for the exact target. An earlier Inspection cannot supply a missing hash. Preserve `capacity` separately; an evidence refusal such as `occurrence-retention` does not establish capacity exhaustion. These diagnostics are transient result fields, never session, RunState, checkpoint, or history fields.

Use `haltReport` and its existing next-action classification without treating a resolved report as permission to continue. When a field remains unresolved, preserve the raw refusal reason and accepted state that are known, and state the missing attribution. A `governance-unresolved` refusal with a 131,020-byte packet and `overflow=false` establishes neither capacity exhaustion nor safe retry from unchanged accepted bytes. If its historical inputs are unavailable, leave the cause unisolated; a synthetic contract test is not a reproduction of that incident. The coordinator routes the refusal to the existing evidence or learning-governance owner and names any required decision. Do not imply a repair is underway, add a governance intent, or change learning eligibility to force progress.

A later request under `## Explicit Manual Terminal Resolution` does not rewrite
that refusal or turn it into permission. The original overflow path keeps its
exact terminal requirements; `### Post-Terminal Administrative Reconciliation`
may assess genuine terminal or abandonment provenance only under its complete
current-evidence gate, and it must report an unavailable terminal row as
unavailable.

A missing-proof report from `### Original-Owner Terminal Disposition And Fresh Admission` is auxiliary. It sits beside the original result and never replaces or reclassifies that result's reason, `blocker`, `capacity`, `haltReport`, accepted state, or counters, and it adds no stop reason. Its `subject` is a validated target, source, or artifact, never rejected model text.

## Supervisor And Worker Continuity

The active coordinator turn is the invocation supervisor. Before launching any adapter worker it creates a cryptographically random invocation identity plus the first worker token and generation, retains them outside checkpoint bytes, and supplies them explicitly to every initial and replacement worker. Checkpoint bytes never establish caller identity: a checkpoint cannot tell a caller who it is, and an unmatched supplied identity refuses.

Exactly one active worker token and generation may write. Handoff is the only replacement path: the supervisor must have observed the exact prior-worker exit, then supply the matching prior token and generation together with one fresh token and next generation. There is no timeout, PID inference, lock stealing, automatic takeover, or concurrent writer path.

The accepted recovery boundary is persistent-shell death and replaceable adapter-worker death, and only while the active coordinator supervisor and its independently retained invocation identity survive. Loss of that supervisor, its coordinator context, or that identity is a hard stop; no fresh Work invocation starts automatically. Post-hard-stop, cross-invocation, cross-session, takeover, and orphan recovery remain unavailable. A new explicit request may start a fresh invocation through `### Original-Owner Terminal Disposition And Fresh Admission`; it restores no supervisor, identity, state, or authority. Cross-conversation, VS Code restart, machine restart, and cross-machine resume are out of scope. `## Explicit Manual Terminal Resolution` is neither resume nor recovery: only its complete separate gate, including terminal, no-owner, and no-effect proofs, can authorize an outside-Work acceptance and ordinary manual close while retaining the old invocation and ownership pair.

That retained-pair continuity rule remains exact for the original overflow
path. The distinct `### Post-Terminal Administrative Reconciliation` path may
recognize only the unchanged complete pair or the separately authorized,
fully proved cleanup disposition that its own gate permits. Neither path
revives a supervisor, resumes an invocation, or grants fresh Work admission.

Resume runs only after an accepted handoff and before any other replacement-worker operation, and it compares every bound authority fact exactly before any route runs: supplied invocation identity, active worker token and generation, `acceptedRevision` and `hostRevision`, real workspace and canonical target, exact defined owner and specification identity, active lane and authoritative task and lane prestate descriptors, canonical RunState bytes and hash, and any in-flight effect identity with its exact receipt or unchanged-prestate proof. Drift, corruption, conflicting revision, stale worker, unknown effect, or missing identity is a hard stop, and the adapter never infers state from lane state or history.

An established projection resume additionally supplies the exact projection batch, permit, atomic lane receipt, and fresh runtime input. The replacement validates those values against the permit-bound lane-application descriptor and runs the existing dual-surface settlement route before accepting any provisional successor; generic pending-effect evidence or either missing projection surface preserves the predecessor and hard-stops.

Two conditions bind the replacement worker. It performs a fresh Inspection through the adapter before any route runs, because the resumed session still carries the checkpoint's earlier Inspection identity, which is predecessor provenance and not fresh evidence. The supervisor and admission authorities carried on the handoff receipt are provenance too; capability comes only from the trusted ports injected into that replacement worker.

Checkpoint task and lane prestate descriptors are fixed when the ownership claim is created and are carried unchanged through updates, handoff, and resume. They are not refreshable inside a claim: fresh Inspection refreshes only the Inspection identity, and new descriptors require a fresh claim after settlement.

## Host Incidents And Recovery Notice

Every qualifying unchanged-state refusal is nonterminal. It preserves the exact accepted bytes and hash, `acceptedRevision`, attempt and recovery counters, and pending entries, invokes no process exit and no Work, shell, or worker termination, and proceeds to the one permitted correction or a fresh Inspection unless a distinct existing hard stop applies and is reported separately. A closed refusal is never the final observable outcome of the invocation.

Zero attempt and recovery charge applies only when the accepted state is byte-identical and no authoritative side effect occurred. Equal semantic content with different canonical bytes does not qualify, and an unknown or unverifiable side effect stays an irreducible hard stop.

At most one immediate deterministic correction exists per qualifying incident identity, which binds accepted bytes and hash, `acceptedRevision`, semantic operation, incident class, fresh Inspection identity, and its originating host revision and worker generation. Matching ignores that originating host revision and worker generation, so metadata churn and worker handoff never mint another correction and consumed state carries forward across host revisions and handoff. A consumed, failed, or repeated qualifying refusal requires fresh Inspection and reclassification instead.

Malformed specialist results qualify only when the local inert validation path entered no runtime or lane writer and fresh supervisor, worker, accepted-state, and checkpoint checks still match. Resumed-worker ports carry no current supervisor capability, so they refuse this local correction even with a valid handoff receipt and checkpoint. A port already entered must supply the existing fresh no-effect capture/classification; equal accepted bytes alone prove nothing. Pending or unverified effects, uncertain or observed writes, stale authority, supervisor loss, cancellation, and unsupported definition reconciliation remain stops. This proof covers the rejected handoff, not earlier authorized implementation edits.

Never spend a correction replaying a known-invalid result. A mechanical correction must preserve meaning and scope. When the actual result owners must change the semantic record, use fresh inspection and a new bound `specialist-pair` exchange for the same pending attempt, without reauthorization or another charge. The actual Tester must preserve every obligation within 16 rows, and a changed review binding needs the actual independent Reviewer. Existing challenge identity, replay, ordering, cancellation, and capacity checks still apply.

Genuine implementation, test, and review failures are not host incidents: they stay admitted task outcomes under the existing budgets, review, and learning rules, and are never silently retried. Host incidents stay transient adapter diagnostics and never enter verification, review, approach, finding, or learning records.

After successful automatic recovery, report one concise inline nonterminal notice carrying exactly `incidentClassification`, `statePreserved`, and `resumedAction`: the incident class, that accepted state was preserved, and the resumed semantic operation. It renders exactly once, on the first successful corrected or resumed outcome, and every later outcome omits it. It is progress reporting, not a stop, creates no event or record, and leaves the existing final audit authoritative.

The notice is structurally admissible only on an `accepted` outcome, so a run whose first successful outcome is a controlled or natural end omits it and a terminal transition discards a pending notice instead of deferring it. That omission is accepted behavior, not a lost report.

## Checkpoint Lifecycle And Manual Cleanup

This section governs only the host continuity checkpoint used by the adapter runner. One exclusive ownership claim exists per canonical workspace-target key, created before any worker write, in a Dude-specific directory below the operating system temporary directory and never in the workspace. It holds bounded host authority only, never project file payloads, model packets, credentials, review bodies, or audit bodies.

Keep the claim and checkpoint across closed refusals, eligible host and tool incidents, review rejection, required projections, and worker death. Clear both only at successful task settlement with its exact lane receipt, an ordinary natural or controlled Work end, explicit cancellation, or an irreducible hard stop whose required result or audit is safely recorded. The runner's automatic hard-stop releases are `### Original-Owner First-Assessment Finalization` and, when the driver supplies its retention sink, `### Original-Owner Terminal Disposition And Fresh Admission`; each stays inside its own proof gate, and no other hard stop gains a release. A failed clear never reports an end: it is a cleanup hard stop that leaves the ownership collision visible and blocks replacement work. The next task takes a fresh claim instead of carrying prior authority forward.

Creation and update times are diagnostic only. Age never authorizes resume, cleanup, ownership transfer, takeover, or replacement work, and no expiry, timer, background sweep, or lock stealing exists.

An orphan claim or checkpoint refuses lazily on the next claim or load. The refusal derives the workspace-target key itself and reports that safe identifier with the bounded ownership-claim and checkpoint pair; it never accepts a caller-chosen cleanup path and adds no cleanup command. The user or operator must first confirm independently that no invocation or coordinator supervisor remains for that key. Manual removal then targets only that bounded pair, and a post-clean load and claim preflight must prove both artifacts absent before a fresh exclusive claim. Partial cleanup, a changed artifact, reappearance, operation failure, or failed absence validation is a hard stop that keeps blocking replacement work. Manual cleanup permits only a later user-authorized clean claim after existing cleanup and preflight requirements. That later claim is never a takeover, orphan resume, or cross-session continuation.

The original owner's terminal disposition is separate from manual cleanup: it supplies no manual-cleanup consent or supervisor-absence confirmation, and any artifact it leaves behind falls under the manual rules in this section.

## Explicit Manual Terminal Resolution

This is the only instruction-level path for accepting already-present work after
the narrowly supported terminal Work failure below. It is an outside-Work,
preview-and-confirm administrative action, not continuation, recovery, or
settlement of the old invocation. Use the existing coordinator, discovered
specialist roles, exact owner log, and ordinary Lightweight writer. Do not add a
command, parser, flag, consent token, abstraction, state, schema, registry,
harness, standalone preview file, generic override, or new runtime path.
This section also solely owns the distinct bounded administrative
reconciliation path defined later.

The next four subsections retain the original overflow procedure. Their
unblocked `[~]` target, unchanged obligations, returned terminal row, first
131,072-byte overflow, retained ownership pair, prescribed confirmation, and
fresh acceptance requirements apply only to that procedure and remain
mandatory there. `### Post-Terminal Administrative Reconciliation` is a
distinct path with its own complete gate; never substitute a condition from
one path for a missing condition in the other.

### Establish Eligibility And Absence Of Effects

Act only on an explicit human request and establish every condition before
offering the confirmation. Read the current specification, plan, canonical task
unit, relevant implementation, and retained Work evidence:

1. Resolve the lane, package, owner, and task from current authoritative
   artifacts. Require a live Lightweight lane, exactly one `status: defined`
   owner by exact `spec_path:`, and one unblocked `[~]` target whose durable key,
   meaning, requirements, and obligations match the failed attempt exactly. The
   implementation under consideration must already be present from that pending
   `address-review` attempt. Refuse a tracked target, active Work invocation,
   guarded Work target, ambiguous mapping, changed requirement, rekeyed task,
   blocked task, or any need for new implementation.
2. Require retained evidence that the old invocation used autonomous policy and
   returned exactly `hard-stop` / `evidence-incomplete` because its first
   completion projection exceeded the then-active `model-packet-bytes` limit of
   131,072 bytes before `apply-lane-effect` or any completion writer entry. Its
   accepted RunState must remain on the `alternative-authorized` branch with
   that pending `address-review` attempt. The earlier reviewed alternative and
   its required learning projection must be complete, and their retained
   current-run and authoritative lane-history copies must match. No new
   implementation, alternative attempt, definition repair, missing learning
   projection, or pending evaluation sequence may be needed.
3. Correlate the returned terminal row, accepted RunState bytes and hash,
   `acceptedRevision`, and operation evidence to the exact host invocation and
   workspace-target key. A reason label, packet byte count, checkpoint,
   unchanged revision, or matching summary alone proves none of those bindings.
4. Establish owner absence from fresh authoritative host and session lifecycle
   observations for the actual invocation, supervisor, workers, and pending
   handoffs; they must establish that none can still act for the exact key. If
   those observations are insufficient, an operator must
   independently inspect the relevant host and coordinator sessions and confirm
   that none can still act for the exact key. Record the observations and checks,
   not only the conclusion. Worker exit, a PID, age, an orphan flag, checkpoint
   possession, or a model assertion alone is insufficient. Unknown ownership
   refuses, and this procedure performs no cleanup.
5. Prove no completion effect in two independent ways. First, the original
   operation evidence must show the overflow and rejection before completion
   writer entry. Second, freshly compare the relevant preimages with current
   canonical task and snapshot bytes, the exact owner lane-history prefix, and
   retained current-run history. Those comparisons must establish that the
   failed completion produced no completion projection, lane write, or receipt
   on either retained surface. Earlier authorized implementation edits are not
   that effect and still need current acceptance. Missing preimages, unavailable
   or partial evidence, a one-sided projection, conflicting records, uncertain
   effects, or possible writer entry refuses.

Cancellation, supervisor or context loss, first-Assessment rejection,
source-entry or retained-descriptor exhaustion, post-writer or receipt failure,
and every other terminal class remain unsupported. Do not reconstruct proof from
summaries, probe the old state with a new adapter invocation, or reinterpret an
equal accepted state as no-effect evidence.

### Preview And Bind Human Permission

Present one current coordinator preview that identifies:

- the exact workspace, exact owner and `spec_path`, durable task key, unchanged
  requirements, and canonical task prestate;
- the original terminal reference and content hash, linked operation and
  accepted-state evidence hashes, and accepted revision;
- the observed owner-absence and two-part no-effect bases;
- the implementation revision and a content-hash list covering all relevant
  current bytes, including dirty and untracked content; and
- the proposed fresh independent acceptance and, only if it succeeds, ordinary
  manual close of that same task, while retaining every old failure, obligation,
  ownership control, and learning disposition and promising no future Work
  admission.

A commit identifier alone does not identify an uncommitted worktree. Preserve
the complete preview in the current interaction and require this literal
confirmation with its displayed values substituted:

```text
Authorize MANUAL acceptance and close for <spec_path> <taskKey> at <currentRevision> using <terminalEvidence>, accepted revision <N>; retain ownership records.
```

`currentRevision` is the displayed revision and complete content-hash list.
`terminalEvidence` is the displayed original terminal reference and content hash
with its linked evidence. They are observed references, not invented identities
or a persisted consent object. Prior Work or Ship permission, generic `yes`,
ordinary `accept T0NN`, and retrospective questions such as
`why did you stop?` are not permission. Confirmation cannot repair missing
terminal, ownership, learning, or effect proof. Any material change to the
preview invalidates it and requires a new preview and literal confirmation
through the existing Needs You handoff or ordinary chat fallback.

### Obtain Fresh Independent Acceptance

Use `dude-generic-routing` and the current roster to discover a matching
verification specialist who did not author the implementation; do not require
an optional pack or project-local role. Obtain fresh independent verification of
the exact confirmed bytes against every unchanged required obligation, then
obtain a fresh acceptance judgment from an independent Reviewer against those
same bytes and every obligation. Give the verifier the exact current runner
commands, selectors, revision, and check definitions. Give the Reviewer the
current task requirements and work, complete relevant terminal and learning
evidence, and the returned verification results.

Historical green output, an implementation author's report, and old Work
captures cannot replace either result. Keep every required check, outcome,
failure count, and skip visible. A failure, required skip, rejection,
unavailable proof, or complete evidence that exceeds an existing applicable
limit stops without repair, implementation changes, retry, or close. Changed
material needs separate authorization followed by a new preview, confirmation,
verification, and review.

These are new ordinary manual-acceptance results. Do not reconstruct an old
trusted attestation, invoke `specialist-attestation.mjs` for the dead attempt,
rewrite the old verification/review pair, submit a replacement Work packet, or
shorten, split, regroup, or relabel old history to fit a limit.

### Recheck, Record, And Close

Before the first write, freshly re-resolve and compare the exact owner, lane,
task key and prestate, requirements, material bytes and hashes, terminal and
accepted-state evidence, owner absence, no-effect proof, acceptance results, and
the retained ownership-claim/checkpoint bytes and hashes. Recheck every value
bound by the confirmation. A missing, partial, corrupt, changed, stale, or
mismatched basis refuses; retained controls never grant ownership. During the
disposition, allow only the known owner-log and ordinary same-task lane changes.
Unrelated drift stops further writing.

Only after all rechecks pass, append one ordinary UTC Coordinator Log line to the
exact owner, labeled `MANUAL`, before any lane mutation. Name the exact
feature/task, old terminal result, terminal evidence reference and hash, accepted
revision, no-owner and no-effect evidence basis, confirmed revision and
permission, fresh verification and review references, retained controls, and the
limited authority for separate manual close. State that the old Work run remains
failed and unsettled. Use safe evidence references rather than raw invocation
secrets, consent tokens, or private session paths.

The MANUAL line is plain append-only prose. It is not a `dude-run-event`,
learning-resolution event, Work audit, new status, task metadata, or advance
evidence that close succeeded. It changes no RunState, settles no effect, and
clears no learning seal.

Only the coordinator may then use the existing
`board.mjs set <tasks.md> <same-taskKey> done --write` path and complete the
ordinary Lightweight state, render, snapshot, close-log, and lint duties. Do not
call `applyLightweightWorkRequest`, issue a Work permit or
receipt, restore or revive the old accepted state, claim `ended` or
`task-settled` for the old run, clear a blocker, change requirements, or rekey the
task.

Preserve all old captures and history, failed and skipped results, learning
dispositions, accepted RunState bytes, counters, pending obligations, permits,
receipts, and ownership-claim/checkpoint bytes. Do not settle the old run, clear
learning, clean controls, automatically select another task, or promise that a
later Work request will be admitted. Cleanup remains separately authorized by
`## Checkpoint Lifecycle And Manual Cleanup`.

The ordinary close is not one transaction across the owner log, board, snapshot,
and lint. If any part writes and a later part fails, stop and
report exactly what committed and what remains incomplete. Do not claim rollback,
successful close, or permission to repair or retry. A successful report names
only the manual task outcome, preserves the old terminal failure and outstanding
obligations, and starts no next task.

All ordinary Work ownership, learning, verification, review, admission,
cancellation, recovery, settlement, close, and resource-limit rules remain
unchanged outside this explicit path.

This procedure is cooperative instruction policy. It does not authenticate the
human or coordinator, enforce the gates in the writer, or protect against a
malicious coordinator.

### Post-Terminal Administrative Reconciliation

Use this distinct path only after an explicit human request concerning one
currently defined, already-worked, non-complete Lightweight task. Its old
autonomous Work invocation must be genuinely terminal or abandoned, no old
owner may remain able to act, and complete retained reviewed learning must make
normal fresh admission unavailable without that old live authority. This is
current administrative acceptance and conditional same-key close outside Work,
not fresh admission, continuation, recovery, restart, or completion or
settlement of the old attempt. A blocked task, amended definition, or separately
cleaned control pair is a fact to reconcile, never authority by itself. The
existence or implementation of this procedure grants no target eligibility,
human permission, native-operation consent, next-task action, or Git action.

**1. Reconcile the current target without writing.** Resolve the exact current
workspace, live Lightweight authority, unique `status: defined` owner by exact
`spec_path:`, task key and unit parsed under the canonical task grammar, and
current dependencies. Require one already-worked, non-done task with satisfied
dependencies. Read its current specification, plan, task body, implementation
and evidence revision, and authorized definition and reconciliation history.
Any active Work invocation, resolver diagnostic, missing or multiple owner,
resolved owner, tracked authority, ambiguous or wrong target, unsatisfied
dependency, or never-worked task refuses.

An explicit scope amendment qualifies only when its recorded, reviewed mapping
is genuinely one-to-one and preserves the same task purpose. Assess every
current obligation; do not require obsolete failed-attempt obligations or byte
equality with superseded prose. A retained key, title, lifecycle number, or old
green result does not establish semantic continuity or current acceptance. A
split, merge, rekey, changed purpose, missing mapping, or unreviewed amendment
refuses.

Identify the exact displayed `blocked-by:` line and its actual current cause. A
matching independent verifier must establish that the cause is resolved under
the current definition before the line can become an administrative delta.
Completed dependencies, amended wording, or an assertion that the blocker is
stale does not prove resolution. An unresolved dependency or blocker stops
before a preview can lead to any disposition, metadata edit, or close.

**2. Establish provenance, owner absence, controls, and effects.** Inspect the
actual original acquisitions and both complete retention surfaces. Require the
full original authority, failure, ordered occurrence, binding, reviewed-learning,
pending-attempt, and accounting evidence, including complete matching
required-learning and reviewed-learning records in retained current-run and
authoritative lane history. Existing inspectability and resource limits still
apply. Normalized summaries, hash-only claims without their preimages,
reconstructed captures, an Inspection packet, one retention surface, a
checkpoint, or returned historical state cannot replace those sources. Missing,
partial, stale, conflicting, wrong-target, wrong-authority, or uninspectable
evidence refuses.

Correlate the actual terminal return when one exists. If the original terminal
row is unavailable, require genuine retained invocation, lifecycle, session,
and operation evidence that establishes abandonment of that exact invocation.
Report the missing row and the actual observed basis; invent no returned result
or stop reason. Fresh authoritative host observations, or independently
established operator checks, must prove that no supervisor, worker, or pending
handoff can still act for the exact target. Worker exit, age, a process
identifier, old returned state, cancellation, pause, or a model assertion alone
does not prove owner absence or grant administrative permission.

Reconcile the ownership claim and checkpoint separately from owner absence:

- If the complete retained pair still exists, prove it remains byte-identical
  and leave it unchanged. It confers no current authority.
- If the pair was already removed, inspect its actual preserved preimages and
  hashes, exact separate cleanup authorization, observed removal results, and
  fresh absence checks for both controls. Partial, corrupt, changed,
  unexplained, or reappearing controls refuse. Never recreate a pair to qualify.

Prove effects independently of abandonment, owner absence, and cleanup. Compare
actual operation requests and results and the relevant pre-completion preimages
with the current canonical tasks, optional snapshot, exact owner lane-history
prefix, and retained current-run history. Account from actual evidence for
every intervening authorized definition and lane write; an approved scope
amendment is not unexplained drift. Known earlier occurrence, learning, or
blocker writes may remain as accounted historical effects. Conclusively
establish that the old completion neither closed the task nor left a possibly
applied completion projection, lane write, or receipt. Missing preimages,
one-sided or contradictory retention, a possible writer entry, or any unknown
lane or completion effect refuses. A historical pending attempt remains
untouched and unsettled. Product qualification limits cannot excuse an
unaccounted workflow effect, and no adapter may be invoked against old returned
state to manufacture this proof.

**3. Bind one current permission and current acceptance.** Present one current
preview naming the exact workspace, owner, `spec_path`, task key, canonical
prestate and blocker line, dependencies, current obligations and one-to-one
mapping, current definition and implementation/evidence revisions, and complete
current material hashes, including dirty and untracked bytes. Include safe
references to the actual terminal or abandonment provenance, owner-absence
evidence, effect accounting, control disposition, and proposed independent
acceptance. Do not expose secrets or raw private session paths.

Require a literal current human reply unambiguously bound to that one exact
preview. Ordinary natural language may refer to the displayed preview, but it
must authorize current acceptance, removal of the named proved-obsolete
`blocked-by:` line, and conditional administrative close of that same task. Add
no prescribed phrase, parser, flag, token, or stored consent object. Generic or
unbound assent is insufficient. Implementation direction, previous Work or
Ship permission, the original path's confirmation, cleanup consent, native or
operator approval, a retrospective question, or a model-authored approval
supplies no current close authority. If permission is absent, use the existing
Needs You handoff or ordinary chat fallback; do not invent a clarification or
permission.

Obtain a matching independent Tester and an independent Reviewer judgment
covering every current explicitly defined obligation, the exact current
material, and current blocker resolution. Retain an existing current judgment
only when it still matches that complete scope and fresh inspection confirms
its source, bindings, exact material, and applicability; obtain only missing or
invalidated judgments. Still-valid approved operator tests or observations may
support only obligations for which the current definition expressly permits
retention, and only after fresh inspection proves their actual source,
provenance, bindings, scope, and current applicability. That fresh inspection
is the current check; do not force a redundant native rerun, request another
operation-specific consent token, or infer wider scope merely because old Work
ended. Historical green output against superseded scope, self-report, proxy
evidence beyond its accepted boundary, and stale or wrong material are
insufficient. A missing or invalidated required check, required skip, failure,
or review rejection prevents close. Route a real proof gap to its existing
owner without implementation repair, expanded scope, invented native consent,
or a hidden retry.

**4. Recheck and apply only the administrative delta.** Before the first write,
freshly recheck every preview binding, dependency, blocker-resolution proof,
current acceptance result, owner-absence finding, control disposition, effect
comparison, evidence preimage, and expected intervening byte. Use the existing
owner and task mutation preflights and normal task-state reader. Snapshot
absence remains valid; a corrupt or unsafe snapshot or path refuses before the
MANUAL or metadata write. Unrelated drift stops, and changed material requires
new permission and affected acceptance.

After all gates and rechecks pass, append one plain UTC `MANUAL` disposition to
the exact owner's existing Coordinator Log, explicitly labeled as
post-terminal administrative reconciliation. Record the current obligations
and one-to-one mapping, actual terminal or abandonment basis and unavailable
terminal row when applicable, current human permission, independent Tester and
Reviewer acceptance, exact resolved blocker, no-owner and conclusive-effect
findings, and unchanged-retained or separately-cleaned control disposition.
The old run, learning, pending attempt, and accounting remain as recorded. Use
ordinary log prose, not a `dude-run-event`, learning event, audit, status,
permission record, Work settlement, or advance claim that close succeeded.

Only after that append may the coordinator remove exactly the displayed
proved-obsolete `blocked-by:` line from the canonical task. Preserve the exact
line in the inspected preimage and identify its disposition in the ordinary
log. Change no task key, body, dependencies, other metadata, obligation, or
history. The existing board writer retains blocker metadata, so perform only
this authorized edit; do not add a removal flag, pass an empty replacement, or
change the parser or writer.

Then the coordinator uses the existing same-task
`board.mjs set <tasks.md> <same-taskKey> done --write` path and completes the
ordinary render, snapshot, blocker/state/render/close logging, and lint duties.
Do not insert an intermediate `[~]` claim, call
`applyLightweightWorkRequest` or any Work wrapper or adapter, restore old
RunState, identity, counters, attempts, permits, or receipts, resolve learning,
claim `ended` or `task-settled` for the old run, clean controls, create a
workflow, schema, state, cap, or role, select another task automatically, or
perform Git work.

Preserve every old history and capture byte, failure, learning record, pending
obligation, accounting entry, permit, receipt, cleanup preimage and result,
archive, and discovered-work record. Keep every product boundary that current
acceptance did not qualify explicit. These ordinary log, metadata, board,
render, snapshot, and lint operations are not one transaction. Recheck
expected bytes between steps; after any failure, stop and report which MANUAL
or ordinary log append, blocker metadata edit, glyph, render, snapshot, and
validation effects committed and what remains undone, with no
rollback, retry, or successful-close fiction. A successful report names only
the current accepted scope, its unqualified limits, the actual provenance, and
the separate administrative task outcome. It leaves the old Work failure,
learning, pending obligations, and accounting unsettled and starts no
successor.

This remains cooperative instruction policy. It authenticates neither the
human nor the evidence sources and adds no runtime enforcement.

## Automatic Unchanged-Intent Redefinition

This section is the sole detailed owner of when that definition-reconciliation route runs without a user prompt and of the order it follows; `dude-feature-definition` owns protected intent, Spec Lead staging, parsed integrity, coordinator reconciliation, the non-open-drop pause, and its single `dropped-defective` exception. Only explicit `autonomous` Work with recovery opted in reaches the automatic route, and only in Lightweight. Eligibility needs fresh trusted Inspection evidence of either a deterministic contradiction or impossible gate causally traced to the current definition, which needs no artificial retry, or a current learning-governance conclusion that materially different implementation approaches cannot resolve the blocker. A viable alternative approach, or stale, ambiguous, wrong-target, or caller-asserted evidence, is ineligible. Guarded Work, non-Work flows, and ordinary explicit redefinition keep their existing prompts and behavior unchanged, and tracked targets still refuse before any helper or write.

The order is fixed. The Spec Lead stages its authorized half and semantic mappings, the coordinator composes the exact final four-path bytes with every reconciliation effect represented in them, deterministic validation proves identity, closed structure, and mapping shape only, and exactly one independent reviewer then judges those exact final bytes and mappings for outcome equivalence, complete equal-or-stronger obligations, task-scope and acceptance equivalence, decomposition basis, successor-check adequacy, and any proposed `dropped-defective` classification. No hash, canonical identity, or self-attestation establishes semantic equivalence, and a review bound to an earlier stage or different bytes is stale. Only those reviewed bytes may be applied, and only the coordinator composes or applies task, board, archive, history, reconciliation, and snapshot state.

Inside the atomic rollback boundary, one synchronous callback rereads and reparses all four paths, compares applied bytes, recomputes proposal identity, revalidates the review identity, and runs fresh lint and required verification. Any structural, identity, lint, or verification failure throws into rollback of all four paths; incomplete rollback stays a distinct hard failure with no restoration claim. Semantic review is never rerun after apply.

Work resumes only after that batch succeeds and any coordinator-owned derived lane snapshot has refreshed through its own all-or-restored boundary; a snapshot failure prevents resume and never joins the four-path transaction. Resume needs no second semantic review and no user prompt. Proposal-bound reviewer evidence about the blocker and decomposition feeds `## Autonomous Learning Governance`, which alone decides repeat, distinguishing evidence, and `no-progress-verified`; recovery budgets stay backstops and never substitute for it. This route adds no lane, command, persistent store, ledger, transaction engine, objective system, or quality reduction.

## Autonomous Learning Governance

This section is the sole detailed owner of repeat-triggered learning governance under explicit `autonomous` Work. Every other prompt surface carries only authority, deferral, evidence, and wrapper-use pointers. Guarded and non-Work states never enter this policy, never carry its fields, and retain their existing result, escalation, review, and close behavior. Governance creates no lane, no persistent store, no second ledger, and no user-facing command; the runtime reaches it only through the existing `inspect`, `authorize`, `complete`, `learn`, `transition`, and `audit` routes.

A deterministically repeated normalized completion result, retained result pair, or exact normalized approach is not an ordinary no-progress outcome. Retention comes first: hold the second unadmitted completion in the single hash-only `pendingCompletion` slot when applicable, bind one exact affected target in `learningGovernance` at `required`, and return `learning-required` before the completion is admitted as a task result. Never overwrite either slot: an occupied `learningGovernance` singleton fails closed as `learning-governance-conflict` and a conflicting `pendingCompletion` slot as `occurrence-retention-conflict`, while `learning-governance-capacity` stays reserved for derivable failed-approach-set excess alone. Free-form `same` or `equivalent` claims cannot create governance and fail closed as incomplete evidence.

Only trusted source evidence establishes a repeat. Verification and independent-review captures arrive through the existing Inspection source mechanism; a caller cannot submit one as an envelope body, and a stale, partial, duplicate, conflicting, wrong-target, or wrong-authority capture rejects. Finding equivalence uses the normalized basis — target, expected condition or governing rule, affected subject, failure class, and check definition — while each occurrence separately binds one reviewed attempt, its review evidence, its observed result, and its chronology. Equal bases across two distinct valid occurrences establish a repeat; equal full occurrence identities do not. A runtime-derived approach repeat follows the same rule and requires no reviewer finding.

Attempt ordinals are invocation-local budget counters. Retain distinct attempts by their existing identities, even when a fresh invocation reuses an ordinal. Authoritative lane-history order determines the earliest repeat and the complete failed-approach set through its triggering attempt; current-run capture order, ordinal magnitude, and identity hashes do not establish cross-invocation chronology. Preserve all historical event and capture bytes.

While the requirement is unresolved, refuse another attempt on the affected target and refuse generic escalation, no-progress, ordinary block, close, resolving status, task-boundary settlement, and ordinary controlled end before projection or mutation. Preserve the normalized result and its prior/current evidence and approach identities for later authoritative retention. This initial seal authorizes no selected alternative, learning resolution, target mutation, or controlled end.

Retention and projection travel as one bounded batch of at most 17 events; a normal completion batch carries exactly one approach event and zero through sixteen finding events. Project that same batch into existing current-run evidence and the exact authoritative lane history, then freshly reacquire and verify both surfaces. A missing, one-sided, stale, duplicate, wrong-target, or conflicting projection leaves governance unresolved and blocks every attempt, revisit, ordinary target disposition, and release of the evidence. Only the fully eligible outside-Work procedure in `## Explicit Manual Terminal Resolution` may authorize a separate manual close of its already projected `alternative-authorized` branch while retaining that branch unchanged; it does not resolve, reopen, release, rewrite, or satisfy this learning governance, and every ordinary Work or generic disposition remains sealed.

That branch sentence remains scoped to the original overflow path. The distinct
`### Post-Terminal Administrative Reconciliation` path may authorize only its
separately qualified current same-task administrative outcome after its complete
gate. It likewise leaves every retained learning record and old branch sealed,
unresolved, and unusable as live Work authority.

A learning review reads complete fresh task, run, attempt, approach, verification, review, lane-history, and assumption evidence, and compares each candidate alternative against the complete failed-approach set for that target and channel rather than the most recent attempt alone. Deterministic identity establishes material difference and binds the selected alternative to its discriminating check; model reasoning may judge only credibility inside that bounded evidence, and a disguised repetition is never materially different. When no credible alternative and no new distinguishing evidence exist, the complete no-alternative conclusion is projected, freshly verified, and re-inspected before `no-progress-verified`.

Permit order is fixed and acyclic, and no route returns to an earlier phase. `learn` records the learning result. `transition prepare-projection` then `transition verify-projection` retain and verify it. The selected-alternative branch then runs `transition bind-post-learning-inspection`; the no-progress branch runs `transition verify-no-progress`. Only afterwards may `transition issue-attempt-permit`, `transition issue-lane-permit`, and `transition commit-lane-receipt` run in that order, or `transition controlled-end` close the branch; ordinary Work reaches those routes only through the host adapter's semantic operations, which changes who names the route and never this order or any obligation here. Phase `projected` issues no permit and no controlled end.

Every Work-originated lane mutation passes through the active lane's own Work boundary with its exact permit and receipt. Autonomous Work never mutates a lane through that lane's ordinary CLI or a direct edit, and a caller-authored authorization, verdict, projection, receipt, or audit claim is not authority. Lightweight and tracked targets are governed identically; an absent or ambiguous tracked mapping fails closed, and ambiguous lane or ownership authority stops the invocation.

Irreducible hard stops and exhausted budgets keep immediate precedence. They stop the current unattended run rather than create governance, scheduling, or lane authority, and they never clear, resolve, or reclassify the learning requirement.

`transition controlled-end` is available only from `alternative-inspected`, after fresh post-learning Inspection and before attempt-permit issuance, or from `no-progress-verified`, after fresh no-new-distinguishing-evidence verification and before the lane no-progress disposition. It resolves the governance branch for audit while the target lane disposition stays pending and unchanged; it authorizes no attempt and applies no no-progress.

`transition resume-governance` restores or deterministically re-derives the requirement before any normal transition on the affected target. Where no governance projection was retained, the exact captured basis, occurrence, evidence, and chronology already in existing history remain authoritative and sufficient for that re-derivation. Re-derivation never rewinds a retained later or resolved branch. If governance is neither safely retained nor deterministically re-derivable, stop without releasing the required evidence.

`audit` reads existing current-run and authoritative lane history and never a second store. It reports in-progress or controlled-end learning governance from freshly reacquired evidence, including the affected target, trigger, governance status, target disposition, invocation outcome, and projection status. Named hard-stop reporting remains separate at the runner terminal chokepoint. No audit claims target completion, an ordinary block, a close, an attempted alternative, or an applied no-progress that did not occur.

Objective Registry evidence changes none of this. Inspection may validate a plan-owned registry and evaluation contract, but learning governance neither executes objective candidates nor creates an evaluation sequence or identity.

## Objective Registry Inspection Evidence

During autonomous Inspection, `normalizeDefinitionPlan` scans a plan-owned `ObjectiveRegistry`, validates its `EvaluationContract` entries, and carries any selected contract and registry hash as read-only definition evidence in the Inspection and model packet. No production route starts candidate execution, checkpoint lifecycle, retention gates, objective comparison, or sequence settlement from that evidence; ordinary Work continues through the same adapter operations and learning governance.

Existing optional `RunState.evaluationSequences` and `RunState.learningReviewRefs` remain validated and carried for state compatibility. Authorization still refuses an active or unsettled sequence, and a learning review may bind one already-valid uniquely matching sequence, but no current route creates one. Shared learning-review projection, ordinary versioned audit, and terminal halt reporting remain live.

## Iterate

For Lightweight, use `dude-lightweight-execution` to select, claim, block, close, render, log, and lint each task. For Tracked, use the installed tracked-execution skill to resume or select, claim, block, close, mirror, log, and lint. Route every implementation through `dude-generic-routing`; use `dude-verification-before-completion` and independent review as required by the lane. For checks prepared during implementation and the handover to verification and review, follow `dude-parallel-dispatch` `## Rules`; preparation never counts as the attempt's Tester result.

Autonomous Work entered directly or through Ship remains one coordinator-owned outer invocation.

Ship's pre-Work answerability ends when Work begins.

At a genuine human-only stop admitted under the existing Work policy, the coordinator uses `dude-work-intake` `## Needs You Handoff`. The reply returns to the responsible Work owner and does not revive a dead supervisor, grant continuation, change settlement or close authority, or trigger Git.

After bounded manual assistance resolves the current blocker, the same autonomous Work invocation remains active while the original coordinator supervisor, context, and retained invocation identity survive.

The recovered task still requires fresh verification, independent review, exact settlement, and closure.

A clean per-task `ended`/`task-settled` result is progress, not a whole-Work stop.

The active coordinator loop then selects the next ready task in the already-detected lane under the original target and normalized policy without another Work or Ship request.

The next task receives a fresh claim; prior task-scoped authority does not carry forward.

This continuation does not apply to guarded or other non-autonomous Work.

## Stops

**Unattended (autonomous) policy discipline:** Under the `autonomous` policy the loop keeps working through ready work and ends *only* when one of the closed-set stop conditions below applies. A progress report or milestone notice is never a stop and does not end the loop. No new stop reason is introduced; the closed set is fixed.

Successful per-task settlement is progress within the active invocation, not a whole-Work stop.

Verification failure, review rejection, unresolved blockage, or failed settlement or closure retains its existing outcome and never becomes successful continuation. Explicit pause or cancellation prevents automatic next-task selection. No-ready result, overall or recovery budget exhaustion, tool error, and every existing hard stop retain their existing precedence and behavior without continuation.

**Named, actionable halt:** Every unattended halt echoes exactly one closed-set reason and carries the affected target, the specific causing subject or condition from existing Inspection and evidence surfaces, and the next owner action — enough to act without reading runtime internals. `recovery.mjs` owns the reason and those fields; model reasoning only phrases them and establishes no stop, reason, or approval. Fail closed and report the halt as unresolved when a closed-set reason or any of that detail cannot be established from real evidence, rather than emitting a named-but-opaque or unnameable halt. The deterministic autonomous runner attaches this report once, at its single terminal chokepoint `finish(row)` in `host-adapter-runner.mjs` — a hard-stop terminal carries the resolved-or-explicitly-unresolved report, and a clean settlement (task settled, controlled end, or cancelled) carries none — so the runtime, not the model, owns whether and how a halt is reported.

Stop on the first natural boundary and report partial results, exact reason, and next action:

- `no ready task`
- `no ready Beads work`
- `task blocked: <classification>`
- `verification failed on <task-id>`
- `reviewer rejected <task-id>`
- `clarification required: <detail>`
- `two failed attempts on <task-id>`
- `ambiguous state: <detail>`
- `tool error: <detail>` — unverifiable or after acceptance; a qualifying pre-acceptance host incident that proves no effect is nonterminal
- `iteration limit reached (<N>)`

In an express run (`dude-work-intake` `### Express Shipping`), do not stop or cancel where Work would stop for the user's decision. A separate Reviewer run decides, and Work continues in the same invocation with its choice. Every other stop keeps its behavior and asks the user nothing.

Never silently retry a failed task or iteration.

## Boundaries

- Work is not a lane and never imports a feature, except through the active lane's close protocol.
- Do not edit user intent or definition artifacts in ordinary work. Only authorized unchanged-intent derived definition recovery may use the route above; return intent changes to the idea and explicit `define`.
- Never create new state, a lane, or a board; reuse canonical lane state and the unique owner log.
- No auto-commit, push, or other VCS mutation.
- Never bypass verification, independent review when required, or coordinator-only state and close authority.
- This continuation adds no command, mode, runtime, scheduler, daemon, registry, state store, or persistent continuation surface.

## Report

Use the active lane banner and coordinator `Action / Updated / Next / Blockers` shape. Report each iteration, verification/close result, stopped reason when applicable, warnings for limits above soft ceilings, and the next executable action.

If the Work invocation closed one or more tasks, apply the coordinator's `## Completion Closeout` contract exactly once in the same final response, including when later work in that invocation stops.
