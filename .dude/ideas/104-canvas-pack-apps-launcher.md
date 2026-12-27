---
title: Pack Apps Launcher UI
slug: canvas-pack-apps-launcher
status: defined
spec_path: .dude/specs/104-canvas-pack-apps-launcher/spec.md
depends-on: dude-canvas-redesign, pack-mini-app-contract
work_intent: create
work_domain: code
---

# Idea: Pack Apps Launcher UI

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md`. It adds a top-level collapsible left-rail section (working title `Apps`, with `Apps`, `Extensions`, and `Companions` still open) listing installed pack mini-apps underneath, a LaunchOS-inspired center icon grid with labels and live type-to-search, a right-pane app description and Dude-routing inspector, and a sample `writing`-pack Prose Polisher drag-and-drop interface.

At 2026-12-10T14:45:22Z in `089-dude-canvas-redesign`, the user wrote:

> - Add a section for "extensions" that'll be an equivalent to Github app canvas, these are small apps that follow dude's routing , these can be deployed as part of a pack. For example if a pack defines a writing styles in their agent, this small app can provide a drag/drop component for the user to drop external files to be rewriten or reviewd, that's just an exaple, the implementation cluld take inspiration from the previois macos launcher app for example https://launchosapp.com  in the case of Dude the user clocks on the left rail icon, and in hte middle rails is presented with a grid of icons with a corresponding label and in the right rail a descripton of the "app" . you could suggest a name for this feature, exmple, apps/extensions/companions..

At 2026-12-10T20:36:00Z, accompanying an annotated left-rail screenshot, the user added:

> - apps should be it's own section at the same level as work and expadable
> - installed apps should be listed under apps

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

On 2026-12-16 (chosen via Canvas Inbox receipt `d975f8be-4dc4-4ffa-a718-c0690e0f776b` `expand-104-now`), the user added:

> - When installing a pack, make installing the app associadted with it optional, the user might be interested in only installing  the skillls/agents associated with the pack and not the app

At 2026-12-16T17:42:17Z (`2026-12-16T12:42:17.234-05:00`), the user added:

> Following the pack philosophy, let’s list all available apps and their installation status rather than refreshing. Explicitly indicating app addition avoids overwriting customized skills already in the pack.

At 2026-12-16T18:41:41Z (`2026-12-16T13:41:41.460-05:00`), accompanying an annotated screenshot circling the `All | Writing` category chip row, the user added:

> - remove "all" option, and default the  view  installed.
> - Tags have limited space; for example with 20 apps and numerous tags (e.g., speech, drawing), space will run out. It’s better to remove them and keep them available only as  search topics or something

At 2026-12-16T19:08:23Z (`2026-12-16T14:08:23.987-05:00`), accompanying an annotated screenshot pointing from the `Available` Prose Polisher tile to `+ Install app` on the right rail, the user added:

> clickin on an available app should offer to install it same as the button on right rail, see anotated screenshot

## Open Questions

For definition; no answer is needed to capture this idea.

1. Which name fits the pack mini-apps launcher best: `Apps`, `Extensions`, or `Companions`? (Carried from Question 14 in `.dude/ideas/089-dude-canvas-redesign.md`.)
   Answer:
2. When no installed pack declares a mini-app, should the left-rail section stay hidden, stay collapsed with an empty state linking to pack catalogs, or stay visible without items?
   Answer:
3. Should the sample `writing`-pack Prose Polisher drag-and-drop interface ship inside the `writing` pack alongside this launcher, and which output actions (copy text, diff view, save to a new file) should it provide first?
   Answer:
4. Should the launcher grid display one flat searchable grid with optional pack filter chips, or group icons under pack headings by default?
   Answer: At 2026-12-16T18:41:41Z, accompanying an annotated screenshot circling the `All | Writing` category chip row, the user wrote: "Tags have limited space; for example with 20 apps and numerous tags (e.g., speech, drawing), space will run out. It’s better to remove them and keep them available only as  search topics or something" (alongside `- remove "all" option, and default the  view  installed.`).

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (Canvas UI half of `Features to split out from 089`, item 2, and `Diagram and launcher inspiration (Pele and LaunchOS)`). Depends on `dude-canvas-redesign` for the three-pane workspace and `pack-mini-app-contract` for manifest discovery, sandboxing, and Dude routing.

### LaunchOS Interaction Reference

Preserved from `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/research-pele-launchos.md` (SHA-256 `133b1a2ea01afdcd23afd9eebdab36c328439d96e6c103951c68bc7422ebf4e2`):

- LaunchOS (`https://launchosapp.com`) is closed-source commercial software; copy no marketing CSS or visual assets. Adapt only its interaction model into Canvas's flat Clearline and GitHub-app surfaces with zero glassmorphism or backdrop blur.
- Interaction details to carry into definition: live type-to-search across app name, owning pack, and aliases; a vertically scrolling responsive CSS icon grid (`repeat(auto-fill, minmax(Npx, 1fr))`) with icon and short label tiles; roving-tabindex 2D arrow navigation that updates the right-pane description, owning pack, and Dude-routing details; `Enter` to launch; layered `Escape` (clear search -> deselect -> close open app); and pack grouping/filtering.

