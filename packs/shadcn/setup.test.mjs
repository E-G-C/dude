// @ts-check
/**
 * Offline deterministic tests for the Dude-private shadcn skill cache manager.
 * Every HTTP call goes through an injected fetch or a loopback `node:http`
 * server; nothing here contacts the external network.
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

import {
  CACHE_DIR,
  DEFAULT_TTL_MS,
  DESTINATION,
  GITIGNORE_PATH,
  MAX_FILES,
  MAX_TOTAL_BYTES,
  META_PATH,
  UPSTREAM,
  ensure,
  remove,
  status,
} from './skills/dude-pack-shadcn-setup/setup.mjs';

const SCRIPT = fileURLToPath(new URL('./skills/dude-pack-shadcn-setup/setup.mjs', import.meta.url));
const COMMIT_URL = `https://api.github.com/repos/${UPSTREAM.repository}/commits/${UPSTREAM.branch}`;
const TREE_BASE = `https://api.github.com/repos/${UPSTREAM.repository}/git/trees/`;
const RAW_BASE = `https://raw.githubusercontent.com/${UPSTREAM.repository}/`;
const NO_MATCH = `sha256:${'0'.repeat(64)}`;

const COMMIT_1 = '0e5b2e621a9ee4cf6a604bbe6c5c0d5b70561eb4';
const COMMIT_2 = '1ce6afd323885eb1844bf4812f1555ca9dba01fc';
const ROOT_TREE_1 = '1111111111111111111111111111111111111111';
const SKILLS_TREE_1 = '2222222222222222222222222222222222222222';
const SHADCN_TREE_1 = '3333333333333333333333333333333333333333';
const ROOT_TREE_2 = '4444444444444444444444444444444444444444';

/** @typedef {{ path: string, sha: string, size: number, bytes: Buffer }} FixtureFile */
/**
 * @typedef {object} Snapshot
 * @property {string} commit
 * @property {string} treeSha
 * @property {string | null} etag
 * @property {FixtureFile[]} files
 * @property {number} totalBytes
 * @property {Record<string, unknown>[]} rootTreeEntries
 * @property {Record<string, unknown>[]} subTreeEntries
 */

/** @param {Uint8Array} bytes */
function gitBlobSha(bytes) {
  return crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

/**
 * @param {string} commit
 * @param {Record<string, string | Uint8Array>} contents
 * @param {{ etag?: string | null, treeSha?: string }} [options]
 * @returns {Snapshot}
 */
function makeSnapshot(commit, contents, { etag = `W/"${commit.slice(0, 8)}"`, treeSha = ROOT_TREE_1 } = {}) {
  /** @type {FixtureFile[]} */
  const files = Object.entries(contents)
    .map(([file, content]) => {
      const bytes = Buffer.from(content);
      return { path: file, sha: gitBlobSha(bytes), size: bytes.length, bytes };
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  /** @type {Set<string>} */
  const dirs = new Set();
  for (const file of files) {
    const parts = file.path.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      dirs.add(parts.slice(0, i).join('/'));
    }
  }

  /** @type {Record<string, unknown>[]} */
  const subTreeEntries = [
    ...[...dirs].sort().map((dir) => ({ path: dir, mode: '040000', type: 'tree', sha: 'a'.repeat(40) })),
    ...files.map((file) => ({ path: file.path, mode: '100644', type: 'blob', sha: file.sha, size: file.size })),
  ];

  /** @type {Record<string, unknown>[]} */
  const rootTreeEntries = [
    { path: 'README.md', mode: '100644', type: 'blob', sha: 'b'.repeat(40), size: 12 },
    { path: 'skills', mode: '040000', type: 'tree', sha: SKILLS_TREE_1 },
    { path: 'skills/shadcn', mode: '040000', type: 'tree', sha: SHADCN_TREE_1 },
    { path: 'skills/shadcn-other/ignored.md', mode: '100644', type: 'blob', sha: 'c'.repeat(40), size: 10 },
    ...subTreeEntries.map((entry) => ({ ...entry, path: `skills/shadcn/${entry.path}` })),
  ];

  return {
    commit,
    treeSha,
    etag,
    files,
    totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    rootTreeEntries,
    subTreeEntries,
  };
}

// CRLF, NUL, high bytes, frontmatter `allowed-tools`, and inline `!` directive must land verbatim.
const V1 = makeSnapshot(
  COMMIT_1,
  {
    'SKILL.md':
      '---\nname: shadcn\nallowed-tools: Bash(npx shadcn@latest *)\n---\r\n!`npx shadcn@latest info --json`\nUse the components.\n',
    'rules/forms.md': '# Forms\n',
    'rules/old-only.md': '# Removed in V2\n',
    'assets/mark.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]),
  },
  { etag: 'W/"etag-v1"', treeSha: ROOT_TREE_1 },
);

const V2 = makeSnapshot(
  COMMIT_2,
  {
    'SKILL.md': '---\nname: shadcn\n---\nUse the newer components.\n',
    'rules/forms.md': '# Forms v2\n',
    'rules/ui-sdk.md': '# UI SDK\n',
  },
  { etag: 'W/"etag-v2"', treeSha: ROOT_TREE_2 },
);

/**
 * Create a deterministic in-memory upstream GitHub mock.
 * @param {Snapshot} initialSnapshot
 * @param {{
 *   truncatedRoot?: boolean,
 *   onCommit?: (req: { url: string, init: RequestInit | undefined, headers: Headers }) => Response | Promise<Response> | undefined,
 *   onTree?: (req: { url: string, treeRef: string, recursive: boolean, init: RequestInit | undefined }) => Response | Promise<Response> | undefined,
 *   onRaw?: (req: { url: string, commit: string, file: string, init: RequestInit | undefined }) => Response | Promise<Response> | undefined,
 * }} [options]
 */
function mockUpstream(initialSnapshot, options = {}) {
  let current = initialSnapshot;
  /** @type {{ url: string, init: RequestInit | undefined }[]} */
  const calls = [];
  /** @type {typeof fetch} */
  const fetchImpl = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });

    if (url === COMMIT_URL) {
      const headers = new Headers(init?.headers);
      const custom = await options.onCommit?.({ url, init, headers });
      if (custom) return custom;
      if (current.etag && headers.get('if-none-match') === current.etag) {
        return new Response(null, { status: 304, headers: { etag: current.etag } });
      }
      const resHeaders = new Headers({ 'content-type': 'application/json' });
      if (current.etag) resHeaders.set('etag', current.etag);
      return new Response(
        JSON.stringify({ sha: current.commit, commit: { tree: { sha: current.treeSha } } }),
        { status: 200, headers: resHeaders },
      );
    }

    if (url.startsWith(TREE_BASE)) {
      const parsed = new URL(url);
      const treeRef = decodeURIComponent(parsed.pathname.split('/').pop() ?? '');
      const recursive = parsed.searchParams.get('recursive') === '1';
      const custom = await options.onTree?.({ url, treeRef, recursive, init });
      if (custom) return custom;

      if (recursive && treeRef === current.commit) {
        if (options.truncatedRoot) {
          return Response.json({ sha: current.treeSha, truncated: true, tree: [] });
        }
        return Response.json({ sha: current.treeSha, truncated: false, tree: current.rootTreeEntries });
      }
      if (!recursive && treeRef === current.treeSha) {
        return Response.json({
          sha: current.treeSha,
          truncated: false,
          tree: [{ path: 'skills', mode: '040000', type: 'tree', sha: SKILLS_TREE_1 }],
        });
      }
      if (!recursive && treeRef === SKILLS_TREE_1) {
        return Response.json({
          sha: SKILLS_TREE_1,
          truncated: false,
          tree: [{ path: 'shadcn', mode: '040000', type: 'tree', sha: SHADCN_TREE_1 }],
        });
      }
      if (recursive && treeRef === SHADCN_TREE_1) {
        return Response.json({ sha: SHADCN_TREE_1, truncated: false, tree: current.subTreeEntries });
      }
      return new Response('not found', { status: 404 });
    }

    if (url.startsWith(RAW_BASE)) {
      const rest = url.slice(RAW_BASE.length);
      const prefix = `${current.commit}/${UPSTREAM.path}/`;
      const slash = rest.indexOf('/');
      const commit = rest.slice(0, slash);
      const file = rest.startsWith(prefix) ? rest.slice(prefix.length).split('/').map(decodeURIComponent).join('/') : rest;
      const custom = await options.onRaw?.({ url, commit, file, init });
      if (custom) return custom;
      if (commit !== current.commit) return new Response('wrong commit', { status: 404 });
      const found = current.files.find((candidate) => candidate.path === file);
      return found ? new Response(found.bytes, { status: 200 }) : new Response('not found', { status: 404 });
    }

    return new Response(`unexpected URL: ${url}`, { status: 404 });
  };

  return {
    fetchImpl,
    calls,
    setSnapshot(/** @type {Snapshot} */ next) {
      current = next;
    },
  };
}

