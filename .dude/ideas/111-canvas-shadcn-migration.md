---
title: Migrate Dude Canvas Frontend from Fluent UI to shadcn/ui
slug: canvas-shadcn-migration
status: defined
spec_path: .dude/specs/111-canvas-shadcn-migration/spec.md
depends-on: dude-canvas-redesign, shadcn-pack-managed-skill
work_intent: maintain
work_domain: code
---

# Idea: Migrate Dude Canvas Frontend from Fluent UI to shadcn/ui

## Idea

Migrate the Dude Canvas frontend from Fluent UI v9 and Griffel to owned shadcn/ui components styled with CSS variables, following the Option A polish pass on `089-dude-canvas-redesign`. The migration aims to match the approved `089` canonical mockup directly across all themes while reclaiming JavaScript bundle headroom ahead of follow-up Canvas features.

At 2026-12-12T17:11:27Z (`2026-12-12T12:11:27-05:00`), comparing the shipped `089-dude-canvas-redesign` Fluent UI v9 build against `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`, the user asked:

> Is fluent UI an impediment to make this look closer to the mockup? What do we  need to do?

At 2026-12-12T17:32:30Z (`2026-12-12T12:32:30-05:00`), the user asked:

> would Shadcn be an option that would help to do this ?

At 2026-12-12T18:04:34Z (`2026-12-12T13:04:34-05:00`), choosing the sequence after reviewing Options A, B, and C, the user wrote:

> quick **Option A** polish pass on `089`
>
> then **Option C (shadcn/ui)**,

At 2026-12-12T20:41:41Z (`2026-12-12T15:41:41-05:00`), confirming the two-idea split proposal (`shadcn-pack-managed-skill` and `canvas-shadcn-migration`), the user replied:

> I confirm both, go ahead

## Open Questions

For definition; no answer is needed to capture this idea.

1. Should Canvas use Radix UI or Base UI as the underlying headless primitive library for shadcn/ui, and should icons use Lucide or another lightweight icon set?
   Answer: Use Base UI (`@base-ui/react`) as the shadcn/ui primitive base and `lucide-react` for standard UI chrome icons, while keeping bespoke workflow, status, and directed acyclic graph (DAG) SVG visuals inline in `diagrams.jsx` and keeping Canvas's lightweight zero-dependency `PaneSplitter`. `@base-ui/react` (`1.9.0`, MIT) is React 19 native, first-class in shadcn/ui (`base` preset), ships a built-in accessible `Combobox` needed by `Find work` (which Radix lacks), pulls far fewer transitive packages into `app.js.LEGAL.txt` than `radix-ui`'s roughly 28 sub-packages, and pairs with `@floating-ui/react-dom` in narrow panes. `lucide-react` (`1.91.0`, ISC, accepted by `build.mjs`) tree-shakes to only imported icons and matches shadcn CLI defaults without manual rewrites. (Adopted from Dude recommendation per user direction at 2026-12-12T20:56:03Z.)
2. Should Tailwind CSS output be served as a separate `/assets/app.css` asset (extending the `canvas-server.mjs` allowlist and Content Security Policy (CSP)) or bundled inline into `app.js`?
   Answer: Serve compiled Tailwind CSS as a separate deterministic static `/assets/app.css` asset (`text/css; charset=utf-8`), loaded via `<link rel="stylesheet" href="/assets/app.css" />` in `src/extensions/dude/ui/index.html` alongside the existing small inline first-paint surface and theme fallback. Extend `canvas-server.mjs`'s exact static allowlist (matching how `/review/styles.css` is already served) and `scripts/dude-canvas-ui/build.mjs` `ALLOWED_OUTPUTS` (`app.js`, `app.css`, `app.js.LEGAL.txt`), and track combined `app.js` + `app.css` gzip size in `build.test.mjs`. Serving a separate stylesheet gives zero flash of unstyled content (FOUC) before JavaScript executes, avoids runtime CSS-in-JS injection overhead, leaves room for tighter CSP later, and fits Tailwind v4 and `build-dev.mjs` natively. (Adopted from Dude recommendation per user direction at 2026-12-12T20:56:03Z.)
3. Should this migration also adopt remaining `089` canonical mockup behaviors that were deferred from Option A (such as Workbench List 3-level inline treegrid expansion and Workbench Board flattened task view), or keep strict visual and component-stack parity with `089` plus Option A first?
   Answer: Keep strict behavioral, data-contract, and API parity with `089` plus Option A first while matching `089`'s approved visual design (`.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`) directly on shadcn/ui and Tailwind. Defer structural Workbench data and information architecture (IA) additions, such as 3-level inline treegrid task expansion across all work items (which would require expanding `/api/work-index` or lazy per-row `/api/projection` loading) and Workbench Board flattened task cards, to a separate follow-up once the migration passes the full automated suite. Holding behavior and server contracts steady keeps the 163+ existing browser and `t011` tests valid as a behavioral regression oracle, avoids mixing server-contract changes with a component-stack swap, and preserves `089`'s approved design continuity without reopening interaction contracts. (Adopted from Dude recommendation per user direction at 2026-12-12T20:56:03Z.)
