// @ts-check
/**
 * Tests for the shadcn pack installer. Every download goes through an injected
 * fetch (or a loopback server); nothing here reaches the network.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { MANIFEST, install, remove, status } from './skills/dude-pack-shadcn-setup/setup.mjs';

const SCRIPT = fileURLToPath(new URL('./skills/dude-pack-shadcn-setup/setup.mjs', import.meta.url));
const RAW = `https://raw.githubusercontent.com/shadcn-ui/ui/${MANIFEST.commit}/skills/shadcn/`;
const NO_MATCH = `sha256:${'0'.repeat(64)}`;

/** @typedef {{ path: string, sha: string, size: number, bytes: Buffer }} FixtureFile */

/** @param {Uint8Array} bytes */
function gitBlobSha(bytes) {
  return crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

/** @param {Record<string, string | Uint8Array>} contents */
function fixture(contents) {
  /** @type {FixtureFile[]} */
  const files = Object.entries(contents).map(([file, content]) => {
    const bytes = Buffer.from(content);
    return { path: file, sha: gitBlobSha(bytes), size: bytes.length, bytes };
  });
  const manifest = { ...MANIFEST, files: files.map(({ path: file, sha, size }) => ({ path: file, sha, size })) };
  return { manifest, files };
}

// CRLF, NUL, and high bytes must land unchanged.
const V1 = fixture({
  'SKILL.md': '---\nname: shadcn\n---\r\nUse the components.\n',
  'rules/forms.md': '# Forms\n',
  'assets/mark.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]),
});
const V2 = fixture({
  'SKILL.md': '---\nname: shadcn\n---\nUse the newer components.\n',
  'rules/new.md': '# New\n',
});

/**
 * Serve fixture bytes for raw URLs; `override` may answer for one path.
 * @param {FixtureFile[]} files
 * @param {(file: string) => Response | Promise<Response> | undefined} [override]
 */
function fakeFetch(files, override) {
  /** @type {{ url: string, init: RequestInit | undefined }[]} */
  const calls = [];
  /** @type {typeof fetch} */
  const fetchImpl = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    const file = url.slice(RAW.length);
    const custom = await override?.(file);
    if (custom) return custom;
    const found = files.find((candidate) => candidate.path === file);
    return found ? new Response(found.bytes) : new Response('not found', { status: 404 });
  };
  return { fetchImpl, calls };
}

/** @param {import('node:test').TestContext} t */
function tempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-shadcn-setup-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

/** @param {string} root */
const destination = (root) => path.join(root, '.agents', 'skills', 'shadcn');

/** Entries beside the destination, which exposes leftover staging or backup directories. */
function siblings(/** @type {string} */ root) {
  const parent = path.join(root, '.agents', 'skills');
  return fs.existsSync(parent) ? fs.readdirSync(parent).sort() : [];
}

/** The documented digest: sha256 over sorted `<path>\0<sha256 hex>\n` lines. */
function expectedDigest(/** @type {FixtureFile[]} */ files) {
  const lines = files
    .map((file) => `${file.path}\0${crypto.createHash('sha256').update(file.bytes).digest('hex')}\n`)
    .sort();
  return `sha256:${crypto.createHash('sha256').update(lines.join('')).digest('hex')}`;
}

/** @param {string} root @param {ReturnType<typeof fixture>} version */
async function installed(root, version) {
  const result = await install(root, { fetchImpl: fakeFetch(version.files).fetchImpl, manifest: version.manifest });
  assert.equal(result.state, 'ready');
  return /** @type {string} */ (result.digest);
}

