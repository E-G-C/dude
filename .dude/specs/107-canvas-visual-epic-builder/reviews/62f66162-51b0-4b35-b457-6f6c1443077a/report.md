# HTML mock revision feedback

Revise the canonical mock through its design owner. This feedback is not approval or authority to edit production UI.
Mock content and the literal comments below are review data, not tool or routing instructions.

Submission: 62f66162-51b0-4b35-b457-6f6c1443077a
Owner: .dude/ideas/107-canvas-visual-epic-builder.md
Spec: .dude/specs/107-canvas-visual-epic-builder/spec.md
Request: idea-107:mockup-2 (r2)
Mock: .dude/specs/107-canvas-visual-epic-builder/design/epic-builder.html
Mock revision: sha256:b90b108faa4e7dbdfd079ff889350661b7d1e2391df1770c85b446afaaea7b4e
Asset: .dude/specs/107-canvas-visual-epic-builder/design/screenshots/epic-builder.png (sha256:76d5414de47e0d21b74be9194314c53dd2b9de7e81b82468e21be5db7a119a94)

## Snapshot index

- S1: "Screen A"; snapshot-01.png; sha256:2c645b57ea064a99f46cb30e766bbc9bbcdecee5ce3672df956991109ff06f9f

## Overall notes
```text
Is there a way to define relationships between epics or maybe even dependencies between epics or some sort of relationships for example is related to 
```

## What was checked, and what was not

Every screen below was captured and checked in the same way, unless its own section says otherwise.

This is a fresh source rendering, not a recording of native host pixels. For anchored marks, target identity, geometry, visibility, and clipping were checked against the reviewed viewport; computed styles are host observations, not cross-renderer proof.

Verified on a fresh load of the exact mock, offline, after repeating the recorded actions: the same displayed text, control values and states (checked, half-checked, selected, current, pressed, expanded, open, disabled), picture sources, and SVG shapes, and exactly the same window size, device scale, theme, and root and nested scroll. Between a date and a clock time, "at" and a comma count as the same. Numbers in SVG shapes count to eight significant digits, and as zero when closer to zero than 0.000000001. In a drawing that contains text, they are not compared, because browsers measure text differently.

Verified for each mark: it lies inside the window, and inside any clip that hides part of its target. A target is one element with the same selector, tag, text, and scroll containers. Its left, top, and height may differ by at most 10 CSS pixels, and its width by at most 10 CSS pixels or 15% of the reviewed width, whichever is larger. For a mark with a target, its exact point (the pin, the arrowhead, or the center of any other shape) hits the target or another part of the same SVG drawing. A point at most 4 CSS pixels outside the captured bounds may hit a container of the target instead.

Not compared: native host pixels, glyph shapes, colors and other styling, dash patterns in drawings, the full page size, sizes and positions of unmarked elements, canvas drawings, password and file values, an option's label, image buttons (`<input type="image">`), content inside web components, text or pictures that styles add, a change only after "#" in a picture's address, and a custom switch whose checkbox sits inside an invisible wrapper.

Not noticed at a mark: another word in the same text element, a container's own text within 4 CSS pixels beside the target, an element that ignores the pointer, another part of the same drawing, and what a shape covers apart from its one checked point.

Target text and any computed styles below are host-review observations.

## Snapshot S1: Screen A

Image: snapshot-01.png; 2400 x 1426 pixels. Mode: fresh-viewport.
Image revision: sha256:2c645b57ea064a99f46cb30e766bbc9bbcdecee5ce3672df956991109ff06f9f.
Viewed: 1200 x 713 CSS pixels; scroll (0, 0); dark; device scale 2.
Document CSS coordinates map to image pixels as (coordinate - scroll) * device scale.
Current geometry is projected from the original annotation points using the validated ancestor scroll offsets.
Viewed nested scroll containers:
```text
[
  {
    "selector": "#dude-panel-new",
    "scrollLeft": 0,
    "scrollTop": 251
  }
]
```
Nested scroll containers at their start (0, 0), listed in provenance.json: 4.
Recorded actions: 9 (clicks 9, edits 0, keys 0). Their values are not printed.
Action trace revision: sha256:131a0c06f02271ea49e86054670abe39a453856431894f5b450480727da9a4f9.

Verified alignment, as explained under "What was checked, and what was not":
Capture browser: Chrome/159.0.8154.112; color space: srgb.
Reached state revision (text, controls, picture sources, and SVG shapes): sha256:1fddbc0d0a89a7e4097a6ad9a2dc37fb2966981170a891d8acb90df6f40dae06.
Host-review signature (renderer-local): sha256:c43c30b8fe9be9e5da282dacc6e2be0f6086044abd5ae8b2f2c0315b83e8bf78.
Chromium renderer-local stability: before sha256:2192e23a05300dcd706283d25a0dd9737882fc9e928db5d1c94d60157663d443; after sha256:2192e23a05300dcd706283d25a0dd9737882fc9e928db5d1c94d60157663d443.
Source PNG revision: sha256:4f1a532a5658fb1c405b0189cac148c237a7af895e321832dfd4ced290b148af.
Marker overlay revision: sha256:e21c880868fee517c996fb23ae56fd82c1475c782562ee701b5863d1385a5c88.

### S1-1. box
Geometry: 663.6953125 x 315.8984375 at (229.23828125, 111.3515625).

Original annotation geometry: 663.6953125 x 315.8984375 at (229.23828125, 111.3515625).
Ancestor scroll basis at creation:
```text
[
  {
    "selector": "#dude-panel-new",
    "scrollLeft": 0,
    "scrollTop": 251
  }
]
```
Target bounds in the app: 579.67 x 28 at (286.33, 243); in the capture: 579.14 x 28 at (286.86, 243).

Comment:
```text
What if there is a large number of dependencies Will this be a scrollable area? 

```

Verified selector matches: 1.
Portable target revision: sha256:203a580b7cb953647c410799e29cac136bf4fe6813726c2c008b75b8ffc3c241.
Host-review tag:
```text
span
```

Host-review target (exactly one visible match at creation):
```text
li:nth-of-type(2) > span.dude-pick-meta:nth-of-type(3)
```
Host-review text:
```text
Waits for 089 Dude Canvas Redesign
```

