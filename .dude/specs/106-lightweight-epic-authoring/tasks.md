<!-- audit log: .dude/ideas/106-lightweight-epic-authoring.md#coordinator-log -->
# Tasks: Lightweight Epics and Dependency Authoring

## Phase 1: Mark, script, and Canvas

- [x] T001@7c1e94ab [US1] Mark Epics in the idea files. Add the script that checks and saves the mark and the dependencies, let the automatic repair keep both, group `Epics` in Canvas by the mark, and tell Dude when to record what.

    Writers: `dude-pack-coding-coder` for the scripts, the projection, the tests, and the guide, `dude-pack-shadcn-specialist` for `workbench.jsx`, the built assets, and their hashes, and `dude-pack-authoring-skill-smith` for the three skills. Follow `plan.md` Phase 1 for US1 and FR-001 through FR-016.

    Exact writer paths of `dude-pack-coding-coder`:
    - `.github/extensions/dude/lib/projection.mjs` (generated)
    - `.github/skills/dude-engine/lib/feature.mjs` (generated)
    - `.github/skills/dude-feature-definition/atomic-file-batch.mjs` (generated)
    - `.github/skills/dude-feature-definition/publish-first-capture.mjs` (generated)
    - `.github/skills/dude-feature-definition/publish-first-definition.mjs` (generated)
    - `.github/skills/dude-feature-definition/set-dependencies.mjs` (generated, new)
    - `.github/skills/dude-work/recovery.mjs` (generated)
    - `docs/commands.md`
    - `scripts/current-format-contract.test.mjs`
    - `scripts/dude-canvas-ui/browser.test.mjs`
    - `src/extensions/dude/lib/projection.mjs`
    - `src/extensions/dude/projection.test.mjs`
    - `src/extensions/dude/work-index.test.mjs`
    - `src/skills/dude-engine/lib/feature.mjs`
    - `src/skills/dude-engine/lib/feature.test.mjs`
    - `src/skills/dude-feature-definition/atomic-file-batch.mjs`
    - `src/skills/dude-feature-definition/atomic-file-batch.test.mjs`
    - `src/skills/dude-feature-definition/publish-first-capture.mjs`
    - `src/skills/dude-feature-definition/publish-first-capture.test.mjs`
    - `src/skills/dude-feature-definition/publish-first-definition.mjs`
    - `src/skills/dude-feature-definition/publish-first-definition.test.mjs`
    - `src/skills/dude-feature-definition/set-dependencies.mjs` (new)
    - `src/skills/dude-feature-definition/set-dependencies.test.mjs` (new)
    - `src/skills/dude-work/recovery.mjs`
    - `src/skills/dude-work/recovery.test.mjs`

    Exact writer paths of `dude-pack-shadcn-specialist`:
    - `.github/extensions/dude/ui/assets/app.css` (generated, if it changes)
    - `.github/extensions/dude/ui/assets/app.js` (generated)
    - `scripts/build-dev.test.mjs` (asset hash only)
    - `scripts/dude-canvas-ui/build.test.mjs` (asset sizes and hashes only)
    - `scripts/dude-canvas-ui/t011-browser.test.mjs` (asset hash only)
    - `scripts/dude-canvas-ui/t012-installed-host.mjs` (asset hash only)
    - `src/extensions/dude/frontend/workbench.jsx`
    - `src/extensions/dude/ui/assets/app.css` (generated, if it changes)
    - `src/extensions/dude/ui/assets/app.js` (generated)

    Exact writer paths of `dude-pack-authoring-skill-smith`:
    - `.github/skills/dude-feature-definition/SKILL.md` (generated)
    - `.github/skills/dude-lightweight-execution/SKILL.md` (generated)
    - `.github/skills/dude-lint/SKILL.md` (generated)
    - `src/skills/dude-feature-definition/SKILL.md`
    - `src/skills/dude-lightweight-execution/SKILL.md`
    - `src/skills/dude-lint/SKILL.md`

    Acceptance:
    1. In `feature.test.mjs`, only `epic: true` is valid. In `set-dependencies.test.mjs` and `publish-first-capture.test.mjs`, a name without an idea, the item itself, a loop, and a new dependency on a Closed item are refused with a reason, and no byte changes. A dependency on an item that was closed later stays, and it can be removed (FR-008 through FR-011).
    2. In `set-dependencies.test.mjs`, the script changes a draft and a defined idea, with the log inside and after the managed region. Only the two lines and one new log line differ. The same values write nothing, and a lint failure after the write restores every byte (FR-006, FR-007, FR-011).
    3. In `atomic-file-batch.test.mjs` and `recovery.test.mjs`, a definition with `depends-on:`, `epic: true`, and its log after the managed region can be repaired. A repair that changes one of the two lines is refused, and a log inside the region still works. `publish-first-definition.test.mjs` refuses a changed `epic:` line (FR-012, FR-013).
    4. In `projection.test.mjs` and `work-index.test.mjs`, an item has the same mark with and without a Beads board, also as a draft. In `browser.test.mjs`, `Epics` has one group for each marked item with exactly its own features, an item in two Epics is in both groups, and an ordinary item with a dependency has none. The three old texts are gone (FR-015, FR-016). `build.test.mjs` and `build-dev.test.mjs` pass, with at least 1,024 bytes free.
    5. `scripts/current-format-contract.test.mjs` pins the new rules for Dude (FR-001 through FR-006, FR-014). Every generated copy matches its source, lint reports 0 failures, and the 35 dependencies in `.dude/ideas/` are unchanged.

