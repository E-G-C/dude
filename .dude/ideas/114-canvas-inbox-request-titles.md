---
title: Canvas Inbox request titles and bodies
slug: canvas-inbox-request-titles
status: defined
spec_path: .dude/specs/114-canvas-inbox-request-titles/spec.md
work_intent: fix
work_domain: code
---

# Idea: Canvas Inbox request titles and bodies

## Idea

Change the content and structure of Canvas Inbox requests instead of making another font-size tweak. Request titles should be short, concise, and limited to a character cap so they fit cleanly on Inbox labels. Full descriptions and extra details should live in the body of the request rather than being crammed into the title or silently truncated or discarded. Define a schema for Inbox request elements or modify the existing one to enforce this split.

The user wrote:

> the tittle still too large, @dude  brainstorm we need to change the approach on the inbox elements.  Title needs to be short and concise if more description is needed then we can add that to the body of the request itself so i think a good thing would be probably define some sort of schema for the inbox element or modify  if there is one \ the title should be limited to certain amount of characters so they fit perfectly fine on the titles on the labels rather than having the whole description of the item as title, extra details and descriptions should be part od the body of the request.

## Open Questions

For definition; no answer is needed to capture this idea.

1. What maximum character length should be enforced for an Inbox request title (for example, 60 characters as a non-approved starting point)?
   Answer: yes, 60 sounds about right.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Scope and Related Features

- **Trigger:** An earlier CSS pass reduced Inbox detail headings to 16px regular, and the user reported that the title is still too large because full descriptions are placed in the title itself.
- **Distinct from existing defined features:** `.dude/ideas/057-dude-canvas-needs-you.md` covers the broader Needs You system, `.dude/ideas/098-canvas-inbox-a2ui-input.md` covers A2UI form inputs inside Inbox, and `.dude/ideas/113-canvas-inbox-permission-form.md` covers click-first native permission approvals. This ledger tracks a separate request title-and-body contract.

### Current Schema and Rendering Baseline

- `src/extensions/dude/lib/needs-you.mjs` defines the Needs You request schema with `prompt`, `whyHuman`, `unblocks`, `blocking`, and `fields`, using `prompt` as the main request text.
- `src/extensions/dude/frontend/needs-you.jsx` renders `request.prompt` both as the Inbox list label (including the read/unread toggle `aria-label`) and as the detail `<h1>` (`.dude-title.dude-request-title`), and does not render `whyHuman` or `unblocks` as a request body.
- `src/extensions/dude/frontend/review.jsx` also displays `entry.record.request.prompt` in `.dude-review-prompt`.

### Technical Considerations for Definition

- **No silent data loss:** Moving extra details and descriptions to the request body must preserve that information rather than silently truncating or dropping it.
- **Legacy compatibility and tool schema:** Definition should specify how existing callers and requests interact with the updated schema while keeping `dude_needs_you` SDK tool parameters as flat `type: "object"` trees with explicit `properties` and no `oneOf`, `anyOf`, or `not` combinators (`.dude/memory/lessons.md`).
- **UI and build constraints:** Because rendering a distinct title and request body changes the Canvas Inbox UI, definition and implementation should account for the mandatory UI mockup approval guardrail (`.dude/memory/guardrails.md`), `dude-pack-shadcn-specialist` routing for `src/extensions/dude/frontend` (`.dude/memory/decisions.md`), and Canvas asset SHA-256/size test pins plus `gzip` headroom (`.dude/memory/context.md`).
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-16T15:05:28Z - brainstorm: Captured first draft for canvas-inbox-request-titles covering bounded Inbox request titles, a request body for extra details, and an updated request schema.
- 2026-12-16T15:17:02Z - brainstorm: Recorded the user answer that 60 characters sounds about right for Inbox request titles.
- 2026-12-16T15:30:38Z - define: Defined canvas-inbox-request-titles at .dude/specs/114-canvas-inbox-request-titles/spec.md with 60-character bounded request titles, separate request body rendering, legacy prompt-only fallback without data loss, and a mandatory Phase 1 mockup approval gate.
- 2026-12-16T16:16:14Z - design: Settled the standalone Inbox title/body mockup as proposed at .dude/specs/114-canvas-inbox-request-titles/design/inbox-request-titles.html (sha256:751f10077a157bd8d681b3e7b0ecdfefd4682f843e1cdd75d2c8d7f97a0c7980); independent Tester passed 128 matrix checks plus 13 final focused checks and Reviewer returned APPROVE; explicit Canvas approval remains required before production UI edits.
- 2026-12-16T18:16:12Z - design: Accepted user feedback as a revision, not approval: Inbox is one Work destination in the left rail and filters remain center tabs; preserved the prior revision at .dude/specs/114-canvas-inbox-request-titles/design/variants/round-1/inbox-request-titles-r1.html and revised the canonical mockup (sha256:63e37fdb27d3448a6612a66ccda01695dbb0dc879d06ed9d3c4194dc9d3e3084); independent Tester passed 23 focused checks and Reviewer returned APPROVE; explicit user approval remains pending.
- 2026-12-16T18:23:54Z - design: User explicitly approved the revised mockup in chat ("approve the revised mockup") at sha256:63e37fdb27d3448a6612a66ccda01695dbb0dc879d06ed9d3c4194dc9d3e3084; design_status is approved and the production UI gate is cleared.
- 2026-12-16T18:30:02Z - close: Closed T000@4c8a2f19 [x] after explicit user approval of the revised mockup, fresh independent Tester verification (245/245), independent Reviewer APPROVE, and dude-lint (0 failures); rendered the derived board and refreshed the task-state snapshot.
- 2026-12-16T18:31:43Z - work: Claimed T001@9e3d7b51 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T18:55:29Z - close: Closed T001@9e3d7b51 [x] after independent Tester verification (263 needs-you, 58 build/release, and 248 current-format tests passed; build-dev and whitespace checks passed), independent Code Reviewer APPROVE, and dude-lint (0 failures); the Work ownership pair is absent and T002@6f1b8d42 is ready.
- 2026-12-16T18:56:14Z - work: Claimed T002@6f1b8d42 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T20:12:26Z - close: Closed T002@6f1b8d42 [x] after the scoped 098 browser-selector recovery and fresh independent Tester verification (all 12 commands passed; 643 selected tests, 0 failures/skips; 40 screenshots; gzip headroom 10,567 B), independent Code Reviewer APPROVE, Design Close Protocol Matches approved spec, and dude-lint (0 failures); the Work ownership pair is absent.
- 2026-12-16T20:12:26Z - close: Feature canvas-inbox-request-titles completed through Ship; T000@4c8a2f19, T001@9e3d7b51, and T002@6f1b8d42 are [x], and no ready tasks remain.
- 2026-12-16T20:15:21Z - render: Regenerated the derived board after Ship completion; all three canonical tasks are done and no ready tasks remain.
