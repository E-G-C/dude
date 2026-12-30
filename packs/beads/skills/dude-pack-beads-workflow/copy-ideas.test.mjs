// @ts-check
/**
 * Tests for copy-ideas.mjs, installed in a project like by `@dude add pack beads`.
 * A small stand-in for `bd` keeps the board in `board.json`, with the fields that
 * Beads 1.4.2 prints. It knows only the calls that the script makes.
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { buildRelease } from '../../../../scripts/build-release.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-copy-ideas-test-'));
after(() => fs.rmSync(sandbox, { recursive: true, force: true }));
const root = path.join(sandbox, 'project');
buildRelease({ repoRoot: repo, outDir: root, ref: 'v0.0.0-fixture' });
const { cmdAdd } = await import(pathToFileURL(path.join(root, '.github/skills/dude-compose/compose.mjs')).href);
const added = await cmdAdd({ root, library: path.join(repo, 'packs'), name: 'beads', force: false, fetch: false });
assert.equal(added.ok, true, added.error);

const SCRIPT = path.join(root, '.github/skills/dude-pack-beads-workflow/copy-ideas.mjs');
const BOARD = path.join(root, 'board.json');
const STAND_IN = path.join(root, 'bd.mjs');
fs.writeFileSync(STAND_IN, `#!/usr/bin/env node
import fs from 'node:fs';
const board = JSON.parse(fs.readFileSync('board.json', 'utf8'));
const find = (id) => board.find((issue) => issue.id === id) ?? fail('no issue ' + id);
const fail = (reason) => { console.error('Error: ' + reason); process.exit(1); };
const link = (from, to, type) => (find(from).dependencies ??= []).push({ issue_id: from, depends_on_id: find(to).id, type });
const calls = {
  'list --all --limit 0 --json': () => console.log(JSON.stringify(board)),
  create: ([, file]) => {
    const { nodes, edges } = JSON.parse(fs.readFileSync(file, 'utf8'));
    const ids = {};
    for (const { key, type, ...fields } of nodes) {
      ids[key] = 'bd-' + (board.length + 1);
      board.push({ id: ids[key], priority: 2, issue_type: type, ...fields });
    }
    for (const edge of edges) link(edge.from_id ?? ids[edge.from_key], edge.to_id ?? ids[edge.to_key], edge.type);
    console.log(JSON.stringify({ ids, schema_version: 1 }));
  },
  update: ([id, ...options]) => {
    const names = { '--type': 'issue_type', '--title': 'title', '--description': 'description', '--external-ref': 'external_ref' };
    for (let index = 0; index < options.length; index += 2) find(id)[names[options[index]]] = options[index + 1];
  },
  batch: () => {
    for (const line of fs.readFileSync(0, 'utf8').trim().split('\\n')) {
      const [verb, one, two, three, type] = line.split(' ');
      if (verb === 'close') find(one).status = 'closed';
      else if (verb === 'update') find(one).status = two.replace('status=', '');
      else if (one === 'add') link(two, three, type);
      else if (one === 'remove') find(two).dependencies = find(two).dependencies.filter((other) => other.depends_on_id !== three);
      else fail('line ' + line);
    }
  },
};
const [name, ...args] = process.argv.slice(2);
(calls[[name, ...args].join(' ')] ?? calls[name] ?? (() => fail('unknown call ' + name)))(args);
fs.writeFileSync('board.json', JSON.stringify(board));
`);
fs.chmodSync(STAND_IN, 0o755);

const NOTHING = '[OK] Nothing to change. Beads matches the ideas.\n';

/** @param {string} relative @param {string} text */
function write(relative, text) {
  fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
  fs.writeFileSync(path.join(root, relative), text);
}

/**
 * Write the ideas in the order of their capture. One without tasks is a draft.
 * @param {Record<string, { needs?: string, epic?: string, tasks?: string }>} items
 */
function writeIdeas(items) {
  for (const folder of ['ideas', 'specs']) fs.rmSync(path.join(root, '.dude', folder), { recursive: true, force: true });
  Object.entries(items).forEach(([slug, { needs, epic, tasks }], index) => {
    const name = `00${index + 1}-${slug}`;
    write(`.dude/ideas/${name}.md`, `---\ntitle: ${slug}\nslug: ${slug}\nstatus: ${tasks ? 'defined' : 'draft'}\n`
      + `spec_path: ${tasks ? `.dude/specs/${name}/spec.md` : ''}\n${needs ? `depends-on: ${needs}\n` : ''}${epic ? `epic: ${epic}\n` : ''}---\n\n`
      + '## Idea\n\nTest intent.\n\n## Coordinator Log\n');
    if (!tasks) return;
    write(`.dude/specs/${name}/spec.md`, '# Spec\n');
    write(`.dude/specs/${name}/tasks.md`, `<!-- audit log: .dude/ideas/${name}.md#coordinator-log -->\n# Tasks\n\n${tasks}`);
  });
}

