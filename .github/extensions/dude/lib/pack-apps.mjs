// @ts-check
/**
 * Profile-authoritative Canvas runtime helpers for optional pack mini-apps.
 *
 * Reads ONLY `.dude/metadata/profile.md`, recorded `.github/apps/dude-pack-*`
 * projections, and live installed `.github/{skills,agents}` routes. Never
 * reads optional pack source catalogs (`packs/`), spawns processes, or writes
 * workspace files.
 *
 * The relative engine imports resolve identically from `src/extensions/dude/lib/`
 * and from `.github/extensions/dude/lib/`.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  PACK_APP_LIMITS,
  PACK_APP_STATIC_MIME,
  PackAppError,
  validateDroppedFiles,
  validatePackAppDirectory,
  validatePackAppRoute,
} from '../../../skills/dude-engine/lib/pack-app.mjs';
import {
  readProjectPacksPath,
  resolvePackCatalog,
} from '../../../skills/dude-engine/lib/pack-catalog.mjs';
import { parsePackApps } from '../../../skills/dude-engine/lib/pack-manifest.mjs';
import {
  PACK_NAME_RE,
  parseProfileDocument,
  resolveProfileArtifact,
} from '../../../skills/dude-engine/lib/profile.mjs';
import {
  WORKSPACE_PATHS,
  resolveMutationPath,
} from '../../../skills/dude-engine/lib/workspace-paths.mjs';

const SLUG_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const SHA256_REVISION_RE = /^sha256:[a-f0-9]{64}$/;
const LOOPBACK_ORIGIN_RE = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):(\d{1,5})$/;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const BINARY_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const DRIVE_RE = /^[A-Za-z]:/;

const MAX_PROFILE_BYTES = 4 * 1024 * 1024;
const MAX_PACK_MANIFEST_BYTES = 262_144;
const NON_APP_SOURCE_DIRS = Object.freeze(['agents', 'skills', 'instructions', 'prompts']);
const UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true });

const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FORBIDDEN_PATH_KEYS = new Set([
  'path',
  'filePath',
  'fullPath',
  'savePath',
  'targetPath',
  'webkitRelativePath',
  'overwritePath',
  'outputPath',
  'writePath',
]);
const INVOKE_REQUIRED_KEYS = new Set(['pack', 'appId', 'appRevision']);
const INVOKE_ALLOWED_KEYS = new Set([
  'pack',
  'appId',
  'appRevision',
  'route',
  'mode',
  'input',
  'files',
]);

/**
 * Typed runtime error carrying a stable machine-readable `.code` and HTTP
 * `.status` so `canvas-server.mjs` and `needs-you.mjs` can map failures cleanly.
 */
export class PackAppsRuntimeError extends Error {
  /**
   * @param {string} code
   * @param {number} status
   * @param {string} [message]
   */
  constructor(code, status, message = code) {
    super(message);
    this.name = 'PackAppsRuntimeError';
    this.code = code;
    this.status = status;
  }
}

/**
 * @typedef {import('../../../skills/dude-engine/lib/pack-app.mjs').PackAppManifest} PackAppManifest
 * @typedef {import('../../../skills/dude-engine/lib/pack-app.mjs').PackAppRoute} PackAppRoute
 * @typedef {import('../../../skills/dude-engine/lib/pack-app.mjs').PackAppCapabilities} PackAppCapabilities
 * @typedef {import('../../../skills/dude-engine/lib/pack-app.mjs').PackAppMode} PackAppMode
 * @typedef {import('../../../skills/dude-engine/lib/pack-app.mjs').ValidatedDroppedFile} ValidatedDroppedFile
 * @typedef {import('../../../skills/dude-engine/lib/profile.mjs').Profile} Profile
 */

/**
 * @typedef {{
 *   readonly state: 'empty' | 'current' | 'partial' | 'unavailable',
 *   readonly reason: string | null,
 *   readonly message: string | null,
 * }} PackAppsCoverage
 */

/**
 * @typedef {{
 *   readonly key: string,
 *   readonly dirName: string,
 *   readonly id: string,
 *   readonly pack: string,
 *   readonly kind: 'iframe' | 'declarative',
 *   readonly name: string,
 *   readonly category: string,
 *   readonly icon: string,
 *   readonly description: string,
 *   readonly keywords: readonly string[],
 *   readonly accepts: string,
 *   readonly entry: string | null,
 *   readonly framePath: string | null,
 *   readonly surface?: string,
 *   readonly initialSurface?: readonly unknown[] | null,
 *   readonly routes: readonly PackAppRoute[],
 *   readonly capabilities: PackAppCapabilities,
 *   readonly modes: readonly PackAppMode[],
 *   readonly revision: string,
 * }} InstalledPackAppItem
 */

/**
 * @typedef {{
 *   readonly key: string,
 *   readonly dirName: string,
 *   readonly id: string,
 *   readonly pack: string,
 *   readonly path: string,
 *   readonly reason: string,
 *   readonly message: string,
 * }} InvalidPackAppDiagnostic
 */

/**
 * @typedef {{
 *   readonly coverage: PackAppsCoverage,
 *   readonly profileRevision: string,
 *   readonly items: readonly InstalledPackAppItem[],
 *   readonly invalid: readonly InvalidPackAppDiagnostic[],
 * }} InstalledPackAppsResult
 */

/**
 * @typedef {{
 *   readonly state: 'empty' | 'current' | 'unavailable',
 *   readonly reason: string | null,
 *   readonly message: string | null,
 * }} PackAppsCatalogCoverage
 */

/**
 * Read-only local discovery record for an uninstalled pack mini-app.
 * Intentionally carries NO `framePath` or `initialSurface` and can never be
 * served or invoked until explicitly installed into `.dude/metadata/profile.md`
 * + `.github/apps/`.
 * @typedef {{
 *   readonly key: string,
 *   readonly dirName: string,
 *   readonly id: string,
 *   readonly pack: string,
 *   readonly kind: 'iframe' | 'declarative',
 *   readonly name: string,
 *   readonly category: string,
 *   readonly icon: string,
 *   readonly description: string,
 *   readonly keywords: readonly string[],
 *   readonly accepts: string,
 *   readonly routes: readonly PackAppRoute[],
 *   readonly capabilities: PackAppCapabilities,
 *   readonly modes: readonly PackAppMode[],
 *   readonly revision: string,
 *   readonly packInstalled: boolean,
 *   readonly hasNonAppFiles: boolean,
 *   readonly status: 'available',
 * }} AvailablePackAppItem
 */

