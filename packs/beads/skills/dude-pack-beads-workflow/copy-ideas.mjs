#!/usr/bin/env node
// @ts-check
/**
 * Copy the ideas to Beads (installed at `.github/skills/dude-pack-beads-workflow/`).
 *
 * The script reads the ideas, their tasks.md files, and the board, and prints
 * what is different. With `--write`, it makes exactly these changes. The same
 * ideas always give the same board, so a second run changes nothing.
 *
 * Each item on the board has an entry, an issue with the reference
 * `dude:<slug>`. The ideas decide about the entries and about every link from
 * one of Dude's issues to an entry. The board decides which of its tasks are
 * done. Nothing else on the board changes.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { normalizeBeadsIssue } from '../dude-engine/lib/beads-issue.mjs';
import { CANONICAL_IDEA_KEYS, readDependencies } from '../dude-engine/lib/feature.mjs';
import { parseFrontmatterScalars } from '../dude-engine/lib/feature-identity.mjs';
import { deriveDependencies, parseTasks } from '../dude-engine/lib/tasks.mjs';
import { workStage } from '../dude-engine/lib/work-progress.mjs';
import { assertDependencies } from '../dude-feature-definition/set-dependencies.mjs';
import { collectLifecycleItems } from '../dude-lightweight-execution/backlog.mjs';
import { hasExactSpecIdentity, isMainModule, issueTaskKey, parseBdIssues, planImport } from './beads.mjs';

const LINT_PATH = fileURLToPath(new URL('../dude-lint/lint.mjs', import.meta.url));
const REFERENCE = 'dude:';

/**
 * An entry or a task that belongs on the board. `issue` is missing if it isn't
 * there yet, and `fields` has what it needs then.
 * @typedef {{ kind: 'entry' | 'task', name: string, open: boolean, issue?: any, fields?: Record<string, any> }} Node
 * @typedef {{ from: Node, to: Node, type: string }} Link
 * @typedef {ReturnType<typeof readItems>[number]} Item
 */

/** Every idea with its title, its mark, and its tasks, in the order of capture. @param {string} root */
function readItems(root) {
  const items = collectLifecycleItems({ root });
  return items.map((item) => {
    try {
      assertDependencies(items, item.slug, item.dependencyAvailable ? item.dependsOn : null, item.dependsOn);
    } catch (error) {
      throw new Error(`${item.ideaPath}: ${/** @type {Error} */ (error).message}`);
    }
    const { scalars } = parseFrontmatterScalars(
      fs.readFileSync(path.join(root, item.ideaPath)),
      { canonicalKeys: CANONICAL_IDEA_KEYS },
    );
    const tasksPath = item.specPath?.replace(/spec\.md$/, 'tasks.md');
    const parsed = tasksPath ? parseTasks(fs.readFileSync(path.join(root, tasksPath), 'utf8')) : null;
    if (parsed?.warnings.length) throw new Error(`${tasksPath}: ${parsed.warnings.join('; ')}`);
    return { ...item, title: scalars.get('title')?.value || item.slug, epic: readDependencies(scalars).epic === true, parsed };
  });
}

/** @param {any} issue */
const isEpic = (issue) => normalizeBeadsIssue(issue).isEpic;
/** @param {any} issue */
const isClosed = (issue) => normalizeBeadsIssue(issue).status === 'closed';

/** @param {any[]} issues @param {string} name */
function atMostOne(issues, name) {
  if (issues.length > 1) throw new Error(`Beads has more than one issue for ${name}: ${issues.map(({ id }) => id).join(', ')}`);
  return issues[0];
}

/**
 * Find the entry and the tasks of one item, and whether the item is finished.
 * @param {Item} item
 * @param {any[]} issues
 */
