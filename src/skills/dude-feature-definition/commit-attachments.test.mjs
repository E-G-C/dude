// @ts-check
/**
 * Command tests for src/skills/dude-feature-definition/commit-attachments.mjs:
 * atomic attachment commits to existing canonical ledgers with collision
 * suffixing, zero mutation of .dude/ideas/ or .dude/specs/, lint rollback, and
 * fail-closed refusals on unsafe/invalid inputs.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const COMMIT_ATTACHMENTS = path.join(REPO, 'src/skills/dude-feature-definition/commit-attachments.mjs');
const CONFIG = fs.readFileSync(path.join(REPO, 'src/config/agent-models.json'));

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

/** @param {Buffer | string} value */
const sha256 = (value) => createHash('sha256').update(value).digest('hex');

/** @type {string[]} */
const scratch = [];
after(() => {
  for (const directory of scratch) fs.rmSync(directory, { recursive: true, force: true });
});

function temporaryDirectory() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-commit-attachments-'));
  scratch.push(dir);
  return dir;
}

/** @param {string} root @param {string} relative @param {string | Buffer} content */
function write(root, relative, content) {
  const target = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

/** @param {string} slug @param {string} [status] @param {string} [specPath] */
function ledger(slug, status = 'draft', specPath = '') {
  return Buffer.from([
    '---',
    `title: ${slug}`,
    `slug: ${slug}`,
    `status: ${status}`,
    `spec_path: ${specPath}`,
    '---',
    '',
    '## Idea',
    '',
    'Test intent.',
    '',
    '## Open Questions',
    '',
    '- None.',
    '',
    '## Assumptions',
    '',
    '- None.',
    '',
    '## Coordinator Log',
    '',
    '- 2026-12-15 Captured.',
    '',
  ].join('\n'));
}

/** @param {Array<{number: string, slug: string, status?: string}>} records */
function workspace(records = []) {
  const root = path.join(temporaryDirectory(), 'workspace');
  write(root, '.dude/metadata/bundle-manifest.md', '# Bundle Manifest\n\n```json\n{"source_repo":"x","source_ref":"main"}\n```\n');
  write(root, '.dude/metadata/profile.md', '# Install Profile\n\n```json\n{"installed":{}}\n```\n');
  write(root, '.github/skills/dude-engine/config/agent-models.json', CONFIG);
  write(root, '.github/skills/dude-engine/SKILL.md', '---\nname: dude-engine\ndescription: "fixture"\n---\n');
  for (const { number, slug, status = 'draft' } of records) {
    const specPath = status === 'defined' ? `.dude/specs/${number}-${slug}/spec.md` : '';
    if (specPath) write(root, specPath, '# Spec\n');
    write(root, `.dude/ideas/${number}-${slug}.md`, ledger(slug, status, specPath));
  }
  return root;
}

/** @param {string} root */
function snapshot(root) {
  /** @type {string[]} */
  const entries = [];
  /** @param {string} dir @param {string} prefix */
  const visit = (dir, prefix) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const absolute = path.join(dir, name);
      const relative = prefix ? `${prefix}/${name}` : name;
      const stat = fs.lstatSync(absolute);
      if (stat.isSymbolicLink()) entries.push(`l ${relative} -> ${fs.readlinkSync(absolute)}`);
      else if (stat.isDirectory()) {
        entries.push(`d ${relative}`);
        visit(absolute, relative);
      } else {
        entries.push(`f ${relative} ${sha256(fs.readFileSync(absolute))}`);
      }
    }
  };
  visit(root, '');
  return entries;
}

/**
 * @param {Array<{name: string, kind: 'text' | 'image', mime: string, bytes: Buffer}>} items
 * @param {(manifest: {version: number, attachments: Array<Record<string, unknown>>}) => unknown} [mutate]
 */
function stageManifest(items, mutate) {
  const dir = temporaryDirectory();
  const attachments = items.map((item, index) => {
    const filePath = path.join(dir, `staged-${index}-${item.name}`);
    fs.writeFileSync(filePath, item.bytes);
    return {
      name: item.name,
      kind: item.kind,
      mime: item.mime,
      bytes: item.bytes.length,
      sha256: `sha256:${sha256(item.bytes)}`,
      path: filePath,
    };
  });
  const payload = mutate ? mutate({ version: 1, attachments }) : { version: 1, attachments };
  const manifestFile = path.join(dir, 'manifest.json');
  fs.writeFileSync(manifestFile, JSON.stringify(payload, null, 2));
  return { dir, manifestFile, attachments };
}

/** @param {string} root @param {string} idea @param {string} manifestFile */
function runCommit(root, idea, manifestFile) {
  return spawnSync(
    process.execPath,
    [COMMIT_ATTACHMENTS, '--root', root, '--idea', idea, '--attachments', manifestFile],
    { encoding: 'utf8' },
  );
}

