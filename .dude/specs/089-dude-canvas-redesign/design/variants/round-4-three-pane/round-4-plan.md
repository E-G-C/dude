# Round 4: Dude Canvas as a three-pane workspace (plan r1, for critique)

Status: brainstorm-stage exploration for idea 089 (`.dude/ideas/089-dude-canvas-redesign.md`). Nothing is approved. Round 3 (`files/dude-canvas-fresh/`) stays preserved for comparison.

## 1. What the user said (2026-12-09T04:11:21Z, verbatim)

> Overall round 3 is step forward, here are some observations.
>
> - I prefer  three rails style , I'm providing with the code and screenshot of a mockup resembling the github app that is of my like  use it for inspiration.
> - see this code under `/Users/eg/work/myGHCapp` and screenshot as an example
> - also I prefer the visual style shown in that mockup I'm providing  is of my preference
> -  the use of the  colors, as shown in  round 3 are also good,  I like it
> - avoide typical vibe code styles ( do some research on visual vibe coded patterns
> - For the workbench , epics, features,Tasks see this mockup on as inspiration, as we're looking to redesign it as well mockup `/Users/eg/Downloads/proto/dude-workbench-prototype-v2.html`

Coordinator reading:

| Signal | Reading |
|---|---|
| Round 3 | Kept: the direction moved forward. |
| Layout | Use GHCapp's three-pane shell: left host, center, right host. |
| Visual style | Use GHCapp's look: system type, 14px, thin dividers, tinted sidebar, flat rows, 28px controls, 35px rows, 54px headers, quiet icons. |
| Colors | Keep round 3's jade on cool stone palette, the Dude theme, and the theme system. |
| Generated look | Remove the "vibe-coded" tells. |
| Work | Redesign the Work area as a Workbench (epics, features, tasks) inspired by the user's own `dude-workbench-prototype-v2.html`. |

References, copied into `files/dude-canvas-r4/ref/`:
- `ghcapp-user-screenshot.png`, the user's screenshot.
- `ghcapp-1440.png` and `ghcapp-1000.png`: renders of the GHCapp build. The 1000px render shows its drawer mode, with both side panels hidden.
- `dude-workbench-prototype-v2.html`, with renders `workbench-v2-light-1440.png` and `workbench-v2-light-600.png`. The renders came out dark because the device prefers dark.
- GHCapp source: `/Users/eg/work/myGHCapp` (`README.md`, `src/styles/tokens.css`, `src/shell/shell.css`, `src/shell/Shell.tsx`, `src/shell/DockHost.tsx`, `src/demo/demo.css`, `src/demo/apps/Conversations.tsx`, `src/demo/CenterDemo.tsx`).

## 2. What stays from round 3

- Product purpose:
  - Canvas is the task-specific action layer over the Dude session.
  - Labelled actions show their exact command, and sending them is a proposed capability.
  - Copy command, with honest failure handling, is today's bridge.
- All honesty rules:
  - Recorded facts only, with dates only where a log line records them.
  - Never claim live activity, shipping, verification, review verdicts, assignments, or request absence.
  - Illustrative content is labelled across navigation.
- The real-data snapshot and the busy-day fixture.
- Today's capture, request, and review semantics: Brainstorm / Save for later / Cancel; Sent is not Accepted, and Accepted is not Applied; one response at a time; approval is separate from annotations; disabled controls give their reason.
- The appearance model: forced colors first; Colors and fonts from (Dude theme or GitHub app); Theme (Dude, Strata, or Clearline); Mode; Text size; Density.
- Lifecycle numbers mean capture order only.
- Accessibility: WCAG 2.2 AA in every theme and mode, 24px targets, 280x450 reflow, no character-key shortcuts, reduced motion.

## 3. What changes

### 3.1 Shell: three panes with GHCapp mechanics

```text
┌ Navigator (left host) ┬ Center ──────────────────────────┬ Inspector (right host) ┐
│ workspace, nav, groups │ header: title · badge · views    │ tabs · maximize · hide │
│ footer: status, gear   │ body: the destination            │ body: selection        │
└────────────────────────┴──────────────────────────────────┴────────────────────────┘
```

- **Dividers.** One-pixel dividers. Each is resizable with the pointer or the keyboard (focus the divider, then Left or Right; Home or End jump to the limits; Enter hides that panel). The divider highlights in the focus color on hover, drag, or focus.
- **Hiding.** A hidden panel and its divider take no width. The center header keeps buttons to reopen each panel: leading for the Navigator, trailing for the Inspector.
- **Maximize.** Maximize gives the Inspector the center's space and leaves the Navigator as it was. Restore brings back the normal widths. Review uses this.
- **Layout options.** A Layout options menu in the center header has Reset layout.
- **Widths.** Navigator default 240px, minimum 220. Inspector default 400, minimum 340. Center minimum 480. The panes shrink for display without losing their preferred widths.
- **Breakpoints**, measured on the Canvas container, not the window:
  - **1080px and wider:** all three panes are docked. This is GHCapp's threshold.
  - **720-1079px:** the Navigator and center are docked, and the Inspector opens as a modal drawer from the right. This adapts GHCapp's rule, which makes both panes drawers below 1080. Dude lives in a side panel whose typical width is 600-900px, so this keeps navigation visible there. It is listed as a departure from the reference.
  - **Below 720px:** the center only. Both panes open as modal drawers, one at a time.
- **Drawers.** Escape, the backdrop, or Close dismisses a drawer and returns focus to the control that opened it. Tab stays inside the drawer.
- **Persistence.** The mock keeps widths and open state for the session. The product would persist them as a new Canvas preference key; `/api/canvas-preferences` exists.

### 3.2 Navigator (left host)

The Navigator follows GHCapp's Conversations sidebar: 35px rows, icon + label + muted trailing detail, sentence-case muted group headers, chevrons that show on hover or when collapsed, and group actions on the right.

- **Header (54px).** A hide-navigation icon button, then the workspace name `dude` (a repository-name new read; the tooltip shows the path), then Back, Forward (Canvas navigation history), and Find (filters the Navigator's lists).
- **Primary rows:**
  - **New idea:** opens the New idea composer in the center (today's destination).
  - **Workbench:** home. Trailing detail "11 open".
  - **Needs you:**
    - **Busy-day fixture:** the trailing count badge. The icon uses the needs-input color only when a request exists.
    - **Real data:** the request feed isn't in the snapshot, so the row shows no count and the tooltip says "Requests can't be confirmed".
  - **Team:** trailing "19".
  - **Knowledge:** trailing "69" (memory entries).
- **Groups**, each collapsible:
  - **In progress:** recorded in-progress or blocked items, each with its state icon.
    - **Real data:** the group reads "Nothing in progress".
    - **Busy-day fixture:** 097 ◐ and 094 ⊘, each labelled "recorded".
  - **Captured:** the 11 captured items. Each row shows the title, with the mono number as trailing detail. The group action "+" opens New idea.
  - **Epics:**
    - **Real data:** "No epics yet". The tooltip explains that an epic is a feature that declares prerequisites with `depends-on:`, and that this repository declares none.
    - **Workbench sample:** lists the sample epic.
- **Footer (52px).** Connection status ("Connected · read Dec 6, 9:09 PM") and the Settings gear.

### 3.3 Center destinations

The center header follows GHCapp: 54px, 15px semibold title, an optional outlined pill badge, a spacer, actions, and the Inspector toggle.

1. **Workbench** (home), inspired by workbench v2. Section 4 describes it.
2. **Needs you:** the request list, grouped Blocking and Advisory. Each row shows the class icon, the prompt (two lines), and meta (item number and title · owner · phase). Selecting a row opens the response in the Inspector.
3. **Team:** a segmented control (Specialists 19 | Skills 38 | Packs 20). Rows show the name, a one-line description, and the source as muted trailing detail. Dude is first, as coordinator. "The roster shows who is available, not who is assigned." Selecting a row opens details in the Inspector, where pack actions live.
4. **Knowledge:** Guardrails 18, Decisions 20, Lessons 20, Context 11. Rows show the first sentence. The Inspector shows the full entry, plus "Ask Dude to change this" (proposed, with the exact `@dude remember:` command and Copy).
5. **New idea:** a GHCapp-style composer in the center: one text area with Brainstorm with Dude (primary), Save for later, and Cancel. The draft is kept across navigation. Disabled reasons are linked to the buttons.
6. **Settings:** section tabs (Appearance, Pack sources, Accounts, About and updates). Appearance uses compact radio rows with small live previews instead of large cards.

### 3.4 Inspector (right host)

GHCapp's right-host header: tabs, a spacer, Maximize, and Hide. Its content follows the selection:

- **Nothing selected:** an "Activity" tab with recent recorded activity across the workspace: the latest parsed coordinator-log events, each with item number, kind, and date. Data: `dude-data/recent-activity.json`. Dude appears through what it recorded.
- **Work item:** tabs Details | Activity | Package.
  - **Details:**
    - Identity: the level label (Epic, Feature, or Task), the number, the title (18px semibold), quiet classification words, the stage as glyph plus word, and the lane.
    - **Next:** one plain sentence, the primary labelled action, and the exact command in monospace with Copy. Send is marked Proposed.
    - **Package progress:** Idea → Spec package → Work → Completed, using workbench v2's stage names, with recorded dates only where a log line records them.
    - Tasks summary by phase.
    - Waiting for you, and Blockers.
    - **Completion evidence** (workbench v2):
      - Real: quotes from the coordinator log's `work close` and `close` events, labelled "Recorded by Dude on <date>". They are never shown as structured verdicts.
      - Workbench sample: structured evidence rows (kind · what · result · recorded by · date).
    - **Files** (workbench v2 "Stored as"): the idea, spec, and tasks paths.
  - **Activity:** the item's coordinator-log events as GHCapp activity rows: event icon, short label, and muted detail with the date. Each expands to the full text.
  - **Package:** the spec and plan excerpt (a new read) and the task list.
- **Request:** tabs Response | About. Response uses the class components from round 3 with Send and Defer.
- **Team or Knowledge entry:** Details.
- **Review:** a Review tab that opens maximized: the artifact, the toolbar, then Comments and geometry. Restore returns to the normal layout.

## 4. The Workbench (from `dude-workbench-prototype-v2.html`)

### 4.1 Views

The center header has a view switch: Backlog | Board | Triage. A mock-strip control chooses the Workbench data: **This repository** (real) or **Sample: Improve sign-in reliability** (the seed from workbench v2, labelled as a sample).

- **Backlog** is a hierarchy list made of rows, not cards. Columns adapt to the center width.
  - **This repository:**
    - Sections: Open, by stage (only stages with items: Captured 11 today), then Completed 87 and Closed 6, collapsed.
    - Row: a disclosure control, the mono number, the title (it may wrap to two lines), quiet classification words, Status (glyph + stage word), and Tasks ("3 of 3 tasks"; a thin bar only while incomplete). At 900px and wider, a Last recorded date is added.
    - Expanding a feature shows its phases, then its tasks (task key, state glyph and word, title), from `dude-data/tasks-by-feature.json`.
  - **Sample:** Epic → Feature → Task or Bug.
    - Columns: Status, Owner, Priority, Severity (bugs only), and Progress or Evidence.
    - A feature shows its Dude package link, for example "001-token-refresh · Work".
    - Owner, Priority, and Severity are workbench v2 proposals, flagged once in the column header ("Proposed by workbench v2"), not on every cell.
- **Board.** Columns Open, In progress, Blocked, Done, each a list of compact rows separated by dividers. There are no floating shadowed cards.
  - **This repository:** the board shows tasks of open features only. Today none are recorded, so it shows an honest empty state ("No open tasks are recorded. All 443 recorded tasks are done.").
  - **Narrow widths:** when four columns don't fit (each at least 220px), the board stacks into sections and offers Maximize.
- **Triage** shows untriaged bugs.
  - **Sample:** the two untriaged sample bugs.
  - **This repository:** an honest empty state. Dude doesn't keep separate bug records today. Bugs arrive as work items (Fix classification) or as bounded fixes, and a triage queue is a workbench v2 proposal.

### 4.2 Authority conflicts to surface, not to resolve in the mock

Workbench v2 lets people change tracked work directly: status, owner, priority, severity, adding tasks and features, filing bugs, and accepting or declining triage. Only Done is reserved for Dude, after fresh evidence. Today Dude's rules give the coordinator sole authority over execution-lane and tracked state (shared rule 1). 067's correction also says people are never asked what kind of work they describe; a "File a bug" form asks that implicitly.

The mock shows these values read-only. The editing controls are marked Proposed and disabled, with the reason: "Today only Dude changes tracked work; workbench v2 proposes letting you edit this." The design notes list the conflicts as open questions for 089.

### 4.3 Rules carried from workbench v2 (they match Dude)

- Epic and feature status are rolled up from tasks and never stored. This is 067's shared stage rule.
- Only Dude marks work done, after recording fresh evidence.
- The UI shows the command to give Dude and never writes Dude's files.

## 5. Visual language: GHCapp's idiom with round 3's jade

- **Type.** GHCapp's system stack (`"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`); monospace `"Cascadia Mono", "Cascadia Code", Consolas, ui-monospace, "SFMono-Regular", monospace`.
  - Sizes: 14px base; 13px secondary and meta; 12px tiny meta.
  - Titles: 15px semibold for the center title; 18px semibold for the Inspector title.
  - Line height: 1.6 for prose, 1.35 for UI.
  - Tabular figures for numbers.
- **Density.** 28px controls, 35px rows, 54px headers, spacing 4/8/12/16/22/32. Radius 6 for controls and rows, 8 for menus, inputs, and segmented controls, 14 for the composer and dialogs. Outlined pill badges only.
- **Surfaces.**
  - The Navigator has a subtle tint, the center and Inspector are near-white, and the panes are separated by dividers, not shadows. Shadows appear only on menus, popovers, and drawers.
  - Selection is a tinted fill with no colored bar. Hover is a lighter fill.
- **Color (Dude theme).** Round 3's jade on cool stone, re-mapped to GHCapp's roles:
  - Text: deep green-ink primary text and tinted secondary and tertiary text.
  - Accent: jade, only on the primary button, links, focus, and the active view or tab indicator where GHCapp uses one.
  - Status colors only on small glyphs paired with words.
  - **GitHub app theme:** this should look like GHCapp, because GHCapp's tokens are the observed 085 light values.
  - **Strata and Clearline:** they keep their signatures within this shell.
- **Icons.** 16px line icons in the icon color, on nav rows, activity rows, and status glyphs only. Not on every button.
- **Motion.** A 120ms chevron rotation and a 150ms drawer slide, both off under reduced motion.

## 6. Avoid the vibe-coded look

*(Added from the cited research when it returns; see section 6 of plan r2.)*

Before research, these round-3 patterns are already scheduled for removal:
- the grid of shadowed work cards
- colored monogram avatar circles
- pills and chips on most rows
- dashed "Proposed" and "Example" chips on every component
- the progress ring
- the four-dot mini journey
- the colored top border on the Next move card

## 7. Screens (`?screen=`)

1. Workbench · Backlog, this repository, nothing selected (the Inspector shows workspace activity)
2. Workbench · Backlog, 097 selected → Inspector Details (completion evidence from the log)
3. Workbench · Backlog, sample, a task selected → structured evidence; owner, priority, and severity proposed
4. Workbench · Board (sample; `&data=repo` shows the honest empty state) and `&view=triage`
5. 089 selected → Next "Define it" with the proposed-send sheet and Copy fallback; `&tab=activity`
6. Needs you (busy day) → Inspector Response
7. Review (Inspector maximized)
8. Team → Inspector details (packs with actions)
9. Knowledge → Inspector entry
10. New idea (center composer)
11. Settings › Appearance
12. Theme comparison (mock-only)

Widths: 1440, 1080, 900, 760, 600, 420, 360, and 280x450 DPR 2. States: the round-3 set.

The mock strip contains:
- Screen
- Workbench data
- Data (Real or Busy day)
- Colors from, Theme, Mode, Text, Density
- Width
- Host frame
- State
- Proposed markers
- Links to rounds 1-3

## 8. Verification

Run the round-3 suite in full, plus:
- Pane mechanics: keyboard and pointer resize; Hide and reopen; Maximize and Restore; drawers at each breakpoint with focus return; Reset layout.
- Workbench: expand and collapse by keyboard; reaching all 104 items and the tasks of each feature; Board and Triage empty states.
- Automated anti-vibe checks, written from section 6's testable rules (for example: no gradient backgrounds, an allowed set of radii, no text-transform uppercase in the Dude theme, one accent hue per screen, no emoji in UI text, no box-shadow on rows).

## 9. Deferred

- Universal search: Find only filters the Navigator.
- Symmetric app hosts, meaning any app on either side, which is GHCapp's model.
- The F6 pane-cycling shortcut.
- Editing Workbench fields.
- A2A, lint, the routing map (087), and editing memory or agents.

## 10. Expected departures needing approval

Rounds 3 and 4 differ from the approved 052/062 baseline and from round 3 itself:
- the three-pane shell replaces round 3's tabs (closer to 052's three columns, now with GHCapp mechanics)
- the 720-1079px two-pane adaptation
- Workbench replaces Work, with Backlog, Board, and Triage
- the Inspector replaces the item page
- Knowledge becomes its own destination
- workspace activity appears in the empty Inspector
- the workbench v2 proposals: owner, priority, severity, triage, and file a bug
