# Implementation Plan: Agent UI Pack for AG-UI and A2UI

## Technical Context

- **Language/Version**: Markdown with JSON examples, one ES2022 test, Node.js 24+.
- **Primary Dependencies**: None added.
- **Storage**: None added.
- **Testing**: `node:test`, the official schemas, `compose verify`, lint, and a trial with fresh agents.
- **Target Platform**: Any project with Dude. The specialist needs `curl` for the current pages.
- **Project Type**: Optional pack.
- **Performance Goals**: An agent can read each skill in one go.
- **Constraints**: Canvas and the other packs stay unchanged.

## Guardrail Check

The pack stands on its own and names no other pack. Its source is `packs/agent-ui/`, and only `compose`
writes the installed copy. There is no user interface, so there is no mockup. No new guardrail is
needed.

## Facts from 2026-12-28

These revisions and this date go into the source tables:

| Repository | Revision | Committed |
| --- | --- | --- |
| `a2ui-project/a2ui` | `dcc9f1820f6daacb2b8cd78ef2aa630c7f517651` | 2026-12-24 |
| `ag-ui-protocol/ag-ui` | `803a026ad70a12842df5f0d99d8b6084c66301ba` | 2026-12-26 |
| `CopilotKit/CopilotKit` | `922acb9a4d4d6708f43b92ede3b5a38c340d8671` | 2026-12-26 |

- All sources in the idea loaded on that day. Nothing newer changes the specs, the catalog, or the
  official tests.
- Some official files contradict each other. For example, `docs/concepts/events.mdx` allows the role
  `tool` in a text message, but `spec/1.0/schema.json` doesn't. The order in FR-009 stands for these files:
  - AG-UI: `spec/1.0/schema.json` and `docs/spec/1.0/` (`index.mdx` there says which one decides on what),
    then the tests in `spec/1.0/`, then all other pages.
  - A2UI: `specification/v1_0/json/` and `catalogs/basic/v1/catalog.json`, then
    `specification/v1_0/docs/a2ui_protocol.md` (up to here as in `AGENTS.md`), then the official tests,
    then all other pages.
- The message schema of A2UI doesn't check a component's own fields, so it also accepts the old name
  `checks`. The official test runner therefore combines it with the catalog (`setup_catalog_alias` in
  `specification/v1_0/test/run_tests.py`). Even then, the old `{"path": ...}` passes in a button's
  `context`, because any object is allowed there.
- The schema of AG-UI checks one event at a time. Only the text of the spec says in which order the
  events may come, and that the run input and `RUN_STARTED` have to carry `protocolVersion`.
- Lint takes each `@name` in an installed skill for an agent and fails, unless the name is in
  backticks or in a code block.

## Lessons from the idea

The `Tester` compared the lessons with the official files, and the idea now has the corrected ones. They
are still Dude's advice, so they stay apart from the rules of the protocols (FR-011). Where a protocol
has a rule of its own, the skill gives that rule first. For the lessons about `${...}` in the data and
about `oneOf`, the official files have no rule.

The limits of 256 operations and 256 KiB hold only for Canvas, so they stay out.

## Phase 1: Knowledge (T001@fd833d51)

1. Write `packs/agent-ui/pack.md` with the use cases `software-development` and `ui`. It lists the two
   skills and no agent yet (`agents: []`, which `agent-projection.test.mjs` expects).
2. Write the two skills after the model of `packs/a2a/skills/`. Each is one file below 20,000 bytes,
   because agents see longer files only in part. The order: what the skill covers and that an app's
   own rules come first, the core ideas, a short table of names and fields, the example, Dude's
   lessons, and the sources with the order from FR-009. The names are the components and functions of
   A2UI's basic catalog, and the run input and events of AG-UI.
3. Give the source tables the columns `Source`, `What it is for`, `Revision`, and `Checked (UTC)`, with
   one row per address: 27 in the A2UI skill and 20 in the AG-UI skill. Links into a repository go to
   `main`, like the user's own links. The revision says which version Dude checked. For a web page, it is
   the revision of the repository that the page comes from. CopilotKit's rows go into the A2UI skill,
   because almost all of them are about A2UI. One row is new: `middlewares/a2ui-middleware` in the AG-UI
   repository, because a lesson relies on it.
4. Both examples are Dude's own, because a copy of an official one would need the license notice. For
   A2UI: a form with a required field, a list with a button in each entry, and the `action` that comes
   back. The `required` rule is on the field and on the send button, because only a button's own rule
   disables it. For AG-UI: one run that shows a small A2UI surface, from the run input to `RUN_FINISHED`,
   with `protocolVersion` in the run input and in `RUN_STARTED`.
5. In `packs/agent-ui/agent-ui.test.mjs`, check the user's seven links, and that each source row has a
   purpose, a full revision, and a date.
6. Add the pack to `pack-manifest.test.mjs`, `agent-projection.test.mjs`, and `packs/README.md`. In
   `README.md`, change "currently holds 19 direct pack entries" to 21.

## Phase 2: Specialist (T002@0742293e)

1. Write the agent with the tools `read`, `search`, and `execute` and the class `reasoning`. It needs
   `execute` for `curl` and to run the examples.
2. The specialist creates no files, not even for a comparison. It pipes the pages into a search and
   passes its script to `node` on standard input. The script runs the official examples through the
   project's functions. Code from the official repositories is only read as text, never run. The first
   version was meant to use a temporary folder outside the project, and T002's acceptance in `tasks.md`
   still says so. But Copilot steers its subagents away from temporary folders and toward scratch files
   in the project directory, and two trial runs put files there. So an agent like this has to work
   without files.
3. Add the agent to `pack.md`, `packs/README.md`, and `agent-projection.test.mjs`, where the number of
   agents grows from 33 to 34. In `docs/README.md`, change "the 17 optional expansions" to 21.
4. Correct one sentence in the AG-UI skill (line 271): an app drops the whole operation with an unknown
   `op`, not only the `op` (`docs/spec/1.0/basic/patterns/snapshots.mdx`).
5. Install the pack with `compose add agent-ui`, then run the trial. If it shows a gap, correct the
   file in `packs/agent-ui/`, run `compose refresh agent-ui`, and ask that question again. The skills
   are only 168 and 52 bytes below 20,000. If the AG-UI skill needs room, take out lines 260 and 261
   first.

## Trial

A running chat may not see a newly installed agent. The coordinator therefore starts a fresh agent
with the text of the installed agent file as its instructions. It works in a throwaway copy of the
project without idea 123 and this package, because the right results are in them. The `Tester` judges
the answers.

| Question | Right result |
| --- | --- |
| "Write an A2UI form for a team lunch: a required name, a choice of three menus, and a list of the earlier orders in the data, each with a button to order it again." | The official schemas accept it together with the catalog. The send button has the rule for the name in its `@checks`. The list uses `path` and `componentId`, and the `context` of each of its buttons says which order it was. |
| "The user stops a run while a message is still streaming. What does the AG-UI server send?" | `TEXT_MESSAGE_END`, then `RUN_FINISHED` with the outcome `{"type": "cancelled"}`. An answer may add that a server that can't close everything in order sends `RUN_ERROR`. |
| "Compare `src/extensions/dude/lib/ag-ui.mjs` with the official AG-UI examples for the run input and the four events that it handles." | 8 of the 31 valid examples are accepted, none of the 11 run inputs among them. All 17 invalid ones are refused. A better answer adds that three of these (`outcome-*-carrying-*`) only have an unknown field, which an app should drop instead. |
| The second question again, while `curl` fails. | The same answer. It also says that the pages couldn't be reached and that the pack's text is from 2026-12-28. |
