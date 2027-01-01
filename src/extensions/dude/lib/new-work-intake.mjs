// @ts-check
/**
 * Server-side rich New Work intake services for Canvas (Feature 099).
 *
 * Pure Node (`node:*` only, zero subprocesses, zero disk caches, zero
 * background pollers). Provides:
 * - Bounded `.git/config` + worktree `commondir` `origin` remote detection
 * - Direct bounded `https://api.github.com/` open-issue & comment reads
 * - Single-issue reference parsing and multi-issue rejection
 * - Safe bounded workspace repository file listing (`resolveMutationPath` +
 *   `lstat`, zero symlink following, single-link regular files only)
 * - Session-scoped OS temp upload staging store with re-verification,
 *   `version: 1` `--attachments` manifest writing, and `--request` files
 *
 * Relative imports resolve identically from `src/extensions/dude/lib/` and
 * `.github/extensions/dude/lib/`.
 */

import { isUtf8 } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  GITHUB_API_HEADERS,
  GitHubAccess,
  createReadBudget,
  fetchGitHubJson,
} from '../../../skills/dude-engine/lib/github-content.mjs';
import { resolveMutationPath } from '../../../skills/dude-engine/lib/workspace-paths.mjs';
import {
  ALLOWED_IMAGE_SIGNATURES,
  ALLOWED_TEXT_EXTENSIONS,
  ALLOWED_TEXT_MIMES,
  ATTACHMENT_LIMITS,
  AttachmentValidationError,
  sanitizeAttachmentFilename,
  validateAttachmentBytes,
} from '../../../skills/dude-feature-definition/attachments.mjs';

const GIT_CONFIG_MAX_BYTES = 64 * 1024;
const READ_CHUNK_BYTES = 64 * 1024;
const FILENAME_HEADER_MAX_BYTES = 512;
const ISSUE_REF_MAX_BYTES = 512;
const REPO_PATH_MAX_BYTES = 512;

export const NEW_WORK_ISSUE_LIMITS = Object.freeze({
  maxRequests: 1,
  maxResponseBytes: 256 * 1024,
  maxTotalBytes: 256 * 1024,
  requestTimeoutMs: 15_000,
});

export const NEW_WORK_FILE_LIMITS = Object.freeze({
  maxDepth: 8,
  maxVisited: 4_000,
  maxResults: 50,
  maxQueryBytes: 256,
});

export const NEW_WORK_STAGING_DEFAULTS = Object.freeze({
  maxStagedFiles: 20,
  maxStagedBytes: 32 * 1024 * 1024,
});

const SKIPPED_DIR_NAMES = Object.freeze(new Set(['.git', 'node_modules', 'dist']));
const SKIPPED_REL_PATHS = Object.freeze(new Set(['.dude/state']));

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const POSITIVE_ISSUE_NUMBER_RE = /^[1-9][0-9]{0,9}$/;
const GITHUB_OWNER_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const GITHUB_REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
const HOSTNAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const BASE_MIME_RE = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/;
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const HEX_COLOR_RE = /^[0-9a-fA-F]{6}$/;
const CANONICAL_IMAGE_EXT_BY_MIME = Object.freeze({
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
});

/**
 * Typed intake error carrying a closed error code, HTTP status, and optional
 * plain-language message.
 */
export class NewWorkIntakeError extends Error {
  /**
   * @param {string} code
   * @param {number} status
   * @param {string} [message]
   */
  constructor(code, status, message = code) {
    super(message);
    this.name = 'NewWorkIntakeError';
    this.code = code;
    this.status = status;
  }
}

/** @typedef {{ owner: string, repo: string, fullName: string }} GitHubRepoInfo */
/**
 * @typedef {{ state: 'github', owner: string, repo: string, fullName: string }
 *   | { state: 'unsupported_host', host: string, reason: 'non_github_host' }
 *   | { state: 'unavailable', reason: 'no_github_remote' }} RepoDetectionResult
 */
/**
 * @typedef {{
 *   raw: string,
 *   number: number,
 *   owner: string | null,
 *   repo: string | null,
 *   url: string | null,
 * }} ParsedIssueReference
 */
/**
 * @typedef {{
 *   attachmentId: string,
 *   name: string,
 *   kind: 'text' | 'image',
 *   mime: string,
 *   bytes: number,
 *   sha256: string,
 * }} PublicStagedUpload
 */
/**
 * @typedef {{
 *   name: string,
 *   kind: 'text' | 'image',
 *   mime: string,
 *   bytes: number,
 *   sha256: string,
 *   tempPath?: string,
 * }} SubmissionUploadItem
 */

