---
title: Rich New Work Intake
slug: canvas-rich-new-work-intake
status: defined
spec_path: .dude/specs/099-canvas-rich-new-work-intake/spec.md
depends-on: dude-canvas-redesign
work_intent: create
work_domain: code
---

# Idea: Rich New Work Intake

## Idea

This idea was split from `.dude/ideas/089-dude-canvas-redesign.md` to expand Canvas `New work` from base text capture into visual GitHub issue browsing and selection, context attachments (existing notes, Markdown files, screenshots, and repository files), and non-GitHub problem reporting (`@dude flag` and standalone bugs). Capture must keep Feature `067`'s rule against asking classification questions.

At 2026-12-10T14:45:22Z, after reviewing the single-textbox `New work` screen in `089-dude-canvas-redesign`, the user wrote:

> New work, is lacking. Dude support few type of new work. These should be represented  via UI, for example, Github issues, should retrieve the isses or provide a search ( get some ideas from the Github app ) the point is, the user could locate the issue visually and click on it. Remove friction,, make it easy forthe user. Epics for example, how to declare one? how to declare dependencies between features in a UI in the new work screen? Bugs or things that are not working correctly ( things like `dude flag`), not in github?, review dude's feauture and how represent them.. spin out subagents as needed when needed to cover these needs . Also in new work when brainstorming the user provide existing notes, markdown screenshots, all that is missing, there is no way for the user to provide context on their request

Epic declaration and visual dependency authoring from that message are tracked separately in `canvas-visual-epic-builder`.

At 2026-12-11T13:49:43Z (`2026-12-11T08:49:43.182-05:00`), after reviewing the split proposal, the user confirmed:

> Looks good to me. Capture them.

## Open Questions

For definition; no answer is needed to capture this idea.

1. How should Canvas query and filter GitHub issues (such as reusing authenticated `gh` access), and what read-only fallback should show when GitHub authentication or network access is unavailable?
   Answer: Expand Canvas's existing `Settings > Accounts` GitHub OAuth App (`Ov23liG1pVFOML0vKqsF`) to request `repo` scope so Canvas browses and previews open GitHub issues for both public and private `github.com` repositories directly through `api.github.com` without relying on `gh` CLI inside Canvas. Keep sign-in optional and memory-only for the current session (never written to disk, never exposed in page data, logs, or errors, never sent on raw downloads or non-GitHub hosts, and revocable under GitHub's Applications / Authorized OAuth Apps settings), and update `Settings > Accounts` copy truthfully to disclose private-repo access under `repo` scope. Signed-out sessions still browse public `github.com` repos anonymously (60 requests/hour). When a repository is private while signed out, unreachable, rate-limited, or non-`github.com` (such as GitHub Enterprise), show an explicit read-only explanation (linking to `Settings > Accounts` when sign-in helps) plus a single-issue manual reference field (`#123`, `owner/repo#123`, or issue URL) so users can still hand off one issue reference to Dude directly. Preserve all `034-github-issue-work-intake` rules (single-issue only, no GitHub execution lane, no persistent issue cache, registry, daemon, or poller).
2. How should attached notes, Markdown files, screenshots, and repository file references be passed into capture or stored safely, and what file-type, count, and byte limits should apply?
   Answer: Keep `.dude/ideas/` strictly flat regular `.md` files. Attach workspace repository files strictly by validated repo-relative path (zero copying, no symlink traversal). Validate uploaded notes, Markdown/code/log files (valid UTF-8 text, `<= 256 KiB` each), and PNG/JPEG/WebP screenshots (verified by extension/MIME and magic bytes, `<= 4 MiB` each) with sanitized filenames and caps of at most `5` attachments total and `<= 10 MiB` aggregate uploaded bytes per submission. Stage uploads on submission and persist them into git-tracked `.dude/attachments/<NNN>-<slug>/` linked from the captured idea ledger (or keyed to the exact existing target item when flagging workspace work) so attachments travel across computers with git. When a standalone non-GitHub problem is handled directly as a bounded fix without creating a numbered idea ledger, keep uploaded files in session-scoped temporary staging and delete them on session end so no orphaned files accumulate in `.dude/attachments/`.
3. How should the non-GitHub problem-reporting mode distinguish `@dude flag` (diagnosis on an existing item without definition writes) from reporting a standalone bug while keeping `067`'s neutral wording and no-classification-question rule?
   Answer: Keep a context-first `Report a problem` tab in `New work` with one factual context selector (`Standalone problem` versus choosing an existing workspace work item) and zero internal blocker-code (`spec-gap`, `plan-gap`, etc.) or `067` classification (`work_intent`/`work_domain`) prompts or controls. Choosing an existing workspace work item routes strictly through `@dude flag` for diagnosis and routing with zero definition writes, carrying attached screenshots, logs, or repo paths into the handoff and persisting uploaded files to `.dude/attachments/<NNN>-<slug>/`. Choosing a standalone problem offers `Submit to Dude` (normal Dude intake: bounded direct fix or capture) and `Save for later` (captures a numbered `.dude/ideas/<NNN>-<slug>.md` ledger without starting work).
