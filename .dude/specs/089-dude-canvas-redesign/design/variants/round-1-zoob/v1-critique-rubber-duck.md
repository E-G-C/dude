# Rubber Duck critique of round 1 (v1), verbatim

Reviewer: built-in rubber-duck agent, dispatched by the coordinator on 2026-12-08 at the user's /rubber-duck request ("do an adversarial but constructive critique"). Subject: `dude-canvas-zoob-v1.html` (SHA-256 87c7d0419e2faf798b2f7662d00ff9e3d94bb6349b25a5947da9e0e216988479).

## 1. Verdict

**REJECT v1 as an approval-ready redesign.** The Zoob visual language is recognizable, but the mock also imports a standalone application's multi-document workspace into an embedded panel and changes existing Canvas behavior. Realistic widths expose hidden interaction results, while keyboard access and 200% reflow have concrete defects. Copy is mostly plain, but the added selection language is ambiguous; this remains brainstorm material for idea 089, not an answer to its three open questions.

I viewed all 33 supplied screenshots, inspected the HTML and relevant production source, and reran source-level interaction probes and contrast calculations. Browser layout, embedded-host shortcuts, and a complete accessibility pass were not rerun. No mock or repository files were changed.

## 2. Findings

### Blockers

**1. The palette fails keyboard access and complete-list discovery.**

- **Evidence:** The key handler (v1 lines 2046-2055) intercepts both Tab and Shift+Tab to cycle result categories. Repeated Tab never reaches **Show Open/Closed/All**. Separately, result limiting (v1 lines 1576-1587) displays only 99 of 104 work results in Work/All; "Show all 104" still displays 99.
- **Impact:** Essential controls are unavailable through normal keyboard navigation, and "Show all" does not show everything. A clean accessibility scan missed behavioral failures.
- **Fix:** Restore ordinary Tab traversal inside a properly managed dialog. Make scope controls keyboard-reachable and remove the 99-result ceiling. Exact searches reaching omitted records do not excuse broken full-list discovery.

**2. The header cannot reflow at 200% in a typical narrow panel.**

- **Evidence:** The header CSS (v1 lines 205-257) requires at least **317px before the "Dude" text**, even after narrow-mode reductions. A 560px panel at 200% corresponds to approximately 280 CSS pixels. The enclosing application hides overflow.
- **Impact:** Controls must overflow or be clipped. This contradicts the required reflow behavior; it is not merely missing screenshot evidence.
- **Fix:** Introduce a genuinely compact command bar: navigation, Find work, and essential actions only. Remove duplicate Settings access and unnecessary pane toggles. Test the equivalent **280x450 CSS-pixel viewport**, including a selected long title.

### Major issues

**3. The pane budget is wrong for the actual host.**

- **Evidence:** The pane dimensions and breakpoint (v1 lines 229-257) reserve 48px + 252px + 300px at 1080px. That leaves **480px for the center, 416px after document gutters**. At 560px, the document gets 448px. Making the panel wider can therefore make its primary content narrower.
- **Impact:** A breakpoint borrowed from 052 no longer fits after adding another sidebar. The 42px header, 36px tabs, 36px breadcrumbs, and 26px footer also consume 140px before destination-specific controls.
- **Fix:** Remove the duplicate work sidebar. Retain 052's compact command/status structure and 062's expandable labeled rail. Dock detail at 1080px only when the remaining content width supports it.

**4. One working context has become several competing models.**

- **Evidence:** Overview (01-overview-light-1440.png) simultaneously shows two record tabs, a highlighted 089, a record inspector, and "Nothing is selected." It also offers a title-bar finder, another work search, sidebar scopes, toolbar scopes, status facets, and a status dropdown.
- **Impact:** Users must distinguish preview selection, Working on, open tabs, and browsing scope. Closing-document behavior is new product state without a demonstrated need. Status breadcrumbs additionally present a filter as hierarchy.
- **Fix:** Keep one Working on selection and one finder. Remove record tabs and duplicate discovery controls. Present status as metadata, not ancestry, and retain one clear return to Overview.

These departures are listed in Design notes C; they are not silent. However, listing them does not justify them or make the opening "behavior stays the same" claim accurate.

**5. Single-click selection hides its own result below 1080px.**