### Preserved Prototype References

- Preserved Round 5 prototype (`rev4` through `rev8` collapsible `Apps` rail section, launcher grid, right-pane inspector, and `writing`-pack Prose Polisher drag-and-drop prototype): `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`), source `.dude/specs/089-dude-canvas-redesign/design/source/src/r5-apps.js`, and screenshots `.dude/specs/089-dude-canvas-redesign/design/screenshots/rev4/r5v4-apps-launcher-1440.png`, `rev4/r5v4-apps-prose-polisher-1440.png`, and `rev5/r5v5-nav-sections-apps-1440.png`.
- Round 5 `rev8` is an unapproved brainstorm prototype; production UI changes require explicit mockup approval before UI source is written.

### Definition Summary

- Defined design-shaped package at `.dude/specs/104-canvas-pack-apps-launcher/` (`spec.md`, `plan.md`, `tasks.md`) with `work_type: design`, `design_status: exploring` (reopened for Round 7 single-click `Available` tile install, preserving Rounds 1-6 under `design/variants/`), and `preview_path: .dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html`.
- Scope covers the pack-catalog `Apps` view (two-option `Installed` | `Available` status switch defaulting to `Installed` with no `All` option, searchable topics with zero toolbar category/tag chips, `Topics` row in `AppsInspector`, single-click install confirmation on `Available` tiles with modal-free arrow-key navigation and selection-only single-click on `Installed` tiles, and installed-only left-rail quick launch), optional mini-app install (`compose add <pack> --no-apps`, canonical `exclude_apps: true` preserved across plain `compose refresh`), explicit non-overwriting `compose add-app <pack>` / `compose remove-app <pack>` transactions, and Canvas's `POST /api/packs/action` route.
- Open Questions 1-3 retain their conservative Ship-authorized definition-owner dispositions recorded in `spec.md` (`## Assumptions`); Open Question 4 is answered directly by the user's 2026-12-16T18:41:41Z feedback.
- Pending Round 7 mockup update, verification, independent review, and explicit user approval (`design_status: approved`) of the updated canonical mockup before claiming `T001` or editing product UI source.

### Apps Toolbar And Optional Pack Mini-App Install

Captured on 2026-12-16 (Canvas Inbox choice `expand-104-now`), refined on 2026-12-16T17:42:17Z, and updated on 2026-12-16T18:41:41Z and 2026-12-16T19:08:23Z:

