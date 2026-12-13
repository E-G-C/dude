# Rubber Duck critique of the round-4 plan (r1), verbatim

Reviewer: built-in rubber-duck agent, dispatched by the coordinator on 2026-12-09 before any round-4 build. Subject: `round-4-plan.md` (r1). File references below are to that plan, `ref/` in this folder, `/Users/eg/work/myGHCapp`, and the repository.

## 1. Verdict

**REJECT this revision as build-ready.** The GHCapp shell, flat rows, and retained jade palette follow the user's preferences, but the Workbench mixes incompatible models and the narrow-panel behavior remains contradictory. The 720-1079px adaptation is defensible, but "the host is narrow" is not sufficient justification for permanently spending 240px on navigation. The prose is concrete; its claims about epic rollups, package stages, and completion evidence need correction.

## 2. Issues

### Blocker

**B1. The proposed hierarchy misrepresents Dude's model.**

**Evidence:** Section 3.2 equates an epic with a feature declaring `depends-on:`; section 4.3 calls the prototype's rollup "067's shared stage rule." 094 (`.dude/specs/094-epic-continuity/spec.md`) explicitly says a dependent feature does not automatically acquire an Epic classification. Its shared-outcome target retains its own tasks and combined check. The prototype instead models parent/child Beads issues.

**Impact:** A visually convincing mock could teach false containment, ownership, and completion semantics. A prerequisite can serve several targets; it is not necessarily somebody's child.

**Fix:** Show ordinary target features and explicit **Depends on** relationships. Preserve each target's own stage and completion condition. Either translate Sample into that model or label it **Workbench v2 product proposal**, clearly distinguishing a different model from different data. Use 067's actual stage rule (`.dude/specs/067-work-type-presentation/spec.md`) throughout.

**B2. The width and maximization contract is internally incomplete.**

**Evidence:** At the proposed defaults, a 900px panel leaves approximately 659px for the center; 760px leaves 519px. The Inspector's stated 340px minimum cannot fit the required 280px reflow case. Two lines of 14px text already exceed a 35px row before padding. Board offers "Maximize," although only Inspector maximization is defined. Review uses maximization even though GHCapp's implementation (`/Users/eg/work/myGHCapp/src/shell/layout.ts`) only maximizes docked hosts.

**Impact:** Builders must invent the behavior precisely where Canvas is used most.

**Fix:** Make minima docked-only, clamp drawers to available width, and allow content-driven row heights. Start with GHCapp's **both-drawers-below-1080px** behavior unless a same-content comparison demonstrates that two panes work better. Define Review separately as a full-Canvas focus mode, including compact widths. Define what Board's Maximize actually does.

### Major

**M1. Find no longer finds the work users need.**

**Evidence:** Sections 3.2 and 9 restrict Find to Navigator lists. Those lists contain the 11 captured items, while 87 completed and six closed records remain in the center.

**Impact:** Finding completed item 097 now requires manually exploring collapsed sections. Round 3's work filter has been lost; this does not require universal search.

**Fix:** Retain one Workbench filter across all 104 records by number, title, and slug. Reveal matching collapsed groups and preserve filter, expansion, scroll, and focus on return. Navigator items should be shortcuts, not a second incomplete backlog.

**M2. The Inspector loses the request itself while retaining its administrative machinery.**

**Evidence:** Section 3.4 lists identity, Next, package progress, phases, blockers, evidence, and files, but omits the captured description. Round 3 showed "What you asked for"; the prototype retains notes, parent navigation, and "Where this item appears."

**Impact:** Captured 089 has no package excerpt to compensate. Users can inspect process without understanding the requested outcome. Task selection also lacks an explicit parent/package context.

**Fix:** Restore the description near the title and Next action. Show the selected task's durable key and parent feature. Add compact relationship and "Show in Backlog/Board" links. "Files" should not replace **Stored as**: the latter explains field ownership and authority, not merely file locations.

**M3. The available log extracts cannot support the promised evidence/detail presentation.**

**Evidence:** Recent activity (`dude-data/recent-activity.json`) contains first-sentence extracts capped at 240 characters. The shown 097 close extract records settlement, not its test results. Nevertheless, section 3.4 promises expandable full text and "Completion evidence." Milestones (`dude-data/milestones.json`) can use the last parsed event when no close event was parsed.

**Impact:** Attribution does not turn a settlement notice into verification evidence, or an arbitrary last-event date into a completion date.

**Fix:** Call these **Recorded completion notes**. Show source, event kind, date, and an explicit excerpt indicator. Read the original event when promising full text. Do not invent structured test/review results or reuse milestone fallback dates as completion milestones.

**M4. Important qualifications disappear when their containing chrome disappears.**

**Evidence:** Unknown request coverage moves from round 3's visible attention line into a Navigator tooltip. Sample proposals are marked in column headers; the Inspector can obscure those headers. The footer retains a December 6 read time although task and activity snapshots were read December 9.

**Impact:** Compact layouts and maximized Review can look authoritative while hiding whether data is unavailable, illustrative, or historical.

**Fix:** Keep request unavailability visible without hover. Preserve an in-frame Sample/Proposed qualification in drawers and maximized views. Identify snapshot scope and read time where relevant. Removing repeated dashed chips is correct; removing their meaning is not.

**M5. Keyboard support needs transition rules, not just a list of supported keys.**

