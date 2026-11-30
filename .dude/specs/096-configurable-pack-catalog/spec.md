---
title: Configurable pack catalog
slug: configurable-pack-catalog
work_type: design
design_status: approved
approved_direction: "Round 1: custom-source wording; custom-pack-sources.html; SHA-256 b28b10de7b3d0c3775968e9ad6a7692ea3a4a737d8d06fff930622598e5eaadf"
preview_path: .dude/specs/096-configurable-pack-catalog/design/custom-pack-sources.html
---

# Configurable pack catalog

## Outcome and scope

Users choose Dude's built-in catalog folder through `packs_path` in `.dude/metadata/bundle-manifest.md`. An absent field means `packs`; `--packs-path` overrides it for one command. The setting applies to this project's workspace catalog, Dude's configured upstream, eligible packs in `@dude upgrade --all`, pack authoring, and Canvas's built-in Local library and Bundle upstream.

A custom location is used as given. It can be a folder or a supported repository URL, naming either one pack or a folder of packs. Compose `--source` and Canvas's saved sources are custom locations. Dude does not append `packs_path` to them. GitHub folder URLs let a user name a folder inside a repository without another Canvas field.

A pack added from a custom location is marked custom, and its existing profile entry keeps the full location for later refreshes. Unmarked packs, including all pre-change installs, follow the built-in catalog rule. `@dude upgrade --all` continues to update core and eligible upstream packs only; users refresh custom packs separately.

This feature also moves this repository's complete catalog from `library/packs` to `packs` and removes `library/`. It adds no compatibility lookup, old-layout migration, saved-source repair, source registry, or settings screen. Historical ideas and other feature packages stay unchanged. Installs on v1.12.0 or older must first pin v1.14.0 before upgrading again, as the user chose in the owning ledger.

The accepted source behavior is settled. The user approved round 1 of the canonical mock at `preview_path` for Canvas wording.

## User scenarios

### US1: Use a chosen built-in catalog (P1)

A maintainer can organize the project's packs without changing Dude's code or passing a folder on every command.

**Independent test:** Configure `resources/capabilities`, put distinguishable packs there and in decoy catalogs at `packs` and `library/packs`, and use local-only operations.

1. Listing, adding, previewing and applying refreshes of unmarked packs, and verifying read only the selected catalog.
2. Pack-targeted authoring writes into the selected source pack and its declaration, not an installed projection.
3. With no `packs_path` field, these operations use `packs`.
4. A command-path override selects another folder for that invocation without changing the stored setting.
5. Invalid settings and missing local-only catalogs produce a refusal without changing pack files or installed membership. An existing empty catalog is distinguishable from a missing one.

### US2: Separate upstream catalogs from custom locations (P1)

A user can use Dude's configured catalog normally and add a pack from a location with a different layout.

**Independent test:** Use a workspace without a local catalog, a controlled upstream catalog at `resources/capabilities`, and custom sources with distinguishable packs directly at their supplied locations.

1. Ordinary upstream discovery and installation read `resources/capabilities`. An upstream missing that folder reports the searched source and folder.
2. `--source <folder>` reads that folder directly, even when the project setting names another folder and the workspace has a same-name pack.
3. A custom location containing one pack works without an enclosing catalog. A location containing pack folders lists and selects its direct packs.
4. `--source https://github.com/<owner>/<repo>/tree/<ref>/<folder>` reads the named folder at the selected ref. It neither reads `<folder>/<packs_path>` nor consults that repository's settings.
5. An explicit `--packs-path` can still name a folder within a command's selected source. It does not become a project setting.
6. An unavailable explicit location does not fall back to the workspace, Dude's upstream, or a former catalog folder.

### US3: Use the same rules in Canvas (P2)

A Canvas user can tell which folder Dude reads and add a custom source without learning a second catalog-setting rule.

**Independent test:** Use default, nested, and invalid project settings, a custom local folder, and a controlled GitHub folder URL. Exercise the existing Sources and pack-action flows against the approved mock.

1. Local library and Bundle upstream use `packs_path`. Reload continues to read the built-ins and saved sources at the existing explicit read points.
2. Add source accepts a location containing one pack or a folder of packs, including a GitHub folder URL. It reads that location as given and installs nothing.
3. Built-in path displays show the selected value. With an invalid setting, they show the value exactly as written rather than a default or normalized replacement; the existing catalog-operation refusal remains.
4. Custom-source hints and refusal guidance explain the location to supply without mentioning `packs_path`. The local-source route in rate-limit guidance is identical in Sources, Installed/Available, Add source, and the install/refresh dialog for the same failed-read context.
5. Installing from a saved source records a custom pack. Its later refresh uses the recorded location even if Local library now has the same name.
6. Changing `packs_path` after a pack preview makes that preview stale. Apply refuses without changing project pack state, and a fresh preview uses the current configuration.
7. Other copy, labels, controls, layout, and working Canvas behavior remain unchanged. Changed text matches the explicitly approved mock.