/** @param {any[]} issues */
const writeBoard = (issues) => fs.writeFileSync(BOARD, JSON.stringify(issues));
/** @returns {any[]} */
const readBoard = () => JSON.parse(fs.readFileSync(BOARD, 'utf8'));

/** The type, state, and links of every issue. An issue has the first word of its title as its name. */
function view() {
  const issues = readBoard();
  /** @param {string} id */
  const name = (id) => issues.find((issue) => issue.id === id).title.split(' ')[0];
  return issues.map(({ id, issue_type: type, status, dependencies = [] }) => [
    `${type} ${name(id)} ${status}`,
    ...dependencies.map((/** @type {any} */ link) => (
      `${link.type === 'parent-child' ? 'below' : 'waits for'} ${name(link.depends_on_id)}`)).sort(),
  ].join(', ')).sort();
}

/** @param {string[]} options */
function run(...options) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [SCRIPT, '--root', root, '--bd', STAND_IN, ...options], { encoding: 'utf8' });
  return { status, stdout, stderr };
}

/** Copy, and check that a second run finds nothing to do. Returns what it printed. */
function copy() {
  const result = run('--write');
  assert.deepEqual([result.status, result.stderr], [0, '']);
  const board = readBoard();
  assert.deepEqual(run('--write'), { status: 0, stdout: NOTHING, stderr: '' });
  assert.deepEqual(readBoard(), board);
  return result.stdout.trim().split('\n');
}

test('the ideas fill an empty board, and a second run changes nothing', () => {
  const long = 'é'.repeat(300);
  writeIdeas({
    format: {},
    export: {
      needs: 'format, logo',
      tasks: `## Setup\n\n- [x] T001@export01 [US1] Choose a format\n- [~] T002@export02 [US1] ${long}\n    deps: T001@export01\n`
        + '\n## Phase 1\n\n- [!] T003@export03 [US1] Add the "Export" button\n    blocked-by: the design\n',
    },
    import: { needs: 'export', tasks: '- [ ] T001@import01 [Shared] Read the file\n' },
    roundtrip: { needs: 'export, import, dates', epic: 'true', tasks: '- [ ] T001@roundt01 [US1] Check all together\n' },
    reminders: { needs: 'roundtrip', tasks: '- [ ] T001@remind01 [US1] Attach the file\n' },
    dates: { tasks: '- [x] T001@dates001 [US1] A finished feature of the Epic\n' },
    logo: { tasks: '- [x] T001@logo0001 [US1] Finished, and not in an Epic\n' },
    someday: {},
  });
  writeBoard([]);

  const preview = run();
  assert.deepEqual([preview.status, readBoard()], [0, []], 'without --write, the board stays as it is');
  const lines = copy();
  assert.deepEqual(lines, [
    '+ format: new feature',
    '+ export: new feature, below roundtrip, waits for format',
    '+ export T002@export02: new task',
    '+ export T003@export03: new task',
    '+ import: new feature, below roundtrip, waits for export',
    '+ import T001@import01: new task',
    '+ roundtrip: new epic',
    '+ roundtrip T001@roundt01: new task, waits for export, waits for import',
    '+ reminders: new feature, waits for roundtrip',
    '+ reminders T001@remind01: new task',
    '+ dates: new feature, below roundtrip',
    '[OK] Written. New entries: 6, new tasks: 5, corrected entries: 0, new links: 14, removed links: 0, changed states: 0.',
  ]);
  assert.equal(preview.stdout, `${lines.join('\n').replace('[OK] Written.', 'Nothing is written without --write.')}\n`);
  assert.deepEqual(view(), [
    'epic roundtrip deferred',
    'feature dates closed, below roundtrip',
    'feature export deferred, below roundtrip, waits for format',
    'feature format deferred',
    'feature import deferred, below roundtrip, waits for export',
    'feature reminders deferred, waits for roundtrip',
    'task T001@import01 open, below import',
    'task T001@remind01 open, below reminders',
    'task T001@roundt01 open, below roundtrip, waits for export, waits for import',
    'task T002@export02 in_progress, below export',
    'task T003@export03 blocked, below export, waits for T002@export02',
  ]);
  /** @param {string} name */
  const texts = (name) => {
    const { title, description, priority, external_ref: reference } = readBoard().find((issue) => issue.title.startsWith(name));
    return { title, description, priority, reference };
  };
  assert.deepEqual(texts('roundtrip'), {
    title: 'roundtrip', description: 'idea: .dude/ideas/004-roundtrip.md', priority: 2, reference: 'dude:roundtrip',
  });
  assert.deepEqual(texts('T002@export02'), {
    title: `T002@export02 [US1] ${'é'.repeat(238)}…`,
    description: `spec: .dude/specs/002-export/spec.md\nTask: T002@export02 [US1] ${long}\nState: [~]\nStory: US1\nDeps: T001@export01`,
    priority: 1,
    reference: undefined,
  }, 'Beads takes at most 500 bytes as a title, so the whole text is in the description');

  const first = readBoard();
  writeBoard([]);
  copy();
  assert.deepEqual(readBoard(), first, 'a second empty board ends up the same');
});