test('commits attachments to an existing defined ledger without modifying .dude/ideas/ or .dude/specs/', () => {
  const root = workspace([
    { number: '089', slug: 'canvas-redesign', status: 'defined' },
  ]);
  const ideaPath = '.dude/ideas/089-canvas-redesign.md';
  const traceBytes = Buffer.from('FAIL: sidebar overflow at 360px\n', 'utf8');
  const manifest = stageManifest([
    { name: 'failing-trace.log', kind: 'text', mime: 'text/plain', bytes: traceBytes },
    { name: 'screen.png', kind: 'image', mime: 'image/png', bytes: VALID_PNG },
  ]);
  const before = snapshot(root);

  const result = runCommit(root, ideaPath, manifest.manifestFile);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), {
    ideaPath,
    attachments: [
      '.dude/attachments/089-canvas-redesign/failing-trace.log',
      '.dude/attachments/089-canvas-redesign/screen.png',
    ],
  });
  assert.ok(result.stdout.endsWith('\n'));

  const after = snapshot(root);
  assert.deepEqual(before.filter((entry) => !after.includes(entry)), [], 'zero existing files modified');
  assert.deepEqual(after.filter((entry) => !before.includes(entry)), [
    'd .dude/attachments',
    'd .dude/attachments/089-canvas-redesign',
    `f .dude/attachments/089-canvas-redesign/failing-trace.log ${sha256(traceBytes)}`,
    `f .dude/attachments/089-canvas-redesign/screen.png ${sha256(VALID_PNG)}`,
  ]);
});

test('appends deterministic -2/-3 suffixes on filename collisions and preserves prior attachments byte-for-byte', () => {
  const root = workspace([{ number: '042', slug: 'intake-bug' }]);
  const ideaPath = '.dude/ideas/042-intake-bug.md';
  const firstBytes = Buffer.from('first capture log\n', 'utf8');
  const secondBytes = Buffer.from('second capture log\n', 'utf8');
  const thirdBytes = Buffer.from('third capture log\n', 'utf8');
  const explicitTwoBytes = Buffer.from('explicit -2 log\n', 'utf8');

  // Pre-existing attachment on disk.
  write(root, '.dude/attachments/042-intake-bug/error.log', firstBytes);
  const firstManifest = stageManifest([
    { name: 'error.log', kind: 'text', mime: 'text/plain', bytes: secondBytes },
    { name: 'error-2.log', kind: 'text', mime: 'text/plain', bytes: explicitTwoBytes },
  ]);

  const firstRun = runCommit(root, ideaPath, firstManifest.manifestFile);
  assert.equal(firstRun.status, 0, firstRun.stderr);
  assert.deepEqual(JSON.parse(firstRun.stdout), {
    ideaPath,
    attachments: [
      '.dude/attachments/042-intake-bug/error-2.log',
      '.dude/attachments/042-intake-bug/error-2-2.log',
    ],
  });

  // Third commit with the original name gets -3.
  const secondManifest = stageManifest([
    { name: 'error.log', kind: 'text', mime: 'text/plain', bytes: thirdBytes },
    { name: 'photo.jpg', kind: 'image', mime: 'image/jpeg', bytes: VALID_JPEG },
  ]);
  const secondRun = runCommit(root, ideaPath, secondManifest.manifestFile);
  assert.equal(secondRun.status, 0, secondRun.stderr);
  assert.deepEqual(JSON.parse(secondRun.stdout), {
    ideaPath,
    attachments: [
      '.dude/attachments/042-intake-bug/error-3.log',
      '.dude/attachments/042-intake-bug/photo.jpg',
    ],
  });

  // Every prior file kept its exact original bytes.
  assert.ok(fs.readFileSync(path.join(root, '.dude/attachments/042-intake-bug/error.log')).equals(firstBytes));
  assert.ok(fs.readFileSync(path.join(root, '.dude/attachments/042-intake-bug/error-2.log')).equals(secondBytes));
  assert.ok(fs.readFileSync(path.join(root, '.dude/attachments/042-intake-bug/error-2-2.log')).equals(explicitTwoBytes));
  assert.ok(fs.readFileSync(path.join(root, '.dude/attachments/042-intake-bug/error-3.log')).equals(thirdBytes));
  assert.ok(fs.readFileSync(path.join(root, '.dude/attachments/042-intake-bug/photo.jpg')).equals(VALID_JPEG));
});

test('rolls back all new attachment files and directories when dude-lint fails', () => {
  const root = workspace([{ number: '055', slug: 'rollback-case' }]);
  fs.rmSync(path.join(root, '.dude', 'metadata', 'bundle-manifest.md'));
  const manifest = stageManifest([
    { name: 'trace.log', kind: 'text', mime: 'text/plain', bytes: Buffer.from('trace\n') },
    { name: 'shot.png', kind: 'image', mime: 'image/png', bytes: VALID_PNG },
  ]);
  const before = snapshot(root);

  const result = runCommit(root, '.dude/ideas/055-rollback-case.md', manifest.manifestFile);

  assert.deepEqual([result.status, result.stdout, result.stderr], [1, '', '[FAIL] dude-lint failed\n']);
  assert.deepEqual(snapshot(root), before);

  // Also verify pre-existing attachments survive rollback untouched when adding more files fails lint.
  const priorBytes = Buffer.from('keep me\n');
  write(root, '.dude/attachments/055-rollback-case/keep.txt', priorBytes);
  const beforeWithPrior = snapshot(root);

  const second = runCommit(root, '.dude/ideas/055-rollback-case.md', manifest.manifestFile);
  assert.deepEqual([second.status, second.stdout, second.stderr], [1, '', '[FAIL] dude-lint failed\n']);
  assert.deepEqual(snapshot(root), beforeWithPrior);
  assert.ok(fs.readFileSync(path.join(root, '.dude/attachments/055-rollback-case/keep.txt')).equals(priorBytes));
});

