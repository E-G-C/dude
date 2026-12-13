# v1 builder report (FluentUI specialist), as returned to the coordinator

Mock: `dude-canvas-zoob-v1.html` (239,551 bytes, 2,095 lines, SHA-256 87c7d0419e2faf798b2f7662d00ff9e3d94bb6349b25a5947da9e0e216988479). Plain HTML, CSS, and vanilla JS with a strict CSP and no network requests.

URL parameters: `?screen=1-10`, `?theme=light|dark` (default: device), `?w=1440|1080|760|560`, `?notes=1` (Design notes dialog).

| `?screen=` | Screen |
|---|---|
| 1 | Overview: Open scope with 11 records, row 089 selected, nothing in Working on |
| 2 | Now, completed feature 097, Activity tab open in the right panel |
| 3 | Now, draft idea 089, Details tab |
| 4 | Now, work in progress on 097 (illustrative): T001 done, T002 in progress, T003 pending |
| 5 | Needs you (illustrative requests): 097 is selected, so the finder shows "Browsing" |
| 6 | New idea, in a session with no current requests |
| 7 | Review (illustrative), assuming 089 has been defined |
| 8 | Settings > Packs, design pack selected |
| 9 | Settings > Pack sources, Accounts, Appearance, About |
| 10 | Command palette, query "canvas", over Now 097 |

The builder reported that scripted interaction checks passed with no console errors, a contrast scan of 2,890 rendered text elements found no failures in either theme, and an automated accessibility scan was clean on every screen and the Design notes dialog. The coordinator has not independently re-run these checks.

## Departures needing approval (Design notes section C, verbatim)

1. Title-bar finder and command palette. The finder moves to the center of a 42px title bar and opens a palette (Ctrl+K) that searches work in the current Show scope, plus current requests, packs, and commands. With a record selected you can search without pressing Clear first; opening another record replaces the selection.
2. Record tabs. Overview and each opened record appear as tabs; the active record tab is the Working on record, and closing it clears the selection the way Clear does. Needs you, New idea, Settings, and Review appear as a tab while open.
3. Breadcrumbs. A 36px crumb row names the page, the record's status group, and chips for Read only and the lane.
4. Sidebar. A 252px sidebar changes with the destination: workspace views (Open, Closed, All), status facets, and the open work list; request classes and receipts; Settings sections. It is toggled from the title bar and becomes an overlay below 1080px. It replaces today's expandable labeled rail.
5. Rail. The rail keeps its icons and order but loses its expand control, and Needs you shows a count badge of current requests.
6. Right panel with tabs. A 300px panel docks at 1080px and wider and moves below the page when narrower. It holds the Overview record summary; Now's Details, Activity, Requests, and task detail; the request identity in Needs you; pack and source details in Settings; and Review's Comments and geometry, which today is an overlay drawer.
7. Status bar. A 26px bar shows today's footer facts (last complete read, source freshness, connection, coverage) plus the workspace name, the lane, open and closed counts, and the current request count.
8. Overview interaction. The number gets its own column; the toolbar adds a status filter and Clear; one click selects a row and shows it in the right panel, and Enter or a double-click opens it in Now (today one click opens Now). Overview no longer narrows to the selected record; that record keeps its tab and its row stays highlighted.
9. Now layout. Phases show as a step timeline; a draft's intent moves into the page; activity and task detail move into right-panel tabs.
10. Needs you layout. Requests show as a queue of cards with their controls inline, instead of a list that opens one request at a time.
11. Settings layout. Pack sources becomes its own sidebar section (today a Packs view); pack rows show the description, provides counts, use cases, source, and their operation buttons (today only the details pane has them); use cases are chips instead of a dropdown; Pack sources, Accounts, Appearance, and About stack on one page.
12. New labels the layout needs. Views, Status, Open work, Workspace, Record, Details, Activity, Requests, Request, Response status, empty-panel text, the Overview row hint, and the right-panel footers.

## Fluent UI v9 mapping (summary)

