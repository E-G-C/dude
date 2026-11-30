# Raise the Node.js minimum to 24: implementation plan

Raise the current runtime floor in place, regenerate the affected delivery copies, and validate on Node 24. Keep this to three tasks; no supporting artifact or new runtime mechanism is needed.

**Owner:** `.dude/ideas/097-raise-node-minimum.md`
**Spec:** `.dude/specs/097-raise-node-minimum/spec.md`

## Technical Context

**Language/Version**: JavaScript ES modules on Node.js >=24. Existing Canvas JSX and compiled assets are unchanged.

**Primary Dependencies**: Node built-ins and existing pinned build dependencies. Keep all dependency versions, integrity data, and build targets; add no dependency or install step.

**Storage**: Existing package manifests and lockfile root records. Compose may update the existing install profile, and build-dev may reconcile the existing development-base-release record. No new state or schema.

**Testing**: Node's test runner, existing workflow/package contract tests, the qualifier's injected-version seam, the shadcn installer suite, Dude lint, Compose verification, and release validation. Dedicated Canvas browser acceptance is outside this feature's local verification scope.

**Target Platform**: Existing Linux, macOS, and Windows environments; Copilot extension hosts and the separately selected `node` on `PATH`. CI and release jobs use Node 24 only.

**Project Type**: Reusable bundle, maintenance scripts, extension runtime, and installed optional packs.

**Performance Goals**: Reduce the `validate` runtime matrix from two entries to one while retaining its checks and the separate browser job. Do not promise measured elapsed-time savings or add a benchmark system.

**Constraints**: Edit core in `src/`, pack source in `packs/`, and workflows/docs directly. Use build-dev and Compose for generated output. No new runtime guard, deadline-workaround removal, build retargeting, frontend change, or Node 26 CI job. Keep verification output outside the repository.

## Change inventory

The following inventory was checked against current source. `tasks.md` gives the complete exact writer sets, including tests and regeneration collateral.

| Surface | Change |
| --- | --- |
| `.github/workflows/ci.yml` | Change `validate`'s `['20', '22']` matrix to `['24']` and `canvas-browser`'s setup-node version to `'24'`. Keep the job structure, checks, permissions, browser command, and evidence upload. |
| `.github/workflows/release.yml` | Change both setup-node selections to `'24'`, including `sync-development-base-release`. Preserve release and write-back behavior. |
| `README.md`, `docs/setup.md` | State the single Node.js 24 minimum for the extension host and PATH helpers. Explain that an embedded host runtime and the PATH executable are separate. |
| `docs/commands.md`, `docs/reference.md` | Update maintenance/engine requirements, Canvas helper guidance, production capture's supported minimum, and CI/browser-job versions. Preserve historical runtime observations and the technical WebSocket capability note. |
| `src/skills/dude-bundle-upgrade/SKILL.md`, `src/skills/dude-lint/SKILL.md`, `src/skills/dude-engine/SKILL.md`, `src/skills/dude-compose/SKILL.md` | Update every current minimum statement to 24. Keep the distinction between ordinary project work and helpers that need a PATH executable without implying that an older extension host is supported. |
| `src/extensions/dude/lib/canvas-server.mjs`, `src/extensions/dude/lib/github-session.mjs`, `src/extensions/dude/lib/review/browser.mjs` | Update supported-runtime header comments to 24; change no runtime logic. |
| `src/skills/dude-lint/lint.mjs`, `src/skills/dude-compose/compose.mjs`, `src/skills/dude-compose/lib/pack-acquisition.mjs` | Update runtime header comments to 24. |
| `src/skills/dude-engine/lib/github-content.mjs`, `src/skills/dude-engine/lib/task-state.mjs`, `src/skills/dude-engine/lib/text.mjs`, `src/skills/dude-engine/lib/release-channel.mjs`, `src/skills/dude-engine/lib/tasks.mjs` | Update runtime header comments, including the split-line statement in `task-state.mjs`. |
| `src/skills/dude-bundle-upgrade/upgrade.mjs`, `src/skills/dude-bundle-upgrade/lib/release-source.mjs`, `scripts/release-base-sync.mjs`, `scripts/build-release.mjs`, `scripts/build-dev.mjs` | Update runtime header comments only. Leave the deadline helper and release/build behavior unchanged. |
| `src/extensions/dude/lib/bundle-upgrade.mjs` | Change only `20` to `24` in `START_FAILED`. No test currently pins that text; verify the exact string diff without adding a UI fixture. |
| `scripts/dude-a2a/qualify-collaboration.mjs` and its test file | Change the existing `host.node` threshold and diagnostic to 24. Use `previewQualification`'s existing `nodeVersion` injection to test 20, 22, 24, and 26 without running those runtimes or launching native collaboration. |
| `scripts/dude-canvas-ui/package.json`, `scripts/dude-canvas-ui/package-lock.json`, `scripts/dude-a2a/package.json`, `scripts/dude-a2a/package-lock.json` | Set each manifest's `engines.node` and each lockfile's `packages[""].engines.node` to `">=24"`. Change no dependency record. |
| `scripts/dude-canvas-ui/build.test.mjs`, `scripts/dude-a2a/build.test.mjs`, `scripts/release-base-sync.test.mjs`, `scripts/current-format-contract.test.mjs` | Update existing package/release pins, check lockfile-root agreement, and add bounded assertions for the single Node 24 CI matrix and both release selections. Reuse existing test files and workflow helpers. |
| `packs/shadcn/skills/dude-pack-shadcn-setup/setup.mjs`, `packs/shadcn/setup.test.mjs` | Update the existing missing-fetch message to 24 and cover that refusal through the current injected-fetch seam. There is no existing version-text pin. Keep fetch detection and installation behavior unchanged. |