/** @param {string} left @param {string} right */
function compareLex(left, right) {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** @param {unknown} rawMime @returns {string} */
function normalizeBaseMime(rawMime) {
  if (typeof rawMime !== 'string' || CONTROL_CHARS_RE.test(rawMime)) return '';
  const semi = rawMime.indexOf(';');
  const base = (semi === -1 ? rawMime : rawMime.slice(0, semi)).trim().toLowerCase();
  return BASE_MIME_RE.test(base) ? base : '';
}

/** @param {AttachmentValidationError} error @returns {NewWorkIntakeError} */
function mapAttachmentError(error) {
  switch (error.code) {
    case 'unsupported_type':
      return new NewWorkIntakeError('unsupported_type', 415, error.message);
    case 'file_too_large':
      return new NewWorkIntakeError('file_too_large', 413, error.message);
    case 'attachment_limit_exceeded':
      return new NewWorkIntakeError('attachment_limit_exceeded', 413, error.message);
    case 'signature_mismatch':
      return new NewWorkIntakeError('signature_mismatch', 422, error.message);
    case 'invalid_utf8':
      return new NewWorkIntakeError('invalid_utf8', 422, error.message);
    default:
      return new NewWorkIntakeError('invalid_input', 400, error.message);
  }
}

/**
 * Decode an `X-Dude-Filename` request header (`<= 512` raw bytes, URL-decoded
 * if percent-encoded).
 * @param {unknown} rawHeader
 * @returns {string}
 */
export function decodeAttachmentFilenameHeader(rawHeader) {
  if (typeof rawHeader !== 'string' || rawHeader.length === 0) {
    throw new NewWorkIntakeError('invalid_input', 400, 'Missing X-Dude-Filename header.');
  }
  if (Buffer.byteLength(rawHeader, 'utf8') > FILENAME_HEADER_MAX_BYTES) {
    throw new NewWorkIntakeError('invalid_input', 400, 'X-Dude-Filename header exceeds 512 bytes.');
  }
  let decoded = rawHeader;
  if (/%[0-9A-Fa-f]{2}/.test(rawHeader)) {
    try {
      decoded = decodeURIComponent(rawHeader);
    } catch {
      throw new NewWorkIntakeError('invalid_input', 400, 'X-Dude-Filename header has invalid percent-encoding.');
    }
  }
  if (!decoded.trim()) {
    throw new NewWorkIntakeError('invalid_input', 400, 'Attachment filename is empty.');
  }
  return decoded;
}

/**
 * Pre-validate `X-Dude-Filename` and `Content-Type` before streaming upload
 * bytes so unsupported types fail immediately and streaming enforces the exact
 * kind limit (`256 KiB` text / `4 MiB` image).
 * @param {unknown} rawFilename
 * @param {unknown} rawContentType
 * @returns {{ sanitizedName: string, kind: 'text' | 'image', mime: string, ext: string, maxBytes: number }}
 */
export function precheckAttachmentUpload(rawFilename, rawContentType) {
  const decoded = decodeAttachmentFilenameHeader(rawFilename);
  /** @type {string} */
  let sanitizedName;
  try {
    sanitizedName = sanitizeAttachmentFilename(decoded);
  } catch (error) {
    if (error instanceof AttachmentValidationError) throw mapAttachmentError(error);
    throw new NewWorkIntakeError('invalid_input', 400, 'Invalid attachment filename.');
  }

  const lastDot = sanitizedName.lastIndexOf('.');
  const ext = sanitizedName.slice(lastDot).toLowerCase();
  const baseMime = normalizeBaseMime(rawContentType);

  if (ALLOWED_TEXT_EXTENSIONS.has(ext)) {
    if (!ALLOWED_TEXT_MIMES.has(baseMime)) {
      throw new NewWorkIntakeError(
        'unsupported_type',
        415,
        `Unsupported Content-Type '${baseMime || String(rawContentType ?? '')}' for text attachment '${ext}'.`,
      );
    }
    return {
      sanitizedName,
      kind: 'text',
      mime: baseMime,
      ext,
      maxBytes: ATTACHMENT_LIMITS.maxTextBytes,
    };
  }

  if (Object.hasOwn(ALLOWED_IMAGE_SIGNATURES, ext)) {
    const rule = ALLOWED_IMAGE_SIGNATURES[ext];
    if (baseMime !== rule.mime) {
      throw new NewWorkIntakeError(
        'unsupported_type',
        415,
        `Unsupported Content-Type '${baseMime || String(rawContentType ?? '')}' for image attachment '${ext}'.`,
      );
    }
    return {
      sanitizedName,
      kind: 'image',
      mime: baseMime,
      ext,
      maxBytes: ATTACHMENT_LIMITS.maxImageBytes,
    };
  }

  throw new NewWorkIntakeError('unsupported_type', 415, `Unsupported attachment extension '${ext}'.`);
}

/**
 * Pre-validate `Content-Type` for in-place staged image replacement before
 * streaming request bytes. Strictly allows `image/png`, `image/jpeg`, and
 * `image/webp` (ignoring parameters, rejecting control characters).
 * @param {unknown} rawContentType
 * @returns {{ mime: string, ext: string, maxBytes: number }}
 */
export function precheckImageReplaceContentType(rawContentType) {
  const baseMime = normalizeBaseMime(rawContentType);
  if (!Object.hasOwn(CANONICAL_IMAGE_EXT_BY_MIME, baseMime)) {
    const detail = baseMime ? ` '${baseMime}'` : '';
    throw new NewWorkIntakeError(
      'unsupported_type',
      415,
      `Unsupported Content-Type${detail} for image replacement. Allowed types: image/png, image/jpeg, image/webp.`,
    );
  }
  return {
    mime: baseMime,
    ext: /** @type {Record<string, string>} */ (CANONICAL_IMAGE_EXT_BY_MIME)[baseMime],
    maxBytes: ATTACHMENT_LIMITS.maxImageBytes,
  };
}

/* -------------------------------------------------------------------------
 * 1. Pure-Node `.git/config` + worktree `commondir` repository detection
 * ------------------------------------------------------------------------- */

/**
 * Bounded no-follow read of a small UTF-8 regular file (`<= maxBytes`).
 * Returns `null` on missing, symlink, directory, oversized, or non-UTF-8 files.
 * @param {string} filePath
 * @param {number} maxBytes
 * @returns {string | null}
 */
function readBoundedUtf8File(filePath, maxBytes) {
  if (!filePath || filePath.includes('\0')) return null;
  /** @type {fs.Stats} */
  let stat;
  try {
    stat = fs.lstatSync(filePath);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxBytes) return null;

  /** @type {number} */
  let fd;
  try {
    fd = fs.openSync(filePath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
  } catch {
    return null;
  }
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.size > maxBytes || opened.dev !== stat.dev || opened.ino !== stat.ino) {
      return null;
    }
    const buf = Buffer.alloc(Math.max(opened.size, 1));
    let total = 0;
    for (;;) {
      const read = fs.readSync(fd, buf, total, buf.length - total, total);
      if (read === 0) break;
      total += read;
      if (total > maxBytes) return null;
      if (total === buf.length) {
        const probe = Buffer.alloc(1);
        if (fs.readSync(fd, probe, 0, 1, total) > 0) return null;
        break;
      }
    }
    const slice = buf.subarray(0, total);
    if (!isUtf8(slice) || slice.includes(0x00)) return null;
    return slice.toString('utf8');
  } catch {
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Parse a Git INI value, handling optional double-quotes and unquoted inline
 * `#`/`;` comments.
 * @param {string} raw
 * @returns {string}
 */
function parseGitIniValue(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('"')) {
    let out = '';
    let escaped = false;
    for (let i = 1; i < trimmed.length; i += 1) {
      const ch = trimmed[i];
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        return out.trim();
      } else {
        out += ch;
      }
    }
    return '';
  }
  let out = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '#' || ch === ';') break;
    out += ch;
  }
  return out.trim();
}

/**
 * Extract the first `url` entry inside `[remote "origin"]` from git config text.
 * @param {string} configText
 * @returns {string | null}
 */
function extractOriginUrl(configText) {
  const normalized = configText.startsWith('\uFEFF') ? configText.slice(1) : configText;
  let inOrigin = false;
  for (const rawLine of normalized.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    if (line.startsWith('[')) {
      const closeIndex = line.indexOf(']');
      if (closeIndex === -1) {
        inOrigin = false;
        continue;
      }
      const header = line.slice(1, closeIndex).trim();
      const match = /^remote\s+"((?:\\.|[^"\\])*)"$/i.exec(header);
      if (match) {
        const subsection = match[1].replace(/\\(.)/g, '$1');
        inOrigin = subsection === 'origin';
      } else {
        inOrigin = false;
      }
      continue;
    }
    if (!inOrigin) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim().toLowerCase();
    if (key !== 'url') continue;
    const value = parseGitIniValue(line.slice(eqIndex + 1));
    if (value) return value;
  }
  return null;
}

/**
 * Validate and extract `{ owner, repo }` from a Git remote path segment such
 * as `owner/repo.git` or `/owner/repo`.
 * @param {string} rawPath
 * @returns {GitHubRepoInfo | null}
 */
function parseOwnerRepoPath(rawPath) {
  let cleaned = rawPath.replace(/^\/+/, '').replace(/\/+$/, '');
  if (cleaned.endsWith('.git')) cleaned = cleaned.slice(0, -4);
  const parts = cleaned.split('/');
  if (parts.length !== 2) return null;
  const [owner, repo] = parts;
  if (!owner || !repo || owner === '.' || owner === '..' || repo === '.' || repo === '..') return null;
  if (!GITHUB_OWNER_RE.test(owner) || !GITHUB_REPO_RE.test(repo)) return null;
  return { owner, repo, fullName: `${owner}/${repo}` };
}

/**
 * Parse a `[remote "origin"]` URL into a GitHub repo or closed fallback state.
 * @param {string} rawUrl
 * @returns {RepoDetectionResult}
 */
function parseOriginRemoteUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed) || trimmed.includes('\\')) {
    return { state: 'unavailable', reason: 'no_github_remote' };
  }

  // SCP-like SSH remote: `git@github.com:owner/repo(.git)`
  if (!trimmed.includes('://')) {
    const scp = /^[A-Za-z0-9._-]+@([^:/\s]+):(.+)$/.exec(trimmed);
    if (!scp) return { state: 'unavailable', reason: 'no_github_remote' };
    const host = scp[1].toLowerCase();
    if (!HOSTNAME_RE.test(host)) return { state: 'unavailable', reason: 'no_github_remote' };
    if (host !== 'github.com') return { state: 'unsupported_host', host, reason: 'non_github_host' };
    const parsed = parseOwnerRepoPath(scp[2]);
    if (!parsed) return { state: 'unavailable', reason: 'no_github_remote' };
    return { state: 'github', ...parsed };
  }

  /** @type {URL} */
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    return { state: 'unavailable', reason: 'no_github_remote' };
  }

  if (url.protocol !== 'https:' && url.protocol !== 'ssh:') {
    if (url.protocol === 'http:' || url.protocol === 'git:') {
      const host = url.hostname.toLowerCase();
      if (host && HOSTNAME_RE.test(host) && host !== 'github.com') {
        return { state: 'unsupported_host', host, reason: 'non_github_host' };
      }
    }
    return { state: 'unavailable', reason: 'no_github_remote' };
  }

  const host = url.hostname.toLowerCase();
  if (!host || !HOSTNAME_RE.test(host)) {
    return { state: 'unavailable', reason: 'no_github_remote' };
  }
  if (host !== 'github.com') {
    return { state: 'unsupported_host', host, reason: 'non_github_host' };
  }
  if (url.search || url.hash) {
    return { state: 'unavailable', reason: 'no_github_remote' };
  }
  if (url.port && !(url.protocol === 'ssh:' && url.port === '22')) {
    return { state: 'unavailable', reason: 'no_github_remote' };
  }
  const parsed = parseOwnerRepoPath(url.pathname);
  if (!parsed) return { state: 'unavailable', reason: 'no_github_remote' };
  return { state: 'github', ...parsed };
}

