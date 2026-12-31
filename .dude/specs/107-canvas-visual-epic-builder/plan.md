# Implementation Plan: Visual Epic and Dependency Builder in Canvas

## Technical Context

- **Language/Version**: ES2022 JavaScript, JSX, CSS, Node.js 24+, Markdown.
- **Primary Dependencies**: Canvas's existing React and shadcn/ui components. No new package.
- **Storage**: Numbered ideas (`epic: true`, `depends-on:` for the Epic's own features). Request files last only for the session.
- **Testing**: `node:test`, the Canvas browser suite, and one trial on a copy of this project.
- **Target Platform**: Canvas and its joined Dude session, with or without Beads.
- **Project Type**: Desktop extension, core script, and two skills.
- **Performance Goals**: Search and redraw locally. One request and one script run replace a separate agent capture for every title.
- **Constraints**: Canvas never writes ideas. No new endpoint, user command, or Epic record.

## Guardrail Check

Keep `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html` as adapted by
`.dude/specs/089-dude-canvas-redesign/spec.md` (FR-016, FR-018, FR-020 through FR-022, T004 and T006).
Follow `dude-pack-design-workflow`: retain variants, show patterns and limits, and send each round
to Canvas Review via `dude_needs_you` `preview` even if closed (Side chat: file link only).
Only Phase 2 waits for user approval of the exact mockup at `preview_path`. No new guardrails.

## Phase 1: Save one plan or edit (T001@e74b19ac)

### Two requests

In `src/extensions/dude/lib/needs-you.mjs`, extend `parseNewWorkBody` and `buildNewWorkPrompt`
for the tab, `LIFECYCLE_ACTIONS`, `parseLifecycleActionBody`, and `lifecyclePrompt` for the dialog.

| Request | Fields | Confirmation |
| --- | --- | --- |
| `POST /api/new-work/submit` | `mode: 'plan_epic'`, `action: 'save'`, `name`, `features`, optional text fields `goal` and `testScenarios` | `capture_only`, with the name as intent. Acknowledge `recognizes: 'capture'` with the reread Epic file and revision, or `unavailable` and the reason on failure. |
| `POST /api/actions/lifecycle` | `action: 'set-dependencies'`, exact `target` (idea or feature), `prerequisites` | Reread the target's links. No capture acknowledgment. |

Rows have an existing `ideaPath` or a new `title`. Each unfinished ordinary feature sends
`waitsFor`: its complete list of prerequisite slugs, inside and outside the Epic. Completed rows
and Epics omit it and keep their links. Keep `NEEDS_YOU_LIMITS.bodyBytes` (128 KiB) without a count cap.

Share `src/skills/dude-engine/lib/epic-links.mjs` (no Node imports) across page, parsers, and
script for row, text, slug, and loop checks. Count Unicode code points. Fold accents, lowercase,
and join runs of `[a-z0-9]` with hyphens. Name the title on empty or duplicate slugs, including
within the request. Never add a suffix.

In `canvas-server.mjs`, pass `staging` to `requestLifecycleAction` as to `submitNewWork`. After
send checks, `new-work-intake.mjs` writes the exact checked JSON to `request-<receiptId>.json` in
the session's temporary folder like `resolveSubmissionAttachments` (`wx`, `0600`). Add `requestPath`
to the literal prompt JSON. The page supplies no request path, marks, notes, or attachments.
Session shutdown removes the folder.

### One write

Extend 106's `set-dependencies.mjs` without changing its chat arguments or its `assertDependencies`
export. The coordinator runs `node .github/skills/dude-feature-definition/set-dependencies.mjs --root . --request <path>`
once, passing `requestPath` without copying the text. If the file is missing, say so and write nothing.

1. Recheck the file with `epic-links.mjs`, `inventoryLifecycleIdentities`, and `collectLifecycleItems`.
   Require clean identities, exact paths and owners, and a non-Closed target. As in `publish-first-capture.mjs`,
   allocate from `nextNumberValue` in selection order, Epic last. Refuse overflow past 999.
2. Give the new Epic only the `features` slugs. Replace each editable row's list with `waitsFor`,
   or in the dialog just the target's list with `prerequisites`. Empty clears the line. Keep marks.
   Run `assertDependencies` on the final graph for each new or changed item, passing its old
   links so a later closure doesn't force removal.
3. Skip unchanged files. `editIdea` changes only `depends-on:` and logs old and new values once.
   Use one `applyAtomicFileBatch` with original bytes or `missing`. Its larger size setting
   (`bound: 'upgrade'`) avoids the default 64-file ceiling. Verify inventory and run `dude-lint`
   inside the batch so either failure rolls it back.
4. Return created paths and links added or removed as JSON. On refusal, return the reason.

New files have `status: draft`, empty `spec_path:`, the usual headings, `None.` for assumptions,
and one UTC `brainstorm: Captured in Canvas.` log entry.

- **Feature:** `## Idea` is the title. In the managed notes write `Planned with the Epic “…”` or, for an ordinary item, `Planned for “…”`, using its title. Under `## Open Questions` put `1. What should this feature do?` and an indented blank `Answer:`.
- **Epic:** Start `## Idea` with the name. Append `Goal:` and `Test scenarios:` verbatim when supplied, including line breaks (FR-015). With only a name, ask `What should these features achieve together?` with a blank answer. Otherwise use `None.` for questions.

Update `dude-work-intake` (`Brainstorm`, `Explicit Capture And Deferral`) and `dude-feature-definition`
(`Dependencies And Epics`): these two Canvas actions count as explicit brainstorm requests. Run the
script once and report the result. Don't match, rewrite, delegate per item, define, or start work.
Keep the three card shortcuts.
In `dude-feature-definition`, state that an Epic's `Test scenarios:` are its combined check at definition.
If omitted, 106 still requires one. See `.dude/specs/106-lightweight-epic-authoring/spec.md`
FR-006 through FR-011, FR-014, and FR-017. Its T002 covers the copy when Beads is live.

## Phase 2: Apply the approved mockup (T002@0bc51fd9)

1. Pass all `rowsFor` rows from `app.jsx` to `FeatureView` and `NewWork`. Share a `FindWork`-style
   picker in `epic-builder.jsx`. Match titles case-insensitively and slugs before `Add`. Key by path,
   newest first per group. Clear and refocus after each pick. Use `row.epic` for matching marks in
   lists, rows, and the dialog: `Ico`'s stack and `Epic`, or one layer and `Feature`. Keep the word
   for screen readers when narrow. Scroll rows separately from about six on unless the window is very low.
2. In `new-work.jsx`, add `draft.epic`, its tab, `payloadFor`, and `ModeFooter` with `Create Epic`
   as the only send. Keep `Name` errors and FR-002 help visible with `FieldDescription`. The `Waits for`
   `Popover` keeps the other features in row order and checked outside items visible. Search adds
   matches from the full index. Initialize each `Checkbox` from `dependsOn`. Include edits in loop checks.
3. In `diagrams.jsx`, use `Dag` with `PrerequisiteGraph` arrows in `NewWorkContext` when wide,
   below the rows otherwise. Only for the builder's read-only `DagNode`s, pass the kind icon as
   `icon` on the left. Put the kind, stage with its icon, and any `Not in this Epic` label in `sub`.
   For nonblank `testScenarios`, use `Epic, with test scenarios` on the last node.
4. In `feature-view.jsx`, use `targetFor`, `lifecycleBlocker`, and the action result. Send a changed
   `prerequisites` set through `use-canvas-data.js`. Confirm only on a matching fresh read.
   Keep `IntentBlocks` and `.dude-prose`'s `pre-wrap` so scenario lines stay separate on the Epic's page.
5. Add the shared module to `build.test.mjs`'s `buildFixture`. Run `node scripts/dude-canvas-ui/build.mjs`
   before `node scripts/build-dev.mjs`. The current combined gzip size is 430,327 of 432,128 bytes.
   Raise the ceiling only by the smallest whole KiB needed to keep 1,024 bytes free. Record the
   measurement, update the pins, and correct the limit and both workflows in `docs/commands.md`.
