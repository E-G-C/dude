# Configurable pack catalog: implementation plan

Keep the implemented built-in catalog rule. Add direct custom-location reads and recorded-source refresh, then wire Canvas to the same selection and apply its approved wording.

**Owner:** `.dude/ideas/096-configurable-pack-catalog.md`  
**Spec:** `.dude/specs/096-configurable-pack-catalog/spec.md`

## Technical Context

**Language/Version**: JavaScript ES modules on Node >=20; Canvas frontend JSX. CI tests Node 20 and 22; required browser acceptance needs Node 22+.

**Primary Dependencies**: Node built-ins and the existing Git/GitHub acquisition adapters. Canvas already uses React 19.2.8, Fluent UI 9.74.7, marked 18.1.0, and esbuild 0.28.2. Add no dependency.

**Storage**: Existing fenced JSON in the bundle manifest, profile, and saved-source documents. Keep `packs_path`; extend the existing profile source with an explicit custom marker and, for a remote subfolder, its folder component. Keep saved locations in the existing sources document. No new registry, version, migration, or recovery state.

**Testing**: Node's test runner; existing profile, Compose, acquisition, upgrade, scaffold, build, and format-contract tests; `compose verify`; Dude lint; and the existing Canvas browser harness.

**Target Platform**: Current Linux, macOS, and Windows Node/Git environments and the deployed Canvas extension. Browser acceptance uses the documented Edge/Chrome/Chromium harness.

**Project Type**: Reusable core bundle, command-line tools, source pack catalog, and embedded web UI.

**Performance Goals**: No network request to discover another repository's configuration. Reuse bounded tree traversal, acquisition deadlines, size limits, cancellation, and cleanup. GitHub folder traversal grows with path depth, not with the number of packs.

**Constraints**: No old-layout or saved-source compatibility work; no new user-facing option beyond the defined command contract; no UI source before mock approval; authoritative edits in `src/` and `packs/`; generated output built through existing scripts. Verification leaves no new files in the workspace.

## Validated foundation

T001–T005 remain completed. Their accepted execution evidence is historical, not fresh verification of this re-definition.

| Existing output | Preserve |
| --- | --- |
| Catalog moved to `packs/` | The complete source catalog and removal of `library/`; do not repeat the move. |
| `src/skills/dude-engine/lib/pack-catalog.mjs` | One default literal, optional-field validation, and safe repository-relative resolution. Lint and release validation do not require a local catalog. |
| Compose and acquisition path support | Built-in defaults, explicit `--packs-path`, `--library`, selected-catalog copying in `verify`, `sourceRoot`, bounded GitHub traversal and clones, and the caught `verify --library` failure path. |
| Bundle upgrade | Optional-field preservation, `plan --all --packs-path`, exact-target staging, and preservation of the local setting rather than the target manifest's choice. |
| Manifest and Canvas About | This repository already has `"packs_path": "packs"`; `about.mjs` accepts it. Keep `source_ref: main` and `installed_ref: main`. |
| Agent and skill scaffolds | Pack targets follow the configured catalog; local `dude-local-*` targets and write checks stay unchanged. |

FR-007's old explicit-source default is no longer an active obligation. T003's and T004's coverage excludes it; new tasks own custom selection and refresh. No completion is transferred to those tasks.

## Chosen structure

### Select built-ins and custom locations explicitly

Keep `pack-catalog.mjs` responsible for the project setting. Validate the project value and any `--packs-path` through the existing checks before catalog access. Invalid configuration is still a refusal, including when a custom source is supplied. Compose `status` and `remove` stay catalog-free.

Use the ordinary explicit-option precedence convention:

| Input | Selection |
| --- | --- |
| No custom source | Selected workspace catalog first, then the configured upstream where fetching is allowed; `--packs-path` overrides the project path for this command. |
| Existing `--library <dir>` | Replace only the local catalog candidate with the directory given. Preserve its current behavior; it does not opt a pack into custom-source tracking. |
| Custom local `--source <folder>` | Read that folder itself. With an explicit `--packs-path`, read that subfolder beneath the supplied folder. |
| Custom repository `--source <url>` | Read the repository root, or the folder named by its GitHub folder URL. Never supply the project path as an implicit suffix. |
| Custom repository plus `--packs-path <path>` | The explicit path selects the folder relative to the repository root, replacing any folder component in the URL. |
| Custom refresh without `--source` | Read the full recorded location, including folder and tracked ref. An explicit path/ref option still overrides that invocation's selection. |
| Upgrade `plan --all --packs-path <path>` | Read only eligible built-in upstream packs at that path and the exact target commit. The flag is not available on core-only planning or other upgrade commands. |

An explicit source stays exclusive. `--no-fetch` never permits a remote read. A missing local source must be reported as a missing local location, not handed to Git as a guessed remote. Do not consult a third-party manifest, discover another catalog, or add a compatibility suffix.

### Parse a GitHub folder URL once

Extend the existing pure GitHub location parser in `src/skills/dude-engine/lib/pack-sources.mjs` to return the repository, embedded ref, and folder for the accepted `https://github.com/<owner>/<repo>/tree/<ref>/<folder>` form. Reuse that parsing in Compose/acquisition and Canvas validation rather than adding another source module.

Keep existing credential, host, ref, path, and public-GitHub restrictions. Parse before the acquisition classifier so a folder URL is not mistaken for a clone URL. The explicit command `--ref`, or Canvas's existing nonempty Ref input, wins over the URL's ref. Otherwise use the URL's ref; a plain repository keeps the existing ref default. Do not broaden supported hosts, transport spellings, or authentication.

For saved sources, extend the actual current shapes:

- Local: `{ type: "local", location }`, unchanged, with the supplied folder as the location.
- Remote: `{ type: "remote", repository, ref, folder? }`. `repository` is the repository root; `folder` is the validated relative folder when one was supplied.

The folder is part of the supplied address, not another `packs_path` setting. Omitted `folder` means the custom repository root. Existing entries are read as given; no old entry is rewritten or given an inferred suffix. Remote source identity includes repository and folder, while retaining the current rule that changing only a ref does not create another source. Compare local identities at the selected real folder. Reject an actual duplicate of a built-in location, not every folder in the same repository.

Keep matching purpose-specific within the existing matcher: a custom record matches its full repository/folder or local location, while an unmarked upstream record still matches the upstream repository independently of the current catalog path. Old unmarked records do not need a folder field to remain eligible.

`describeBuiltinSources({ root, upstream })` remains a valid call: any added resolved-path parameter is optional. Upgrade calls it with those two fields today.

### Read one pack or direct pack folders

Update `compose.mjs` and `lib/pack-acquisition.mjs` in place. Resolve a custom location to its selected directory and determine whether it contains a root `pack.md` or direct child pack directories:

1. A root `pack.md` selects one pack. Read its declared name, require the requested name to match for add/refresh, and never enumerate siblings or use the parent as a catalog.
2. Otherwise enumerate the direct pack directories with the existing metadata checks. Missing and empty locations remain different results.
3. Carry the selected directory, its supplied/acquired `sourceRoot`, and the single-pack/catalog distinction in the existing in-memory resolver result. Canvas must be able to list that result without reacquiring it or reinterpreting it as a built-in directory.

Reuse `listCatalogPacks` behind a thin `listResolvedCatalog` export in `compose.mjs` for that current Canvas caller. Command listing and `catalog-reader.mjs` then enumerate the same resolved location; Canvas no longer needs to pass it back through `cmdList` as a built-in `--library` override. This is an in-memory adapter in the existing module, not another source resolver.

