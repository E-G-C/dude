// @ts-check
/**
 * Unit and security tests for profile-authoritative mini-app discovery,
 * sandboxed static asset serving, and server-side invocation verification
 * (`src/extensions/dude/lib/pack-apps.mjs`).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PACK_APP_LIMITS } from '../../skills/dude-engine/lib/pack-app.mjs';
import { parseProfileDocument, serializeProfileDocument } from '../../skills/dude-engine/lib/profile.mjs';
import { closeInstance, openInstance } from './lib/canvas-server.mjs';
import { createNeedsYou } from './lib/needs-you.mjs';
import {
  PackAppsRuntimeError,
  buildPackAppHtmlCsp,
  readInstalledPackApps,
  readPackAppAsset,
  readPackApps,
  verifyPackAppInvocation,
} from './lib/pack-apps.mjs';

const PACK_APPS_SOURCE_PATH = fileURLToPath(new URL('./lib/pack-apps.mjs', import.meta.url));
const BRIDGE_SOURCE_PATH = fileURLToPath(new URL('./lib/pack-app-bridge.mjs', import.meta.url));
const COMPOSE_SCRIPT_PATH = fileURLToPath(new URL('../../skills/dude-compose/compose.mjs', import.meta.url));
const LINT_SCRIPT_PATH = fileURLToPath(new URL('../../skills/dude-lint/lint.mjs', import.meta.url));
const ENGINE_LIB_DIR = fileURLToPath(new URL('../../skills/dude-engine/lib/', import.meta.url));
const MODEL_CONFIG_PATH = fileURLToPath(new URL('../../config/agent-models.json', import.meta.url));
const TEST_ORIGIN = 'http://127.0.0.1:43123';

/**
 * Build a valid Prose Polisher-shaped manifest for fixture workspaces.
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

/**
 * Create a disposable workspace under os.tmpdir() with zero `packs/` folder.
 * @param {import('node:test').TestContext} t
 */
