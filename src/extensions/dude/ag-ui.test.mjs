// @ts-check
/**
 * Unit tests and upstream conformance fixtures for the pure, zero-dependency
 * AG-UI 1.0 protocol core, SSE framing, and in-memory `(threadId, surfaceId)`
 * surface run store (`lib/ag-ui.mjs`).
 *
 * Wire conformance fixtures are pinned to `ag-ui-protocol/ag-ui` `main@a2fb96ee`
 * and paired with official A2UI 1.0 operations from `lib/a2ui.mjs`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  A2UI_LIMITS,
  DEFAULT_A2UI_CATALOG_ID,
  createA2uiRegistry,
} from './lib/a2ui.mjs';
import {
  AGUI_A2UI_ACTIVITY_TYPE,
  AGUI_EVENT_TYPES,
  AGUI_LIMITS,
  AGUI_PROTOCOL_VERSION,
  AguiError,
  createA2uiActivitySnapshotEvent,
  createRunErrorEvent,
  createRunFinishedEvent,
  createRunStartedEvent,
  createSurfaceRunStore,
  encodeAguiSseEvent,
  parseAguiSseChunk,
  validateAguiEvent,
  validateRunAgentInput,
} from './lib/ag-ui.mjs';

const AGUI_SOURCE_PATH = fileURLToPath(new URL('./lib/ag-ui.mjs', import.meta.url));
const FORBIDDEN_PATH_KEYS = Object.freeze([
  'path',
  'filePath',
  'fullPath',
  'savePath',
  'targetPath',
  'webkitRelativePath',
  'overwritePath',
  'outputPath',
  'writePath',
]);
const SAMPLE_APP_FORBIDDEN_RE = /prose.?polisher/i;

/**
 * Helper building a minimal valid AG-UI 1.0 `RunAgentInput` fixture.
 * @param {Record<string, unknown>} [overrides]
 */
function makeRunInput(overrides = {}) {
  return {
    threadId: 'thread-1',
    runId: 'run-1',
    messages: [{ id: 'msg-1', role: 'user', content: 'Run pass' }],
    state: {},
    tools: [],
    context: [],
    forwardedProps: {},
    ...overrides,
  };
}

/**
 * Helper building a valid A2UI 1.0 `createSurface` operation with inline components and dataModel.
 * @param {string} surfaceId
 * @param {Record<string, unknown>} [dataModel]
 * @param {unknown[]} [components]
 */
function makeCreateSurfaceOp(surfaceId, dataModel = { draft: { body: 'Initial', title: 'Draft' } }, components) {
  return {
    version: '1.0',
    createSurface: {
      surfaceId,
      catalogId: DEFAULT_A2UI_CATALOG_ID,
      components: components ?? [
        { id: 'root', component: 'Column', children: ['hdr', 'body', 'btn'] },
        { id: 'hdr', component: 'Text', variant: 'h3', text: { '@path': '/draft/title' } },
        { id: 'body', component: 'TextField', variant: 'longText', label: 'Body', value: { '@path': '/draft/body' } },
        { id: 'btn', component: 'Button', label: 'Apply', action: { event: { name: 'apply_pass' } } },
      ],
      dataModel,
    },
  };
}

// ---------------------------------------------------------------------------
// Static purity, browser+Node portability, and core genericity invariants
// ---------------------------------------------------------------------------

