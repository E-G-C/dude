#!/usr/bin/env node
// @ts-check
/**
 * setup.mjs — check, refresh, or remove the Dude-private upstream shadcn/ui
 * skill cache at `<root>/.dude/cache/shadcn/` with Node built-ins only (no
 * GitHub CLI, no credentials).
 *
 *   status [--root <dir>] [--json]                       offline and read-only
 *   ensure [--force] [--root <dir>] [--json]             TTL/ETag refresh with stale-fallback
 *   remove --expect <digest> [--root <dir>] [--json]     safe digest-checked deletion
 *
 * Exit codes: 0 ok, 1 usage, 2 refused or failed.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @typedef {'missing' | 'ready' | 'different' | 'unsafe'} State */
/** @typedef {'none' | 'restored' | 'moved'} Mutation */
/** @typedef {'cached-ttl' | 'not-modified' | 'up-to-date' | 'installed' | 'updated' | 'stale-fallback'} RefreshMode */
/** @typedef {{ path: string, sha: string, size: number }} FileEntry */
/** @typedef {{ repository: string, branch: string, path: string, commit: string | null, url: string | null }} SourceInfo */
/**
 * @typedef {object} CacheMeta
 * @property {1} version
 * @property {{ repository: string, branch: string, path: string, commit: string, url: string }} source
 * @property {string | null} etag
 * @property {string} lastCheckedAt
 * @property {string} updatedAt
 * @property {number} totalBytes
 * @property {FileEntry[]} files
 */
/**
 * @typedef {object} Status
 * @property {State} state
 * @property {string} [reason]
 * @property {string[]} [missing]
 * @property {string[]} [changed]
 * @property {string[]} [extra]
 * @property {string} [warning]
 * @property {string | null} digest
 * @property {SourceInfo} source
 * @property {string} destination
 * @property {string | null} lastCheckedAt
 * @property {string | null} updatedAt
 * @property {number} totalBytes
 * @property {{ path: string, size: number }[]} files
 */
/**
 * @typedef {Status & {
 *   refresh: RefreshMode,
 *   previousCommit?: string,
 *   fallbackReason?: string,
 * }} EnsureResult
 */
/**
 * @typedef {object} EnsureOptions
 * @property {boolean} [force]
 * @property {typeof fetch} [fetchImpl]
 * @property {number} [ttlMs]
 * @property {number} [timeoutMs]
 * @property {() => number} [now]
 */
/**
 * @typedef {object} Paths
 * @property {string} dudeDir
 * @property {string} cacheDir
 * @property {string} gitignorePath
 * @property {string} destination
 * @property {string} metaPath
 */
/** @typedef {{ size: number, blobSha: string, sha256: string }} FileHashes */

export const CACHE_DIR = '.dude/cache';
export const DESTINATION = '.dude/cache/shadcn';
export const META_PATH = '.dude/cache/shadcn-meta.json';
export const GITIGNORE_PATH = '.dude/cache/.gitignore';
export const UPSTREAM = Object.freeze({
  repository: 'shadcn-ui/ui',
  branch: 'main',
  path: 'skills/shadcn',
});
export const DEFAULT_TTL_MS = 15 * 60 * 1000;
export const FETCH_TIMEOUT_MS = 30_000;
export const MAX_FILES = 100;
export const MAX_TOTAL_BYTES = 2 * 1024 * 1024;

const API_BASE = 'https://api.github.com';
const RAW_BASE = 'https://raw.githubusercontent.com';
const USER_AGENT = 'dude-pack-shadcn-setup';
const MAX_COMMIT_JSON_BYTES = 256 * 1024;
const MAX_TREE_JSON_BYTES = 16 * 1024 * 1024;
const STAGING_PREFIX = '.shadcn-staging-';
const BACKUP_PREFIX = '.shadcn-backup-';
const META_TEMP_PREFIX = '.shadcn-meta-';
const GITIGNORE_CONTENT = '*\n';
const SHA_HEX_RE = /^[0-9a-f]{40}$/;

/** A refused or failed operation; `mutation` says what happened to the cache. */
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
 * Inspect the private shadcn skill cache offline and read-only.
 * Never creates directories or follows symbolic links.
 * @param {string} root
 * @returns {Status}
 */
export function status(root) {
  return inspectCache(locate(root)).status;
}

/**
 * Ensure the private shadcn skill cache is populated and fresh.
 * Uses local TTL, conditional ETag checks, exact commit tree and blob SHA-1
 * verification, atomic staging/swap with rollback, and `stale-fallback` when a
 * valid local cache already exists.
 * @param {string} root
 * @param {EnsureOptions} [options]
 * @returns {Promise<EnsureResult>}
 */
