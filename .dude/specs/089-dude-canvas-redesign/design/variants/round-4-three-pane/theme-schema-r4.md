# Dude Canvas theme preset schema, round 4 changes

Round 4 keeps round 3's schema (`../dude-canvas-fresh/theme-schema.md`) and adds one token, `bg.nav`. It also changes how three existing entries are used. Every preset in `themes/` follows this note. The mock reads only these semantic tokens, so each preset recolors the same three-pane shell.

## Why the schema changed

GHCapp, the user's reference, gives its sidebar its own surface: `--surface-sidebar: #f4f1fa` beside `--surface-app: #fbfaff`. Round 3 had no token for that role. Reusing `bg.canvas` or `bg.sunken` would tie the Navigator to inputs and wells, so round 4 adds `bg.nav`.

## Added token

| Token | Use | Minimum (WCAG 2.2 AA) |
|---|---|---|
| `bg.nav` | The Navigator (left pane) surface, docked and as a drawer | `fg.default`, `fg.muted`, `fg.subtle` 4.5:1 on it; `fg.default` and `fg.muted` 4.5:1 on `bg.hover` composited over it; `border.control`, `focus.ring`, `accent.emphasis` 3:1 on it; `focus.ring` 3:1 on hover over it; `accent.fg`, `attention.fg`, `danger.fg`, and every `stage.*` 4.5:1 on it |

Place `bg.nav` right after `bg.canvas` in each mode. Name the CSS custom property `--d-bg-nav`.

## Pairs added to the contrast table

Round 3 measured 78 pairs per mode. Round 4 measures 106. The 28 new pairs are:

- 18 on `bg.nav`: the 3 text tones; `fg.default` and `fg.muted` on hover over it; `border.control`, `focus.ring`, and `focus.ring` on hover over it; `accent.fg`, `attention.fg`, and `danger.fg`; the 6 `stage.*` tokens; and `accent.emphasis`.
- 9 on `bg.raised`, because drawers, menus, and dialogs now carry links, status, and stage text: `fg.link`, `attention.fg`, `danger.fg`, and the 6 `stage.*` tokens.
- 1 more: `fg.subtle` on `bg.selected`, because a selected Workbench row keeps its tertiary text.

`harness/build-themes.mjs` writes the table into each preset's `contrast` object. All six presets pass all 106 pairs in both modes.

## Changed use of existing tokens

| Token | Round 3 | Round 4 |
|---|---|---|
| `shadow.card` | Card shadow on work cards and tiles | Unused. Rows and panes cast no shadow (brief section 8). Kept in the files for compatibility. Dude sets it to `none`. |
| `shadow.overlay` | Sheets and popovers | Floating layers only: menus, the Layout options menu, drawers, dialogs, and tooltips. At most two levels. |
| `crew.1`-`crew.8`, `fg.onCrew` | Colored monogram avatars | Unused. Round 4 drops monogram avatars (brief section 9, tell 5). Kept so the presets stay valid round-3 files. |
| `success.fg`, `success.subtle` | Done and success states | Not used for Done in the Dude theme. Done is a check glyph in the secondary text tone (`stage.done` = `fg.muted`), so jade and success green never appear as two greens with two meanings. |
| `stage.*` | Stage color with icon and word | Same rule. In Dude, captured, defined, and done share the secondary text tone, in progress uses the primary tone, and only blocked (danger red) and waiting (attention amber) carry color. |

## Shape semantics in round 4

The values keep round 3's names, but round 4 maps them to GHCapp's roles:

| Shape key | Round-4 role | Dude value |
|---|---|---|
| `radiusSm` | Small inline marks (Strata uses it for counters too) | 6px |
| `radiusMd` | Controls and rows | 6px |
| `radiusLg` | Menus, inputs, segmented controls | 8px |
| `radiusXl` | Composer and dialogs | 14px |

A nested radius equals the inner radius plus the padding: the segmented control is 8px around 6px buttons with 2px padding. Outlined pills (999px) are only for counters and the single header badge.

## Fonts

The Dude and GitHub app (observed) presets use GHCapp's stacks:

- UI: `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`
- Mono: `"Cascadia Mono", "Cascadia Code", Consolas, ui-monospace, "SFMono-Regular", monospace`

Nothing is fetched or bundled. Strata and Clearline keep their own preferred faces with system fallbacks.

## Round-4 bookkeeping inside each preset

Each preset carries a `round4` object:

- `schema`: this file's name.
- `note`: one plain sentence on what changed.
- `changes`: each value that differs from round 3, as `{ mode, token, round3, round4, reason }`. A new token has `round3: null`. An AA adjustment says so in `reason` and gives the ratio it fixed.
- `shapeAndFonts`: geometry and font changes, if any.
