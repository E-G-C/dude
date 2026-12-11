# Dude Canvas round 3: builder report

Status: brainstorm-stage exploration for idea 089. This is a static design mock, not product source. Nothing here is approved, and no repository file changed.

Brief: `round-3-concept-plan-r2.md`. Acceptance bar: `concept-critique-rubber-duck.md`. Theme schema: `theme-schema.md`.

## Files

| File | Bytes | Lines | SHA-256 |
|---|---|---|---|
| `dude-canvas-fresh-v3.html` | 508,600 | 2,462 | `b6ff821fea0b5ac5b65671c5eaca03cec97c52375edaa21203283b8020968b47` |
| `themes/dude.json` | 12,401 | 289 | `7ad8c1374ecfae1b962650d05c60fdcc45961485ac80f8ed55fb461967f4fae2` |
| `themes/strata.json` | 13,358 | 298 | `71f48362cb35001ca4b9cea9007fdc08c09536d15a79fddb9d59cc4fe1d1f1d0` |
| `themes/clearline.json` | 14,622 | 304 | `491e87ec0bdae6a18d02e0d1b7ed698a950b7a8c94c70e7756fa162cbc2581fe` |
| `themes/github-app-observed.json` | 14,008 | 291 | `f3dce0b8c2be945ebe6587f290eaf4f138624be1347a5f6c736d565360e85c0f` |
| `themes/paper.json` | 15,771 | 311 | `91117303ffe4fec305e175c88bf2a8c9ab3b1e7a724a6ddf63a6ba1a954b06da` |
| `themes/fluent-classic.json` | 14,256 | 302 | `078d62555ea1dff3a89ee68f65c16907157b1baaaf7c159e8835cf9cec137000` |

Screenshots: 44 PNGs in `screenshots/` (5.7 MB), listed at the end.

The mock is one file of plain HTML, CSS, and JavaScript under the required CSP. It embeds all six presets and the data. It makes no network requests: it has no `fetch`, XHR, WebSocket, `@import`, `@font-face`, or remote URL, and it never reads pack files at run time.

## The concept

Round 3 turns Canvas into a work desk with a Next move.

**Work is home.** The top of the screen is an attention line. When requests are known, it shows "Dude needs you" with a count and a "Blocked" count. When they aren't known, it says "Requests can't be confirmed". It also shows the connection state and the read time. Below it, work cards are grouped by stage: Captured, Defined, In progress, and Blocked. Completed (87) and Closed (6) are collapsed sections, so finished work stays complete but out of the way. There is one filter (number, title, or slug) and a stage menu. At 860px and wider an optional Board view appears; List stays the default.

**The item workspace.** Opening a card shows:
- the number, title, recorded classification words, and a stage pill
- a journey strip (Captured, Defined, In progress, Completed) with dates only where the log recorded one, always labelled "recorded"
- the Next move card: one sentence about the situation and the next action with its exact command
- Situation details: tasks with a progress ring, lane, For you, questions, read time, and shared numbers
- artifacts as disclosures: What you asked for, Tasks, Spec & plan, Activity, and Details

At 1000px and wider the workspace uses two columns. At narrow widths where four whole stage words can't fit, the journey keeps its four dots and states the current stage once ("Captured · recorded Oct 29 · step 1 of 4").

**Labelled actions (proposed).** Define it (`@dude define <slug>`), Ship it (`@dude ship <slug>`), Keep brainstorming (`@dude brainstorm <slug>`), Continue work (`@dude work <slug>`), and Ask Dude to change this (`@dude remember: ...`). Each shows its exact command and a Proposed marker. Activating one opens a sheet with the command and three buttons:
- **Send** is marked Proposed. In the mock it never sends and says "Not sent".
- **Copy command** uses the real clipboard and reports only the real outcome. If the copy fails, the sheet shows the command as selectable text, already focused and selected, and never says "Copied".
- **Cancel** closes the sheet.

**Needs you** lists requests under Blocking, Advisory, and Sent, and opens one response at a time. The response components and their meanings come from round 2. Sent is never shown as Accepted, and approving a design is separate from sending annotations.

**Review focus mode** hides navigation and gives the artifact the whole panel. Back or Escape returns to the request.

**Team** is new. It is one catalog with four filters: Specialists 19, Skills 38, Packs 20, and Memory 69. Dude comes first as Coordinator, and details open in a sheet. Pack details offer today's Install, Remove, and Refresh. Memory is read-only; to change it, "Ask Dude to change this" shows the command it would send.

**Capture** is a sheet: a bottom sheet when narrow, a popover when wide. Its buttons are Brainstorm with Dude, Save for later, and Cancel, and the draft survives navigation. It follows today's admission rules: a pending request, a disconnect, or an unfinished import disables capture and says why.