**Evidence:** Section 3.1 covers divider keys and basic modal dismissal, but not selection-versus-focus, Navigator-to-Inspector transitions, nested sheets, or resizing across breakpoints. A one-pixel divider is specified visually without a hit-area or accessible-value contract.

**Impact:** Opening details can trap or strand focus, particularly when the originating row lives inside a Navigator drawer that has just closed.

**Fix:** Specify:
- Named regions and direct ways to reach main content and details.
- Roving keyboard navigation for the backlog; arrows navigate without unexpectedly opening modals.
- Enter opens details; dismissal restores the originating row or a defined fallback.
- Only the topmost overlay handles Escape; drafts survive dismissal and reflow.
- Named vertical separators with current/minimum/maximum values, adequate hit areas, and a single-pointer non-drag resizing alternative.

Do not copy the prototype's `N` shortcut. Disclosure controls must appear on keyboard focus, not only hover.

### Minor

**m1. Navigation and demonstration scope exceed the decisions being tested.**

**Evidence:** Knowledge becomes a destination because 69 entries exist, without a distinct user journey. The Navigator duplicates all captured work and adds empty groups. Twelve screen presets overlap, while separate Screen, Workbench data, and Real/Busy-day controls permit confusing combinations.

**Impact:** Review becomes a tour of controls rather than a judgment of the shell and Workbench.

**Fix:** Keep Knowledge inside Team for this round. Collapse or omit empty shortcut groups. Merge overlapping screen presets into flows and use one coherent scenario selector. Keep layout state in memory; no preference-endpoint work or substantial history system is needed.

## 3. Concrete edits to paste into the builder brief

1. **Use one honest work model.** Preserve ordinary target features, declared prerequisites, canonical tasks, and lane-specific authority. Dependencies are not exclusive parentage. Prerequisite completion never completes the target automatically. Label any alternative epic/bug model as a separate product proposal.
2. **Use GHCapp's compact behavior as the initial baseline.** Below 1080px, both side panes become drawers. Compare the proposed two-pane alternative at 760px and 900px using identical content before selecting it. Use component width, not Canvas width, for column visibility and wrapping. Docked minima do not apply to compact content.
3. **Make Review full-Canvas at every width.** Temporarily hide navigation and the work list; preserve request, revision, annotations, draft, and return location. Define a visible return action. Do not rely on docked-host maximization to implement this.
4. **Restore Workbench discovery and context.** Filter all 104 records. Preserve exact record identity; lifecycle numbers are not unique (the snapshot contains three 089 records). Keep row identity, stage, and progress visible in compact layouts. Give Board an explicit scope and a way to show a selected completed feature's tasks rather than making them disappear implicitly.
5. **Restore useful Inspector content.** Include the captured description, selected task's parent context, relationship links, and a compact source/authority disclosure. "Package progress" must not introduce a second lifecycle. Preserve the prototype's "Where this item appears." Reuse Activity for recent changes. If Triage remains, show its checklist and acceptance consequences in Sample only; do not make those new Dude gates.
6. **Keep authority and provenance visible.** Existing capture, request, Review, and pack actions retain their current semantics. Proposed interactions never fake sends, saves, assignments, or acceptance. A problem-reporting shortcut may open the existing plain-description capture; it must not silently assign classification or create a separate bug record. Keep Sample, unknown request coverage, source dates, and excerpt limitations visible in the active pane.
7. **Build six reviewable flows, not twelve independent compositions.** Workbench real; Workbench sample with Backlog/Board/Triage states; Needs you -> Review; Team with Knowledge; New idea; Appearance. Keep theme comparison outside product navigation. Retain the failure states. Use only in-memory layout/selection/draft state; defer product persistence and Back/Forward history.
8. **Make section 6 address these additional round-3 tells:**
   - **Centered dashboard islands:** broad outer gutters and a capped content area rather than content fitted to each pane.
   - **Container-on-container treatment:** the item's disclosures and metadata are individually rounded floating tiles, beyond the already-listed work-card grid.
   - **Manufactured hierarchy:** singleton headings such as "Coordinator 1," repeated count furniture, and excessive framing around small amounts of content.
   - **Process repetition:** identity, stage, journey, situation sentence, and empty metadata repeatedly explain the same state.

   These are visible in round 3's Work (`r3-s01-work-real-dude-light-1440.png`), 089 (`r3-s03-item-089-dude-light-1440.png`), and Team (`r3-s07-team-dude-light-1440.png`) screenshots. Require visual comparison with GHCapp, not merely CSS bans. Gradients and glassmorphism are not the problems demonstrated by these screenshots.

## 4. What is good and must be kept

- GHCapp's system typography, restrained icons, tinted navigation, flat selection, and thin pane boundaries, combined with round 3's jade.
- Navigator / work surface / Inspector roles. Recreating GHCapp's interchangeable app-host architecture is unnecessary.
- Real repository and labelled illustrative scenarios. The separation is useful once their model differences are explicit.
- Read-only workflow fields, exact command disclosure, working Copy fallback, and unchanged request/approval semantics.
- Workspace activity as a quiet wide-layout fallback. Label its scope; do not let it replace an active response or consume a permanent narrow column.

## 5. Questions only the user can answer

1. At 750-900px, is persistent navigation worth losing roughly 240px of working space, or should navigation fold away as it does in GHCapp?
2. Is workbench v2 inspiration for presentation, or do you also want its different product model (separate tracked epics/bugs, triage, and human editing) explored explicitly?