/**
 * @typedef {{
 *   readonly coverage: PackAppsCoverage,
 *   readonly profileRevision: string,
 *   readonly items: readonly InstalledPackAppItem[],
 *   readonly invalid: readonly InvalidPackAppDiagnostic[],
 *   readonly available: readonly AvailablePackAppItem[],
 *   readonly catalogCoverage: PackAppsCatalogCoverage,
 * }} PackAppsResult
 */

/**
 * @typedef {{
 *   readonly bytes: Buffer,
 *   readonly mime: string,
 *   readonly csp: string | null,
 * }} PackAppAssetResult
 */

/**
 * @typedef {{
 *   readonly pack: string,
 *   readonly appId: string,
 *   readonly dirName: string,
 *   readonly kind: 'iframe' | 'declarative',
 *   readonly name: string,
 *   readonly appRevision: string,
 *   readonly profileRevision: string,
 *   readonly initialSurface: readonly unknown[] | null,
 *   readonly routes: readonly PackAppRoute[],
 *   readonly mode: string | null,
 *   readonly modeLabel: string | null,
 *   readonly input: string,
 *   readonly files: readonly ValidatedDroppedFile[],
 *   readonly capabilities: PackAppCapabilities,
 * }} VerifiedPackAppInvocation
 */

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Buffer.isBuffer(value)) {
    for (const key of Object.keys(value)) {
      deepFreeze(/** @type {Record<string, unknown>} */ (value)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

/**
 * Deterministic code-point comparator independent of system locale.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareCodePoints(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** @param {Buffer} bytes @returns {string} */
function sha256Revision(bytes) {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/** @param {fs.Stats} a @param {fs.Stats} b */
function sameFileIdentity(a, b) {
  return a.dev === b.dev && a.ino === b.ino;
}

/**
 * Detect lone UTF-16 surrogates that cannot be encoded as valid UTF-8.
 * @param {string} value
 * @returns {boolean}
 */
function hasLoneSurrogate(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF) {
      if (i + 1 >= value.length) return true;
      const next = value.charCodeAt(i + 1);
      if (next < 0xDC00 || next > 0xDFFF) return true;
      i += 1;
    } else if (code >= 0xDC00 && code <= 0xDFFF) {
      return true;
    }
  }
  return false;
}

/**
 * Validate a loopback HTTP origin suitable for CSP directives without allowing
 * directive injection or non-loopback hosts.
 * @param {unknown} origin
 * @returns {string}
 */
function assertLoopbackOrigin(origin) {
  if (typeof origin !== 'string') {
    throw new PackAppsRuntimeError('invalid_input', 400, 'origin must be a loopback HTTP origin');
  }
  const match = LOOPBACK_ORIGIN_RE.exec(origin);
  if (!match) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'origin must be a loopback HTTP origin');
  }
  const port = Number(match[1]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'origin port is out of range');
  }
  return origin;
}

/**
 * Build the strict offline sandbox Content-Security-Policy for served mini-app
 * HTML documents.
 * @param {string} origin
 * @param {string} pack
 * @param {string} appId
 * @returns {string}
 */
export function buildPackAppHtmlCsp(origin, pack, appId) {
  const safeOrigin = assertLoopbackOrigin(origin);
  if (typeof pack !== 'string' || !PACK_NAME_RE.test(pack)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invalid pack name');
  }
  if (typeof appId !== 'string' || appId.length < 1 || appId.length > 64 || !SLUG_RE.test(appId)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invalid app id');
  }
  const base = `${safeOrigin}/pack-app/${pack}/${appId}/`;
  return `sandbox allow-scripts; default-src 'none'; script-src ${base} ${safeOrigin}/pack-app-bridge/bridge.mjs; style-src 'unsafe-inline' ${base}; img-src data: ${base}; font-src data: ${base}; connect-src 'none'; worker-src 'none'; frame-src 'none'; child-src 'none'; object-src 'none'; media-src 'none'; base-uri 'none'; form-action 'none'`;
}

/**
 * Safely read and parse `.dude/metadata/profile.md` without following symlinks.
 * Never touches `packs/` or any directory outside `.dude/metadata/profile.md`.
 * @param {string} root
 * @returns {{ state: 'absent', profileRevision: 'absent' }
 *   | { state: 'ok', profile: Profile, profileRevision: string }
 *   | { state: 'unreadable' | 'invalid', profileRevision: string, reason: string, message: string }}
 */
function readProfileSafely(root) {
  if (typeof root !== 'string' || !root) {
    return {
      state: 'unreadable',
      profileRevision: 'unavailable',
      reason: 'profile_unreadable',
      message: 'Workspace root is unavailable.',
    };
  }
  let profileAbs;
  try {
    profileAbs = resolveMutationPath(root, WORKSPACE_PATHS.PROFILE);
  } catch {
    return {
      state: 'unreadable',
      profileRevision: 'unavailable',
      reason: 'profile_unreadable',
      message: 'Install profile path is unsafe or inaccessible.',
    };
  }

  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = fs.openSync(profileAbs, flags);
  } catch (error) {
    const code = /** @type {NodeJS.ErrnoException} */ (error)?.code;
    if (code === 'ENOENT') {
      return { state: 'absent', profileRevision: 'absent' };
    }
    return {
      state: 'unreadable',
      profileRevision: 'unavailable',
      reason: 'profile_unreadable',
      message: 'Install profile could not be opened safely.',
    };
  }

  /** @type {Buffer} */
  let bytes;
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_PROFILE_BYTES) {
      return {
        state: 'unreadable',
        profileRevision: 'unavailable',
        reason: 'profile_unreadable',
        message: 'Install profile must be a bounded regular file.',
      };
    }
    bytes = fs.readFileSync(fd);
    if (bytes.byteLength > MAX_PROFILE_BYTES) {
      return {
        state: 'unreadable',
        profileRevision: 'unavailable',
        reason: 'profile_unreadable',
        message: 'Install profile exceeds maximum supported size.',
      };
    }
  } catch {
    return {
      state: 'unreadable',
      profileRevision: 'unavailable',
      reason: 'profile_unreadable',
      message: 'Install profile could not be read.',
    };
  } finally {
    fs.closeSync(fd);
  }

  const profileRevision = sha256Revision(bytes);
  let text;
  try {
    text = UTF8_FATAL_DECODER.decode(bytes);
  } catch {
    return {
      state: 'invalid',
      profileRevision,
      reason: 'profile_invalid',
      message: 'Install profile is not valid UTF-8.',
    };
  }

  try {
    const profile = parseProfileDocument(text);
    return { state: 'ok', profile, profileRevision };
  } catch (error) {
    return {
      state: 'invalid',
      profileRevision,
      reason: 'profile_invalid',
      message: error instanceof Error ? error.message : 'Install profile is invalid.',
    };
  }
}

