// @ts-check
/**
 * Command tests for set-dependencies.mjs: only the two lines and one log line
 * change, and whatever is refused or fails leaves every byte as it was.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SCRIPT = path.join(REPO, 'src/skills/dude-feature-definition/set-dependencies.mjs');
const CONFIG = fs.readFileSync(path.join(REPO, 'src/config/agent-models.json'));
const GOAL = '.dude/ideas/004-goal.md';

/** @type {string[]} */
const scratch = [];
after(() => {
  for (const directory of scratch) fs.rmSync(directory, { recursive: true, force: true });
});

/** @param {string} root @param {string} relative @param {string | Buffer} content */
function write(root, relative, content) {
  const target = path.join(root, ...relative.split('/'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

/**
 * @param {string} slug
 * @param {{ status?: string, specPath?: string, lines?: string, logInside?: boolean, newline?: string }} [options]
 */
function idea(slug, { status = 'draft', specPath = '', lines = '', logInside = false, newline = '\n' } = {}) {
  const log = '## Coordinator Log\n\n- 2026-12-01T10:00:00Z - brainstorm: Captured.\n';
  const managedEnd = '<!-- dude:managed:end -->\n';
  return [
    `---\ntitle: ${slug}\nslug: ${slug}\nstatus: ${status}\nspec_path: ${specPath}\n${lines}work_intent: create\n---\n\n`,
    '## Idea\n\nTest intent.\n\n<!-- dude:managed:start -->\n## Notes\n\n- None.\n\n',
    logInside ? `${log}${managedEnd}` : `${managedEnd}\n${log}`,
  ].join('').replaceAll('\n', newline);
}

/** A workspace that passes lint: `beta` needs `alpha`, `closed` is Closed. @param {string} goal */
function workspace(goal) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-set-dependencies-'));
  scratch.push(directory);
  const root = path.join(directory, 'workspace');
  write(root, '.dude/metadata/bundle-manifest.md', '# Bundle Manifest\n\n```json\n{"source_repo":"x","source_ref":"main"}\n```\n');
  write(root, '.dude/metadata/profile.md', '# Install Profile\n\n```json\n{"installed":{}}\n```\n');
  write(root, '.github/skills/dude-engine/config/agent-models.json', CONFIG);
  write(root, '.github/skills/dude-engine/SKILL.md', '---\nname: dude-engine\ndescription: "fixture"\n---\n');
  if (goal.includes('status: defined')) write(root, '.dude/specs/004-goal/spec.md', '# Spec\n');
  write(root, '.dude/ideas/001-alpha.md', idea('alpha'));
  write(root, '.dude/ideas/002-beta.md', idea('beta', { lines: 'depends-on: alpha\n' }));
  write(root, '.dude/ideas/003-closed.md', idea('closed', { status: 'resolved' }));
  write(root, GOAL, goal);
  return root;
}

/** @param {string} root */
function snapshot(root) {
  return fs.readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()
    .map((file) => [file, fs.readFileSync(file, 'utf8')]);
}

/** @param {string} root @param {string} ideaPath @param {string[]} args */
function run(root, ideaPath, ...args) {
  return spawnSync(process.execPath, [SCRIPT, '--root', root, '--idea', ideaPath, ...args], { encoding: 'utf8' });
}

/** Save values that have to be accepted, and blank the times of the new log lines. @param {string} root @param {string[]} args */
function save(root, ...args) {
  const result = run(root, GOAL, ...args);
  assert.deepEqual([result.status, result.stderr], [0, '']);
  const text = fs.readFileSync(path.join(root, GOAL), 'utf8');
  return {
    printed: JSON.parse(result.stdout),
    text: text.replace(/^- \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ( - brainstorm: Changed )/gm, '- <time>$1'),
  };
}

test('only the two lines and one log line change, with the log inside or after the managed region', () => {
  for (const options of [
    { logInside: true },
    { status: 'defined', specPath: '.dude/specs/004-goal/spec.md', newline: '\r\n' },
  ]) {
    const root = workspace(idea('goal', options));
    const event = '- 2026-12-01T10:00:00Z - brainstorm: Captured.\n';
    /** @param {string} lines @param {string[]} changes */
    const expected = (lines, ...changes) => idea('goal', { ...options, lines }).replace(
      event.replace('\n', options.newline ?? '\n'),
      [event, ...changes.map((change) => `- <time> - brainstorm: Changed ${change}.\n`)].join('')
        .replaceAll('\n', options.newline ?? '\n'),
    );
    const marked = 'depends-on from none to `beta, alpha` and epic from none to `true`';
    const shorter = 'depends-on from `beta, alpha` to `beta`';
    const cleared = 'depends-on from `beta` to none and epic from `true` to none';

    assert.deepEqual(save(root, '--epic', 'true', '--depends-on', 'beta, alpha'), {
      printed: { ideaPath: GOAL, dependsOn: ['beta', 'alpha'], epic: true },
      text: expected('depends-on: beta, alpha\nepic: true\n', marked),
    });
    assert.deepEqual(save(root, '--depends-on', 'beta'), {
      printed: { ideaPath: GOAL, dependsOn: ['beta'], epic: true },
      text: expected('depends-on: beta\nepic: true\n', marked, shorter),
    }, 'what is not given stays');
    assert.deepEqual(save(root, '--depends-on', '', '--epic', 'false'), {
      printed: { ideaPath: GOAL, dependsOn: [], epic: false },
      text: expected('', marked, shorter, cleared),
    });
  }
});

test('a dependency without an idea, on itself, in a loop, or newly on a Closed item is refused, and no byte changes', () => {
  const root = workspace(idea('goal'));
  const before = snapshot(root);
  for (const [ideaPath, args, reason] of /** @type {Array<[string, string[], string]>} */ ([
    [GOAL, ['--depends-on', 'alpha, missing'], "no idea has the slug 'missing'"],
    [GOAL, ['--depends-on', 'goal'], "'goal' would wait for itself: goal -> goal"],
    ['.dude/ideas/001-alpha.md', ['--depends-on', 'beta'], "'alpha' would wait for itself: alpha -> beta -> alpha"],
    [GOAL, ['--depends-on', 'closed'], "'closed' is Closed, so nothing new can depend on it unless it is reopened"],
    [GOAL, ['--epic', 'yes'], '--epic must be true or false'],
    [GOAL, [], 'expected --root and --idea, and --depends-on, --epic, or both'],
  ])) {
    const result = run(root, ideaPath, ...args);
    assert.deepEqual([result.status, result.stdout, result.stderr], [1, '', `[FAIL] ${reason}\n`]);
    assert.deepEqual(snapshot(root), before, reason);
  }
});

test('a dependency on an item that was closed later stays and can be removed', () => {
  const root = workspace(idea('goal', { lines: 'depends-on: closed\n' }));
  assert.deepEqual(save(root, '--depends-on', 'closed, alpha').printed.dependsOn, ['closed', 'alpha']);
  assert.deepEqual(save(root, '--depends-on', 'alpha').printed.dependsOn, ['alpha']);
});

test('the same values write nothing, and a lint failure after the write restores every byte', () => {
  const root = workspace(idea('goal', { lines: 'depends-on: alpha beta\nepic: true\n' }));
  const before = snapshot(root);
  assert.deepEqual(save(root, '--depends-on', 'alpha, beta', '--epic', 'true').printed, {
    ideaPath: GOAL, dependsOn: ['alpha', 'beta'], epic: true,
  });
  assert.deepEqual(snapshot(root), before);

  fs.rmSync(path.join(root, '.dude/metadata/bundle-manifest.md'));
  const unlinted = snapshot(root);
  const result = run(root, GOAL, '--epic', 'false');
  assert.deepEqual([result.status, result.stdout, result.stderr], [1, '', '[FAIL] dude-lint failed\n']);
  assert.deepEqual(snapshot(root), unlinted);
});
