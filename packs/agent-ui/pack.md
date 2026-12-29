---
name: agent-ui
description: "Specialist and skills for A2UI 1.0 (forms and screens that an agent sends) and AG-UI 1.0 (messages between an agent and an app), with links to the official sources."
use-cases: [software-development, ui]
provides:
  agents: [dude-pack-agent-ui-specialist]
  skills: [dude-pack-agent-ui-a2ui, dude-pack-agent-ui-ag-ui]
---

# Agent UI Pack

Adds a specialist and two skills for A2UI and AG-UI, two protocols between
agents and apps. Install the pack if you build or review an agent or app that
uses one of them.

## Provides

- [`dude-pack-agent-ui-specialist`](agents/dude-pack-agent-ui-specialist.agent.md)
  answers questions about both protocols and compares code with them by running
  the official examples through the code. It gives advice and changes nothing in
  the project. It needs `curl` to read the current official pages. If it can't
  reach them, it answers from the pack's text and says how old that text is.
- [`dude-pack-agent-ui-a2ui`](skills/dude-pack-agent-ui-a2ui/SKILL.md) covers
  A2UI 1.0 (Agent-to-User Interface), which describes forms and screens that an
  agent sends.
- [`dude-pack-agent-ui-ag-ui`](skills/dude-pack-agent-ui-ag-ui/SKILL.md) covers
  AG-UI 1.0 (Agent-User Interaction Protocol), which carries the messages
  between an agent and an app.

Each skill explains its protocol and has the official names, a tested example,
and advice from Dude's own work. An app's own rules for a protocol, such as its
limits or allowed components, come first.

## Sources

Each skill ends with a `Sources` table: what each source is for, the revision
that Dude checked, and the date of the check. The pack links to the official
files instead of copying them.

For now, nothing updates the pack when a source changes. The dates in these
tables show how old its text is.

## Install / remove

```bash
@dude add pack agent-ui
@dude remove pack agent-ui
```
