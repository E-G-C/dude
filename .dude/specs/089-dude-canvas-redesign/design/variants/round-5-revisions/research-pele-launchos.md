# Research report: Pele (`obsidianmd/pele`) and LaunchOS, for Dude Canvas

Researcher: built-in research agent, dispatched by coordinator on 2026-12-10. Report saved verbatim below.

**Summary.** Pele is a small, MIT-licensed, pure-TypeScript Mermaid-to-SVG renderer with no runtime dependencies. It renders Dude's current `backlog.mjs flowchart` and `kanban` output as-is. One real caveat: the SVG it returns carries inline `style="..."` attributes. LaunchOS is a closed-source, commercial Launchpad replacement. Its site gives interaction detail (keyboard, search, selection) but no published tile geometry.

## Part 1: Pele

### 1. What it is

- **Source:** https://github.com/obsidianmd/pele. Created 2026-10-05, TypeScript, 5,020 stars at fetch time (GitHub API).
- **Origin:** "developed for Obsidian to render diagrams quickly and match your theme" (https://pele.run/index.md).
- **Author:** `package.json` lists `"author": "kepano"`, LICENSE reads "Copyright (c) 2026 kepano".
- **License:** MIT (LICENSE file, `package.json`, README).
- **Package:** npm `pele`, latest **1.13.0**, published 2026-10-31 (23 versions; pin exact version). Unpacked tarball 2.4 MB.
- **Dependencies:** 0 runtime dependencies (`devDependencies` only).
- **Language and engine:** pure TypeScript compiled by esbuild. No WebAssembly / `.wasm`. Own layout engine targeting Mermaid 12.1.0 syntax (https://pele.run/compatibility.md).
- **Size & speed:** site claims 230 kB gzipped (measured `dist/pele.js`: 729 kB raw, ~273 kB gzipped `-9`); modular imports `pele/core` + `pele/diagrams/<type>` + `pele/lazy` have ESM chunks ~12-17 kB gzipped each. Render time 0.05-0.3 ms (site claim vs Mermaid 6-82 ms).
- **DOM dependence:** `render()` needs no DOM (canvas measurer in browsers, built-in width table elsewhere; confirmed in Node).
- **Output:** `<svg class="pele pele-flowchart" role="graphics-document document">` with `fill="var(--_fg)"` and similar variables.

### 2. Install and integration

- **Install:** `npm install pele` (https://pele.run/#install-title, README).
- **Basic call:** `import { render } from 'pele'; const { svg } = render(source, options);` -> `{ svg, width, height, type, mermaidType, links }`.
- **Container helper:** `mount(el, text, opts)` is synchronous, reads fonts from CSS, re-renders on resize, adds pinch/wheel/drag zoom, returns `{ update, refresh, destroy, error }`.
- **Other API:** `parse()`, `detectType()`, `supports()`, `enableZoom()`, `PeleError` (`code`, `line`, `column`).
- **Theming:** CSS variables on `.pele` or any parent (live updates without re-render): `--pele-bg`, `--pele-fg`, `--pele-muted`, `--pele-line`, `--pele-surface`, `--pele-surface-alt`, `--pele-border`, `--pele-accent`, `--pele-critical`, `--pele-error`, `--pele-font`, `--pele-font-mono`, `--pele-radius`, `--pele-series-1` to `--pele-series-8`. Classes: `.pele-node`, `.pele-edge`, `.pele-cluster`, `.pele-label`, plus `data-id`.
- **Strict-CSP check (`dist/pele.js` v1.13.0):**
  - No `eval`/`new Function`, no `fetch`/XHR/WebSocket/`sendBeacon`/`Worker`, no `<style>`/`CSSStyleSheet`, no runtime URLs other than SVG/XHTML XML namespaces.
  - Uses inline `style="..."` on root `<svg>` and node rects (`style-src 'unsafe-inline'` or `style-src-attr` required — Dude Canvas already allows `style-src 'unsafe-inline'`).
  - **Network-safe options:** pass `{ images: false, links: false }` because image nodes default to allowing `http`/`https` schemes (https://pele.run/security.md). Display errors with `textContent`. Never let diagram authors supply render options.

### 3. Supported diagram types (https://pele.run/compatibility.md)

Supports every diagram type built into Mermaid 12.1.0:
- **Structure & behavior:** Flowchart (`graph`/`flowchart`), Swimlane, Sequence, Class, State (`stateDiagram[-v2]`), Entity relationship, Requirement, Block, Agentflow, Event modeling, Use case.
- **Time & planning:** Gantt, Timeline, User journey, Kanban, Git graph.
- **Charts & maps:** Pie, Mindmap, Quadrant chart, XY chart, Sankey, Radar, Treemap, Venn, Ishikawa, Cynefin, Wardley map, Packet, Tree view, Railroad.
- **Systems & meta:** Architecture, C4 (all 5 variants), Info.
- **Unsupported / differs:** ZenUML/external plugins unsupported; arbitrary HTML labels unsupported (SVG text with line breaks, bold, italic); `click` links work but JS callbacks are ignored; own layout engine so positions differ from Mermaid.

### 4. Direct fit for Dude Canvas

- **Task/Phase DAG (`backlog.mjs flowchart`):** direct fit! Verified in Node on `node backlog.mjs flowchart dude-canvas-ui --root .` -> rendered 590x9745 px (~29.8 kB SVG). Long task descriptions make diagrams tall, so use `maxWidth` + zoom or shorter labels.
- **Kanban (`backlog.mjs kanban`):** direct fit! Strip ```` ```mermaid ```` fences and handle empty-work string.
- **Prerequisite/Ship graph, Lifecycle timeline, Process loops, Team coordination map:** all supported diagram families (`flowchart`, `timeline`, `stateDiagram-v2`, `architecture-beta`, `block-beta`, `mindmap`); `ship-plan` outputs JSON so Dude would emit Mermaid for it.

## Part 2: LaunchOS (https://launchosapp.com)

- Commercial macOS Launchpad alternative (v2.5.1, Remix Design, closed-source). Marketing page assets/CSS must NOT be copied; adapt only the interaction model.
- **Key interaction takeaways for Dude's 3-pane shell (flat, zero glass/blur):**
  1. Type-to-search box filtering live across app name, pack, and alias; Enter launches top/selected item; layered Escape (clear search -> deselect -> close open app).
  2. Responsive CSS grid (`repeat(auto-fill, minmax(Npx, 1fr))`) with vertical scrolling (not paged), capped tile size, icon + short label underneath.
  3. Roving tabindex + arrow keys move the single highlight; highlighting/selecting an app updates the right pane with its description, owning pack, Dude routing, and Launch button.
  4. Pack grouping/filtering so apps connect clearly to the pack that provides them.
  5. Flat neutral surfaces + single accent selection (no Tahoe Liquid Glass, wallpaper blur, or marketing gradients).
