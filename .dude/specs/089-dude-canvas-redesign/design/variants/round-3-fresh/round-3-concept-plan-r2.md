# Round 3: a fresh Dude Canvas (concept plan r2, builder brief basis)

r2 applies the Rubber Duck critique (`concept-critique-rubber-duck.md`) to r1 (`round-3-concept-plan.md`). The coordinator accepted every finding except two, which were accepted in part:
- **Blocker 2.** Recorded log dates are shown only where a log line actually records them, labeled "recorded", and never presented as shipping.
- **Major 6.** Three product presets (Dude, Strata, Clearline). Paper and Fluent Classic stay as mock-only comparison material.

The user's message, verbatim (2026-12-08T12:41:43Z):

> v2 resembles more the current  ui which I despise. I need you to offer a new fresh approach to the UI. Look again to the dudes features. Analyze them. See how can we represent those in a UI. Where should it go? Choose a fresh approach. Allow the use of themes like the GitHub app for example. We are tied to single theme right now but we don't offer how to change those think about the fonts the colors what visual design system do we have and themes now we have strata and clear line but i don't know which one is applied to the current dude but i don't like it

## 1. Product purpose (restored from 052's accepted direction)

The user's own words, recorded in `.dude/ideas/052-dude-canvas-ui.md`: "I'm looking to replace the most of the iteration with the agent's chat itself ... step away from the chat interface as much as I can". And: "It was never meant to be just a dashboard."

Canvas is the **task-specific graphical layer over the active Dude session**. Controls send the exact prompt or command into the session, and Canvas shows the result with the component best suited to the job. Chat stays the fallback for novel, ambiguous, unsupported, or expert work. The UI never hides the exact command it would send.

