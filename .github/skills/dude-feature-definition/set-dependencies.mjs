#!/usr/bin/env node
// @ts-check
/**
 * Check and save what an existing idea needs and whether it is an Epic.
 *
 * `--depends-on` replaces the whole list, and an empty value removes the line.
 * `--epic false` removes the mark. What isn't given stays. A change also adds
 * one log line with the old and the new values. Every other byte stays as it
 * is, and if something is refused or a check fails, so does the whole file.
 *
 * `--request` takes a file from Canvas instead and saves a new Epic with its
 * features, or all links of one item, with a draft for each new title, in one
 * step or not at all.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkRequest, slugOf } from '../dude-engine/lib/epic-links.mjs';
import {
  CANONICAL_IDEA_KEYS,
  inventoryLifecycleIdentities,
  readDependencies,
} from '../dude-engine/lib/feature.mjs';
import { parseFrontmatterScalars, parseIdeaIdentity } from '../dude-engine/lib/feature-identity.mjs';
import { scanMarkdownVisibility } from '../dude-engine/lib/tasks.mjs';
import { WORKSPACE_PATHS } from '../dude-engine/lib/workspace-paths.mjs';
import { collectLifecycleItems } from '../dude-lightweight-execution/backlog.mjs';
import { applyAtomicFileBatch } from './atomic-file-batch.mjs';

const LINT_PATH = fileURLToPath(new URL('../dude-lint/lint.mjs', import.meta.url));
const OPTION_NAMES = Object.freeze(['--root', '--idea', '--depends-on', '--epic', '--request']);
const USAGE = 'expected --root and --idea, and --depends-on, --epic, or both';
const COORDINATOR_LOG_HEADING = /^ {0,3}##[ \t]+Coordinator Log(?:[ \t]+#+)?[ \t]*$/;
const MANAGED_END = '<!-- dude:managed:end -->';

/** @param {unknown} error */
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

/** @param {string[]} args */
function parseArguments(args) {
  /** @type {Map<string, string>} */
  const options = new Map();
  for (let index = 0; index < args.length; index += 2) {
    const option = args[index];
    const value = args[index + 1];
    if (!OPTION_NAMES.includes(option)) throw new Error(`unknown argument ${option}`);
    if (options.has(option)) throw new Error(`option ${option} must appear exactly once`);
    // An empty list is a value, too: it removes the line.
    if (value === undefined || value.startsWith('--') || (value === '' && option !== '--depends-on')) {
      throw new Error(`option ${option} requires a value`);
    }
    options.set(option, value);
  }
  const root = options.get('--root');
  const request = options.get('--request');
  if (request !== undefined) {
    if (!root || options.size !== 2) throw new Error('--request needs --root and no other option');
    return { root, request };
  }
  const idea = options.get('--idea');
  const list = options.get('--depends-on');
  const epic = options.get('--epic');
  if (!root || !idea || (list === undefined && epic === undefined)) throw new Error(USAGE);
  const identity = parseIdeaIdentity(idea);
  if (!identity) throw new Error('--idea must be an exact numbered direct idea path');
  if (epic !== undefined && epic !== 'true' && epic !== 'false') throw new Error('--epic must be true or false');
  return {
    root,
    idea,
    slug: identity.slug,
    dependsOn: list === undefined ? undefined : [...new Set(list.split(/[\s,]+/).filter(Boolean))],
    epic: epic === undefined ? undefined : epic === 'true',
  };
}

/**
 * Refuse a dependency that names no idea, makes the item wait for itself, or
 * newly names a Closed item. The other items are followed only to find a loop,
 * so an old mistake in one of them doesn't stop this one.
 * @param {ReadonlyArray<{ slug: string, status: string, dependsOn: string[] }>} items from `collectLifecycleItems`
 * @param {string} slug the item, which isn't among `items` before its first capture
 * @param {string[] | null} dependsOn everything that it will need, or null if its line can't be read
 * @param {readonly string[]} [recorded] what it needs already, which may have been closed since
 */
export function assertDependencies(items, slug, dependsOn, recorded = []) {
  if (dependsOn === null) throw new Error(`the depends-on: line of '${slug}' isn't a list of slugs`);
  const bySlug = new Map(items.map((item) => [item.slug, item]));
  const seen = new Set();
  /** @param {string[]} trail @returns {string[] | null} */
  const findLoop = (trail) => {
    const last = trail[trail.length - 1];
    if (last === slug) return trail;
    if (seen.has(last)) return null;
    seen.add(last);
    for (const next of bySlug.get(last)?.dependsOn ?? []) {
      const loop = findLoop([...trail, next]);
      if (loop) return loop;
    }
    return null;
  };
  for (const needed of dependsOn) {
    const loop = findLoop([needed]);
    if (loop) throw new Error(`'${slug}' would wait for itself: ${[slug, ...loop].join(' -> ')}`);
    const item = bySlug.get(needed);
    if (!item) throw new Error(`no idea has the slug '${needed}'`);
    if (item.status === 'resolved' && !recorded.includes(needed)) {
      throw new Error(`'${needed}' is Closed, so nothing new can depend on it unless it is reopened`);
    }
  }
}

