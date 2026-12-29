// @ts-check
/**
 * Unit and contract tests for the pure zero-Node `dude:mini-app` A2UI v1.0
 * domain catalog protocol (`src/extensions/dude/lib/mini-app-catalog.mjs`).
 *
 * Traces: 117 US1, US3, FR-002, FR-004, FR-005, FR-010, SC-001, SC-002.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  A2UI_LIMITS,
  A2uiError,
  DEFAULT_A2UI_CATALOG_ID,
  expandA2uiSurface,
  parseA2uiMessages,
  parseA2uiSurface,
  resolveDynamic,
} from './lib/a2ui.mjs';
import {
  DUDE_MINI_APP_CATALOG_ID,
  DUDE_MINI_APP_COMPONENTS,
  DUDE_MINI_APP_FILE_DROP_ALLOWLIST,
  DUDE_MINI_APP_FUNCTIONS,
  DUDE_MINI_APP_OUTPUT_MIMES,
  createMiniAppA2uiRegistry,
  deriveFilename,
  setPaths,
  validateMiniAppSurfaceCapabilities,
} from './lib/mini-app-catalog.mjs';

const MODULE_PATH = fileURLToPath(new URL('./lib/mini-app-catalog.mjs', import.meta.url));

/** @param {Record<string, unknown>} [overrides] */
function makeFullCapabilities(overrides = {}) {
  return {
    invokeRoutes: true,
    output: ['copy', 'diff', 'download'],
    fileDrop: {
      extensions: ['.md', '.markdown', '.txt'],
      mimeTypes: ['text/markdown', 'text/plain'],
      maxBytes: 262_144,
      maxFiles: 2,
    },
    ...overrides,
  };
}

/**
 * Build a generic declarative surface exercising all 5 `dude:mini-app` widgets
 * plus `deriveFilename` and `setPaths`.
 * @param {{ sampleContent?: string, extraComponents?: Record<string, unknown>[], rootChildren?: string[] }} [opts]
 */
function makeCompleteSurfaceMessages(opts = {}) {
  const sampleContent = opts.sampleContent ?? '# Draft\n\nPlain UTF-8 text.\n';
  const rootChildren = opts.rootChildren ?? [
    'drop',
    'run-btn',
    'diff',
    'notes',
    'promote-btn',
    'copy-btn',
    'download-btn',
  ];
  return [
    {
      version: '1.0',
      createSurface: {
        surfaceId: 'notes:draft-helper',
        catalogId: DEFAULT_A2UI_CATALOG_ID,
        components: [
          { id: 'root', component: 'Column', children: rootChildren },
          {
            id: 'drop',
            component: 'FileDropZone',
            '@catalogId': DUDE_MINI_APP_CATALOG_ID,
            label: 'Drop a plain text file',
            hint: 'Supports .md and .txt up to 256 KiB',
            value: { '@path': '/draft/files' },
            accept: ['.md', '.txt'],
            maxFiles: 2,
            maxBytes: 262_144,
            samples: [
              {
                id: 'sample-1',
                label: 'Load sample note',
                name: 'sample-note.md',
                mimeType: 'text/markdown',
                content: sampleContent,
              },
            ],
          },
          {
            id: 'run-btn',
            component: 'Button',
            label: 'Process draft',
            variant: 'primary',
            action: {
              event: {
                name: 'run_pass',
                context: {
                  mode: { '@path': '/draft/mode' },
                },
              },
            },
          },
          {
            id: 'diff',
            component: 'DiffViewer',
            '@catalogId': DUDE_MINI_APP_CATALOG_ID,
            before: { '@path': '/draft/files/0/content' },
            after: { '@path': '/result/revised' },
            beforeLabel: 'Original',
            afterLabel: 'Revised',
            emptyText: 'Run a pass to compare changes.',
          },
          {
            id: 'notes',
            component: 'MarkdownPreview',
            '@catalogId': DUDE_MINI_APP_CATALOG_ID,
            label: 'Change notes',
            content: { '@path': '/result/notes' },
            emptyText: 'No change notes yet.',
          },
          {
            id: 'promote-btn',
            component: 'Button',
            label: 'Use revised as next input',
            variant: 'secondary',
            action: {
              functionCall: {
                '@call': 'setPaths',
                args: {
                  updates: {
                    '/draft/files/0/content': { '@path': '/result/revised' },
                  },
                  clearPaths: ['/result/revised', '/result/notes'],
                  resetUserEdits: true,
                },
              },
            },
          },
          {
            id: 'copy-btn',
            component: 'CopyAction',
            '@catalogId': DUDE_MINI_APP_CATALOG_ID,
            label: 'Copy result',
            content: { '@path': '/result/revised' },
            variant: 'secondary',
          },
          {
            id: 'download-btn',
            component: 'DownloadAction',
            '@catalogId': DUDE_MINI_APP_CATALOG_ID,
            label: 'Download result',
            content: { '@path': '/result/revised' },
            filename: {
              '@call': 'deriveFilename',
              args: {
                name: { '@path': '/draft/files/0/name' },
                suffix: '-revised',
                fallback: 'output.md',
              },
            },
            mimeType: 'text/markdown',
            variant: 'secondary',
          },
          ...(opts.extraComponents ?? []),
        ],
        dataModel: {
          draft: { files: [], mode: 'standard' },
          result: { revised: '', notes: '' },
        },
      },
    },
  ];
}