- Brand: BrandVariants ramp around `#b11f4b` (brand 80 in light). In dark, `colorBrandForeground1` and the compound brand background map to `#fd8ea1` with `#1a1a1a` text. Themes from `createLightTheme` / `createDarkTheme` with overrides.
- Neutrals: `colorNeutralBackground1` = surface, `Background3` = soft surface; elevated and page colors need custom tokens. `colorNeutralForeground1/3/4` = text/muted/soft. `colorNeutralStroke2` = `#dedede`; control strokes raised to reach 3:1.
- Type and shape: `fontFamilyBase` and `fontFamilyMonospace` use the Zoob stacks; `fontSizeBase300` = 13px; radii Medium 6, Large 8, XLarge 10-12.
- Components: TabList (vertical rail, record tabs, right-panel tabs), Breadcrumb, NavDrawer or Tree (sidebar), InlineDrawer (docked right panel), OverlayDrawer (narrow sidebar), Toolbar (title bar); DataGrid and List, ProgressBar, Badge with dots, CounterBadge, Tag and InteractionTag, Card with a 4px left edge via `makeStyles`, MessageBar; SearchBox, Field, Textarea, Dropdown, RadioGroup, Checkbox, Switch, Dialog (palette and previews), Menu, Popover, Toolbar with ToolbarToggleButton (annotation tools), Toast, Tooltip.

## Contrast (builder-measured, lowest ratio across surfaces)

| Text | Theme | Value | Lowest | Notes |
|---|---|---|---|---|
| Muted | Light | `#5c5c5c` | 5.39:1 (selected-row tint) | surface 6.69 |
| Soft | Light | `#6f6f6f` | 4.61:1 (soft `#f5f5f5`) | kept off tinted rows, where it falls to 4.05-4.40 |
| Muted | Dark | `#aaaaaa` (raised from Zoob `#919191`) | 4.51:1 (selected-row tint) | surface 6.26 |
| Soft | Dark | `#b0b0b0` | 6.26:1 | |

Zoob's own dark muted `#919191` measures 4.05 on elevated, 4.31 on soft, 3.33 on the selected-row tint. Zoob's link blue `#0078d4` is 4.13:1 on the warm page, so links use the accent.

## Where the builder followed today's Canvas instead of the brief

- Installed packs: the install profile records 11, not 12. Each shows source "Unlisted - Local folder" (profile points at another checkout).
- Pack buttons read "Install", "Remove", "Refresh pack"; the palette command reads "Clear work selection".
- About on a development install shows "Release checks don't apply to development installs."; no Check for updates button; version "Development (main), based on v2.0.0".
- Pack sources: Remove only exists for user-added sources; none exist, so only "Add source" shows.
- Save as idea: only offered on session-scoped requests (Getting started), not on every card.
- "Browsing" keeps today's meaning (a record is selected while you look at a request about another scope). With nothing selected the finder placeholder is "Number, title, slug, or path".
- Palette results follow the Show scope (Open by default).

## Known gaps

- Illustrative content: task states on screen 4, the requests and receipt on screen 5, Review on screen 7 (assumes 089 defined), the no-requests session on screen 6.
- Now has data only for 089 and 097; other records open with a mock note.
- Refresh, pack operations, Add source, Sign in, document readers, and Request import show a labeled mock note instead of their real dialogs.
- Project agent and skill rows in the Installed view are not modeled.
- Ctrl/Cmd+K may already be taken by the GitHub app; needs checking inside the host.
- Follow GitHub app theme mode is not previewed.

## Defects the builder found in today's Canvas data

1. Now's activity text breaks sentences: task keys become "task" and checkbox glyphs are dropped ("all 3 tasks are .", "task settled to by autonomous Work"). The mock shows the text exactly as the projection returns it.
2. Open-question count for 089 is 2, but the ledger has 3 blank answers: the counter only counts lines ending in "?", and question 2 ends with "approval.".
3. Request owner labels cannot contain spaces, so "Spec Lead" shows as `dude-spec-lead`.
