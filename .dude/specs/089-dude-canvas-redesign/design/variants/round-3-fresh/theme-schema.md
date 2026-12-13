# Dude Canvas theme preset schema (round 3)

Every Canvas theme is one JSON file with this shape. The mock and any later implementation read only these semantic tokens, so every theme recolors the same UI. Name CSS custom properties `--d-<token>`, replacing dots with dashes (for example `bg.canvas` becomes `--d-bg-canvas`).

```jsonc
{
  "id": "strata",                       // kebab-case, unique
  "name": "Strata",                     // display name in the theme gallery
  "description": "One plain sentence a user sees under the preview card.",
  "source": {
    "pack": "strata",                   // or null for Canvas-owned themes
    "files": ["packs/strata/... or .github/skills/dude-pack-strata-visual/tokens/strata.css"],
    "note": "Baked, validated copy. Canvas never reads an installed pack at runtime."
  },
  "fonts": {
    "ui": "CSS font-family stack",
    "display": "CSS font-family stack for page titles",
    "mono": "CSS font-family stack",
    "baseSize": "14px",
    "bundling": "Which faces would need bundling with Canvas (no network fonts are allowed) and what the system fallback looks like."
  },
  "shape": { "radiusSm": "4px", "radiusMd": "6px", "radiusLg": "10px", "radiusXl": "14px", "borderWidth": "1px" },
  "signature": [
    "3-6 short rules a builder must follow while this theme is active so it stays recognizable, e.g. 'no shadows; separate planes with 1px rules'."
  ],
  "modes": {
    "light": { "<token>": "<CSS color or box-shadow>" },
    "dark":  { "<token>": "<CSS color or box-shadow>" }
  },
  "contrast": {
    "light": { "fg.muted on bg.selected": 4.71 },
    "dark":  { "fg.muted on bg.selected": 4.66 }
  }
}
```

## Required tokens (both modes)

| Token | Use | Minimum (WCAG 2.2 AA) |
|---|---|---|
| `bg.canvas` | Page behind cards and panels | - |
| `bg.surface` | Cards, panels, list rows | - |
| `bg.raised` | Dialogs, popovers, sticky bars, the capture composer | - |
| `bg.sunken` | Inputs, code, inset wells | - |
| `bg.hover` | Hover tint over surface (solid or rgba) | - |
| `bg.selected` | Selected row or card | - |
| `fg.default` | Body text | 4.5:1 on canvas, surface, raised, sunken, selected |
| `fg.muted` | Secondary text | 4.5:1 on canvas, surface, raised, sunken, selected |
| `fg.subtle` | Tertiary text, used only on surface and raised | 4.5:1 on surface and raised |
| `fg.onAccent` | Text on `accent.emphasis` | 4.5:1 |
| `fg.link` | Links | 4.5:1 on canvas and surface |
| `border.default` | Card and panel edges (decorative) | - |
| `border.muted` | Dividers | - |
| `border.control` | Input, checkbox, and button outlines | 3:1 against the adjacent background |
| `accent.fg` | Accent text and icons | 4.5:1 on surface |
| `accent.emphasis` | Primary button fill, selected indicator bar | 3:1 against the adjacent background |
| `accent.subtle` | Tinted accent background | `fg.default` and `accent.fg` reach 4.5:1 on it |
| `focus.ring` | Focus indicator | 3:1 against the adjacent background |
| `success.fg`, `success.subtle` | Positive state | fg 4.5:1 on surface and on its subtle |
| `attention.fg`, `attention.subtle` | Waiting or warning | same |
| `danger.fg`, `danger.subtle` | Blocked or error | same |
| `info.fg`, `info.subtle` | Neutral information | same |
| `stage.captured`, `stage.defined`, `stage.progress`, `stage.blocked`, `stage.done`, `stage.closed` | Lifecycle stage color (always paired with an icon and a word) | 4.5:1 on surface (it is used for stage text) |
| `crew.1` ... `crew.8` | Specialist avatar fills | `fg.onCrew` reaches 4.5:1 on each |
| `fg.onCrew` | Avatar initials | as above |
| `shadow.card`, `shadow.overlay` | CSS `box-shadow` values or `none` | - |
| `scrim` | Modal backdrop (rgba) | - |

Fill the `contrast` object with the measured ratio for every pairing in the Minimum column, using the WCAG relative-luminance formula. Composite any rgba over the background it sits on before measuring. Every listed pair must pass. If a system's own value fails, adjust the smallest amount needed and list each adjustment in `signature` or a `notes` field, naming the original value.

## Mode coverage

A theme may supply a light and a dark mode. If a source system has only one mode, design the other with the same signature rules and say so in `description`.
