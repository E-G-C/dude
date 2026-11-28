#!/usr/bin/env node
// @ts-check
/**
 * setup.mjs — check, install, replace, or remove the pinned upstream shadcn/ui
 * skill at `<root>/.agents/skills/shadcn/` with Node built-ins only (no GitHub
 * CLI, no credentials).
 *
 *   status  [--root <dir>] [--json]                          offline and read-only
 *   install [--root <dir>] [--json]                          only into a missing destination
 *   install --replace --expect <digest> [--root <dir>] [--json]
 *   remove  --expect <digest> [--root <dir>] [--json]
 *
 * Install downloads every pinned file from raw.githubusercontent.com, checks its
 * exact size and git blob SHA-1, stages the complete set beside the destination,
 * and renames it into place. `--expect` takes the `digest` printed by `status`,
 * so replace and remove act only on the copy that was inspected.
 *
 * Exit codes: 0 ok, 1 usage, 2 refused or failed.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @typedef {{ path: string, sha: string, size: number }} PinnedFile */
/** @typedef {{ repository: string, path: string, commit: string, files: readonly PinnedFile[] }} Manifest */
/** @typedef {'missing' | 'ready' | 'different' | 'unsafe'} State */
/** @typedef {'none' | 'restored' | 'moved'} Mutation */
/**
 * @typedef {object} Status
 * @property {State} state
 * @property {string} [reason] why an `unsafe` destination was not inspected
 * @property {string[]} [missing] pinned paths absent from a `different` destination
 * @property {string[]} [changed] pinned paths whose bytes differ
 * @property {string[]} [extra] files that are not pinned
 * @property {string} [warning] cleanup that failed after a completed change
 * @property {string | null} digest
 * @property {{ repository: string, path: string, commit: string, url: string }} source
 * @property {string} destination
 * @property {number} totalBytes
 * @property {{ path: string, size: number }[]} files
 */

/** @type {Manifest} */
export const MANIFEST = Object.freeze({
  repository: 'shadcn-ui/ui',
  path: 'skills/shadcn',
  commit: '0e5b2e621a9ee4cf6a604bbe6c5c0d5b70561eb4',
  // Blobs under skills/shadcn/ in https://api.github.com/repos/shadcn-ui/ui/git/trees/<commit>?recursive=1; change the commit and this list together.
  files: Object.freeze(
    [
      { path: 'SKILL.md', sha: '54da13fb6fdca971ec9ee4651cf5ff2cdab2236d', size: 21606 },
      { path: 'agents/openai.yml', sha: 'ab636da86b5ee5b8721b0575af67faa88e4bf838', size: 238 },
      { path: 'assets/shadcn-small.png', sha: '547154b97f2298335159c23eec1dac0d147a1246', size: 1049 },
      { path: 'assets/shadcn.png', sha: 'b7b6814acc25073e5f48099b1fd3f70c47bfb1c3', size: 3852 },
      { path: 'assets/showcase/color-pair.tsx', sha: 'f80177d1e50bf8df22b79914c331e61280d459a4', size: 3448 },
      { path: 'assets/showcase/preview-states.css', sha: 'd90febdbf9fe096ca3f9ef3395c2dbf28f2971f6', size: 425 },
      { path: 'assets/showcase/state-matrix.tsx', sha: '69afba4f7e4f14a979793695a82c86a794ed3a6d', size: 1682 },
      { path: 'cli.md', sha: '8a1d1958710902e2d38a3dd03d00aa09ab165dfe', size: 17304 },
      { path: 'customization.md', sha: 'd43506d40520e8271da0b8ac9f994e190dbb9998', size: 6279 },
      { path: 'design-system-page.md', sha: 'cfa2f4186fe36c295a5878354f1ca2dd2cf66bf7', size: 15790 },
      { path: 'design-system.md', sha: '018f87bd78fad10ff309f9bc9bd88e0b10172b60', size: 21621 },
      { path: 'evals/evals.json', sha: 'f70c8c109bab36619dfcbe73ddc4983ce0028b7f', size: 10626 },
      { path: 'mcp.md', sha: '6539ddaa2d0bc9e9d1fdf07658e1b0955136b721', size: 3510 },
      { path: 'registry.md', sha: '5369468bbe43126379161a403a53717ee86e2d9b', size: 8817 },
      { path: 'rules/base-vs-radix.md', sha: 'c1ed7d111a0195cab801d2b3d38dee3aee0b8e10', size: 6954 },
      { path: 'rules/chat.md', sha: 'b493fbd348190123a5fe0f4c66b115836ae9a0bc', size: 17626 },
      { path: 'rules/composition.md', sha: 'a8aa4274c1aaabf673fe7bdb69d90983ad56059d', size: 4892 },
      { path: 'rules/forms.md', sha: 'f451e2f7bc17d9c5738691931964744a568ea5d6', size: 4857 },
      { path: 'rules/icons.md', sha: 'bba8102f01ef9fd9bd7ce2adc73e562869d5d09e', size: 1958 },
      { path: 'rules/styling.md', sha: '4e6e063e1c7bc386e49f55da800546571b9e070b', size: 4675 },
      { path: 'scripts/showcase-coverage.mjs', sha: 'd8a4eab93cb2da6dbe24290483cf570c7d04bf6e', size: 1453 },
    ].map((file) => Object.freeze(file)),
  ),
});