## Phase 2: Copy to Beads

- [x] T002@d52b08f6 [US2] Copy Epics, features, tasks, and dependencies from the ideas to Beads with one script that makes only the missing changes. It replaces `plan-import` and the manual commands.
    deps: T001@7c1e94ab

    Writers: `dude-pack-coding-coder` for the code, the tests, and the guide, and `dude-pack-authoring-skill-smith` for the two skills of the pack. Follow `plan.md` Phase 2 for US2 and FR-017 through FR-026.

    Exact writer paths of `dude-pack-coding-coder`:
    - `docs/commands.md`
    - `docs/reference.md`
    - `docs/workflow.md`
    - `packs/beads/pack.md`
    - `packs/beads/skills/dude-pack-beads-workflow/beads.mjs`
    - `packs/beads/skills/dude-pack-beads-workflow/beads.test.mjs`
    - `packs/beads/skills/dude-pack-beads-workflow/copy-ideas.mjs` (new)
    - `packs/beads/skills/dude-pack-beads-workflow/copy-ideas.test.mjs` (new)
    - `scripts/current-format-contract.test.mjs` (only if a pin needs it)

    Exact writer paths of `dude-pack-authoring-skill-smith`:
    - `packs/beads/skills/dude-pack-beads-spec-import/SKILL.md`
    - `packs/beads/skills/dude-pack-beads-workflow/SKILL.md`

    Acceptance:
    1. In `copy-ideas.test.mjs`, a small stand-in for `bd` keeps the board in a file. An Epic with two features, an item that needs the Epic, and a draft that a defined item needs give the entries, links, texts, and states of the table in `plan.md`. Without `--write`, the board stays as it is. A second run makes no change, and two empty boards end up the same (FR-018 through FR-021, FR-023, SC-004).
    2. `copy-ideas.test.mjs` also starts from a board that `plan-import` filled. The script takes over the old entry and the tasks and creates none of them twice (FR-025).
    3. `copy-ideas.test.mjs` also covers changes: a feature leaves the Epic, a dependency is dropped, the mark is removed and set again, the last task is closed, and a finished item gets a new task. Each one changes only what it should. The states of tasks and an issue that someone else created stay. Each reason to stop that Phase 2 names leaves the board as it is (FR-022 through FR-024, FR-026).
    4. The `Tester` goes through the trial in `plan.md` with the real Beads 1.4.2 and gets every right result (SC-003).
    5. `plan-import` is gone from the code, the rules, and the docs, and the rules say when the script runs (FR-017). `beads.test.mjs` and `scripts/current-format-contract.test.mjs` pass. `compose verify` and lint report 0 failures.

