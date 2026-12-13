# Dude Canvas round 5: builder report

Static design mock for idea 089. Brainstorm-stage exploration; nothing here is approved or product source. Rounds 1 to 4 are unchanged. I wrote only inside `F5/` and ran no git.

## Deliverable

| File | SHA-256 | Size | Lines |
|---|---|---|---|
| `F5/dude-canvas-r5.html` | `b0758735571bc963ee90be88030db7e2de6dec6489afd44bc74796185b56f66c` | 723,603 bytes | 3,028 |

- One self-contained file under the required CSP (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'`).
- Outside the embedded data block, a scan finds 0 `eval(`, 0 `new Function`, 0 storage or cookie access, 0 fetch/XHR/WebSocket/EventSource/sendBeacon, 0 `@import`/`@font-face`, and 0 remote `src`/`href`. The only URLs are inside recorded data text.
- Size split: data 387,259 bytes, CSS 54,104, JS 266,972.
- The build is reproducible: `node harness/build.mjs` rebuilds the same SHA-256 from `harness/src/`.
- `window.__r5` is a mock-only test hook the harness uses to read state.

## The 7 scenarios

URL form: `dude-canvas-r5.html?scenario=N&step=ID`. Mock strip extras: `&state=healthy|busy|disconnected|uncertain|unconfirmed|partial`, `&theme=`, `&colors=app`, `&mode=`, `&fonts=system`, `&text=`, `&density=compact`, `&nav=docked`, `&gray=1`, `&host=on`, `&notes=1`, `&strip=closed`.

| Scenario | Covers | Steps (`&step=`) |
|---|---|---|
| `scenario=1` First run (empty repo) | S1, S2 | `welcome`, `onboarding`, `capture-saved` (try `&state=disconnected` and `&state=uncertain`) |
| `scenario=2` Thinking & definition (real 089) | S3, S4 | `idea`, `define-action`, `guardrails`, `redefine`, `resolved` |
| `scenario=3` Active workspace | S5, S6, S7, S8, S12 | `workbench`, `ship-plan`, `work-active`, `blocked-rejection`, `tracked-beads`, `inbox`, `design-review`, `review` |
| `scenario=4` Completed & closeout (real 097, 094) | S9 | `closeout`, `closeout-094` |
| `scenario=5` Team, Memory & maintenance | S10, S14 | `specialists`, `packs`, `memory`, `maintenance` |
| `scenario=6` Appearance & host themes | S11 | `appearance`, `compare` |
| `scenario=7` Workbench v2 comparison | S13 | `compare-v2` |

## How round 5 answers the four directives

- **Direct actions, no Copy crutch.** Define feature, Ship feature, Start/Continue work, Keep brainstorming, Reopen idea, Report a problem, Track in Beads, Save memory update, Approve plan, and the guardrail Accept/Edit/Reject/Skip are buttons. Each runs a visible handoff: Ready, Sending to Dude session, Dude is working (or Queued when the session is busy), then Confirmed & read back with the result applied to the view. Failure branches:
  - Disconnected disables the button with a linked reason and keeps the text.
  - A pending blocking Inbox item disables Define, Ship, and Work with an inline reason.
  - Delivery uncertain says Canvas will not resend.

  The only command text is a collapsed **Session prompt** disclosure. Design notes D separates "Already wired today" from "Extends the session.send handoff".
- **Label: Inbox.** Count chip "Inbox 6 · 4 blocking", accessible name "Inbox, 6 items: 4 blocking, 2 advisory", or "Can't confirm" when coverage is unknown. Open tab groups Blocking and Advisory; History tab shows all ten receipt outcomes. Design notes E records Requests, Decisions, and Checkpoints as alternatives.
- **Grouping.** Workbench Group by offers:
  - Stage (default), with Captured shown as "Captured · 11 · No tasks yet": no stage cell or empty Tasks column on those rows. Completed (87) and Resolved without implementation (6) start collapsed.
  - Workstreams (dependencies), each with its prerequisite graph.
  - Domain & Kind, from 067 classification words.
  - Lane & Authority.
  - Beads epics, offered only when tracked execution is on.

  Views are List (tree grid), Board (explicit scope), and Map. There is no Triage entry in ordinary navigation.
- **Visuals.** Six information-bearing elements, listed below.

## Visual elements inventory

All six use `--d-*` tokens and change shape as well as color. Each has a text equivalent: an `aria-label` on the figure plus a "Text version" disclosure where the diagram has relationships. Diagram nodes are real HTML buttons laid out by CSS, so text reflows and meets contrast. Edges are SVG paths drawn after layout from measured node positions. They redraw on resize and route around wrapped rows.

| # | Element | Where | Interaction |
|---|---|---|---|
| 1 | Lifecycle & progress timeline | Top of every work item; Appearance preview | Done = filled circle + check with the logged date; current = double ring + caption ("T002 in progress", "Brainstorming · 9 of 11 questions open"); blocked = octagon + cross + "spec-gap · Spec Lead"; human gate = diamond ("Guardrail checkpoint", "Design approval"); upcoming = dashed circle; resolved branch = circle + bar. Horizontal; becomes vertical below 620px of center width. |
| 2 | Task & phase flow (DAG) | Item › Tasks › Flow diagram; Workbench › Map | Phases as columns, tasks as nodes, arrows from real `deps:`; `[P]` parallel tasks stack. Clicking or pressing Enter on a node opens the full canonical unit: instruction, writers (39 / 116 / 10 for 097), verification, covers, scope notes, read-only raw unit, and attributed close events. Checklist and All/Open/In progress/Blocked/Done filters sit beside it. |
| 3 | Shared-outcome / ship prerequisite graph | Workstreams group header, Map view, Ship plan approval | Columns: prerequisites → target → dependents → combined check. In Ship plan approval, the requested feature has the current style, an unrequested prerequisite has a dashed amber outline, and completed ones read "Completed · skipped". Nodes open their items. |
| 4 | Process loops | Item (094 blocked), Item › Design, every Inbox item | Review rejection loop (Implement → Reject → Revise → Re-verify → Re-review → Close) with the active step outlined and a dashed "rejected again" loop. Design loop (Exploring → Proposed → Review & annotations → Approved exact revision) with dashed "design-gap reopens" and "revise" loops. Receipt stepper (Pending → Sent → Accepted → Applied) with a branch node for Deferred, Declined, Stale, Cancelled, Unavailable, Outside input, Delivery uncertain, or Permission acknowledged. A similar handoff stepper shows each direct action. |
| 5 | Segmented progress bars | Work rows, workstream and epic headers, phase headers, closeout, preview | Done solid, In progress diagonal hatch, Blocked vertical hatch, Open hollow outline, 1px gaps; always paired with text ("1 of 4 · 1 in progress"); `role="img"` name lists every count. |
| 6 | Team coordination & role map | Specialists (collapsible) | You ↔ Dude (Coordinator) → Definition, Build & Design (13), Verification, Independent Review & Learning, built from the 19 real `.github/agents/*.agent.md`. Every node opens that specialist. Caption: "Installed roles and coordination boundaries; does not show live assignment." Below 820px it stacks and draws only the first role arrow, and says so. |

## The 13 shipped capabilities

| Capability | Where | Verified by flow |
|---|---|---|
| Empty-repo welcome and capture entry | Workbench empty state → Describe work; Getting started in Inbox | S1 welcome → capture → "Saved: 001 — Email sign-in" → Open saved work |
| Refresh; Reload packs | Top bar Refresh at all five widths; Packs and Pack sources Reload | Reading state, new read time, status bar |
| Global finder and Clear selection | Top bar Find work | Find "097" + Enter; Escape returns focus; Clear keeps the New work draft |
| Full task instruction, canonical unit, status filters | Item › Tasks | T001 node → 39 writers; Done filter |
| Questions, dispositions, source freshness | Item › Recorded questions; right pane | "2 answered · 9 unanswered", "not Inbox items" |
| Identified capture read-back; Cancel to Inbox | New work | Read-back, Cancel → Inbox, draft kept; disconnected and uncertain branches |
| Save as idea | Getting started requests | Literal preview, "Saved: 098", request stays open |
| Full request receipts | Inbox › History and steppers | Sending → Sent → Accepted → Applied; all ten outcomes listed |
| Item-to-Review, sealed history | Item › Design | Review revision r4; sealed history; return focus |
| Complete Review tools | Review focus | Drag-move, corner resize, Shift+arrow resize, Save markup, Restore, Overall notes, element targeting, Undo/Redo, toolbar position, Send vs Approve r4 |
| Pack management | Packs | Installed/Available, Use case, Source, Clear, Reload, Preview → Confirm → Result → Show in Installed |
| Sources, accounts, updates | Settings | Add source; GitHub sign-in scoped to pack reads; Preview update with optional pack update |
| Artifact Import (073) | Specialists and Skills | Source → Review → permission in Inbox → written-file receipt (`&state=uncertain` shows the uncertain-write receipt) |

## Design notes C: departures (verbatim)

1. Active work opens in the wide center pane. The right pane holds sources, links, freshness, and prerequisites, and collapses when it has nothing to show. In round 4, details sat in the right inspector.
2. “Needs you” is renamed Inbox, with an Open tab (Blocking, Advisory) and a History tab of receipts.
3. Lifecycle commands are direct buttons that hand off to the active Copilot session. The Copy command bar is gone; the exact prompt stays visible in a collapsed Session prompt disclosure.
4. The Navigator lists Workbench, Inbox, and New work under Work, then Specialists, Skills, Packs, and Memory under Team & knowledge, with Settings in the footer. “Team 19” and the ordinary Triage entry are removed.
5. Find work, Inbox, New work, and Refresh stay in a top bar at every width. A status bar separates Connection, Work read time, and Inbox coverage.
6. Workbench gains Group by (Stage, Workstreams, Domain & Kind, Lane & Authority, Beads epics) and List, Board, and Map views. Captured rows drop the repeated stage cell and the empty Tasks column; the group header says “No tasks yet”.
7. Six diagrams are added where they carry state or process: lifecycle timeline, task flow, prerequisite graph, process loops, segmented progress bars, and team map.
8. Below 1080 pixels the Navigator becomes a drawer and context moves inline below the main content. A mock toggle compares a docked Navigator at 720 to 1079 pixels.
9. Settings › Appearance uses the right pane for an actual-size live preview and adds Theme fonts / System fonts with honest fallback reporting.
10. Workbench v2 appears only in its own comparison scenario, never in ordinary navigation.

## Verification (final file, one run, 468 s)

Command: `cd F5/harness && node verify.mjs` (sections `flows matrix looks accent forced focus gray`), results in `harness/verify-results.json`. Each section gets a fresh Chromium.

| Check | Result |
|---|---|
| Interactive flows, keyboard and pointer | **183 / 183** |
| Viewports: 29 states × 1440×900, 1280×800, 760×900 drawer, 760×900 docked, 420×800, 280×450 at DPR 2, in both densities (348 loads) | Horizontal overflow 0; clipped text 0; text-contrast failures 0; SVG failures 0 (2,193 SVG checks per density); input-border failures 0 |
| Targets at least 24×24 (no spacing exception) | 0 under 24px of 4,668 per density, Comfortable and Compact |
| Contrast, 8 looks × 35 states (1440 plus 7 at 760) | 0 failures. Text checks per look: 4,109 (4,111 for the GitHub app look). Lowest text ratio: Dude light 5.19, Dude dark 5.28, Strata light 5.48, Strata dark 6.37, Clearline light 5.43, Clearline dark 4.58, GitHub app light 4.53, GitHub app dark 4.78 |
| SVG and diagram contrast, per look (531 checks) | 0 failures. Counts: 80 edges (3:1), 163 glyphs, 43 glyph marks, 131 node borders, 35 timeline connectors, 75 bar segments, 4 SVG text labels (4.5:1). Lowest: 3.03 (Strata light, hollow Open segment on a selected row) |
| Saturated jade per pane, Dude light and dark (81 measurements each) | Max 0.87% (Appearance preview pane); 0 panes at or above 5% |
| Low-chroma selection fill, reported separately | Max 10.75% light, 10.76% dark |
| Anti-vibe, 29 states | Gradients 0, backdrop-filter 0, uppercase 0, letter-spacing 0, row/pane shadows 0, emoji 0, `transition: all` 0; at most 1 filled jade button per state; radii 0, 6, 8, 999px, 50% |
| Forced colors (emulated, 10 states) | 357 SVG paints and 1,532 text elements all resolve to system colors |
| Focus (Tab through 9 states, including 760, 420, 280) | 256 stops, 0 obscured, 0 without a ring, lowest ring contrast 6.45 |
| Accessible names, 29 states | 910 interactive elements, 0 unnamed |
| Grayscale | State shows as shape: filled check circle, double ring, octagon, diamond, dashed circle. Node borders differ by style (solid 1px, double 3px, dashed, solid 2px). Bars use solid, diagonal, vertical, or hollow. All contrast checks are luminance ratios, so grayscale does not change them. |
| Console errors | 0 in verification; 0 in the screenshot run |

## Screenshots (`F5/screenshots/`, 49 PNGs, 9.5 MB, all viewed)

- **Scenario 1**: `s1-welcome-dude-light-1440`, `s1-onboarding-dude-light-1440`, `s1-onboarding-answered-760`, `s1-capture-saved-dude-light-1440`, `s1-capture-disconnected-760`
- **Scenario 2**: `s2-idea-089-dude-light-1440`, `s2-idea-089-questions-1440`, `s2-define-action-1440`, `s2-guardrails-1440`, `s2-redefine-1440`, `s2-resolved-046-1440`
- **Scenario 3, Workbench**: `s3-workstreams-dude-light-1440`, `s3-workstreams-dude-dark-1440`, `s3-workstreams-gray-1440`, `s3-workbench-drawer-760`, `s3-workbench-docked-760`, `s3-map-view-1440`, `s3-board-view-1440`, `s3-group-domain-1280x800`, `s3-tracked-beads-1440`
- **Scenario 3, items**: `s3-ship-plan-1440`, `s3-work-active-dag-1440`, `s3-work-active-timeline-1440`, `s3-blocked-rejection-loop-1440`
- **Scenario 3, Inbox and Review**: `s3-inbox-open-1440`, `s3-inbox-item-receipt-1440`, `s3-inbox-history-760`, `s3-design-section-1440`, `s3-review-resized-1440` (box dragged and corner-resized), `s3-review-saved-menu-1440`, `s3-review-420`
- **Scenario 4**: `s4-closeout-097-1440`, `s4-closeout-097-timeline-1440`
- **Scenario 5**: `s5-specialists-teammap-1440`, `s5-packs-1440`, `s5-pack-dialog-1440`, `s5-memory-entry-1440`, `s5-maintenance-1440`
- **Scenario 6**: `s6-appearance-dude-light-1440`, `s6-appearance-strata-dark-1440`, `s6-appearance-app-dark-760`, `s6-compare-1440`
- **Scenario 7**: `s7-compare-v2-1440`, `s7-compare-v2-420`
- **Narrow and forced colors**: `n-item-089-280x450-dpr2`, `n-inbox-420`, `fc-workstreams-forced-1440`, `fc-item-097-forced-1440`
- **Design notes** (full height): `notes-design-notes-1440`

## Data

- **Real reads**: 104 records; 443 canonical tasks; logs for 089, 094, 095, 096, and 097; 60 recent events; 19 agents, 38 skills, 20 packs, and 69 memory entries; 089's 11 recorded questions (2 answered); six resolved ideas; 097's retrospective.
- **097's task units**: the `r5-extras.json` copy of `tasks.md` stops at 6,000 characters, inside T002's writer list. The build therefore parses the repository file read-only (`.dude/specs/097-raise-node-minimum/tasks.md`) for full T001–T003 units, and the UI shows its SHA-256.
- **Illustrative**: everything else is labelled where it appears; Design notes B gives the full list. The real repository declares no `depends-on:` and has no tracked work. In the real-data scenarios, Workstreams says so, and scenario 3 supplies the illustrative chain.

## Known gaps

- Only the already-wired actions map to shipped sends. Define, Ship, Work, Flag, Reopen, Keep brainstorming, Track, and Save memory update need the Canvas owner's bounded endpoint; the mock simulates their results.
- Workstream names ("Canvas Redesign & Delivery") are mock labels. Dude stores `depends-on:` lines, not names.
- Review corner handles are pointer-only. Keyboard users get Shift+arrow resize, arrow move, and the geometry fields.
- Scenario 1 shows core-only catalog counts (3 specialists, 24 skills, 3 memory entries) as an illustrative fresh install.
- Not covered:
  - no screen reader;
  - no Windows contrast theme (forced colors are emulated only);
  - no touch or pen;
  - the 900–1079px band was not measured separately; it uses the same drawer rule as 760.
- The grayscale cue table is sampled from two states. The other glyph shapes are defined in CSS and appear in the screenshots.

## Lessons

- CSS custom properties do not resolve inside an SVG `<pattern>` placed in a sprite outside the themed root. The hatch then renders black and disappears in dark mode. Patterns now live inside the themed container, with per-sample IDs in the theme comparison.
- An absolutely positioned inline SVG with `left` and `right` does not stretch, because it is a replaced element and keeps its 300px intrinsic width. Timeline connectors need an explicit width.
- Under emulated forced colors, Chromium left author `fill`/`stroke` alone where more specific selectors set them. Marker paths also matched edge-state selectors. The forced-colors block needs `!important` on SVG paints.
- A browser reused after a long interactive section produced a stale layout in the next section: 2,612 false clipping reports. The likely cause is a ResizeObserver that never fired. Fixes: a fresh Chromium per section, and the app re-reads its width on every render.
- In fast mode (`fast=1`) intermediate states such as Sending pass before a check can see them. Those checks switch the mock back to normal timing.
- Programmatic focus put the caret at the start of a prefilled "Q3: " note. Focus now moves the caret to the end.

## Cleanup

- 0 `r5-chromium-*` profiles remain in `/tmp` or `$TMPDIR`; the harness removes its own.
- Scratch PNGs, logs, and results in `/tmp` are deleted.
- `F5/` contains only `round-5-brief.md` (given), `dude-canvas-r5.html`, `v5-builder-report.md`, `screenshots/`, and `harness/`:
  - `build.mjs`, `cdp.mjs`, `vlib.mjs`, `verify.mjs`, `shots.mjs`, `peek.mjs`
  - `src/`
  - `verify-results.json`
