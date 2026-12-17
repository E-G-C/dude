// @ts-check
/**
 * Conformance and security tests for the pure zero-dependency browser + Node
 * typed postMessage bridge (`src/extensions/dude/lib/pack-app-bridge.mjs`).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  BRIDGE_LIMITS,
  BRIDGE_PROTOCOL,
  BRIDGE_PROTOCOL_VERSION,
  PackAppBridgeError,
  createPackAppClient,
  validateAppToHostMessage,
  validateHostToAppMessage,
} from './lib/pack-app-bridge.mjs';

const BRIDGE_SOURCE_PATH = fileURLToPath(new URL('./lib/pack-app-bridge.mjs', import.meta.url));
const CHANNEL_A = '11111111-2222-4333-8444-555555555555';
const CHANNEL_B = 'aaaaaaaa-bbbb-4ccc-9ddd-eeeeeeeeeeee';
const VALID_REVISION = `sha256:${'a'.repeat(64)}`;
const PARENT_ORIGIN = 'http://127.0.0.1:43123';

function validInitPayload() {
  return {
    app: {
      id: 'prose-polisher',
      pack: 'writing',
      name: 'Prose Polisher',
      revision: VALID_REVISION,
      routes: [
        { kind: 'skill', name: 'dude-pack-writing-style' },
        { kind: 'skill', name: 'dude-pack-writing-avoid-ai-tropes' },
      ],
      capabilities: {
        invokeRoutes: true,
        output: ['copy', 'diff', 'download'],
        fileDrop: {
          extensions: ['.md', '.txt'],
          mimeTypes: ['text/markdown', 'text/plain'],
          maxBytes: 262_144,
          maxFiles: 2,
        },
      },
      modes: [
        {
          id: 'full',
          label: 'Full pass',
          description: 'Applies plain language and AI trope removal together.',
        },
      ],
    },
    theme: {
      appearance: 'dark',
      theme: 'clearline',
      tokens: {
        '--surface-bg': '#121417',
        '--ink-primary': '#f4f6f8',
      },
    },
  };
}

/**
 * Lightweight mock browser window pair for testing `createPackAppClient` in Node.
 */
function makeMockWindows() {
  /** @type {Set<(event: any) => void>} */
  const listeners = new Set();
  /** @type {Array<{ message: any, targetOrigin: string }>} */
  const posted = [];

  const targetWindow = {
    addEventListener(type, fn) {
      if (type === 'message') listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'message') listeners.delete(fn);
    },
    dispatchMessage(event) {
      for (const fn of [...listeners]) fn(event);
    },
    listenerCount() {
      return listeners.size;
    },
  };

  const parentWindow = {
    postMessage(message, targetOrigin) {
      posted.push({ message, targetOrigin });
    },
  };

  return { targetWindow, parentWindow, posted };
}

