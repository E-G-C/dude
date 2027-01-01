// @ts-check
/**
 * Command tests for set-dependencies.mjs: only the two lines and one log line
 * change, a request from Canvas also creates the new drafts, and whatever is
 * refused or fails leaves every byte as it was.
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

/** An idea without the times of the new log lines. @param {string} root @param {string} ideaPath */
function readIdea(root, ideaPath) {
  return fs.readFileSync(path.join(root, ideaPath), 'utf8')
    .replace(/^- \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ( - brainstorm: (?:Changed |Captured in Canvas))/gm, '- <time>$1');
}

/** Save values that have to be accepted. @param {string} root @param {string[]} args */
function save(root, ...args) {
  const result = run(root, GOAL, ...args);
  assert.deepEqual([result.status, result.stderr], [0, '']);
  return { printed: JSON.parse(result.stdout), text: readIdea(root, GOAL) };
}

/** Run the script with a request file, as Canvas writes it. @param {string} root @param {unknown} request */
function runRequest(root, request) {
  const file = path.join(path.dirname(root), 'request.json');
  fs.writeFileSync(file, JSON.stringify(request));
  return spawnSync(process.execPath, [SCRIPT, '--root', root, '--request', file], { encoding: 'utf8' });
}

/** Save a request that has to be accepted. @param {string} root @param {unknown} request */
function saveRequest(root, request) {
  const result = runRequest(root, request);
  assert.deepEqual([result.status, result.stderr], [0, '']);
  return JSON.parse(result.stdout);
}

/** @param {string} text without any emoji @param {number} characters */
const filled = (text, characters) => text + '🙂'.repeat(characters - text.length);
/** @param {object[]} features @param {object} [more] */
const plan = (features, more) => ({ mode: 'plan_epic', action: 'save', name: 'Share a work list', features, ...more });
/** @param {object[]} prerequisites @param {object} [target] */
const links = (prerequisites, target = { kind: 'idea', ideaPath: GOAL }) => ({ action: 'set-dependencies', target, prerequisites });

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
  assert.deepEqual([result.status, result.stdout], [1, '']);
  assert.match(result.stderr, /^\[FAIL\] dude-lint failed: .*bundle-manifest\.md.*\n$/);
  assert.deepEqual(snapshot(root), unlinted);
});

test('a plan creates its features and then the Epic, and changes only the rows with another list', () => {
  const root = workspace(idea('goal', { lines: 'depends-on: closed, alpha\n' }));
  write(root, '.dude/ideas/009-later.md', idea('later'));
  const before = snapshot(root);
  const goal = 'Show a "work list" that people can share.\n\n- It prints well.';
  const [testScenarios, long] = [filled('Choose three columns.\nPrint the export. ', 4_000), filled('Choose the columns ', 80)];

  assert.deepEqual(saveRequest(root, plan([
    { ideaPath: '.dude/ideas/002-beta.md' },
    { title: '"Créer" l’export', waitsFor: ['beta', 'later'] },
    { title: long, waitsFor: [] },
    { ideaPath: GOAL, waitsFor: ['creer-l-export', 'closed'] },
  ], { goal, testScenarios })), {
    created: ['.dude/ideas/010-creer-l-export.md', '.dude/ideas/011-choose-the-columns.md', '.dude/ideas/012-share-a-work-list.md'],
    added: {
      'creer-l-export': ['beta', 'later'],
      goal: ['creer-l-export'],
      'share-a-work-list': ['beta', 'creer-l-export', 'choose-the-columns', 'goal'],
    },
    removed: { goal: ['alpha'] },
  });

  /** @param {string} title @param {string} lines @param {string} intent @param {string} question @param {string} notes */
  const draft = (title, lines, intent, question, notes) => `---
title: "${title}"
${lines}---

# Idea: ${title}

## Idea

${intent}

## Open Questions

${question}

## Assumptions

None.

<!-- dude:managed:start -->
## Brainstorm Notes

${notes}
<!-- dude:managed:end -->

## Coordinator Log

- <time> - brainstorm: Captured in Canvas.
`;
  const question = '1. What should this feature do?\n   Answer:', notes = 'Planned with the Epic “Share a work list”';
  assert.equal(readIdea(root, '.dude/ideas/010-creer-l-export.md'), draft('"Créer" l’export',
    'slug: creer-l-export\nstatus: draft\nspec_path:\ndepends-on: beta, later\n', '"Créer" l’export', question, notes));
  assert.equal(readIdea(root, '.dude/ideas/011-choose-the-columns.md'), draft(long,
    'slug: choose-the-columns\nstatus: draft\nspec_path:\n', long, question, notes));
  assert.equal(readIdea(root, '.dude/ideas/012-share-a-work-list.md'), draft('Share a work list',
    'slug: share-a-work-list\nstatus: draft\nspec_path:\ndepends-on: beta, creer-l-export, choose-the-columns, goal\nepic: true\n',
    `Share a work list\n\nGoal:\n${goal}\n\nTest scenarios:\n${testScenarios}`, 'None.', 'None.'));
  assert.equal(readIdea(root, GOAL), idea('goal', { lines: 'depends-on: closed, creer-l-export\n' })
    + '- <time> - brainstorm: Changed depends-on from `closed, alpha` to `closed, creer-l-export`.\n');
  const kept = new Map(snapshot(root));
  assert.deepEqual(before.filter(([file, text]) => kept.get(file) !== text).map(([file]) => file), [path.join(root, GOAL)]);

  saveRequest(root, plan([], { name: 'Only a name' }));
  assert.equal(readIdea(root, '.dude/ideas/013-only-a-name.md'), draft('Only a name',
    'slug: only-a-name\nstatus: draft\nspec_path:\nepic: true\n', 'Only a name',
    '1. What should these features achieve together?\n   Answer:', 'None.'));
});

