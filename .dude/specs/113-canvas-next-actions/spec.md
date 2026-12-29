---
title: Canvas Next Action Representation
slug: canvas-next-actions
work_type: design
design_status: approved
approved_direction: "Round 2: each kind of next step shows its purpose with a shape of its own"
preview_path: .dude/specs/113-canvas-next-actions/design/canvas-next-actions.html
---

# Design Proposal: Canvas Next Action Representation

Whenever Dude's `Next:` needs or tells the user something, Canvas shows it as a card. The user
sees at a glance what Dude needs and why, and answers with a click instead of typing in chat.

## Visual Intent

A card shows its intention, and its main button leads to the place that Canvas already has for it:
`New work`, the questions on an idea's page, Review, the permission, or the `Ship` dialog. The card
never rebuilds such a place.

The card is the first thing on a page, and its buttons are at the bottom. It has no "What" or "Why"
headings and shows no technical details.

## Scope And Surfaces

In scope are the card, the page of a message in `Inbox`, the status of a mockup on an item's page,
and Dude's rules for its `Next:`.

Out of scope:

- Delivering changes gets no button, dialog, Git check, or question to GitHub of its own. It is a decision like any other.
- `New work`, the answers on an idea's page, and the actions of an item keep waiting until Dude is idle. Only the card and its forms send at once.

The card departs from earlier specs in three points: it sends without waiting until Dude is idle
(FR-022 of 089), comes back after a restart (FR-011 of 057), and lets a text alone answer every form
(FR-011 of 098).

The user approved the [round 2 mockup](design/canvas-next-actions.html) (sha256 4224db0a71173215959054b7461ea5d4da22af944ec2670998ce65167f96f725) on 2026-12-28T18:29:34Z.

## Build requirements that override the mockup

- If sending fails or the question is outdated, the card and a form in `Inbox` keep the user's text and say why, in the style of today's warnings and in view even in a small window.
- The mockup shows only `Open in Review` for a mockup that is up for review. Once the user has opened it there, `Approve in Inbox` is added (FR-004, FR-026).
- The mockup shows a next step in `Inbox` only with a form. Without one, its page shows the same as the card.

## User Scenarios

### US1 - Answer a decision with one click (P1)

**Independent test:** While a background command is running, Dude ends a reply with "Split off the
councils as an idea of their own?". The card appears without `Refresh` and shows what each answer
leads to. Click "Split them off". Dude starts on it at once, and the card says what was sent.

### US2 - Get every other kind of next step (P1)

**Independent test:** Go through one real `Next:` of each other kind in FR-003. Each card shows its
intention, its main button answers or opens the right place, and the one to try is back after a
restart of the app.

### US3 - See the true status of a mockup (P2)

**Independent test:** Open an item without a mockup, one whose mockup isn't up for review, and one
with an open review. Canvas asks for an approval only on the last one. On the other two,
`Ask for mockup` leads to a review.

## Key Entities

A **next step** is what Dude's `Next:` says, and the **card** shows the current one. A **note** (the
first two kinds in FR-003) needs no answer. A **request** is something that Dude waits for in the
middle of its work.

## Functional Requirements

The card:

- **FR-001:** Canvas shows Dude's current next step as a card at the top of every page except `Inbox` and Review. It appears without `Refresh`, and chat still shows the `Next:`.
- **FR-002:** The card says in plain sentences what Dude needs and why, or what the user should know. If it belongs to an item, it names and opens that item.
- **FR-003:** Each card has the word, an icon, the visual part, and the main button of its kind. Everywhere in Canvas, requests use the same words. A list has a sign if its entries are added (plus), changed (pencil), or deleted (trash can).

| Word | Visual part | Main button |
| --- | --- | --- |
| Nothing to do now | Track: what Dude does now and next | `Got it` |
| Good to know | None | `Got it` |
| Decide | Tiles for answers that say what they lead to. If it helps, a list of what it's about or a track of where something stands | An answer, or `Choose in a form` |
| Start new work | The three ways of `New work`: `Describe work`, `GitHub issue`, and `Report a problem` | Each one opens that page with this way selected. What the user has typed there stays |
| Answer questions | List: each open question with Dude's recommendation | `Answer the questions` opens them on the idea's page. `Use the recommendations` is an answer |
| Next stage | Track: the item's recorded stages | The next step, such as `Define`, is an answer. `Ship` opens its dialog on the item's page |
| Try it out | Numbered steps | `It works`, or `Something is wrong` with a text |
| Review a mockup | A small picture of the mockup | `Open in Review`, later `Approve in Inbox` (FR-004) |
| Allow | What happens, and a list of what is affected | Opens the permission |
| Answer a question | None | Opens the question |