test('lib/pack-app-bridge.mjs has zero node:* imports and zero Buffer calls', () => {
  const source = fs.readFileSync(BRIDGE_SOURCE_PATH, 'utf8');
  assert.doesNotMatch(source, /\bfrom\s+['"]node:/, 'must not import node:* builtins');
  assert.doesNotMatch(source, /\brequire\s*\(\s*['"]node:/, 'must not require node:* builtins');
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(withoutComments, /\bBuffer\b/, 'must use TextEncoder instead of Buffer');

  assert.equal(BRIDGE_PROTOCOL, 'dude-pack-app');
  assert.equal(BRIDGE_PROTOCOL_VERSION, 1);
  assert.equal(Object.isFrozen(BRIDGE_LIMITS), true);
  assert.equal(BRIDGE_LIMITS.maxEnvelopeBytes, 327_680);
  assert.equal(BRIDGE_LIMITS.maxOutputBytes, 262_144);
  assert.equal(BRIDGE_LIMITS.maxInputTextBytes, 8_192);
  assert.equal(BRIDGE_LIMITS.maxDropFileBytes, 262_144);
  assert.equal(BRIDGE_LIMITS.maxDropFiles, 4);
});

test('validateAppToHostMessage accepts valid ready, invoke, and non-destructive output envelopes', () => {
  const ready = validateAppToHostMessage(
    { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A, type: 'ready' },
    CHANNEL_A,
  );
  assert.equal(ready.ok, true);
  if (ready.ok) {
    assert.equal(Object.isFrozen(ready.message), true);
    assert.equal(ready.message.type, 'ready');
  }

  const invoke = validateAppToHostMessage(
    {
      protocol: BRIDGE_PROTOCOL,
      version: 1,
      channel: CHANNEL_A,
      type: 'invoke',
      requestId: 'req-1',
      payload: {
        route: { kind: 'skill', name: 'dude-pack-writing-style' },
        mode: 'full',
        input: 'Polish this paragraph.',
        files: [
          { name: 'draft.md', mimeType: 'text/markdown', content: '# Draft\n\nHello.\n' },
        ],
      },
    },
    CHANNEL_A,
  );
  assert.equal(invoke.ok, true);
  if (invoke.ok) {
    assert.equal(Object.isFrozen(invoke.message), true);
    assert.equal(Object.isFrozen(invoke.message.payload.files[0]), true);
    assert.equal(invoke.message.requestId, 'req-1');
  }

  const copyOut = validateAppToHostMessage(
    {
      protocol: BRIDGE_PROTOCOL,
      version: 1,
      channel: CHANNEL_A,
      type: 'output',
      payload: { intent: 'copy', content: 'Tighter prose.' },
    },
    CHANNEL_A,
  );
  assert.equal(copyOut.ok, true);

  const downloadOut = validateAppToHostMessage(
    {
      protocol: BRIDGE_PROTOCOL,
      version: 1,
      channel: CHANNEL_A,
      type: 'output',
      requestId: 'out-1',
      payload: {
        intent: 'download',
        content: '# Tighter prose\n',
        filename: 'draft-polished.md',
        mimeType: 'text/markdown',
      },
    },
    CHANNEL_A,
  );
  assert.equal(downloadOut.ok, true);
  if (downloadOut.ok) {
    assert.equal(downloadOut.message.payload.filename, 'draft-polished.md');
  }
});

test('validateAppToHostMessage rejects bad channels, unknown types/keys, prototype pollution, forbidden paths/commands, destructive output, and oversized payloads', () => {
  const base = { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A };

  // Wrong protocol, version, channel, type
  assert.equal(validateAppToHostMessage({ ...base, protocol: 'other', type: 'ready' }, CHANNEL_A).ok, false);
  assert.equal(validateAppToHostMessage({ ...base, version: 2, type: 'ready' }, CHANNEL_A).ok, false);
  assert.equal(validateAppToHostMessage({ ...base, channel: 'not-a-uuid', type: 'ready' }).ok, false);
  const mismatch = validateAppToHostMessage({ ...base, channel: CHANNEL_B, type: 'ready' }, CHANNEL_A);
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.equal(mismatch.code, 'channel_mismatch');

  const wrongDir = validateAppToHostMessage({ ...base, type: 'init', payload: validInitPayload() }, CHANNEL_A);
  assert.equal(wrongDir.ok, false);
  if (!wrongDir.ok) assert.equal(wrongDir.code, 'unknown_type');

  // Unknown key on ready
  const extraKey = validateAppToHostMessage({ ...base, type: 'ready', extra: 1 }, CHANNEL_A);
  assert.equal(extraKey.ok, false);
  if (!extraKey.ok) assert.equal(extraKey.code, 'unknown_key');

  // Prototype-pollution key
  const protoMsg = JSON.parse(
    `{"__proto__":{"polluted":true},"protocol":"${BRIDGE_PROTOCOL}","version":1,"channel":"${CHANNEL_A}","type":"ready"}`,
  );
  const protoRes = validateAppToHostMessage(protoMsg, CHANNEL_A);
  assert.equal(protoRes.ok, false);
  if (!protoRes.ok) assert.equal(protoRes.code, 'forbidden_key');

  // Forbidden path and command fields (top-level and nested)
  for (const field of ['filePath', 'savePath', 'targetPath', 'path', 'webkitRelativePath']) {
    const res = validateAppToHostMessage(
      { ...base, type: 'invoke', requestId: 'req-1', payload: { input: 'hi', [field]: '/etc/passwd' } },
      CHANNEL_A,
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, 'external_path_rejected');
  }
  for (const field of ['command', 'shell', 'prompt', 'exec', 'cwd', 'env']) {
    const res = validateAppToHostMessage(
      { ...base, type: 'invoke', requestId: 'req-1', payload: { input: 'hi', [field]: 'whoami' } },
      CHANNEL_A,
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, 'forbidden_field');
  }

  // Destructive output intents and bad download filenames rejected
  for (const intent of ['write', 'save', 'overwrite', 'delete', 'diff']) {
    const res = validateAppToHostMessage(
      { ...base, type: 'output', payload: { intent, content: 'x' } },
      CHANNEL_A,
    );
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.code, 'unsupported_output');
  }
  const badDownloadPath = validateAppToHostMessage(
    { ...base, type: 'output', payload: { intent: 'download', content: 'ok', filename: '../evil.md' } },
    CHANNEL_A,
  );
  assert.equal(badDownloadPath.ok, false);
  if (!badDownloadPath.ok) assert.equal(badDownloadPath.code, 'external_path_rejected');

  const badOutputMime = validateAppToHostMessage(
    { ...base, type: 'output', payload: { intent: 'download', content: 'ok', filename: 'a.txt', mimeType: 'application/octet-stream' } },
    CHANNEL_A,
  );
  assert.equal(badOutputMime.ok, false);

  // Oversized output (> 256 KiB)
  const bigOutput = validateAppToHostMessage(
    { ...base, type: 'output', payload: { intent: 'copy', content: 'a'.repeat(BRIDGE_LIMITS.maxOutputBytes + 1) } },
    CHANNEL_A,
  );
  assert.equal(bigOutput.ok, false);
  if (!bigOutput.ok) assert.equal(bigOutput.code, 'payload_too_large');

  // Oversized envelope (> 320 KiB UTF-8 via TextEncoder, including multi-byte chars)
  const bigEnvelope = validateAppToHostMessage(
    {
      ...base,
      type: 'invoke',
      requestId: 'req-big',
      payload: {
        files: [{ name: 'a.md', mimeType: 'text/markdown', content: '\u2014'.repeat(120_000) }],
      },
    },
    CHANNEL_A,
  );
  assert.equal(bigEnvelope.ok, false);
  if (!bigEnvelope.ok) assert.equal(bigEnvelope.code, 'payload_too_large');

  // Circular reference and non-plain object rejected cleanly without throwing
  /** @type {any} */
  const cyclic = { ...base, type: 'invoke', requestId: 'req-c', payload: {} };
  cyclic.payload.self = cyclic;
  assert.equal(validateAppToHostMessage(cyclic, CHANNEL_A).ok, false);
  assert.equal(validateAppToHostMessage(null, CHANNEL_A).ok, false);
  assert.equal(validateAppToHostMessage([], CHANNEL_A).ok, false);
});

test('validateHostToAppMessage accepts valid init, theme, result, and error envelopes and rejects invalid/unsafe ones', () => {
  const base = { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A };

  const init = validateHostToAppMessage({ ...base, type: 'init', payload: validInitPayload() }, null);
  assert.equal(init.ok, true);
  if (init.ok) {
    assert.equal(Object.isFrozen(init.message), true);
    assert.equal(init.message.payload.app.id, 'prose-polisher');
  }

  const theme = validateHostToAppMessage(
    { ...base, type: 'theme', payload: { appearance: 'light', tokens: { '--accent': '#2563eb' } } },
    CHANNEL_A,
  );
  assert.equal(theme.ok, true);

  const result = validateHostToAppMessage(
    {
      ...base,
      type: 'result',
      requestId: 'req-1',
      payload: { status: 'sent', receiptId: 'rcpt-123', applied: false, message: 'Sent to Dude.' },
    },
    CHANNEL_A,
  );
  assert.equal(result.ok, true);

  const err = validateHostToAppMessage(
    {
      ...base,
      type: 'error',
      requestId: 'req-1',
      payload: { code: 'app_changed', message: 'Reload the mini-app before invoking.' },
    },
    CHANNEL_A,
  );
  assert.equal(err.ok, true);

  // Rejects unsafe CSS injection in theme tokens
  for (const badVal of ['url(https://evil.example/x)', 'red; background:url(x)', 'javascript:alert(1)']) {
    const res = validateHostToAppMessage(
      { ...base, type: 'theme', payload: { appearance: 'dark', tokens: { '--bg': badVal } } },
      CHANNEL_A,
    );
    assert.equal(res.ok, false);
  }

  // Rejects App -> Host types in Host -> App validator
  assert.equal(validateHostToAppMessage({ ...base, type: 'ready' }, CHANNEL_A).ok, false);

  // Rejects oversized result.data (> 256 KiB) and huge numeric arrays (> 320 KiB)
  const bigResult = validateHostToAppMessage(
    {
      ...base,
      type: 'result',
      requestId: 'req-1',
      payload: { status: 'ok', data: { text: 'z'.repeat(BRIDGE_LIMITS.maxResultBytes + 10) } },
    },
    CHANNEL_A,
  );
  assert.equal(bigResult.ok, false);
  if (!bigResult.ok) assert.equal(bigResult.code, 'payload_too_large');

  const hugeNumericArray = validateHostToAppMessage(
    {
      ...base,
      type: 'result',
      requestId: 'req-2',
      payload: { status: 'ok', data: new Array(BRIDGE_LIMITS.maxEnvelopeBytes + 10).fill(0) },
    },
    CHANNEL_A,
  );
  assert.equal(hugeNumericArray.ok, false);
  if (!hugeNumericArray.ok) assert.equal(hugeNumericArray.code, 'payload_too_large');
});

test('createPackAppClient binds channel and non-null parent origin strictly, correlates invoke/result/error, and blocks forged messages', async () => {
  const { targetWindow, parentWindow, posted } = makeMockWindows();
  const client = createPackAppClient({ targetWindow, parentWindow });

  /** @type {any[]} */
  const inits = [];
  /** @type {any[]} */
  const themes = [];
  /** @type {any[]} */
  const errors = [];
  client.onInit((payload) => inits.push(payload));
  client.onTheme((payload) => themes.push(payload));
  client.onError((msg) => errors.push(msg));

  // Sending before init fails cleanly without posting.
  assert.equal(client.isReady(), false);
  assert.throws(() => client.ready(), (e) => e instanceof PackAppBridgeError && e.code === 'not_initialized');
  await assert.rejects(
    () => client.invoke({ input: 'early' }),
    (e) => e instanceof PackAppBridgeError && e.code === 'not_initialized',
  );
  assert.equal(posted.length, 0);

  // Forged init from opaque 'null' origin is ignored!
  targetWindow.dispatchMessage({
    source: parentWindow,
    origin: 'null',
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A, type: 'init', payload: validInitPayload() },
  });
  assert.equal(client.isReady(), false);
  assert.equal(posted.length, 0);

  // Forged init from wrong window source is ignored!
  targetWindow.dispatchMessage({
    source: { postMessage() {} },
    origin: PARENT_ORIGIN,
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A, type: 'init', payload: validInitPayload() },
  });
  assert.equal(client.isReady(), false);

  // Non-init message before init is ignored!
  targetWindow.dispatchMessage({
    source: parentWindow,
    origin: PARENT_ORIGIN,
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A, type: 'theme', payload: { appearance: 'dark' } },
  });
  assert.equal(themes.length, 0);

  // Valid init binds channel + origin and automatically posts `ready` strictly to PARENT_ORIGIN.
  targetWindow.dispatchMessage({
    source: parentWindow,
    origin: PARENT_ORIGIN,
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A, type: 'init', payload: validInitPayload() },
  });
  assert.equal(client.isReady(), true);
  assert.equal(client.getChannel(), CHANNEL_A);
  assert.equal(client.getParentOrigin(), PARENT_ORIGIN);
  assert.equal(inits.length, 1);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].targetOrigin, PARENT_ORIGIN);
  assert.equal(posted[0].message.type, 'ready');
  assert.equal(posted[0].message.channel, CHANNEL_A);

  // Duplicate init attempting to rebind to CHANNEL_B or another origin is ignored!
  targetWindow.dispatchMessage({
    source: parentWindow,
    origin: 'http://127.0.0.1:9999',
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_B, type: 'init', payload: validInitPayload() },
  });
  assert.equal(client.getChannel(), CHANNEL_A);
  assert.equal(client.getParentOrigin(), PARENT_ORIGIN);
  assert.equal(inits.length, 1);

  // Theme with wrong channel or 'null' origin is ignored; valid theme is delivered.
  targetWindow.dispatchMessage({
    source: parentWindow,
    origin: PARENT_ORIGIN,
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_B, type: 'theme', payload: { appearance: 'light' } },
  });
  targetWindow.dispatchMessage({
    source: parentWindow,
    origin: 'null',
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A, type: 'theme', payload: { appearance: 'light' } },
  });
  assert.equal(themes.length, 0);

  targetWindow.dispatchMessage({
    source: parentWindow,
    origin: PARENT_ORIGIN,
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A, type: 'theme', payload: { appearance: 'light' } },
  });
  assert.equal(themes.length, 1);
  assert.equal(themes[0].appearance, 'light');

  // Invoke posts validated envelope and resolves on correlated result.
  const invokePromise = client.invoke({ mode: 'full', input: 'Tighten this.' });
  assert.equal(posted.length, 2);
  const sentReqId = posted[1].message.requestId;
  assert.equal(posted[1].targetOrigin, PARENT_ORIGIN);
  assert.equal(posted[1].message.type, 'invoke');

  targetWindow.dispatchMessage({
    source: parentWindow,
    origin: PARENT_ORIGIN,
    data: {
      protocol: BRIDGE_PROTOCOL,
      version: 1,
      channel: CHANNEL_A,
      type: 'result',
      requestId: sentReqId,
      payload: { status: 'sent', receiptId: 'rcpt-1', applied: false },
    },
  });
  const resultPayload = await invokePromise;
  assert.deepEqual(resultPayload, { status: 'sent', receiptId: 'rcpt-1', applied: false });

  // Invoke rejects when correlated error arrives.
  const failingInvoke = client.invoke({ mode: 'full', input: 'Try again.' });
  const failReqId = posted[2].message.requestId;
  targetWindow.dispatchMessage({
    source: parentWindow,
    origin: PARENT_ORIGIN,
    data: {
      protocol: BRIDGE_PROTOCOL,
      version: 1,
      channel: CHANNEL_A,
      type: 'error',
      requestId: failReqId,
      payload: { code: 'busy', message: 'Session is busy.' },
    },
  });
  await assert.rejects(
    () => failingInvoke,
    (e) => e instanceof PackAppBridgeError && e.code === 'busy',
  );
  assert.equal(errors.length, 1);

  // Invalid outbound invoke or destructive output is rejected locally BEFORE posting.
  const postedBefore = posted.length;
  await assert.rejects(
    () => client.invoke({ input: 'hi', command: 'rm -rf /' }),
    (e) => e instanceof PackAppBridgeError && e.code === 'forbidden_field',
  );
  assert.throws(
    () => client.output({ intent: 'write', content: 'overwrite' }),
    (e) => e instanceof PackAppBridgeError && e.code === 'unsupported_output',
  );
  assert.equal(posted.length, postedBefore);

  // Valid non-destructive output posts to bound origin.
  client.output({ intent: 'copy', content: 'Clean output' });
  assert.equal(posted.length, postedBefore + 1);
  assert.equal(posted[posted.length - 1].message.type, 'output');
  assert.equal(posted[posted.length - 1].targetOrigin, PARENT_ORIGIN);

  // Dispose rejects pending invoke and detaches listener.
  const danglingInvoke = client.invoke({ input: 'pending when disposed' });
  client.dispose();
  assert.equal(client.isReady(), false);
  assert.equal(targetWindow.listenerCount(), 0);
  await assert.rejects(
    () => danglingInvoke,
    (e) => e instanceof PackAppBridgeError && e.code === 'bridge_disposed',
  );
});

