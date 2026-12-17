---
title: Canvas Next Action Representation
slug: canvas-next-actions
status: draft
spec_path:
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Canvas Next Action Representation

## Idea

Routine coordinator `Next:` actions emitted in chat should have an accurate status and direct representation in Dude Canvas so users can run ordinary workflow steps from Canvas without falling back to chat.

At 2026-12-15T18:49:55Z (`2026-12-15T13:49:55.187-05:00`), while viewing `.dude/specs/099-canvas-rich-new-work-intake/plan.md` with Dude Canvas open, the user wrote:

> @dude flag the Next action like the this one should have. a representation in the Dude canvas, capture the details and example from this session  to tackle this new requirement later,

Session example (`099-canvas-rich-new-work-intake`): immediately after first definition of Feature `099-canvas-rich-new-work-intake` (`.dude/ideas/099-canvas-rich-new-work-intake.md` -> `.dude/specs/099-canvas-rich-new-work-intake/spec.md`), the feature was at `Stage: Defined`, `work_type: design`, `design_status: exploring`, and `preview_path: .dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html`, with no mockup file created on disk yet. The coordinator's chat response ended with: `Next: Review the definition package and tell me when to start building the Phase 1 UI mockup at .dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html`

At that exact moment in Dude Canvas, `Status & Next step` (`StatusCard`) rendered the headline `Waiting on you: approve the design` (`Who acts: You`, with the note `Design status is exploring; execution waits for design approval, the only required gate.`), even though no mockup existed yet for the user to review or approve. `Open in Review` did not appear (`preview.records.length === 0`), `Start work` was filtered out behind `hasDesignGate(p)`, and the `Design` tab showed only `design_status: exploring` plus a muted unavailable reason (`preview.reason`).

The closed item-level direct lifecycle actions (`define`, `ship`, `work`, `flag`, `reopen`, `brainstorm`, `track`) had no action to start or continue building the Phase 1 UI mockup, and Canvas had no general way to surface or invoke coordinator `Next:` steps. Seeing a concrete `Next:` action in chat, the user looked to Canvas to act on it and found neither an accurate status nor a button to start that step, working against `089-dude-canvas-redesign`'s goal that routine lifecycle steps run from Canvas while chat stays secondary.

Broader scope to evaluate at definition time: audit every workflow state where Dude emits a routine coordinator `Next:` step so chat's `Next:` has an honest Canvas representation where appropriate. States to cover include `design_status: exploring` with no mockup file on disk yet (build the UI mockup / start design exploration), `design_status: exploring` with an existing unproposed mockup (continue design iteration or propose for review), `design_status: proposed` (open in Review), reopened `design-gap` refinement, post-definition and post-review transitions, and any other workflow states where chat's `Next:` has no Canvas equivalent.

`Status & Next step` and relevant tabs (such as `Design`) should accurately distinguish "needs a mockup built or explored" from "ready for your design approval", and expose bounded, honest Canvas actions that keep canonical read-back alongside existing session and write-gate safeguards.

## Open Questions

For definition; no answer is needed to capture this idea.

1. Which routine coordinator `Next:` transitions belong in Canvas's closed lifecycle action allowlist, and which should remain chat-only?
   Answer:
2. How should `Status & Next step` and the `Design` tab distinguish `design_status: exploring` before any mockup exists on disk, `design_status: exploring` with an existing unproposed mockup, and `design_status: proposed` ready for design approval?
   Answer:
3. Should starting or continuing a design mockup be a dedicated closed action (or pair of actions) in `LIFECYCLE_ACTIONS`, or an extension of an existing lifecycle action?
   Answer:
4. Should Canvas derive every `Next` status and action strictly from canonical workspace files and live provider feeds (without parsing ephemeral chat text), and how should states whose `Next:` step stays chat-only be displayed?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Verified Code And Spec References

- `src/extensions/dude/frontend/feature-view.jsx`: `StatusCard` renders `Waiting on you: approve the design` (`Who acts: You`) whenever `hasDesignGate(p)` is true, filters `work` out of `actionsFor(stage, row)` while that gate holds, and omits `Open in Review` when `preview.records.length === 0`. The `Design` tab renders `design_status` and falls back to `preview.reason`, and `lifecycleSteps` marks the `Design approval` timeline step with the `gate` glyph whenever `hasDesignGate(p)` is true.
- `src/extensions/dude/lib/needs-you.mjs`: `LIFECYCLE_ACTIONS` and `LIFECYCLE_ACTION_INSTRUCTIONS` define the closed 8-action allowlist (`define`, `ship`, `work`, `flag`, `reopen`, `brainstorm`, `track`, `memory-update`) validated by `parseLifecycleActionBody`. None of the seven item-level actions starts or continues Phase 1 design mockup work.
- `src/skills/dude-engine/lib/work-progress.mjs`: `workProgress` emits `{ kind: 'design-approval', source: design.source }` in `gates` whenever `design.status` is neither `'approved'` nor `'unavailable'`, so `exploring` and `proposed` currently produce the same gate while `checkpoints` records only `design-proposed` and `design-approved`.
- `src/extensions/dude/frontend/needs-you.jsx`: `previewEligibility` enables `Open in Review` only when the live Inbox feed holds a pending owner-qualified `preview` request for that exact feature; `preview_path` alone does not grant Review entry.
- `.dude/specs/089-dude-canvas-redesign/spec.md`: establishes the direction that routine lifecycle steps run from Canvas controls while chat stays secondary (`Visual Intent -> Should Feel`, `Scope And Surfaces` items 5 and 7, and departure `D5`).
- `.dude/specs/099-canvas-rich-new-work-intake/spec.md`: the triggering Feature `099` record (`work_type: design`, `design_status: exploring`, `preview_path: .dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html`, with `.dude/specs/099-canvas-rich-new-work-intake/design/` not yet created on disk).
- `.dude/ideas/102-canvas-interactive-workflows.md`: potential related shared-outcome Epic (`canvas-interactive-workflows`) for interactive Canvas workflows built on `089-dude-canvas-redesign`. Noted strictly as non-authoritative context; `102` was not modified, and this draft declares no membership in or dependency on `102`.

### Applicable Project Guardrails For Future Definition

- Mandatory UI mockup approval applies to Canvas UI changes (`design_status`: `exploring -> proposed -> approved`) against the `052` / `089` continuity baseline before editing UI source.
- Keep it simple (YAGNI): prefer deterministic canonical-state derivation and bounded closed actions over speculative chat parsing or unbounded prompt execution.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-15T18:50:14Z - brainstorm: Captured first draft from session flag requesting Canvas representation for coordinator Next actions.