test('an Epic has each text as typed, in a code block only if it would break the file, and can still be changed', () => {
  const root = workspace(idea('goal'));
  const plain = 'Run this. #later\n### Details\n```bash\n# install\nnpm ci\n```';
  for (const [goal, fence] of [
    [plain, ''], ['# Plan\nPrint it.', '```'], [`${plain}\n ## Coordinator Log`, '````'],
    ['Type <!-- and check that the editor closes it.', '```'], ['```bash\nnpm test', '````'],
  ]) {
    const { created: [epic] } = saveRequest(root, plan([], { name: `Epic ${fence.length} ${goal.length}`, goal, testScenarios: 'Print it.' }));
    const block = fence ? `${fence}\n${goal}\n${fence}` : goal, text = readIdea(root, epic);
    assert.ok(text.includes(`\n\nGoal:\n${block}\n\nTest scenarios:\nPrint it.\n\n## Open Questions\n`), text);
    saveRequest(root, links([{ ideaPath: GOAL }], { kind: 'idea', ideaPath: epic }));
  }
  const { created: [feature] } = saveRequest(root, links([{ title: '# Export' }]));
  assert.ok(readIdea(root, feature).includes('\n## Idea\n\n```\n# Export\n```\n\n## Open Questions\n'));
});

test('a link to an item that does not exist stops a request instead of getting lost, but an old loop can be removed', () => {
  const root = workspace(idea('goal', { lines: 'depends-on: goal, absent\n' }));
  const before = snapshot(root), result = runRequest(root, links([]));
  assert.deepEqual([result.status, result.stdout, result.stderr], [1, '', "[FAIL] no idea has the slug 'absent'\n"]);
  assert.deepEqual(snapshot(root), before);
  write(root, GOAL, idea('goal', { lines: 'depends-on: goal, closed\n' }));
  assert.deepEqual(saveRequest(root, links([])).removed, { goal: ['goal', 'closed'] });
});

test('a request replaces, keeps, or clears what a draft or a defined item waits for, with new titles', () => {
  for (const { options, target, notes } of [
    { options: { lines: 'depends-on: closed, alpha\n' }, target: { kind: 'idea', ideaPath: GOAL }, notes: 'Planned for “goal”' },
    {
      options: { status: 'defined', specPath: '.dude/specs/004-goal/spec.md', lines: 'depends-on: closed, alpha\nepic: true\n' },
      target: { kind: 'feature', ideaPath: GOAL, specPath: '.dude/specs/004-goal/spec.md' },
      notes: 'Planned with the Epic “goal”',
    },
  ]) {
    const root = workspace(idea('goal', options));
    const closed = { ideaPath: '.dude/ideas/003-closed.md' }, alpha = { ideaPath: '.dude/ideas/001-alpha.md' };
    const before = snapshot(root);
    assert.deepEqual(saveRequest(root, links([alpha, closed], target)), { created: [], added: {}, removed: {} });
    assert.deepEqual(snapshot(root), before, 'the same links in another order write nothing');

    assert.deepEqual(saveRequest(root, links([closed, { title: 'Ask the source first' }], target)), {
      created: ['.dude/ideas/005-ask-the-source-first.md'], added: { goal: ['ask-the-source-first'] }, removed: { goal: ['alpha'] },
    });
    const created = readIdea(root, '.dude/ideas/005-ask-the-source-first.md');
    assert.ok(created.includes(`\n${notes}\n`) && created.includes('\n1. What should this feature do?\n   Answer:\n'), created);
    assert.deepEqual(saveRequest(root, links([], target)), {
      created: [], added: {}, removed: { goal: ['closed', 'ask-the-source-first'] },
    });
    assert.equal(readIdea(root, GOAL), idea('goal', { ...options, lines: options.lines.replace(/^depends-on.*\n/, '') }) + [
      '- <time> - brainstorm: Changed depends-on from `closed, alpha` to `closed, ask-the-source-first`.\n',
      '- <time> - brainstorm: Changed depends-on from `closed, ask-the-source-first` to none.\n',
    ].join(''));
  }
});