/**
 * Pure-Node bounded detection of the workspace's `[remote "origin"]` GitHub
 * repository. Supports both normal `.git/config` directories and linked
 * worktrees (`.git` regular file with `gitdir:` + optional `<gitdir>/commondir`).
 * Never spawns subprocesses.
 *
 * @param {string} root
 * @returns {RepoDetectionResult}
 */
export function detectWorkspaceGitHubRepo(root) {
  if (typeof root !== 'string' || !root || root.includes('\0')) {
    return { state: 'unavailable', reason: 'no_github_remote' };
  }
  const workspaceRoot = path.resolve(root);
  const dotGitPath = path.join(workspaceRoot, '.git');
  /** @type {fs.Stats} */
  let dotGitStat;
  try {
    dotGitStat = fs.lstatSync(dotGitPath);
  } catch {
    return { state: 'unavailable', reason: 'no_github_remote' };
  }
  if (dotGitStat.isSymbolicLink()) {
    return { state: 'unavailable', reason: 'no_github_remote' };
  }

  /** @type {string | null} */
  let originUrl = null;

  if (dotGitStat.isDirectory()) {
    const configText = readBoundedUtf8File(path.join(dotGitPath, 'config'), GIT_CONFIG_MAX_BYTES);
    if (configText !== null) originUrl = extractOriginUrl(configText);
  } else if (dotGitStat.isFile()) {
    const gitFileText = readBoundedUtf8File(dotGitPath, GIT_CONFIG_MAX_BYTES);
    if (gitFileText !== null) {
      const match = /^\s*gitdir:\s*(.+?)\s*$/m.exec(gitFileText);
      const rawGitDir = match?.[1]?.trim() ?? '';
      if (rawGitDir && !rawGitDir.includes('\0') && !CONTROL_CHARS_RE.test(rawGitDir)) {
        const gitDir = path.isAbsolute(rawGitDir)
          ? path.resolve(rawGitDir)
          : path.resolve(workspaceRoot, rawGitDir);
        try {
          const gitDirStat = fs.lstatSync(gitDir);
          if (gitDirStat.isDirectory() && !gitDirStat.isSymbolicLink()) {
            const directConfig = readBoundedUtf8File(path.join(gitDir, 'config'), GIT_CONFIG_MAX_BYTES);
            if (directConfig !== null) originUrl = extractOriginUrl(directConfig);
            if (!originUrl) {
              const commonDirText = readBoundedUtf8File(path.join(gitDir, 'commondir'), GIT_CONFIG_MAX_BYTES);
              const rawCommon = commonDirText?.trim() ?? '';
              if (rawCommon && !rawCommon.includes('\n') && !rawCommon.includes('\r')
                && !rawCommon.includes('\0') && !CONTROL_CHARS_RE.test(rawCommon)) {
                const commonDir = path.isAbsolute(rawCommon)
                  ? path.resolve(rawCommon)
                  : path.resolve(gitDir, rawCommon);
                const commonStat = fs.lstatSync(commonDir);
                if (commonStat.isDirectory() && !commonStat.isSymbolicLink()) {
                  const commonConfig = readBoundedUtf8File(path.join(commonDir, 'config'), GIT_CONFIG_MAX_BYTES);
                  if (commonConfig !== null) originUrl = extractOriginUrl(commonConfig);
                }
              }
            }
          }
        } catch {
          // Fall through to unavailable.
        }
      }
    }
  }

  if (!originUrl) return { state: 'unavailable', reason: 'no_github_remote' };
  return parseOriginRemoteUrl(originUrl);
}

/* -------------------------------------------------------------------------
 * 2. Bounded direct `https://api.github.com/` open-issue & comment readers
 * ------------------------------------------------------------------------- */

/**
 * Invoke `fetchGitHubJson`, optionally binding a test-only `fetchImpl` for the
 * synchronous `globalThis.fetch(...)` dispatch inside `fetchGitHubBytes` and
 * restoring `globalThis.fetch` before yielding to the event loop.
 * @param {string} url
 * @param {ReturnType<typeof createReadBudget>} budget
 * @param {{ headers: Readonly<Record<string, string>>, signal?: AbortSignal, access?: GitHubAccess | null }} options
 * @param {typeof globalThis.fetch | undefined} fetchImpl
 * @returns {Promise<unknown>}
 */
async function callFetchGitHubJson(url, budget, options, fetchImpl) {
  if (!fetchImpl) return fetchGitHubJson(url, budget, options);
  const previous = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  /** @type {Promise<unknown>} */
  let pending;
  try {
    pending = fetchGitHubJson(url, budget, options);
  } finally {
    globalThis.fetch = previous;
  }
  return await pending;
}

/**
 * Extract HTTP refusal metadata attached by `fetchGitHubBytes`.
 * @param {unknown} error
 * @returns {{ status: number | null, rateLimited: boolean, credentialRejected: boolean }}
 */
function inspectGitHubError(error) {
  for (let cause = error; cause instanceof Error; cause = /** @type {any} */ (cause).cause) {
    const info = /** @type {{ status?: unknown, rateLimited?: unknown, credentialRejected?: unknown }} */ (cause);
    if (typeof info.status === 'number') {
      return {
        status: info.status,
        rateLimited: info.rateLimited === true,
        credentialRejected: info.credentialRejected === true,
      };
    }
  }
  return { status: null, rateLimited: false, credentialRejected: false };
}

/**
 * Map a GitHub fetch error into the closed read-only fallback state.
 * Rethrows when the caller `signal` was aborted so the server can distinguish
 * sign-out cancellation (`409 cancelled`) or client disconnect.
 * @param {unknown} error
 * @param {{
 *   repo: GitHubRepoInfo,
 *   githubLogin: string | null,
 *   access: GitHubAccess | null,
 *   signal?: AbortSignal,
 *   onRejected?: (access: GitHubAccess) => void,
 *   targetLabel: string,
 * }} context
 */
function classifyGitHubReadError(error, { repo, githubLogin, access, signal, onRejected, targetLabel }) {
  if (signal?.aborted) throw error;
  const info = inspectGitHubError(error);
  if (info.credentialRejected || (access !== null && access.token === null)) {
    if (access !== null) onRejected?.(access);
    return {
      state: /** @type {const} */ ('credential_rejected'),
      signInHelps: true,
      message: 'Your GitHub sign-in was rejected and has been forgotten. Sign in again in Settings > Accounts or paste a single issue reference below.',
    };
  }
  if (info.rateLimited) {
    const allowance = githubLogin ? `@${githubLogin}` : 'the anonymous GitHub allowance (60 requests/hour)';
    return {
      state: /** @type {const} */ ('rate_limited'),
      signInHelps: githubLogin === null,
      message: githubLogin === null
        ? `GitHub rate-limited ${allowance} while reading ${repo.fullName}. Sign in under Settings > Accounts for a higher allowance, or paste a single issue reference below.`
        : `GitHub rate-limited ${allowance} while reading ${repo.fullName}. Wait for the allowance to reset or paste a single issue reference below.`,
    };
  }
  if (info.status === 404) {
    return {
      state: /** @type {const} */ ('private_or_not_found'),
      signInHelps: githubLogin === null,
      message: githubLogin === null
        ? `Could not read ${targetLabel} for ${repo.fullName}. If this repository is private, sign in under Settings > Accounts, or paste a single issue reference below.`
        : `Could not read ${targetLabel} for ${repo.fullName} as @${githubLogin}. Confirm the repository or issue exists and is accessible, or paste a single issue reference below.`,
    };
  }
  return {
    state: /** @type {const} */ ('unreachable'),
    signInHelps: false,
    message: `Could not reach GitHub to read ${targetLabel} for ${repo.fullName}. Try Reload or paste a single issue reference below.`,
  };
}

/**
 * Read up to 30 open issues for the workspace's detected `github.com` `origin`
 * remote directly from `https://api.github.com/` (filtering out pull requests).
 *
 * @param {string} root
 * @param {{
 *   access?: GitHubAccess | null,
 *   login?: string | null,
 *   signal?: AbortSignal,
 *   onRejected?: (access: GitHubAccess) => void,
 *   fetchImpl?: typeof globalThis.fetch,
 * }} [options]
 */