test('lib/mini-app-catalog.mjs imports ONLY ./a2ui.mjs with zero node:*, Buffer, new RegExp, Copilot SDK, or sample-app strings', () => {
  const source = fs.readFileSync(MODULE_PATH, 'utf8');
  const imports = [...source.matchAll(/^\s*import\s[\s\S]*?\bfrom\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ['./a2ui.mjs']);
  assert.doesNotMatch(source, /\bnode:/, 'must not reference node:* built-ins');
  assert.doesNotMatch(source, /\bBuffer\b/, 'must not reference Node Buffer');
  assert.doesNotMatch(source, /\bnew\s+RegExp\b/, 'must not construct dynamic RegExp');
  assert.doesNotMatch(source, /@github\/copilot-sdk/i, 'must not reference Copilot SDK');
  assert.doesNotMatch(source, /prose.?polisher/i, 'must contain zero sample-app logic or strings');
});

test('exported catalog constants and createMiniAppA2uiRegistry() are frozen and enforce offline exclusions', () => {
  assert.equal(DUDE_MINI_APP_CATALOG_ID, 'dude:mini-app');
  assert.equal(Object.isFrozen(DUDE_MINI_APP_OUTPUT_MIMES), true);
  assert.deepEqual(DUDE_MINI_APP_OUTPUT_MIMES, [
    'text/plain',
    'text/markdown',
    'application/json',
    'text/yaml',
    'application/x-yaml',
    'text/csv',
    'text/css',
    'text/html',
    'application/xml',
    'text/xml',
  ]);
  assert.equal(Object.isFrozen(DUDE_MINI_APP_FILE_DROP_ALLOWLIST), true);
  assert.equal(Object.isFrozen(DUDE_MINI_APP_COMPONENTS), true);
  assert.deepEqual(Object.keys(DUDE_MINI_APP_COMPONENTS).sort(), [
    'CopyAction',
    'DiffViewer',
    'DownloadAction',
    'FileDropZone',
    'MarkdownPreview',
  ]);
  assert.deepEqual(DUDE_MINI_APP_COMPONENTS.FileDropZone.requiredCapabilities, ['fileDrop']);
  assert.deepEqual(DUDE_MINI_APP_COMPONENTS.DiffViewer.requiredCapabilities, ['output:diff']);
  assert.deepEqual(DUDE_MINI_APP_COMPONENTS.CopyAction.requiredCapabilities, ['output:copy']);
  assert.deepEqual(DUDE_MINI_APP_COMPONENTS.DownloadAction.requiredCapabilities, ['output:download']);
  assert.deepEqual(DUDE_MINI_APP_COMPONENTS.MarkdownPreview.requiredCapabilities, []);
  assert.equal(Object.isFrozen(DUDE_MINI_APP_FUNCTIONS), true);
  assert.deepEqual(Object.keys(DUDE_MINI_APP_FUNCTIONS).sort(), ['deriveFilename', 'setPaths']);

  const registry = createMiniAppA2uiRegistry();
  assert.equal(Object.isFrozen(registry), true);
  assert.deepEqual(registry.supportedCatalogIds, [DEFAULT_A2UI_CATALOG_ID, DUDE_MINI_APP_CATALOG_ID]);
  assert.ok(registry.catalogs[DUDE_MINI_APP_CATALOG_ID]);
  assert.deepEqual(
    Object.keys(registry.catalogs[DUDE_MINI_APP_CATALOG_ID].components).sort(),
    ['CopyAction', 'DiffViewer', 'DownloadAction', 'FileDropZone', 'MarkdownPreview'],
  );

  // Functions resolve both from Basic Catalog nodes (e.g. Button) and from dude:mini-app nodes.
  assert.equal(
    resolveDynamic(
      { '@call': 'deriveFilename', args: { name: { '@path': '/file/name' }, suffix: '-revised', fallback: 'out.md' } },
      { file: { name: 'notes.md' } },
      registry,
      0,
      DEFAULT_A2UI_CATALOG_ID,
    ),
    'notes-revised.md',
  );
  assert.deepEqual(
    resolveDynamic(
      {
        '@call': 'setPaths',
        args: {
          updates: { '/draft/text': { '@path': '/result/text' } },
          clearPaths: ['/result/text'],
          resetUserEdits: true,
        },
      },
      { result: { text: 'Updated copy' } },
      registry,
      0,
      DEFAULT_A2UI_CATALOG_ID,
    ),
    {
      kind: 'dude:setPaths',
      applied: true,
      updates: { '/draft/text': 'Updated copy' },
      clearPaths: ['/result/text'],
      resetUserEdits: true,
    },
  );

  // Offline-excluded components and functions remain strictly blocked.
  for (const excluded of ['Image', 'Video', 'AudioPlayer']) {
    assert.throws(
      () => parseA2uiSurface({
        version: '1.0',
        surfaceId: 's-excl',
        components: [
          { id: 'root', component: 'Column', children: ['bad'] },
          { id: 'bad', component: excluded, '@catalogId': DUDE_MINI_APP_CATALOG_ID, url: 'https://example.invalid/x' },
        ],
      }, { registry, allowPartialDegradation: false }),
      (err) => err instanceof A2uiError && err.code === 'excluded_component',
    );
  }
  assert.throws(
    () => resolveDynamic({ '@call': 'openUrl', args: { url: 'https://example.invalid' } }, {}, registry),
    (err) => err instanceof A2uiError && err.code === 'excluded_action',
  );
});

test('deriveFilename produces safe bounded <stem><suffix><ext> basenames and falls back cleanly on unsafe inputs', () => {
  assert.equal(deriveFilename({ name: 'sample-draft.md', suffix: '-revised', fallback: 'out.md' }), 'sample-draft-revised.md');
  assert.equal(deriveFilename({ name: 'release.notes.v2.markdown', suffix: '-final' }), 'release.notes.v2-final.markdown');
  assert.equal(deriveFilename({ name: 'README', suffix: '-copy' }), 'README-copy');
  assert.equal(deriveFilename({ name: 'plain.txt' }), 'plain.txt');

  // Missing or unsafe name uses sanitized fallback.
  assert.equal(deriveFilename({ name: '', suffix: '-revised', fallback: 'revised.md' }), 'revised.md');
  assert.equal(deriveFilename({ name: undefined, suffix: '-revised', fallback: 'revised.md' }), 'revised.md');
  for (const unsafe of ['../secret.md', 'dir/file.md', 'dir\\file.md', 'C:file.md', '.env', 'a..b.md', 'bad\nname.md', 'bad\uD800.md']) {
    assert.equal(
      deriveFilename({ name: unsafe, suffix: '-revised', fallback: 'safe.md' }),
      'safe.md',
      `expected safe fallback for unsafe name "${unsafe}"`,
    );
  }

  // Unsafe suffix or fallback never emits path separators, traversal, or control chars.
  assert.equal(deriveFilename({ name: 'doc.md', suffix: '/../evil', fallback: 'safe.md' }), 'safe.md');
  assert.equal(deriveFilename({ name: 'doc.md', suffix: 'a:b', fallback: '../bad.md' }), 'output.txt');

  // Truncates long stems cleanly to <= 128 chars without splitting UTF-16 surrogate pairs.
  const longStem = 'a'.repeat(140);
  const derived = deriveFilename({ name: `${longStem}.md`, suffix: '-revised' });
  assert.equal(derived.length <= 128, true);
  assert.equal(derived.endsWith('-revised.md'), true);

  const emojiStem = '😀'.repeat(60); // 120 UTF-16 code units
  const derivedEmoji = deriveFilename({ name: `${emojiStem}.md`, suffix: '-revised' });
  assert.equal(derivedEmoji.length <= 128, true);
  assert.equal(derivedEmoji.endsWith('-revised.md'), true);
  // Confirm no lone trailing high surrogate was produced by truncation.
  assert.equal(new TextDecoder('utf-8', { fatal: true }).decode(new TextEncoder().encode(derivedEmoji)), derivedEmoji);
});

test('setPaths validates pointers and values strictly, supports > 4 KiB UTF-8 BOM strings, and rejects unsafe keys/paths', () => {
  const bigBomDoc = `\uFEFF# Large Document\r\n${'Paragraph line.\n'.repeat(400)}`;
  assert.ok(Buffer.byteLength(bigBomDoc, 'utf8') > A2UI_LIMITS.maxStringLength);

  const patch = setPaths({
    updates: {
      '/draft/files/0/content': bigBomDoc,
      '/meta/a~1b': 'slash-key',
      '/omitted': undefined,
    },
    clearPaths: ['/result/revised', '/result/notes', '/result/revised'],
    resetUserEdits: true,
  });
  assert.equal(Object.isFrozen(patch), true);
  assert.equal(Object.isFrozen(patch.updates), true);
  assert.equal(Object.isFrozen(patch.clearPaths), true);
  assert.equal(patch.kind, 'dude:setPaths');
  assert.equal(patch.applied, true);
  assert.equal(patch.updates['/draft/files/0/content'], bigBomDoc);
  assert.equal(patch.updates['/meta/a~1b'], 'slash-key');
  assert.equal(Object.hasOwn(patch.updates, '/omitted'), false);
  assert.deepEqual(patch.clearPaths, ['/result/revised', '/result/notes']);
  assert.equal(patch.resetUserEdits, true);

  // Defaults cleanly when optional fields omitted.
  assert.deepEqual(setPaths({}), { kind: 'dude:setPaths', applied: true, updates: {}, clearPaths: [], resetUserEdits: false });

  // Rejects bad args, unknown keys, unsafe keys, bad pointers, binary chars, lone surrogates, oversize strings, cycles.
  assert.throws(() => setPaths(/** @type {any} */ ('bad')), (err) => err instanceof A2uiError && err.code === 'invalid_component');
  assert.throws(() => setPaths({ extra: 1 }), (err) => err instanceof A2uiError && err.code === 'invalid_component');
  assert.throws(() => setPaths({ resetUserEdits: /** @type {any} */ ('yes') }), (err) => err instanceof A2uiError && err.code === 'invalid_component');
  assert.throws(() => setPaths({ updates: { 'no-leading-slash': 'x' } }), (err) => err instanceof A2uiError && err.code === 'invalid_pointer');
  assert.throws(() => setPaths({ updates: { '/bad~2escape': 'x' } }), (err) => err instanceof A2uiError && err.code === 'invalid_pointer');
  assert.throws(() => setPaths({ updates: { '/__proto__/x': 'x' } }), (err) => err instanceof A2uiError && err.code === 'unsafe_key');
  assert.throws(() => setPaths({ clearPaths: ['relative'] }), (err) => err instanceof A2uiError && err.code === 'invalid_pointer');
  assert.throws(() => setPaths({ clearPaths: ['/constructor/x'] }), (err) => err instanceof A2uiError && err.code === 'unsafe_key');
  assert.throws(() => setPaths({ updates: { '/a': 'nul\x00byte' } }), (err) => err instanceof A2uiError && err.code === 'invalid_data_model');
  assert.throws(() => setPaths({ updates: { '/a': 'lone\uD800surr' } }), (err) => err instanceof A2uiError && err.code === 'invalid_data_model');
  assert.throws(
    () => setPaths({ updates: { '/a': 'x'.repeat(A2UI_LIMITS.maxMiniAppStringLength + 1) } }),
    (err) => err instanceof A2uiError && err.code === 'invalid_data_model',
  );
  const protoVal = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.throws(() => setPaths({ updates: { '/a': protoVal } }), (err) => err instanceof A2uiError && err.code === 'unsafe_key');

  /** @type {any} */
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => setPaths({ updates: { '/a': cyclic } }), (err) => err instanceof A2uiError && err.code === 'cycle_detected');
});