For GitHub, walk the selected folder within the resolved commit using the existing tree reader. Listing still downloads only the relevant `pack.md` files; selecting a pack downloads only its subtree and verifies its files. A repository-root custom location uses the root tree directly; do not fake `.` as a valid configured `packs_path`. Non-GitHub clones resolve the same selected location in the checkout. Local sources are read in place.

Keep the current bounds, ref-drift checks, anonymous raw downloads, explicit API access, temporary-root ownership, and cleanup. No recursive catalog search, source cache, generic location framework, or new acquisition process is needed.

### Extend the existing profile source

Keep `installed.<name>` as `{ files, source }`. Extend only the closed source variants validated and serialized by `src/skills/dude-engine/lib/profile.mjs`:

| Source | Recorded source fields |
| --- | --- |
| Built-in local | Existing `type: "local"` and `location`, unmarked. |
| Built-in remote | Existing `type: "remote"`, `repository`, `requested_ref`, and `resolved_commit`, unmarked. |
| Custom local | Existing local fields plus `custom: true`; `location` is the full selected absolute folder, whether a single pack or a catalog. |
| Custom remote | Existing remote fields plus `custom: true` and optional `folder`; repository, folder, and `requested_ref` together retain the full location. Omitted folder means the repository root. |

Only literal `custom: true` marks a custom source. Reject other marker values, unsupported fields, and invalid folder values; use the existing relative-folder validator for a supplied folder. Do not infer custom status from a path, a repository match, saved-source membership, or an old absolute location. Keep existing unmarked entries readable without rewriting them. Add no new predecessor converter.

A custom add records the effective location after explicit options. A successful explicit custom-source refresh records the new location and remains or becomes custom. Both use the existing profile transaction; failed staging or application retains/restores the previous record and files under the current caught-failure contract.

Keep source intent separate from acquisition pinning. Compose's command line treats an explicit `--source` as custom. Its exported calls need only the internal source-intent and tracked-ref arguments used by Canvas: a built-in apply pinned to a repository commit is still built-in, and a custom apply pinned to a commit must retain the original `requested_ref` for its next refresh. There is no new public CLI flag or persistent preview state.

### Refresh and upgrade

In `prepareRefresh`, load and validate the installed entry before choosing its source:

- With explicit `--source`, use that custom location.
- Otherwise, with `source.custom === true`, use the recorded local location or repository/folder/ref exclusively.
- Otherwise, ignore the old source location for selection and keep the built-in local-first/upstream rule.

The recorded source type distinguishes an unavailable local folder from a remote. Preserve the normal preview, file-ownership checks, profile preimage, before-write gate, and restoration behavior. Error text identifies the full selected custom location, including the repository folder. A missing custom pack never falls back to a same-name built-in.

In `upgrade.mjs`, exclude marked custom entries before the existing upstream eligibility match. Keep core-only behavior, exact-commit preparation, path forwarding, and manifest preservation. Its internal Compose child still uses explicit `--source`, `--ref <commit>`, and `--packs-path`; that call represents built-in upgrade intent, not a user adding a custom source. Before retaining a successful child result, serialize that eligible pack's source as the existing unmarked upstream identity, removing custom-only marker/folder fields introduced by the explicit child call. Use the existing staged profile and serializer, not another flag, file, or runner. Preserve the existing no-projected-change behavior that keeps the original record.

Test a marked custom entry whose repository equals Dude's upstream: it must still be excluded. An unavailable custom location must not make `--all` fail, because `--all` does not read it.

### Wire Canvas after approval

Create and inspect the canonical mock while `design_status` is `exploring`. Settling moves it to `proposed`; explicit user approval of the exact current mock moves it to `approved`. Publication of this plan does not authorize UI source changes. T006 is the same Canvas integration slice, proposed open again; its execution waits for that approval.