function findOnBoard(item, issues) {
  const name = item.slug;
  const withSpec = item.specPath ? issues.filter((issue) => hasExactSpecIdentity(issue, item.specPath)) : [];
  const own = withSpec.filter((issue) => !isEpic(issue));
  const issue = atMostOne([
    ...issues.filter((candidate) => candidate.external_ref === `${REFERENCE}${name}`),
    // On a board from before this script, an epic stands for the item.
    ...withSpec.filter((candidate) => isEpic(candidate) && !candidate.external_ref),
  ], name);

  const fields = item.parsed ? planImport(item.parsed, { specPath: item.specPath }) : [];
  const tasks = (item.parsed?.tasks ?? []).map((task) => {
    const taskName = `${name} ${task.id}`;
    const tag = /\(Beads:\s*([^\s;)]+)/.exec(task.description)?.[1];
    const existing = tag
      ? issues.find(({ id }) => id === tag)
      : atMostOne(own.filter((candidate) => issueTaskKey(candidate) === task.id), taskName);
    // `bd prune` deletes old closed issues, so a task that's done may name one that's gone.
    if (tag && !existing && task.state !== 'done') throw new Error(`${taskName} names ${tag}, which isn't in Beads`);
    return {
      id: task.id,
      kind: /** @type {const} */ ('task'),
      name: taskName,
      issue: existing,
      open: existing ? !isClosed(existing) : task.state !== 'done',
      fields: fields.find(({ key }) => key === task.id),
    };
  });

  const done = [
    ...[...new Set([...own, ...tasks.flatMap((task) => task.issue ?? [])])].map(isClosed),
    ...tasks.filter((task) => !task.issue).map((task) => !task.open),
  ];
  const taskCounts = { total: done.length, done: done.filter(Boolean).length, active: 0, blocked: 0 };
  const finished = ['Closed', 'Completed'].includes(workStage({ ...item, ownBlocked: false, taskCounts }) ?? '');
  return {
    item,
    finished,
    hasOpenTasks: done.includes(false),
    tasks: tasks.filter((task) => task.issue || task.open),
    entry: {
      kind: /** @type {const} */ ('entry'),
      name,
      issue,
      open: !finished,
      fields: {
        title: item.title,
        type: item.epic ? 'epic' : 'feature',
        status: finished ? 'closed' : 'deferred',
        description: `idea: ${item.ideaPath}`,
        external_ref: `${REFERENCE}${name}`,
      },
    },
  };
}

/**
 * Work out what is different between the ideas and the board.
 * @param {Item[]} items every idea, in the order of capture
 * @param {any[]} issues the whole board
 */
