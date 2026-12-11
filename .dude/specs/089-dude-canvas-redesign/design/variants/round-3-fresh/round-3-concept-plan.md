# Round 3: a fresh Dude Canvas (concept plan, coordinator draft for critique)

Status: brainstorm-stage exploration for idea 089 (`.dude/ideas/089-dude-canvas-redesign.md`). Nothing here is approved.

## 1. What the user said (2026-12-08T12:41:43Z, verbatim)

> v2 resembles more the current  ui which I despise. I need you to offer a new fresh approach to the UI. Look again to the dudes features. Analyze them. See how can we represent those in a UI. Where should it go? Choose a fresh approach. Allow the use of themes like the GitHub app for example. We are tied to single theme right now but we don't offer how to change those think about the fonts the colors what visual design system do we have and themes now we have strata and clear line but i don't know which one is applied to the current dude but i don't like it

## 2. Diagnosis

- **Current visual system.** Today's Canvas uses Fluent 2, Microsoft's design system, through Fluent UI React v9's stock `webLightTheme`/`webDarkTheme`. Its only tweak is darker control strokes (`src/extensions/dude/frontend/theme.js`, lines 1-17). The only appearance choice is the switch "Follow GitHub app theme" (feature 085). Strata and Clearline are not applied to Canvas. They are optional packs for styling surfaces you build. 052 compared all three at 380px (`.dude/specs/052-dude-canvas-ui/design/now-visual-system-comparison.html`) and chose Fluent because it also supplied React components.
- **Why it fails.** The UI is a records browser: a data grid (Overview), a read-only document (Now), and forms (Needs you, New idea), all in stock Fluent gray and blue.
  - Its copy explains provenance and authority ("owner-qualified", "canonical", "Recorded lifecycle and task states do not establish live-agent activity") more than the work.
  - It hides what makes Dude Dude: the specialists, what is moving, Dude's knowledge, and the journey from idea to shipped.
  - Rounds 1 and 2 repainted that same model, and the user rejected round 2 for looking like today's UI.
- **Coverage gap.** Inventory: `files/dude-data/dude-feature-inventory.md`. Several areas are absent or only indirectly visible in Canvas: Work and Ship progress as a journey, independent review results, the team roster and routing, memory (guardrails, decisions, lessons, context), skills, specs and plans as readable documents, and themes. Correction to that inventory: the draft (unbuilt) ideas are only 053, 054, 058, 070, 071, 087, 089, 090, 091, 092, and 093. The others it listed are defined or completed.

## 3. Where it goes

Canvas stays where Dude's extension runs: the GitHub Copilot app's canvas panel, beside chat.

- **Division of labor.** Chat is where you tell Dude what to do. Canvas is where you see what is happening, answer what Dude asks, capture ideas, and tune Dude: its team, knowledge, packs, and look.
- **Panel-first sizing.** Design for 360-900px first. At 900px and wider, use two panes.
- **Review** opens in a focus mode that hides navigation and gives the artifact the whole panel.
- **Bridge to chat.** Where the next step is a chat command (for example `@dude define dude-canvas-redesign`), Canvas offers Copy command, a local clipboard action. It never claims to run work itself.

## 4. The chosen approach: Home and journeys

A hub-and-spoke companion with four sections, plus Settings:

- **Home**, the hub. It answers three questions at a glance: what needs me, what is moving, and what is next.
- **Work.** Every item is shown as a journey along the lifecycle.
- **Needs you.** Dude's questions and approvals, one at a time.
- **Team.** Dude's specialists, skills, packs, and memory: the parts of Dude that today are invisible.
- **Settings**, behind a gear: appearance and themes, updates, sources, accounts, import, about.

Navigation is a compact 48px top bar: pill tabs **Home · Work · Needs you (count) · Team**, plus icon buttons for Search and Settings. Below 420px the tabs show icons with accessible names and keep the count. There is no left rail. Every item card opens an **item page**, which is the journey. The **capture composer** is docked at the bottom of Home and Work, like a chat input.

### Alternatives considered

| Alternative | Why it is not the default |
|---|---|
| Board-first (GitHub Projects, Linear board) | Columns need width the panel rarely has, and 87 of 104 items are done. Kept as the wide layout of Work. |
| Activity feed first | Chat is already a timeline; Canvas should complement it with state. Kept as the item Activity tab. |
| Notebook (Notion-style docs) | Fits reading one item's spec and plan, not the hub. Kept as the item Spec & plan tab. |