export async function ensure(root, options = {}) {
  const {
    force = false,
    ttlMs = DEFAULT_TTL_MS,
    timeoutMs = FETCH_TIMEOUT_MS,
    now = () => Date.now(),
  } = options;
  const fetchImpl = 'fetchImpl' in options ? options.fetchImpl : globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    throw new SetupError('fetch is unavailable; use Node.js 24 or later', 'none');
  }

  const paths = locate(root);
  const inspected = inspectCache(paths);
  const current = inspected.status;
  const meta = inspected.meta;
  if (current.state === 'unsafe') {
    throw new SetupError(`${DESTINATION} is unsafe: ${current.reason}`, 'none');
  }

  const validMeta = current.state === 'ready' ? meta : null;
  const checkNowMs = now();

  if (validMeta && !force) {
    const elapsed = checkNowMs - Date.parse(validMeta.lastCheckedAt);
    if (elapsed >= 0 && elapsed < ttlMs) {
      ensureCacheGitignore(paths);
      return { ...current, refresh: 'cached-ttl' };
    }
  }

  /**
   * @type {{ kind: 'not-modified', etag: string | null }
   *   | { kind: 'up-to-date', etag: string | null }
   *   | { kind: 'downloaded', sha: string, etag: string | null, files: FileEntry[], totalBytes: number, downloads: { path: string, bytes: Buffer }[] }}
   */
  let upstream;
  try {
    const commitCheck = await fetchCommit(fetchImpl, validMeta ? validMeta.etag : null, timeoutMs);
    if (commitCheck.kind === 'not-modified') {
      if (!validMeta) {
        throw new Error('upstream returned HTTP 304 without a valid local cache');
      }
      upstream = { kind: 'not-modified', etag: commitCheck.etag };
    } else if (validMeta && commitCheck.sha === validMeta.source.commit) {
      upstream = { kind: 'up-to-date', etag: commitCheck.etag };
    } else {
      const { files, totalBytes } = await resolveTree(fetchImpl, commitCheck.sha, commitCheck.treeSha, timeoutMs);
      const downloads = await downloadBlobs(commitCheck.sha, files, fetchImpl, timeoutMs);
      upstream = {
        kind: 'downloaded',
        sha: commitCheck.sha,
        etag: commitCheck.etag,
        files,
        totalBytes,
        downloads,
      };
    }
  } catch (error) {
    if (validMeta) {
      return {
        ...current,
        refresh: 'stale-fallback',
        fallbackReason: describe(error),
      };
    }
    throw error instanceof SetupError ? error : new SetupError(describe(error), 'none');
  }

  const nowIso = new Date(now()).toISOString();

  if (upstream.kind === 'not-modified' || upstream.kind === 'up-to-date') {
    if (!validMeta) throw new SetupError('local cache metadata disappeared unexpectedly', 'none');
    ensureCacheGitignore(paths);
    /** @type {CacheMeta} */
    const refreshedMeta = {
      ...validMeta,
      etag: upstream.kind === 'not-modified' ? (upstream.etag ?? validMeta.etag) : upstream.etag,
      lastCheckedAt: nowIso,
    };
    writeMetaAtomic(paths, refreshedMeta);
    return {
      ...current,
      lastCheckedAt: nowIso,
      refresh: upstream.kind,
    };
  }

  /** @type {CacheMeta} */
  const newMeta = {
    version: 1,
    source: {
      repository: UPSTREAM.repository,
      branch: UPSTREAM.branch,
      path: UPSTREAM.path,
      commit: upstream.sha,
      url: buildSourceUrl(upstream.sha),
    },
    etag: upstream.etag,
    lastCheckedAt: nowIso,
    updatedAt: nowIso,
    totalBytes: upstream.totalBytes,
    files: upstream.files,
  };
  const digest = digestOf(upstream.downloads.map(({ path: file, bytes }) => [file, sha256Hex(bytes)]));
  return stageAndSwap(paths, upstream.downloads, newMeta, digest, meta);
}

/**
 * Remove `.dude/cache/shadcn/` and `.dude/cache/shadcn-meta.json` when the
 * cache is safe and its current digest matches `expect`.
 * @param {string} root
 * @param {{ expect?: string }} [options]
 * @returns {Status}
 */
export function remove(root, { expect } = {}) {
  const paths = locate(root);
  const current = inspectCache(paths).status;
  requireExpected(current, expect);

  // Rename first so a failed delete leaves a stray sibling, never a partial cache.
  const removed = path.join(paths.cacheDir, uniqueName(BACKUP_PREFIX));
  try {
    fs.renameSync(paths.destination, removed);
  } catch (error) {
    throw new SetupError(describe(error), 'none');
  }
  try {
    fs.rmSync(paths.metaPath, { force: true });
  } catch (error) {
    try {
      fs.renameSync(removed, paths.destination);
    } catch (restoreError) {
      const message = `${describe(error)}; restoring the previous copy also failed (${describe(restoreError)}); it is at ${display(removed)}`;
      throw new SetupError(message, 'moved');
    }
    throw new SetupError(describe(error), 'restored');
  }
  const warning = deleteOrWarn(removed);
  return buildStatus('missing', null, null, warning ? { warning } : {});
}

/* ----------------------------------------------------- local cache helpers */

/**
 * @param {string} root
 * @returns {Paths}
 */
function locate(root) {
  const base = path.resolve(root);
  if (!fs.statSync(base, { throwIfNoEntry: false })?.isDirectory()) {
    throw new SetupError(`root is not a directory: ${base}`, 'none');
  }
  const dudeDir = path.join(base, '.dude');
  const cacheDir = path.join(dudeDir, 'cache');
  return {
    dudeDir,
    cacheDir,
    gitignorePath: path.join(cacheDir, '.gitignore'),
    destination: path.join(cacheDir, 'shadcn'),
    metaPath: path.join(cacheDir, 'shadcn-meta.json'),
  };
}

/**
 * @typedef {object} SafetyInspection
 * @property {string | null} unsafe
 * @property {boolean} destinationExists
 * @property {boolean} metaExists
 * @property {Map<string, FileHashes> | null} files
 */

/**
 * Inspect `.dude`, `.dude/cache`, `.dude/cache/.gitignore`,
 * `.dude/cache/shadcn-meta.json`, `.dude/cache/shadcn`, and all nested entries
 * using `lstatSync` without following symlinks.
 * @param {Paths} paths
 * @param {boolean} [scanFiles]
 * @returns {SafetyInspection}
 */