4. Should rich intake submit through the existing joined session prompt bridge or through a bounded Canvas intake endpoint before handoff?
   Answer: Use bounded Canvas loopback HTTP endpoints (`127.0.0.1`, exact `Origin` CSRF check, write-gate enforcement, bounded upload and JSON parsing, schema, path, and attachment validation, one-shot receipt, and `needs-you.mjs` idle, waiter, import, and uncertain-delivery guards) that hand a structured literal JSON payload to the joined session through `session.send`. Canvas never mutates `.dude/` ledgers directly and never replays an uncertain send.

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Split from `.dude/ideas/089-dude-canvas-redesign.md` (`Features to split out from 089`, item 4). Feature `089` delivered baseline single-field capture continuity from `057` and `067`, `111` migrated Canvas to owned shadcn/ui (`@base-ui/react`, `lucide-react`) and static Tailwind CSS v4 under a `358,400` B combined `app.js + app.css` gzip budget, and `098` added structured Inbox A2UI input. This feature expands Canvas `New work` into three modes: `Describe work` (neutral wording per `067`) with context attachments, visual `GitHub issue` browsing and single-issue handoff, and `Report a problem` (`@dude flag` on existing work or standalone non-GitHub problems).

### Confirmed Baseline And Architecture

- **Visual reference (`rev8`) with disclosed scope adaptations:** `.dude/specs/089-dude-canvas-redesign/design/variants/round-5-revisions/dude-canvas-r5-rev8.html` (SHA-256 `371c3857958fdbccdc543b9c53d1695023f082ff606eee17c5f7abbeb5574354`) and screenshots `rev4/r5v4-newwork-idea-attachments-1440.png` and `rev4/r5v4-newwork-github-issues-1440.png` establish the 3-mode form, attachment dropzone, issue list, contextual right pane, and flat hairline treatment. Departures from `rev8`: remove `New Epic` and inline Epic/`depends-on:` controls (tracked in `107-canvas-visual-epic-builder`), rename `Idea / Feature` to neutral `Describe work` (`067`), replace `gh issue list` copy with direct `api.github.com` reads and read-only plus manual-reference fallback, and add `Save for later` alongside `Submit to Dude` on standalone problems.
- **GitHub OAuth App (`repo` scope):** Expand `src/extensions/dude/lib/github-session.mjs` (`Ov23liG1pVFOML0vKqsF`) from empty scope to `repo` scope and update `src/extensions/dude/frontend/accounts.jsx` consent disclosure and affected `089-github-login-pack-reads` tests truthfully. Keep sign-in optional, memory-only, restricted to `api.github.com`, and revocable under GitHub's Applications / Authorized OAuth Apps settings.
- **Git-tracked attachments and safe path containment:** Keep `.dude/ideas/` strictly flat `.md` files. Persist uploaded files (`<= 5` attachments total, `<= 256 KiB` UTF-8 text/Markdown/code/log, `<= 4 MiB` PNG/JPEG/WebP verified by magic bytes, `<= 10 MiB` aggregate) into `.dude/attachments/<NNN>-<slug>/` through rollback-bound atomic commits (`publish-first-capture.mjs` optional attachment support and a matching helper for existing ledgers), while referencing workspace files by validated repo-relative path without copying and cleaning up session-temp uploads when standalone direct fixes create no ledger. Release packaging (`scripts/build-release.mjs`) emits only `.dude/metadata/` under `.dude/`, excluding `.dude/attachments/`.
- **Contract and bundle-budget boundaries:** Preserve `034-github-issue-work-intake` rules (single-issue handoff, no GitHub execution lane/cache/registry/daemon/poller, and neutral module filenames that avoid `github`/`gh`/`issue` under prohibited inventory rules in `scripts/current-format-contract.test.mjs`). Stay strictly `<= 358,400` B combined deterministic `gzip -9 -n` across `app.js + app.css`, reclaiming ~3–4 KiB by replacing the redundant `isSafeRegexPattern` static analyzer in `src/extensions/dude/lib/a2ui.mjs` with the linear-time Thompson NFA (`098` lesson) and keeping `scripts/dude-canvas-ui/build.test.mjs` headroom and all 5 asset SHA-256 pins synchronized.
- **Pre-Work mockup approval gate:** Round 5 `rev8` is an unapproved brainstorm prototype; production UI edits require a verified standalone offline mockup approved by the user (`design_status: approved`) before writing UI source.

### Definition Readiness

