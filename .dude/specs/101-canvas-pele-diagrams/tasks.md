<!-- audit log: .dude/ideas/101-canvas-pele-diagrams.md#coordinator-log -->
# Tasks: Pele Mermaid Diagram Engine

## Phase 1: Review drawings with text

- [x] T002@7be925d1 [US4] Let reviewers pause, mark, and send mockups with inline SVG text, including drawings laid out from measured labels. Detect changed text and keep all other refusals. Refuse Pause after wheel or pinch zoom.

    Scope: `plan.md` Phase 1, FR-015 through FR-017, SC-006. The Review check does not wait for mockup approval.

    Writer: Coder (`dude-pack-coding-coder`). Generate the four installed copies with the coordinator's scoped script.

    Exact writer paths:
    - `.github/extensions/dude/lib/review/data.mjs`
    - `.github/extensions/dude/ui/review/bridge.mjs`
    - `.github/extensions/dude/ui/review/engine.mjs`
    - `.github/extensions/dude/ui/review/inspector.mjs`
    - `docs/commands.md`
    - `scripts/dude-canvas-ui/browser.test.mjs`
    - `scripts/dude-canvas-ui/t012-installed-host.mjs`
    - `src/extensions/dude/lib/review/data.mjs`
    - `src/extensions/dude/review.test.mjs`
    - `src/extensions/dude/ui/review/bridge.mjs`
    - `src/extensions/dude/ui/review/engine.mjs`
    - `src/extensions/dude/ui/review/inspector.mjs`

    Acceptance:
    1. Run `DUDE_CANVAS_BROWSER_REQUIRED=1 node --test --test-concurrency=1 src/extensions/dude/review.test.mjs scripts/dude-canvas-ui/browser.test.mjs`, then `node scripts/dude-canvas-ui/t012-installed-host.mjs` with the updated engine checksum. Check Pause, Send, changed labels, the report's stated limit, and the remaining refusal messages. After wheel or pinch zoom, Pause must show the specified message without locking. Toolbar clicks and arrow keys must still replay.
    2. Use `scripts/dude-canvas-ui/send-from-webkit.mjs` to verify receipt of the report and marked image for 101 round 1 and 100 round 2 at `1200x800`, `1440x900`, and `989x728`. Compare all 128 files at `1200x800`: all 89 previous successes must still send. In Review, pause, mark, and send the current 101 mockup with its viewer open.

## Phase 2: Read and expand diagrams

- [x] T001@4fc71b2e [Shared] Apply the approved round 3 design: render fenced `mermaid` blocks with local Pele 1.13.0 on demand. Keep the source and one-line error fallback. On first open, load Expand's full-window viewer with zoom, pan, fit, keyboard controls, theme, PNG copy, and PNG/SVG downloads.
   deps: T002@7be925d1

    Scope: `plan.md` Phase 2, US1 through US3, FR-001 through FR-014 and FR-018 through FR-021. Leave Canvas's own diagrams unchanged.

    Writer order: Coder (`dude-pack-coding-coder`) first for the dependency, build, routes, tests, and documentation. Then `dude-pack-shadcn-specialist` alone edits the frontend reader, viewer, and styles. Generate both asset trees and the `.github` server copy; never edit them by hand.

    Exact writer paths:
    - `.github/extensions/dude/lib/canvas-server.mjs`
    - `.github/extensions/dude/ui/assets/app.css`
    - `.github/extensions/dude/ui/assets/app.js`
    - `.github/extensions/dude/ui/assets/app.js.LEGAL.txt`
    - `.github/extensions/dude/ui/assets/pele.js`
    - `.github/extensions/dude/ui/assets/viewer.js`
    - `docs/commands.md`
    - `scripts/build-dev.test.mjs`
    - `scripts/build-release.test.mjs`
    - `scripts/dude-canvas-ui/browser.test.mjs` (only if the new interface tests fit there better than in `t011-browser.test.mjs`)
    - `scripts/dude-canvas-ui/build.mjs`
    - `scripts/dude-canvas-ui/build.test.mjs`
    - `scripts/dude-canvas-ui/package-lock.json`
    - `scripts/dude-canvas-ui/package.json`
    - `scripts/dude-canvas-ui/t011-browser.test.mjs`
    - `scripts/dude-canvas-ui/t012-installed-host.mjs`
    - `src/extensions/dude/canvas-server.test.mjs`
    - `src/extensions/dude/frontend/markdown.jsx`
    - `src/extensions/dude/frontend/styles.css`
    - `src/extensions/dude/frontend/viewer.css`
    - `src/extensions/dude/frontend/viewer.mjs`
    - `src/extensions/dude/lib/canvas-server.mjs`
    - `src/extensions/dude/ui/assets/app.css`
    - `src/extensions/dude/ui/assets/app.js`
    - `src/extensions/dude/ui/assets/app.js.LEGAL.txt`
    - `src/extensions/dude/ui/assets/pele.js`
    - `src/extensions/dude/ui/assets/viewer.js`

    Acceptance:
    1. Rebuild and project in the order in `plan.md`. Refresh affected test pins from the final bytes.
    2. Run `node --test scripts/build-dev.test.mjs scripts/build-release.test.mjs` and the Canvas maintainer checks in `docs/commands.md`, including the explicit installed-host run.
    3. Verify SC-001 through SC-005 and VSC-001 through VSC-003 in WebKit and Chromium. Compare the built viewer with the approved preview and check keyboard and pointer controls, themes, and exported images.

## Lightweight Execution History

