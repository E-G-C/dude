// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  PACK_APP_FILE_DROP_ALLOWLIST,
  PACK_APP_ICONS,
  PACK_APP_LIMITS,
  PACK_APP_OUTPUTS,
  PACK_APP_STATIC_MIME,
  PackAppError,
  parsePackAppManifest,
  validateDroppedFiles,
  validatePackAppDirectory,
  validatePackAppRoute,
} from './pack-app.mjs';

/**
 * Build a valid Prose Polisher-shaped manifest object for mutation testing.
 * @param {Record<string, unknown>} [overrides]
 */
function validManifest(overrides = {}) {
  return {
    schemaVersion: 1,
    id: 'prose-polisher',
    pack: 'writing',
    name: 'Prose Polisher',
    category: 'Writing',
    icon: 'pen',
    description: 'Drop Markdown or text files to tighten prose and remove AI writing tells.',
    keywords: ['writing', 'markdown', 'tropes', 'polish'],
    accepts: 'Drag & drop .md or .txt files',
    entry: 'index.html',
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
      {
        id: 'plain',
        label: 'Plain language only',
        description: 'Shortens sentences and leads with concrete facts.',
      },
    ],
    ...overrides,
  };
}

/** @param {unknown} obj */
function toBytes(obj) {
  return Buffer.from(JSON.stringify(obj, null, 2), 'utf8');
}

/**
 * Create a disposable valid mini-app directory under os.tmpdir().
 * @param {{ manifest?: Record<string, unknown>, extraFiles?: Record<string, string | Buffer> }} [opts]
 */