**Settings › Appearance** is the theme system described below.

**Navigation** is one 44px bar. At 640px and wider it shows tabs (Work, Needs you with its count, Team). Below 640px a labelled section menu ("Work ▾") replaces the tabs. Capture and Settings sit at the end of the bar.

## Screens

| # | Screen | URL | Data | What it shows |
|---|---|---|---|---|
| 1 | Work, real today | `?screen=1` | Real | "Requests can't be confirmed" (the snapshot's request coverage is unknown), Connected, read Dec 6, 9:09 PM; Captured 11; Completed 87 and Closed 6 collapsed |
| 2 | Work, busy day | `?screen=2` | Illustrative | Dude needs you 6, Blocked · 1; 089 waiting for you; 097 in progress; 094 blocked |
| 3 | Item 089, captured | `?screen=3`; `&sheet=define`; `&sheet=define&state=clipboard-blocked&copy=1` | Real; sheet is proposed | Next move "This idea is captured but not defined yet, with 2 open questions." with Define it, Ship it, and Keep brainstorming; the proposed-send sheet and the Copy fallback |
| 4 | Item 097 | `?screen=4`; `&fixture=in-progress`; `&fixture=blocked&blocker=explicit\|request\|review` | Real completed state; fixtures illustrative | "All 3 recorded tasks are done."; T002 task detail; blocker reason card plus the T003 dependency card |
| 5 | Needs you | `?screen=5`; `&req=fact\|scope\|preview\|perm\|obs\|onb` | Illustrative | The list plus one open response |
| 6 | Review focus mode | `?screen=6` | Illustrative annotations | The artifact is this round's Work screen with real data; tools, comments, and Send annotations |
| 7 | Team | `?screen=7`; `&tab=skills\|packs\|memory` | Real | Catalog and details sheet |
| 8 | Settings › Appearance | `?screen=8` | Real | Colors and fonts from, Theme, Mode, Fonts, Text size, Density, with live previews |
| 9 | Quick capture over Work | `?screen=9` | Real | The capture sheet |
| 10 | Theme comparison (mock-only) | `?screen=10` | Real | Work in Dude, Strata, Clearline, GitHub app (observed), Paper, and Fluent Classic, light and dark |

Other parameters:
- `?target=089` opens the workspace directly. It also accepts a slug or an `.dude/ideas/...` path.
- Appearance: `&theme=dude|strata|clearline`, `&mode=light|dark|system|app`, `&colors=dude|app`, `&app=light|dark`, `&text=13|14|16`, `&density=compact`, `&fonts=theme|system`.
- Frame: `&w=1440|1080|768|560|420|360|280x450` and `&host=on`.
- States: `&state=stale|conflict|disconnected|requests-unconfirmed|delivery-uncertain|clipboard-blocked|import-pending`.
- Other: `&data=real|busy`, `&markers=off`, `&q=<filter>`, `&notes=1`.

The dashed mock strip above the frame holds all of these, plus links to rounds 1 and 2. Illustrative content carries a banner in the strip and an "Example" tag on each illustrative element, on every screen where it appears.

## Theme system

### Precedence, highest first

1. Operating-system forced colors always win.
2. **Colors and fonts from: GitHub app** follows the app's colors, fonts, and text size (085's behavior). Theme, Mode, Fonts, and Text size are disabled with a one-line reason. The mock previews this with 085's observed fixtures.
3. **Colors and fonts from: Dude theme** (default) offers Theme (Dude, Strata, Clearline) and Mode (Light, Dark, Match system, Match GitHub app). Match GitHub app follows only the app's light or dark tone and keeps the chosen theme.
4. Text size: Small 13, Default 14, Large 16. It is ignored while following the app.
5. Density: Comfortable (32px controls) or Compact (28px).

Every choice previews live across the whole mock. Each theme card in the gallery shows a real mini Work preview in that theme.

### Presets

Every preset carries all 44 schema tokens in light and dark, and a measured contrast table of 78 pairs per mode. All pairs pass.

| Preset | Role | Palette | Shape | Lowest measured pairs (light / dark) |
|---|---|---|---|---|
| Dude | Default | Jade accent on green-gray stone | 6 / 10 / 12 / 14px | text 4.92, non-text 3.13 / text 5.19, non-text 3.21 |
| Strata | Product preset | Pigment | 2 / 4 / 4 / 8px | text 4.55, non-text 3.03 / text 5.73, non-text 4.60 |
| Clearline | Product preset | One blue focal accent on calm neutrals | 2 / 4 / 8 / 8px | text 4.57, non-text 3.81 / text 4.52, non-text 3.04 |
| GitHub app (observed) | Preview of following the app | 085 fixtures through 085's adapter | 6 / 10 / 12 / 14px (Dude's shape; 085 observed no radii) | text 4.53, non-text 4.73 / text 4.53, non-text 3.54 |
| Paper | Comparison only | Zoob v12 | 4 / 6 / 8 / 12px, 13px base | text 4.52, non-text 3.02 / text 4.53, non-text 3.05 |
| Fluent Classic | Comparison only | `@fluentui/tokens` web light and dark | 2 / 4 / 6 / 8px | text 4.53, non-text 4.93 / text 4.52, non-text 3.15 |