## Lightweight Execution History

- dude-run-event: {"basis":{"action":"execute-task","assumptionIdentities":[],"evidenceAcquisitionIdentities":[],"materialInputs":{"checks":["verification"],"operations":["execute-task"],"targets":[".github/extensions/dude/lib/projection.mjs",".github/extensions/dude/ui/assets/app.css",".github/extensions/dude/ui/assets/app.js",".github/skills/dude-engine/lib/feature.mjs",".github/skills/dude-feature-definition/SKILL.md",".github/skills/dude-feature-definition/atomic-file-batch.mjs",".github/skills/dude-feature-definition/publish-first-capture.mjs",".github/skills/dude-feature-definition/publish-first-definition.mjs",".github/skills/dude-feature-definition/set-dependencies.mjs",".github/skills/dude-lightweight-execution/SKILL.md",".github/skills/dude-lint/SKILL.md",".github/skills/dude-work/recovery.mjs","docs/commands.md","scripts/build-dev.test.mjs","scripts/current-format-contract.test.mjs","scripts/dude-canvas-ui/browser.test.mjs","scripts/dude-canvas-ui/build.test.mjs","scripts/dude-canvas-ui/t011-browser.test.mjs","scripts/dude-canvas-ui/t012-installed-host.mjs","src/extensions/dude/frontend/workbench.jsx","src/extensions/dude/lib/projection.mjs","src/extensions/dude/projection.test.mjs","src/extensions/dude/ui/assets/app.css","src/extensions/dude/ui/assets/app.js","src/extensions/dude/work-index.test.mjs","src/skills/dude-engine/lib/feature.mjs","src/skills/dude-engine/lib/feature.test.mjs","src/skills/dude-feature-definition/SKILL.md","src/skills/dude-feature-definition/atomic-file-batch.mjs","src/skills/dude-feature-definition/atomic-file-batch.test.mjs","src/skills/dude-feature-definition/publish-first-capture.mjs","src/skills/dude-feature-definition/publish-first-capture.test.mjs","src/skills/dude-feature-definition/publish-first-definition.mjs","src/skills/dude-feature-definition/publish-first-definition.test.mjs","src/skills/dude-feature-definition/set-dependencies.mjs","src/skills/dude-feature-definition/set-dependencies.test.mjs","src/skills/dude-lightweight-execution/SKILL.md","src/skills/dude-lint/SKILL.md","src/skills/dude-work/recovery.mjs","src/skills/dude-work/recovery.test.mjs"]},"mechanismIdentities":[],"target":{"lane":"lightweight","specPath":".dude/specs/106-lightweight-epic-authoring/spec.md","taskKey":"T001@7c1e94ab"},"validationPlanIdentities":[],"version":1},"eventHash":"d55496034aaf295837330c2fcd0980d1eb871fa25de34804c4fa6528f713dfb5","occurrence":{"attemptIdentity":"085ffd732a4c441ce2102585935f015cd791cbcfef44057123b52f9dd721ba29","authorizationEvidenceHash":"7c265c95c5a3456b482157e75fa69687dd3de437a068a9916e7f9ef709fa8057","basisIdentity":"af284de82380c6f7098cc685529aa8ba3eed63459ada6cd45ef3322b92511bb2","chronology":{"attemptOrdinal":1},"disposition":"accepted","resultIdentity":"dbaa1ded8874efcbf34c25d15882231385c7c90b8db1a8afb124422c0d1e84fc","version":1},"occurrenceIdentity":"39ad07e1104c81bb129feec804f95068f2e3cae4635a4c0a29b03ca8c8eeb9a0","reviewEnvelopeIdentity":"222c1b1b6c21db8bd83b0a3ef912c91e6b13f3e4f0d2c206f2d2c4a182767b8b","target":{"lane":"lightweight","specPath":".dude/specs/106-lightweight-epic-authoring/spec.md","taskKey":"T001@7c1e94ab"},"type":"approach-occurrence","verificationEnvelopeIdentity":"7be17100adc68c356e4b41147b3a52c593b3ae2f5a69710d9043f59f8fc2b55d","version":1}
- dude-run-event: {"basis":{"action":"execute-task","assumptionIdentities":[],"evidenceAcquisitionIdentities":[],"materialInputs":{"checks":["verification"],"operations":["execute-task"],"targets":["docs/commands.md","docs/reference.md","docs/workflow.md","packs/beads/pack.md","packs/beads/skills/dude-pack-beads-spec-import/SKILL.md","packs/beads/skills/dude-pack-beads-workflow/SKILL.md","packs/beads/skills/dude-pack-beads-workflow/beads.mjs","packs/beads/skills/dude-pack-beads-workflow/beads.test.mjs","packs/beads/skills/dude-pack-beads-workflow/copy-ideas.mjs","packs/beads/skills/dude-pack-beads-workflow/copy-ideas.test.mjs","scripts/current-format-contract.test.mjs"]},"mechanismIdentities":[],"target":{"lane":"lightweight","specPath":".dude/specs/106-lightweight-epic-authoring/spec.md","taskKey":"T002@d52b08f6"},"validationPlanIdentities":[],"version":1},"eventHash":"08eed25f8cf7e319b8faf3baf68dd271f8a357fe96967ed7e3661adb47980ebf","occurrence":{"attemptIdentity":"d0ff17b73d29e31f7e2f6eb55eebec98602cf17675dc490c02b9f66d0d3fc58a","authorizationEvidenceHash":"ba46c68810ee825e83d1719838e94fc64ed9ac2da49f59a4012afd2115a6f719","basisIdentity":"1fc6f427c28b236572e5427363eb6fea329a96686ab35e73717fabb350f9ac0e","chronology":{"attemptOrdinal":2},"disposition":"review-rejected","resultIdentity":"5fe0c456647909ddf8f95e1e886d33f6f62105045aa883ed1bc1e80f946c8480","version":1},"occurrenceIdentity":"e99670695c6d895ed3c137f6299bfcebc472965d0a3d76c8731213a0abcc0195","reviewEnvelopeIdentity":"58c1ea61d644aa05c300e6c1b2885c32495d1d32634ce3a278bd354fc4ae8f90","target":{"lane":"lightweight","specPath":".dude/specs/106-lightweight-epic-authoring/spec.md","taskKey":"T002@d52b08f6"},"type":"approach-occurrence","verificationEnvelopeIdentity":"7d75cbd236204af63f6072c398ffe43c3b55120fd9bb5086332636bc68c3c36d","version":1}
- dude-run-event: {"basis":{"checkDefinitionIdentity":"7ace5656baed4f4b5779792a6c9cd0ca3b9cbe511a793adb1dda928baccedb63","expectation":{"identity":"ca208c42280af21da16255d0ca51d457d5702d130d5f8592ef584fad3439c401","kind":"governing-rule"},"failureClass":"false-duplicate","subjects":["packs/beads/skills/dude-pack-beads-workflow/SKILL.md:183-200","packs/beads/skills/dude-pack-beads-workflow/beads.mjs:521-530","packs/beads/skills/dude-pack-beads-workflow/copy-ideas.mjs:86-91"],"target":{"lane":"lightweight","specPath":".dude/specs/106-lightweight-epic-authoring/spec.md","taskKey":"T002@d52b08f6"},"version":1},"eventHash":"6c43d0ea362e689ad1b202d3ce36f37cc7180a2bd43dade8053168fb9ca98cc9","occurrence":{"attemptApproachBasisIdentity":"1fc6f427c28b236572e5427363eb6fea329a96686ab35e73717fabb350f9ac0e","attemptIdentity":"d0ff17b73d29e31f7e2f6eb55eebec98602cf17675dc490c02b9f66d0d3fc58a","basisIdentity":"b27f5f20e49c8ada0811b3978991a21b6194634c72c77464360f2ca253547580","chronology":{"attemptOrdinal":2,"reviewOrdinal":1},"findingIdentity":"775924f46d1368297df8847b44c5cafd11b4c43e5371214cd68f52958032d30f","observation":{"identity":"2d7f548f9fa6ed0f13f02d8768abd473d47e201ef5e77aa17d62b3579474247b","kind":"observed-evidence"},"reviewEnvelopeIdentity":"58c1ea61d644aa05c300e6c1b2885c32495d1d32634ce3a278bd354fc4ae8f90","version":1},"occurrenceIdentity":"68ca130dc353850e3d434431b96660ea829e5f60e1e80ea8ca31827dac37cee2","sourceCaptureIdentity":"f3b44f13405e23133130cbd60dd9fd435559cf482e7c6ac4058efba6c12562bf","target":{"lane":"lightweight","specPath":".dude/specs/106-lightweight-epic-authoring/spec.md","taskKey":"T002@d52b08f6"},"type":"finding-occurrence","version":1}
- dude-run-event: {"basis":{"action":"address-review","assumptionIdentities":[],"evidenceAcquisitionIdentities":[],"materialInputs":{"checks":["review","verification"],"operations":["address-review"],"targets":["docs/commands.md","docs/workflow.md","packs/beads/skills/dude-pack-beads-spec-import/SKILL.md","packs/beads/skills/dude-pack-beads-workflow/SKILL.md","packs/beads/skills/dude-pack-beads-workflow/beads.mjs","packs/beads/skills/dude-pack-beads-workflow/beads.test.mjs","packs/beads/skills/dude-pack-beads-workflow/copy-ideas.mjs","packs/beads/skills/dude-pack-beads-workflow/copy-ideas.test.mjs"]},"mechanismIdentities":[],"target":{"lane":"lightweight","specPath":".dude/specs/106-lightweight-epic-authoring/spec.md","taskKey":"T002@d52b08f6"},"validationPlanIdentities":[],"version":1},"eventHash":"2da43bd79cdd81a903acdebe72f588959b0b227b2fe875f3891bc0fdf14ccc65","occurrence":{"attemptIdentity":"fd3c99fac13acd4b5c969d2efd365c6d2e84a06a0745b479f2ee423cdc10425d","authorizationEvidenceHash":"45248e229b98d506f33d407144107e5842c18706274b549da2ebe1ffe00ffb58","basisIdentity":"018646912dd308829d68cd688f3e5ea3855905941cfb8ee470370f8b3b76511f","chronology":{"attemptOrdinal":3},"disposition":"accepted","resultIdentity":"a56f3e0fc2094baccd4cd40866e5d40febdfb33e5b08c48cacbe982859b24f45","version":1},"occurrenceIdentity":"0909b7e5f0404e0eef80640754c331c79444d362f679bcc1e58692d1a31b2983","reviewEnvelopeIdentity":"07b57fefd603946010d454cfb00264b0d5e9fd2fe2b6dc63175643fbeb028115","target":{"lane":"lightweight","specPath":".dude/specs/106-lightweight-epic-authoring/spec.md","taskKey":"T002@d52b08f6"},"type":"approach-occurrence","verificationEnvelopeIdentity":"a2cf98975b1588481e6ff11e13cd983bd090675208cd56deffe2ef20c1822498","version":1}
