# Dude Canvas round 4: builder report

Status: brainstorm-stage exploration for idea 089. This is a static design mock, not product source. Nothing here is approved, and no repository file changed.

Brief: `round-4-plan-r2.md`. Acceptance bar: `plan-critique-rubber-duck.md`, and `research-vibe-coded-ui.md` rules 1-25 as adapted in brief section 8. Theme schema: round 3's `theme-schema.md` plus `theme-schema-r4.md`.

## Files

| File | Bytes | Lines | SHA-256 |
|---|---|---|---|
| `dude-canvas-r4.html` | 671,884 | 2,503 | `a94a7bb4c469b2f196658d95125b73874995cd3cbf79b50031f198b95099a8d0` |
| `themes/dude.json` | 25,273 | 667 | `37a98ca06c8412a89d014eea2ba5a9a6a85f651e56846fb203e1da9acedf90e7` |
| `themes/strata.json` | 16,209 | 377 | `4b318841015875c0a4e09aab2889af86a2ff00755b578724bd1e32abc2e7114e` |
| `themes/clearline.json` | 17,845 | 391 | `5ced6a1758245e19e4a00d26947a74f4e605881714a0927360b34b1a55a81357` |
| `themes/github-app-observed.json` | 17,507 | 383 | `ed0857f5d200f5ee86992c1abe0087663ccf1c19ac075b6805073ac04dca1462` |
| `themes/paper.json` | 19,236 | 406 | `07d2a48537f6495d4fc47adee04529d4a05d05e02d2e8f0089ebb339848e6b75` |
| `themes/fluent-classic.json` | 17,122 | 381 | `a22f64280adff8939a82656c172a80a943dfde568a7c975405480c5a1b2d6fbb` |
| `theme-schema-r4.md` | 4,380 | 66 | `a67c5eccdf3535a9eeef6aa488205650164ea231e751069b6efaeae98467c950` |
| `compare-ghcapp-r4.html` (mock-only composite page) | 4,130 | 57 | `594f304f20728adf353d4684bb82cb5e92f4003454a58d73a64dc48ba29f49a9` |

Screenshots: 53 PNGs in `screenshots/` (13.1 MB), listed near the end. Mock-only tooling is in `harness/`: the theme builder, the data embedder, a CDP driver, the verification runner (`verify.mjs`, `vlib.mjs`), the screenshot script (`shots.mjs`), and `verify-results.json` from the final run.