export async function readOpenIssues(root, options = {}) {
  const access = options.access ?? null;
  const githubLogin = typeof options.login === 'string' && options.login ? options.login : null;
  const detected = detectWorkspaceGitHubRepo(root);

  if (detected.state === 'unsupported_host') {
    return {
      state: /** @type {const} */ ('non_github_host'),
      host: detected.host,
      repo: null,
      githubLogin,
      signInHelps: false,
      issues: [],
      message: `Origin remote uses ${detected.host}, not github.com. Paste a single issue reference below to hand it off manually.`,
    };
  }
  if (detected.state !== 'github') {
    return {
      state: /** @type {const} */ ('no_github_remote'),
      repo: null,
      githubLogin,
      signInHelps: false,
      issues: [],
      message: 'No github.com origin remote was found for this workspace. Paste a single issue reference below to hand it off manually.',
    };
  }

  /** @type {GitHubRepoInfo} */
  const repo = { owner: detected.owner, repo: detected.repo, fullName: detected.fullName };
  const url = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/issues?state=open&per_page=30&sort=updated&direction=desc`;
  const budget = createReadBudget('metadata', NEW_WORK_ISSUE_LIMITS);

  /** @type {unknown} */
  let raw;
  try {
    raw = await callFetchGitHubJson(
      url,
      budget,
      { headers: GITHUB_API_HEADERS, signal: options.signal, access },
      options.fetchImpl,
    );
  } catch (error) {
    const fallback = classifyGitHubReadError(error, {
      repo,
      githubLogin,
      access,
      signal: options.signal,
      onRejected: options.onRejected,
      targetLabel: 'open issues',
    });
    return {
      state: fallback.state,
      repo,
      githubLogin,
      signInHelps: fallback.signInHelps,
      issues: [],
      message: fallback.message,
    };
  }

  if (!Array.isArray(raw)) {
    return {
      state: /** @type {const} */ ('unreachable'),
      repo,
      githubLogin,
      signInHelps: false,
      issues: [],
      message: `GitHub returned an unexpected response while reading open issues for ${repo.fullName}.`,
    };
  }

  const issues = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return {
        state: /** @type {const} */ ('unreachable'),
        repo,
        githubLogin,
        signInHelps: false,
        issues: [],
        message: `GitHub returned a malformed issue record for ${repo.fullName}.`,
      };
    }
    if (Object.hasOwn(item, 'pull_request')) continue;
    const rec = /** @type {Record<string, unknown>} */ (item);
    if (typeof rec.number !== 'number' || !Number.isSafeInteger(rec.number) || rec.number < 1
      || typeof rec.title !== 'string') {
      return {
        state: /** @type {const} */ ('unreachable'),
        repo,
        githubLogin,
        signInHelps: false,
        issues: [],
        message: `GitHub returned a malformed issue record for ${repo.fullName}.`,
      };
    }
    const labels = Array.isArray(rec.labels)
      ? rec.labels
        .filter((entry) => entry && typeof entry === 'object' && typeof (/** @type {any} */ (entry).name) === 'string')
        .map((entry) => {
          const label = /** @type {Record<string, unknown>} */ (entry);
          const color = typeof label.color === 'string' && HEX_COLOR_RE.test(label.color)
            ? label.color.toLowerCase()
            : null;
          return { name: /** @type {string} */ (label.name), color };
        })
      : [];
    const user = rec.user && typeof rec.user === 'object' ? /** @type {Record<string, unknown>} */ (rec.user) : null;
    issues.push({
      number: rec.number,
      title: rec.title,
      labels,
      author: typeof user?.login === 'string' ? user.login : null,
      createdAt: typeof rec.created_at === 'string' ? rec.created_at : null,
      updatedAt: typeof rec.updated_at === 'string' ? rec.updated_at : null,
      comments: typeof rec.comments === 'number' && Number.isSafeInteger(rec.comments) && rec.comments >= 0
        ? rec.comments
        : 0,
      url: `https://github.com/${repo.owner}/${repo.repo}/issues/${rec.number}`,
      body: typeof rec.body === 'string' ? rec.body : '',
    });
  }

  return {
    state: /** @type {const} */ ('ok'),
    repo,
    githubLogin,
    signInHelps: false,
    issues,
    message: null,
  };
}

/**
 * Read up to 10 latest comments for a single issue of the workspace's detected
 * `github.com` `origin` remote directly from `https://api.github.com/`.
 *
 * @param {string} root
 * @param {number} number
 * @param {{
 *   access?: GitHubAccess | null,
 *   login?: string | null,
 *   signal?: AbortSignal,
 *   onRejected?: (access: GitHubAccess) => void,
 *   fetchImpl?: typeof globalThis.fetch,
 * }} [options]
 */
export async function readIssueComments(root, number, options = {}) {
  if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 1 || number > 9_999_999_999) {
    throw new NewWorkIntakeError('invalid_input', 400, 'Issue number must be a positive integer.');
  }
  const access = options.access ?? null;
  const githubLogin = typeof options.login === 'string' && options.login ? options.login : null;
  const detected = detectWorkspaceGitHubRepo(root);

  if (detected.state === 'unsupported_host') {
    return {
      state: /** @type {const} */ ('non_github_host'),
      host: detected.host,
      repo: null,
      number,
      githubLogin,
      signInHelps: false,
      comments: [],
      message: `Origin remote uses ${detected.host}, not github.com.`,
    };
  }
  if (detected.state !== 'github') {
    return {
      state: /** @type {const} */ ('no_github_remote'),
      repo: null,
      number,
      githubLogin,
      signInHelps: false,
      comments: [],
      message: 'No github.com origin remote was found for this workspace.',
    };
  }

  /** @type {GitHubRepoInfo} */
  const repo = { owner: detected.owner, repo: detected.repo, fullName: detected.fullName };
  const url = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/issues/${number}/comments?per_page=10&sort=created&direction=desc`;
  const budget = createReadBudget('metadata', NEW_WORK_ISSUE_LIMITS);

  /** @type {unknown} */
  let raw;
  try {
    raw = await callFetchGitHubJson(
      url,
      budget,
      { headers: GITHUB_API_HEADERS, signal: options.signal, access },
      options.fetchImpl,
    );
  } catch (error) {
    const fallback = classifyGitHubReadError(error, {
      repo,
      githubLogin,
      access,
      signal: options.signal,
      onRejected: options.onRejected,
      targetLabel: `comments for issue #${number}`,
    });
    return {
      state: fallback.state,
      repo,
      number,
      githubLogin,
      signInHelps: fallback.signInHelps,
      comments: [],
      message: fallback.message,
    };
  }

  if (!Array.isArray(raw)) {
    return {
      state: /** @type {const} */ ('unreachable'),
      repo,
      number,
      githubLogin,
      signInHelps: false,
      comments: [],
      message: `GitHub returned an unexpected response while reading comments for #${number}.`,
    };
  }

  const comments = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return {
        state: /** @type {const} */ ('unreachable'),
        repo,
        number,
        githubLogin,
        signInHelps: false,
        comments: [],
        message: `GitHub returned a malformed comment record for #${number}.`,
      };
    }
    const rec = /** @type {Record<string, unknown>} */ (item);
    if (typeof rec.id !== 'number' || !Number.isSafeInteger(rec.id) || rec.id < 1) {
      return {
        state: /** @type {const} */ ('unreachable'),
        repo,
        number,
        githubLogin,
        signInHelps: false,
        comments: [],
        message: `GitHub returned a malformed comment record for #${number}.`,
      };
    }
    const user = rec.user && typeof rec.user === 'object' ? /** @type {Record<string, unknown>} */ (rec.user) : null;
    comments.push({
      id: rec.id,
      author: typeof user?.login === 'string' ? user.login : null,
      createdAt: typeof rec.created_at === 'string' ? rec.created_at : null,
      updatedAt: typeof rec.updated_at === 'string' ? rec.updated_at : null,
      body: typeof rec.body === 'string' ? rec.body : '',
    });
  }

  return {
    state: /** @type {const} */ ('ok'),
    repo,
    number,
    githubLogin,
    signInHelps: false,
    comments,
    message: null,
  };
}

/* -------------------------------------------------------------------------
 * 3. Single-issue reference parser
 * ------------------------------------------------------------------------- */