function makeAppDir(opts = {}) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-pack-app-'));
  const dirName = 'dude-pack-writing-prose-polisher';
  const appDir = path.join(parent, dirName);
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(path.join(appDir, 'app.json'), toBytes(opts.manifest ?? validManifest()));
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><html><body>Prose Polisher</body></html>\n');
  for (const [rel, content] of Object.entries(opts.extraFiles ?? {})) {
    const abs = path.join(appDir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return { parent, dirName, appDir };
}

test('exported contract constants are deeply frozen with exact hard ceilings and allowlists', () => {
  assert.equal(Object.isFrozen(PACK_APP_LIMITS), true);
  assert.equal(Object.isFrozen(PACK_APP_ICONS), true);
  assert.equal(Object.isFrozen(PACK_APP_OUTPUTS), true);
  assert.equal(Object.isFrozen(PACK_APP_FILE_DROP_ALLOWLIST), true);
  assert.equal(Object.isFrozen(PACK_APP_STATIC_MIME), true);
  for (const mimes of Object.values(PACK_APP_FILE_DROP_ALLOWLIST)) {
    assert.equal(Object.isFrozen(mimes), true);
  }

  assert.deepEqual(PACK_APP_LIMITS, {
    maxManifestBytes: 16_384,
    maxAssetBytes: 4_194_304,
    maxAppTotalBytes: 16_777_216,
    maxAppFiles: 128,
    maxAppDepth: 8,
    maxDropFileBytes: 262_144,
    maxDropFiles: 4,
    maxInputTextBytes: 8_192,
    maxInvokeBodyBytes: 327_680,
  });
  assert.deepEqual(PACK_APP_ICONS, [
    'pen', 'eye', 'palette', 'pack', 'tag', 'link', 'book', 'file', 'code', 'wrench', 'sparkles',
  ]);
  assert.deepEqual(PACK_APP_OUTPUTS, ['copy', 'diff', 'download']);
  assert.equal(Object.hasOwn(PACK_APP_FILE_DROP_ALLOWLIST, '.docx'), false);
  assert.deepEqual(PACK_APP_FILE_DROP_ALLOWLIST['.md'], ['text/markdown', 'text/plain']);
  assert.equal(PACK_APP_STATIC_MIME['.html'], 'text/html; charset=utf-8');
  assert.equal(PACK_APP_STATIC_MIME['.mjs'], 'text/javascript; charset=utf-8');
  assert.equal(Object.hasOwn(PACK_APP_STATIC_MIME, '.sh'), false);
});

test('validatePackAppRoute accepts owning-pack and core routes, rejecting foreign-pack, local, and project routes', () => {
  const accepted = [
    [{ kind: 'skill', name: 'dude-pack-writing-style' }, 'writing'],
    [{ kind: 'agent', name: 'dude-pack-writing-editor' }, 'writing'],
    [{ kind: 'agent', name: 'dude-pack-technical-docs-writer' }, 'technical-docs'],
    [{ kind: 'agent', name: 'dude' }, 'writing'],
    [{ kind: 'agent', name: 'dude-reviewer' }, 'writing'],
    [{ kind: 'skill', name: 'dude-lint' }, 'writing'],
  ];
  for (const [route, pack] of accepted) {
    const validated = validatePackAppRoute(route, /** @type {string} */ (pack));
    assert.deepEqual(validated, route);
    assert.equal(Object.isFrozen(validated), true);
  }

  const rejected = [
    [{ kind: 'skill', name: 'dude-pack-strata-visual' }, 'clearline', 'foreign_route'],
    [{ kind: 'agent', name: 'dude-pack-coding-coder' }, 'writing', 'foreign_route'],
    [{ kind: 'skill', name: 'dude-local-rewrite' }, 'writing', 'foreign_route'],
    [{ kind: 'agent', name: 'dude-local-editor' }, 'writing', 'foreign_route'],
    [{ kind: 'skill', name: 'dude-local' }, 'writing', 'foreign_route'],
    [{ kind: 'skill', name: 'dude-pack' }, 'writing', 'foreign_route'],
    [{ kind: 'skill', name: 'dude' }, 'writing', 'invalid_route'],
    [{ kind: 'skill', name: 'project' }, 'writing', 'invalid_route'],
    [{ kind: 'skill', name: 'custom-skill' }, 'writing', 'invalid_route'],
    [{ kind: 'skill', name: 'dude-pack-writing-' }, 'writing', 'invalid_route'],
    [{ kind: 'skill', name: 'dude-pack-writing-Bad' }, 'writing', 'invalid_route'],
    [{ kind: 'skill', name: 'dude-pack-writing-a--b' }, 'writing', 'invalid_route'],
    [{ kind: 'skill', name: 'dude-pack-writing-a.agent.md' }, 'writing', 'invalid_route'],
    [{ kind: 'skill', name: 'dude-' }, 'writing', 'invalid_route'],
    [{ kind: 'prompt', name: 'dude-pack-writing-style' }, 'writing', 'invalid_route'],
    [{ kind: 'skill', name: 'dude-pack-writing-style', extra: true }, 'writing', 'invalid_route'],
    [{ kind: 'skill', name: 'dude-pack-writing-style' }, 'clearline & strata', 'invalid_pack_name'],
  ];
  for (const [route, pack, expectedCode] of rejected) {
    assert.throws(
      () => validatePackAppRoute(route, /** @type {string} */ (pack)),
      (err) => err instanceof PackAppError && err.code === expectedCode,
      `expected ${expectedCode} for ${JSON.stringify(route)} under pack '${pack}'`,
    );
  }
});

test('parsePackAppManifest parses and deeply freezes a valid v1 manifest (with and without optional fields)', () => {
  const full = parsePackAppManifest(toBytes(validManifest()), {
    expectedPack: 'writing',
    expectedId: 'prose-polisher',
  });
  assert.equal(full.schemaVersion, 1);
  assert.equal(full.id, 'prose-polisher');
  assert.equal(full.pack, 'writing');
  assert.equal(full.modes?.length, 2);
  assert.equal(Object.isFrozen(full), true);
  assert.equal(Object.isFrozen(full.routes), true);
  assert.equal(Object.isFrozen(full.routes[0]), true);
  assert.equal(Object.isFrozen(full.capabilities), true);
  assert.equal(Object.isFrozen(full.capabilities.fileDrop), true);
  assert.equal(Object.isFrozen(full.modes), true);
  assert.equal(Object.isFrozen(full.modes?.[0]), true);

  const minimalRaw = validManifest({
    keywords: [],
    entry: 'ui/main.html',
    capabilities: { invokeRoutes: false, output: [] },
  });
  delete minimalRaw.modes;
  const minimal = parsePackAppManifest(JSON.stringify(minimalRaw), {
    expectedPack: 'writing',
    expectedId: 'prose-polisher',
  });
  assert.equal(minimal.entry, 'ui/main.html');
  assert.deepEqual(minimal.keywords, []);
  assert.equal(minimal.capabilities.fileDrop, undefined);
  assert.equal(minimal.modes, undefined);
});

test('parsePackAppManifest rejects size > 16 KiB, invalid UTF-8, bad JSON, prototype-pollution keys, and unknown keys', () => {
  const opts = { expectedPack: 'writing', expectedId: 'prose-polisher' };

  // > 16_384 bytes
  const padded = JSON.stringify(validManifest()) + ' '.repeat(16_385);
  assert.throws(
    () => parsePackAppManifest(Buffer.from(padded, 'utf8'), opts),
    (err) => err instanceof PackAppError && err.code === 'manifest_too_large',
  );
  // Exact 16_384 bytes passes
  const exactBase = JSON.stringify(validManifest());
  const exact = exactBase + ' '.repeat(16_384 - Buffer.byteLength(exactBase, 'utf8'));
  assert.equal(Buffer.byteLength(exact, 'utf8'), 16_384);
  assert.equal(parsePackAppManifest(Buffer.from(exact, 'utf8'), opts).id, 'prose-polisher');

  // Invalid UTF-8 bytes and lone UTF-16 surrogate
  assert.throws(
    () => parsePackAppManifest(Buffer.from([0x7b, 0xff, 0xfe, 0x7d]), opts),
    (err) => err instanceof PackAppError && err.code === 'invalid_utf8',
  );
  assert.throws(
    () => parsePackAppManifest(JSON.stringify(validManifest()).replace('Prose', 'Prose\uD800'), opts),
    (err) => err instanceof PackAppError && err.code === 'invalid_utf8',
  );

  // Malformed JSON
  assert.throws(
    () => parsePackAppManifest('{not json', opts),
    (err) => err instanceof PackAppError && err.code === 'invalid_json',
  );

  // Prototype pollution keys at top level and nested
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const topJson = `{"${key}": {"polluted": true}, ${JSON.stringify(validManifest()).slice(1)}`;
    assert.throws(
      () => parsePackAppManifest(topJson, opts),
      (err) => err instanceof PackAppError && err.code === 'forbidden_key',
      `top-level ${key}`,
    );
    const nested = JSON.stringify(validManifest()).replace(
      '"invokeRoutes":true',
      `"${key}":{"x":1},"invokeRoutes":true`,
    );
    assert.throws(
      () => parsePackAppManifest(nested, opts),
      (err) => err instanceof PackAppError && err.code === 'forbidden_key',
      `nested ${key}`,
    );
  }

  // Unknown keys at every closed object level
  assert.throws(() => parsePackAppManifest(toBytes(validManifest({ extra: 1 })), opts), /unknown key 'extra'/);
  assert.throws(
    () => parsePackAppManifest(toBytes(validManifest({
      capabilities: { invokeRoutes: true, output: ['copy'], shell: true },
    })), opts),
    /unknown key 'shell'/,
  );
  assert.throws(
    () => parsePackAppManifest(toBytes(validManifest({
      capabilities: {
        invokeRoutes: true,
        output: ['copy'],
        fileDrop: { extensions: ['.md'], mimeTypes: ['text/markdown'], savePath: '/tmp' },
      },
    })), opts),
    /unknown key 'savePath'/,
  );
  assert.throws(
    () => parsePackAppManifest(toBytes(validManifest({
      modes: [{ id: 'full', label: 'Full', description: 'All', extra: true }],
    })), opts),
    /unknown key 'extra'/,
  );
});