### Dude, the new default

Description: "Jade on cool stone: one calm jade accent for your next move, over green-gray neutrals with three real planes."

Rationale, from `dude.json` `notes`:

> Dude sits beside chat in the GitHub app, often next to a custom host theme such as your purple one, so it needs one hue that none of its neighbors use. Fluent is gray and blue, Zoob is warm paper and raspberry, GitHub is blue and green, and your app is violet; jade (a deep blue-green, #0E7A72 as a fill, #0A6660 as text) is none of those and reads as calm rather than loud. The neutrals lean slightly green-gray so the canvas, the cards on it, and the raised sheets read as three distinct planes in both modes instead of one flat white. The accent is reserved for the next move (primary buttons, selection, links, focus), so the eye goes to what you can do. Stage colors (indigo captured, blue defined, gold in progress, red blocked, green completed, gray closed) are muted and always paired with an icon and a word. Type stays on the platform UI font at 14px with monospace tabular numbers, so nothing needs bundling and the panel feels native in the app.

Key values:
- Light: canvas `#E7EDEB`, surface `#F9FBFA`, raised `#FFFFFF`, text `#13211E` and `#44544F`, accent fill `#0E7A72`, accent text `#0A6660`, focus `#0A5C56`.
- Dark: canvas `#0D1312`, surface `#141C1B`, raised `#1B2624`, text `#E2EDEA` and `#A0B2AD`, accent fill `#3CBFB0`, accent text `#5ED3C5`, focus `#8CE7DB`.

Dude needed no AA adjustments.

### Strata

Palette choice: **pigment**. It is Strata's default. Its planes are neutral graphite and white, so in a dense list the only color left is meaning (stages, status, the primary action). Spectrum's cooler blue-cast planes (`#0B1020` dark canvas) sit close to GitHub's own dark and to a purple host theme, which blurs Canvas against the app.

Signature rules the mock follows while Strata is active:
- No box-shadow anywhere. Cards, sheets, and menus are a plane plus a 1px rule (`#828994`).
- 4px corners on controls, chips, and cards. 8px, the ceiling, only for sheets and dialogs. No pill shapes.
- Monospace, uppercase, 0.06em-tracked labels for data only: item numbers, counts, stage chips, and section labels. Never prose.
- Stage and status chips sit on their tint with a 1px border in their own ink.
- Focus is a 2px amethyst (series-6) outline with a 2px offset. The ring never sits on a fill.
- Text in a series color uses the `-deep` form in light mode. Hair (`#E3E6EA`) is decorative only.

Stage mapping: captured series-7, defined series-2, progress series-4, blocked series-5, done series-3, closed muted. Series-6 stays reserved for focus. Status text in light mode uses Strata's `-tint-ink` values.

### Clearline

Rules the mock follows while Clearline is active:
- One focal accent. The primary blue marks the main action, selection, links, and focus. Green, orange, and red appear only as status, always with a word and an icon.
- Calm neutrals. The canvas is the subtle neutral (`#F3F2F1` light, `#1B1A19` dark). Cards are white with a 1px border and the soft elev-1 shadow; sheets use elev-3.
- Spacing on the 8-point grid with 4-point half steps.
- Two weights only: 400 for text and 600 for headings and key labels.
- Focus is a 2px ring with a 2px offset and Clearline's own halo (`#FFFFFF` light, `#1B1A19` dark) in the gap.
- Clearline ships no logo, so Canvas shows no mark in this theme.

Dark mode follows Clearline's own dark neutrals. Canvas designed only the roles Clearline leaves open (hover, selected, most tints, stage and crew colors, scrim).

### GitHub app (observed)

This preset maps 085's observed host fixtures (`HOST_FIXTURES['app-light']`, `['app-dark']`, `OBSERVED_TYPE`) through 085's adapter:
- `--background-color-default` gives canvas, surface, and raised.
- The text color is mixed in at 4% (sunken), 6% (hover), 10% (pressed), and 12% (selected).
- `--color-focus-outline` gives focus, accent, link, and info.
- `--color-white` is used on the accent only where it passes.
- Status colors use Fluent's tone-matched hues, strengthened to 4.5:1. Stage and crew colors are Dude's, strengthened the same way.

Every replacement is listed in `notes`. For example, dark `accent.fg` `#a397e6` becomes `#B8AFEC`, and light `attention.fg` `#817400` becomes `#726600`.

### Paper and Fluent Classic (comparison only)

Paper comes from Zoob v12's tokens. Its dark muted text is raised to `#AAAAAA` (then `#ACACAC` for AA), and links use the accent. Fluent Classic is today's look, from the real `@fluentui/tokens` values in 052's `variant-fluent.html`. Neither appears in the Theme picker. Both appear only on screen 10.

### AA adjustments to source values

Each adjustment is listed in the preset's `notes` (Strata names its single change in a sentence) and repeated in an `adjustments` array. The builder asks for 0.02 above each minimum (4.52 for text, 3.02 for non-text) so rounding in rendered blends can't drop a pair below AA. That is why a few values that printed at 4.51 still moved.

| Preset | Mode | Token | Original | Adjusted | Reason |
|---|---|---|---|---|---|
| Strata | light | stage.blocked | `#CE2E14` | `#CC2E14` | stage words need 4.5:1; was 4.49 |
| Clearline | light | stage.done | `#107C10` | `#107B10` | was 4.51 on selected |
| Clearline | dark | accent.emphasis | `#0067B8` | `#297FC3` | primary fill needs 3:1; was 2.25 |
| Clearline | dark | fg.onAccent | `#FFFFFF` | `#000000` | text on the new fill needs 4.5:1 at rest, hover, and pressed |
| Clearline | dark | success.fg | `#7FBA00` | `#83BC08` | was 4.41 |
| Clearline | dark | danger.fg | `#F25022` | `#F4704A` | was 3.70 |
| Clearline | dark | stage.blocked | `#F25022` | `#F68564` | was 3.21 |
| Fluent Classic | light | accent.fg, stage.defined | `#0F6CBD` | `#0F6BBB` | was 4.52 |
| Fluent Classic | light | attention.fg | `#817400` | `#7D7100` | was 4.35 |
| Fluent Classic | light | stage.progress | `#817400` | `#776B00` | was 3.97 |
| Fluent Classic | dark | accent.fg, stage.defined | `#479EF5` | `#56A6F6` | was 4.18 |
| Fluent Classic | dark | accent.emphasis | `#115EA3` | `#3979B3` | was 2.18 |
| Fluent Classic | dark | fg.onAccent | `#FFFFFF` | `#000000` | text on the new fill |
| Fluent Classic | dark | stage.blocked | `#E37D80` | `#E58689` | was 4.19 |
| Fluent Classic | dark | stage.done | `#54B054` | `#5DB45D` | was 4.31 |
| Paper | both | 21 values | see `paper.json` | | Zoob's status hues (for example light attention `#F59E0B` at 1.93) |

### Fonts available versus fallback

Canvas loads no network fonts. A preferred face appears only when it is installed or bundled; otherwise the gallery says which fallback shows. On the test Mac none of these were installed: Inter, JetBrains Mono, Atkinson Hyperlegible, Noto Sans Mono, Mona Sans, Monaspace Neon, Segoe UI, or Consolas. Strata and Clearline previews therefore render in the system UI face (San Francisco) and system monospace, and the gallery says "not installed" under each card. Dude uses system faces by design, so it needs nothing bundled. Design notes D has the measured table.

### Fluent v9 mapping

Fluent v9 stays the component layer. Each preset maps onto Fluent's full state theming through `createLightTheme` and `createDarkTheme`, using a 16-step brand ramp built around `accent.emphasis`, with the roles pinned to the exact token values. Examples:
- `bg.surface` maps to `colorNeutralBackground1`.
- `bg.selected` maps to `colorNeutralBackground1Selected`.
- `border.control` maps to `colorNeutralStrokeAccessible`.
- `focus.ring` maps to `colorStrokeFocus2`.
- Status roles map to `colorStatus*`.
- Shape maps to `borderRadiusSmall` through `XLarge`.

Stage, crew, and journey visuals are Canvas-only and read `--d-*` variables through `makeStyles`. Derived states use one rule everywhere: pressed is the hover tint applied 1.8 times, and primary hover and pressed mix `accent.emphasis` 12% and 22% toward `fg.default`. Signature rules (Strata's mono labels and no shadows, Clearline's halo, Dude's planes) reach the shared CSS through custom-property switches, so nested previews stay correct.

## Departures from the approved baseline (Design notes C, verbatim)

1. **No navigation rail.** Today a left rail lists Overview, Now, Needs you, New idea, and Settings, and collapses into an overlay on narrow panels. Round 3 uses one 44px bar: labelled tabs (Work, Needs you with its count, Team) when the panel is 640px or wider, and a labelled current-section menu ("Work ▾") below that, with Capture and Settings at the end of the bar. Convention: the top-level tabs of GitHub mobile and Linear, and GitHub's labelled view switcher in narrow layouts. Reason: a rail costs a column at 360-560px, and labels stay visible at every width instead of collapsing to icons.
2. **Work is home, grouped by stage.** Today Overview is a data grid (Name, Status, Progress) with an Open, Closed, or All scope and one finder in the header. Round 3 opens on an attention line and work cards grouped Captured, Defined, In progress, and Blocked, with Completed (87) and Closed (6) as collapsed sections; one filter and a stage filter replace the header finder. Number order and the zero-padded number stay. Convention: the grouped lists of GitHub Projects and Linear, where a board is an optional view. Reason: the panel is narrow and most records are finished, so open work comes first without losing complete discovery.
3. **The item workspace replaces Now.** Today Now lists Next step, Recorded blockers, Lifecycle and progress, Tasks, and Activity, with a docked properties column. Round 3 shows identity, a journey strip, one Next move card, situation details, and artifacts as disclosures, in two columns at 1000px. Convention: a GitHub pull request page (status and the next action first, detail below) and checkout-style steppers. Reason: 052 asked for task-specific components rather than a records page; the Next move turns recorded state into one sentence and the useful action.
4. **Labelled actions that would send commands (proposed).** Today Canvas cannot send commands into the session. Round 3 shows Define it, Ship it, Keep brainstorming, Continue work, and Ask Dude to change this, each with its exact command and a Proposed marker; activating one opens a sheet with the command, Send (proposed), Copy command, and Cancel. Convention: command palettes and CLI hints that show the literal command (VS Code, GitHub CLI). Reason: 052's direction is that Canvas sends the exact prompt and shows the result; Copy command is the honest bridge until a send endpoint exists.
5. **Capture is a sheet with renamed actions.** Today New idea is a destination with Submit, Save, and Cancel. Round 3 opens a Capture sheet (a bottom sheet when narrow, a popover when wide) with Brainstorm with Dude (Submit), Save for later (Save), and Cancel; the draft survives navigation and the admission rules are today's. Convention: Things 3 Quick Entry and Linear's quick create. Reason: capturing is a short interruption, not a place to go.
6. **Team is a new destination.** Today Canvas shows packs inside Settings and nothing about specialists, skills, or memory. Round 3 adds Team: one catalog of Specialists 19, Skills 38, Packs 20, and Memory 69, with Dude first as the coordinator, details in a sheet, and the existing Install, Remove, and Refresh pack actions in pack details. Agent, skill, and memory reads are new reads, and memory is read-only. Convention: VS Code's Extensions view and Raycast's store. Reason: the user asked to see what Dude can do; specialists, skills, and memory were invisible.
7. **A theme system replaces one switch.** Today Canvas uses Fluent's web light and dark themes from the device setting, plus one switch, Follow GitHub app theme (085). Round 3 offers Colors and fonts from (Dude theme or GitHub app), Theme (Dude, Strata, Clearline), Mode (Light, Dark, Match system, Match GitHub app), Fonts, Text size, and Density, with forced colors always winning; 085's behavior becomes the GitHub app choice. Convention: GitHub's Appearance settings and VS Code's live theme preview. Reason: the user asked for themes like the GitHub app and could not tell which system Canvas used.
8. **Review opens in focus mode.** Today Review sits inside the Canvas shell with the rail visible. Round 3 hides navigation and gives the artifact the whole panel; Back or Escape returns to the request. Convention: full-window viewers such as a Fluent full-screen dialog or GitHub's fullscreen file view. Reason: at 280-560px the artifact needs the whole panel.
9. **Friendlier copy.** Provenance and authority words move into Details, and visible copy gets shorter while each state keeps today's meaning. Examples: "No current requests can be confirmed" becomes "Requests can't be confirmed right now" (the attention line and the For you row shorten it to "Requests can't be confirmed"); "Canvas is reconnecting to the joined session. Nothing is sent until the connection is current." becomes "Reconnecting to your Dude session. Nothing is sent until it's back."; "The connection was interrupted. Delivery may be uncertain; nothing will be resent." becomes "We couldn't confirm this reached Dude. Nothing will be resent; check with Dude in chat before sending again."; "Another request is waiting. Respond in Needs you first; New idea will not interrupt or bind itself to that request." becomes "Answer the waiting request in Needs you first. Capture won't interrupt it." Convention: the short status messages of GitHub and Linear. Reason: the user disliked copy that explains authority more than the work.

## Verification

Method: headless Chromium (`/Applications/Chromium.app`) driven over CDP with Node 24's built-in WebSocket. Exact viewports come from `Emulation.setDeviceMetricsOverride`. Forced colors come from `Emulation.setEmulatedMedia`, and hover and pressed states from `CSS.forcePseudoState`. Every run below is on the final build.

### Flows: 107 of 107 checks pass, 0 console errors

| Area | Checks | What is checked |
|---|---|---|
| Flow 1: orient, find, open | 15 + 4 | Filter by keyboard; highlighted matches; Enter opens the workspace with focus on its title; Back restores the filter, scroll position, expanded Completed group, and focus on the opened card; the same by pointer. `?target=` works with 089, a slug, an `.dude/ideas/` path, and `raise-node-minimum` |
| Flow 2: answer or review | 23 | Count 6 (4 blocking, 2 advisory); one response opens; Send leads to Awaiting acknowledgment with focus on the status; the count drops to 5 and is announced; Sent is never Accepted; approval is disabled until the review is opened; Review focus mode hides navigation; the tools menu works with arrow keys; a keyboard-added annotation has editable geometry; Escape returns focus; Send annotations keeps approval separate; narrow list and back; scope choice; permission refuses without the literal confirmation |
| Flow 3: inspect capabilities | 14 | Dude first as Coordinator; arrow keys move across Specialists, Skills (38), Packs (20), and Memory (69); the details sheet is a dialog with focus on its title; memory is read-only; Ask Dude shows the exact command; Escape steps back through stacked sheets to the entry; pack details show the existing actions and an available pack offers Install |
| Flow 4: change appearance | 12 | Theme, Mode, Match system, Match GitHub app (tone only), GitHub app override, disabled reasons, Text size ignored while following the app, Large text, Compact, live preview across the mock, pointer selection of a preview card |
| Capture | 10 | Popover when wide and modal bottom sheet when narrow; focus trap; Escape returns focus; draft persists across navigation; shows Sent and never claims Saved; disabled with a linked reason for pending request, disconnected, and import-pending |
| Labelled-action sheet | 6 | Exact command; Send marked Proposed and never fakes a result; Copy failure shows selectable, focused, selected text with no "Copied"; a normal Copy reports only the real outcome; Cancel and Escape return focus |
| Menus, dialogs, detail | 6 | Narrow section menu opens on the current section, Escape returns focus, navigation works; Design notes is a modal dialog; task detail Escape returns focus to its row |
| Accessibility names | 5 | See below |
| States | 7 | Stale; conflict (Next move withheld, last complete read labelled); disconnected (requests unreadable; Send disabled with reason; Copy still works); requests-unconfirmed (chip and notice); delivery-uncertain (Send disabled with linked reason) |
| Honesty | 5 | No claim that requests are absent; Completed claims no verification or release; journey dates labelled recorded; 089 shows "Exploration · Design"; Proposed markers can be hidden |

Accessibility tree names, as read from Chromium:
- Row: "089 Dude Canvas Redesign. Captured. No tasks recorded. Exploration · Design. Waiting for you: Clarification and Scope choice."
- Fixture row: "097 Raise the Node.js minimum to 24. In progress. 1 of 3 tasks. Maintenance · Code. Example state."
- Request count: "Needs you, 6 requests: 4 blocking, 2 advisory"
- Progress: "Recorded tasks: 3 of 3 done" (value 3)

### Space budget at 280x450, DPR 2: pass

- **Work:** the mock strip ends at 33px and the attention line at 165px. The first two cards end at 341px and 409px, so two full rows show; the third ends at 477px.
- **Item 089:** the title ends at 149px, the stage pill at 203px, and the Next move sentence at 363px, all within 450px.
- **Review:** the artifact stage is 280x345px, 77% of the height. The bar is 44px tall, and 287px of artwork is visible.

### Layout

| Check | Result |
|---|---|
| Overflow and clipping: 17 views at 280, 320, 360, 420, 560, 768, 1080, and 1440 | 136 checks, 0 failures. Each check covers page, app, and view horizontal overflow; clipped or ellipsized text; text spilling its box; plain words broken mid-word; and placeholder text wider than its field |
| Text size Large (16px) plus WCAG 1.4.12 spacing: 12 views at 280, 360, 420, 768, and 1440 | 60 checks, 0 failures |
| Target size (SC 2.5.8): 12 views at 1440, 420, and 280x450 | 622 targets measured, 0 under 24x24 |
| Focus not obscured (SC 2.4.11): the same 36 view-and-size pairs, tabbing up to 90 stops each | 0 stops partly or fully hidden by the sticky bar or sheets |

### Contrast in rendered states: 0 failures

32 views per look: every screen, open sheets and disclosures, every state, a 420px set, and a 300px set. Text is measured at rest, under forced `:hover`, and under forced `:active`. Every focusable element is focused in turn to measure its ring against its neighbors, including rings on accent fills. 75,192 text measurements in total.

| Look | Text | Hover | Pressed | Disabled with reason | Highlighted match | Chip | Stage word | Avatar | Non-text | Focus ring |
|---|---|---|---|---|---|---|---|---|---|---|
| Dude light | 5.19 | 5.19 | 5.19 | 6.35 | 13.26 | 5.19 | 5.40 | 5.19 | 3.34 | 6.22 |
| Dude dark | 6.11 | 5.19 | 5.19 | 8.76 | 9.75 | 6.45 | 7.58 | 5.19 | 3.69 | 9.41 |
| Strata light | 5.80 | 5.06 | 5.06 | 5.85 | 15.59 | 5.29 | 5.06 | 5.22 | 3.53 | 5.46 |
| Strata dark | 6.37 | 5.89 | 5.76 | 7.61 | 14.11 | 5.99 | 7.29 | 6.92 | 4.90 | 6.28 |
| Clearline light | 5.35 | 4.69 | 4.69 | 5.77 | 13.69 | 4.69 | 4.84 | 5.37 | 4.06 | 5.97 |
| Clearline dark | 4.52 | 4.52 | 4.52 | 10.20 | 12.11 | 4.52 | 4.91 | 5.37 | 3.04 | 5.19 |
| GitHub app light | 4.53 | 4.53 | 4.53 | 5.46 | 8.72 | 4.53 | 5.40 | 5.19 | 5.85 | 7.40 |
| GitHub app dark | 4.78 | 4.78 | 4.78 | 6.15 | 10.25 | 4.81 | 5.74 | 5.19 | 5.12 | 3.55 |

Each cell is the lowest ratio measured. Non-text covers the progress ring arc, journey dots and nodes, and control borders. 0 focus rings were missing.

### Forced colors (`forced-colors: active`): pass

18 views were checked. `matchMedia` reported forced colors active in all of them.

| Check | Result |
|---|---|
| Visible controls | 435 checked. 338 have a border, 76 are text links or tabs, 21 are native checkboxes or radios, and 0 have no boundary |
| Selected and current states | 37, all with a cue other than color (outline, thick border, indicator, or native check) |
| Stage and progress marks (chips, dots, journey nodes, ring arc, status dot) | 439, all visible |
| Disabled controls | 8, all dashed |
| Focus stops | 705 tabbed, all with an outline of 2px or more |

The two forced-colors screenshots show the result.

### Themes

Each of the six JSON files has 44 tokens in light and dark and a 78-pair contrast table per mode, with every pair at or above its minimum. The builder enforces the schema's minimums and records each change with its original value.

### Fixes made while reviewing the screenshots

- The journey strip broke "Completed" into "Complete/d" at 280px. A container query now hides the four labels below 24em and shows one caption with the current stage.
- The Work filter's placeholder was cut off at 420px. The placeholder is now "Number, title, or slug" (the visible label still says "Filter work by number, title, or slug"). Below 28em the stage menu wraps to its own line.
- Request meta lines in Needs you started a wrapped line with a "·". Each part now carries its own dot, and the row is shifted so a wrapped line never starts with one.
- Send and Defer sat on separate rows. They now share one action row.
- Team cards squeezed names to one word per line at 280px with Large text. Below 21em the pack chip drops under the name.
- In forced colors, two cues were missing: the current annotation in Review and the Settings button's current state. Both now have outlines, and the Review artifact has a border.
- Screen 10 is now captured at full height (1440x2899).

## Screenshots (44)

Screens 1-9, Dude light, at 1440 and 420:
- `r3-s01-work-real-dude-light-1440.png`, `r3-s01-work-real-dude-light-420.png`
- `r3-s02-work-busy-dude-light-1440.png`, `r3-s02-work-busy-dude-light-420.png`
- `r3-s03-item-089-dude-light-1440.png`, `r3-s03-item-089-dude-light-420.png`
- `r3-s04-item-097-dude-light-1440.png`, `r3-s04-item-097-dude-light-420.png`
- `r3-s05-needs-you-dude-light-1440.png`, `r3-s05-needs-you-dude-light-420.png`
- `r3-s06-review-dude-light-1440.png`, `r3-s06-review-dude-light-420.png`
- `r3-s07-team-dude-light-1440.png`, `r3-s07-team-dude-light-420.png`
- `r3-s08-appearance-dude-light-1440.png`, `r3-s08-appearance-dude-light-420.png`
- `r3-s09-capture-dude-light-1440.png`, `r3-s09-capture-dude-light-420.png`

Dude dark at 420:
- `r3-s01-work-real-dude-dark-420.png`, `r3-s03-item-089-dude-dark-420.png`, `r3-s05-needs-you-dude-dark-420.png`

Screen 1 at 560 in other themes (the GitHub app shots use the host frame):
- `r3-s01-work-real-strata-light-560.png`, `r3-s01-work-real-strata-dark-560.png`
- `r3-s01-work-real-clearline-light-560.png`, `r3-s01-work-real-clearline-dark-560.png`
- `r3-s01-work-real-github-app-observed-light-560.png`, `r3-s01-work-real-github-app-observed-dark-560.png`

Comparison:
- `r3-s10-theme-comparison-all-both-1440.png` (full height)

280x450 at DPR 2:
- `r3-s01-work-real-dude-light-280x450.png`, `r3-s03-item-089-dude-light-280x450.png`, `r3-s06-review-dude-light-280x450.png`

Proposed-send sheet and clipboard-blocked:
- `r3-s03-define-sheet-dude-light-420.png`, `r3-s03-define-sheet-dude-light-1440.png`, `r3-s03-define-sheet-clipboard-blocked-dude-light-420.png`

097 fixtures:
- `r3-s04-item-097-in-progress-dude-light-1440.png`, `r3-s04-item-097-blocked-dude-light-1440.png`, `r3-s04-item-097-blocked-dude-light-420.png`

Forced colors:
- `r3-s01-work-real-forced-colors-1440.png`, `r3-s02-work-busy-forced-colors-1440.png` (capture open)

Appearance in Strata and Clearline:
- `r3-s08-appearance-strata-light-1440.png`, `r3-s08-appearance-clearline-light-1440.png`

Design notes:
- `r3-s00-design-notes-dude-light-1440.png`, `r3-s00-design-notes-c-dude-light-1440.png`, `r3-s00-design-notes-d-dude-light-1440.png`

## Known gaps

- **Illustrative content.** The busy day, the six requests, 097's in-progress and blocked states, 094's blocker, and Review's annotations are illustrative and labelled wherever they appear. Everything else is real data read on Dec 6-8.
- **Item reads.** Only 089, 094, and 097 have item reads. Other items show index-level facts. "What you asked for" for all 104 records comes from the 097 read's contexts. Spec & plan excerpts exist only for 097. The Design disclosure is left out because no read item has a design package.
- **Request coverage.** In the real snapshot, request coverage is unknown, so real Work never shows a request count, and capture stays enabled with a mock note, since session state isn't in the snapshot.
- **Sending.** Send (proposed) never sends; no send endpoint exists today. Copy command is real. Headless Chromium accepted clipboard writes, so the blocked path is forced with `state=clipboard-blocked`.
- **Mock-only actions.** Pack Install, Remove, and Refresh, and the Pack sources, Accounts, and About sections, show mock notes instead of acting.
- **Fonts.** Neither Strata's nor Clearline's preferred faces are installed on the test Mac, so their previews and screenshots show system fallbacks. Line breaks and widths with the real faces are unverified. Bundling them would be a product decision (both are SIL OFL).
- **GitHub app.** The GitHub app look uses 085's fixtures observed on 2026-10-15. The host frame is a simulation; nothing ran inside the real app.
- **Assistive technology.** Accessibility was checked through Chromium's accessibility tree only, with no VoiceOver or NVDA run. Chromium drops `aria-valuetext` on progress bars, so the value is carried in the accessible name. CDP doesn't expose `aria-current`, so that was checked in the DOM.
- **Forced colors** were emulated, not run on Windows high contrast.
- **Board view** is optional and appears at 860px and wider. It was checked for overflow and contrast, but no flow depends on it.

## Lessons

- **Measure after framing.** The first render measured the panel before the host frame was applied, so a "narrow tiny" width flag stuck when no resize followed. Render now applies the frame, then measures.
- **Contain hidden content.** Visually hidden, absolutely positioned text escaped the scrolling view and widened the page, because its containing block was the app shell. `position: relative` on the view fixed it.
- **Pixel checks miss broken words.** `overflow-wrap: anywhere` prevents overflow by breaking words, so "Complete/d" passed every overflow check. A broken-word detector and a placeholder-fit check found three more cases at Large text. Container queries fixed all of them better than viewport breakpoints, because the same component appears in panels and previews of different widths.
- **Scope harness views.** One contrast view forced the GitHub app look, which set a false lowest value for every other look. Each view must render the look it reports.
- **Know the tools' limits.** Chromium's accessibility tree drops `aria-valuetext` and CDP hides `aria-current`. `Browser.close` never answers over CDP, so it needs a timeout. `--window-size` loses about 87px, so exact sizes need `Emulation.setDeviceMetricsOverride`.
- **Avoid shared class names.** The same `.attn` class on the attention line and on a chip produced odd styling until the attention line got its own class.