4. Should `dude-pack-shadcn-specialist` be permitted to run the shadcn CLI through the project package runner (`allowed` vs `ask first`) for `src/extensions/dude/frontend` when defining and implementing this scope?
   Answer: yes, allowed

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Captured alongside `shadcn-pack-managed-skill` after the user confirmed the two-idea split. Depends on `dude-canvas-redesign` (completed with Option A polish verified) and `shadcn-pack-managed-skill` (so `dude-pack-shadcn-specialist` can manage and refresh the upstream shadcn skill under Dude routing).

### Bundle and styling baseline from `089-dude-canvas-redesign`

- `@fluentui/react-components`, `@fluentui/react-icons`, `@griffel/*`, and their runtime dependencies (Tabster, Floating UI, Keyborg) account for roughly `625 KB` (`48%`) of the `1.29 MB` raw `app.js` bundle, leaving `73` B of gzip headroom under `APP_GZIP_BUDGET_BYTES = 358_400` (`358,327` B after Option A polish).
- Replacing Fluent UI v9 and Griffel with owned shadcn/ui components styled through CSS variables aims to:
  1. Match `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` directly across Clearline (light default), Dude, Strata, and full GitHub-app theme follow without Fluent slot overrides or Griffel's dropped border shorthands.
  2. Preserve desktop Web Content Accessibility Guidelines (WCAG) 2.2 AA accessibility and forced-colors usability, keeping Canvas's accessible zero-dependency `PaneSplitter` and `<1080px` modal sheets.
  3. Reclaim gzip headroom ahead of follow-up Canvas features (`098`-`109`).

### Resolved direction

All four open questions are answered. The user answered Q4 directly (`yes, allowed` for shadcn CLI execution under `src/extensions/dude/frontend`). At 2026-12-12T20:56:03Z (`2026-12-12T15:56:03-05:00`), the user directed Dude to adopt its recommendations for the remaining questions:

> All the others are use your recommendations. Think harder before making a conclusion then  it    for answers.

- Primitives and icons: Base UI (`@base-ui/react` `1.9.0`, MIT) with shadcn/ui `base` preset and `lucide-react` (`1.91.0`, ISC), keeping inline SVG visuals in `diagrams.jsx` and Canvas's zero-dependency `PaneSplitter`.
- Stylesheet delivery: static `/assets/app.css` (`text/css; charset=utf-8`) linked from `src/extensions/dude/ui/index.html` alongside the small inline first-paint surface and theme fallback, with combined `app.js` + `app.css` gzip tracking in `build.test.mjs`.
- Parity scope: strict behavioral, data-contract, and API parity with `089` plus Option A on the approved visual design first; defer Workbench 3-level inline treegrid expansion and Workbench Board flattened task cards to a follow-up once the full automated suite passes.

### Expected surface area

- **Build and legal bundling:** `scripts/dude-canvas-ui/package.json`, `build.mjs` (`ALLOWED_OUTPUTS`: `app.js`, `app.css`, `app.js.LEGAL.txt`), `app.js.LEGAL.txt` license verification, and `build.test.mjs` combined `app.js` + `app.css` gzip tracking (plus the five scripts that pin the Canvas `app.js` SHA-256 hash).
- **Server asset allowlist and HTML shell:** `src/extensions/dude/lib/canvas-server.mjs` static allowlist for `/assets/app.css` (`text/css; charset=utf-8`) and `src/extensions/dude/ui/index.html` `<link rel="stylesheet" href="/assets/app.css" />` alongside the inline first-paint fallback.
- **Frontend views:** All views under `src/extensions/dude/frontend/` (`app.jsx`, `workbench.jsx`, `feature-view.jsx`, `needs-you.jsx`, `team-catalog.jsx`, `settings.jsx`, `pack-sources.jsx`, `accounts.jsx`, `about.jsx`, `artifact-import.jsx`, `bundle-upgrade.jsx`, and `review.jsx` chrome while keeping `src/extensions/dude/ui/review/*` untouched, `diagrams.jsx` bespoke SVGs inline, and `PaneSplitter` intact).
- **Projections and verification:** `.github/extensions/dude/**` mirrors rebuilt through `scripts/dude-canvas-ui/build.mjs` and `scripts/build-dev.mjs`, plus `scripts/dude-canvas-ui/browser.test.mjs`, `t011-browser.test.mjs`, and `t012-installed-host.mjs`.

### Design gate note

