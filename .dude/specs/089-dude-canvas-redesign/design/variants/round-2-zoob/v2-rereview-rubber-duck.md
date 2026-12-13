# Rubber Duck re-review of round 2 (v2), verbatim

Reviewer: built-in rubber-duck agent (fresh instance), dispatched by the coordinator on 2026-12-08 for independent re-review after the reviser's round 2. Subject: `dude-canvas-zoob-v2.html` (SHA-256 e7b76967c05d81491e29596d53c790409f92b4d8ec790dea890366b97d6333b5).

## Verdict

V2 is suitable as idea 089's **brainstorm-stage candidate**, but **REJECT for design approval**. The principal navigation and focus repairs work; the builder's blanket reflow and contrast claims do not. Review becomes unusably cramped at 280x450, search highlights fail contrast, and the 089 failure-state presentation contradicts itself. The prose is not approval-ready either: explanatory copy displaces the work, and incomplete request coverage still produces an unjustified "nothing waiting" claim.

## Finding status table (1-12)

Evidence below combines fresh Chromium probes, supplied screenshots I inspected, and source inspection.

| # | Finding | Status | Fresh evidence |
|---|---|---|---|
| 1 | Palette keyboard access and complete discovery | Resolved | Tab reaches both filter groups, Results, and Close. Keyboard activation of "Show all 104 in Work" produces 104 unique records. Esc returns focus to the finder. |
| 2 | Header reflow at 200% | Partially resolved | No horizontal command-bar overflow at 280px. However, the stress-title command bar becomes 170px tall, and persistent chrome consumes the usable viewport. |
| 3 | Pane budget | Resolved | At a 1080px frame, collapsed navigation leaves 1032px and docks evidence; expanded navigation leaves 872px and undocks it. The duplicate work sidebar is gone. |
| 4 | Competing working-context models | Resolved | No document tabs, breadcrumbs, or Overview inspector. Typing `089` leaves Working on `097` unchanged; Clear restores All records and finder focus. |
| 5 | Click result and return navigation | Resolved | One click opens Now. Back preserved 4380 -> 4380 scroll position, All scope, and focus on record `087`. Narrow task inspection also moves and restores focus correctly. |
| 6 | All request forms expanded | Resolved | One response form is rendered. Distinct fact/scope drafts survive switching requests and resizing to 560px. Scope and owner sit immediately above the response area. |
| 7 | Review inspector and simulated tools | Partially resolved | Drawer trapping/Esc restoration, pointer box drawing, corner positioning, and keyboard movement work. But the artifact starts below the footer at 280x450; see B1. |
| 8 | Reliability states hidden or absent | Partially resolved | Conflict, disconnection, uncertainty, and coverage fixtures exist; disabled actions have reasons. The 089 headline bypasses freshness, and partial request coverage still produces false certainty. |
| 9 | Host-following appearance | Partially resolved | Host-context fixtures now demonstrate typography, palette replacement, and one host-owned "Dude" title. The reported 4.54:1 muted pairing is reproducible, but search-highlight composites fail. Actual host behavior remains unverified. |
| 10 | Identifiers crowd out titles | Resolved | Numbers accompany wrapping titles; slugs occupy secondary lines. Accessibility-tree row names contain identity, status, and progress. Healthy 089 fixtures show the correct recorded classifications and exact-item requests. |
| 11 | Raspberry carries too many meanings | Resolved | Light/dark Needs you views now use neutral explanations and counters, explicit Blocking/Advisory text, and one primary response action. |
| 12 | Fluent density mapping understated | Partially resolved | Overrides and a density switch are documented. However, "comfortable uses Fluent unchanged" does not match the rendered button typography or tab heights. |

## Spot-checks

All live checks used the supplied v2 HTML, whose SHA-256 matched the requested revision. Chromium 157.0.8103.78 used CDP viewport metrics, including 280x450 at DPR 2, not `--window-size`.