- The `Apps` toolbar uses a two-option `Installed` | `Available` switch defaulting to `Installed` (no `All` option) and omits category/tag filter chips so toolbar space never overflows as apps grow, keeping categories and keywords indexed as searchable topics and displayed as `Topics` in `AppsInspector` (pending Round 7 mockup approval).
- When installing a pack that declares a mini-app, users can opt out of installing its app (`--no-apps` or unchecking the install dialog checkbox) to install only the pack's skills, agents, instructions, and prompts; plain `compose refresh` preserves that opt-out automatically.
- Adding or removing a mini-app for an already-installed pack uses an explicit app-only transaction (`compose add-app <pack>` / `compose remove-app <pack>` and Canvas `Install app` / `Remove app`), projecting or deleting only `.github/apps/dude-pack-<pack>-*` so existing customized skills, agents, instructions, and prompts stay byte-for-byte untouched.
- When the owning pack is not installed yet, selecting an available app lets the user install the pack through the existing install preview dialog (with the mini-app checkbox checked by default).
- Clicking an `Available` app tile selects it and immediately opens the same install confirmation dialog as the right-pane primary action (`Install app` when the owning pack is installed, or `Install pack` when uninstalled), returning focus to the tile on Cancel/`Escape`. Arrow keys continue moving roving focus and updating the right-pane inspector without opening a dialog; `Enter`/`Space` opens the same dialog. Clicking an `Installed` tile keeps selection-only behavior, and double-click or `Enter`/`Space` launches it.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-16T03:15:38Z - define: Defined design-shaped package at .dude/specs/104-canvas-pack-apps-launcher/ (spec.md, plan.md, tasks.md) with design_status: exploring under explicit Ship.
- 2026-12-16T06:01:03Z - design: Settled canonical mockup .dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html (149,775 B, sha256:875055f22ce1fc56dc803412968acf8d209325dafc8019f5078a962d7cff561c) to design_status: proposed after independent Tester (28/28 pass) and Code Reviewer (APPROVE) checks; publishing to Canvas Review for explicit user approval.
- 2026-12-16T13:32:30Z - design: Recorded explicit user approval of canonical mockup .dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html (sha256:875055f22ce1fc56dc803412968acf8d209325dafc8019f5078a962d7cff561c) and departures D1-D4 (design_status: approved).
- 2026-12-16T14:57:49Z - brainstorm: Recorded user requirement making pack mini-app installation optional when installing a pack (skills/agents only without the app), per Canvas Inbox choice expand-104-now.
- 2026-12-16T15:00:00Z - define: Redefined .dude/specs/104-canvas-pack-apps-launcher/ to add optional pack mini-app installation (compose CLI and Canvas Packs dialog) and reopened design_status to exploring for Round 4 mockup approval.
- 2026-12-16T15:10:14Z - reconcile: Reconciled tasks.md for optional pack mini-app installation (kept: 0, changed: 3 [T001@1041a8c2, T002@1042b9d4, T003@1043c7e6], dropped: 0, new: 0; all tasks remain [ ] open).
- 2026-12-16T15:32:59Z - design: Settled Round 4 canonical mockup .dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html (172,938 B, sha256:54c785bf3ae344786794b6b4b2fb5b0e15025f369e54f7b4c100dfd1a7f12f92) to design_status: proposed after independent Tester (34/34 pass) and Code Reviewer (APPROVE) checks; publishing to Canvas Review for explicit user approval.
- 2026-12-16T17:42:53Z - brainstorm: Recorded user direction to list available apps with installation status in Apps and use explicit app-only addition/removal instead of refresh so customized pack skills are never overwritten.
- 2026-12-16T17:45:48Z - define: Redefined .dude/specs/104-canvas-pack-apps-launcher/ to follow the pack philosophy (listing all available apps with Installed/Available status in Apps and adding explicit non-overwriting add-app/remove-app transactions) and reopened design_status to exploring for Round 5 mockup approval.
- 2026-12-16T17:59:30Z - reconcile: Reconciled tasks.md for pack-philosophy Apps status listing and explicit non-overwriting add-app/remove-app transactions (kept: 0, changed: 3 [T001@1041a8c2, T002@1042b9d4, T003@1043c7e6], dropped: 0, new: 0; all tasks remain [ ] open).
- 2026-12-16T18:27:19Z - design: Settled Round 5 canonical mockup .dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html (190,396 B, sha256:19f95642f5569af49d8881d943c290a176438668d8032fc446dd49307afd1737) to design_status: proposed after independent Tester (28/28 pass) and Code Reviewer (APPROVE) checks; ready for explicit user approval.
- 2026-12-16T18:42:01Z - brainstorm: Recorded user feedback removing the All status option (defaulting Apps to Installed vs Available) and replacing toolbar category/tag chips with searchable topics.
- 2026-12-16T18:51:01Z - define: Redefined .dude/specs/104-canvas-pack-apps-launcher/ for Round 6 toolbar simplification (Installed/Available only defaulting to Installed; category/tag chips removed in favor of searchable Topics) and reopened design_status to exploring for Round 6 mockup approval.
- 2026-12-16T19:00:17Z - reconcile: Reconciled tasks.md for Round 6 toolbar simplification (kept: 1 [T001@1041a8c2], changed: 2 [T002@1042b9d4, T003@1043c7e6], dropped: 0, new: 0; all tasks remain [ ] open).
- 2026-12-16T19:04:22Z - design: Settled Round 6 canonical mockup .dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html (189,987 B, sha256:e26925ce2fc9f7fbadf15bb1d3b7cb7856639234760fb62a8f58cd1ab2a964f1) to design_status: proposed after independent Tester (32/32 pass) and Code Reviewer (APPROVE) checks; ready for explicit user approval.
- 2026-12-16T19:08:45Z - brainstorm: Recorded user feedback that clicking an Available app tile should immediately offer to install it just like the right-rail button.
- 2026-12-16T19:15:18Z - define: Redefined .dude/specs/104-canvas-pack-apps-launcher/ for Round 7 (single-clicking an Available app tile immediately offers to install it like the right-rail button) and reopened design_status to exploring for Round 7 mockup approval.
- 2026-12-16T19:23:30Z - reconcile: Reconciled tasks.md for Round 7 single-click Available app install offer (kept: 1 [T001@1041a8c2], changed: 2 [T002@1042b9d4, T003@1043c7e6], dropped: 0, new: 0; all tasks remain [ ] open).
- 2026-12-16T19:28:02Z - design: Settled Round 7 canonical mockup .dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html (190,356 B, sha256:1caed1b56923e3e6f6ae825f1fe1bc7df3ffb81742af4b41c66a7d56502feb37) to design_status: proposed after independent Tester (18/18 pass) and Code Reviewer (APPROVE) checks; ready for explicit user approval.
- 2026-12-16T19:50:22Z - design: Recorded explicit user approval of Round 7 canonical mockup .dude/specs/104-canvas-pack-apps-launcher/design/pack-apps-launcher.html (sha256:1caed1b56923e3e6f6ae825f1fe1bc7df3ffb81742af4b41c66a7d56502feb37) and departures D1-D4 (design_status: approved).
- 2026-12-16T19:50:59Z - work: Claimed T001@1041a8c2 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T20:44:35Z - close: Settled T001@1041a8c2 [x] after independent Tester (792 pass / 0 fail / 13 macOS platform skips across 10 suites, compose verify 20/20 [OK], build-dev, dude-lint 0 failures) and Code Reviewer acceptance.
- 2026-12-16T20:45:11Z - work: Claimed T002@1042b9d4 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T23:22:28Z - close: Settled T002@1042b9d4 [x] on recovery attempt 2 after addressing 4 Code Reviewer findings and passing independent Tester (build 94/94, Chromium browser.test.mjs 138/138, t011-browser.test.mjs 31/31, combined gzip 356,799/358,400 B, dude-lint 0 failures) and Code Reviewer acceptance.
- 2026-12-16T23:22:47Z - work: Claimed T003@1043c7e6 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-17T00:21:35Z - close: Settled T003@1043c7e6 [x] (Design Close: Matches approved spec — Round 7 canonical mock sha256:1caed1b5...) after independent Tester (989 pass / 0 fail / 13 macOS platform skips across 11 suites including browser.test.mjs 139/139 and t011-browser.test.mjs 31/31, compose verify 20/20 [OK], dude-lint 0 failures) and Code Reviewer acceptance.
- 2026-12-17T00:21:35Z - close: Completed feature 104-canvas-pack-apps-launcher (3/3 tasks [x], no ready task) under explicit Ship; recorded advisory Rubber Duck retrospective in .dude/specs/104-canvas-pack-apps-launcher/retrospective.md.
- 2026-12-27T01:38:13Z - work: Follow-up from idea 116. One click on an installed tile now opens the app; before, it only selected the tile. This replaces what spec.md says about installed tiles in FR-004, US1 scenario 3, SC-002, In Scope, and the Round 7 paragraph. Tested, reviewed, and logged in .dude/ideas/116-canvas-apps-single-click-open.md.