test('a board from before the script is taken over, and nothing is there twice', () => {
  writeIdeas({
    export: {
      tasks: '- [x] T001@export01 [US1] Choose a format\n- [~] T002@export02 [US1] Write the file\n    deps: T001@export01\n'
        + '\n## Discovered During Execution\n\n- [ ] T9001@export91 [Shared] Fix the date (Beads: old-4; discovered from: old-3)\n'
        + '- [x] T9002@export92 [Shared] Fix the font (Beads: old-5)\n',
    },
  });
  const spec = 'spec: .dude/specs/001-export/spec.md';
  // Someone wrote a note, and Beads deleted the closed issue old-5 a while ago.
  writeBoard([
    { id: 'old-1', title: 'Feature', description: `${spec}\nEpic: Feature\nAsk Kim.`, status: 'deferred', priority: 2, issue_type: 'epic' },
    { id: 'old-2', title: 'T001@export01 [US1]', description: `${spec}\nTask: T001@export01 [US1]`, status: 'closed', priority: 2, issue_type: 'task' },
    {
      id: 'old-3', title: 'T002@export02 [US1]', description: `${spec}\nTask: T002@export02 [US1]\nDeps: T001@export01`, status: 'in_progress', priority: 2, issue_type: 'task',
      dependencies: [{ issue_id: 'old-3', depends_on_id: 'old-2', type: 'blocks' }],
    },
    { id: 'old-4', title: 'Date is wrong', description: `${spec}\nFound on the way.`, status: 'open', priority: 2, issue_type: 'bug' },
  ]);

  assert.deepEqual(copy(), [
    '~ export: type feature, title, reference, first line',
    '+ export T001@export01: below export',
    '+ export T002@export02: below export',
    '+ export T9001@export91: below export',
    '[OK] Written. New entries: 0, new tasks: 0, corrected entries: 1, new links: 3, removed links: 0, changed states: 0.',
  ]);
  assert.deepEqual(view(), [
    'bug Date open, below export',
    'feature export deferred',
    'task T001@export01 closed, below export',
    'task T002@export02 in_progress, below export, waits for T001@export01',
  ]);
  assert.equal(readBoard()[0].description, 'idea: .dude/ideas/001-export.md\nAsk Kim.');
});