test('a request that no longer fits or that Canvas would not send is refused with the reason, and no byte changes', () => {
  const root = workspace(idea('goal', { status: 'defined', specPath: '.dude/specs/004-goal/spec.md' }));
  write(root, '.dude/ideas/998-last.md', idea('last'));
  const older = '.dude/ideas/006-older.md';
  write(root, older, idea('older', { lines: 'depends-on: alpha, api_v2\n' }));
  const before = snapshot(root);
  const alpha = '.dude/ideas/001-alpha.md', closed = '.dude/ideas/003-closed.md', goal = { kind: 'feature', ideaPath: GOAL };
  for (const [request, reason] of /** @type {Array<[unknown, string]>} */ ([
    [plan([{ title: 'One too many', waitsFor: [] }]), 'lifecycle identity range 001-999 is exhausted'],
    [plan([{ ideaPath: '.dude/ideas/005-missing.md' }]), 'idea ledger does not exist: .dude/ideas/005-missing.md'],
    [plan([{ ideaPath: alpha, waitsFor: ['missing'] }]), "no idea has the slug 'missing'"],
    [plan([{ ideaPath: closed }]), "'closed' is Closed, so nothing new can depend on it unless it is reopened"],
    [plan([{ ideaPath: alpha, waitsFor: ['alpha'] }]), "'alpha' would wait for itself: alpha -> alpha"],
    [plan([{ ideaPath: alpha, waitsFor: ['beta'] }]), "'alpha' would wait for itself: alpha -> beta -> alpha"],
    [plan([{ ideaPath: alpha, waitsFor: ['goal'] }, { ideaPath: GOAL, waitsFor: ['alpha'] }]), "'alpha' would wait for itself: alpha -> goal -> alpha"],
    [plan([], { name: 'Alpha!' }), "“Alpha!” needs another title, because the slug 'alpha' is taken"],
    [plan([{ title: 'Share a “work list”', waitsFor: [] }]), "“Share a work list” needs another title, because the slug 'share-a-work-list' is taken"],
    [plan([{ title: '印刷', waitsFor: [] }]), '“印刷” needs a letter from A to Z or a digit'],
    [plan([], { name: filled('a', 81) }), `“${filled('a', 81)}” has more than 80 characters`],
    [plan([], { goal: filled('a', 4_001) }), 'goal has more than 4000 characters'],
    [links([], { kind: 'idea', ideaPath: closed }), "'closed' is Closed, so its links can't change unless it is reopened"],
    [links([{ ideaPath: closed }]), "'closed' is Closed, so nothing new can depend on it unless it is reopened"],
    [links([], { ...goal, specPath: '.dude/specs/005-other/spec.md' }), `${GOAL} doesn't own .dude/specs/005-other/spec.md`],
    [links([{ title: 'Two\nlines' }]), 'a name or title must be one line without spaces around it'],
    [{ ...links([]), note: 'More.' }, "the request isn't one that Canvas sends"],
    [plan([{ ideaPath: older, waitsFor: [] }]), "the depends-on: line of 'older' isn't a list of slugs"],
    [links([], { kind: 'idea', ideaPath: older }), "the depends-on: line of 'older' isn't a list of slugs"],
    [plan([{ title: 'Close <!-- in the editor', waitsFor: [] }]), '“Close <!-- in the editor” definition artifact has an unclosed HTML comment'],
  ])) {
    const result = runRequest(root, request);
    assert.deepEqual([result.status, result.stdout, result.stderr], [1, '', `[FAIL] ${reason}\n`]);
    assert.deepEqual(snapshot(root), before, reason);
  }
  const missing = spawnSync(process.execPath, [SCRIPT, '--root', root, '--request', path.join(root, 'gone.json')], { encoding: 'utf8' });
  assert.deepEqual([missing.status, missing.stdout], [1, '']);
  assert.match(missing.stderr, /^\[FAIL\] ENOENT: no such file or directory, open .*gone\.json/);
});

test('a lint failure after a request was written restores the changed ideas and removes the new ones', () => {
  const root = workspace(idea('goal'));
  fs.rmSync(path.join(root, '.dude/metadata/bundle-manifest.md'));
  const before = snapshot(root);
  const result = runRequest(root, plan([{ ideaPath: GOAL, waitsFor: ['print-it'] }, { title: 'Print it', waitsFor: ['alpha'] }]));
  assert.deepEqual([result.status, result.stdout], [1, '']);
  assert.match(result.stderr, /^\[FAIL\] dude-lint failed: .*bundle-manifest\.md.*\n$/);
  assert.deepEqual(snapshot(root), before);
});