test('setPaths supports optional boolean when guard at runtime and via dynamic expressions', () => {
  const registry = createMiniAppA2uiRegistry();

  // when omitted -> applied: true
  const omitted = setPaths({
    updates: { '/draft/text': 'hello' },
    clearPaths: ['/result/text'],
    resetUserEdits: true,
  });
  assert.equal(Object.isFrozen(omitted), true);
  assert.equal(omitted.kind, 'dude:setPaths');
  assert.equal(omitted.applied, true);
  assert.deepEqual(omitted.updates, { '/draft/text': 'hello' });
  assert.deepEqual(omitted.clearPaths, ['/result/text']);
  assert.equal(omitted.resetUserEdits, true);

  // when: true -> applied: true
  const whenTrue = setPaths({
    when: true,
    updates: { '/draft/text': 'revised' },
    clearPaths: ['/result/text'],
    resetUserEdits: true,
  });
  assert.equal(Object.isFrozen(whenTrue), true);
  assert.equal(Object.isFrozen(whenTrue.updates), true);
  assert.equal(Object.isFrozen(whenTrue.clearPaths), true);
  assert.deepEqual(whenTrue, {
    kind: 'dude:setPaths',
    applied: true,
    updates: { '/draft/text': 'revised' },
    clearPaths: ['/result/text'],
    resetUserEdits: true,
  });

  // when: false -> applied: false with frozen empty updates/clearPaths and resetUserEdits: false,
  // even when updates/clearPaths carry unpopulated bound values (undefined / NaN).
  const whenFalse = setPaths({
    when: false,
    updates: { '/draft/files/0/content': undefined, '/draft/count': Number.NaN },
    clearPaths: [/** @type {any} */ (undefined), '/result/text'],
    resetUserEdits: true,
  });
  assert.equal(Object.isFrozen(whenFalse), true);
  assert.equal(Object.isFrozen(whenFalse.updates), true);
  assert.equal(Object.isFrozen(whenFalse.clearPaths), true);
  assert.deepEqual(whenFalse, {
    kind: 'dude:setPaths',
    applied: false,
    updates: {},
    clearPaths: [],
    resetUserEdits: false,
  });

  // Unexpected or unsafe top-level keys are still rejected when when === false.
  assert.throws(
    () => setPaths({ when: false, extra: 1 }),
    (err) => err instanceof A2uiError && err.code === 'invalid_component',
  );
  assert.throws(
    () => setPaths(JSON.parse('{"__proto__":{"polluted":true},"when":false}')),
    (err) => err instanceof A2uiError && err.code === 'unsafe_key',
  );

  // Non-boolean when (including explicit undefined own key) is rejected at runtime.
  for (const badWhen of ['true', '', 1, 0, null, undefined, {}, []]) {
    assert.throws(
      () => setPaths({ when: /** @type {any} */ (badWhen), updates: { '/a': 'x' } }),
      (err) => err instanceof A2uiError && err.code === 'invalid_component' && /when must be a boolean/.test(err.message),
      `expected invalid_component for non-boolean when=${JSON.stringify(badWhen)}`,
    );
  }

  // Dynamic resolution with Basic Catalog `and` + `required` expressions.
  const guardedCall = {
    '@call': 'setPaths',
    args: {
      when: {
        '@call': 'and',
        args: {
          values: [
            { '@call': 'required', args: { value: { '@path': '/draft/files' } } },
            { '@call': 'required', args: { value: { '@path': '/result/revised' } } },
          ],
        },
      },
      updates: { '/draft/files/0/content': { '@path': '/result/revised' } },
      clearPaths: ['/result/notes', '/result/revised'],
      resetUserEdits: true,
    },
  };

  for (const model of [
    { draft: { files: [] }, result: { notes: '', revised: '' } },
    { draft: { files: [{ name: 'a.md', content: 'draft' }] }, result: { notes: '', revised: '' } },
    { draft: { files: [{ name: 'a.md', content: 'draft' }] }, result: { notes: '', revised: '   \n' } },
    { draft: { files: [] }, result: { notes: 'done', revised: 'Updated copy' } },
  ]) {
    assert.deepEqual(
      resolveDynamic(guardedCall, model, registry, 0, DEFAULT_A2UI_CATALOG_ID),
      { kind: 'dude:setPaths', applied: false, updates: {}, clearPaths: [], resetUserEdits: false },
    );
  }

  assert.deepEqual(
    resolveDynamic(
      guardedCall,
      { draft: { files: [{ name: 'a.md', content: 'draft' }] }, result: { notes: 'Tightened', revised: 'Updated copy' } },
      registry,
      0,
      DEFAULT_A2UI_CATALOG_ID,
    ),
    {
      kind: 'dude:setPaths',
      applied: true,
      updates: { '/draft/files/0/content': 'Updated copy' },
      clearPaths: ['/result/notes', '/result/revised'],
      resetUserEdits: true,
    },
  );

  // Path-bound when pointing to an unpopulated path resolves to undefined and fails closed.
  assert.throws(
    () => resolveDynamic(
      { '@call': 'setPaths', args: { when: { '@path': '/missing/flag' }, updates: { '/a': 'x' } } },
      {},
      registry,
      0,
      DEFAULT_A2UI_CATALOG_ID,
    ),
    (err) => err instanceof A2uiError && err.code === 'invalid_component',
  );
});