/**
 * Parse and validate strictly ONE issue reference:
 * - `#<num>`
 * - `<owner>/<repo>#<num>`
 * - `https://<host>/<owner>/<repo>/issues/<num>`
 *
 * Rejects empty, malformed, PR URLs, or multi-issue strings with
 * `NewWorkIntakeError('invalid_issue_ref', 422, ...)`.
 *
 * @param {unknown} raw
 * @param {RepoDetectionResult | GitHubRepoInfo | null} [detectedRepo]
 * @returns {ParsedIssueReference}
 */
export function parseSingleIssueReference(raw, detectedRepo = null) {
  const fail = (/** @type {string} */ message) => {
    throw new NewWorkIntakeError('invalid_issue_ref', 422, message);
  };
  if (typeof raw !== 'string') {
    fail('Provide one issue reference such as #123, owner/repo#123, or an issue URL.');
  }
  if (Buffer.byteLength(raw, 'utf8') > ISSUE_REF_MAX_BYTES || CONTROL_CHARS_RE.test(raw)
    || Buffer.from(raw, 'utf8').toString('utf8') !== raw) {
    fail('Issue reference is invalid or too long.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    fail('Provide one issue reference such as #123, owner/repo#123, or an issue URL.');
  }
  if (/\s/.test(trimmed)) {
    fail('Provide a single issue reference only; multiple issues cannot be submitted together.');
  }

  // Form 1: `#<num>`
  if (trimmed.startsWith('#')) {
    const numStr = trimmed.slice(1);
    if (!POSITIVE_ISSUE_NUMBER_RE.test(numStr)) {
      fail('Issue number must be a positive integer such as #42.');
    }
    const number = Number(numStr);
    const repoInfo = detectedRepo && ('state' in detectedRepo
      ? (detectedRepo.state === 'github' ? detectedRepo : null)
      : detectedRepo);
    if (repoInfo && repoInfo.owner && repoInfo.repo) {
      return {
        raw: trimmed,
        number,
        owner: repoInfo.owner,
        repo: repoInfo.repo,
        url: `https://github.com/${repoInfo.owner}/${repoInfo.repo}/issues/${number}`,
      };
    }
    return { raw: trimmed, number, owner: null, repo: null, url: null };
  }

  // Form 3: `https://<host>/<owner>/<repo>/issues/<num>`
  if (/^https?:\/\//i.test(trimmed)) {
    if (/[\\?#]/.test(trimmed)) {
      fail('Issue URL must be a plain https://<host>/<owner>/<repo>/issues/<num> address.');
    }
    /** @type {URL} */
    let url;
    try {
      url = new URL(trimmed);
    } catch {
      fail('Issue URL is malformed.');
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) {
      fail('Issue URL must use https:// with no credentials, port, query, or fragment.');
    }
    const host = url.hostname.toLowerCase();
    if (!HOSTNAME_RE.test(host)) {
      fail('Issue URL host is invalid.');
    }
    const match = /^\/([A-Za-z0-9][A-Za-z0-9._-]{0,99})\/([A-Za-z0-9._-]{1,100})\/issues\/([1-9][0-9]{0,9})$/.exec(url.pathname);
    if (!match) {
      fail('Issue URL must match https://<host>/<owner>/<repo>/issues/<num>.');
    }
    const [, owner, repo, numStr] = match;
    if (owner === '.' || owner === '..' || repo === '.' || repo === '..') {
      fail('Issue URL owner or repository is invalid.');
    }
    const number = Number(numStr);
    return {
      raw: trimmed,
      number,
      owner,
      repo,
      url: `https://${host}/${owner}/${repo}/issues/${number}`,
    };
  }

  // Form 2: `<owner>/<repo>#<num>`
  const shorthand = /^([A-Za-z0-9][A-Za-z0-9._-]{0,99})\/([A-Za-z0-9._-]{1,100})#([1-9][0-9]{0,9})$/.exec(trimmed);
  if (!shorthand) {
    fail('Provide one issue reference: #123, owner/repo#123, or https://<host>/<owner>/<repo>/issues/123.');
  }
  const [, owner, repo, numStr] = shorthand;
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') {
    fail('Issue reference owner or repository is invalid.');
  }
  const number = Number(numStr);
  return {
    raw: trimmed,
    number,
    owner,
    repo,
    url: `https://github.com/${owner}/${repo}/issues/${number}`,
  };
}

/* -------------------------------------------------------------------------
 * 4. Safe bounded workspace file listing
 * ------------------------------------------------------------------------- */

/**
 * Validate whether a repo-relative path hits a skipped directory segment.
 * @param {string} relPath
 * @returns {boolean}
 */
function isSkippedWorkspacePath(relPath) {
  const parts = relPath.split('/');
  if (parts.some((part) => SKIPPED_DIR_NAMES.has(part))) return true;
  for (const prefix of SKIPPED_REL_PATHS) {
    if (relPath === prefix || relPath.startsWith(`${prefix}/`)) return true;
  }
  return false;
}

/**
 * Bounded, symlink-free listing of regular single-link workspace files.
 *
 * @param {string} root
 * @param {string} [query]
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ query: string, files: Array<{ path: string, bytes: number }>, truncated: boolean }>}
 */
export async function listWorkspaceFiles(root, query = '', signal) {
  if (typeof query !== 'string' || Buffer.byteLength(query, 'utf8') > NEW_WORK_FILE_LIMITS.maxQueryBytes
    || CONTROL_CHARS_RE.test(query) || Buffer.from(query, 'utf8').toString('utf8') !== query) {
    throw new NewWorkIntakeError('invalid_input', 400, 'Invalid file search query.');
  }
  signal?.throwIfAborted();

  const workspaceRoot = path.resolve(root);
  /** @type {fs.Stats} */
  let rootStat;
  /** @type {string} */
  let realRoot;
  try {
    rootStat = await fs.promises.lstat(workspaceRoot);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
      throw new NewWorkIntakeError('identity_mismatch', 409, 'Workspace root is unavailable.');
    }
    realRoot = await fs.promises.realpath(workspaceRoot);
  } catch (error) {
    if (error instanceof NewWorkIntakeError) throw error;
    throw new NewWorkIntakeError('identity_mismatch', 409, 'Workspace root is unavailable.');
  }

  const normalizedQuery = query.trim().toLowerCase();
  /** @type {Array<{ path: string, bytes: number }>} */
  const matches = [];
  let visited = 0;
  let visitLimitHit = false;
  let truncated = false;

  /** @type {Array<{ relDir: string, absDir: string, depth: number }>} */
  const queue = [{ relDir: '', absDir: workspaceRoot, depth: 0 }];

  while (queue.length > 0 && !visitLimitHit) {
    signal?.throwIfAborted();
    const current = /** @type {{ relDir: string, absDir: string, depth: number }} */ (queue.shift());

    /** @type {Buffer[]} */
    let rawNames;
    try {
      rawNames = await fs.promises.readdir(current.absDir, { encoding: 'buffer' });
    } catch {
      continue;
    }

    /** @type {string[]} */
    const names = [];
    for (const buf of rawNames) {
      if (!isUtf8(buf)) continue;
      const name = buf.toString('utf8');
      if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\\') || CONTROL_CHARS_RE.test(name)) {
        continue;
      }
      names.push(name);
    }
    names.sort(compareLex);

    for (const name of names) {
      signal?.throwIfAborted();
      const relPath = current.relDir ? `${current.relDir}/${name}` : name;
      if (SKIPPED_DIR_NAMES.has(name) || SKIPPED_REL_PATHS.has(relPath)) continue;

      visited += 1;
      if (visited > NEW_WORK_FILE_LIMITS.maxVisited) {
        visitLimitHit = true;
        truncated = true;
        break;
      }

      /** @type {string} */
      let resolvedAbs;
      try {
        resolvedAbs = resolveMutationPath(workspaceRoot, relPath);
      } catch {
        continue;
      }

      /** @type {fs.Stats} */
      let stat;
      try {
        stat = await fs.promises.lstat(resolvedAbs);
      } catch {
        continue;
      }
      if (stat.isSymbolicLink()) continue;

      const entryDepth = current.depth + 1;
      if (stat.isDirectory()) {
        if (entryDepth < NEW_WORK_FILE_LIMITS.maxDepth) {
          queue.push({ relDir: relPath, absDir: resolvedAbs, depth: entryDepth });
        } else {
          truncated = true;
        }
        continue;
      }

      if (!stat.isFile() || stat.nlink !== 1) continue;
      if (!normalizedQuery || relPath.toLowerCase().includes(normalizedQuery)) {
        matches.push({ path: relPath, bytes: stat.size });
      }
    }
  }

  signal?.throwIfAborted();

  try {
    const afterStat = await fs.promises.lstat(workspaceRoot);
    const afterReal = await fs.promises.realpath(workspaceRoot);
    if (!afterStat.isDirectory() || afterStat.isSymbolicLink()
      || afterStat.dev !== rootStat.dev || afterStat.ino !== rootStat.ino
      || afterReal !== realRoot) {
      throw new NewWorkIntakeError('identity_mismatch', 409, 'Workspace root changed.');
    }
  } catch (error) {
    if (error instanceof NewWorkIntakeError) throw error;
    throw new NewWorkIntakeError('identity_mismatch', 409, 'Workspace root changed.');
  }

  matches.sort((left, right) => compareLex(left.path, right.path));
  if (matches.length > NEW_WORK_FILE_LIMITS.maxResults) {
    truncated = true;
    matches.length = NEW_WORK_FILE_LIMITS.maxResults;
  }

  return {
    query,
    files: matches,
    truncated,
  };
}