- **Evidence:** A source-level probe at 560px confirmed: clicking 089 changes the highlight but leaves the destination at Overview and Working on empty. The inspector moves below the list. The 560 screenshot (01-overview-light-560.png) shows no visible inspection result or opening instruction.
- **Impact:** A normal click appears ineffective. With 93 closed records, the result can be much farther away. Task inspection similarly opens the lower panel without the production implementation's explicit detail-focus handoff.
- **Fix:** Restore **click or Enter -> Now** consistently. Below 1080px, place task detail near its selected task and move focus to it; closing must return focus to that task.

**6. Needs you expands the entire response workload at once.**

- **Evidence:** Needs you (05-needs-you-light-1440.png) renders six request forms plus a receipt. Generated content contains 23 buttons, four textareas, and three selects. At narrow widths, explanations stack while the identity inspector moves below everything.
- **Impact:** Multiple primary actions compete, long forms bury other requests, and the prominent work selection can name 097 while the response concerns 089. The forms are correctly bound per request; the concern is human context, not demonstrated misdelivery.
- **Fix:** Use a single-open accordion or master-detail view. Keep the friendly record identity and owner directly above the active response. Preserve separate drafts and show other requests as compact summaries.

**7. Review's inspector relocation is unsuitable for narrow panels.**

- **Evidence:** Review (07-review-light-1440.png) spends 252px on request navigation. Below 1080px, Comments and geometry follows the review surface rather than using today's overlay drawer (src/extensions/dude/frontend/review.jsx lines 818-833). Opening Comments can scroll the mock out of sight.
- **Impact:** Editing geometry becomes detached from seeing its effect. The mock also advertises drawing and tool movement without pointer-drawing handlers; all corner-position choices execute the same reset action.
- **Fix:** Keep the existing overlay inspector at narrow widths; consider docking only when space permits. Remove the request sidebar while reviewing. Make demonstrated tools work or explicitly identify their simulation limits rather than implying completed actions.

**8. Healthy-state styling hides the reliability design.**

- **Evidence:** The status renderer (v1 lines 1173-1181) hardcodes current freshness and connection. Narrow CSS hides those segments. A refresh spinner and known-empty inbox exist, but there are no usable fixtures for conflicting reads, partial request coverage, disconnection, or uncertain delivery.
- **Impact:** The design does not demonstrate how retained old data differs from current data, why actions are unavailable, or when retrying would be unsafe.
- **Fix:** Add mock-only state presets using existing notices. Include the exact conflict message, unavailable sources, disconnected-with-draft, confirmed-empty versus unconfirmed requests, and delivery uncertainty. Failure information must appear beside affected content/actions, never only in hideable footer segments.

**9. Host-following appearance has not been designed or evaluated.**

- **Evidence:** Turning on Follow GitHub app theme only produces a fallback notice. The real theme adapter (src/extensions/dude/frontend/theme.js lines 509-558) follows supplied colors, fonts, and text sizes. No screenshot shows the surrounding GitHub app.
- **Impact:** Warm-paper/raspberry compatibility with the host is unknown, not proven bad. The mock currently demonstrates ordinary Zoob light/dark only. Ctrl/Cmd+K compatibility is likewise unresolved; its handler captures the shortcut globally.
- **Fix:** Add clearly labeled host-theme fixtures and surrounding host context. Preserve Zoob's hierarchy while allowing followed colors and typography to change. Keep clickable Find work access; do not promise the shortcut until host-specific validation follows automated checks.

**10. Redundant identifiers truncate the information people need.**

- **Evidence:** In wide Overview (01-overview-light-1440.png), titles truncate while their slugs consume the same line. A separate number column further reduces title space.
- **Impact:** The nominally spacious layout is harder to scan than the compact one. Its secondary-text budget is already consumed before 089 introduces quiet classification words.
- **Fix:** Put the number back beside the title in Name. Allow titles to wrap; move the slug below or into detail. Reserve a quiet secondary line for recorded classification, with nothing shown when absent.

Retaining today's wording complied with the v1 brief. It does **not** demonstrate 089's neutral wording, shared stage rule, or item-specific Waiting for you presentation.

### Minor issues

**11. Raspberry is carrying too many meanings in Needs you.**

- **Evidence:** The selected card, blocking badge, current-request pill, dashed explanation box, and Send button all compete in the same view (05-needs-you-dark-1440.png).
- **Impact:** Selection, urgency, provenance, and action lose visual distinction. Zoob's dashed model-authorship treatment adds little when repeated around every agent request.
- **Fix:** Make explanations neutral. Reserve strong accent for selection and the active primary action; keep blocking/advisory meaning explicit in text.

**12. The Fluent mapping understates density work.**

