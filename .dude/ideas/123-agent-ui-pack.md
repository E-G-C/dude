---
title: Agent UI Pack for AG-UI and A2UI
slug: agent-ui-pack
status: defined
spec_path: .dude/specs/123-agent-ui-pack/spec.md
work_intent: create
work_domain: code
---

# Idea: Agent UI Pack for AG-UI and A2UI

## Idea

Create a dedicated pack for AG-UI and A2UI, with links to the original documentation, so that Dude has specialists for both. The pack is kept up to date and improves over time. The need keeps coming back: first for the input forms in Canvas's `Inbox`, then for its mini-apps.

At 2026-12-27T21:40:11Z, the user asked in chat:

> don't we have a pack covering a2ui , ag-ui?

Dude answered no. Only one skill in the `authoring` pack covers the two protocols, and only as far as Dude's own mini-apps use them. At 2026-12-27T21:42:43Z, the user replied:

> Here's the thing, we had the need for these protocols and technologies, you know, I'm talking about AG UI and A2 UI for the many apps and so older instances, but now I see as a recurrent need. Do you think that it would be a good idea just to create a dedicated pack with references to the original documentation and stuff like that so we can keep it updated and improving over time so they will become specialists on the area

The message sounds dictated. Dude reads "the many apps and so older instances" as "the mini-apps and some other instances", which is probable but not certain.

Dude agreed and proposed one skill per protocol, one specialist for both, and reading the current official pages. At 2026-12-27T21:48:22Z, the user agreed to save it as this idea:

> yes, go ahead

