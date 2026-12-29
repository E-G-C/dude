// @ts-check
/**
 * Tests for scripts/build-release.mjs — the release bundler that stages the
 * deployable core bundle (core-tier minus tests + seeds) from this repo.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  isReleaseFile,
  seedManifest,
  parseManifestDocument,
  buildRelease,
  listCoreSourceFiles,
  listCoreOutputs,
  parseArgs,
  PROFILE_STUB,
  PROJECT_STUB,
} from './build-release.mjs';
import { loadAgentModelConfig } from '../src/skills/dude-engine/lib/agent-model-map.mjs';
import {
  copilotAgentPath,
  parseAgentSource,
  renderCopilotAgent,
} from '../src/skills/dude-engine/lib/agent-projection.mjs';
import { renderDevelopmentBaseRelease } from '../src/skills/dude-engine/lib/development-base-release.mjs';
import { DEFAULT_PACKS_PATH } from '../src/skills/dude-engine/lib/pack-catalog.mjs';
import { buildDev } from './build-dev.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const PRE_FEATURE_UPGRADE_REVISION = '4cd37d635fb6d446cfd1c52dedda47b775607dea';
// The last upgrade engine on the default branch before the optional
// development base release record existed.
const PRE_BASE_RELEASE_UPGRADE_REVISION = 'fea6efd4f187b44976a9634b8b9538928dcd03bb';
// v1.14.0. Engines through v1.12.0 validate the upstream manifest themselves
// and refuse a field they do not know, such as packs_path. From v1.13.0 an
// installed engine reads only the local manifest and hands the target's to the
// target release's own staging, so an older install pins v1.14.0 first.
const STAGED_UPGRADE_REVISION = '2a09474f25a9470076232fe23b22c58468256218';
/** What an installed engine from before staged upgrades runs. */
const PRE_STAGING_ENGINE = Object.freeze({
  marker: /enumerateCorePaths/,
  files: Object.freeze([
    'src/skills/dude-bundle-upgrade/upgrade.mjs',
    'src/skills/dude-bundle-upgrade/SKILL.md',
    'src/skills/dude-engine/lib/ownership.mjs',
    'src/skills/dude-engine/lib/release-channel.mjs',
    'src/skills/dude-engine/lib/workspace-paths.mjs',
  ]),
});
/** What the v1.14.0 installed engine runs to prepare and apply through its target's staging. */
const STAGING_ENGINE = Object.freeze({
  marker: /^export const UPGRADE_STAGING_CONTRACT = 1;$/m,
  files: Object.freeze([
    'src/skills/dude-bundle-upgrade/upgrade.mjs',
    'src/skills/dude-bundle-upgrade/SKILL.md',
    'src/skills/dude-bundle-upgrade/lib/release-source.mjs',
    'src/skills/dude-engine/lib/development-base-release.mjs',
    'src/skills/dude-engine/lib/ownership.mjs',
    'src/skills/dude-engine/lib/profile.mjs',
    'src/skills/dude-engine/lib/release-channel.mjs',
    'src/skills/dude-engine/lib/workspace-paths.mjs',
  ]),
});
const UPGRADE_LOG_PATH = '.dude/metadata/upgrade-log.md';
const BASE_RELEASE_PATH = '.dude/metadata/development-base-release.md';
const MANIFEST_DOCUMENT = '# Bundle Manifest\n\n```json\n{\n  "source_repo": "owner/repo",\n  "source_ref": "main",\n  "installed_ref": "main"\n}\n```\n';
const MODEL_CONFIG = Buffer.from([
  '{',
  '  "provenance": "Fixture model mapping observed on 2026-08-10.",',
  '  "classes": {',
  '    "inherit": {},',
  '    "balanced": { "effort": "medium" }',
  '  },',
  '  "targets": {',
  '    "copilot": {',
  '      "emits": ["model"],',
  '      "models": {',
  '        "inherit": null,',
  '        "balanced": "fixture-balanced"',
  '      }',
  '    }',
  '  }',
  '}',
  '',
].join('\r\n'));
const AGENT_SOURCE = '---\n'
  + 'name: "Dude"\n'
  + 'description: "Fixture coordinator."\n'
  + 'tools: ["read", "edit", "search"]\n'
  + 'agents: ["*"]\n'
  + 'user-invocable: true\n'
  + 'model-class: inherit\n'
  + '---\n'
  + '\nFixture coordinator body.\n';
const TEXT_EXTENSIONS = new Set(['.md', '.mjs', '.js', '.json', '.yml', '.yaml']);
const RECOVERY_SOURCE_REL = 'src/skills/dude-work/recovery.mjs';
const RECOVERY_TEST_SOURCE_REL = 'src/skills/dude-work/recovery.test.mjs';
const RECOVERY_DEPLOY_REL = '.github/skills/dude-work/recovery.mjs';
const RECOVERY_TEST_DEPLOY_REL = '.github/skills/dude-work/recovery.test.mjs';
const REVIEW_UI_FILES = Object.freeze([
  'NOTICE.txt',
  'bridge.mjs',
  'capture.mjs',
  'engine.mjs',
  'geometry.mjs',
  'image-editor.mjs',
  'inspector.mjs',
  'panel.mjs',
  'shapes.mjs',
  'styles.css',
]);
const REVIEW_LIB_FILES = Object.freeze([
  'lib/review.mjs',
  'lib/review/browser.mjs',
  'lib/review/data.mjs',
  'lib/review/png.mjs',
]);
/** The delivered A2A surface: wiring, modules, the fixed SDK loader, the lazily imported runtime, and its notice. */
const A2A_RUNTIME_FILES = Object.freeze([
  'extension.mjs',
  'lib/a2a.mjs',
  'lib/a2a-transport.mjs',
  'lib/a2a-verify.mjs',
  'lib/a2a-peer-worker.mjs',
  'lib/a2a-sdk-loader.mjs',
  'lib/a2a-collaboration.mjs',
  'lib/a2a-transcript.mjs',
  'lib/a2a-pairing.mjs',
  'lib/a2a-runtime.mjs',
  'lib/a2a-runtime.mjs.LEGAL.txt',
]);
/** Test, build-only, and maintainer qualification inputs of the A2A runtime; none may ship. */
const A2A_BUILD_ONLY = Object.freeze([
  'src/extensions/dude/a2a.test.mjs',
  'src/extensions/dude/a2a-transport.test.mjs',
  'src/extensions/dude/a2a-verify.test.mjs',
  'src/extensions/dude/a2a-peer-worker.test.mjs',
  'src/extensions/dude/a2a-sdk-loader.test.mjs',
  'src/extensions/dude/a2a-collaboration.test.mjs',
  'src/extensions/dude/a2a-transcript.test.mjs',
  'src/extensions/dude/a2a-collaboration-tls.test.mjs',
  'src/extensions/dude/a2a-pairing.test.mjs',
  'scripts/dude-a2a/.gitignore',
  'scripts/dude-a2a/build.mjs',
  'scripts/dude-a2a/build.test.mjs',
  'scripts/dude-a2a/entry.mjs',
  'scripts/dude-a2a/package-lock.json',
  'scripts/dude-a2a/package.json',
  'scripts/dude-a2a/qualify-collaboration.mjs',
  'scripts/dude-a2a/qualify-collaboration.test.mjs',
  'scripts/dude-a2a/native-collaboration.mjs',
  'scripts/dude-a2a/native-collaboration.test.mjs',
  'scripts/dude-a2a/native-observer.ps1',
  'scripts/dude-a2a/native-observer.test.mjs',
]);
const T007_PROJECTION_PAIRS = [
  ['src/skills/dude-bundle-import/SKILL.md', '.github/skills/dude-bundle-import/SKILL.md'],
  ['src/skills/dude-bundle-import/import.mjs', '.github/skills/dude-bundle-import/import.mjs'],
  ['src/skills/dude-bundle-import/lib/directory-import.mjs', '.github/skills/dude-bundle-import/lib/directory-import.mjs'],
  ['src/skills/dude-bundle-import/lib/directory-risk.mjs', '.github/skills/dude-bundle-import/lib/directory-risk.mjs'],
  ['src/skills/dude-bundle-import/lib/directory-source.mjs', '.github/skills/dude-bundle-import/lib/directory-source.mjs'],
  ['src/skills/dude-lint/lint.mjs', '.github/skills/dude-lint/lint.mjs'],
];
/** Feature 089's advised first capture: the publisher and its optional advice checks. */
const ADVISED_CAPTURE_PAIRS = [
  ['src/skills/dude-feature-definition/publish-first-capture.mjs', '.github/skills/dude-feature-definition/publish-first-capture.mjs'],
  ['src/skills/dude-feature-definition/capture-number-advice.mjs', '.github/skills/dude-feature-definition/capture-number-advice.mjs'],
];
/** Feature 094's co-versioned terminal-work path: driver, runner, adapter, guidance, and cookbook. */
const TERMINAL_WORK_PAIRS = [
  ['src/skills/dude-work/driver.mjs', '.github/skills/dude-work/driver.mjs'],
  ['src/skills/dude-work/host-adapter-runner.mjs', '.github/skills/dude-work/host-adapter-runner.mjs'],
  ['src/skills/dude-work/host-adapter.mjs', '.github/skills/dude-work/host-adapter.mjs'],
  ['src/skills/dude-work/SKILL.md', '.github/skills/dude-work/SKILL.md'],
  ['src/skills/dude-work/COOKBOOK.md', '.github/skills/dude-work/COOKBOOK.md'],
  ['src/skills/dude-work-intake/SKILL.md', '.github/skills/dude-work-intake/SKILL.md'],
  ['src/skills/dude-lightweight-execution/SKILL.md', '.github/skills/dude-lightweight-execution/SKILL.md'],
];

/** @param {string} root @param {string} rel @param {string | Uint8Array} content */
function w(root, rel, content) {
  const absolute = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content);
}

/** @param {string} root @returns {string[]} */
function listRelativeFiles(root) {
  /** @type {string[]} */
  const files = [];
  /** @param {string} directory */
  const scan = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) scan(absolute);
      else if (entry.isFile()) files.push(path.relative(root, absolute).split(path.sep).join('/'));
    }
  };
  scan(root);
  return files.sort();
}

/** @param {string} root @returns {Map<string, Buffer>} */
function snapshotFiles(root) {
  return new Map(listRelativeFiles(root).map((rel) => [rel, fs.readFileSync(path.join(root, ...rel.split('/')))]));
}

/** @param {string} root @param {string} [manifestContent] */
function writeReleaseFixture(root, manifestContent = MANIFEST_DOCUMENT) {
  w(root, 'src/config/agent-models.json', MODEL_CONFIG);
  w(root, 'src/agents/dude.agent.md', AGENT_SOURCE);
  w(root, 'src/skills/dude-lint/lint.mjs', 'export const lint = true;\n');
  w(root, '.dude/metadata/bundle-manifest.md', manifestContent);
}

/** @param {string} sourceRoot @param {string} destinationRoot @param {string} stem */
function assertCopilotProjection(sourceRoot, destinationRoot, stem) {
  const configPath = path.join(sourceRoot, 'src', 'config', 'agent-models.json');
  const config = loadAgentModelConfig(configPath);
  const source = fs.readFileSync(path.join(sourceRoot, 'src', 'agents', `${stem}.agent.md`));
  const expected = renderCopilotAgent(parseAgentSource(source, { stem, config }), config);
  const relPath = copilotAgentPath(stem);
  assert.deepEqual(fs.readFileSync(path.join(destinationRoot, ...relPath.split('/'))), expected, relPath);
}

