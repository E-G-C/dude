#!/usr/bin/env node
// @ts-check
/**
 * Check and save what an existing idea needs and whether it is an Epic.
 *
 * `--depends-on` replaces the whole list, and an empty value removes the line.
 * `--epic false` removes the mark. What isn't given stays. A change also adds
 * one log line with the old and the new values. Every other byte stays as it
 * is, and if something is refused or a check fails, so does the whole file.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CANONICAL_IDEA_KEYS,
  inventoryLifecycleIdentities,
  readDependencies,
} from '../dude-engine/lib/feature.mjs';
import { parseFrontmatterScalars, parseIdeaIdentity } from '../dude-engine/lib/feature-identity.mjs';
import { scanMarkdownVisibility } from '../dude-engine/lib/tasks.mjs';
import { collectLifecycleItems } from '../dude-lightweight-execution/backlog.mjs';
import { applyAtomicFileBatch } from './atomic-file-batch.mjs';

const LINT_PATH = fileURLToPath(new URL('../dude-lint/lint.mjs', import.meta.url));
const OPTION_NAMES = Object.freeze(['--root', '--idea', '--depends-on', '--epic']);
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
  const time = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const { contentEnd, end } = lastLogLine(lines);
  // The file may end right after the last event, without a line break.
  const lineBreak = contentEnd === end ? newline : '';
  edits.push({ start: end, end, text: `${lineBreak}- ${time} - brainstorm: Changed ${event}.${newline}` });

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

/** @param {ReturnType<typeof parseArguments>} options */
function main(options) {
  const root = path.resolve(options.root);
  const inventory = inventoryLifecycleIdentities({ root });
  const errors = inventory.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`lifecycle inventory is unsafe (${errors.map((item) => `${item.path}: ${item.message}`).join('; ')})`);
  }
  if (!inventory.ideas.some((idea) => idea.ideaPath === options.idea)) {
    throw new Error(`idea ledger does not exist: ${options.idea}`);
  }

  const current = fs.readFileSync(path.join(root, ...options.idea.split('/')));
  const frontmatter = parseFrontmatterScalars(current, { canonicalKeys: CANONICAL_IDEA_KEYS });
  const recorded = readDependencies(frontmatter.scalars);
  const dependsOn = /** @type {string[]} */ (options.dependsOn ?? recorded.dependsOn);
  const epic = options.epic ?? recorded.epic;
  assertDependencies(collectLifecycleItems({ root }), options.slug, dependsOn, recorded.dependsOn ?? []);

  const staged = editIdea(current, frontmatter, [
    ['depends-on', recorded.dependsOn?.join(', ') ?? frontmatter.scalars.get('depends-on').value, dependsOn.join(', ')],
    ['epic', recorded.epic ? 'true' : '', epic ? 'true' : ''],
  ]);
  if (staged) {
    const expected = JSON.stringify([inventory.ideas, inventory.packages]);
    applyAtomicFileBatch({ root, changes: [{ path: options.idea, expected: current, staged }] }, () => {
      const verified = inventoryLifecycleIdentities({ root });
      if (verified.diagnostics.some((diagnostic) => diagnostic.severity === 'error')
        || JSON.stringify([verified.ideas, verified.packages]) !== expected) {
        throw new Error('lifecycle inventory drifted while the dependencies were saved');
      }
      const lint = spawnSync(process.execPath, [LINT_PATH, root], { encoding: 'utf8', shell: false });
      if (lint.error) throw new Error(`dude-lint invocation failed (${lint.error.message})`);
      if (lint.status !== 0) throw new Error('dude-lint failed');
    });
  }
  process.stdout.write(`${JSON.stringify({ ideaPath: options.idea, dependsOn, epic })}\n`);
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
    main(parseArguments(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write(`[FAIL] ${errorMessage(error)}\n`);
    process.exitCode = 1;
  }
}
