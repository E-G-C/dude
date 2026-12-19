---
title: Single-Click Launch for Installed Apps in Canvas Apps View
slug: canvas-apps-single-click-open
status: draft
spec_path:
depends-on: canvas-pack-apps-launcher
work_intent: fix
---

# Idea: Single-Click Launch for Installed Apps in Canvas Apps View

## Idea

In the Canvas `All apps` (`Apps`) center view, clicking an installed app tile should open that app right away instead of requiring a double-click.

At 2026-12-18T02:51:11Z, the user reported:

> when clickin on all apps all the installed apps are shown, when clicking on a specific app it shoul open, now i have to double click it

Attached screenshot `image.png` (`123,222` bytes) shows the Canvas `Apps` center view (`Installed 1 | Available 0`) with the `Prose Polisher` (`writing`, `Installed`) tile marked by callout arrow `1` and footer caption `1. Need to double click to launch it`.

## Open Questions

For definition; no answer is needed to capture this idea.

1. When single-clicking an installed app tile opens it immediately, how should users inspect or manage that app's metadata and `Remove app` action: through the open app's right-pane inspector, a secondary action button on the tile, or from the `Packs` view?
   Answer:
2. Should keyboard navigation with Arrow keys continue moving focus across tiles without opening them, launching an installed app only on `Enter`, `Space`, or pointer click?
   Answer:

## Assumptions

No user-supplied assumptions recorded.

<!-- dude:managed:start -->
## Brainstorm Notes

### Related specification and code references

- `.dude/specs/104-canvas-pack-apps-launcher/spec.md` (`canvas-pack-apps-launcher`, declared prerequisite): Round 7 changed `Available` tiles so a single click immediately opens the install dialog, while `Installed` tiles stayed selection-only on a single click and open on a double-click, `Enter`/`Space`, or the right-pane `Open app` button.
- `src/extensions/dude/frontend/apps.jsx`: `AppsLauncher` handles installed tile clicks with `e.detail >= 2 ? open(app.key) : patch({ sel: app.key })` plus `onDoubleClick` to open, while `onTileKey` moves roving-tabindex focus with Arrow, `Home`, and `End` keys and activates on `Enter` or `Space`. `AppsInspector` still displays app metadata, `All apps`, `Remove app`, and `View pack` while an installed app is open.
- `src/extensions/dude/frontend/app.jsx`: Left-rail `#dude-tab-apps` (`All apps`) opens the `Apps` center grid, while left-rail installed app rows (`data-app-nav`) already open on a single click.
- Attachment: `image.png` (`123,222` bytes, `sha256:a2eff7cb24d1e972a689687d271a17519de2c3a0f55c46955841da17e5e4d087`) is staged for atomic commit alongside this ledger under `.dude/attachments/`.

### Guardrails and build constraints for future definition

- Mandatory UI mockup approval (`.dude/memory/guardrails.md`): run `dude-pack-design-workflow` (`design_status`: `exploring -> proposed -> approved`) with preserved variants and explicit user approval before editing Canvas UI source, and run automated browser verification before requesting host smoke.
- Canvas frontend and asset constraints (`.dude/memory/decisions.md`, `.dude/memory/context.md`): route `src/extensions/dude/frontend` component work to `dude-pack-shadcn-specialist`, keep combined `app.js` and `app.css` `gzip -9 -n` size within budget with cross-platform headroom, and update pinned Canvas asset SHA-256 and raw byte-size tests on rebuild.
<!-- dude:managed:end -->

## Coordinator Log

- 2026-12-18T02:51:11Z - brainstorm: Captured standalone problem from Canvas New Work intake (save only) with attached screenshot image.png.