const PARENT = '.agents/skills';
const DESTINATION = `${PARENT}/shadcn`;
const RAW_BASE = 'https://raw.githubusercontent.com';
const FETCH_TIMEOUT_MS = 30_000;
const STAGING_PREFIX = '.shadcn-staging-';
const BACKUP_PREFIX = '.shadcn-backup-';

/** A refused or failed operation; `mutation` says what happened to the destination. */
class SetupError extends Error {
  /**
   * @param {string} message
   * @param {Mutation} [mutation]
   */
  constructor(message, mutation = 'none') {
    super(message);
    this.name = 'SetupError';
    this.mutation = mutation;
  }
}

/**
 * Compare the destination with the pinned files. Offline and read-only; links
 * are reported, never followed.
 * @param {string} root
 * @param {{ manifest?: Manifest }} [options]
 * @returns {Status}
 */
export function status(root, { manifest = MANIFEST } = {}) {
  const { destination } = locate(root);
  const scan = scanDestination(destination);
  if (scan === null) return report(manifest, 'missing', null);
  if (typeof scan === 'string') return report(manifest, 'unsafe', null, { reason: scan });

  /** @type {string[]} */
  const missing = [];
  /** @type {string[]} */
  const changed = [];
  for (const pinned of manifest.files) {
    const found = scan.get(pinned.path);
    if (!found) missing.push(pinned.path);
    else if (found.size !== pinned.size || found.blobSha !== pinned.sha) changed.push(pinned.path);
  }
  const pinnedPaths = new Set(manifest.files.map((file) => file.path));
  const extra = [...scan.keys()].filter((file) => !pinnedPaths.has(file));
  const digest = digestOf([...scan].map(([file, hashes]) => [file, hashes.sha256]));
  if (missing.length + changed.length + extra.length === 0) return report(manifest, 'ready', digest);
  return report(manifest, 'different', digest, {
    missing: missing.sort(),
    changed: changed.sort(),
    extra: extra.sort(),
  });
}

/** @typedef {{ size: number, blobSha: string, sha256: string }} FileHashes */

/**
 * @param {string} destination
 * @returns {Map<string, FileHashes> | string | null} hashes by POSIX path, why the tree is unsafe, or null when absent
 */
function scanDestination(destination) {
  let stats;
  try {
    stats = fs.lstatSync(destination);
  } catch (error) {
    const code = /** @type {NodeJS.ErrnoException} */ (error).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw error;
  }
  if (stats.isSymbolicLink()) return `${DESTINATION} is a symbolic link`;
  if (!stats.isDirectory()) return `${DESTINATION} is not a directory`;
  /** @type {Map<string, FileHashes>} */
  const files = new Map();
  return walk(destination, '', files) ?? files;
}

/**
 * Hash every regular file below `dir`; empty directories contribute nothing.
 * @param {string} dir
 * @param {string} prefix POSIX path of `dir` below the destination: '' or ending in '/'
 * @param {Map<string, FileHashes>} files
 * @returns {string | undefined} why the tree is unsafe
 */
function walk(dir, prefix, files) {
  for (const name of fs.readdirSync(dir).sort()) {
    const abs = path.join(dir, name);
    const rel = `${prefix}${name}`;
    const stats = fs.lstatSync(abs);
    if (stats.isSymbolicLink()) return `${DESTINATION}/${rel} is a symbolic link`;
    if (stats.isDirectory()) {
      const reason = walk(abs, `${rel}/`, files);
      if (reason) return reason;
    } else if (stats.isFile()) {
      const bytes = fs.readFileSync(abs);
      files.set(rel, { size: bytes.length, blobSha: gitBlobSha(bytes), sha256: sha256Hex(bytes) });
    } else {
      return `${DESTINATION}/${rel} is not a regular file or directory`;
    }
  }
  return undefined;
}

/**
 * @param {Uint8Array} bytes
 * @returns {string} git's blob SHA-1: sha1("blob <size>\0" + bytes)
 */