/**
 * Compute the expected installed file path for a declared Dude route.
 * @param {PackAppRoute} route
 * @returns {string}
 */
function routeTargetRelPath(route) {
  return route.kind === 'skill'
    ? `.github/skills/${route.name}/SKILL.md`
    : `.github/agents/${route.name}.agent.md`;
}

/**
 * Verify a declared route target exists on disk as a regular non-symlink file
 * with no symbolic links anywhere in its ancestor chain.
 * @param {string} root
 * @param {PackAppRoute} route
 * @returns {{ ok: true } | { ok: false, targetRel: string }}
 */
function checkLiveRouteExists(root, route) {
  const targetRel = routeTargetRelPath(route);
  let targetAbs;
  try {
    targetAbs = resolveMutationPath(root, targetRel);
  } catch {
    return { ok: false, targetRel };
  }
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = fs.openSync(targetAbs, flags);
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) return { ok: false, targetRel };
    return { ok: true };
  } catch {
    return { ok: false, targetRel };
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/**
 * Map a `PackAppError` from directory validation into a safe diagnostic code
 * and message without leaking absolute host filesystem paths.
 * @param {unknown} error
 * @param {string} relPath
 * @returns {{ reason: string, message: string }}
 */
function formatAppValidationDiagnostic(error, relPath) {
  if (error instanceof PackAppError) {
    if (error.code === 'app_dir_missing') {
      return {
        reason: 'app_dir_missing',
        message: `Installed mini-app directory '${relPath}' is missing.`,
      };
    }
    return { reason: error.code, message: error.message };
  }
  return {
    reason: 'app_invalid',
    message: `Installed mini-app '${relPath}' could not be validated.`,
  };
}

/**
 * Map a `PackAppError` from `validatePackAppDirectory` into a
 * `PackAppsRuntimeError` with an HTTP status and no host-path disclosure.
 * @param {unknown} error
 * @param {string} relPath
 * @returns {PackAppsRuntimeError}
 */
function mapDirectoryError(error, relPath) {
  if (error instanceof PackAppError) {
    switch (error.code) {
      case 'app_dir_missing':
        return new PackAppsRuntimeError('not_found', 404, `Installed mini-app '${relPath}' is missing.`);
      case 'symlink_rejected':
        return new PackAppsRuntimeError('unsafe_path', 403, error.message);
      case 'asset_too_large':
      case 'manifest_too_large':
      case 'surface_too_large':
      case 'app_too_large':
        return new PackAppsRuntimeError('file_too_large', 413, error.message);
      case 'disallowed_asset_type':
        return new PackAppsRuntimeError('unsupported_file_type', 415, error.message);
      default:
        return new PackAppsRuntimeError('app_invalid', 409, error.message);
    }
  }
  return new PackAppsRuntimeError('app_invalid', 409, `Installed mini-app '${relPath}' could not be validated.`);
}

/**
 * Map a `PackAppError` from `validateDroppedFiles` into a
 * `PackAppsRuntimeError` with an HTTP status.
 * @param {unknown} error
 * @returns {PackAppsRuntimeError}
 */
function mapDroppedFileError(error) {
  if (error instanceof PackAppError) {
    switch (error.code) {
      case 'file_drop_disabled':
        return new PackAppsRuntimeError('file_drop_disabled', 403, error.message);
      case 'external_path_rejected':
        return new PackAppsRuntimeError('external_path_rejected', 400, error.message);
      case 'too_many_files':
        return new PackAppsRuntimeError('too_many_files', 400, error.message);
      case 'unsupported_file_type':
        return new PackAppsRuntimeError('unsupported_file_type', 415, error.message);
      case 'binary_content_rejected':
        return new PackAppsRuntimeError('binary_content_rejected', 415, error.message);
      case 'invalid_utf8':
        return new PackAppsRuntimeError('invalid_utf8', 400, error.message);
      case 'file_too_large':
        return new PackAppsRuntimeError('file_too_large', 413, error.message);
      default:
        return new PackAppsRuntimeError('invalid_input', 400, error.message);
    }
  }
  return new PackAppsRuntimeError('invalid_input', 400, 'dropped files validation failed');
}

/**
 * Validate a relative asset path requested from a mini-app directory.
 * Refuses `app.json`, dotfiles, traversal, backslashes, query/hash/percent
 * encodings, absolute/drive paths, excessive depth, and unallowlisted extensions.
 * @param {unknown} relativeAssetPath
 * @returns {{ normalized: string, ext: string, mime: string }}
 */
function validateRequestedAssetPath(relativeAssetPath) {
  if (typeof relativeAssetPath !== 'string'
    || relativeAssetPath.length === 0
    || relativeAssetPath.length > 512) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'asset path must be a non-empty relative path');
  }
  if (CONTROL_CHAR_RE.test(relativeAssetPath)
    || relativeAssetPath.includes('\\')
    || /[%?#:]/.test(relativeAssetPath)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'asset path contains forbidden characters');
  }
  if (relativeAssetPath.startsWith('/')
    || relativeAssetPath.endsWith('/')
    || path.posix.isAbsolute(relativeAssetPath)
    || path.win32.isAbsolute(relativeAssetPath)
    || DRIVE_RE.test(relativeAssetPath)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'asset path must be a safe relative POSIX path');
  }

  const parts = relativeAssetPath.split('/');
  if (parts.length > PACK_APP_LIMITS.maxAppDepth) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'asset path exceeds maximum directory depth');
  }
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || part.startsWith('.')) {
      throw new PackAppsRuntimeError('invalid_input', 400, 'asset path contains an unsafe or hidden segment');
    }
  }

  if (parts.length === 1 && parts[0].toLowerCase() === 'app.json') {
    throw new PackAppsRuntimeError('forbidden_asset', 403, 'raw app.json declaration cannot be served');
  }

  const ext = path.posix.extname(parts[parts.length - 1]).toLowerCase();
  if (!ext || !Object.hasOwn(PACK_APP_STATIC_MIME, ext)) {
    throw new PackAppsRuntimeError(
      'unsupported_file_type',
      415,
      `asset extension '${ext || '(none)'}' is not allowlisted`,
    );
  }

  return {
    normalized: relativeAssetPath,
    ext,
    mime: PACK_APP_STATIC_MIME[/** @type {keyof typeof PACK_APP_STATIC_MIME} */ (ext)],
  };
}

/**
 * Read a single static asset with `O_NOFOLLOW`, `nlink === 1`, bounded size,
 * and TOCTOU identity re-verification (matching `review.mjs`).
 * @param {string} root
 * @param {string} appRelPath
 * @param {string} appDirAbs
 * @param {string} relativeAssetPath
 * @returns {Buffer}
 */
