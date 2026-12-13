# Round 5: Dude Canvas — Direct-Action Three-Pane Workspace with Logical Grouping & Visual Process Maps

Status: brainstorm-stage exploration for idea 089 (`.dude/ideas/089-dude-canvas-redesign.md`). Static design mock, not product source. Nothing is approved. Rounds 1–4 remain untouched and preserved for comparison.

## 1. User's 4 New Directives (2026-12-09T16:54:13Z, verbatim)

> - I don't recall the first silce that you are refering to.. Chat should be seconday, last option and maybe  complementary. the whole idea is to provide abstraction via user interface, So the user does not need to remember every command. So the Copy option defeats the purpose 
> - 'd like to adopt the concepts or capabilities options, to "group" or abstract the work in a logical way as Dude supports it currently there is not support in the tha canvas .  
> - I don't like the "Needs you" label come up with a label
> - Use visual elements whenever helps the user to quickly understand the content. For example, when indicating progress, you could do maybe a timeline with different states of what a computer now. Use diagrams whenever it helps, or visual representations per se, when helps the user to understand a process.

## 2. How Round 5 Answers Each Directive (Binding Decisions)

### 2.1 Direct UI Actions Over the Active Session (No Copy-Command Crutch)
- **Product truth verified in repo:** `src/extensions/dude/lib/needs-you.mjs` (lines 1508 & 1660) ALREADY calls `current.send({ prompt, mode: 'immediate' })` on the joined Copilot session for idea capture and artifact import, alongside `dude_needs_you` acknowledgment receipts.
- **UX rule:** Every primary lifecycle action is a **direct UI button** that abstracts the command away so the user never has to remember `@dude` syntax:
  - **Define feature**, **Ship feature**, **Start work**, **Continue work**, **Keep brainstorming**, **Reopen idea**, **Report a problem** (Flag), **Track in Beads**, **Save memory update**, **Approve plan**, **Accept / Edit / Reject / Skip guardrails**.
- **Interactive execution lifecycle in the mock:** Clicking a direct UI action runs a realistic, honest simulated handoff right inside Canvas:
  `Ready` → `Sending to Dude session…` → `Dude is working (or queued if session busy)` → `Confirmed & read back` (updating the view or showing the resulting receipt/question, with an honest simulation indicator in the mock strip).
  - Failure branches are equally real: **Disconnected** (disabled with linked reason, draft kept), **Session busy / pending Inbox item** (clear inline explanation), **Delivery uncertain** (never auto-resends; tells you to verify with Dude).
- **Zero Copy-command crutch:** Do NOT show a primary "Copy command" bar or "Not sent — paste into chat" dead-end! Keep an unobtrusive, collapsed **"Session prompt"** disclosure (or secondary menu item "View prompt for chat") ONLY for transparency and fallback when disconnected, preserving 052's rule that Canvas never hides what it sends.
- **Honesty boundary (in Design notes):** Clearly distinguish **Already wired today** (capture, Inbox responses, Review feedback, Pack ops, Import, Updates) from **Extends existing `session.send` handoff** (Define, Ship, Work, Flag, Reopen, Remember, Track) which needs the Canvas owner's bounded endpoint wiring during implementation.

### 2.2 New Label Replacing "Needs you": **`Inbox`**
- Matches GHCapp's crisp single-noun sidebar rhythm (`Workbench`, `Inbox`, `New work`, `Specialists`, `Skills`, `Packs`, `Memory`, `Settings`), and established developer tools (Linear Inbox, Outlook Inbox, GitHub Notifications).
- Displays a neutral count badge for open items (`Inbox 6`, accessible name `"Inbox, 6 items: 4 blocking, 2 advisory"`), or `"Can't confirm"` when request coverage is unknown.
- Inside Inbox, two clean tabs or sections: **Open** (grouped `Blocking` and `Advisory`) and **History** (all past receipts: `Accepted`, `Applied`, `Permission acknowledged`, `Declined`, `Deferred`, `Stale context`, `Outside input received`, `Cancelled`, `Unavailable`, `Delivery uncertain`).
- Design notes also record three ready 1-word alternatives (`Requests`, `Decisions`, `Checkpoints`) in case the user prefers another noun.