| Surface | Change |
| --- | --- |
| `src/skills/dude-engine/lib/pack-sources.mjs` | Derive built-ins at the configured path. Validate a custom local source at its supplied folder; remove the obsolete bare-`library/packs` refusal. Keep saved-source limits and normal write/in-use guards. |
| `src/extensions/dude/lib/catalog-reader.mjs` | Remove both explicit `library/packs` arguments and the two-parent source-root calculation. Use the resolver's `sourceRoot` and selected directory; enumerate its single-pack/catalog shape. Pass built-in versus custom intent explicitly for upstream and saved reads. |
| `src/extensions/dude/lib/packs.mjs` | Use the selected path in local catalog input checks. Add the manifest's exact bytes or absence to `packActionRevision`, which currently binds only root, profile, and saved sources. Carry source intent, folder, tracked ref, and pinned commit through existing preview bindings. |
| `src/extensions/dude/lib/packs.mjs` refresh selection | Use marked custom profile provenance directly, not whichever saved source or Local library currently lists the name. Saved-source membership is not required to reconstruct a recorded custom location. Unmarked refresh remains built-in. Preserve existing source-management guards. |
| `src/extensions/dude/lib/pack-action.mjs` | Remove the hard-coded local library. Extend the existing closed child request only with the source information needed above; forward it to Compose. Keep the parent's before-write gate and existing cancellation/credential behavior. |
| `src/extensions/dude/frontend/pack-sources.jsx` | Accept folder URLs in the existing Location input, use the approved custom-source wording, remove obsolete parent-folder advice, and show the built-in path received from the server. Keep labels, fields, actions, and layout. |
| `src/extensions/dude/frontend/settings.jsx` | Pass the same source/path information wherever settings renders pack details and refusal guidance. Its `rateLimitText` calls and `refusalNotes` output must remain consistent with Sources and the dialogs. |

Expose the built-in display value on the existing `projectSources` result in `packs.mjs`: the selected path when valid, and the original configured value when invalid. Keep lookup normalization separate from display; render invalid strings as text without trimming or substituting a default. Retain existing malformed-manifest refusals. The current Canvas server sends this result unfiltered and `use-canvas-data.js` copies it, so neither file needs a change.

The custom local-source route is independent of the project setting. Keep it centralized with `rateLimitText`/`refusalNotes` in `pack-sources.jsx`; change its words only to those approved in the mock. Cover the "089 Accounts" equality assertions across Sources, Installed/Available, Add source, and the install/refresh dialog. Do not add Accounts controls or change sign-in advice.

A preview's bound manifest preimage must be checked through the existing apply path and before-write gate. Changing only `packs_path` after preview must refuse as stale without mutation. Acquiring an approved custom commit must preserve its folder and original tracked selector in the resulting profile.

## Source cutover, guidance, and generated output

T007 finishes the live-reference cutover. Its exact writers are in `tasks.md`; do not expand that set through an unbounded search-and-replace.

- Update README/docs, Compose, upgrade, team-expansion, and skill-authoring guidance, plus the named pack-authoring and a2a references. Document custom locations, GitHub folder URLs, recorded-source refresh, `--packs-path`, and that upgrade accepts the path option only with `plan --all`.
- Document the user-selected v1.14.0-first path for v1.12.0 and older. Do not promise a direct core-only upgrade from every older version or implement compatibility.
- Update both Compose guidance assertions that pin the old wording and the 14 current-format-contract failures identified by the coordinator.
- Fix joined paths and the relocated a2a, Beads, and technical-docs test imports/root calculations, not only literal strings.
- Preserve deliberate `library/packs` decoys, existing predecessor-profile fixtures, historical ideas/specs, and `.dude/metadata/continuation-2026-09-20/` evidence.

T008 is coordinator-owned maintenance of active memory and project guidance. It changes location wording without weakening policy or editing historical decisions; append a current supersession when needed. This definition proposes no memory write.