| Claim | Result | Evidence |
|---|---|---|
| Normal palette Tab order | Pass | Input -> Result type -> Show -> Results -> Close -> Input; reverse traversal also worked. |
| "Show all 104" | Pass | Results focused, six Down presses, Enter: Work mode contained 104 unique records; End reached the final record. |
| One-click Now and preserved return | Pass | Record `087` opened directly; Back restored scope, scroll 4380, and the same row's focus. |
| Narrow task-detail handoff | Pass | At 560px, detail followed T001, focus moved to `tdet-h`, and Close returned to T001. |
| Separate request drafts | Pass | `FACT draft alpha` and `SCOPE draft beta` remained separate; the fact draft survived resizing. |
| Review drawer and tools | Pass, bounded | At 768px, Tab/Shift+Tab stayed inside the drawer and Esc restored Comments focus. At 1440px, drawing increased annotations 3 -> 4; Left moved the parked tools 16px. |
| Target sizes | Pass, sampled | 184 interactive targets across eight screens at 1440px had no dimensions below 24px. This is not verification of the builder's entire 476-target matrix. |
| Disabled-action explanations | Pass, sampled | Uncertain Send/Defer referenced the uncertainty notice. Disconnected Submit/Save were disabled; Cancel remained usable and retained the draft. |
| No clipping/reflow problems | Fail | Root horizontal overflow was absent, but Overview showed no row text and Review's artifact began below the footer at 280x450. |
| App-light contrast | Partial | Selected muted text measured 4.537:1; highlighted search text fell to 3.829:1. |

No real-host smoke or screen-reader run was performed. Both mock hashes and repository state remained unchanged; the temporary browser closed and its scoped profile was removed.

## New issues

### Blocker

**B1. Review loses its usable artifact viewport at 280x450.** With the mock-control strip hidden, the artifact starts at y=423.6, while the footer starts at y=416.0. Its 339px horizontal toolbar also exceeds the 232px content width. With the strip present, the viewport budget is worse. This is not an acceptable "no page overflow" pass: the page contains controls, but barely any usable review surface.
- Evidence: fresh `screen=7`, 280x450 probe; v2 Review layout CSS, lines 509-522.
- Fix: compact or disclose secondary chrome and bound the tools independently of artifact scrolling. Reuse today's stable Review-stage and wrapping-tool treatment rather than shrinking the artifact area to accommodate every persistent control; see production `src/extensions/dude/frontend/styles.js` lines 1085-1139.

### Majors

**M1. Overview prioritizes explanations over showing work.** The coordinator's observation is correct. At 280x450, the first row starts at y=453.8, below the footer at y=416.0. Even after hiding the mock strip, its title starts below the footer. Separately, repeating a stress-length selection in the persistent finder consumes approximately 170px before destination content.
- Evidence: fresh geometry probes and `screenshots-v2/s01-overview-dude-light-280x450-dpr2.png`.
- Fix: follow GitHub Primer's list-first hierarchy: compact counts near Show, contextual closed-work guidance, and expandable help. Keep a compact selected identity in the narrow command bar; retain the full title in Now and its accessible name. Unbounded duplication is not required to avoid information loss.

**M2. Search highlighting breaks AA contrast in every appearance.** Open Find work and type `dude`. Highlighted secondary text inherits muted foreground over a new colored background: dude-light 4.35:1, dude-dark 3.04:1, app-light 3.83:1, app-dark 3.51:1. Dark selected result-type counts also fall to approximately 4.43:1 because of their opacity.
- Evidence: fresh computed-color/compositing probes; v2 highlight rule line 657, count opacity line 195.
- Fix: give search highlights an explicit contrast-safe foreground/background pairing. Test rendered highlight, selected, hover, and opacity combinations, not only the adapter's base surface set.

**M3. The new state matrix still presents unknown information as established.** With `screen=2&wording=089&state=first-load`, the header says Completed, while Lifecycle and progress and Selected record say Stage unavailable. The 089 branch bypasses the current-read check. With `state=requests-unconfirmed`, Now says "No current owner-qualified preview request is waiting", although coverage is partial and no inline uncertainty notice qualifies that statement.
- Evidence: fresh state probes; v2 headline branch line 1604, preview eligibility lines 1295-1300. The latter preserves existing copy, but fails the promised uncertainty demonstration.
- Fix: apply the same coverage/freshness decision to headline and report. Keep historical facts inside the labeled last-complete-read block. Say request status cannot be confirmed beside the affected content, rather than asserting absence and relying on the footer.