/**
 * The last line of the log. In some older ideas, the log goes on after the end
 * marker of the managed region that holds its heading.
 * @param {ReturnType<typeof scanMarkdownVisibility>['lines']} lines
 */
function lastLogLine(lines) {
  const headings = lines.filter((line) => COORDINATOR_LOG_HEADING.test(line.text));
  if (headings.length !== 1) throw new Error('the idea must have exactly one ## Coordinator Log section');
  let last = headings[0];
  for (const line of lines.slice(lines.indexOf(last) + 1)) {
    if (/^ {0,3}#{1,2}[ \t]/.test(line.text)) break;
    if (line.text.trim() !== '' && line.text !== MANAGED_END) last = line;
  }
  return last;
}

const utcNow = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');

/**
 * Change the two lines and add the log line. Returns null if nothing differs.
 * @param {Buffer} current
 * @param {import('../dude-engine/lib/feature-identity.mjs').ParsedFrontmatter} frontmatter
 * @param {Array<[key: string, from: string, to: string]>} values an empty value means no line
 */
function editIdea(current, { scalars, newline }, values) {
  const changes = values.filter(([, from, to]) => from !== to);
  if (changes.length === 0) return null;

  const { lines } = scanMarkdownVisibility(current, 'current idea', 'generic');
  /** @param {string} key */
  const lineOf = (key) => {
    const scalar = scalars.get(key);
    return scalar && lines[scalar.lineIndex];
  };
  const anchor = lineOf('depends-on') ?? lineOf('spec_path') ?? lineOf('status');
  const edits = changes.map(([key, , to]) => {
    const { start, end } = lineOf(key) ?? { start: anchor.end, end: anchor.end };
    return { start, end, text: to && `${key}: ${to}${newline}` };
  });

  /** @param {string} value */
  const shown = (value) => (value ? `\`${value}\`` : 'none');
  const event = changes.map(([key, from, to]) => `${key} from ${shown(from)} to ${shown(to)}`).join(' and ');
  const { contentEnd, end } = lastLogLine(lines);
  // The file may end right after the last event, without a line break.
  const lineBreak = contentEnd === end ? newline : '';
  edits.push({ start: end, end, text: `${lineBreak}- ${utcNow()} - brainstorm: Changed ${event}.${newline}` });

  edits.sort((left, right) => left.start - right.start);
  /** @type {Buffer[]} */
  const parts = [];
  let offset = 0;
  for (const edit of edits) {
    parts.push(current.subarray(offset, edit.start), Buffer.from(edit.text));
    offset = edit.end;
  }
  return Buffer.concat([...parts, current.subarray(offset)]);
}

/** The ideas and packages, unless something is wrong with them. @param {string} root */
function readInventory(root) {
  const inventory = inventoryLifecycleIdentities({ root });
  const errors = inventory.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`lifecycle inventory is unsafe (${errors.map((item) => `${item.path}: ${item.message}`).join('; ')})`);
  }
  return inventory;
}

/**
 * An idea and its two lines, where `list` is the text of `depends-on:` even if that isn't a list of slugs.
 * @param {string} root
 * @param {string} ideaPath
 */
function readIdea(root, ideaPath) {
  const current = fs.readFileSync(path.join(root, ...ideaPath.split('/')));
  const frontmatter = parseFrontmatterScalars(current, { canonicalKeys: CANONICAL_IDEA_KEYS });
  const { scalars } = frontmatter;
  const { dependsOn, epic } = readDependencies(scalars);
  return {
    current,
    frontmatter,
    title: scalars.get('title')?.value || parseIdeaIdentity(ideaPath)?.slug,
    dependsOn,
    epic,
    list: dependsOn?.join(', ') ?? scalars.get('depends-on').value,
  };
}

/**
 * Write all changes or none, and check that only the `created` ideas are new and lint passes.
 * @param {string} root
 * @param {ReturnType<typeof inventoryLifecycleIdentities>} inventory
 * @param {import('./atomic-file-batch.mjs').AtomicFileChange[]} changes
 * @param {import('../dude-engine/lib/feature.mjs').IdeaRecord[]} [created]
 */
