// @ts-check
/**
 * Tests for the Dude canvas workspace server — loopback binding, the closed
 * route allowlist, cross-origin refusal, idempotent open by `instanceId`, and
 * cleanup on close. The SDK canvas plumbing itself is not retested here.
 */
import { after, test as registerTest } from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { fork, spawnSync } from 'node:child_process';
import nodeCrypto, { createHash, randomUUID } from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  ASSET_ROUTES,
  REVIEW_ASSET_ROUTES,
  closeInstance,
  isTrustedRequest,
  openInstance,
} from './lib/canvas-server.mjs';
import { readNowProjection } from './lib/projection.mjs';
import { readInstallationRecord } from './lib/about.mjs';
import { createBundleUpgrade } from './lib/bundle-upgrade.mjs';
import { createGitHubSession } from './lib/github-session.mjs';
import { createNeedsYou, NEEDS_YOU_LIMITS } from './lib/needs-you.mjs';
import { createIntakeStagingStore } from './lib/new-work-intake.mjs';
import { nodeChildLaunch, readPacks, runPackAction, STOP_CONFIRM_MS, unresolvedSourceKey } from './lib/packs.mjs';
import { readProjectArtifacts } from './lib/project-artifacts.mjs';
import { cmdAdd, cmdStatus } from '../../skills/dude-compose/compose.mjs';
import { releaseCheckCommand } from '../../skills/dude-bundle-upgrade/lib/release-source.mjs';
import { buildRelease } from '../../../scripts/build-release.mjs';
import { renderDevelopmentBaseRelease } from '../../skills/dude-engine/lib/development-base-release.mjs';
import { PACK_SOURCES_PATH, describePackSources, readPackSources, serializePackSourcesDocument } from '../../skills/dude-engine/lib/pack-sources.mjs';
import { GitHubAccess } from '../../skills/dude-engine/lib/github-content.mjs';
import { serializeProfileDocument } from '../../skills/dude-engine/lib/profile.mjs';
import { CANDIDATE_DOCUMENT, CATALOG_GIT_HOME_ENV, CATALOG_REQUEST_ENV, CATALOG_STOP_MARKER } from './lib/catalog-reader.mjs';
import { addPackSource } from './lib/packs.mjs';

const REMOVED_PROOF_ROUTES = Object.freeze([
  '/__dude_i0/proof',
  '/__dude_i0/proof/abort',
]);
const BD_LIST_CALL = ['list', '--all', '--limit', '0', '--json'];
const EXTENSION_SOURCE_ROOT = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_SOURCE_ROOT = path.resolve(EXTENSION_SOURCE_ROOT, '../../skills/dude-engine');
const READER = fileURLToPath(new URL('./lib/catalog-reader.mjs', import.meta.url));
const PACKS_MODULE = new URL('./lib/packs.mjs', import.meta.url).href;
/** Every environment variable that names a home to the CLI's loader, to Git for Windows or to libcurl. */
const HOME_VARIABLES = Object.freeze(['HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH']);

/*
 * 085 App theme: serving `/` reads the one Canvas preference. Every server this
 * file starts, in this process or a child, reads it from this owned,
 * project-relative home until a case names its own, so no case reads or
 * writes the real user's choice. Teardown removes the folder.
 */
const PAGE_PREFERENCE_ROOT = fs.mkdtempSync(fileURLToPath(new URL('../../../.dude-canvas-test-085-', import.meta.url)));
process.env.COPILOT_HOME = path.join(PAGE_PREFERENCE_ROOT, 'copilot-home');
after(() => fs.rmSync(PAGE_PREFERENCE_ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));

/** The one test that a child run of this file registers when it runs a test alone (see `isolatedTest`). */
const ISOLATED_TEST_ENV = 'DUDE_CANVAS_ISOLATED_TEST';
const isolatedName = process.env[ISOLATED_TEST_ENV];
const TEST_SHARD = (() => {
  if (isolatedName !== undefined) return null;
  const raw = process.env.DUDE_TEST_SHARD;
  if (!raw) return null;
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(raw);
  if (!match) throw new Error(`Invalid DUDE_TEST_SHARD '${raw}': expected '<index>/<total>'`);
  const index = Number(match[1]);
  const total = Number(match[2]);
  if (index > total) throw new Error(`Invalid DUDE_TEST_SHARD '${raw}': index exceeds total`);
  return { index, total };
})();
let shardTestOrdinal = 0;
/** Register a test; a child run for one isolated test registers that test alone. @type {typeof registerTest} */
const test = /** @type {any} */ (isolatedName !== undefined
  ? (/** @type {string} */ name, /** @type {any[]} */ ...rest) => (name === isolatedName ? registerTest(name, ...rest) : undefined)
  : (/** @type {any[]} */ ...args) => {
    const ordinal = shardTestOrdinal++;
    if (TEST_SHARD && (ordinal % TEST_SHARD.total) !== (TEST_SHARD.index - 1)) return;
    return registerTest(...args);
  });

/*
 * The loopback GitHub stand-in that `offlineGitHub` sends readers to (see the
 * T008 section). It listens before any test is registered, and it holds no
 * reference on this process: every socket it still has is closed after the
 * last test.
 */
/** @type {Set<import('node:net').Socket>} */
const gitHubSockets = new Set();
const gitHubServer = http.createServer((request, response) => {
  answerGitHub(request, response).catch(() => { if (!response.headersSent) response.writeHead(500); response.end(); });
});
gitHubServer.on('connection', socket => { gitHubSockets.add(socket); socket.once('close', () => gitHubSockets.delete(socket)); });
await new Promise(resolve => gitHubServer.listen(0, '127.0.0.1', () => resolve(undefined)));
gitHubServer.unref();
const GITHUB_STAND_IN = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (gitHubServer.address()).port}`;
after(() => {
  for (const socket of gitHubSockets) socket.destroy();
  gitHubServer.close();
});

/** The explicit discovery read of the pack projection. The plain URL reads installed packs, sources and project rows and acquires no catalog. */
const DISCOVER = '/api/packs?discover=1';
/**
 * An installed row as the explicit discovery projects it: the Phase A fields plus
 * its key and, when no source matches its record, Unlisted provenance. Its
 * recorded files hold no README, so it has no documents.
 * @param {string} name @param {{ files: string[], source: any }} entry @param {Record<string, unknown>} [extra]
 */
const installedRow = (name, entry, extra = {}) => ({
  key: `pack:${name}`, name, installed: true, ...entry, description: null, use_cases: null, documents: [],
  sourceKey: null, provenance: 'unlisted', ...extra,
});
/** The Details document a `packFixture` catalog pack has: its pack.md text after the metadata header. @param {string} name */
const fixturePackDocument = name => ({ path: 'pack.md', text: `\n# ${name}\n` });

/**
 * Runs a real Node child at production's `bd` invocation boundary. `hold` keeps
 * that child alive until the test writes its PID-specific release marker.
 * @param {Array<{output?:unknown,exitCode?:number,hold?:boolean}>} [steps]
 */
function installBdFixture(steps = []) {
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-bd-'));
  const scriptPath = path.join(fixtureRoot, 'bd.cjs');
  const callsPath = path.join(fixtureRoot, 'calls.json');
  const children = new Set();
  const watchers = new Set();
  fs.writeFileSync(callsPath, '[]');
  const fixtureScript = [
    "const fs = require('node:fs');",
    `const callsPath = ${JSON.stringify(callsPath)};`,
    `const fixtureRoot = ${JSON.stringify(fixtureRoot)};`,
    'const releasePath = `${fixtureRoot}/release-${process.pid}`;',
    `const steps = ${JSON.stringify(steps)};`,
    'const calls = JSON.parse(fs.readFileSync(callsPath, "utf8"));',
    'calls.push({ args: process.argv.slice(2), pid: process.pid });',
    'const temporaryCallsPath = `${callsPath}.${process.pid}.tmp`;',
    'fs.writeFileSync(temporaryCallsPath, JSON.stringify(calls));',
    'fs.renameSync(temporaryCallsPath, callsPath);',
    'const step = steps[Math.min(calls.length - 1, Math.max(steps.length - 1, 0))] || {};',
    'let finished = false;',
    'let releaseWatcher = null;',
    'const finish = () => {',
    '  if (finished) return;',
    '  finished = true;',
    '  releaseWatcher?.close();',
    '  const output = typeof step.output === "string" ? step.output : JSON.stringify(step.output ?? []);',
    '  process.stdout.write(output);',
    '  process.exit(step.exitCode ?? 0);',
    '};',
    'if (step.hold) {',
    '  const released = () => { if (fs.existsSync(releasePath)) finish(); };',
    '  releaseWatcher = fs.watch(fixtureRoot, released);',
    '  released();',
    '}',
    'else finish();',
    '',
  ].join('\n');
  fs.writeFileSync(scriptPath, fixtureScript);

  return {
    get calls() {
      return JSON.parse(fs.readFileSync(callsPath, 'utf8'));
    },
    waitForCalls(count) {
      if (this.calls.length >= count) return Promise.resolve();
      return new Promise((resolve) => {
        const check = () => {
          if (this.calls.length >= count) {
            watcher.close();
            watchers.delete(watcher);
            resolve(undefined);
          }
        };
        const watcher = fs.watch(fixtureRoot, check);
        watchers.add(watcher);
        check();
      });
    },
    release(pid) {
      assert.ok([...children].some(child => child.pid === pid), 'release only an owned fixture child');
      fs.writeFileSync(path.join(fixtureRoot, `release-${pid}`), '');
    },
    /** @template T @param {() => Promise<T>} action */
    async run(action) {
      // Windows execFile cannot use the old PATH-first bd.cmd without a shell.
      // Map only this executable, leaving production's args/options, callback,
      // timeout and cancellation attached to the actual child. No PATH or
      // NODE_OPTIONS changes, shell shim or production injection API is needed.
      const originalExecFile = childProcess.execFile;
      childProcess.execFile = (file, args, options, callback) => {
        if (file !== 'bd') return originalExecFile(file, args, options, callback);
        const child = originalExecFile(process.execPath, [scriptPath, ...args], options, callback);
        children.add(child);
        child.once('close', () => children.delete(child));
        return child;
      };
      syncBuiltinESMExports();
      try {
        return await action();
      } finally {
        childProcess.execFile = originalExecFile;
        syncBuiltinESMExports();
        for (const watcher of watchers) watcher.close();
        await Promise.all([...children].map(child => new Promise(resolve => {
          child.once('close', () => resolve(undefined));
          child.kill('SIGKILL');
        })));
        fs.rmSync(fixtureRoot, { recursive: true, force: true });
      }
    },
  };
}

/**
 * Subscribe before dispatching an action and resolve when the child records a
 * call. This is a barrier, not a timed sleep.
 * @param {{waitForCalls:(count:number) => Promise<void>}} fixture
 * @param {number} count
 */
function waitForBdCalls(fixture, count) {
  return fixture.waitForCalls(count);
}

/** @returns {{ lines: string[], log: (message: string) => void }} */
function recorder() {
  /** @type {string[]} */
  const lines = [];
  return { lines, log: (message) => void lines.push(message) };
}

/** @param {string} root @param {string} number @param {string} slug */
function writeDraft(root, number, slug) {
  fs.mkdirSync(path.join(root, '.dude', 'ideas'), { recursive: true });
  fs.writeFileSync(path.join(root, `.dude/ideas/${number}-${slug}.md`), [
    '---',
    `title: ${slug}`,
    `slug: ${slug}`,
    'status: draft',
    'spec_path:',
    '---',
    '',
    '## Idea',
    '',
    `${slug} body.`,
    '',
  ].join('\n'));
}

/** @param {string} root @param {{ skipGit?: boolean }} [options] @returns {Map<string, Buffer>} */
function snapshotFiles(root, { skipGit = false } = {}) {
  /** @type {string[]} */
  const paths = [];
  /** @param {string} directory */
  const visit = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (skipGit && directory === root && entry.name === '.git') continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile()) paths.push(absolute);
      else assert.fail(`fixture has unsupported path type: ${absolute}`);
    }
  };
  visit(root);
  return new Map(paths.sort().map((absolute) => [
    path.relative(root, absolute),
    fs.readFileSync(absolute),
  ]));
}

/** A read-only bundle fixture; no pack lifecycle command prepares its profile. */
function packFixture() {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-packs-test-'));
  const environment = Object.fromEntries(['TEMP', 'TMP', 'TMPDIR'].map(key => [key, process.env[key]]));
  const scratch = path.join(temporary, 'scratch');
  fs.mkdirSync(scratch);
  for (const key of Object.keys(environment)) process.env[key] = scratch;
  const root = path.join(temporary, 'workspace');
  const profilePath = path.join(root, '.dude/metadata/profile.md');
  // The workspace catalog: the default `packs`, since the fixture's manifest names no packs_path.
  const library = path.join(root, 'packs');
  fs.mkdirSync(path.dirname(profilePath), { recursive: true });
  fs.mkdirSync(library, { recursive: true });
  const entry = (name, source = { type: 'local', location: '/recorded/catalog' }) => ({
    files: [`.github/agents/dude-pack-${name}-worker.agent.md`],
    source,
  });
  // Keep the fixture's recorded order; Compose's lifecycle serializer sorts it.
  const profile = installed => fs.writeFileSync(profilePath,
    `# Install Profile\n\n\`\`\`json\n${JSON.stringify({ installed }, null, 2)}\n\`\`\`\n`);
  const catalog = (names, directory = library) => {
    for (const name of names) {
      const pack = path.join(directory, name);
      fs.mkdirSync(pack, { recursive: true });
      fs.writeFileSync(path.join(pack, 'pack.md'), [
        '---', `name: ${name}`, `description: ${JSON.stringify(`${name} full description <script>inert()</script>`)}`,
        'use-cases: [writing, ui]', '---', '', `# ${name}`, '',
      ].join('\n'));
    }
  };
  return { temporary, root, library, profilePath, entry, profile, catalog,
    scratch,
    cleanup() {
      for (const [key, value] of Object.entries(environment)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      // A process that a test just stopped can keep its working directory, the
      // workspace, locked for a moment after it reports exit.
      fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    } };
}

/** Exercise Compose's configured remote-clone branch, without network access. */
function remotePackCatalog(fixture, names) {
  const repository = path.join(fixture.temporary, 'remote');
  fs.mkdirSync(repository);
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: repository, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return result.stdout.trim();
  };
  git('init', '-q', '-b', 'main');
  fixture.catalog(names, path.join(repository, 'packs'));
  git('add', '-A');
  git('-c', 'user.email=fixture@example.test', '-c', 'user.name=Canvas Fixture', 'commit', '-qm', 'catalog fixture');
  const source = pathToFileURL(repository).href;
  fs.rmSync(fixture.library, { recursive: true });
  fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
    `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: source, source_ref: 'main' })}\n\`\`\`\n`);
  return { repository, source, git };
}

/** @param {string|Buffer} value */
const packRevision = value => `sha256:${createHash('sha256').update(value).digest('hex')}`;

/** Package only Compose's existing projection dependencies into owned scratch. */
function packEngineFixture() {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const write = (relative, content) => {
    const target = path.join(fixture.root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  };
  for (const name of ['agent-model-map.mjs', 'agent-projection.mjs']) {
    write(`.github/skills/dude-engine/lib/${name}`, fs.readFileSync(path.join(ENGINE_SOURCE_ROOT, 'lib', name)));
  }
  write('.github/skills/dude-engine/config/agent-models.json',
    fs.readFileSync(path.resolve(ENGINE_SOURCE_ROOT, '../../config/agent-models.json')));
  write('packs/alpha/agents/dude-pack-alpha-worker.agent.md',
    '---\nname: Alpha Worker\ndescription: "Disposable worker"\ntools: [read, search]\nmodel-class: balanced\n---\nFixture v1.\n');
  write('packs/alpha/skills/dude-pack-alpha-helper/SKILL.md',
    '---\nname: dude-pack-alpha-helper\ndescription: "Fixture helper"\n---\n# Helper\n');
  write('packs/alpha/instructions/dude-pack-alpha-old.instructions.md', '# Old instruction\n');
  write('.github/agents/dude-local-unrelated.agent.md', 'Unrelated fixture file.\n');
  write('.github/agents/dude-pack-alpha-residue.agent.md', 'Unrecorded residue; never removal authority.\n');
  return { ...fixture, write };
}

/**
 * Real provider + HTTP; only the SDK session is a deterministic foreground stand-in.
 * `githubSession` is the GitHub sign-in the Canvas shares (089), and `log` its log.
 * @param {ReturnType<typeof packFixture>} fixture
 * @param {{ githubSession?: ReturnType<typeof createGitHubSession> | null, log?: (message: string) => void }} [options]
 */
async function packHttpFixture(fixture, { githubSession = null, log = () => {} } = {}) {
  const provider = createNeedsYou({ root: fixture.root });
  const sends = [];
  const sessionId = `pack-session-${randomUUID()}`;
  const session = {
    sessionId, rpc: { queue: { pendingItems: async () => ({ items: [], steeringMessages: [] }) } },
    send: async input => {
      sends.push(input);
      const messageId = `pack-message-${sends.length}`;
      provider.onEvent(/** @type {any} */ ({ type: 'user.message', data: { content: input.prompt, messageId, delivery: 'idle' } }));
      return messageId;
    },
  };
  provider.bindSession(/** @type {any} */ (session));
  provider.onEvent(/** @type {any} */ ({ id: randomUUID(), type: 'session.idle', data: {} }));
  const instanceId = `pack-http-${randomUUID()}`;
  const instance = await openInstance(instanceId, log, { complete: true }, { root: fixture.root }, provider, null, githubSession);
  const tool = async input => provider.tool.handler(input, {
    sessionId, toolName: 'dude_needs_you', toolCallId: randomUUID(), signal: new AbortController().signal,
  });
  const post = (body, pathname) => call(instance.url, {
    path: pathname, method: 'POST', headers: { origin: new URL(instance.url).origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { provider, instance, instanceId, session, sends, post, tool,
    feed: async () => (await call(instance.url, { path: '/api/needs-you' })).json(),
    async close() { provider.dispose(); await closeInstance(instanceId); },
  };
}

test('T003 pack reads retain current root identity when the profile cannot be acquired', async t => {
  for (const scenario of ['profile directory', 'profile read denied', 'replacement root', 'missing root']) {
    await t.test(scenario, async t => {
      const fixture = packFixture();
      fixture.profile({ alpha: fixture.entry('alpha') });
      let readMock, deniedReads = 0;
      try {
        const before = await readPacks(fixture.root, new AbortController().signal, { catalog: false });
        assert.equal(before.coverage.installed.state, 'current');
        assert.match(before.rootIdentity, /^sha256:[a-f0-9]{64}$/);
        if (scenario === 'profile directory') {
          fs.rmSync(fixture.profilePath);
          fs.mkdirSync(fixture.profilePath);
        } else if (scenario === 'profile read denied') {
          const read = fs.readFileSync;
          readMock = t.mock.method(fs, 'readFileSync', (file, ...rest) => {
            if (file === fixture.profilePath) {
              deniedReads += 1;
              throw Object.assign(new Error('Fixture profile read denied.'), { code: 'EACCES' });
            }
            return read(file, ...rest);
          });
        } else {
          fs.renameSync(fixture.root, path.join(fixture.temporary, 'previous-workspace'));
          if (scenario === 'replacement root') fs.mkdirSync(fixture.profilePath, { recursive: true });
        }
        const rootStat = scenario === 'missing root' ? null : fs.lstatSync(fixture.root);
        const observedRoot = rootStat
          ? packRevision(JSON.stringify([fs.realpathSync(fixture.root), rootStat.dev, rootStat.ino])) : null;
        const unavailable = await readPacks(fixture.root, new AbortController().signal, { catalog: false });
        if (scenario === 'profile read denied') assert.equal(deniedReads, 1);
        assert.equal(unavailable.workspaceId, before.workspaceId);
        assert.equal(unavailable.coverage.installed.state, 'unavailable');
        assert.equal(unavailable.coverage.installed.reason, 'installed_unavailable');
        assert.equal(unavailable.rootIdentity, observedRoot, 'profile failure must not discard an independently observed root');
        if (scenario.startsWith('profile')) assert.equal(unavailable.rootIdentity, before.rootIdentity);
        else assert.notEqual(unavailable.rootIdentity, before.rootIdentity, 'never substitute the previous root identity');
        for (const field of ['profileRevision', 'readRevision', 'installed', 'catalog', 'items', 'readAt']) {
          assert.equal(unavailable[field], null, `${field} remains unacquired`);
        }
      } finally {
        readMock?.mock.restore();
        fixture.cleanup();
      }
    });
  }
});

// Feature 073 T001: `/api/imports/request` mirrors the pack route's guards over the
// same joined provider. It forwards one closed prepare/submit body and never
// reads a source, starts a process or connection, imports, or writes a file.
const IMPORT_ROUTE = '/api/imports/request';
const IMPORT_SOURCE = 'C:\\Users\\Example\\skills\\dude-local-demo\\SKILL.md';
const IMPORT_GITHUB_SOURCE = 'https://github.com/example/skills/blob/main/skills/demo/SKILL.md';

/**
 * Like `rawStatus`, but also returns the JSON body, so the explicit error code is pinned too.
 * @param {import('node:http').Server} server
 * @param {{ path?: string, method?: string, headers?: Record<string, string>, body?: string | Buffer }} [options]
 * @returns {Promise<{ status: number | undefined, body: unknown }>}
 */
function rawJson(server, { path = '/', method = 'GET', headers = {}, body } = {}) {
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port, method, path, headers }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: response.statusCode, body: text ? JSON.parse(text) : null });
      });
    });
    request.on('error', reject);
    if (body !== undefined) request.write(body);
    request.end();
  });
}

test('T001 import prepare/submit is root-bound, sends one fixed handoff, and reads, runs, connects and writes nothing', async t => {
  for (const kind of ['local file', 'public GitHub file']) await t.test(kind, async t => {
    const fixture = packFixture();
    fixture.profile({});
    fixture.catalog(['alpha']);
    const f = await packHttpFixture(fixture);
    const local = path.join(fixture.root, 'incoming', 'dude-local-demo', 'SKILL.md');
    fs.mkdirSync(path.dirname(local), { recursive: true });
    fs.writeFileSync(local, 'Source bytes the import route must never read.\n');
    const source = kind === 'local file' ? local : IMPORT_GITHUB_SOURCE;
    const before = snapshotFiles(fixture.root);
    const post = body => f.post(body, IMPORT_ROUTE);
    const spawns = t.mock.method(childProcess.ChildProcess.prototype, 'spawn');
    const syncLaunches = ['spawnSync', 'execSync', 'execFileSync'].map(name => t.mock.method(childProcess, name));
    syncBuiltinESMExports();
    const connects = t.mock.method(net.Socket.prototype, 'connect');
    const inspected = ['lstatSync', 'statSync', 'readFileSync', 'readdirSync', 'openSync', 'opendirSync', 'realpathSync']
      .map(name => t.mock.method(fs, name));
    const mutating = ['writeFileSync', 'appendFileSync', 'mkdirSync', 'rmSync', 'renameSync', 'copyFileSync', 'cpSync',
      'symlinkSync', 'linkSync', 'unlinkSync'].map(name => t.mock.method(fs, name));
    try {
      const prepared = await post({ op: 'prepare', importSource: source });
      assert.equal(prepared.status, 202);
      const preparation = await prepared.json();
      assert.equal(preparation.phase, 'prepared');
      assert.equal(preparation.applied, false);
      assert.equal(preparation.importSource, source);
      assert.equal(f.sends.length, 0);
      const submit = { op: 'submit', importSource: source, importReceipt: preparation.importReceipt };
      const delivered = await post(submit);
      assert.equal(delivered.status, 202);
      assert.equal((await delivered.json()).phase, 'delivered');
      const replay = await post(submit);
      assert.equal(replay.status, 409);
      assert.deepEqual(await replay.json(), { error: 'already_consumed' });
      assert.equal(f.sends.length, 1);
      assert.equal(f.sends[0].mode, 'immediate');
      const handoff = JSON.parse(f.sends[0].prompt.split('\n').at(-1));
      assert.deepEqual(Object.keys(handoff),
        ['receiptId', 'owner', 'importSource', 'workspaceId', 'sessionId', 'providerGeneration']);
      assert.equal(handoff.importSource, source);
      assert.equal(handoff.receiptId, preparation.importReceipt);
      assert.match(f.sends[0].prompt, /^Dude Canvas explicit artifact import request in this joined workspace\/session\.\n/);
      const feed = await f.feed();
      assert.equal(feed.importRequests.length, 1);
      assert.equal(feed.importRequests[0].phase, 'delivered');
      assert.equal(feed.importRequests[0].applied, false);
      assert.equal(Object.hasOwn(feed, 'packRequests'), false, 'the feed holds no pack requests');

      const marked = ['dude-local-demo', 'incoming', 'profile.md', fixture.library, 'bundle-manifest'];
      const reads = inspected.flatMap(spy => spy.mock.calls.filter(call => call.arguments
        .some(argument => marked.some(marker => String(argument).includes(marker)))));
      assert.deepEqual(reads, [], 'no source, profile, catalog or workspace document is inspected');
      assert.deepEqual(mutating.map(spy => spy.mock.callCount()), mutating.map(() => 0));
      assert.equal(spawns.mock.callCount() + syncLaunches.reduce((sum, spy) => sum + spy.mock.callCount(), 0), 0,
        'no command or process starts');
      const targets = connects.mock.calls.map(({ arguments: args }) => {
        const options = Array.isArray(args[0]) ? args[0][0] : args[0];
        return options && typeof options === 'object' ? `${options.host}:${options.port}` : `${args[1]}:${options}`;
      });
      assert.ok(targets.length > 0, "the socket spy observed this test's own requests");
      assert.deepEqual([...new Set(targets)], [new URL(f.instance.url).host], 'only the Canvas loopback server is contacted');
      t.mock.restoreAll();
      syncBuiltinESMExports();
      assert.deepEqual(snapshotFiles(fixture.root), before);
    } finally {
      t.mock.restoreAll();
      syncBuiltinESMExports();
      await f.close();
      fixture.cleanup();
    }
  });
});

test('T001 import request HTTP gates reject alternate routes, origins, payloads, roots and read-only providers', async () => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const f = await packHttpFixture(fixture);
  const readOnlyId = `import-read-only-${randomUUID()}`;
  const readOnly = await openInstance(readOnlyId, () => {}, { complete: true }, { root: fixture.root });
  const host = new URL(f.instance.url).host, origin = new URL(f.instance.url).origin;
  const body = { op: 'prepare', importSource: IMPORT_SOURCE };
  const valid = { path: IMPORT_ROUTE, method: 'POST',
    headers: { host, origin, 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const expectStatus = async (request, expected, label) => {
    let status;
    try { status = await rawStatus(f.instance.server, request); }
    catch (error) { throw new Error(`Import HTTP case failed: ${label}`, { cause: error }); }
    assert.equal(status, expected, label);
  };
  const before = snapshotFiles(fixture.root);
  try {
    assert.equal(await rawStatus(readOnly.server, { ...valid,
      headers: { host: new URL(readOnly.url).host, origin: new URL(readOnly.url).origin, 'content-type': 'application/json' } }), 404,
    'a read-only Canvas exposes no import route');
    for (const suffix of ['/', '?root=elsewhere', '/apply', '#submit', '?', '/.', '%2F']) {
      await expectStatus({ ...valid, path: `${IMPORT_ROUTE}${suffix}` }, 404, `route suffix ${suffix}`);
    }
    for (const alias of ['/api/imports/./request', '/api/imports//request', '/api/imports/%72equest', '/api/Imports/request',
      '/api/imports/request/../request', '/api/import/request', '/api/imports', '/api/packs/imports/request']) {
      await expectStatus({ ...valid, path: alias }, 404, `route alias ${alias}`);
    }
    for (const method of ['GET', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']) {
      await expectStatus({ ...valid, method, body: undefined }, 404, `method ${method}`);
    }
    for (const headers of [
      { ...valid.headers, origin: undefined }, { ...valid.headers, origin: 'null' },
      { ...valid.headers, origin: 'https://foreign.invalid' }, { ...valid.headers, host: 'foreign.invalid' },
      { ...valid.headers, 'sec-fetch-site': 'cross-site' }, { ...valid.headers, 'sec-fetch-site': 'same-site' },
    ]) {
      const supplied = Object.fromEntries(Object.entries(headers).filter(([, value]) => value !== undefined));
      await expectStatus({ ...valid, headers: supplied }, 403, `headers ${JSON.stringify(supplied)}`);
    }
    await expectStatus({ ...valid, headers: { ...valid.headers, 'content-type': 'text/plain' } }, 415, 'non-JSON');
    await expectStatus({ ...valid, headers: { host, origin } }, 415, 'missing content type');
    // The explicit closed code, not the generic failure body, accompanies each body refusal.
    for (const [label, rejected, status] of [
      ['malformed JSON', '{invalid', 400], ['invalid UTF-8', Buffer.from([0xc3, 0x28]), 400],
      ['oversized streamed body', 'x'.repeat(NEEDS_YOU_LIMITS.bodyBytes + 1), 413],
    ]) {
      const refused = await rawJson(f.instance.server, { ...valid, body: rejected });
      assert.equal(refused.status, status, label);
      assert.deepEqual(refused.body, { error: 'invalid_input' }, label);
    }
    for (const key of ['root', 'path', 'destination', 'source', 'ref', 'force', 'prompt', 'command', 'token', 'adaptation', 'flags']) {
      const response = await f.post({ ...body, [key]: 'not allowed' }, IMPORT_ROUTE);
      assert.equal(response.status, 400, key);
      assert.deepEqual(await response.json(), { error: 'invalid_input' });
    }
    for (const operation of ['execute', 'apply', 'import', 'PREPARE']) {
      assert.equal((await f.post({ ...body, op: operation }, IMPORT_ROUTE)).status, 400, operation);
    }
    for (const importSource of ['', ' ', 'a\nb', 'https://github.com:443/example/skills/blob/main/SKILL.md',
      'file:///etc/passwd', `/${'a'.repeat(2_048)}`, 5, null,
      // Not an `https://` authority, however a URL parser reads them: the provider gate must refuse each.
      'https:evil.example//github.com/o/r/blob/main/a.md', 'https:github.com//github.com/o/r/blob/main/a.md',
      'https:github.com:443//github.com/o/r/blob/main/a.md', 'https:evil.example@github.com//github.com/o/r/blob/main/a.md',
      'https:https://github.com/o/r', 'https:evil.example//raw.githubusercontent.com/o/r/main/a.md',
      'HTTPS:evil.example//github.com/o/r/blob/main/a.md']) {
      const response = await f.post({ ...body, importSource }, IMPORT_ROUTE);
      assert.equal(response.status, 400, String(importSource).slice(0, 40));
      assert.deepEqual(await response.json(), { error: 'invalid_input' });
    }
    assert.equal((await f.post({ op: 'submit', importSource: IMPORT_SOURCE }, IMPORT_ROUTE)).status, 400, 'submit needs its receipt');
    const oldInput = f.instance.readInput;
    f.instance.readInput = { root: fixture.temporary };
    const wrongRoot = await f.post(body, IMPORT_ROUTE);
    assert.equal(wrongRoot.status, 409);
    assert.deepEqual(await wrongRoot.json(), { error: 'identity_mismatch' }, 'an otherwise-valid body reaches the root guard');
    f.instance.readInput = oldInput;
    assert.equal(f.provider.read().importRequests.length, 0);
    assert.equal((await f.post(body, IMPORT_ROUTE)).status, 202, 'the valid control reaches allocation');
    assert.equal(f.sends.length, 0);
    assert.deepEqual(snapshotFiles(fixture.root), before);
  } finally {
    await f.close();
    await closeInstance(readOnlyId);
    fixture.cleanup();
  }
});

test('T001 an import request that outlives its Canvas is refused before the provider and sends nothing', async () => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const f = await packHttpFixture(fixture);
  const { port, host } = new URL(f.instance.url);
  const body = JSON.stringify({ op: 'prepare', importSource: IMPORT_SOURCE });
  // `request` fires once the headers are parsed, before the incomplete body ends.
  const headersReceived = new Promise(resolve => f.instance.server.once('request', () => resolve(undefined)));
  try {
    const response = await new Promise((resolve, reject) => {
      const request = http.request({ host: '127.0.0.1', port, method: 'POST', path: IMPORT_ROUTE, headers: {
        host, origin: new URL(f.instance.url).origin, 'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(body)),
      } }, incoming => {
        const chunks = [];
        incoming.on('data', chunk => chunks.push(chunk));
        incoming.on('end', () => resolve({ status: incoming.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
      });
      request.on('error', reject);
      request.setTimeout(5_000, () => request.destroy(new Error('import lifetime fixture timed out')));
      request.write(body.slice(0, 12));
      // End the Canvas lifetime while the body is incomplete, then finish the body.
      void headersReceived.then(() => {
        void closeInstance(f.instanceId);
        setTimeout(() => request.end(body.slice(12)), 25);
      });
    });
    assert.equal(response.status, 409);
    assert.deepEqual(JSON.parse(response.text), { error: 'identity_mismatch' });
    assert.equal(f.provider.read().importRequests.length, 0);
    assert.equal(f.sends.length, 0);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T001 import route failures keep explicit refusal and send-uncertainty statuses instead of a generic error', async () => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const f = await packHttpFixture(fixture);
  const post = body => f.post(body, IMPORT_ROUTE);
  /** @param {Response} response @param {number} status @param {string} error */
  const expectRefusal = async (response, status, error, label) => {
    assert.equal(response.status, status, label);
    assert.deepEqual(await response.json(), { error }, label);
  };
  try {
    const queue = f.session.rpc.queue.pendingItems;
    f.session.rpc.queue.pendingItems = async () => ({ items: [{}], steeringMessages: [] });
    await expectRefusal(await post({ op: 'prepare', importSource: IMPORT_SOURCE }), 409, 'idle_required', 'queued input');
    f.session.rpc.queue.pendingItems = queue;
    const prepared = await (await post({ op: 'prepare', importSource: IMPORT_SOURCE })).json();
    const submit = { op: 'submit', importSource: IMPORT_SOURCE, importReceipt: prepared.importReceipt };
    await expectRefusal(await post({ op: 'submit', importSource: IMPORT_SOURCE, importReceipt: randomUUID() }), 404,
      'unknown_receipt', 'unknown receipt');
    await expectRefusal(await post({ ...submit, importSource: `${IMPORT_SOURCE}2` }), 409, 'identity_mismatch', 'other Source');
    await expectRefusal(await post({ op: 'prepare', importSource: IMPORT_SOURCE }), 409, 'import_unreconciled', 'second preparation');
    // The SDK fails after the send began: possible delivery, never a generic no-change error.
    f.session.send = async () => { throw new Error('Private SDK failure with the prompt'); };
    const uncertain = await post(submit);
    assert.equal(uncertain.status, 502);
    const uncertainText = await uncertain.text();
    assert.deepEqual(JSON.parse(uncertainText), { error: 'import_send_uncertain' });
    assert.doesNotMatch(uncertainText, /Private SDK|prompt/, 'SDK detail never leaves the provider');
    await expectRefusal(await post(submit), 409, 'already_consumed', 'resubmit after uncertainty');
    await expectRefusal(await post({ op: 'prepare', importSource: IMPORT_SOURCE }), 409, 'import_unreconciled', 'prepare after uncertainty');
    const feed = await f.feed();
    assert.equal(feed.importRequests[0].phase, 'uncertain');
    assert.equal(feed.importRequests[0].sendStarted, true);
    assert.equal(feed.importRequests[0].applied, false);
    f.provider.dispose();
    await expectRefusal(await post({ op: 'prepare', importSource: IMPORT_SOURCE }), 503, 'provider_unavailable', 'provider ended');
  } finally { await f.close(); fixture.cleanup(); }
});

test('T001 cross-tab HTTP import submit consumes one shared receipt and sends at most once', async () => {
  const fixture = packFixture();
  fixture.profile({}); fixture.catalog(['alpha']);
  const f = await packHttpFixture(fixture);
  const otherId = `import-second-tab-${randomUUID()}`;
  const other = await openInstance(otherId, () => {}, { complete: true }, { root: fixture.root }, f.provider);
  const postOther = body => call(other.url, { path: IMPORT_ROUTE, method: 'POST',
    headers: { origin: new URL(other.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const prepared = await (await f.post({ op: 'prepare', importSource: IMPORT_SOURCE }, IMPORT_ROUTE)).json();
    assert.equal((await postOther({ op: 'prepare', importSource: IMPORT_SOURCE })).status, 409, 'the other tab is excluded');
    const body = { op: 'submit', importSource: IMPORT_SOURCE, importReceipt: prepared.importReceipt };
    const results = await Promise.all([f.post(body, IMPORT_ROUTE), postOther(body)]);
    assert.deepEqual(results.map(response => response.status).sort(), [202, 409]);
    assert.equal(f.sends.length, 1);
    assert.equal((await f.feed()).importRequests.length, 1);
    assert.equal(cmdStatus({ root: fixture.root }).result.enabled_packs.length, 0);
  } finally { await closeInstance(otherId); await f.close(); fixture.cleanup(); }
});

test('T001 an Applied import result leaves /api/packs authority untouched and builds no row from its paths', async () => {
  const fixture = packFixture();
  fixture.profile({}); fixture.catalog(['alpha']);
  const f = await packHttpFixture(fixture);
  const skill = '.github/skills/dude-local-demo/SKILL.md';
  try {
    // `readAt` is each read's own clock. The project projection reads the disk
    // beside the pack authority, so it is compared separately; every pack
    // revision and row is compared exactly.
    const packs = async () => {
      const { readAt, project, ...authority } = await (await call(f.instance.url, { path: '/api/packs' })).json();
      assert.equal(typeof readAt, 'string');
      return { authority, project };
    };
    const before = await packs();
    assert.deepEqual(before.project, { coverage: { state: 'empty', reason: null, message: null }, items: [] });
    const prepared = await (await f.post({ op: 'prepare', importSource: IMPORT_SOURCE }, IMPORT_ROUTE)).json();
    const delivered = await (await f.post({ op: 'submit', importSource: IMPORT_SOURCE, importReceipt: prepared.importReceipt }, IMPORT_ROUTE)).json();
    assert.equal(delivered.phase, 'delivered');
    fs.mkdirSync(path.join(fixture.root, '.github/skills/dude-local-demo'), { recursive: true });
    fs.writeFileSync(path.join(fixture.root, skill), '---\nname: dude-local-demo\ndescription: "Demo"\n---\n');
    const hints = [];
    const unsubscribe = f.provider.subscribe(hint => hints.push(hint));
    const { receiptId, owner, importSource, workspaceId, sessionId, providerGeneration } = delivered.receipt;
    const result = await f.tool({ op: 'acknowledge', acknowledgment: {
      receiptId, owner, importSource, workspaceId, sessionId, providerGeneration, recognizes: 'import_result',
      outcome: 'applied', mutation: 'applied', written: [skill], uncertain: [], note: 'Owner verified the written skill.',
    } });
    unsubscribe();
    assert.equal(result.resultType, 'success', result.textResultForLlm);
    assert.deepEqual(hints, ['workspace'], 'the open Canvas is asked to reread workspace facts');
    const after = await packs();
    assert.deepEqual(after.authority, before.authority, 'the hint leaves installed and catalog authority exactly as it was');
    assert.equal(JSON.stringify(after.authority).includes('dude-local-demo'), false, 'no pack row is built from a reported path');
    // The Installed list follows the files on disk, never the result's reported paths.
    assert.deepEqual(after.project.items.map(item => item.key), ['project:skill:dude-local-demo']);
    fs.rmSync(path.join(fixture.root, '.github/skills/dude-local-demo'), { recursive: true });
    assert.deepEqual((await packs()).project, before.project, 'the acknowledged result keeps no row alive without its files');
    const feed = await f.feed();
    assert.equal(feed.importRequests[0].applied, true);
    assert.deepEqual(feed.importRequests[0].receipt.acknowledgment.written, [skill]);
    assert.deepEqual(cmdStatus({ root: fixture.root }).result.enabled_packs, []);
  } finally { await f.close(); fixture.cleanup(); }
});

/**
 * A Git peer that accepts connections and never answers, so Git stalls on the
 * transport. A `git://` transfer has no Git-side timeout, so only a stop of the
 * reader's process tree ends it. Nothing here releases a connection before
 * teardown: `open` counts the connections that a live Git process still holds.
 * @param {import('node:test').TestContext} t
 */
async function silentGitListener(t) {
  /** @type {{acceptedAt: number, closedAt: number | null}[]} */
  const records = [];
  /** @type {Set<import('node:net').Socket>} */
  const sockets = new Set();
  /** @type {() => void} */
  let accepted = () => {};
  const first = new Promise(resolve => { accepted = () => resolve(undefined); });
  const server = net.createServer(socket => {
    /** @type {{acceptedAt: number, closedAt: number | null}} */
    const record = { acceptedAt: performance.now(), closedAt: null };
    records.push(record);
    sockets.add(socket);
    // A killed Git may reset its connection; that is the expected stop.
    socket.on('error', () => {});
    socket.once('close', () => { record.closedAt = performance.now(); sockets.delete(socket); });
    socket.resume();
    accepted();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(() => resolve(undefined)));
  });
  return {
    records,
    get connections() { return records.length; },
    get open() { return sockets.size; },
    /** Resolves once Git has reached the stalled transport. */
    connected: () => first,
    /** @param {'git'|'http'} scheme */
    url: scheme => `${scheme}://127.0.0.1:${port}/catalog.git`,
  };
}

/**
 * Leave only the configured upstream catalog. With `main`, Compose clones at
 * once: no `ls-remote` precedes the stalled transfer.
 * @param {ReturnType<typeof packFixture>} fixture
 * @param {string} url
 */
function stallCatalog(fixture, url) {
  fs.rmSync(fixture.library, { recursive: true, force: true });
  fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
    `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: url, source_ref: 'main' })}\n\`\`\`\n`);
}

/**
 * Turn a stalled workspace into a checkout for a later read: a local library, and no upstream in the bundle
 * manifest. A checkout's discovery also reads the upstream its manifest names (084), which here would still stall.
 * @param {ReturnType<typeof packFixture>} fixture
 * @param {string[]} names
 */
function recoverLocally(fixture, names) {
  fs.rmSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'));
  fixture.catalog(names);
}

/**
 * Record production's launches without replacing them. Production spawns
 * through the child_process default export, so this method mock sees every
 * reader. execFile (taskkill) and fork use Node's internal spawn and are not seen.
 *
 * Each call also records the token of every start message production sends the
 * child (`started`, in test memory only). `onStart` may stand in for delivering
 * one: it gets the call and the real delivery. `onSpawn` runs as each child is
 * returned to production, before production does anything else with it.
 * @param {import('node:test').TestContext} t
 * @param {{ onStart?: (call: any, deliver: () => void) => void, onSpawn?: (call: any) => void }} [hooks]
 */
function spawnSpy(t, { onStart, onSpawn } = {}) {
  const spawn = childProcess.spawn;
  /** @typedef {{command: string, args: readonly string[], options: any, child: import('node:child_process').ChildProcess, spawnedAt: number, exitedAt: number | null, started: Array<string | null>}} SpawnCall */
  /** @type {SpawnCall[]} */
  const calls = [];
  t.mock.method(childProcess, 'spawn', /** @this {any} */ function (command, args, options) {
    const spawnedAt = performance.now();
    const child = spawn.call(this, command, args, options);
    /** @type {SpawnCall} */
    const call = { command, args, options, child, spawnedAt, exitedAt: null, started: [] };
    calls.push(call);
    child.once('exit', () => { call.exitedAt = performance.now(); });
    if (typeof child.send === 'function') {
      const send = child.send;
      child.send = /** @type {any} */ (function (/** @type {any} */ message, /** @type {any[]} */ ...rest) {
        if (message?.type !== 'start') return send.call(this, message, ...rest);
        call.started.push(message.token);
        if (!onStart) return send.call(this, message, ...rest);
        onStart(call, () => { send.call(this, message, ...rest); });
        return true;
      });
    }
    onSpawn?.(call);
    return child;
  });
  return { calls, readers: () => calls.filter(call => Array.isArray(call.args) && call.args.includes(READER)) };
}

/**
 * Record when production creates each reader's own temporary root, without
 * replacing that call. Production creates it through `fs.promises` as soon as a
 * reader's slot is admitted and before it launches the reader, so for a read
 * that waited for nothing, the slot was admitted between the request and the
 * recorded time.
 * @param {import('node:test').TestContext} t
 */
function readerRootSpy(t) {
  const mkdtemp = fs.promises.mkdtemp;
  /** @type {number[]} */
  const created = [];
  t.mock.method(fs.promises, 'mkdtemp', /** @this {any} */ function (prefix) {
    if (typeof prefix === 'string' && path.basename(prefix) === 'dude-canvas-packs-') created.push(performance.now());
    return mkdtemp.apply(this, arguments);
  });
  return { created };
}

/**
 * Record production's Windows tree kills. Production calls taskkill through the
 * child_process default export, so this method mock sees every tree kill; other
 * execFile calls pass through. By default each kill runs the real taskkill and
 * keeps its error: real taskkill also fails, rarely, for a tree process that is
 * already exiting. `replace` stands in for taskkill and kills nothing itself;
 * it calls `fail` to report a failed tree kill or `run` to perform the real kill.
 * @param {import('node:test').TestContext} t
 * @param {(args: string[], fail: () => void, run: () => void) => void} [replace]
 */
function taskkillSpy(t, replace) {
  const execFile = childProcess.execFile;
  /** @typedef {{args: string[], calledAt: number, error: Error | null, durationMs?: number}} TaskkillCall */
  /** @type {TaskkillCall[]} */
  const calls = [];
  t.mock.method(childProcess, 'execFile', /** @this {any} */ function (file, args, options, callback) {
    if (file !== 'taskkill') return execFile.apply(this, arguments);
    /** @type {TaskkillCall} */
    const call = { args: [...args], calledAt: performance.now(), error: null };
    calls.push(call);
    /** @param {Error | null} error @param {string} [stdout] @param {string} [stderr] */
    const done = (error, stdout = '', stderr = '') => {
      call.error = error;
      call.durationMs = performance.now() - call.calledAt;
      callback(error, stdout, stderr);
    };
    if (!replace) return execFile.call(this, file, args, options, done);
    replace(call.args, () => done(Object.assign(new Error(`Command failed: taskkill ${args.join(' ')}`), { code: 255 })),
      () => execFile.call(this, file, args, options, done));
  });
  return {
    calls,
    /** PIDs of the readers whose tree kill reported an error. */
    get failed() { return new Set(calls.filter(call => call.error).map(call => call.args[1])); },
  };
}

/**
 * A process-table row. PID plus creation time is a process's exact identity:
 * Windows reuses PIDs, and a child keeps its dead parent's PID.
 * @typedef {{pid: number, ppid: number, created: string, name: string, commandLine: string | null}} ProcessRow
 */

/** @returns {Promise<ProcessRow[]>} */
function processTable() {
  const script = 'Get-CimInstance Win32_Process | ForEach-Object {'
    + ' $created = if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { 0 };'
    + ' [pscustomobject]@{pid=$_.ProcessId;ppid=$_.ParentProcessId;created=$created.ToString();'
    + 'name=$_.Name;commandLine=$_.CommandLine} | ConvertTo-Json -Compress }';
  return new Promise((resolve, reject) => {
    childProcess.execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 15_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
        if (error) return reject(error);
        resolve(stdout.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)));
      });
  });
}

/**
 * Record a live reader's process tree by exact identity before it is stopped,
 * so that a test can check what a stop left behind without trusting taskkill's
 * report. Only Windows stops trees with taskkill; elsewhere, or for a reader
 * that the spawn spy did not see, this records nothing.
 * @param {number | undefined} pid
 */
async function readerTree(pid) {
  if (process.platform !== 'win32' || pid === undefined) return [];
  const rows = await processTable();
  const tree = rows.filter(row => row.pid === pid);
  for (let index = 0; index < tree.length; index += 1) {
    const parent = tree[index];
    // A process that only reuses a parent's old PID is older than that parent.
    tree.push(...rows.filter(row => row.ppid === parent.pid && row.pid !== parent.pid
      && BigInt(row.created) >= BigInt(parent.created)));
  }
  return tree;
}

/**
 * The members of a recorded tree that still run, by exact identity.
 * @param {ProcessRow[]} tree
 */
async function liveMembers(tree) {
  const candidates = tree.filter(({ pid }) => {
    try { return process.kill(pid, 0); }
    catch (error) { return /** @type {NodeJS.ErrnoException} */ (error).code !== 'ESRCH'; }
  });
  if (!candidates.length) return [];
  const rows = await processTable();
  return candidates.filter(member => rows.some(row => row.pid === member.pid && row.created === member.created));
}

/**
 * Poll within a bound until no member of a recorded tree runs. Returns the
 * members still running at the bound.
 * @param {ProcessRow[]} tree
 */
async function survivorsAfterBound(tree, boundMs = 5_000) {
  const until = performance.now() + boundMs;
  for (;;) {
    const alive = await liveMembers(tree);
    if (!alive.length || performance.now() >= until) return alive;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

/**
 * Stop the members of a recorded tree that still run, only by exact identity.
 * Returns any member that outlives a bounded wait.
 * @param {ProcessRow[]} tree
 */
async function stopRecorded(tree) {
  for (const member of (await liveMembers(tree)).reverse()) {
    try { process.kill(member.pid, 'SIGKILL'); } catch { /* it ended first */ }
  }
  return survivorsAfterBound(tree);
}

/**
 * Warm a test-only Windows helper before the reader's deadline. At the kill
 * boundary it rechecks the native shallow clone's exact identity, stops only
 * that clone, and leaves the reader alive for the known 1,000 ms fallback
 * window. Process-table sampling stays outside the binding stop window; the
 * test identifies any new owned clone after the read settles.
 * @param {import('node:test').TestContext} t
 */
async function partialCloneKill(t) {
  const script = String.raw`
$ErrorActionPreference='Stop'
# Load this cmdlet before the stop window, not at the first kill.
Get-Process -Id $PID | Out-Null
[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()
$request=[Console]::In.ReadLine()|ConvertFrom-Json
if($request){
  try {
    $started=[DateTime]::UtcNow
    $clone=Get-Process -Id $request.clone.pid -ErrorAction SilentlyContinue
    $created=if($clone){$clone.StartTime.ToUniversalTime().ToFileTimeUtc()}else{0}
    # CIM records microseconds; Get-Process also carries the finer final digit.
    if(!$clone -or ($created-($created%10)).ToString() -ne $request.clone.created){throw 'The recorded clone identity changed'}
    if($request.clone.name -ne 'git.exe' -or $request.clone.commandLine -notmatch '\bclone\b' -or $request.clone.commandLine -notmatch '--depth=1'){throw 'The target is not the native shallow clone'}
    Stop-Process -Id $clone.Id -Force
    Start-Sleep -Milliseconds 1000
    $reader=Get-Process -Id $request.reader.pid -ErrorAction SilentlyContinue
    $created=if($reader){$reader.StartTime.ToUniversalTime().ToFileTimeUtc()}else{0}
    $sameReader=$reader -and ($created-($created%10)).ToString() -eq $request.reader.created
    $result=[pscustomobject]@{ok=$true;killed=$request.clone;reader=$(if($sameReader){$request.reader}else{$null});elapsedMs=([DateTime]::UtcNow-$started).TotalMilliseconds}
  }catch{$result=[pscustomobject]@{ok=$false;error=$_.Exception.Message}}
  [Console]::Out.WriteLine(($result|ConvertTo-Json -Depth 5 -Compress))
  [Console]::Out.Flush()
}
`;
  const child = childProcess.spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  /** @type {(value: any) => void} */
  let readyResolve = () => {}, killedResolve = () => {};
  const ready = new Promise(resolve => { readyResolve = resolve; });
  const killed = new Promise(resolve => { killedResolve = resolve; });
  const lines = readline.createInterface({ input: child.stdout });
  lines.on('line', line => {
    const value = JSON.parse(line);
    if (value.ready) readyResolve(value);
    else killedResolve(value);
  });
  const closed = new Promise(resolve => child.once('close', () => {
    const failure = { ok: false, error: `partial-kill helper closed: ${stderr}` };
    readyResolve(failure);
    killedResolve(failure);
    resolve(undefined);
  }));
  t.after(async () => { child.stdin.end(); child.kill('SIGKILL'); await closed; lines.close(); });
  assert.equal((await ready).ready, true, 'the kill helper was ready before the read started');
  return {
    /** @param {ProcessRow} clone @param {ProcessRow} reader */
    kill(clone, reader) {
      child.stdin.end(JSON.stringify({ clone, reader }) + '\n');
      return killed;
    },
  };
}

/**
 * The stop oracle for stalled readers that production stopped. A clean tree
 * kill confirms the stop, and the reader's root is removed. Only a failed tree
 * kill that this test saw may leave a stop unconfirmed, such as the rare benign
 * failure for an already exiting process. That reader's root must then remain.
 * Either way, no process recorded from a stopped tree may still run, which is
 * checked by exact identity within a bound. Each seen failure is reported as a
 * test diagnostic.
 * @param {{t: import('node:test').TestContext, spy: ReturnType<typeof spawnSpy>, kills: ReturnType<typeof taskkillSpy>, trees: ProcessRow[][], scratch: string[]}} observed
 *   `scratch` lists the acquisition roots left when the stop was reported.
 */
async function assertTreeStops({ t, spy, kills, trees, scratch }) {
  const { failed } = kills;
  for (const { error } of kills.calls) {
    if (error) t.diagnostic(`taskkill failed, so the stop stayed unconfirmed: ${error.message.replace(/\s+/g, ' ').trim()}`);
  }
  const kept = spy.readers().filter(({ child }) => failed.has(String(child.pid)))
    .map(({ options }) => path.basename(options.env.TMP)).sort();
  assert.deepEqual([...scratch].sort(), kept, failed.size
    ? 'an unconfirmed stop keeps only its own checkout root' : 'the checkout root was removed after the stop');
  for (const pid of failed) {
    assert.ok(trees.some(tree => String(tree[0]?.pid) === pid && tree.length > 1),
      'the unconfirmed stop\'s live tree was recorded before the stop');
  }
  for (const tree of trees) {
    assert.deepEqual(await survivorsAfterBound(tree), [], 'no process recorded from the reader tree survived its stop');
  }
}

/**
 * The catalog coverage of a read stopped at its deadline: timed out after a
 * clean tree kill, and unconfirmed cleanup only after a failed tree kill that
 * the test saw.
 * @param {ReturnType<typeof taskkillSpy>} kills
 */
function deadlineCoverage(kills) {
  return kills.failed.size
    ? { state: 'unavailable', reason: 'catalog_cleanup_failed', message: 'The catalog reader could not confirm process cleanup.' }
    : { state: 'unavailable', reason: 'catalog_timeout', message: 'The catalog read timed out. Reload to try a fresh read.' };
}

/**
 * A test that runs alone in a Node process of its own. Production keeps the slot
 * of a reader whose stop it cannot confirm for the life of its process. So a test
 * that leaves a stop unconfirmed on purpose, or whose real tree kill can fail for
 * a reader that is already exiting, would take that slot from every later test
 * here, and a test that needs all four slots could not count on having them. A
 * wrapper of the same name runs this file again with only this test registered,
 * and passes only when that run does. The child is this suite itself, so every
 * fixture, spy and assertion is unchanged.
 * @param {string} name
 * @param {{ timeout: number, skip?: string | false }} options
 * @param {(t: import('node:test').TestContext) => Promise<void>} body
 */
function isolatedTest(name, options, body) {
  if (isolatedName !== undefined) { test(name, options, body); return; }
  test(name, { ...options, timeout: options.timeout + 30_000 }, async t => {
    const env = { ...process.env, [ISOLATED_TEST_ENV]: name };
    // A run under `node --test` reports to its parent runner; this child reports to this test.
    delete env.NODE_TEST_CONTEXT;
    delete env.DUDE_TEST_SHARD;
    /** @type {{ code: number | null, output: string }} */
    const run = await new Promise((resolve, reject) => {
      const child = childProcess.spawn(process.execPath, ['--test-reporter=tap', fileURLToPath(import.meta.url)],
        { cwd: process.cwd(), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let output = '';
      child.stdout.on('data', chunk => { output += chunk; });
      child.stderr.on('data', chunk => { output += chunk; });
      child.once('error', reject);
      child.once('close', code => resolve({ code, output }));
    });
    for (const line of run.output.split(/\r?\n/)) if (/^\s*# /.test(line)) t.diagnostic(`isolated: ${line.trim()}`);
    assert.equal(run.code, 0, `the isolated run failed:\n${run.output}`);
    assert.match(run.output, /^# pass [1-9]/m, 'the isolated run ran its test');
    assert.match(run.output, /^# fail 0$/m);
  });
}

/**
 * Stop a stalled read through its root's observed bound, the quickest stop that
 * still answers the read: a 1 GiB file of no written data makes the reader's root
 * reach that bound at its next check.
 * @param {string} root the reader's own root
 */
function outgrowRoot(root) {
  const handle = fs.openSync(path.join(root, 'outgrown.bin'), 'wx');
  try { fs.ftruncateSync(handle, 2 ** 30); } finally { fs.closeSync(handle); }
}

/**
 * Every path under `folder` with its kind and, for a file, its size, read
 * without following any link. Nothing is read from a file.
 * @param {string} folder
 */
function shapeOf(folder) {
  return fs.readdirSync(folder, { recursive: true }).map(String).sort().map(name => {
    const stat = fs.lstatSync(path.join(folder, name));
    return `${name}:${stat.isFile() ? stat.size : stat.isDirectory() ? 'folder' : 'link'}`;
  });
}

/**
 * Run `readPacks` in a plain-Node driver that stands in for a Copilot CLI
 * extension host, so no global in this test process is patched. With
 * `action`, the driver runs that one `runPackAction` request instead. With
 * `executable: 'git'`, the driver's execPath is a real binary whose own parser
 * rejects a script path, like the CLI's single executable. A spawn of it runs
 * `cli/index.mjs`, as that executable runs only its own entry. The entry
 * mirrors the runtime's argv routing: any argument with the bootstrap's file
 * name runs the entry's own bootstrap, so `bootstrap: 'bare'` passes that name
 * alone, as a CLI may. The bootstrap mirrors the real parent check and
 * extension import. The driver inherits what a CLI gives an
 * extension: its entry module (a decoy here) and the CLI's PID. Only
 * allowlisted launch fields and environment keys reach the output. The driver
 * reports the home it has, which is the host's own, and the bootstrap records
 * the home it starts with, before it imports the extension, as the CLI's own
 * loader and bootstrap would find it.
 * @param {ReturnType<typeof packFixture>} fixture
 * @param {{executable: 'git'|'node', bootstrap?: 'current'|'changed'|'missing'|'bare', action?: Record<string, unknown>}} options
 */
function simulatedCliHost(fixture, { executable, bootstrap, action }) {
  const cli = path.join(fixture.temporary, 'cli');
  const cliBootstrap = path.join(cli, 'preloads', 'extension_bootstrap.mjs');
  const entry = path.join(cli, 'index.mjs');
  const decoy = path.join(cli, 'decoy-extension.mjs');
  const marker = path.join(cli, 'decoy-imported');
  const bootstrapHomes = path.join(cli, 'bootstrap-homes.jsonl');
  const driver = path.join(cli, 'host-driver.mjs');
  fs.mkdirSync(path.dirname(cliBootstrap), { recursive: true });
  fs.writeFileSync(entry, [
    "import fs from 'node:fs';",
    "import path from 'node:path';",
    "import { fileURLToPath, pathToFileURL } from 'node:url';",
    "const local = path.join(path.dirname(fileURLToPath(import.meta.url)), 'preloads', 'extension_bootstrap.mjs');",
    "if (process.argv.some(arg => path.basename(arg) === 'extension_bootstrap.mjs') && fs.existsSync(local)) {",
    '  await import(pathToFileURL(local).href);',
    '} else {',
    "  process.stderr.write('Invalid command format\\n');",
    '  process.exit(1);',
    '}',
  ].join('\n'));
  fs.writeFileSync(cliBootstrap, bootstrap === 'changed' ? 'process.exit(0);\n' : [
    "import fs from 'node:fs';",
    "import os from 'node:os';",
    "import { pathToFileURL } from 'node:url';",
    `const homes = ${JSON.stringify(HOME_VARIABLES)};`,
    `fs.appendFileSync(${JSON.stringify(bootstrapHomes)}, JSON.stringify({`,
    "  ...Object.fromEntries(homes.map(key => [key, process.env[key] ?? null])), homedir: os.homedir() }) + '\\n');",
    'if (process.ppid !== Number(process.env.COPILOT_EXTENSION_PARENT_PID)) process.exit(0);',
    'if (!process.env.EXTENSION_PATH) process.exit(1);',
    'await import(pathToFileURL(process.env.EXTENSION_PATH).href);',
  ].join('\n'));
  fs.writeFileSync(decoy, `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(marker)}, '');\nprocess.exit(1);\n`);
  const host = executable === 'git' ? executableOnPath('git') : process.execPath;
  const argvBootstrap = bootstrap === 'missing' ? path.join(cli, 'absent', 'preloads', 'extension_bootstrap.mjs')
    : bootstrap === 'bare' ? 'extension_bootstrap.mjs'
    : bootstrap ? cliBootstrap : null;
  fs.writeFileSync(driver, [
    "import childProcess from 'node:child_process';",
    "import os from 'node:os';",
    "import { syncBuiltinESMExports } from 'node:module';",
    'const node = process.execPath;',
    `const host = ${JSON.stringify(host)};`,
    'process.execPath = host;',
    `const argvBootstrap = ${JSON.stringify(argvBootstrap)};`,
    'if (argvBootstrap) process.argv.push(argvBootstrap);',
    `const homes = ${JSON.stringify(HOME_VARIABLES)};`,
    // The home this host has, before anything is launched.
    'const home = { ...Object.fromEntries(homes.map(key => [key, process.env[key] ?? null])), homedir: os.homedir() };',
    `const keys = ['EXTENSION_PATH', 'COPILOT_EXTENSION_PARENT_PID', 'TMP', 'TEMP', 'TMPDIR', 'GIT_TERMINAL_PROMPT',`,
    `  'GIT_HTTP_LOW_SPEED_LIMIT', 'GIT_HTTP_LOW_SPEED_TIME', ...homes, ${JSON.stringify(CATALOG_GIT_HOME_ENV)}];`,
    'const launches = [];',
    'const spawn = childProcess.spawn;',
    'childProcess.spawn = function (command, args, options = {}) {',
    '  const env = options.env ?? process.env;',
    '  launches.push({ command, args, stdio: options.stdio, detached: options.detached, windowsHide: options.windowsHide,',
    '    cwd: options.cwd, env: Object.fromEntries(keys.filter(key => env[key] !== undefined).map(key => [key, env[key]])) });',
    `  return command === host && host !== node ? spawn.call(this, node, [${JSON.stringify(entry)}, ...args], options)`,
    '    : spawn.call(this, command, args, options);',
    '};',
    'syncBuiltinESMExports();',
    ...(action ? [
      `const { runPackAction } = await import(${JSON.stringify(PACKS_MODULE)});`,
      `const action = await runPackAction(${JSON.stringify(fixture.root)}, AbortSignal.timeout(20_000), ${JSON.stringify(action)});`,
      'process.stdout.write(JSON.stringify({ execPath: process.execPath, hostPid: process.pid, home, action, launches }));',
    ] : [
      `const { readPacks } = await import(${JSON.stringify(PACKS_MODULE)});`,
      'const started = performance.now();',
      `const snapshot = await readPacks(${JSON.stringify(fixture.root)}, AbortSignal.timeout(20_000));`,
      'process.stdout.write(JSON.stringify({ execPath: process.execPath, hostPid: process.pid, home,',
      '  elapsedMs: performance.now() - started, coverage: snapshot.coverage,',
      '  packs: snapshot.catalog?.packs.map(pack => pack.name) ?? null, items: snapshot.items, launches }));',
    ]),
  ].join('\n'));
  const child = spawnSync(process.execPath, [driver], {
    cwd: fixture.root, encoding: 'utf8', timeout: 25_000, windowsHide: true,
    env: { ...process.env, EXTENSION_PATH: decoy, COPILOT_EXTENSION_PARENT_PID: String(process.pid) },
  });
  assert.equal(child.status, 0, child.stderr || String(child.error));
  const homesSeen = fs.existsSync(bootstrapHomes)
    ? fs.readFileSync(bootstrapHomes, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
  return { ...JSON.parse(child.stdout), host, cliBootstrap, decoy, marker, bootstrapHomes: homesSeen };
}

/**
 * A reader launch sees only its own temporary root and Git's prompt ban, keeps
 * the user's Git transfer settings, reports over IPC only, and runs in the
 * workspace.
 * @param {{env: Record<string, string | undefined>, stdio: unknown, windowsHide?: boolean, detached?: boolean, cwd?: string}} launch
 * @param {ReturnType<typeof packFixture>} fixture
 */
function assertIsolatedLaunch(launch, fixture) {
  const { TMP, TEMP, TMPDIR, GIT_TERMINAL_PROMPT } = launch.env;
  assert.equal(path.dirname(String(TMP)), fixture.scratch);
  assert.match(path.basename(String(TMP)), /^dude-canvas-packs-/);
  assert.deepEqual([TEMP, TMPDIR], [TMP, TMP], 'Compose checkouts stay in the acquisition root');
  assert.equal(GIT_TERMINAL_PROMPT, '0');
  for (const key of ['GIT_HTTP_LOW_SPEED_LIMIT', 'GIT_HTTP_LOW_SPEED_TIME']) {
    assert.equal(launch.env[key], process.env[key], `no ${key} is added`);
  }
  assert.deepEqual(launch.stdio, ['ignore', 'ignore', 'ignore', 'ipc']);
  assert.equal(launch.windowsHide, true);
  assert.equal(launch.detached, process.platform !== 'win32');
  assert.equal(launch.cwd, fixture.root);
}

/**
 * Absolute path of a non-Node executable on PATH, as a stand-in host binary.
 * @param {string} name
 */
function executableOnPath(name) {
  const extensions = process.platform === 'win32' ? ['.exe'] : [''];
  for (const directory of (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      const candidate = path.join(directory, `${name}${extension}`);
      try { if (fs.statSync(candidate).isFile()) return candidate; } catch { /* next PATH entry */ }
    }
  }
  return assert.fail(`${name} is required on PATH`);
}

/**
 * @param {string} url
 * @param {RequestInit & { path?: string }} [init]
 */
function call(url, { path = '/', ...init } = {}) {
  return fetch(new URL(path, url), init).catch(error => {
    // `fetch failed` alone names neither the request nor the transport cause.
    const cause = error?.cause;
    const detail = cause ? ` (${cause.code ?? cause.name}: ${cause.message})` : '';
    throw new Error(`${init.method ?? 'GET'} ${path}: ${error?.message}${detail}`, { cause: error });
  });
}

/**
 * 085/089: the page that `/` serves for one preference read. It is the shipped
 * `ui/index.html` with exactly its two bootstrap slots filled: the owned
 * appearance attributes and the fixed JSON slot, holding only the validated
 * preference values and the closed read-error code. Every other byte is the file's.
 * @param {{
 *   followAppTheme?: boolean,
 *   checkForUpdatesOnSessionStart?: boolean,
 *   theme?: 'clearline' | 'dude' | 'strata',
 *   mode?: 'light' | 'dark' | 'system',
 *   density?: 'comfortable' | 'compact',
 *   textScale?: 13 | 14 | 15 | 16,
 *   fontSource?: 'system' | 'theme',
 *   preferenceError?: 'preference_unreadable' | null,
 * }} [read]
 */
function servedPage({
  followAppTheme = false,
  checkForUpdatesOnSessionStart = true,
  theme = 'clearline',
  mode = 'light',
  density = 'comfortable',
  textScale = 14,
  fontSource = 'system',
  preferenceError = null,
} = {}) {
  const page = fs.readFileSync(new URL('./ui/index.html', import.meta.url), 'utf8');
  const attribute = 'data-dude-follow-app-theme="false"';
  const slot = '<script type="application/json" id="dude-canvas-bootstrap">{"followAppTheme":false,"preferenceError":null}</script>';
  assert.equal(page.split(attribute).length, 2, 'the shipped page has one bootstrap attribute');
  assert.equal(page.split(slot).length, 2, 'the shipped page has one bootstrap slot, holding the default');
  const attributes = `data-dude-follow-app-theme="${followAppTheme}"`
    + ` data-dude-theme="${theme}"`
    + ` data-dude-mode="${mode}"`
    + ` data-dude-density="${density}"`
    + ` data-dude-text-scale="${textScale}"`
    + ` data-dude-font-source="${fontSource}"`;
  const payload = {
    followAppTheme,
    checkForUpdatesOnSessionStart,
    theme,
    mode,
    density,
    textScale,
    fontSource,
    preferenceError,
  };
  return page.replace(attribute, () => attributes)
    .replace(slot, () => `<script type="application/json" id="dude-canvas-bootstrap">${JSON.stringify(payload)}</script>`);
}

/**
 * `fetch` normalizes the request path and refuses to set `host` or `origin`, so
 * tests that need any of them must drive the raw request line.
 * @param {import('node:http').Server} server
 * @param {{ path?: string, method?: string, headers?: Record<string, string>, body?: string }} [options]
 * @returns {Promise<number | undefined>}
 */
function rawStatus(server, { path = '/', method = 'GET', headers = {}, body } = {}) {
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port, method, path, headers }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    request.on('error', reject);
    if (body !== undefined) request.write(body);
    request.end();
  });
}

/**
 * The SDK has no local test double, so run an untouched copied runtime under a
 * package-shaped SDK boundary. IPC reports observations without consuming stdout,
 * which production reserves for JSON-RPC.
 */
function copiedExtensionHarness() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-extension-'));
  const extensionRoot = path.join(root, 'src/extensions/dude');
  const sdkRoot = path.join(extensionRoot, 'node_modules/@github/copilot-sdk');
  const driverPath = path.join(root, 'driver.mjs');
  fs.cpSync(EXTENSION_SOURCE_ROOT, extensionRoot, { recursive: true });
  fs.cpSync(ENGINE_SOURCE_ROOT, path.join(root, 'src/skills/dude-engine'), { recursive: true });
  fs.mkdirSync(path.join(root, 'src/skills/dude-compose'), { recursive: true });
  fs.copyFileSync(path.resolve(ENGINE_SOURCE_ROOT, '../dude-compose/compose.mjs'),
    path.join(root, 'src/skills/dude-compose/compose.mjs'));
  // The update controller's release check comes from the upgrade engine.
  for (const relative of ['upgrade.mjs', 'lib/release-source.mjs']) {
    const target = path.join(root, 'src/skills/dude-bundle-upgrade', ...relative.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.resolve(ENGINE_SOURCE_ROOT, '../dude-bundle-upgrade', ...relative.split('/')), target);
  }
  // 099: rich New Work intake reuses shared attachment validation from dude-feature-definition.
  fs.mkdirSync(path.join(root, 'src/skills/dude-feature-definition'), { recursive: true });
  fs.copyFileSync(
    path.resolve(ENGINE_SOURCE_ROOT, '../dude-feature-definition/attachments.mjs'),
    path.join(root, 'src/skills/dude-feature-definition/attachments.mjs'),
  );
  fs.mkdirSync(sdkRoot, { recursive: true });
  fs.writeFileSync(path.join(sdkRoot, 'package.json'), JSON.stringify({
    name: '@github/copilot-sdk',
    type: 'module',
    exports: { './extension': './extension.mjs' },
  }));
  fs.writeFileSync(path.join(sdkRoot, 'extension.mjs'), [
    // Counted per evaluation: the extension's fixed loader must import this same resolved module the driver does.
    'globalThis.__dudeSdkEvaluations = (globalThis.__dudeSdkEvaluations ?? 0) + 1;',
    'let canvas;',
    'let sessionOptions;',
    'let logCalls = 0;',
    'let joins = 0;',
    'export function createCanvas(value) { canvas = value; return value; }',
    'export async function joinSession(value) {',
    '  joins += 1;',
    '  sessionOptions = value;',
    '  return { log: async () => { logCalls += 1; throw new Error("rejected session log"); } };',
    '}',
    'export function registeredCanvas() { return canvas; }',
    'export function registeredSessionSummary() {',
    '  return {',
    '    joins,',
    '    evaluations: globalThis.__dudeSdkEvaluations,',
    '    optionKeys: Object.keys(sessionOptions).sort(),',
    '    toolNames: sessionOptions.tools.map((tool) => tool.name),',
    '    operationNames: sessionOptions.tools[0].parameters.properties.op.enum,',
    '    acknowledgmentKinds: sessionOptions.tools[0].parameters.properties.acknowledgment.properties.recognizes.enum,',
    '    hasOnEvent: typeof sessionOptions.onEvent === "function",',
    '    canvasCount: sessionOptions.canvases.length,',
    '  };',
    '}',
    'export function sessionLogCalls() { return logCalls; }',
    '',
  ].join('\n'));
  fs.writeFileSync(driverPath, [
    "import fs from 'node:fs';",
    'const originalWrite = process.stdout.write;',
    'const originalPath = process.env.PATH;',
    'let stdoutWrites = 0;',
    'process.stdout.write = () => { stdoutWrites += 1; return true; };',
    // 089: every request that would leave this machine is recorded, as its origin and path, and refused.
    'const loopbackFetch = globalThis.fetch;',
    'const outside = [];',
    'globalThis.fetch = (input, init) => {',
    '  const url = new URL(input instanceof Request ? input.url : String(input));',
    "  if (url.hostname === '127.0.0.1') return loopbackFetch(input, init);",
    '  outside.push(`${url.origin}${url.pathname}`);',
    "  return Promise.reject(new TypeError('offline extension harness'));",
    '};',
    'try {',
    "  fs.mkdirSync('.dude/ideas', { recursive: true });",
    // A bare missing bd can be verified optional absence. Initialization
    // evidence keeps this initial read unavailable on every host.
    "  fs.mkdirSync('.beads');",
    "  fs.writeFileSync('.dude/ideas/001-initial-unavailable.md', [",
    "    '---', 'title: initial-unavailable', 'slug: initial-unavailable',",
    "    'status: draft', 'spec_path:', '---', '', '## Idea', '', 'Initial acquisition fixture.',",
    "  ].join('\\n'));",
    "  process.env.PATH = '';",
    "  const sdk = await import('./src/extensions/dude/node_modules/@github/copilot-sdk/extension.mjs');",
    "  await import('./src/extensions/dude/extension.mjs');",
    '  const canvas = sdk.registeredCanvas();',
    "  const context = { instanceId: 'rejected-session-logs', input: { target: 'initial-unavailable' } };",
    '  const first = await canvas.open(context);',
    '  const second = await canvas.open(context);',
    '  const page = await fetch(first.url);',
    "  const projection = await (await fetch(new URL('/api/projection', first.url))).json();",
    "  const updates = await (await fetch(new URL('/api/updates', first.url))).json();",
    "  const githubSession = await (await fetch(new URL('/api/github-session', first.url))).json();",
    // 089: what opening, reopening and reading Canvas asked outside, apart from the explicit Sign in below.
    '  const startup = outside.splice(0);',
    "  const githubStart = await (await fetch(new URL('/api/github-session', first.url), { method: 'POST',",
    "    headers: { origin: new URL(first.url).origin, 'content-type': 'application/json' }, body: JSON.stringify({ op: 'start' }) })).json();",
    // Read the safe status, at most 50 times, until the attempt has ended.
    '  let githubEnded = githubStart;',
    "  for (let reads = 0; reads < 50 && githubEnded.state === 'requesting'; reads += 1) {",
    '    await new Promise((resolve) => setTimeout(resolve, 20));',
    "    githubEnded = await (await fetch(new URL('/api/github-session', first.url))).json();",
    '  }',
    '  const signIn = outside.splice(0);',
    '  await canvas.onClose({ instanceId: context.instanceId });',
    '  let portRefused = false;',
    '  try { await fetch(first.url); } catch { portRefused = true; }',
    '  await canvas.onClose({ instanceId: context.instanceId });',
    '  process.send?.({',
    '    first, second, pageStatus: page.status, projection, updates, githubSession, githubStart, githubEnded,',
    '    outside: { startup, signIn, close: outside }, portRefused,',
    '    sessionLogCalls: sdk.sessionLogCalls(), stdoutWrites,',
    '    sessionRegistration: sdk.registeredSessionSummary(),',
    '  });',
    '} catch (error) {',
    "  process.send?.({ error: error instanceof Error ? error.stack : String(error), stdoutWrites });",
    '} finally {',
    '  process.stdout.write = originalWrite;',
    "  if (originalPath === undefined) delete process.env.PATH; else process.env.PATH = originalPath;",
    '}',
    '',
  ].join('\n'));
  return {
    root,
    /** @returns {Promise<{result:any,stdout:string,stderr:string}>} */
    run() {
      return new Promise((resolve, reject) => {
        const child = fork(driverPath, [], { cwd: root, silent: true });
        const stdout = [];
        const stderr = [];
        let result = null;
        let settled = false;
        const finish = (callback) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          callback();
        };
        child.stdout?.on('data', (chunk) => stdout.push(chunk));
        child.stderr?.on('data', (chunk) => stderr.push(chunk));
        child.on('message', (message) => {
          result = message;
        });
        child.on('error', (error) => finish(() => reject(error)));
        child.on('exit', (code, signal) => finish(() => {
          if (result) {
            resolve({
              result,
              stdout: Buffer.concat(stdout).toString('utf8'),
              stderr: Buffer.concat(stderr).toString('utf8'),
            });
            return;
          }
          reject(new Error(`extension fixture exited ${code ?? 'null'} (${signal ?? 'none'}) without IPC result`));
        }));
        const timeout = setTimeout(() => {
          child.kill('SIGKILL');
          finish(() => reject(new Error('extension fixture timed out')));
        }, 5_000);
      });
    },
  };
}

test('open binds an OS-assigned loopback port and serves the shipped workspace shell', async () => {
  const { log } = recorder();
  const instance = await openInstance('bind-1', log);
  try {
    const address = instance.server.address();
    assert.ok(address && typeof address === 'object');
    assert.equal(address.address, '127.0.0.1');
    assert.ok(address.port > 0);
    assert.match(instance.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);

    const response = await call(instance.url);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /^text\/html/);
    const body = await response.text();
    assert.match(body, /<title>Dude<\/title>/);
    assert.match(body, /<script type="module" src="\/assets\/app\.js"><\/script>/);
    assert.doesNotMatch(body, /new EventSource\("\/events"\)/,
      'the React data owner, not the bootstrap document, owns the one event stream');
    assert.match(body, /recorded work and current owner requests/);
  } finally {
    await closeInstance('bind-1');
  }
});

test('open is idempotent by instanceId and distinct instances get distinct servers', async () => {
  const { log } = recorder();
  const first = await openInstance('same', log);
  const second = await openInstance('same', log);
  const other = await openInstance('other', log);
  try {
    assert.equal(second, first);
    assert.equal(second.url, first.url);
    assert.notEqual(other.url, first.url);
  } finally {
    await closeInstance('same');
    await closeInstance('other');
  }
});

test('concurrent opens for one instanceId start exactly one server', async () => {
  const { log } = recorder();
  const [first, second] = await Promise.all([
    openInstance('race', log),
    openInstance('race', log),
  ]);
  try {
    assert.equal(second, first);
  } finally {
    await closeInstance('race');
  }
});

test('only exact workspace shell assets are served with fixed MIME and cache headers', async () => {
  // Arrange
  const { log } = recorder();
  const instance = await openInstance('routes', log);
  try {
    const expectedAssets = [
      ['/', 'text/html; charset=utf-8', 'ui/index.html'],
      ['/assets/app.css', 'text/css; charset=utf-8', 'ui/assets/app.css'],
      ['/assets/app.js', 'text/javascript; charset=utf-8', 'ui/assets/app.js'],
      ['/assets/app.js.LEGAL.txt', 'text/plain; charset=utf-8', 'ui/assets/app.js.LEGAL.txt'],
    ];

    // Act + Assert
    assert.deepEqual(Object.keys(ASSET_ROUTES), expectedAssets.map(([route]) => route));
    for (const [route, mime, relative] of expectedAssets) {
      const response = await call(instance.url, { path: route });
      assert.equal(response.status, 200, `GET ${route}`);
      assert.equal(response.headers.get('content-type'), mime, `MIME for ${route}`);
      assert.equal(response.headers.get('cache-control'), 'no-store', `cache policy for ${route}`);
      assert.equal(
        await response.text(),
        // 085: the page carries the bootstrap of the owned home, which holds no saved choice.
        route === '/' ? servedPage() : fs.readFileSync(new URL(`./${relative}`, import.meta.url), 'utf8'),
        `exact bytes for ${route}`,
      );
    }

    for (const route of [
      '/index.html',
      '/ui/index.html',
      '/assets/',
      '/assets/app.css/',
      '/assets/nested/app.css',
      '/assets/app.css.map',
      '/assets/app.js/',
      '/assets/nested/app.js',
      '/assets/app.js.map',
      '/lib/canvas-server.mjs',
      '/api/state',
      '/review',
      '/nope',
    ]) {
      const response = await call(instance.url, { path: route });
      assert.equal(response.status, 404, `unknown path ${route}`);
    }
    assert.equal(await rawStatus(instance.server, { path: '/../extension.mjs' }), 404);
    for (const [route] of expectedAssets) {
      for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) {
        assert.equal(
          await rawStatus(instance.server, { path: route, method }),
          404,
          `${method} ${route} is not an asset route`,
        );
      }
    }
  } finally {
    await closeInstance('routes');
  }
});

test('111 Static stylesheet: /assets/app.css serves exact CSS bytes, rejects unlisted/malformed /assets/* paths, and returns 404 under the post-upgrade write gate', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-app-css-'));
  writeDraft(root, '001', 'app-css-fixture');
  const expectedBytes = fs.readFileSync(new URL('./ui/assets/app.css', import.meta.url));
  const controller = /** @type {any} */ ({
    gate: 'open',
    matchesRoot: (/** @type {string} */ candidate) => path.resolve(candidate) === path.resolve(root),
    subscribe: () => () => {},
    release: async () => {},
    read: async () => ({ update: { phase: controller.gate === 'open' ? 'idle' : 'applied', targetRef: 'v2.0.0' }, kept: [] }),
  });
  const instance = await openInstance('app-css-route', () => {}, Object.freeze({ complete: true }), { root }, null, controller);
  try {
    // Active state: serves exact bytes with text/css; charset=utf-8 and no-store.
    const active = await call(instance.url, { path: '/assets/app.css' });
    assert.equal(active.status, 200);
    assert.equal(active.headers.get('content-type'), 'text/css; charset=utf-8');
    assert.equal(active.headers.get('cache-control'), 'no-store');
    assert.deepEqual(Buffer.from(await active.arrayBuffer()), expectedBytes, 'exact app.css bytes');

    // Unlisted and malformed /assets/* paths and non-GET methods are refused with 404.
    for (const badPath of [
      '/assets/app.css/',
      '/assets/app.css.map',
      '/assets/nested/app.css',
      '/assets/styles.css',
      '/assets/app.CSS',
    ]) {
      assert.equal((await call(instance.url, { path: badPath })).status, 404, `GET ${badPath}`);
    }
    assert.equal(await rawStatus(instance.server, { path: '/assets/../extension.mjs' }), 404);
    assert.equal(await rawStatus(instance.server, { path: '/assets/%2e%2e/extension.mjs' }), 404);
    assert.equal(await rawStatus(instance.server, { path: '/assets/app%2ecss' }), 404);
    for (const method of ['POST', 'PUT', 'DELETE', 'HEAD']) {
      assert.equal(await rawStatus(instance.server, { path: '/assets/app.css', method }), 404, `${method} /assets/app.css`);
    }

    // Post-upgrade write gate active: /assets/app.css returns 404 while GET / serves inert HTML without /assets/app.css.
    for (const gateState of ['applying', 'closed']) {
      controller.gate = gateState;
      const gated = await call(instance.url, { path: '/assets/app.css' });
      assert.equal(gated.status, 404, `/assets/app.css returns 404 when write gate is ${gateState}`);
      assert.deepEqual(await gated.json(), { error: 'Not found.' });
      const inert = await call(instance.url);
      assert.equal(inert.status, 200);
      assert.equal(/app\.css|\/assets\//i.test(await inert.text()), false, 'inert page does not link /assets/app.css');
    }
  } finally {
    await closeInstance('app-css-route');
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('provider instances serve exact allowlisted Review static files while default read-only instances stay useful', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-review-static-'));
  const expected = [
    ['/review/engine.mjs', 'text/javascript; charset=utf-8', 'ui/review/engine.mjs'],
    ['/review/geometry.mjs', 'text/javascript; charset=utf-8', 'ui/review/geometry.mjs'],
    ['/review/shapes.mjs', 'text/javascript; charset=utf-8', 'ui/review/shapes.mjs'],
    ['/review/inspector.mjs', 'text/javascript; charset=utf-8', 'ui/review/inspector.mjs'],
    ['/review/panel.mjs', 'text/javascript; charset=utf-8', 'ui/review/panel.mjs'],
    ['/review/capture.mjs', 'text/javascript; charset=utf-8', 'ui/review/capture.mjs'],
    ['/review/bridge.mjs', 'text/javascript; charset=utf-8', 'ui/review/bridge.mjs'],
    ['/review/image-editor.mjs', 'text/javascript; charset=utf-8', 'ui/review/image-editor.mjs'],
    ['/review/styles.css', 'text/css; charset=utf-8', 'ui/review/styles.css'],
    ['/review/NOTICE.txt', 'text/plain; charset=utf-8', 'ui/review/NOTICE.txt'],
  ];
  const provider = /** @type {any} */ ({
    matchesRoot: (candidate) => path.resolve(candidate) === path.resolve(root),
    subscribe: () => () => {},
  });
  const plain = await openInstance('review-static-plain', () => {}, Object.freeze({ complete: true }));
  const enabled = await openInstance(
    'review-static-enabled',
    () => {},
    Object.freeze({ complete: true }),
    { root },
    provider,
  );
  try {
    // Act + Assert
    assert.equal((await call(plain.url)).status, 200, 'the existing shell is independent of Review');
    assert.equal((await call(plain.url, { path: '/review/engine.mjs' })).status, 404);
    assert.equal((await call(plain.url, { path: '/review/image-editor.mjs' })).status, 404);
    assert.deepEqual(Object.keys(REVIEW_ASSET_ROUTES), expected.map(([route]) => route));
    for (const [route, mime, relative] of expected) {
      for (const origin of [undefined, 'null']) {
        const response = await call(enabled.url, {
          path: route,
          ...(origin ? { headers: { origin } } : {}),
        });
        assert.equal(response.status, 200, `${route} from ${origin ?? 'same-origin navigation'}`);
        assert.equal(response.headers.get('content-type'), mime);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        assert.equal(response.headers.get('access-control-allow-origin'), '*');
        assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
        assert.deepEqual(
          Buffer.from(await response.arrayBuffer()),
          fs.readFileSync(new URL(`./${relative}`, import.meta.url)),
          `exact adopted bytes for ${route}`,
        );
      }
    }
    for (const route of [
      '/review/unlisted.mjs',
      '/review/nested/engine.mjs',
      '/review/engine.test.mjs',
      '/review/package.json',
      '/review/node_modules/dependency/index.mjs',
      '/frontend/app.jsx',
    ]) {
      assert.equal((await call(enabled.url, { path: route })).status, 404, route);
    }
    assert.equal(
      await rawStatus(enabled.server, { path: '/review/../extension.mjs' }),
      404,
      'review traversal never becomes a static source read',
    );
  } finally {
    await closeInstance('review-static-plain');
    await closeInstance('review-static-enabled');
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('T011 work-index route is an exact read-only GET over the production reader', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-work-index-'));
  writeDraft(root, '001', 'route-fixture');
  const bd = installBdFixture([{ output: [] }, { output: [] }]);
  await bd.run(async () => {
    const instance = await openInstance(
      'work-index-route',
      () => {},
      Object.freeze({ complete: true }),
      { root },
    );
    try {
      // Act
      const response = await call(instance.url, { path: '/api/work-index' });
      const body = await response.json();

      // Assert
      assert.equal(response.status, 200);
      assert.deepEqual(Object.keys(body).sort(), [
        'contexts', 'coverage', 'inventoryIdentity', 'items', 'readAt',
        'rootIdentity', 'sourceIdentity', 'sources', 'workspace', 'workspaceId',
      ]);
      assert.equal(body.contexts.length, 1);
      assert.equal(body.items[0].ideaPath, '.dude/ideas/001-route-fixture.md');
      assert.equal(body.items[0].basis, 'idea-ledger');
      assert.equal(body.items[0].taskCounts, null);
      assert.equal(body.coverage.inventory.state, 'current');
      assert.equal((await call(instance.url, { path: '/api/work-index?target=route-fixture' })).status, 404);
      assert.equal((await call(instance.url, { path: '/api/work-index/' })).status, 404);
      assert.equal((await call(instance.url, { path: '/api/work-index', method: 'POST' })).status, 404);
      assert.deepEqual(bd.calls.map(({ args }) => args), [BD_LIST_CALL, BD_LIST_CALL]);
    } finally {
      await closeInstance('work-index-route');
    }
  });
  fs.rmSync(root, { recursive: true, force: true });
});

test('T001 packs GET preserves complete catalog metadata and profile-ordered installed files/source without writes', async () => {
  const fixture = packFixture();
  const remoteSource = { type: 'remote', repository: 'https://example.test/packs',
    requested_ref: 'v1.2.3', resolved_commit: 'a'.repeat(40) };
  const installed = {
    zulu: fixture.entry('zulu', remoteSource),
    alpha: { ...fixture.entry('alpha'), files: [
      '.github/agents/dude-pack-alpha-worker.agent.md', '.github/skills/dude-pack-alpha-helper',
    ] },
    retired: fixture.entry('retired'),
  };
  fixture.profile(installed);
  const names = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'zulu'];
  fixture.catalog(names);
  // Source identity and membership do not claim integrity of installed bytes.
  const artifact = path.join(fixture.root, installed.alpha.files[0]);
  fs.mkdirSync(path.dirname(artifact), { recursive: true });
  fs.writeFileSync(artifact, 'locally changed installed bytes');
  const before = snapshotFiles(fixture.root);
  let sends = 0;
  const provider = /** @type {any} */ ({
    matchesRoot: root => root === fixture.root, subscribe: () => () => {},
    respond() { sends += 1; }, captureIdea() { sends += 1; }, requestImport() { sends += 1; },
  });
  const instance = await openInstance('packs-local', () => {}, { complete: true }, { root: fixture.root }, provider);
  try {
    const response = await call(instance.url, { path: DISCOVER });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.equal(body.coverage.installed.state, 'current');
    assert.equal(body.coverage.catalog.state, 'current');
    assert.deepEqual(body.installed, { enabled_packs: ['alpha', 'retired', 'zulu'], installed });
    assert.equal(body.catalog.origin, 'local');
    assert.deepEqual(body.catalog.packs, names.map(name => ({
      name, description: `${name} full description <script>inert()</script>`,
      use_cases: ['writing', 'ui'], installed: Object.hasOwn(installed, name), documents: [fixturePackDocument(name)],
    })));
    assert.deepEqual(body.items.map(item => item.name), ['zulu', 'alpha', 'retired', ...names.filter(name => !Object.hasOwn(installed, name))]);
    assert.deepEqual(body.items.find(item => item.name === 'retired'), installedRow('retired', installed.retired));
    assert.deepEqual(body.items[0].source, remoteSource);
    assert.match(body.workspaceId, /^sha256:[a-f0-9]{64}$/);
    assert.match(body.rootIdentity, /^sha256:[a-f0-9]{64}$/);
    assert.match(body.profileRevision, /^sha256:[a-f0-9]{64}$/);
    assert.equal(Number.isNaN(Date.parse(body.readAt)), false);
    assert.equal(sends, 0);
    assert.deepEqual(snapshotFiles(fixture.root), before);
  } finally {
    await closeInstance('packs-local');
    fixture.cleanup();
  }
});

test('T001 packs GET does not invent prototype membership for a catalog named constructor', async () => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['constructor']);
  const before = snapshotFiles(fixture.root);
  const instance = await openInstance('packs-prototype', () => {}, { complete: true }, { root: fixture.root });
  try {
    const body = await (await call(instance.url, { path: DISCOVER })).json();
    assert.equal(body.coverage.installed.state, 'empty');
    assert.equal(body.coverage.catalog.state, 'current');
    assert.deepEqual(body.installed, { enabled_packs: [], installed: {} });
    assert.equal(Object.hasOwn(body.installed.installed, 'constructor'), false);
    assert.equal(body.installed.installed.constructor, Object.prototype.constructor);
    assert.deepEqual(body.catalog.packs, [{
      name: 'constructor', installed: false,
      description: 'constructor full description <script>inert()</script>', use_cases: ['writing', 'ui'],
      documents: [fixturePackDocument('constructor')],
    }], 'Compose reports valid catalog metadata without installed membership');
    assert.deepEqual(body.items, [{
      ...body.catalog.packs[0], files: null, source: null,
      key: `pack:constructor@${body.sources.defaultKey}`, sourceKey: body.sources.defaultKey, provenance: null,
    }], 'an inherited constructor must not become installed membership in the join');
    assert.deepEqual(snapshotFiles(fixture.root), before);

    const installed = { constructor: fixture.entry('constructor') };
    fixture.profile(installed);
    const installedBefore = snapshotFiles(fixture.root);
    const current = await (await call(instance.url, { path: DISCOVER })).json();
    assert.equal(current.coverage.installed.state, 'current');
    assert.deepEqual(current.installed, { enabled_packs: ['constructor'], installed });
    assert.deepEqual(current.items, [{
      ...body.catalog.packs[0], installed: true, ...installed.constructor,
      key: 'pack:constructor', sourceKey: null, provenance: 'unlisted',
    }], 'an own constructor entry remains authoritative');
    assert.deepEqual(snapshotFiles(fixture.root), installedBefore);
  } finally {
    await closeInstance('packs-prototype');
    fixture.cleanup();
  }
});

test('T001 packs GET uses the configured remote catalog and retains installed-only records on its failure', async () => {
  const fixture = packFixture();
  fixture.profile({ retired: fixture.entry('retired') });
  const names = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf'];
  const remote = remotePackCatalog(fixture, names);
  const before = snapshotFiles(fixture.root);
  const instance = await openInstance('packs-remote', () => {}, { complete: true }, { root: fixture.root });
  try {
    const response = await call(instance.url, { path: DISCOVER });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.catalog.origin, `${remote.source} @ main`);
    assert.deepEqual(body.catalog.packs.map(pack => pack.name), names);
    assert.equal(body.catalog.packs[6].description, 'golf full description <script>inert()</script>');
    assert.deepEqual(body.catalog.packs[6].use_cases, ['writing', 'ui']);
    assert.deepEqual(body.items[0].source, fixture.entry('retired').source);

    fs.renameSync(remote.repository, `${remote.repository}-offline`);
    const failed = await (await call(instance.url, { path: DISCOVER })).json();
    assert.equal(failed.coverage.installed.state, 'current');
    assert.equal(failed.coverage.catalog.state, 'unavailable');
    assert.match(failed.coverage.catalog.message, /failed to fetch source/);
    assert.equal(failed.catalog, null, 'a failed current read must not reuse the prior remote catalog');
    assert.deepEqual(failed.installed, body.installed);
    assert.deepEqual(failed.items, [body.items[0]]);
    assert.deepEqual(snapshotFiles(fixture.root), before);
  } finally {
    await closeInstance('packs-remote');
    fixture.cleanup();
  }
});

for (const names of [['alpha'], []]) {
  test(`T001 packs GET rejects configured linked catalog ancestors with ${names.length ? 'populated' : 'empty'} catalogs`, async () => {
    const fixture = packFixture();
    const installed = { retired: fixture.entry('retired') };
    fixture.profile(installed);
    fs.rmSync(fixture.library, { recursive: true });
    const source = path.join(fixture.temporary, 'configured-source');
    // A nested catalog setting, so the configured upstream folder has a catalog ancestor that can become a link.
    const sourceLibrary = path.join(source, 'resources');
    const sourceCatalog = path.join(sourceLibrary, 'capabilities');
    fs.mkdirSync(sourceCatalog, { recursive: true });
    fixture.catalog(names, sourceCatalog);
    fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
      `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: source, source_ref: 'main', packs_path: 'resources/capabilities' })}\n\`\`\`\n`);
    const before = snapshotFiles(fixture.root);
    const id = `packs-linked-source-${names.length}`;
    const instance = await openInstance(id, () => {}, { complete: true }, { root: fixture.root });
    try {
      const valid = await (await call(instance.url, { path: DISCOVER })).json();
      assert.equal(valid.coverage.installed.state, 'current');
      assert.deepEqual(valid.installed, { enabled_packs: ['retired'], installed });
      assert.equal(valid.coverage.catalog.state, names.length ? 'current' : 'empty');
      assert.equal(valid.catalog.origin, `source ${source}`);
      assert.deepEqual(valid.catalog.packs.map(pack => pack.name), names);

      // Change only the library ancestor. The configured root, profile and all
      // catalog bytes remain valid, so no parser/installed guard can mask this.
      const outside = path.join(fixture.temporary, 'outside-resources');
      fs.renameSync(sourceLibrary, outside);
      fs.symlinkSync(outside, sourceLibrary, process.platform === 'win32' ? 'junction' : 'dir');
      const outsideBefore = snapshotFiles(outside);
      const body = await (await call(instance.url, { path: DISCOVER })).json();
      assert.equal(body.coverage.installed.state, 'current');
      assert.deepEqual(body.installed, valid.installed);
      assert.equal(body.coverage.catalog.state, 'unavailable');
      assert.match(body.coverage.catalog.message, /symbolic link 'resources'/);
      assert.equal(body.catalog, null);
      assert.deepEqual(body.items, [installedRow('retired', installed.retired)]);
      assert.deepEqual(snapshotFiles(fixture.root), before);
      assert.deepEqual(snapshotFiles(outside), outsideBefore);
      assert.equal(fs.lstatSync(sourceLibrary).isSymbolicLink(), true, 'the reader does not repair the source');
      assert.deepEqual(fs.readdirSync(fixture.scratch), []);
    } finally {
      await closeInstance(id);
      fixture.cleanup();
    }
  });
}

test('T001 packs GET distinguishes confirmed empty from malformed or unsafe installed authority', async () => {
  const fixture = packFixture();
  const instance = await openInstance('packs-authority', () => {}, { complete: true }, { root: fixture.root });
  try {
    const empty = await (await call(instance.url, { path: DISCOVER })).json();
    assert.equal(empty.coverage.installed.state, 'empty');
    assert.equal(empty.coverage.catalog.state, 'empty');
    assert.deepEqual(empty.installed, { enabled_packs: [], installed: {} });
    assert.deepEqual(empty.items, []);
    for (const content of [
      '# Profile\n\n```json\nnot JSON\n```\n',
      `# Profile\n\n\`\`\`json\n${JSON.stringify({ installed: {
        alpha: { ...fixture.entry('alpha'), files: ['.github/agents/../dude-pack-alpha-worker.agent.md'] },
      } })}\n\`\`\`\n`,
    ]) {
      fs.writeFileSync(fixture.profilePath, content);
      const before = snapshotFiles(fixture.root);
      const body = await (await call(instance.url, { path: DISCOVER })).json();
      assert.equal(body.coverage.installed.state, 'unavailable');
      assert.equal(body.coverage.catalog.state, 'unavailable');
      assert.equal(body.installed, null);
      assert.equal(body.catalog, null);
      assert.equal(body.items, null);
      assert.deepEqual(snapshotFiles(fixture.root), before);
    }
  } finally {
    await closeInstance('packs-authority');
    fixture.cleanup();
  }
});

test('T001 packs GET keeps installed authority when catalog metadata is invalid', async () => {
  const fixture = packFixture();
  const installed = { alpha: fixture.entry('alpha') };
  fixture.profile(installed);
  fixture.catalog(['alpha']);
  fs.writeFileSync(path.join(fixture.library, 'alpha/pack.md'), '---\nname: alpha\nuse-cases: ui\n---\n');
  const before = snapshotFiles(fixture.root);
  const instance = await openInstance('packs-bad-catalog', () => {}, { complete: true }, { root: fixture.root });
  try {
    const body = await (await call(instance.url, { path: DISCOVER })).json();
    assert.equal(body.coverage.installed.state, 'current');
    assert.equal(body.coverage.catalog.state, 'unavailable');
    assert.match(body.coverage.catalog.message, /invalid metadata.*use-cases/);
    assert.deepEqual(body.installed.installed, installed);
    assert.deepEqual(body.items, [installedRow('alpha', installed.alpha)]);
    assert.equal(body.catalog, null);
    assert.deepEqual(snapshotFiles(fixture.root), before);
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'temporary source acquisition is cleaned on failure');
  } finally {
    await closeInstance('packs-bad-catalog');
    fixture.cleanup();
  }
});

test('T001 packs GET rejects linked profile parents and linked recorded destinations without reading them as empty', async () => {
  const fixture = packFixture();
  const installed = { alpha: { ...fixture.entry('alpha'), files: ['.github/skills/dude-pack-alpha-helper'] } };
  fixture.profile(installed);
  fixture.catalog(['alpha']);
  const outside = path.join(fixture.temporary, 'outside');
  fs.mkdirSync(outside);
  fs.mkdirSync(path.join(fixture.root, '.github/skills'), { recursive: true });
  const link = path.join(fixture.root, installed.alpha.files[0]);
  fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  const profileBytes = fs.readFileSync(fixture.profilePath);
  const instance = await openInstance('packs-linked', () => {}, { complete: true }, { root: fixture.root });
  try {
    const artifact = await (await call(instance.url, { path: '/api/packs' })).json();
    assert.equal(artifact.coverage.installed.state, 'unavailable');
    assert.match(artifact.coverage.installed.message, /symbolic link/);
    assert.equal(artifact.installed, null);
    fs.unlinkSync(link);
    const metadata = path.dirname(fixture.profilePath);
    const moved = path.join(outside, 'metadata');
    fs.renameSync(metadata, moved);
    fs.symlinkSync(moved, metadata, process.platform === 'win32' ? 'junction' : 'dir');
    const parent = await (await call(instance.url, { path: '/api/packs' })).json();
    assert.equal(parent.coverage.installed.state, 'unavailable');
    assert.match(parent.coverage.installed.message, /symbolic link/);
    assert.equal(parent.installed, null);
    assert.equal(parent.items, null);
    assert.deepEqual(fs.readFileSync(path.join(moved, 'profile.md')), profileBytes);
  } finally {
    await closeInstance('packs-linked');
    fixture.cleanup();
  }
});

test('T001 packs GET retains large complete contexts, omitted metadata and fresh local replacements', async t => {
  const fixture = packFixture();
  const names = Array.from({ length: 128 }, (_, index) => `pack-${String(index).padStart(3, '0')}`);
  const order = names.filter((_, index) => index % 2 === 0).reverse();
  fixture.profile(Object.fromEntries(order.map(name => [name, fixture.entry(name)])));
  fixture.catalog(names);
  fs.writeFileSync(path.join(fixture.library, names[127], 'pack.md'), `---\nname: ${names[127]}\n---\n`);
  const before = snapshotFiles(fixture.root);
  const spy = spawnSpy(t);
  const instance = await openInstance('packs-complete', () => {}, { complete: true }, { root: fixture.root });
  try {
    const body = await (await call(instance.url, { path: DISCOVER })).json();
    assert.equal(body.catalog.packs.length, 128);
    assert.deepEqual(body.catalog.packs.map(pack => pack.name), names);
    assert.deepEqual(body.items.slice(0, 64).map(pack => pack.name), order);
    assert.deepEqual(body.items.slice(64).map(pack => pack.name), names.filter((_, index) => index % 2 === 1));
    assert.equal(body.catalog.packs[127].description, '');
    assert.deepEqual(body.catalog.packs[127].use_cases, []);
    assert.equal(spy.readers().length, 1, 'there is one acquisition, not a reader per row or page');
    assert.deepEqual(snapshotFiles(fixture.root), before);
    const description = 'Complete replacement description. '.repeat(4096);
    fs.writeFileSync(path.join(fixture.library, names[127], 'pack.md'),
      `---\nname: ${names[127]}\ndescription: ${JSON.stringify(description)}\nuse-cases: [writing]\n---\n`);
    const replaced = snapshotFiles(fixture.root);
    const fresh = await (await call(instance.url, { path: DISCOVER })).json();
    assert.equal(fresh.catalog.packs[127].description, description, 'metadata is not shortened');
    assert.deepEqual(fresh.catalog.packs[127].use_cases, ['writing']);
    assert.equal(fresh.profileRevision, body.profileRevision);
    assert.equal(spy.readers().length, 2, 'a completed read is not cached');
    assert.deepEqual(snapshotFiles(fixture.root), replaced);
    assert.deepEqual(fs.readdirSync(fixture.scratch), []);
  } finally {
    await closeInstance('packs-complete');
    fixture.cleanup();
  }
});

test('T001 packs GET rejects source/root/path overrides, bodies, other methods and foreign origins', async () => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const before = snapshotFiles(fixture.root);
  const instance = await openInstance('packs-gates', () => {}, { complete: true }, { root: fixture.root });
  const host = new URL(instance.url).host;
  try {
    // A valid companion root and catalog ensure these refusals exercise the route gate.
    assert.equal((await call(instance.url, { path: '/api/packs' })).status, 200);
    for (const suffix of ['?root=elsewhere', '?source=file:///elsewhere', '?ref=other', '?library=elsewhere',
      '?path=../profile.md', '?useCase=ui', '?command=add', '?', '/']) {
      assert.equal(await rawStatus(instance.server, { path: `/api/packs${suffix}`, headers: { host } }), 404, suffix);
    }
    assert.equal(await rawStatus(instance.server, { path: '/api/packs', method: 'POST', headers: { host } }), 404);
    assert.equal(await rawStatus(instance.server, { path: '/api/packs', headers: {
      host, 'content-type': 'application/json', 'content-length': '2',
    }, body: '{}' }), 400);
    assert.equal(await rawStatus(instance.server, { path: '/api/packs', headers: { host, origin: 'https://example.test' } }), 403);
    assert.deepEqual(snapshotFiles(fixture.root), before);
  } finally {
    await closeInstance('packs-gates');
    fixture.cleanup();
  }
});

test('T001 packs GET rejects a profile preimage race across successful reads', async t => {
  const fixture = packFixture();
  fixture.profile({ alpha: fixture.entry('alpha') });
  fixture.catalog(['alpha', 'bravo']);
  const next = serializeProfileDocument({ installed: { bravo: fixture.entry('bravo') } }, { root: fixture.root });
  const instance = await openInstance('packs-profile-race', () => {}, { complete: true }, { root: fixture.root });
  const original = fs.readFileSync;
  let reads = 0;
  t.mock.method(fs, 'readFileSync', function (file, ...args) {
    const bytes = original.call(this, file, ...args);
    if (file === fixture.profilePath && ++reads === 2) fs.writeFileSync(fixture.profilePath, next);
    return bytes;
  });
  try {
    const response = await call(instance.url, { path: '/api/packs' });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(reads >= 3, 'the final profile check must observe the valid replacement');
    assert.equal(body.coverage.installed.state, 'stale');
    assert.equal(body.coverage.installed.reason, 'profile_changed');
    assert.equal(body.coverage.catalog.reason, 'profile_changed');
    assert.equal(body.installed, null);
    assert.equal(body.catalog, null);
    assert.equal(body.items, null, 'never join old installed files to new membership');
    assert.equal(fs.readFileSync(fixture.profilePath, 'utf8'), next, 'a read must not restore or repair raced bytes');
  } finally {
    t.mock.restoreAll();
    await closeInstance('packs-profile-race');
    fixture.cleanup();
  }
});

test('T001 packs GET rejects a replaced workspace even with identical profile and catalog bytes', async t => {
  const fixture = packFixture();
  fixture.profile({ alpha: fixture.entry('alpha') });
  fixture.catalog(['alpha']);
  const original = fs.readFileSync;
  let reads = 0;
  const instance = await openInstance('packs-root-race', () => {}, { complete: true }, { root: fixture.root });
  t.mock.method(fs, 'readFileSync', function (file, ...args) {
    const bytes = original.call(this, file, ...args);
    if (file === fixture.profilePath && ++reads === 2) {
      const previous = path.join(fixture.temporary, 'previous-workspace');
      fs.renameSync(fixture.root, previous);
      fs.cpSync(previous, fixture.root, { recursive: true });
    }
    return bytes;
  });
  try {
    const body = await (await call(instance.url, { path: '/api/packs' })).json();
    assert.ok(reads >= 3);
    assert.equal(body.coverage.installed.reason, 'workspace_changed');
    assert.equal(body.coverage.catalog.reason, 'workspace_changed');
    assert.equal(body.installed, null);
    assert.equal(body.catalog, null);
  } finally {
    t.mock.restoreAll();
    await closeInstance('packs-root-race');
    fixture.cleanup();
  }
});

test('T001 packs GET coalesces live reads, stays responsive and stops its reader tree on close', { timeout: 15_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const listener = await silentGitListener(t);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  stallCatalog(fixture, listener.url('git'));
  const instance = await openInstance('packs-close', () => {}, { complete: true }, { root: fixture.root });
  const firstController = new AbortController();
  let requests = 0, disconnected, joined;
  const firstClosed = new Promise(resolve => { disconnected = resolve; });
  const secondJoined = new Promise(resolve => { joined = resolve; });
  instance.server.on('request', (req, res) => {
    if (req.url !== DISCOVER) return;
    requests += 1;
    if (requests === 1) res.once('close', disconnected);
    if (requests === 2) joined();
  });
  let tree = /** @type {ProcessRow[]} */ ([]);
  try {
    const first = call(instance.url, { path: DISCOVER, signal: firstController.signal }).catch(error => error);
    await listener.connected();
    tree = await readerTree(spy.readers()[0]?.child.pid);
    assert.equal((await call(instance.url, { path: '/api/projection' })).status, 200);
    const second = call(instance.url, { path: DISCOVER });
    await secondJoined;
    assert.equal(instance.catalogRead.readers, 2);
    const coalesced = spy.readers().length;
    firstController.abort();
    await first;
    await firstClosed;
    assert.equal(instance.catalogRead.readers, 1);
    assert.equal(listener.open, 1, 'another live reader retains the acquisition');
    const retained = spy.readers()[0]?.exitedAt === null;
    assert.equal(await closeInstance('packs-close'), true);
    const stopped = { open: listener.open, scratch: fs.readdirSync(fixture.scratch) };
    const launched = { readers: spy.readers().length, exited: spy.readers()[0]?.exitedAt !== null };
    assert.equal(stopped.open, 0, 'the reader tree stopped before close returned');
    await assertTreeStops({ t, spy, kills, trees: [tree], scratch: stopped.scratch });
    assert.equal((await second).status, 503);
    const replacement = await openInstance('packs-close', () => {}, { complete: true }, { root: fixture.root });
    assert.equal(replacement.catalogRead, null, 'a replacement lifetime inherits no in-flight read or result');
    // Launch evidence last: the spy cannot see a fork-launched reader.
    assert.deepEqual({ coalesced, retained, ...launched }, { coalesced: 1, retained: true, readers: 1, exited: true });
  } finally {
    await closeInstance('packs-close');
    await stopRecorded(tree);
    fixture.cleanup();
  }
});

test('T001 packs GET close awaits cleanup after its last HTTP reader has disconnected', { timeout: 15_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const listener = await silentGitListener(t);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  stallCatalog(fixture, listener.url('git'));
  const instance = await openInstance('packs-disconnected-close', () => {}, { complete: true }, { root: fixture.root });
  const controller = new AbortController();
  let disconnected;
  const closed = new Promise(resolve => { disconnected = resolve; });
  instance.server.once('request', (_, res) => res.once('close', disconnected));
  let tree = /** @type {ProcessRow[]} */ ([]);
  try {
    const reading = call(instance.url, { path: DISCOVER, signal: controller.signal }).catch(error => error);
    await listener.connected();
    tree = await readerTree(spy.readers()[0]?.child.pid);
    controller.abort();
    await reading;
    await closed;
    assert.equal(await closeInstance('packs-disconnected-close'), true);
    const stopped = { open: listener.open, scratch: fs.readdirSync(fixture.scratch) };
    const launched = { readers: spy.readers().length, exited: spy.readers()[0]?.exitedAt !== null };
    assert.equal(stopped.open, 0, 'close returned only after the reader tree stopped');
    await assertTreeStops({ t, spy, kills, trees: [tree], scratch: stopped.scratch });
    // Launch evidence last: the spy cannot see a fork-launched reader.
    assert.deepEqual(launched, { readers: 1, exited: true }, 'the reader had exited when close returned');
  } finally {
    await closeInstance('packs-disconnected-close');
    await stopRecorded(tree);
    fixture.cleanup();
  }
});

isolatedTest('T001 packs GET stops a stalled Git transfer\'s whole reader tree at the deadline without manual release', { timeout: 180_000 }, async t => {
  // The one real production deadline: another host's whole clone has 55 seconds from its slot's admission, within
  // the read's one-minute window and five seconds before Compose's own 60-second Git deadline.
  for (const scheme of /** @type {const} */ (['git', 'http'])) await t.test(`${scheme}://`, { timeout: 85_000 }, async t => {
    const fixture = packFixture();
    const installed = { alpha: fixture.entry('alpha') };
    fixture.profile(installed);
    const listener = await silentGitListener(t);
    const spy = spawnSpy(t);
    const kills = taskkillSpy(t);
    const roots = readerRootSpy(t);
    stallCatalog(fixture, listener.url(scheme));
    const before = snapshotFiles(fixture.root);
    const instanceId = `packs-stalled-${scheme}`;
    const instance = await openInstance(instanceId, () => {}, { complete: true }, { root: fixture.root });
    let tree = /** @type {ProcessRow[]} */ ([]);
    try {
      const started = performance.now();
      const pending = call(instance.url, { path: DISCOVER });
      await listener.connected();
      tree = await readerTree(spy.readers()[0]?.child.pid);
      const response = await pending;
      const body = await response.json();
      const reported = performance.now();
      assert.equal(response.status, 200);
      assert.deepEqual(body.coverage.catalog, deadlineCoverage(kills));
      assert.equal(body.coverage.installed.state, 'current');
      assert.equal(body.catalog, null);
      assert.deepEqual(body.items, [installedRow('alpha', installed.alpha)]);
      assert.ok(listener.connections >= 1, 'Git reached the stalled transport');
      assert.equal(listener.open, 0, 'no Git process still holds the stalled connection');
      await assertTreeStops({ t, spy, kills, trees: [tree], scratch: fs.readdirSync(fixture.scratch) });
      // The read was uncontended, so its slot was admitted between the request and the reader root's creation.
      assert.equal(roots.created.length, 1, 'one reader root was created');
      const fromRoot = reported - roots.created[0];
      const fromRequest = reported - started;
      t.diagnostic(`reported ${fromRoot.toFixed(0)} ms after the reader root was created, ${fromRequest.toFixed(0)} ms after the request`);
      assert.ok(fromRoot >= 55_000, `not before 55 seconds from the slot's admission: ${fromRoot.toFixed(0)} ms`);
      assert.ok(fromRequest < 57_500, `within 55 seconds of the slot's admission plus stop confirmation: ${fromRequest.toFixed(0)} ms`);
      assert.deepEqual(snapshotFiles(fixture.root), before);
      // Launch evidence: the spy cannot see a fork-launched reader.
      assert.equal(spy.readers().length, 1);
      assert.notEqual(spy.readers()[0].exitedAt, null, 'the reader exited before the read reported');
      if (scheme !== 'git') return;
      // A later read recovers at once while the stalled transfer stays unreleased: only the deadline ended it.
      const connections = listener.connections;
      recoverLocally(fixture, ['alpha', 'bravo']);
      const recoveredAt = performance.now();
      const recovered = await (await call(instance.url, { path: DISCOVER })).json();
      const recovery = performance.now() - recoveredAt;
      assert.deepEqual(recovered.coverage.catalog, { state: 'current', reason: null, message: null });
      assert.equal(recovered.catalog.origin, 'local');
      assert.deepEqual(recovered.catalog.packs.map(/** @param {any} pack */ pack => pack.name), ['alpha', 'bravo']);
      assert.ok(recovery < 5_000, `the later read waited on nothing: ${recovery} ms`);
      assert.equal(listener.connections, connections, 'the later read did not touch the stalled transport');
      assert.equal(listener.open, 0);
      const readers = spy.readers();
      assert.equal(readers.length, 2);
      assert.ok(readers[0].exitedAt !== null && readers[0].exitedAt <= readers[1].spawnedAt,
        'reader 2 started after reader 1 had exited');
    } finally {
      await closeInstance(instanceId);
      await stopRecorded(tree);
      fixture.cleanup();
    }
  });
});

test('T001 cancelling a stalled pack read stops its reader tree before the replacement read starts', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const listener = await silentGitListener(t);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  stallCatalog(fixture, listener.url('git'));
  const instance = await openInstance('packs-cancel-replace', () => {}, { complete: true }, { root: fixture.root });
  const controller = new AbortController();
  let disconnected;
  const firstClosed = new Promise(resolve => { disconnected = resolve; });
  instance.server.once('request', (_, res) => res.once('close', disconnected));
  let tree = /** @type {ProcessRow[]} */ ([]);
  try {
    const first = call(instance.url, { path: DISCOVER, signal: controller.signal }).catch(error => error);
    await listener.connected();
    tree = await readerTree(spy.readers()[0]?.child.pid);
    const abortedAt = performance.now();
    controller.abort();
    assert.ok((await first) instanceof Error, 'the abandoned fetch rejected');
    await firstClosed;
    recoverLocally(fixture, ['alpha']);
    const started = performance.now();
    const second = await (await call(instance.url, { path: DISCOVER })).json();
    const elapsed = performance.now() - started;
    assert.deepEqual(second.coverage.catalog, { state: 'current', reason: null, message: null });
    assert.ok(elapsed < 5_000, `the replacement read waited on nothing else: ${elapsed} ms`);
    assert.ok(listener.connections >= 1);
    assert.equal(listener.open, 0, 'no Git process still holds the stalled connection');
    await assertTreeStops({ t, spy, kills, trees: [tree], scratch: fs.readdirSync(fixture.scratch) });
    // Launch evidence last: the spy cannot see a fork-launched reader.
    const readers = spy.readers();
    assert.equal(readers.length, 2);
    const [abandoned, replacement] = readers;
    assert.ok(abandoned.exitedAt !== null && abandoned.exitedAt - abortedAt <= 2_500,
      `the abandoned reader exited within the stop window: ${abandoned.exitedAt === null ? 'never' : abandoned.exitedAt - abortedAt} ms`);
    assert.ok(abandoned.exitedAt <= replacement.spawnedAt, 'the replacement waited for the stop');
    for (const record of listener.records) {
      assert.ok(record.closedAt !== null && record.closedAt <= replacement.spawnedAt,
        'the stalled connection closed before the replacement started');
    }
  } finally {
    await closeInstance('packs-cancel-replace');
    await stopRecorded(tree);
    fixture.cleanup();
  }
});

test('T001 Canvas close during a stalled pack read stops its reader tree and a reopened Canvas reads at once', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const listener = await silentGitListener(t);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  stallCatalog(fixture, listener.url('git'));
  const instanceId = 'packs-close-reopen';
  const instance = await openInstance(instanceId, () => {}, { complete: true }, { root: fixture.root });
  let tree = /** @type {ProcessRow[]} */ ([]);
  try {
    const pending = call(instance.url, { path: DISCOVER });
    await listener.connected();
    tree = await readerTree(spy.readers()[0]?.child.pid);
    const started = performance.now();
    assert.equal(await closeInstance(instanceId), true);
    const closeMs = performance.now() - started;
    const stopped = { open: listener.open, scratch: fs.readdirSync(fixture.scratch), listening: instance.server.listening };
    const launched = { readers: spy.readers().length, exited: spy.readers()[0]?.exitedAt !== null };
    assert.ok(closeMs < 3_000, `close stopped the reader tree within its window: ${closeMs} ms`);
    assert.deepEqual({ open: stopped.open, listening: stopped.listening }, { open: 0, listening: false });
    await assertTreeStops({ t, spy, kills, trees: [tree], scratch: stopped.scratch });
    const response = await pending;
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, 'packs_unavailable');
    recoverLocally(fixture, ['alpha']);
    const reopened = await openInstance(instanceId, () => {}, { complete: true }, { root: fixture.root });
    assert.equal(reopened.catalogRead, null);
    const reopenedAt = performance.now();
    const body = await (await call(reopened.url, { path: DISCOVER })).json();
    const elapsed = performance.now() - reopenedAt;
    assert.deepEqual(body.coverage.catalog, { state: 'current', reason: null, message: null });
    assert.ok(elapsed < 5_000, `the reopened Canvas waited on nothing: ${elapsed} ms`);
    // Launch evidence last: the spy cannot see a fork-launched reader.
    assert.deepEqual(launched, { readers: 1, exited: true }, 'the reader had exited when close returned');
  } finally {
    await closeInstance(instanceId);
    await stopRecorded(tree);
    fixture.cleanup();
  }
});

isolatedTest('T001 stopping the native shallow clone cannot escape through the reader\'s full fallback clone', {
  timeout: 45_000, skip: process.platform !== 'win32' && 'the snapshot-to-kill window uses Windows taskkill',
}, async t => {
  for (const report of ['a failed kill', 'taskkill reaches the reader']) await t.test(report, async t => {
    const listener = await silentGitListener(t);
    const fixture = packFixture();
    fixture.profile({});
    stallCatalog(fixture, listener.url('git'));
    const partial = await partialCloneKill(t);
    const spy = spawnSpy(t);
    /** @type {ProcessRow[]} */
    let tree = [], recorded = [];
    /** @type {any} */
    let window = null;
    /** @type {Promise<void> | undefined} */
    let fault;
    let markerBeforeKill = false, cleaned = false, bodyFailed = false;
    const kills = taskkillSpy(t, (_args, fail, run) => {
      const [reader] = spy.readers();
      const clone = tree.findLast(member => member.name.toLowerCase() === 'git.exe'
        && member.commandLine?.includes('--depth=1') && /\bclone\b/.test(member.commandLine));
      if (!clone) t.diagnostic(JSON.stringify({ missingNativeClone: tree }));
      markerBeforeKill = fs.existsSync(path.join(reader.options.env.TMP, CATALOG_STOP_MARKER));
      fault = partial.kill(/** @type {ProcessRow} */ (clone), tree[0]).then(value => {
        window = value;
        if (report === 'a failed kill') fail();
        else run();
      });
    });
    const controller = new AbortController();
    const reading = readPacks(fixture.root, controller.signal);
    try {
      await listener.connected();
      tree = await readerTree(spy.readers()[0]?.child.pid);
      assert.ok(tree.length > 1, 'the live reader and native Git were recorded before the stop');
      // The clone's root reaches its observed bound, which stops the read as its deadline would, without the wait.
      const started = performance.now();
      outgrowRoot(spy.readers()[0].options.env.TMP);
      const snapshot = await reading;
      const elapsed = performance.now() - started;
      await fault;
      assert.equal(window?.ok, true, JSON.stringify(window));
      assert.equal(window.reader?.created, tree[0].created, 'the reader stayed alive during the full fallback window');
      // The owned checkout path identifies an escaped full clone even after
      // its reader died. Collect exact identities only after the timed stop.
      const temporary = spy.readers()[0].options.env.TMP;
      window.owned = (await processTable()).filter(member => member.commandLine?.replace(/\//g, path.sep).includes(temporary));
      recorded = [...new Map([...tree, ...window.owned].map(member => [`${member.pid}:${member.created}`, member])).values()];
      const survivors = await survivorsAfterBound(recorded, 1_000);
      t.diagnostic(JSON.stringify({ report, markerBeforeKill, tree, window, survivors,
        connections: listener.connections, open: listener.open, kills: kills.calls,
        coverage: snapshot.coverage.catalog, elapsedMs: elapsed }));
      assert.equal(listener.connections, 1, 'stopping the shallow clone made no second source contact');
      assert.deepEqual(survivors, [], 'no identified reader or tree process survived the stop');
      assert.equal(listener.open, 0, 'no Git process still holds the stalled connection, without releasing the peer');
      assert.equal(markerBeforeKill, true, 'the marker was written before invoking the tree kill');
      assert.deepEqual(snapshot.coverage.catalog, report === 'a failed kill'
        ? { state: 'unavailable', reason: 'catalog_cleanup_failed', message: 'The catalog reader could not confirm process cleanup.' }
        : { state: 'unavailable', reason: 'catalog_too_large',
          message: 'The source grew past 1 GiB or 65,536 files and folders while it was read, so the read was stopped.' });
      assert.equal(kills.failed.size, report === 'a failed kill' ? 1 : 0, 'the real taskkill result is not masked');
      await assertTreeStops({ t, spy, kills, trees: [recorded], scratch: fs.readdirSync(fixture.scratch) });
      assert.ok(elapsed < 3_500, `within one observation and the stop window: ${elapsed} ms`);
      fixture.cleanup();
      cleaned = true;
      assert.equal(fs.existsSync(fixture.temporary), false, 'fixture cleanup succeeded while the peer was still listening');
    } catch (error) { bodyFailed = true; throw error; }
    finally {
      controller.abort();
      await reading.catch(() => {});
      if (!cleaned) {
        recorded = [...new Map([...tree, ...(window?.owned ?? [])].map(member => [`${member.pid}:${member.created}`, member])).values()];
        try { await stopRecorded(recorded); fixture.cleanup(); }
        catch (error) {
          if (!bodyFailed) throw error;
          t.diagnostic(`fallback regression cleanup also failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
  });
});

isolatedTest('T001 a failed stop-marker write keeps exactly its reader root unconfirmed despite a successful tree kill', {
  timeout: 20_000,
}, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  // This real reader stalls in a local path call and starts no descendant. A
  // real tree kill can therefore succeed independently of the marker failure.
  stallResolutionOf(t, fixture, fixture.root);
  const spy = spawnSpy(t);
  const spawn = childProcess.spawn;
  t.mock.method(childProcess, 'spawn', /** @this {any} */ function (command, args, options) {
    if (args.includes(READER)) fs.mkdirSync(path.join(options.env.TMP, CATALOG_STOP_MARKER));
    return spawn.apply(this, arguments);
  });
  const kills = taskkillSpy(t);
  const write = fs.writeFileSync;
  /** @type {{path: string, code: string | undefined}[]} */
  const failures = [];
  t.mock.method(fs, 'writeFileSync', /** @this {any} */ function (file, ...args) {
    try { return write.call(this, file, ...args); }
    catch (error) {
      if (typeof file === 'string' && spy.readers().some(reader => file === path.join(reader.options.env.TMP, CATALOG_STOP_MARKER))) {
        failures.push({ path: file, code: /** @type {NodeJS.ErrnoException} */ (error).code });
      }
      throw error;
    }
  });
  try {
    const started = performance.now();
    const snapshot = await readPacks(fixture.root, new AbortController().signal);
    const [reader] = spy.readers();
    assert.equal(spy.readers().length, 1);
    assert.deepEqual(failures.map(failure => failure.path), [path.join(reader.options.env.TMP, CATALOG_STOP_MARKER)],
      'the actual writeFileSync failed on this reader\'s directory-shaped marker');
    assert.ok(failures.every(failure => ['EISDIR', 'EPERM', 'EACCES'].includes(failure.code ?? '')));
    if (process.platform === 'win32') {
      assert.equal(kills.calls.length, 1, 'the marker failure still attempted the real tree kill');
      assert.equal(typeof kills.calls[0].durationMs, 'number', 'the underlying taskkill callback completed within the stop window');
      assert.equal(kills.calls[0].error, null, 'the underlying taskkill succeeded');
    }
    assert.notEqual(reader.exitedAt, null, 'the reader closed after its underlying kill');
    assert.deepEqual(snapshot.coverage.catalog, { state: 'unavailable', reason: 'catalog_cleanup_failed',
      message: 'The catalog reader could not confirm process cleanup.' });
    assert.deepEqual(fs.readdirSync(fixture.scratch), [path.basename(reader.options.env.TMP)],
      'the successful kill cannot remove this one held root after a failed marker write');
    assert.equal(fs.statSync(path.join(reader.options.env.TMP, CATALOG_STOP_MARKER)).isDirectory(), true);
    assert.ok(performance.now() - started < 7_500, 'the marker failure did not extend the stop budget');
    t.diagnostic(JSON.stringify({ failures, kills: kills.calls, root: reader.options.env.TMP, coverage: snapshot.coverage.catalog }));
  } finally { t.mock.restoreAll(); fixture.cleanup(); }
});

/**
 * Stall one read, then stop it through its root's observed bound with `fail`
 * standing in for taskkill: it reports a failed tree kill and kills nothing
 * itself. The reader's live tree is recorded first. Teardown stops whatever of
 * that tree still runs, only by exact identity, and then removes the kept root.
 * `settled.elapsed` runs from the stop's trigger.
 * @param {import('node:test').TestContext} t
 * @param {(reader: import('node:child_process').ChildProcess, fail: () => void) => void} fail
 */
async function readWithFailedTreeKill(t, fail) {
  // Register the listener's teardown first: hooks run in order, and a failing
  // hook skips the rest, which would leave the listener holding this process.
  const listener = await silentGitListener(t);
  const fixture = packFixture();
  const installed = { alpha: fixture.entry('alpha') };
  fixture.profile(installed);
  let tree = /** @type {ProcessRow[]} */ ([]);
  t.after(async () => {
    await stopRecorded(tree);
    fixture.cleanup();
  });
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t, (args, report) => {
    const reader = spy.readers().find(({ child }) => String(child.pid) === args[1]);
    fail(/** @type {NonNullable<typeof reader>} */ (reader).child, report);
  });
  stallCatalog(fixture, listener.url('git'));
  const reading = readPacks(fixture.root, new AbortController().signal);
  await listener.connected();
  tree = await readerTree(spy.readers()[0]?.child.pid);
  const started = performance.now();
  outgrowRoot(spy.readers()[0].options.env.TMP);
  const snapshot = await reading;
  const settled = { elapsed: performance.now() - started, open: listener.open, scratch: fs.readdirSync(fixture.scratch) };
  return { installed, spy, kills, tree, snapshot, settled, alive: await liveMembers(tree) };
}

isolatedTest('T001 a failed tree kill leaves the stop unconfirmed and keeps the root while a real descendant survives', {
  timeout: 30_000, skip: process.platform !== 'win32' && 'taskkill stops reader trees only on Windows',
}, async t => {
  const observed = await readWithFailedTreeKill(t, (_reader, fail) => setImmediate(fail));
  const [reader] = observed.spy.readers();
  assert.deepEqual(observed.snapshot.coverage.catalog, { state: 'unavailable', reason: 'catalog_cleanup_failed',
    message: 'The catalog reader could not confirm process cleanup.' });
  assert.equal(observed.snapshot.coverage.installed.state, 'current');
  assert.deepEqual(observed.snapshot.items, [{ key: 'pack:alpha', name: 'alpha', installed: true, ...observed.installed.alpha, description: null, use_cases: null, documents: [] }]);
  assert.ok(observed.settled.elapsed < 3_500,
    `settled within one observation and the stop window: ${observed.settled.elapsed} ms`);
  assert.deepEqual(observed.kills.calls.map(call => call.args), [['/PID', String(reader.child.pid), '/T', '/F']]);
  assert.deepEqual(observed.settled.scratch, [path.basename(reader.options.env.TMP)], 'the unconfirmed stop kept its checkout root');
  assert.ok(observed.settled.open >= 1, 'a live Git still held the stalled connection at settlement');
  assert.ok(observed.alive.some(member => member.name.toLowerCase() === 'git.exe'),
    'a recorded Git descendant outlived the failed tree kill');
  assert.deepEqual(await stopRecorded(observed.tree), [], 'the test stopped the surviving tree by exact identity');
});

isolatedTest('T001 a failed tree kill stays unconfirmed even when the reader exits inside the stop window', {
  timeout: 45_000, skip: process.platform !== 'win32' && 'taskkill stops reader trees only on Windows',
}, async t => {
  /** @type {[string, (reader: import('node:child_process').ChildProcess, fail: () => void) => void][]} */
  const orders = [
    ['taskkill error, then reader exit', (reader, fail) => setImmediate(() => {
      fail();
      setImmediate(() => reader.kill('SIGKILL'));
    })],
    ['reader exit, then taskkill error', (reader, fail) => {
      reader.once('exit', () => setImmediate(fail));
      reader.kill('SIGKILL');
    }],
  ];
  for (const [name, fail] of orders) await t.test(name, async t => {
    const observed = await readWithFailedTreeKill(t, fail);
    const [reader] = observed.spy.readers();
    const [kill] = observed.kills.calls;
    assert.deepEqual(observed.snapshot.coverage.catalog, { state: 'unavailable', reason: 'catalog_cleanup_failed',
      message: 'The catalog reader could not confirm process cleanup.' });
    assert.ok(reader.exitedAt !== null && reader.exitedAt - kill.calledAt < 2_000, 'the reader exited inside the stop window');
    assert.ok(observed.settled.elapsed < 3_500, `settled within one observation and the stop window: ${observed.settled.elapsed} ms`);
    assert.deepEqual(observed.settled.scratch, [path.basename(reader.options.env.TMP)], 'the reader\'s exit did not confirm the stop');
    assert.ok(observed.settled.open >= 1, 'a live Git still held the stalled connection at settlement');
    assert.ok(observed.alive.some(member => member.name.toLowerCase() === 'git.exe'), 'a recorded Git descendant outlived the reader');
    assert.deepEqual(await stopRecorded(observed.tree), [], 'the test stopped the surviving tree by exact identity');
  });
});

test('T001 a host executable that cannot run a Node script reads the catalog through its extension bootstrap', { timeout: 30_000 }, () => {
  const fixture = packFixture();
  fixture.profile({ alpha: fixture.entry('alpha') });
  fixture.catalog(['alpha', 'bravo']);
  try {
    const observed = simulatedCliHost(fixture, { executable: 'git', bootstrap: 'current' });
    assert.equal(observed.execPath, observed.host, 'the reader ran under a host executable that is not Node');
    assert.deepEqual(observed.coverage, {
      installed: { state: 'current', reason: null, message: null },
      catalog: { state: 'current', reason: null, message: null },
    });
    assert.deepEqual(observed.packs, ['alpha', 'bravo']);
    assert.deepEqual(observed.items.map(item => [item.name, item.installed, item.description]), [
      ['alpha', true, 'alpha full description <script>inert()</script>'],
      ['bravo', false, 'bravo full description <script>inert()</script>'],
    ]);
    assert.equal(observed.launches.length, 1, 'one reader launch through the host bootstrap');
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'the acquisition root was removed');
  } finally { fixture.cleanup(); }
});

test('T001 the bootstrap relaunch gives its helper this module\'s reader and parent identity, not the inherited ones', { timeout: 30_000 }, () => {
  const fixture = packFixture();
  fixture.profile({ alpha: fixture.entry('alpha') });
  fixture.catalog(['alpha', 'bravo']);
  try {
    const observed = simulatedCliHost(fixture, { executable: 'git', bootstrap: 'current' });
    assert.equal(fs.existsSync(observed.marker), false, 'the helper never imported the inherited extension entry');
    assert.equal(observed.coverage.catalog.state, 'current');
    assert.equal(observed.launches.length, 1);
    const [launch] = observed.launches;
    assert.equal(launch.command, observed.host);
    assert.deepEqual(launch.args, [observed.cliBootstrap, READER, fixture.root]);
    assert.equal(launch.env.EXTENSION_PATH, READER);
    assert.equal(launch.env.COPILOT_EXTENSION_PARENT_PID, String(observed.hostPid));
    assertIsolatedLaunch(launch, fixture);
  } finally { fixture.cleanup(); }
});

test('T001 a host that names its bootstrap by file name alone reads the catalog through that bootstrap', { timeout: 30_000 }, () => {
  const fixture = packFixture();
  fixture.profile({ alpha: fixture.entry('alpha') });
  fixture.catalog(['alpha', 'bravo']);
  try {
    const observed = simulatedCliHost(fixture, { executable: 'git', bootstrap: 'bare' });
    assert.equal(fs.existsSync(path.join(fixture.root, 'extension_bootstrap.mjs')), false,
      'the working directory of the host and the reader holds no file of that name');
    assert.equal(observed.execPath, observed.host, 'the reader ran under a host executable that is not Node');
    assert.deepEqual(observed.coverage.catalog, { state: 'current', reason: null, message: null });
    assert.deepEqual(observed.packs, ['alpha', 'bravo']);
    assert.equal(fs.existsSync(observed.marker), false, 'the helper never imported the inherited extension entry');
    assert.equal(observed.launches.length, 1, 'one reader launch through the host bootstrap');
    const [launch] = observed.launches;
    assert.equal(launch.command, observed.host);
    assert.deepEqual(launch.args, ['extension_bootstrap.mjs', READER, fixture.root], 'the bootstrap keeps the host\'s own spelling');
    assert.equal(launch.env.EXTENSION_PATH, READER);
    assert.equal(launch.env.COPILOT_EXTENSION_PARENT_PID, String(observed.hostPid));
    assertIsolatedLaunch(launch, fixture);
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'the acquisition root was removed');
  } finally { fixture.cleanup(); }
});

test('T008 a host bootstrap starts with the home its host has, and only the reader moves its own Git\'s home', { timeout: 30_000 }, () => {
  const fixture = packFixture();
  fixture.profile({ alpha: fixture.entry('alpha') });
  fixture.catalog(['alpha', 'bravo']);
  try {
    const observed = simulatedCliHost(fixture, { executable: 'git', bootstrap: 'current' });
    assert.deepEqual(observed.coverage.catalog, { state: 'current', reason: null, message: null }, 'the read still succeeds through the bootstrap');
    assert.equal(observed.launches.length, 1);
    const [launch] = observed.launches;
    // The CLI's own loader and bootstrap start from the launch environment, so it keeps the host's home exactly:
    // none is redirected, and a variable that the host leaves unset stays unset.
    for (const key of HOME_VARIABLES) assert.equal(launch.env[key] ?? null, observed.home[key], `the launch leaves ${key} as the host has it`);
    assert.deepEqual(observed.bootstrapHomes, [observed.home], 'the bootstrap started with the host\'s own home, and so did os.homedir()');
    // What the launch does name is the reader's own empty Git home, directly in its own root, in a variable that no loader reads.
    assert.equal(path.dirname(String(launch.env[CATALOG_GIT_HOME_ENV])), launch.env.TMP);
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'the root, with its home, was removed');
  } finally { fixture.cleanup(); }
});

test('T001 a Node host launches the reader directly and writes no CLI launch contract', { timeout: 30_000 }, async t => {
  await t.test('in-process Node host', async t => {
    const fixture = packFixture();
    fixture.profile({});
    fixture.catalog(['alpha']);
    const spy = spawnSpy(t);
    try {
      const snapshot = await readPacks(fixture.root, AbortSignal.timeout(20_000));
      assert.deepEqual(snapshot.coverage.catalog, { state: 'current', reason: null, message: null });
      assert.equal(spy.calls.length, 1, 'exactly one launch');
      const [{ command, args, options }] = spy.calls;
      assert.equal(command, process.execPath);
      assert.deepEqual(args, [READER, fixture.root]);
      assert.equal(options.env.EXTENSION_PATH, process.env.EXTENSION_PATH);
      assert.equal(options.env.COPILOT_EXTENSION_PARENT_PID, process.env.COPILOT_EXTENSION_PARENT_PID);
      assertIsolatedLaunch(options, fixture);
      assert.deepEqual(fs.readdirSync(fixture.scratch), []);
    } finally { fixture.cleanup(); }
  });
  await t.test('stray absent bootstrap argument', () => {
    const fixture = packFixture();
    fixture.profile({});
    fixture.catalog(['alpha']);
    try {
      const observed = simulatedCliHost(fixture, { executable: 'node', bootstrap: 'missing' });
      assert.deepEqual(observed.coverage.catalog, { state: 'current', reason: null, message: null });
      assert.equal(observed.launches.length, 1);
      const [launch] = observed.launches;
      assert.equal(launch.command, process.execPath);
      assert.deepEqual(launch.args, [READER, fixture.root]);
      assert.equal(launch.env.EXTENSION_PATH, observed.decoy, 'the inherited entry is left as it was');
      assert.equal(launch.env.COPILOT_EXTENSION_PARENT_PID, String(process.pid), 'the inherited parent is left as it was');
      assertIsolatedLaunch(launch, fixture);
      assert.deepEqual(fs.readdirSync(fixture.scratch), []);
    } finally { fixture.cleanup(); }
  });
});

test('T001 a changed or absent host launch contract is an ordinary bounded catalog_unavailable', { timeout: 30_000 }, async t => {
  for (const [name, bootstrap] of /** @type {const} */ ([['changed bootstrap', 'changed'], ['no bootstrap argument', undefined]])) {
    await t.test(name, () => {
      const fixture = packFixture();
      const installed = { alpha: fixture.entry('alpha') };
      fixture.profile(installed);
      fixture.catalog(['alpha', 'bravo']);
      try {
        const observed = simulatedCliHost(fixture, { executable: 'git', bootstrap });
        assert.deepEqual(observed.coverage.catalog, { state: 'unavailable', reason: 'catalog_unavailable',
          message: 'The catalog reader is unavailable. Reload to try a fresh read.' });
        assert.equal(observed.coverage.installed.state, 'current');
        assert.deepEqual(observed.items, [{ key: 'pack:alpha', name: 'alpha', installed: true, ...installed.alpha, description: null, use_cases: null, documents: [] }]);
        assert.ok(observed.elapsedMs < 5_000, `reported at helper exit, not at the deadline: ${observed.elapsedMs} ms`);
        assert.equal(observed.launches.length, 1, 'no retry and no fallback launcher');
        assert.deepEqual(fs.readdirSync(fixture.scratch), []);
      } finally { fixture.cleanup(); }
    });
  }
});

test('T001 only readerLaunch in lib/packs.mjs names the Copilot CLI extension launch contract', () => {
  const tokens = ['extension_bootstrap.mjs', 'EXTENSION_PATH', 'COPILOT_EXTENSION_PARENT_PID'];
  /** @type {string[]} */
  const files = [];
  /** @param {string} directory */
  const visit = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === 'node_modules') continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.isFile() && entry.name.endsWith('.mjs') && !entry.name.endsWith('.test.mjs')) files.push(absolute);
    }
  };
  visit(EXTENSION_SOURCE_ROOT);
  const packs = path.join(EXTENSION_SOURCE_ROOT, 'lib', 'packs.mjs');
  assert.ok(files.includes(packs) && files.includes(READER) && files.includes(path.join(EXTENSION_SOURCE_ROOT, 'lib', 'canvas-server.mjs')));
  const lines = fs.readFileSync(packs, 'utf8').split(/\r?\n/);
  const declaration = lines.findIndex(line => line.startsWith('function readerLaunch('));
  let open = declaration - 1;
  if (declaration > 0 && lines[open].trim() === '*/') while (open >= 0 && !lines[open].startsWith('/**')) open -= 1;
  else open = -1;
  const close = lines.findIndex((line, index) => index > declaration && line === '}');
  assert.ok(declaration > 0 && open >= 0 && close > declaration, 'the JSDoc-led readerLaunch region exists');
  const region = lines.slice(open, close + 1).join('\n');
  for (const token of tokens) assert.ok(region.includes(token), `readerLaunch names ${token}`);
  for (const file of files) {
    const text = file === packs ? [...lines.slice(0, open), ...lines.slice(close + 1)].join('\n') : fs.readFileSync(file, 'utf8');
    for (const token of tokens) {
      assert.equal(text.includes(token), false, `${path.relative(EXTENSION_SOURCE_ROOT, file)} names ${token} outside readerLaunch`);
    }
  }
});

test('T011 Review history GET accepts only exact owner query keys once', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-history-route-'));
  const calls = [];
  const provider = /** @type {any} */ ({
    matchesRoot: (candidate) => path.resolve(candidate) === path.resolve(root),
    subscribe: () => () => {},
    readReviewHistory(value, options) {
      assert.equal(options.signal.aborted, false);
      calls.push(value);
      return {
        scope: value.scope,
        ...(value.submissionId ? { submissionId: value.submissionId } : {}),
        status: value.submissionId ? 'historical' : 'listed',
      };
    },
  });
  const instance = await openInstance(
    'history-query-route',
    () => {},
    Object.freeze({ complete: true }),
    { root },
    provider,
  );
  const ideaPath = '.dude/ideas/001-owned.md';
  const specPath = '.dude/specs/001-owned/spec.md';
  const submissionId = randomUUID();
  try {
    const query = new URLSearchParams({ ideaPath, specPath, submissionId });

    // Act
    const selected = await call(instance.url, {
      path: `/api/needs-you/review/history?${query}`,
    });
    const listing = await call(instance.url, {
      path: `/api/needs-you/review/history?${new URLSearchParams({ ideaPath, specPath })}`,
    });
    const invalid = await Promise.all([
      call(instance.url, { path: `/api/needs-you/review/history?ideaPath=${encodeURIComponent(ideaPath)}` }),
      call(instance.url, { path: `/api/needs-you/review/history?ideaPath=${encodeURIComponent(ideaPath)}&specPath=${encodeURIComponent(specPath)}&extra=x` }),
      call(instance.url, { path: `/api/needs-you/review/history?ideaPath=${encodeURIComponent(ideaPath)}&ideaPath=${encodeURIComponent(ideaPath)}&specPath=${encodeURIComponent(specPath)}` }),
      call(instance.url, { path: `/api/needs-you/review/history?ideaPath=${encodeURIComponent(ideaPath)}&specPath=${encodeURIComponent(specPath)}&submissionId=${submissionId}&submissionId=${submissionId}` }),
      call(instance.url, {
        path: `/api/needs-you/review/history?${query}`,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      }),
    ]);

    // Assert
    assert.equal(selected.status, 200);
    assert.equal(listing.status, 200);
    assert.deepEqual(await selected.json(), {
      scope: { kind: 'feature', ideaPath, specPath },
      submissionId,
      status: 'historical',
    });
    assert.deepEqual(await listing.json(), {
      scope: { kind: 'feature', ideaPath, specPath },
      status: 'listed',
    });
    assert.deepEqual(invalid.map(({ status }) => status), [400, 400, 400, 400, 404]);
    assert.deepEqual(calls, [
      { scope: { kind: 'feature', ideaPath, specPath }, submissionId },
      { scope: { kind: 'feature', ideaPath, specPath } },
    ], 'invalid or duplicate query keys never reach the selected-owner reader');
  } finally {
    await closeInstance('history-query-route');
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('read-only API route matrix permits only projection GETs and refresh POST', async () => {
  // Arrange
  const { log } = recorder();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-read-only-routes-'));
  const projection = await readNowProjection({ root });
  const instance = await openInstance('default-routes', log, projection);
  const controlRoutes = [
    ...REMOVED_PROOF_ROUTES,
    '/api/proof',
    '/api/review',
    '/api/state',
    '/api/send',
    '/api/sendAndWait',
    '/api/abort',
    '/api/message',
    '/api/mutation',
    '/api/command',
    '/api/retry',
    '/api/answer',
    '/api/approval',
    '/api/stop',
  ];
  const forbiddenControls = [
    'sendAndWait',
    'abort',
    'message',
    'mutation',
    'command',
    'retry',
    'answer',
    'approval',
    'stop',
  ];
  const servedRoutes = [
    ...Object.keys(ASSET_ROUTES),
    '/events',
    '/api/viewport',
    '/api/projection',
    '/api/freshness',
    '/api/refresh',
  ];

  try {
    // Act
    const projectionResponse = await call(instance.url, { path: '/api/projection' });
    const freshnessResponse = await call(instance.url, { path: '/api/freshness' });
    const refreshResponse = await call(instance.url, {
      path: '/api/refresh',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: 'fixture' }),
    });
    const wrongMethodStatuses = await Promise.all([
      call(instance.url, { path: '/api/projection', method: 'POST' }).then((response) => response.status),
      call(instance.url, { path: '/api/freshness', method: 'POST' }).then((response) => response.status),
      call(instance.url, { path: '/api/refresh' }).then((response) => response.status),
      call(instance.url, { path: '/events', method: 'POST' }).then((response) => response.status),
      call(instance.url, { path: '/api/viewport' }).then((response) => response.status),
    ]);
    const statuses = await Promise.all(controlRoutes.flatMap((route) => [
      call(instance.url, { path: route }).then((response) => response.status),
      call(instance.url, {
        path: route,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ identity: 'unreachable' }),
      }).then((response) => response.status),
    ]));
    const response = await call(instance.url);
    const body = await response.text();

    // Assert
    assert.equal(instance.projection, projection);
    assert.equal('proof' in instance, false);
    assert.deepEqual(statuses, new Array(controlRoutes.length * 2).fill(404));
    assert.deepEqual(wrongMethodStatuses, new Array(5).fill(404));
    assert.equal(projectionResponse.status, 200);
    assert.equal(freshnessResponse.status, 200);
    assert.equal(refreshResponse.status, 200);
    const projectionPayload = await projectionResponse.json();
    const freshnessPayload = await freshnessResponse.json();
    const refreshPayload = await refreshResponse.json();
    assert.deepEqual(projectionPayload.projection, projection);
    assert.equal(projectionPayload.freshness.state, 'current');
    assert.deepEqual(freshnessPayload, projectionPayload);
    assert.deepEqual(refreshPayload, { ...projectionPayload, replaced: false });
    assert.equal(body, servedPage(), 'the shipped page with the owned home\'s bootstrap');
    assert.match(body, /<title>Dude<\/title>/);
    assert.match(body, /<script type="module" src="\/assets\/app\.js"><\/script>/);
    assert.doesNotMatch(body, /<(?:button|form|input|select|textarea)\b/i);
    assert.doesNotMatch(body, /__dude_i0|proof\/abort/i);
    for (const control of forbiddenControls) {
      assert.doesNotMatch(body, new RegExp(control, 'i'), `${control} must not appear in the UI`);
      assert.ok(
        servedRoutes.every((route) => !route.toLowerCase().includes(control.toLowerCase())),
        `${control} must not appear in a served route`,
      );
    }
    assert.deepEqual(Object.keys(ASSET_ROUTES), [
      '/',
      '/assets/app.css',
      '/assets/app.js',
      '/assets/app.js.LEGAL.txt',
    ]);
  } finally {
    await closeInstance('default-routes');
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('refresh bodies are bounded and reject non-allowlisted input with a safe JSON error', async () => {
  // Arrange
  const { log } = recorder();
  const projection = Object.freeze({ complete: true, status: 'ok' });
  const instance = await openInstance('refresh-body', log, projection);
  const invalidBodies = [
    'not json',
    JSON.stringify({ target: 7 }),
    JSON.stringify({ target: 'fixture', additional: true }),
    JSON.stringify({ target: 'x'.repeat(4 * 1024) }),
  ];
  try {
    // Act
    const responses = await Promise.all(invalidBodies.map((body) => call(instance.url, {
      path: '/api/refresh',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })));

    // Assert
    for (const response of responses) {
      assert.equal(response.status, 400);
      assert.match(response.headers.get('content-type') ?? '', /^application\/json/);
      assert.deepEqual(await response.json(), { error: 'Request failed.' });
    }
    assert.equal((await call(instance.url, { path: '/api/projection' })).status, 200);
  } finally {
    await closeInstance('refresh-body');
  }
});

test('refresh route swaps only a complete exact-target successor', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-server-refresh-'));
  const draft = (number, slug) => [
    '---',
    `title: ${slug}`,
    `slug: ${slug}`,
    'status: draft',
    'spec_path:',
    '---',
    '',
    '## Idea',
    '',
    `${slug} body.`,
    '',
  ].join('\n');
  fs.mkdirSync(path.join(root, '.dude', 'ideas'), { recursive: true });
  fs.writeFileSync(path.join(root, '.dude/ideas/001-alpha.md'), draft('001', 'alpha'));
  fs.writeFileSync(path.join(root, '.dude/ideas/002-beta.md'), draft('002', 'beta'));
  const { log } = recorder();
  const bd = installBdFixture();
  try {
    await bd.run(async () => {
      const previous = await readNowProjection({ root, target: 'alpha' });
      const instance = await openInstance('refresh-live', log, previous, { root, target: 'alpha' });
      try {
        // Act
        const refreshed = await call(instance.url, {
          path: '/api/refresh',
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ target: 'beta' }),
        });
        const invalidTarget = await call(instance.url, {
          path: '/api/refresh',
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ target: 'not-present' }),
        });

        // Assert
        assert.equal(refreshed.status, 200);
        const refreshedPayload = await refreshed.json();
        assert.equal(refreshedPayload.replaced, true);
        assert.equal(refreshedPayload.projection.selected.slug, 'beta');
        assert.equal(instance.projection.selected.slug, 'beta');
        assert.equal(instance.readInput?.target, 'beta');

        assert.equal(invalidTarget.status, 200);
        const invalidPayload = await invalidTarget.json();
        assert.equal(invalidPayload.replaced, false);
        assert.equal(invalidPayload.projection.selected.slug, 'beta');
        assert.equal(instance.readInput?.target, 'beta', 'a refused successor preserves the committed target');
        assert.equal(invalidPayload.freshness.state, 'stale');
        assert.deepEqual(invalidPayload.freshness.nextAction, {
          kind: 'refresh',
          label: 'Refresh from repository',
          method: 'POST',
          path: '/api/refresh',
        });
      } finally {
        await closeInstance('refresh-live');
      }

      const chooserPrevious = await readNowProjection({ root });
      const chooserInstance = await openInstance('refresh-chooser', log, chooserPrevious, { root });
      try {
        const refused = await call(chooserInstance.url, {
          path: '/api/refresh',
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ target: 'not-present' }),
        });

        // Assert
        assert.equal(refused.status, 200);
        const refusedPayload = await refused.json();
        assert.equal(refusedPayload.replaced, false);
        assert.equal(refusedPayload.projection.selected, null);
        assert.deepEqual(
          refusedPayload.projection.choices.map((choice) => choice.slug),
          ['alpha', 'beta'],
          'a refused chooser selection preserves its original inventory',
        );
        assert.equal(chooserInstance.projection, chooserPrevious);
        assert.deepEqual(chooserInstance.readInput, { root }, 'a refused chooser selection must remain targetless');
      } finally {
        await closeInstance('refresh-chooser');
      }
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('isolated shipped server reaches chooser, refresh, viewport, and events without project writes', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-server-shipped-smoke-'));
  writeDraft(root, '001', 'alpha');
  writeDraft(root, '002', 'beta');
  const before = snapshotFiles(path.join(root, '.dude'));
  const { lines, log } = recorder();
  const bd = installBdFixture();
  try {
    await bd.run(async () => {
      const instance = await openInstance('shipped-smoke', log, null, { root });
      const streamAbort = new AbortController();
      try {
        // Act
        const [page, stylesheet, application, legal, initial, freshness, viewport, stream] = await Promise.all([
          call(instance.url),
          call(instance.url, { path: '/assets/app.css' }),
          call(instance.url, { path: '/assets/app.js' }),
          call(instance.url, { path: '/assets/app.js.LEGAL.txt' }),
          call(instance.url, { path: '/api/projection' }),
          call(instance.url, { path: '/api/freshness' }),
          call(instance.url, {
            path: '/api/viewport',
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ width: 1080, height: 720 }),
          }),
          call(instance.url, { path: '/events', signal: streamAbort.signal }),
        ]);
        const refreshed = await call(instance.url, {
          path: '/api/refresh',
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ target: 'alpha' }),
        });
        const reader = /** @type {ReadableStream<Uint8Array>} */ (stream.body).getReader();
        await reader.read();

        // Assert
        assert.equal(page.status, 200);
        assert.equal(stylesheet.status, 200);
        assert.equal(stylesheet.headers.get('content-type'), 'text/css; charset=utf-8');
        assert.ok((await stylesheet.text()).length > 0, 'the compiled stylesheet is served');
        assert.equal(application.status, 200);
        assert.equal(legal.status, 200);
        assert.equal(stream.status, 200);
        assert.ok((await application.text()).length > 100_000, 'the bundled application is served');
        assert.match(await legal.text(), /Bundled license information/);
        assert.equal((await initial.json()).projection.status, 'choose');
        assert.equal((await freshness.json()).freshness.state, 'current');
        assert.deepEqual(await viewport.json(), { recorded: true, width: 1080, height: 720 });
        const refreshPayload = await refreshed.json();
        assert.equal(refreshPayload.replaced, true);
        assert.equal(refreshPayload.projection.selected.slug, 'alpha');
        assert.ok(lines.includes('Dude canvas shipped-smoke: renderer attached.'));

        const closed = await closeInstance('shipped-smoke');
        assert.equal(closed, true);
        assert.equal(instance.server.listening, false);
        assert.equal((await reader.read()).done, true);
        assert.deepEqual(snapshotFiles(path.join(root, '.dude')), before, 'server must not write project state');
      } finally {
        streamAbort.abort();
        await closeInstance('shipped-smoke');
      }
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('initial open serves a typed unavailable projection when acquisition cannot read authority', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-server-initial-'));
  writeDraft(root, '001', 'initial-unavailable');
  const { log } = recorder();
  const bd = installBdFixture([{ exitCode: 1 }]);
  try {
    await bd.run(async () => {
      // Act
      const instance = await openInstance(
        'initial-unavailable',
        log,
        null,
        { root, target: 'initial-unavailable' },
      );

      // Assert
      try {
        assert.equal(instance.projection.complete, false);
        assert.deepEqual(instance.projection.diagnostics.map((diagnostic) => diagnostic.code), [
          'TRACKED_AUTHORITY_UNAVAILABLE',
        ]);
        assert.equal(instance.freshness.state, 'unavailable');
        const payload = await (await call(instance.url, { path: '/api/projection' })).json();
        assert.deepEqual(payload.projection, instance.projection);
        assert.deepEqual(payload.freshness, instance.freshness);
        assert.deepEqual(bd.calls.map((call) => call.args), [BD_LIST_CALL]);
      } finally {
        await closeInstance('initial-unavailable');
      }
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a real held bd child times out, is reaped, and returns a typed private projection failure', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-server-timeout-'));
  writeDraft(root, '001', 'child-timeout');
  const bd = installBdFixture([{ hold: true }]);
  try {
    await bd.run(async () => {
      // Act
      const result = await readNowProjection(
        { root, target: 'child-timeout' },
        { timeoutMs: 750 },
      );

      // Assert
      assert.equal(result.complete, false);
      assert.deepEqual(result.diagnostics.map((diagnostic) => diagnostic.code), [
        'TRACKED_AUTHORITY_UNAVAILABLE',
      ]);
      assert.equal(bd.calls.length, 1, 'the held child must have started before its bounded timeout');
      assert.throws(() => process.kill(bd.calls[0].pid, 0), { code: 'ESRCH' });
      assert.doesNotMatch(JSON.stringify(result), /dude-canvas-bd-|Error:/i);
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('stalled initial acquisition yields to the event loop, reaps on close, and cannot delete a replacement', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-server-startup-'));
  writeDraft(root, '001', 'startup');
  const { log } = recorder();
  const bd = installBdFixture([{ hold: true }, {}, {}]);
  try {
    await bd.run(async () => {
      const firstCall = waitForBdCalls(bd, 1);
      const opening = openInstance('startup-race', log, null, { root, target: 'startup' });

      // Act
      let yielded = false;
      await new Promise((resolve) => setImmediate(() => {
        yielded = true;
        resolve(undefined);
      }));
      await firstCall;
      const oldPid = bd.calls[0].pid;
      const closing = closeInstance('startup-race');
      const replacementPromise = openInstance('startup-race', log, null, { root, target: 'startup' });
      const closed = await Promise.race([
        closing,
        new Promise((resolve) => setTimeout(() => resolve('stalled'), 2_000).unref()),
      ]);
      const replacement = await replacementPromise;

      // Assert
      assert.equal(yielded, true, 'a blocked child must not block an unrelated event-loop turn');
      assert.equal(closed, true, 'close must await cancellation and child reaping');
      await assert.rejects(opening, /cancelled/i);
      assert.throws(() => process.kill(oldPid, 0), { code: 'ESRCH' }, 'closed child must be reaped');
      assert.equal(replacement.server.listening, true);
      assert.equal(await openInstance('startup-race', log), replacement, 'old rejection must not delete replacement');
      assert.equal(await closeInstance('startup-race'), true);
      assert.equal(await closeInstance('startup-race'), false, 'no stale instance or listener remains');
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('projection GET stays immediate and stale freshness cannot overwrite a concurrent refresh', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-server-freshness-'));
  writeDraft(root, '001', 'alpha');
  writeDraft(root, '002', 'beta');
  const { log } = recorder();
  const bd = installBdFixture([{}, {}, { hold: true }, {}, {}]);
  try {
    await bd.run(async () => {
      const initial = await readNowProjection({ root, target: 'alpha' });
      const instance = await openInstance('freshness-race', log, initial, { root, target: 'alpha' });
      try {
        const freshnessStarted = waitForBdCalls(bd, 3);
        const freshness = call(instance.url, { path: '/api/freshness' });
        await freshnessStarted;
        const heldPid = bd.calls[2].pid;

        // Act
        const immediate = await call(instance.url, { path: '/api/projection' });
        const immediatePayload = await immediate.json();
        const refreshed = await call(instance.url, {
          path: '/api/refresh',
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ target: 'beta' }),
        });
        bd.release(heldPid);
        const freshnessPayload = await (await freshness).json();
        const refreshPayload = await refreshed.json();

        // Assert
        assert.equal(immediate.status, 200);
        assert.deepEqual(immediatePayload.projection, initial, 'GET must not await the pending freshness acquisition');
        assert.equal(refreshPayload.replaced, true);
        assert.equal(refreshPayload.projection.selected.slug, 'beta');
        assert.equal(freshnessPayload.replaced, false);
        assert.deepEqual(freshnessPayload.projection, instance.projection);
        assert.equal(freshnessPayload.projection.selected.slug, 'beta');
        assert.deepEqual(freshnessPayload.freshness, instance.freshness);
      } finally {
        await closeInstance('freshness-race');
      }
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('late refresh and close during a held refresh preserve the current instance and close boundedly', async () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-server-refresh-race-'));
  writeDraft(root, '001', 'alpha');
  writeDraft(root, '002', 'beta');
  const { log } = recorder();
  const bd = installBdFixture([{}, {}, { hold: true }, {}, {}, {}, { hold: true }]);
  try {
    await bd.run(async () => {
      const initial = await readNowProjection({ root, target: 'alpha' });
      const instance = await openInstance('refresh-race', log, initial, { root, target: 'alpha' });
      let closing = null;
      try {
        const oldStarted = waitForBdCalls(bd, 3);
        const olderRefresh = call(instance.url, {
          path: '/api/refresh',
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        });
        await oldStarted;
        const oldPid = bd.calls[2].pid;
        const immediate = await call(instance.url, { path: '/api/projection' });
        assert.equal(immediate.status, 200, 'GET remains available while the older refresh is held');
        const newerRefresh = await call(instance.url, {
          path: '/api/refresh',
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ target: 'beta' }),
        });
        const newerPayload = await newerRefresh.json();
        bd.release(oldPid);
        const olderPayload = await (await olderRefresh).json();

        // Assert
        assert.equal(newerPayload.replaced, true);
        assert.equal(newerPayload.projection.selected.slug, 'beta');
        assert.equal(olderPayload.replaced, false);
        assert.deepEqual(olderPayload.projection, instance.projection);
        assert.deepEqual(olderPayload.freshness, instance.freshness);
        assert.equal(instance.readInput?.target, 'beta');

        const closeStarted = waitForBdCalls(bd, 7);
        const heldRefresh = call(instance.url, {
          path: '/api/refresh',
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        });
        await closeStarted;
        const heldPid = bd.calls[6].pid;
        closing = closeInstance('refresh-race');
        const closed = await Promise.race([
          closing,
          new Promise((resolve) => setTimeout(() => resolve('stalled'), 5_000).unref()),
        ]);
        await Promise.allSettled([heldRefresh]);

        if (closed !== true) await closing;
        assert.throws(() => process.kill(heldPid, 0), { code: 'ESRCH' }, 'refresh child must be reaped');
        assert.equal(instance.server.listening, false);
        assert.equal(closed, true, 'close must settle within the bounded five-second acquisition window');
        assert.equal(await closeInstance('refresh-race'), false);
      } finally {
        if (closing) await closing;
        else await closeInstance('refresh-race');
      }
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a traversal request cannot escape the ui directory', async () => {
  const { log } = recorder();
  const instance = await openInstance('traversal', log);
  try {
    // `fetch` normalizes `..`, so drive the raw request line directly.
    assert.equal(await rawStatus(instance.server, { path: '/../extension.mjs' }), 404);
  } finally {
    await closeInstance('traversal');
  }
});

test('cross-site and non-loopback requests are refused', async () => {
  const { log } = recorder();
  const instance = await openInstance('trust', log);
  try {
    const crossSite = await call(instance.url, { headers: { 'sec-fetch-site': 'cross-site' } });
    assert.equal(crossSite.status, 403);

    // A DNS-rebound request reaches the loopback socket with a foreign `Host`.
    assert.equal(await rawStatus(instance.server, { headers: { host: 'evil.example.com' } }), 403);

    const sameOrigin = await call(instance.url, { headers: { 'sec-fetch-site': 'same-origin' } });
    assert.equal(sameOrigin.status, 200);
  } finally {
    await closeInstance('trust');
  }
});

test('isTrustedRequest accepts loopback hosts only', () => {
  const trust = (headers) => isTrustedRequest(/** @type {any} */ ({ headers }));
  assert.equal(trust({ host: '127.0.0.1:5000' }), true);
  assert.equal(trust({ host: 'localhost:5000' }), true);
  assert.equal(trust({ host: '[::1]:5000' }), true);
  assert.equal(trust({ host: '0.0.0.0:5000' }), false);
  assert.equal(trust({ host: '127.0.0.1.evil.example:5000' }), false);
  assert.equal(trust({}), false);
  assert.equal(trust({ host: '127.0.0.1:5000', 'sec-fetch-site': 'same-site' }), false);
});

// Fetch metadata is optional, so `Origin` has to stand on its own.
test('isTrustedRequest judges Origin without relying on fetch metadata', () => {
  const trust = (headers) => isTrustedRequest(/** @type {any} */ ({ headers }));
  assert.equal(
    trust({ host: '127.0.0.1:5000', origin: 'https://evil.example' }),
    false,
    'a foreign Origin must be refused with no Sec-Fetch-Site to lean on',
  );
  assert.equal(
    trust({ host: '127.0.0.1:5000', origin: 'http://127.0.0.1:5001' }),
    false,
    'another loopback port is another origin',
  );
  assert.equal(trust({ host: '127.0.0.1:5000', origin: 'null' }), false, 'an opaque Origin is not our own');
  assert.equal(
    trust({ host: '127.0.0.1:5000', origin: 'http://127.0.0.1:5000' }),
    true,
    "the renderer's own origin must still be accepted",
  );
  assert.equal(
    trust({ host: 'localhost:5000', origin: 'http://localhost:5000' }),
    true,
    'the own-origin check follows the host name the renderer actually used',
  );
  assert.equal(
    trust({ host: '127.0.0.1:5000', 'sec-fetch-site': 'same-origin' }),
    true,
    'an absent Origin stays acceptable when the other guards pass',
  );
});

test('a request declaring a foreign Origin is refused before it reaches a route', async () => {
  // Arrange
  const { lines, log } = recorder();
  let projectionReadAttempts = 0;
  const readInput = Object.freeze({
    get root() {
      projectionReadAttempts += 1;
      throw new Error('untrusted requests must not read projection input');
    },
    get target() {
      projectionReadAttempts += 1;
      throw new Error('untrusted requests must not read projection input');
    },
  });
  const instance = await openInstance(
    'origin',
    log,
    Object.freeze({ complete: true, status: 'ok' }),
    /** @type {any} */ (readInput),
  );
  const foreign = { origin: 'https://evil.example' };
  try {
    // Act
    assert.equal(
      await rawStatus(instance.server, { headers: foreign }),
      403,
      'a foreign Origin must be refused even when Sec-Fetch-Site is absent',
    );
    assert.equal(
      await rawStatus(instance.server, {
        path: '/api/viewport',
        method: 'POST',
        headers: { ...foreign, 'content-type': 'application/json' },
        body: JSON.stringify({ width: 1280, height: 900 }),
      }),
      403,
      'a foreign Origin must be refused on the viewport report',
    );
    assert.equal(
      await rawStatus(instance.server, { path: '/api/freshness', headers: foreign }),
      403,
      'a foreign Origin must be refused before a freshness read',
    );
    assert.equal(
      await rawStatus(instance.server, {
        path: '/api/refresh',
        method: 'POST',
        headers: { ...foreign, 'content-type': 'application/json' },
        body: JSON.stringify({ target: 'fixture' }),
      }),
      403,
      'a foreign Origin must be refused before a refresh read',
    );
    assert.equal(
      await rawStatus(instance.server, {
        path: '/api/refresh',
        method: 'POST',
        headers: { host: 'evil.example.com', 'content-type': 'application/json' },
        body: JSON.stringify({ target: 'fixture' }),
      }),
      403,
      'a foreign Host must be refused before a refresh read',
    );

    // Assert
    assert.equal(projectionReadAttempts, 0, 'route trust must precede projection reads');
    assert.deepEqual(lines, [], 'a refused request must not reach a handler side effect');

    const own = new URL(instance.url).host;
    assert.equal(
      await rawStatus(instance.server, { headers: { origin: `http://${own}` } }),
      200,
      "the renderer's own loopback origin must still be served",
    );
    assert.equal(
      await rawStatus(instance.server),
      200,
      'a same-origin GET that omits Origin must still be served',
    );
  } finally {
    await closeInstance('origin');
  }
});

test('the viewport report reaches the session log instead of stdout', async () => {
  const { lines, log } = recorder();
  const instance = await openInstance('viewport', log);
  try {
    const response = await call(instance.url, {
      path: '/api/viewport',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ width: 1280.4, height: 900 }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { recorded: true, width: 1280, height: 900 });
    assert.ok(lines.some((line) => line === 'Dude canvas viewport: host viewport 1280x900.'));
  } finally {
    await closeInstance('viewport');
  }
});

test('a malformed viewport body fails the request without killing the server', async () => {
  const { log } = recorder();
  const instance = await openInstance('bad-body', log);
  try {
    const response = await call(instance.url, {
      path: '/api/viewport',
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'not json',
    });
    assert.equal(response.status, 400);
    assert.equal((await call(instance.url)).status, 200);
  } finally {
    await closeInstance('bad-body');
  }
});

test('extension lifecycle contains rejected session logs without touching stdout', { timeout: 10_000 }, async () => {
  // Arrange
  const harness = copiedExtensionHarness();
  try {
    // Act
    const { result, stdout, stderr } = await harness.run();

    // Assert
    assert.equal(result.error, undefined, result.error);
    assert.deepEqual(stdout, '', 'the extension must not write JSON-RPC stdout');
    assert.deepEqual(stderr, '', 'the harness must not emit an unhandled log rejection');
    assert.equal(result.first.title, 'Dude');
    assert.equal(result.first.status, 'Work and Needs you');
    assert.match(result.first.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.deepEqual(result.second, result.first, 'reopening must reuse the one live instance');
    assert.equal(result.pageStatus, 200, 'the reused server must remain usable after open logging rejects');
    assert.equal(result.projection.projection.complete, false, 'initial acquisition remains a typed projection result');
    assert.deepEqual(result.projection.projection.diagnostics.map((diagnostic) => diagnostic.code), [
      'TRACKED_AUTHORITY_UNAVAILABLE',
    ]);
    // 072: the extension's one update controller serves its Canvas; this workspace records no installation,
    // so its session-start check contacted nothing.
    assert.deepEqual(result.updates, {
      installation: { channel: 'unavailable', installedRef: null, sourceRef: null }, runningRef: null,
      checking: false, check: null, notice: null, update: null, gate: 'open', kept: [],
    });
    // 089: the extension's one GitHub sign-in serves its Canvas and starts signed out. Opening and reopening
    // Canvas, its page, projection and updates, and reading the sign-in asked nothing outside this machine.
    // Sign in with Dude's configured Client ID asked GitHub's device-code endpoint once; this offline harness
    // refused it, so the attempt ended unreachable. Each answer is exactly the safe state, with no code, account
    // or token, and nothing more was asked, then or at close.
    const signedOut = { state: 'signed_out', login: null, userCode: null, verificationUri: null, expiresAt: null, outcome: null };
    assert.deepEqual(result.githubSession, signedOut);
    assert.deepEqual(result.githubStart, { ...signedOut, state: 'requesting' });
    assert.deepEqual(result.githubEnded, { ...signedOut, outcome: 'unreachable' });
    assert.deepEqual(result.outside, { startup: [], signIn: ['https://github.com/login/device/code'], close: [] });
    assert.equal(result.portRefused, true, 'close must remove the server despite close logging rejection');
    assert.equal(result.sessionLogCalls, 3, 'both opens and the successful close attempt session logging');
    assert.equal(result.stdoutWrites, 0, 'neither lifecycle nor logging containment may use stdout');
    assert.deepEqual(result.sessionRegistration, {
      joins: 1,
      evaluations: 1,
      optionKeys: ['canvases', 'onEvent', 'tools'],
      toolNames: ['dude_needs_you', 'dude_a2a_propose', 'dude_a2a_ask', 'dude_a2a_receive', 'dude_a2a_reply', 'dude_a2a_verify', 'dude_a2a_conversation'],
      operationNames: ['request', 'acknowledge'],
      acknowledgmentKinds: ['canvas_response', 'outside_answer', 'capture', 'import_result'],
      hasOnEvent: true,
      canvasCount: 1,
    }, 'the fixed loader imports the one package-resolved SDK module and joins once, with no permission handler, hook, or tool filter; '
      + 'the existing Canvas, one closed two-operation handoff, and the opt-in A2A ask, receive, reply, verify, and conversation tools share the joined session, '
      + 'which requests no environment variable such as the app\'s GitHub token');
  } finally {
    fs.rmSync(harness.root, { recursive: true, force: true });
  }
});

// 089 T004: the copied extension above starts its sign-in with Dude's configured
// Client ID, so the unconfigured case uses a test-only controller instead.
test('089 T004 without a Client ID, null or empty, a Canvas answers Sign in with unavailable and asks nothing outside this machine', async t => {
  const loopbackFetch = globalThis.fetch;
  /** @type {string[]} */
  const outside = [];
  t.mock.method(globalThis, 'fetch', (/** @type {any} */ input, /** @type {any} */ init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === '127.0.0.1') return loopbackFetch(input, init);
    outside.push(`${url.origin}${url.pathname}`);
    return Promise.reject(new TypeError('offline test'));
  });
  const signedOut = { state: 'signed_out', login: null, userCode: null, verificationUri: null, expiresAt: null, outcome: null };
  for (const clientId of [null, '']) {
    const instanceId = `github-unconfigured-${randomUUID()}`;
    const instance = await openInstance(instanceId, () => {}, null, null, null, null, createGitHubSession({ clientId }));
    try {
      const status = async () => (await call(instance.url, { path: '/api/github-session' })).json();
      assert.deepEqual(await status(), signedOut);
      const start = await call(instance.url, { path: '/api/github-session', method: 'POST',
        headers: { origin: new URL(instance.url).origin, 'content-type': 'application/json' }, body: JSON.stringify({ op: 'start' }) });
      assert.deepEqual(await start.json(), { ...signedOut, outcome: 'unavailable' }, `Client ID ${JSON.stringify(clientId)}`);
      assert.deepEqual(await status(), { ...signedOut, outcome: 'unavailable' }, 'and it stays unavailable');
    } finally {
      await closeInstance(instanceId);
    }
  }
  assert.deepEqual(outside, [], 'nothing outside this machine was asked');
});

// A regression that leaves an event client open would stall `server.close()`
// forever, so bound the close and hang up the client afterwards either way.
test('close ends event clients and forgets the instance without stalling', async () => {
  // Arrange
  const { lines, log } = recorder();
  const instance = await openInstance('close', log);

  const hangUp = new AbortController();
  const stream = await call(instance.url, { path: '/events', signal: hangUp.signal });
  assert.equal(stream.status, 200);
  assert.match(stream.headers.get('content-type') ?? '', /^text\/event-stream/);
  const reader = /** @type {ReadableStream<Uint8Array>} */ (stream.body).getReader();
  await reader.read();
  assert.equal(instance.eventClients.size, 1);
  assert.ok(lines.some((line) => line === 'Dude canvas close: renderer attached.'));

  try {
    // Act
    const closed = await Promise.race([
      closeInstance('close'),
      new Promise((resolve) => setTimeout(() => resolve('stalled'), 5_000).unref()),
    ]);

    // Assert
    assert.equal(closed, true, 'close must not wait on a still-open event client');
    assert.equal(instance.eventClients.size, 0);
    assert.equal((await reader.read()).done, true);
    assert.equal(instance.server.listening, false);
    await assert.rejects(call(instance.url));

    // The instance is gone, so a second close is a no-op.
    assert.equal(await closeInstance('close'), false);
  } finally {
    hangUp.abort();
  }
});

test('closing an unknown instance is a no-op', async () => {
  assert.equal(await closeInstance('never-opened'), false);
});

const ABOUT_REPOSITORY = 'https://github.com/E-G-C/dude';
/**
 * The exact serialized About body. The development base is null unless a case
 * records one, so every 074 case also proves the added field stays null.
 * @param {string | null} installedRef @param {string | null} sourceRef @param {string | null} [baseRelease]
 */
const aboutBody = (installedRef, sourceRef, baseRelease = null) => JSON.stringify({ installedRef, sourceRef, baseRelease });
const ABOUT_NULLS = '{"installedRef":null,"sourceRef":null,"baseRelease":null}';
const ABOUT_ENDED = Object.freeze({ error: 'about_unavailable', message: 'This Canvas has no current workspace.' });

/** A disposable workspace whose About inputs are its two fixed metadata files. */
function aboutFixture() {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-about-'));
  const root = path.join(temporary, 'workspace');
  const manifestPath = path.join(root, '.dude', 'metadata', 'bundle-manifest.md');
  const recordPath = path.join(root, '.dude', 'metadata', 'development-base-release.md');
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  /** The canonical shape: prose around exactly one fenced JSON payload. @param {unknown} payload */
  const documentFor = payload => [
    '# Bundle Manifest', '', 'Pins the upstream source for this install.', '',
    '```json', JSON.stringify(payload, null, 2), '```', '', '## Notes', '', '- Metadata only.', '',
  ].join('\n');
  /** Any payload in the base record's prose-plus-fence shape. @param {unknown} payload */
  const recordDocumentFor = payload => [
    '# Development Base Release', '', 'Recorded provenance for this development install.', '',
    '```json', JSON.stringify(payload, null, 2), '```', '',
  ].join('\n');
  return {
    temporary, root, manifestPath, recordPath, documentFor, recordDocumentFor,
    /** @param {unknown} payload */
    write(payload) { fs.writeFileSync(manifestPath, documentFor(payload)); },
    /** @param {string | Buffer} bytes */
    writeRaw(bytes) { fs.writeFileSync(manifestPath, bytes); },
    /** The producers' own canonical record. @param {{ source_repo: string, base_release: string }} record */
    writeRecord(record) { fs.writeFileSync(recordPath, renderDevelopmentBaseRelease(record)); },
    /** @param {string | Buffer} bytes */
    writeRecordRaw(bytes) { fs.writeFileSync(recordPath, bytes); },
    cleanup() { fs.rmSync(temporary, { recursive: true, force: true }); },
  };
}

/**
 * A complete projection keeps opening free of Canvas acquisition, so an About
 * fixture observes only its own read.
 * @param {string} instanceId @param {string | null} root @param {any} [needsYou]
 */
function openAbout(instanceId, root, needsYou = null) {
  return openInstance(instanceId, () => {}, Object.freeze({ complete: true }), root === null ? null : { root }, needsYou);
}

/** @param {{url: string}} instance @param {RequestInit} [init] */
async function readAboutRoute(instance, init = {}) {
  const response = await call(instance.url, { path: '/api/about', ...init });
  return { status: response.status, headers: response.headers, text: await response.text() };
}

/**
 * Count the fixture's actual manifest reads. `hold` keeps each one open after
 * its bytes are read until `release`: a barrier, not a timed sleep.
 * @param {import('node:test').TestContext} t @param {string} manifestPath @param {{hold?: boolean}} [options]
 */
function manifestReads(t, manifestPath, { hold = false } = {}) {
  const readFile = fs.promises.readFile;
  let started = () => {}, release = () => {};
  const reading = new Promise(resolve => { started = () => resolve(undefined); });
  const released = new Promise(resolve => { release = () => resolve(undefined); });
  const counter = { count: 0, reading, release };
  t.mock.method(fs.promises, 'readFile', /** @this {any} */ async function (file, ...rest) {
    const bytes = await readFile.call(this, file, ...rest);
    if (path.resolve(String(file)) === manifestPath) {
      counter.count += 1;
      started();
      if (hold) await released;
    }
    return bytes;
  });
  return counter;
}

test('074 About: GET returns exactly the current recorded refs on every read with no-store', async () => {
  const f = aboutFixture();
  f.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'main', installed_ref: 'main' });
  const instance = await openAbout('about-current', f.root);
  try {
    const current = await readAboutRoute(instance);
    assert.equal(current.status, 200);
    assert.equal(current.headers.get('cache-control'), 'no-store');
    assert.equal(current.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(current.text, aboutBody('main', 'main'), 'exact recorded strings, not display labels');

    // Each entry reads the record again; nothing earlier is retained.
    f.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'latest', installed_ref: 'v1.2.3' });
    assert.equal((await readAboutRoute(instance)).text, aboutBody('v1.2.3', 'latest'));
    fs.rmSync(f.manifestPath);
    const missing = await readAboutRoute(instance);
    assert.equal(missing.status, 200, 'unavailable metadata is a readable result');
    assert.equal(missing.text, ABOUT_NULLS);
    fs.rmSync(path.join(f.root, '.dude'), { recursive: true });
    assert.equal((await readAboutRoute(instance)).text, ABOUT_NULLS, 'a missing metadata directory is unavailable');
    assert.equal(fs.existsSync(path.join(f.root, '.dude')), false, 'a missing record is never created');
  } finally {
    await closeInstance('about-current');
    f.cleanup();
  }
});

test('074 About: each ref is validated alone and returned exactly, without trimming, coercion or fallback', async () => {
  const f = aboutFixture();
  // Provenance is required but never returned, even when it looks like a credential.
  const repository = 'https://user:secret-token@example.invalid/private.git';
  const instance = await openAbout('about-refs', f.root);
  const long = `release/${'a'.repeat(300)}/${'b'.repeat(300)}`;
  const usable = ['v1.2.3', 'main', 'latest', 'feature/about-panel', 'v1.3.0-rc.1', 'v1.2.3+build.7',
    '0123456789abcdef0123456789abcdef01234567', 'Topic_2+x-y', long];
  const unusable = ['', ' main', 'main ', 'main\n', 'ma\tin', 'main\u0000', 'main\u007f', 'm\u00e4in',
    'https://github.com/E-G-C/dude', 'https://token@github.com/E-G-C/dude', 'user:secret@host',
    'git@github.com:E-G-C/dude.git', '/etc/passwd', 'C:\\Windows\\System32', '..', 'v1..2', 'a/../b',
    'a//b', 'a/', '.hidden', 'feature/.hidden', 'v1.', 'feature./x', 'release.lock', 'feature/x.lock',
    '-leading', '_leading', '+leading', 'a b', 'a~1', 'a^b', 'a:b', 'a?b', 'a*b', 'a[b', 'a\\b', 'a@{1}', '@',
    7, 0, true, false, null, [], ['main'], { ref: 'main' }];
  /** @param {Record<string, unknown>} refs @param {string | null} installedRef @param {string | null} sourceRef */
  const expectRefs = async (refs, installedRef, sourceRef) => {
    f.write({ source_repo: repository, ...refs });
    const { status, text } = await readAboutRoute(instance);
    assert.equal(status, 200, JSON.stringify(refs));
    assert.equal(text, aboutBody(installedRef, sourceRef), JSON.stringify(refs));
    assert.equal(text.includes('secret-token') || text.includes('example.invalid') || text.includes(f.root), false);
  };
  try {
    await expectRefs({ installed_ref: 'v1.2.3', source_ref: 'latest' }, 'v1.2.3', 'latest');
    await expectRefs({ installed_ref: 'v1.2.3', source_ref: 'v1.2.3' }, 'v1.2.3', 'v1.2.3');
    for (const value of usable) {
      await expectRefs({ installed_ref: value, source_ref: 'latest' }, value, 'latest');
      await expectRefs({ installed_ref: 'main', source_ref: value }, 'main', value);
    }
    for (const value of unusable) {
      // One unusable ref never borrows the other ref, a channel default or a host version.
      await expectRefs({ installed_ref: value, source_ref: 'latest' }, null, 'latest');
      await expectRefs({ installed_ref: 'v1.2.3', source_ref: value }, 'v1.2.3', null);
    }
    await expectRefs({ source_ref: 'latest' }, null, 'latest');
    await expectRefs({ installed_ref: 'v1.2.3' }, 'v1.2.3', null);
    await expectRefs({}, null, null);
  } finally {
    await closeInstance('about-refs');
    f.cleanup();
  }
});

test('074 About: malformed, multi-payload, unsupported, unprovenanced, non-UTF-8 and non-file records leave both refs null', async () => {
  const f = aboutFixture();
  const valid = { source_repo: ABOUT_REPOSITORY, source_ref: 'latest', installed_ref: 'v1.2.3' };
  const recorded = aboutBody('v1.2.3', 'latest');
  /** @param {string} body */
  const fenced = body => `\`\`\`json\n${body}\n\`\`\``;
  const payload = JSON.stringify(valid, null, 2);
  // Each record keeps usable refs and differs from a valid record by one defect.
  const cases = [
    ['no JSON fence', `# Bundle Manifest\n\ninstalled_ref: v1.2.3\n`],
    ['a non-JSON fence', `# Bundle Manifest\n\n\`\`\`js\n${payload}\n\`\`\`\n`],
    ['malformed JSON', `# Bundle Manifest\n\n${fenced(`${payload.slice(0, -2)},\n}`)}\n`],
    ['two identical valid JSON fences', `# Bundle Manifest\n\n${fenced(payload)}\n\n${fenced(payload)}\n`],
    ['a JSON array', f.documentFor([valid])],
    ['a JSON string', f.documentFor('v1.2.3')],
    ['JSON null', f.documentFor(null)],
    ['an unsupported field', f.documentFor({ ...valid, files: [] })],
    ['a response-shaped field', f.documentFor({ ...valid, installedRef: 'v1.2.3' })],
    ['an own __proto__ field', `# Bundle Manifest\n\n${fenced(`{"__proto__":{},${payload.slice(1)}`)}\n`],
    ['no source_repo', f.documentFor({ source_ref: 'latest', installed_ref: 'v1.2.3' })],
    ['an empty source_repo', f.documentFor({ ...valid, source_repo: '' })],
    ['a blank source_repo', f.documentFor({ ...valid, source_repo: ' \t\n' })],
    ['a numeric source_repo', f.documentFor({ ...valid, source_repo: 42 })],
    ['a null source_repo', f.documentFor({ ...valid, source_repo: null })],
    ['invalid UTF-8 outside the payload', Buffer.concat([
      Buffer.from('# Bundle Manifest '), Buffer.from([0xff]), Buffer.from(`\n\n${fenced(payload)}\n`)])],
    ['invalid UTF-8 inside the payload', Buffer.concat([
      Buffer.from(`# Bundle Manifest\n\n\`\`\`json\n{"source_repo":"${ABOUT_REPOSITORY}`), Buffer.from([0xc3, 0x28]),
      Buffer.from('","source_ref":"latest","installed_ref":"v1.2.3"}\n```\n')])],
  ];
  const instance = await openAbout('about-invalid', f.root);
  try {
    f.write(valid);
    assert.equal((await readAboutRoute(instance)).text, recorded, 'the valid control is readable');
    for (const [label, document] of cases) {
      f.writeRaw(document);
      const { status, text } = await readAboutRoute(instance);
      assert.equal(status, 200, label);
      assert.equal(text, ABOUT_NULLS, label);
    }
    fs.rmSync(f.manifestPath);
    fs.mkdirSync(f.manifestPath);
    assert.equal((await readAboutRoute(instance)).text, ABOUT_NULLS, 'a directory is not a record');
    fs.rmSync(f.manifestPath, { recursive: true });
    f.write(valid);
    assert.equal((await readAboutRoute(instance)).text, recorded, 'a corrected record reads at once');
  } finally {
    await closeInstance('about-invalid');
    f.cleanup();
  }
});

test('074 About: linked roots, components and records and unreadable records are never followed or disclosed', async t => {
  const f = aboutFixture();
  const outside = path.join(f.temporary, 'outside');
  fs.mkdirSync(outside);
  const record = { source_repo: ABOUT_REPOSITORY, source_ref: 'latest', installed_ref: 'v9.9.9' };
  const recorded = aboutBody('v9.9.9', 'latest');
  const directoryLink = process.platform === 'win32' ? 'junction' : 'dir';
  f.write(record);
  const linkedRootPath = path.join(f.temporary, 'linked-workspace');
  fs.symlinkSync(f.root, linkedRootPath, directoryLink);
  const instance = await openAbout('about-linked', f.root);
  const linkedRoot = await openAbout('about-linked-root', linkedRootPath);
  try {
    assert.equal((await readAboutRoute(instance)).text, recorded, 'the real record is valid');
    assert.equal(fs.readFileSync(path.join(linkedRootPath, '.dude/metadata/bundle-manifest.md'), 'utf8'),
      f.documentFor(record), 'the linked root resolves to the same valid record');
    assert.equal((await readAboutRoute(linkedRoot)).text, ABOUT_NULLS, 'a linked workspace root');

    const outsideRecord = path.join(outside, 'bundle-manifest.md');
    fs.renameSync(f.manifestPath, outsideRecord);
    fs.symlinkSync(outsideRecord, f.manifestPath, 'file');
    assert.equal(fs.readFileSync(f.manifestPath, 'utf8'), f.documentFor(record));
    assert.equal((await readAboutRoute(instance)).text, ABOUT_NULLS, 'a linked record outside the workspace');
    fs.unlinkSync(f.manifestPath);
    fs.renameSync(outsideRecord, f.manifestPath);

    const metadata = path.dirname(f.manifestPath);
    const movedMetadata = path.join(outside, 'metadata');
    fs.renameSync(metadata, movedMetadata);
    fs.symlinkSync(movedMetadata, metadata, directoryLink);
    assert.equal(fs.readFileSync(f.manifestPath, 'utf8'), f.documentFor(record));
    assert.equal((await readAboutRoute(instance)).text, ABOUT_NULLS, 'a linked parent component');
    fs.unlinkSync(metadata);
    fs.renameSync(movedMetadata, metadata);
    assert.equal((await readAboutRoute(instance)).text, recorded, 'the restored real record is valid');

    const readFile = fs.promises.readFile;
    let denied = 0;
    const unreadable = t.mock.method(fs.promises, 'readFile', /** @this {any} */ async function (file, ...rest) {
      if (path.resolve(String(file)) !== f.manifestPath) return readFile.call(this, file, ...rest);
      denied += 1;
      throw Object.assign(new Error(`EACCES: permission denied, open '${file}'`),
        { code: 'EACCES', errno: -13, syscall: 'open', path: String(file) });
    });
    const refused = await readAboutRoute(instance);
    assert.equal(denied, 1, 'the refusal came from the actual record read');
    assert.equal(refused.status, 200);
    assert.equal(refused.text, ABOUT_NULLS, 'no error code, message or path is returned');
    unreadable.mock.restore();
    assert.equal((await readAboutRoute(instance)).text, recorded);

    // A FIFO, socket or device where the record belongs is refused before any
    // open; a directory alone cannot show this because its read also fails.
    const lstatSync = fs.lstatSync;
    const special = t.mock.method(fs, 'lstatSync', /** @this {any} */ function (file, ...rest) {
      const stat = lstatSync.call(this, file, ...rest);
      if (path.resolve(String(file)) !== f.manifestPath) return stat;
      return Object.assign(Object.create(Object.getPrototypeOf(stat)), stat, { isFile: () => false, isFIFO: () => true });
    });
    const opened = manifestReads(t, f.manifestPath);
    assert.equal((await readAboutRoute(instance)).text, ABOUT_NULLS, 'a special non-file record');
    assert.equal(opened.count, 0, 'a non-file record is never read');
    special.mock.restore();
    assert.equal((await readAboutRoute(instance)).text, recorded);
    assert.equal(opened.count, 1);

    fs.rmSync(f.root, { recursive: true });
    assert.equal((await readAboutRoute(instance)).text, ABOUT_NULLS, 'a removed workspace root');
  } finally {
    t.mock.restoreAll();
    await closeInstance('about-linked');
    await closeInstance('about-linked-root');
    f.cleanup();
  }
});

test('074 About: only an exact bodiless GET reaches the record read', async t => {
  const f = aboutFixture();
  f.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'main', installed_ref: 'main' });
  const instance = await openAbout('about-gates', f.root);
  const { host, origin } = new URL(instance.url);
  const reads = manifestReads(t, f.manifestPath);
  /** @param {Parameters<typeof rawStatus>[1]} request @param {number} expected */
  const expectStatus = async (request, expected) => {
    const label = `${request?.method ?? 'GET'} ${request?.path} ${JSON.stringify(request?.headers ?? {})}`;
    assert.equal(await rawStatus(instance.server, request), expected, label);
  };
  try {
    for (const suffix of ['?', '?root=elsewhere', '?path=../profile.md', '?source=https://example.invalid/x.git',
      '?ref=v1.2.3', '?installedRef=v1.2.3', '/', '/extra', '.json', '#fragment', '/../about']) {
      await expectStatus({ path: `/api/about${suffix}`, headers: { host } }, 404);
    }
    for (const alias of ['/api/About', '/API/about', '/api//about', '/api/%61bout', '/api/x/../about', '/about']) {
      await expectStatus({ path: alias, headers: { host } }, 404);
    }
    await expectStatus({ path: '/api/about', method: 'POST',
      headers: { host, origin, 'content-type': 'application/json' }, body: '{}' }, 404);
    for (const method of ['PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']) {
      await expectStatus({ path: '/api/about', method, headers: { host } }, 404);
    }
    await expectStatus({ path: '/api/about', headers: { host, 'content-type': 'application/json', 'content-length': '2' },
      body: '{}' }, 400);
    await expectStatus({ path: '/api/about', headers: { host, 'transfer-encoding': 'chunked' }, body: '{}' }, 400);
    assert.equal(reads.count, 0, 'refused requests never read the record');

    const admitted = await readAboutRoute(instance);
    assert.equal(admitted.status, 200, 'the exact companion request is admitted');
    assert.equal(admitted.text, aboutBody('main', 'main'));
    assert.equal(reads.count, 1);
  } finally {
    t.mock.restoreAll();
    await closeInstance('about-gates');
    f.cleanup();
  }
});

test('074 About: Host, Origin and fetch-metadata guards apply without the opaque Review-origin exception', async t => {
  const f = aboutFixture();
  f.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'main', installed_ref: 'main' });
  // A joined provider enables the opaque Review exception on this instance.
  const provider = /** @type {any} */ ({
    matchesRoot: (/** @type {string} */ candidate) => path.resolve(candidate) === path.resolve(f.root),
    subscribe: () => () => {},
  });
  const instance = await openAbout('about-guards', f.root, provider);
  const { host, origin, port } = new URL(instance.url);
  const reads = manifestReads(t, f.manifestPath);
  try {
    assert.equal(await rawStatus(instance.server, { path: '/review/engine.mjs', headers: { host, origin: 'null' } }), 200,
      'the opaque Review exception is live for its own static module');
    for (const headers of [
      { host, origin: 'null' },
      { host, origin: 'https://evil.example' },
      { host, origin: `http://127.0.0.1:${Number(port) + 1}` },
      { host, 'sec-fetch-site': 'cross-site' },
      { host, 'sec-fetch-site': 'same-site' },
      { host: 'evil.example.com' },
      { host: `localhost:${port}` },
      { host: `[::1]:${port}` },
    ]) {
      assert.equal(await rawStatus(instance.server, { path: '/api/about', headers }), 403, JSON.stringify(headers));
    }
    assert.equal(reads.count, 0, 'refused requests never read the record');
    assert.equal(await rawStatus(instance.server, { path: '/api/about', headers: { host, origin } }), 200,
      "the renderer's own origin is served");
    assert.equal(await rawStatus(instance.server, { path: '/api/about', headers: { host, 'sec-fetch-site': 'same-origin' } }),
      200, 'a same-origin read without Origin is served');
    assert.equal(reads.count, 2);
  } finally {
    t.mock.restoreAll();
    await closeInstance('about-guards');
    f.cleanup();
  }
});

test('074 About: an unbound Canvas returns the fixed unavailable error', async () => {
  const instance = await openAbout('about-unbound', null);
  try {
    const unbound = await readAboutRoute(instance);
    assert.equal(unbound.status, 503);
    assert.equal(unbound.headers.get('cache-control'), 'no-store');
    assert.deepEqual(JSON.parse(unbound.text), ABOUT_ENDED);
  } finally {
    await closeInstance('about-unbound');
  }
});

test('074 About: a root replacement before delivery returns 409 and never the old record', async t => {
  const f = aboutFixture(), next = aboutFixture();
  f.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'latest', installed_ref: 'v1.0.0' });
  next.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'main', installed_ref: 'main' });
  const instance = await openAbout('about-root-race', f.root);
  const reads = manifestReads(t, f.manifestPath, { hold: true });
  try {
    const pending = readAboutRoute(instance);
    await reads.reading;
    instance.readInput = { root: next.root };
    reads.release();
    const replaced = await pending;
    assert.equal(replaced.status, 409);
    assert.equal(replaced.headers.get('cache-control'), 'no-store');
    assert.deepEqual(JSON.parse(replaced.text),
      { error: 'identity_mismatch', message: 'The workspace changed. Open About again to read it.' });
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main'),
      'the next read uses only the current workspace');
  } finally {
    t.mock.restoreAll();
    await closeInstance('about-root-race');
    f.cleanup();
    next.cleanup();
  }
});

test('074 About: a Canvas close during the read returns the fixed 503 and never the old record', async t => {
  const f = aboutFixture();
  f.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'latest', installed_ref: 'v1.0.0' });
  const instance = await openAbout('about-close-race', f.root);
  const reads = manifestReads(t, f.manifestPath, { hold: true });
  try {
    // A non-pooled request, so close does not also wait on an idle keep-alive socket.
    const pending = new Promise((resolve, reject) => {
      const request = http.request(new URL('/api/about', instance.url), { agent: false }, response => {
        const chunks = /** @type {Buffer[]} */ ([]);
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers,
          text: Buffer.concat(chunks).toString('utf8') }));
      });
      request.on('error', reject);
      request.end();
    });
    await reads.reading;
    const closing = closeInstance('about-close-race');
    reads.release();
    const ended = /** @type {{status: number, headers: import('node:http').IncomingHttpHeaders, text: string}} */ (await pending);
    assert.equal(ended.status, 503);
    assert.equal(ended.headers['cache-control'], 'no-store');
    assert.deepEqual(JSON.parse(ended.text), ABOUT_ENDED);
    assert.equal(await closing, true);
    assert.equal(instance.server.listening, false);
  } finally {
    t.mock.restoreAll();
    await closeInstance('about-close-race');
    f.cleanup();
  }
});

test('074 About: a client abort during the read sends nothing and the next read is fresh', async t => {
  const f = aboutFixture();
  f.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'latest', installed_ref: 'v1.0.0' });
  const instance = await openAbout('about-client-abort', f.root);
  /** @type {import('node:http').ServerResponse[]} */
  const responses = [];
  instance.server.on('request', (req, res) => { if (req.url === '/api/about') responses.push(res); });
  const reads = manifestReads(t, f.manifestPath, { hold: true });
  try {
    const controller = new AbortController();
    const pending = readAboutRoute(instance, { signal: controller.signal }).then(() => null, error => error);
    await reads.reading;
    const disconnected = new Promise(resolve => responses[0].once('close', () => resolve(undefined)));
    controller.abort();
    assert.equal((await pending)?.cause?.name, 'AbortError');
    await disconnected;
    reads.release();
    // The held read resumes in microtasks; one macrotask later its route has finished.
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(responses[0].headersSent, false, 'the discarded read wrote no response');
    f.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'main', installed_ref: 'main' });
    t.mock.restoreAll();
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main'));
  } finally {
    t.mock.restoreAll();
    await closeInstance('about-client-abort');
    f.cleanup();
  }
});

test('074 About: reading it starts no process, opens no outside connection and writes nothing', async t => {
  const f = aboutFixture(), empty = aboutFixture();
  // The recorded source is never contacted.
  f.write({ source_repo: 'https://example.invalid/never-contacted.git', source_ref: 'latest', installed_ref: 'v1.2.3' });
  fs.rmSync(path.join(empty.root, '.dude'), { recursive: true });
  const instance = await openAbout('about-effects', f.root);
  const unavailable = await openAbout('about-effects-empty', empty.root);
  const before = { recorded: snapshotFiles(f.temporary), empty: snapshotFiles(empty.temporary) };
  const spawns = t.mock.method(childProcess.ChildProcess.prototype, 'spawn');
  const syncLaunches = ['spawnSync', 'execSync', 'execFileSync'].map(name => t.mock.method(childProcess, name));
  syncBuiltinESMExports();
  const connects = t.mock.method(net.Socket.prototype, 'connect');
  const launches = () => spawns.mock.callCount() + syncLaunches.reduce((sum, spy) => sum + spy.mock.callCount(), 0);
  try {
    const texts = [];
    for (let entry = 0; entry < 3; entry += 1) {
      texts.push((await readAboutRoute(instance)).text, (await readAboutRoute(unavailable)).text);
    }
    assert.deepEqual(texts, Array.from({ length: 3 }, () => [aboutBody('v1.2.3', 'latest'), ABOUT_NULLS]).flat());
    assert.equal(launches(), 0, 'About starts no command or process');
    const targets = connects.mock.calls.map(({ arguments: args }) => {
      const options = Array.isArray(args[0]) ? args[0][0] : args[0];
      return options && typeof options === 'object' ? `${options.host}:${options.port}` : `${args[1]}:${options}`;
    });
    assert.ok(targets.length > 0, "the socket spy observed this test's own requests");
    assert.deepEqual([...new Set(targets)].sort(),
      [new URL(instance.url).host, new URL(unavailable.url).host].sort(), 'only the Canvas loopback servers were contacted');
    assert.deepEqual(snapshotFiles(f.temporary), before.recorded);
    assert.deepEqual(snapshotFiles(empty.temporary), before.empty, 'a missing record is not created');

    // Sensitivity: the same spies record real launches.
    childProcess.execFileSync(process.execPath, ['-e', '']);
    await new Promise((resolve, reject) => childProcess.execFile(process.execPath, ['-e', ''],
      error => (error ? reject(error) : resolve(undefined))));
    assert.equal(syncLaunches[2].mock.callCount(), 1);
    assert.equal(spawns.mock.callCount(), 1);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    await closeInstance('about-effects');
    await closeInstance('about-effects-empty');
    f.cleanup();
    empty.cleanup();
  }
});

test('074 About: an invalid caller argument is surfaced, not reported as an unavailable record', async () => {
  await assert.rejects(readInstallationRecord(/** @type {any} */ (undefined)), TypeError);
});

test('074 About: the record adapter has no process, network, timer, write, catalog, Compose or upgrade dependency', () => {
  const entry = fileURLToPath(new URL('./lib/about.mjs', import.meta.url));
  /** @type {Map<string, {source: string, specifiers: string[]}>} */
  const graph = new Map();
  /** @param {string} file */
  const visit = file => {
    if (graph.has(file)) return;
    const source = fs.readFileSync(file, 'utf8');
    const specifiers = [...source.matchAll(/^import\s(?:[^;]*?\sfrom\s)?'([^']+)';/gm)].map(match => match[1]);
    graph.set(file, { source, specifiers });
    for (const specifier of specifiers) {
      if (specifier.startsWith('.')) visit(path.resolve(path.dirname(file), specifier));
    }
  };
  visit(entry);
  const modules = [...graph.keys()].map(file => path.relative(path.resolve(EXTENSION_SOURCE_ROOT, '../..'), file)
    .replace(/\\/g, '/'));
  for (const reused of ['skills/dude-engine/lib/profile.mjs', 'skills/dude-engine/lib/workspace-paths.mjs',
    'skills/dude-engine/lib/development-base-release.mjs', 'skills/dude-engine/lib/pack-catalog.mjs']) {
    assert.ok(modules.includes(reused), `About reuses ${reused}`);
  }
  assert.deepEqual(modules.filter(file => /dude-compose|dude-bundle-upgrade|release-channel|packs\.mjs|catalog-reader|projection\.mjs|needs-you\.mjs|review\.mjs/.test(file)), []);
  const specifiers = [...graph.values()].flatMap(module => module.specifiers);
  assert.deepEqual(specifiers.filter(specifier => /^(?:node:)?(?:child_process|cluster|dgram|dns|http|http2|https|inspector|net|tls|worker_threads)(?:\/|$)/.test(specifier)), []);
  const own = /** @type {{source: string}} */ (graph.get(entry)).source;
  assert.deepEqual(own.match(/\b(?:import|require|fetch)\s*\(|\bprocess\.|\bset(?:Timeout|Interval|Immediate)\s*\(|\.(?:write|append|mkdir|mkdtemp|rm|rename|unlink|copy|cp|symlink|link|chmod|chown|utimes|truncate|open|watch)\w*\s*\(/g), null);
});

const BASE_RECORD = Object.freeze({ source_repo: ABOUT_REPOSITORY, base_release: 'v1.3.0' });
const DEVELOPMENT_MANIFEST = Object.freeze({ source_repo: ABOUT_REPOSITORY, source_ref: 'main', installed_ref: 'main' });

/**
 * Count the actual reads of the two fixed About files, and of anything else,
 * through the one promise read the adapter uses.
 * @param {import('node:test').TestContext} t @param {{manifestPath: string, recordPath: string}} f
 */
function aboutFileReads(t, f) {
  const readFile = fs.promises.readFile;
  const counts = { manifest: 0, record: 0, other: /** @type {string[]} */ ([]) };
  t.mock.method(fs.promises, 'readFile', /** @this {any} */ async function (file, ...rest) {
    const resolved = path.resolve(String(file));
    if (resolved === f.manifestPath) counts.manifest += 1;
    else if (resolved === f.recordPath) counts.record += 1;
    else counts.other.push(resolved);
    return readFile.call(this, file, ...rest);
  });
  return counts;
}

test('075 About: a development install returns its recorded base only for the exact manifest source', async () => {
  const f = aboutFixture();
  const instance = await openAbout('about-base-source', f.root);
  try {
    f.write(DEVELOPMENT_MANIFEST);
    f.writeRecord(BASE_RECORD);
    const known = await readAboutRoute(instance);
    assert.equal(known.status, 200);
    assert.equal(known.headers.get('cache-control'), 'no-store');
    assert.equal(known.text, aboutBody('main', 'main', 'v1.3.0'), 'exactly three values, the base as recorded');

    // Every read is fresh: a replaced or removed record is reflected at once.
    f.writeRecord({ ...BASE_RECORD, base_release: 'v1.4.12' });
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main', 'v1.4.12'));
    fs.rmSync(f.recordPath);
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main'),
      'no record is an unknown base, not an unavailable installation');
    assert.equal(fs.existsSync(f.recordPath), false, 'a missing record is never created');

    // Association is the exact recorded string: no normalization or aliasing.
    for (const source of [`${ABOUT_REPOSITORY}/`, ABOUT_REPOSITORY.toLowerCase(), `${ABOUT_REPOSITORY}.git`,
      ` ${ABOUT_REPOSITORY}`, `${ABOUT_REPOSITORY} `, 'https://github.com/E-G-C/other', 'git@github.com:E-G-C/dude.git']) {
      f.writeRecord({ ...BASE_RECORD, source_repo: source });
      const { status, text } = await readAboutRoute(instance);
      assert.equal(status, 200, source);
      assert.equal(text, aboutBody('main', 'main'), `a record for ${JSON.stringify(source)} is not this install's base`);
    }

    // A local-source override associates by the same exact string, and the
    // source itself never leaves the adapter, even when it looks like a secret.
    const privateSource = 'https://secret-token@example.invalid/private.git';
    f.write({ ...DEVELOPMENT_MANIFEST, source_repo: privateSource });
    f.writeRecord({ source_repo: privateSource, base_release: 'v1.3.0' });
    const associated = await readAboutRoute(instance);
    assert.equal(associated.text, aboutBody('main', 'main', 'v1.3.0'));
    assert.equal(/secret-token|example\.invalid|private\.git/.test(associated.text), false);
    assert.equal(associated.text.includes(f.root), false);
    f.write({ ...DEVELOPMENT_MANIFEST, source_repo: '../dude-source' });
    f.writeRecord({ source_repo: '../dude-source', base_release: 'v2.0.1' });
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main', 'v2.0.1'));
    f.writeRecord(BASE_RECORD);
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main'),
      'the default repository record does not belong to an overridden source');

    // The supplement depends only on the installed development ref; the
    // channel stays its own independently validated value.
    f.write({ source_repo: ABOUT_REPOSITORY, installed_ref: 'main' });
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', null, 'v1.3.0'));
    f.write({ ...DEVELOPMENT_MANIFEST, source_ref: 'latest' });
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'latest', 'v1.3.0'));
    f.write({ ...DEVELOPMENT_MANIFEST, source_ref: 'https://evil.example/ref' });
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', null, 'v1.3.0'));
  } finally {
    await closeInstance('about-base-source');
    f.cleanup();
  }
});

test('075 About: only an installed development ref reads the record, and at most two fixed files are read', async t => {
  const f = aboutFixture();
  f.writeRecord(BASE_RECORD);
  const instance = await openAbout('about-base-scope', f.root);
  const reads = aboutFileReads(t, f);
  /** @param {string | Buffer | null} manifest @param {string} expected @param {number} records @param {string} label */
  const expectRead = async (manifest, expected, records, label) => {
    if (manifest === null) fs.rmSync(f.manifestPath, { force: true });
    else f.writeRaw(manifest);
    const before = { manifest: reads.manifest, record: reads.record };
    const { status, text } = await readAboutRoute(instance);
    assert.equal(status, 200, label);
    assert.equal(text, expected, label);
    assert.equal(reads.manifest - before.manifest, manifest === null ? 0 : 1, `${label}: one manifest read`);
    assert.equal(reads.record - before.record, records, `${label}: record reads`);
  };
  try {
    await expectRead(f.documentFor(DEVELOPMENT_MANIFEST), aboutBody('main', 'main', 'v1.3.0'), 1, 'development');
    // A release, another ref, or no usable installed ref never reads or shows a base.
    for (const [installed, source, shown] of [
      ['v1.3.0', 'latest', 'v1.3.0'], ['v1.3.0', 'v1.3.0', 'v1.3.0'], ['latest', 'latest', 'latest'],
      ['feature/about', 'main', 'feature/about'], ['main.lock', 'main', null], ['Main', 'main', 'Main'],
    ]) {
      await expectRead(f.documentFor({ source_repo: ABOUT_REPOSITORY, source_ref: source, installed_ref: installed }),
        aboutBody(shown, source), 0, `installed ${installed}`);
    }
    await expectRead(f.documentFor({ source_repo: ABOUT_REPOSITORY, source_ref: 'main' }), aboutBody(null, 'main'), 0,
      'no installed ref');
    // An unavailable manifest is unavailable as a whole; the record cannot rescue it.
    await expectRead(null, ABOUT_NULLS, 0, 'missing manifest');
    await expectRead('# Bundle Manifest\n\n```json\n{"installed_ref": "main",\n```\n', ABOUT_NULLS, 0, 'malformed manifest');
    await expectRead(f.documentFor({ source_ref: 'main', installed_ref: 'main' }), ABOUT_NULLS, 0, 'unprovenanced manifest');
    await expectRead(f.documentFor({ ...DEVELOPMENT_MANIFEST, base_release: 'v1.3.0' }), ABOUT_NULLS, 0,
      'a manifest cannot carry the base itself');
    await expectRead(f.documentFor(DEVELOPMENT_MANIFEST), aboutBody('main', 'main', 'v1.3.0'), 1, 'restored development');
    assert.deepEqual(reads.other, [], 'About reads no file other than its two fixed records');
  } finally {
    t.mock.restoreAll();
    await closeInstance('about-base-scope');
    f.cleanup();
  }
});

test('075 About: malformed, extra, non-stable, multi-payload, non-UTF-8 and non-file records null only the base', async () => {
  const f = aboutFixture();
  const payload = JSON.stringify(BASE_RECORD, null, 2);
  /** @param {string} body */
  const fenced = body => `# Development Base Release\n\n\`\`\`json\n${body}\n\`\`\`\n`;
  const cases = [
    ['an empty file', ''],
    ['no JSON fence', '# Development Base Release\n\nbase_release: v1.3.0\n'],
    ['a non-JSON fence', `# Development Base Release\n\n\`\`\`js\n${payload}\n\`\`\`\n`],
    ['malformed JSON', fenced(`${payload.slice(0, -2)},\n}`)],
    ['two identical valid JSON fences', `${fenced(payload)}\n${fenced(payload)}`],
    ['a JSON array', f.recordDocumentFor([BASE_RECORD])],
    ['a JSON string', f.recordDocumentFor('v1.3.0')],
    ['JSON null', f.recordDocumentFor(null)],
    ['an extra field', f.recordDocumentFor({ ...BASE_RECORD, recorded_at: '2026-09-26' })],
    ['a response-shaped field', f.recordDocumentFor({ ...BASE_RECORD, baseRelease: 'v1.3.0' })],
    ['an own __proto__ field', fenced(`{"__proto__":{},${payload.slice(1)}`)],
    ['no base_release', f.recordDocumentFor({ source_repo: ABOUT_REPOSITORY })],
    ['no source_repo', f.recordDocumentFor({ base_release: 'v1.3.0' })],
    ['an empty source_repo', f.recordDocumentFor({ ...BASE_RECORD, source_repo: '' })],
    ['a blank source_repo', f.recordDocumentFor({ ...BASE_RECORD, source_repo: ' \t\n' })],
    ['a numeric source_repo', f.recordDocumentFor({ ...BASE_RECORD, source_repo: 42 })],
    ...['v1.3.0-rc.1', 'v1.3.0+build.7', 'latest', 'main', '1.3.0', 'v1.3', 'V1.3.0', ' v1.3.0', 'v1.3.0\n', '',
      'https://github.com/E-G-C/dude/releases/tag/v1.3.0']
      .map(base => [`a non-stable base ${JSON.stringify(base)}`, f.recordDocumentFor({ ...BASE_RECORD, base_release: base })]),
    ['a numeric base', f.recordDocumentFor({ ...BASE_RECORD, base_release: 130 })],
    ['a null base', f.recordDocumentFor({ ...BASE_RECORD, base_release: null })],
    ['invalid UTF-8 outside the payload', Buffer.concat([
      Buffer.from('# Development Base Release '), Buffer.from([0xff]), Buffer.from(`\n\n\`\`\`json\n${payload}\n\`\`\`\n`)])],
    ['invalid UTF-8 inside the payload', Buffer.concat([
      Buffer.from(`# Development Base Release\n\n\`\`\`json\n{"source_repo":"${ABOUT_REPOSITORY}`), Buffer.from([0xc3, 0x28]),
      Buffer.from('","base_release":"v1.3.0"}\n```\n')])],
  ];
  const instance = await openAbout('about-base-invalid', f.root);
  try {
    f.write(DEVELOPMENT_MANIFEST);
    f.writeRecordRaw(fenced(payload));
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main', 'v1.3.0'), 'the valid control is usable');
    for (const [label, document] of cases) {
      f.writeRecordRaw(document);
      const { status, text } = await readAboutRoute(instance);
      assert.equal(status, 200, label);
      assert.equal(text, aboutBody('main', 'main'), `${label} keeps both usable refs and shows no base`);
    }
    fs.rmSync(f.recordPath);
    fs.mkdirSync(f.recordPath);
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main'), 'a directory is not a record');
    fs.rmSync(f.recordPath, { recursive: true });
    f.writeRecord(BASE_RECORD);
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main', 'v1.3.0'), 'a corrected record reads at once');
  } finally {
    await closeInstance('about-base-invalid');
    f.cleanup();
  }
});

test('075 About: linked, special and unreadable records are never followed or disclosed and keep usable refs', async t => {
  const f = aboutFixture();
  const outside = path.join(f.temporary, 'outside');
  fs.mkdirSync(outside);
  f.write(DEVELOPMENT_MANIFEST);
  f.writeRecord(BASE_RECORD);
  const instance = await openAbout('about-base-linked', f.root);
  const known = aboutBody('main', 'main', 'v1.3.0'), unknown = aboutBody('main', 'main');
  try {
    assert.equal((await readAboutRoute(instance)).text, known, 'the real record is valid');

    const outsideRecord = path.join(outside, 'development-base-release.md');
    fs.renameSync(f.recordPath, outsideRecord);
    fs.symlinkSync(outsideRecord, f.recordPath, 'file');
    assert.equal(fs.readFileSync(f.recordPath, 'utf8'), renderDevelopmentBaseRelease(BASE_RECORD));
    assert.equal((await readAboutRoute(instance)).text, unknown, 'a linked record outside the workspace');
    fs.unlinkSync(f.recordPath);
    fs.renameSync(outsideRecord, f.recordPath);
    assert.equal((await readAboutRoute(instance)).text, known, 'the restored real record is valid');

    const readFile = fs.promises.readFile;
    let denied = 0;
    const unreadable = t.mock.method(fs.promises, 'readFile', /** @this {any} */ async function (file, ...rest) {
      if (path.resolve(String(file)) !== f.recordPath) return readFile.call(this, file, ...rest);
      denied += 1;
      throw Object.assign(new Error(`EACCES: permission denied, open '${file}'`),
        { code: 'EACCES', errno: -13, syscall: 'open', path: String(file) });
    });
    const refused = await readAboutRoute(instance);
    assert.equal(denied, 1, 'the refusal came from the actual record read');
    assert.equal(refused.status, 200);
    assert.equal(refused.text, unknown, 'no error code, message or path is returned, and the refs remain');
    unreadable.mock.restore();
    assert.equal((await readAboutRoute(instance)).text, known);

    // A FIFO, socket or device where the record belongs is refused before any open.
    const lstatSync = fs.lstatSync;
    const special = t.mock.method(fs, 'lstatSync', /** @this {any} */ function (file, ...rest) {
      const stat = lstatSync.call(this, file, ...rest);
      if (path.resolve(String(file)) !== f.recordPath) return stat;
      return Object.assign(Object.create(Object.getPrototypeOf(stat)), stat, { isFile: () => false, isFIFO: () => true });
    });
    const opened = manifestReads(t, f.recordPath);
    assert.equal((await readAboutRoute(instance)).text, unknown, 'a special non-file record');
    assert.equal(opened.count, 0, 'a non-file record is never read');
    special.mock.restore();
    assert.equal((await readAboutRoute(instance)).text, known);
    assert.equal(opened.count, 1);
  } finally {
    t.mock.restoreAll();
    await closeInstance('about-base-linked');
    f.cleanup();
  }
});

test('075 About: a root replacement or Canvas close during the record read never delivers the old base', async t => {
  const f = aboutFixture(), next = aboutFixture();
  f.write(DEVELOPMENT_MANIFEST);
  f.writeRecord(BASE_RECORD);
  next.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'latest', installed_ref: 'v1.4.0' });
  const instance = await openAbout('about-base-race', f.root);
  const closing = await openAbout('about-base-close-race', f.root);
  try {
    const replacement = manifestReads(t, f.recordPath, { hold: true });
    const pending = readAboutRoute(instance);
    await replacement.reading;
    instance.readInput = { root: next.root };
    replacement.release();
    const replaced = await pending;
    assert.equal(replaced.status, 409);
    assert.equal(replaced.headers.get('cache-control'), 'no-store');
    assert.deepEqual(JSON.parse(replaced.text),
      { error: 'identity_mismatch', message: 'The workspace changed. Open About again to read it.' });
    t.mock.restoreAll();
    assert.equal((await readAboutRoute(instance)).text, aboutBody('v1.4.0', 'latest'),
      'the next read uses only the current workspace');

    const held = manifestReads(t, f.recordPath, { hold: true });
    // A non-pooled request, so close does not also wait on an idle keep-alive socket.
    const ending = new Promise((resolve, reject) => {
      const request = http.request(new URL('/api/about', closing.url), { agent: false }, response => {
        const chunks = /** @type {Buffer[]} */ ([]);
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => resolve({ status: response.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
      });
      request.on('error', reject);
      request.end();
    });
    await held.reading;
    const closed = closeInstance('about-base-close-race');
    held.release();
    const ended = /** @type {{status: number, text: string}} */ (await ending);
    assert.equal(ended.status, 503);
    assert.deepEqual(JSON.parse(ended.text), ABOUT_ENDED);
    assert.equal(await closed, true);
  } finally {
    t.mock.restoreAll();
    await closeInstance('about-base-race');
    await closeInstance('about-base-close-race');
    f.cleanup();
    next.cleanup();
  }
});

test('075 About: reading a recorded base starts no process, opens no outside connection and writes nothing', async t => {
  const f = aboutFixture();
  // Neither recorded source is ever contacted.
  f.write({ ...DEVELOPMENT_MANIFEST, source_repo: 'https://example.invalid/never-contacted.git' });
  f.writeRecord({ source_repo: 'https://example.invalid/never-contacted.git', base_release: 'v1.3.0' });
  const instance = await openAbout('about-base-effects', f.root);
  const before = snapshotFiles(f.temporary);
  const spawns = t.mock.method(childProcess.ChildProcess.prototype, 'spawn');
  const syncLaunches = ['spawnSync', 'execSync', 'execFileSync'].map(name => t.mock.method(childProcess, name));
  syncBuiltinESMExports();
  const connects = t.mock.method(net.Socket.prototype, 'connect');
  try {
    const texts = [];
    for (let entry = 0; entry < 3; entry += 1) texts.push((await readAboutRoute(instance)).text);
    assert.deepEqual(texts, Array.from({ length: 3 }, () => aboutBody('main', 'main', 'v1.3.0')));
    assert.equal(spawns.mock.callCount() + syncLaunches.reduce((sum, spy) => sum + spy.mock.callCount(), 0), 0,
      'About starts no command, Git lookup or process');
    const targets = connects.mock.calls.map(({ arguments: args }) => {
      const options = Array.isArray(args[0]) ? args[0][0] : args[0];
      return options && typeof options === 'object' ? `${options.host}:${options.port}` : `${args[1]}:${options}`;
    });
    assert.ok(targets.length > 0, "the socket spy observed this test's own requests");
    assert.deepEqual([...new Set(targets)], [new URL(instance.url).host], 'only the Canvas loopback server was contacted');
    assert.deepEqual(snapshotFiles(f.temporary), before, 'no record, manifest or other file is written');
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    await closeInstance('about-base-effects');
    f.cleanup();
  }
});

test('096 About: an optional packs_path keeps the recorded refs and base, and an invalid one leaves the installation unavailable', async t => {
  const f = aboutFixture();
  f.writeRecord(BASE_RECORD);
  const instance = await openAbout('about-packs-path', f.root);
  const reads = aboutFileReads(t, f);
  try {
    // The project's catalog folder is a supported field. It is never returned or read as a catalog.
    for (const packsPath of ['packs', 'resources/capabilities', './resources/capabilities/', 'resources\\capabilities']) {
      f.write({ ...DEVELOPMENT_MANIFEST, packs_path: packsPath });
      assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main', 'v1.3.0'), JSON.stringify(packsPath));
      f.write({ source_repo: ABOUT_REPOSITORY, source_ref: 'latest', installed_ref: 'v1.2.3', packs_path: packsPath });
      assert.equal((await readAboutRoute(instance)).text, aboutBody('v1.2.3', 'latest'), JSON.stringify(packsPath));
    }

    // An invalid value makes the whole manifest unusable, as it is for upgrade and
    // lint: no refs are shown, so no update is offered, and the base is not read.
    const recordReads = reads.record;
    for (const packsPath of ['', '  ', 7, null, true, [], { path: 'packs' }, '/srv/packs', 'C:\\packs', 'c:packs',
      'https://example.com/packs', 'git@example.com:owner/repo', 'packs/../../outside', '..', 'packs//nested', './']) {
      f.write({ ...DEVELOPMENT_MANIFEST, packs_path: packsPath });
      const { status, text } = await readAboutRoute(instance);
      assert.equal(status, 200, JSON.stringify(packsPath));
      assert.equal(text, ABOUT_NULLS, JSON.stringify(packsPath));
    }
    assert.equal(reads.record, recordReads, 'an unusable manifest never reads the base record');

    f.write({ ...DEVELOPMENT_MANIFEST, packs_path: 'packs' });
    assert.equal((await readAboutRoute(instance)).text, aboutBody('main', 'main', 'v1.3.0'), 'a corrected setting reads at once');
    assert.deepEqual(reads.other, [], 'About reads no catalog or other file');
  } finally {
    t.mock.restoreAll();
    await closeInstance('about-packs-path');
    f.cleanup();
  }
});

// ---------------------------------------------------------------------------
// 073 T003: the project agents and skills read inside the coalesced packs read.
// ---------------------------------------------------------------------------

const DIRECTORY_LINK = process.platform === 'win32' ? 'junction' : 'dir';

/** File symlinks need a privilege on some Windows hosts; junctions and directory links need none. */
const FILE_SYMLINKS = (() => {
  const probe = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-link-probe-'));
  try {
    fs.writeFileSync(path.join(probe, 'target'), 'x');
    fs.symlinkSync(path.join(probe, 'target'), path.join(probe, 'link'), 'file');
    return true;
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOSYS'].includes(error?.code)) return false;
    throw error;
  } finally { fs.rmSync(probe, { recursive: true, force: true }); }
})();
const NO_FILE_SYMLINKS = FILE_SYMLINKS ? false : 'file symlinks need a privilege on this host; the case runs where they are allowed';

const EMPTY_PROJECT = Object.freeze({ coverage: { state: 'empty', reason: null, message: null }, items: [] });
const LINKED_NOT_READ = 'Linked; not read';
/** The words an unavailable project description opens with; the specific reason follows. */
const DESCRIPTION_UNAVAILABLE = 'Description unavailable';
/** @param {string} reason @param {string} message */
const descriptionUnavailable = (reason, message) => ({ state: 'unavailable', reason, message: `${DESCRIPTION_UNAVAILABLE}: ${message}` });

/** The frontmatter shape the importers write: JSON-quoted scalars. @param {string} name @param {string} description */
const markdownFor = (name, description) =>
  `---\nname: ${JSON.stringify(name)}\ndescription: ${JSON.stringify(description)}\n---\n\n# ${name}\n`;

/** One block of frontmatter lines. @param {string[]} lines */
const frontmatterOf = lines => `---\n${lines.join('\n')}\n---\n\nBody.\n`;

/**
 * A pack workspace (empty profile, one catalog pack) whose `put` writes the
 * files the project read lists. Paths stay short for Windows.
 */
function projectFixture() {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  /** @param {string} relative @param {string | Buffer} [content] */
  const put = (relative, content = 'x\n') => {
    const target = path.join(fixture.root, ...relative.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
    return target;
  };
  return { ...fixture, put };
}

/** Everything a packs read says about packs: not its clock, not the project projection. @param {any} body */
const packAuthority = ({ readAt, project, ...authority }) => authority;

/** @param {{url: string}} instance @param {string} [route] the plain automatic read, or the explicit discovery */
async function readPacksRoute(instance, route = '/api/packs') {
  const response = await call(instance.url, { path: route });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.json();
}

/** @param {string} value */
const readField = value => ({ state: 'read', value });
/** @param {string[]} paths */
const completeFiles = paths => ({ state: 'complete', count: paths.length, paths, notRead: [], reason: null, message: null });

/**
 * One expected row. `location` follows the type: an agent's entrypoint file,
 * or a skill's folder.
 * @param {'agent' | 'skill'} type @param {string} name
 * @param {{ description: unknown, declaredName: unknown, files: unknown, documents: unknown }} parts
 */
function projectRow(type, name, { description, declaredName, files, documents }) {
  return { key: `project:${type}:${name}`, type, name,
    location: type === 'agent' ? `.github/agents/${name}.agent.md` : `.github/skills/${name}`,
    description, declaredName, files, documents };
}

/** The document a `markdownFor` entrypoint gives, listed by `label`. @param {string} label @param {string} name */
const markdownDocument = (label, name) => ({ path: label, text: `\n# ${name}\n` });
/** The document a `frontmatterOf` entrypoint gives, listed by `label`. @param {string} label */
const bodyDocument = label => ({ path: label, text: '\nBody.\n' });

/** A field's stable part: its text, or its reason. @param {any} value */
const summarize = value => (value.state === 'read' ? { value: value.value } : { reason: value.reason });

/**
 * Record every path the scan hands to the filesystem, through the same
 * default-export methods production calls. `realpathSync` keeps its `native`
 * companion so nothing else in the process loses it.
 * @param {import('node:test').TestContext} t
 */
function recordFsPaths(t) {
  /** @type {Record<string, string[]>} */
  const seen = { lstat: [], open: [], opendir: [], readdir: [], lstatSync: [], realpathSync: [] };
  for (const [owner, name] of /** @type {Array<[any, string]>} */ ([
    [fs.promises, 'lstat'], [fs.promises, 'open'], [fs.promises, 'opendir'], [fs.promises, 'readdir'],
    [fs, 'lstatSync'], [fs, 'realpathSync'],
  ])) {
    const original = owner[name];
    t.mock.method(owner, name, /** @this {any} */ function (file, ...rest) {
      seen[name].push(path.resolve(String(file)));
      return original.call(this, file, ...rest);
    });
    if (name === 'realpathSync') owner[name].native = original.native;
  }
  return seen;
}

test('T003 project rows list imported, hand-made and same-name artifacts in exact order beside untouched pack authority', async t => {
  const f = projectFixture();
  const instance = await openInstance('project-rows', () => {}, { complete: true }, { root: f.root });
  try {
    const baseline = await readPacksRoute(instance);
    assert.deepEqual(baseline.project, EMPTY_PROJECT);
    // A focused skill import, a focused agent import with its companion, and a
    // directory import of an agent and a same-named skill with nested files.
    f.put('.github/skills/dude-local-focused/SKILL.md', markdownFor('dude-local-focused', 'Focused skill import.'));
    f.put('.github/skills/dude-local-focused/LICENSE', 'MIT\n');
    f.put('.github/agents/dude-local-helper.agent.md', markdownFor('Helper', 'Focused agent import.'));
    f.put('.github/agents/dude-local-helper.support/NOTICE');
    f.put('.github/agents/dude-local-suite.agent.md', markdownFor('Suite agent', 'Directory import agent.'));
    f.put('.github/agents/dude-local-suite.support/NOTICE');
    f.put('.github/agents/dude-local-suite.support/notes/guide.md');
    f.put('.github/skills/dude-local-suite/SKILL.md', markdownFor('declared-elsewhere', 'Directory import skill.'));
    f.put('.github/skills/dude-local-suite/LICENSE');
    f.put('.github/skills/dude-local-suite/refs/deep/file.md');
    // Hand-made: plain unquoted scalars, and an agent that declares no name.
    f.put('.github/skills/dude-local-hand/SKILL.md', frontmatterOf(['name: hand made', 'description: Hand made, unquoted text']));
    f.put('.github/agents/dude-local-note.agent.md', frontmatterOf(['description: Plain note']));
    // Lookalikes that are pack-owned, core, project-tier, wrongly spelled, or the wrong kind.
    const excluded = ['.github/agents/dude-pack-alpha-worker.agent.md', '.github/agents/dude-core.agent.md',
      '.github/agents/other.agent.md', '.github/agents/dude-localx.agent.md', '.github/agents/Dude-Local-Case.agent.md',
      '.github/agents/dude-local-orphan.support/NOTICE', '.github/agents/dude-local-plain.md',
      '.github/skills/dude-pack-alpha-helper/SKILL.md', '.github/skills/dude-foo/SKILL.md',
      '.github/skills/project/SKILL.md', '.github/skills/dude-localx/SKILL.md'];
    for (const file of excluded) f.put(file);
    f.put('.github/skills/dude-local-file');
    fs.mkdirSync(path.join(f.root, '.github/agents/dude-local-dir.agent.md'));
    const before = snapshotFiles(f.root);

    const seen = recordFsPaths(t);
    const after = await readPacksRoute(instance);
    t.mock.restoreAll();
    const row = (type, name, parts) => projectRow(/** @type {any} */ (type), name, parts);
    assert.deepEqual(after.project, {
      coverage: { state: 'current', reason: null, message: null },
      items: [
        row('skill', 'dude-local-focused', { description: readField('Focused skill import.'),
          declaredName: readField('dude-local-focused'),
          files: completeFiles(['.github/skills/dude-local-focused/LICENSE', '.github/skills/dude-local-focused/SKILL.md']),
          documents: [markdownDocument('SKILL.md', 'dude-local-focused')] }),
        row('skill', 'dude-local-hand', { description: readField('Hand made, unquoted text'), declaredName: readField('hand made'),
          files: completeFiles(['.github/skills/dude-local-hand/SKILL.md']), documents: [bodyDocument('SKILL.md')] }),
        row('agent', 'dude-local-helper', { description: readField('Focused agent import.'), declaredName: readField('Helper'),
          files: completeFiles(['.github/agents/dude-local-helper.agent.md', '.github/agents/dude-local-helper.support/NOTICE']),
          documents: [markdownDocument('dude-local-helper.agent.md', 'Helper')] }),
        row('agent', 'dude-local-note', { description: readField('Plain note'),
          declaredName: { state: 'unavailable', reason: 'missing', message: 'The frontmatter does not declare a name.' },
          files: completeFiles(['.github/agents/dude-local-note.agent.md']), documents: [bodyDocument('dude-local-note.agent.md')] }),
        row('agent', 'dude-local-suite', { description: readField('Directory import agent.'), declaredName: readField('Suite agent'),
          files: completeFiles(['.github/agents/dude-local-suite.agent.md', '.github/agents/dude-local-suite.support/NOTICE',
            '.github/agents/dude-local-suite.support/notes/guide.md']),
          documents: [markdownDocument('dude-local-suite.agent.md', 'Suite agent')] }),
        row('skill', 'dude-local-suite', { description: readField('Directory import skill.'), declaredName: readField('declared-elsewhere'),
          files: completeFiles(['.github/skills/dude-local-suite/LICENSE', '.github/skills/dude-local-suite/SKILL.md',
            '.github/skills/dude-local-suite/refs/deep/file.md']), documents: [markdownDocument('SKILL.md', 'declared-elsewhere')] }),
      ],
    }, 'the exact rows, keys, path-identity names, order (name, then agent before skill) and files');
    assert.deepEqual(packAuthority(after), packAuthority(baseline),
      'project artifacts change no pack membership, Available row, revision or coverage');
    assert.deepEqual(snapshotFiles(f.root), before, 'a project read writes nothing');

    // A pack-owned, core or project-tier entry is never inspected, and an orphan
    // companion folder is not an agent. Only local-named entries are examined.
    const skipped = new Set(['dude-pack-alpha-worker.agent.md', 'dude-core.agent.md', 'other.agent.md', 'dude-localx.agent.md',
      'dude-localx', 'Dude-Local-Case.agent.md', 'dude-local-orphan.support', 'dude-local-plain.md', 'dude-pack-alpha-helper',
      'dude-foo', 'project']);
    const github = `${path.sep}.github${path.sep}`;
    const inspected = Object.values(seen).flat().filter(file => file.includes(github));
    assert.ok(inspected.some(file => file.endsWith(`${path.sep}dude-local-suite`)), 'the spy observed the scan itself');
    for (const file of inspected) {
      assert.deepEqual(file.split(path.sep).filter(segment => skipped.has(segment)), [], `${file} is not a local entry`);
    }
  } finally {
    t.mock.restoreAll();
    await closeInstance('project-rows');
    f.cleanup();
  }
});

test('T003 a missing folder, an empty folder and no matching entry are a known-empty project read', async () => {
  const f = projectFixture();
  const instance = await openInstance('project-empty', () => {}, { complete: true }, { root: f.root });
  try {
    assert.deepEqual((await readPacksRoute(instance, DISCOVER)).project, EMPTY_PROJECT, 'no .github folder at all');
    fs.mkdirSync(path.join(f.root, '.github/agents'), { recursive: true });
    assert.deepEqual((await readPacksRoute(instance, DISCOVER)).project, EMPTY_PROJECT, 'an empty agents folder and no skills folder');
    fs.mkdirSync(path.join(f.root, '.github/skills'));
    assert.deepEqual((await readPacksRoute(instance, DISCOVER)).project, EMPTY_PROJECT, 'both folders empty');
    for (const file of ['.github/agents/dude-pack-alpha-worker.agent.md', '.github/agents/dude.agent.md',
      '.github/skills/dude-pack-alpha-helper/SKILL.md', '.github/skills/dude-compose/SKILL.md', '.github/skills/project/SKILL.md']) {
      f.put(file);
    }
    const body = await readPacksRoute(instance, DISCOVER);
    assert.deepEqual(body.project, EMPTY_PROJECT, 'pack-owned, core and project-tier entries are not project rows');
    assert.equal(body.coverage.installed.state, 'empty');
    assert.equal(body.coverage.catalog.state, 'current');
    f.put('.github/agents/dude-local-only.agent.md', markdownFor('Only', 'The only one.'));
    fs.rmSync(path.join(f.root, '.github/skills'), { recursive: true });
    const single = (await readPacksRoute(instance, DISCOVER)).project;
    assert.equal(single.coverage.state, 'current', 'a missing skills folder does not make the read unavailable');
    assert.deepEqual(single.items.map(item => item.key), ['project:agent:dude-local-only']);
  } finally {
    await closeInstance('project-empty');
    f.cleanup();
  }
});

test('T003 each unusable description or declared name is Description unavailable with its own specific reason', async () => {
  const f = projectFixture();
  const instance = await openInstance('project-reasons', () => {}, { complete: true }, { root: f.root });
  /** Each case differs from a usable file by one defect. [label, bytes, description, declaredName] */
  const cases = /** @type {Array<[string, string | Buffer, object, object]>} */ ([
    ['ok', frontmatterOf(['name: "n-ok"', 'description: "Fine text"']), { value: 'Fine text' }, { value: 'n-ok' }],
    ['unquoted', frontmatterOf(['name: plain name', 'description: Plain unquoted text']), { value: 'Plain unquoted text' }, { value: 'plain name' }],
    ['single-quoted', frontmatterOf(["name: 'q'", "description: 'Single quoted'"]), { value: 'Single quoted' }, { value: 'q' }],
    ['crlf', '---\r\nname: x\r\ndescription: crlf text\r\n---\r\nBody', { value: 'crlf text' }, { value: 'x' }],
    ['other-list', frontmatterOf(['name: x', 'description: d', 'tools:', '  - read', '  - search']), { value: 'd' }, { value: 'x' }],
    ['declared-differs', frontmatterOf(['name: "totally-different"', 'description: d']), { value: 'd' }, { value: 'totally-different' }],
    ['bom', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(frontmatterOf(['name: x', 'description: d']))]),
      { reason: 'bom' }, { reason: 'bom' }],
    ['utf8', Buffer.concat([Buffer.from('---\nname: x\ndescription: "'), Buffer.from([0xc3, 0x28]), Buffer.from('"\n---\n')]),
      { reason: 'invalid_utf8' }, { reason: 'invalid_utf8' }],
    ['no-frontmatter', '# Just a heading\n', { reason: 'frontmatter_missing' }, { reason: 'frontmatter_missing' }],
    ['empty-file', '', { reason: 'frontmatter_missing' }, { reason: 'frontmatter_missing' }],
    ['blank-first', '\n---\nname: x\ndescription: d\n---\n', { reason: 'frontmatter_missing' }, { reason: 'frontmatter_missing' }],
    ['unclosed', '---\nname: x\ndescription: d\n', { reason: 'closing_delimiter_missing' }, { reason: 'closing_delimiter_missing' }],
    ['spaced-close', '---\nname: x\ndescription: d\n--- \nBody\n', { reason: 'closing_delimiter_missing' }, { reason: 'closing_delimiter_missing' }],
    ['duplicate', frontmatterOf(['name: x', 'description: a', 'description: b']), { reason: 'duplicate_key' }, { reason: 'duplicate_key' }],
    ['duplicate-other', frontmatterOf(['name: x', 'description: a', 'tools: a', 'tools: b']), { reason: 'duplicate_key' }, { reason: 'duplicate_key' }],
    ['unmatched-quote', frontmatterOf(['name: x', 'description: He said "hi"']), { reason: 'malformed_quote' }, { reason: 'malformed_quote' }],
    ['folded', frontmatterOf(['name: x', 'description: >-', '  folded', '  text']), { reason: 'block_scalar' }, { value: 'x' }],
    ['literal', frontmatterOf(['name: x', 'description: |', '  literal']), { reason: 'block_scalar' }, { value: 'x' }],
    ['continued', frontmatterOf(['name: x', 'description: first', '  second']), { reason: 'multiline' }, { value: 'x' }],
    ['nested', frontmatterOf(['name: x', 'description:', '  nested']), { reason: 'multiline' }, { value: 'x' }],
    ['blank-continued', frontmatterOf(['name: x', 'description: first', '', '  second']), { reason: 'multiline' }, { value: 'x' }],
    ['empty-value', frontmatterOf(['name: x', 'description:']), { reason: 'empty' }, { value: 'x' }],
    ['empty-quoted', frontmatterOf(['name: x', 'description: ""']), { reason: 'empty' }, { value: 'x' }],
    ['spaces-quoted', frontmatterOf(['name: x', 'description: "   "']), { reason: 'empty' }, { value: 'x' }],
    ['null', frontmatterOf(['name: x', 'description: null']), { reason: 'empty' }, { value: 'x' }],
    ['tilde', frontmatterOf(['name: x', 'description: ~']), { reason: 'empty' }, { value: 'x' }],
    ['flow', frontmatterOf(['name: x', 'description: [a, b]']), { reason: 'not_plain_text' }, { value: 'x' }],
    ['alias', frontmatterOf(['name: x', 'description: *alias']), { reason: 'not_plain_text' }, { value: 'x' }],
    ['no-description', frontmatterOf(['name: x']), { reason: 'missing' }, { value: 'x' }],
    ['no-name', frontmatterOf(['description: d']), { value: 'd' }, { reason: 'missing' }],
    ['name-block', frontmatterOf(['name: |', '  x', 'description: d']), { value: 'd' }, { reason: 'block_scalar' }],
    ['name-multiline', frontmatterOf(['name: first', '  second', 'description: d']), { value: 'd' }, { reason: 'multiline' }],
    ['name-empty', frontmatterOf(['name: ""', 'description: d']), { value: 'd' }, { reason: 'empty' }],
  ]);
  try {
    for (const [label, bytes] of cases) f.put(`.github/skills/dude-local-r-${label}/SKILL.md`, bytes);
    // An agent entrypoint is judged by the same rules as a skill's.
    f.put('.github/agents/dude-local-r-agent-ok.agent.md', markdownFor('Agent', 'Agent text.'));
    f.put('.github/agents/dude-local-r-agent-folded.agent.md', frontmatterOf(['name: Agent', 'description: >', '  folded']));
    // The entrypoint itself may be absent or not a file; the folder is still a skill.
    f.put('.github/skills/dude-local-r-no-entrypoint/LICENSE');
    fs.mkdirSync(path.join(f.root, '.github/skills/dude-local-r-entrypoint-dir/SKILL.md'), { recursive: true });
    const { project } = await readPacksRoute(instance);
    assert.equal(project.coverage.state, 'current');
    const byName = new Map(project.items.map(/** @param {any} item */ item => [item.name, item]));
    assert.equal(byName.size, cases.length + 4);
    for (const [label, , description, declaredName] of cases) {
      const item = byName.get(`dude-local-r-${label}`);
      assert.deepEqual({ description: summarize(item.description), declaredName: summarize(item.declaredName) },
        { description, declaredName }, label);
      assert.equal(item.name, `dude-local-r-${label}`, 'the name stays the path identity');
    }
    assert.deepEqual(summarize(byName.get('dude-local-r-agent-ok').description), { value: 'Agent text.' });
    assert.deepEqual(summarize(byName.get('dude-local-r-agent-folded').description), { reason: 'block_scalar' });
    for (const [name, reason, message] of [
      ['dude-local-r-no-entrypoint', 'entrypoint_missing', 'SKILL.md is missing.'],
      ['dude-local-r-entrypoint-dir', 'entrypoint_not_file', 'SKILL.md is not a regular file.'],
    ]) {
      const item = byName.get(name);
      assert.deepEqual(item.description, descriptionUnavailable(reason, message));
      assert.deepEqual(item.declaredName, { state: 'unavailable', reason, message });
    }
    assert.deepEqual(byName.get('dude-local-r-no-entrypoint').files.paths, ['.github/skills/dude-local-r-no-entrypoint/LICENSE'],
      'a skill folder without an entrypoint still lists its files');
    // Exact words for the reasons a user will read; none is the generic "No description".
    assert.deepEqual(byName.get('dude-local-r-folded').description,
      descriptionUnavailable('block_scalar', 'The description is a block value, which is not read.'));
    assert.deepEqual(byName.get('dude-local-r-bom').declaredName, { state: 'unavailable', reason: 'bom',
      message: 'The file starts with a byte order mark, so its frontmatter was not read.' });
    for (const item of project.items) {
      for (const value of [item.description, item.declaredName]) {
        if (value.state === 'read') continue;
        assert.equal(Object.hasOwn(value, 'value'), false, 'an unavailable field carries no text');
        assert.match(value.message, /\S/);
        assert.doesNotMatch(value.message, /no description/i);
      }
      assert.notDeepEqual(item.declaredName, { state: 'read', value: item.name }, 'a path identity is never the declared name');
    }
    assert.doesNotMatch(JSON.stringify(project), /No description/i);

    // Every unavailable description says "Description unavailable" and then its own specific reason,
    // whichever defect made it so. An unknown reason would fail here rather than go unchecked.
    const specific = /** @type {Record<string, string>} */ ({
      bom: 'The file starts with a byte order mark, so its frontmatter was not read.',
      invalid_utf8: 'The start of the file is not valid UTF-8, so its frontmatter was not read.',
      frontmatter_missing: 'The file has no frontmatter block at its start.',
      closing_delimiter_missing: 'The frontmatter block is not closed.',
      duplicate_key: 'The frontmatter repeats a key.',
      malformed_quote: 'The frontmatter has a malformed quoted value.',
      block_scalar: 'The description is a block value, which is not read.',
      multiline: 'The description spans several lines, which is not read.',
      not_plain_text: 'The description is not a plain text value.',
      empty: 'The frontmatter description is empty.',
      missing: 'The frontmatter does not declare a description.',
      entrypoint_missing: 'SKILL.md is missing.',
      entrypoint_not_file: 'SKILL.md is not a regular file.',
    });
    const reasons = new Set();
    for (const item of project.items) {
      if (item.description.state === 'read') continue;
      assert.ok(Object.hasOwn(specific, item.description.reason), `${item.name}: ${item.description.reason} is a known reason`);
      assert.equal(item.description.message, `${DESCRIPTION_UNAVAILABLE}: ${specific[item.description.reason]}`, item.name);
      assert.ok(item.description.message.startsWith('Description unavailable: '));
      assert.doesNotMatch(item.description.message, /no description/i);
      reasons.add(item.description.reason);
    }
    assert.deepEqual([...reasons].sort(), Object.keys(specific).sort(), 'every reason the fixture can produce was seen and checked');
    // An unavailable declared name is its reason alone: no text, and nothing of the artifact's path identity.
    let unnamed = 0;
    for (const item of project.items) {
      if (item.declaredName.state === 'read') continue;
      unnamed += 1;
      assert.deepEqual(Object.keys(item.declaredName).sort(), ['message', 'reason', 'state']);
      const text = JSON.stringify(item.declaredName);
      for (const identity of [item.name, item.key, item.location]) {
        assert.equal(text.includes(identity), false, `${item.name}: an unavailable declared name never echoes ${identity}`);
      }
    }
    assert.ok(unnamed >= 15, 'many unavailable declared names were checked');
  } finally {
    await closeInstance('project-reasons');
    f.cleanup();
  }
});

test('T003 an entrypoint is judged from its first 8 KiB, and read whole only when it is at most 64 KiB', async t => {
  const f = projectFixture();
  const instance = await openInstance('project-prefix', () => {}, { complete: true }, { root: f.root });
  const prefix = 8192; // the plan's 8 KiB, pinned here as a literal
  const documentBytes = 65536; // 080's 64 KiB document bound, pinned here as a literal
  const head = '---\nname: x\ndescription: "early"\n';
  // A closing delimiter after the prefix: the description line is early, but the block is not closed in time.
  const late = `${head}pad: ${'a'.repeat(prefix + 904)}\n---\nBody\n`;
  // The prefix ends exactly on `---`, which is the start of `---tail`, not a closing delimiter.
  const split = `${head}pad: ${'a'.repeat(prefix - Buffer.byteLength(head) - 'pad: '.length - 1 - 3)}\n---tail beyond the prefix\n---\n`;
  assert.equal(Buffer.from(split).subarray(prefix - 3, prefix).toString(), '---');
  assert.equal(Buffer.from(split).subarray(prefix, prefix + 1).toString(), 't');
  // A three-byte character straddles byte 8192, but the frontmatter closed well before it.
  const closed = '---\nname: x\ndescription: "caf\u00e9 ok"\n---\n';
  const straddle = closed + 'x'.repeat(prefix - Buffer.byteLength(closed) - 1) + '\u20ac'.repeat(10);
  assert.equal(Buffer.from(straddle)[prefix - 1], 0xe2);
  // Exactly 8 KiB with no trailing newline after the closing delimiter, then far larger files.
  const exactHead = '---\nname: x\ndescription: "exact"\n---';
  const exact = `${exactHead}\n${'e'.repeat(prefix - Buffer.byteLength(exactHead) - 1)}`;
  assert.equal(Buffer.byteLength(exact), prefix);
  const big = `${closed}${'b'.repeat(6 * 1024 * 1024)}`;
  // Invalid UTF-8 after the prefix is never read.
  const lateBad = Buffer.concat([Buffer.from(closed), Buffer.alloc(prefix, 0x61), Buffer.from([0xff, 0xfe])]);
  const files = { late, split, straddle, exact, big, 'late-bad': lateBad };
  try {
    for (const [label, bytes] of Object.entries(files)) f.put(`.github/skills/dude-local-p-${label}/SKILL.md`, bytes);
    f.put('.github/agents/dude-local-p-agent-late.agent.md', late);
    f.put('.github/agents/dude-local-p-agent-big.agent.md', big);

    // Observe every read of an entrypoint through the one FileHandle read it may use.
    const probe = await fs.promises.open(fileURLToPath(import.meta.url));
    const handle = Object.getPrototypeOf(probe);
    await probe.close();
    const owners = new Map();
    const open = fs.promises.open;
    t.mock.method(fs.promises, 'open', /** @this {any} */ async function (file, ...rest) {
      const opened = await open.call(this, file, ...rest);
      owners.set(opened, path.basename(path.dirname(String(file))) + '/' + path.basename(String(file)));
      return opened;
    });
    /** @type {Array<{file: string, length: number, position: unknown, bytesRead: number}>} */
    const reads = [];
    const read = handle.read;
    t.mock.method(handle, 'read', /** @this {any} */ async function (buffer, offset, length, position) {
      const result = await read.call(this, buffer, offset, length, position);
      reads.push({ file: owners.get(this), length, position, bytesRead: result.bytesRead });
      return result;
    });
    const wholeFileHandleReaders = ['readFile', 'createReadStream', 'readLines']
      .map(name => /** @type {[string, any]} */ ([name, t.mock.method(handle, name)]));
    const wholeFilePathReaders = [[fs.promises, 'readFile'], [fs, 'readFileSync'], [fs, 'readFile'], [fs, 'createReadStream']]
      .map(([owner, name]) => /** @type {[string, any]} */ ([name, t.mock.method(/** @type {any} */ (owner), /** @type {string} */ (name))]));

    const { project } = await readPacksRoute(instance);
    t.mock.restoreAll();
    const byName = new Map(project.items.map(/** @param {any} item */ item => [item.name, item]));
    assert.deepEqual(summarize(byName.get('dude-local-p-late').description), { reason: 'closing_delimiter_late' });
    assert.equal(byName.get('dude-local-p-late').description.message,
      'Description unavailable: The closing frontmatter delimiter is not within the first 8 KiB.');
    assert.equal(byName.get('dude-local-p-late').declaredName.message, 'The closing frontmatter delimiter is not within the first 8 KiB.');
    assert.deepEqual(summarize(byName.get('dude-local-p-late').declaredName), { reason: 'closing_delimiter_late' },
      'a late closing delimiter makes the whole metadata unavailable, never a silently cut description');
    assert.deepEqual(summarize(byName.get('dude-local-p-split').description), { reason: 'closing_delimiter_late' },
      'a line the prefix cuts short is not a delimiter');
    assert.deepEqual(summarize(byName.get('dude-local-p-straddle').description), { value: 'caf\u00e9 ok' });
    assert.deepEqual(summarize(byName.get('dude-local-p-exact').description), { value: 'exact' });
    assert.deepEqual(summarize(byName.get('dude-local-p-big').description), { value: 'caf\u00e9 ok' });
    assert.deepEqual(summarize(byName.get('dude-local-p-late-bad').description), { value: 'caf\u00e9 ok' },
      'bytes after the prefix are never decoded');
    assert.deepEqual(summarize(byName.get('dude-local-p-agent-late').description), { reason: 'closing_delimiter_late' });
    assert.deepEqual(summarize(byName.get('dude-local-p-agent-big').description), { value: 'caf\u00e9 ok' });

    const entrypoints = reads.filter(entry => /SKILL\.md$|\.agent\.md$/.test(entry.file ?? ''));
    assert.ok(entrypoints.length >= Object.keys(files).length + 2, 'the spy observed the entrypoint reads');
    for (const entry of entrypoints) {
      assert.ok(entry.length <= documentBytes, `${entry.file} requested ${entry.length} bytes at once`);
      assert.ok(Number(entry.position) < documentBytes, `${entry.file} read at position ${entry.position}`);
    }
    const readFor = (/** @type {string} */ file) => entrypoints.filter(entry => entry.file === file)
      .reduce((sum, entry) => sum + entry.bytesRead, 0);
    assert.equal(readFor('dude-local-p-big/SKILL.md'), prefix, 'a file over 64 KiB is read for exactly its first 8 KiB');
    assert.equal(readFor('agents/dude-local-p-agent-big.agent.md'), prefix, 'an agent over 64 KiB is read for exactly its first 8 KiB');
    for (const label of ['late', 'split', 'straddle', 'late-bad', 'exact']) {
      assert.equal(readFor(`dude-local-p-${label}/SKILL.md`), Buffer.byteLength(files[label]), `${label}, at most 64 KiB, is read once, whole`);
    }
    assert.equal(readFor('agents/dude-local-p-agent-late.agent.md'), Buffer.byteLength(late));
    assert.equal(wholeFileHandleReaders.reduce((sum, [, spy]) => sum + spy.mock.calls.filter(call => owners.has(call.this)).length, 0), 0,
      'no whole-file read through an opened project file');
    assert.equal(wholeFilePathReaders.reduce((sum, [, spy]) => sum + spy.mock.calls
      .filter(call => /[\\/]\.github[\\/]/.test(String(call.arguments[0]))).length, 0), 0, 'no whole-file read of any project file');
    assert.ok(wholeFilePathReaders[1][1].mock.callCount() > 0, 'sensitivity: the readFileSync spy observes this read\'s own reads');
  } finally {
    t.mock.restoreAll();
    await closeInstance('project-prefix');
    f.cleanup();
  }
});

/**
 * One case over a fresh project workspace and its own Canvas.
 * @param {string} id
 * @param {(f: ReturnType<typeof projectFixture>, instance: Awaited<ReturnType<typeof openInstance>>) => Promise<void>} run
 */
async function withProject(id, run) {
  const f = projectFixture();
  const instance = await openInstance(id, () => {}, { complete: true }, { root: f.root });
  try { await run(f, instance); }
  finally {
    await closeInstance(id);
    f.cleanup();
  }
}

/** @param {string} reason @param {string} message */
const withheld = (reason, message) => ({ state: 'withheld', count: null, paths: null, notRead: [], reason, message });
const NOT_COMPLETE = 'Linked or unreadable paths were not read, so this list is not complete.';

test('T003 a linked artifact root is an identity-only row and descendant links keep their reason, never followed or read', async t => {
  await t.test('directory links: a linked skill root, a linked folder inside a skill, a linked companion folder', async t => {
    await withProject('project-links', async (f, instance) => {
      const outside = path.join(f.temporary, 'outside');
      fs.mkdirSync(path.join(outside, 'nested'), { recursive: true });
      fs.writeFileSync(path.join(outside, 'SKILL.md'), markdownFor('outside', 'Outside description that must never appear.'));
      fs.writeFileSync(path.join(outside, 'secret.txt'), 'outside secret\n');
      fs.writeFileSync(path.join(outside, 'nested', 'deep.md'), 'deep\n');
      fs.mkdirSync(path.join(f.root, '.github/skills'), { recursive: true });
      const linkedRoot = path.join(f.root, '.github/skills/dude-local-linked-root');
      fs.symlinkSync(outside, linkedRoot, DIRECTORY_LINK);
      f.put('.github/skills/dude-local-real/SKILL.md', markdownFor('real', 'A real skill.'));
      f.put('.github/skills/dude-local-real/LICENSE');
      const innerLink = path.join(f.root, '.github/skills/dude-local-real/refs');
      fs.symlinkSync(outside, innerLink, DIRECTORY_LINK);
      f.put('.github/agents/dude-local-compan.agent.md', markdownFor('Compan', 'The companion folder is linked.'));
      const supportLink = path.join(f.root, '.github/agents/dude-local-compan.support');
      fs.symlinkSync(outside, supportLink, DIRECTORY_LINK);
      const outsideBefore = snapshotFiles(outside);

      const seen = recordFsPaths(t);
      const { project, ...packs } = await readPacksRoute(instance);
      t.mock.restoreAll();
      assert.equal(packs.coverage.installed.state, 'empty');
      assert.deepEqual(project, {
        coverage: { state: 'current', reason: null, message: null },
        items: [
          projectRow('agent', 'dude-local-compan', { description: readField('The companion folder is linked.'),
            declaredName: readField('Compan'),
            files: { state: 'partial', count: 1, paths: ['.github/agents/dude-local-compan.agent.md'],
              notRead: [{ path: '.github/agents/dude-local-compan.support', reason: 'linked', message: LINKED_NOT_READ }],
              reason: 'descendants_not_read', message: NOT_COMPLETE },
            documents: [markdownDocument('dude-local-compan.agent.md', 'Compan')] }),
          projectRow('skill', 'dude-local-linked-root', {
            description: descriptionUnavailable('linked', LINKED_NOT_READ),
            declaredName: { state: 'unavailable', reason: 'linked', message: LINKED_NOT_READ },
            files: withheld('linked', LINKED_NOT_READ), documents: null }),
          projectRow('skill', 'dude-local-real', { description: readField('A real skill.'), declaredName: readField('real'),
            files: { state: 'partial', count: 2,
              paths: ['.github/skills/dude-local-real/LICENSE', '.github/skills/dude-local-real/SKILL.md'],
              notRead: [{ path: '.github/skills/dude-local-real/refs', reason: 'linked', message: LINKED_NOT_READ }],
              reason: 'descendants_not_read', message: NOT_COMPLETE },
            documents: [markdownDocument('SKILL.md', 'real')] }),
        ],
      });
      // A link is judged by lstat only: never opened, listed, resolved, or looked beneath.
      for (const link of [linkedRoot, innerLink, supportLink]) {
        for (const api of ['open', 'opendir', 'readdir', 'lstatSync', 'realpathSync']) {
          assert.deepEqual(seen[api].filter(file => file === link), [], `${api} never touches the link ${path.basename(link)}`);
        }
        assert.ok(seen.lstat.includes(link), `${path.basename(link)} was judged by lstat`);
      }
      const beneath = Object.values(seen).flat().filter(file => [outside, linkedRoot, innerLink, supportLink]
        .some(prefix => file === outside || file.startsWith(`${prefix}${path.sep}`)));
      assert.deepEqual(beneath, [], 'nothing beneath a link, or at its target, is examined');
      assert.deepEqual(snapshotFiles(outside), outsideBefore);
    });
  });

  await t.test('file links: a linked agent entrypoint, a linked SKILL.md, and a linked file and README inside a skill or catalog pack', { skip: NO_FILE_SYMLINKS }, async t => {
    await withProject('project-file-links', async (f, instance) => {
      const outside = path.join(f.temporary, 'outside');
      fs.mkdirSync(outside);
      fs.writeFileSync(path.join(outside, 'entry.md'), markdownFor('outside', 'Outside description that must never appear.'));
      fs.writeFileSync(path.join(outside, 'secret.txt'), 'outside secret\n');
      fs.mkdirSync(path.join(f.root, '.github/agents'), { recursive: true });
      const agentLink = path.join(f.root, '.github/agents/dude-local-link-agent.agent.md');
      fs.symlinkSync(path.join(outside, 'entry.md'), agentLink, 'file');
      f.put('.github/skills/dude-local-link-entry/LICENSE');
      const entryLink = path.join(f.root, '.github/skills/dude-local-link-entry/SKILL.md');
      fs.symlinkSync(path.join(outside, 'entry.md'), entryLink, 'file');
      f.put('.github/skills/dude-local-link-file/SKILL.md', markdownFor('link-file', 'Has a linked file.'));
      const fileLink = path.join(f.root, '.github/skills/dude-local-link-file/secret.txt');
      fs.symlinkSync(path.join(outside, 'secret.txt'), fileLink, 'file');
      const readmeLink = path.join(f.root, '.github/skills/dude-local-link-file/README.md');
      fs.symlinkSync(path.join(outside, 'secret.txt'), readmeLink, 'file');
      fs.mkdirSync(path.join(f.library, 'alpha/skills/dude-pack-alpha-helper'), { recursive: true });
      fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(f.library, 'alpha/skills/dude-pack-alpha-helper/README.md'), 'file');

      const seen = recordFsPaths(t);
      const { project } = await readPacksRoute(instance);
      t.mock.restoreAll();
      assert.deepEqual(project.items, [
        projectRow('agent', 'dude-local-link-agent', {
          description: descriptionUnavailable('linked', LINKED_NOT_READ),
          declaredName: { state: 'unavailable', reason: 'linked', message: LINKED_NOT_READ },
          files: withheld('linked', LINKED_NOT_READ), documents: null }),
        projectRow('skill', 'dude-local-link-entry', {
          description: descriptionUnavailable('linked', LINKED_NOT_READ),
          declaredName: { state: 'unavailable', reason: 'linked', message: LINKED_NOT_READ },
          files: { state: 'partial', count: 1, paths: ['.github/skills/dude-local-link-entry/LICENSE'],
            notRead: [{ path: '.github/skills/dude-local-link-entry/SKILL.md', reason: 'linked', message: LINKED_NOT_READ }],
            reason: 'descendants_not_read', message: NOT_COMPLETE }, documents: null }),
        projectRow('skill', 'dude-local-link-file', { description: readField('Has a linked file.'), declaredName: readField('link-file'),
          files: { state: 'partial', count: 1, paths: ['.github/skills/dude-local-link-file/SKILL.md'],
            notRead: [{ path: '.github/skills/dude-local-link-file/README.md', reason: 'linked', message: LINKED_NOT_READ },
              { path: '.github/skills/dude-local-link-file/secret.txt', reason: 'linked', message: LINKED_NOT_READ }],
            reason: 'descendants_not_read', message: NOT_COMPLETE },
          documents: [markdownDocument('SKILL.md', 'link-file')] }),
      ]);
      for (const link of [agentLink, entryLink, fileLink, readmeLink]) {
        assert.deepEqual(seen.open.filter(file => file === link), [], `${path.basename(link)} is never opened`);
      }
      assert.deepEqual(Object.values(seen).flat().filter(file => file.startsWith(outside)), [], 'no link target is examined');
      // The catalog reader follows no link to a member README either.
      const discovered = await readPacksRoute(instance, DISCOVER);
      assert.deepEqual(discovered.items.find(/** @param {any} item */ item => item.name === 'alpha').documents, [fixturePackDocument('alpha')]);
      assert.equal(JSON.stringify(discovered).includes('outside secret'), false, 'no linked text is read anywhere');
    });
  });
});

test('T003 an unsafe or linked collection path fails the project read closed and leaves the packs readable', async t => {
  const cases = /** @type {Array<[string, (f: ReturnType<typeof projectFixture>, outside: string) => void, string]>} */ ([
    ['a linked agents folder', (f, outside) => {
      fs.mkdirSync(path.join(f.root, '.github'));
      fs.symlinkSync(outside, path.join(f.root, '.github/agents'), DIRECTORY_LINK);
    }, '.github/agents is linked, not a folder, or outside the workspace, so project agents and skills were not read.'],
    ['a linked skills folder', (f, outside) => {
      f.put('.github/agents/dude-local-fine.agent.md', markdownFor('Fine', 'Fine agent.'));
      fs.symlinkSync(outside, path.join(f.root, '.github/skills'), DIRECTORY_LINK);
    }, '.github/skills is linked, not a folder, or outside the workspace, so project agents and skills were not read.'],
    ['a linked .github folder', (f, outside) => {
      fs.symlinkSync(outside, path.join(f.root, '.github'), DIRECTORY_LINK);
    }, '.github/agents is linked, not a folder, or outside the workspace, so project agents and skills were not read.'],
    ['an agents path that is a file', f => { f.put('.github/agents', 'not a folder\n'); },
      '.github/agents is not a folder, so project agents and skills were not read.'],
    ['a skills path that is a file', f => { f.put('.github/skills', 'not a folder\n'); },
      '.github/skills is not a folder, so project agents and skills were not read.'],
  ]);
  for (const [label, arrange, message] of cases) await t.test(label, async () => {
    await withProject('project-unsafe', async (f, instance) => {
      const outside = path.join(f.temporary, 'outside');
      fs.mkdirSync(path.join(outside, 'agents'), { recursive: true });
      fs.mkdirSync(path.join(outside, 'skills/dude-local-elsewhere'), { recursive: true });
      fs.writeFileSync(path.join(outside, 'agents/dude-local-elsewhere.agent.md'), markdownFor('Elsewhere', 'Never listed.'));
      fs.writeFileSync(path.join(outside, 'skills/dude-local-elsewhere/SKILL.md'), markdownFor('elsewhere', 'Never listed.'));
      const baseline = await readPacksRoute(instance, DISCOVER);
      assert.deepEqual(baseline.project, EMPTY_PROJECT);
      arrange(f, label.includes('.github folder') ? outside : path.join(outside, label.includes('agents') ? 'agents' : 'skills'));
      const outsideBefore = snapshotFiles(outside);
      const body = await readPacksRoute(instance, DISCOVER);
      assert.deepEqual(body.project, { coverage: { state: 'unavailable', reason: 'project_unsafe_path', message }, items: null });
      assert.deepEqual(packAuthority(body), packAuthority(baseline), 'readable installed packs and the catalog are intact');
      assert.equal(body.coverage.installed.state, 'empty');
      assert.equal(body.coverage.catalog.state, 'current');
      assert.deepEqual(snapshotFiles(outside), outsideBefore);
    });
  });
});

/** @param {string} root @param {string} relative @param {number} count */
function putMany(root, relative, count) {
  for (let index = 0; index < count; index += 1) {
    const target = path.join(root, ...relative.split('/'), `f${String(index).padStart(3, '0')}.md`);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, 'x\n');
  }
}

test('T003 256 artifacts are all listed and a 257th withholds the whole list, never a partial one', async t => {
  const names = (/** @type {number} */ agents, /** @type {number} */ skills) => [
    ...Array.from({ length: agents }, (_, index) => `project:agent:dude-local-a${String(index).padStart(3, '0')}`),
    ...Array.from({ length: skills }, (_, index) => `project:skill:dude-local-s${String(index).padStart(3, '0')}`),
  ];
  for (const [label, agents, skills] of [['256 skills', 0, 256], ['256 agents and skills together', 100, 156],
    ['257 skills', 0, 257], ['257 agents and skills together', 200, 57]]) await t.test(label, async () => {
    await withProject('project-artifact-limit', async (f, instance) => {
      for (let index = 0; index < agents; index += 1) f.put(`.github/agents/dude-local-a${String(index).padStart(3, '0')}.agent.md`, markdownFor('A', 'Agent.'));
      for (let index = 0; index < skills; index += 1) f.put(`.github/skills/dude-local-s${String(index).padStart(3, '0')}/SKILL.md`, markdownFor('S', 'Skill.'));
      const body = await readPacksRoute(instance, DISCOVER);
      if (agents + skills === 256) {
        assert.deepEqual(body.project.coverage, { state: 'current', reason: null, message: null });
        assert.deepEqual(body.project.items.map(/** @param {any} item */ item => item.key), names(agents, skills),
          'every artifact, in name order');
        assert.ok(body.project.items.every(/** @param {any} item */ item => item.files.state === 'complete'));
      } else {
        assert.deepEqual(body.project, { coverage: { state: 'unavailable', reason: 'project_limit',
          message: 'More than 256 project agents and skills are present, so none are listed rather than a partial list.' },
        items: null });
      }
      assert.equal(body.coverage.catalog.state, 'current', 'the packs stay readable beside a withheld project list');
      assert.deepEqual(packAuthority(body).items, [{ key: `pack:alpha@${body.sources.defaultKey}`, name: 'alpha', installed: false,
        files: null, source: null, description: 'alpha full description <script>inert()</script>', use_cases: ['writing', 'ui'],
        documents: [fixturePackDocument('alpha')], sourceKey: body.sources.defaultKey, provenance: null }]);
    });
  });
});

test('T003 a per-artifact file or depth limit withholds only that row\'s files and count, and says why', async () => {
  await withProject('project-row-limits', async (f, instance) => {
    const ok = markdownFor('x', 'Entrypoint is fine.');
    // 128 files complete, 129 withheld: a skill counts its SKILL.md, an agent its entrypoint plus companions.
    for (const [name, count] of [['dude-local-f128', 128], ['dude-local-f129', 129]]) {
      f.put(`.github/skills/${name}/SKILL.md`, ok);
      putMany(f.root, `.github/skills/${name}/refs`, count - 1);
    }
    for (const [name, companions] of [['dude-local-g128', 127], ['dude-local-g129', 128]]) {
      f.put(`.github/agents/${name}.agent.md`, ok);
      putMany(f.root, `.github/agents/${name}.support/refs`, companions);
    }
    // The same bound holds for 300 files in one folder, for either artifact type.
    f.put('.github/skills/dude-local-h300/SKILL.md', ok);
    putMany(f.root, '.github/skills/dude-local-h300', 299);
    f.put('.github/agents/dude-local-i300.agent.md', ok);
    putMany(f.root, '.github/agents/dude-local-i300.support', 299);
    // A depth is the number of path segments below the artifact folder: 12 is complete, 13 is not.
    const deep = (/** @type {number} */ segments) => Array.from({ length: segments - 1 }, (_, index) => `d${index}`).join('/');
    f.put('.github/skills/dude-local-d12/SKILL.md', ok);
    f.put(`.github/skills/dude-local-d12/${deep(12)}/leaf.md`);
    f.put('.github/skills/dude-local-d13/SKILL.md', ok);
    f.put(`.github/skills/dude-local-d13/${deep(13)}/leaf.md`);
    f.put('.github/agents/dude-local-e12.agent.md', ok);
    f.put(`.github/agents/dude-local-e12.support/${deep(12)}/leaf.md`);
    f.put('.github/agents/dude-local-e13.agent.md', ok);
    f.put(`.github/agents/dude-local-e13.support/${deep(13)}/leaf.md`);
    f.put('.github/skills/dude-local-small/SKILL.md', ok);

    const { project } = await readPacksRoute(instance);
    assert.equal(project.coverage.state, 'current', 'a per-artifact limit never makes the list unavailable');
    const byName = new Map(project.items.map(/** @param {any} item */ item => [item.name, item]));
    assert.equal(byName.size, 11, 'every row remains: six skills and five agents');
    const files = (/** @type {string} */ name) => byName.get(name).files;
    const complete = (/** @type {string} */ name, /** @type {number} */ count) => {
      assert.equal(files(name).state, 'complete', name);
      assert.equal(files(name).count, count, name);
      assert.equal(files(name).paths.length, count, name);
    };
    complete('dude-local-f128', 128);
    complete('dude-local-g128', 128);
    complete('dude-local-d12', 2);
    complete('dude-local-e12', 2);
    complete('dude-local-small', 1);
    const fileLimit = withheld('file_limit', 'More than 128 files were found, so the file list and count are withheld.');
    const depthLimit = withheld('depth_limit', 'Folders go deeper than 12 levels, so the file list and count are withheld.');
    for (const name of ['dude-local-f129', 'dude-local-g129', 'dude-local-h300', 'dude-local-i300']) assert.deepEqual(files(name), fileLimit, name);
    assert.deepEqual(files('dude-local-d13'), depthLimit);
    assert.deepEqual(files('dude-local-e13'), depthLimit);
    // Only the files and count are withheld: the row, its description and its siblings are untouched.
    for (const name of ['dude-local-f129', 'dude-local-g129', 'dude-local-h300', 'dude-local-i300', 'dude-local-d13', 'dude-local-e13']) {
      assert.deepEqual(byName.get(name).description, readField('Entrypoint is fine.'), name);
      assert.equal(byName.get(name).files.count, null, `${name} states no count rather than a partial one`);
      assert.equal(byName.get(name).files.paths, null);
    }
  });
});

test('T003 folders are bounded by depth alone: no number of subfolders withholds or shortens a file list', async () => {
  await withProject('project-folder-flood', async (f, instance) => {
    const ok = markdownFor('x', 'Entrypoint is fine.');
    const folders = (/** @type {string} */ directory, /** @type {number} */ count) => {
      for (let index = 0; index < count; index += 1) fs.mkdirSync(path.join(f.root, ...directory.split('/'), `empty${String(index).padStart(3, '0')}`), { recursive: true });
    };
    // A skill of one file among 256 empty folders is within every limit the plan names.
    f.put('.github/skills/dude-local-q256/SKILL.md', ok);
    folders('.github/skills/dude-local-q256', 256);
    // 100 files among 160 folders, and a flood well past anything an entry count could allow.
    f.put('.github/skills/dude-local-q100/SKILL.md', ok);
    putMany(f.root, '.github/skills/dude-local-q100/docs', 99);
    folders('.github/skills/dude-local-q100', 160);
    f.put('.github/skills/dude-local-q700/SKILL.md', ok);
    folders('.github/skills/dude-local-q700', 700);
    // Folders in a nested folder too, beside files.
    f.put('.github/skills/dude-local-qnest/SKILL.md', ok);
    f.put('.github/skills/dude-local-qnest/a/b/one.md');
    folders('.github/skills/dude-local-qnest/a/b', 300);
    // An agent follows the same rule: its entrypoint, then whatever its companion folder holds.
    f.put('.github/agents/dude-local-r256.agent.md', ok);
    folders('.github/agents/dude-local-r256.support', 256);
    f.put('.github/agents/dude-local-r127.agent.md', ok);
    putMany(f.root, '.github/agents/dude-local-r127.support/refs', 127);
    folders('.github/agents/dude-local-r127.support', 200);

    const { project } = await readPacksRoute(instance);
    assert.equal(project.coverage.state, 'current');
    const byName = new Map(project.items.map(/** @param {any} item */ item => [`${item.type}:${item.name}`, item]));
    assert.equal(byName.size, 6);
    assert.deepEqual(byName.get('skill:dude-local-q256').files, completeFiles(['.github/skills/dude-local-q256/SKILL.md']));
    assert.deepEqual(byName.get('skill:dude-local-q700').files, completeFiles(['.github/skills/dude-local-q700/SKILL.md']));
    assert.deepEqual(byName.get('skill:dude-local-qnest').files, completeFiles([
      '.github/skills/dude-local-qnest/SKILL.md', '.github/skills/dude-local-qnest/a/b/one.md']));
    assert.deepEqual(byName.get('agent:dude-local-r256').files, completeFiles(['.github/agents/dude-local-r256.agent.md']));
    const hundred = byName.get('skill:dude-local-q100').files;
    assert.equal(hundred.state, 'complete');
    assert.equal(hundred.count, 100, 'every one of the 100 files is listed beside 160 folders');
    assert.equal(hundred.paths.length, 100);
    const agent = byName.get('agent:dude-local-r127').files;
    assert.equal(agent.state, 'complete');
    assert.equal(agent.count, 128, 'the entrypoint and 127 companions fill the bound exactly, whatever folders surround them');
  });
});

test('T003 links and unreadable folders, which are named as not read, count toward the 128 bound, so no list or note outgrows it', async t => {
  await withProject('project-not-read-bound', async (f, instance) => {
    const ok = markdownFor('x', 'Entrypoint is fine.');
    const outside = path.join(f.temporary, 'outside');
    fs.mkdirSync(outside);
    /** @param {string} directory @param {number} count */
    const links = (directory, count) => {
      fs.mkdirSync(path.join(f.root, ...directory.split('/')), { recursive: true });
      for (let index = 0; index < count; index += 1) {
        fs.symlinkSync(outside, path.join(f.root, ...directory.split('/'), `l${String(index).padStart(3, '0')}`), DIRECTORY_LINK);
      }
    };
    // SKILL.md and 99 files are 100 listed entries; 28 links make 128, and a 29th is the 129th.
    for (const [name, count] of [['dude-local-k128', 28], ['dude-local-k129', 29]]) {
      f.put(`.github/skills/${name}/SKILL.md`, ok);
      putMany(f.root, `.github/skills/${name}/docs`, 99);
      links(`.github/skills/${name}/links`, count);
    }
    // An agent's entrypoint is its first listed entry: 127 links make 128, 128 links make 129.
    for (const [name, count] of [['dude-local-m128', 127], ['dude-local-m129', 128]]) {
      f.put(`.github/agents/${name}.agent.md`, ok);
      links(`.github/agents/${name}.support/links`, count);
    }
    // Unreadable subfolders are named as not read too, so they count the same way.
    f.put('.github/skills/dude-local-u127/SKILL.md', ok);
    f.put('.github/skills/dude-local-u128/SKILL.md', ok);
    for (let index = 0; index < 128; index += 1) {
      fs.mkdirSync(path.join(f.root, `.github/skills/dude-local-u128/n${String(index).padStart(3, '0')}`));
      if (index < 127) fs.mkdirSync(path.join(f.root, `.github/skills/dude-local-u127/n${String(index).padStart(3, '0')}`));
    }
    const opendir = fs.promises.opendir;
    t.mock.method(fs.promises, 'opendir', /** @this {any} */ async function (file, ...rest) {
      if (/[\\/]dude-local-u12[78][\\/]n\d{3}$/.test(String(file))) {
        throw Object.assign(new Error(`EACCES: permission denied, scandir '${file}'`), { code: 'EACCES' });
      }
      return opendir.call(this, file, ...rest);
    });

    const { project } = await readPacksRoute(instance);
    t.mock.restoreAll();
    assert.equal(project.coverage.state, 'current');
    const byName = new Map(project.items.map(/** @param {any} item */ item => [item.name, item]));
    const fileLimit = withheld('file_limit', 'More than 128 files were found, so the file list and count are withheld.');
    for (const [name, notRead] of [['dude-local-k128', 28], ['dude-local-m128', 127], ['dude-local-u127', 127]]) {
      const files = byName.get(name).files;
      assert.equal(files.state, 'partial', name);
      assert.equal(files.notRead.length, notRead, `${name} names every path it did not read`);
      assert.equal(files.paths.length + files.notRead.length, 128, `${name} lists exactly 128 entries`);
      assert.equal(files.count, files.paths.length);
    }
    assert.deepEqual(byName.get('dude-local-k128').files.notRead.slice(0, 2).map(/** @param {any} entry */ entry => entry.path),
      ['.github/skills/dude-local-k128/links/l000', '.github/skills/dude-local-k128/links/l001']);
    assert.equal(byName.get('dude-local-k128').files.paths.length, 100);
    for (const name of ['dude-local-k129', 'dude-local-m129', 'dude-local-u128']) {
      assert.deepEqual(byName.get(name).files, fileLimit, `${name} withholds at the 129th listed entry`);
      assert.deepEqual(byName.get(name).description, readField('Entrypoint is fine.'), 'only the files are withheld');
    }
  });
});


test('T003 an unreadable entrypoint, artifact folder, subfolder or root keeps its row and its reason', async t => {
  await withProject('project-unreadable', async (f, instance) => {
    const ok = markdownFor('x', 'Readable.');
    f.put('.github/skills/dude-local-u-entry/SKILL.md', ok);
    f.put('.github/skills/dude-local-u-entry/README.md', '# Not listed beside an unreadable entrypoint\n');
    f.put('.github/skills/dude-local-u-folder/SKILL.md', ok);
    f.put('.github/skills/dude-local-u-folder/README.md', '# Not listed while the files are withheld\n');
    f.put('.github/skills/dude-local-u-sub/SKILL.md', ok);
    f.put('.github/skills/dude-local-u-sub/inner/hidden.md');
    f.put('.github/skills/dude-local-u-root/SKILL.md', ok);
    f.put('.github/skills/dude-local-u-fine/SKILL.md', ok);
    const at = (/** @type {string} */ relative) => path.join(f.root, ...relative.split('/'));
    const denied = (/** @type {string} */ syscall, /** @type {unknown} */ file) => Object.assign(
      new Error(`EACCES: permission denied, ${syscall} '${file}'`), { code: 'EACCES', errno: -13, syscall, path: String(file) });
    const open = fs.promises.open, opendir = fs.promises.opendir, lstat = fs.promises.lstat;
    t.mock.method(fs.promises, 'open', /** @this {any} */ async function (file, ...rest) {
      if (path.resolve(String(file)) === at('.github/skills/dude-local-u-entry/SKILL.md')) throw denied('open', file);
      return open.call(this, file, ...rest);
    });
    t.mock.method(fs.promises, 'opendir', /** @this {any} */ async function (file, ...rest) {
      const resolved = path.resolve(String(file));
      if (resolved === at('.github/skills/dude-local-u-folder') || resolved === at('.github/skills/dude-local-u-sub/inner')) throw denied('opendir', file);
      return opendir.call(this, file, ...rest);
    });
    t.mock.method(fs.promises, 'lstat', /** @this {any} */ async function (file, ...rest) {
      if (path.resolve(String(file)) === at('.github/skills/dude-local-u-root')) throw denied('lstat', file);
      return lstat.call(this, file, ...rest);
    });
    const { project } = await readPacksRoute(instance);
    t.mock.restoreAll();
    assert.equal(project.coverage.state, 'current');
    const byName = new Map(project.items.map(/** @param {any} item */ item => [item.name, item]));
    assert.equal(byName.size, 5);
    const unreadable = { state: 'unavailable', reason: 'read_failed', message: 'The file could not be read (EACCES).' };
    assert.deepEqual(byName.get('dude-local-u-entry').description, descriptionUnavailable('read_failed', 'The file could not be read (EACCES).'),
      'an unreadable entrypoint shows its reason');
    assert.deepEqual(byName.get('dude-local-u-entry').declaredName, unreadable);
    assert.deepEqual(byName.get('dude-local-u-entry').files,
      completeFiles(['.github/skills/dude-local-u-entry/README.md', '.github/skills/dude-local-u-entry/SKILL.md']));
    assert.equal(byName.get('dude-local-u-entry').documents, null, 'its reason stands in place of any document, even its README');
    assert.deepEqual(byName.get('dude-local-u-folder').description, readField('Readable.'));
    assert.deepEqual(byName.get('dude-local-u-folder').files, withheld('unreadable', 'The folder could not be read (EACCES).'),
      'an unreadable artifact folder withholds only its files and count');
    assert.equal(byName.get('dude-local-u-folder').documents, null, 'withheld files leave their reason in place of any document');
    assert.deepEqual(byName.get('dude-local-u-sub').files, {
      state: 'partial', count: 1, paths: ['.github/skills/dude-local-u-sub/SKILL.md'],
      notRead: [{ path: '.github/skills/dude-local-u-sub/inner', reason: 'read_failed', message: 'The folder could not be read (EACCES).' }],
      reason: 'descendants_not_read', message: NOT_COMPLETE }, 'an unreadable subfolder is named, not counted as empty');
    const identityOnly = { state: 'unavailable', reason: 'read_failed', message: 'Could not be read (EACCES).' };
    assert.deepEqual(byName.get('dude-local-u-root'), projectRow('skill', 'dude-local-u-root', {
      description: descriptionUnavailable('read_failed', 'Could not be read (EACCES).'), declaredName: identityOnly,
      files: withheld('read_failed', 'Could not be read (EACCES).'), documents: null }));
    assert.deepEqual(byName.get('dude-local-u-fine').description, readField('Readable.'), 'a sibling row is untouched');
    assert.equal(byName.get('dude-local-u-fine').files.state, 'complete');
    assert.deepEqual(byName.get('dude-local-u-fine').documents, [markdownDocument('SKILL.md', 'x')]);
  });
});

/**
 * Names that are not valid UTF-8 exist only where the filesystem keeps raw
 * bytes: Windows names are text, and some POSIX filesystems refuse them. The
 * reason is the test's skip message, or false where such names can be made.
 */
const RAW_NAMES = (() => {
  if (process.platform === 'win32') return 'Windows cannot create file names that are not valid text; the case runs on POSIX hosts';
  const probe = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-raw-name-probe-'));
  const file = Buffer.concat([Buffer.from(`${probe}${path.sep}n`), Buffer.from([0xff])]);
  try {
    fs.writeFileSync(file, 'x');
    return false;
  } catch (error) {
    if (['EILSEQ', 'EINVAL', 'ENOENT'].includes(error?.code)) return 'this filesystem refuses file names that are not valid UTF-8; the case runs where they are allowed';
    throw error;
  } finally {
    fs.rmSync(file, { force: true });
    fs.rmSync(probe, { recursive: true, force: true });
  }
})();

/**
 * A path under `directory` whose last segment holds raw bytes between two texts.
 * @param {string | Buffer} directory @param {string} before @param {number[]} bytes @param {string} [after]
 */
const rawPath = (directory, before, bytes, after = '') =>
  Buffer.concat([Buffer.from(directory), Buffer.from(`${path.sep}${before}`), Buffer.from(bytes), Buffer.from(after)]);

const NAME_NOT_UTF8 = 'A file or folder name is not valid UTF-8, so the file list and count are withheld.';

test('T003 a project entry whose name is not valid UTF-8 is never dropped or renamed: the read reports it', { skip: RAW_NAMES }, async t => {
  /** @param {ReturnType<typeof projectFixture>} f @param {Awaited<ReturnType<typeof openInstance>>} instance */
  const readBoth = async (f, instance) => {
    const direct = await readProjectArtifacts(f.root, new AbortController().signal);
    const body = await readPacksRoute(instance);
    assert.deepEqual(body.project, direct, 'the route returns exactly the module read');
    assert.equal(JSON.stringify(body).includes('\uFFFD'), false, 'no lossy name or key is ever returned');
    return { direct, body };
  };

  await t.test('in a collection the whole list is unavailable, never current without the entry', async t => {
    const cases = /** @type {Array<[string, 'agent' | 'skill', (f: ReturnType<typeof projectFixture>) => Buffer]>} */ ([
      ['a skill folder with byte 0xFF', 'skill', f => {
        const target = rawPath(path.join(f.root, '.github/skills'), 'dude-local-bad', [0xff]);
        fs.mkdirSync(target);
        fs.writeFileSync(Buffer.concat([target, Buffer.from(`${path.sep}SKILL.md`)]), markdownFor('bad', 'Present on disk.'));
        return target;
      }],
      ['a skill folder with two bad bytes, one a truncated sequence', 'skill', f => {
        const target = rawPath(path.join(f.root, '.github/skills'), 'dude-local-', [0xfe, 0xc3], '-tail');
        fs.mkdirSync(target);
        return target;
      }],
      ['an agent file with byte 0xFF', 'agent', f => {
        const target = rawPath(path.join(f.root, '.github/agents'), 'dude-local-bad', [0xff], '.agent.md');
        fs.writeFileSync(target, markdownFor('Bad', 'Present on disk.'));
        return target;
      }],
    ]);
    for (const [label, type, arrange] of cases) {
      await t.test(label, async () => {
        await withProject('project-raw-collection', async (f, instance) => {
          f.put('.github/skills/dude-local-fine/SKILL.md', markdownFor('fine', 'A valid sibling.'));
          f.put('.github/agents/dude-local-fine.agent.md', markdownFor('Fine', 'A valid sibling agent.'));
          const baseline = await readPacksRoute(instance);
          assert.equal(baseline.project.items.length, 2);
          const bad = arrange(f);
          const expected = { coverage: { state: 'unavailable', reason: 'project_name_not_utf8',
            message: `A project ${type} in .github/${type}s has a name that is not valid UTF-8, so none are listed rather than a partial list.` },
          items: null };
          const { direct, body } = await readBoth(f, instance);
          assert.deepEqual(direct, expected, 'the present entry makes the project read unavailable, never current without it');
          assert.notEqual(body.project.coverage.state, 'current');
          assert.deepEqual(packAuthority(body), packAuthority(baseline), 'installed packs and the catalog are intact');
          // The failure is not sticky: without the entry the next read is whole again.
          fs.rmSync(bad, { recursive: true, force: true });
          const after = await readBoth(f, instance);
          assert.equal(after.direct.coverage.state, 'current');
          assert.equal(after.direct.items?.length, 2);
        });
      });
    }
  });

  await t.test('names outside the local namespace are not inspected and change nothing', async () => {
    await withProject('project-raw-ignored', async (f, instance) => {
      f.put('.github/skills/dude-local-fine/SKILL.md', markdownFor('fine', 'A valid sibling.'));
      const agents = path.join(f.root, '.github/agents'), skills = path.join(f.root, '.github/skills');
      fs.mkdirSync(agents, { recursive: true });
      // Project-tier, pack-owned and core names, an orphan companion folder, and a stray non-agent file.
      for (const target of [rawPath(agents, 'other-', [0xff], '.agent.md'), rawPath(agents, 'dude-pack-x-', [0xff], '.agent.md'),
        rawPath(agents, 'dude-core', [0xff], '.agent.md'), rawPath(agents, 'dude-local-note', [0xff], '.txt')]) {
        fs.writeFileSync(target, 'x\n');
      }
      for (const target of [rawPath(agents, 'dude-local-orphan', [0xff], '.support'), rawPath(skills, 'dude-pack-x-', [0xff]),
        rawPath(skills, 'other', [0xff])]) fs.mkdirSync(target);
      const { direct } = await readBoth(f, instance);
      assert.equal(direct.coverage.state, 'current');
      assert.deepEqual(direct.items?.map(item => item.key), ['project:skill:dude-local-fine']);
    });
  });

  await t.test('inside an artifact only that row\'s files and count are withheld, with a specific reason', async () => {
    await withProject('project-raw-descendant', async (f, instance) => {
      const ok = markdownFor('x', 'Entrypoint is fine.');
      const skills = path.join(f.root, '.github/skills'), agents = path.join(f.root, '.github/agents');
      f.put('.github/skills/dude-local-clean/SKILL.md', ok);
      f.put('.github/skills/dude-local-clean/docs/a.md');
      // A file, a folder holding a valid file, and a deeply nested file whose name is raw.
      f.put('.github/skills/dude-local-file/SKILL.md', ok);
      fs.writeFileSync(rawPath(path.join(skills, 'dude-local-file'), 'bad', [0xff], '.md'), 'x');
      f.put('.github/skills/dude-local-folder/SKILL.md', ok);
      const folder = rawPath(path.join(skills, 'dude-local-folder'), 'dir', [0xfe, 0xff]);
      fs.mkdirSync(folder);
      fs.writeFileSync(Buffer.concat([folder, Buffer.from(`${path.sep}inner.md`)]), 'x');
      f.put('.github/skills/dude-local-nested/SKILL.md', ok);
      f.put('.github/skills/dude-local-nested/a/b/c.md');
      fs.writeFileSync(rawPath(path.join(skills, 'dude-local-nested/a/b'), 'd', [0x80]), 'x');
      // An agent's companion folder is judged the same way.
      f.put('.github/agents/dude-local-agent.agent.md', ok);
      fs.mkdirSync(rawPath(path.join(agents, 'dude-local-agent.support'), 'notes', [0xff]), { recursive: true });
      f.put('.github/agents/dude-local-fine.agent.md', ok);

      const { direct } = await readBoth(f, instance);
      assert.equal(direct.coverage.state, 'current', 'a descendant name never makes the whole list unavailable');
      const byName = new Map((direct.items ?? []).map(item => [`${item.type}:${item.name}`, item]));
      assert.equal(byName.size, 6);
      for (const key of ['skill:dude-local-file', 'skill:dude-local-folder', 'skill:dude-local-nested', 'agent:dude-local-agent']) {
        const item = /** @type {any} */ (byName.get(key));
        assert.deepEqual(item.files, withheld('name_not_utf8', NAME_NOT_UTF8), `${key} withholds its files and count, never complete`);
        assert.deepEqual(item.description, readField('Entrypoint is fine.'), `${key} keeps its row and description`);
      }
      assert.deepEqual(/** @type {any} */ (byName.get('skill:dude-local-clean')).files,
        completeFiles(['.github/skills/dude-local-clean/SKILL.md', '.github/skills/dude-local-clean/docs/a.md']), 'a sibling row is untouched');
      assert.deepEqual(/** @type {any} */ (byName.get('agent:dude-local-fine')).files, completeFiles(['.github/agents/dude-local-fine.agent.md']));
    });
  });
});

test('T003 valid non-ASCII names, including one holding U+FFFD, are listed exactly under their own names', async () => {
  await withProject('project-unicode-names', async (f, instance) => {
    // Characters with no canonical decomposition, so no filesystem renames them.
    f.put('.github/skills/dude-local-stra\u00dfe/SKILL.md', markdownFor('stra\u00dfe', 'Sharp s.'));
    f.put('.github/skills/dude-local-stra\u00dfe/\u03bb.md');
    f.put('.github/skills/dude-local-stra\u00dfe/\u65e5\u672c\u8a9e/\u30ce\u30fc\u30c8.md');
    f.put('.github/skills/dude-local-stra\u00dfe/emoji-\u{1f600}.md');
    f.put('.github/agents/dude-local-\u03a9mega.agent.md', markdownFor('\u03a9mega', 'Greek capital omega.'));
    f.put('.github/agents/dude-local-\u03a9mega.support/\u30ce\u30fc\u30c8/\u30e1\u30e2.txt');
    // A real U+FFFD in a valid name is its own name, not a stand-in for bad bytes.
    f.put('.github/skills/dude-local-\ufffd/SKILL.md', markdownFor('replacement', 'Holds U+FFFD.'));
    const { project } = await readPacksRoute(instance);
    assert.equal(project.coverage.state, 'current');
    assert.deepEqual(project.items.map(/** @param {any} item */ item => item.key), [
      'project:skill:dude-local-stra\u00dfe', 'project:agent:dude-local-\u03a9mega', 'project:skill:dude-local-\ufffd'],
    'rows in code-unit order of their exact names');
    const byKey = new Map(project.items.map(/** @param {any} item */ item => [item.key, item]));
    assert.deepEqual(byKey.get('project:skill:dude-local-stra\u00dfe').files, completeFiles([
      '.github/skills/dude-local-stra\u00dfe/SKILL.md', '.github/skills/dude-local-stra\u00dfe/emoji-\u{1f600}.md',
      '.github/skills/dude-local-stra\u00dfe/\u03bb.md', '.github/skills/dude-local-stra\u00dfe/\u65e5\u672c\u8a9e/\u30ce\u30fc\u30c8.md']));
    assert.deepEqual(byKey.get('project:agent:dude-local-\u03a9mega').files, completeFiles([
      '.github/agents/dude-local-\u03a9mega.agent.md', '.github/agents/dude-local-\u03a9mega.support/\u30ce\u30fc\u30c8/\u30e1\u30e2.txt']));
    assert.deepEqual(byKey.get('project:skill:dude-local-\ufffd').description, readField('Holds U+FFFD.'));
    assert.equal(byKey.get('project:skill:dude-local-\ufffd').name, 'dude-local-\ufffd');
  });
});

test('T003 an artifact that vanishes after it was listed is gone, but a file list that changed under the read is never complete', async t => {
  await withProject('project-vanished', async (f, instance) => {
    const ok = markdownFor('x', 'Fine.');
    f.put('.github/skills/dude-local-gone/SKILL.md', ok);
    f.put('.github/skills/dude-local-stay/SKILL.md', ok);
    for (const name of ['a.md', 'b.md', 'c.md']) f.put(`.github/skills/dude-local-stay/docs/${name}`);
    f.put('.github/agents/dude-local-ag.agent.md', ok);
    f.put('.github/agents/dude-local-ag.support/n.md');
    const at = (/** @type {string} */ relative) => path.join(f.root, ...relative.split('/'));
    const gone = new Set([at('.github/skills/dude-local-gone'), at('.github/skills/dude-local-stay/docs/b.md'),
      at('.github/agents/dude-local-ag.support/n.md')]);
    const lstat = fs.promises.lstat;
    t.mock.method(fs.promises, 'lstat', /** @this {any} */ async function (file, ...rest) {
      if (gone.has(path.resolve(String(file)))) {
        throw Object.assign(new Error(`ENOENT: no such file or directory, lstat '${file}'`), { code: 'ENOENT', syscall: 'lstat' });
      }
      return lstat.call(this, file, ...rest);
    });
    const { project } = await readPacksRoute(instance);
    t.mock.restoreAll();
    assert.equal(project.coverage.state, 'current');
    assert.deepEqual(project.items.map(/** @param {any} item */ item => item.key), ['project:agent:dude-local-ag', 'project:skill:dude-local-stay'],
      'an artifact that is no longer there is no row');
    const changed = (/** @type {string} */ file) => ({ path: file, reason: 'changed_during_read', message: 'Changed while it was being read.' });
    assert.deepEqual(project.items[1].files, { state: 'partial', count: 3,
      paths: ['.github/skills/dude-local-stay/SKILL.md', '.github/skills/dude-local-stay/docs/a.md', '.github/skills/dude-local-stay/docs/c.md'],
      notRead: [changed('.github/skills/dude-local-stay/docs/b.md')], reason: 'descendants_not_read', message: NOT_COMPLETE },
    'a name that was listed and then vanished makes the list partial, with the path named');
    assert.deepEqual(project.items[0].files, { state: 'partial', count: 1, paths: ['.github/agents/dude-local-ag.agent.md'],
      notRead: [changed('.github/agents/dude-local-ag.support/n.md')], reason: 'descendants_not_read', message: NOT_COMPLETE });
    // Nothing is sticky: unchanged folders read complete again.
    assert.equal((await readPacksRoute(instance)).project.items.every(/** @param {any} item */ item => item.files.state === 'complete'), true);
  });
});

test('T003 a workspace root replaced during the project read is stale, and none of the old rows are returned', async t => {
  const f = projectFixture();
  try {
    f.put('.github/skills/dude-local-old/SKILL.md', markdownFor('old', 'The original workspace.'));
    const first = await readProjectArtifacts(f.root, new AbortController().signal);
    assert.deepEqual(first.items?.map(item => item.key), ['project:skill:dude-local-old']);
    // The identity read before and after the scan names a different folder the second time.
    const lstat = fs.promises.lstat;
    let identityReads = 0;
    t.mock.method(fs.promises, 'lstat', /** @this {any} */ async function (file, ...rest) {
      const stat = await lstat.call(this, file, ...rest);
      if (path.resolve(String(file)) === f.root && rest[0]?.bigint === true && ++identityReads === 2) stat.ino += 1n;
      return stat;
    });
    const replaced = await readProjectArtifacts(f.root, new AbortController().signal);
    t.mock.restoreAll();
    assert.equal(identityReads, 2, 'the root identity brackets the read');
    assert.deepEqual(replaced, { coverage: { state: 'stale', reason: 'workspace_changed',
      message: 'The workspace changed during the read. Reload to read one current snapshot.' }, items: null });
    assert.deepEqual(await readProjectArtifacts(f.root, new AbortController().signal), first, 'an unchanged root reads whole again');
  } finally {
    t.mock.restoreAll();
    f.cleanup();
  }
});

test('T003 containment is validated once per collection and artifact root, never for a descendant or a link', async t => {
  await withProject('project-containment', async (f, instance) => {
    const ok = markdownFor('x', 'Fine.');
    const at = (/** @type {string} */ relative) => path.join(f.root, ...relative.split('/'));
    /** @type {string[]} */ const roots = [];
    for (let index = 0; index < 4; index += 1) {
      const name = `dude-local-s${index}`;
      f.put(`.github/skills/${name}/SKILL.md`, ok);
      for (let branch = 0; branch < 3; branch += 1) putMany(f.root, `.github/skills/${name}/a${branch}/b${branch}`, 4);
      roots.push(at(`.github/skills/${name}`));
    }
    for (const [name, companions] of [['dude-local-ag0', 5], ['dude-local-ag1', 2], ['dude-local-ag2', 0]]) {
      f.put(`.github/agents/${name}.agent.md`, ok);
      roots.push(at(`.github/agents/${name}.agent.md`));
      if (companions) {
        putMany(f.root, `.github/agents/${name}.support/notes/deeper`, companions);
        roots.push(at(`.github/agents/${name}.support`));
      }
    }
    const outside = path.join(f.temporary, 'outside');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'SKILL.md'), ok);
    const linked = at('.github/skills/dude-local-zlinked');
    fs.symlinkSync(outside, linked, DIRECTORY_LINK);

    const seen = recordFsPaths(t);
    const { project } = await readPacksRoute(instance);
    t.mock.restoreAll();
    assert.equal(project.items.length, 8, 'four skills, three agents and the linked row');
    for (const root of roots) {
      assert.equal(seen.lstatSync.filter(file => file === root).length, 1, `${path.basename(root)} is validated once (lstat)`);
      assert.equal(seen.realpathSync.filter(file => file === root).length, 1, `${path.basename(root)} is validated once (realpath)`);
    }
    // A descendant is judged by async lstat alone: no synchronous resolver call reaches beneath any root.
    const resolver = [...seen.lstatSync, ...seen.realpathSync];
    for (const root of roots) {
      assert.deepEqual(resolver.filter(file => file.startsWith(`${root}${path.sep}`)), [], `no descendant of ${path.basename(root)} is resolved`);
    }
    assert.ok(seen.lstat.some(file => file.startsWith(`${roots[0]}${path.sep}`)), 'the spy observed the descendants being judged by lstat');
    // Each collection is validated once itself, plus once more as a parent of each artifact root beneath it.
    const agentsDir = at('.github/agents'), skillsDir = at('.github/skills');
    const under = (/** @type {string} */ directory) => roots.filter(root => path.dirname(root) === directory).length;
    assert.equal(seen.lstatSync.filter(file => file === agentsDir).length, 1 + under(agentsDir), 'agents collection: once, then once per root');
    assert.equal(seen.lstatSync.filter(file => file === skillsDir).length, 1 + under(skillsDir), 'skills collection: once, then once per root');
    // A linked artifact root is never resolved, opened or listed.
    assert.deepEqual(resolver.filter(file => file === linked || file.startsWith(`${linked}${path.sep}`)), []);
    assert.deepEqual(seen.open.concat(seen.opendir).filter(file => file === linked || file.startsWith(`${linked}${path.sep}`)), []);
  });
});

/**
 * Park the scan at its listing of one collection: a barrier, not a timed
 * sleep. The scan resumes only when `release` runs. Every folder it lists,
 * before or after, is recorded.
 * @param {import('node:test').TestContext} t @param {string} collection
 */
function holdProjectScan(t, collection) {
  const opendir = fs.promises.opendir;
  /** @type {string[]} */
  const opened = [];
  let reached = () => {}, release = () => {};
  const reaching = new Promise(resolve => { reached = () => resolve(undefined); });
  const released = new Promise(resolve => { release = () => resolve(undefined); });
  t.mock.method(fs.promises, 'opendir', /** @this {any} */ async function (file, ...rest) {
    const resolved = path.resolve(String(file));
    opened.push(resolved);
    if (resolved === collection) {
      reached();
      await released;
    }
    return opendir.call(this, file, ...rest);
  });
  return { opened, reaching, release };
}

/** @param {() => boolean} probe @param {string} label */
async function untilTrue(probe, label) {
  const deadline = performance.now() + 5_000;
  while (!probe()) {
    if (performance.now() > deadline) assert.fail(`timed out waiting for ${label}`);
    await new Promise(resolve => setImmediate(resolve));
  }
}

test('T003 cancellation rejects the project scan promptly, before it starts, between artifacts and mid-read', async t => {
  const f = projectFixture();
  try {
    const ok = markdownFor('x', 'Fine.');
    for (let index = 0; index < 40; index += 1) {
      f.put(`.github/skills/dude-local-c${String(index).padStart(2, '0')}/SKILL.md`, ok);
      f.put(`.github/skills/dude-local-c${String(index).padStart(2, '0')}/refs/a.md`);
    }
    const reason = new Error('cancelled by the test');
    const before = new AbortController();
    before.abort(reason);
    const untouched = recordFsPaths(t);
    await assert.rejects(readProjectArtifacts(f.root, before.signal), error => error === reason);
    t.mock.restoreAll();
    assert.deepEqual(Object.values(untouched).flat().filter(file => file.includes(`${path.sep}.github`)), [],
      'an already-cancelled scan touches nothing');

    // Cancel while the 25th lstat is in flight: no later filesystem call may start.
    const mid = new AbortController();
    const lstat = fs.promises.lstat;
    let calls = 0, started = 0;
    t.mock.method(fs.promises, 'lstat', /** @this {any} */ async function (file, ...rest) {
      calls += 1;
      if (mid.signal.aborted) started += 1;
      if (calls === 25) mid.abort(reason);
      return lstat.call(this, file, ...rest);
    });
    await assert.rejects(readProjectArtifacts(f.root, mid.signal), error => error === reason);
    assert.equal(calls, 25);
    assert.equal(started, 0, 'nothing is read after cancellation');
    t.mock.restoreAll();

    // Cancel just after an entrypoint opens: the handle is closed and nothing is read from it.
    const during = new AbortController();
    const probe = await fs.promises.open(fileURLToPath(import.meta.url));
    const handle = Object.getPrototypeOf(probe);
    await probe.close();
    const open = fs.promises.open;
    let opens = 0, closes = 0, reads = 0;
    t.mock.method(fs.promises, 'open', /** @this {any} */ async function (file, ...rest) {
      const opened = await open.call(this, file, ...rest);
      opens += 1;
      opened.once('close', () => { closes += 1; });
      during.abort(reason);
      return opened;
    });
    const read = handle.read;
    t.mock.method(handle, 'read', /** @this {any} */ function (...args) { reads += 1; return read.apply(this, args); });
    await assert.rejects(readProjectArtifacts(f.root, during.signal), error => error === reason);
    assert.deepEqual({ opens, closes, reads }, { opens: 1, closes: 1, reads: 0 }, 'the opened file is closed and never read');
    t.mock.restoreAll();

    // A caller defect is surfaced, not reported as an unavailable read.
    await assert.rejects(readProjectArtifacts(/** @type {any} */ (undefined), new AbortController().signal), TypeError);
    await assert.rejects(readProjectArtifacts(f.root, /** @type {any} */ (undefined)), TypeError);
    assert.equal((await readProjectArtifacts(f.root, new AbortController().signal)).items?.length, 40, 'an uncancelled scan is unaffected');
  } finally {
    t.mock.restoreAll();
    f.cleanup();
  }
});

test('T003 cancellation, a replaced root and Canvas close reach the project scan inside the coalesced read', async t => {
  await t.test('the last disconnected reader cancels the scan before it reads another folder', async t => {
    await withProject('project-cancel', async (f, instance) => {
      f.put('.github/skills/dude-local-x/SKILL.md', markdownFor('x', 'Fine.'));
      const agentsDir = path.join(f.root, '.github/agents');
      fs.mkdirSync(agentsDir);
      const hold = holdProjectScan(t, agentsDir);
      const controller = new AbortController();
      /** @type {() => void} */ let closed = () => {};
      const disconnected = new Promise(resolve => { closed = () => resolve(undefined); });
      instance.server.once('request', (_, res) => res.once('close', closed));
      const reading = call(instance.url, { path: '/api/packs', signal: controller.signal }).catch(error => error);
      await hold.reaching;
      const inflight = instance.packRead.promise;
      controller.abort();
      assert.ok((await reading) instanceof Error, 'the abandoned fetch rejected');
      await disconnected;
      assert.equal(instance.packRead.controller.signal.aborted, true, 'the last reader cancelled the coalesced read');
      hold.release();
      await assert.rejects(inflight);
      assert.deepEqual(hold.opened, [agentsDir], 'the cancelled scan listed no other folder');
      await untilTrue(() => instance.packRead === null, 'the abandoned read to be forgotten');
      t.mock.restoreAll();
      const fresh = await readPacksRoute(instance);
      assert.deepEqual(fresh.project.items.map(/** @param {any} item */ item => item.key), ['project:skill:dude-local-x'],
        'a later read is fresh, not the abandoned one');
    });
  });

  await t.test('a root replaced before delivery returns 409 and never the old rows, and the next read is the new root\'s', async t => {
    const next = projectFixture();
    try {
      next.put('.github/skills/dude-local-next/SKILL.md', markdownFor('next', 'The replacement workspace.'));
      await withProject('project-root-replaced', async (f, instance) => {
        f.put('.github/skills/dude-local-old/SKILL.md', markdownFor('old', 'The original workspace.'));
        const agentsDir = path.join(f.root, '.github/agents');
        fs.mkdirSync(agentsDir);
        const hold = holdProjectScan(t, agentsDir);
        const pending = call(instance.url, { path: '/api/packs' });
        await hold.reaching;
        instance.readInput = { root: next.root };
        hold.release();
        const replaced = await pending;
        assert.equal(replaced.status, 409);
        assert.deepEqual(await replaced.json(), { error: 'identity_mismatch',
          message: 'The workspace or Canvas lifetime changed. Reload to read current packs.' });
        t.mock.restoreAll();
        const body = await readPacksRoute(instance);
        assert.deepEqual(body.project.items.map(/** @param {any} item */ item => item.key), ['project:skill:dude-local-next']);
        assert.equal(JSON.stringify(body).includes('dude-local-old'), false);
      });
    } finally { next.cleanup(); }
  });

  await t.test('a replaced root cancels the old scan when another reader arrives, and only the new root is read', async t => {
    const next = projectFixture();
    try {
      next.put('.github/skills/dude-local-next/SKILL.md', markdownFor('next', 'The replacement workspace.'));
      await withProject('project-root-cancelled', async (f, instance) => {
        f.put('.github/skills/dude-local-old/SKILL.md', markdownFor('old', 'The original workspace.'));
        const agentsDir = path.join(f.root, '.github/agents');
        fs.mkdirSync(agentsDir);
        const hold = holdProjectScan(t, agentsDir);
        const first = call(instance.url, { path: '/api/packs' });
        await hold.reaching;
        const old = instance.packRead;
        instance.readInput = { root: next.root };
        const second = call(instance.url, { path: '/api/packs' });
        await untilTrue(() => old.controller.signal.aborted, 'the replaced root\'s read to be cancelled');
        hold.release();
        const [abandoned, current] = await Promise.all([first, second]);
        assert.equal(abandoned.status, 503, 'the cancelled read delivers nothing');
        assert.equal((await abandoned.json()).error, 'packs_unavailable');
        assert.equal(current.status, 200);
        const body = await current.json();
        assert.deepEqual(body.project.items.map(/** @param {any} item */ item => item.key), ['project:skill:dude-local-next']);
        assert.deepEqual(hold.opened.filter(file => file.startsWith(f.root) && file !== agentsDir), [],
          'the old workspace\'s scan read nothing after the replacement');
      });
    } finally { next.cleanup(); }
  });

  await t.test('closing the Canvas cancels the scan and the held request gets the fixed lifetime refusal', async t => {
    await withProject('project-close', async (f, instance) => {
      f.put('.github/skills/dude-local-x/SKILL.md', markdownFor('x', 'Fine.'));
      const agentsDir = path.join(f.root, '.github/agents');
      fs.mkdirSync(agentsDir);
      const hold = holdProjectScan(t, agentsDir);
      // A non-pooled request, so close does not also wait on an idle keep-alive socket.
      const ended = new Promise((resolve, reject) => {
        const request = http.request(new URL('/api/packs', instance.url), { agent: false }, response => {
          const chunks = /** @type {Buffer[]} */ ([]);
          response.on('data', chunk => chunks.push(chunk));
          response.on('end', () => resolve({ status: response.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
        });
        request.on('error', reject);
        request.end();
      });
      await hold.reaching;
      const closing = closeInstance('project-close');
      hold.release();
      const response = /** @type {{status: number, text: string}} */ (await ended);
      assert.equal(response.status, 503);
      assert.equal(JSON.parse(response.text).error, 'packs_unavailable');
      assert.equal(await closing, true);
      assert.deepEqual(hold.opened, [agentsDir], 'the scan listed no other folder after the close');
      assert.equal(instance.server.listening, false);
    });
  });
});

test('T003 the coalesced read settles only after the pack reader tree has stopped, even when the project scan ends first', { timeout: 30_000 }, async t => {
  // Close and a replacement read both wait on this promise to know the reader's
  // process tree and temporary root are gone. A scan that notices a cancellation
  // within milliseconds must never let it settle before the bounded stop finishes.
  const f = projectFixture();
  const listener = await silentGitListener(t);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  stallCatalog(f, listener.url('git'));
  const instance = await openInstance('project-settles-last', () => {}, { complete: true }, { root: f.root });
  let tree = /** @type {ProcessRow[]} */ ([]);
  try {
    f.put('.github/skills/dude-local-x/SKILL.md', markdownFor('x', 'Fine.'));
    const agentsDir = path.join(f.root, '.github/agents');
    fs.mkdirSync(agentsDir);
    const hold = holdProjectScan(t, agentsDir);
    const controller = new AbortController();
    /** @type {() => void} */ let closed = () => {};
    const disconnected = new Promise(resolve => { closed = () => resolve(undefined); });
    instance.server.once('request', (_, res) => res.once('close', closed));
    const reading = call(instance.url, { path: DISCOVER, signal: controller.signal }).catch(error => error);
    await hold.reaching;
    await listener.connected();
    tree = await readerTree(spy.readers()[0]?.child.pid);
    const inflight = instance.catalogRead.promise;
    /** @type {{open: number, readerExited: boolean, scratch: string[]} | null} */
    let atSettle = null;
    const settled = inflight.then(() => 'resolved', () => 'rejected').then(outcome => {
      atSettle = { open: listener.open, readerExited: spy.readers()[0]?.exitedAt !== null, scratch: fs.readdirSync(f.scratch) };
      return outcome;
    });
    controller.abort();
    assert.ok((await reading) instanceof Error);
    await disconnected;
    // The scan resumes into the cancellation and ends at once; the reader's tree stop takes longer.
    hold.release();
    assert.equal(await settled, 'rejected');
    const stopped = /** @type {{open: number, readerExited: boolean, scratch: string[]}} */ (atSettle);
    assert.deepEqual({ open: stopped.open, readerExited: stopped.readerExited }, { open: 0, readerExited: true },
      'the combined read outlived neither the stalled Git connection nor the reader process');
    await assertTreeStops({ t, spy, kills, trees: [tree], scratch: stopped.scratch });
    assert.equal(spy.readers().length, 1);
  } finally {
    t.mock.restoreAll();
    await closeInstance('project-settles-last');
    await stopRecorded(tree);
    f.cleanup();
  }
});

test('T003 a pack read that fails for any reason but cancellation stops the project scan and is answered once the scan has stopped', async t => {
  // The pack read can reject for a reason that is not a cancellation. Its failure
  // discards the whole result, so the sibling scan has nothing left to produce:
  // it must stop at once, not run to the end while the 503 waits for it.
  const f = projectFixture();
  const instance = await openInstance('project-pack-failure', () => {}, { complete: true }, { root: f.root });
  try {
    // Enough artifacts that a scan which kept going would read on, visibly.
    for (let index = 0; index < 30; index += 1) {
      f.put(`.github/skills/dude-local-w${String(index).padStart(2, '0')}/SKILL.md`, markdownFor('w', 'Fine.'));
      f.put(`.github/skills/dude-local-w${String(index).padStart(2, '0')}/refs/a.md`);
    }
    f.put('.github/agents/dude-local-wa.agent.md', markdownFor('wa', 'Fine.'));
    // The scan parks at its first filesystem call, the workspace root's identity,
    // and only the test opens that gate. Every call under the workspace and every
    // folder it lists is recorded.
    const lstat = fs.promises.lstat, opendir = fs.promises.opendir;
    /** @type {string[]} */
    const listed = [];
    let underRoot = 0;
    /** @type {() => void} */ let reached = () => {};
    /** @type {() => void} */ let release = () => {};
    const reaching = new Promise(resolve => { reached = () => resolve(undefined); });
    const gate = new Promise(resolve => { release = () => resolve(undefined); });
    let parked = false;
    t.mock.method(fs.promises, 'lstat', /** @this {any} */ async function (file, ...rest) {
      if (path.resolve(String(file)).startsWith(f.root)) underRoot += 1;
      if (!parked && path.resolve(String(file)) === f.root && rest[0]?.bigint === true) {
        parked = true;
        reached();
        await gate;
      }
      return lstat.call(this, file, ...rest);
    });
    t.mock.method(fs.promises, 'opendir', /** @this {any} */ async function (file, ...rest) {
      if (path.resolve(String(file)).startsWith(f.root)) underRoot += 1;
      listed.push(path.resolve(String(file)));
      return opendir.call(this, file, ...rest);
    });
    // The pack reader's own hashing fails, which rejects `readPacks` for a
    // defect and not for a cancellation. Nothing else is touched.
    /** @type {Error[]} */
    const injected = [];
    const hash = nodeCrypto.createHash;
    t.mock.method(nodeCrypto, 'createHash', /** @this {any} */ function (...args) {
      if (/[\\/]lib[\\/]packs\.mjs/.test(new Error().stack ?? '')) {
        const failure = new Error('injected pack read defect');
        injected.push(failure);
        throw failure;
      }
      return hash.apply(this, args);
    });
    syncBuiltinESMExports();

    const pending = call(instance.url, { path: '/api/packs' });
    await reaching;
    await untilTrue(() => injected.length === 1, 'the pack read to fail');
    const inflight = instance.packRead.promise;
    assert.equal(instance.signal.aborted, false, 'the Canvas lifetime did not end');
    assert.equal(instance.packRead.controller.signal.aborted, false, 'no reader left: this is not a cancellation');
    // The combined read still waits for the scan itself to stop, so the pack
    // reader's resources are never abandoned; only the scan's remaining work goes.
    let settled = false;
    void inflight.then(() => { settled = true; }, () => { settled = true; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(settled, false, 'the combined read settles only once the scan has settled');
    release();
    const response = await pending;
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: 'packs_unavailable', message: 'The pack read was cancelled or became unavailable.' });
    assert.deepEqual(listed, [], 'the stopped scan listed no folder and read no artifact');
    assert.equal(underRoot, 1, 'after the failure the scan started no filesystem call but the one already in flight');
    assert.equal(injected.length, 1, 'one pack read failed once');
    await untilTrue(() => instance.packRead === null, 'the failed read to be forgotten');

    // Nothing is left behind: the next read is whole and fresh.
    t.mock.restoreAll();
    syncBuiltinESMExports();
    const next = await readPacksRoute(instance);
    assert.equal(next.project.items.length, 31);
    assert.equal(next.project.coverage.state, 'current');
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    await closeInstance('project-pack-failure');
    f.cleanup();
  }
});

test('T003 a project read failure is its own coverage and leaves packs readable, and a pack failure hides no project rows', async t => {
  await t.test('an unexpected defect becomes project_unavailable, is logged without detail, and keeps the packs', async t => {
    const { lines, log } = recorder();
    const f = projectFixture();
    const instance = await openInstance('project-defect', log, { complete: true }, { root: f.root });
    try {
      f.put('.github/skills/dude-local-x/SKILL.md', markdownFor('x', 'Fine.'));
      const before = await readPacksRoute(instance);
      assert.equal(before.project.coverage.state, 'current');
      const skillsDir = path.join(f.root, '.github/skills');
      const opendir = fs.promises.opendir;
      t.mock.method(fs.promises, 'opendir', /** @this {any} */ async function (file, ...rest) {
        if (path.resolve(String(file)) === skillsDir) throw new Error(`defect with private detail ${file}`);
        return opendir.call(this, file, ...rest);
      });
      const failed = await readPacksRoute(instance);
      assert.deepEqual(failed.project, { coverage: { state: 'unavailable', reason: 'project_unavailable',
        message: 'The project agent and skill read failed. Reload to try again.' }, items: null });
      assert.deepEqual(packAuthority(failed), packAuthority(before), 'installed packs and the catalog are intact');
      assert.deepEqual(lines.filter(line => line.includes('project agent and skill read')),
        ['Dude canvas project-defect: the project agent and skill read failed (Error).'], 'logged once, by class only');
      assert.equal(lines.join('\n').includes('private detail'), false);
      t.mock.restoreAll();
      assert.equal((await readPacksRoute(instance)).project.coverage.state, 'current', 'the next read recovers');
    } finally {
      t.mock.restoreAll();
      await closeInstance('project-defect');
      f.cleanup();
    }
  });

  await t.test('a filesystem failure on a collection is project_unreadable and keeps the packs', async t => {
    await withProject('project-eio', async (f, instance) => {
      f.put('.github/skills/dude-local-x/SKILL.md', markdownFor('x', 'Fine.'));
      const before = await readPacksRoute(instance);
      const agentsDir = path.join(f.root, '.github/agents');
      fs.mkdirSync(agentsDir);
      const opendir = fs.promises.opendir;
      t.mock.method(fs.promises, 'opendir', /** @this {any} */ async function (file, ...rest) {
        if (path.resolve(String(file)) === agentsDir) throw Object.assign(new Error(`EIO: i/o error, scandir '${file}'`), { code: 'EIO' });
        return opendir.call(this, file, ...rest);
      });
      const failed = await readPacksRoute(instance);
      t.mock.restoreAll();
      assert.deepEqual(failed.project, { coverage: { state: 'unavailable', reason: 'project_unreadable',
        message: '.github/agents could not be read (EIO).' }, items: null });
      assert.equal(JSON.stringify(failed).includes(f.root), false, 'no absolute path or system message is returned');
      assert.deepEqual(packAuthority(failed), packAuthority(before));
    });
  });

  await t.test('an unreadable installed profile leaves the project rows, which never depend on it', async () => {
    await withProject('project-no-profile', async (f, instance) => {
      f.put('.github/skills/dude-local-x/SKILL.md', markdownFor('x', 'Fine.'));
      fs.writeFileSync(f.profilePath, '# Profile\n\n```json\nnot JSON\n```\n');
      const body = await readPacksRoute(instance);
      assert.equal(body.coverage.installed.state, 'unavailable');
      assert.equal(body.installed, null);
      assert.deepEqual(body.project.coverage, { state: 'current', reason: null, message: null });
      assert.deepEqual(body.project.items.map(/** @param {any} item */ item => item.key), ['project:skill:dude-local-x']);
    });
  });
});

test('T003 one pack-plus-project read serves every coalesced subscriber and a finished read is never cached', async t => {
  await withProject('project-coalesce', async (f, instance) => {
    f.put('.github/skills/dude-local-x/SKILL.md', markdownFor('x', 'Fine.'));
    const agentsDir = path.join(f.root, '.github/agents'), skillsDir = path.join(f.root, '.github/skills');
    fs.mkdirSync(agentsDir);
    const hold = holdProjectScan(t, agentsDir);
    let requests = 0, joined = () => {};
    const everyoneJoined = new Promise(resolve => { joined = () => resolve(undefined); });
    instance.server.on('request', (req) => { if (req.url === '/api/packs' && ++requests === 3) joined(); });
    const leaving = new AbortController();
    const first = call(instance.url, { path: '/api/packs' });
    await hold.reaching;
    const second = call(instance.url, { path: '/api/packs' });
    const third = call(instance.url, { path: '/api/packs', signal: leaving.signal }).catch(error => error);
    await everyoneJoined;
    assert.equal(instance.packRead.readers, 3, 'three subscribers share one in-flight read');
    leaving.abort();
    assert.ok((await third) instanceof Error);
    await untilTrue(() => instance.packRead.readers === 2, 'one reader to disconnect');
    assert.equal(instance.packRead.controller.signal.aborted, false, 'another live reader keeps the scan');
    hold.release();
    const [a, b] = await Promise.all([first, second].map(async pending => (await pending).json()));
    assert.deepEqual(a.project, b.project);
    assert.deepEqual(a.project.items.map(/** @param {any} item */ item => item.key), ['project:skill:dude-local-x']);
    assert.deepEqual([hold.opened.filter(file => file === agentsDir).length, hold.opened.filter(file => file === skillsDir).length], [1, 1],
      'one scan, not one per subscriber');
    // A completed read is not a cache: the next read scans again and sees a change at once.
    f.put('.github/skills/dude-local-y/SKILL.md', markdownFor('y', 'Added after the first read.'));
    const next = await readPacksRoute(instance);
    assert.deepEqual(next.project.items.map(/** @param {any} item */ item => item.key), ['project:skill:dude-local-x', 'project:skill:dude-local-y']);
    assert.deepEqual([hold.opened.filter(file => file === agentsDir).length, hold.opened.filter(file => file === skillsDir).length], [2, 2]);
  });
});

test('T003 the project scan starts no process, makes no network request, opens no watcher and writes nothing', async t => {
  const f = projectFixture();
  // A real loopback listener only so the spies below can be shown to observe real traffic.
  const server = http.createServer((_, response) => response.end('ok'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  try {
    f.put('.github/skills/dude-local-imported/SKILL.md', markdownFor('imported', 'Imported skill.'));
    f.put('.github/skills/dude-local-imported/refs/deep/file.md');
    f.put('.github/agents/dude-local-imported.agent.md', markdownFor('Imported', 'Imported agent.'));
    f.put('.github/agents/dude-local-imported.support/NOTICE');
    f.put('.github/skills/dude-local-bad/SKILL.md', '---\nname: x\ndescription: |\n  block\n---\n');
    const before = snapshotFiles(f.root);
    const mutators = [
      ...['writeFile', 'appendFile', 'mkdir', 'mkdtemp', 'rm', 'rmdir', 'rename', 'copyFile', 'cp', 'symlink', 'link', 'unlink',
        'truncate', 'chmod', 'chown', 'utimes', 'lutimes'].map(name => /** @type {[string, any, string]} */ ([`promises.${name}`, fs.promises, name])),
      ...['writeFileSync', 'appendFileSync', 'mkdirSync', 'mkdtempSync', 'rmSync', 'rmdirSync', 'renameSync', 'copyFileSync', 'cpSync',
        'symlinkSync', 'linkSync', 'unlinkSync', 'truncateSync', 'chmodSync', 'chownSync', 'utimesSync', 'writeSync', 'watch', 'watchFile']
        .map(name => /** @type {[string, any, string]} */ ([name, fs, name])),
    ].filter(([, owner, name]) => typeof owner[name] === 'function')
      .map(([label, owner, name]) => /** @type {[string, any]} */ ([label, t.mock.method(owner, name)]));
    const spawns = t.mock.method(childProcess.ChildProcess.prototype, 'spawn');
    const syncLaunches = ['spawnSync', 'execSync', 'execFileSync'].map(name => t.mock.method(childProcess, name));
    syncBuiltinESMExports();
    const connects = t.mock.method(net.Socket.prototype, 'connect');
    const fetches = t.mock.method(globalThis, 'fetch');
    const requests = ['request', 'get'].map(name => t.mock.method(http, name));
    // Every open is read-only: no write, append, truncate, create or exclusive flag.
    const forbidden = fs.constants.O_WRONLY | fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_APPEND | fs.constants.O_TRUNC | fs.constants.O_EXCL;
    const openFlags = /** @type {unknown[]} */ ([]);
    const open = fs.promises.open;
    t.mock.method(fs.promises, 'open', /** @this {any} */ function (file, flags, ...rest) {
      openFlags.push(flags);
      return open.call(this, file, flags, ...rest);
    });

    const result = await readProjectArtifacts(f.root, new AbortController().signal);
    assert.deepEqual(result.items?.map(item => item.key),
      ['project:skill:dude-local-bad', 'project:agent:dude-local-imported', 'project:skill:dude-local-imported']);
    assert.equal(openFlags.length, 3, 'one open per entrypoint');
    for (const flags of openFlags) {
      assert.equal(typeof flags, 'number');
      assert.equal(/** @type {number} */ (flags) & forbidden, 0, `open flags ${flags} are read-only`);
    }
    assert.deepEqual(mutators.filter(([, spy]) => spy.mock.callCount() > 0).map(([label]) => label), [], 'nothing is written or watched');
    assert.equal(spawns.mock.callCount() + syncLaunches.reduce((sum, spy) => sum + spy.mock.callCount(), 0), 0, 'no process starts');
    assert.equal(connects.mock.callCount() + fetches.mock.callCount() + requests.reduce((sum, spy) => sum + spy.mock.callCount(), 0), 0,
      'no network request or connection is made');
    assert.deepEqual(snapshotFiles(f.root), before);

    // Sensitivity: the same spies observe a real launch, request, connection and write.
    childProcess.execFileSync(process.execPath, ['-e', '']);
    await new Promise((resolve, reject) => childProcess.execFile(process.execPath, ['-e', ''], error => (error ? reject(error) : resolve(undefined))));
    assert.equal(syncLaunches[2].mock.callCount(), 1);
    assert.equal(spawns.mock.callCount(), 1);
    assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), 'ok');
    await new Promise(resolve => http.get(`http://127.0.0.1:${port}/`, response => { response.resume(); response.on('end', () => resolve(undefined)); }));
    assert.equal(fetches.mock.callCount(), 1);
    assert.equal(requests[1].mock.callCount(), 1);
    assert.ok(connects.mock.callCount() > 0);
    fs.writeFileSync(path.join(f.temporary, 'sensitivity'), 'x');
    assert.equal(mutators.find(([label]) => label === 'writeFileSync')?.[1].mock.callCount(), 1);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    server.closeAllConnections();
    await new Promise(resolve => server.close(() => resolve(undefined)));
    f.cleanup();
  }
});

test('T003 the project reader has no process, network, timer, watcher, write or cache dependency and one read-only open', () => {
  const entry = fileURLToPath(new URL('./lib/project-artifacts.mjs', import.meta.url));
  /** @type {Map<string, {source: string, specifiers: string[]}>} */
  const graph = new Map();
  /** @param {string} file */
  const visit = file => {
    if (graph.has(file)) return;
    const source = fs.readFileSync(file, 'utf8');
    const specifiers = [...source.matchAll(/^import\s(?:[^;]*?\sfrom\s)?'([^']+)';/gm)].map(match => match[1]);
    graph.set(file, { source, specifiers });
    for (const specifier of specifiers) {
      if (specifier.startsWith('.')) visit(path.resolve(path.dirname(file), specifier));
    }
  };
  visit(entry);
  const modules = [...graph.keys()].map(file => path.relative(path.resolve(EXTENSION_SOURCE_ROOT, '../..'), file).replace(/\\/g, '/'));
  for (const reused of ['skills/dude-engine/lib/feature-identity.mjs', 'skills/dude-engine/lib/ownership.mjs',
    'skills/dude-engine/lib/workspace-paths.mjs']) {
    assert.ok(modules.includes(reused), `the project reader reuses ${reused}`);
  }
  assert.deepEqual(modules.filter(file => /dude-compose|dude-bundle|packs\.mjs|catalog-reader|projection\.mjs|needs-you\.mjs|review\.mjs|canvas-server/.test(file)), [],
    'it neither reads packs nor depends on the provider or the server');
  const specifiers = [...graph.values()].flatMap(module => module.specifiers);
  assert.deepEqual(specifiers.filter(specifier => /^(?:node:)?(?:child_process|cluster|dgram|dns|http|http2|https|inspector|net|tls|worker_threads)(?:\/|$)/.test(specifier)), []);
  const code = /** @type {{source: string}} */ (graph.get(entry)).source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.equal(code.match(/\b(?:import|require|fetch)\s*\(|\bprocess\.|\bset(?:Timeout|Interval|Immediate)\s*\(|\.(?:write|append|mkdir|mkdtemp|rm|rename|unlink|copy|cp|symlink|link|chmod|chown|utimes|truncate|watch)\w*\s*\(/g), null);
  const opens = code.match(/\.open\([^)]*\)/g) ?? [];
  assert.equal(opens.length, 1, 'exactly one open');
  assert.match(opens[0], /O_RDONLY/);
  assert.doesNotMatch(opens[0], /O_(?:WRONLY|RDWR|CREAT|APPEND|TRUNC|EXCL)|'[wa]/);
  assert.equal(code.match(/^(?:let|var)\s|\bnew (?:Map|Set|WeakMap|WeakSet)\b|\bglobalThis\b/gm), null, 'no module state that could become a cache');
  assert.equal(code.includes('readFile'), false, 'no whole-file read');
  assert.equal(code.includes('localeCompare'), false, 'ordering is locale-independent');
});

test('T003 the project projection adds no endpoint and no key-to-path resolution', async () => {
  await withProject('project-routes', async (f, instance) => {
    f.put('.github/skills/dude-local-x/SKILL.md', markdownFor('x', 'Fine.'));
    const host = new URL(instance.url).host;
    const key = 'project:skill:dude-local-x';
    for (const route of ['/api/project', '/api/projects', '/api/project/artifacts', '/api/project-artifacts', '/api/artifacts',
      '/api/packs/project', `/api/packs/${key}`, `/api/packs/project/${key}`, `/api/project-artifacts?key=${key}`,
      `/api/packs?key=${key}`, '/api/packs?path=.github/skills/dude-local-x', '/api/packs?project=1', '/api/imports/project']) {
      for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
        assert.equal(await rawStatus(instance.server, { path: route, method, headers: { host, origin: instance.url.replace(/\/$/, '') } }), 404, `${method} ${route}`);
      }
    }
    const body = await readPacksRoute(instance);
    assert.deepEqual(body.project.items.map(/** @param {any} item */ item => item.key), [key]);
    const text = JSON.stringify(body);
    assert.equal(text.includes(f.root), false, 'no absolute workspace path is disclosed');
    assert.equal(text.includes(f.root.replace(/\\/g, '\\\\')), false);
    assert.equal(text.includes(os.tmpdir().replace(/\\/g, '\\\\')), false);
    assert.equal((await call(instance.url, { path: '/api/packs', method: 'POST', headers: { origin: new URL(instance.url).origin } })).status, 404);
  });
});

test('T003 an upper-range project of 256 artifacts and 128 files each is read complete; its cost and payload are measured', { timeout: 240_000 }, async t => {
  const f = projectFixture();
  const instance = await openInstance('project-upper-range', () => {}, { complete: true }, { root: f.root });
  try {
    const entry = markdownFor('x', 'Upper range artifact.');
    const longName = 'y'.repeat(64);
    const started = performance.now();
    let written = 0;
    for (let index = 0; index < 256; index += 1) {
      const id = String(index).padStart(3, '0');
      const skill = index % 2 === 0;
      const base = skill ? `.github/skills/dude-local-s${id}-${'x'.repeat(12)}` : `.github/agents/dude-local-a${id}-${'x'.repeat(12)}.support`;
      fs.mkdirSync(path.join(f.root, ...`${base}/references`.split('/')), { recursive: true });
      f.put(skill ? `${base}/SKILL.md` : `${base.replace(/\.support$/, '')}.agent.md`, entry);
      written += 1;
      for (let file = 1; file < 128; file += 1) {
        fs.writeFileSync(path.join(f.root, ...`${base}/references`.split('/'), `reference-${String(file).padStart(3, '0')}-${longName}.md`), 'r');
        written += 1;
      }
    }
    assert.equal(written, 256 * 128);
    t.diagnostic(`upper-range fixture: ${written} files in ${(performance.now() - started).toFixed(0)} ms`);

    const timings = [];
    /** @type {any} */ let scan;
    for (let run = 0; run < 3; run += 1) {
      const begun = performance.now();
      scan = await readProjectArtifacts(f.root, new AbortController().signal);
      timings.push(performance.now() - begun);
    }
    const stringified = JSON.stringify(scan);
    const bytes = Buffer.byteLength(stringified);
    t.diagnostic(`upper-range scan: ${timings.map(ms => `${ms.toFixed(0)} ms`).join(', ')} (min ${Math.min(...timings).toFixed(0)}, max ${Math.max(...timings).toFixed(0)}); projection payload ${(bytes / 1e6).toFixed(2)} MB`);
    assert.equal(scan.coverage.state, 'current');
    assert.equal(scan.items.length, 256);
    assert.ok(scan.items.every(/** @param {any} item */ item => item.files.state === 'complete' && item.files.count === 128 && item.files.paths.length === 128),
      'every file of every artifact is listed, none truncated');
    assert.ok(bytes > 4_000_000 && bytes < 6_000_000, `a payload of roughly 5 MB, not a smaller one: ${bytes} bytes`);
    assert.ok(Math.max(...timings) < 30_000, `the scan stayed well bounded: ${Math.max(...timings)} ms`);

    const requested = performance.now();
    // The explicit discovery includes the pack read, so the payload measure covers both.
    const response = await call(instance.url, { path: DISCOVER });
    const text = await response.text();
    const route = performance.now() - requested;
    t.diagnostic(`upper-range ${DISCOVER}: ${route.toFixed(0)} ms end to end for ${(Buffer.byteLength(text) / 1e6).toFixed(2)} MB (pack read included, one scan)`);
    assert.equal(response.status, 200);
    const body = JSON.parse(text);
    assert.deepEqual(body.project, scan, 'the route returns exactly the module read');
    assert.equal(body.coverage.catalog.state, 'current');
    assert.ok(route < 60_000);
  } finally {
    await closeInstance('project-upper-range');
    f.cleanup();
  }
});

/* ----------------------------------------------------------------------------
 * T008: the saved sources route, multi-source discovery and source-bound packs.
 *
 * Every GitHub case uses controlled offline acquisition. Compose reads a public
 * GitHub source over HTTPS from api.github.com and raw.githubusercontent.com,
 * in the reader process, and never runs Git for it. `offlineGitHub` writes a
 * small module into its fixture's own folder, and Node preloads it through
 * NODE_OPTIONS into every Node process the test starts, readers included. It
 * sends exactly those two origins to this file's loopback stand-in and refuses
 * any other address that is not loopback, so no case reaches a network and the
 * real reader, Compose and its checks run. The stand-in answers GitHub's REST
 * and raw forms from real local Git repositories, so trees, object IDs and
 * sizes are Git's own, and an unpublished repository is a 404, as GitHub
 * answers a missing or private one. Git itself keeps a catch-all rewrite of
 * https://github.com/ to a folder that does not exist, so a stray Git for a
 * GitHub address would fail offline too.
 * ------------------------------------------------------------------------- */

const SOURCES_ROUTE = '/api/packs/sources';
/** Where a test's preload sends GitHub requests, and the preload's own URL for a worker to import. */
const GITHUB_STAND_IN_ENV = 'DUDE_TEST_GITHUB_STAND_IN';
const GITHUB_PRELOAD_ENV = 'DUDE_TEST_GITHUB_PRELOAD';
/** The stand-in's answer that makes the preload stop its reader's thread, as a reader that no longer progresses. */
const GITHUB_HANG_HEADER = 'x-dude-test-hang';
const GITHUB_PRELOAD = [
  `const standIn = process.env.${GITHUB_STAND_IN_ENV};`,
  'if (standIn) {',
  '  const fetch = globalThis.fetch;',
  "  const loopback = new Set(['127.0.0.1', 'localhost', '[::1]']);",
  '  globalThis.fetch = async (input, init) => {',
  "    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);",
  "    const origin = url.origin === 'https://api.github.com' ? 'api' : url.origin === 'https://raw.githubusercontent.com' ? 'raw' : null;",
  '    if (!origin) {',
  '      if (loopback.has(url.hostname)) return fetch(input, init);',
  '      throw new TypeError(`offline fixture: ${url.origin} is not reachable`);',
  '    }',
  '    const response = await fetch(`${standIn}/${origin}${url.pathname}${url.search}`, init);',
  `    if (response.headers.has('${GITHUB_HANG_HEADER}')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);`,
  '    return response;',
  '  };',
  '}',
  '',
].join('\n');

/**
 * @typedef {{ mode: 'serve', directory: string, delayMs?: number } | { mode: 'hold' | 'hang' }
 *   | { mode: 'refuse', status: number, headers: Record<string, string> }
 *   | { mode: 'gate', released: Promise<void>, release: () => void, then: StandInRepository | undefined }} StandInRepository
 * @typedef {{ origin: string, repository: string, path: string, accept: string | null, authorization: string | null }} StandInRequest
 * @typedef {{ repositories: Map<string, StandInRepository>, requests: StandInRequest[],
 *   held: Set<import('node:http').ServerResponse>,
 *   records: Array<{ repository: string, acceptedAt: number, closedAt: number | null, answeredAt?: number | null }>,
 *   arrivals: Map<string, () => void>, onRequest: ((request: StandInRequest) => void) | null,
 *   remembered: Map<string, Promise<Buffer | null>> | null }} StandInWorld
 */
/** Each offline GitHub fixture's world, by the token its preload names. @type {Map<string, StandInWorld>} */
const gitHubWorlds = new Map();
/** What a refusing repository's body says, as GitHub's error descriptions do; no Canvas answer may repeat it. */
const GITHUB_PROVIDER_TEXT = 'Bad credentials or API rate limit exceeded: planted provider text';
// Taken before any test mocks execFile, so the stand-in's own Git calls are never a test's to see.
const standInExecFile = childProcess.execFile;
/** @param {string} directory @param {string[]} args @returns {Promise<Buffer | null>} */
function standInGit(directory, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_TRACE')));
  return new Promise(resolve => {
    standInExecFile('git', args, { cwd: directory, encoding: 'buffer', windowsHide: true, maxBuffer: 64 * 1024 * 1024, env },
      (error, stdout) => resolve(error ? null : stdout));
  });
}
/**
 * Answer one GitHub request from the world its path names, as GitHub would: the
 * SHA media type for a commit lookup, JSON for commit and tree objects, raw bytes
 * at a commit, and a 404 for anything unpublished.
 * @param {import('node:http').IncomingMessage} request @param {import('node:http').ServerResponse} response
 */
async function answerGitHub(request, response) {
  const url = new URL(request.url ?? '/', 'http://stand-in');
  const [, token = '', origin = '', ...rest] = url.pathname.split('/');
  const world = gitHubWorlds.get(token);
  /** @param {number} status @param {string | Buffer} body @param {string} [type] */
  const send = (status, body, type = 'application/json; charset=utf-8') => {
    response.writeHead(status, { 'content-type': type });
    response.end(body);
  };
  const notFound = () => send(404, JSON.stringify({ message: 'Not Found' }));
  const parts = origin === 'api' && rest[0] === 'repos' ? rest.slice(1) : origin === 'raw' ? rest : null;
  if (!world || !parts || parts.length < 3) return notFound();
  const segments = parts.map(part => decodeURIComponent(part));
  const repository = `${segments[0]}/${segments[1]}`.toLowerCase();
  world.requests.push({ origin, repository, path: `${url.pathname.slice(token.length + 1)}${url.search}`,
    accept: request.headers.accept ?? null, authorization: request.headers.authorization ?? null });
  // A test's look at what the reader holds while it waits for this answer.
  world.onRequest?.(/** @type {StandInRequest} */ (world.requests.at(-1)));
  let published = world.repositories.get(repository);
  if (published?.mode === 'gate') {
    // Connected and unanswered until the test releases the repository, then answered as it is by then. A reader
    // that went away meanwhile is answered nothing. `answeredAt` is when the whole answer was handed to the reader.
    const record = { repository, acceptedAt: performance.now(), closedAt: /** @type {number | null} */ (null),
      answeredAt: /** @type {number | null} */ (null) };
    world.records.push(record);
    world.held.add(response);
    response.once('close', () => { record.closedAt = performance.now(); world.held.delete(response); });
    response.once('finish', () => { record.answeredAt = performance.now(); });
    world.arrivals.get(repository)?.();
    await published.released;
    if (!world.held.delete(response) || response.destroyed) return undefined;
    published = world.repositories.get(repository);
  }
  if (!published) return notFound();
  if (published.mode === 'refuse') {
    response.writeHead(published.status, { 'content-type': 'application/json; charset=utf-8', ...published.headers });
    response.end(JSON.stringify({ message: GITHUB_PROVIDER_TEXT, documentation_url: 'https://docs.github.com/rest' }));
    return undefined;
  }
  if (published.mode !== 'serve') {
    const record = { repository, acceptedAt: performance.now(), closedAt: /** @type {number | null} */ (null) };
    world.records.push(record);
    world.held.add(response);
    response.once('close', () => { record.closedAt = performance.now(); world.held.delete(response); });
    world.arrivals.get(repository)?.();
    if (published.mode === 'hang') {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8', [GITHUB_HANG_HEADER]: '1' });
      response.flushHeaders();
    }
    return undefined;
  }
  const tail = segments.slice(2);
  if (published.delayMs) await new Promise(resolve => setTimeout(resolve, published.delayMs));
  const { directory } = published;
  // Asked again, a remembered answer comes from memory, in about a millisecond (see `remember`).
  const git = (/** @type {string[]} */ ...args) => {
    const key = JSON.stringify([directory, args]);
    const answer = world.remembered?.get(key) ?? standInGit(directory, args);
    world.remembered?.set(key, answer);
    return answer;
  };
  const objectId = (/** @type {string | undefined} */ value) => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
  if (origin === 'raw') {
    const [commit, ...file] = tail;
    const bytes = objectId(commit) && file.length ? await git('cat-file', 'blob', `${commit}:${file.join('/')}`) : null;
    return bytes ? send(200, bytes, 'text/plain; charset=utf-8') : notFound();
  }
  if (tail[0] === 'commits' && tail.length > 1) {
    if (request.headers.accept !== 'application/vnd.github.sha') return send(415, JSON.stringify({ message: 'Unsupported media type' }));
    const commit = await git('rev-parse', '--verify', '--quiet', `${tail.slice(1).join('/')}^{commit}`);
    return commit ? send(200, commit.toString('latin1').trim(), 'text/plain; charset=utf-8')
      : send(422, JSON.stringify({ message: `No commit found for SHA: ${tail.slice(1).join('/')}` }));
  }
  if (tail[0] === 'git' && tail[1] === 'commits' && tail.length === 3 && objectId(tail[2])) {
    const type = await git('cat-file', '-t', tail[2]);
    const tree = type?.toString('latin1').trim() === 'commit' ? await git('rev-parse', `${tail[2]}^{tree}`) : null;
    return tree ? send(200, JSON.stringify({ sha: tail[2], tree: { sha: tree.toString('latin1').trim() } })) : notFound();
  }
  if (tail[0] === 'git' && tail[1] === 'trees' && tail.length === 3 && objectId(tail[2])) {
    const recursive = url.searchParams.get('recursive') === '1';
    const type = await git('cat-file', '-t', tail[2]);
    const listed = type?.toString('latin1').trim() === 'tree'
      ? await git('ls-tree', '-z', '-l', ...(recursive ? ['-r', '-t'] : []), tail[2]) : null;
    if (!listed) return notFound();
    const tree = listed.toString('utf8').split('\0').filter(Boolean).map(line => {
      const [, mode, kind, sha, size, file] = /** @type {RegExpExecArray} */ (/^(\d{6}) (\w+) ([0-9a-f]{40}) +(-|\d+)\t(.*)$/s.exec(line));
      return { path: file, mode, type: kind, sha, ...(size === '-' ? {} : { size: Number(size) }) };
    });
    return send(200, JSON.stringify({ sha: tail[2], tree, truncated: false }));
  }
  return notFound();
}
/**
 * Add one `--import` preload to NODE_OPTIONS, and return what takes exactly that
 * one out again, whatever was added or removed after it.
 * @param {string} preload
 */
function preloadIntoChildren(preload) {
  const flag = `--import=${pathToFileURL(preload).href}`;
  process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, flag].filter(Boolean).join(' ');
  return () => {
    const rest = (process.env.NODE_OPTIONS ?? '').split(' ').filter(part => part && part !== flag).join(' ');
    if (rest) process.env.NODE_OPTIONS = rest;
    else delete process.env.NODE_OPTIONS;
  };
}

/**
 * Offline GitHub for one test: repositories it publishes are served, every other
 * one is a 404, and one it holds or hangs stalls. `hold` accepts a request and
 * never answers, as a network that stalls: the reader's own request bound ends
 * that read. `hang` answers in a way that stops the reader's thread, so only the
 * reader's owner can end it, at its deadline or by cancellation.
 * @param {import('node:test').TestContext} t
 * @param {ReturnType<typeof packFixture>} fixture
 */
function offlineGitHub(t, fixture) {
  const base = path.join(fixture.temporary, 'github');
  fs.mkdirSync(base);
  const config = path.join(base, 'gitconfig');
  const nowhere = pathToFileURL(path.join(base, 'unpublished')).href;
  let extra = '';
  const write = () => fs.writeFileSync(config, `[url ${JSON.stringify(`${nowhere}/`)}]\n\tinsteadOf = https://github.com/\n${extra}`);
  write();
  const token = randomUUID();
  /** @type {StandInWorld} */
  const world = { repositories: new Map(), requests: [], held: new Set(), records: [], arrivals: new Map(), onRequest: null,
    remembered: null };
  gitHubWorlds.set(token, world);
  const preload = path.join(base, 'github-stand-in.mjs');
  fs.writeFileSync(preload, GITHUB_PRELOAD);
  const saved = Object.fromEntries(['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', GITHUB_STAND_IN_ENV, GITHUB_PRELOAD_ENV]
    .map(key => [key, process.env[key]]));
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1',
    [GITHUB_STAND_IN_ENV]: `${GITHUB_STAND_IN}/${token}`, [GITHUB_PRELOAD_ENV]: pathToFileURL(preload).href });
  const unload = preloadIntoChildren(preload);
  t.after(() => {
    gitHubWorlds.delete(token);
    for (const response of world.held) response.destroy();
    unload();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  /** @param {string} repository @param {'hold' | 'hang'} mode */
  const stall = (repository, mode) => world.repositories.set(repository.toLowerCase(), { mode });
  let sequence = 0;
  return {
    config,
    /** Every request the stand-in received, in order. */
    requests: world.requests,
    /** Stalled requests still held open by a live reader. */
    get open() { return world.held.size; },
    /** When each stalled request arrived and closed. */
    records: world.records,
    /**
     * Publish a repository that holds the packs `names`; it is what
     * https://github.com/<repository> serves. They are at its root, where a saved
     * source reads them as given, or in `folder`, such as the `packs` catalog
     * folder a bundle upstream is read at. `files` overrides or adds files before
     * the one commit.
     * @param {string} repository `owner/repo`
     * @param {string[]} names
     * @param {{ branch?: string, files?: Record<string, string>, folder?: string }} [options]
     */
    publish(repository, names, { branch = 'main', files = {}, folder = '' } = {}) {
      const directory = path.join(base, `repository-${++sequence}`);
      fs.mkdirSync(directory);
      const git = (/** @type {string[]} */ ...args) => {
        const result = spawnSync('git', args, { cwd: directory, encoding: 'utf8' });
        assert.equal(result.status, 0, result.stderr || result.stdout);
        return result.stdout.trim();
      };
      git('init', '-q', '-b', branch);
      fixture.catalog(names, path.join(directory, ...folder.split('/').filter(Boolean)));
      for (const [relative, content] of Object.entries({ 'README.md': 'A pack source fixture.\n', ...files })) {
        const target = path.join(directory, ...relative.split('/'));
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content);
      }
      git('add', '-A');
      git('-c', 'user.email=fixture@example.test', '-c', 'user.name=Canvas Fixture', 'commit', '-qm', 'catalog fixture');
      world.repositories.set(repository.toLowerCase(), { mode: 'serve', directory });
      return { url: `https://github.com/${repository}`, directory, git, commit: () => git('rev-parse', 'HEAD') };
    },
    /** Accept every request for a repository and never answer it. @param {string} repository */
    hold: (/** @type {string} */ repository) => stall(repository, 'hold'),
    /** Answer a repository's first request in a way that stops the reader's thread. @param {string} repository */
    hang: (/** @type {string} */ repository) => stall(repository, 'hang'),
    /**
     * Keep every request for a repository connected and unanswered until `release`, which answers each one, and
     * every later one, as the repository was published or refused before its gate. @param {string} repository
     */
    gate(repository) {
      const key = repository.toLowerCase();
      /** @type {() => void} */
      let release = () => {};
      const released = new Promise(resolve => { release = () => resolve(undefined); });
      world.repositories.set(key, { mode: 'gate', released, release, then: world.repositories.get(key) });
    },
    /** Open a gated repository: its waiting requests are answered now. @param {string} repository */
    release(repository) {
      const key = repository.toLowerCase();
      const gated = world.repositories.get(key);
      assert.equal(gated?.mode, 'gate', 'only a gated repository is released');
      const { then, release } = /** @type {{ then: StandInRepository | undefined, release: () => void }} */ (gated);
      if (then) world.repositories.set(key, then);
      else world.repositories.delete(key);
      release();
    },
    /** Answer every request for a published repository only after `delayMs`. @param {string} repository @param {number} delayMs */
    slow(repository, delayMs) {
      const published = world.repositories.get(repository.toLowerCase());
      assert.equal(published?.mode, 'serve', 'only a published repository answers slowly');
      world.repositories.set(repository.toLowerCase(), { .../** @type {{ mode: 'serve', directory: string }} */ (published), delayMs });
    },
    /** Answer a repository as GitHub answers one that is private or missing. @param {string} repository */
    unpublish: (/** @type {string} */ repository) => { world.repositories.delete(repository.toLowerCase()); },
    /**
     * Answer every request for a repository with `status` and `headers`, and a body
     * holding GitHub-style provider text, as GitHub refuses a rate-limited or
     * rejected read. @param {string} repository @param {number} status @param {Record<string, string>} [headers]
     */
    refuse: (/** @type {string} */ repository, /** @type {number} */ status, /** @type {Record<string, string>} */ headers = {}) => {
      world.repositories.set(repository.toLowerCase(), { mode: 'refuse', status, headers });
    },
    /** Run `handler` as each request arrives, before it is answered. @param {((request: StandInRequest) => void) | null} handler */
    onRequest: (/** @type {((request: StandInRequest) => void) | null} */ handler) => { world.onRequest = handler; },
    /**
     * From now on, keep every answer the stand-in reads from Git, and answer the same request again from memory, in
     * about a millisecond, as a fast GitHub would. Published repositories never change, so a kept answer stays true.
     */
    remember() { world.remembered ??= new Map(); },
    /** Resolves when a request for a stalled repository first arrives. @param {string} repository */
    connected(repository) {
      const name = repository.toLowerCase();
      if (world.records.some(record => record.repository === name)) return Promise.resolve();
      return new Promise(resolve => world.arrivals.set(name, () => { world.arrivals.delete(name); resolve(undefined); }));
    },
    /** How many requests named a repository. @param {string} repository */
    connections: (/** @type {string} */ repository) => world.requests.filter(request => request.repository === repository.toLowerCase()).length,
    /** Static Git configuration that stays in force. @param {string} text */
    append(text) {
      extra += text;
      write();
    },
  };
}

/** @param {ReturnType<typeof packFixture>} fixture */
const sourcesFile = fixture => path.join(fixture.root, PACK_SOURCES_PATH);
/** The raw-bytes revision the sources route compares: `absent`, or the file's hash. @param {ReturnType<typeof packFixture>} fixture */
const savedRevision = fixture => fs.existsSync(sourcesFile(fixture)) ? packRevision(fs.readFileSync(sourcesFile(fixture))) : 'absent';
/** @param {ReturnType<typeof packFixture>} fixture @param {any[]} entries */
function saveSources(fixture, entries) {
  fs.mkdirSync(path.dirname(sourcesFile(fixture)), { recursive: true });
  fs.writeFileSync(sourcesFile(fixture), serializePackSourcesDocument(entries));
  return savedRevision(fixture);
}
/** @param {string} repository `owner/repo` @param {string} [ref] */
const remoteEntry = (repository, ref = 'main') => ({ type: 'remote', repository: `https://github.com/${repository}`, ref });
/** @param {string} location */
const localEntry = location => ({ type: 'local', location });

/**
 * A folder of packs outside the workspace, which a saved source reads as given.
 * @param {ReturnType<typeof packFixture>} fixture @param {string} name @param {string[]} packs
 */
function localSource(fixture, name, packs) {
  const directory = path.join(fixture.temporary, name);
  fs.mkdirSync(directory, { recursive: true });
  fixture.catalog(packs, directory);
  return directory;
}

/** @param {Awaited<ReturnType<typeof packHttpFixture>>} f @param {unknown} body @param {Record<string, unknown>} [init] */
const postSources = (f, body, init = {}) => rawJson(f.instance.server, {
  path: SOURCES_ROUTE, method: 'POST',
  headers: { host: new URL(f.instance.url).host, origin: new URL(f.instance.url).origin, 'content-type': 'application/json' },
  body: JSON.stringify(body), ...init,
});
/** @param {Awaited<ReturnType<typeof packHttpFixture>>} f @param {ReturnType<typeof packFixture>} fixture @param {string} location @param {string} [ref] @param {string} [revision] */
const addSource = (f, fixture, location, ref, revision) => postSources(f,
  { op: 'add', location, ...(ref === undefined ? {} : { ref }), sourcesRevision: revision ?? savedRevision(fixture) });
/** @param {Awaited<ReturnType<typeof packHttpFixture>>} f @param {ReturnType<typeof packFixture>} fixture @param {string} key @param {string} [revision] */
const removeSource = (f, fixture, key, revision) => postSources(f, { op: 'remove', key, sourcesRevision: revision ?? savedRevision(fixture) });
/** @param {Awaited<ReturnType<typeof packHttpFixture>>} f */
const discover = async f => (await call(f.instance.url, { path: DISCOVER })).json();
/** The closed request a reader launch carried; none is the default catalog read. @param {{ options: any }} launch */
const readerRequest = launch => {
  const text = launch.options.env[CATALOG_REQUEST_ENV];
  return text === undefined ? { op: 'default' } : JSON.parse(text);
};

test('T008 the sources route admits only the exact same-origin JSON POST with closed bodies, and saves nothing otherwise', async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  offlineGitHub(t, fixture);
  const f = await packHttpFixture(fixture);
  const readOnlyId = `sources-read-only-${randomUUID()}`;
  const readOnly = await openInstance(readOnlyId, () => {}, { complete: true }, { root: fixture.root });
  const host = new URL(f.instance.url).host, origin = new URL(f.instance.url).origin;
  const body = { op: 'add', location: 'https://github.com/acme/never-published', sourcesRevision: 'absent' };
  const valid = { path: SOURCES_ROUTE, method: 'POST', headers: { host, origin, 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const expectStatus = async (/** @type {any} */ request, /** @type {number} */ expected, /** @type {string} */ label) => {
    assert.equal(await rawStatus(f.instance.server, request), expected, label);
  };
  const before = snapshotFiles(fixture.root);
  const spy = spawnSpy(t);
  try {
    assert.equal(await rawStatus(readOnly.server, { ...valid, headers: {
      host: new URL(readOnly.url).host, origin: new URL(readOnly.url).origin, 'content-type': 'application/json' } }), 404,
    'a read-only Canvas exposes no sources route');
    for (const suffix of ['/', '?root=elsewhere', '/remove', '#add', '?', '/.', '%2F']) {
      await expectStatus({ ...valid, path: `${SOURCES_ROUTE}${suffix}` }, 404, `route suffix ${suffix}`);
    }
    for (const alias of ['/api/packs/./sources', '/api/packs//sources', '/api/packs/%73ources', '/api/Packs/sources',
      '/api/packs/sources/../sources', '/api/pack/sources', '/api/sources', '/api/packs/source']) {
      await expectStatus({ ...valid, path: alias }, 404, `route alias ${alias}`);
    }
    for (const method of ['GET', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']) {
      await expectStatus({ ...valid, method, body: undefined }, 404, `method ${method}`);
    }
    for (const headers of [
      { ...valid.headers, origin: undefined }, { ...valid.headers, origin: 'null' },
      { ...valid.headers, origin: 'https://foreign.invalid' }, { ...valid.headers, host: 'foreign.invalid' },
      { ...valid.headers, 'sec-fetch-site': 'cross-site' }, { ...valid.headers, 'sec-fetch-site': 'same-site' },
    ]) {
      const supplied = Object.fromEntries(Object.entries(headers).filter(([, value]) => value !== undefined));
      await expectStatus({ ...valid, headers: supplied }, 403, `headers ${JSON.stringify(supplied)}`);
    }
    await expectStatus({ ...valid, headers: { ...valid.headers, 'content-type': 'text/plain' } }, 415, 'non-JSON');
    await expectStatus({ ...valid, headers: { host, origin } }, 415, 'missing content type');
    for (const [label, rejected, status] of /** @type {Array<[string, string | Buffer, number]>} */ ([
      ['malformed JSON', '{invalid', 400], ['invalid UTF-8', Buffer.from([0xc3, 0x28]), 400],
      ['oversized streamed body', 'x'.repeat(NEEDS_YOU_LIMITS.bodyBytes + 1), 413],
    ])) {
      const refused = await rawJson(f.instance.server, { ...valid, body: rejected });
      assert.equal(refused.status, status, label);
      assert.deepEqual(refused.body, { error: 'invalid_input' }, label);
    }
    // Every closed-body refusal is the explicit invalid_input, never a generic failure.
    const key = `src_${'a'.repeat(32)}`;
    const invalid = [
      {}, [], 'x', null, 5,
      { ...body, op: 'save' }, { ...body, op: 'ADD' }, { ...body, op: undefined }, { ...body, op: 5 },
      ...['root', 'path', 'identity', 'command', 'force', 'token', 'key', 'prompt', 'source', 'destination', 'output']
        .map(field => ({ ...body, [field]: 'not allowed' })),
      { ...body, location: undefined }, { ...body, location: 5 }, { ...body, location: null },
      { ...body, location: ['https://github.com/acme/x'] }, { ...body, location: `https://github.com/acme/${'a'.repeat(4_096)}` },
      { ...body, ref: 5 }, { ...body, ref: null }, { ...body, ref: 'a'.repeat(257) },
      { ...body, sourcesRevision: undefined }, { ...body, sourcesRevision: 'ABSENT' }, { ...body, sourcesRevision: 'sha256:abc' },
      { ...body, sourcesRevision: `sha256:${'A'.repeat(64)}` }, { ...body, sourcesRevision: 5 },
      { op: 'remove', key, sourcesRevision: 'absent', location: 'https://github.com/acme/x' },
      { op: 'remove', key, sourcesRevision: 'absent', ref: 'main' },
      { op: 'remove', sourcesRevision: 'absent' }, { op: 'remove', key: 'src_short', sourcesRevision: 'absent' },
      { op: 'remove', key: `SRC_${'a'.repeat(32)}`, sourcesRevision: 'absent' },
      { op: 'remove', key: `src_${'g'.repeat(32)}`, sourcesRevision: 'absent' }, { op: 'remove', key: '../x', sourcesRevision: 'absent' },
      { op: 'remove', key, sourcesRevision: undefined }, { op: 'remove', key: 5, sourcesRevision: 'absent' },
    ];
    for (const rejected of invalid) {
      const refused = await postSources(f, rejected);
      assert.equal(refused.status, 400, JSON.stringify(rejected)?.slice(0, 80));
      assert.deepEqual(refused.body, { error: 'invalid_input' }, JSON.stringify(rejected)?.slice(0, 80));
    }
    assert.equal(spy.readers().length, 0, 'no refusal above read anything');
    const oldInput = f.instance.readInput;
    f.instance.readInput = { root: fixture.temporary };
    const wrongRoot = await postSources(f, body);
    assert.equal(wrongRoot.status, 409);
    assert.deepEqual(wrongRoot.body, { error: 'identity_mismatch' }, 'an otherwise-valid body reaches the root guard');
    f.instance.readInput = oldInput;
    // The valid control reaches validation and one candidate read, which finds nothing to clone.
    const control = await postSources(f, body);
    assert.equal(control.status, 422);
    assert.equal(/** @type {any} */ (control.body).error, 'unreachable');
    assert.equal(spy.readers().length, 1, 'one candidate read, with no separate validation helper');
    assert.equal(fs.existsSync(sourcesFile(fixture)), false, 'nothing was saved');
    assert.equal(f.provider.read().requests.length, 0, 'no Needs You record');
    assert.equal(f.sends.length, 0, 'nothing was sent to the session');
    assert.deepEqual(snapshotFiles(fixture.root), before);
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'the candidate read left no root behind');
  } finally {
    await f.close();
    await closeInstance(readOnlyId);
    fixture.cleanup();
  }
});

test('T008 only the two exact pack reads are admitted: any longer, repeated, reordered or recased query is a 404 and reads nothing', async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    const host = new URL(f.instance.url).host;
    for (const route of [`${DISCOVER}&x=1`, `${DISCOVER}&`, '/api/packs?x=1&discover=1', '/api/packs?discover=1&discover=1',
      '/api/packs?discover=0', '/api/packs?discover=2', '/api/packs?discover=', '/api/packs?discover', '/api/packs?Discover=1',
      '/api/packs?discover=%31', '/api/packs?discover=1#fragment', '/api/packs?discover=1&root=elsewhere', '/api/packs?x=1',
      '/api/packs/?discover=1', '/api/Packs?discover=1', '/api/packs?discover=true']) {
      assert.equal(await rawStatus(f.instance.server, { path: route, headers: { host } }), 404, route);
    }
    assert.equal(spy.readers().length, 0, 'none of them started a reader');
    // The two exact reads are the only ones that are admitted.
    assert.equal(await rawStatus(f.instance.server, { path: '/api/packs', headers: { host } }), 200);
    assert.equal(await rawStatus(f.instance.server, { path: DISCOVER, headers: { host } }), 200);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 add saves one validated public GitHub source after exactly one candidate read of its prospective document', async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('Acme/Dude-Packs', ['rust', 'zeta', 'alpha']);
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  const before = snapshotFiles(fixture.root);
  try {
    // A trailing slash and letter case are spelling; the saved entry is the normalized repository at the default ref.
    const response = await addSource(f, fixture, 'https://github.com/Acme/Dude-Packs/');
    assert.equal(response.status, 200, JSON.stringify(response.body));
    const { key, count, sourcesRevision, ...rest } = /** @type {any} */ (response.body);
    assert.deepEqual(rest, {}, 'only the key, the count and the new revision are returned');
    assert.match(key, /^src_[0-9a-f]{32}$/);
    assert.equal(count, 3, 'the exact validated pack count');
    assert.equal(sourcesRevision, savedRevision(fixture), 'the returned revision is the raw bytes of the saved file');
    const saved = readPackSources(fixture.root);
    assert.deepEqual(saved.ok && saved.sources, [{ type: 'remote', repository: 'https://github.com/Acme/Dude-Packs', ref: 'main' }]);
    // Exactly one reader, over the validated prospective document, which is the document that was saved.
    const [launch] = spy.readers();
    assert.equal(spy.readers().length, 1);
    assert.deepEqual(readerRequest(launch), {
      op: 'source', index: 0, key, revision: sourcesRevision, document: 'candidate', list: true,
    });
    assert.equal(path.basename(String(launch.options.env.TMP)).startsWith('dude-canvas-packs-'), true);
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'the reader\'s root, with the prospective document, was removed');
    const changed = [...snapshotFiles(fixture.root).keys()].filter(file => !before.has(file));
    assert.deepEqual(changed, [path.normalize(PACK_SOURCES_PATH)], 'only the sources file was written');
    assert.equal(f.provider.read().requests.length, 0, 'no Needs You class or request');
    assert.equal(f.sends.length, 0);
    // The returned key is the source's key in every later read.
    const read = await discover(f);
    const row = read.sources.items.find(/** @param {any} item */ item => item.key === key);
    assert.deepEqual({ status: row.status, count: row.count, repository: row.repository, ref: row.ref, scope: row.scope },
      { status: 'read', count: 3, repository: 'https://github.com/Acme/Dude-Packs', ref: 'main', scope: 'project' });
    assert.equal(read.sources.sourcesRevision, sourcesRevision);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 add records a non-default ref, and a valid empty catalog is zero packs, not a refusal', async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('acme/branchy', ['alpha'], { branch: 'release/2' });
  github.publish('acme/hollow', [], { files: { 'docs/.gitkeep': '' } });
  const f = await packHttpFixture(fixture);
  try {
    const branch = await addSource(f, fixture, 'https://github.com/acme/branchy', 'release/2');
    assert.equal(branch.status, 200, JSON.stringify(branch.body));
    const hollow = await addSource(f, fixture, 'https://github.com/acme/hollow');
    assert.equal(hollow.status, 200, JSON.stringify(hollow.body));
    assert.equal(/** @type {any} */ (hollow.body).count, 0);
    const saved = readPackSources(fixture.root);
    assert.deepEqual(saved.ok && saved.sources, [remoteEntry('acme/branchy', 'release/2'), remoteEntry('acme/hollow')]);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 add of a local folder is resolved only by helpers, never on the Canvas thread', async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const team = localSource(fixture, 'team-packs', ['rust', 'alpha']);
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  /** @type {string[]} */
  const touched = [];
  const fold = (/** @type {unknown} */ value) => typeof value === 'string' ? value.toLowerCase() : '';
  for (const name of /** @type {const} */ (['realpathSync', 'statSync', 'lstatSync', 'readdirSync', 'openSync', 'readFileSync', 'accessSync', 'existsSync'])) {
    const original = /** @type {any} */ (fs)[name];
    t.mock.method(fs, name, (/** @type {any[]} */ ...args) => {
      if (fold(args[0]).startsWith(fold(team))) touched.push(`${name} ${args[0]}`);
      return original(...args);
    });
  }
  try {
    // A relative location is relative to the workspace, kept as typed, and keyed by the folder's real identity.
    const relative = path.relative(fixture.root, team);
    const response = await addSource(f, fixture, relative);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(/** @type {any} */ (response.body).count, 2);
    assert.deepEqual(spy.readers().map(readerRequest).map(request => request.op), ['validate', 'source'],
      'the shared checks run in one helper, then one candidate read in another');
    assert.deepEqual(touched, [], 'the Canvas thread never touched the saved folder');
    const saved = readPackSources(fixture.root);
    assert.deepEqual(saved.ok && saved.sources, [localEntry(relative)]);
    const read = await discover(f);
    const key = /** @type {any} */ (response.body).key;
    const row = read.sources.items.find(/** @param {any} item */ item => item.key === key);
    assert.deepEqual({ type: row.type, location: row.location, status: row.status, count: row.count, name: row.name },
      { type: 'local', location: relative, status: 'read', count: 2, name: 'team-packs' });
    assert.deepEqual(touched, [], 'later reads resolve it in helpers too');
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 add refuses every unacceptable location, ref and folder before any read, and saves nothing', async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  offlineGitHub(t, fixture);
  const team = localSource(fixture, 'team-packs', ['alpha']);
  const empty = path.join(fixture.temporary, 'no-layout');
  fs.mkdirSync(empty);
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  const before = snapshotFiles(fixture.root);
  /** @type {Array<[string, string, string | undefined, number, string, boolean]>} [label, location, ref, status, code, needs a helper] */
  const cases = [
    ['credentials', 'https://user:secret@github.com/acme/dude-packs', undefined, 422, 'credentials', false],
    ['a user name alone', 'https://someone@github.com/acme/dude-packs', undefined, 422, 'credentials', false],
    ['explicit default port', 'https://github.com:443/acme/dude-packs', undefined, 422, 'invalid_location', false],
    ['scp-style SSH', 'git@github.com:acme/dude-packs.git', undefined, 422, 'invalid_location', true],
    ['ssh transport', 'ssh://git@github.com/acme/dude-packs', undefined, 422, 'invalid_location', false],
    ['file URL', pathToFileURL(team).href, undefined, 422, 'invalid_location', false],
    ['plain http', 'http://github.com/acme/dude-packs', undefined, 422, 'invalid_location', false],
    ['another host', 'https://gitlab.com/acme/dude-packs', undefined, 422, 'invalid_location', false],
    ['encoded slash', 'https://github.com/acme%2Fdude-packs', undefined, 422, 'invalid_location', false],
    ['backslash', 'https://github.com\\acme\\dude-packs', undefined, 422, 'invalid_location', false],
    ['query', 'https://github.com/acme/dude-packs?tab=readme', undefined, 422, 'invalid_location', false],
    ['fragment', 'https://github.com/acme/dude-packs#readme', undefined, 422, 'invalid_location', false],
    ['a file inside the repository', 'https://github.com/acme/dude-packs/blob/main/packs/pack.md', undefined, 422, 'invalid_location', false],
    ['a bare branch of the repository', 'https://github.com/acme/dude-packs/tree/main', undefined, 422, 'invalid_location', false],
    ['two lines', 'https://github.com/acme/dude-packs\nhttps://github.com/acme/other', undefined, 422, 'invalid_location', false],
    ['surrounding space', ' https://github.com/acme/dude-packs', undefined, 422, 'invalid_location', true],
    ['empty', '', undefined, 422, 'invalid_location', true],
    ['over 2,048 bytes', `https://github.com/acme/${'a'.repeat(2_100)}`, undefined, 422, 'invalid_location', false],
    ['ref starting with a dash', 'https://github.com/acme/dude-packs', '-main', 422, 'invalid_ref', false],
    ['ref containing ..', 'https://github.com/acme/dude-packs', 'a..b', 422, 'invalid_ref', false],
    ['ref starting with a slash', 'https://github.com/acme/dude-packs', '/main', 422, 'invalid_ref', false],
    ['ref over 128 characters', 'https://github.com/acme/dude-packs', 'a'.repeat(129), 422, 'invalid_ref', false],
    ['ref with a space', 'https://github.com/acme/dude-packs', 'a b', 422, 'invalid_ref', false],
    ['a ref on a local folder', team, 'main', 422, 'ref_not_applicable', true],
    ['a folder that does not exist', path.join(fixture.temporary, 'missing-folder'), undefined, 422, 'local_missing', true],
    ['a folder that is not one pack or a folder of packs', empty, undefined, 422, 'local_layout', true],
    ['the workspace\'s own library', fixture.library, undefined, 422, 'own_library', true],
    ['the workspace\'s own library, relative', 'packs', undefined, 422, 'own_library', true],
  ];
  try {
    let helpers = 0;
    for (const [label, location, ref, status, code, helper] of cases) {
      const launched = spy.readers().length;
      const refused = await addSource(f, fixture, location, ref);
      assert.equal(refused.status, status, `${label}: ${JSON.stringify(refused.body)}`);
      assert.equal(/** @type {any} */ (refused.body).error, code, label);
      // 089: the refusal keeps only the narrower guarantee, now that Canvas can sign in to GitHub.
      if (code === 'credentials') {
        assert.equal(/** @type {any} */ (refused.body).message,
          'Remove the user name or password from the URL. Dude never sends a user name or password taken from a source address.', label);
      }
      // A rejected credential never comes back in a message.
      assert.doesNotMatch(JSON.stringify(refused.body), /secret/, label);
      if (helper) helpers += spy.readers().length - launched;
      else assert.equal(spy.readers().length, launched, `${label}: refused from the text alone, before any helper`);
      assert.equal(fs.existsSync(sourcesFile(fixture)), false, `${label}: nothing saved`);
    }
    assert.ok(helpers > 0, 'folder checks ran in helpers');
    assert.ok(spy.readers().every(reader => readerRequest(reader).op === 'validate'), 'no candidate read followed a refusal');
    assert.deepEqual(snapshotFiles(fixture.root), before);
    assert.deepEqual(fs.readdirSync(fixture.scratch), []);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 add reports an unreachable source, a missing catalog, bad metadata and a missing ref as their own refusals', async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('acme/no-catalog', [], { files: { 'docs/notes.md': 'No packs here.\n' } });
  github.publish('acme/bad-metadata', ['alpha', 'broken'], { files: {
    'broken/pack.md': '---\nname: broken\nuse-cases: ui\n---\n',
  } });
  github.publish('acme/real', ['alpha']);
  const f = await packHttpFixture(fixture);
  try {
    const cases = /** @type {Array<[string, string, string | undefined, number, string, RegExp | null]>} */ ([
      ['unpublished (private or missing) repository', 'https://github.com/acme/ghost', undefined, 422, 'unreachable', /could not be fetched/],
      ['a ref the repository does not have', 'https://github.com/acme/real', 'no-such-ref', 422, 'unreachable', /could not be fetched/],
      ['a folder the repository does not have', 'https://github.com/acme/no-catalog/tree/main/packs', undefined, 422, 'missing_catalog',
        /^The location is not one pack or a folder of packs\.$/],
      ['a pack with invalid metadata', 'https://github.com/acme/bad-metadata', undefined, 422, 'bad_metadata', /invalid metadata.*use-cases/],
    ]);
    for (const [label, location, ref, status, code, message] of cases) {
      const refused = await addSource(f, fixture, location, ref);
      assert.equal(refused.status, status, `${label}: ${JSON.stringify(refused.body)}`);
      assert.equal(/** @type {any} */ (refused.body).error, code, label);
      if (message) assert.match(/** @type {any} */ (refused.body).message, message, label);
      assert.equal(fs.existsSync(sourcesFile(fixture)), false, `${label}: nothing saved`);
      assert.deepEqual(fs.readdirSync(fixture.scratch), [], `${label}: no acquisition root left`);
    }
    // The same fixture still adds a valid source, so each refusal above was the intended guard.
    assert.equal((await addSource(f, fixture, 'https://github.com/acme/real')).status, 200);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 add refuses duplicates, the ninth source and a stale or unreadable document without a read or a write', async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  const upstream = github.publish('acme/upstream', ['alpha'], { folder: 'packs' });
  github.publish('acme/dude-packs', ['alpha']);
  fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
    `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: upstream.url, source_ref: 'main' })}\n\`\`\`\n`);
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    const first = await addSource(f, fixture, 'https://github.com/acme/dude-packs');
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const key = /** @type {any} */ (first.body).key;
    const afterFirst = fs.readFileSync(sourcesFile(fixture));
    const readers = spy.readers().length;
    // The same source spelled another way, or at another ref, is a duplicate of the saved one, never an alias.
    for (const [location, ref] of /** @type {Array<[string, string | undefined]>} */ ([
      ['https://github.com/acme/dude-packs', undefined], ['https://github.com/ACME/Dude-Packs', undefined],
      ['https://github.com/acme/dude-packs.git', undefined], ['https://github.com/acme/dude-packs/', undefined],
      ['https://github.com/acme/dude-packs', 'release'],
    ])) {
      const refused = await addSource(f, fixture, location, ref);
      assert.equal(refused.status, 409, location);
      assert.equal(/** @type {any} */ (refused.body).error, 'duplicate', location);
      assert.equal(/** @type {any} */ (refused.body).key, key, 'names the configured source it repeats');
    }
    // The bundle upstream's own location, its repository at the catalog folder it is read at, is a built-in, so it is a duplicate too.
    const builtin = await addSource(f, fixture, `${upstream.url}/tree/main/packs`);
    assert.equal(builtin.status, 409);
    assert.equal(/** @type {any} */ (builtin.body).error, 'duplicate');
    assert.equal(spy.readers().length, readers, 'duplicates are refused before any read');
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), afterFirst);
    // A revision that is not the current one is refused before any read.
    const stale = await addSource(f, fixture, 'https://github.com/acme/other', undefined, 'absent');
    assert.equal(stale.status, 409);
    assert.equal(/** @type {any} */ (stale.body).error, 'sources_changed');
    assert.equal(spy.readers().length, readers);
    // Eight added sources is the limit; the ninth is refused before any read.
    const seven = Array.from({ length: 7 }, (_, index) => remoteEntry(`acme/extra-${index}`));
    saveSources(fixture, [remoteEntry('acme/dude-packs'), ...seven]);
    const full = fs.readFileSync(sourcesFile(fixture));
    const ninth = await addSource(f, fixture, 'https://github.com/acme/ninth');
    assert.equal(ninth.status, 409);
    assert.equal(/** @type {any} */ (ninth.body).error, 'limit');
    assert.equal(spy.readers().length, readers);
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), full);
    // An unreadable document is reported, never reset to an empty list.
    for (const unreadable of ['not a sources document', '# Sources\n\n```json\n{"sources":[],"extra":1}\n```\n']) {
      fs.writeFileSync(sourcesFile(fixture), unreadable);
      const refused = await addSource(f, fixture, 'https://github.com/acme/dude-packs', undefined, savedRevision(fixture));
      assert.equal(refused.status, 409);
      assert.equal(/** @type {any} */ (refused.body).error, 'sources_unavailable');
      assert.equal(fs.readFileSync(sourcesFile(fixture), 'utf8'), unreadable, 'never reset');
    }
    assert.equal(spy.readers().length, readers);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 add stops a stalled source at the deadline, kills its whole tree, removes its root and saves nothing', { timeout: 60_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  // A reader that stops progressing: its own request bound cannot end it, only its owner's 30-second GitHub deadline.
  github.hang('acme/slow');
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  const f = await packHttpFixture(fixture);
  let tree = /** @type {ProcessRow[]} */ ([]);
  try {
    const started = performance.now();
    const pending = addSource(f, fixture, 'https://github.com/acme/slow');
    await github.connected('acme/slow');
    tree = await readerTree(spy.readers()[0]?.child.pid);
    const response = await pending;
    const elapsed = performance.now() - started;
    assert.equal(response.status, deadlineCoverage(kills).reason === 'catalog_cleanup_failed' ? 503 : 504, JSON.stringify(response.body));
    assert.equal(/** @type {any} */ (response.body).error, deadlineCoverage(kills).reason === 'catalog_cleanup_failed' ? 'cleanup_unconfirmed' : 'timeout');
    if (!kills.failed.size) assert.equal(/** @type {any} */ (response.body).message, 'The source did not answer within 30 seconds.');
    assert.ok(elapsed >= 30_000 && elapsed < 32_500, `within the GitHub catalog deadline plus stop confirmation: ${elapsed} ms`);
    assert.equal(github.open, 0, 'no reader still holds the stalled connection');
    await assertTreeStops({ t, spy, kills, trees: [tree], scratch: fs.readdirSync(fixture.scratch) });
    assert.equal(fs.existsSync(sourcesFile(fixture)), false);
    assert.equal(spy.readers().length, 1);
  } finally { await f.close(); await stopRecorded(tree); fixture.cleanup(); }
});

test('T008 add keeps newer saved bytes when they changed during the read, and an ended Canvas saves nothing', async t => {
  await t.test('the sources file changed during the candidate read', async t => {
    const fixture = packFixture();
    fixture.profile({});
    fixture.catalog(['alpha']);
    const github = offlineGitHub(t, fixture);
    github.publish('acme/dude-packs', ['alpha']);
    const newer = serializePackSourcesDocument([remoteEntry('acme/other-edit')]);
    const spawn = childProcess.spawn;
    t.mock.method(childProcess, 'spawn', /** @this {any} */ function (/** @type {any} */ command, /** @type {any} */ args, /** @type {any} */ options) {
      const child = spawn.call(this, command, args, options);
      if (Array.isArray(args) && args.includes(READER) && readerRequest({ options }).document === 'candidate') {
        // Another editor saves between the read's start and the commit.
        fs.mkdirSync(path.dirname(sourcesFile(fixture)), { recursive: true });
        fs.writeFileSync(sourcesFile(fixture), newer);
      }
      return child;
    });
    const f = await packHttpFixture(fixture);
    try {
      const refused = await addSource(f, fixture, 'https://github.com/acme/dude-packs');
      assert.equal(refused.status, 409, JSON.stringify(refused.body));
      assert.equal(/** @type {any} */ (refused.body).error, 'sources_changed');
      assert.equal(fs.readFileSync(sourcesFile(fixture), 'utf8'), newer, 'the newer bytes are neither merged nor replaced');
    } finally { await f.close(); fixture.cleanup(); }
  });
  await t.test('the Canvas lifetime ended during the candidate read', async t => {
    const fixture = packFixture();
    fixture.profile({});
    fixture.catalog(['alpha']);
    const github = offlineGitHub(t, fixture);
    github.publish('acme/dude-packs', ['alpha']);
    const spy = spawnSpy(t);
    const kills = taskkillSpy(t);
    const f = await packHttpFixture(fixture);
    const spawn = childProcess.spawn;
    /** @type {Promise<boolean> | null} */
    let closing = null;
    t.mock.method(childProcess, 'spawn', /** @this {any} */ function (/** @type {any} */ command, /** @type {any} */ args, /** @type {any} */ options) {
      const child = spawn.call(this, command, args, options);
      if (Array.isArray(args) && args.includes(READER) && readerRequest({ options }).document === 'candidate') {
        closing = closeInstance(f.instanceId);
      }
      return child;
    });
    try {
      const outcome = await addSource(f, fixture, 'https://github.com/acme/dude-packs').catch(() => null);
      if (outcome) assert.ok([409, 503].includes(/** @type {number} */ (outcome.status)), JSON.stringify(outcome));
      assert.equal(await closing, true);
      assert.equal(fs.existsSync(sourcesFile(fixture)), false, 'an ended Canvas saves nothing');
      if (process.platform === 'win32') await assertRetainedRoots({ t, fixture, spy, kills });
      else assert.deepEqual(fs.readdirSync(fixture.scratch), []);
    } finally { await f.close(); fixture.cleanup(); }
  });
  await t.test('the workspace was replaced before the commit', async t => {
    const fixture = packFixture();
    fixture.profile({});
    fixture.catalog(['alpha']);
    const github = offlineGitHub(t, fixture);
    github.publish('acme/dude-packs', ['alpha']);
    const moved = path.join(fixture.temporary, 'previous-workspace');
    try {
      const result = /** @type {any} */ (await addPackSource(fixture.root, new AbortController().signal,
        { location: 'https://github.com/acme/dude-packs', sourcesRevision: 'absent' },
        { beforeCommit: () => { fs.renameSync(fixture.root, moved); fs.cpSync(moved, fixture.root, { recursive: true }); } }));
      assert.deepEqual({ ok: result.ok, code: result.code }, { ok: false, code: 'workspace_changed' });
      assert.equal(fs.existsSync(sourcesFile(fixture)), false, 'the replacement root received nothing');
      assert.equal(fs.existsSync(path.join(moved, PACK_SOURCES_PATH)), false, 'nor did the old one');
    } finally { fixture.cleanup(); }
  });
});

test('T008 a lost add response is unconfirmed until read: a replay never saves twice', async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('acme/dude-packs', ['alpha']);
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    const request = { op: 'add', location: 'https://github.com/acme/dude-packs', sourcesRevision: 'absent' };
    const first = await postSources(f, request);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const saved = fs.readFileSync(sourcesFile(fixture));
    // The same request again, as a client that never saw the response would send it.
    const replay = await postSources(f, request);
    assert.equal(replay.status, 409);
    assert.equal(/** @type {any} */ (replay.body).error, 'sources_changed', 'the old revision is stale, and the refusal does not claim nothing was saved');
    // Reading the current state first shows the entry, and the next add is a duplicate, not a second entry.
    const current = await discover(f);
    assert.equal(current.sources.sourcesRevision, /** @type {any} */ (first.body).sourcesRevision);
    const again = await postSources(f, { ...request, sourcesRevision: current.sources.sourcesRevision });
    assert.equal(again.status, 409);
    assert.equal(/** @type {any} */ (again.body).error, 'duplicate');
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), saved);
    assert.equal(spy.readers().filter(reader => readerRequest(reader).document === 'candidate').length, 1,
      'only the first request ever read a candidate');
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 every reader gets reader-local noninteractive Git settings, appended to the user\'s own, and no Git config is changed', async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('acme/dude-packs', ['alpha']);
  const configBytes = fs.readFileSync(github.config);
  const keys = ['GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0', 'GIT_CONFIG_KEY_1', 'GIT_CONFIG_VALUE_1',
    'GIT_ASKPASS', 'SSH_ASKPASS', 'GCM_INTERACTIVE', 'GIT_CONFIG_PARAMETERS'];
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const spy = spawnSpy(t);
  /** @param {Record<string, string | undefined>} launch @param {number} userEntries @param {string} [inherited] the user's own GIT_CONFIG_PARAMETERS */
  const assertReaderGit = (launch, userEntries, inherited = '') => {
    assert.equal(launch.GIT_TERMINAL_PROMPT, '0');
    assert.equal(launch.GIT_ASKPASS, '', 'no askpass program can answer');
    assert.equal(launch.SSH_ASKPASS, '');
    assert.equal(launch.GCM_INTERACTIVE, 'never');
    assert.equal(launch.GIT_CONFIG_COUNT, String(userEntries + 1), 'one entry is appended after the user\'s own');
    assert.equal(launch[`GIT_CONFIG_KEY_${userEntries}`], 'credential.helper');
    assert.equal(launch[`GIT_CONFIG_VALUE_${userEntries}`], '', 'an empty helper resets the list, so no helper answers');
    // Git applies GIT_CONFIG_PARAMETERS after GIT_CONFIG_COUNT, so the reset must be the last thing it carries too.
    assert.equal(launch.GIT_CONFIG_PARAMETERS, `${inherited ? `${inherited} ` : ''}'credential.helper='`,
      'the user\'s own entries are kept, and an empty helper resets the list after them');
  };
  try {
    const signal = new AbortController().signal;
    for (const key of keys) delete process.env[key];
    await readPacks(fixture.root, signal);
    saveSources(fixture, [remoteEntry('acme/dude-packs')]);
    await readPacks(fixture.root, signal, { discover: true });
    assert.ok(spy.readers().length >= 3, 'default, default and the saved source were read');
    for (const launch of spy.readers()) assertReaderGit(launch.options.env, 0);
    // The user's own GIT_CONFIG_COUNT and GIT_CONFIG_PARAMETERS entries are kept, and ours follows them.
    const inherited = "'http.proxy=http://proxy.example.test:3128' 'credential.https://example.test.helper'='store'";
    Object.assign(process.env, { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'user.name', GIT_CONFIG_VALUE_0: 'Someone',
      GIT_CONFIG_KEY_1: 'core.pager', GIT_CONFIG_VALUE_1: 'cat', GIT_ASKPASS: '/usr/bin/ssh-askpass', SSH_ASKPASS: '/usr/bin/ssh-askpass',
      GIT_CONFIG_PARAMETERS: inherited });
    const launched = spy.readers().length;
    await readPacks(fixture.root, signal, { discover: true });
    const later = spy.readers().slice(launched);
    assert.ok(later.length >= 2);
    for (const launch of later) {
      assertReaderGit(launch.options.env, 2, inherited);
      assert.equal(launch.options.env.GIT_CONFIG_KEY_0, 'user.name');
      assert.equal(launch.options.env.GIT_CONFIG_VALUE_0, 'Someone');
      assert.equal(launch.options.env.GIT_CONFIG_KEY_1, 'core.pager');
      assert.equal(launch.options.env.GIT_CONFIG_VALUE_1, 'cat', 'the user\'s own entries are kept as they are');
    }
    // Nothing writes any Git configuration: the fixture's own config is byte-identical, and the process environment's is unchanged.
    assert.deepEqual(fs.readFileSync(github.config), configBytes);
    assert.equal(process.env.GIT_CONFIG_COUNT, '2');
    assert.equal(process.env.GIT_CONFIG_PARAMETERS, inherited);
  } finally { fixture.cleanup(); }
});

test('T008 a private source fails visibly: an ambient credential helper never reaches it', { timeout: 60_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  /** @type {Array<string | null>} */
  const seen = [];
  const server = http.createServer((request, response) => {
    seen.push(request.headers.authorization ?? null);
    if (request.headers.authorization) { response.writeHead(404); response.end('authorized, but no such repository'); return; }
    response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="private"' });
    response.end('private');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  t.after(async () => { await new Promise(resolve => server.close(() => resolve(undefined))); });
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const slash = (/** @type {string} */ value) => value.replaceAll('\\', '/');
  // The user's machine is signed in: a credential helper that always answers.
  const helper = path.join(fixture.temporary, 'ambient-helper.sh');
  fs.writeFileSync(helper, '#!/bin/sh\nif [ "$1" = get ]; then echo username=ambient; echo password=secret; fi\n');
  github.append(`[credential]\n\thelper = !sh ${slash(helper)}\n`);
  // A private repository on another Git host, which only Git reads.
  const privateHost = `http://127.0.0.1:${port}/acme/private`;
  const f = await packHttpFixture(fixture);
  try {
    // Control: without the reader's settings, the same Git and config do send the ambient credential.
    const control = await new Promise(resolve => {
      const child = childProcess.spawn('git', ['clone', '--quiet', '--depth=1', '--branch', 'main', privateHost,
        path.join(fixture.temporary, 'control-clone')], { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, stdio: 'ignore', windowsHide: true });
      child.once('close', code => resolve(code));
    });
    assert.notEqual(control, 0);
    assert.ok(seen.some(Boolean), 'the fixture\'s ambient helper is real: it supplied a credential');
    seen.length = 0;
    // A public GitHub address is read over anonymous HTTPS: no Git runs for it, so no helper can answer.
    const refused = await addSource(f, fixture, 'https://github.com/acme/private');
    assert.equal(refused.status, 422, JSON.stringify(refused.body));
    assert.equal(/** @type {any} */ (refused.body).error, 'unreachable');
    assert.ok(github.connections('acme/private') > 0, 'the reader asked GitHub for the repository');
    assert.deepEqual(github.requests.filter(request => request.authorization !== null), [], 'and sent no credential to it');
    assert.deepEqual(seen, [], 'no Git ran for a GitHub source');
    assert.equal(fs.existsSync(sourcesFile(fixture)), false);
    // Another host is cloned by Git inside the reader, whose helper list is reset.
    stallCatalog(fixture, privateHost);
    const read = await discover(f);
    assert.equal(read.coverage.catalog.state, 'unavailable', JSON.stringify(read.coverage.catalog));
    assert.ok(seen.length > 0, 'the reader did contact the private host');
    assert.deepEqual(seen.filter(Boolean), [], 'and sent no credential to it');
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 a private source fails visibly: a helper inherited through GIT_CONFIG_PARAMETERS never reaches it either', { timeout: 90_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  // Its Git configuration keeps a stray Git for a GitHub address offline; the source here is another host.
  offlineGitHub(t, fixture);
  /** @type {Array<string | null>} */
  const seen = [];
  const server = http.createServer((request, response) => {
    seen.push(request.headers.authorization ?? null);
    if (request.headers.authorization) { response.writeHead(404); response.end('authorized, but no such repository'); return; }
    response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="private"' });
    response.end('private');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  t.after(async () => { await new Promise(resolve => server.close(() => resolve(undefined))); });
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const wall = `http://127.0.0.1:${port}`;
  const slash = (/** @type {string} */ value) => value.replaceAll('\\', '/');
  /** A credential helper that records each call it gets and answers with a login. @param {string} name */
  const helper = name => {
    const script = path.join(fixture.temporary, `${name}-helper.sh`);
    const calls = path.join(fixture.temporary, `${name}-calls.txt`);
    fs.writeFileSync(calls, '');
    fs.writeFileSync(script, `#!/bin/sh\necho "$1" >> "${slash(calls)}"\nif [ "$1" = get ]; then echo username=${name}; echo password=${name}-secret; fi\n`);
    return { command: `!sh ${slash(script)}`, calls, called: () => fs.readFileSync(calls, 'utf8').split('\n').filter(Boolean) };
  };
  const scoped = helper('scoped'), unscoped = helper('unscoped');
  // A private repository on another Git host, which only Git reads: the upstream that discovery reads.
  const privateHost = `${wall}/acme/private`;
  stallCatalog(fixture, privateHost);
  // The same two helpers as `git -c` or a host exports them: one scoped to the wall's URL and one for every
  // URL, in the format Git writes and in its older format.
  const carriers = /** @type {Array<[string, string, string]>} */ ([
    ['the format Git writes', `'credential.${wall}.helper'='${scoped.command}'`, `'credential.helper'='${unscoped.command}'`],
    ['the older format', `'credential.${wall}.helper=${scoped.command}'`, `'credential.helper=${unscoped.command}'`],
  ]);
  const saved = process.env.GIT_CONFIG_PARAMETERS;
  t.after(() => { if (saved === undefined) delete process.env.GIT_CONFIG_PARAMETERS; else process.env.GIT_CONFIG_PARAMETERS = saved; });
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  /** Plain Git, as it runs for anyone whose environment carries these helpers. @param {string} parameters */
  const control = parameters => new Promise(resolve => {
    const child = childProcess.spawn('git', ['clone', '--quiet', '--depth=1', '--branch', 'main', privateHost,
      path.join(fixture.temporary, `control-clone-${randomUUID()}`)],
      { env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_PARAMETERS: parameters }, stdio: 'ignore', windowsHide: true });
    child.once('close', code => resolve(code));
  });
  const reset = () => { seen.length = 0; fs.writeFileSync(scoped.calls, ''); fs.writeFileSync(unscoped.calls, ''); };
  try {
    for (const [format, scopedEntry, unscopedEntry] of carriers) {
      // Controls: without the reader's settings each helper does answer, so what follows cannot pass by accident.
      for (const [label, entry, trap] of /** @type {Array<[string, string, typeof scoped]>} */ ([
        ['URL-scoped', scopedEntry, scoped], ['unscoped', unscopedEntry, unscoped]])) {
        reset();
        assert.notEqual(await control(entry), 0, `${format}: the wall never serves the repository`);
        assert.ok(trap.called().includes('get'), `${format}: plain Git asks the ${label} helper`);
        assert.ok(seen.some(Boolean), `${format}: and sends the login that helper answered with`);
      }
      reset();
      process.env.GIT_CONFIG_PARAMETERS = `${scopedEntry} ${unscopedEntry}`;
      const launched = spy.readers().length;
      const read = await discover(f);
      assert.equal(read.coverage.catalog.state, 'unavailable', `${format}: ${JSON.stringify(read.coverage.catalog)}`);
      assert.ok(seen.length > 0, `${format}: the reader did contact the private host`);
      assert.deepEqual(seen.filter(Boolean), [], `${format}: and sent no credential to it`);
      assert.deepEqual(scoped.called(), [], `${format}: the URL-scoped helper was never run`);
      assert.deepEqual(unscoped.called(), [], `${format}: neither was the unscoped one`);
      const launches = spy.readers().slice(launched);
      assert.ok(launches.length >= 1);
      for (const launch of launches) {
        assert.equal(launch.options.env.GIT_CONFIG_PARAMETERS, `${scopedEntry} ${unscopedEntry} 'credential.helper='`,
          `${format}: the inherited entries are kept, and the last word is an empty helper`);
      }
      assert.deepEqual(fs.readdirSync(fixture.scratch), [], `${format}: the reader's root was removed`);
    }
  } finally { await f.close(); fixture.cleanup(); }
});

/**
 * A loopback peer that answers 401 to a request without credentials, and records the Authorization and User-Agent
 * headers of every request it gets, `null` when there is none. With credentials it says no such repository, so Git
 * never gets one from it.
 * @param {import('node:test').TestContext} t
 */
async function privateWall(t) {
  /** @type {Array<string | null>} */
  const seen = [];
  /** @type {Array<string | null>} */
  const agents = [];
  const server = http.createServer((request, response) => {
    seen.push(request.headers.authorization ?? null);
    agents.push(request.headers['user-agent'] ?? null);
    if (request.headers.authorization) { response.writeHead(404); response.end('authorized, but no such repository'); return; }
    response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="private"' });
    response.end('private');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  t.after(async () => { await new Promise(resolve => server.close(() => resolve(undefined))); });
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    seen,
    agents,
    url: `http://127.0.0.1:${port}`,
    /** The logins those requests carried, as `user:password`. */
    logins: () => seen.filter(Boolean).map(header => Buffer.from(String(header).replace(/^Basic /, ''), 'base64').toString()),
    reset: () => { seen.length = 0; agents.length = 0; },
  };
}

test('T008 a private source fails visibly: a ~/.netrc login never reaches it, while the user\'s own Git configuration still does', { timeout: 240_000 }, async t => {
  // Everything this test changes in the process environment, taken before the offline fixture changes its own.
  const changed = ['HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'XDG_CONFIG_HOME', 'GIT_CONFIG_GLOBAL',
    'https_proxy', 'HTTPS_PROXY', 'NO_PROXY', 'no_proxy'];
  const saved = Object.fromEntries(changed.map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  const wall = await privateWall(t);
  // A private repository on another Git host, the upstream that discovery reads with Git. Its name never resolves:
  // only the rewrite in the user's own Git configuration sends it to the wall.
  const privateHost = 'https://private.example.test/acme/private';
  github.append(`[url ${JSON.stringify(`${wall.url}/acme/private`)}]\n\tinsteadOf = ${privateHost}\n`);
  stallCatalog(fixture, privateHost);
  // The user's own Git configuration: the fixture's rewrites, the only way for that address to reach the wall.
  const rewrites = fs.readFileSync(github.config, 'utf8');
  // A missed rewrite goes to a closed proxy, so it fails offline and the wall is never contacted.
  const closedPort = await new Promise(resolve => {
    const probe = net.createServer();
    probe.listen(0, '127.0.0.1', () => {
      const { port } = /** @type {import('node:net').AddressInfo} */ (probe.address());
      probe.close(() => resolve(port));
    });
  });
  const home = path.join(fixture.temporary, 'netrc-home');
  const login = 'login netrcuser\npassword netrcpass\n';
  // Each shape is kept only because plain Git sends its login: the control below asserts that for every one.
  const netrcs = /** @type {Array<[string, Record<string, string>]>} */ ([
    ['.netrc with a machine entry', { '.netrc': `machine 127.0.0.1\n${login}` }],
    ['.netrc with a default entry', { '.netrc': `default\n${login}` }],
    // libcurl reads _netrc on Windows only, and only when there is no .netrc.
    ...(process.platform === 'win32' ? [['_netrc alone', { _netrc: `machine 127.0.0.1\n${login}` }]] : []),
  ]);
  // The places the user's own Git configuration can be. The reader's Git home is redirected, so in all but the first the
  // wall is reached only if the reader still reads that configuration where the user keeps it. In the last, both
  // files exist and Git reads the XDG file first, so `~/.gitconfig` has the last word on a single-valued setting.
  const xdgConfig = path.join(home, 'xdg', 'git', 'config');
  /** @param {string} text */
  const writeXdg = text => { fs.mkdirSync(path.dirname(xdgConfig), { recursive: true }); fs.writeFileSync(xdgConfig, text); };
  const ways = /** @type {Array<{ name: string, configure: () => void, keepsOwnGlobal?: boolean, userAgent?: string }>} */ ([
    { name: 'GIT_CONFIG_GLOBAL as the offline fixture sets it', keepsOwnGlobal: true,
      configure: () => { process.env.GIT_CONFIG_GLOBAL = github.config; } },
    { name: 'GIT_CONFIG_GLOBAL unset, the rewrites in ~/.gitconfig', configure: () => {
      delete process.env.GIT_CONFIG_GLOBAL;
      fs.writeFileSync(path.join(home, '.gitconfig'), rewrites);
    } },
    { name: 'GIT_CONFIG_GLOBAL unset, the rewrites only in $XDG_CONFIG_HOME/git/config', configure: () => {
      delete process.env.GIT_CONFIG_GLOBAL;
      process.env.XDG_CONFIG_HOME = path.join(home, 'xdg');
      writeXdg(rewrites);
    } },
    { name: 'GIT_CONFIG_GLOBAL unset, the rewrites in $XDG_CONFIG_HOME/git/config and a User-Agent in both files', userAgent: 'from-dotgitconfig',
      configure: () => {
        delete process.env.GIT_CONFIG_GLOBAL;
        process.env.XDG_CONFIG_HOME = path.join(home, 'xdg');
        writeXdg(`${rewrites}[http]\n\tuserAgent = from-xdg\n`);
        fs.writeFileSync(path.join(home, '.gitconfig'), '[http]\n\tuserAgent = from-dotgitconfig\n');
      } },
  ]);
  /** What names a home folder to Git and libcurl: HOME and USERPROFILE, and on Windows its drive and path too. @param {string} directory */
  const homeOf = directory => {
    const { root } = path.parse(directory);
    return { HOME: directory, USERPROFILE: directory,
      ...(process.platform === 'win32' ? { HOMEDRIVE: root.replace(/[\\/]$/, ''), HOMEPATH: directory.slice(root.length - 1) } : {}) };
  };
  /** Plain Git, as it runs for anyone whose home holds one of those files. */
  const control = () => new Promise(resolve => {
    const child = childProcess.spawn('git', ['clone', '--quiet', '--depth=1', '--branch', 'main', privateHost,
      path.join(fixture.temporary, `control-clone-${randomUUID()}`)], { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, stdio: 'ignore', windowsHide: true });
    child.once('close', code => resolve(code));
  });
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    for (const { name: way, configure, keepsOwnGlobal, userAgent } of ways) {
      for (const [shape, files] of netrcs) {
        const label = `${shape}; ${way}`;
        // A scratch home that holds the login, and what that way keeps there.
        fs.rmSync(home, { recursive: true, force: true });
        fs.mkdirSync(home);
        for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(home, name), text);
        delete process.env.XDG_CONFIG_HOME;
        Object.assign(process.env, homeOf(home), { https_proxy: `http://127.0.0.1:${closedPort}`, HTTPS_PROXY: `http://127.0.0.1:${closedPort}`,
          NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1' });
        configure();
        // Control, so nothing passes by accident: plain Git, in the same environment, sends the login.
        wall.reset();
        assert.notEqual(await control(), 0, `${label}: the wall never serves the repository`);
        assert.ok(wall.logins().includes('netrcuser:netrcpass'), `${label}: plain Git sends the login in the home's netrc file: ${JSON.stringify(wall.seen)}`);
        if (userAgent) assert.deepEqual([...new Set(wall.agents)], [userAgent], `${label}: plain Git reads the XDG file, then ~/.gitconfig`);
        wall.reset();
        const launched = spy.readers().length;
        const read = await discover(f);
        assert.equal(read.coverage.catalog.state, 'unavailable', `${label}: ${JSON.stringify(read.coverage.catalog)}`);
        assert.ok(wall.seen.length > 0, `${label}: the reader did contact the private host, so it read the user's own Git configuration`);
        assert.deepEqual(wall.seen.filter(Boolean), [], `${label}: and sent no login to it`);
        if (userAgent) assert.deepEqual([...new Set(wall.agents)], [userAgent], `${label}: and read both files, in Git's order`);
        assert.equal(fs.existsSync(sourcesFile(fixture)), false, label);
        const launches = spy.readers().slice(launched);
        assert.ok(launches.length >= 1, label);
        for (const { options: { env } } of launches) {
          // The launch leaves every spelling of the home as this process has it: the CLI's own loader and bootstrap start
          // from it, and the reader moves only its Git's home, itself, once it runs.
          assert.equal(env.HOME, process.env.HOME, `${label}: the launch leaves HOME as the server has it`);
          assert.equal(env.USERPROFILE, process.env.USERPROFILE, `${label}: and USERPROFILE`);
          if (process.platform === 'win32') {
            assert.equal(`${env.HOMEDRIVE}${env.HOMEPATH}`, `${process.env.HOMEDRIVE}${process.env.HOMEPATH}`, `${label}: and HOMEDRIVE and HOMEPATH`);
          }
          assert.equal(path.dirname(String(env[CATALOG_GIT_HOME_ENV])), env.TMP, `${label}: the reader's own Git home is a folder in its own root`);
          if (keepsOwnGlobal) assert.equal(env.GIT_CONFIG_GLOBAL, github.config, `${label}: the user's own GIT_CONFIG_GLOBAL is kept`);
        }
        assert.deepEqual(fs.readdirSync(fixture.scratch), [], `${label}: the reader's root, with its home, was removed`);
      }
    }
  } finally { await f.close(); fixture.cleanup(); }
});

/**
 * Run the real reader as a process of its own on the default read of `fixture`'s workspace, or on the request that
 * `given` names, with this process's environment plus `given` and nothing else: no launch from `packs.mjs`, so nothing
 * but `given` names its Git home. A recording preload, which Node loads before the reader's own module as
 * `stallResolutionOf` loads its stall, notes every home variable, and `os.homedir()`, when the reader starts and again
 * at the moment it sends its answer.
 * @param {ReturnType<typeof packFixture>} fixture
 * @param {Record<string, string>} given
 */
async function runReaderAlone(fixture, given) {
  const records = path.join(fixture.temporary, `homes-${randomUUID()}.jsonl`);
  const preload = path.join(fixture.temporary, 'record-homes.mjs');
  fs.writeFileSync(preload, [
    "import fs from 'node:fs';",
    "import os from 'node:os';",
    `const homes = ${JSON.stringify(HOME_VARIABLES)};`,
    'const note = when => fs.appendFileSync(process.env.DUDE_TEST_HOME_RECORDS, JSON.stringify({',
    "  when, ...Object.fromEntries(homes.map(key => [key, process.env[key] ?? null])), homedir: os.homedir() }) + '\\n');",
    "note('start');",
    'const send = process.send?.bind(process);',
    "if (send) process.send = (...args) => { note('answer'); return send(...args); };",
    '',
  ].join('\n'));
  const environment = { ...process.env, DUDE_TEST_HOME_RECORDS: records,
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ? `${process.env.NODE_OPTIONS} ` : ''}--import=${pathToFileURL(preload).href}` };
  delete environment[CATALOG_REQUEST_ENV];
  delete environment[CATALOG_GIT_HOME_ENV];
  Object.assign(environment, given);
  const answer = await new Promise((resolve, reject) => {
    const child = fork(READER, [fixture.root], { cwd: fixture.root, env: environment, execArgv: [], silent: true });
    // As `packs.mjs` does once a reader is launched: it reads nothing before its start message.
    child.send({ type: 'start', token: null }, () => {});
    /** @type {any} */
    let message;
    let stderr = '';
    child.stdout?.resume();
    child.stderr?.on('data', chunk => { stderr += chunk; });
    child.once('message', value => { message = value; });
    child.once('error', reject);
    child.once('exit', code => (code === 0 && message !== undefined ? resolve(message) : reject(new Error(`the reader exited with ${code} without an answer: ${stderr}`))));
  });
  /** @type {Array<{ when: string } & Record<string, string | null>>} */
  const noted = fs.readFileSync(records, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
  const homesAt = (/** @type {string} */ when) => {
    const { when: _, ...homes } = /** @type {NonNullable<typeof noted[number]>} */ (noted.find(entry => entry.when === when));
    return homes;
  };
  return { answer, started: homesAt('start'), answered: homesAt('answer') };
}

test('T008 the reader moves its own Git home only once it runs, to the folder it was given, and reads nothing without one', { timeout: 90_000 }, async () => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  try {
    // The home this process has, which every reader here is launched with.
    const own = { ...Object.fromEntries(HOME_VARIABLES.map(key => [key, process.env[key] ?? null])), homedir: os.homedir() };
    // As `packs.mjs` makes it: a folder directly in the reader's own temporary root.
    const home = path.join(fixture.scratch, 'home');
    fs.mkdirSync(home);
    const given = await runReaderAlone(fixture, { [CATALOG_GIT_HOME_ENV]: home });
    assert.equal(given.answer.ok, true, JSON.stringify(given.answer));
    assert.deepEqual(given.answer.result.packs.map(/** @param {any} pack */ pack => pack.name), ['alpha']);
    assert.deepEqual(given.started, own, 'the reader starts with the home it was launched with, as any loader that runs first finds it');
    assert.equal(given.answered.HOME, home, 'and by its answer HOME is its own folder');
    assert.equal(given.answered.USERPROFILE, home);
    assert.equal(given.answered.homedir, home, 'os.homedir() follows');
    if (process.platform === 'win32') {
      assert.equal(`${given.answered.HOMEDRIVE}${given.answered.HOMEPATH}`, home, 'every Windows spelling of the home agrees');
    } else {
      for (const key of ['HOMEDRIVE', 'HOMEPATH']) assert.equal(given.answered[key], given.started[key], `${key} is a Windows variable, and stays as it was`);
    }
    // Anything else is no home that this reader owns: it answers unavailable, reads no catalog, and moves nothing.
    const refusals = /** @type {Array<[string, Record<string, string>]>} */ ([
      ['no variable', {}],
      ['an empty value', { [CATALOG_GIT_HOME_ENV]: '' }],
      ['a relative path', { [CATALOG_GIT_HOME_ENV]: 'home' }],
      ['a folder beside the reader\'s root, not in it', { [CATALOG_GIT_HOME_ENV]: path.join(fixture.temporary, 'home') }],
      ['a folder below a folder of the reader\'s root', { [CATALOG_GIT_HOME_ENV]: path.join(fixture.scratch, 'nested', 'home') }],
      ['the reader\'s own root', { [CATALOG_GIT_HOME_ENV]: fixture.scratch }],
      ['a path that climbs out of the root', { [CATALOG_GIT_HOME_ENV]: `${fixture.scratch}${path.sep}..${path.sep}home` }],
    ]);
    for (const [label, variables] of refusals) {
      const refused = await runReaderAlone(fixture, variables);
      assert.deepEqual([refused.answer.ok, refused.answer.reason], [false, 'catalog_unavailable'], `${label}: ${JSON.stringify(refused.answer)}`);
      assert.equal(typeof refused.answer.error, 'string', label);
      assert.equal(refused.answer.result, undefined, `${label}: no catalog was read, though the workspace has one`);
      assert.deepEqual(refused.answered, refused.started, `${label}: no home moved`);
    }
  } finally { fixture.cleanup(); }
});

test('T008 importing the reader moves no home, even with its private Git home set and an IPC channel to answer on', { timeout: 30_000 }, async () => {
  const fixture = packFixture();
  try {
    // As `packs.mjs` launches a reader: the variable names a folder directly in the process's own temporary root.
    const home = path.join(fixture.scratch, 'home');
    fs.mkdirSync(home);
    const importer = path.join(fixture.temporary, 'import-reader.mjs');
    fs.writeFileSync(importer, [
      "import os from 'node:os';",
      `const homes = ${JSON.stringify(HOME_VARIABLES)};`,
      'const snapshot = () => ({ ...Object.fromEntries(homes.map(key => [key, process.env[key] ?? null])), homedir: os.homedir() });',
      'const before = snapshot();',
      `await import(${JSON.stringify(pathToFileURL(READER).href)});`,
      'process.send({ before, after: snapshot() }, () => process.exit(0));',
      '',
    ].join('\n'));
    /** @type {any[]} */
    const messages = await new Promise((resolve, reject) => {
      const child = fork(importer, [], { cwd: fixture.root, env: { ...process.env, [CATALOG_GIT_HOME_ENV]: home }, execArgv: [], silent: true });
      /** @type {any[]} */
      const received = [];
      let stderr = '';
      child.stdout?.resume();
      child.stderr?.on('data', chunk => { stderr += chunk; });
      child.on('message', value => { received.push(value); });
      child.once('error', reject);
      child.once('exit', code => (code === 0 ? resolve(received) : reject(new Error(`the importer exited with ${code}: ${stderr}`))));
    });
    assert.equal(messages.length, 1, 'only the importer answered: importing the module started no read');
    assert.deepEqual(messages[0].after, messages[0].before, 'importing the module moved no home');
  } finally { fixture.cleanup(); }
});

test('T008 a prewritten stop marker holds direct and bootstrap reader process starts until termination', { timeout: 40_000 }, async t => {
  for (const bootstrap of [false, true]) await t.test(bootstrap ? 'bootstrap importer with IPC' : 'direct reader with IPC', async t => {
    const listener = await silentGitListener(t);
    const fixture = packFixture();
    fixture.profile({});
    stallCatalog(fixture, listener.url('git'));
    const home = path.join(fixture.scratch, 'home');
    const marker = path.join(fixture.scratch, CATALOG_STOP_MARKER);
    fs.mkdirSync(home);
    const preload = path.join(fixture.temporary, 'observe-reader-gate.mjs');
    fs.writeFileSync(preload, [
      "import fs from 'node:fs';",
      "import childProcess from 'node:child_process';",
      "import { syncBuiltinESMExports } from 'node:module';",
      `const marker = ${JSON.stringify(marker)};`,
      'const note = (phase, fields = {}) => process.send?.({ phase, ...fields, home: process.env.HOME });',
      'const exists = fs.existsSync;',
      'fs.existsSync = function (file) {',
      '  const present = exists.apply(this, arguments);',
      "  if (file === marker) note('gate', { present });",
      '  return present;',
      '};',
      'const spawn = childProcess.spawnSync;',
      "childProcess.spawnSync = function (...args) { note('spawn', { command: args[0] }); return spawn.apply(this, args); };",
      'syncBuiltinESMExports();',
      '',
    ].join('\n'));
    const importer = path.join(fixture.temporary, 'extension_bootstrap.mjs');
    fs.writeFileSync(importer, [
      "import { pathToFileURL } from 'node:url';",
      'if (process.ppid !== Number(process.env.COPILOT_EXTENSION_PARENT_PID)) process.exit(1);',
      "process.send({ phase: 'bootstrap', home: process.env.HOME });",
      'await import(pathToFileURL(process.env.EXTENSION_PATH).href);',
      '',
    ].join('\n'));
    try {
      for (const held of [true, false]) {
        if (held) fs.writeFileSync(marker, '');
        else fs.unlinkSync(marker);
        const env = { ...process.env, TMP: fixture.scratch, TEMP: fixture.scratch, TMPDIR: fixture.scratch,
          [CATALOG_GIT_HOME_ENV]: home, GIT_TERMINAL_PROMPT: '0',
          NODE_OPTIONS: `${process.env.NODE_OPTIONS ? `${process.env.NODE_OPTIONS} ` : ''}--import=${pathToFileURL(preload).href}`,
          ...(bootstrap ? { EXTENSION_PATH: READER, COPILOT_EXTENSION_PARENT_PID: String(process.pid) } : {}) };
        delete env[CATALOG_REQUEST_ENV];
        const child = childProcess.spawn(process.execPath, bootstrap ? [importer, READER, fixture.root] : [READER, fixture.root],
          { cwd: fixture.root, env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
        // As `packs.mjs` does once a reader is launched: it reads nothing before its start message.
        child.send({ type: 'start', token: null }, () => {});
        /** @type {any[]} */
        const messages = [];
        let stderr = '';
        child.stderr?.on('data', chunk => { stderr += chunk; });
        child.on('error', error => { stderr += error.message; });
        const ready = new Promise(resolve => child.on('message', message => {
          const value = /** @type {any} */ (message);
          messages.push(value);
          if (value.phase === 'gate' || value.phase === 'spawn') resolve(value);
        }));
        const closed = new Promise(resolve => child.once('close', () => resolve(undefined)));
        const exited = closed.then(() => { throw new Error(`reader exited instead of holding/reaching Git: ${stderr}`); });
        const watchdog = setTimeout(() => child.kill('SIGKILL'), 8_000);
        try {
          const reached = /** @type {any} */ (await Promise.race([ready, exited]));
          assert.equal(reached.phase, 'gate', 'the marked reader reached its gate before starting any process');
          assert.equal(reached.present, held);
          assert.equal(reached.home, home, 'the gate runs only after the private Git-home redirect');
          if (bootstrap) assert.equal(messages.find(message => message.phase === 'bootstrap')?.home, process.env.HOME,
            'the bootstrap retains its launch home before importing the reader');
          if (held) {
            // Readiness is the actual marker check immediately before the
            // process-start primitive, not a startup-delay assumption.
            await new Promise(resolve => setTimeout(resolve, 100));
            assert.equal(messages.some(message => message.phase === 'spawn'), false, 'the marked reader started no process');
            assert.equal(listener.connections, 0, 'the marked reader never contacted its valid source');
            assert.equal(child.exitCode, null, 'the gate holds instead of throwing or exiting');
            assert.equal(child.signalCode, null);
          } else {
            await Promise.race([listener.connected(), exited]);
            assert.equal(listener.connections, 1, 'the otherwise identical unmarked control reached the real Git peer');
            assert.equal(listener.open, 1);
            assert.ok(messages.some(message => message.phase === 'spawn' && message.command === 'git'));
          }
          t.diagnostic(JSON.stringify({ bootstrap, held, messages, connections: listener.connections, open: listener.open }));
        } finally {
          clearTimeout(watchdog);
          const tree = await readerTree(child.pid);
          // End the reader first on Windows, so even a gate-deletion mutant
          // cannot start a fallback while teardown stops its recorded Git.
          if (process.platform === 'win32') child.kill('SIGKILL');
          else {
            try { process.kill(-Number(child.pid), 'SIGKILL'); }
            catch (error) { if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ESRCH') throw error; }
          }
          await closed;
          assert.deepEqual(await stopRecorded(tree), [], 'the test stopped its exact reader/tree identities');
          const until = performance.now() + 1_000;
          while (listener.open && performance.now() < until) await new Promise(resolve => setTimeout(resolve, 25));
          assert.equal(listener.open, 0, 'teardown stopped Git without releasing the peer');
        }
      }
    } finally { fixture.cleanup(); }
  });
});

test('T008 importing a marked reader patches no spawnSync binding and changes no server environment', { timeout: 15_000 }, async () => {
  assert.equal(CATALOG_STOP_MARKER, 'reader-stop', 'the private stop marker has its fixed filename');
  const fixture = packFixture();
  const home = path.join(fixture.scratch, 'home');
  fs.mkdirSync(home);
  fs.writeFileSync(path.join(fixture.scratch, CATALOG_STOP_MARKER), '');
  const importer = path.join(fixture.temporary, 'import-marked-reader.mjs');
  fs.writeFileSync(importer, [
    "import childProcess, { spawnSync } from 'node:child_process';",
    "import fs from 'node:fs';",
    "import os from 'node:os';",
    "import path from 'node:path';",
    'const before = { ...process.env };',
    'const original = childProcess.spawnSync, named = spawnSync;',
    `await import(${JSON.stringify(pathToFileURL(READER).href)});`,
    'const changedKeys = [...new Set([...Object.keys(before), ...Object.keys(process.env)])].filter(key => before[key] !== process.env[key]);',
    'const patched = original !== childProcess.spawnSync || named !== spawnSync;',
    'const result = patched ? null : spawnSync(process.execPath, ["-e", "process.stdout.write(\'still-runs\')"], { encoding: "utf8" });',
    `process.send({ patched, changedKeys, markerPresent: fs.existsSync(path.join(os.tmpdir(), ${JSON.stringify(CATALOG_STOP_MARKER)})),`,
    '  status: result?.status, stdout: result?.stdout }, () => process.exit(0));',
    '',
  ].join('\n'));
  const before = { ...process.env }, original = childProcess.spawnSync, named = spawnSync;
  const child = fork(importer, [], { cwd: fixture.root, env: { ...process.env, [CATALOG_GIT_HOME_ENV]: home }, execArgv: [], silent: true });
  /** @type {any[]} */
  const messages = [];
  let stderr = '';
  child.stdout?.resume();
  child.stderr?.on('data', chunk => { stderr += chunk; });
  child.on('message', message => { messages.push(message); });
  const closed = new Promise(resolve => child.once('close', code => resolve(code)));
  const watchdog = setTimeout(() => child.kill('SIGKILL'), 5_000);
  try {
    assert.equal(await closed, 0, `the import-only child answered and exited: ${stderr}`);
    assert.equal(messages.length, 1, 'only the importer answered, not a catalog read');
    assert.equal(messages[0].markerPresent, true, 'the marker and private home belong to the importing process\'s real temp root');
    assert.equal(messages[0].patched, false, 'a mere import changed neither the default nor named spawnSync');
    assert.deepEqual(messages[0].changedKeys, [], 'a mere import changed no environment variable');
    assert.deepEqual([messages[0].status, messages[0].stdout], [0, 'still-runs'], 'spawnSync still returns its real result with the marker present');
    assert.equal(childProcess.spawnSync, original);
    assert.equal(spawnSync, named);
    assert.deepEqual(Object.keys(process.env).filter(key => before[key] !== process.env[key]), [], 'the server environment stayed unchanged');
  } finally { clearTimeout(watchdog); child.kill('SIGKILL'); await closed; fixture.cleanup(); }
});

test('T008 discovery reads the default and every saved source once, with source-qualified rows and server-side provenance', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.catalog(['alpha', 'bravo', 'twin']);
  const github = offlineGitHub(t, fixture);
  const upstream = github.publish('acme/upstream', ['alpha'], { folder: 'packs' });
  const packs = github.publish('acme/dude-packs', ['twin', 'rust', 'zeta']);
  const team = localSource(fixture, 'team-packs', ['twin', 'ui']);
  // A development bundle: its library is the default, and its upstream is read beside it as a source of its own.
  fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
    `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: upstream.url, source_ref: 'main' })}\n\`\`\`\n`);
  const commit = 'a'.repeat(40);
  fixture.profile({
    // A pinned install from a saved GitHub source: its ref is ignored, so it still matches that source.
    rust: fixture.entry('rust', { type: 'remote', repository: packs.url, requested_ref: commit, resolved_commit: commit, custom: true }),
    ui: fixture.entry('ui', { type: 'local', location: fs.realpathSync(team), custom: true }),
    bravo: fixture.entry('bravo', { type: 'local', location: fs.realpathSync(fixture.library) }),
    legacy: fixture.entry('legacy'),
    old: fixture.entry('old', { type: 'remote', repository: 'https://example.test/packs', requested_ref: 'v1', resolved_commit: 'b'.repeat(40) }),
  });
  saveSources(fixture, [remoteEntry('acme/dude-packs'), localEntry(team)]);
  // Project agents and skills named like packs are rows of their own and never source matches, counts or rows.
  fs.mkdirSync(path.join(fixture.root, '.github/agents'), { recursive: true });
  fs.mkdirSync(path.join(fixture.root, '.github/skills/dude-local-twin'), { recursive: true });
  fs.writeFileSync(path.join(fixture.root, '.github/agents/dude-local-rust.agent.md'), '---\nname: Rust\ndescription: A project agent.\n---\n');
  fs.writeFileSync(path.join(fixture.root, '.github/skills/dude-local-twin/SKILL.md'), '---\nname: twin\ndescription: A project skill.\n---\n');
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  const before = snapshotFiles(fixture.root);
  try {
    const body = await discover(f);
    assert.equal(body.coverage.installed.state, 'current');
    assert.deepEqual(body.coverage.catalog, { state: 'current', reason: null, message: null });
    const rows = body.sources.items;
    const [library, bundle, remote, folder] = rows;
    assert.deepEqual(rows.map(/** @param {any} row */ row => [row.scope, row.builtin, row.name]), [
      ['builtin', 'local-library', 'Local library'], ['builtin', 'bundle-upstream', 'Bundle upstream'],
      ['project', null, 'acme/dude-packs'], ['project', null, 'team-packs']]);
    for (const row of rows) assert.match(row.key, /^src_[0-9a-f]{32}$/);
    assert.equal(new Set(rows.map(/** @param {any} row */ row => row.key)).size, 4, 'every source, built-ins included, has its own key');
    assert.equal(body.sources.defaultKey, library.key);
    assert.deepEqual(rows.map(/** @param {any} row */ row => row.default), [true, false, false, false]);
    assert.deepEqual({ status: library.status, count: library.count, uninstalled: library.uninstalled, installed: library.installedNames, location: library.location },
      { status: 'read', count: 3, uninstalled: 2, installed: ['bravo'], location: 'packs' });
    // The development upstream is read-only and managed by upgrade. It is read, and it lists no Available row for the
    // alpha that Local library also lists, so its count is its whole catalog and nothing of it is in Available.
    assert.deepEqual({ status: bundle.status, reason: bundle.reason, message: bundle.message, managedBy: bundle.managedBy,
      count: bundle.count, uninstalled: bundle.uninstalled, repositoryName: bundle.repositoryName, ref: bundle.ref },
    { status: 'read', reason: null, message: null, managedBy: 'bundle-upgrade',
      count: 1, uninstalled: 0, repositoryName: 'acme/upstream', ref: 'main' });
    assert.deepEqual({ type: remote.type, repository: remote.repository, ref: remote.ref, status: remote.status, count: remote.count,
      uninstalled: remote.uninstalled, installed: remote.installedNames },
    { type: 'remote', repository: packs.url, ref: 'main', status: 'read', count: 3, uninstalled: 2, installed: ['rust'] });
    assert.deepEqual({ type: folder.type, location: folder.location, status: folder.status, count: folder.count, installed: folder.installedNames },
      { type: 'local', location: team, status: 'read', count: 2, installed: ['ui'] });
    assert.deepEqual(body.sources.unmatched, { unlisted: 2, unknown: 0 }, 'unmatched records are disclosed without inventing a source row');
    assert.equal(body.sources.state, 'current');
    assert.equal(body.sources.savedIn, '.dude/metadata/pack-sources.md');
    assert.equal(body.sources.sourcesRevision, savedRevision(fixture));
    // One reader per source, once; each saved source is read by key and revision, never by a path or ref, and the
    // upstream by the one closed request that names nothing.
    const requests = spy.readers().map(readerRequest);
    assert.equal(requests.filter(request => request.op === 'default').length, 1);
    assert.deepEqual(requests.filter(request => request.op === 'upstream'), [{ op: 'upstream' }]);
    assert.deepEqual(requests.filter(request => request.op === 'source').map(request => [request.index, request.document, request.list]).sort(),
      [[0, 'configured', true], [1, 'configured', true]]);
    assert.ok(requests.every(request => request.op !== 'source' || request.revision === body.sources.sourcesRevision));
    // Installed rows, in profile order, carry their server-matched source; the name join never decides it.
    assert.deepEqual(body.items.filter(/** @param {any} item */ item => item.installed).map(/** @param {any} item */ item =>
      [item.key, item.sourceKey, item.provenance, item.description === null]), [
      ['pack:rust', remote.key, 'source', false], ['pack:ui', folder.key, 'source', false], ['pack:bravo', library.key, 'source', false],
      ['pack:legacy', null, 'unlisted', true], ['pack:old', null, 'unlisted', true]]);
    // Same-name Available rows stay separate, one per source, and a name that is installed leaves none.
    const available = body.items.filter(/** @param {any} item */ item => !item.installed);
    assert.deepEqual(available.map(/** @param {any} item */ item => [item.key, item.name, item.sourceKey, item.provenance]), [
      [`pack:alpha@${library.key}`, 'alpha', library.key, null], [`pack:twin@${library.key}`, 'twin', library.key, null],
      [`pack:twin@${remote.key}`, 'twin', remote.key, null], [`pack:zeta@${remote.key}`, 'zeta', remote.key, null],
      [`pack:twin@${folder.key}`, 'twin', folder.key, null]]);
    assert.equal(new Set(body.items.map(/** @param {any} item */ item => item.key)).size, body.items.length, 'row keys are unique');
    assert.deepEqual(body.project.items.map(/** @param {any} item */ item => item.key), ['project:agent:dude-local-rust', 'project:skill:dude-local-twin']);
    assert.equal(JSON.stringify(body.sources).includes('project:'), false, 'no project row is a source match, count or row');
    assert.deepEqual(snapshotFiles(fixture.root), before);
    assert.deepEqual(fs.readdirSync(fixture.scratch), []);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 matched-but-unavailable metadata stays unavailable, and only an unmatched record uses the default catalog by name', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.catalog(['alpha', 'unlisted-pack']);
  const github = offlineGitHub(t, fixture);
  const packs = github.publish('acme/dude-packs', ['rust']);
  const commit = 'c'.repeat(40);
  fixture.profile({
    rust: fixture.entry('rust', { type: 'remote', repository: packs.url, requested_ref: commit, resolved_commit: commit, custom: true }),
    'unlisted-pack': fixture.entry('unlisted-pack'),
  });
  saveSources(fixture, [remoteEntry('acme/dude-packs')]);
  const f = await packHttpFixture(fixture);
  try {
    const first = await discover(f);
    assert.equal(first.items.find(/** @param {any} item */ item => item.name === 'rust').description, 'rust full description <script>inert()</script>');
    assert.equal(first.items.find(/** @param {any} item */ item => item.name === 'unlisted-pack').description,
      'unlisted-pack full description <script>inert()</script>', 'an unmatched record keeps today\'s by-name default lookup');
    // The matched source stops answering. Its record's metadata is not borrowed from another catalog.
    github.unpublish('acme/dude-packs');
    fixture.catalog(['rust'], fixture.library);
    const second = await discover(f);
    const rust = second.items.find(/** @param {any} item */ item => item.name === 'rust');
    assert.deepEqual({ description: rust.description, use_cases: rust.use_cases, provenance: rust.provenance, sourceKey: rust.sourceKey !== null },
      { description: null, use_cases: null, provenance: 'source', sourceKey: true },
      'the default library now has a rust, but it is not this record\'s source');
    assert.equal(second.items.find(/** @param {any} item */ item => item.name === 'unlisted-pack').description,
      'unlisted-pack full description <script>inert()</script>');
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 a failing source leaves the others\' results, with known coverage; every unavailable case is explicit', { timeout: 75_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha', 'bravo']);
  const github = offlineGitHub(t, fixture);
  // GitHub sources are read over the stand-in; the folder layout cases use saved folders, and the remote layout
  // and metadata refusals are covered by the add tests. The stalled repository's reader stops progressing, so
  // only its owner's 30-second GitHub deadline ends it.
  github.publish('acme/good', ['rust']);
  github.hang('acme/slow');
  const hollow = localSource(fixture, 'hollow-packs', []);
  const broken = localSource(fixture, 'broken-packs', []);
  fs.mkdirSync(path.join(broken, 'broken'), { recursive: true });
  fs.writeFileSync(path.join(broken, 'broken/pack.md'), '---\nname: broken\nuse-cases: ui\n---\n');
  const team = localSource(fixture, 'team-packs', ['ui']);
  const vanished = localSource(fixture, 'vanished', ['gone']);
  // A saved folder is read as given, so only a folder a GitHub folder URL names can be missing from its repository.
  saveSources(fixture, [remoteEntry('acme/good'), { ...remoteEntry('acme/good'), folder: 'nocat' }, localEntry(hollow), localEntry(broken),
    remoteEntry('acme/unpublished'), remoteEntry('acme/slow'), localEntry(team), localEntry(vanished)]);
  fs.rmSync(vanished, { recursive: true });
  const f = await packHttpFixture(fixture);
  try {
    const body = await discover(f);
    const byName = new Map(body.sources.items.map(/** @param {any} row */ row => [row.name, row]));
    const summary = (/** @type {any} */ row) => ({ status: row.status, reason: row.reason, count: row.count, uninstalled: row.uninstalled });
    assert.deepEqual(summary(byName.get('Local library')), { status: 'read', reason: null, count: 2, uninstalled: 2 });
    assert.deepEqual(summary(byName.get('acme/good')), { status: 'read', reason: null, count: 1, uninstalled: 1 });
    assert.deepEqual(summary(byName.get('hollow-packs')), { status: 'read', reason: null, count: 0, uninstalled: 0 }, 'a valid empty catalog is zero, not unavailable');
    assert.deepEqual(summary(byName.get('team-packs')), { status: 'read', reason: null, count: 1, uninstalled: 1 });
    for (const [name, reason] of [['broken-packs', 'catalog_metadata'], ['acme/good/nocat', 'catalog_missing'],
      ['acme/unpublished', 'catalog_unreachable'], ['acme/slow', 'catalog_timeout'], ['vanished', 'source_unavailable']]) {
      const row = byName.get(name);
      // A stalled read ends at its deadline, or as unconfirmed cleanup if its tree kill reported a failure.
      const expected = name === 'acme/slow' && row.reason === 'catalog_cleanup_failed' ? 'catalog_cleanup_failed' : reason;
      assert.deepEqual({ status: row.status, reason: row.reason, count: row.count, uninstalled: row.uninstalled },
        { status: 'unavailable', reason: expected, count: null, uninstalled: null }, name);
      assert.equal(typeof row.message, 'string', `${name} says why`);
      assert.notEqual(row.key, null, `${name} keeps its saved identity while unavailable`);
    }
    assert.equal(body.coverage.catalog.state, 'partial');
    assert.equal(body.coverage.catalog.reason, 'sources_partial');
    assert.match(body.coverage.catalog.message, /5 could not be read, which is not a confirmed empty list/);
    assert.deepEqual(body.items.filter(/** @param {any} item */ item => !item.installed).map(/** @param {any} item */ item => item.name),
      ['alpha', 'bravo', 'rust', 'ui'], 'the readable sources\' packs stay, in source order');
    // Every saved source, readable or not, is still a row, so none was silently dropped.
    assert.equal(body.sources.items.length, 1 + 8);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 coverage is unavailable when no catalog could be read, and partial when only the saved sources are unreadable', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const github = offlineGitHub(t, fixture);
  github.publish('acme/good', ['rust']);
  const f = await packHttpFixture(fixture);
  try {
    // No library and no recorded upstream: nothing is the default, and the one saved source is unreachable.
    fs.rmSync(fixture.library, { recursive: true });
    saveSources(fixture, [remoteEntry('acme/unpublished')]);
    const none = await discover(f);
    assert.equal(none.coverage.catalog.state, 'unavailable');
    assert.equal(none.coverage.catalog.reason, 'catalog_unreachable');
    assert.equal(none.catalog, null, 'with no catalog folder and no upstream there is no default list: a missing catalog is never an empty one');
    // An unreadable sources document is unavailable, never an empty list, and the default read still stands.
    fixture.catalog(['alpha']);
    for (const unreadable of ['not a sources document', '# Sources\n\n```json\n{"sources":[]}\n```\n\n```json\n{"sources":[]}\n```\n']) {
      fs.writeFileSync(sourcesFile(fixture), unreadable);
      const body = await discover(f);
      assert.equal(body.sources.state, 'unavailable');
      assert.equal(body.sources.reason, 'sources_unavailable');
      assert.equal(body.sources.sourcesRevision, null);
      assert.deepEqual(body.sources.items.map(/** @param {any} row */ row => row.builtin), ['local-library'], 'only the derived built-ins');
      assert.equal(body.coverage.catalog.state, 'partial');
      assert.equal(body.coverage.catalog.reason, 'sources_unavailable');
      assert.equal(body.sources.items[0].status, 'read');
      assert.equal(fs.readFileSync(sourcesFile(fixture), 'utf8'), unreadable, 'never reset');
    }
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 a recorded source is Unknown, not Unlisted, when the sources it might match cannot be read', async t => {
  const fixture = packFixture();
  fixture.catalog(['alpha']);
  offlineGitHub(t, fixture);
  fixture.profile({
    alpha: fixture.entry('alpha', { type: 'local', location: fs.realpathSync(fixture.library) }),
    other: fixture.entry('other', { type: 'remote', repository: 'https://github.com/acme/elsewhere', requested_ref: 'main', resolved_commit: null, custom: true }),
    legacy: fixture.entry('legacy', { type: 'remote', repository: 'https://github.com/acme/elsewhere', requested_ref: 'main', resolved_commit: null }),
  });
  const f = await packHttpFixture(fixture);
  try {
    const items = async () => (await call(f.instance.url, { path: '/api/packs' })).json();
    const readable = await items();
    assert.deepEqual(readable.items.map(/** @param {any} item */ item => [item.name, item.provenance]),
      [['alpha', 'source'], ['other', 'unlisted'], ['legacy', 'unlisted']]);
    fs.mkdirSync(path.dirname(sourcesFile(fixture)), { recursive: true });
    fs.writeFileSync(sourcesFile(fixture), 'broken');
    const unreadable = await items();
    // 096: only a saved source can be what a custom record names; an unmarked record follows the built-ins.
    assert.deepEqual(unreadable.items.map(/** @param {any} item */ item => [item.name, item.provenance]),
      [['alpha', 'source'], ['other', 'unknown'], ['legacy', 'unlisted']], 'a built-in match stands; a custom record cannot be called unlisted');
    assert.deepEqual(unreadable.sources.unmatched, { unlisted: 1, unknown: 1 });
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 in a released install the recorded upstream is the default and is the one source read', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fs.rmSync(fixture.library, { recursive: true });
  const github = offlineGitHub(t, fixture);
  const upstream = github.publish('acme/upstream', ['alpha', 'bravo'], { folder: 'packs' });
  fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
    `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: upstream.url, source_ref: 'main' })}\n\`\`\`\n`);
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    const before = await (await call(f.instance.url, { path: '/api/packs' })).json();
    assert.equal(before.sources.items.length, 1, 'no local library, so the upstream is the only built-in');
    assert.deepEqual({ builtin: before.sources.items[0].builtin, default: before.sources.items[0].default, status: before.sources.items[0].status,
      reason: before.sources.items[0].reason }, { builtin: 'bundle-upstream', default: true, status: 'not_read', reason: null });
    assert.equal(spy.readers().length, 0, 'browsing reads nothing');
    const body = await discover(f);
    const [row] = body.sources.items;
    assert.deepEqual({ default: row.default, status: row.status, count: row.count, managedBy: row.managedBy },
      { default: true, status: 'read', count: 2, managedBy: 'bundle-upgrade' });
    assert.equal(body.sources.defaultKey, row.key);
    assert.deepEqual(body.items.map(/** @param {any} item */ item => item.key), [`pack:alpha@${row.key}`, `pack:bravo@${row.key}`]);
    assert.equal(spy.readers().length, 1);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 browsing is not discovery: the plain read describes saved sources, reads no catalog and starts no GitHub helper', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.hold('acme/slow');
  github.hold('acme/other');
  const team = localSource(fixture, 'team-packs', ['ui']);
  saveSources(fixture, [remoteEntry('acme/slow'), remoteEntry('acme/other')]);
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    const started = performance.now();
    const body = await (await call(f.instance.url, { path: '/api/packs' })).json();
    assert.ok(performance.now() - started < 2_000, 'no catalog acquisition delays the read');
    assert.deepEqual(body.coverage.catalog, { state: 'not_read', reason: 'catalog_not_read',
      message: 'The catalog is read only when you choose Reload.' });
    assert.equal(body.coverage.installed.state, 'empty', 'installed packs and the profile stay usable');
    assert.equal(body.catalog, null);
    assert.deepEqual(body.items, [], 'Available is unknown, not an empty list');
    for (const row of body.sources.items) {
      assert.deepEqual({ status: row.status, count: row.count, uninstalled: row.uninstalled }, { status: 'not_read', count: null, uninstalled: null });
    }
    assert.deepEqual(body.sources.items.map(/** @param {any} row */ row => row.name), ['Local library', 'acme/slow', 'acme/other']);
    assert.equal(spy.readers().length, 0, 'only GitHub sources are saved, so describing them needs no helper');
    assert.deepEqual(github.requests, [], 'nothing asked GitHub');
    // A saved local folder is described, by key, in a helper that reads no catalog.
    saveSources(fixture, [remoteEntry('acme/slow'), localEntry(team)]);
    const withFolder = await (await call(f.instance.url, { path: '/api/packs' })).json();
    assert.deepEqual(spy.readers().map(readerRequest).map(request => [request.op, request.list]), [['source', false]]);
    assert.equal(withFolder.sources.items[2].status, 'not_read');
    assert.match(withFolder.sources.items[2].key, /^src_[0-9a-f]{32}$/);
    assert.deepEqual(github.requests, []);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 discovery is single-flight, separate from the automatic read, and never cached', { timeout: 45_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({ legacy: fixture.entry('legacy') });
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  // A network that stalls: the reader's own 15-second request bound ends the source's read.
  github.hold('acme/slow');
  saveSources(fixture, [remoteEntry('acme/slow')]);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  const f = await packHttpFixture(fixture);
  /** @type {ProcessRow[][]} */
  let trees = [];
  try {
    const first = call(f.instance.url, { path: DISCOVER });
    const second = call(f.instance.url, { path: DISCOVER });
    await github.connected('acme/slow');
    trees = await Promise.all(spy.readers().map(reader => readerTree(reader.child.pid)));
    // While discovery stalls, the automatic read answers at once with the profile and sources.
    const started = performance.now();
    const automatic = await (await call(f.instance.url, { path: '/api/packs' })).json();
    assert.ok(performance.now() - started < 3_000, 'the automatic read does not wait for discovery');
    assert.equal(automatic.coverage.catalog.state, 'not_read');
    assert.deepEqual(automatic.items.map(/** @param {any} item */ item => item.name), ['legacy']);
    const bodies = await Promise.all([first, second].map(async response => (await response).json()));
    assert.deepEqual(bodies[0].sources.items.map(/** @param {any} row */ row => row.status), ['read', 'unavailable']);
    assert.equal(bodies[0].sources.items[1].reason, 'catalog_unreachable', 'the stalled request ended at its own bound');
    assert.deepEqual(bodies[1].sources.items, bodies[0].sources.items, 'both tabs received the one read');
    // The default plus the one saved source: one reader each, once, for both requests.
    assert.deepEqual(spy.readers().map(readerRequest).map(request => request.op).sort(), ['default', 'source']);
    assert.equal(github.open, 0);
    await assertTreeStops({ t, spy, kills, trees: trees.filter(tree => tree.length), scratch: fs.readdirSync(fixture.scratch) });
    // A finished read is not a cache: the next discovery reads again.
    github.unpublish('acme/slow');
    const launched = spy.readers().length;
    const third = await call(f.instance.url, { path: '/api/packs?discover=1' });
    assert.equal(third.status, 200);
    assert.ok(spy.readers().length > launched);
    assert.equal(f.instance.catalogRead, null);
  } finally { await f.close(); for (const tree of trees) await stopRecorded(tree); fixture.cleanup(); }
});

/**
 * Roots left after readers were stopped. A reader keeps its checkout root only when
 * its stop stayed unconfirmed: its tree kill reported a failure (Windows taskkill
 * occasionally does for a process that is already exiting), or it ran out of the
 * stop window. Every other root was removed after its confirmed stop, and every
 * failed kill must have kept its own.
 * @param {import('node:test').TestContext} t
 * @param {ReturnType<typeof spawnSpy>} spy
 * @param {ReturnType<typeof taskkillSpy>} kills
 * @param {string[]} scratch the roots that remain
 */
function assertKeptRoots(t, spy, kills, scratch) {
  for (const { error } of kills.calls) {
    if (error) t.diagnostic(`taskkill failed, so the stop stayed unconfirmed: ${error.message.replace(/\s+/g, ' ').trim()}`);
  }
  const rootOf = (/** @type {{ options: any }} */ reader) => path.basename(reader.options.env.TMP);
  const readers = spy.readers();
  const failed = readers.filter(({ child }) => kills.failed.has(String(child.pid))).map(rootOf);
  const outOfWindow = readers.filter(({ child }) => kills.calls.some(call => call.args[1] === String(child.pid) && !call.error
    && (call.durationMs ?? Infinity) >= 1_500)).map(rootOf);
  for (const root of failed) assert.ok(scratch.includes(root), `a stop that was not confirmed keeps its root: ${root}`);
  for (const root of scratch) {
    assert.ok(failed.includes(root) || outOfWindow.includes(root), `every other root was removed after its confirmed stop: ${root}`);
  }
}
isolatedTest('T008 at most four readers are ever active, and every source is read exactly once', { timeout: 60_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  const names = ['one', 'two', 'three', 'four', 'five'];
  // Networks that stall: each reader's own 15-second request bound ends its read.
  for (const name of names) github.hold(`acme/${name}`);
  saveSources(fixture, names.map(name => remoteEntry(`acme/${name}`)));
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    const body = await discover(f);
    const readers = spy.readers();
    assert.equal(readers.length, 1 + names.length, 'the default and each saved source, once');
    // Process lifetimes never overlap beyond four, however many are queued.
    const events = readers.flatMap(reader => [[reader.spawnedAt, 1], [reader.exitedAt ?? Infinity, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let active = 0, peak = 0;
    for (const [, delta] of events) { active += delta; peak = Math.max(peak, active); }
    assert.ok(peak <= 4, `at most four readers were alive at once: ${peak}`);
    assert.ok(peak >= 3, `the pool really ran readers together: ${peak}`);
    // A source is contacted once, and no more than once, however many were queued.
    assert.equal(github.records.length, names.length, 'each stalled source was contacted exactly once: ' + github.records.length);
    assert.deepEqual(names.map(name => github.connections(`acme/${name}`)), names.map(() => 1));
    const stalled = body.sources.items.slice(1);
    assert.deepEqual(stalled.map(/** @param {any} row */ row => row.status), names.map(() => 'unavailable'));
    // Each ended at its own request bound, or as unconfirmed cleanup exactly where a tree kill reported a failure.
    assert.ok(stalled.filter(/** @param {any} row */ row => row.reason === 'catalog_cleanup_failed').length >= kills.failed.size,
      'every failed tree kill is an unconfirmed cleanup, and nothing else is a cleanup failure but a stop that ran out of its window');
    assert.ok(stalled.every(/** @param {any} row */ row => ['catalog_unreachable', 'catalog_cleanup_failed'].includes(row.reason)),
      JSON.stringify(stalled.map(/** @param {any} row */ row => row.reason)));
    assert.equal(body.coverage.catalog.state, 'partial');
    if (!kills.failed.size) {
      // The same bound holds for the stalled requests the readers held open.
      const stamps = github.records.flatMap(record => [[record.acceptedAt, 1], [record.closedAt ?? Infinity, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      let open = 0, peakOpen = 0;
      for (const [, delta] of stamps) { open += delta; peakOpen = Math.max(peakOpen, open); }
      assert.ok(peakOpen <= 4, `at most four stalled connections were open at once: ${peakOpen}`);
      assert.equal(github.open, 0);
    }
    assertKeptRoots(t, spy, kills, fs.readdirSync(fixture.scratch));
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 cancelling a discovery stops every active reader\'s tree and never starts a queued one', { timeout: 45_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  const names = ['one', 'two', 'three', 'four', 'five', 'six'];
  for (const name of names) github.hold(`acme/${name}`);
  saveSources(fixture, names.map(name => remoteEntry(`acme/${name}`)));
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  const f = await packHttpFixture(fixture);
  const controller = new AbortController();
  /** @type {ProcessRow[][]} */
  let trees = [];
  try {
    const reading = call(f.instance.url, { path: DISCOVER, signal: controller.signal }).catch(error => error);
    // The default read finishes at once; stalled requests fill the pool and the rest of the sources wait.
    const until = Date.now() + 10_000;
    while (github.records.length < 2 && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(github.records.length >= 2, `at least two readers reached their stalled source: ${github.records.length}`);
    trees = await Promise.all(spy.readers().map(reader => readerTree(reader.child.pid)));
    const aborted = performance.now();
    controller.abort();
    assert.ok((await reading) instanceof Error);
    // The instance close waits for the cancelled read's trees to stop, so this returns only once they have.
    assert.equal(await closeInstance(f.instanceId), true);
    assert.ok(performance.now() - aborted < 6_000, 'every tree stopped within its stop window');
    // The pool holds four readers, the default among them while it runs, so the cancelled read started at most
    // the default and four sources. The two that were still waiting never started.
    assert.ok(github.records.length <= 4, 'the queued sources never reached GitHub: ' + github.records.length);
    assert.ok(spy.readers().length <= 1 + 4, `the default plus at most the four that were running: ${spy.readers().length}`);
    assert.ok(spy.readers().length >= 3);
    // A killed reader's loopback connection is reaped a moment after its process ends, and four trees end together.
    const reaping = performance.now() + 3_000;
    while (github.open && performance.now() < reaping) await new Promise(resolve => setTimeout(resolve, 25));
    if (!kills.failed.size) assert.equal(github.open, 0, 'no reader still holds a stalled connection');
    assertKeptRoots(t, spy, kills, fs.readdirSync(fixture.scratch));
    for (const tree of trees.filter(members => members.length)) {
      assert.deepEqual(await survivorsAfterBound(tree), [], 'no process recorded from a reader tree survived its stop');
    }
  } finally { await f.close(); for (const tree of trees) await stopRecorded(tree); fixture.cleanup(); }
});

/* -------------------------------------------------------------------------
 * T008: removing a saved source. A source is removable unless an installed
 * pack records it, and removing deletes only its entry: no catalog is read and
 * nothing installed is touched.
 * ------------------------------------------------------------------------- */

/** The automatic read: installed, project and source rows, with no catalog. @param {Awaited<ReturnType<typeof packHttpFixture>>} f */
const plainRead = async f => (await call(f.instance.url, { path: '/api/packs' })).json();
/** @param {any} body @returns {Map<string, any>} */
const sourceRows = body => new Map(body.sources.items.map(/** @param {any} row */ row => [row.name, row]));
/** Every file but the saved sources file. @param {ReturnType<typeof packFixture>} fixture */
function filesBesidesSources(fixture) {
  const files = snapshotFiles(fixture.root);
  files.delete(path.normalize(PACK_SOURCES_PATH));
  return files;
}

/**
 * The stop oracle for readers that only describe a folder, as `assertTreeStops` is for readers that run Git. On Windows
 * the cancellation of such a reader, as when a sibling's answer ends a search, goes through taskkill, which can fail for
 * a reader that is already exiting. Production then holds that stop unconfirmed and keeps the reader's root, because an
 * unconfirmed stop may not have stopped everything. So the roots left are exactly those of the readers whose tree kill
 * this test saw fail, and every reader has exited. There is no live tree to look for: such a reader never runs Git.
 * Each seen failure is a test diagnostic. A tree kill or an exit still in flight when the read has reported is awaited,
 * within a bound, so that what is compared is settled.
 * @param {{ t: import('node:test').TestContext, fixture: ReturnType<typeof packFixture>, spy: ReturnType<typeof spawnSpy>, kills: ReturnType<typeof taskkillSpy> }} observed
 */
async function assertRetainedRoots({ t, fixture, spy, kills }) {
  const exited = (/** @type {{ child: import('node:child_process').ChildProcess }} */ { child }) => child.exitCode !== null || child.signalCode !== null;
  const until = performance.now() + 10_000;
  while ((kills.calls.some(call => call.durationMs === undefined) || !spy.readers().every(exited)) && performance.now() < until) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  for (const { error } of kills.calls) {
    if (error) t.diagnostic(`taskkill failed, so the stop stayed unconfirmed: ${error.message.replace(/\s+/g, ' ').trim()}`);
  }
  // Windows reuses PIDs, so a kill is for the latest reader with its PID that had been spawned when it was made.
  const readerOf = (/** @type {{ args: string[], calledAt: number }} */ call) => spy.readers()
    .filter(({ child, spawnedAt }) => String(child.pid) === call.args[1] && spawnedAt <= call.calledAt)
    .reduce((/** @type {ReturnType<typeof spy.readers>[number] | null} */ latest, reader) => (latest && latest.spawnedAt > reader.spawnedAt ? latest : reader), null);
  const kept = kills.calls.filter(call => call.error)
    .map(call => path.basename(/** @type {NonNullable<ReturnType<typeof readerOf>>} */ (readerOf(call)).options.env.TMP)).sort();
  assert.deepEqual(fs.readdirSync(fixture.scratch).sort(), kept, kept.length
    ? 'an unconfirmed stop keeps only its own reader\'s root' : 'every root was removed after its confirmed stop');
  for (const reader of spy.readers()) assert.ok(exited(reader), `reader ${reader.child.pid} has exited`);
}

isolatedTest('T008 remove deletes only the one saved entry, whether the source was never read, cannot be read or its folder is gone', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('acme/good', ['rust']);
  const team = localSource(fixture, 'team-packs', ['ui']);
  const gone = localSource(fixture, 'gone-packs', ['old']);
  const entries = [remoteEntry('acme/good'), remoteEntry('acme/unpublished'), localEntry(team), localEntry(gone)];
  saveSources(fixture, entries);
  fs.rmSync(gone, { recursive: true });
  const spy = spawnSpy(t);
  // Before the first reader launches, so that every tree kill that a removal's sibling cancellation makes is seen.
  const kills = taskkillSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    const plain = await plainRead(f);
    const rows = sourceRows(plain);
    for (const name of ['acme/good', 'acme/unpublished', 'team-packs', 'gone-packs']) {
      assert.deepEqual([rows.get(name).status, rows.get(name).count], ['not_read', null], `${name} was never read`);
      assert.match(rows.get(name).key, /^src_[0-9a-f]{32}$/, `${name} keeps a key even when its folder is gone`);
    }
    const others = filesBesidesSources(fixture);
    const launched = spy.readers().length;
    let revision = plain.sources.sourcesRevision;
    /** @param {string} name @param {any[]} remaining */
    const removeOne = async (name, remaining) => {
      const response = await removeSource(f, fixture, rows.get(name).key, revision);
      assert.equal(response.status, 200, JSON.stringify(response.body));
      assert.deepEqual(Object.keys(/** @type {any} */ (response.body)), ['sourcesRevision'], 'only the new revision is returned');
      assert.equal(/** @type {any} */ (response.body).sourcesRevision, savedRevision(fixture));
      const saved = readPackSources(fixture.root);
      assert.deepEqual(saved.ok && saved.sources, remaining, `${name} alone was removed, and the rest keep their order`);
      revision = /** @type {any} */ (response.body).sourcesRevision;
    };
    // A remote source is found from its text alone, so removing it starts no reader at all.
    await removeOne('acme/unpublished', [entries[0], entries[2], entries[3]]);
    assert.equal(spy.readers().length, launched, 'a remote source is removed without a helper or a catalog read');
    // A saved folder is identified by a helper behind the reader deadlines, never by a read of its packs.
    await removeOne('gone-packs', [entries[0], entries[2]]);
    await removeOne('team-packs', [entries[0]]);
    await removeOne('acme/good', []);
    const requests = spy.readers().slice(launched).map(readerRequest);
    assert.ok(requests.length >= 2 && requests.every(request => request.op === 'source' && request.list === false),
      'removal only describes folders; it never lists a catalog');
    assert.deepEqual(filesBesidesSources(fixture), others, 'nothing but the sources entry changed');
    assert.equal(f.sends.length, 0);
    assert.equal(f.provider.read().requests.length, 0, 'removal is not a Needs You class or request');
    // Finding a folder describes every saved folder at once and cancels the others at the first answer, and on Windows a
    // cancelled reader that is already exiting can make its tree kill fail: its stop is then unconfirmed and its root stays.
    if (process.platform === 'win32') await assertRetainedRoots({ t, fixture, spy, kills });
    else assert.deepEqual(fs.readdirSync(fixture.scratch), []);
    const after = sourceRows(await plainRead(f));
    assert.deepEqual([...after.keys()], ['Local library'], 'only the built-in remains');
  } finally { await f.close(); fixture.cleanup(); }
});

/**
 * A saved folder that never answers, a healthy folder and a repository, in that order, with taskkill spied (or, with
 * `replace`, replaced) before the first reader launches. Removing the healthy folder describes both folders at once, so
 * the stalled folder's reader is alive when the healthy folder's answer ends the search and cancels it.
 * @param {import('node:test').TestContext} t
 * @param {(args: string[], fail: () => void) => void} [replace]
 */
async function stalledSiblingScenario(t, replace) {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('acme/good', ['rust']);
  const stalled = fs.realpathSync(localSource(fixture, 'stalled-share', ['stuck']));
  const healthy = fs.realpathSync(localSource(fixture, 'healthy-packs', ['ui']));
  const entries = [localEntry(stalled), localEntry(healthy), remoteEntry('acme/good')];
  saveSources(fixture, entries);
  stallResolutionOf(t, fixture, stalled);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t, replace);
  const f = await packHttpFixture(fixture);
  return {
    fixture, f, spy, kills, entries,
    /** The key of the folder that is removed: this process is not stalled, so it is the oracle. */
    healthyKey: sharedKey(fixture, entries[1]),
    /** The reader that describes the stalled folder, found by its entry's position in the saved sources. */
    stalledReader: () => spy.readers().find(reader => readerRequest(reader).index === 0),
    /** A reader that a replaced tree kill left running is stopped through its own handle, never by PID. */
    async close() {
      for (const { child } of spy.readers()) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await f.close();
      fixture.cleanup();
    },
  };
}

isolatedTest('T008 on Windows a failed tree kill of the stalled sibling that a removal cancels still removes only the healthy folder\'s entry and keeps only that reader\'s root', {
  timeout: 45_000, skip: process.platform !== 'win32' && 'taskkill stops reader trees only on Windows',
}, async t => {
  // The tree kill is replaced and fails, and kills nothing itself: the stop is unconfirmed, as when taskkill is denied.
  const s = await stalledSiblingScenario(t, (_args, fail) => setImmediate(fail));
  try {
    const others = filesBesidesSources(s.fixture);
    const removed = await removeSource(s.f, s.fixture, s.healthyKey);
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.deepEqual(readPackSources(s.fixture.root).sources, [s.entries[0], s.entries[2]],
      'the healthy folder\'s entry alone was removed, and the rest keep their order');
    assert.deepEqual(filesBesidesSources(s.fixture), others, 'every other project byte is unchanged');
    assert.equal(s.f.sends.length, 0);
    assert.equal(s.f.provider.read().requests.length, 0);
    assert.equal(s.spy.readers().length, 2, 'one describing reader for each saved folder');
    const sibling = s.stalledReader();
    assert.ok(sibling, 'the stalled folder\'s reader was launched');
    assert.deepEqual(s.kills.calls.map(call => call.args), [['/PID', String(sibling.child.pid), '/T', '/F']],
      'the cancellation went through taskkill, for the stalled reader alone');
    assert.ok(s.kills.calls[0].error, 'and its tree kill reported a failure');
    assert.deepEqual(fs.readdirSync(s.fixture.scratch), [path.basename(sibling.options.env.TMP)],
      'exactly the stalled reader\'s root was kept, and the healthy reader\'s was removed');
    await assertRetainedRoots({ t, ...s });
  } finally { await s.close(); }
});

test('T008 on Windows the real taskkill cancels the stalled sibling of a removal, and a root stays only where a tree kill failed', {
  timeout: 45_000, skip: process.platform !== 'win32' && 'taskkill stops reader trees only on Windows',
}, async t => {
  const s = await stalledSiblingScenario(t);
  try {
    const others = filesBesidesSources(s.fixture);
    const removed = await removeSource(s.f, s.fixture, s.healthyKey);
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.deepEqual(readPackSources(s.fixture.root).sources, [s.entries[0], s.entries[2]],
      'the healthy folder\'s entry alone was removed, and the rest keep their order');
    assert.deepEqual(filesBesidesSources(s.fixture), others, 'every other project byte is unchanged');
    const sibling = s.stalledReader();
    assert.ok(sibling, 'the stalled folder\'s reader was launched');
    // So that this is not vacuous: the stalled reader was alive when the answer came, and was stopped by taskkill.
    assert.ok(s.kills.calls.some(call => call.args[1] === String(sibling.child.pid)), 'the cancellation went through taskkill');
    await assertRetainedRoots({ t, ...s });
  } finally { await s.close(); }
});

test('T008 remove refuses a built-in, an unknown key, a stale revision and an unreadable document, and keeps the saved bytes', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  const upstream = github.publish('acme/upstream', ['alpha'], { folder: 'packs' });
  fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
    `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: upstream.url, source_ref: 'main' })}\n\`\`\`\n`);
  const team = localSource(fixture, 'team-packs', ['ui']);
  saveSources(fixture, [localEntry(team)]);
  const f = await packHttpFixture(fixture);
  try {
    const rows = sourceRows(await plainRead(f));
    const saved = fs.readFileSync(sourcesFile(fixture));
    const others = filesBesidesSources(fixture);
    const revision = savedRevision(fixture);
    const unchanged = () => {
      assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), saved, 'the saved sources are the same bytes');
      assert.deepEqual(filesBesidesSources(fixture), others);
    };
    for (const [label, key, status, error] of /** @type {Array<[string, string, number, string]>} */ ([
      ['the local library built-in', rows.get('Local library').key, 422, 'builtin_source'],
      ['the bundle upstream built-in', rows.get('Bundle upstream').key, 422, 'builtin_source'],
      ['a key that no saved source has', `src_${'e'.repeat(32)}`, 422, 'unknown_source'],
    ])) {
      const refused = await removeSource(f, fixture, key, revision);
      assert.deepEqual([refused.status, /** @type {any} */ (refused.body).error], [status, error], label);
      assert.equal(typeof (/** @type {any} */ (refused.body).message), 'string', `${label} says why`);
      unchanged();
    }
    const stale = await removeSource(f, fixture, rows.get('team-packs').key, `sha256:${'0'.repeat(64)}`);
    assert.deepEqual([stale.status, /** @type {any} */ (stale.body).error], [409, 'sources_changed']);
    unchanged();
    // An unreadable document is reported, never reset by a removal.
    fs.writeFileSync(sourcesFile(fixture), '# Pack Sources\n\nnot a sources document\n');
    const garbage = fs.readFileSync(sourcesFile(fixture));
    const unreadable = await removeSource(f, fixture, rows.get('team-packs').key, savedRevision(fixture));
    assert.deepEqual([unreadable.status, /** @type {any} */ (unreadable.body).error], [409, 'sources_unavailable']);
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), garbage);
    // The unreadable document is not "no sources": the plain read says so and the browser keeps its rows unread.
    const plain = await plainRead(f);
    assert.equal(plain.sources.state, 'unavailable');
    assert.equal(plain.sources.sourcesRevision, null);
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 an installed pack from a source blocks its removal and is named; project rows and unrelated records never block', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.catalog(['alpha', 'bravo']);
  const github = offlineGitHub(t, fixture);
  const packs = github.publish('acme/dude-packs', ['rust']);
  const team = fs.realpathSync(localSource(fixture, 'team-packs', ['ui']));
  const spare = fs.realpathSync(localSource(fixture, 'spare-packs', ['extra']));
  const commit = 'd'.repeat(40);
  fixture.profile({
    // Pinned at a commit and recorded without a ref match: a ref never changes which source it came from.
    rust: fixture.entry('rust', { type: 'remote', repository: packs.url, requested_ref: commit, resolved_commit: commit, custom: true }),
    ui: fixture.entry('ui', { type: 'local', location: team, custom: true }),
    bravo: fixture.entry('bravo', { type: 'local', location: fs.realpathSync(fixture.library) }),
    legacy: fixture.entry('legacy'),
    old: fixture.entry('old', { type: 'remote', repository: 'https://example.test/packs', requested_ref: 'v1', resolved_commit: 'b'.repeat(40) }),
  });
  const entries = [remoteEntry('acme/dude-packs'), localEntry(team), remoteEntry('acme/other'), localEntry(spare)];
  saveSources(fixture, entries);
  // A project agent named like the pack installed from the first source is a row of its own, never a blocker.
  fs.mkdirSync(path.join(fixture.root, '.github/agents'), { recursive: true });
  fs.writeFileSync(path.join(fixture.root, '.github/agents/dude-local-extra.agent.md'), '---\nname: Extra\ndescription: A project agent.\n---\n');
  const f = await packHttpFixture(fixture);
  try {
    const rows = sourceRows(await plainRead(f));
    const saved = fs.readFileSync(sourcesFile(fixture));
    const others = filesBesidesSources(fixture);
    /** @param {string} name @param {any[]} blockers */
    const blocked = async (name, blockers) => {
      const refused = await removeSource(f, fixture, rows.get(name).key);
      assert.deepEqual([refused.status, /** @type {any} */ (refused.body).error], [409, 'source_in_use'], name);
      assert.deepEqual(/** @type {any} */ (refused.body).blockers, blockers, `${name}: every blocking pack is named`);
      for (const blocker of blockers) assert.match(/** @type {any} */ (refused.body).message, new RegExp(`\\b${blocker.name}\\b`));
      assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), saved, `${name}: the configuration is preserved`);
    };
    await blocked('acme/dude-packs', [{ kind: 'installed', name: 'rust' }]);
    await blocked('team-packs', [{ kind: 'installed', name: 'ui' }]);
    // The folder moving away does not release its installed pack: the record still names that location.
    const moved = `${team}-moved`;
    fs.renameSync(team, moved);
    await blocked('team-packs', [{ kind: 'installed', name: 'ui' }]);
    fs.renameSync(moved, team);
    // Unreadable installed authority is neither "unused" nor an empty profile.
    const profile = fs.readFileSync(fixture.profilePath);
    fs.writeFileSync(fixture.profilePath, '# Not a profile\n');
    const unreadable = await removeSource(f, fixture, rows.get('acme/other').key);
    assert.deepEqual([unreadable.status, /** @type {any} */ (unreadable.body).error], [409, 'authority_unavailable']);
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), saved);
    fs.writeFileSync(fixture.profilePath, profile);
    // Records from the default library, the legacy record and one from elsewhere belong to no saved source.
    for (const name of ['acme/other', 'spare-packs']) {
      const removed = await removeSource(f, fixture, rows.get(name).key);
      assert.equal(removed.status, 200, `${name}: ${JSON.stringify(removed.body)}`);
    }
    assert.deepEqual(readPackSources(fixture.root).sources, [entries[0], entries[1]]);
    assert.deepEqual(filesBesidesSources(fixture), others, 'no installed record, file or project artifact changed');
  } finally { await f.close(); fixture.cleanup(); }
});

/* -------------------------------------------------------------------------
 * T008: a saved folder that never answers. Resolving a saved folder's real path
 * can block for as long as the OS waits on an unreachable share, so each folder
 * is resolved by a reader of its own. These tests stall that one resolution
 * inside the readers and prove it costs only its own slot.
 * ------------------------------------------------------------------------- */

/** Well under a reader's 5,000 ms deadline: an operation that is not about the stalled folder must not wait for it. */
const ISOLATED_MS = 4_000;

/**
 * Make one folder's real-path resolution never return in every reader that a test
 * starts, as a path on an unreachable share does. Node preloads this module into
 * each reader through NODE_OPTIONS; it blocks `fs.realpathSync` for that one path
 * and nothing else. This process never preloads it, so it resolves the folder
 * normally and stays the oracle for what that folder's key should be.
 * @param {import('node:test').TestContext} t
 * @param {ReturnType<typeof packFixture>} fixture
 * @param {string} folder
 */
function stallResolutionOf(t, fixture, folder) {
  const preload = path.join(fixture.temporary, 'stall-resolution.mjs');
  fs.writeFileSync(preload, [
    "import fs from 'node:fs';",
    "import path from 'node:path';",
    'const stalled = process.env.DUDE_TEST_STALLED_FOLDER;',
    "const same = value => process.platform === 'win32' ? value.toLowerCase() : value;",
    'if (stalled) {',
    '  const resolve = fs.realpathSync;',
    '  const stall = target => {',
    "    if (typeof target === 'string' && same(path.resolve(target)) === same(path.resolve(stalled))) {",
    '      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120_000);',
    '    }',
    '  };',
    '  const guarded = (target, ...rest) => { stall(target); return resolve(target, ...rest); };',
    '  guarded.native = (target, ...rest) => { stall(target); return resolve.native(target, ...rest); };',
    '  fs.realpathSync = guarded;',
    '}',
    '',
  ].join('\n'));
  const saved = process.env.DUDE_TEST_STALLED_FOLDER;
  process.env.DUDE_TEST_STALLED_FOLDER = folder;
  const unload = preloadIntoChildren(preload);
  t.after(() => {
    unload();
    if (saved === undefined) delete process.env.DUDE_TEST_STALLED_FOLDER;
    else process.env.DUDE_TEST_STALLED_FOLDER = saved;
  });
}

/** The key the shared module gives one saved entry; this process is not stalled, so it is the oracle. @param {ReturnType<typeof packFixture>} fixture @param {any} entry */
const sharedKey = (fixture, entry) => describePackSources({ root: fixture.root, sources: [entry], builtins: [] }).sources[0].key;

/** @template T @param {() => Promise<T>} work */
async function timed(work) {
  const started = performance.now();
  const value = await work();
  return { value, ms: performance.now() - started };
}

isolatedTest('T008 a saved folder that never answers delays no other source', { timeout: 120_000 }, async t => {
  /**
   * A project with a stalled folder, two good folders beside it and a repository. Each case below builds its
   * own, so each one passes or fails by itself.
   * @param {import('node:test').TestContext} t
   */
  const scenario = async t => {
    // The default library's alpha is installable, so only the sibling's bare alpha can answer as below.
    const fixture = packEngineFixture();
    const github = offlineGitHub(t, fixture);
    github.publish('acme/elsewhere', ['rust']);
    const stalled = fs.realpathSync(localSource(fixture, 'stalled-share', ['stuck']));
    const first = fs.realpathSync(localSource(fixture, 'first-packs', ['alpha']));
    const second = fs.realpathSync(localSource(fixture, 'second-packs', ['delta']));
    const entries = [localEntry(stalled), localEntry(first), localEntry(second), remoteEntry('acme/unused')];
    saveSources(fixture, entries);
    stallResolutionOf(t, fixture, stalled);
    const spy = spawnSpy(t);
    const f = await packHttpFixture(fixture);
    t.after(async () => { await f.close(); fixture.cleanup(); });
    return { fixture, f, spy, entries, first, key: (/** @type {number} */ index) => sharedKey(fixture, entries[index]) };
  };

  await t.test('an install preview that names a good sibling answers inside the operation bound, from that sibling', async t => {
    const { fixture, f, entries, key } = await scenario(t);
    const preview = await timed(() => postAction(f, { op: 'preview', operation: 'install', name: 'alpha', source: key(1) }));
    assert.equal(preview.value.status, 200, JSON.stringify(preview.value.body));
    // The sibling's alpha has only its pack.md, so Compose itself answers from it; the default library's alpha would preview.
    assert.deepEqual(preview.value.body, { token: null, thirdParty: false, preview: null,
      message: 'pack "alpha" ships no installable artifacts' });
    assert.ok(preview.ms < ISOLATED_MS, `answered in ${preview.ms.toFixed(0)} ms, not after the stalled folder's deadline`);
    assert.deepEqual(readPackSources(fixture.root).sources, entries, 'previewing saves nothing');
    t.diagnostic(`preview ${preview.ms.toFixed(0)} ms (limit ${ISOLATED_MS} ms)`);
  });

  await t.test('removing a good sibling does not wait for it, and deletes only that entry', async t => {
    const { fixture, f, entries, key } = await scenario(t);
    const others = filesBesidesSources(fixture);
    const removal = await timed(() => removeSource(f, fixture, key(2)));
    assert.equal(removal.value.status, 200, JSON.stringify(removal.value.body));
    assert.ok(removal.ms < ISOLATED_MS, `removed in ${removal.ms.toFixed(0)} ms, not after the stalled folder's deadline`);
    assert.deepEqual(readPackSources(fixture.root).sources, [entries[0], entries[1], entries[3]]);
    assert.deepEqual(filesBesidesSources(fixture), others);
    t.diagnostic(`remove ${removal.ms.toFixed(0)} ms (limit ${ISOLATED_MS} ms)`);
  });

  await t.test('adding a repository never looks at a saved folder, and refuses only for its own reasons', async t => {
    const { fixture, f, spy, entries, key } = await scenario(t);
    const addition = await timed(() => addSource(f, fixture, 'https://github.com/acme/elsewhere'));
    // Its own clone takes real time, so this is not bounded by the clock: it must be saved, not a timeout caused by the saved folder.
    assert.equal(addition.value.status, 200, JSON.stringify(addition.value.body));
    assert.equal(/** @type {any} */ (addition.value.body).count, 1);
    assert.deepEqual(spy.readers().map(readerRequest).map(request => [request.op, request.document]), [['source', 'candidate']],
      'the repository is validated from its text and read once; no reader touched a saved folder');
    assert.deepEqual(readPackSources(fixture.root).sources, [...entries, remoteEntry('acme/elsewhere')]);
    // A repeated repository is a duplicate at once, with no reader at all, and so is a ninth entry.
    const repeated = await timed(() => addSource(f, fixture, 'https://github.com/acme/unused'));
    assert.deepEqual([repeated.value.status, /** @type {any} */ (repeated.value.body).error, /** @type {any} */ (repeated.value.body).key],
      [409, 'duplicate', key(3)]);
    assert.ok(repeated.ms < ISOLATED_MS);
    assert.equal(spy.readers().length, 1, 'a refused repository starts no reader');
    t.diagnostic(`add ${addition.ms.toFixed(0)} ms, duplicate ${repeated.ms.toFixed(0)} ms (a stalled folder's deadline would add 5,000 ms)`);
  });
});

test('T008 a saved folder that never answers keeps its key and row, never holds up a refresh of a built-in pack, and can be removed', { timeout: 150_000 }, async t => {
  const fixture = packFixture();
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('acme/spare', ['rust']);
  const stalled = fs.realpathSync(localSource(fixture, 'stalled-share', ['stuck']));
  const team = fs.realpathSync(localSource(fixture, 'team-packs', ['alpha']));
  const later = fs.realpathSync(localSource(fixture, 'later-packs', ['delta']));
  // Beside the stalled folder: a good folder, a repository that nothing is installed from, and another good folder.
  const entries = [localEntry(team), localEntry(stalled), remoteEntry('acme/spare'), localEntry(later)];
  // alpha's unmarked record names some folder; 096: it refreshes from the built-in catalogs, so no saved folder can be its source.
  const profile = { alpha: fixture.entry('alpha', { type: 'local', location: path.join(fixture.temporary, 'recorded-catalog') }) };
  fixture.profile(profile);
  saveSources(fixture, entries);
  stallResolutionOf(t, fixture, stalled);
  const key = (/** @type {number} */ index) => sharedKey(fixture, entries[index]);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    const refresh = await timed(() => postAction(f, { op: 'preview', operation: 'refresh', name: 'alpha' }));
    assert.equal(refresh.value.status, 200, JSON.stringify(refresh.value.body));
    assert.ok(refresh.ms < ISOLATED_MS, `a built-in refresh never waits for a saved folder: ${refresh.ms.toFixed(0)} ms`);
    assert.equal(spy.readers().length, 0, 'it describes no saved folder');
    assert.equal(/** @type {any} */ (refresh.value.body).thirdParty, false);
    assert.notEqual(/** @type {any} */ (refresh.value.body).message, 'A saved source did not answer, so the source of this pack cannot be established.');
    // Its row: unavailable, with the key the shared module gives a folder it cannot resolve, and every saved folder in order.
    // A read that must describe every folder waits for the stalled one for exactly its reader deadline and stop window, once.
    // Each operation's own kills decide its reason; an earlier failed stop does not change a later clean one.
    const plainKillStart = kills.calls.length;
    const waited = await timed(() => plainRead(f));
    const plain = waited.value;
    assert.ok(waited.ms >= 4_900 && waited.ms < 7_500, `a deadline of 5,000 ms plus at most 2,000 ms to confirm the stop: ${waited.ms.toFixed(0)} ms`);
    const row = sourceRows(plain).get('stalled-share');
    const plainReason = kills.calls.slice(plainKillStart).some(call => call.error) ? 'catalog_cleanup_failed' : 'catalog_timeout';
    assert.deepEqual([row.key, row.status, row.reason], [key(1), 'unavailable', plainReason]);
    assert.equal(row.installedCount, null, 'what is installed from a folder that did not answer is unknown, not none');
    assert.deepEqual(plain.sources.items.filter(/** @param {any} item */ item => item.scope === 'project').map(/** @param {any} item */ item => item.key),
      [key(0), key(1), key(2), key(3)]);
    assert.deepEqual(plain.sources.unmatched, { unlisted: 1, unknown: 0 }, 'an unmarked record is never a saved folder\'s, answering or not');
    if (process.platform === 'win32') await assertRetainedRoots({ t, fixture, spy, kills });
    // A discovery names it too, and its coverage is partial rather than a confirmed total.
    const discoveryKillStart = kills.calls.length;
    const discovered = await discover(f);
    const read = sourceRows(discovered);
    const discoveryReason = kills.calls.slice(discoveryKillStart).some(call => call.error) ? 'catalog_cleanup_failed' : 'catalog_timeout';
    assert.deepEqual([read.get('stalled-share').key, read.get('stalled-share').status, read.get('stalled-share').reason],
      [key(1), 'unavailable', discoveryReason]);
    assert.deepEqual([read.get('team-packs').status, read.get('acme/spare').status, read.get('later-packs').status], ['read', 'read', 'read']);
    assert.equal(discovered.coverage.catalog.state, 'partial');
    if (process.platform === 'win32') await assertRetainedRoots({ t, fixture, spy, kills });
    // A key that no answering folder has might still be the stalled folder's, whose real path is unknown: not "unknown".
    const savedBytes = fs.readFileSync(sourcesFile(fixture));
    const unidentifiedKillStart = kills.calls.length;
    const unidentified = await removeSource(f, fixture, `src_${'e'.repeat(32)}`);
    const unidentifiedCleanupFailed = kills.calls.slice(unidentifiedKillStart).some(call => call.error);
    assert.deepEqual([unidentified.status, /** @type {any} */ (unidentified.body).error],
      unidentifiedCleanupFailed ? [503, 'unavailable'] : [504, 'timeout']);
    if (unidentifiedCleanupFailed) assert.equal(/** @type {any} */ (unidentified.body).message,
      'A saved folder could not be read, so this source could not be identified. Nothing was changed. Try again.');
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), savedBytes);
    if (process.platform === 'win32') await assertRetainedRoots({ t, fixture, spy, kills });
    // An installed pack that records the spelled location of that folder still blocks its removal, and is named.
    fixture.profile({ ...profile, stuck: fixture.entry('stuck', { type: 'local', location: stalled, custom: true }) });
    const saved = fs.readFileSync(sourcesFile(fixture));
    const blocked = await removeSource(f, fixture, key(1));
    assert.deepEqual([blocked.status, /** @type {any} */ (blocked.body).error], [409, 'source_in_use']);
    assert.deepEqual(/** @type {any} */ (blocked.body).blockers, [{ kind: 'installed', name: 'stuck' }]);
    assert.match(/** @type {any} */ (blocked.body).message, /\bstuck\b/);
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), saved);
    // Once nothing records it, removing it deletes only that entry, keeps the order of the rest and changes no other byte.
    fixture.profile(profile);
    const others = filesBesidesSources(fixture);
    const removal = await removeSource(f, fixture, key(1));
    assert.equal(removal.status, 200, JSON.stringify(removal.body));
    assert.deepEqual(readPackSources(fixture.root).sources, [entries[0], entries[2], entries[3]]);
    assert.deepEqual(filesBesidesSources(fixture), others);
    if (process.platform === 'win32') await assertRetainedRoots({ t, fixture, spy, kills });
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 a local add beside a saved folder that never answers is a timeout that does not blame the new folder, and saves nothing', { timeout: 60_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const stalled = fs.realpathSync(localSource(fixture, 'stalled-share', ['stuck']));
  const fresh = fs.realpathSync(localSource(fixture, 'fresh-packs', ['alpha']));
  saveSources(fixture, [localEntry(stalled)]);
  stallResolutionOf(t, fixture, stalled);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    // The shared checks of a local add resolve the saved folders too, so the folder that stalls them may not be the new one.
    const savedBytes = fs.readFileSync(sourcesFile(fixture));
    const refused = await addSource(f, fixture, fresh);
    const cleanupFailed = kills.failed.size > 0;
    assert.deepEqual([refused.status, /** @type {any} */ (refused.body).error],
      cleanupFailed ? [503, 'cleanup_unconfirmed'] : [504, 'timeout'], JSON.stringify(refused.body));
    if (cleanupFailed) assert.equal(/** @type {any} */ (refused.body).message,
      'The catalog reader could not confirm process cleanup, so nothing was saved.');
    else assert.match(/** @type {any} */ (refused.body).message, /^A folder, the new one or a saved one, did not answer within 5 seconds\./);
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), savedBytes, 'nothing was saved');
    if (process.platform === 'win32') await assertRetainedRoots({ t, fixture, spy, kills });
  } finally { await f.close(); fixture.cleanup(); }
});

test('T008 the key of a folder that cannot be resolved is the one the shared module gives it', () => {
  const fixture = packFixture();
  try {
    const real = fs.realpathSync(localSource(fixture, 'team-packs', ['alpha']));
    const gone = path.join(fixture.temporary, 'gone-packs');
    // A folder that resolves to its own spelling has this key whether or not it can be resolved.
    for (const location of [real, path.relative(fixture.root, real), `${real}${path.sep}`]) {
      assert.equal(unresolvedSourceKey(fixture.root, location), sharedKey(fixture, localEntry(location)), location);
    }
    // A folder the shared module cannot resolve is keyed by its spelling, which is what this derives.
    for (const location of [gone, path.relative(fixture.root, gone), `${gone}${path.sep}`, gone.toUpperCase(), gone.toLowerCase()]) {
      const described = describePackSources({ root: fixture.root, sources: [localEntry(location)], builtins: [] }).sources[0];
      assert.equal(described.root, null, location);
      assert.equal(unresolvedSourceKey(fixture.root, location), described.key, location);
    }
    assert.notEqual(unresolvedSourceKey(fixture.root, real), unresolvedSourceKey(fixture.root, gone));
    assert.match(unresolvedSourceKey(fixture.root, gone), /^src_[0-9a-f]{32}$/);
  } finally { fixture.cleanup(); }
});

test('T008 a folder saved through a link is named by its real path, and only one that cannot be resolved is named by its spelling', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const real = fs.realpathSync(localSource(fixture, 'real-packs', ['ui']));
  const link = path.join(fixture.temporary, 'linked-packs');
  fs.symlinkSync(real, link, process.platform === 'win32' ? 'junction' : 'dir');
  saveSources(fixture, [localEntry(link)]);
  const f = await packHttpFixture(fixture);
  try {
    const row = sourceRows(await plainRead(f)).get('linked-packs');
    assert.equal(row.key, sharedKey(fixture, localEntry(link)));
    assert.notEqual(row.key, unresolvedSourceKey(fixture.root, link), 'a link resolves to its target, so its spelling is not its key');
    const unknown = await removeSource(f, fixture, unresolvedSourceKey(fixture.root, link));
    assert.deepEqual([unknown.status, /** @type {any} */ (unknown.body).error], [422, 'unknown_source'], 'the spelling names nothing while the folder answers');
    const removed = await removeSource(f, fixture, row.key);
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.deepEqual(readPackSources(fixture.root).sources, []);
  } finally { await f.close(); fixture.cleanup(); }
});

/* -------------------------------------------------------------------------
 * T008: requests bound to a saved source. The binding is frozen in the receipt
 * and compared whole at the handoff, the permission and the result; an Applied
 * install is proven by the fresh profile source, never by an echoed key or name.
 * ------------------------------------------------------------------------- */

/**
 * A saved source folder with its own alpha, laid out as Compose installs from it.
 * @param {ReturnType<typeof packEngineFixture>} fixture @param {string} [name] @param {string} [marker]
 */
function artifactSource(fixture, name = 'team-packs', marker = 'Team v1.') {
  const directory = path.join(fixture.temporary, name);
  fs.cpSync(path.join(fixture.library, 'alpha'), path.join(directory, 'alpha'), { recursive: true });
  const agent = path.join(directory, 'alpha/agents/dude-pack-alpha-worker.agent.md');
  fs.writeFileSync(agent, fs.readFileSync(agent, 'utf8').replace('Fixture v1.', marker));
  return directory;
}

/**
 * Publish a GitHub repository that holds the engine fixture's alpha, at its root or in `folder`.
 * @param {ReturnType<typeof offlineGitHub>} github @param {ReturnType<typeof packEngineFixture>} fixture @param {string} repository
 * @param {string} [folder]
 */
function publishAlpha(github, fixture, repository, folder = '') {
  /** @type {Record<string, Buffer>} */
  const files = {};
  for (const [relative, content] of snapshotFiles(path.join(fixture.library, 'alpha'))) {
    files[`${folder ? `${folder}/` : ''}alpha/${relative.split(path.sep).join('/')}`] = content;
  }
  return github.publish(repository, [], { files });
}

/** The revision a local source's first permission target pins: the digest of its pack metadata file. @param {string} folder */
const folderRevision = folder => packRevision(fs.readFileSync(path.join(folder, 'alpha/pack.md')));

const LEGACY_HANDOFF_KEYS = ['name', 'operation', 'owner', 'providerGeneration', 'receiptId', 'sessionId', 'workspaceId'];

test('083 Pack actions: a preview from a missing, unavailable or unreadable saved source is blocked with its reason and never falls back to another catalog', { timeout: 90_000 }, async t => {
  const fixture = packEngineFixture();
  const team = artifactSource(fixture);
  const bare = path.join(fixture.temporary, 'bare-packs');
  fs.mkdirSync(bare, { recursive: true });
  const gone = artifactSource(fixture, 'gone-packs');
  saveSources(fixture, [localEntry(team), localEntry(bare), localEntry(gone)]);
  fs.rmSync(gone, { recursive: true });
  const f = await packHttpFixture(fixture);
  try {
    const rows = sourceRows(await plainRead(f));
    const before = snapshotFiles(fixture.root);
    /** @param {unknown} source @param {string} label @returns {Promise<string>} the reason */
    const blocked = async (source, label) => {
      const answer = await postAction(f, { op: 'preview', operation: 'install', name: 'alpha', source });
      assert.equal(answer.status, 200, `${label}: ${JSON.stringify(answer.body)}`);
      const body = /** @type {any} */ (answer.body);
      // The default library has alpha, so a quiet fallback would have answered with a preview and a token.
      assert.deepEqual([body.token, body.thirdParty, body.preview], [null, false, null], label);
      assert.equal(typeof body.message, 'string', label);
      return body.message;
    };
    assert.equal(await blocked(`src_${'e'.repeat(32)}`, 'a key that no saved source has'),
      'The selected source is no longer in the saved sources.');
    assert.match(await blocked(rows.get('bare-packs').key, 'a saved source that lacks the pack'), /pack "alpha" not found in source/);
    assert.ok(await blocked(rows.get('gone-packs').key, 'a saved folder that is gone'));
    assert.equal(await blocked(rows.get('Local library').key, 'a built-in key, which names no added source'),
      'Built-in sources are the default catalog and take no source selection.');
    for (const malformed of ['x', 'src_', `src_${'E'.repeat(32)}`, `src_${'e'.repeat(31)}`, `${rows.get('team-packs').key} `, null, 5, {}, []]) {
      const refused = await postAction(f, { op: 'preview', operation: 'install', name: 'alpha', source: malformed });
      assert.deepEqual([refused.status, refused.body], [400, { error: 'invalid_input' }], `malformed ${JSON.stringify(malformed)}`);
    }
    // An unreadable document leaves no source to select, but the default catalog stays usable.
    fs.writeFileSync(sourcesFile(fixture), '# Pack Sources\n\nnot a sources document\n');
    assert.ok(await blocked(rows.get('team-packs').key, 'an unreadable sources document'));
    assert.equal(f.provider.read().requests.length, 0, 'no Needs You request');
    assert.equal(f.sends.length, 0);
    assert.deepEqual(snapshotFiles(fixture.root).get(path.normalize(PACK_SOURCES_PATH)), Buffer.from('# Pack Sources\n\nnot a sources document\n'));
    for (const [path_, value] of before) {
      if (path_ !== path.normalize(PACK_SOURCES_PATH)) assert.deepEqual(snapshotFiles(fixture.root).get(path_), value, `${path_} is unchanged`);
    }
    const fallback = await postAction(f, { op: 'preview', operation: 'install', name: 'alpha' });
    assert.match(/** @type {any} */ (fallback.body).token, /^[0-9a-f-]{36}$/, 'the default install is unaffected by the unreadable document');
  } finally { await f.close(); fixture.cleanup(); }
});
test('T008 discovery acquires each remote source exactly once: another host is cloned once and GitHub is read once without Git', { timeout: 45_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const github = offlineGitHub(t, fixture);
  github.publish('acme/good', ['rust']);
  const team = localSource(fixture, 'team-packs', ['zeta']);
  // Another Git host is the default catalog: a released install whose upstream is a disposable file:// repository.
  const upstream = remotePackCatalog(fixture, ['alpha']);
  saveSources(fixture, [remoteEntry('acme/good'), localEntry(team)]);
  // Git's own trace, inherited by every reader and the Git it runs, records each clone it is asked for.
  const trace = path.join(fixture.temporary, 'git-trace.log');
  const previous = process.env.GIT_TRACE;
  process.env.GIT_TRACE = trace;
  t.after(() => { if (previous === undefined) delete process.env.GIT_TRACE; else process.env.GIT_TRACE = previous; });
  const f = await packHttpFixture(fixture);
  try {
    const body = await discover(f);
    assert.deepEqual(body.sources.items.map(/** @param {any} row */ row => [row.name, row.status, row.count]),
      [['Bundle upstream', 'read', 1], ['acme/good', 'read', 1], ['team-packs', 'read', 1]]);
    const clones = fs.readFileSync(trace, 'utf8').split(/\r?\n/).filter(line => /trace: built-in: git clone /.test(line));
    assert.equal(clones.length, 1, `one clone for the one other-host source, none for GitHub or a folder: ${clones.join(' | ')}`);
    assert.equal(clones[0].includes(upstream.source), true);
    // The GitHub source was read once, over HTTP, from its manifests alone: its commit twice, to refuse a moved ref,
    // and the repository root it names, as given, in one recursive listing.
    assert.deepEqual(github.requests.map(request => request.path.replace(/[0-9a-f]{40}/g, '<id>')), [
      '/api/repos/acme/good/commits/main', '/api/repos/acme/good/git/commits/<id>', '/api/repos/acme/good/git/trees/<id>?recursive=1',
      '/raw/acme/good/<id>/rust/pack.md', '/api/repos/acme/good/commits/main']);
  } finally { await f.close(); fixture.cleanup(); }
});

/* ----------------------------------------------------------------------------
 * T003 (targeted pack acquisition): each reader's budget follows from what it
 * reads, every reader an operation starts ends within that operation's one
 * acquisition window, at most sixteen reads wait for one of the four reader
 * slots, a reader's own root is observed against its size and entry bounds,
 * and a stop that cannot be confirmed keeps its root and its slot.
 * ------------------------------------------------------------------------- */

const OUTGROWN = Object.freeze({ state: 'unavailable', reason: 'catalog_too_large',
  message: 'The source grew past 1 GiB or 65,536 files and folders while it was read, so the read was stopped.' });

test('T003 an installed-only pack read answers while another host\'s whole clone is held pending', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  const installed = { alpha: fixture.entry('alpha') };
  fixture.profile(installed);
  const listener = await silentGitListener(t);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  stallCatalog(fixture, listener.url('git'));
  const instanceId = 'packs-held-clone';
  const instance = await openInstance(instanceId, () => {}, { complete: true }, { root: fixture.root });
  const controller = new AbortController();
  let tree = /** @type {ProcessRow[]} */ ([]);
  try {
    const discovery = call(instance.url, { path: DISCOVER, signal: controller.signal }).catch(error => error);
    await listener.connected();
    tree = await readerTree(spy.readers()[0]?.child.pid);
    const started = performance.now();
    const response = await call(instance.url, { path: '/api/packs' });
    const body = await response.json();
    const elapsed = performance.now() - started;
    // Taken when the answer arrived: the clone was still running then.
    const held = { readerRunning: spy.readers()[0].exitedAt === null, open: listener.open, readers: spy.readers().length };
    assert.equal(response.status, 200);
    assert.deepEqual(body.coverage.installed, { state: 'current', reason: null, message: null });
    assert.equal(body.coverage.catalog.state, 'not_read');
    assert.deepEqual(body.items.map(/** @param {any} item */ item => item.name), ['alpha']);
    assert.ok(elapsed < 3_000, `answered beside the pending clone: ${elapsed} ms`);
    assert.deepEqual(held, { readerRunning: true, open: 1, readers: 1 },
      'the clone was pending when the installed-only read completed, and that read started no reader');
    assert.equal((await call(instance.url, { path: '/api/projection' })).status, 200, 'other routes answer too');
    controller.abort();
    assert.ok((await discovery) instanceof Error);
    assert.equal(await closeInstance(instanceId), true);
    assert.equal(listener.open, 0, 'the cancelled clone holds no connection');
    await assertTreeStops({ t, spy, kills, trees: [tree], scratch: fs.readdirSync(fixture.scratch) });
  } finally {
    await closeInstance(instanceId);
    await stopRecorded(tree);
    fixture.cleanup();
  }
});

test('T003 a whole clone whose root reaches an observed bound is stopped and removed, and a link out of the root is never followed', { timeout: 120_000 }, async t => {
  /**
   * Stall another host's clone, grow its reader's root with `grow`, and read the snapshot.
   * @param {import('node:test').TestContext} t
   * @param {(root: string, outside: string, reader: ReturnType<ReturnType<typeof spawnSpy>['readers']>[number]) => Promise<void>} grow
   */
  const outgrown = async (t, grow) => {
    const fixture = packFixture();
    fixture.profile({});
    const listener = await silentGitListener(t);
    const spy = spawnSpy(t);
    const kills = taskkillSpy(t);
    stallCatalog(fixture, listener.url('git'));
    const outside = path.join(fixture.temporary, 'outside');
    fs.mkdirSync(outside);
    const controller = new AbortController();
    const reading = readPacks(fixture.root, controller.signal);
    let tree = /** @type {ProcessRow[]} */ ([]);
    try {
      await listener.connected();
      tree = await readerTree(spy.readers()[0]?.child.pid);
      const started = performance.now();
      await grow(spy.readers()[0].options.env.TMP, outside, spy.readers()[0]);
      const shaped = shapeOf(outside);
      const snapshot = await reading;
      const elapsed = performance.now() - started;
      assert.deepEqual(snapshot.coverage.catalog, kills.failed.size ? deadlineCoverage(kills) : OUTGROWN);
      assert.equal(listener.open, 0, 'no Git process still holds the stalled connection');
      await assertTreeStops({ t, spy, kills, trees: [tree], scratch: fs.readdirSync(fixture.scratch) });
      assert.deepEqual(shapeOf(outside), shaped, 'nothing outside the root changed, not even when the root was removed');
      return { elapsed, outside };
    } finally {
      controller.abort();
      await reading.catch(() => {});
      await stopRecorded(tree);
      fixture.cleanup();
    }
  };
  await t.test('a size of 1 GiB, beside a link to a larger folder that is never followed', async t => {
    /** @type {boolean | null} */
    let stillReading = null;
    const { elapsed } = await outgrown(t, async (root, outside, reader) => {
      outgrowRoot(outside);
      fs.writeFileSync(path.join(outside, 'more.bin'), 'x');
      fs.symlinkSync(outside, path.join(root, 'linked-outside'), process.platform === 'win32' ? 'junction' : 'dir');
      // Four observations: a followed link would have stopped the read already.
      await new Promise(resolve => setTimeout(resolve, 1_000));
      stillReading = reader.exitedAt === null;
      assert.equal(fs.statSync(path.join(outside, 'outgrown.bin')).size, 2 ** 30, 'the folder outside is untouched');
      outgrowRoot(root);
    });
    assert.equal(stillReading, true, 'a link to a large folder counts as one entry, not as its contents');
    assert.ok(elapsed < 4_500, `the bound stopped the read within one observation and the stop window: ${elapsed} ms`);
  });
  await t.test('65,536 files and folders', async t => {
    const { elapsed } = await outgrown(t, async (root, _outside, reader) => {
      const crowd = path.join(root, 'crowd');
      fs.mkdirSync(crowd);
      // Written until the observation stops the read; a stopped read's root may already be gone.
      for (let index = 0; index < 65_536 && reader.exitedAt === null; index += 256) {
        const written = await Promise.allSettled(Array.from({ length: 256 },
          (_, offset) => fs.promises.writeFile(path.join(crowd, String(index + offset)), '')));
        if (written.some(result => result.status === 'rejected')) break;
      }
    });
    t.diagnostic(`stopped ${elapsed.toFixed(0)} ms after the crowd began`);
  });
});

test('T003 a GitHub catalog read runs within its own 30-second budget, past the five seconds a folder gets', { timeout: 60_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('acme/slow-packs', ['rust', 'zeta']);
  // Five rounds of requests at 1,200 ms each for a repository read at its root: well past a folder's 5 seconds, and each
  // one well within its own 15.
  github.slow('acme/slow-packs', 1_200);
  saveSources(fixture, [remoteEntry('acme/slow-packs')]);
  const f = await packHttpFixture(fixture);
  try {
    const started = performance.now();
    const body = await discover(f);
    const elapsed = performance.now() - started;
    const row = sourceRows(body).get('acme/slow-packs');
    assert.deepEqual([row.status, row.reason, row.count], ['read', null, 2], JSON.stringify(row));
    assert.ok(elapsed > 5_000 && elapsed < 30_000, `read in ${elapsed.toFixed(0)} ms`);
    assert.deepEqual(body.coverage.catalog, { state: 'current', reason: null, message: null });
  } finally { await f.close(); fixture.cleanup(); }
});

test('T003 an upstream that names a folder is read within a folder\'s five seconds, not a whole clone\'s 55', { timeout: 150_000 }, async t => {
  // A bundle manifest's upstream may name a folder, absolute or relative to the workspace, which Compose reads in place.
  for (const spelling of /** @type {const} */ (['absolute', 'relative'])) await t.test(spelling, { timeout: 70_000 }, async t => {
    const fixture = packFixture();
    fixture.profile({});
    const upstream = path.join(fixture.temporary, 'upstream-folder');
    fixture.catalog(['alpha'], path.join(upstream, 'packs'));
    fs.rmSync(fixture.library, { recursive: true });
    const source = spelling === 'absolute' ? upstream : path.relative(fixture.root, upstream);
    fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
      `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: source, source_ref: 'main' })}\n\`\`\`\n`);
    // Inside the reader the folder never answers, as a folder on an unreachable share does. A relative upstream is
    // resolved against the reader's working directory, the workspace, which the system reports at its real location.
    stallResolutionOf(t, fixture, spelling === 'absolute' ? upstream : fs.realpathSync(upstream));
    const kills = taskkillSpy(t);
    const roots = readerRootSpy(t);
    try {
      const started = performance.now();
      const snapshot = await readPacks(fixture.root, new AbortController().signal);
      const reported = performance.now();
      assert.deepEqual(snapshot.coverage.catalog, deadlineCoverage(kills));
      assert.equal(roots.created.length, 1, 'one reader read the upstream');
      const fromRoot = reported - roots.created[0];
      const fromRequest = reported - started;
      assert.ok(fromRoot >= 5_000 && fromRequest < 7_500, `stopped at a folder's 5 seconds plus stop confirmation, not another `
        + `host's 55: ${fromRoot.toFixed(0)} ms after its root, ${fromRequest.toFixed(0)} ms after the request`);
    } finally { fixture.cleanup(); }
  });
});

isolatedTest('T003 an unconfirmed stop keeps its root and its reader slot, at most sixteen reads wait, and a wait ends with its window', { timeout: 120_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  // Every reader stalls in a local path call, so each stops at the folder deadline. Its stop marker is already a
  // folder, so the marker write fails: the stop is unconfirmed, while the real tree kill still ends the reader.
  stallResolutionOf(t, fixture, fixture.root);
  const spy = spawnSpy(t);
  const spawn = childProcess.spawn;
  t.mock.method(childProcess, 'spawn', /** @this {any} */ function (command, args, options) {
    if (Array.isArray(args) && args.includes(READER)) fs.mkdirSync(path.join(options.env.TMP, CATALOG_STOP_MARKER));
    return spawn.apply(this, arguments);
  });
  const read = async () => {
    const started = performance.now();
    const snapshot = await readPacks(fixture.root, new AbortController().signal);
    return { coverage: snapshot.coverage.catalog, elapsed: performance.now() - started };
  };
  const exited = (/** @type {{ child: import('node:child_process').ChildProcess }} */ { child }) => child.exitCode !== null || child.signalCode !== null;
  try {
    // Four unconfirmed stops: each keeps its root and its slot.
    const stopped = await Promise.all(Array.from({ length: 4 }, read));
    for (const { coverage } of stopped) {
      assert.deepEqual(coverage, { state: 'unavailable', reason: 'catalog_cleanup_failed', message: 'The catalog reader could not confirm process cleanup.' });
    }
    assert.equal(spy.readers().length, 4);
    assert.deepEqual(fs.readdirSync(fixture.scratch).sort(), spy.readers().map(reader => path.basename(reader.options.env.TMP)).sort(),
      'each unconfirmed stop kept exactly its own root');
    const settle = performance.now() + 5_000;
    while (!spy.readers().every(exited) && performance.now() < settle) await new Promise(resolve => setTimeout(resolve, 25));
    assert.ok(spy.readers().every(exited), 'the tree kills ended every reader, but no stop was confirmed');
    // Every slot is held, so sixteen reads wait, and the seventeenth is refused at once without a reader.
    const waiting = Array.from({ length: 16 }, read);
    await new Promise(resolve => setTimeout(resolve, 500));
    const refused = await read();
    assert.deepEqual(refused.coverage, { state: 'unavailable', reason: 'catalog_busy',
      message: 'Too many catalog reads were waiting, so this one did not start. Reload to try a fresh read.' });
    assert.ok(refused.elapsed < 1_000, `refused at once: ${refused.elapsed.toFixed(0)} ms`);
    assert.equal(spy.readers().length, 4, 'no reader started for a waiting or refused read');
    // A wait ends with its operation's one-minute window, and still starts no reader.
    const expired = await Promise.all(waiting);
    for (const { coverage, elapsed } of expired) {
      assert.deepEqual(coverage, { state: 'unavailable', reason: 'catalog_timeout', message: 'The catalog read timed out. Reload to try a fresh read.' });
      // Node starts and truncates timers in whole milliseconds of the event loop's clock, which on Linux can be the
      // coarse monotonic clock, so a wait can end a few milliseconds before a window measured with `performance.now()`.
      assert.ok(elapsed >= 60_000 - 5 && elapsed < 62_500, `the wait ended with its window: ${elapsed.toFixed(0)} ms`);
    }
    assert.equal(spy.readers().length, 4, 'no slot was ever released into another reader');
    assert.equal(fs.readdirSync(fixture.scratch).length, 4, 'the kept roots stay; nothing reclaims them');
  } finally { t.mock.restoreAll(); fixture.cleanup(); }
});

isolatedTest('T003 material that Compose kept for a Git it could not confirm stopped is unconfirmed cleanup: the reader root and slot stay', { timeout: 60_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  // The default catalog is another host's, read at `latest`, and it has more tags than Compose's 1 MiB bound on Git's
  // output. Compose stops that `ls-remote`, cannot confirm that its process tree stopped, and keeps its root.
  const upstream = remotePackCatalog(fixture, ['alpha']);
  const commit = upstream.git('rev-parse', 'HEAD');
  // About 225 listed bytes per tag.
  const tags = Array.from({ length: 6_000 }, (_, index) => `refs/tags/overflow-${'x'.repeat(150)}-${String(index).padStart(5, '0')}`);
  fs.writeFileSync(path.join(upstream.repository, '.git', 'packed-refs'),
    `# pack-refs with: peeled fully-peeled sorted \n${tags.map(tag => `${commit} ${tag}\n`).join('')}`);
  const listed = spawnSync('git', ['ls-remote', '--tags', '--refs', '--', upstream.source], { maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  assert.ok(listed.status === 0 && listed.stdout.length > 1_048_576, 'the fixture lists more than 1 MiB of tags');
  fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
    `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: upstream.source, source_ref: 'latest' })}\n\`\`\`\n`);
  const spy = spawnSpy(t);
  try {
    // Four such reads: each reader answers by itself, and each keeps its root and its slot.
    const reads = await Promise.all(Array.from({ length: 4 }, async () => {
      const started = performance.now();
      const snapshot = await readPacks(fixture.root, new AbortController().signal);
      return { coverage: snapshot.coverage.catalog, elapsed: performance.now() - started };
    }));
    for (const { coverage, elapsed } of reads) {
      assert.deepEqual(coverage, { state: 'unavailable', reason: 'catalog_cleanup_failed',
        message: 'The catalog reader could not confirm process cleanup.' }, 'unconfirmed cleanup, never a removal or another failure');
      assert.ok(elapsed < 20_000, `answered long before the 55-second deadline: ${elapsed.toFixed(0)} ms`);
    }
    const readers = spy.readers();
    assert.equal(readers.length, 4);
    assert.ok(readers.every(reader => reader.exitedAt !== null), 'every reader has exited');
    assert.deepEqual(fs.readdirSync(fixture.scratch).sort(), readers.map(reader => path.basename(reader.options.env.TMP)).sort(),
      'each reader root was kept');
    for (const reader of readers) {
      const kept = fs.readdirSync(reader.options.env.TMP);
      assert.equal(kept.includes(CATALOG_STOP_MARKER), false, 'nothing stopped the reader: it answered by itself');
      assert.equal(kept.filter(name => name.startsWith('dude-pack-')).length, 1, 'the root Compose kept is still inside it');
    }
    // All four slots stay taken: a fifth read waits, starts no reader, and ends only when it is cancelled.
    const controller = new AbortController();
    const waiting = readPacks(fixture.root, controller.signal);
    await new Promise(resolve => setTimeout(resolve, 1_000));
    assert.equal(spy.readers().length, 4, 'no slot was released into another reader');
    controller.abort();
    await assert.rejects(waiting);
    assert.equal(spy.readers().length, 4);
    assert.equal(fs.readdirSync(fixture.scratch).length, 4, 'nothing reclaims the kept roots');
  } finally { t.mock.restoreAll(); fixture.cleanup(); }
});

isolatedTest('T003 a read admitted late in its window is stopped when the window ends, not when its own budget would', { timeout: 100_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const listener = await silentGitListener(t);
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t);
  const roots = readerRootSpy(t);
  stallCatalog(fixture, listener.url('git'));
  const controller = new AbortController();
  const read = async () => {
    const started = performance.now();
    const snapshot = await readPacks(fixture.root, controller.signal);
    const settled = performance.now();
    return { coverage: snapshot.coverage.catalog, elapsed: settled - started, settled };
  };
  /** @type {Promise<unknown>[]} */
  const pending = [];
  try {
    // Four stalled clones of another host hold every reader slot until their own 55-second budgets end.
    const holders = Array.from({ length: 4 }, read);
    pending.push(...holders);
    const ready = performance.now() + 10_000;
    while (spy.readers().length < 4 && performance.now() < ready) await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(spy.readers().length, 4, 'four readers hold every slot');
    // A fifth read of the same clone waits about 55 seconds for a slot, so its one-minute window has about five
    // seconds left when it is admitted. Its own budget would run on for 55 seconds from there.
    const late = read();
    pending.push(late);
    /** @type {NodeJS.Timeout | undefined} */
    let bound;
    const outcome = await Promise.race([late, new Promise(resolve => { bound = setTimeout(resolve, 70_000, null); })]);
    clearTimeout(bound);
    assert.ok(outcome, 'the late read was stopped at its window\'s end, long before its own budget would end');
    const { coverage, elapsed, settled } = /** @type {Awaited<ReturnType<typeof read>>} */ (outcome);
    await Promise.all(holders);
    const readers = spy.readers();
    assert.equal(readers.length, 5, 'a stopped holder freed its slot for the late read');
    const lateReader = readers[4];
    assert.ok(readers.slice(0, 4).some(reader => reader.exitedAt !== null && reader.exitedAt <= lateReader.spawnedAt),
      'the late read started only after a holder had stopped');
    assert.ok(elapsed >= 60_000 && elapsed < 62_500, `stopped at its window's end plus stop confirmation: ${elapsed.toFixed(0)} ms`);
    assert.equal(roots.created.length, 5);
    const ran = settled - roots.created[4];
    t.diagnostic(`late read: admitted ${(roots.created[4] - (settled - elapsed)).toFixed(0)} ms after it began, stopped ${elapsed.toFixed(0)} ms after it began`);
    assert.ok(ran < 10_000, `admitted with about five seconds of its window left, it ran ${ran.toFixed(0)} ms, not 55 seconds`);
    const lateKillFailed = kills.calls.some(call => call.args[1] === String(lateReader.child.pid) && call.error);
    assert.deepEqual(coverage, lateKillFailed
      ? { state: 'unavailable', reason: 'catalog_cleanup_failed', message: 'The catalog reader could not confirm process cleanup.' }
      : { state: 'unavailable', reason: 'catalog_timeout', message: 'The catalog read timed out. Reload to try a fresh read.' });
    if (!kills.failed.size) assert.equal(listener.open, 0, 'no Git process still holds the stalled connection');
  } finally {
    controller.abort();
    await Promise.allSettled(pending);
    fixture.cleanup();
  }
});

/* ----------------------------------------------------------------------------
 * 080 T001: Details documents arrive with the existing pack and project reads.
 * ------------------------------------------------------------------------- */

test('080 Documents: an Available pack lists its pack.md text, then each member README, each whole up to 64 KiB', async () => {
  await withProject('documents-available', async (f, instance) => {
    f.catalog(['bravo', 'charlie']);
    f.put('packs/alpha/skills/dude-pack-alpha-helper/README.md', '---\ntitle: Helper\n---\n# Helper\n');
    f.put('packs/alpha/skills/dude-pack-alpha-quiet/SKILL.md', '---\nname: quiet\n---\n');
    // Nothing after the metadata header is no document.
    f.put('packs/bravo/pack.md', '---\nname: bravo\ndescription: "Bravo"\n---\n\n');
    f.put('packs/charlie/skills/dude-pack-charlie-max/README.md', 'm'.repeat(65_536));
    f.put('packs/charlie/skills/dude-pack-charlie-over/README.md', 'o'.repeat(65_537));
    const body = await readPacksRoute(instance, DISCOVER);
    assert.deepEqual(Object.fromEntries(body.items.map(/** @param {any} item */ item => [item.name, item.documents])), {
      alpha: [fixturePackDocument('alpha'), { path: 'dude-pack-alpha-helper/README.md', text: '# Helper\n' }],
      bravo: [],
      charlie: [fixturePackDocument('charlie'), { path: 'dude-pack-charlie-max/README.md', text: 'm'.repeat(65_536) },
        { path: 'dude-pack-charlie-over/README.md', tooLarge: true }],
    });
    assert.equal(body.items.some(/** @param {any} item */ item => 'fromGitHub' in item), false, 'a local catalog is not marked');
  });
});

test('080 Documents: a GitHub catalog lists only each pack.md, marks its rows, and requests no README', { timeout: 30_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  // A released install: no local library, so the GitHub upstream is the default catalog.
  fs.rmSync(fixture.library, { recursive: true });
  const github = offlineGitHub(t, fixture);
  /** @param {string} folder @param {string} pack @param {string} skill */
  const readme = (folder, pack, skill) => ({ [`${folder}${pack}/skills/${skill}/README.md`]: '# Never requested\n' });
  const upstream = github.publish('acme/upstream', ['alpha'], { folder: 'packs', files: readme('packs/', 'alpha', 'dude-pack-alpha-guide') });
  github.publish('acme/dude-packs', ['rust'], { files: readme('', 'rust', 'dude-pack-rust-guide') });
  fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
    `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: upstream.url, source_ref: 'main' })}\n\`\`\`\n`);
  const team = localSource(fixture, 'team-packs', ['ui']);
  fs.mkdirSync(path.join(team, 'ui/skills/dude-pack-ui-kit'), { recursive: true });
  fs.writeFileSync(path.join(team, 'ui/skills/dude-pack-ui-kit/README.md'), '# Folder kit\n');
  saveSources(fixture, [remoteEntry('acme/dude-packs'), localEntry(team)]);
  const instance = await openInstance('documents-github', () => {}, { complete: true }, { root: fixture.root });
  try {
    const body = await readPacksRoute(instance, DISCOVER);
    assert.equal(body.coverage.catalog.state, 'current');
    assert.deepEqual(body.items.map(/** @param {any} item */ item => [item.name, item.documents, item.fromGitHub ?? false]), [
      ['alpha', [fixturePackDocument('alpha')], true],
      ['rust', [fixturePackDocument('rust')], true],
      ['ui', [fixturePackDocument('ui'), { path: 'dude-pack-ui-kit/README.md', text: '# Folder kit\n' }], false],
    ], 'the GitHub upstream and a saved GitHub source are marked; a saved folder is not');
    for (const pack of ['packs/alpha', 'rust']) {
      assert.ok(github.requests.some(request => request.path.endsWith(`/${pack}/pack.md`)), `sensitivity: ${pack}'s pack.md was downloaded`);
    }
    assert.deepEqual(github.requests.filter(request => /readme/i.test(request.path)), [], 'no README is requested from GitHub');
  } finally {
    await closeInstance('documents-github');
    fixture.cleanup();
  }
});

test('080 Documents: an installed pack lists its member READMEs from its installed files, before and after a catalog read', async () => {
  const fixture = packFixture();
  const installed = { alpha: { ...fixture.entry('alpha'), files: ['.github/agents/dude-pack-alpha-worker.agent.md',
    '.github/skills/dude-pack-alpha-bare', '.github/skills/dude-pack-alpha-helper'] } };
  fixture.profile(installed);
  fixture.catalog(['alpha']);
  /** @param {string} relative @param {string} content */
  const write = (relative, content) => {
    const target = path.join(fixture.root, ...relative.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  };
  write('.github/skills/dude-pack-alpha-bare/SKILL.md', '---\nname: bare\n---\n');
  write('.github/skills/dude-pack-alpha-helper/README.md', '# Installed helper\n');
  // The catalog's own copy differs, and an installed row never shows it.
  write('packs/alpha/skills/dude-pack-alpha-helper/README.md', '# Catalog helper\n');
  const instance = await openInstance('documents-installed', () => {}, { complete: true }, { root: fixture.root });
  try {
    const readme = { path: 'dude-pack-alpha-helper/README.md', text: '# Installed helper\n' };
    const automatic = await readPacksRoute(instance);
    assert.equal(automatic.coverage.catalog.state, 'not_read');
    assert.deepEqual(automatic.items.map(/** @param {any} item */ item => [item.name, item.description, item.documents]),
      [['alpha', null, [readme]]], 'its READMEs need no catalog read; its pack.md waits for one, as its description does');
    const discovered = await readPacksRoute(instance, DISCOVER);
    assert.deepEqual(discovered.items.map(/** @param {any} item */ item => [item.name, item.documents]),
      [['alpha', [fixturePackDocument('alpha'), readme]]]);
  } finally {
    await closeInstance('documents-installed');
    fixture.cleanup();
  }
});

test('080 Documents: a project skill or agent lists its entrypoint text, then the README at its folder root, each whole up to 64 KiB', async t => {
  await withProject('documents-project', async (f, instance) => {
    f.put('.github/skills/dude-local-guide/SKILL.md', markdownFor('guide', 'With a README.'));
    f.put('.github/skills/dude-local-guide/README.md', '---\ntitle: Guide\n---\n# Guide README\n');
    f.put('.github/skills/dude-local-plain/SKILL.md', markdownFor('plain', 'Without a README.'));
    f.put('.github/agents/dude-local-scribe.agent.md', markdownFor('Scribe', 'With a support README.'));
    f.put('.github/agents/dude-local-scribe.support/README.md', '# Scribe support\n');
    f.put('.github/agents/dude-local-solo.agent.md', markdownFor('Solo', 'Without a support folder.'));
    // Nothing after the metadata header is no document.
    f.put('.github/skills/dude-local-empty/SKILL.md', '---\nname: empty\ndescription: "Empty body."\n---\n\n');
    // At most 65,536 bytes is shown whole; one byte more is too large.
    const header = '---\nname: bound\ndescription: "At the bound."\n---\n';
    const atBound = header + 'b'.repeat(65_536 - Buffer.byteLength(header));
    f.put('.github/skills/dude-local-max/SKILL.md', atBound);
    f.put('.github/skills/dude-local-max/README.md', 'r'.repeat(65_536));
    f.put('.github/skills/dude-local-over/SKILL.md', `${atBound}b`);
    f.put('.github/skills/dude-local-over/README.md', 'r'.repeat(65_537));
    // An unclosed header, or withheld files, is the row's reason in place of documents, even beside a README.
    f.put('.github/agents/dude-local-open.agent.md', '---\nname: open\ndescription: "Never closed."\n');
    f.put('.github/agents/dude-local-open.support/README.md', '# Not listed\n');
    f.put('.github/skills/dude-local-many/SKILL.md', markdownFor('many', 'More than 128 files.'));
    f.put('.github/skills/dude-local-many/README.md', '# Not listed\n');
    putMany(f.root, '.github/skills/dude-local-many/refs', 128);

    const seen = recordFsPaths(t);
    const { project } = await readPacksRoute(instance);
    t.mock.restoreAll();
    assert.deepEqual(Object.fromEntries(project.items.map(/** @param {any} item */ item => [`${item.type}:${item.name}`, item.documents])), {
      'agent:dude-local-open': null,
      'agent:dude-local-scribe': [markdownDocument('dude-local-scribe.agent.md', 'Scribe'),
        { path: 'dude-local-scribe.support/README.md', text: '# Scribe support\n' }],
      'agent:dude-local-solo': [markdownDocument('dude-local-solo.agent.md', 'Solo')],
      'skill:dude-local-empty': [],
      'skill:dude-local-guide': [markdownDocument('SKILL.md', 'guide'), { path: 'README.md', text: '# Guide README\n' }],
      'skill:dude-local-many': null,
      'skill:dude-local-max': [{ path: 'SKILL.md', text: atBound.slice(header.length) }, { path: 'README.md', text: 'r'.repeat(65_536) }],
      'skill:dude-local-over': [{ path: 'SKILL.md', tooLarge: true }, { path: 'README.md', tooLarge: true }],
      'skill:dude-local-plain': [markdownDocument('SKILL.md', 'plain')],
    });
    for (const unread of ['skills/dude-local-over/README.md', 'agents/dude-local-open.support/README.md', 'skills/dude-local-many/README.md']) {
      assert.deepEqual(seen.open.filter(file => file === path.join(f.root, '.github', ...unread.split('/'))), [], `${unread} is never opened`);
    }
  });
});

/* -------------------------------------------------------------------------
 * 083 Pack actions: one closed route runs Compose in a child of its own. A
 * preview issues the instance's single-use token, and its apply asks the server
 * at Compose's write gate, pinned to what the preview resolved.
 * ------------------------------------------------------------------------- */

const ACTION_ROUTE = '/api/packs/action';
const PACK_ACTION = fileURLToPath(new URL('./lib/pack-action.mjs', import.meta.url));

/** @param {Awaited<ReturnType<typeof packHttpFixture>>} f @param {unknown} body */
const postAction = (f, body) => rawJson(f.instance.server, {
  path: ACTION_ROUTE, method: 'POST',
  headers: { host: new URL(f.instance.url).host, origin: new URL(f.instance.url).origin, 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
/**
 * One answered preview of alpha; `source` names a saved source for an install.
 * @param {Awaited<ReturnType<typeof packHttpFixture>>} f @param {'install' | 'remove' | 'refresh'} operation @param {string} [source]
 * @returns {Promise<any>}
 */
async function previewAlpha(f, operation, source) {
  const response = await postAction(f, { op: 'preview', operation, name: 'alpha', ...(source ? { source } : {}) });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body;
}
/** The pack action children a spy saw. @param {ReturnType<typeof spawnSpy>} spy */
const actionChildren = spy => spy.calls.filter(call => Array.isArray(call.args) && call.args.includes(PACK_ACTION));
/** Wait for what another process brings about. @param {() => boolean} probe @param {string} label */
async function eventually(probe, label) {
  const deadline = performance.now() + 30_000;
  while (!probe()) {
    if (performance.now() > deadline) assert.fail(`timed out waiting for ${label}`);
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

/**
 * Hold, or end, every pack action child at its first write into the workspace's
 * .github, which Compose makes only after its write gate said go. Node preloads
 * this module into each child through NODE_OPTIONS; a preview writes nothing
 * there and never meets it. A held child goes on once `release` runs, or after
 * 30 seconds.
 * @param {import('node:test').TestContext} t
 * @param {ReturnType<typeof packFixture>} fixture
 * @param {'hold' | 'end'} mode
 */
function atFirstPackWrite(t, fixture, mode) {
  const folder = path.join(fixture.temporary, 'first-write');
  fs.mkdirSync(folder);
  const reached = path.join(folder, 'reached');
  const released = path.join(folder, 'released');
  const preload = path.join(folder, 'first-write.mjs');
  fs.writeFileSync(preload, [
    "import fs from 'node:fs';",
    "import path from 'node:path';",
    "const same = value => process.platform === 'win32' ? value.toLowerCase() : value;",
    `const github = same(${JSON.stringify(path.join(fixture.root, '.github') + path.sep)});`,
    'const copy = fs.copyFileSync;',
    'fs.copyFileSync = function (source, target, ...rest) {',
    "  if (typeof target === 'string' && same(path.resolve(target)).startsWith(github)) {",
    `    fs.writeFileSync(${JSON.stringify(reached)}, '');`,
    mode === 'end' ? '    process.exit(1);'
      : `    for (let waited = 0; waited < 30_000 && !fs.existsSync(${JSON.stringify(released)}); waited += 20) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);`,
    '  }',
    '  return copy.call(this, source, target, ...rest);',
    '};',
    '',
  ].join('\n'));
  t.after(preloadIntoChildren(preload));
  return { reached: () => fs.existsSync(reached), release: () => fs.writeFileSync(released, '') };
}

test('083 Pack actions: the route admits only the exact same-origin JSON POST with a closed body, and runs nothing otherwise', async t => {
  const fixture = packEngineFixture();
  const f = await packHttpFixture(fixture);
  const spy = spawnSpy(t);
  const readOnlyId = `actions-read-only-${randomUUID()}`;
  const readOnly = await openInstance(readOnlyId, () => {}, { complete: true }, { root: fixture.root });
  const host = new URL(f.instance.url).host, origin = new URL(f.instance.url).origin;
  const body = { op: 'preview', operation: 'install', name: 'alpha' };
  const valid = { path: ACTION_ROUTE, method: 'POST', headers: { host, origin, 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const before = snapshotFiles(fixture.root);
  try {
    assert.equal(await rawStatus(readOnly.server, { ...valid, headers: {
      host: new URL(readOnly.url).host, origin: new URL(readOnly.url).origin, 'content-type': 'application/json' } }), 404,
    'a read-only Canvas has no pack actions');
    for (const suffix of ['/', '?x=1', '/apply']) {
      assert.equal(await rawStatus(f.instance.server, { ...valid, path: `${ACTION_ROUTE}${suffix}` }), 404, `route suffix ${suffix}`);
    }
    for (const method of ['GET', 'PUT', 'DELETE']) {
      assert.equal(await rawStatus(f.instance.server, { ...valid, method, body: undefined }), 404, `method ${method}`);
    }
    for (const headers of [
      { host, 'content-type': 'application/json' }, { host, origin: 'https://foreign.invalid', 'content-type': 'application/json' },
      { ...valid.headers, 'sec-fetch-site': 'cross-site' },
    ]) {
      assert.equal(await rawStatus(f.instance.server, { ...valid, headers }), 403, JSON.stringify(headers));
    }
    assert.equal(await rawStatus(f.instance.server, { ...valid, headers: { ...valid.headers, 'content-type': 'text/plain' } }), 415, 'not JSON');
    for (const [label, rejected, status] of /** @type {Array<[string, string, number]>} */ ([
      ['malformed JSON', '{invalid', 400], ['over 4 KiB', JSON.stringify({ ...body, pad: 'x'.repeat(4_096) }), 413],
    ])) {
      const refused = await rawJson(f.instance.server, { ...valid, body: rejected });
      assert.deepEqual([refused.status, refused.body], [status, { error: 'invalid_input' }], label);
    }
    const key = `src_${'a'.repeat(32)}`;
    for (const rejected of [
      {}, [], null, 'preview', { ...body, extra: 1 }, { ...body, root: fixture.root }, { ...body, operation: 'add' },
      { ...body, name: '../alpha' }, { ...body, source: 'packs' },
      { op: 'preview', operation: 'remove', name: 'alpha', source: key }, { op: 'preview', operation: 'refresh', name: 'alpha', source: key },
      { op: 'apply' }, { op: 'apply', token: 'not-a-token' }, { op: 'apply', token: randomUUID(), name: 'alpha' }, { op: 'cancel', token: 5 },
    ]) {
      const refused = await postAction(f, rejected);
      assert.deepEqual([refused.status, refused.body], [400, { error: 'invalid_input' }], JSON.stringify(rejected));
    }
    assert.deepEqual([actionChildren(spy).length, spy.readers().length], [0, 0], 'no refusal started a child or a reader');
    assert.deepEqual(snapshotFiles(fixture.root), before, 'nothing was written');
    // The same request, well formed, runs one preview.
    assert.equal((await postAction(f, body)).status, 200);
    assert.equal(actionChildren(spy).length, 1);
  } finally {
    await f.close();
    await closeInstance(readOnlyId);
    fixture.cleanup();
  }
});

test('083 Pack actions: install, refresh and remove each take one preview and one apply in a child, and a spent token writes nothing', { timeout: 120_000 }, async t => {
  const fixture = packEngineFixture();
  const f = await packHttpFixture(fixture);
  const spy = spawnSpy(t);
  try {
    const library = fs.realpathSync(fixture.library);
    const install = await previewAlpha(f, 'install');
    assert.match(install.token, /^[0-9a-f-]{36}$/);
    assert.deepEqual([install.thirdParty, install.message], [false, null], 'the workspace library is not a source the project added');
    assert.deepEqual(install.preview.source, { type: 'local', location: library });
    assert.deepEqual(install.preview.items.map(/** @param {any} item */ item => `${item.kind} ${item.name}`).sort(),
      ['Agent dude-pack-alpha-worker', 'Instructions dude-pack-alpha-old', 'Skill dude-pack-alpha-helper']);
    assert.deepEqual([install.preview.conflicts, install.preview.tools], [[], []]);
    const { files } = install.preview;
    const installed = await postAction(f, { op: 'apply', token: install.token });
    assert.deepEqual([installed.status, installed.body], [200, { ok: true, result: { added: 'alpha', files, origin: 'local' } }]);
    const status = cmdStatus({ root: fixture.root });
    assert.deepEqual(status.ok && status.result.installed.alpha, { files, source: { type: 'local', location: library } });
    // The apply spent its token, so the same token again writes nothing.
    const spent = snapshotFiles(fixture.root);
    const again = await postAction(f, { op: 'apply', token: install.token });
    assert.deepEqual([again.status, again.body], [409, { error: 'changed' }]);
    assert.deepEqual(snapshotFiles(fixture.root), spent, 'byte-identical');

    const agent = path.join(fixture.library, 'alpha/agents/dude-pack-alpha-worker.agent.md');
    fs.writeFileSync(agent, fs.readFileSync(agent, 'utf8').replace('Fixture v1.', 'Fixture v2.'));
    const refresh = await previewAlpha(f, 'refresh');
    assert.deepEqual({ replaced: refresh.preview.replaced, added: refresh.preview.added, removed: refresh.preview.removed,
      thirdParty: refresh.thirdParty }, { replaced: files, added: [], removed: [], thirdParty: false });
    const refreshed = await postAction(f, { op: 'apply', token: refresh.token });
    assert.deepEqual([refreshed.status, /** @type {any} */ (refreshed.body).ok], [200, true], JSON.stringify(refreshed.body));
    assert.match(fs.readFileSync(path.join(fixture.root, '.github/agents/dude-pack-alpha-worker.agent.md'), 'utf8'), /Fixture v2\./);

    const remove = await previewAlpha(f, 'remove');
    assert.deepEqual(remove.preview, { files });
    const removed = await postAction(f, { op: 'apply', token: remove.token });
    assert.deepEqual([removed.status, removed.body], [200, { ok: true, result: { removed: 'alpha', files } }]);
    const after = cmdStatus({ root: fixture.root });
    assert.equal(after.ok && Object.hasOwn(after.result.installed, 'alpha'), false);

    assert.equal(actionChildren(spy).length, 6, 'each preview and each apply ran in its own child; the spent token started none');
    assert.equal(f.provider.read().requests.length, 0, 'no Needs You request');
    assert.equal(f.sends.length, 0, 'no session message');
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'every child\'s root was removed');
  } finally { await f.close(); fixture.cleanup(); }
});

test('083 Pack actions: an apply after the profile or the saved sources changed writes nothing and spends its token', { timeout: 60_000 }, async () => {
  const fixture = packEngineFixture();
  const f = await packHttpFixture(fixture);
  const profile = fs.readFileSync(fixture.profilePath);
  try {
    for (const [label, change, undo] of /** @type {Array<[string, () => void, () => void]>} */ ([
      ['another install edited the profile', () => fixture.profile({ beta: fixture.entry('beta') }),
        () => fs.writeFileSync(fixture.profilePath, profile)],
      ['a source was saved', () => { saveSources(fixture, [localEntry(localSource(fixture, 'team-packs', ['beta']))]); },
        () => fs.rmSync(sourcesFile(fixture))],
    ])) {
      const { token } = await previewAlpha(f, 'install');
      assert.equal(typeof token, 'string', label);
      change();
      const before = snapshotFiles(fixture.root);
      const applied = await postAction(f, { op: 'apply', token });
      assert.deepEqual([applied.status, applied.body], [409, { error: 'changed' }], label);
      assert.deepEqual(snapshotFiles(fixture.root), before, `${label}: byte-identical, nothing was written`);
      // The refused apply spent the token, so even the previewed workspace does not revive it.
      undo();
      const restored = snapshotFiles(fixture.root);
      const again = await postAction(f, { op: 'apply', token });
      assert.deepEqual([again.status, again.body], [409, { error: 'changed' }], `${label}: single use`);
      assert.deepEqual(snapshotFiles(fixture.root), restored, `${label}: the spent token wrote nothing`);
    }
  } finally { await f.close(); fixture.cleanup(); }
});

test('083 Pack actions: the write gate answers no when the profile changed while the source was read, and nothing is written', { timeout: 60_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  publishAlpha(github, fixture, 'acme/team-packs');
  saveSources(fixture, [remoteEntry('acme/team-packs')]);
  const f = await packHttpFixture(fixture);
  try {
    const preview = await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/team-packs')));
    // Each GitHub answer of the apply now waits, so the profile changes before its gate is reached.
    github.slow('acme/team-packs', 500);
    const asked = github.connections('acme/team-packs');
    const applying = postAction(f, { op: 'apply', token: preview.token });
    await eventually(() => github.connections('acme/team-packs') > asked, 'the apply to read GitHub');
    fixture.profile({ beta: fixture.entry('beta') });
    const before = snapshotFiles(fixture.root);
    const applied = await applying;
    assert.deepEqual([applied.status, applied.body], [409, { error: 'changed' }]);
    assert.deepEqual(snapshotFiles(fixture.root), before, 'byte-identical');
  } finally { await f.close(); fixture.cleanup(); }
});

test('083 Pack actions: once the write gate said go, Cancel is too late and the real result comes back, and another apply meanwhile is busy', { timeout: 90_000 }, async t => {
  const fixture = packEngineFixture();
  const writes = atFirstPackWrite(t, fixture, 'hold');
  const f = await packHttpFixture(fixture);
  /** @type {ReturnType<typeof postAction> | null} */
  let applying = null;
  try {
    const first = await previewAlpha(f, 'install');
    applying = postAction(f, { op: 'apply', token: first.token });
    await eventually(writes.reached, 'the apply to reach its first write');
    const late = await postAction(f, { op: 'cancel', token: first.token });
    assert.deepEqual([late.status, late.body], [409, { error: 'too_late' }]);
    // The held write has created nothing yet: Compose writes the agent first, into a folder that exists.
    const second = await previewAlpha(f, 'install');
    assert.equal(typeof second.token, 'string', 'a preview still runs beside the apply');
    const busy = await postAction(f, { op: 'apply', token: second.token });
    assert.deepEqual([busy.status, busy.body], [409, { error: 'busy' }]);
    writes.release();
    const applied = await applying;
    assert.deepEqual([applied.status, /** @type {any} */ (applied.body).ok], [200, true], 'the real result came back');
    const status = cmdStatus({ root: fixture.root });
    assert.equal(status.ok && Object.hasOwn(status.result.installed, 'alpha'), true);
  } finally {
    writes.release();
    await applying?.catch(() => null);
    await f.close();
    fixture.cleanup();
  }
});

test('083 Pack actions: a child that ends after its write gate said go reports an uncertain outcome', { timeout: 60_000 }, async t => {
  const fixture = packEngineFixture();
  const writes = atFirstPackWrite(t, fixture, 'end');
  const f = await packHttpFixture(fixture);
  try {
    const { token } = await previewAlpha(f, 'install');
    const applied = await postAction(f, { op: 'apply', token });
    assert.equal(writes.reached(), true, 'the child was allowed to write');
    const body = /** @type {any} */ (applied.body);
    assert.deepEqual([applied.status, body.ok, body.mutation], [200, false, 'uncertain']);
    assert.equal(typeof body.error, 'string');
  } finally { await f.close(); fixture.cleanup(); }
});

test('083 Pack actions: Cancel before the write gate stops a child that reads a saved folder at once, and nothing changes', { timeout: 60_000 }, async t => {
  const fixture = packEngineFixture();
  const team = artifactSource(fixture);
  saveSources(fixture, [localEntry(team)]);
  const f = await packHttpFixture(fixture);
  const spy = spawnSpy(t);
  try {
    const preview = await previewAlpha(f, 'install', sharedKey(fixture, localEntry(team)));
    assert.equal(preview.thirdParty, true, 'a source the project added is third-party');
    assert.deepEqual(preview.preview.source, { type: 'local', location: fs.realpathSync(team), custom: true });
    // From here every child blocks while it resolves the folder, before Compose's write gate.
    stallResolutionOf(t, fixture, fs.realpathSync(team));
    const before = snapshotFiles(fixture.root);
    const started = performance.now();
    const applying = postAction(f, { op: 'apply', token: preview.token });
    await eventually(() => actionChildren(spy).length === 2, 'the apply child');
    const cancelled = await postAction(f, { op: 'cancel', token: preview.token });
    assert.deepEqual([cancelled.status, cancelled.body], [200, { cancelled: true }]);
    const applied = await applying;
    assert.deepEqual([applied.status, applied.body], [409, { error: 'cancelled' }]);
    assert.ok(performance.now() - started < 20_000, 'the child was stopped, not waited for');
    assert.notEqual(actionChildren(spy)[1].exitedAt, null);
    assert.deepEqual(snapshotFiles(fixture.root), before, 'byte-identical');
  } finally { await f.close(); fixture.cleanup(); }
});

test('083 Pack actions: Cancel before the write gate stops a child that reads GitHub at once, and nothing changes', { timeout: 60_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  publishAlpha(github, fixture, 'acme/team-packs');
  saveSources(fixture, [remoteEntry('acme/team-packs')]);
  const f = await packHttpFixture(fixture);
  try {
    const preview = await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/team-packs')));
    assert.equal(preview.thirdParty, true);
    // GitHub now accepts the apply's requests and never answers them.
    github.hold('acme/team-packs');
    const before = snapshotFiles(fixture.root);
    const applying = postAction(f, { op: 'apply', token: preview.token });
    await github.connected('acme/team-packs');
    const started = performance.now();
    const cancelled = await postAction(f, { op: 'cancel', token: preview.token });
    assert.deepEqual([cancelled.status, cancelled.body], [200, { cancelled: true }]);
    const applied = await applying;
    assert.deepEqual([applied.status, applied.body], [409, { error: 'cancelled' }]);
    assert.ok(performance.now() - started < 10_000, 'stopped at once, well before its 30-second request bound');
    assert.deepEqual(snapshotFiles(fixture.root), before, 'byte-identical');
    await eventually(() => github.open === 0, 'the stopped child to drop its held request');
  } finally { await f.close(); fixture.cleanup(); }
});

test('083 Pack actions: an install from a repository records the commit its preview showed after the branch moved, and the next preview warns again', { timeout: 60_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  const repository = publishAlpha(github, fixture, 'acme/team-packs');
  saveSources(fixture, [remoteEntry('acme/team-packs')]);
  const f = await packHttpFixture(fixture);
  try {
    const previewed = repository.commit();
    const preview = await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/team-packs')));
    assert.equal(preview.thirdParty, true);
    assert.deepEqual(preview.preview.source,
      { type: 'remote', repository: 'https://github.com/acme/team-packs', requested_ref: 'main', resolved_commit: previewed, custom: true });
    // The branch moves on after the preview.
    const agent = path.join(repository.directory, 'alpha/agents/dude-pack-alpha-worker.agent.md');
    fs.writeFileSync(agent, fs.readFileSync(agent, 'utf8').replace('Fixture v1.', 'Fixture v2.'));
    repository.git('-c', 'user.email=fixture@example.test', '-c', 'user.name=Canvas Fixture', 'commit', '-qam', 'move main');
    assert.notEqual(repository.commit(), previewed);
    const applied = await postAction(f, { op: 'apply', token: preview.token });
    assert.deepEqual([applied.status, /** @type {any} */ (applied.body).ok], [200, true], JSON.stringify(applied.body));
    const status = cmdStatus({ root: fixture.root });
    // 096: the pack is recorded custom, at the commit its preview showed, still tracking the ref the source names.
    assert.deepEqual(status.ok && status.result.installed.alpha.source,
      { type: 'remote', repository: 'https://github.com/acme/team-packs', requested_ref: 'main', resolved_commit: previewed, custom: true });
    assert.match(fs.readFileSync(path.join(fixture.root, '.github/agents/dude-pack-alpha-worker.agent.md'), 'utf8'), /Fixture v1\./);
    const next = await previewAlpha(f, 'refresh');
    assert.equal(next.thirdParty, true, 'the next preview from that source warns again');
    assert.equal(next.preview.source.resolved_commit, repository.commit());
  } finally { await f.close(); fixture.cleanup(); }
});

test('083 Pack actions: a host executable that cannot run a Node script runs the pack action child through its extension bootstrap', { timeout: 30_000 }, () => {
  const fixture = packFixture();
  fixture.profile({ alpha: fixture.entry('alpha') });
  try {
    const observed = simulatedCliHost(fixture, { executable: 'git', bootstrap: 'current',
      action: { op: 'preview', operation: 'remove', name: 'alpha', source: null } });
    assert.equal(observed.execPath, observed.host, 'the child ran under a host executable that is not Node');
    assert.deepEqual(observed.action, {
      outcome: { ok: true, result: { files: ['.github/agents/dude-pack-alpha-worker.agent.md'] } },
      binding: { sourceKey: null, identity: null, purpose: 'local' },
    });
    assert.equal(fs.existsSync(observed.marker), false, 'the child never imported the inherited extension entry');
    assert.equal(observed.launches.length, 1, 'one child, launched through the host bootstrap');
    const [launch] = observed.launches;
    assert.equal(launch.command, observed.host);
    assert.deepEqual(launch.args, [observed.cliBootstrap, PACK_ACTION, fixture.root]);
    assert.equal(launch.env.EXTENSION_PATH, PACK_ACTION);
    assert.equal(launch.env.COPILOT_EXTENSION_PARENT_PID, String(observed.hostPid));
    assert.deepEqual([launch.stdio, launch.windowsHide, launch.cwd], [['ignore', 'ignore', 'ignore', 'ipc'], true, fixture.root]);
    assert.equal(path.dirname(String(launch.env.TMP)), fixture.scratch);
    assert.equal(path.dirname(String(launch.env[CATALOG_GIT_HOME_ENV])), launch.env.TMP, 'its own Git home, in its own root');
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'its root was removed');
  } finally { fixture.cleanup(); }
});

test('083 Pack actions: the old pack request address is gone, so every call answers 404, runs nothing and publishes nothing', async t => {
  const fixture = packEngineFixture();
  const f = await packHttpFixture(fixture);
  const spy = spawnSpy(t);
  const before = snapshotFiles(fixture.root);
  const headers = { host: new URL(f.instance.url).host, origin: new URL(f.instance.url).origin, 'content-type': 'application/json' };
  try {
    for (const body of [
      { op: 'prepare', operation: 'install', name: 'alpha' },
      { op: 'submit', operation: 'install', name: 'alpha', packReceipt: randomUUID() },
      { op: 'prepare', operation: 'remove', name: 'alpha' },
    ]) {
      const answer = await rawJson(f.instance.server, { path: '/api/packs/request', method: 'POST', headers, body: JSON.stringify(body) });
      assert.deepEqual([answer.status, answer.body], [404, { error: 'Not found.' }], JSON.stringify(body));
    }
    assert.equal(await rawStatus(f.instance.server, { path: '/api/packs/request', method: 'GET', headers: { host: headers.host } }), 404);
    const feed = await f.feed();
    assert.equal(Object.hasOwn(feed, 'packRequests'), false, 'the feed has no pack requests');
    assert.deepEqual([feed.requests.length, f.sends.length], [0, 0], 'no Needs You request and no session message');
    assert.deepEqual([actionChildren(spy).length, spy.readers().length], [0, 0], 'no child and no reader started');
    assert.deepEqual(snapshotFiles(fixture.root), before, 'nothing was written');
  } finally { await f.close(); fixture.cleanup(); }
});

test('083 Pack actions: a saved source is removed while a preview of it is open, and only an installed pack that records it blocks removal', { timeout: 90_000 }, async () => {
  const fixture = packEngineFixture();
  const team = artifactSource(fixture);
  saveSources(fixture, [localEntry(team)]);
  const f = await packHttpFixture(fixture);
  try {
    const key = sourceRows(await plainRead(f)).get('team-packs').key;
    // A preview, or its token, never holds the source: there is no request to wait for.
    const open = await previewAlpha(f, 'install', key);
    assert.match(open.token, /^[0-9a-f-]{36}$/);
    const removed = await removeSource(f, fixture, key);
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    assert.deepEqual(readPackSources(fixture.root).sources, []);
    // The token was bound to the saved sources, so its apply now writes nothing.
    const profile = fs.readFileSync(fixture.profilePath);
    const spent = await postAction(f, { op: 'apply', token: open.token });
    assert.deepEqual([spent.status, spent.body], [409, { error: 'changed' }]);
    assert.deepEqual(fs.readFileSync(fixture.profilePath), profile, 'the profile is byte-identical');

    // An installed pack that records the source is the one thing that keeps it.
    saveSources(fixture, [localEntry(team)]);
    const install = await previewAlpha(f, 'install', key);
    const installed = await postAction(f, { op: 'apply', token: install.token });
    assert.equal(/** @type {any} */ (installed.body).ok, true, JSON.stringify(installed.body));
    const refused = await removeSource(f, fixture, key);
    assert.deepEqual([refused.status, /** @type {any} */ (refused.body).error], [409, 'source_in_use']);
    assert.deepEqual(/** @type {any} */ (refused.body).blockers, [{ kind: 'installed', name: 'alpha' }]);
    assert.equal(/** @type {any} */ (refused.body).message, 'This source is in use. Installed packs from this source: alpha.');
    assert.deepEqual(readPackSources(fixture.root).sources, [localEntry(team)], 'the refused removal saved nothing');
    assert.equal(f.provider.read().requests.length + f.sends.length, 0, 'no Needs You request and no session message');
  } finally { await f.close(); fixture.cleanup(); }
});

/* ----------------------------------------------------------------------------
 * 084 Upstream packs: in a development checkout, an explicit discovery also
 * reads Bundle upstream through one closed reader request, and Available lists
 * only the upstream packs that Local library lacks. Install, Refresh and Remove
 * keep Compose's default resolution. Every case serves the upstream from the
 * offline stand-in, under a repository that exists nowhere else, so no case can
 * read a real repository's packs.
 * ------------------------------------------------------------------------- */

const UPSTREAM_REPOSITORY = 'acme/bundle';
const UPSTREAM_URL = `https://github.com/${UPSTREAM_REPOSITORY}`;
/** The upstream-only pack's one agent, which makes it installable. */
const FRESH_AGENT = 'packs/fresh/agents/dude-pack-fresh-worker.agent.md';
/** That agent's text; `copy` names the copy it is, so an installed file shows which copy was installed. @param {string} copy */
const freshAgent = copy => `---\nname: Fresh Worker\ndescription: "Disposable worker"\ntools: [read, search]\nmodel-class: balanced\n---\nFresh ${copy}.\n`;
const FRESH_DESCRIPTION = 'fresh full description <script>inert()</script>';

/**
 * A development checkout that Compose can install into: Local library lists `alpha` and `shared`, and the bundle
 * manifest names https://github.com/acme/bundle at main. `publish` makes the offline stand-in serve that upstream with
 * `shared` and the upstream-only `fresh`; until then the stand-in answers as GitHub answers a missing repository.
 * @param {import('node:test').TestContext} t
 */
function upstreamCheckout(t) {
  const fixture = packEngineFixture();
  fixture.catalog(['shared']);
  const github = offlineGitHub(t, fixture);
  fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
    `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: UPSTREAM_URL, source_ref: 'main' })}\n\`\`\`\n`);
  const publish = () => github.publish(UPSTREAM_REPOSITORY, ['shared', 'fresh'], { folder: 'packs', files: { [FRESH_AGENT]: freshAgent('upstream v1') } });
  return { fixture, github, publish };
}
/** What a source row says about its read. @param {any} row */
const readOf = row => ({ status: row.status, reason: row.reason, count: row.count, uninstalled: row.uninstalled });
/** Available rows in order, each as its pack's name and the name of the source that lists it. @param {any} body */
const availableRows = body => {
  const sources = new Map(body.sources.items.map(/** @param {any} row */ row => [row.key, row.name]));
  return body.items.filter(/** @param {any} item */ item => !item.installed)
    .map(/** @param {any} item */ item => [item.name, sources.get(item.sourceKey)]);
};
/**
 * One answered preview that names no source, as 083's dialog sends it for a built-in row.
 * @param {Awaited<ReturnType<typeof packHttpFixture>>} f @param {'install' | 'remove' | 'refresh'} operation @param {string} name
 * @returns {Promise<any>}
 */
async function previewDefault(f, operation, name) {
  const response = await postAction(f, { op: 'preview', operation, name });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body;
}
/** Apply a preview's one token, which must succeed. @param {Awaited<ReturnType<typeof packHttpFixture>>} f @param {any} preview */
async function applyPreview(f, preview) {
  assert.match(preview.token, /^[0-9a-f-]{36}$/, JSON.stringify(preview));
  const applied = await postAction(f, { op: 'apply', token: preview.token });
  assert.deepEqual([applied.status, /** @type {any} */ (applied.body).ok], [200, true], JSON.stringify(applied.body));
}

test('084 Upstream packs: a plain read in a checkout starts no reader and lists Bundle upstream as not read, with no reason', { timeout: 30_000 }, async t => {
  const { fixture, github, publish } = upstreamCheckout(t);
  publish();
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    // Opening Settings, and every automatic reread after a view, filter or focus change, is this same plain read.
    for (let reread = 0; reread < 3; reread += 1) {
      const body = await plainRead(f);
      assert.deepEqual(body.coverage.catalog, { state: 'not_read', reason: 'catalog_not_read',
        message: 'The catalog is read only when you choose Reload.' });
      const rows = sourceRows(body);
      assert.equal(rows.get('Local library').default, true);
      const upstream = rows.get('Bundle upstream');
      assert.deepEqual({ ...readOf(upstream), message: upstream.message, default: upstream.default },
        { status: 'not_read', reason: null, count: null, uninstalled: null, message: null, default: false },
        'not read yet, as any source is before a Reload, with no reason of its own');
    }
    assert.equal(spy.readers().length, 0, 'no catalog reader started');
    assert.deepEqual(github.requests, [], 'the upstream was never asked');
  } finally { await f.close(); fixture.cleanup(); }
});

test('084 Upstream packs: Reload reads Bundle upstream once, as its own source, and Available lists only the packs Local library lacks', { timeout: 30_000 }, async t => {
  const { fixture, github, publish } = upstreamCheckout(t);
  publish();
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    const body = await discover(f);
    assert.deepEqual(body.coverage.catalog, { state: 'current', reason: null, message: null });
    const rows = sourceRows(body);
    const library = rows.get('Local library'), upstream = rows.get('Bundle upstream');
    assert.equal(body.sources.defaultKey, library.key, 'Local library stays the default catalog');
    assert.deepEqual(body.catalog.packs.map(/** @param {any} pack */ pack => pack.name), ['alpha', 'shared'], 'and the default read is its own');
    assert.deepEqual(readOf(library), { status: 'read', reason: null, count: 2, uninstalled: 2 });
    // The upstream's count is every pack it lists; its Available rows leave out the shared that Local library lists.
    assert.deepEqual(readOf(upstream), { status: 'read', reason: null, count: 2, uninstalled: 1 });
    assert.deepEqual(availableRows(body), [['alpha', 'Local library'], ['shared', 'Local library'], ['fresh', 'Bundle upstream']]);
    const fresh = body.items.find(/** @param {any} item */ item => item.name === 'fresh');
    assert.deepEqual([fresh.key, fresh.description, fresh.fromGitHub], [`pack:fresh@${upstream.key}`, FRESH_DESCRIPTION, true]);
    // One reader per source: the default read, and one closed upstream request in a reader's own Git environment.
    assert.deepEqual(spy.readers().map(readerRequest).map(request => request.op).sort(), ['default', 'upstream']);
    const reader = /** @type {any} */ (spy.readers().find(launch => readerRequest(launch).op === 'upstream'));
    assert.deepEqual(readerRequest(reader), { op: 'upstream' }, 'the request names no repository, ref or path');
    const { env } = reader.options;
    assert.deepEqual([env.GIT_TERMINAL_PROMPT, env.GIT_ASKPASS, env.SSH_ASKPASS, env.GCM_INTERACTIVE], ['0', '', '', 'never']);
    assert.equal(path.dirname(String(env[CATALOG_GIT_HOME_ENV])), env.TMP, 'its own Git home, in its own root');
    assert.ok(github.connections(UPSTREAM_REPOSITORY) > 0, 'the upstream was read from the stand-in');
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'every reader root was removed');
  } finally { await f.close(); fixture.cleanup(); }
});

test('084 Upstream packs: an upstream-only pack installs at the commit its preview read, with no third-party flag, and Remove returns it to Available', { timeout: 120_000 }, async t => {
  const { fixture, publish } = upstreamCheckout(t);
  const repository = publish();
  const f = await packHttpFixture(fixture);
  try {
    const upstreamKey = sourceRows(await discover(f)).get('Bundle upstream').key;
    // The dialog names no source for a built-in row, so Compose's default resolution fetches what Local library lacks.
    const previewed = repository.commit();
    const install = await previewDefault(f, 'install', 'fresh');
    assert.deepEqual([install.thirdParty, install.message], [false, null], 'Bundle upstream is not a source the project added');
    assert.deepEqual(install.preview.source, { type: 'remote', repository: UPSTREAM_URL, requested_ref: 'main', resolved_commit: previewed });
    // The upstream branch moves on after the preview.
    fs.writeFileSync(path.join(repository.directory, ...FRESH_AGENT.split('/')), freshAgent('upstream v2'));
    repository.git('-c', 'user.email=fixture@example.test', '-c', 'user.name=Canvas Fixture', 'commit', '-qam', 'move main');
    assert.notEqual(repository.commit(), previewed);
    await applyPreview(f, install);
    const status = cmdStatus({ root: fixture.root });
    assert.deepEqual(status.ok && status.result.installed.fresh.source,
      { type: 'remote', repository: UPSTREAM_URL, requested_ref: previewed, resolved_commit: previewed });
    assert.match(fs.readFileSync(path.join(fixture.root, '.github/agents/dude-pack-fresh-worker.agent.md'), 'utf8'), /Fresh upstream v1\./,
      'the previewed copy was installed, not the moved branch');
    // The next discovery lists no fresh in Available, and its installed row matches Bundle upstream.
    const installed = await discover(f);
    assert.deepEqual(availableRows(installed), [['alpha', 'Local library'], ['shared', 'Local library']]);
    const upstream = sourceRows(installed).get('Bundle upstream');
    assert.deepEqual([readOf(upstream), upstream.installedNames], [{ status: 'read', reason: null, count: 2, uninstalled: 0 }, ['fresh']]);
    const row = installed.items.find(/** @param {any} item */ item => item.name === 'fresh');
    assert.deepEqual([row.installed, row.sourceKey, row.provenance, row.description], [true, upstreamKey, 'source', FRESH_DESCRIPTION]);
    // Remove reads no source, and the next Reload lists fresh from Bundle upstream again.
    await applyPreview(f, await previewDefault(f, 'remove', 'fresh'));
    assert.deepEqual(availableRows(await discover(f)), [['alpha', 'Local library'], ['shared', 'Local library'], ['fresh', 'Bundle upstream']]);
  } finally { await f.close(); fixture.cleanup(); }
});

test('084 Upstream packs: an unreachable upstream is Unavailable, the catalog is partial, and every local row is still listed', { timeout: 60_000 }, async t => {
  const { fixture, publish } = upstreamCheckout(t);
  const f = await packHttpFixture(fixture);
  try {
    // Nothing is published yet, so the stand-in answers as GitHub answers a missing or private repository.
    const offline = await discover(f);
    const upstream = sourceRows(offline).get('Bundle upstream');
    assert.deepEqual(readOf(upstream), { status: 'unavailable', reason: 'catalog_unreachable', count: null, uninstalled: null });
    assert.match(upstream.message, /https:\/\/github\.com\/acme\/bundle/, 'Compose\'s own reason');
    assert.deepEqual(offline.coverage.catalog, { state: 'partial', reason: 'sources_partial',
      message: '1 of 2 sources were read; counts are the packs known so far. 1 could not be read, which is not a confirmed empty list.' });
    assert.deepEqual(readOf(sourceRows(offline).get('Local library')), { status: 'read', reason: null, count: 2, uninstalled: 2 });
    assert.deepEqual(availableRows(offline), [['alpha', 'Local library'], ['shared', 'Local library']]);
    // Once the upstream answers, the next Reload lists its upstream-only pack.
    publish();
    const online = await discover(f);
    assert.deepEqual(online.coverage.catalog, { state: 'current', reason: null, message: null });
    assert.deepEqual(availableRows(online), [['alpha', 'Local library'], ['shared', 'Local library'], ['fresh', 'Bundle upstream']]);
  } finally { await f.close(); fixture.cleanup(); }
});

test('084 Upstream packs: Refresh of a pack installed from Bundle upstream reads it until Local library has the pack, and a built-in key stays refused', { timeout: 120_000 }, async t => {
  const { fixture, publish } = upstreamCheckout(t);
  const repository = publish();
  const f = await packHttpFixture(fixture);
  try {
    const upstreamKey = sourceRows(await plainRead(f)).get('Bundle upstream').key;
    // No action forces the upstream copy of a pack Local library has: a built-in key is no source the project added.
    const forced = await postAction(f, { op: 'preview', operation: 'install', name: 'shared', source: upstreamKey });
    assert.deepEqual([forced.status, forced.body], [200, { token: null, thirdParty: false, preview: null,
      message: 'Built-in sources are the default catalog and take no source selection.' }]);
    await applyPreview(f, await previewDefault(f, 'install', 'fresh'));
    // While Local library lacks fresh, Refresh reads Bundle upstream at its current commit, with no third-party flag.
    const fromUpstream = await previewDefault(f, 'refresh', 'fresh');
    assert.deepEqual([fromUpstream.thirdParty, fromUpstream.preview.source],
      [false, { type: 'remote', repository: UPSTREAM_URL, requested_ref: 'main', resolved_commit: repository.commit() }]);
    // A pull adds fresh to Local library: Refresh now reads that copy, and the refreshed record names Local library.
    fixture.catalog(['fresh']);
    fixture.write(FRESH_AGENT, freshAgent('local'));
    const library = fs.realpathSync(fixture.library);
    const fromLibrary = await previewDefault(f, 'refresh', 'fresh');
    assert.deepEqual([fromLibrary.thirdParty, fromLibrary.preview.source], [false, { type: 'local', location: library }]);
    await applyPreview(f, fromLibrary);
    const status = cmdStatus({ root: fixture.root });
    assert.deepEqual(status.ok && status.result.installed.fresh.source, { type: 'local', location: library });
    assert.match(fs.readFileSync(path.join(fixture.root, '.github/agents/dude-pack-fresh-worker.agent.md'), 'utf8'), /Fresh local\./);
    const after = await discover(f);
    const row = after.items.find(/** @param {any} item */ item => item.name === 'fresh');
    assert.deepEqual([row.installed, row.sourceKey], [true, sourceRows(after).get('Local library').key]);
    assert.deepEqual(availableRows(after), [['alpha', 'Local library'], ['shared', 'Local library']], 'neither source lists the installed fresh');
  } finally { await f.close(); fixture.cleanup(); }
});

test('084 Upstream packs: the read after Add source or Remove reads Bundle upstream too, and an added source keeps its same-name rows', { timeout: 60_000 }, async t => {
  const { fixture, github, publish } = upstreamCheckout(t);
  publish();
  github.publish('acme/extra', ['shared', 'fresh']);
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    const added = await addSource(f, fixture, 'https://github.com/acme/extra');
    assert.equal(added.status, 200, JSON.stringify(added.body));
    // A saved change is followed by exactly one discovery, the read that Reload packs makes.
    let launched = spy.readers().length;
    const body = await discover(f);
    assert.deepEqual(spy.readers().slice(launched).map(readerRequest).map(request => request.op).sort(), ['default', 'source', 'upstream']);
    const rows = sourceRows(body);
    assert.deepEqual(readOf(rows.get('Bundle upstream')), { status: 'read', reason: null, count: 2, uninstalled: 1 });
    assert.deepEqual(readOf(rows.get('acme/extra')), { status: 'read', reason: null, count: 2, uninstalled: 2 });
    // Local wins only over Bundle upstream: the added source's shared and fresh stay rows of their own.
    assert.deepEqual(availableRows(body), [['alpha', 'Local library'], ['shared', 'Local library'], ['fresh', 'Bundle upstream'],
      ['fresh', 'acme/extra'], ['shared', 'acme/extra']]);
    const removed = await removeSource(f, fixture, /** @type {any} */ (added.body).key);
    assert.equal(removed.status, 200, JSON.stringify(removed.body));
    launched = spy.readers().length;
    const after = await discover(f);
    assert.deepEqual(spy.readers().slice(launched).map(readerRequest).map(request => request.op).sort(), ['default', 'upstream']);
    assert.deepEqual(availableRows(after), [['alpha', 'Local library'], ['shared', 'Local library'], ['fresh', 'Bundle upstream']]);
  } finally { await f.close(); fixture.cleanup(); }
});

test('084 Upstream packs: a release-shaped workspace, or a checkout whose manifest names no upstream, starts no upstream read', { timeout: 60_000 }, async t => {
  const { fixture, publish } = upstreamCheckout(t);
  publish();
  const manifest = path.join(fixture.root, '.dude/metadata/bundle-manifest.md');
  const naming = fs.readFileSync(manifest);
  const spy = spawnSpy(t);
  const f = await packHttpFixture(fixture);
  try {
    // A checkout whose bundle manifest names no upstream lists Local library alone, and reads only that.
    fs.writeFileSync(manifest, `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ installed_ref: 'main' })}\n\`\`\`\n`);
    const checkout = await discover(f);
    assert.deepEqual(spy.readers().map(readerRequest), [{ op: 'default' }]);
    assert.deepEqual(checkout.sources.items.map(/** @param {any} row */ row => row.name), ['Local library']);
    // A release has no local library, so its upstream is the default read itself, and nothing more is read.
    fs.writeFileSync(manifest, naming);
    fs.rmSync(fixture.library, { recursive: true });
    const launched = spy.readers().length;
    const release = await discover(f);
    assert.deepEqual(spy.readers().slice(launched).map(readerRequest), [{ op: 'default' }]);
    const [upstream, ...others] = release.sources.items;
    assert.deepEqual([others.length, upstream.name, upstream.default, readOf(upstream)],
      [0, 'Bundle upstream', true, { status: 'read', reason: null, count: 2, uninstalled: 2 }]);
    assert.deepEqual(availableRows(release), [['fresh', 'Bundle upstream'], ['shared', 'Bundle upstream']]);
  } finally { await f.close(); fixture.cleanup(); }
});

test('084 Upstream packs: the reader takes exactly {"op":"upstream"}, and refuses one that names a repository, ref or path without connecting', { timeout: 90_000 }, async t => {
  const { fixture, github, publish } = upstreamCheckout(t);
  publish();
  try {
    // As `packs.mjs` makes it: a folder directly in the reader's own temporary root.
    const home = path.join(fixture.scratch, 'home');
    fs.mkdirSync(home);
    /** @param {unknown} request */
    const ask = async request => (await runReaderAlone(fixture, {
      [CATALOG_GIT_HOME_ENV]: home, [CATALOG_REQUEST_ENV]: JSON.stringify(request) })).answer;
    for (const request of [
      { op: 'upstream', repository: 'https://github.com/acme/other' },
      { op: 'upstream', ref: 'release' },
      { op: 'upstream', path: 'packs' },
      { op: 'upstream', location: fixture.library },
      { op: 'upstream', repository: UPSTREAM_URL, ref: 'main' },
    ]) {
      assert.deepEqual(await ask(request), { ok: false, reason: 'catalog_unavailable',
        error: 'The catalog request is not one of the fixed operations.' }, JSON.stringify(request));
    }
    assert.deepEqual(github.requests, [], 'no refused request reached any repository');
    // The exact request reads the manifest's upstream, so each refusal above was the request's own.
    const answer = await ask({ op: 'upstream' });
    assert.equal(answer.ok, true, JSON.stringify(answer));
    assert.deepEqual(answer.result.packs.map(/** @param {any} pack */ pack => pack.name), ['fresh', 'shared']);
    assert.deepEqual([...new Set(github.requests.map(request => request.repository))], [UPSTREAM_REPOSITORY]);
  } finally { fixture.cleanup(); }
});

test('084 Upstream packs: when Local library cannot be read, Available hides no Bundle upstream pack', { timeout: 30_000 }, async t => {
  const { fixture, publish } = upstreamCheckout(t);
  publish();
  // An edited pack.md with invalid metadata fails the whole Local library read.
  fs.writeFileSync(path.join(fixture.library, 'shared/pack.md'), '---\nname: shared\nuse-cases: ui\n---\n');
  const f = await packHttpFixture(fixture);
  try {
    const body = await discover(f);
    const rows = sourceRows(body);
    assert.deepEqual(readOf(rows.get('Local library')), { status: 'unavailable', reason: 'catalog_unavailable', count: null, uninstalled: null });
    assert.match(rows.get('Local library').message, /pack "shared" has invalid metadata/);
    assert.equal(body.coverage.catalog.state, 'partial');
    // Its names are unknown, so the upstream hides none of its packs.
    assert.deepEqual(readOf(rows.get('Bundle upstream')), { status: 'read', reason: null, count: 2, uninstalled: 2 });
    assert.deepEqual(availableRows(body), [['fresh', 'Bundle upstream'], ['shared', 'Bundle upstream']]);
  } finally { await f.close(); fixture.cleanup(); }
});

/* ----------------------------------------------------------------------------
 * 096 T006: Canvas follows the project's packs_path for its built-in catalogs,
 * reads each saved source as given (one pack, a folder of packs, or a GitHub
 * folder), and records a pack installed from a saved source as custom, with its
 * full location, which its refresh then reads.
 * ------------------------------------------------------------------------- */

/** Write the bundle manifest's JSON. @param {ReturnType<typeof packFixture>} fixture @param {Record<string, unknown>} data */
function writeBundleManifest(fixture, data) {
  fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
    `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify(data)}\n\`\`\`\n`);
}
/** Copy the engine fixture's installable alpha to `directory`, marked as that copy. @param {ReturnType<typeof packEngineFixture>} fixture @param {string} directory @param {string} marker */
function copyAlpha(fixture, directory, marker) {
  fs.cpSync(path.join(fixture.library, 'alpha'), directory, { recursive: true });
  const agent = path.join(directory, 'agents/dude-pack-alpha-worker.agent.md');
  fs.writeFileSync(agent, fs.readFileSync(agent, 'utf8').replace('Fixture v1.', marker));
}
/** @param {ReturnType<typeof packFixture>} fixture */
const installedAgent = fixture => fs.readFileSync(path.join(fixture.root, '.github/agents/dude-pack-alpha-worker.agent.md'), 'utf8');
const UNUSABLE_SETTING = ".dude/metadata/bundle-manifest.md: packs_path must not contain a parent-traversal ('..') component";

test('096 T006 Canvas built-ins follow a nested packs_path: Local library and Bundle upstream read and name that folder, an install records it, and the default and former folders are never read', { timeout: 120_000 }, async t => {
  const fixture = packEngineFixture();
  const nested = path.join(fixture.root, 'resources', 'capabilities');
  copyAlpha(fixture, path.join(nested, 'alpha'), 'Nested v1.');
  // Decoys: the default folder keeps its own alpha, and the former library/packs offers another pack.
  fixture.catalog(['former'], path.join(fixture.root, 'library', 'packs'));
  const github = offlineGitHub(t, fixture);
  github.publish('acme/bundle', ['remote-only'], { folder: 'resources/capabilities' });
  writeBundleManifest(fixture, { source_repo: 'https://github.com/acme/bundle', source_ref: 'main', packs_path: './resources/capabilities/' });
  const f = await packHttpFixture(fixture);
  try {
    const body = await discover(f);
    const rows = sourceRows(body);
    const library = rows.get('Local library'), upstream = rows.get('Bundle upstream');
    assert.deepEqual([library.location, library.default, library.status, library.count], ['resources/capabilities', true, 'read', 1],
      'Local library names the selected folder, normalized, and reads only it');
    assert.deepEqual([upstream.repository, upstream.folder, upstream.status, upstream.count], ['https://github.com/acme/bundle', 'resources/capabilities', 'read', 1]);
    assert.deepEqual(availableRows(body), [['alpha', 'Local library'], ['remote-only', 'Bundle upstream']], 'no pack of packs or library/packs');
    const preview = await previewAlpha(f, 'install');
    const catalog = { type: 'local', location: fs.realpathSync(nested) };
    assert.deepEqual([preview.thirdParty, preview.preview.source], [false, catalog]);
    await applyPreview(f, preview);
    assert.match(installedAgent(fixture), /Nested v1\./, 'the selected catalog\'s copy, not the default folder\'s');
    const status = cmdStatus({ root: fixture.root });
    assert.deepEqual(status.ok && status.result.installed.alpha.source, catalog, 'a built-in install stays unmarked');
    const after = await plainRead(f);
    assert.equal(after.items.find(/** @param {any} item */ item => item.name === 'alpha').sourceKey, sourceRows(after).get('Local library').key);
  } finally { await f.close(); fixture.cleanup(); }
});

test('096 T006 saved sources are read as given: one pack named by its pack.md, a folder of packs, and a GitHub folder URL, and an install from one is recorded custom', { timeout: 120_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  // One pack, whose folder name is not its name; a folder of packs; a repository folder beside a pack at the root.
  const single = path.join(fixture.temporary, 'not-the-name');
  copyAlpha(fixture, single, 'Single v1.');
  const team = localSource(fixture, 'team-packs', ['ui', 'kit']);
  github.publish('acme/kits', ['zeta'], { folder: 'packs', files: { 'root-pack/pack.md': '---\nname: root-pack\ndescription: "Root"\n---\n' } });
  // An unmarked record at the folder's location follows the built-ins, so it is not that source's.
  fixture.profile({ kit: fixture.entry('kit', { type: 'local', location: fs.realpathSync(team) }) });
  const f = await packHttpFixture(fixture);
  try {
    const added = [];
    for (const [location, count] of /** @type {Array<[string, number]>} */ ([[single, 1], [team, 2], ['https://github.com/acme/kits/tree/main/packs', 1]])) {
      const response = await addSource(f, fixture, location);
      assert.equal(response.status, 200, `${location}: ${JSON.stringify(response.body)}`);
      assert.equal(/** @type {any} */ (response.body).count, count, location);
      added.push(/** @type {any} */ (response.body).key);
    }
    const saved = readPackSources(fixture.root);
    assert.deepEqual(saved.ok && saved.sources, [localEntry(single), localEntry(team),
      { type: 'remote', repository: 'https://github.com/acme/kits', ref: 'main', folder: 'packs' }], 'each location is saved as given');
    const body = await discover(f);
    const rows = sourceRows(body);
    assert.deepEqual(['not-the-name', 'team-packs', 'acme/kits/packs'].map(name => [rows.get(name)?.key, rows.get(name)?.status, rows.get(name)?.count]),
      [[added[0], 'read', 1], [added[1], 'read', 2], [added[2], 'read', 1]]);
    assert.deepEqual([rows.get('acme/kits/packs').repository, rows.get('acme/kits/packs').folder, rows.get('acme/kits/packs').ref],
      ['https://github.com/acme/kits', 'packs', 'main']);
    assert.deepEqual(availableRows(body).filter(([, source]) => source !== 'Local library'),
      [['alpha', 'not-the-name'], ['ui', 'team-packs'], ['zeta', 'acme/kits/packs']], 'the pack.md names a single pack; the repository root is not read');
    assert.deepEqual(body.items.filter(/** @param {any} item */ item => item.installed).map(/** @param {any} item */ item => [item.name, item.provenance]),
      [['kit', 'unlisted']], 'an unmarked record is never a saved source\'s');
    const preview = await previewAlpha(f, 'install', added[0]);
    const recorded = { type: 'local', location: fs.realpathSync(single), custom: true };
    assert.deepEqual([preview.thirdParty, preview.preview.source], [true, recorded]);
    await applyPreview(f, preview);
    assert.match(installedAgent(fixture), /Single v1\./);
    const status = cmdStatus({ root: fixture.root });
    assert.deepEqual(status.ok && status.result.installed.alpha.source, recorded, 'the pack is recorded custom, at the location read');
    const after = await plainRead(f);
    assert.equal(after.items.find(/** @param {any} item */ item => item.name === 'alpha').sourceKey, added[0]);
    // Once no saved source names its location, it still refreshes from that location alone, and as third-party.
    saveSources(fixture, [localEntry(team)]);
    const refresh = await previewAlpha(f, 'refresh');
    assert.deepEqual([refresh.thirdParty, refresh.preview.source], [true, recorded]);
  } finally { await f.close(); fixture.cleanup(); }
});

test('096 T006 a pack installed from a GitHub folder keeps its folder and tracked ref through the pinned apply and a later refresh, never Local library\'s same-name pack', { timeout: 120_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  const repository = publishAlpha(github, fixture, 'acme/kits', 'packs');
  const agent = path.join(repository.directory, 'packs/alpha/agents/dude-pack-alpha-worker.agent.md');
  /** Move main on with the agent's next version. @param {string} version */
  const move = version => {
    fs.writeFileSync(agent, fs.readFileSync(agent, 'utf8').replace(/Fixture v\d\./, `Fixture ${version}.`));
    repository.git('-c', 'user.email=fixture@example.test', '-c', 'user.name=Canvas Fixture', 'commit', '-qam', `move main to ${version}`);
    return repository.commit();
  };
  const entry = { ...remoteEntry('acme/kits'), folder: 'packs' };
  saveSources(fixture, [entry]);
  const f = await packHttpFixture(fixture);
  /** @param {string} commit */
  const recorded = commit => ({ type: 'remote', repository: 'https://github.com/acme/kits', requested_ref: 'main', resolved_commit: commit, custom: true, folder: 'packs' });
  try {
    const previewed = repository.commit();
    const install = await previewAlpha(f, 'install', sharedKey(fixture, entry));
    assert.deepEqual([install.thirdParty, install.preview.source], [true, recorded(previewed)]);
    const moved = move('v2');
    await applyPreview(f, install);
    let status = cmdStatus({ root: fixture.root });
    assert.deepEqual(status.ok && status.result.installed.alpha.source, recorded(previewed), 'the previewed commit, still tracking main at packs');
    assert.match(installedAgent(fixture), /Fixture v1\./);
    // Local library has an alpha too; the refresh reads the recorded folder at its tracked ref, now moved.
    const refresh = await previewAlpha(f, 'refresh');
    assert.deepEqual([refresh.thirdParty, refresh.preview.source], [true, recorded(moved)]);
    move('v3');
    await applyPreview(f, refresh);
    status = cmdStatus({ root: fixture.root });
    assert.deepEqual(status.ok && status.result.installed.alpha.source, recorded(moved), 'a refresh keeps the folder and the tracked ref');
    assert.match(installedAgent(fixture), /Fixture v2\./, 'the refresh preview\'s commit, never Local library\'s copy');
  } finally { await f.close(); fixture.cleanup(); }
});

test('096 T006 an unusable packs_path is shown exactly as written on both built-ins, and every read and pack action refuses it rather than use a default', { timeout: 60_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('acme/bundle', ['alpha'], { folder: 'packs' });
  saveSources(fixture, [localEntry(localSource(fixture, 'team-packs', ['ui']))]);
  writeBundleManifest(fixture, { source_repo: 'https://github.com/acme/bundle', source_ref: 'main', packs_path: '../x' });
  const f = await packHttpFixture(fixture);
  try {
    const plain = sourceRows(await plainRead(f));
    assert.deepEqual([plain.get('Local library').location, plain.get('Local library').default, plain.get('Bundle upstream').folder],
      ['../x', true, '../x'], 'never packs, and never a normalized value');
    const body = await discover(f);
    for (const [name, row] of sourceRows(body)) {
      assert.deepEqual([row.status, row.message], ['unavailable', UNUSABLE_SETTING], name);
    }
    assert.deepEqual([body.coverage.catalog.state, body.items], ['unavailable', []]);
    const preview = await postAction(f, { op: 'preview', operation: 'install', name: 'alpha' });
    assert.deepEqual([/** @type {any} */ (preview.body).token, /** @type {any} */ (preview.body).message], [null, UNUSABLE_SETTING]);
  } finally { await f.close(); fixture.cleanup(); }
});

test('096 T006 a bundle manifest whose JSON cannot be read lists neither built-in, and Reload reports its refusal, never an empty catalog', { timeout: 60_000 }, async () => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const manifest = path.join(fixture.root, '.dude/metadata/bundle-manifest.md');
  const malformed = '.dude/metadata/bundle-manifest.md JSON is malformed, so packs_path cannot be read';
  const f = await packHttpFixture(fixture);
  try {
    for (const [content, message] of [
      ['# Bundle Manifest\n\n```json\n{ "packs_path": "packs",\n```\n', malformed],
      ['# Bundle Manifest\n\n```json\n["packs"]\n```\n', malformed],
      ['# Bundle Manifest\n\nNo fenced JSON.\n', '.dude/metadata/bundle-manifest.md has no fenced JSON block to read packs_path from'],
    ]) {
      fs.writeFileSync(manifest, content);
      const body = await discover(f);
      assert.deepEqual(body.sources.items, [], 'no built-in is listed at a default or guessed folder');
      assert.deepEqual([body.coverage.catalog, body.catalog, body.items], [{ state: 'unavailable', reason: 'catalog_unavailable', message }, null, []],
        'the configuration refusal, not a confirmed empty catalog, and nothing offered from the existing packs folder');
    }
  } finally { await f.close(); fixture.cleanup(); }
});

test('096 T006 a manifest-only change after a preview makes its apply stale, writing nothing, and a fresh preview reads the current packs_path', { timeout: 120_000 }, async () => {
  const fixture = packEngineFixture();
  const nested = path.join(fixture.root, 'resources', 'capabilities');
  copyAlpha(fixture, path.join(nested, 'alpha'), 'Nested v1.');
  writeBundleManifest(fixture, { packs_path: 'packs' });
  const f = await packHttpFixture(fixture);
  try {
    const preview = await previewAlpha(f, 'install');
    assert.deepEqual(preview.preview.source, { type: 'local', location: fs.realpathSync(fixture.library) });
    writeBundleManifest(fixture, { packs_path: 'resources/capabilities' });
    const before = snapshotFiles(fixture.root);
    const applied = await postAction(f, { op: 'apply', token: preview.token });
    assert.deepEqual([applied.status, applied.body], [409, { error: 'changed' }]);
    assert.deepEqual(snapshotFiles(fixture.root), before, 'no pack, profile or other file changed');
    const fresh = await previewAlpha(f, 'install');
    assert.deepEqual(fresh.preview.source, { type: 'local', location: fs.realpathSync(nested) });
  } finally { await f.close(); fixture.cleanup(); }
});

/*
 * 085 App theme and 072 update checks: the per-user Canvas preferences, one
 * document of two choices. Each case owns its preference home, so no case
 * reads or writes the real user's choices.
 */
const PREFERENCES_ROUTE = '/api/canvas-preferences';
const PREFERENCE_PARTS = Object.freeze(['extensions', 'dude', 'artifacts', 'canvas-preferences.json']);
const PREFERENCE_UNREADABLE = Object.freeze({ status: 503, body: { error: 'preference_unreadable' } });
const PREFERENCE_WRITE_FAILED = Object.freeze({ status: 500, body: { error: 'preference_write_failed' } });
const DEFAULT_PREFERENCES = Object.freeze({
  followAppTheme: false,
  checkForUpdatesOnSessionStart: true,
  theme: /** @type {'clearline' | 'dude' | 'strata'} */ ('clearline'),
  mode: /** @type {'light' | 'dark' | 'system'} */ ('light'),
  density: /** @type {'comfortable' | 'compact'} */ ('comfortable'),
  textScale: /** @type {13 | 14 | 15 | 16} */ (14),
  fontSource: /** @type {'system' | 'theme'} */ ('system'),
});
/**
 * Complete 7-key preference object in deterministic key order.
 * @param {boolean} [followAppTheme]
 * @param {boolean} [checkForUpdatesOnSessionStart]
 * @param {Partial<Pick<typeof DEFAULT_PREFERENCES, 'theme' | 'mode' | 'density' | 'textScale' | 'fontSource'>>} [appearance]
 */
const preferenceBody = (followAppTheme = false, checkForUpdatesOnSessionStart = true, appearance = {}) => ({
  followAppTheme,
  checkForUpdatesOnSessionStart,
  theme: appearance.theme ?? DEFAULT_PREFERENCES.theme,
  mode: appearance.mode ?? DEFAULT_PREFERENCES.mode,
  density: appearance.density ?? DEFAULT_PREFERENCES.density,
  textScale: appearance.textScale ?? DEFAULT_PREFERENCES.textScale,
  fontSource: appearance.fontSource ?? DEFAULT_PREFERENCES.fontSource,
});
/**
 * @param {boolean} [followAppTheme]
 * @param {boolean} [checkForUpdatesOnSessionStart]
 * @param {Partial<Pick<typeof DEFAULT_PREFERENCES, 'theme' | 'mode' | 'density' | 'textScale' | 'fontSource'>>} [appearance]
 */
const preferenceOf = (followAppTheme = false, checkForUpdatesOnSessionStart = true, appearance = {}) => (
  { status: 200, body: preferenceBody(followAppTheme, checkForUpdatesOnSessionStart, appearance) });
/**
 * The complete stored 7-key document.
 * @param {boolean} [followAppTheme]
 * @param {boolean} [checkForUpdatesOnSessionStart]
 * @param {Partial<Pick<typeof DEFAULT_PREFERENCES, 'theme' | 'mode' | 'density' | 'textScale' | 'fontSource'>>} [appearance]
 */
const preferenceDocument = (followAppTheme = false, checkForUpdatesOnSessionStart = true, appearance = {}) => (
  JSON.stringify(preferenceBody(followAppTheme, checkForUpdatesOnSessionStart, appearance)));
/**
 * Each case's fixture folder is owned and project-relative: a uniquely named
 * folder at the repository root, outside the src, .github, .dude, scripts,
 * packs and docs trees that builds, projections, lint and other tests read.
 */
const PREFERENCE_FIXTURE_PREFIX = fileURLToPath(new URL('../../../.dude-canvas-test-085-', import.meta.url));

/**
 * Give one case its own preference home. COPILOT_HOME names a folder that does
 * not exist yet, so a case can show exactly what a read or a save creates.
 * Teardown restores the variable and removes the folder.
 * @param {import('node:test').TestContext} t
 */
function preferenceHome(t) {
  const temporary = fs.mkdtempSync(PREFERENCE_FIXTURE_PREFIX);
  const home = path.join(temporary, 'copilot-home');
  const previous = process.env.COPILOT_HOME;
  process.env.COPILOT_HOME = home;
  t.after(() => {
    if (previous === undefined) delete process.env.COPILOT_HOME;
    else process.env.COPILOT_HOME = previous;
    fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  });
  return { temporary, home, file: path.join(home, ...PREFERENCE_PARTS) };
}

/**
 * One preference request through `fetch`: a read, or a save from the
 * instance's own origin. Every answer is uncached JSON.
 * @param {{ url: string }} instance @param {unknown} [body] a save's body; a string is sent as is
 * @returns {Promise<{ status: number, body: unknown }>}
 */
async function preferenceRoute(instance, body) {
  const response = await call(instance.url, { path: PREFERENCES_ROUTE, ...(body === undefined ? {} : {
    method: 'POST',
    headers: { origin: new URL(instance.url).origin, 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }) });
  assert.equal(response.headers.get('cache-control'), 'no-store', 'a preference answer is never cached');
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
  return { status: response.status, body: await response.json() };
}

test('085 App theme: an absent preference reads as off and creates nothing', async t => {
  const { temporary, file } = preferenceHome(t);
  const instance = await openInstance('app-theme-absent', () => {});
  try {
    assert.deepEqual(await preferenceRoute(instance), preferenceOf(false, true), 'appearance off, update checks on');
    assert.deepEqual(fs.readdirSync(temporary), [], 'a read creates no home, folder or file');
    // An existing but empty artifacts folder still holds no saved choice.
    fs.mkdirSync(path.dirname(file), { recursive: true });
    assert.deepEqual(await preferenceRoute(instance), preferenceOf(false, true));
    assert.deepEqual(fs.readdirSync(path.dirname(file)), []);
  } finally {
    await closeInstance('app-theme-absent');
  }
});

test('085 App theme: one saved choice is shared by project servers on distinct ports and outlives a restart', async t => {
  const { temporary, home, file } = preferenceHome(t);
  const roots = ['alpha', 'beta'].map(name => {
    const root = path.join(temporary, name);
    writeDraft(root, '001', name);
    return root;
  });
  const before = roots.map(root => snapshotFiles(root));
  /** @param {number} index */
  const open = index => openInstance(`app-theme-project-${index}`, () => {}, Object.freeze({ complete: true }), { root: roots[index] });
  try {
    let [alpha, beta] = [await open(0), await open(1)];
    assert.notEqual(new URL(alpha.url).origin, new URL(beta.url).origin);
    assert.deepEqual(await preferenceRoute(alpha, { followAppTheme: true }), preferenceOf(true), 'a save answers the saved document');
    assert.equal(fs.readFileSync(file, 'utf8'), preferenceDocument(true));
    assert.deepEqual(await preferenceRoute(beta), preferenceOf(true), 'the other project reads the same choice');
    assert.deepEqual(await preferenceRoute(beta, { followAppTheme: false }), preferenceOf(false));
    assert.equal(fs.readFileSync(file, 'utf8'), preferenceDocument(false));
    assert.deepEqual(await preferenceRoute(alpha), preferenceOf(false));
    // The file alone is the authority: no server keeps its own copy.
    fs.writeFileSync(file, '{"followAppTheme":true}');
    assert.deepEqual(await preferenceRoute(alpha), preferenceOf(true));

    // Both Canvases restart on new servers and read the saved choice.
    await closeInstance('app-theme-project-0');
    await closeInstance('app-theme-project-1');
    [alpha, beta] = [await open(0), await open(1)];
    assert.deepEqual(await preferenceRoute(alpha), preferenceOf(true));
    assert.deepEqual(await preferenceRoute(beta), preferenceOf(true));
    assert.deepEqual(await preferenceRoute(beta, { followAppTheme: false }), preferenceOf(false));
    assert.deepEqual(await preferenceRoute(alpha), preferenceOf(false));

    assert.deepEqual(snapshotFiles(home), new Map([[path.join(...PREFERENCE_PARTS), Buffer.from(preferenceDocument(false))]]),
      'the home holds only the preference: no extension entrypoint, package or staging file');
    assert.deepEqual(roots.map(root => snapshotFiles(root)), before, 'no project is written');
  } finally {
    await closeInstance('app-theme-project-0');
    await closeInstance('app-theme-project-1');
  }
});

test('085 App theme: malformed or unreadable storage is a read error, never off and never repaired', async t => {
  const { file } = preferenceHome(t);
  const artifacts = path.dirname(file);
  fs.mkdirSync(artifacts, { recursive: true });
  const instance = await openInstance('app-theme-unreadable', () => {});
  try {
    for (const stored of ['', ' ', 'not json', '{"followAppTheme":true', '{"followAppTheme":true}}', 'null', 'false',
      '[]', '"off"', '{}', '[{"followAppTheme":true}]', '{"followAppTheme":"true"}', '{"followAppTheme":1}',
      '{"followAppTheme":0}', '{"followAppTheme":null}', '{"FollowAppTheme":true}', '{"followAppTheme":true,"theme":"dark"}',
      '{"followAppTheme":false,"root":"/elsewhere"}', '{"followAppTheme":true,"__proto__":{}}',
      // 072: the update-check choice alone, a wrong type, a third key, and the right keys in another case.
      '{"checkForUpdatesOnSessionStart":false}', '{"followAppTheme":true,"checkForUpdatesOnSessionStart":"false"}',
      '{"followAppTheme":true,"checkForUpdatesOnSessionStart":null}', '{"followAppTheme":"false","checkForUpdatesOnSessionStart":true}',
      '{"followAppTheme":true,"checkForUpdatesOnSessionStart":true,"skipVersion":"v1.13.0"}',
      '{"followAppTheme":true,"CheckForUpdatesOnSessionStart":true}', '{"followAppTheme":true,"checkForUpdates":true}']) {
      fs.writeFileSync(file, stored);
      assert.deepEqual(await preferenceRoute(instance), PREFERENCE_UNREADABLE, `stored ${JSON.stringify(stored)}`);
      assert.equal(fs.readFileSync(file, 'utf8'), stored, 'a read never repairs the stored bytes');
      assert.deepEqual(fs.readdirSync(artifacts), ['canvas-preferences.json']);
    }
    // Insignificant JSON whitespace is the same document, in either accepted form.
    fs.writeFileSync(file, '{ "followAppTheme": true }\n');
    assert.deepEqual(await preferenceRoute(instance), preferenceOf(true, true));
    fs.writeFileSync(file, '{ "checkForUpdatesOnSessionStart": false, "followAppTheme": true }\n');
    assert.deepEqual(await preferenceRoute(instance), preferenceOf(true, false));

    fs.rmSync(file);
    fs.mkdirSync(file);
    assert.deepEqual(await preferenceRoute(instance), PREFERENCE_UNREADABLE, 'a folder where the file belongs');
    assert.equal(fs.statSync(file).isDirectory(), true);
    fs.rmdirSync(file);

    fs.writeFileSync(file, '{"followAppTheme":true}');
    const readFile = fs.promises.readFile;
    let denied = 0;
    const unreadable = t.mock.method(fs.promises, 'readFile', /** @this {any} */ async function (target, ...rest) {
      if (path.resolve(String(target)) !== file) return readFile.call(this, target, ...rest);
      denied += 1;
      throw Object.assign(new Error(`EACCES: permission denied, open '${target}'`),
        { code: 'EACCES', errno: -13, syscall: 'open', path: String(target) });
    });
    assert.deepEqual(await preferenceRoute(instance), PREFERENCE_UNREADABLE, 'a refused permission');
    assert.equal(denied, 1, 'the refusal came from the actual preference read');
    // 072: a save over a document it cannot read is refused, and writes nothing.
    assert.deepEqual(await preferenceRoute(instance, { checkForUpdatesOnSessionStart: false }), PREFERENCE_UNREADABLE);
    assert.equal(denied, 2, 'the save read the document first');
    unreadable.mock.restore();
    assert.equal(fs.readFileSync(file, 'utf8'), '{"followAppTheme":true}');
    assert.deepEqual(await preferenceRoute(instance), preferenceOf(true), 'the readable preference reads again');

    // 072: a save never replaces damaged storage: it would lose the other choice. Neither switch saves until Retry reads.
    for (const body of [{ followAppTheme: false }, { checkForUpdatesOnSessionStart: false }]) {
      fs.writeFileSync(file, 'not json');
      assert.deepEqual(await preferenceRoute(instance, body), PREFERENCE_UNREADABLE, JSON.stringify(body));
      assert.equal(fs.readFileSync(file, 'utf8'), 'not json', 'the damaged bytes are left as they are');
      assert.deepEqual(fs.readdirSync(artifacts), ['canvas-preferences.json'], 'no staging file was written');
    }
  } finally {
    t.mock.restoreAll();
    await closeInstance('app-theme-unreadable');
  }
});

test('085 App theme: a save that cannot be written fails and leaves the previous preference intact', async t => {
  const { temporary, file } = preferenceHome(t);
  const artifacts = path.dirname(file);
  const instance = await openInstance('app-theme-unwritable', () => {});
  try {
    assert.deepEqual(await preferenceRoute(instance, { followAppTheme: true }), preferenceOf(true));
    for (const [method, code] of [['writeFile', 'ENOSPC'], ['rename', 'EACCES']]) {
      const original = /** @type {any} */ (fs.promises)[method];
      let refused = 0;
      const refusal = t.mock.method(fs.promises, /** @type {any} */ (method), /** @this {any} */ async function (target, ...rest) {
        if (path.dirname(path.resolve(String(target))) !== artifacts) return original.call(this, target, ...rest);
        refused += 1;
        // A full disk can leave part of the staging file behind.
        if (method === 'writeFile') await original.call(this, target, '{"followApp');
        throw Object.assign(new Error(`${code}: ${method} refused '${target}'`), { code });
      });
      assert.deepEqual(await preferenceRoute(instance, { followAppTheme: false }), PREFERENCE_WRITE_FAILED, method);
      refusal.mock.restore();
      assert.equal(refused, 1, `the refusal came from the actual ${method}`);
      assert.equal(fs.readFileSync(file, 'utf8'), preferenceDocument(true), 'the previous document is intact');
      assert.deepEqual(fs.readdirSync(artifacts), ['canvas-preferences.json'], 'no staging file is left behind');
      assert.deepEqual(await preferenceRoute(instance), preferenceOf(true));
    }

    // A real refusal: a file stands where the home's folders must be made. The
    // save reads first, as the system reports it: Windows calls the path missing,
    // so the save fails to make its folder; elsewhere the read itself fails, so
    // the save is refused. Either way nothing is written.
    const blocker = path.join(temporary, 'blocker');
    fs.writeFileSync(blocker, 'not a folder');
    process.env.COPILOT_HOME = path.join(blocker, 'copilot-home');
    const read = await preferenceRoute(instance);
    assert.ok([JSON.stringify(preferenceOf(false)), JSON.stringify(PREFERENCE_UNREADABLE)].includes(JSON.stringify(read)), JSON.stringify(read));
    assert.deepEqual(await preferenceRoute(instance, { followAppTheme: true }),
      read.status === 200 ? PREFERENCE_WRITE_FAILED : PREFERENCE_UNREADABLE, 'an unwritable home');
    assert.equal(fs.readFileSync(blocker, 'utf8'), 'not a folder');
  } finally {
    t.mock.restoreAll();
    await closeInstance('app-theme-unwritable');
  }
});

test('085 App theme: simultaneous saves through two servers leave one complete document', async t => {
  const { file } = preferenceHome(t);
  try {
    const servers = [await openInstance('app-theme-race-0', () => {}), await openInstance('app-theme-race-1', () => {})];
    const choices = [true, false, true, false, false, true, false, true];
    const outcomes = await Promise.allSettled(choices.map((followAppTheme, index) =>
      preferenceRoute(servers[index % 2], { followAppTheme })));
    /** @type {boolean[]} */
    const saved = [];
    outcomes.forEach((outcome, index) => {
      if (outcome.status === 'rejected') throw outcome.reason;
      // One process saves one at a time (072), so no rename races another
      // here; a failure would still report itself instead of a success.
      if (outcome.value.status === 200) saved.push(choices[index]);
      assert.deepEqual(outcome.value, outcome.value.status === 200 ? preferenceOf(choices[index]) : PREFERENCE_WRITE_FAILED);
    });
    assert.ok(saved.length > 0, 'at least one save completed');
    const stored = fs.readFileSync(file, 'utf8');
    assert.ok([preferenceDocument(true), preferenceDocument(false)].includes(stored), `one complete document: ${stored}`);
    const final = JSON.parse(stored).followAppTheme;
    assert.ok(saved.includes(final), 'the document is one completed save');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['canvas-preferences.json'], 'no staging file is left behind');
    for (const server of servers) assert.deepEqual(await preferenceRoute(server), preferenceOf(final));
    t.diagnostic(`simultaneous saves: ${saved.length} completed, ${choices.length - saved.length} refused, ${final} kept`);
  } finally {
    await closeInstance('app-theme-race-0');
    await closeInstance('app-theme-race-1');
  }
});

test('085 App theme: Host, Origin, same-origin save, exact route and closed body guards refuse before any read or write', async t => {
  const { temporary, home, file } = preferenceHome(t);
  const root = path.join(temporary, 'project');
  writeDraft(root, '001', 'project');
  const before = snapshotFiles(root);
  // A joined provider enables the opaque Review exception on this instance. It
  // has nothing else, so any provider call from these routes would fail them.
  const provider = /** @type {any} */ ({
    matchesRoot: (/** @type {string} */ candidate) => path.resolve(candidate) === path.resolve(root),
    subscribe: () => () => {},
  });
  const instance = await openInstance('app-theme-guards', () => {}, Object.freeze({ complete: true }), { root }, provider);
  const { host, origin, port } = new URL(instance.url);
  const readFile = fs.promises.readFile;
  let reads = 0;
  t.mock.method(fs.promises, 'readFile', /** @this {any} */ async function (target, ...rest) {
    if (path.resolve(String(target)) === file) reads += 1;
    return readFile.call(this, target, ...rest);
  });
  const json = { host, origin, 'content-type': 'application/json' };
  const valid = JSON.stringify({ followAppTheme: true });
  /** @param {string | Buffer} body @param {Record<string, string>} [headers] */
  const save = (body, headers = json) => ({ path: PREFERENCES_ROUTE, method: 'POST', headers, body });
  /** @param {Parameters<typeof rawJson>[1]} request @param {number} status @param {unknown} body */
  const expectAnswer = async (request, status, body) => {
    const label = `${request?.method ?? 'GET'} ${request?.path} ${JSON.stringify(request?.headers)} ${String(request?.body ?? '').slice(0, 40)}`;
    let answer;
    try { answer = await rawJson(instance.server, request); }
    catch (error) { throw new Error(`Preference HTTP case failed: ${label}`, { cause: error }); }
    assert.deepEqual(answer, { status, body }, label);
  };
  const notFound = { error: 'Not found.' };
  const invalid = { error: 'invalid_input' };
  try {
    assert.equal(await rawStatus(instance.server, { path: '/review/engine.mjs', headers: { host, origin: 'null' } }), 200,
      'the opaque Review exception is live for its own static module');
    for (const headers of [
      { host, origin: 'null' }, { host, origin: 'https://evil.example' },
      { host, origin: `http://127.0.0.1:${Number(port) + 1}` }, { host, origin: `http://localhost:${port}` },
      { host, 'sec-fetch-site': 'cross-site' }, { host, 'sec-fetch-site': 'same-site' },
      { host: 'evil.example.com' }, { host: `localhost:${port}` }, { host: `[::1]:${port}` },
    ]) {
      const refused = { error: 'Cross-origin requests are not allowed.' };
      await expectAnswer({ path: PREFERENCES_ROUTE, headers }, 403, refused);
      await expectAnswer(save(valid, { ...headers, 'content-type': 'application/json' }), 403, refused);
    }
    // A save names this instance's own origin; fetch metadata alone is not enough.
    for (const headers of [{ host }, { host, 'sec-fetch-site': 'same-origin' }]) {
      await expectAnswer(save(valid, { ...headers, 'content-type': 'application/json' }), 403, { error: 'Same-origin action required.' });
    }
    for (const suffix of ['?', '?root=elsewhere', '?path=../canvas-preferences.json', '?followAppTheme=true',
      '/', '/extra', '.json', '#fragment', '/../canvas-preferences']) {
      await expectAnswer({ path: `${PREFERENCES_ROUTE}${suffix}`, headers: { host } }, 404, notFound);
      await expectAnswer({ ...save(valid), path: `${PREFERENCES_ROUTE}${suffix}` }, 404, notFound);
    }
    for (const alias of ['/api/Canvas-Preferences', '/API/canvas-preferences', '/api//canvas-preferences',
      '/api/%63anvas-preferences', '/api/x/../canvas-preferences', '/canvas-preferences', '/api/preferences']) {
      await expectAnswer({ ...save(valid), path: alias }, 404, notFound);
    }
    for (const method of ['PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      await expectAnswer({ path: PREFERENCES_ROUTE, method, headers: json }, 404, notFound);
    }
    assert.equal(await rawStatus(instance.server, { path: PREFERENCES_ROUTE, method: 'HEAD', headers: { host } }), 404);
    // A read takes no body.
    await expectAnswer({ path: PREFERENCES_ROUTE, headers: { host, 'content-length': '2' }, body: '{}' }, 400, invalid);
    await expectAnswer({ path: PREFERENCES_ROUTE, headers: { host, 'transfer-encoding': 'chunked' }, body: '{}' }, 400, invalid);
    // A save is JSON holding exactly one known boolean: no root, path, home or other field, and not both choices.
    await expectAnswer(save(valid, { ...json, 'content-type': 'text/plain' }), 415, { error: 'JSON action required.' });
    await expectAnswer(save(valid, { host, origin }), 415, { error: 'JSON action required.' });
    for (const body of ['', '{invalid', 'followAppTheme=true', Buffer.from([0xc3, 0x28]), 'true', 'null', '[]', '"on"', '{}',
      '[{"followAppTheme":true}]', ...['"true"', '1', '0', 'null', '[]', '{}'].map(value => `{"followAppTheme":${value}}`),
      ...['"false"', '0', 'null', '{}'].map(value => `{"checkForUpdatesOnSessionStart":${value}}`),
      JSON.stringify({ followAppTheme: true, checkForUpdatesOnSessionStart: true }),
      JSON.stringify({ checkForUpdates: false }), JSON.stringify({ CheckForUpdatesOnSessionStart: false }),
      ...['root', 'path', 'file', 'home', 'copilotHome', 'COPILOT_HOME', 'location', 'destination', 'workspace', 'theme']
        .flatMap(key => [JSON.stringify({ followAppTheme: true, [key]: '/elsewhere' }),
          JSON.stringify({ checkForUpdatesOnSessionStart: false, [key]: '/elsewhere' })]),
      JSON.stringify({ root: '/elsewhere' })]) {
      await expectAnswer(save(body), 400, invalid);
    }
    // The server's own body limit, refused before or while the body is read.
    await expectAnswer(save('x'.repeat(4 * 1024 + 1)), 413, invalid);
    const padded = JSON.stringify({ followAppTheme: true, pad: 'x'.repeat(4 * 1024) });
    await expectAnswer(save(padded, { ...json, 'content-length': String(Buffer.byteLength(padded)) }), 413, invalid);

    assert.equal(reads, 0, 'no refused request read the preference');
    assert.equal(fs.existsSync(home), false, 'no refused request saved anything');
    const defaults = preferenceBody(false, true);
    await expectAnswer({ path: PREFERENCES_ROUTE, headers: { host, origin } }, 200, defaults);
    await expectAnswer({ path: PREFERENCES_ROUTE, headers: { host, 'sec-fetch-site': 'same-origin' } }, 200, defaults);
    assert.equal(reads, 2, "the renderer's own reads are served");
    await expectAnswer(save(valid, { ...json, 'content-type': 'application/json; charset=utf-8' }), 200,
      preferenceBody(true, true));
    assert.equal(fs.readFileSync(file, 'utf8'), preferenceDocument(true), 'the exact save is admitted');
    await expectAnswer(save(JSON.stringify({ checkForUpdatesOnSessionStart: false })), 200,
      preferenceBody(true, false));
    assert.equal(fs.readFileSync(file, 'utf8'), preferenceDocument(true, false), 'the other choice is kept');
    assert.deepEqual(snapshotFiles(root), before, 'no project is written');
  } finally {
    t.mock.restoreAll();
    await closeInstance('app-theme-guards');
  }
});

test('085 App theme: without COPILOT_HOME the preference is in the user home .copilot folder', async t => {
  const home = fs.mkdtempSync(PREFERENCE_FIXTURE_PREFIX);
  const saved = Object.fromEntries(['COPILOT_HOME', 'HOME', 'USERPROFILE'].map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  });
  delete process.env.COPILOT_HOME;
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  // This case owns the fallback home before any request can read or save a preference.
  assert.equal(os.homedir(), home);
  const instance = await openInstance('app-theme-fallback', () => {});
  try {
    assert.deepEqual(await preferenceRoute(instance), preferenceOf(false));
    assert.deepEqual(fs.readdirSync(home), [], 'a read creates nothing');
    assert.deepEqual(await preferenceRoute(instance, { followAppTheme: true }), preferenceOf(true));
    assert.deepEqual(snapshotFiles(home),
      new Map([[path.join('.copilot', ...PREFERENCE_PARTS), Buffer.from(preferenceDocument(true))]]));
    assert.deepEqual(await preferenceRoute(instance), preferenceOf(true));
    // The page the next Canvas opens with bootstraps the same choice from that home.
    assert.equal(await (await call(instance.url)).text(), servedPage({ followAppTheme: true }));
  } finally {
    await closeInstance('app-theme-fallback');
  }
});

/**
 * 085 App theme: the page itself carries the saved choice, so the first
 * render and the page background use it without a later read.
 * @param {{ url: string }} instance
 */
async function servedBootstrap(instance) {
  const response = await call(instance.url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(response.headers.get('cache-control'), 'no-store', 'the page and its choice are never cached');
  return response.text();
}

test('085 App theme: serving / bootstraps the saved choice and a closed read-error code, never stored text or a path', async t => {
  const { temporary, home, file } = preferenceHome(t);
  const instance = await openInstance('app-theme-bootstrap', () => {});
  const shippedApp = fs.readFileSync(new URL('./ui/assets/app.js', import.meta.url));
  const shippedCss = fs.readFileSync(new URL('./ui/assets/app.css', import.meta.url));
  try {
    // Nothing saved: off, and serving the page creates nothing.
    assert.equal(await servedBootstrap(instance), servedPage());
    assert.deepEqual(fs.readdirSync(temporary), [], 'serving the page creates no home, folder or file');

    // A saved choice, on and then off, through the route the switch uses.
    assert.deepEqual(await preferenceRoute(instance, { followAppTheme: true }), preferenceOf(true));
    assert.equal(await servedBootstrap(instance), servedPage({ followAppTheme: true }));
    assert.deepEqual(await preferenceRoute(instance, { followAppTheme: false }), preferenceOf(false));
    assert.equal(await servedBootstrap(instance), servedPage({ followAppTheme: false }));
    // The file alone is the authority, read for every page.
    fs.writeFileSync(file, '{"followAppTheme":true}');
    assert.equal(await servedBootstrap(instance), servedPage({ followAppTheme: true }));

    // Unreadable storage serves the page off with the closed code: never the stored text, never a path.
    const unread = servedPage({ preferenceError: 'preference_unreadable' });
    for (const stored of ['not json', '{"followAppTheme":true,"root":"C:/secret-085/project"}', '{"followAppTheme":"true"}',
      '{"followAppTheme":true,"theme":"</script><script>secret-085</script>"}']) {
      fs.writeFileSync(file, stored);
      const body = await servedBootstrap(instance);
      assert.equal(body, unread, `stored ${JSON.stringify(stored)}`);
      assert.equal(body.includes('secret-085'), false, 'no stored text reaches the page');
      assert.equal(fs.readFileSync(file, 'utf8'), stored, 'serving the page never repairs the stored bytes');
    }
    fs.rmSync(file);
    fs.mkdirSync(file);
    const folder = await servedBootstrap(instance);
    assert.equal(folder, unread, 'a folder where the file belongs');
    for (const location of [home, temporary, file]) {
      for (const spelling of [location, JSON.stringify(location).slice(1, -1), location.replaceAll('\\', '/')]) {
        assert.equal(folder.includes(spelling), false, 'no preference location reaches the page');
      }
    }
    fs.rmdirSync(file);
    assert.equal(await servedBootstrap(instance), servedPage(), 'removed again: off, with no error');

    // The bootstrap is the only difference: every other asset is the shipped bytes.
    const app = await call(instance.url, { path: '/assets/app.js' });
    assert.deepEqual(Buffer.from(await app.arrayBuffer()), shippedApp);
    const css = await call(instance.url, { path: '/assets/app.css' });
    assert.equal(css.headers.get('content-type'), 'text/css; charset=utf-8');
    assert.deepEqual(Buffer.from(await css.arrayBuffer()), shippedCss);
  } finally {
    await closeInstance('app-theme-bootstrap');
  }
});

test('085 App theme: project servers on distinct ports bootstrap one saved choice, and so do restarted ones', async t => {
  const { temporary } = preferenceHome(t);
  const roots = ['alpha', 'beta'].map(name => {
    const root = path.join(temporary, name);
    writeDraft(root, '001', name);
    return root;
  });
  const before = roots.map(root => snapshotFiles(root));
  /** @param {number} index */
  const open = index => openInstance(`app-theme-page-${index}`, () => {}, Object.freeze({ complete: true }), { root: roots[index] });
  try {
    let [alpha, beta] = [await open(0), await open(1)];
    assert.notEqual(new URL(alpha.url).origin, new URL(beta.url).origin);
    assert.deepEqual(await Promise.all([alpha, beta].map(servedBootstrap)), [servedPage(), servedPage()]);
    assert.deepEqual(await preferenceRoute(alpha, { followAppTheme: true }), preferenceOf(true));
    assert.equal(await servedBootstrap(beta), servedPage({ followAppTheme: true }), 'the other project opens with the choice');

    await closeInstance('app-theme-page-0');
    await closeInstance('app-theme-page-1');
    [alpha, beta] = [await open(0), await open(1)];
    assert.deepEqual(await Promise.all([alpha, beta].map(servedBootstrap)),
      [servedPage({ followAppTheme: true }), servedPage({ followAppTheme: true })], 'restarted Canvases open with it too');
    assert.deepEqual(await preferenceRoute(beta, { followAppTheme: false }), preferenceOf(false));
    assert.equal(await servedBootstrap(alpha), servedPage({ followAppTheme: false }));
    assert.deepEqual(roots.map(root => snapshotFiles(root)), before, 'no project is written');
  } finally {
    await closeInstance('app-theme-page-0');
    await closeInstance('app-theme-page-1');
  }
});

/*
 * 089 Preferences: 7-key appearance preference storage, legacy 1-key and
 * shipped 2-key backward-compatible reads, single-key atomic patches across
 * projects/restarts/concurrency, closed input guards, non-destructive
 * preference_unreadable refusal, and zero-flash HTML bootstrap attributes.
 */
const PREFERENCE_KEY_ORDER = Object.freeze([
  'followAppTheme',
  'checkForUpdatesOnSessionStart',
  'theme',
  'mode',
  'density',
  'textScale',
  'fontSource',
]);

test('089 Preferences: absent file returns all 7 Clearline light defaults without creating file or directory', async t => {
  const { temporary } = preferenceHome(t);
  const instance = await openInstance('pref-089-absent', () => {});
  try {
    const answer = await preferenceRoute(instance);
    assert.deepEqual(answer, preferenceOf(false, true, {
      theme: 'clearline',
      mode: 'light',
      density: 'comfortable',
      textScale: 14,
      fontSource: 'system',
    }));
    assert.deepEqual(Object.keys(/** @type {Record<string, unknown>} */ (answer.body)), PREFERENCE_KEY_ORDER,
      'keys are returned in deterministic schema order');
    assert.equal(await servedBootstrap(instance), servedPage());
    assert.deepEqual(fs.readdirSync(temporary), [], 'absent reads create neither COPILOT_HOME nor preference file');
  } finally {
    await closeInstance('pref-089-absent');
  }
});

test('089 Preferences: legacy 1-key and shipped 2-key files fill defaults on read with zero disk writes', async t => {
  const { file } = preferenceHome(t);
  const artifacts = path.dirname(file);
  fs.mkdirSync(artifacts, { recursive: true });
  const instance = await openInstance('pref-089-legacy', () => {});
  try {
    const cases = [
      {
        label: 'legacy 1-key',
        raw: '{"followAppTheme":true}',
        expected: preferenceBody(true, true),
      },
      {
        label: 'shipped 2-key',
        raw: '{"followAppTheme":true,"checkForUpdatesOnSessionStart":false}',
        expected: preferenceBody(true, false),
      },
      {
        label: 'shipped 2-key reversed with whitespace',
        raw: '{ "checkForUpdatesOnSessionStart": false, "followAppTheme": false }\n',
        expected: preferenceBody(false, false),
      },
      {
        label: 'complete 7-key non-canonical key order',
        raw: JSON.stringify({
          fontSource: 'theme',
          textScale: 16,
          density: 'compact',
          mode: 'dark',
          theme: 'strata',
          checkForUpdatesOnSessionStart: false,
          followAppTheme: true,
        }, null, 2),
        expected: preferenceBody(true, false, {
          theme: 'strata',
          mode: 'dark',
          density: 'compact',
          textScale: 16,
          fontSource: 'theme',
        }),
      },
    ];
    for (const entry of cases) {
      fs.writeFileSync(file, entry.raw);
      const answer = await preferenceRoute(instance);
      assert.deepEqual(answer, { status: 200, body: entry.expected }, entry.label);
      assert.deepEqual(Object.keys(/** @type {Record<string, unknown>} */ (answer.body)), PREFERENCE_KEY_ORDER,
        `${entry.label}: canonical key order`);
      assert.equal(await servedBootstrap(instance), servedPage(entry.expected), `${entry.label}: bootstrap matches`);
      assert.equal(fs.readFileSync(file, 'utf8'), entry.raw, `${entry.label}: read leaves disk untouched`);
      assert.deepEqual(fs.readdirSync(artifacts), ['canvas-preferences.json'], `${entry.label}: no staging file`);
    }
  } finally {
    await closeInstance('pref-089-legacy');
  }
});

test('089 Preferences: single-key POST patches for all 5 new keys preserve others, persist across projects/restarts, and serialize concurrent saves', async t => {
  const { temporary, file } = preferenceHome(t);
  const roots = ['alpha', 'beta'].map(name => {
    const root = path.join(temporary, name);
    writeDraft(root, '001', name);
    return root;
  });
  const before = roots.map(root => snapshotFiles(root));
  /** @param {number} index */
  const open = index => openInstance(`pref-089-project-${index}`, () => {}, Object.freeze({ complete: true }), { root: roots[index] });
  try {
    // Seed a shipped 2-key file to verify saving a new key preserves both legacy choices.
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{"followAppTheme":true,"checkForUpdatesOnSessionStart":false}');

    let [alpha, beta] = [await open(0), await open(1)];
    assert.notEqual(new URL(alpha.url).origin, new URL(beta.url).origin);

    const steps = /** @type {const} */ ([
      [{ theme: 'dude' }, { theme: 'dude' }],
      [{ theme: 'strata' }, { theme: 'strata' }],
      [{ mode: 'system' }, { theme: 'strata', mode: 'system' }],
      [{ mode: 'dark' }, { theme: 'strata', mode: 'dark' }],
      [{ density: 'compact' }, { theme: 'strata', mode: 'dark', density: 'compact' }],
      [{ textScale: 13 }, { theme: 'strata', mode: 'dark', density: 'compact', textScale: 13 }],
      [{ textScale: 16 }, { theme: 'strata', mode: 'dark', density: 'compact', textScale: 16 }],
      [{ textScale: 15 }, { theme: 'strata', mode: 'dark', density: 'compact', textScale: 15 }],
      [{ fontSource: 'theme' }, { theme: 'strata', mode: 'dark', density: 'compact', textScale: 15, fontSource: 'theme' }],
    ]);

    for (let index = 0; index < steps.length; index += 1) {
      const [patch, appearance] = steps[index];
      const writer = index % 2 === 0 ? alpha : beta;
      const reader = index % 2 === 0 ? beta : alpha;
      const saved = await preferenceRoute(writer, patch);
      assert.deepEqual(saved, preferenceOf(true, false, appearance), JSON.stringify(patch));
      assert.deepEqual(Object.keys(/** @type {Record<string, unknown>} */ (saved.body)), PREFERENCE_KEY_ORDER);
      assert.equal(fs.readFileSync(file, 'utf8'), preferenceDocument(true, false, appearance),
        'disk holds the complete 7-key document in deterministic key order');
      assert.deepEqual(await preferenceRoute(reader), preferenceOf(true, false, appearance),
        'other project instance observes the saved preference immediately');
    }

    // Restart both project servers on fresh ports and verify persistence.
    await closeInstance('pref-089-project-0');
    await closeInstance('pref-089-project-1');
    [alpha, beta] = [await open(0), await open(1)];
    const persisted = preferenceOf(true, false, {
      theme: 'strata',
      mode: 'dark',
      density: 'compact',
      textScale: 15,
      fontSource: 'theme',
    });
    assert.deepEqual(await preferenceRoute(alpha), persisted);
    assert.deepEqual(await preferenceRoute(beta), persisted);

    // Concurrent single-key patches across all 5 new keys serialize strictly in-process so none clobbers another.
    const readFile = fs.promises.readFile;
    const rename = fs.promises.rename;
    /** @type {string[]} */
    const ops = [];
    t.mock.method(fs.promises, 'readFile', /** @this {any} */ async function (target, ...rest) {
      if (path.resolve(String(target)) !== file) return readFile.call(this, target, ...rest);
      ops.push('read');
      await new Promise(resolve => setTimeout(resolve, 25));
      return readFile.call(this, target, ...rest);
    });
    t.mock.method(fs.promises, 'rename', /** @this {any} */ async function (from, to, ...rest) {
      if (path.resolve(String(to)) === file) ops.push('rename');
      return rename.call(this, from, to, ...rest);
    });
    const concurrent = await Promise.all([
      preferenceRoute(alpha, { theme: 'clearline' }),
      preferenceRoute(beta, { mode: 'light' }),
      preferenceRoute(alpha, { density: 'comfortable' }),
      preferenceRoute(beta, { textScale: 14 }),
      preferenceRoute(alpha, { fontSource: 'system' }),
    ]);
    t.mock.restoreAll();
    assert.deepEqual(concurrent.map(entry => entry.status), [200, 200, 200, 200, 200]);
    assert.deepEqual(ops, ['read', 'rename', 'read', 'rename', 'read', 'rename', 'read', 'rename', 'read', 'rename'],
      'in-process queue serializes every read-modify-rename pair');
    assert.equal(fs.readFileSync(file, 'utf8'), preferenceDocument(true, false, {
      theme: 'clearline',
      mode: 'light',
      density: 'comfortable',
      textScale: 14,
      fontSource: 'system',
    }), 'all 5 concurrent patches and both existing boolean choices survive');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['canvas-preferences.json'], 'no staging files left behind');
    assert.deepEqual(roots.map(root => snapshotFiles(root)), before, 'zero repository files written');
  } finally {
    t.mock.restoreAll();
    await closeInstance('pref-089-project-0');
    await closeInstance('pref-089-project-1');
  }
});

test('089 Preferences: POST rejects invalid enums, bad textScale values, multi-key patches, unknown keys, and non-JSON/cross-origin requests', async t => {
  const { home, file } = preferenceHome(t);
  const instance = await openInstance('pref-089-guards', () => {});
  const { host, origin } = new URL(instance.url);
  const readFile = fs.promises.readFile;
  let reads = 0;
  t.mock.method(fs.promises, 'readFile', /** @this {any} */ async function (target, ...rest) {
    if (path.resolve(String(target)) === file) reads += 1;
    return readFile.call(this, target, ...rest);
  });
  const jsonHeaders = { host, origin, 'content-type': 'application/json' };
  /** @param {string} body @param {Record<string, string>} [headers] */
  const post = (body, headers = jsonHeaders) => rawJson(instance.server, {
    path: PREFERENCES_ROUTE,
    method: 'POST',
    headers,
    body,
  });
  try {
    const invalidPayloads = [
      // Invalid enum values for each new key
      '{"theme":"paper"}', '{"theme":"dark"}', '{"theme":"Clearline"}', '{"theme":""}', '{"theme":null}', '{"theme":1}', '{"theme":true}',
      '{"mode":"auto"}', '{"mode":"LIGHT"}', '{"mode":""}', '{"mode":null}', '{"mode":false}',
      '{"density":"cozy"}', '{"density":"Compact"}', '{"density":""}', '{"density":null}', '{"density":14}',
      '{"fontSource":"host"}', '{"fontSource":"custom"}', '{"fontSource":"System"}', '{"fontSource":""}', '{"fontSource":null}',
      // Stringified, out-of-range, non-integer, and non-numeric textScale values
      '{"textScale":"14"}', '{"textScale":"15"}', '{"textScale":12}', '{"textScale":17}',
      '{"textScale":14.5}', '{"textScale":0}', '{"textScale":-14}', '{"textScale":null}', '{"textScale":true}', '{"textScale":[]}',
      // Multi-key patches (including complete 7-key object)
      '{"theme":"strata","mode":"dark"}',
      '{"followAppTheme":true,"theme":"dude"}',
      '{"density":"compact","textScale":15}',
      preferenceDocument(false, true),
      // Unknown and prototype-pollution keys
      '{"accent":"blue"}', '{"fontSize":14}', '{"Theme":"strata"}', '{"__proto__":{}}', '{"constructor":"strata"}',
    ];
    for (const payload of invalidPayloads) {
      assert.deepEqual(await post(payload), { status: 400, body: { error: 'invalid_input' } }, payload);
    }

    // Non-JSON Content-Type and cross-origin / absent-Origin requests with an otherwise valid patch
    const validPatch = JSON.stringify({ theme: 'strata' });
    assert.deepEqual(await post(validPatch, { host, origin, 'content-type': 'text/plain' }),
      { status: 415, body: { error: 'JSON action required.' } });
    assert.deepEqual(await post(validPatch, { host, origin }),
      { status: 415, body: { error: 'JSON action required.' } });
    assert.deepEqual(await post(validPatch, { host, origin: 'https://evil.example', 'content-type': 'application/json' }),
      { status: 403, body: { error: 'Cross-origin requests are not allowed.' } });
    assert.deepEqual(await post(validPatch, { host, 'content-type': 'application/json' }),
      { status: 403, body: { error: 'Same-origin action required.' } });

    assert.equal(reads, 0, 'rejected requests never read the preference file');
    assert.equal(fs.existsSync(home), false, 'rejected requests create nothing on disk');
  } finally {
    t.mock.restoreAll();
    await closeInstance('pref-089-guards');
  }
});

test('089 Preferences: malformed, partial-subset, invalid-value, and unreadable files refuse GET/POST with 503 preference_unreadable without touching disk and bootstrap defaults with preferenceError', async t => {
  const { home, temporary, file } = preferenceHome(t);
  const artifacts = path.dirname(file);
  fs.mkdirSync(artifacts, { recursive: true });
  const instance = await openInstance('pref-089-unreadable', () => {});
  try {
    const unreadableDocs = [
      // Partial subsets outside the 4 accepted read states
      '{"theme":"strata"}',
      '{"mode":"dark"}',
      '{"followAppTheme":true,"theme":"strata"}',
      '{"followAppTheme":true,"checkForUpdatesOnSessionStart":true,"theme":"strata"}',
      '{"followAppTheme":true,"checkForUpdatesOnSessionStart":true,"theme":"strata","mode":"dark","density":"compact","textScale":14}',
      // Extra unknown key on an otherwise complete 7-key document
      '{"followAppTheme":false,"checkForUpdatesOnSessionStart":true,"theme":"clearline","mode":"light","density":"comfortable","textScale":14,"fontSource":"system","extra":true}',
      // Complete 7-key shape with invalid values for each new key
      JSON.stringify({ ...DEFAULT_PREFERENCES, theme: 'paper' }),
      JSON.stringify({ ...DEFAULT_PREFERENCES, mode: 'auto' }),
      JSON.stringify({ ...DEFAULT_PREFERENCES, density: 'cozy' }),
      JSON.stringify({ ...DEFAULT_PREFERENCES, textScale: '14' }),
      JSON.stringify({ ...DEFAULT_PREFERENCES, textScale: 12 }),
      JSON.stringify({ ...DEFAULT_PREFERENCES, textScale: 17 }),
      JSON.stringify({ ...DEFAULT_PREFERENCES, textScale: 14.5 }),
      JSON.stringify({ ...DEFAULT_PREFERENCES, fontSource: 'custom' }),
      JSON.stringify({ ...DEFAULT_PREFERENCES, theme: '</script><script>xss-089</script>' }),
      // Malformed JSON and non-object JSON
      '{broken',
      '[]',
    ];
    const unreadPage = servedPage({ preferenceError: 'preference_unreadable' });
    for (const stored of unreadableDocs) {
      fs.writeFileSync(file, stored);
      assert.deepEqual(await preferenceRoute(instance), PREFERENCE_UNREADABLE, `GET ${stored}`);
      assert.deepEqual(await preferenceRoute(instance, { theme: 'strata' }), PREFERENCE_UNREADABLE, `POST ${stored}`);
      const html = await servedBootstrap(instance);
      assert.equal(html, unreadPage, `GET / ${stored}`);
      assert.equal(html.includes('xss-089'), false, 'untrusted stored values never leak into HTML');
      assert.equal(fs.readFileSync(file, 'utf8'), stored, `disk bytes untouched for ${stored}`);
      assert.deepEqual(fs.readdirSync(artifacts), ['canvas-preferences.json'], 'no staging file created');
    }

    // Non-ENOENT I/O error (directory at file path)
    fs.rmSync(file);
    fs.mkdirSync(file);
    assert.deepEqual(await preferenceRoute(instance), PREFERENCE_UNREADABLE, 'GET directory');
    assert.deepEqual(await preferenceRoute(instance, { mode: 'dark' }), PREFERENCE_UNREADABLE, 'POST directory');
    const dirHtml = await servedBootstrap(instance);
    assert.equal(dirHtml, unreadPage, 'GET / directory');
    for (const secretPath of [home, temporary, file]) {
      assert.equal(dirHtml.includes(secretPath), false, 'file paths never leak into HTML');
    }
    fs.rmdirSync(file);
  } finally {
    await closeInstance('pref-089-unreadable');
  }
});

test('089 Preferences: GET / and inert update page reflect saved 7-key preferences on initial paint', async t => {
  const { temporary, file } = preferenceHome(t);
  const root = path.join(temporary, 'project');
  writeDraft(root, '001', 'project');
  const inertController = /** @type {any} */ ({
    gate: 'applying',
    matchesRoot: (/** @type {string} */ candidate) => path.resolve(candidate) === path.resolve(root),
    subscribe: () => () => {},
    release: async () => {},
    read: async () => ({ update: { phase: 'applying' }, kept: [] }),
  });
  try {
    const instance = await openInstance('pref-089-bootstrap', () => {});
    const inertInstance = await openInstance('pref-089-inert', () => {}, Object.freeze({ complete: true }), { root }, null, inertController);
    for (const patch of [
      { followAppTheme: true },
      { checkForUpdatesOnSessionStart: false },
      { theme: 'strata' },
      { mode: 'dark' },
      { density: 'compact' },
      { textScale: 16 },
      { fontSource: 'theme' },
    ]) {
      const saved = await preferenceRoute(instance, patch);
      assert.equal(saved.status, 200, JSON.stringify(patch));
    }

    const expected = {
      followAppTheme: true,
      checkForUpdatesOnSessionStart: false,
      theme: /** @type {const} */ ('strata'),
      mode: /** @type {const} */ ('dark'),
      density: /** @type {const} */ ('compact'),
      textScale: /** @type {const} */ (16),
      fontSource: /** @type {const} */ ('theme'),
    };
    const html = await servedBootstrap(instance);
    assert.equal(html, servedPage(expected));
    assert.match(html, /<html lang="en" data-dude-follow-app-theme="true" data-dude-theme="strata" data-dude-mode="dark" data-dude-density="compact" data-dude-text-scale="16" data-dude-font-source="theme">/);
    const slotMatch = html.match(/<script type="application\/json" id="dude-canvas-bootstrap">([^<]+)<\/script>/);
    assert.ok(slotMatch, 'bootstrap script slot is present');
    const parsed = JSON.parse(slotMatch[1]);
    assert.deepEqual(parsed, { ...expected, preferenceError: null });
    assert.deepEqual(Object.keys(parsed), [...PREFERENCE_KEY_ORDER, 'preferenceError']);

    const inertHtml = await servedBootstrap(inertInstance);
    assert.match(inertHtml, /<html lang="en" data-dude-follow-app-theme="true" data-dude-theme="strata" data-dude-mode="dark" data-dude-density="compact" data-dude-text-scale="16" data-dude-font-source="theme">/);

    // Unreadable file falls back to defaults on inertPage too.
    fs.writeFileSync(file, '{broken');
    const inertFallback = await servedBootstrap(inertInstance);
    assert.match(inertFallback, /<html lang="en" data-dude-follow-app-theme="false" data-dude-theme="clearline" data-dude-mode="light" data-dude-density="comfortable" data-dude-text-scale="14" data-dude-font-source="system">/);
  } finally {
    await closeInstance('pref-089-bootstrap');
    await closeInstance('pref-089-inert');
  }
});

/*
 * 072 Canvas update: the extension's one update controller behind GET
 * /api/updates and POST /api/updates/action. The real cases use ordinary tagged
 * local upstreams built from the current source by the release builder, and
 * disposable consumers on their older release. The update child runs this
 * source tree's installed engine, which hands staging and application to the
 * target release's own retained engine. Every case owns its temporary folder
 * and, where it reads one, its preference home, so it neither reads the real
 * user's choices nor hides a root it leaves behind.
 */
const UPDATES_ROUTE = '/api/updates';
const UPDATES_ACTION_ROUTE = '/api/updates/action';
const UPDATE_ACTION = fileURLToPath(new URL('./lib/upgrade-action.mjs', import.meta.url));
const UPDATE_REPOSITORY_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
// What the older release (v1.0.0) has that the target (v1.1.0) changes.
const UPDATE_REPLACED = '.github/extensions/dude/ui/review/NOTICE.txt';
const UPDATE_ADDED = '.github/extensions/dude/ui/review/styles.css';
const UPDATE_RETIRED = '.github/skills/dude-retired/SKILL.md';
const UPDATE_ALPHA = '.github/agents/dude-pack-alpha-worker.agent.md';
const UPDATE_MANIFEST = '.dude/metadata/bundle-manifest.md';
const UPDATE_PROFILE = '.dude/metadata/profile.md';
const UPDATE_LOG = '.dude/metadata/upgrade-log.md';
const UPDATE_ID_RE = /^[0-9a-f]{32}$/;
const UPDATE_IDLE = Object.freeze({ checking: false, check: null, notice: null, update: null, gate: 'open', kept: [] });
// A target release whose own linter finds a new failure once it is in place.
const UPDATE_BROKEN_SKILL = '---\nname: "dude-wrong"\ndescription: "Use when testing a fixture failure."\n---\n\n# Broken\n';
// A target release whose own engine stages through the real one but reports a
// restoration it could not confirm, as the real engine reports a failed one.
const UPDATE_UNCONFIRMED_ENGINE = `export * from './upgrade-real.mjs';
export const UPGRADE_STAGING_CONTRACT = 1;
export async function applyPreparedUpgrade({ prepared }) {
  return {
    from_ref: prepared.from_ref, to_ref: prepared.to_ref, branch: prepared.branch,
    outcome: 'restoration_unconfirmed',
    reason: 'restore failed: ${UPDATE_REPLACED}: EBUSY: resource busy or locked',
    paths: ['${UPDATE_REPLACED}'],
    new_failures: [],
  };
}
`;
// A target release whose own bundle check holds each run until the case lets
// it go, for at most 60 seconds, and then reports no problem. The file the
// update adds tells the run after writing from the one before, and each run
// marks beside the project when it starts waiting (see `heldCheck`).
const UPDATE_HELD_LINT = `#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2] || '.');
const run = fs.existsSync(path.join(root, ${JSON.stringify(UPDATE_ADDED)})) ? 'after' : 'before';
const marker = (name) => path.join(path.dirname(root), path.basename(root) + '.' + run + '-' + name);
fs.writeFileSync(marker('waiting'), '');
for (let waited = 0; waited < 60000 && !fs.existsSync(marker('go')); waited += 20) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
}
console.log('[INFO]  Findings: 0 warning(s), 0 failure(s)');
`;
// A target release whose staging, as the real engine's does when it cannot
// confirm that a process it started has stopped, leaves material in its
// prepared folder and says so. It reports its first activity, then waits to be
// cancelled.
const UPDATE_KEPT_ENGINE = `import fs from 'node:fs';
import path from 'node:path';
export * from './upgrade-real.mjs';
export const UPGRADE_STAGING_CONTRACT = 1;
export async function stageUpgrade({ preparedRoot, signal, onProgress }) {
  fs.writeFileSync(path.join(preparedRoot, 'still-in-use.txt'), 'a process may still write here\\n');
  onProgress?.({ phase: 'staging-core' });
  await new Promise((resolve) => (signal.aborted ? resolve(undefined) : signal.addEventListener('abort', resolve, { once: true })));
  throw Object.assign(new Error('pack "alpha" could not be prepared: its process tree could not be confirmed stopped'),
    { reason: 'pack-failed', pack: 'alpha', cleanupConfirmed: false });
}
`;
// A target release whose first preparation for a project leaves material as
// UPDATE_KEPT_ENGINE does, and waits to be replaced; later preparations stage
// as the real engine does. Its application ends without answering once the case
// lets it, so the stop of its process, and so its folder's cleanup, cannot be
// confirmed. Its markers lie beside the project.
const UPDATE_RETAINING_ENGINE = `import fs from 'node:fs';
import path from 'node:path';
import * as real from './upgrade-real.mjs';
export * from './upgrade-real.mjs';
export const UPGRADE_STAGING_CONTRACT = 1;
const beside = (root, name) => path.join(path.dirname(root), path.basename(root) + '.' + name);
export async function stageUpgrade(input) {
  const first = beside(input.workspaceRoot, 'first-staged');
  if (fs.existsSync(first)) return real.stageUpgrade(input);
  fs.writeFileSync(first, '');
  fs.writeFileSync(path.join(input.preparedRoot, 'still-in-use.txt'), 'a process may still write here\\n');
  input.onProgress?.({ phase: 'staging-core' });
  await new Promise((resolve) => (input.signal.aborted ? resolve(undefined) : input.signal.addEventListener('abort', resolve, { once: true })));
  throw Object.assign(new Error('pack "alpha" could not be prepared: its process tree could not be confirmed stopped'),
    { reason: 'pack-failed', pack: 'alpha', cleanupConfirmed: false });
}
export async function applyPreparedUpgrade({ workspaceRoot }) {
  const go = beside(workspaceRoot, 'apply-go');
  for (let waited = 0; waited < 60000 && !fs.existsSync(go); waited += 20) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
  process.exit(1);
}
`;
/** Every fixture root the 072 cases create; removed once the file's tests finish. */
const updateRoots = /** @type {string[]} */ ([]);
after(() => {
  for (const root of updateRoots) fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

/** @param {string} cwd @param {...string} args */
function updateGit(cwd, ...args) {
  const result = spawnSync('git', ['-c', 'maintenance.auto=false', '-c', 'gc.auto=0', ...args], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')} in ${cwd}\n${result.stdout}${result.stderr}`);
  return result.stdout.trim();
}
/** @param {string} root @param {boolean} [init] */
function updateRepository(root, init = true) {
  if (init) updateGit(root, 'init', '-q', '-b', 'main');
  updateGit(root, 'config', 'user.name', 'Update Fixture');
  updateGit(root, 'config', 'user.email', 'update-fixture@example.invalid');
  updateGit(root, 'config', 'core.autocrlf', 'false');
  updateGit(root, 'config', 'maintenance.auto', 'false');
  updateGit(root, 'config', 'gc.auto', '0');
}
/** @param {string} root @param {string} message */
function updateCommit(root, message) {
  updateGit(root, 'add', '-A');
  updateGit(root, 'commit', '-q', '-m', message);
}
/** @param {string} root @param {string} relative @param {string | Buffer} content */
function updateWrite(root, relative, content) {
  const target = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}
/** @param {string} root @param {string} relative */
const updateRead = (root, relative) => fs.readFileSync(path.join(root, ...relative.split('/')));
/** Rewrite only the manifest's JSON payload. @param {string} root @param {Record<string, string>} payload */
function updateManifest(root, payload) {
  const current = updateRead(root, UPDATE_MANIFEST).toString('utf8');
  updateWrite(root, UPDATE_MANIFEST, current.replace(/```json\n[\s\S]*?\n```/, `\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``));
}
/** One lint-clean catalog pack with one worker agent. @param {string} root @param {string} name @param {string} version */
function updatePack(root, name, version) {
  const directory = `packs/${name}`;
  fs.rmSync(path.join(root, ...directory.split('/')), { recursive: true, force: true });
  updateWrite(root, `${directory}/pack.md`, `---\nname: ${name}\ndescription: "Fixture ${name} pack."\n---\n\n# ${name}\n`);
  updateWrite(root, `${directory}/agents/dude-pack-${name}-worker.agent.md`, [
    '---', `name: "${name} worker"`, `description: "Fixture ${name} worker."`, 'tools: ["read"]', 'user-invocable: false',
    'model-class: balanced', '---', '', `You are the ${name} worker (${version}).`, '', '## Scope', '', 'Fixture work only.', '',
    '**Coordinator-only artifacts:** none.', '',
  ].join('\n'));
}
/** HEAD, branch, index and staged paths: what an update must never move. @param {string} root */
function updateGitState(root) {
  return {
    head: updateGit(root, 'rev-parse', 'HEAD'),
    branch: updateGit(root, 'symbolic-ref', '--short', 'HEAD'),
    index: createHash('sha256').update(updateGit(root, 'ls-files', '-s')).digest('hex'),
    staged: updateGit(root, 'diff', '--cached', '--name-only'),
    tags: updateGit(root, 'tag', '--list'),
  };
}
/** The project's files without Git's own folder, which `updateGitState` covers. @param {string} root */
const workTree = root => snapshotFiles(root, { skipGit: true });

/**
 * @typedef {{ root: string, source: string, template: string, alpha: Buffer, older: Buffer,
 *   restore: string, unconfirmed: string, checking: string, kept: string, retaining: string, tagsOnly: string }} UpdateFixture
 */
/** @type {Promise<UpdateFixture> | undefined} */
let sharedUpdateFixture;
/** The shared upstreams and consumer template, built once, before any case owns the temporary folder. */
const updateFixture = () => (sharedUpdateFixture ??= buildUpdateFixture());

/** @returns {Promise<UpdateFixture>} */
async function buildUpdateFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-cu-fx-'));
  updateRoots.push(root);
  const upstream = path.join(root, 'up');
  const source = pathToFileURL(upstream).href;
  buildRelease({ repoRoot: UPDATE_REPOSITORY_ROOT, outDir: upstream, ref: '' });
  const replaced = updateRead(upstream, UPDATE_REPLACED);
  const added = updateRead(upstream, UPDATE_ADDED);
  const older = Buffer.concat([replaced, Buffer.from('\nolder release fixture\n')]);
  // v1.0.0: an older replaced file, no added file, a retired skill, and the alpha pack at v1.
  updateWrite(upstream, UPDATE_REPLACED, older);
  fs.rmSync(path.join(upstream, ...UPDATE_ADDED.split('/')));
  updateWrite(upstream, UPDATE_RETIRED, '---\nname: "dude-retired"\ndescription: "Use when testing a retired fixture skill."\n---\n\n# Retired\n');
  updatePack(upstream, 'alpha', 'v1');
  updateRepository(upstream);
  updateCommit(upstream, 'release v1.0.0');
  updateGit(upstream, 'tag', 'v1.0.0');

  // The consumer: v1.0.0 on the latest channel, with alpha installed from the upstream's v1.0.0.
  const template = path.join(root, 'tpl');
  fs.cpSync(upstream, template, {
    recursive: true,
    filter: from => !['.git', 'packs'].includes(path.relative(upstream, from).split(path.sep)[0]),
  });
  updateManifest(template, { source_repo: source, source_ref: 'latest', installed_ref: 'v1.0.0' });
  const installed = await cmdAdd({ root: template, name: 'alpha', source, ref: 'v1.0.0', force: false });
  assert.equal(installed.ok, true, installed.error);
  updateRepository(template);
  updateCommit(template, 'consumer on v1.0.0');
  const lint = spawnSync(process.execPath, [path.join(template, '.github/skills/dude-lint/lint.mjs'), template], { encoding: 'utf8' });
  assert.equal(lint.status, 0, `the consumer must start lint-clean:\n${lint.stdout}`);
  const alpha = updateRead(template, UPDATE_ALPHA);

  // v1.1.0, an annotated tag: the target, with alpha at v2.
  updateWrite(upstream, UPDATE_REPLACED, replaced);
  updateWrite(upstream, UPDATE_ADDED, added);
  fs.rmSync(path.join(upstream, '.github/skills/dude-retired'), { recursive: true });
  updatePack(upstream, 'alpha', 'v2');
  updateCommit(upstream, 'release v1.1.0');
  updateGit(upstream, 'tag', '-a', 'v1.1.0', '-m', 'Release v1.1.0');

  // Two more upstreams, each with a v1.2.0 one commit past v1.1.0.
  /** @param {string} name @param {(clone: string) => void} change */
  const variant = (name, change) => {
    const clone = path.join(root, name);
    updateGit(root, 'clone', '-q', upstream, clone);
    updateRepository(clone, false);
    change(clone);
    updateCommit(clone, name);
    updateGit(clone, 'tag', 'v1.2.0');
    return pathToFileURL(clone).href;
  };
  const restore = variant('ur', clone => updateWrite(clone, '.github/skills/dude-broken/SKILL.md', UPDATE_BROKEN_SKILL));
  const unconfirmed = variant('uu', clone => {
    const engine = path.join(clone, '.github/skills/dude-bundle-upgrade');
    fs.renameSync(path.join(engine, 'upgrade.mjs'), path.join(engine, 'upgrade-real.mjs'));
    fs.writeFileSync(path.join(engine, 'upgrade.mjs'), UPDATE_UNCONFIRMED_ENGINE);
  });
  const checking = variant('uc', clone => updateWrite(clone, '.github/skills/dude-lint/lint.mjs', UPDATE_HELD_LINT));
  const kept = variant('uk', clone => {
    const engine = path.join(clone, '.github/skills/dude-bundle-upgrade');
    fs.renameSync(path.join(engine, 'upgrade.mjs'), path.join(engine, 'upgrade-real.mjs'));
    fs.writeFileSync(path.join(engine, 'upgrade.mjs'), UPDATE_KEPT_ENGINE);
  });
  const retaining = variant('ux', clone => {
    const engine = path.join(clone, '.github/skills/dude-bundle-upgrade');
    fs.renameSync(path.join(engine, 'upgrade.mjs'), path.join(engine, 'upgrade-real.mjs'));
    fs.writeFileSync(path.join(engine, 'upgrade.mjs'), UPDATE_RETAINING_ENGINE);
  });

  // A source with tags only, for release checks.
  const tags = path.join(root, 'tags');
  updateWrite(tags, 'README.md', 'tags\n');
  updateRepository(tags);
  updateCommit(tags, 'tags');
  for (const tag of ['v1.0.0', 'v1.1.0-rc1', 'nightly']) updateGit(tags, 'tag', tag);
  updateGit(tags, 'tag', '-a', 'v1.1.0', '-m', 'Release v1.1.0');
  return { root, source, template, alpha, older, restore, unconfirmed, checking, kept, retaining, tagsOnly: pathToFileURL(tags).href };
}

let updateWorkspaces = 0;
/**
 * A disposable consumer: a copy of the template, optionally recorded against
 * another upstream.
 * @param {UpdateFixture} fixture
 * @param {string} [source]
 */
function newUpdateWorkspace(fixture, source = fixture.source) {
  updateWorkspaces += 1;
  const root = path.join(fixture.root, `w${updateWorkspaces}`);
  fs.cpSync(fixture.template, root, { recursive: true });
  if (source !== fixture.source) {
    updateManifest(root, { source_repo: source, source_ref: 'latest', installed_ref: 'v1.0.0' });
    updateCommit(root, 'another upstream');
  }
  return root;
}

/**
 * Give one case its own temporary folder: the update roots, and the release
 * check's never-created home, land there. Teardown restores the variables and
 * removes the folder.
 * @param {import('node:test').TestContext} t
 * @param {string} [prefix] the folder's name before its random part
 */
function updateTemporary(t, prefix = 'dude-cu-tmp-') {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const saved = Object.fromEntries(['TEMP', 'TMP', 'TMPDIR'].map(key => [key, process.env[key]]));
  for (const key of Object.keys(saved)) process.env[key] = scratch;
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  });
  return scratch;
}

/**
 * Wait until a folder holds exactly `count` entries: an update's root is
 * removed after its child closed, which a state read can see first.
 * @param {string} folder @param {number} count @param {string} label
 */
async function untilEntries(folder, count, label) {
  const deadline = performance.now() + 30_000;
  while (fs.readdirSync(folder).length !== count) {
    if (performance.now() > deadline) assert.fail(`${label}: ${fs.readdirSync(folder).join(', ') || 'nothing'} instead of ${count}`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}
/** @param {string} folder @param {string} label */
const untilEmpty = (folder, label) => untilEntries(folder, 0, label);

/**
 * One update route request: a state read, or an action from the instance's own
 * origin. Every answer is uncached JSON.
 * @param {{ url: string }} instance @param {unknown} [body]
 * @returns {Promise<{ status: number, body: any }>}
 */
async function updatesRoute(instance, body) {
  const response = await call(instance.url, body === undefined ? { path: UPDATES_ROUTE } : {
    path: UPDATES_ACTION_ROUTE, method: 'POST',
    headers: { origin: new URL(instance.url).origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(response.headers.get('cache-control'), 'no-store', 'an update answer is never cached');
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
  return { status: response.status, body: await response.json() };
}

/**
 * Read the state until it satisfies `predicate`. The browser rereads on the
 * `updates` event instead; this test-side bound only keeps a failure finite.
 * @param {{ url: string }} instance @param {(state: any) => boolean} predicate @param {string} label @param {number} [timeoutMs]
 */
async function untilUpdates(instance, predicate, label, timeoutMs = 120_000) {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const { status, body } = await updatesRoute(instance);
    assert.equal(status, 200, JSON.stringify(body));
    if (predicate(body)) return body;
    if (performance.now() > deadline) assert.fail(`timed out waiting until ${label}: ${JSON.stringify(body)}`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}
/** An application has ended once it is neither Applying nor Checking. @param {any} state */
const applicationEnded = state => !['applying', 'checking'].includes(state.update?.phase);

/**
 * One Canvas over a fresh update controller for `root`, joined to a real Needs
 * you provider whose session stand-in records every send.
 * @param {string} root
 */
async function updateCanvas(root) {
  const controller = createBundleUpgrade({ root });
  const provider = createNeedsYou({ root });
  /** @type {unknown[]} */
  const sends = [];
  provider.bindSession(/** @type {any} */ ({
    sessionId: `update-session-${randomUUID()}`,
    rpc: { queue: { pendingItems: async () => ({ items: [], steeringMessages: [] }) } },
    send: async (/** @type {unknown} */ input) => { sends.push(input); return `update-message-${sends.length}`; },
  }));
  provider.onEvent(/** @type {any} */ ({ id: randomUUID(), type: 'session.idle', data: {} }));
  const instanceId = `update-${randomUUID()}`;
  const instance = await openInstance(instanceId, () => {}, Object.freeze({ complete: true }), { root }, provider, controller);
  let closed = false;
  return {
    controller, provider, sends, instance, instanceId,
    read: () => updatesRoute(instance),
    act: (/** @type {unknown} */ body) => updatesRoute(instance, body),
    /** @param {(state: any) => boolean} predicate @param {string} label */
    until: (predicate, label) => untilUpdates(instance, predicate, label),
    feed: async () => (await call(instance.url, { path: '/api/needs-you' })).json(),
    async close() {
      if (closed) return;
      closed = true;
      provider.dispose();
      await closeInstance(instanceId);
    },
  };
}

/**
 * Record every process this one starts, through the one method every spawn
 * uses, without replacing it.
 * @param {import('node:test').TestContext} t
 */
function updateLaunches(t) {
  const spawn = childProcess.ChildProcess.prototype.spawn;
  /** @type {{ file: string, args: string[], cwd: string | undefined, env: Record<string, string> }[]} */
  const launches = [];
  t.mock.method(childProcess.ChildProcess.prototype, 'spawn', /** @this {any} */ function (/** @type {any} */ options) {
    const env = Object.fromEntries((options.envPairs ?? []).map((/** @type {string} */ pair) => {
      const equals = pair.indexOf('=', 1);
      return [pair.slice(0, equals), pair.slice(equals + 1)];
    }));
    launches.push({ file: options.file, args: [...(options.args ?? [])], cwd: options.cwd, env });
    return spawn.call(this, options);
  });
  return launches;
}

/**
 * Collect the `updates` events of one event stream.
 * @param {{ url: string }} instance
 */
async function updateEvents(instance) {
  const hangUp = new AbortController();
  const response = await call(instance.url, { path: '/events', signal: hangUp.signal });
  const reader = /** @type {ReadableStream<Uint8Array>} */ (response.body).getReader();
  const decoder = new TextDecoder();
  const seen = { text: '', count: 0 };
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        seen.text += decoder.decode(value, { stream: true });
        seen.count = seen.text.split('event: updates\ndata: {"refresh":true}\n\n').length - 1;
      }
    } catch { /* The stream ended with the test. */ }
  })();
  return { seen, close: () => hangUp.abort() };
}

test('072 Canvas update: GET reads this session\'s state only: no process, no outside connection, no file', async t => {
  const f = aboutFixture();
  // The recorded source is never contacted.
  f.write({ source_repo: 'https://example.invalid/never-contacted.git', source_ref: 'latest', installed_ref: 'v1.2.3' });
  const unbound = await openInstance('update-get-unbound', () => {});
  const scratch = updateTemporary(t);
  const controller = createBundleUpgrade({ root: f.root });
  const instance = await openInstance('update-get', () => {}, Object.freeze({ complete: true }), { root: f.root }, null, controller);
  const without = await openInstance('update-get-without', () => {}, Object.freeze({ complete: true }), { root: f.root });
  const before = snapshotFiles(f.temporary);
  const spawns = t.mock.method(childProcess.ChildProcess.prototype, 'spawn');
  const syncLaunches = ['spawnSync', 'execSync', 'execFileSync'].map(name => t.mock.method(childProcess, name));
  syncBuiltinESMExports();
  const connects = t.mock.method(net.Socket.prototype, 'connect');
  try {
    for (let read = 0; read < 3; read += 1) {
      assert.deepEqual(await updatesRoute(instance), { status: 200, body: {
        installation: { channel: 'latest', installedRef: 'v1.2.3', sourceRef: 'latest' }, runningRef: 'v1.2.3', ...UPDATE_IDLE,
      } });
    }
    const unavailable = { status: 503, body: { error: 'updates_unavailable', message: 'This Canvas has no current workspace.' } };
    assert.deepEqual(await updatesRoute(unbound), unavailable, 'a Canvas with no workspace has no update state');
    assert.deepEqual(await updatesRoute(without), unavailable, 'a Canvas without the controller has none either');
    assert.equal(spawns.mock.callCount() + syncLaunches.reduce((sum, spy) => sum + spy.mock.callCount(), 0), 0,
      'reading the update state starts no command or process');
    const targets = connects.mock.calls.map(({ arguments: args }) => {
      const options = Array.isArray(args[0]) ? args[0][0] : args[0];
      return options && typeof options === 'object' ? `${options.host}:${options.port}` : `${args[1]}:${options}`;
    });
    assert.deepEqual([...new Set(targets)].sort(), [unbound, instance, without].map(server => new URL(server.url).host).sort(),
      'only the Canvas loopback servers were contacted');
    assert.deepEqual(snapshotFiles(f.temporary), before, 'no file is written or created');
    assert.deepEqual(fs.readdirSync(scratch), [], 'no temporary folder is made');
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    await closeInstance('update-get');
    await closeInstance('update-get-without');
    await closeInstance('update-get-unbound');
    f.cleanup();
  }
});

test('072 Canvas update: the action route admits only the exact same-origin JSON POST with a closed body, and every refusal starts nothing', async t => {
  const f = aboutFixture();
  f.write({ source_repo: 'https://example.invalid/never-contacted.git', source_ref: 'latest', installed_ref: 'v1.2.3' });
  const scratch = updateTemporary(t);
  const controller = createBundleUpgrade({ root: f.root });
  const instance = await openInstance('update-guards', () => {}, Object.freeze({ complete: true }), { root: f.root }, null, controller);
  const { host, origin, port } = new URL(instance.url);
  const before = snapshotFiles(f.temporary);
  const spawns = t.mock.method(childProcess.ChildProcess.prototype, 'spawn');
  const json = { host, origin, 'content-type': 'application/json' };
  const id = '0123456789abcdef0123456789abcdef';
  /** @param {string | Buffer} body @param {Record<string, string>} [headers] */
  const act = (body, headers = json) => ({ path: UPDATES_ACTION_ROUTE, method: 'POST', headers, body });
  /** @param {Parameters<typeof rawJson>[1]} request @param {number} status @param {unknown} body */
  const expectAnswer = async (request, status, body) => {
    const label = `${request?.method ?? 'GET'} ${request?.path} ${JSON.stringify(request?.headers)} ${String(request?.body ?? '').slice(0, 60)}`;
    assert.deepEqual(await rawJson(instance.server, request), { status, body }, label);
  };
  const notFound = { error: 'Not found.' };
  const invalid = { error: 'invalid_input' };
  try {
    const valid = JSON.stringify({ op: 'later' });
    for (const headers of [
      { host, origin: 'null' }, { host, origin: 'https://evil.example' },
      { host, origin: `http://127.0.0.1:${Number(port) + 1}` }, { host, origin: `http://localhost:${port}` },
      { host, 'sec-fetch-site': 'cross-site' }, { host, 'sec-fetch-site': 'same-site' },
      { host: 'evil.example.com' }, { host: `localhost:${port}` }, { host: `[::1]:${port}` },
    ]) {
      const refused = { error: 'Cross-origin requests are not allowed.' };
      await expectAnswer({ path: UPDATES_ROUTE, headers }, 403, refused);
      await expectAnswer(act(valid, { ...headers, 'content-type': 'application/json' }), 403, refused);
    }
    // An action names this instance's own origin; fetch metadata alone is not enough.
    for (const headers of [{ host }, { host, 'sec-fetch-site': 'same-origin' }]) {
      await expectAnswer(act(valid, { ...headers, 'content-type': 'application/json' }), 403, { error: 'Same-origin action required.' });
    }
    for (const suffix of ['?', '?root=elsewhere', '?op=check', '/', '/extra', '.json', '#fragment']) {
      await expectAnswer({ path: `${UPDATES_ROUTE}${suffix}`, headers: { host } }, 404, notFound);
      await expectAnswer({ ...act(valid), path: `${UPDATES_ACTION_ROUTE}${suffix}` }, 404, notFound);
    }
    for (const alias of ['/api/Updates', '/API/updates/action', '/api//updates/action', '/api/%75pdates/action',
      '/api/x/../updates/action', '/api/updates/check', '/api/updates/apply', '/api/update/action', '/updates/action']) {
      await expectAnswer({ ...act(valid), path: alias }, 404, notFound);
    }
    for (const method of ['PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      await expectAnswer({ path: UPDATES_ACTION_ROUTE, method, headers: json }, 404, notFound);
      await expectAnswer({ path: UPDATES_ROUTE, method, headers: json }, 404, notFound);
    }
    await expectAnswer({ path: UPDATES_ACTION_ROUTE, headers: { host } }, 404, notFound);
    await expectAnswer({ ...act(valid), path: UPDATES_ROUTE }, 404, notFound);
    // A read takes no body.
    await expectAnswer({ path: UPDATES_ROUTE, headers: { host, 'content-length': '2' }, body: '{}' }, 400, invalid);
    await expectAnswer({ path: UPDATES_ROUTE, headers: { host, 'transfer-encoding': 'chunked' }, body: '{}' }, 400, invalid);
    await expectAnswer(act(valid, { ...json, 'content-type': 'text/plain' }), 415, { error: 'JSON action required.' });
    await expectAnswer(act(valid, { host, origin }), 415, { error: 'JSON action required.' });
    // Only the operation, the pack choice and the opaque prepared ID cross: never a repository, root, command or file.
    for (const body of ['', '{invalid', Buffer.from([0xc3, 0x28]), 'null', '[]', '"check"', 'true', '{}',
      ...[{ op: 'Check' }, { op: 'refresh' }, { op: 'install' }, { op: 'status' }, { op: 'plan' }, { op: 'discard' }, { op: 'rollback' },
        { op: 'check', root: '/elsewhere' }, { op: 'later', id }, { op: 'cancel', id }, { op: 'cancel', force: true },
        { op: 'preview' }, { op: 'preview', includePacks: 'true' }, { op: 'preview', includePacks: 1 }, { op: 'preview', includePacks: null },
        { op: 'preview', includePacks: true, source: 'https://example.invalid/other.git' }, { op: 'preview', includePacks: true, ref: 'v9.0.0' },
        { op: 'preview', includePacks: true, root: '/elsewhere' }, { op: 'preview', includePacks: true, packs: ['alpha'] },
        { op: 'preview', packs: true }, { op: 'apply' }, { op: 'apply', id: id.toUpperCase() }, { op: 'apply', id: id.slice(1) },
        { op: 'apply', id: `${id}0` }, { op: 'apply', id: 12345 }, { op: 'apply', id, files: ['.github/agents/dude.agent.md'] },
        { op: 'apply', id, bytes: 'aGVsbG8=' }, { op: 'apply', id, command: 'git push' }, { op: 'apply', id, executable: process.execPath },
        { op: 'apply', id, repository: 'https://example.invalid/other.git' }, { op: 'apply', id, confirm: 'confirm-upgrade' },
        { op: 'apply', id, includePacks: true }].map(value => JSON.stringify(value))]) {
      await expectAnswer(act(body), 400, invalid);
    }
    // The server's own body limit, refused before or while the body is read.
    await expectAnswer(act('x'.repeat(4 * 1024 + 1)), 413, invalid);
    const padded = JSON.stringify({ op: 'later', pad: 'x'.repeat(4 * 1024) });
    await expectAnswer(act(padded, { ...json, 'content-length': String(Buffer.byteLength(padded)) }), 413, invalid);
    assert.equal(spawns.mock.callCount(), 0, 'no refused request started a process');

    // Admitted operations that cannot proceed are refused with their reason, and start nothing either.
    await expectAnswer(act(JSON.stringify({ op: 'preview', includePacks: true })), 409, { error: 'no_update' });
    await expectAnswer(act(JSON.stringify({ op: 'apply', id })), 409, { error: 'stale' });
    const state = (await updatesRoute(instance)).body;
    await expectAnswer(act(JSON.stringify({ op: 'cancel' })), 200, state);
    await expectAnswer(act(JSON.stringify({ op: 'later' })), 200, state);
    assert.equal(spawns.mock.callCount(), 0);
    assert.deepEqual(snapshotFiles(f.temporary), before, 'no file is written');
    assert.deepEqual(fs.readdirSync(scratch), []);
  } finally {
    t.mock.restoreAll();
    await closeInstance('update-guards');
    f.cleanup();
  }
});

test('072 Canvas update: the session-start check runs once when the saved choice is on, contacts nothing when it is off or unreadable, and a manual check still works', async t => {
  const fixture = await updateFixture();
  const { file } = preferenceHome(t);
  const f = aboutFixture();
  f.write({ source_repo: fixture.tagsOnly, source_ref: 'latest', installed_ref: 'v1.0.0' });
  const scratch = updateTemporary(t);
  const before = snapshotFiles(f.temporary);
  const launches = updateLaunches(t);
  const gitLaunches = () => launches.filter(launch => /(?:^|[\\/])git(?:\.exe)?$/i.test(launch.file));
  /** @type {{ close: () => Promise<void> }[]} */
  const opened = [];
  /** A new session: a fresh controller whose session-start check has decided. */
  const session = async () => {
    const canvas = await updateCanvas(f.root);
    opened.push(canvas);
    await canvas.controller.startSessionCheck();
    return canvas;
  };
  try {
    // Nothing saved: checks are on, and the one session check finds the newest stable release.
    let canvas = await session();
    assert.equal(gitLaunches().length, process.platform === 'win32' ? 2 : 1, 'one tag listing, after the Windows Git version check');
    let state = (await canvas.read()).body;
    assert.match(state.check.checkedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    assert.deepEqual({ ...state, check: { ...state.check, checkedAt: '<time>' } }, {
      installation: { channel: 'latest', installedRef: 'v1.0.0', sourceRef: 'latest' }, runningRef: 'v1.0.0', checking: false,
      check: { status: 'update_available', installedRef: 'v1.0.0', availableRef: 'v1.1.0', releaseUrl: null, checkedAt: '<time>', message: null },
      notice: { installedRef: 'v1.0.0', availableRef: 'v1.1.0', releaseUrl: null }, update: null, gate: 'open', kept: [],
    }, 'a file source has no release page, so no What\'s new');
    // Later hides the notice for this session only.
    state = (await canvas.act({ op: 'later' })).body;
    assert.equal(state.notice, null);
    assert.equal(state.check.status, 'update_available', 'About still shows the update');
    assert.equal((await canvas.read()).body.notice, null);
    assert.equal(fs.existsSync(file), false, 'neither the check nor Later saved a preference');

    // Saved off: a new session contacts nothing, and saving either choice runs no check.
    let count = gitLaunches().length;
    assert.deepEqual(await preferenceRoute(canvas.instance, { checkForUpdatesOnSessionStart: false }), preferenceOf(false, false));
    assert.deepEqual(await preferenceRoute(canvas.instance, { followAppTheme: true }), preferenceOf(true, false));
    assert.equal(gitLaunches().length, count, 'saving a choice starts no check');
    canvas = await session();
    assert.equal(gitLaunches().length, count, 'checks off: the session made no automatic contact');
    assert.deepEqual((await canvas.read()).body.check, null);
    // Check for updates still runs one explicit check. It runs in the background, so the
    // answer may already carry its result when it finishes during the answer's own reads.
    state = (await canvas.act({ op: 'check' })).body;
    assert.ok(state.checking === true || state.check?.status === 'update_available', JSON.stringify(state));
    state = await canvas.until(value => !value.checking, 'the manual check finished');
    assert.equal(state.check.status, 'update_available');
    assert.deepEqual(state.notice, { installedRef: 'v1.0.0', availableRef: 'v1.1.0', releaseUrl: null }, 'Later belonged to the other session');
    assert.ok(gitLaunches().length > count);

    // Unreadable: no automatic contact, and the stored bytes stay as they are.
    count = gitLaunches().length;
    fs.writeFileSync(file, '{"followAppTheme":true,"checkForUpdatesOnSessionStart":"yes"}');
    canvas = await session();
    assert.equal(gitLaunches().length, count, 'an unreadable choice makes no automatic contact');
    assert.equal((await canvas.read()).body.check, null);
    assert.equal(fs.readFileSync(file, 'utf8'), '{"followAppTheme":true,"checkForUpdatesOnSessionStart":"yes"}');

    // The older one-key document keeps checks on, and reading it writes nothing.
    fs.writeFileSync(file, '{"followAppTheme":true}');
    canvas = await session();
    assert.ok(gitLaunches().length > count, 'an earlier appearance-only choice keeps checks on');
    assert.equal((await canvas.read()).body.check.status, 'update_available');
    assert.equal(fs.readFileSync(file, 'utf8'), '{"followAppTheme":true}', 'no backfill on read');

    assert.deepEqual(snapshotFiles(f.temporary), before, 'no check wrote into the project');
    assert.deepEqual(fs.readdirSync(scratch), [], 'no check made a folder, its Git home included');
    for (const canvas of opened) assert.deepEqual(/** @type {any} */ (canvas).sends, [], 'no agent message');
  } finally {
    t.mock.restoreAll();
    for (const canvas of opened) await canvas.close();
    f.cleanup();
  }
});

test('072 Canvas update: pinned, development and unreadable installations never check and offer no check or update', async t => {
  const scratch = updateTemporary(t);
  const launches = updateLaunches(t);
  const cases = /** @type {const} */ ([
    ['pinned', { source_repo: 'https://example.invalid/never-contacted.git', source_ref: 'v1.2.3', installed_ref: 'v1.2.3' },
      { channel: 'pinned', installedRef: 'v1.2.3', sourceRef: 'v1.2.3' }],
    ['development', { source_repo: 'https://example.invalid/never-contacted.git', source_ref: 'main', installed_ref: 'main' },
      { channel: 'development', installedRef: 'main', sourceRef: 'main' }],
    ['latest without a stable installed version', { source_repo: 'https://example.invalid/never-contacted.git', source_ref: 'latest', installed_ref: 'main' },
      { channel: 'unavailable', installedRef: 'main', sourceRef: 'latest' }],
    ['pinned with no recorded installed version', { source_repo: 'https://example.invalid/never-contacted.git', source_ref: 'v1.2.3' },
      { channel: 'unavailable', installedRef: null, sourceRef: 'v1.2.3' }],
    ['missing metadata', null, { channel: 'unavailable', installedRef: null, sourceRef: null }],
  ]);
  for (const [name, manifest, installation] of cases) {
    const f = aboutFixture();
    if (manifest) f.write(manifest);
    const canvas = await updateCanvas(f.root);
    try {
      await canvas.controller.startSessionCheck();
      assert.deepEqual((await canvas.read()).body, { installation, runningRef: installation.installedRef, ...UPDATE_IDLE }, name);
      assert.deepEqual(await canvas.act({ op: 'check' }), { status: 409, body: { error: 'not_eligible' } }, name);
      assert.deepEqual(await canvas.act({ op: 'preview', includePacks: true }), { status: 409, body: { error: 'not_eligible' } }, name);
      assert.deepEqual(canvas.sends, []);
    } finally {
      await canvas.close();
      f.cleanup();
    }
  }
  assert.deepEqual(launches, [], 'no release lookup of any kind');
  assert.deepEqual(fs.readdirSync(scratch), []);
});

test('072 Canvas update: a failed check is only an About result, with no notice, request or message', async t => {
  const f = aboutFixture();
  f.write({ source_repo: pathToFileURL(path.join(f.temporary, 'no-such-upstream')).href, source_ref: 'latest', installed_ref: 'v1.0.0' });
  const scratch = updateTemporary(t);
  const canvas = await updateCanvas(f.root);
  try {
    await canvas.controller.startSessionCheck();
    const state = (await canvas.read()).body;
    assert.equal(state.check.status, 'check_failed');
    assert.match(state.check.message, /could not list the tags of/);
    assert.match(state.check.checkedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, 'About can say when it tried');
    assert.equal(state.notice, null, 'no notice');
    assert.deepEqual(await canvas.act({ op: 'preview', includePacks: true }), { status: 409, body: { error: 'no_update' } });
    assert.deepEqual(canvas.sends, [], 'no agent message');
    const feed = await canvas.feed();
    assert.deepEqual([feed.requests, feed.captures, feed.importRequests], [[], [], []], 'no Needs you request');
    assert.deepEqual(fs.readdirSync(scratch), []);
  } finally {
    await canvas.close();
    f.cleanup();
  }
});

test('072 Canvas update: notice to new session, with one OK after a pack re-preview, and no agent turn', { timeout: 300_000 }, async t => {
  const fixture = await updateFixture();
  preferenceHome(t);
  const scratch = updateTemporary(t);
  const root = newUpdateWorkspace(fixture);
  const before = workTree(root);
  const git = updateGitState(root);
  const canvas = await updateCanvas(root);
  const events = await updateEvents(canvas.instance);
  const launches = updateLaunches(t);
  try {
    await canvas.controller.startSessionCheck();
    let state = (await canvas.read()).body;
    assert.deepEqual(state.notice, { installedRef: 'v1.0.0', availableRef: 'v1.1.0', releaseUrl: null }, 'the notice names both versions');

    // Review update: one dialog, preparing at once with the pack group included.
    state = (await canvas.act({ op: 'preview', includePacks: true })).body;
    assert.deepEqual(state.update, { phase: 'preparing', includePacks: true, packChoice: null, step: null, pack: null, completed: null, total: null });
    state = await canvas.until(value => value.update?.phase !== 'preparing', 'the combined preview');
    assert.equal(state.update.phase, 'ready', JSON.stringify(state.update));
    const combined = state.update;
    assert.match(combined.id, UPDATE_ID_RE);
    assert.deepEqual({ ...combined, id: '<id>' }, {
      phase: 'ready', includePacks: true, packChoice: { names: ['alpha'], checked: true }, id: '<id>',
      fromRef: 'v1.0.0', toRef: 'v1.1.0', releaseUrl: null, branch: 'main',
      counts: {
        core: { added: 1, replaced: 1, removed: 1 },
        metadata: { added: 1, replaced: 2, removed: 0 },
        packs: { alpha: { added: 0, replaced: 1, removed: 0 } },
      },
      changes: [
        { path: UPDATE_MANIFEST, group: 'metadata', pack: null, op: 'replace' },
        { path: UPDATE_PROFILE, group: 'metadata', pack: null, op: 'replace' },
        { path: UPDATE_LOG, group: 'metadata', pack: null, op: 'add' },
        { path: UPDATE_ALPHA, group: 'pack', pack: 'alpha', op: 'replace' },
        { path: UPDATE_REPLACED, group: 'core', pack: null, op: 'replace' },
        { path: UPDATE_ADDED, group: 'core', pack: null, op: 'add' },
        { path: UPDATE_RETIRED, group: 'core', pack: null, op: 'remove' },
      ],
      dirtyPaths: [],
      packs: { eligible: ['alpha'], affected: ['alpha'], unchanged: [], notSelected: [] },
    });
    const preparation = launches.filter(launch => launch.args.includes(UPDATE_ACTION));
    assert.equal(preparation.length, 1, 'one update child prepared it');
    assert.equal(preparation[0].file, process.execPath, 'a Node host runs the child with its own Node');
    assert.deepEqual(preparation[0].args.slice(-2), [UPDATE_ACTION, path.resolve(root)]);
    assert.equal(path.dirname(String(preparation[0].cwd)), scratch, 'the child works in its own root');

    // Untick: a replacement core-only preview, and the first ID is spent.
    state = (await canvas.act({ op: 'preview', includePacks: false })).body;
    assert.deepEqual(state.update.packChoice, { names: ['alpha'], checked: false }, 'the choice stays offered while it prepares again');
    assert.equal(state.update.phase, 'preparing');
    state = await canvas.until(value => value.update?.phase !== 'preparing', 'the core-only preview');
    assert.equal(state.update.phase, 'ready', JSON.stringify(state.update));
    const coreOnly = state.update;
    assert.notEqual(coreOnly.id, combined.id);
    assert.deepEqual(coreOnly.counts, { core: { added: 1, replaced: 1, removed: 1 }, metadata: { added: 1, replaced: 1, removed: 0 }, packs: {} });
    assert.deepEqual(coreOnly.changes.map((/** @type {any} */ change) => change.path).sort(),
      [UPDATE_ADDED, UPDATE_REPLACED, UPDATE_RETIRED, UPDATE_MANIFEST, UPDATE_LOG].sort(), 'no unselected pack change is carried');
    assert.deepEqual(coreOnly.packs, { eligible: ['alpha'], affected: [], unchanged: [], notSelected: ['alpha'] });
    assert.deepEqual(await canvas.act({ op: 'apply', id: combined.id }), { status: 409, body: { error: 'stale' } }, 'a replaced preview never applies');
    await untilEntries(scratch, 1, 'only the live preview keeps a root');
    assert.deepEqual(workTree(root), before, 'preparing changes nothing in the project');

    // One OK.
    state = (await canvas.act({ op: 'apply', id: coreOnly.id })).body;
    assert.equal(state.gate, 'applying');
    assert.equal(state.update.phase, 'applying');
    state = await canvas.until(applicationEnded, 'the update applied');
    assert.equal(state.update.phase, 'applied', JSON.stringify(state.update));
    assert.deepEqual(state.update.existingFailures, [], 'the check found no problem before or after');
    assert.equal(state.gate, 'closed');
    assert.deepEqual(state.installation, { channel: 'latest', installedRef: 'v1.1.0', sourceRef: 'latest' }, 'installed on disk');
    assert.equal(state.runningRef, 'v1.0.0', 'this session still runs the version it started with');
    assert.equal(state.notice, null, 'the notice ends once the update is installed');

    // Exactly the reviewed bytes, uncommitted, with the pack, branch, HEAD and index as they were.
    assert.deepEqual(updateRead(root, UPDATE_REPLACED), updateRead(fixture.root, `up/${UPDATE_REPLACED}`));
    assert.equal(fs.existsSync(path.join(root, ...UPDATE_ADDED.split('/'))), true);
    assert.equal(fs.existsSync(path.join(root, ...UPDATE_RETIRED.split('/'))), false);
    assert.deepEqual(updateRead(root, UPDATE_ALPHA), fixture.alpha, 'the unselected pack keeps its files');
    assert.deepEqual(updateRead(root, UPDATE_PROFILE), before.get(path.join(...UPDATE_PROFILE.split('/'))), 'and its record');
    assert.deepEqual(updateGitState(root), git);
    const after = workTree(root);
    const changed = [...new Set([...before.keys(), ...after.keys()])]
      .filter(file => !file.startsWith(`.git${path.sep}`))
      .filter(file => !(before.get(file) ?? Buffer.alloc(0)).equals(after.get(file) ?? Buffer.alloc(0)));
    assert.deepEqual(changed.map(file => file.split(path.sep).join('/')).sort(), coreOnly.changes.map((/** @type {any} */ change) => change.path).sort());

    // The old server's write gate: no interface asset, no workspace change, and an inert page on reload.
    const page = await call(canvas.instance.url);
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('content-security-policy'), "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
    const text = await page.text();
    assert.match(text, /<h1 id="handoff-title">Start a new session to use Dude v1\.1\.0<\/h1>/);
    assert.match(text, /Dude v1\.1\.0 is installed in this project, but this session still runs v1\.0\.0\./);
    assert.match(text, /The changes are uncommitted on <code>main<\/code>\./);
    assert.equal(/<script|app\.js|\/assets\//i.test(text), false, 'the inert page loads no bundle');
    for (const asset of [...Object.keys(ASSET_ROUTES).filter(route => route !== '/'), ...Object.keys(REVIEW_ASSET_ROUTES)]) {
      assert.equal((await call(canvas.instance.url, { path: asset })).status, 404, `${asset} is not served after the write gate`);
    }
    const origin = new URL(canvas.instance.url).origin;
    for (const route of ['/api/packs/action', '/api/packs/sources', '/api/imports/request', '/api/needs-you/respond', '/api/needs-you/capture']) {
      const refused = await call(canvas.instance.url, { path: route, method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
      assert.deepEqual([refused.status, await refused.json()], [409, { error: 'new_session_required' }], route);
    }
    for (const body of [{ op: 'check' }, { op: 'preview', includePacks: true }, { op: 'apply', id: coreOnly.id }]) {
      assert.deepEqual(await canvas.act(body), { status: 409, body: { error: 'new_session_required' } }, body.op);
    }
    assert.deepEqual(await canvas.act({ op: 'cancel' }), { status: 409, body: { error: 'too_late' } });
    // Another Canvas of the same process is gated too.
    const other = await openInstance(`update-other-${randomUUID()}`, () => {}, Object.freeze({ complete: true }), { root }, null, canvas.controller);
    assert.match(await (await call(other.url)).text(), /Start a new session to use Dude v1\.1\.0/);
    await closeInstance(/** @type {any} */ (other).instanceId);

    // No agent turn, request or message, and every root is gone.
    assert.deepEqual(canvas.sends, []);
    const feed = await canvas.feed();
    assert.deepEqual([feed.requests, feed.captures, feed.importRequests], [[], [], []]);
    await untilEmpty(scratch, 'the update roots');
    assert.ok(events.seen.count >= 6, `the stream invalidated the state as it changed: ${events.seen.count} events`);
    assert.equal(events.seen.text.includes('v1.1.0'), false, 'events carry no update payload');
    assert.equal(launches.filter(launch => launch.args.includes(UPDATE_ACTION)).length, 3, 'two previews and one application');

    // A new session reads the installed version and finds it up to date.
    const next = await updateCanvas(root);
    try {
      await next.controller.startSessionCheck();
      const fresh = (await next.read()).body;
      assert.equal(fresh.runningRef, 'v1.1.0');
      assert.equal(fresh.check.status, 'up_to_date');
      assert.equal(fresh.notice, null);
      assert.equal(fresh.gate, 'open');
    } finally { await next.close(); }
  } finally {
    t.mock.restoreAll();
    events.close();
    await canvas.close();
  }
});

test('072 Canvas update: Cancel and closing the Canvas end a preparation before it writes, under the release check\'s closed Git environment', { timeout: 300_000 }, async t => {
  const fixture = await updateFixture();
  preferenceHome(t);
  const scratch = updateTemporary(t);
  const root = newUpdateWorkspace(fixture);
  const before = workTree(root);
  // User variables that must never reach the child.
  const planted = { GH_TOKEN: 'planted-token', GIT_ASKPASS: 'planted-askpass', HTTPS_PROXY: 'http://127.0.0.1:9', NODE_OPTIONS: '--no-warnings',
    GIT_CONFIG_GLOBAL: path.join(scratch, 'planted.gitconfig'), GIT_CONFIG_PARAMETERS: "'credential.helper=planted'" };
  const restored = Object.fromEntries(Object.keys(planted).map(key => [key, process.env[key]]));
  Object.assign(process.env, planted);
  t.after(() => {
    for (const [key, value] of Object.entries(restored)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const launches = updateLaunches(t);
  const canvas = await updateCanvas(root);
  try {
    await canvas.controller.startSessionCheck();
    assert.equal((await canvas.read()).body.check.status, 'update_available');

    // Cancel while it prepares: the child stops what it started and the root goes.
    let state = (await canvas.act({ op: 'preview', includePacks: true })).body;
    assert.equal(state.update.phase, 'preparing');
    await canvas.until(value => value.update?.phase !== 'preparing' || value.update.step !== null, 'the child reported its first activity');
    state = (await canvas.act({ op: 'cancel' })).body;
    assert.equal(state.update, null);
    await untilEmpty(scratch, 'the cancelled preparation\'s root');
    assert.deepEqual((await canvas.read()).body.kept, []);

    // Its environment is the release check's own, with its home moved into the child's root.
    const [child] = launches.filter(launch => launch.args.includes(UPDATE_ACTION));
    const { args: checkArgs, env: checkEnv } = releaseCheckCommand('', process.env);
    const temporary = String(child.cwd);
    assert.equal(path.dirname(temporary), scratch);
    const home = path.join(temporary, 'home');
    const expected = Object.keys(checkEnv).filter(key => key !== 'GIT_DIR').concat('GIT_CONFIG_PARAMETERS', 'DUDE_CANVAS_UPGRADE_ACTION', 'TMPDIR');
    assert.deepEqual(Object.keys(child.env).map(key => key.toUpperCase()).sort(), [...new Set(expected.map(key => key.toUpperCase()))].sort(),
      'nothing else of this process\'s environment reaches the child');
    for (const key of Object.keys(planted)) {
      assert.notEqual(child.env[key], planted[key], `${key} is the check's or absent, never this process's`);
    }
    assert.deepEqual([child.env.TEMP, child.env.TMP, child.env.TMPDIR], [temporary, temporary, temporary]);
    assert.equal(child.env.HOME, home);
    assert.equal(child.env.GIT_CONFIG_GLOBAL, path.join(home, '.gitconfig'));
    assert.equal(child.env.XDG_CONFIG_HOME, path.join(home, '.config'));
    assert.equal(child.env.GIT_CONFIG_NOSYSTEM, '1');
    assert.equal(child.env.GIT_TERMINAL_PROMPT, '0');
    assert.equal(child.env.GIT_ALLOW_PROTOCOL, 'file:git:http:https');
    if (process.platform === 'win32') {
      assert.equal(child.env.USERPROFILE, home);
      assert.equal(`${child.env.HOMEDRIVE}${child.env.HOMEPATH}`, home);
    }
    const settings = checkArgs.flatMap((arg, index) => (arg === '-c' ? [checkArgs[index + 1]] : []));
    assert.ok(settings.includes('credential.helper=') && settings.includes('http.emptyAuth=false'));
    assert.equal(child.env.GIT_CONFIG_PARAMETERS, settings.map(setting => `'${setting}'`).join(' '), 'every check setting reaches every Git');
    assert.deepEqual(JSON.parse(child.env.DUDE_CANVAS_UPGRADE_ACTION), { op: 'prepare', includePacks: true });

    // Cancel of a ready result releases its root.
    await canvas.act({ op: 'preview', includePacks: false });
    state = await canvas.until(value => value.update?.phase !== 'preparing', 'a ready preview');
    assert.equal(state.update.phase, 'ready');
    assert.equal(fs.readdirSync(scratch).length, 1);
    assert.equal((await canvas.act({ op: 'cancel' })).body.update, null);
    await untilEmpty(scratch, 'the discarded result\'s root');
    assert.deepEqual(await canvas.act({ op: 'apply', id: state.update.id }), { status: 409, body: { error: 'stale' } });

    // Closing the Canvas that started a preparation ends it; another Canvas then sees no update.
    const other = await openInstance(`update-viewer-${randomUUID()}`, () => {}, Object.freeze({ complete: true }), { root }, null, canvas.controller);
    await canvas.act({ op: 'preview', includePacks: true });
    await canvas.close();
    await untilEmpty(scratch, 'the closed Canvas\'s preparation root');
    assert.deepEqual((await updatesRoute(other)).body.update, null);
    await closeInstance(/** @type {any} */ (other).instanceId);

    assert.deepEqual(workTree(root), before, 'Cancel and closing changed nothing in the project');
    assert.deepEqual(canvas.sends, []);
  } finally {
    t.mock.restoreAll();
    await canvas.close();
  }
});

test('072 Canvas update: a touched file that changed after the preview makes OK write nothing, and Prepare again then applies once', { timeout: 300_000 }, async t => {
  const fixture = await updateFixture();
  preferenceHome(t);
  const scratch = updateTemporary(t);
  const root = newUpdateWorkspace(fixture);
  const git = updateGitState(root);
  const canvas = await updateCanvas(root);
  try {
    await canvas.controller.startSessionCheck();
    await canvas.act({ op: 'preview', includePacks: false });
    let state = await canvas.until(value => value.update?.phase !== 'preparing', 'the preview');
    assert.equal(state.update.phase, 'ready');
    // A local edit to a touched file after the preview.
    const edit = Buffer.from('a local edit after the preview\n');
    updateWrite(root, UPDATE_REPLACED, edit);
    const edited = workTree(root);
    state = (await canvas.act({ op: 'apply', id: state.update.id })).body;
    assert.equal(state.gate, 'applying');
    state = await canvas.until(applicationEnded, 'the refused apply');
    assert.equal(state.update.phase, 'nothing_changed', JSON.stringify(state.update));
    assert.match(state.update.message, new RegExp(`${UPDATE_REPLACED.replaceAll('.', '\\.')} changed since the preview`));
    assert.equal(state.gate, 'open', 'a refusal before writing reopens the gate');
    assert.deepEqual(workTree(root), edited, 'nothing was written');
    assert.equal((await call(canvas.instance.url, { path: '/assets/app.css' })).status, 200, 'the old Canvas serves its stylesheet again');
    assert.equal((await call(canvas.instance.url, { path: '/assets/app.js' })).status, 200, 'the old Canvas serves its interface again');
    assert.equal((await call(canvas.instance.url)).headers.get('content-security-policy'), `frame-src ${new URL(canvas.instance.url).origin}/review-source/`);
    await untilEmpty(scratch, 'the refused result\'s root');

    // Prepare again: the edit is now a known dirty path, and two simultaneous OKs apply once.
    await canvas.act({ op: 'preview', includePacks: false });
    state = await canvas.until(value => value.update?.phase !== 'preparing', 'the fresh preview');
    assert.equal(state.update.phase, 'ready');
    assert.deepEqual(state.update.dirtyPaths, [UPDATE_REPLACED]);
    const answers = await Promise.all([canvas.act({ op: 'apply', id: state.update.id }), canvas.act({ op: 'apply', id: state.update.id })]);
    assert.deepEqual(answers.map(answer => answer.status).sort(), [200, 409]);
    assert.deepEqual(answers.find(answer => answer.status === 409)?.body, { error: 'update_in_progress' }, 'a duplicate OK writes nothing');
    state = await canvas.until(applicationEnded, 'the update applied');
    assert.equal(state.update.phase, 'applied', JSON.stringify(state.update));
    assert.deepEqual(updateRead(root, UPDATE_REPLACED), updateRead(fixture.root, `up/${UPDATE_REPLACED}`), 'the warned edit was replaced');
    assert.deepEqual(updateGitState(root), git);
    await untilEmpty(scratch, 'the applied result\'s root');
    assert.deepEqual(canvas.sends, []);
  } finally {
    await canvas.close();
  }
});

test('072 Canvas update: closing the Canvas after OK cancels nothing, a new check failure restores every file, and a reload gets only the inert page', { timeout: 300_000 }, async t => {
  const fixture = await updateFixture();
  preferenceHome(t);
  const scratch = updateTemporary(t);
  const root = newUpdateWorkspace(fixture, fixture.restore);
  const before = workTree(root);
  const git = updateGitState(root);
  const canvas = await updateCanvas(root);
  try {
    await canvas.controller.startSessionCheck();
    assert.equal((await canvas.read()).body.check.availableRef, 'v1.2.0');
    await canvas.act({ op: 'preview', includePacks: true });
    let state = await canvas.until(value => value.update?.phase !== 'preparing', 'the preview');
    assert.equal(state.update.phase, 'ready', JSON.stringify(state.update));
    assert.equal(state.update.packChoice, null, 'a pack from another upstream is never in the group');
    assert.deepEqual(state.update.packs.eligible, []);
    await canvas.act({ op: 'apply', id: state.update.id });
    // Closing the Canvas after OK cancels nothing: the update finishes or restores.
    await canvas.close();
    const deadline = performance.now() + 120_000;
    while (!applicationEnded(state = await canvas.controller.read())) {
      assert.ok(performance.now() < deadline, 'the update ended');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(state.update.phase, 'restored', JSON.stringify(state.update));
    assert.match(state.update.message, /introduced 1 new bundle check failure/);
    assert.equal(state.update.newFailures.length, 1);
    assert.match(state.update.newFailures[0], /dude-broken/);
    assert.equal(state.gate, 'closed', 'files were written, so the gate stays closed');
    assert.equal(state.installation.installedRef, 'v1.0.0');
    assert.deepEqual(workTree(root), before, 'every file was restored');
    assert.deepEqual(updateGitState(root), git);
    // A reload, here in another Canvas of the same process, gets only the inert page.
    const other = await openInstance(`update-reload-${randomUUID()}`, () => {}, Object.freeze({ complete: true }), { root }, null, canvas.controller);
    try {
      const text = await (await call(other.url)).text();
      assert.match(text, /<h1 id="handoff-title">Start a new session to keep using Canvas<\/h1>/);
      assert.match(text, /The update didn't finish, and Dude restored your files\./);
      assert.equal(/<script/i.test(text), false);
      assert.equal((await call(other.url, { path: '/assets/app.css' })).status, 404);
      assert.equal((await call(other.url, { path: '/assets/app.js' })).status, 404);
      assert.deepEqual(await updatesRoute(other, { op: 'preview', includePacks: false }), { status: 409, body: { error: 'new_session_required' } });
    } finally {
      await closeInstance(/** @type {any} */ (other).instanceId);
    }
    await untilEmpty(scratch, 'the restored result\'s root');
    assert.deepEqual(canvas.sends, []);
  } finally {
    await canvas.close();
  }
});

test('072 Canvas update: an unconfirmed restoration names its paths on the inert page and is never repeated', { timeout: 300_000 }, async t => {
  const fixture = await updateFixture();
  preferenceHome(t);
  const scratch = updateTemporary(t);
  const root = newUpdateWorkspace(fixture, fixture.unconfirmed);
  const canvas = await updateCanvas(root);
  try {
    await canvas.controller.startSessionCheck();
    await canvas.act({ op: 'preview', includePacks: false });
    let state = await canvas.until(value => value.update?.phase !== 'preparing', 'the preview');
    assert.equal(state.update.phase, 'ready', JSON.stringify(state.update));
    const id = state.update.id;
    await canvas.act({ op: 'apply', id });
    state = await canvas.until(applicationEnded, 'the unconfirmed apply');
    assert.equal(state.update.phase, 'restoration_unconfirmed', JSON.stringify(state.update));
    assert.deepEqual(state.update.paths, [UPDATE_REPLACED]);
    assert.match(state.update.message, /EBUSY/);
    assert.equal(state.gate, 'closed');
    const text = await (await call(canvas.instance.url)).text();
    assert.match(text, /Dude couldn't confirm that these files were put back:/);
    assert.ok(text.includes(`<li><code>${UPDATE_REPLACED}</code></li>`), 'the page names the path to inspect');
    assert.match(text, /Inspect them before you start a new session, for example with git status\./);
    assert.deepEqual(await canvas.act({ op: 'apply', id }), { status: 409, body: { error: 'new_session_required' } }, 'never repeated');
    assert.equal((await canvas.read()).body.update.phase, 'restoration_unconfirmed');
    await untilEmpty(scratch, 'the applied result\'s root');
  } finally {
    await canvas.close();
  }
});

/**
 * The held bundle check's markers beside one consumer (see `UPDATE_HELD_LINT`):
 * whether its run before or after writing is waiting, and letting it go.
 * @param {string} root
 */
function heldCheck(root) {
  /** @param {string} name */
  const marker = name => path.join(path.dirname(root), `${path.basename(root)}.${name}`);
  return {
    /** @param {'before' | 'after'} run */
    waiting: run => fs.existsSync(marker(`${run}-waiting`)),
    /** @param {'before' | 'after'} run */
    go: run => fs.writeFileSync(marker(`${run}-go`), ''),
    release() { for (const run of ['before', 'after']) fs.writeFileSync(marker(`${run}-go`), ''); },
  };
}

/**
 * Hold two kinds of Canvas child at one point each, through a preload that
 * NODE_OPTIONS gives every child this process starts with its own environment:
 * a catalog reader of an added source's candidate document, before it reads,
 * and a pack action child, before it asks its write gate. A held child marks
 * `<kind>-reached` in `folder` and goes on once `<kind>-go` exists there, or
 * after 30 seconds. The update child gets its own closed environment and is
 * never held.
 * @param {import('node:test').TestContext} t
 * @param {string} folder
 */
function holdCanvasChildren(t, folder) {
  const preload = path.join(folder, 'hold.mjs');
  fs.writeFileSync(preload, [
    "import fs from 'node:fs';",
    "import path from 'node:path';",
    `const folder = ${JSON.stringify(folder)};`,
    'const hold = (kind) => {',
    "  fs.writeFileSync(path.join(folder, kind + '-reached'), '');",
    "  for (let waited = 0; waited < 30000 && !fs.existsSync(path.join(folder, kind + '-go')); waited += 20) {",
    '    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);',
    '  }',
    '};',
    'let request = null;',
    `try { request = JSON.parse(process.env[${JSON.stringify(CATALOG_REQUEST_ENV)}] ?? 'null'); } catch {}`,
    "if (request?.document === 'candidate') hold('source');",
    'const send = process.send;',
    "if (typeof send === 'function') {",
    '  process.send = function (message, ...rest) {',
    "    if (message?.type === 'gate') hold('gate');",
    '    return send.call(this, message, ...rest);',
    '  };',
    '}',
    '',
  ].join('\n'));
  t.after(preloadIntoChildren(preload));
  return {
    /** @param {'source' | 'gate'} kind */
    reached: kind => fs.existsSync(path.join(folder, `${kind}-reached`)),
    /** @param {'source' | 'gate'} kind */
    go: kind => fs.writeFileSync(path.join(folder, `${kind}-go`), ''),
    release() { for (const kind of ['source', 'gate']) fs.writeFileSync(path.join(folder, `${kind}-go`), ''); },
  };
}

/**
 * One same-origin JSON POST to a Canvas route.
 * @param {{ server: import('node:http').Server, url: string }} instance @param {string} route @param {unknown} body
 * @returns {Promise<{ status: number | undefined, body: any }>}
 */
const canvasPost = (instance, route, body) => rawJson(instance.server, {
  path: route, method: 'POST',
  headers: { host: new URL(instance.url).host, origin: new URL(instance.url).origin, 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/**
 * The same POST, with its body sent only when `send` runs. The request asks
 * `Expect: 100-continue`, which Node's server answers before it hands the
 * request on, so once `admitted` resolves, every check the route makes before
 * reading a body has run, and the route waits for the body. `abandon` settles
 * a request whose body was never sent, as a case that failed early must.
 * @param {{ url: string }} instance @param {string} route @param {unknown} body
 */
function canvasPostLater(instance, route, body) {
  const url = new URL(instance.url);
  const text = JSON.stringify(body);
  const request = http.request({ host: '127.0.0.1', port: url.port, method: 'POST', path: route, headers: {
    host: url.host, origin: url.origin, 'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(text)), expect: '100-continue',
  } });
  /** @type {Promise<{ status: number | undefined, body: any }>} */
  const answered = new Promise((resolve, reject) => {
    request.once('response', response => {
      /** @type {Buffer[]} */
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
    });
    request.once('error', reject);
  });
  const admitted = new Promise(resolve => request.once('continue', () => resolve(undefined)));
  let sent = false;
  return {
    admitted,
    answered,
    send() { if (!sent) { sent = true; request.end(text); } },
    abandon() { if (!sent) request.destroy(); },
  };
}

test('072 Canvas update: Applying becomes Checking only when the engine starts its bundle check after writing, which the parent hears while that check holds the child', { timeout: 300_000 }, async t => {
  const fixture = await updateFixture();
  preferenceHome(t);
  const scratch = updateTemporary(t);
  const root = newUpdateWorkspace(fixture, fixture.checking);
  const held = heldCheck(root);
  const added = path.join(root, ...UPDATE_ADDED.split('/'));
  const canvas = await updateCanvas(root);
  const events = await updateEvents(canvas.instance);
  try {
    await canvas.controller.startSessionCheck();
    await canvas.act({ op: 'preview', includePacks: false });
    let state = await canvas.until(value => value.update?.phase !== 'preparing', 'the preview');
    assert.equal(state.update.phase, 'ready', JSON.stringify(state.update));

    // OK: while the bundle check before writing runs, the update is Applying, however long it takes.
    state = (await canvas.act({ op: 'apply', id: state.update.id })).body;
    assert.deepEqual([state.gate, state.update.phase], ['applying', 'applying']);
    await eventually(() => held.waiting('before'), 'the bundle check before writing');
    await new Promise(resolve => setTimeout(resolve, 500));
    state = (await canvas.read()).body;
    assert.deepEqual([state.gate, state.update.phase], ['applying', 'applying'], 'no timer turns Applying into Checking');
    assert.equal(fs.existsSync(added), false, 'nothing is written yet');
    const applying = state.update;
    const seen = events.seen.count;

    // Every file is written and the check after writing starts: the parent hears it while that check holds the child.
    held.go('before');
    await eventually(() => held.waiting('after'), 'the bundle check after writing');
    state = await untilUpdates(canvas.instance, value => value.update?.phase !== 'applying', 'Checking', 10_000);
    assert.deepEqual([state.gate, state.update.phase], ['applying', 'checking'], JSON.stringify(state.update));
    assert.deepEqual(state.update, { ...applying, phase: 'checking' }, 'Checking has the same keys as Applying');
    assert.equal(fs.existsSync(added), true, 'every file was written before Checking');
    await eventually(() => events.seen.count > seen, 'an updates event for Checking');
    assert.deepEqual(await canvas.act({ op: 'cancel' }), { status: 409, body: { error: 'too_late' } });
    assert.match(await (await call(canvas.instance.url)).text(), /<h1 id="handoff-title">Dude is updating this project<\/h1>/);
    assert.equal((await canvas.read()).body.update.phase, 'checking', 'Checking lasts while the check runs');

    // The check ends, and the outcome follows Checking.
    held.go('after');
    state = await canvas.until(value => value.update?.phase !== 'checking', 'the outcome');
    assert.deepEqual([state.update.phase, state.gate], ['applied', 'closed'], JSON.stringify(state.update));
    assert.deepEqual(state.kept, []);
    await untilEmpty(scratch, 'the applied result\'s root');
    assert.deepEqual(canvas.sends, []);
  } finally {
    held.release();
    events.close();
    await canvas.close();
  }
});

test('072 Canvas update: a Canvas change admitted before OK that has not written is refused at its last check, and one whose body arrives after OK never starts', { timeout: 300_000 }, async t => {
  const fixture = await updateFixture();
  preferenceHome(t);
  updateTemporary(t);
  const root = newUpdateWorkspace(fixture, fixture.checking);
  // A pack the project's own library offers, and a folder source with another one.
  updatePack(root, 'beta', 'v1');
  const folder = fs.mkdtempSync(path.join(fixture.root, 'hold-'));
  // A folder of packs, which the source reads as given.
  const team = path.join(folder, 'team', 'packs');
  updatePack(path.dirname(team), 'gamma', 'v1');
  const holds = holdCanvasChildren(t, folder);
  const held = heldCheck(root);
  const launches = updateLaunches(t);
  const packChildren = () => launches.filter(launch => launch.args.includes(PACK_ACTION)).length;
  const canvas = await updateCanvas(root);
  const viewers = [`update-gate-source-${randomUUID()}`, `update-gate-remove-${randomUUID()}`];
  const [sourcing, removing] = await Promise.all(viewers.map(id => openInstance(id, () => {}, Object.freeze({ complete: true }), { root },
    canvas.provider, canvas.controller)));
  /** @type {Promise<unknown>[]} */
  const pending = [];
  /** Settles the late removal when the case fails before its body is sent. */
  let abandonLate = () => {};
  try {
    await canvas.controller.startSessionCheck();
    await canvas.act({ op: 'preview', includePacks: false });
    let state = await canvas.until(value => value.update?.phase !== 'preparing', 'the preview');
    assert.equal(state.update.phase, 'ready', JSON.stringify(state.update));
    const ready = state.update;
    const install = await canvasPost(canvas.instance, '/api/packs/action', { op: 'preview', operation: 'install', name: 'beta' });
    const remove = await canvasPost(removing, '/api/packs/action', { op: 'preview', operation: 'remove', name: 'alpha' });
    assert.deepEqual([install.status, typeof install.body.token, remove.status, typeof remove.body.token], [200, 'string', 200, 'string'],
      JSON.stringify([install.body, remove.body]));

    // Three Canvas changes, all admitted before OK, none written: an install before its write gate, a
    // removal whose body has not arrived, and a source add reading its catalog.
    const installing = canvasPost(canvas.instance, '/api/packs/action', { op: 'apply', token: install.body.token });
    pending.push(installing);
    await eventually(() => holds.reached('gate'), 'the install to reach its write gate');
    const late = canvasPostLater(removing, '/api/packs/action', { op: 'apply', token: remove.body.token });
    abandonLate = late.abandon;
    pending.push(late.answered);
    await late.admitted;
    const adding = canvasPost(sourcing, '/api/packs/sources', { op: 'add', location: team, sourcesRevision: 'absent' });
    pending.push(adding);
    await eventually(() => holds.reached('source'), 'the source add to read its catalog');
    const children = packChildren();

    // OK from the first Canvas: none of them can commit without asking the gate again, so none holds it.
    state = (await canvas.act({ op: 'apply', id: ready.id })).body;
    assert.deepEqual([state.gate, state.update.phase], ['applying', 'applying']);

    // The source add read its catalog, and its last check before saving refuses it.
    holds.go('source');
    assert.deepEqual(await adding, { status: 409, body: { error: 'update_in_progress' } });
    assert.equal(fs.existsSync(path.join(root, PACK_SOURCES_PATH)), false, 'no source was saved');
    // The update holds its gate while its bundle check before writing runs.
    await eventually(() => held.waiting('before'), 'the bundle check before writing');
    // The removal's body arrives only now: it is refused before any child starts.
    late.send();
    assert.deepEqual(await late.answered, { status: 409, body: { error: 'update_in_progress' } });
    assert.equal(packChildren(), children, 'the late removal started no child');
    // The install asks its write gate, which now says no.
    holds.go('gate');
    assert.deepEqual(await installing, { status: 409, body: { error: 'update_in_progress' } });

    // The update finishes, and none of the three changed anything.
    held.release();
    state = await canvas.until(applicationEnded, 'the outcome');
    assert.deepEqual([state.update.phase, state.gate], ['applied', 'closed'], JSON.stringify(state.update));
    const status = cmdStatus({ root });
    assert.deepEqual(status.ok && Object.keys(status.result.installed), ['alpha'], 'alpha stays installed and beta was not installed');
    assert.deepEqual(updateRead(root, UPDATE_ALPHA), fixture.alpha);
    assert.equal(fs.existsSync(path.join(root, '.github/agents/dude-pack-beta-worker.agent.md')), false);
    assert.equal(fs.existsSync(path.join(root, PACK_SOURCES_PATH)), false);
    assert.deepEqual(canvas.sends, []);
  } finally {
    holds.release();
    held.release();
    abandonLate();
    await Promise.allSettled(pending);
    for (const id of viewers) await closeInstance(id);
    await canvas.close();
  }
});

test('072 Canvas update: OK is busy while another Canvas change can still write, and the same ready update applies once that change ends', { timeout: 300_000 }, async t => {
  const fixture = await updateFixture();
  preferenceHome(t);
  updateTemporary(t);
  const root = newUpdateWorkspace(fixture);
  updatePack(root, 'beta', 'v1');
  const writes = atFirstPackWrite(t, /** @type {any} */ ({ temporary: fs.mkdtempSync(path.join(fixture.root, 'busy-')), root }), 'hold');
  const canvas = await updateCanvas(root);
  const otherId = `update-busy-${randomUUID()}`;
  const other = await openInstance(otherId, () => {}, Object.freeze({ complete: true }), { root }, canvas.provider, canvas.controller);
  /** @type {Promise<{ status: number | undefined, body: any }> | null} */
  let installing = null;
  try {
    await canvas.controller.startSessionCheck();
    await canvas.act({ op: 'preview', includePacks: false });
    let state = await canvas.until(value => value.update?.phase !== 'preparing', 'the preview');
    assert.equal(state.update.phase, 'ready', JSON.stringify(state.update));
    const ready = state.update;

    // A pack install in the first Canvas passes its write gate and is held at its first write.
    const preview = await canvasPost(canvas.instance, '/api/packs/action', { op: 'preview', operation: 'install', name: 'beta' });
    assert.equal(typeof preview.body.token, 'string', JSON.stringify(preview.body));
    installing = canvasPost(canvas.instance, '/api/packs/action', { op: 'apply', token: preview.body.token });
    await eventually(writes.reached, 'the install to reach its first write');

    // OK from the other Canvas waits for it, and nothing changes.
    assert.deepEqual(await updatesRoute(other, { op: 'apply', id: ready.id }), { status: 409, body: { error: 'busy' } });
    state = (await canvas.read()).body;
    assert.deepEqual([state.gate, state.update], ['open', ready], 'the same ready update is still offered');

    writes.release();
    const installed = await installing;
    assert.deepEqual([installed.status, installed.body.ok], [200, true], JSON.stringify(installed.body));

    // That change has ended: the same OK now applies the update.
    state = (await updatesRoute(other, { op: 'apply', id: ready.id })).body;
    assert.equal(state.gate, 'applying');
    state = await canvas.until(applicationEnded, 'the outcome');
    assert.equal(state.update.phase, 'applied', JSON.stringify(state.update));
    const status = cmdStatus({ root });
    assert.equal(status.ok && Object.hasOwn(status.result.installed, 'beta'), true, 'the install finished before the update');
    assert.deepEqual(canvas.sends, []);
  } finally {
    writes.release();
    await installing?.catch(() => null);
    await closeInstance(otherId);
    await canvas.close();
  }
});

test('072 Canvas update: a temporary folder whose cleanup cannot be confirmed stays listed with why after Cancel and after a replacement, for the rest of the session', { timeout: 300_000 }, async t => {
  const fixture = await updateFixture();
  preferenceHome(t);
  const scratch = updateTemporary(t);
  const root = newUpdateWorkspace(fixture, fixture.kept);
  const before = workTree(root);
  const canvas = await updateCanvas(root);
  const events = await updateEvents(canvas.instance);
  const otherId = `update-kept-${randomUUID()}`;
  const reason = 'The folder holds material that a process the update started may still use.';
  /** @param {boolean} includePacks */
  const staging = async includePacks => {
    await canvas.act({ op: 'preview', includePacks });
    return canvas.until(value => value.update?.step === 'staging-core', 'the preparation to stage');
  };
  /** @param {number} count @param {string} label */
  const keptCount = (count, label) => canvas.until(value => value.kept.length === count, label);
  try {
    await canvas.controller.startSessionCheck();

    // Cancel: the preparation's process cannot be confirmed stopped, so its root stays, listed with why.
    await staging(true);
    let seen = events.seen.count;
    assert.equal((await canvas.act({ op: 'cancel' })).body.update, null, 'Cancel closes the update at once');
    let state = await keptCount(1, 'the cancelled preparation\'s root to be listed');
    assert.equal(state.update, null);
    const [first] = state.kept;
    assert.deepEqual(first, { root: first.root, reason });
    assert.equal(path.dirname(first.root), scratch, 'the update\'s own temporary root');
    assert.ok(fs.readdirSync(first.root).some(name => name.startsWith('dude-up-')), 'its material is kept');
    await eventually(() => events.seen.count > seen, 'an updates event for the kept root');

    // A replacement: the replaced preparation's root is listed too, and the replacement goes on.
    await staging(true);
    seen = events.seen.count;
    await canvas.act({ op: 'preview', includePacks: false });
    state = await keptCount(2, 'the replaced preparation\'s root to be listed');
    assert.equal(state.update?.phase, 'preparing', 'the replacement goes on');
    await eventually(() => events.seen.count > seen, 'an updates event for the second kept root');
    await canvas.until(value => value.update?.step === 'staging-core', 'the replacement to stage');
    await canvas.act({ op: 'cancel' });
    state = await keptCount(3, 'the last preparation\'s root to be listed');

    // In the order kept, never cleared in this session, and the same in every Canvas of it.
    assert.equal(state.kept[0].root, first.root);
    assert.equal(new Set(state.kept.map((/** @type {any} */ entry) => entry.root)).size, 3);
    for (const entry of state.kept) {
      assert.deepEqual(entry, { root: entry.root, reason });
      assert.equal(fs.existsSync(entry.root), true, `${entry.root} is kept`);
    }
    await canvas.act({ op: 'later' });
    await canvas.act({ op: 'check' });
    const checked = await canvas.until(value => !value.checking, 'a later check');
    assert.deepEqual(checked.kept, state.kept, 'neither Later nor a new check clears the list');
    const other = await openInstance(otherId, () => {}, Object.freeze({ complete: true }), { root }, null, canvas.controller);
    assert.deepEqual((await updatesRoute(other)).body.kept, state.kept);
    assert.deepEqual(workTree(root), before, 'nothing in the project changed');
    assert.deepEqual(canvas.sends, []);
  } finally {
    events.close();
    await closeInstance(otherId);
    await canvas.close();
  }
});

test('072 Canvas update: the inert page lists every temporary folder this session kept, with why, and the cleanup an outcome reported after its Canvas closed, all escaped', { timeout: 300_000 }, async t => {
  const fixture = await updateFixture();
  preferenceHome(t);
  // Every root this case keeps holds characters that HTML must escape; a Windows path cannot hold `<` or `>`.
  const scratch = updateTemporary(t, process.platform === 'win32' ? 'dude-cu-tmp-a&b-' : 'dude-cu-tmp-a<&>b-');
  const root = newUpdateWorkspace(fixture, fixture.retaining);
  const go = path.join(path.dirname(root), `${path.basename(root)}.apply-go`);
  const canvas = await updateCanvas(root);
  const otherId = `update-inert-kept-${randomUUID()}`;
  /** Text as the inert page escapes it. @param {string} value */
  const escaped = value => value.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
  /** One kept folder as the inert page lists it. @param {{ root: string, reason: string }} entry */
  const listed = entry => `<li><code>${escaped(entry.root)}</code>: ${escaped(entry.reason)}</li>`;
  try {
    await canvas.controller.startSessionCheck();

    // The first preparation keeps its root once it is replaced, and the replacement is ready.
    await canvas.act({ op: 'preview', includePacks: false });
    await canvas.until(value => value.update?.step === 'staging-core', 'the first preparation to stage');
    await canvas.act({ op: 'preview', includePacks: false });
    let state = await canvas.until(value => value.kept.length === 1 && value.update?.phase !== 'preparing',
      'the replaced preparation\'s root to be kept and the replacement to be ready');
    assert.equal(state.update.phase, 'ready', JSON.stringify(state.update));
    const [replaced] = state.kept;
    assert.deepEqual(replaced, { root: replaced.root, reason: 'The folder holds material that a process the update started may still use.' });
    assert.equal(path.dirname(replaced.root), scratch);

    // OK: while the replacement applies, a reload already lists the folder kept before it.
    state = (await canvas.act({ op: 'apply', id: state.update.id })).body;
    assert.equal(state.gate, 'applying');
    const other = await openInstance(otherId, () => {}, Object.freeze({ complete: true }), { root }, null, canvas.controller);
    let text = await (await call(other.url)).text();
    assert.match(text, /<h1 id="handoff-title">Dude is updating this project<\/h1>/);
    assert.ok(text.includes(`<ul>${listed(replaced)}</ul>`), 'the kept folder and why, escaped');

    // The Canvas that asked closes, and only then does the application end, without answering: its own root is kept too.
    await canvas.close();
    fs.writeFileSync(go, '');
    const deadline = performance.now() + 120_000;
    while (!applicationEnded(state = await canvas.controller.read()) || state.kept.length < 2) {
      assert.ok(performance.now() < deadline, `the application ended and its root was kept: ${JSON.stringify(state.kept)}`);
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(state.update.phase, 'restoration_unconfirmed', JSON.stringify(state.update));
    const applying = state.kept[1];
    assert.deepEqual(applying, { root: applying.root, reason: 'A process the update started could not be confirmed stopped.' });
    assert.equal(path.dirname(applying.root), scratch);
    assert.equal(state.update.cleanup,
      `The update's temporary folder was kept at ${applying.root} because a process the update started could not be confirmed stopped.`);

    // A reload shows the outcome, its cleanup, and every folder kept this session with why, escaped and with no script.
    text = await (await call(other.url)).text();
    assert.match(text, /<h1 id="handoff-title">Start a new session to keep using Canvas<\/h1>/);
    assert.ok(text.includes(`<p>${escaped(state.update.cleanup)}</p>`), 'the outcome\'s cleanup sentence');
    assert.ok(text.includes('<p>Dude kept these temporary folders because it couldn\'t confirm that they were cleaned up:</p>'));
    assert.ok(text.includes(`<ul>${listed(replaced)}${listed(applying)}</ul>`), 'both folders, in the order kept');
    assert.ok(text.includes('<p>Remove them yourself once nothing uses them.</p>'));
    assert.equal(text.includes(scratch), false, 'no root appears unescaped');
    assert.equal(/<script|<link\b|\bsrc=/i.test(text), false, 'the page still loads nothing');
    assert.deepEqual(canvas.sends, []);
  } finally {
    fs.writeFileSync(go, '');
    await closeInstance(otherId);
    await canvas.close();
  }
});

test('072 Canvas update: a Node host runs the update child with its own Node, and the CLI\'s single executable uses the node on PATH', () => {
  const root = path.resolve('workspace-root');
  assert.deepEqual(nodeChildLaunch(root, UPDATE_ACTION), { command: process.execPath, args: [UPDATE_ACTION, root] });
  const packs = new URL('./lib/packs.mjs', import.meta.url).href;
  /** @param {string | null} execPath @param {string | null} bootstrap */
  const hosted = (execPath, bootstrap) => {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', [
      ...(execPath ? [`process.execPath = ${JSON.stringify(execPath)};`] : []),
      ...(bootstrap ? [`process.argv.push(${JSON.stringify(bootstrap)});`] : []),
      `const { nodeChildLaunch } = await import(${JSON.stringify(packs)});`,
      `process.stdout.write(JSON.stringify(nodeChildLaunch(${JSON.stringify(root)}, ${JSON.stringify(UPDATE_ACTION)})));`,
    ].join('\n')], { encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const cli = executableOnPath('git');
  assert.deepEqual(hosted(cli, 'extension_bootstrap.mjs'), { command: 'node', args: [UPDATE_ACTION, root] },
    'the single executable relaunches through its bootstrap, so the child is the node on PATH');
  assert.deepEqual(hosted(null, 'extension_bootstrap.mjs'), { command: process.execPath, args: [UPDATE_ACTION, root] },
    'a Node host with a bootstrap runs it directly');
  assert.deepEqual(hosted(cli, null), { command: cli, args: [UPDATE_ACTION, root] }, 'with no bootstrap the host runs scripts itself');
});

test('072 Canvas update: saves of the two choices in one process run one at a time, so neither resets the other', async t => {
  const { file } = preferenceHome(t);
  const instance = await openInstance('update-preference-queue', () => {});
  const readFile = fs.promises.readFile;
  const rename = fs.promises.rename;
  /** @type {string[]} */
  const order = [];
  // Hold every read of the document long enough that two unserialized saves would both read the old one.
  t.mock.method(fs.promises, 'readFile', /** @this {any} */ async function (target, ...rest) {
    if (path.resolve(String(target)) !== file) return readFile.call(this, target, ...rest);
    order.push('read');
    await new Promise(resolve => setTimeout(resolve, 100));
    return readFile.call(this, target, ...rest);
  });
  t.mock.method(fs.promises, 'rename', /** @this {any} */ async function (from, to, ...rest) {
    if (path.resolve(String(to)) === file) order.push('rename');
    return rename.call(this, from, to, ...rest);
  });
  try {
    const [appearance, updates] = await Promise.all([
      preferenceRoute(instance, { followAppTheme: true }),
      preferenceRoute(instance, { checkForUpdatesOnSessionStart: false }),
    ]);
    assert.deepEqual([appearance.status, updates.status], [200, 200]);
    assert.deepEqual(order, ['read', 'rename', 'read', 'rename'], 'the second save read the first one\'s document');
    assert.equal(fs.readFileSync(file, 'utf8'), preferenceDocument(true, false), 'both choices are kept');
    assert.ok([appearance.body, updates.body].some(body => JSON.stringify(body) === preferenceDocument(true, false)),
      'the later save answers the complete document');
  } finally {
    t.mock.restoreAll();
    await closeInstance('update-preference-queue');
  }
});

/* ----------------------------------------------------------------------------
 * 089 T001: explicit GitHub access through both real child paths. The caller
 * passes one operation's access to `readPacks`, `addPackSource` or
 * `runPackAction`; only a child classified as reading GitHub is sent its token,
 * in its start message, and only GitHub's API requests carry it. The token is a
 * sentinel made in this process's memory, and every check of it reports a
 * destination, a boolean or a count, never the token.
 * ------------------------------------------------------------------------- */

/** A bearer-shaped sentinel that no real account holds. */
const sentinelToken = () => `gho_${randomUUID().replaceAll('-', '')}`;
/** @param {unknown} text @param {string} needle */
const occurrences = (text, needle) => String(text).split(needle).length - 1;
/**
 * The regular files under `folder`, walked without following any link, and how
 * often `needle` occurs in them. A folder or file removed meanwhile is skipped,
 * so a walk beside a running reader never fails.
 * @param {string} folder @param {string} needle
 */
function scanFiles(folder, needle) {
  let files = 0, found = 0;
  const pending = [folder];
  while (pending.length) {
    const current = /** @type {string} */ (pending.pop());
    /** @type {import('node:fs').Dirent[]} */
    let entries;
    try { entries = fs.readdirSync(current, { withFileTypes: true }); }
    catch { continue; }
    for (const entry of entries) {
      const file = path.join(current, entry.name);
      if (entry.isDirectory()) pending.push(file);
      else if (entry.isFile()) {
        try {
          found += occurrences(fs.readFileSync(file).toString('latin1'), needle);
          files += 1;
        } catch { /* removed while it was listed */ }
      }
    }
  }
  return { files, found };
}
/** What each start message a child was sent carried. @param {{ started: Array<string | null> }} call @param {string} sentinel */
const startedWith = (call, sentinel) => call.started.map(token => token === null ? 'none' : token === sentinel ? 'access' : 'other');
/**
 * Each request a published repository got, in order: its origin, and whether it
 * carried no credential, this access, or anything else.
 * @param {ReturnType<typeof offlineGitHub>} github @param {string} repository @param {string} sentinel
 */
const credentialed = (github, repository, sentinel) => github.requests.filter(request => request.repository === repository)
  .map(request => `${request.origin} ${request.authorization === null ? 'anonymous'
    : request.authorization === `Bearer ${sentinel}` ? 'access' : 'other'}`);
/** Every launch's command, arguments and environment, as one text to search. @param {ReturnType<typeof spawnSpy>} spy */
const launchText = spy => JSON.stringify(spy.calls.map(({ command, args, options }) => ({ command, args, env: options?.env ?? null })));

/**
 * Record, in each pack action child, whether the GitHub access its reads used
 * still held a token when the child asked its write gate. Node preloads this
 * module into every child, which imports the same transport module the child
 * resolves, notes the access whose token a request read, and wraps the gate
 * question. The record holds booleans only.
 * @param {import('node:test').TestContext} t
 * @param {ReturnType<typeof packFixture>} fixture
 */
function accessAtGate(t, fixture) {
  const folder = path.join(fixture.temporary, 'access-at-gate');
  fs.mkdirSync(folder);
  const record = path.join(folder, 'gates.jsonl');
  const preload = path.join(folder, 'access-at-gate.mjs');
  const transport = new URL('../../skills/dude-engine/lib/github-content.mjs', import.meta.url).href;
  fs.writeFileSync(preload, [
    "import fs from 'node:fs';",
    `const { GitHubAccess } = await import(${JSON.stringify(transport)});`,
    "const token = Object.getOwnPropertyDescriptor(GitHubAccess.prototype, 'token');",
    'let used = null;',
    "Object.defineProperty(GitHubAccess.prototype, 'token', { configurable: true, get() {",
    '  const value = token.get.call(this);',
    '  if (value !== null) used = this;',
    '  return value;',
    '} });',
    'const send = process.send?.bind(process);',
    'if (send) process.send = (message, ...rest) => {',
    `  if (message?.type === 'gate') fs.appendFileSync(${JSON.stringify(record)},`,
    "    JSON.stringify({ used: used !== null, held: used !== null && token.get.call(used) !== null }) + '\\n');",
    '  return send(message, ...rest);',
    '};',
    '',
  ].join('\n'));
  t.after(preloadIntoChildren(preload));
  return () => (fs.existsSync(record) ? fs.readFileSync(record, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : []);
}

test('089 T001 Reload gives explicit access only to the GitHub reader, which sends it on API requests alone, within the six-request baseline and with no leak', { timeout: 60_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const github = offlineGitHub(t, fixture);
  github.publish('acme/good', ['rust', 'zeta']);
  const team = localSource(fixture, 'team-packs', ['ui']);
  // Another Git host is the default catalog, so this read also runs a reader whose Compose runs Git.
  remotePackCatalog(fixture, ['alpha']);
  saveSources(fixture, [remoteEntry('acme/good'), localEntry(team)]);
  const trace = path.join(fixture.temporary, 'git-trace.log');
  const previous = process.env.GIT_TRACE;
  process.env.GIT_TRACE = trace;
  t.after(() => { if (previous === undefined) delete process.env.GIT_TRACE; else process.env.GIT_TRACE = previous; });
  const sentinel = sentinelToken();
  const spy = spawnSpy(t);
  // When the GitHub reader asks to recheck its branch, the manifests it acquired are on disk in its own root.
  /** @type {{ files: number, found: number } | null} */
  let transient = null;
  let branchLookups = 0;
  github.onRequest(request => {
    if (request.path === '/api/repos/acme/good/commits/main' && ++branchLookups === 2) transient = scanFiles(fixture.scratch, sentinel);
  });
  try {
    const snapshot = await readPacks(fixture.root, new AbortController().signal, { discover: true, github: new GitHubAccess(sentinel) });
    assert.deepEqual([...sourceRows(snapshot).values()].map(/** @param {any} row */ row => [row.name, row.status, row.count]),
      [['Bundle upstream', 'read', 1], ['acme/good', 'read', 2], ['team-packs', 'read', 1]]);
    // Only the GitHub reader was sent the access; the clone of another host and the folder were sent none.
    const started = Object.fromEntries(spy.readers().map(reader => {
      const request = readerRequest(reader);
      return [request.op === 'source' ? `source ${request.index}` : request.op, startedWith(reader, sentinel)];
    }));
    assert.deepEqual(started, { default: ['none'], 'source 0': ['access'], 'source 1': ['none'] });
    // Every API request, and no raw download, carried it, and the read of the repository's root, as given, made the
    // four API requests it makes anonymously, within the six of a catalog two folders down.
    assert.deepEqual(credentialed(github, 'acme/good', sentinel),
      [...Array(3).fill('api access'), 'raw anonymous', 'raw anonymous', 'api access']);
    assert.deepEqual(github.requests.filter(request => request.origin === 'api').map(request => request.path.replace(/[0-9a-f]{40}/g, '<id>')), [
      '/api/repos/acme/good/commits/main', '/api/repos/acme/good/git/commits/<id>', '/api/repos/acme/good/git/trees/<id>?recursive=1',
      '/api/repos/acme/good/commits/main']);
    // No copy of the access anywhere it could leak.
    assert.ok(transient && transient.files >= 2, 'the acquired manifests were seen on disk while the reader still held them');
    assert.equal(transient?.found, 0, 'no file the reader wrote held the access');
    assert.equal(occurrences(JSON.stringify(snapshot), sentinel), 0, 'the Canvas payload holds no access');
    assert.equal(occurrences(launchText(spy), sentinel), 0, 'no launch argument or environment holds it');
    const traced = fs.readFileSync(trace, 'latin1');
    assert.ok(/trace: built-in: git clone /.test(traced), 'Git ran for the other host');
    assert.equal(occurrences(traced, sentinel), 0, 'no Git descendant was given it');
    assert.equal(scanFiles(fixture.temporary, sentinel).found, 0, 'no file in the workspace, a reader root or the stand-in holds it');
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'every reader root was removed');
  } finally { fixture.cleanup(); }
});

test('089 T001 Add source gives explicit access only to a GitHub candidate read, never to a folder\'s checks or read', { timeout: 60_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const github = offlineGitHub(t, fixture);
  github.publish('acme/good', ['rust']);
  const team = localSource(fixture, 'team-packs', ['ui']);
  const sentinel = sentinelToken();
  const access = new GitHubAccess(sentinel);
  const spy = spawnSpy(t);
  try {
    const repository = await addPackSource(fixture.root, new AbortController().signal,
      { location: 'https://github.com/acme/good', sourcesRevision: savedRevision(fixture) }, { github: access });
    assert.deepEqual([repository.ok, /** @type {any} */ (repository).count], [true, 1]);
    const folder = await addPackSource(fixture.root, new AbortController().signal,
      { location: team, sourcesRevision: savedRevision(fixture) }, { github: access });
    assert.deepEqual([folder.ok, /** @type {any} */ (folder).count], [true, 1]);
    assert.deepEqual(spy.readers().map(reader => [readerRequest(reader).op, startedWith(reader, sentinel)]),
      [['source', ['access']], ['validate', ['none']], ['source', ['none']]]);
    assert.deepEqual([...new Set(credentialed(github, 'acme/good', sentinel))].sort(), ['api access', 'raw anonymous']);
    const saved = readPackSources(fixture.root);
    assert.deepEqual(saved.ok && saved.sources, [remoteEntry('acme/good'), localEntry(team)], 'only the sources were saved');
    assert.equal(occurrences(fs.readFileSync(sourcesFile(fixture), 'latin1'), sentinel), 0, 'the saved sources hold no access');
    assert.equal(occurrences(JSON.stringify([repository, folder]), sentinel), 0);
    assert.equal(occurrences(launchText(spy), sentinel), 0);
    assert.equal(scanFiles(fixture.temporary, sentinel).found, 0);
  } finally { fixture.cleanup(); }
});

test('089 T001 a GitHub install preview and apply carry explicit access on API requests alone, the child releases it before its write gate, and a removal or folder child gets none', { timeout: 120_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  publishAlpha(github, fixture, 'acme/team-packs');
  saveSources(fixture, [remoteEntry('acme/team-packs')]);
  const gates = accessAtGate(t, fixture);
  const sentinel = sentinelToken();
  const access = new GitHubAccess(sentinel);
  const spy = spawnSpy(t);
  const signal = new AbortController().signal;
  try {
    const preview = await runPackAction(fixture.root, signal,
      { op: 'preview', operation: 'install', name: 'alpha', source: sharedKey(fixture, remoteEntry('acme/team-packs')) }, { github: access });
    assert.equal(preview.outcome.ok, true, preview.outcome.ok ? '' : preview.outcome.error);
    assert.equal(preview.binding?.purpose, 'github');
    /** @type {{ requests: number, roots: { files: number, found: number }, workspace: { files: number, found: number } } | null} */
    let atGate = null;
    const applied = await runPackAction(fixture.root, signal,
      { op: 'apply', operation: 'install', name: 'alpha', binding: /** @type {any} */ (preview.binding) }, {
        github: access,
        gate: () => {
          // What every child root, with the staged pack, and the workspace hold when the write is allowed.
          atGate = { requests: github.requests.length, roots: scanFiles(fixture.scratch, sentinel), workspace: scanFiles(fixture.root, sentinel) };
          return true;
        },
      });
    assert.equal(applied.outcome.ok, true, applied.outcome.ok ? '' : applied.outcome.error);
    const status = cmdStatus({ root: fixture.root });
    assert.equal(status.ok && Object.hasOwn(status.result.installed, 'alpha'), true, 'the allowed write finished');
    const gate = /** @type {any} */ (atGate);
    assert.ok(gate, 'the apply asked its write gate');
    assert.equal(github.requests.length, gate.requests, 'no GitHub request after the write gate');
    assert.ok(gate.roots.files > 0, 'the staged pack was on disk in the child\'s root then');
    assert.deepEqual([gate.roots.found, gate.workspace.found], [0, 0], 'nothing on disk held the access when the write was allowed');
    assert.deepEqual(gates(), [{ used: true, held: false }],
      'the apply child had used its access, and released it before it asked the gate');
    assert.deepEqual(actionChildren(spy).map(call => startedWith(call, sentinel)), [['access'], ['access']]);
    assert.deepEqual([...new Set(credentialed(github, 'acme/team-packs', sentinel))].sort(), ['api access', 'raw anonymous']);

    // A removal reads no source, and a saved folder is not GitHub: neither child is given the access.
    const remove = await runPackAction(fixture.root, signal, { op: 'preview', operation: 'remove', name: 'alpha', source: null }, { github: access });
    assert.equal(remove.outcome.ok, true);
    const removed = await runPackAction(fixture.root, signal,
      { op: 'apply', operation: 'remove', name: 'alpha', binding: /** @type {any} */ (remove.binding) }, { github: access });
    assert.equal(removed.outcome.ok, true);
    const team = artifactSource(fixture);
    saveSources(fixture, [remoteEntry('acme/team-packs'), localEntry(team)]);
    const folder = await runPackAction(fixture.root, signal,
      { op: 'preview', operation: 'install', name: 'alpha', source: sharedKey(fixture, localEntry(team)) }, { github: access });
    assert.equal(folder.outcome.ok, true, folder.outcome.ok ? '' : folder.outcome.error);
    assert.deepEqual(actionChildren(spy).slice(2).map(call => startedWith(call, sentinel)), [['none'], ['none'], ['none']]);
    assert.equal(gates().length, 1, 'only the install asked a gate');

    assert.equal(occurrences(JSON.stringify([preview, applied, remove, removed, folder]), sentinel), 0, 'no outcome or binding holds the access');
    assert.equal(occurrences(launchText(spy), sentinel), 0);
    assert.equal(scanFiles(fixture.temporary, sentinel).found, 0);
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'every child root was removed');
  } finally { fixture.cleanup(); }
});

test('089 T001 in a checkout, an install and a refresh that Compose reads from a GitHub Bundle upstream give each preview and apply child the access, while a pack Local library holds and an upstream on another host are read with none', { timeout: 120_000 }, async t => {
  // Local library lists alpha and shared, and only Bundle upstream, on GitHub, has fresh: the checkout 084 installs and refreshes in.
  const { fixture, github, publish } = upstreamCheckout(t);
  const repository = publish();
  const gates = accessAtGate(t, fixture);
  const sentinel = sentinelToken();
  const access = new GitHubAccess(sentinel);
  const spy = spawnSpy(t);
  const signal = new AbortController().signal;
  /**
   * One preview that names no source, as the dialog sends it for a built-in row, then the apply of its binding.
   * @param {'install' | 'refresh'} operation @param {string} name
   */
  const previewAndApply = async (operation, name) => {
    const preview = await runPackAction(fixture.root, signal, { op: 'preview', operation, name, source: null }, { github: access });
    assert.equal(preview.outcome.ok, true, preview.outcome.ok ? '' : preview.outcome.error);
    const applied = await runPackAction(fixture.root, signal,
      { op: 'apply', operation, name, binding: /** @type {any} */ (preview.binding) }, { github: access, gate: () => true });
    assert.equal(applied.outcome.ok, true, applied.outcome.ok ? '' : applied.outcome.error);
    return { source: /** @type {any} */ (preview.outcome).result.source, results: [preview, applied] };
  };
  /** What the upstream's requests since `mark` carried, as origins with no credential or the access. @param {number} mark */
  const carriedSince = mark => [...new Set(credentialed(github, UPSTREAM_REPOSITORY, sentinel).slice(mark))].sort();
  try {
    const fromUpstream = { type: 'remote', repository: UPSTREAM_URL, requested_ref: 'main', resolved_commit: repository.commit() };
    // Local library lacks fresh, so Compose's default resolution reads it from Bundle upstream.
    const install = await previewAndApply('install', 'fresh');
    assert.deepEqual(install.source, fromUpstream);
    assert.deepEqual(carriedSince(0), ['api access', 'raw anonymous'], 'the install read the API with the access, and raw files without it');
    // Its record names Bundle upstream, which no saved source matches, so Refresh reads it there too.
    const installed = github.requests.length;
    const refresh = await previewAndApply('refresh', 'fresh');
    assert.deepEqual(refresh.source, fromUpstream);
    assert.deepEqual(carriedSince(installed), ['api access', 'raw anonymous'], 'and so did the refresh');
    assert.deepEqual(actionChildren(spy).map(call => startedWith(call, sentinel)), [['access'], ['access'], ['access'], ['access']],
      'each preview and apply child was given the access');

    // Local library holds alpha, so Compose reads that copy in place, and GitHub is not asked.
    const asked = github.requests.length;
    const local = await previewAndApply('install', 'alpha');
    assert.deepEqual(local.source, { type: 'local', location: fs.realpathSync(fixture.library) });
    // The same upstream on another host is cloned by Git.
    const cloneUrl = pathToFileURL(repository.directory).href;
    fs.writeFileSync(path.join(fixture.root, '.dude/metadata/bundle-manifest.md'),
      `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: cloneUrl, source_ref: 'main' })}\n\`\`\`\n`);
    const cloned = await previewAndApply('refresh', 'fresh');
    assert.deepEqual([cloned.source.type, cloned.source.repository], ['remote', cloneUrl]);
    assert.equal(github.requests.length, asked, 'neither read asked GitHub');
    assert.deepEqual(actionChildren(spy).slice(4).map(call => startedWith(call, sentinel)), [['none'], ['none'], ['none'], ['none']],
      'neither the library\'s nor the other host\'s children were given the access');
    assert.deepEqual(gates(), [{ used: true, held: false }, { used: true, held: false }, { used: false, held: false }, { used: false, held: false }],
      'only the GitHub apply children used the access, and each had released it before it asked its write gate');

    const results = [install, refresh, local, cloned].flatMap(run => run.results);
    assert.equal(occurrences(JSON.stringify(results), sentinel), 0, 'no outcome or binding holds the access');
    assert.equal(occurrences(launchText(spy), sentinel), 0);
    assert.equal(scanFiles(fixture.temporary, sentinel).found, 0);
    assert.deepEqual(fs.readdirSync(fixture.scratch), [], 'every child root was removed');
  } finally { fixture.cleanup(); }
});

test('089 T001 a GitHub refusal through either child keeps a rate limit apart from a rejected access and an ordinary refusal, with no retry, provider text or leak', { timeout: 120_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  github.refuse('acme/limited', 403, { 'x-ratelimit-remaining': '0' });
  github.refuse('acme/throttled', 429, { 'retry-after': '60' });
  github.refuse('acme/revoked', 401);
  github.refuse('acme/forbidden', 403);
  // acme/missing is never published, which GitHub answers with a 404.
  const saved = ['acme/limited', 'acme/throttled', 'acme/revoked', 'acme/forbidden', 'acme/missing'];
  saveSources(fixture, saved.map(name => remoteEntry(name)));
  const sentinel = sentinelToken();
  const access = new GitHubAccess(sentinel);
  const signal = new AbortController().signal;
  /** @param {unknown} value @param {string} label */
  const assertClean = (value, label) => {
    assert.equal(occurrences(JSON.stringify(value), sentinel), 0, `${label}: no access`);
    assert.equal(occurrences(JSON.stringify(value), 'planted provider text'), 0, `${label}: no provider text`);
  };
  try {
    const signedIn = await readPacks(fixture.root, signal, { discover: true, github: access });
    const rows = sourceRows(signedIn);
    assert.deepEqual(Object.fromEntries(saved.map(name => [name, [rows.get(name)?.status, rows.get(name)?.reason]])), {
      'acme/limited': ['unavailable', 'rate_limited'],
      'acme/throttled': ['unavailable', 'rate_limited'],
      'acme/revoked': ['unavailable', 'credential_rejected'],
      'acme/forbidden': ['unavailable', 'catalog_unreachable'],
      'acme/missing': ['unavailable', 'catalog_unreachable'],
    });
    assert.deepEqual(saved.map(name => github.connections(name)), [1, 1, 1, 1, 1], 'each refused read made one request and no retry');
    assert.deepEqual([...new Set(github.requests.map(request => request.authorization === `Bearer ${sentinel}`))], [true],
      'each was a request with the access');
    assertClean(signedIn, 'signed-in Reload');

    // Without access a 401 is no rejected access, and nothing carries a credential: not even a token planted in the
    // environment that every reader inherits is adopted.
    const before = github.requests.length;
    const ambient = sentinelToken();
    const planted = { GH_TOKEN: process.env.GH_TOKEN, GITHUB_TOKEN: process.env.GITHUB_TOKEN };
    Object.assign(process.env, { GH_TOKEN: ambient, GITHUB_TOKEN: ambient });
    /** @type {any} */
    let signedOut;
    try { signedOut = await readPacks(fixture.root, signal, { discover: true }); }
    finally {
      for (const [name, value] of Object.entries(planted)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
    const anonymous = sourceRows(signedOut);
    assert.deepEqual(saved.map(name => anonymous.get(name)?.reason),
      ['rate_limited', 'rate_limited', 'catalog_unreachable', 'catalog_unreachable', 'catalog_unreachable']);
    assert.deepEqual(github.requests.slice(before).map(request => request.authorization), Array(saved.length).fill(null));
    assert.equal(occurrences(JSON.stringify(signedOut), ambient), 0, 'the signed-out payload holds no planted token');

    // Add source names the same closed refusals, and saves nothing.
    github.refuse('acme/new-throttled', 429);
    github.refuse('acme/new-revoked', 401);
    github.refuse('acme/new-forbidden', 403);
    const sources = fs.readFileSync(sourcesFile(fixture));
    for (const [name, code] of [['acme/new-throttled', 'rate_limited'], ['acme/new-revoked', 'credential_rejected'], ['acme/new-forbidden', 'unreachable']]) {
      const refused = await addPackSource(fixture.root, signal, { location: `https://github.com/${name}`, sourcesRevision: savedRevision(fixture) },
        { github: access });
      assert.deepEqual([refused.ok, /** @type {any} */ (refused).code], [false, code], name);
      assert.equal(github.connections(name), 1, `${name}: no retry`);
      assertClean(refused, name);
    }
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), sources, 'no refused source was saved');

    // A pack action preview keeps the reason on its outcome.
    for (const [name, reason] of [['acme/throttled', 'rate_limited'], ['acme/revoked', 'credential_rejected'], ['acme/forbidden', undefined]]) {
      const asked = github.connections(/** @type {string} */ (name));
      const { outcome, binding } = await runPackAction(fixture.root, signal,
        { op: 'preview', operation: 'install', name: 'alpha', source: sharedKey(fixture, remoteEntry(/** @type {string} */ (name))) }, { github: access });
      assert.deepEqual([outcome.ok, /** @type {any} */ (outcome).mutation, /** @type {any} */ (outcome).reason, binding], [false, 'none', reason, null], String(name));
      assert.equal(github.connections(/** @type {string} */ (name)), asked + 1, `${name}: no retry`);
      assertClean(outcome, String(name));
    }
    assert.equal(scanFiles(fixture.temporary, sentinel).found, 0);
  } finally { fixture.cleanup(); }
});

test('089 T001 a child whose start message is missing or cannot arrive reads nothing, and a cancelled operation sends its access to no child', { timeout: 120_000 }, async t => {
  await t.test('a reader whose start message never arrives fails at its deadline', async t => {
    const fixture = packFixture();
    fixture.profile({});
    fixture.catalog(['alpha']);
    const spy = spawnSpy(t, { onStart: () => {} });
    try {
      const started = performance.now();
      const snapshot = await readPacks(fixture.root, new AbortController().signal);
      const elapsed = performance.now() - started;
      assert.equal(snapshot.coverage.catalog.reason, 'catalog_timeout', JSON.stringify(snapshot.coverage.catalog));
      assert.ok(elapsed >= 4_500 && elapsed < 15_000, `stopped by a folder's five-second deadline: ${elapsed.toFixed(0)} ms`);
      assert.deepEqual(spy.readers().map(reader => reader.started.length), [1], 'the one start message was withheld');
      assert.notEqual(spy.readers()[0].exitedAt, null, 'the waiting reader was stopped');
    } finally { fixture.cleanup(); }
  });

  await t.test('a reader or an action child whose parent is gone before its start message reads nothing and ends at once', async t => {
    const fixture = packEngineFixture();
    const github = offlineGitHub(t, fixture);
    publishAlpha(github, fixture, 'acme/team-packs');
    const revision = saveSources(fixture, [remoteEntry('acme/team-packs')]);
    // As `packs.mjs` launches each: a Git home directly in the child's own temporary root, and its closed request.
    const home = path.join(fixture.scratch, 'home');
    fs.mkdirSync(home);
    const launches = [
      [READER, { [CATALOG_REQUEST_ENV]: JSON.stringify({ op: 'source', index: 0, key: sharedKey(fixture, remoteEntry('acme/team-packs')),
        revision, document: 'configured', list: true }) }],
      [PACK_ACTION, { DUDE_CANVAS_PACK_ACTION: JSON.stringify({ op: 'preview', operation: 'install', name: 'alpha',
        source: 'https://github.com/acme/team-packs', ref: 'main', custom: true, folder: null, trackedRef: null, fetch: true }) }],
    ];
    try {
      for (const [script, request] of /** @type {Array<[string, Record<string, string>]>} */ (launches)) {
        const child = fork(script, [fixture.root], { cwd: fixture.root, execArgv: [], silent: true,
          env: { ...process.env, [CATALOG_GIT_HOME_ENV]: home, ...request } });
        /** @type {unknown[]} */
        const answers = [];
        child.on('message', message => { answers.push(message); });
        child.stdout?.resume();
        child.stderr?.resume();
        const exited = new Promise(resolve => child.once('exit', code => resolve(code)));
        const started = performance.now();
        // The parent is gone before any start message can arrive.
        child.disconnect();
        const code = await Promise.race([exited, new Promise(resolve => setTimeout(() => resolve('running'), 15_000))]);
        if (code === 'running') child.kill('SIGKILL');
        assert.notEqual(code, 'running', `${path.basename(script)} waited on after its parent was gone`);
        assert.ok(performance.now() - started < 15_000);
        assert.deepEqual(answers, [], `${path.basename(script)} had no one to answer`);
      }
      assert.equal(github.requests.length, 0, 'neither child read GitHub');
      const status = cmdStatus({ root: fixture.root });
      assert.deepEqual(status.ok && Object.keys(status.result.installed), [], 'nothing was installed');
    } finally { fixture.cleanup(); }
  });

  await t.test('an operation cancelled as its child is launched sends that child no start message', async t => {
    const fixture = packEngineFixture();
    const github = offlineGitHub(t, fixture);
    publishAlpha(github, fixture, 'acme/team-packs');
    saveSources(fixture, [remoteEntry('acme/team-packs')]);
    const access = new GitHubAccess(sentinelToken());
    /** @type {AbortController} */
    let operation = new AbortController();
    const spy = spawnSpy(t, { onSpawn: () => operation.abort() });
    try {
      await assert.rejects(readPacks(fixture.root, operation.signal, { discover: true, github: access }));
      operation = new AbortController();
      const { outcome } = await runPackAction(fixture.root, operation.signal,
        { op: 'preview', operation: 'install', name: 'alpha', source: sharedKey(fixture, remoteEntry('acme/team-packs')) }, { github: access });
      assert.deepEqual(outcome, { ok: false, error: 'The pack action was cancelled before it wrote anything. Nothing changed.', mutation: 'none' });
      assert.ok(spy.calls.length > 0);
      assert.deepEqual(spy.calls.map(call => call.started.length), spy.calls.map(() => 0), 'no child was sent a start message');
      assert.equal(github.requests.length, 0, 'nothing read GitHub');
      await eventually(() => spy.calls.every(call => call.exitedAt !== null), 'every cancelled child to stop');
    } finally { fixture.cleanup(); }
  });
});

/* ----------------------------------------------------------------------------
 * 089 T002: one GitHub sign-in serves every Canvas of a session. Its one route
 * reads and changes the shared controller, and each Canvas pack read that may
 * read GitHub (Reload, Add source, and an install's or a refresh's preview and
 * apply) is given its access and stops once that access is forgotten. GitHub's
 * three sign-in endpoints are answered in this process by `signInWorld`, with a
 * fixture Client ID and no real registration, while the pack readers run in
 * their real children against the offline stand-in. Every token and device code
 * is a sentinel made in test memory, and each check of one reports a
 * destination, a boolean or a count.
 * ------------------------------------------------------------------------- */

const GITHUB_SESSION_ROUTE = '/api/github-session';
const SIGN_IN_ENDPOINTS = Object.freeze({
  code: 'https://github.com/login/device/code',
  token: 'https://github.com/login/oauth/access_token',
  account: 'https://api.github.com/user',
});
/** The whole signed-out state, with the outcome that ended the last sign-in. @param {string | null} outcome */
const sessionSignedOut = outcome => ({ state: 'signed_out', login: null, userCode: null, verificationUri: null, expiresAt: null, outcome });
const SESSION_REQUESTING = Object.freeze({ ...sessionSignedOut(null), state: 'requesting' });
const SESSION_SIGNED_IN = Object.freeze({ state: 'signed_in', login: 'octocat', userCode: null, verificationUri: null, expiresAt: null, outcome: null });

/**
 * GitHub's sign-in endpoints for one test, answered in this process. GitHub
 * approves each sign-in at its first poll with the next of `tokens`, the last
 * repeating, for the account octocat; after `hold`, each poll waits until
 * `approve`. Each sign-in request is recorded with its endpoint and whether it
 * carried an Authorization header. Loopback requests pass on, because the Canvas
 * helpers here use fetch, and no other address is reachable.
 * @param {import('node:test').TestContext} t
 * @param {{ tokens?: string[], clientId?: string | null }} [options]
 */
function signInWorld(t, { tokens = [sentinelToken()], clientId = 'Iv1.fixture0client0id' } = {}) {
  const fetch = globalThis.fetch;
  const deviceCode = `dc_${randomUUID().replaceAll('-', '')}`;
  const remaining = [...tokens];
  /** @type {Array<{ endpoint: string, authorized: boolean }>} */
  const requests = [];
  /** @type {Array<() => void>} */
  const waiting = [];
  let holding = false;
  /** @param {unknown} body */
  const answer = body => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json; charset=utf-8' } });
  t.mock.method(globalThis, 'fetch', async (/** @type {any} */ input, /** @type {any} */ init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.protocol === 'http:' && url.hostname === '127.0.0.1') return fetch(input, init);
    const endpoint = Object.entries(SIGN_IN_ENDPOINTS).find(([, address]) => address === url.href)?.[0];
    if (!endpoint) throw new TypeError(`offline fixture: ${url.origin} is not reachable`);
    requests.push({ endpoint, authorized: new Headers(init.headers).has('authorization') });
    if (endpoint === 'code') {
      return answer({ device_code: deviceCode, user_code: 'WDJB-MJHT', verification_uri: 'https://github.com/login/device',
        expires_in: 900, interval: 5 });
    }
    if (endpoint === 'token') return answer({ access_token: remaining.length > 1 ? remaining.shift() : remaining[0], token_type: 'bearer', scope: 'repo' });
    return answer({ login: 'octocat', id: 1 });
  });
  const session = createGitHubSession({ clientId, sleep: (_ms, signal) => (holding
    ? new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      waiting.push(() => resolve(undefined));
    })
    : Promise.resolve()) });
  return {
    session, deviceCode, requests,
    hold() { holding = true; },
    approve() {
      holding = false;
      while (waiting.length) /** @type {() => void} */ (waiting.shift())();
    },
  };
}

/**
 * One request to the GitHub sign-in route of `instance`: a read, or one closed operation.
 * @param {{ server: import('node:http').Server, url: string }} instance @param {unknown} [body]
 * @returns {Promise<{ status: number | undefined, body: any }>}
 */
function sessionRoute(instance, body) {
  const { host, origin } = new URL(instance.url);
  return rawJson(instance.server, body === undefined ? { path: GITHUB_SESSION_ROUTE, headers: { host } } : {
    path: GITHUB_SESSION_ROUTE, method: 'POST', body: JSON.stringify(body),
    headers: { host, origin, 'content-type': 'application/json' },
  });
}

/**
 * Sign in through the route of `instance`, as Sign in does, and wait until the shared controller is signed in.
 * @param {{ server: import('node:http').Server, url: string }} instance @param {ReturnType<typeof signInWorld>} world
 */
async function signInThrough(instance, world) {
  assert.deepEqual(await sessionRoute(instance, { op: 'start' }), { status: 200, body: SESSION_REQUESTING });
  await eventually(() => world.session.read().state === 'signed_in', 'the sign-in');
}

/**
 * Collect the `github-session` events of one event stream, and its whole text.
 * @param {{ url: string }} instance
 */
async function sessionEvents(instance) {
  const hangUp = new AbortController();
  const response = await call(instance.url, { path: '/events', signal: hangUp.signal });
  const reader = /** @type {ReadableStream<Uint8Array>} */ (response.body).getReader();
  const decoder = new TextDecoder();
  const seen = { text: '', count: 0 };
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        seen.text += decoder.decode(value, { stream: true });
        seen.count = seen.text.split('event: github-session\ndata: {"refresh":true}\n\n').length - 1;
      }
    } catch { /* The stream ended with the test. */ }
  })();
  return { seen, close: () => hangUp.abort() };
}

/** A discovery's status and body, for a read that may be refused. @param {Awaited<ReturnType<typeof packHttpFixture>>} f */
const discoverAnswer = async f => {
  const response = await call(f.instance.url, { path: DISCOVER });
  return { status: response.status, body: await response.json() };
};

test('089 T002 the GitHub sign-in route admits only an exact same-origin GET or closed JSON POST, and a read or refused request asks GitHub nothing', async t => {
  const world = signInWorld(t);
  const instance = await openInstance('github-session-guards', () => {}, null, null, null, null, world.session);
  const without = await openInstance('github-session-without', () => {});
  const { host, origin, port } = new URL(instance.url);
  const spawns = t.mock.method(childProcess.ChildProcess.prototype, 'spawn');
  const json = { host, origin, 'content-type': 'application/json' };
  /** @param {string | Buffer} body @param {Record<string, string>} [headers] */
  const act = (body, headers = json) => ({ path: GITHUB_SESSION_ROUTE, method: 'POST', headers, body });
  /** @param {Parameters<typeof rawJson>[1]} request @param {number} status @param {unknown} body @param {import('node:http').Server} [server] */
  const expectAnswer = async (request, status, body, server = instance.server) => {
    const label = `${request?.method ?? 'GET'} ${request?.path} ${JSON.stringify(request?.headers)} ${String(request?.body ?? '').slice(0, 60)}`;
    assert.deepEqual(await rawJson(server, request), { status, body }, label);
  };
  const notFound = { error: 'Not found.' };
  const invalid = { error: 'invalid_input' };
  try {
    // A read answers the whole safe state, never cached.
    const read = await call(instance.url, { path: GITHUB_SESSION_ROUTE });
    assert.deepEqual([read.status, read.headers.get('cache-control'), read.headers.get('content-type')],
      [200, 'no-store', 'application/json; charset=utf-8']);
    assert.deepEqual(await read.json(), sessionSignedOut(null));
    const valid = JSON.stringify({ op: 'start' });
    for (const headers of [
      { host, origin: 'null' }, { host, origin: 'https://evil.example' },
      { host, origin: `http://127.0.0.1:${Number(port) + 1}` }, { host, origin: `http://localhost:${port}` },
      { host, 'sec-fetch-site': 'cross-site' }, { host, 'sec-fetch-site': 'same-site' },
      { host: 'evil.example.com' }, { host: `localhost:${port}` }, { host: `[::1]:${port}` },
    ]) {
      const refused = { error: 'Cross-origin requests are not allowed.' };
      await expectAnswer({ path: GITHUB_SESSION_ROUTE, headers }, 403, refused);
      await expectAnswer(act(valid, { ...headers, 'content-type': 'application/json' }), 403, refused);
    }
    // An operation names this instance's own origin; fetch metadata alone is not enough.
    for (const headers of [{ host }, { host, 'sec-fetch-site': 'same-origin' }]) {
      await expectAnswer(act(valid, { ...headers, 'content-type': 'application/json' }), 403, { error: 'Same-origin action required.' });
    }
    for (const suffix of ['?', '?op=start', '?clientId=Iv1.other', '/', '/start', '.json', '#fragment']) {
      await expectAnswer({ path: `${GITHUB_SESSION_ROUTE}${suffix}`, headers: { host } }, 404, notFound);
      await expectAnswer({ ...act(valid), path: `${GITHUB_SESSION_ROUTE}${suffix}` }, 404, notFound);
    }
    for (const alias of ['/api/GitHub-session', '/API/github-session', '/api//github-session', '/api/%67ithub-session',
      '/api/x/../github-session', '/api/github', '/api/github/login', '/api/github-sessions', '/github-session']) {
      await expectAnswer({ ...act(valid), path: alias }, 404, notFound);
    }
    for (const method of ['PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      await expectAnswer({ path: GITHUB_SESSION_ROUTE, method, headers: json }, 404, notFound);
    }
    // A read takes no body.
    await expectAnswer({ path: GITHUB_SESSION_ROUTE, headers: { host, 'content-length': '2' }, body: '{}' }, 400, invalid);
    await expectAnswer({ path: GITHUB_SESSION_ROUTE, headers: { host, 'transfer-encoding': 'chunked' }, body: '{}' }, 400, invalid);
    await expectAnswer(act(valid, { ...json, 'content-type': 'text/plain' }), 415, { error: 'JSON action required.' });
    await expectAnswer(act(valid, { host, origin }), 415, { error: 'JSON action required.' });
    // Only the operation crosses: never a token, scope, Client ID, host or endpoint.
    for (const body of ['', '{invalid', Buffer.from([0xc3, 0x28]), 'null', '[]', '"start"', 'true', '{}',
      ...[{ op: 'Start' }, { op: 'sign_out' }, { op: 'signout' }, { op: 'login' }, { op: 'revoke' }, { op: 'read' }, { op: ['start'] },
        { op: 'start', clientId: 'Iv1.other' }, { op: 'start', client_id: 'Iv1.other' }, { op: 'start', scope: 'repo' },
        { op: 'start', token: 'gho_planted' }, { op: 'start', access_token: 'gho_planted' }, { op: 'start', host: 'github.example.com' },
        { op: 'start', endpoint: 'https://github.example.com/login/device/code' }, { op: 'cancel', userCode: 'WDJB-MJHT' },
        { op: 'sign-out', login: 'octocat' }].map(value => JSON.stringify(value))]) {
      await expectAnswer(act(body), 400, invalid);
    }
    // The server's own body limit, refused before or while the body is read.
    await expectAnswer(act('x'.repeat(4 * 1024 + 1)), 413, invalid);
    const padded = JSON.stringify({ op: 'start', pad: 'x'.repeat(4 * 1024) });
    await expectAnswer(act(padded, { ...json, 'content-length': String(Buffer.byteLength(padded)) }), 413, invalid);
    // A Canvas without the controller has no sign-in.
    const bare = new URL(without.url);
    const unavailable = { error: 'github_session_unavailable' };
    await expectAnswer({ path: GITHUB_SESSION_ROUTE, headers: { host: bare.host } }, 503, unavailable, without.server);
    await expectAnswer({ path: GITHUB_SESSION_ROUTE, method: 'POST', body: valid,
      headers: { host: bare.host, origin: bare.origin, 'content-type': 'application/json' } }, 503, unavailable, without.server);

    assert.deepEqual(world.session.read(), sessionSignedOut(null), 'no refused request changed the session');
    assert.deepEqual(world.requests, [], 'nothing asked GitHub anything');
    assert.equal(spawns.mock.callCount(), 0, 'nothing started a process');
  } finally {
    t.mock.restoreAll();
    await closeInstance('github-session-guards');
    await closeInstance('github-session-without');
  }
});

test('089 T002 without a Client ID, Sign in answers unavailable in every panel and asks GitHub nothing, while GitHub and folder sources are still read anonymously', { timeout: 60_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const github = offlineGitHub(t, fixture);
  github.publish('acme/good', ['rust']);
  const team = localSource(fixture, 'team-packs', ['ui']);
  saveSources(fixture, [remoteEntry('acme/good'), localEntry(team)]);
  const world = signInWorld(t, { clientId: null });
  const f = await packHttpFixture(fixture, { githubSession: world.session });
  const secondId = `github-second-${randomUUID()}`;
  const second = await openInstance(secondId, () => {}, null, null, null, null, world.session);
  const spy = spawnSpy(t);
  try {
    assert.deepEqual(await sessionRoute(f.instance, { op: 'start' }), { status: 200, body: sessionSignedOut('unavailable') });
    assert.deepEqual(await sessionRoute(second), { status: 200, body: sessionSignedOut('unavailable') }, 'every panel shows it');
    assert.deepEqual(await sessionRoute(second, { op: 'start' }), { status: 200, body: sessionSignedOut('unavailable') });
    assert.deepEqual([world.requests, spy.calls.length], [[], 0], 'no GitHub request and no reader');
    const rows = sourceRows(await discover(f));
    assert.deepEqual(['acme/good', 'team-packs'].map(name => [rows.get(name)?.status, rows.get(name)?.count]), [['read', 1], ['read', 1]]);
    assert.ok(github.requests.length > 0);
    assert.deepEqual([...new Set(github.requests.map(request => request.authorization))], [null], 'every GitHub read was anonymous');
    assert.deepEqual([...new Set(spy.readers().flatMap(reader => reader.started))], [null], 'no reader was given access');
  } finally {
    await closeInstance(secondId);
    await f.close();
    fixture.cleanup();
  }
});

test('089 T002 one sign-in through the route serves both panels, and Reload, Add source and install and refresh previews and applies use it until sign-out, with no read, request or leak caused by signing in or out', { timeout: 180_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  publishAlpha(github, fixture, 'acme/team-packs');
  github.publish('acme/more', ['beta']);
  const folder = artifactSource(fixture, 'folder-packs');
  saveSources(fixture, [remoteEntry('acme/team-packs'), localEntry(folder)]);
  const token = sentinelToken();
  const world = signInWorld(t, { tokens: [token] });
  /** @type {string[]} */
  const lines = [];
  const log = (/** @type {string} */ line) => { lines.push(line); };
  const f = await packHttpFixture(fixture, { githubSession: world.session, log });
  const secondId = `github-second-${randomUUID()}`;
  const second = await openInstance(secondId, log, null, null, null, null, world.session);
  const spy = spawnSpy(t);
  const first = await sessionEvents(f.instance);
  const other = await sessionEvents(second);
  /** Every answer a page got, for the leak check. @type {unknown[]} */
  const answers = [];
  /** @template T @param {T} answer @returns {T} */
  const kept = answer => { answers.push(answer); return answer; };
  try {
    assert.deepEqual(kept(await sessionRoute(second)), { status: 200, body: sessionSignedOut(null) });

    // Sign in from the first panel. A Sign in in the second, and a reload of the first, share the one pending code.
    world.hold();
    assert.deepEqual(kept(await sessionRoute(f.instance, { op: 'start' })), { status: 200, body: SESSION_REQUESTING });
    await eventually(() => world.session.read().state === 'waiting', 'the code');
    const waiting = kept(await sessionRoute(second, { op: 'start' }));
    assert.deepEqual({ ...waiting, body: { ...waiting.body, expiresAt: null } }, { status: 200, body: { state: 'waiting', login: null,
      userCode: 'WDJB-MJHT', verificationUri: 'https://github.com/login/device', expiresAt: null, outcome: null } });
    assert.ok(Date.parse(waiting.body.expiresAt) > Date.now(), 'the expiry is a time ahead');
    assert.deepEqual(kept(await sessionRoute(f.instance)).body, waiting.body, 'a reload shows the same code and expiry');
    world.approve();
    await eventually(() => world.session.read().state === 'signed_in', 'the sign-in');
    for (const panel of [f.instance, second]) assert.deepEqual(kept(await sessionRoute(panel)), { status: 200, body: SESSION_SIGNED_IN });
    assert.deepEqual(world.requests, [{ endpoint: 'code', authorized: false }, { endpoint: 'token', authorized: false },
      { endpoint: 'account', authorized: true }], 'one attempt and one account lookup');
    await eventually(() => first.seen.count >= 3 && other.seen.count >= 3, 'both panels told of the request, the code and the sign-in');
    assert.deepEqual([github.requests.length, spy.calls.length], [0, 0], 'signing in read no pack and started no reader');

    // Closing one panel signs no other out.
    other.close();
    await closeInstance(secondId);
    assert.deepEqual(kept(await sessionRoute(f.instance)).body, SESSION_SIGNED_IN);

    // Reload: the repository's reader is given the access, the library's and the folder's none, and only API requests carry it.
    const rows = sourceRows(kept(await discover(f)));
    assert.deepEqual(['acme/team-packs', 'folder-packs'].map(name => rows.get(name)?.status), ['read', 'read']);
    assert.deepEqual(Object.fromEntries(spy.readers().map(reader => {
      const request = readerRequest(reader);
      return [request.op === 'source' ? `source ${request.index}` : request.op, startedWith(reader, token)];
    })), { default: ['none'], 'source 0': ['access'], 'source 1': ['none'] });
    assert.deepEqual([...new Set(credentialed(github, 'acme/team-packs', token))].sort(), ['api access', 'raw anonymous']);

    // Add source: the repository's candidate read carries it too.
    const added = kept(await addSource(f, fixture, 'https://github.com/acme/more'));
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.deepEqual([...new Set(credentialed(github, 'acme/more', token))].sort(), ['api access', 'raw anonymous']);

    // An install's preview and apply from the saved repository, then a refresh's: each child is given the access.
    const install = kept(await postAction(f, { op: 'preview', operation: 'install', name: 'alpha',
      source: sharedKey(fixture, remoteEntry('acme/team-packs')) }));
    assert.equal(typeof install.body.token, 'string', JSON.stringify(install.body));
    const installed = kept(await postAction(f, { op: 'apply', token: install.body.token }));
    assert.deepEqual([installed.status, installed.body.ok], [200, true], JSON.stringify(installed.body));
    const refresh = kept(await postAction(f, { op: 'preview', operation: 'refresh', name: 'alpha' }));
    assert.equal(typeof refresh.body.token, 'string', JSON.stringify(refresh.body));
    const refreshed = kept(await postAction(f, { op: 'apply', token: refresh.body.token }));
    assert.deepEqual([refreshed.status, refreshed.body.ok], [200, true], JSON.stringify(refreshed.body));
    assert.deepEqual(actionChildren(spy).map(call => startedWith(call, token)), [['access'], ['access'], ['access'], ['access']]);

    // The page a panel loads while signed in joins the leak check below.
    const page = await call(f.instance.url, { path: '/' });
    assert.equal(page.status, 200);
    kept(await page.text());

    // Sign out: nothing is sent, revoked or read, the panel is told, and the next Reload is anonymous.
    const asked = { signIn: world.requests.length, packs: github.requests.length, children: spy.calls.length };
    const told = first.seen.count;
    assert.deepEqual(kept(await sessionRoute(f.instance, { op: 'sign-out' })), { status: 200, body: sessionSignedOut('signed_out') });
    assert.deepEqual([world.requests.length, github.requests.length, spy.calls.length], [asked.signIn, asked.packs, asked.children],
      'sign-out asked GitHub nothing and read no pack');
    await eventually(() => first.seen.count > told, 'the panel told of the sign-out');
    kept(await discover(f));
    assert.ok(github.requests.length > asked.packs);
    assert.deepEqual([...new Set(github.requests.slice(asked.packs).map(request => request.authorization))], [null], 'later reads are anonymous');
    assert.deepEqual([...new Set(spy.calls.slice(asked.children).flatMap(call => call.started))], [null]);

    // No copy of the token or the device code anywhere a page, an event, a log, a launch or a file could hold it.
    const shown = [JSON.stringify(answers), first.seen.text, other.seen.text, lines.join('\n')].join('\n');
    assert.deepEqual([occurrences(shown, token), occurrences(shown, world.deviceCode)], [0, 0]);
    assert.equal(occurrences(launchText(spy), token), 0);
    assert.equal(scanFiles(fixture.temporary, token).found, 0);
    assert.doesNotMatch(first.seen.text + other.seen.text, /data: (?!\{"refresh":true\}\n)/, 'every event is payload-free');
  } finally {
    first.close();
    other.close();
    await closeInstance(secondId);
    await f.close();
    fixture.cleanup();
  }
});

test('089 T002 sign-out stops each GitHub read that still uses the access with an honest outcome, and lets an apply its write gate already allowed finish', { timeout: 180_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  const world = signInWorld(t);
  const f = await packHttpFixture(fixture, { githubSession: world.session });
  const signOut = async () => assert.deepEqual(await sessionRoute(f.instance, { op: 'sign-out' }),
    { status: 200, body: sessionSignedOut('signed_out') });
  try {
    await t.test('a Reload', async () => {
      saveSources(fixture, [remoteEntry('acme/reload')]);
      github.hold('acme/reload');
      await signInThrough(f.instance, world);
      const reading = discoverAnswer(f);
      await github.connected('acme/reload');
      await signOut();
      assert.deepEqual(await reading, { status: 503, body: { error: 'packs_unavailable', message: 'The pack read was cancelled or became unavailable.' } });
      await eventually(() => github.open === 0, 'the stopped reader to drop its held request');
      assert.equal(github.connections('acme/reload'), 1, 'nothing was read again');
    });

    await t.test('Add source', async () => {
      saveSources(fixture, []);
      const sources = fs.readFileSync(sourcesFile(fixture));
      github.hold('acme/add');
      await signInThrough(f.instance, world);
      const adding = addSource(f, fixture, 'https://github.com/acme/add');
      await github.connected('acme/add');
      await signOut();
      assert.deepEqual(await adding, { status: 409, body: { error: 'cancelled',
        message: 'The read stopped because the GitHub sign-in ended while it ran. Nothing was saved.' } });
      assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), sources, 'nothing was saved');
      await eventually(() => github.open === 0, 'the stopped reader to drop its held request');
    });

    await t.test('an install apply before its write gate', async () => {
      publishAlpha(github, fixture, 'acme/apply');
      saveSources(fixture, [remoteEntry('acme/apply')]);
      await signInThrough(f.instance, world);
      const preview = await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/apply')));
      // GitHub now accepts the apply's requests and never answers them.
      github.hold('acme/apply');
      const before = snapshotFiles(fixture.root);
      const applying = postAction(f, { op: 'apply', token: preview.token });
      await github.connected('acme/apply');
      await signOut();
      assert.deepEqual(await applying, { status: 409, body: { error: 'cancelled' } });
      assert.deepEqual(snapshotFiles(fixture.root), before, 'nothing was written');
      await eventually(() => github.open === 0, 'the stopped child to drop its held request');
    });

    await t.test('an install apply after its write gate', async t => {
      publishAlpha(github, fixture, 'acme/written');
      saveSources(fixture, [remoteEntry('acme/written')]);
      await signInThrough(f.instance, world);
      const preview = await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/written')));
      let atGate = -1;
      spawnSpy(t, { onSpawn: call => {
        const send = call.child.send;
        call.child.send = /** @type {any} */ (function (/** @type {any} */ message, /** @type {any[]} */ ...rest) {
          // Sign out at the moment the write gate says go, as the route's Sign out would.
          if (message?.type === 'gate' && message.go === true) {
            atGate = github.requests.length;
            world.session.signOut();
          }
          return send.call(this, message, ...rest);
        });
      } });
      const applied = await postAction(f, { op: 'apply', token: preview.token });
      assert.ok(atGate >= 0, 'the write gate said go');
      assert.deepEqual([applied.status, /** @type {any} */ (applied.body).ok], [200, true], JSON.stringify(applied.body));
      const status = cmdStatus({ root: fixture.root });
      assert.equal(status.ok && status.result.installed.alpha?.source.repository, 'https://github.com/acme/written', 'the allowed write finished');
      assert.equal(github.requests.length, atGate, 'nothing was read after the gate');
      assert.deepEqual(world.session.read(), sessionSignedOut('signed_out'));
    });
  } finally {
    await f.close();
    fixture.cleanup();
  }
});

test('089 T002 GitHub rejecting the access for another read stops an Add source, a preview and an apply before its write gate that still read with it, each answering credential_rejected rather than cancelled, and lets an apply its gate already allowed finish', { timeout: 180_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  const world = signInWorld(t);
  const f = await packHttpFixture(fixture, { githubSession: world.session });
  /** GitHub rejects the current access for another read, which reports it as a reader does. */
  const rejectedElsewhere = () => world.session.rejected(world.session.current().github);
  const ACTION_REJECTED = 'GitHub rejected the sign-in this pack action was given, so it stopped before writing anything. Nothing changed.';
  try {
    await t.test('Add source', async () => {
      saveSources(fixture, []);
      const sources = fs.readFileSync(sourcesFile(fixture));
      github.hold('acme/add');
      await signInThrough(f.instance, world);
      const adding = addSource(f, fixture, 'https://github.com/acme/add');
      await github.connected('acme/add');
      rejectedElsewhere();
      assert.deepEqual(await adding, { status: 503, body: { error: 'credential_rejected',
        message: 'GitHub rejected the sign-in this read used, so nothing was saved.' } });
      assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), sources, 'nothing was saved');
      await eventually(() => github.open === 0, 'the stopped reader to drop its held request');
      assert.equal(github.connections('acme/add'), 1, 'nothing was read again');
      assert.deepEqual(world.session.read(), sessionSignedOut('rejected'));
    });

    await t.test('an install preview', async () => {
      saveSources(fixture, [remoteEntry('acme/preview')]);
      github.hold('acme/preview');
      await signInThrough(f.instance, world);
      const previewing = postAction(f, { op: 'preview', operation: 'install', name: 'alpha', source: sharedKey(fixture, remoteEntry('acme/preview')) });
      await github.connected('acme/preview');
      rejectedElsewhere();
      const answer = await previewing;
      assert.deepEqual([answer.status, answer.body.token, answer.body.preview, answer.body.message, answer.body.reason],
        [200, null, null, ACTION_REJECTED, 'credential_rejected']);
      await eventually(() => github.open === 0, 'the stopped child to drop its held request');
    });

    await t.test('an install apply before its write gate', async () => {
      publishAlpha(github, fixture, 'acme/apply');
      saveSources(fixture, [remoteEntry('acme/apply')]);
      await signInThrough(f.instance, world);
      const preview = await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/apply')));
      // GitHub now accepts the apply's requests and never answers them.
      github.hold('acme/apply');
      const before = snapshotFiles(fixture.root);
      const applying = postAction(f, { op: 'apply', token: preview.token });
      await github.connected('acme/apply');
      rejectedElsewhere();
      assert.deepEqual(await applying, { status: 200, body: { ok: false, error: ACTION_REJECTED, mutation: 'none', reason: 'credential_rejected' } });
      assert.deepEqual(snapshotFiles(fixture.root), before, 'nothing was written');
      await eventually(() => github.open === 0, 'the stopped child to drop its held request');
    });

    await t.test('an install apply after its write gate', async t => {
      publishAlpha(github, fixture, 'acme/written');
      saveSources(fixture, [remoteEntry('acme/written')]);
      await signInThrough(f.instance, world);
      const preview = await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/written')));
      let atGate = -1;
      spawnSpy(t, { onSpawn: call => {
        const send = call.child.send;
        call.child.send = /** @type {any} */ (function (/** @type {any} */ message, /** @type {any[]} */ ...rest) {
          // GitHub rejects the access elsewhere at the moment the write gate says go.
          if (message?.type === 'gate' && message.go === true) {
            atGate = github.requests.length;
            rejectedElsewhere();
          }
          return send.call(this, message, ...rest);
        });
      } });
      const applied = await postAction(f, { op: 'apply', token: preview.token });
      assert.ok(atGate >= 0, 'the write gate said go');
      assert.deepEqual([applied.status, /** @type {any} */ (applied.body).ok], [200, true], JSON.stringify(applied.body));
      const status = cmdStatus({ root: fixture.root });
      assert.equal(status.ok && status.result.installed.alpha?.source.repository, 'https://github.com/acme/written', 'the allowed write finished');
      assert.equal(github.requests.length, atGate, 'nothing was read after the gate');
      assert.deepEqual(world.session.read(), sessionSignedOut('rejected'));
    });
  } finally {
    await f.close();
    fixture.cleanup();
  }
});

test('089 T002 an install apply told to release its access after its write gate said go finishes its write and reads nothing more', { timeout: 120_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  const world = signInWorld(t);
  const f = await packHttpFixture(fixture, { githubSession: world.session });
  try {
    publishAlpha(github, fixture, 'acme/past-gate');
    saveSources(fixture, [remoteEntry('acme/past-gate')]);
    await signInThrough(f.instance, world);
    const preview = await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/past-gate')));
    let atGate = -1;
    /** What production sent the apply's child, in order. @type {string[]} */
    const told = [];
    spawnSpy(t, { onSpawn: call => {
      const send = call.child.send;
      call.child.send = /** @type {any} */ (function (/** @type {any} */ message, /** @type {any[]} */ ...rest) {
        told.push(message?.type);
        const sent = send.call(this, message, ...rest);
        // Once the go is on its way, GitHub rejects the access for another read, so production's release message
        // follows the go; two more follow that one.
        if (message?.type === 'gate' && message.go === true) {
          atGate = github.requests.length;
          world.session.rejected(world.session.current().github);
          for (let more = 0; more < 2; more += 1) send.call(this, { type: 'release' }, () => {});
        }
        return sent;
      });
    } });
    const applied = await postAction(f, { op: 'apply', token: preview.token });
    assert.ok(atGate >= 0, 'the write gate said go');
    assert.deepEqual(told, ['start', 'gate', 'release'], 'production told the child to release its access after the go');
    assert.deepEqual([applied.status, /** @type {any} */ (applied.body).ok], [200, true], JSON.stringify(applied.body));
    const status = cmdStatus({ root: fixture.root });
    assert.equal(status.ok && status.result.installed.alpha?.source.repository, 'https://github.com/acme/past-gate',
      'the allowed write finished');
    assert.equal(github.requests.length, atGate, 'nothing was read after the gate');
    assert.deepEqual(world.session.read(), sessionSignedOut('rejected'));
  } finally {
    await f.close();
    fixture.cleanup();
  }
});

test('089 T002 GitHub rejecting the access of a Reload, Add source, preview or apply signs every panel out before the answer, a rate limit keeps the sign-in, and nothing is retried or leaked', { timeout: 180_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  github.refuse('acme/limited', 403, { 'x-ratelimit-remaining': '0' });
  github.refuse('acme/revoked', 401);
  publishAlpha(github, fixture, 'acme/team-packs');
  const tokens = [sentinelToken(), sentinelToken(), sentinelToken(), sentinelToken()];
  const world = signInWorld(t, { tokens });
  const f = await packHttpFixture(fixture, { githubSession: world.session });
  const secondId = `github-second-${randomUUID()}`;
  const second = await openInstance(secondId, () => {}, null, null, null, null, world.session);
  const events = await sessionEvents(second);
  /** Every answer a page got, for the leak check. @type {unknown[]} */
  const answers = [];
  /** @template T @param {T} answer @returns {T} */
  const kept = answer => { answers.push(answer); return answer; };
  /** Both panels read the session as signed out because GitHub rejected its access. @param {string} label */
  const rejectedEverywhere = async label => {
    for (const panel of [f.instance, second]) {
      assert.deepEqual(await sessionRoute(panel), { status: 200, body: sessionSignedOut('rejected') }, label);
    }
  };
  /** @param {string} name */
  const rowOf = async name => {
    const row = sourceRows(kept(await discover(f))).get(name);
    return [row?.status, row?.reason];
  };
  try {
    // Reload: a rate limit is named on its row, read once, and keeps the sign-in.
    saveSources(fixture, [remoteEntry('acme/limited')]);
    await signInThrough(f.instance, world);
    assert.deepEqual(await rowOf('acme/limited'), ['unavailable', 'rate_limited']);
    assert.deepEqual(await sessionRoute(second), { status: 200, body: SESSION_SIGNED_IN }, 'a rate limit keeps the sign-in');
    assert.equal(github.connections('acme/limited'), 1, 'no retry with either allowance');

    // Reload: the rejected access is forgotten before the answer, and the other panel is told.
    saveSources(fixture, [remoteEntry('acme/revoked')]);
    const told = events.seen.count;
    assert.deepEqual(await rowOf('acme/revoked'), ['unavailable', 'credential_rejected']);
    await rejectedEverywhere('a rejected Reload');
    await eventually(() => events.seen.count > told, 'the other panel told');
    assert.equal(github.connections('acme/revoked'), 1, 'no retry');
    // The next Reload is anonymous.
    const before = github.requests.length;
    assert.deepEqual(await rowOf('acme/revoked'), ['unavailable', 'catalog_unreachable']);
    assert.deepEqual(github.requests.slice(before).map(request => request.authorization), [null]);

    // Add source: the same, and nothing is saved; a rate-limited one keeps the sign-in.
    github.refuse('acme/new-revoked', 401);
    github.refuse('acme/new-limited', 429);
    const sources = fs.readFileSync(sourcesFile(fixture));
    await signInThrough(f.instance, world);
    const limitedAdd = kept(await addSource(f, fixture, 'https://github.com/acme/new-limited'));
    assert.deepEqual([limitedAdd.status, limitedAdd.body.error], [503, 'rate_limited']);
    assert.equal(world.session.read().state, 'signed_in');
    const rejectedAdd = kept(await addSource(f, fixture, 'https://github.com/acme/new-revoked'));
    assert.deepEqual([rejectedAdd.status, rejectedAdd.body.error], [503, 'credential_rejected']);
    await rejectedEverywhere('a rejected Add source');
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), sources, 'nothing was saved');

    // An install preview names the reason; a rate limit keeps the sign-in, a rejection ends it.
    saveSources(fixture, [remoteEntry('acme/limited'), remoteEntry('acme/revoked'), remoteEntry('acme/team-packs')]);
    await signInThrough(f.instance, world);
    for (const [name, reason] of [['acme/limited', 'rate_limited'], ['acme/revoked', 'credential_rejected']]) {
      const preview = kept(await postAction(f, { op: 'preview', operation: 'install', name: 'alpha', source: sharedKey(fixture, remoteEntry(name)) }));
      assert.deepEqual([preview.status, preview.body.token, preview.body.preview, preview.body.reason], [200, null, null, reason], name);
    }
    await rejectedEverywhere('a rejected preview');

    // An install apply answers Compose's own outcome with the reason, and nothing is installed.
    await signInThrough(f.instance, world);
    const preview = kept(await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/team-packs'))));
    github.refuse('acme/team-packs', 401);
    const applied = kept(await postAction(f, { op: 'apply', token: preview.token }));
    assert.deepEqual([applied.status, applied.body.ok, applied.body.mutation, applied.body.reason], [200, false, 'none', 'credential_rejected']);
    await rejectedEverywhere('a rejected apply');
    const status = cmdStatus({ root: fixture.root });
    assert.deepEqual(status.ok && Object.keys(status.result.installed), [], 'nothing was installed');

    // Four sign-ins, each forgotten at most once, and no token, device code or provider text in any answer or event.
    assert.equal(world.requests.filter(request => request.endpoint === 'code').length, 4);
    const shown = [JSON.stringify(answers), events.seen.text].join('\n');
    assert.deepEqual([...tokens, world.deviceCode, GITHUB_PROVIDER_TEXT].map(needle => occurrences(shown, needle)), [0, 0, 0, 0, 0, 0]);
  } finally {
    events.close();
    await closeInstance(secondId);
    await f.close();
    fixture.cleanup();
  }
});

test('089 T006 a rate limit names the allowance the server\'s read used: a discovery joined after a sign-in is anonymous for both requests, and Add source, a preview, and an apply after a sign-out say whose allowance they read with', { timeout: 180_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  const limited = { 'x-ratelimit-remaining': '0' };
  github.refuse('acme/limited', 403, limited);
  publishAlpha(github, fixture, 'acme/team-packs');
  const token = sentinelToken();
  const world = signInWorld(t, { tokens: [token] });
  const f = await packHttpFixture(fixture, { githubSession: world.session });
  /** Every answer a page got, for the leak check. @type {unknown[]} */
  const answers = [];
  /** @template T @param {T} answer @returns {T} */
  const kept = answer => { answers.push(answer); return answer; };
  /** A discovery's status, allowance and the limited source's row. @param {{ status: number | undefined, body: any }} answer */
  const read = answer => [answer.status, answer.body.githubLogin, sourceRows(answer.body).get('acme/limited')?.reason];
  const limitedRequests = () => github.requests.filter(request => request.repository === 'acme/limited')
    .map(request => request.authorization !== null);
  try {
    // A discovery that started signed out is joined by a request made after the sign-in: one anonymous read answers both,
    // and both are told so. The next discovery reads with the account's allowance and names it.
    saveSources(fixture, [remoteEntry('acme/limited')]);
    github.gate('acme/limited');
    const first = discoverAnswer(f);
    await github.connected('acme/limited');
    await signInThrough(f.instance, world);
    const joined = discoverAnswer(f);
    await eventually(() => f.instance.catalogRead?.readers === 2, 'the second request joins the running discovery');
    github.release('acme/limited');
    assert.deepEqual([read(kept(await first)), read(kept(await joined))], [[200, null, 'rate_limited'], [200, null, 'rate_limited']]);
    assert.deepEqual(limitedRequests(), [false], 'one anonymous read answered both requests');
    assert.deepEqual(read(kept(await discoverAnswer(f))), [200, 'octocat', 'rate_limited']);
    assert.deepEqual(limitedRequests(), [false, true]);

    // Add source and an install preview refused for the rate limit name the account; other answers name no allowance.
    github.refuse('acme/new-limited', 429);
    const added = kept(await addSource(f, fixture, 'https://github.com/acme/new-limited'));
    assert.deepEqual([added.status, added.body.error, added.body.githubLogin], [503, 'rate_limited', 'octocat']);
    saveSources(fixture, [remoteEntry('acme/limited'), remoteEntry('acme/team-packs')]);
    const refused = kept(await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/limited'))));
    assert.deepEqual([refused.token, refused.reason, refused.githubLogin], [null, 'rate_limited', 'octocat']);
    const preview = kept(await previewAlpha(f, 'install', sharedKey(fixture, remoteEntry('acme/team-packs'))));
    assert.deepEqual([typeof preview.token, 'githubLogin' in preview], ['string', false], JSON.stringify(preview));

    // That preview read with the access is applied after the sign-out: the apply reads anonymously, and says so.
    assert.deepEqual(await sessionRoute(f.instance, { op: 'sign-out' }), { status: 200, body: sessionSignedOut('signed_out') });
    github.refuse('acme/team-packs', 403, limited);
    const applied = kept(await postAction(f, { op: 'apply', token: preview.token }));
    assert.deepEqual([applied.status, applied.body.ok, applied.body.mutation, applied.body.reason, applied.body.githubLogin],
      [200, false, 'none', 'rate_limited', null]);
    assert.equal(occurrences(JSON.stringify(answers), token), 0, 'no answer holds the access');
  } finally {
    await f.close();
    fixture.cleanup();
  }
});

// It needs all four reader slots, so it runs alone (see `isolatedTest`).
isolatedTest('089 T002 GitHub rejecting a Reload\'s access for one source stops every sibling still reading with it, so no sibling or queued source asks GitHub anything more, even when GitHub answers the siblings as the rejection is reported, and the Reload answers 200 with its folder read and every GitHub source rejected', { timeout: 300_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const github = offlineGitHub(t, fixture);
  const siblings = ['held-1', 'held-2', 'held-3'];
  const queued = ['queued-1', 'queued-2', 'queued-3'];
  for (const name of [...siblings, ...queued]) github.publish(`acme/${name}`, [name]);
  github.refuse('acme/revoked', 401);
  const folder = localSource(fixture, 'folder-packs', ['folder-pack']);
  // Seven GitHub sources, then a folder. The default read, the rejected source and two siblings take the four reader
  // slots, the third sibling takes the default's, and the queued sources and the folder wait for one.
  const names = ['revoked', ...siblings, ...queued];
  saveSources(fixture, [...names.map(name => remoteEntry(`acme/${name}`)), localEntry(folder)]);
  // Ten rounds with GitHub's answers at the stand-in's own speed, then ten with every answer from memory.
  const ROUNDS = 10;
  // Each round signs in afresh, with an access of its own.
  const tokens = Array.from({ length: 2 * ROUNDS }, () => sentinelToken());
  let signIns = 0;
  const world = signInWorld(t, { tokens });
  const f = await packHttpFixture(fixture, { githubSession: world.session });
  const secondId = `github-second-${randomUUID()}`;
  const second = await openInstance(secondId, () => {}, null, null, null, null, world.session);
  const events = await sessionEvents(second);
  const spy = spawnSpy(t);
  /** The source a reader reads, by the index its request names: a saved source's name, else `default`. @param {any} reader */
  const sourceOf = reader => {
    const request = readerRequest(reader);
    return request.op === 'source' ? names[request.index] ?? 'folder-packs' : request.op;
  };
  /**
   * The round that runs: when it started, how many requests GitHub had then and when the controller reported the
   * rejection, and how many siblings still read at that report.
   * @type {{ started: number, requests: number, reported: number, reading: number } | null}
   */
  let round = null;
  /** The readers of `sources` that the running round started. @param {string[]} sources */
  const readersOf = sources => spy.readers().filter(reader => round !== null && reader.spawnedAt >= round.started
    && sources.includes(sourceOf(reader)));
  world.session.subscribe(() => {
    if (!round || round.reported >= 0 || world.session.read().outcome !== 'rejected') return;
    round.reported = github.requests.length;
    round.reading = readersOf(siblings).filter(reader => reader.exitedAt === null).length;
    // GitHub answers every sibling's held request successfully, at once, inside the controller's own report.
    for (const name of siblings) github.release(`acme/${name}`);
  });
  /** One rejection: sign in, Reload, and GitHub rejects the access for one source. @param {string} label */
  const rejectOnce = async label => {
    const token = tokens[signIns];
    signIns += 1;
    // The rejected source's request and each sibling's first API request wait, connected, until released.
    for (const name of ['revoked', ...siblings]) github.gate(`acme/${name}`);
    await signInThrough(f.instance, world);
    const current = { started: performance.now(), requests: github.requests.length, reported: -1, reading: -1 };
    round = current;
    const told = events.seen.count;
    const reading = discoverAnswer(f);
    await eventually(() => ['revoked', ...siblings].every(name => github.records.some(record =>
      record.repository === `acme/${name}` && record.acceptedAt >= current.started)), `${label}: the four GitHub readers to read`);
    // The rejected source and the three siblings read with the access, and the queued sources wait for a slot.
    assert.deepEqual(readersOf(['revoked', ...siblings]).map(reader => [sourceOf(reader), startedWith(reader, token)]).sort(),
      [['held-1', ['access']], ['held-2', ['access']], ['held-3', ['access']], ['revoked', ['access']]], label);
    assert.deepEqual(readersOf([...queued, 'folder-packs']), [], `${label}: the queued sources and the folder wait`);

    // GitHub rejects the access for one source.
    github.release('acme/revoked');
    const answer = await reading;
    assert.ok(current.reported >= 0, `${label}: the controller reported the rejection`);
    assert.equal(current.reading, 3, `${label}: all three siblings were still reading with the access when it was rejected`);
    assert.equal(answer.status, 200, `${label}: ${JSON.stringify(answer.body)}`);
    // Not one request reached GitHub after the report: no sibling's next request, with the access or without it, and
    // no queued source's. Only the requests already on their way when the report came were answered.
    assert.deepEqual(github.requests.slice(current.reported).map(request =>
      `${request.origin} ${request.repository} ${request.authorization === null ? 'anonymous' : 'credentialed'}`), [], label);
    assert.deepEqual(queued.map(name => github.requests.slice(current.requests).filter(request => request.repository === `acme/${name}`).length),
      [0, 0, 0], `${label}: no queued source asked GitHub anything`);
    // The siblings were answered while they still ran, so each that got its answer could have asked on. At the
    // stand-in's own speed a sibling's stop can come first; the caller reports how often.
    const answered = readersOf(siblings).filter(reader => github.records.some(record => record.acceptedAt >= current.started
      && record.repository === `acme/${sourceOf(reader)}` && record.answeredAt != null && reader.exitedAt !== null
      && record.answeredAt < reader.exitedAt));
    t.diagnostic(`${label}: ${answered.length} of 3 siblings got their answer before they ended; exit codes ${
      readersOf(siblings).map(reader => reader.child.exitCode).join('/')}`);
    // Every GitHub source answers the rejection as its own row; the folder was read; coverage is partial, not lost.
    const rows = sourceRows(answer.body);
    assert.deepEqual(names.map(name => [name, rows.get(`acme/${name}`)?.status, rows.get(`acme/${name}`)?.reason]),
      names.map(name => [name, 'unavailable', 'credential_rejected']), label);
    assert.deepEqual([rows.get('folder-packs')?.status, rows.get('folder-packs')?.count], ['read', 1], label);
    assert.equal(answer.body.coverage.catalog.state, 'partial', label);
    // No queued source's reader started, and the folder's, started after the rejection, was given nothing.
    assert.deepEqual(readersOf([...queued, 'folder-packs']).map(reader => [sourceOf(reader), startedWith(reader, token)]),
      [['folder-packs', ['none']]], label);
    // Every stopped reader's root is gone, so no stop was left unconfirmed.
    assert.deepEqual(fs.readdirSync(fixture.scratch).filter(name => name.startsWith('dude-canvas-packs-')), [], `${label}: no reader root left`);
    // Every panel was told and reads the session as signed out by the rejection, and a read that asks now is given nothing.
    for (const panel of [f.instance, second]) {
      assert.deepEqual(await sessionRoute(panel), { status: 200, body: sessionSignedOut('rejected') }, `${label}: every panel reads it`);
    }
    await eventually(() => events.seen.count > told, `${label}: the other panel told`);
    assert.deepEqual(world.session.current(), { github: null, forgotten: null }, label);
    assert.equal(github.requests.slice(current.requests).filter(request => request.repository === 'acme/revoked').length, 1,
      `${label}: nothing was retried`);
    assert.equal(occurrences([JSON.stringify(answer.body), events.seen.text].join('\n'), token), 0, label);
    return answered.length;
  };
  try {
    let answered = 0;
    for (let index = 1; index <= ROUNDS; index += 1) answered += await rejectOnce(`natural speed, round ${index}`);
    // At the stand-in's own speed, production's tree kill often ends a sibling before Git has produced its answer, so
    // this count varies from run to run; the rounds from memory below always answer every sibling first.
    t.diagnostic(`natural speed: ${answered} of ${3 * ROUNDS} siblings got their answer before they ended`);
    // A GitHub that answers in about a millisecond: once a Reload, now anonymous, has read every repository whole,
    // every answer the siblings are given comes from memory.
    github.remember();
    round = null;
    const primed = await discoverAnswer(f);
    assert.equal(primed.status, 200, JSON.stringify(primed.body));
    assert.deepEqual([...siblings, ...queued].map(name => sourceRows(primed.body).get(`acme/${name}`)?.status),
      Array(6).fill('read'), 'every published repository was read whole once');
    for (let index = 1; index <= ROUNDS; index += 1) {
      const label = `answers from memory, round ${index}`;
      assert.ok(await rejectOnce(label) > 0, `${label}: GitHub's answer reached a sibling before it ended`);
    }
  } finally {
    events.close();
    await closeInstance(secondId);
    await f.close();
    fixture.cleanup();
  }
});

// It needs all four reader slots, so it runs alone (see `isolatedTest`).
isolatedTest('089 T002 a Reload asked for while another still stops the GitHub reads whose access was rejected waits for that read without ending it, and then reads every source afresh, anonymously', { timeout: 120_000 }, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const github = offlineGitHub(t, fixture);
  github.publish('acme/held', ['held']);
  github.refuse('acme/revoked', 401);
  for (const name of ['revoked', 'held']) github.gate(`acme/${name}`);
  const folder = localSource(fixture, 'folder-packs', ['folder-pack']);
  saveSources(fixture, [remoteEntry('acme/revoked'), remoteEntry('acme/held'), localEntry(folder)]);
  const world = signInWorld(t);
  const f = await packHttpFixture(fixture, { githubSession: world.session });
  /** A Reload asked for as the rejection is reported, while the first read is still stopping the held sibling. @type {Promise<{ status: number | undefined, body: any }> | null} */
  let later = null;
  let reported = -1;
  world.session.subscribe(() => {
    if (later || world.session.read().outcome !== 'rejected') return;
    reported = github.requests.length;
    later = discoverAnswer(f);
  });
  const rowsOf = (/** @type {any} */ body) => {
    const rows = sourceRows(body);
    return ['acme/revoked', 'acme/held', 'folder-packs'].map(name => [name, rows.get(name)?.status, rows.get(name)?.reason]);
  };
  try {
    await signInThrough(f.instance, world);
    const first = discoverAnswer(f);
    for (const name of ['revoked', 'held']) await github.connected(`acme/${name}`);
    github.release('acme/revoked');
    // The later Reload did not end the first: it answers every source with its own outcome.
    const answer = await first;
    assert.equal(answer.status, 200, JSON.stringify(answer.body));
    assert.deepEqual(rowsOf(answer.body), [['acme/revoked', 'unavailable', 'credential_rejected'],
      ['acme/held', 'unavailable', 'credential_rejected'], ['folder-packs', 'read', null]]);
    assert.ok(later, 'a later Reload was asked for as the rejection was reported');
    // It read every source again once the first had answered, anonymously, rather than share that answer.
    github.release('acme/held');
    const again = await later;
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.deepEqual(rowsOf(again.body), [['acme/revoked', 'unavailable', 'catalog_unreachable'],
      ['acme/held', 'read', null], ['folder-packs', 'read', null]]);
    const reread = github.requests.slice(reported);
    assert.deepEqual([...new Set(reread.map(request => request.repository))].sort(), ['acme/held', 'acme/revoked']);
    assert.deepEqual([...new Set(reread.map(request => request.authorization))], [null], 'every later request was anonymous');
  } finally {
    await f.close();
    fixture.cleanup();
  }
});

test('089 T002 a GitHub reader or pack action child given access that was released while its operation goes on reads nothing, rather than read anonymously, and answers credential_rejected', { timeout: 90_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  publishAlpha(github, fixture, 'acme/team-packs');
  publishAlpha(github, fixture, 'acme/more');
  const folder = artifactSource(fixture, 'folder-packs');
  saveSources(fixture, [remoteEntry('acme/team-packs'), localEntry(folder)]);
  const spy = spawnSpy(t);
  // As the session leaves an access GitHub rejected for another read: released, while this operation's signal goes on.
  const access = new GitHubAccess(sentinelToken());
  access.release();
  const signal = new AbortController().signal;
  try {
    // A discovery still reads the library and the folder, but not the repository.
    const rows = sourceRows(await readPacks(fixture.root, signal, { discover: true, github: access }));
    assert.deepEqual([rows.get('acme/team-packs')?.status, rows.get('acme/team-packs')?.reason], ['unavailable', 'credential_rejected']);
    assert.equal(rows.get('folder-packs')?.status, 'read');
    // Add source refuses the repository without reading it, and saves nothing.
    const sources = fs.readFileSync(sourcesFile(fixture));
    const added = await addPackSource(fixture.root, signal, { location: 'https://github.com/acme/more', sourcesRevision: savedRevision(fixture) },
      { github: access });
    assert.deepEqual([added.ok, /** @type {any} */ (added).code], [false, 'credential_rejected']);
    assert.deepEqual(fs.readFileSync(sourcesFile(fixture)), sources, 'nothing was saved');
    // An install preview from the saved repository starts no child.
    const { outcome } = await runPackAction(fixture.root, signal, { op: 'preview', operation: 'install', name: 'alpha',
      source: sharedKey(fixture, remoteEntry('acme/team-packs')) }, { github: access });
    assert.deepEqual([outcome.ok, /** @type {any} */ (outcome).mutation, /** @type {any} */ (outcome).reason], [false, 'none', 'credential_rejected']);
    assert.equal(actionChildren(spy).length, 0, 'no pack action child started');
    assert.deepEqual(spy.readers().map(reader => readerRequest(reader)).map(request => request.op === 'source' ? `source ${request.index}` : request.op).sort(),
      ['default', 'source 1'], 'only the library\'s and the folder\'s readers started');
    assert.deepEqual(['acme/team-packs', 'acme/more'].map(name => github.connections(name)), [0, 0],
      'GitHub was asked nothing, with the access or anonymously');
  } finally { fixture.cleanup(); }
});

/**
 * Hold each of `repositories` at its last request, the recheck of its ref, which a GitHub catalog read asks only once
 * it has read everything else. A reader released there finishes its whole read without asking anything more.
 * @param {ReturnType<typeof offlineGitHub>} github @param {string[]} repositories `owner/repo`, in lower case
 */
function holdAtRecheck(github, repositories) {
  /** @type {Map<string, number>} */
  const lookups = new Map();
  github.onRequest(request => {
    if (!repositories.includes(request.repository) || !request.path.endsWith('/commits/main')) return;
    const seen = (lookups.get(request.repository) ?? 0) + 1;
    lookups.set(request.repository, seen);
    if (seen === 2) github.gate(request.repository);
  });
}

/**
 * Change how one catalog reader delivers its answer, as the negative cases of a clean finish need: `drop` sends none
 * and exits as if it had, `kept` marks it as Compose's kept material, and `descendant` first starts a process of its
 * own that outlives the reader, then holds its answer until its parent's stop marker appears, and says so with the file
 * `answer-held` in its own root. Node preloads this module into every child; only the reader whose request names
 * `target` (a saved source's index, or `default`) acts. The descendant ends once `quit` runs, or after a minute.
 * @param {import('node:test').TestContext} t
 * @param {ReturnType<typeof packFixture>} fixture
 * @param {'drop' | 'kept' | 'descendant'} mode
 * @param {number | 'default'} target
 */
function readerAnswer(t, fixture, mode, target) {
  const folder = path.join(fixture.temporary, `reader-answer-${mode}`);
  fs.mkdirSync(folder);
  const record = path.join(folder, 'descendant.json');
  const stopFile = path.join(folder, 'quit');
  const preload = path.join(folder, 'reader-answer.mjs');
  const descendant = "const fs = require('node:fs'); setInterval(() => { if (fs.existsSync(process.argv[1])) process.exit(0); }, 50); "
    + 'setTimeout(() => process.exit(0), 60000);';
  fs.writeFileSync(preload, [
    "import childProcess from 'node:child_process';",
    "import fs from 'node:fs';",
    "import os from 'node:os';",
    "import path from 'node:path';",
    `const request = process.env.${CATALOG_REQUEST_ENV};`,
    `const target = ${JSON.stringify(target)};`,
    "const reader = typeof process.send === 'function' && process.argv.some(arg => path.basename(arg) === 'catalog-reader.mjs');",
    "if (reader && (request === undefined ? target === 'default' : JSON.parse(request).index === target)) {",
    '  const send = process.send.bind(process);',
    '  process.send = (message, ...rest) => {',
    "    if (typeof message?.ok !== 'boolean') return send(message, ...rest);",
    `    const mode = ${JSON.stringify(mode)};`,
    "    if (mode === 'drop') {",
    "      rest.find(item => typeof item === 'function')?.(null);",
    '      return true;',
    '    }',
    "    if (mode === 'kept') return send({ ...message, kept: true }, ...rest);",
    `    const child = childProcess.spawn(process.execPath, ['-e', ${JSON.stringify(descendant)}, ${JSON.stringify(stopFile)}],`,
    "      { detached: true, stdio: 'ignore', windowsHide: true, cwd: path.dirname(process.execPath), env: { ...process.env, NODE_OPTIONS: '' } });",
    '    child.unref();',
    `    fs.writeFileSync(${JSON.stringify(record)}, JSON.stringify({ pid: child.pid }));`,
    "    fs.writeFileSync(path.join(os.tmpdir(), 'answer-held'), '');",
    `    const marker = path.join(os.tmpdir(), ${JSON.stringify(CATALOG_STOP_MARKER)});`,
    '    const wait = () => (fs.existsSync(marker) ? send(message, ...rest) : setTimeout(wait, 20));',
    '    wait();',
    '    return true;',
    '  };',
    '}',
    '',
  ].join('\n'));
  t.after(preloadIntoChildren(preload));
  // The fixture's own cleanup may run first and remove the folder; a case with a descendant tells it to quit before that.
  const quit = () => { if (fs.existsSync(folder)) fs.writeFileSync(stopFile, ''); };
  t.after(quit);
  return {
    /** The process ID of the descendant the reader started, once it did. */
    descendant: () => (fs.existsSync(record) ? /** @type {number} */ (JSON.parse(fs.readFileSync(record, 'utf8')).pid) : null),
    quit,
  };
}

/** Whether a process with this ID runs. @param {number} pid */
function running(pid) {
  try { return process.kill(pid, 0); }
  catch (error) { return /** @type {NodeJS.ErrnoException} */ (error).code !== 'ESRCH'; }
}

/** @type {Array<[string, (reader: import('node:child_process').ChildProcess, fail: () => void) => void]>} */
const CLEAN_FINISH_ORDERS = [
  // As taskkill answers 128 when the reader ended before it looked: the failure comes after production saw the close.
  ['its close comes before its failed tree kill', (reader, fail) => { reader.once('close', () => setImmediate(fail)); }],
  // The failure comes as the reader exits, before production sees it close.
  ['its failed tree kill comes as it exits, before its close', (reader, fail) => { reader.once('exit', () => fail()); }],
];
// Each order needs all four reader slots, so each runs alone (see `isolatedTest`).
for (const [order, kill] of CLEAN_FINISH_ORDERS) {
  isolatedTest(`089 T002 a GitHub sibling that the rejection stopped but that finishes its whole read before its tree kill finds it is still a confirmed stop when ${order}: it answers credential_rejected, its root is removed and four readers can still read at once`, {
    timeout: 90_000, skip: process.platform !== 'win32' && 'taskkill stops reader trees only on Windows',
  }, async t => {
    const fixture = packFixture();
    fixture.profile({});
    const github = offlineGitHub(t, fixture);
    const siblings = ['held-1', 'held-2', 'held-3'];
    for (const sibling of siblings) github.publish(`acme/${sibling}`, [sibling]);
    github.refuse('acme/revoked', 401);
    github.gate('acme/revoked');
    // Each sibling waits, connected, at its last request, so released it finishes its whole read without another.
    holdAtRecheck(github, siblings.map(sibling => `acme/${sibling}`));
    const folder = localSource(fixture, 'folder-packs', ['folder-pack']);
    const names = ['revoked', ...siblings];
    saveSources(fixture, [...names.map(source => remoteEntry(`acme/${source}`)), localEntry(folder)]);
    const world = signInWorld(t);
    const f = await packHttpFixture(fixture, { githubSession: world.session });
    const spy = spawnSpy(t);
    /** The saved source a reader reads. @param {any} reader */
    const sourceOf = reader => names[readerRequest(reader).index] ?? 'other';
    // Production's tree kill finds nothing until the sibling ended by itself, then fails, in this order.
    const kills = taskkillSpy(t, (args, fail, run) => {
      const reader = spy.readers().find(({ child }) => String(child.pid) === args[1]);
      if (reader && siblings.includes(sourceOf(reader))) kill(reader.child, fail);
      else run();
    });
    let reported = -1;
    world.session.subscribe(() => {
      if (reported >= 0 || world.session.read().outcome !== 'rejected') return;
      reported = github.requests.length;
      // GitHub answers every sibling's last request at once, inside the controller's report.
      for (const sibling of siblings) github.release(`acme/${sibling}`);
    });
    try {
      await signInThrough(f.instance, world);
      const reading = discoverAnswer(f);
      for (const source of names) await github.connected(`acme/${source}`);
      github.release('acme/revoked');
      const answer = await reading;
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      // Each sibling was stopped, got its last answer, finished its whole read and exited by itself with code 0 and
      // no signal, and its tree kill then failed.
      const stopped = spy.readers().filter(reader => kills.calls.some(call => call.args[1] === String(reader.child.pid)));
      assert.deepEqual(stopped.map(sourceOf).sort(), siblings, 'one tree kill for each sibling');
      assert.deepEqual(stopped.map(reader => [reader.child.exitCode, reader.child.signalCode]), siblings.map(() => [0, null]));
      assert.deepEqual(kills.calls.map(call => call.error !== null), [true, true, true], 'every tree kill failed');
      assert.equal(github.records.filter(record => siblings.some(sibling => record.repository === `acme/${sibling}`)
        && record.answeredAt != null).length, 3, 'GitHub answered each sibling\'s last request');
      assert.deepEqual(github.requests.slice(reported), [], 'nothing more was asked after the rejection was reported');
      // Every GitHub source answers the rejection as its own row; the folder was read; coverage is partial.
      const rows = sourceRows(answer.body);
      assert.deepEqual(names.map(source => [source, rows.get(`acme/${source}`)?.status, rows.get(`acme/${source}`)?.reason]),
        names.map(source => [source, 'unavailable', 'credential_rejected']));
      assert.deepEqual([rows.get('folder-packs')?.status, rows.get('folder-packs')?.count], ['read', 1]);
      assert.equal(answer.body.coverage.catalog.state, 'partial');
      // No root was kept, and no slot: four GitHub readers, now anonymous, each hold a request at once.
      assert.deepEqual(fs.readdirSync(fixture.scratch).filter(entry => entry.startsWith('dude-canvas-packs-')), [], 'no reader root left');
      for (const source of names) github.gate(`acme/${source}`);
      const again = discoverAnswer(f);
      try { await eventually(() => github.open === 4, 'four readers holding a request at once'); }
      finally { for (const source of names) github.release(`acme/${source}`); }
      const reread = await again;
      assert.equal(reread.status, 200, JSON.stringify(reread.body));
      assert.deepEqual(siblings.map(sibling => sourceRows(reread.body).get(`acme/${sibling}`)?.status), ['read', 'read', 'read']);
    } finally {
      await f.close();
      fixture.cleanup();
    }
  });
}

// Each unconfirmed stop keeps its reader's slot on purpose, so this runs alone (see `isolatedTest`); its cases keep at
// most three of the four, and each needs only one.
isolatedTest('089 T002 only a GitHub reader\'s whole clean finish confirms its stop without its tree kill: without its answer, with a failed stop marker, or with material Compose kept, the stop stays unconfirmed and keeps its root', {
  timeout: 120_000, skip: process.platform !== 'win32' && 'taskkill stops reader trees only on Windows',
}, async t => {
  /**
   * Stop a GitHub reader held at its last request by the end of its access, let it finish by itself, and let its tree
   * kill fail once it closed. `change` changes one part of that clean finish.
   * @param {import('node:test').TestContext} t
   * @param {(fixture: ReturnType<typeof packFixture>, spy: ReturnType<typeof spawnSpy>) => void} change
   */
  const stopGitHubReader = async (t, change) => {
    const fixture = packFixture();
    fixture.profile({});
    const github = offlineGitHub(t, fixture);
    github.publish('acme/target', ['target']);
    holdAtRecheck(github, ['acme/target']);
    saveSources(fixture, [remoteEntry('acme/target')]);
    t.after(() => fixture.cleanup());
    const spy = spawnSpy(t);
    const kills = taskkillSpy(t, (_args, fail) => {
      const [reader] = spy.readers().filter(call => readerRequest(call).op === 'source');
      reader.child.once('close', () => setImmediate(fail));
    });
    change(fixture, spy);
    const forgotten = new AbortController();
    const reading = readPacks(fixture.root, new AbortController().signal,
      { discover: true, github: new GitHubAccess(sentinelToken()), forgotten: forgotten.signal });
    await github.connected('acme/target');
    forgotten.abort();
    github.release('acme/target');
    const snapshot = await reading;
    const [reader] = spy.readers().filter(call => readerRequest(call).op === 'source');
    const row = sourceRows(snapshot).get('acme/target');
    return { row: [row?.status, row?.reason], exit: [reader.child.exitCode, reader.child.signalCode],
      killed: kills.calls.map(call => call.error !== null), kept: fs.readdirSync(fixture.scratch).includes(path.basename(reader.options.env.TMP)) };
  };

  await t.test('the whole clean finish: confirmed, and the root removed', async t => {
    assert.deepEqual(await stopGitHubReader(t, () => {}),
      { row: ['unavailable', 'credential_rejected'], exit: [0, null], killed: [true], kept: false });
  });
  await t.test('a GitHub reader that exits cleanly without its answer: unconfirmed', async t => {
    assert.deepEqual(await stopGitHubReader(t, fixture => readerAnswer(t, fixture, 'drop', 0)),
      { row: ['unavailable', 'catalog_cleanup_failed'], exit: [0, null], killed: [true], kept: true });
  });
  await t.test('a GitHub reader whose stop marker could not be written: unconfirmed', async t => {
    assert.deepEqual(await stopGitHubReader(t, () => {
      const spawn = childProcess.spawn;
      // A folder where the marker goes makes production's marker write fail for this reader alone.
      t.mock.method(childProcess, 'spawn', /** @this {any} */ function (command, args, options) {
        if (args.includes(READER) && options.env[CATALOG_REQUEST_ENV]) fs.mkdirSync(path.join(options.env.TMP, CATALOG_STOP_MARKER));
        return spawn.apply(this, arguments);
      });
    }), { row: ['unavailable', 'catalog_cleanup_failed'], exit: [0, null], killed: [true], kept: true });
  });
  await t.test('a GitHub reader whose answer says Compose kept material: unconfirmed', async t => {
    assert.deepEqual(await stopGitHubReader(t, fixture => readerAnswer(t, fixture, 'kept', 0)),
      { row: ['unavailable', 'catalog_cleanup_failed'], exit: [0, null], killed: [true], kept: true });
  });
});

// The unconfirmed stop keeps its reader's slot on purpose, so this runs alone (see `isolatedTest`).
isolatedTest('089 T002 a folder reader whose descendant outlives it stays an unconfirmed stop that keeps its root, even though it answered and exited by itself after its tree kill missed it, because only a GitHub reader starts no process of its own', {
  timeout: 60_000, skip: process.platform !== 'win32' && 'taskkill stops reader trees only on Windows',
}, async t => {
  const fixture = packFixture();
  fixture.profile({});
  fixture.catalog(['alpha']);
  const changed = readerAnswer(t, fixture, 'descendant', 'default');
  t.after(() => fixture.cleanup());
  const spy = spawnSpy(t);
  const kills = taskkillSpy(t, (_args, fail) => { spy.readers()[0].child.once('close', () => setImmediate(fail)); });
  const reading = readPacks(fixture.root, new AbortController().signal);
  await eventually(() => spy.readers().length === 1
    && fs.existsSync(path.join(spy.readers()[0].options.env.TMP, 'answer-held')), 'the reader to hold its answer');
  const [reader] = spy.readers();
  // The reader's root reaches its observed bound, which stops it; then it answers and exits by itself.
  outgrowRoot(reader.options.env.TMP);
  const snapshot = await reading;
  const pid = changed.descendant();
  try {
    assert.deepEqual(snapshot.coverage.catalog, { state: 'unavailable', reason: 'catalog_cleanup_failed',
      message: 'The catalog reader could not confirm process cleanup.' });
    assert.deepEqual([reader.child.exitCode, reader.child.signalCode], [0, null], 'the reader answered and exited by itself');
    assert.deepEqual(kills.calls.map(call => call.error !== null), [true]);
    assert.ok(fs.readdirSync(fixture.scratch).includes(path.basename(reader.options.env.TMP)), 'the root was kept');
    assert.ok(pid !== null && running(pid), 'the reader\'s descendant outlived it');
  } finally {
    changed.quit();
    if (pid !== null) await eventually(() => !running(pid), 'the descendant to end');
  }
});

test('089 T002 a child told to release its access before its start message reads nothing, never anonymously, and answers credential_rejected, and repeated releases or starts change nothing', { timeout: 120_000 }, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  publishAlpha(github, fixture, 'acme/team-packs');
  const revision = saveSources(fixture, [remoteEntry('acme/team-packs')]);
  // As `packs.mjs` launches each: a Git home directly in the child's own temporary root, and its closed request.
  const home = path.join(fixture.scratch, 'home');
  fs.mkdirSync(home);
  const reader = { [CATALOG_REQUEST_ENV]: JSON.stringify({ op: 'source', index: 0, key: sharedKey(fixture, remoteEntry('acme/team-packs')),
    revision, document: 'configured', list: true }) };
  const action = { DUDE_CANVAS_PACK_ACTION: JSON.stringify({ op: 'preview', operation: 'install', name: 'alpha',
    source: 'https://github.com/acme/team-packs', ref: 'main', custom: true, folder: null, trackedRef: null, fetch: true }) };
  const token = sentinelToken();
  /**
   * Run `script` as `packs.mjs` launches it, send it `messages` in order, and wait for it to end. `between` runs after
   * the first `split` messages, before the rest.
   * @param {string} script @param {Record<string, string>} request @param {any[]} messages
   * @param {{ split?: number, between?: () => Promise<void> }} [pause]
   */
  const run = async (script, request, messages, { split = messages.length, between } = {}) => {
    const child = fork(script, [fixture.root], { cwd: fixture.root, execArgv: [], silent: true,
      env: { ...process.env, [CATALOG_GIT_HOME_ENV]: home, ...request } });
    /** @type {any[]} */
    const answers = [];
    child.on('message', message => { answers.push(message); });
    child.stdout?.resume();
    child.stderr?.resume();
    const exited = new Promise(resolve => child.once('exit', code => resolve(code)));
    for (const message of messages.slice(0, split)) child.send(message);
    await between?.();
    for (const message of messages.slice(split)) child.send(message);
    const code = await Promise.race([exited, new Promise(resolve => setTimeout(() => resolve('running'), 30_000))]);
    if (code === 'running') child.kill('SIGKILL');
    return { code, answers };
  };
  const RELEASE = { type: 'release' };
  try {
    const refused = { ok: false, reason: 'credential_rejected',
      error: 'The GitHub access was released before this child was started, so it read nothing.' };
    for (const [label, messages] of /** @type {Array<[string, any[]]>} */ ([
      ['release, then an anonymous start', [RELEASE, { type: 'start', token: null }]],
      ['release, then a start with access', [RELEASE, { type: 'start', token }]],
      ['two releases, then both starts', [RELEASE, RELEASE, { type: 'start', token: null }, { type: 'start', token }]],
    ])) {
      assert.deepEqual(await run(READER, reader, messages), { code: 0, answers: [refused] }, `a reader: ${label}`);
      assert.deepEqual(await run(PACK_ACTION, action, messages),
        { code: 0, answers: [{ type: 'result', result: { ...refused, code: 2, reason: 'credential_rejected' } }] }, `an action child: ${label}`);
    }
    assert.equal(github.requests.length, 0, 'GitHub was asked nothing, with the access or anonymously');
    const status = cmdStatus({ root: fixture.root });
    assert.deepEqual(status.ok && Object.keys(status.result.installed), [], 'nothing was installed');

    // Started with the access, a reader that is told to release it, twice, and is sent its start again asks nothing more.
    github.gate('acme/team-packs');
    const started = await run(READER, reader, [{ type: 'start', token }, RELEASE, RELEASE, { type: 'start', token }], {
      split: 1,
      between: async () => {
        await github.connected('acme/team-packs');
        // The reader's first request waits for its answer while the release arrives; then GitHub answers it.
        setTimeout(() => github.release('acme/team-packs'), 200);
      },
    });
    assert.equal(started.code, 0);
    assert.deepEqual(started.answers.map(answer => [answer.ok, answer.source?.key]),
      [[false, sharedKey(fixture, remoteEntry('acme/team-packs'))]], 'the reader answered that it could not read the source');
    assert.deepEqual(github.requests.map(request => `${request.origin} ${request.authorization === `Bearer ${token}` ? 'access' : request.authorization}`),
      ['api access'], 'only the request on its way when the release came was made');
  } finally { fixture.cleanup(); }
});

/* ----------------------------------------------------------------------------
 * 089 T005: sign-out and the session's end end the access too. Canvas then
 * stops the whole read, and each child still reading with the access is told to
 * release its own copy before its tree kill, as one is when GitHub rejects the
 * access while the read goes on (see above).
 * ------------------------------------------------------------------------- */

// Each case lets the stopped child run to its own end instead of killing it, so this runs alone (see `isolatedTest`).
isolatedTest('089 T005 sign-out or the session\'s end tells a Reload\'s GitHub reader and an install preview\'s child, each still reading with the access, to release it before their tree kill, so nothing either asks GitHub afterwards carries it', {
  timeout: 120_000, skip: process.platform !== 'win32' && 'taskkill stops reader trees only on Windows',
}, async t => {
  /** @typedef {Awaited<ReturnType<typeof packHttpFixture>>} PackHttp */
  /** @type {Array<[string, (world: ReturnType<typeof signInWorld>, f: PackHttp) => Promise<void>, ReturnType<typeof sessionSignedOut>]>} */
  const ends = [
    ['sign-out', async (_world, f) => {
      assert.deepEqual(await sessionRoute(f.instance, { op: 'sign-out' }), { status: 200, body: sessionSignedOut('signed_out') });
    }, sessionSignedOut('signed_out')],
    ['the session\'s end', async world => { world.session.end(); }, sessionSignedOut(null)],
  ];
  /** @type {Array<[string, (f: PackHttp, fixture: ReturnType<typeof packEngineFixture>) => Promise<unknown>, unknown]>} */
  const reads = [
    ['a Reload\'s GitHub reader', f => discoverAnswer(f),
      { status: 503, body: { error: 'packs_unavailable', message: 'The pack read was cancelled or became unavailable.' } }],
    ['an install preview\'s child', (f, fixture) => postAction(f, { op: 'preview', operation: 'install', name: 'alpha',
      source: sharedKey(fixture, remoteEntry('acme/team-packs')) }),
    { status: 200, body: { token: null, thirdParty: false, preview: null,
      message: 'The pack action was cancelled before it wrote anything. Nothing changed.' } }],
  ];
  for (const [ending, end, afterwards] of ends) {
    for (const [label, read, answer] of reads) {
      await t.test(`${ending}: ${label}`, async t => {
        const fixture = packEngineFixture();
        const github = offlineGitHub(t, fixture);
        publishAlpha(github, fixture, 'acme/team-packs');
        saveSources(fixture, [remoteEntry('acme/team-packs')]);
        const token = sentinelToken();
        const world = signInWorld(t, { tokens: [token] });
        const f = await packHttpFixture(fixture, { githubSession: world.session });
        /** What production did to each child, in order: every message it sent, and its tree kill. @type {Map<object, string[]>} */
        const told = new Map();
        const spy = spawnSpy(t, { onSpawn: call => {
          /** @type {string[]} */
          const events = [];
          told.set(call, events);
          const send = call.child.send;
          call.child.send = /** @type {any} */ (function (/** @type {any} */ message, /** @type {any[]} */ ...rest) {
            events.push(String(message?.type));
            return send.call(this, message, ...rest);
          });
        } });
        /** The children production gave the access. */
        const given = () => spy.calls.filter(call => call.started.includes(token));
        // The tree kill of a child given the access finds nothing until that child ended by itself, so the child reads
        // on with whatever GitHub answers it; every other tree kill is real.
        const kills = taskkillSpy(t, (args, fail, run) => {
          const stopped = given().find(({ child }) => String(child.pid) === args[1]);
          if (!stopped) return run();
          told.get(stopped)?.push('kill');
          stopped.child.once('close', () => setImmediate(fail));
        });
        try {
          // Every request for the repository waits, connected, until GitHub answers them all inside the controller's
          // own report that the access ended.
          github.gate('acme/team-packs');
          await signInThrough(f.instance, world);
          let ended = -1;
          world.session.subscribe(() => {
            if (ended >= 0 || world.session.read().state !== 'signed_out') return;
            ended = github.requests.length;
            github.release('acme/team-packs');
          });
          const reading = read(f, fixture);
          await github.connected('acme/team-packs');
          await end(world, f);
          assert.deepEqual(await reading, answer);
          assert.ok(ended > 0, 'the access ended while the child held a request');
          assert.equal(given().length, 1, 'one child was given the access');
          const [child] = given();
          // GitHub's answer reached the child, which read on and ended by itself, and nothing it asked after the end
          // carried the access, because it was told to release it before its tree kill.
          assert.deepEqual(github.requests.slice(ended).filter(request => request.authorization !== null).map(request => request.origin),
            [], 'no request after the end carried the access');
          assert.deepEqual(told.get(child), ['start', 'release', 'kill'], 'told to release the access before its tree kill');
          assert.ok(github.records.some(record => record.answeredAt != null), 'GitHub answered the request on its way');
          assert.deepEqual([child.child.exitCode, child.child.signalCode], [0, null], 'the child ended by itself');
          // Its tree kill failed, yet its root was removed: the child's own clean finish ended its stop.
          assert.deepEqual(kills.calls.filter(call => call.args[1] === String(child.child.pid)).map(call => call.error !== null), [true]);
          assert.equal(fs.readdirSync(fixture.scratch).includes(path.basename(child.options.env.TMP)), false, 'its root was removed');
          assert.deepEqual(await sessionRoute(f.instance), { status: 200, body: afterwards });
          assert.deepEqual(world.session.current(), { github: null, forgotten: null });
        } finally {
          await f.close();
          fixture.cleanup();
        }
      });
    }
  }
});

// The stopped reader runs to its own end instead of being killed, so this runs alone (see `isolatedTest`).
isolatedTest('089 T005 a Reload\'s GitHub reader whose deadline stop is still under way when sign-out ends its access is told to release it then, so the answer GitHub still owed it leads to no request that carries the access', {
  timeout: 120_000, skip: process.platform !== 'win32' && 'taskkill stops reader trees only on Windows',
}, async t => {
  const fixture = packEngineFixture();
  const github = offlineGitHub(t, fixture);
  publishAlpha(github, fixture, 'acme/team-packs');
  saveSources(fixture, [remoteEntry('acme/team-packs')]);
  const token = sentinelToken();
  const world = signInWorld(t, { tokens: [token] });
  const f = await packHttpFixture(fixture, { githubSession: world.session });
  /** What production did to each child, in order: every message it sent, and its tree kill. @type {Map<object, string[]>} */
  const told = new Map();
  /** @type {NodeJS.Timeout | undefined} */
  let late;
  const spy = spawnSpy(t, {
    // The reader given the access gets its start message 20 seconds after its launch, as a slow launch would. Its own
    // 30-second acquisition and 15-second request bound run from that start, so GitHub still owes it an answer when
    // production's 30-second deadline, which runs from the reader's admission, stops it.
    onStart: (call, deliver) => {
      if (call.started.at(-1) === token) late = setTimeout(deliver, 20_000);
      else deliver();
    },
    onSpawn: call => {
      /** @type {string[]} */
      const events = [];
      told.set(call, events);
      const send = call.child.send;
      call.child.send = /** @type {any} */ (function (/** @type {any} */ message, /** @type {any[]} */ ...rest) {
        events.push(String(message?.type));
        return send.call(this, message, ...rest);
      });
    },
  });
  /** The children production gave the access. */
  const given = () => spy.calls.filter(call => call.started.includes(token));
  /** @type {Promise<{ status: number | undefined, body: any }> | null} */
  let signingOut = null;
  // The deadline's tree kill of the reader given the access takes its time: it finds nothing until that reader ended
  // by itself, and the user signs out while it runs. Every other tree kill is real.
  const kills = taskkillSpy(t, (args, fail, run) => {
    const stopped = given().find(({ child }) => String(child.pid) === args[1]);
    if (!stopped) return run();
    told.get(stopped)?.push('kill');
    stopped.child.once('close', () => setImmediate(fail));
    signingOut = sessionRoute(f.instance, { op: 'sign-out' });
  });
  try {
    // Every request for the repository waits, connected, until GitHub answers them all inside the controller's own
    // report that the access ended.
    github.gate('acme/team-packs');
    await signInThrough(f.instance, world);
    let ended = -1;
    world.session.subscribe(() => {
      if (ended >= 0 || world.session.read().state !== 'signed_out') return;
      ended = github.requests.length;
      github.release('acme/team-packs');
    });
    const answer = await discoverAnswer(f);
    assert.equal(given().length, 1, 'one reader was given the access');
    const [reader] = given();
    assert.ok(signingOut, 'the user signed out while the reader\'s tree kill ran');
    assert.deepEqual(await signingOut, { status: 200, body: sessionSignedOut('signed_out') });
    const kill = kills.calls.find(call => call.args[1] === String(reader.child.pid));
    assert.ok(kill && kill.calledAt - reader.spawnedAt >= 25_000, 'its 30-second deadline stopped it');
    assert.ok(ended > 0, 'the access ended while the reader held a request');
    assert.ok(github.requests.slice(0, ended).some(request => request.authorization?.includes(token) === true),
      'the request on its way carried the access');
    // GitHub's answer reached the reader, which read on and ended by itself, and nothing it asked after the end
    // carried the access: its stop was already under way when its access ended, and it was still told to release it.
    assert.ok(github.records.some(record => record.answeredAt != null), 'GitHub answered the request on its way');
    assert.deepEqual(github.requests.slice(ended).filter(request => request.authorization !== null)
      .map(request => `${request.origin} ${request.path}`), [], 'no request after the end carried the access');
    assert.deepEqual(told.get(reader), ['start', 'kill', 'release'], 'told to release the access while its deadline stop ran');
    assert.deepEqual(answer, { status: 503, body: { error: 'packs_unavailable', message: 'The pack read was cancelled or became unavailable.' } });
    assert.deepEqual([reader.child.exitCode, reader.child.signalCode], [0, null], 'the reader ended by itself');
    // Its tree kill failed, yet its root was removed: its own clean finish confirmed its stop, so its slot was
    // released too.
    assert.deepEqual(kills.calls.filter(call => call.args[1] === String(reader.child.pid)).map(call => call.error !== null), [true]);
    assert.equal(fs.readdirSync(fixture.scratch).includes(path.basename(reader.options.env.TMP)), false, 'its root was removed');
    assert.deepEqual(world.session.current(), { github: null, forgotten: null });
  } finally {
    clearTimeout(late);
    await f.close();
    fixture.cleanup();
  }
});

// The reader's tree kill reports only after its stop window, and a read that ignored the reader's clean finish then
// would keep its slot for the life of its process, so this runs alone (see `isolatedTest`).
isolatedTest('089 T005 a GitHub reader whose access ended and that finished cleanly within its stop window is a confirmed stop even while its tree kill has yet to report as that window ends: it answers credential_rejected, its root is removed and four readers can still read at once', {
  timeout: 90_000, skip: process.platform !== 'win32' && 'taskkill stops reader trees only on Windows',
}, async t => {
  const fixture = packFixture();
  fixture.profile({});
  const github = offlineGitHub(t, fixture);
  const names = ['target', 'more-1', 'more-2', 'more-3'];
  for (const name of names) github.publish(`acme/${name}`, [name]);
  // The reader waits, connected, at its last request, so released it finishes its whole read without another.
  holdAtRecheck(github, ['acme/target']);
  saveSources(fixture, [remoteEntry('acme/target')]);
  t.after(() => fixture.cleanup());
  const spy = spawnSpy(t);
  let closedAt = Infinity;
  /** @type {() => void} */
  let report = () => {};
  // As a taskkill still running when the stop window ends: it kills nothing, and reports its failure only when the
  // test lets it.
  const kills = taskkillSpy(t, (args, fail) => {
    spy.readers().find(({ child }) => String(child.pid) === args[1])?.child.once('close', () => { closedAt = performance.now(); });
    report = fail;
  });
  const forgotten = new AbortController();
  const reading = readPacks(fixture.root, new AbortController().signal,
    { discover: true, github: new GitHubAccess(sentinelToken()), forgotten: forgotten.signal });
  await github.connected('acme/target');
  forgotten.abort();
  github.release('acme/target');
  const snapshot = await reading;
  const [reader] = spy.readers().filter(call => readerRequest(call).op === 'source');
  assert.deepEqual(kills.calls.map(call => call.args[1]), [String(reader.child.pid)], 'one tree kill, of the reader');
  const [kill] = kills.calls;
  // Only once the stop window has ended does the tree kill report its failure, as one its own timeout ended does.
  await new Promise(resolve => setTimeout(resolve, Math.max(0, kill.calledAt + STOP_CONFIRM_MS + 250 - performance.now())));
  report();
  // The reader got its last answer, finished its whole read and exited by itself, with code 0 and no signal, within
  // its stop window; its tree kill reported only after that window.
  assert.deepEqual([reader.child.exitCode, reader.child.signalCode], [0, null], 'the reader ended by itself');
  assert.ok(closedAt - kill.calledAt < STOP_CONFIRM_MS, 'the reader closed within its stop window');
  assert.ok(Number(kill.durationMs) > STOP_CONFIRM_MS, 'its tree kill reported after that window');
  t.diagnostic(`the reader closed ${(closedAt - kill.calledAt).toFixed(0)} ms after its tree kill began; the kill reported after ${Number(kill.durationMs).toFixed(0)} ms`);
  const row = sourceRows(snapshot).get('acme/target');
  const kept = fs.readdirSync(fixture.scratch).includes(path.basename(reader.options.env.TMP));
  // Four GitHub readers, now anonymous, can each hold a request at once only if the stopped reader's slot was released.
  saveSources(fixture, names.map(name => remoteEntry(`acme/${name}`)));
  for (const name of names) github.gate(`acme/${name}`);
  const again = readPacks(fixture.root, new AbortController().signal, { discover: true });
  let four = true;
  try { await eventually(() => github.open === 4, 'four readers holding a request at once'); }
  catch { four = false; }
  finally { for (const name of names) github.release(`acme/${name}`); }
  const reread = sourceRows(await again);
  assert.deepEqual({ row: [row?.status, row?.reason], kept, four, reread: names.map(name => reread.get(`acme/${name}`)?.status) },
    { row: ['unavailable', 'credential_rejected'], kept: false, four: true, reread: ['read', 'read', 'read', 'read'] });
  assert.equal(kills.calls.length, 1, 'nothing else was stopped');
});

/* ----------------------------------------------------------------------------
 * 089 T003: Server boundary live request join on projection/refresh and
 * read-only Team & Memory catalog endpoints (/api/catalog/{specialists,skills,memory}).
 * ------------------------------------------------------------------------- */

test('089 T003 live progress.requests join attaches blocking and advisory requests at HTTP boundary without mutating disk projection or stage/gates', async () => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dude-canvas-089-live-'));
  const ideaPath = '.dude/ideas/089-live-join.md';
  const specPath = '.dude/specs/089-live-join/spec.md';
  const tasksPath = '.dude/specs/089-live-join/tasks.md';
  const otherIdeaPath = '.dude/ideas/090-other-item.md';
  const otherSpecPath = '.dude/specs/090-other-item/spec.md';
  const writeFile = (rel, text) => {
    const abs = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  };
  writeFile(specPath, '---\nwork_type: design\ndesign_status: proposed\n---\n# Live Join\n');
  writeFile(tasksPath, '## Phase 1: Core\n- [~] T001@aaaaaaaa Active work\n');
  writeFile(ideaPath, [
    '---',
    'title: Live Join',
    'slug: live-join',
    'status: defined',
    `spec_path: ${specPath}`,
    'work_intent: fix',
    'work_domain: code',
    '---',
    '',
    '## Idea',
    '',
    'Verify live request join at response boundary.',
    '',
  ].join('\n'));
  writeFile(otherSpecPath, '# Other\n');
  writeFile('.dude/specs/090-other-item/tasks.md', '- [ ] T001@bbbbbbbb Other\n');
  writeFile(otherIdeaPath, `---\ntitle: Other\nslug: other-item\nstatus: defined\nspec_path: ${otherSpecPath}\n---\n\n## Idea\n\nOther.\n`);

  const bd = installBdFixture([{ output: [] }, { output: [] }, { output: [] }, { output: [] }, { output: [] }, { output: [] }]);
  const instanceIdNoProvider = `live-join-no-provider-${randomUUID()}`;
  const instanceIdLive = `live-join-provider-${randomUUID()}`;
  try {
    await bd.run(async () => {
      // 1. Without a needsYou provider, progress.requests stays explicitly unavailable.
      const noProvider = await openInstance(instanceIdNoProvider, () => {}, null, { root, target: ideaPath });
      const unjoined = await (await call(noProvider.url, { path: '/api/projection' })).json();
      assert.equal(unjoined.projection.stage, 'In progress');
      assert.deepEqual(unjoined.projection.classificationWords, ['Fix', 'Code']);
      assert.deepEqual(unjoined.projection.progress.gates, [{ kind: 'design-approval', source: specPath }]);
      assert.equal(unjoined.projection.progress.requests.state, 'unavailable');
      assert.ok(unjoined.projection.progress.requests.reason);
      assert.deepEqual(unjoined.projection.progress.requests.items, []);
      await closeInstance(instanceIdNoProvider);

      // 2. With a live provider, join blocking & advisory requests for exact scope without mutating disk projection.
      let mockFeed = {
        coverage: { state: 'current', reason: null, affected: [] },
        requests: [
          {
            phase: 'pending',
            request: {
              requestRef: 'req-blocking-1',
              class: 'fact',
              owner: 'dude-spec-lead',
              blocking: true,
              scope: { kind: 'feature', ideaPath, specPath },
            },
          },
          {
            phase: 'pending',
            request: {
              requestRef: 'req-advisory-2',
              class: 'scope_choice',
              owner: 'dude',
              blocking: false,
              scope: { kind: 'idea', ideaPath },
            },
          },
          {
            phase: 'pending',
            request: {
              requestRef: 'req-other-feature',
              class: 'fact',
              owner: 'dude',
              blocking: true,
              scope: { kind: 'feature', ideaPath: otherIdeaPath, specPath: otherSpecPath },
            },
          },
          {
            phase: 'pending',
            request: {
              requestRef: 'req-session',
              class: 'permission',
              owner: 'dude',
              blocking: true,
              scope: { kind: 'session' },
            },
          },
          {
            phase: 'applied',
            request: {
              requestRef: 'req-already-applied',
              class: 'fact',
              owner: 'dude',
              blocking: true,
              scope: { kind: 'feature', ideaPath, specPath },
            },
          },
        ],
      };
      const liveProvider = /** @type {any} */ ({
        matchesRoot: (candidate) => path.resolve(candidate) === path.resolve(root),
        subscribe: () => () => {},
        read: () => mockFeed,
        refresh: async () => mockFeed,
      });

      const live = await openInstance(instanceIdLive, () => {}, null, { root, target: ideaPath }, liveProvider);
      const beforeStage = /** @type {any} */ (live.projection).stage;
      const beforeGates = /** @type {any} */ (live.projection).progress.gates;

      // Disk projection on instance stays immutable & uncached with unavailable requests.
      assert.equal(/** @type {any} */ (live.projection).progress.requests.state, 'unavailable');
      assert.deepEqual(/** @type {any} */ (live.projection).progress.requests.items, []);

      // GET /api/projection joins live blocking and advisory requests only for exact scope.
      const resGet = await call(live.url, { path: '/api/projection' });
      assert.equal(resGet.status, 200);
      assert.equal(resGet.headers.get('cache-control'), 'no-store');
      const bodyGet = await resGet.json();
      assert.deepEqual(bodyGet.projection.progress.requests, {
        state: 'current',
        reason: null,
        source: 'needs-you',
        items: [
          { requestRef: 'req-blocking-1', class: 'fact', owner: 'dude-spec-lead', blocking: true },
          { requestRef: 'req-advisory-2', class: 'scope_choice', owner: 'dude', blocking: false },
        ],
      });
      assert.equal(bodyGet.projection.stage, beforeStage, 'FR-014: live requests never change stage');
      assert.deepEqual(bodyGet.projection.progress.gates, beforeGates, 'FR-014: live requests add no required gate');
      assert.equal(/** @type {any} */ (live.projection).progress.requests.state, 'unavailable', 'live requests are never cached onto instance.projection');

      // POST /api/refresh also joins live requests at the response boundary.
      const resRefresh = await call(live.url, {
        path: '/api/refresh',
        method: 'POST',
        headers: { origin: new URL(live.url).origin, 'content-type': 'application/json' },
        body: JSON.stringify({ target: ideaPath }),
      });
      assert.equal(resRefresh.status, 200);
      const bodyRefresh = await resRefresh.json();
      assert.equal(bodyRefresh.replaced, true);
      assert.equal(bodyRefresh.projection.progress.requests.state, 'current');
      assert.equal(bodyRefresh.projection.progress.requests.items.length, 2);
      assert.equal(/** @type {any} */ (live.projection).progress.requests.state, 'unavailable');

      // Partial coverage reports state: 'partial' with explicit reason (never 'current' or None).
      mockFeed = {
        coverage: { state: 'partial', reason: null, affected: [{ scope: { kind: 'session' }, phase: 'uncertain' }] },
        requests: mockFeed.requests.slice(0, 1),
      };
      const partialBody = await (await call(live.url, { path: '/api/projection' })).json();
      assert.equal(partialBody.projection.progress.requests.state, 'partial');
      assert.ok(partialBody.projection.progress.requests.reason);
      assert.deepEqual(partialBody.projection.progress.requests.items, [
        { requestRef: 'req-blocking-1', class: 'fact', owner: 'dude-spec-lead', blocking: true },
      ]);

      // Unavailable provider coverage reports state: 'unavailable' with explicit reason and empty items.
      mockFeed = {
        coverage: { state: 'unavailable', reason: 'session_ended', affected: [] },
        requests: mockFeed.requests,
      };
      const unavailBody = await (await call(live.url, { path: '/api/projection' })).json();
      assert.equal(unavailBody.projection.progress.requests.state, 'unavailable');
      assert.equal(unavailBody.projection.progress.requests.reason, 'session_ended');
      assert.deepEqual(unavailBody.projection.progress.requests.items, []);
    });
  } finally {
    await closeInstance(instanceIdNoProvider);
    await closeInstance(instanceIdLive);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('089 T003 read-only catalog endpoints serve specialists, skills, and memory safely across populated, empty, symlink, oversize, UTF-8, and HTTP guard cases', async t => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dude-canvas-089-catalog-'));
  const outside = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dude-canvas-089-outside-'));
  const emptyRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dude-canvas-089-empty-'));
  const writeFile = (base, rel, data) => {
    const abs = path.join(base, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, data);
  };

  // Populate specialists across core, pack, local, and project tiers + .support/ + oversize + invalid UTF-8.
  writeFile(root, '.github/agents/dude-spec-lead.agent.md', [
    '---',
    'name: "Spec Lead"',
    'description: "Owns definition packages."',
    '---',
    '',
    '## Scope',
    '',
    'Own idea intake and feature definitions.',
    '',
    '## Boundaries',
    '',
    'Never mutate task glyphs or run terminal commands.',
    '',
  ].join('\n'));
  writeFile(root, '.github/agents/dude-spec-lead.support/notes.md', 'Support companion.\n');
  writeFile(root, '.github/agents/dude-pack-coding-coder.agent.md', '---\nname: "Coder"\ndescription: "Implements software."\n---\n\n## Scope\n\nImplement code.\n');
  writeFile(root, '.github/agents/dude-local-helper.agent.md', '---\nname: "Local Helper"\ndescription: "Project local."\n---\n\nLead paragraph summary.\n');
  writeFile(root, '.github/agents/custom-bot.agent.md', '---\nname: "Custom"\ndescription: "Project custom."\n---\n\n## Boundaries\n\nRead only.\n');
  writeFile(root, '.github/agents/dude-local-oversize.agent.md', `---\nname: "Huge"\ndescription: "Over 64 KiB."\n---\n\n${'a'.repeat(70 * 1024)}\n`);
  writeFile(root, '.github/agents/dude-local-badutf8.agent.md', Buffer.from([0x2d, 0x2d, 0x2d, 0x0a, 0xff, 0xfe]));

  // Populate skills across tiers + README + oversize + invalid UTF-8.
  writeFile(root, '.github/skills/dude-engine/SKILL.md', '---\nname: "dude-engine"\ndescription: "Core engine."\n---\n\n# Engine\n');
  writeFile(root, '.github/skills/dude-engine/README.md', '# Engine README\n');
  writeFile(root, '.github/skills/dude-pack-coding-tdd/SKILL.md', '---\nname: "dude-pack-coding-tdd"\ndescription: "Pack TDD skill."\n---\n\n# TDD\n');
  writeFile(root, '.github/skills/dude-local-oversize/SKILL.md', `---\nname: "dude-local-oversize"\ndescription: "Oversize skill."\n---\n\n${'b'.repeat(70 * 1024)}\n`);
  writeFile(root, '.github/skills/project/SKILL.md', '---\nname: "project"\ndescription: "Project skill."\n---\n\n# Project\n');
  writeFile(root, '.github/skills/dude-local-badutf8/SKILL.md', Buffer.from([0xff, 0xfe, 0xfd]));

  // Populate memory files: normal, oversize, invalid UTF-8, non-md ignored, nested dir ignored.
  writeFile(root, '.dude/memory/guardrails.md', '# Guardrails\n\n## Entries\n\n- Rule one\n  - nested note\n- Rule two\n');
  writeFile(root, '.dude/memory/oversize.md', `# Huge\n\n${'m'.repeat(70 * 1024)}\n`);
  writeFile(root, '.dude/memory/badutf8.md', Buffer.from([0x23, 0x20, 0xff, 0xfe]));
  writeFile(root, '.dude/memory/ignored.txt', 'Not markdown.\n');
  writeFile(root, '.dude/memory/nested/deep.md', '# Nested ignored\n');

  // Symlinks outside workspace (POSIX).
  const secret = 'CATALOG-OUTSIDE-SECRET-089';
  if (process.platform !== 'win32') {
    writeFile(outside, 'secret.md', `---\nname: "Secret"\ndescription: "${secret}"\n---\n${secret}\n`);
    writeFile(outside, 'secret-skill/SKILL.md', `---\nname: "SecretSkill"\ndescription: "${secret}"\n---\n${secret}\n`);
    fs.symlinkSync(path.join(outside, 'secret.md'), path.join(root, '.github/agents/dude-local-linked.agent.md'));
    fs.symlinkSync(path.join(outside, 'secret-skill'), path.join(root, '.github/skills/dude-local-linked'));
    fs.symlinkSync(path.join(outside, 'secret.md'), path.join(root, '.dude/memory/linked.md'));
  }

  const snapshotWithLinks = (dir) => {
    /** @type {Array<[string, string, string]>} */
    const out = [];
    const walkDir = (current) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const abs = path.join(current, entry.name);
        const rel = path.relative(dir, abs).split(path.sep).join('/');
        if (entry.isSymbolicLink()) out.push([rel, 'symlink', fs.readlinkSync(abs)]);
        else if (entry.isDirectory()) walkDir(abs);
        else if (entry.isFile()) out.push([rel, 'file', createHash('sha256').update(fs.readFileSync(abs)).digest('hex')]);
      }
    };
    walkDir(dir);
    return out;
  };
  const before = snapshotWithLinks(root);
  const spawns = t.mock.method(childProcess.ChildProcess.prototype, 'spawn');
  const idPopulated = `catalog-populated-${randomUUID()}`;
  const idEmpty = `catalog-empty-${randomUUID()}`;
  const idUnbound = `catalog-unbound-${randomUUID()}`;
  const idMismatch = `catalog-mismatch-${randomUUID()}`;
  try {
    const populated = await openInstance(idPopulated, () => {}, Object.freeze({ complete: true }), { root });
    const emptyInst = await openInstance(idEmpty, () => {}, Object.freeze({ complete: true }), { root: emptyRoot });
    const unbound = await openInstance(idUnbound, () => {}, Object.freeze({ complete: true }));
    let allowRoot = true;
    const driftProvider = /** @type {any} */ ({
      matchesRoot: (candidate) => allowRoot && path.resolve(candidate) === path.resolve(root),
      subscribe: () => () => {},
    });
    const mismatchInst = await openInstance(idMismatch, () => {}, Object.freeze({ complete: true }), { root }, driftProvider);

    // 1. Specialists catalog.
    const specRes = await call(populated.url, { path: '/api/catalog/specialists' });
    assert.equal(specRes.status, 200);
    assert.equal(specRes.headers.get('cache-control'), 'no-store');
    const specBody = await specRes.json();
    assert.match(specBody.rootIdentity, /^sha256:[a-f0-9]{64}$/);
    assert.deepEqual(specBody.coverage, { state: 'current', reason: null, message: null });
    assert.equal(JSON.stringify(specBody).includes(secret), false, 'symlink target never leaked');
    assert.equal(JSON.stringify(specBody).includes(root), false, 'host root never leaked');
    const specLead = specBody.items.find(item => item.name === 'dude-spec-lead');
    assert.equal(specLead.key, 'specialist:dude-spec-lead');
    assert.equal(specLead.path, '.github/agents/dude-spec-lead.agent.md');
    assert.deepEqual(specLead.declaredName, { state: 'read', value: 'Spec Lead' });
    assert.deepEqual(specLead.description, { state: 'read', value: 'Owns definition packages.' });
    assert.equal(specLead.tier, 'core');
    assert.equal(specLead.namespace, 'dude');
    assert.match(specLead.scopeSummary, /Own idea intake/);
    assert.match(specLead.coordinationBoundaries, /Never mutate task glyphs/);
    assert.match(specLead.contentIdentity, /^sha256:[a-f0-9]{64}$/);
    assert.ok(specLead.files.paths.includes('.github/agents/dude-spec-lead.support/notes.md'));
    assert.deepEqual(specLead.notRead, []);
    assert.equal(Object.hasOwn(specLead, 'assignedTask'), false);
    assert.equal(specBody.items.find(item => item.name === 'dude-pack-coding-coder').tier, 'pack');
    assert.equal(specBody.items.find(item => item.name === 'dude-local-helper').tier, 'local');
    assert.equal(specBody.items.find(item => item.name === 'custom-bot').tier, 'project');
    const specHuge = specBody.items.find(item => item.name === 'dude-local-oversize');
    assert.deepEqual(specHuge.declaredName, { state: 'read', value: 'Huge' });
    assert.equal(specHuge.contentIdentity, null, 'oversize agent does not hash truncated bytes');
    const specBadUtf8 = specBody.items.find(item => item.name === 'dude-local-badutf8');
    assert.equal(specBadUtf8.description.state, 'unavailable');
    assert.equal(specBadUtf8.description.reason, 'invalid_utf8');
    if (process.platform !== 'win32') {
      const specLinked = specBody.items.find(item => item.name === 'dude-local-linked');
      assert.equal(specLinked.description.reason, 'linked');
      assert.equal(specLinked.notRead[0].reason, 'linked');
    }

    // 2. Skills catalog.
    const skillsRes = await call(populated.url, { path: '/api/catalog/skills' });
    assert.equal(skillsRes.status, 200);
    assert.equal(skillsRes.headers.get('cache-control'), 'no-store');
    const skillsBody = await skillsRes.json();
    assert.match(skillsBody.rootIdentity, /^sha256:[a-f0-9]{64}$/);
    assert.deepEqual(skillsBody.coverage, { state: 'current', reason: null, message: null });
    assert.equal(JSON.stringify(skillsBody).includes(secret), false);
    const engineSkill = skillsBody.items.find(item => item.name === 'dude-engine');
    assert.equal(engineSkill.key, 'skill:dude-engine');
    assert.equal(engineSkill.path, '.github/skills/dude-engine/SKILL.md');
    assert.equal(engineSkill.tier, 'core');
    assert.equal(engineSkill.namespace, 'dude');
    assert.match(engineSkill.contentIdentity, /^sha256:[a-f0-9]{64}$/);
    assert.deepEqual(engineSkill.documents.map(doc => doc.path), ['SKILL.md', 'README.md']);
    assert.equal(skillsBody.items.find(item => item.name === 'project').tier, 'project');
    assert.equal(skillsBody.items.find(item => item.name === 'dude-pack-coding-tdd').tier, 'pack');
    const hugeSkill = skillsBody.items.find(item => item.name === 'dude-local-oversize');
    assert.equal(hugeSkill.contentIdentity, null);
    assert.equal(hugeSkill.documents[0].tooLarge, true);
    assert.ok(hugeSkill.documents[0].byteLength > 64 * 1024);
    const badUtf8Skill = skillsBody.items.find(item => item.name === 'dude-local-badutf8');
    assert.equal(badUtf8Skill.description.reason, 'invalid_utf8');
    if (process.platform !== 'win32') {
      const linkedSkill = skillsBody.items.find(item => item.name === 'dude-local-linked');
      assert.equal(linkedSkill.description.reason, 'linked');
      assert.equal(linkedSkill.notRead[0].reason, 'linked');
    }

    // 3. Memory catalog.
    const memRes = await call(populated.url, { path: '/api/catalog/memory' });
    assert.equal(memRes.status, 200);
    assert.equal(memRes.headers.get('cache-control'), 'no-store');
    const memBody = await memRes.json();
    assert.match(memBody.rootIdentity, /^sha256:[a-f0-9]{64}$/);
    assert.deepEqual(memBody.coverage, { state: 'current', reason: null, message: null });
    assert.equal(JSON.stringify(memBody).includes(secret), false);
    assert.equal(memBody.items.some(item => item.fileName === 'ignored.txt' || item.fileName === 'deep.md'), false);
    const guardrails = memBody.items.find(item => item.fileName === 'guardrails.md');
    assert.equal(guardrails.key, 'memory:guardrails');
    assert.equal(guardrails.path, '.dude/memory/guardrails.md');
    assert.match(guardrails.contentIdentity, /^sha256:[a-f0-9]{64}$/);
    assert.equal(guardrails.entryCount, 2);
    assert.equal(guardrails.body.state, 'read');
    assert.match(guardrails.body.text, /Rule one/);
    const hugeMem = memBody.items.find(item => item.fileName === 'oversize.md');
    assert.equal(hugeMem.contentIdentity, null);
    assert.equal(hugeMem.entryCount, null);
    assert.equal(hugeMem.body.state, 'too_large');
    assert.ok(hugeMem.body.byteLength > 64 * 1024);
    const badUtf8Mem = memBody.items.find(item => item.fileName === 'badutf8.md');
    assert.equal(badUtf8Mem.body.state, 'unavailable');
    assert.equal(badUtf8Mem.body.reason, 'invalid_utf8');
    if (process.platform !== 'win32') {
      const linkedMem = memBody.items.find(item => item.fileName === 'linked.md');
      assert.equal(linkedMem.body.state, 'unavailable');
      assert.equal(linkedMem.body.reason, 'linked');
      assert.equal(linkedMem.notRead[0].reason, 'linked');
    }

    // 4. Empty directories report coverage.state === 'empty' with items: [].
    for (const route of ['/api/catalog/specialists', '/api/catalog/skills', '/api/catalog/memory']) {
      const res = await call(emptyInst.url, { path: route });
      assert.equal(res.status, 200, route);
      const body = await res.json();
      assert.match(body.rootIdentity, /^sha256:[a-f0-9]{64}$/, route);
      assert.deepEqual(body.coverage, { state: 'empty', reason: null, message: null }, route);
      assert.deepEqual(body.items, [], route);
    }

    // 4b. Collection root symlink refuses the whole collection closed without leaking target bytes.
    if (process.platform !== 'win32') {
      const linkedCollectionRoot = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dude-canvas-089-linked-root-'));
      const linkedId = `catalog-linked-root-${randomUUID()}`;
      try {
        fs.mkdirSync(path.join(linkedCollectionRoot, '.dude'), { recursive: true });
        fs.symlinkSync(outside, path.join(linkedCollectionRoot, '.dude', 'memory'));
        const linkedInst = await openInstance(linkedId, () => {}, Object.freeze({ complete: true }), { root: linkedCollectionRoot });
        const linkedRes = await call(linkedInst.url, { path: '/api/catalog/memory' });
        assert.equal(linkedRes.status, 200);
        const linkedBody = await linkedRes.json();
        assert.equal(linkedBody.coverage.state, 'unavailable');
        assert.equal(linkedBody.coverage.reason, 'catalog_unsafe_path');
        assert.equal(linkedBody.items, null);
        assert.equal(JSON.stringify(linkedBody).includes(secret), false);
      } finally {
        await closeInstance(linkedId);
        fs.rmSync(linkedCollectionRoot, { recursive: true, force: true });
      }
    }

    // 5. Guards: unbound (503), identity drift (409), method/query/suffix (404), body (400), cross-origin (403).
    const { host, origin, port } = new URL(populated.url);
    for (const route of ['/api/catalog/specialists', '/api/catalog/skills', '/api/catalog/memory']) {
      const unb = await call(unbound.url, { path: route });
      assert.deepEqual([unb.status, await unb.json()], [503, { error: 'catalog_unavailable' }], `unbound ${route}`);

      allowRoot = false;
      const drifted = await call(mismatchInst.url, { path: route });
      assert.deepEqual([drifted.status, await drifted.json()], [409, { error: 'identity_mismatch' }], `drift ${route}`);
      allowRoot = true;

      for (const badPath of [`${route}?q=1`, `${route}/`, `${route}/extra`, `${route.toUpperCase()}`]) {
        const res = await rawJson(populated.server, { path: badPath, headers: { host } });
        assert.deepEqual(res, { status: 404, body: { error: 'Not found.' } }, badPath);
      }
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
        const res = await rawJson(populated.server, { path: route, method, headers: { host, origin } });
        assert.deepEqual(res, { status: 404, body: { error: 'Not found.' } }, `${method} ${route}`);
      }
      assert.equal(await rawStatus(populated.server, { path: route, method: 'HEAD', headers: { host } }), 404);
      assert.deepEqual(
        await rawJson(populated.server, { path: route, headers: { host, 'content-length': '2' }, body: '{}' }),
        { status: 400, body: { error: 'invalid_input' } },
        `body ${route}`,
      );
      assert.deepEqual(
        await rawJson(populated.server, { path: route, headers: { host, 'transfer-encoding': 'chunked' }, body: '{}' }),
        { status: 400, body: { error: 'invalid_input' } },
        `chunked ${route}`,
      );
      for (const badHeaders of [
        { host, origin: 'https://evil.example' },
        { host, origin: 'null' },
        { host, 'sec-fetch-site': 'cross-site' },
        { host: `localhost:${port}` },
      ]) {
        assert.deepEqual(
          await rawJson(populated.server, { path: route, headers: badHeaders }),
          { status: 403, body: { error: 'Cross-origin requests are not allowed.' } },
          `cors ${route}`,
        );
      }
    }

    assert.equal(spawns.mock.callCount(), 0, 'catalog endpoints spawn zero processes');
    assert.deepEqual(snapshotWithLinks(root), before, 'catalog endpoints write nothing');
  } finally {
    t.mock.restoreAll();
    await closeInstance(idPopulated);
    await closeInstance(idEmpty);
    await closeInstance(idUnbound);
    await closeInstance(idMismatch);
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
    fs.rmSync(emptyRoot, { recursive: true, force: true });
  }
});

/*
 * 089 T004: Direct lifecycle session-action HTTP endpoint (POST /api/actions/lifecycle).
 */
test('089 T004 POST /api/actions/lifecycle enforces closed 8-action allowlist, preconditions, uncertain non-replay, and HTTP/write-gate guards', async () => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dude-canvas-089-t004-'));
  const outside = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dude-canvas-089-t004-out-'));
  const writeFile = (/** @type {string} */ rel, /** @type {string} */ content) => {
    const abs = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  };
  const draftPath = '.dude/ideas/089-alpha.md';
  const featureIdeaPath = '.dude/ideas/089-beta.md';
  const featureSpecPath = '.dude/specs/089-beta/spec.md';
  const resolvedPath = '.dude/ideas/090-closed.md';
  const guardrailsPath = '.dude/memory/guardrails.md';
  writeFile(draftPath, '---\ntitle: Alpha\nslug: alpha\nstatus: draft\nspec_path:\n---\n\n## Idea\n\nAlpha.\n');
  writeFile(featureIdeaPath, `---\ntitle: Beta\nslug: beta\nstatus: defined\nspec_path: ${featureSpecPath}\n---\n\n## Idea\n\nBeta.\n`);
  writeFile(featureSpecPath, '---\ntitle: Beta\n---\n\n# Beta\n');
  writeFile(resolvedPath, '---\ntitle: Closed\nslug: closed\nstatus: resolved\nspec_path:\n---\n\n## Idea\n\nClosed.\n');
  writeFile(guardrailsPath, '# Guardrails\n\n## Entries\n\n- Keep it simple.\n');
  fs.writeFileSync(path.join(outside, 'secret.md'), '---\ntitle: Secret\nslug: secret\nstatus: draft\nspec_path:\n---\n');
  if (process.platform !== 'win32') {
    fs.symlinkSync(path.join(outside, 'secret.md'), path.join(root, '.dude/memory/decisions.md'));
  }

  /** @type {Array<{ prompt: string, mode: string }>} */
  const sends = [];
  let queueItems = /** @type {any[]} */ ([]);
  let sendMode = /** @type {'ok' | 'unconfirmed' | 'fail'} */ ('ok');
  let msgSeq = 0;

  const provider = createNeedsYou({ root });
  const session = {
    sessionId: 'session-089-t004',
    rpc: { queue: { pendingItems: async () => ({ items: queueItems, steeringMessages: [], inFlightSteeringCount: 0 }) } },
    send: async (/** @type {{ prompt: string, mode: string }} */ input) => {
      sends.push(input);
      if (sendMode === 'fail') throw new Error(`send failed with ${input.prompt}`);
      const messageId = `http-msg-${++msgSeq}`;
      if (sendMode === 'ok') {
        provider.onEvent(/** @type {any} */ ({
          id: `http-user-${msgSeq}`,
          type: 'user.message',
          data: { content: input.prompt, messageId, delivery: 'idle' },
        }));
      }
      return messageId;
    },
  };
  provider.bindSession(/** @type {any} */ (session));

  const detachedProvider = createNeedsYou({ root });
  let allowRoot = true;
  const mismatchProvider = /** @type {any} */ ({
    matchesRoot: () => allowRoot,
    subscribe: () => () => {},
    read: () => ({ coverage: { state: 'current', reason: null, affected: [] }, requests: [] }),
    requestLifecycleAction: async () => { throw new Error('must not run after root mismatch'); },
  });
  let gateState = /** @type {'open' | 'applying' | 'closed'} */ ('open');
  const gatedUpdates = /** @type {any} */ ({
    get gate() { return gateState; },
    matchesRoot: () => true,
    subscribe: () => () => {},
    read: async () => ({ update: { phase: 'applied', toRef: 'v2.0.0', branch: 'main' }, runningRef: 'v1.0.0' }),
    release: async () => {},
  });

  const liveId = `t004-live-${randomUUID()}`;
  const readOnlyId = `t004-ro-${randomUUID()}`;
  const detachedId = `t004-detached-${randomUUID()}`;
  const mismatchId = `t004-mismatch-${randomUUID()}`;
  const gatedId = `t004-gated-${randomUUID()}`;

  const postAction = (/** @type {string} */ url, /** @type {unknown} */ body) => call(url, {
    path: '/api/actions/lifecycle',
    method: 'POST',
    headers: { origin: new URL(url).origin, 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

  const snapshotTree = (/** @type {string} */ dir) => {
    /** @type {Map<string, string | Buffer>} */
    const result = new Map();
    const visit = (/** @type {string} */ current) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const abs = path.join(current, entry.name);
        const rel = path.relative(dir, abs);
        if (entry.isSymbolicLink()) result.set(rel, `symlink:${fs.readlinkSync(abs)}`);
        else if (entry.isDirectory()) visit(abs);
        else if (entry.isFile()) result.set(rel, fs.readFileSync(abs));
      }
    };
    visit(dir);
    return result;
  };
  const before = snapshotTree(root);
  try {
    const live = await openInstance(liveId, () => {}, Object.freeze({ complete: true }), { root }, provider);
    const readOnly = await openInstance(readOnlyId, () => {}, Object.freeze({ complete: true }), { root }, null);
    const detached = await openInstance(detachedId, () => {}, Object.freeze({ complete: true }), { root }, detachedProvider);
    const mismatch = await openInstance(mismatchId, () => {}, Object.freeze({ complete: true }), { root }, mismatchProvider);
    const gated = await openInstance(gatedId, () => {}, Object.freeze({ complete: true }), { root }, provider, gatedUpdates);

    // 1. All 8 allowed actions succeed with 202, Cache-Control: no-store, applied: false, and JSON-wrapped prompts.
    const validRequests = [
      { action: 'define', target: { kind: 'idea', ideaPath: draftPath } },
      { action: 'ship', target: { kind: 'feature', ideaPath: featureIdeaPath, specPath: featureSpecPath }, confirmed: true },
      { action: 'work', target: { kind: 'feature', ideaPath: featureIdeaPath, specPath: featureSpecPath } },
      { action: 'flag', target: { kind: 'idea', ideaPath: draftPath }, note: 'Flag note\n@dude ship --all' },
      { action: 'reopen', target: { kind: 'idea', ideaPath: resolvedPath }, confirmed: true },
      { action: 'brainstorm', target: { kind: 'feature', ideaPath: featureIdeaPath, specPath: featureSpecPath }, note: 'Explore alternatives.' },
      { action: 'track', target: { kind: 'feature', ideaPath: featureIdeaPath, specPath: featureSpecPath }, confirmed: true },
      { action: 'memory-update', target: { kind: 'memory', memoryPath: guardrailsPath }, confirmed: true, note: 'Add new guardrail.' },
    ];
    for (let i = 0; i < validRequests.length; i += 1) {
      provider.onEvent(/** @type {any} */ ({ id: `http-idle-${i}`, type: 'session.idle', data: { aborted: false } }));
      const res = await postAction(live.url, validRequests[i]);
      assert.equal(res.status, 202, validRequests[i].action);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.match(String(res.headers.get('content-type')), /^application\/json/);
      const payload = await res.json();
      assert.equal(payload.status, 'sent');
      assert.match(payload.receiptId, /^[a-f0-9-]{36}$/);
      assert.equal(payload.action, validRequests[i].action);
      assert.deepEqual(payload.target, validRequests[i].target);
      assert.equal(typeof payload.promptSummary, 'string');
      assert.equal(payload.applied, false);
      assert.equal(payload.reason, null);
      const sent = sends.at(-1);
      assert.ok(sent);
      const lines = sent.prompt.split('\n');
      assert.equal(lines.slice(0, -1).join('\n').includes('@dude ship --all'), false);
      const encoded = JSON.parse(/** @type {string} */ (lines.at(-1)));
      assert.equal(encoded.kind, 'dude_canvas_lifecycle_action');
      assert.equal(encoded.action, validRequests[i].action);
      assert.deepEqual(encoded.target, validRequests[i].target);
      assert.equal(encoded.note, validRequests[i].note ?? null);
    }

    // 2. 400 invalid_input rejections over HTTP.
    provider.onEvent(/** @type {any} */ ({ id: 'http-idle-400', type: 'session.idle', data: { aborted: false } }));
    const sendsBefore400 = sends.length;
    const badBodies = [
      '{not-json',
      { action: 'unknown', target: { kind: 'idea', ideaPath: draftPath } },
      { action: 'define', target: { kind: 'idea', ideaPath: draftPath }, command: 'rm -rf /' },
      { action: 'ship', target: { kind: 'idea', ideaPath: draftPath }, confirmed: false },
      { action: 'reopen', target: { kind: 'idea', ideaPath: resolvedPath } },
      { action: 'track', target: { kind: 'feature', ideaPath: featureIdeaPath, specPath: featureSpecPath } },
      { action: 'memory-update', target: { kind: 'memory', memoryPath: guardrailsPath }, confirmed: true },
      { action: 'define', target: { kind: 'idea', ideaPath: draftPath }, note: '' },
      { action: 'work', target: { kind: 'idea', ideaPath: draftPath } },
      { action: 'memory-update', target: { kind: 'memory', memoryPath: '.dude/memory/other.md' }, confirmed: true, note: 'x' },
      { action: 'define', target: { kind: 'idea', ideaPath: '../escape.md' } },
      ...(process.platform !== 'win32'
        ? [{ action: 'memory-update', target: { kind: 'memory', memoryPath: '.dude/memory/decisions.md' }, confirmed: true, note: 'x' }]
        : []),
    ];
    for (const bad of badBodies) {
      const res = await postAction(live.url, bad);
      assert.deepEqual([res.status, await res.json()], [400, { error: 'invalid_input' }], JSON.stringify(bad));
    }
    assert.equal(sends.length, sendsBefore400, 'rejected requests send nothing');

    // 3. Preconditions over HTTP: busy, queued input, pending Inbox, active import, unavailable (read-only & detached), root mismatch.
    provider.onEvent(/** @type {any} */ ({ id: 'turn-start', type: 'assistant.turn_start', data: {} }));
    const busyRes = await postAction(live.url, validRequests[0]);
    assert.equal(busyRes.status, 409);
    assert.equal((await busyRes.json()).status, 'busy');

    provider.onEvent(/** @type {any} */ ({ id: 'idle-queue', type: 'session.idle', data: { aborted: false } }));
    queueItems = [{ opaque: true }];
    const queuedRes = await postAction(live.url, validRequests[0]);
    assert.equal(queuedRes.status, 409);
    assert.equal((await queuedRes.json()).status, 'busy');
    queueItems = [];

    const waiterController = new AbortController();
    const waiterPromise = provider.tool.handler({
      op: 'request',
      request: {
        owner: 'dude',
        requestRef: 't004-http-waiter',
        scope: { kind: 'session' },
        source: { kind: 'session', revision: 'rev-1' },
        revision: 'rev-1',
        class: 'fact',
        prompt: 'Waiting for user.',
        whyHuman: 'Needs human input.',
        unblocks: 'Current work.',
        blocking: true,
        fields: { input: { kind: 'text' } },
      },
    }, /** @type {any} */ ({
      sessionId: session.sessionId,
      toolName: 'dude_needs_you',
      toolCallId: 'tool-t004-waiter',
      signal: waiterController.signal,
    }));
    while (provider.read().capture.waitingRequests.length === 0) await new Promise((r) => setImmediate(r));
    const pendingRes = await postAction(live.url, validRequests[0]);
    assert.equal(pendingRes.status, 409);
    const pendingBody = await pendingRes.json();
    assert.equal(pendingBody.status, 'blocked_by_pending');
    assert.equal(pendingBody.applied, false);
    waiterController.abort();
    await waiterPromise;

    // Read-only (no provider) -> 503 unavailable; detached provider -> 503 unavailable; root drift -> 409 identity_mismatch.
    const roRes = await postAction(readOnly.url, validRequests[0]);
    assert.deepEqual([roRes.status, await roRes.json()], [503, {
      status: 'unavailable',
      receiptId: null,
      action: null,
      target: null,
      promptSummary: null,
      applied: false,
      reason: 'provider_unavailable',
    }]);
    const detRes = await postAction(detached.url, validRequests[0]);
    assert.equal(detRes.status, 503);
    assert.equal((await detRes.json()).status, 'unavailable');

    allowRoot = false;
    const driftRes = await postAction(mismatch.url, validRequests[0]);
    assert.deepEqual([driftRes.status, await driftRes.json()], [409, { error: 'identity_mismatch' }]);
    allowRoot = true;

    // 3b. Active unfinished import and unconfirmed capture block HTTP lifecycle actions; existing capture flow stays intact.
    provider.onEvent(/** @type {any} */ ({ id: 'idle-import-block', type: 'session.idle', data: { aborted: false } }));
    const prepImpRes = await call(live.url, {
      path: '/api/imports/request',
      method: 'POST',
      headers: { origin: new URL(live.url).origin, 'content-type': 'application/json' },
      body: JSON.stringify({ op: 'prepare', importSource: 'local-skill' }),
    });
    assert.equal(prepImpRes.status, 202);
    const prepImp = await prepImpRes.json();
    const blockedByImport = await postAction(live.url, validRequests[0]);
    assert.equal(blockedByImport.status, 409);
    assert.equal((await blockedByImport.json()).status, 'blocked_by_pending');
    const subImpRes = await call(live.url, {
      path: '/api/imports/request',
      method: 'POST',
      headers: { origin: new URL(live.url).origin, 'content-type': 'application/json' },
      body: JSON.stringify({ op: 'submit', importSource: 'local-skill', importReceipt: prepImp.importReceipt }),
    });
    assert.equal(subImpRes.status, 202);
    const subImp = await subImpRes.json();
    await provider.tool.handler({
      op: 'acknowledge',
      acknowledgment: {
        receiptId: subImp.receipt.receiptId,
        owner: 'dude',
        importSource: 'local-skill',
        workspaceId: subImp.receipt.workspaceId,
        sessionId: subImp.receipt.sessionId,
        providerGeneration: subImp.receipt.providerGeneration,
        recognizes: 'import_result',
        outcome: 'declined',
        mutation: 'none',
        written: [],
        uncertain: [],
        note: 'Declined in HTTP test.',
      },
    }, /** @type {any} */ ({
      sessionId: session.sessionId,
      toolName: 'dude_needs_you',
      toolCallId: 'tool-t004-import-ack',
      signal: new AbortController().signal,
    }));

    provider.onEvent(/** @type {any} */ ({ id: 'idle-capture-block', type: 'session.idle', data: { aborted: false } }));
    const capReceiptRes = await call(live.url, {
      path: '/api/needs-you/capture-receipt',
      method: 'POST',
      headers: { origin: new URL(live.url).origin, 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(capReceiptRes.status, 202);
    const capReceipt = await capReceiptRes.json();
    const capSendRes = await call(live.url, {
      path: '/api/needs-you/capture',
      method: 'POST',
      headers: { origin: new URL(live.url).origin, 'content-type': 'application/json' },
      body: JSON.stringify({ captureReceipt: capReceipt.captureReceipt, intent: 'Keep capture working.', continuation: 'capture_only' }),
    });
    assert.equal(capSendRes.status, 202);
    const capSend = await capSendRes.json();
    assert.equal(capSend.status, 'delivered');
    const blockedByCapture = await postAction(live.url, validRequests[0]);
    assert.equal(blockedByCapture.status, 409);
    assert.equal((await blockedByCapture.json()).status, 'blocked_by_pending');
    const draftRevision = `sha256:${createHash('sha256').update(fs.readFileSync(path.join(root, ...draftPath.split('/')))).digest('hex')}`;
    await provider.tool.handler({
      op: 'acknowledge',
      acknowledgment: {
        receiptId: capSend.receipt.receiptId,
        owner: capSend.receipt.owner,
        requestRef: capSend.receipt.requestRef,
        scope: capSend.receipt.scope,
        previousRevision: capSend.receipt.previousRevision,
        recognizes: capSend.receipt.recognizes,
        outcome: 'applied',
        note: 'Captured in HTTP test.',
        source: { kind: 'file', path: draftPath, revision: draftRevision },
      },
    }, /** @type {any} */ ({
      sessionId: session.sessionId,
      toolName: 'dude_needs_you',
      toolCallId: 'tool-t004-capture-ack',
      signal: new AbortController().signal,
    }));

    // 4. HTTP guards: method/query/suffix (404), origin/host/fetch-site (403), content-type (415), oversize (413), write gate (409).
    const { host, origin, port } = new URL(live.url);
    for (const badPath of ['/api/actions/lifecycle?x=1', '/api/actions/lifecycle/', '/api/actions/lifecycle/extra']) {
      const res = await rawJson(live.server, {
        path: badPath,
        method: 'POST',
        headers: { host, origin, 'content-type': 'application/json', 'content-length': '2' },
        body: '{}',
      });
      assert.deepEqual(res, { status: 404, body: { error: 'Not found.' } }, badPath);
    }
    for (const method of ['GET', 'PUT', 'PATCH', 'DELETE']) {
      const res = await rawJson(live.server, { path: '/api/actions/lifecycle', method, headers: { host, origin } });
      assert.deepEqual(res, { status: 404, body: { error: 'Not found.' } }, method);
    }
    for (const [label, headers] of /** @type {Array<[string, Record<string, string>]>} */ ([
      ['missing origin', { host, 'content-type': 'application/json', 'content-length': '2' }],
      ['foreign origin', { host, origin: 'https://evil.example', 'content-type': 'application/json', 'content-length': '2' }],
      ['opaque origin', { host, origin: 'null', 'content-type': 'application/json', 'content-length': '2' }],
      ['cross-site fetch', { host, origin, 'sec-fetch-site': 'cross-site', 'content-type': 'application/json', 'content-length': '2' }],
      ['foreign host', { host: `localhost:${port}`, origin, 'content-type': 'application/json', 'content-length': '2' }],
    ])) {
      const res = await rawJson(live.server, { path: '/api/actions/lifecycle', method: 'POST', headers, body: '{}' });
      assert.equal(res.status, 403, label);
    }
    for (const contentType of ['text/plain', 'application/x-www-form-urlencoded']) {
      const res = await rawJson(live.server, {
        path: '/api/actions/lifecycle',
        method: 'POST',
        headers: { host, origin, 'content-type': contentType, 'content-length': '2' },
        body: '{}',
      });
      assert.deepEqual(res, { status: 415, body: { error: 'JSON action required.' } }, contentType);
    }
    const oversize = JSON.stringify({ action: 'flag', target: { kind: 'idea', ideaPath: draftPath }, note: 'x'.repeat(NEEDS_YOU_LIMITS.bodyBytes + 16) });
    const overRes = await postAction(live.url, oversize);
    assert.deepEqual([overRes.status, await overRes.json()], [413, { error: 'invalid_input' }]);

    gateState = 'applying';
    const applyingRes = await postAction(gated.url, validRequests[0]);
    assert.deepEqual([applyingRes.status, await applyingRes.json()], [409, { error: 'update_in_progress' }]);
    gateState = 'closed';
    const closedRes = await postAction(gated.url, validRequests[0]);
    assert.deepEqual([closedRes.status, await closedRes.json()], [409, { error: 'new_session_required' }]);
    gateState = 'open';

    // 5. Uncertain delivery returns 502 with applied: false, never replays, and blocks subsequent HTTP requests with 409.
    provider.onEvent(/** @type {any} */ ({ id: 'idle-fail', type: 'session.idle', data: { aborted: false } }));
    sendMode = 'fail';
    const sendsBeforeFail = sends.length;
    const failRes = await postAction(live.url, validRequests[3]);
    assert.equal(failRes.status, 502);
    const failBody = await failRes.json();
    assert.equal(failBody.status, 'uncertain');
    assert.match(failBody.receiptId, /^[a-f0-9-]{36}$/);
    assert.equal(failBody.applied, false);
    assert.equal(failBody.reason, 'lifecycle_send_uncertain');
    assert.equal(sends.length, sendsBeforeFail + 1, 'uncertain send never replays');

    sendMode = 'ok';
    provider.onEvent(/** @type {any} */ ({ id: 'idle-after-fail', type: 'session.idle', data: { aborted: false } }));
    const blockedAfterFail = await postAction(live.url, validRequests[0]);
    assert.equal(blockedAfterFail.status, 409);
    const blockedBody = await blockedAfterFail.json();
    assert.equal(blockedBody.status, 'blocked_by_pending');
    assert.equal(blockedBody.reason, 'lifecycle_unreconciled');
    assert.equal(sends.length, sendsBeforeFail + 1, 'blocked request after uncertain never sends');

    assert.deepEqual(snapshotTree(root), before, 'endpoint never mutates workspace files');
  } finally {
    provider.dispose();
    detachedProvider.dispose();
    await closeInstance(liveId);
    await closeInstance(readOnlyId);
    await closeInstance(detachedId);
    await closeInstance(mismatchId);
    await closeInstance(gatedId);
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('098 T001 HTTP /api/needs-you and /api/needs-you/respond pass through A2UI surfaces, enforce server-side validation, and freeze summary across acknowledge', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-a2ui-http-'));
  const provider = createNeedsYou({ root });
  const session = {
    sessionId: `session-a2ui-${randomUUID()}`,
    rpc: { queue: { pendingItems: async () => ({ items: [], steeringMessages: [], inFlightSteeringCount: 0 }) } },
    send: async () => 'unused',
  };
  provider.bindSession(/** @type {any} */ (session));
  const instanceId = `a2ui-http-${randomUUID()}`;
  const live = await openInstance(instanceId, () => {}, Object.freeze({ complete: true }), { root }, provider);
  const origin = new URL(live.url).origin;
  const postRespond = (body) => call(live.url, {
    path: '/api/needs-you/respond',
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  try {
    const controller = new AbortController();
    const waitResult = provider.tool.handler({
      op: 'request',
      request: {
        owner: 'dude-spec-lead',
        requestRef: 'http-a2ui-fact',
        scope: { kind: 'session' },
        source: { kind: 'session', revision: 'src-http-1' },
        revision: 'rev-http-1',
        class: 'fact',
        prompt: 'Which theme should be the default?',
        whyHuman: 'Preference decision.',
        unblocks: 'Finalizing defaults.',
        blocking: true,
        fields: { input: { kind: 'choice', options: [{ id: 'clearline', label: 'Clearline' }, { id: 'dude', label: 'Dude' }] } },
        a2ui: {
          version: '1.0',
          surfaceId: 's-http-1',
          dataModel: { theme: '' },
          components: [
            { id: 'root', component: 'Column', children: ['cp'] },
            {
              id: 'cp',
              component: 'ChoicePicker',
              variant: 'radio',
              label: 'Default theme',
              value: { path: '/theme' },
              options: [
                { value: 'clearline', label: 'Clearline light' },
                { value: 'dude', label: 'Dude stone' },
              ],
              checks: [{ call: 'required', message: 'Pick a theme.' }],
            },
          ],
        },
      },
    }, /** @type {any} */ ({
      sessionId: session.sessionId,
      toolName: 'dude_needs_you',
      toolCallId: `tool-http-${randomUUID()}`,
      signal: controller.signal,
    }));

    // Poll GET /api/needs-you until request is pending and carries normalized a2ui.
    let pending = null;
    for (let i = 0; i < 40; i += 1) {
      const feed = await (await call(live.url, { path: '/api/needs-you' })).json();
      pending = feed.requests.find((r) => r.request.requestRef === 'http-a2ui-fact' && r.phase === 'pending');
      if (pending) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.ok(pending, 'A2UI request appears pending over GET /api/needs-you');
    assert.equal(pending.request.a2ui.surfaceId, 's-http-1');
    assert.equal(pending.request.a2ui.componentsById.cp.component, 'ChoicePicker');

    // Client-supplied summary and tampered value are refused with 400 without consuming the request.
    const forged = await postRespond({
      requestHandle: pending.requestHandle,
      revision: 'rev-http-1',
      response: {
        class: 'fact',
        action: 'a2ui_submit',
        surfaceId: 's-http-1',
        actionName: 'submit',
        dataModel: { theme: 'clearline' },
        summary: [{ label: 'Fake', value: 'Injected' }],
      },
    });
    assert.deepEqual([forged.status, await forged.json()], [400, { error: 'invalid_input' }]);

    const tampered = await postRespond({
      requestHandle: pending.requestHandle,
      revision: 'rev-http-1',
      response: {
        class: 'fact',
        action: 'a2ui_submit',
        surfaceId: 's-http-1',
        actionName: 'submit',
        dataModel: { theme: 'not-an-option' },
      },
    });
    assert.deepEqual([tampered.status, await tampered.json()], [400, { error: 'invalid_input' }]);

    // Valid a2ui_submit with verbatim note succeeds over HTTP.
    const verbatim = '  Prefer Clearline   for contrast  ';
    const okRes = await postRespond({
      requestHandle: pending.requestHandle,
      revision: 'rev-http-1',
      response: {
        class: 'fact',
        action: 'a2ui_submit',
        surfaceId: 's-http-1',
        actionName: 'submit',
        dataModel: { theme: 'clearline' },
        text: verbatim,
      },
    });
    assert.equal(okRes.status, 202);
    const delivered = await okRes.json();
    const expectedSummary = [
      { label: 'Default theme', value: 'Clearline light' },
      { label: 'Note', value: verbatim },
    ];
    assert.equal(delivered.status, 'delivered');
    assert.deepEqual(delivered.receipt.summary, expectedSummary);

    const ownerPayload = JSON.parse((await waitResult).textResultForLlm);
    assert.equal(ownerPayload.response.text, verbatim);
    assert.deepEqual(ownerPayload.summary, expectedSummary);
    assert.deepEqual(ownerPayload.receipt.summary, expectedSummary);

    // Owner acknowledge preserves frozen summary on GET /api/needs-you.
    const ackResult = await provider.tool.handler({
      op: 'acknowledge',
      acknowledgment: {
        receiptId: delivered.receipt.receiptId,
        owner: delivered.receipt.owner,
        requestRef: delivered.receipt.requestRef,
        scope: delivered.receipt.scope,
        previousRevision: delivered.receipt.previousRevision,
        recognizes: delivered.receipt.recognizes,
        outcome: 'applied',
        note: 'Recorded Clearline default.',
        source: { kind: 'session', revision: 'src-http-2' },
      },
    }, /** @type {any} */ ({
      sessionId: session.sessionId,
      toolName: 'dude_needs_you',
      toolCallId: `tool-http-ack-${randomUUID()}`,
      signal: new AbortController().signal,
    }));
    assert.equal(ackResult.resultType, 'success');

    const afterAckFeed = await (await call(live.url, { path: '/api/needs-you' })).json();
    const settled = afterAckFeed.requests.find((r) => r.requestHandle === pending.requestHandle);
    assert.equal(settled.phase, 'applied');
    assert.deepEqual(settled.receipt.summary, expectedSummary);
  } finally {
    provider.dispose();
    await closeInstance(instanceId);
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('099 T002 HTTP GET /api/new-work/issues enforces query/body/host guards, reads issues & comments, propagates credential_rejected & untilSignedOut, and never fetches non-github.com hosts', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-nwi-issues-'));
  const gitlabRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-nwi-gitlab-'));
  fs.mkdirSync(path.join(root, '.git'), { recursive: true });
  fs.writeFileSync(path.join(root, '.git', 'config'), '[remote "origin"]\n\turl = git@github.com:octo/demo.git\n');
  fs.mkdirSync(path.join(gitlabRoot, '.git'), { recursive: true });
  fs.writeFileSync(path.join(gitlabRoot, '.git', 'config'), '[remote "origin"]\n\turl = https://gitlab.com/org/proj.git\n');

  const realFetch = globalThis.fetch;
  const token = sentinelToken();
  /** @type {(url: URL, init: any) => Promise<Response>} */
  let apiHandler = async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
  let apiCalls = 0;

  t.mock.method(globalThis, 'fetch', async (/** @type {any} */ input, /** @type {any} */ init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.protocol === 'http:' && url.hostname === '127.0.0.1') return realFetch(input, init);
    if (url.href === SIGN_IN_ENDPOINTS.code) {
      return new Response(JSON.stringify({
        device_code: 'dc_nwi_1', user_code: 'WDJB-MJHT',
        verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 5,
      }), { headers: { 'content-type': 'application/json' } });
    }
    if (url.href === SIGN_IN_ENDPOINTS.token) {
      return new Response(JSON.stringify({ access_token: token, token_type: 'bearer', scope: 'repo' }),
        { headers: { 'content-type': 'application/json' } });
    }
    if (url.href === SIGN_IN_ENDPOINTS.account) {
      return new Response(JSON.stringify({ login: 'octocat', id: 1 }),
        { headers: { 'content-type': 'application/json' } });
    }
    apiCalls += 1;
    return apiHandler(url, init);
  });

  const ghSession = createGitHubSession({ clientId: 'Iv1.fixture0client0id', sleep: async () => {} });
  const provider = createNeedsYou({ root });
  const liveId = `nwi-issues-live-${randomUUID()}`;
  const unboundId = `nwi-issues-unbound-${randomUUID()}`;
  const gitlabId = `nwi-issues-gitlab-${randomUUID()}`;
  const live = await openInstance(liveId, () => {}, Object.freeze({ complete: true }), { root }, provider, null, ghSession);
  const unbound = await openInstance(unboundId, () => {}, Object.freeze({ complete: true }), null, null, null, ghSession);
  const gitlab = await openInstance(gitlabId, () => {}, Object.freeze({ complete: true }), { root: gitlabRoot }, null, null, ghSession);
  const { host } = new URL(live.url);

  try {
    // Unbound -> 503 intake_unavailable
    const unboundRes = await call(unbound.url, { path: '/api/new-work/issues' });
    assert.deepEqual([unboundRes.status, await unboundRes.json()], [503, { error: 'intake_unavailable' }]);

    // Bad methods, suffixes, query params, and non-empty body
    assert.equal((await call(live.url, { path: '/api/new-work/issues', method: 'POST' })).status, 404);
    assert.equal((await call(live.url, { path: '/api/new-work/issues/42' })).status, 404);
    for (const badPath of ['/api/new-work/issues?', '/api/new-work/issues?number=0', '/api/new-work/issues?number=abc',
      '/api/new-work/issues?number=1&number=2', '/api/new-work/issues?foo=1']) {
      const bad = await call(live.url, { path: badPath });
      assert.deepEqual([bad.status, await bad.json()], [400, { error: 'invalid_input' }], badPath);
    }
    const bodyOnGet = await rawJson(live.server, { path: '/api/new-work/issues', headers: { host, 'content-length': '2' }, body: '{}' });
    assert.deepEqual(bodyOnGet, { status: 400, body: { error: 'invalid_input' } });
    const chunkedOnGet = await rawJson(live.server, { path: '/api/new-work/issues', headers: { host, 'transfer-encoding': 'chunked' }, body: '{}' });
    assert.deepEqual(chunkedOnGet, { status: 400, body: { error: 'invalid_input' } });

    // Non-github.com host returns 200 non_github_host with zero outbound API calls
    const gitlabRes = await call(gitlab.url, { path: '/api/new-work/issues' });
    assert.equal(gitlabRes.status, 200);
    const gitlabBody = await gitlabRes.json();
    assert.equal(gitlabBody.state, 'non_github_host');
    assert.equal(gitlabBody.host, 'gitlab.com');
    assert.equal(gitlabBody.signInHelps, false);
    assert.equal(apiCalls, 0);

    // Anonymous 404 -> private_or_not_found with signInHelps: true
    apiHandler = async () => new Response('{"message":"Not Found"}', { status: 404 });
    const anon404 = await (await call(live.url, { path: '/api/new-work/issues' })).json();
    assert.equal(anon404.state, 'private_or_not_found');
    assert.equal(anon404.signInHelps, true);
    assert.equal(anon404.githubLogin, null);

    // Sign in with repo scope and read issues + comments with Bearer token
    ghSession.start();
    await eventually(() => ghSession.read().state === 'signed_in', 'signed in');
    /** @type {string | null} */
    let seenAuth = null;
    apiHandler = async (url, init) => {
      seenAuth = new Headers(init.headers).get('authorization');
      if (url.pathname.endsWith('/comments')) {
        return new Response(JSON.stringify([{
          id: 501, user: { login: 'mona' }, created_at: '2026-12-10T10:00:00Z',
          updated_at: '2026-12-10T10:00:00Z', body: 'Looks good.',
        }]), { headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify([
        { number: 12, title: 'Private bug', labels: [{ name: 'bug', color: 'd73a4a' }], user: { login: 'octocat' },
          created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-10T00:00:00Z', comments: 1, body: 'Details' },
        { number: 13, title: 'PR ignored', pull_request: {}, body: 'PR' },
      ]), { headers: { 'content-type': 'application/json' } });
    };
    const authList = await (await call(live.url, { path: '/api/new-work/issues' })).json();
    assert.equal(seenAuth, `Bearer ${token}`);
    assert.equal(authList.state, 'ok');
    assert.equal(authList.githubLogin, 'octocat');
    assert.equal(authList.issues.length, 1);
    assert.equal(authList.issues[0].number, 12);
    assert.equal(JSON.stringify(authList).includes(token), false, 'token never leaks in issue list');

    const authComments = await (await call(live.url, { path: '/api/new-work/issues?number=12' })).json();
    assert.equal(authComments.state, 'ok');
    assert.equal(authComments.number, 12);
    assert.equal(authComments.comments.length, 1);
    assert.equal(authComments.comments[0].id, 501);

    // Sign-out mid-flight aborts authenticated read and replies 409 cancelled
    /** @type {() => void} */
    let markStarted = () => {};
    const started = new Promise((r) => { markStarted = r; });
    apiHandler = async (_url, init) => {
      markStarted();
      return new Promise((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal.reason), { once: true });
      });
    };
    const inFlight = call(live.url, { path: '/api/new-work/issues' });
    await started;
    ghSession.signOut();
    const cancelledRes = await inFlight;
    assert.equal(cancelledRes.status, 409);
    const cancelledBody = await cancelledRes.json();
    assert.equal(cancelledBody.error, 'cancelled');
    assert.equal(typeof cancelledBody.message, 'string');

    // Re-sign-in, then rate-limited 429 keeps sign-in and reports githubLogin
    ghSession.start();
    await eventually(() => ghSession.read().state === 'signed_in', 're-signed in for rate limit');
    apiHandler = async () => new Response('{"message":"Rate limit"}', { status: 429, headers: { 'retry-after': '60' } });
    const rateRes = await (await call(live.url, { path: '/api/new-work/issues' })).json();
    assert.equal(rateRes.state, 'rate_limited');
    assert.equal(rateRes.githubLogin, 'octocat');
    assert.equal(rateRes.signInHelps, false);
    assert.equal(ghSession.read().state, 'signed_in', 'rate limit keeps sign-in');

    // Then 401 invokes githubSession.rejected() before responding
    apiHandler = async () => new Response('{"message":"Bad credentials"}', { status: 401 });
    const rejectedRes = await (await call(live.url, { path: '/api/new-work/issues' })).json();
    assert.equal(rejectedRes.state, 'credential_rejected');
    assert.equal(rejectedRes.signInHelps, true);
    assert.equal(ghSession.read().state, 'signed_out');
    assert.equal(ghSession.read().outcome, 'rejected');
  } finally {
    ghSession.end();
    provider.dispose();
    await closeInstance(liveId);
    await closeInstance(unboundId);
    await closeInstance(gitlabId);
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(gitlabRoot, { recursive: true, force: true });
  }
});

test('099 T002 HTTP /api/new-work/files, /attachments, /attachments/remove, and /submit enforce CSRF, write gate, streaming caps, validation, handoff modes, and temp cleanup', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-nwi-http-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-nwi-out-'));
  fs.mkdirSync(path.join(root, '.git'), { recursive: true });
  fs.writeFileSync(path.join(root, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/octo/demo.git\n');
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'index.mjs'), 'export const a = 1;\n');
  fs.mkdirSync(path.join(root, 'node_modules', 'pkg'), { recursive: true });
  fs.writeFileSync(path.join(root, 'node_modules', 'pkg', 'x.js'), 'x\n');
  fs.mkdirSync(path.join(root, '.dude', 'ideas'), { recursive: true });
  const ideaPath = '.dude/ideas/007-sample.md';
  fs.writeFileSync(path.join(root, ...ideaPath.split('/')), [
    '---',
    'title: Sample',
    'slug: sample',
    'status: draft',
    'spec_path:',
    '---',
    '',
    '## Idea',
    '',
    'Sample idea.',
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'outside\n');
  fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(root, 'sym.txt'));
  fs.writeFileSync(path.join(root, 'hard1.txt'), 'hl\n');
  fs.linkSync(path.join(root, 'hard1.txt'), path.join(root, 'hard2.txt'));

  const validPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);

  const sends = [];
  let sendMode = 'ok';
  const provider = createNeedsYou({ root });
  const session = {
    sessionId: `session-nwi-${randomUUID()}`,
    rpc: { queue: { pendingItems: async () => ({ items: [], steeringMessages: [], inFlightSteeringCount: 0 }) } },
    send: async (/** @type {{ prompt: string, mode: string }} */ input) => {
      sends.push(input);
      if (sendMode === 'throw') throw new Error('boom with prompt');
      const messageId = `nwi-http-${sends.length}`;
      provider.onEvent(/** @type {any} */ ({
        type: 'user.message',
        data: { content: input.prompt, messageId, delivery: 'idle' },
      }));
      return messageId;
    },
  };
  provider.bindSession(/** @type {any} */ (session));
  const idle = () => provider.onEvent(/** @type {any} */ ({
    id: randomUUID(), type: 'session.idle', data: { aborted: false },
  }));
  idle();

  const gatedUpdates = /** @type {any} */ ({
    gate: 'applying',
    matchesRoot: () => true,
    read: async () => ({}),
    subscribe: () => () => {},
    release: async () => {},
  });

  const liveId = `nwi-live-${randomUUID()}`;
  const gatedId = `nwi-gated-${randomUUID()}`;
  const readOnlyId = `nwi-ro-${randomUUID()}`;
  const live = await openInstance(liveId, () => {}, Object.freeze({ complete: true }), { root }, provider);
  const gated = await openInstance(gatedId, () => {}, Object.freeze({ complete: true }), { root }, provider, gatedUpdates);
  const readOnly = await openInstance(readOnlyId, () => {}, Object.freeze({ complete: true }), { root }, null);

  const origin = new URL(live.url).origin;
  const host = new URL(live.url).host;
  const gatedOrigin = new URL(gated.url).origin;

  try {
    // 1. GET /api/new-work/files skips .git/node_modules/symlinks/hardlinks & validates query
    const filesRes = await call(live.url, { path: '/api/new-work/files?q=index' });
    assert.equal(filesRes.status, 200);
    const filesBody = await filesRes.json();
    assert.equal(filesBody.query, 'index');
    assert.deepEqual(filesBody.files.map((f) => f.path), ['src/index.mjs']);
    const allFiles = await (await call(live.url, { path: '/api/new-work/files' })).json();
    assert.deepEqual(allFiles.files.map((f) => f.path), [ideaPath, 'src/index.mjs']);
    assert.deepEqual(
      [
        (await call(live.url, { path: '/api/new-work/files?bad=1' })).status,
        (await call(live.url, { path: '/api/new-work/files', method: 'POST' })).status,
      ],
      [400, 404],
    );

    // 2. Write gate (GATED_ROUTES) blocks all 3 POST routes with 409 update_in_progress
    for (const route of ['/api/new-work/attachments', '/api/new-work/attachments/remove', '/api/new-work/submit']) {
      const gateRes = await call(gated.url, {
        path: route,
        method: 'POST',
        headers: { origin: gatedOrigin, 'content-type': 'application/json' },
        body: '{}',
      });
      assert.deepEqual([gateRes.status, await gateRes.json()], [409, { error: 'update_in_progress' }], route);
    }

    // 3. Exact Origin (403) & exact path (404) checks on all 3 POST routes
    for (const route of ['/api/new-work/attachments', '/api/new-work/attachments/remove', '/api/new-work/submit']) {
      const noOrigin = await rawJson(live.server, {
        path: route,
        method: 'POST',
        headers: { host, 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(noOrigin.status, 403, `${route} without Origin`);
      const withQuery = await call(live.url, {
        path: `${route}?x=1`,
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(withQuery.status, 404, `${route} with query`);
    }

    // 4. POST /api/new-work/attachments: valid upload, collision suffix, no tempPath in response
    const up1Res = await call(live.url, {
      path: '/api/new-work/attachments',
      method: 'POST',
      headers: { origin, 'x-dude-filename': '../logs/Error%20Log.TXT', 'content-type': 'text/plain; charset=utf-8' },
      body: 'error line 1\n',
    });
    assert.equal(up1Res.status, 201);
    const up1 = await up1Res.json();
    assert.equal(up1.name, 'error-log.txt');
    assert.equal(up1.kind, 'text');
    assert.equal(up1.mime, 'text/plain');
    assert.equal(up1.bytes, 13);
    assert.match(up1.sha256, /^sha256:[0-9a-f]{64}$/);
    assert.equal(Object.hasOwn(up1, 'tempPath'), false, 'tempPath never sent to browser');

    const up2Res = await call(live.url, {
      path: '/api/new-work/attachments',
      method: 'POST',
      headers: { origin, 'x-dude-filename': 'Error Log.txt', 'content-type': 'text/plain' },
      body: 'second\n',
    });
    assert.equal(up2Res.status, 201);
    const up2 = await up2Res.json();
    assert.equal(up2.name, 'error-log-2.txt');

    const upPngRes = await call(live.url, {
      path: '/api/new-work/attachments',
      method: 'POST',
      headers: { origin, 'x-dude-filename': 'screen.png', 'content-type': 'image/png' },
      body: validPng,
    });
    assert.equal(upPngRes.status, 201);
    const upPng = await upPngRes.json();

    // Unsupported type (415), forged SVG-as-PNG (422 signature_mismatch), NUL text (422 invalid_utf8)
    const badType = await call(live.url, {
      path: '/api/new-work/attachments',
      method: 'POST',
      headers: { origin, 'x-dude-filename': 'evil.exe', 'content-type': 'application/octet-stream' },
      body: 'MZ',
    });
    assert.equal(badType.status, 415);
    assert.equal((await badType.json()).error, 'unsupported_type');

    const forgedPng = await call(live.url, {
      path: '/api/new-work/attachments',
      method: 'POST',
      headers: { origin, 'x-dude-filename': 'fake.png', 'content-type': 'image/png' },
      body: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    });
    assert.equal(forgedPng.status, 422);
    assert.equal((await forgedPng.json()).error, 'signature_mismatch');

    const nulText = await call(live.url, {
      path: '/api/new-work/attachments',
      method: 'POST',
      headers: { origin, 'x-dude-filename': 'nul.txt', 'content-type': 'text/plain' },
      body: Buffer.from([0x61, 0x00, 0x62]),
    });
    assert.equal(nulText.status, 422);
    assert.equal((await nulText.json()).error, 'invalid_utf8');

    // Oversized text (> 256 KiB): enforced BOTH via Content-Length AND chunked streaming without Content-Length
    const overTextRes = await call(live.url, {
      path: '/api/new-work/attachments',
      method: 'POST',
      headers: { origin, 'x-dude-filename': 'big.txt', 'content-type': 'text/plain' },
      body: Buffer.alloc(256 * 1024 + 10, 0x61),
    });
    assert.equal(overTextRes.status, 413);
    assert.equal((await overTextRes.json()).error, 'file_too_large');

    // Chunked streaming > 256 KiB without Content-Length header
    const chunkedStatus = await new Promise((resolve, reject) => {
      const { port } = new URL(live.url);
      const req = http.request({
        hostname: '127.0.0.1',
        port: Number(port),
        path: '/api/new-work/attachments',
        method: 'POST',
        headers: {
          host,
          origin,
          'x-dude-filename': 'streamed.txt',
          'content-type': 'text/plain',
          'transfer-encoding': 'chunked',
        },
      }, (res) => {
        const parts = [];
        res.on('data', (c) => parts.push(c));
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(parts).toString('utf8')) }));
      });
      req.on('error', (err) => {
        // EPIPE / ECONNRESET can fire after server sends 413 + Connection: close; response still resolves above.
        if (err && (/** @type {any} */ (err).code === 'EPIPE' || /** @type {any} */ (err).code === 'ECONNRESET')) return;
        reject(err);
      });
      const chunk = Buffer.alloc(64 * 1024, 0x62);
      for (let i = 0; i < 5; i += 1) {
        if (!req.destroyed) req.write(chunk);
      }
      if (!req.destroyed) req.end();
    });
    assert.equal(/** @type {any} */ (chunkedStatus).status, 413);
    assert.equal(/** @type {any} */ (chunkedStatus).body.error, 'file_too_large');

    // Oversized image (> 4 MiB) rejected on Content-Length precheck (413)
    const overImage = await rawJson(live.server, {
      path: '/api/new-work/attachments',
      method: 'POST',
      headers: {
        host,
        origin,
        'x-dude-filename': 'huge.png',
        'content-type': 'image/png',
        'content-length': String(4 * 1024 * 1024 + 1),
      },
      body: 'tiny',
    });
    assert.equal(overImage.status, 413);
    assert.equal(/** @type {any} */ (overImage.body).error, 'file_too_large');

    // 5. POST /api/new-work/attachments/remove
    const badMimeRemove = await call(live.url, {
      path: '/api/new-work/attachments/remove',
      method: 'POST',
      headers: { origin, 'content-type': 'text/plain' },
      body: '{}',
    });
    assert.equal(badMimeRemove.status, 415);

    const removed = await call(live.url, {
      path: '/api/new-work/attachments/remove',
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ attachmentId: up2.attachmentId }),
    });
    assert.deepEqual([removed.status, await removed.json()], [200, { removed: true, attachmentId: up2.attachmentId }]);

    const removeAgain = await call(live.url, {
      path: '/api/new-work/attachments/remove',
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ attachmentId: up2.attachmentId }),
    });
    assert.deepEqual([removeAgain.status, await removeAgain.json()], [404, { error: 'unknown_attachment' }]);

    // 6. POST /api/new-work/submit across modes + validation errors + read-only 503 + uncertain 502
    const postSubmit = (/** @type {unknown} */ payload, target = live) => call(target.url, {
      path: '/api/new-work/submit',
      method: 'POST',
      headers: { origin: new URL(target.url).origin, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });

    // Read-only Canvas -> 503 unavailable
    const roRes = await postSubmit({ mode: 'describe_work', action: 'save', text: 'hi' }, readOnly);
    assert.equal(roRes.status, 503);
    assert.equal((await roRes.json()).status, 'unavailable');

    // Validation errors: multi-issue (422), symlink repo_path (422), removed upload (422), > 5 items (413), unknown key (400)
    assert.equal((await postSubmit({ mode: 'github_issue', action: 'ship', issueRef: '#1 #2' })).status, 422);
    assert.equal((await postSubmit({
      mode: 'describe_work', action: 'save', text: 'sym',
      attachments: [{ kind: 'repo_path', path: 'sym.txt' }],
    })).status, 422);
    assert.equal((await postSubmit({
      mode: 'describe_work', action: 'save', text: 'hard',
      attachments: [{ kind: 'repo_path', path: 'hard1.txt' }],
    })).status, 422);
    assert.equal((await postSubmit({
      mode: 'describe_work', action: 'save', text: 'removed',
      attachments: [{ kind: 'upload', attachmentId: up2.attachmentId }],
    })).status, 422);
    assert.equal((await postSubmit({
      mode: 'describe_work', action: 'save', text: 'too many',
      attachments: [
        { kind: 'repo_path', path: 'a' }, { kind: 'repo_path', path: 'b' }, { kind: 'repo_path', path: 'c' },
        { kind: 'repo_path', path: 'd' }, { kind: 'repo_path', path: 'e' }, { kind: 'repo_path', path: 'f' },
      ],
    })).status, 413);
    assert.equal((await postSubmit({
      mode: 'describe_work', action: 'save', text: 'bad key', work_intent: 'feature',
    })).status, 400);

    // Valid problem_standalone submit with staged PNG + repo_path -> 202 sent
    const submitRes = await postSubmit({
      mode: 'problem_standalone',
      action: 'submit',
      text: 'Canvas crash with screenshot.',
      attachments: [
        { kind: 'upload', attachmentId: up1.attachmentId },
        { kind: 'upload', attachmentId: upPng.attachmentId },
        { kind: 'repo_path', path: 'src/index.mjs' },
      ],
    });
    assert.equal(submitRes.status, 202);
    const submitBody = await submitRes.json();
    assert.equal(submitBody.status, 'sent');
    assert.equal(submitBody.mode, 'problem_standalone');
    assert.equal(submitBody.action, 'submit');
    assert.equal(submitBody.applied, false);
    assert.equal(submitBody.saved, false);
    const handoff = JSON.parse(/** @type {string} */ (sends.at(-1).prompt.split('\n').at(-1)));
    assert.ok(handoff.attachments.manifestPath);
    const stagedTempDir = path.dirname(handoff.attachments.manifestPath);
    assert.equal(fs.existsSync(stagedTempDir), true);

    // Valid problem_flag -> 202 sent
    idle();
    const flagRes = await postSubmit({
      mode: 'problem_flag',
      action: 'flag',
      target: { kind: 'idea', ideaPath },
      text: 'Issue found on draft 007.',
    });
    assert.equal(flagRes.status, 202);

    // Busy while turn is running (before session.idle) -> 409 busy
    const busyRes = await postSubmit({ mode: 'describe_work', action: 'save', text: 'Too soon' });
    assert.equal(busyRes.status, 409);
    assert.equal((await busyRes.json()).status, 'busy');

    // Valid describe_work (save) -> 202 sent, blocks next send until canonical capture acknowledge
    idle();
    const descRes = await postSubmit({ mode: 'describe_work', action: 'save', text: 'Capture via HTTP.' });
    assert.equal(descRes.status, 202);
    const descBody = await descRes.json();
    idle();
    const blockedByCapture = await postSubmit({ mode: 'github_issue', action: 'brainstorm', issueRef: '#42' });
    assert.equal(blockedByCapture.status, 409);
    const blockedByCaptureBody = await blockedByCapture.json();
    assert.equal(blockedByCaptureBody.status, 'blocked_by_pending');
    assert.equal(blockedByCaptureBody.reason, 'capture_unreconciled');

    const ideaBytes = fs.readFileSync(path.join(root, ...ideaPath.split('/')));
    const ideaDigest = `sha256:${createHash('sha256').update(ideaBytes).digest('hex')}`;
    const ackOut = await provider.tool.handler({
      op: 'acknowledge',
      acknowledgment: {
        receiptId: descBody.receiptId,
        owner: 'dude',
        requestRef: `capture:${descBody.receiptId}`,
        scope: { kind: 'session' },
        previousRevision: provider.read().providerGeneration,
        recognizes: 'capture',
        outcome: 'applied',
        note: 'Captured.',
        source: { kind: 'file', path: ideaPath, revision: ideaDigest },
      },
    }, /** @type {any} */ ({
      sessionId: session.sessionId,
      toolName: 'dude_needs_you',
      toolCallId: `ack-http-nwi-${randomUUID()}`,
      signal: new AbortController().signal,
    }));
    assert.equal(ackOut.resultType, 'success');

    // Tampered staged upload replaced by hardlink (nlink=2) fails re-verification with 422 attachment_invalid
    const upHardRes = await call(live.url, {
      path: '/api/new-work/attachments',
      method: 'POST',
      headers: { origin, 'x-dude-filename': 'linktest.txt', 'content-type': 'text/plain' },
      body: 'original\n',
    });
    assert.equal(upHardRes.status, 201);
    const upHard = await upHardRes.json();
    const stagedHardPath = path.join(stagedTempDir, `${upHard.attachmentId}.txt`);
    fs.linkSync(stagedHardPath, path.join(stagedTempDir, 'extra-hardlink.txt'));
    const hardlinkSubmit = await postSubmit({
      mode: 'describe_work',
      action: 'save',
      text: 'Uses hardlinked temp file',
      attachments: [{ kind: 'upload', attachmentId: upHard.attachmentId }],
    });
    assert.equal(hardlinkSubmit.status, 422);
    assert.equal((await hardlinkSubmit.json()).error, 'attachment_invalid');

    // Uncertain delivery -> 502 without replay
    idle();
    sendMode = 'throw';
    const sendsBeforeUncertain = sends.length;
    const uncertainRes = await postSubmit({ mode: 'github_issue', action: 'brainstorm', issueRef: '#42' });
    assert.equal(uncertainRes.status, 502);
    const uncertainBody = await uncertainRes.json();
    assert.equal(uncertainBody.status, 'uncertain');
    assert.equal(uncertainBody.reason, 'new_work_send_uncertain');
    assert.equal(sends.length, sendsBeforeUncertain + 1, 'never auto-replays uncertain send');

    // Closing instance cleans up instance-owned dude-intake-* temp directory
    await closeInstance(liveId);
    assert.equal(fs.existsSync(stagedTempDir), false, 'closeInstance cleans up instance-owned intakeStaging temp dir');

    // Session-shared intakeStaging enforces 409 staging_limit_reached and survives single panel close until session shutdown
    const sharedStaging = createIntakeStagingStore({ root, maxStagedFiles: 1 });
    const sharedId = `nwi-shared-${randomUUID()}`;
    const shared = await openInstance(sharedId, () => {}, Object.freeze({ complete: true }), { root }, provider, null, null, sharedStaging);
    const sharedOrigin = new URL(shared.url).origin;
    try {
      const s1 = await call(shared.url, {
        path: '/api/new-work/attachments',
        method: 'POST',
        headers: { origin: sharedOrigin, 'x-dude-filename': 'one.txt', 'content-type': 'text/plain' },
        body: 'one\n',
      });
      assert.equal(s1.status, 201);
      const s2 = await call(shared.url, {
        path: '/api/new-work/attachments',
        method: 'POST',
        headers: { origin: sharedOrigin, 'x-dude-filename': 'two.txt', 'content-type': 'text/plain' },
        body: 'two\n',
      });
      assert.deepEqual([s2.status, await s2.json()], [409, { error: 'staging_limit_reached' }]);
      await closeInstance(sharedId);
      // Session-shared store remains open until explicit session shutdown dispose()
      const resolvedShared = sharedStaging.resolveSubmissionAttachments([
        { kind: 'upload', attachmentId: (await s1.json()).attachmentId },
      ]);
      const sharedDir = path.dirname(/** @type {string} */ (resolvedShared.manifestPath));
      assert.equal(fs.existsSync(sharedDir), true);
      sharedStaging.dispose();
      assert.equal(fs.existsSync(sharedDir), false);
    } finally {
      sharedStaging.dispose();
      await closeInstance(sharedId);
    }
  } finally {
    provider.dispose();
    await closeInstance(liveId);
    await closeInstance(gatedId);
    await closeInstance(readOnlyId);
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('114 T001 HTTP GET /api/new-work/attachments/content and POST /api/new-work/attachments/replace enforce loopback/Origin/sandbox guards, query/header validation, GATED_ROUTES, holdCommit, streaming 4 MiB cap, atomic replacement, and zero tempPath leakage', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-canvas-114-http-'));
  fs.mkdirSync(path.join(root, '.dude', 'ideas'), { recursive: true });
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'app.mjs'), 'export const ok = true;\n');

  const validPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
  const validPng2 = Buffer.concat([validPng, Buffer.from('annotated-pixels-v2')]);
  const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
  const validWebp = Buffer.concat([
    Buffer.from('RIFF', 'ascii'),
    Buffer.from([0x24, 0x00, 0x00, 0x00]),
    Buffer.from('WEBP', 'ascii'),
    Buffer.from([0x56, 0x50, 0x38, 0x20]),
  ]);

  const sends = [];
  const provider = createNeedsYou({ root });
  const session = {
    sessionId: `session-114-${randomUUID()}`,
    rpc: { queue: { pendingItems: async () => ({ items: [], steeringMessages: [], inFlightSteeringCount: 0 }) } },
    send: async (/** @type {{ prompt: string, mode: string }} */ input) => {
      sends.push(input);
      const messageId = `114-http-${sends.length}`;
      provider.onEvent(/** @type {any} */ ({
        type: 'user.message',
        data: { content: input.prompt, messageId, delivery: 'idle' },
      }));
      return messageId;
    },
  };
  provider.bindSession(/** @type {any} */ (session));
  provider.onEvent(/** @type {any} */ ({
    id: randomUUID(), type: 'session.idle', data: { aborted: false },
  }));

  let updatesGate = 'open';
  const dynamicUpdates = /** @type {any} */ ({
    get gate() { return updatesGate; },
    matchesRoot: () => true,
    read: async () => ({ gate: updatesGate }),
    apply: async () => ({ ok: true }),
    subscribe: () => () => {},
    release: async () => {},
  });

  let allowRootMatch = true;
  const mismatchProvider = /** @type {any} */ ({
    matchesRoot: () => allowRootMatch,
    subscribe: () => () => {},
    read: () => ({ coverage: { state: 'unavailable', reason: 'test' }, requests: [] }),
  });

  const liveId = `114-live-${randomUUID()}`;
  const unboundId = `114-unbound-${randomUUID()}`;
  const mismatchId = `114-mismatch-${randomUUID()}`;
  const live = await openInstance(liveId, () => {}, Object.freeze({ complete: true }), { root }, provider, dynamicUpdates);
  const unbound = await openInstance(unboundId, () => {}, Object.freeze({ complete: true }), null, null);
  const mismatch = await openInstance(mismatchId, () => {}, Object.freeze({ complete: true }), { root }, mismatchProvider);

  const origin = new URL(live.url).origin;
  const host = new URL(live.url).host;
  const unboundOrigin = new URL(unbound.url).origin;
  const mismatchOrigin = new URL(mismatch.url).origin;

  try {
    // Stage PNG, JPEG, WebP, and text uploads via existing 099 route
    const stage = async (/** @type {string} */ filename, /** @type {string} */ contentType, /** @type {Buffer | string} */ body, target = live) => {
      const res = await call(target.url, {
        path: '/api/new-work/attachments',
        method: 'POST',
        headers: {
          origin: new URL(target.url).origin,
          'x-dude-filename': filename,
          'content-type': contentType,
        },
        body,
      });
      assert.equal(res.status, 201, `stage ${filename}`);
      return await res.json();
    };

    const upPng = await stage('screen.png', 'image/png', validPng);
    const upJpg = await stage('screen.jpg', 'image/jpeg', validJpg);
    const upWebp = await stage('clip.webp', 'image/webp', validWebp);
    const upTxt = await stage('trace.txt', 'text/plain', 'line 1\n');

    // -----------------------------------------------------------------------
    // 1. GET /api/new-work/attachments/content — positive reads & headers
    // -----------------------------------------------------------------------
    for (const [entry, expectedMime, expectedBytes, querySuffix] of [
      [upPng, 'image/png', validPng, ''],
      [upPng, 'image/png', validPng, '&v=0'],
      [upJpg, 'image/jpeg', validJpg, '&v=9999999999'],
      [upWebp, 'image/webp', validWebp, '&v=42'],
    ]) {
      const res = await call(live.url, {
        path: `/api/new-work/attachments/content?attachmentId=${entry.attachmentId}${querySuffix}`,
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), expectedMime);
      assert.equal(res.headers.get('content-length'), String(expectedBytes.length));
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('content-disposition'), 'inline');
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), expectedBytes);
    }

    // -----------------------------------------------------------------------
    // 2. GET /api/new-work/attachments/content — 400/403/404/409/415/422/503 guards
    // -----------------------------------------------------------------------
    const badQueries = [
      '/api/new-work/attachments/content',
      '/api/new-work/attachments/content?',
      `/api/new-work/attachments/content?id=${upPng.attachmentId}`,
      `/api/new-work/attachments/content?attachmentId=not-a-uuid`,
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId.toUpperCase()}`,
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&extra=1`,
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&attachmentId=${upJpg.attachmentId}`,
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&v=1&v=2`,
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&v=`,
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&v=-1`,
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&v=01`,
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&v=abc`,
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&v=10000000000`,
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&v=${'9'.repeat(4100)}`,
    ];
    for (const badPath of badQueries) {
      const r = await rawJson(live.server, { path: badPath, headers: { host } });
      assert.deepEqual([r.status, r.body], [400, { error: 'invalid_input' }], badPath);
    }
    // Fragments (with and without query) and request bodies on GET -> 400
    for (const fragPath of [
      '/api/new-work/attachments/content#frag',
      `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}#frag`,
    ]) {
      const r = await rawJson(live.server, { path: fragPath, headers: { host } });
      assert.deepEqual([r.status, r.body], [400, { error: 'invalid_input' }], fragPath);
    }
    const bodyOnGet = await rawJson(live.server, {
      path: `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}`,
      headers: { host, 'content-length': '2' },
      body: '{}',
    });
    assert.deepEqual([bodyOnGet.status, bodyOnGet.body], [400, { error: 'invalid_input' }]);
    const chunkedOnGet = await rawJson(live.server, {
      path: `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}`,
      headers: { host, 'transfer-encoding': 'chunked' },
      body: '{}',
    });
    assert.deepEqual([chunkedOnGet.status, chunkedOnGet.body], [400, { error: 'invalid_input' }]);

    // 403 cross-origin / opaque Origin: null (excluded from sandboxRead) / wrong Host / cross-site
    for (const badHeaders of [
      { host, origin: 'null' },
      { host, origin: 'http://evil.example' },
      { host, 'sec-fetch-site': 'cross-site' },
      { host: 'evil.example:80' },
    ]) {
      const r = await rawJson(live.server, {
        path: `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}`,
        headers: badHeaders,
      });
      assert.deepEqual([r.status, r.body], [403, { error: 'Cross-origin requests are not allowed.' }]);
    }

    // 404 wrong method, path suffix, dot-normalized path, unknown attachmentId
    assert.equal((await call(live.url, {
      path: `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}`,
      method: 'POST',
      headers: { origin },
    })).status, 404);
    assert.equal((await call(live.url, { path: '/api/new-work/attachments/content/extra' })).status, 404);
    const dotNorm = await rawJson(live.server, {
      path: `/api/new-work/attachments/../attachments/content?attachmentId=${upPng.attachmentId}`,
      headers: { host },
    });
    assert.equal(dotNorm.status, 404);
    const unknownGet = await call(live.url, { path: `/api/new-work/attachments/content?attachmentId=${randomUUID()}` });
    assert.deepEqual([unknownGet.status, await unknownGet.json()], [404, { error: 'unknown_attachment' }]);

    // 415 text upload refused with message
    const textGet = await call(live.url, { path: `/api/new-work/attachments/content?attachmentId=${upTxt.attachmentId}` });
    assert.equal(textGet.status, 415);
    const textGetBody = await textGet.json();
    assert.equal(textGetBody.error, 'unsupported_type');
    assert.equal(typeof textGetBody.message, 'string');

    // 503 unbound workspace & 409 identity_mismatch
    const unboundGet = await call(unbound.url, {
      path: `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}`,
    });
    assert.deepEqual([unboundGet.status, await unboundGet.json()], [503, { error: 'intake_unavailable' }]);

    const mismatchImg = await stage('m.png', 'image/png', validPng, mismatch);
    allowRootMatch = false;
    const mismatchGet = await call(mismatch.url, {
      path: `/api/new-work/attachments/content?attachmentId=${mismatchImg.attachmentId}`,
    });
    assert.deepEqual([mismatchGet.status, await mismatchGet.json()], [409, { error: 'identity_mismatch' }]);
    const mismatchReplace = await call(mismatch.url, {
      path: '/api/new-work/attachments/replace',
      method: 'POST',
      headers: {
        origin: mismatchOrigin,
        'x-dude-attachment-id': mismatchImg.attachmentId,
        'content-type': 'image/png',
      },
      body: validPng2,
    });
    assert.deepEqual([mismatchReplace.status, await mismatchReplace.json()], [409, { error: 'identity_mismatch' }]);
    allowRootMatch = true;

    // -----------------------------------------------------------------------
    // 3. POST /api/new-work/attachments/replace — guards, streaming caps, GATED_ROUTES, holdCommit
    // -----------------------------------------------------------------------
    // Exact path (404 on GET, query string, suffix)
    assert.equal((await call(live.url, { path: '/api/new-work/attachments/replace', method: 'GET' })).status, 404);
    assert.equal((await call(live.url, {
      path: '/api/new-work/attachments/replace?x=1',
      method: 'POST',
      headers: { origin, 'x-dude-attachment-id': upPng.attachmentId, 'content-type': 'image/png' },
      body: validPng2,
    })).status, 404);
    assert.equal((await call(live.url, {
      path: '/api/new-work/attachments/replace/extra',
      method: 'POST',
      headers: { origin, 'x-dude-attachment-id': upPng.attachmentId, 'content-type': 'image/png' },
      body: validPng2,
    })).status, 404);

    // 403 missing Origin, foreign Origin, opaque Origin: null, wrong Host
    const noOriginReplace = await rawJson(live.server, {
      path: '/api/new-work/attachments/replace',
      method: 'POST',
      headers: { host, 'x-dude-attachment-id': upPng.attachmentId, 'content-type': 'image/png' },
      body: validPng2,
    });
    assert.deepEqual([noOriginReplace.status, noOriginReplace.body], [403, { error: 'Same-origin action required.' }]);
    for (const badHeaders of [
      { host, origin: 'null', 'x-dude-attachment-id': upPng.attachmentId, 'content-type': 'image/png' },
      { host, origin: 'http://evil.example', 'x-dude-attachment-id': upPng.attachmentId, 'content-type': 'image/png' },
      { host: 'evil.example:80', origin, 'x-dude-attachment-id': upPng.attachmentId, 'content-type': 'image/png' },
    ]) {
      const r = await rawJson(live.server, {
        path: '/api/new-work/attachments/replace',
        method: 'POST',
        headers: badHeaders,
        body: validPng2,
      });
      assert.deepEqual([r.status, r.body], [403, { error: 'Cross-origin requests are not allowed.' }]);
    }

    // 409 GATED_ROUTES when update write gate is applying or applied
    updatesGate = 'applying';
    const gatedApplying = await call(live.url, {
      path: '/api/new-work/attachments/replace',
      method: 'POST',
      headers: { origin, 'x-dude-attachment-id': upPng.attachmentId, 'content-type': 'image/png' },
      body: validPng2,
    });
    assert.deepEqual([gatedApplying.status, await gatedApplying.json()], [409, { error: 'update_in_progress' }]);
    updatesGate = 'applied';
    const gatedApplied = await call(live.url, {
      path: '/api/new-work/attachments/replace',
      method: 'POST',
      headers: { origin, 'x-dude-attachment-id': upPng.attachmentId, 'content-type': 'image/png' },
      body: validPng2,
    });
    assert.deepEqual([gatedApplied.status, await gatedApplied.json()], [409, { error: 'new_session_required' }]);
    updatesGate = 'open';

    // 503 unbound instance
    const unboundReplace = await call(unbound.url, {
      path: '/api/new-work/attachments/replace',
      method: 'POST',
      headers: { origin: unboundOrigin, 'x-dude-attachment-id': upPng.attachmentId, 'content-type': 'image/png' },
      body: validPng2,
    });
    assert.deepEqual([unboundReplace.status, await unboundReplace.json()], [503, { error: 'intake_unavailable' }]);

    // 400 missing/invalid X-Dude-Attachment-Id and invalid Content-Length
    for (const badIdHeader of [undefined, '', 'not-a-uuid', upPng.attachmentId.toUpperCase()]) {
      const headers = { host, origin, 'content-type': 'image/png', ...(badIdHeader !== undefined ? { 'x-dude-attachment-id': badIdHeader } : {}) };
      const r = await rawJson(live.server, { path: '/api/new-work/attachments/replace', method: 'POST', headers, body: validPng2 });
      assert.deepEqual([r.status, r.body], [400, { error: 'invalid_input' }]);
    }
    const badLen = await rawJson(live.server, {
      path: '/api/new-work/attachments/replace',
      method: 'POST',
      headers: { host, origin, 'x-dude-attachment-id': upPng.attachmentId, 'content-type': 'image/png', 'content-length': '01' },
      body: 'x',
    });
    assert.deepEqual([badLen.status, badLen.body], [400, { error: 'invalid_input' }]);

    // 415 unsupported Content-Type and text upload attachmentId
    for (const badType of ['application/json', 'text/plain', 'image/svg+xml', 'image/gif']) {
      const r = await call(live.url, {
        path: '/api/new-work/attachments/replace',
        method: 'POST',
        headers: { origin, 'x-dude-attachment-id': upPng.attachmentId, 'content-type': badType },
        body: validPng2,
      });
      assert.equal(r.status, 415, badType);
      const body = await r.json();
      assert.equal(body.error, 'unsupported_type');
      assert.equal(typeof body.message, 'string');
    }
    const replaceText = await call(live.url, {
      path: '/api/new-work/attachments/replace',
      method: 'POST',
      headers: { origin, 'x-dude-attachment-id': upTxt.attachmentId, 'content-type': 'image/png' },
      body: validPng2,
    });
    assert.equal(replaceText.status, 415);
    assert.equal((await replaceText.json()).error, 'unsupported_type');

    // 404 unknown attachmentId
    const replaceUnknown = await call(live.url, {
      path: '/api/new-work/attachments/replace',
      method: 'POST',
      headers: { origin, 'x-dude-attachment-id': randomUUID(), 'content-type': 'image/png' },
      body: validPng2,
    });
    assert.deepEqual([replaceUnknown.status, await replaceUnknown.json()], [404, { error: 'unknown_attachment' }]);

    // 422 signature_mismatch (SVG as PNG, PNG bytes as JPEG, empty body) — prior PNG untouched
    for (const [mime, body] of [
      ['image/png', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
      ['image/jpeg', validPng2],
      ['image/png', Buffer.alloc(0)],
    ]) {
      const r = await call(live.url, {
        path: '/api/new-work/attachments/replace',
        method: 'POST',
        headers: { origin, 'x-dude-attachment-id': upPng.attachmentId, 'content-type': mime },
        body,
      });
      assert.equal(r.status, 422);
      const json = await r.json();
      assert.equal(json.error, 'signature_mismatch');
      assert.equal(typeof json.message, 'string');
    }

    // 413 Content-Length precheck > 4 MiB with Connection: close
    const overLenRes = await new Promise((resolve, reject) => {
      let gotResponse = false;
      const { port } = new URL(live.url);
      const req = http.request({
        hostname: '127.0.0.1',
        port: Number(port),
        path: '/api/new-work/attachments/replace',
        method: 'POST',
        headers: {
          host,
          origin,
          'x-dude-attachment-id': upPng.attachmentId,
          'content-type': 'image/png',
          'content-length': String(4 * 1024 * 1024 + 1),
        },
      }, (res) => {
        gotResponse = true;
        const parts = [];
        res.on('data', (c) => parts.push(c));
        res.on('end', () => resolve({
          status: res.statusCode,
          connection: res.headers.connection,
          body: JSON.parse(Buffer.concat(parts).toString('utf8')),
        }));
      });
      req.on('error', (err) => {
        if (gotResponse && err && (/** @type {any} */ (err).code === 'EPIPE' || /** @type {any} */ (err).code === 'ECONNRESET')) return;
        reject(err);
      });
      req.flushHeaders();
    });
    assert.equal(/** @type {any} */ (overLenRes).status, 413);
    assert.equal(/** @type {any} */ (overLenRes).connection, 'close');
    assert.equal(/** @type {any} */ (overLenRes).body.error, 'file_too_large');
    assert.equal(typeof /** @type {any} */ (overLenRes).body.message, 'string');

    // 413 chunked streaming > 4 MiB without Content-Length stops immediately with Connection: close
    const overChunkedRes = await new Promise((resolve, reject) => {
      let gotResponse = false;
      const { port } = new URL(live.url);
      const req = http.request({
        hostname: '127.0.0.1',
        port: Number(port),
        path: '/api/new-work/attachments/replace',
        method: 'POST',
        headers: {
          host,
          origin,
          'x-dude-attachment-id': upPng.attachmentId,
          'content-type': 'image/png',
          'transfer-encoding': 'chunked',
        },
      }, (res) => {
        gotResponse = true;
        const parts = [];
        res.on('data', (c) => parts.push(c));
        res.on('end', () => resolve({
          status: res.statusCode,
          connection: res.headers.connection,
          body: JSON.parse(Buffer.concat(parts).toString('utf8')),
        }));
      });
      req.on('error', (err) => {
        if (gotResponse && err && (/** @type {any} */ (err).code === 'EPIPE' || /** @type {any} */ (err).code === 'ECONNRESET')) return;
        reject(err);
      });
      const chunk = Buffer.alloc(64 * 1024, 0x41);
      let sent = 0;
      const pump = () => {
        while (!gotResponse && !req.destroyed && sent <= 4 * 1024 * 1024) {
          const next = sent === 0 ? validPng : chunk;
          sent += next.length;
          if (!req.write(next)) {
            req.once('drain', pump);
            return;
          }
        }
        if (!gotResponse && !req.destroyed) req.end();
      };
      pump();
    });
    assert.equal(/** @type {any} */ (overChunkedRes).status, 413);
    assert.equal(/** @type {any} */ (overChunkedRes).connection, 'close');
    assert.equal(/** @type {any} */ (overChunkedRes).body.error, 'file_too_large');

    // Prove holdCommit() blocks /api/updates/action apply with 409 busy during streaming AND
    // post-stream requireOpenWriteGate() refuses commit when gate closes mid-stream!
    const midStreamGateResult = await new Promise((resolve, reject) => {
      const { port } = new URL(live.url);
      const req = http.request({
        hostname: '127.0.0.1',
        port: Number(port),
        path: '/api/new-work/attachments/replace',
        method: 'POST',
        headers: {
          host,
          origin,
          'x-dude-attachment-id': upPng.attachmentId,
          'content-type': 'image/png',
          'transfer-encoding': 'chunked',
        },
      }, (res) => {
        const parts = [];
        res.on('data', (c) => parts.push(c));
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(parts).toString('utf8')) }));
      });
      req.on('error', reject);
      req.write(validPng);
      setTimeout(async () => {
        try {
          // While replace holds holdCommit(), update apply must return 409 busy
          const busyApply = await call(live.url, {
            path: '/api/updates/action',
            method: 'POST',
            headers: { origin, 'content-type': 'application/json' },
            body: JSON.stringify({ op: 'apply', id: '0123456789abcdef0123456789abcdef' }),
          });
          assert.deepEqual([busyApply.status, await busyApply.json()], [409, { error: 'busy' }]);
          // Now close write gate before ending the stream -> post-stream requireOpenWriteGate refuses
          updatesGate = 'applying';
          req.end(Buffer.from('mid-stream-tail'));
        } catch (err) {
          req.destroy();
          reject(err);
        }
      }, 25);
    });
    updatesGate = 'open';
    assert.deepEqual(midStreamGateResult, { status: 409, body: { error: 'update_in_progress' } });
    // Prior PNG bytes are STILL untouched after all refusals!
    assert.deepEqual(
      Buffer.from(await (await call(live.url, { path: `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}` })).arrayBuffer()),
      validPng,
    );

    // -----------------------------------------------------------------------
    // 4. Positive atomic in-place replacement + format conversion + submit manifest
    // -----------------------------------------------------------------------
    // Replace PNG in place (with MIME parameter)
    const okReplacePng = await call(live.url, {
      path: '/api/new-work/attachments/replace',
      method: 'POST',
      headers: {
        origin,
        'x-dude-attachment-id': upPng.attachmentId,
        'content-type': 'image/png; charset=binary',
      },
      body: validPng2,
    });
    assert.equal(okReplacePng.status, 200);
    assert.equal(okReplacePng.headers.get('cache-control'), 'no-store');
    const replacedPng = await okReplacePng.json();
    assert.deepEqual(Object.keys(replacedPng).sort(), ['attachmentId', 'bytes', 'kind', 'mime', 'name', 'sha256']);
    assert.equal(replacedPng.attachmentId, upPng.attachmentId);
    assert.equal(replacedPng.name, 'screen.png');
    assert.equal(replacedPng.kind, 'image');
    assert.equal(replacedPng.mime, 'image/png');
    assert.equal(replacedPng.bytes, validPng2.length);
    assert.notEqual(replacedPng.sha256, upPng.sha256);
    assert.equal(JSON.stringify(replacedPng).includes('dude-intake-'), false);

    // Format conversion screen.jpg -> image/png collides with screen.png -> screen-2.png
    const convertedPng = Buffer.concat([validPng, Buffer.from('jpg-converted-to-png')]);
    const okConvert = await call(live.url, {
      path: '/api/new-work/attachments/replace',
      method: 'POST',
      headers: {
        origin,
        'x-dude-attachment-id': upJpg.attachmentId,
        'content-type': 'image/png',
      },
      body: convertedPng,
    });
    assert.equal(okConvert.status, 200);
    const converted = await okConvert.json();
    assert.equal(converted.attachmentId, upJpg.attachmentId);
    assert.equal(converted.name, 'screen-2.png');
    assert.equal(converted.mime, 'image/png');

    // Subsequent GET /api/new-work/attachments/content serves the new bytes & new Content-Type
    const afterPngGet = await call(live.url, {
      path: `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&v=1`,
    });
    assert.equal(afterPngGet.status, 200);
    assert.equal(afterPngGet.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await afterPngGet.arrayBuffer()), validPng2);

    const afterConvertGet = await call(live.url, {
      path: `/api/new-work/attachments/content?attachmentId=${upJpg.attachmentId}&v=1`,
    });
    assert.equal(afterConvertGet.status, 200);
    assert.equal(afterConvertGet.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await afterConvertGet.arrayBuffer()), convertedPng);

    // Submit with replaced images produces valid manifest referencing replaced bytes; tampering triggers 422 on GET
    const submitRes = await call(live.url, {
      path: '/api/new-work/submit',
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({
        mode: 'describe_work',
        action: 'save',
        text: 'Annotated screenshots attached.',
        attachments: [
          { kind: 'upload', attachmentId: upPng.attachmentId },
          { kind: 'upload', attachmentId: upJpg.attachmentId },
        ],
      }),
    });
    assert.equal(submitRes.status, 202);
    const handoff = JSON.parse(/** @type {string} */ (sends.at(-1).prompt.split('\n').at(-1)));
    const manifestDoc = JSON.parse(fs.readFileSync(handoff.attachments.manifestPath, 'utf8'));
    assert.equal(manifestDoc.attachments.length, 2);
    assert.equal(manifestDoc.attachments[0].name, 'screen.png');
    assert.equal(manifestDoc.attachments[0].sha256, replacedPng.sha256);
    assert.deepEqual(fs.readFileSync(manifestDoc.attachments[0].path), validPng2);
    assert.equal(manifestDoc.attachments[1].name, 'screen-2.png');
    assert.deepEqual(fs.readFileSync(manifestDoc.attachments[1].path), convertedPng);

    // Tamper replaced temp file on disk -> GET /api/new-work/attachments/content returns 422 attachment_invalid without leaking tempPath
    const stagedTempDir = path.dirname(manifestDoc.attachments[0].path);
    const tampered = Buffer.from(validPng2);
    tampered[tampered.length - 1] ^= 0xff;
    fs.writeFileSync(manifestDoc.attachments[0].path, tampered);
    const tamperedGet = await call(live.url, {
      path: `/api/new-work/attachments/content?attachmentId=${upPng.attachmentId}&v=2`,
    });
    assert.equal(tamperedGet.status, 422);
    const tamperedBody = await tamperedGet.json();
    assert.equal(tamperedBody.error, 'attachment_invalid');
    assert.equal(typeof tamperedBody.message, 'string');
    assert.equal(JSON.stringify(tamperedBody).includes(stagedTempDir), false);
    assert.equal(JSON.stringify(tamperedBody).includes('dude-intake-'), false);

    // Session-shared staging byte cap (409 staging_limit_reached) & disposed store (503 intake_unavailable)
    const tightStaging = createIntakeStagingStore({ root, maxStagedBytes: 64 });
    const tightId = `114-tight-${randomUUID()}`;
    const tight = await openInstance(tightId, () => {}, Object.freeze({ complete: true }), { root }, provider, null, null, tightStaging);
    const tightOrigin = new URL(tight.url).origin;
    try {
      const small = await stage('tiny.png', 'image/png', validPng, tight);
      const overCap = await call(tight.url, {
        path: '/api/new-work/attachments/replace',
        method: 'POST',
        headers: { origin: tightOrigin, 'x-dude-attachment-id': small.attachmentId, 'content-type': 'image/png' },
        body: Buffer.concat([validPng, Buffer.alloc(60, 0x77)]),
      });
      assert.deepEqual([overCap.status, await overCap.json()], [409, { error: 'staging_limit_reached' }]);
      // Prior image still readable
      const stillOk = await call(tight.url, {
        path: `/api/new-work/attachments/content?attachmentId=${small.attachmentId}`,
      });
      assert.equal(stillOk.status, 200);
      assert.deepEqual(Buffer.from(await stillOk.arrayBuffer()), validPng);

      // Disposed store -> 503 intake_unavailable on both routes
      tightStaging.dispose();
      const disposedGet = await call(tight.url, {
        path: `/api/new-work/attachments/content?attachmentId=${small.attachmentId}`,
      });
      assert.deepEqual([disposedGet.status, await disposedGet.json()], [503, { error: 'intake_unavailable' }]);
      const disposedReplace = await call(tight.url, {
        path: '/api/new-work/attachments/replace',
        method: 'POST',
        headers: { origin: tightOrigin, 'x-dude-attachment-id': small.attachmentId, 'content-type': 'image/png' },
        body: validPng2,
      });
      assert.deepEqual([disposedReplace.status, await disposedReplace.json()], [503, { error: 'intake_unavailable' }]);
    } finally {
      tightStaging.dispose();
      await closeInstance(tightId);
    }
  } finally {
    provider.dispose();
    await closeInstance(liveId);
    await closeInstance(unboundId);
    await closeInstance(mismatchId);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