test('validateMiniAppSurfaceCapabilities accepts valid surfaces (including > 4 KiB BOM samples) and enforces every capability & offline rule', () => {
  const registry = createMiniAppA2uiRegistry();
  const bigBomSample = `\uFEFF# Sample Draft\r\n${'A line of sample prose.\n'.repeat(250)}`;
  assert.ok(Buffer.byteLength(bigBomSample, 'utf8') > A2UI_LIMITS.maxStringLength);

  const parsed = parseA2uiMessages(makeCompleteSurfaceMessages({ sampleContent: bigBomSample }), {
    registry,
    allowPartialDegradation: false,
    allowIncomplete: false,
    maxPayloadBytes: 262_144,
    maxStringBytes: 262_144,
  });
  const surface = parsed.surfacesById['notes:draft-helper'];
  const ok = validateMiniAppSurfaceCapabilities(surface, makeFullCapabilities());
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.usedComponents, [
    'CopyAction',
    'DiffViewer',
    'DownloadAction',
    'FileDropZone',
    'MarkdownPreview',
  ]);

  // Missing capabilities for each domain widget must fail deterministically.
  const withoutFileDrop = makeFullCapabilities();
  delete withoutFileDrop.fileDrop;
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(surface, withoutFileDrop),
    (err) => err instanceof A2uiError && err.code === 'invalid_component' && /FileDropZone/.test(err.message),
  );
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(surface, makeFullCapabilities({ output: ['copy', 'download'] })),
    (err) => err instanceof A2uiError && err.code === 'invalid_component' && /DiffViewer/.test(err.message),
  );
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(surface, makeFullCapabilities({ output: ['diff', 'download'] })),
    (err) => err instanceof A2uiError && err.code === 'invalid_component' && /CopyAction/.test(err.message),
  );
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(surface, makeFullCapabilities({ output: ['copy', 'diff'] })),
    (err) => err instanceof A2uiError && err.code === 'invalid_component' && /DownloadAction/.test(err.message),
  );

  // FileDropZone bounds exceeding manifest capabilities fail.
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(surface, makeFullCapabilities({
      fileDrop: { extensions: ['.md'], mimeTypes: ['text/markdown'], maxBytes: 262_144, maxFiles: 2 },
    })),
    (err) => err instanceof A2uiError && /accept/.test(err.message),
  );
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(surface, makeFullCapabilities({
      fileDrop: { extensions: ['.md', '.txt'], mimeTypes: ['text/markdown', 'text/plain'], maxBytes: 262_144, maxFiles: 1 },
    })),
    (err) => err instanceof A2uiError && /maxFiles/.test(err.message),
  );
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(surface, makeFullCapabilities({
      fileDrop: { extensions: ['.md', '.txt'], mimeTypes: ['text/markdown', 'text/plain'], maxBytes: 1024, maxFiles: 2 },
    })),
    (err) => err instanceof A2uiError && /maxBytes/.test(err.message),
  );

  // DownloadAction disallowed MIME or unsafe literal basename fails.
  const badMimeSurface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-bad-mime',
    components: [
      { id: 'root', component: 'Column', children: ['dl'] },
      {
        id: 'dl',
        component: 'DownloadAction',
        '@catalogId': DUDE_MINI_APP_CATALOG_ID,
        label: 'Save',
        content: 'hello',
        filename: 'ok.txt',
        mimeType: 'application/octet-stream',
      },
    ],
  }, { registry, allowPartialDegradation: false });
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(badMimeSurface, makeFullCapabilities()),
    (err) => err instanceof A2uiError && /mimeType/.test(err.message),
  );

  const badFilenameSurface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-bad-fn',
    components: [
      { id: 'root', component: 'Column', children: ['dl'] },
      {
        id: 'dl',
        component: 'DownloadAction',
        '@catalogId': DUDE_MINI_APP_CATALOG_ID,
        label: 'Save',
        content: 'hello',
        filename: '../escape.txt',
      },
    ],
  }, { registry, allowPartialDegradation: false });
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(badFilenameSurface, makeFullCapabilities()),
    (err) => err instanceof A2uiError && /filename/.test(err.message),
  );

  // Degraded offline-excluded node (if parsed with allowPartialDegradation: true) is still rejected here!
  const degradedExcludedSurface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-degraded',
    components: [
      { id: 'root', component: 'Column', children: ['img'] },
      { id: 'img', component: 'Image', url: 'https://example.invalid/pic.png' },
    ],
  }, { registry, allowPartialDegradation: true });
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(degradedExcludedSurface, makeFullCapabilities()),
    (err) => err instanceof A2uiError && err.code === 'excluded_component',
  );

  // Static Button calling setPaths with invalid pointer is rejected at validation time.
  const badSetPathsSurface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-bad-sp',
    components: [
      { id: 'root', component: 'Column', children: ['btn'] },
      {
        id: 'btn',
        component: 'Button',
        label: 'Bad reset',
        action: {
          functionCall: {
            '@call': 'setPaths',
            args: {
              updates: { 'missing-slash': 'nope' },
            },
          },
        },
      },
    ],
  }, { registry, allowPartialDegradation: false });
  assert.throws(
    () => validateMiniAppSurfaceCapabilities(badSetPathsSurface, makeFullCapabilities()),
    (err) => err instanceof A2uiError && err.code === 'invalid_pointer',
  );

  // Static Button calling setPaths accepts boolean literals, path bindings, and dynamic `and`/`required` when expressions.
  for (const validWhen of [
    true,
    false,
    { '@path': '/flags/ready' },
    {
      '@call': 'and',
      args: {
        values: [
          { '@call': 'required', args: { value: { '@path': '/draft/files' } } },
          { '@call': 'required', args: { value: { '@path': '/result/revised' } } },
        ],
      },
    },
  ]) {
    const okWhenSurface = parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-ok-when',
      components: [
        { id: 'root', component: 'Column', children: ['btn'] },
        {
          id: 'btn',
          component: 'Button',
          label: 'Promote',
          action: {
            functionCall: {
              '@call': 'setPaths',
              args: {
                when: validWhen,
                updates: { '/draft/files/0/content': { '@path': '/result/revised' } },
                clearPaths: ['/result/revised'],
                resetUserEdits: true,
              },
            },
          },
        },
      ],
    }, { registry, allowPartialDegradation: false });
    assert.equal(validateMiniAppSurfaceCapabilities(okWhenSurface, makeFullCapabilities()).ok, true);
  }

  // Static Button calling setPaths rejects non-boolean non-expression static literals in `when`.
  for (const badStaticWhen of ['true', '', 1, 0, null, {}, { notAPath: true }, [], [true]]) {
    const badWhenSurface = parseA2uiSurface({
      version: '1.0',
      surfaceId: 's-bad-when',
      components: [
        { id: 'root', component: 'Column', children: ['btn'] },
        {
          id: 'btn',
          component: 'Button',
          label: 'Bad guard',
          action: {
            functionCall: {
              '@call': 'setPaths',
              args: {
                when: badStaticWhen,
                updates: { '/draft/text': 'x' },
              },
            },
          },
        },
      ],
    }, { registry, allowPartialDegradation: false });
    assert.throws(
      () => validateMiniAppSurfaceCapabilities(badWhenSurface, makeFullCapabilities()),
      (err) => err instanceof A2uiError && err.code === 'invalid_component' && /setPaths\.when/.test(err.message),
      `expected invalid_component for static setPaths.when=${JSON.stringify(badStaticWhen)}`,
    );
  }
});