test('104 T001 createPackAppClient replays frozen init to late onInit subscribers, clears cache on dispose, and registers pendingInvokes before posting', async () => {
  const { targetWindow, parentWindow } = makeMockWindows();
  const client = createPackAppClient({ targetWindow, parentWindow });

  // Bind channel with init before registering any onInit listener.
  targetWindow.dispatchMessage({
    source: parentWindow,
    origin: PARENT_ORIGIN,
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A, type: 'init', payload: validInitPayload() },
  });

  /** @type {Array<{ payload: any, msg: any }>} */
  const lateReceived = [];
  client.onInit((payload, msg) => lateReceived.push({ payload, msg }));
  assert.equal(lateReceived.length, 1);
  assert.equal(lateReceived[0].payload.app.id, 'prose-polisher');
  assert.equal(Object.isFrozen(lateReceived[0].msg), true);
  assert.equal(Object.isFrozen(lateReceived[0].payload), true);

  // Synchronous responder inside postMessage resolves invoke because pendingInvokes is registered first.
  const syncWindow = makeMockWindows();
  const syncParent = {
    postMessage(/** @type {any} */ message) {
      if (message.type === 'invoke') {
        syncWindow.targetWindow.dispatchMessage({
          source: syncParent,
          origin: PARENT_ORIGIN,
          data: {
            protocol: BRIDGE_PROTOCOL,
            version: 1,
            channel: message.channel,
            type: 'result',
            requestId: message.requestId,
            payload: { status: 'sent', receiptId: 'sync-rcpt-1', applied: false },
          },
        });
      }
    },
  };
  const syncClient = createPackAppClient({ targetWindow: syncWindow.targetWindow, parentWindow: syncParent });
  syncWindow.targetWindow.dispatchMessage({
    source: syncParent,
    origin: PARENT_ORIGIN,
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A, type: 'init', payload: validInitPayload() },
  });
  const syncResult = await syncClient.invoke({ mode: 'full', input: 'Sync test.' }, { requestId: 'sync-req-1' });
  assert.deepEqual(syncResult, { status: 'sent', receiptId: 'sync-rcpt-1', applied: false });
  syncClient.dispose();

  // Synchronous throw inside postMessage cleans up pendingInvokes so the same requestId can be retried.
  let shouldThrow = true;
  const throwWindow = makeMockWindows();
  const throwParent = {
    postMessage(/** @type {any} */ message) {
      if (message.type === 'invoke' && shouldThrow) {
        shouldThrow = false;
        throw new Error('simulated transport failure');
      }
      if (message.type === 'invoke') {
        throwWindow.targetWindow.dispatchMessage({
          source: throwParent,
          origin: PARENT_ORIGIN,
          data: {
            protocol: BRIDGE_PROTOCOL,
            version: 1,
            channel: message.channel,
            type: 'result',
            requestId: message.requestId,
            payload: { status: 'sent', receiptId: 'retry-rcpt', applied: false },
          },
        });
      }
    },
  };
  const throwClient = createPackAppClient({ targetWindow: throwWindow.targetWindow, parentWindow: throwParent });
  throwWindow.targetWindow.dispatchMessage({
    source: throwParent,
    origin: PARENT_ORIGIN,
    data: { protocol: BRIDGE_PROTOCOL, version: 1, channel: CHANNEL_A, type: 'init', payload: validInitPayload() },
  });
  await assert.rejects(() => throwClient.invoke({ input: 'first' }, { requestId: 'retry-1' }), /simulated transport failure/);
  const retried = await throwClient.invoke({ input: 'second' }, { requestId: 'retry-1' });
  assert.equal(retried.receiptId, 'retry-rcpt');
  throwClient.dispose();

  // Disposing clears cached init so late subscribers registered after dispose do not fire.
  client.dispose();
  let afterDisposeCalled = 0;
  client.onInit(() => { afterDisposeCalled += 1; });
  assert.equal(afterDisposeCalled, 0);
});