function gitBlobSha(bytes) {
  return crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

/** @param {Uint8Array} bytes @returns {string} */
function sha256Hex(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

/**
 * `sha256:` over the sorted `<posix path>\0<sha256 hex>\n` lines of every regular file.
 * @param {[string, string][]} entries path and sha256 hex of each file
 * @returns {string}
 */
function digestOf(entries) {
  const lines = entries.map(([file, hash]) => `${file}\0${hash}\n`).sort();
  return `sha256:${sha256Hex(Buffer.from(lines.join(''), 'utf8'))}`;
}

/**
 * @param {Manifest} manifest
 * @param {State} state
 * @param {string | null} digest
 * @param {Pick<Status, 'reason' | 'missing' | 'changed' | 'extra' | 'warning'>} [details]
 * @returns {Status}
 */
function report(manifest, state, digest, details = {}) {
  return {
    state,
    ...details,
    digest,
    source: {
      repository: manifest.repository,
      path: manifest.path,
      commit: manifest.commit,
      url: `https://github.com/${manifest.repository}/tree/${manifest.commit}/${manifest.path}`,
    },
    destination: DESTINATION,
    totalBytes: manifest.files.reduce((total, file) => total + file.size, 0),
    files: manifest.files.map((file) => ({ path: file.path, size: file.size })),
  };
}

/**
 * @param {string} root
 * @returns {{ parent: string, destination: string }}
 */
function locate(root) {
  const base = path.resolve(root);
  if (!fs.statSync(base, { throwIfNoEntry: false })?.isDirectory()) {
    throw new SetupError(`root is not a directory: ${base}`);
  }
  const parent = path.join(base, ...PARENT.split('/'));
  return { parent, destination: path.join(parent, 'shadcn') };
}

/**
 * Download and verify the complete pinned set, stage it beside the destination,
 * and rename it into place. Plain install requires a missing destination.
 * `replace` requires a safe destination whose digest equals `expect`; the old
 * copy is moved aside, and moved back if the new copy cannot take its place.
 * @param {string} root
 * @param {{ replace?: boolean, expect?: string, fetchImpl: typeof fetch, manifest?: Manifest }} options
 * @returns {Promise<Status>}
 */
export async function install(root, { replace = false, expect, fetchImpl, manifest = MANIFEST }) {
  if (typeof fetchImpl !== 'function') throw new SetupError('fetch is unavailable; use Node.js 20 or later');
  if (replace !== (expect !== undefined)) throw new SetupError('replace and expect must be used together');
  const { parent, destination } = locate(root);
  const current = status(root, { manifest });
  if (replace) {
    requireExpected(current, expect);
  } else if (current.state !== 'missing') {
    throw new SetupError(
      `${DESTINATION} already exists (state: ${current.state}); install only creates a missing destination`,
    );
  }

  const downloads = await download(manifest, fetchImpl);
  const digest = digestOf(downloads.map(({ path: file, bytes }) => [file, sha256Hex(bytes)]));
  const staging = writeStaging(parent, downloads);
  if (!replace) {
    try {
      fs.renameSync(staging, destination);
    } catch (error) {
      throw discard(staging, error, 'none');
    }
    return report(manifest, 'ready', digest);
  }

  const backup = path.join(parent, uniqueName(BACKUP_PREFIX));
  try {
    // The copy may have changed while the files were downloading.
    requireExpected(status(root, { manifest }), expect);
    fs.renameSync(destination, backup);
  } catch (error) {
    throw discard(staging, error, 'none');
  }
  try {
    fs.renameSync(staging, destination);
  } catch (error) {
    try {
      fs.renameSync(backup, destination);
    } catch (restoreError) {
      const message = `${describe(error)}; restoring the previous copy also failed (${describe(restoreError)}); it is at ${display(backup)}`;
      throw discard(staging, message, 'moved');
    }
    throw discard(staging, error, 'restored');
  }
  const warning = deleteOrWarn(backup);
  return report(manifest, 'ready', digest, warning ? { warning } : {});
}

/**
 * Delete the destination when it is safe and its digest equals `expect`.
 * @param {string} root
 * @param {{ expect?: string, manifest?: Manifest }} options
 * @returns {Status}
 */
export function remove(root, { expect, manifest = MANIFEST }) {
  const { parent, destination } = locate(root);
  requireExpected(status(root, { manifest }), expect);
  // Rename first so a failed delete leaves a stray sibling, never a partial destination.
  const removed = path.join(parent, uniqueName(BACKUP_PREFIX));
  fs.renameSync(destination, removed);
  const warning = deleteOrWarn(removed);
  return report(manifest, 'missing', null, warning ? { warning } : {});
}

/**
 * @param {Status} current
 * @param {string | undefined} expect
 */
function requireExpected(current, expect) {
  if (!expect) throw new SetupError('an expected digest from status is required');
  if (current.state === 'missing') throw new SetupError(`${DESTINATION} does not exist`);
  if (current.state === 'unsafe') throw new SetupError(`${DESTINATION} is unsafe: ${current.reason}`);
  if (current.digest !== expect) {
    throw new SetupError(`${DESTINATION} digest is ${current.digest}, not the expected ${expect}`);
  }
}

/**
 * Fetch every pinned file and verify its exact size and git blob SHA-1.
 * Nothing touches the disk; at most one chunk past each expected size is read.
 * @param {Manifest} manifest
 * @param {typeof fetch} fetchImpl
 * @returns {Promise<{ path: string, bytes: Buffer }[]>}
 */
async function download(manifest, fetchImpl) {
  const downloads = [];
  for (const file of manifest.files) {
    const encoded = file.path.split('/').map(encodeURIComponent).join('/');
    const url = `${RAW_BASE}/${manifest.repository}/${manifest.commit}/${manifest.path}/${encoded}`;
    let bytes;
    try {
      const response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status}`);
      }
      bytes = await readAtMost(response, file.size);
    } catch (error) {
      throw new SetupError(`could not download ${file.path}: ${describe(error)}`);
    }
    if (bytes.length !== file.size) {
      const received = bytes.length > file.size ? `more than ${file.size}` : String(bytes.length);
      throw new SetupError(`${file.path}: expected ${file.size} bytes, received ${received}`);
    }
    if (gitBlobSha(bytes) !== file.sha) {
      throw new SetupError(`${file.path}: content does not match pinned git blob ${file.sha}`);
    }
    downloads.push({ path: file.path, bytes });
  }
  return downloads;
}

/**
 * Read a response body, stopping once it is longer than `limit` bytes.
 * @param {Response} response
 * @param {number} limit
 * @returns {Promise<Buffer>}
 */
async function readAtMost(response, limit) {
  /** @type {Uint8Array[]} */
  const chunks = [];
  let length = 0;
  // Leaving the loop early cancels the stream.
  for await (const chunk of response.body ?? []) {
    chunks.push(chunk);
    length += chunk.byteLength;
    if (length > limit) break;
  }
  return Buffer.concat(chunks);
}

/**
 * Write the verified files into a new, uniquely named directory beside the destination.
 * @param {string} parent
 * @param {{ path: string, bytes: Buffer }[]} downloads
 * @returns {string} the staging directory
 */
function writeStaging(parent, downloads) {
  fs.mkdirSync(parent, { recursive: true });
  // Not mkdtemp: its owner-only mode would carry over to the installed directory.
  const staging = path.join(parent, uniqueName(STAGING_PREFIX));
  fs.mkdirSync(staging);
  try {
    for (const { path: file, bytes } of downloads) {
      const target = path.join(staging, ...file.split('/'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
    }
  } catch (error) {
    throw discard(staging, error, 'none');
  }
  return staging;
}

/**
 * Remove the staging directory after a failure without hiding that failure.
 * @param {string} staging
 * @param {unknown} error
 * @param {Mutation} mutation
 * @returns {SetupError}
 */
function discard(staging, error, mutation) {
  let message = describe(error);
  try {
    removeTree(staging);
  } catch (cleanupError) {
    message += `; could not remove ${display(staging)}: ${describe(cleanupError)}`;
  }
  return new SetupError(message, mutation);
}

/**
 * Delete a copy that was moved aside. The change already stands, so a failure
 * becomes a warning naming the leftover rather than an error.
 * @param {string} dir
 * @returns {string | undefined}
 */
function deleteOrWarn(dir) {
  try {
    removeTree(dir);
    return undefined;
  } catch (error) {
    return `could not delete ${display(dir)}: ${describe(error)}; delete it manually`;
  }
}

/** @param {string} dir */
function removeTree(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}

/** @param {string} prefix @returns {string} */
function uniqueName(prefix) {
  return `${prefix}${crypto.randomBytes(4).toString('hex')}`;
}

/** @param {string} sibling staging or backup directory @returns {string} */
function display(sibling) {
  return `${PARENT}/${path.basename(sibling)}`;
}

/** @param {unknown} error @returns {string} */
function describe(error) {
  if (!(error instanceof Error)) return String(error);
  const cause = /** @type {{ message?: string, code?: string } | undefined} */ (error.cause);
  const detail = cause?.message || cause?.code;
  return detail ? `${error.message} (${detail})` : error.message;
}

/* --------------------------------------------------------------------- cli */

const USAGE = `usage: node setup.mjs status [--root <dir>] [--json]
       node setup.mjs install [--root <dir>] [--json]
       node setup.mjs install --replace --expect <digest> [--root <dir>] [--json]
       node setup.mjs remove --expect <digest> [--root <dir>] [--json]`;

/** @type {Record<Mutation, string>} */
const MUTATION_NOTES = {
  none: 'nothing changed',
  restored: 'previous copy restored',
  moved: 'previous copy not restored',
};

/**
 * @typedef {object} CliOptions
 * @property {'status' | 'install' | 'remove'} command
 * @property {string} root
 * @property {boolean} json
 * @property {boolean} replace
 * @property {string} [expect]
 */

/**
 * @param {string[]} argv
 * @returns {CliOptions | { usage: string }}
 */
function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (command !== 'status' && command !== 'install' && command !== 'remove') {
    return { usage: command ? `unknown command: ${command}` : 'missing command' };
  }
  /** @type {CliOptions} */
  const options = { command, root: process.cwd(), json: false, replace: false };
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--json') {
      options.json = true;
    } else if (arg === '--replace' && command === 'install') {
      options.replace = true;
    } else if (arg === '--root' || (arg === '--expect' && command !== 'status')) {
      const value = rest[i + 1];
      if (value === undefined || value.startsWith('--')) return { usage: `${arg} needs a value` };
      if (arg === '--root') options.root = value;
      else options.expect = value;
      i += 1;
    } else {
      return { usage: `unexpected argument for ${command}: ${arg}` };
    }
  }
  if (command === 'install' && options.replace !== (options.expect !== undefined)) {
    return { usage: 'install takes --replace and --expect <digest> together' };
  }
  if (command === 'remove' && options.expect === undefined) return { usage: 'remove needs --expect <digest>' };
  return options;
}

/** @param {Status} result @returns {string} */
function formatStatus(result) {
  const lines = [`state: ${result.state}`];
  if (result.reason) lines.push(`reason: ${result.reason}`);
  lines.push(
    `source: ${result.source.repository} ${result.source.path} @ ${result.source.commit}`,
    `url: ${result.source.url}`,
    `destination: ${result.destination}`,
    `pinned: ${result.files.length} files, ${result.totalBytes} bytes`,
    `digest: ${result.digest ?? 'none'}`,
  );
  for (const key of /** @type {const} */ (['missing', 'changed', 'extra'])) {
    const paths = result[key];
    if (paths?.length) lines.push(`${key} (${paths.length}): ${paths.join(', ')}`);
  }
  return `${lines.join('\n')}\n`;
}

/** @param {object} value */
function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

/**
 * @param {string[]} argv
 * @returns {Promise<number>} exit code
 */
async function main(argv) {
  const parsed = parseArgs(argv);
  if ('usage' in parsed) {
    if (argv.includes('--json')) printJson({ ok: false, error: parsed.usage, mutation: 'none' });
    else process.stderr.write(`[FAIL] ${parsed.usage}\n${USAGE}\n`);
    return 1;
  }
  const { command, root, json, replace, expect } = parsed;
  try {
    const result =
      command === 'status'
        ? status(root)
        : command === 'install'
          ? await install(root, { replace, expect, fetchImpl: globalThis.fetch })
          : remove(root, { expect });
    if (json) {
      printJson({ ok: true, ...result });
    } else {
      if (command !== 'status') {
        const verb = command === 'remove' ? 'removed' : replace ? 'replaced' : 'installed';
        process.stdout.write(`[OK] ${verb} ${DESTINATION}\n`);
      }
      if (result.warning) process.stdout.write(`[WARN] ${result.warning}\n`);
      process.stdout.write(formatStatus(result));
    }
    return 0;
  } catch (error) {
    const mutation = error instanceof SetupError ? error.mutation : 'none';
    if (json) printJson({ ok: false, error: describe(error), mutation });
    else process.stderr.write(`[FAIL] ${describe(error)} (${MUTATION_NOTES[mutation]})\n`);
    return 2;
  }
}

/** @param {string} metaUrl @param {string | undefined} argv1 @returns {boolean} */
function isMainModule(metaUrl, argv1) {
  if (!argv1) return false;
  try {
    return fs.realpathSync(fileURLToPath(metaUrl)) === fs.realpathSync(path.resolve(argv1));
  } catch {
    return false;
  }
}

if (isMainModule(import.meta.url, process.argv[1])) {
  process.exitCode = await main(process.argv.slice(2));
}