export function compareWithBoard(items, issues) {
  const all = items.map((item) => findOnBoard(item, issues));
  const bySlug = new Map(all.map((row) => [row.item.slug, row]));
  /** @param {typeof all[number]} row */
  const needsOf = (row) => row.item.dependsOn.map((slug) => bySlug.get(slug));

  // An unfinished Epic with all its features, an item with open tasks, and every
  // unfinished item that one of these needs. What has an entry already keeps it.
  const chosen = new Set();
  /** @param {typeof all[number]} row */
  const choose = (row) => {
    if (chosen.has(row)) return;
    chosen.add(row);
    for (const needed of needsOf(row)) if (!needed.finished || (row.item.epic && !row.finished)) choose(needed);
  };
  for (const row of all) if (!row.finished && (row.item.epic || row.hasOpenTasks)) choose(row);
  const rows = all.filter((row) => chosen.has(row) || row.entry.issue);

  /** @type {Link[]} */
  const wanted = [];
  /** @type {Link[]} */
  const order = [];
  for (const row of rows) {
    const { item, entry, tasks } = row;
    const epic = rows.find((other) => other.item.epic && other.item.dependsOn.includes(item.slug));
    if (epic) wanted.push({ from: entry, to: epic.entry, type: 'parent-child' });
    for (const task of tasks) wanted.push({ from: task, to: entry, type: 'parent-child' });
    // Beads refuses an epic that waits for an entry below it. So its tasks wait.
    for (const needed of needsOf(row).filter((other) => rows.includes(other))) {
      for (const from of item.epic ? tasks : [entry]) wanted.push({ from, to: needed.entry, type: 'blocks' });
    }
    for (const edge of item.parsed ? deriveDependencies(item.parsed) : []) {
      const [from, to] = [edge.from, edge.to].map((id) => tasks.find((task) => task.id === id));
      if (from?.open && to?.open && !(from.issue && to.issue)) order.push({ from, to, type: 'blocks' });
    }
  }

  // Every entry on the board, also one whose idea is gone.
  const entries = new Map(issues.filter((issue) => issue.external_ref?.startsWith(REFERENCE))
    .map((issue) => [issue.id, /** @type {any} */ ({ name: issue.external_ref.slice(REFERENCE.length), issue })]));
  for (const { entry } of rows) if (entry.issue) entries.set(entry.issue.id, entry);

  /** @type {Node[]} */
  const nodes = rows.flatMap(({ entry, tasks }) => [entry, ...tasks]);
  // A link that leads to anything but an entry has no `to`.
  const present = nodes.flatMap((from) => (from.issue?.dependencies ?? [])
    .map((/** @type {any} */ link) => ({ from, to: entries.get(link.depends_on_id), type: link.type })));
  /** @param {Link[]} links @param {Link} link */
  const has = (links, { from, to, type }) => links.some((other) => other.from === from && other.to === to && other.type === type);
  /** @param {Link} link */
  const canAdd = ({ from, to, type }) => (type === 'blocks'
    ? from.open && to.open
    // Someone may have put a task below an issue of their own. It stays there.
    : from.kind === 'entry' || !has(present, { from, to: undefined, type }));

  return {
    corrected: rows.map(({ entry }) => ({ entry, wrong: wrongFields(entry) })).filter(({ wrong }) => wrong.length),
    created: nodes.filter((node) => !node.issue),
    removed: present.filter((link) => link.to && !has(wanted, link)),
    added: [...wanted.filter((link) => !has(present, link) && canAdd(link)), ...order],
    states: rows.map(({ entry }) => entry).filter(({ issue, fields }) => issue && issue.status !== fields.status),
  };
}

/** @param {Node} entry */
function wrongFields({ issue, fields }) {
  if (!issue) return [];
  return [
    issue.issue_type !== fields.type && `type ${fields.type}`,
    issue.title !== fields.title && 'title',
    issue.external_ref !== fields.external_ref && 'reference',
    (issue.description ?? '').split('\n', 1)[0] !== fields.description && 'first line',
  ].filter(Boolean);
}

/** One line for each change. @param {ReturnType<typeof compareWithBoard>} changes */
function describe({ corrected, created, removed, added, states }) {
  /** @param {Link} link */
  const phrase = ({ to, type }) => `${{ blocks: 'waits for', 'parent-child': 'below' }[type] ?? type} ${to.name}`;
  return [
    ...corrected.map(({ entry, wrong }) => `~ ${entry.name}: ${wrong.join(', ')}`),
    ...created.map((node) => [
      `+ ${node.name}: new ${node.fields.type}`,
      // The name of a task says what it's below, and tasks.md has the order.
      ...added.filter(({ from, to, type }) => from === node && to.kind === 'entry' && (type === 'blocks' || node.kind === 'entry'))
        .map(phrase),
    ].join(', ')),
    ...removed.map((link) => `- ${link.from.name}: ${phrase(link)}`),
    ...added.filter(({ from }) => from.issue).map((link) => `+ ${link.from.name}: ${phrase(link)}`),
    ...states.map(({ name, fields }) => `~ ${name}: ${fields.status}`),
  ];
}

/** @param {ReturnType<typeof compareWithBoard>} changes */
function count({ corrected, created, removed, added, states }) {
  const tasks = created.filter(({ kind }) => kind === 'task').length;
  return `New entries: ${created.length - tasks}, new tasks: ${tasks}, corrected entries: ${corrected.length}, `
    + `new links: ${added.length}, removed links: ${removed.length}, changed states: ${states.length}.`;
}

