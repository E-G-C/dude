---
title: Keep Packs Up to Date with Their Sources
slug: pack-source-updates
status: draft
spec_path:
work_intent: create
work_domain: code
---

# Idea: Keep Packs Up to Date with Their Sources

## Idea

Keep the knowledge in Dude's packs up to date, and let it improve over time. Packs such as `agent-ui` and `a2a` contain knowledge from official specs, documentation, and SDKs. These sources change, and nobody notices. For example, `a2a` was last checked on 2026-09-21, and its SDK has had two releases since then (1.2.1 and 1.3.0).

At 2026-12-27T21:42:43Z, the user asked in chat about a pack for A2UI and AG-UI, which is now `agent-ui` (idea 123):

> Do you think that it would be a good idea just to create a dedicated pack with references to the original documentation and stuff like that so we can keep it updated and improving over time so they will become specialists on the area

On 2026-12-28, the user answered question 1 of idea 123, which asks what should happen to the pack when the official documentation has changed:

> we will implement a dedicated feauture for refreshing the packs. For now implement the minimal , simplest, low effort implementation if any. I’m not worried about for this now. The main key point is to preserve the sources that will be used later

This idea is that feature. "For now" was about idea 123, so nothing updates `agent-ui` yet. Its 47 sources are ready for this feature: each one has its link, what it is for, the checked revision, and the date of the check.

Later that day, Dude offered in chat to save this idea and `canvas-small-fixes`, and the user replied "save both" (15:29Z).

This idea is about the knowledge in the packs. Idea 038 (Bulk Pack Refresh) renews their installed copies, and the `Sources` view in Canvas lists where Dude finds packs to install.

## Open Questions

For definition; no answer is needed to capture this idea.

1. When should Dude check whether a pack's sources have changed? Whatever you choose, you can also ask for a check at any time.
   Options:
   - Only when you ask.
   - When Dude uses the pack and its last check is more than a month old.
   - Once a month for every pack, even if Dude doesn't use it.
   Recommendation: When Dude uses the pack and its last check is more than a month old.
   Rationale: You don't have to think of it, and nothing has to run in the background. A check that waits for you is easily forgotten: `a2a` works that way, and its last check is from 2026-09-21. `shadcn` already checks when its specialist starts. The downside is that a pack stays old if Dude doesn't use it and you don't ask. A monthly check avoids that, but it needs a job that starts on its own, for example on GitHub.
   Answer:
2. What should Dude do when a source has changed?
   Options:
   - Dude tells you what has changed, and you decide whether to update the pack.
   - Dude updates the pack, has the new text tested and reviewed, and shows you the changes. Nothing is committed without you.
   Recommendation: Dude updates the pack, has the new text tested and reviewed, and shows you the changes. Nothing is committed without you.
   Rationale: `Coder` and the reviewers work from the text in the pack, and a report alone doesn't correct it. The test and the review are needed: in idea 123, they found seven wrong or misleading statements and two missing rules in the new skills. This was question 1 of idea 123, and your answer moved it to this feature.
   Answer:

## Assumptions

Dude proposes these. You can change any of them.

- This covers packs that list their sources with the checked revision and the date of the check. Today, these are `agent-ui` and `a2a`. Other packs can join once they have such a list. `shadcn` already updates itself and stays as it is.
- Dude checks and updates packs only here, in its own repository. Other projects get the new version with the next Dude release, once they refresh the pack.
- The task in which Dude uses the pack doesn't wait for an update. In that task, Dude goes by the current sources, and it updates the pack afterwards.
- At each check, Dude also looks at what it has learned about the topic since the last one, and adds what helps in any project. Idea 123 suggested doing this after every feature (its fourth assumption) and left it for this feature. Once per check is enough, because Dude saves its lessons after each feature anyway.

<!-- dude:managed:start -->
## Brainstorm Notes

Where to start:

- `.dude/ideas/123-agent-ui-pack.md` has what Dude knows so far. "How two existing packs keep up to date" describes `a2a` and `shadcn`. Right below it, "For `agent-ui` itself, the later feature should know this" has two hints for updating that pack. "How fast the specs change" names the folders that a check has to look at.
- The sources of `agent-ui` are in the tables at the end of its two skills (`packs/agent-ui/skills/`). The two skills of `a2a` have similar tables under "Source basis".
- `a2a` also has its own procedure for updates, `packs/a2a/skills/dude-pack-a2a-protocol/references/maintenance.md`. The spec has to say whether it stays.
- Idea 069 already asked for regular updates of `a2a` and left the interval open. Question 1 covers that.

The attached files are the `Tester`'s work on idea 123:

- `statements-a2ui.json` and `statements-ag-ui.json` list every statement in the two skills of `agent-ui` (187 and 197), and where the official files prove it: repository, file, line, and quote, at the revisions in the source tables. If an official file changes, they show which statements have to be checked again. In each entry, `verdict` is `right` (an official file proves it), `advice` (Dude's advice), or `text` (claims nothing).
- `check-scripts.patch` has eight scripts and their helpers. Unpack them with `git apply` in an empty folder outside the project, then run `npm install`. The scripts split a skill into statements, check that each quoted line exists, check the source tables, compare the tables of names and fields with the official schemas, and check both examples. They need local clones of the A2UI, AG-UI, and CopilotKit repositories, in folders named `a2ui`, `ag-ui`, and `copilotkit`. `DUDE123_OFFICIAL` sets the folder that holds these three, `DUDE123_PAGES` the one with saved web pages, and `DUDE123_WORKSPACE` the project.

These files have limits:

- The scripts are a starting point. They were written for one check, and nobody has reviewed them as a product. They accept only the revisions that are set in `lib/official.mjs`, and a quote that has only moved to another line counts as missing.
- The statements show what may be outdated, but not what the pack lacks. In idea 123, it was the Reviewer who noticed that two rules were missing. So an update also has to look for what is new in the sources.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-28T15:36:00Z - brainstorm: Captured after the user replied "save both" in chat, with two open questions, four proposed assumptions, and three attached files from the check in idea 123.