function inspectSafety(paths, scanFiles = true) {
  const dudeStats = lstatOptional(paths.dudeDir);
  if (!dudeStats) {
    return { unsafe: null, destinationExists: false, metaExists: false, files: null };
  }
  if (dudeStats.isSymbolicLink()) return unsafeResult('.dude is a symbolic link');
  if (!dudeStats.isDirectory()) return unsafeResult('.dude is not a directory');

  const cacheStats = lstatOptional(paths.cacheDir);
  if (!cacheStats) {
    return { unsafe: null, destinationExists: false, metaExists: false, files: null };
  }
  if (cacheStats.isSymbolicLink()) return unsafeResult(`${CACHE_DIR} is a symbolic link`);
  if (!cacheStats.isDirectory()) return unsafeResult(`${CACHE_DIR} is not a directory`);

  const gitignoreStats = lstatOptional(paths.gitignorePath);
  if (gitignoreStats) {
    if (gitignoreStats.isSymbolicLink()) return unsafeResult(`${GITIGNORE_PATH} is a symbolic link`);
    if (!gitignoreStats.isFile()) return unsafeResult(`${GITIGNORE_PATH} is not a regular file`);
  }

  const metaStats = lstatOptional(paths.metaPath);
  if (metaStats) {
    if (metaStats.isSymbolicLink()) return unsafeResult(`${META_PATH} is a symbolic link`);
    if (!metaStats.isFile()) return unsafeResult(`${META_PATH} is not a regular file`);
  }

  const destStats = lstatOptional(paths.destination);
  if (!destStats) {
    return { unsafe: null, destinationExists: false, metaExists: metaStats !== null, files: null };
  }
  if (destStats.isSymbolicLink()) return unsafeResult(`${DESTINATION} is a symbolic link`);
  if (!destStats.isDirectory()) return unsafeResult(`${DESTINATION} is not a directory`);

  if (!scanFiles) {
    return { unsafe: null, destinationExists: true, metaExists: metaStats !== null, files: null };
  }

  /** @type {Map<string, FileHashes>} */
  const files = new Map();
  const walkReason = walk(paths.destination, '', files);
  if (walkReason) return unsafeResult(walkReason);
  return { unsafe: null, destinationExists: true, metaExists: metaStats !== null, files };
}

/** @param {string} reason @returns {SafetyInspection} */
function unsafeResult(reason) {
  return { unsafe: reason, destinationExists: false, metaExists: false, files: null };
}

/**
 * @param {string} target
 * @returns {fs.Stats | null}
 */
function lstatOptional(target) {
  try {
    return fs.lstatSync(target);
  } catch (error) {
    const code = /** @type {NodeJS.ErrnoException} */ (error).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw error;
  }
}

/**
 * @param {Paths} paths
 * @returns {{ status: Status, meta: CacheMeta | null }}
 */
function inspectCache(paths) {
  const safety = inspectSafety(paths, true);
  if (safety.unsafe) {
    return { status: buildStatus('unsafe', null, null, { reason: safety.unsafe }), meta: null };
  }
  if (!safety.destinationExists || !safety.files) {
    return { status: buildStatus('missing', null, null), meta: null };
  }

  const scan = safety.files;
  const digest = digestOf([...scan].map(([file, hashes]) => [file, hashes.sha256]));
  const meta = safety.metaExists ? readMeta(paths.metaPath) : null;
  if (!meta) {
    return {
      status: buildStatus('different', digest, null, {
        reason: 'cache metadata is missing or invalid',
        missing: [],
        changed: [],
        extra: [...scan.keys()].sort(compareStrings),
      }),
      meta: null,
    };
  }

  /** @type {string[]} */
  const missing = [];
  /** @type {string[]} */
  const changed = [];
  for (const expected of meta.files) {
    const found = scan.get(expected.path);
    if (!found) missing.push(expected.path);
    else if (found.size !== expected.size || found.blobSha !== expected.sha) changed.push(expected.path);
  }
  const trackedPaths = new Set(meta.files.map((file) => file.path));
  const extra = [...scan.keys()].filter((file) => !trackedPaths.has(file)).sort(compareStrings);
  if (missing.length + changed.length + extra.length === 0) {
    return { status: buildStatus('ready', digest, meta), meta };
  }
  return {
    status: buildStatus('different', digest, meta, {
      missing: missing.sort(compareStrings),
      changed: changed.sort(compareStrings),
      extra,
    }),
    meta,
  };
}

/**
 * Hash every regular file below `dir`; empty directories contribute nothing.
 * @param {string} dir
 * @param {string} prefix POSIX path of `dir` below the destination: '' or ending in '/'
 * @param {Map<string, FileHashes>} files
 * @returns {string | undefined} why the tree is unsafe
 */
