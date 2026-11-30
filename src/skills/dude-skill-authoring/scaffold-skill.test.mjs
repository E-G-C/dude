// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { scaffoldSkill, parseArgs } from './scaffold-skill.mjs';
import { listProvide } from '../dude-engine/lib/pack-manifest.mjs';
import { DEFAULT_PACKS_PATH } from '../dude-engine/lib/pack-catalog.mjs';
import { WORKSPACE_PATHS } from '../dude-engine/lib/workspace-paths.mjs';

const MANIFEST = WORKSPACE_PATHS.BUNDLE_MANIFEST;
/** A nested catalog selected through `packs_path`. */
const CUSTOM_CATALOG = 'resources/capabilities';
/** The former catalog location: a deliberate decoy that is never searched. */
const LEGACY_CATALOG = 'library/packs';
const CATALOGS = [DEFAULT_PACKS_PATH, CUSTOM_CATALOG, LEGACY_CATALOG];

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dude-scaffold-skill-'));
}

/** @param {string} root @param {string} relPath @returns {string} */
function abs(root, relPath) {
  return path.join(root, ...relPath.split('/'));
}

/** @param {string} root @param {string} relPath @param {string} content */
function writeFile(root, relPath, content) {
  const target = abs(root, relPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

/**
 * Write a bundle manifest with the usual source pins plus `fields`.
 * @param {string} root
 * @param {Record<string, unknown>} [fields]
 */
function writeManifest(root, fields = {}) {
  const data = { source_repo: 'https://github.com/E-G-C/dude', source_ref: 'main', installed_ref: 'main', ...fields };
  writeFile(root, MANIFEST, `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\`\n`);
}

/**
 * Seed a pack in `catalog` (default `packs`). With `existing`, the pack already
 * declares and holds the skill `dude-pack-<pack>-<existing>`, so a decoy seeded
 * with another suffix is recognizable if it leaks.
 * @param {string} root
 * @param {string} pack
 * @param {{ catalog?: string, existing?: string }} [options]
 */
function seedPack(root, pack, options = {}) {
  const { catalog = DEFAULT_PACKS_PATH, existing } = options;
  const dir = path.join(abs(root, catalog), pack);
  fs.mkdirSync(dir, { recursive: true });
  const provides = existing ? `  skills:\n    - dude-pack-${pack}-${existing}\n` : '  agents: []\n';
  fs.writeFileSync(
    path.join(dir, 'pack.md'),
    `---\nname: ${pack}\ndescription: "x"\nprovides:\n${provides}---\n\n# ${pack}\n`
  );
  if (existing) writeFile(dir, `skills/dude-pack-${pack}-${existing}/SKILL.md`, `---\nname: dude-pack-${pack}-${existing}\n---\n`);
  return dir;
}

/** Seed installed pack projections and a local skill, which pack scaffolds never write. @param {string} root */
function seedInstalled(root) {
  writeFile(root, '.github/skills/dude-pack-hugo-notes/SKILL.md', '---\nname: dude-pack-hugo-notes\n---\n');
  writeFile(root, '.github/skills/dude-local-helper/SKILL.md', '---\nname: dude-local-helper\n---\n');
  writeFile(root, '.github/agents/dude-pack-hugo-writer.agent.md', '---\nname: Installed hugo agent\n---\n');
}

/**
 * Every entry below `root`, keyed by its `/`-separated relative path: a
 * directory as `<dir>`, a link as its target, and a file as its content.
 * @param {string} root
 * @returns {Map<string, string>}
 */
function snapshot(root) {
  const entries = new Map();
  for (const relative of fs.readdirSync(root, { recursive: true }).map(String).sort()) {
    const entry = path.join(root, relative);
    const stat = fs.lstatSync(entry);
    const value = stat.isDirectory()
      ? '<dir>'
      : stat.isSymbolicLink() ? `<link ${fs.readlinkSync(entry)}>` : fs.readFileSync(entry, 'utf8');
    entries.set(relative.split(path.sep).join('/'), value);
  }
  return entries;
}

/** @param {Map<string, string>} before @param {Map<string, string>} after @returns {string[]} added, removed, or changed entries */
function changedEntries(before, after) {
  return [...new Set([...before.keys(), ...after.keys()])].filter((key) => before.get(key) !== after.get(key)).sort();
}

/** Synchronous `fs` methods whose first argument is the path they read or write. */
const FS_PATH_METHODS = /** @type {const} */ (['existsSync', 'statSync', 'lstatSync', 'readFileSync', 'writeFileSync', 'mkdirSync', 'readdirSync']);

/**
 * Run `action` while recording each path it passes to a synchronous `fs`
 * method. The calls go through unchanged.
 * @template T
 * @param {import('node:test').TestContext} t
 * @param {() => T} action
 * @returns {{ value: T, touched: string[] }} the action's result and the absolute paths it touched
 */
function recordPaths(t, action) {
  const spies = FS_PATH_METHODS.map((name) => t.mock.method(fs, name));
  let value;
  try {
    value = action();
  } finally {
    for (const spy of spies) spy.mock.restore();
  }
  const touched = spies.flatMap((spy) => spy.mock.calls.map((call) => path.resolve(String(call.arguments[0]))));
  return { value: /** @type {T} */ (value), touched };
}

/** @param {string[]} touched @param {string} root @param {string[]} folders root-relative @returns {string[]} the touched paths at or below `folders` */
function touchedWithin(touched, root, folders) {
  const bases = folders.map((folder) => abs(root, folder));
  return touched.filter((touchedPath) => bases.some((base) => touchedPath === base || touchedPath.startsWith(`${base}${path.sep}`)));
}

test('parseArgs reads slug + flags', () => {
  const a = parseArgs(['thing', '--pack', 'hugo', '--desc', 'd', '--force']);
  assert.equal(a.slug, 'thing');
  assert.equal(a.pack, 'hugo');
  assert.equal(a.desc, 'd');
  assert.equal(a.force, true);
});

test('local skill name matches its directory (the lint rule) with LF endings', () => {
  const root = tmpRoot();
  try {
    const { path: p, packUpdated } = scaffoldSkill({ slug: 'time-parsing', root });
    assert.equal(packUpdated, false);
    assert.ok(p.endsWith('.github/skills/dude-local-time-parsing/SKILL.md'));
    const body = fs.readFileSync(p, 'utf8');
    assert.ok(/^name: dude-local-time-parsing$/m.test(body), 'name matches dir');
    assert.ok(!body.includes('\r'));
    assert.ok(body.endsWith('\n'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('pack skill lands under the pack, name matches dir, provides.skills updated', () => {
  const root = tmpRoot();
  try {
    seedPack(root, 'hugo');
    const { path: p, packUpdated } = scaffoldSkill({ slug: 'linting', pack: 'hugo', root });
    assert.equal(packUpdated, true);
    assert.equal(p, abs(root, `${DEFAULT_PACKS_PATH}/hugo/skills/dude-pack-hugo-linting/SKILL.md`));
    assert.ok(/^name: dude-pack-hugo-linting$/m.test(fs.readFileSync(p, 'utf8')));
    const pack = fs.readFileSync(abs(root, `${DEFAULT_PACKS_PATH}/hugo/pack.md`), 'utf8');
    assert.deepEqual(listProvide(pack, 'skills'), ['dude-pack-hugo-linting']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('refuses existing without --force and a missing pack', () => {
  const root = tmpRoot();
  try {
    scaffoldSkill({ slug: 'alpha', root });
    assert.throws(() => scaffoldSkill({ slug: 'alpha', root }), /destination exists/);
    seedPack(root, 'hugo');
    assert.throws(
      () => scaffoldSkill({ slug: 'beta', pack: 'ghost', root }),
      { message: `pack not found: ${DEFAULT_PACKS_PATH}/ghost/pack.md` },
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('scaffolds beside retired-root content without changing it', () => {
  const root = tmpRoot();
  try {
    const retiredFiles = [
      ['brief/notes.md', '# Notes\n'],
      ['.dude/brief/archive.md', '# Archive\n'],
      ['specs/example/spec.md', '# Example\n'],
      ['.github/dudestuff/context.md', '# Context\n'],
    ];
    for (const [relative, content] of retiredFiles) {
      const retiredPath = path.join(root, relative);
      fs.mkdirSync(path.dirname(retiredPath), { recursive: true });
      fs.writeFileSync(retiredPath, content);
    }

    const result = scaffoldSkill({ slug: 'current-write', root });

    assert.equal(fs.existsSync(result.path), true);
    for (const [relative, content] of retiredFiles) {
      assert.equal(fs.readFileSync(path.join(root, relative), 'utf8'), content);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('scaffolds the intended skill with canonical ideas present', () => {
  const root = tmpRoot();
  try {
    const ideaPath = path.join(root, '.dude/ideas/001-skill-authoring.md');
    fs.mkdirSync(path.dirname(ideaPath), { recursive: true });
    fs.writeFileSync(ideaPath, '# Canonical idea\n');

    const result = scaffoldSkill({ slug: 'canonical-idea', root });

    assert.equal(result.path, path.join(root, '.github/skills/dude-local-canonical-idea/SKILL.md'));
    assert.equal(fs.existsSync(result.path), true);
    assert.equal(fs.readFileSync(ideaPath, 'utf8'), '# Canonical idea\n');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a pack skill is written only into the selected catalog: the new skill and its pack.md declaration', (t) => {
  const cases = [
    { name: 'no manifest', manifest: undefined, catalog: DEFAULT_PACKS_PATH },
    { name: 'manifest without packs_path', manifest: {}, catalog: DEFAULT_PACKS_PATH },
    { name: 'nested packs_path', manifest: { packs_path: CUSTOM_CATALOG }, catalog: CUSTOM_CATALOG },
  ];
  for (const { name, manifest, catalog } of cases) {
    const root = tmpRoot();
    try {
      if (manifest) writeManifest(root, manifest);
      seedPack(root, 'hugo', { catalog, existing: 'existing' });
      // Every other catalog holds a same-named decoy pack with a different declaration.
      const decoys = CATALOGS.filter((folder) => folder !== catalog);
      for (const decoy of decoys) seedPack(root, 'hugo', { catalog: decoy, existing: 'decoy' });
      seedInstalled(root);
      const before = snapshot(root);

      const { value: result, touched } = recordPaths(t, () => scaffoldSkill({ slug: 'linting', pack: 'hugo', root }));

      const skillDir = `${catalog}/hugo/skills/dude-pack-hugo-linting`;
      const declaration = `${catalog}/hugo/pack.md`;
      assert.deepEqual(result, { path: abs(root, `${skillDir}/SKILL.md`), packUpdated: true }, name);
      assert.deepEqual(
        changedEntries(before, snapshot(root)),
        [declaration, skillDir, `${skillDir}/SKILL.md`].sort(),
        `${name}: only the new skill and its pack.md change; decoys, local skills, and installed projections do not`,
      );
      assert.deepEqual(
        listProvide(fs.readFileSync(abs(root, declaration), 'utf8'), 'skills'),
        ['dude-pack-hugo-existing', 'dude-pack-hugo-linting'],
        name,
      );
      assert.match(fs.readFileSync(result.path, 'utf8'), /^name: dude-pack-hugo-linting$/m, name);
      assert.deepEqual(touchedWithin(touched, root, decoys), [], `${name}: no decoy catalog is read or written`);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('an invalid or unreadable packs_path stops a pack skill before any catalog access or write', (t) => {
  const traversal = "must not contain a parent-traversal ('..') component";
  const absolute = 'must be relative to the repository root, not an absolute or drive-qualified path';
  /** @type {Array<[unknown, string]>} */
  const invalid = [
    [7, 'must be a string'],
    [null, 'must be a string'],
    ['', 'must not be empty'],
    ['   ', 'must not be empty'],
    ['/srv/packs', absolute],
    ['C:\\packs', absolute],
    ['https://example.com/packs', 'must name a folder in the repository, not a URL or remote address'],
    ['../packs', traversal],
    [`${DEFAULT_PACKS_PATH}/../${LEGACY_CATALOG}`, traversal],
    ['./', "must name a folder below the repository root, without empty or '.' components"],
  ];
  /** @type {Array<{ name: string, write: (root: string) => void, message: string }>} */
  const cases = invalid.map(([value, rule]) => ({
    name: JSON.stringify(value),
    write: (root) => writeManifest(root, { packs_path: value }),
    message: `${MANIFEST}: packs_path ${rule}`,
  }));
  cases.push({
    name: 'malformed manifest JSON',
    write: (root) => writeFile(root, MANIFEST, '# Bundle Manifest\n\n```json\n{"packs_path": "packs",}\n```\n'),
    message: `${MANIFEST} JSON is malformed, so packs_path cannot be read`,
  });

  const root = tmpRoot();
  try {
    // Every catalog holds the requested pack, so falling back to any of them would succeed.
    for (const catalog of CATALOGS) seedPack(root, 'hugo', { catalog, existing: 'existing' });
    seedInstalled(root);
    for (const { name, write, message } of cases) {
      write(root);
      const before = snapshot(root);
      const { touched } = recordPaths(t, () => assert.throws(
        () => scaffoldSkill({ slug: 'linting', pack: 'hugo', root }),
        { message },
        name,
      ));
      assert.deepEqual(changedEntries(before, snapshot(root)), [], `${name}: nothing is written`);
      assert.deepEqual(touchedWithin(touched, root, CATALOGS), [], `${name}: no catalog is read`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a missing selected catalog stops a pack skill without searching another folder or creating one', (t) => {
  const cases = [
    { name: 'missing nested catalog', manifest: { packs_path: CUSTOM_CATALOG }, catalog: CUSTOM_CATALOG, prepare: () => {} },
    {
      name: 'nested catalog path is a file',
      manifest: { packs_path: CUSTOM_CATALOG },
      catalog: CUSTOM_CATALOG,
      prepare: (/** @type {string} */ root) => writeFile(root, CUSTOM_CATALOG, 'not a folder\n'),
    },
    // Only the former location holds packs: it is not a fallback for the default.
    { name: 'missing default catalog', manifest: undefined, catalog: DEFAULT_PACKS_PATH, prepare: () => {} },
  ];
  for (const { name, manifest, catalog, prepare } of cases) {
    const root = tmpRoot();
    try {
      if (manifest) writeManifest(root, manifest);
      const others = CATALOGS.filter((folder) => folder !== catalog);
      for (const other of others) seedPack(root, 'hugo', { catalog: other, existing: 'decoy' });
      seedInstalled(root);
      prepare(root);
      const before = snapshot(root);

      const { touched } = recordPaths(t, () => assert.throws(
        () => scaffoldSkill({ slug: 'linting', pack: 'hugo', root }),
        { message: `no pack catalog found at ${catalog} (selected by packs_path in ${MANIFEST}; packs when absent)` },
        name,
      ));
      assert.deepEqual(changedEntries(before, snapshot(root)), [], `${name}: nothing is written or created`);
      assert.deepEqual(touchedWithin(touched, root, others), [], `${name}: no other catalog is read`);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('a missing pack is reported apart from a missing catalog, including in an empty catalog', (t) => {
  for (const contents of ['another pack', 'no packs']) {
    const root = tmpRoot();
    try {
      writeManifest(root, { packs_path: CUSTOM_CATALOG });
      fs.mkdirSync(abs(root, CUSTOM_CATALOG), { recursive: true });
      if (contents === 'another pack') seedPack(root, 'other', { catalog: CUSTOM_CATALOG, existing: 'existing' });
      const decoys = [DEFAULT_PACKS_PATH, LEGACY_CATALOG];
      for (const decoy of decoys) seedPack(root, 'hugo', { catalog: decoy, existing: 'decoy' });
      const before = snapshot(root);

      const { touched } = recordPaths(t, () => assert.throws(
        () => scaffoldSkill({ slug: 'linting', pack: 'hugo', root }),
        { message: `pack not found: ${CUSTOM_CATALOG}/hugo/pack.md` },
        contents,
      ));
      assert.deepEqual(changedEntries(before, snapshot(root)), [], `${contents}: nothing is written`);
      assert.deepEqual(touchedWithin(touched, root, decoys), [], `${contents}: no decoy catalog is read`);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('a pack skill refuses a catalog reached through a symbolic link before writing', (t) => {
  if (process.platform === 'win32') return t.skip('symlink semantics differ on Windows');
  const root = tmpRoot();
  const outside = tmpRoot();
  try {
    writeManifest(root, { packs_path: CUSTOM_CATALOG });
    seedPack(outside, 'hugo', { catalog: 'capabilities', existing: 'existing' });
    fs.symlinkSync(outside, abs(root, 'resources'));
    const beforeRoot = snapshot(root);
    const beforeOutside = snapshot(outside);

    assert.throws(
      () => scaffoldSkill({ slug: 'linting', pack: 'hugo', root }),
      { message: `unsafe mutation target '${CUSTOM_CATALOG}' contains symbolic link 'resources'` },
    );
    assert.deepEqual(changedEntries(beforeRoot, snapshot(root)), []);
    assert.deepEqual(changedEntries(beforeOutside, snapshot(outside)), [], 'the linked pack is not written');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('local skill scaffolds neither read nor depend on the catalog setting', (t) => {
  const cases = [
    { name: 'invalid packs_path', write: (/** @type {string} */ root) => writeManifest(root, { packs_path: '../outside' }) },
    {
      name: 'malformed manifest JSON',
      write: (/** @type {string} */ root) => writeFile(root, MANIFEST, '# Bundle Manifest\n\n```json\n{"packs_path":\n```\n'),
    },
    { name: 'nested packs_path', write: (/** @type {string} */ root) => writeManifest(root, { packs_path: CUSTOM_CATALOG }) },
  ];
  for (const { name, write } of cases) {
    const root = tmpRoot();
    try {
      write(root);
      for (const catalog of CATALOGS) seedPack(root, 'hugo', { catalog, existing: 'existing' });
      seedInstalled(root);
      const before = snapshot(root);

      const { value: result, touched } = recordPaths(t, () => scaffoldSkill({ slug: 'reviewer', root }));

      const localDir = '.github/skills/dude-local-reviewer';
      assert.deepEqual(result, { path: abs(root, `${localDir}/SKILL.md`), packUpdated: false }, name);
      assert.deepEqual(
        changedEntries(before, snapshot(root)),
        [localDir, `${localDir}/SKILL.md`],
        `${name}: only the local skill is written`,
      );
      assert.deepEqual(
        touchedWithin(touched, root, ['.dude', ...CATALOGS]),
        [],
        `${name}: neither the manifest nor a catalog is read`,
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});