/** @param {string} root @param {string[]} args */
function git(root, args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}:\n${result.stdout || ''}${result.stderr || ''}`);
  return result;
}

/** @param {string} root @param {string} branch */
function initializeRepository(root, branch) {
  git(root, ['init', '--quiet']);
  git(root, ['config', 'user.name', 'Bootstrap Fixture']);
  git(root, ['config', 'user.email', 'bootstrap@example.invalid']);
  git(root, ['add', '--all']);
  git(root, ['commit', '--quiet', '-m', 'fixture baseline']);
  git(root, ['branch', '-M', branch]);
}

/**
 * Read exact repository-local historical bytes. The fixture executes these
 * bytes; it does not recreate the historic ownership outcome in test code.
 * @param {string} sourcePath
 * @param {string} [revision]
 * @returns {Buffer}
 */
function historicalSource(sourcePath, revision = PRE_FEATURE_UPGRADE_REVISION) {
  const result = spawnSync(
    'git',
    ['show', `${revision}:${sourcePath}`],
    { cwd: repoRoot, encoding: null },
  );
  assert.equal(result.status, 0, `cannot read historical ${sourcePath}: ${String(result.stderr)}`);
  return /** @type {Buffer} */ (result.stdout);
}

/**
 * Install the exact upgrade engine of a historical revision. The fixture
 * executes these bytes; it does not recreate the historic outcome in test code.
 * @param {string} root
 * @param {string} [revision]
 * @param {{ marker: RegExp, files: readonly string[] }} [engine] the engine's kind and the files it runs
 */
function writeHistoricalUpgradeInstall(root, revision = PRE_FEATURE_UPGRADE_REVISION, engine = PRE_STAGING_ENGINE) {
  const upgrade = historicalSource(engine.files[0], revision);
  assert.match(upgrade.toString('utf8'), engine.marker);
  for (const sourcePath of engine.files) {
    w(root, sourcePath.replace(/^src\/skills\//, '.github/skills/'), historicalSource(sourcePath, revision));
  }
}

/** Every file outside Git's own folder, with its bytes. @param {string} root */
function worktreeFiles(root) {
  return new Map([...snapshotFiles(root)].filter(([rel]) => !rel.startsWith('.git/')));
}

/** The fenced fields of a bundle manifest file. @param {string} root */
function manifestFields(root) {
  return parseManifestDocument(fs.readFileSync(path.join(root, '.dude/metadata/bundle-manifest.md')), 'fixture manifest').data;
}

/**
 * An engine from before staged upgrades validates the upstream manifest itself:
 * both its release check and its plan refuse the unknown `packs_path`, name
 * it, and write nothing to the workspace, its Git state, or the plan file.
 * @param {{ workspace: string, candidate: string, ref: string, env: NodeJS.ProcessEnv, planPath: string }} input
 */
function assertHistoricalRefusal({ workspace, candidate, ref, env, planPath }) {
  const engine = path.join(workspace, '.github/skills/dude-bundle-upgrade/upgrade.mjs');
  /** @param {string[]} args */
  const run = (args) => spawnSync(process.execPath, [engine, ...args, '--source', candidate, '--ref', ref], {
    cwd: workspace,
    encoding: 'utf8',
    env,
  });
  const before = worktreeFiles(workspace);
  const head = git(workspace, ['rev-parse', 'HEAD']).stdout;

  const status = run(['status', '--format', 'json']);
  assert.equal(status.status, 40, `${status.stdout}${status.stderr}`);
  const reported = JSON.parse(status.stdout);
  assert.deepEqual([reported.status, reported.detail], ['error', "upstream manifest has unsupported field 'packs_path'"]);
  const planned = run(['plan', '--format', 'json', '--out', planPath]);
  assert.equal(planned.status, 40, `${planned.stdout}${planned.stderr}`);
  assert.match(planned.stderr, /upstream manifest invalid:\n\s+upstream manifest has unsupported field 'packs_path'\n/);
  assert.equal(fs.existsSync(planPath), false, 'no plan was written');
  assert.deepEqual(worktreeFiles(workspace), before, 'the workspace is unchanged');
  assert.equal(git(workspace, ['rev-parse', 'HEAD']).stdout, head);
  assert.equal(git(workspace, ['status', '--porcelain', '--untracked-files=all']).stdout, '');
}

/** @param {string} root */
function writeBootstrapPack(root) {
  w(root, `${DEFAULT_PACKS_PATH}/bootstrap/pack.md`, '---\nname: bootstrap\ndescription: "bootstrap fixture"\n---\n# Bootstrap\n');
  w(
    root,
    `${DEFAULT_PACKS_PATH}/bootstrap/agents/dude-pack-bootstrap-worker.agent.md`,
    '---\n'
      + 'name: "Bootstrap Worker"\n'
      + 'description: "Fixture pack worker."\n'
      + 'tools: ["read", "search"]\n'
      + 'user-invocable: false\n'
      + 'model-class: balanced\n'
      + '---\n'
      + '\nBootstrap fixture body.\n',
  );
}

test('isReleaseFile keeps current core files and excludes dropped, pack, local, and project paths', () => {
  assert.equal(isReleaseFile('.github/agents/dude.agent.md'), true);
  assert.equal(isReleaseFile('.github/skills/dude-engine/config/agent-models.json'), true);
  assert.equal(isReleaseFile('.github/skills/dude-lint/lint.mjs'), true);
  assert.equal(isReleaseFile('.github/instructions/dude.instructions.md'), true);
  assert.equal(isReleaseFile('.github/skills/dude-lint/lint.test.mjs'), false);
  assert.equal(isReleaseFile('.claude/agents/dude.md'), false);
  assert.equal(isReleaseFile('.github/agents-sdk/dude.agent.json'), false);
  assert.equal(isReleaseFile('.github/config/agent-models.json'), false);
  assert.equal(isReleaseFile('.github/agents/dude-pack-beads-workflow.agent.md'), false);
  assert.equal(isReleaseFile('.github/apps/dude-pack-writing-prose-polisher/app.json'), false);
  assert.equal(isReleaseFile('.github/apps/dude-pack-writing-prose-polisher/index.html'), false);
  assert.equal(isReleaseFile('.github/apps/dude-local-tool/index.html'), false);
  assert.equal(isReleaseFile('.github/apps/custom-tool/index.html'), false);
  assert.equal(isReleaseFile('.github/agents/dude-local-foo.agent.md'), false);
  assert.equal(isReleaseFile('.github/skills/project/SKILL.md'), false);
  assert.equal(isReleaseFile('.dude/metadata/bundle-manifest.md'), false);
  assert.equal(isReleaseFile('.github/workflows/ci.yml'), false);
});

test('extension release planning accepts only the deployed runtime allowlist', () => {
  // Arrange: source paths are intentionally not ownership paths. The planner
  // must classify only their `.github/extensions/dude` destinations.
  const included = [
    '.github/extensions/dude/extension.mjs',
    '.github/extensions/dude/lib/canvas-server.mjs',
    '.github/extensions/dude/lib/nested/runtime.cjs',
    '.github/extensions/dude/ui/index.html',
    '.github/extensions/dude/ui/assets/app.css',
    '.github/extensions/dude/ui/assets/app.js',
    '.github/extensions/dude/ui/assets/licenses/NOTICE.txt',
    ...REVIEW_LIB_FILES.map((relative) => `.github/extensions/dude/${relative}`),
    ...REVIEW_UI_FILES.map((filename) => `.github/extensions/dude/ui/review/${filename}`),
  ];
  const excluded = [
    'src/extensions/dude/extension.mjs',
    'src/extensions/dude/lib/canvas-server.mjs',
    '.github/extensions/dude/canvas-server.test.mjs',
    '.github/extensions/dude/lib/nested/runtime.test.js',
    '.github/extensions/dude/ui/assets/app.test.js',
    '.github/extensions/dude/frontend/app.jsx',
    '.github/extensions/dude/ui/preview.html',
    '.github/extensions/dude/ui/theme.css',
    '.github/extensions/dude/README.md',
    '.github/extensions/dude/extension.mjs.map',
    '.github/extensions/dude/lib/runtime.mjs.map',
    '.github/extensions/dude/lib/review/unlisted.mjs',
    '.github/extensions/dude/lib/review/nested/extra.mjs',
    '.github/extensions/dude/ui/assets/app.css.map',
    '.github/extensions/dude/ui/assets/app.js.map',
    '.github/extensions/dude/lib/node_modules/dependency/index.mjs',
    '.github/extensions/dude/ui/assets/node_modules/dependency/index.js',
    '.github/extensions/dude/ui/review/unlisted.mjs',
    '.github/extensions/dude/ui/review/nested/extra.mjs',
    '.github/extensions/dude/ui/review/engine.test.mjs',
    '.github/extensions/dude/ui/review/package.json',
    '.github/extensions/dude/ui/review/node_modules/dependency/index.mjs',
    '.github/extensions/other/extension.mjs',
    '.github/extensions/dude-preview/extension.mjs',
  ];

  // Act + Assert
  for (const relPath of included) assert.equal(isReleaseFile(relPath), true, relPath);
  for (const relPath of excluded) assert.equal(isReleaseFile(relPath), false, relPath);
  assert.equal(
    isReleaseFile('.github\\extensions\\dude\\ui\\assets\\nested\\app.js'),
    true,
    'separators normalize only at the deployed boundary',
  );
});

test('listCoreSourceFiles maps only extension runtime source files by relative path', () => {
  // Arrange
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-extension-source-'));
  try {
    const runtime = {
      'src/extensions/dude/extension.mjs': 'extension\n',
      'src/extensions/dude/lib/runtime.mjs': 'runtime\n',
      'src/extensions/dude/lib/nested/runtime.json': '{}\n',
      'src/extensions/dude/ui/index.html': '<!doctype html>\n',
      'src/extensions/dude/ui/assets/app.css': 'styles\n',
      'src/extensions/dude/ui/assets/app.js': 'app\n',
      'src/extensions/dude/ui/assets/licenses/NOTICE.txt': 'notice\n',
      ...Object.fromEntries(REVIEW_LIB_FILES.map((relative) => [
        `src/extensions/dude/${relative}`,
        `${relative} review runtime\n`,
      ])),
      ...Object.fromEntries(REVIEW_UI_FILES.map((filename) => [
        `src/extensions/dude/ui/review/${filename}`,
        `${filename} review static\n`,
      ])),
    };
    const excluded = {
      'src/extensions/dude/canvas-server.test.mjs': 'test\n',
      'src/extensions/dude/lib/nested/runtime.test.mjs': 'test\n',
      'src/extensions/dude/lib/runtime.mjs.map': 'map\n',
      'src/extensions/dude/lib/node_modules/dependency/index.mjs': 'dependency\n',
      'src/extensions/dude/lib/review/unlisted.mjs': 'unlisted review helper\n',
      'src/extensions/dude/lib/review/nested/extra.mjs': 'nested unlisted review helper\n',
      'src/extensions/dude/frontend/app.jsx': 'frontend\n',
      'src/extensions/dude/ui/preview.html': 'preview\n',
      'src/extensions/dude/ui/review/unlisted.mjs': 'unlisted review static\n',
      'src/extensions/dude/ui/review/nested/extra.mjs': 'nested review static\n',
      'src/extensions/dude/ui/review/review.test.mjs': 'review test\n',
      'src/extensions/dude/ui/review/package.json': '{}\n',
      'src/extensions/dude/ui/review/node_modules/dependency/index.mjs': 'dependency\n',
      'src/extensions/dude/ui/assets/app.css.map': 'map\n',
      'src/extensions/dude/ui/assets/app.js.map': 'map\n',
      'src/extensions/dude/ui/assets/node_modules/dependency/index.js': 'dependency\n',
      'src/extensions/other/extension.mjs': 'other extension\n',
      'scripts/dude-canvas-ui/package.json': '{}\n',
      'scripts/dude-canvas-ui/package-lock.json': '{}\n',
      'scripts/dude-canvas-ui/build.mjs': 'build\n',
    };
    for (const [relPath, bytes] of Object.entries({ ...runtime, ...excluded })) w(root, relPath, bytes);

    // Act
    const planned = listCoreSourceFiles(root)
      .filter(({ deployRel }) => deployRel.startsWith('.github/extensions/'));

    // Assert
    assert.deepEqual(
      planned.map(({ deployRel }) => deployRel).sort(),
      Object.keys(runtime)
        .map((relPath) => relPath.replace(/^src\//, '.github/'))
        .sort(),
    );
    for (const { abs, deployRel } of planned) {
      assert.deepEqual(
        fs.readFileSync(abs),
        fs.readFileSync(path.join(root, ...deployRel.replace(/^\.github\//, 'src/').split('/'))),
        deployRel,
      );
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('seedManifest forces the release channel and safely preserves the manifest envelope', () => {
  const tagged = seedManifest(MANIFEST_DOCUMENT, 'v1.2.0');
  assert.match(tagged, /"source_ref": "latest"/);
  assert.match(tagged, /"installed_ref": "v1\.2\.0"/);
  assert.match(seedManifest(MANIFEST_DOCUMENT), /"installed_ref": "main"/);

  const prose = '# Bundle Manifest\n\nProse source_ref and installed_ref stay literal.\n\n';
  const unusual = seedManifest(`${prose}${MANIFEST_DOCUMENT.replace('# Bundle Manifest\n\n', '')}`, 'v1"quoted\\branch\nline');
  assert.ok(unusual.startsWith(prose));
  assert.equal(parseManifestDocument(unusual, 'test manifest').data.source_ref, 'latest');
  assert.throws(() => seedManifest('# Bundle Manifest\n'), /exactly one fenced JSON block/);
  assert.throws(
    () => seedManifest('# Bundle Manifest\n\n```json\n{"source_repo":\n```\n'),
    /JSON is malformed/,
  );
});

/** @param {Record<string, unknown>} data @returns {string} */
function manifestDocumentFor(data) {
  return `# Bundle Manifest\n\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\`\n`;
}

test('parseManifestDocument accepts an optional packs_path as written and keeps rejecting other unsupported fields', () => {
  const base = { source_repo: 'owner/repo', source_ref: 'main', installed_ref: 'main' };
  assert.deepEqual(parseManifestDocument(manifestDocumentFor(base)).data, base, 'the field stays optional');
  for (const packsPath of ['packs', 'resources/capabilities', './resources/capabilities/']) {
    assert.deepEqual(
      parseManifestDocument(manifestDocumentFor({ ...base, packs_path: packsPath })).data,
      { ...base, packs_path: packsPath },
      packsPath,
    );
  }

  for (const [packsPath, rule] of [
    [7, 'must be a string'],
    [null, 'must be a string'],
    ['', 'must not be empty'],
    ['/srv/packs', 'must be relative to the repository root, not an absolute or drive-qualified path'],
    ['C:\\packs', 'must be relative to the repository root, not an absolute or drive-qualified path'],
    ['https://example.com/packs', 'must name a folder in the repository, not a URL or remote address'],
    ['packs/../../outside', "must not contain a parent-traversal ('..') component"],
  ]) {
    assert.throws(
      () => parseManifestDocument(manifestDocumentFor({ ...base, packs_path: packsPath }), 'test manifest'),
      { message: `test manifest packs_path ${rule}` },
      JSON.stringify(packsPath),
    );
  }
  assert.throws(
    () => parseManifestDocument(manifestDocumentFor({ ...base, packs_path: 'packs', extra: true }), 'test manifest'),
    { message: "test manifest has unsupported field 'extra'" },
  );
});

test('seedManifest preserves a configured packs_path as written and leaves an absent one absent', () => {
  const configured = manifestDocumentFor({
    source_repo: 'owner/repo',
    source_ref: 'main',
    installed_ref: 'main',
    packs_path: './resources/capabilities/',
  });

  const tagged = parseManifestDocument(seedManifest(configured, 'v1.2.0'), 'seeded manifest').data;
  const untagged = parseManifestDocument(seedManifest(configured), 'seeded manifest').data;
  const absent = parseManifestDocument(seedManifest(MANIFEST_DOCUMENT, 'v1.2.0'), 'seeded manifest').data;

  assert.deepEqual(tagged, {
    source_repo: 'owner/repo',
    source_ref: 'latest',
    installed_ref: 'v1.2.0',
    packs_path: './resources/capabilities/',
  });
  assert.equal(untagged.packs_path, './resources/capabilities/');
  assert.equal(untagged.installed_ref, 'main');
  assert.equal(Object.hasOwn(absent, 'packs_path'), false, 'seeding never adds the default');
  assert.throws(
    () => seedManifest(manifestDocumentFor({ source_repo: 'owner/repo', source_ref: 'main', packs_path: '../outside' })),
    { message: "canonical bundle-manifest packs_path must not contain a parent-traversal ('..') component" },
  );
});

