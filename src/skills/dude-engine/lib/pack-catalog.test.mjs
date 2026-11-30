// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  DEFAULT_PACKS_PATH,
  PACKS_PATH_FIELD,
  manifestPacksPath,
  manifestPacksPathProblem,
  normalizePacksPath,
  readProjectPacksPath,
  resolvePackCatalog,
} from './pack-catalog.mjs';
import { WORKSPACE_PATHS, resolveWorkspacePath } from './workspace-paths.mjs';

/** Valid catalog paths and the normalized folder each selects. */
const VALID_PATHS = [
  ['packs', 'packs'],
  ['resources/capabilities', 'resources/capabilities'],
  ['./resources/capabilities/', 'resources/capabilities'],
  ['resources\\capabilities', 'resources/capabilities'],
  ['a/b/c/d', 'a/b/c/d'],
  ['..packs', '..packs'],
  ['team packs/v2.0', 'team packs/v2.0'],
];

/** Invalid values, grouped by the rule each must report. */
const INVALID_PATHS = [
  ['must be a string', [1, 0, true, false, null, [], ['packs'], {}, { path: 'packs' }]],
  ['must not be empty', ['', ' ', '\t\r\n']],
  ['must be relative to the repository root, not an absolute or drive-qualified path', [
    '/srv/packs', '/', '\\packs', 'C:\\packs', 'C:/packs', 'c:packs', 'C:', '\\\\server\\share\\packs', '//server/share',
    'resources/d:capabilities', 'resources\\D:',
  ]],
  ['must name a folder in the repository, not a URL or remote address', [
    'https://example.com/packs', 'http://user:secret-token@example.com/packs', 'file:///srv/packs',
    'git+ssh://example.com/owner/repo', 'mailto:someone', 'git@github.com:owner/repo',
  ]],
  ["must not contain a parent-traversal ('..') component", [
    '..', '../packs', 'packs/..', 'packs/../other', '..\\packs', 'a/../../b',
  ]],
  ["must name a folder below the repository root, without empty or '.' components", [
    '.', './', 'packs//nested', 'packs/./nested', '././packs',
  ]],
];

/** @param {Record<string, unknown>} data */
function manifestDocument(data, eol = '\n') {
  return ['# Bundle Manifest', '', '```json', JSON.stringify(data, null, 2), '```', ''].join(eol);
}

/** @param {string} root @param {string} relPath @param {string} content */
function write(root, relPath, content) {
  const absolute = path.join(root, ...relPath.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content);
}

/** @param {string} root @returns {string[]} every entry below `root`, sorted */
function listEntries(root) {
  return fs.readdirSync(root, { recursive: true }).map(String).sort();
}