**M4. The proposed global `/` shortcut lacks an accessibility escape.** Textarea and search-field exceptions work, but `/` also activates from an Overview row. There is no off, remapping, or component-focus-only option. Protecting text inputs does not satisfy WCAG 2.1.4 Character Key Shortcuts.
- Evidence: fresh key-event probe; v2 document-level binding line 2614.
- Fix: remove the global character binding, restrict it to finder focus, or provide an off/remapping mechanism. Keep clickable access. Host-conflict validation remains a separate requirement.

### Minors

**N1. The density comparison misrepresents "direct Fluent" fidelity.** Comfortable medium buttons measure 32px, but their text is 12.498/14.998px, essentially identical to compact, not the advertised 14/20px. Settings tabs measure 40px in both densities, despite the stated 32px Fluent-small mapping.
- Evidence: fresh computed-style probes; v2 button CSS line 170, mapping claims lines 2213-2216.
- Fix: make comfortable demonstrate the stated Fluent geometry, or explicitly document its remaining departures.

**N2. Narrow pack-search results stop before revealing their details.** At 560px, searching `writing` and opening the `newsroom` result navigates to Available with that pack selected, but no details appear; focus lands on Settings. Another row activation is needed.
- Evidence: fresh interaction probe; v2 pack-result route line 2159.
- Fix: route through the same narrow details-opening/focus path as selecting the pack row. Operations should remain in that details pane.

## Departures C1-C8

| Departure | Judgment | Reason |
|---|---|---|
| C1 Untitled command bar | Recommend | VS Code panel-view convention fits: the host already supplies "Dude"; duplicate branding wastes constrained space. |
| C2 Unified search dialog | Recommend with change | GitHub-style global search is coherent, but opening a result should reveal its destination consistently, including narrow pack details. |
| C3 `/` shortcut | Recommend with change | Retain only with WCAG 2.1.4 off/remap/focus behavior and host validation; familiarity alone does not establish accessibility. |
| C4 Overview preserves position | Recommend | GitHub issue-list and Outlook return-to-list conventions fit; scope, scroll, and row-focus restoration were verified. |
| C5 Needs you master-detail | Recommend | Outlook reading-pane/Fluent list-detail conventions reduce competing forms while keeping request-bound drafts and identity. |
| C6 Neutral rail count | Recommend | GitHub Counter convention fits; include advisory requests and preserve the accessible blocking/advisory breakdown. |
| C7 Docked Review inspector | Recommend with change | Fluent inline/overlay drawers fit, but the artifact viewport and tools must remain usable at the required narrow size. |
| C8 State beside content | Recommend with change | Fluent inline MessageBar feedback is appropriate; apply uncertainty consistently to headlines, retained facts, and request absence claims. |

## Round 1 vs round 2

Round 1 still does better at exposing several open records and previewing captured intent without leaving the work list. Those are legitimate workbench advantages, but no supplied use case establishes their value inside this side panel. Round 2's single working context, direct row-to-Now navigation, and verified return behavior require fewer competing navigation concepts. Keep Round 1's ruled surfaces, monospace identities, and outline chips; retain tabs or a wide preview only if the user identifies actual cross-record comparison work.

## Must change before design approval

- Blocker B1: restore a usable Review artifact viewport at 280x450 in both densities.
- Major M1: make narrow Overview content-first and bound the persistent selected identity.
- Major M2: correct highlighted-search and faded-count contrast.
- Major M3: make headline, report, and request uncertainty agree.
- Major M4: resolve the global character-shortcut accessibility requirement.

Rerun the affected interaction, geometry, state, and contrast checks afterward. The baseline, first-slice scope, and exact material departures still require the user's decisions; the mock-only 089 switch is not approval of those concepts or wording.

## Questions for the user

1. [089 Q1] Which outcome should the first slice improve first: finding work, understanding the next step, answering requests, or visual comfort, and on which screen?
2. [089 Q2] Do you need multiple records open simultaneously? If so, what actual comparison or switching task justifies Round 1's tabs/preview over Round 2's single-context return model?
3. [089 Q3] Should the first slice include neutral wording, classification, shared stage, and Waiting for you, or settle visual/navigation direction first?
4. [089 Q2] Do you accept the host-following screenshots replacing Zoob's warm palette and raspberry with host colors/fonts, or is that visual identity essential? The latter would require revisiting 085's appearance contract.
5. [New] Which density should be the default approval target: Zoob compact 13/28, or an accurately rendered Fluent comfortable 14/32, with host text sizing still followed?