test('buildRelease seeds a configured packs_path without any local catalog and refuses an invalid one before altering output', () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-packs-path-'));
  const root = path.join(sandbox, 'repo');
  const output = path.join(sandbox, 'release');
  const manifestFor = (/** @type {unknown} */ packsPath) => manifestDocumentFor({
    source_repo: 'owner/repo',
    source_ref: 'main',
    installed_ref: 'main',
    packs_path: packsPath,
  });
  try {
    fs.mkdirSync(root);
    writeReleaseFixture(root, manifestFor('resources/capabilities'));
    for (const folder of ['resources', DEFAULT_PACKS_PATH]) {
      assert.equal(fs.existsSync(path.join(root, folder)), false, `${folder}: the source has no local catalog`);
    }

    const result = buildRelease({ repoRoot: root, outDir: output, ref: 'v1.5.0' });

    assert.deepEqual(
      parseManifestDocument(fs.readFileSync(path.join(output, '.dude/metadata/bundle-manifest.md')), 'staged manifest').data,
      { source_repo: 'owner/repo', source_ref: 'latest', installed_ref: 'v1.5.0', packs_path: 'resources/capabilities' },
    );
    assert.deepEqual(
      result.files.filter((relPath) => !relPath.startsWith('.github/')),
      ['.dude/metadata/bundle-manifest.md', '.dude/metadata/profile.md'],
      'the release seeds metadata and ships no catalog',
    );
    assert.deepEqual(fs.readdirSync(output).sort(), ['.dude', '.github']);

    const previous = snapshotFiles(output);
    w(root, '.dude/metadata/bundle-manifest.md', manifestFor('/srv/packs'));
    assert.throws(
      () => buildRelease({ repoRoot: root, outDir: output, ref: 'v1.5.1' }),
      { message: 'canonical bundle-manifest packs_path must be relative to the repository root, not an absolute or drive-qualified path' },
    );
    assert.deepEqual(snapshotFiles(output), previous, 'the previous release output is untouched');
    assert.deepEqual(fs.readdirSync(sandbox).sort(), ['release', 'repo'], 'no staging output is left behind');
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('parseArgs flags unknown arguments and parses release options', () => {
  assert.equal(parseArgs(['--bogus']).error, true);
  assert.equal(parseArgs(['--help']).help, true);
  const args = parseArgs(['--out', 'x', '--tag', 'v1.2.0', '--repo', 'r']);
  assert.equal(args.out, 'x');
  assert.equal(args.tag, 'v1.2.0');
  assert.equal(args.repo, 'r');
});

test('buildRelease preserves unrelated source bytes and excludes source tests', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-source-parity-'));
  try {
    const result = buildRelease({ repoRoot, outDir, ref: 'v0.0.0' });
    assert.ok(result.files.includes(RECOVERY_DEPLOY_REL));
    assert.equal(result.files.includes(RECOVERY_TEST_DEPLOY_REL), false);
    assert.equal(fs.statSync(path.join(repoRoot, RECOVERY_TEST_SOURCE_REL)).isFile(), true);
    for (const [sourceRel, deployRel] of [
      [RECOVERY_SOURCE_REL, RECOVERY_DEPLOY_REL],
      ['src/skills/dude-engine/lib/lightweight-work-postimage.mjs', '.github/skills/dude-engine/lib/lightweight-work-postimage.mjs'],
      ['src/skills/dude-lightweight-execution/board.mjs', '.github/skills/dude-lightweight-execution/board.mjs'],
      ['src/skills/dude-compose/lib/pack-acquisition.mjs', '.github/skills/dude-compose/lib/pack-acquisition.mjs'],
      ['src/skills/dude-engine/lib/github-content.mjs', '.github/skills/dude-engine/lib/github-content.mjs'],
      ...T007_PROJECTION_PAIRS,
      ...ADVISED_CAPTURE_PAIRS,
      ...TERMINAL_WORK_PAIRS,
    ]) {
      assert.ok(result.files.includes(deployRel), deployRel);
      assert.deepEqual(
        fs.readFileSync(path.join(outDir, ...deployRel.split('/'))),
        fs.readFileSync(path.join(repoRoot, ...sourceRel.split('/'))),
        `${deployRel} must be byte-identical to ${sourceRel}`,
      );
    }
    /** @type {Set<string>} */
    const visited = new Set();
    /** @type {Set<string>} */
    const visiting = new Set();
    /** @param {string} absolute */
    const checkImports = absolute => {
      assert.equal(visiting.has(absolute), false, `cyclic release import: ${absolute}`);
      if (visited.has(absolute)) return;
      visiting.add(absolute);
      const text = fs.readFileSync(absolute, 'utf8');
      for (const [, specifier] of text.matchAll(/(?:\bfrom\s+|\bimport\s*)['"](\.[^'"]+)['"]/g)) {
        checkImports(path.resolve(path.dirname(absolute), specifier));
      }
      visiting.delete(absolute);
      visited.add(absolute);
    };
    for (const [relative, exported] of [
      ['dude-engine/lib/lightweight-work-postimage.mjs', 'buildLightweightWorkPostimages'],
      ['dude-lightweight-execution/board.mjs', 'applyLightweightWorkRequest'],
      ['dude-work/recovery.mjs', 'modelPacket'],
    ]) {
      const absolute = path.join(outDir, '.github/skills', relative);
      checkImports(absolute);
      assert.equal(typeof (await import(pathToFileURL(absolute).href))[exported], 'function');
      if (relative !== 'dude-engine/lib/lightweight-work-postimage.mjs') {
        assert.match(fs.readFileSync(absolute, 'utf8'),
          /import \{ buildLightweightWorkPostimages \} from '\.\.\/dude-engine\/lib\/lightweight-work-postimage\.mjs'/);
      }
    }
    // Compose imports its remote acquisition only when it reads a remote source,
    // so the core-only release must ship it, and the GitHub transport it imports.
    const acquisition = path.join(outDir, '.github/skills/dude-compose/lib/pack-acquisition.mjs');
    assert.match(fs.readFileSync(path.join(outDir, '.github/skills/dude-compose/compose.mjs'), 'utf8'),
      /import\('\.\/lib\/pack-acquisition\.mjs'\)/);
    checkImports(acquisition);
    assert.ok(visited.has(path.join(outDir, '.github/skills/dude-engine/lib/github-content.mjs')),
      'the released acquisition imports the released GitHub transport');
    assert.equal(typeof (await import(pathToFileURL(acquisition).href)).acquireRemoteCatalog, 'function');
    // Feature 089 T007: the released advice checks import the released A2A modules across the skill/extension
    // boundary; the released publisher loads them only for an advised capture, and neither suite ships.
    const advice = path.join(outDir, '.github/skills/dude-feature-definition/capture-number-advice.mjs');
    checkImports(advice);
    for (const reused of ['a2a-collaboration.mjs', 'a2a-transcript.mjs', 'a2a-transport.mjs']) {
      assert.ok(visited.has(path.join(outDir, '.github/extensions/dude/lib', reused)), `the released advice checks import ${reused}`);
    }
    assert.equal(typeof (await import(pathToFileURL(advice).href)).readNumberAdvice, 'function');
    assert.match(fs.readFileSync(path.join(outDir, '.github/skills/dude-feature-definition/publish-first-capture.mjs'), 'utf8'),
      /await import\('\.\/capture-number-advice\.mjs'\)/);
    for (const name of ['capture-number-advice.test.mjs', 'publish-first-capture.test.mjs']) {
      assert.equal(fs.statSync(path.join(repoRoot, 'src/skills/dude-feature-definition', name)).isFile(), true, name);
      assert.equal(result.files.includes(`.github/skills/dude-feature-definition/${name}`), false, `${name} does not ship`);
    }
    // Feature 094: the released driver loads only the released runner, adapter, and reducer
    // it was built with, and no driver test or run-local terminal evidence ships beside it.
    const releasedDriver = path.join(outDir, '.github/skills/dude-work/driver.mjs');
    checkImports(releasedDriver);
    for (const module of ['host-adapter-runner.mjs', 'host-adapter.mjs', 'recovery.mjs', 'specialist-attestation.mjs']) {
      assert.ok(visited.has(path.join(outDir, '.github/skills/dude-work', module)), `the released driver imports the released ${module}`);
    }
    assert.ok(visited.has(path.join(outDir, '.github/skills/dude-lightweight-execution/board.mjs')), 'the released driver reaches the released lane owner');
    await import(pathToFileURL(releasedDriver).href);
    assert.equal(fs.statSync(path.join(repoRoot, 'src/skills/dude-work/driver.test.mjs')).isFile(), true);
    assert.equal(result.files.includes('.github/skills/dude-work/driver.test.mjs'), false, 'driver.test.mjs does not ship');
    assert.deepEqual(
      listRelativeFiles(outDir).filter(relative => /(?:^|\/)(?:terminal-[a-z]+|retained-evidence|runner-request(?:-used)?|setup-report|status|result)\.json$/.test(relative)),
      [],
      'no run-local terminal or exchange evidence ships',
    );
    const fixturePaths = [
      ...['README.md', 'reference.json', 'retention-episode.json', 'model-view-test-helpers.mjs']
        .map(filename => `scripts/fixtures/064-work-receipt-overflow-handling/${filename}`),
      'scripts/fixtures/065-work-history-event-compaction/retained-incident.json',
    ];
    const fixtureHashes = new Set(fixturePaths.map(relative => createHash('sha256')
      .update(fs.readFileSync(path.join(repoRoot, relative))).digest('hex')));
    for (const relative of listRelativeFiles(outDir)) {
      assert.doesNotMatch(relative, /(?:^|\/)fixtures(?:\/|$)|\.test\.|model-view-test-helpers|064-work-receipt-overflow-handling|065-work-history-event-compaction/);
      const digest = createHash('sha256').update(fs.readFileSync(path.join(outDir, relative))).digest('hex');
      assert.equal(fixtureHashes.has(digest), false, `${relative} ships fixture bytes`);
    }
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('T011 release stages exact published Canvas runtime bytes without frontend, tests, or build tooling', () => {
  // Arrange
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-t011-canvas-'));
  const runtime = [
    'extension.mjs',
    'lib/a2ui.mjs',
    'lib/ag-ui.mjs',
    'lib/ag-ui-runs.mjs',
    'lib/canvas-server.mjs',
    'lib/copilot-host-adapter.mjs',
    'lib/github-session.mjs',
    'lib/mini-app-catalog.mjs',
    'lib/new-work-intake.mjs',
    'lib/projection.mjs',
    'lib/needs-you.mjs',
    'lib/request-display.mjs',
    'lib/review.mjs',
    'ui/index.html',
    'ui/assets/app.css',
    'ui/assets/app.js',
    'ui/assets/app.js.LEGAL.txt',
    'ui/assets/pele.js',
    'ui/assets/viewer.js',
    ...REVIEW_UI_FILES.map((filename) => `ui/review/${filename}`),
  ];
  try {
    // Act
    buildRelease({ repoRoot, outDir, ref: 'v0.0.0-t011-fixture' });

    // Assert
    for (const relative of runtime) {
      assert.deepEqual(
        fs.readFileSync(path.join(outDir, '.github/extensions/dude', ...relative.split('/'))),
        fs.readFileSync(path.join(repoRoot, 'src/extensions/dude', ...relative.split('/'))),
        `.github/extensions/dude/${relative}`,
      );
    }
    const staged = listRelativeFiles(outDir);
    assert.equal(staged.some((relative) => relative.startsWith('.github/extensions/dude/frontend/')), false);
    assert.equal(staged.some((relative) => relative.endsWith('.test.mjs')), false);
    assert.equal(staged.includes('.github/extensions/dude/ag-ui.test.mjs'), false);
    assert.equal(staged.includes('.github/extensions/dude/ag-ui-runs.test.mjs'), false);
    assert.equal(staged.includes('.github/extensions/dude/mini-app-catalog.test.mjs'), false);
    assert.equal(staged.includes('.github/extensions/dude/new-work-intake.test.mjs'), false);
    assert.equal(staged.includes('scripts/dude-canvas-ui/build.mjs'), false);
    assert.equal(staged.includes('scripts/dude-canvas-ui/package-lock.json'), false);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

/**
 * Feature 095's documented record location for one fixture profile, derived independently of the delivered
 * module: `<config>.pairings/<sha256(profile ID)>.json`, beside the owner's real configuration path.
 * @param {string} owner @param {string} profileId
 */
function releasedPairingRecord(owner, profileId) {
  const config = fs.realpathSync.native(path.join(owner, 'a2a.json'));
  return path.join(`${config}.pairings`, `${createHash('sha256').update(profileId, 'utf8').digest('hex')}.json`);
}

/**
 * A record as the released proposal displays it beside a `Config` line showing `configPath`: only the rest after that
 * path when the record's folder is literally that path plus `.pairings`, else the full record path.
 * @param {string} configPath @param {string} record
 */
function shownReleasedPairingRecord(configPath, record) {
  const rest = `.pairings${path.sep}${path.basename(record)}`;
  return record === `${configPath}${rest}` ? `Config path + ${rest}` : record;
}

/**
 * Start a disposable release's own extension in a fake host: a package-shaped
 * stand-in for `@github/copilot-sdk/extension` that records the join and the
 * session log. The released runtime file is wrapped so each import is counted,
 * and the child counts `listen` calls. This proves how the delivered files
 * behave, not how a real Copilot host delivers events, shows logs, or runs
 * tools.
 * @param {string} releaseRoot The staged release, also the fake session's workspace.
 * @param {string} owner A disposable folder outside it for the owner's files.
 * @returns {Promise<any>}
 */
function runReleasedExtension(releaseRoot, owner) {
  const lib = path.join(releaseRoot, '.github/extensions/dude/lib');
  fs.renameSync(path.join(lib, 'a2a-runtime.mjs'), path.join(lib, 'a2a-runtime.counted.mjs'));
  fs.writeFileSync(path.join(lib, 'a2a-runtime.mjs'), [
    'globalThis.__dudeA2aRuntimeImports = (globalThis.__dudeA2aRuntimeImports ?? 0) + 1;',
    "export * from './a2a-runtime.counted.mjs';",
    '',
  ].join('\n'));
  const sdkRoot = path.join(releaseRoot, 'node_modules/@github/copilot-sdk');
  w(sdkRoot, 'package.json', JSON.stringify({ name: '@github/copilot-sdk', type: 'module', exports: { './extension': './extension.mjs' } }));
  w(sdkRoot, 'extension.mjs', [
    'let joins = 0;',
    'let sends = 0;',
    'let options = null;',
    'const logs = [];',
    'export function createCanvas(value) { return value; }',
    'export async function joinSession(value) {',
    '  joins += 1;',
    '  options = value;',
    '  return {',
    "    sessionId: 'fake-host-session',",
    '    log: async (message) => { logs.push(message); },',
    '    send: async () => { sends += 1; throw new Error("session.send is not a proposal route"); },',
    '    rpc: { queue: { pendingItems: async () => ({ items: [], steeringMessages: [], inFlightSteeringCount: 0 }) } },',
    '  };',
    '}',
    'export const harness = { joins: () => joins, sends: () => sends, options: () => options, logs: () => logs };',
    '',
  ].join('\n'));
  // Fixture PEM text, not certificates: the real TLS loader must refuse it.
  w(owner, 'cert.pem', 'fixture certificate text, not a real certificate\n');
  w(owner, 'key.pem', 'fixture key text, not a real key\n');
  const configPath = path.join(owner, 'a2a.json');
  const serving = {
    role: 'serve',
    label: 'B',
    workspace: releaseRoot,
    peer: { label: 'A', address: '127.0.0.1', certSha256: 'ab'.repeat(32) },
    tls: { certFile: path.join(owner, 'cert.pem'), keyFile: path.join(owner, 'key.pem') },
    sharing: { allowed: 'Conclusions and approved evidence', excluded: 'Secrets', purpose: 'Confirmation' },
    contentBytes: 4096,
    repeatUse: 'activation',
    listen: { address: '127.0.0.1', port: 18_444 },
    evidenceRoots: [releaseRoot],
  };
  const document = {
    profiles: {
      'b-share': serving,
      'b-command': { ...serving, verification: { commands: ['unit-check', 'evidence-check'], revision: 'worktree', repeatUse: 2 } },
      'a-ask': {
        role: 'ask',
        label: 'A',
        workspace: releaseRoot,
        peer: { label: 'B', address: '127.0.0.1', port: 18_443, certSha256: 'cd'.repeat(32) },
        tls: { certFile: path.join(owner, 'cert.pem'), keyFile: path.join(owner, 'key.pem') },
        sharing: { allowed: 'Questions', excluded: 'Secrets', purpose: 'Confirmation' },
        contentBytes: 4096,
        askTimeoutMs: 1000,
        repeatUse: 1,
      },
    },
    commands: {
      'unit-check': {
        executable: process.execPath,
        args: ['fixture-verify.mjs', '{suite}'],
        params: { suite: { enum: ['unit', 'integration'] } },
        cwd: releaseRoot,
        env: { inherit: ['PATH'], set: { CI: 'fixture-fixed-value-not-for-display' } },
        timeoutMs: 1000,
        outputBytes: 128,
        effects: 'Runs fixture checks and may write a fixture report',
      },
      'evidence-check': {
        executable: process.execPath,
        args: ['fixture-records.mjs', '{record}'],
        params: { record: { pattern: '^fixture-[a-z]+$' } },
        cwd: releaseRoot,
        env: { inherit: [], set: {} },
        timeoutMs: 2000,
        outputBytes: 256,
        effects: 'Reads fixture records',
      },
    },
  };
  // Size the independent whole-result oracle, not a returned body or a
  // production override. All other bindings and both commands stay valid.
  /** @type {Record<string, typeof document.profiles['b-command']>} */
  const boundaryProfiles = {};
  for (const { profileId, bytes } of [{ profileId: 'b-atcap', bytes: 4490 }, { profileId: 'b-above', bytes: 4491 }]) {
    const profile = structuredClone(document.profiles['b-command']);
    profile.sharing.purpose = 'Confirmation Ω漢🙂';
    const base = expectedReleasedProposal(
      releaseRoot, owner, profileId,
      '00000000-0000-0000-0000-000000000000', '000000000000', '0'.repeat(64),
      profile.sharing.purpose,
    );
    const padding = bytes - Buffer.byteLength(base, 'utf8');
    assert.ok(padding >= 0, 'the complete command fixture must fit before boundary padding');
    profile.sharing.purpose += 'x'.repeat(padding);
    boundaryProfiles[profileId] = profile;
  }
  // Feature 095: an otherwise ordinary asking profile that requests a standing pairing.
  const pairingProfiles = { 'a-pair': { ...structuredClone(document.profiles['a-ask']), pairing: true } };
  w(owner, 'a2a.json', JSON.stringify({ ...document, profiles: { ...document.profiles, ...boundaryProfiles, ...pairingProfiles } }));
  const pairingRecord = releasedPairingRecord(owner, 'a-pair');
  const driverPath = path.join(releaseRoot, 't018-driver.mjs');
  fs.writeFileSync(driverPath, `
import fs from 'node:fs';
import net from 'node:net';
import tls from 'node:tls';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
let listens = 0;
let connects = 0;
let spawns = 0;
net.Server.prototype.listen = () => { listens += 1; throw new Error('No listeners in the delivery fixture'); };
tls.connect = () => { connects += 1; throw new Error('No peer connections in the delivery fixture'); };
childProcess.spawn = () => { spawns += 1; throw new Error('No command or Git probe in the delivery fixture'); };
syncBuiltinESMExports();
const imports = () => globalThis.__dudeA2aRuntimeImports ?? 0;
const waitFor = async (probe) => {
  for (let index = 0; index < 400 && !probe(); index += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  return probe();
};
const report = {};
try {
  const { harness } = await import('./node_modules/@github/copilot-sdk/extension.mjs');
  await import('./.github/extensions/dude/extension.mjs');
  const { A2A_PROPOSAL_BYTES, A2A_FILE_BYTES } = await import('./.github/extensions/dude/lib/a2a.mjs');
  report.limits = { proposalBytes: A2A_PROPOSAL_BYTES, fileBytes: A2A_FILE_BYTES };
  const options = harness.options();
  const lines = () => harness.logs();
  report.joins = harness.joins();
  report.optionKeys = Object.keys(options).sort();
  report.toolNames = options.tools.map((tool) => tool.name);
  report.canvasIds = options.canvases.map((canvas) => canvas.id);
  report.needsYouOps = options.tools.find((tool) => tool.name === 'dude_needs_you').parameters.properties.op.enum;
  report.hasOnEvent = typeof options.onEvent === 'function';
  report.importsAtStart = imports();
  let callSequence = 0;
  const call = async (name, args, signal = new AbortController().signal) => {
    const tool = options.tools.find((entry) => entry.name === name);
    const result = await tool.handler(args, {
      sessionId: 'fake-host-session', toolName: name, toolCallId: 'fake-' + (++callSequence), arguments: args, signal,
    });
    if (name === 'dude_a2a_propose') return result;
    return { resultType: result.resultType, ...JSON.parse(result.textResultForLlm) };
  };
  const defaultOff = async () => ({
    ask: await call('dude_a2a_ask', { question: 'Is claim X supported?' }),
    receive: await call('dude_a2a_receive', {}),
    reply: await call('dude_a2a_reply', { exchangeId: 'x', conclusion: 'c', limitations: 'l', evidence: [] }),
    verify: await call('dude_a2a_verify', { exchangeId: 'x', commandId: 'unit-tests', params: {} }),
    conversation: await call('dude_a2a_conversation', { op: 'begin_receive' }),
  });
  report.defaultOff = await defaultOff();
  report.importsAfterDefaultOff = imports();
  options.onEvent({ type: 'user.message', data: { content: 'hello' } });
  options.onEvent({ type: 'user.message', data: { content: 'dude a2a stop' } });
  report.stopWhileOff = await waitFor(() => lines().find((line) => line.startsWith('A2A stop:')));
  options.onEvent({ type: 'user.message', data: { content: ${JSON.stringify(`dude a2a propose ${configPath} a-ask`)} } });
  report.retiredRoute = await waitFor(() => lines().find((line) => line.startsWith('A2A command not recognized;')));
  options.onEvent({ type: 'user.message', data: { content: 'dude a2a approve 000000000000' } });
  report.retiredApproval = await waitFor(() => lines().find((line) => line.startsWith('A2A approval refused:')));
  const proposalArgs = ${JSON.stringify({ configPath, profileId: 'a-ask' })};
  report.invalidArguments = [];
  for (const args of [
    true, {}, { configPath: proposalArgs.configPath },
    { ...proposalArgs, approved: true },
    { ...proposalArgs, textResultForLlm: 'caller-supplied proposal' },
    { ...proposalArgs, command: 'override' },
  ]) report.invalidArguments.push(await call('dude_a2a_propose', args));
  report.proposals = {};
  for (const profileId of ['b-share', 'b-command', 'a-ask']) {
    const completion = new AbortController();
    report.proposals[profileId] = await call('dude_a2a_propose', { ...proposalArgs, profileId }, completion.signal);
    completion.abort(); // Normal SDK completion is not root cancellation.
  }
  report.proposalSchema = options.tools.find((tool) => tool.name === 'dude_a2a_propose').parameters;
  report.importsAfterProposal = imports();
  report.offAfterProposal = await defaultOff();
  report.atCap = await call('dude_a2a_propose', { ...proposalArgs, profileId: 'b-atcap' });
  const replacedCode = /approve ([0-9a-f]{12});/.exec(report.atCap.textResultForLlm)?.[1];
  report.oversize = await call('dude_a2a_propose', { ...proposalArgs, profileId: 'b-above' });
  const beforeReplacedApproval = lines().length;
  options.onEvent({ type: 'user.message', data: { content: 'dude a2a approve ' + replacedCode } });
  report.replacedApproval = await waitFor(() => lines().slice(beforeReplacedApproval).find((line) => line.startsWith('A2A approval refused:')));
  report.importsAfterRefusal = imports();
  report.offAfterRefusal = await defaultOff();
  const completion = new AbortController();
  const proposal = await call('dude_a2a_propose', proposalArgs, completion.signal);
  completion.abort();
  report.freshProposal = proposal;
  report.proposalLogCount = lines().filter((line) => line.includes('Approval:')).length;
  const code = /approve ([0-9a-f]{12});/.exec(proposal.textResultForLlm)?.[1];
  const beforeApproval = lines().length;
  options.onEvent({ type: 'user.message', data: { content: 'dude a2a approve ' + code } });
  report.approvalOutcome = await waitFor(() => lines().slice(beforeApproval).find((line) => /^(?:Activation: active|A2A approval refused)/.test(line)));
  report.importsAfterApproval = imports();
  report.sessionSends = harness.sends();
  // Feature 095, from the released files alone: preparing the paired profile's proposal saves nothing, only its typed
  // approval saves the grant, and a later request reuses that grant with no proposal or code and reports its actual outcome.
  const pairingRecord = ${JSON.stringify(pairingRecord)};
  const readRecord = () => (fs.existsSync(pairingRecord) ? fs.readFileSync(pairingRecord, 'utf8') : null);
  const pairArgs = { ...proposalArgs, profileId: 'a-pair' };
  const pairing = { recordBeforeProposal: readRecord() };
  const enrollment = new AbortController();
  pairing.proposal = await call('dude_a2a_propose', pairArgs, enrollment.signal);
  enrollment.abort(); // Normal SDK completion keeps the enrollment proposal pending.
  pairing.recordAfterProposal = readRecord();
  const pairCode = /approve ([0-9a-f]{12});/.exec(pairing.proposal.textResultForLlm)?.[1];
  const beforePairApproval = lines().length;
  options.onEvent({ type: 'user.message', data: { content: 'dude a2a approve ' + pairCode } });
  await waitFor(() => lines().slice(beforePairApproval).some((line) => /^(?:Activation: active|A2A paired, inactive|A2A approval refused)/.test(line)));
  pairing.approvalLines = lines().slice(beforePairApproval);
  pairing.record = readRecord();
  const beforeReuse = lines().length;
  pairing.reuse = await call('dude_a2a_propose', pairArgs);
  pairing.reuseLines = lines().slice(beforeReuse);
  pairing.recordAfterReuse = readRecord();
  pairing.imports = imports();
  pairing.sessionSends = harness.sends();
  report.pairing = pairing;
} catch (error) {
  report.error = error instanceof Error ? error.stack : String(error);
}
report.listens = listens;
report.connects = connects;
report.spawns = spawns;
process.send?.(report);
`);
  return new Promise((resolve, reject) => {
    const child = fork(driverPath, [], { cwd: releaseRoot, silent: true });
    /** @type {Buffer[]} */
    const stderr = [];
    /** @type {any} */
    let report = null;
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, 20_000);
    child.stderr?.on('data', (chunk) => stderr.push(chunk));
    child.on('message', (message) => { report = message; });
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timeout);
      // Wait for the owned child and its pipes before callers remove its roots.
      if (timedOut) reject(new Error('released extension harness timed out; child exited'));
      else if (code === 0 && report) resolve({ ...report, stderr: Buffer.concat(stderr).toString('utf8') });
      else reject(new Error(`released extension harness exited ${code} without a report: ${Buffer.concat(stderr).toString('utf8')}`));
    });
  });
}

/**
 * Independent whole-result oracle, also used to size the boundary fixtures.
 * @param {string} releaseRoot @param {string} owner @param {string} profileId
 * @param {string} generation @param {string} code @param {string} digest @param {string} purpose
 */
function expectedReleasedProposal(releaseRoot, owner, profileId, generation, code, digest, purpose) {
  const pairing = profileId === 'a-pair';
  const ask = profileId === 'a-ask' || pairing;
  const commands = ['b-command', 'b-atcap', 'b-above'].includes(profileId);
  const configPath = path.join(owner, 'a2a.json');
  return [
    'Proposal only: nothing is activated. Review this entire native tool result before local approval.',
    `Proposal: ${ask ? 'A ask' : 'B serve'}`,
    `Config: ${configPath}; digest sha256:${digest}; profile ${profileId}`,
    `Local: fake-host-session; provider ${generation}; workspace ${releaseRoot}`,
    ...(ask ? [
      `Peer: B; https://127.0.0.1:18443/; SHA-256 ${Array(32).fill('CD').join(':')}`,
      'SHARING: Questions; excludes Secrets',
      `Purpose: ${purpose}`,
      'Limits: 4096 bytes per message; 1000 ms ask timeout',
      'Validity/repeat use: until activation ends; 1 exchange',
      ...(pairing ? [
        'PAIRING: this approval persists for later matching sessions on this machine; any binding change needs new full approval; '
          + 'numeric repeat use resets per activation; absolute expiries do not extend',
        `Pairing record: ${shownReleasedPairingRecord(configPath, releasedPairingRecord(owner, profileId))}; digest only; `
          + 'revoke: dude a2a stop, then delete that file; stop or a config edit alone does not revoke',
        'Pairing trust: ordinary root input does not prove human authorship; an unrestricted local file writer can forge or remove this grant',
      ] : []),
    ] : [
      `Peer: A; client address 127.0.0.1; SHA-256 ${Array(32).fill('AB').join(':')}`,
      'Listen: https://127.0.0.1:18444/',
      'SHARING: Conclusions and approved evidence; excludes Secrets',
      `Purpose: ${purpose}; evidence roots ${releaseRoot}`,
      'Sharing limits: 4096 bytes per message; validity until activation ends; repeat use every in-scope exchange while active',
      `COMMANDS: ${commands ? 'unit-check, evidence-check' : 'none approved'}; separate from SHARING`,
      ...(commands ? [
        'Command: unit-check',
        `Executable: ${process.execPath}`,
        'Argv: ["fixture-verify.mjs","{suite}"]; parameters suite one of ["unit","integration"]',
        `Cwd: ${releaseRoot}`,
        'Environment names: inherit PATH; fixed CI; values hidden',
        'Run limits: 1000 ms; 128 bytes per stream',
        'Effects/resources: Runs fixture checks and may write a fixture report, not guaranteed',
        'Command: evidence-check',
        `Executable: ${process.execPath}`,
        'Argv: ["fixture-records.mjs","{record}"]; parameters record matching ^fixture-[a-z]+$',
        `Cwd: ${releaseRoot}`,
        'Environment names: inherit none; fixed none; values hidden',
        'Run limits: 2000 ms; 256 bytes per stream',
        'Effects/resources: Reads fixture records, not guaranteed',
        'Revision: current worktree; explicitly allows dirty current files and unknown revision when unobservable; never substituted for a pin; no default',
        'Git: not configured; revision observations unavailable',
        'Git observation policy: before/after HEAD and tracked/untracked status probes when available; ignored files and transient changes can escape observation. No revision probe has run to create this proposal.',
        'Command validity/repeat use: until activation ends; 2 runs',
      ] : []),
    ]),
    ask ? 'Risks: No global isolation; model persuasion/disclosure and injected-root approval spoofing remain possible. Host prompts stay unchanged; disclosure cannot be recalled.'
      : commands ? 'Risks: Ordinary host permissions are not global isolation. Peer/source text can persuade models or cause disclosure. Host-approved injection can spoof root approval. Revision probes miss ignored/transient changes; project code can exceed declared effects. Host prompts remain unchanged. Stop does not guarantee termination or recall disclosure.'
        : 'Risks: Ordinary host permissions are not global isolation. Peer/source text can persuade models or cause disclosure. Host-approved injection can spoof root approval. Host prompts remain unchanged. Stop does not guarantee termination or recall disclosure.',
    ask ? 'Result exposure: this full proposal and its code are model-readable data, not approval. Private keys and fixed environment values are omitted. This asking profile grants no local verification operation.'
      : commands ? 'Result exposure: this full proposal and its code are model-readable data, not approval. Private keys and fixed environment values are omitted; command output is not automatically redacted and may contain sensitive information. Commands never widen SHARING.'
        : 'Result exposure: this full proposal and its code are model-readable data, not approval. Private keys and fixed environment values are omitted.',
    'Review: if any native result detail is hidden, truncated, or inaccessible, do not approve. An assistant summary or private-log relay cannot replace it.',
    'Lifetime: this result is a snapshot, not live status. Normal tool completion preserves an otherwise valid pending proposal. Stop, cancellation, expiry, replacement, intervening/queued input, or changed session/provider/workspace/config/TLS bindings invalidates it. Historical text may remain visible.',
    `Approval: dude a2a approve ${code}; ${ask ? 'this current local proposal only' : 'current matching proposal/context only'}, consumed once`
      + (pairing ? '; also saves the PAIRING grant' : ''),
    'Next: after complete review, type or paste the exact current approval as the next eligible local root input. To decline or cancel, use dude a2a stop.',
  ].join('\n');
}

/**
 * Whole-result expectations for the delivered tool's fixture profiles.
 * Only the provider generation and one-use code are nondeterministic.
 * @param {any} result @param {string} releaseRoot @param {string} owner @param {string} profileId
 */
function assertReleasedProposal(result, releaseRoot, owner, profileId) {
  assert.deepEqual(Object.keys(result).sort(), ['resultType', 'textResultForLlm']);
  assert.equal(result.resultType, 'success');
  const text = result.textResultForLlm;
  const generation = /^Local: fake-host-session; provider ([0-9a-f-]{36}); workspace /m.exec(text)?.[1];
  const code = /^Approval: dude a2a approve ([0-9a-f]{12});/m.exec(text)?.[1];
  assert.ok(generation);
  assert.ok(code);
  const config = fs.readFileSync(path.join(owner, 'a2a.json'));
  const digest = createHash('sha256').update(config).digest('hex');
  const purpose = JSON.parse(config.toString('utf8')).profiles[profileId].sharing.purpose;
  const expected = expectedReleasedProposal(releaseRoot, owner, profileId, generation, code, digest, purpose);
  assert.equal(text, expected, `complete native result for ${profileId}`);
  assert.doesNotMatch(text, /fixture-fixed-value-not-for-display|fixture (?:certificate|key) text/);
  return Buffer.byteLength(text);
}

test('T018 release ships the lazy A2A runtime and notice byte-for-byte, and its delivered extension stays off without the optional A2A pack', { timeout: 60_000 }, async (context) => {
  // Arrange
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-t018-a2a-'));
  const owner = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-t018-owner-'));
  /** @param {Buffer} bytes */
  const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
  try {
    // Act
    const result = buildRelease({ repoRoot, outDir, ref: 'v0.0.0-t018-fixture' });
    const staged = listRelativeFiles(outDir);
    const outputs = listCoreOutputs(repoRoot);
    assert.deepEqual(staged, [
      ...outputs.map((output) => output.relPath),
      '.github/skills/project/SKILL.md', '.dude/metadata/bundle-manifest.md', '.dude/metadata/profile.md',
    ].sort(), 'the release contains exactly the validated core map and three seeded files');
    assert.deepEqual(result.files, staged);
    const coreMap = outputs.map((output) => {
      const expected = output.abs ? fs.readFileSync(output.abs) : /** @type {Buffer} */ (output.bytes);
      const released = fs.readFileSync(path.join(outDir, output.relPath));
      assert.ok(released.equals(expected), `source/release parity: ${output.relPath}`);
      return { path: output.relPath, bytes: released.length, sha256: digest(released) };
    });
    const releaseBytes = staged.reduce((sum, relative) => sum + fs.statSync(path.join(outDir, relative)).size, 0);
    context.diagnostic(`T024 source/release core map: ${coreMap.length} outputs; ${coreMap.reduce((sum, row) => sum + row.bytes, 0)} bytes; SHA-256 ${digest(Buffer.from(JSON.stringify(coreMap)))}. Release: ${staged.length} files; ${releaseBytes} bytes before test instrumentation.`);
    // Keep whole-map drift a failure without hiding the independently useful
    // delivered A2A checks behind an unrelated dogfood mismatch.
    await context.test('T024 source/dogfood whole-core parity', () => {
      for (const output of outputs) {
        const expected = output.abs ? fs.readFileSync(output.abs) : /** @type {Buffer} */ (output.bytes);
        assert.ok(fs.readFileSync(path.join(repoRoot, output.relPath)).equals(expected), `source/dogfood parity: ${output.relPath}`);
      }
    });

    // Assert: the delivered bytes and what never ships.
    for (const relative of A2A_RUNTIME_FILES) {
      const deployRel = `.github/extensions/dude/${relative}`;
      assert.ok(result.files.includes(deployRel), deployRel);
      assert.deepEqual(
        fs.readFileSync(path.join(outDir, ...deployRel.split('/'))),
        fs.readFileSync(path.join(repoRoot, 'src/extensions/dude', ...relative.split('/'))),
        `${deployRel} must be byte-identical to source`,
      );
    }
    assert.deepEqual(
      staged.filter((rel) => /\.test\.|(?:^|\/)node_modules(?:\/|$)|^scripts\/|dude-a2a|dude-pack-/.test(rel)),
      [],
      'no tests, dependencies, build tooling, or optional pack files ship',
    );
    const buildOnlyHashes = new Set(A2A_BUILD_ONLY.map((rel) => digest(fs.readFileSync(path.join(repoRoot, ...rel.split('/'))))));
    for (const rel of staged) {
      assert.equal(buildOnlyHashes.has(digest(fs.readFileSync(path.join(outDir, ...rel.split('/'))))), false, `${rel} ships build-only bytes`);
    }
    assert.match(fs.readFileSync(path.join(outDir, '.dude/metadata/profile.md'), 'utf8'), /"installed": \{\}/, 'the release installs no optional pack');

    // Assert: the delivered extension, run in a fake host with no A2A pack present.
    const report = await runReleasedExtension(outDir, owner);
    assert.equal(report.error, undefined, report.error);
    assert.equal(report.stderr, '');
    assert.equal(report.joins, 1, 'one normal joinSession');
    assert.deepEqual(report.optionKeys, ['canvases', 'onEvent', 'tools'], 'no hooks, permission handler, or tool filters');
    assert.deepEqual(report.toolNames, [
      'dude_needs_you', 'dude_mini_app_run', 'dude_a2a_propose', 'dude_a2a_ask', 'dude_a2a_receive', 'dude_a2a_reply', 'dude_a2a_verify', 'dude_a2a_conversation',
    ]);
    assert.deepEqual(report.canvasIds, ['dude'], 'the Dude canvas is still registered');
    assert.deepEqual(report.needsYouOps, ['request', 'acknowledge', 'next']);
    assert.equal(report.hasOnEvent, true);
    assert.equal(report.importsAtStart, 0, 'the released runtime is not loaded at startup');
    for (const [phase, outcomes] of [
      ['default-off', report.defaultOff], ['after preparation', report.offAfterProposal], ['after refusal', report.offAfterRefusal],
    ]) {
      assert.deepEqual(
        [outcomes.ask.resultType, outcomes.ask.outcome, outcomes.ask.reason, outcomes.ask.delivery],
        ['failure', 'refused', 'no_activation', 'not_sent'],
        phase,
      );
      for (const name of ['receive', 'reply', 'verify', 'conversation']) {
        const refused = outcomes[name];
        assert.deepEqual([refused.resultType, refused.outcome, refused.reason], ['failure', 'refused', 'no_activation'], `${phase}: ${name}`);
      }
    }
    assert.equal(report.importsAfterDefaultOff, 0, 'default-off tool calls load nothing');
    assert.equal(fs.existsSync(path.join(outDir, '.dude', 'state', 'a2a')), false,
      'the delivered extension creates no transcript folder or journal without an approved conversation');
    assert.equal(report.stopWhileOff, 'A2A stop: nothing was active or pending. Nothing changed.');
    assert.match(report.retiredRoute, /^A2A command not recognized; request a proposal with dude_a2a_propose/);
    assert.equal(report.retiredApproval, 'A2A approval refused: no proposal is pending. Nothing was activated.');
    assert.equal(report.invalidArguments.length, 6);
    for (const refusal of report.invalidArguments) {
      assert.equal(refusal.resultType, 'failure');
      assert.match(refusal.textResultForLlm, /^A2A proposal refused: use exactly configPath and profileId/);
      assert.ok(Buffer.byteLength(refusal.textResultForLlm) < 1024);
      assert.doesNotMatch(refusal.textResultForLlm, /Approval:|caller-supplied proposal/);
    }
    assert.deepEqual(Object.keys(report.proposals), ['b-share', 'b-command', 'a-ask']);
    for (const [profileId, proposal] of Object.entries(report.proposals)) {
      const bytes = assertReleasedProposal(proposal, outDir, owner, profileId);
      context.diagnostic(`T024 registered ${profileId} native result: ${bytes} bytes; full text matched the fixture expectation (not native UI evidence).`);
    }
    await context.test('T028 delivered guard accepts all 4490 bytes and refuses 4491 without approval or effects', () => {
      assert.deepEqual(report.limits, { proposalBytes: 4490, fileBytes: 1024 * 1024 }, 'frozen output bound and independent input limit');
      assert.equal(assertReleasedProposal(report.atCap, outDir, owner, 'b-atcap'), 4490);
      assert.ok(report.atCap.textResultForLlm.length < 4490, 'the complete accepted result contains multibyte text');
      const config = fs.readFileSync(path.join(owner, 'a2a.json'));
      const expectedOversize = expectedReleasedProposal(
        outDir, owner, 'b-above', '00000000-0000-0000-0000-000000000000', '000000000000',
        digest(config), JSON.parse(config.toString('utf8')).profiles['b-above'].sharing.purpose,
      );
      assert.equal(Buffer.byteLength(expectedOversize, 'utf8'), 4491, 'otherwise valid companions differ by one rendered byte');
      assert.deepEqual(report.oversize, {
        resultType: 'failure',
        textResultForLlm: [
          'A2A proposal refused: the complete proposal exceeds the fixed native-display size limit; select a smaller profile.',
          'No proposal is pending from this attempt. Nothing was activated.',
          'Next: correct the local cause, then request a fresh proposal if you want to continue.',
        ].join('\n'),
      }, 'only the closed refusal returns, never a body, code, approval line, or fallback');
      assert.ok(Buffer.byteLength(report.oversize.textResultForLlm, 'utf8') < 512);
      assert.equal(report.replacedApproval, 'A2A approval refused: no proposal is pending. Nothing was activated.');
      assert.equal(report.importsAfterRefusal, 0, 'oversize and rejected replaced-code approval load no A2A runtime');
      assertReleasedProposal(report.freshProposal, outDir, owner, 'a-ask');
      assert.equal(report.listens, 0);
      assert.equal(report.connects, 0);
      assert.equal(report.spawns, 0);
      assert.equal(report.sessionSends, 0);
    });
    assert.equal(report.proposalSchema.additionalProperties, false);
    assert.deepEqual(report.proposalSchema.required, ['configPath', 'profileId']);
    assert.deepEqual(Object.keys(report.proposalSchema.properties), ['configPath', 'profileId']);
    for (const field of Object.values(/** @type {Record<string, any>} */ (report.proposalSchema.properties))) assert.equal(field.type, 'string');
    assert.equal(report.proposalLogCount, 0, 'the complete proposal is returned, never relayed through the log');
    assert.equal(report.importsAfterProposal, 0, 'a proposal loads no runtime');
    assert.equal(report.approvalOutcome, 'A2A approval refused: the TLS certificate or key could not be loaded. Nothing was activated.',
      'fixture PEM text is refused by the real TLS loader, not reported as success');
    assert.equal(report.importsAfterApproval, 1, 'only the local approval loads the released runtime, through the counted file');
    assert.equal(report.listens, 0, 'no listener at any point');
    assert.equal(report.connects, 0, 'no peer connection at any point');
    assert.equal(report.spawns, 0, 'no command or Git probe');
    assert.equal(report.sessionSends, 0, 'no model continuation through session.send');
    await context.test('Feature 095 delivered pairing saves its grant only through the typed approval and reuses it without a code', () => {
      const pairing = report.pairing;
      const record = releasedPairingRecord(owner, 'a-pair');
      assert.equal(pairing.recordBeforeProposal, null, 'no grant exists before enrollment');
      assertReleasedProposal(pairing.proposal, outDir, owner, 'a-pair');
      assert.equal(pairing.recordAfterProposal, null, 'preparing the complete enrollment proposal saves nothing');
      assert.deepEqual(pairing.approvalLines, [
        `A2A pairing saved: ${record}. It persists for later matching local sessions until you use dude a2a stop, then delete that file.`,
        `A2A paired, inactive: the TLS certificate or key could not be loaded. The standing pairing stays saved at ${record}; `
          + 'nothing was activated or retried. To revoke it, delete that file.',
      ], 'the typed approval saves the grant before startup; fixture PEM text then leaves it paired and inactive, never one-use or retried');
      assert.match(pairing.record, /^\{"version":1,"bindingSha256":"[0-9a-f]{64}"\}\n$/, 'exactly the closed, digest-only record');
      const fromRelease = path.relative(outDir, record);
      assert.ok(fromRelease.startsWith('..') || path.isAbsolute(fromRelease), 'the grant is kept beside the owner configuration, outside the workspace');
      assert.deepEqual(pairing.reuse, {
        resultType: 'failure',
        textResultForLlm: [
          'A2A automatic activation is not active: the TLS certificate or key could not be loaded.',
          'Activation: inactive. Nothing is live or retried; a standing pairing alone is not a connection.',
          'Next: correct the local cause, then request the profile again if you want to continue.',
        ].join('\n'),
      }, 'a later request uses the saved grant with no proposal, code, or approval, and never reports it as a live connection');
      assert.deepEqual(pairing.reuseLines, ['A2A automatic activation refused: the TLS certificate or key could not be loaded. Nothing was activated.'],
        'nothing could go live, so no standing-pairing notice was logged');
      assert.equal(pairing.recordAfterReuse, pairing.record, 'reuse neither rewrites nor removes the grant');
      assert.equal(pairing.imports, 1, 'still the one counted runtime import');
      assert.equal(pairing.sessionSends, 0, 'no model continuation through session.send');
    });
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.rmSync(owner, { recursive: true, force: true });
    assert.equal(fs.existsSync(outDir), false);
    assert.equal(fs.existsSync(owner), false);
    context.diagnostic('T028 test-owned release and owner roots removed after the fixture child closed; no real host or peer was used.');
  }
});

test('buildRelease stages a lint-clean core bundle with one profile per source and exact packaged config', () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-core-'));
  try {
    const result = buildRelease({ repoRoot, outDir, ref: 'v9.9.9' });
    const stagedFiles = listRelativeFiles(outDir);
    const canonicalConfig = fs.readFileSync(path.join(repoRoot, 'src/config/agent-models.json'));

    assert.ok(result.files.length > 20, `expected many files, got ${result.files.length}`);
    assert.deepEqual(stagedFiles.filter((rel) => /\.test\./.test(rel)), []);
    assert.deepEqual(
      stagedFiles.filter((rel) => (
        rel.startsWith('.claude/')
        || rel.startsWith('.github/agents-sdk/')
        || rel.startsWith('.github/config/')
      )),
      [],
    );
    for (const retiredRoot of ['.claude', '.github/agents-sdk', '.github/config']) {
      assert.equal(fs.existsSync(path.join(outDir, ...retiredRoot.split('/'))), false, `${retiredRoot} was created`);
    }
    assert.deepEqual(
      fs.readFileSync(path.join(outDir, '.github/skills/dude-engine/config/agent-models.json')),
      canonicalConfig,
    );
    assert.equal(fs.existsSync(path.join(outDir, '.github/config/agent-models.json')), false);

    const stems = fs.readdirSync(path.join(repoRoot, 'src/agents'))
      .filter((name) => name.endsWith('.agent.md'))
      .map((name) => name.slice(0, -'.agent.md'.length))
      .sort();
    assert.deepEqual(stems, ['dude', 'dude-reviewer', 'dude-spec-lead']);
    for (const stem of stems) assertCopilotProjection(repoRoot, outDir, stem);
    assert.deepEqual(
      stagedFiles.filter((rel) => rel.startsWith('.github/agents/')).sort(),
      stems.map(copilotAgentPath).sort(),
    );

    assert.equal(
      fs.readFileSync(path.join(outDir, '.github/skills/project/SKILL.md'), 'utf8'),
      PROJECT_STUB,
    );
    assert.equal(
      fs.readFileSync(path.join(outDir, '.dude/metadata/profile.md'), 'utf8'),
      PROFILE_STUB,
    );
    assert.match(PROFILE_STUB, /"installed": \{\}/);
    assert.doesNotMatch(PROFILE_STUB, /enabled_packs|inventory|digest|sha256/);
    const manifest = parseManifestDocument(
      fs.readFileSync(path.join(outDir, '.dude/metadata/bundle-manifest.md')),
      'staged manifest',
    );
    assert.equal(manifest.data.source_ref, 'latest');
    assert.equal(manifest.data.installed_ref, 'v9.9.9');
    assert.deepEqual(
      stagedFiles.filter((rel) => path.posix.basename(rel) === 'bundle-manifest.md'),
      ['.dude/metadata/bundle-manifest.md'],
      'must contain exactly one canonical manifest',
    );

    const canonicalArtifacts = {
      coordinator: '.github/agents/dude.agent.md',
      instructions: '.github/instructions/dude.instructions.md',
      'feature definition': '.github/skills/dude-feature-definition/SKILL.md',
      'work intake': '.github/skills/dude-work-intake/SKILL.md',
    };
    for (const [label, rel] of Object.entries(canonicalArtifacts)) {
      const text = fs.readFileSync(path.join(outDir, ...rel.split('/')), 'utf8');
      assert.match(text, /(?:@dude brainstorm <idea>|`brainstorm`)/, `${label} must expose brainstorm`);
      assert.match(text, /\.dude\/ideas\/<NNN>-<slug>\.md/, `${label} must use the canonical idea ledger`);
      assert.doesNotMatch(text, /\.dude\/brief/);
    }

    const stagedLint = path.join(outDir, '.github/skills/dude-lint/lint.mjs');
    const lint = spawnSync(process.execPath, [stagedLint, outDir], { encoding: 'utf8' });
    assert.equal(lint.status, 0, (lint.stdout || '') + (lint.stderr || ''));

    const stagedTextFiles = stagedFiles.filter((rel) => TEXT_EXTENSIONS.has(path.extname(rel).toLowerCase()));
    const missingTerminalNewline = stagedTextFiles.filter((rel) => {
      const bytes = fs.readFileSync(path.join(outDir, ...rel.split('/')));
      return bytes.length === 0 || bytes.at(-1) !== 0x0a;
    });
    assert.deepEqual(missingTerminalNewline, []);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('buildRelease requires canonical manifest metadata before altering output', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-source-'));
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-output-'));
  try {
    w(root, 'src/agents/dude.agent.md', '# invalid only after manifest check\n');
    w(outDir, 'keep.txt', 'existing output\n');

    assert.throws(
      () => buildRelease({ repoRoot: root, outDir, ref: 'v1.0.0' }),
      /canonical.*bundle-manifest|bundle-manifest.*required/i,
    );
    assert.equal(fs.readFileSync(path.join(outDir, 'keep.txt'), 'utf8'), 'existing output\n');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('buildRelease stages only release metadata from a source that carries a development base release record', () => {
  // Arrange
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-base-release-'));
  const root = path.join(sandbox, 'repo');
  const output = path.join(sandbox, 'release');
  try {
    fs.mkdirSync(root);
    writeReleaseFixture(root);
    const record = renderDevelopmentBaseRelease({ source_repo: 'owner/repo', base_release: 'v1.3.0' });
    w(root, BASE_RELEASE_PATH, record);

    // Act
    const result = buildRelease({ repoRoot: root, outDir: output, ref: 'v1.4.0' });

    // Assert
    assert.deepEqual(
      listRelativeFiles(path.join(output, '.dude')),
      ['metadata/bundle-manifest.md', 'metadata/profile.md'],
      'a release seeds only its manifest and profile',
    );
    assert.equal(result.files.includes(BASE_RELEASE_PATH), false);
    assert.deepEqual(
      parseManifestDocument(fs.readFileSync(path.join(output, '.dude/metadata/bundle-manifest.md')), 'staged manifest').data,
      { source_repo: 'owner/repo', source_ref: 'latest', installed_ref: 'v1.4.0' },
    );
    assert.equal(fs.readFileSync(path.join(output, '.dude/metadata/profile.md'), 'utf8'), PROFILE_STUB);
    assert.equal(fs.readFileSync(path.join(root, BASE_RELEASE_PATH), 'utf8'), record, 'the source record is untouched');
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('release CLI refuses output overlap with a disposable repository or its parent', () => {
  for (const output of ['.', '..']) {
    const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-overlap-'));
    const root = path.join(sandbox, 'repo');
    try {
      fs.mkdirSync(root);
      writeReleaseFixture(root);
      w(root, 'keep-repo.txt', 'repo\n');
      w(sandbox, 'keep-parent.txt', 'parent\n');

      const result = spawnSync(
        process.execPath,
        [path.join(repoRoot, 'scripts/build-release.mjs'), '--repo', '.', '--out', output],
        { cwd: root, encoding: 'utf8' },
      );
      assert.equal(result.status, 2, (result.stdout || '') + (result.stderr || ''));
      assert.match(result.stderr, /output.*overlap|overlap.*output|unsafe.*output/i);
      assert.equal(fs.readFileSync(path.join(root, 'keep-repo.txt'), 'utf8'), 'repo\n');
      assert.equal(fs.readFileSync(path.join(sandbox, 'keep-parent.txt'), 'utf8'), 'parent\n');
    } finally {
      fs.rmSync(sandbox, { recursive: true, force: true });
    }
  }
});

test('buildRelease rejects repository inputs and symlinked ancestors but permits dist', () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-boundaries-'));
  const root = path.join(sandbox, 'repo');
  try {
    fs.mkdirSync(root);
    writeReleaseFixture(root);
    for (const name of ['.github', DEFAULT_PACKS_PATH, 'scripts', 'docs']) {
      w(root, `${name}/keep.txt`, `${name}\n`);
    }
    for (const name of ['.dude', 'src', '.github', DEFAULT_PACKS_PATH, 'scripts', 'docs']) {
      assert.throws(
        () => buildRelease({ repoRoot: root, outDir: path.join(root, name) }),
        /unsafe release output/i,
        name,
      );
    }

    fs.symlinkSync(path.join(root, 'src'), path.join(sandbox, 'source-link'), 'dir');
    assert.throws(
      () => buildRelease({ repoRoot: root, outDir: path.join(sandbox, 'source-link/output') }),
      /unsafe release output/i,
    );
    assert.equal(fs.existsSync(path.join(root, 'src/output')), false);

    const dist = path.join(root, 'dist');
    const result = buildRelease({ repoRoot: root, outDir: dist, ref: 'v2.0.0' });
    assert.equal(result.out, dist);
    assert.ok(fs.existsSync(path.join(dist, '.github/agents/dude.agent.md')));
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('buildRelease atomically replaces an external output and preserves it on staging failure', () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-atomic-'));
  const root = path.join(sandbox, 'repo');
  const output = path.join(sandbox, 'release');
  const originalCopyFileSync = fs.copyFileSync;
  try {
    fs.mkdirSync(root);
    writeReleaseFixture(root);
    w(output, 'old.txt', 'old\n');
    buildRelease({ repoRoot: root, outDir: output });
    assert.equal(fs.existsSync(path.join(output, 'old.txt')), false);
    assert.ok(fs.existsSync(path.join(output, '.github/agents/dude.agent.md')));

    w(output, 'keep.txt', 'prior output\n');
    fs.copyFileSync = () => { throw new Error('injected staging failure'); };
    assert.throws(
      () => buildRelease({ repoRoot: root, outDir: output }),
      /injected staging failure/,
    );
    assert.equal(fs.readFileSync(path.join(output, 'keep.txt'), 'utf8'), 'prior output\n');
    assert.deepEqual(
      fs.readdirSync(sandbox).filter((name) => name.startsWith('.release.staging-')),
      [],
    );
  } finally {
    fs.copyFileSync = originalCopyFileSync;
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('listCoreOutputs plans one rendered profile per source, exact config bytes, and no dropped roots', () => {
  const outputs = listCoreOutputs(repoRoot);
  const byPath = new Map(outputs.map((output) => [output.relPath, output]));
  const configPath = '.github/skills/dude-engine/config/agent-models.json';
  const configOutput = byPath.get(configPath);

  assert.equal(Buffer.isBuffer(configOutput?.bytes), true);
  assert.equal(configOutput?.abs, undefined);
  assert.deepEqual(
    configOutput?.bytes,
    fs.readFileSync(path.join(repoRoot, 'src/config/agent-models.json')),
  );
  assert.equal(Boolean(byPath.get('.github/skills/dude-lint/lint.mjs')?.abs), true);
  assert.equal(byPath.get('.github/skills/dude-lint/lint.mjs')?.bytes, undefined);

  const stems = fs.readdirSync(path.join(repoRoot, 'src/agents'))
    .filter((name) => name.endsWith('.agent.md'))
    .map((name) => name.slice(0, -'.agent.md'.length));
  for (const stem of stems) {
    const profile = byPath.get(copilotAgentPath(stem));
    assert.equal(Buffer.isBuffer(profile?.bytes), true, `${stem} is rendered`);
    assert.equal(profile?.abs, undefined, `${stem} is not copied`);
  }
  assert.deepEqual(
    outputs.map(({ relPath }) => relPath),
    [...outputs.map(({ relPath }) => relPath)].sort(),
    'planned outputs are deterministically ordered',
  );
  assert.equal(new Set(outputs.map(({ relPath }) => relPath)).size, outputs.length);
  assert.deepEqual(
    outputs.map(({ relPath }) => relPath).filter((relPath) => (
      relPath.startsWith('.claude/')
      || relPath.startsWith('.github/agents-sdk/')
      || relPath.startsWith('.github/config/')
    )),
    [],
  );
});

test('buildRelease rejects malformed canonical config before staging and leaves prior output byte-identical', () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-invalid-config-'));
  const root = path.join(sandbox, 'repo');
  const output = path.join(sandbox, 'release');
  try {
    fs.mkdirSync(root);
    writeReleaseFixture(root);
    buildRelease({ repoRoot: root, outDir: output });
    const before = snapshotFiles(output);

    w(root, 'src/config/agent-models.json', '{ malformed JSON\n');
    assert.throws(
      () => buildRelease({ repoRoot: root, outDir: output }),
      /agent model configuration .*malformed JSON/i,
    );

    assert.deepEqual(snapshotFiles(output), before);
    assert.deepEqual(
      fs.readdirSync(sandbox).filter((name) => name.startsWith('.release.staging-')),
      [],
    );
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('buildRelease validates the complete core agent set before staging', () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-agent-set-'));
  const root = path.join(sandbox, 'repo');
  const output = path.join(sandbox, 'release');
  try {
    fs.mkdirSync(root);
    writeReleaseFixture(root);
    w(
      root,
      'src/agents/dude-twin.agent.md',
      AGENT_SOURCE.replace('agents: ["*"]\n', '').replace('model-class: inherit', 'model-class: balanced'),
    );
    w(output, 'keep.txt', 'prior output\n');
    const before = snapshotFiles(output);

    assert.throws(() => buildRelease({ repoRoot: root, outDir: output }), /duplicates display name 'Dude'/);

    assert.deepEqual(snapshotFiles(output), before);
    assert.deepEqual(
      fs.readdirSync(sandbox).filter((name) => name.startsWith('.release.staging-')),
      [],
    );
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('buildRelease is byte-stable across repeated valid disposable outputs', () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-determinism-'));
  const first = path.join(sandbox, 'first');
  const second = path.join(sandbox, 'second');
  try {
    const firstResult = buildRelease({ repoRoot, outDir: first, ref: 'v3.3.3' });
    const secondResult = buildRelease({ repoRoot, outDir: second, ref: 'v3.3.3' });

    assert.deepEqual(secondResult.files, firstResult.files);
    assert.deepEqual(snapshotFiles(second), snapshotFiles(first));
    assert.deepEqual(
      fs.readFileSync(path.join(second, '.github/skills/dude-engine/config/agent-models.json')),
      fs.readFileSync(path.join(repoRoot, 'src/config/agent-models.json')),
    );

    const extensionSources = listCoreSourceFiles(repoRoot)
      .filter(({ deployRel }) => deployRel.startsWith('.github/extensions/dude/'));
    const extensionOutputs = listCoreOutputs(repoRoot)
      .filter(({ relPath }) => relPath.startsWith('.github/extensions/dude/'));
    assert.ok(extensionSources.length > 0, 'the checked-in runtime has extension files to release');
    assert.deepEqual(
      extensionOutputs.map(({ relPath }) => relPath),
      extensionSources.map(({ deployRel }) => deployRel).sort(),
      'release output has exactly the source-planned extension runtime files',
    );
    for (const { abs, deployRel } of extensionSources) {
      const expected = fs.readFileSync(abs);
      assert.deepEqual(fs.readFileSync(path.join(first, ...deployRel.split('/'))), expected, deployRel);
      assert.deepEqual(fs.readFileSync(path.join(second, ...deployRel.split('/'))), expected, deployRel);
    }
    assert.deepEqual(
      extensionSources
        .map(({ deployRel }) => deployRel)
        .filter((relPath) => relPath.startsWith('.github/extensions/dude/ui/review/'))
        .map((relPath) => path.posix.basename(relPath))
        .sort(),
      [...REVIEW_UI_FILES],
      'release planning carries exactly the allowlisted Review static files',
    );
    assert.deepEqual(
      extensionSources
        .map(({ deployRel }) => deployRel)
        .filter((relPath) => relPath === '.github/extensions/dude/lib/review.mjs'
          || relPath.startsWith('.github/extensions/dude/lib/review/'))
        .map((relPath) => relPath.replace('.github/extensions/dude/', ''))
        .sort(),
      [...REVIEW_LIB_FILES],
      'release planning carries exactly the four adopted Review adapter files',
    );
    const noticePath = '.github/extensions/dude/ui/review/NOTICE.txt';
    const notice = fs.readFileSync(path.join(first, ...noticePath.split('/')), 'utf8');
    assert.equal(
      notice,
      fs.readFileSync(path.join(repoRoot, 'src/extensions/dude/ui/review/NOTICE.txt'), 'utf8'),
      'the complete adopted notice is copied byte-for-byte',
    );
    for (const required of [
      'MIT License',
      'Copyright (c) 2026 Enrique Gonzalez',
      'Permission is hereby granted, free of charge',
      'THE SOFTWARE IS PROVIDED "AS IS"',
      'There is no runtime connection to the source repository.',
    ]) assert.match(notice, new RegExp(required.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

    const staged = listRelativeFiles(first);
    assert.deepEqual(
      staged.filter((relPath) => (
        /(?:^|\/)(?:frontend|node_modules)(?:\/|$)/.test(relPath)
        || /(?:^|\/)(?:package(?:-lock)?\.json|build\.mjs)$/.test(relPath)
        || /\.test\.[^/]+$/.test(relPath)
        || relPath.endsWith('.map')
      )),
      [],
      'a consumer release contains runtime bytes, not source, tests, metadata, or tooling',
    );
    const implementation = fs.readFileSync(path.join(repoRoot, 'scripts/build-release.mjs'), 'utf8');
    assert.doesNotMatch(
      implementation,
      /from ['"]node:(?:child_process|http|https|net|tls)['"]/,
      'the release assembler has no process or network mechanism to install or build',
    );
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('a release recording packs_path is refused by an engine from before staged upgrades and gets every current core byte from a v1.14.0 engine in one reviewed invocation', async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-historical-bootstrap-'));
  const candidate = path.join(sandbox, 'candidate');
  const historical = path.join(sandbox, 'historical');
  const workspace = path.join(sandbox, 'workspace');
  const cache = path.join(sandbox, 'cache');
  try {
    buildRelease({ repoRoot, outDir: candidate, ref: 'v9.9.9' });
    initializeRepository(candidate, 'bootstrap');
    assert.equal(manifestFields(candidate).packs_path, DEFAULT_PACKS_PATH, "the release keeps this repository's catalog setting");

    const unrelatedExtensions = {
      '.github/extensions/other/deep/sentinel.txt': 'other extension bytes\n',
      '.github/extensions/dude-preview/extension.mjs': 'preview extension bytes\n',
      '.github/extensions/project-owned.txt': 'project extension root bytes\n',
    };
    /**
     * An install running one revision's upgrade engine, with project content and
     * a stale core profile, that records an older version.
     * @param {string} root @param {string} revision @param {typeof PRE_STAGING_ENGINE} engine
     */
    const install = (root, revision, engine) => {
      fs.mkdirSync(root);
      writeHistoricalUpgradeInstall(root, revision, engine);
      for (const [relPath, bytes] of Object.entries(unrelatedExtensions)) w(root, relPath, bytes);
      w(root, '.github/agents/dude.agent.md', 'historical core profile\n');
      w(root, '.github/skills/project/SKILL.md', fs.readFileSync(path.join(candidate, '.github/skills/project/SKILL.md')));
      w(root, '.dude/metadata/profile.md', fs.readFileSync(path.join(candidate, '.dude/metadata/profile.md')));
      w(
        root,
        '.dude/metadata/bundle-manifest.md',
        '# Bundle Manifest\n\n```json\n{\n  "source_repo": "fixture/candidate",\n  "source_ref": "bootstrap",\n  "installed_ref": "v0.0.0"\n}\n```\n',
      );
      initializeRepository(root, 'main');
    };
    fs.mkdirSync(cache);
    const env = { ...process.env, TMPDIR: cache, TEMP: cache, TMP: cache };

    // An engine from before staged upgrades cannot take this release at all.
    install(historical, PRE_FEATURE_UPGRADE_REVISION, PRE_STAGING_ENGINE);
    assertHistoricalRefusal({ workspace: historical, candidate, ref: 'bootstrap', env, planPath: path.join(sandbox, 'historical-plan.json') });

    // The supported path: the same install on v1.14.0, whose engine hands the
    // target manifest to this release's own staging.
    install(workspace, STAGED_UPGRADE_REVISION, STAGING_ENGINE);
    const unrelatedExtensionBytes = new Map(
      Object.keys(unrelatedExtensions).map((relPath) => [
        relPath,
        fs.readFileSync(path.join(workspace, ...relPath.split('/'))),
      ]),
    );
    const stagedUpgrade = path.join(workspace, '.github/skills/dude-bundle-upgrade/upgrade.mjs');
    const selection = ['--source', candidate, '--ref', 'bootstrap'];
    /** @param {string[]} args */
    const upgrade = (args) => spawnSync(process.execPath, [stagedUpgrade, ...args], { cwd: workspace, encoding: 'utf8', env });

    // A branch channel makes no release lookup.
    const stagedStatus = upgrade(['status', ...selection, '--format', 'json']);
    assert.equal(stagedStatus.status, 0, (stagedStatus.stdout || '') + (stagedStatus.stderr || ''));
    assert.equal(JSON.parse(stagedStatus.stdout).status, 'development');

    const headBefore = git(workspace, ['rev-parse', 'HEAD']).stdout.trim();
    const branchBefore = git(workspace, ['symbolic-ref', '--short', 'HEAD']).stdout.trim();
    const planned = upgrade(['plan', ...selection, '--format', 'json']);
    assert.equal(planned.status, 10, (planned.stdout || '') + (planned.stderr || ''));
    const plan = JSON.parse(planned.stdout);
    assert.deepEqual([plan.from_ref, plan.to_ref], ['v0.0.0', 'bootstrap']);
    const candidateCore = listRelativeFiles(candidate)
      .filter((relPath) => relPath.startsWith('.github/') && !relPath.startsWith('.github/skills/project/'));
    const extensionPaths = candidateCore.filter((relPath) => relPath.startsWith('.github/extensions/dude/'));
    assert.ok(extensionPaths.length > 0, 'release candidate contains Dude runtime files');
    assert.equal(fs.existsSync(path.join(workspace, '.github/extensions/dude')), false);
    const expectedCore = candidateCore.flatMap((relPath) => {
      const installed = path.join(workspace, ...relPath.split('/'));
      if (!fs.existsSync(installed)) return [[relPath, 'add']];
      return fs.readFileSync(installed).equals(fs.readFileSync(path.join(candidate, ...relPath.split('/'))))
        ? []
        : [[relPath, 'replace']];
    });
    for (const relPath of ['.github/agents/dude.agent.md', '.github/skills/dude-bundle-upgrade/upgrade.mjs']) {
      assert.ok(expectedCore.some(([changed, op]) => changed === relPath && op === 'replace'), relPath);
    }
    assert.deepEqual(
      plan.changes
        .filter((/** @type {{ group: string }} */ change) => change.group === 'core')
        .map((/** @type {{ path: string, op: string }} */ change) => [change.path, change.op]),
      expectedCore,
      'one preview adds or replaces every differing candidate core byte, including the whole Dude runtime',
    );
    assert.deepEqual(
      plan.changes
        .filter((/** @type {{ group: string }} */ change) => change.group !== 'core')
        .map((/** @type {{ path: string, op: string }} */ change) => [change.path, change.op]),
      [['.dude/metadata/bundle-manifest.md', 'replace'], [UPGRADE_LOG_PATH, 'add']],
      'only the installation records join the core',
    );
    assert.doesNotMatch(
      JSON.stringify(plan),
      /\b(?:migration|installer|registry)\b/i,
      'extension bootstrap has no alternate migration or installer state',
    );

    const applied = upgrade(['apply', '--plan', plan.id, '--confirm', 'confirm-upgrade', '--format', 'json']);
    assert.equal(applied.status, 0, (applied.stdout || '') + (applied.stderr || ''));
    assert.equal(JSON.parse(applied.stdout).outcome, 'applied');
    for (const relPath of candidateCore) {
      assert.deepEqual(
        fs.readFileSync(path.join(workspace, ...relPath.split('/'))),
        fs.readFileSync(path.join(candidate, ...relPath.split('/'))),
        `the v1.14.0 engine did not install candidate bytes for ${relPath}`,
      );
    }
    assert.deepEqual(
      listRelativeFiles(workspace)
        .filter((relPath) => relPath.startsWith('.github/extensions/dude/')),
      extensionPaths,
      'supported flow installs every and only candidate Dude extension runtime path',
    );
    for (const [relPath, bytes] of unrelatedExtensionBytes) {
      assert.deepEqual(fs.readFileSync(path.join(workspace, ...relPath.split('/'))), bytes, relPath);
    }
    // The release records packs_path; the project's own setting stays absent.
    assert.deepEqual(manifestFields(workspace), { source_repo: candidate, source_ref: 'bootstrap', installed_ref: 'bootstrap' });
    assert.equal(git(workspace, ['rev-parse', 'HEAD']).stdout.trim(), headBefore, 'the update made no commit');
    assert.equal(git(workspace, ['symbolic-ref', '--short', 'HEAD']).stdout.trim(), branchBefore, 'the branch is unchanged');
    assert.equal(git(workspace, ['diff', '--cached', '--name-only']).stdout, '', 'nothing is staged');
    const uncommitted = git(workspace, ['status', '--porcelain', '--untracked-files=all']).stdout;
    assert.deepEqual(
      uncommitted.split('\n').filter(Boolean).map((line) => line.slice(3)).sort(),
      plan.changes.map((/** @type {{ path: string }} */ change) => change.path).sort(),
      'exactly the reviewed paths changed, and they stay uncommitted',
    );

    // A subsequent normal @dude upgrade, now through the installed current
    // engine, prepares again from the full core inventory and stops at a true
    // no-op without another apply.
    const finalStatus = upgrade(['status', ...selection, '--format', 'json']);
    assert.equal(finalStatus.status, 0, (finalStatus.stdout || '') + (finalStatus.stderr || ''));
    assert.equal(JSON.parse(finalStatus.stdout).status, 'development');
    const finalPlan = upgrade(['plan', ...selection, '--format', 'json']);
    assert.equal(finalPlan.status, 0, (finalPlan.stdout || '') + (finalPlan.stderr || ''));
    assert.equal(JSON.parse(finalPlan.stdout).status, 'nothing_to_update', 'the supported follow-up preview is a true no-op');
    assert.equal(git(workspace, ['status', '--porcelain', '--untracked-files=all']).stdout, uncommitted);

    writeBootstrapPack(workspace);
    const composePath = path.join(workspace, '.github/skills/dude-compose/compose.mjs');
    const compose = await import(`${pathToFileURL(composePath).href}?historical-bootstrap`);
    const added = await compose.cmdAdd({
      root: workspace,
      library: path.join(workspace, DEFAULT_PACKS_PATH),
      name: 'bootstrap',
      force: false,
      fetch: false,
    });
    assert.equal(added.ok, true, added.error);

    const packSource = fs.readFileSync(
      path.join(workspace, DEFAULT_PACKS_PATH, 'bootstrap/agents/dude-pack-bootstrap-worker.agent.md'),
    );
    const modelLoader = await import(
      `${pathToFileURL(path.join(workspace, '.github/skills/dude-engine/lib/agent-model-map.mjs')).href}?historical-bootstrap`,
    );
    const renderer = await import(
      `${pathToFileURL(path.join(workspace, '.github/skills/dude-engine/lib/agent-projection.mjs')).href}?historical-bootstrap`,
    );
    const config = modelLoader.loadAgentModelConfig(
      path.join(workspace, '.github/skills/dude-engine/config/agent-models.json'),
    );
    const expectedProfile = renderer.renderCopilotAgent(
      renderer.parseAgentSource(packSource, {
        stem: 'dude-pack-bootstrap-worker',
        config,
      }),
      config,
    );
    const packProfile = path.join(
      workspace,
      '.github/agents/dude-pack-bootstrap-worker.agent.md',
    );
    assert.deepEqual(fs.readFileSync(packProfile), expectedProfile);
    assert.equal(fs.readFileSync(packProfile, 'utf8').includes('model-class'), false);
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('a development build recording packs_path is refused by an engine from before the base release record, and a v1.14.0 development install records its base release in one reviewed upgrade', () => {
  // Arrange: a development candidate built by the real source builder from the
  // current source and this repository's manifest, with its own release history.
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-base-release-bootstrap-'));
  const candidate = path.join(sandbox, 'candidate');
  const older = path.join(sandbox, 'older');
  const workspace = path.join(sandbox, 'workspace');
  const cache = path.join(sandbox, 'cache');
  const recordPath = path.join(workspace, ...BASE_RELEASE_PATH.split('/'));
  try {
    fs.cpSync(path.join(repoRoot, 'src'), path.join(candidate, 'src'), { recursive: true });
    w(
      candidate,
      '.dude/metadata/bundle-manifest.md',
      fs.readFileSync(path.join(repoRoot, '.dude/metadata/bundle-manifest.md')),
    );
    initializeRepository(candidate, 'main');
    git(candidate, ['tag', 'v1.2.0']);
    git(candidate, ['commit', '--quiet', '--allow-empty', '-m', 'release candidate']);
    git(candidate, ['tag', 'v1.3.0']);
    git(candidate, ['tag', 'v1.4.0-rc1']);
    const built = buildDev({ repoRoot: candidate });
    assert.deepEqual(built.baseRelease, { release: 'v1.3.0', reason: null });
    git(candidate, ['add', '--all']);
    git(candidate, ['commit', '--quiet', '-m', 'development build']);
    assert.equal(manifestFields(candidate).packs_path, DEFAULT_PACKS_PATH, "the build keeps this repository's catalog setting");

    /**
     * An existing development install running one revision's upgrade engine.
     * @param {string} root @param {string} revision @param {typeof PRE_STAGING_ENGINE} engine
     */
    const install = (root, revision, engine) => {
      fs.mkdirSync(root);
      writeHistoricalUpgradeInstall(root, revision, engine);
      w(root, '.github/skills/project/SKILL.md', PROJECT_STUB);
      w(root, '.dude/metadata/profile.md', PROFILE_STUB);
      w(
        root,
        '.dude/metadata/bundle-manifest.md',
        '# Bundle Manifest\n\n```json\n{\n  "source_repo": "fixture/earlier-source",\n  "source_ref": "main",\n  "installed_ref": "main"\n}\n```\n',
      );
      initializeRepository(root, 'main');
    };
    fs.mkdirSync(cache);
    const selection = ['--source', candidate, '--ref', 'main'];
    const env = {
      ...process.env,
      TMPDIR: cache,
      TEMP: cache,
      TMP: cache,
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'core.autocrlf',
      GIT_CONFIG_VALUE_0: 'false',
    };

    // Act + Assert: the engine from before the record cannot take this build at all.
    install(older, PRE_BASE_RELEASE_UPGRADE_REVISION, PRE_STAGING_ENGINE);
    assertHistoricalRefusal({ workspace: older, candidate, ref: 'main', env, planPath: path.join(sandbox, 'older-engine-plan.json') });

    // The supported path: the same development install on v1.14.0. One reviewed
    // preview brings the current core and the base release record, and nothing
    // is written before its confirmation.
    install(workspace, STAGED_UPGRADE_REVISION, STAGING_ENGINE);
    const upgradeScript = path.join(workspace, '.github/skills/dude-bundle-upgrade/upgrade.mjs');
    /** @param {string[]} args */
    const upgrade = (args) => spawnSync(process.execPath, [upgradeScript, ...args], { cwd: workspace, encoding: 'utf8', env });
    const headBefore = git(workspace, ['rev-parse', 'HEAD']).stdout.trim();
    const branchBefore = git(workspace, ['symbolic-ref', '--short', 'HEAD']).stdout.trim();
    const preview = upgrade(['plan', ...selection]);
    assert.equal(preview.status, 10, `${preview.stdout}${preview.stderr}`);
    assert.ok(preview.stdout.includes('Base release record: (none) -> v1.3.0\n'), preview.stdout);
    const planned = upgrade(['plan', ...selection, '--format', 'json']);
    assert.equal(planned.status, 10, `${planned.stdout}${planned.stderr}`);
    const recordPlan = JSON.parse(planned.stdout);
    assert.deepEqual(recordPlan.base_release, { from: null, to: 'v1.3.0', changed: true });
    assert.deepEqual(
      recordPlan.changes
        .filter((/** @type {{ group: string }} */ change) => change.group === 'metadata')
        .map((/** @type {{ path: string, op: string }} */ change) => [change.path, change.op]),
      [['.dude/metadata/bundle-manifest.md', 'replace'], [BASE_RELEASE_PATH, 'add'], [UPGRADE_LOG_PATH, 'add']],
    );
    assert.ok(
      recordPlan.changes.some((/** @type {{ path: string, op: string }} */ change) => (
        change.path === '.github/skills/dude-bundle-upgrade/upgrade.mjs' && change.op === 'replace')),
      'the same preview replaces the v1.14.0 engine',
    );
    const unconfirmed = upgrade(['apply', '--plan', recordPlan.id, '--format', 'json']);
    assert.equal(unconfirmed.status, 40, `${unconfirmed.stdout}${unconfirmed.stderr}`);
    assert.equal(fs.existsSync(recordPath), false, 'the record was written before confirmation');
    assert.equal(git(workspace, ['rev-parse', 'HEAD']).stdout.trim(), headBefore);
    assert.equal(git(workspace, ['status', '--porcelain']).stdout, '');

    const applied = upgrade(['apply', '--plan', recordPlan.id, '--confirm', 'confirm-upgrade', '--format', 'json']);
    assert.equal(applied.status, 0, `${applied.stdout}${applied.stderr}`);
    assert.equal(JSON.parse(applied.stdout).outcome, 'applied');
    assert.equal(
      fs.readFileSync(recordPath, 'utf8'),
      renderDevelopmentBaseRelease({ source_repo: candidate, base_release: 'v1.3.0' }),
    );
    // The build records packs_path; the install's own setting stays absent.
    assert.deepEqual(manifestFields(workspace), { source_repo: candidate, source_ref: 'main', installed_ref: 'main' });
    assert.deepEqual(
      fs.readFileSync(upgradeScript),
      fs.readFileSync(path.join(candidate, '.github/skills/dude-bundle-upgrade/upgrade.mjs')),
      'the current upgrade engine is installed',
    );
    // The record, its log entry, and the core stay uncommitted on the same branch and commit.
    assert.equal(git(workspace, ['rev-parse', 'HEAD']).stdout.trim(), headBefore);
    assert.equal(git(workspace, ['symbolic-ref', '--short', 'HEAD']).stdout.trim(), branchBefore);
    assert.equal(git(workspace, ['diff', '--cached', '--name-only']).stdout, '');
    const uncommitted = git(workspace, ['status', '--porcelain', '--untracked-files=all']).stdout;
    assert.deepEqual(
      uncommitted.split('\n').filter(Boolean).map((line) => line.slice(3)).sort(),
      recordPlan.changes.map((/** @type {{ path: string }} */ change) => change.path).sort(),
    );

    // A later normal upgrade, through the installed current engine, is a true no-op.
    const finalPlan = upgrade(['plan', ...selection, '--format', 'json']);
    assert.equal(finalPlan.status, 0, `${finalPlan.stdout}${finalPlan.stderr}`);
    assert.equal(JSON.parse(finalPlan.stdout).status, 'nothing_to_update');
    assert.equal(
      git(workspace, ['status', '--porcelain', '--untracked-files=all']).stdout,
      uncommitted,
      'the no-op preview wrote nothing',
    );
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('Feature 099 T001: buildRelease excludes .dude/attachments/ and ships attachment modules without tests', async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-rel-attachments-'));
  const fixtureRepo = path.join(sandbox, 'fixture-repo');
  const fixtureOut = path.join(sandbox, 'fixture-out');
  const realOut = path.join(sandbox, 'real-out');
  try {
    // 1. A source repository containing workspace `.dude/attachments/<NNN>-<slug>/*`
    //    never packages `.dude/attachments/` into the core release output.
    fs.mkdirSync(fixtureRepo);
    writeReleaseFixture(fixtureRepo);
    const sampleLog = 'error: timeout\n';
    const samplePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    w(fixtureRepo, '.dude/attachments/001-demo/error-log.txt', sampleLog);
    w(fixtureRepo, '.dude/attachments/001-demo/screen.png', samplePng);

    const fixtureResult = buildRelease({ repoRoot: fixtureRepo, outDir: fixtureOut, ref: 'v1.9.0' });
    assert.deepEqual(
      listRelativeFiles(path.join(fixtureOut, '.dude')),
      ['metadata/bundle-manifest.md', 'metadata/profile.md'],
      'core release emits only .dude/metadata/, excluding .dude/attachments/',
    );
    assert.equal(fs.existsSync(path.join(fixtureOut, '.dude', 'attachments')), false);
    assert.equal(fixtureResult.files.some((rel) => rel.startsWith('.dude/attachments/')), false);
    assert.equal(fs.readFileSync(path.join(fixtureRepo, '.dude/attachments/001-demo/error-log.txt'), 'utf8'), sampleLog);
    assert.deepEqual(fs.readFileSync(path.join(fixtureRepo, '.dude/attachments/001-demo/screen.png')), samplePng);

    // 2. The real repository stages attachments.mjs, commit-attachments.mjs,
    //    publish-first-capture.mjs, and workspace-paths.mjs byte-identically,
    //    with zero *.test.mjs and zero .dude/attachments/ shipped.
    const realResult = buildRelease({ repoRoot, outDir: realOut, ref: 'v9.9.9' });
    const stagedFiles = listRelativeFiles(realOut);
    assert.equal(stagedFiles.some((rel) => rel.startsWith('.dude/attachments/')), false);
    assert.equal(stagedFiles.some((rel) => /\.test\.mjs$/.test(rel)), false);

    const attachmentRuntimePairs = [
      ['src/skills/dude-engine/lib/workspace-paths.mjs', '.github/skills/dude-engine/lib/workspace-paths.mjs'],
      ['src/skills/dude-feature-definition/attachments.mjs', '.github/skills/dude-feature-definition/attachments.mjs'],
      ['src/skills/dude-feature-definition/publish-first-capture.mjs', '.github/skills/dude-feature-definition/publish-first-capture.mjs'],
      ['src/skills/dude-feature-definition/commit-attachments.mjs', '.github/skills/dude-feature-definition/commit-attachments.mjs'],
    ];
    for (const [sourceRel, deployRel] of attachmentRuntimePairs) {
      assert.equal(realResult.files.includes(deployRel), true, `${deployRel} ships`);
      assert.deepEqual(
        fs.readFileSync(path.join(realOut, ...deployRel.split('/'))),
        fs.readFileSync(path.join(repoRoot, ...sourceRel.split('/'))),
        `${deployRel} matches ${sourceRel} byte-for-byte`,
      );
    }
    for (const testName of ['attachments.test.mjs', 'commit-attachments.test.mjs', 'publish-first-capture.test.mjs']) {
      assert.equal(fs.statSync(path.join(repoRoot, 'src/skills/dude-feature-definition', testName)).isFile(), true, testName);
      assert.equal(realResult.files.includes(`.github/skills/dude-feature-definition/${testName}`), false, `${testName} excluded`);
    }

    const stagedPaths = await import(
      pathToFileURL(path.join(realOut, '.github/skills/dude-engine/lib/workspace-paths.mjs')).href,
    );
    assert.equal(stagedPaths.WORKSPACE_PATHS.ATTACHMENTS_DIR, '.dude/attachments');
    const stagedAttachments = await import(
      pathToFileURL(path.join(realOut, '.github/skills/dude-feature-definition/attachments.mjs')).href,
    );
    assert.equal(typeof stagedAttachments.sanitizeAttachmentFilename, 'function');
    assert.equal(typeof stagedAttachments.validateAttachmentBytes, 'function');
    assert.equal(typeof stagedAttachments.readStagedAttachmentManifest, 'function');
    await import(
      pathToFileURL(path.join(realOut, '.github/skills/dude-feature-definition/commit-attachments.mjs')).href,
    );
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});
