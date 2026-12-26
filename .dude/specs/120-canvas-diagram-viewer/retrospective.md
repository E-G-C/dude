# Retrospective: Diagram Viewer for Canvas's Own Diagrams

## 2026-12-26T19:54:30Z — Ship completion

- **Target:** `.dude/specs/120-canvas-diagram-viewer/spec.md` (owner `.dude/ideas/120-canvas-diagram-viewer.md`, task T001)
- **Dispatch outcome:** `completed` (`dude-pack-rubber-duck-retrospective`, advisory only)

### Observations

- **What worked:** The page and the full window share one viewer, so the map can be dragged and zoomed at once while the other four diagrams stay as they were. The browser tests follow what people do: drag without opening a feature, come back to the same place, and reach every feature with the keyboard.
- **What worked:** Trying the mockup in Canvas Review showed that Review could not lock a screen after a drag. The fix belongs to feature 100 and stayed out of this one.
- **Suggestion:** The three questions settled which diagrams to include, but not where dragging starts. The mockup with only a button cost an extra round. Lead the first mockup with what the user wants to do, here "open the map and drag it", and name any extra click.