Each kind of result gets its own component (052's mapping):

| Result | Component |
|---|---|
| Open questions | Question cards with answer controls |
| Approvals | Explicit choices with their impact |
| Blockers | Reason cards |
| Progress | A stepper |
| Diffs | Change summaries |
| Review findings | Issue rows |
| Commands | Labelled actions showing the exact command |

**Capability honesty.** Today Canvas cannot send arbitrary commands into the session. It can only respond to Needs you requests, capture ideas, review mocks, and manage packs, sources, sign-in, updates, imports, and preferences.

So every labelled action that would send a command is a **proposed capability**:
- The mock shows it with a mock-only "Proposed" marker. A mock-strip toggle shows or hides these markers; they are on by default.
- Activating it opens a confirmation sheet showing the exact command, for example `@dude define dude-canvas-redesign`. The sheet offers Send (proposed), Copy command (today's fallback), and Cancel.
- Copy command must handle failure honestly: on explicit activation, try the clipboard and announce "Copied" only after success. On failure, show selectable command text with a plain hint.
- The mock never fakes a result from Dude.

## 2. Where it goes

Canvas lives in the GitHub Copilot app's canvas panel, beside chat. It is designed narrow-first: 360-560px is the primary target, and it scales to 1440px.

When Canvas opens with a target (`extension.mjs` already passes an exact target), it opens directly on that item's workspace. The mock supports `?target=089` and similar.

Review opens in a focus mode that hides navigation and gives the artifact the whole panel.

## 3. Signature interaction: the item workspace and its Next move

Selecting any work item opens its workspace. From top to bottom:

1. **Identity.** A monospace number chip, then the title (up to 2 lines), then quiet recorded classification words with nothing shown when unrecorded, then the stage pill with icon and word. Real classifications: 089 "Exploration · Design", 095 and 096 "New · Code", 097 "Maintenance · Code", using 067's round-3 word map.
2. **Journey strip.** A compact stepper: Captured, Defined, In progress, Completed. Blocked is a state marker on the current step, and Closed is used for resolved ideas. Show a step date only where a log line records it ("recorded Nov 30"), from `files/dude-data/milestones.json`, and otherwise show no date. Never use "shipped", "live", or "released".
3. **Next move card (signature).** One plain sentence describes the situation, then the next useful action or actions:
   - **Captured (089).** "Define it" (`@dude define dude-canvas-redesign`), with secondary actions "Ship it" (`@dude ship dude-canvas-redesign`: takes it through the remaining stages; this is not deployment) and "Keep brainstorming" (`@dude brainstorm dude-canvas-redesign`).
   - **Request waiting for this exact item.** An inline question card that opens that one response.
   - **Blocked (illustrative fixture).** A reason card with the recorded blocker type and where it was routed. Explicit blocker reasons, dependency waiting, human requests, and review rejection each look different.
   - **In progress (illustrative fixture).** The current recorded task. Offer "Continue work" (`@dude work raise-node-minimum`) only where a ready task exists.
   - **Completed (097 real).** "All 3 recorded tasks are done." No invented next step; show "No next step recorded". Completed claims no verification, review, or release.
4. **Situation details**, essential and never hidden behind tabs: recorded task counts with a progress ring (done of total); the lane, with its governing source ("Lightweight · tasks.md", "Definition only", "Tracked · Beads"); and blockers or Waiting for you.
5. **Artifacts**, as disclosure sections rather than tabs, with the first relevant one expanded:
   - "What you asked for": the user's intent words.
   - Tasks: phases, read-only.
   - Spec & plan: bounded rendered excerpt; a New read, using the existing inert Markdown approach.
   - Design: only when a design package exists.
   - Activity: recent recorded log events, attributed as "Recorded by Dude". A review statement is quoted as a report ("Recorded: the reviewer accepted with no findings"), never shown as a structured verdict.
   - Details: files, sources, hashes, snapshot time.

At wide widths (content 1000px or more), the workspace uses two columns: identity, journey, Next move, and situation on the left; the expanded artifact on the right.

## 4. Navigation and the space budget

Destinations: **Work** (default home), **Needs you** (count), and **Team**. Settings sits behind a gear, and Capture is a "+" button.

- **Wide (content 640px or more).** Labelled tabs "Work · Needs you 6 · Team" on the left, then "+ Capture" and the Settings gear on the right, in one 44px bar.
- **Narrow (under 640px).** A labelled current-section menu button such as "Work ▾" or "Needs you · 6 ▾", which lists the sections with counts, plus icon buttons with accessible names for Capture and Settings. Never icons alone for navigation.
- **280x450 (200% of a 560px panel).** The first screen must show the attention line and at least the first two work rows. On an item, it must show the identity and the Next move sentence.

There is no left rail, no record tabs, no breadcrumbs, and no global search this round.

## 5. Work (flow 1: orient, find, open)

- **Attention line at the top.** "Dude needs you · 6" links to Needs you. A "Blocked · 1" chip appears only when recorded. Read time and connection go in a compact status chip: Connected / Reconnecting / Stale, never "Live".
- **The Work list is primary at every width.** Open items come first, grouped by stage (Captured, Defined, In progress, Blocked), each in number order (capture chronology, never priority). Completed (87) and Closed (6) are separate collapsed sections with counts, so all 104 records are reachable.
- **Rows are work cards.** Each card shows the number chip, title, quiet classification words, a mini journey indicator (four dots), task progress ("3 of 3 tasks" or "No tasks recorded"), and "Waiting for you" for exact-item requests. Real data: today 11 Captured items, 87 Completed, and 6 Closed. Say "11 captured items", never "ready to define".
- **Filter.** One filter field (number, title, slug) and a stage filter. Returning from an item restores scroll, filter, and focus.
- **Optional board view.** A toggle offers it only when at least three columns of 260px cards fit. It is never automatic.

## 6. Needs you (flow 2: answer or review)

- Requests are grouped as Blocking and Advisory, with the class icon and word, the prompt, the exact item, the owner, and the phase.
- One response is open at a time. At content width 1000px or more, list and detail sit side by side; below that, the list leads to the detail and back.
- Each class gets its component: a question card for fact and onboarding; choice cards for scope choice, showing each consequence; a permission card with the exact operation, targets, consequences, and the literal confirmation field; a steps checklist with a result for manual observation; and for design review, "Open review" leads to Review focus mode, with approval as a separate explicit checkbox for the viewed revision.
- Keep the existing semantics: Sent waits for owner acknowledgment, Accepted is not Applied, Defer and "Save as idea" where today allows them, drafts per request, and disabled actions stating their reason.
- Real-today mode does not know the request feed. Show today's exact "No current requests can be confirmed" meaning (friendlier wording allowed, listed as a departure). The busy-day fixture holds 6 requests (4 blocking, 2 advisory), labelled illustrative.

## 7. Team (flow 3: inspect installed capabilities)

- **One catalog pattern** with a segmented filter: Specialists 19 · Skills 38 · Packs 20 · Memory 69. Each entry shows an icon or avatar, the name, a one-line real description, and a source chip (Core, pack name, Local).
- **Dude first.** Dude appears first as the **Coordinator** ("Routes work to specialists"). Specialists are grouped by source. Say plainly that the roster shows who is available, not who is assigned.
- **Details sheet.** Shows the full description and file path. For packs it adds what the pack provides plus Install, Remove, and Refresh pack (existing actions). Memory entries are read-only knowledge cards, with "Ask Dude to change this" as a proposed labelled action (`@dude remember: ...`) plus the Copy fallback.
- **Data.** All from `files/dude-data/team-knowledge.json` and `packs.json` (real). Agent, skill, and memory reads are New reads.

## 8. Settings > Appearance (flow 4: change appearance)

Precedence, highest first:

1. **Operating-system forced colors** (`forced-colors: active`) always win, and the UI stays usable: no information is carried by background color alone, and focus stays visible.
2. **Colors and fonts from: "GitHub app"** follows the app's documented colors, fonts, and text size (085's approved behavior; preview it with the observed 085 fixtures). Theme and Mode are then disabled, with a one-line reason.
3. **Colors and fonts from: "Dude theme"** (the default):
   - **Theme:** Dude, Strata, or Clearline, shown as preview cards with live preview.
   - **Mode:** Light, Dark, Match system, or Match GitHub app (tone only, keeping the chosen theme).
4. **Text size:** Small 13 / Default 14 / Large 16. It is ignored when following the GitHub app, which supplies its own size.
5. **Density:** Comfortable or Compact.

Fonts: each theme's font, or "System font". Use only fonts installed on this machine or supplied by the host. The gallery says when a theme's preferred face (Inter, Atkinson Hyperlegible, JetBrains Mono, Noto Sans Mono) is not installed and which fallback is showing.

Keep Fluent v9 as the component layer. A theme maps onto Fluent's complete state theming (brand ramp, neutrals, strokes, fonts, radii), and Canvas-only visuals (journey, ring, cards, avatars) read the semantic `--d-*` tokens. Typography, line height, and density are defined centrally. Strata and Clearline are baked, validated copies, so core never reads an installed pack at build or run time.

The theme files:
- `themes/dude.json`: designed by the builder.
- `themes/strata.json` and `themes/clearline.json`: from their stylists.
- `themes/github-app-observed.json`: the 085 observed fixtures mapped to the schema.
- `themes/paper.json` and `themes/fluent-classic.json`: comparison only. Paper comes from the Zoob v12 tokens with the dark muted fix (`#aaaaaa`). Fluent Classic comes from the real `@fluentui/tokens` values in `.dude/specs/052-dude-canvas-ui/design/variant-fluent.html`.

## 9. Quick capture

A "+ Capture" button opens a capture sheet: a bottom sheet when narrow, a popover when wide. It is not a permanent composer and does not resemble chat. It has one text field and three actions:
- **"Brainstorm with Dude"**: today's Submit. It continues in the session.
- **"Save for later"**: today's Save. It starts nothing else.
- **Cancel**: keeps the draft.

The draft persists across navigation. Disabled reasons (disconnected, unfinished import, pending request first, unconfirmed earlier capture) are linked for assistive technology. "Saved" appears only after the owner acknowledges and Canvas reads the item back.

## 10. The default "Dude" theme

The builder designs it with a short rationale. It must be distinctive, calm, and confident beside the GitHub app, including the user's own purple custom host theme. It must clearly differ from Fluent's corporate gray-blue and from Zoob's warm paper. Use one signature accent whose hue is neither Fluent blue nor Zoob raspberry, plus neutrals with real depth (canvas, surface, raised). Corners are 10-14px. Text is 14px system UI, with monospace numbers using tabular figures. Stage colors always appear with an icon and a word. It must reach AA in both modes, including rendered hover, pressed, selected, focus, and highlight states.

## 11. Copy and honesty

Write plain, short, human copy. Provenance lives in Details, but honesty stays visible:
- Unavailable or stale facts say so where they appear.
- Each snapshot carries its read time.
- Illustrative content keeps a persistent label across navigation: a mock-strip banner plus a small "Example" tag on illustrative components.
- Never fabricate request absence, assignments, live activity, dates, or verdicts.

## 12. Screens (`?screen=`)

1. Work, real today (default)
2. Work, busy day (illustrative)
3. Item 089, captured: Next move "Define it", with the proposed-send sheet and the Copy fallback
4. Item 097: real completed state. `&fixture=in-progress` shows the task detail; `&fixture=blocked` shows the reason card.
5. Needs you (illustrative): list plus one open response
6. Review focus mode (illustrative)
7. Team: Specialists default; `&tab=skills|packs|memory`
8. Settings > Appearance
9. Quick capture open over Work
10. Theme comparison (mock-only): the same Work screen rendered side by side in Dude, Strata, Clearline, GitHub app (observed), Paper, and Fluent Classic, each light and dark

Mock-only controls stay in a dashed strip above the frame:
- Screen
- Data (Real today / Busy day)
- Colors from, Theme, Mode, Text size, Density
- Width: 1440 / 1080 / 768 / 560 / 420 / 360 / 280x450
- Host frame
- State: healthy, stale, conflict, disconnected, requests-unconfirmed, delivery-uncertain, clipboard-blocked
- Proposed-capability markers on/off
- Links to rounds 1 and 2

## 13. Deferred

Universal search; the board as a default; full history; agent-to-skill relationship inference; milestone reconstruction beyond parsed log lines; A2A; lint and self-check; the routing map (087); editing memory or agents in Canvas; record tabs; and character-key shortcuts.

## 14. Departures from the approved baseline that need approval

The builder lists every material departure from 052, 057, 062, and 085 in Design notes. Each entry names the convention followed and the reason. Expected departures:
- no rail, with section tabs or a menu instead
- Work as home, with stage groups
- the item workspace with Next move
- labelled actions that send commands (proposed)
- capture as a sheet with renamed labels
- Team as a new destination
- the theme system
- the friendlier copy