## Preserve these facts and artifacts

- Keep `deadlineSignal` in `src/skills/dude-bundle-upgrade/lib/release-source.mjs`, its Node 20 explanatory comment, and the garbage-collection regression in `src/skills/dude-bundle-upgrade/upgrade.test.mjs`. The helper still has a production caller and works on the chosen baseline.
- Keep the `node20` target in `scripts/dude-a2a/build.mjs`, its build-test pin, and Canvas's test-only `node20` sandbox targets. Emitted syntax compatibility is separate from the supported runtime floor. Do not rebuild the working repository's runtime bundles or Canvas assets, or change their legal bytes and app-hash pins. Existing tests may exercise builders in disposable fixtures.
- Keep the dependency engines for `@a2a-js/sdk` in the A2A lockfile and `marked` in the Canvas lockfile. Those entries describe upstream packages, unlike `packages[""]`.
- Leave `packs/docsy/` and `packs/a2a/` unchanged. Preserve historical runtime captures and test fixtures, including the Node test-runner history in `native-observer.test.mjs` and `native-collaboration.test.mjs`.
- Retain the Node 22+ global-WebSocket capability messages in the Canvas harness and the corresponding `docs/commands.md` note. Node 24 meets that API floor. Make the adjacent documentation clear that Dude's supported minimum is 24; changing still-true harness diagnostics adds churn without improving this feature.

## Decisions and guardrail check

The accepted ledger fixes Node 24 for both host and PATH, with CI on 24 alone. Its basis is the user's final version choice, the leaner-project goal, and the coordinator's dated inspection of Copilot CLI 1.0.115-7. This plan does not create an automatic policy that follows future embedded-runtime changes.

Keep the existing matrix structure with one entry rather than restructuring the validation job. This is the smallest change that removes the retired runtime runs. Existing runtime checks change their threshold; adding a central version policy or a new startup guard would exceed the accepted intent.

The design lane does not apply: the accepted ledger permits only a numeric substitution in a server-owned failure string, with no open visual direction or interaction change. No frontend or mock work is authorized. Dedicated Canvas browser suites are not needed to verify that substitution; the existing `canvas-browser` CI job stays intact on Node 24. Ordinary unit discovery retains browser test files and their existing optional behavior.

Existing project and bundle guardrails cover source ownership, generated output, YAGNI, and verification. There are no new guardrail candidates. Keep the runtime rationale in this package and its ledger; an extra memory task is unnecessary, and this feature does not need another entry in `decisions.md`.

Feature 096's Node 20-only build-release follow-up becomes moot when Node 20 support ends. The evidence is in `.dude/ideas/096-configurable-pack-catalog.md`, in the 2026-11-30 T011 close and final follow-up events. Leave that history and its package unchanged; do not fix retired-runtime output truncation here. Other reported macOS failures are historical context only and require fresh comparison if they recur on Node 24.