### 2.3 Logical Work Grouping & Abstraction in Workbench (Grounded in Real Dude Primitives)
Today's Canvas shows only a flat numbered list. Dude ALREADY has four real grouping/abstraction dimensions in `.dude/` and `backlog.mjs` (plus Beads epics in tracked mode). Round 5 exposes a clean **Group by** control in Workbench:
1. **Stage** *(default)*: `In progress`, `Blocked`, `Defined`, `Captured` (header says `Captured · 11 · No tasks yet` — NO redundant `Captured` cell per row, NO blank `Tasks` column!), plus collapsed `Completed (87)` and `Resolved without implementation (6)`.
2. **Workstreams (Dependencies)** *(094 Epic Continuity + 088 Declared Prerequisites)*: Groups features into logical **Shared-outcome workstreams** built from `depends-on:` prerequisite chains — explicitly showing **Depends on** as a prerequisite relationship (NOT exclusive parentage!), plus standalone items. In Scenario 3 (Active workspace), show a realistic illustrative workstream (e.g., **Canvas Redesign & Delivery**: `067 Work Type Presentation [Completed]` + `085 App Theme [Completed]` → `089 Dude Canvas Redesign [In progress]` → `087 Canvas Routing Map [Waiting on 089]` → **Combined check**) with a clickable **Dependency Map** right in the group!
3. **Domain & Kind** *(067 Classification)*: Groups by recorded domain (`Code`, `Design`, `Writing`, `Video`, plus `Unclassified`) showing quiet classification words (`Maintenance · Code`, `Exploration · Design`, `New · Code`) with zero classification picker or user prompt.
4. **Lane & Authority**: Groups by `Tracked · Beads (live)` vs `Lightweight · tasks.md` vs `Definition only`, making authority crystal clear (when Beads is active, `tasks.md` is explicitly marked `One-way mirror`).
5. **Beads Epics** *(when Tracked Execution is active in Scenario 3)*: Shows genuine Beads epic hierarchy (parent epic → child features/tasks), cleanly distinct from Lightweight dependencies.

