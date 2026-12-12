---
title: Migrate Dude Canvas Frontend from Fluent UI to shadcn/ui
slug: canvas-shadcn-migration
status: draft
spec_path:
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
   Answer:
2. Should Tailwind CSS output be served as a separate `/assets/app.css` asset (extending the `canvas-server.mjs` allowlist and Content Security Policy (CSP)) or bundled inline into `app.js`?
   Answer:
3. Should this migration also adopt remaining `089` canonical mockup behaviors that were deferred from Option A (such as Workbench List 3-level inline treegrid expansion and Workbench Board flattened task view), or keep strict visual and component-stack parity with `089` plus Option A first?
   Answer:
4. Should `dude-pack-shadcn-specialist` be permitted to run the shadcn CLI through the project package runner (`allowed` vs `ask first`) for `src/extensions/dude/frontend` when defining and implementing this scope?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

Captured alongside `shadcn-pack-managed-skill` after the user confirmed the two-idea split. Depends on `dude-canvas-redesign` (completed with Option A polish verified) and `shadcn-pack-managed-skill` (so `dude-pack-shadcn-specialist` can manage and refresh the upstream shadcn skill under Dude routing).

### Bundle and styling baseline from `089-dude-canvas-redesign`

- `@fluentui/react-components`, `@fluentui/react-icons`, `@griffel/*`, and their runtime dependencies (Tabster, Floating UI, Keyborg) account for roughly `625 KB` (`48%`) of the `1.29 MB` raw `app.js` bundle, leaving `73` B of gzip headroom under `APP_GZIP_BUDGET_BYTES = 358_400` (`358,327` B after Option A polish).
- Replacing Fluent UI v9 and Griffel with owned shadcn/ui components styled through CSS variables aims to:
  1. Match `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` directly across Clearline (light default), Dude, Strata, and full GitHub-app theme follow without Fluent slot overrides or Griffel's dropped border shorthands.
  2. Preserve desktop Web Content Accessibility Guidelines (WCAG) 2.2 AA accessibility and forced-colors usability, including accessible splitters (for example `react-resizable-panels`) and `<1080px` modal sheets.
  3. Reclaim gzip headroom ahead of follow-up Canvas features (`098`-`109`).

### Expected surface area

- **Build and legal bundling:** `scripts/dude-canvas-ui/package.json`, `build.mjs`, `app.js.LEGAL.txt` license verification, and `build.test.mjs` (plus the five scripts that pin the Canvas `app.js` SHA-256 hash).
- **Server asset allowlist:** `src/extensions/dude/lib/canvas-server.mjs` if Tailwind CSS is served as `/assets/app.css`.
- **Frontend views:** All views under `src/extensions/dude/frontend/` (`app.jsx`, `workbench.jsx`, `feature-view.jsx`, `needs-you.jsx`, `team-catalog.jsx`, `settings.jsx`, `pack-sources.jsx`, `accounts.jsx`, `about.jsx`, `artifact-import.jsx`, `bundle-upgrade.jsx`, and `review.jsx` chrome while keeping `src/extensions/dude/ui/review/*` untouched).
- **Projections and verification:** `.github/extensions/dude/**` mirrors rebuilt via `scripts/dude-canvas-ui/build.mjs` and `scripts/build-dev.mjs`, plus `scripts/dude-canvas-ui/browser.test.mjs`, `t011-browser.test.mjs`, and `t012-installed-host.mjs`.

### Design gate note

The mandatory UI design gate (`dude-pack-design-workflow`) applies if definition proposes any visual departure from `089`'s approved canonical mockup. Keeping strict alignment with `.dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html` preserves approved design continuity.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-12T20:42:03Z - brainstorm: Captured first draft per user confirmation of the two-idea split with shadcn-pack-managed-skill.