/** @param {import('node:test').TestContext} t */
function tempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-shadcn-cache-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

/** @param {string} root */
const cacheDir = (root) => path.join(root, '.dude', 'cache');
/** @param {string} root */
const destination = (root) => path.join(root, '.dude', 'cache', 'shadcn');
/** @param {string} root */
const metaPath = (root) => path.join(root, '.dude', 'cache', 'shadcn-meta.json');
/** @param {string} root */
const gitignorePath = (root) => path.join(root, '.dude', 'cache', '.gitignore');

/** Entries inside `.dude/cache/`, exposing any stray staging, backup, or temp-meta files. */
function cacheEntries(/** @type {string} */ root) {
  const dir = cacheDir(root);
  return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
}

/** Expected digest: sha256 over sorted `<posix path>\0<sha256 hex>\n` lines. */
function expectedDigest(/** @type {FixtureFile[]} */ files) {
  const lines = files
    .map((file) => `${file.path}\0${crypto.createHash('sha256').update(file.bytes).digest('hex')}\n`)
    .sort();
  return `sha256:${crypto.createHash('sha256').update(lines.join('')).digest('hex')}`;
}

/**
 * @param {string[]} args
 * @param {{ preload?: string }} [options]
 */
function runCli(args, { preload } = {}) {
  const nodeArgs = preload ? ['--import', `data:text/javascript,${encodeURIComponent(preload)}`, SCRIPT, ...args] : [SCRIPT, ...args];
  return spawnSync(process.execPath, nodeArgs, { encoding: 'utf8' });
}

