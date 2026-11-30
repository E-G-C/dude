# Retrospective: Raise the Node.js minimum to 24

## 2026-11-30T19:52:59Z — Ship completion

- Target: `.dude/specs/097-raise-node-minimum/` (owner `.dude/ideas/097-raise-node-minimum.md`)
- Dispatch: completed (`dude-pack-rubber-duck-retrospective`, advisory only)
- Worked well: scope stayed lean, and independent review caught an over-broad CI-matrix test. Acceptance kept existing failures apart from regressions instead of counting them as passing coverage.
- Major: none observed.
- Minor: T002's first verification oracles counted inherited uncommitted edits (a HEAD comparator) and the driver's own audit writes as task changes. That repeated 096's lesson and cost two avoidable retries. Recommended fix: snapshot the reviewed bytes at task start, then check complete file deltas, accounting separately for the exact driver-owned audit paths. Do not rely on HEAD equality or raw file counts.
- Suggestions: none beyond that fix.