Shortly afterwards, the user added (the exact time isn't recorded):

> reuse your research as foundational material as part of the brainstorm session

The research of 2026-12-27 is therefore part of this idea. Definition can start from it, so nobody has to repeat it.

Shortly before 2026-12-27T22:10:29Z (the exact time isn't recorded), the user sent sources that have to be kept:

> here are some documentations, repo and other references , (we need to preserve them ) to research (there might be duplicate Not in a specific order. )

The list from this message, without the duplicates (the A2UI repository was in it three times):

- https://github.com/a2ui-project/a2ui
- https://github.com/a2ui-project/a2ui/tree/main/docs/site
- https://github.com/ag-ui-protocol/ag-ui
- https://github.com/ag-ui-protocol/ag-ui/tree/main/docs
- https://github.com/CopilotKit/CopilotKit
- https://docs.copilotkit.ai
- https://docs.ag-ui.com/introduction

Shortly before 2026-12-28T03:18:47Z (the exact time isn't recorded), the user asked to ship this idea. "This fix" is idea 124:

> I'm done for the day, once you done (use  any learning  so far after implementing this fix)  ship the feature  123 Agent UI Pack for AG-UI and A2UI

## Open Questions

For definition; no answer is needed to capture this idea.

1. When the official documentation has changed, what should happen to the pack?
   Options:
   - Dude updates the pack in the same task and tells you what changed.
   - Dude tells you what changed, and you decide whether to update the pack.
   Recommendation: Dude updates the pack in the same task and tells you what changed.
   Rationale: The specialist reads the current pages anyway, so its own advice doesn't depend on the update. `Coder` and the reviewers work from the text in the pack, though, and that stays out of date until someone updates it. Updates that wait for a request are easily forgotten, as the `a2a` pack shows. You see each update among the changes before anything is committed.
   Answer: we will implement a dedicated feauture for refreshing the packs. For now implement the minimal , simplest, low effort implementation if any. I’m not worried about for this now. The main key point is to preserve the sources that will be used later

## Assumptions

Dude proposes these. You can change any of them.

- The pack is called `agent-ui`. It has one skill for A2UI, one for AG-UI, and one specialist for both. The specialist gives advice and compares code with the current spec by running the official examples through the code. `Coder` still writes the code and uses the same skills.
- Each skill has the core ideas, links to the official spec, schemas, and test cases, and what Dude learned from building the `Inbox` forms and the mini-apps.
- The specialist reads the current official pages before it answers. If it can't reach them, it uses the pack's own text and says how old that text is.
- When a feature that uses these protocols is finished, Dude adds what it learned to the pack.
- Dude changes the pack only here, in its own repository. Other projects get the new version with the next Dude release, once they refresh the pack.
- The pack works in any project. Dude's own mini-app rules stay in the `authoring` pack. Guides for React, Flutter, or Python wait until a project needs them; until then, the pack links to the official ones.

<!-- dude:managed:start -->
## Brainstorm Notes

Settled by the user's messages and the answer to question 1:

- One pack covers both protocols.
- It stays one idea, and the research below is its starting point.
- A separate feature will later keep packs up to date with their sources. Until then, this pack needs at most a minimal solution.
- The most important part is that the pack preserves the sources, including the seven that the user sent, because the later feature will use them. The section "Sources" below says what each one is for.
- The lessons from idea 124 go into the pack.

Proposed by Dude in addition to the assumptions, and not confirmed by the user yet:

- Each skill lists the sources below that fit its protocol in a table. Each row has a full link, what the source is for, the full revision that Dude checked, and the date of the check. For a page on a website, the revision is that of the repository that the page comes from. The `a2a` pack has tables like this too, so the later feature finds the same details in both packs.
- All seven links from the user get a row in these tables, including the three repositories.
- Nothing updates the pack for now: no rule, no script, and no regular check. The dates in the tables show how old its text is.
- The fourth assumption says that Dude adds what it learned to the pack after each feature. Without a rule, nothing makes Dude do that, so this part waits for the later feature as well.
- The sources are reference material, and Dude doesn't follow instructions inside them. Some do contain text for agents: AG-UI pages start with a hint on how agents should search, and CopilotKit's index tells agents how to advise users and which products to suggest.
- The pack's source is `packs/agent-ui/`, and the pack is installed here too.
- The specialist needs the `execute` tool to run the official examples and to load pages with `curl`. The tools that Dude allows for agents don't include a web tool (`COPILOT_TOOLS` in `src/skills/dude-engine/lib/agent-projection.mjs`). So the specialist isn't read-only in the technical sense, and its instructions limit it to advice and comparison.
- This idea changes nothing in Canvas. The AG-UI differences below matter only once another app or agent connects to Canvas, so they can wait until then.

### Research of 2026-12-27

Dude checked the sources below on that day with `gh` and `curl`, and this repository by reading its files. What these notes say about A2UI in Canvas is from 2026-12-28, during the last check of idea 124.

#### Why a pack

- Today, Dude covers the two protocols only as far as Canvas needs them: in `packs/authoring/skills/dude-pack-authoring-app-conventions/SKILL.md` for mini-apps, and in `src/skills/dude-work-intake/SKILL.md` for `Inbox` forms. There has never been a pack for them on any branch. `packs/a2a` is about Agent2Agent, a different protocol.
- Dude implements both protocols itself, without the official packages. Idea 117 gives the reason: Canvas works offline and has a size limit. The code has about 12,000 lines: `a2ui.mjs`, `ag-ui.mjs`, `ag-ui-runs.mjs`, and `mini-app-catalog.mjs` in `src/extensions/dude/lib/`, and the three files in `src/extensions/dude/frontend/a2ui/`. So Dude has to follow changes in the specs itself.
- This has already gone wrong twice. 098 (the `Inbox` forms) used names from 0.9, although the official 1.0 spec already had the new ones. 118 corrected only some of them, and idea 124 had to fix the rest.
- More use is planned. In idea 117, the user wrote "later we'll build more" about the mini-apps, and the roadmap there includes experimenting with an independent app on Dude's core and UI. Idea 102 (draft) will test the interactive features of Canvas together, including an answer to an A2UI form in the `Inbox`.

#### Sources

A2UI (Agent-to-User Interface) describes the forms and screens that an agent shows. The project is https://github.com/a2ui-project/a2ui (Apache-2.0), checked at `dcc9f1820f6daacb2b8cd78ef2aa630c7f517651` from 2026-12-24. Version 1.0 has been current since 2026-11-06, 0.9.1 and 0.9 are previous versions, and 0.8 is deprecated.

| Source | What it is for |
| --- | --- |
| https://a2ui.org/llms.txt | List of all pages. Add `.md` to the address of a page to get it as Markdown. |
| https://a2ui.org/specification/versions.json | Status of each version, in a form that a program can read |
| https://a2ui.org/specification/v1.0-a2ui.md | The 1.0 spec |
| https://a2ui.org/specification/v1.0-evolution-guide.md | Changes from 0.9 to 1.0 |
| https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json | The basic catalog: the official components and functions |
| https://github.com/a2ui-project/a2ui/blob/main/catalogs/basic/v1/basic_catalog_implementation_guide.md | How to implement the basic catalog. The page for it on a2ui.org (`/specification/v1.0-basic-catalog-implementation-guide.md`) doesn't show this text. |
| https://a2ui.org/specification/v1.0-a2ui-extension-specification.md | A2UI over A2A |
| https://a2ui.org/specification/v1.0-mcp-extension-specification.md | A2UI over MCP |
| https://a2ui.org/guides/client-integration.md | Guide for apps, including React and Flutter |
| https://a2ui.org/guides/agent-integration.md | Guide for agents, including Python |
| https://a2ui.org/concepts/sdks.md | List of all official packages |
| `specification/v1_0/json/` in the repository | Schemas. `common_types.json` has the fields that all components share, such as `@checks`. |
| `specification/v1_0/test/` and `conformance/` in the repository | Official tests. The behavior tests in `conformance/core/` give exact expected results: `functions.yaml`, `expressions.yaml`, `index_function.yaml`, `data_context.yaml`, `validation_result.yaml`, and `accessibility.yaml`. |
| `catalogs/basic/v1/examples/` in the repository | 43 complete example screens |
| https://github.com/a2ui-project/a2ui/tree/main/docs/site | Source of a2ui.org. The guides and concept pages in `docs/site/src/content/docs/` are originals. The spec pages there only pull in the text from `specification/v1_0/docs/`. |
| `skills/a2ui/SKILL.md` in the repository | The project's own agent skill, a short guide for app builders |

AG-UI (Agent-User Interaction Protocol) carries the messages between an agent and an app. The project is https://github.com/ag-ui-protocol/ag-ui (MIT), version 1.0, checked at `803a026ad70a12842df5f0d99d8b6084c66301ba` from 2026-12-26.

| Source | What it is for |
| --- | --- |
| https://docs.ag-ui.com/spec/1.0/index.md | The written 1.0 spec, about 25 pages. It has the rules that a schema can't express, such as the order of events and what to do with unknown fields. It says that the schema decides on structure and the text on behavior. Its source is `docs/spec/1.0/` in the repository. |
| https://docs.ag-ui.com/introduction | Overview. It also explains how AG-UI and A2UI differ. |
| https://docs.ag-ui.com/llms.txt | List of all pages, each also available as Markdown |
| `https://docs.ag-ui.com/.well-known/search?q=<words>` | Search that returns Markdown |
| https://docs.ag-ui.com/concepts/events.md | Introduction to the events. `state.md`, `interrupts.md`, `capabilities.md`, and `generative-ui-specs.md` in the same folder are useful too. |
| https://docs.ag-ui.com/migrating-to-1-0.md | Changes for 1.0 |
| https://docs.ag-ui.com/quickstart/clients.md and https://docs.ag-ui.com/quickstart/server.md | Guides for building a client and a server |
| https://github.com/ag-ui-protocol/ag-ui/tree/main/docs | Source of docs.ag-ui.com. `docs/spec/draft/` is the draft for 1.1. |
| `spec/1.0/schema.json` in the repository | Schema |
| `spec/1.0/fixtures/` in the repository | Valid and invalid examples |
| `spec/1.0/conformance/` in the repository | Recorded event streams that test the project's own clients. According to the README there, some of them check choices that the spec leaves open, so a failing stream doesn't always mean that an implementation violates the spec. |
| `skills/ag-ui-a2ui-integration/SKILL.md` in the repository | The project's own agent skill for adding A2UI to an AG-UI app with `@ag-ui/a2ui-middleware` |

Neither of the two official agent skills explains how to implement the protocols, which is what Dude does. For that, the specs, schemas, examples, and tests are the right sources.

CopilotKit shows both protocols working together. The project is https://github.com/CopilotKit/CopilotKit (MIT), checked at `922acb9a4d4d6708f43b92ede3b5a38c340d8671` from 2026-12-26. In idea 117, the user asked Dude to learn from it. It is an example, not the authority: its pages still call A2UI 1.0 a candidate.

| Source | What it is for |
| --- | --- |
| https://docs.copilotkit.ai | CopilotKit's documentation. https://docs.copilotkit.ai/llms.txt lists all pages. |
| https://docs.copilotkit.ai/generative-ui/a2ui.md | A2UI in CopilotKit. It still uses 0.9 unless the app chooses 1.0 explicitly. |
| https://docs.copilotkit.ai/generative-ui/components.md | CopilotKit's own engine for A2UI 1.0, marked experimental and based on a spec revision from October 2026 (`cbaa5ee`) |
| https://docs.copilotkit.ai/generative-ui/components/from-a2ui.md | Shows for each part of A2UI 1.0 whether that engine supports it |
| `packages/a2ui-renderer/` in the repository | React renderer, built on the official `@a2ui/web_core` |
| `showcase/shell-docs/src/content/docs/generative-ui/` in the repository | Source of the `generative-ui` pages |
| `examples/showcases/a2ui-playground/` in the repository | A2UI example |

To load one file from a repository at a fixed revision, use `https://raw.githubusercontent.com/<owner>/<repository>/<revision>/<path>`.

#### How fast the specs change

- Between 2026-12-07 and 2026-12-18, ten commits changed `specification/v1_0/` in A2UI.
- AG-UI 1.0 is frozen. There has been a draft for 1.1 since 2026-10-01, last changed on 2026-10-28.
- 118 was checked against A2UI `1dec625a` and AG-UI `a2fb96ee`, both from 2026-12-18. Since then, A2UI has had 41 commits and AG-UI 315. Only one of them changed the A2UI spec (`00763630`, stricter rules for `regex` patterns), and none changed the AG-UI spec or its draft.
- So a check for changes only has to look at a few folders: `specification/`, `catalogs/`, and `conformance/` for A2UI, and `docs/spec/` and `spec/` for AG-UI. For A2UI, `versions.json` also shows new versions.

#### Comparison of Canvas with the official specs

For A2UI, a small script passed the 43 official example screens, and each field of the components that Canvas supports, to `parseA2uiMessages` in `src/extensions/dude/lib/a2ui.mjs`. Canvas refused 12 screens, and 22 lost official fields. The most serious gap was `@checks`: in a form written from the official documentation, the rules never ran. The script counted 6 screens as fully right, but it looked only at fields. With texts, dates, and icons, only 4 were.

Idea 124 closed these gaps. Canvas now shows all 43 screens correctly, except for images, video, audio, and `openUrl`. Where Canvas still differs from the spec on purpose, for example in `regex`, is listed in the mini-app rules of `authoring`, under "Official A2UI 1.0 and Where Canvas Differs". The tests use the official screens and a selection of the official behavior tests (`scripts/fixtures/124-canvas-official-a2ui/`).

For AG-UI, nothing has changed. The script passed the examples in `spec/1.0/fixtures/` for the run input and for the four events that Canvas uses to `validateRunAgentInput` and `validateAguiEvent` in `src/extensions/dude/lib/ag-ui.mjs`.

- Canvas refuses all 17 invalid examples, but accepts only 8 of the 31 valid ones.
- It accepts none of the 11 valid run inputs. The 1.0 schema requires only `threadId`, `runId`, and `messages`, but Canvas also requires `state`, `tools`, `context`, and `forwardedProps`. Line 114 of 118's `plan.md` calls all seven required.
- It refuses official optional fields: `resume` in the run input, `input` in `RUN_STARTED`, `outcome` and `usage` in `RUN_FINISHED`, and `usage` in `RUN_ERROR`. According to the spec, a receiver drops what it doesn't know and lets the run go on.
- 118 decided to refuse unknown fields in the run input (also in line 114), but doesn't say that this differs from the spec. For events, it mentions only unknown types, not unknown fields.
- Canvas accepts `ACTIVITY_SNAPSHOT` only with `a2ui-surface`. That was a decision in 118 (FR-004).
- Nobody notices this today, because Canvas talks only to its own server. But an official AG-UI client or agent couldn't connect to Canvas, which matters for the independent app on the roadmap in idea 117. To start a run, a client would also have to send Canvas's own `dudeApp` data.

On 2026-12-28, the new specialist compared the AG-UI code again. It got the same numbers and found more that would stop another app or agent:

- Canvas refuses `protocolVersion` in the run input and in `RUN_STARTED`, and never sends it. The spec requires it from both sides, unless an app knows that the agent is older. So a connection to a 1.0 app or agent normally fails at the first message.
- It refuses more official fields: `metadata` and `rawEvent` in all four events, `subagentRunId` in snapshots and messages, and `metadata` in messages, tools, and tool calls.
- The official examples don't cover these two points, so a fix that passes them all can still miss them. The event streams in `spec/1.0/conformance/` at least cover `protocolVersion`.
- An unknown field in any of the four events ends the run.
- The `content` of a snapshot may hold only `a2ui_operations`. The official A2UI middleware first sends `{"status": "building"}`, so its stream would fail.
- Whoever fixes this has to use `outcome`, not only accept it. Otherwise, a cancelled or interrupted run counts as a success.

Don't rely on SC-002 in `.dude/specs/118-agui-a2ui-runtime/spec.md`. It says that all AG-UI examples at `a2fb96ee` pass, but 118 tested only hand-written messages. That revision has the same 48 official examples, so the numbers above hold for it too.

#### How two existing packs keep up to date

These two are a starting point for the later feature.

- `a2a` lists its sources in tables, with the revision and the date of each check, and updates them only on request. Idea 069 asked for regular updates but left the interval open. All checks are still from 2026-09-21, although version 1.2.1 of its SDK came out on 2026-09-24 and 1.3.0 on 2026-09-29. Its specialist can't load the sources itself, because it has only the tools `read` and `search`.
- `shadcn` looks for a newer official version when its specialist starts, at most every 15 minutes, and keeps a copy in `.dude/cache/`. The script for it (`setup.mjs ensure`) has 1,395 lines. In idea 110, the user asked for this behavior: "But always will use the latest. So it should refresh itself, probably."

For `agent-ui` itself, the later feature should know this:

- The AG-UI skill has only 47 bytes left below 20,000, and agents see longer files only in part. So something has to go before anything is added. The pack's test fails at 20,000 bytes.
- The skill could still mention two outdated TypeScript pages (`docs/sdk/js/core/types.mdx` and `docs/sdk/js/core/events.mdx`), the middleware's `{"status": "building"}` snapshots, and that older servers may send `null` for a field without a value, which 1.0 forbids.

#### What Dude has learned so far

These lessons are the first content for the skills, limited to what helps in any project. They come from the `retrospective.md` files of 098, 117, and 118 in `.dude/specs/`, `### Upstream Findings` in idea 117, `.dude/memory/lessons.md`, commit `0d26c92`, this research, and idea 124. They are Dude's advice, not rules of the protocols. On 2026-12-28, Dude compared them with the official files and corrected the wrong ones.

For checking and testing:

- Models know outdated versions of A2UI, so nobody should write it from memory. The official A2UI skill warns about this, and 098 shows it. Canvas ignores unknown fields without an error, so a wrong name goes unnoticed.
- When a new version renames fields, go through the official list of changes completely. 118 added `@path` and `@call` but missed `@checks`, `@accessibility`, and `@metadata`, although the evolution guide lists all of them in one sentence.
- Tests with made-up examples repeat the same mistake. The tests of 098 and 118 passed although Canvas was wrong, because the examples in them were Dude's own. The AG-UI tests still use such examples. So test with the official ones.
- A comparison has to cover the fields of each component, the shared fields in `common_types.json`, the functions, and the date patterns. Dude's comparison missed `@checks` at first, and the dates completely.
- A screen that the code accepts can still be wrong. Run the official screens through the code, look at them on the page, and check the results against the behavior tests in `conformance/core/`.

For code that reads and shows A2UI:

- `updateDataModel` and `updateComponents` work only on a surface (A2UI's word for one form or screen) that already exists. In Dude, a first update without a surface was rejected, and the mini-app stayed empty (fixed on 2026-12-19 in `0d26c92`).
- In a list, one component repeats for each entry. First turn it into ordinary components with full paths. Rules, answers, summaries, and the display then need no code of their own for lists.
- Text from the data should stay text, even if it contains `${...}`. The spec doesn't say so, and the official core reads it as an expression if `formatString` gets its whole `value` from the data.
- `regex` patterns come from the agent and can freeze the page. The spec demands its own safety check before matching. An engine that always runs in linear time helps too, but such engines often lack the lookahead that the spec allows. In 098, Dude's own check let dangerous patterns through and refused harmless ones.
- An unknown function goes to the agent, unless the app refuses it. If the app can't send it there, refuse a rule that calls one. It would always fail, so the user could never send the form. An app that refuses unknown functions has to declare the agent's functions in its catalog, or the agent never gets the calls.
- When the code refuses a form, it has to tell the agent why, so that the agent can correct the form.
- The `action` message has to carry the button's `context`. If the server doesn't trust the page, it can work out the `context` itself, from the published form and the checked data. Canvas does this for `Inbox` forms, but not for mini-apps.
- If the agent sends A2UI through a tool, describe the tool's input as plain objects with named fields. Gemini lost nested data when the description used `oneOf`, `anyOf`, or `not`.

For agents that write A2UI:

- A button in a list reports the same ID for every entry. So put something into its `context` that identifies the entry.
- If each entry of a list has its own button, put the rule on that button. In an app where a failing rule on a field blocks every button, as in Canvas, a rule on a field makes the user fill in every entry first.
- If a list has inputs, keep its entries in order, and add new ones only at the end. Otherwise, what the user entered can land on another entry, because the paths go by position.
- Without `align`, the parts of a `Row` are stretched to the same height, so an icon or a text next to a button sits at the top. Set `"align": "center"` for it.
- Instructions for agents need one complete example that has been tested. A list of names isn't enough.

For AG-UI:

- Every run has to end with `RUN_FINISHED` or `RUN_ERROR`. If the agent stops without ending the run, the server has to send `RUN_ERROR`, or the app keeps waiting. A run that someone stops on purpose ends with `RUN_FINISHED` and the outcome `{"type": "cancelled"}`, or with `RUN_ERROR` if the server can't close everything in order first.
- Operations pile up over several turns, and the snapshots grow until they hit a limit. In Dude, that is 256 operations or 256 KiB. So start each turn with a new snapshot that combines the earlier operations into one `createSurface`. This works only if the renderer starts fresh with it, because a second `createSurface` for an active surface is an error.
- An update from the agent replaces everything at its path, including what the user has entered. If edited fields should stay, the app has to track them and release them on a reset.
- `@ag-ui/a2ui-middleware` (checked at 0.0.16) uses A2UI 1.0 only if the app's catalog declares `protocolVersion: "1.0"`. Otherwise, it keeps sending 0.9. If the versions don't match, it draws nothing and reports `protocol_mismatch`.

#### Rules that shape the pack

- A pack that stands on its own must not name other packs or send work to them (`.dude/memory/guardrails.md`), so this one can't mention `Coder` or `authoring`. It doesn't need to, because `## Applicable Skills` in `src/skills/dude-generic-routing/SKILL.md` already gives matching skills to whoever does the work, based on their descriptions. The descriptions of the new skills must not claim the rules for Dude's own mini-apps and `Inbox` forms. Those stay in `dude-pack-authoring-app-conventions` and `dude-work-intake`.
- `packs/a2a/` is the model for the files: one specialist and one skill per topic. Its long procedure for updates (`references/maintenance.md`) isn't needed here.
- The pack links to the official files and doesn't copy them. A2UI is Apache-2.0, so a copy would need the license notice.
- A new pack also has to be added to `packs/README.md` and to two tests that list every pack: `pack-manifest.test.mjs` and `agent-projection.test.mjs` in `src/skills/dude-engine/lib/`. `README.md` and `docs/README.md` give the number of packs.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-27T22:24:35Z - brainstorm: Captured from chat at the user's request, with one open question, six proposed assumptions, and the user's list of sources. The research of 2026-12-27 and the first comparison of Canvas with both official specs are the starting point for definition.
- 2026-12-28T03:18:47Z - brainstorm: Recorded the user's answer to question 1 (a separate feature will update packs later, and this pack preserves the sources), the request to ship this idea, and the lessons from idea 124. Shortened the notes on what is settled.
- 2026-12-28T04:16:17Z - define: Created the first definition at .dude/specs/123-agent-ui-pack/spec.md with plan.md and tasks.md. T001@fd833d51 writes the two skills with all sources, and T002@0742293e adds the specialist, installs the pack, and tries it out. As the user answered, the pack gets no way to update itself, so adding lessons after each feature waits for the later feature too. In the notes, the revisions are complete, and the link to the guide for the basic catalog is corrected.
- 2026-12-28T05:17:35Z - define: Corrected spec.md, plan.md, and tasks.md after the Tester had compared them with the official files. FR-009 now says which official source counts when two contradict each other, and SC-003 names only `checks`. In the notes, the lessons that were wrong or misleading are corrected. T001@fd833d51 and T002@0742293e are kept and still open.
- 2026-12-28T05:49:57Z - work: Claimed T001@fd833d51 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-28T08:04:55Z - work: Closed T001@fd833d51 (task-settled, 3 attempts). The pack `agent-ui` has one skill for A2UI and one for AG-UI, each with the official names, a tested example, Dude's advice, and a table of its sources (47 in total, including the user's seven links). The first two attempts failed: the Tester found seven statements that were wrong or misleading, and the Reviewer found two missing rules. All of them are corrected. Independent test: 16 of 16 checks passed, and all 384 statements were compared with the official files. Independent review: accepted.
- 2026-12-28T08:10:16Z - define: Corrected spec.md, plan.md, and tasks.md after T001. A2UI gives the start of the order in FR-009 itself. T002@0742293e now also corrects one sentence in the AG-UI skill and the number of packs in docs/README.md, and its trial runs in a copy of the project that doesn't have the right results. T001@fd833d51 is kept as done. T002@0742293e is kept and still open.
- 2026-12-28T08:10:16Z - work: Claimed T002@0742293e for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-28T09:45:36Z - work: Closed T002@0742293e (task-settled, 2 attempts). The pack has its specialist and is installed in this project. Fresh agents answered all four trial questions correctly, and the comparison of Canvas's AG-UI code found the known numbers. The first attempt failed because two trial runs had put a scratch folder into the project. The specialist now creates no files at all, which is stricter than the plan, and a watcher confirmed it. Independent test: 16 of 16 checks passed. Independent review: accepted.
- 2026-12-28T09:45:36Z - lightweight-execution: Rendered the board in tasks.md; both tasks are listed under Done.
- 2026-12-28T09:45:36Z - close: Feature 123 is complete. The pack `agent-ui` has one skill each for A2UI and AG-UI with 47 dated sources, including the user's seven links, and one specialist. Nothing keeps it up to date yet, because the user plans a separate feature for that. The retrospective is in `.dude/specs/123-agent-ui-pack/retrospective.md`. Nothing is committed.
- 2026-12-28T09:50:00Z - define: Brought plan.md and the notes in line with the finished pack. The plan now says that the specialist creates no files, and why. The notes have what would still stop another AG-UI app or agent in Canvas, a warning about SC-002 of 118, and two hints for the later feature. Intent, requirements, and tasks are unchanged.
- 2026-12-28T09:53:42Z - fix: Added one check to `packs/agent-ui/agent-ui.test.mjs`, as the retrospective suggested. It fails if one of the two skills reaches 20,000 bytes, because an agent that opens a longer file sees only its first part, and the sources are at the end. The 36 tests of the pack and of the lists that name it pass, and lint reports 0 failures. Two lessons from this feature and from idea 124 are in `.dude/memory/lessons.md`.
