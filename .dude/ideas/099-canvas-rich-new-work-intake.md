---
title: Rich New Work Intake
slug: canvas-rich-new-work-intake
status: draft
spec_path:
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Rich New Work Intake

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md` to expand Canvas `New work` from base text capture into visual GitHub issue browsing and selection, context attachments (existing notes, Markdown files, screenshots, and repository files), and non-GitHub problem reporting (`@dude flag` and standalone bugs). Capture must keep Feature `067`'s rule against asking classification questions.

At 2026-12-10T14:45:22Z, after reviewing the single-textbox `New work` screen in `089-dude-canvas-redesign`, the user wrote:

> New work, is lacking. Dude support few type of new work. These should be represented  via UI, for example, Github issues, should retrieve the isses or provide a search ( get some ideas from the Github app ) the point is, the user could locate the issue visually and click on it. Remove friction,, make it easy forthe user. Epics for example, how to declare one? how to declare dependencies between features in a UI in the new work screen? Bugs or things that are not working correctly ( things like `dude flag`), not in github?, review dude's feauture and how represent them.. spin out subagents as needed when needed to cover these needs . Also in new work when brainstorming the user provide existing notes, markdown screenshots, all that is missing, there is no way for the user to provide context on their request

Epic declaration and visual dependency authoring from that message are tracked separately in `canvas-visual-epic-builder`.

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. How should Canvas query and filter GitHub issues (such as reusing authenticated `gh` access), and what read-only fallback should show when GitHub authentication or network access is unavailable?
   Answer:
2. How should attached notes, Markdown files, screenshots, and repository file references be passed into capture or stored safely, and what file-type, count, and byte limits should apply?
   Answer:
3. How should the non-GitHub problem-reporting mode distinguish `@dude flag` (diagnosis on an existing item without definition writes) from reporting a standalone bug while keeping `067`'s neutral wording and no-classification-question rule?
   Answer:
4. Should rich intake submit through the existing joined session prompt bridge or through a bounded Canvas intake endpoint before handoff?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (`Features to split out from 089`, item 4). Feature `089` delivers baseline capture continuity from `057` and `067`; this feature adds visual GitHub issue search and selection inspired by the GitHub app, context attachments (existing notes, Markdown files, screenshots, repository files), and non-GitHub problem reporting (`@dude flag` and standalone bugs).

### Preserved Prototype And Code References

- Preserved Round 5 prototype (4-mode `New work` screen from `rev4` through `rev8`): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`), source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-newwork.js`, and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev4/r5v4-newwork-idea-attachments-1440.png` and `rev4/r5v4-newwork-github-issues-1440.png`.
- Related intake and presentation contracts: `.dude/ideas/034-github-issue-work-intake.md`, `.dude/ideas/043-github-issue-intake-guidance.md`, `.dude/ideas/057-dude-canvas-needs-you.md`, `.dude/ideas/067-work-type-presentation.md` (neutral work-item copy and zero classification prompts during capture), and `src/extensions/dude/lib/needs-you.mjs` (joined session send bridge).
- Sibling split: `New work -> Epic` and visual `depends-on:` wiring live in `canvas-visual-epic-builder`.
- Round 5 `rev8` is an unapproved brainstorm prototype; production UI changes require explicit mockup approval before UI source is written.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