## Delivery phases

1. **T001: Source changes.** Apply the bounded inventory, package-root edits, and focused regression updates together. Do not run workspace regeneration from this task.
2. **T002: Generated delivery.** Run `node scripts/build-dev.mjs`, then `node .github/skills/dude-compose/compose.mjs refresh shadcn --no-fetch`. The installed profile confirms shadcn membership. Use the rebuilt Compose with no custom `--source`; refresh only shadcn, not every installed pack.
3. **T003: Read-only acceptance.** Run the Node 24 validation sequence below against the reviewed result without changing workspace files.

Build-dev removes and rewrites the complete core tree, even when most bytes stay identical. T002 therefore lists every current core output, the shadcn agent and both skill files, and the conditional `.dude/metadata/development-base-release.md` and `.dude/metadata/profile.md` writers. The former may be written or removed by build-dev; the latter is maintained only through Compose. Neither grants permission to hand-edit metadata or unrelated pack records.

## Verification

### Focused source check

Run on Node 24. Exercise the changed package/workflow assertions, qualifier version cases, and missing-fetch refusal in the six test files listed for those changes. Before T002, filter tests to the affected source contracts; source/generated parity deliberately waits for regeneration. No native A2A run, external service, browser installation, or dependency install is needed.

The qualifier cases assert the `host.node` result and 24 wording, not overall qualification or permission. Versions 20 and 22 are invalid; 24 and 26 meet the existing minimum check. The Node 26 value is fixture data, not CI coverage. Compare the Canvas message byte-for-byte except for `20` -> `24`, and inspect the scoped source diff for unchanged guards, deadline handling, build targets, dependency records, and historical facts.

### Generation check

After both generation commands, verify source/generated parity for the changed core files and shadcn setup, the complete expected core output inventory, and unchanged compiled assets/legal files. Confirm the normal refresh leaves no pending shadcn source change and does not change unrelated membership or customization. Require root lint with zero failures.

### Node 24 acceptance

Record the actual Node version and platform. Use a disposable verification copy outside the repository containing the exact reviewed tree and its local Git history/tags, so build-dev sees the correct development-base provenance. Do not commit, push, change the working repository, or use a clean HEAD copy that omits the feature.

Run the five `ci.yml` `validate` checks:

1. **Dev-bundle drift:** run `node scripts/build-dev.mjs` in the copy and compare the complete pre/post path and byte inventories, including the conditional development-base record. With uncommitted feature changes, compare against the reviewed pre-test bytes; report this as local drift equivalence, not a literal clean-checkout CI run. Leave CI's clean/ignored-entry guards unchanged.
2. **Unit tests:** use explicit discovery, including packs and pruning dependencies, outputs, and Git data:

   ```bash
   find . -type d \( -name node_modules -o -name dist -o -name .git \) -prune -o -type f -name '*.test.mjs' -print0 | xargs -0 node --test
   ```

3. **Bundle lint:** run `node .github/skills/dude-lint/lint.mjs .`.
4. **Pack source verify:** run `node .github/skills/dude-compose/compose.mjs verify`.
5. **Product build and lint:** run `node scripts/build-release.mjs --out <absolute-external-release-directory>` and `node .github/skills/dude-lint/lint.mjs <absolute-external-release-directory>`. The output must be outside both the working repository and its verification copy.

Keep the normal dependency-free validation behavior; do not force required-browser or A2A rebuild modes. Report executed, failed, and skipped test counts. A recurring failure needs a same-Node-24, same-platform pre-change comparison before it can be called baseline; retain its evidence and report it as a failure, not coverage. Unexpected failures stop for normal Work handling. Do not repair them from T003.

Finish by checking the support-version inventory, retained exclusions, one-entry runtime matrix, and absence of verification residue in the working repository. Zero new test failures does not replace the required zero-failure lint, pack verification, release validation, and drift results.

## Risks

- Users on Node 20 or 22 must update the relevant host or PATH runtime. The two can differ, and no new guard guarantees an early uniform refusal.
- Node 26 and other later versions have no CI coverage. The observed embedded Node version is tied to one CLI release.
- Node 24 may expose a failure not seen in older evidence. Historical acceptance is not a pass for this feature.
- Regeneration touches more paths than the source diff. Unexpected output paths must stop for scope handling, not be hand-edited or silently added to a Work attempt.