test('fixture hashes agree with git hash-object', () => {
  assert.equal(gitBlobSha(Buffer.from('')), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');
  assert.equal(gitBlobSha(Buffer.from('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a');
});

test('first-time ensure populates private cache, metadata, and self-ignoring .gitignore without touching root .gitignore or host skill dirs', async (t) => {
  const root = tempRoot(t);
  const rootGitignore = path.join(root, '.gitignore');
  fs.writeFileSync(rootGitignore, 'node_modules/\n', 'utf8');

  // Initialize a real temporary git repo so we can verify `git status --short` stays clean of `.dude/cache/`.
  const gitInit = spawnSync('git', ['init', '-q'], { cwd: root, encoding: 'utf8' });
  assert.equal(gitInit.status, 0, gitInit.stderr);

  const before = status(root);
  assert.equal(before.state, 'missing');
  assert.equal(before.digest, null);
  assert.equal(before.destination, DESTINATION);
  assert.equal(before.lastCheckedAt, null);
  assert.equal(before.updatedAt, null);
  assert.equal(before.totalBytes, 0);
  assert.deepEqual(before.files, []);
  assert.deepEqual(before.source, {
    repository: 'shadcn-ui/ui',
    branch: 'main',
    path: 'skills/shadcn',
    commit: null,
    url: null,
  });
  assert.equal(fs.existsSync(path.join(root, '.dude')), false, 'status is read-only');

  const t0 = Date.parse('2026-12-12T21:00:00.000Z');
  const upstream = mockUpstream(V1);
  const result = await ensure(root, { fetchImpl: upstream.fetchImpl, now: () => t0 });

  assert.equal(result.state, 'ready');
  assert.equal(result.refresh, 'installed');
  assert.equal(result.digest, expectedDigest(V1.files));
  assert.equal(result.destination, DESTINATION);
  assert.equal(result.lastCheckedAt, '2026-12-12T21:00:00.000Z');
  assert.equal(result.updatedAt, '2026-12-12T21:00:00.000Z');
  assert.equal(result.totalBytes, V1.totalBytes);
  assert.deepEqual(result.files, V1.files.map(({ path: file, size }) => ({ path: file, size })));
  assert.deepEqual(result.source, {
    repository: 'shadcn-ui/ui',
    branch: 'main',
    path: 'skills/shadcn',
    commit: COMMIT_1,
    url: `https://github.com/shadcn-ui/ui/tree/${COMMIT_1}/skills/shadcn`,
  });

  // Verify request URLs, headers, redirect policy, and AbortSignal.
  const [commitCall, treeCall, ...rawCalls] = upstream.calls;
  assert.equal(commitCall.url, COMMIT_URL);
  assert.equal(commitCall.init?.redirect, 'error');
  assert.ok(commitCall.init?.signal instanceof AbortSignal);
  assert.deepEqual(commitCall.init?.headers, {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'dude-pack-shadcn-setup',
  });

  assert.equal(treeCall.url, `${TREE_BASE}${COMMIT_1}?recursive=1`);
  assert.equal(treeCall.init?.redirect, 'error');
  assert.ok(treeCall.init?.signal instanceof AbortSignal);
  assert.deepEqual(treeCall.init?.headers, {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'dude-pack-shadcn-setup',
  });

  assert.deepEqual(
    rawCalls.map((call) => call.url),
    V1.files.map((file) => `${RAW_BASE}${COMMIT_1}/skills/shadcn/${file.path}`),
  );
  for (const call of rawCalls) {
    assert.equal(call.init?.redirect, 'error');
    assert.ok(call.init?.signal instanceof AbortSignal);
    assert.equal(call.init?.headers, undefined, 'no auth or extra headers on raw blob fetches');
  }

  // Exact verbatim bytes on disk (including CRLF, NUL, binary PNG, allowed-tools, inline command).
  for (const file of V1.files) {
    assert.deepEqual(fs.readFileSync(path.join(destination(root), ...file.path.split('/'))), file.bytes);
  }
  assert.equal(fs.readFileSync(gitignorePath(root), 'utf8'), '*\n');
  assert.equal(fs.readFileSync(rootGitignore, 'utf8'), 'node_modules/\n', 'root .gitignore untouched');
  assert.equal(fs.existsSync(path.join(root, '.agents')), false, 'never writes .agents/skills/');
  assert.equal(fs.existsSync(path.join(root, '.github')), false, 'never writes .github/skills/');
  assert.deepEqual(cacheEntries(root), ['.gitignore', 'shadcn', 'shadcn-meta.json']);

  // Verify exact shadcn-meta.json schema.
  const meta = JSON.parse(fs.readFileSync(metaPath(root), 'utf8'));
  assert.deepEqual(meta, {
    version: 1,
    source: {
      repository: 'shadcn-ui/ui',
      branch: 'main',
      path: 'skills/shadcn',
      commit: COMMIT_1,
      url: `https://github.com/shadcn-ui/ui/tree/${COMMIT_1}/skills/shadcn`,
    },
    etag: 'W/"etag-v1"',
    lastCheckedAt: '2026-12-12T21:00:00.000Z',
    updatedAt: '2026-12-12T21:00:00.000Z',
    totalBytes: V1.totalBytes,
    files: V1.files.map(({ path: file, sha, size }) => ({ path: file, sha, size })),
  });

  // `status()` agrees completely with `ensure()`.
  const { refresh: _refresh, ...expectedStatus } = result;
  assert.deepEqual(status(root), expectedStatus);

  // `git status --short` must show zero `.dude/cache/` entries.
  const gitStatus = spawnSync('git', ['status', '--short'], { cwd: root, encoding: 'utf8' });
  assert.equal(gitStatus.status, 0, gitStatus.stderr);
  assert.equal(gitStatus.stdout.includes('.dude'), false, `unexpected .dude in git status:\n${gitStatus.stdout}`);
});

test('ensure preserves an existing .dude/cache/.gitignore and does not create root .gitignore', async (t) => {
  const root = tempRoot(t);
  fs.mkdirSync(cacheDir(root), { recursive: true });
  fs.writeFileSync(gitignorePath(root), '*\n# keep my comment\n', 'utf8');

  const upstream = mockUpstream(V1);
  const result = await ensure(root, { fetchImpl: upstream.fetchImpl });
  assert.equal(result.state, 'ready');
  assert.equal(fs.readFileSync(gitignorePath(root), 'utf8'), '*\n# keep my comment\n');
  assert.equal(fs.existsSync(path.join(root, '.gitignore')), false);
});

test('15-minute TTL hit skips network completely, respects expiry and clock skew, and restores absent .dude/cache/.gitignore', async (t) => {
  const root = tempRoot(t);
  let clock = Date.parse('2026-12-12T21:00:00.000Z');
  const upstream = mockUpstream(V1);

  await ensure(root, { fetchImpl: upstream.fetchImpl, now: () => clock });
  const initialCalls = upstream.calls.length;

  // Within TTL (1 ms before expiry): zero fetch calls.
  clock += DEFAULT_TTL_MS - 1;
  fs.rmSync(gitignorePath(root));
  const hit = await ensure(root, { fetchImpl: upstream.fetchImpl, now: () => clock });
  assert.equal(hit.state, 'ready');
  assert.equal(hit.refresh, 'cached-ttl');
  assert.equal(upstream.calls.length, initialCalls, 'zero fetch calls on TTL hit');
  assert.equal(fs.readFileSync(gitignorePath(root), 'utf8'), '*\n', 'missing cache .gitignore restored');

  // At exact TTL expiry: checks upstream (and gets 304 Not Modified).
  clock += 1;
  const expired = await ensure(root, { fetchImpl: upstream.fetchImpl, now: () => clock });
  assert.equal(expired.state, 'ready');
  assert.equal(expired.refresh, 'not-modified');
  assert.equal(upstream.calls.length, initialCalls + 1);

  // Clock moved backwards (negative elapsed): bypasses TTL and checks upstream.
  clock -= 60_000;
  const skewed = await ensure(root, { fetchImpl: upstream.fetchImpl, now: () => clock });
  assert.equal(skewed.state, 'ready');
  assert.equal(skewed.refresh, 'not-modified');
  assert.equal(upstream.calls.length, initialCalls + 2);
});

test('ensure --force bypasses TTL, handles ETag 304 Not Modified and same-commit 200 up-to-date', async (t) => {
  const root = tempRoot(t);
  let clock = Date.parse('2026-12-12T21:00:00.000Z');
  let force200 = false;
  let etag304 = /** @type {string | null} */ ('W/"etag-v1-rotated"');

  const upstream = mockUpstream(V1, {
    onCommit: ({ headers }) => {
      if (force200) {
        return Response.json(
          { sha: V1.commit, commit: { tree: { sha: V1.treeSha } } },
          { status: 200, headers: { etag: 'W/"etag-v1-200"' } },
        );
      }
      if (headers.get('if-none-match')) {
        const resHeaders = new Headers();
        if (etag304) resHeaders.set('etag', etag304);
        return new Response(null, { status: 304, headers: resHeaders });
      }
      return undefined;
    },
  });

  const installed = await ensure(root, { fetchImpl: upstream.fetchImpl, now: () => clock });
  assert.equal(installed.refresh, 'installed');
  const callsAfterInstall = upstream.calls.length;

  // Force check within TTL -> sends If-None-Match, gets 304, updates lastCheckedAt & rotated ETag.
  clock += 60_000;
  const notMod = await ensure(root, { force: true, fetchImpl: upstream.fetchImpl, now: () => clock });
  assert.equal(notMod.state, 'ready');
  assert.equal(notMod.refresh, 'not-modified');
  assert.equal(notMod.lastCheckedAt, new Date(clock).toISOString());
  assert.equal(notMod.updatedAt, installed.updatedAt, 'updatedAt stays unchanged on 304');
  assert.equal(upstream.calls.length, callsAfterInstall + 1, 'tree and blobs are not re-fetched');
  assert.equal(new Headers(upstream.calls.at(-1)?.init?.headers).get('if-none-match'), 'W/"etag-v1"');
  assert.equal(JSON.parse(fs.readFileSync(metaPath(root), 'utf8')).etag, 'W/"etag-v1-rotated"');

  // 304 without an ETag header preserves the stored ETag.
  etag304 = null;
  clock += 60_000;
  const notModNoEtag = await ensure(root, { force: true, fetchImpl: upstream.fetchImpl, now: () => clock });
  assert.equal(notModNoEtag.refresh, 'not-modified');
  assert.equal(JSON.parse(fs.readFileSync(metaPath(root), 'utf8')).etag, 'W/"etag-v1-rotated"');

  // Same commit SHA on 200 OK -> `up-to-date`, no tree/blob download, updates lastCheckedAt & etag.
  force200 = true;
  clock += 60_000;
  const callsBefore200 = upstream.calls.length;
  const upToDate = await ensure(root, { force: true, fetchImpl: upstream.fetchImpl, now: () => clock });
  assert.equal(upToDate.state, 'ready');
  assert.equal(upToDate.refresh, 'up-to-date');
  assert.equal(upToDate.lastCheckedAt, new Date(clock).toISOString());
  assert.equal(upToDate.updatedAt, installed.updatedAt, 'updatedAt stays unchanged on up-to-date');
  assert.equal(upstream.calls.length, callsBefore200 + 1);
  assert.equal(JSON.parse(fs.readFileSync(metaPath(root), 'utf8')).etag, 'W/"etag-v1-200"');
  assert.deepEqual(cacheEntries(root), ['.gitignore', 'shadcn', 'shadcn-meta.json']);
});

test('ensure updates to a newer commit reflecting additions, updates, and deletions', async (t) => {
  const root = tempRoot(t);
  let clock = Date.parse('2026-12-12T21:00:00.000Z');
  const upstream = mockUpstream(V1);

  const first = await ensure(root, { fetchImpl: upstream.fetchImpl, now: () => clock });
  assert.equal(first.refresh, 'installed');
  assert.equal(fs.existsSync(path.join(destination(root), 'rules', 'old-only.md')), true);

  upstream.setSnapshot(V2);
  clock += DEFAULT_TTL_MS + 1000;
  const updated = await ensure(root, { fetchImpl: upstream.fetchImpl, now: () => clock });
  assert.equal(updated.state, 'ready');
  assert.equal(updated.refresh, 'updated');
  assert.equal(updated.previousCommit, COMMIT_1);
  assert.equal(updated.source.commit, COMMIT_2);
  assert.equal(updated.digest, expectedDigest(V2.files));
  assert.equal(updated.updatedAt, new Date(clock).toISOString());
  assert.equal(updated.lastCheckedAt, new Date(clock).toISOString());

  // Added & updated files exist with exact bytes; upstream-deleted files are gone.
  for (const file of V2.files) {
    assert.deepEqual(fs.readFileSync(path.join(destination(root), ...file.path.split('/'))), file.bytes);
  }
  assert.equal(fs.existsSync(path.join(destination(root), 'rules', 'old-only.md')), false);
  assert.equal(fs.existsSync(path.join(destination(root), 'assets', 'mark.png')), false);
  assert.deepEqual(cacheEntries(root), ['.gitignore', 'shadcn', 'shadcn-meta.json']);
  assert.equal(status(root).state, 'ready');
});

test('ensure falls back to subtree walk when root recursive tree is truncated and rejects bad subtrees', async (t) => {
  const root = tempRoot(t);
  const upstream = mockUpstream(V1, { truncatedRoot: true });
  const result = await ensure(root, { fetchImpl: upstream.fetchImpl });
  assert.equal(result.state, 'ready');
  assert.equal(result.refresh, 'installed');
  assert.equal(result.digest, expectedDigest(V1.files));
  assert.deepEqual(
    upstream.calls.slice(0, 5).map((call) => call.url),
    [
      COMMIT_URL,
      `${TREE_BASE}${COMMIT_1}?recursive=1`,
      `${TREE_BASE}${ROOT_TREE_1}`,
      `${TREE_BASE}${SKILLS_TREE_1}`,
      `${TREE_BASE}${SHADCN_TREE_1}?recursive=1`,
    ],
  );

  // Reject when the skills/shadcn subtree itself is truncated.
  const truncSubRoot = tempRoot(t);
  const truncSub = mockUpstream(V1, {
    truncatedRoot: true,
    onTree: ({ treeRef, recursive }) => {
      if (recursive && treeRef === SHADCN_TREE_1) {
        return Response.json({ sha: SHADCN_TREE_1, truncated: true, tree: V1.subTreeEntries });
      }
      return undefined;
    },
  });
  await assert.rejects(ensure(truncSubRoot, { fetchImpl: truncSub.fetchImpl }), {
    mutation: 'none',
    message: /tree response was truncated/,
  });
  assert.equal(status(truncSubRoot).state, 'missing');

  // Reject when `skills` or `shadcn` segment is missing or a symlink.
  const badSegRoot = tempRoot(t);
  const badSeg = mockUpstream(V1, {
    truncatedRoot: true,
    onTree: ({ treeRef, recursive }) => {
      if (!recursive && treeRef === SKILLS_TREE_1) {
        return Response.json({
          sha: SKILLS_TREE_1,
          truncated: false,
          tree: [{ path: 'shadcn', mode: '120000', type: 'blob', sha: SHADCN_TREE_1 }],
        });
      }
      return undefined;
    },
  });
  await assert.rejects(ensure(badSegRoot, { fetchImpl: badSeg.fetchImpl }), {
    mutation: 'none',
    message: /segment shadcn is not a directory tree/,
  });
  assert.equal(status(badSegRoot).state, 'missing');
});

test('ensure rejects unsafe upstream trees, symlinks, submodules, bad paths, missing SKILL.md, and count/size limits', async (t) => {
  const validSkill = V1.files.find((f) => f.path === 'SKILL.md');
  assert.ok(validSkill);
  const skillEntry = { path: 'skills/shadcn/SKILL.md', mode: '100644', type: 'blob', sha: validSkill.sha, size: validSkill.size };

  /** @type {[string, Record<string, unknown>[], RegExp][]} */
  const badTrees = [
    ['empty subtree', [{ path: 'README.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 1 }], /contains no files/],
    ['missing SKILL.md', [{ path: 'skills/shadcn/rules/forms.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /missing required SKILL\.md/],
    ['symlink blob (120000)', [skillEntry, { path: 'skills/shadcn/link', mode: '120000', type: 'blob', sha: 'a'.repeat(40), size: 4 }], /symbolic link/],
    ['submodule (160000)', [skillEntry, { path: 'skills/shadcn/sub', mode: '160000', type: 'commit', sha: 'a'.repeat(40), size: 0 }], /submodule/],
    ['non-blob entry', [skillEntry, { path: 'skills/shadcn/weird', mode: '100644', type: 'commit', sha: 'a'.repeat(40), size: 0 }], /is not a blob/],
    ['skills/shadcn itself is symlink', [{ path: 'skills/shadcn', mode: '120000', type: 'blob', sha: 'a'.repeat(40), size: 4 }, skillEntry], /is not a directory tree/],
    ['path traversal ..', [skillEntry, { path: 'skills/shadcn/../escape.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /invalid segment/],
    ['dot segment .', [skillEntry, { path: 'skills/shadcn/./a.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /invalid segment/],
    ['leading slash', [skillEntry, { path: 'skills/shadcn//abs.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /must not start or end with \//],
    ['trailing slash', [skillEntry, { path: 'skills/shadcn/a.md/', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /must not start or end with \//],
    ['double slash', [skillEntry, { path: 'skills/shadcn/rules//a.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /must not contain \/\//],
    ['backslash', [skillEntry, { path: 'skills/shadcn/rules\\a.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /backslashes/],
    ['colon', [skillEntry, { path: 'skills/shadcn/rules/a:b.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /must not contain ':'/],
    ['NUL control char', [skillEntry, { path: 'skills/shadcn/a\0b.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /ASCII control characters/],
    ['DEL control char', [skillEntry, { path: 'skills/shadcn/a\x7fb.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /ASCII control characters/],
    ['case-insensitive collision', [skillEntry, { path: 'skills/shadcn/skill.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /colliding paths/],
    [
      'case-insensitive directory collision',
      [
        skillEntry,
        { path: 'skills/shadcn/Rules/a.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 },
        { path: 'skills/shadcn/rules/b.md', mode: '100644', type: 'blob', sha: 'b'.repeat(40), size: 5 },
      ],
      /colliding paths/,
    ],
    ['file/dir prefix clash', [skillEntry, { path: 'skills/shadcn/Rules', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }, { path: 'skills/shadcn/rules/a.md', mode: '100644', type: 'blob', sha: 'b'.repeat(40), size: 5 }], /file\/directory path clash/],
    ['file/dir prefix clash (dir before file)', [skillEntry, { path: 'skills/shadcn/rules/a.md', mode: '100644', type: 'blob', sha: 'b'.repeat(40), size: 5 }, { path: 'skills/shadcn/Rules', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 }], /file\/directory path clash/],
    [
      'over 100 files',
      [
        skillEntry,
        ...Array.from({ length: MAX_FILES }, (_, i) => ({
          path: `skills/shadcn/f-${String(i).padStart(3, '0')}.md`,
          mode: '100644',
          type: 'blob',
          sha: 'a'.repeat(40),
          size: 1,
        })),
      ],
      /exceeding the 100-file limit/,
    ],
    [
      'over 2 MiB total bytes',
      [
        skillEntry,
        { path: 'skills/shadcn/huge.bin', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: MAX_TOTAL_BYTES - validSkill.size + 1 },
      ],
      /exceeding the 2097152-byte limit/,
    ],
  ];

  for (const [name, tree, pattern] of badTrees) {
    const root = tempRoot(t);
    const upstream = mockUpstream(V1, {
      onTree: () => Response.json({ sha: ROOT_TREE_1, truncated: false, tree }),
    });
    await assert.rejects(ensure(root, { fetchImpl: upstream.fetchImpl }), { mutation: 'none', message: pattern }, name);
    assert.equal(status(root).state, 'missing', name);
    assert.equal(
      upstream.calls.filter((call) => call.url.startsWith(RAW_BASE)).length,
      0,
      `${name}: must reject before downloading any blob`,
    );
  }

  // Exact boundary: MAX_FILES (100) files and exact MAX_TOTAL_BYTES (2 MiB) are accepted.
  const boundaryRoot = tempRoot(t);
  /** @type {Record<string, string | Uint8Array>} */
  const maxFileContents = { 'SKILL.md': 'ok\n' };
  const remainingBytes = MAX_TOTAL_BYTES - 3;
  for (let i = 1; i < MAX_FILES; i += 1) {
    const size = i === MAX_FILES - 1 ? remainingBytes - (MAX_FILES - 2) : 1;
    maxFileContents[`f-${String(i).padStart(3, '0')}.bin`] = Buffer.alloc(size, 0x61);
  }
  const boundarySnap = makeSnapshot(COMMIT_1, maxFileContents);
  assert.equal(boundarySnap.files.length, MAX_FILES);
  assert.equal(boundarySnap.totalBytes, MAX_TOTAL_BYTES);
  const boundaryResult = await ensure(boundaryRoot, { fetchImpl: mockUpstream(boundarySnap).fetchImpl });
  assert.equal(boundaryResult.state, 'ready');
  assert.equal(boundaryResult.files.length, MAX_FILES);
  assert.equal(boundaryResult.totalBytes, MAX_TOTAL_BYTES);
});

test('ensure rejects bad commit JSON, oversized responses, bad blob sizes, and git blob SHA-1 mismatches', async (t) => {
  const target = V1.files[V1.files.length - 1];
  /** @type {[string, Parameters<typeof mockUpstream>[1], RegExp][]} */
  const cases = [
    ['unexpected 304 without valid cache', { onCommit: () => new Response(null, { status: 304 }) }, /HTTP 304 without a valid local cache/],
    ['invalid commit SHA', { onCommit: () => Response.json({ sha: 'not-a-sha' }) }, /valid 40-character commit SHA/],
    ['malformed commit JSON', { onCommit: () => new Response('{bad json', { status: 200 }) }, /not valid JSON/],
    ['oversized commit JSON', { onCommit: () => new Response('x'.repeat(256 * 1024 + 10), { status: 200 }) }, /exceeded 262144 bytes/],
    ['longer blob body', { onRaw: ({ file }) => (file === target.path ? new Response(Buffer.concat([target.bytes, Buffer.from('!')])) : undefined) }, /received more than/],
    ['truncated blob body', { onRaw: ({ file }) => (file === target.path ? new Response(target.bytes.subarray(1)) : undefined) }, /expected .* received/],
    ['same size wrong SHA-1', { onRaw: ({ file }) => (file === target.path ? new Response(Buffer.alloc(target.size)) : undefined) }, /does not match expected git blob/],
    ['HTTP 404 on blob', { onRaw: ({ file }) => (file === target.path ? new Response('gone', { status: 404 }) : undefined) }, /HTTP 404/],
  ];

  for (const [name, overrides, pattern] of cases) {
    const root = tempRoot(t);
    await assert.rejects(ensure(root, { fetchImpl: mockUpstream(V1, overrides).fetchImpl }), {
      mutation: 'none',
      message: pattern,
    }, name);
    assert.equal(status(root).state, 'missing', name);
    assert.deepEqual(cacheEntries(root), [], name);
  }

  // Zero-byte files and URL-encoded path segments work cleanly.
  const specialRoot = tempRoot(t);
  const specialSnap = makeSnapshot(COMMIT_1, {
    'SKILL.md': '# Skill\n',
    'rules/empty.md': '',
    'rules/my file#1.md': '# Encoded\n',
  });
  const specialUpstream = mockUpstream(specialSnap);
  const specialRes = await ensure(specialRoot, { fetchImpl: specialUpstream.fetchImpl });
  assert.equal(specialRes.state, 'ready');
  assert.ok(specialUpstream.calls.some((call) => call.url.endsWith('/skills/shadcn/rules/my%20file%231.md')));
  assert.equal(fs.readFileSync(path.join(destination(specialRoot), 'rules', 'empty.md')).length, 0);
  assert.equal(fs.readFileSync(path.join(destination(specialRoot), 'rules', 'my file#1.md'), 'utf8'), '# Encoded\n');
});

test('stale-fallback keeps valid cache untouched on offline, timeout, 403/429/5xx, and invalid upstream; broken or missing cache fails', async (t) => {
  const root = tempRoot(t);
  let clock = Date.parse('2026-12-12T21:00:00.000Z');
  const initial = await ensure(root, { fetchImpl: mockUpstream(V1).fetchImpl, now: () => clock });
  const initialMetaBytes = fs.readFileSync(metaPath(root));
  clock += DEFAULT_TTL_MS + 1000;

  const collidingDirUpstream = mockUpstream(V2, {
    onTree: () =>
      Response.json({
        sha: ROOT_TREE_2,
        truncated: false,
        tree: [
          { path: 'skills/shadcn/SKILL.md', mode: '100644', type: 'blob', sha: V2.files[0].sha, size: V2.files[0].size },
          { path: 'skills/shadcn/Rules/a.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 5 },
          { path: 'skills/shadcn/rules/b.md', mode: '100644', type: 'blob', sha: 'b'.repeat(40), size: 5 },
        ],
      }),
  });

  /** @type {[string, typeof fetch, RegExp][]} */
  const failureModes = [
    [
      'offline network error',
      async () => {
        throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') });
      },
      /fetch failed \(getaddrinfo ENOTFOUND\)/,
    ],
    [
      'timeout error',
      async () => {
        throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      },
      /aborted due to timeout/,
    ],
    ['HTTP 403 rate limit', async () => new Response('rate limited', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }), /HTTP 403 \(rate limited\)/],
    ['HTTP 429 rate limit', async () => new Response('too many requests', { status: 429 }), /HTTP 429 \(rate limited\)/],
    ['HTTP 503 server error', async () => new Response('unavailable', { status: 503 }), /HTTP 503/],
    [
      'invalid upstream tree (missing SKILL.md)',
      mockUpstream(V2, {
        onTree: () => Response.json({ sha: ROOT_TREE_2, truncated: false, tree: [{ path: 'skills/shadcn/only.md', mode: '100644', type: 'blob', sha: 'a'.repeat(40), size: 2 }] }),
      }).fetchImpl,
      /missing required SKILL\.md/,
    ],
    [
      'invalid upstream tree (case-insensitive directory collision)',
      collidingDirUpstream.fetchImpl,
      /colliding paths/,
    ],
    [
      'corrupt upstream blob SHA-1',
      mockUpstream(V2, {
        onRaw: ({ file }) => (file === 'SKILL.md' ? new Response(Buffer.alloc(V2.files[0].size)) : undefined),
      }).fetchImpl,
      /does not match expected git blob/,
    ],
  ];

  for (const [name, fetchImpl, pattern] of failureModes) {
    const fallback = await ensure(root, { fetchImpl, now: () => clock });
    assert.equal(fallback.state, 'ready', name);
    assert.equal(fallback.refresh, 'stale-fallback', name);
    assert.match(fallback.fallbackReason ?? '', pattern, name);
    assert.equal(fallback.source.commit, COMMIT_1, name);
    assert.equal(fallback.digest, initial.digest, name);
    assert.deepEqual(fs.readFileSync(metaPath(root)), initialMetaBytes, `${name}: metadata untouched`);
    for (const file of V1.files) {
      assert.deepEqual(fs.readFileSync(path.join(destination(root), ...file.path.split('/'))), file.bytes, name);
    }
    assert.deepEqual(cacheEntries(root), ['.gitignore', 'shadcn', 'shadcn-meta.json'], name);
  }
  assert.equal(
    collidingDirUpstream.calls.filter((call) => call.url.startsWith(RAW_BASE)).length,
    0,
    'directory collision rejected before downloading any raw blob',
  );

  // A corrupted (`different`) local cache MUST NOT return stale-fallback when offline;
  // when upstream is reachable it repairs itself cleanly (`refresh: 'updated'`).
  fs.writeFileSync(path.join(destination(root), 'SKILL.md'), 'locally corrupted\n');
  assert.equal(status(root).state, 'different');
  await assert.rejects(ensure(root, { fetchImpl: failureModes[0][1], now: () => clock }), {
    mutation: 'none',
    message: /ENOTFOUND/,
  });
  const repaired = await ensure(root, { fetchImpl: mockUpstream(V1).fetchImpl, now: () => clock });
  assert.equal(repaired.state, 'ready');
  assert.equal(repaired.refresh, 'updated');
  assert.equal(repaired.previousCommit, undefined, 'same-commit repair has no previousCommit');
  assert.equal(repaired.digest, initial.digest);
});

test('atomic swap restores previous cache and metadata on rename failure, reports moved on restore failure, and warns on backup cleanup failure', async (t) => {
  const root = tempRoot(t);
  let clock = Date.parse('2026-12-12T21:00:00.000Z');
  const first = await ensure(root, { fetchImpl: mockUpstream(V1).fetchImpl, now: () => clock });
  const v1MetaBytes = fs.readFileSync(metaPath(root));
  clock += DEFAULT_TTL_MS + 1000;

  const realRename = fs.renameSync;
  let mode = /** @type {'fail-staging' | 'fail-meta' | 'fail-both' | 'pass'} */ ('fail-staging');
  t.mock.method(fs, 'renameSync', (/** @type {fs.PathLike} */ from, /** @type {fs.PathLike} */ to) => {
    const name = path.basename(String(from));
    if (mode === 'fail-staging' && name.startsWith('.shadcn-staging-')) {
      throw Object.assign(new Error(`EPERM: simulated rename of ${name}`), { code: 'EPERM' });
    }
    if (mode === 'fail-meta' && name.startsWith('.shadcn-meta-')) {
      throw Object.assign(new Error(`EPERM: simulated rename of ${name}`), { code: 'EPERM' });
    }
    if (mode === 'fail-both' && (name.startsWith('.shadcn-staging-') || name.startsWith('.shadcn-backup-'))) {
      throw Object.assign(new Error(`EPERM: simulated rename of ${name}`), { code: 'EPERM' });
    }
    return realRename(from, to);
  });

  // 1. Staging -> destination rename fails -> restored.
  await assert.rejects(ensure(root, { fetchImpl: mockUpstream(V2).fetchImpl, now: () => clock }), {
    mutation: 'restored',
    message: /simulated rename of \.shadcn-staging-/,
  });
  assert.equal(status(root).digest, first.digest);
  assert.deepEqual(fs.readFileSync(metaPath(root)), v1MetaBytes);
  assert.deepEqual(cacheEntries(root), ['.gitignore', 'shadcn', 'shadcn-meta.json']);

  // 2. Temp-meta -> metaPath rename fails -> restored (directory and metadata both intact).
  mode = 'fail-meta';
  await assert.rejects(ensure(root, { fetchImpl: mockUpstream(V2).fetchImpl, now: () => clock }), {
    mutation: 'restored',
    message: /simulated rename of \.shadcn-meta-/,
  });
  assert.equal(status(root).digest, first.digest);
  assert.deepEqual(fs.readFileSync(metaPath(root)), v1MetaBytes);
  assert.deepEqual(cacheEntries(root), ['.gitignore', 'shadcn', 'shadcn-meta.json']);

  // 3. Both swap and restore fail -> moved, naming exact backup path holding V1 files.
  mode = 'fail-both';
  await assert.rejects(ensure(root, { fetchImpl: mockUpstream(V2).fetchImpl, now: () => clock }), {
    mutation: 'moved',
    message: /restoring the previous copy also failed .* it is at \.dude\/cache\/\.shadcn-backup-/,
  });
  const backupName = cacheEntries(root).find((entry) => entry.startsWith('.shadcn-backup-'));
  assert.ok(backupName);
  for (const file of V1.files) {
    assert.deepEqual(fs.readFileSync(path.join(cacheDir(root), backupName, ...file.path.split('/'))), file.bytes);
  }

  // 4. First-time install meta rename failure rolls back the newly renamed destination (`mutation: 'none'`).
  const freshRoot = tempRoot(t);
  mode = 'fail-meta';
  await assert.rejects(ensure(freshRoot, { fetchImpl: mockUpstream(V1).fetchImpl, now: () => clock }), {
    mutation: 'none',
    message: /simulated rename of \.shadcn-meta-/,
  });
  assert.equal(status(freshRoot).state, 'missing');
  assert.deepEqual(cacheEntries(freshRoot), ['.gitignore']);

  // 5. Backup deletion failure after successful swap emits a warning naming the leftover backup.
  mode = 'pass';
  const warnRoot = tempRoot(t);
  await ensure(warnRoot, { fetchImpl: mockUpstream(V1).fetchImpl, now: () => clock - DEFAULT_TTL_MS - 1000 });
  const realRm = fs.rmSync;
  t.mock.method(fs, 'rmSync', (/** @type {fs.PathLike} */ target, /** @type {fs.RmOptions | undefined} */ opts) => {
    if (path.basename(String(target)).startsWith('.shadcn-backup-')) {
      throw Object.assign(new Error('EBUSY: simulated locked backup'), { code: 'EBUSY' });
    }
    return realRm(target, opts);
  });
  const warned = await ensure(warnRoot, { fetchImpl: mockUpstream(V2).fetchImpl, now: () => clock });
  assert.equal(warned.state, 'ready');
  assert.equal(warned.refresh, 'updated');
  assert.match(warned.warning ?? '', /could not delete \.dude\/cache\/\.shadcn-backup-.*EBUSY/);
});

test('ensure without fetch refuses naming Node.js 24 minimum and writes nothing', async (t) => {
  const root = tempRoot(t);
  await assert.rejects(ensure(root, { fetchImpl: /** @type {any} */ (undefined) }), {
    mutation: 'none',
    message: 'fetch is unavailable; use Node.js 24 or later',
  });
  assert.equal(status(root).state, 'missing');
  assert.equal(fs.existsSync(path.join(root, '.dude')), false);
});

test('status reports ready, missing/changed/extra differences, invalid metadata, and ignores empty directories', async (t) => {
  const root = tempRoot(t);
  const installed = await ensure(root, { fetchImpl: mockUpstream(V1).fetchImpl });

  // Empty directories do not affect readiness or digest.
  fs.mkdirSync(path.join(destination(root), 'empty', 'nested'), { recursive: true });
  assert.equal(status(root).state, 'ready');
  assert.equal(status(root).digest, installed.digest);

  // Extra, changed (same size different bytes), and missing files.
  fs.mkdirSync(path.join(destination(root), 'notes'));
  fs.writeFileSync(path.join(destination(root), 'notes', 'extra.md'), 'mine\n');
  const formsPath = path.join(destination(root), 'rules', 'forms.md');
  fs.writeFileSync(formsPath, '# forms\n'); // same length as '# Forms\n', different bytes
  fs.rmSync(path.join(destination(root), 'assets', 'mark.png'));

  const diff = status(root);
  assert.equal(diff.state, 'different');
  assert.deepEqual(diff.missing, ['assets/mark.png']);
  assert.deepEqual(diff.changed, ['rules/forms.md']);
  assert.deepEqual(diff.extra, ['notes/extra.md']);
  assert.match(diff.digest ?? '', /^sha256:[0-9a-f]{64}$/);
  assert.notEqual(diff.digest, installed.digest);

  // Invalid or missing metadata still computes directory digest and lists scanned paths in `extra`.
  const collidingDirMeta = JSON.stringify({
    version: 1,
    source: {
      repository: UPSTREAM.repository,
      branch: UPSTREAM.branch,
      path: UPSTREAM.path,
      commit: COMMIT_1,
      url: `https://github.com/shadcn-ui/ui/tree/${COMMIT_1}/skills/shadcn`,
    },
    etag: null,
    lastCheckedAt: '2026-12-12T21:00:00.000Z',
    updatedAt: '2026-12-12T21:00:00.000Z',
    totalBytes: 15,
    files: [
      { path: 'Rules/a.md', sha: 'a'.repeat(40), size: 5 },
      { path: 'SKILL.md', sha: 'b'.repeat(40), size: 5 },
      { path: 'rules/b.md', sha: 'c'.repeat(40), size: 5 },
    ],
  });
  for (const invalidMeta of [
    null,
    '{bad json',
    JSON.stringify({ version: 2 }),
    JSON.stringify({ version: 1, source: { repository: 'other/repo' } }),
    collidingDirMeta,
  ]) {
    if (invalidMeta === null) fs.rmSync(metaPath(root), { force: true });
    else fs.writeFileSync(metaPath(root), invalidMeta, 'utf8');
    const st = status(root);
    assert.equal(st.state, 'different');
    assert.equal(st.reason, 'cache metadata is missing or invalid');
    assert.equal(st.digest, diff.digest);
    assert.equal(st.source.commit, null);
    assert.deepEqual(st.extra, ['SKILL.md', 'notes/extra.md', 'rules/forms.md', 'rules/old-only.md']);
  }
});

test('symlinks and wrong entry types along .dude cache paths make status unsafe and are refused by ensure and remove', async (t) => {
  /** @type {[string, (root: string, outside: string) => void, string][]} */
  const hazards = [
    ['.dude symlink', (root, outside) => fs.symlinkSync(outside, path.join(root, '.dude'), 'junction'), '.dude is a symbolic link'],
    ['.dude regular file', (root) => fs.writeFileSync(path.join(root, '.dude'), 'not a dir'), '.dude is not a directory'],
    [
      '.dude/cache symlink',
      (root, outside) => {
        fs.mkdirSync(path.join(root, '.dude'));
        fs.symlinkSync(outside, cacheDir(root), 'junction');
      },
      `${CACHE_DIR} is a symbolic link`,
    ],
    [
      '.dude/cache regular file',
      (root) => {
        fs.mkdirSync(path.join(root, '.dude'));
        fs.writeFileSync(cacheDir(root), 'not a dir');
      },
      `${CACHE_DIR} is not a directory`,
    ],
    [
      '.dude/cache/.gitignore symlink',
      (root, outside) => {
        fs.mkdirSync(cacheDir(root), { recursive: true });
        fs.symlinkSync(path.join(outside, 'keep.md'), gitignorePath(root));
      },
      `${GITIGNORE_PATH} is a symbolic link`,
    ],
    [
      '.dude/cache/.gitignore directory',
      (root) => {
        fs.mkdirSync(gitignorePath(root), { recursive: true });
      },
      `${GITIGNORE_PATH} is not a regular file`,
    ],
    [
      '.dude/cache/shadcn-meta.json symlink',
      (root, outside) => {
        fs.mkdirSync(cacheDir(root), { recursive: true });
        fs.symlinkSync(path.join(outside, 'keep.md'), metaPath(root));
      },
      `${META_PATH} is a symbolic link`,
    ],
    [
      '.dude/cache/shadcn-meta.json directory',
      (root) => {
        fs.mkdirSync(metaPath(root), { recursive: true });
      },
      `${META_PATH} is not a regular file`,
    ],
    [
      '.dude/cache/shadcn symlink',
      (root, outside) => {
        fs.mkdirSync(cacheDir(root), { recursive: true });
        fs.symlinkSync(outside, destination(root), 'junction');
      },
      `${DESTINATION} is a symbolic link`,
    ],
    [
      '.dude/cache/shadcn regular file',
      (root) => {
        fs.mkdirSync(cacheDir(root), { recursive: true });
        fs.writeFileSync(destination(root), 'not a dir');
      },
      `${DESTINATION} is not a directory`,
    ],
    [
      'nested symlink inside .dude/cache/shadcn',
      (root, outside) => {
        fs.mkdirSync(destination(root), { recursive: true });
        fs.symlinkSync(outside, path.join(destination(root), 'linked'), 'junction');
      },
      `${DESTINATION}/linked is a symbolic link`,
    ],
  ];

  for (const [name, setupHazard, expectedReason] of hazards) {
    const root = tempRoot(t);
    const outside = path.join(root, 'outside');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'keep.md'), 'keep\n');
    setupHazard(root, outside);

    const st = status(root);
    assert.equal(st.state, 'unsafe', name);
    assert.equal(st.reason, expectedReason, name);
    assert.equal(st.digest, null, name);

    const upstream = mockUpstream(V1);
    await assert.rejects(ensure(root, { fetchImpl: upstream.fetchImpl }), {
      mutation: 'none',
      message: new RegExp(expectedReason.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    }, name);
    assert.equal(upstream.calls.length, 0, `${name}: zero fetch calls on unsafe destination`);

    assert.throws(() => remove(root, { expect: NO_MATCH }), { mutation: 'none', message: /is unsafe/ }, name);
    assert.equal(fs.readFileSync(path.join(outside, 'keep.md'), 'utf8'), 'keep\n', `${name}: outside untouched`);
  }
});

test('remove deletes cache and metadata only for matching digest and preserves .dude/cache/.gitignore', async (t) => {
  const root = tempRoot(t);
  assert.throws(() => remove(root, { expect: NO_MATCH }), { mutation: 'none', message: /does not exist/ });

  const installed = await ensure(root, { fetchImpl: mockUpstream(V1).fetchImpl });
  assert.throws(() => remove(root, { expect: '' }), { mutation: 'none', message: /expected digest/ });
  assert.throws(() => remove(root, { expect: NO_MATCH }), { mutation: 'none', message: /not the expected/ });
  assert.equal(status(root).digest, installed.digest);

  const removed = remove(root, { expect: installed.digest ?? undefined });
  assert.equal(removed.state, 'missing');
  assert.equal(removed.digest, null);
  assert.equal(fs.existsSync(destination(root)), false);
  assert.equal(fs.existsSync(metaPath(root)), false);
  assert.equal(fs.readFileSync(gitignorePath(root), 'utf8'), '*\n', '.dude/cache/.gitignore preserved');
  assert.deepEqual(cacheEntries(root), ['.gitignore']);

  // Also removes a `different` cache whose metadata is missing using the digest from `status()`.
  await ensure(root, { fetchImpl: mockUpstream(V1).fetchImpl });
  fs.rmSync(metaPath(root));
  const broken = status(root);
  assert.equal(broken.state, 'different');
  assert.ok(broken.digest);
  const removedBroken = remove(root, { expect: broken.digest });
  assert.equal(removedBroken.state, 'missing');
  assert.equal(fs.existsSync(destination(root)), false);

  // Backup cleanup failure after rename attaches a warning naming the leftover folder.
  const warnRoot = tempRoot(t);
  const warnInstalled = await ensure(warnRoot, { fetchImpl: mockUpstream(V1).fetchImpl });
  const realRm = fs.rmSync;
  t.mock.method(fs, 'rmSync', (/** @type {fs.PathLike} */ target, /** @type {fs.RmOptions | undefined} */ opts) => {
    if (path.basename(String(target)).startsWith('.shadcn-backup-')) {
      throw Object.assign(new Error('EBUSY: simulated locked backup'), { code: 'EBUSY' });
    }
    return realRm(target, opts);
  });
  const warnRemoved = remove(warnRoot, { expect: warnInstalled.digest ?? undefined });
  assert.equal(warnRemoved.state, 'missing');
  assert.match(warnRemoved.warning ?? '', /could not delete \.dude\/cache\/\.shadcn-backup-.*EBUSY/);
});

test('remove reports none on initial rename failure, restores cache on metadata delete failure, and reports moved on restore failure', async (t) => {
  const root = tempRoot(t);
  const installed = await ensure(root, { fetchImpl: mockUpstream(V1).fetchImpl });
  const v1MetaBytes = fs.readFileSync(metaPath(root));
  const digest = installed.digest ?? undefined;

  const realRename = fs.renameSync;
  const realRm = fs.rmSync;
  let mode = /** @type {'fail-initial-rename' | 'fail-meta-rm' | 'fail-meta-rm-and-restore'} */ ('fail-initial-rename');

  t.mock.method(fs, 'renameSync', (/** @type {fs.PathLike} */ from, /** @type {fs.PathLike} */ to) => {
    const fromPath = String(from);
    if (mode === 'fail-initial-rename' && fromPath === destination(root)) {
      throw Object.assign(new Error('EPERM: simulated rename of destination'), { code: 'EPERM' });
    }
    if (mode === 'fail-meta-rm-and-restore' && path.basename(fromPath).startsWith('.shadcn-backup-')) {
      throw Object.assign(new Error('EACCES: simulated restore failure'), { code: 'EACCES' });
    }
    return realRename(from, to);
  });

  t.mock.method(fs, 'rmSync', (/** @type {fs.PathLike} */ target, /** @type {fs.RmOptions | undefined} */ opts) => {
    if ((mode === 'fail-meta-rm' || mode === 'fail-meta-rm-and-restore') && String(target) === metaPath(root)) {
      throw Object.assign(new Error('EPERM: simulated rmSync of shadcn-meta.json'), { code: 'EPERM' });
    }
    return realRm(target, opts);
  });

  // 1. Initial rename fails -> SetupError with mutation: 'none', cache and metadata untouched.
  assert.throws(() => remove(root, { expect: digest }), {
    name: 'SetupError',
    mutation: 'none',
    message: /EPERM: simulated rename of destination/,
  });
  assert.equal(status(root).state, 'ready');
  assert.equal(status(root).digest, installed.digest);
  assert.deepEqual(fs.readFileSync(metaPath(root)), v1MetaBytes);
  assert.deepEqual(cacheEntries(root), ['.gitignore', 'shadcn', 'shadcn-meta.json']);

  // 2. Metadata delete fails, restore succeeds -> SetupError with mutation: 'restored', cache intact.
  mode = 'fail-meta-rm';
  assert.throws(() => remove(root, { expect: digest }), {
    name: 'SetupError',
    mutation: 'restored',
    message: /EPERM: simulated rmSync of shadcn-meta\.json/,
  });
  assert.equal(status(root).state, 'ready');
  assert.equal(status(root).digest, installed.digest);
  assert.deepEqual(fs.readFileSync(metaPath(root)), v1MetaBytes);
  for (const file of V1.files) {
    assert.deepEqual(fs.readFileSync(path.join(destination(root), ...file.path.split('/'))), file.bytes);
  }
  assert.deepEqual(cacheEntries(root), ['.gitignore', 'shadcn', 'shadcn-meta.json']);

  // 3. Metadata delete fails and restore rename fails -> SetupError with mutation: 'moved', backup holds V1 files.
  mode = 'fail-meta-rm-and-restore';
  assert.throws(() => remove(root, { expect: digest }), {
    name: 'SetupError',
    mutation: 'moved',
    message: /EPERM: simulated rmSync of shadcn-meta\.json; restoring the previous copy also failed \(EACCES: simulated restore failure\); it is at \.dude\/cache\/\.shadcn-backup-/,
  });
  assert.equal(fs.existsSync(destination(root)), false);
  assert.equal(fs.existsSync(metaPath(root)), true);
  const backupName = cacheEntries(root).find((entry) => entry.startsWith('.shadcn-backup-'));
  assert.ok(backupName, 'backup directory remains beside cache');
  for (const file of V1.files) {
    assert.deepEqual(fs.readFileSync(path.join(cacheDir(root), backupName, ...file.path.split('/'))), file.bytes);
  }
});

test('loopback HTTP server with real fetch verifies install, ETag 304, redirect refusal, and real timeout fallback', async (t) => {
  let mode = /** @type {'normal' | 'redirect-api' | 'redirect-raw' | 'stall'} */ ('normal');
  const server = http.createServer((request, response) => {
    const reqUrl = new URL(String(request.url), 'http://127.0.0.1');
    if (mode === 'stall') {
      // Hold connection open so AbortSignal.timeout triggers deterministically.
      return;
    }
    if (reqUrl.pathname === '/api/repos/shadcn-ui/ui/commits/main') {
      if (mode === 'redirect-api') {
        response.writeHead(302, { location: '/elsewhere' }).end();
        return;
      }
      if (request.headers['if-none-match'] === V1.etag) {
        response.writeHead(304, { etag: String(V1.etag) }).end();
        return;
      }
      response
        .writeHead(200, { 'content-type': 'application/json', etag: String(V1.etag) })
        .end(JSON.stringify({ sha: V1.commit, commit: { tree: { sha: V1.treeSha } } }));
      return;
    }
    if (reqUrl.pathname === `/api/repos/shadcn-ui/ui/git/trees/${COMMIT_1}`) {
      response
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ sha: V1.treeSha, truncated: false, tree: V1.rootTreeEntries }));
      return;
    }
    const rawPrefix = `/raw/shadcn-ui/ui/${COMMIT_1}/skills/shadcn/`;
    if (reqUrl.pathname.startsWith(rawPrefix)) {
      const file = reqUrl.pathname.slice(rawPrefix.length).split('/').map(decodeURIComponent).join('/');
      if (mode === 'redirect-raw' && file === 'SKILL.md') {
        response.writeHead(302, { location: '/raw/other' }).end();
        return;
      }
      const found = V1.files.find((candidate) => candidate.path === file);
      response.writeHead(found ? 200 : 404).end(found?.bytes);
      return;
    }
    response.writeHead(404).end('not found');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });

  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  /** @type {typeof fetch} */
  const loopbackFetch = (input, init) => {
    const rewritten = String(input)
      .replace('https://api.github.com/', `http://127.0.0.1:${port}/api/`)
      .replace('https://raw.githubusercontent.com/', `http://127.0.0.1:${port}/raw/`);
    return fetch(rewritten, init);
  };

  // 1. Full install + ETag 304 over real HTTP.
  const root = tempRoot(t);
  const installed = await ensure(root, { fetchImpl: loopbackFetch });
  assert.equal(installed.state, 'ready');
  assert.equal(installed.refresh, 'installed');
  assert.equal(installed.digest, expectedDigest(V1.files));

  const revalidated = await ensure(root, { force: true, fetchImpl: loopbackFetch });
  assert.equal(revalidated.state, 'ready');
  assert.equal(revalidated.refresh, 'not-modified');

  // 2. Redirect refusal on raw blob and on API commit (missing cache fails with mutation: 'none').
  mode = 'redirect-raw';
  const redirRawRoot = tempRoot(t);
  await assert.rejects(ensure(redirRawRoot, { fetchImpl: loopbackFetch }), {
    mutation: 'none',
    message: /could not download SKILL\.md: fetch failed/,
  });
  assert.equal(status(redirRawRoot).state, 'missing');

  mode = 'redirect-api';
  const redirApiRoot = tempRoot(t);
  await assert.rejects(ensure(redirApiRoot, { fetchImpl: loopbackFetch }), {
    mutation: 'none',
    message: /could not check upstream commit: fetch failed/,
  });
  assert.equal(status(redirApiRoot).state, 'missing');

  // 3. Real AbortSignal.timeout triggers stale-fallback on valid cache and failure on missing cache.
  mode = 'stall';
  const timedOutFallback = await ensure(root, { force: true, fetchImpl: loopbackFetch, timeoutMs: 50 });
  assert.equal(timedOutFallback.state, 'ready');
  assert.equal(timedOutFallback.refresh, 'stale-fallback');
  assert.match(timedOutFallback.fallbackReason ?? '', /aborted|timeout/i);

  const timedOutMissing = tempRoot(t);
  await assert.rejects(ensure(timedOutMissing, { fetchImpl: loopbackFetch, timeoutMs: 50 }), {
    mutation: 'none',
    message: /aborted|timeout/i,
  });
});

test('CLI status, ensure, remove, and exit codes 0/1/2 work cleanly in human and JSON modes', async (t) => {
  const root = tempRoot(t);

  // `status` on missing cache (offline, read-only).
  const missingJson = runCli(['status', '--root', root, '--json']);
  assert.equal(missingJson.status, 0, missingJson.stderr);
  const missingOut = JSON.parse(missingJson.stdout);
  assert.equal(missingOut.ok, true);
  assert.equal(missingOut.state, 'missing');
  assert.equal(missingOut.destination, DESTINATION);
  assert.equal(missingOut.digest, null);

  const missingHuman = runCli(['status', '--root', root]);
  assert.equal(missingHuman.status, 0, missingHuman.stderr);
  assert.match(missingHuman.stdout, /^state: missing$/m);
  assert.match(missingHuman.stdout, /^destination: \.dude\/cache\/shadcn$/m);

  // `ensure` offline on missing cache fails with exit 2 (using --import offline fetch stub).
  const offlinePreload = "globalThis.fetch = async () => { throw new TypeError('offline'); };";
  const failMissing = runCli(['ensure', '--root', root, '--json'], { preload: offlinePreload });
  assert.equal(failMissing.status, 2);
  assert.deepEqual(JSON.parse(failMissing.stdout), {
    ok: false,
    error: 'could not check upstream commit: offline',
    mutation: 'none',
  });

  // Populate cache programmatically, then exercise CLI `ensure` TTL hit (zero network) and `--force` stale-fallback.
  const populated = await ensure(root, { fetchImpl: mockUpstream(V1).fetchImpl });
  const ttlJson = runCli(['ensure', '--root', root, '--json'], { preload: offlinePreload });
  assert.equal(ttlJson.status, 0, ttlJson.stderr);
  const ttlOut = JSON.parse(ttlJson.stdout);
  assert.equal(ttlOut.ok, true);
  assert.equal(ttlOut.state, 'ready');
  assert.equal(ttlOut.refresh, 'cached-ttl');
  assert.equal(ttlOut.digest, populated.digest);

  const fallbackJson = runCli(['ensure', '--force', '--root', root, '--json'], { preload: offlinePreload });
  assert.equal(fallbackJson.status, 0, fallbackJson.stderr);
  const fallbackOut = JSON.parse(fallbackJson.stdout);
  assert.equal(fallbackOut.ok, true);
  assert.equal(fallbackOut.state, 'ready');
  assert.equal(fallbackOut.refresh, 'stale-fallback');
  assert.match(fallbackOut.fallbackReason, /offline/);

  const fallbackHuman = runCli(['ensure', '--force', '--root', root], { preload: offlinePreload });
  assert.equal(fallbackHuman.status, 0, fallbackHuman.stderr);
  assert.match(fallbackHuman.stdout, /^\[WARN\] stale-fallback \.dude\/cache\/shadcn:/m);

  // CLI `remove --expect <digest>` deletes cache cleanly.
  const removed = runCli(['remove', '--expect', String(populated.digest), '--root', root]);
  assert.equal(removed.status, 0, removed.stderr);
  assert.match(removed.stdout, /^\[OK\] removed \.dude\/cache\/shadcn\nstate: missing\n/);
  assert.equal(fs.existsSync(destination(root)), false);
  assert.equal(fs.existsSync(metaPath(root)), false);

  // Usage errors -> exit 1 (human and JSON), including retired `install`.
  for (const args of [
    [],
    ['bogus'],
    ['install'],
    ['status', '--bogus'],
    ['status', '--force'],
    ['status', '--expect', NO_MATCH],
    ['status', '--root'],
    ['status', 'extra'],
    ['ensure', '--expect', NO_MATCH],
    ['remove'],
    ['remove', '--force', '--expect', NO_MATCH],
  ]) {
    const run = runCli([...args, '--root', root]);
    assert.equal(run.status, 1, `${args.join(' ')}: ${run.stderr}`);
    assert.match(run.stderr, /^\[FAIL\] .*\nusage:/, args.join(' '));
  }

  const usageJson = runCli(['remove', '--root', root, '--json']);
  assert.equal(usageJson.status, 1);
  assert.deepEqual(JSON.parse(usageJson.stdout), {
    ok: false,
    error: 'remove needs --expect <digest>',
    mutation: 'none',
  });

  // Refusals -> exit 2 (human and JSON).
  const refusedJson = runCli(['remove', '--expect', NO_MATCH, '--root', root, '--json']);
  assert.equal(refusedJson.status, 2);
  assert.deepEqual(JSON.parse(refusedJson.stdout), {
    ok: false,
    error: '.dude/cache/shadcn does not exist',
    mutation: 'none',
  });
  const refusedHuman = runCli(['remove', '--expect', NO_MATCH, '--root', root]);
  assert.equal(refusedHuman.status, 2);
  assert.equal(refusedHuman.stderr, '[FAIL] .dude/cache/shadcn does not exist (nothing changed)\n');

  const missingRoot = runCli(['status', '--root', path.join(root, 'does-not-exist'), '--json']);
  assert.equal(missingRoot.status, 2);
  assert.match(JSON.parse(missingRoot.stdout).error, /root is not a directory/);
});
