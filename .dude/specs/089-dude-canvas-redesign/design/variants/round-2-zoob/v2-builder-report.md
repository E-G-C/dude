# Round 2 (v2) builder report (FluentUI reviser), as returned to the coordinator

Final v2: `dude-canvas-zoob-v2.html`, 278,590 bytes, SHA-256 `e7b76967c05d81491e29596d53c790409f92b4d8ec790dea890366b97d6333b5` (after the coordinator's classification-word correction; the pre-correction build was 278,546 bytes, SHA-256 `5e43f65bb743df77ab3b53a5930a6330deb6a3083774bdef0ce8cdfcfd03e0af`). v1 unchanged: `87c7d0419e2faf798b2f7662d00ff9e3d94bb6349b25a5947da9e0e216988479`. Round-1 screenshots in `screenshots/` untouched. Same strict CSP, no network calls. The builder has not self-approved; the coordinator has not re-run its checks.

URL parameters: `?screen=1-10&appearance=dude-light|dude-dark|app-light|app-dark&density=compact|comfortable&state=...&wording=today|089&host=on|off&w=full|1440|1080|768|560|280&notes=1`; `?theme=light|dark` is an alias.

| # | Screen | Opens with |
|---|---|---|
| 1 | Overview | Show Open (11), nothing selected |
| 2 | Now: completed feature 097 | Working on 097, evidence column docked |
| 3 | Now: draft idea 089 | Choose request (2) |
| 4 | Now: work in progress | Illustrative 097 state, T002's detail open |
| 5 | Needs you | 6 illustrative current requests (4 blocking, 2 advisory) plus 1 receipt, Browsing 097 |
| 6 | New idea | No current requests |
| 7 | Review | Illustrative design review; the artifact is the round-2 Overview, scaled |
| 8 | Settings: Packs | Installed tab, design pack selected, details docked |
| 9 | Settings: Sources, Accounts, Appearance, About | Appearance by default; `&section=` picks another |
| 10 | Find work | Opens with an empty query over screen 2 |

Screenshots: 42 files in `screenshots-v2/` (`s01`-`s10` dude-light 1440; `s01`, `s02`, `s05`, `s07` dude-dark 1440; `s01`/`s02` with `app-light`/`app-dark` host frame; `s01`, `s02`, `s04`, `s05` at 560; `s01`/`s02` at 280x450 DPR 2; `s01` at 768; `s01` comfortable density; `s01` Show All and `s01` Closed and `s02` with `wording=089`; states: `s02` conflict, `s06` disconnected, `s05` requests-unconfirmed, `s01` first-load, `s01` long-titles at 560; Design notes; extras: rail expanded 1440, rail overlay 560, Review inspector drawer 768, Find work 280x450, delivery-uncertain, unavailable, Now long titles 280x450).

Builder-reported verification on the final build: functional checks 28/28; `/` and Ctrl/Cmd+K checks 6/6; disabled-reason checks 5/5; 089 wording checks 10/10 (word fix re-check 47/47); 135 screen, state, and width combinations with no errors.

## Findings 1-12 (builder's disposition)

1. Accepted. Find work Tab order: field, result type, Show, results, Close, back to field; Esc returns focus to the finder. "Show all 104 in Work" is keyboard-reachable and shows all 104; Work with Show All lists 104. Ctrl+K and Cmd+K do nothing; "/" opens Find work but types a slash inside a textarea or the Find work field.
2. Accepted. Command bar holds only the rail toggle, the finder, and Refresh; nothing overflows or clips at 280x450, 768, 1080, or 1440, including a stress-length selected title at 280.
3. Accepted. Work sidebar and right panel removed; the evidence column docks only when the content area is at least 1032px.
4. Accepted. No record tabs, breadcrumbs, second search, or Overview inspector. Typing a query leaves Working on 097 unchanged; opening a result replaces Working on; Clear returns to All records with focus on the finder.
5. Accepted. One click on a row opens Now. Back to Overview restores scope, scroll position (4380 -> 4380), and focus on the row. Narrower than 1032px, task detail opens under its row, focus moves into it, and Close returns focus to the row.
6. Accepted in part. One form at a time: list and detail side by side at 1032px or wider, list-then-detail below. Drafts kept per request; other requests visible as summaries.
7. Accepted. Request sidebar gone; artifact is a real scaled clone of the Overview. Box drawing, comment pins, arrow-key moves, and corner positions work. Inspector docks when wide; narrow, it is an overlay drawer with a focus trap, and Esc returns focus.
8. Accepted. 10 states; strings grepped from today's `app.jsx`, `needs-you.jsx`, `use-canvas-data.js`, or `projection.mjs`. Disabled actions name their reason to assistive technology (delivery uncertain: Send response and Defer disabled with "Delivery uncertain The connection was interrupted. Delivery may be uncertain; nothing will be resent."; disconnected: Submit and Save disabled with "Canvas is reconnecting to the joined session. Nothing is sent until the connection is current.", draft kept, Cancel works).
9. Accepted. Four appearances using 085's observed fixtures verbatim, plus the simulated host frame; no contrast failures.
10. Accepted. Compact rows below 620px of list width (list is 512px in a 560px frame); at 768 the list is 720px and keeps its columns. Accessible row names give number, title, status, progress.
11. Accepted. Raspberry limited to selection, active nav item, focus, links, and one primary action per view; explanations on the neutral soft surface; blocking and advisory are words with icons.
12. Accepted. Density switch, plus a realistic Fluent v9 mapping in Design notes D.

Clarifications (builder followed today's code): rail overlay threshold is 720px, not 760 (062 approved the 719-to-720 transition); the dock breakpoint is measured on the content area (1032px = a 1080px frame with the rail collapsed), so expanding the rail inline at 1080 undocks the column; the Now header shows the path, as today, rather than the slug; "Read only" stays beside Tasks; today's eyebrows stay in `today` wording; Settings keeps its existing section tabs and pack views; the conflict state labels the retained block with today's "Last complete read <time>" under a dashed rule beside the projection message, with no invented "Retained" label; on 089, Waiting for you shows only Clarification and Scope choice, because the Design review request is bound to 089's future feature (FR-029 exact-item rule).

Fixed in the builder's last pass: Needs you secondary buttons (Defer, Save as idea, Decline, Send decline, Request deferral, Capture this intent) are disabled with the reason whenever Send is, as today; the conflict evidence column now shows today's "Stage unavailable · Progress not established" and "Open questions: Not exposed."; first load hides Show counts; requests-unconfirmed uses one column; notice titles gained a separating space; the mock strip wraps at 900px and wider.

## Design notes C, verbatim (departures still needing approval)

1. Command bar without a title. The bar holds the rail toggle, the finder, and Refresh. The "Dude" title and workspace label go, and the toggle moves from the top of the rail into the bar's first cell, directly above the rail. Convention: VS Code panel views and Outlook's navigation toggle. Why: the host panel already titles the canvas "Dude", and a 560px panel at 200% zoom leaves 280px for the whole bar.
2. Find work opens a search dialog. The finder opens one dialog with an empty query. It searches work in the current Show scope, plus current requests, packs, and commands. With a record selected you can search without pressing Clear first, and opening a result replaces Working on. Today the finder filters in place, shows a popup list on other views, and becomes a Find work button below 480px; 062 recorded that switching work requires clearing first. Convention: GitHub's header search, a button that opens its search dialog. Why: one search surface at every width, while Overview keeps its place.
3. Proposed "/" shortcut. "/" opens Find work when focus is not in a text field. Ctrl+K and Command+K are not bound, because the host may own them. Convention: the "/" search key in GitHub, Gmail, and YouTube. It needs a check inside the host.
4. Overview keeps its place while a record is selected. The list keeps its Show scope and scroll position and marks the Working on row, and Back to Overview returns focus to that row. Today Overview narrows to the selected record until Clear. Show moves from the finder into Overview's header as a three-part control with counts. Convention: GitHub's issue list and Outlook's message list return you to where you were. Why: one click to Now and back without losing your position (finding 5).
5. Needs you master-detail. When the content area is 1032px or wider, compact request summaries sit beside one open request, as in Outlook's reading pane. The open request shows "Why your input is needed" and "What this unblocks" first, then the record and owner directly above the response, and the request reference and source after the actions. Drafts stay with each request. Why: one response form at a time with the other requests in view (finding 6).
6. Rail count. Needs you shows the number of current requests, blocking and advisory, as a neutral counter, and its accessible name gives both numbers. Today the rail shows no count. Convention: unread counts in Outlook and Teams, and GitHub's Counter.
7. Review inspector docks. When the content area is 1032px or wider, Comments and geometry is a side column beside the artifact; narrower, it stays today's overlay drawer. Done becomes a secondary button so Send annotations is the one primary action. Convention: Fluent 2's inline and overlay drawers.
8. State beside the content. On conflict, Now's Current instruction unavailable notice gives the exact projection message instead of today's generic text, and the last complete read stays visible under a dashed rule, with task detail withheld and the reason beside Tasks. Today withholds the content and shows only the word "conflict" after Source freshness, in the footer and the evidence column, with the message in the footer's tooltip. Refresh shows a busy state after the first load. The footer collapses to one summary below 720px. Disabled buttons in a Needs you request (send, decline, deferral, and capture) and in New idea (Submit and Save) name their reason for assistive technology. Today only New idea links a reason, and only while an import is waiting. Disconnected, New idea gives today's Request import reconnect wording as that reason instead of the read error (section E). Now's metadata line adds the lane. Why: finding 8.

## Contrast, lowest ratio per category (builder-measured, 18 pages x 2 densities per appearance)

| Appearance | Text | Muted/soft | Accent | Status text | Control edge | Status shape | On fill |
|---|---|---|---|---|---|---|---|
| dude-light | 6.69 | 5.86 | 5.81 | 15.52 | 3.38 | 4.40 | 6.63 |
| dude-dark | 6.26 | 4.82 | 5.10 | 10.81 | 3.23 | 4.82 | 7.92 |
| app-light | 5.85 | 4.54 | 7.09 | 11.25 | 5.46 | 3.75 | 9.49 |
| app-dark | 6.89 | 5.34 | 5.07 | 13.22 | 5.12 | 4.78 | 5.12 |

Target size (SC 2.5.8): 0 failures across 476 targets at 1440 and 448 at 280x450 (checkboxes and radios measured by label box). Focus not obscured (SC 2.4.11): 0 obscured on screens 1, 2, 4, 5, 7, 8 at 1440 and 280x450, and arrow/page keys through all 104 rows. 200% reflow at 280x450 DPR 2: 34 views with no page overflow, element overflow, or clipped text.

Density recommendation from the builder: ship `comfortable` first (maps to Fluent sizes directly); `compact` needs theme tokens plus one central set of overrides (Button 28px, inputs 28px min-height, Table rows 26px, TabList 28px).

## Known gaps (builder)

- Illustrative content: the requests and receipts, screen 4's in-progress state, screen 7's annotations.
- Now has a full read only for 089 and 097.
- Mock notes instead of dialogs for pack operations, Add source, Sign in, document readers, Reload packs, and Request import.
- Host-only checks not done: whether "/" conflicts with the real host, and the real host theme.
- At 280px the finder wraps a stress-length selected title to eight lines (about 165 of 450 CSS px) to avoid clipping; a clamp would save space but clip.
- 089 wording: Find work rows also use the 089 stage words (beyond the brief); summary lines keep today's words. Classification words now follow 067's round-3 mapping (create "New", maintain "Maintenance", explore "Exploration", fix "Fix").
- Refresh busy state is a proposal (C item 8).

## Coordinator observation (not yet reviewed)

At 280x450 (200% zoom of a 560px panel), Overview's existing explanatory text (the selection sentence, count line, closed-records note, and the open hint) fills the first viewport before any work row appears (`screenshots-v2/s01-overview-dude-light-280x450-dpr2.png`). The wording is today's; the placement is a layout question.