function saveIdeas(root, inventory, changes, created = []) {
  const expected = JSON.stringify([[...inventory.ideas, ...created], inventory.packages]);
  // An Epic can have more features than the 64 files of the default bound.
  applyAtomicFileBatch({ root, changes, bound: 'upgrade' }, () => {
    const verified = inventoryLifecycleIdentities({ root });
    if (verified.diagnostics.some((diagnostic) => diagnostic.severity === 'error')
      || JSON.stringify([verified.ideas, verified.packages]) !== expected) {
      throw new Error('lifecycle inventory drifted while the dependencies were saved');
    }
    const lint = spawnSync(process.execPath, [LINT_PATH, root], { encoding: 'utf8', shell: false });
    if (lint.error) throw new Error(`dude-lint invocation failed (${lint.error.message})`);
    if (lint.status !== 0) {
      const [, reason = lint.stderr] = /\[FAIL\]\s+(.*)/.exec(lint.stdout) ?? [];
      throw new Error(`dude-lint failed: ${reason}`);
    }
  });
}

/** @param {{ root: string, idea: string, slug: string, dependsOn: string[] | undefined, epic: boolean | undefined }} options */
function saveOptions(options) {
  const root = path.resolve(options.root);
  const inventory = readInventory(root);
  if (!inventory.ideas.some((idea) => idea.ideaPath === options.idea)) {
    throw new Error(`idea ledger does not exist: ${options.idea}`);
  }

  const recorded = readIdea(root, options.idea);
  const dependsOn = /** @type {string[]} */ (options.dependsOn ?? recorded.dependsOn);
  const epic = options.epic ?? recorded.epic;
  assertDependencies(collectLifecycleItems({ root }), options.slug, dependsOn, recorded.dependsOn ?? []);

  const staged = editIdea(recorded.current, recorded.frontmatter, [
    ['depends-on', recorded.list, dependsOn.join(', ')],
    ['epic', recorded.epic ? 'true' : '', epic ? 'true' : ''],
  ]);
  if (staged) saveIdeas(root, inventory, [{ path: options.idea, expected: recorded.current, staged }]);
  return { ideaPath: options.idea, dependsOn, epic };
}

/**
 * A text exactly as typed, in a code block only if a heading, or a comment or
 * code block without an end, would break the file.
 * @param {string} text
 */
function asTyped(text) {
  try {
    const { lines } = scanMarkdownVisibility(Buffer.from(text), 'text', 'generic');
    if (!lines.some((line) => /^ {0,3}#{1,2}(?:[ \t]|$)/.test(line.text))) return text;
  } catch {
    // The scanner can't read a comment or a code block without an end.
  }
  const fence = '`'.repeat(1 + Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length)));
  return `${fence}\n${text}\n${fence}`;
}

/**
 * A new draft with the usual headings.
 * @param {string} title
 * @param {string[]} dependsOn
 * @param {{ epic?: boolean, idea?: string, question?: string, notes?: string }} content
 */
function newIdea(title, dependsOn, { epic = false, idea = asTyped(title), question, notes = 'None.' }) {
  return Buffer.from([
    '---',
    // Without the outer quotes, a title that starts or ends with a quote of its own couldn't be read again.
    `title: "${title}"`,
    `slug: ${slugOf(title)}`,
    'status: draft',
    'spec_path:',
    ...(dependsOn.length > 0 ? [`depends-on: ${dependsOn.join(', ')}`] : []),
    ...(epic ? ['epic: true'] : []),
    '---',
    '',
    `# Idea: ${title}`,
    '',
    '## Idea',
    '',
    idea,
    '',
    '## Open Questions',
    '',
    ...(question ? [`1. ${question}`, '   Answer:'] : ['None.']),
    '',
    '## Assumptions',
    '',
    'None.',
    '',
    '<!-- dude:managed:start -->',
    '## Brainstorm Notes',
    '',
    notes,
    MANAGED_END,
    '',
    '## Coordinator Log',
    '',
    `- ${utcNow()} - brainstorm: Captured in Canvas.`,
    '',
  ].join('\n'));
}