function makeTempWorkspace(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-pack-apps-test-'));
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

/**
 * Write a canonical `.dude/metadata/profile.md` in `root`.
 * @param {string} root
 * @param {import('../../skills/dude-engine/lib/profile.mjs').Profile} profile
 */
function writeProfile(root, profile) {
  const profileAbs = path.join(root, '.dude', 'metadata', 'profile.md');
  fs.mkdirSync(path.dirname(profileAbs), { recursive: true });
  fs.writeFileSync(profileAbs, serializeProfileDocument(profile), 'utf8');
}

/**
 * Create a skill route target `.github/skills/<name>/SKILL.md`.
 * @param {string} root
 * @param {string} name
 */
function writeSkillRoute(root, name) {
  const skillAbs = path.join(root, '.github', 'skills', name, 'SKILL.md');
  fs.mkdirSync(path.dirname(skillAbs), { recursive: true });
  fs.writeFileSync(skillAbs, `---\nname: ${name}\ndescription: Fixture skill.\n---\n# ${name}\n`, 'utf8');
}

/**
 * Create an agent route target `.github/agents/<name>.agent.md`.
 * @param {string} root
 * @param {string} name
 */
function writeAgentRoute(root, name) {
  const agentAbs = path.join(root, '.github', 'agents', `${name}.agent.md`);
  fs.mkdirSync(path.dirname(agentAbs), { recursive: true });
  fs.writeFileSync(agentAbs, `---\nname: ${name}\ndescription: Fixture agent.\n---\n# ${name}\n`, 'utf8');
}

/**
 * Create an installed app directory `.github/apps/dude-pack-<pack>-<id>/`.
 * @param {string} root
 * @param {string} pack
 * @param {string} appId
 * @param {{
 *   manifest?: Record<string, unknown> | string | Buffer,
 *   entryContent?: string,
 *   extraFiles?: Record<string, string | Buffer>,
 * }} [opts]
 */
function writeAppDir(root, pack, appId, opts = {}) {
  const dirName = `dude-pack-${pack}-${appId}`;
  const appDir = path.join(root, '.github', 'apps', dirName);
  fs.mkdirSync(appDir, { recursive: true });
  const manifestData = opts.manifest ?? validManifest({ pack, id: appId });
  const manifestBytes = typeof manifestData === 'string' || Buffer.isBuffer(manifestData)
    ? manifestData
    : JSON.stringify(manifestData, null, 2);
  fs.writeFileSync(path.join(appDir, 'app.json'), manifestBytes);
  const entryName = typeof manifestData === 'object' && !Buffer.isBuffer(manifestData) && typeof manifestData.entry === 'string'
    ? manifestData.entry
    : 'index.html';
  const entryAbs = path.join(appDir, ...entryName.split('/'));
  fs.mkdirSync(path.dirname(entryAbs), { recursive: true });
  fs.writeFileSync(
    entryAbs,
    opts.entryContent ?? '<!doctype html><html><body><h1>Prose Polisher</h1></body></html>\n',
    'utf8',
  );
  for (const [rel, content] of Object.entries(opts.extraFiles ?? {})) {
    const abs = path.join(appDir, ...rel.split('/'));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return { dirName, relPath: `.github/apps/${dirName}`, appDir };
}

/**
 * Provision a complete valid installed `writing/prose-polisher` fixture workspace.
 * @param {import('node:test').TestContext} t
 * @param {{ manifestOverrides?: Record<string, unknown>, extraFiles?: Record<string, string | Buffer> }} [opts]
 */
function setupWritingFixture(t, opts = {}) {
  const root = makeTempWorkspace(t);
  const manifest = validManifest(opts.manifestOverrides);
  const { dirName, relPath, appDir } = writeAppDir(root, 'writing', 'prose-polisher', {
    manifest,
    extraFiles: {
      'app.mjs': 'export const ready = true;\n',
      'styles.css': 'body { margin: 0; }\n',
      'data/sample.json': '{"ok":true}\n',
      ...(opts.extraFiles ?? {}),
    },
  });
  for (const route of /** @type {Array<{kind: string, name: string}>} */ (manifest.routes)) {
    if (route.kind === 'skill') writeSkillRoute(root, route.name);
    else writeAgentRoute(root, route.name);
  }
  const files = [
    relPath,
    .../** @type {Array<{kind: string, name: string}>} */ (manifest.routes)
      .filter((r) => r.name.startsWith('dude-pack-writing-'))
      .map((r) => (r.kind === 'skill' ? `.github/skills/${r.name}` : `.github/agents/${r.name}.agent.md`)),
  ].sort();
  writeProfile(root, {
    installed: {
      writing: {
        files,
        source: { type: 'local', location: 'packs' },
      },
    },
  });
  return { root, dirName, relPath, appDir, manifest };
}

test('pack-apps.mjs has zero runtime dependency on packs/ or catalog/compose modules', () => {
  const source = fs.readFileSync(PACK_APPS_SOURCE_PATH, 'utf8');
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(withoutComments, /dude-compose/);
  assert.doesNotMatch(withoutComments, /pack-sources/);
  assert.doesNotMatch(withoutComments, /catalog-reader/);
  assert.doesNotMatch(withoutComments, /['"]packs['"]/);
});

test('readInstalledPackApps returns empty coverage when profile.md is missing and zero packs/ dir exists', (t) => {
  const root = makeTempWorkspace(t);
  assert.equal(fs.existsSync(path.join(root, 'packs')), false);

  const result = readInstalledPackApps(root);
  assert.deepEqual(result, {
    coverage: { state: 'empty', reason: null, message: null },
    profileRevision: 'absent',
    items: [],
    invalid: [],
  });
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.items), true);
});

test('readInstalledPackApps returns empty coverage for installed packs that ship zero apps', (t) => {
  const root = makeTempWorkspace(t);
  writeSkillRoute(root, 'dude-pack-writing-style');
  writeProfile(root, {
    installed: {
      writing: {
        files: ['.github/skills/dude-pack-writing-style'],
        source: { type: 'local', location: 'packs' },
      },
    },
  });

  const result = readInstalledPackApps(root);
  assert.equal(result.coverage.state, 'empty');
  assert.match(result.profileRevision, /^sha256:[a-f0-9]{64}$/);
  assert.deepEqual(result.items, []);
  assert.deepEqual(result.invalid, []);
});

test('readInstalledPackApps discovers valid apps including core dude agent route and ignores unrecorded residue dirs', (t) => {
  const { root } = setupWritingFixture(t, {
    manifestOverrides: {
      routes: [
        { kind: 'skill', name: 'dude-pack-writing-style' },
        { kind: 'agent', name: 'dude' },
      ],
    },
  });
  // Drop an unrecorded valid app directory on disk that is NOT listed in profile.md.
  writeAppDir(root, 'writing', 'leftover-app', {
    manifest: validManifest({
      id: 'leftover-app',
      pack: 'writing',
      routes: [{ kind: 'skill', name: 'dude-pack-writing-style' }],
    }),
  });

  const result = readInstalledPackApps(root);
  assert.equal(result.coverage.state, 'current');
  assert.equal(result.coverage.reason, null);
  assert.equal(result.invalid.length, 0);
  assert.equal(result.items.length, 1);

  const item = result.items[0];
  assert.equal(item.key, 'writing/prose-polisher');
  assert.equal(item.dirName, 'dude-pack-writing-prose-polisher');
  assert.equal(item.id, 'prose-polisher');
  assert.equal(item.pack, 'writing');
  assert.equal(item.name, 'Prose Polisher');
  assert.equal(item.category, 'Writing');
  assert.equal(item.icon, 'pen');
  assert.equal(item.entry, 'index.html');
  assert.equal(item.framePath, '/pack-app/writing/prose-polisher/index.html');
  assert.equal(item.routes.length, 2);
  assert.equal(item.modes.length, 2);
  assert.match(item.revision, /^sha256:[a-f0-9]{64}$/);

  // Unrecorded leftover directory must also fail asset read and invocation with 404.
  assert.throws(
    () => readPackAppAsset(root, 'writing', 'leftover-app', 'index.html', TEST_ORIGIN),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'not_found' && err.status === 404,
  );
  assert.throws(
    () => verifyPackAppInvocation(root, {
      pack: 'writing',
      appId: 'leftover-app',
      appRevision: item.revision,
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'not_found' && err.status === 404,
  );
});

test('readInstalledPackApps reports partial and unavailable coverage with diagnostics that never leak host root', (t) => {
  const { root } = setupWritingFixture(t);
  // Second pack with a corrupt app.json and a third pack with a missing route.
  const broken = writeAppDir(root, 'reviewing', 'broken-json', { manifest: '{not-valid-json' });
  const missingRoute = writeAppDir(root, 'docs', 'missing-route', {
    manifest: validManifest({
      id: 'missing-route',
      pack: 'docs',
      routes: [{ kind: 'skill', name: 'dude-pack-docs-missing' }],
    }),
  });
  const missingDirRel = '.github/apps/dude-pack-coding-gone';

  writeProfile(root, {
    installed: {
      coding: {
        files: [missingDirRel],
        source: { type: 'local', location: 'packs' },
      },
      docs: {
        files: [missingRoute.relPath],
        source: { type: 'local', location: 'packs' },
      },
      reviewing: {
        files: [broken.relPath],
        source: { type: 'local', location: 'packs' },
      },
      writing: {
        files: [
          '.github/apps/dude-pack-writing-prose-polisher',
          '.github/skills/dude-pack-writing-avoid-ai-tropes',
          '.github/skills/dude-pack-writing-style',
        ],
        source: { type: 'local', location: 'packs' },
      },
    },
  });

  const partial = readInstalledPackApps(root);
  assert.equal(partial.coverage.state, 'partial');
  assert.equal(partial.coverage.reason, 'some_apps_invalid');
  assert.equal(partial.items.length, 1);
  assert.equal(partial.items[0].key, 'writing/prose-polisher');
  assert.equal(partial.invalid.length, 3);

  const byKey = new Map(partial.invalid.map((d) => [d.key, d]));
  assert.equal(byKey.get('coding/gone')?.reason, 'app_dir_missing');
  assert.equal(byKey.get('docs/missing-route')?.reason, 'route_unavailable');
  assert.equal(byKey.get('reviewing/broken-json')?.reason, 'invalid_json');
  for (const diag of partial.invalid) {
    assert.equal(diag.message.includes(root), false, 'diagnostic message must not leak absolute host root');
  }

  // Delete the valid app's skill route -> all apps invalid -> coverage unavailable.
  fs.rmSync(path.join(root, '.github', 'skills', 'dude-pack-writing-style', 'SKILL.md'));
  const allInvalid = readInstalledPackApps(root);
  assert.equal(allInvalid.coverage.state, 'unavailable');
  assert.equal(allInvalid.coverage.reason, 'all_apps_invalid');
  assert.equal(allInvalid.items.length, 0);
  assert.equal(allInvalid.invalid.length, 4);
});

test('readInstalledPackApps returns unavailable when profile.md is corrupt or symlinked', (t) => {
  const root = makeTempWorkspace(t);
  const profileAbs = path.join(root, '.dude', 'metadata', 'profile.md');
  fs.mkdirSync(path.dirname(profileAbs), { recursive: true });
  fs.writeFileSync(profileAbs, '# Install Profile\n\n```json\n{bad json\n```\n', 'utf8');

  const corrupt = readInstalledPackApps(root);
  assert.equal(corrupt.coverage.state, 'unavailable');
  assert.equal(corrupt.coverage.reason, 'profile_invalid');
  assert.deepEqual(corrupt.items, []);

  // Replace profile.md with a symlink.
  const external = path.join(root, 'external-profile.md');
  fs.writeFileSync(external, serializeProfileDocument({ installed: {} }), 'utf8');
  fs.unlinkSync(profileAbs);
  fs.symlinkSync(external, profileAbs);

  const linked = readInstalledPackApps(root);
  assert.equal(linked.coverage.state, 'unavailable');
  assert.equal(linked.coverage.reason, 'profile_unreadable');
});

test('readInstalledPackApps reflects live install, refresh revision change, and removal without restart', (t) => {
  const { root, appDir } = setupWritingFixture(t);
  const first = readInstalledPackApps(root);
  assert.equal(first.coverage.state, 'current');
  const rev1 = first.items[0].revision;

  // Simulate refresh updating an asset.
  fs.writeFileSync(path.join(appDir, 'app.mjs'), 'export const ready = "v2";\n', 'utf8');
  const refreshed = readInstalledPackApps(root);
  assert.equal(refreshed.coverage.state, 'current');
  assert.notEqual(refreshed.items[0].revision, rev1);

  // Simulate removal updating profile.md.
  writeProfile(root, { installed: {} });
  const removed = readInstalledPackApps(root);
  assert.equal(removed.coverage.state, 'empty');
  assert.equal(removed.items.length, 0);
});

test('readInstalledPackApps and readPackAppAsset honor AbortSignal cancellation', (t) => {
  const { root } = setupWritingFixture(t);
  const controller = new AbortController();
  controller.abort(new Error('cancelled'));

  assert.throws(() => readInstalledPackApps(root, controller.signal), { message: 'cancelled' });
  assert.throws(
    () => readPackAppAsset(root, 'writing', 'prose-polisher', 'index.html', TEST_ORIGIN, controller.signal),
    { message: 'cancelled' },
  );
});

test('readPackAppAsset serves HTML with exact strict offline sandbox CSP and static assets with null CSP', (t) => {
  const { root } = setupWritingFixture(t, {
    extraFiles: {
      'nested/help.htm': '<!doctype html><html><body>Help</body></html>',
    },
  });

  const expectedCsp =
    `sandbox allow-scripts; default-src 'none'; `
    + `script-src ${TEST_ORIGIN}/pack-app/writing/prose-polisher/ ${TEST_ORIGIN}/pack-app-bridge/bridge.mjs; `
    + `style-src 'unsafe-inline' ${TEST_ORIGIN}/pack-app/writing/prose-polisher/; `
    + `img-src data: ${TEST_ORIGIN}/pack-app/writing/prose-polisher/; `
    + `font-src data: ${TEST_ORIGIN}/pack-app/writing/prose-polisher/; `
    + `connect-src 'none'; worker-src 'none'; frame-src 'none'; child-src 'none'; `
    + `object-src 'none'; media-src 'none'; base-uri 'none'; form-action 'none'`;

  assert.equal(buildPackAppHtmlCsp(TEST_ORIGIN, 'writing', 'prose-polisher'), expectedCsp);

  const html = readPackAppAsset(root, 'writing', 'prose-polisher', 'index.html', TEST_ORIGIN);
  assert.equal(html.mime, 'text/html; charset=utf-8');
  assert.equal(html.csp, expectedCsp);
  assert.equal(html.csp?.includes('allow-same-origin'), false);
  assert.equal(html.csp?.includes('allow-top-navigation'), false);
  assert.equal(html.csp?.includes('allow-popups'), false);
  assert.equal(html.csp?.includes('allow-downloads'), false);
  assert.match(html.bytes.toString('utf8'), /Prose Polisher/);

  const htm = readPackAppAsset(root, 'writing', 'prose-polisher', 'nested/help.htm', TEST_ORIGIN);
  assert.equal(htm.mime, 'text/html; charset=utf-8');
  assert.equal(htm.csp, expectedCsp);

  const js = readPackAppAsset(root, 'writing', 'prose-polisher', 'app.mjs', TEST_ORIGIN);
  assert.equal(js.mime, 'text/javascript; charset=utf-8');
  assert.equal(js.csp, null);
  assert.equal(js.bytes.toString('utf8'), 'export const ready = true;\n');

  const css = readPackAppAsset(root, 'writing', 'prose-polisher', 'styles.css', TEST_ORIGIN);
  assert.equal(css.mime, 'text/css; charset=utf-8');
  assert.equal(css.csp, null);

  // Non-manifest JSON asset inside app directory is allowed; raw app.json is refused.
  const dataJson = readPackAppAsset(root, 'writing', 'prose-polisher', 'data/sample.json', TEST_ORIGIN);
  assert.equal(dataJson.mime, 'application/json; charset=utf-8');
  assert.equal(dataJson.csp, null);
  assert.equal(dataJson.bytes.toString('utf8'), '{"ok":true}\n');
});

test('readPackAppAsset refuses app.json, dotfiles, traversal, bad origins, unallowlisted extensions, and missing/removed apps', (t) => {
  const { root } = setupWritingFixture(t);

  // Raw app.json (and case variants) refused.
  for (const manifestPath of ['app.json', 'App.json', 'APP.JSON']) {
    assert.throws(
      () => readPackAppAsset(root, 'writing', 'prose-polisher', manifestPath, TEST_ORIGIN),
      (err) => err instanceof PackAppsRuntimeError && err.code === 'forbidden_asset' && err.status === 403,
    );
  }

  // Dotfiles and traversal attempts refused.
  const badPaths = [
    '',
    '.env',
    '.hidden/app.mjs',
    'data/.secret.json',
    '../app.json',
    'data/../../profile.md',
    '%2e%2e/index.html',
    'index.html?x=1',
    'index.html#frag',
    'data\\sample.json',
    '/index.html',
    'index.html/',
    'C:index.html',
    'a/b/c/d/e/f/g/h/i.js',
  ];
  for (const badPath of badPaths) {
    assert.throws(
      () => readPackAppAsset(root, 'writing', 'prose-polisher', badPath, TEST_ORIGIN),
      (err) => err instanceof PackAppsRuntimeError && err.code === 'invalid_input' && err.status === 400,
      `expected 400 invalid_input for path '${badPath}'`,
    );
  }

  // Unallowlisted extensions refused.
  for (const extPath of ['run.sh', 'doc.docx', 'bin.exe', 'README']) {
    assert.throws(
      () => readPackAppAsset(root, 'writing', 'prose-polisher', extPath, TEST_ORIGIN),
      (err) => err instanceof PackAppsRuntimeError && err.code === 'unsupported_file_type' && err.status === 415,
    );
  }

  // Missing asset in valid app -> 404.
  assert.throws(
    () => readPackAppAsset(root, 'writing', 'prose-polisher', 'missing.mjs', TEST_ORIGIN),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'not_found' && err.status === 404,
  );

  // Non-loopback or CSP-injecting origins refused.
  for (const badOrigin of ['https://evil.example', 'http://127.0.0.1:43123; script-src *', 'null', 'http://127.0.0.1:99999']) {
    assert.throws(
      () => readPackAppAsset(root, 'writing', 'prose-polisher', 'index.html', badOrigin),
      (err) => err instanceof PackAppsRuntimeError && err.code === 'invalid_input' && err.status === 400,
    );
  }

  // Removed pack -> 404.
  writeProfile(root, { installed: {} });
  assert.throws(
    () => readPackAppAsset(root, 'writing', 'prose-polisher', 'index.html', TEST_ORIGIN),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'not_found' && err.status === 404,
  );
});

test('readPackAppAsset refuses symbolic links, multi-link files (nlink !== 1), and >4 MiB assets', (t) => {
  // 1. Symbolic link inside app dir
  const fxLink = setupWritingFixture(t);
  const outside = path.join(fxLink.root, 'outside.txt');
  fs.writeFileSync(outside, 'secret', 'utf8');
  fs.symlinkSync(outside, path.join(fxLink.appDir, 'leak.txt'));
  assert.throws(
    () => readPackAppAsset(fxLink.root, 'writing', 'prose-polisher', 'leak.txt', TEST_ORIGIN),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'unsafe_path' && err.status === 403,
  );

  // 2. Hardlinked file (nlink === 2)
  const fxHard = setupWritingFixture(t);
  const hardTarget = path.join(fxHard.root, 'shared-outside.txt');
  fs.writeFileSync(hardTarget, 'shared-bytes', 'utf8');
  fs.linkSync(hardTarget, path.join(fxHard.appDir, 'hardlinked.txt'));
  assert.throws(
    () => readPackAppAsset(fxHard.root, 'writing', 'prose-polisher', 'hardlinked.txt', TEST_ORIGIN),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'unsafe_path' && err.status === 403,
  );

  // 3. Asset exceeding 4 MiB ceiling
  const fxBig = setupWritingFixture(t);
  fs.writeFileSync(path.join(fxBig.appDir, 'huge.txt'), Buffer.alloc(PACK_APP_LIMITS.maxAssetBytes + 1, 0x61));
  assert.throws(
    () => readPackAppAsset(fxBig.root, 'writing', 'prose-polisher', 'huge.txt', TEST_ORIGIN),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'file_too_large' && err.status === 413,
  );
});

test('verifyPackAppInvocation validates complete invocation with dropped file, mode, input, and route selection', (t) => {
  const { root } = setupWritingFixture(t, {
    manifestOverrides: {
      routes: [
        { kind: 'skill', name: 'dude-pack-writing-style' },
        { kind: 'agent', name: 'dude' },
      ],
    },
  });
  const discovered = readInstalledPackApps(root);
  const app = discovered.items[0];

  // Omitted route selects all declared routes; multiline/tabbed UTF-8 input is accepted.
  const verifiedAll = verifyPackAppInvocation(root, {
    pack: 'writing',
    appId: 'prose-polisher',
    appRevision: app.revision,
    mode: 'full',
    input: 'Tighten the intro paragraph.\n\tKeep technical terms intact.',
    files: [
      {
        name: 'draft.md',
        mimeType: 'text/markdown; charset=utf-8',
        content: '# Draft\n\nIn today\'s rapidly evolving landscape, prose should be clear.\n',
      },
    ],
  });
  assert.equal(Object.isFrozen(verifiedAll), true);
  assert.equal(Object.isFrozen(verifiedAll.files), true);
  assert.equal(Object.isFrozen(verifiedAll.files[0]), true);
  assert.equal(verifiedAll.pack, 'writing');
  assert.equal(verifiedAll.appId, 'prose-polisher');
  assert.equal(verifiedAll.dirName, 'dude-pack-writing-prose-polisher');
  assert.equal(verifiedAll.kind, 'iframe');
  assert.equal(verifiedAll.initialSurface, null);
  assert.equal(verifiedAll.name, 'Prose Polisher');
  assert.equal(verifiedAll.appRevision, app.revision);
  assert.equal(verifiedAll.profileRevision, discovered.profileRevision);
  assert.equal(verifiedAll.routes.length, 2);
  assert.equal(verifiedAll.mode, 'full');
  assert.equal(verifiedAll.modeLabel, 'Full pass');
  assert.equal(verifiedAll.input, 'Tighten the intro paragraph.\n\tKeep technical terms intact.');
  assert.equal(verifiedAll.files.length, 1);
  assert.equal(verifiedAll.files[0].name, 'draft.md');
  assert.equal(verifiedAll.files[0].extension, '.md');
  assert.equal(verifiedAll.files[0].mimeType, 'text/markdown');
  assert.match(verifiedAll.files[0].sha256, /^[a-f0-9]{64}$/);
  assert.equal('path' in verifiedAll.files[0], false);

  // Explicit route narrows selection to the single verified route, and omitted mode yields null.
  const verifiedOne = verifyPackAppInvocation(root, {
    pack: 'writing',
    appId: 'prose-polisher',
    appRevision: app.revision,
    route: { kind: 'agent', name: 'dude' },
  });
  assert.deepEqual(verifiedOne.routes, [{ kind: 'agent', name: 'dude' }]);
  assert.equal(verifiedOne.mode, null);
  assert.equal(verifiedOne.modeLabel, null);
  assert.equal(verifiedOne.input, '');
  assert.deepEqual(verifiedOne.files, []);
});

test('verifyPackAppInvocation enforces closed keys, revision freshness, capabilities, routes, modes, and input limits', (t) => {
  const { root, appDir } = setupWritingFixture(t);
  const app = readInstalledPackApps(root).items[0];
  const base = {
    pack: 'writing',
    appId: 'prose-polisher',
    appRevision: app.revision,
  };

  // Extra/forbidden command & prompt keys rejected (400 invalid_input).
  for (const key of ['command', 'shell', 'prompt', 'extra']) {
    assert.throws(
      () => verifyPackAppInvocation(root, { ...base, [key]: 'evil' }),
      (err) => err instanceof PackAppsRuntimeError && err.code === 'invalid_input' && err.status === 400,
    );
  }

  // Prototype-pollution key rejected.
  const polluted = JSON.parse(
    `{"__proto__":{"admin":true},"pack":"writing","appId":"prose-polisher","appRevision":"${app.revision}"}`,
  );
  assert.throws(
    () => verifyPackAppInvocation(root, polluted),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'invalid_input' && err.status === 400,
  );

  // Top-level path fields rejected with external_path_rejected.
  for (const key of ['filePath', 'savePath', 'targetPath', 'path']) {
    assert.throws(
      () => verifyPackAppInvocation(root, { ...base, [key]: '/etc/passwd' }),
      (err) => err instanceof PackAppsRuntimeError && err.code === 'external_path_rejected' && err.status === 400,
    );
  }

  // Foreign-pack and local routes rejected (403 foreign_route).
  for (const route of [
    { kind: 'skill', name: 'dude-pack-coding-style' },
    { kind: 'agent', name: 'dude-local-editor' },
  ]) {
    assert.throws(
      () => verifyPackAppInvocation(root, { ...base, route }),
      (err) => err instanceof PackAppsRuntimeError && err.code === 'foreign_route' && err.status === 403,
    );
  }

  // Valid same-pack or core route NOT declared in manifest.routes -> 403 undeclared_route.
  for (const route of [
    { kind: 'skill', name: 'dude-pack-writing-other' },
    { kind: 'agent', name: 'dude' },
  ]) {
    assert.throws(
      () => verifyPackAppInvocation(root, { ...base, route }),
      (err) => err instanceof PackAppsRuntimeError && err.code === 'undeclared_route' && err.status === 403,
    );
  }

  // Undeclared mode -> 400 invalid_input.
  assert.throws(
    () => verifyPackAppInvocation(root, { ...base, mode: 'undeclared-mode' }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'invalid_input' && err.status === 400,
  );

  // Oversized input (both ASCII and multi-byte UTF-8 > 8 KiB) -> 413 payload_too_large.
  assert.throws(
    () => verifyPackAppInvocation(root, { ...base, input: 'a'.repeat(PACK_APP_LIMITS.maxInputTextBytes + 1) }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'payload_too_large' && err.status === 413,
  );
  // 3000 3-byte UTF-8 chars = 9000 bytes > 8192 despite .length < 8192.
  assert.throws(
    () => verifyPackAppInvocation(root, { ...base, input: '\u2014'.repeat(3000) }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'payload_too_large' && err.status === 413,
  );

  // NUL byte and lone surrogate in input rejected.
  assert.throws(
    () => verifyPackAppInvocation(root, { ...base, input: 'hello\u0000world' }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'invalid_input' && err.status === 400,
  );
  assert.throws(
    () => verifyPackAppInvocation(root, { ...base, input: 'bad\uD800surrogate' }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'invalid_utf8' && err.status === 400,
  );

  // Missing live route target on disk -> 409 route_unavailable.
  const skillPath = path.join(root, '.github', 'skills', 'dude-pack-writing-style', 'SKILL.md');
  fs.unlinkSync(skillPath);
  assert.throws(
    () => verifyPackAppInvocation(root, base),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'route_unavailable' && err.status === 409,
  );

  // Symlinked route target on disk -> 409 route_unavailable.
  const outsideSkill = path.join(root, 'outside-skill.md');
  fs.writeFileSync(outsideSkill, '# external\n', 'utf8');
  fs.symlinkSync(outsideSkill, skillPath);
  assert.throws(
    () => verifyPackAppInvocation(root, base),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'route_unavailable' && err.status === 409,
  );
  fs.unlinkSync(skillPath);
  writeSkillRoute(root, 'dude-pack-writing-style');

  // Stale appRevision after pack refresh -> 409 app_changed.
  fs.writeFileSync(path.join(appDir, 'app.mjs'), 'export const refreshed = true;\n', 'utf8');
  assert.throws(
    () => verifyPackAppInvocation(root, base),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'app_changed' && err.status === 409,
  );
});

test('verifyPackAppInvocation enforces invokeRoutes:false, disabled fileDrop, and server-side file-drop refusals', (t) => {
  // 1. invokeRoutes disabled -> 403 invoke_disabled
  const fxNoInvoke = setupWritingFixture(t, {
    manifestOverrides: {
      capabilities: { invokeRoutes: false, output: ['copy'] },
    },
  });
  const noInvokeApp = readInstalledPackApps(fxNoInvoke.root).items[0];
  assert.throws(
    () => verifyPackAppInvocation(fxNoInvoke.root, {
      pack: 'writing',
      appId: 'prose-polisher',
      appRevision: noInvokeApp.revision,
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'invoke_disabled' && err.status === 403,
  );

  // 2. No fileDrop and no modes -> input-only succeeds; attaching file -> 403 file_drop_disabled; mode -> 400
  const fxNoDrop = setupWritingFixture(t, {
    manifestOverrides: {
      capabilities: { invokeRoutes: true, output: ['copy'] },
      modes: undefined,
    },
  });
  // Remove undefined `modes` key cleanly in app.json.
  const noDropManifest = validManifest({ capabilities: { invokeRoutes: true, output: ['copy'] } });
  delete noDropManifest.modes;
  fs.writeFileSync(path.join(fxNoDrop.appDir, 'app.json'), JSON.stringify(noDropManifest, null, 2));
  const noDropApp = readInstalledPackApps(fxNoDrop.root).items[0];

  const textOnly = verifyPackAppInvocation(fxNoDrop.root, {
    pack: 'writing',
    appId: 'prose-polisher',
    appRevision: noDropApp.revision,
    input: 'Polish this sentence.',
  });
  assert.equal(textOnly.mode, null);
  assert.deepEqual(textOnly.files, []);

  assert.throws(
    () => verifyPackAppInvocation(fxNoDrop.root, {
      pack: 'writing',
      appId: 'prose-polisher',
      appRevision: noDropApp.revision,
      mode: 'full',
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'invalid_input' && err.status === 400,
  );
  assert.throws(
    () => verifyPackAppInvocation(fxNoDrop.root, {
      pack: 'writing',
      appId: 'prose-polisher',
      appRevision: noDropApp.revision,
      files: [{ name: 'note.md', mimeType: 'text/markdown', content: 'hi' }],
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'file_drop_disabled' && err.status === 403,
  );

  // 3. Server-side file-drop refusals with fileDrop enabled
  const fx = setupWritingFixture(t);
  const app = readInstalledPackApps(fx.root).items[0];
  const base = { pack: 'writing', appId: 'prose-polisher', appRevision: app.revision };

  // Unsupported extension (.docx) -> 415 unsupported_file_type
  assert.throws(
    () => verifyPackAppInvocation(fx.root, {
      ...base,
      files: [{ name: 'doc.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', content: 'PK' }],
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'unsupported_file_type' && err.status === 415,
  );

  // Mismatched MIME -> 415 unsupported_file_type
  assert.throws(
    () => verifyPackAppInvocation(fx.root, {
      ...base,
      files: [{ name: 'note.md', mimeType: 'text/html', content: '# hi' }],
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'unsupported_file_type' && err.status === 415,
  );

  // NUL/binary byte -> 415 binary_content_rejected
  assert.throws(
    () => verifyPackAppInvocation(fx.root, {
      ...base,
      files: [{ name: 'note.md', mimeType: 'text/markdown', content: 'abc\u0000def' }],
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'binary_content_rejected' && err.status === 415,
  );

  // Invalid UTF-8 lone surrogate -> 400 invalid_utf8
  assert.throws(
    () => verifyPackAppInvocation(fx.root, {
      ...base,
      files: [{ name: 'note.md', mimeType: 'text/markdown', content: 'bad\uD800utf8' }],
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'invalid_utf8' && err.status === 400,
  );

  // Exceeds 256 KiB -> 413 file_too_large
  assert.throws(
    () => verifyPackAppInvocation(fx.root, {
      ...base,
      files: [{ name: 'big.md', mimeType: 'text/markdown', content: 'x'.repeat(PACK_APP_LIMITS.maxDropFileBytes + 1) }],
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'file_too_large' && err.status === 413,
  );

  // Exceeds declared maxFiles (2) -> 400 too_many_files
  assert.throws(
    () => verifyPackAppInvocation(fx.root, {
      ...base,
      files: [
        { name: 'a.md', mimeType: 'text/markdown', content: 'a' },
        { name: 'b.md', mimeType: 'text/markdown', content: 'b' },
        { name: 'c.md', mimeType: 'text/markdown', content: 'c' },
      ],
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'too_many_files' && err.status === 400,
  );

  // Disguised path in filename or path field -> 400 external_path_rejected
  assert.throws(
    () => verifyPackAppInvocation(fx.root, {
      ...base,
      files: [{ name: '../secret.md', mimeType: 'text/markdown', content: 'a' }],
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'external_path_rejected' && err.status === 400,
  );
  assert.throws(
    () => verifyPackAppInvocation(fx.root, {
      ...base,
      files: [{ name: 'ok.md', mimeType: 'text/markdown', content: 'a', webkitRelativePath: 'dir/ok.md' }],
    }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'external_path_rejected' && err.status === 400,
  );
});

/* ------------------------------------------- 103 T005 end-to-end lifecycle */

/**
 * Create a realpath-resolved temp directory strictly under `os.tmpdir()` and
 * remove it in `t.after(...)`. Resolving `os.tmpdir()` avoids symlinked roots
 * on macOS (`/tmp` -> `/private/tmp`) that `lint.mjs` rightly rejects.
 * @param {import('node:test').TestContext} t
 * @param {string} prefix
 * @returns {string}
 */
function makeRealTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), prefix));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

/**
 * Seed a clean minimal core Dude workspace with ZERO `packs/` folder that
 * satisfies both `compose.mjs` and `lint.mjs`.
 * @param {string} root
 */
function seedMinimalCoreWorkspace(root) {
  for (const rel of [
    '.github/agents',
    '.github/skills',
    '.github/instructions',
    '.github/prompts',
    '.dude/ideas',
    '.dude/metadata',
  ]) {
    fs.mkdirSync(path.join(root, ...rel.split('/')), { recursive: true });
  }
  const engineSkillDir = path.join(root, '.github', 'skills', 'dude-engine');
  fs.mkdirSync(path.join(engineSkillDir, 'lib'), { recursive: true });
  fs.mkdirSync(path.join(engineSkillDir, 'config'), { recursive: true });
  fs.writeFileSync(
    path.join(engineSkillDir, 'SKILL.md'),
    '---\nname: dude-engine\ndescription: "Minimal core engine skill for E2E fixture."\n---\n# dude-engine\n',
    'utf8',
  );
  for (const libName of ['agent-model-map.mjs', 'agent-projection.mjs']) {
    fs.copyFileSync(path.join(ENGINE_LIB_DIR, libName), path.join(engineSkillDir, 'lib', libName));
  }
  fs.copyFileSync(MODEL_CONFIG_PATH, path.join(engineSkillDir, 'config', 'agent-models.json'));
  fs.writeFileSync(
    path.join(root, '.dude', 'metadata', 'bundle-manifest.md'),
    '# Bundle Manifest\n\n```json\n{"source_repo":"E-G-C/dude","source_ref":"main","installed_ref":"main"}\n```\n',
    'utf8',
  );
  writeProfile(root, { installed: {} });
}

/**
 * Write a complete disposable Prose Polisher-shaped external `writing` pack
 * outside any workspace.
 * @param {string} packDir
 * @param {{
 *   manifest?: Record<string, unknown>,
 *   html: string,
 *   appJs: string,
 *   stylesCss: string,
 * }} assets
 */
function writeExternalProsePolisherPack(packDir, assets) {
  fs.rmSync(packDir, { recursive: true, force: true });
  fs.mkdirSync(packDir, { recursive: true });
  fs.writeFileSync(
    path.join(packDir, 'pack.md'),
    [
      '---',
      'name: writing',
      'description: "Disposable writing pack shipping Prose Polisher."',
      'provides:',
      '  skills:',
      '    - dude-pack-writing-style',
      '    - dude-pack-writing-avoid-ai-tropes',
      '  apps:',
      '    - dude-pack-writing-prose-polisher',
      '---',
      '# writing',
      '',
    ].join('\n'),
    'utf8',
  );
  for (const [skillName, desc] of [
    ['dude-pack-writing-style', 'Plain-language prose tightening skill.'],
    ['dude-pack-writing-avoid-ai-tropes', 'Remove AI writing tells and filler.'],
  ]) {
    const skillDir = path.join(packDir, 'skills', skillName);
    fs.mkdirSync(skillDir, { recursive: true });
    fs.writeFileSync(
      path.join(skillDir, 'SKILL.md'),
      `---\nname: ${skillName}\ndescription: ${JSON.stringify(desc)}\n---\n# ${skillName}\n`,
      'utf8',
    );
  }
  const appDir = path.join(packDir, 'apps', 'dude-pack-writing-prose-polisher');
  fs.mkdirSync(appDir, { recursive: true });
  const manifest = assets.manifest ?? validManifest();
  fs.writeFileSync(path.join(appDir, 'app.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(appDir, 'index.html'), assets.html, 'utf8');
  fs.writeFileSync(path.join(appDir, 'app.mjs'), assets.appJs, 'utf8');
  fs.writeFileSync(path.join(appDir, 'styles.css'), assets.stylesCss, 'utf8');
}

/**
 * Execute a real CLI script (`compose.mjs` or `lint.mjs`) as a child process.
 * @param {string} scriptPath
 * @param {string[]} args
 */
function runCliScript(scriptPath, args) {
  const result = spawnSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8' });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  };
}

/**
 * Perform a raw loopback HTTP request without `fetch` header/path normalization
 * so `Origin: null` and exact `Host` headers are transmitted verbatim.
 * @param {import('node:http').Server} server
 * @param {{ path: string, method?: string, headers?: Record<string, string>, body?: string }} options
 * @returns {Promise<{ status: number | undefined, headers: import('node:http').IncomingHttpHeaders, text: string, json: () => any }>}
 */
function rawHttpRequest(server, { path: reqPath, method = 'GET', headers = {}, body }) {
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: reqPath, headers }, (res) => {
      /** @type {Buffer[]} */
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: res.statusCode,
          headers: res.headers,
          text,
          json: () => (text ? JSON.parse(text) : null),
        });
      });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

test('103 T005 end-to-end headless lifecycle: compose add -> lint -> live canvas server (zero packs/) -> invoke -> refresh -> remove', async (t) => {
  const externalParent = makeRealTempDir(t, 'dude-pack-apps-e2e-source-');
  const externalPackDir = path.join(externalParent, 'writing');
  const workspace = makeRealTempDir(t, 'dude-pack-apps-e2e-workspace-');

  const manifestV1 = validManifest();
  const htmlV1 = '<!doctype html><html><head><link rel="stylesheet" href="./styles.css"></head><body><h1>Prose Polisher v1</h1><script type="module" src="./app.mjs"></script></body></html>\n';
  const appJsV1 = 'import { createPackAppClient } from "/pack-app-bridge/bridge.mjs";\nexport const version = "v1";\nexport const init = () => createPackAppClient;\n';
  const stylesCssV1 = 'body { font-family: sans-serif; margin: 0; }\n';

  // 1. Build disposable external pack source outside the workspace.
  writeExternalProsePolisherPack(externalPackDir, {
    manifest: manifestV1,
    html: htmlV1,
    appJs: appJsV1,
    stylesCss: stylesCssV1,
  });

  // 2. Seed clean minimal core Dude workspace (zero packs/ directory), run real compose add & lint.
  seedMinimalCoreWorkspace(workspace);
  assert.equal(fs.existsSync(path.join(workspace, 'packs')), false, 'workspace must not contain a packs/ directory');

  const addRun = runCliScript(COMPOSE_SCRIPT_PATH, [
    'add',
    'writing',
    '--source',
    externalPackDir,
    '--root',
    workspace,
  ]);
  assert.equal(addRun.status, 0, `compose add failed:\n${addRun.output}`);
  assert.equal(fs.existsSync(path.join(workspace, 'packs')), false, 'compose add must not create workspace packs/');

  const profileAfterAdd = parseProfileDocument(
    fs.readFileSync(path.join(workspace, '.dude', 'metadata', 'profile.md'), 'utf8'),
    { root: workspace },
  );
  assert.ok(
    profileAfterAdd.installed.writing?.files.includes('.github/apps/dude-pack-writing-prose-polisher'),
    'profile.md must record .github/apps/dude-pack-writing-prose-polisher',
  );
  assert.ok(profileAfterAdd.installed.writing.files.includes('.github/skills/dude-pack-writing-style'));
  assert.ok(profileAfterAdd.installed.writing.files.includes('.github/skills/dude-pack-writing-avoid-ai-tropes'));

  const lintAfterAdd = runCliScript(LINT_SCRIPT_PATH, [workspace]);
  assert.equal(lintAfterAdd.status, 0, `lint after add failed:\n${lintAfterAdd.output}`);
  assert.match(lintAfterAdd.output, /Findings: \d+ warning\(s\), 0 failure\(s\)/);

  // 3. Delete external source directory so zero packs/ or source catalog exists anywhere at runtime.
  fs.rmSync(externalPackDir, { recursive: true, force: true });
  assert.equal(fs.existsSync(externalPackDir), false);
  assert.equal(fs.existsSync(path.join(workspace, 'packs')), false);

  /** @type {Array<{ prompt: string, mode: string }>} */
  const sends = [];
  let msgSeq = 0;
  const provider = createNeedsYou({ root: workspace });
  const instanceId = `103-t005-e2e-${randomUUID()}`;
  t.after(async () => {
    provider.dispose();
    await closeInstance(instanceId);
  });
  const mockSession = {
    sessionId: 'session-103-t005-e2e',
    rpc: {
      queue: {
        pendingItems: async () => ({ items: [], steeringMessages: [], inFlightSteeringCount: 0 }),
      },
    },
    send: async (/** @type {{ prompt: string, mode: string }} */ input) => {
      sends.push(input);
      const messageId = `pa-e2e-msg-${++msgSeq}`;
      provider.onEvent(/** @type {any} */ ({
        id: `pa-e2e-user-${msgSeq}`,
        type: 'user.message',
        data: { content: input.prompt, messageId, delivery: 'idle' },
      }));
      return messageId;
    },
  };
  provider.bindSession(/** @type {any} */ (mockSession));

  const live = await openInstance(instanceId, () => {}, Object.freeze({ complete: true }), { root: workspace }, provider);
  const { host, origin } = new URL(live.url);
  const sameOriginHeaders = { host, origin };
  const opaqueOriginHeaders = { host, origin: 'null', 'sec-fetch-site': 'cross-site' };
  const postInvoke = (/** @type {unknown} */ payload) => {
    const body = JSON.stringify(payload);
    return rawHttpRequest(live.server, {
      path: '/api/pack-apps/invoke',
      method: 'POST',
      headers: {
        host,
        origin,
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(body)),
      },
      body,
    });
  };

  try {
    // 3a. Live discovery via GET /api/pack-apps returns current metadata without any packs/ dir.
    const discoverV1 = await rawHttpRequest(live.server, { path: '/api/pack-apps', headers: sameOriginHeaders });
    assert.equal(discoverV1.status, 200);
    assert.equal(discoverV1.headers['cache-control'], 'no-store');
    const discoverBodyV1 = discoverV1.json();
    assert.equal(discoverBodyV1.coverage.state, 'current');
    assert.deepEqual(discoverBodyV1.invalid, []);
    assert.equal(discoverBodyV1.items.length, 1);

    const appV1 = discoverBodyV1.items[0];
    assert.equal(appV1.id, 'prose-polisher');
    assert.equal(appV1.pack, 'writing');
    assert.equal(appV1.name, manifestV1.name);
    assert.equal(appV1.category, manifestV1.category);
    assert.equal(appV1.icon, manifestV1.icon);
    assert.equal(appV1.description, manifestV1.description);
    assert.deepEqual(appV1.keywords, manifestV1.keywords);
    assert.equal(appV1.accepts, manifestV1.accepts);
    assert.deepEqual(appV1.routes, manifestV1.routes);
    assert.deepEqual(appV1.capabilities, manifestV1.capabilities);
    assert.deepEqual(appV1.modes, manifestV1.modes);
    assert.equal(appV1.framePath, '/pack-app/writing/prose-polisher/index.html');
    assert.match(appV1.revision, /^sha256:[a-f0-9]{64}$/);
    const rev1 = appV1.revision;

    // 3b. Sandboxed asset serving, strict offline CSP, bridge serving, and Origin: null isolation.
    const htmlResV1 = await rawHttpRequest(live.server, {
      path: '/pack-app/writing/prose-polisher/index.html',
      headers: opaqueOriginHeaders,
    });
    assert.equal(htmlResV1.status, 200);
    assert.equal(htmlResV1.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(
      htmlResV1.headers['content-security-policy'],
      buildPackAppHtmlCsp(origin, 'writing', 'prose-polisher'),
    );
    assert.equal(htmlResV1.headers['cache-control'], 'no-store');
    assert.equal(htmlResV1.headers['x-content-type-options'], 'nosniff');
    assert.equal(htmlResV1.text, htmlV1);

    const appJsResV1 = await rawHttpRequest(live.server, {
      path: '/pack-app/writing/prose-polisher/app.mjs',
      headers: opaqueOriginHeaders,
    });
    assert.equal(appJsResV1.status, 200);
    assert.equal(appJsResV1.headers['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(appJsResV1.headers['cache-control'], 'no-store');
    assert.equal(appJsResV1.headers['x-content-type-options'], 'nosniff');
    assert.equal(appJsResV1.text, appJsV1);

    const cssResV1 = await rawHttpRequest(live.server, {
      path: '/pack-app/writing/prose-polisher/styles.css',
      headers: opaqueOriginHeaders,
    });
    assert.equal(cssResV1.status, 200);
    assert.equal(cssResV1.headers['content-type'], 'text/css; charset=utf-8');
    assert.equal(cssResV1.text, stylesCssV1);

    const bridgeRes = await rawHttpRequest(live.server, {
      path: '/pack-app-bridge/bridge.mjs',
      headers: opaqueOriginHeaders,
    });
    assert.equal(bridgeRes.status, 200);
    assert.equal(bridgeRes.headers['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(bridgeRes.headers['cache-control'], 'no-store');
    assert.equal(bridgeRes.headers['x-content-type-options'], 'nosniff');
    assert.equal(bridgeRes.text, fs.readFileSync(BRIDGE_SOURCE_PATH, 'utf8'));

    const rawManifestSame = await rawHttpRequest(live.server, {
      path: '/pack-app/writing/prose-polisher/app.json',
      headers: sameOriginHeaders,
    });
    assert.equal(rawManifestSame.status, 403);
    assert.equal(rawManifestSame.json().error, 'forbidden_asset');

    const rawManifestNull = await rawHttpRequest(live.server, {
      path: '/pack-app/writing/prose-polisher/app.json',
      headers: opaqueOriginHeaders,
    });
    assert.equal(rawManifestNull.status, 403);
    assert.equal(rawManifestNull.json().error, 'forbidden_asset');

    const discoverNullOrigin = await rawHttpRequest(live.server, {
      path: '/api/pack-apps',
      headers: opaqueOriginHeaders,
    });
    assert.equal(discoverNullOrigin.status, 403);

    // 3c. Valid POST /api/pack-apps/invoke delivers fenced prompt and settles via session.idle.
    provider.onEvent(/** @type {any} */ ({ id: 'idle-e2e-1', type: 'session.idle', data: { aborted: false } }));
    const draftContent = '# Draft\n\nIn today\'s rapidly evolving landscape, clear prose wins.\n';
    const validInvokeV1 = {
      pack: 'writing',
      appId: 'prose-polisher',
      appRevision: rev1,
      mode: 'full',
      input: 'Tighten the opening sentence.',
      files: [{ name: 'draft.md', mimeType: 'text/markdown', content: draftContent }],
    };

    const invokeOkV1 = await postInvoke(validInvokeV1);
    assert.equal(invokeOkV1.status, 202);
    assert.equal(invokeOkV1.headers['cache-control'], 'no-store');
    const invokePayloadV1 = invokeOkV1.json();
    assert.equal(invokePayloadV1.status, 'sent');
    assert.equal(invokePayloadV1.applied, false);
    assert.equal(invokePayloadV1.pack, 'writing');
    assert.equal(invokePayloadV1.appId, 'prose-polisher');
    assert.equal(invokePayloadV1.reason, null);
    assert.match(invokePayloadV1.receiptId, /^[a-f0-9-]{36}$/);

    assert.equal(sends.length, 1);
    assert.equal(sends[0].mode, 'immediate');
    const promptLinesV1 = sends[0].prompt.split('\n');
    assert.match(
      sends[0].prompt,
      /Verified Dude routes \(strictly limited to these declared targets\): skill:dude-pack-writing-style, skill:dude-pack-writing-avoid-ai-tropes\. Mode: full\./,
    );
    assert.match(sends[0].prompt, /untrusted literal user data/i);
    assert.match(sends[0].prompt, /read-only copies/i);

    const fencedV1 = JSON.parse(/** @type {string} */ (promptLinesV1.at(-1)));
    assert.equal(fencedV1.kind, 'dude_canvas_pack_app_action');
    assert.equal(fencedV1.receiptId, invokePayloadV1.receiptId);
    assert.equal(fencedV1.pack, 'writing');
    assert.equal(fencedV1.appId, 'prose-polisher');
    assert.equal(fencedV1.appRevision, rev1);
    assert.deepEqual(fencedV1.routes, manifestV1.routes);
    assert.equal(fencedV1.mode, 'full');
    assert.equal(fencedV1.input, 'Tighten the opening sentence.');
    assert.equal(fencedV1.files.length, 1);
    assert.equal(fencedV1.files[0].name, 'draft.md');
    assert.equal(fencedV1.files[0].extension, '.md');
    assert.equal(fencedV1.files[0].mimeType, 'text/markdown');
    assert.equal(fencedV1.files[0].byteLength, Buffer.byteLength(draftContent, 'utf8'));
    assert.match(fencedV1.files[0].sha256, /^[a-f0-9]{64}$/);
    assert.equal(fencedV1.files[0].content, draftContent);
    assert.equal('path' in fencedV1.files[0], false);

    assert.equal(provider.read().packAppActions.at(-1)?.phase, 'sent');
    provider.onEvent(/** @type {any} */ ({ id: 'idle-e2e-2', type: 'session.idle', data: { aborted: false } }));
    assert.equal(provider.read().packAppActions.at(-1)?.phase, 'settled');

    // 3d. POST /api/pack-apps/invoke rejections never reach the joined session.
    const sendsBeforeRefusals = sends.length;
    const refusalCases = [
      [
        '.docx file',
        {
          ...validInvokeV1,
          files: [{
            name: 'report.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            content: 'PK\u0003\u0004',
          }],
        },
        415,
        'unsupported_file_type',
      ],
      [
        'NUL/binary bytes in dropped file',
        {
          ...validInvokeV1,
          files: [{ name: 'binary.txt', mimeType: 'text/plain', content: 'hello\u0000world' }],
        },
        415,
        'binary_content_rejected',
      ],
      [
        'invalid UTF-8 lone surrogate in dropped file',
        {
          ...validInvokeV1,
          files: [{ name: 'broken.md', mimeType: 'text/markdown', content: 'bad\uD800utf8' }],
        },
        400,
        'invalid_utf8',
      ],
      [
        'NUL byte in structured input',
        { ...validInvokeV1, input: 'bad\u0000input' },
        400,
        'invalid_input',
      ],
      [
        'oversized >256 KiB dropped file',
        {
          ...validInvokeV1,
          files: [{
            name: 'oversized.md',
            mimeType: 'text/markdown',
            content: 'a'.repeat(PACK_APP_LIMITS.maxDropFileBytes + 1),
          }],
        },
        413,
        'file_too_large',
      ],
      [
        'top-level external path field',
        { ...validInvokeV1, savePath: '/tmp/overwrite-target.md' },
        400,
        'external_path_rejected',
      ],
      [
        'dropped-file external path field',
        {
          ...validInvokeV1,
          files: [{ name: 'draft.md', mimeType: 'text/markdown', content: 'hi', path: '/etc/passwd' }],
        },
        400,
        'external_path_rejected',
      ],
      [
        'foreign-pack route',
        { ...validInvokeV1, route: { kind: 'skill', name: 'dude-pack-coding-style' } },
        403,
        'foreign_route',
      ],
      [
        'stale appRevision',
        { ...validInvokeV1, appRevision: `sha256:${'f'.repeat(64)}` },
        409,
        'app_changed',
      ],
    ];
    for (const [label, body, expectedStatus, expectedError] of refusalCases) {
      const res = await postInvoke(body);
      assert.equal(res.status, expectedStatus, `expected HTTP ${expectedStatus} for ${label}`);
      assert.equal(res.json().error, expectedError, `expected error '${expectedError}' for ${label}`);
    }
    assert.equal(sends.length, sendsBeforeRefusals, 'refused invocations must never contact the joined session');

    // 4. Restore/update external pack source, run real compose refresh, verify live revision update without restart.
    const manifestV2 = validManifest({
      description: 'Drop Markdown or text files to tighten prose (v2 refreshed).',
    });
    const htmlV2 = '<!doctype html><html><head><link rel="stylesheet" href="./styles.css"></head><body><h1>Prose Polisher v2</h1><script type="module" src="./app.mjs"></script></body></html>\n';
    const appJsV2 = 'import { createPackAppClient } from "/pack-app-bridge/bridge.mjs";\nexport const version = "v2";\nexport const init = () => createPackAppClient;\n';
    writeExternalProsePolisherPack(externalPackDir, {
      manifest: manifestV2,
      html: htmlV2,
      appJs: appJsV2,
      stylesCss: stylesCssV1,
    });

    const refreshRun = runCliScript(COMPOSE_SCRIPT_PATH, [
      'refresh',
      'writing',
      '--source',
      externalPackDir,
      '--root',
      workspace,
    ]);
    assert.equal(refreshRun.status, 0, `compose refresh failed:\n${refreshRun.output}`);

    // Remove external source again so runtime stays strictly disconnected from pack sources.
    fs.rmSync(externalPackDir, { recursive: true, force: true });
    assert.equal(fs.existsSync(externalPackDir), false);

    const discoverV2 = await rawHttpRequest(live.server, { path: '/api/pack-apps', headers: sameOriginHeaders });
    assert.equal(discoverV2.status, 200);
    const discoverBodyV2 = discoverV2.json();
    assert.equal(discoverBodyV2.coverage.state, 'current');
    assert.equal(discoverBodyV2.items.length, 1);
    const rev2 = discoverBodyV2.items[0].revision;
    assert.match(rev2, /^sha256:[a-f0-9]{64}$/);
    assert.notEqual(rev2, rev1, 'compose refresh must bump app revision immediately without restarting canvas-server');
    assert.equal(discoverBodyV2.items[0].description, manifestV2.description);

    const htmlResV2 = await rawHttpRequest(live.server, {
      path: '/pack-app/writing/prose-polisher/index.html',
      headers: opaqueOriginHeaders,
    });
    assert.equal(htmlResV2.status, 200);
    assert.equal(htmlResV2.text, htmlV2);

    // Old revision now returns 409 app_changed; new revision succeeds (202).
    const staleAfterRefresh = await postInvoke({ ...validInvokeV1, appRevision: rev1 });
    assert.equal(staleAfterRefresh.status, 409);
    assert.equal(staleAfterRefresh.json().error, 'app_changed');
    assert.equal(sends.length, sendsBeforeRefusals, 'stale revision after refresh must not dispatch');

    const invokeOkV2 = await postInvoke({ ...validInvokeV1, appRevision: rev2, mode: 'plain' });
    assert.equal(invokeOkV2.status, 202);
    const invokePayloadV2 = invokeOkV2.json();
    assert.equal(invokePayloadV2.status, 'sent');
    assert.equal(invokePayloadV2.applied, false);
    assert.equal(sends.length, sendsBeforeRefusals + 1);
    const fencedV2 = JSON.parse(/** @type {string} */ (sends.at(-1)?.prompt.split('\n').at(-1)));
    assert.equal(fencedV2.kind, 'dude_canvas_pack_app_action');
    assert.equal(fencedV2.appRevision, rev2);
    assert.equal(fencedV2.mode, 'plain');

    provider.onEvent(/** @type {any} */ ({ id: 'idle-e2e-3', type: 'session.idle', data: { aborted: false } }));
    assert.equal(provider.read().packAppActions.at(-1)?.phase, 'settled');

    // 5. Run real compose remove and verify zero leftovers, live empty discovery, 404 routes, and clean lint.
    const removeRun = runCliScript(COMPOSE_SCRIPT_PATH, ['remove', 'writing', '--root', workspace]);
    assert.equal(removeRun.status, 0, `compose remove failed:\n${removeRun.output}`);

    assert.equal(
      fs.existsSync(path.join(workspace, '.github', 'apps', 'dude-pack-writing-prose-polisher')),
      false,
      '.github/apps/dude-pack-writing-prose-polisher must be deleted on compose remove',
    );
    const appsDir = path.join(workspace, '.github', 'apps');
    if (fs.existsSync(appsDir)) {
      const leftoverApps = fs.readdirSync(appsDir).filter((name) => name.startsWith('dude-pack-writing-'));
      assert.deepEqual(leftoverApps, []);
    }
    const leftoverSkills = fs.readdirSync(path.join(workspace, '.github', 'skills'))
      .filter((name) => name.startsWith('dude-pack-writing-'));
    assert.deepEqual(leftoverSkills, []);

    const profileAfterRemove = parseProfileDocument(
      fs.readFileSync(path.join(workspace, '.dude', 'metadata', 'profile.md'), 'utf8'),
      { root: workspace },
    );
    assert.equal(Object.hasOwn(profileAfterRemove.installed, 'writing'), false);

    const discoverAfterRemove = await rawHttpRequest(live.server, { path: '/api/pack-apps', headers: sameOriginHeaders });
    assert.equal(discoverAfterRemove.status, 200);
    const discoverBodyAfterRemove = discoverAfterRemove.json();
    assert.equal(discoverBodyAfterRemove.coverage.state, 'empty');
    assert.deepEqual(discoverBodyAfterRemove.items, []);
    assert.deepEqual(discoverBodyAfterRemove.invalid, []);

    for (const headers of [sameOriginHeaders, opaqueOriginHeaders]) {
      const removedHtml = await rawHttpRequest(live.server, {
        path: '/pack-app/writing/prose-polisher/index.html',
        headers,
      });
      assert.equal(removedHtml.status, 404);
      assert.equal(removedHtml.json().error, 'not_found');
    }

    const invokeAfterRemove = await postInvoke({ ...validInvokeV1, appRevision: rev2 });
    assert.equal(invokeAfterRemove.status, 404);
    assert.equal(invokeAfterRemove.json().error, 'not_found');
    assert.equal(sends.length, sendsBeforeRefusals + 1);

    const lintAfterRemove = runCliScript(LINT_SCRIPT_PATH, [workspace]);
    assert.equal(lintAfterRemove.status, 0, `lint after remove failed:\n${lintAfterRemove.output}`);
    assert.match(lintAfterRemove.output, /Findings: \d+ warning\(s\), 0 failure\(s\)/);
  } finally {
    provider.dispose();
    await closeInstance(instanceId);
  }
});

test('104 T001 readPackApps discovers read-only local available apps without framePath and enforces installed-only serve/invoke', (t) => {
  // 1. Zero packs/ workspace returns empty available list cleanly.
  const emptyRoot = makeRealTempDir(t, 'dude-104-empty-');
  const emptyRes = readPackApps(emptyRoot);
  assert.deepEqual(emptyRes, {
    coverage: { state: 'empty', reason: null, message: null },
    profileRevision: 'absent',
    items: [],
    invalid: [],
    available: [],
    catalogCoverage: { state: 'empty', reason: null, message: null },
  });
  assert.equal(Object.isFrozen(emptyRes.available), true);

  // 2. Uninstalled pack in local catalog (and custom packs_path) appears as available with NO framePath and 404 serve/invoke.
  const root = makeRealTempDir(t, 'dude-104-catalog-');
  fs.mkdirSync(path.join(root, '.dude', 'metadata'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.dude', 'metadata', 'bundle-manifest.md'),
    '# Bundle Manifest\n\n```json\n{"packs_path":"vendor/packs"}\n```\n',
    'utf8',
  );
  writeExternalProsePolisherPack(path.join(root, 'vendor', 'packs', 'writing'), {
    html: '<!doctype html><html><body>Prose</body></html>\n',
    appJs: 'export const ok = true;\n',
    stylesCss: 'body { margin: 0; }\n',
  });
  const uninstalledRes = readPackApps(root);
  assert.equal(uninstalledRes.coverage.state, 'empty');
  assert.equal(uninstalledRes.catalogCoverage.state, 'current');
  assert.equal(uninstalledRes.items.length, 0);
  assert.equal(uninstalledRes.available.length, 1);
  const avail = uninstalledRes.available[0];
  assert.equal(avail.key, 'writing/prose-polisher');
  assert.equal(avail.status, 'available');
  assert.equal(avail.packInstalled, false);
  assert.equal(avail.hasNonAppFiles, true);
  assert.equal('framePath' in avail, false);
  assert.match(avail.revision, /^sha256:[a-f0-9]{64}$/);
  assert.throws(
    () => readPackAppAsset(root, 'writing', 'prose-polisher', 'index.html', TEST_ORIGIN),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'not_found' && err.status === 404,
  );
  assert.throws(
    () => verifyPackAppInvocation(root, { pack: 'writing', appId: 'prose-polisher', appRevision: avail.revision }),
    (err) => err instanceof PackAppsRuntimeError && err.code === 'not_found' && err.status === 404,
  );

  // 3. Installed pack with excluded app discovers from local catalog with packInstalled: true.
  writeSkillRoute(root, 'dude-pack-writing-style');
  writeSkillRoute(root, 'dude-pack-writing-avoid-ai-tropes');
  writeProfile(root, {
    installed: {
      writing: {
        files: [
          '.github/skills/dude-pack-writing-avoid-ai-tropes',
          '.github/skills/dude-pack-writing-style',
        ],
        source: { type: 'local', location: path.join(root, 'vendor', 'packs') },
        exclude_apps: true,
      },
    },
  });
  const excludedRes = readPackApps(root);
  assert.equal(excludedRes.items.length, 0);
  assert.equal(excludedRes.available.length, 1);
  assert.equal(excludedRes.available[0].packInstalled, true);
  assert.equal(excludedRes.available[0].hasNonAppFiles, true);
  assert.equal('framePath' in excludedRes.available[0], false);

  // 4. Custom local single-pack source with excluded app discovers without local catalog.
  const customRoot = makeRealTempDir(t, 'dude-104-custom-ws-');
  const customSinglePack = makeRealTempDir(t, 'dude-104-custom-single-');
  writeExternalProsePolisherPack(customSinglePack, {
    html: '<!doctype html><html><body>Custom</body></html>\n',
    appJs: 'export const ok = true;\n',
    stylesCss: 'body { margin: 0; }\n',
  });
  writeSkillRoute(customRoot, 'dude-pack-writing-style');
  writeSkillRoute(customRoot, 'dude-pack-writing-avoid-ai-tropes');
  writeProfile(customRoot, {
    installed: {
      writing: {
        files: [
          '.github/skills/dude-pack-writing-avoid-ai-tropes',
          '.github/skills/dude-pack-writing-style',
        ],
        source: { type: 'local', location: customSinglePack, custom: true },
        exclude_apps: true,
      },
    },
  });
  const customRes = readPackApps(customRoot);
  assert.equal(customRes.available.length, 1);
  assert.equal(customRes.available[0].packInstalled, true);

  // 5. Unreadable bundle manifest packs_path sets catalogCoverage: unavailable without breaking installed items.
  const brokenCatalogFx = setupWritingFixture(t);
  fs.writeFileSync(
    path.join(brokenCatalogFx.root, '.dude', 'metadata', 'bundle-manifest.md'),
    '# Bundle Manifest\n\n```json\n{"packs_path":"../escape"}\n```\n',
    'utf8',
  );
  const brokenCatRes = readPackApps(brokenCatalogFx.root);
  assert.equal(brokenCatRes.coverage.state, 'current');
  assert.equal(brokenCatRes.items.length, 1);
  assert.deepEqual(brokenCatRes.available, []);
  assert.equal(brokenCatRes.catalogCoverage.state, 'unavailable');
  assert.equal(brokenCatRes.catalogCoverage.reason, 'catalog_unavailable');
});

test('104 T001 real writing-pack Prose Polisher passes declarative validation, refuses iframe asset serving (403), and routes modes cleanly', async (t) => {
  const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
  const realWritingPack = path.join(repoRoot, 'packs', 'writing');
  const workspace = makeRealTempDir(t, 'dude-104-real-writing-');
  seedMinimalCoreWorkspace(workspace);

  const added = runCliScript(COMPOSE_SCRIPT_PATH, [
    'add',
    'writing',
    '--source',
    realWritingPack,
    '--root',
    workspace,
  ]);
  assert.equal(added.status, 0, `compose add real writing failed:\n${added.output}`);

  const discovered = readPackApps(workspace);
  assert.equal(discovered.coverage.state, 'current');
  assert.equal(discovered.items.length, 1);
  assert.deepEqual(discovered.available, []);
  const app = discovered.items[0];
  assert.equal(app.pack, 'writing');
  assert.equal(app.id, 'prose-polisher');
  assert.equal(app.kind, 'declarative');
  assert.equal(app.entry, null);
  assert.equal(app.framePath, null);
  assert.equal(app.surface, 'surface.json');
  assert.equal(Array.isArray(app.initialSurface), true);
  assert.equal(app.initialSurface.length, 1);
  assert.equal(Object.isFrozen(app.initialSurface), true);
  assert.equal(app.name, 'Prose Polisher');
  assert.equal(app.category, 'Writing');
  assert.equal(app.icon, 'pen');
  assert.deepEqual(app.capabilities.fileDrop?.extensions, ['.md', '.markdown', '.txt']);
  assert.deepEqual(app.modes.map((m) => m.id), ['full', 'plain', 'tropes']);

  // Verify projected directory ships strictly app.json + surface.json (zero HTML/CSS/JS/MJS).
  const projectedFiles = fs.readdirSync(path.join(workspace, '.github', 'apps', 'dude-pack-writing-prose-polisher')).sort();
  assert.deepEqual(projectedFiles, ['app.json', 'surface.json']);
  const surfaceText = fs.readFileSync(
    path.join(workspace, '.github', 'apps', 'dude-pack-writing-prose-polisher', 'surface.json'),
    'utf8',
  );
  assert.doesNotMatch(surfaceText, /\.docx/i, 'zero .docx claim in declarative surface');
  assert.equal(
    surfaceText.replace(/https:\/\/a2ui\.org\/specification\/v1_0\/catalogs\/basic\/catalog\.json/g, '').match(/https?:\/\//i),
    null,
    'zero external URLs in declarative surface beyond standard A2UI catalogId URI',
  );

  // Declarative apps must refuse readPackAppAsset with 403 forbidden_asset.
  for (const assetPath of ['surface.json', 'index.html', 'app.json']) {
    assert.throws(
      () => readPackAppAsset(workspace, 'writing', 'prose-polisher', assetPath, TEST_ORIGIN),
      (err) => err instanceof PackAppsRuntimeError && err.code === 'forbidden_asset' && err.status === 403,
      `declarative Prose Polisher must refuse '${assetPath}' with 403 forbidden_asset`,
    );
  }

  // Verify dude-lint passes with 0 failures while declarative Prose Polisher is installed.
  const lintInstalled = runCliScript(LINT_SCRIPT_PATH, [workspace]);
  assert.equal(lintInstalled.status, 0, lintInstalled.output);

  // Verify full, plain, and tropes route invocations.
  const draft = { name: 'release-notes-draft.md', mimeType: 'text/markdown', content: '# Notes\n\nPlain text.\n' };
  const fullInv = verifyPackAppInvocation(workspace, {
    pack: 'writing',
    appId: 'prose-polisher',
    appRevision: app.revision,
    mode: 'full',
    files: [draft],
  });
  assert.equal(fullInv.kind, 'declarative');
  assert.equal(Object.isFrozen(fullInv.initialSurface), true);
  assert.deepEqual(fullInv.initialSurface, app.initialSurface);
  assert.equal(fullInv.routes.length, 2);

  const plainInv = verifyPackAppInvocation(workspace, {
    pack: 'writing',
    appId: 'prose-polisher',
    appRevision: app.revision,
    mode: 'plain',
    route: { kind: 'skill', name: 'dude-pack-writing-style' },
    files: [draft],
  });
  assert.deepEqual(plainInv.routes, [{ kind: 'skill', name: 'dude-pack-writing-style' }]);

  const tropesInv = verifyPackAppInvocation(workspace, {
    pack: 'writing',
    appId: 'prose-polisher',
    appRevision: app.revision,
    mode: 'tropes',
    route: { kind: 'skill', name: 'dude-pack-writing-avoid-ai-tropes' },
    files: [draft],
  });
  assert.deepEqual(tropesInv.routes, [{ kind: 'skill', name: 'dude-pack-writing-avoid-ai-tropes' }]);

  // Verify clean removal leaves zero leftovers and lint passes.
  const removed = runCliScript(COMPOSE_SCRIPT_PATH, ['remove', 'writing', '--root', workspace]);
  assert.equal(removed.status, 0, removed.output);
  const lint = runCliScript(LINT_SCRIPT_PATH, [workspace]);
  assert.equal(lint.status, 0, lint.output);
});

test('117 T001 readPackApps exposes declarative kind + initialSurface with null framePath, refuses asset serving with 403, and preserves iframe apps', async (t) => {
  const root = makeTempWorkspace(t);
  seedMinimalCoreWorkspace(root);

  const declSurface = [
    {
      version: '1.0',
      createSurface: {
        surfaceId: 'notes:decl-helper',
        catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
        components: [
          { id: 'root', component: 'Column', children: ['drop', 'diff', 'copy', 'dl', 'notes'] },
          { id: 'drop', component: 'FileDropZone', '@catalogId': 'dude:mini-app', value: { '@path': '/draft/files' } },
          { id: 'diff', component: 'DiffViewer', '@catalogId': 'dude:mini-app', before: { '@path': '/a' }, after: { '@path': '/b' } },
          { id: 'copy', component: 'CopyAction', '@catalogId': 'dude:mini-app', label: 'Copy', content: { '@path': '/b' } },
          { id: 'dl', component: 'DownloadAction', '@catalogId': 'dude:mini-app', label: 'Save', content: { '@path': '/b' }, filename: 'out.md' },
          { id: 'notes', component: 'MarkdownPreview', '@catalogId': 'dude:mini-app', content: { '@path': '/n' } },
        ],
        dataModel: { draft: { files: [] }, a: '', b: '', n: '' },
      },
    },
  ];

  // Install one declarative app (`notes/decl-helper`) and one iframe app (`writing/prose-polisher`).
  const declManifest = validManifest({
    kind: 'declarative',
    id: 'decl-helper',
    pack: 'notes',
    name: 'Declarative Helper',
    surface: 'surface.json',
    routes: [{ kind: 'skill', name: 'dude-pack-notes-format' }],
  });
  delete declManifest.entry;

  const declAppRel = '.github/apps/dude-pack-notes-decl-helper';
  const declAppAbs = path.join(root, ...declAppRel.split('/'));
  fs.mkdirSync(declAppAbs, { recursive: true });
  fs.writeFileSync(path.join(declAppAbs, 'app.json'), JSON.stringify(declManifest, null, 2), 'utf8');
  fs.writeFileSync(path.join(declAppAbs, 'surface.json'), JSON.stringify(declSurface, null, 2), 'utf8');
  writeSkillRoute(root, 'dude-pack-notes-format');

  const iframeApp = writeAppDir(root, 'writing', 'prose-polisher');
  writeSkillRoute(root, 'dude-pack-writing-style');
  writeSkillRoute(root, 'dude-pack-writing-avoid-ai-tropes');

  // Also seed an uninstalled declarative app in local `packs/` catalog for available discovery.
  const availPackDir = path.join(root, 'packs', 'preview');
  const availAppDir = path.join(availPackDir, 'apps', 'dude-pack-preview-viewer');
  fs.mkdirSync(availAppDir, { recursive: true });
  fs.mkdirSync(path.join(availPackDir, 'skills', 'dude-pack-preview-run'), { recursive: true });
  fs.writeFileSync(
    path.join(availPackDir, 'skills', 'dude-pack-preview-run', 'SKILL.md'),
    '---\nname: dude-pack-preview-run\ndescription: "Run preview."\n---\n# preview\n',
  );
  fs.writeFileSync(
    path.join(availPackDir, 'pack.md'),
    '---\nname: preview\ndescription: "Preview pack."\nprovides:\n  apps:\n    - dude-pack-preview-viewer\n---\n# preview\n',
  );
  const availManifest = validManifest({
    kind: 'declarative',
    id: 'viewer',
    pack: 'preview',
    name: 'Preview Viewer',
    surface: 'surface.json',
    routes: [{ kind: 'skill', name: 'dude-pack-preview-run' }],
  });
  delete availManifest.entry;
  fs.writeFileSync(path.join(availAppDir, 'app.json'), JSON.stringify(availManifest, null, 2), 'utf8');
  fs.writeFileSync(
    path.join(availAppDir, 'surface.json'),
    JSON.stringify([{
      version: '1.0',
      createSurface: {
        surfaceId: 'preview:viewer',
        components: [{ id: 'root', component: 'Text', text: 'Preview' }],
      },
    }]),
    'utf8',
  );

  writeProfile(root, {
    installed: {
      notes: {
        files: [declAppRel, '.github/skills/dude-pack-notes-format'],
        source: { type: 'local', location: 'packs' },
      },
      writing: {
        files: [
          iframeApp.relPath,
          '.github/skills/dude-pack-writing-avoid-ai-tropes',
          '.github/skills/dude-pack-writing-style',
        ],
        source: { type: 'local', location: 'packs' },
      },
    },
  });

  const discovered = readPackApps(root);
  assert.equal(discovered.coverage.state, 'current');
  assert.equal(discovered.items.length, 2);

  const declItem = discovered.items.find((i) => i.key === 'notes/decl-helper');
  assert.ok(declItem);
  assert.equal(declItem.kind, 'declarative');
  assert.equal(declItem.entry, null);
  assert.equal(declItem.framePath, null);
  assert.equal(declItem.surface, 'surface.json');
  assert.deepEqual(declItem.initialSurface, declSurface);
  assert.equal(Object.isFrozen(declItem.initialSurface), true);

  const iframeItem = discovered.items.find((i) => i.key === 'writing/prose-polisher');
  assert.ok(iframeItem);
  assert.equal(iframeItem.kind, 'iframe');
  assert.equal(iframeItem.entry, 'index.html');
  assert.equal(iframeItem.framePath, '/pack-app/writing/prose-polisher/index.html');

  // Available uninstalled declarative app exposes kind: 'declarative' without framePath or initialSurface.
  assert.equal(discovered.available.length, 1);
  assert.equal(discovered.available[0].key, 'preview/viewer');
  assert.equal(discovered.available[0].kind, 'declarative');
  assert.equal('framePath' in discovered.available[0], false);
  assert.equal('initialSurface' in discovered.available[0], false);

  // readPackAppAsset MUST refuse declarative apps with 403 forbidden_asset (for surface.json, index.html, and app.json).
  for (const assetPath of ['surface.json', 'index.html', 'app.json']) {
    assert.throws(
      () => readPackAppAsset(root, 'notes', 'decl-helper', assetPath, TEST_ORIGIN),
      (err) => err instanceof PackAppsRuntimeError && err.code === 'forbidden_asset' && err.status === 403,
      `expected 403 forbidden_asset for declarative asset '${assetPath}'`,
    );
  }
  // Iframe asset serving still succeeds cleanly.
  const iframeHtml = readPackAppAsset(root, 'writing', 'prose-polisher', 'index.html', TEST_ORIGIN);
  assert.equal(iframeHtml.mime, 'text/html; charset=utf-8');
  assert.ok(iframeHtml.csp);

  // verifyPackAppInvocation succeeds on installed declarative and iframe apps with kind + initialSurface.
  const verified = verifyPackAppInvocation(root, {
    pack: 'notes',
    appId: 'decl-helper',
    appRevision: declItem.revision,
    input: 'Tighten intro.',
    files: [{ name: 'note.md', mimeType: 'text/markdown', content: '\uFEFF# Hello\n' }],
  });
  assert.equal(verified.pack, 'notes');
  assert.equal(verified.appId, 'decl-helper');
  assert.equal(verified.kind, 'declarative');
  assert.equal(Array.isArray(verified.initialSurface), true);
  assert.equal(Object.isFrozen(verified.initialSurface), true);
  assert.deepEqual(verified.initialSurface, declSurface);
  assert.equal(verified.files[0].content, '\uFEFF# Hello\n');

  const verifiedIframe = verifyPackAppInvocation(root, {
    pack: 'writing',
    appId: 'prose-polisher',
    appRevision: iframeItem.revision,
    mode: 'full',
  });
  assert.equal(verifiedIframe.kind, 'iframe');
  assert.equal(verifiedIframe.initialSurface, null);

  // Live HTTP Canvas server returns declarative metadata via /api/pack-apps and 403 on /pack-app/notes/decl-helper/surface.json.
  const needsYou = createNeedsYou({ root });
  const instance = await openInstance(`t001-decl-${randomUUID()}`, async () => {}, null, { root }, needsYou);
  t.after(async () => {
    await closeInstance(instance.instanceId);
    needsYou.dispose();
  });
  const origin = new URL(instance.url).origin;
  const apiRes = await fetch(`${origin}/api/pack-apps`);
  assert.equal(apiRes.status, 200);
  const apiBody = await apiRes.json();
  const httpDecl = apiBody.items.find((/** @type {any} */ i) => i.key === 'notes/decl-helper');
  assert.equal(httpDecl.kind, 'declarative');
  assert.equal(httpDecl.framePath, null);
  assert.deepEqual(httpDecl.initialSurface, declSurface);

  const assetRes = await fetch(`${origin}/pack-app/notes/decl-helper/surface.json`);
  assert.equal(assetRes.status, 403);
  const assetBody = await assetRes.json();
  assert.equal(assetBody.error, 'forbidden_asset');
});
