<!-- audit log: .dude/ideas/107-canvas-visual-epic-builder.md#coordinator-log -->
# Tasks: Visual Epic and Dependency Builder in Canvas

One test round and one independent review per task. After a fix, recheck only what changed.

## Phase 1: Save one plan or edit

- [ ] T001@e74b19ac [Shared] Extend `set-dependencies.mjs` to save the whole request at once. Add the two requests in `needs-you.mjs` and tell Dude how to handle them.

    Writers: `dude-pack-coding-coder` for the script, requests, and tests, and `dude-pack-authoring-skill-smith` for the rules. Follow `plan.md` Phase 1 for US1 and US2, FR-002, FR-005, FR-006, and FR-009 through FR-016. The mockup doesn't affect this task.

    Exact writer paths of `dude-pack-coding-coder`:
    - `.github/extensions/dude/lib/canvas-server.mjs` (generated)
    - `.github/extensions/dude/lib/needs-you.mjs` (generated)
    - `.github/extensions/dude/lib/new-work-intake.mjs` (generated)
    - `.github/skills/dude-engine/lib/epic-links.mjs` (generated, new)
    - `.github/skills/dude-feature-definition/set-dependencies.mjs` (generated)
    - `scripts/current-format-contract.test.mjs`
    - `src/extensions/dude/canvas-server.test.mjs`
    - `src/extensions/dude/lib/canvas-server.mjs`
    - `src/extensions/dude/lib/needs-you.mjs`
    - `src/extensions/dude/lib/new-work-intake.mjs`
    - `src/extensions/dude/needs-you.test.mjs`
    - `src/extensions/dude/new-work-intake.test.mjs`
    - `src/skills/dude-engine/lib/epic-links.mjs` (new)
    - `src/skills/dude-feature-definition/set-dependencies.mjs`
    - `src/skills/dude-feature-definition/set-dependencies.test.mjs`

    Exact writer paths of `dude-pack-authoring-skill-smith`:
    - `.github/skills/dude-feature-definition/SKILL.md` (generated)
    - `.github/skills/dude-work-intake/SKILL.md` (generated)
    - `src/skills/dude-feature-definition/SKILL.md`
    - `src/skills/dude-work-intake/SKILL.md`

    Acceptance:
    1. The script receives each checked request byte for byte through `requestPath`, including quotes, line breaks, 80-character titles, and 4,000 characters each in `goal` and `testScenarios`. Both prompts keep the literal JSON and send guards. Reject extra fields and wrong targets. Only the Epic gets a capture receipt. Sending alone confirms neither change.
    2. In `set-dependencies.test.mjs`, numbering continues above the highest idea or package, features first, Epic last. Each new feature names the target and has one unanswered question. Only the Epic gets the mark, exact feature list, and verbatim `Goal:` and `Test scenarios:` texts with line breaks (FR-015). Omitted fields leave no labels.
    3. A draft or defined item can add a new title, keep or remove a Closed link, or clear its list. `waitsFor` replaces the whole list, including outside slugs. An unchecked outside link disappears. Completed features and chosen Epics keep their links. Only changed ideas get one old/new log line. Unchanged links write nothing.
    4. A missing request file, oversized body or text, exhausted numbers, unknown items, a Closed target, new links to Closed items, self-links, and loops fail with a reason and no writes. Empty or duplicate slugs name the title. A forced lint failure restores all old bytes and removes all new files.
    5. `current-format-contract.test.mjs` checks the one-call rule, the reply, and that an Epic's `Test scenarios:` are its combined check. Chat and first capture tests pass, generated copies match, and lint reports zero failures.

## Phase 2: Apply the approved mockup

- [ ] T002@0bc51fd9 [US1] Build `Plan an Epic`, the live diagram, and the edit dialog at `Declared prerequisites`. Update the Canvas guide.
    deps: T001@e74b19ac

    Writers: `dude-pack-shadcn-specialist` for the pages, built assets, and pins, and `dude-pack-coding-coder` for the browser tests and guide. Follow `plan.md` Phase 2 for US1 and US2, FR-001 through FR-012, FR-016, and both visual criteria.

    Exact writer paths of `dude-pack-shadcn-specialist`:
    - `.github/extensions/dude/ui/assets/app.css` (generated)
    - `.github/extensions/dude/ui/assets/app.js` (generated)
    - `scripts/build-dev.test.mjs` (asset hash)
    - `scripts/dude-canvas-ui/build.test.mjs` (fixture, sizes, hashes, and limit)
    - `scripts/dude-canvas-ui/t011-browser.test.mjs` (asset hash)
    - `scripts/dude-canvas-ui/t012-installed-host.mjs` (asset hashes)
    - `src/extensions/dude/frontend/app.jsx`
    - `src/extensions/dude/frontend/diagrams.jsx`
    - `src/extensions/dude/frontend/epic-builder.jsx` (new)
    - `src/extensions/dude/frontend/feature-view.jsx`
    - `src/extensions/dude/frontend/new-work.jsx`
    - `src/extensions/dude/frontend/styles.css`
    - `src/extensions/dude/frontend/use-canvas-data.js`
    - `src/extensions/dude/ui/assets/app.css` (generated)
    - `src/extensions/dude/ui/assets/app.js` (generated)

    Exact writer paths of `dude-pack-coding-coder`:
    - `docs/commands.md`
    - `scripts/dude-canvas-ui/browser.test.mjs`

    Acceptance:
    1. In `browser.test.mjs`, picks clear only the query. Open precedes Completed, newest first in each. A slug match replaces `Add` with the eligible item. Check empty-list and `Name` reasons. The picker excludes Closed choices. `Waits for` always lists the other features in row order and checked outside links. Search finds other work. Untick an existing outside link. Both `Waits for` and the edit dialog show choices that would close a loop, even through outside items, disabled with `waits for this one`.
    2. US2 works on an ordinary item and an Epic down to zero links. `Save` needs a change. Closed items have no edit button. Both surfaces enforce text and request size limits, retain blocked or uncertain input without replay, and wait for read-back.
    3. Run US1 on a disposable copy of this project through the page, request file, and actual script. Export and Choose wait for 089, Export also for 102. Verify both arrows into Print, four drafts, and nine links. Neither Completed 089 nor Epic 102 has `Waits for`. Check 102 under `Not in this Epic` and outside the five-item `Workbench` group in both lanes (Beads fixture). Reopen the Epic and read the goal and both `Test scenarios` on separate lines (SC-001).
    4. Compare fresh screenshots with the approved mockup (VSC-001 and desktop). Try 30 rows in both views: only rows scroll unless the window is very low. Check matching layer/`Feature` and stack/`Epic` marks in rows, lists, and dialog. Screen readers get both words at narrow widths. Verify FR-007's left icon, second line, and `Epic, with test scenarios` in the builder only. Check visible checkboxes, summaries, help, themes, contrast, reflow, keyboard selection, and focus return (VSC-002, SC-002).
    5. Scope 099's `forbiddenRe` to the original panels. Keep their drafts and the card's three choices. The guide covers both actions. `build.test.mjs` and `build-dev.test.mjs` pass with matching generated assets and at least 1,024 compressed bytes free.