test('parsePackAppManifest enforces all field bounds, enums, single-pack ownership, entry path hygiene, and fileDrop subset rules', () => {
  const opts = { expectedPack: 'writing', expectedId: 'prose-polisher' };

  /** @type {Array<[string, Record<string, unknown>, RegExp]>} */
  const cases = [
    ['wrong schemaVersion', validManifest({ schemaVersion: 2 }), /schemaVersion/],
    ['string schemaVersion', validManifest({ schemaVersion: '1' }), /schemaVersion/],
    ['id mismatch', validManifest({ id: 'other-app' }), /does not match expected app id/],
    ['invalid id format', validManifest({ id: 'Prose_Polisher' }), /slug pattern/],
    ['multi-pack string', validManifest({ pack: 'clearline & strata' }), /single valid pack name/],
    ['pack mismatch', validManifest({ pack: 'design' }), /does not match owning pack/],
    ['multiline name', validManifest({ name: 'Prose\nPolisher' }), /control characters/],
    ['blank name', validManifest({ name: '   ' }), /blank/],
    ['name > 80', validManifest({ name: 'a'.repeat(81) }), /between 1 and 80/],
    ['category > 40', validManifest({ category: 'a'.repeat(41) }), /between 1 and 40/],
    ['unknown icon', validManifest({ icon: 'rocket' }), /allowed icon enum/],
    ['description with tab', validManifest({ description: 'a\tb' }), /control characters/],
    ['description > 280', validManifest({ description: 'a'.repeat(281) }), /between 1 and 280/],
    ['duplicate keywords', validManifest({ keywords: ['md', 'md'] }), /duplicate 'md'/],
    ['> 20 keywords', validManifest({ keywords: Array.from({ length: 21 }, (_, i) => `kw-${i}`) }), /0\.\.20/],
    ['keyword > 40', validManifest({ keywords: ['k'.repeat(41)] }), /between 1 and 40/],
    ['accepts > 160', validManifest({ accepts: 'a'.repeat(161) }), /between 1 and 160/],
    ['entry leading slash', validManifest({ entry: '/index.html' }), /relative path/],
    ['entry backslash', validManifest({ entry: 'ui\\index.html' }), /forbidden characters/],
    ['entry traversal', validManifest({ entry: '../index.html' }), /unsafe or hidden/],
    ['entry dot segment', validManifest({ entry: './index.html' }), /unsafe or hidden/],
    ['entry hidden segment', validManifest({ entry: '.hidden/index.html' }), /unsafe or hidden/],
    ['entry percent', validManifest({ entry: 'index%20.html' }), /forbidden characters/],
    ['entry query', validManifest({ entry: 'index.html?x=1' }), /forbidden characters/],
    ['entry hash', validManifest({ entry: 'index.html#top' }), /forbidden characters/],
    ['entry non-html', validManifest({ entry: 'index.js' }), /end with '\.html'/],
    ['empty routes', validManifest({ routes: [] }), /1\.\.8/],
    ['> 8 routes', validManifest({
      routes: Array.from({ length: 9 }, (_, i) => ({ kind: 'skill', name: `dude-pack-writing-s${i}` })),
    }), /1\.\.8/],
    ['duplicate routes', validManifest({
      routes: [
        { kind: 'skill', name: 'dude-pack-writing-style' },
        { kind: 'skill', name: 'dude-pack-writing-style' },
      ],
    }), /duplicate route/],
    ['foreign pack route', validManifest({
      routes: [{ kind: 'skill', name: 'dude-pack-strata-visual' }],
    }), /does not belong to owning pack/],
    ['unknown output', validManifest({
      capabilities: { invokeRoutes: true, output: ['copy', 'write-disk'] },
    }), /unsupported output/],
    ['duplicate output', validManifest({
      capabilities: { invokeRoutes: true, output: ['copy', 'copy'] },
    }), /duplicate 'copy'/],
    ['fileDrop .docx', validManifest({
      capabilities: {
        invokeRoutes: true,
        output: ['copy'],
        fileDrop: { extensions: ['.md', '.docx'], mimeTypes: ['text/markdown'] },
      },
    }), /unsupported extension '\.docx'/],
    ['fileDrop MIME outside declared extension', validManifest({
      capabilities: {
        invokeRoutes: true,
        output: ['copy'],
        fileDrop: { extensions: ['.txt'], mimeTypes: ['text/markdown'] },
      },
    }), /disallowed media type 'text\/markdown'/],
    ['fileDrop maxBytes > 256 KiB', validManifest({
      capabilities: {
        invokeRoutes: true,
        output: ['copy'],
        fileDrop: { extensions: ['.txt'], mimeTypes: ['text/plain'], maxBytes: 262_145 },
      },
    }), /maxBytes/],
    ['fileDrop maxFiles > 4', validManifest({
      capabilities: {
        invokeRoutes: true,
        output: ['copy'],
        fileDrop: { extensions: ['.txt'], mimeTypes: ['text/plain'], maxFiles: 5 },
      },
    }), /maxFiles/],
    ['empty modes array', validManifest({ modes: [] }), /1\.\.8/],
    ['duplicate mode id', validManifest({
      modes: [
        { id: 'full', label: 'A', description: 'Desc A' },
        { id: 'full', label: 'B', description: 'Desc B' },
      ],
    }), /duplicate mode id/],
    ['mode label > 60', validManifest({
      modes: [{ id: 'full', label: 'a'.repeat(61), description: 'Desc' }],
    }), /between 1 and 60/],
    ['mode description > 200', validManifest({
      modes: [{ id: 'full', label: 'Full', description: 'a'.repeat(201) }],
    }), /between 1 and 200/],
  ];

  for (const [label, candidate, pattern] of cases) {
    assert.throws(
      () => parsePackAppManifest(toBytes(candidate), opts),
      pattern,
      `case: ${label}`,
    );
  }
});