/**
 * @param {ReturnType<typeof compareWithBoard>} changes
 * @param {(args: string[], input?: string) => string} bd
 */
function write({ corrected, created, removed, added, states }, bd) {
  for (const { entry: { issue, fields } } of corrected) {
    const notes = (issue.description ?? '').replace(/^(?:idea|spec): .*\n?(?:Epic: .*\n?)?/, '');
    bd(['update', issue.id, '--type', fields.type, '--title', fields.title, '--external-ref', fields.external_ref,
      '--description', notes ? `${fields.description}\n${notes}` : fields.description]);
  }

  // The order of tasks is only written together with a new task. So it belongs
  // in the call that creates everything or nothing.
  /** @param {Link} link */
  const inGraph = ({ from, to }) => !from.issue || to.kind === 'task';
  /** @type {Record<string, string>} */
  let ids = {};
  if (created.length) {
    /** @param {'from' | 'to'} side @param {Node} node */
    const end = (side, { issue, name }) => (issue ? { [`${side}_id`]: issue.id } : { [`${side}_key`]: name });
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-copy-ideas-'));
    try {
      const file = path.join(folder, 'graph.json');
      fs.writeFileSync(file, JSON.stringify({
        nodes: created.map(({ name, fields }) => ({ ...fields, key: name })),
        edges: added.filter(inGraph).map(({ from, to, type }) => ({ ...end('from', from), ...end('to', to), type })),
      }));
      ids = JSON.parse(bd(['create', '--graph', file, '--json'])).ids;
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  }

  /** @param {Node} node */
  const idOf = ({ issue, name }) => issue?.id ?? ids[name];
  const batch = [
    ...removed.map(({ from, to }) => `dep remove ${idOf(from)} ${idOf(to)}`),
    ...added.filter((link) => !inGraph(link)).map(({ from, to, type }) => `dep add ${idOf(from)} ${idOf(to)} ${type}`),
    ...states.map(({ issue, fields }) => (fields.status === 'closed'
      ? `close ${issue.id} The item is finished`
      : `update ${issue.id} status=${fields.status}`)),
  ];
  if (batch.length) bd(['batch'], `${batch.join('\n')}\n`);
}

function main() {
  const { values } = parseArgs({
    options: { root: { type: 'string', default: '.' }, write: { type: 'boolean' }, bd: { type: 'string', default: 'bd' } },
  });
  const root = path.resolve(values.root);
  const lint = spawnSync(process.execPath, [LINT_PATH, root], { encoding: 'utf8' });
  if (lint.status !== 0) {
    throw new Error(`dude-lint found a mistake:\n${lint.stdout.split('\n').filter((line) => line.startsWith('[FAIL]')).join('\n')}`);
  }
  /** @param {string[]} args @param {string} [input] */
  const bd = (args, input) => {
    const result = spawnSync(values.bd, args, { cwd: root, encoding: 'utf8', input, maxBuffer: Infinity });
    if (result.error || result.status !== 0) {
      throw new Error(`${values.bd} ${args[0]}: ${result.error?.message ?? (result.stderr.trim() || result.stdout.trim())}`);
    }
    return result.stdout;
  };

  const items = readItems(root);
  const compare = () => compareWithBoard(items, parseBdIssues(bd(['list', '--all', '--limit', '0', '--json'])));
  const changes = compare();
  const lines = describe(changes);
  if (!lines.length) {
    console.log('[OK] Nothing to change. Beads matches the ideas.');
    return;
  }
  console.log(lines.join('\n'));
  if (!values.write) {
    console.log(`Nothing is written without --write. ${count(changes)}`);
    return;
  }
  write(changes, bd);
  const rest = describe(compare());
  if (rest.length) throw new Error(`Beads still differs from the ideas:\n${rest.join('\n')}`);
  console.log(`[OK] Written. ${count(changes)}`);
}

if (isMainModule(import.meta.url, process.argv[1])) {
  try {
    main();
  } catch (error) {
    console.error(`[FAIL] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