function walk(dir, prefix, files) {
  for (const name of fs.readdirSync(dir).sort(compareStrings)) {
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
 * Read and strictly validate `.dude/cache/shadcn-meta.json`.
 * Returns `null` if absent, unreadable, or invalid.
 * @param {string} metaPath
 * @returns {CacheMeta | null}
 */
function readMeta(metaPath) {
  try {
    const stats = fs.lstatSync(metaPath);
    if (!stats.isFile() || stats.size > MAX_COMMIT_JSON_BYTES) return null;
    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    return validateMeta(raw);
  } catch {
    return null;
  }
}

/**
 * @param {unknown} raw
 * @returns {CacheMeta | null}
 */
function validateMeta(raw) {
  if (!isPlainObject(raw)) return null;
  const { version, source, etag, lastCheckedAt, updatedAt, totalBytes, files } = raw;
  if (version !== 1 || !isPlainObject(source)) return null;

  const { repository, branch, path: sourcePath, commit, url } = source;
  if (repository !== UPSTREAM.repository || branch !== UPSTREAM.branch || sourcePath !== UPSTREAM.path) {
    return null;
  }
  if (!isSha(commit) || url !== buildSourceUrl(commit)) return null;
  if (etag !== null && (typeof etag !== 'string' || etag.length === 0)) return null;
  if (typeof lastCheckedAt !== 'string' || !Number.isFinite(Date.parse(lastCheckedAt))) return null;
  if (typeof updatedAt !== 'string' || !Number.isFinite(Date.parse(updatedAt))) return null;
  if (
    typeof totalBytes !== 'number' ||
    !Number.isSafeInteger(totalBytes) ||
    totalBytes < 0 ||
    totalBytes > MAX_TOTAL_BYTES
  ) {
    return null;
  }
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) return null;

  /** @type {FileEntry[]} */
  const entries = [];
  for (let i = 0; i < files.length; i += 1) {
    const item = files[i];
    if (!isPlainObject(item)) return null;
    const { path: itemPath, sha: itemSha, size: itemSize } = item;
    if (typeof itemPath !== 'string' || !isSha(itemSha)) return null;
    if (typeof itemSize !== 'number' || !Number.isSafeInteger(itemSize) || itemSize < 0) return null;
    if (i > 0 && compareStrings(entries[i - 1].path, itemPath) >= 0) return null;
    try {
      validateRelativePath(itemPath);
    } catch {
      return null;
    }
    entries.push({ path: itemPath, sha: itemSha, size: itemSize });
  }

  let validated;
  try {
    validated = validateFileSet(entries);
  } catch {
    return null;
  }
  if (validated.totalBytes !== totalBytes) return null;

  return {
    version: 1,
    source: {
      repository: UPSTREAM.repository,
      branch: UPSTREAM.branch,
      path: UPSTREAM.path,
      commit,
      url: buildSourceUrl(commit),
    },
    etag,
    lastCheckedAt,
    updatedAt,
    totalBytes: validated.totalBytes,
    files: validated.files,
  };
}

/**
 * Ensure `.dude/` and `.dude/cache/` are safe directories and
 * `.dude/cache/.gitignore` exists containing `*`. Never touches root `.gitignore`.
 * @param {Paths} paths
 */
function ensureCacheGitignore(paths) {
  ensureSafeDir(paths.dudeDir, '.dude');
  ensureSafeDir(paths.cacheDir, CACHE_DIR);
  const existing = lstatOptional(paths.gitignorePath);
  if (existing) {
    if (existing.isSymbolicLink()) throw new SetupError(`${GITIGNORE_PATH} is a symbolic link`, 'none');
    if (!existing.isFile()) throw new SetupError(`${GITIGNORE_PATH} is not a regular file`, 'none');
    return;
  }
  try {
    fs.writeFileSync(paths.gitignorePath, GITIGNORE_CONTENT, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'EEXIST') {
      const created = fs.lstatSync(paths.gitignorePath);
      if (created.isSymbolicLink()) throw new SetupError(`${GITIGNORE_PATH} is a symbolic link`, 'none');
      if (!created.isFile()) throw new SetupError(`${GITIGNORE_PATH} is not a regular file`, 'none');
      return;
    }
    throw new SetupError(`could not write ${GITIGNORE_PATH}: ${describe(error)}`, 'none');
  }
}

/**
 * @param {string} dirPath
 * @param {string} label
 */
function ensureSafeDir(dirPath, label) {
  const existing = lstatOptional(dirPath);
  if (existing) {
    if (existing.isSymbolicLink()) throw new SetupError(`${label} is a symbolic link`, 'none');
    if (!existing.isDirectory()) throw new SetupError(`${label} is not a directory`, 'none');
    return;
  }
  try {
    fs.mkdirSync(dirPath);
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'EEXIST') {
      const created = fs.lstatSync(dirPath);
      if (created.isSymbolicLink()) throw new SetupError(`${label} is a symbolic link`, 'none');
      if (!created.isDirectory()) throw new SetupError(`${label} is not a directory`, 'none');
      return;
    }
    throw new SetupError(`could not create ${label}: ${describe(error)}`, 'none');
  }
}

/**
 * Atomically replace `.dude/cache/shadcn-meta.json`.
 * @param {Paths} paths
 * @param {CacheMeta} meta
 */