### US4: Refresh from the recorded custom location (P1)

A user who added a custom pack can update it without re-entering its address or receiving a same-name pack from somewhere else.

**Independent test:** Add a custom local pack and a pack from a GitHub folder URL, then change those sources. Put conflicting same-name packs in the built-in catalog.

1. Refresh without `--source` reads the recorded custom location, including its repository folder and tracked ref, and updates the installed pack through the normal preview and application flow.
2. A command's explicit `--source` remains an override. A successful refresh from that custom location records the full location used; a failed refresh preserves the previous profile and installed files.
3. If the recorded custom location is unavailable or no longer contains the pack, refresh stops, names that location, and changes nothing. It does not substitute the built-in copy.
4. An unmarked pre-change install follows the configured built-in catalog, even when its recorded source is an obsolete absolute path or resembles a saved custom source.
5. An upgrade with `--all` refreshes only eligible unmarked packs from Dude's upstream. It neither reads nor updates custom packs, including a custom pack whose repository is also Dude's upstream.

## Edge cases

| Condition | Required outcome |
| --- | --- |
| `packs_path` is absent from an otherwise valid manifest | Use repository-root-relative `packs` for built-ins; custom locations remain as given. |
| The field is blank, non-text, absolute, a URL, or contains parent traversal | Keep the existing catalog-operation refusal before catalog access or pack mutation. A custom source or override is not a bypass for invalid configuration. |
| A valid local catalog is missing | Preserve permitted upstream fallback for built-in operations; local-only operations do not fetch or create the missing folder. |
| A built-in upstream lacks the selected folder | Name the source and folder. Do not search another folder; an explicit command override can correct the selection. |
| A custom folder itself contains a pack | Use that pack, not its parent or siblings. A different requested pack name is a refusal. |
| A custom folder contains direct pack folders | Read those packs without adding `packs_path` or searching recursively for another catalog. |
| A GitHub folder URL and an explicit ref are both supplied | The explicit ref selects the revision; the named folder remains selected unless a command-path override explicitly replaces it. |
| A custom pack's source moves, disappears, or becomes unreadable | Name its recorded full location and leave that pack and its profile entry unchanged. |
| A same-name built-in pack appears after a custom install | Custom refresh stays on the recorded custom location. Built-in local-first precedence remains for unmarked packs. |
| An old saved source assumed `library/packs` below its root | Read the saved location as given. Do not rewrite it, append the old path, or infer a replacement. |
| Only `library/packs` exists with no configured path | Do not use it as a fallback. |
| A selected catalog exists but is empty | Report an empty catalog, distinct from an invalid setting, missing location, or missing requested pack. |
| Path resolution encounters a link or non-directory component | Preserve the existing safety refusal. |
| A repository changes after preview | Apply remains bound to the previewed content and full source; it does not turn a tracked custom source into a permanently pinned refresh source. |

## Requirements

### Configuration and built-in selection

- **FR-001:** Dude must read the optional, user-maintained `packs_path` field in `.dude/metadata/bundle-manifest.md` as the sole persistent built-in catalog-folder setting.
- **FR-002:** Dude must use `packs` for built-in catalogs when that field is absent from an otherwise valid manifest.
- **FR-003:** A catalog-dependent operation must reject an invalid `packs_path` before catalog access or pack mutation. A valid value is nonempty text naming a folder relative to a repository root, not an absolute path or URL, and contains no parent-traversal component.
- **FR-004:** Built-in local discovery, add, refresh of unmarked packs, verification, and pack-targeted authoring must use the selected catalog folder.
- **FR-005:** Pack lookups in Dude's configured upstream, including eligible refreshes in `@dude upgrade --all`, must use the project's catalog path unless the command overrides it.
- **FR-006:** A pack command selecting a source must accept an explicit catalog path relative to that source's root.
- **FR-008:** A command-path override must not change the stored project catalog setting.
- **FR-009:** Built-in lookup must preserve local-first selection and permitted upstream fallback; an explicitly selected source must remain exclusive.
- **FR-010:** When no permitted lookup finds the selected catalog, Dude must report the searched source and path without changing project pack state or treating the missing location as an empty catalog.
- **FR-011:** Core upgrades must preserve the local `packs_path` value or its absence.