test('refuses invalid, missing, symlinked, or inventory-errored ledgers and bad manifests with zero writes', (context) => {
  const manifest = stageManifest([
    { name: 'note.txt', kind: 'text', mime: 'text/plain', bytes: Buffer.from('note\n') },
  ]);

  // Missing ledger.
  {
    const root = workspace([{ number: '001', slug: 'present' }]);
    const before = snapshot(root);
    const result = runCommit(root, '.dude/ideas/002-missing.md', manifest.manifestFile);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^\[FAIL\] idea ledger does not exist/);
    assert.deepEqual(snapshot(root), before);
  }

  // Invalid ledger identity (unnumbered / traversal).
  {
    const root = workspace([{ number: '001', slug: 'present' }]);
    const before = snapshot(root);
    for (const badIdea of ['.dude/ideas/present.md', '.dude/ideas/../001-present.md', '.dude/specs/001-present/spec.md']) {
      const result = runCommit(root, badIdea, manifest.manifestFile);
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /^\[FAIL\] --idea must be an exact numbered direct idea path\n$/);
    }
    assert.deepEqual(snapshot(root), before);
  }

  // Relative manifest path & missing CLI option.
  {
    const root = workspace([{ number: '001', slug: 'present' }]);
    const before = snapshot(root);
    const rel = runCommit(root, '.dude/ideas/001-present.md', 'manifest.json');
    assert.equal(rel.status, 1);
    assert.match(rel.stderr, /^\[FAIL\] --attachments must be an absolute file path\n$/);

    const badArgs = spawnSync(process.execPath, [COMMIT_ATTACHMENTS, '--root', root], { encoding: 'utf8' });
    assert.equal(badArgs.status, 1);
    assert.match(badArgs.stderr, /^\[FAIL\] expected exactly --root, --idea, and --attachments\n$/);
    assert.deepEqual(snapshot(root), before);
  }

  // Inventory error diagnostic in an unrelated ledger refuses before any write.
  {
    const root = workspace([{ number: '001', slug: 'healthy' }]);
    write(root, '.dude/ideas/002-broken.md', '---\ntitle: broken\nslug: wrong-slug\nstatus: draft\nspec_path: \n---\n');
    const before = snapshot(root);
    const result = runCommit(root, '.dude/ideas/001-healthy.md', manifest.manifestFile);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^\[FAIL\] lifecycle inventory is unsafe/);
    assert.deepEqual(snapshot(root), before);
  }

  // Bad manifest (forged PNG).
  {
    const root = workspace([{ number: '001', slug: 'healthy' }]);
    const badManifest = stageManifest([
      { name: 'fake.png', kind: 'image', mime: 'image/png', bytes: Buffer.from('<html></html>') },
    ]);
    const before = snapshot(root);
    const result = runCommit(root, '.dude/ideas/001-healthy.md', badManifest.manifestFile);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^\[FAIL\] .*signature/);
    assert.deepEqual(snapshot(root), before);
  }

  if (process.platform === 'win32') {
    context.diagnostic('skipping POSIX symlink checks on win32');
    return;
  }

  // Symlinked ledger file.
  {
    const root = workspace([]);
    const outside = temporaryDirectory();
    const realLedger = path.join(outside, '001-link.md');
    fs.writeFileSync(realLedger, ledger('link'));
    fs.mkdirSync(path.join(root, '.dude', 'ideas'), { recursive: true });
    fs.symlinkSync(realLedger, path.join(root, '.dude', 'ideas', '001-link.md'));
    const before = snapshot(root);

    const result = runCommit(root, '.dude/ideas/001-link.md', manifest.manifestFile);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^\[FAIL\] .*symbolic link/);
    assert.deepEqual(snapshot(root), before);
  }

  // Symlinked .dude/attachments directory.
  {
    const root = workspace([{ number: '001', slug: 'healthy' }]);
    const outside = temporaryDirectory();
    fs.symlinkSync(outside, path.join(root, '.dude', 'attachments'));
    const before = snapshot(root);

    const result = runCommit(root, '.dude/ideas/001-healthy.md', manifest.manifestFile);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^\[FAIL\] .*symbolic link/);
    assert.deepEqual(snapshot(root), before);
    assert.deepEqual(fs.readdirSync(outside), []);
  }
});
