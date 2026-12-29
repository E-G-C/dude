# Implementation Plan: Canvas Next Action Representation

## Technical Context

- **Language/Version**: ES2022 JavaScript, JSX, CSS, Node.js 24+, Markdown rules.
- **Storage**: One small file per session, outside the project.
- **Testing**: `node:test`, Canvas browser suites in WebKit and Chromium.
- **Constraints**: `request` and `acknowledge` stay as they are, with two exceptions: A text alone can answer every form, and a `permission` can say what happens to its targets (`effect`).

## Guardrail Check

Nothing is built before the user approves the mockup ("Wait for my approval before you build."). It
shows the change within `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html` as
adapted by 089. No guardrail has to change.

## Measurements on 2026-12-28

- **Events**: In the log of one session, none of the 140 `system.notification` events arrived as a `user.message`, and the session ID stayed the same over all restarts.
- **Answers**: Measured once, in a separate session with a running background command (SDK and CLI 1.0.126-4, as in the app). While Dude was idle, `send` with `mode: "immediate"` started a turn after 0.01 s, 57 s before the command ended. During a turn, the message arrived as `steering`, also at once.
- **Idle**: In that run, `assistant.idle` came while the command was still running, and `session.idle` only after it had ended.
- **Own message**: `user.message` had the `displayPrompt` as its `content` and the `messageId` that `send` returned.
- **Real runtime**: With 1.0.126-4 and a scripted model, an answer arrived after 5 ms while a background agent was running. With a background command, a click started Dude's turn after 16 ms. `assistant.idle` came 2.1 s later, and the command kept running for more than a minute.
- **Not measured**: an answer that the extension sends inside the Copilot app itself.
- **Size**: `app.js` and `app.css` use 421,250 of 422,912 compressed bytes, and 1,024 must stay free, so 638 are left.

## Phase 1: Message, card, and answer (T001@c4e91b07)

1. In `src/extensions/dude/lib/needs-you.mjs`, add `op: "next"` to `dude_needs_you`. It returns at
   once and gives the reason in `message` if it refuses.

   ```json
   {"op": "next", "next": {"kind": "decision", "title": "Split off the councils as an idea of their own?",
     "why": "They have become a feature of their own.", "ideaPath": ".dude/ideas/121-canvas-direct-fix.md",
     "answers": [{"label": "Split them off", "detail": "You get 121 sooner, with one agent.", "suggested": true},
       {"label": "Keep them in 121", "detail": "121 waits for the councils."}]}}
   ```

   - `kind` is `note`, `decision`, `new_work`, `open_questions`, `next_stage`, or `try`. Each has a `title`, as short as that of a request, and `why` in Markdown, which only a `note` can leave out. `open_questions` and `next_stage` also need `ideaPath`.
   - `answers` (up to four) have a `label` and, if needed, `detail` and `suggested`. Only `decision`, `new_work`, and `next_stage` have them. Canvas adds all other buttons from FR-003 itself.
   - `steps` are texts for `note`, `decision`, and `try`, which needs them. A track starts with the current one. Only `decision` has `items`, each with `text` and, if needed, `detail`, and a form in `a2ui`. It needs `answers` or a form.
   - An optional `effect` beside `items` says what happens to all of them: `add`, `change`, or `delete`. The `fields` of a `permission` get the same one for their `targets`.
   - For `open_questions`, read the idea file as for a request, and take the unanswered questions with their recommendations from `parseBrainstormLedger`. Refuse the card if there are none. `Use the recommendations` needs one for each.
   - `next: null` removes the card, and so does a missing `next`, because a flat schema can't offer `null`.

   Describe each field in the schema, because Dude sees the schema with every reply.
2. Keep one card with an ID in `createNeedsYou`, add it to `read()`, and announce it with
   `publish('workspace')`. The same content keeps an unanswered card, and a new request removes it.
   If a `note` would replace a card that needs an answer, keep that card and say so in the result.
3. In `lib/copilot-host-adapter.mjs`, pass on `system.notification` and `assistant.idle`. A
   notification removes only a note. A `user.message` removes the card, unless it comes from a
   mini-app (`externalSendSlot` is taken) or from autopilot. There, the runtime continues by itself
   with a `user.message` that has `isAutopilotContinuation: true`. It removes nothing, not even a
   note. While an answer is on its way, no `user.message` removes the card. After that, only one whose
   `messageId` isn't the answer's does. Whether it arrives as `steering` makes no difference. Don't use
   `assistant.turn_start`, because it also comes between the steps of one reply.
4. In `lib/canvas-server.mjs`, add `POST /api/needs-you/next`, guarded like `respond`. The page sends
   the card's ID with `Got it`, an answer, or the form's button and data. A text goes along with an
   answer or a form, or alone. Check a form with `validateA2uiSubmission` and `clickedButton`. Also add
   `GET /api/needs-you/picture` for the picture of a mockup: a PNG among the `assets` of the `preview`
   request that has the mockup's name. Today's checks cover it, and the page names only the request.
5. Send the answer with `sendImmediate`, without the idle check. The message names the question, the
   path of its idea file if it has one, and the answer. The `context` of a form's button and the
   user's text follow as literal user data. `displayPrompt` shows only the answer in chat. The card
   says what was sent until `assistant.idle`. For a form, it has the rows for "You sent"
   (`buildA2uiSummary`): the user's choices that the clicked button sends, or the button's text if it
   sends none, and the user's note.