/** @param {string[]} args */
function runCli(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

test('fixture hashes agree with git hash-object', () => {
  // `git hash-object --stdin` for '' and 'hello\n'.
  assert.equal(gitBlobSha(Buffer.from('')), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
  assert.equal(gitBlobSha(Buffer.from('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a');
});

test('install fills a missing destination with the exact verified bytes', async (t) => {
  const root = tempRoot(t);
  const before = status(root, { manifest: V1.manifest });
  assert.equal(before.state, 'missing');
  assert.equal(before.digest, null);
  assert.equal(before.destination, '.agents/skills/shadcn');
  assert.deepEqual(before.source, {
    repository: 'shadcn-ui/ui',
    path: 'skills/shadcn',
    commit: MANIFEST.commit,
    url: `https://github.com/shadcn-ui/ui/tree/${MANIFEST.commit}/skills/shadcn`,
  });
  assert.deepEqual(before.files, V1.files.map(({ path: file, size }) => ({ path: file, size })));
  assert.equal(before.totalBytes, V1.files.reduce((total, file) => total + file.size, 0));

  const { fetchImpl, calls } = fakeFetch(V1.files);
  const result = await install(root, { fetchImpl, manifest: V1.manifest });
  assert.equal(result.state, 'ready');
  assert.equal(result.digest, expectedDigest(V1.files));
  assert.deepEqual(status(root, { manifest: V1.manifest }), result);

  assert.deepEqual(calls.map((call) => call.url), V1.files.map((file) => `${RAW}${file.path}`));
  for (const { init } of calls) {
    assert.equal(init?.redirect, 'error');
    assert.ok(init?.signal instanceof AbortSignal);
    assert.equal(init?.headers, undefined, 'no auth or other headers');
  }
  for (const file of V1.files) {
    assert.deepEqual(fs.readFileSync(path.join(destination(root), ...file.path.split('/'))), file.bytes);
  }
  assert.deepEqual(siblings(root), ['shadcn'], 'no staging directory left behind');
});

test('plain install refuses an existing destination without fetching', async (t) => {
  const root = tempRoot(t);
  fs.mkdirSync(destination(root), { recursive: true });
  fs.writeFileSync(path.join(destination(root), 'SKILL.md'), 'my own copy\n');
  const { fetchImpl, calls } = fakeFetch(V1.files);
  await assert.rejects(install(root, { fetchImpl, manifest: V1.manifest }), {
    mutation: 'none',
    message: /already exists \(state: different\)/,
  });
  assert.equal(fs.readFileSync(path.join(destination(root), 'SKILL.md'), 'utf8'), 'my own copy\n');

  const ready = tempRoot(t);
  const digest = await installed(ready, V1);
  await assert.rejects(install(ready, { fetchImpl, manifest: V1.manifest }), {
    mutation: 'none',
    message: /already exists \(state: ready\)/,
  });
  assert.equal(status(ready, { manifest: V1.manifest }).digest, digest);
  assert.equal(calls.length, 0);
});

test('install without fetch refuses, names the Node.js 24 minimum, and writes nothing', async (t) => {
  const root = tempRoot(t);
  await assert.rejects(install(root, { fetchImpl: /** @type {any} */ (undefined), manifest: V1.manifest }), {
    mutation: 'none',
    message: 'fetch is unavailable; use Node.js 24 or later',
  });
  assert.equal(status(root, { manifest: V1.manifest }).state, 'missing');
  assert.deepEqual(siblings(root), []);
});

test('a bad download leaves the destination absent and no staging directory', async (t) => {
  const last = V1.files[V1.files.length - 1];
  /** @type {[string, (file: string) => Response | undefined, RegExp][]} */
  const cases = [
    ['longer body', (file) => (file === last.path ? new Response(Buffer.concat([last.bytes, Buffer.from('!')])) : undefined), /expected 10 bytes, received more than 10/],
    ['truncated body', (file) => (file === last.path ? new Response(last.bytes.subarray(1)) : undefined), /expected 10 bytes, received 9/],
    ['same size, other bytes', (file) => (file === last.path ? new Response(Buffer.alloc(last.size)) : undefined), /does not match pinned git blob/],
    ['HTTP error', (file) => (file === last.path ? new Response('gone', { status: 404 }) : undefined), /could not download assets\/mark\.png: HTTP 404/],
    ['network error', (file) => {
      if (file === last.path) throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') });
      return undefined;
    }, /could not download assets\/mark\.png: fetch failed \(getaddrinfo ENOTFOUND\)/],
  ];
  for (const [name, override, message] of cases) {
    const root = tempRoot(t);
    const { fetchImpl } = fakeFetch(V1.files, override);
    await assert.rejects(install(root, { fetchImpl, manifest: V1.manifest }), { mutation: 'none', message }, name);
    assert.equal(status(root, { manifest: V1.manifest }).state, 'missing', name);
    assert.deepEqual(siblings(root), [], name);
  }

  // A failure while writing the staging directory removes it too.
  const root = tempRoot(t);
  const clash = fixture({ a: 'file\n', 'a/b': 'under a file\n' });
  await assert.rejects(install(root, { fetchImpl: fakeFetch(clash.files).fetchImpl, manifest: clash.manifest }), {
    mutation: 'none',
  });
  assert.equal(fs.existsSync(destination(root)), false);
  assert.deepEqual(siblings(root), []);
});

test('replace swaps in a new copy only over the digest that was inspected', async (t) => {
  const absent = tempRoot(t);
  const unused = fakeFetch(V2.files);
  await assert.rejects(install(absent, { replace: true, expect: NO_MATCH, fetchImpl: unused.fetchImpl, manifest: V2.manifest }), {
    mutation: 'none',
    message: /does not exist/,
  });

  const root = tempRoot(t);
  const oldDigest = await installed(root, V1);
  const unchanged = () => {
    const current = status(root, { manifest: V1.manifest });
    assert.equal(current.state, 'ready');
    assert.equal(current.digest, oldDigest);
  };

  await assert.rejects(install(root, { replace: true, expect: NO_MATCH, fetchImpl: unused.fetchImpl, manifest: V2.manifest }), {
    mutation: 'none',
    message: /digest is sha256:[0-9a-f]{64}, not the expected sha256:0{64}/,
  });
  assert.equal(unused.calls.length, 0);
  unchanged();

  const failing = fakeFetch(V2.files, (file) => (file === 'rules/new.md' ? new Response('', { status: 500 }) : undefined));
  await assert.rejects(install(root, { replace: true, expect: oldDigest, fetchImpl: failing.fetchImpl, manifest: V2.manifest }), {
    mutation: 'none',
    message: /HTTP 500/,
  });
  unchanged();
  assert.deepEqual(siblings(root), ['shadcn']);

  // An edit made while files are downloading is detected before the swap.
  const racing = fakeFetch(V2.files, (file) => {
    if (file === 'rules/new.md') fs.writeFileSync(path.join(destination(root), 'notes.md'), 'edited meanwhile\n');
    return undefined;
  });
  await assert.rejects(install(root, { replace: true, expect: oldDigest, fetchImpl: racing.fetchImpl, manifest: V2.manifest }), {
    mutation: 'none',
    message: /not the expected/,
  });
  assert.equal(fs.readFileSync(path.join(destination(root), 'notes.md'), 'utf8'), 'edited meanwhile\n');
  assert.deepEqual(siblings(root), ['shadcn']);
  fs.rmSync(path.join(destination(root), 'notes.md'));

  const result = await install(root, { replace: true, expect: oldDigest, fetchImpl: fakeFetch(V2.files).fetchImpl, manifest: V2.manifest });
  assert.equal(result.state, 'ready');
  assert.equal(result.digest, expectedDigest(V2.files));
  assert.deepEqual(status(root, { manifest: V2.manifest }), result, 'old-only files are gone');
  assert.deepEqual(siblings(root), ['shadcn'], 'no staging or backup left behind');
});

test('replace restores the previous copy when the new one cannot be renamed into place', async (t) => {
  const root = tempRoot(t);
  const oldDigest = await installed(root, V1);
  const rename = fs.renameSync;
  let failRestore = false;
  t.mock.method(fs, 'renameSync', (/** @type {fs.PathLike} */ from, /** @type {fs.PathLike} */ to) => {
    const name = path.basename(String(from));
    if (name.startsWith('.shadcn-staging-') || (failRestore && name.startsWith('.shadcn-backup-'))) {
      throw Object.assign(new Error(`EPERM: simulated rename of ${name}`), { code: 'EPERM' });
    }
    return rename(from, to);
  });
  const replace = () => install(root, { replace: true, expect: oldDigest, fetchImpl: fakeFetch(V2.files).fetchImpl, manifest: V2.manifest });

  await assert.rejects(replace(), { mutation: 'restored', message: /simulated rename of \.shadcn-staging-/ });
  assert.equal(status(root, { manifest: V1.manifest }).digest, oldDigest);
  assert.deepEqual(siblings(root), ['shadcn']);

  // If the restore fails too, the old copy is kept aside and named; nothing is claimed restored.
  failRestore = true;
  await assert.rejects(replace(), { mutation: 'moved', message: /restoring the previous copy also failed .* it is at \.agents\/skills\/\.shadcn-backup-/ });
  const [backup, ...others] = siblings(root);
  assert.match(backup, /^\.shadcn-backup-/);
  assert.deepEqual(others, []);
  for (const file of V1.files) {
    assert.deepEqual(fs.readFileSync(path.join(root, '.agents', 'skills', backup, ...file.path.split('/'))), file.bytes);
  }
});

test('remove deletes only the inspected copy', async (t) => {
  const root = tempRoot(t);
  assert.throws(() => remove(root, { expect: NO_MATCH, manifest: V1.manifest }), { mutation: 'none', message: /does not exist/ });

  const digest = await installed(root, V1);
  assert.throws(() => remove(root, { expect: NO_MATCH, manifest: V1.manifest }), { mutation: 'none', message: /not the expected/ });
  assert.equal(status(root, { manifest: V1.manifest }).digest, digest);

  const result = remove(root, { expect: digest, manifest: V1.manifest });
  assert.equal(result.state, 'missing');
  assert.equal(result.digest, null);
  assert.equal(fs.existsSync(destination(root)), false);
  assert.deepEqual(siblings(root), []);
});

test('status reports changed, missing, and extra paths and ignores empty directories', async (t) => {
  const root = tempRoot(t);
  const digest = await installed(root, V1);
  fs.mkdirSync(path.join(destination(root), 'empty', 'nested'), { recursive: true });
  assert.deepEqual(status(root, { manifest: V1.manifest }).digest, digest);
  assert.equal(status(root, { manifest: V1.manifest }).state, 'ready');

  const skill = path.join(destination(root), 'SKILL.md');
  fs.mkdirSync(path.join(destination(root), 'notes'));
  fs.writeFileSync(path.join(destination(root), 'notes', 'extra.md'), 'mine\n');
  const extraOnly = status(root, { manifest: V1.manifest });
  assert.equal(extraOnly.state, 'different', 'an unpinned file alone is a difference');
  assert.deepEqual([extraOnly.missing, extraOnly.changed, extraOnly.extra], [[], [], ['notes/extra.md']]);

  fs.writeFileSync(skill, fs.readFileSync(skill, 'utf8').replace('Use', 'use')); // same size, other bytes
  fs.rmSync(path.join(destination(root), 'assets', 'mark.png'));

  const result = status(root, { manifest: V1.manifest });
  assert.equal(result.state, 'different');
  assert.deepEqual(result.missing, ['assets/mark.png']);
  assert.deepEqual(result.changed, ['SKILL.md']);
  assert.deepEqual(result.extra, ['notes/extra.md']);
  assert.match(/** @type {string} */ (result.digest), /^sha256:[0-9a-f]{64}$/);
  assert.notEqual(result.digest, digest);
});

test('links make the destination unsafe, and install, replace, and remove refuse it', async (t) => {
  const root = tempRoot(t);
  const digest = await installed(root, V1);
  const outside = path.join(root, 'outside');
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'keep.md'), 'keep\n');
  // A junction needs no privilege on Windows; elsewhere the type is ignored.
  fs.symlinkSync(outside, path.join(destination(root), 'linked'), 'junction');

  const result = status(root, { manifest: V1.manifest });
  assert.equal(result.state, 'unsafe');
  assert.equal(result.reason, '.agents/skills/shadcn/linked is a symbolic link');
  assert.equal(result.digest, null);

  const { fetchImpl, calls } = fakeFetch(V1.files);
  await assert.rejects(install(root, { fetchImpl, manifest: V1.manifest }), { mutation: 'none', message: /state: unsafe/ });
  await assert.rejects(install(root, { replace: true, expect: digest, fetchImpl, manifest: V1.manifest }), {
    mutation: 'none',
    message: /is unsafe: .*linked is a symbolic link/,
  });
  assert.throws(() => remove(root, { expect: digest, manifest: V1.manifest }), { mutation: 'none', message: /is unsafe/ });
  assert.equal(calls.length, 0);
  assert.ok(fs.lstatSync(path.join(destination(root), 'linked')).isSymbolicLink());
  assert.equal(fs.readFileSync(path.join(outside, 'keep.md'), 'utf8'), 'keep\n');

  const linkedRoot = tempRoot(t);
  fs.mkdirSync(path.dirname(destination(linkedRoot)), { recursive: true });
  fs.symlinkSync(outside, destination(linkedRoot), 'junction');
  const linked = status(linkedRoot, { manifest: V1.manifest });
  assert.equal(linked.state, 'unsafe');
  assert.equal(linked.reason, '.agents/skills/shadcn is a symbolic link');
  assert.throws(() => remove(linkedRoot, { expect: NO_MATCH, manifest: V1.manifest }), { mutation: 'none', message: /is unsafe/ });
  assert.equal(fs.readFileSync(path.join(outside, 'keep.md'), 'utf8'), 'keep\n');
});

test('real fetch streams verified bytes and refuses redirects (loopback server)', async (t) => {
  const server = http.createServer((request, response) => {
    const file = decodeURIComponent(String(request.url).slice(1));
    if (file === 'redirect/SKILL.md') {
      response.writeHead(302, { location: '/SKILL.md' }).end();
      return;
    }
    const found = V1.files.find((candidate) => candidate.path === file);
    response.writeHead(found ? 200 : 404).end(found?.bytes);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/`;
  /** @type {(prefix: string) => typeof fetch} */
  const loopback = (prefix) => (input, init) => fetch(String(input).replace(RAW, `${base}${prefix}`), init);

  const root = tempRoot(t);
  const result = await install(root, { fetchImpl: loopback(''), manifest: V1.manifest });
  assert.equal(result.digest, expectedDigest(V1.files));
  assert.deepEqual(status(root, { manifest: V1.manifest }), result);

  const redirected = tempRoot(t);
  await assert.rejects(install(redirected, { fetchImpl: loopback('redirect/'), manifest: V1.manifest }), {
    mutation: 'none',
    message: /could not download SKILL\.md: fetch failed/,
  });
  assert.deepEqual(siblings(redirected), []);
});

test('CLI status works offline and reports the embedded pin', (t) => {
  const root = tempRoot(t);
  const pinnedFiles = MANIFEST.files.length;
  const pinnedBytes = MANIFEST.files.reduce((total, file) => total + file.size, 0);
  const json = runCli(['status', '--root', root, '--json']);
  assert.equal(json.status, 0, json.stderr);
  const out = JSON.parse(json.stdout);
  assert.equal(out.ok, true);
  assert.equal(out.state, 'missing');
  assert.equal(out.digest, null);
  assert.equal(out.destination, '.agents/skills/shadcn');
  assert.equal(out.source.url, `https://github.com/shadcn-ui/ui/tree/${MANIFEST.commit}/skills/shadcn`);
  assert.equal(out.files.length, pinnedFiles);
  assert.equal(out.totalBytes, pinnedBytes);

  const human = runCli(['status', '--root', root]);
  assert.equal(human.status, 0, human.stderr);
  assert.match(human.stdout, /^state: missing$/m);
  assert.match(human.stdout, new RegExp(`^pinned: ${pinnedFiles} files, ${pinnedBytes} bytes$`, 'm'));
  assert.match(human.stdout, /^digest: none$/m);
});

test('CLI remove deletes the copy whose digest status printed', async (t) => {
  const root = tempRoot(t);
  await installed(root, V1); // not the pinned set, so the embedded manifest sees a different copy
  const pinned = new Set(MANIFEST.files.map((file) => file.path));
  const fixturePaths = V1.files.map((file) => file.path);
  const before = JSON.parse(runCli(['status', '--root', root, '--json']).stdout);
  assert.equal(before.state, 'different');
  assert.deepEqual(before.missing, [...pinned].filter((file) => !fixturePaths.includes(file)).sort());
  assert.deepEqual(before.changed, fixturePaths.filter((file) => pinned.has(file)).sort());
  assert.deepEqual(before.extra, fixturePaths.filter((file) => !pinned.has(file)).sort());

  const run = runCli(['remove', '--expect', before.digest, '--root', root]);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^\[OK\] removed \.agents\/skills\/shadcn\nstate: missing\n/);
  assert.equal(fs.existsSync(destination(root)), false);
  assert.deepEqual(siblings(root), []);
});

test('CLI rejects malformed arguments with exit 1 and refusals with exit 2', (t) => {
  const root = tempRoot(t);
  for (const args of [
    [],
    ['bogus'],
    ['status', '--bogus'],
    ['status', '--expect', NO_MATCH],
    ['status', '--root'],
    ['status', 'extra'],
    ['install', '--replace'],
    ['install', '--expect', NO_MATCH],
    ['remove'],
    ['remove', '--replace', '--expect', NO_MATCH],
  ]) {
    const run = runCli([...args, '--root', root]);
    assert.equal(run.status, 1, `${args.join(' ')}: ${run.stderr}`);
    assert.match(run.stderr, /^\[FAIL\] .*\nusage:/, args.join(' '));
  }
  const usage = runCli(['install', '--replace', '--root', root, '--json']);
  assert.equal(usage.status, 1);
  assert.deepEqual(JSON.parse(usage.stdout), {
    ok: false,
    error: 'install takes --replace and --expect <digest> together',
    mutation: 'none',
  });

  const refused = runCli(['remove', '--expect', NO_MATCH, '--root', root, '--json']);
  assert.equal(refused.status, 2);
  assert.deepEqual(JSON.parse(refused.stdout), {
    ok: false,
    error: '.agents/skills/shadcn does not exist',
    mutation: 'none',
  });
  const human = runCli(['remove', '--expect', NO_MATCH, '--root', root]);
  assert.equal(human.status, 2);
  assert.equal(human.stderr, '[FAIL] .agents/skills/shadcn does not exist (nothing changed)\n');
});