function readRegularAssetNoFollow(root, appRelPath, appDirAbs, relativeAssetPath) {
  const fullRelPath = `${appRelPath}/${relativeAssetPath}`;
  let assetAbs;
  try {
    assetAbs = resolveMutationPath(root, fullRelPath);
  } catch {
    throw new PackAppsRuntimeError('unsafe_path', 403, 'asset path is unsafe');
  }
  if (!assetAbs.startsWith(`${appDirAbs}${path.sep}`)) {
    throw new PackAppsRuntimeError('unsafe_path', 403, 'asset path escapes mini-app directory');
  }

  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = fs.openSync(assetAbs, flags);
  } catch (error) {
    const code = /** @type {NodeJS.ErrnoException} */ (error)?.code;
    if (code === 'ENOENT') {
      throw new PackAppsRuntimeError('not_found', 404, 'requested mini-app asset was not found');
    }
    if (code === 'ELOOP' || code === 'EMLINK') {
      throw new PackAppsRuntimeError('unsafe_path', 403, 'mini-app asset must not be a symbolic link');
    }
    throw new PackAppsRuntimeError('unsafe_path', 403, 'mini-app asset could not be opened safely');
  }

  try {
    const before = fs.fstatSync(fd);
    if (!before.isFile()) {
      throw new PackAppsRuntimeError('unsafe_path', 403, 'mini-app asset must be a regular file');
    }
    if (before.nlink !== 1) {
      throw new PackAppsRuntimeError('unsafe_path', 403, 'mini-app asset must not have multiple hard links');
    }
    if (before.size > PACK_APP_LIMITS.maxAssetBytes) {
      throw new PackAppsRuntimeError(
        'file_too_large',
        413,
        `mini-app asset exceeds maximum size of ${PACK_APP_LIMITS.maxAssetBytes} bytes`,
      );
    }

    const buf = Buffer.alloc(before.size + 1);
    let count = 0;
    while (count < buf.length) {
      const n = fs.readSync(fd, buf, count, buf.length - count, null);
      if (!n) break;
      count += n;
    }

    const after = fs.fstatSync(fd);
    let current;
    try {
      current = fs.lstatSync(resolveMutationPath(root, fullRelPath));
    } catch {
      throw new PackAppsRuntimeError('unsafe_path', 403, 'mini-app asset changed during read');
    }

    if (count !== before.size
      || !after.isFile()
      || !current.isFile()
      || current.isSymbolicLink()
      || after.nlink !== 1
      || current.nlink !== 1
      || !sameFileIdentity(before, after)
      || !sameFileIdentity(after, current)
      || before.size !== after.size
      || current.size !== after.size
      || before.mtimeMs !== after.mtimeMs
      || before.ctimeMs !== after.ctimeMs
      || current.mtimeMs !== after.mtimeMs
      || current.ctimeMs !== after.ctimeMs) {
      throw new PackAppsRuntimeError('app_changed', 409, 'mini-app asset changed during read');
    }

    return buf.subarray(0, count);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Re-verify that `<pack>` and `.github/apps/dude-pack-<pack>-<appId>` are
 * currently recorded in `.dude/metadata/profile.md` and pass full directory
 * validation.
 * @param {string} root
 * @param {string} pack
 * @param {string} appId
 * @param {AbortSignal} [signal]
 */
function resolveInstalledPackApp(root, pack, appId, signal) {
  signal?.throwIfAborted();
  if (typeof pack !== 'string' || !PACK_NAME_RE.test(pack)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invalid pack name');
  }
  if (typeof appId !== 'string' || appId.length < 1 || appId.length > 64 || !SLUG_RE.test(appId)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invalid app id');
  }

  const profileRead = readProfileSafely(root);
  if (profileRead.state === 'absent') {
    throw new PackAppsRuntimeError('not_found', 404, `mini-app '${pack}/${appId}' is not installed`);
  }
  if (profileRead.state !== 'ok') {
    throw new PackAppsRuntimeError('unavailable', 503, profileRead.message);
  }

  const dirName = `dude-pack-${pack}-${appId}`;
  const appRelPath = `.github/apps/${dirName}`;
  const packEntry = profileRead.profile.installed[pack];
  if (!packEntry || !packEntry.files.includes(appRelPath)) {
    throw new PackAppsRuntimeError('not_found', 404, `mini-app '${pack}/${appId}' is not installed`);
  }

  signal?.throwIfAborted();
  let appDirAbs;
  try {
    appDirAbs = resolveProfileArtifact(root, appRelPath, pack);
    appDirAbs = resolveMutationPath(root, appRelPath);
  } catch {
    throw new PackAppsRuntimeError('unsafe_path', 403, `mini-app directory '${appRelPath}' is unsafe`);
  }

  let validated;
  try {
    validated = validatePackAppDirectory(appDirAbs, pack, dirName);
  } catch (error) {
    throw mapDirectoryError(error, appRelPath);
  }

  return {
    dirName,
    appRelPath,
    appDirAbs,
    profileRevision: profileRead.profileRevision,
    validated,
  };
}

/**
 * Internal helper reading installed pack mini-apps once alongside the parsed
 * profile read result so `readInstalledPackApps` and `readPackApps` share exact
 * installed discovery without duplicating profile I/O.
 * @param {string} root
 * @param {AbortSignal} [signal]
 */
function readInstalledPackAppsWithProfile(root, signal) {
  signal?.throwIfAborted();

  const profileRead = readProfileSafely(root);
  if (profileRead.state === 'absent') {
    return {
      profileRead,
      installed: {
        coverage: /** @type {PackAppsCoverage} */ ({ state: 'empty', reason: null, message: null }),
        profileRevision: 'absent',
        items: /** @type {InstalledPackAppItem[]} */ ([]),
        invalid: /** @type {InvalidPackAppDiagnostic[]} */ ([]),
      },
    };
  }
  if (profileRead.state !== 'ok') {
    return {
      profileRead,
      installed: {
        coverage: /** @type {PackAppsCoverage} */ ({
          state: 'unavailable',
          reason: profileRead.reason,
          message: profileRead.message,
        }),
        profileRevision: profileRead.profileRevision,
        items: /** @type {InstalledPackAppItem[]} */ ([]),
        invalid: /** @type {InvalidPackAppDiagnostic[]} */ ([]),
      },
    };
  }

  /** @type {InstalledPackAppItem[]} */
  const items = [];
  /** @type {InvalidPackAppDiagnostic[]} */
  const invalid = [];

  const packNames = Object.keys(profileRead.profile.installed).sort(compareCodePoints);
  for (const packName of packNames) {
    signal?.throwIfAborted();
    const entry = profileRead.profile.installed[packName];
    const appRelPaths = entry.files
      .filter((relPath) => relPath.startsWith('.github/apps/'))
      .sort(compareCodePoints);

    for (const appRelPath of appRelPaths) {
      signal?.throwIfAborted();
      const dirName = appRelPath.slice('.github/apps/'.length);
      const prefix = `dude-pack-${packName}-`;
      const appId = dirName.startsWith(prefix) ? dirName.slice(prefix.length) : dirName;
      const key = `${packName}/${appId}`;

      let appDirAbs;
      try {
        appDirAbs = resolveProfileArtifact(root, appRelPath, packName);
        appDirAbs = resolveMutationPath(root, appRelPath);
      } catch {
        invalid.push({
          key,
          dirName,
          id: appId,
          pack: packName,
          path: appRelPath,
          reason: 'unsafe_path',
          message: `Installed mini-app path '${appRelPath}' is unsafe or contains a symbolic link.`,
        });
        continue;
      }

      let validated;
      try {
        validated = validatePackAppDirectory(appDirAbs, packName, dirName);
      } catch (error) {
        const diag = formatAppValidationDiagnostic(error, appRelPath);
        invalid.push({
          key,
          dirName,
          id: appId,
          pack: packName,
          path: appRelPath,
          reason: diag.reason,
          message: diag.message,
        });
        continue;
      }

      const { manifest, revision } = validated;
      let missingRoute = null;
      for (const route of manifest.routes) {
        const routeCheck = checkLiveRouteExists(root, route);
        if (!routeCheck.ok) {
          missingRoute = { route, targetRel: routeCheck.targetRel };
          break;
        }
      }
      if (missingRoute) {
        invalid.push({
          key,
          dirName,
          id: manifest.id,
          pack: manifest.pack,
          path: appRelPath,
          reason: 'route_unavailable',
          message: `Declared ${missingRoute.route.kind} route '${missingRoute.route.name}' is not installed at '${missingRoute.targetRel}'.`,
        });
        continue;
      }

      if (manifest.kind === 'declarative') {
        items.push({
          key,
          dirName,
          id: manifest.id,
          pack: manifest.pack,
          kind: 'declarative',
          name: manifest.name,
          category: manifest.category,
          icon: manifest.icon,
          description: manifest.description,
          keywords: manifest.keywords,
          accepts: manifest.accepts,
          entry: null,
          framePath: null,
          surface: manifest.surface,
          initialSurface: validated.initialSurface,
          routes: manifest.routes,
          capabilities: manifest.capabilities,
          modes: manifest.modes ?? [],
          revision,
        });
      } else {
        const encodedEntry = manifest.entry.split('/').map(encodeURIComponent).join('/');
        items.push({
          key,
          dirName,
          id: manifest.id,
          pack: manifest.pack,
          kind: 'iframe',
          name: manifest.name,
          category: manifest.category,
          icon: manifest.icon,
          description: manifest.description,
          keywords: manifest.keywords,
          accepts: manifest.accepts,
          entry: manifest.entry,
          framePath: `/pack-app/${manifest.pack}/${manifest.id}/${encodedEntry}`,
          routes: manifest.routes,
          capabilities: manifest.capabilities,
          modes: manifest.modes ?? [],
          revision,
        });
      }
    }
  }

  items.sort((a, b) => compareCodePoints(a.pack, b.pack) || compareCodePoints(a.id, b.id));
  invalid.sort((a, b) => compareCodePoints(a.pack, b.pack) || compareCodePoints(a.dirName, b.dirName));

  /** @type {PackAppsCoverage} */
  let coverage;
  if (items.length === 0 && invalid.length === 0) {
    coverage = { state: 'empty', reason: null, message: null };
  } else if (invalid.length === 0) {
    coverage = { state: 'current', reason: null, message: null };
  } else if (items.length > 0) {
    coverage = {
      state: 'partial',
      reason: 'some_apps_invalid',
      message: `${invalid.length} installed mini-app(s) failed validation and were withheld.`,
    };
  } else {
    coverage = {
      state: 'unavailable',
      reason: 'all_apps_invalid',
      message: 'All recorded installed mini-apps failed validation.',
    };
  }

  return {
    profileRead,
    installed: {
      coverage,
      profileRevision: profileRead.profileRevision,
      items,
      invalid,
    },
  };
}

/**
 * Discover installed pack mini-apps solely from `.dude/metadata/profile.md`,
 * recorded `.github/apps/dude-pack-<pack>-<app-id>/app.json` projections, and
 * live installed `.github/{skills,agents}` routes. Never reads pack source
 * catalogs and ignores any unrecorded residue directories on disk.
 * @param {string} root
 * @param {AbortSignal} [signal]
 * @returns {InstalledPackAppsResult}
 */
export function readInstalledPackApps(root, signal) {
  return deepFreeze(readInstalledPackAppsWithProfile(root, signal).installed);
}

/**
 * Read a bounded UTF-8 regular file with `O_NOFOLLOW`, returning `null` if
 * missing, symlinked, oversized, or unreadable.
 * @param {string} absPath
 * @param {number} maxBytes
 * @returns {string | null}
 */
function readRegularUtf8NoFollow(absPath, maxBytes) {
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = fs.openSync(absPath, flags);
  } catch {
    return null;
  }
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > maxBytes) return null;
    const bytes = fs.readFileSync(fd);
    if (bytes.byteLength > maxBytes) return null;
    return UTF8_FATAL_DECODER.decode(bytes);
  } catch {
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Check whether `absPath` is an existing regular non-symlink directory.
 * @param {string} absPath
 * @returns {boolean}
 */
function isRegularDirectory(absPath) {
  try {
    const stat = fs.lstatSync(absPath);
    return !stat.isSymbolicLink() && stat.isDirectory();
  } catch {
    return false;
  }
}

/**
 * Check whether `absPath` is an existing regular non-symlink file.
 * @param {string} absPath
 * @returns {boolean}
 */
function isRegularFileNoFollow(absPath) {
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = fs.openSync(absPath, flags);
    return fs.fstatSync(fd).isFile();
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/**
 * Read top-level `name:` scalar from `pack.md` frontmatter without external
 * YAML parsing.
 * @param {string} manifestText
 * @returns {string | null}
 */
function readManifestPackName(manifestText) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(manifestText);
  if (!match) return null;
  const line = match[1].split(/\r?\n/).find((candidate) => /^name[ \t]*:/.test(candidate));
  if (!line) return null;
  const raw = line.replace(/^name[ \t]*:/, '').trim();
  if (raw.length >= 2 && ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))) {
    return raw.slice(1, -1);
  }
  return raw || null;
}