- **Evidence:** Design notes D (v1 lines 1694-1703) maps components plausibly, but changing Base300 to 13px does not produce 28px buttons, 26px rows, matching line heights, or all interaction states.
- **Impact:** Treating this as a theme swap could become widespread component overriding and behavioral regression.
- **Fix:** Prefer Fluent's supported 24/32px control sizes. Document any deliberate 28px density override and map the complete typography/state tokens. Preserve existing components and state handling rather than rebuilding them to match the mock's DOM.

### Builder claim spot-checks

| Claim | Result |
|---|---|
| Contrast adjustments | Matched: light muted 5.392:1, light soft 4.609:1, dark muted 4.512:1 on the stated composite surfaces. This does not establish full WCAG compliance. |
| 560 compact identity | Confirmed: number, title, status, and progress remain visible. |
| Palette follows Show scope | Confirmed: 097 is excluded by Open and found by Closed/All. Scope access and "Show all" still fail as described above. |
| Overview click behavior | Confirmed: first click selects; Enter opens. The behavior is implemented but poorly suited to narrow layouts. |

## 3. What works and must be kept

- Genuine Zoob fidelity: ruled panes, restrained elevation, small stroke icons, monospace identities, outline chips, and the 2px selection edge. This is more than raspberry paint.
- Content-width-driven compact lists, visible lifecycle numbers, chronological ordering, and accessible row names carrying the same facts.
- Semantic separations: read-only tasks; Sent versus Accepted/Applied; annotations versus approval; Submit versus Save versus Cancel.
- The badge counts advisory requests too: the six-request fixture contains four blocking and two advisory requests. Preserve that distinction; the badge must not silently become "blockers only."
- Real capability mappings: Source and Add/import exist in production. Coordinator Log is a noninteractive provenance label, not an invented navigation link.
- The separate mock-control strip. Keep theme and fixture controls outside the proposed product UI.

## 4. Round-2 improvement plan

1. Subtract the extra workbench chrome. Follow VS Code panel views, not the entire VS Code workbench: expandable labeled navigation, one command bar, destination content, and compact health information. Remove record tabs and the duplicate work sidebar.
2. Restore one-context navigation. Follow 052/062 and GitHub issue-list conventions: one finder with Working on/Clear, click or Enter opening Now, preserved discovery position, and status shown as metadata. Fix palette keyboard traversal and complete-list access.
3. Rebuild the work-row hierarchy around the title. Follow GitHub Primer lists: number and readable title first, quiet secondary information, then status/progress. Wrap long titles instead of letting slugs compete with them.
4. Give Now a clear reading order. Follow 052's approved hierarchy and Linear's issue-detail emphasis: identity, next step, stage/progress, tasks, then supporting evidence. Keep task detail docked when it fits and adjacent in normal flow when it does not.
5. Show one response form at a time. Follow Outlook master-detail and Fluent accordion patterns. Keep scope, owner, prompt, response, and outcome together. Other requests remain visible as summaries, with drafts retained.
6. Keep Review focused on the artifact. Follow Fluent 2 drawer guidance: narrow overlay inspector, optional wide dock, no unrelated request sidebar. Show the actual reviewed artifact rather than a miniature skeleton when assessing annotation usability.
7. Apply Zoob through semantic roles and realistic Fluent geometry. Keep page/elevated/surface/soft distinctions and the verified contrast corrections. Reduce accent competition. Preview ordinary and app-following light/dark, including followed typography.
8. Add a small, explicit 089 concept fixture and failure-state matrix. Demonstrate quiet classification, one shared stage value, and Waiting for you from current item-bound requests without adding classification controls. Then check 1440x900, 768x900, 560px, 200% zoom, long titles, keyboard-only flows, refresh/conflict/unavailability, capture failures, and uncertain delivery. Complete the automated observable-flow checks before requesting host-only validation.

## 5. Questions only the user can answer

1. Which current problem should the redesign solve first: finding work, understanding what happens next, answering requests, or visual discomfort, and on which screen?
2. Should Zoob reskin the approved 052/062 workspace, or replace its navigation model? Would keeping several records open actually support something you do?
3. Should the first slice include 067's neutral wording, classification, shared stage, and Waiting for you, or settle the visual direction first?
4. Which Zoob qualities are essential: its warm palette, raspberry accent, compact density, pane structure, or all of them?
5. For everyday use, which density feels right: Zoob's 13px/28px treatment or a slightly roomier Fluent 14px/32px adaptation?