FR-007 is retired. Its former rule made an explicit custom source inherit the project path; FR-019 replaces that rule. Completed built-in work does not claim FR-019 or the custom-refresh requirements.

### Canvas and repository continuity

- **FR-012:** Canvas must use the selected project path for its built-in workspace and upstream catalog reads and pack actions.
- **FR-013:** Canvas must retain existing labels, controls, layout, and copy outside the source guidance defined below; it must add no separate folder field.
- **FR-014:** This repository must contain its complete pack catalog under `packs/` and no remaining `library/` directory.
- **FR-015:** Current catalog behavior must have no implicit `library/packs` lookup, alias, or fallback.
- **FR-016:** Implementation must leave historical idea and spec files unchanged.
- **FR-017:** Current guidance must describe the setting, default, command overrides, built-in/custom distinction, GitHub folder URLs, custom-pack refresh, and the intentional break for older installs, including the v1.14.0-first path.
- **FR-018:** Source selection must preserve existing pack ownership, preview/confirmation, stale-input, network-access, and caught-failure restoration boundaries.

### Custom locations and updates

- **FR-019:** Compose `--source` and Canvas saved sources must read the supplied location as given unless the command explicitly selects a folder within that source; they must never append the project setting or default.
- **FR-020:** A custom location must support either one pack at that location or a folder of direct pack directories.
- **FR-021:** Compose `--source` and Canvas Add source must accept GitHub folder URLs of the form `https://github.com/<owner>/<repo>/tree/<ref>/<folder>`.
- **FR-022:** Adding a pack from a custom location must mark that installed pack as custom.
- **FR-023:** A successful custom add or refresh must save the full source location, including any repository folder and tracked revision selector, in the pack's existing profile entry.
- **FR-024:** An unmarked installed pack must follow built-in catalog selection, regardless of its previously recorded source location.
- **FR-025:** Refresh of a marked custom pack must use its recorded location unless the command explicitly overrides the source.
- **FR-026:** If a custom refresh cannot read the selected pack from its location, it must name that location and leave installed files and profile bytes unchanged.
- **FR-027:** `@dude upgrade --all` must exclude marked custom packs from both source reads and pack updates.

### Canvas wording and approval

- **FR-028:** When `packs_path` is invalid, built-in path displays must show its value exactly as written, without substituting a normalized value or default.
- **FR-029:** Custom-source guidance must explain that the supplied location can hold one pack or a folder of packs, accepts a GitHub folder URL, and is read as given; it must not mention `packs_path`.
- **FR-030:** Rate-limit refusals must use the same local-source guidance across Sources, Installed/Available, Add source, and the install/refresh dialog, while retaining the existing signed-in/out advice.
- **FR-031:** UI source changes must wait for explicit user approval of the canonical mock at `preview_path`; that approved mock fixes the exact changed text.

## Relevant entities

- **Catalog setting:** The project value used for built-ins; absence means `packs`.
- **Built-in source:** Local library or Dude's configured upstream, read at the selected catalog folder.
- **Custom location:** A supplied folder or supported repository location, including any selected folder and ref. It holds one pack or direct pack directories.
- **Installed pack record:** Existing membership, owned files, and source information, with an explicit custom marker when applicable. Informational old locations never imply that marker.
- **Saved Canvas source:** An existing project source entry used for discovery and custom installs. It is not a second project catalog setting.

## Visual Intent

Follow the existing Settings source form and the familiar practice of pasting a GitHub folder link. The address should say where to read without another field or a layout rule to remember. Keep Fluent's existing inline guidance and refusal presentation; add no source-management screen or new affordance.

### Should Feel

- Predictable: built-ins follow the project setting, and added locations mean the location supplied.
- Consistent: the same local-source advice appears wherever a GitHub read is refused.

### Should Never Feel

- Like a redesign of Settings or a second catalog configuration system.
- Like an error that silently repairs the setting or installs a different source.

## Scope And Surfaces

In scope: path-bearing built-in source details; Add source location hints and validation/refusal text; full source locations in existing pack details and install/refresh facts; and the shared local-source route in rate-limit guidance on Sources, Installed/Available, Add source, and the install/refresh dialog.

Keep Local library and Bundle upstream labels, Location and Ref controls, source read timing, sign-in behavior, trust warnings, dialog actions, navigation, and layout. No custom badge, folder picker, source switcher, automatic retry, or new UI control is needed.