/**
 * Check whether a local pack source directory contains at least one non-app
 * installable artifact (`agents`, `skills`, `instructions`, or `prompts`).
 * @param {string} packDirAbs
 * @returns {boolean}
 */
function sourcePackHasNonAppFiles(packDirAbs) {
  for (const kind of NON_APP_SOURCE_DIRS) {
    const subAbs = path.join(packDirAbs, kind);
    if (!isRegularDirectory(subAbs)) continue;
    let entries;
    try {
      entries = fs.readdirSync(subAbs, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (kind === 'skills' ? entry.isDirectory() : entry.isFile()) return true;
    }
  }
  return false;
}

/**
 * Verify a pack-owned route target exists inside a local pack source folder
 * without following symlinks.
 * @param {string} packDirAbs
 * @param {PackAppRoute} route
 * @returns {boolean}
 */
function sourcePackHasOwnRoute(packDirAbs, route) {
  if (route.kind === 'skill') {
    const skillsDir = path.join(packDirAbs, 'skills');
    const skillDir = path.join(skillsDir, route.name);
    if (!isRegularDirectory(skillsDir) || !isRegularDirectory(skillDir)) return false;
    return isRegularFileNoFollow(path.join(skillDir, 'SKILL.md'));
  }
  const agentsDir = path.join(packDirAbs, 'agents');
  if (!isRegularDirectory(agentsDir)) return false;
  return isRegularFileNoFollow(path.join(agentsDir, `${route.name}.agent.md`));
}

/**
 * Inspect one readable local pack source directory for valid uninstalled
 * mini-apps and append them to `available`. Zero network fetches, zero writes,
 * and strict symlink safety.
 * @param {string} packDirAbs
 * @param {string} packName
 * @param {{
 *   packInstalled: boolean,
 *   hasNonAppFiles: boolean | null,
 *   signal?: AbortSignal,
 *   installedKeys: Set<string>,
 *   seenAvailableKeys: Set<string>,
 *   available: AvailablePackAppItem[],
 * }} ctx
 */
function collectLocalPackApps(packDirAbs, packName, ctx) {
  ctx.signal?.throwIfAborted();
  if (!isRegularDirectory(packDirAbs)) return;
  const manifestText = readRegularUtf8NoFollow(path.join(packDirAbs, 'pack.md'), MAX_PACK_MANIFEST_BYTES);
  if (manifestText === null) return;

  const declaredName = readManifestPackName(manifestText);
  if (declaredName && declaredName !== packName) return;

  /** @type {string[]} */
  let declaredApps;
  try {
    declaredApps = parsePackApps(manifestText);
  } catch {
    return;
  }
  if (declaredApps.length === 0) return;

  const appsDirAbs = path.join(packDirAbs, 'apps');
  if (!isRegularDirectory(appsDirAbs)) return;

  const hasNonAppFiles = ctx.hasNonAppFiles === null
    ? sourcePackHasNonAppFiles(packDirAbs)
    : ctx.hasNonAppFiles;
  const ownPrefix = `dude-pack-${packName}-`;

  for (const dirName of [...declaredApps].sort(compareCodePoints)) {
    ctx.signal?.throwIfAborted();
    if (!dirName.startsWith(ownPrefix) || dirName.includes('/') || dirName.includes('\\')) continue;
    const slug = dirName.slice(ownPrefix.length);
    if (!SLUG_RE.test(slug)) continue;

    const appDirAbs = path.join(appsDirAbs, dirName);
    if (!isRegularDirectory(appDirAbs)) continue;

    let validated;
    try {
      validated = validatePackAppDirectory(appDirAbs, packName, dirName);
    } catch {
      continue;
    }

    let routesValid = true;
    for (const route of validated.manifest.routes) {
      if (!route.name.startsWith(ownPrefix)) continue;
      if (!sourcePackHasOwnRoute(packDirAbs, route)) {
        routesValid = false;
        break;
      }
    }
    if (!routesValid) continue;

    const { manifest, revision } = validated;
    const key = `${manifest.pack}/${manifest.id}`;
    if (ctx.installedKeys.has(key) || ctx.seenAvailableKeys.has(key)) continue;
    ctx.seenAvailableKeys.add(key);

    ctx.available.push({
      key,
      dirName,
      id: manifest.id,
      pack: manifest.pack,
      kind: manifest.kind,
      name: manifest.name,
      category: manifest.category,
      icon: manifest.icon,
      description: manifest.description,
      keywords: manifest.keywords,
      accepts: manifest.accepts,
      routes: manifest.routes,
      capabilities: manifest.capabilities,
      modes: manifest.modes ?? [],
      revision,
      packInstalled: ctx.packInstalled,
      hasNonAppFiles,
      status: 'available',
    });
  }
}

/**
 * Resolve a safe local pack source directory for an already-installed pack
 * whose mini-app is not installed. Custom local sources check single-pack
 * layout first and then catalog layout; built-in packs check the local catalog
 * folder first and then a readable local `entry.source.location`. Never makes
 * network requests or reads external catalogs for custom remote packs.
 * @param {string} root
 * @param {string} packName
 * @param {import('../../../skills/dude-engine/lib/profile.mjs').ProfileEntry} entry
 * @param {string | null} localCatalogDir
 * @returns {string | null}
 */
function resolveInstalledLocalPackDir(root, packName, entry, localCatalogDir) {
  if (entry.source.custom === true) {
    if (entry.source.type !== 'local' || !path.isAbsolute(entry.source.location)) return null;
    if (!isRegularDirectory(entry.source.location)) return null;
    if (isRegularFileNoFollow(path.join(entry.source.location, 'pack.md'))) {
      return entry.source.location;
    }
    const nested = path.join(entry.source.location, packName);
    if (isRegularDirectory(nested) && isRegularFileNoFollow(path.join(nested, 'pack.md'))) {
      return nested;
    }
    return null;
  }

  if (localCatalogDir) {
    const inCatalog = path.join(localCatalogDir, packName);
    if (isRegularDirectory(inCatalog) && isRegularFileNoFollow(path.join(inCatalog, 'pack.md'))) {
      return inCatalog;
    }
  }

  if (entry.source.type === 'local' && typeof entry.source.location === 'string' && entry.source.location) {
    let baseDir = null;
    if (path.isAbsolute(entry.source.location)) {
      baseDir = entry.source.location;
    } else {
      try {
        baseDir = resolveMutationPath(root, entry.source.location);
      } catch {
        baseDir = null;
      }
    }
    if (baseDir && isRegularDirectory(baseDir)) {
      const candidate = path.join(baseDir, packName);
      if (isRegularDirectory(candidate) && isRegularFileNoFollow(path.join(candidate, 'pack.md'))) {
        return candidate;
      }
    }
  }

  return null;
}

/**
 * Discover installed pack mini-apps plus read-only locally available
 * uninstalled pack mini-apps from safe local sources:
 *   (a) local sources/catalog for installed packs whose apps are excluded, and
 *   (b) uninstalled packs in the project's local catalog folder.
 *
 * Makes zero network fetches, spawns zero child processes, never breaks
 * installed discovery when local catalog configuration is unreadable, and
 * returns `available: []` cleanly when no local source exists. Uninstalled
 * available items carry NO `framePath` and remain strictly unservable and
 * uninvocable via `readPackAppAsset` and `verifyPackAppInvocation`.
 * @param {string} root
 * @param {AbortSignal} [signal]
 * @returns {PackAppsResult}
 */
export function readPackApps(root, signal) {
  signal?.throwIfAborted();
  const { profileRead, installed } = readInstalledPackAppsWithProfile(root, signal);

  if (profileRead.state !== 'ok' && profileRead.state !== 'absent') {
    return deepFreeze({
      ...installed,
      available: [],
      catalogCoverage: { state: 'empty', reason: null, message: null },
    });
  }

  const installedKeys = new Set([
    ...installed.items.map((item) => item.key),
    ...installed.invalid.map((item) => item.key),
  ]);
  /** @type {Set<string>} */
  const seenAvailableKeys = new Set();
  /** @type {AvailablePackAppItem[]} */
  const available = [];

  /** @type {string | null} */
  let localCatalogDir = null;
  /** @type {PackAppsCatalogCoverage} */
  let catalogCoverage = { state: 'empty', reason: null, message: null };
  try {
    const packsPath = readProjectPacksPath(root);
    const candidateDir = resolvePackCatalog(root, packsPath);
    let stat = null;
    try {
      stat = fs.lstatSync(candidateDir);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error)?.code !== 'ENOENT') {
        catalogCoverage = {
          state: 'unavailable',
          reason: 'catalog_unavailable',
          message: 'Local pack catalog could not be inspected safely.',
        };
      }
    }
    if (stat) {
      if (stat.isSymbolicLink() || !stat.isDirectory()) {
        catalogCoverage = {
          state: 'unavailable',
          reason: 'catalog_unavailable',
          message: 'Local pack catalog must be a non-symlink directory.',
        };
      } else {
        localCatalogDir = candidateDir;
      }
    }
  } catch (error) {
    catalogCoverage = {
      state: 'unavailable',
      reason: 'catalog_unavailable',
      message: error instanceof Error ? error.message : 'Local pack catalog configuration could not be read.',
    };
  }

  // (a) Already-installed packs whose mini-app is not currently installed.
  if (profileRead.state === 'ok') {
    const packNames = Object.keys(profileRead.profile.installed).sort(compareCodePoints);
    for (const packName of packNames) {
      signal?.throwIfAborted();
      const entry = profileRead.profile.installed[packName];
      if (entry.files.some((relPath) => relPath.startsWith('.github/apps/'))) continue;
      const packDirAbs = resolveInstalledLocalPackDir(root, packName, entry, localCatalogDir);
      if (!packDirAbs) continue;
      collectLocalPackApps(packDirAbs, packName, {
        packInstalled: true,
        hasNonAppFiles: entry.files.some((relPath) => !relPath.startsWith('.github/apps/')),
        signal,
        installedKeys,
        seenAvailableKeys,
        available,
      });
    }
  }

  // (b) Uninstalled packs in the project's local catalog folder.
  if (localCatalogDir) {
    let entries = [];
    try {
      entries = fs.readdirSync(localCatalogDir, { withFileTypes: true });
    } catch {
      catalogCoverage = {
        state: 'unavailable',
        reason: 'catalog_unavailable',
        message: 'Local pack catalog could not be listed safely.',
      };
    }
    const sortedNames = entries
      .filter((entry) => !entry.isSymbolicLink() && entry.isDirectory() && PACK_NAME_RE.test(entry.name))
      .map((entry) => entry.name)
      .sort(compareCodePoints);
    for (const packName of sortedNames) {
      signal?.throwIfAborted();
      if (profileRead.state === 'ok' && Object.hasOwn(profileRead.profile.installed, packName)) continue;
      collectLocalPackApps(path.join(localCatalogDir, packName), packName, {
        packInstalled: false,
        hasNonAppFiles: null,
        signal,
        installedKeys,
        seenAvailableKeys,
        available,
      });
    }
  }

  available.sort((a, b) => compareCodePoints(a.pack, b.pack) || compareCodePoints(a.id, b.id));

  if (catalogCoverage.state !== 'unavailable') {
    catalogCoverage = available.length > 0
      ? { state: 'current', reason: null, message: null }
      : { state: 'empty', reason: null, message: null };
  }

  return deepFreeze({
    ...installed,
    available,
    catalogCoverage,
  });
}

