# Implementation Plan: Express Shipping for Work Items

## Technical Context

- **Language/Version**: ES2022 JavaScript, JSX, CSS, Node.js 24+, Markdown rules.
- **Primary Dependencies**: React 19 and Canvas components already in the bundle.
- **Storage**: None added.
- **Testing**: `node:test`, Canvas browser suites.
- **Target Platform**: Chat, and Canvas in WebKit and Chromium.
- **Project Type**: Desktop extension and agent rules.
- **Performance Goals**: No extra request.
- **Constraints**: `@dude ship` and messages without `express` stay unchanged.

## Guardrail Check

The dialog waits for the user's approval of the mockup, shown within the workspace from
`.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html` as adapted by 089.
The answers to Q5 and Q6 are the user's exception to that rule for express runs. In Phase 1,
the coordinator adds it to `.dude/memory/guardrails.md`.

## Measurements on 2026-12-27

`app.js` and `app.css` share one startup limit. They use 414,326 of 415,744 compressed bytes,
and 1,024 must stay free, so 394 are left. If the dialog needs more, raise the limit to
416,768 and give the reason in the comment, as 100 did.

## Phase 1: Message, rules, and chat (T001@fbd5df08)

1. In `src/extensions/dude/lib/needs-you.mjs`, let `ship` take an optional
   `express: { allow: [...] }` with the closed values `look`, `screens`, and `architecture`,
   without duplicates. An empty list is valid. Build it like `brainstorm` in
   `parseLifecycleActionBody`, `lifecyclePromptSummary`, and `lifecyclePrompt`. The prompt says
   what each value allows and that everything else these three name is forbidden.
2. Put the rules in a new `### Express Shipping` in `## Ship` of
   `src/skills/dude-work-intake/SKILL.md`. A small item goes the way of a bounded bug in
   `## GitHub Issue Intake`: implementer, `Tester`, independent review, no package. The Spec
   Lead then sets `status: resolved` with a short `## Resolved` section, and the coordinator
   logs the close. A bigger item takes the existing definition and Work route. The question at
   the start also asks for the approval that `### Declared Prerequisites` needs.
3. Point to it in one or two sentences from `## Ship` in `src/agents/dude.agent.md`,
   `### Explicit Ship` in `src/skills/dude-feature-definition/SKILL.md`, `## Stops` in
   `src/skills/dude-work/SKILL.md`, and `## Approval Gate` in
   `packs/design/skills/dude-pack-design-workflow/SKILL.md`, where the Reviewer judges
   screenshots of the mockup.
4. In `src/agents/dude-reviewer.agent.md`, add a short section: in an express run, the
   Reviewer chooses one of the given options instead of giving a verdict, also on architecture.
5. Keep the existing Ship checks. They reject sentences such as "Ship answers", so make
   "express shipping" or "the Reviewer" the subject.
6. Update the command list and `@dude ship` in `docs/commands.md`. Sync the copies with
   `node scripts/build-dev.mjs` and `compose refresh design`.

## Phase 2: Dialog (T002@a53d000f)

1. In `StatusCard` in `src/extensions/dude/frontend/feature-view.jsx`, add the choices with
   `RadioGroup`, `Checkbox`, and `Field`. All three checkboxes start selected. Closing the
   dialog resets the choices.
2. Let `lifecycleAction` in `src/extensions/dude/frontend/use-canvas-data.js` pass `express`
   on. Today it sends only the fields it knows. `Session prompt` shows the sent payload.
3. Set `STATUS.Closed` to "Closed without a definition package. Activity shows how it ended.
   Reopen returns it to Captured." Two tests pin the old text.
4. Change rules 1 and 2 of `### Express Shipping` in `src/skills/dude-work-intake/SKILL.md`:
   in chat, all three changes are allowed, except those that the message rules out, and Dude
   doesn't ask for limits. Change the matching sentences and the example in
   `docs/commands.md`. Sync the skill to `.github`.
5. Update the Canvas part of `docs/commands.md`. Rebuild, sync the assets, and update their
   pinned hashes and sizes.

## Verification

Unit tests check the message, contract tests pin the rules, and a browser test runs the dialog
with the keyboard. `tasks.md` names the files.