The mandatory UI design gate (`dude-pack-design-workflow`) applies if definition proposes any visual departure from `089`'s approved canonical mockup. Q3's parity decision keeps direct alignment with `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html`, preserving approved design continuity.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-12T20:42:03Z - brainstorm: Captured first draft per user confirmation of the two-idea split with shadcn-pack-managed-skill.
- 2026-12-12T20:58:23Z - brainstorm: Refreshed draft ledger with user-delegated recommendations for Q1, Q2, and Q3 (preserving Q4 verbatim) and updated Brainstorm Notes; all open questions resolved for explicit define.
- 2026-12-12T22:25:05Z - define: Published first definition at .dude/specs/111-canvas-shadcn-migration/spec.md.
- 2026-12-12T22:36:06Z - work: Claimed T001@c4a91e2b for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-13T00:38:40Z - close: T001@c4a91e2b closed via Lightweight Close Protocol after prior clean cancellation (`ended`/`cancelled`, ownership absent) and user authorization to continue (dual deterministic `build.mjs` SHA-256 parity: `app.css` `1d4074e8...`, `app.js` `3fdf964a...`, `app.js.LEGAL.txt` `d6e460af...`; 22/22 Base UI `components/ui/*.jsx` in-memory `esbuild` check 0 errors/warnings; `canvas-server.test.mjs` 283/283 applicable + 13 platform skips; `dude-lint` 0 failures; independent Reviewer returned APPROVE with 0 findings after resolving all 11 findings and Tailwind v4 `outline-none` focus-visible fix).
- 2026-12-13T00:39:07Z - work: Claimed T002@7d3f8b54 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-13T02:11:12Z - close: T002@7d3f8b54 settled by autonomous Work (`ended`/`task-settled`; occurrence `bed7ead6756c48b113b988ee55d86758db4124ca3f268ce3a661aa4fc25e0ed7`; zero `@fluentui`/`@griffel`/`./styles.js` imports in all 7 primary views; `use-canvas-data.js` and `ui/review/*` untouched; dual deterministic `build.mjs` SHA-256 parity; `dude-lint` 0 failures; independent Reviewer returned APPROVE with 0 findings after resolving `FindWork` Popover `<PopoverClose>` modal trap and boolean `finalFocus={returnFocus}`).
- 2026-12-13T02:11:33Z - work: Claimed T003@2e6c0a91 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-13T03:49:34Z - close: T003@2e6c0a91 settled by autonomous Work (`ended`/`task-settled`; occurrence `937fe4d39a0205ab2ad91bf021aaf35050f4b6357245398ced0d91eaf12aac93`; zero `@fluentui`/`@griffel`/`tabster`/`keyborg` across 47 files; `styles.js` deleted; `ui/review/*` untouched; dual deterministic `build.mjs` SHA-256 parity: `app.css` `190b895f...` 17,867 B gzip, `app.js` `c556c5cb...` 302,675 B gzip, combined `320,542` B <= `358,400` B ceiling / `37,858` B headroom; `app.js.LEGAL.txt` `e549bc9b...` 14 audited packages; `dude-lint` 0 failures; independent Reviewer returned APPROVE with 0 findings after resolving `@layer` cascade order, `.dude-review`/`AppearanceLivePreview` foreground inheritance, and `Move tools` grip `MenuTrigger` handling).
- 2026-12-13T03:50:02Z - work: Claimed T004@9b51f4d8 for the user-authorized autonomous Work invocation; implementation has not started.
- 2026-12-13T07:27:25Z - close: T004@9b51f4d8 settled by autonomous Work (`ended`/`task-settled`; occurrence `6222e06f16f298522b9a3f21c8e4b478c238e0f6055e87b289a45a5e61affeda`; exact `src/` == `.github/` parity across `canvas-server.mjs`, `index.html`, `app.css` `6e008f65...` 107,705 B / 17,910 B gzip, `app.js` `9ea1606d...` 991,717 B / 303,967 B gzip, `app.js.LEGAL.txt` `e549bc9b...` 24,942 B, and all 9 untouched `ui/review/*` files; combined deterministic `app.js` + `app.css` `gzip -9 -n` = `321,877` B <= `358,400` B / `36,523` B headroom; zero `@fluentui|@griffel|tabster|keyborg`; `build.test.mjs` 33/33, `build-dev.test.mjs` 32/32, `build-release.test.mjs` 26/26, `host-adapter.test.mjs` 427/427, `packs/shadcn/setup.test.mjs` 18/18, `canvas-server.test.mjs` 283/283 applicable, 5 extension suites 662/662 applicable, `browser.test.mjs` 132/132, `t011-browser.test.mjs` 31/31, real installed-host `t012-installed-host.mjs` PASS with `leftoverProcesses: 0`, Cross-Feature Continuity combined check `089`+`110`+`111` PASS with `.dude/cache/shadcn/` `ready`, `.agents/skills/shadcn` absent, 0 `.dude/cache` entries in `git status --short`, `compose.mjs verify` 20/20 `[OK]`, and `dude-lint` 0 failures; independent Reviewer returned APPROVE with 0 findings).
- 2026-12-13T07:27:25Z - feature-close: Feature 111-canvas-shadcn-migration completed (4/4 tasks closed via Lightweight Execution / Ship; `no ready task`; Cross-Feature Continuity combined outcome for `089` + `110` + `111` verified and accepted; advisory Ship completion retrospective recorded in `.dude/specs/111-canvas-shadcn-migration/retrospective.md`; no Git commit or push performed).