/**
 * Safely read a static asset from a currently installed and valid pack mini-app
 * directory, returning `{ bytes, mime, csp }` with a strict offline sandbox CSP
 * for HTML documents.
 * @param {string} root
 * @param {string} pack
 * @param {string} appId
 * @param {string} relativeAssetPath
 * @param {string} origin
 * @param {AbortSignal} [signal]
 * @returns {PackAppAssetResult}
 */
export function readPackAppAsset(root, pack, appId, relativeAssetPath, origin, signal) {
  signal?.throwIfAborted();
  const safeOrigin = assertLoopbackOrigin(origin);
  if (typeof pack !== 'string' || !PACK_NAME_RE.test(pack)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invalid pack name');
  }
  if (typeof appId !== 'string' || appId.length < 1 || appId.length > 64 || !SLUG_RE.test(appId)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invalid app id');
  }

  const assetInfo = validateRequestedAssetPath(relativeAssetPath);
  const installed = resolveInstalledPackApp(root, pack, appId, signal);

  if (installed.validated.manifest.kind === 'declarative') {
    throw new PackAppsRuntimeError(
      'forbidden_asset',
      403,
      'declarative mini-apps do not serve iframe assets',
    );
  }

  if (!installed.validated.files.includes(assetInfo.normalized)) {
    throw new PackAppsRuntimeError('not_found', 404, 'requested mini-app asset was not found');
  }

  signal?.throwIfAborted();
  const bytes = readRegularAssetNoFollow(
    root,
    installed.appRelPath,
    installed.appDirAbs,
    assetInfo.normalized,
  );

  const csp = assetInfo.ext === '.html' || assetInfo.ext === '.htm'
    ? buildPackAppHtmlCsp(safeOrigin, pack, appId)
    : null;

  return Object.freeze({
    bytes,
    mime: assetInfo.mime,
    csp,
  });
}