test('each change in the ideas or on the board changes only what it should', () => {
  const task = (/** @type {string} */ slug) => `- [ ] T001@${slug} [US1] Do it\n`;
  const items = {
    export: { tasks: task('export01') },
    import: { needs: 'export', tasks: task('import01') },
    roundtrip: { needs: 'export, import', epic: 'true', tasks: task('roundt01') },
  };
  // Someone else made two issues, one of them without a description, and put a task below the other one.
  // Then someone found a bug while working on this task.
  writeIdeas(items);
  writeBoard([
    { id: 'own-1', title: 'Header', status: 'in_progress', priority: 0, issue_type: 'bug' },
    { id: 'own-2', title: 'Billing', description: 'Ours', status: 'open', priority: 1, issue_type: 'epic' },
  ]);
  copy();
  const board = readBoard();
  const moved = board.find((issue) => issue.title.startsWith('T001@import01'));
  moved.dependencies = [{ issue_id: moved.id, depends_on_id: 'own-2', type: 'parent-child' }];
  moved.status = 'in_progress';
  board.push({
    id: 'own-3', title: 'Crash', status: 'open', priority: 1, issue_type: 'bug',
    description: 'spec: .dude/specs/002-import/spec.md\nFound while working on T001@import01.',
  });
  writeBoard(board);
  assert.deepEqual(run(), { status: 0, stdout: NOTHING, stderr: '' }, 'issues of other people and a task that someone put elsewhere stay');

  /** What a copy changes on the board. @param {typeof items | null} next @param {() => void} [act] */
  const step = (next, act) => {
    if (next) writeIdeas(next);
    act?.();
    const before = view();
    copy();
    const now = view();
    return [before.filter((line) => !now.includes(line)), now.filter((line) => !before.includes(line))];
  };
  /** @param {string} name */
  const close = (name) => () => writeBoard(readBoard()
    .map((issue) => (issue.title.startsWith(name) ? { ...issue, status: 'closed' } : issue)));

  assert.deepEqual(step({ ...items, roundtrip: { ...items.roundtrip, needs: 'export' } }), [
    ['feature import deferred, below roundtrip, waits for export', 'task T001@roundt01 open, below roundtrip, waits for export, waits for import'],
    ['feature import deferred, waits for export', 'task T001@roundt01 open, below roundtrip, waits for export'],
  ], 'a feature leaves the Epic');
  assert.deepEqual(step({ ...items, import: { tasks: items.import.tasks }, roundtrip: { ...items.roundtrip, needs: 'export' } }), [
    ['feature import deferred, waits for export'],
    ['feature import deferred'],
  ], 'a dependency is dropped');
  step(items);

  const marked = ['epic roundtrip deferred', 'feature export deferred, below roundtrip',
    'feature import deferred, below roundtrip, waits for export', 'task T001@roundt01 open, below roundtrip, waits for export, waits for import'];
  const unmarked = ['feature export deferred', 'feature import deferred, waits for export',
    'feature roundtrip deferred, waits for export, waits for import', 'task T001@roundt01 open, below roundtrip'];
  assert.deepEqual(step({ ...items, roundtrip: { ...items.roundtrip, epic: '' } }), [marked, unmarked], 'the mark is removed');
  assert.deepEqual(step(items), [unmarked, marked], 'and set again');

  assert.deepEqual(step(null, close('T001@export01')), [
    ['feature export deferred, below roundtrip'],
    ['feature export closed, below roundtrip'],
  ], 'the last task is closed');
  assert.deepEqual(step(null, close('T001@import01')), [[], []], 'the last task is closed, but the bug is still open');
  assert.deepEqual(step({ ...items, export: { tasks: `${items.export.tasks}- [ ] T002@export02 [US1] Do more\n` } }), [
    ['feature export closed, below roundtrip'],
    ['feature export deferred, below roundtrip', 'task T002@export02 open, below export'],
  ], 'a finished item gets a new task');
});

test('a mistake in the ideas or two issues for one thing stop the copy, and the board stays', () => {
  const tasks = '- [ ] T001@export01 [US1] Do it\n';
  const spec = 'spec: .dude/specs/001-export/spec.md';
  const entry = { id: 'bd-1', title: 'export', description: 'idea: .dude/ideas/001-export.md', status: 'closed', issue_type: 'feature', external_ref: 'dude:export' };
  const issue = { id: 'bd-2', title: 'T001@export01', description: `${spec}\nTask: T001@export01`, status: 'open', issue_type: 'task' };
  for (const [items, issues, reason] of /** @type {Array<[Parameters<typeof writeIdeas>[0], any[], string]>} */ ([
    [{ export: { tasks, epic: 'yes' } }, [entry],
      "dude-lint found a mistake:\n[FAIL]  .dude/ideas/001-export.md  invalid epic 'yes' (valid: true, or no epic: line) [FEATURE_EPIC_INVALID]"],
    [{ export: { tasks, needs: 'import' } }, [entry], ".dude/ideas/001-export.md: no idea has the slug 'import'"],
    [{ export: { tasks: `${tasks}    deps: T002@export02\n` } }, [entry],
      '.dude/specs/001-export/tasks.md: task T001@export01 depends on unknown id T002@export02'],
    [{ export: { tasks } }, [entry, { ...entry, id: 'bd-9' }], 'Beads has more than one issue for export: bd-1, bd-9'],
    [{ export: { tasks } }, [entry, issue, { ...issue, id: 'bd-9' }], 'Beads has more than one issue for export T001@export01: bd-2, bd-9'],
    [{ export: { tasks: `${tasks}\n## Discovered During Execution\n\n- [ ] T9001@export91 [Shared] Fix it (Beads: bd-9)\n` } }, [entry, issue],
      "export T9001@export91 names bd-9, which isn't in Beads"],
  ])) {
    writeIdeas(items);
    writeBoard(issues);
    assert.deepEqual(run('--write'), { status: 1, stdout: '', stderr: `[FAIL] ${reason}\n` });
    assert.deepEqual(readBoard(), issues, reason);
  }
});