The mock is one file of plain HTML, CSS, and JavaScript under the required CSP (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'`). It contains no `fetch`, XHR, WebSocket, EventSource, `sendBeacon`, `@import`, `@font-face`, storage API, `eval`, or remote `src`/`href`/`url()`. The only URLs in the file are text inside the embedded data (pack sources and idea text); nothing loads them. The embedded data block is 418,842 bytes. The six embedded presets match the files in `themes/` exactly.

## The concept

Round 4 puts Canvas into GHCapp's three panes and keeps round 3's jade.

- **Navigator (left, 240px, tinted).** The workspace name, then four destinations with one trailing fact each: New idea; Workbench "11 open"; Needs you with an outlined count when requests are known, or "Can't confirm" when they aren't; Team "19". Below them are shortcut groups: Waiting for you and In progress on a busy day, and Captured with a "+" action. The footer holds the connection state, "Records read Dec 6, 9:09 PM", and Settings.
- **Work surface (center).** The Workbench (Backlog, Board, Triage), Needs you, Team, New idea, and Settings.
- **Inspector (right, 400px).** The selection's details. When nothing is selected, a docked Inspector shows recent activity across the workspace.
- **Two Workbench models, kept apart.** *Repository today* is Dude's real model: 104 records keyed by `ideaPath`, 87 features with 443 tasks from `tasks.md`, and 067's stage rule. *Workbench v2 proposal* is the prototype's sample project, with epics, features, tasks, bugs, owners, priority, severity, triage, and structured evidence. It is labelled on every surface, its values are read-only, its editing controls are disabled with their reason, and its rollup rule is stated beside the list as differing from 067.
- **Look.** GHCapp's idiom:
  - system fonts and 14/13/12px type
  - 35px rows, 54px headers, and 28px controls
  - 6/8/14px corners and 1px dividers
  - no cards, and shadows only on floating layers

  The color is round 3's jade on cool stone. Done is a calm check in the secondary text tone. Only Waiting for you (amber) and Blocked (red) carry status color. Dark mode is a tinted gray, not near-black with bright jade.
- **Below 1080px.** Side panes become modal drawers, one at a time, as in GHCapp. A mock-only option keeps the Navigator docked from 720 to 1079px, for question Q-A.
- **Review.** A full-Canvas focus mode at every width.

## Flows

The mock strip's Flow control selects a flow and a step (`?flow=N&step=…`).

| Flow | Step | What it shows | Screenshots |
|---|---|---|---|
| 1. Workbench, Repository today | `backlog` | Backlog with nothing selected: Captured (11) open, Completed (87) and Closed (6) collapsed. The Inspector shows recent activity: the latest events across all items, first sentence of each. | `r4-f1-backlog-dude-light-1440`, `-280x450`, `-drawers-…-900/760`, `-docknav-…-900/760`, `-gray-…-light/dark-1440`, `-forced-colors-1440` |
| | `filter` | Filter "097" reveals 097 inside the collapsed Completed section: "Showing 1 match". | `r4-f1-filter-dude-light-1440` |
| | `details` | 097 selected. Details: identity and What you asked for, Next, Situation (journey dates recorded in the item's log, tasks by phase, Waiting for you, Appears in), Recorded completion notes, Stored as. | `r4-f1-details-dude-light-1440`, `-1280x800` (light, dark, gray), `-dude-dark-1440`, `-app-light-1440`, `-forced-colors-1440`, Inspector drawers at 900, 760 (docked navigation), 420, and 280x450, Navigator drawer at 420 |
| | `activity` | 097's Activity tab: 9 events from the item's log, newest first. | `r4-f1-activity-dude-light-1440` |
| | `task` | Task T003 selected: durable key, phase, parent link. | `r4-f1-task-dude-light-1440` |
| | `board-open` | Board, Open work: "No unfinished tasks are recorded. All 443 recorded tasks are done." and Show a completed item's tasks. | `r4-f1-board-open-dude-light-1440` |
| | `board-selected` | Board, Selected item: 097's three tasks under Done. The columns stack because four 200px columns don't fit in 798px. | `r4-f1-board-selected-dude-light-1440` |
| | `triage` | Triage says Dude has no bug records today and links to the v2 proposal. | `r4-f1-triage-dude-light-1440` |
| 2. Workbench v2 proposal | `backlog` | Epic bd-7qk2 expanded and selected; rolled-up status; disabled fields with the reason. | `r4-f2-backlog-dude-light-1440` |
| | `evidence` | Task bd-7qk2.1.1 with two structured evidence entries (kind, what, result, recorded by, date). | `r4-f2-evidence-dude-light-1440` |
| | `triage` | Bug bd-t8c3 with the triage checklist; Accept into backlog and Decline disabled with the reason. | `r4-f2-triage-dude-light-1440` |
| | `board` | Board with four columns. This step hides the Inspector so four 200px columns fit at 1440. | `r4-f2-board-dude-light-1440` |
| 3. Needs you to Review (busy day, illustrative) | `response` | Six requests (4 blocking, 2 advisory); a Clarification's response form in the Inspector. | `r4-f3-response-dude-light-1440`, `-420`, `-gray-…-light/dark-1440` |
| | `design` | A Design review request with Open review. | `r4-f3-design-dude-light-1440` |
| | `review` | Review focus with three example annotations. | `r4-f3-review-dude-light-1440`, `-420` |
| | `back` | Back to request; focus returns to Open review. | (checked by tests) |
| 4. Team | `specialists` | 19 specialists as rows, coordinator first; details in the Inspector. | `r4-f4-specialists-dude-light-1440` |
| | `packs` | The design pack: contents, source, Refresh pack and Remove (today's actions). | `r4-f4-packs-dude-light-1440` |
| | `memory` | Guardrail 13 with Ask Dude to change this (proposed) and the exact command with Copy. | `r4-f4-memory-dude-light-1440` |
| 5. New idea | `draft` | The composer with a draft; Brainstorm with Dude, Save for later, Cancel. | `r4-f5-draft-dude-light-1440` |
| | `disconnected` | Buttons disabled; the reason is linked to them. | `r4-f5-disconnected-dude-light-1440` |
| | `saved` | Saved after acknowledgment (illustrative). | `r4-f5-saved-dude-light-1440` |
| 6. Appearance | `dude-light`, `dude-dark`, `strata-light`, `clearline-dark`, `app-light`, `app-dark` | Settings › Appearance in each look; both GitHub app steps turn the host frame on. | `r4-f6-appearance-*-1440` (6) |
| Mock only | `view=compare` | Theme comparison: every preset in light and dark, plus round 3's Dude dark beside round 4's. | `r4-compare-all-themes-both-1440` (1440x3292) |
| Mock only | `notes=1` | Design notes. | `r4-notes-design-notes-dude-light-1440` |
| Mock only | `compare-ghcapp-r4.html` | GHCapp, round 3, and round 4 side by side at 1440. | `r4-composite-ghcapp-r3-r4-1440` |

## Theme changes

All six presets pass all 106 contrast pairs in both modes (round 3 measured 78). `theme-schema-r4.md` describes the new `bg.nav` token and the 28 added pairs.

### Dude: round 3 to round 4

Light mode:

| Token | Round 3 | Round 4 | Why |
|---|---|---|---|
| `bg.nav` | (new) | `#EEF3F1` | Tinted Navigator, about as far from the panes as GHCapp's `#F4F1FA` is from `#FBFAFF` |
| `bg.sunken` | `#DFE7E4` | `#EBF0EE` | Lighter wells; no heavy inset blocks |
| `bg.selected` | `#D3EAE5` | `#DAEDE9` | Quieter selection |
| `border.default` | `#C6D3CF` | `#D3DDDA` | Thinner-looking dividers, closer to GHCapp's lines |
| `border.muted` | `#D9E2DF` | `#E1E8E5` | Same |
| `stage.captured` | `#5A49C2` | `#44544F` | Stages use text tones; only Blocked and Waiting carry color |
| `stage.defined` | `#1E5EAD` | `#44544F` | Same |
| `stage.progress` | `#765A00` | `#13211E` | Same |
| `stage.done` | `#1D6F33` | `#44544F` | Done is calm: a check in the secondary tone, not green |
| `shadow.card` | `0 1px 2px rgba(17,44,40,0.07), 0 1px 3px rgba(17,44,40,0.05)` | `none` | No shadows on rows or panes |
| `shadow.overlay` | `0 18px 44px rgba(17,44,40,0.20), 0 3px 10px rgba(17,44,40,0.10)` | `0 8px 24px rgba(17,44,40,0.16), 0 1px 3px rgba(17,44,40,0.10)` | GHCapp's popover geometry |
| `scrim` | `rgba(10,22,20,0.45)` | `rgba(10,22,20,0.28)` | GHCapp's backdrop alpha |

Dark mode:

| Token | Round 3 | Round 4 | Why |
|---|---|---|---|
| `bg.canvas` | `#0D1312` | `#161D1C` | Away from near-black |
| `bg.nav` | (new) | `#222B2A` | Navigator slightly lighter than the panes |
| `bg.surface` | `#141C1B` | `#1C2423` | Panes in the brief's `#1A2120`-`#20282A` range |
| `bg.raised` | `#1B2624` | `#27302F` | Menus, drawers, and dialogs one visible step up |
| `bg.sunken` | `#090E0D` | `#182020` | No black wells |
| `bg.selected` | `#16332F` | `#213D39` | Visible on the lighter panes |
| `fg.onAccent` | `#04211D` | `#0B1F1C` | Matches the calmer accent |
| `fg.link`, `accent.fg` | `#5ED3C5` | `#7FC6BC` | Less saturated jade |
| `accent.emphasis` | `#3CBFB0` | `#5BA89E` | Less saturated jade |
| `accent.subtle` | `#123F3A` | `#1F3A36` | Same |
| `focus.ring` | `#8CE7DB` | `#9DD5CC` | Same |
| `border.default` | `#2B3B38` | `#34433F` | Visible on the lighter panes |
| `border.muted` | `#212E2C` | `#2B3633` | Same |
| `border.control` | `#6A807A` | `#7B918B` | 3:1 on selection and raised planes |
| `attention.fg` / `.subtle` | `#FFA463` / `#3A2412` | `#EEA56C` / `#3A2A1C` | Softer status hues |
| `danger.fg` / `.subtle` | `#FF8B80` / `#3C1B18` | `#F09189` / `#3D2321` | Same |
| `info.fg` / `.subtle` | `#84B5F3` / `#15273F` | `#8DB5E8` / `#1C2B3D` | Same |
| `stage.captured`, `.defined`, `.done` | `#ACA3FF`, `#84B5F3`, `#71CF86` | `#A0B2AD` | Secondary tone; calm Done |
| `stage.progress` | `#E3C15E` | `#E2EDEA` | Primary tone |
| `stage.blocked` | `#FF8B80` | `#F09189` | Danger |
| `stage.closed` | `#9FAFAA` | `#94A7A1` | Muted |
| `shadow.card` | `0 1px 2px rgba(0,0,0,0.45)` | `none` | No shadows on rows or panes |
| `shadow.overlay` | `0 18px 44px rgba(0,0,0,0.55), 0 3px 10px rgba(0,0,0,0.35)` | `0 8px 24px rgba(0,0,0,0.40), 0 1px 3px rgba(0,0,0,0.30)` | GHCapp's geometry |
| `scrim` | `rgba(2,8,7,0.62)` | `rgba(6,12,11,0.50)` | Lighter |

Dark primary text (`#E2EDEA`, unchanged) stays above 7:1 everywhere: 13.22:1 on panes, 12.12:1 on the Navigator, 11.31:1 on raised layers, 9.79:1 on selection (round 3: 14.47:1 on its near-black panes).

Shape and fonts: `radiusMd` 10px → 6px (rows and controls), `radiusLg` 12px → 8px (menus, inputs, segmented controls), `radiusXl` stays 14px (composer, dialogs). The UI and mono stacks change to GHCapp's: `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif` and `"Cascadia Mono", "Cascadia Code", Consolas, ui-monospace, "SFMono-Regular", monospace`.

### The other presets

| Preset | Round-4 changes |
|---|---|
| Strata | `bg.nav` light `#F4F6F8`, dark `#1E2228` (its soft plane; the Navigator reads by its 1px rule) |
| Clearline | `bg.nav` light `#F3F2F1`, dark `#1B1A19`. AA: dark `danger.fg` `#F4704A` → `#F4734E` |
| GitHub app (observed) | `bg.nav` light `#F3F2F9`, dark `#35335C`, from 085's bar rule (app background with 4% app text). Shape → 6/8/14 like Dude |
| Paper (comparison only) | `bg.nav` light `#F7F4EF`, dark `#3D3B3A`. AA: light `fg.subtle` `#6F6F6F` → `#686868` (was 4.11:1 on selection); dark `fg.muted` `#ACACAC` → `#B7B7B7` (was 4.07:1 on hover over the Navigator) |
| Fluent Classic (comparison only) | `bg.nav` light `#F5F5F5`, dark `#1F1F1F` |

### Lowest pairs per preset (106 pairs per mode, 0 failures)

| Preset | Light: lowest text / non-text | Dark: lowest text / non-text |
|---|---|---|
| Dude | 5.10 (stage.closed on selection) / 3.25 (control border vs selection) | 4.63 (stage.closed on selection) / 3.50 (control border vs selection) |
| Strata | 4.55 / 3.03 | 5.76 / 4.53 |
| Clearline | 4.57 / 3.82 | 4.53 / 3.04 |
| GitHub app (observed) | 4.53 / 4.74 | 4.53 / 3.55 |
| Paper | 4.52 / 3.02 | 4.53 / 3.06 |
| Fluent Classic | 4.53 / 4.94 | 4.52 / 3.16 |

## Visual comparison with GHCapp

Compared against `ref/ghcapp-1440.png` and the user's screenshot, and against round 3 at 1440. The composite page puts them side by side (`r4-composite-ghcapp-r3-r4-1440.png`). Measured values come from the final verification run.

| Element | GHCapp | Round 4 | Verdict |
|---|---|---|---|
| Shell | Left, center, right with 1px dividers | Same; dividers measured 1px | Match |
| Left pane default and minimum | 242 / 220px | 240 / 220px | Match (brief's 240) |
| Right pane default and minimum | 630 / 360px | 400 / 340px | Justified adaptation: the Inspector holds details, not apps, and the Workbench keeps 798px at 1440 (brief section 3) |
| Center minimum | 480px | 480px | Match |
| Hidden pane | Takes no width; the center header keeps a reopen button | Same | Match |
| Narrow windows | Panes shrink for display and keep the preferred width | Same | Match |
| Divider keys | Arrows resize, Home/End go to limits, Enter hides | Same (16px per arrow) | Match |
| F6 between dividers | Yes | Not built | Missing (deferred by brief section 13) |
| Layout options menu | Top right of the center, with Reset layout | Same place; adds Narrow/Default/Wide for each pane and Show or Hide | Justified adaptation: widths without dragging (WCAG 2.5.7; brief section 3) |
| Maximize a pane | Yes | Not built | Missing by choice: Review focus covers the one case that needs full width (Design note 7) |
| Saved layout | Browser storage | Memory only | Missing (brief: layout state memory-only) |
| Below 1080px | Modal drawers, one at a time; Escape, backdrop, or Close returns focus | Same; drawer width min(preference, width − 40), Navigator 280, Inspector 440 | Match on behavior; widths are a justified adaptation (GHCapp uses viewport − 32 and 630 on the right) |
| Sidebar surface | Tinted `#F4F1FA` against `#FBFAFF` | Dude `#EEF3F1` against `#F9FBFA`; GitHub app preset `#F3F2F9` against `#FBFAFF` | Match |
| Sidebar header | Section title with search and history buttons | Hide button and workspace name `dude` | Justified adaptation: one workspace; history is deferred |
| Sidebar rows | 35px, 16px line icon, label, trailing fact | 35px measured; "11 open", "Can't confirm", "19" | Match |
| Sidebar groups | Heading with a "+" | Captured with "+"; Waiting for you and In progress on a busy day | Match |
| Sidebar color marks | Colored dots and avatars for canvases and agents | None; item numbers trail in the UI font | Justified adaptation: tell 5 (no colored monograms) |
| Sidebar footer | Account avatar and settings | Connection, read time, Settings | Justified adaptation: Canvas has no account; connection is its status |
| Center header | 54px: title, badge, actions | 54px measured; 15px semibold title, view switch, reopen buttons | Match |
| Center content | Centered 800px reading column | Lists fill the pane, left-aligned; only long prose gets a 72ch measure | Contradicted on purpose: brief section 8 and tell 1 (no centered islands) |
| Composer | 14px radius | New idea composer, 14px radius | Match |
| Activity rows | Icon, label, muted "recorded" metadata | Activity and Recent activity rows: icon, label and item, first sentence, "recorded <date>" | Match |
| Center tabs | Closable conversation tabs | None; destinations are Navigator rows and views are a tab list | Justified adaptation: Canvas has fixed destinations, not documents |
| Right pane | App launcher (Conversations, Terminal, Browser, …) | Inspector: Details, Activity, Package | Justified adaptation (brief section 6) |
| Right-pane header | Tabs, spacer, Hide | Same | Match |
| Chips | Used in rows and the composer | None, except one outlined header badge and counters | Justified adaptation: tell 5 |
| Type | System stack; 14/13/12; 15px title | Same; measured 14px base, 15px/600 center title, 16px/600 Inspector title | Match |
| Weights and case | 400/500/600, sentence case | Same; 0 uppercase, 0 letter-spacing in the Dude theme | Match |
| Corners | 6/8/14 and pills | 6 rows and controls, 8 menus and inputs, 14 composer and dialogs, 999 counters | Match |
| Control height | 28px | 28px measured | Match |
| Selected row | Tinted fill `#E9E6F2` | Tinted fill plus a 600-weight title | Match, with a non-color cue added |
| Focus ring | 2px violet | 2px jade; lowest rendered ring contrast 6.99:1 | Match |
| Popover shadow | `0 8px 24px` at 0.16 plus `0 1px 3px` at 0.10 | Same geometry with a jade-ink tint | Match |
| Drawer shadow | `0 0 32px` at 0.22 | The popover shadow | Justified adaptation: at most two elevation levels (brief section 8) |
| Raised shadow on the composer | Yes | None; a border instead | Justified adaptation: shadows only on floating layers |
| Scrim | Alpha 0.28 | Alpha 0.28, jade-ink tint | Match |
| Palette | Lavender, navy ink, violet accent | Dude: jade on cool stone (the user asked to keep round 3's colors). GitHub app preset in light reproduces GHCapp: center `#FBFAFF` and text `#37306B` exact; Navigator `#F3F2F9` against GHCapp's `#F4F1FA` | Justified adaptation for Dude; match for GitHub app light |
| Status | Green success check, warning surface | Done is a muted check; Waiting amber and Blocked red, each a glyph plus a word | Justified adaptation (brief section 8: calm Done) |
| Unapproved additions | — | None left. Review found one: in the v2 scenario the Navigator had an "Awaiting triage" group, which brief section 4 doesn't list and which repeated the Triage tab's count. It was removed. | — |

Round 3 beside round 4 at 1440:
- The tab bar becomes three panes.
- Work cards in a grid become 35px rows in a tree grid.
- Colored stage pills and four-dot journeys become a stage glyph and word in the row, plus a dated journey list in the Inspector.
- The item workspace's rounded tiles become Inspector sections separated by dividers.
- The task ring becomes "3 of 3 tasks", with a bar only while tasks are incomplete.
- The `>_` command prefix becomes a plain monospace field.
- Dashed Proposed chips become the word "Proposed".
- Team cards with colored monograms become rows.
- Dark mode moves from `#0D1312` with `#3CBFB0` to `#1C2423` with `#5BA89E`.

## Anti-vibe check

Automated over 344 states: every flow step at nine widths (1440, 1280x800, 1080, 900, 760, 600, 420, 360, 280x450); both compact modes at 900 and 760; and Navigator and Inspector drawers at every width under 1080.

| Check (brief section 9) | Result |
|---|---|
| `gradient(` in computed styles of product chrome | 0 |
| `backdrop-filter` | 0 |
| `text-transform: uppercase` in the Dude theme | 0 |
| Non-zero `letter-spacing` in the Dude theme | 0 |
| Computed corner radii in the Dude theme | {0, 6, 8, 14, 999px, 50%}. 999px is only on counters and the header badge; 50% is only on Review's numbered annotation pins. |
| `box-shadow` on rows or panes | 0. Shadows appear only on drawers and as the focus halo on the focused control. |
| Filled accent buttons per view | At most 1 |
| Saturated accent pixel share per pane (CIELAB chroma ≥ 15 within 35° of the accent hue; 23 states × visible panes, light and dark) | Max 1.10% (dark, Inspector, Review). By pane: Navigator 0.43%, center 0.56%, Inspector 1.10%. 0 panes at or above 5%. |
| Pale selected-row fill (reported separately; chroma below 15) | Up to 8.66% of the center pane; 11 of 68 pane measurements are at 5% or more. Each comes from one full-width selected row. I treat it as a tinted neutral, like GHCapp's `#E9E6F2` selection, and flag it for review. |
| Emoji code points in UI text | 0 |
| `transition: all` | 0 |
| Grayscale | `r4-f1-backlog-gray-*`, `r4-f3-response-gray-*`, and `r4-f1-details-gray-…-1280x800`: every state still reads by glyph and word (Captured bulb, In progress half circle, Blocked slashed circle, Done check, Waiting clock), and Blocking or Advisory are words. |

Round-3 tells (brief section 9):
1. Centered islands: none; lists and sections fill their pane.
2. Container on container: none; panes hold rows and divided sections.
3. Manufactured hierarchy: no singleton headings with counts. Counts appear only where they help choose: stage sections, request groups, catalog tabs.
4. Process repetition: each fact appears once. Two repeats were removed during review: the "Last recorded" label inside each date cell, and the item ID repeated at the end of v2 breadcrumbs.
5. Card grids, monogram avatars, rings, dot journeys, colored stripes, dashed chips: none.
6. Terminal costume: no `>_`, `$`, or `//`; mono only for commands, paths, task keys, and hashes.

Research rules 1-25, as adapted. Where GHCapp and the research disagree, GHCapp wins as the user's preference: 35px rows instead of 28px, and 6/8/14 corners instead of 3/6/12.
- Rules 1, 2, 4, 5, 7: three flat panes, toggles, at most 5 Inspector sections, left-aligned, one divider token.
- Rules 8, 10, 11, 12, 14, 15: one accent; status as glyph plus word; contrast; no gradients or glass; type rules; tabular numbers.
- Rules 16, 17, 18, 19: corners, elevation, motion, one icon set.
- Rules 20, 21, 22, 23: real data, plain copy, no terminal costume, keyboard.
- Rules 3 and 6 pass with GHCapp's density.
- Rule 9: neutrals tint toward jade at low chroma; no purple, cream, or near-black with neon.
- Rule 13: the stack inherits GHCapp's.
- Rule 24: raw hex only in the theme engine.
- Rule 25: 1280x800 in light, dark, and grayscale; keyboard-only runs (34 checks); one real task end to end (filter 097, select it, read its tasks, then the Board). Before sign-off I removed the v2 Navigator group, the repeated "Last recorded" label in each date cell, and the item ID repeated at the end of v2 breadcrumbs. I also dropped a trial glyph on the Captured shortcuts.

## Compact layout: GHCapp's drawers versus docked navigation

Measured in flow 1's Backlog, with Canvas 900px tall.

| | 900, drawers (GHCapp) | 900, docked navigation | 760, drawers (GHCapp) | 760, docked navigation |
|---|---|---|---|---|
| Work surface width | 900px | 659px | 760px | 519px |
| Backlog columns | Work item, Stage, Tasks, Last recorded | Work item, Stage, Tasks | Work item, Stage, Tasks | No column headers; each row stacks stage and tasks under the title |
| Captured rows that wrap to two lines | 0 of 11 | 0 of 11 | 0 of 11 | 11 of 11 |
| Height of the 11 Captured rows | 385px | 385px | 385px | 570px (+48%) |
| Navigator | Modal drawer, 280px | Docked, 240px, always visible | Modal drawer, 280px | Docked, 240px |
| Activations to change destination | 2 (open, pick) | 1 | 2 | 1 |
| Truncated Navigator labels (full text in a tooltip) | Not visible until opened | 7 | Not visible until opened | 7 |
| Selecting a row | Opens the Details drawer (440px, modal) | Same | Same | Same |

What each costs:
- **Docked navigation at 900** costs only the Last recorded column. Rows stay one line, and the user keeps place and destinations in view at one activation each.
- **Docked navigation at 760** costs much more. The work surface drops to 519px, every row wraps, the list grows 48%, and column headers go away. The Details drawer still covers the list.
- **Drawers at both widths** keep the full width for work, at one extra activation per destination change and no visible place marker while the drawer is closed. The center header title shows the destination.

If the user wants docked navigation (Q-A), the evidence points to docking from 900px up and using drawers below. The user decides.

## Design notes C (verbatim)

1. **Three panes replace round 3's tab bar and today's rail.** Today a 48px rail lists Overview, Now, Needs you, New idea, and Settings and folds into an overlay when narrow; 052 approved a command bar, that rail, a right properties dock, and a status bar. Round 3 used one 44px bar of tabs. Round 4 uses GHCapp's three panes: a 240px Navigator with labelled rows and shortcut groups, the work surface, and a 400px Inspector, separated by 1px dividers you can drag, move with the keyboard, or set from Layout options. Each side pane hides and reopens. Below 1080px both side panes become drawers, one at a time; a mock-only alternative keeps the Navigator docked from 720 to 1079px (question Q-A). There is no command bar or status bar: connection and read time sit in the Navigator footer, and the workspace name `dude` is a new read. Convention: GHCapp, the user's reference, and the sidebar, content, and inspector split of the GitHub desktop app and VS Code. Reason: the user asked for "three rails style" like GHCapp; the right pane keeps 052's docked properties idea.
2. **The Workbench replaces Overview and round 3's Work.** Today Overview is a grid (Name, Status, Progress) with an Open, Closed, or All scope. Round 3 showed work cards grouped by stage. Round 4 shows rows in a tree grid: work items, then phases, then tasks from `tasks.md`, grouped by stage, with Completed (87) and Closed (6) collapsed and one filter across all 104 records. It adds Board, with an explicit scope (Open work or Selected item) and columns that stack when four don't fit, and Triage, which says that Dude has no bug records today. Convention: the user's Workbench v2 prototype, GitHub Projects' grouped tables, and Linear's list. Reason: the user asked to redesign the Workbench after the prototype; rows scan faster than cards and fit narrow panes.
3. **The Inspector replaces Now and round 3's item workspace.** Today Now is a page with a docked properties column at 1080px; round 3 opened a two-column workspace. Round 4 shows the selection in the right pane with Details, Activity, and Package tabs. Details holds at most five sections: identity with What you asked for, Next, Situation, Recorded completion notes, and Stored as. Tasks open there too, with their durable key and parent. With nothing selected, a docked Inspector shows recent activity across the workspace, a new read. Convention: GHCapp's right host, the inspector in Xcode and Figma, and GitHub's issue sidebar. Reason: the list stays in view while you read details, and each fact appears once.
4. **Labelled actions stay proposed, with a quieter command.** Round 3 showed the command after a `>_` glyph and marked actions with dashed Proposed chips. Round 4 shows one primary action per item, such as Define it, the exact command in a plain monospace field with Copy beside it, and the word Proposed. The action opens round 3's sheet with Send (proposed), Copy command, and Cancel. Today Canvas sends nothing. Convention: VS Code's command palette and GitHub CLI hints. Reason: the user asked to avoid generated-looking styles; Copy is today's honest bridge.
5. **New idea is a destination again, with GHCapp's composer.** Today New idea is a destination with Submit, Save, and Cancel; round 3 made it a sheet. Round 4 opens a composer in the work surface with Brainstorm with Dude, Save for later, and Cancel, keeps the draft across navigation, and links each disabled reason to the buttons. Convention: GHCapp's composer. Reason: the three-pane shell has room for it, and it matches the reference.
6. **Team keeps round 3's catalog as plain rows, and Knowledge stays inside it.** Round 3 showed cards with colored monogram avatars and group headings with counts. Round 4 lists each entry's name, a one-line description, and its source as muted trailing text, with the coordinator first and details in the Inspector. Memory stays read-only, with Ask Dude to change this (proposed). Convention: VS Code's Extensions list and macOS System Settings rows. Reason: the avatars and counts carried no information.
7. **Review is a full-Canvas focus mode at every width.** Today Review sits inside the shell; round 3 hid the tab bar. Round 4 hides the Navigator, the work surface, and the Inspector, keeps the request, revision, annotations, and draft, and returns to the Open review control with Back to request or Escape. GHCapp maximizes only docked hosts, so Review doesn't use maximize. Convention: full-window viewers such as Figma's presentation view and GitHub's full-screen file view. Reason: the artifact needs the whole width, including at 280-760px.
8. **The Dude theme is re-tuned for the shell, and the theme system stays.** Round 3's jade and stone keep their hues. Round 4 adds a Navigator surface, makes Done a calm check in the secondary text tone instead of green, keeps status color for Waiting for you and Blocked only, lifts dark mode from near-black to a tinted gray with a less saturated jade, adopts GHCapp's system fonts and 6, 8, and 14px corners, and removes shadows from rows and panes. Settings › Appearance uses radio rows with small previews instead of cards. Convention: GHCapp's tokens, Primer's color roles, and Apple's rule of one meaning per color. Reason: the user liked round 3's colors and asked for GHCapp's style without generated-looking tells.
9. **The Workbench v2 proposal appears as a separate, labelled model.** Nothing in today's Canvas or the approved baseline shows epics, bugs, owners, priority, severity, triage, or structured evidence. Round 4 renders the prototype's sample project as its own scenario, with read-only values, editing controls disabled with their reason, the proposal's rollup rule stated beside the list, and File a bug opening today's plain New idea. Convention: the user's prototype. Reason: the user asked for the prototype as inspiration; keeping its model apart preserves Dude's coordinator-only authority and 067's rules until the user decides (question Q-B).
10. **One vocabulary for states.** The task state Pending becomes Open, matching the Board's columns. Stages use 067's words (Captured, Defined, In progress, Blocked, Completed, Closed) where today's Canvas shows Idea, Verified, and Completed. The Navigator keeps "Can't confirm" visible beside Needs you when requests can't be read. Convention: GitHub's Open and Closed. Reason: Backlog, Board, and Inspector should name a state the same way.

## Verification

Headless Chromium 157 driven over CDP with Node 24's built-in WebSocket. Exact viewports come from `Emulation.setDeviceMetricsOverride`. Every number below comes from the final run (`harness/verify-results.json`) against the delivered file. **Console errors: 0** across all sections.

### Round-3 suite

- **Flows by keyboard: 34 of 34 checks pass.**
  - Flow 1 end to end: filter, arrow to 097, Enter, Escape back to the row, expand, reach a task, Board scopes, Triage.
  - Flow 3: request, Response, Open review, Escape back to Open review.
  - Flows 4, 5, and 6: Team tabs, the New idea draft kept across navigation, the disconnected reason, and a theme picked with arrow keys.
  - Flow 2: a v2 row and its qualifier.
- **Flows by pointer: 15 of 15.**
- **Focus restore: 21 of 21.**
  - The Navigator drawer traps Tab and Shift+Tab over 35 presses.
  - Escape, backdrop, and Close each return focus to the opener.
  - Selecting a row in compact mode opens the Details drawer, and Escape returns to the row.
  - The Layout options menu, hide and reopen, the proposed-send sheet, Design notes, and clearing the filter all restore focus.
  - Review at 420 returns focus to Open review.
- **Space budget at 280x450, DPR 2: pass.** The Workbench's first screen shows the filter and 4 full work-item rows. The Inspector drawer's first screen shows identity, the start of the description, and the Next sentence (its bottom at 431 of 450px).
- **Overflow and clipping at all widths:**
  - 344 states.
  - 0 page overflow; 0 clipped or escaping text.
  - Navigator labels truncate with an ellipsis by design (977 instances across the states), with full text in a tooltip and in the Workbench.
- **Large text plus WCAG 1.4.12 spacing:**
  - Text size 16px, plus line height 1.5, letter spacing 0.12em, word spacing 0.16em, and paragraph spacing 2em.
  - 77 states at 1440, 1080, 760, 420, and 280x450, with and without the Inspector drawer.
  - 0 overflow; 0 clipped text.
- **Targets of at least 24px: 0 failures among 10,608 checked targets.**
  - Exempt: 70 inline text links, and 930 radio and checkbox inputs whose labels are 24px or larger.
  - Dividers are 1px with an 8px hit area. Layout options is their no-drag alternative.
- **Focus never obscured:**
  - 487 Tab stops across 12 states, including drawers, Review, 280x450, and dark mode.
  - 0 obscured; 0 without a visible ring.
  - Lowest rendered ring contrast is 6.99:1.
  - The composer shows its ring on its container (1 stop).
- **Rendered contrast in all eight product looks** (Dude, Strata, Clearline, and GitHub app, each light and dark):
  - 248 states; 31,212 text checks, 0 failures; 200 control-border checks, 0 failures.
  - Lowest rendered ratio per look: Dude 5.19 light and 5.28 dark; Strata 4.71 and 6.37; Clearline 4.57 and 4.82; GitHub app 4.53 and 4.78.
- **Forced colors** (Chromium's `forced-colors: active` emulation):
  - 159 visible icons and 782 text elements, all in system colors.
  - Selected rows and tabs show a 2px outline; focus shows a 2px Highlight ring.
  - Settings says "On."
- **Accessibility names:** 32 states; 2,225 nodes with interactive or landmark roles; 0 unnamed.
- **Failure states: 9 of 9.**
  - Stale; Conflict, which also withholds the next step; Disconnected, in the banner and the footer.
  - New idea disabled with its reason when disconnected and when an import is pending.
  - Requests unconfirmed; Delivery uncertain.
  - Clipboard blocked falls back to a selected read-only field and never says "Copied"; Copy success.

### New in round 4

- **Pane mechanics: 28 of 28.**
  - Keyboard resize: ±16px per arrow; Home goes to 220 and 340; End goes to the maximum while the center keeps 480; Enter hides; reopen works.
  - Pointer drag: +60px exactly, and clamped at 340.
  - Layout options lists Narrow, Default, and Wide for both panes, plus Reset (240/400).
  - Separators carry names and values.
  - Drawer widths equal min(preference, width − 40) at 900, 760, 420, and 360.
  - Docked navigation holds from 720 to 1079 and gives way at 700.
- **Tree grid: 8 of 8.**
  - Arrow keys, Home and End, and expand and collapse all work.
  - Key traversal reaches all 104 work items and all 443 tasks (895 rows in all).
  - Task counts for each of the 87 features match `tasks-by-feature.json`.
- **Filter: 8 of 8.**
  - It reveals matches in collapsed sections and shows the count.
  - It stays across Board and back, and across destinations.
  - Clearing it restores the collapsed sections and keeps the selection; every match shows.
- **Anti-vibe checks:** see the section above.
- **GHCapp comparison:** see the table above. Measured: Navigator 240, Inspector 400, center 798; Navigator rows 35px; Workbench rows 35px; headers 54px; controls 28px; Inspector tabs 28px.
- **Grayscale screenshots:** 5 (Backlog light and dark, Needs you light and dark, 097 at 1280x800).
- **Compact comparison at 760 and 900, both modes:** see the section above.

### Fixes made while reviewing screenshots and checks

- Review pin numbers lost their color to a generic button reset: 1.23-2.86:1 in every look. Fixed; the Review state's lowest text ratio is now 4.74:1 in any look.
- In forced colors, Navigator and activity icons kept their theme color, near-invisible on black. They now follow the system text color.
- At 280px the v2 header squeezed the title. A fixed 860px rule moved the view switch out of the header even at 1440, where it fit. The header now measures its own fit after each render.
- Inspector tabs scrolled sideways under 1.4.12 spacing at 280px. They wrap now.
- The comparison tiles lost link styling, and the comparison screenshot wasn't full height. Both fixed (1440x3292).
- The host frame squeezed Canvas to 360px at 1440. Canvas now gets 1120px beside a 320px chat.
- Smaller fixes:
  - Settings sections regained their dividers.
  - The coordinator's description now comes from its agent file.
  - The selected memory entry scrolls into view.
  - Board task keys wrap.
  - Workbench rows went from 38.6px to GHCapp's 35px.
  - Flow 2's first step selects the epic.
  - The v2 sample no longer sits beside real repository activity.

## Fluent UI v9 mapping (for a later implementation)

Fluent v9 (`@fluentui/react-components`) stays the component layer. Recommended composition:
- **Shell.**
  - Navigator: Fluent's Nav components (`NavDrawer` with `NavDrawerHeader`, `NavDrawerBody`, `NavItem`, `NavSectionHeader`, and `NavDrawerFooter`). Inline when docked, overlay below 1080px.
  - Inspector: `InlineDrawer` when docked; `OverlayDrawer` with `position="end"` in compact mode.
  - Dividers: Fluent has no splitter. Build them as `role="separator"` elements styled with `makeStyles`, following the WAI-ARIA window-splitter keys verified here.
- **Workbench.**
  - Fluent v9 has no tree grid. Build the Backlog from `Table` primitives (`Table`, `TableRow`, `TableCell`, `useTableFeatures`) with tabster's `useArrowNavigationGroup`, or use `FlatTree` with `TreeItemLayout` (main and aside slots) for the one-column narrow layout.
  - View switch: `TabList` with `Tab` at size small.
  - Filter: `SearchBox` at size small.
  - Board columns: plain lists, not `Card`.
- **Inspector.**
  - Tabs: `TabList`.
  - Sections: headings and `Divider`.
  - Stored as: a single collapsible `Accordion` item.
  - The command: a read-only `Input` with a Copy `Button` in `contentAfter`, and a live region for "Copied".
- **Actions.**
  - One `Button appearance="primary"` per view; other buttons secondary.
  - Icon-only buttons: `appearance="subtle"`, each with a `Tooltip relationship="label"`.
  - Truncated Navigator labels: `Tooltip relationship="description"`.
  - Layout options: `Menu`, `MenuList`, `MenuItemRadio` groups, `MenuDivider`, and a Reset `MenuItem`.
- **Status and counts.**
  - `@fluentui/react-icons` Regular 16 icons plus text: `CheckmarkRegular` for Done, `ProhibitedRegular` for Blocked, `ClockRegular` for Waiting, `LightbulbRegular` for Captured, `CircleRegular` for Open, `CircleHalfFillRegular` for In progress.
  - Counters and the single header badge: `Badge appearance="outline"` or `CounterBadge appearance="ghost"`. No filled status pills.
- **Forms.**
  - New idea: `Field` with `Textarea` inside a `makeStyles` container at radius 14.
  - Settings: `RadioGroup` and `Radio`.
  - v2's disabled fields: `Select disabled`, with `aria-describedby` pointing at the reason.
- **Theme.**
  - `FluentProvider` with `createLightTheme` and `createDarkTheme` from a 16-step brand ramp around `accent.emphasis`, with roles pinned to the preset values. For example: `bg.surface` → `colorNeutralBackground1`; `bg.selected` → `colorNeutralBackground1Selected`; `border.control` → `colorNeutralStrokeAccessible`; `focus.ring` → `colorStrokeFocus2`.
  - `bg.nav` reaches the Nav drawer root through `makeStyles`.

Design-system compliance notes:
- **Corners.** GHCapp's 6/8/14 needs overrides: `borderRadiusMedium` 6px, `borderRadiusLarge` 8px, `borderRadiusXLarge` 14px. Fluent's `Input` and `Button` share `borderRadiusMedium`, so 8px inputs need a `makeStyles` override on `Input` and `SearchBox`.
- **Off Fluent's scales.** These GHCapp values, which the user prefers, fall between Fluent's steps. An implementation either adds custom tokens or rounds to Fluent's values:
  - 13px and 15px type (Fluent's ramp has 12, 14, and 16)
  - the 22px spacing step (Fluent has 20 and 24)
  - 28px controls (Fluent's small is 24 and medium is 32)
- **Dark mode.** Pin neutrals to the Dude values: Fluent's default dark neutrals are near-black, the cluster this round moves away from.

## Screenshots (53)

All are in `screenshots/`. Each product image includes the 34px mock strip above the Canvas. All were reviewed after the final capture.

| File | Size |
|---|---|
| `r4-f1-backlog-dude-light-1440.png` | 1440x934 |
| `r4-f1-filter-dude-light-1440.png` | 1440x934 |
| `r4-f1-details-dude-light-1440.png` | 1440x934 |
| `r4-f1-details-dude-dark-1440.png` | 1440x934 |
| `r4-f1-details-app-light-1440.png` | 1440x934 |
| `r4-f1-details-dude-light-1280x800.png` | 1280x834 |
| `r4-f1-details-dude-dark-1280x800.png` | 1280x834 |
| `r4-f1-details-gray-dude-light-1280x800.png` | 1280x834 |
| `r4-f1-activity-dude-light-1440.png` | 1440x934 |
| `r4-f1-task-dude-light-1440.png` | 1440x934 |
| `r4-f1-board-open-dude-light-1440.png` | 1440x934 |
| `r4-f1-board-selected-dude-light-1440.png` | 1440x934 |
| `r4-f1-triage-dude-light-1440.png` | 1440x934 |
| `r4-f1-backlog-drawers-dude-light-900.png` | 900x934 |
| `r4-f1-backlog-docknav-dude-light-900.png` | 900x934 |
| `r4-f1-backlog-drawers-dude-light-760.png` | 760x934 |
| `r4-f1-backlog-docknav-dude-light-760.png` | 760x934 |
| `r4-f1-details-inspdrawer-drawers-dude-light-900.png` | 900x934 |
| `r4-f1-details-inspdrawer-docknav-dude-light-760.png` | 760x934 |
| `r4-f1-details-navdrawer-dude-light-420.png` | 420x894 |
| `r4-f1-details-inspdrawer-dude-light-420.png` | 420x894 |
| `r4-f1-backlog-dude-light-280x450.png` | 560x968 (DPR 2) |
| `r4-f1-details-inspdrawer-dude-light-280x450.png` | 560x968 (DPR 2) |
| `r4-f2-backlog-dude-light-1440.png` | 1440x934 |
| `r4-f2-evidence-dude-light-1440.png` | 1440x934 |
| `r4-f2-triage-dude-light-1440.png` | 1440x934 |
| `r4-f2-board-dude-light-1440.png` | 1440x934 |
| `r4-f3-response-dude-light-1440.png` | 1440x934 |
| `r4-f3-design-dude-light-1440.png` | 1440x934 |
| `r4-f3-review-dude-light-1440.png` | 1440x934 |
| `r4-f3-response-dude-light-420.png` | 420x894 |
| `r4-f3-review-dude-light-420.png` | 420x894 |
| `r4-f4-specialists-dude-light-1440.png` | 1440x934 |
| `r4-f4-packs-dude-light-1440.png` | 1440x934 |
| `r4-f4-memory-dude-light-1440.png` | 1440x934 |
| `r4-f5-draft-dude-light-1440.png` | 1440x934 |
| `r4-f5-disconnected-dude-light-1440.png` | 1440x934 |
| `r4-f5-saved-dude-light-1440.png` | 1440x934 |
| `r4-f6-appearance-dude-light-1440.png` | 1440x934 |
| `r4-f6-appearance-dude-dark-1440.png` | 1440x934 |
| `r4-f6-appearance-strata-light-1440.png` | 1440x934 |
| `r4-f6-appearance-clearline-dark-1440.png` | 1440x934 |
| `r4-f6-appearance-app-light-host-1440.png` | 1440x934 |
| `r4-f6-appearance-app-dark-host-1440.png` | 1440x934 |
| `r4-compare-all-themes-both-1440.png` | 1440x3292 |
| `r4-f1-backlog-gray-dude-light-1440.png` | 1440x934 |
| `r4-f1-backlog-gray-dude-dark-1440.png` | 1440x934 |
| `r4-f3-response-gray-dude-light-1440.png` | 1440x934 |
| `r4-f3-response-gray-dude-dark-1440.png` | 1440x934 |
| `r4-f1-backlog-forced-colors-1440.png` | 1440x934 |
| `r4-f1-details-forced-colors-1440.png` | 1440x934 |
| `r4-composite-ghcapp-r3-r4-1440.png` | 1480x2325 |
| `r4-notes-design-notes-dude-light-1440.png` | 1440x3996 |

## Known gaps

- **Selected-row fill.** The pale selection fill reaches 5-8.7% of the center pane in 11 of 68 measurements. Strong jade stays under 1.1%. If the reviewer counts selection toward the 5% budget, `bg.selected` needs less tint, or the selected row needs a narrower cue.
- **Save for later.** Save for later shows the acknowledgment but doesn't add the idea to Captured; the mock invents no record.
- **Fonts.** Neither Segoe UI Variable nor Cascadia was available, so both GHCapp's reference render and these screenshots fall back to the macOS system font. A Windows check is still needed.
- **Forced colors.** Checked with Chromium's emulation, not Windows contrast themes.
- **Screen readers.** No screen reader run. Names were checked through the accessibility tree, and paths by keyboard.
- **Input devices.** Pointer resizing used CDP mouse events. Touch and pen weren't tested.
- **Not built.** F6 divider cycling and saved layout (deferred), and maximize (by choice).
- **New reads.** The workspace name `dude`, the Team catalog read, and recent activity are new reads. Today's Canvas doesn't make them.
- **Review at narrow widths.** At 280-420px the Review artwork is scaled to about a quarter of its size. Actual size with scrolling exists in the More menu.
- **089's open questions.** 089's "2 open questions" from the read isn't shown, because the read's counter only counts lines ending in "?".
- **Spacing coverage.** The 1.4.12 stress run covered 1440, 1080, 760, 420, and 280x450, not 900, 600, or 360. Those widths passed the normal-text overflow checks.
- **Accent measurement.** The measurement is by hue and chroma. Thin jade lines, such as links and focus rings, weigh more visually than their pixel share suggests.
- **Composite page.** The page loads images by relative path, so it renders correctly only from this folder.

## Lessons

- **Measure the header's fit; don't use a breakpoint.** A header holding a title, a badge, a view switch, and actions can't use one container breakpoint. One value either clipped the title under large, spaced text or demoted the switch at 1440 where it fit. Measuring the header after each render fixed both.
- **Icons in forced colors.** An icon given its own theme color keeps that color in forced colors, because SVG defaults to `forced-color-adjust: preserve-parent-color` and only inherited colors are forced. Icons need `color: inherit` under `forced-colors: active`. A screenshot caught it; the token tables couldn't.
- **Contrast in rendered states.** Rendered-state contrast finds what token tables miss. Every token pair passed while a generic `button { color: inherit }` reset turned Review's pin numbers to 1.2-2.9:1 in all eight looks.
- **Wrap tab strips.** For WCAG 1.4.12, tab strips should wrap rather than scroll. A scrolling strip hid the selected tab at 280px.
- **Key records by exact path.** The harness first used slugs and missed rows; three records use 089.
- **Escape and tooltips.** The first Escape dismisses a visible tooltip (WCAG 1.4.13). Automated focus-return checks have to allow for it.
- **Fill the comparison table line by line.** Writing it against the brief found the one unapproved addition (the v2 Navigator group). Screenshots alone hadn't flagged it.