- dude-run-event: {"basis":{"action":"execute-task","assumptionIdentities":[],"evidenceAcquisitionIdentities":[],"materialInputs":{"checks":["verification"],"operations":["execute-task"],"targets":[".github/extensions/dude/lib/review/data.mjs",".github/extensions/dude/ui/review/bridge.mjs",".github/extensions/dude/ui/review/engine.mjs",".github/extensions/dude/ui/review/inspector.mjs","docs/commands.md","scripts/dude-canvas-ui/browser.test.mjs","scripts/dude-canvas-ui/t012-installed-host.mjs","src/extensions/dude/lib/review/data.mjs","src/extensions/dude/review.test.mjs","src/extensions/dude/ui/review/bridge.mjs","src/extensions/dude/ui/review/engine.mjs","src/extensions/dude/ui/review/inspector.mjs"]},"mechanismIdentities":[],"target":{"lane":"lightweight","specPath":".dude/specs/101-canvas-pele-diagrams/spec.md","taskKey":"T002@7be925d1"},"validationPlanIdentities":[],"version":1},"eventHash":"6de3017a53c5ba79459cb178b30dfe3d263dbb40b297650fd790a897f1d7e0a1","occurrence":{"attemptIdentity":"44959242d0772a6cfc431a5a04825232859b2e05cb76a07c4cf6aa488c8c63f0","authorizationEvidenceHash":"ad71c81bd8493e6f7c0655e2a32a544fed835ab64905942009d931f2cda5dab9","basisIdentity":"ffa4f758f8b91e0bd2219b437ab4a87af944170f468e1ca784365767133f600c","chronology":{"attemptOrdinal":1},"disposition":"accepted","resultIdentity":"c6494b115ee169bf99548e7c8861391d7538dc1248f43ed305a91ed460a88dc7","version":1},"occurrenceIdentity":"eeda131d34499d876b476c7bef28cb6c3ca54bf1593db83b245a8f93d811394c","reviewEnvelopeIdentity":"fbd32a8dbb2f04db467c119b564275ceb35e7fea6af059c497880efe37401445","target":{"lane":"lightweight","specPath":".dude/specs/101-canvas-pele-diagrams/spec.md","taskKey":"T002@7be925d1"},"type":"approach-occurrence","verificationEnvelopeIdentity":"2c0067552f66a268d08b2c14839832ec165a4c59f325e475a80a241816041c70","version":1}
- dude-run-event: {"basis":{"action":"execute-task","assumptionIdentities":[],"evidenceAcquisitionIdentities":[],"materialInputs":{"checks":["verification"],"operations":["execute-task"],"targets":[".github/extensions/dude/lib/canvas-server.mjs",".github/extensions/dude/ui/assets/app.css",".github/extensions/dude/ui/assets/app.js",".github/extensions/dude/ui/assets/app.js.LEGAL.txt",".github/extensions/dude/ui/assets/pele.js",".github/extensions/dude/ui/assets/viewer.js","docs/commands.md","scripts/build-dev.test.mjs","scripts/build-release.test.mjs","scripts/dude-canvas-ui/browser.test.mjs","scripts/dude-canvas-ui/build.mjs","scripts/dude-canvas-ui/build.test.mjs","scripts/dude-canvas-ui/package-lock.json","scripts/dude-canvas-ui/package.json","scripts/dude-canvas-ui/t011-browser.test.mjs","scripts/dude-canvas-ui/t012-installed-host.mjs","src/extensions/dude/canvas-server.test.mjs","src/extensions/dude/frontend/markdown.jsx","src/extensions/dude/frontend/styles.css","src/extensions/dude/frontend/viewer.css","src/extensions/dude/frontend/viewer.mjs","src/extensions/dude/lib/canvas-server.mjs","src/extensions/dude/ui/assets/app.css","src/extensions/dude/ui/assets/app.js","src/extensions/dude/ui/assets/app.js.LEGAL.txt","src/extensions/dude/ui/assets/pele.js","src/extensions/dude/ui/assets/viewer.js"]},"mechanismIdentities":[],"target":{"lane":"lightweight","specPath":".dude/specs/101-canvas-pele-diagrams/spec.md","taskKey":"T001@4fc71b2e"},"validationPlanIdentities":[],"version":1},"eventHash":"67c54c4fe98273f346f2c48e71e630a701b9a7973cafa1ed5b9cbb80bae5b2e1","occurrence":{"attemptIdentity":"6572e8ad91293e06f32cd2639dc02c2ab0f97207c71702c0c5a60610899e79c1","authorizationEvidenceHash":"f3fcb69a7204432854ae3577226b51838551db027157d375409d7a44371156a2","basisIdentity":"38262cb79caf67ba6248cec13a454945d7521a4eeb419e415eeb2920386275e8","chronology":{"attemptOrdinal":2},"disposition":"accepted","resultIdentity":"425192fcdf07cb480a74900c033ef2fc2aa884507e038d58283044e2a5734692","version":1},"occurrenceIdentity":"5f1f737395754ee53a310f49c4f3e6d1718f3461b5c4130b4394bdb610a23c2d","reviewEnvelopeIdentity":"eb73a1098572a3baf9b2de804298c01b14e8817a1967b81a990108915db7542e","target":{"lane":"lightweight","specPath":".dude/specs/101-canvas-pele-diagrams/spec.md","taskKey":"T001@4fc71b2e"},"type":"approach-occurrence","verificationEnvelopeIdentity":"c5c44762446f29d46e57250430e52375aa06d22df65381a0abb08f09698b7a3a","version":1}