test('validatePackAppDirectory validates files, computes deterministic SHA-256 revision, and detects content changes', () => {
  const { parent, dirName, appDir } = makeAppDir({
    extraFiles: {
      'assets/app.mjs': 'export const ok = true;\n',
      'assets/style.css': 'body { margin: 0; }\n',
    },
  });
  try {
    const first = validatePackAppDirectory(appDir, 'writing', dirName);
    const second = validatePackAppDirectory(appDir, 'writing', dirName);

    assert.equal(first.manifest.id, 'prose-polisher');
    assert.match(first.revision, /^sha256:[a-f0-9]{64}$/);
    assert.equal(first.revision, second.revision, 'identical tree produces identical revision');
    assert.deepEqual(first.files, ['app.json', 'assets/app.mjs', 'assets/style.css', 'index.html']);
    assert.ok(first.totalBytes > 0);
    assert.equal(Object.isFrozen(first), true);
    assert.equal(Object.isFrozen(first.files), true);

    // Changing one byte in any static asset changes the deterministic revision.
    fs.writeFileSync(path.join(appDir, 'assets', 'app.mjs'), 'export const ok = false;\n');
    const updated = validatePackAppDirectory(appDir, 'writing', dirName);
    assert.notEqual(updated.revision, first.revision);
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});

test('validatePackAppDirectory refuses symlinks, hidden entries, disallowed extensions, missing entry, and depth/count/size limits', () => {
  // Symlink file inside app dir
  {
    const { parent, dirName, appDir } = makeAppDir();
    try {
      const outside = path.join(parent, 'outside.js');
      fs.writeFileSync(outside, 'console.log(1);\n');
      fs.symlinkSync(outside, path.join(appDir, 'evil.js'));
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'symlink_rejected',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // Symlinked app root itself
  {
    const { parent, dirName, appDir } = makeAppDir();
    try {
      const linkRoot = path.join(parent, 'linked-app');
      fs.symlinkSync(appDir, linkRoot);
      assert.throws(
        () => validatePackAppDirectory(linkRoot, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'symlink_rejected',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // Symlinked subdirectory and dangling symlink inside app dir
  {
    const { parent, dirName, appDir } = makeAppDir();
    try {
      const outsideDir = path.join(parent, 'outside-dir');
      fs.mkdirSync(outsideDir);
      fs.symlinkSync(outsideDir, path.join(appDir, 'assets'));
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'symlink_rejected',
      );
      fs.unlinkSync(path.join(appDir, 'assets'));
      fs.symlinkSync(path.join(parent, 'does-not-exist.js'), path.join(appDir, 'dangling.js'));
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'symlink_rejected',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // Missing app.json and missing app directory
  {
    const { parent, dirName, appDir } = makeAppDir();
    try {
      fs.unlinkSync(path.join(appDir, 'app.json'));
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'missing_manifest',
      );
      assert.throws(
        () => validatePackAppDirectory(path.join(parent, 'absent-app'), 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'app_dir_missing',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // Hidden dot-prefixed file
  {
    const { parent, dirName, appDir } = makeAppDir({ extraFiles: { '.DS_Store': 'x' } });
    try {
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'hidden_entry_rejected',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // Unallowlisted extension
  {
    const { parent, dirName, appDir } = makeAppDir({ extraFiles: { 'run.sh': '#!/bin/sh\n' } });
    try {
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'disallowed_asset_type',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // Missing declared entry HTML
  {
    const { parent, dirName, appDir } = makeAppDir({
      manifest: validManifest({ entry: 'missing.html' }),
    });
    try {
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'missing_entry',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // Depth boundary: 8 passes, 9 fails
  {
    const { parent, dirName, appDir } = makeAppDir({
      extraFiles: { 'd1/d2/d3/d4/d5/d6/d7/ok.js': 'export {};\n' },
    });
    try {
      assert.ok(validatePackAppDirectory(appDir, 'writing', dirName).files.includes('d1/d2/d3/d4/d5/d6/d7/ok.js'));
      const deepFile = path.join(appDir, 'd1/d2/d3/d4/d5/d6/d7/d8/too-deep.js');
      fs.mkdirSync(path.dirname(deepFile), { recursive: true });
      fs.writeFileSync(deepFile, 'export {};\n');
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'app_depth_exceeded',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // File count boundary: 128 passes, 129 fails
  {
    const extraFiles = {};
    for (let i = 0; i < 126; i += 1) {
      extraFiles[`f${i}.txt`] = 'x';
    }
    const { parent, dirName, appDir } = makeAppDir({ extraFiles });
    try {
      assert.equal(validatePackAppDirectory(appDir, 'writing', dirName).files.length, 128);
      fs.writeFileSync(path.join(appDir, 'f126.txt'), 'x');
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'app_file_count_exceeded',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // Single asset > 4 MiB fails
  {
    const { parent, dirName, appDir } = makeAppDir();
    try {
      fs.writeFileSync(path.join(appDir, 'big.txt'), Buffer.alloc(PACK_APP_LIMITS.maxAssetBytes + 1, 0x61));
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'asset_too_large',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // Total app size > 16 MiB fails (5 files x 4 MiB = 20 MiB > 16 MiB)
  {
    const { parent, dirName, appDir } = makeAppDir();
    try {
      const chunk = Buffer.alloc(PACK_APP_LIMITS.maxAssetBytes, 0x61);
      for (let i = 0; i < 5; i += 1) {
        fs.writeFileSync(path.join(appDir, `chunk-${i}.txt`), chunk);
      }
      assert.throws(
        () => validatePackAppDirectory(appDir, 'writing', dirName),
        (err) => err instanceof PackAppError && err.code === 'app_too_large',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }

  // Namespace mismatch in expectedDirName
  {
    const { parent, appDir } = makeAppDir();
    try {
      assert.throws(
        () => validatePackAppDirectory(appDir, 'design', 'dude-pack-writing-prose-polisher'),
        (err) => err instanceof PackAppError && err.code === 'invalid_dir_name',
      );
    } finally {
      fs.rmSync(parent, { recursive: true, force: true });
    }
  }
});

test('validateDroppedFiles returns frozen read-only copies with exact hashes and allows empty arrays without capability', () => {
  assert.deepEqual(validateDroppedFiles([], undefined), []);
  assert.deepEqual(validateDroppedFiles(undefined, undefined), []);

  const cap = {
    extensions: ['.md', '.txt'],
    mimeTypes: ['text/markdown', 'text/plain'],
    maxBytes: 262_144,
    maxFiles: 2,
  };
  const body = '# Release Notes\r\n\tTighten prose — café 🚀\n';
  const expectedSha = crypto.createHash('sha256').update(body, 'utf8').digest('hex');

  const rawBuf = Buffer.from('hello', 'utf8');
  const copies = validateDroppedFiles(
    [
      { name: 'release-notes.md', mimeType: 'text/markdown; charset=utf-8', content: body },
      { name: 'README.TXT', mimeType: 'TEXT/PLAIN', content: rawBuf },
    ],
    cap,
  );
  // Mutating the caller buffer after validation cannot mutate the returned copy.
  rawBuf.fill(0x58);

  assert.equal(copies.length, 2);
  assert.equal(Object.isFrozen(copies), true);
  assert.equal(Object.isFrozen(copies[0]), true);
  assert.deepEqual(copies[0], {
    name: 'release-notes.md',
    extension: '.md',
    mimeType: 'text/markdown',
    byteLength: Buffer.byteLength(body, 'utf8'),
    sha256: expectedSha,
    content: body,
  });
  assert.deepEqual(copies[1], {
    name: 'README.TXT',
    extension: '.txt',
    mimeType: 'text/plain',
    byteLength: 5,
    sha256: crypto.createHash('sha256').update('hello', 'utf8').digest('hex'),
    content: 'hello',
  });
});

test('validateDroppedFiles enforces every security error code and hard non-overridable limits', () => {
  const cap = {
    extensions: ['.md', '.txt'],
    mimeTypes: ['text/markdown', 'text/plain'],
    maxBytes: 1024,
    maxFiles: 2,
  };
  const goodFile = { name: 'draft.md', mimeType: 'text/markdown', content: '# Draft\n' };

  /**
   * @param {() => unknown} fn
   * @param {string} code
   * @param {string} label
   */
  const expectCode = (fn, code, label) => {
    assert.throws(
      fn,
      (err) => err instanceof PackAppError && err.code === code,
      `${label}: expected error code '${code}'`,
    );
  };

  // file_drop_disabled
  expectCode(() => validateDroppedFiles([goodFile], undefined), 'file_drop_disabled', 'disabled capability');

  // external_path_rejected (all 6 forbidden path keys + disguised path basenames)
  for (const pathKey of ['path', 'filePath', 'fullPath', 'savePath', 'targetPath', 'webkitRelativePath']) {
    expectCode(
      () => validateDroppedFiles([{ ...goodFile, [pathKey]: '' }], cap),
      'external_path_rejected',
      `forbidden key ${pathKey}`,
    );
  }
  for (const badName of ['../draft.md', 'sub/draft.md', 'sub\\draft.md', 'C:draft.md', 'C:\\draft.md', 'a..b.md']) {
    expectCode(
      () => validateDroppedFiles([{ ...goodFile, name: badName }], cap),
      'external_path_rejected',
      `disguised path name ${badName}`,
    );
  }

  // invalid_input (non-array, hidden name, control char name, >128 char name, extra key)
  expectCode(() => validateDroppedFiles('not-array', cap), 'invalid_input', 'non-array files');
  expectCode(() => validateDroppedFiles([{ ...goodFile, name: '.hidden.md' }], cap), 'invalid_input', 'hidden basename');
  expectCode(() => validateDroppedFiles([{ ...goodFile, name: 'bad\0.md' }], cap), 'invalid_input', 'NUL in basename');
  expectCode(() => validateDroppedFiles([{ ...goodFile, name: `${'a'.repeat(126)}.md` }], cap), 'invalid_input', 'name > 128');
  expectCode(() => validateDroppedFiles([{ ...goodFile, extra: 1 }], cap), 'invalid_input', 'unexpected field');

  // too_many_files (declared limit, omitted default of 1, and hard cap of 4)
  expectCode(() => validateDroppedFiles([goodFile, goodFile, goodFile], cap), 'too_many_files', 'exceeds declared maxFiles');
  expectCode(
    () => validateDroppedFiles([goodFile, goodFile], { extensions: ['.md'], mimeTypes: ['text/markdown'] }),
    'too_many_files',
    'omitted maxFiles defaults to 1',
  );
  expectCode(
    () => validateDroppedFiles(
      [goodFile, goodFile, goodFile, goodFile, goodFile],
      { extensions: ['.md'], mimeTypes: ['text/markdown'], maxFiles: 99 },
    ),
    'too_many_files',
    'hard ceiling maxDropFiles=4 cannot be overridden',
  );

  // unsupported_file_type (.docx, undeclared .json, MIME mismatch, non-utf8 charset)
  expectCode(
    () => validateDroppedFiles([{ name: 'doc.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', content: 'x' }], cap),
    'unsupported_file_type',
    '.docx rejected',
  );
  expectCode(
    () => validateDroppedFiles([{ name: 'data.json', mimeType: 'application/json', content: '{}' }], cap),
    'unsupported_file_type',
    'undeclared allowlisted extension rejected',
  );
  expectCode(
    () => validateDroppedFiles([{ name: 'draft.txt', mimeType: 'text/markdown', content: 'hi' }], cap),
    'unsupported_file_type',
    'MIME mismatch for .txt rejected',
  );
  expectCode(
    () => validateDroppedFiles([{ name: 'draft.md', mimeType: 'text/markdown; charset=utf-16', content: 'hi' }], cap),
    'unsupported_file_type',
    'non-utf8 charset rejected',
  );
  expectCode(
    () => validateDroppedFiles(
      [{ name: 'draft.md', mimeType: 'text/markdown', content: 'hi' }],
      { extensions: ['.md'], mimeTypes: ['text/plain'] },
    ),
    'unsupported_file_type',
    'narrower declared mimeTypes enforced over global allowlist',
  );

  // invalid_utf8 (bad byte sequence + lone surrogate)
  expectCode(
    () => validateDroppedFiles([{ ...goodFile, content: Buffer.from([0xff, 0xfe, 0x80]) }], cap),
    'invalid_utf8',
    'invalid UTF-8 bytes',
  );
  expectCode(
    () => validateDroppedFiles([{ ...goodFile, content: 'bad\uD800text' }], cap),
    'invalid_utf8',
    'lone UTF-16 surrogate',
  );

  // binary_content_rejected (NUL byte, ZIP/DOCX control header, ESC byte)
  expectCode(
    () => validateDroppedFiles([{ ...goodFile, content: 'text\x00more' }], cap),
    'binary_content_rejected',
    'NUL byte in text',
  );
  expectCode(
    () => validateDroppedFiles([{ ...goodFile, content: Buffer.from('PK\x03\x04fake-docx') }], cap),
    'binary_content_rejected',
    'ZIP control header disguised as .md',
  );
  expectCode(
    () => validateDroppedFiles([{ ...goodFile, content: '\x1b[31mred' }], cap),
    'binary_content_rejected',
    'ANSI escape control byte',
  );

  // file_too_large (per-file cap, combined cap, and hard 256 KiB cap)
  expectCode(
    () => validateDroppedFiles([{ ...goodFile, content: 'a'.repeat(1025) }], cap),
    'file_too_large',
    'exceeds declared maxBytes',
  );
  expectCode(
    () => validateDroppedFiles([
      { ...goodFile, content: 'a'.repeat(600) },
      { ...goodFile, name: 'second.md', content: 'b'.repeat(500) },
    ], cap),
    'file_too_large',
    'combined size exceeds declared maxBytes',
  );
  expectCode(
    () => validateDroppedFiles(
      [{ ...goodFile, content: 'a'.repeat(PACK_APP_LIMITS.maxDropFileBytes + 1) }],
      { extensions: ['.md'], mimeTypes: ['text/markdown'], maxBytes: 1_000_000 },
    ),
    'file_too_large',
    'hard ceiling 256 KiB cannot be overridden',
  );
});