Retain the product vision in `.dude/ideas/052-dude-canvas-ui.md` and the workspace baseline at `.dude/specs/052-dude-canvas-ui/design/fluent-desktop-workspace.html`, with the working source and account flows described in `.dude/specs/084-upstream-packs-in-checkout/spec.md` and `.dude/specs/089-github-login-pack-reads/spec.md`. These are continuity references, not prerequisites or approval for this change. This package replaces their fixed-folder guidance only where the requirements above apply.

## Brand Fit

- Reuse the current visual styles, type, spacing, controls, and focus treatment.
- Show configuration values and locations as text, without turning them into new actions.
- Preserve keyboard behavior and WCAG AA contrast in ordinary and app-following appearances.

## Proposed Direction

Round 1 is approved: one wording-only direction in the existing Canvas presentation. The primary mock at `.dude/specs/096-configurable-pack-catalog/design/custom-pack-sources.html` opens on "Changed text" and is the source of the exact changed strings.

- Bundle upstream details name the folder it reads. Local library shows the `packs_path` value as written (`packs`, `resources/capabilities`, `../x`).
- A GitHub folder source is named `owner/repo/folder`.
- A GitHub folder appears as its URL; install facts and installed records gain a Folder line.
- The Add source note names `pack.md`.
- The "no packs" refusal title is "No packs found". The obsolete "this is the packs folder itself" refusal is removed.

## Visual Success Criteria

- **VSC-001:** Every changed string in the rendered implementation matches the approved canonical mock, including default, nested, invalid-value, custom-folder, and GitHub-folder states.
- **VSC-002:** Custom-source hints and refusal guidance contain no `packs_path` or enclosing-`library/packs` instruction; built-in displays show the correct value, including the invalid value as written.
- **VSC-003:** For each signed-in/out refusal context, the local-source route is identical across all four affected surfaces in FR-030.
- **VSC-004:** Comparisons with the current Canvas show no changes to other copy, labels, controls, layout rules, focus order, or focus return. Text wrapping may follow the changed words, without clipping or page-wide horizontal scrolling at 180, 360, 768, and 1440 CSS pixels and 200% zoom.
- **VSC-005:** Changed text meets 4.5:1 contrast and existing focus indicators meet 3:1 in light and dark appearances; each displayed value comes from actual configuration, a source, or clearly identified proposal test data.

## Success criteria

- **SC-001:** Every US1 operation selects the expected catalog for absent-field, nested-path, and command-override cases, with zero use of decoy catalogs.
- **SC-002:** Every US2 case reads the expected location, including direct single-pack and GitHub-folder sources; neither an override nor an upgrade changes the stored project path.
- **SC-003:** Invalid settings are refused before catalog access or pack mutation; missing locations, missing packs, and existing empty catalogs have distinguishable outcomes.
- **SC-004:** Canvas completes US3 against the approved mock and all visual criteria; a configuration change after preview produces a stale refusal with zero pack-state changes.
- **SC-005:** All pre-move pack names remain available under `packs/`; `library/` is absent; no current lookup depends on the old location; historical idea and spec bytes are preserved.
- **SC-006:** US4 refreshes use the full recorded custom location without selecting a same-name built-in pack; every unavailable-custom case leaves installed files and profile bytes identical to their preimages.
- **SC-007:** An upgrade fixture containing eligible upstream, marked custom, and other ineligible packs reads and updates only the eligible upstream packs. The local catalog setting and custom records remain unchanged.

## Assumptions

- The leading slash in the original idea described this repository's root. Configured catalog paths and command-path overrides remain relative to a source root.
- Canvas retains its current public-GitHub restriction. Other command-supported source transports retain their existing behavior; no new provider is added.
- Existing `--library` remains a local catalog-directory override. Use `--source` to select and track a custom location.
- A command's explicit ref takes precedence over a folder URL's ref; without one, the URL supplies its ref.
- No pre-change install is inferred to be custom, and no old saved source is migrated.
- The development and release channels remain unchanged. No additional prerequisite feature is declared.

## Revision Log

- 2026-11-29T16:24:53Z - define: Staged the accepted built-in/custom source distinction and recorded-location refresh contract. Opened Canvas wording exploration at the exact preview_path; mock creation and explicit approval remain pending.
- 2026-11-29T19:36:28Z - settled: Round 1 mock created at preview_path with a Changed text view; no correction rounds.
- 2026-11-29T19:36:28Z - approved: The user approved round 1 (custom-pack-sources.html, SHA-256 b28b10de7b3d0c3775968e9ad6a7692ea3a4a737d8d06fff930622598e5eaadf) in chat with "approved".
