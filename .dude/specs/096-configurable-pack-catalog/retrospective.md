# Retrospective: Configurable pack catalog

## 2026-11-30T13:52:25Z — Ship completion

- Target: `.dude/specs/096-configurable-pack-catalog/` (owner `.dude/ideas/096-configurable-pack-catalog.md`)
- Dispatch: completed (`dude-pack-rubber-duck-retrospective`, advisory only)
- Worked well: explicit custom provenance, same-name decoys, and manifest-bound previews guarded against refreshing from the wrong source. Independent reviews caught real defects, and baseline comparisons kept environmental failures visible without hiding them.
- Minor: `docs/setup.md:30` and `packs/academic-writing/README.md:37,52` still describe the removed `library/packs` layout and the old `--source` meaning, so following them fails. Future cutover inventories should include such install guidance.
- Minor: two new historical-upgrade tests in `scripts/build-release.test.mjs` lose piped JSON on Node 20 for macOS. Lossless capture of the historical engine's output would remove that false signal. Linux Node 20 is unverified, not shown broken.
- Suggestion: check writer-set completeness and authorization size before dispatch, and keep a no-change check from counting the driver's own audit appends as task changes. Fixing both after dispatch cost extra attempts around long acceptance runs.