Conventions followed:
- GitHub mobile Home and Linear Inbox: what needs me first.
- GitHub pull request checks timeline and shipment trackers: the milestone journey.
- Things 3 and Linear quick capture: the composer.
- VS Code Extensions and Raycast Store: packs as a catalog.
- GitHub's Appearance settings (theme mode, day and night themes, preview cards) and VS Code's live theme preview: themes.

## 5. Feature-to-UI map

Envelope key: **Existing** means a current Canvas server read or action covers it. **New read** means a proposed read-only capability is needed. **Chat** means the action stays in chat, and Canvas only offers Copy command.

| Dude feature | Where | Representation | Envelope |
|---|---|---|---|
| Brainstorm / New idea | Composer (Home, Work), `+` in top bar | Text field with Brainstorm (submit, continues in chat) and Save for later; Cancel keeps the draft | Existing (Submit/Save semantics) |
| Lifecycle (draft, defined, resolved, task states) | Work, item page | Stage pill (icon + word) and a journey track: Captured, Defined, In progress, Done (Blocked branch; Closed for resolved ideas) | Existing data; milestone dates are a New read |
| Work / Ship progress | Home "In motion", item page | Progress ring (done/total), current task, next step | Existing |
| Status (lane, next, blockers) | Home pulse, item hero | One-line pulse; Next callout; blocker card | Existing |
| Define, Ship, Work, Flag commands | Item page Next callout | Copy command chips | Chat |
| Tasks and phases | Item: Tasks tab | Phase sections, read-only checklist, detail sheet | Existing |
| Spec and plan | Item: Spec & plan tab | Rendered markdown (headings, requirements, plan) | New read |
| Design workflow | Item: Design tab; Review focus mode | design_status, mock thumbnail, Open review | Existing (Review); mock list is a New read |
| Coordinator log | Item: Activity tab | Timeline with event-type icons (brainstorm, define, route, work, close, reconciliation) | Existing (activity); full history is a New read |
| Independent review, verification | Activity events | Review / verify event cards from the log text | Existing text |
| Needs you (six classes) | Needs you tab, Home top | Cards; quick replies for choice classes; one response sheet at a time; receipts | Existing |
| Team roster | Team > Specialists | Avatar cards grouped Core / by pack; detail: description, scope, skills, file | New read |
| Skills | Team > Skills | Searchable list grouped core / pack | New read |
| Packs, sources | Team > Packs | Catalog (Installed, Available), details with Install / Remove / Refresh | Existing |
| Memory | Team > Memory | Guardrails, Decisions, Lessons, Context as readable cards; Copy `@dude remember:` template | New read |
| Bundle upgrade, import, accounts, about | Settings | Sections | Existing |
| Appearance and themes | Settings > Appearance, quick switch in Search | Theme mode, day and night themes, gallery with live preview, fonts, text size, density | New preference keys |
| Freshness, conflicts, disconnects | Top bar status dot + inline notices | Live / Stale / Offline chip; notices beside the affected section | Existing |
| A2A collaboration, lint, self-check, routing map (087) | Not in this round | Future | Out of scope |

## 6. Screens for the mock (`?screen=`)

1. Home, real data today: honest calm state. Nothing in motion, 11 ideas ready to define, recently finished, no current requests (with checked time).
2. Home, busy day (illustrative): 6 requests, 097 in progress at T002, one blocked item, recently finished.
3. Work: journeys as stage sections. Narrow: stacked, with Done collapsed and a count. Wide (900px and up): columns. List toggle; search; type filter.
4. Item 097, completed: hero, journey track with milestone dates, progress ring 3/3, Overview tab.
5. Item 097, in progress (illustrative): Tasks tab with phases and the task detail sheet.
6. Item 089, captured idea: "What you asked for" (intent excerpt), open questions count, Next "Define it" with Copy command; Activity tab.
7. Needs you: list and one open response (illustrative six classes); receipts.
8. Review focus mode (illustrative).
9. Team > Specialists (real 19 agents) and the detail sheet.
10. Team > Skills (real 38) and Packs (real 20; actions in details).
11. Team > Memory (real 69 entries).
12. Settings > Appearance: theme gallery with live preview, the core of this round.
13. Settings > Updates, Sources, Accounts, Import, About.
14. Search overlay across work, requests, team, skills, packs, memory, and themes.

## 7. Visual language: the new default theme "Dude"

The default theme should be distinctive, friendly, and calm next to GitHub's host. It must differ clearly from Fluent's corporate gray-blue and from Zoob's warm paper. The builder proposes the palette with a one-paragraph rationale. Requirements:

