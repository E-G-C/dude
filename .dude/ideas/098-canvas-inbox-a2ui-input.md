---
title: Inbox Structured Input (A2UI)
slug: canvas-inbox-a2ui-input
status: draft
spec_path:
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Inbox Structured Input (A2UI)

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md` so `089` can reserve space in Canvas `Inbox` for structured agent controls while A2UI protocol handling and rendering ship on their own.

At 2026-12-09T20:44:35Z, while reviewing the Round 5 redesign in `089-dude-canvas-redesign`, the user wrote:

> Inbox feels right. Now, when the agents needs input form the user, and please mark this as to be split for later into it's own feature , we will use https://github.com/a2ui-project/a2ui so the user does not have to type much of the answer, for example If the agent needs something, we'll provide options to the user in a UI manner. For example, a checkbox or a combo box or other selections. So the user does not have to type much back. If the user wants to provide a text answer, that's okay. but the default would be agent will provide the users with the options so they can just choose and click a button and that'll be all
>
> I'm clarifying this because the UI needs to provide the space for the options or whatever UI element is needed to be provided to the user needs space. Right now it's just a big text box for the user to write on. So that should change somehow.

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Which A2UI component subset (such as radio groups, checkboxes, dropdowns/combo boxes, and single-click submit actions) should Canvas support first, and how should unsupported or invalid payloads fall back to plain-text entry?
   Answer:
2. How should agents emit structured A2UI payloads through Dude's `Needs You` / `Inbox` handoff so chat-only sessions still receive readable text options when Canvas is not open?
   Answer:
3. How should selected control values and any optional free-text note serialize back into the existing `Inbox` response receipt, stale-context check, and audit history?
   Answer:
4. Should Canvas bundle a pinned A2UI package or implement a narrow schema-validated subset rendered with Clearline and GitHub-app theme tokens?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (`Features to split out from 089`, item 1). Feature `089` reserves layout space inside `Inbox` and folds free-text input into an optional note disclosure; this feature covers adopting `https://github.com/a2ui-project/a2ui` for structured agent-supplied controls, validation, and reply submission while keeping optional free-text answers available.

### Preserved Prototype And Code References

- Preserved Round 5 prototype (Inbox structured-options slot from `rev2` through `rev8`): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`), with initial `rev2` snapshot `dude-canvas-r5-rev2.html` (`dd65e2168765feb0db86508ba0f4400f006146f5976e42ff7a44c14141cd3d55`), source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-inbox.js`, and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev2/r5-inbox-a2ui-1440.png` and `rev4/r5v4-inbox-clean-1440.png`.
- Existing request/reply baseline: `src/extensions/dude/lib/needs-you.mjs` and `.dude/ideas/057-dude-canvas-needs-you.md` (keep existing acknowledgment, operation-specific consent, stale-context, and delivery-uncertain safeguards).
- Round 5 `rev8` is an unapproved brainstorm prototype; production UI changes require an approved in-scope mockup under the UI mockup approval guardrail before UI source is written.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