/** @param {string} prefix */
function tempRoot(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('the default catalog folder is packs, named by the packs_path field, and is itself valid', () => {
  assert.equal(DEFAULT_PACKS_PATH, 'packs');
  assert.equal(PACKS_PATH_FIELD, 'packs_path');
  assert.equal(normalizePacksPath(DEFAULT_PACKS_PATH), DEFAULT_PACKS_PATH);
});

test('valid catalog paths normalize as workspace paths do', () => {
  for (const [value, normalized] of VALID_PATHS) {
    assert.equal(normalizePacksPath(value), normalized, value);
    assert.equal(manifestPacksPathProblem({ packs_path: value }), null, value);
    assert.equal(manifestPacksPath({ packs_path: value }), normalized, value);
  }
});

test('every accepted catalog path is also accepted by the shared workspace resolver', () => {
  // Lexical only: resolveWorkspacePath never touches this root.
  const root = path.join(os.tmpdir(), 'dude-pack-catalog-lexical-root');
  for (const [value, normalized] of VALID_PATHS) {
    assert.equal(resolveWorkspacePath(root, value), path.join(root, ...normalized.split('/')), value);
  }
});

test('invalid catalog paths are rejected with a rule naming packs_path and never echo the value', () => {
  for (const [rule, values] of INVALID_PATHS) {
    for (const value of values) {
      const label = JSON.stringify(value);
      const problem = manifestPacksPathProblem({ packs_path: value });
      assert.equal(problem, `packs_path ${rule}`, label);
      assert.throws(() => normalizePacksPath(value), { message: `packs_path ${rule}` }, label);
      assert.throws(() => manifestPacksPath({ packs_path: value }), { message: `packs_path ${rule}` }, label);
    }
  }
  const credential = manifestPacksPathProblem({ packs_path: 'https://user:secret-token@example.com/packs' });
  assert.doesNotMatch(String(credential), /secret-token|example\.com/);
});

test('a caller-supplied label names an override in its error', () => {
  assert.throws(
    () => normalizePacksPath('../outside', '--packs-path'),
    { message: "--packs-path must not contain a parent-traversal ('..') component" },
  );
  assert.equal(normalizePacksPath('./resources/capabilities/', '--packs-path'), 'resources/capabilities');
});

test('the optional-field check treats only absence as the default and leaves other fields to callers', () => {
  assert.equal(manifestPacksPathProblem({}), null);
  assert.equal(manifestPacksPathProblem({ source_repo: 'owner/repo', source_ref: 'main' }), null);
  assert.equal(manifestPacksPathProblem({ packs_path: undefined }), null);
  assert.equal(manifestPacksPath({}), DEFAULT_PACKS_PATH);
  assert.equal(manifestPacksPath({ packs_path: undefined }), DEFAULT_PACKS_PATH);
  // A present null is a configured value, not absence.
  assert.equal(manifestPacksPathProblem({ packs_path: null }), 'packs_path must be a string');
  assert.throws(() => manifestPacksPath({ packs_path: null }), { message: 'packs_path must be a string' });
  // Unsupported keys and the other fields' rules belong to each caller.
  assert.equal(manifestPacksPathProblem({ extra: true, source_repo: 7, packs_path: 'packs' }), null);
});

test('readProjectPacksPath reads the setting, defaults only when it is absent, and needs no catalog folder', () => {
  const root = tempRoot('dude-pack-catalog-read-');
  try {
    // No `.dude/` at all: the project has no setting.
    assert.equal(readProjectPacksPath(root), DEFAULT_PACKS_PATH);
    assert.deepEqual(listEntries(root), [], 'reading creates nothing');

    write(root, WORKSPACE_PATHS.BUNDLE_MANIFEST, manifestDocument({ source_repo: 'owner/repo', source_ref: 'main' }));
    assert.equal(readProjectPacksPath(root), DEFAULT_PACKS_PATH);

    for (const eol of ['\n', '\r\n']) {
      write(
        root,
        WORKSPACE_PATHS.BUNDLE_MANIFEST,
        manifestDocument({ source_repo: 'owner/repo', source_ref: 'main', packs_path: './resources/capabilities/' }, eol),
      );
      assert.equal(readProjectPacksPath(root), 'resources/capabilities', JSON.stringify(eol));
    }
    assert.equal(fs.existsSync(path.join(root, 'resources')), false, 'the configured catalog need not exist');
    assert.equal(fs.existsSync(path.join(root, 'packs')), false, 'nor is the default created');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('readProjectPacksPath reports an invalid or unreadable setting instead of selecting the default catalog', () => {
  const root = tempRoot('dude-pack-catalog-invalid-');
  try {
    // A decoy default catalog must never be selected in place of the setting.
    write(root, `${DEFAULT_PACKS_PATH}/decoy/pack.md`, '---\nname: decoy\n---\n');
    const cases = [
      [manifestDocument({ source_repo: 'x', source_ref: 'main', packs_path: '../outside' }),
        /^\.dude\/metadata\/bundle-manifest\.md: packs_path must not contain a parent-traversal/],
      [manifestDocument({ source_repo: 'x', source_ref: 'main', packs_path: '' }),
        /^\.dude\/metadata\/bundle-manifest\.md: packs_path must not be empty$/],
      [manifestDocument({ source_repo: 'x', source_ref: 'main', packs_path: null }),
        /^\.dude\/metadata\/bundle-manifest\.md: packs_path must be a string$/],
      ['# Bundle Manifest\n\n```json\n{"packs_path": "resources/capabilities",}\n```\n', /JSON is malformed, so packs_path cannot be read/],
      ['# Bundle Manifest\n\n```json\n["packs_path"]\n```\n', /JSON is malformed, so packs_path cannot be read/],
      ['# Bundle Manifest\n\nNo fenced block.\n', /has no fenced JSON block to read packs_path from/],
    ];
    for (const [content, expected] of cases) {
      write(root, WORKSPACE_PATHS.BUNDLE_MANIFEST, /** @type {string} */ (content));
      assert.throws(() => readProjectPacksPath(root), { message: expected }, String(expected));
    }

    fs.rmSync(path.join(root, ...WORKSPACE_PATHS.BUNDLE_MANIFEST.split('/')));
    fs.mkdirSync(path.join(root, ...WORKSPACE_PATHS.BUNDLE_MANIFEST.split('/')));
    assert.throws(() => readProjectPacksPath(root), /must be a regular file to read packs_path/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('readProjectPacksPath refuses a manifest reached through a symbolic link', (context) => {
  if (process.platform === 'win32') return context.skip('symlink semantics differ on Windows');
  const root = tempRoot('dude-pack-catalog-link-');
  const outside = tempRoot('dude-pack-catalog-link-outside-');
  try {
    write(outside, 'bundle-manifest.md', manifestDocument({ source_repo: 'x', source_ref: 'main', packs_path: 'outside' }));
    fs.mkdirSync(path.join(root, '.dude'));
    fs.symlinkSync(outside, path.join(root, ...WORKSPACE_PATHS.METADATA_DIR.split('/')));
    assert.throws(() => readProjectPacksPath(root), /symbolic link/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('resolvePackCatalog resolves default and nested catalogs beneath the supplied root without creating them', () => {
  const workspace = tempRoot('dude-pack-catalog-resolve-');
  const source = tempRoot('dude-pack-catalog-source-');
  try {
    assert.equal(resolvePackCatalog(workspace, DEFAULT_PACKS_PATH), path.join(workspace, 'packs'));
    assert.equal(
      resolvePackCatalog(workspace, 'resources/capabilities'),
      path.join(workspace, 'resources', 'capabilities'),
    );
    assert.equal(
      resolvePackCatalog(workspace, './resources\\capabilities/'),
      path.join(workspace, 'resources', 'capabilities'),
    );
    // An explicit source root selects beneath that root, not the workspace.
    assert.equal(
      resolvePackCatalog(source, 'resources/capabilities'),
      path.join(source, 'resources', 'capabilities'),
    );
    assert.deepEqual(listEntries(workspace), [], 'resolution creates nothing');
    assert.deepEqual(listEntries(source), [], 'resolution creates nothing');

    fs.mkdirSync(path.join(workspace, 'resources', 'capabilities', 'demo'), { recursive: true });
    assert.equal(
      resolvePackCatalog(workspace, 'resources/capabilities'),
      path.join(workspace, 'resources', 'capabilities'),
    );
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
    fs.rmSync(source, { recursive: true, force: true });
  }
});

test('resolvePackCatalog has no implicit lookup of another catalog folder', () => {
  const root = tempRoot('dude-pack-catalog-former-');
  try {
    // A deliberate negative fixture: only the former catalog location exists.
    write(root, 'library/packs/demo/pack.md', '---\nname: demo\n---\n');
    write(root, WORKSPACE_PATHS.BUNDLE_MANIFEST, manifestDocument({ source_repo: 'x', source_ref: 'main' }));
    const selected = resolvePackCatalog(root, readProjectPacksPath(root));
    assert.equal(selected, path.join(root, DEFAULT_PACKS_PATH));
    assert.equal(fs.existsSync(selected), false, 'the missing default is reported to the caller as missing');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('resolvePackCatalog validates the path before any filesystem access', () => {
  const missingRoot = path.join(os.tmpdir(), 'dude-pack-catalog-never-created', 'root');
  assert.equal(fs.existsSync(missingRoot), false);
  for (const [rule, values] of INVALID_PATHS) {
    for (const value of values) {
      assert.throws(
        () => resolvePackCatalog(missingRoot, /** @type {any} */ (value)),
        { message: `packs_path ${rule}` },
        JSON.stringify(value),
      );
    }
  }
  assert.throws(() => resolvePackCatalog(missingRoot, 'packs'), /workspace root does not exist/);
});

test('resolvePackCatalog keeps the workspace refusals for links and non-directory components', (context) => {
  if (process.platform === 'win32') return context.skip('symlink semantics differ on Windows');
  const root = tempRoot('dude-pack-catalog-unsafe-');
  const outside = tempRoot('dude-pack-catalog-unsafe-outside-');
  try {
    write(outside, 'capabilities/decoy/pack.md', '---\nname: decoy\n---\n');
    fs.symlinkSync(outside, path.join(root, 'resources'));
    assert.throws(() => resolvePackCatalog(root, 'resources/capabilities'), /contains symbolic link 'resources'/);

    fs.symlinkSync(path.join(outside, 'capabilities'), path.join(root, 'packs'));
    assert.throws(() => resolvePackCatalog(root, DEFAULT_PACKS_PATH), /contains symbolic link 'packs'/);

    write(root, 'shelf', 'a file, not a folder\n');
    assert.throws(() => resolvePackCatalog(root, 'shelf/capabilities'), /non-directory parent 'shelf'/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});
