// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import childProcess, { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  cmdAdd,
  cmdAddApp,
  cmdList,
  cmdPreviewAdd,
  cmdPreviewAddApp,
  cmdPreviewRefresh,
  cmdPreviewRemove,
  cmdPreviewRemoveApp,
  cmdRefresh,
  cmdRemove,
  cmdRemoveApp,
  cmdStatus,
  cmdVerify,
  listResolvedCatalog,
  readProfile,
  resolveCatalogDir,
} from './compose.mjs';
import { GitHubAccess } from '../dude-engine/lib/github-content.mjs';
import {
  MAX_ADDED_SOURCES,
  PACK_SOURCES_PATH,
  PackSourceError,
  describeBuiltinSources,
  describePackSources,
  matchesRecordedSource,
  parsePackSourcesDocument,
  readBuiltinCatalog,
  readPackSources,
  serializePackSourcesDocument,
  validateNewSource,
  writePackSources,
} from '../dude-engine/lib/pack-sources.mjs';

const ENGINE_LIB = fileURLToPath(new URL('../dude-engine/lib/', import.meta.url));
const MODEL_CONFIG_SOURCE = fileURLToPath(new URL('../../config/agent-models.json', import.meta.url));
const INSTALL_LOCATIONS = [
  '.github/agents',
  '.github/skills',
  '.github/instructions',
  '.github/prompts',
];
const COMPOSE_SOURCE = fileURLToPath(new URL('./compose.mjs', import.meta.url));

/** @param {string} target */
function exists(target) {
  try {
    fs.statSync(target);
    return true;
  } catch {
    return false;
  }
}

/** @param {string} root @param {string[]} parts */
function packagedPath(root, ...parts) {
  return path.join(root, '.github', 'skills', 'dude-engine', ...parts);
}

/**
 * Package exactly the runtime dependencies compose dynamically acquires. Every
 * test root is distinct, so an ESM import from one fixture cannot satisfy
 * another fixture's acquisition.
 * @param {string} root
 */
function packageDependencies(root) {
  const lib = packagedPath(root, 'lib');
  fs.mkdirSync(lib, { recursive: true });
  for (const name of ['agent-model-map.mjs', 'agent-projection.mjs']) {
    fs.copyFileSync(path.join(ENGINE_LIB, name), path.join(lib, name));
  }
  const config = packagedPath(root, 'config', 'agent-models.json');
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.copyFileSync(MODEL_CONFIG_SOURCE, config);
}

/**
 * A bundle with its catalog at the default `packs` folder and no manifest, so
 * no `packs_path` is configured.
 * @returns {string}
 */
function createRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-'));
  for (const location of INSTALL_LOCATIONS) {
    fs.mkdirSync(path.join(root, ...location.split('/')), { recursive: true });
  }
  fs.mkdirSync(path.join(root, '.dude', 'metadata'), { recursive: true });
  fs.mkdirSync(path.join(root, 'packs'), { recursive: true });
  packageDependencies(root);
  return root;
}

/** A released core: no local catalog. @returns {string} */
function createReleasedRoot() {
  const root = createRoot();
  fs.rmSync(path.join(root, 'packs'), { recursive: true, force: true });
  return root;
}

/** @param {string} cwd @param {...string} args */
function runGit(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(
    result.status,
    0,
    `git ${args.join(' ')} failed in ${cwd}: ${result.stderr || result.stdout || 'no output'}`,
  );
  return result.stdout.trim();
}

/**
 * Write one minimal remote pack whose source and rendered bytes identify the
 * published revision.
 * @param {string} repo
 * @param {string} name
 * @param {string} version
 * @param {{ useCases?: string[] }} [options]
 */
function writeRemotePack(repo, name, version, { useCases } = {}) {
  const pack = path.join(repo, 'packs', name);
  fs.rmSync(pack, { recursive: true, force: true });
  fs.mkdirSync(path.join(pack, 'agents'), { recursive: true });
  const useCasesLine = useCases === undefined
    ? ''
    : `use-cases: [${useCases.map((useCase) => JSON.stringify(useCase)).join(', ')}]\n`;
  fs.writeFileSync(
    path.join(pack, 'pack.md'),
    `---\nname: ${name}\ndescription: ${JSON.stringify(`${name} catalog ${version}`)}\n${useCasesLine}---\n# ${name} ${version}\n`,
  );
  fs.writeFileSync(
    path.join(pack, 'agents', `dude-pack-${name}-worker.agent.md`),
    agentSource({ name: `${name} ${version}` }),
  );
}

/** @param {string} repo @param {string} message */
function commitRemote(repo, message) {
  runGit(repo, 'add', '-A');
  runGit(repo, '-c', 'user.email=fixture@example.test', '-c', 'user.name=Remote Fixture', 'commit', '-qm', message);
  return runGit(repo, 'rev-parse', 'HEAD');
}

/**
 * Create a Git worktree used only through its file URL, so compose follows its
 * production remote-clone branch rather than its local-directory shortcut.
 * @returns {{ parent: string, repo: string, source: string }}
 */
function createRemoteCatalog() {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-remote-'));
  const repo = path.join(parent, 'catalog');
  fs.mkdirSync(repo);
  runGit(repo, 'init', '-q', '-b', 'main');
  return { parent, repo, source: pathToFileURL(repo).href };
}

/** @param {string} root @param {string} source @param {string} ref */
function writeManifestSource(root, source, ref) {
  writeManifest(root, { source_repo: source, source_ref: ref });
}

/**
 * Write the bundle manifest with exactly `fields`, valid or not.
 * @param {string} root
 * @param {Record<string, unknown>} fields
 */
function writeManifest(root, fields) {
  const target = path.join(root, '.dude', 'metadata', 'bundle-manifest.md');
  fs.writeFileSync(target, `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify(fields)}\n\`\`\`\n`);
}

/** @param {string} root @returns {Buffer} */
function manifestBytes(root) {
  return fs.readFileSync(path.join(root, '.dude', 'metadata', 'bundle-manifest.md'));
}

/** @param {Awaited<ReturnType<typeof cmdList>>} listed @param {string} name @param {string} description */
function assertListedDescription(listed, name, description) {
  assert.equal(listed.ok, true, listed.error);
  const pack = listed.result?.packs.find((candidate) => candidate.name === name);
  assert.equal(pack?.description, description);
}

/** @param {string} root @param {string} name @param {string} version */
function assertInstalledVersion(root, name, version) {
  assert.match(
    fs.readFileSync(path.join(root, '.github', 'agents', `dude-pack-${name}-worker.agent.md`), 'utf8'),
    new RegExp(`You are ${name} ${version}\\.`),
  );
}

/**
 * @param {{ name: string, modelClass?: string, agents?: string[], userInvocable?: boolean }} options
 * @returns {string}
 */
function agentSource({ name, modelClass = 'balanced', agents, userInvocable = false }) {
  const lines = [
    '---',
    `name: ${JSON.stringify(name)}`,
    `description: ${JSON.stringify(`${name} fixture agent`)}`,
    'tools: [read, search]',
  ];
  if (agents !== undefined) {
    lines.push(`agents: [${agents.map((agent) => JSON.stringify(agent)).join(', ')}]`);
  }
  lines.push(
    `user-invocable: ${userInvocable}`,
    `model-class: ${modelClass}`,
    '---',
    '',
    `You are ${name}.`,
    '',
  );
  return lines.join('\n');
}

/**
 * @param {string} pack
 * @param {string} suffix
 * @param {{ name?: string, modelClass?: string, agents?: string[], userInvocable?: boolean }} [options]
 */
function packAgent(pack, suffix, options = {}) {
  return {
    stem: `dude-pack-${pack}-${suffix}`,
    name: `${pack} ${suffix}`,
    ...options,
  };
}

/**
 * @param {string} root
 * @param {string} name
 * @param {Array<{ stem: string, name: string, modelClass?: string, agents?: string[], userInvocable?: boolean }>} agents
 * @param {{ skill?: boolean, instruction?: boolean, prompt?: boolean, useCases?: string[] }} [options]
 * @returns {string}
 */
function writePack(root, name, agents, {
  skill = true,
  instruction = false,
  prompt = false,
  useCases,
} = {}) {
  const pack = path.join(root, 'packs', name);
  fs.mkdirSync(pack, { recursive: true });
  const useCasesLine = useCases === undefined
    ? ''
    : `use-cases: [${useCases.map((useCase) => JSON.stringify(useCase)).join(', ')}]\n`;
  fs.writeFileSync(
    path.join(pack, 'pack.md'),
    `---\nname: ${name}\ndescription: ${JSON.stringify(`${name} fixture pack`)}\n${useCasesLine}---\n# ${name}\n`,
  );
  if (agents.length > 0) {
    const directory = path.join(pack, 'agents');
    fs.mkdirSync(directory, { recursive: true });
    for (const agent of agents) {
      fs.writeFileSync(
        path.join(directory, `${agent.stem}.agent.md`),
        agentSource(agent),
      );
    }
  }
  if (skill) {
    const skillName = `dude-pack-${name}-helper`;
    const directory = path.join(pack, 'skills', skillName);
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(
      path.join(directory, 'SKILL.md'),
      `---\nname: ${skillName}\ndescription: "fixture helper"\n---\n# Helper\n`,
    );
  }
  if (instruction) {
    const directory = path.join(pack, 'instructions');
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(
      path.join(directory, `dude-pack-${name}-guide.instructions.md`),
      `# ${name} guide\n`,
    );
  }
  if (prompt) {
    const directory = path.join(pack, 'prompts');
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(
      path.join(directory, `dude-pack-${name}-ask.prompt.md`),
      `# ${name} ask\n`,
    );
  }
  return pack;
}

/**
 * Add a raw use-cases declaration to an otherwise ordinary fixture manifest.
 * This intentionally permits malformed values for consumer failure tests.
 * @param {string} root
 * @param {string} name
 * @param {string} declaration
 */
function appendUseCasesDeclaration(root, name, declaration) {
  const manifest = path.join(root, 'packs', name, 'pack.md');
  const content = fs.readFileSync(manifest, 'utf8');
  const closingFence = content.indexOf('\n---\n', 4);
  assert.notEqual(closingFence, -1, 'fixture manifest must have a closing frontmatter fence');
  fs.writeFileSync(
    manifest,
    `${content.slice(0, closingFence)}\nuse-cases: ${declaration}${content.slice(closingFence)}`,
  );
}

/**
 * Invoke the source Compose CLI against one fixture root.
 * @param {string} root
 * @param {...string} args
 */
function runCompose(root, ...args) {
  const result = spawnSync(
    process.execPath,
    [COMPOSE_SOURCE, '--root', root, ...args],
    { encoding: 'utf8' },
  );
  assert.equal(result.error, undefined, `source compose CLI could not start: ${result.error?.message || 'unknown error'}`);
  return result;
}

/** @returns {string} */
function scaffold() {
  const root = createRoot();
  writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })]);
  return root;
}

/** @param {string} root */
function cleanup(root) {
  fs.rmSync(root, { recursive: true, force: true });
}

/** @param {string} root */
function profileBytes(root) {
  const target = path.join(root, '.dude', 'metadata', 'profile.md');
  return exists(target) ? fs.readFileSync(target) : null;
}

/**
 * Capture byte and shape state without following symbolic links.
 * @param {string} root
 * @param {string[]} relativePaths
 */
function snapshotTree(root, relativePaths) {
  /** @type {Array<{ path: string, type: string, bytes?: string, target?: string }>} */
  const snapshot = [];
  /** @param {string} relativePath */
  function visit(relativePath) {
    const absolutePath = path.join(root, ...relativePath.split('/'));
    let stat;
    try {
      stat = fs.lstatSync(absolutePath);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        snapshot.push({ path: relativePath, type: 'missing' });
        return;
      }
      throw error;
    }
    if (stat.isSymbolicLink()) {
      snapshot.push({ path: relativePath, type: 'symlink', target: fs.readlinkSync(absolutePath) });
      return;
    }
    if (stat.isDirectory()) {
      snapshot.push({ path: relativePath, type: 'directory' });
      for (const entry of fs.readdirSync(absolutePath).sort()) {
        visit(path.posix.join(relativePath, entry));
      }
      return;
    }
    if (stat.isFile()) {
      snapshot.push({ path: relativePath, type: 'file', bytes: fs.readFileSync(absolutePath).toString('base64') });
      return;
    }
    snapshot.push({ path: relativePath, type: 'other' });
  }
  for (const relativePath of relativePaths) visit(relativePath);
  return snapshot;
}

/** @param {string} root */
function mutationSnapshot(root) {
  return {
    profile: profileBytes(root),
    artifacts: snapshotTree(root, ['.github']),
  };
}

/** @param {string} root @param {{ profile: Buffer | null, artifacts: unknown }} before */
function assertMutationUnchanged(root, before) {
  assert.deepEqual(profileBytes(root), before.profile, 'profile bytes changed');
  assert.deepEqual(snapshotTree(root, ['.github']), before.artifacts, 'artifact tree changed');
}

/** @param {string} root @param {string} pack */
function assertNoPackLeftovers(root, pack) {
  for (const location of INSTALL_LOCATIONS) {
    const directory = path.join(root, ...location.split('/'));
    if (!exists(directory)) continue;
    const leftovers = fs.readdirSync(directory)
      .filter((entry) => entry.startsWith(`dude-pack-${pack}-`));
    assert.deepEqual(leftovers, [], `leftovers in ${location}`);
  }
}

/** @param {string} root @param {string} modelClass */
function configuredModel(root, modelClass) {
  const config = JSON.parse(fs.readFileSync(packagedPath(root, 'config', 'agent-models.json'), 'utf8'));
  return config.targets.copilot.models[modelClass];
}

/** @param {string} root */
function cloneRoot(root) {
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-clone-'));
  fs.rmSync(clone, { recursive: true, force: true });
  fs.cpSync(root, clone, { recursive: true });
  return clone;
}

/**
 * Record temporary add/verify directories while a test invokes compose.
 * @returns {{ directories: string[], restore: () => void }}
 */
function trackStageDirectories() {
  const originalMkdtempSync = fs.mkdtempSync;
  /** @type {string[]} */
  const directories = [];
  fs.mkdtempSync = (prefix, ...rest) => {
    const directory = originalMkdtempSync(prefix, ...rest);
    if (String(prefix).includes('dude-compose-add-') || String(prefix).includes('dude-verify-')) {
      directories.push(directory);
    }
    return directory;
  };
  return {
    directories,
    restore() {
      fs.mkdtempSync = originalMkdtempSync;
    },
  };
}

/** @param {string[]} directories */
function assertNoSurvivingStageDirectories(directories) {
  for (const directory of directories) {
    assert.equal(exists(directory), false, `stage directory survived: ${directory}`);
  }
}

/**
 * Record temporary refresh stage and transaction directories while a test
 * invokes compose. Both the `dude-compose-refresh-<name>-` stage and the
 * `dude-compose-refresh-<name>-txn-` transaction share the tracked substring.
 * @returns {{ directories: string[], restore: () => void }}
 */
function trackRefreshDirectories() {
  const originalMkdtempSync = fs.mkdtempSync;
  /** @type {string[]} */
  const directories = [];
  fs.mkdtempSync = (prefix, ...rest) => {
    const directory = originalMkdtempSync(prefix, ...rest);
    if (String(prefix).includes('dude-compose-refresh-')) {
      directories.push(directory);
    }
    return directory;
  };
  return {
    directories,
    restore() {
      fs.mkdtempSync = originalMkdtempSync;
    },
  };
}

/** Add through the selected catalog folder, as the command line does without --library. @param {string} root @param {string} name */
function addPack(root, name) {
  return cmdAdd({ root, name, force: false });
}

/** @param {string} root @param {string} name @param {{ fetch?: boolean }} [options] */
function refreshPack(root, name, options = {}) {
  return cmdRefresh({ root, name, ...options });
}

/**
 * Rewrite the single fenced JSON payload of an install profile in place,
 * preserving the surrounding document. Used to stage a legacy (inventory-less)
 * entry that still parses but is not fully current.
 * @param {string} root
 * @param {(payload: any) => void} mutate
 */
function rewriteProfileJson(root, mutate) {
  const target = path.join(root, '.dude', 'metadata', 'profile.md');
  const text = fs.readFileSync(target, 'utf8');
  const match = text.match(/```json\s*\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(match, 'profile.md must contain a fenced JSON block');
  const payload = JSON.parse(match[1]);
  mutate(payload);
  fs.writeFileSync(target, text.replace(match[0], `\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``));
}

/** @param {string} root @param {string} name */
function writeCompletePredecessorProfile(root, name) {
  const files = readProfile(root).installed[name].files;
  const inventory = {
    version: 1,
    pack: name,
    source: { type: 'library', location: fs.realpathSync(path.join(root, 'packs')), ref: '' },
    manifest_sha256: 'a'.repeat(64),
    artifacts: files.map((file) => {
      const kind = file.split('/')[1];
      return {
        path: file,
        kind,
        source: `${kind}/${file.split('/').at(-1)}`,
        source_sha256: 'b'.repeat(64),
        installed_sha256: 'c'.repeat(64),
      };
    }),
    digest: '',
  };
  inventory.digest = crypto.createHash('sha256').update(JSON.stringify({
    version: inventory.version,
    pack: inventory.pack,
    source: inventory.source,
    manifest_sha256: inventory.manifest_sha256,
    artifacts: [...inventory.artifacts].sort((first, second) => first.path.localeCompare(second.path)),
  })).digest('hex');
  const predecessor = {
    enabled_packs: [name],
    installed: {
      [name]: {
        files,
        installed_at: '2026-08-01T12:00:00.000Z',
        inventory,
      },
    },
  };
  fs.writeFileSync(
    path.join(root, '.dude', 'metadata', 'profile.md'),
    `# Install Profile\n\n\`\`\`json\n${JSON.stringify(predecessor, null, 2)}\n\`\`\`\n`,
  );
}

/**
 * Alter only a copied packaged renderer for a validation fixture.
 * @param {string} root
 * @param {string} replacement
 */
function replaceRendererRecordStem(root, replacement) {
  const renderer = packagedPath(root, 'lib', 'agent-projection.mjs');
  const source = fs.readFileSync(renderer, 'utf8');
  const marker = 'return { stem, frontmatter, body };';
  assert.ok(source.includes(marker), 'renderer fixture must retain its record return');
  fs.writeFileSync(renderer, source.replace(marker, replacement));
}

/**
 * Count complete-set validation calls in one copied packaged renderer.
 * @param {string} root
 * @param {string} counterKey
 */
function countValidateAgentSet(root, counterKey) {
  const renderer = packagedPath(root, 'lib', 'agent-projection.mjs');
  const source = fs.readFileSync(renderer, 'utf8');
  const marker = 'export function validateAgentSet(records) {';
  assert.ok(source.includes(marker), 'renderer fixture must retain validateAgentSet');
  const increment = `\n  globalThis[${JSON.stringify(counterKey)}] = (globalThis[${JSON.stringify(counterKey)}] || 0) + 1;`;
  fs.writeFileSync(renderer, source.replace(marker, `${marker}${increment}`));
}

/**
 * Follow literal relative static imports and re-exports from one ESM entry
 * module. Dynamic imports deliberately do not belong to this closure.
 * @param {string} entryPath
 * @returns {Set<string>}
 */
function staticModuleClosure(entryPath) {
  const pending = [path.resolve(entryPath)];
  const closure = new Set();
  const staticImport = /^(?:import\s+(?:[\w*$,\s{}]+?\s+from\s+)?|export\s+(?:[\w*$,\s{}]+?\s+from\s+)?)['"]([^'"]+)['"]\s*;?\s*$/gm;
  while (pending.length > 0) {
    const modulePath = /** @type {string} */ (pending.pop());
    if (closure.has(modulePath)) continue;
    closure.add(modulePath);
    const source = fs.readFileSync(modulePath, 'utf8');
    for (const match of source.matchAll(staticImport)) {
      const specifier = match[1];
      if (!specifier.startsWith('.')) continue;
      const importedPath = path.resolve(path.dirname(modulePath), specifier);
      assert.equal(exists(importedPath), true, `static import must resolve: ${modulePath} -> ${specifier}`);
      pending.push(importedPath);
    }
  }
  return closure;
}

test('list adds declared and omitted use-cases without changing existing fields or catalog order', async () => {
  const root = createRoot();
  try {
    // Arrange: one installed declared pack and one omitted declaration.
    writePack(root, 'alpha', [packAgent('alpha', 'worker')], {
      skill: false,
      useCases: ['writing', 'ui'],
    });
    writePack(root, 'beta', [packAgent('beta', 'worker')], { skill: false });
    const added = await addPack(root, 'alpha');
    assert.equal(added.ok, true, added.error);

    // Act.
    const listed = await cmdList({ root, library: path.join(root, 'packs') });

    // Assert: pre-existing values and catalog order remain stable; discovery is additive.
    assert.equal(listed.ok, true, listed.error);
    assert.deepEqual(listed.result, {
      packs: [
        {
          name: 'alpha',
          installed: true,
          description: 'alpha fixture pack',
          use_cases: ['writing', 'ui'],
        },
        {
          name: 'beta',
          installed: false,
          description: 'beta fixture pack',
          use_cases: [],
        },
      ],
      enabled_packs: ['alpha'],
      origin: 'local',
    });
    assert.deepEqual(Object.keys(readProfile(root).installed.alpha).sort(), ['files', 'source']);

    // A malformed present value reports its pack context and leaves list read-only.
    writePack(root, 'broken', [], { skill: false });
    appendUseCasesDeclaration(root, 'broken', 'not-a-list');
    const beforeMalformedList = mutationSnapshot(root);
    const malformed = await cmdList({ root, library: path.join(root, 'packs') });
    assert.equal(malformed.ok, false);
    assert.equal(malformed.code, 2);
    assert.match(malformed.error || '', /pack "broken" has invalid metadata: .*use-cases.*must be a list/);
    assertMutationUnchanged(root, beforeMalformedList);
  } finally {
    cleanup(root);
  }
});

test('cmdList filters overlapping use cases by exact membership in catalog order and accepts no match', async () => {
  const root = createRoot();
  try {
    // Arrange: `writing` overlaps while the valid nearby identifier must not match it.
    writePack(root, 'alpha', [packAgent('alpha', 'worker')], {
      skill: false,
      useCases: ['writing', 'ui'],
    });
    writePack(root, 'bravo', [packAgent('bravo', 'worker')], {
      skill: false,
      useCases: ['api', 'writing'],
    });
    writePack(root, 'charlie', [packAgent('charlie', 'worker')], {
      skill: false,
      useCases: ['writing-tools'],
    });
    const library = path.join(root, 'packs');

    // Act.
    const filtered = await cmdList({ root, library, useCase: 'writing' });
    const noMatch = await cmdList({ root, library, useCase: 'release-management' });

    // Assert.
    assert.equal(filtered.ok, true, filtered.error);
    assert.deepEqual(filtered.result?.packs.map((pack) => pack.name), ['alpha', 'bravo']);
    assert.deepEqual(filtered.result?.packs.map((pack) => pack.use_cases), [
      ['writing', 'ui'],
      ['api', 'writing'],
    ]);
    assert.deepEqual(filtered.result?.enabled_packs, []);
    assert.equal(filtered.result?.origin, 'local');
    assert.equal(noMatch.ok, true, noMatch.error);
    assert.equal(noMatch.code, 0);
    assert.deepEqual(noMatch.result?.packs, []);
  } finally {
    cleanup(root);
  }
});

test('cmdList rejects an invalid programmatic filter before resolving a released-root source', async () => {
  const root = createReleasedRoot();
  try {
    // Arrange: reaching catalog resolution would attempt this unavailable source.
    const library = path.join(root, 'packs');
    assert.equal(exists(path.join(root, 'packs')), false);

    // Act.
    const result = await cmdList({
      root,
      library,
      source: 'file:///definitely-missing-use-case-source',
      useCase: 'writing--tools',
    });

    // Assert: the usage error wins before profile/catalog/source work.
    assert.deepEqual(result, {
      ok: false,
      code: 1,
      error: 'invalid use case: "writing--tools"',
    });
  } finally {
    cleanup(root);
  }
});

test('source CLI keeps unfiltered human lines and aligns human and JSON use-case results', () => {
  const root = createRoot();
  try {
    // Arrange.
    writePack(root, 'alpha', [packAgent('alpha', 'worker')], {
      skill: false,
      useCases: ['writing', 'ui'],
    });
    writePack(root, 'bravo', [packAgent('bravo', 'worker')], {
      skill: false,
      useCases: ['api', 'writing'],
    });
    writePack(root, 'charlie', [packAgent('charlie', 'worker')], { skill: false });

    // Act.
    const unfiltered = runCompose(root, 'list');
    const human = runCompose(root, 'list', '--use-case', 'writing');
    const json = runCompose(root, 'list', '--use-case', 'writing', '--json');
    const emptyHuman = runCompose(root, 'list', '--use-case', 'release-management');
    const emptyJson = runCompose(root, 'list', '--use-case', 'release-management', '--json');

    // Assert: the unfiltered human contract is unchanged and both filtered modes agree.
    assert.equal(unfiltered.status, 0, unfiltered.stderr);
    assert.equal(
      unfiltered.stdout,
      '[ ] alpha — alpha fixture pack\n[ ] bravo — bravo fixture pack\n[ ] charlie — charlie fixture pack\n',
    );
    assert.equal(unfiltered.stderr, '');
    assert.equal(human.status, 0, human.stderr);
    assert.equal(human.stdout, '[ ] alpha — alpha fixture pack\n[ ] bravo — bravo fixture pack\n');
    assert.equal(human.stderr, '');
    assert.equal(json.status, 0, json.stderr);
    assert.deepEqual(JSON.parse(json.stdout), {
      ok: true,
      packs: [
        {
          name: 'alpha',
          installed: false,
          description: 'alpha fixture pack',
          use_cases: ['writing', 'ui'],
        },
        {
          name: 'bravo',
          installed: false,
          description: 'bravo fixture pack',
          use_cases: ['api', 'writing'],
        },
      ],
      enabled_packs: [],
      origin: 'local',
    });
    assert.equal(emptyHuman.status, 0, emptyHuman.stderr);
    assert.equal(emptyHuman.stdout, 'No packs match use case "release-management".\n');
    assert.equal(emptyHuman.stderr, '');
    assert.equal(emptyJson.status, 0, emptyJson.stderr);
    assert.deepEqual(JSON.parse(emptyJson.stdout), {
      ok: true,
      packs: [],
      enabled_packs: [],
      origin: 'local',
    });
  } finally {
    cleanup(root);
  }
});

test('source CLI rejects missing, repeated, invalid, flag-valued, and non-list use-case filters', () => {
  const root = createRoot();
  try {
    /** @type {Array<{ name: string, args: string[], error: string }>} */
    const cases = [
      {
        name: 'missing value',
        args: ['list', '--use-case'],
        error: '--use-case requires an identifier',
      },
      {
        name: 'repeated flag',
        args: ['list', '--use-case', 'writing', '--use-case', 'ui'],
        error: '--use-case may be specified only once',
      },
      {
        name: 'invalid identifier',
        args: ['list', '--use-case', 'Writing'],
        error: 'invalid use case: "Writing"',
      },
      {
        name: 'another flag as the value',
        args: ['list', '--use-case', '--no-fetch'],
        error: '--use-case requires an identifier',
      },
      {
        name: 'non-list command',
        args: ['status', '--use-case', 'writing'],
        error: '--use-case is only supported by list',
      },
    ];

    // Arrange / Act / Assert: every malformed use is a CLI usage error.
    for (const scenario of cases) {
      const result = runCompose(root, ...scenario.args);
      assert.equal(result.status, 1, `${scenario.name}: ${result.stderr}`);
      assert.equal(result.stdout, '', `${scenario.name}: unexpected standard output`);
      assert.equal(result.stderr, `[FAIL] ${scenario.error}\n`, scenario.name);
    }
  } finally {
    cleanup(root);
  }
});

test('a file URL catalog on a released root lists declared and omitted metadata unfiltered and filtered', async () => {
  const remote = createRemoteCatalog();
  const root = createReleasedRoot();
  const library = path.join(root, 'packs');
  try {
    // Arrange: file:// takes the remote-clone source branch, not the local shortcut.
    writeRemotePack(remote.repo, 'declared', 'A', { useCases: ['writing', 'web-development'] });
    writeRemotePack(remote.repo, 'omitted', 'A');
    commitRemote(remote.repo, 'publish discovery fixtures');
    writeManifestSource(root, remote.source, 'main');
    assert.equal(exists(path.join(root, 'packs')), false, 'fixture must retain released-root shape');

    // Act.
    const unfiltered = await cmdList({ root, library });
    const filtered = await cmdList({ root, library, useCase: 'writing' });

    // Assert.
    assert.equal(unfiltered.ok, true, unfiltered.error);
    assert.deepEqual(unfiltered.result, {
      packs: [
        {
          name: 'declared',
          installed: false,
          description: 'declared catalog A',
          use_cases: ['writing', 'web-development'],
        },
        {
          name: 'omitted',
          installed: false,
          description: 'omitted catalog A',
          use_cases: [],
        },
      ],
      enabled_packs: [],
      origin: `${remote.source} @ main`,
    });
    assert.equal(filtered.ok, true, filtered.error);
    assert.deepEqual(filtered.result?.packs.map((pack) => pack.name), ['declared']);
    assert.equal(filtered.result?.origin, `${remote.source} @ main`);
    assert.equal(exists(path.join(root, 'packs')), false, 'remote listing must not create a local catalog');
  } finally {
    cleanup(root);
    cleanup(remote.parent);
  }
});

test('lifecycle accepts omitted metadata, rejects malformed present metadata before mutation, and removes without source', async () => {
  const root = createRoot();
  try {
    // Arrange: ordinary manifests omit metadata by default; a second fixture is malformed.
    writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    writePack(root, 'invalid', [packAgent('invalid', 'worker')], { skill: false });
    appendUseCasesDeclaration(root, 'invalid', 'not-a-list');
    const invalidAddBefore = mutationSnapshot(root);
    const addStages = trackStageDirectories();
    let invalidAdd;
    try {
      invalidAdd = await addPack(root, 'invalid');
    } finally {
      addStages.restore();
    }

    // Assert malformed add fails before staging or any artifact/profile mutation.
    assert.equal(invalidAdd.ok, false);
    assert.equal(invalidAdd.code, 2);
    assert.match(invalidAdd.error || '', /pack "invalid" has invalid metadata: .*use-cases.*must be a list/);
    assert.deepEqual(addStages.directories, []);
    assertMutationUnchanged(root, invalidAddBefore);

    // Act: omitted metadata remains valid across add, preview, and refresh.
    const added = await addPack(root, 'demo');
    assert.equal(added.ok, true, added.error);
    const previewBefore = mutationSnapshot(root);
    const preview = await cmdPreviewRefresh({ root, library: path.join(root, 'packs'), name: 'demo' });
    assert.equal(preview.ok, true, preview.error);
    assertMutationUnchanged(root, previewBefore);
    const refreshed = await refreshPack(root, 'demo');
    assert.equal(refreshed.ok, true, refreshed.error);
    assert.equal(Object.hasOwn(readProfile(root).installed.demo, 'use_cases'), false);

    // Assert malformed current metadata fails both refresh paths before staging or mutation.
    appendUseCasesDeclaration(root, 'demo', 'not-a-list');
    const invalidRefreshBefore = mutationSnapshot(root);
    const refreshStages = trackRefreshDirectories();
    let invalidPreview;
    let invalidRefresh;
    try {
      invalidPreview = await cmdPreviewRefresh({
        root,
        library: path.join(root, 'packs'),
        name: 'demo',
      });
      invalidRefresh = await refreshPack(root, 'demo');
    } finally {
      refreshStages.restore();
    }
    for (const result of [invalidPreview, invalidRefresh]) {
      assert.equal(result.ok, false);
      assert.equal(result.code, 2);
      assert.match(result.error || '', /pack "demo" has invalid metadata: .*use-cases.*must be a list/);
    }
    assert.deepEqual(refreshStages.directories, []);
    assertMutationUnchanged(root, invalidRefreshBefore);

    // Remove consults only installed-profile authority, even once the source is unavailable.
    fs.rmSync(path.join(root, 'packs', 'demo'), { recursive: true, force: true });
    const removed = cmdRemove({ root, name: 'demo' });
    assert.equal(removed.ok, true, removed.error);
    assertNoPackLeftovers(root, 'demo');
  } finally {
    cleanup(root);
  }
});

test('verify preserves source-lint results across discovery metadata and install state', async () => {
  const root = createRoot();
  try {
    fs.writeFileSync(
      packagedPath(root, 'SKILL.md'),
      '---\nname: dude-engine\ndescription: fixture engine\n---\n# Engine\n',
    );
    writeManifestSource(root, 'https://example.invalid/dude', 'main');
    writePack(root, 'good', [], { skill: true });
    const library = path.join(root, 'packs');

    async function verify() {
      const before = mutationSnapshot(root);
      const result = await cmdVerify({ root, library });
      assertMutationUnchanged(root, before);
      return result;
    }

    const omittedUninstalled = await verify();
    assert.deepEqual(omittedUninstalled, {
      ok: true,
      code: 0,
      result: {
        verified: [{ name: 'good', warnings: 1, failures: 0, leftovers: 0 }],
        profile: { status: 'absent' },
      },
    });

    appendUseCasesDeclaration(root, 'good', 'not-a-list');
    const malformedUninstalled = await verify();
    assert.deepEqual(malformedUninstalled, omittedUninstalled);

    writePack(root, 'good', [], { skill: true });
    const added = await addPack(root, 'good');
    assert.equal(added.ok, true, added.error);
    const omittedInstalled = await verify();
    assert.deepEqual(omittedInstalled, {
      ok: true,
      code: 0,
      result: {
        verified: omittedUninstalled.result?.verified,
        profile: { status: 'valid', path: '.dude/metadata/profile.md' },
      },
    });

    appendUseCasesDeclaration(root, 'good', 'not-a-list');
    const malformedInstalled = await verify();
    assert.deepEqual(malformedInstalled, omittedInstalled);
  } finally {
    cleanup(root);
  }
});

test('verify retains its manifest-name check while ignoring discovery metadata', async () => {
  const root = createRoot();
  try {
    // Arrange: this was a pre-discovery staging failure, not metadata validation.
    writePack(root, 'good', [], { skill: true });
    const manifest = path.join(root, 'packs', 'good', 'pack.md');
    fs.writeFileSync(
      manifest,
      fs.readFileSync(manifest, 'utf8').replace('name: good', 'name: other'),
    );
    const before = mutationSnapshot(root);
    const expected = {
      ok: false,
      code: 2,
      result: {
        verified: [{
          name: 'good',
          warnings: 0,
          failures: 1,
          leftovers: 0,
          error: 'pack.md name "other" does not match directory "good"',
        }],
        profile: { status: 'absent' },
      },
    };
    const library = path.join(root, 'packs');

    // Act: malformed discovery metadata must not mask verify's original name check.
    const omitted = await cmdVerify({ root, library });
    appendUseCasesDeclaration(root, 'good', 'not-a-list');
    const malformed = await cmdVerify({ root, library });

    // Assert: both source forms preserve the exact pre-existing failure and stay read-only.
    assert.deepEqual(omitted, expected);
    assert.deepEqual(malformed, omitted);
    assertMutationUnchanged(root, before);
  } finally {
    cleanup(root);
  }
});

test('remote manifest branch re-fetches current bytes for released-bundle list, add, and refresh', async () => {
  const remote = createRemoteCatalog();
  const root = createReleasedRoot();
  const library = path.join(root, 'packs');
  try {
    writeRemotePack(remote.repo, 'demo', 'A');
    commitRemote(remote.repo, 'publish A');
    writeManifestSource(root, remote.source, 'main');
    assert.equal(exists(path.join(root, 'packs')), false, 'consumer must have the released-bundle shape');

    // Arrange: list creates the first remote checkout at A.
    assertListedDescription(await cmdList({ root, library }), 'demo', 'demo catalog A');

    // Act/Assert: each later consumer runs after a new branch publication.
    writeRemotePack(remote.repo, 'demo', 'B');
    commitRemote(remote.repo, 'publish B');
    assertListedDescription(await cmdList({ root, library }), 'demo', 'demo catalog B');

    writeRemotePack(remote.repo, 'demo', 'C');
    const commitC = commitRemote(remote.repo, 'publish C');
    const added = await cmdAdd({ root, library, name: 'demo', force: false });
    assert.equal(added.ok, true, added.error);
    assertInstalledVersion(root, 'demo', 'C');
    assert.deepEqual(readProfile(root).installed.demo.source, {
      type: 'remote',
      repository: remote.source,
      requested_ref: 'main',
      resolved_commit: commitC,
    });
    assert.match(
      readProfile(root).installed.demo.source.resolved_commit,
      /^[a-f0-9]{40}$/,
      'remote add records the normalized full concrete commit',
    );

    writeRemotePack(remote.repo, 'demo', 'D');
    const commitD = commitRemote(remote.repo, 'publish D');
    const refreshed = await cmdRefresh({ root, library, name: 'demo' });
    assert.equal(refreshed.ok, true, refreshed.error);
    assertInstalledVersion(root, 'demo', 'D');
    assert.equal(readProfile(root).installed.demo.source.resolved_commit, commitD);
    assert.match(
      readProfile(root).installed.demo.source.resolved_commit,
      /^[a-f0-9]{40}$/,
      'remote refresh records the normalized full concrete commit',
    );
  } finally {
    cleanup(root);
    cleanup(remote.parent);
  }
});

test('remote concrete tags and latest releases are resolved again after publication moves', async () => {
  const tagRemote = createRemoteCatalog();
  const latestRemote = createRemoteCatalog();
  const tagRoot = createReleasedRoot();
  const latestRoot = createReleasedRoot();
  try {
    writeRemotePack(tagRemote.repo, 'demo', 'tag-A');
    commitRemote(tagRemote.repo, 'publish tag A');
    runGit(tagRemote.repo, 'tag', 'catalog-fixture');
    writeManifestSource(tagRoot, tagRemote.source, 'catalog-fixture');
    assertListedDescription(
      await cmdList({ root: tagRoot, library: path.join(tagRoot, 'packs') }),
      'demo',
      'demo catalog tag-A',
    );
    writeRemotePack(tagRemote.repo, 'demo', 'tag-B');
    const tagCommit = commitRemote(tagRemote.repo, 'publish tag B');
    runGit(tagRemote.repo, 'tag', '-f', 'catalog-fixture');
    const tagAdded = await cmdAdd({
      root: tagRoot,
      library: path.join(tagRoot, 'packs'),
      name: 'demo',
      force: false,
    });
    assert.equal(tagAdded.ok, true, tagAdded.error);
    assertInstalledVersion(tagRoot, 'demo', 'tag-B');
    assert.deepEqual(readProfile(tagRoot).installed.demo.source, {
      type: 'remote',
      repository: tagRemote.source,
      requested_ref: 'catalog-fixture',
      resolved_commit: tagCommit,
    });

    writeRemotePack(latestRemote.repo, 'demo', 'release-1');
    commitRemote(latestRemote.repo, 'publish release 1');
    runGit(latestRemote.repo, 'tag', 'v1.0.0');
    writeManifestSource(latestRoot, latestRemote.source, 'latest');
    assertListedDescription(
      await cmdList({ root: latestRoot, library: path.join(latestRoot, 'packs') }),
      'demo',
      'demo catalog release-1',
    );
    writeRemotePack(latestRemote.repo, 'demo', 'release-2');
    const latestCommit = commitRemote(latestRemote.repo, 'publish release 2');
    runGit(latestRemote.repo, 'tag', 'v1.1.0');
    assertListedDescription(
      await cmdList({ root: latestRoot, library: path.join(latestRoot, 'packs') }),
      'demo',
      'demo catalog release-2',
    );
    const latestAdded = await cmdAdd({
      root: latestRoot,
      library: path.join(latestRoot, 'packs'),
      name: 'demo',
      force: false,
    });
    assert.equal(latestAdded.ok, true, latestAdded.error);
    assert.deepEqual(readProfile(latestRoot).installed.demo.source, {
      type: 'remote',
      repository: latestRemote.source,
      requested_ref: 'latest',
      resolved_commit: latestCommit,
    });
  } finally {
    cleanup(tagRoot);
    cleanup(latestRoot);
    cleanup(tagRemote.parent);
    cleanup(latestRemote.parent);
  }
});

test('a full remote SHA remains exact but refuses when its prior remote becomes unavailable', async () => {
  const remote = createRemoteCatalog();
  const root = createReleasedRoot();
  const library = path.join(root, 'packs');
  try {
    writeRemotePack(remote.repo, 'demo', 'SHA-A');
    const pinned = commitRemote(remote.repo, 'publish SHA A');
    writeManifestSource(root, remote.source, pinned);
    assertListedDescription(await cmdList({ root, library }), 'demo', 'demo catalog SHA-A');

    // Moving ordinary refs cannot alter a full-SHA selection.
    writeRemotePack(remote.repo, 'demo', 'SHA-B');
    commitRemote(remote.repo, 'publish SHA B');
    runGit(remote.repo, 'tag', '-f', 'mutable-fixture');
    const added = await cmdAdd({ root, library, name: 'demo', force: false });
    assert.equal(added.ok, true, added.error);
    assertInstalledVersion(root, 'demo', 'SHA-A');
    assert.deepEqual(readProfile(root).installed.demo.source, {
      type: 'remote',
      repository: remote.source,
      requested_ref: pinned,
      resolved_commit: pinned,
    });

    // The earlier SHA checkout exists, so this would succeed under SHA checkout
    // reuse. Removing the file:// source makes a fresh clone observable.
    fs.renameSync(remote.repo, `${remote.repo}-offline`);
    const repeated = await cmdList({ root, library });
    assert.equal(repeated.ok, false);
    assert.equal(repeated.code, 2);
    assert.match(repeated.error || '', /failed to fetch source/);
  } finally {
    cleanup(root);
    cleanup(remote.parent);
  }
});

test('unavailable mutable remotes refuse list, add, and refresh without stale mutation', async () => {
  const remote = createRemoteCatalog();
  const root = createReleasedRoot();
  const library = path.join(root, 'packs');
  try {
    writeRemotePack(remote.repo, 'demo', 'online');
    writeRemotePack(remote.repo, 'other', 'online');
    commitRemote(remote.repo, 'publish online catalog');
    writeManifestSource(root, remote.source, 'main');
    assertListedDescription(await cmdList({ root, library }), 'demo', 'demo catalog online');
    const installed = await cmdAdd({ root, library, name: 'demo', force: false });
    assert.equal(installed.ok, true, installed.error);
    assertInstalledVersion(root, 'demo', 'online');

    // A previous checkout is now available at compose's usual destination, but
    // the selected remote can no longer provide current bytes.
    fs.renameSync(remote.repo, `${remote.repo}-offline`);
    const listed = await cmdList({ root, library });
    assert.equal(listed.ok, false);
    assert.equal(listed.code, 2);
    assert.match(listed.error || '', /failed to fetch source/);

    const beforeAdd = mutationSnapshot(root);
    const added = await cmdAdd({ root, library, name: 'other', force: false });
    assert.equal(added.ok, false);
    assert.match(added.error || '', /failed to fetch source/);
    assertMutationUnchanged(root, beforeAdd);
    assert.equal(readProfile(root).installed.other, undefined);
    assertNoPackLeftovers(root, 'other');

    const beforeRefresh = mutationSnapshot(root);
    const refreshed = await cmdRefresh({ root, library, name: 'demo' });
    assert.equal(refreshed.ok, false);
    assert.match(refreshed.error || '', /failed to fetch source/);
    assertMutationUnchanged(root, beforeRefresh);
  } finally {
    cleanup(root);
    cleanup(remote.parent);
  }
});

test('remote source selection preserves local authority, explicit inputs, manifest fallback, and no-fetch', async () => {
  const remote = createRemoteCatalog();
  const root = createRoot();
  const explicitRoot = createReleasedRoot();
  const noFetchRoot = createReleasedRoot();
  try {
    writeRemotePack(remote.repo, 'remote-only', 'manifest');
    commitRemote(remote.repo, 'publish manifest main');
    runGit(remote.repo, 'checkout', '-qb', 'explicit-fixture');
    writeRemotePack(remote.repo, 'explicit-only', 'explicit');
    commitRemote(remote.repo, 'publish explicit branch');
    runGit(remote.repo, 'checkout', '-q', 'main');

    writePack(root, 'local', [packAgent('local', 'worker', { name: 'Local Worker' })], { skill: false });
    writeManifestSource(root, remote.source, 'main');
    const library = path.join(root, 'packs');

    // A whole local catalog wins even with a configured remote.
    const localList = await cmdList({ root, library });
    assertListedDescription(localList, 'local', 'local fixture pack');
    assert.equal(localList.result?.packs.some((pack) => pack.name === 'remote-only'), false);
    assert.equal(localList.result?.origin, 'local');

    // An explicit source is exclusive: the local target does not preempt it, and
    // a source that cannot be fetched is a refusal, never a fallback to the library.
    const explicitBefore = mutationSnapshot(root);
    const explicitAdd = await cmdAdd({
      root,
      library,
      name: 'local',
      force: false,
      source: 'file:///definitely-missing-local-precedence',
      ref: 'main',
    });
    assert.equal(explicitAdd.ok, false);
    assert.match(explicitAdd.error || '', /failed to fetch source/);
    assertMutationUnchanged(root, explicitBefore);

    // Without a source, the requested local target is still used.
    const localAdded = await cmdAdd({ root, library, name: 'local', force: false });
    assert.equal(localAdded.ok, true, localAdded.error);
    assert.deepEqual(readProfile(root).installed.local.source, {
      type: 'local',
      location: fs.realpathSync(library),
    });
    const localSource = path.join(root, 'packs', 'local', 'agents', 'dude-pack-local-worker.agent.md');
    fs.writeFileSync(
      localSource,
      fs.readFileSync(localSource, 'utf8').replace('You are Local Worker.', 'You are Local Worker refreshed.'),
    );
    const refreshBefore = mutationSnapshot(root);
    const explicitRefresh = await cmdRefresh({
      root,
      library,
      name: 'local',
      source: 'file:///definitely-missing-local-precedence',
      ref: 'main',
    });
    assert.equal(explicitRefresh.ok, false);
    assert.match(explicitRefresh.error || '', /failed to fetch source/);
    assertMutationUnchanged(root, refreshBefore);
    const localRefreshed = await cmdRefresh({ root, library, name: 'local' });
    assert.equal(localRefreshed.ok, true, localRefreshed.error);
    assert.match(
      fs.readFileSync(path.join(root, '.github', 'agents', 'dude-pack-local-worker.agent.md'), 'utf8'),
      /You are Local Worker refreshed\./,
    );

    // Other local catalog content does not block a missing target's manifest
    // fallback from reaching the remote.
    const remoteAdded = await cmdAdd({ root, library, name: 'remote-only', force: false });
    assert.equal(remoteAdded.ok, true, remoteAdded.error);
    assertInstalledVersion(root, 'remote-only', 'manifest');

    // Explicit source/ref values override an unusable manifest.
    writeManifestSource(explicitRoot, 'file:///definitely-missing-manifest', 'main');
    assertListedDescription(
      await cmdList({
        root: explicitRoot,
        library: path.join(explicitRoot, 'packs'),
        source: remote.source,
        ref: 'explicit-fixture',
      }),
      'explicit-only',
      'explicit-only catalog explicit',
    );

    // An explicit source without a ref keeps main; it must not independently
    // fill the ref from this conflicting manifest.
    writeManifestSource(explicitRoot, 'file:///definitely-missing-manifest', 'explicit-fixture');
    assertListedDescription(
      await cmdList({
        root: explicitRoot,
        library: path.join(explicitRoot, 'packs'),
        source: remote.source,
      }),
      'remote-only',
      'remote-only catalog manifest',
    );

    // An explicit ref combines with the manifest source instead of its ref.
    writeManifestSource(explicitRoot, remote.source, 'main');
    assertListedDescription(
      await cmdList({
        root: explicitRoot,
        library: path.join(explicitRoot, 'packs'),
        ref: 'explicit-fixture',
      }),
      'explicit-only',
      'explicit-only catalog explicit',
    );

    // Local-only callers neither need nor contact the configured remote, and a
    // missing local catalog is refused, never listed as an empty one.
    writeManifestSource(noFetchRoot, 'file:///definitely-missing-no-fetch', 'main');
    const noFetchBefore = mutationSnapshot(noFetchRoot);
    const noFetchList = await cmdList({ root: noFetchRoot, fetch: false });
    assert.deepEqual(noFetchList, {
      ok: false,
      code: 2,
      error: `no pack catalog found in ${noFetchRoot} at packs; --no-fetch does not read the upstream source`,
    });
    const noFetchAdd = await cmdAdd({
      root: noFetchRoot,
      name: 'remote-only',
      force: false,
      fetch: false,
    });
    assert.equal(noFetchAdd.ok, false);
    assert.equal(noFetchAdd.error, `no pack catalog found in ${noFetchRoot} at packs; --no-fetch does not read the upstream source`);
    assertMutationUnchanged(noFetchRoot, noFetchBefore);
    assert.equal(exists(path.join(noFetchRoot, 'packs')), false, 'a missing catalog is not created');
  } finally {
    cleanup(root);
    cleanup(explicitRoot);
    cleanup(noFetchRoot);
    cleanup(remote.parent);
  }
});

test('direct local Git and non-Git catalogs record only their local locations', async () => {
  const gitRoot = createRoot();
  const plainRoot = createRoot();
  try {
    for (const [root, name] of [[gitRoot, 'gitlocal'], [plainRoot, 'plainlocal']]) {
      writePack(root, name, [packAgent(name, 'worker', { name: `${name} Worker` })], { skill: false });
    }
    // The bundle, catalog included, is a Git work tree.
    runGit(gitRoot, 'init', '-q', '-b', 'main');
    runGit(gitRoot, 'add', '-A');
    runGit(gitRoot, '-c', 'user.email=fixture@example.test', '-c', 'user.name=Fixture', 'commit', '-qm', 'catalog');

    // Act
    const gitAdded = await addPack(gitRoot, 'gitlocal');
    const plainAdded = await addPack(plainRoot, 'plainlocal');

    // Assert
    assert.equal(gitAdded.ok, true, gitAdded.error);
    assert.equal(plainAdded.ok, true, plainAdded.error);
    for (const [root, name] of [[gitRoot, 'gitlocal'], [plainRoot, 'plainlocal']]) {
      const source = readProfile(root).installed[name].source;
      assert.deepEqual(source, {
        type: 'local',
        location: fs.realpathSync(path.join(root, 'packs')),
      });
      assert.equal(Object.hasOwn(source, 'resolved_commit'), false);
    }
  } finally {
    cleanup(gitRoot);
    cleanup(plainRoot);
  }
});

test('add renders one Copilot destination per source and writes only exact files plus local identity', async () => {
  const root = scaffold();
  const stages = trackStageDirectories();
  try {
    const library = path.join(root, 'packs');
    const added = await cmdAdd({ root, library, name: 'demo', force: false });

    assert.equal(added.ok, true, added.error);
    const agentPath = path.join(root, '.github', 'agents', 'dude-pack-demo-worker.agent.md');
    const skillPath = path.join(root, '.github', 'skills', 'dude-pack-demo-helper', 'SKILL.md');
    assert.equal(exists(agentPath), true);
    assert.equal(exists(skillPath), true);
    assert.equal(exists(path.join(root, '.claude', 'agents', 'dude-pack-demo-worker.md')), false);
    assert.equal(exists(path.join(root, '.github', 'agents-sdk', 'dude-pack-demo-worker.agent.json')), false);
    assert.ok(
      fs.readFileSync(agentPath, 'utf8').includes(`model: ${configuredModel(root, 'balanced')}`),
      'rendered profile uses the current packaged mapping',
    );

    const entry = readProfile(root).installed.demo;
    assert.deepEqual(entry.files, [
      '.github/agents/dude-pack-demo-worker.agent.md',
      '.github/skills/dude-pack-demo-helper',
    ]);
    assert.deepEqual(entry.source, {
      type: 'local',
      location: fs.realpathSync(path.join(root, 'packs')),
    });
    assert.deepEqual(Object.keys(entry).sort(), ['files', 'source']);

    const removed = cmdRemove({ root, name: 'demo' });
    assert.equal(removed.ok, true, removed.error);
    assertNoPackLeftovers(root, 'demo');
    assert.equal(stages.directories.length, 1, 'add must create one stage directory');
    assertNoSurvivingStageDirectories(stages.directories);
  } finally {
    stages.restore();
    cleanup(root);
  }
});

test('add validates a multi-source set exactly once and records each exact destination', async () => {
  const root = createRoot();
  const counterKey = `dude-compose-validate-agent-set-${path.basename(root)}`;
  try {
    const agents = [
      packAgent('team', 'first', { name: 'Team First' }),
      packAgent('team', 'second', { name: 'Team Second' }),
    ];
    writePack(root, 'team', agents, { skill: false });
    countValidateAgentSet(root, counterKey);

    const added = await cmdAdd({
      root,
      library: path.join(root, 'packs'),
      name: 'team',
      force: false,
    });

    assert.equal(added.ok, true, added.error);
    assert.equal(globalThis[counterKey], 1, 'validateAgentSet must run exactly once for the complete incoming set');
    const entry = readProfile(root).installed.team;
    assert.equal(entry.files.length, agents.length);
    assert.deepEqual(entry.files, agents
      .map(({ stem }) => ({
        destination: `.github/agents/${stem}.agent.md`,
      }))
      .map(({ destination }) => destination)
      .sort());
    for (const { stem } of agents) {
      assert.equal(exists(path.join(root, '.github', 'agents', `${stem}.agent.md`)), true);
    }
  } finally {
    delete globalThis[counterKey];
    cleanup(root);
  }
});

test('agents omission is a leaf and a non-empty agents roster is the composite declaration', async () => {
  const root = createRoot();
  try {
    const child = packAgent('roster', 'child', { name: 'Roster Child' });
    const coordinator = packAgent('roster', 'coordinator', {
      name: 'Roster Coordinator',
      agents: [child.stem],
    });
    writePack(root, 'roster', [coordinator, child], { skill: false });

    const added = await cmdAdd({
      root,
      library: path.join(root, 'packs'),
      name: 'roster',
      force: false,
    });

    assert.equal(added.ok, true, added.error);
    const coordinatorOutput = fs.readFileSync(
      path.join(root, '.github', 'agents', `${coordinator.stem}.agent.md`),
      'utf8',
    );
    const childOutput = fs.readFileSync(
      path.join(root, '.github', 'agents', `${child.stem}.agent.md`),
      'utf8',
    );
    assert.match(coordinatorOutput, new RegExp(`^agents: \\[${JSON.stringify(child.stem)}\\]$`, 'm'));
    assert.doesNotMatch(childOutput, /^agents:/m);
    assert.equal(readProfile(root).installed.roster.files.length, 2);

    const removed = cmdRemove({ root, name: 'roster' });
    assert.equal(removed.ok, true, removed.error);
  } finally {
    cleanup(root);
  }
});

const invalidAgentSetScenarios = [
  {
    name: 'duplicate stems',
    agents: [
      packAgent('roster', 'first'),
      packAgent('roster', 'second'),
    ],
    patch(root) {
      replaceRendererRecordStem(root, 'return { stem: "dude-pack-roster-first", frontmatter, body };');
    },
    message: /agent 'dude-pack-roster-first' duplicates source stem/,
  },
  {
    name: 'duplicate display names',
    agents: [
      packAgent('roster', 'first', { name: 'Duplicate Display' }),
      packAgent('roster', 'second', { name: 'Duplicate Display' }),
    ],
    message: /agent 'dude-pack-roster-second' duplicates display name 'Duplicate Display'/,
  },
  {
    name: 'duplicate roster stems',
    agents: [
      packAgent('roster', 'coordinator', {
        agents: ['dude-pack-roster-child', 'dude-pack-roster-child'],
      }),
      packAgent('roster', 'child'),
    ],
    message: /agent 'dude-pack-roster-coordinator'.*duplicate values/,
  },
  {
    name: 'display-name roster entry',
    agents: [
      packAgent('roster', 'coordinator', { agents: ['Roster Child'] }),
      packAgent('roster', 'child', { name: 'Roster Child' }),
    ],
    message: /agent 'dude-pack-roster-coordinator'.*Roster Child.*stable stem/,
  },
  {
    name: 'self-reference',
    agents: [
      packAgent('roster', 'coordinator', { agents: ['dude-pack-roster-coordinator'] }),
    ],
    message: /agent 'dude-pack-roster-coordinator' must not delegate to itself/,
  },
  {
    name: 'unresolved pack-local reference',
    agents: [
      packAgent('roster', 'coordinator', { agents: ['dude-pack-roster-missing'] }),
    ],
    message: /agent 'dude-pack-roster-coordinator' delegates to unknown stem 'dude-pack-roster-missing'/,
  },
  {
    name: 'non-Dude wildcard',
    agents: [
      packAgent('roster', 'worker', { agents: ['*'] }),
    ],
    message: /agent 'dude-pack-roster-worker' only coordinator stem dude may delegate to \*/,
  },
  {
    name: 'mixed wildcard and explicit roster',
    agents: [
      packAgent('roster', 'coordinator', { agents: ['*', 'dude-pack-roster-child'] }),
      packAgent('roster', 'child'),
    ],
    patch(root) {
      replaceRendererRecordStem(
        root,
        "return { stem: stem.endsWith('-coordinator') ? 'dude' : stem, frontmatter, body };",
      );
    },
    message: /agent 'dude' must not mix wildcard delegation with explicit stems/,
  },
  {
    name: 'empty declared roster',
    agents: [
      packAgent('roster', 'coordinator', { agents: [] }),
    ],
    message: /agent 'dude-pack-roster-coordinator' frontmatter agents must not be empty when declared/,
  },
];

for (const scenario of invalidAgentSetScenarios) {
  test(`add validates the complete incoming set before staging: ${scenario.name}`, async () => {
    const root = createRoot();
    const originalMkdtempSync = fs.mkdtempSync;
    let stageAttempts = 0;
    try {
      writePack(root, 'roster', scenario.agents);
      scenario.patch?.(root);
      const before = mutationSnapshot(root);
      fs.mkdtempSync = (prefix, ...rest) => {
        if (String(prefix).includes('dude-compose-add-')) {
          stageAttempts += 1;
          throw new Error('stage creation must not run for an invalid agent set');
        }
        return originalMkdtempSync(prefix, ...rest);
      };

      const result = await cmdAdd({
        root,
        library: path.join(root, 'packs'),
        name: 'roster',
        force: false,
      });

      assert.equal(result.ok, false);
      assert.match(result.error || '', scenario.message);
      assert.equal(stageAttempts, 0, 'agent-set validation must precede staging');
      assertMutationUnchanged(root, before);
    } finally {
      fs.mkdtempSync = originalMkdtempSync;
      cleanup(root);
    }
  });
}

test('remove accepts changed source and installed bytes, missing listed paths, and deletes no unlisted artifact', async () => {
  const root = scaffold();
  try {
    const added = await cmdAdd({
      root,
      library: path.join(root, 'packs'),
      name: 'demo',
      force: false,
    });
    assert.equal(added.ok, true, added.error);
    const installedPath = path.join(root, '.github', 'agents', 'dude-pack-demo-worker.agent.md');
    const unlisted = path.join(root, '.github', 'agents', 'dude-pack-demo-unlisted.agent.md');
    fs.writeFileSync(installedPath, 'hand-edited generated output\n');
    fs.writeFileSync(unlisted, 'must remain\n');
    fs.writeFileSync(
      path.join(root, 'packs', 'demo', 'agents', 'dude-pack-demo-worker.agent.md'),
      `${agentSource({ name: 'Demo Worker' })}changed source\n`,
    );
    fs.rmSync(path.join(root, '.github', 'skills', 'dude-pack-demo-helper'), { recursive: true });

    // Act
    const removed = cmdRemove({ root, name: 'demo' });

    // Assert
    assert.equal(removed.ok, true, removed.error);
    assert.equal(exists(installedPath), false, 'listed edited artifact remains');
    assert.equal(exists(unlisted), true, 'unlisted artifact was deleted');
    assert.deepEqual(readProfile(root).installed, {});
  } finally {
    cleanup(root);
  }
});

test('add and remove restore exact bytes and clean profile residue after a caught profile-write failure', async () => {
  const addRoot = scaffold();
  const removeRoot = scaffold();
  const originalWriteFileSync = fs.writeFileSync;
  try {
    const failProfileWrite = (file, ...rest) => {
      if (typeof file === 'string' && path.basename(file).startsWith('profile.md.tmp-')) {
        throw new Error('injected profile write failure');
      }
      return originalWriteFileSync(file, ...rest);
    };

    // Arrange
    const addBefore = mutationSnapshot(addRoot);
    fs.writeFileSync = failProfileWrite;
    const failedAdd = await addPack(addRoot, 'demo');
    fs.writeFileSync = originalWriteFileSync;

    // Act + Assert
    assert.equal(failedAdd.ok, false);
    assert.match(failedAdd.error || '', /rolled back: injected profile write failure/);
    assertMutationUnchanged(addRoot, addBefore);
    assertNoPackLeftovers(addRoot, 'demo');

    assert.equal((await addPack(removeRoot, 'demo')).ok, true);
    const removeBefore = mutationSnapshot(removeRoot);
    fs.writeFileSync = failProfileWrite;
    const failedRemove = cmdRemove({ root: removeRoot, name: 'demo' });
    fs.writeFileSync = originalWriteFileSync;
    assert.equal(failedRemove.ok, false);
    assert.match(failedRemove.error || '', /rolled back: injected profile write failure/);
    assertMutationUnchanged(removeRoot, removeBefore);
    for (const root of [addRoot, removeRoot]) {
      const residue = fs.readdirSync(path.join(root, '.dude', 'metadata'))
        .filter((entry) => /^profile\.md\.(?:tmp|backup)-/.test(entry));
      assert.deepEqual(residue, [], 'profile transaction residue survived');
    }
  } finally {
    fs.writeFileSync = originalWriteFileSync;
    cleanup(addRoot);
    cleanup(removeRoot);
  }
});

test('remove and refresh refuse a symbolic linked recorded destination before mutation', async () => {
  const root = scaffold();
  try {
    assert.equal((await addPack(root, 'demo')).ok, true);
    const installed = path.join(root, '.github', 'agents', 'dude-pack-demo-worker.agent.md');
    const decoy = path.join(root, 'decoy.agent.md');
    fs.writeFileSync(decoy, 'outside\n');
    fs.rmSync(installed);
    fs.symlinkSync(decoy, installed);
    const before = mutationSnapshot(root);

    // Act + Assert
    const removed = cmdRemove({ root, name: 'demo' });
    const removalPreview = cmdPreviewRemove({ root, name: 'demo' });
    const refreshed = await refreshPack(root, 'demo');
    for (const result of [removed, removalPreview, refreshed]) {
      assert.equal(result.ok, false);
      assert.match(result.error || '', /symbolic link/);
    }
    assertMutationUnchanged(root, before);
  } finally {
    cleanup(root);
  }
});

test('status derives sorted enabled packs and never rewrites a profile', async () => {
  const root = createRoot();
  try {
    writePack(root, 'zeta', [packAgent('zeta', 'worker')], { skill: false });
    writePack(root, 'alpha', [packAgent('alpha', 'worker')], { skill: false });
    assert.equal((await addPack(root, 'zeta')).ok, true);
    assert.equal((await addPack(root, 'alpha')).ok, true);
    const before = profileBytes(root);

    // Act
    const status = cmdStatus({ root });

    // Assert
    assert.equal(status.ok, true, status.error);
    assert.deepEqual(status.result.enabled_packs, ['alpha', 'zeta']);
    assert.deepEqual(profileBytes(root), before, 'status rewrote profile bytes');
  } finally {
    cleanup(root);
  }
});

test('status reads a complete predecessor without writing and a lifecycle writer emits canonical bytes', async () => {
  const root = scaffold();
  try {
    assert.equal((await addPack(root, 'demo')).ok, true);
    writeCompletePredecessorProfile(root, 'demo');
    const predecessorBytes = profileBytes(root);

    // Act
    const status = cmdStatus({ root });

    // Assert status remains read-only before a lifecycle writer runs.
    assert.equal(status.ok, true, status.error);
    assert.deepEqual(status.result.enabled_packs, ['demo']);
    assert.deepEqual(profileBytes(root), predecessorBytes);

    // Act + Assert: a successful writer serializes canonical state only.
    const removed = cmdRemove({ root, name: 'demo' });
    assert.equal(removed.ok, true, removed.error);
    assert.notDeepEqual(profileBytes(root), predecessorBytes, 'successful lifecycle writer retained predecessor bytes');
    assert.doesNotMatch(profileBytes(root).toString('utf8'), /enabled_packs|inventory|sha256|digest|installed_at/);
  } finally {
    cleanup(root);
  }
});

const dependencyFailureScenarios = [
  {
    name: 'missing packaged configuration',
    mutate(root) {
      fs.rmSync(packagedPath(root, 'config', 'agent-models.json'));
    },
    message: /agent model configuration|configuration/,
  },
  {
    name: 'corrupt packaged configuration',
    mutate(root) {
      fs.writeFileSync(packagedPath(root, 'config', 'agent-models.json'), '{ not JSON');
    },
    message: /agent model configuration.*malformed JSON/,
  },
  {
    name: 'schema-invalid packaged configuration',
    mutate(root) {
      const configPath = packagedPath(root, 'config', 'agent-models.json');
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      config.unexpected = true;
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    },
    message: /agent model configuration.*invalid/,
  },
  {
    name: 'empty packaged configuration',
    mutate(root) {
      fs.writeFileSync(packagedPath(root, 'config', 'agent-models.json'), '{}');
    },
    message: /agent model configuration.*invalid/,
  },
  {
    name: 'missing packaged model loader',
    mutate(root) {
      fs.rmSync(packagedPath(root, 'lib', 'agent-model-map.mjs'));
    },
    message: /cannot load packaged agent model loader/,
  },
  {
    // `source` has already imported this exact renderer path during setup.
    name: 'missing packaged renderer after a same-path import',
    reuseInstalledRoot: true,
    mutate(root) {
      fs.rmSync(packagedPath(root, 'lib', 'agent-projection.mjs'));
    },
    message: /cannot load packaged Copilot renderer/,
  },
];

for (const scenario of dependencyFailureScenarios) {
  test(`add and verify fail closed without mutation for ${scenario.name}`, async () => {
    const source = scaffold();
    let root = '';
    try {
      const installed = await cmdAdd({
        root: source,
        library: path.join(source, 'packs'),
        name: 'demo',
        force: false,
      });
      assert.equal(installed.ok, true, installed.error);
      root = scenario.reuseInstalledRoot ? source : cloneRoot(source);
      scenario.mutate(root);
      const before = mutationSnapshot(root);
      const stages = trackStageDirectories();

      try {
        const add = await cmdAdd({
          root,
          library: path.join(root, 'packs'),
          name: 'demo',
          force: false,
        });
        assert.equal(add.ok, false);
        assert.match(add.error || '', scenario.message);
        assertMutationUnchanged(root, before);

        const verify = await cmdVerify({ root, library: path.join(root, 'packs') });
        assert.equal(verify.ok, false);
        assert.match(verify.error || '', scenario.message);
        assertMutationUnchanged(root, before);

        assert.deepEqual(stages.directories, [], 'dependency failures must precede stage creation');
        assertNoSurvivingStageDirectories(stages.directories);

        const listed = await cmdList({ root, library: path.join(root, 'packs') });
        const status = cmdStatus({ root });
        assert.equal(listed.ok, true, listed.error);
        assert.equal(status.ok, true, status.error);

        const removed = cmdRemove({ root, name: 'demo' });
        assert.equal(removed.ok, true, removed.error);
        assertNoPackLeftovers(root, 'demo');
      } finally {
        stages.restore();
      }
    } finally {
      if (root && root !== source) cleanup(root);
      cleanup(source);
    }
  });
}

test('remove, list, and status dispatch with every rendering dependency absent', async () => {
  const source = scaffold();
  let root = '';
  try {
    const installed = await cmdAdd({
      root: source,
      library: path.join(source, 'packs'),
      name: 'demo',
      force: false,
    });
    assert.equal(installed.ok, true, installed.error);
    root = cloneRoot(source);
    fs.rmSync(packagedPath(root, 'config', 'agent-models.json'));
    fs.rmSync(packagedPath(root, 'lib', 'agent-model-map.mjs'));
    fs.rmSync(packagedPath(root, 'lib', 'agent-projection.mjs'));

    assert.equal((await cmdList({ root, library: path.join(root, 'packs') })).ok, true);
    assert.equal(cmdStatus({ root }).ok, true);
    const removed = cmdRemove({ root, name: 'demo' });
    assert.equal(removed.ok, true, removed.error);
    assertNoPackLeftovers(root, 'demo');
  } finally {
    if (root) cleanup(root);
    cleanup(source);
  }
});

test('a mapping change does not block removal and is used by the next add', async () => {
  const root = scaffold();
  try {
    const library = path.join(root, 'packs');
    const firstAdd = await cmdAdd({ root, library, name: 'demo', force: false });
    assert.equal(firstAdd.ok, true, firstAdd.error);

    const configPath = packagedPath(root, 'config', 'agent-models.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const previousModel = config.targets.copilot.models.balanced;
    const nextModel = `${previousModel}-mapping-fixture`;
    config.targets.copilot.models.balanced = nextModel;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

    const removed = cmdRemove({ root, name: 'demo' });
    assert.equal(removed.ok, true, removed.error);
    assertNoPackLeftovers(root, 'demo');

    const secondAdd = await cmdAdd({ root, library, name: 'demo', force: false });
    assert.equal(secondAdd.ok, true, secondAdd.error);
    const rendered = fs.readFileSync(
      path.join(root, '.github', 'agents', 'dude-pack-demo-worker.agent.md'),
      'utf8',
    );
    assert.ok(rendered.includes(`model: ${nextModel}`));
  } finally {
    cleanup(root);
  }
});

test('verify copies and sweeps exactly the four install locations', async () => {
  const root = createRoot();
  const stages = trackStageDirectories();
  try {
    writePack(root, 'good', [], { skill: true });
    fs.writeFileSync(path.join(root, '.github', 'agents', 'dude-pack-good-stale.agent.md'), 'stale\n');
    const staleSkill = path.join(root, '.github', 'skills', 'dude-pack-good-stale');
    fs.mkdirSync(staleSkill, { recursive: true });
    fs.writeFileSync(path.join(staleSkill, 'SKILL.md'), 'stale\n');
    fs.writeFileSync(path.join(root, '.github', 'instructions', 'dude-pack-good-stale.instructions.md'), 'stale\n');
    fs.writeFileSync(path.join(root, '.github', 'prompts', 'dude-pack-good-stale.prompt.md'), 'stale\n');

    const result = await cmdVerify({ root, library: path.join(root, 'packs') });
    const verified = result.result?.verified.find((entry) => entry.name === 'good');
    assert.ok(verified);
    assert.equal(verified.leftovers, 4);
    assert.equal(result.ok, false);
    assert.ok(stages.directories.some((directory) => path.basename(directory).startsWith('dude-verify-good-')));
    assertNoSurvivingStageDirectories(stages.directories);
  } finally {
    stages.restore();
    cleanup(root);
  }
});

test('compose static import closure excludes projection dependencies', () => {
  const closure = staticModuleClosure(fileURLToPath(new URL('./compose.mjs', import.meta.url)));
  const profileModule = path.resolve(fileURLToPath(new URL('../dude-engine/lib/profile.mjs', import.meta.url)));
  const forbidden = new Set([
    fileURLToPath(new URL('../dude-engine/lib/agent-model-map.mjs', import.meta.url)),
    fileURLToPath(new URL('../dude-engine/lib/agent-projection.mjs', import.meta.url)),
  ].map((modulePath) => path.resolve(modulePath)));

  assert.equal(closure.has(profileModule), true, 'closure walker must include compose relative imports');
  assert.equal(
    [...closure].some((modulePath) => forbidden.has(modulePath)),
    false,
    `static closure reaches a projection dependency: ${[...closure].join(', ')}`,
  );
});

test('refresh rewrites all four artifact kinds and applies add, replace, and remove in one step', async () => {
  const root = createRoot();
  const refreshes = trackRefreshDirectories();
  try {
    writePack(root, 'mixed', [packAgent('mixed', 'worker', { name: 'Mixed Worker' })], {
      skill: true,
      instruction: true,
      prompt: true,
    });
    const packDir = path.join(root, 'packs', 'mixed');
    // A second prompt that the edited source later drops (an old-only removal).
    fs.writeFileSync(path.join(packDir, 'prompts', 'dude-pack-mixed-legacy.prompt.md'), '# mixed legacy\n');

    const added = await addPack(root, 'mixed');
    assert.equal(added.ok, true, added.error);

    // Edit the source: change every kind's content (four replacements), drop the
    // legacy prompt (one removal), and add a new instruction (one addition).
    fs.writeFileSync(
      path.join(packDir, 'agents', 'dude-pack-mixed-worker.agent.md'),
      agentSource({ name: 'Mixed Worker' }).replace('You are Mixed Worker.', 'You are Mixed Worker v2.'),
    );
    fs.writeFileSync(
      path.join(packDir, 'skills', 'dude-pack-mixed-helper', 'SKILL.md'),
      '---\nname: dude-pack-mixed-helper\ndescription: "fixture helper"\n---\n# Helper v2\n',
    );
    fs.writeFileSync(path.join(packDir, 'instructions', 'dude-pack-mixed-guide.instructions.md'), '# mixed guide v2\n');
    fs.writeFileSync(path.join(packDir, 'prompts', 'dude-pack-mixed-ask.prompt.md'), '# mixed ask v2\n');
    fs.rmSync(path.join(packDir, 'prompts', 'dude-pack-mixed-legacy.prompt.md'));
    fs.writeFileSync(path.join(packDir, 'instructions', 'dude-pack-mixed-extra.instructions.md'), '# mixed extra\n');

    const result = await refreshPack(root, 'mixed');
    assert.equal(result.ok, true, result.error);
    assert.deepEqual(result.result?.replaced, [
      '.github/agents/dude-pack-mixed-worker.agent.md',
      '.github/instructions/dude-pack-mixed-guide.instructions.md',
      '.github/prompts/dude-pack-mixed-ask.prompt.md',
      '.github/skills/dude-pack-mixed-helper',
    ]);
    assert.deepEqual(result.result?.added, ['.github/instructions/dude-pack-mixed-extra.instructions.md']);
    assert.deepEqual(result.result?.removed, ['.github/prompts/dude-pack-mixed-legacy.prompt.md']);

    // New destination exists with its new bytes.
    const extra = path.join(root, '.github', 'instructions', 'dude-pack-mixed-extra.instructions.md');
    assert.equal(exists(extra), true, 'addition missing on disk');
    assert.equal(fs.readFileSync(extra, 'utf8'), '# mixed extra\n');

    // Replaced destinations hold the new projected bytes across all four kinds.
    assert.match(
      fs.readFileSync(path.join(root, '.github', 'agents', 'dude-pack-mixed-worker.agent.md'), 'utf8'),
      /You are Mixed Worker v2\./,
    );
    assert.match(
      fs.readFileSync(path.join(root, '.github', 'skills', 'dude-pack-mixed-helper', 'SKILL.md'), 'utf8'),
      /# Helper v2/,
    );
    assert.match(
      fs.readFileSync(path.join(root, '.github', 'instructions', 'dude-pack-mixed-guide.instructions.md'), 'utf8'),
      /mixed guide v2/,
    );
    assert.match(
      fs.readFileSync(path.join(root, '.github', 'prompts', 'dude-pack-mixed-ask.prompt.md'), 'utf8'),
      /mixed ask v2/,
    );

    // Falsifier: the old-only destination is absent on disk, not merely dropped
    // from the record.
    assert.equal(
      exists(path.join(root, '.github', 'prompts', 'dude-pack-mixed-legacy.prompt.md')),
      false,
      'removed destination still on disk',
    );

    // The record keeps only the new exact destination set and source identity.
    const entry = readProfile(root).installed.mixed;
    assert.deepEqual(entry.files.slice().sort(), [
      '.github/agents/dude-pack-mixed-worker.agent.md',
      '.github/instructions/dude-pack-mixed-extra.instructions.md',
      '.github/instructions/dude-pack-mixed-guide.instructions.md',
      '.github/prompts/dude-pack-mixed-ask.prompt.md',
      '.github/skills/dude-pack-mixed-helper',
    ]);
    assert.equal(entry.files.includes('.github/prompts/dude-pack-mixed-legacy.prompt.md'), false);
    assert.deepEqual(Object.keys(entry).sort(), ['files', 'source']);

    // The stage and transaction directories were created and then cleaned.
    assert.ok(refreshes.directories.length >= 2, 'refresh must create a stage and a transaction directory');
    assertNoSurvivingStageDirectories(refreshes.directories);
  } finally {
    refreshes.restore();
    cleanup(root);
  }
});

test('refresh reprojects a changed source over the same destination set', async () => {
  const root = createRoot();
  try {
    writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    const added = await addPack(root, 'demo');
    assert.equal(added.ok, true, added.error);
    const before = readProfile(root).installed.demo;
    const beforeFiles = before.files.slice().sort();

    // Content-only change across the same destination set.
    const packDir = path.join(root, 'packs', 'demo');
    fs.writeFileSync(
      path.join(packDir, 'agents', 'dude-pack-demo-worker.agent.md'),
      agentSource({ name: 'Demo Worker' }).replace('You are Demo Worker.', 'You are Demo Worker changed.'),
    );
    fs.writeFileSync(
      path.join(packDir, 'skills', 'dude-pack-demo-helper', 'SKILL.md'),
      '---\nname: dude-pack-demo-helper\ndescription: "fixture helper"\n---\n# Helper changed\n',
    );

    const result = await refreshPack(root, 'demo');
    assert.equal(result.ok, true, result.error);
    assert.deepEqual(result.result?.added, []);
    assert.deepEqual(result.result?.removed, []);
    assert.deepEqual(result.result?.replaced, beforeFiles);

    const after = readProfile(root).installed.demo;
    assert.deepEqual(after.files.slice().sort(), beforeFiles, 'file set changed on a content-only refresh');
    assert.match(
      fs.readFileSync(path.join(root, '.github', 'agents', 'dude-pack-demo-worker.agent.md'), 'utf8'),
      /You are Demo Worker changed\./,
    );
    assert.match(
      fs.readFileSync(path.join(root, '.github', 'skills', 'dude-pack-demo-helper', 'SKILL.md'), 'utf8'),
      /# Helper changed/,
    );

    // The same source identity and bytes still take the ordinary projection
    // path; refresh has no unchanged shortcut.
    const repeated = await refreshPack(root, 'demo');
    assert.equal(repeated.ok, true, repeated.error);
    assert.deepEqual(repeated.result?.replaced, beforeFiles);
    assert.deepEqual(repeated.result?.added, []);
    assert.deepEqual(repeated.result?.removed, []);
  } finally {
    cleanup(root);
  }
});

test('refresh preview has refresh parity, is byte-read-only, and cleans its stage', async () => {
  // Arrange
  const root = createRoot();
  const refreshes = trackRefreshDirectories();
  try {
    writePack(root, 'mixed', [packAgent('mixed', 'worker', { name: 'Mixed Worker' })], {
      skill: true,
      instruction: true,
      prompt: true,
    });
    const pack = path.join(root, 'packs', 'mixed');
    fs.writeFileSync(path.join(pack, 'prompts', 'dude-pack-mixed-legacy.prompt.md'), '# old prompt\n');
    assert.equal((await addPack(root, 'mixed')).ok, true);

    fs.writeFileSync(
      path.join(pack, 'agents', 'dude-pack-mixed-worker.agent.md'),
      agentSource({ name: 'Mixed Worker' }).replace('You are Mixed Worker.', 'You are Mixed Worker v2.'),
    );
    fs.rmSync(path.join(pack, 'prompts', 'dude-pack-mixed-legacy.prompt.md'));
    fs.writeFileSync(path.join(pack, 'instructions', 'dude-pack-mixed-extra.instructions.md'), '# added instruction\n');
    const before = mutationSnapshot(root);

    // Act
    const preview = await cmdPreviewRefresh({ root, library: path.join(root, 'packs'), name: 'mixed' });

    // Assert
    assert.equal(preview.ok, true, preview.error);
    assert.deepEqual(preview.result?.replaced, [
      '.github/agents/dude-pack-mixed-worker.agent.md',
      '.github/instructions/dude-pack-mixed-guide.instructions.md',
      '.github/prompts/dude-pack-mixed-ask.prompt.md',
      '.github/skills/dude-pack-mixed-helper',
    ]);
    assert.deepEqual(preview.result?.added, ['.github/instructions/dude-pack-mixed-extra.instructions.md']);
    assert.deepEqual(preview.result?.removed, ['.github/prompts/dude-pack-mixed-legacy.prompt.md']);
    assertMutationUnchanged(root, before);
    assertNoSurvivingStageDirectories(refreshes.directories);

    const refreshed = await refreshPack(root, 'mixed');
    assert.equal(refreshed.ok, true, refreshed.error);
    assert.deepEqual(refreshed.result?.replaced, preview.result?.replaced);
    assert.deepEqual(refreshed.result?.added, preview.result?.added);
    assert.deepEqual(refreshed.result?.removed, preview.result?.removed);
    assert.equal(
      exists(path.join(root, '.github', 'prompts', 'dude-pack-mixed-legacy.prompt.md')),
      false,
      'the previewed removal did not occur during refresh',
    );
  } finally {
    refreshes.restore();
    cleanup(root);
  }
});

test('refresh preview refuses an occupied addition without mutation or surviving stage', async () => {
  // Arrange
  const root = createRoot();
  const refreshes = trackRefreshDirectories();
  try {
    writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    assert.equal((await addPack(root, 'demo')).ok, true);
    const pack = path.join(root, 'packs', 'demo');
    fs.mkdirSync(path.join(pack, 'instructions'), { recursive: true });
    fs.writeFileSync(path.join(pack, 'instructions', 'dude-pack-demo-guide.instructions.md'), '# new source\n');
    const occupied = path.join(root, '.github', 'instructions', 'dude-pack-demo-guide.instructions.md');
    fs.writeFileSync(occupied, '# foreign bytes\n');
    const before = mutationSnapshot(root);

    // Act
    const preview = await cmdPreviewRefresh({ root, library: path.join(root, 'packs'), name: 'demo' });

    // Assert
    assert.equal(preview.ok, false);
    assert.match(preview.error || '', /already exists as a core, project, or foreign artifact/);
    assertMutationUnchanged(root, before);
    assert.equal(fs.readFileSync(occupied, 'utf8'), '# foreign bytes\n');
    assertNoSurvivingStageDirectories(refreshes.directories);
  } finally {
    refreshes.restore();
    cleanup(root);
  }
});

test('refresh overwrites a hand-edited installed artifact and follows the ordinary reprojection path', async () => {
  const root = createRoot();
  const refreshes = trackRefreshDirectories();
  try {
    writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    const added = await addPack(root, 'demo');
    assert.equal(added.ok, true, added.error);

    // Change the source and hand-edit an installed destination. The recorded path
    // remains replaceable output rather than byte-evidence authority.
    const packDir = path.join(root, 'packs', 'demo');
    fs.writeFileSync(path.join(packDir, 'skills', 'dude-pack-demo-helper', 'SKILL.md'), '---\nname: dude-pack-demo-helper\ndescription: "fixture helper"\n---\n# Helper changed\n');
    const installedAgent = path.join(root, '.github', 'agents', 'dude-pack-demo-worker.agent.md');
    const drifted = `${fs.readFileSync(installedAgent, 'utf8')}\nhand edit\n`;
    fs.writeFileSync(installedAgent, drifted);

    const result = await refreshPack(root, 'demo');

    assert.equal(result.ok, true, result.error);
    assert.deepEqual(result.result?.replaced.sort(), readProfile(root).installed.demo.files);
    assert.doesNotMatch(fs.readFileSync(installedAgent, 'utf8'), /hand edit/);
    assert.match(
      fs.readFileSync(path.join(root, '.github', 'skills', 'dude-pack-demo-helper', 'SKILL.md'), 'utf8'),
      /# Helper changed/,
    );
    assertNoSurvivingStageDirectories(refreshes.directories);
    assert.ok(refreshes.directories.length >= 2, 'refresh stages and applies even when bytes are unchanged or edited');
  } finally {
    refreshes.restore();
    cleanup(root);
  }
});

test('refresh refuses an absent pack and malformed profile without mutating', async () => {
  const absent = createRoot();
  const nonCurrent = createRoot();
  try {
    // Absent pack: nothing is installed to refresh.
    writePack(absent, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    const absentBefore = mutationSnapshot(absent);
    const absentResult = await refreshPack(absent, 'demo');
    assert.equal(absentResult.ok, false);
    assert.match(absentResult.error || '', /pack "demo" is not installed/);
    assertMutationUnchanged(absent, absentBefore);

    // Malformed authority is rejected before staging or mutation.
    writePack(nonCurrent, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    writePack(nonCurrent, 'extra', [packAgent('extra', 'aide', { name: 'Extra Aide' })], { skill: false });
    assert.equal((await addPack(nonCurrent, 'demo')).ok, true);
    rewriteProfileJson(nonCurrent, (payload) => {
      payload.installed.demo.unexpected = true;
    });
    const nonCurrentBefore = mutationSnapshot(nonCurrent);
    const nonCurrentResult = await refreshPack(nonCurrent, 'demo');
    assert.equal(nonCurrentResult.ok, false);
    assert.match(
      nonCurrentResult.error || '',
      /unsupported or missing fields/,
    );
    assertMutationUnchanged(nonCurrent, nonCurrentBefore);
  } finally {
    cleanup(absent);
    cleanup(nonCurrent);
  }
});

test('refresh refuses an unresolvable source without mutating', async () => {
  const root = createRoot();
  const refreshes = trackRefreshDirectories();
  try {
    writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    const added = await addPack(root, 'demo');
    assert.equal(added.ok, true, added.error);
    fs.rmSync(path.join(root, 'packs', 'demo'), { recursive: true, force: true });

    const before = mutationSnapshot(root);
    const result = await refreshPack(root, 'demo', { fetch: false });

    assert.equal(result.ok, false);
    assert.match(result.error || '', /pack not found in catalog/);
    assertMutationUnchanged(root, before);
    assertNoSurvivingStageDirectories(refreshes.directories);
  } finally {
    refreshes.restore();
    cleanup(root);
  }
});

test('refresh refuses a new destination occupied by a foreign artifact', async () => {
  const root = createRoot();
  const refreshes = trackRefreshDirectories();
  try {
    writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    const added = await addPack(root, 'demo');
    assert.equal(added.ok, true, added.error);

    // The edited source ships a would-be addition, but a foreign artifact already
    // occupies its destination.
    const packDir = path.join(root, 'packs', 'demo');
    fs.mkdirSync(path.join(packDir, 'instructions'), { recursive: true });
    fs.writeFileSync(path.join(packDir, 'instructions', 'dude-pack-demo-guide.instructions.md'), '# demo guide\n');
    const occupied = path.join(root, '.github', 'instructions', 'dude-pack-demo-guide.instructions.md');
    fs.writeFileSync(occupied, '# pre-existing foreign artifact\n');

    const before = mutationSnapshot(root);
    const result = await refreshPack(root, 'demo');

    assert.equal(result.ok, false);
    assert.match(result.error || '', /already exists as a core, project, or foreign artifact/);
    assertMutationUnchanged(root, before);
    assert.equal(fs.readFileSync(occupied, 'utf8'), '# pre-existing foreign artifact\n', 'foreign artifact was altered');
    assertNoSurvivingStageDirectories(refreshes.directories);
  } finally {
    refreshes.restore();
    cleanup(root);
  }
});

test('refresh refuses when the profile changes after authorization', async () => {
  const root = createRoot();
  try {
    writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    const added = await addPack(root, 'demo');
    assert.equal(added.ok, true, added.error);

    // A changed source keeps refresh on its success path up to the reread.
    const packDir = path.join(root, 'packs', 'demo');
    fs.writeFileSync(path.join(packDir, 'skills', 'dude-pack-demo-helper', 'SKILL.md'), '---\nname: dude-pack-demo-helper\ndescription: "fixture helper"\n---\n# Helper changed\n');

    const profileAbs = path.join(root, '.dude', 'metadata', 'profile.md');
    const before = mutationSnapshot(root);
    const originalReadFileSync = fs.readFileSync;
    let profileReads = 0;
    // Return tampered bytes only on the second read of the profile — the reread
    // that re-establishes authority — without mutating the file on disk.
    fs.readFileSync = (file, ...rest) => {
      if (typeof file === 'string' && path.resolve(file) === path.resolve(profileAbs)) {
        profileReads += 1;
        if (profileReads === 2) {
          return Buffer.concat([originalReadFileSync(file), Buffer.from('\n')]);
        }
      }
      return originalReadFileSync(file, ...rest);
    };
    let result;
    try {
      result = await refreshPack(root, 'demo');
    } finally {
      fs.readFileSync = originalReadFileSync;
    }

    assert.equal(result.ok, false);
    assert.match(result.error || '', /profile changed after authorizing refresh of pack "demo"; refusing refresh/);
    assert.equal(profileReads, 2, 'refresh must reread the profile exactly once after authorizing');
    assertMutationUnchanged(root, before);
  } finally {
    cleanup(root);
  }
});

test('refresh rolls back every mutation and leaves no residue when a phase-2 write fails', async () => {
  const root = createRoot();
  const refreshes = trackRefreshDirectories();
  const originalWriteFileSync = fs.writeFileSync;
  try {
    writePack(root, 'mixed', [packAgent('mixed', 'worker', { name: 'Mixed Worker' })], {
      skill: true,
      instruction: true,
      prompt: true,
    });
    const packDir = path.join(root, 'packs', 'mixed');
    fs.writeFileSync(path.join(packDir, 'prompts', 'dude-pack-mixed-legacy.prompt.md'), '# mixed legacy\n');
    const added = await addPack(root, 'mixed');
    assert.equal(added.ok, true, added.error);

    // Edit the source so the transaction applies a replacement, an addition, and
    // a removal before the profile write fails.
    fs.writeFileSync(path.join(packDir, 'instructions', 'dude-pack-mixed-guide.instructions.md'), '# mixed guide v2\n');
    fs.writeFileSync(path.join(packDir, 'prompts', 'dude-pack-mixed-followup.prompt.md'), '# mixed followup\n');
    fs.rmSync(path.join(packDir, 'prompts', 'dude-pack-mixed-legacy.prompt.md'));

    const before = mutationSnapshot(root);
    // Fail the atomic profile write (its temp sibling) after every artifact
    // mutation has been applied, forcing a full rollback.
    fs.writeFileSync = (file, ...rest) => {
      if (typeof file === 'string' && path.basename(file).startsWith('profile.md.tmp-')) {
        throw new Error('injected profile write failure');
      }
      return originalWriteFileSync(file, ...rest);
    };

    const result = await refreshPack(root, 'mixed');

    fs.writeFileSync = originalWriteFileSync;
    assert.equal(result.ok, false);
    assert.match(result.error || '', /pack refresh failed and was rolled back: injected profile write failure/);

    // Every artifact and the profile are byte-identical to the pre-refresh state.
    assertMutationUnchanged(root, before);
    // No addition remains.
    assert.equal(
      exists(path.join(root, '.github', 'prompts', 'dude-pack-mixed-followup.prompt.md')),
      false,
      'addition survived rollback',
    );
    // No removal is missing.
    assert.equal(
      exists(path.join(root, '.github', 'prompts', 'dude-pack-mixed-legacy.prompt.md')),
      true,
      'removed destination was not restored',
    );
    // No stage or transaction directory survives.
    assert.ok(refreshes.directories.length >= 2, 'stage and transaction directories were created');
    assertNoSurvivingStageDirectories(refreshes.directories);
    // No profile-transaction residue remains.
    const residue = fs.readdirSync(path.join(root, '.dude', 'metadata'))
      .filter((entry) => entry.startsWith('profile.md.tmp-') || entry.startsWith('profile.md.backup-'));
    assert.deepEqual(residue, [], 'profile transaction residue survived');
  } finally {
    fs.writeFileSync = originalWriteFileSync;
    refreshes.restore();
    cleanup(root);
  }
});

test('refresh rolls back a projected missing recorded replacement without recreating it', async () => {
  // Arrange
  const root = createRoot();
  const refreshes = trackRefreshDirectories();
  const originalWriteFileSync = fs.writeFileSync;
  const originalRmSync = fs.rmSync;
  const originalCopyFileSync = fs.copyFileSync;
  try {
    writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    const added = await addPack(root, 'demo');
    assert.equal(added.ok, true, added.error);

    const missingDestination = path.join(root, '.github', 'agents', 'dude-pack-demo-worker.agent.md');
    assert.ok(readProfile(root).installed.demo.files.includes('.github/agents/dude-pack-demo-worker.agent.md'));
    fs.rmSync(missingDestination);
    const before = mutationSnapshot(root);
    const residueBefore = fs.readdirSync(path.join(root, '.dude', 'metadata'))
      .filter((entry) => entry.startsWith('profile.md.tmp-') || entry.startsWith('profile.md.backup-'));
    let missingReplacementRemovals = 0;
    let projectedMissingDestination = false;
    fs.rmSync = (target, ...rest) => {
      if (typeof target === 'string' && path.resolve(target) === missingDestination) {
        missingReplacementRemovals += 1;
      }
      return originalRmSync(target, ...rest);
    };
    fs.copyFileSync = (source, target, ...rest) => {
      const copied = originalCopyFileSync(source, target, ...rest);
      if (typeof target === 'string' && path.resolve(target) === missingDestination) {
        projectedMissingDestination = exists(missingDestination);
      }
      return copied;
    };
    fs.writeFileSync = (file, ...rest) => {
      if (typeof file === 'string' && path.basename(file).startsWith('profile.md.tmp-')) {
        throw new Error('injected profile write failure');
      }
      return originalWriteFileSync(file, ...rest);
    };

    // Act
    const result = await refreshPack(root, 'demo');

    // Assert
    fs.writeFileSync = originalWriteFileSync;
    fs.rmSync = originalRmSync;
    fs.copyFileSync = originalCopyFileSync;
    assert.equal(result.ok, false);
    assert.match(result.error || '', /pack refresh failed and was rolled back: injected profile write failure/);
    assert.equal(projectedMissingDestination, true, 'refresh did not project the missing same-path destination before failing');
    assert.equal(
      missingReplacementRemovals,
      2,
      'missing recorded path must take the backup:null replacement apply and rollback branch, not addition-only handling',
    );
    assert.equal(exists(missingDestination), false, 'rollback recreated a destination absent before refresh');
    assertMutationUnchanged(root, before);
    const residueAfter = fs.readdirSync(path.join(root, '.dude', 'metadata'))
      .filter((entry) => entry.startsWith('profile.md.tmp-') || entry.startsWith('profile.md.backup-'));
    assert.deepEqual(residueAfter, residueBefore, 'profile transaction residue changed');
    assert.ok(refreshes.directories.length >= 2, 'refresh created stage and transaction directories');
    assertNoSurvivingStageDirectories(refreshes.directories);
  } finally {
    fs.writeFileSync = originalWriteFileSync;
    fs.rmSync = originalRmSync;
    fs.copyFileSync = originalCopyFileSync;
    refreshes.restore();
    cleanup(root);
  }
});

test('remove accepts changed source bytes while add retains force semantics', async () => {
  // add --force still overwrites an occupied agent destination.
  const overwrite = createRoot();
  // add --force still refuses an occupied instruction destination.
  const protectedInstruction = createRoot();
  // remove no longer compares source bytes.
  const changed = createRoot();
  try {
    writePack(overwrite, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    const agentDest = path.join(overwrite, '.github', 'agents', 'dude-pack-demo-worker.agent.md');
    fs.writeFileSync(agentDest, '# foreign agent\n');
    const denied = await cmdAdd({ root: overwrite, library: path.join(overwrite, 'packs'), name: 'demo', force: false });
    assert.equal(denied.ok, false);
    assert.match(denied.error || '', /already exists as a core, project, or foreign artifact/);
    const forced = await cmdAdd({ root: overwrite, library: path.join(overwrite, 'packs'), name: 'demo', force: true });
    assert.equal(forced.ok, true, forced.error);
    assert.match(fs.readFileSync(agentDest, 'utf8'), /You are Demo Worker\./);

    writePack(protectedInstruction, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: false, instruction: true });
    const instructionDest = path.join(protectedInstruction, '.github', 'instructions', 'dude-pack-demo-guide.instructions.md');
    fs.writeFileSync(instructionDest, '# foreign instruction\n');
    const forcedInstruction = await cmdAdd({ root: protectedInstruction, library: path.join(protectedInstruction, 'packs'), name: 'demo', force: true });
    assert.equal(forcedInstruction.ok, false);
    assert.match(forcedInstruction.error || '', /already exists as a core, project, or foreign artifact/);
    assert.equal(fs.readFileSync(instructionDest, 'utf8'), '# foreign instruction\n', 'force must not overwrite an instruction');
    assert.equal(
      exists(path.join(protectedInstruction, '.github', 'agents', 'dude-pack-demo-worker.agent.md')),
      false,
      'a refused add must not write any artifact',
    );

    writePack(changed, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    assert.equal((await addPack(changed, 'demo')).ok, true);
    const sourceAgent = path.join(changed, 'packs', 'demo', 'agents', 'dude-pack-demo-worker.agent.md');
    fs.writeFileSync(
      sourceAgent,
      fs.readFileSync(sourceAgent, 'utf8').replace('You are Demo Worker.', 'You are Demo Worker changed.'),
    );
    const removed = cmdRemove({ root: changed, name: 'demo' });
    assert.equal(removed.ok, true, removed.error);
    assertNoPackLeftovers(changed, 'demo');
  } finally {
    cleanup(overwrite);
    cleanup(protectedInstruction);
    cleanup(changed);
  }
});

test('T003 remote refresh preview is not an apply token; the owner must retain and re-establish its reviewed commit', async () => {
  const remote = createRemoteCatalog();
  const moving = createReleasedRoot(), pinned = createReleasedRoot();
  try {
    writeRemotePack(remote.repo, 'demo', 'reviewed');
    const reviewedCommit = commitRemote(remote.repo, 'reviewed source');
    for (const root of [moving, pinned]) {
      writeManifestSource(root, remote.source, 'main');
      assert.equal((await addPack(root, 'demo')).ok, true);
    }
    const args = root => ({ root, library: path.join(root, 'packs'), name: 'demo' });
    const previews = [];
    for (const root of [moving, pinned]) {
      const before = mutationSnapshot(root);
      const preview = await cmdPreviewRefresh(args(root));
      assert.equal(preview.ok, true, preview.error);
      assert.equal(preview.result.source.resolved_commit, reviewedCommit);
      assertMutationUnchanged(root, before);
      previews.push(preview.result);
    }

    writeRemotePack(remote.repo, 'demo', 'moved');
    const movedCommit = commitRemote(remote.repo, 'source moved after preview');
    assert.notEqual(movedCommit, reviewedCommit);
    // Ordinary refresh intentionally prepares again. This is why an apply that
    // must match an old preview pins the previewed commit.
    const unbound = await cmdRefresh(args(moving));
    assert.equal(unbound.ok, true, unbound.error);
    assert.equal(readProfile(moving).installed.demo.source.resolved_commit, movedCommit);
    assertInstalledVersion(moving, 'demo', 'moved');

    // The existing source/ref interface supports the reviewed exact commit.
    // Re-preview that basis rather than treating the first dry-run as a token.
    const reviewedArgs = { ...args(pinned), source: previews[1].source.repository, ref: reviewedCommit };
    const before = mutationSnapshot(pinned);
    const rechecked = await cmdPreviewRefresh(reviewedArgs);
    assert.equal(rechecked.ok, true, rechecked.error);
    assert.equal(rechecked.result.source.resolved_commit, reviewedCommit);
    assert.equal(rechecked.result.source.requested_ref, reviewedCommit);
    for (const key of ['files', 'replaced', 'added', 'removed']) {
      assert.deepEqual(rechecked.result[key], previews[1][key]);
    }
    assertMutationUnchanged(pinned, before);
    const applied = await cmdRefresh(reviewedArgs);
    assert.equal(applied.ok, true, applied.error);
    assert.equal(readProfile(pinned).installed.demo.source.resolved_commit, reviewedCommit);
    assertInstalledVersion(pinned, 'demo', 'reviewed');
  } finally {
    cleanup(moving); cleanup(pinned);
    fs.rmSync(remote.parent, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------ T007 saved pack sources */

/**
 * A workspace with a catalog at the default `packs` folder and a metadata
 * folder, beside which other folders can serve as sources.
 */
function createSourcesWorkspace() {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-sources-'));
  const root = path.join(parent, 'workspace');
  fs.mkdirSync(path.join(root, '.dude', 'metadata'), { recursive: true });
  fs.mkdirSync(path.join(root, 'packs'), { recursive: true });
  return { parent, root, file: path.join(root, ...PACK_SOURCES_PATH.split('/')) };
}

/**
 * A folder of packs, read as given, with one metadata-only pack per name.
 * @param {string} parent
 * @param {string} name
 * @param {string[]} [packs]
 */
function createSourceFolder(parent, name, packs = ['one']) {
  const folder = path.join(parent, name);
  fs.mkdirSync(folder, { recursive: true });
  for (const pack of packs) {
    fs.mkdirSync(path.join(folder, pack), { recursive: true });
    fs.writeFileSync(path.join(folder, pack, 'pack.md'), `---\nname: ${pack}\ndescription: "${pack}"\n---\n`);
  }
  return folder;
}

const UPSTREAM = { source_repo: 'https://github.com/E-G-C/dude', source_ref: 'main' };

/** @param {number} n @param {string} [ref] */
function remoteEntry(n, ref = 'main') {
  return { type: 'remote', repository: `https://github.com/acme/pack-${n}`, ref };
}

/** @param {string | Buffer} bytes */
function sha256Revision(bytes) {
  return `sha256:${crypto.createHash('sha256').update(bytes).digest('hex')}`;
}

/** @param {string} code a predicate for `assert.throws` */
function refusal(code) {
  return (/** @type {unknown} */ error) => error instanceof PackSourceError && error.code === code;
}

/** @param {string} json */
function sourcesBlock(json) {
  return `# Pack Sources\n\n\`\`\`json\n${json}\n\`\`\`\n`;
}

/**
 * A valid sources document of exactly `size` bytes: the JSON block between
 * Markdown prose, padded with three-byte characters so its character count is
 * lower than its byte count.
 * @param {number} size
 * @param {string} [json]
 */
function sourcesDocumentOfSize(size, json = '{"sources":[]}') {
  const head = '# Pack Sources\n\nNotes kept beside the list, \u00e9\u00e8\u00ea included.\n\n';
  const block = `\`\`\`json\n${json}\n\`\`\`\n`;
  const padding = size - Buffer.byteLength(head) - Buffer.byteLength(block) - 1;
  assert.ok(padding >= 0, 'the size must leave room for the document');
  return `${head}${block}\n${'\u20ac'.repeat(Math.floor(padding / 3))}${'x'.repeat(padding % 3)}`;
}

test('T007 saved sources: a missing file is empty at revision absent, and the canonical document round-trips', () => {
  const { parent, root, file } = createSourcesWorkspace();
  try {
    assert.deepEqual(readPackSources(root), { ok: true, sources: [], revision: 'absent' });

    const planExample = '{"sources":[{"type":"remote","repository":"https://github.com/acme/dude-packs","ref":"main"},{"type":"local","location":"../team-packs"}]}';
    const entries = parsePackSourcesDocument(
      `# Pack Sources\n\nProse may surround the block.\n\n\`\`\`json\n${planExample}\n\`\`\`\n\nMore prose.\n`,
    );
    assert.deepEqual(entries, JSON.parse(planExample).sources);

    // The saved block holds only the specified fields, in one stable form.
    const document = serializePackSourcesDocument(entries);
    const blocks = [...document.matchAll(/```json\n([\s\S]*?)\n```/g)];
    assert.equal(blocks.length, 1);
    assert.deepEqual(JSON.parse(blocks[0][1]), JSON.parse(planExample));
    assert.deepEqual(parsePackSourcesDocument(document), entries);
    assert.equal(serializePackSourcesDocument(parsePackSourcesDocument(document)), document);
    assert.deepEqual(
      JSON.parse(/```json\n([\s\S]*?)\n```/.exec(serializePackSourcesDocument([]))?.[1] ?? 'null'),
      { sources: [] },
    );

    // The same document with CRLF line endings, or a byte-order mark, parses to the same entries.
    assert.deepEqual(parsePackSourcesDocument(document.replace(/\n/g, '\r\n')), entries);
    assert.deepEqual(parsePackSourcesDocument(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(document)])), entries);

    // The revision is the SHA-256 of the raw bytes, surrounding Markdown included.
    const written = writePackSources(root, entries, 'absent');
    assert.equal(written.revision, sha256Revision(fs.readFileSync(file)));
    assert.deepEqual(readPackSources(root), { ok: true, sources: entries, revision: written.revision });
    fs.appendFileSync(file, '\nA note outside the block.\n');
    const annotated = readPackSources(root);
    assert.equal(annotated.ok, true);
    assert.deepEqual(annotated.ok && annotated.sources, entries);
    assert.equal(annotated.ok && annotated.revision, sha256Revision(fs.readFileSync(file)));
    assert.notEqual(annotated.ok && annotated.revision, written.revision);

    // A save regenerates the whole file, as its header says, so prose outside the block is not kept.
    const resaved = writePackSources(root, entries, annotated.ok ? annotated.revision : '');
    assert.equal(fs.readFileSync(file, 'utf8'), document);
    assert.equal(resaved.revision, written.revision);
    const header = document.replace(/\s+/g, ' ');
    assert.ok(header.includes('regenerates the whole file'), 'the header names what a save does');
    assert.ok(header.includes('text outside the JSON block is not kept'));
  } finally {
    cleanup(parent);
  }
});

test('T007 saved sources: built-ins, keys, counts, and every field beyond the two entry shapes are refused, never saved', () => {
  const { parent, root, file } = createSourcesWorkspace();
  try {
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    const described = describePackSources({ root, sources: [remoteEntry(1)], builtins });
    assert.equal(described.ok, true);
    const attempts = [
      described.ok ? described.sources : [],
      builtins,
      [{ ...remoteEntry(1), count: 3 }],
      [{ ...remoteEntry(1), addedAt: '2026-10-03T00:00:00Z' }],
      [{ type: 'local', location: '../x', alias: 'x', priority: 1 }],
      [{ type: 'remote', repository: 'https://github.com/acme/x' }],
    ];
    for (const attempt of attempts) {
      assert.throws(() => serializePackSourcesDocument(attempt), refusal('unavailable'));
      assert.throws(() => writePackSources(root, attempt, 'absent'), refusal('unavailable'));
    }
    assert.equal(exists(file), false, 'a refused list must not create the file');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), []);
  } finally {
    cleanup(parent);
  }
});

test('T007 saved sources: malformed, unsafe, multiple-block, unknown-field, repeated, and over-limit documents are unavailable, never empty', () => {
  const { parent, root, file } = createSourcesWorkspace();
  try {
    const entries = (...sources) => sourcesBlock(JSON.stringify({ sources }));
    const empty = sourcesBlock('{"sources":[]}');
    const cases = [
      { name: 'no JSON block', content: '# Pack Sources\n', expected: /exactly one fenced JSON block \(found 0\)/ },
      { name: 'two JSON blocks', content: `${empty}\n${empty}`, expected: /exactly one fenced JSON block \(found 2\)/ },
      { name: 'malformed JSON', content: sourcesBlock('{nope}'), expected: /malformed JSON/ },
      { name: 'array root', content: sourcesBlock('[]'), expected: /JSON must contain only sources/ },
      { name: 'unknown root field', content: sourcesBlock('{"sources":[],"version":1}'), expected: /JSON must contain only sources/ },
      { name: 'missing sources', content: sourcesBlock('{}'), expected: /JSON must contain only sources/ },
      { name: 'sources that is not a list', content: sourcesBlock('{"sources":{}}'), expected: /sources must be a list/ },
      { name: 'entry that is not an object', content: sourcesBlock('{"sources":["x"]}'), expected: /sources\[0\] must be an object/ },
      { name: 'unknown entry field', content: entries({ ...remoteEntry(1), alias: 'a' }), expected: /sources\[0\] has unsupported or missing fields/ },
      { name: 'persisted key', content: entries({ ...remoteEntry(1), key: 'src_1' }), expected: /unsupported or missing fields/ },
      { name: 'remote without a ref', content: entries({ type: 'remote', repository: 'https://github.com/acme/x' }), expected: /unsupported or missing fields/ },
      { name: 'unknown type', content: entries({ type: 'ssh', location: 'x' }), expected: /sources\[0\]\.type must be "remote" or "local"/ },
      { name: 'credentials in a repository', content: entries({ ...remoteEntry(1), repository: 'https://user:s3cr3t@github.com/acme/x' }), expected: /sources\[0\]\.repository must be a public https:\/\/github\.com\/<owner>\/<repo> repository/ },
      { name: 'explicit port', content: entries({ ...remoteEntry(1), repository: 'https://github.com:443/acme/x' }), expected: /sources\[0\]\.repository must be a public/ },
      { name: 'non-canonical repository', content: entries({ ...remoteEntry(1), repository: 'https://github.com/acme/x.git' }), expected: /must be written https:\/\/github\.com\/acme\/x/ },
      { name: 'leading-dash ref', content: entries(remoteEntry(1, '--upload-pack=x')), expected: /sources\[0\]\.ref is not a valid ref/ },
      { name: 'ref with two periods', content: entries(remoteEntry(1, 'a..b')), expected: /not a valid ref/ },
      { name: 'overlong ref', content: entries(remoteEntry(1, 'a'.repeat(129))), expected: /not a valid ref/ },
      { name: 'URL as a local location', content: entries({ type: 'local', location: 'file:///tmp/x' }), expected: /sources\[0\]\.location must be one trimmed line .* not a URL/ },
      { name: 'untrimmed local location', content: entries({ type: 'local', location: ' ../x' }), expected: /one trimmed line/ },
      { name: 'overlong local location', content: entries({ type: 'local', location: 'x'.repeat(2049) }), expected: /one trimmed line/ },
      { name: 'a ninth source', content: entries(...Array.from({ length: 9 }, (_, index) => remoteEntry(index))), expected: /lists 9 sources; at most 8 can be added/ },
      { name: 'the same repository at another ref', content: entries(remoteEntry(1, 'main'), remoteEntry(1, 'v2')), expected: /sources\[1\] repeats sources\[0\]/ },
      { name: 'the same repository in another case', content: entries(remoteEntry(1), { ...remoteEntry(1), repository: 'https://github.com/ACME/Pack-1' }), expected: /sources\[1\] repeats sources\[0\]/ },
      { name: 'the same folder with a trailing separator', content: entries({ type: 'local', location: '../a' }, { type: 'local', location: '../a/' }), expected: /sources\[1\] repeats sources\[0\]/ },
      { name: 'a document over its size limit', content: `${empty}${' '.repeat(65_536)}`, expected: /larger than 65536 bytes/ },
      { name: 'invalid UTF-8', content: Buffer.concat([Buffer.from(empty), Buffer.from([0xff, 0xfe])]), expected: /not valid UTF-8/ },
    ];
    for (const { name, content, expected } of cases) {
      assert.throws(
        () => parsePackSourcesDocument(content),
        (error) => refusal('unavailable')(error) && expected.test(error.message) && !error.message.includes('s3cr3t'),
        name,
      );
      fs.writeFileSync(file, content);
      const bytes = fs.readFileSync(file);
      const read = readPackSources(root);
      assert.equal(read.ok, false, name);
      assert.match(read.ok ? '' : read.error, expected, name);
      assert.equal('sources' in read, false, `${name}: unavailable is never an empty list`);
      assert.deepEqual(fs.readFileSync(file), bytes, `${name}: reading must not change the file`);
    }

    // The bounds themselves are valid.
    assert.equal(
      parsePackSourcesDocument(entries(...Array.from({ length: MAX_ADDED_SOURCES }, (_, index) => remoteEntry(index)))).length,
      8,
    );
    const padded = `${empty}${' '.repeat(65_536 - Buffer.byteLength(empty))}`;
    assert.equal(Buffer.byteLength(padded), 65_536);
    assert.deepEqual(parsePackSourcesDocument(padded), []);
  } finally {
    cleanup(parent);
  }
});

test('T007 saved sources: the 64 KiB cap counts every byte of the file, is exact at 65,536 and 65,537, and a refusal never truncates or resets', () => {
  const { parent, root, file } = createSourcesWorkspace();
  try {
    const entries = [remoteEntry(1), { type: 'local', location: '../team-packs' }];
    const json = JSON.stringify({ sources: entries });
    const atLimit = sourcesDocumentOfSize(65_536, json);
    const overLimit = sourcesDocumentOfSize(65_537, json);
    assert.equal(Buffer.byteLength(atLimit), 65_536);
    assert.equal(Buffer.byteLength(overLimit), 65_537);
    assert.ok(overLimit.length < 65_536, 'the cap counts bytes, not characters');

    // Exactly 64 KiB, surrounding Markdown included, is a complete document.
    assert.deepEqual(parsePackSourcesDocument(atLimit), entries);
    assert.deepEqual(parsePackSourcesDocument(Buffer.from(atLimit)), entries);
    fs.writeFileSync(file, atLimit);
    assert.deepEqual(readPackSources(root), { ok: true, sources: entries, revision: sha256Revision(atLimit) });

    // One more byte makes it unavailable, never an empty list, and the file is never cut down to fit.
    for (const bytes of [overLimit, Buffer.from(overLimit)]) {
      assert.throws(
        () => parsePackSourcesDocument(bytes),
        (error) => refusal('unavailable')(error) && /larger than 65536 bytes/.test(error.message),
      );
    }
    fs.writeFileSync(file, overLimit);
    const unreadable = readPackSources(root);
    assert.equal(unreadable.ok, false);
    assert.match(unreadable.ok ? '' : unreadable.error, /larger than 65536 bytes/);
    assert.equal('sources' in unreadable, false, 'unavailable is never an empty list');
    assert.equal(fs.readFileSync(file, 'utf8'), overLimit, 'reading never truncates');

    // A save cannot reset a list it cannot read, even when handed that file's own hash.
    assert.throws(() => writePackSources(root, [], sha256Revision(overLimit)), refusal('unavailable'));
    assert.equal(fs.readFileSync(file, 'utf8'), overLimit);
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['pack-sources.md'], 'no temporary or backup residue');

    // A document at the cap is fully usable: a save regenerates it as the canonical, much smaller one.
    fs.writeFileSync(file, atLimit);
    const grown = [...entries, remoteEntry(2)];
    const saved = writePackSources(root, grown, sha256Revision(atLimit));
    assert.deepEqual(readPackSources(root), { ok: true, sources: grown, revision: saved.revision });
    assert.ok(fs.statSync(file).size < 1_024);

    // The longest list a save can write still fits the cap, so a valid save is never refused or cut.
    const widest = Array.from({ length: MAX_ADDED_SOURCES }, (_, index) => ({ type: 'local', location: `${'\\'.repeat(2046)}${index}x` }));
    const longest = serializePackSourcesDocument(widest);
    assert.ok(Buffer.byteLength(longest) <= 65_536, `${Buffer.byteLength(longest)} bytes`);
    assert.deepEqual(parsePackSourcesDocument(longest), widest);
    fs.rmSync(file);
    const widestSaved = writePackSources(root, widest, 'absent');
    assert.equal(fs.readFileSync(file, 'utf8'), longest);
    assert.deepEqual(readPackSources(root), { ok: true, sources: widest, revision: widestSaved.revision });
  } finally {
    cleanup(parent);
  }
});

test('T007 saved sources: a saved local location is accepted at 2,048 UTF-8 bytes and refused at 2,049, by bytes not characters, without truncation', () => {
  const { parent, root, file } = createSourcesWorkspace();
  try {
    const widths = [
      ['one-byte', 'x'.repeat(2048), 'x'.repeat(2049)],
      ['two-byte', '\u00e9'.repeat(1024), `${'\u00e9'.repeat(1024)}x`],
      ['three-byte', `${'\u20ac'.repeat(682)}ab`, '\u20ac'.repeat(683)],
      ['four-byte', '\u{1F600}'.repeat(512), `${'\u{1F600}'.repeat(512)}x`],
    ];
    // The same JSON plainly, and with every non-ASCII code unit written as a \u escape: the bound is on the decoded text.
    const plain = (/** @type {string} */ text) => text;
    const escaped = (/** @type {string} */ text) => text.replace(/[^\x00-\x7f]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`);
    for (const [kind, atLimit, overLimit] of widths) {
      assert.equal(Buffer.byteLength(atLimit), 2048, kind);
      assert.equal(Buffer.byteLength(overLimit), 2049, kind);

      // A hand-edited document.
      for (const spell of [plain, escaped]) {
        const documentFor = (/** @type {string} */ location) => sourcesBlock(spell(JSON.stringify({ sources: [{ type: 'local', location }] })));
        assert.deepEqual(parsePackSourcesDocument(documentFor(atLimit)), [{ type: 'local', location: atLimit }], kind);
        assert.throws(
          () => parsePackSourcesDocument(documentFor(overLimit)),
          (error) => refusal('unavailable')(error) && /sources\[0\]\.location must be one trimmed line of at most 2048 bytes/.test(error.message),
          kind,
        );
        fs.writeFileSync(file, documentFor(overLimit));
        const unreadable = readPackSources(root);
        assert.equal(unreadable.ok, false, kind);
        assert.equal('sources' in unreadable, false, `${kind}: unavailable is never an empty list`);
        assert.equal(fs.readFileSync(file, 'utf8'), documentFor(overLimit), `${kind}: reading never truncates`);
      }

      // A save keeps the whole accepted location, and refuses the longer one before writing anything.
      fs.rmSync(file, { force: true });
      const saved = writePackSources(root, [{ type: 'local', location: atLimit }], 'absent');
      const savedBytes = fs.readFileSync(file);
      assert.deepEqual(readPackSources(root), { ok: true, sources: [{ type: 'local', location: atLimit }], revision: saved.revision }, kind);
      assert.throws(() => serializePackSourcesDocument([{ type: 'local', location: overLimit }]), refusal('unavailable'), kind);
      assert.throws(() => writePackSources(root, [{ type: 'local', location: overLimit }], saved.revision), refusal('unavailable'), kind);
      assert.deepEqual(fs.readFileSync(file), savedBytes, `${kind}: a refused save leaves the saved list as it was`);
      assert.deepEqual(fs.readdirSync(path.dirname(file)), ['pack-sources.md'], kind);
    }
  } finally {
    cleanup(parent);
  }
});

test('T007 source validation: only a public https://github.com/<owner>/<repo> remote is accepted, rebuilt from validated parts', () => {
  const { parent, root } = createSourcesWorkspace();
  try {
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    const validate = (/** @type {unknown} */ location, /** @type {unknown} */ ref) => validateNewSource({ root, sources: [], builtins, location, ref });

    // Letter case, `.git`, a trailing slash, and the scheme's case never change the key.
    const canonical = validate('https://github.com/Acme/Dude-Packs');
    assert.deepEqual(canonical.entry, { type: 'remote', repository: 'https://github.com/Acme/Dude-Packs', ref: 'main' });
    for (const spelling of [
      'https://github.com/acme/dude-packs',
      'https://github.com/Acme/Dude-Packs.git',
      'https://github.com/Acme/Dude-Packs/',
      'HTTPS://github.com/Acme/Dude-Packs',
    ]) {
      const accepted = validate(spelling);
      assert.equal(accepted.entry.type === 'remote' && accepted.entry.repository.toLowerCase(), 'https://github.com/acme/dude-packs', spelling);
      assert.equal(accepted.source.key, canonical.source.key, spelling);
    }

    // 096 T006: a GitHub folder URL names a folder in the repository at its ref, saved as given, never with a catalog folder added.
    const folder = validate('https://github.com/Acme/Dude-Packs/tree/main/packs/');
    assert.deepEqual(folder.entry, { type: 'remote', repository: 'https://github.com/Acme/Dude-Packs', ref: 'main', folder: 'packs' });
    assert.deepEqual(validate('https://github.com/acme/dude-packs/tree/v2/catalogs/team', 'release').entry,
      { type: 'remote', repository: 'https://github.com/acme/dude-packs', ref: 'release', folder: 'catalogs/team' },
      'an explicit ref replaces the URL\'s');
    assert.notEqual(folder.source.key, canonical.source.key, 'a folder is not its repository\'s root');
    assert.equal(validate('https://github.com/acme/dude-packs/tree/v9/packs').source.key, folder.source.key, 'a ref is not identity');
    assert.notEqual(validate('https://github.com/acme/dude-packs/tree/main/other').source.key, folder.source.key);

    const refused = [
      ['https://user:s3cr3t@github.com/acme/x', 'credentials'],
      ['https://s3cr3t@github.com/acme/x', 'credentials'],
      ['https://github.com@evil.example/acme/x', 'credentials'],
      ['https://github.com:443/acme/x', 'invalid_location', /port number/],
      ['https://github.com:8443/acme/x', 'invalid_location', /port number/],
      ['http://github.com/acme/x', 'invalid_location', /Other transports are not supported/],
      ['git://github.com/acme/x', 'invalid_location', /Other transports are not supported/],
      ['ssh://git@github.com/acme/x', 'invalid_location', /Other transports are not supported/],
      ['git@github.com:acme/x.git', 'invalid_location', /SSH addresses are not supported/],
      ['file:///tmp/x', 'invalid_location', /Other transports are not supported/],
      ['ext::sh -c touch% /tmp/pwned', 'invalid_location', /Other transports are not supported/],
      ['https://gitlab.com/acme/x', 'invalid_location', /Other hosts are not supported/],
      ['https://gist.github.com/acme/x', 'invalid_location', /Other hosts are not supported/],
      ['https://github.com.evil.example/acme/x', 'invalid_location', /Other hosts are not supported/],
      ['https://evil.example/github.com/acme/x', 'invalid_location', /Other hosts are not supported/],
      ['https://github.com./acme/x', 'invalid_location', /Other hosts are not supported/],
      ['https://GitHub.com/acme/x', 'invalid_location', /Other hosts are not supported/],
      ['https:github.com/acme/x', 'invalid_location', /complete https:\/\/ URL/],
      ['https://github.com\\acme\\x', 'invalid_location', /backslashes and encoded slashes/],
      ['https://github.com/acme%2Fx', 'invalid_location', /backslashes and encoded slashes/],
      ['https://github.com/acme%5Cx', 'invalid_location', /backslashes and encoded slashes/],
      ['https://github.com/acme/x?tab=readme', 'invalid_location', /query or fragment/],
      ['https://github.com/acme/x#readme', 'invalid_location', /query or fragment/],
      // A file, a bare tree/<ref>, or a folder URL whose parts cannot be read names both forms.
      ['https://github.com/acme/x/tree/main', 'invalid_location', /Use a repository URL, .* or a folder URL, /],
      ['https://github.com/acme/x/blob/main/packs/pack.md', 'invalid_location', /Use a repository URL/],
      ['https://github.com/acme/x/tree/-main/packs', 'invalid_location', /Use a repository URL/],
      ['https://github.com/acme/x/tree/main/a/../b', 'invalid_location', /Use a repository URL/],
      ['https://github.com/acme', 'invalid_location', /Use a repository URL/],
      ['https://github.com/', 'invalid_location', /Use a repository URL/],
      ['https://github.com', 'invalid_location', /Use a repository URL/],
      ['https://github.com/acme/x//', 'invalid_location', /Use a repository URL/],
      ['https://github.com/acme/..', 'invalid_location', /Use a repository URL/],
      ['https://github.com/ac me/x', 'invalid_location', /Use a repository URL/],
      ['https://github.com/acme/x.git.git', 'invalid_location', /Use a repository URL/],
      [' https://github.com/acme/x', 'invalid_location', /one line, without surrounding spaces/],
      ['https://github.com/acme/x\n', 'invalid_location', /one line, without surrounding spaces/],
      ['https://github.com/acme/x\u0000', 'invalid_location', /one line, without surrounding spaces/],
      ['https://github.com/acme/x\u2028', 'invalid_location', /one line, without surrounding spaces/],
      ['   ', 'invalid_location', /Enter a GitHub repository URL or a local folder/],
      ['', 'invalid_location', /Enter a GitHub repository URL or a local folder/],
      [undefined, 'invalid_location', /Enter a GitHub repository URL or a local folder/],
      [5, 'invalid_location', /Enter a GitHub repository URL or a local folder/],
    ];
    for (const [location, code = 'invalid_location', message] of refused) {
      assert.throws(
        () => validate(location),
        (error) => refusal(code)(error)
          && (!message || message.test(error.message))
          && !error.message.includes('s3cr3t')
          && !error.message.includes('evil.example'),
        String(location),
      );
    }

    // A URL-shaped value is judged as a URL, so it is never retried as a folder.
    for (const location of ['https://github.com/acme/folder-name/x/y', 'file:///tmp', 'ext::x']) {
      assert.throws(
        () => validate(location),
        (error) => error instanceof PackSourceError && !error.code.startsWith('local_'),
        location,
      );
    }
  } finally {
    cleanup(parent);
  }
});

test('T007 source validation: a ref is 1-128 safe characters without a leading dash or two periods, and only a remote has one', () => {
  const { parent, root } = createSourcesWorkspace();
  try {
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    const location = 'https://github.com/acme/dude-packs';
    const validate = (/** @type {string} */ place, /** @type {unknown} */ ref) => validateNewSource({ root, sources: [], builtins, location: place, ref });

    for (const omitted of [undefined, null, '']) assert.equal(validate(location, omitted).entry.type === 'remote' && validate(location, omitted).entry.ref, 'main');
    for (const ref of ['main', 'v1.0.0', 'release/1.2', 'feature_x.y-z', 'a'.repeat(128), '7'.repeat(40)]) {
      const entry = validate(location, ref).entry;
      assert.equal(entry.type === 'remote' && entry.ref, ref);
    }
    for (const ref of ['-x', '--upload-pack=touch', 'a'.repeat(129), 'a..b', '..', '.hidden', '/main', 'main ', ' main', 'a b', 'a:b', 'a\\b', 'caf\u00e9', 5, {}]) {
      assert.throws(() => validate(location, ref), refusal('invalid_ref'), JSON.stringify(ref));
    }

    // A local folder has no ref, and a supplied one is refused rather than ignored.
    const team = createSourceFolder(parent, 'team-packs');
    assert.throws(() => validate(team, 'main'), refusal('ref_not_applicable'));
    assert.deepEqual(validate(team, '').entry, { type: 'local', location: team });
    assert.deepEqual(validate(team, undefined).entry, { type: 'local', location: team });
  } finally {
    cleanup(parent);
  }
});

test('T007 source validation: a location is one trimmed line of at most 2,048 UTF-8 bytes', () => {
  const { parent, root } = createSourcesWorkspace();
  try {
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    const validate = (/** @type {string} */ location) => validateNewSource({ root, sources: [], builtins, location });
    const atLimit = ['x'.repeat(2048), `${'\u20ac'.repeat(682)}ab`];
    const overLimit = ['x'.repeat(2049), '\u20ac'.repeat(683), `${'\u20ac'.repeat(682)}abc`];
    for (const location of atLimit) {
      assert.equal(Buffer.byteLength(location), 2048);
      // Within the bound the value is judged as a folder, which does not exist.
      assert.throws(() => validate(location), refusal('local_missing'));
    }
    for (const location of overLimit) {
      assert.ok(Buffer.byteLength(location) > 2048);
      assert.throws(() => validate(location), refusal('invalid_location'));
    }
    for (const location of ['two\nlines', 'tab\there', 'bell\u0007', ' leading', 'trailing ', '\ud800lone-surrogate']) {
      assert.throws(() => validate(location), refusal('invalid_location'), JSON.stringify(location));
    }
  } finally {
    cleanup(parent);
  }
});

test('T007 source validation: a local source is an existing folder read as given, one pack or a folder of packs, never the workspace library', () => {
  const { parent, root } = createSourcesWorkspace();
  try {
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    const validate = (/** @type {string} */ location) => validateNewSource({ root, sources: [], builtins, location });
    const team = createSourceFolder(parent, 'team-packs');
    createSourceFolder(parent, 'empty-packs', []);
    const single = path.join(parent, 'single-pack');
    fs.mkdirSync(single);
    fs.writeFileSync(path.join(single, 'pack.md'), '---\nname: solo\ndescription: "solo"\n---\n');

    // Absolute and workspace-relative spellings are saved as typed and share one identity.
    const absolute = validate(team);
    const relative = validate('../team-packs');
    assert.deepEqual(absolute.entry, { type: 'local', location: team });
    assert.deepEqual(relative.entry, { type: 'local', location: '../team-packs' });
    assert.equal(absolute.source.type === 'local' && absolute.source.root, fs.realpathSync(team));
    assert.equal(relative.source.key, absolute.source.key);
    assert.deepEqual(validate('../single-pack').entry, { type: 'local', location: '../single-pack' }, 'one pack, its own pack.md');
    // A folder of packs is valid whatever its name, even the old catalog folder of another checkout.
    const named = createSourceFolder(path.join(parent, 'checkout', 'library'), 'packs');
    assert.equal(validate(named).entry.type, 'local');

    assert.throws(() => validate('../does-not-exist'), refusal('local_missing'));
    assert.throws(() => validate(path.join(team, 'one', 'pack.md')), refusal('local_missing'), 'a file is not a folder');
    assert.throws(() => validate('C:\\definitely\\missing\\packs'), refusal('local_missing'), 'a Windows drive path is a folder, not a URL');
    // No pack.md at the location or in a folder directly inside it: nothing deeper is searched, and no catalog folder is appended.
    for (const location of ['../empty-packs', path.join(parent, 'checkout'), '.']) {
      assert.throws(
        () => validate(location),
        (error) => refusal('local_layout')(error) && error.message === 'The location is not one pack or a folder of packs.',
        location,
      );
    }
    for (const own of ['packs', path.join(root, 'packs'), '../workspace/packs', `${path.join(root, 'packs')}${path.sep}`, path.join(root, 'packs', '..', 'packs')]) {
      assert.throws(() => validate(own), refusal('own_library'), own);
    }
  } finally {
    cleanup(parent);
  }
});

test('T007 source validation: a local source is read at its real folder, so a link to the workspace catalog is still its own library', { skip: process.platform === 'win32' }, () => {
  const { parent, root } = createSourcesWorkspace();
  try {
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    const validate = (/** @type {string} */ location) => validateNewSource({ root, sources: [], builtins, location });
    const team = createSourceFolder(parent, 'team-packs');
    const linked = path.join(parent, 'linked-team');
    fs.symlinkSync(team, linked, 'dir');
    const viaLink = validate(linked);
    assert.equal(viaLink.source.type === 'local' && viaLink.source.root, fs.realpathSync(team));
    assert.equal(viaLink.source.key, validate(team).source.key);
    const alias = path.join(parent, 'catalog-alias');
    fs.symlinkSync(path.join(root, 'packs'), alias, 'dir');
    assert.throws(() => validate(alias), refusal('own_library'));
  } finally {
    cleanup(parent);
  }
});

test('T007 source validation: a repeated identity, even at another ref, and a ninth source are refused', () => {
  const { parent, root } = createSourcesWorkspace();
  try {
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    const upstream = builtins.find((builtin) => builtin.builtin === 'bundle-upstream');
    const first = validateNewSource({ root, sources: [], builtins, location: 'https://github.com/acme/dude-packs' });
    const saved = [first.entry];
    for (const [location, ref] of [
      ['https://github.com/acme/dude-packs'],
      ['https://github.com/acme/dude-packs', 'v2'],
      ['https://github.com/ACME/Dude-Packs.git/', 'main'],
    ]) {
      assert.throws(
        () => validateNewSource({ root, sources: saved, builtins, location, ref }),
        (error) => refusal('duplicate')(error) && error.key === first.source.key,
        location,
      );
    }
    // The bundle upstream's own location, its repository at the catalog folder it is read at, is already a source;
    // its repository root and its other folders are locations of their own.
    for (const [location, ref] of [['https://github.com/E-G-C/dude/tree/main/packs'], ['https://github.com/e-g-c/DUDE/tree/v9/packs', 'v2']]) {
      assert.throws(
        () => validateNewSource({ root, sources: saved, builtins, location, ref }),
        (error) => refusal('duplicate')(error) && error.key === upstream?.key,
        location,
      );
    }
    for (const location of ['https://github.com/E-G-C/dude', 'https://github.com/E-G-C/dude/tree/main/docs']) {
      assert.equal(validateNewSource({ root, sources: saved, builtins, location }).entry.type, 'remote', location);
    }

    // One folder spelled several ways is one source.
    const team = createSourceFolder(parent, 'team-packs');
    const local = validateNewSource({ root, sources: [], builtins, location: team });
    const spellings = [`${team}${path.sep}`, '../team-packs', path.join(team, '..', 'team-packs'), path.join(team, 'library', '..')];
    if (process.platform === 'win32') spellings.push(team.toUpperCase());
    for (const location of spellings) {
      assert.throws(
        () => validateNewSource({ root, sources: [local.entry], builtins, location }),
        (error) => refusal('duplicate')(error) && error.key === local.source.key,
        location,
      );
    }

    // Eight sources are accepted. The ninth is refused before its own checks.
    assert.equal(MAX_ADDED_SOURCES, 8);
    let list = [];
    for (let index = 0; index < MAX_ADDED_SOURCES; index += 1) {
      list = [...list, validateNewSource({ root, sources: list, builtins, location: `https://github.com/acme/pack-${index}` }).entry];
    }
    assert.equal(list.length, 8);
    assert.deepEqual(parsePackSourcesDocument(serializePackSourcesDocument(list)), list);
    for (const location of ['https://github.com/acme/pack-8', 'not even a location\n']) {
      assert.throws(() => validateNewSource({ root, sources: list, builtins, location }), refusal('limit'));
    }
  } finally {
    cleanup(parent);
  }
});

test('T007 source identity: keys are opaque, ignore the ref, cover the built-ins, and keep an unresolvable folder', () => {
  const { parent, root } = createSourcesWorkspace();
  try {
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    assert.deepEqual(builtins.map((builtin) => builtin.builtin), ['local-library', 'bundle-upstream']);
    const [library, upstream] = builtins;
    assert.equal(library.type === 'local' && library.root, fs.realpathSync(path.join(root, 'packs')));
    assert.deepEqual(upstream.type === 'remote' && [upstream.repository, upstream.ref, upstream.folder], [UPSTREAM.source_repo, 'main', 'packs']);
    assert.deepEqual(
      describeBuiltinSources({ root, upstream: UPSTREAM }).map((builtin) => builtin.key),
      builtins.map((builtin) => builtin.key),
      'keys are derived the same way on every read',
    );
    const team = createSourceFolder(parent, 'team-packs');
    const described = (/** @type {import('../dude-engine/lib/pack-sources.mjs').PackSource[]} */ sources) => {
      const result = describePackSources({ root, sources, builtins });
      assert.equal(result.ok, true, JSON.stringify(result));
      return result.ok ? result.sources : [];
    };

    const [one] = described([remoteEntry(1, 'main')]);
    const [otherRef] = described([{ ...remoteEntry(1, 'v2'), repository: 'https://github.com/ACME/Pack-1' }]);
    assert.equal(one.key, otherRef.key, 'neither the ref nor letter case is identity');
    const [byRelative] = described([{ type: 'local', location: '../team-packs' }]);
    const [byAbsolute] = described([{ type: 'local', location: team }]);
    assert.equal(byRelative.key, byAbsolute.key);
    // A folder of a repository is a source of its own; its ref is not identity either.
    const [folderOne] = described([{ ...remoteEntry(1, 'main'), folder: 'packs' }]);
    assert.equal(described([{ ...remoteEntry(1, 'v2'), folder: 'packs' }])[0].key, folderOne.key);
    // The upstream's repository root, saved, is not the upstream itself, which is read at the catalog folder.
    const [upstreamRoot] = described([{ type: 'remote', repository: UPSTREAM.source_repo, ref: 'main' }]);
    const keys = [library.key, upstream.key, one.key, byAbsolute.key, folderOne.key, upstreamRoot.key];
    assert.equal(new Set(keys).size, 6, 'every source, built-in or added, has its own key');
    for (const key of keys) assert.match(key, /^src_[0-9a-f]{32}$/);

    // A folder that cannot be resolved still has a key, so a saved entry is never dropped.
    const [gone] = described([{ type: 'local', location: '../gone' }]);
    assert.equal(gone.type === 'local' && gone.root, null);
    assert.match(gone.key, /^src_[0-9a-f]{32}$/);
    assert.equal(described([{ type: 'local', location: '../gone/' }])[0].key, gone.key);

    // Two entries that are one source make the list unavailable.
    for (const sources of [
      [{ type: 'local', location: team }, { type: 'local', location: '../team-packs' }],
      [{ ...remoteEntry(1, 'main'), folder: 'packs' }, { ...remoteEntry(1, 'v2'), repository: 'https://github.com/ACME/Pack-1', folder: 'packs' }],
    ]) {
      const result = describePackSources({ root, sources: /** @type {any} */ (sources), builtins });
      assert.equal(result.ok, false);
      assert.match(result.ok ? '' : result.error, /sources\[\d\] repeats another source/);
      assert.throws(
        () => validateNewSource({ root, sources: /** @type {any} */ (sources), builtins, location: 'https://github.com/acme/other' }),
        refusal('unavailable'),
      );
    }

    // The library exists only while its catalog folder does, and the upstream only while the manifest names one.
    assert.deepEqual(describeBuiltinSources({ root, upstream: null }).map((builtin) => builtin.builtin), ['local-library']);
    fs.rmSync(path.join(root, 'packs'), { recursive: true });
    assert.deepEqual(describeBuiltinSources({ root, upstream: { source_repo: 'https://github.com/E-G-C/dude' } }).map((builtin) => [builtin.builtin, builtin.type === 'remote' && builtin.ref]), [['bundle-upstream', 'main']]);
    assert.deepEqual(describeBuiltinSources({ root, upstream: null }), []);

    // 096 T006: both built-ins follow packs_path. A setting that cannot be used still lists the library, unresolved and
    // named exactly as written, and the upstream names no folder; a missing selected folder lists no library.
    const manifest = (/** @type {unknown} */ packsPath) => fs.writeFileSync(path.join(root, '.dude', 'metadata', 'bundle-manifest.md'),
      `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify({ source_repo: UPSTREAM.source_repo, packs_path: packsPath })}\n\`\`\`\n`);
    manifest('./resources/capabilities/');
    assert.deepEqual(readBuiltinCatalog(root), { packsPath: 'resources/capabilities', written: 'resources/capabilities' });
    assert.deepEqual(describeBuiltinSources({ root, upstream: UPSTREAM }).map((builtin) => builtin.builtin), ['bundle-upstream']);
    fs.mkdirSync(path.join(root, 'resources', 'capabilities'), { recursive: true });
    const nested = describeBuiltinSources({ root, upstream: UPSTREAM });
    assert.deepEqual(nested.map((builtin) => [builtin.builtin, builtin.type === 'local' ? [builtin.location, builtin.root] : builtin.folder]),
      [['local-library', ['resources/capabilities', fs.realpathSync(path.join(root, 'resources', 'capabilities'))]], ['bundle-upstream', 'resources/capabilities']]);
    for (const [value, written] of [['../x', '../x'], ['', ''], [5, '5']]) {
      manifest(value);
      const unusable = describeBuiltinSources({ root, upstream: UPSTREAM });
      assert.deepEqual(unusable.map((builtin) => [builtin.builtin, builtin.type === 'local' ? [builtin.location, builtin.root] : builtin.folder]),
        [['local-library', [written, null]], ['bundle-upstream', undefined]], String(value));
      assert.deepEqual(readBuiltinCatalog(root), { packsPath: null, written });
    }
  } finally {
    cleanup(parent);
  }
});

test('T007 source matching: recorded provenance matches by repository ignoring ref, or by real folder, never by pack name', () => {
  const { parent, root } = createSourcesWorkspace();
  try {
    const team = createSourceFolder(parent, 'team-packs');
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    const [library, upstream] = builtins;
    const result = describePackSources({
      root,
      builtins,
      sources: [
        { type: 'remote', repository: 'https://github.com/acme/dude-packs', ref: 'main' },
        { type: 'local', location: '../team-packs' },
        { type: 'local', location: '../gone' },
      ],
    });
    assert.equal(result.ok, true);
    const [acme, folder, gone] = result.ok ? result.sources : [];
    const realTeam = fs.realpathSync(team);

    // What Compose records: the library's real catalog folder, unmarked, and an added source's full location, marked custom.
    const recorded = {
      library: { type: 'local', location: fs.realpathSync(path.join(root, 'packs')) },
      folder: { type: 'local', location: realTeam, custom: true },
      insideFolder: { type: 'local', location: path.join(realTeam, 'one'), custom: true },
      acme: { type: 'remote', repository: 'https://github.com/ACME/Dude-Packs.git', requested_ref: 'main', resolved_commit: 'a'.repeat(40), custom: true },
      upstream: { type: 'remote', repository: 'https://github.com/E-G-C/dude', requested_ref: 'latest', resolved_commit: 'b'.repeat(40) },
    };
    for (const [name, source] of [['library', library], ['folder', folder], ['acme', acme], ['upstream', upstream]]) {
      const matched = Object.entries(recorded)
        .filter(([, record]) => matchesRecordedSource(source, record))
        .map(([recordName]) => recordName);
      assert.deepEqual(matched, [name], `${name} matches only its own record; a folder inside an added source is not that source`);
    }
    assert.equal(matchesRecordedSource(gone, recorded.folder), false, 'an unresolvable folder matches nothing');
    // 096 T006: an unmarked record follows the built-ins, so it never comes from a saved source, whatever location it records.
    const { custom: _folder, ...unmarkedFolder } = recorded.folder;
    const { custom: _acme, ...unmarkedAcme } = recorded.acme;
    assert.equal(matchesRecordedSource(folder, unmarkedFolder), false);
    assert.equal(matchesRecordedSource(acme, unmarkedAcme), false);

    for (const garbage of [
      null, undefined, 'x', 5, {}, { type: 'local' }, { type: 'remote' },
      { type: 'local', location: '../team-packs' }, { type: 'local', location: 5 }, { type: 'remote', repository: 5 },
    ]) {
      for (const source of [library, folder, acme, upstream]) {
        assert.equal(matchesRecordedSource(source, garbage), false, JSON.stringify(garbage));
      }
    }

    // A bundle upstream that is not public GitHub compares as exact text.
    const odd = describeBuiltinSources({ root, upstream: { source_repo: 'file:///srv/dude.git', source_ref: 'main' } })
      .find((builtin) => builtin.builtin === 'bundle-upstream');
    assert.ok(odd);
    assert.equal(matchesRecordedSource(odd, { type: 'remote', repository: 'file:///srv/dude.git', requested_ref: 'main', resolved_commit: null }), true);
    assert.equal(matchesRecordedSource(odd, { type: 'remote', repository: 'file:///srv/other.git', requested_ref: 'main', resolved_commit: null }), false);

    // Windows folders compare without regard to letter case.
    if (process.platform === 'win32') {
      assert.equal(matchesRecordedSource(folder, { type: 'local', location: realTeam.toUpperCase(), custom: true }), true);
    }
  } finally {
    cleanup(parent);
  }
});

test('T007 saved sources: the writer swaps one file against the exact revision and refuses a stale or unreadable preimage', () => {
  const { parent, root, file } = createSourcesWorkspace();
  const metadata = path.dirname(file);
  try {
    const one = [remoteEntry(1)];
    const two = [remoteEntry(1), remoteEntry(2)];

    // Expected-missing creation, and a revision that expects a file that is not there.
    assert.throws(() => writePackSources(root, one, sha256Revision('x')), refusal('stale'));
    assert.equal(exists(file), false);
    const created = writePackSources(root, one, 'absent');
    assert.deepEqual(fs.readdirSync(metadata), ['pack-sources.md'], 'one file, no temporary or backup residue');
    const createdBytes = fs.readFileSync(file);
    assert.throws(() => writePackSources(root, two, 'absent'), refusal('stale'));
    assert.deepEqual(fs.readFileSync(file), createdBytes);

    // Replacement against the exact revision, then a stale one that is neither merged nor retried.
    const replaced = writePackSources(root, two, created.revision);
    assert.notEqual(replaced.revision, created.revision);
    assert.deepEqual(readPackSources(root), { ok: true, sources: two, revision: replaced.revision });
    assert.throws(() => writePackSources(root, [remoteEntry(3)], created.revision), refusal('stale'));
    assert.deepEqual(readPackSources(root).ok && readPackSources(root).sources, two);

    // Two writers that read the same revision: the first lands, the second is refused.
    const read = readPackSources(root);
    assert.equal(read.ok, true);
    const base = read.ok ? read.sources : [];
    const revision = read.ok ? read.revision : '';
    writePackSources(root, [...base, remoteEntry(3)], revision);
    assert.throws(() => writePackSources(root, [...base, remoteEntry(4)], revision), refusal('stale'));
    assert.deepEqual(readPackSources(root).ok && readPackSources(root).sources, [...two, remoteEntry(3)]);

    // An unreadable list is never replaced, even when the caller presents its own hash.
    const garbage = 'not a sources document';
    fs.writeFileSync(file, garbage);
    assert.throws(() => writePackSources(root, [], sha256Revision(garbage)), refusal('unavailable'));
    assert.equal(fs.readFileSync(file, 'utf8'), garbage);

    // Removing the last source leaves a valid empty list.
    fs.writeFileSync(file, serializePackSourcesDocument(one));
    const current = readPackSources(root);
    writePackSources(root, [], current.ok ? current.revision : '');
    assert.deepEqual(readPackSources(root).ok && readPackSources(root).sources, []);
    assert.deepEqual(fs.readdirSync(metadata), ['pack-sources.md']);
  } finally {
    cleanup(parent);
  }
});

test('T007 saved sources: a caught write failure keeps or restores the previous bytes and leaves no residue', () => {
  const { parent, root, file } = createSourcesWorkspace();
  const metadata = path.dirname(file);
  const originalWriteFileSync = fs.writeFileSync;
  const originalRenameSync = fs.renameSync;
  try {
    const one = [remoteEntry(1)];
    const two = [remoteEntry(1), remoteEntry(2)];
    const isTemporary = (/** @type {unknown} */ target) => typeof target === 'string' && path.basename(target).startsWith('pack-sources.md.tmp-');
    const isBackup = (/** @type {unknown} */ target) => typeof target === 'string' && path.basename(target).startsWith('pack-sources.md.backup-');

    // A failed temporary write: nothing is created, and nothing is left behind.
    fs.writeFileSync = (target, ...rest) => {
      if (isTemporary(target)) throw new Error('injected write failure');
      return originalWriteFileSync(target, ...rest);
    };
    assert.throws(() => writePackSources(root, one, 'absent'), /injected write failure/);
    fs.writeFileSync = originalWriteFileSync;
    assert.equal(exists(file), false);
    assert.deepEqual(fs.readdirSync(metadata), []);

    // A failed swap after the previous file was moved aside: the previous bytes return.
    const created = writePackSources(root, one, 'absent');
    const before = fs.readFileSync(file);
    fs.renameSync = (from, to) => {
      if (isTemporary(from)) throw new Error('injected rename failure');
      return originalRenameSync(from, to);
    };
    assert.throws(() => writePackSources(root, two, created.revision), /injected rename failure/);
    fs.renameSync = originalRenameSync;
    assert.deepEqual(fs.readFileSync(file), before);
    assert.deepEqual(fs.readdirSync(metadata), ['pack-sources.md']);

    // A failed creation swap leaves no file at all.
    fs.rmSync(file);
    fs.renameSync = (from, to) => {
      if (isTemporary(from)) throw new Error('injected rename failure');
      return originalRenameSync(from, to);
    };
    assert.throws(() => writePackSources(root, one, 'absent'), /injected rename failure/);
    fs.renameSync = originalRenameSync;
    assert.deepEqual(fs.readdirSync(metadata), []);

    // If even the restore fails, the error names where the previous bytes remain.
    writePackSources(root, one, 'absent');
    fs.renameSync = (from, to) => {
      if (isTemporary(from)) throw new Error('injected rename failure');
      if (isBackup(from)) throw new Error('injected restore failure');
      return originalRenameSync(from, to);
    };
    assert.throws(
      () => writePackSources(root, two, sha256Revision(before)),
      /previous bytes remain in pack-sources\.md\.backup-/,
    );
    fs.renameSync = originalRenameSync;
    const residue = fs.readdirSync(metadata);
    assert.equal(residue.length, 1);
    assert.deepEqual(fs.readFileSync(path.join(metadata, residue[0])), before);
  } finally {
    fs.writeFileSync = originalWriteFileSync;
    fs.renameSync = originalRenameSync;
    cleanup(parent);
  }
});

test('T007 saved sources: the add and remove sequence a Canvas caller uses works end to end through the shared API', () => {
  const { parent, root, file } = createSourcesWorkspace();
  try {
    const team = createSourceFolder(parent, 'team-packs');
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    const add = (/** @type {string} */ location) => {
      const read = readPackSources(root);
      assert.equal(read.ok, true);
      assert.ok(read.ok);
      const added = validateNewSource({ root, sources: read.sources, builtins, location });
      const saved = writePackSources(root, [...read.sources, added.entry], read.revision);
      return { key: added.source.key, revision: saved.revision };
    };
    const acme = add('https://github.com/acme/dude-packs');
    const folder = add(team);

    // The keys the adds returned are the keys every later read derives.
    const read = readPackSources(root);
    assert.ok(read.ok);
    assert.equal(read.revision, folder.revision);
    const described = describePackSources({ root, sources: read.sources, builtins });
    assert.ok(described.ok);
    assert.deepEqual(described.sources.map((source) => source.key), [acme.key, folder.key]);

    // A removal names the current key and revision, and deletes only that entry.
    const remaining = read.sources.filter((_, index) => described.sources[index].key !== acme.key);
    const removed = writePackSources(root, remaining, read.revision);
    const after = readPackSources(root);
    assert.ok(after.ok);
    assert.equal(after.revision, removed.revision);
    assert.deepEqual(after.sources, [{ type: 'local', location: team }]);
    assert.deepEqual(
      describePackSources({ root, sources: after.sources, builtins }).ok && describePackSources({ root, sources: after.sources, builtins }).sources.map((source) => source.key),
      [folder.key],
    );
    assert.throws(() => writePackSources(root, [], read.revision), refusal('stale'), 'the removed-from revision is stale');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['pack-sources.md']);
  } finally {
    cleanup(parent);
  }
});

test('T007 saved sources: an unusable sources path is unavailable and is never written through', () => {
  const { parent, root, file } = createSourcesWorkspace();
  const metadata = path.dirname(file);
  try {
    // The sources path is a folder.
    fs.mkdirSync(file);
    const asFolder = readPackSources(root);
    assert.equal(asFolder.ok, false);
    assert.match(asFolder.ok ? '' : asFolder.error, /must be a regular file/);
    assert.throws(() => writePackSources(root, [remoteEntry(1)], 'absent'), refusal('unavailable'));
    assert.equal(fs.statSync(file).isDirectory(), true);
    assert.deepEqual(fs.readdirSync(metadata), ['pack-sources.md']);
    assert.deepEqual(fs.readdirSync(file), []);

    // Its metadata folder is a file.
    fs.rmSync(metadata, { recursive: true });
    fs.writeFileSync(metadata, 'not a folder');
    assert.equal(readPackSources(root).ok, false);
    assert.throws(() => writePackSources(root, [remoteEntry(1)], 'absent'), /non-directory parent/);
    assert.equal(fs.readFileSync(metadata, 'utf8'), 'not a folder');
  } finally {
    cleanup(parent);
  }
});

test('T007 saved sources: a linked sources file or metadata folder is refused without touching its target', { skip: process.platform === 'win32' }, () => {
  const { parent, root, file } = createSourcesWorkspace();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-sources-outside-'));
  try {
    const external = path.join(outside, 'pack-sources.md');
    fs.writeFileSync(external, serializePackSourcesDocument([remoteEntry(9)]));
    const externalBytes = fs.readFileSync(external);
    fs.symlinkSync(external, file);
    assert.equal(readPackSources(root).ok, false);
    assert.throws(() => writePackSources(root, [remoteEntry(1)], sha256Revision(externalBytes)), /symbolic link/);
    assert.deepEqual(fs.readFileSync(external), externalBytes);

    fs.rmSync(file);
    fs.rmSync(path.dirname(file), { recursive: true });
    fs.symlinkSync(outside, path.dirname(file), 'dir');
    assert.equal(readPackSources(root).ok, false);
    assert.throws(() => writePackSources(root, [remoteEntry(1)], sha256Revision(externalBytes)), /symbolic link/);
    assert.deepEqual(fs.readdirSync(outside), ['pack-sources.md']);
    assert.deepEqual(fs.readFileSync(external), externalBytes);
  } finally {
    cleanup(parent);
    cleanup(outside);
  }
});

/* ------------------------------------------- T007 explicit source resolution */

test('T007 an explicit remote source is exclusive for list, add, and refresh, and never falls back', async () => {
  const remote = createRemoteCatalog();
  const manifestRemote = createRemoteCatalog();
  const root = createRoot();
  try {
    writePack(root, 'shared', [packAgent('shared', 'worker', { name: 'shared local' })], { skill: false });
    writePack(root, 'local-only', [packAgent('local-only', 'worker', { name: 'local-only local' })], { skill: false });
    writeRemotePack(remote.repo, 'shared', 'remote');
    writeRemotePack(remote.repo, 'remote-only', 'remote');
    const firstCommit = commitRemote(remote.repo, 'publish the explicit catalog');
    writeRemotePack(manifestRemote.repo, 'manifest-only', 'manifest');
    commitRemote(manifestRemote.repo, 'publish the manifest catalog');
    writeManifestSource(root, manifestRemote.source, 'main');
    const library = path.join(root, 'packs');
    const explicit = { root, library, source: remote.source, ref: 'main' };
    const unusable = { root, library, source: 'file:///definitely-missing-explicit-source', ref: 'main' };

    // list: only the explicit source's packs, though the library and the manifest have others.
    const listed = await cmdList(explicit);
    assert.equal(listed.ok, true, listed.error);
    assert.deepEqual(listed.result?.packs.map((pack) => pack.name), ['remote-only', 'shared']);
    assert.equal(listed.result?.origin, `${remote.source} @ main`);
    assertListedDescription(listed, 'shared', 'shared catalog remote');
    assert.deepEqual(
      (await cmdList({ root, library })).result?.packs.map((pack) => pack.name),
      ['local-only', 'shared'],
      'without a source the whole local catalog still wins',
    );

    // add: a pack the library also has is installed from the explicit source.
    const added = await cmdAdd({ ...explicit, name: 'shared', force: false });
    assert.equal(added.ok, true, added.error);
    assertInstalledVersion(root, 'shared', 'remote');
    assert.deepEqual(readProfile(root).installed.shared.source, {
      type: 'remote',
      repository: remote.source,
      requested_ref: 'main',
      resolved_commit: firstCommit,
    });

    // A pack only the library or only the manifest's upstream has is not found, and not taken from there.
    for (const name of ['local-only', 'manifest-only']) {
      const before = mutationSnapshot(root);
      const missing = await cmdAdd({ ...explicit, name, force: false });
      assert.equal(missing.ok, false, name);
      assert.match(missing.error || '', new RegExp(`pack "${name}" not found in source`));
      assertMutationUnchanged(root, before);
      assert.equal(readProfile(root).installed[name], undefined);
    }

    // refresh: the same source, at its new commit, though the library has a same-named pack.
    writeRemotePack(remote.repo, 'shared', 'remote-b');
    const secondCommit = commitRemote(remote.repo, 'publish the second revision');
    const preview = await cmdPreviewRefresh({ ...explicit, name: 'shared' });
    assert.equal(preview.ok, true, preview.error);
    assert.equal(preview.result.source.resolved_commit, secondCommit);
    const refreshed = await cmdRefresh({ ...explicit, name: 'shared' });
    assert.equal(refreshed.ok, true, refreshed.error);
    assertInstalledVersion(root, 'shared', 'remote-b');
    assert.equal(readProfile(root).installed.shared.source.resolved_commit, secondCommit);

    // A source that cannot be fetched is a refusal, not a reason to use the library or the manifest.
    const listFailure = await cmdList(unusable);
    assert.equal(listFailure.ok, false);
    assert.match(listFailure.error || '', /failed to fetch source/);
    const before = mutationSnapshot(root);
    const addFailure = await cmdAdd({ ...unusable, name: 'local-only', force: false });
    assert.equal(addFailure.ok, false);
    assert.match(addFailure.error || '', /failed to fetch source/);
    const refreshFailure = await cmdRefresh({ ...unusable, name: 'shared' });
    assert.equal(refreshFailure.ok, false);
    assert.match(refreshFailure.error || '', /failed to fetch source/);
    assert.equal(refreshFailure.mutation, 'none');
    assertMutationUnchanged(root, before);
  } finally {
    cleanup(root);
    cleanup(remote.parent);
    cleanup(manifestRemote.parent);
  }
});

test('T007 an explicit source without the catalog or pack, or under --no-fetch, is a refusal that ignores --library', async () => {
  const remote = createRemoteCatalog();
  const bare = createRemoteCatalog();
  const root = createRoot();
  const elsewhere = createRoot();
  try {
    writePack(root, 'shared', [packAgent('shared', 'worker', { name: 'shared local' })], { skill: false });
    writePack(elsewhere, 'elsewhere', [packAgent('elsewhere', 'worker')], { skill: false });
    writeRemotePack(remote.repo, 'shared', 'remote');
    commitRemote(remote.repo, 'publish the explicit catalog');
    fs.writeFileSync(path.join(bare.repo, 'README.md'), '# A repository with no pack catalog\n');
    commitRemote(bare.repo, 'publish without a catalog');
    const library = path.join(root, 'packs');
    const before = mutationSnapshot(root);

    // No catalog in the explicit source: nothing is answered from the library,
    // and the refusal names the source and the folder searched.
    const noCatalog = await cmdList({ root, library, source: bare.source, ref: 'main' });
    assert.equal(noCatalog.ok, false);
    assert.equal(noCatalog.error, `no pack catalog found in ${bare.source} @ main at packs`);
    const noPack = await cmdAdd({ root, library, name: 'shared', force: false, source: bare.source, ref: 'main' });
    assert.equal(noPack.ok, false);
    assert.equal(noPack.error, `no pack catalog found in ${bare.source} @ main at packs`);
    assertMutationUnchanged(root, before);

    // --no-fetch never fetches an explicit remote, and the library is not a fallback.
    const noFetchList = await cmdList({ root, library, fetch: false, source: remote.source });
    assert.equal(noFetchList.ok, false);
    assert.match(noFetchList.error || '', /--no-fetch does not fetch it/);
    const noFetchAdd = await cmdAdd({ root, library, name: 'shared', force: false, fetch: false, source: remote.source });
    assert.equal(noFetchAdd.ok, false);
    assert.match(noFetchAdd.error || '', /--no-fetch does not fetch it/);
    assertMutationUnchanged(root, before);
    assert.equal((await addPack(root, 'shared')).ok, true, 'without a source the library still installs it');
    assertInstalledVersion(root, 'shared', 'local');
    const installed = mutationSnapshot(root);
    const noFetchRefresh = await cmdRefresh({ root, library, name: 'shared', fetch: false, source: remote.source });
    assert.equal(noFetchRefresh.ok, false);
    assert.match(noFetchRefresh.error || '', /--no-fetch does not fetch it/);
    assert.equal(noFetchRefresh.mutation, 'none');
    assertMutationUnchanged(root, installed);

    // --library is not consulted when a source is explicit.
    const ignored = await cmdList({ root, library: path.join(elsewhere, 'packs'), source: remote.source, ref: 'main' });
    assert.equal(ignored.ok, true, ignored.error);
    assert.deepEqual(ignored.result?.packs.map((pack) => pack.name), ['shared']);
  } finally {
    cleanup(root);
    cleanup(elsewhere);
    cleanup(remote.parent);
    cleanup(bare.parent);
  }
});

test('T007 an explicit local source is read in place, records its containing root, and has no fallback', async () => {
  const root = createRoot();
  const folder = createRoot();
  const noLayout = createRoot();
  try {
    writePack(root, 'shared', [packAgent('shared', 'worker', { name: 'shared local' })], { skill: false });
    writePack(root, 'local-only', [packAgent('local-only', 'worker', { name: 'local-only local' })], { skill: false });
    writePack(folder, 'shared', [packAgent('shared', 'worker', { name: 'shared folder' })], { skill: false });
    writePack(folder, 'folder-only', [packAgent('folder-only', 'worker', { name: 'folder-only folder' })], { skill: false });
    fs.rmSync(path.join(noLayout, 'packs'), { recursive: true });
    const library = path.join(root, 'packs');

    const listed = await cmdList({ root, library, source: folder });
    assert.equal(listed.ok, true, listed.error);
    assert.deepEqual(listed.result?.packs.map((pack) => pack.name), ['folder-only', 'shared']);
    assert.equal(listed.result?.origin, `source ${folder}`);

    // The folder's pack is installed, not the same-named library pack, and its containing root is recorded.
    const added = await cmdAdd({ root, library, name: 'shared', force: false, source: folder });
    assert.equal(added.ok, true, added.error);
    assertInstalledVersion(root, 'shared', 'folder');
    assert.deepEqual(readProfile(root).installed.shared.source, { type: 'local', location: fs.realpathSync(folder) });

    // A local folder needs no fetch, so --no-fetch still reads it.
    const noFetch = await cmdAdd({ root, library, name: 'folder-only', force: false, fetch: false, source: folder });
    assert.equal(noFetch.ok, true, noFetch.error);

    // A pack only the library has, or a folder with no packs, is a refusal.
    const before = mutationSnapshot(root);
    const missing = await cmdAdd({ root, library, name: 'local-only', force: false, source: folder });
    assert.equal(missing.ok, false);
    assert.equal(missing.error, `pack "local-only" not found in source ${folder} at packs`);
    const noCatalog = await cmdList({ root, library, source: noLayout });
    assert.equal(noCatalog.ok, false);
    assert.equal(noCatalog.error, `no pack catalog found in ${noLayout} at packs`);
    assertMutationUnchanged(root, before);

    // refresh reads the same folder.
    const packAgentFile = path.join(folder, 'packs', 'shared', 'agents', 'dude-pack-shared-worker.agent.md');
    fs.writeFileSync(packAgentFile, fs.readFileSync(packAgentFile, 'utf8').replace('You are shared folder.', 'You are shared folder refreshed.'));
    const refreshed = await cmdRefresh({ root, library, name: 'shared', source: folder });
    assert.equal(refreshed.ok, true, refreshed.error);
    assertInstalledVersion(root, 'shared', 'folder refreshed');
    assert.deepEqual(readProfile(root).installed.shared.source, { type: 'local', location: fs.realpathSync(folder) });

    // The command line reads --source as a custom source, as given: the folder of packs lists
    // its packs, and the bundle folder above it lists none, since no catalog folder is appended.
    const cliList = runCompose(root, 'list', '--source', path.join(folder, 'packs'), '--json');
    assert.equal(cliList.status, 0, cliList.stderr);
    assert.deepEqual(JSON.parse(cliList.stdout).packs.map((pack) => pack.name), ['folder-only', 'shared']);
    assert.deepEqual(cliJson(runCompose(root, 'list', '--source', folder, '--json')).packs, [], 'nothing is appended to a custom source');
    const cliMissing = runCompose(root, 'add', 'local-only', '--source', path.join(folder, 'packs'));
    assert.equal(cliMissing.status, 2);
    assert.match(cliMissing.stderr, /\[FAIL\] pack "local-only" not found in source/);
  } finally {
    cleanup(root);
    cleanup(folder);
    cleanup(noLayout);
  }
});

test('T007 ordinary Compose calls neither read nor enumerate the saved sources', async () => {
  const root = scaffold();
  try {
    // A file any reader would refuse, naming a source that must never be contacted.
    const sourcesFile = path.join(root, ...PACK_SOURCES_PATH.split('/'));
    fs.writeFileSync(
      sourcesFile,
      sourcesBlock('{"sources":[{"type":"remote","repository":"https://github.com/acme/never-contacted","ref":"main"},{"type":"x"}'),
    );
    const bytes = fs.readFileSync(sourcesFile);
    for (const args of [['list', '--json'], ['status', '--json'], ['add', 'demo', '--json'], ['refresh', 'demo', '--json'], ['remove', 'demo', '--json']]) {
      const result = runCompose(root, ...args);
      assert.equal(result.status, 0, `${args.join(' ')}: ${result.stderr}`);
    }
    assert.deepEqual(fs.readFileSync(sourcesFile), bytes);
    assert.doesNotMatch(fs.readFileSync(COMPOSE_SOURCE, 'utf8'), /pack-sources/);
  } finally {
    cleanup(root);
  }
});

/* ---------------------------------------------- T007 Compose owner guidance */

test('T007 Compose guidance documents the exclusive source and the catalog resolution order', () => {
  const text = fs.readFileSync(new URL('./SKILL.md', import.meta.url), 'utf8');
  const unwrap = (/** @type {string} */ value) => value.replace(/\s+/g, ' ');
  const flags = unwrap(text.split('\n## Engine\n')[1]?.split('\n## Discovery metadata')[0] ?? '');
  const catalog = unwrap(text.split('\n## Catalog Resolution\n')[1]?.split('\n## Verify')[0] ?? '');
  assert.ok(flags && catalog, 'the shipped skill must contain each owner section');

  for (const requirement of [
    'an explicit `--source` is exclusive, see Catalog Resolution',
    'a custom location, a local folder or repository URL holding one pack or a folder of packs, read as given',
  ]) assert.ok(flags.includes(requirement), `missing --source documentation: ${requirement}`);
  for (const requirement of [
    'An explicit `--source` replaces that order with one custom location, read as given and never with the catalog folder appended',
    '`--ref` replaces the URL\'s ref, and `--packs-path` replaces its folder',
    'A location holding its own `pack.md` is one pack, named by that file',
    'Any other location is a folder of direct pack folders, with no recursive search for another catalog',
    'The local catalog is skipped, the manifest\'s upstream is not consulted, `--library` is ignored',
    'a missing location, missing pack, or fetch failure is a refusal, never a reason to try another catalog',
    'With `--no-fetch`, an explicit remote source is refused rather than fetched',
    'A pack added or refreshed this way is recorded as custom',
    'no Compose call reads or lists `.dude/metadata/pack-sources.md`',
  ]) assert.ok(catalog.includes(requirement), `missing catalog resolution rule: ${requirement}`);
});

/* ---------------------------------------- T002 targeted remote acquisition */

// Captured before any test records process starts, so the fixture repository's
// own Git, including the GitHub stand-in's object reads, never counts as Compose's.
const fixtureSpawnSync = childProcess.spawnSync;
const PROCESS_APIS = /** @type {const} */ (['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync', 'fork']);
const GITHUB_SOURCE = 'https://github.com/acme/catalog';
const GITHUB_API = 'https://api.github.com/repos/acme/catalog';
const GITHUB_RAW = 'https://raw.githubusercontent.com/acme/catalog';
/** Bytes any text conversion would change: a NUL, CRLFs, and a lone CR. */
const BINARY_ASSET = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0x0d, 0x0a, 0xfe, 0x0d]);
const STALE_ADD = 'profile changed after authorizing add of pack "alpha"; refusing add';
const STALE_LIST = 'profile changed while the catalog was read; refusing stale installed flags';

/** @param {string} cwd @param {...string} args */
function fixtureGit(cwd, ...args) {
  const result = fixtureSpawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')} failed in ${cwd}: ${result.stderr || result.stdout || 'no output'}`);
  return result.stdout.trim();
}

/** @typedef {string | Buffer | { bytes: string, executable: true }} CatalogFile */

/**
 * One published revision of a multi-pack catalog at the default `packs` folder.
 * `alpha` ships nested skill companions, an executable script, a binary asset,
 * and notices; `gamma` is a folder without a manifest; everything outside
 * `packs` is unrelated, including an `alpha` at the former `library/packs`
 * location that no read may reach.
 * Revision `two` drops alpha's prompt, changes its agent, and adds an instruction.
 * @param {'one' | 'two'} revision
 * @returns {Record<string, CatalogFile>}
 */
function catalogFiles(revision) {
  const alpha = 'packs/alpha';
  const skill = `${alpha}/skills/dude-pack-alpha-writer`;
  return {
    'README.md': '# Unrelated repository content\n',
    'docs/large.bin': Buffer.alloc(256 * 1024, 7),
    'library/README.md': '# Library\n',
    'library/packs/alpha/pack.md': '---\nname: alpha\ndescription: "former location decoy"\n---\n# alpha\n',
    'library/packs/legacy/pack.md': '---\nname: legacy\ndescription: "former location decoy"\n---\n# legacy\n',
    'packs/notes.txt': 'not a pack\n',
    [`${alpha}/pack.md`]: '---\nname: alpha\ndescription: "alpha pack"\nuse-cases: [writing]\n---\n# alpha\n',
    [`${alpha}/LICENSE`]: 'MIT License (alpha)\n',
    [`${alpha}/NOTICE`]: 'alpha notice\n',
    [`${alpha}/agents/dude-pack-alpha-worker.agent.md`]: agentSource({ name: `Alpha Worker ${revision}` }),
    [`${skill}/SKILL.md`]: '---\nname: dude-pack-alpha-writer\ndescription: "fixture writer"\n---\n# Writer\n',
    [`${skill}/LICENSE`]: 'MIT License (writer)\n',
    [`${skill}/assets/logo.png`]: BINARY_ASSET,
    [`${skill}/scripts/run.sh`]: { bytes: '#!/bin/sh\necho alpha\n', executable: true },
    [`${skill}/scripts/vendor.js`]: 'export const vendor = 1;\n',
    [`${skill}/scripts/vendor.js.LEGAL.txt`]: 'vendor: MIT\n',
    [`${skill}/references/deep/notes.md`]: 'nested notes\n',
    ...(revision === 'one'
      ? { [`${alpha}/prompts/dude-pack-alpha-ask.prompt.md`]: '# alpha ask\n' }
      : { [`${alpha}/instructions/dude-pack-alpha-guide.instructions.md`]: '# alpha guide\n' }),
    'packs/beta/pack.md': '---\nname: beta\ndescription: "beta pack"\n---\n# beta\n',
    'packs/beta/agents/dude-pack-beta-worker.agent.md': agentSource({ name: 'Beta Worker' }),
    'packs/gamma/README.md': 'a folder without a manifest\n',
  };
}

/**
 * Replace the repository's working tree with `files` and commit it.
 * @param {string} repo
 * @param {Record<string, CatalogFile>} files
 * @param {string} message
 * @returns {string} the new commit
 */
function publishCatalog(repo, files, message) {
  for (const entry of fs.readdirSync(repo)) {
    if (entry !== '.git') fs.rmSync(path.join(repo, entry), { recursive: true, force: true });
  }
  /** @type {string[]} */
  const executables = [];
  for (const [relative, value] of Object.entries(files)) {
    const absolute = path.join(repo, ...relative.split('/'));
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    const executable = typeof value === 'object' && !Buffer.isBuffer(value);
    fs.writeFileSync(absolute, executable ? value.bytes : value);
    if (executable) {
      executables.push(relative);
      if (process.platform !== 'win32') fs.chmodSync(absolute, 0o755);
    }
  }
  fixtureGit(repo, '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', 'add', '-A');
  for (const relative of executables) fixtureGit(repo, 'update-index', '--chmod=+x', '--', relative);
  fixtureGit(repo, '-c', 'user.email=fixture@example.test', '-c', 'user.name=Catalog Fixture', 'commit', '-qm', message);
  return fixtureGit(repo, 'rev-parse', 'HEAD');
}

/** A real repository at revision `one`; its working tree is also a local folder source. */
function createGitHubCatalog() {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-github-'));
  const repo = path.join(parent, 'catalog');
  fs.mkdirSync(repo);
  fixtureGit(repo, 'init', '-q', '-b', 'main');
  return { parent, repo, first: publishCatalog(repo, catalogFiles('one'), 'revision one') };
}

/** @param {string} directory @returns {string[]} sorted file paths relative to `directory` */
function relativeFiles(directory) {
  /** @type {string[]} */
  const files = [];
  /** @param {string} current @param {string} prefix */
  const visit = (current, prefix) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) visit(path.join(current, entry.name), relative);
      else files.push(relative);
    }
  };
  visit(directory, '');
  return files.sort();
}

/**
 * A request-recording stand-in for GitHub's API and raw hosts. It answers from one
 * real repository's own Git objects, as GitHub serves that repository, so a GitHub
 * read can be compared with the same commit read as a local folder. `intercept`
 * may answer or delay a request instead.
 * @param {string} repo
 */
function githubStandIn(repo) {
  /** @type {string[]} */
  const requests = [];
  /** Every request with the Authorization header it carried, or null, in order. @type {Array<{ url: string, authorization: string | null }>} */
  const calls = [];
  /** @type {((url: string, signal: AbortSignal | undefined) => Promise<Response | undefined>) | null} */
  let intercept = null;
  /** @param {...string} args @returns {Buffer | null} */
  const objects = (...args) => {
    const result = fixtureSpawnSync('git', args, { cwd: repo, encoding: 'buffer' });
    return result.status === 0 ? result.stdout : null;
  };
  /** @param {unknown} value @param {number} [status] */
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
  /** @param {string} url */
  const route = (url) => {
    if (url.startsWith(`${GITHUB_RAW}/`)) {
      const [commit, ...segments] = url.slice(GITHUB_RAW.length + 1).split('/').map(decodeURIComponent);
      const bytes = objects('cat-file', 'blob', `${commit}:${segments.join('/')}`);
      return bytes ? new Response(bytes) : new Response('404: Not Found', { status: 404 });
    }
    if (url.startsWith(`${GITHUB_API}/commits/`)) {
      const ref = url.slice(`${GITHUB_API}/commits/`.length).split('/').map(decodeURIComponent).join('/');
      const commit = objects('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
      return commit ? new Response(commit.toString('utf8').trim()) : json({ message: `No commit found for SHA: ${ref}` }, 422);
    }
    if (url.startsWith(`${GITHUB_API}/git/commits/`)) {
      const sha = url.slice(`${GITHUB_API}/git/commits/`.length);
      const tree = objects('rev-parse', '--verify', '--quiet', `${sha}^{tree}`);
      return tree ? json({ sha, tree: { sha: tree.toString('utf8').trim() } }) : json({ message: 'Not Found' }, 404);
    }
    if (url.startsWith(`${GITHUB_API}/git/trees/`)) {
      const [sha, query] = url.slice(`${GITHUB_API}/git/trees/`.length).split('?');
      const listed = objects('ls-tree', '-z', '-l', ...(query === 'recursive=1' ? ['-r', '-t'] : []), sha);
      if (!listed) return json({ message: 'Not Found' }, 404);
      const tree = listed.toString('utf8').split('\0').filter(Boolean).map((line) => {
        const [, mode, type, object, size, itemPath] = /** @type {RegExpExecArray} */ (/^(\d{6}) (\w+) ([0-9a-f]{40}) +(-|\d+)\t(.*)$/s.exec(line));
        return { path: itemPath, mode, type, sha: object, ...(type === 'blob' ? { size: Number(size) } : {}) };
      });
      return json({ sha, tree, truncated: false });
    }
    if (url.startsWith(`${GITHUB_API}/tags?`)) {
      const page = Number(new URL(url).searchParams.get('page'));
      const listed = objects('for-each-ref', '--format=%(refname:strip=2) %(*objectname) %(objectname)', 'refs/tags');
      const tags = (listed?.toString('utf8') ?? '').split('\n').filter(Boolean).map((line) => {
        const [name, commit] = line.split(' ').filter(Boolean);
        return { name, commit: { sha: commit } };
      });
      return json(tags.slice((page - 1) * 100, page * 100));
    }
    return new Response('unexpected request', { status: 599 });
  };
  return {
    requests,
    calls,
    /** @param {typeof intercept} handler */
    intercept(handler) {
      intercept = handler;
    },
    /** @param {string} prefix */
    of: (prefix) => requests.filter((url) => url.startsWith(prefix)),
    /** @type {typeof fetch} */
    async fetch(input, init = {}) {
      const url = String(input);
      requests.push(url);
      calls.push({ url, authorization: new Headers(init.headers).get('authorization') });
      await new Promise((resolve) => setImmediate(resolve));
      init.signal?.throwIfAborted();
      return (intercept ? await intercept(url, init.signal ?? undefined) : undefined) ?? route(url);
    },
  };
}

/**
 * Hold the first request `matches` accepts until `release()`, so a test can act
 * while that acquisition waits. A held request still ends with its operation.
 * @param {ReturnType<typeof githubStandIn>} server
 * @param {(url: string) => boolean} matches
 */
function holdFirst(server, matches) {
  /** @type {() => void} */
  let release = () => {};
  const released = new Promise((resolve) => { release = () => resolve(undefined); });
  /** @type {() => void} */
  let reach = () => {};
  const arrived = new Promise((resolve) => { reach = () => resolve(undefined); });
  let held = false;
  server.intercept(async (url, signal) => {
    if (held || !matches(url)) return undefined;
    held = true;
    reach();
    await new Promise((resolve, reject) => {
      void released.then(resolve);
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    return undefined;
  });
  return { arrived, release };
}

/**
 * Run `run` with `fetch` answered by `server`, every process start recorded (and
 * `spawnSync` optionally replaced), and the OS temporary folder pointed at an
 * empty folder, so a check can see that each call left nothing behind.
 * @param {ReturnType<typeof githubStandIn> | null} server null fails any HTTP request
 * @param {(state: { calls: Array<{ api: string, command: unknown, args: string[] }>, temporary: string }) => Promise<void>} run
 * @param {{ spawnSync?: (...args: any[]) => any }} [replace]
 */
async function withAcquisition(server, run, replace = {}) {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-acq-'));
  const savedEnv = ['TMPDIR', 'TMP', 'TEMP'].map((name) => /** @type {[string, string | undefined]} */ ([name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  const originals = Object.fromEntries(PROCESS_APIS.map((name) => [name, childProcess[name]]));
  /** @type {Array<{ api: string, command: unknown, args: string[] }>} */
  const calls = [];
  for (const name of PROCESS_APIS) {
    /** @type {any} */ (childProcess)[name] = function recorded(/** @type {any[]} */ ...args) {
      calls.push({ api: name, command: args[0], args: Array.isArray(args[1]) ? [...args[1]] : [] });
      const replacement = /** @type {any} */ (replace)[name];
      return replacement ? replacement(...args) : originals[name].apply(this, args);
    };
  }
  syncBuiltinESMExports();
  globalThis.fetch = server
    ? server.fetch
    : /** @type {typeof fetch} */ (async (input) => assert.fail(`no HTTP request was expected: ${String(input)}`));
  for (const [name] of savedEnv) process.env[name] = temporary;
  try {
    await run({ calls, temporary });
  } finally {
    for (const [name, value] of savedEnv) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    globalThis.fetch = originalFetch;
    Object.assign(childProcess, originals);
    syncBuiltinESMExports();
    fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

/** @param {string} root @param {string} relative */
function executableBits(root, relative) {
  return fs.statSync(path.join(root, ...relative.split('/'))).mode & 0o111;
}

/**
 * Both roots hold the same installed alpha, byte for byte and with the same
 * executable bits, and record the same files.
 * @param {string} githubRoot
 * @param {string} localRoot
 */
function assertSameProjection(githubRoot, localRoot) {
  assert.deepEqual(snapshotTree(githubRoot, ['.github']), snapshotTree(localRoot, ['.github']));
  assert.deepEqual(readProfile(githubRoot).installed.alpha.files, readProfile(localRoot).installed.alpha.files);
  if (process.platform !== 'win32') {
    const script = '.github/skills/dude-pack-alpha-writer/scripts/run.sh';
    assert.notEqual(executableBits(githubRoot, script), 0, 'the shipped script stays executable');
    assert.equal(executableBits(githubRoot, script), executableBits(localRoot, script));
  }
}

test('T002 GitHub list, add, preview, and refresh read only manifests or the selected pack and project like the same commit read locally', async () => {
  const catalog = createGitHubCatalog();
  const githubRoot = createRoot();
  const localRoot = createRoot();
  const server = githubStandIn(catalog.repo);
  const github = { root: githubRoot, library: path.join(githubRoot, 'packs'), source: GITHUB_SOURCE, ref: 'main' };
  const local = { root: localRoot, library: path.join(localRoot, 'packs'), source: catalog.repo };
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      // list: only direct manifests, and the trees that find them, at one commit.
      const listed = await cmdList(github);
      assert.equal(listed.ok, true, listed.error);
      assert.deepEqual(listed.result, {
        packs: [
          { name: 'alpha', installed: false, description: 'alpha pack', use_cases: ['writing'] },
          { name: 'beta', installed: false, description: 'beta pack', use_cases: [] },
        ],
        enabled_packs: [],
        origin: `${GITHUB_SOURCE} @ main`,
      });
      assert.deepEqual((await cmdList(local)).result?.packs, listed.result.packs, 'the same commit lists the same packs locally');
      assert.deepEqual(
        server.of(GITHUB_RAW).sort(),
        ['alpha', 'beta'].map((name) => `${GITHUB_RAW}/${catalog.first}/packs/${name}/pack.md`),
      );
      const packsTree = fixtureGit(catalog.repo, 'rev-parse', `${catalog.first}:packs`);
      assert.deepEqual(server.requests.filter((url) => url.endsWith('?recursive=1')), [`${GITHUB_API}/git/trees/${packsTree}?recursive=1`],
        'one recursive listing of the packs folder finds the manifests, and no pack is read whole');
      assert.equal(server.of(`${GITHUB_API}/`).length, 5, 'five API requests: the branch twice, the commit, and two trees');
      assert.equal(server.of(`${GITHUB_API}/commits/`).length, 2, 'the branch is resolved, then rechecked');
      assert.deepEqual(fs.readdirSync(temporary), [], 'list removed its acquired catalog');

      // add: only the selected pack's complete subtree.
      server.requests.length = 0;
      const added = await cmdAdd({ ...github, name: 'alpha', force: false });
      assert.equal(added.ok, true, added.error);
      assert.equal(added.result.origin, `${GITHUB_SOURCE} @ main`);
      const alphaTree = fixtureGit(catalog.repo, 'rev-parse', `${catalog.first}:packs/alpha`);
      assert.deepEqual(server.requests.filter((url) => url.endsWith('?recursive=1')), [`${GITHUB_API}/git/trees/${alphaTree}?recursive=1`]);
      assert.deepEqual(
        server.of(GITHUB_RAW).sort(),
        relativeFiles(path.join(catalog.repo, 'packs', 'alpha'))
          .map((file) => `${GITHUB_RAW}/${catalog.first}/packs/alpha/${file}`),
        'every file of alpha, notices included, and nothing else',
      );
      assert.deepEqual(readProfile(githubRoot).installed.alpha.source, {
        type: 'remote', repository: GITHUB_SOURCE, requested_ref: 'main', resolved_commit: catalog.first,
      });
      assert.deepEqual(fs.readdirSync(temporary), [], 'add removed its acquired pack and its stage');
      assert.deepEqual(calls, [], 'a GitHub source is never cloned or otherwise run as a process');
    });

    const localAdded = await cmdAdd({ ...local, name: 'alpha', force: false });
    assert.equal(localAdded.ok, true, localAdded.error);
    assert.deepEqual(readProfile(localRoot).installed.alpha.source, { type: 'local', location: fs.realpathSync(catalog.repo) });
    assertSameProjection(githubRoot, localRoot);
    const writer = path.join(githubRoot, '.github', 'skills', 'dude-pack-alpha-writer');
    assert.deepEqual(fs.readFileSync(path.join(writer, 'assets', 'logo.png')), BINARY_ASSET, 'a binary asset keeps its exact bytes');
    for (const nested of ['LICENSE', 'scripts/vendor.js.LEGAL.txt', 'references/deep/notes.md']) {
      assert.equal(exists(path.join(writer, ...nested.split('/'))), true, `${nested} is projected with its skill`);
    }

    // refresh: the next commit replaces, adds, and removes; its preview changes nothing.
    const second = publishCatalog(catalog.repo, catalogFiles('two'), 'revision two');
    await withAcquisition(server, async ({ calls, temporary }) => {
      server.requests.length = 0;
      const before = mutationSnapshot(githubRoot);
      const preview = await cmdPreviewRefresh({ ...github, name: 'alpha' });
      assert.equal(preview.ok, true, preview.error);
      assert.deepEqual(preview.result, {
        previewed: 'alpha',
        replaced: ['.github/agents/dude-pack-alpha-worker.agent.md', '.github/skills/dude-pack-alpha-writer'],
        added: ['.github/instructions/dude-pack-alpha-guide.instructions.md'],
        removed: ['.github/prompts/dude-pack-alpha-ask.prompt.md'],
        files: [
          '.github/agents/dude-pack-alpha-worker.agent.md',
          '.github/instructions/dude-pack-alpha-guide.instructions.md',
          '.github/skills/dude-pack-alpha-writer',
        ],
        source: { type: 'remote', repository: GITHUB_SOURCE, requested_ref: 'main', resolved_commit: second },
      });
      assertMutationUnchanged(githubRoot, before);
      assert.deepEqual(fs.readdirSync(temporary), [], 'the preview removed its acquired pack and its stage');

      const refreshed = await cmdRefresh({ ...github, name: 'alpha' });
      assert.equal(refreshed.ok, true, refreshed.error);
      const { replaced, added, removed, files, source } = preview.result;
      assert.deepEqual(refreshed.result, { refreshed: 'alpha', replaced, added, removed, files });
      assert.equal(exists(path.join(githubRoot, '.github', 'prompts', 'dude-pack-alpha-ask.prompt.md')), false, 'the dropped prompt is removed');
      assert.deepEqual(readProfile(githubRoot).installed.alpha.source, source);
      assert.ok(server.of(GITHUB_RAW).every((url) => url.startsWith(`${GITHUB_RAW}/${second}/packs/alpha/`)), 'refresh reads only alpha at the new commit');
      assert.deepEqual(fs.readdirSync(temporary), [], 'refresh removed its acquired pack, stage, and transaction');
      assert.deepEqual(calls, []);
    });
    const localRefreshed = await cmdRefresh({ ...local, name: 'alpha' });
    assert.equal(localRefreshed.ok, true, localRefreshed.error);
    assertSameProjection(githubRoot, localRoot);
  } finally {
    cleanup(githubRoot);
    cleanup(localRoot);
    cleanup(catalog.parent);
  }
});

test('T002 an add refuses when its profile basis or a destination changed while it acquired, and never erases the other change', async (t) => {
  const catalog = createGitHubCatalog();
  /**
   * Hold alpha's GitHub add after it read the profile, run `meanwhile`, then let
   * the add finish.
   * @param {(root: string) => Promise<void>} prepare
   * @param {(root: string) => Promise<void>} meanwhile
   * @param {(result: Awaited<ReturnType<typeof cmdAdd>>, root: string, between: ReturnType<typeof mutationSnapshot>) => void} check
   */
  const interleave = async (prepare, meanwhile, check) => {
    const root = createRoot();
    writePack(root, 'yankee', [packAgent('yankee', 'worker')], { skill: false });
    writePack(root, 'zulu', [packAgent('zulu', 'worker')], { skill: false });
    const server = githubStandIn(catalog.repo);
    try {
      await prepare(root);
      await withAcquisition(server, async ({ calls, temporary }) => {
        const hold = holdFirst(server, (url) => url.includes('/packs/alpha/'));
        const pending = cmdAdd({ root, library: path.join(root, 'packs'), name: 'alpha', force: false, source: GITHUB_SOURCE, ref: 'main' });
        await hold.arrived;
        await meanwhile(root);
        const between = mutationSnapshot(root);
        hold.release();
        check(await pending, root, between);
        assert.deepEqual(fs.readdirSync(temporary), [], 'the add removed its acquired pack and its stage');
        assert.deepEqual(calls, []);
      });
    } finally {
      cleanup(root);
    }
  };
  /** @param {Awaited<ReturnType<typeof cmdAdd>>} result @param {string} root @param {ReturnType<typeof mutationSnapshot>} between */
  const refusedStale = (result, root, between) => {
    assert.deepEqual(result, { ok: false, code: 2, mutation: 'none', error: STALE_ADD });
    assertMutationUnchanged(root, between);
    assertNoPackLeftovers(root, 'alpha');
  };
  try {
    await t.test('another GitHub add creates the profile that was absent', () => interleave(
      async () => {},
      async (root) => {
        assert.equal(profileBytes(root), null, 'an absent profile authorized the held add');
        const first = await cmdAdd({ root, library: path.join(root, 'packs'), name: 'beta', force: false, source: GITHUB_SOURCE, ref: 'main' });
        assert.equal(first.ok, true, first.error);
      },
      (result, root, between) => {
        refusedStale(result, root, between);
        assert.deepEqual(Object.keys(readProfile(root).installed), ['beta']);
      },
    ));

    await t.test('another add changes the existing profile', () => interleave(
      async (root) => { assert.equal((await addPack(root, 'yankee')).ok, true); },
      async (root) => { assert.equal((await addPack(root, 'zulu')).ok, true); },
      (result, root, between) => {
        refusedStale(result, root, between);
        assert.deepEqual(Object.keys(readProfile(root).installed).sort(), ['yankee', 'zulu']);
      },
    ));

    await t.test('a foreign file appears at a destination', () => interleave(
      async () => {},
      async (root) => { fs.writeFileSync(path.join(root, '.github', 'agents', 'dude-pack-alpha-worker.agent.md'), '# foreign\n'); },
      (result, root, between) => {
        assert.equal(result.ok, false);
        assert.match(result.error ?? '', /^destination ownership conflict:\n {2}\.github\/agents\/dude-pack-alpha-worker\.agent\.md \(already exists/);
        assertMutationUnchanged(root, between);
      },
    ));

    await t.test('nothing changes, so the held add applies', () => interleave(
      async () => {},
      async () => {},
      (result, root) => {
        assert.equal(result.ok, true, result.error);
        assert.equal(readProfile(root).installed.alpha.source.resolved_commit, catalog.first);
      },
    ));
  } finally {
    cleanup(catalog.parent);
  }
});

test('T002 a refresh refuses when a destination parent became a link while it acquired, and leaves the linked folder untouched', async () => {
  const catalog = createGitHubCatalog();
  const root = createRoot();
  // A folder outside the workspace that holds a file with the installed prompt's name.
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-outside-'));
  const prompt = 'dude-pack-alpha-ask.prompt.md';
  const outsideBytes = Buffer.from('# not installed by any pack\n');
  fs.writeFileSync(path.join(outside, prompt), outsideBytes);
  const prompts = path.join(root, '.github', 'prompts');
  const server = githubStandIn(catalog.repo);
  const github = { root, library: path.join(root, 'packs'), source: GITHUB_SOURCE, ref: 'main' };
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      assert.equal((await cmdAdd({ ...github, name: 'alpha', force: false })).ok, true);
      assert.equal(exists(path.join(prompts, prompt)), true, 'revision one installs the prompt');
      // Revision two drops alpha's only prompt, so the refresh removes that destination.
      publishCatalog(catalog.repo, catalogFiles('two'), 'revision two');

      const hold = holdFirst(server, (url) => url.includes('/packs/alpha/'));
      const pending = cmdRefresh({ ...github, name: 'alpha' });
      await hold.arrived;
      // While the pack is acquired, the prompt's parent becomes a link to the outside folder
      // (a junction on Windows), so the recorded destination now names the outside file.
      fs.rmSync(prompts, { recursive: true });
      fs.symlinkSync(outside, prompts, 'junction');
      const between = mutationSnapshot(root);
      hold.release();
      const refreshed = await pending;

      assert.deepEqual(fs.readdirSync(outside), [prompt], 'the outside file is not removed through the link');
      assert.deepEqual(fs.readFileSync(path.join(outside, prompt)), outsideBytes, 'the outside file keeps its bytes');
      assert.deepEqual(refreshed, {
        ok: false,
        code: 2,
        mutation: 'none',
        error: `pack profile path '.github/prompts/${prompt}' contains symbolic link '.github/prompts'`,
      });
      assertMutationUnchanged(root, between);
      assert.deepEqual(fs.readdirSync(temporary), [], 'the refused refresh removed its acquired pack and its stage');
      assert.deepEqual(calls, []);
    });
  } finally {
    // Remove the link itself first, so cleaning the workspace cannot reach the outside folder.
    if (fs.lstatSync(prompts, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(prompts);
    cleanup(root);
    cleanup(outside);
    cleanup(catalog.parent);
  }
});

test('T002 a GitHub list refuses installed flags from a profile that changed while it read the catalog', async () => {
  const catalog = createGitHubCatalog();
  const root = createRoot();
  writePack(root, 'zulu', [packAgent('zulu', 'worker')], { skill: false });
  const server = githubStandIn(catalog.repo);
  const github = { root, library: path.join(root, 'packs'), source: GITHUB_SOURCE, ref: 'main' };
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      const hold = holdFirst(server, (url) => url.startsWith(`${GITHUB_RAW}/`));
      const pending = cmdList(github);
      await hold.arrived;
      assert.equal((await addPack(root, 'zulu')).ok, true);
      hold.release();
      assert.deepEqual(await pending, { ok: false, code: 2, error: STALE_LIST });
      assert.deepEqual(fs.readdirSync(temporary), [], 'the refused list still removed its acquired catalog');

      server.intercept(null);
      assert.equal((await cmdAdd({ ...github, name: 'alpha', force: false })).ok, true);
      const listed = await cmdList(github);
      assert.equal(listed.ok, true, listed.error);
      assert.deepEqual(listed.result?.packs.map(({ name, installed }) => [name, installed]), [['alpha', true], ['beta', false]]);
      assert.deepEqual(listed.result?.enabled_packs, ['alpha', 'zulu']);
      assert.deepEqual(fs.readdirSync(temporary), []);
      assert.deepEqual(calls, []);
    });
  } finally {
    cleanup(root);
    cleanup(catalog.parent);
  }
});

test('T002 a core-only install reads its GitHub upstream by its configured spelling and ref, and a ref-only refresh stays local-first and pinned', async () => {
  const catalog = createGitHubCatalog();
  fixtureGit(catalog.repo, 'tag', 'v1.0.0');
  fixtureGit(catalog.repo, 'tag', 'v1.1.0-rc1');
  const second = publishCatalog(catalog.repo, catalogFiles('two'), 'revision two');
  fixtureGit(catalog.repo, '-c', 'user.email=fixture@example.test', '-c', 'user.name=Catalog Fixture', 'tag', '-a', 'v1.1.0', '-m', 'release');
  const spelling = 'git@github.com:acme/catalog.git';
  const released = createReleasedRoot();
  writeManifestSource(released, spelling, 'latest');
  const vendored = createRoot();
  writePack(vendored, 'alpha', [packAgent('alpha', 'worker', { name: 'Vendored Alpha' })], { skill: false });
  writeManifestSource(vendored, GITHUB_SOURCE, 'main');
  const server = githubStandIn(catalog.repo);
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      const library = path.join(released, 'packs');
      const listed = await cmdList({ root: released, library });
      assert.equal(listed.ok, true, listed.error);
      assert.equal(listed.result?.origin, `${spelling} @ latest`);
      assert.deepEqual(listed.result?.packs.map((pack) => pack.name), ['alpha', 'beta']);
      assert.ok(server.of(GITHUB_RAW).every((url) => url.startsWith(`${GITHUB_RAW}/${second}/`)), 'latest is the highest stable release');
      assert.equal(server.of(`${GITHUB_API}/tags?`).length, 2, 'the release channel is selected, then rechecked');

      const added = await cmdAdd({ root: released, library, name: 'alpha', force: false });
      assert.equal(added.ok, true, added.error);
      assert.deepEqual(readProfile(released).installed.alpha.source, {
        type: 'remote', repository: spelling, requested_ref: 'latest', resolved_commit: second,
      });

      // A ref-only call: no source, and a full commit as the ref.
      server.requests.length = 0;
      const pinned = await cmdPreviewRefresh({ root: released, library, name: 'alpha', ref: catalog.first });
      assert.equal(pinned.ok, true, pinned.error);
      assert.deepEqual(pinned.result.source, { type: 'remote', repository: spelling, requested_ref: catalog.first, resolved_commit: catalog.first });
      assert.deepEqual(server.of(`${GITHUB_API}/commits/`), [`${GITHUB_API}/commits/${catalog.first}`], 'a full commit needs no recheck');
      assert.ok(server.of(GITHUB_RAW).every((url) => url.startsWith(`${GITHUB_RAW}/${catalog.first}/packs/alpha/`)));
      assert.deepEqual(server.of(`${GITHUB_API}/tags?`), []);
      assert.deepEqual(fs.readdirSync(temporary), []);

      // A local target stays authoritative for the same ref-only call.
      server.requests.length = 0;
      const vendoredLibrary = path.join(vendored, 'packs');
      assert.equal((await cmdAdd({ root: vendored, library: vendoredLibrary, name: 'alpha', force: false })).ok, true);
      const localFirst = await cmdPreviewRefresh({ root: vendored, library: vendoredLibrary, name: 'alpha', ref: catalog.first });
      assert.equal(localFirst.ok, true, localFirst.error);
      assert.deepEqual(localFirst.result.source, { type: 'local', location: fs.realpathSync(vendoredLibrary) });
      assert.deepEqual(server.requests, [], 'the local target is read in place');
      assert.deepEqual(fs.readdirSync(temporary), []);
      assert.deepEqual(calls, []);
    });
  } finally {
    cleanup(released);
    cleanup(vendored);
    cleanup(catalog.parent);
  }
});

test('T002 GitHub failures, missing or invalid packs, and refused sources and refs leave membership unchanged and nothing behind', async () => {
  const catalog = createGitHubCatalog();
  // A pack with invalid metadata lives on its own branch, so the main catalog stays valid.
  fixtureGit(catalog.repo, 'checkout', '-q', '-b', 'broken');
  publishCatalog(catalog.repo, {
    ...catalogFiles('one'),
    'packs/broken/pack.md': '---\nname: broken\ndescription: "broken pack"\nuse-cases: not-a-list\n---\n# broken\n',
    'packs/broken/agents/dude-pack-broken-worker.agent.md': agentSource({ name: 'Broken Worker' }),
  }, 'invalid pack');
  fixtureGit(catalog.repo, 'checkout', '-q', 'main');
  const root = createRoot();
  const server = githubStandIn(catalog.repo);
  const github = { root, library: path.join(root, 'packs'), source: GITHUB_SOURCE, ref: 'main' };
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      assert.equal((await cmdAdd({ ...github, name: 'alpha', force: false })).ok, true);
      const installed = mutationSnapshot(root);
      /**
       * @param {string} label
       * @param {() => Promise<any>} act
       * @param {RegExp | string} expected
       * @param {{ requests?: number }} [options]
       */
      const refused = async (label, act, expected, { requests } = {}) => {
        server.requests.length = 0;
        const result = await act();
        assert.equal(result.ok, false, label);
        assert.equal(result.code, 2, label);
        if (typeof expected === 'string') assert.equal(result.error, expected, label);
        else assert.match(result.error, expected, label);
        if (requests !== undefined) assert.equal(server.requests.length, requests, `${label}: requests`);
        assertMutationUnchanged(root, installed);
        assert.deepEqual(fs.readdirSync(temporary), [], `${label}: nothing is left behind`);
        return result;
      };

      // A failed read part way through a pack refuses before any change.
      server.intercept(async (url) => (url.startsWith(`${GITHUB_RAW}/`) && url.endsWith('/run.sh') ? new Response('boom', { status: 500 }) : undefined));
      const refresh = await refused('refresh', () => cmdRefresh({ ...github, name: 'alpha' }),
        /^failed to fetch source https:\/\/github\.com\/acme\/catalog @ main: .*HTTP 500/);
      assert.equal(refresh.mutation, 'none');
      await refused('preview', () => cmdPreviewRefresh({ ...github, name: 'alpha' }), /HTTP 500/);
      // A manifest that cannot be read makes the catalog unavailable, never an empty list.
      server.intercept(async (url) => (url.endsWith('/beta/pack.md') ? new Response('Not Found', { status: 404 }) : undefined));
      await refused('list', () => cmdList(github), /HTTP 404.*must be public/);
      server.intercept(null);

      await refused('missing ref', () => cmdAdd({ ...github, ref: 'no-such-branch', name: 'beta', force: false }),
        /^failed to fetch source https:\/\/github\.com\/acme\/catalog @ no-such-branch: .*HTTP 422/);
      await refused('missing pack', () => cmdAdd({ ...github, name: 'omega', force: false }), `pack "omega" not found in source ${GITHUB_SOURCE} @ main at packs`);
      await refused('folder without a manifest', () => cmdAdd({ ...github, name: 'gamma', force: false }), `pack "gamma" not found in source ${GITHUB_SOURCE} @ main at packs`);
      await refused('pack only at the former location', () => cmdAdd({ ...github, name: 'legacy', force: false }), `pack "legacy" not found in source ${GITHUB_SOURCE} @ main at packs`);
      await refused('invalid pack', () => cmdAdd({ ...github, ref: 'broken', name: 'broken', force: false }), /^pack "broken" has invalid metadata: .*use-cases/);
      await refused('invalid ref', () => cmdAdd({ ...github, ref: 'a..b', name: 'beta', force: false }),
        'A GitHub pack source ref must be a valid branch, tag or full commit name.', { requests: 0 });
      const credential = await refused('credential source', () => cmdAdd({ ...github, source: 'https://reader:hunter2@github.com/acme/catalog', name: 'beta', force: false }),
        /^A pack source address must not contain a user name or password;/, { requests: 0 });
      assert.doesNotMatch(credential.error, /hunter2/);
      await refused('malformed GitHub source', () => cmdList({ ...github, source: 'https://github.com/acme' }),
        /^A GitHub pack source must be https:\/\/github\.com\/<owner>\/<repo>/, { requests: 0 });
      assert.deepEqual(calls, [], 'no failure falls back to Git');
    });
    assert.deepEqual(Object.keys(readProfile(root).installed), ['alpha']);
  } finally {
    cleanup(root);
    cleanup(catalog.parent);
  }
});

test('T002 --no-fetch, local folders, and a local catalog never contact a GitHub source', async () => {
  const catalog = createGitHubCatalog();
  const released = createReleasedRoot();
  writeManifestSource(released, GITHUB_SOURCE, 'main');
  const vendored = createRoot();
  writePack(vendored, 'zulu', [packAgent('zulu', 'worker')], { skill: false });
  writeManifestSource(vendored, GITHUB_SOURCE, 'main');
  const server = githubStandIn(catalog.repo);
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      // A released core has no local catalog: without fetching, that is a refusal naming the
      // folder searched, never an empty list, and the configured upstream is not read.
      const releasedLibrary = path.join(released, 'packs');
      const offline = `no pack catalog found at ${releasedLibrary}; --no-fetch does not read the upstream source`;
      assert.deepEqual(await cmdList({ root: released, library: releasedLibrary, fetch: false }), { ok: false, code: 2, error: offline });
      const offlineAdd = await cmdAdd({ root: released, library: releasedLibrary, name: 'alpha', force: false, fetch: false });
      assert.equal(offlineAdd.error, offline);
      assert.deepEqual(await cmdList({ root: released, fetch: false }), {
        ok: false, code: 2, error: `no pack catalog found in ${released} at packs; --no-fetch does not read the upstream source`,
      });
      assert.deepEqual(await cmdVerify({ root: released }), {
        ok: false, code: 2, error: `no pack catalog found in ${released} at packs; verify reads only a local catalog`,
      });
      assert.equal(exists(releasedLibrary), false, 'a missing catalog is not created');

      const vendoredLibrary = path.join(vendored, 'packs');
      const listed = await cmdList({ root: vendored, library: vendoredLibrary });
      assert.deepEqual([listed.result?.origin, listed.result?.packs.map((pack) => pack.name)], ['local', ['zulu']]);
      assert.equal((await cmdAdd({ root: vendored, library: vendoredLibrary, name: 'zulu', force: false })).ok, true);
      const folder = await cmdList({ root: vendored, library: vendoredLibrary, source: catalog.repo, fetch: false });
      assert.deepEqual(folder.result?.packs.map((pack) => pack.name), ['alpha', 'beta'], 'a local folder needs no fetch');
      for (const result of [
        await cmdList({ root: released, library: releasedLibrary, fetch: false, source: GITHUB_SOURCE }),
        await cmdAdd({ root: released, library: releasedLibrary, name: 'alpha', force: false, fetch: false, source: GITHUB_SOURCE }),
        await cmdRefresh({ root: vendored, library: vendoredLibrary, name: 'zulu', fetch: false, source: GITHUB_SOURCE }),
      ]) {
        assert.equal(result.ok, false);
        assert.match(result.error ?? '', /--no-fetch does not fetch it/);
      }
      const verified = await cmdVerify({ root: vendored, library: vendoredLibrary });
      assert.deepEqual(verified.result?.verified.map((entry) => entry.name), ['zulu'], 'verify reads only the local catalog');

      assert.deepEqual(server.requests, [], 'nothing reached GitHub');
      assert.deepEqual(calls.filter(({ command }) => command === 'git'), [], 'nothing ran Git');
      assert.deepEqual(fs.readdirSync(temporary), []);
    });
  } finally {
    cleanup(released);
    cleanup(vendored);
    cleanup(catalog.parent);
  }
});

/* ------------------------------------------- explicit GitHub access (089) */

// A sentinel token is made in this process's memory only, and every check of it
// reports a boolean or a count, so no assertion can print it.
/** A bearer-shaped sentinel that no real account holds. */
const sentinelToken = () => `gho_${crypto.randomUUID().replaceAll('-', '')}`;
/** @param {unknown} text @param {string} needle */
const occurrences = (text, needle) => String(text).split(needle).length - 1;
/** How often `needle` occurs in the files under `directory`. @param {string} directory @param {string} needle */
const occurrencesUnder = (directory, needle) => relativeFiles(directory)
  .reduce((count, file) => count + occurrences(fs.readFileSync(path.join(directory, ...file.split('/'))).toString('latin1'), needle), 0);

test('T001 explicit access reaches only GitHub API requests through a catalog read, add, preview and refresh, and none after the write gate', async () => {
  const catalog = createGitHubCatalog();
  const root = createRoot();
  const server = githubStandIn(catalog.repo);
  const sentinel = sentinelToken();
  const ambient = sentinelToken();
  const github = { root, library: path.join(root, 'packs'), source: GITHUB_SOURCE, ref: 'main' };
  /** The requests since the last look: API and raw counts, and how many carried which credential. */
  const take = () => {
    const taken = server.calls.splice(0);
    const api = taken.filter(({ url }) => url.startsWith(`${GITHUB_API}/`));
    const raw = taken.filter(({ url }) => url.startsWith(`${GITHUB_RAW}/`));
    return {
      api: api.length,
      raw: raw.length,
      apiWithAccess: api.filter(({ authorization }) => authorization === `Bearer ${sentinel}`).length,
      withAnyCredential: taken.filter(({ authorization }) => authorization !== null).length,
    };
  };
  const access = new GitHubAccess(sentinel);
  /** @type {unknown[]} */
  const results = [];
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      const listed = await resolveCatalogDir({ ...github, fetch: true, access });
      assert.ok('dir' in listed, 'the catalog was read');
      await listed.dispose?.();
      // The five-request Reload baseline holds with access: the branch twice, the commit and two trees.
      assert.deepEqual(take(), { api: 5, raw: 2, apiWithAccess: 5, withAnyCredential: 5 });

      const preview = await cmdPreviewAdd({ ...github, name: 'alpha', access });
      assert.equal(preview.ok, true, preview.error);
      const previewed = take();
      assert.deepEqual([previewed.apiWithAccess, previewed.withAnyCredential], [previewed.api, previewed.api]);
      assert.ok(previewed.raw > 0, 'raw downloads were made, and none carried the access');

      /** @type {number | null} */
      let atGate = null;
      const gate = async () => { atGate = server.calls.length; return true; };
      const added = await cmdAdd({ ...github, name: 'alpha', force: false, access, beforeWrite: gate });
      assert.equal(added.ok, true, added.error);
      assert.equal(server.calls.length, atGate, 'the source was read before the write gate, and nothing after it');
      const installing = take();
      assert.deepEqual([installing.apiWithAccess, installing.withAnyCredential], [installing.api, installing.api]);

      publishCatalog(catalog.repo, catalogFiles('two'), 'revision two');
      const refreshPreview = await cmdPreviewRefresh({ ...github, name: 'alpha', access });
      assert.equal(refreshPreview.ok, true, refreshPreview.error);
      const refreshed = await cmdRefresh({ ...github, name: 'alpha', access, beforeWrite: gate });
      assert.equal(refreshed.ok, true, refreshed.error);
      assert.equal(server.calls.length, atGate, 'the refresh read nothing after its write gate');
      const refreshing = take();
      assert.deepEqual([refreshing.apiWithAccess, refreshing.withAnyCredential], [refreshing.api, refreshing.api]);
      results.push(listed, preview, added, refreshPreview, refreshed);

      // A caller that passes no access, as the command line, chat Compose and bundle updates never do, reads
      // anonymously, and a token in the user's environment is never adopted.
      const saved = { GH_TOKEN: process.env.GH_TOKEN, GITHUB_TOKEN: process.env.GITHUB_TOKEN };
      Object.assign(process.env, { GH_TOKEN: ambient, GITHUB_TOKEN: ambient });
      try {
        const anonymous = await cmdPreviewRefresh({ ...github, name: 'alpha' });
        assert.equal(anonymous.ok, true, anonymous.error);
        results.push(anonymous);
      } finally {
        for (const [name, value] of Object.entries(saved)) {
          if (value === undefined) delete process.env[name];
          else process.env[name] = value;
        }
      }
      const unauthenticated = take();
      assert.ok(unauthenticated.api > 0);
      assert.equal(unauthenticated.withAnyCredential, 0, 'no request carried a credential');
      assert.deepEqual(fs.readdirSync(temporary), [], 'every acquired copy, stage and transaction was removed');
      assert.deepEqual(calls, [], 'GitHub was never cloned');
    });
    assert.equal(occurrences(JSON.stringify(results), sentinel), 0, 'no result holds the access');
    assert.equal(occurrencesUnder(root, sentinel) + occurrencesUnder(root, ambient), 0, 'no file in the workspace holds a credential');
  } finally {
    cleanup(root);
    cleanup(catalog.parent);
  }
});

test('T001 Compose keeps the closed reason GitHub refused a read for, with no retry, no provider text and nothing written', async (t) => {
  const catalog = createGitHubCatalog();
  const root = createRoot();
  const sentinel = sentinelToken();
  const github = { root, library: path.join(root, 'packs'), source: GITHUB_SOURCE, ref: 'main' };
  try {
    // An installed beta gives a refresh something to read.
    await withAcquisition(githubStandIn(catalog.repo), async () => {
      const installed = await cmdAdd({ ...github, name: 'beta', force: false });
      assert.equal(installed.ok, true, installed.error);
    });
    for (const { name, status, headers, access, reason } of [
      { name: 'a 429 to a read with access', status: 429, headers: { 'retry-after': '60' }, access: true, reason: 'rate_limited' },
      { name: 'an exhausted anonymous allowance', status: 403, headers: { 'x-ratelimit-remaining': '0' }, access: false, reason: 'rate_limited' },
      { name: 'a 401 to a read with access', status: 401, headers: {}, access: true, reason: 'credential_rejected' },
      { name: 'an ordinary 403 to a read with access', status: 403, headers: {}, access: true, reason: undefined },
      { name: 'a 404 to a read with access', status: 404, headers: {}, access: true, reason: undefined },
    ]) {
      await t.test(name, async () => {
        const server = githubStandIn(catalog.repo);
        server.intercept(async (url) => (url.startsWith(`${GITHUB_API}/`)
          ? new Response('{"message":"planted provider text"}', { status, headers }) : undefined));
        await withAcquisition(server, async ({ calls, temporary }) => {
          const before = mutationSnapshot(root);
          const given = access ? { access: new GitHubAccess(sentinel) } : {};
          const unreached = async () => assert.fail('a refused read never reaches the write gate');
          /** @type {Array<[string, any]>} */
          const results = [
            ['catalog', await resolveCatalogDir({ ...github, fetch: true, ...given })],
            ['add preview', await cmdPreviewAdd({ ...github, name: 'alpha', ...given })],
            ['add', await cmdAdd({ ...github, name: 'alpha', force: false, ...given, beforeWrite: unreached })],
            ['refresh preview', await cmdPreviewRefresh({ ...github, name: 'beta', ...given })],
            ['refresh', await cmdRefresh({ ...github, name: 'beta', ...given, beforeWrite: unreached })],
          ];
          for (const [label, result] of results) {
            assert.equal(result.reason, reason, label);
            assert.equal(Object.hasOwn(result, 'reason'), reason !== undefined, `${label}: a reason only for a rate limit or a rejected access`);
            assert.match(result.error, new RegExp(`HTTP ${status}`), label);
            assert.equal(occurrences(result.error, 'planted provider text'), 0, `${label}: no provider text`);
            assert.equal(occurrences(JSON.stringify(result), sentinel), 0, `${label}: no credential`);
            if (label !== 'catalog') assert.deepEqual([result.ok, result.code, result.mutation], [false, 2, 'none'], label);
          }
          assert.equal(server.requests.length, results.length, 'each read stopped at its first, refused, request: nothing was retried');
          assertMutationUnchanged(root, before);
          assert.deepEqual(fs.readdirSync(temporary), []);
          assert.deepEqual(calls, []);
        });
      });
    }
  } finally {
    cleanup(root);
    cleanup(catalog.parent);
  }
});

test('T002 an other-host clone whose stop is unconfirmed is reported with its kept material, and Compose writes nothing', async () => {
  const root = createRoot();
  const before = mutationSnapshot(root);
  const repository = 'https://git.example.invalid/acme/catalog';
  try {
    await withAcquisition(null, async ({ calls, temporary }) => {
      const result = await cmdAdd({ root, library: path.join(root, 'packs'), name: 'alpha', force: false, source: repository, ref: 'main' });
      assert.equal(result.ok, false);
      assert.equal(result.code, 2);
      assert.match(result.error ?? '', new RegExp(`^failed to fetch source ${repository.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')} @ main: `
        + 'Git did not finish within the 60-second acquisition deadline; its process tree could not be confirmed stopped, so its temporary material was kept at '));
      const kept = fs.readdirSync(temporary);
      assert.equal(kept.length, 1, 'only the acquisition root remains; no stage was created');
      assert.match(kept[0], /^dude-pack-/);
      assert.ok(result.error?.endsWith(path.join(temporary, kept[0])), 'the error names the kept root');
      assertMutationUnchanged(root, before);
      assert.deepEqual(calls.map(({ command, args }) => [command, args[0]]), [['git', 'clone']], 'nothing runs after the stopped clone');
    }, {
      spawnSync: () => ({
        pid: 4242,
        status: null,
        signal: 'SIGKILL',
        error: Object.assign(new Error('spawnSync git ETIMEDOUT'), { code: 'ETIMEDOUT' }),
        stdout: null,
        stderr: null,
        output: [null, null, null],
      }),
    });
  } finally {
    cleanup(root);
  }
});

test('T002 Compose guidance describes targeted GitHub reads, other-host clones, cleanup, and the anonymous-access limit', () => {
  const text = fs.readFileSync(new URL('./SKILL.md', import.meta.url), 'utf8');
  const unwrap = (/** @type {string} */ value) => value.replace(/\s+/g, ' ');
  const catalog = unwrap(text.split('\n## Catalog Resolution\n')[1]?.split('\n## Verify')[0] ?? '');
  assert.ok(catalog, 'the shipped skill must contain the catalog resolution section');
  for (const requirement of [
    'is read over anonymous HTTPS and never cloned, not even after a failure',
    '`list` downloads only each direct `<name>/pack.md` in the selected folder, or a single pack\'s own `pack.md`, and the tree listings that find them',
    '`add` and `refresh` download only the selected pack\'s complete folder, including nested skill files, scripts, assets, and shipped notices',
    'a branch, tag, or `latest` that moves during the read is refused rather than mixed',
    '**Other hosts**, GitHub Enterprise included, are cloned whole with Git',
    // The cleanup promise names its exception beside it.
    'which Compose removes before it answers or writes, including after a failure. The one exception is a Git clone whose process tree cannot be confirmed stopped',
    'Compose keeps it and reports the unconfirmed cleanup in its refusal',
    'the error says so and names the temporary material it kept',
    'Compose sends no token and uses none of Git\'s credential helpers, `.netrc`, SSH keys, or proxy settings for them',
    'therefore fails visibly, and Compose never retries it through Git',
    'Git is required only for remote sources on other hosts',
  ]) assert.ok(catalog.includes(requirement), `missing catalog resolution rule: ${requirement}`);
});

/* --------------------------------------- 083 T001 previews and the write gate */

test('083 T001 add and remove dry runs write nothing, repeat identically, and agree with the action', async () => {
  // Arrange
  const root = createRoot();
  const stages = trackStageDirectories();
  try {
    writePack(root, 'mixed', [packAgent('mixed', 'worker', { name: 'Mixed Worker' })], {
      skill: true,
      instruction: true,
      prompt: true,
    });
    const library = path.join(root, 'packs');
    const before = mutationSnapshot(root);

    // Act
    const preview = await cmdPreviewAdd({ root, library, name: 'mixed' });

    // Assert
    assert.equal(preview.ok, true, preview.error);
    assert.deepEqual(preview.result, {
      items: [
        { kind: 'Agent', name: 'dude-pack-mixed-worker' },
        { kind: 'Instructions', name: 'dude-pack-mixed-guide' },
        { kind: 'Prompt', name: 'dude-pack-mixed-ask' },
        { kind: 'Skill', name: 'dude-pack-mixed-helper' },
      ],
      files: [
        '.github/agents/dude-pack-mixed-worker.agent.md',
        '.github/instructions/dude-pack-mixed-guide.instructions.md',
        '.github/prompts/dude-pack-mixed-ask.prompt.md',
        '.github/skills/dude-pack-mixed-helper',
      ],
      source: { type: 'local', location: fs.realpathSync(library) },
      conflicts: [],
      tools: [],
    });
    assert.deepEqual(await cmdPreviewAdd({ root, library, name: 'mixed' }), preview, 'a repeated add preview differs');
    assertMutationUnchanged(root, before);
    assertNoSurvivingStageDirectories(stages.directories);

    // The add records exactly the files and source its preview showed.
    assert.equal((await addPack(root, 'mixed')).ok, true);
    assert.deepEqual(readProfile(root).installed.mixed, { files: preview.result.files, source: preview.result.source });
    assert.deepEqual(await cmdPreviewAdd({ root, library, name: 'mixed' }),
      { ok: false, code: 2, mutation: 'none', error: 'pack "mixed" is already installed' });

    const installed = mutationSnapshot(root);
    const removal = cmdPreviewRemove({ root, name: 'mixed' });
    assert.deepEqual(removal, { ok: true, code: 0, result: { files: preview.result.files } });
    assert.deepEqual(cmdPreviewRemove({ root, name: 'mixed' }), removal, 'a repeated remove preview differs');
    assertMutationUnchanged(root, installed);
    const removed = cmdRemove({ root, name: 'mixed' });
    assert.equal(removed.ok, true, removed.error);
    assert.deepEqual(removed.result.files, removal.result.files);

    // A destination the add refuses is a named conflict in its preview, not a refusal.
    fs.writeFileSync(path.join(root, '.github', 'agents', 'dude-pack-mixed-worker.agent.md'), '# foreign\n');
    const blocked = await cmdPreviewAdd({ root, library, name: 'mixed' });
    assert.equal(blocked.ok, true, blocked.error);
    assert.deepEqual(blocked.result.conflicts, ['.github/agents/dude-pack-mixed-worker.agent.md']);
    assert.match((await addPack(root, 'mixed')).error || '',
      /^destination ownership conflict:\n {2}\.github\/agents\/dude-pack-mixed-worker\.agent\.md \(already exists/);
    assertNoSurvivingStageDirectories(stages.directories);
  } finally {
    stages.restore();
    cleanup(root);
  }
});

test('083 T001 a remote add dry run reports the resolved commit its add records, and tools read before the copy is removed', async () => {
  const remote = createRemoteCatalog();
  const root = createReleasedRoot();
  try {
    writeRemotePack(remote.repo, 'demo', 'v1');
    const manifestPath = path.join(remote.repo, 'packs', 'demo', 'pack.md');
    fs.writeFileSync(manifestPath, fs.readFileSync(manifestPath, 'utf8')
      .replace('---\n# demo v1', 'requires:\n  tools: [dude-fixture-missing-tool]\n---\n# demo v1'));
    const commit = commitRemote(remote.repo, 'v1');
    const args = { root, library: path.join(root, 'packs'), name: 'demo', source: remote.source, ref: 'main' };
    const before = mutationSnapshot(root);

    const preview = await cmdPreviewAdd(args);

    assert.equal(preview.ok, true, preview.error);
    assert.deepEqual(preview.result.source,
      { type: 'remote', repository: remote.source, requested_ref: 'main', resolved_commit: commit });
    assert.deepEqual(preview.result.tools, [{ name: 'dude-fixture-missing-tool', found: false }]);
    assertMutationUnchanged(root, before);
    assert.equal((await cmdAdd({ ...args, force: false })).ok, true);
    assert.deepEqual(readProfile(root).installed.demo.source, preview.result.source);
  } finally {
    cleanup(root);
    fs.rmSync(remote.parent, { recursive: true, force: true });
  }
});

test('083 T001 the add dry run reports each required tool as found or missing on PATH, and add checks none', async () => {
  // Arrange: one tool is an executable file in a PATH folder (through PATHEXT on Windows).
  const root = scaffold();
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-bin-'));
  const savedPath = process.env.PATH;
  try {
    if (process.platform === 'win32') {
      fs.writeFileSync(path.join(bin, 'dude-fixture-tool.cmd'), '@echo off\r\n');
    } else {
      fs.writeFileSync(path.join(bin, 'dude-fixture-tool'), '#!/bin/sh\n', { mode: 0o755 });
    }
    fs.writeFileSync(
      path.join(root, 'packs', 'demo', 'pack.md'),
      '---\nname: demo\ndescription: "demo fixture pack"\nrequires:\n  tools: [dude-fixture-tool, dude-fixture-missing-tool]\n---\n# demo\n',
    );
    process.env.PATH = `${bin}${path.delimiter}${savedPath ?? ''}`;
    const before = mutationSnapshot(root);

    // Act
    const preview = await cmdPreviewAdd({ root, library: path.join(root, 'packs'), name: 'demo' });

    // Assert
    assert.equal(preview.ok, true, preview.error);
    assert.deepEqual(preview.result.tools, [
      { name: 'dude-fixture-tool', found: true },
      { name: 'dude-fixture-missing-tool', found: false },
    ]);
    assertMutationUnchanged(root, before);
    // Tool checks stay out of add itself, so verify and chat installs behave as before.
    const added = await addPack(root, 'demo');
    assert.equal(added.ok, true, added.error);
  } finally {
    if (savedPath === undefined) delete process.env.PATH;
    else process.env.PATH = savedPath;
    fs.rmSync(bin, { recursive: true, force: true });
    cleanup(root);
  }
});

test('083 T001 a write gate that says no writes nothing for add or refresh, and a change during its wait is still refused', async () => {
  const root = scaffold();
  try {
    writePack(root, 'other', [packAgent('other', 'worker')], { skill: false });
    const library = path.join(root, 'packs');
    const no = async () => false;

    // Add: "no" writes nothing.
    const before = mutationSnapshot(root);
    assert.deepEqual(await cmdAdd({ root, library, name: 'demo', force: false, beforeWrite: no }), {
      ok: false, code: 2, mutation: 'none', error: 'write not confirmed for add of pack "demo"; refusing add',
    });
    assertMutationUnchanged(root, before);

    // Add: the gate runs before the profile recheck, which refuses a change made while it waited.
    const stale = await cmdAdd({
      root, library, name: 'demo', force: false, beforeWrite: async () => (await addPack(root, 'other')).ok,
    });
    assert.deepEqual(stale, {
      ok: false, code: 2, mutation: 'none', error: 'profile changed after authorizing add of pack "demo"; refusing add',
    });
    assertNoPackLeftovers(root, 'demo');
    const added = await cmdAdd({ root, library, name: 'demo', force: false, beforeWrite: async () => true });
    assert.equal(added.ok, true, added.error);

    // Refresh: "no", or a gate that fails, writes nothing; "yes" applies.
    const source = path.join(library, 'demo', 'agents', 'dude-pack-demo-worker.agent.md');
    fs.writeFileSync(source, fs.readFileSync(source, 'utf8').replace('You are Demo Worker.', 'You are Demo Worker v2.'));
    const installed = mutationSnapshot(root);
    assert.deepEqual(await cmdRefresh({ root, library, name: 'demo', beforeWrite: no }), {
      ok: false, code: 2, mutation: 'none', error: 'write not confirmed for refresh of pack "demo"; refusing refresh',
    });
    assert.deepEqual(
      await cmdRefresh({ root, library, name: 'demo', beforeWrite: async () => { throw new Error('gate disconnected'); } }),
      { ok: false, code: 2, mutation: 'none', error: 'gate disconnected' },
    );
    assertMutationUnchanged(root, installed);
    const refreshed = await cmdRefresh({ root, library, name: 'demo', beforeWrite: async () => true });
    assert.equal(refreshed.ok, true, refreshed.error);
    assert.match(fs.readFileSync(path.join(root, '.github', 'agents', 'dude-pack-demo-worker.agent.md'), 'utf8'),
      /You are Demo Worker v2\./);
  } finally {
    cleanup(root);
  }
});

test('083 T001 add and remove failures carry mutation: none before writing, restored after a caught failure, uncertain when restoring fails', async () => {
  const root = scaffold();
  const originalWriteFileSync = fs.writeFileSync;
  /**
   * Run one operation while the profile write fails, and with `restoring` while
   * restoring the profile fails too.
   * @param {boolean} restoring
   * @param {() => any} operation
   */
  const withFailingProfile = async (restoring, operation) => {
    fs.writeFileSync = (file, ...rest) => {
      const name = path.basename(String(file));
      if (name.startsWith('profile.md.tmp-') || (restoring && name === 'profile.md')) {
        throw new Error('injected profile write failure');
      }
      return originalWriteFileSync(file, ...rest);
    };
    try {
      return await operation();
    } finally {
      fs.writeFileSync = originalWriteFileSync;
    }
  };
  try {
    writePack(root, 'other', [packAgent('other', 'worker')], { skill: false });
    assert.equal((await addPack(root, 'other')).ok, true, 'a present profile is what a rollback restores');
    assert.equal((await addPack(root, 'Not A Name')).mutation, 'none');
    assert.equal(cmdRemove({ root, name: 'demo' }).mutation, 'none');

    const before = mutationSnapshot(root);
    const restoredAdd = await withFailingProfile(false, () => addPack(root, 'demo'));
    assert.equal(restoredAdd.mutation, 'restored', restoredAdd.error);
    assertMutationUnchanged(root, before);
    const uncertainAdd = await withFailingProfile(true, () => addPack(root, 'demo'));
    assert.equal(uncertainAdd.mutation, 'uncertain', uncertainAdd.error);
    assert.match(uncertainAdd.error || '', /rollback failed/);

    assert.equal((await addPack(root, 'demo')).ok, true);
    const installed = mutationSnapshot(root);
    const restoredRemove = await withFailingProfile(false, () => cmdRemove({ root, name: 'demo' }));
    assert.equal(restoredRemove.mutation, 'restored', restoredRemove.error);
    assertMutationUnchanged(root, installed);
    const uncertainRemove = await withFailingProfile(true, () => cmdRemove({ root, name: 'demo' }));
    assert.equal(uncertainRemove.mutation, 'uncertain', uncertainRemove.error);
    assert.match(uncertainRemove.error || '', /rollback failed/);
  } finally {
    fs.writeFileSync = originalWriteFileSync;
    cleanup(root);
  }
});

test('083 T001 source CLI accepts --dry-run for add and remove, and --json prints the preview', async () => {
  const root = scaffold();
  try {
    const before = mutationSnapshot(root);
    const add = runCompose(root, 'add', 'demo', '--dry-run', '--json');
    assert.equal(add.status, 0, add.stderr);
    const expected = await cmdPreviewAdd({ root, library: path.join(root, 'packs'), name: 'demo' });
    assert.deepEqual(JSON.parse(add.stdout), { ok: true, ...expected.result });
    const human = runCompose(root, 'add', 'demo', '--dry-run');
    assert.equal(human.status, 0, human.stderr);
    assert.equal(human.stdout, '[OK] add preview: 2 item(s), 0 conflict(s), no missing tools\n');
    assertMutationUnchanged(root, before);

    assert.equal((await addPack(root, 'demo')).ok, true);
    const installed = mutationSnapshot(root);
    const remove = runCompose(root, 'remove', 'demo', '--dry-run', '--json');
    assert.equal(remove.status, 0, remove.stderr);
    assert.deepEqual(JSON.parse(remove.stdout), { ok: true, files: readProfile(root).installed.demo.files });
    assertMutationUnchanged(root, installed);

    // Other commands still answer --dry-run with usage, which names the new scope.
    const usage = runCompose(root, 'status', '--dry-run');
    assert.equal(usage.status, 0);
    assert.match(usage.stdout, /--dry-run {11}preview add, remove, refresh, add-app, or remove-app without writing/);
  } finally {
    cleanup(root);
  }
});

/* ------------------------------------------ 096 T003 configurable pack catalog */

/** A nested catalog folder, as a project might configure it. */
const NESTED = 'resources/capabilities';

/** @param {Record<string, unknown>} fields */
const manifestDocument = (fields) => `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify(fields)}\n\`\`\`\n`;

/** @param {string} directory @param {Record<string, string>} files repository-relative paths */
function writeTree(directory, files) {
  for (const [relative, bytes] of Object.entries(files)) {
    const target = path.join(directory, ...relative.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
  }
}

/**
 * One pack's files below `prefix`, whose description and rendered agent say
 * which catalog it came from, so a read of the wrong folder cannot pass.
 * @param {string} prefix a catalog folder, or '' for paths inside one
 * @param {string} name
 * @param {string} label
 * @returns {Record<string, string>}
 */
function labeledPackFiles(prefix, name, label) {
  const pack = prefix ? `${prefix}/${name}` : name;
  return {
    [`${pack}/pack.md`]: `---\nname: ${name}\ndescription: ${JSON.stringify(`${name} ${label}`)}\n---\n# ${name}\n`,
    [`${pack}/agents/dude-pack-${name}-worker.agent.md`]: agentSource({ name: `${name} ${label}` }),
  };
}

/** @param {string} catalogDir @param {string} name @param {string} label */
function writeLabeledPack(catalogDir, name, label) {
  writeTree(catalogDir, labeledPackFiles('', name, label));
}

/** @param {Awaited<ReturnType<typeof cmdList>>} listed @returns {string[][]} each listed pack's name and description */
function listedPacks(listed) {
  assert.equal(listed.ok, true, listed.error);
  return listed.result.packs.map((/** @type {any} */ { name, description }) => [name, description]);
}

/** @param {ReturnType<typeof runCompose>} result */
function cliJson(result) {
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

/**
 * Run `act` while recording every synchronous filesystem call this process makes
 * on a path under `directories`, as Compose and the shared resolvers read and
 * write. A catalog that must not be consulted records nothing.
 * @param {string[]} directories
 * @param {() => Promise<void>} act
 * @returns {Promise<string[]>}
 */
async function accessesUnder(directories, act) {
  const watched = directories.map((directory) => path.resolve(directory));
  /** @type {string[]} */
  const touched = [];
  /** @param {unknown} target */
  const note = (target) => {
    if (typeof target !== 'string' && !(target instanceof URL)) return;
    const resolved = path.resolve(target instanceof URL ? fileURLToPath(target) : target);
    if (watched.some((directory) => resolved === directory || resolved.startsWith(`${directory}${path.sep}`))) touched.push(resolved);
  };
  const names = ['accessSync', 'copyFileSync', 'cpSync', 'existsSync', 'lstatSync', 'mkdirSync', 'opendirSync',
    'readFileSync', 'readdirSync', 'realpathSync', 'renameSync', 'rmSync', 'statSync', 'writeFileSync'];
  const originals = Object.fromEntries(names.map((name) => [name, /** @type {any} */ (fs)[name]]));
  for (const name of names) {
    const original = originals[name];
    /** @type {any} */
    const recorded = function (/** @type {any[]} */ ...args) {
      note(args[0]);
      if (['copyFileSync', 'cpSync', 'renameSync'].includes(name)) note(args[1]);
      // @ts-ignore -- forwarded with the caller's receiver
      return original.apply(this, args);
    };
    if (name === 'realpathSync') recorded.native = original.native;
    /** @type {any} */ (fs)[name] = recorded;
  }
  try {
    await act();
  } finally {
    Object.assign(fs, originals);
  }
  return touched;
}

/**
 * Run a verify and report where it copied files: for each disposable root it
 * made, every file copied into it, relative to that root, with its source.
 * @param {() => Promise<any>} verify
 */
async function verifyCopies(verify) {
  const stages = trackStageDirectories();
  const copyFileSync = fs.copyFileSync;
  /** @type {Array<{ source: string, destination: string }>} */
  const copies = [];
  fs.copyFileSync = (source, destination, ...rest) => {
    copies.push({ source: path.resolve(String(source)), destination: path.resolve(String(destination)) });
    return copyFileSync(source, destination, ...rest);
  };
  try {
    const result = await verify();
    const roots = stages.directories.filter((directory) => path.basename(directory).startsWith('dude-verify-'));
    const into = roots.map((root) => copies
      .filter(({ destination }) => destination.startsWith(`${path.resolve(root)}${path.sep}`))
      .map(({ source, destination }) => ({ source, relative: path.relative(path.resolve(root), destination).split(path.sep).join('/') }))
      .filter(({ relative }) => !relative.startsWith('.github/') && !relative.startsWith('.dude/')));
    return { result, roots, into };
  } finally {
    fs.copyFileSync = copyFileSync;
    stages.restore();
  }
}

/** The catalog files `verify` must copy for packs `names` at folder `packsPath`. @param {string} packsPath @param {string[]} names */
const catalogCopiesOf = (packsPath, names) => names
  .flatMap((name) => Object.keys(labeledPackFiles(packsPath, name, '')))
  .sort();

test('096 T003 a nested packs_path is the one catalog list, add, refresh, their previews, and verify read; decoys are never touched', async () => {
  const root = createRoot();
  try {
    // Arrange: the configured catalog, and decoys at the default and the former location.
    writeManifest(root, { packs_path: NESTED });
    const selected = path.join(root, ...NESTED.split('/'));
    writeLabeledPack(selected, 'alpha', 'nested');
    writeLabeledPack(selected, 'bravo', 'nested');
    for (const decoy of ['packs', 'library/packs']) {
      writeLabeledPack(path.join(root, ...decoy.split('/')), 'alpha', `decoy at ${decoy}`);
      writeLabeledPack(path.join(root, ...decoy.split('/')), 'decoy-only', `decoy at ${decoy}`);
    }
    const decoysBefore = snapshotTree(root, ['packs', 'library']);
    const location = { type: 'local', location: fs.realpathSync(selected) };

    // Act: every catalog-dependent operation, given no catalog argument.
    /** @type {Record<string, any>} */
    const results = {};
    const touched = await accessesUnder([path.join(root, 'packs'), path.join(root, 'library')], async () => {
      results.listed = await cmdList({ root });
      results.addPreview = await cmdPreviewAdd({ root, name: 'alpha' });
      results.added = await cmdAdd({ root, name: 'alpha', force: false });
      writeLabeledPack(selected, 'alpha', 'nested v2');
      results.refreshPreview = await cmdPreviewRefresh({ root, name: 'alpha' });
      results.refreshed = await cmdRefresh({ root, name: 'alpha' });
      results.verify = await verifyCopies(() => cmdVerify({ root }));
    });

    // Assert: only the configured folder was read, and nothing touched the decoys.
    assert.deepEqual(touched, [], 'no decoy catalog was read or written');
    assert.deepEqual(snapshotTree(root, ['packs', 'library']), decoysBefore);
    assert.deepEqual(listedPacks(results.listed), [['alpha', 'alpha nested'], ['bravo', 'bravo nested']]);
    assert.equal(results.listed.result.origin, 'local');
    assert.equal(results.addPreview.ok, true, results.addPreview.error);
    assert.deepEqual(results.addPreview.result.source, location);
    assert.equal(results.added.ok, true, results.added.error);
    assert.equal(results.refreshPreview.ok, true, results.refreshPreview.error);
    assert.deepEqual(results.refreshPreview.result.source, location);
    assert.equal(results.refreshed.ok, true, results.refreshed.error);
    assertInstalledVersion(root, 'alpha', 'nested v2');
    assert.deepEqual(readProfile(root).installed.alpha.source, location);

    // verify installs each configured pack from a copy of that catalog at the same folder.
    const { result: verified, roots, into } = results.verify;
    assert.deepEqual(verified.result.verified.map((/** @type {any} */ entry) => [entry.name, entry.error]), [['alpha', undefined], ['bravo', undefined]]);
    assert.equal(roots.length, 2);
    for (const files of into) {
      assert.deepEqual(files.map((/** @type {any} */ file) => file.relative).sort(), catalogCopiesOf(NESTED, ['alpha', 'bravo']));
      assert.ok(files.every((/** @type {any} */ file) => file.source.startsWith(`${selected}${path.sep}`)), 'copied from the configured catalog');
    }
  } finally {
    cleanup(root);
  }
});

test('096 T003 without packs_path the catalog is packs, and library/packs is never read or used as a fallback', async () => {
  const root = createRoot();
  const legacyOnly = createReleasedRoot();
  try {
    // A default catalog beside a decoy at the former location.
    writeLabeledPack(path.join(root, 'packs'), 'alpha', 'default');
    writeLabeledPack(path.join(root, 'library', 'packs'), 'alpha', 'former');
    writeLabeledPack(path.join(root, 'library', 'packs'), 'legacy-only', 'former');
    /** @type {Record<string, any>} */
    const results = {};
    const touched = await accessesUnder([path.join(root, 'library')], async () => {
      results.listed = await cmdList({ root });
      results.added = await addPack(root, 'alpha');
      results.verified = await cmdVerify({ root });
      results.legacy = await cmdAdd({ root, name: 'legacy-only', force: false, fetch: false });
    });
    assert.deepEqual(touched, [], 'library/packs was not read');
    assert.deepEqual(listedPacks(results.listed), [['alpha', 'alpha default']]);
    assert.equal(results.added.ok, true, results.added.error);
    assertInstalledVersion(root, 'alpha', 'default');
    assert.deepEqual(readProfile(root).installed.alpha.source, { type: 'local', location: fs.realpathSync(path.join(root, 'packs')) });
    assert.deepEqual(results.verified.result.verified.map((/** @type {any} */ entry) => [entry.name, entry.error]), [['alpha', undefined]]);
    assert.equal(results.legacy.error, `pack not found in catalog: ${path.join(root, 'packs', 'legacy-only').replace(/\\/g, '/')}`);

    // Only library/packs exists and no upstream is configured: every operation names the folder it searched.
    writeLabeledPack(path.join(legacyOnly, 'library', 'packs'), 'alpha', 'former');
    const before = mutationSnapshot(legacyOnly);
    const formerBefore = snapshotTree(legacyOnly, ['library']);
    const missing = `no pack catalog found in ${legacyOnly} at packs`;
    const noUpstream = 'and no upstream source is configured (seed .dude/metadata/bundle-manifest.md or pass --source)';
    assert.deepEqual(await cmdList({ root: legacyOnly }), { ok: false, code: 2, error: `${missing} ${noUpstream}` });
    assert.deepEqual(await cmdList({ root: legacyOnly, fetch: false }),
      { ok: false, code: 2, error: `${missing}; --no-fetch does not read the upstream source` });
    assert.deepEqual(await cmdAdd({ root: legacyOnly, name: 'alpha', force: false }),
      { ok: false, code: 2, mutation: 'none', error: `${missing} ${noUpstream}` });
    assert.deepEqual(await cmdVerify({ root: legacyOnly }), { ok: false, code: 2, error: `${missing}; verify reads only a local catalog` });
    const cliList = runCompose(legacyOnly, 'list');
    assert.deepEqual([cliList.status, cliList.stdout, cliList.stderr], [2, '', `[FAIL] ${missing} ${noUpstream}\n`]);
    const cliVerify = runCompose(legacyOnly, 'verify', '--json');
    assert.equal(cliVerify.status, 2);
    assert.deepEqual(JSON.parse(cliVerify.stdout), { ok: false, error: `${missing}; verify reads only a local catalog` });
    assertMutationUnchanged(legacyOnly, before);
    assert.deepEqual(snapshotTree(legacyOnly, ['library']), formerBefore);
    assert.equal(exists(path.join(legacyOnly, 'packs')), false, 'a missing catalog is not created');
  } finally {
    cleanup(root);
    cleanup(legacyOnly);
  }
});

test('096 T003 --packs-path selects another folder for one invocation, from the CLI and the API alike, and is never saved', async () => {
  const root = createRoot();
  try {
    writeManifest(root, { packs_path: NESTED });
    const configured = path.join(root, ...NESTED.split('/'));
    const override = path.join(root, 'alt', 'catalog');
    writeLabeledPack(configured, 'alpha', 'configured');
    writeLabeledPack(override, 'alpha', 'override');
    writeLabeledPack(override, 'charlie', 'override');
    const manifest = manifestBytes(root);
    const location = { type: 'local', location: fs.realpathSync(override) };

    // list: the option and the flag select the override; without either, the setting applies.
    assert.deepEqual(listedPacks(await cmdList({ root, packsPath: 'alt/catalog' })), [['alpha', 'alpha override'], ['charlie', 'charlie override']]);
    assert.deepEqual(cliJson(runCompose(root, 'list', '--packs-path', 'alt/catalog', '--json')).packs.map((/** @type {any} */ pack) => pack.description),
      ['alpha override', 'charlie override']);
    assert.deepEqual(cliJson(runCompose(root, 'list', '--json')).packs.map((/** @type {any} */ pack) => pack.description), ['alpha configured']);

    // add: its preview and the add read the override, in either spelling of the path.
    assert.deepEqual(cliJson(runCompose(root, 'add', 'alpha', '--dry-run', '--packs-path', 'alt/catalog', '--json')).source, location);
    assert.equal(cliJson(runCompose(root, 'add', 'alpha', '--packs-path', './alt/catalog/', '--json')).added, 'alpha');
    assertInstalledVersion(root, 'alpha', 'override');
    assert.deepEqual(readProfile(root).installed.alpha.source, location);

    // refresh: its preview and the refresh read the override; without it, the configured folder.
    writeLabeledPack(override, 'alpha', 'override v2');
    assert.deepEqual(cliJson(runCompose(root, 'refresh', 'alpha', '--dry-run', '--packs-path', 'alt/catalog', '--json')).source, location);
    assertInstalledVersion(root, 'alpha', 'override');
    cliJson(runCompose(root, 'refresh', 'alpha', '--packs-path', 'alt/catalog', '--json'));
    assertInstalledVersion(root, 'alpha', 'override v2');
    const preview = await cmdPreviewRefresh({ root, name: 'alpha', packsPath: 'alt/catalog' });
    assert.deepEqual(preview.result?.source, location);
    cliJson(runCompose(root, 'refresh', 'alpha', '--json'));
    assertInstalledVersion(root, 'alpha', 'configured');
    assert.deepEqual(readProfile(root).installed.alpha.source, { type: 'local', location: fs.realpathSync(configured) });

    // verify: the override's packs, through the option and the flag, copied at the override's folder.
    const viaApi = await verifyCopies(() => cmdVerify({ root, packsPath: 'alt/catalog' }));
    assert.deepEqual(viaApi.result.result.verified.map((/** @type {any} */ entry) => [entry.name, entry.error]), [['alpha', undefined], ['charlie', undefined]]);
    for (const files of viaApi.into) assert.deepEqual(files.map((/** @type {any} */ file) => file.relative).sort(), catalogCopiesOf('alt/catalog', ['alpha', 'charlie']));
    const viaCli = runCompose(root, 'verify', '--packs-path', 'alt/catalog', '--json');
    assert.deepEqual(JSON.parse(viaCli.stdout).verified.map((/** @type {any} */ entry) => entry.name), ['alpha', 'charlie'], viaCli.stderr);

    assert.deepEqual(manifestBytes(root), manifest, 'no invocation saved its catalog path');
    assert.deepEqual(cliJson(runCompose(root, 'list', '--json')).packs.map((/** @type {any} */ pack) => pack.description), ['alpha configured']);
  } finally {
    cleanup(root);
  }
});

test('096 T003 an invalid or unreadable catalog setting is refused before any catalog read or change, even with an override, while status and remove still work', async () => {
  const root = scaffold();
  try {
    assert.equal((await addPack(root, 'demo')).ok, true);
    writeLabeledPack(path.join(root, 'packs'), 'other', 'default');
    const manifestPath = path.join(root, '.dude', 'metadata', 'bundle-manifest.md');
    const cases = [
      ['an empty value', manifestDocument({ packs_path: '' }), /packs_path must not be empty$/],
      ['a blank value', manifestDocument({ packs_path: '   ' }), /packs_path must not be empty$/],
      ['a number', manifestDocument({ packs_path: 7 }), /packs_path must be a string$/],
      ['a list', manifestDocument({ packs_path: ['packs'] }), /packs_path must be a string$/],
      ['an absolute path', manifestDocument({ packs_path: '/srv/packs' }), /packs_path must be relative to the repository root/],
      ['a drive path', manifestDocument({ packs_path: 'C:/packs' }), /packs_path must be relative to the repository root/],
      ['a URL', manifestDocument({ packs_path: 'https://example.com/packs' }), /packs_path must name a folder in the repository, not a URL/],
      ['a remote address', manifestDocument({ packs_path: 'git@example.com:acme/packs' }), /packs_path must name a folder in the repository, not a URL/],
      ['a parent traversal', manifestDocument({ packs_path: 'packs/../../outside' }), /packs_path must not contain a parent-traversal/],
      ['no JSON block', '# Bundle Manifest\n\nNo settings here.\n', /has no fenced JSON block to read packs_path from$/],
      ['malformed JSON', '# Bundle Manifest\n\n```json\n{ "packs_path": \n```\n', /JSON is malformed, so packs_path cannot be read$/],
    ];
    for (const [label, document, expected] of cases) {
      fs.writeFileSync(manifestPath, /** @type {string} */ (document));
      const before = mutationSnapshot(root);
      const stages = trackStageDirectories();
      /** @type {any[]} */
      const results = [];
      let touched;
      try {
        touched = await accessesUnder([path.join(root, 'packs')], async () => {
          // An explicit override does not stand in for a setting that cannot be used.
          for (const given of [{}, { packsPath: 'packs' }]) {
            results.push(
              await cmdList({ root, ...given }),
              await cmdPreviewAdd({ root, name: 'other', ...given }),
              await cmdAdd({ root, name: 'other', force: false, ...given }),
              await cmdPreviewRefresh({ root, name: 'demo', ...given }),
              await cmdRefresh({ root, name: 'demo', ...given }),
              await cmdVerify({ root, ...given }),
              await resolveCatalogDir({ root, fetch: false, ...given }),
            );
          }
        });
      } finally {
        stages.restore();
      }
      for (const result of results) {
        assert.equal(result.ok ?? false, false, String(label));
        assert.match(result.error, /** @type {RegExp} */ (expected), String(label));
        if ('code' in result) assert.equal(result.code, 2, String(label));
        if ('mutation' in result) assert.equal(result.mutation, 'none', String(label));
      }
      assert.deepEqual(touched, [], `${label}: the catalog was not read`);
      assert.deepEqual(stages.directories, [], `${label}: nothing was staged`);
      assertMutationUnchanged(root, before);
      // The catalog-free commands do not read the setting.
      assert.equal(cmdStatus({ root }).ok, true, String(label));
      assert.equal(cmdPreviewRemove({ root, name: 'demo' }).ok, true, String(label));
    }
    for (const args of [['status', '--json'], ['remove', 'demo', '--dry-run', '--json']]) {
      assert.equal(runCompose(root, ...args).status, 0, args.join(' '));
    }
    const removed = cmdRemove({ root, name: 'demo' });
    assert.equal(removed.ok, true, removed.error);
    assertNoPackLeftovers(root, 'demo');

    // An invalid catalog path argument is a usage error, before the catalog or the profile is read.
    fs.writeFileSync(manifestPath, manifestDocument({ packs_path: 'packs' }));
    const before = mutationSnapshot(root);
    for (const packsPath of ['', '../packs', '/srv/packs', 'https://example.com/packs', 7]) {
      const given = { packsPath: /** @type {any} */ (packsPath) };
      /** @type {any[]} */
      let results = [];
      const touched = await accessesUnder([path.join(root, 'packs')], async () => {
        results = [
          await cmdList({ root, ...given }),
          await cmdPreviewAdd({ root, name: 'other', ...given }),
          await cmdAdd({ root, name: 'other', force: false, ...given }),
          await cmdRefresh({ root, name: 'other', ...given }),
          await cmdVerify({ root, ...given }),
        ];
      });
      for (const result of results) assert.deepEqual([result.ok, result.code, /^packsPath must /.test(result.error)], [false, 1, true], String(packsPath));
      assert.match((await resolveCatalogDir({ root, fetch: false, ...given })).error, /^packsPath must /);
      assert.deepEqual(touched, []);
    }
    for (const [args, error] of [
      [['list', '--packs-path', '../packs'], "--packs-path must not contain a parent-traversal ('..') component"],
      [['add', 'other', '--packs-path', '/srv/packs'], '--packs-path must be relative to the repository root, not an absolute or drive-qualified path'],
      [['verify', '--packs-path', 'https://example.com/packs'], '--packs-path must name a folder in the repository, not a URL or remote address'],
      [['refresh', 'other', '--packs-path', ''], '--packs-path must not be empty'],
      [['list', '--packs-path'], '--packs-path requires a path'],
      [['list', '--packs-path', '--no-fetch'], '--packs-path requires a path'],
      [['list', '--packs-path', 'packs', '--packs-path', 'packs'], '--packs-path may be specified only once'],
      [['add', 'other', '--packs-path=packs'], '--packs-path requires a separate path'],
      [['status', '--packs-path', 'packs'], '--packs-path is only supported by list, add, refresh, add-app, and verify'],
      [['remove', 'other', '--packs-path', 'packs'], '--packs-path is only supported by list, add, refresh, add-app, and verify'],
    ]) {
      const result = runCompose(root, ...args);
      assert.deepEqual([result.status, result.stdout, result.stderr], [1, '', `[FAIL] ${error}\n`], /** @type {string[]} */ (args).join(' '));
    }
    assertMutationUnchanged(root, before);
  } finally {
    cleanup(root);
  }
});

test('096 T003 a missing local catalog is refused with the folder searched, an empty one lists and verifies no packs, and neither is created', async () => {
  const empty = createRoot();
  const missing = createReleasedRoot();
  const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-elsewhere-'));
  try {
    const noUpstream = 'and no upstream source is configured (seed .dude/metadata/bundle-manifest.md or pass --source)';
    // Empty: an existing catalog folder with no packs is an empty list and an empty verify.
    const emptyList = { ok: true, code: 0, result: { packs: [], enabled_packs: [], origin: 'local' } };
    assert.deepEqual(await cmdList({ root: empty, fetch: false }), emptyList);
    assert.deepEqual(await cmdList({ root: empty }), emptyList);
    assert.deepEqual(await cmdVerify({ root: empty }), { ok: true, code: 0, result: { verified: [], profile: { status: 'absent' } } });
    for (const command of ['list', 'verify']) {
      const result = runCompose(empty, command);
      assert.deepEqual([result.status, result.stdout, result.stderr], [0, 'No packs available in the catalog.\n', ''], command);
    }
    assert.equal((await cmdAdd({ root: empty, name: 'alpha', force: false, fetch: false })).error,
      `pack not found in catalog: ${path.join(empty, 'packs', 'alpha').replace(/\\/g, '/')}`);
    assert.equal((await cmdAdd({ root: empty, name: 'alpha', force: false })).error,
      `pack "alpha" is not in the local catalog in ${empty} at packs ${noUpstream}`);

    // Missing: no catalog folder at all is refused, never answered as empty.
    const before = mutationSnapshot(missing);
    const absent = `no pack catalog found in ${missing} at packs`;
    assert.deepEqual(await cmdList({ root: missing, fetch: false }), { ok: false, code: 2, error: `${absent}; --no-fetch does not read the upstream source` });
    assert.deepEqual(await cmdList({ root: missing }), { ok: false, code: 2, error: `${absent} ${noUpstream}` });
    assert.deepEqual(await cmdVerify({ root: missing }), { ok: false, code: 2, error: `${absent}; verify reads only a local catalog` });
    assert.equal((await cmdAdd({ root: missing, name: 'alpha', force: false, fetch: false })).error, `${absent}; --no-fetch does not read the upstream source`);
    for (const [command, error] of [['list', `${absent} ${noUpstream}`], ['verify', `${absent}; verify reads only a local catalog`]]) {
      const result = runCompose(missing, command);
      assert.deepEqual([result.status, result.stdout, result.stderr], [2, '', `[FAIL] ${error}\n`], command);
    }
    assertMutationUnchanged(missing, before);
    assert.equal(exists(path.join(missing, 'packs')), false, 'a missing catalog is not created');

    // A missing explicit --library is named as given.
    const library = path.join(elsewhere, 'absent');
    assert.deepEqual(await cmdList({ root: empty, library, fetch: false }),
      { ok: false, code: 2, error: `no pack catalog found at ${library}; --no-fetch does not read the upstream source` });
    assert.deepEqual(await cmdVerify({ root: empty, library }), { ok: false, code: 2, error: `no pack catalog found at ${library}; verify reads only a local catalog` });
    const cli = runCompose(empty, 'verify', '--library', library);
    assert.deepEqual([cli.status, cli.stderr], [2, `[FAIL] no pack catalog found at ${library}; verify reads only a local catalog\n`]);
    assert.equal(exists(library), false);
  } finally {
    cleanup(empty);
    cleanup(missing);
    cleanup(elsewhere);
  }
});

test('096 T003 --library replaces only the local candidate: read in place, copied by verify into the selected folder, and ignored beside an explicit source', async () => {
  const root = createRoot();
  const external = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-external-'));
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-folder-'));
  try {
    writeManifest(root, { packs_path: NESTED });
    writeLabeledPack(path.join(root, ...NESTED.split('/')), 'alpha', 'configured');
    writeLabeledPack(path.join(root, 'library', 'packs'), 'alpha', 'former');
    const library = path.join(external, 'catalog');
    writeLabeledPack(library, 'alpha', 'library');
    writeLabeledPack(library, 'delta', 'library');
    writeLabeledPack(path.join(folder, ...NESTED.split('/')), 'alpha', 'folder');
    const location = { type: 'local', location: fs.realpathSync(library) };

    assert.deepEqual(listedPacks(await cmdList({ root, library })), [['alpha', 'alpha library'], ['delta', 'delta library']]);
    assert.deepEqual(cliJson(runCompose(root, 'list', '--library', library, '--json')).packs.map((/** @type {any} */ pack) => pack.description),
      ['alpha library', 'delta library']);
    assert.deepEqual((await cmdPreviewAdd({ root, library, name: 'alpha' })).result?.source, location);
    assert.equal((await cmdAdd({ root, library, name: 'alpha', force: false })).ok, true);
    assertInstalledVersion(root, 'alpha', 'library');
    assert.deepEqual(readProfile(root).installed.alpha.source, location);

    // verify copies the explicit library, not library/ or the configured folder, to the selected folder of each disposable root.
    const copied = await verifyCopies(() => cmdVerify({ root, library }));
    assert.deepEqual(copied.result.result.verified.map((/** @type {any} */ entry) => [entry.name, entry.error]), [['alpha', undefined], ['delta', undefined]]);
    assert.equal(copied.roots.length, 2);
    for (const files of copied.into) {
      assert.deepEqual(files.map((/** @type {any} */ file) => file.relative).sort(), catalogCopiesOf(NESTED, ['alpha', 'delta']));
      assert.ok(files.every((/** @type {any} */ file) => file.source.startsWith(`${fs.realpathSync(library)}${path.sep}`)), 'copied from the explicit library, at its real location');
    }

    // Beside an explicit source, --library is not consulted: the source's configured folder is read.
    assert.deepEqual(listedPacks(await cmdList({ root, library, source: folder })), [['alpha', 'alpha folder']]);
  } finally {
    cleanup(root);
    cleanup(external);
    cleanup(folder);
  }
});

/**
 * A bundle whose packs verify cleanly: the engine skill lint expects, and a
 * manifest selecting the nested catalog folder.
 * @param {string} root
 */
function writeVerifiableBundle(root) {
  fs.writeFileSync(packagedPath(root, 'SKILL.md'), '---\nname: dude-engine\ndescription: fixture engine\n---\n# Engine\n');
  writeManifest(root, { source_repo: 'https://example.invalid/dude', source_ref: 'main', packs_path: NESTED });
}

/**
 * One skill-only pack's files below `prefix`, which lint passes once installed.
 * @param {string} prefix a catalog folder, or '' for paths inside one
 * @param {string} name
 * @returns {Record<string, string>}
 */
function skillPackFiles(prefix, name) {
  const pack = prefix ? `${prefix}/${name}` : name;
  return {
    [`${pack}/pack.md`]: `---\nname: ${name}\ndescription: ${JSON.stringify(`${name} fixture pack`)}\n---\n# ${name}\n`,
    [`${pack}/skills/dude-pack-${name}-helper/SKILL.md`]: `---\nname: dude-pack-${name}-helper\ndescription: "fixture helper"\n---\n# Helper\n`,
  };
}

test('096 T003 verify reads a linked explicit --library from its real folder, as that folder verifies, while a linked configured folder stays refused', { skip: process.platform === 'win32' }, async () => {
  const root = createRoot();
  const external = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-external-'));
  try {
    writeVerifiableBundle(root);
    const library = path.join(external, 'catalog');
    writeTree(library, { ...skillPackFiles('', 'alpha'), ...skillPackFiles('', 'delta') });
    const link = path.join(external, 'linked-catalog');
    fs.symlinkSync(library, link, 'dir');
    // The same folder, linked where the setting selects the catalog.
    fs.mkdirSync(path.join(root, 'resources'));
    fs.symlinkSync(library, path.join(root, ...NESTED.split('/')), 'dir');
    const before = mutationSnapshot(root);

    // API: the link verifies exactly as its real folder does, copied from that folder.
    const real = await cmdVerify({ root, library });
    assert.equal(real.ok, true, JSON.stringify(real));
    assert.deepEqual(real.result.verified.map((/** @type {any} */ entry) => [entry.name, entry.failures, entry.error]), [['alpha', 0, undefined], ['delta', 0, undefined]]);
    const linked = await verifyCopies(() => cmdVerify({ root, library: link }));
    assert.deepEqual(linked.result, real);
    assert.equal(linked.roots.length, 2);
    const copiedFiles = Object.keys({ ...skillPackFiles(NESTED, 'alpha'), ...skillPackFiles(NESTED, 'delta') }).sort();
    for (const files of linked.into) {
      assert.deepEqual(files.map((/** @type {any} */ file) => file.relative).sort(), copiedFiles);
      assert.ok(files.every((/** @type {any} */ file) => file.source.startsWith(`${fs.realpathSync(library)}${path.sep}`)), 'copied from the real folder');
    }
    assertNoSurvivingStageDirectories(linked.roots);

    // CLI: the same answer and exit status as the real folder, in both output forms.
    for (const json of [['--json'], []]) {
      const viaLink = runCompose(root, 'verify', '--library', link, ...json);
      const viaReal = runCompose(root, 'verify', '--library', library, ...json);
      assert.deepEqual([viaLink.status, viaLink.stdout, viaLink.stderr], [viaReal.status, viaReal.stdout, viaReal.stderr], json.join(' '));
      assert.equal(viaLink.status, 0, viaLink.stderr);
    }

    // Only an explicit directory is followed: the configured folder through the same link is refused.
    assert.deepEqual(await cmdVerify({ root }), {
      ok: false,
      code: 2,
      error: `cannot read the pack catalog in ${root} at ${NESTED}: unsafe mutation target '${NESTED}' contains symbolic link '${NESTED}'`,
    });
    assertMutationUnchanged(root, before);
  } finally {
    cleanup(root);
    cleanup(external);
  }
});

test('096 T003 verify refuses a link inside the catalog or the copied bundle as an operation error and removes its throwaway roots', { skip: process.platform === 'win32' }, async () => {
  const root = createRoot();
  const external = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-external-'));
  // The CLI's temporary folder, so its throwaway roots can be counted.
  const cliTemporary = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-cli-tmp-'));
  try {
    writeVerifiableBundle(root);
    const outside = path.join(external, 'outside.agent.md');
    fs.writeFileSync(outside, 'outside\n');
    const library = path.join(external, 'catalog');
    const configured = path.join(root, ...NESTED.split('/'));
    const inner = path.join('bravo', 'agents', 'dude-pack-bravo-linked.agent.md');
    for (const catalog of [library, configured]) {
      writeLabeledPack(catalog, 'alpha', 'clean');
      writeLabeledPack(catalog, 'bravo', 'with a link');
      fs.symlinkSync(outside, path.join(catalog, inner));
    }
    const link = path.join(external, 'linked-catalog');
    fs.symlinkSync(library, link, 'dir');
    const refusal = (/** @type {string} */ entry) => `verify cannot copy the bundle and its catalog into a throwaway root: refusing to copy symbolic link: ${entry}`;
    const fromLibrary = refusal(path.join(fs.realpathSync(library), inner));
    const fromConfigured = refusal(path.join(configured, inner));
    /** @param {...string} args */
    const runCli = (...args) => spawnSync(
      process.execPath,
      [COMPOSE_SOURCE, '--root', root, 'verify', ...args],
      { encoding: 'utf8', env: { ...process.env, TMPDIR: cliTemporary } },
    );
    let before = mutationSnapshot(root);

    // API: the explicit library as given or through a link, and the configured folder, refuse the link inside.
    const stages = trackStageDirectories();
    try {
      assert.deepEqual(await cmdVerify({ root, library }), { ok: false, code: 2, error: fromLibrary });
      assert.deepEqual(await cmdVerify({ root, library: link }), { ok: false, code: 2, error: fromLibrary });
      assert.deepEqual(await cmdVerify({ root }), { ok: false, code: 2, error: fromConfigured });
    } finally {
      stages.restore();
    }
    // Every pack's copy would meet the link, so each verify stops at its first throwaway root.
    assert.equal(stages.directories.length, 3);
    assertNoSurvivingStageDirectories(stages.directories);

    // CLI: an operation error (exit 2) in both output forms, never an uncaught failure.
    const plain = runCli('--library', link);
    assert.deepEqual([plain.status, plain.stdout, plain.stderr], [2, '', `[FAIL] ${fromLibrary}\n`]);
    const json = runCli('--library', link, '--json');
    assert.deepEqual([json.status, json.stderr], [2, '']);
    assert.deepEqual(JSON.parse(json.stdout), { ok: false, error: fromLibrary });
    const configuredCli = runCli();
    assert.deepEqual([configuredCli.status, configuredCli.stdout, configuredCli.stderr], [2, '', `[FAIL] ${fromConfigured}\n`]);
    assert.deepEqual(fs.readdirSync(cliTemporary), [], 'the CLI removed its throwaway roots');
    assertMutationUnchanged(root, before);

    // A link in the bundle each throwaway root copies is refused the same way, before the catalog is copied.
    const bundleLink = path.join(root, '.github', 'skills', 'linked-skill');
    fs.symlinkSync(external, bundleLink, 'dir');
    before = mutationSnapshot(root);
    const fromBundle = refusal(bundleLink);
    const bundleStages = trackStageDirectories();
    try {
      assert.deepEqual(await cmdVerify({ root, library: link }), { ok: false, code: 2, error: fromBundle });
    } finally {
      bundleStages.restore();
    }
    assert.equal(bundleStages.directories.length, 1);
    assertNoSurvivingStageDirectories(bundleStages.directories);
    const bundleCli = runCli('--library', link);
    assert.deepEqual([bundleCli.status, bundleCli.stdout, bundleCli.stderr], [2, '', `[FAIL] ${fromBundle}\n`]);
    assert.deepEqual(fs.readdirSync(cliTemporary), [], 'the CLI removed its throwaway roots');
    assertMutationUnchanged(root, before);
  } finally {
    cleanup(root);
    cleanup(external);
    cleanup(cliTemporary);
  }
});

/**
 * A source's layout: its own manifest names another folder, which must never be
 * consulted, and each candidate folder holds a distinguishable alpha.
 */
const SOURCE_LAYOUT = Object.freeze({
  '.dude/metadata/bundle-manifest.md': manifestDocument({ source_repo: 'https://github.com/acme/elsewhere', packs_path: 'their/catalog' }),
  ...labeledPackFiles('their/catalog', 'alpha', 'their setting'),
  ...labeledPackFiles(NESTED, 'alpha', 'source nested'),
  ...labeledPackFiles('packs', 'alpha', 'source default'),
  ...labeledPackFiles('alt/catalog', 'alpha', 'source alt'),
  ...labeledPackFiles('library/packs', 'alpha', 'source former'),
});

test('096 T003 an explicit local folder or clone source is exclusive, read at --packs-path or the project setting, never at its own setting', async () => {
  // These programmatic calls name no custom intent, so an explicit source is a built-in
  // root, as a caller pinned to the upstream reads it; custom sources are the T014 cases.
  const root = createRoot();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-source-'));
  const remote = createRemoteCatalog();
  try {
    writeManifest(root, { packs_path: NESTED });
    writeLabeledPack(path.join(root, ...NESTED.split('/')), 'alpha', 'local');
    writeTree(folder, SOURCE_LAYOUT);
    writeTree(remote.repo, SOURCE_LAYOUT);
    const commit = commitRemote(remote.repo, 'publish every candidate folder');
    for (const [kind, source, display, identity] of [
      ['folder', folder, folder, { type: 'local', location: fs.realpathSync(folder) }],
      ['clone', remote.source, `${remote.source} @ main`, { type: 'remote', repository: remote.source, requested_ref: 'main', resolved_commit: commit }],
    ]) {
      const explicit = { root, source: /** @type {string} */ (source), ref: 'main' };
      // The project's setting applies beneath the source; neither the local catalog nor the source's own setting is read.
      assert.deepEqual(listedPacks(await cmdList(explicit)), [['alpha', 'alpha source nested']], String(kind));
      // An explicit catalog path selects another folder of the same source.
      assert.deepEqual(listedPacks(await cmdList({ ...explicit, packsPath: 'alt/catalog' })), [['alpha', 'alpha source alt']], String(kind));
      const preview = await cmdPreviewAdd({ ...explicit, name: 'alpha', packsPath: 'alt/catalog' });
      assert.deepEqual(preview.result?.source, identity, String(kind));
      assert.equal((await cmdAdd({ ...explicit, name: 'alpha', force: false, packsPath: 'alt/catalog' })).ok, true, String(kind));
      assertInstalledVersion(root, 'alpha', 'source alt');
      assert.deepEqual(readProfile(root).installed.alpha.source, identity, String(kind));
      assert.equal((await cmdRefresh({ ...explicit, name: 'alpha' })).ok, true, String(kind));
      assertInstalledVersion(root, 'alpha', 'source nested');

      // A folder the source lacks is refused with the source and the path, and nothing else is tried.
      const before = mutationSnapshot(root);
      const absent = `no pack catalog found in ${display} at nowhere`;
      assert.deepEqual(await cmdList({ ...explicit, packsPath: 'nowhere' }), { ok: false, code: 2, error: absent }, String(kind));
      assert.deepEqual(await cmdPreviewRefresh({ ...explicit, name: 'alpha', packsPath: 'nowhere' }), { ok: false, code: 2, mutation: 'none', error: absent });
      assert.deepEqual(await cmdRefresh({ ...explicit, name: 'alpha', packsPath: 'nowhere' }), { ok: false, code: 2, mutation: 'none', error: absent });
      assertMutationUnchanged(root, before);
      assert.equal(cmdRemove({ root, name: 'alpha' }).ok, true);
    }

    // With no packs_path in the project, packs is read beneath an explicit source, still not the source's own setting.
    writeManifest(root, {});
    for (const source of [folder, remote.source]) {
      assert.deepEqual(listedPacks(await cmdList({ root, source, ref: 'main' })), [['alpha', 'alpha source default']], source);
    }
    // The command line reads a custom --source, and an explicit --packs-path names a folder below it.
    assert.deepEqual(cliJson(runCompose(root, 'list', '--source', folder, '--packs-path', 'their/catalog', '--json')).packs
      .map((/** @type {any} */ pack) => pack.description), ['alpha their setting'], 'only an explicit path selects the folder the source names for itself');
  } finally {
    cleanup(root);
    cleanup(folder);
    cleanup(remote.parent);
  }
});

test('096 T003 an explicit GitHub source walks one tree per segment to the selected folder, reads only it, and never its own settings', async () => {
  // A built-in explicit source, as in the test above; T014 covers GitHub folder URLs.
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-github-layout-'));
  const repo = path.join(parent, 'catalog');
  fs.mkdirSync(repo);
  fixtureGit(repo, 'init', '-q', '-b', 'main');
  const commit = publishCatalog(repo, SOURCE_LAYOUT, 'every candidate folder');
  const root = createRoot();
  writeManifest(root, { packs_path: NESTED });
  writeLabeledPack(path.join(root, ...NESTED.split('/')), 'alpha', 'local');
  const server = githubStandIn(repo);
  const tree = (/** @type {string} */ spec) => fixtureGit(repo, 'rev-parse', `${commit}${spec}`);
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      const github = { root, source: GITHUB_SOURCE, ref: 'main' };
      const listed = await cmdList(github);
      assert.deepEqual(listedPacks(listed), [['alpha', 'alpha source nested']]);
      assert.equal(listed.result.origin, `${GITHUB_SOURCE} @ main`);
      assert.deepEqual(server.of(`${GITHUB_API}/git/trees/`), [
        `${GITHUB_API}/git/trees/${tree('^{tree}')}`,
        `${GITHUB_API}/git/trees/${tree(':resources')}`,
        `${GITHUB_API}/git/trees/${tree(`:${NESTED}`)}?recursive=1`,
      ], 'one tree per path segment, then one listing of the selected folder');
      assert.deepEqual(server.of(GITHUB_RAW), [`${GITHUB_RAW}/${commit}/${NESTED}/alpha/pack.md`]);

      // The catalog root and the selected folder Compose returns for a containment check.
      const resolved = await resolveCatalogDir({ ...github, fetch: true, packsPath: 'alt/catalog' });
      assert.ok('dir' in resolved, resolved.error);
      assert.equal(resolved.packsPath, 'alt/catalog');
      assert.equal(resolved.dir, path.join(resolved.sourceRoot, 'alt', 'catalog'));
      assert.deepEqual(fs.readdirSync(resolved.dir), ['alpha']);
      await resolved.dispose?.();

      const mark = server.requests.length;
      assert.equal((await cmdAdd({ ...github, name: 'alpha', force: false, packsPath: 'alt/catalog' })).ok, true);
      assertInstalledVersion(root, 'alpha', 'source alt');
      const raw = server.requests.slice(mark).filter((url) => url.startsWith(GITHUB_RAW));
      assert.deepEqual(raw.sort(), Object.keys(labeledPackFiles('alt/catalog', 'alpha', '')).map((file) => `${GITHUB_RAW}/${commit}/${file}`).sort());

      const before = mutationSnapshot(root);
      const absent = `no pack catalog found in ${GITHUB_SOURCE} @ main at nowhere`;
      assert.deepEqual(await cmdList({ ...github, packsPath: 'nowhere' }), { ok: false, code: 2, error: absent });
      assert.deepEqual(await cmdPreviewRefresh({ ...github, name: 'alpha', packsPath: 'nowhere' }), { ok: false, code: 2, mutation: 'none', error: absent });
      assertMutationUnchanged(root, before);

      // No request reached the source's own manifest or the folder it names for itself.
      const theirs = [tree(':their'), tree(':their/catalog'), tree(':.dude')];
      assert.deepEqual(server.requests.filter((url) => url.includes('/.dude/') || url.includes('/their/') || theirs.some((sha) => url.includes(sha))), []);
      assert.deepEqual(fs.readdirSync(temporary), [], 'every acquired copy was removed');
      assert.deepEqual(calls, [], 'GitHub is never cloned');
    });
  } finally {
    cleanup(root);
    cleanup(parent);
  }
});

test('096 T003 the configured upstream is read at the selected folder; a missing one is reported with the source and folder, and an explicit path corrects it without changing the setting', async () => {
  const remote = createRemoteCatalog();
  const root = createReleasedRoot();
  try {
    writeTree(remote.repo, { ...labeledPackFiles('packs', 'alpha', 'upstream default'), ...labeledPackFiles('library/packs', 'alpha', 'upstream former') });
    commitRemote(remote.repo, 'publish packs only');
    writeManifest(root, { source_repo: remote.source, source_ref: 'main', packs_path: NESTED });
    const manifest = manifestBytes(root);
    const before = mutationSnapshot(root);

    // The upstream lacks the configured folder: refused with the source and folder, never another folder.
    const absent = `no pack catalog found in ${remote.source} @ main at ${NESTED}`;
    assert.deepEqual(await cmdList({ root }), { ok: false, code: 2, error: absent });
    assert.deepEqual(await cmdAdd({ root, name: 'alpha', force: false }), { ok: false, code: 2, mutation: 'none', error: absent });
    assertMutationUnchanged(root, before);

    // An explicit path selects the upstream's actual folder for that invocation alone.
    const listed = await cmdList({ root, packsPath: 'packs' });
    assert.deepEqual(listedPacks(listed), [['alpha', 'alpha upstream default']]);
    assert.equal(listed.result.origin, `${remote.source} @ main`);
    assert.equal((await cmdAdd({ root, name: 'alpha', force: false, packsPath: 'packs' })).ok, true);
    assertInstalledVersion(root, 'alpha', 'upstream default');
    assert.equal(cliJson(runCompose(root, 'refresh', 'alpha', '--dry-run', '--packs-path', 'packs', '--json')).previewed, 'alpha');
    assert.deepEqual(manifestBytes(root), manifest, 'no override is saved');

    // Once the upstream publishes the configured folder, the setting alone reads it.
    writeTree(remote.repo, labeledPackFiles(NESTED, 'alpha', 'upstream nested'));
    commitRemote(remote.repo, 'publish the configured folder');
    assert.deepEqual(listedPacks(await cmdList({ root })), [['alpha', 'alpha upstream nested']]);
    assert.equal((await cmdRefresh({ root, name: 'alpha' })).ok, true);
    assertInstalledVersion(root, 'alpha', 'upstream nested');

    // --no-fetch never reads the upstream: the missing local catalog is the answer.
    await withAcquisition(null, async ({ calls }) => {
      assert.deepEqual(await cmdList({ root, fetch: false }),
        { ok: false, code: 2, error: `no pack catalog found in ${root} at ${NESTED}; --no-fetch does not read the upstream source` });
      assert.deepEqual(calls, [], 'no Git ran');
    });
  } finally {
    cleanup(root);
    cleanup(remote.parent);
  }
});

test('096 T003 a link or a file on the way to the selected catalog is refused, never followed or replaced by the upstream', { skip: process.platform === 'win32' }, async () => {
  const root = createReleasedRoot();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-outside-'));
  try {
    writeLabeledPack(path.join(outside, 'catalog'), 'alpha', 'outside');
    // An unusable upstream: a fallback to it would fail to fetch, which these refusals must not be.
    writeManifest(root, { source_repo: 'file:///definitely-missing-upstream', source_ref: 'main', packs_path: NESTED });
    fs.mkdirSync(path.join(root, 'resources'));
    fs.symlinkSync(path.join(outside, 'catalog'), path.join(root, 'resources', 'capabilities'), 'dir');
    const before = mutationSnapshot(root);
    const refusals = async () => [
      await cmdList({ root }),
      await cmdPreviewAdd({ root, name: 'alpha' }),
      await cmdAdd({ root, name: 'alpha', force: false }),
      await cmdVerify({ root }),
    ];
    for (const result of await refusals()) {
      assert.equal(result.ok, false);
      assert.equal(result.error, `cannot read the pack catalog in ${root} at ${NESTED}: `
        + `unsafe mutation target '${NESTED}' contains symbolic link '${NESTED}'`);
    }
    fs.rmSync(path.join(root, 'resources'), { recursive: true });
    fs.writeFileSync(path.join(root, 'resources'), 'not a folder\n');
    for (const result of await refusals()) {
      assert.equal(result.ok, false);
      assert.equal(result.error, `cannot read the pack catalog in ${root} at ${NESTED}: `
        + `unsafe mutation target '${NESTED}' has non-directory parent 'resources'`);
    }
    assertMutationUnchanged(root, before);
    assert.deepEqual(fs.readdirSync(path.join(outside, 'catalog')), ['alpha'], 'the linked folder is untouched');
  } finally {
    cleanup(root);
    cleanup(outside);
  }
});

test('096 T003 a nested catalog keeps preview parity and the caught-failure restoration of add and refresh', async () => {
  const root = createRoot();
  const originalWriteFileSync = fs.writeFileSync;
  /** @param {any} file @param {...any} rest */
  const failProfileWrite = (file, ...rest) => {
    if (typeof file === 'string' && path.basename(file).startsWith('profile.md.tmp-')) throw new Error('injected profile write failure');
    return originalWriteFileSync(file, ...rest);
  };
  try {
    writeManifest(root, { packs_path: NESTED });
    const selected = path.join(root, ...NESTED.split('/'));
    writeLabeledPack(selected, 'alpha', 'nested');

    const before = mutationSnapshot(root);
    fs.writeFileSync = /** @type {any} */ (failProfileWrite);
    const failedAdd = await cmdAdd({ root, name: 'alpha', force: false });
    fs.writeFileSync = originalWriteFileSync;
    assert.equal(failedAdd.mutation, 'restored', failedAdd.error);
    assertMutationUnchanged(root, before);
    assertNoPackLeftovers(root, 'alpha');

    const preview = await cmdPreviewAdd({ root, name: 'alpha' });
    assert.equal((await cmdAdd({ root, name: 'alpha', force: false })).ok, true);
    assert.deepEqual(readProfile(root).installed.alpha, { files: preview.result.files, source: preview.result.source });

    writeLabeledPack(selected, 'alpha', 'nested v2');
    const installed = mutationSnapshot(root);
    fs.writeFileSync = /** @type {any} */ (failProfileWrite);
    const failedRefresh = await cmdRefresh({ root, name: 'alpha' });
    fs.writeFileSync = originalWriteFileSync;
    assert.equal(failedRefresh.mutation, 'restored', failedRefresh.error);
    assertMutationUnchanged(root, installed);

    const refreshPreview = await cmdPreviewRefresh({ root, name: 'alpha' });
    const refreshed = await cmdRefresh({ root, name: 'alpha' });
    assert.equal(refreshed.ok, true, refreshed.error);
    for (const key of ['replaced', 'added', 'removed', 'files']) assert.deepEqual(refreshed.result[key], refreshPreview.result[key], key);
    assertInstalledVersion(root, 'alpha', 'nested v2');
  } finally {
    fs.writeFileSync = originalWriteFileSync;
    cleanup(root);
  }
});

/* -------------------------------------------------- 096 T014 custom sources */

/**
 * The files of a location that is one pack: its pack.md at the location's own
 * root names the pack, whatever the folder is called; `declared: false` leaves
 * the name out.
 * @param {string} name
 * @param {string} label
 * @param {{ declared?: boolean }} [options]
 * @returns {Record<string, string>}
 */
function singlePackFiles(name, label, { declared = true } = {}) {
  return {
    'pack.md': `---\n${declared ? `name: ${name}\n` : ''}description: ${JSON.stringify(`${name} ${label}`)}\n---\n# ${name}\n`,
    [`agents/dude-pack-${name}-worker.agent.md`]: agentSource({ name: `${name} ${label}` }),
  };
}

/** @param {string} prefix @param {Record<string, string>} files @returns {Record<string, string>} */
function under(prefix, files) {
  return Object.fromEntries(Object.entries(files).map(([relative, bytes]) => [`${prefix}/${relative}`, bytes]));
}

/**
 * A repository with a folder of packs at `catalogs/team`, one pack at `solo`, and
 * an `alt` folder, beside decoys only an appended folder or the repository's own
 * setting would reach: `packs` at its root and below the team folder, and `their`.
 */
const CUSTOM_LAYOUT = Object.freeze({
  '.dude/metadata/bundle-manifest.md': manifestDocument({ source_repo: 'https://github.com/acme/elsewhere', packs_path: 'their' }),
  ...labeledPackFiles('catalogs/team', 'alpha', 'team'),
  ...labeledPackFiles('catalogs/team', 'beta', 'team'),
  ...labeledPackFiles('catalogs/team/packs', 'alpha', 'appended default'),
  ...labeledPackFiles(`catalogs/team/${NESTED}`, 'alpha', 'appended setting'),
  ...under('solo', singlePackFiles('alpha', 'solo')),
  ...labeledPackFiles('alt', 'alpha', 'alt'),
  ...labeledPackFiles('packs', 'alpha', 'default decoy'),
  ...labeledPackFiles('their', 'alpha', 'their setting'),
});

test('096 T014 a custom local --source is read as given, a folder of packs or one pack, with no catalog folder appended and no fallback', async () => {
  const root = createRoot();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-custom-'));
  try {
    // The project names its own catalog, which holds a same-named alpha.
    writeManifest(root, { packs_path: NESTED });
    writeLabeledPack(path.join(root, ...NESTED.split('/')), 'alpha', 'project');
    const team = path.join(parent, 'team');
    writeTree(team, {
      ...labeledPackFiles('', 'alpha', 'team'),
      ...labeledPackFiles('', 'beta', 'team'),
      ...labeledPackFiles('packs', 'zulu', 'appended default'),
      ...labeledPackFiles(NESTED, 'alpha', 'appended setting'),
    });
    const solo = path.join(parent, 'solo-checkout');
    writeTree(solo, singlePackFiles('alpha', 'solo'));
    writeTree(parent, labeledPackFiles('', 'beta', 'sibling of the single pack'));
    const empty = path.join(parent, 'empty');
    fs.mkdirSync(empty);
    const missing = path.join(parent, 'missing');
    /** @param {ReturnType<typeof runCompose>} result */
    const named = (result) => cliJson(result).packs.map((/** @type {any} */ pack) => [pack.name, pack.description]);

    // A folder of packs lists its direct packs, never a catalog folder below it.
    assert.deepEqual(named(runCompose(root, 'list', '--source', team, '--json')), [['alpha', 'alpha team'], ['beta', 'beta team']]);
    assert.deepEqual(named(runCompose(root, 'list', '--source', team, '--no-fetch', '--json')), [['alpha', 'alpha team'], ['beta', 'beta team']],
      'a local folder needs no fetch');
    // An explicit --packs-path names a folder below the source, recorded as the folder read.
    const below = cliJson(runCompose(root, 'add', 'beta', '--source', parent, '--packs-path', 'team', '--dry-run', '--json'));
    assert.deepEqual(below.source, { type: 'local', location: fs.realpathSync(team), custom: true });

    // add installs the folder's pack, not the project's same-named one, and records the full custom location.
    assert.equal(runCompose(root, 'add', 'alpha', '--source', team).status, 0);
    assertInstalledVersion(root, 'alpha', 'team');
    assert.deepEqual(readProfile(root).installed.alpha.source, { type: 'local', location: fs.realpathSync(team), custom: true });
    const installed = mutationSnapshot(root);
    // A pack only an appended folder would hold, a missing folder, and an empty one are refusals, and nothing else is tried.
    for (const [args, error] of [
      [['add', 'zulu', '--source', team], `pack "zulu" not found in source ${team}`],
      [['add', 'zulu', '--source', missing], `source ${missing} is not an existing folder`],
      [['add', 'zulu', '--source', missing, '--no-fetch'], `source ${missing} is not an existing folder`],
      [['add', 'zulu', '--source', empty], `pack "zulu" not found in source ${empty}`],
      [['list', '--source', missing], `source ${missing} is not an existing folder`],
    ]) {
      const refused = runCompose(root, ...args);
      assert.equal(refused.status, 2, args.join(' '));
      assert.equal(refused.stderr, `[FAIL] ${error}\n`, args.join(' '));
    }
    assert.deepEqual(cliJson(runCompose(root, 'list', '--source', empty, '--json')).packs, [], 'an existing empty folder lists no packs');
    assertMutationUnchanged(root, installed);
    assert.equal(cmdRemove({ root, name: 'alpha' }).ok, true);

    // A folder holding pack.md is one pack, named by that manifest, whatever the folder is called.
    assert.deepEqual(named(runCompose(root, 'list', '--source', solo, '--json')), [['alpha', 'alpha solo']]);
    const preview = cliJson(runCompose(root, 'add', 'alpha', '--source', solo, '--dry-run', '--json'));
    assert.deepEqual(preview.source, { type: 'local', location: fs.realpathSync(solo), custom: true });
    assert.equal(runCompose(root, 'add', 'alpha', '--source', solo).status, 0);
    assertInstalledVersion(root, 'alpha', 'solo');
    assert.deepEqual(readProfile(root).installed.alpha.source, preview.source);
    // Another name is refused: neither a sibling nor the parent is read for it.
    const single = mutationSnapshot(root);
    const other = runCompose(root, 'add', 'beta', '--source', solo);
    assert.equal(other.status, 2);
    assert.equal(other.stderr, `[FAIL] pack "beta" not found in source ${solo}, which holds only pack "alpha"\n`);
    assertMutationUnchanged(root, single);
  } finally {
    cleanup(root);
    cleanup(parent);
  }
});

test('096 T014 a single-pack location must name itself in pack.md before it is listed or added', async () => {
  const root = createRoot();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-custom-'));
  try {
    const unnamed = path.join(parent, 'alpha');
    writeTree(unnamed, singlePackFiles('alpha', 'unnamed', { declared: false }));
    const before = mutationSnapshot(root);
    assert.deepEqual(await cmdList({ root, source: unnamed, custom: true }),
      { ok: false, code: 2, error: `the pack in source ${unnamed} must declare its name in pack.md` });
    assert.deepEqual(await cmdAdd({ root, name: 'alpha', force: false, source: unnamed, custom: true }),
      { ok: false, code: 2, mutation: 'none', error: `the pack in source ${unnamed} must declare its name in pack.md` });
    assertMutationUnchanged(root, before);
  } finally {
    cleanup(root);
    cleanup(parent);
  }
});

test('096 T014 a GitHub folder URL is read at its folder and ref, an explicit ref or path wins, and the add records the full custom location', async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-github-custom-'));
  const repo = path.join(parent, 'catalog');
  fs.mkdirSync(repo);
  fixtureGit(repo, 'init', '-q', '-b', 'main');
  const commit = publishCatalog(repo, CUSTOM_LAYOUT, 'custom layout');
  fixtureGit(repo, 'checkout', '-q', '-b', 'next');
  const next = publishCatalog(repo, { ...CUSTOM_LAYOUT, ...labeledPackFiles('catalogs/team', 'alpha', 'team next') }, 'next revision');
  fixtureGit(repo, 'checkout', '-q', 'main');
  const root = createRoot();
  writeManifest(root, { packs_path: NESTED });
  writeLabeledPack(path.join(root, ...NESTED.split('/')), 'alpha', 'project');
  const server = githubStandIn(repo);
  const tree = (/** @type {string} */ spec) => fixtureGit(repo, 'rev-parse', `${commit}${spec}`);
  const teamUrl = `${GITHUB_SOURCE}/tree/main/catalogs/team`;
  const soloUrl = `${GITHUB_SOURCE}/tree/main/solo`;
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      // list walks one tree per segment of the URL's folder and downloads only its direct manifests.
      const listed = await cmdList({ root, source: teamUrl, custom: true });
      assert.deepEqual(listedPacks(listed), [['alpha', 'alpha team'], ['beta', 'beta team']]);
      assert.equal(listed.result.origin, `${GITHUB_SOURCE} @ main at catalogs/team`);
      assert.deepEqual(server.of(`${GITHUB_API}/git/trees/`), [
        `${GITHUB_API}/git/trees/${tree('^{tree}')}`,
        `${GITHUB_API}/git/trees/${tree(':catalogs')}`,
        `${GITHUB_API}/git/trees/${tree(':catalogs/team')}?recursive=1`,
      ]);
      assert.deepEqual(server.of(GITHUB_RAW).sort(), ['alpha', 'beta'].map((name) => `${GITHUB_RAW}/${commit}/catalogs/team/${name}/pack.md`));

      // add reads only that pack there, and records the repository, its folder, and the URL's ref.
      server.requests.length = 0;
      const added = await cmdAdd({ root, name: 'alpha', force: false, source: teamUrl, custom: true });
      assert.equal(added.ok, true, added.error);
      assert.equal(added.result.origin, `${GITHUB_SOURCE} @ main at catalogs/team`);
      assertInstalledVersion(root, 'alpha', 'team');
      const teamSource = { type: 'remote', repository: GITHUB_SOURCE, requested_ref: 'main', resolved_commit: commit, custom: true, folder: 'catalogs/team' };
      assert.deepEqual(readProfile(root).installed.alpha.source, teamSource);
      assert.ok(server.of(GITHUB_RAW).every((url) => url.startsWith(`${GITHUB_RAW}/${commit}/catalogs/team/alpha/`)));

      // An explicit ref wins over the URL's ref, and an explicit path replaces the URL's folder.
      const atNext = await cmdList({ root, source: teamUrl, ref: 'next', custom: true });
      assert.deepEqual(listedPacks(atNext), [['alpha', 'alpha team next'], ['beta', 'beta team']]);
      assert.equal(atNext.result.origin, `${GITHUB_SOURCE} @ next at catalogs/team`);
      assert.deepEqual(listedPacks(await cmdList({ root, source: teamUrl, packsPath: 'alt', custom: true })), [['alpha', 'alpha alt']]);
      const explicit = await cmdPreviewAdd({ root, name: 'beta', source: GITHUB_SOURCE, ref: 'next', packsPath: 'catalogs/team', custom: true });
      assert.deepEqual(explicit.result?.source, { ...teamSource, requested_ref: 'next', resolved_commit: next });

      // A folder URL naming one pack lists and adds that pack alone, under its declared name.
      server.requests.length = 0;
      assert.deepEqual(listedPacks(await cmdList({ root, source: soloUrl, custom: true })), [['alpha', 'alpha solo']]);
      assert.deepEqual(server.of(GITHUB_RAW), [`${GITHUB_RAW}/${commit}/solo/pack.md`]);
      const before = mutationSnapshot(root);
      assert.deepEqual(await cmdAdd({ root, name: 'beta', force: false, source: soloUrl, custom: true }), {
        ok: false, code: 2, mutation: 'none',
        error: `pack "beta" not found in source ${GITHUB_SOURCE} @ main at solo, which holds only pack "alpha"`,
      });
      assertMutationUnchanged(root, before);
      assert.equal(cmdRemove({ root, name: 'alpha' }).ok, true);
      assert.equal((await cmdAdd({ root, name: 'alpha', force: false, source: soloUrl, custom: true })).ok, true);
      assertInstalledVersion(root, 'alpha', 'solo');
      assert.deepEqual(readProfile(root).installed.alpha.source, { ...teamSource, folder: 'solo' });

      // Nothing appended a catalog folder or read the repository's own setting or manifest.
      const appended = [tree(':catalogs/team/packs'), tree(`:catalogs/team/${NESTED}`), tree(':their'), tree(':.dude'), tree(':packs')];
      const everyUrl = server.calls.map(({ url }) => url);
      assert.ok(everyUrl.length > 0);
      assert.deepEqual(everyUrl.filter((url) => appended.some((sha) => url.includes(sha))
        || /\/(?:their|\.dude|packs)\//.test(url.replace(`${GITHUB_API}/`, ''))), []);
      assert.deepEqual(fs.readdirSync(temporary), [], 'every acquired copy was removed');
      assert.deepEqual(calls, [], 'GitHub is never cloned');
    });
  } finally {
    cleanup(root);
    cleanup(parent);
  }
});

test('096 T014 a clone --source is read as given at its root or an explicit folder, one pack or direct packs, at --ref', async () => {
  const remote = createRemoteCatalog();
  const root = createRoot();
  try {
    writeManifest(root, { packs_path: NESTED });
    writeTree(remote.repo, {
      ...labeledPackFiles('', 'alpha', 'clone root'),
      ...labeledPackFiles('', 'beta', 'clone root'),
      ...labeledPackFiles('packs', 'alpha', 'appended default'),
      ...under('bundles/solo', singlePackFiles('gamma', 'clone solo')),
    });
    const commit = commitRemote(remote.repo, 'packs at the repository root');
    runGit(remote.repo, 'checkout', '-qb', 'next');
    writeTree(remote.repo, labeledPackFiles('', 'beta', 'clone next'));
    const next = commitRemote(remote.repo, 'next revision');
    runGit(remote.repo, 'checkout', '-q', 'main');
    const custom = { type: 'remote', repository: remote.source, custom: true };

    // The repository root holds the packs; its own packs folder is never appended.
    assert.deepEqual(cliJson(runCompose(root, 'list', '--source', remote.source, '--json')).packs
      .map((/** @type {any} */ pack) => [pack.name, pack.description]), [['alpha', 'alpha clone root'], ['beta', 'beta clone root']]);
    assert.equal(runCompose(root, 'add', 'alpha', '--source', remote.source).status, 0);
    assertInstalledVersion(root, 'alpha', 'clone root');
    assert.deepEqual(readProfile(root).installed.alpha.source, { ...custom, requested_ref: 'main', resolved_commit: commit });
    // --ref selects the revision of the same location.
    assert.equal(runCompose(root, 'add', 'beta', '--source', remote.source, '--ref', 'next').status, 0);
    assertInstalledVersion(root, 'beta', 'clone next');
    assert.deepEqual(readProfile(root).installed.beta.source, { ...custom, requested_ref: 'next', resolved_commit: next });
    // An explicit --packs-path names a folder in the clone, here one pack.
    assert.deepEqual(cliJson(runCompose(root, 'list', '--source', remote.source, '--packs-path', 'bundles/solo', '--json')).packs
      .map((/** @type {any} */ pack) => pack.name), ['gamma']);
    assert.equal(runCompose(root, 'add', 'gamma', '--source', remote.source, '--packs-path', 'bundles/solo').status, 0);
    assert.deepEqual(readProfile(root).installed.gamma.source,
      { ...custom, requested_ref: 'main', resolved_commit: commit, folder: 'bundles/solo' });
    // A folder the clone lacks is refused with the source and folder, and nothing else is tried.
    const before = mutationSnapshot(root);
    const absent = runCompose(root, 'add', 'delta', '--source', remote.source, '--packs-path', 'nowhere');
    assert.equal(absent.status, 2);
    assert.equal(absent.stderr, `[FAIL] no pack catalog found in ${remote.source} @ main at nowhere\n`);
    assertMutationUnchanged(root, before);
  } finally {
    cleanup(root);
    cleanup(remote.parent);
  }
});

test('096 T014 programmatic calls keep built-in intent unless told custom, and a pinned custom apply keeps its folder and tracked ref', async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-github-intent-'));
  const repo = path.join(parent, 'catalog');
  fs.mkdirSync(repo);
  fixtureGit(repo, 'init', '-q', '-b', 'main');
  const first = publishCatalog(repo, CUSTOM_LAYOUT, 'first');
  const root = createReleasedRoot();
  const server = githubStandIn(repo);
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      // Without custom intent, an explicit source is a built-in root, pinned and recorded unmarked.
      assert.equal((await cmdAdd({ root, name: 'alpha', force: false, source: GITHUB_SOURCE, ref: first })).ok, true);
      assertInstalledVersion(root, 'alpha', 'default decoy');
      assert.deepEqual(readProfile(root).installed.alpha.source,
        { type: 'remote', repository: GITHUB_SOURCE, requested_ref: first, resolved_commit: first });
      assert.equal(cmdRemove({ root, name: 'alpha' }).ok, true);
      assert.equal((await cmdAdd({ root, name: 'alpha', force: false, source: GITHUB_SOURCE, ref: first, trackedRef: 'main' })).ok, true);
      assert.deepEqual(readProfile(root).installed.alpha.source,
        { type: 'remote', repository: GITHUB_SOURCE, requested_ref: 'main', resolved_commit: first }, 'a tracked ref marks nothing custom');
      assert.equal(cmdRemove({ root, name: 'alpha' }).ok, true);

      // A custom preview, then an apply pinned to its commit after the repository moved on.
      const preview = await cmdPreviewAdd({ root, name: 'alpha', source: GITHUB_SOURCE, packsPath: 'catalogs/team', custom: true });
      const reviewed = preview.result?.source;
      assert.deepEqual(reviewed, { type: 'remote', repository: GITHUB_SOURCE, requested_ref: 'main', resolved_commit: first, custom: true, folder: 'catalogs/team' });
      const second = publishCatalog(repo, { ...CUSTOM_LAYOUT, ...labeledPackFiles('catalogs/team', 'alpha', 'team v2') }, 'second');
      const pinned = { source: reviewed.repository, packsPath: reviewed.folder, trackedRef: reviewed.requested_ref, custom: true };
      assert.equal((await cmdAdd({ root, name: 'alpha', force: false, ...pinned, ref: reviewed.resolved_commit })).ok, true);
      assertInstalledVersion(root, 'alpha', 'team');
      assert.deepEqual(readProfile(root).installed.alpha.source, reviewed, 'the tracked ref, not the pinned commit, is recorded');
      // A pinned custom refresh keeps the record custom, at its folder and tracked ref.
      const refreshed = await cmdRefresh({ root, name: 'alpha', ...pinned, ref: second });
      assert.equal(refreshed.ok, true, refreshed.error);
      assertInstalledVersion(root, 'alpha', 'team v2');
      assert.deepEqual(readProfile(root).installed.alpha.source, { ...reviewed, resolved_commit: second });

      // Custom intent without a source, or an unusable tracked ref, is refused before anything is read.
      const before = mutationSnapshot(root);
      server.requests.length = 0;
      assert.deepEqual(await cmdAdd({ root, name: 'beta', force: false, custom: true }),
        { ok: false, code: 2, mutation: 'none', error: 'a custom source needs an explicit location' });
      assert.deepEqual(await cmdAdd({ root, name: 'beta', force: false, source: GITHUB_SOURCE, custom: true, trackedRef: 'a..b' }),
        { ok: false, code: 2, mutation: 'none', error: 'A GitHub pack source ref must be a valid branch, tag or full commit name.' });
      assert.deepEqual(server.requests, []);
      assertMutationUnchanged(root, before);
      assert.deepEqual(fs.readdirSync(temporary), []);
      assert.deepEqual(calls, []);
    });
  } finally {
    cleanup(root);
    cleanup(parent);
  }
});

test('096 T014 resolveCatalogDir answers the resolved location and source, and listResolvedCatalog lists it without another read', async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-github-resolved-'));
  const repo = path.join(parent, 'catalog');
  fs.mkdirSync(repo);
  fixtureGit(repo, 'init', '-q', '-b', 'main');
  const commit = publishCatalog(repo, CUSTOM_LAYOUT, 'custom layout');
  const solo = path.join(parent, 'solo');
  writeTree(solo, singlePackFiles('alpha', 'local solo'));
  const root = createRoot();
  writeLabeledPack(path.join(root, 'packs'), 'beta', 'built-in');
  const server = githubStandIn(repo);
  try {
    assert.equal((await cmdAdd({ root, name: 'beta', force: false })).ok, true);
    await withAcquisition(server, async ({ temporary }) => {
      // A folder of packs: the folder beneath its acquisition root, its layout, and the custom source.
      const team = await resolveCatalogDir({ root, fetch: true, source: `${GITHUB_SOURCE}/tree/main/catalogs/team`, custom: true });
      assert.ok('dir' in team, team.error);
      assert.equal(team.dir, path.join(team.sourceRoot, 'catalogs', 'team'));
      assert.equal(team.layout, 'catalog');
      assert.deepEqual(team.sourceIdentity,
        { type: 'remote', repository: GITHUB_SOURCE, requested_ref: 'main', resolved_commit: commit, custom: true, folder: 'catalogs/team' });
      const mark = server.requests.length;
      assert.deepEqual(listResolvedCatalog({ root, catalog: team }), {
        ok: true,
        code: 0,
        result: {
          packs: [
            { name: 'alpha', installed: false, description: 'alpha team', use_cases: [] },
            { name: 'beta', installed: true, description: 'beta team', use_cases: [] },
          ],
          enabled_packs: ['beta'],
          origin: `${GITHUB_SOURCE} @ main at catalogs/team`,
        },
      });
      assert.equal(server.requests.length, mark, 'listing a resolved catalog reads nothing again');
      await team.dispose?.();

      // One pack: its own folder.
      const single = await resolveCatalogDir({ root, fetch: true, source: `${GITHUB_SOURCE}/tree/main/solo`, custom: true });
      assert.ok('dir' in single, single.error);
      assert.equal(single.dir, path.join(single.sourceRoot, 'solo'));
      assert.equal(single.layout, 'pack');
      assert.deepEqual(listResolvedCatalog({ root, catalog: single }).result?.packs,
        [{ name: 'alpha', installed: false, description: 'alpha solo', use_cases: [] }]);
      await single.dispose?.();
      assert.deepEqual(fs.readdirSync(temporary), []);
    });

    // A local folder is read in place: nothing to release.
    const local = await resolveCatalogDir({ root, fetch: false, source: solo, custom: true });
    assert.ok('dir' in local, local.error);
    assert.deepEqual([local.dir, local.sourceRoot, local.layout, local.dispose], [fs.realpathSync(solo), fs.realpathSync(solo), 'pack', undefined]);
    assert.deepEqual(local.sourceIdentity, { type: 'local', location: fs.realpathSync(solo), custom: true });
    assert.deepEqual(listResolvedCatalog({ root, catalog: local }).result?.packs.map((/** @type {any} */ pack) => pack.name), ['alpha']);

    // A built-in catalog is a folder of packs with its unmarked source, listed exactly as cmdList lists it.
    const builtin = await resolveCatalogDir({ root, fetch: false });
    assert.ok('dir' in builtin, builtin.error);
    assert.equal(builtin.layout, 'catalog');
    assert.deepEqual(builtin.sourceIdentity, { type: 'local', location: fs.realpathSync(path.join(root, 'packs')) });
    assert.deepEqual(listResolvedCatalog({ root, catalog: builtin }), await cmdList({ root, fetch: false }));
  } finally {
    cleanup(root);
    cleanup(parent);
  }
});

test('096 T014 an invalid setting refuses a custom source before it is read, and a refused or unreadable custom source changes nothing', async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-github-refused-'));
  const repo = path.join(parent, 'catalog');
  fs.mkdirSync(repo);
  fixtureGit(repo, 'init', '-q', '-b', 'main');
  publishCatalog(repo, CUSTOM_LAYOUT, 'custom layout');
  const team = path.join(parent, 'team');
  writeTree(team, labeledPackFiles('', 'alpha', 'team'));
  const root = createRoot();
  const server = githubStandIn(repo);
  const teamUrl = `${GITHUB_SOURCE}/tree/main/catalogs/team`;
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      // An invalid project setting is refused even though a custom source never uses it.
      writeManifest(root, { packs_path: '../outside' });
      const before = mutationSnapshot(root);
      const invalid = "packs_path must not contain a parent-traversal ('..') component";
      for (const source of [teamUrl, team]) {
        const listed = await cmdList({ root, source, custom: true });
        assert.equal(listed.ok, false, source);
        assert.match(listed.error ?? '', new RegExp(invalid.replace(/[.()]/g, '\\$&')), source);
        const added = await cmdAdd({ root, name: 'alpha', force: false, source, custom: true });
        assert.equal(added.mutation, 'none', source);
        assert.match(added.error ?? '', new RegExp(invalid.replace(/[.()]/g, '\\$&')), source);
      }
      writeManifest(root, {});

      // Addresses that cannot be read are refused without a request, a process, or an echo of a credential.
      const missing = path.join(parent, 'missing');
      for (const [source, error, options] of [
        [missing, `source ${missing} is not an existing folder`, {}],
        [`${GITHUB_SOURCE}/tree/main/../x`, "The folder in a GitHub folder URL must not contain a parent-traversal ('..') component", {}],
        [`${GITHUB_SOURCE}/tree/a..b/x`, /^A ref has 1-128 letters/, {}],
        [`${GITHUB_SOURCE}/tree`, 'A GitHub folder URL has the form https://github.com/<owner>/<repo>/tree/<ref>/<folder>.', {}],
        ['https://reader:hunter2@github.com/acme/catalog/tree/main/x', /^A pack source address must not contain a user name or password;/, {}],
        [teamUrl, `pack "alpha" cannot be read from explicit source ${teamUrl}: --no-fetch does not fetch it`, { fetch: false }],
      ]) {
        const result = await cmdAdd({ root, name: 'alpha', force: false, source: /** @type {string} */ (source), custom: true, ...options });
        assert.equal(result.ok, false, String(source));
        if (typeof error === 'string') assert.equal(result.error, error, String(source));
        else assert.match(result.error ?? '', /** @type {RegExp} */ (error), String(source));
        assert.doesNotMatch(result.error ?? '', /hunter2/);
      }
      assert.deepEqual(await cmdList({ root, source: teamUrl, custom: true, fetch: false }),
        { ok: false, code: 2, error: `explicit source ${teamUrl} cannot be listed: --no-fetch does not fetch it` });
      assert.deepEqual(server.requests, [], 'nothing reached GitHub');

      // A folder the repository lacks is named with its source and folder, never answered from another.
      assert.deepEqual(await cmdList({ root, source: `${GITHUB_SOURCE}/tree/main/nowhere`, custom: true }),
        { ok: false, code: 2, error: `no pack catalog found in ${GITHUB_SOURCE} @ main at nowhere` });
      assertMutationUnchanged(root, before);
      assert.deepEqual(fs.readdirSync(temporary), []);
      assert.deepEqual(calls, [], 'no local path is handed to Git');
    });
  } finally {
    cleanup(root);
    cleanup(parent);
  }
});

/* ---------------------------------------- 096 T015 recorded-location refresh */

test('096 T015 a custom local pack refreshes from its recorded folder, one pack or a folder of packs, never a same-named built-in, and an explicit path changes that read', async () => {
  const root = createRoot();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-custom-refresh-'));
  try {
    // The project's own catalog holds same-named decoys.
    writeManifest(root, { packs_path: NESTED });
    const builtin = path.join(root, ...NESTED.split('/'));
    writeLabeledPack(builtin, 'alpha', 'built-in decoy');
    writeLabeledPack(builtin, 'gamma', 'built-in decoy');
    const team = path.join(parent, 'team');
    writeTree(team, { ...labeledPackFiles('', 'alpha', 'team v1'), ...labeledPackFiles('next', 'alpha', 'team next') });
    const solo = path.join(parent, 'solo');
    writeTree(solo, singlePackFiles('gamma', 'solo v1'));
    assert.equal(runCompose(root, 'add', 'alpha', '--source', team).status, 0);
    assert.equal(runCompose(root, 'add', 'gamma', '--source', solo).status, 0);
    const teamRecord = { type: 'local', location: fs.realpathSync(team), custom: true };
    const soloRecord = { type: 'local', location: fs.realpathSync(solo), custom: true };
    assert.deepEqual(readProfile(root).installed.alpha.source, teamRecord);
    assert.deepEqual(readProfile(root).installed.gamma.source, soloRecord);

    // Both locations move on. A refresh without --source reads them, never the project's same-named packs.
    writeTree(team, labeledPackFiles('', 'alpha', 'team v2'));
    writeTree(solo, singlePackFiles('gamma', 'solo v2'));
    const before = mutationSnapshot(root);
    const preview = cliJson(runCompose(root, 'refresh', 'alpha', '--dry-run', '--json'));
    assert.deepEqual([preview.previewed, preview.replaced, preview.source], ['alpha', ['.github/agents/dude-pack-alpha-worker.agent.md'], teamRecord]);
    assertMutationUnchanged(root, before);
    const refreshed = runCompose(root, 'refresh', 'alpha');
    assert.equal(refreshed.status, 0, refreshed.stderr);
    assertInstalledVersion(root, 'alpha', 'team v2');
    assert.deepEqual(readProfile(root).installed.alpha.source, teamRecord);
    // A folder needs no fetch, and --library names a catalog that a custom pack's refresh never reads.
    const touched = await accessesUnder([builtin], async () => {
      const result = await cmdRefresh({ root, name: 'gamma', fetch: false, library: builtin });
      assert.equal(result.ok, true, result.error);
    });
    assert.deepEqual(touched, [], 'the project catalog is not read for a custom pack');
    assertInstalledVersion(root, 'gamma', 'solo v2');
    assert.deepEqual(readProfile(root).installed.gamma.source, soloRecord);

    // An explicit --packs-path reads a folder below the recorded one, and the record then names the folder read.
    const below = { ...teamRecord, location: fs.realpathSync(path.join(team, 'next')) };
    assert.deepEqual(cliJson(runCompose(root, 'refresh', 'alpha', '--packs-path', 'next', '--dry-run', '--json')).source, below);
    assert.equal(runCompose(root, 'refresh', 'alpha', '--packs-path', 'next').status, 0);
    assertInstalledVersion(root, 'alpha', 'team next');
    assert.deepEqual(readProfile(root).installed.alpha.source, below);
  } finally {
    cleanup(root);
    cleanup(parent);
  }
});

test('096 T015 a custom GitHub folder pack refreshes at its recorded folder and tracked ref, never its last commit or the configured upstream', async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-github-refresh-'));
  const repo = path.join(parent, 'catalog');
  fs.mkdirSync(repo);
  fixtureGit(repo, 'init', '-q', '-b', 'main');
  const first = publishCatalog(repo, CUSTOM_LAYOUT, 'first');
  fixtureGit(repo, 'checkout', '-q', '-b', 'next');
  const next = publishCatalog(repo, { ...CUSTOM_LAYOUT, ...labeledPackFiles('catalogs/team', 'alpha', 'team next') }, 'next revision');
  fixtureGit(repo, 'checkout', '-q', 'main');
  // The same repository is the configured upstream, whose catalog holds a same-named alpha.
  const root = createReleasedRoot();
  writeManifest(root, { source_repo: GITHUB_SOURCE, source_ref: 'main' });
  const server = githubStandIn(repo);
  try {
    await withAcquisition(server, async ({ calls, temporary }) => {
      assert.equal((await cmdAdd({ root, name: 'alpha', force: false, source: `${GITHUB_SOURCE}/tree/main/catalogs/team`, custom: true })).ok, true);
      const recorded = { type: 'remote', repository: GITHUB_SOURCE, requested_ref: 'main', resolved_commit: first, custom: true, folder: 'catalogs/team' };
      assert.deepEqual(readProfile(root).installed.alpha.source, recorded);

      // The tracked branch moves on, and the upstream catalog's own alpha with it.
      const second = publishCatalog(repo, {
        ...CUSTOM_LAYOUT,
        ...labeledPackFiles('catalogs/team', 'alpha', 'team v2'),
        ...labeledPackFiles('packs', 'alpha', 'default decoy v2'),
      }, 'second revision');
      server.requests.length = 0;
      const before = mutationSnapshot(root);
      const preview = await cmdPreviewRefresh({ root, name: 'alpha' });
      assert.equal(preview.ok, true, preview.error);
      assert.deepEqual(preview.result.source, { ...recorded, resolved_commit: second });
      assertMutationUnchanged(root, before);
      const refreshed = await cmdRefresh({ root, name: 'alpha' });
      assert.equal(refreshed.ok, true, refreshed.error);
      assertInstalledVersion(root, 'alpha', 'team v2');
      assert.deepEqual(readProfile(root).installed.alpha.source, { ...recorded, resolved_commit: second });
      // Every read resolved the tracked branch, never the commit last recorded, and read only the recorded folder.
      assert.deepEqual([...new Set(server.of(`${GITHUB_API}/commits/`))], [`${GITHUB_API}/commits/main`]);
      assert.ok(server.of(GITHUB_RAW).length > 0);
      assert.ok(server.of(GITHUB_RAW).every((url) => url.startsWith(`${GITHUB_RAW}/${second}/catalogs/team/alpha/`)));

      // An explicit ref or path replaces the recorded one for that read alone; a preview records nothing.
      const atNext = await cmdPreviewRefresh({ root, name: 'alpha', ref: 'next' });
      assert.deepEqual(atNext.result?.source, { ...recorded, requested_ref: 'next', resolved_commit: next });
      const atAlt = await cmdPreviewRefresh({ root, name: 'alpha', packsPath: 'alt' });
      assert.deepEqual(atAlt.result?.source, { ...recorded, resolved_commit: second, folder: 'alt' });
      assert.deepEqual(readProfile(root).installed.alpha.source, { ...recorded, resolved_commit: second });

      // A folder URL naming one pack refreshes that pack at its folder.
      assert.equal(cmdRemove({ root, name: 'alpha' }).ok, true);
      assert.equal((await cmdAdd({ root, name: 'alpha', force: false, source: `${GITHUB_SOURCE}/tree/main/solo`, custom: true })).ok, true);
      const third = publishCatalog(repo, { ...CUSTOM_LAYOUT, ...under('solo', singlePackFiles('alpha', 'solo v2')) }, 'third revision');
      const single = await cmdRefresh({ root, name: 'alpha' });
      assert.equal(single.ok, true, single.error);
      assertInstalledVersion(root, 'alpha', 'solo v2');
      assert.deepEqual(readProfile(root).installed.alpha.source, { ...recorded, resolved_commit: third, folder: 'solo' });
      assert.deepEqual(fs.readdirSync(temporary), [], 'every acquired copy was removed');
      assert.deepEqual(calls, [], 'GitHub is never cloned');
    });
  } finally {
    cleanup(root);
    cleanup(parent);
  }
});

test('096 T015 a custom folder that cannot supply the pack refuses the refresh, names that folder, and changes no byte', async () => {
  const root = createRoot();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-custom-gone-'));
  const upstream = createRemoteCatalog();
  const refreshes = trackRefreshDirectories();
  try {
    // Every built-in read would find a same-named pack: the project catalog and its configured upstream.
    writeLabeledPack(path.join(root, 'packs'), 'alpha', 'built-in decoy');
    writeLabeledPack(path.join(root, 'packs'), 'gamma', 'built-in decoy');
    writeTree(upstream.repo, { ...labeledPackFiles('packs', 'alpha', 'upstream decoy'), ...labeledPackFiles('packs', 'gamma', 'upstream decoy') });
    commitRemote(upstream.repo, 'upstream decoys');
    writeManifest(root, { source_repo: upstream.source, source_ref: 'main' });
    const team = path.join(parent, 'team');
    writeTree(team, labeledPackFiles('', 'alpha', 'team'));
    const solo = path.join(parent, 'solo');
    writeTree(solo, singlePackFiles('gamma', 'solo'));
    assert.equal((await cmdAdd({ root, name: 'alpha', force: false, source: team, custom: true })).ok, true);
    assert.equal((await cmdAdd({ root, name: 'gamma', force: false, source: solo, custom: true })).ok, true);
    const realTeam = fs.realpathSync(team);
    const realSolo = fs.realpathSync(solo);
    const before = mutationSnapshot(root);
    /** @param {string} name @param {string} where @param {string} detail */
    const refusal = (name, where, detail) => `pack "${name}" could not be refreshed from its custom source ${where}: ${detail}`;
    /** @param {string} name @param {string} error */
    const refused = async (name, error) => {
      assert.deepEqual(await cmdPreviewRefresh({ root, name }), { ok: false, code: 2, mutation: 'none', error });
      assert.deepEqual(await cmdRefresh({ root, name }), { ok: false, code: 2, mutation: 'none', error });
      const cli = runCompose(root, 'refresh', name);
      assert.deepEqual([cli.status, cli.stderr], [2, `[FAIL] ${error}\n`]);
      assertMutationUnchanged(root, before);
    };

    // The folder no longer holds the pack, or holds another pack.
    fs.rmSync(path.join(team, 'alpha'), { recursive: true });
    await refused('alpha', refusal('alpha', realTeam, `pack "alpha" not found in source ${realTeam}`));
    writeTree(solo, singlePackFiles('delta', 'solo'));
    await refused('gamma', refusal('gamma', realSolo, `pack "gamma" not found in source ${realSolo}, which holds only pack "delta"`));
    // The folder itself is gone.
    fs.rmSync(team, { recursive: true });
    await refused('alpha', refusal('alpha', realTeam, 'it is not an existing folder'));
    assertNoSurvivingStageDirectories(refreshes.directories);
  } finally {
    refreshes.restore();
    cleanup(root);
    cleanup(parent);
    cleanup(upstream.parent);
  }
});

test('096 T015 a custom GitHub folder that is gone, refused, or not fetched refuses the refresh with its full location and reason, and changes no byte', async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-github-gone-'));
  const repo = path.join(parent, 'catalog');
  fs.mkdirSync(repo);
  fixtureGit(repo, 'init', '-q', '-b', 'main');
  publishCatalog(repo, CUSTOM_LAYOUT, 'first');
  // The project catalog and the configured upstream both hold an alpha.
  const root = createRoot();
  writeLabeledPack(path.join(root, 'packs'), 'alpha', 'built-in decoy');
  writeManifest(root, { source_repo: GITHUB_SOURCE, source_ref: 'main' });
  /** @param {string} detail */
  const refusal = (detail) => `pack "alpha" could not be refreshed from its custom source ${GITHUB_SOURCE} @ main at catalogs/team: ${detail}`;
  try {
    await withAcquisition(githubStandIn(repo), async () => {
      assert.equal((await cmdAdd({ root, name: 'alpha', force: false, source: `${GITHUB_SOURCE}/tree/main/catalogs/team`, custom: true })).ok, true);
    });
    const before = mutationSnapshot(root);
    publishCatalog(repo, Object.fromEntries(Object.entries(CUSTOM_LAYOUT).filter(([relative]) => !relative.startsWith('catalogs/'))), 'folder removed');
    const server = githubStandIn(repo);
    await withAcquisition(server, async ({ calls, temporary }) => {
      // The folder is gone at the tracked branch.
      const gone = refusal(`no pack catalog found in ${GITHUB_SOURCE} @ main at catalogs/team`);
      assert.deepEqual(await cmdPreviewRefresh({ root, name: 'alpha' }), { ok: false, code: 2, mutation: 'none', error: gone });
      assert.deepEqual(await cmdRefresh({ root, name: 'alpha' }), { ok: false, code: 2, mutation: 'none', error: gone });

      // --no-fetch never reaches the recorded repository.
      server.requests.length = 0;
      assert.deepEqual(await cmdRefresh({ root, name: 'alpha', fetch: false }),
        { ok: false, code: 2, mutation: 'none', error: refusal('--no-fetch does not fetch it') });
      assert.deepEqual(server.requests, []);

      // GitHub refuses the read: the refusal keeps both the location and the closed reason.
      server.intercept(async (url) => (url.startsWith(`${GITHUB_API}/`)
        ? new Response('{"message":"planted provider text"}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }) : undefined));
      const limited = await cmdRefresh({ root, name: 'alpha' });
      assert.deepEqual([limited.ok, limited.code, limited.mutation, limited.reason], [false, 2, 'none', 'rate_limited']);
      assert.ok(limited.error?.startsWith(refusal(`failed to fetch source ${GITHUB_SOURCE} @ main: `)), limited.error);
      assertMutationUnchanged(root, before);
      assert.deepEqual(fs.readdirSync(temporary), []);
      assert.deepEqual(calls, []);
    });
  } finally {
    cleanup(root);
    cleanup(parent);
  }
});

test('096 T015 an explicit --source replaces the recorded location and records it as custom, and a source that fails keeps the record and files', async () => {
  const root = createRoot();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-custom-replace-'));
  const remote = createRemoteCatalog();
  try {
    writeLabeledPack(path.join(root, 'packs'), 'alpha', 'built-in');
    assert.equal((await addPack(root, 'alpha')).ok, true);
    assert.deepEqual(readProfile(root).installed.alpha.source, { type: 'local', location: fs.realpathSync(path.join(root, 'packs')) });
    const team = path.join(parent, 'team');
    writeTree(team, labeledPackFiles('', 'alpha', 'team'));
    writeTree(remote.repo, { ...labeledPackFiles('bundles', 'alpha', 'clone v1'), ...labeledPackFiles('packs', 'alpha', 'appended default') });
    const first = commitRemote(remote.repo, 'first');

    // An unmarked pack refreshed from an explicit folder is read there as given, and becomes custom.
    const teamRecord = { type: 'local', location: fs.realpathSync(team), custom: true };
    assert.deepEqual(cliJson(runCompose(root, 'refresh', 'alpha', '--source', team, '--dry-run', '--json')).source, teamRecord);
    assert.equal(runCompose(root, 'refresh', 'alpha', '--source', team).status, 0);
    assertInstalledVersion(root, 'alpha', 'team');
    assert.deepEqual(readProfile(root).installed.alpha.source, teamRecord);

    // Once that folder is gone a plain refresh is refused, and an explicit repository folder replaces it.
    fs.rmSync(team, { recursive: true });
    const gone = runCompose(root, 'refresh', 'alpha');
    assert.deepEqual([gone.status, gone.stderr],
      [2, `[FAIL] pack "alpha" could not be refreshed from its custom source ${teamRecord.location}: it is not an existing folder\n`]);
    assert.equal(runCompose(root, 'refresh', 'alpha', '--source', remote.source, '--packs-path', 'bundles').status, 0);
    assertInstalledVersion(root, 'alpha', 'clone v1');
    const cloneRecord = { type: 'remote', repository: remote.source, requested_ref: 'main', resolved_commit: first, custom: true, folder: 'bundles' };
    assert.deepEqual(readProfile(root).installed.alpha.source, cloneRecord);

    // A plain refresh now reads that repository folder at its tracked branch.
    writeTree(remote.repo, labeledPackFiles('bundles', 'alpha', 'clone v2'));
    const second = commitRemote(remote.repo, 'second');
    assert.equal(runCompose(root, 'refresh', 'alpha').status, 0);
    assertInstalledVersion(root, 'alpha', 'clone v2');
    assert.deepEqual(readProfile(root).installed.alpha.source, { ...cloneRecord, resolved_commit: second });

    // An explicit source that cannot supply the pack is refused; the record and files stay as they were.
    const before = mutationSnapshot(root);
    const missing = path.join(parent, 'missing');
    for (const [args, error] of [
      [['--source', missing], `source ${missing} is not an existing folder`],
      [['--source', remote.source, '--packs-path', 'nowhere'], `no pack catalog found in ${remote.source} @ main at nowhere`],
      // Read as given: the repository root, never its packs folder.
      [['--source', remote.source], `pack "alpha" not found in source ${remote.source} @ main`],
    ]) {
      const refused = runCompose(root, 'refresh', 'alpha', ...args);
      assert.deepEqual([refused.status, refused.stderr], [2, `[FAIL] ${error}\n`], args.join(' '));
      assertMutationUnchanged(root, before);
    }
  } finally {
    cleanup(root);
    cleanup(parent);
    cleanup(remote.parent);
  }
});

test('096 T015 an unmarked pack refreshes from the configured catalog, whatever stale or custom-looking location its record names', async () => {
  const root = createRoot();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-compose-unmarked-'));
  const remote = createRemoteCatalog();
  try {
    writeManifest(root, { packs_path: NESTED });
    const builtin = path.join(root, ...NESTED.split('/'));
    writeLabeledPack(builtin, 'alpha', 'built-in v1');
    writeLabeledPack(builtin, 'beta', 'built-in v1');
    assert.equal((await addPack(root, 'alpha')).ok, true);
    assert.equal((await addPack(root, 'beta')).ok, true);
    // Records from before custom packs: alpha names another checkout's former library, which still holds
    // an alpha, and beta names a repository holding a beta, as a saved source would.
    const stale = path.join(parent, 'old-checkout', 'library', 'packs');
    writeLabeledPack(stale, 'alpha', 'stale checkout');
    writeTree(remote.repo, labeledPackFiles('', 'beta', 'saved-looking source'));
    commitRemote(remote.repo, 'beta elsewhere');
    rewriteProfileJson(root, (payload) => {
      payload.installed.alpha.source = { type: 'local', location: stale };
      payload.installed.beta.source = { type: 'remote', repository: remote.source, requested_ref: 'main', resolved_commit: null };
    });
    writeLabeledPack(builtin, 'alpha', 'built-in v2');
    writeLabeledPack(builtin, 'beta', 'built-in v2');
    const unmarked = { type: 'local', location: fs.realpathSync(builtin) };

    const touched = await accessesUnder([stale, remote.parent], async () => {
      for (const name of ['alpha', 'beta']) {
        const preview = await cmdPreviewRefresh({ root, name });
        assert.deepEqual(preview.result?.source, unmarked, name);
        const refreshed = await cmdRefresh({ root, name });
        assert.equal(refreshed.ok, true, refreshed.error);
      }
    });
    assert.deepEqual(touched, [], 'no recorded location is read');
    for (const name of ['alpha', 'beta']) {
      assertInstalledVersion(root, name, 'built-in v2');
      assert.deepEqual(readProfile(root).installed[name].source, unmarked, `${name} stays unmarked`);
    }
  } finally {
    cleanup(root);
    cleanup(parent);
    cleanup(remote.parent);
  }
});

test('096 T015 record matching: a custom record matches only its full location and never a built-in, while an unmarked record matches the upstream at any ref and catalog folder', () => {
  const { parent, root } = createSourcesWorkspace();
  try {
    const team = createSourceFolder(parent, 'team-packs');
    const builtins = describeBuiltinSources({ root, upstream: UPSTREAM });
    const [library, upstream] = builtins;
    const described = describePackSources({
      root,
      builtins,
      sources: [{ type: 'remote', repository: 'https://github.com/acme/dude-packs', ref: 'main' }, { type: 'local', location: '../team-packs' }],
    });
    assert.equal(described.ok, true);
    const [acme, folder] = described.ok ? described.sources : [];
    const commit = 'c'.repeat(40);

    // An unmarked upstream record needs no folder: it matches the upstream at any ref.
    const unmarked = { type: 'remote', repository: UPSTREAM.source_repo, requested_ref: commit, resolved_commit: commit };
    assert.equal(matchesRecordedSource(upstream, unmarked), true);
    assert.equal(matchesRecordedSource(upstream, { ...unmarked, requested_ref: 'latest' }), true);
    // A custom record from the upstream repository, at its root or in its catalog folder, is never the built-in upstream.
    for (const location of [{}, { folder: 'packs' }]) {
      assert.equal(matchesRecordedSource(upstream, { ...unmarked, custom: true, ...location }), false, JSON.stringify(location));
    }

    // A custom repository record matches a source at its repository root, but not another folder or repository.
    const custom = { type: 'remote', repository: 'https://github.com/ACME/dude-packs', requested_ref: 'main', resolved_commit: commit, custom: true };
    assert.equal(matchesRecordedSource(acme, custom), true);
    assert.equal(matchesRecordedSource(acme, { ...custom, folder: 'catalogs/team' }), false);
    assert.equal(matchesRecordedSource(acme, { ...custom, repository: 'https://github.com/acme/other' }), false);

    // A custom folder record matches that folder, and never the library, even at the library's own folder.
    const realLibrary = fs.realpathSync(path.join(root, 'packs'));
    assert.equal(matchesRecordedSource(folder, { type: 'local', location: fs.realpathSync(team), custom: true }), true);
    assert.equal(matchesRecordedSource(library, { type: 'local', location: realLibrary, custom: true }), false);
    assert.equal(matchesRecordedSource(library, { type: 'local', location: realLibrary }), true, 'the unmarked library record still matches');
  } finally {
    cleanup(parent);
  }
});

/* ------------------------------------------- 103 T002 pack mini-app contract */

/**
 * Build a valid `app.json` v1 payload for Compose mini-app fixture packs.
 * @param {string} pack
 * @param {string} appId
 * @param {Record<string, unknown>} [overrides]
 */
function fixtureAppManifest(pack, appId, overrides = {}) {
  return {
    schemaVersion: 1,
    id: appId,
    pack,
    name: `${pack} ${appId}`,
    category: 'Writing',
    icon: 'pen',
    description: `Mini-app ${appId} owned by ${pack}.`,
    keywords: ['prose', appId],
    accepts: '.md, .txt',
    entry: 'index.html',
    routes: [
      { kind: 'skill', name: `dude-pack-${pack}-helper` },
    ],
    capabilities: {
      invokeRoutes: true,
      output: ['copy', 'diff'],
      fileDrop: {
        extensions: ['.md', '.txt'],
        mimeTypes: ['text/markdown', 'text/plain'],
        maxBytes: 65_536,
        maxFiles: 2,
      },
    },
    modes: [
      { id: 'full', label: 'Full Polish', description: 'Run full prose rewrite.' },
    ],
    ...overrides,
  };
}

/**
 * Write one mini-app directory under `<packDir>/apps/dude-pack-<pack>-<appId>/`.
 * @param {string} packDir
 * @param {string} pack
 * @param {string} appId
 * @param {{ manifest?: Record<string, unknown>, html?: string, assets?: Record<string, string> }} [options]
 * @returns {string}
 */
function writeFixtureApp(packDir, pack, appId, options = {}) {
  const dirName = `dude-pack-${pack}-${appId}`;
  const appDir = path.join(packDir, 'apps', dirName);
  fs.rmSync(appDir, { recursive: true, force: true });
  fs.mkdirSync(appDir, { recursive: true });
  const manifest = options.manifest ?? fixtureAppManifest(pack, appId);
  fs.writeFileSync(path.join(appDir, 'app.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  if (options.html !== undefined) {
    if (options.html !== '') fs.writeFileSync(path.join(appDir, 'index.html'), options.html);
  } else {
    fs.writeFileSync(path.join(appDir, 'index.html'), `<!doctype html><title>${dirName}</title>\n`);
  }
  for (const [relAsset, content] of Object.entries(options.assets ?? {})) {
    const assetAbs = path.join(appDir, ...relAsset.split('/'));
    fs.mkdirSync(path.dirname(assetAbs), { recursive: true });
    fs.writeFileSync(assetAbs, content);
  }
  return dirName;
}

/**
 * Write a pack's `pack.md` with optional `provides.apps`.
 * @param {string} packDir
 * @param {string} name
 * @param {string[] | string | undefined} providesApps
 */
function writePackManifestWithApps(packDir, name, providesApps) {
  const lines = [
    '---',
    `name: ${name}`,
    `description: ${JSON.stringify(`${name} fixture pack`)}`,
  ];
  if (typeof providesApps === 'string') {
    lines.push('provides:', `  apps: ${providesApps}`);
  } else if (Array.isArray(providesApps)) {
    lines.push('provides:', '  apps:');
    for (const appName of providesApps) lines.push(`    - ${appName}`);
  }
  lines.push('---', `# ${name}`, '');
  fs.writeFileSync(path.join(packDir, 'pack.md'), lines.join('\n'));
}

test('103 T002 pack mini-apps: add, preview, refresh, and remove manage .github/apps transactionally', async () => {
  const root = createRoot();
  const stages = trackStageDirectories();
  const refreshes = trackRefreshDirectories();
  try {
    const packDir = writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], { skill: true });
    const polisher = writeFixtureApp(packDir, 'demo', 'polisher', {
      manifest: fixtureAppManifest('demo', 'polisher', {
        routes: [
          { kind: 'skill', name: 'dude-pack-demo-helper' },
          { kind: 'agent', name: 'dude-pack-demo-worker' },
          { kind: 'agent', name: 'dude' },
        ],
      }),
      html: '<!doctype html><title>Polisher v1</title>\n',
      assets: { 'assets/app.mjs': 'export const v = 1;\n', 'assets/style.css': 'body { color: #111; }\n' },
    });
    writePackManifestWithApps(packDir, 'demo', [polisher]);

    const appRel = `.github/apps/${polisher}`;
    const appDest = path.join(root, ...appRel.split('/'));

    // add --dry-run (programmatic and CLI) previews the App item without writing anything.
    const beforePreview = mutationSnapshot(root);
    const preview = await cmdPreviewAdd({ root, name: 'demo', fetch: false });
    assert.equal(preview.ok, true, preview.error);
    assert.ok(preview.result.items.some((/** @type {{ kind: string, name: string }} */ item) => item.kind === 'App' && item.name === polisher));
    assert.ok(preview.result.files.includes(appRel));
    assert.deepEqual(preview.result.conflicts, []);
    assertMutationUnchanged(root, beforePreview);

    const cliPreview = runCompose(root, 'add', 'demo', '--dry-run', '--no-fetch', '--json');
    assert.equal(cliPreview.status, 0, cliPreview.stderr);
    assert.deepEqual(JSON.parse(cliPreview.stdout), { ok: true, ...preview.result });
    assertMutationUnchanged(root, beforePreview);

    // add deploys the mini-app directory and records its exact path in profile.md.
    const added = await addPack(root, 'demo');
    assert.equal(added.ok, true, added.error);
    assert.ok(added.result.files.includes(appRel));
    assert.equal(fs.readFileSync(path.join(appDest, 'index.html'), 'utf8'), '<!doctype html><title>Polisher v1</title>\n');
    assert.equal(fs.readFileSync(path.join(appDest, 'assets', 'app.mjs'), 'utf8'), 'export const v = 1;\n');
    assert.ok(readProfile(root).installed.demo.files.includes(appRel));

    // Seed an unrelated local app and another pack's app to prove isolation.
    const localAppDir = path.join(root, '.github', 'apps', 'dude-local-notes');
    fs.mkdirSync(localAppDir, { recursive: true });
    fs.writeFileSync(path.join(localAppDir, 'index.html'), '<!doctype html><title>Local</title>\n');
    const otherPackDir = writePack(root, 'other', [], { skill: true });
    const otherApp = writeFixtureApp(otherPackDir, 'other', 'pad');
    writePackManifestWithApps(otherPackDir, 'other', [otherApp]);
    assert.equal((await addPack(root, 'other')).ok, true);

    // Source update: edit polisher (replace) and add checker (add).
    writeFixtureApp(packDir, 'demo', 'polisher', {
      html: '<!doctype html><title>Polisher v2</title>\n',
      assets: { 'assets/app.mjs': 'export const v = 2;\n' },
    });
    const checker = writeFixtureApp(packDir, 'demo', 'checker', {
      html: '<!doctype html><title>Checker v1</title>\n',
    });
    const checkerRel = `.github/apps/${checker}`;
    writePackManifestWithApps(packDir, 'demo', [checker, polisher]);

    const beforeRefreshPreview = mutationSnapshot(root);
    const refreshPreview = await cmdPreviewRefresh({ root, name: 'demo', fetch: false });
    assert.equal(refreshPreview.ok, true, refreshPreview.error);
    assert.ok(refreshPreview.result.replaced.includes(appRel));
    assert.ok(refreshPreview.result.added.includes(checkerRel));
    assert.deepEqual(refreshPreview.result.removed, []);
    assertMutationUnchanged(root, beforeRefreshPreview);

    const refreshed = await refreshPack(root, 'demo', { fetch: false });
    assert.equal(refreshed.ok, true, refreshed.error);
    assert.ok(refreshed.result.replaced.includes(appRel));
    assert.ok(refreshed.result.added.includes(checkerRel));
    assert.equal(fs.readFileSync(path.join(appDest, 'index.html'), 'utf8'), '<!doctype html><title>Polisher v2</title>\n');
    assert.equal(exists(path.join(appDest, 'assets', 'style.css')), false, 'removed asset inside replaced app dir is gone');
    assert.equal(
      fs.readFileSync(path.join(root, ...checkerRel.split('/'), 'index.html'), 'utf8'),
      '<!doctype html><title>Checker v1</title>\n',
    );
    assert.ok(readProfile(root).installed.demo.files.includes(checkerRel));

    // Drop polisher on a subsequent refresh and confirm removal.
    fs.rmSync(path.join(packDir, 'apps', polisher), { recursive: true, force: true });
    writePackManifestWithApps(packDir, 'demo', [checker]);
    const refreshedDrop = await refreshPack(root, 'demo', { fetch: false });
    assert.equal(refreshedDrop.ok, true, refreshedDrop.error);
    assert.deepEqual(refreshedDrop.result.removed, [appRel]);
    assert.equal(exists(appDest), false);
    assert.equal(readProfile(root).installed.demo.files.includes(appRel), false);

    // remove --dry-run lists the app path without deleting anything.
    const beforeRemovePreview = mutationSnapshot(root);
    const removePreview = cmdPreviewRemove({ root, name: 'demo' });
    assert.equal(removePreview.ok, true, removePreview.error);
    assert.ok(removePreview.result.files.includes(checkerRel));
    assertMutationUnchanged(root, beforeRemovePreview);

    // remove deletes all recorded demo artifacts including .github/apps with zero leftovers.
    const removed = cmdRemove({ root, name: 'demo' });
    assert.equal(removed.ok, true, removed.error);
    assert.ok(removed.result.files.includes(checkerRel));
    assertNoPackLeftovers(root, 'demo');
    const appEntries = fs.readdirSync(path.join(root, '.github', 'apps'));
    assert.deepEqual(appEntries.filter((e) => e.startsWith('dude-pack-demo-')), []);
    assert.equal(exists(path.join(localAppDir, 'index.html')), true, 'local app preserved');
    assert.equal(exists(path.join(root, '.github', 'apps', otherApp, 'index.html')), true, 'other pack app preserved');

    assertNoSurvivingStageDirectories(stages.directories);
    assertNoSurvivingStageDirectories(refreshes.directories);
  } finally {
    stages.restore();
    refreshes.restore();
    cleanup(root);
  }
});

test('103 T002 pack mini-apps: verify validates apps, sweeps .github/apps leftovers, and fails invalid apps', async () => {
  const root = createRoot();
  const stages = trackStageDirectories();
  try {
    fs.writeFileSync(
      packagedPath(root, 'SKILL.md'),
      '---\nname: dude-engine\ndescription: "fixture engine"\n---\n# Engine\n',
    );
    fs.writeFileSync(
      path.join(root, '.github', 'agents', 'dude.agent.md'),
      '---\nname: dude\ndescription: "Core coordinator"\n---\n# Dude\n',
    );
    writeManifestSource(root, 'https://example.invalid/dude', 'main');

    const packDir = writePack(root, 'good', [], { skill: true });
    const appDirName = writeFixtureApp(packDir, 'good', 'polisher', {
      manifest: fixtureAppManifest('good', 'polisher', {
        routes: [
          { kind: 'skill', name: 'dude-pack-good-helper' },
          { kind: 'agent', name: 'dude' },
        ],
      }),
    });
    writePackManifestWithApps(packDir, 'good', [appDirName]);
    const library = path.join(root, 'packs');

    // Valid pack with mini-app passes verify cleanly.
    const ok = await cmdVerify({ root, library });
    assert.equal(ok.ok, true, JSON.stringify(ok));
    assert.deepEqual(ok.result?.verified, [{ name: 'good', warnings: 1, failures: 0, leftovers: 0 }]);

    // Stale .github/apps/dude-pack-good-* leftover is copied and counted by verify.
    const staleApp = path.join(root, '.github', 'apps', 'dude-pack-good-stale');
    fs.mkdirSync(staleApp, { recursive: true });
    fs.writeFileSync(path.join(staleApp, 'index.html'), '<!doctype html>\n');
    const withLeftover = await cmdVerify({ root, library });
    assert.equal(withLeftover.ok, false);
    assert.equal(withLeftover.result?.verified[0].leftovers, 1);
    fs.rmSync(staleApp, { recursive: true, force: true });

    // Invalid app (missing entry HTML) fails verify before writing.
    fs.rmSync(path.join(packDir, 'apps', appDirName, 'index.html'));
    const invalid = await cmdVerify({ root, library });
    assert.equal(invalid.ok, false);
    assert.match(invalid.result?.verified[0].error || '', /missing|does not exist/i);
    assertNoSurvivingStageDirectories(stages.directories);
  } finally {
    stages.restore();
    cleanup(root);
  }
});

test('103 T002 pack mini-apps: rollback restores .github/apps and profile on caught add, refresh, and remove failures', async () => {
  const addRoot = createRoot();
  const refreshRoot = createRoot();
  const removeRoot = createRoot();
  const originalWriteFileSync = fs.writeFileSync;
  const failProfileWrite = (file, ...rest) => {
    if (typeof file === 'string' && path.basename(file).startsWith('profile.md.tmp-')) {
      throw new Error('injected profile write failure');
    }
    return originalWriteFileSync(file, ...rest);
  };
  try {
    // 1. Add rollback (including cleanup of newly created empty .github/apps directory).
    const addPackDir = writePack(addRoot, 'demo', [], { skill: true });
    const appName = writeFixtureApp(addPackDir, 'demo', 'polisher');
    writePackManifestWithApps(addPackDir, 'demo', [appName]);
    assert.equal(exists(path.join(addRoot, '.github', 'apps')), false);
    const addBefore = mutationSnapshot(addRoot);
    fs.writeFileSync = failProfileWrite;
    const failedAdd = await addPack(addRoot, 'demo');
    fs.writeFileSync = originalWriteFileSync;
    assert.equal(failedAdd.ok, false);
    assert.equal(failedAdd.mutation, 'restored');
    assert.match(failedAdd.error || '', /rolled back: injected profile write failure/);
    assertMutationUnchanged(addRoot, addBefore);

    // 2. Refresh rollback restores prior app bytes and deletes newly added app.
    const refreshPackDir = writePack(refreshRoot, 'demo', [], { skill: true });
    writeFixtureApp(refreshPackDir, 'demo', 'polisher', { html: '<!doctype html><title>v1</title>\n' });
    writePackManifestWithApps(refreshPackDir, 'demo', [appName]);
    assert.equal((await addPack(refreshRoot, 'demo')).ok, true);
    const refreshBefore = mutationSnapshot(refreshRoot);
    writeFixtureApp(refreshPackDir, 'demo', 'polisher', { html: '<!doctype html><title>v2</title>\n' });
    const checker = writeFixtureApp(refreshPackDir, 'demo', 'checker');
    writePackManifestWithApps(refreshPackDir, 'demo', [checker, appName]);
    fs.writeFileSync = failProfileWrite;
    const failedRefresh = await refreshPack(refreshRoot, 'demo', { fetch: false });
    fs.writeFileSync = originalWriteFileSync;
    assert.equal(failedRefresh.ok, false);
    assert.equal(failedRefresh.mutation, 'restored');
    assert.match(failedRefresh.error || '', /rolled back: injected profile write failure/);
    assertMutationUnchanged(refreshRoot, refreshBefore);

    // 3. Remove rollback restores deleted mini-app directory and profile.
    const removePackDir = writePack(removeRoot, 'demo', [], { skill: true });
    writeFixtureApp(removePackDir, 'demo', 'polisher', { html: '<!doctype html><title>keep</title>\n' });
    writePackManifestWithApps(removePackDir, 'demo', [appName]);
    assert.equal((await addPack(removeRoot, 'demo')).ok, true);
    const removeBefore = mutationSnapshot(removeRoot);
    fs.writeFileSync = failProfileWrite;
    const failedRemove = cmdRemove({ root: removeRoot, name: 'demo' });
    fs.writeFileSync = originalWriteFileSync;
    assert.equal(failedRemove.ok, false);
    assert.equal(failedRemove.mutation, 'restored');
    assert.match(failedRemove.error || '', /rolled back: injected profile write failure/);
    assertMutationUnchanged(removeRoot, removeBefore);
  } finally {
    fs.writeFileSync = originalWriteFileSync;
    cleanup(addRoot);
    cleanup(refreshRoot);
    cleanup(removeRoot);
  }
});

test('103 T002 pack mini-apps: rejects provides.apps mismatch, foreign/missing routes, --force overwrite, and leaves zero-app packs unchanged', async () => {
  const root = createRoot();
  const stages = trackStageDirectories();
  try {
    /** @param {string} label @param {string} pack @param {RegExp} pattern */
    const assertPreStageRefusal = async (label, pack, pattern) => {
      const countBefore = stages.directories.length;
      const before = mutationSnapshot(root);
      const res = await addPack(root, pack);
      assert.equal(res.ok, false, label);
      assert.equal(res.mutation, 'none', label);
      assert.match(res.error || '', pattern, label);
      assert.equal(stages.directories.length, countBefore, `${label}: must fail before creating stageRoot`);
      assertMutationUnchanged(root, before);
    };

    // 1. apps/ directory present, pack.md omits provides.apps.
    const missingDecl = writePack(root, 'nodecl', [], { skill: true });
    writeFixtureApp(missingDecl, 'nodecl', 'polisher');
    await assertPreStageRefusal('missing provides.apps', 'nodecl', /provides\.apps mismatch.*missing from pack\.md provides\.apps/);

    // 2. pack.md declares app absent from apps/.
    const missingDir = writePack(root, 'nodir', [], { skill: true });
    writePackManifestWithApps(missingDir, 'nodir', ['dude-pack-nodir-ghost']);
    await assertPreStageRefusal('missing apps/ dir', 'nodir', /provides\.apps mismatch.*missing from apps\//);

    // 3. Malformed scalar provides.apps.
    const badScalar = writePack(root, 'scalar', [], { skill: true });
    writeFixtureApp(badScalar, 'scalar', 'polisher');
    writePackManifestWithApps(badScalar, 'scalar', 'dude-pack-scalar-polisher');
    await assertPreStageRefusal('scalar provides.apps', 'scalar', /invalid provides\.apps.*must be a list/);

    // 4. Foreign-pack route rejected before staging.
    const foreign = writePack(root, 'foreign', [], { skill: true });
    const foreignApp = writeFixtureApp(foreign, 'foreign', 'polisher', {
      manifest: fixtureAppManifest('foreign', 'polisher', {
        routes: [{ kind: 'skill', name: 'dude-pack-other-helper' }],
      }),
    });
    writePackManifestWithApps(foreign, 'foreign', [foreignApp]);
    await assertPreStageRefusal('foreign-pack route', 'foreign', /does not belong to owning pack 'foreign'/);

    // 5. Missing pack-owned skill route, missing pack-owned agent route, and wrong route kind.
    const missSkill = writePack(root, 'mskill', [], { skill: true });
    const missSkillApp = writeFixtureApp(missSkill, 'mskill', 'polisher', {
      manifest: fixtureAppManifest('mskill', 'polisher', {
        routes: [{ kind: 'skill', name: 'dude-pack-mskill-absent' }],
      }),
    });
    writePackManifestWithApps(missSkill, 'mskill', [missSkillApp]);
    await assertPreStageRefusal('missing pack skill route', 'mskill', /pack-owned skill route "dude-pack-mskill-absent" that is not shipped/);

    const missAgent = writePack(root, 'magent', [packAgent('magent', 'worker', { name: 'Worker' })], { skill: true });
    const missAgentApp = writeFixtureApp(missAgent, 'magent', 'polisher', {
      manifest: fixtureAppManifest('magent', 'polisher', {
        routes: [{ kind: 'agent', name: 'dude-pack-magent-absent' }],
      }),
    });
    writePackManifestWithApps(missAgent, 'magent', [missAgentApp]);
    await assertPreStageRefusal('missing pack agent route', 'magent', /pack-owned agent route "dude-pack-magent-absent" that is not shipped/);

    const wrongKind = writePack(root, 'wkind', [packAgent('wkind', 'worker', { name: 'Worker' })], { skill: false });
    const wrongKindApp = writeFixtureApp(wrongKind, 'wkind', 'polisher', {
      manifest: fixtureAppManifest('wkind', 'polisher', {
        routes: [{ kind: 'skill', name: 'dude-pack-wkind-worker' }],
      }),
    });
    writePackManifestWithApps(wrongKind, 'wkind', [wrongKindApp]);
    await assertPreStageRefusal('wrong route kind', 'wkind', /pack-owned skill route "dude-pack-wkind-worker" that is not shipped/);

    // 6. Regular file directly under apps/ and out-of-namespace app directory.
    const flatFile = writePack(root, 'flatfile', [], { skill: true });
    fs.mkdirSync(path.join(flatFile, 'apps'), { recursive: true });
    fs.writeFileSync(path.join(flatFile, 'apps', 'dude-pack-flatfile-app'), 'not a dir\n');
    await assertPreStageRefusal('regular file under apps/', 'flatfile', /pack app must be a regular directory/);

    const badNs = writePack(root, 'badns', [], { skill: true });
    fs.mkdirSync(path.join(badNs, 'apps', 'other-app'), { recursive: true });
    await assertPreStageRefusal('out-of-namespace app dir', 'badns', /outside the approved namespace/);

    // 7. --force refuses overwriting an existing .github/apps destination and writes nothing.
    const protectedApp = writePack(root, 'guarded', [packAgent('guarded', 'worker', { name: 'Guarded' })], { skill: true });
    const guardedApp = writeFixtureApp(protectedApp, 'guarded', 'polisher');
    writePackManifestWithApps(protectedApp, 'guarded', [guardedApp]);
    const occupiedDir = path.join(root, '.github', 'apps', guardedApp);
    fs.mkdirSync(occupiedDir, { recursive: true });
    fs.writeFileSync(path.join(occupiedDir, 'keep.txt'), 'preexisting\n');
    const forced = await cmdAdd({ root, name: 'guarded', force: true, fetch: false });
    assert.equal(forced.ok, false);
    assert.equal(forced.mutation, 'none');
    assert.match(forced.error || '', /already exists as a core, project, or foreign artifact/);
    assert.equal(fs.readFileSync(path.join(occupiedDir, 'keep.txt'), 'utf8'), 'preexisting\n');
    assert.equal(exists(path.join(root, '.github', 'agents', 'dude-pack-guarded-worker.agent.md')), false);
    fs.rmSync(path.join(root, '.github', 'apps'), { recursive: true, force: true });

    // 8. Zero-app packs remain completely unchanged and never create .github/apps.
    writePack(root, 'plain', [packAgent('plain', 'worker', { name: 'Plain' })], { skill: true });
    const plainAdded = await addPack(root, 'plain');
    assert.equal(plainAdded.ok, true, plainAdded.error);
    assert.equal(exists(path.join(root, '.github', 'apps')), false);
    assert.equal((await refreshPack(root, 'plain', { fetch: false })).ok, true);
    assert.equal(cmdRemove({ root, name: 'plain' }).ok, true);
    assert.equal(exists(path.join(root, '.github', 'apps')), false);
    assertNoSurvivingStageDirectories(stages.directories);
  } finally {
    stages.restore();
    cleanup(root);
  }
});

test('103 T002 pack mini-apps: symlinks in apps/ or inside an app directory are refused before staging', { skip: process.platform === 'win32' }, async () => {
  const root = createRoot();
  const stages = trackStageDirectories();
  try {
    const decoy = path.join(root, 'outside.js');
    fs.writeFileSync(decoy, 'export const leaked = true;\n');

    // Symlinked file inside app directory.
    const innerLinkPack = writePack(root, 'innerlink', [], { skill: true });
    const innerApp = writeFixtureApp(innerLinkPack, 'innerlink', 'polisher');
    writePackManifestWithApps(innerLinkPack, 'innerlink', [innerApp]);
    fs.symlinkSync(decoy, path.join(innerLinkPack, 'apps', innerApp, 'evil.js'));
    const countBeforeInner = stages.directories.length;
    const innerRes = await addPack(root, 'innerlink');
    assert.equal(innerRes.ok, false);
    assert.equal(innerRes.mutation, 'none');
    assert.match(innerRes.error || '', /symbolic link/i);
    assert.equal(stages.directories.length, countBeforeInner, 'inner symlink must fail before stageRoot creation');

    // Symlinked app directory itself under apps/.
    const realTargetDir = path.join(root, 'external-app');
    fs.mkdirSync(realTargetDir, { recursive: true });
    fs.writeFileSync(path.join(realTargetDir, 'app.json'), JSON.stringify(fixtureAppManifest('dirlink', 'polisher')));
    fs.writeFileSync(path.join(realTargetDir, 'index.html'), '<!doctype html>\n');
    const dirLinkPack = writePack(root, 'dirlink', [], { skill: true });
    fs.mkdirSync(path.join(dirLinkPack, 'apps'), { recursive: true });
    fs.symlinkSync(realTargetDir, path.join(dirLinkPack, 'apps', 'dude-pack-dirlink-polisher'));
    writePackManifestWithApps(dirLinkPack, 'dirlink', ['dude-pack-dirlink-polisher']);
    const countBeforeDir = stages.directories.length;
    const dirRes = await addPack(root, 'dirlink');
    assert.equal(dirRes.ok, false);
    assert.equal(dirRes.mutation, 'none');
    assert.match(dirRes.error || '', /must be a regular directory/);
    assert.equal(stages.directories.length, countBeforeDir, 'app dir symlink must fail before stageRoot creation');
  } finally {
    stages.restore();
    cleanup(root);
  }
});

test('104 T001 add --no-apps, refresh opt-out preservation, and app-only pack refusal', async () => {
  const root = createRoot();
  const stages = trackStageDirectories();
  try {
    // 1. Mixed pack with mini-app: preview reports availableApps/includeApps; non-app pack omits them.
    const mixedDir = writePack(root, 'mixed', [packAgent('mixed', 'worker', { name: 'Mixed Worker' })], {
      skill: true,
      instruction: true,
      prompt: true,
    });
    const appDirName = writeFixtureApp(mixedDir, 'mixed', 'polisher');
    writePackManifestWithApps(mixedDir, 'mixed', [appDirName]);
    writePack(root, 'plain', [packAgent('plain', 'worker', { name: 'Plain' })], { skill: true });

    const plainPreview = await cmdPreviewAdd({ root, name: 'plain', fetch: false });
    assert.equal(plainPreview.ok, true, plainPreview.error);
    assert.equal('availableApps' in plainPreview.result, false);
    assert.equal('includeApps' in plainPreview.result, false);

    const withAppPreview = await cmdPreviewAdd({ root, name: 'mixed', fetch: false });
    assert.equal(withAppPreview.ok, true, withAppPreview.error);
    assert.equal(withAppPreview.result.includeApps, true);
    assert.deepEqual(withAppPreview.result.availableApps, [{ dirName: appDirName, name: 'mixed polisher' }]);
    assert.ok(withAppPreview.result.files.includes(`.github/apps/${appDirName}`));

    const noAppPreview = await cmdPreviewAdd({ root, name: 'mixed', fetch: false, includeApps: false });
    assert.equal(noAppPreview.ok, true, noAppPreview.error);
    assert.equal(noAppPreview.result.includeApps, false);
    assert.deepEqual(noAppPreview.result.availableApps, [{ dirName: appDirName, name: 'mixed polisher' }]);
    assert.equal(noAppPreview.result.files.some((f) => f.startsWith('.github/apps/')), false);
    assert.equal(noAppPreview.result.items.some((it) => it.kind === 'App'), false);

    // 2. CLI --no-apps refused on unsupported commands with exit 1.
    for (const cmdArgs of [
      ['remove', 'mixed', '--no-apps'],
      ['refresh', 'mixed', '--no-apps'],
      ['add-app', 'mixed', '--no-apps'],
      ['remove-app', 'mixed', '--no-apps'],
      ['list', '--no-apps'],
      ['status', '--no-apps'],
      ['verify', '--no-apps'],
    ]) {
      const bad = runCompose(root, ...cmdArgs);
      assert.equal(bad.status, 1, cmdArgs.join(' '));
      assert.match(bad.stderr, /--no-apps is only supported by add/);
    }

    // 3. CLI add --no-apps installs only non-app files, creates zero .github/apps, records exclude_apps: true.
    const cliAdd = runCompose(root, 'add', 'mixed', '--no-apps', '--no-fetch', '--json');
    assert.equal(cliAdd.status, 0, cliAdd.stderr);
    const cliAddJson = JSON.parse(cliAdd.stdout);
    assert.equal(cliAddJson.ok, true);
    assert.equal(exists(path.join(root, '.github', 'apps')), false);
    const entryAfterAdd = readProfile(root).installed.mixed;
    assert.equal(entryAfterAdd.exclude_apps, true);
    assert.equal(entryAfterAdd.files.some((f) => f.startsWith('.github/apps/')), false);

    // 4. Plain refresh preserves exclude_apps: true and never projects the excluded mini-app.
    const refreshPreview = await cmdPreviewRefresh({ root, name: 'mixed', fetch: false });
    assert.equal(refreshPreview.ok, true, refreshPreview.error);
    assert.deepEqual(Object.keys(refreshPreview.result).sort(), ['added', 'files', 'previewed', 'removed', 'replaced', 'source']);
    assert.equal(refreshPreview.result.files.some((f) => f.startsWith('.github/apps/')), false);

    const refreshed = await cmdRefresh({ root, name: 'mixed', fetch: false });
    assert.equal(refreshed.ok, true, refreshed.error);
    assert.equal(exists(path.join(root, '.github', 'apps')), false);
    assert.equal(readProfile(root).installed.mixed.exclude_apps, true);

    // 5. App-only pack refuses --no-apps before creating stageRoot.
    const appOnlyDir = writePack(root, 'apponly', [], { skill: false });
    const onlyAppName = writeFixtureApp(appOnlyDir, 'apponly', 'solo', {
      manifest: fixtureAppManifest('apponly', 'solo', {
        routes: [{ kind: 'agent', name: 'dude' }],
      }),
    });
    writePackManifestWithApps(appOnlyDir, 'apponly', [onlyAppName]);
    const stagesBefore = stages.directories.length;
    const before = mutationSnapshot(root);
    const refused = await cmdAdd({ root, name: 'apponly', force: false, fetch: false, includeApps: false });
    assert.equal(refused.ok, false);
    assert.equal(refused.mutation, 'none');
    assert.match(refused.error || '', /ships only mini-app\(s\); excluding apps leaves no installable artifacts/);
    assert.equal(stages.directories.length, stagesBefore, 'app-only exclusion must fail before creating stageRoot');
    assertMutationUnchanged(root, before);
  } finally {
    stages.restore();
    cleanup(root);
  }
});

test('104 T001 explicit add-app and remove-app transactions leave customized non-app files untouched, enforce preconditions, and roll back cleanly', async () => {
  const root = createRoot();
  const stages = trackStageDirectories();
  const originalWriteFileSync = fs.writeFileSync;
  const failProfileWrite = (file, ...rest) => {
    if (typeof file === 'string' && path.basename(file).startsWith('profile.md.tmp-')) {
      throw new Error('injected profile write failure');
    }
    return originalWriteFileSync(file, ...rest);
  };
  try {
    const demoDir = writePack(root, 'demo', [packAgent('demo', 'worker', { name: 'Demo Worker' })], {
      skill: true,
      instruction: true,
      prompt: true,
    });
    const appDirName = writeFixtureApp(demoDir, 'demo', 'polisher');
    const appRel = `.github/apps/${appDirName}`;
    writePackManifestWithApps(demoDir, 'demo', [appDirName]);
    writePack(root, 'noapp', [packAgent('noapp', 'worker', { name: 'NoApp' })], { skill: true });

    // Refuses add-app and remove-app for uninstalled pack.
    assert.equal((await cmdPreviewAddApp({ root, name: 'demo', fetch: false })).ok, false);
    assert.equal((await cmdAddApp({ root, name: 'demo', fetch: false })).ok, false);
    assert.equal(cmdPreviewRemoveApp({ root, name: 'demo' }).ok, false);
    assert.equal(cmdRemoveApp({ root, name: 'demo' }).ok, false);

    // Install demo skills/agents/instructions/prompts only (--no-apps) and customize EVERY non-app file.
    assert.equal((await cmdAdd({ root, name: 'demo', force: false, fetch: false, includeApps: false })).ok, true);
    assert.equal((await cmdAdd({ root, name: 'noapp', force: false, fetch: false })).ok, true);
    const originalSource = structuredClone(readProfile(root).installed.demo.source);

    const customSkillAbs = path.join(root, '.github', 'skills', 'dude-pack-demo-helper', 'SKILL.md');
    const customAgentAbs = path.join(root, '.github', 'agents', 'dude-pack-demo-worker.agent.md');
    const customInstrAbs = path.join(root, '.github', 'instructions', 'dude-pack-demo-guide.instructions.md');
    const customPromptAbs = path.join(root, '.github', 'prompts', 'dude-pack-demo-ask.prompt.md');
    const customSkillBytes = '---\nname: dude-pack-demo-helper\ndescription: "User-edited skill"\n---\n# CUSTOM SKILL\n';
    const customAgentBytes = '<!-- USER CUSTOMIZED AGENT -->\n' + fs.readFileSync(customAgentAbs, 'utf8');
    const customInstrBytes = '# USER CUSTOMIZED INSTRUCTION\n';
    const customPromptBytes = '# USER CUSTOMIZED PROMPT\n';
    fs.writeFileSync(customSkillAbs, customSkillBytes);
    fs.writeFileSync(customAgentAbs, customAgentBytes);
    fs.writeFileSync(customInstrAbs, customInstrBytes);
    fs.writeFileSync(customPromptAbs, customPromptBytes);

    // Pack declaring no apps is refused by add-app and remove-app.
    assert.match((await cmdAddApp({ root, name: 'noapp', fetch: false })).error || '', /declares no mini-app/);
    assert.match(cmdRemoveApp({ root, name: 'noapp' }).error || '', /has no installed mini-app/);

    // Missing live pack-owned route refuses add-app before writing.
    fs.unlinkSync(customSkillAbs);
    const missingRouteRes = await cmdAddApp({ root, name: 'demo', fetch: false });
    assert.equal(missingRouteRes.ok, false);
    assert.equal(missingRouteRes.mutation, 'none');
    assert.match(missingRouteRes.error || '', /requires live skill route "dude-pack-demo-helper"/);
    fs.writeFileSync(customSkillAbs, customSkillBytes);

    // Symlinked live pack-owned route refuses add-app before writing (POSIX).
    if (process.platform !== 'win32') {
      const outside = path.join(root, 'outside-skill.md');
      fs.writeFileSync(outside, '# external\n');
      fs.unlinkSync(customSkillAbs);
      fs.symlinkSync(outside, customSkillAbs);
      const symRouteRes = await cmdAddApp({ root, name: 'demo', fetch: false });
      assert.equal(symRouteRes.ok, false);
      assert.match(symRouteRes.error || '', /requires live skill route "dude-pack-demo-helper"/);
      fs.unlinkSync(customSkillAbs);
      fs.unlinkSync(outside);
      fs.writeFileSync(customSkillAbs, customSkillBytes);
    }

    // add-app --dry-run previews ONLY the app path and writes nothing.
    const beforeAddAppPreview = mutationSnapshot(root);
    const addAppPreview = await cmdPreviewAddApp({ root, name: 'demo', fetch: false });
    assert.equal(addAppPreview.ok, true, addAppPreview.error);
    assert.deepEqual(addAppPreview.result.items, [{ kind: 'App', name: appDirName }]);
    assert.deepEqual(addAppPreview.result.files, [appRel]);
    assert.deepEqual(addAppPreview.result.conflicts, []);
    assertMutationUnchanged(root, beforeAddAppPreview);

    // add-app rollback restores empty created .github/apps and prior profile on failure.
    const beforeFailedAddApp = mutationSnapshot(root);
    fs.writeFileSync = failProfileWrite;
    const failedAddApp = await cmdAddApp({ root, name: 'demo', fetch: false });
    fs.writeFileSync = originalWriteFileSync;
    assert.equal(failedAddApp.ok, false);
    assert.equal(failedAddApp.mutation, 'restored');
    assertMutationUnchanged(root, beforeFailedAddApp);

    // Real CLI add-app copies ONLY .github/apps/dude-pack-demo-*, leaves every non-app file byte-for-byte identical,
    // preserves entry.source, and clears exclude_apps.
    const cliAddApp = runCompose(root, 'add-app', 'demo', '--no-fetch', '--json');
    assert.equal(cliAddApp.status, 0, cliAddApp.stderr);
    const cliAddAppJson = JSON.parse(cliAddApp.stdout);
    assert.equal(cliAddAppJson.ok, true);
    assert.deepEqual(cliAddAppJson.files, [appRel]);
    assert.equal(exists(path.join(root, '.github', 'apps', appDirName, 'index.html')), true);
    assert.equal(fs.readFileSync(customSkillAbs, 'utf8'), customSkillBytes);
    assert.equal(fs.readFileSync(customAgentAbs, 'utf8'), customAgentBytes);
    assert.equal(fs.readFileSync(customInstrAbs, 'utf8'), customInstrBytes);
    assert.equal(fs.readFileSync(customPromptAbs, 'utf8'), customPromptBytes);
    const profileAfterAddApp = readProfile(root).installed.demo;
    assert.deepEqual(profileAfterAddApp.source, originalSource);
    assert.equal('exclude_apps' in profileAfterAddApp, false);
    assert.ok(profileAfterAddApp.files.includes(appRel));

    // Re-running add-app reports alreadyInstalled; preview refuses as already installed.
    const alreadyPreview = await cmdPreviewAddApp({ root, name: 'demo', fetch: false });
    assert.equal(alreadyPreview.ok, false);
    assert.match(alreadyPreview.error || '', /already installed/);
    const alreadyApply = await cmdAddApp({ root, name: 'demo', fetch: false });
    assert.equal(alreadyApply.ok, true);
    assert.equal(alreadyApply.result.alreadyInstalled, true);

    // remove-app --dry-run previews ONLY the app path and deletes nothing.
    const beforeRemoveAppPreview = mutationSnapshot(root);
    const removeAppPreview = cmdPreviewRemoveApp({ root, name: 'demo' });
    assert.equal(removeAppPreview.ok, true, removeAppPreview.error);
    assert.deepEqual(removeAppPreview.result, { files: [appRel] });
    assertMutationUnchanged(root, beforeRemoveAppPreview);

    // remove-app rollback restores deleted app directory and profile on failure.
    const beforeFailedRemoveApp = mutationSnapshot(root);
    fs.writeFileSync = failProfileWrite;
    const failedRemoveApp = cmdRemoveApp({ root, name: 'demo' });
    fs.writeFileSync = originalWriteFileSync;
    assert.equal(failedRemoveApp.ok, false);
    assert.equal(failedRemoveApp.mutation, 'restored');
    assertMutationUnchanged(root, beforeFailedRemoveApp);

    // Real CLI remove-app deletes ONLY .github/apps/dude-pack-demo-*, sets exclude_apps: true,
    // preserves entry.source, and leaves every customized non-app file byte-for-byte identical.
    const cliRemoveApp = runCompose(root, 'remove-app', 'demo', '--json');
    assert.equal(cliRemoveApp.status, 0, cliRemoveApp.stderr);
    const cliRemoveAppJson = JSON.parse(cliRemoveApp.stdout);
    assert.equal(cliRemoveAppJson.ok, true);
    assert.deepEqual(cliRemoveAppJson.files, [appRel]);
    assert.equal(exists(path.join(root, '.github', 'apps', appDirName)), false);
    assert.equal(fs.readFileSync(customSkillAbs, 'utf8'), customSkillBytes);
    assert.equal(fs.readFileSync(customAgentAbs, 'utf8'), customAgentBytes);
    assert.equal(fs.readFileSync(customInstrAbs, 'utf8'), customInstrBytes);
    assert.equal(fs.readFileSync(customPromptAbs, 'utf8'), customPromptBytes);
    const profileAfterRemoveApp = readProfile(root).installed.demo;
    assert.deepEqual(profileAfterRemoveApp.source, originalSource);
    assert.equal(profileAfterRemoveApp.exclude_apps, true);
    assert.equal(profileAfterRemoveApp.files.includes(appRel), false);

    // App-only pack refuses remove-app before writing.
    const appOnlyDir = writePack(root, 'solo', [], { skill: false });
    const soloAppName = writeFixtureApp(appOnlyDir, 'solo', 'only', {
      manifest: fixtureAppManifest('solo', 'only', {
        routes: [{ kind: 'agent', name: 'dude' }],
      }),
    });
    writePackManifestWithApps(appOnlyDir, 'solo', [soloAppName]);
    assert.equal((await cmdAdd({ root, name: 'solo', force: false, fetch: false })).ok, true);
    const beforeSoloRefusal = mutationSnapshot(root);
    const soloRefusal = cmdRemoveApp({ root, name: 'solo' });
    assert.equal(soloRefusal.ok, false);
    assert.equal(soloRefusal.mutation, 'none');
    assert.match(soloRefusal.error || '', /ships only mini-app\(s\); use "remove" to uninstall the pack/);
    assertMutationUnchanged(root, beforeSoloRefusal);

    assertNoSurvivingStageDirectories(stages.directories);
  } finally {
    fs.writeFileSync = originalWriteFileSync;
    stages.restore();
    cleanup(root);
  }
});

test('117 T001 declarative mini-apps: add, iframe-to-declarative refresh cleanup, add-app/remove-app, verify, and invalid refusal', async () => {
  const root = createRoot();
  const stages = trackStageDirectories();
  const refreshes = trackRefreshDirectories();
  const originalWriteFileSync = fs.writeFileSync;
  try {
    const declSurfaceJson = (surfaceId) => `${JSON.stringify([
      {
        version: '1.0',
        createSurface: {
          surfaceId,
          catalogId: 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
          components: [
            { id: 'root', component: 'Column', children: ['drop', 'diff', 'copy'] },
            { id: 'drop', component: 'FileDropZone', '@catalogId': 'dude:mini-app', value: { '@path': '/draft/files' } },
            { id: 'diff', component: 'DiffViewer', '@catalogId': 'dude:mini-app', before: { '@path': '/before' }, after: { '@path': '/after' } },
            { id: 'copy', component: 'CopyAction', '@catalogId': 'dude:mini-app', label: 'Copy', content: { '@path': '/after' } },
          ],
          dataModel: { draft: { files: [] }, before: '', after: '' },
        },
      },
    ], null, 2)}\n`;

    // Seed minimal core lint baseline so cmdVerify runs dude-lint cleanly.
    fs.writeFileSync(
      packagedPath(root, 'SKILL.md'),
      '---\nname: dude-engine\ndescription: "fixture engine"\n---\n# Engine\n',
    );
    fs.writeFileSync(
      path.join(root, '.github', 'agents', 'dude.agent.md'),
      '---\nname: dude\ndescription: "Core coordinator"\n---\n# Dude\n',
    );
    writeManifestSource(root, 'https://example.invalid/dude', 'main');

    // 1. Seed pack `demo` with a legacy iframe app (`index.html`, `styles.css`, `app.mjs`) and install it.
    const demoPackDir = writePack(root, 'demo', []);
    const appDirName = writeFixtureApp(demoPackDir, 'demo', 'polisher', {
      assets: {
        'styles.css': 'body { margin: 0; }\n',
        'app.mjs': 'export const legacy = true;\n',
      },
    });
    writePackManifestWithApps(demoPackDir, 'demo', [appDirName]);
    const installed = await cmdAdd({ root, name: 'demo', force: false, fetch: false });
    assert.equal(installed.ok, true, installed.error);
    const destAppAbs = path.join(root, '.github', 'apps', appDirName);
    assert.equal(exists(path.join(destAppAbs, 'index.html')), true);
    assert.equal(exists(path.join(destAppAbs, 'styles.css')), true);
    assert.equal(exists(path.join(destAppAbs, 'app.mjs')), true);

    // 2. Migrate source `demo` app from iframe -> declarative (zero HTML/CSS/JS!) and run `refresh`.
    const declManifest = fixtureAppManifest('demo', 'polisher', {
      kind: 'declarative',
      surface: 'surface.json',
    });
    delete declManifest.entry;
    writeFixtureApp(demoPackDir, 'demo', 'polisher', {
      manifest: declManifest,
      html: '',
      assets: { 'surface.json': declSurfaceJson('demo:polisher') },
    });

    const refreshed = await cmdRefresh({ root, name: 'demo', fetch: false });
    assert.equal(refreshed.ok, true, refreshed.error);
    assert.equal(exists(path.join(destAppAbs, 'app.json')), true);
    assert.equal(exists(path.join(destAppAbs, 'surface.json')), true);
    assert.equal(exists(path.join(destAppAbs, 'index.html')), false, 'refresh must remove obsolete iframe index.html');
    assert.equal(exists(path.join(destAppAbs, 'styles.css')), false, 'refresh must remove obsolete iframe styles.css');
    assert.equal(exists(path.join(destAppAbs, 'app.mjs')), false, 'refresh must remove obsolete iframe app.mjs');

    // 3. remove-app + add-app work cleanly on declarative apps without touching non-app skills.
    const skillPath = path.join(root, '.github', 'skills', 'dude-pack-demo-helper', 'SKILL.md');
    const customSkill = `${fs.readFileSync(skillPath, 'utf8')}\n<!-- owner custom edit -->\n`;
    fs.writeFileSync(skillPath, customSkill, 'utf8');
    assert.equal(cmdRemoveApp({ root, name: 'demo' }).ok, true);
    assert.equal(exists(destAppAbs), false);
    const readded = await cmdAddApp({ root, name: 'demo', fetch: false });
    assert.equal(readded.ok, true, readded.error);
    assert.equal(exists(path.join(destAppAbs, 'surface.json')), true);
    assert.equal(fs.readFileSync(skillPath, 'utf8'), customSkill, 'add-app must preserve customized skill bytes');

    // 4. Remove `demo` cleanly, then verify passes on the declarative pack (0 failures, 0 leftovers).
    assert.equal(cmdRemove({ root, name: 'demo' }).ok, true);
    const verified = await cmdVerify({ root, library: path.join(root, 'packs') });
    assert.equal(verified.ok, true, JSON.stringify(verified));
    const demoVerify = verified.result.verified.find((v) => v.name === 'demo');
    assert.ok(demoVerify);
    assert.equal(demoVerify.failures, 0);
    assert.equal(demoVerify.leftovers, 0);

    // 5. Invalid declarative pack (stray .js asset) is refused BEFORE staging/writing!
    const badPackDir = writePack(root, 'baddecl', []);
    const badManifest = fixtureAppManifest('baddecl', 'tool', {
      kind: 'declarative',
      surface: 'surface.json',
    });
    delete badManifest.entry;
    const badAppName = writeFixtureApp(badPackDir, 'baddecl', 'tool', {
      manifest: badManifest,
      html: '',
      assets: {
        'surface.json': declSurfaceJson('baddecl:tool'),
        'stray.js': 'console.log("nope");\n',
      },
    });
    writePackManifestWithApps(badPackDir, 'baddecl', [badAppName]);
    const beforeBadAdd = mutationSnapshot(root);
    const badAdd = await cmdAdd({ root, name: 'baddecl', force: false, fetch: false });
    assert.equal(badAdd.ok, false);
    assert.equal(badAdd.mutation, 'none');
    assert.match(badAdd.error || '', /forbidden in declarative mini-apps/i);
    assertMutationUnchanged(root, beforeBadAdd);

    assertNoSurvivingStageDirectories(stages.directories);
    assertNoSurvivingStageDirectories(refreshes.directories);
  } finally {
    fs.writeFileSync = originalWriteFileSync;
    stages.restore();
    refreshes.restore();
    cleanup(root);
  }
});