6. Save an unanswered card with a new `lib/next-card.mjs` as `next-<session ID>.json` beside Canvas's
   settings (`lib/canvas-preferences.mjs`), and read it back in `bindHost`.
7. In `responseFor`, let a text alone answer every form, as it does for `fact` today.

## Phase 2: Card and message page (T002@7d2fa6b3)

1. In `app.jsx`, render a new `src/extensions/dude/frontend/next-card.jsx` as the first child of every
   panel except `needs`. It shows the card from `read()` or, if Dude is waiting, the newest open
   request. For FR-005, ask `previewEligibility`.
2. Draw a track like the list in `LifecycleTimeline`, but without its buttons. For `next_stage`, export
   `lifecycleSteps` and give it the item's row. The recorded stage counts as done, and the one after it
   is marked "Next". If the item is in progress, Execution is marked "Now" instead, and nothing is
   "Next". A permission shows `consequences` as its text and `targets` as its list, always with
   the same careful look. Other requests show their `prompt`. The sign of a list comes from its
   `effect`: a plus, a pencil, or a trash can, which a screen reader hears in words. Without `effect`,
   it's a dot. Each question and each recommendation has at most two lines and is then cut with "…".
3. The main buttons use what `app.jsx` has: `newIdea`, `openWork`, `reviewEntry`, and `selectRequest`.
   For `new_work`, set only `mode` in the draft of `New work` (`describe`, `github`, or `problem`), so
   that the user's texts stay. For `Ship`, set `confirm: 'ship'` in the item's view, so that the dialog
   opens with the page. `reviewed` says whether the user has opened this version of a mockup in Review.
   If so, `Approve in Inbox` is the main button and uses `selectRequest`.
4. Send answers through a new function in `use-canvas-data.js` that doesn't ask `lifecycleBlocker`.
5. Use one list of words for the card, `needs-you.jsx`, `feature-view.jsx`, and `About Inbox` in
   `app.jsx`. A `note` with `steps` is Nothing to do now, and one without is Good to know. `preview` is
   Review a mockup, `permission` is Allow, `scope_choice` is Decide, `manual_observation` is Try it out,
   and `onboarding` and `fact` are Answer a question.
6. In `needs-you.jsx`, list every next step except a note as a message, and show its form or the same
   as the card on its page. `History` leaves it out, because chat has the answer. On the page of a
   message, "Dude is waiting for this" replaces "Blocking" and "Advisory". The `Blocking` filter stays.
7. `Send response` stays for a form without a button of its own and for requests without a form. For a
   card's form, "You sent" shows the rows from Phase 1.
8. Rebuild. Raise the startup limit by what is needed and give the reason in the comment, as 100,
   121, and 124 did.

## Phase 3: Status of the mockup (T003@b85c0e1d)

1. In `lib/projection.mjs`, report the design status and whether the file at `preview_path` exists, for
   the opened item and in the rows of the work index (`rowsFor` in `workbench.jsx`). Without the rows,
   the track of a `next_stage` card would skip the design approval.
2. From that and `previewEligibility`, derive the states of FR-024. Dude got the answer if the item's
   newest `preview` request in `data.needs.requests` has a receipt with `recognizes: 'canvas_response'`
   and nothing newer is up for review. `StatusCard`, `lifecycleSteps`, and `Design` in
   `feature-view.jsx` use them. `ProcessLoopDiagram` in `diagrams.jsx` asks for the approval at the
   review instead of `Proposed`.
3. For FR-026, `StatusCard` and `Design` show `Open in Review` whenever a review is open, and also
   `Approve in Inbox` once `reviewed` is set. `StatusCard` leaves that request out of its open requests
   and puts all other actions into the menu. The reason from `lifecycleBlocker` moves there, too.
4. Add the action `mockup` for features to `LIFECYCLE_ACTIONS` and `LIFECYCLE_ACTION_INSTRUCTIONS` in
   `lib/needs-you.mjs`, without a confirmation. `Ask for mockup` is the first button in the status
   card, also when a task is blocked.
5. Replace "Who acts: No one", "Nothing is waiting for you on this work item.", and "Nothing is
   waiting on you." with what Canvas really knows, such as "No open requests".

## Phase 4: Rules for Dude (T004@e6a3974f)

1. In `src/skills/dude-work-intake/SKILL.md`, add `### Pass On The Next Step` to `## Needs You
   Handoff`, with the kinds in a table, one example per shape, and the rules from FR-010, FR-020, and
   FR-028 through FR-030. Without the tool, Dude writes only in chat. With a `preview` request, Dude
   sends a picture of the mockup. If the entries of a list are added, changed, or deleted, Dude sets
   `effect`, also in a `permission`. Titles can contain code in backticks, but the labels of answers are
   plain text. The text of a request and the `why` of a next step are one or two sentences. The card
   shows them in full, and long ones push the buttons out of view.
2. Add the exception for the card to rule 1 of `### Admit The Request` and to the idle rule in
   `### Explicit Capture And Deferral`.
3. Add one sentence to `## Response` in `src/agents/dude.agent.md`, and describe the card and the page
   of a message in the Canvas part of `docs/commands.md`.
4. `SKILL.md` and `docs/commands.md` still say that a text alone answers only a `fact` request. Correct
   both: It answers every form (FR-011). The guide also still names Canvas's old size limit (about line
   3136).

## Verification

`tasks.md` names the tests. After the last task, the user restarts the app once, and Dude's first real
card is something to try. The answer to it checks what wasn't measured.