After approved Canvas changes, T006 runs `node scripts/dude-canvas-ui/build.mjs`. Its writers include `src/extensions/dude/ui/assets/app.js`, the companion `app.js.LEGAL.txt`, and all five existing app-hash pin files: `scripts/build-dev.test.mjs`, `scripts/dude-canvas-ui/build.test.mjs`, `scripts/dude-canvas-ui/browser.test.mjs`, `scripts/dude-canvas-ui/t011-browser.test.mjs`, and `scripts/dude-canvas-ui/t012-installed-host.mjs`. Do not update historical mock hashes.

T009 runs `scripts/build-dev.mjs` after all authoritative edits and guidance changes. Never hand-edit generated core. Its complete writer set includes the generated core, the new generated `pack-catalog.mjs`, and `.dude/metadata/development-base-release.md`, which the existing builder can write or remove. It excludes project guidance, workflows, installed packs, and local customizations.

T010 refreshes only this repository's current installed-map members through the rebuilt Compose command, without `--source`, so their unmarked records follow `packs_path`. Do not hand-rewrite obsolete absolute locations, clean up unowned residue, or alter unrelated local customization. Refresh owns the projected files and normal profile changes.

## Guardrail check

- **Keep it simple (YAGNI):** Reuse current modules, parsers, source records, child processes, and transactions. The marker prevents a proven misclassification of old absolute paths; the folder preserves a supplied address. No new registry, compatibility machinery, cache, source-setting screen, or speculative race defense.
- **UI mockup approval is mandatory:** The exact canonical preview is `.dude/specs/096-configurable-pack-catalog/design/custom-pack-sources.html`. No UI source is authorized while design is exploring or proposed. Preserve explored variants; only the approved mock fixes the changed wording.
- **Ownership and history:** Source edits stay in `src/` and `packs/`; generated output uses builders/Compose. The Spec Lead stages definition and semantic mappings; the coordinator owns publication reconciliation and execution state. Preserve the exact owner, log prefix, board fence, and execution history.
- **Work bounds:** Every remaining writer set is explicitly listed in `tasks.md` and bounded below the 16,384-byte authorization limit. The completed T001 move is not reopened or offered to Work. Reconfirm the concrete lists before claims; extra required writers stop for normal scope handling.
- **Verification isolation:** Keep release builds, fixtures, browser evidence, and temporary acquisition roots outside the repository. Test-only units have no workspace writers. Missing browser/build prerequisites are a prerequisite stop, not permission to install or leave dependencies during a read-only task.

No new project guardrail candidate is needed.

## Phases and traceability

| Phase | Tasks | Coverage |
| --- | --- | --- |
| Setup, completed | T001 | FR-014, FR-016; relocation part of SC-005 |
| Foundation | Completed T002; new T013 | FR-001–003, FR-015, FR-022–024 |
| Built-in callers, completed | T003–T005 | FR-004–006, FR-008–011, FR-015, FR-018 |
| Custom command paths and refresh | New T014–T015 | FR-006, FR-008–011, FR-018–027; US2 and US4 |
| Canvas integration and approved wording | Reopened T006 | FR-012–013, FR-018–026, FR-028–031; US3 and visual criteria |
| Live guidance and delivery | T007–T010 | FR-001–002, FR-004, FR-011, FR-014–018; SC-005 |
| Full acceptance | T011–T012 | SC-001–007 and VSC-001–005 |

The new keys are T013@k3r8d6p1, T014@f7m2v9s4, and T015@n6q1b8w3. Dependencies follow required outputs, not key order or lifecycle chronology. No separate schema, research, checklist, or optimization-objective artifact is needed; the small contracts and checks are contained here.

## Verification approach

Each task has one focused verification, with new cases beside existing callers:

- T013: round-trip marked local/remote sources, including folders, and unchanged unmarked records; reject invalid extra fields without changing ownership lists.
- T014: direct single-pack and catalog locations in local, GitHub, and existing clone adapters; folder URL/ref/path precedence; no implicit project suffix; custom add provenance; and surviving built-in/override cases.
- T015: marked versus unmarked refresh with same-name decoys, full-location retention, source override, unavailable-source no-change results, and `--all` excluding custom packs while leaving eligible upstream packs unmarked.
- T006: one Canvas catalog/source regression group across source/server and required-browser tests. Include nested built-ins, direct custom sources, invalid as-written values, manifest-only stale previews, custom pinned apply followed by a later refresh, and the "089 Accounts" guidance parity checks.

