#!/usr/bin/env node
// @ts-check
/**
 * Atomically commit validated staged uploads under `.dude/attachments/<NNN>-<slug>/`
 * for an existing canonical idea ledger without mutating `.dude/ideas/` or `.dude/specs/`.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { inventoryLifecycleIdentities } from '../dude-engine/lib/feature.mjs';
import { parseIdeaIdentity } from '../dude-engine/lib/feature-identity.mjs';
import { WORKSPACE_PATHS, resolveMutationPath } from '../dude-engine/lib/workspace-paths.mjs';
import { applyAtomicFileBatch } from './atomic-file-batch.mjs';
import {
  readStagedAttachmentManifest,
  sanitizeAttachmentFilename,
} from './attachments.mjs';

const LINT_PATH = fileURLToPath(new URL('../dude-lint/lint.mjs', import.meta.url));
const OPTION_NAMES = Object.freeze(['--root', '--idea', '--attachments']);
const USAGE = 'expected exactly --root, --idea, and --attachments';

/** @param {unknown} error */
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

/** @param {string[]} args */
function parseArguments(args) {
  if (args.length !== OPTION_NAMES.length * 2) throw new Error(USAGE);
  /** @type {Map<string, string>} */
  const options = new Map();
  for (let index = 0; index < args.length; index += 2) {
    const option = args[index];
    const value = args[index + 1];
    if (!OPTION_NAMES.includes(option)) throw new Error(`unknown argument ${option}`);
    if (options.has(option)) throw new Error(`option ${option} must appear exactly once`);
    if (!value || value.startsWith('--')) throw new Error(`option ${option} requires a value`);
    options.set(option, value);
  }
  for (const option of OPTION_NAMES) {
    if (!options.has(option)) throw new Error(USAGE);
  }
  const root = /** @type {string} */ (options.get('--root'));
  const idea = /** @type {string} */ (options.get('--idea'));
  const attachments = /** @type {string} */ (options.get('--attachments'));
  const identity = parseIdeaIdentity(idea);
  if (!identity) throw new Error('--idea must be an exact numbered direct idea path');
  if (!path.isAbsolute(attachments)) throw new Error('--attachments must be an absolute file path');
  return { root, idea, attachments, identity };
}

/** @param {string} absolutePath @returns {fs.Stats | null} */
function lstatOrNull(absolutePath) {
  try {
    return fs.lstatSync(absolutePath);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

/** @param {ReturnType<typeof parseArguments>} options */
function main(options) {
  const absoluteRoot = path.resolve(options.root);
  const ideaAbsolutePath = resolveMutationPath(absoluteRoot, options.idea);
  const ideaStat = lstatOrNull(ideaAbsolutePath);
  if (!ideaStat) throw new Error(`idea ledger does not exist: ${options.idea}`);
  if (ideaStat.isSymbolicLink() || !ideaStat.isFile()) {
    throw new Error(`idea ledger must be a regular file: ${options.idea}`);
  }

  const inventory = inventoryLifecycleIdentities({ root: absoluteRoot });
  const errors = inventory.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`lifecycle inventory is unsafe (${errors.map((item) => `${item.path}: ${item.message}`).join('; ')})`);
  }
  if (!inventory.ideas.some((idea) => idea.ideaPath === options.idea)) {
    throw new Error(`idea ledger '${options.idea}' was not found in lifecycle inventory`);
  }

  const stagedAttachments = readStagedAttachmentManifest(options.attachments, {
    workspaceRoot: absoluteRoot,
  });

  const folderRel = `${WORKSPACE_PATHS.ATTACHMENTS_DIR}/${options.identity.number}-${options.identity.slug}`;
  const folderAbs = resolveMutationPath(absoluteRoot, folderRel);
  const folderStat = lstatOrNull(folderAbs);
  /** @type {Set<string>} */
  const existingNames = new Set();
  if (folderStat) {
    if (folderStat.isSymbolicLink() || !folderStat.isDirectory()) {
      throw new Error(`attachments target is not a safe directory: ${folderRel}`);
    }
    for (const name of fs.readdirSync(folderAbs)) {
      existingNames.add(name.toLowerCase());
    }
  }

  /** @type {import('./atomic-file-batch.mjs').AtomicFileChange[]} */
  const changes = [];
  /** @type {string[]} */
  const committedPaths = [];
  for (const entry of stagedAttachments) {
    const finalName = sanitizeAttachmentFilename(entry.name, existingNames);
    existingNames.add(finalName.toLowerCase());
    const relPath = `${folderRel}/${finalName}`;
    resolveMutationPath(absoluteRoot, relPath);
    changes.push({ path: relPath, expected: 'missing', staged: entry.content });
    committedPaths.push(relPath);
  }

  const expectedIdeas = JSON.stringify(inventory.ideas);
  const expectedPackages = JSON.stringify(inventory.packages);

  applyAtomicFileBatch({
    root: absoluteRoot,
    changes,
  }, () => {
    const verified = inventoryLifecycleIdentities({ root: absoluteRoot });
    if (verified.diagnostics.some((diagnostic) => diagnostic.severity === 'error')
      || JSON.stringify(verified.ideas) !== expectedIdeas
      || JSON.stringify(verified.packages) !== expectedPackages) {
      throw new Error('lifecycle inventory drifted during attachment commit');
    }
    const lint = spawnSync(process.execPath, [LINT_PATH, absoluteRoot], {
      encoding: 'utf8',
      shell: false,
    });
    if (lint.error) throw new Error(`dude-lint invocation failed (${lint.error.message})`);
    if (lint.status !== 0) throw new Error('dude-lint failed');
  });

  process.stdout.write(`${JSON.stringify({ ideaPath: options.idea, attachments: committedPaths })}\n`);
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
