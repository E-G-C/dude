# Retrospective: AG-UI and A2UI Runtime Foundation

## 2026-12-18T14:32:45Z — Ship completion

- **Target:** `.dude/specs/118-agui-a2ui-runtime/spec.md` (owner: `.dude/ideas/118-agui-a2ui-runtime.md`)
- **Dispatch outcome:** `completed`

### Advisory observations

- **Strengths / What worked:**
  - Extracting `createCopilotHostAdapter` and `normalizeCopilotEvent` into `src/extensions/dude/lib/copilot-host-adapter.mjs` kept `a2ui.mjs`, `ag-ui.mjs`, `ag-ui-runs.mjs`, and `canvas-server.mjs` free of Copilot SDK dependencies while preserving `needs-you.mjs` session guards via `acquireHostSendSlot`.
  - Independent review and testing across `T001`–`T004` caught concrete security, DoS, and lifecycle defects early (validation bypasses, unbounded array padding, cross-app surface hijacking, destructive stale-revision eviction, method snapshotting, and pre-stream `200 OK` shutdown races), allowing `T005` parity checks to land cleanly on attempt 1 (`819/819` suite, `289/289` `canvas-server.test.mjs`, zero bundle drift).
  - Pointer-only prompts, flat deeply-frozen `AGUI_RUN_TOOL_PARAMETERS`, guaranteed `RUN_ERROR` termination across failure/idle/shutdown/app-drift paths, and pinned `a2ui@1dec625a` + `ag-ui@a2fb96ee` conformance fixtures give `117` a clean protocol foundation with zero Inbox regressions.

- **Major advisory finding (directly relevant to `117`):**
  - **`A2UI_LIMITS.maxStringLength` (`4,096` B) hardcoded in `a2ui.mjs`:** `cloneDataModelValue` and `checkString` enforce `4,096` UTF-8 bytes per string with no per-call override for `256 KiB` multi-surface mini-app streams, `action.context`, or `userEditedValues`. Any declarative mini-app emitting or editing a single `> 4 KiB` document string would fail with `invalid_data_model` / `invalid_input`. Thread an optional `maxStringBytes` option (default `4,096` for Inbox and regex checks; up to `256 KiB` for mini-app streams) when integrating declarative apps in `117`.

- **Minor advisory findings (relevant to `117`):**
  - **Custom-catalog SSE encoding in `canvas-server.mjs`:** `handleAguiRuns` calls `encodeAguiSseEvent(event)` without passing `aguiRuns`'s configured custom `registry`. Expose `registry` on `createAguiRuns` and pass `{ registry: aguiRuns.registry }` when `117` registers the `dude:mini-app` catalog.
  - **Explicit `userEditedPaths: []` release:** `store.startRun` is currently strictly additive on `userEditedPaths`; when `forwardedProps.dudeApp.userEditedPaths` is explicitly supplied (including `[]`), reconcile the protected set to that list so resetting or accepting agent output clears stale locked pointers.
  - **Multi-turn operation compaction:** Multi-turn runs on the same `surfaceId` append `a2ui_operations` indefinitely; compacting prior surface history into one materialized `createSurface` baseline at turn boundaries prevents repeated iterations from hitting the `256`-op / `256 KiB` ceiling.
  - **UTF-8 BOM handling in `a2ui.mjs`:** Replace `new TextDecoder('utf-8', { fatal: false })` in `a2ui.mjs` with the zero-allocation `hasLoneSurrogate` scan already used in `ag-ui.mjs` and `pack-apps.mjs` so BOM-prefixed Windows `.txt`/`.md` files flow into `dataModel` and `action.context` cleanly.

- **Suggestion:**
  - Store validated `forwardedProps.a2uiRendererCapabilities` on `ActiveRunRecord` and return both `a2uiRendererCapabilities` and effective `supportedCatalogIds` from `dude_mini_app_run(op="read")` so `@dude` can inspect negotiated renderer capabilities dynamically.