- **Cards and type.** Cards on a tinted canvas, 10-14px radius, hairline borders, soft depth on raised layers. Base text 14px. Item titles 15-16px semibold; page titles 22-24px.
- **Numbers.** Small monospace number chips (`089`), meaning capture order only.
- **Stage system.** Every stage has a color, an icon, and a word: Captured, Defined, In progress, Blocked, Done, Closed. These are 067's proposed words, shown as provisional.
- **Shapes.** Progress ring for items with tasks. Journey track with dots and connectors, with dates where recorded.
- **Avatars.** Specialist avatars: colored monograms with consistent hues per agent (`crew.1`-`crew.8`). Coordinator log events are Dude's, so the Activity actor is Dude.
- **Copy.** Plain, short, and human. Provenance (paths, hashes, source coverage, authority) moves into a Details tab or disclosure. Honesty stays: unavailable or stale facts say so where they appear.

## 8. Theme system

- **Theme mode**, as in GitHub's Appearance settings:
  - Match GitHub app: uses the host's documented variables (085; preview with the observed fixtures).
  - Sync with system: separate day and night themes.
  - Single theme.
- **Gallery.** Preview cards show a mini Canvas in each theme; choosing one recolors the whole mock live.
- **Presets:**
  - Dude (new default)
  - Strata (baked from the Strata pack)
  - Clearline (baked from the Clearline pack)
  - Paper (Zoob v12-inspired, with the dark muted-text fix)
  - Fluent Classic (today's look, for comparison)
  - High contrast
  - GitHub app (follow host)

  Each has light and dark modes.
- **Fonts.** Choose Theme default, System, or Match GitHub app for UI and code. No network fonts; faces that would need bundling (Inter, Atkinson Hyperlegible, JetBrains Mono) fall back to system fonts in the mock, and the gallery says so.
- **Text size and density.** Text size: Small 13, Default 14, Large 16 (or follow the GitHub app). Density: Comfortable or Compact.
- **Token schema.** `theme-schema.md` beside this file. All UI styling reads only semantic `--d-*` tokens.
- **Implementation note (definition decides).**
  - Option A: keep Fluent v9 as the component layer. A theme factory maps tokens to Fluent (`createLightTheme`/`createDarkTheme` from a brand ramp, plus neutral, stroke, font, and radius overrides), and custom visuals (journey track, rings, avatars, cards) use `makeStyles` over `--d-*` variables.
  - Option B: move to GitHub Primer React for a native host feel. That replaces the component layer.
  - Either way, core never reads an installed pack at runtime. Strata and Clearline ship as baked, validated copies (project guardrail).

## 9. Kept from today (capabilities and semantics)

- Submit/Save/Cancel capture semantics. The labels may become "Brainstorm", "Save for later", and "Cancel".
- Sent is not Accepted, and Accepted is not Applied.
- Annotations are not approval, and approval applies to the exact revision.
- Tasks are read-only.
- The lifecycle number means capture order only.
- Waiting for you appears only for exact-item requests.
- The badge counts blocking and advisory requests.
- Disabled actions state their reason.
- Pack operations live in details.
- The real failure states and messages.
- Accessibility (WCAG 2.2 AA in every theme and mode, 24px targets, 200% reflow at 280x450, no color-only meaning, no global character-key shortcuts, reduced motion).

## 10. Not in this round

A2A, lint, self-check, the routing map (087), editing memory or agents from Canvas, running Work from Canvas, record tabs, and keyboard shortcuts beyond standard navigation.

## 11. Mock data

All data is real except the labeled illustrative "busy day" fixture and requests.

- Records: `files/dude-data/work-index.compact.json`.
- Item reads: `now.compact.json`.
- Packs: `packs.json`.
- Agents, skills, and memory: `team-knowledge.json`.
- 085 observed host fixtures: `.dude/specs/085-dude-canvas-app-theme/design/app-theme.html` lines ~8000-8100.
- Strata and Clearline theme JSON from their stylists.
- Fluent Classic values from `.dude/specs/052-dude-canvas-ui/design/variant-fluent.html` (real `@fluentui/tokens`).
- Paper from Zoob v12 tokens.

Mock-only controls stay in a dashed strip above the frame: Screen, Data (Real today / Busy day), Theme and mode, Width (1440 / 1080 / 900 / 768 / 560 / 420 / 360 / 280), Host frame, State, and links to rounds 1 and 2.