/* -------------------------------------------------------------------------
 * 5. Session-scoped OS temp upload staging store
 * ------------------------------------------------------------------------- */

/** @param {string} parent @param {string} candidate @returns {boolean} */
function isPathInside(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

/**
 * Re-read and verify a staged upload file on disk (regular, non-symlink,
 * single-link, inside `tempDir` and outside `.dude/`, exact size, content
 * validation, and matching SHA-256 digest).
 *
 * @param {string} tempDir
 * @param {string} workspaceRoot
 * @param {{ id: string, name: string, kind: 'text' | 'image', mime: string, bytes: number, sha256: string, tempPath: string }} entry
 */
function reverifyStagedUpload(tempDir, workspaceRoot, entry) {
  const fail = (/** @type {string} */ msg) => {
    throw new NewWorkIntakeError('attachment_invalid', 422, msg);
  };
  /** @type {fs.Stats} */
  let stat;
  try {
    stat = fs.lstatSync(entry.tempPath);
  } catch {
    fail(`Staged attachment '${entry.name}' is no longer available.`);
  }
  if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink !== 1) {
    fail(`Staged attachment '${entry.name}' must be a regular single-link file.`);
  }
  /** @type {string} */
  let realPath;
  try {
    realPath = fs.realpathSync.native(entry.tempPath);
  } catch {
    fail(`Staged attachment '${entry.name}' cannot be resolved.`);
  }
  if (!isPathInside(tempDir, realPath) || realPath.split(path.sep).includes('.dude')) {
    fail(`Staged attachment '${entry.name}' is outside session staging storage.`);
  }
  const workspaceDude = path.join(workspaceRoot, '.dude');
  if (isPathInside(workspaceDude, realPath)) {
    fail(`Staged attachment '${entry.name}' must remain outside .dude/.`);
  }
  const maxKindBytes = entry.kind === 'text' ? ATTACHMENT_LIMITS.maxTextBytes : ATTACHMENT_LIMITS.maxImageBytes;
  if (stat.size !== entry.bytes || stat.size > maxKindBytes) {
    fail(`Staged attachment '${entry.name}' size changed before submission.`);
  }

  /** @type {number} */
  let fd;
  try {
    fd = fs.openSync(entry.tempPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
  } catch {
    fail(`Staged attachment '${entry.name}' could not be opened safely.`);
  }
  /** @type {Buffer} */
  let diskBytes;
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== stat.dev || opened.ino !== stat.ino
      || opened.size !== entry.bytes || opened.size > maxKindBytes) {
      fail(`Staged attachment '${entry.name}' changed during verification.`);
    }
    const chunks = [];
    let total = 0;
    const buffer = Buffer.alloc(Math.min(READ_CHUNK_BYTES, Math.max(opened.size, 1)));
    for (;;) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, total);
      if (read === 0) break;
      total += read;
      if (total > maxKindBytes) fail(`Staged attachment '${entry.name}' exceeded size limit.`);
      chunks.push(Buffer.from(buffer.subarray(0, read)));
    }
    diskBytes = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, total);
  } finally {
    fs.closeSync(fd);
  }

  if (diskBytes.length !== entry.bytes) {
    fail(`Staged attachment '${entry.name}' byte length mismatch.`);
  }
  /** @type {ReturnType<typeof validateAttachmentBytes>} */
  let verified;
  try {
    verified = validateAttachmentBytes({ filename: entry.name, mime: entry.mime, bytes: diskBytes });
  } catch (error) {
    fail(error instanceof Error ? error.message : `Staged attachment '${entry.name}' failed validation.`);
  }
  if (verified.kind !== entry.kind || verified.mime !== entry.mime || verified.sha256 !== entry.sha256) {
    fail(`Staged attachment '${entry.name}' failed digest or type verification.`);
  }
  return diskBytes;
}

/**
 * Re-verify one workspace-relative repository file reference using
 * `resolveMutationPath` and `lstat` (zero symlink following, single-link
 * regular file, outside skipped folders).
 *
 * @param {string} workspaceRoot
 * @param {unknown} rawPath
 * @returns {string}
 */
function reverifyWorkspaceRepoPath(workspaceRoot, rawPath) {
  if (typeof rawPath !== 'string') {
    throw new NewWorkIntakeError('invalid_input', 400, 'Repository attachment path must be a string.');
  }
  if (!rawPath || Buffer.byteLength(rawPath, 'utf8') > REPO_PATH_MAX_BYTES
    || CONTROL_CHARS_RE.test(rawPath) || Buffer.from(rawPath, 'utf8').toString('utf8') !== rawPath) {
    throw new NewWorkIntakeError('invalid_repo_path', 422, 'Repository file path is invalid.');
  }
  if (path.posix.isAbsolute(rawPath) || path.win32.isAbsolute(rawPath) || rawPath.includes('\\')) {
    throw new NewWorkIntakeError('invalid_repo_path', 422, 'Repository file path must be workspace-relative.');
  }
  const parts = rawPath.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) {
    throw new NewWorkIntakeError('invalid_repo_path', 422, 'Repository file path contains invalid segments.');
  }
  if (isSkippedWorkspacePath(rawPath)) {
    throw new NewWorkIntakeError('invalid_repo_path', 422, `Repository file path '${rawPath}' is in an excluded directory.`);
  }

  /** @type {string} */
  let absolute;
  try {
    absolute = resolveMutationPath(workspaceRoot, rawPath);
  } catch {
    throw new NewWorkIntakeError('invalid_repo_path', 422, `Repository file path '${rawPath}' is not safely contained in the workspace.`);
  }
  /** @type {fs.Stats} */
  let stat;
  try {
    stat = fs.lstatSync(absolute);
  } catch {
    throw new NewWorkIntakeError('invalid_repo_path', 422, `Repository file '${rawPath}' does not exist.`);
  }
  if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink !== 1) {
    throw new NewWorkIntakeError('invalid_repo_path', 422, `Repository file '${rawPath}' must be a regular single-link file.`);
  }
  return rawPath;
}

/**
 * Validate the structural shape of `attachments` from a `POST /api/new-work/submit`
 * payload without touching the filesystem.
 *
 * @param {unknown} rawAttachments
 * @returns {Array<{ kind: 'upload', attachmentId: string } | { kind: 'repo_path', path: string }>}
 */