function writeMetaAtomic(paths, meta) {
  const existing = lstatOptional(paths.metaPath);
  if (existing) {
    if (existing.isSymbolicLink()) throw new SetupError(`${META_PATH} is a symbolic link`, 'none');
    if (!existing.isFile()) throw new SetupError(`${META_PATH} is not a regular file`, 'none');
  }
  const tempMeta = path.join(paths.cacheDir, `${uniqueName(META_TEMP_PREFIX)}.json`);
  try {
    fs.writeFileSync(tempMeta, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    fs.renameSync(tempMeta, paths.metaPath);
  } catch (error) {
    throw discardArtifacts([tempMeta], error, 'none');
  }
}

/**
 * Stage verified downloads and metadata beside `.dude/cache/shadcn`, swap them
 * atomically into place, and restore on swap failure.
 * @param {Paths} paths
 * @param {{ path: string, bytes: Buffer }[]} downloads
 * @param {CacheMeta} newMeta
 * @param {string} digest
 * @param {CacheMeta | null} priorMeta
 * @returns {EnsureResult}
 */
function stageAndSwap(paths, downloads, newMeta, digest, priorMeta) {
  ensureCacheGitignore(paths);
  const { staging, tempMeta } = writeStaging(paths.cacheDir, downloads, newMeta);

  const safety = inspectSafety(paths, false);
  if (safety.unsafe) {
    throw discardArtifacts([staging, tempMeta], `${DESTINATION} is unsafe: ${safety.unsafe}`, 'none');
  }

  if (!safety.destinationExists) {
    try {
      fs.renameSync(staging, paths.destination);
    } catch (error) {
      throw discardArtifacts([staging, tempMeta], error, 'none');
    }
    try {
      fs.renameSync(tempMeta, paths.metaPath);
    } catch (error) {
      let message = describe(error);
      try {
        removeTree(paths.destination);
      } catch (cleanupError) {
        message += `; could not remove ${DESTINATION}: ${describe(cleanupError)}`;
      }
      throw discardArtifacts([tempMeta], message, 'none');
    }
    return { ...buildStatus('ready', digest, newMeta), refresh: 'installed' };
  }

  const backup = path.join(paths.cacheDir, uniqueName(BACKUP_PREFIX));
  try {
    fs.renameSync(paths.destination, backup);
  } catch (error) {
    throw discardArtifacts([staging, tempMeta], error, 'none');
  }

  try {
    fs.renameSync(staging, paths.destination);
  } catch (error) {
    throw restoreBackup(backup, paths.destination, [staging, tempMeta], error);
  }

  try {
    fs.renameSync(tempMeta, paths.metaPath);
  } catch (error) {
    try {
      fs.renameSync(paths.destination, staging);
    } catch {
      try {
        removeTree(paths.destination);
      } catch {
        // Handled by restore attempt below.
      }
    }
    throw restoreBackup(backup, paths.destination, [staging, tempMeta], error);
  }

  const warning = deleteOrWarn(backup);
  const previousCommit =
    priorMeta && priorMeta.source.commit !== newMeta.source.commit ? priorMeta.source.commit : undefined;
  return {
    ...buildStatus('ready', digest, newMeta, warning ? { warning } : {}),
    refresh: 'updated',
    ...(previousCommit ? { previousCommit } : {}),
  };
}

/**
 * Write verified files into a staging directory and metadata into a temp sibling file.
 * @param {string} cacheDir
 * @param {{ path: string, bytes: Buffer }[]} downloads
 * @param {CacheMeta} meta
 * @returns {{ staging: string, tempMeta: string }}
 */
function writeStaging(cacheDir, downloads, meta) {
  // Not mkdtemp: its owner-only mode would carry over to the installed directory.
  const staging = path.join(cacheDir, uniqueName(STAGING_PREFIX));
  const tempMeta = path.join(cacheDir, `${uniqueName(META_TEMP_PREFIX)}.json`);
  fs.mkdirSync(staging);
  try {
    for (const { path: file, bytes } of downloads) {
      const target = path.join(staging, ...file.split('/'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
    }
    fs.writeFileSync(tempMeta, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  } catch (error) {
    throw discardArtifacts([staging, tempMeta], error, 'none');
  }
  return { staging, tempMeta };
}

/**
 * @param {Status} current
 * @param {string | undefined} expect
 */
function requireExpected(current, expect) {
  if (!expect) throw new SetupError('an expected digest from status is required', 'none');
  if (current.state === 'missing') throw new SetupError(`${DESTINATION} does not exist`, 'none');
  if (current.state === 'unsafe') throw new SetupError(`${DESTINATION} is unsafe: ${current.reason}`, 'none');
  if (current.digest !== expect) {
    throw new SetupError(`${DESTINATION} digest is ${current.digest}, not the expected ${expect}`, 'none');
  }
}

/**
 * Restore a moved backup into `destination` after a swap failure, returning a
 * `SetupError` with `restored` or `moved` mutation status.
 * @param {string} backup
 * @param {string} destination
 * @param {string[]} artifacts
 * @param {unknown} error
 * @returns {SetupError}
 */
function restoreBackup(backup, destination, artifacts, error) {
  try {
    fs.renameSync(backup, destination);
  } catch (restoreError) {
    const message = `${describe(error)}; restoring the previous copy also failed (${describe(restoreError)}); it is at ${display(backup)}`;
    return discardArtifacts(artifacts, message, 'moved');
  }
  return discardArtifacts(artifacts, error, 'restored');
}

/**
 * Remove staging/temp artifacts after a failure without hiding that failure.
 * @param {string[]} targets
 * @param {unknown} error
 * @param {Mutation} mutation
 * @returns {SetupError}
 */
function discardArtifacts(targets, error, mutation) {
  let message = describe(error);
  for (const target of targets) {
    try {
      removeTree(target);
    } catch (cleanupError) {
      message += `; could not remove ${display(target)}: ${describe(cleanupError)}`;
    }
  }
  return new SetupError(message, mutation);
}

/**
 * Delete a backup moved aside. The change already stands, so cleanup failure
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

/** @param {string} target */
function removeTree(target) {
  fs.rmSync(target, { recursive: true, force: true, maxRetries: 3 });
}

/* ------------------------------------------- upstream fetch and validation */

/**
 * Check the latest commit on `shadcn-ui/ui` `main` using conditional ETag when available.
 * @param {typeof fetch} fetchImpl
 * @param {string | null} etag
 * @param {number} timeoutMs
 * @returns {Promise<{ kind: 'not-modified', etag: string | null } | { kind: 'commit', sha: string, treeSha: string | null, etag: string | null }>}
 */
async function fetchCommit(fetchImpl, etag, timeoutMs) {
  const url = `${API_BASE}/repos/${UPSTREAM.repository}/commits/${UPSTREAM.branch}`;
  /** @type {Record<string, string>} */
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': USER_AGENT,
  };
  if (etag) headers['If-None-Match'] = etag;

  let response;
  try {
    response = await fetchImpl(url, {
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new Error(`could not check upstream commit: ${describe(error)}`);
  }

  const responseEtag = normalizeEtag(response.headers.get('etag'));
  if (response.status === 304) {
    await response.body?.cancel();
    return { kind: 'not-modified', etag: responseEtag };
  }
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new Error(`could not check upstream commit: ${formatHttpError(response.status, response)}`);
  }

  const data = await readBoundedJson(response, MAX_COMMIT_JSON_BYTES, 'upstream commit');
  if (!isPlainObject(data)) {
    throw new Error('upstream commit response did not include a valid 40-character commit SHA');
  }
  const sha = data.sha;
  if (!isSha(sha)) {
    throw new Error('upstream commit response did not include a valid 40-character commit SHA');
  }
  let treeSha = null;
  if (isPlainObject(data.commit) && isPlainObject(data.commit.tree)) {
    const candidate = data.commit.tree.sha;
    if (isSha(candidate)) treeSha = candidate;
  }
  return { kind: 'commit', sha, treeSha, etag: responseEtag };
}

/**
 * Resolve and validate the `skills/shadcn/` blob list for an exact commit SHA.
 * Falls back to walking `commit.tree.sha` -> `skills` -> `shadcn` if GitHub
 * truncates the root recursive tree response.
 * @param {typeof fetch} fetchImpl
 * @param {string} commit
 * @param {string | null} treeSha
 * @param {number} timeoutMs
 * @returns {Promise<{ files: FileEntry[], totalBytes: number }>}
 */
async function resolveTree(fetchImpl, commit, treeSha, timeoutMs) {
  const rootTree = await fetchTreeJson(fetchImpl, commit, true, timeoutMs);
  if (rootTree.truncated !== true) {
    return validateTreeEntries(rootTree.tree, `${UPSTREAM.path}/`);
  }

  let currentTreeSha = treeSha ?? (isSha(rootTree.sha) ? rootTree.sha : commit);
  for (const segment of UPSTREAM.path.split('/')) {
    const dirTree = await fetchTreeJson(fetchImpl, currentTreeSha, false, timeoutMs);
    const match = dirTree.tree.find((entry) => isPlainObject(entry) && entry.path === segment);
    if (!match || !isPlainObject(match)) {
      throw new Error(`upstream path ${UPSTREAM.path} not found (missing ${segment})`);
    }
    if (match.mode === '120000' || match.mode === '160000' || match.type !== 'tree') {
      throw new Error(`upstream path segment ${segment} is not a directory tree`);
    }
    const nextSha = match.sha;
    if (!isSha(nextSha)) {
      throw new Error(`upstream tree segment ${segment} has an invalid SHA`);
    }
    currentTreeSha = nextSha;
  }

  const subTree = await fetchTreeJson(fetchImpl, currentTreeSha, true, timeoutMs);
  if (subTree.truncated === true) {
    throw new Error(`upstream ${UPSTREAM.path} tree response was truncated`);
  }
  return validateTreeEntries(subTree.tree, '');
}

/**
 * @param {typeof fetch} fetchImpl
 * @param {string} treeRef
 * @param {boolean} recursive
 * @param {number} timeoutMs
 * @returns {Promise<{ sha?: unknown, truncated?: unknown, tree: unknown[] }>}
 */
async function fetchTreeJson(fetchImpl, treeRef, recursive, timeoutMs) {
  const query = recursive ? '?recursive=1' : '';
  const url = `${API_BASE}/repos/${UPSTREAM.repository}/git/trees/${encodeURIComponent(treeRef)}${query}`;
  let response;
  try {
    response = await fetchImpl(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': USER_AGENT,
      },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new Error(`could not fetch upstream tree: ${describe(error)}`);
  }
  if (response.status !== 200) {
    await response.body?.cancel();
    throw new Error(`could not fetch upstream tree: ${formatHttpError(response.status, response)}`);
  }
  const data = await readBoundedJson(response, MAX_TREE_JSON_BYTES, 'upstream tree');
  if (!isPlainObject(data) || !Array.isArray(data.tree)) {
    throw new Error('upstream tree response did not include a tree array');
  }
  return /** @type {{ sha?: unknown, truncated?: unknown, tree: unknown[] }} */ (data);
}

/**
 * Filter and validate tree entries for `skills/shadcn/`.
 * @param {unknown[]} entries
 * @param {string} scopedPrefix `'skills/shadcn/'` for root trees or `''` for subtree responses
 * @returns {{ files: FileEntry[], totalBytes: number }}
 */
function validateTreeEntries(entries, scopedPrefix) {
  /** @type {Set<string>} */
  const ancestorPaths = new Set();
  if (scopedPrefix) {
    const parts = UPSTREAM.path.split('/');
    for (let i = 1; i <= parts.length; i += 1) {
      ancestorPaths.add(parts.slice(0, i).join('/'));
    }
  }

  /** @type {FileEntry[]} */
  const files = [];
  for (const entry of entries) {
    if (!isPlainObject(entry)) {
      throw new Error('upstream tree contains a malformed entry');
    }
    const entryPath = entry.path;
    if (typeof entryPath !== 'string') {
      throw new Error('upstream tree contains a malformed entry');
    }
    if (scopedPrefix) {
      if (ancestorPaths.has(entryPath)) {
        if (entry.mode === '120000' || entry.mode === '160000' || entry.type !== 'tree') {
          throw new Error(`upstream path ${entryPath} is not a directory tree`);
        }
        continue;
      }
      if (!entryPath.startsWith(scopedPrefix)) continue;
    }

    const relPath = scopedPrefix ? entryPath.slice(scopedPrefix.length) : entryPath;
    if (entry.mode === '120000') {
      throw new Error(`upstream entry ${relPath || entryPath} is a symbolic link`);
    }
    if (entry.mode === '160000') {
      throw new Error(`upstream entry ${relPath || entryPath} is a submodule`);
    }
    if (entry.type === 'tree') {
      validateRelativePath(relPath);
      continue;
    }
    if (entry.type !== 'blob') {
      throw new Error(`upstream entry ${relPath || entryPath} is not a blob (type: ${String(entry.type)})`);
    }
    validateRelativePath(relPath);
    const entrySha = entry.sha;
    if (!isSha(entrySha)) {
      throw new Error(`upstream entry ${relPath} has an invalid blob SHA`);
    }
    const entrySize = entry.size;
    if (typeof entrySize !== 'number' || !Number.isSafeInteger(entrySize) || entrySize < 0) {
      throw new Error(`upstream entry ${relPath} has an invalid size`);
    }
    files.push({ path: relPath, sha: entrySha, size: entrySize });
  }

  return validateFileSet(files);
}

/**
 * Validate a relative POSIX path inside `skills/shadcn/`.
 * @param {string} relPath
 */
function validateRelativePath(relPath) {
  if (relPath.length === 0) throw new Error('upstream entry has an empty path');
  if (relPath.startsWith('/') || relPath.endsWith('/')) {
    throw new Error(`upstream path ${relPath} must not start or end with /`);
  }
  if (relPath.includes('//')) throw new Error(`upstream path ${relPath} must not contain //`);
  if (relPath.includes('\\')) throw new Error(`upstream path ${relPath} must not contain backslashes`);
  if (relPath.includes(':')) throw new Error(`upstream path ${relPath} must not contain ':'`);
  if (/[\x00-\x1f\x7f]/.test(relPath)) {
    throw new Error(`upstream path ${JSON.stringify(relPath)} contains ASCII control characters`);
  }
  for (const segment of relPath.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new Error(`upstream path ${relPath} contains an invalid segment`);
    }
  }
}

/**
 * Validate count, duplicates, file/directory clashes, `SKILL.md` presence, and total size.
 * @param {FileEntry[]} files
 * @returns {{ files: FileEntry[], totalBytes: number }}
 */
function validateFileSet(files) {
  if (files.length === 0) throw new Error(`upstream ${UPSTREAM.path} contains no files`);
  if (files.length > MAX_FILES) {
    throw new Error(`upstream ${UPSTREAM.path} has ${files.length} files, exceeding the ${MAX_FILES}-file limit`);
  }

  /** @type {Set<string>} */
  const seenLower = new Set();
  /** @type {Map<string, string>} */
  const dirPrefixes = new Map();
  let totalBytes = 0;
  let hasSkillMd = false;

  for (const file of files) {
    const lower = file.path.toLowerCase();
    if (seenLower.has(lower)) {
      throw new SetupError(`upstream ${UPSTREAM.path} has colliding paths for ${file.path}`);
    }
    seenLower.add(lower);

    const parts = file.path.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      const exactPrefix = parts.slice(0, i).join('/');
      const lowerPrefix = exactPrefix.toLowerCase();
      if (dirPrefixes.has(lowerPrefix) && dirPrefixes.get(lowerPrefix) !== exactPrefix) {
        throw new SetupError(`upstream ${UPSTREAM.path} has colliding paths for ${exactPrefix}`);
      }
      if (seenLower.has(lowerPrefix)) {
        throw new SetupError(`upstream ${UPSTREAM.path} has a file/directory path clash at ${lowerPrefix}`);
      }
      dirPrefixes.set(lowerPrefix, exactPrefix);
    }

    if (file.path === 'SKILL.md') hasSkillMd = true;
    totalBytes += file.size;
  }

  for (const lower of seenLower) {
    if (dirPrefixes.has(lower)) {
      throw new SetupError(`upstream ${UPSTREAM.path} has a file/directory path clash at ${lower}`);
    }
  }

  if (!hasSkillMd) {
    throw new Error(`upstream ${UPSTREAM.path} is missing required SKILL.md`);
  }
  if (totalBytes > MAX_TOTAL_BYTES) {
    throw new Error(
      `upstream ${UPSTREAM.path} total size is ${totalBytes} bytes, exceeding the ${MAX_TOTAL_BYTES}-byte limit`,
    );
  }

  const sorted = [...files].sort((a, b) => compareStrings(a.path, b.path));
  return { files: sorted, totalBytes };
}

/**
 * Download every validated file from `raw.githubusercontent.com` at the exact
 * commit SHA with redirects disallowed, bounded reads, exact byte-size check,
 * and exact git blob SHA-1 check.
 * @param {string} commit
 * @param {FileEntry[]} files
 * @param {typeof fetch} fetchImpl
 * @param {number} timeoutMs
 * @returns {Promise<{ path: string, bytes: Buffer }[]>}
 */
async function downloadBlobs(commit, files, fetchImpl, timeoutMs) {
  /** @type {{ path: string, bytes: Buffer }[]} */
  const downloads = [];
  for (const file of files) {
    const encoded = file.path.split('/').map(encodeURIComponent).join('/');
    const url = `${RAW_BASE}/${UPSTREAM.repository}/${commit}/${UPSTREAM.path}/${encoded}`;
    let bytes;
    try {
      const response = await fetchImpl(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status !== 200) {
        await response.body?.cancel();
        throw new Error(formatHttpError(response.status, response));
      }
      bytes = await readAtMost(response, file.size);
    } catch (error) {
      throw new Error(`could not download ${file.path}: ${describe(error)}`);
    }
    if (bytes.length !== file.size) {
      const received = bytes.length > file.size ? `more than ${file.size}` : String(bytes.length);
      throw new Error(`${file.path}: expected ${file.size} bytes, received ${received}`);
    }
    if (gitBlobSha(bytes) !== file.sha) {
      throw new Error(`${file.path}: content does not match expected git blob ${file.sha}`);
    }
    downloads.push({ path: file.path, bytes });
  }
  return downloads;
}

/**
 * Read and parse a size-bounded JSON response.
 * @param {Response} response
 * @param {number} limit
 * @param {string} label
 * @returns {Promise<unknown>}
 */
async function readBoundedJson(response, limit, label) {
  let bytes;
  try {
    bytes = await readAtMost(response, limit);
  } catch (error) {
    throw new Error(`could not read ${label} response: ${describe(error)}`);
  }
  if (bytes.length > limit) {
    throw new Error(`${label} response exceeded ${limit} bytes`);
  }
  try {
    return JSON.parse(bytes.toString('utf8'));
  } catch (error) {
    throw new Error(`${label} response is not valid JSON: ${describe(error)}`);
  }
}

/**
 * Read a response body, stopping once it exceeds `limit` bytes.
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
 * @param {number} httpStatus
 * @param {Response} response
 * @returns {string}
 */
function formatHttpError(httpStatus, response) {
  if (httpStatus === 429) return 'HTTP 429 (rate limited)';
  if (httpStatus === 403 && response.headers.get('x-ratelimit-remaining') === '0') {
    return 'HTTP 403 (rate limited)';
  }
  return `HTTP ${httpStatus}`;
}

/** @param {string | null} value @returns {string | null} */
function normalizeEtag(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/* --------------------------------------------- hashing and report helpers */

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
 * `sha256:` over sorted `<posix path>\0<sha256 hex>\n` lines of every regular file.
 * @param {[string, string][]} entries
 * @returns {string}
 */
function digestOf(entries) {
  const lines = entries.map(([file, hash]) => `${file}\0${hash}\n`).sort(compareStrings);
  return `sha256:${sha256Hex(Buffer.from(lines.join(''), 'utf8'))}`;
}

/** @param {string} commit @returns {string} */
function buildSourceUrl(commit) {
  return `https://github.com/${UPSTREAM.repository}/tree/${commit}/${UPSTREAM.path}`;
}

/**
 * @param {State} state
 * @param {string | null} digest
 * @param {CacheMeta | null} meta
 * @param {Pick<Status, 'reason' | 'missing' | 'changed' | 'extra' | 'warning'>} [details]
 * @returns {Status}
 */
function buildStatus(state, digest, meta, details = {}) {
  return {
    state,
    ...details,
    digest,
    source: meta
      ? { ...meta.source }
      : {
          repository: UPSTREAM.repository,
          branch: UPSTREAM.branch,
          path: UPSTREAM.path,
          commit: null,
          url: null,
        },
    destination: DESTINATION,
    lastCheckedAt: meta ? meta.lastCheckedAt : null,
    updatedAt: meta ? meta.updatedAt : null,
    totalBytes: meta ? meta.totalBytes : 0,
    files: meta ? meta.files.map((file) => ({ path: file.path, size: file.size })) : [],
  };
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** @param {unknown} value @returns {value is string} */
function isSha(value) {
  return typeof value === 'string' && SHA_HEX_RE.test(value);
}

/** @param {string} a @param {string} b @returns {number} */
function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** @param {string} prefix @returns {string} */
function uniqueName(prefix) {
  return `${prefix}${crypto.randomBytes(4).toString('hex')}`;
}

/** @param {string} sibling @returns {string} */
function display(sibling) {
  return `${CACHE_DIR}/${path.basename(sibling)}`;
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
       node setup.mjs ensure [--force] [--root <dir>] [--json]
       node setup.mjs remove --expect <digest> [--root <dir>] [--json]`;

/** @type {Record<Mutation, string>} */
const MUTATION_NOTES = {
  none: 'nothing changed',
  restored: 'previous copy restored',
  moved: 'previous copy not restored',
};

/**
 * @typedef {object} CliOptions
 * @property {'status' | 'ensure' | 'remove'} command
 * @property {string} root
 * @property {boolean} json
 * @property {boolean} force
 * @property {string} [expect]
 */

/**
 * @param {string[]} argv
 * @returns {CliOptions | { usage: string }}
 */
function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (command !== 'status' && command !== 'ensure' && command !== 'remove') {
    return { usage: command ? `unknown command: ${command}` : 'missing command' };
  }
  /** @type {CliOptions} */
  const options = { command, root: process.cwd(), json: false, force: false };
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === '--json') {
      options.json = true;
    } else if (arg === '--force' && command === 'ensure') {
      options.force = true;
    } else if (arg === '--root' || (arg === '--expect' && command === 'remove')) {
      const value = rest[i + 1];
      if (value === undefined || value.startsWith('--')) return { usage: `${arg} needs a value` };
      if (arg === '--root') options.root = value;
      else options.expect = value;
      i += 1;
    } else {
      return { usage: `unexpected argument for ${command}: ${arg}` };
    }
  }
  if (command === 'remove' && options.expect === undefined) return { usage: 'remove needs --expect <digest>' };
  return options;
}

/** @param {Status | EnsureResult} result @returns {string} */
function formatStatus(result) {
  const lines = [`state: ${result.state}`];
  if ('refresh' in result) lines.push(`refresh: ${result.refresh}`);
  if ('previousCommit' in result && result.previousCommit) lines.push(`previousCommit: ${result.previousCommit}`);
  if ('fallbackReason' in result && result.fallbackReason) lines.push(`fallbackReason: ${result.fallbackReason}`);
  if (result.reason) lines.push(`reason: ${result.reason}`);
  lines.push(
    `source: ${result.source.repository} ${result.source.path} (${result.source.branch}) @ ${result.source.commit ?? 'none'}`,
    `url: ${result.source.url ?? 'none'}`,
    `destination: ${result.destination}`,
    `lastCheckedAt: ${result.lastCheckedAt ?? 'none'}`,
    `updatedAt: ${result.updatedAt ?? 'none'}`,
    `cached: ${result.files.length} files, ${result.totalBytes} bytes`,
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
  const { command, root, json, force, expect } = parsed;
  try {
    const result =
      command === 'status'
        ? status(root)
        : command === 'ensure'
          ? await ensure(root, { force, fetchImpl: globalThis.fetch })
          : remove(root, { expect });
    if (json) {
      printJson({ ok: true, ...result });
    } else {
      if (command === 'remove') {
        process.stdout.write(`[OK] removed ${DESTINATION}\n`);
      } else if (command === 'ensure' && 'refresh' in result) {
        if (result.refresh === 'stale-fallback') {
          process.stdout.write(`[WARN] stale-fallback ${DESTINATION}: ${result.fallbackReason}\n`);
        } else {
          process.stdout.write(`[OK] ${result.refresh} ${DESTINATION}\n`);
        }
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