/**
 * Validate a closed mini-app route invocation payload against live profile
 * authority, `app.json` revision, declared capabilities, declared & installed
 * routes, declared modes, bounded text input, and server-side file-drop rules.
 * Returns a frozen verified invocation record for `needs-you.mjs`.
 * @param {string} root
 * @param {unknown} rawBody
 * @returns {VerifiedPackAppInvocation}
 */
export function verifyPackAppInvocation(root, rawBody) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invocation body must be a plain object');
  }
  const proto = Object.getPrototypeOf(rawBody);
  if (proto !== Object.prototype && proto !== null) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invocation body must be a plain object');
  }

  const ownKeys = Object.getOwnPropertyNames(rawBody);
  for (const key of ownKeys) {
    if (FORBIDDEN_JSON_KEYS.has(key)) {
      throw new PackAppsRuntimeError('invalid_input', 400, `invocation body must not contain forbidden key '${key}'`);
    }
    if (FORBIDDEN_PATH_KEYS.has(key)) {
      throw new PackAppsRuntimeError('external_path_rejected', 400, `invocation body must not supply path field '${key}'`);
    }
  }
  for (const key of ownKeys) {
    if (!INVOKE_ALLOWED_KEYS.has(key)) {
      throw new PackAppsRuntimeError('invalid_input', 400, `invocation body contains unexpected field '${key}'`);
    }
  }

  const body = /** @type {Record<string, unknown>} */ (rawBody);
  for (const key of INVOKE_REQUIRED_KEYS) {
    if (!Object.hasOwn(body, key)) {
      throw new PackAppsRuntimeError('invalid_input', 400, `invocation body is missing required field '${key}'`);
    }
  }

  if (typeof body.pack !== 'string' || !PACK_NAME_RE.test(body.pack)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invocation pack is invalid');
  }
  if (typeof body.appId !== 'string' || body.appId.length < 1 || body.appId.length > 64 || !SLUG_RE.test(body.appId)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invocation appId is invalid');
  }
  if (typeof body.appRevision !== 'string' || !SHA256_REVISION_RE.test(body.appRevision)) {
    throw new PackAppsRuntimeError('invalid_input', 400, 'invocation appRevision must be a sha256 revision');
  }

  const installed = resolveInstalledPackApp(root, body.pack, body.appId);
  const { manifest, revision } = installed.validated;

  if (revision !== body.appRevision) {
    throw new PackAppsRuntimeError(
      'app_changed',
      409,
      'mini-app declaration or assets changed; reload before invoking',
    );
  }

  if (manifest.capabilities.invokeRoutes !== true) {
    throw new PackAppsRuntimeError(
      'invoke_disabled',
      403,
      `mini-app '${manifest.pack}/${manifest.id}' does not permit route invocation`,
    );
  }

  /** @type {readonly PackAppRoute[]} */
  let selectedRoutes;
  if (Object.hasOwn(body, 'route') && body.route !== undefined) {
    let validRoute;
    try {
      validRoute = validatePackAppRoute(body.route, manifest.pack);
    } catch (error) {
      if (error instanceof PackAppError && error.code === 'foreign_route') {
        throw new PackAppsRuntimeError('foreign_route', 403, error.message);
      }
      throw new PackAppsRuntimeError(
        'invalid_input',
        400,
        error instanceof Error ? error.message : 'invalid route',
      );
    }
    const matchedRoute = manifest.routes.find(
      (declared) => declared.kind === validRoute.kind && declared.name === validRoute.name,
    );
    if (!matchedRoute) {
      throw new PackAppsRuntimeError(
        'undeclared_route',
        403,
        `route '${validRoute.kind}:${validRoute.name}' is not declared by mini-app '${manifest.pack}/${manifest.id}'`,
      );
    }
    selectedRoutes = [matchedRoute];
  } else {
    selectedRoutes = manifest.routes;
  }

  for (const route of selectedRoutes) {
    const check = checkLiveRouteExists(root, route);
    if (!check.ok) {
      throw new PackAppsRuntimeError(
        'route_unavailable',
        409,
        `declared ${route.kind} route '${route.name}' is not installed`,
      );
    }
  }

  /** @type {PackAppMode | null} */
  let matchedMode = null;
  if (Object.hasOwn(body, 'mode') && body.mode !== undefined) {
    if (typeof body.mode !== 'string' || body.mode.length === 0) {
      throw new PackAppsRuntimeError('invalid_input', 400, 'invocation mode must be a non-empty string');
    }
    if (!manifest.modes || manifest.modes.length === 0) {
      throw new PackAppsRuntimeError(
        'invalid_input',
        400,
        `mini-app '${manifest.pack}/${manifest.id}' does not declare modes`,
      );
    }
    const found = manifest.modes.find((m) => m.id === body.mode);
    if (!found) {
      throw new PackAppsRuntimeError(
        'invalid_input',
        400,
        `mode '${body.mode}' is not declared by mini-app '${manifest.pack}/${manifest.id}'`,
      );
    }
    matchedMode = found;
  }

  let normalizedInput = '';
  if (Object.hasOwn(body, 'input') && body.input !== undefined) {
    if (typeof body.input !== 'string') {
      throw new PackAppsRuntimeError('invalid_input', 400, 'invocation input must be a string');
    }
    if (hasLoneSurrogate(body.input)) {
      throw new PackAppsRuntimeError('invalid_utf8', 400, 'invocation input must be valid UTF-8');
    }
    if (BINARY_CONTROL_RE.test(body.input)) {
      throw new PackAppsRuntimeError('invalid_input', 400, 'invocation input must not contain NUL or binary control bytes');
    }
    const inputBytes = Buffer.byteLength(body.input, 'utf8');
    if (inputBytes > PACK_APP_LIMITS.maxInputTextBytes) {
      throw new PackAppsRuntimeError(
        'payload_too_large',
        413,
        `invocation input exceeds maximum size of ${PACK_APP_LIMITS.maxInputTextBytes} bytes`,
      );
    }
    normalizedInput = body.input;
  }

  let validatedFiles;
  try {
    validatedFiles = validateDroppedFiles(body.files, manifest.capabilities.fileDrop);
  } catch (error) {
    throw mapDroppedFileError(error);
  }

  return deepFreeze({
    pack: manifest.pack,
    appId: manifest.id,
    dirName: installed.dirName,
    kind: manifest.kind,
    name: manifest.name,
    appRevision: revision,
    profileRevision: installed.profileRevision,
    initialSurface: installed.validated.initialSurface,
    routes: [...selectedRoutes],
    mode: matchedMode ? matchedMode.id : null,
    modeLabel: matchedMode ? matchedMode.label : null,
    input: normalizedInput,
    files: validatedFiles,
    capabilities: manifest.capabilities,
  });
}