export function parseSubmissionAttachmentList(rawAttachments) {
  if (rawAttachments === undefined) return [];
  if (!Array.isArray(rawAttachments)) {
    throw new NewWorkIntakeError('invalid_input', 400, 'attachments must be an array.');
  }
  if (rawAttachments.length > ATTACHMENT_LIMITS.maxCount) {
    throw new NewWorkIntakeError(
      'attachment_limit_exceeded',
      413,
      `A submission may include at most ${ATTACHMENT_LIMITS.maxCount} attachments.`,
    );
  }
  /** @type {Set<string>} */
  const seenUploads = new Set();
  /** @type {Set<string>} */
  const seenRepoPaths = new Set();
  /** @type {Array<{ kind: 'upload', attachmentId: string } | { kind: 'repo_path', path: string }>} */
  const parsed = [];

  for (const item of rawAttachments) {
    if (!isPlainObject(item)) {
      throw new NewWorkIntakeError('invalid_input', 400, 'Each attachment entry must be an object.');
    }
    const keys = Object.keys(item);
    if (item.kind === 'upload') {
      if (keys.length !== 2 || !Object.hasOwn(item, 'attachmentId')
        || typeof item.attachmentId !== 'string' || !UUID_V4_RE.test(item.attachmentId)) {
        throw new NewWorkIntakeError('invalid_input', 400, 'Upload attachment entry must be { kind: "upload", attachmentId: <uuid> }.');
      }
      if (seenUploads.has(item.attachmentId)) {
        throw new NewWorkIntakeError('invalid_input', 400, 'Duplicate upload attachmentId in submission.');
      }
      seenUploads.add(item.attachmentId);
      parsed.push({ kind: 'upload', attachmentId: item.attachmentId });
    } else if (item.kind === 'repo_path') {
      if (keys.length !== 2 || !Object.hasOwn(item, 'path') || typeof item.path !== 'string') {
        throw new NewWorkIntakeError('invalid_input', 400, 'Repository attachment entry must be { kind: "repo_path", path: <string> }.');
      }
      if (seenRepoPaths.has(item.path)) {
        throw new NewWorkIntakeError('invalid_input', 400, 'Duplicate repo_path in submission.');
      }
      seenRepoPaths.add(item.path);
      parsed.push({ kind: 'repo_path', path: item.path });
    } else {
      throw new NewWorkIntakeError('invalid_input', 400, 'Unknown attachment entry kind.');
    }
  }
  return parsed;
}

/**
 * Create one session-scoped OS temp upload staging store. The OS temporary
 * directory (`dude-intake-*`) is created lazily on first upload and removed
 * completely on `dispose()`.
 *
 * @param {{ root: string, maxStagedFiles?: number, maxStagedBytes?: number }} options
 */