/** Save a request from Canvas, whose shape is in `epic-links.mjs`. @param {{ root: string, request: string }} options */
function saveRequest(options) {
  const root = path.resolve(options.root);
  const request = JSON.parse(fs.readFileSync(options.request, 'utf8'));
  checkRequest(request);
  const inventory = readInventory(root);
  /** @type {Array<{ ideaPath: string, slug: string, status: string, specPath?: string | null, dependsOn: string[] }>} */
  const items = collectLifecycleItems({ root });
  /** @type {import('../dude-engine/lib/feature.mjs').IdeaRecord[]} */
  const created = [];
  /** @type {import('./atomic-file-batch.mjs').AtomicFileChange[]} */
  const changes = [];
  /** @type {Array<{ slug: string, before: string[], after: string[] }>} */
  const links = [];

  /** @param {string} ideaPath */
  const find = (ideaPath) => {
    const item = items.find((candidate) => candidate.ideaPath === ideaPath);
    if (!item) throw new Error(`idea ledger does not exist: ${ideaPath}`);
    return item;
  };
  /** @param {string} title @param {string[]} dependsOn @param {Parameters<typeof newIdea>[2]} content */
  const create = (title, dependsOn, content) => {
    const slug = slugOf(title);
    if (items.some((item) => item.slug === slug)) {
      throw new Error(`“${title}” needs another title, because the slug '${slug}' is taken`);
    }
    const numberValue = (inventory.nextNumberValue ?? 1_000) + created.length;
    if (numberValue > 999) throw new Error('lifecycle identity range 001-999 is exhausted');
    const number = String(numberValue).padStart(3, '0');
    const ideaPath = `${WORKSPACE_PATHS.IDEAS_DIR}/${number}-${slug}.md`;
    const staged = newIdea(title, dependsOn, content);
    // Lint misses a comment without an end, but then nobody can read the idea.
    scanMarkdownVisibility(staged, `“${title}”`, 'generic');
    created.push({ ideaPath, number, numberValue, slug, status: 'draft', specPath: '' });
    items.push({ ideaPath, slug, status: 'draft', dependsOn });
    changes.push({ path: ideaPath, expected: 'missing', staged });
    links.push({ slug, before: [], after: dependsOn });
    return slug;
  };
  /** @param {ReturnType<typeof find>} item @param {string[]} wanted */
  const change = (item, wanted) => {
    const { current, frontmatter, dependsOn: before, list } = readIdea(root, item.ideaPath);
    // Canvas can't show an unreadable line or a link to a missing item, so the user never chose to remove it.
    const unseen = before && before.filter((slug) => !inventory.ideas.some((idea) => idea.slug === slug));
    assertDependencies([], item.slug, unseen);
    // What stays keeps its place, so another order alone changes nothing.
    const after = [...new Set([...before.filter((slug) => wanted.includes(slug)), ...wanted])];
    const staged = editIdea(current, frontmatter, [['depends-on', list, after.join(', ')]]);
    if (!staged) return;
    item.dependsOn = after;
    changes.push({ path: item.ideaPath, expected: current, staged });
    links.push({ slug: item.slug, before, after });
  };

  // The new Epic has no target.
  const target = request.target && find(request.target.ideaPath);
  if (target?.status === 'resolved') {
    throw new Error(`'${target.slug}' is Closed, so its links can't change unless it is reopened`);
  }
  if (request.target?.kind === 'feature' && target.specPath !== request.target.specPath) {
    throw new Error(`${target.ideaPath} doesn't own ${request.target.specPath}`);
  }
  const { epic, title } = target ? readIdea(root, target.ideaPath) : { epic: true, title: request.name };
  const feature = {
    question: 'What should this feature do?',
    notes: `Planned ${epic ? 'with the Epic' : 'for'} “${title}”`,
  };
  const slugs = (request.features ?? request.prerequisites).map((/** @type {any} */ row) => {
    if (row.title !== undefined) return create(row.title, row.waitsFor ?? [], feature);
    const item = find(row.ideaPath);
    if (row.waitsFor) change(item, row.waitsFor);
    return item.slug;
  });
  if (target) change(target, slugs);
  else {
    const { name, goal, testScenarios } = request;
    create(name, slugs, {
      epic: true,
      idea: [
        asTyped(name),
        goal && `Goal:\n${asTyped(goal)}`,
        testScenarios && `Test scenarios:\n${asTyped(testScenarios)}`,
      ].filter(Boolean).join('\n\n'),
      question: goal || testScenarios ? undefined : 'What should these features achieve together?',
    });
  }

  for (const { slug, before, after } of links) assertDependencies(items, slug, after, before);
  if (changes.length > 0) saveIdeas(root, inventory, changes, created);

  /** The links that only one side has, by item. @param {'before' | 'after'} side @param {'before' | 'after'} other */
  const onlyIn = (side, other) => Object.fromEntries(links
    .map((link) => [link.slug, link[side].filter((slug) => !link[other].includes(slug))])
    .filter(([, only]) => only.length > 0));
  return {
    created: created.map((idea) => idea.ideaPath),
    added: onlyIn('after', 'before'),
    removed: onlyIn('before', 'after'),
  };
}

/** @returns {boolean} */
function isEntrypoint() {
  if (!process.argv[1]) return false;
  const self = fileURLToPath(import.meta.url);
  if (path.resolve(process.argv[1]) === self) return true;
  try {
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(self);
  } catch {
    return false;
  }
}

if (isEntrypoint()) {
  try {
    const options = parseArguments(process.argv.slice(2));
    const saved = 'request' in options ? saveRequest(options) : saveOptions(options);
    process.stdout.write(`${JSON.stringify(saved)}\n`);
  } catch (error) {
    process.stderr.write(`[FAIL] ${errorMessage(error)}\n`);
    process.exitCode = 1;
  }
}
