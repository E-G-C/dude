---
title: Councils for Express Shipping
slug: express-shipping-councils
status: draft
spec_path:
depends-on: canvas-direct-fix
work_intent: create
work_domain: code
---

# Idea: Councils for Express Shipping

## Idea

Let the user choose a council instead of one agent to decide in express shipping (idea 121). Dude has a generic council, and a pack can bring its own, such as a visual or a coding council.

At 2026-12-27T13:05:10Z, the user replied in chat to a sketch of the `Ship` dialog. The second of two points mentions a council for the first time:

> - At some point  ship was meant to one-shot thigs, however we realized there's time we need to stop for user input ( spec modifications or mockup approval for example) I wonder if   we can add an opiton to one-shot , no human user input required? something like autopilot in Github copilot or Auto mode in Claude? but while these modes are more focused on permissions, I'd like to make it about user input  where somehow ( maybe an agent, agent council...) makes the decisions for  this particualr express shipping option

At 2026-12-27T14:33:35Z, Dude recorded the user's answer from Canvas to question 5 of idea 121, which asks who decides in express shipping when Dude would normally ask the user:

> the user chooses, a single Agent or council

At 2026-12-27T14:46:48Z, the user replied in chat to a sketch of the `Ship` dialog with the setting "Who decides for you: One agent / A council of three agents (costs more)":

> - remove the cost comment,
> - in the council, remove the specific  number of agents, we might need a section to configure the councl, but you are limiting something that can be flexible

At 2026-12-27T14:52:30Z, the user asked in chat whether a pack can bring its own council, and at 2026-12-27T14:53:11Z suggested a generic one:

> Thinking a bit about it, can a pack bring in their own council? Think about it, if a pack defines a visual workflow, the visual council might be very different from a  codiong council  
>
> what do you thinl?

> we could have a genric council

Dude then told the user that the generic and the visual council would be the Reviewer voting several times, and suggested splitting the councils off from idea 121. At 2026-12-27T15:03:07Z, the user replied in chat:

> spit, then ship it

The councils are now an idea of their own, and "ship it" means idea 121.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Where should the user change who is on a council?
   Options:
   - In a Councils section in Settings, for the whole project.
   - In the Ship dialog, for each run.
   - Nowhere. Dude and the packs define the councils.
   Recommendation: In a Councils section in Settings, for the whole project.
   Rationale: You suggested a section for it. The section can show the generic council and the ones from your packs, and you can add or remove agents there. The councils also work without it, so it can be built last.
   Answer:

## Assumptions

Dude proposes these. You can change any of them.

- In express shipping, one agent decides for you unless you choose a council. The agents on a council vote separately, and the majority decides. Without a majority, the choice that is easiest to undo wins. The result shows how each one voted.
- Dude has a generic council, and a pack can bring its own, such as a visual or a coding council. Dude picks the council that fits each decision, so one item can use several. If no pack has one that fits, the generic council decides.

<!-- dude:managed:start -->
## Brainstorm Notes

Settled by the user's answers and messages of 2026-12-27:

- In express shipping, the user chooses whether one agent or a council decides.
- The user wants packs to be able to bring their own council, next to a generic one. No council has a fixed number of agents.
- The `Ship` dialog says nothing about cost.

Proposed by Dude in addition to the assumptions, and not confirmed by the user yet:

- The choice "Who decides for you: One agent / A council" comes to the `Ship` dialog with this idea. It appears with the checkboxes once express shipping is selected, and it needs an approved mockup.
- An agent never decides on its own proposal. The single agent is therefore the Reviewer, the only core agent that writes no proposals. On the generic council, separate Reviewer runs vote, each with its own viewpoint.
- Each council defines what its agents look at, because that is what makes a visual council different from a coding council. For a visual council, examples are layout, accessibility, and fit with the request. For a coding council, they are structure, correctness, and security.
- A pack's council names only the pack's own agents and the Reviewer, because other packs may not be installed. The `design` pack has no agents, so separate Reviewer runs vote there too, each with one of the pack's viewpoints.
- If two councils fit, Dude picks the one from the pack whose step needs the decision, for example the visual council for a mockup.
- This idea brings the generic council, a visual one in the `design` pack, and a coding one in the `coding` pack. Other packs can follow, such as the video pack from idea 081.

References:

- Idea 121: This idea extends what 121 builds: the `Ship` dialog, the message it sends to Dude, and the way to choose express shipping in chat. The agents on a council follow the rules that 121 sets for the Reviewer, and the exceptions that 121 makes for the Reviewer have to cover them too. The final review needs a run that neither decided alone nor sat on a council.
- Architecture decisions: If the `Architect` wrote the proposal, it can't vote, and `Code Reviewer` and `Tester` may not decide on architecture today (`packs/coding/agents/`). The spec needs a rule for who votes then.
- Voting: Dude has no council today. `src/skills/dude-parallel-dispatch/SKILL.md` limits agents running at the same time to two. The agents on a council can vote two at a time, so this limit doesn't have to change. A known example is Karpathy's `llm-council` (https://github.com/karpathy/llm-council): several models answer separately and rank each other's answers, and a chairman writes the final one. Dude would take only the first step, and its agents would differ in viewpoint instead of model: the Reviewer and the `coding` agents share one model today (`src/config/agent-models.json`). It can then count votes, because the council gets its options from Dude. `docs/commands.md` has to say that a council costs more, because the dialog doesn't.
- Councils from packs: A pack can bring its council as a skill, so `pack.md` needs no new field. `## Applicable Skills` in `src/skills/dude-generic-routing/SKILL.md` already picks installed skills by their description. For a procedure with authority, such as a council, that section also asks for explicit user intent. Choosing a council in the dialog shows that intent.
- The section in `Settings` (Q1): Today, `src/extensions/dude/frontend/settings.jsx` has the four sections `Appearance`, `Packs`, `Accounts`, and `About`. Only the user's changes to a council need saving. Canvas already saves added pack sources as a project file, `.dude/metadata/pack-sources.md`, which is meant to be committed and shared with the team. The changes can be saved the same way, and a new rule can make Dude read them in chat too. The section needs an approved mockup, like the dialog.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-27T15:03:51Z - brainstorm: Split off from idea 121 at the user's request, with one open question and two proposed assumptions.