Plus **Workbench Views** (segmented switch in header):
- **List** (keyboard tree grid: Workstream/Group → Work item → Phase → Task, with compact inline segmented progress bars)
- **Board** (Open / In progress / Blocked / Done columns, explicit scope: `Open work` / `Selected item` / `Workstream`, stacks cleanly when narrow)
- **Map** (interactive SVG Dependency & Task Flowchart — visually rendering Dude's `backlog.mjs ship-plan` and `backlog.mjs flowchart`! Clicking any node selects that feature or task right in the workspace)
*(No empty Triage stub in ordinary navigation! Workbench v2's Epic/Bug/Triage proposal lives in its own dedicated side-by-side comparison scenario — Scenario 7 — so users can evaluate its model cleanly without cluttering ordinary work.)*

### 2.4 Information-Bearing Visual Elements, Timelines, and Diagrams (Zero Vibe-Coded Fluff)
Keep GHCapp's calm, hairline, flat-row aesthetic and Round 4's anti-vibe discipline (ZERO gradients, ZERO glassmorphism, ZERO neon glows, ZERO emoji, ZERO card-in-card soup, ZERO decorative avatars/icon circles, ZERO uppercase in Dude theme, saturated jade accent <= 5% of pane area). Add **6 purposeful, crisp inline-SVG visual components** where visual geometry makes state, progress, or process immediately readable at a glance (every SVG uses semantic `--d-*` tokens, passes WCAG AA, stays readable in **grayscale** and **forced-colors**, and has accessible text/ARIA equivalents):

1. **Visual Lifecycle & Progress Timeline** *(top of every Work Item in the Center pane)*:
   - Horizontal (wraps/compacts cleanly at <= 420px) milestone stepper tailored to the item's actual lifecycle:
     `Captured` ──▶ `Defined` ──▶ *(Design gate, only when design workflow applies)* ──▶ `Execution (e.g. 2/3)` ──▶ `Verify & Review` ──▶ `Completed` (or branch `Resolved — not built`).
   - Distinct state geometry (never color alone):
     - **Done node:** solid filled circle with checkmark + recorded date beneath (only where a log records it).
     - **Current node:** double-ringed jade node + live status caption (`T002 in progress` / `Waiting: Clarification`).
     - **Blocked / Hard-stop node:** danger-outlined octagon/cross glyph + blocker type & owner (`spec-gap · Spec Lead`).
     - **Human Gate node:** amber diamond (`Design approval` / `Guardrail checkpoint` / `Plan approval`).
     - **Upcoming node:** dashed muted circle.
2. **Interactive Task & Phase Dependency Graph (SVG DAG)** *(on Defined features in Workbench `Map` view and Item `Tasks` section, toggleable between `Checklist` and `Flow diagram`)*:
   - Renders phases as clean hairline columns/bands and canonical tasks (`T001`, `T002`, `T003`, parallel `[P]` tasks stacked in parallel lanes) connected by crisp orthogonal/curved dependency arrows from real `deps:`!
   - Clicking any task node selects it and shows its full canonical task instruction, writers list, and attributed completion evidence!
3. **Shared-Outcome / Ship Prerequisite Graph (SVG)** *(in Workbench `Workstreams` grouping, `Map` view, and the Ship Plan Approval flow)*:
   - Renders `ship-plan` visually: prerequisite features (`067 ✓`, `085 ✓`) → target (`089 ◐`) → dependent (`087 ○`) → `Combined check` diamond.
   - During **Ship Plan Approval**, clearly marks which features the user named vs unrequested prerequisites requiring explicit approval of the exact order before anything starts!
4. **Process Loop Diagrams** *(contextual — shown ONLY when that process is active!)*:
   - **Review Rejection & Revision Loop** (in Blocked/Rejection state): `Implement (Coder)` → `Reject (Reviewer: finding)` → `Revise (Coder)` → `Re-verify (Tester)` → `Re-review (Reviewer)` → `Close (Dude)`, highlighting the exact active step!
   - **Design Loop & `design-gap` Reopen Diagram** (in Item `Design` section): `Exploring` → `Proposed` → `Review & Annotations` → `Approved (exact rev)` with a dashed feedback loop arrow for `design-gap` reopen!
   - **Inbox Receipt Lifecycle Stepper** (in Inbox item header): `Pending` → `Sent` → `Accepted` → `Applied` (or branch to `Deferred` / `Declined` / `Stale` / `Delivery uncertain`), making Sent ≠ Accepted ≠ Applied immediately obvious!
5. **Segmented Progress Bar** *(inline in Backlog rows, Workstream headers, and Phase headers)*:
   - Clean 6px hairline multi-segment bar (`Done` / `In progress` / `Blocked` / `Open`) using distinct fills + subtle diagonal hatch/divider cues so grayscale and forced-colors read clearly, always paired with tabular counts (`2 of 3 · 1 blocked`).
6. **Team Coordination & Role Map (SVG)** *(collapsible visual header in `Specialists`)*:
   - Clean architecture diagram grounded strictly in the real 19 installed `.github/agents/*.agent.md`:
     `You` ↔ `Dude (Coordinator)` → 4 role bands: **Definition** (`Spec Lead`), **Build & Design** (`Architect`, `Coder`, `FluentUI`, `Clearline`, `Strata`, `shadcn`, `Authoring Smiths`, `Release`, `A2A JS`), **Verification** (`Tester`), **Independent Review & Learning** (`Reviewer`, `Code Reviewer`, `Rubber Duck`).
   - Clicking any specialist node opens its details! Explicitly labeled `"Installed roles and coordination boundaries; does not show live assignment."`

## 3. Revised Three-Pane Architecture (Applying Spec Lead's UX Reframe)

Keep GHCapp's exact visual idiom (tinted Navigator, near-white panes, 1px resizable dividers, system fonts, 14/13/12px scale, 6/8/14px corners, shadows ONLY on floating layers, Round 4's jade palette + Strata, Clearline, and observed GitHub app themes).

**Crucial structural fix from Reviewer M2 & Spec Lead:**
- **Give active work the CENTER pane!**
  - **Wide (>= 1080px):** Navigator (~224px, resizable/hideable) | **Center** (remaining ~750–910px — the primary reading, deciding, reviewing, and configuring surface) | **Right Context Pane** (~300px, resizable/hideable, or ~360px in Appearance).
  - **Typical side-panel (600–1079px) & Narrow (< 600px):** Navigator is a modal drawer (with a mock-only toggle to compare docked navigation at 720–1079px for Q10). Center takes full width. Right-pane context moves smoothly inline below/inside disclosures so there is NO cramped detail drawer fighting the center!
- **Never show irrelevant `Recent activity` next to New work, Settings, or Appearance!**
  - **Workbench (list):** Center = grouped Work list / Board / Map. Right pane = workspace pulse (lane/authority summary + collapsible recent activity feed, NOT 60 noisy underlined links).
  - **Work Item (opened in Center, with `← Workbench` returning to exact scroll/filter/focus):**
    - Center = Identity + Visual Lifecycle Timeline + **Next Action Bar** (direct UI actions!) + What you asked for + Recorded Open Questions & Assumptions (with answered/unanswered counts, clearly distinct from Inbox!) + Tasks (Checklist **or** Interactive SVG Flow Diagram, with All/Pending/In progress/Blocked/Done filters + full canonical task instruction!) + Package (Spec/Plan excerpts) + Design (status, canonical mock, preserved variants, sealed history, design loop diagram) + Completion & Closeout (verification, independent review, branch/PR/cleanup, existing retrospective link) + Activity log.
    - Right pane = Exact source paths & per-source freshness, linked Inbox items, declared prerequisites (`depends-on:`), recorded owner dispositions, and Stored as disclosure.
  - **Inbox (formerly Needs you):**
    - Center = Filter/tabs (`Open` grouped Blocking/Advisory | `History` with full receipt outcomes). Selecting an item opens the full-width decision workspace right in the center (`← Inbox`): **Receipt Stepper** → **Prompt** → **Why your input is needed** → **What this unblocks** (VISIBLE ABOVE THE FORM, never hidden in a second tab!) → class-specific controls → Actions (**Send**, **Defer**, **Decline** for permissions, **`Save as idea`** on eligible session requests!).
    - Right pane = Request metadata (owner, exact scope link, request ref, revision, source path) + coverage status.
  - **New work (Capture):**
    - Center = Neutral heading `New work`, field `What do you want to do?`, problem and `owner/repo#123` issue-reference examples, **Brainstorm with Dude** (Submit), **Save for later** (Save), **Cancel** (returns to Inbox, keeps same-tab draft), disabled reasons linked for AT, and **named canonical read-back** (`Saved: 098 — <title>` + owner note + `Open saved work`).
    - Right pane = Crisp explanation of Submit vs Save + GitHub issue intake guide (NEVER stale Recent activity!).
  - **Specialists / Skills / Packs / Memory** *(separate explicit Navigator destinations under `Team & knowledge`, NOT hidden under `Team 19`!)*:
    - Each has local **Search** + relevant filters (Packs: Installed/Available, Use case, Source, Clear + Reload packs; Memory: Guardrails/Decisions/Lessons/Context).
    - Specialists includes the collapsible **Team Coordination Map (SVG)** + **Import an agent or skill (073)** button (also in Skills).
    - Clicking a Pack opens full details + clickable simulated **Preview → Confirm → Result → Show in Installed** flow (Install / Refresh / Remove).
    - Clicking a Memory entry keeps the edit/change textarea scoped to that exact entry (`Change Guardrail 13 in .dude/memory/guardrails.md`), preserves unsent text per entry, and sends directly!
  - **Settings** *(Appearance | Pack sources | Accounts | About & updates)*:
    - **Appearance:** Center = controls (`Appearance source: Canvas theme / Follow GitHub app`, Theme: Dude / Strata / Clearline, Mode: Light / Dark / Match system / Match GitHub app tone, **Fonts: Theme fonts / System fonts** with explicit effective fallback disclosure, Text size 13/14/16, Density Comfortable/Compact). **Right pane = Sticky, actual-sized live preview** showing a real work row with segmented bar, an Inbox question snippet, a timeline node, and prose — updating live as you toggle every control!
    - **Pack sources:** real Add source / Remove / Reload catalogs / Show packs in Available flow.
    - **Accounts:** GitHub sign-in scoped explicitly to HTTPS pack-source reads.
    - **About & updates:** real version, channel, release check, and clickable **Preview update → Confirm (optional: Also update installed packs) → Result** flow.
- **Persistent top bar (available at EVERY width without opening the Navigator drawer):**
  - Left: Navigation toggle (when hidden/compact) + Destination title or `← Back` + context badge.
  - Center/Right: **Find work** (global work lookup with Clear selection — restores shipped `Working on / Browsing / Clear` without clearing drafts/Inbox/Review!), **Inbox** quick chip with live count/coverage, **New work** (`+`), **Refresh** (ALWAYS available — restores M3!), and Layout options / right-pane toggle.
  - Compact footer/status bar (visible even when Navigator is a drawer!): separates **Connection** (`Connected` / `Reconnecting`), **Work read** (`Dec 6, 9:09 PM` / `tasks Dec 8`), and **Inbox coverage** (`6 open` / `Can't confirm` / `Partial`).

## 4. All 13 Shipped Capabilities Restored + All 14 Scenarios Represented in 7 Clickable Mock Scenarios

Organize the mock-strip **Scenario** selector into **7 coherent end-to-end scenarios** (with `&scenario=1..7&step=...`), covering S1–S14 completely and zero placeholder stubs:

1. **1. First run (empty repo)** — S1, S2:
   - `welcome`: Empty repo welcome (`0 work items`) + `Describe work` CTA + explanation of Dude's lifecycle diagram (`Capture → Define → Build & Verify → Done`).
   - `onboarding`: 3-question onboarding interview in Inbox (one feature vs several, define vs implement, hard constraints) → recommended first step + optional pack preview.
   - `capture-saved`: Neutral capture (`New work`) with GitHub issue example → direct Send → `Saved: 001 — Email sign-in` + owner note + `Open saved work`. Also supports `state=disconnected` & `delivery-uncertain`.
2. **2. Thinking & definition (real 089)** — S3, S4:
   - `idea`: Real `089 Dude Canvas Redesign` open in Center — Visual Timeline at `Captured`, full `What you asked for`, **Recorded Open Questions (2 answered, 9 unanswered)** & **Assumptions** clearly separate from Inbox, direct actions **Define feature** / **Ship feature** / **Keep brainstorming**.
   - `define-action`: Clicking **Define feature** runs the direct session-send lifecycle (`Sending → Dude is defining… → Guardrail checkpoint`).
   - `guardrails`: Normal guardrail checkpoint (`"This is a normal checkpoint, not an error."`) with **Accept / Edit / Reject / Skip** showing exact persistence consequences.
   - `redefine`: Re-definition diff preview (`kept / changed / dropped / new` by durable task key) with hard pause on dropping a non-open task.
   - `resolved`: Real resolved idea (e.g., `046`) showing `Resolved without implementation` timeline branch and direct **Reopen idea** action.
3. **3. Active workspace (Ship, Work, Blockers, Design, Tracked, Inbox)** — S5, S6, S7, S8, S12:
   - `workbench`: Workbench grouped by **Workstreams (Dependencies)** showing the **Canvas Redesign & Delivery** workstream (`067 ✓` + `085 ✓` → `089 ◐` → `087 ○`) with inline segmented bars + switcher to `Stage` / `Domain & Kind` / `Lane` + `List` / `Board` / `Map`.
   - `ship-plan`: **Ship** declared-prerequisite plan approval (`088`/`094`) with interactive SVG Prerequisite Graph showing requested vs unrequested features, skipped completed prerequisites, and explicit plan approval before starting.
   - `work-active`: Item `097` (illustrative in-progress) with Lifecycle Timeline, interactive **Task & Phase Flow Diagram (SVG DAG)** (`T001 ✓ → T002 ◐ → T003 ○`), task filters (`All / Open / In progress / Blocked / Done`), and full canonical task instruction + writers list.
   - `blocked-rejection`: Item `094` (illustrative blocked) showing **Review Rejection & Revision Loop Diagram**, typed blocker (`spec-gap`, plus examples of `test-failure` & `external-dependency`), and direct **Report a problem** (Flag) action + **Terminal stop** state (`Run ended; task remains in progress` with fresh-admission note, NO fake Resume).
   - `tracked-beads`: Tracked Execution scenario showing `Tracked · Beads (live authority)` vs `tasks.md (one-way mirror)`, Beads Epic grouping, and `No ready Beads work` stop rule.
   - `inbox`: All 6 Inbox classes (Clarification, Scope choice, Design review, Permission, Host observation, Getting started) with **Why you / What it unblocks** ABOVE the form, Receipt Lifecycle Stepper, **`Save as idea`** on Getting started, plus **History** tab showing `Accepted`, `Applied`, `Declined`, `Deferred`, `Stale`, `Cancelled`, `Delivery uncertain`.
   - `design-review`: Item Design section (`design_status: proposed`, canonical mock + preserved rounds 1–4 variants, sealed feedback history, Design Loop & `design-gap` diagram) → Full-Canvas **Review** focus mode with ALL shipped tools (**Save markup**, **Restore recorded view**, **Comments & geometry**, **Overall notes**, **Element targeting**, **Direct drag/move & resize** of box annotations, **Send annotations** vs separate exact-revision **Approve**).
4. **4. Completed & closeout (real 097 + 094)** — S9:
   - `closeout`: Real `097` completed — Visual Lifecycle Timeline with recorded Nov 30 dates, separated sections for **Task completion (3/3)**, **Attributed verification & independent review**, **Feature close**, **Delivery closeout** (freshly observed branch/worktree, PR/commit links, optional unexecuted cleanup, retained learning), and **Rubber Duck Retrospective** (`retrospective.md` advisory observations — clearly non-gating).
5. **5. Team, Memory & maintenance (real 19/38/20/69)** — S10, S14:
   - `specialists`: Collapsible **Team Coordination Map (SVG)** + searchable 19 Specialists + **Import an agent or skill (073)** flow (source → permission in Inbox → written/uncertain receipt).
   - `packs`: Searchable 20 Packs with Installed/Available, Use case, Source filters, Reload packs, and clickable **Preview → Confirm → Result → Show in Installed** dialog.
   - `memory`: Searchable 69 Memory entries grouped by Guardrails/Decisions/Lessons/Context, scoped change box naming the exact entry, direct Send.
   - `maintenance`: Settings → Pack sources (Add/Remove/Reload), Accounts (GitHub sign-in scoped to HTTPS pack reads), About & updates (clickable preview-confirm with optional `Also update installed packs`), plus contextual chat-command guide for S14 (Status, Beads sync, Diff, Self-check, Lint, A2A).
6. **6. Appearance & host themes** — S11:
   - `appearance`: Settings → Appearance with **sticky actual-sized right-pane live preview** (work row + segmented bar + timeline + Inbox snippet + prose), Dude / Strata / Clearline / GitHub app (observed 085 light & dark), Theme vs System font toggle with honest fallback disclosure, Text size 13/14/16, Density Comfortable/Compact, and Host frame toggle.
   - `compare`: Side-by-side full-height Theme Comparison (Dude, Strata, Clearline, GitHub app observed, Paper, Fluent Classic — light and dark).
7. **7. Workbench v2 comparison (mock-only)** — S13:
   - `compare-v2`: Dedicated side-by-side decision story walking one illustrative defect ("Session drops on wake") through **Current Dude** (Capture / Bounded fix → Feature → Phases & Tasks, `depends-on:` prerequisite) vs **Workbench v2 proposal** (Bug → Triage checklist → Linked feature under Epic `bd-7qk2`, blocked-child rollup explained plainly at parent, proposed editing authority boundary). Local step buttons walk Intake → Planning → Execution → Evidence.

## 5. Verification Bar (Run Before Returning)

Run headless Chromium (`/Applications/Chromium.app/Contents/MacOS/Chromium`) via CDP (Node 24 built-in WebSocket, `Emulation.setDeviceMetricsOverride`) and report exact numbers:
- All 7 scenarios and interactive flows (keyboard + pointer, focus restore, Escape stack, direct send simulation, Inbox Save as idea & receipts, Review direct drag-move & resize + Save markup, Workbench Group-by switches + List/Board/Map node clicks, Team/Packs/Memory search & filters, Appearance live preview, Refresh button).
- Viewports: 1440×900, 1280×800, 760×900 (drawer vs docked nav), 420×800, 280×450 DPR 2 (200% reflow). Zero horizontal overflow or clipped text.
- WCAG AA rendered contrast across Dude light/dark, Strata light/dark, Clearline light/dark, GitHub app observed light/dark — including inside ALL SVG timelines, diagrams, and segmented bars!
- Target sizes >= 24×24px in BOTH Comfortable and Compact densities.
- Focus never obscured; no console errors.
- Anti-vibe checks: 0 gradients, 0 `backdrop-filter`, 0 uppercase/letter-spacing in Dude theme, 0 row/pane shadows, 0 emoji, saturated jade accent <= 5% of pane pixels (low-chroma selection fill reported separately), readable grayscale screenshots, clean forced-colors pass.
- Capture and visually inspect screenshots across all 7 scenarios (1440, 760, dark, grayscale, forced-colors, Appearance live preview, and SVG diagrams) into `F5/screenshots/`.

## 6. Hard Constraints

- Write ONLY inside `F5/` (`/Users/eg/.copilot/session-state/087656e2-75a1-404f-9968-2ce1c1b57c00/files/dude-canvas-r5/`).
- Never modify rounds 1–4, the repository, `.dude/`, or `/Users/eg/work/myGHCapp`. Run no git.
- Single self-contained HTML file `F5/dude-canvas-r5.html` with strict CSP (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'`), no network calls, no remote fonts, no storage APIs. Keep file size reasonable (aim <= 850 KB).
- Delete all `/tmp` Chromium profiles and temp files when done.