test('124: mini-app widgets work in a list and accept weight and accessibility', () => {
  const registry = createMiniAppA2uiRegistry();
  const surface = parseA2uiSurface({
    version: '1.0',
    surfaceId: 's-suggestions',
    dataModel: { draft: '', suggestions: [{ text: 'Shorter' }, { text: 'Friendlier' }] },
    components: [
      { id: 'root', component: 'List', children: { path: '/suggestions', componentId: 'suggestion' } },
      { id: 'suggestion', component: 'Row', children: ['copy', 'use'] },
      {
        id: 'copy',
        component: 'CopyAction',
        '@catalogId': DUDE_MINI_APP_CATALOG_ID,
        label: 'Copy',
        content: { '@path': 'text' },
        weight: 1,
        '@accessibility': { description: { '@path': 'text' } },
      },
      {
        id: 'use',
        component: 'Button',
        label: 'Use',
        action: { functionCall: { '@call': 'setPaths', args: { updates: { '/draft': { '@path': 'text' } } } } },
      },
    ],
  }, { registry, allowPartialDegradation: false });
  assert.equal(validateMiniAppSurfaceCapabilities(surface, makeFullCapabilities()).ok, true);

  const model = surface.initialDataModel;
  const shown = Object.values(expandA2uiSurface(surface, model, registry).componentsById);
  const [copy, use] = ['copy', 'use'].map((id) => /** @type {any} */ (shown.filter((node) => node.sourceId === id)[1]));
  assert.equal(resolveDynamic(copy.content, model, registry), 'Friendlier');
  assert.deepEqual([copy.weight, resolveDynamic(copy.accessibility, model, registry)], [1, { description: 'Friendlier' }]);
  assert.deepEqual(resolveDynamic(use.action.functionCall.args, model, registry), { updates: { '/draft': 'Friendlier' } });
});