Use controlled GitHub responses and disposable local Git sources, not live remotes. Preserve existing network permission, ownership, preview, cancellation, and restoration regressions. The `pack-sources.mjs` tests are in `src/skills/dude-compose/compose.test.mjs`; the `needs-you.test.mjs` pack fixture also needs the current catalog path.

After source changes:

1. **T009 core delivery:** Rebuild dev output twice and compare bytes. Check source/generated Canvas parity. Build a fresh core-only release with `node scripts/build-release.mjs --out <absolute-directory-outside-the-repository>` and lint that directory with the generated lint command. Never use `dist/` for this task. Verify optional-field preservation and development `main` versus release `latest` behavior without changing source pins.
2. **T010 pack delivery:** Refresh the installed-map members, require repeat previews to show no pending source change, then run `node .github/skills/dude-compose/compose.mjs verify`. Require the complete current catalog inventory, zero failures, and zero removal leftovers, followed by root lint.
3. **T011 unit acceptance:** Follow `.github/workflows/ci.yml` for Node 20 and 22, passing all applicable `*.test.mjs` files explicitly. Include relocated pack tests and prune `node_modules`, `dist`, and `.git`. Record executed, failed, and skipped counts; use the documented platform scheduling where needed.
4. **T012 Canvas acceptance:** Follow `docs/commands.md#canvas-maintainer-acceptance`, using existing scoped prerequisites and a known browser executable. Set `DUDE_CANVAS_ARTIFACTS_DIR` outside the repository. Test committed/generated assets without a hidden rebuild. Run the full list below serially, with nonzero browser cases and no unexplained required skips.

```bash
DUDE_CANVAS_BROWSER_REQUIRED=1 node --test --test-concurrency=1 --test-reporter=tap \
  scripts/dude-canvas-ui/build.test.mjs \
  scripts/dude-canvas-ui/browser.test.mjs \
  scripts/dude-canvas-ui/t011-browser.test.mjs \
  src/extensions/dude/projection.test.mjs \
  src/extensions/dude/work-index.test.mjs \
  src/extensions/dude/needs-you.test.mjs \
  src/extensions/dude/review.test.mjs \
  src/extensions/dude/browser-process.test.mjs \
  src/extensions/dude/canvas-server.test.mjs
```

Set `DUDE_CANVAS_BROWSER` to the documented executable. Retain realistic interaction, keyboard/focus, screenshot, geometry, accessibility, contrast, and failure-transition evidence outside the workspace. Compare only the allowed wording/path changes with the approved mock and current Canvas. Complete the harness before requesting any host-only human observation; harness results do not prove unobserved embedded-host behavior.

## Risks

- UI wording is not approved. The design loop is the next definition/design gate, not an implementation task or an approval inferred from the answers to Q7–Q9.
- Old saved sources are intentionally not repaired, and unmarked old installs intentionally use built-ins. Old cores may reject new profile fields; no backward writer/reader compatibility is planned.
- A lost folder, a custom marker inferred from old paths, or a commit saved as the tracked ref would select the wrong source or freeze custom refresh. The focused source/profile/Canvas checks cover these current failure modes.
- Upgrade's explicit internal source must not accidentally mark built-in packs custom. T015 verifies both retained provenance and exclusion of genuinely custom packs.
- The generated dogfood lint is stale relative to source until regeneration. The coordinator must handle that existing validation condition without claiming readiness or modifying generated files during this staging handoff.
- Builds can touch legal output, the development-base record, and all generated files even when many bytes stay identical. Exact writer lists must include that collateral; release and browser output must stay outside the repository.