- **FR-004:** A request gets the same card, with "Dude is waiting for this". Its main button opens a mockup in Review and everything else in `Inbox`. Once the user has opened the mockup in Review, `Approve in Inbox` is the main button, and `Open in Review` stays beside it.
- **FR-005:** An item's `Overview` and `Design` tabs show no card for the review of its own mockup, because both already have `Open in Review`.

Answers:

- **FR-006:** A card has up to four answers, and one can be marked as Dude's suggestion. Except for a note and new work, a next step also has a field for an answer of the user's own.
- **FR-009:** `Got it` removes the note and sends nothing.
- **FR-010:** If Dude needs several answers at once or a date, the decision has a form in `Inbox`. The form starts empty, and a suggestion for the whole form is an answer on the card.
- **FR-011:** The page of a form has one collapsed field, "Add a note or write your own answer". Its text goes along with the form's button, or alone with `Send only this text`. A form with a button of its own has no `Send response`.

Sending:

- **FR-012:** An answer reaches Dude at once, even while background agents or commands are running.
- **FR-013:** Dude gets the question, its item if it has one, and the answer. From a form, Dude gets only what the button sends and the user's text.
- **FR-014:** The card then says what was sent, until Dude's reply ends or a newer card arrives.
- **FR-015:** Canvas accepts one answer, and only to the current card. An outdated or second click sends nothing.
- **FR-016:** If sending fails, the card stays.

One current card:

- **FR-017:** A newer next step or request replaces the card. A note never replaces a card that still needs an answer.
- **FR-018:** If Dude sends the same next step again, the card and a typed answer stay. If a newer card arrives, the old one stays as outdated only if the user has already typed something. An open but empty field doesn't keep it.
- **FR-019:** A message from the user removes the card. A finished background agent or command removes only a note. A run of a mini-app removes nothing, and neither does Dude when it continues by itself in autopilot.
- **FR-020:** Dude can remove the card when its question has settled itself.
- **FR-021:** After a restart of the app, the card is back, unless it showed a request.

`Inbox`:

- **FR-022:** Every next step except a note is also a message in `Inbox`.
- **FR-023:** The page of a message starts with what Dude needs and why. Paths, IDs, and checksums are in collapsed technical details. The page of a permission stays as it is.

The item's page:

- **FR-024:** Canvas asks the user to approve a design only while its mockup is up for review. Otherwise, it says that there is no mockup yet or that the mockup isn't up for review. Once the user has answered, it says that Dude got the answer, until Dude has recorded it or puts a new version up for review. The status card, the timeline, and the `Design` tab agree.
- **FR-025:** While a design isn't approved and no mockup is up for review, the status card and the `Design` tab offer `Ask for mockup`. Dude then puts a new or existing mockup up for review and doesn't build the feature.
- **FR-026:** While a mockup is up for review, the status card and the `Design` tab have the same buttons for it as the card (FR-004), and no others. All other actions are in the menu of the status card, which says why they wait.
- **FR-027:** No page says that the user has nothing left to do.

Rules for Dude:

- **FR-028:** Before each reply whose `Next:` needs or tells the user something, Dude passes it on to Canvas, except in a Side chat.
- **FR-029:** If the user's message doesn't answer the question and Dude still needs the answer, its next `Next:` asks again.
- **FR-030:** Dude first asks what its `Next:` intends, and takes the kind that shows it. If it isn't obvious what an answer leads to, the answer says so. If no kind fits, Dude still passes the next step on. It takes "Decide" if it needs an answer, with a form made for this case if answers alone aren't enough, and "Good to know" if it doesn't.

## Edge Cases

- If Canvas is closed when a card arrives, the card is there once Canvas opens.

## Visual Success Criteria

- **VSC-001:** Match the approved mockup in light and dark. Contrast: 4.5:1 for normal text, 3:1 for essential lines and focus.

## Measurable Success Criteria

- **SC-001:** One click answers a decision, and Dude starts on it although a background command is running.
- **SC-002:** After a restart of the app, an open question is back with its answers.
- **SC-003:** For every kind, the user sees what Dude intends, what it needs, and why without opening anything.
- **SC-004:** With the keyboard alone, the user can answer a card and a form.
- **SC-005:** Every example of a form passes the check of the Agent UI Specialist against A2UI 1.0.

## Assumptions

The kinds are Dude's proposal, based on the 106 `Next:` lines of one session. The user approves them
with the mockup.

## Revision Log

- Round 1, sent and [reviewed](reviews/7f0187c4-7170-4ce6-a949-c0bc79de2818/report.md) on 2026-12-28: "My only comment is to be explicit and that represent accurately the intention. So work harder on the visual representation of the intention itself. That's all. Overall, good job." The two marks: `Got it` belongs at the bottom, and new work should "reuse a link to the new work intake rather than offering an option to create an idea ad hoc".
- Round 2, sent and approved on 2026-12-28, without comments.
