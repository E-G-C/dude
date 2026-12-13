# Round 4: Dude Canvas as a three-pane workspace (plan r2, builder brief basis)

r2 applies the Rubber Duck critique (`plan-critique-rubber-duck.md`) and the cited research (`research-vibe-coded-ui.md`) to r1 (`round-4-plan.md`). The coordinator accepted all findings after checking three facts:
- 094's spec forbids automatic Epic classification.
- 067's current spec holds the stage rule (FR-019 to FR-022).
- GHCapp maximizes only docked hosts (`src/shell/layout.ts`).

User decisions still open are offered as mock-only comparisons, not settled (section 10).

## 1. User input (2026-12-09T04:11:21Z, verbatim)

> Overall round 3 is step forward, here are some observations.
>
> - I prefer  three rails style , I'm providing with the code and screenshot of a mockup resembling the github app that is of my like  use it for inspiration.
> - see this code under `/Users/eg/work/myGHCapp` and screenshot as an example
> - also I prefer the visual style shown in that mockup I'm providing  is of my preference
> -  the use of the  colors, as shown in  round 3 are also good,  I like it
> - avoide typical vibe code styles ( do some research on visual vibe coded patterns
> - For the workbench , epics, features,Tasks see this mockup on as inspiration, as we're looking to redesign it as well mockup `/Users/eg/Downloads/proto/dude-workbench-prototype-v2.html`

References are in `ref/` and in `/Users/eg/work/myGHCapp`; see r1 section 1.

## 2. Kept from round 3 (unchanged)

- Canvas is the action layer over the Dude session. Labelled actions show their exact command. Sending is **Proposed**. Copy is today's bridge and handles failure honestly: it announces "Copied" only after success, and otherwise shows selectable text.
- Honesty:
  - Recorded facts only.
  - No live activity, shipping, verification, verdict, assignment, or request-absence claims.
  - Illustrative and proposal content stays labelled in every pane, drawer, and maximized view.
- Today's semantics for capture, requests, Review, and packs.
- The appearance model: forced colors first; Colors and fonts from (Dude theme or GitHub app); Theme (Dude, Strata, or Clearline); Mode; Text size; Density.
- Lifecycle numbers mean capture order only and are **not unique**: the snapshot holds three 089 records. Key every record by its exact `ideaPath`.
- Accessibility: WCAG 2.2 AA in every theme and mode, 24px targets, 280x450 reflow, no character-key shortcuts, reduced motion.

## 3. Shell: GHCapp's three panes

Follow GHCapp (`/Users/eg/work/myGHCapp`, `README.md` "Layout behavior", `src/shell/layout.ts`, `shell.css`) for roles, look, and mechanics. Recreating its interchangeable app hosts is unnecessary.

```text
Navigator (left) │ Work surface (center) │ Inspector (right)
```

- **Docked (Canvas container at least 1080px).** Navigator default 240px (minimum 220), center minimum 480, Inspector default 400 (minimum 340). Panes scroll independently.
  - **Dividers:** 1px dividers with an invisible hit area at least 8px wide, using `role="separator"` and `aria-orientation="vertical"`. Each has an accessible name ("Resize navigation", "Resize details") and `aria-valuenow`, `aria-valuemin`, and `aria-valuemax`.
  - **Keyboard on a focused divider:** Left and Right resize, Home and End jump to the limits, and Enter hides that pane.
  - **No-drag alternative (WCAG 2.5.7):** the Layout options menu offers widths Narrow / Default / Wide for each pane, plus Reset layout.
  - **Hiding:** a hidden pane and its divider take no width. The center header always has buttons to reopen both panes; they are icon buttons with names and tooltips.
- **Compact (under 1080px), the GHCapp baseline.** Both side panes become modal drawers, one at a time, over the center.
  - Each drawer is clamped to `min(preferred width, container - 40px)`. Docked minimums do not apply inside drawers.
  - Escape, the backdrop, or Close dismisses the drawer and returns focus to the control that opened it. Tab stays inside the drawer.
  - **Alternative, mock-only:** a mock-strip control, **Compact layout: GHCapp drawers (default) | Keep navigation docked (alternative)**. The alternative keeps the Navigator docked from 720 to 1079px and leaves the Inspector as a drawer. The user can compare both at 760 and 900 with identical content. This is open question Q-A.
- **Review focus.** This is not docked maximize. Review is a full-Canvas focus mode at every width:
  - It temporarily hides the Navigator and work surface.
  - It keeps the request, revision, annotations, draft, and return location.
  - A visible "Back to request" button and Escape return to where Review was opened. Focus goes back to the "Open review" control.
- **Layout state** (widths, open panes, selection, drafts, filters, expansion, scroll) is kept in memory only. Product persistence and Back/Forward history are deferred.
- **Responsiveness inside panes** uses container queries on each pane's own width, not the Canvas width.

## 4. Navigator (left)

Follow GHCapp's Conversations sidebar idiom:
- 35px rows with an icon, label, and muted trailing detail.
- Sentence-case muted group headers.
- Chevrons that appear on hover **and on keyboard focus** and when a group is collapsed.
- Group actions on the right.
- A subtle tinted surface.

**Header (54px):**
- Hide-navigation button, then the workspace name `dude` (a new read; the tooltip shows the path).
- No Find here. The Workbench filter finds work (section 5).

**Primary rows:**
1. New idea: opens the center composer, today's destination.
2. Workbench: trailing detail "11 open".
3. Needs you:
   - **Busy day:** a count badge with an accessible name such as "6 requests: 4 blocking, 2 advisory".
   - **Repository today:** visible trailing text "Can't confirm", never only a tooltip.
4. Team: trailing "19". Team holds Specialists, Skills, Packs, and Memory this round; Knowledge is not a destination.

**Shortcut groups** are collapsible, and groups with nothing in them are omitted:
- **Waiting for you:** busy day only. Items with an exact-item current request.
- **In progress:** busy day only. 097 and 094 (094 marked Blocked), each with a recorded-state glyph.
- **Captured:** the 11 items. Each row shows the title, with the number as trailing detail in UI font and tabular figures. Group action: "+".
- **Depends on:** only when targets declare `depends-on:`. This repository declares none, so the group is omitted.

These rows are shortcuts that select the item. The Workbench remains the complete list.

**Footer (52px):**
- Connection status, the snapshot scope ("Records read Dec 6, 9:09 PM"), and the Settings gear.
- Where a pane shows data from a later read, it says so in place. Tasks and activity were read Dec 9.

## 5. Workbench (center)

The center header follows GHCapp: 54px, a 15px semibold title, at most one outlined pill badge, a view switch, the Layout options menu, and the pane toggles.

**One filter across all 104 records**, matching number, title, or slug.
- Matches inside collapsed groups reveal their group and show "Showing N matches".
- Filter, expansion, scroll, and focus are kept on return from the Inspector or Review.

**Two models, kept apart.** One mock-strip **Scenario** selector replaces r1's separate controls:
- **Repository today** (real)
- **Busy day** (illustrative overlay on real data)
- **Workbench v2 proposal** (the sample project and model from the user's prototype)

### 5.1 Repository today and Busy day: Dude's real model

- **Hierarchy.** Feature-level work items contain phases, which contain tasks; tasks really belong to a package's `tasks.md`.
  - A feature-level item is a captured idea or a defined package. Level words never come from lifecycle (067). Stage says how far it got.
  - **Depends on** is a relationship, not parentage. A prerequisite can serve several targets. Completing a prerequisite never completes a target. Each target keeps its own tasks, stage, and completion condition (094).
  - With no declared dependencies, no relationship UI appears.
- **Stage.** Use 067's rule from `.dude/specs/067-work-type-presentation/spec.md` FR-019 to FR-022: Captured, Defined, In progress, Blocked, Completed, Closed. Open or ready tasks alone never mean In progress. Completed and Closed claim no verification, review, or release.
- **Backlog.** Rows, not cards.
  - **Sections:** Open, grouped by stage, showing only non-empty stages. Completed 87 and Closed 6 are collapsed sections with counts.
  - **Row:** a disclosure control; the number (UI font, tabular); the title (wraps; row height follows content, minimum 36px); quiet classification words where recorded; stage glyph and word; tasks ("3 of 3 tasks", with a thin bar only while incomplete); at 900px pane width and wider, "Last recorded <date>" from milestones `lastEvent`.
  - **Expanded:** phases, then tasks with the durable key in mono, a state glyph and word, and the title, from `dude-data/tasks-by-feature.json`.
  - **Keyboard:** a tree grid with roving focus. Up and Down move. Right and Left expand and collapse. Home and End jump. Enter opens the Inspector, focusing its heading. Arrows never open modals. Dismissal returns focus to the originating row, or to the Workbench heading if that row is gone.
- **Board.** An explicit scope selector: "Open work" (default) or "Selected item".
  - In Repository today, Open work is honestly empty: "No unfinished tasks are recorded. All 443 recorded tasks are done." It offers "Show a completed item's tasks", which switches the scope to the selected item.
  - Columns are Open, In progress, Blocked, Done: compact rows in plain columns separated by dividers.
  - When four columns of at least 200px don't fit the pane, the columns stack into sections. There is no Maximize.
- **Triage.** No real triage queue exists. The view shows one sentence: Dude has no separate bug records today; bugs arrive as work items (often recorded as Fix) or as bounded fixes, and a triage queue is part of the Workbench v2 proposal. It links to that scenario.

### 5.2 Workbench v2 proposal (sample)

Render the prototype's seed (`ref/dude-workbench-prototype-v2.html`, `seed()`): epic `bd-7qk2` with features, tasks, and bugs; owners; priority; severity; triage; evidence.

- **Label the model, not just the data.** The center header badge reads "Workbench v2 proposal". The Inspector repeats a one-line qualifier.
- **Rollup.** v2's rollup: Done when all accepted work is done; In progress when any work is done or doing; otherwise Open. Blocked is not rolled up. State that this differs from Dude's 067 rule.
- **Values are read-only.** Editing (status, owner, priority, severity, add item, accept or decline triage, link bug) appears as disabled controls with the reason: "Proposed by Workbench v2. Today only Dude changes tracked work." There is no fake save.
- **File a bug** may open today's plain New idea capture, prefilled with nothing. It must not assign a classification or create a bug record. The Triage checklist and its consequences appear in this scenario only.
- Keep the prototype's good parts: "Where this item appears", parent navigation, structured evidence (kind · what · result · recorded by · date), and "Stored as".

## 6. Inspector (right)

Use GHCapp's right-host header: tabs, a spacer, and Hide. Keep at most 5 sections per tab and at most 3 visible actions.

### Work item

Tabs: **Details | Activity | Package**.

**Details:**
1. **Identity and description.**
   - The level word, then the number and title (16px semibold), quiet classification words, the stage glyph and word, and the lane.
   - Then **What you asked for**: the captured description from `## Idea` (an excerpt with "Show more").
   - For a task: its durable key, plus the parent feature as a link.
2. **Next.** One plain sentence, one primary labelled action, the exact command in a quiet monospace field (no `>_`, `$`, or prompt glyph), Copy, and a Proposed marker on Send.
3. **Situation.**
   - Stage journey (Captured → Defined → In progress → Completed; Blocked marks the current step; Closed is used for resolved items).
   - Dates come only from `dude-data/milestones.json` fields `captured`, `defined`, `firstWork`, `lastTaskSettled`, and `featureClosed`, labelled "recorded". Never use `lastEvent` as a completion date.
   - Tasks by phase, Waiting for you, Blockers, Depends on.
   - **Where this item appears:** Backlog section, Board column, Needs you. Each is a link that selects the item there.
4. **Recorded completion notes** (completed items only).
   - Excerpts from `work close` and feature `close` events: event kind, date, "excerpt", and "Recorded by Dude".
   - Full text where `dude-data/item-events-full.json` has it. Otherwise: "Full text is in .dude/ideas/<file>".
   - Never shown as structured verdicts. Structured evidence appears only in the v2 proposal.
5. **Stored as** (a disclosure). Each field with its owner and file:
   - Title: idea frontmatter.
   - Description: `## Idea`, written by you.
   - Stage: derived from task states in `tasks.md`; only Dude changes them.
   - Classification: written by Dude.
   - Paths.

**Activity:** this item's events as GHCapp activity rows: event icon, plain label, muted "recorded <date>". Each row expands to full text where available.

**Package:** a spec and plan excerpt (a new read) and the task list.

### Other selections

- **Request.** Tabs: Response | About.
  - Response is the class component from round 3: one form, drafts per request, Send and Defer.
  - The request's own item identity and owner sit directly above the response.
  - Request coverage stays visible here.
- **Team entry.** Details. Pack actions are the existing ones.
- **Nothing selected (docked only).** Workspace "Recent activity" from `dude-data/recent-activity.json`.
  - Scope label: "Latest recorded events across all items · first sentence of each · read Dec 9".
  - When an Inspector drawer opens, its own content replaces this.

## 7. Other center destinations

- **Needs you:** the list grouped Blocking / Advisory. Each row: class icon, prompt (2 lines), item number and title · owner · phase. Selecting a row opens the Response in the Inspector. Busy-day data is illustrative.
  - **Repository today:** "Requests can't be confirmed" is shown in place, as the round-3 meaning.
  - Opening a Design review leads to "Open review", which starts Review focus.
- **Team:** a segmented control: Specialists 19 | Skills 38 | Packs 20 | Memory 69.
  - Rows show the name, a one-line description, and the source as muted trailing text. No avatar circles and no singleton group headings.
  - The coordinator row comes first with "Coordinator" as its trailing text.
  - Memory entries are read-only, with "Ask Dude to change this" (Proposed, plus the exact `@dude remember:` command and Copy).
  - The Inspector shows details.
- **New idea:** a GHCapp composer-style box in the center. Buttons: Brainstorm with Dude (primary), Save for later, Cancel. The draft persists across navigation. Disabled reasons are linked to the buttons.
- **Settings:** section tabs Appearance | Pack sources | Accounts | About and updates. Appearance uses radio rows with small live previews (rows, not big cards).

## 8. Visual language

GHCapp's idiom is the source of truth for look and density (the user's stated preference). Round 3's jade supplies the Dude theme's color. Where the research disagrees with GHCapp, GHCapp wins:
- GHCapp's 35px navigation rows and 6/8/14 radii stand, not the research's 28px rows and 3/6/12 radii.
- Each such choice is listed as "user preference".

- **Type.**
  - GHCapp's system stack: `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`.
  - Mono stack: `"Cascadia Mono", "Cascadia Code", Consolas, ui-monospace, "SFMono-Regular", monospace`. Mono only for commands, paths, task keys, and hashes.
  - Sizes: 14px base, 13px secondary, 12px meta, nothing under 12. The center title is 15px semibold and the Inspector title 16px semibold. No other size jumps.
  - Weights 400/500/600; at most three text tones; sentence case; no letter-spacing; no uppercase in the Dude theme (Strata may keep its signature labels inside its own theme).
  - Tabular figures for every count and number.
- **Density and shape.**
  - Controls 28px, navigation rows 35px, headers 54px, spacing 4/8/12/16/22/32.
  - Radius 6 for controls and rows, 8 for menus, inputs, and segmented controls, 14 for the composer and dialogs. Outlined pills only for counters and the single header badge.
  - A nested radius equals the inner radius plus the padding.
- **Containers.**
  - At most two levels: pane, then rows or sections. No card inside a card. Lists are rows.
  - Inspector sections are separated by dividers and spacing, not individually rounded tiles.
  - Content fits its pane with 12-22px padding. No centered, max-width islands; only long prose (spec excerpt) gets a left-aligned 72ch measure.
- **Elevation.** Only floating layers (menus, popovers, drawers, dialogs) cast shadows, at most two levels. No shadows on rows or panes, and no hover lift or scale.
- **Color, Dude theme.** Round 3's jade on cool stone, mapped onto GHCapp's roles:
  - Tinted Navigator surface; near-white panes; deep green-ink primary text; tinted secondary text (a token, never opacity).
  - **Accent jade** is used only for the single primary action per view, selection, the focus ring, links, and progress. At most one filled accent button per view, and accent covering under 5% of pane pixels.
  - **Status:** Waiting for you uses attention (amber) and Blocked uses danger (red), each as a small glyph plus a word, never a row fill. **Done is calm:** a check glyph in the secondary text tone, not green. This avoids two greens with two meanings, since jade and success green are too close (Apple HIG).
  - **Dark mode:** avoid near-black with bright jade, the cluster the research flags ([1:40]). Use a dark tinted gray around #1A2120-#20282A for panes and a slightly lighter Navigator, a less saturated jade accent, and primary text at least 7:1. Show the adjustment next to round 3's values.
  - **GitHub app theme:** follow the observed 085 fixtures. In light it should look like GHCapp, whose tokens are those values.
  - **Strata and Clearline:** keep their signatures inside this shell.
- **Icons.** One line-icon set, 16px, one stroke width, in the icon tone. Use them for navigation rows, activity rows, status glyphs, and toolbar icon buttons (which have tooltips and names). Buttons carry text. No icon tiles and no emoji.
- **Motion.** Only state changes: a 120ms chevron rotation, a 150ms drawer slide, color and opacity transitions up to 150ms. No load-in, stagger, or pulse; no `transition: all`; reduced motion respected.

## 9. Anti-vibe checklist (builder must pass; reviewer verifies)

The research rules apply in full: `research-vibe-coded-ui.md`, "Rules for our builder", rules 1-25, as adapted in section 8. In addition, these round-3 tells must be absent:
1. Centered dashboard islands with broad outer gutters.
2. Container-on-container: rounded floating tiles for disclosures and metadata.
3. Manufactured hierarchy: singleton headings with counts ("Coordinator 1"), repeated count furniture, heavy framing around little content.
4. Process repetition: identity, stage, journey, situation sentence, and empty metadata all restating one state. Say each fact once.
5. Work-card grids, colored monogram avatars, progress rings, four-dot mini-journeys, colored top or left stripes, and dashed chips repeated on every component.
6. Terminal costume: `>_` before commands, decorative mono numbers.

Automated checks, scripted and reported with numbers:
- Zero `gradient(` and zero `backdrop-filter` in computed styles of product chrome.
- Zero `text-transform: uppercase` and zero non-zero `letter-spacing` in the Dude theme.
- Computed border radii limited to {0, 6, 8, 14, 50%/999px for counters}.
- No `box-shadow` on rows or panes.
- At most one filled accent button per view.
- Accent pixel share under 5% per pane (from screenshots).
- No emoji code points in UI text.
- No `transition: all`.
- Grayscale screenshots of the Workbench and Needs you, light and dark, stay readable: states remain distinguishable by glyph and word.

**Visual comparison.** Put round 4 side by side with GHCapp (`ref/ghcapp-1440.png`, the user's screenshot) at 1440 and with round 3 at 1440. List each salient element as match, justified adaptation, missing, contradicted, or unapproved addition.

## 10. Flows, not screens

Use one mock-strip control, **Flow**, with six flows. Each flow has a few `&step=` states.

1. **Workbench, Repository today.** Backlog, filter "097", select 097 to see Details and Activity, a task row, then Board (empty Open work, then the selected item's tasks), then Triage (honest empty state).
2. **Workbench v2 proposal.** Backlog with the epic expanded; a task with structured evidence; a bug in Triage with the checklist; Board.
3. **Needs you to Review** (busy day). The list, a Response, a Design review, then Review focus and back.
4. **Team.** Specialists, then Packs (the design pack's details and actions), then Memory (an entry with the Proposed action).
5. **New idea.** Draft, then disabled-with-reason (disconnected), then Saved after acknowledgment.
6. **Appearance.** Dude light and dark, Strata, Clearline, and GitHub app (observed), with the host frame on.

Mock only, outside product navigation: Theme comparison (all presets, light and dark, with round 3's Dude dark beside the round-4 dark).

The mock strip holds Flow and step, Scenario, Compact layout (Q-A), Colors from, Theme, Mode, Text, Density, Width (1440 / 1280x800 / 1080 / 900 / 760 / 600 / 420 / 360 / 280x450), Host frame, State (round-3 states), and links to rounds 1-3.

## 11. Verification (numbers in the report)

- **Round-3 suite.** Flows by keyboard and pointer; focus restore; space budget at 280x450 (the first screen of the Workbench shows the filter and at least two rows; the first screen of the Inspector shows identity, description start, and the Next sentence); overflow and clipping at all widths; Large text plus WCAG 1.4.12 spacing; targets of at least 24px; focus never obscured; rendered-state contrast in all looks; forced colors; accessibility names; failure states; no console errors.
- **New in round 4:**
  - **Pane mechanics:** keyboard and pointer resize, the no-drag widths menu, hide and reopen, drawers below 1080 with focus return, Review focus and its return.
  - **The tree grid:** keys, expand and collapse, all 104 reachable, each feature's tasks reachable.
  - **The filter:** reveals collapsed matches and keeps state on return.
  - **The anti-vibe checks** in section 9.
  - **The GHCapp visual comparison table.**
  - **Grayscale screenshots.**
  - **The compact-layout comparison** at 760 and 900 in both modes.

## 12. Open questions for the user (recorded in 089)

- **Q-A:** At 750-900px, is persistent navigation worth roughly 240px, or should it fold away as in GHCapp? The mock offers both.
- **Q-B:** Is Workbench v2 presentation inspiration only, or should its different product model be pursued: tracked epics and bugs, owners, priority, severity, triage, and people editing tracked work? That model conflicts with today's coordinator-only authority (shared rule 1) and with 067's classification-stays-internal correction.
- Still open from round 3: whether Copy command is acceptable for now (089 Q7), and whether "GitHub app" follows full colors and fonts or tone only (Q8).

## 13. Deferred

Product persistence; Back/Forward history; symmetric app hosts; F6 pane cycling; editing Workbench fields; A2A; lint and self-check; the routing map (087); editing memory or agents; universal search.