export function createIntakeStagingStore({
  root,
  maxStagedFiles = NEW_WORK_STAGING_DEFAULTS.maxStagedFiles,
  maxStagedBytes = NEW_WORK_STAGING_DEFAULTS.maxStagedBytes,
}) {
  const workspaceRoot = path.resolve(root);
  /** @type {string | null} */
  let tempDir = null;
  let disposed = false;
  let stagedBytes = 0;
  /** @type {Map<string, { id: string, name: string, kind: 'text' | 'image', mime: string, bytes: number, sha256: string, tempPath: string }>} */
  const entries = new Map();

  function ensureOpen() {
    if (disposed) {
      throw new NewWorkIntakeError('intake_unavailable', 503, 'Attachment staging store is closed.');
    }
  }

  /** @returns {string} */
  function ensureTempDir() {
    ensureOpen();
    if (tempDir !== null) return tempDir;
    const created = fs.mkdtempSync(path.join(os.tmpdir(), 'dude-intake-'));
    try {
      fs.chmodSync(created, 0o700);
    } catch {
      // Best-effort permission tightening on non-POSIX filesystems.
    }
    const real = fs.realpathSync.native(created);
    if (real.split(path.sep).includes('.dude') || isPathInside(path.join(workspaceRoot, '.dude'), real)) {
      fs.rmSync(real, { recursive: true, force: true });
      throw new NewWorkIntakeError('intake_unavailable', 503, 'Temporary directory must be outside .dude/.');
    }
    tempDir = real;
    return tempDir;
  }

  /**
   * Validate and stage one uploaded file into the session temp directory.
   * Never returns `tempPath`.
   * @param {{ rawFilename: unknown, contentType: unknown, bytes: Buffer | Uint8Array }} input
   * @returns {PublicStagedUpload}
   */
  function stageUpload({ rawFilename, contentType, bytes }) {
    ensureOpen();
    const decoded = decodeAttachmentFilenameHeader(rawFilename);
    const existingNames = [...entries.values()].map((entry) => entry.name);

    /** @type {string} */
    let sanitizedName;
    /** @type {ReturnType<typeof validateAttachmentBytes>} */
    let validated;
    try {
      sanitizedName = sanitizeAttachmentFilename(decoded, existingNames);
      validated = validateAttachmentBytes({
        filename: sanitizedName,
        mime: typeof contentType === 'string' ? contentType : '',
        bytes,
      });
    } catch (error) {
      if (error instanceof AttachmentValidationError) throw mapAttachmentError(error);
      throw new NewWorkIntakeError('invalid_input', 400, 'Attachment validation failed.');
    }

    if (entries.size + 1 > maxStagedFiles || stagedBytes + validated.bytes > maxStagedBytes) {
      throw new NewWorkIntakeError(
        'staging_limit_reached',
        409,
        'Session attachment staging limit reached. Remove an attachment before uploading another.',
      );
    }

    const dir = ensureTempDir();
    const attachmentId = randomUUID();
    const tempPath = path.join(dir, `${attachmentId}${validated.ext}`);
    const buffer = Buffer.isBuffer(bytes)
      ? bytes
      : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    try {
      fs.writeFileSync(tempPath, buffer, { flag: 'wx', mode: 0o600 });
    } catch {
      throw new NewWorkIntakeError('intake_unavailable', 503, 'Could not stage uploaded attachment.');
    }

    entries.set(attachmentId, {
      id: attachmentId,
      name: sanitizedName,
      kind: validated.kind,
      mime: validated.mime,
      bytes: validated.bytes,
      sha256: validated.sha256,
      tempPath,
    });
    stagedBytes += validated.bytes;

    return {
      attachmentId,
      name: sanitizedName,
      kind: validated.kind,
      mime: validated.mime,
      bytes: validated.bytes,
      sha256: validated.sha256,
    };
  }

  /**
   * Re-verify and read the raw bytes of one staged image upload from disk.
   * Never exposes `tempPath`.
   * @param {unknown} attachmentId
   * @returns {{ attachmentId: string, name: string, mime: string, bytes: number, sha256: string, buffer: Buffer }}
   */
  function readImageUpload(attachmentId) {
    ensureOpen();
    if (typeof attachmentId !== 'string' || !UUID_V4_RE.test(attachmentId)) {
      throw new NewWorkIntakeError('invalid_input', 400, 'attachmentId must be a valid UUID.');
    }
    const entry = entries.get(attachmentId);
    if (!entry) {
      throw new NewWorkIntakeError('unknown_attachment', 404, 'Staged attachment was not found.');
    }
    if (entry.kind !== 'image') {
      throw new NewWorkIntakeError('unsupported_type', 415, 'Only staged image attachments can be read or annotated.');
    }
    if (tempDir === null) {
      throw new NewWorkIntakeError('attachment_invalid', 422, `Staged attachment '${entry.name}' is no longer available.`);
    }
    const buffer = reverifyStagedUpload(tempDir, workspaceRoot, entry);
    return {
      attachmentId: entry.id,
      name: entry.name,
      mime: entry.mime,
      bytes: entry.bytes,
      sha256: entry.sha256,
      buffer,
    };
  }

  /**
   * Atomically replace one existing staged image upload in place under the same
   * `attachmentId`, writing the new temp file before swapping the entry and
   * unlinking the superseded file. Leaves the prior entry and file untouched on
   * any refusal, and never returns `tempPath`.
   * @param {{ attachmentId: unknown, contentType: unknown, bytes: Buffer | Uint8Array }} input
   * @returns {PublicStagedUpload}
   */
  function replaceImageUpload(input) {
    ensureOpen();
    if (!input || typeof input !== 'object') {
      throw new NewWorkIntakeError('invalid_input', 400, 'Image replacement input must be an object.');
    }
    const { attachmentId, contentType, bytes } = input;
    if (typeof attachmentId !== 'string' || !UUID_V4_RE.test(attachmentId)) {
      throw new NewWorkIntakeError('invalid_input', 400, 'attachmentId must be a valid UUID.');
    }
    const existing = entries.get(attachmentId);
    if (!existing) {
      throw new NewWorkIntakeError('unknown_attachment', 404, 'Staged attachment was not found.');
    }
    if (existing.kind !== 'image') {
      throw new NewWorkIntakeError('unsupported_type', 415, 'Only staged image attachments can be replaced.');
    }
    const { mime: normalizedMime, ext: canonicalExt } = precheckImageReplaceContentType(contentType);

    const existingDot = existing.name.lastIndexOf('.');
    const existingStem = existingDot > 0 ? existing.name.slice(0, existingDot) : existing.name;
    const existingExt = existingDot > 0 ? existing.name.slice(existingDot).toLowerCase() : '';
    const existingRule = Object.hasOwn(ALLOWED_IMAGE_SIGNATURES, existingExt)
      ? ALLOWED_IMAGE_SIGNATURES[existingExt]
      : null;
    const targetExt = existingRule && existingRule.mime === normalizedMime ? existingExt : canonicalExt;

    /** @type {string[]} */
    const otherNames = [];
    for (const [id, entry] of entries) {
      if (id !== attachmentId) otherNames.push(entry.name);
    }

    /** @type {string} */
    let nextName;
    /** @type {ReturnType<typeof validateAttachmentBytes>} */
    let validated;
    try {
      nextName = sanitizeAttachmentFilename(`${existingStem}${targetExt}`, otherNames);
      validated = validateAttachmentBytes({
        filename: nextName,
        mime: normalizedMime,
        bytes,
      });
    } catch (error) {
      if (error instanceof AttachmentValidationError) throw mapAttachmentError(error);
      throw new NewWorkIntakeError('invalid_input', 400, 'Attachment validation failed.');
    }

    const nextStagedBytes = Math.max(0, stagedBytes - existing.bytes) + validated.bytes;
    if (nextStagedBytes > maxStagedBytes) {
      throw new NewWorkIntakeError(
        'staging_limit_reached',
        409,
        'Session attachment staging limit reached. Remove an attachment before replacing this image.',
      );
    }

    const dir = ensureTempDir();
    const nextTempPath = path.join(dir, `${attachmentId}-${randomUUID()}${validated.ext}`);
    const buffer = Buffer.isBuffer(bytes)
      ? bytes
      : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    try {
      fs.writeFileSync(nextTempPath, buffer, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (/** @type {{ code?: string } | null} */ (error)?.code !== 'EEXIST') {
        try {
          fs.rmSync(nextTempPath, { force: true });
        } catch {
          // Best-effort cleanup of any partial file.
        }
      }
      throw new NewWorkIntakeError('intake_unavailable', 503, 'Could not replace staged attachment.');
    }

    const previousTempPath = existing.tempPath;
    entries.set(attachmentId, {
      id: attachmentId,
      name: nextName,
      kind: 'image',
      mime: validated.mime,
      bytes: validated.bytes,
      sha256: validated.sha256,
      tempPath: nextTempPath,
    });
    stagedBytes = nextStagedBytes;

    if (previousTempPath !== nextTempPath) {
      try {
        fs.rmSync(previousTempPath, { force: true });
      } catch {
        // Best-effort unlink; dispose() cleans the entire directory.
      }
    }

    return {
      attachmentId,
      name: nextName,
      kind: 'image',
      mime: validated.mime,
      bytes: validated.bytes,
      sha256: validated.sha256,
    };
  }

  /**
   * Remove one staged upload from the store and unlink its temp file.
   * @param {unknown} attachmentId
   * @returns {{ removed: true, attachmentId: string }}
   */
  function removeUpload(attachmentId) {
    ensureOpen();
    if (typeof attachmentId !== 'string' || !UUID_V4_RE.test(attachmentId)) {
      throw new NewWorkIntakeError('invalid_input', 400, 'attachmentId must be a valid UUID.');
    }
    const existing = entries.get(attachmentId);
    if (!existing) {
      throw new NewWorkIntakeError('unknown_attachment', 404, 'Staged attachment was not found.');
    }
    entries.delete(attachmentId);
    stagedBytes = Math.max(0, stagedBytes - existing.bytes);
    try {
      fs.rmSync(existing.tempPath, { force: true });
    } catch {
      // Best-effort unlink; dispose() cleans the entire directory.
    }
    return { removed: true, attachmentId };
  }

  /**
   * Re-verify every upload and workspace repo-path attachment for a submission
   * and optionally write a `version: 1` `--attachments` manifest file into the
   * session temp directory when at least one upload is present.
   *
   * @param {unknown} rawAttachments
   * @param {{ receiptId?: string, includeTempPaths?: boolean, writeManifest?: boolean }} [options]
   * @returns {{ manifestPath: string | null, uploads: SubmissionUploadItem[], repoPaths: string[] }}
   */
  function resolveSubmissionAttachments(rawAttachments, options = {}) {
    ensureOpen();
    const parsed = parseSubmissionAttachmentList(rawAttachments);
    if (parsed.length === 0) {
      return { manifestPath: null, uploads: [], repoPaths: [] };
    }

    const includeTempPaths = options.includeTempPaths === true;
    const writeManifest = options.writeManifest !== false;

    /** @type {Array<{ id: string, name: string, kind: 'text' | 'image', mime: string, bytes: number, sha256: string, tempPath: string }>} */
    const verifiedUploads = [];
    /** @type {string[]} */
    const repoPaths = [];
    /** @type {Set<string>} */
    const seenNames = new Set();
    let totalUploadBytes = 0;

    for (const item of parsed) {
      if (item.kind === 'upload') {
        const entry = entries.get(item.attachmentId);
        if (!entry || tempDir === null) {
          throw new NewWorkIntakeError('attachment_invalid', 422, 'Staged attachment was not found or was removed.');
        }
        reverifyStagedUpload(tempDir, workspaceRoot, entry);
        totalUploadBytes += entry.bytes;
        if (totalUploadBytes > ATTACHMENT_LIMITS.maxTotalBytes) {
          throw new NewWorkIntakeError(
            'attachment_limit_exceeded',
            413,
            `Aggregate uploaded attachments exceed the ${ATTACHMENT_LIMITS.maxTotalBytes}-byte limit.`,
          );
        }
        if (seenNames.has(entry.name)) {
          throw new NewWorkIntakeError('attachment_invalid', 422, `Duplicate staged attachment name '${entry.name}'.`);
        }
        seenNames.add(entry.name);
        verifiedUploads.push(entry);
      } else {
        repoPaths.push(reverifyWorkspaceRepoPath(workspaceRoot, item.path));
      }
    }

    /** @type {string | null} */
    let manifestPath = null;
    if (writeManifest && verifiedUploads.length > 0) {
      const dir = ensureTempDir();
      const manifestId = typeof options.receiptId === 'string' && UUID_V4_RE.test(options.receiptId)
        ? options.receiptId
        : randomUUID();
      manifestPath = path.join(dir, `manifest-${manifestId}.json`);
      const manifestDoc = {
        version: 1,
        attachments: verifiedUploads.map((entry) => ({
          name: entry.name,
          kind: entry.kind,
          mime: entry.mime,
          bytes: entry.bytes,
          sha256: entry.sha256,
          path: entry.tempPath,
        })),
      };
      try {
        fs.writeFileSync(manifestPath, JSON.stringify(manifestDoc, null, 2), { flag: 'wx', mode: 0o600 });
      } catch {
        throw new NewWorkIntakeError('intake_unavailable', 503, 'Could not write attachment manifest.');
      }
    }

    const uploads = verifiedUploads.map((entry) => ({
      name: entry.name,
      kind: entry.kind,
      mime: entry.mime,
      bytes: entry.bytes,
      sha256: entry.sha256,
      ...(includeTempPaths ? { tempPath: entry.tempPath } : {}),
    }));

    return { manifestPath, uploads, repoPaths };
  }

  /**
   * Write a checked request for `set-dependencies.mjs --request` into the
   * session temp directory, where it stays until `dispose()`.
   * @param {string} receiptId
   * @param {unknown} request
   * @returns {string}
   */
  function writeRequest(receiptId, request) {
    const requestPath = path.join(ensureTempDir(), `request-${receiptId}.json`);
    try {
      fs.writeFileSync(requestPath, JSON.stringify(request), { flag: 'wx', mode: 0o600 });
    } catch {
      throw new NewWorkIntakeError('intake_unavailable', 503, 'Could not write the request file.');
    }
    return requestPath;
  }

  /** Delete the session temp directory and release all staged state. */
  function dispose() {
    disposed = true;
    entries.clear();
    stagedBytes = 0;
    if (tempDir !== null) {
      const target = tempDir;
      tempDir = null;
      try {
        fs.rmSync(target, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup on shutdown.
      }
    }
  }

  return {
    stageUpload,
    readImageUpload,
    replaceImageUpload,
    removeUpload,
    resolveSubmissionAttachments,
    writeRequest,
    dispose,
  };
}