test('lib/ag-ui.mjs imports only ./a2ui.mjs with zero node:*, Buffer, new RegExp, Copilot SDK, or sample-app strings', () => {
  const source = fs.readFileSync(AGUI_SOURCE_PATH, 'utf8');

  const importMatches = [...source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.deepEqual(importMatches, ['./a2ui.mjs'], 'must import exclusively from ./a2ui.mjs');
  assert.doesNotMatch(source, /\brequire\s*\(/, 'must not call require()');
  assert.doesNotMatch(source, /node:/, 'must not reference node:* built-ins');
  assert.doesNotMatch(source, /\bBuffer\b/, 'must not reference Buffer anywhere (including comments)');
  assert.doesNotMatch(source, /\bnew\s+RegExp\b/, 'must not use dynamic new RegExp anywhere');
  assert.doesNotMatch(source, /@github\/copilot-sdk/i, 'must not reference Copilot SDK');
  assert.doesNotMatch(source, /copilot-host-adapter|needs-you/i, 'must stay decoupled from host adapters and handoff');
  assert.doesNotMatch(source, SAMPLE_APP_FORBIDDEN_RE, 'must stay generic without sample-app strings');

  assert.equal(AGUI_PROTOCOL_VERSION, '1.0');
  assert.equal(AGUI_A2UI_ACTIVITY_TYPE, 'a2ui-surface');
  assert.ok(Object.isFrozen(AGUI_EVENT_TYPES));
  assert.ok(Object.isFrozen(AGUI_LIMITS));
  assert.deepEqual(Object.keys(AGUI_EVENT_TYPES).sort(), [
    'ACTIVITY_SNAPSHOT',
    'RUN_ERROR',
    'RUN_FINISHED',
    'RUN_STARTED',
  ]);
  assert.equal(AGUI_LIMITS.maxPayloadBytes, 256 * 1024);
  assert.equal(AGUI_LIMITS.maxRunBodyBytes, 320 * 1024);
  assert.equal(AGUI_LIMITS.maxOperationsPerSurface, 256);
  assert.equal(AGUI_LIMITS.maxSurfacesPerStore, 32);
  assert.equal(AGUI_LIMITS.maxEventsPerRun, 64);
  assert.equal(AGUI_LIMITS.maxIdBytes, 160);
  assert.equal(AGUI_LIMITS.maxStringBytes, 4096);
  assert.equal(AGUI_LIMITS.maxUserEditedPaths, 128);
});

// ---------------------------------------------------------------------------
// Upstream conformance pinned to ag-ui-protocol/ag-ui main@a2fb96ee: RunAgentInput
// ---------------------------------------------------------------------------

test('AG-UI 1.0 conformance (main@a2fb96ee): validates RunAgentInput with all roles, both a2uiAction shapes, and dudeApp', () => {
  const middlewareActionInput = {
    threadId: 'thread-conformance-1',
    runId: 'run-conformance-1',
    parentRunId: 'run-parent-0',
    messages: [
      { id: 'm-sys', role: 'system', content: 'Be concise.' },
      { id: 'm-dev', role: 'developer', content: 'Follow verified routes.', name: 'coordinator' },
      { id: 'm-usr', role: 'user', content: [{ type: 'text', text: 'Check this text.' }] },
      {
        id: 'm-ast',
        role: 'assistant',
        content: 'Calling tool.',
        toolCalls: [{ id: 'tc-1', type: 'function', function: { name: 'inspect', arguments: '{"mode":"fast"}' } }],
      },
      { id: 'm-tool', role: 'tool', toolCallId: 'tc-1', content: '{"ok":true}' },
      { id: 'm-act', role: 'activity', activityType: 'a2ui-surface', content: { a2ui_operations: [] } },
      { id: 'm-rsn', role: 'reasoning', content: 'Checking invariants.' },
    ],
    state: { iteration: 2, flags: { active: true } },
    tools: [{ name: 'inspect', description: 'Inspect text', parameters: { type: 'object', properties: {} } }],
    context: [{ description: 'locale', value: 'en-US' }],
    forwardedProps: {
      a2uiAction: {
        userAction: {
          name: 'apply_pass',
          surfaceId: 'sample-pack:demo-app',
          sourceComponentId: 'btn',
          timestamp: '2026-12-18T11:30:00.000Z',
          context: { tone: 'clear', preserveVoice: true },
        },
      },
      dudeApp: {
        pack: 'sample-pack',
        appId: 'demo-app',
        appRevision: `sha256:${'a'.repeat(64)}`,
        surfaceId: 'sample-pack:demo-app',
        route: { kind: 'skill', name: 'dude-pack-sample-pack-transform' },
        mode: 'concise',
        input: 'Line 1\nLine 2\twith tab',
        files: [
          { name: 'notes.md', mimeType: 'text/markdown', content: '# Draft\nHello world\n' },
        ],
        userEditedPaths: ['', '/draft/body', '/draft/body', '/meta/a~1b'],
      },
      a2uiRendererCapabilities: {
        '1.0': {
          supportedCatalogIds: [DEFAULT_A2UI_CATALOG_ID, 'https://dude.internal/catalogs/mini-app-v1'],
        },
      },
    },
  };

  const validated = validateRunAgentInput(middlewareActionInput);
  assert.ok(Object.isFrozen(validated));
  assert.ok(Object.isFrozen(validated.forwardedProps));
  assert.ok(Object.isFrozen(validated.forwardedProps.a2uiAction));
  assert.ok(Object.isFrozen(validated.forwardedProps.dudeApp));
  assert.equal(validated.threadId, 'thread-conformance-1');
  assert.equal(validated.parentRunId, 'run-parent-0');
  // @ag-ui/a2ui-middleware userAction normalizes to canonical A2UI 1.0 action envelope.
  assert.deepEqual(validated.forwardedProps.a2uiAction, {
    version: '1.0',
    action: {
      name: 'apply_pass',
      surfaceId: 'sample-pack:demo-app',
      sourceComponentId: 'btn',
      timestamp: '2026-12-18T11:30:00.000Z',
      context: { tone: 'clear', preserveVoice: true },
    },
  });
  // Duplicate pointers deduplicated and "" canonicalized to "/".
  assert.deepEqual(validated.forwardedProps.dudeApp.userEditedPaths, ['/', '/draft/body', '/meta/a~1b']);

  // Idempotent round-trip over JSON serialization boundary (official v1.0 action shape).
  const roundTripped = validateRunAgentInput(JSON.parse(JSON.stringify(validated)));
  assert.deepEqual(roundTripped, validated);

  // Official A2UI 1.0 action envelope accepted directly, and omitted context defaults to {}.
  const v1Direct = validateRunAgentInput(makeRunInput({
    forwardedProps: {
      a2uiAction: {
        version: '1.0',
        action: {
          name: 'submit_form',
          surfaceId: 'surf-direct',
          sourceComponentId: 'go',
          timestamp: '2026-12-18T11:31:00Z',
        },
      },
    },
  }));
  assert.deepEqual(v1Direct.forwardedProps.a2uiAction.action.context, {});

  // @ag-ui/a2ui-middleware userAction with omitted context also defaults to {}.
  const middlewareNoCtx = validateRunAgentInput(makeRunInput({
    forwardedProps: {
      a2uiAction: {
        userAction: {
          name: 'submit_form',
          surfaceId: 'surf-mw',
          sourceComponentId: 'go',
          timestamp: '2026-12-18T11:31:00Z',
        },
      },
    },
  }));
  assert.deepEqual(middlewareNoCtx.forwardedProps.a2uiAction.action.context, {});

  // Mutating original caller object after validation does not affect frozen result.
  middlewareActionInput.forwardedProps.dudeApp.files[0].content = 'MUTATED';
  assert.equal(validated.forwardedProps.dudeApp.files[0].content, '# Draft\nHello world\n');
});

test('validateRunAgentInput enforces exact payload/body caps (256 KiB payload vs 320 KiB body) and rejects invalid/unsafe inputs', () => {
  // Exact 256 KiB dropped file fits inside the 320 KiB total body ceiling.
  const exact256k = 'a'.repeat(AGUI_LIMITS.maxPayloadBytes);
  const okAt256k = validateRunAgentInput(makeRunInput({
    forwardedProps: {
      dudeApp: {
        pack: 'sample-pack',
        appId: 'demo-app',
        appRevision: 'rev-1',
        files: [{ name: 'large.txt', mimeType: 'text/plain', content: exact256k }],
      },
    },
  }));
  assert.equal(okAt256k.forwardedProps.dudeApp.files[0].content.length, AGUI_LIMITS.maxPayloadBytes);

  // 256 KiB + 1 B input or file content is rejected with payload_too_large.
  const over256k = 'a'.repeat(AGUI_LIMITS.maxPayloadBytes + 1);
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      forwardedProps: { dudeApp: { pack: 'sample-pack', appId: 'demo-app', appRevision: 'rev-1', input: over256k } },
    })),
    (err) => err instanceof AguiError && err.code === 'payload_too_large',
  );
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      forwardedProps: {
        dudeApp: {
          pack: 'sample-pack',
          appId: 'demo-app',
          appRevision: 'rev-1',
          files: [
            { name: 'a.txt', mimeType: 'text/plain', content: 'x'.repeat(200 * 1024) },
            { name: 'b.txt', mimeType: 'text/plain', content: 'y'.repeat(60 * 1024) },
          ],
        },
      },
    })),
    (err) => err instanceof AguiError && err.code === 'payload_too_large',
  );

  // Total body > 320 KiB (even when individual payloads are <= 256 KiB) is rejected with payload_too_large.
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      state: { blob: 's'.repeat(200 * 1024) },
      forwardedProps: {
        dudeApp: {
          pack: 'sample-pack',
          appId: 'demo-app',
          appRevision: 'rev-1',
          input: 'i'.repeat(150 * 1024),
        },
      },
    })),
    (err) => err instanceof AguiError && err.code === 'payload_too_large',
  );

  // Missing required fields or unknown top-level keys rejected.
  for (const requiredKey of ['threadId', 'runId', 'messages', 'state', 'tools', 'context', 'forwardedProps']) {
    const partial = /** @type {Record<string, unknown>} */ (makeRunInput());
    delete partial[requiredKey];
    assert.throws(
      () => validateRunAgentInput(partial),
      (err) => err instanceof AguiError && err.code === 'invalid_input',
      `missing ${requiredKey} must fail`,
    );
  }
  assert.throws(
    () => validateRunAgentInput(makeRunInput({ unexpectedTopLevel: true })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );

  // Prototype-pollution keys anywhere rejected with unsafe_key.
  for (const unsafeKey of ['__proto__', 'constructor', 'prototype']) {
    const topUnsafe = JSON.parse(`{"threadId":"t1","runId":"r1","messages":[],"state":{},"tools":[],"context":[],"forwardedProps":{},"${unsafeKey}":{}}`);
    assert.throws(
      () => validateRunAgentInput(topUnsafe),
      (err) => err instanceof AguiError && err.code === 'unsafe_key',
    );
    const nestedUnsafe = JSON.parse(`{"threadId":"t1","runId":"r1","messages":[],"state":{"${unsafeKey}":{"polluted":true}},"tools":[],"context":[],"forwardedProps":{}}`);
    assert.throws(
      () => validateRunAgentInput(nestedUnsafe),
      (err) => err instanceof AguiError && err.code === 'unsafe_key',
    );
    const fileUnsafe = JSON.parse(`{"threadId":"t1","runId":"r1","messages":[],"state":{},"tools":[],"context":[],"forwardedProps":{"dudeApp":{"pack":"p","appId":"a","appRevision":"r1","files":[{"name":"a.txt","mimeType":"text/plain","content":"ok","${unsafeKey}":1}]}}}`);
    assert.throws(
      () => validateRunAgentInput(fileUnsafe),
      (err) => err instanceof AguiError && err.code === 'unsafe_key',
    );
  }

  // All 9 forbidden filesystem path keys rejected with external_path_rejected on dudeApp, files[], route, and forwardedProps.
  for (const pathKey of FORBIDDEN_PATH_KEYS) {
    assert.throws(
      () => validateRunAgentInput(makeRunInput({
        forwardedProps: {
          dudeApp: { pack: 'sample-pack', appId: 'demo-app', appRevision: 'rev-1', [pathKey]: '/etc/passwd' },
        },
      })),
      (err) => err instanceof AguiError && err.code === 'external_path_rejected',
      `dudeApp.${pathKey} must be rejected`,
    );
    assert.throws(
      () => validateRunAgentInput(makeRunInput({
        forwardedProps: {
          dudeApp: {
            pack: 'sample-pack',
            appId: 'demo-app',
            appRevision: 'rev-1',
            files: [{ name: 'a.txt', mimeType: 'text/plain', content: 'ok', [pathKey]: '/tmp/a.txt' }],
          },
        },
      })),
      (err) => err instanceof AguiError && err.code === 'external_path_rejected',
      `files[0].${pathKey} must be rejected`,
    );
    assert.throws(
      () => validateRunAgentInput(makeRunInput({
        forwardedProps: { [pathKey]: '/tmp/leak' },
      })),
      (err) => err instanceof AguiError && err.code === 'external_path_rejected',
      `forwardedProps.${pathKey} must be rejected`,
    );
  }

  // Path-like dropped file names rejected with external_path_rejected.
  for (const badName of ['../secret.txt', 'sub/file.md', 'dir\\file.md', 'C:file.txt']) {
    assert.throws(
      () => validateRunAgentInput(makeRunInput({
        forwardedProps: {
          dudeApp: {
            pack: 'sample-pack',
            appId: 'demo-app',
            appRevision: 'rev-1',
            files: [{ name: badName, mimeType: 'text/plain', content: 'ok' }],
          },
        },
      })),
      (err) => err instanceof AguiError && err.code === 'external_path_rejected',
    );
  }

  // Mixed userAction + v1.0 action, excluded openUrl action, mismatched surfaceId, NUL bytes, lone surrogates, non-finite numbers, circular objects.
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      forwardedProps: {
        a2uiAction: {
          version: '1.0',
          action: { name: 'a', surfaceId: 's', sourceComponentId: 'b', timestamp: '2026-12-18T11:30:00Z', context: {} },
          userAction: { name: 'a', surfaceId: 's', sourceComponentId: 'b', timestamp: '2026-12-18T11:30:00Z', context: {} },
        },
      },
    })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      forwardedProps: {
        a2uiAction: {
          userAction: { name: 'openUrl', surfaceId: 's', sourceComponentId: 'b', timestamp: '2026-12-18T11:30:00Z', context: {} },
        },
      },
    })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      forwardedProps: {
        dudeApp: { pack: 'sample-pack', appId: 'demo-app', appRevision: 'rev-1', surfaceId: 'surf-a' },
        a2uiAction: {
          version: '1.0',
          action: { name: 'go', surfaceId: 'surf-b', sourceComponentId: 'btn', timestamp: '2026-12-18T11:30:00Z', context: {} },
        },
      },
    })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      forwardedProps: { dudeApp: { pack: 'sample-pack', appId: 'demo-app', appRevision: 'rev-1', input: 'bad\u0000nul' } },
    })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      forwardedProps: { dudeApp: { pack: 'sample-pack', appId: 'demo-app', appRevision: 'rev-1', input: 'lone\uD800surrogate' } },
    })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => validateRunAgentInput(makeRunInput({ state: { bad: Number.NaN } })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  /** @type {Record<string, unknown>} */
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(
    () => validateRunAgentInput(makeRunInput({ state: cyclic })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      forwardedProps: {
        dudeApp: {
          pack: 'sample-pack',
          appId: 'demo-app',
          appRevision: 'rev-1',
          userEditedPaths: ['/__proto__/evil'],
        },
      },
    })),
    (err) => err instanceof AguiError && err.code === 'unsafe_key',
  );
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      forwardedProps: {
        dudeApp: {
          pack: 'sample-pack',
          appId: 'demo-app',
          appRevision: 'rev-1',
          userEditedPaths: Array.from({ length: AGUI_LIMITS.maxUserEditedPaths + 1 }, (_, i) => `/p${i}`),
        },
      },
    })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
});