- First-definition package staged for `.dude/specs/099-canvas-rich-new-work-intake/` (`spec.md`, `plan.md`, `tasks.md`) with all four open questions answered by the user and zero unresolved clarification markers.
- Design proposal starts at `design_status: exploring` pointing to `.dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html`; explicit user approval (`design_status: approved`) is mandatory before claiming `T001` or editing any Canvas UI source.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-11T13:50:23Z - brainstorm: Captured first draft split out from .dude/ideas/089-dude-canvas-redesign.md per user confirmation.
- 2026-12-15T18:19:04Z - brainstorm: Recorded user-confirmed answers for Q1-Q4 in .dude/ideas/099-canvas-rich-new-work-intake.md.
- 2026-12-15T18:19:05Z - define: Published first definition package at .dude/specs/099-canvas-rich-new-work-intake/spec.md (design_status: exploring).
- 2026-12-15T20:51:13Z - design: Settled canonical Phase 1 preview .dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html (165,677 B, sha256:89fe7c573cf7976b79758ed02e80a99fcc311792e5c00c106cbe6ecc7da06155) to design_status: proposed after independent Tester (91/91 pass) and Reviewer (APPROVE) verification.
- 2026-12-15T22:07:12Z - design: Revised canonical Phase 1 preview .dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html (166,944 B, sha256:ce6c2c78d85ad4e04a73759653b986e8650216a694ad1b3429f5c674a5aba5e6) per user's annotated-screenshot feedback to remove duplicated mode rows from #nav (matching rev8), verified by independent Tester (93/93 pass) and Reviewer (APPROVE); remains design_status: proposed awaiting user approval.
- 2026-12-15T22:27:13Z - design: Recorded explicit user approval ("aproved") for canonical Phase 1 preview .dude/specs/099-canvas-rich-new-work-intake/design/rich-new-work-intake.html (166,944 B, sha256:ce6c2c78d85ad4e04a73759653b986e8650216a694ad1b3429f5c674a5aba5e6) with nine disclosed rev8 deviations (design_status: approved); unblocking implementation tasks T001-T004.
- 2026-12-15T22:49:15Z - work: Claimed T001@9901a4b2 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-15T23:13:34Z - close: Closed T001@9901a4b2 ([x]) after independent Tester (5/5 checks passed: build-dev, 4/4 parity with zero test files projected, 27/27 unit tests, 307/307 build/release/contract tests, dude-lint 0 failures) and independent Code Reviewer APPROVE; runner settled cleanly (acceptedRevision 2, ownership absent).
- 2026-12-15T23:14:01Z - work: Claimed T002@9902c5d8 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T00:16:41Z - close: Closed T002@9902c5d8 ([x]) after independent Tester (8/8 checks passed: build-dev, 5/5 parity with zero test files projected, github-session 46/46, new-work-intake 6/6, needs-you 261/261, canvas-server 286/286 + 13 Darwin skips, build/release/contract 307/307, dude-lint 0 failures) and independent Code Reviewer APPROVE; runner settled cleanly (acceptedRevision 2, ownership absent).
- 2026-12-16T00:17:21Z - work: Claimed T003@9903e6f1 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T06:04:02Z - close: Closed T003@9903e6f1 ([x], design close classification: Matches approved spec) after address-review recovery, independent Tester (7/7 checks passed: a2ui 14/14, dual deterministic build at 358,279 B combined gzip -9 -n <= 358,400 B, 4/4 parity, build/dev/release 95/95, Chromium browser.test 137/137, Chromium t011-browser 31/31, dude-lint 0 failures), and independent Code Reviewer APPROVE; runner settled cleanly (acceptedRevision 4, ownership absent).
- 2026-12-16T06:04:25Z - work: Claimed T004@9904b7a3 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-16T12:18:21Z - close: Closed T004@9904b7a3 ([x]) after address-test and retry-task recovery, independent Tester (8/8 Attempt 3 checks passed: isolated sequential canvas-server 286/286 + 13 Darwin skips, build-dev + 2/2 SKILL.md parity, current-format-contract 248/248, 7 unit/provider suites incl. needs-you 350/350, build/dev/release 95/95, Feature 099 Chromium 4/4 on non-coordinator files cryptographically byte-identical to Attempt 2 full Chromium browser.test 139/139 and t011-browser 31/31, dude-lint 0 failures), and independent Reviewer APPROVE; runner settled cleanly (acceptedRevision 6, ownership absent).
- 2026-12-16T12:18:21Z - close: Completed Feature 099-canvas-rich-new-work-intake via explicit Ship (all 4 canonical tasks T001@9901a4b2, T002@9902c5d8, T003@9903e6f1, T004@9904b7a3 [x]; no ready task; advisory Ship completion retrospective recorded in .dude/specs/099-canvas-rich-new-work-intake/retrospective.md).
