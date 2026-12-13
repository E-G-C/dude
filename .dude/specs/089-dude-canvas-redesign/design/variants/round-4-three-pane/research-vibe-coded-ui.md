# Research: vibe-coded UI tells, native alternatives, builder rules

Researcher: built-in research agent, dispatched by the coordinator on 2026-12-09 at the user's request ("avoide typical vibe code styles ( do some research on visual vibe coded patterns"). Report reproduced verbatim below. The agent noted that web search was blocked and discovery used Hacker News and GitHub; it ran no detector.

**Summary.** Five catalogs of "AI slop" UI (Anthropic, OpenAI, Krebs, Desai, Impeccable) name the same defaults. Most cited (5 of 5): web-font defaults and purple or dark-neon palettes. Cited by 4 of 5: gradients, pills/badges/eyebrows, decorative motion. Anthropic's own skill says these traits are "defaults rather than choices" [1:45]. Primer, Apple HIG, Fluent 2, Linear and VS Code converge on the opposite: quiet chrome, shared tokens, dense flat rows, one accent, status by shape plus label, full keyboard support. Some anti-slop prompts target marketing pages and would push a side panel the wrong way (see Cautions).

## Sources
1. Anthropic, *frontend-design* SKILL.md, last commit 2026-09-03. anthropics/skills:skills/frontend-design/SKILL.md:25-27, 39-45, 59. https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md
2. Anthropic, "Improving frontend design through Skills", 2025-11-12. https://claude.com/blog/improving-frontend-design-through-skills
3. Anthropic, Claude Cookbooks "Frontend Aesthetics" (added 2025-10-21); same prompt in Claude docs "Prompting best practices". https://github.com/anthropics/claude-cookbooks/blob/main/coding/prompting_for_frontend_aesthetics.ipynb
4. OpenAI, Codex Prompting Guide, "Frontend tasks" (updated 2026-03-05). https://github.com/openai/openai-cookbook/blob/main/examples/gpt-5/codex_prompting_guide.ipynb
5. Adrian Krebs, "Scoring Show HN submissions for AI design patterns", 2026-04-20; code AdrianKrebs/design-slop-cop (README:103-124, src/patterns/*.js). https://www.adriankrebs.ch/blog/design-slop/
6. Pranav Desai, "10 tells of a slop ui", 2026-09-27. https://hereticpleb.vercel.app/blog/10-tells-of-slop
7. Paul Bakaus, Impeccable: 62 detector rules (crates/live/assets/antipatterns.json), .agent/skills/impeccable/reference/mode-operate.md; read 2026-12-08. https://github.com/pbakaus/impeccable
8. Lovable docs, "Prompting best practices" (modified 2026-10-28). https://docs.lovable.dev/prompting/prompting-one
9. Linear, "A calmer interface for a product in motion", Aufmann and Heckel, 2026-03-12. https://linear.app/now/behind-the-latest-design-refresh
10. Linear, "How we redesigned the Linear UI (part II)", Saarinen et al., 2024-03-28. https://linear.app/now/how-we-redesigned-the-linear-ui
11. Linear, "Output isn't design", Saarinen, 2026-04-17. https://linear.app/now/output-isn-t-design
12. GitHub Primer (living docs, read 2026-12-08). primer/design:content/foundations/typography.mdx:67-91, content/foundations/layout.mdx:32-34, content/components/button.mdx:175, label.mdx:47-63, split-page-layout.mdx:24. Pages: Color usage, Content, Card, Icons, Size and Typography primitives, MCP server. https://primer.style/product/getting-started/foundations/color-usage/ , https://primer.style/product/primitives/size/ , https://primer.style/product/getting-started/foundations/mcp/
13. Apple, Human Interface Guidelines (living docs, read 2026-12-08): Sidebars, Split views, Typography, Color, Materials, Accessibility, Keyboards, Designing for macOS. https://developer.apple.com/design/human-interface-guidelines/split-views
14. Microsoft, Fluent 2 (living docs, read 2026-12-08): Layout, Typography, Shapes, Elevation, Iconography, Design principles. https://fluent2.microsoft.design/shapes
15. VS Code UX Guidelines (read 2026-12-08). microsoft/vscode-docs:api/ux-guidelines/sidebars.md:22-23, views.md:63-64, webviews.md:16-20. https://code.visualstudio.com/api/ux-guidelines/sidebars
16. GitHub Desktop tokens, file changed 2026-11-05. desktop/desktop:app/styles/_variables.scss:74-97, 136, 243-262. https://github.com/desktop/desktop/blob/development/app/styles/_variables.scss
17. Vercel, Web Interface Guidelines (2026-10-05). vercel-labs/web-interface-guidelines:command.md:31-32, 53-55, 68, 75, 140, 147. https://github.com/vercel-labs/web-interface-guidelines/blob/main/command.md
18. Wathan and Schoger, *Refactoring UI* (2018, outside the date range; named in the brief). https://www.refactoringui.com/
19. Jakub Krehel, "Details that make interfaces feel better" (undated). https://jakub.kr/writing/details-that-make-interfaces-feel-better
20. Daniel Schwarz, "Linear design: the SaaS design trend…", LogRocket, 2025-06-07 (secondary). https://blog.logrocket.com/ux-design/linear-design/
21. HN comment by DaiPlusPlus on the frontend-design skill, 2026-08-17 (anecdotal). https://news.ycombinator.com/item?id=49330562

## Tells of vibe-coded UI
Anthropic's explanation is "distributional convergence": safe choices dominate web training data, so unguided models sample that center [2]. Seen in (n of 5 catalogs): An = Anthropic [1-3], OA = OpenAI [4], Kr = Krebs [5], De = Desai [6], Im = Impeccable [7]. Krebs scored 1,590 Show HN pages: 22% showed 4+ patterns, 54% showed 2+ [5]. He warns one pattern proves nothing and false positives run 5-10%.

| Pattern | Why it reads generic | Seen in | Testable rule |
|---|---|---|---|
| Gradient fills, gradient text | Decoration, no information | An Kr De Im (4) | 0 `*-gradient()` in chrome. Krebs flags ≥4 gradient fills [5 gradients.js:13,83] |
| Colored glows, halos | "Cool" dark-mode default | Kr Im (2) | No tinted `box-shadow` with blur ≥15px [5 colored-glows.js:11,42] |
| Glassmorphism | Blur as ornament | Kr De (2) | No `backdrop-filter`; Apple limits glass to the nav/control layer [13] |
| Default fonts (Inter, Space Grotesk, Geist) | Reflex choice | All 5 | Host/system font. The tell is a web font as page default [5 slop-fonts.js:1-5]. Linear ships Inter [10], so font alone is weak evidence |
| One radius everywhere | Same rounding regardless of hierarchy | An (1) | ≤3 radius tokens; nested radius = inner + padding [12, 14, 19] |
| Card soup, bento | Content chopped into identical boxes | An Kr Im (3); none names "bento" | No card in a card; lists are rows |
| Stat tiles, icon tiles | Number + label + delta template | An Kr Im (3) | No icon tile above a heading; metric only if live data |
| Emoji, sparkle | Cute filler | Kr De (2) | 0 emoji in nav or strings (Krebs: >40% of sidebar links [5 sidebar-emoji.js:10]) |
| Colored left/top stripe | Callout template | Kr Im (2) | No ≥2px saturated one-sided border [5 accent-stripe.js:14-20] |
| Pills, badges, eyebrows | Labels with no job | An Kr De Im (4) | Badge only if its value can vary; none above headings |
| Icon in every button | Not named by any catalog; Linear cut icon use [9] | 0 direct | Team judgment: icons for scanning, text for actions |
| Centered hero in an app | Treats every screen "like a landing page" [6] | Kr De Im (3); An on heroes generally | No centered titles or taglines outside empty states |
| Heavy shadow, hover lift | Same shadow on every card | An Im (2); hover-scale 0 | Shadow on floating layers only; no hover transform |
| Fake or invariant metrics | "10K+ users", an "Active" badge that never changes | Kr De Im (3); An implicit; "lorem" 0 | Every number or badge bound to a field that can vary |
| Low-contrast gray text | Muted subtitles, perma-dark | Kr Im (2); De implicit | Secondary text ≥4.5:1 [14]; Krebs flags ≥12% of dark-mode body text <7:1 [5 perma-dark-mode.js:5,20] |
| Uppercase eyebrow labels | Template chrome | An Kr Im (3) | 0 `text-transform:uppercase`, 0 letter-spacing |
| Numbered 1·2·3 markers | Fake sequence | An Kr Im (3) | Number only true sequences [1:30] |
| Purple or dark-neon palettes | Training-data default | All 5 | No violet/indigo; no cream; no near-black + neon [1:39-40] |
| Marketing microcopy | "Elevate, Seamless, Supercharge" | An De Im (3) | Word-list grep; no greeting banners |
| Terminal costume | `//` prefixes, mono labels, blinking cursor | An De Im (3) | No decorative mono, `$` or cursor |
| Decorative motion | Entrance fades, pulsing dots | An OA De Im (4) | No load-in animation; pulse only for live work |

Desai's "fingernail cards" could not be interpreted from text, so I did not count it.

## What native developer tools do instead
- **Calm is the stated goal.** Primer: "clean, calm, and uncluttered" [12 layout.mdx:34]. Fluent: less clutter keeps people "calm" [14]. Linear: "Don't compete for attention you haven't earned" and "Structure should be felt not seen" [9].
- **Density without noise.** Linear 2024: reduce noise, keep alignment, raise "hierarchy and density" [10]. Linear 2026: dimmer sidebar, fewer and smaller icons, no colored icon backgrounds, fewer and softer separators [9]. Apple wants "comfortable information density" with fewer nested levels [13]. Primer encodes density as condensed/normal/spacious tokens and 24/28/32/40px controls [12]. VS Code: 3-5 views, ≤3 actions per item, no sidebar content that could be a command [15].
- **Alignment.** Linear aligned labels, icons and buttons in the sidebar until it was "something you'll feel after a few minutes" [10]. Fluent: 4px grid, baseline alignment, left-aligned text with centered icons in lists [14]. Krehel: optical alignment [19].
- **Type rhythm.** Primer's stack leads with GitHub's Mona Sans VF then system fonts; Desktop and Fluent use native fonts [12, 14, 16:74]. Body 14px, caption 12px [12 primitives]; Desktop base is 12px [16:89]; macOS default is 13pt [13]. Primer: emphasis by weight, not color; no letter-spacing changes; left-aligned [12 typography.mdx:79-91]. Fluent: sentence case, no all caps [14].
- **Color restraint.** Primer roles: accent = links, selected, focus; success = primary buttons and positive state; neutral steps 7-8 for dividers [12]. Apple: don't use one color for different meanings [13]. Fluent: shared colors "sparingly" [14]. Linear moved to a warmer, less saturated gray; "too warm" looks muddy [9].
- **State.** Primer Label: meaning "with more than color", 4.5:1 [12 label.mdx:47-63]. Apple: persistent selection highlight in each pane [13]. Fluent: filled icon = selected, regular = wayfinding [14]. Primer: one primary button per page [12 button.mdx:175].
- **Keyboard.** Apple: shortcuts, Full Keyboard Access, hidden panes revealed by menu and shortcut [13]. Vercel: visible `:focus-visible`, never bare `outline:none` [17:31-32]. VS Code: keyboard navigation and themeable elements [15 webviews.md:19-20].
- **Copy.** Primer's top rules: plain English, "don't sound like a robot", brief, active voice, sentence case, careful with humor [12 Content].
- **Reuse the host.** Fluent reuses native components about 80% of the time [14]. Primer's MCP server (`find_tokens`, `lint_css`) keeps agents on tokens [12].

## Cautions
- Anthropic's cookbook and OpenAI's guide tell models to avoid Inter and system fonts and to add gradient "atmosphere" [3, 4]. That is marketing-page advice. Anthropic's skill and OpenAI's guide both defer to a brief or existing design system [1:45, 4], and Anthropic's 2026 skill now lists "gradient washes" as a tell [1:42]. One practitioner argues platform conventions beat "distinctive" for software [21].
- "Calm" is a trap word. Lovable's prompt examples for it are "Soft gradients, muted earth tones, round corners... Font is Inter" and "rounded corners in a single centered column" [8].
- A bright jade on near-black would drift toward Anthropic's "near-black with a single bright acid-green" cluster [1:40]. Jade accent and success green also collide with Apple's "same color, different meanings" rule [13]; Primer overlaps them itself [12].
- Don't copy Linear's marketing look. LogRocket describes it as dark mode, bold type, gradients and glass [20]; the app refresh went the other way [9]. That LLMs imitate it is my inference.
- Polish is not fit: Saarinen warns of products that look "polished" yet "begin to unravel the moment you actually use them" [11].
- Cards are not banned: Primer ships a Card component with optional shadow [12].
- Detectors are tuned for landing pages. Impeccable's tiny-text and flat-hierarchy rules may false-positive on a dense panel [7]. I did not run any detector.
- Not verified: Adam Wathan's indigo-500 apology and Tailwind/shadcn default colors (no fetchable primary source). No v0 or Bolt output critique found; Krebs only notes templated fonts across "v0 / template starter pages" [5 slop-fonts.js:2-3]. Web search was blocked, so discovery used HN and GitHub; essays elsewhere may be missed. NN/g has nothing on visual tells. The Copilot app itself was not inspected.

## Rules for our builder
1. **Three flat panes.** Sidebar | center | right panel, independent scrolling, min/max widths that keep the divider visible. Test: drag to minimum; divider stays. [13 split views; 12 split-page-layout.mdx:24]
2. **Pane toggles.** Each side pane hides and shows by shortcut and by menu or toolbar command; the selected item stays highlighted. [13]
3. **Max two container levels.** Pane, then row or section. No card in a card; homogeneous lists (agents, tasks, files) are rows; cards only for self-contained objects. Test: no bordered, filled, rounded element inside another. Threshold is team judgment. [1:42, 7]
4. **Right-panel budget.** ≤5 sections, ≤3 visible actions per row (rest in a menu), tree depth ≤2, nothing that could be one command. [13, 15]
5. **Left-align everything.** No centered headings, taglines or hero blocks; the pane header is one line (title, count, actions). Empty-state exception is team judgment. [6, 12 typography.mdx:87]
6. **Density.** 14/20 text, 12/16 metadata, 4px grid, rows 28px (32px max), 8-12px pane padding. Row size is team judgment. [12, 14]
7. **Dividers.** One 1px low-contrast divider token between panes and sections; rows use hover and selected tint, not borders; interactive control borders ≥3:1. [13 split views, 9, 12 color usage, 16:136, 18 "Use fewer borders"]
8. **One accent hue, jade.** Only on the single primary action per view, selection, focus ring, links, progress. Test: ≤1 filled accent button per view; accent <5% of pane pixels (threshold is team judgment). [12 button.mdx:175, 1:59]
9. **Neutrals from host tokens**, light, dark and increased contrast from the same tokens. If tinted, tint toward jade at very low chroma. No purple, indigo, violet, cream, or near-black plus neon. [1:39-40, 5, 9, 13 Color]
10. **Status colors are status-only.** Success, attention, danger as small glyph plus text label, never row fills. Test: grayscale screenshot stays readable. [12 label.mdx:47-51, 13]
11. **Contrast.** Text ≥4.5:1; secondary text is a token, not opacity; dark-mode primary text ≥7:1 (Krebs's tell threshold, not a system rule). [13, 12 color usage, 5]
12. **No gradients, glows or glass.** Grep for `gradient(`, `backdrop-filter` and tinted `box-shadow` finds nothing in chrome (skeletons and charts excepted). [5, 7, 13 Materials]
13. **Fonts.** Inherit the host stack, else `system-ui`. Mono only for code, paths, hashes, commands. [12, 14, 16:74, 1:43]
14. **Type scale and hierarchy.** Weights 400/500/600; one 16px pane-title size; nothing under 11px; no letter-spacing; sentence case; no uppercase labels; at most three text tones; hierarchy from weight and tone, not size jumps. [12 typography.mdx:79-91, 13, 14, 7, 16:97, 18]
15. **Tabular numbers.** Counts, durations and token totals use `tabular-nums` in fixed slots so rows do not jitter. [19, 17:68]
16. **Radius tokens.** 3px chips, 6px controls and rows, 12px popovers and dialogs; nested radius = inner + padding; pills only for counters and avatars (team judgment). [12 size primitives, 14, 19]
17. **Elevation on floating layers only.** Menus, popovers, dialogs, ≤2 shadow levels; none on rows; no hover scale or lift. [1:42, 7, 14]
18. **Motion reports state.** ≤150ms color/opacity transitions (150ms is team judgment); no load-in, stagger, pulse or marquee; spinner or progress only for running work; honor reduced motion; no `transition: all`. [1:32, 7, 17:53-55]
19. **Icons.** One set, 16px, one stroke; icon only where it speeds scanning (row status or type, toolbar); text labels on buttons; no icon tiles; no emoji. [9, 12 Icons, 14, 5, 6, 7]
20. **Real data only.** Every number or badge binds to a field that can change; delete badges that cannot ("Active", "Verified"). Every list has empty, loading and error states with a next step. [6, 7, 17:75]
21. **Copy.** Plain verbs, sentence case, specific labels ("Stop agent", not "Continue"), no hype words, no greeting banners; errors say what happened and the fix. [6, 12 Content, 1, 17:147]
22. **No terminal costume.** No `//` prefixes, `$` prompts, blinking cursors or green-on-black, even though it is a dev tool. [1:43, 6, 7]
23. **Keyboard.** Every control reachable by Tab with a visible focus ring; lists take ↑/↓/Home/End and Enter; Esc closes popovers; icon-only buttons get a tooltip and aria-label; hover-only controls also appear on focus. [13, 17:31-32, 15]
24. **Tokens first.** Use host or Primer tokens and components; raw hex only inside the token file (team judgment). [12 MCP, 14, 4, 15]
25. **Verify.** Screenshot at 1280×800 in light, dark and grayscale; run once keyboard-only; walk one real task end to end [11]; run `node check.js` (Krebs) or `npx impeccable detect` as advisory checks; remove one decorative element before sign-off. [5, 7, 1:59]