// ---------------------------------------------------------------------------
// Upstream conformance pinned to ag-ui-protocol/ag-ui main@a2fb96ee: 4 Events
// ---------------------------------------------------------------------------

test('AG-UI 1.0 conformance (main@a2fb96ee): constructs and validates the four accepted events and rejects deferred/unknown event types', () => {
  const started = createRunStartedEvent({
    threadId: 'thread-1',
    runId: 'run-1',
    parentRunId: 'run-0',
    timestamp: 1766050000000,
  });
  assert.deepEqual(started, {
    type: 'RUN_STARTED',
    threadId: 'thread-1',
    runId: 'run-1',
    parentRunId: 'run-0',
    timestamp: 1766050000000,
  });
  assert.ok(Object.isFrozen(started));

  const snapshot = createA2uiActivitySnapshotEvent({
    messageId: 'act-msg-1',
    operations: [makeCreateSurfaceOp('surf-1')],
    timestamp: 1766050001000,
  });
  assert.equal(snapshot.type, 'ACTIVITY_SNAPSHOT');
  assert.equal(snapshot.messageId, 'act-msg-1');
  assert.equal(snapshot.activityType, 'a2ui-surface');
  assert.equal(snapshot.replace, true);
  assert.equal(snapshot.content.a2ui_operations.length, 1);
  assert.ok(Object.isFrozen(snapshot));
  assert.ok(Object.isFrozen(snapshot.content.a2ui_operations));

  const finished = createRunFinishedEvent({
    threadId: 'thread-1',
    runId: 'run-1',
    result: { summary: 'Updated 1 surface.' },
    timestamp: 1766050002000,
  });
  assert.deepEqual(finished, {
    type: 'RUN_FINISHED',
    threadId: 'thread-1',
    runId: 'run-1',
    result: { summary: 'Updated 1 surface.' },
    timestamp: 1766050002000,
  });

  const errored = createRunErrorEvent({
    message: 'Host session went idle without finishing the run.',
    code: 'session_idle_without_result',
    threadId: 'thread-1',
    runId: 'run-1',
    timestamp: 1766050003000,
  });
  assert.deepEqual(errored, {
    type: 'RUN_ERROR',
    message: 'Host session went idle without finishing the run.',
    code: 'session_idle_without_result',
    threadId: 'thread-1',
    runId: 'run-1',
    timestamp: 1766050003000,
  });

  // Wire events omitting optional timestamp and optional replace (defaults to true) pass conformance.
  const minimalErr = validateAguiEvent({ type: 'RUN_ERROR', message: 'Minimal wire error' });
  assert.deepEqual(minimalErr, { type: 'RUN_ERROR', message: 'Minimal wire error' });
  const minimalSnap = validateAguiEvent({
    type: 'ACTIVITY_SNAPSHOT',
    messageId: 'act-min',
    activityType: 'a2ui-surface',
    content: { a2ui_operations: [makeCreateSurfaceOp('surf-min')] },
  });
  assert.equal(minimalSnap.replace, true);

  // Every deferred and unknown AG-UI event type is deterministically rejected with unsupported_event.
  const deferredEvents = [
    { type: 'STATE_SNAPSHOT', snapshot: {} },
    { type: 'STATE_DELTA', delta: [] },
    { type: 'MESSAGES_SNAPSHOT', messages: [] },
    { type: 'ACTIVITY_DELTA', messageId: 'm1', activityType: 'a2ui-surface', patch: [] },
    { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'hi' },
    { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
    { type: 'TEXT_MESSAGE_CHUNK', messageId: 'm1', delta: 'hi' },
    { type: 'TOOL_CALL_START', toolCallId: 'tc1', toolCallName: 'fn' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'tc1', delta: '{}' },
    { type: 'TOOL_CALL_END', toolCallId: 'tc1' },
    { type: 'TOOL_CALL_CHUNK', toolCallId: 'tc1', delta: '{}' },
    { type: 'TOOL_CALL_RESULT', messageId: 'm1', toolCallId: 'tc1', content: 'ok' },
    { type: 'STEP_STARTED', stepName: 's1' },
    { type: 'STEP_FINISHED', stepName: 's1' },
    { type: 'THINKING_START' },
    { type: 'THINKING_END' },
    { type: 'REASONING_START', messageId: 'r1' },
    { type: 'CUSTOM', name: 'custom_evt', value: {} },
    { type: 'RAW', event: {} },
    { type: 'FUTURE_UNKNOWN_EVENT' },
  ];
  for (const evt of deferredEvents) {
    assert.throws(
      () => validateAguiEvent(evt),
      (err) => err instanceof AguiError && err.code === 'unsupported_event',
      `expected unsupported_event for ${evt.type}`,
    );
  }

  // Unsupported activityType rejected with unsupported_event.
  assert.throws(
    () => validateAguiEvent({
      type: 'ACTIVITY_SNAPSHOT',
      messageId: 'm-other',
      activityType: 'other-widget',
      content: { a2ui_operations: [makeCreateSurfaceOp('s1')] },
      replace: true,
    }),
    (err) => err instanceof AguiError && err.code === 'unsupported_event',
  );

  // replace: false, empty operations, invalid A2UI operations, bad timestamps, and > 256 KiB event rejected.
  assert.throws(
    () => createA2uiActivitySnapshotEvent({ messageId: 'm1', operations: [makeCreateSurfaceOp('s1')], replace: false }),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => createA2uiActivitySnapshotEvent({ messageId: 'm1', operations: [] }),
    (err) => err instanceof AguiError && err.code === 'invalid_a2ui_operation',
  );
  assert.throws(
    () => createA2uiActivitySnapshotEvent({
      messageId: 'm1',
      operations: [{ version: '1.0', updateDataModel: { surfaceId: 'uncreated', path: '/a', value: 1 } }],
    }),
    (err) => err instanceof AguiError && err.code === 'invalid_a2ui_operation',
  );
  assert.throws(
    () => validateAguiEvent({ type: 'RUN_STARTED', threadId: 't1', runId: 'r1', timestamp: '2026-12-18T00:00:00Z' }),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => validateAguiEvent({ type: 'RUN_STARTED', threadId: 't1', runId: 'r1', timestamp: -1 }),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => createRunFinishedEvent({ threadId: 't1', runId: 'r1', result: { big: 'z'.repeat(AGUI_LIMITS.maxPayloadBytes) } }),
    (err) => err instanceof AguiError && err.code === 'payload_too_large',
  );
});

// ---------------------------------------------------------------------------
// SSE encoding and chunk-boundary-safe incremental parsing
// ---------------------------------------------------------------------------

test('SSE encoding and parseAguiSseChunk survive 1-char splits, CRLF/LF, comments, multi-line data:, and oversize limits', () => {
  const events = [
    createRunStartedEvent({ threadId: 't-sse', runId: 'r-sse', timestamp: 1000 }),
    createA2uiActivitySnapshotEvent({
      messageId: 'm-sse-1',
      operations: [makeCreateSurfaceOp('surf-sse', { draft: { body: 'Line 1\nLine 2 — 🚀 日本語', title: 'Unicode' } })],
      timestamp: 2000,
    }),
    createRunFinishedEvent({ threadId: 't-sse', runId: 'r-sse', result: { summary: 'Done.' }, timestamp: 3000 }),
    createRunErrorEvent({ message: 'Follow-up error', code: 'run_aborted', timestamp: 4000 }),
  ];

  // Canonical encode -> parse round-trip.
  const encodedStream = events.map((evt) => encodeAguiSseEvent(evt)).join('');
  assert.ok(encodedStream.startsWith('data: {'));
  assert.ok(encodedStream.endsWith('\n\n'));

  // Feed 1 character at a time (including across UTF-16 surrogate pair of 🚀).
  /** @type {unknown[]} */
  const byteByByteOut = [];
  let remainder = '';
  for (let i = 0; i < encodedStream.length; i += 1) {
    remainder = parseAguiSseChunk(remainder + encodedStream[i], (evt) => byteByByteOut.push(evt));
  }
  assert.equal(remainder, '');
  assert.deepEqual(byteByByteOut, events);

  // Mixed CRLF/LF, split \r\n boundaries, keepalive comments (with and without blank line),
  // standard SSE id:/event: metadata, no-space data:, and multi-line data: JSON blocks.
  const trickyWire = [
    ':keepalive\n',
    ':comment-block\r\n\r\n',
    'id: 1\r\nevent: message\r\n',
    'data: {\r\n',
    ':mid-frame-comment\r\n',
    'data: "type": "RUN_STARTED",\r\n',
    'data: "threadId": "t-crlf",\r\n',
    'data: "runId": "r-crlf",\r\n',
    'data: "timestamp": 555\r\n',
    'data: }\r\n\r\n',
    'data:{"type":"RUN_ERROR","message":"no space after colon","code":"E1","timestamp":777}\n\n',
    'data: {"type":"RUN_FINISHED","threadId":"t-crlf","runId":"r-crlf"', // trailing partial frame
  ].join('');

  /** @type {unknown[]} */
  const trickyEvents = [];
  let buf = '';
  // Split at every 1-char boundary so every single \r / \n pair is split across chunks!
  for (let i = 0; i < trickyWire.length; i += 1) {
    buf = parseAguiSseChunk(buf + trickyWire[i], (evt) => trickyEvents.push(evt));
  }
  assert.equal(trickyEvents.length, 2);
  assert.deepEqual(trickyEvents[0], { type: 'RUN_STARTED', threadId: 't-crlf', runId: 'r-crlf', timestamp: 555 });
  assert.deepEqual(trickyEvents[1], { type: 'RUN_ERROR', message: 'no space after colon', code: 'E1', timestamp: 777 });
  assert.equal(buf, 'data: {"type":"RUN_FINISHED","threadId":"t-crlf","runId":"r-crlf"');

  // Complete the trailing partial frame in a follow-up chunk.
  buf = parseAguiSseChunk(`${buf},"timestamp":888}\r\n\r\n`, (evt) => trickyEvents.push(evt));
  assert.equal(buf, '');
  assert.equal(trickyEvents.length, 3);
  assert.deepEqual(trickyEvents[2], { type: 'RUN_FINISHED', threadId: 't-crlf', runId: 'r-crlf', timestamp: 888 });

  // Two valid ~190 KiB events in ONE chunk succeed (per-frame bound, not whole-buffer false failure).
  const big1 = encodeAguiSseEvent(createRunFinishedEvent({ threadId: 't1', runId: 'r1', result: { pad: 'a'.repeat(190 * 1024) }, timestamp: 1 }));
  const big2 = encodeAguiSseEvent(createRunFinishedEvent({ threadId: 't1', runId: 'r2', result: { pad: 'b'.repeat(190 * 1024) }, timestamp: 2 }));
  /** @type {unknown[]} */
  const bigOut = [];
  assert.equal(parseAguiSseChunk(big1 + big2, (evt) => bigOut.push(evt)), '');
  assert.equal(bigOut.length, 2);

  // Oversize incomplete frame (> 320 KiB without terminator) rejected.
  assert.throws(
    () => parseAguiSseChunk(`data: ${'x'.repeat(AGUI_LIMITS.maxRunBodyBytes + 1)}`, () => {}),
    (err) => err instanceof AguiError && err.code === 'payload_too_large',
  );
  // Oversize complete JSON payload (> 256 KiB inside < 320 KiB frame) rejected.
  assert.throws(
    () => parseAguiSseChunk(`data: {"type":"RUN_ERROR","message":"${'x'.repeat(AGUI_LIMITS.maxPayloadBytes)}"}\n\n`, () => {}),
    (err) => err instanceof AguiError && err.code === 'payload_too_large',
  );
  // Malformed JSON, unsafe keys, and deferred events over SSE rejected.
  assert.throws(
    () => parseAguiSseChunk('data: {not-json}\n\n', () => {}),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => parseAguiSseChunk('data: {"__proto__":{"polluted":true},"type":"RUN_STARTED","threadId":"t","runId":"r"}\n\n', () => {}),
    (err) => err instanceof AguiError && err.code === 'unsafe_key',
  );
  assert.throws(
    () => parseAguiSseChunk('data: {"type":"STATE_DELTA","delta":[]}\n\n', () => {}),
    (err) => err instanceof AguiError && err.code === 'unsupported_event',
  );
});

// ---------------------------------------------------------------------------
// In-memory (threadId, surfaceId) run store: isolation, busy, incremental ops,
// user-edited pointer protection, eviction, and zero disk writes
// ---------------------------------------------------------------------------

test('createSurfaceRunStore isolates (threadId, surfaceId), enforces run_busy, and never evicts active runs', () => {
  let clock = 10_000;
  const store = createSurfaceRunStore({ maxSurfacesPerStore: 2, now: () => (clock += 100) });

  // Prototype-property names work safely as Map keys.
  const e1 = store.startRun({
    threadId: 'toString',
    surfaceId: 'valueOf',
    runId: 'hasOwnProperty',
    pack: 'sample-pack',
    appId: 'demo-app',
    appRevision: 'rev-1',
  });
  assert.equal(e1.activeRun.runId, 'hasOwnProperty');
  assert.equal(e1.activeRun.status, 'running');
  assert.ok(Object.isFrozen(e1));
  assert.ok(Object.isFrozen(e1.activeRun));

  // Concurrent run on the SAME (threadId, surfaceId) is refused with run_busy without mutating activeRun.
  assert.throws(
    () => store.startRun({ threadId: 'toString', surfaceId: 'valueOf', runId: 'run-second' }),
    (err) => err instanceof AguiError && err.code === 'run_busy',
  );
  assert.equal(store.getEntry('toString', 'valueOf')?.activeRun?.runId, 'hasOwnProperty');

  // Same surfaceId in a DIFFERENT thread runs concurrently with full isolation.
  const e2 = store.startRun({
    threadId: 'thread-2',
    surfaceId: 'valueOf',
    runId: 'run-t2',
    pack: 'sample-pack',
    appId: 'demo-app',
    appRevision: 'rev-1',
  });
  assert.equal(e2.activeRun.runId, 'run-t2');

  // Store is now at maxSurfacesPerStore (2) and BOTH entries are active -> 3rd surface throws capacity without evicting either.
  assert.throws(
    () => store.startRun({ threadId: 'thread-3', surfaceId: 'surf-3', runId: 'run-t3' }),
    (err) => err instanceof AguiError && err.code === 'capacity',
  );
  assert.equal(store.listEntries().length, 2);

  // Finish first run; now starting a 3rd surface evicts ONLY the idle entry while keeping the active run intact!
  const finished1 = store.finishRun({
    threadId: 'toString',
    surfaceId: 'valueOf',
    runId: 'hasOwnProperty',
    result: { summary: 'Complete.' },
  });
  assert.equal(finished1.activeRun, null);
  assert.equal(finished1.lastRun.status, 'finished');
  assert.deepEqual(finished1.lastRun.result, { summary: 'Complete.' });

  const e3 = store.startRun({ threadId: 'thread-3', surfaceId: 'surf-3', runId: 'run-t3' });
  assert.equal(e3.activeRun.runId, 'run-t3');
  assert.equal(store.getEntry('toString', 'valueOf'), null, 'idle entry evicted');
  assert.equal(store.getEntry('thread-2', 'valueOf')?.activeRun?.runId, 'run-t2', 'active run preserved');

  // Re-running on an already-stored idle entry at capacity does NOT evict the other entry.
  store.failRun({
    threadId: 'thread-2',
    surfaceId: 'valueOf',
    runId: 'run-t2',
    code: 'session_idle_without_result',
    message: 'Session went idle.',
  });
  const e2Again = store.startRun({ threadId: 'thread-2', surfaceId: 'valueOf', runId: 'run-t2-retry' });
  assert.equal(e2Again.activeRun.runId, 'run-t2-retry');
  assert.equal(store.getEntry('thread-3', 'surf-3')?.activeRun?.runId, 'run-t3');

  // Wrong runId or inactive surface fails cleanly with typed error codes.
  assert.throws(
    () => store.finishRun({ threadId: 'thread-3', surfaceId: 'surf-3', runId: 'wrong-run' }),
    (err) => err instanceof AguiError && err.code === 'unknown_run',
  );
  store.finishRun({ threadId: 'thread-3', surfaceId: 'surf-3', runId: 'run-t3' });
  assert.throws(
    () => store.finishRun({ threadId: 'thread-3', surfaceId: 'surf-3', runId: 'run-t3' }),
    (err) => err instanceof AguiError && err.code === 'run_not_active',
  );
  assert.throws(
    () => store.failRun({ threadId: 'missing-thread', surfaceId: 'missing-surf', runId: 'r1', message: 'nope' }),
    (err) => err instanceof AguiError && err.code === 'surface_not_found',
  );
  assert.throws(
    () => store.startRun({ threadId: '__proto__', surfaceId: 's1', runId: 'r1' }),
    (err) => err instanceof AguiError && err.code === 'unsafe_key',
  );
});

test('applySnapshot applies ONLY new operations incrementally, stays idempotent on replay, and supports createSurface resets', () => {
  const store = createSurfaceRunStore();
  store.startRun({ threadId: 't1', surfaceId: 's1', runId: 'r1' });

  const op0 = makeCreateSurfaceOp('s1', { draft: { body: 'v0', title: 'T0' } });
  const op1 = { version: '1.0', updateDataModel: { surfaceId: 's1', path: '/draft/body', value: 'v1' } };
  const op2 = { version: '1.0', updateDataModel: { surfaceId: 's1', path: '/draft/title', value: 'T1' } };
  const op3 = { version: '1.0', updateDataModel: { surfaceId: 's1', path: '/extra', value: 'added' } };

  // First snapshot applies ops 0..1.
  const snap1 = createA2uiActivitySnapshotEvent({ messageId: 'm1', operations: [op0, op1], timestamp: 100 });
  const res1 = store.applySnapshot({ threadId: 't1', surfaceId: 's1', runId: 'r1', snapshot: snap1 });
  assert.equal(res1.appliedCount, 2);
  assert.equal(res1.newOperations.length, 2);
  assert.equal(res1.entry.appliedOperationCount, 2);
  assert.deepEqual(res1.entry.dataModel, { draft: { body: 'v1', title: 'T0' } });
  assert.equal(res1.entry.surface.surfaceId, 's1');

  // Exact cumulative replay applies 0 new operations (strictly idempotent).
  const replay = store.applySnapshot({ threadId: 't1', surfaceId: 's1', runId: 'r1', snapshot: snap1 });
  assert.equal(replay.appliedCount, 0);
  assert.deepEqual(replay.newOperations, []);
  assert.equal(replay.entry.appliedOperationCount, 2);

  // Cumulative extension applies ONLY ops 2..3 (not 0..1).
  const snap2 = createA2uiActivitySnapshotEvent({ messageId: 'm1', operations: [op0, op1, op2, op3], timestamp: 200 });
  const res2 = store.applySnapshot({ threadId: 't1', surfaceId: 's1', runId: 'r1', snapshot: snap2 });
  assert.equal(res2.appliedCount, 2);
  assert.deepEqual(res2.newOperations, [op2, op3]);
  assert.equal(res2.entry.appliedOperationCount, 4);
  assert.deepEqual(res2.entry.dataModel, { draft: { body: 'v1', title: 'T1' }, extra: 'added' });

  // Stale out-of-order shorter prefix replay for the same messageId does NOT roll back ops 2..3.
  const staleReplay = store.applySnapshot({ threadId: 't1', surfaceId: 's1', runId: 'r1', snapshot: snap1 });
  assert.equal(staleReplay.appliedCount, 0);
  assert.equal(staleReplay.entry.appliedOperationCount, 4);
  assert.deepEqual(staleReplay.entry.dataModel, { draft: { body: 'v1', title: 'T1' }, extra: 'added' });

  // Foreign surfaceId operation is refused atomically without mutating stored entry.
  const foreignSnap = createA2uiActivitySnapshotEvent({
    messageId: 'm-foreign',
    operations: [makeCreateSurfaceOp('other-surface')],
    timestamp: 250,
  });
  assert.throws(
    () => store.applySnapshot({ threadId: 't1', surfaceId: 's1', runId: 'r1', snapshot: foreignSnap }),
    (err) => err instanceof AguiError && err.code === 'invalid_a2ui_operation',
  );
  assert.equal(store.getEntry('t1', 's1')?.appliedOperationCount, 4);

  // Diverged operations NOT starting with createSurface refused.
  assert.throws(
    () => store.applySnapshot({
      threadId: 't1',
      surfaceId: 's1',
      runId: 'r1',
      snapshot: {
        type: 'ACTIVITY_SNAPSHOT',
        messageId: 'm-bad',
        activityType: 'a2ui-surface',
        content: { a2ui_operations: [op1] },
        replace: true,
      },
    }),
    (err) => err instanceof AguiError && err.code === 'invalid_a2ui_operation',
  );

  // Finish run 1 and start run 2 with a fresh createSurface reset (different messageId).
  store.finishRun({ threadId: 't1', surfaceId: 's1', runId: 'r1' });
  store.markUserEdited({ threadId: 't1', surfaceId: 's1', pointer: '/draft/body', value: 'USER KEPT' });
  store.startRun({ threadId: 't1', surfaceId: 's1', runId: 'r2' });

  const resetSnap = createA2uiActivitySnapshotEvent({
    messageId: 'm2',
    operations: [makeCreateSurfaceOp('s1', { draft: { body: 'agent-reset', title: 'Reset Title' } })],
    timestamp: 300,
  });
  const resReset = store.applySnapshot({ threadId: 't1', surfaceId: 's1', runId: 'r2', snapshot: resetSnap });
  assert.equal(resReset.appliedCount, 1);
  assert.equal(resReset.entry.appliedOperationCount, 1);
  assert.deepEqual(resReset.entry.dataModel, { draft: { body: 'USER KEPT', title: 'Reset Title' } });

  // Failing run 2 preserves the last valid snapshot and dataModel.
  const failed = store.failRun({ threadId: 't1', surfaceId: 's1', runId: 'r2', code: 'run_aborted', message: 'Aborted.' });
  assert.equal(failed.activeRun, null);
  assert.equal(failed.lastRun.status, 'error');
  assert.deepEqual(failed.dataModel, { draft: { body: 'USER KEPT', title: 'Reset Title' } });
  assert.equal(failed.latestSnapshot.messageId, 'm2');
});

test('user-edited pointer protection preserves user values across direct, ancestor, root, deletion, descendant, escaped, and array updates', () => {
  const store = createSurfaceRunStore();
  store.startRun({
    threadId: 't-protect',
    surfaceId: 's-protect',
    runId: 'r1',
    userEditedValues: {
      '/form/note': 'user-leaf-note',
      '/owned': { keep: 'yes', mode: 'concise' },
      '/fields/a~1b': 'escaped-slash-value',
      '/items/2': 'user-item-2',
    },
  });

  // Also protect an explicit user deletion at /removedByUser.
  store.markUserEdited({
    threadId: 't-protect',
    surfaceId: 's-protect',
    pointer: '/removedByUser',
    value: undefined,
  });

  const ops = [
    makeCreateSurfaceOp('s-protect', {
      form: { note: 'agent-initial', tone: 'formal' },
      form2: { note: 'sibling-prefix-must-update' },
      owned: { keep: 'agent-overwrite', mode: 'verbose', injected: true },
      fields: { a: 'agent-a', 'a/b': 'agent-slash' },
      items: ['agent-0'],
      removedByUser: 'agent-restored',
      unrelated: 'agent-ok',
    }),
    // Direct overwrite of user-edited leaf.
    { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/form/note', value: 'agent-direct' } },
    // Ancestor overwrite replacing /form with an object.
    { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/form', value: { note: 'agent-anc', tone: 'warm' } } },
    // Descendant overwrite + deletion inside user-edited /owned subtree.
    { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/owned/keep', value: 'agent-desc' } },
    { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/owned/mode', value: null } },
    { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/owned/extra', value: 'nope' } },
  ];

  const snap1 = createA2uiActivitySnapshotEvent({ messageId: 'm-p1', operations: ops, timestamp: 100 });
  const r1 = store.applySnapshot({ threadId: 't-protect', surfaceId: 's-protect', runId: 'r1', snapshot: snap1 });

  assert.deepEqual(r1.entry.dataModel, {
    form: { note: 'user-leaf-note', tone: 'warm' },
    form2: { note: 'sibling-prefix-must-update' },
    owned: { keep: 'yes', mode: 'concise' },
    fields: { a: 'agent-a', 'a/b': 'escaped-slash-value' },
    items: ['agent-0', null, 'user-item-2'],
    unrelated: 'agent-ok',
  });
  assert.equal(Object.hasOwn(r1.entry.dataModel, 'removedByUser'), false);
  assert.equal(r1.entry.userEditedPaths.includes('/removedByUser'), true);
  assert.equal(Object.hasOwn(r1.entry.userEditedValues, '/removedByUser'), false);

  // Explicit user null value is preserved distinct from deletion.
  store.markUserEdited({ threadId: 't-protect', surfaceId: 's-protect', pointer: '/explicitNull', value: null });
  const withNull = store.getEntry('t-protect', 's-protect');
  assert.equal(withNull?.dataModel.explicitNull, null);
  assert.equal(withNull?.userEditedValues['/explicitNull'], null);

  // Ancestor array overwrite, ancestor scalar collapse, AND root deletion (value: null at '/')
  // still preserve every protected user pointer!
  const snap2 = createA2uiActivitySnapshotEvent({
    messageId: 'm-p1',
    operations: [
      ...ops,
      { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/form', value: ['replaced-with-array'] } },
      { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/explicitNull', value: 'agent-not-null' } },
      { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/form', value: 'collapsed-scalar' } },
      { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/', value: null } },
      { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/fresh', value: 'after-root-clear' } },
    ],
    timestamp: 200,
  });
  const r2 = store.applySnapshot({ threadId: 't-protect', surfaceId: 's-protect', runId: 'r1', snapshot: snap2 });
  assert.equal(r2.appliedCount, 5);
  assert.deepEqual(r2.entry.dataModel, {
    fresh: 'after-root-clear',
    form: { note: 'user-leaf-note' },
    owned: { keep: 'yes', mode: 'concise' },
    fields: { 'a/b': 'escaped-slash-value' },
    items: { 2: 'user-item-2' },
    explicitNull: null,
  });

  // Ancestor replaced directly with an array (without subsequent root clear) also preserves /form/note cleanly.
  const snapArrayAnc = createA2uiActivitySnapshotEvent({
    messageId: 'm-p1',
    operations: [
      ...snap2.content.a2ui_operations,
      { version: '1.0', updateDataModel: { surfaceId: 's-protect', path: '/form', value: ['array-overwrite'] } },
    ],
    timestamp: 250,
  });
  const rArrayAnc = store.applySnapshot({ threadId: 't-protect', surfaceId: 's-protect', runId: 'r1', snapshot: snapArrayAnc });
  assert.deepEqual(rArrayAnc.entry.dataModel.form, { note: 'user-leaf-note' });

  // Ancestor user edit supersedes previously marked strict descendant; descendant edit after ancestor layers cleanly.
  store.markUserEdited({ threadId: 't-protect', surfaceId: 's-protect', pointer: '/owned/keep', value: 'refined' });
  assert.deepEqual(store.getEntry('t-protect', 's-protect')?.dataModel.owned, { keep: 'refined', mode: 'concise' });
  store.markUserEdited({ threadId: 't-protect', surfaceId: 's-protect', pointer: '/owned', value: { freshOwned: true } });
  const afterReplace = store.getEntry('t-protect', 's-protect');
  assert.deepEqual(afterReplace?.dataModel.owned, { freshOwned: true });
  assert.equal(afterReplace?.userEditedPaths.includes('/owned/keep'), false, 'superseded descendant pruned');

  // Selective clearUserEdited restores underlying agent model for cleared pointers only.
  const afterClearOne = store.clearUserEdited({
    threadId: 't-protect',
    surfaceId: 's-protect',
    pointers: ['/form/note'],
  });
  assert.deepEqual(afterClearOne.dataModel.form, ['array-overwrite']);
  assert.deepEqual(afterClearOne.dataModel.owned, { freshOwned: true });

  // Full clearUserEdited exposes the pure underlying agent model.
  const afterClearAll = store.clearUserEdited({ threadId: 't-protect', surfaceId: 's-protect' });
  assert.deepEqual(afterClearAll.userEditedPaths, []);
  assert.deepEqual(afterClearAll.dataModel, { fresh: 'after-root-clear', form: ['array-overwrite'] });
});

test('progressive pre-root snapshots, custom @catalogId registries, and app revision/removal/session eviction', () => {
  const customRegistry = createA2uiRegistry({
    catalogs: {
      'https://dude.internal/catalogs/test-v1': {
        components: {
          CustomPreview: { kind: 'display' },
        },
      },
    },
  });

  const store = createSurfaceRunStore();
  store.startRun({
    threadId: 't1',
    surfaceId: 's-prog',
    runId: 'r-prog',
    pack: 'alpha',
    appId: 'app-one',
    appRevision: 'rev-1',
  });

  // Progressive snapshot before 'root' arrives succeeds when allowIncomplete: true.
  const pendingSnap = createA2uiActivitySnapshotEvent({
    messageId: 'm-prog',
    operations: [
      { version: '1.0', createSurface: { surfaceId: 's-prog', catalogId: DEFAULT_A2UI_CATALOG_ID, dataModel: { status: 'loading' } } },
    ],
    timestamp: 10,
  }, { registry: customRegistry, allowIncomplete: true });

  const pendingRes = store.applySnapshot({
    threadId: 't1',
    surfaceId: 's-prog',
    runId: 'r-prog',
    snapshot: pendingSnap,
    registry: customRegistry,
    allowIncomplete: true,
  });
  assert.equal(pendingRes.entry.surface, null);
  assert.deepEqual(pendingRes.entry.dataModel, { status: 'loading' });

  // Follow-up snapshot completes 'root' including a custom @catalogId component.
  const completeSnap = createA2uiActivitySnapshotEvent({
    messageId: 'm-prog',
    operations: [
      ...pendingSnap.content.a2ui_operations,
      {
        version: '1.0',
        updateComponents: {
          surfaceId: 's-prog',
          components: [
            { id: 'root', component: 'Column', children: ['prev'] },
            { id: 'prev', component: 'CustomPreview', '@catalogId': 'https://dude.internal/catalogs/test-v1', text: { '@path': '/status' } },
          ],
        },
      },
    ],
    timestamp: 20,
  }, { registry: customRegistry });

  const completeRes = store.applySnapshot({
    threadId: 't1',
    surfaceId: 's-prog',
    runId: 'r-prog',
    snapshot: completeSnap,
    registry: customRegistry,
  });
  assert.equal(completeRes.appliedCount, 1);
  assert.equal(completeRes.entry.surface?.componentsById.prev['@catalogId'], 'https://dude.internal/catalogs/test-v1');
  store.finishRun({ threadId: 't1', surfaceId: 's-prog', runId: 'r-prog' });

  // Populate additional entries across threads/apps/revisions for eviction tests.
  store.startRun({ threadId: 't2', surfaceId: 's-a1-v2', runId: 'r2', pack: 'alpha', appId: 'app-one', appRevision: 'rev-2' });
  store.finishRun({ threadId: 't2', surfaceId: 's-a1-v2', runId: 'r2' });
  store.startRun({ threadId: 't1', surfaceId: 's-a2', runId: 'r3', pack: 'beta', appId: 'app-two', appRevision: 'rev-1' });
  store.finishRun({ threadId: 't1', surfaceId: 's-a2', runId: 'r3' });

  assert.equal(store.listEntries().length, 3);
  assert.equal(store.listEntries({ pack: 'alpha', appId: 'app-one' }).length, 2);

  // clearStaleAppRevision evicts ONLY rev-1 of alpha/app-one, preserving rev-2 and beta/app-two.
  const staleRemoved = store.clearStaleAppRevision({ pack: 'alpha', appId: 'app-one', currentRevision: 'rev-2' });
  assert.equal(staleRemoved, 1);
  assert.equal(store.getEntry('t1', 's-prog'), null);
  assert.notEqual(store.getEntry('t2', 's-a1-v2'), null);
  assert.notEqual(store.getEntry('t1', 's-a2'), null);

  // clearByApp evicts remaining alpha/app-one entries without touching beta/app-two.
  const byAppRemoved = store.clearByApp({ pack: 'alpha', appId: 'app-one' });
  assert.equal(byAppRemoved, 1);
  assert.equal(store.getEntry('t2', 's-a1-v2'), null);
  assert.notEqual(store.getEntry('t1', 's-a2'), null);

  // clearAll empties the entire store (session end / workspace change).
  assert.equal(store.clearAll(), 1);
  assert.deepEqual(store.listEntries(), []);
  assert.equal(store.clearAll(), 0);

  // Standalone browser-client usage (applySnapshot without runId), deleteSurface + recreate,
  // and startRun({ userEditedPaths }) snapshotting existing values from dataModel.
  const clientStore = createSurfaceRunStore();
  const sInit = createA2uiActivitySnapshotEvent({
    messageId: 'm-cli',
    operations: [makeCreateSurfaceOp('s-cli', { draft: { body: 'from-agent', title: 'v1' } })],
    timestamp: 100,
  });
  const cliRes1 = clientStore.applySnapshot({ threadId: 't-cli', surfaceId: 's-cli', snapshot: sInit });
  assert.equal(cliRes1.entry.dataModel.draft.body, 'from-agent');

  // Snapshot existing /draft/body via startRun({ userEditedPaths }) so follow-up run preserves it.
  clientStore.startRun({ threadId: 't-cli', surfaceId: 's-cli', runId: 'r-cli', userEditedPaths: ['/draft/body'] });
  const sDelAndRe = createA2uiActivitySnapshotEvent({
    messageId: 'm-cli',
    operations: [
      ...sInit.content.a2ui_operations,
      { version: '1.0', deleteSurface: { surfaceId: 's-cli' } },
    ],
    timestamp: 200,
  });
  const cliDel = clientStore.applySnapshot({ threadId: 't-cli', surfaceId: 's-cli', runId: 'r-cli', snapshot: sDelAndRe });
  assert.equal(cliDel.entry.surface, null);
  assert.deepEqual(cliDel.entry.dataModel, { draft: { body: 'from-agent' } });

  const sRecreated = createA2uiActivitySnapshotEvent({
    messageId: 'm-cli',
    operations: [
      ...sDelAndRe.content.a2ui_operations,
      makeCreateSurfaceOp('s-cli', { draft: { body: 'overwrite-attempt', title: 'v2' } }),
    ],
    timestamp: 300,
  });
  const cliRecreated = clientStore.applySnapshot({ threadId: 't-cli', surfaceId: 's-cli', runId: 'r-cli', snapshot: sRecreated });
  assert.equal(cliRecreated.appliedCount, 1);
  assert.deepEqual(cliRecreated.entry.dataModel, { draft: { body: 'from-agent', title: 'v2' } });

  // Strict message & options validation regressions.
  assert.throws(
    () => validateRunAgentInput(makeRunInput({
      messages: [{ id: 'm1', role: 'activity', activityType: 'a2ui-surface', content: 'not-an-object' }],
    })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => validateAguiEvent({ type: 'RUN_ERROR', message: 'ok' }, /** @type {any} */ ({ unknownOption: true })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
  assert.throws(
    () => parseAguiSseChunk('', () => {}, /** @type {any} */ ({ unknownOption: true })),
    (err) => err instanceof AguiError && err.code === 'invalid_input',
  );
});

// ---------------------------------------------------------------------------
// Review regressions: bounded array padding, UTF-8 BOM strings, startRun merge
// ---------------------------------------------------------------------------

test('regression: protected numeric pointers >= A2UI_LIMITS.maxListItems convert array ancestors to {} without DoS or crash', () => {
  const store = createSurfaceRunStore();

  // Index === A2UI_LIMITS.maxListItems (50): skips array padding and converts /items array to {}.
  store.startRun({
    threadId: 't-idx',
    surfaceId: 's-50',
    runId: 'r-50',
    userEditedValues: { [`/items/${A2UI_LIMITS.maxListItems}`]: 'user-at-50' },
  });
  const snap50 = createA2uiActivitySnapshotEvent({
    messageId: 'm-50',
    operations: [makeCreateSurfaceOp('s-50', { items: ['agent-0', 'agent-1'] })],
    timestamp: 100,
  });
  const res50 = store.applySnapshot({ threadId: 't-idx', surfaceId: 's-50', runId: 'r-50', snapshot: snap50 });
  assert.deepEqual(res50.entry.dataModel, { items: { 50: 'user-at-50' } });

  // Huge numeric index (/items/999999999 and nested /items/999999999/label): completes without OOM/hang.
  store.startRun({
    threadId: 't-idx',
    surfaceId: 's-huge',
    runId: 'r-huge',
    userEditedValues: { '/items/999999999': 'user-at-999999999' },
  });
  const snapHuge = createA2uiActivitySnapshotEvent({
    messageId: 'm-huge',
    operations: [makeCreateSurfaceOp('s-huge', { items: ['agent-0'] })],
    timestamp: 200,
  });
  const resHuge = store.applySnapshot({ threadId: 't-idx', surfaceId: 's-huge', runId: 'r-huge', snapshot: snapHuge });
  assert.deepEqual(resHuge.entry.dataModel, { items: { 999999999: 'user-at-999999999' } });

  store.startRun({
    threadId: 't-idx',
    surfaceId: 's-huge-nested',
    runId: 'r-huge-nested',
    userEditedValues: { '/items/999999999/label': 'nested-huge' },
  });
  const snapHugeNested = createA2uiActivitySnapshotEvent({
    messageId: 'm-huge-nested',
    operations: [makeCreateSurfaceOp('s-huge-nested', { items: ['agent-0'] })],
    timestamp: 250,
  });
  const resHugeNested = store.applySnapshot({
    threadId: 't-idx',
    surfaceId: 's-huge-nested',
    runId: 'r-huge-nested',
    snapshot: snapHugeNested,
  });
  assert.deepEqual(resHugeNested.entry.dataModel, { items: { 999999999: { label: 'nested-huge' } } });

  // Max valid array index (A2UI_LIMITS.maxListItems - 1 === 49) still pads the array cleanly to length 50.
  const maxValidIdx = A2UI_LIMITS.maxListItems - 1;
  store.startRun({
    threadId: 't-idx',
    surfaceId: 's-49',
    runId: 'r-49',
    userEditedValues: { [`/items/${maxValidIdx}`]: 'user-at-49' },
  });
  const snap49 = createA2uiActivitySnapshotEvent({
    messageId: 'm-49',
    operations: [makeCreateSurfaceOp('s-49', { items: ['agent-0'] })],
    timestamp: 300,
  });
  const res49 = store.applySnapshot({ threadId: 't-idx', surfaceId: 's-49', runId: 'r-49', snapshot: snap49 });
  assert.ok(Array.isArray(res49.entry.dataModel.items));
  assert.equal(res49.entry.dataModel.items.length, A2UI_LIMITS.maxListItems);
  assert.equal(res49.entry.dataModel.items[0], 'agent-0');
  assert.equal(res49.entry.dataModel.items[1], null);
  assert.equal(res49.entry.dataModel.items[maxValidIdx], 'user-at-49');
});

test('regression: UTF-8 BOM-prefixed strings pass validateRunAgentInput and validateAguiEvent while lone surrogates remain rejected', () => {
  const bomFileContent = '\uFEFF# BOM Draft\nValid surrogate pair: 🚀\n';
  const bomTextInput = '\uFEFFPolish this opening paragraph.';

  const validatedInput = validateRunAgentInput(makeRunInput({
    messages: [{ id: 'm-bom', role: 'user', content: '\uFEFFPlease review.' }],
    state: { header: '\uFEFFstate-bom' },
    forwardedProps: {
      dudeApp: {
        pack: 'sample-pack',
        appId: 'demo-app',
        appRevision: 'rev-1',
        input: bomTextInput,
        files: [{ name: 'bom.md', mimeType: 'text/markdown', content: bomFileContent }],
      },
    },
  }));
  assert.equal(validatedInput.forwardedProps.dudeApp.input, bomTextInput);
  assert.equal(validatedInput.forwardedProps.dudeApp.files[0].content, bomFileContent);
  assert.equal(validatedInput.messages[0].content, '\uFEFFPlease review.');
  assert.equal(validatedInput.state.header, '\uFEFFstate-bom');

  const bomFinished = validateAguiEvent({
    type: 'RUN_FINISHED',
    threadId: 't-bom',
    runId: 'r-bom',
    result: { summary: '\uFEFFCompleted with BOM 🚀' },
    timestamp: 1000,
  });
  assert.equal(bomFinished.result.summary, '\uFEFFCompleted with BOM 🚀');

  const bomError = validateAguiEvent({
    type: 'RUN_ERROR',
    message: '\uFEFFUpstream returned BOM error',
    code: 'host_unavailable',
    timestamp: 1001,
  });
  assert.equal(bomError.message, '\uFEFFUpstream returned BOM error');

  // Lone UTF-16 surrogates (high, low, trailing high, reversed pair) remain rejected everywhere.
  for (const bad of ['\uD800', 'lead\uD800mid', 'tail\uDBFF', '\uDC00', 'mid\uDFFFend', '\uDC00\uD800']) {
    assert.throws(
      () => validateRunAgentInput(makeRunInput({
        forwardedProps: {
          dudeApp: {
            pack: 'sample-pack',
            appId: 'demo-app',
            appRevision: 'rev-1',
            input: bad,
          },
        },
      })),
      (err) => err instanceof AguiError && err.code === 'invalid_input',
      `expected lone surrogate input to be rejected`,
    );
    assert.throws(
      () => validateRunAgentInput(makeRunInput({
        forwardedProps: {
          dudeApp: {
            pack: 'sample-pack',
            appId: 'demo-app',
            appRevision: 'rev-1',
            files: [{ name: 'bad.txt', mimeType: 'text/plain', content: bad }],
          },
        },
      })),
      (err) => err instanceof AguiError && err.code === 'invalid_input',
      `expected lone surrogate file content to be rejected`,
    );
    assert.throws(
      () => validateAguiEvent({ type: 'RUN_ERROR', message: `err:${bad}` }),
      (err) => err instanceof AguiError && err.code === 'invalid_input',
      `expected lone surrogate RUN_ERROR message to be rejected`,
    );
    assert.throws(
      () => validateAguiEvent({ type: 'RUN_FINISHED', threadId: 't1', runId: 'r1', result: { text: bad } }),
      (err) => err instanceof AguiError && err.code === 'invalid_input',
      `expected lone surrogate RUN_FINISHED result to be rejected`,
    );
  }
});

test('regression: startRun does not clobber userEditedValues or resurrect deletions when userEditedPaths names a descendant or ancestor', () => {
  // 1. Ancestor overwrite in userEditedValues + descendant in userEditedPaths.
  const store = createSurfaceRunStore();
  const initialSnap = createA2uiActivitySnapshotEvent({
    messageId: 'm-init',
    operations: [makeCreateSurfaceOp('s1', { draft: { body: 'OLD', title: 'T1' }, other: 'keep' })],
    timestamp: 100,
  });
  store.applySnapshot({ threadId: 't1', surfaceId: 's1', snapshot: initialSnap });

  const afterOverwrite = store.startRun({
    threadId: 't1',
    surfaceId: 's1',
    runId: 'r-overwrite',
    userEditedValues: { '/draft': { body: 'NEW', title: 'T2' } },
    userEditedPaths: ['/draft/body'],
  });
  assert.deepEqual(afterOverwrite.dataModel, { draft: { body: 'NEW', title: 'T2' }, other: 'keep' });
  assert.deepEqual(afterOverwrite.userEditedPaths, ['/draft']);
  assert.deepEqual(afterOverwrite.userEditedValues, { '/draft': { body: 'NEW', title: 'T2' } });

  const agentOverwriteSnap = createA2uiActivitySnapshotEvent({
    messageId: 'm-init',
    operations: [
      ...initialSnap.content.a2ui_operations,
      { version: '1.0', updateDataModel: { surfaceId: 's1', path: '/draft/body', value: 'AGENT' } },
    ],
    timestamp: 150,
  });
  const resAfterOverwrite = store.applySnapshot({
    threadId: 't1',
    surfaceId: 's1',
    runId: 'r-overwrite',
    snapshot: agentOverwriteSnap,
  });
  assert.deepEqual(resAfterOverwrite.entry.dataModel, { draft: { body: 'NEW', title: 'T2' }, other: 'keep' });
  store.finishRun({ threadId: 't1', surfaceId: 's1', runId: 'r-overwrite' });

  // 2. Ancestor deletion in userEditedValues + descendant in userEditedPaths (must NOT resurrect /draft).
  const afterDelete = store.startRun({
    threadId: 't1',
    surfaceId: 's1',
    runId: 'r-delete',
    userEditedValues: { '/draft': undefined },
    userEditedPaths: ['/draft/body'],
  });
  assert.deepEqual(afterDelete.dataModel, { other: 'keep' });
  assert.equal(Object.hasOwn(afterDelete.dataModel, 'draft'), false);
  assert.deepEqual(afterDelete.userEditedPaths, ['/draft']);
  assert.deepEqual(afterDelete.userEditedValues, {});

  const agentResurrectSnap = createA2uiActivitySnapshotEvent({
    messageId: 'm-init',
    operations: [
      ...agentOverwriteSnap.content.a2ui_operations,
      { version: '1.0', updateDataModel: { surfaceId: 's1', path: '/draft', value: { body: 'RESTORED', title: 'T3' } } },
    ],
    timestamp: 200,
  });
  const resAfterDelete = store.applySnapshot({
    threadId: 't1',
    surfaceId: 's1',
    runId: 'r-delete',
    snapshot: agentResurrectSnap,
  });
  assert.deepEqual(resAfterDelete.entry.dataModel, { other: 'keep' });
  assert.equal(Object.hasOwn(resAfterDelete.entry.dataModel, 'draft'), false);
  store.finishRun({ threadId: 't1', surfaceId: 's1', runId: 'r-delete' });

  // 3a. Omitted userEditedPaths preserves pre-existing protected ancestor deletion cleanly.
  const afterOmittedPaths = store.startRun({
    threadId: 't1',
    surfaceId: 's1',
    runId: 'r-followup-omitted',
  });
  assert.deepEqual(afterOmittedPaths.dataModel, { other: 'keep' });
  assert.deepEqual(afterOmittedPaths.userEditedPaths, ['/draft']);
  store.finishRun({ threadId: 't1', surfaceId: 's1', runId: 'r-followup-omitted' });

  // 3b. Explicit userEditedPaths listing ancestor + descendant keeps ancestor deleted without resurrecting.
  const afterFollowUpBoth = store.startRun({
    threadId: 't1',
    surfaceId: 's1',
    runId: 'r-followup-both',
    userEditedPaths: ['/draft', '/draft/body'],
  });
  assert.deepEqual(afterFollowUpBoth.dataModel, { other: 'keep' });
  assert.deepEqual(afterFollowUpBoth.userEditedPaths, ['/draft']);
  store.finishRun({ threadId: 't1', surfaceId: 's1', runId: 'r-followup-both' });

  // 3c. Explicit narrowed userEditedPaths reconciles away unlisted ancestor /draft and records
  //     deleted /draft/body with USER_DELETED_SENTINEL (releasing sibling /draft/title).
  const afterFollowUpNarrow = store.startRun({
    threadId: 't1',
    surfaceId: 's1',
    runId: 'r-followup-narrow',
    userEditedPaths: ['/draft/body'],
  });
  assert.deepEqual(afterFollowUpNarrow.dataModel, { draft: { title: 'T3' }, other: 'keep' });
  assert.deepEqual(afterFollowUpNarrow.userEditedPaths, ['/draft/body']);
  assert.equal(Object.hasOwn(afterFollowUpNarrow.userEditedValues, '/draft/body'), false);
  store.finishRun({ threadId: 't1', surfaceId: 's1', runId: 'r-followup-narrow' });

  // 3d. Explicit empty userEditedPaths: [] releases ALL previously locked pointers.
  const afterEmptyRelease = store.startRun({
    threadId: 't1',
    surfaceId: 's1',
    runId: 'r-followup-clear',
    userEditedPaths: [],
  });
  assert.deepEqual(afterEmptyRelease.userEditedPaths, []);
  assert.deepEqual(afterEmptyRelease.dataModel, { draft: { body: 'RESTORED', title: 'T3' }, other: 'keep' });
  store.finishRun({ threadId: 't1', surfaceId: 's1', runId: 'r-followup-clear' });

  // 4. Path-only ancestor in userEditedPaths must NOT overwrite explicit descendant in userEditedValues.
  const store2 = createSurfaceRunStore();
  const initSnap2 = createA2uiActivitySnapshotEvent({
    messageId: 'm-2',
    operations: [makeCreateSurfaceOp('s2', { draft: { body: 'OLD', title: 'T1' }, other: 'keep' })],
    timestamp: 100,
  });
  store2.applySnapshot({ threadId: 't2', surfaceId: 's2', snapshot: initSnap2 });

  const ancestorPathRes = store2.startRun({
    threadId: 't2',
    surfaceId: 's2',
    runId: 'r-anc-val',
    userEditedValues: { '/draft/body': 'NEW' },
    userEditedPaths: ['/draft'],
  });
  assert.deepEqual(ancestorPathRes.dataModel, { draft: { body: 'NEW', title: 'T1' }, other: 'keep' });
  assert.equal(ancestorPathRes.userEditedValues['/draft/body'], 'NEW');
  assert.ok(ancestorPathRes.userEditedPaths.includes('/draft'));
  assert.ok(ancestorPathRes.userEditedPaths.includes('/draft/body'));

  const agentAncSnap = createA2uiActivitySnapshotEvent({
    messageId: 'm-2',
    operations: [
      ...initSnap2.content.a2ui_operations,
      { version: '1.0', updateDataModel: { surfaceId: 's2', path: '/draft', value: { body: 'AGENT_B', title: 'AGENT_T' } } },
    ],
    timestamp: 200,
  });
  const resAncSnap = store2.applySnapshot({
    threadId: 't2',
    surfaceId: 's2',
    runId: 'r-anc-val',
    snapshot: agentAncSnap,
  });
  assert.deepEqual(resAncSnap.entry.dataModel, { draft: { body: 'NEW', title: 'T1' }, other: 'keep' });
  store2.finishRun({ threadId: 't2', surfaceId: 's2', runId: 'r-anc-val' });

  // Path-only ancestor in userEditedPaths also preserves an explicit descendant deletion in userEditedValues.
  store2.clearUserEdited({ threadId: 't2', surfaceId: 's2' });
  const ancestorPathDelRes = store2.startRun({
    threadId: 't2',
    surfaceId: 's2',
    runId: 'r-anc-del',
    userEditedValues: { '/draft/body': undefined },
    userEditedPaths: ['/draft'],
  });
  assert.deepEqual(ancestorPathDelRes.dataModel, { draft: { title: 'AGENT_T' }, other: 'keep' });
  assert.equal(Object.hasOwn(ancestorPathDelRes.dataModel.draft, 'body'), false);
  assert.ok(ancestorPathDelRes.userEditedPaths.includes('/draft'));
  assert.ok(ancestorPathDelRes.userEditedPaths.includes('/draft/body'));
});

test('117 T001 polish: > 4 KiB UTF-8 BOM documents round-trip across AG-UI action, SSE, store, and custom dude:mini-app catalog', async () => {
  const { DUDE_MINI_APP_CATALOG_ID, createMiniAppA2uiRegistry } = await import('./lib/mini-app-catalog.mjs');
  const registry = createMiniAppA2uiRegistry();
  const bigBomDoc = `\uFEFF# Quarterly Notes\r\n${'Plain UTF-8 sentence for multi-turn diff.\n'.repeat(260)}`;
  assert.ok(Buffer.byteLength(bigBomDoc, 'utf8') > A2UI_LIMITS.maxStringLength);

  // 1. RunAgentInput with > 4 KiB BOM string in a2uiAction.context, state, and files passes cleanly.
  const validatedInput = validateRunAgentInput({
    threadId: 't-big',
    runId: 'r-big-1',
    messages: [],
    state: { draft: { body: bigBomDoc } },
    tools: [],
    context: [],
    forwardedProps: {
      a2uiAction: {
        version: '1.0',
        action: {
          name: 'run_pass',
          surfaceId: 'notes:editor',
          sourceComponentId: 'btn-run',
          timestamp: '2026-12-18T12:00:00.000Z',
          context: { body: bigBomDoc },
        },
      },
      dudeApp: {
        pack: 'notes',
        appId: 'editor',
        appRevision: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        surfaceId: 'notes:editor',
        files: [{ name: 'notes.md', mimeType: 'text/markdown', content: bigBomDoc }],
        userEditedPaths: ['/draft/body'],
      },
    },
  });
  assert.equal(validatedInput.forwardedProps.a2uiAction.action.context.body, bigBomDoc);

  // 2. ACTIVITY_SNAPSHOT containing dude:mini-app widgets + > 4 KiB BOM dataModel encodes/parses over SSE cleanly.
  const snap = createA2uiActivitySnapshotEvent({
    messageId: 'm-big-1',
    operations: [
      {
        version: '1.0',
        createSurface: {
          surfaceId: 'notes:editor',
          catalogId: DEFAULT_A2UI_CATALOG_ID,
          components: [
            { id: 'root', component: 'Column', children: ['diff', 'preview'] },
            {
              id: 'diff',
              component: 'DiffViewer',
              '@catalogId': DUDE_MINI_APP_CATALOG_ID,
              before: { '@path': '/draft/body' },
              after: { '@path': '/result/revised' },
            },
            {
              id: 'preview',
              component: 'MarkdownPreview',
              '@catalogId': DUDE_MINI_APP_CATALOG_ID,
              content: { '@path': '/result/notes' },
            },
          ],
          dataModel: {
            draft: { body: 'agent-old' },
            result: { revised: `${bigBomDoc}\nRevised.`, notes: '- Tightened phrasing' },
          },
        },
      },
    ],
    timestamp: 1000,
  }, { registry });

  const frame = encodeAguiSseEvent(snap, { registry });
  /** @type {any[]} */
  const parsedEvents = [];
  const rem = parseAguiSseChunk(frame, (ev) => parsedEvents.push(ev), { registry });
  assert.equal(rem, '');
  assert.equal(parsedEvents.length, 1);

  // 3. Surface run store preserves > 4 KiB BOM user edit, exposes getRawSurface, and releases cleanly on userEditedPaths: [].
  const store = createSurfaceRunStore();
  store.startRun({
    threadId: 't-big',
    surfaceId: 'notes:editor',
    runId: 'r-big-1',
    userEditedValues: { '/draft/body': bigBomDoc },
    userEditedPaths: ['/draft/body'],
  });
  const applied = store.applySnapshot({
    threadId: 't-big',
    surfaceId: 'notes:editor',
    runId: 'r-big-1',
    snapshot: parsedEvents[0],
    registry,
  });
  assert.equal(applied.entry.dataModel.draft.body, bigBomDoc);
  assert.equal(applied.entry.dataModel.result.revised, `${bigBomDoc}\nRevised.`);
  assert.equal(applied.entry.surface?.componentsById.diff['@catalogId'], DUDE_MINI_APP_CATALOG_ID);

  const rawSurface = store.getRawSurface('t-big', 'notes:editor');
  assert.ok(rawSurface);
  assert.equal(Object.isFrozen(rawSurface), true);
  assert.equal(rawSurface.surfaceId, 'notes:editor');
  assert.equal(rawSurface.dataModel.draft.body, 'agent-old', 'getRawSurface exposes pure agent dataModel for compaction');
  assert.equal(store.getRawSurface('t-big', 'missing:surface'), null);

  store.finishRun({ threadId: 't-big', surfaceId: 'notes:editor', runId: 'r-big-1' });

  // Explicit userEditedPaths: [] releases the > 4 KiB lock so agent updates flow again.
  const released = store.startRun({
    threadId: 't-big',
    surfaceId: 'notes:editor',
    runId: 'r-big-2',
    userEditedPaths: [],
  });
  assert.deepEqual(released.userEditedPaths, []);
  assert.equal(released.dataModel.draft.body, 'agent-old');
});
