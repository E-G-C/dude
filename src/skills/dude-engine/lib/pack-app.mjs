// @ts-check
/**
 * Shared pure contract for optional Dude capability-pack mini-apps.
 *
 * Defines the closed `app.json` v1 schema, single-pack route ownership rules,
 * safe no-symlink app directory hygiene & deterministic revision hashing, and
 * server-side plain-text file-drop validation. Zero external runtime
 * dependencies (`node:*` built-ins only).
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { PACK_NAME_RE } from './profile.mjs';

const A2UI_MODULE_URL = new URL('../../../extensions/dude/lib/a2ui.mjs', import.meta.url);
const MINI_APP_CATALOG_MODULE_URL = new URL('../../../extensions/dude/lib/mini-app-catalog.mjs', import.meta.url);

/**
 * @type {{
 *   A2uiError: typeof import('../../../extensions/dude/lib/a2ui.mjs').A2uiError,
 *   parseA2uiMessages: typeof import('../../../extensions/dude/lib/a2ui.mjs').parseA2uiMessages,
 *   createMiniAppA2uiRegistry: typeof import('../../../extensions/dude/lib/mini-app-catalog.mjs').createMiniAppA2uiRegistry,
 *   validateMiniAppSurfaceCapabilities: typeof import('../../../extensions/dude/lib/mini-app-catalog.mjs').validateMiniAppSurfaceCapabilities,
 * } | null}
 */
let surfaceValidators = null;
if (fs.existsSync(A2UI_MODULE_URL) && fs.existsSync(MINI_APP_CATALOG_MODULE_URL)) {
  const [a2uiModule, miniAppCatalogModule] = await Promise.all([
    import(A2UI_MODULE_URL.href),
    import(MINI_APP_CATALOG_MODULE_URL.href),
  ]);
  surfaceValidators = {
    A2uiError: a2uiModule.A2uiError,
    parseA2uiMessages: a2uiModule.parseA2uiMessages,
    createMiniAppA2uiRegistry: miniAppCatalogModule.createMiniAppA2uiRegistry,
    validateMiniAppSurfaceCapabilities: miniAppCatalogModule.validateMiniAppSurfaceCapabilities,
  };
}

/**
 * Typed contract validation error carrying a stable machine-readable `.code`.
 */
export class PackAppError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'PackAppError';
    this.code = code;
  }
}

/**
 * Hard non-overridable runtime limits for pack mini-apps and file drops.
 */
export const PACK_APP_LIMITS = Object.freeze({
  maxManifestBytes: 16_384,
  maxAssetBytes: 4_194_304,
  maxAppTotalBytes: 16_777_216,
  maxAppFiles: 128,
  maxAppDepth: 8,
  maxDropFileBytes: 262_144,
  maxDropFiles: 4,
  maxInputTextBytes: 8_192,
  maxInvokeBodyBytes: 327_680,
});

/** Closed allowlist of launcher icon tokens. */
export const PACK_APP_ICONS = Object.freeze([
  'pen',
  'eye',
  'palette',
  'pack',
  'tag',
  'link',
  'book',
  'file',
  'code',
  'wrench',
  'sparkles',
]);

/** Closed allowlist of non-destructive output intent tokens. */
export const PACK_APP_OUTPUTS = Object.freeze([
  'copy',
  'diff',
  'download',
]);

/** Closed allowlist of pack mini-app kinds (`iframe` is default when omitted). */
export const PACK_APP_KINDS = Object.freeze([
  'iframe',
  'declarative',
]);

/**
 * Closed global allowlist of plain UTF-8 text file-drop extensions and their
 * permitted media types. Binary/archive formats (e.g. `.docx`) are excluded.
 */
export const PACK_APP_FILE_DROP_ALLOWLIST = Object.freeze({
  '.md': Object.freeze(['text/markdown', 'text/plain']),
  '.markdown': Object.freeze(['text/markdown', 'text/plain']),
  '.txt': Object.freeze(['text/plain']),
  '.json': Object.freeze(['application/json', 'text/plain']),
  '.yml': Object.freeze(['text/yaml', 'application/x-yaml', 'text/plain']),
  '.yaml': Object.freeze(['text/yaml', 'application/x-yaml', 'text/plain']),
  '.csv': Object.freeze(['text/csv', 'text/plain']),
  '.css': Object.freeze(['text/css', 'text/plain']),
  '.html': Object.freeze(['text/html', 'text/plain']),
  '.xml': Object.freeze(['application/xml', 'text/xml', 'text/plain']),
});

/**
 * Closed static web asset allowlist and Content-Type map for mini-app
 * directories and sandboxed asset serving.
 */
export const PACK_APP_STATIC_MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
});

const SLUG_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const DRIVE_RE = /^[A-Za-z]:/;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const BINARY_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FORBIDDEN_DROP_PATH_KEYS = new Set([
  'path',
  'filePath',
  'fullPath',
  'savePath',
  'targetPath',
  'webkitRelativePath',
]);

const MANIFEST_REQUIRED_KEYS = new Set([
  'schemaVersion',
  'id',
  'pack',
  'name',
  'category',
  'icon',
  'description',
  'keywords',
  'accepts',
  'routes',
  'capabilities',
]);
const MANIFEST_ALLOWED_KEYS = new Set([
  ...MANIFEST_REQUIRED_KEYS,
  'kind',
  'entry',
  'surface',
  'modes',
]);
const DECLARATIVE_DISALLOWED_EXTENSIONS = new Set(['.html', '.htm', '.js', '.mjs', '.css']);
const MAX_DECLARATIVE_SURFACE_BYTES = 256 * 1024;
const ROUTE_KEYS = new Set(['kind', 'name']);
const CAPABILITIES_REQUIRED_KEYS = new Set(['invokeRoutes', 'output']);
const CAPABILITIES_ALLOWED_KEYS = new Set(['invokeRoutes', 'output', 'fileDrop']);
const FILE_DROP_REQUIRED_KEYS = new Set(['extensions', 'mimeTypes']);
const FILE_DROP_ALLOWED_KEYS = new Set(['extensions', 'mimeTypes', 'maxBytes', 'maxFiles']);
const MODE_KEYS = new Set(['id', 'label', 'description']);
const DROPPED_FILE_ALLOWED_KEYS = new Set(['name', 'mimeType', 'content']);

const UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true });

/**
 * @typedef {{ readonly kind: 'skill' | 'agent', readonly name: string }} PackAppRoute
 * @typedef {{
 *   readonly extensions: readonly string[],
 *   readonly mimeTypes: readonly string[],
 *   readonly maxBytes?: number,
 *   readonly maxFiles?: number,
 * }} PackAppFileDropCapability
 * @typedef {{
 *   readonly invokeRoutes: boolean,
 *   readonly output: readonly ('copy' | 'diff' | 'download')[],
 *   readonly fileDrop?: PackAppFileDropCapability,
 * }} PackAppCapabilities
 * @typedef {{ readonly id: string, readonly label: string, readonly description: string }} PackAppMode
 * @typedef {{
 *   readonly schemaVersion: 1,
 *   readonly kind: 'iframe',
 *   readonly id: string,
 *   readonly pack: string,
 *   readonly name: string,
 *   readonly category: string,
 *   readonly icon: string,
 *   readonly description: string,
 *   readonly keywords: readonly string[],
 *   readonly accepts: string,
 *   readonly entry: string,
 *   readonly routes: readonly PackAppRoute[],
 *   readonly capabilities: PackAppCapabilities,
 *   readonly modes?: readonly PackAppMode[],
 * }} IframePackAppManifest
 * @typedef {{
 *   readonly schemaVersion: 1,
 *   readonly kind: 'declarative',
 *   readonly id: string,
 *   readonly pack: string,
 *   readonly name: string,
 *   readonly category: string,
 *   readonly icon: string,
 *   readonly description: string,
 *   readonly keywords: readonly string[],
 *   readonly accepts: string,
 *   readonly surface: string,
 *   readonly routes: readonly PackAppRoute[],
 *   readonly capabilities: PackAppCapabilities,
 *   readonly modes?: readonly PackAppMode[],
 * }} DeclarativePackAppManifest
 * @typedef {IframePackAppManifest | DeclarativePackAppManifest} PackAppManifest
 * @typedef {{
 *   readonly name: string,
 *   readonly extension: string,
 *   readonly mimeType: string,
 *   readonly byteLength: number,
 *   readonly sha256: string,
 *   readonly content: string,
 * }} ValidatedDroppedFile
 */

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      deepFreeze(/** @type {Record<string, unknown>} */ (value)[key]);
    }
    Object.freeze(value);
  }
  return value;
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
 * Assert `value` is a plain object without prototype-pollution keys.
 * @param {unknown} value
 * @param {string} label
 * @param {string} [code]
 * @returns {Record<string, unknown>}
 */
function assertPlainObject(value, label, code = 'invalid_manifest') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new PackAppError(code, `${label} must be a plain object`);
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    throw new PackAppError(code, `${label} must be a plain object`);
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_JSON_KEYS.has(key)) {
      throw new PackAppError('forbidden_key', `${label} must not contain forbidden key '${key}'`);
    }
  }
  return /** @type {Record<string, unknown>} */ (value);
}

/**
 * Enforce closed object keys (required + optional allowlist).
 * @param {Record<string, unknown>} obj
 * @param {ReadonlySet<string>} required
 * @param {ReadonlySet<string>} allowed
 * @param {string} label
 * @param {string} [code]
 */
function assertClosedKeys(obj, required, allowed, label, code = 'invalid_manifest') {
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (!allowed.has(key)) {
      throw new PackAppError(code, `${label} contains unknown key '${key}'`);
    }
  }
  for (const key of required) {
    if (!Object.hasOwn(obj, key)) {
      throw new PackAppError(code, `${label} is missing required field '${key}'`);
    }
  }
}

/**
 * Validate a bounded single-line string without control characters.
 * @param {unknown} value
 * @param {string} label
 * @param {number} minLen
 * @param {number} maxLen
 * @returns {string}
 */
function assertSingleLineString(value, label, minLen, maxLen) {
  if (typeof value !== 'string') {
    throw new PackAppError('invalid_manifest', `${label} must be a string`);
  }
  if (value.length < minLen || value.length > maxLen) {
    throw new PackAppError('invalid_manifest', `${label} must be between ${minLen} and ${maxLen} characters`);
  }
  if (CONTROL_CHAR_RE.test(value)) {
    throw new PackAppError('invalid_manifest', `${label} must not contain control characters or line breaks`);
  }
  if (value.trim().length === 0) {
    throw new PackAppError('invalid_manifest', `${label} must not be blank`);
  }
  return value;
}

/**
 * Validate a relative POSIX path inside the mini-app directory for `entry` or `surface`.
 * @param {unknown} value
 * @param {'entry' | 'surface'} fieldName
 * @param {'.html' | '.json'} requiredExt
 * @returns {string}
 */
function validateRelativeAppFilePath(value, fieldName, requiredExt) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256) {
    throw new PackAppError('invalid_manifest', `app.json ${fieldName} must be a non-empty relative POSIX path`);
  }
  if (CONTROL_CHAR_RE.test(value) || value.includes('\\') || /[%?#:]/.test(value)) {
    throw new PackAppError('invalid_manifest', `app.json ${fieldName} '${value}' contains forbidden characters`);
  }
  if (value.startsWith('/') || path.posix.isAbsolute(value) || path.win32.isAbsolute(value) || DRIVE_RE.test(value)) {
    throw new PackAppError('invalid_manifest', `app.json ${fieldName} '${value}' must be a relative path`);
  }
  const parts = value.split('/');
  if (parts.length > PACK_APP_LIMITS.maxAppDepth) {
    throw new PackAppError('invalid_manifest', `app.json ${fieldName} '${value}' exceeds max directory depth (${PACK_APP_LIMITS.maxAppDepth})`);
  }
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || part.startsWith('.')) {
      throw new PackAppError('invalid_manifest', `app.json ${fieldName} '${value}' contains an unsafe or hidden path segment`);
    }
  }
  if (!value.endsWith(requiredExt)) {
    throw new PackAppError('invalid_manifest', `app.json ${fieldName} '${value}' must end with '${requiredExt}'`);
  }
  if (fieldName === 'surface' && value.toLowerCase() === 'app.json') {
    throw new PackAppError('invalid_manifest', `app.json surface '${value}' must not reference app.json`);
  }
  return value;
}

/**
 * Validate a relative POSIX entry HTML path inside the mini-app directory.
 * @param {unknown} value
 * @returns {string}
 */
function validateEntryPath(value) {
  return validateRelativeAppFilePath(value, 'entry', '.html');
}

/**
 * Validate a relative POSIX declarative A2UI surface JSON path inside the mini-app directory.
 * @param {unknown} value
 * @returns {string}
 */
function validateSurfacePath(value) {
  return validateRelativeAppFilePath(value, 'surface', '.json');
}

/**
 * Validate a single Dude routing target owned by `packName` or by core Dude.
 * Rejects foreign `dude-pack-<other>-*` routes, `dude-local-*` routes,
 * project-tier names, and malformed slugs.
 * @param {unknown} route
 * @param {string} packName
 * @returns {PackAppRoute}
 */
export function validatePackAppRoute(route, packName) {
  if (typeof packName !== 'string' || !PACK_NAME_RE.test(packName)) {
    throw new PackAppError('invalid_pack_name', `invalid owning pack name '${String(packName)}'`);
  }
  const obj = assertPlainObject(route, 'route', 'invalid_route');
  assertClosedKeys(obj, ROUTE_KEYS, ROUTE_KEYS, 'route', 'invalid_route');

  const { kind, name } = obj;
  if (kind !== 'skill' && kind !== 'agent') {
    throw new PackAppError('invalid_route', `route.kind must be 'skill' or 'agent'`);
  }
  if (typeof name !== 'string' || name.length === 0 || name.length > 128 || CONTROL_CHAR_RE.test(name)) {
    throw new PackAppError('invalid_route', 'route.name must be a non-empty valid identifier');
  }

  // Core coordinator agent (`dude`) is valid only for agent routes.
  if (name === 'dude') {
    if (kind !== 'agent') {
      throw new PackAppError('invalid_route', `route 'dude' is only valid for kind 'agent'`);
    }
    return Object.freeze({ kind, name });
  }

  // Project-local customizations are never addressable by portable pack apps.
  if (name === 'dude-local' || name.startsWith('dude-local-')) {
    throw new PackAppError('foreign_route', `route '${name}' targets a project-local namespace, which pack mini-apps cannot address`);
  }

  // Pack-scoped routes MUST belong strictly to this owning pack.
  if (name === 'dude-pack' || name.startsWith('dude-pack-')) {
    const ownPrefix = `dude-pack-${packName}-`;
    if (!name.startsWith(ownPrefix)) {
      throw new PackAppError('foreign_route', `route '${name}' does not belong to owning pack '${packName}'`);
    }
    const slug = name.slice(ownPrefix.length);
    if (!SLUG_RE.test(slug)) {
      throw new PackAppError('invalid_route', `route '${name}' has an invalid pack route slug`);
    }
    return Object.freeze({ kind, name });
  }

  // Core Dude routes (`dude-<slug>` excluding `dude-pack-*` and `dude-local-*`).
  if (name.startsWith('dude-')) {
    const slug = name.slice('dude-'.length);
    if (!SLUG_RE.test(slug)) {
      throw new PackAppError('invalid_route', `route '${name}' has an invalid core route slug`);
    }
    return Object.freeze({ kind, name });
  }

  throw new PackAppError('invalid_route', `route '${name}' is outside core Dude and pack '${packName}' namespaces`);
}

/**
 * Validate `capabilities.fileDrop`.
 * @param {unknown} raw
 * @returns {PackAppFileDropCapability}
 */
function validateFileDropCapability(raw) {
  const obj = assertPlainObject(raw, 'capabilities.fileDrop');
  assertClosedKeys(obj, FILE_DROP_REQUIRED_KEYS, FILE_DROP_ALLOWED_KEYS, 'capabilities.fileDrop');

  if (!Array.isArray(obj.extensions) || obj.extensions.length === 0) {
    throw new PackAppError('invalid_manifest', 'capabilities.fileDrop.extensions must be a non-empty array');
  }
  /** @type {string[]} */
  const extensions = [];
  const seenExt = new Set();
  const allowedMimes = new Set();
  for (const ext of obj.extensions) {
    if (typeof ext !== 'string' || !Object.hasOwn(PACK_APP_FILE_DROP_ALLOWLIST, ext)) {
      throw new PackAppError('invalid_manifest', `capabilities.fileDrop.extensions contains unsupported extension '${String(ext)}'`);
    }
    if (seenExt.has(ext)) {
      throw new PackAppError('invalid_manifest', `capabilities.fileDrop.extensions contains duplicate '${ext}'`);
    }
    seenExt.add(ext);
    extensions.push(ext);
    for (const mime of PACK_APP_FILE_DROP_ALLOWLIST[/** @type {keyof typeof PACK_APP_FILE_DROP_ALLOWLIST} */ (ext)]) {
      allowedMimes.add(mime);
    }
  }

  if (!Array.isArray(obj.mimeTypes) || obj.mimeTypes.length === 0) {
    throw new PackAppError('invalid_manifest', 'capabilities.fileDrop.mimeTypes must be a non-empty array');
  }
  /** @type {string[]} */
  const mimeTypes = [];
  const seenMime = new Set();
  for (const mime of obj.mimeTypes) {
    if (typeof mime !== 'string' || !allowedMimes.has(mime)) {
      throw new PackAppError('invalid_manifest', `capabilities.fileDrop.mimeTypes contains disallowed media type '${String(mime)}'`);
    }
    if (seenMime.has(mime)) {
      throw new PackAppError('invalid_manifest', `capabilities.fileDrop.mimeTypes contains duplicate '${mime}'`);
    }
    seenMime.add(mime);
    mimeTypes.push(mime);
  }

  /** @type {{ extensions: string[], mimeTypes: string[], maxBytes?: number, maxFiles?: number }} */
  const result = { extensions, mimeTypes };
  if (Object.hasOwn(obj, 'maxBytes')) {
    if (typeof obj.maxBytes !== 'number' || !Number.isInteger(obj.maxBytes)
      || obj.maxBytes < 1 || obj.maxBytes > PACK_APP_LIMITS.maxDropFileBytes) {
      throw new PackAppError(
        'invalid_manifest',
        `capabilities.fileDrop.maxBytes must be an integer between 1 and ${PACK_APP_LIMITS.maxDropFileBytes}`,
      );
    }
    result.maxBytes = obj.maxBytes;
  }
  if (Object.hasOwn(obj, 'maxFiles')) {
    if (typeof obj.maxFiles !== 'number' || !Number.isInteger(obj.maxFiles)
      || obj.maxFiles < 1 || obj.maxFiles > PACK_APP_LIMITS.maxDropFiles) {
      throw new PackAppError(
        'invalid_manifest',
        `capabilities.fileDrop.maxFiles must be an integer between 1 and ${PACK_APP_LIMITS.maxDropFiles}`,
      );
    }
    result.maxFiles = obj.maxFiles;
  }
  return result;
}

/**
 * Parse and strictly validate an `app.json` v1 manifest.
 * @param {Buffer | Uint8Array | string} bytes
 * @param {{ expectedPack: string, expectedId: string }} options
 * @returns {PackAppManifest}
 */
export function parsePackAppManifest(bytes, options) {
  if (!options || typeof options !== 'object') {
    throw new PackAppError('invalid_manifest', 'parsePackAppManifest requires { expectedPack, expectedId }');
  }
  const { expectedPack, expectedId } = options;
  if (typeof expectedPack !== 'string' || !PACK_NAME_RE.test(expectedPack)) {
    throw new PackAppError('invalid_pack_name', `invalid expectedPack '${String(expectedPack)}'`);
  }
  if (typeof expectedId !== 'string' || expectedId.length < 1 || expectedId.length > 64 || !SLUG_RE.test(expectedId)) {
    throw new PackAppError('invalid_manifest', `invalid expectedId '${String(expectedId)}'`);
  }

  let text;
  if (Buffer.isBuffer(bytes) || bytes instanceof Uint8Array) {
    if (bytes.byteLength > PACK_APP_LIMITS.maxManifestBytes) {
      throw new PackAppError(
        'manifest_too_large',
        `app.json exceeds max size of ${PACK_APP_LIMITS.maxManifestBytes} bytes (${bytes.byteLength} bytes)`,
      );
    }
    try {
      text = UTF8_FATAL_DECODER.decode(bytes);
    } catch {
      throw new PackAppError('invalid_utf8', 'app.json must be valid UTF-8');
    }
  } else if (typeof bytes === 'string') {
    if (hasLoneSurrogate(bytes)) {
      throw new PackAppError('invalid_utf8', 'app.json must be valid UTF-8');
    }
    const byteLength = Buffer.byteLength(bytes, 'utf8');
    if (byteLength > PACK_APP_LIMITS.maxManifestBytes) {
      throw new PackAppError(
        'manifest_too_large',
        `app.json exceeds max size of ${PACK_APP_LIMITS.maxManifestBytes} bytes (${byteLength} bytes)`,
      );
    }
    text = bytes;
  } else {
    throw new PackAppError('invalid_manifest', 'app.json input must be a Buffer, Uint8Array, or string');
  }

  let parsed;
  try {
    parsed = JSON.parse(text, (key, value) => {
      if (FORBIDDEN_JSON_KEYS.has(key)) {
        throw new PackAppError('forbidden_key', `app.json must not contain forbidden key '${key}'`);
      }
      return value;
    });
  } catch (error) {
    if (error instanceof PackAppError) throw error;
    throw new PackAppError('invalid_json', `app.json is malformed JSON: ${error instanceof Error ? error.message : String(error)}`);
  }

  const raw = assertPlainObject(parsed, 'app.json');
  assertClosedKeys(raw, MANIFEST_REQUIRED_KEYS, MANIFEST_ALLOWED_KEYS, 'app.json');

  if (raw.schemaVersion !== 1) {
    throw new PackAppError('invalid_manifest', 'app.json schemaVersion must be literal integer 1');
  }

  if (typeof raw.id !== 'string' || raw.id.length < 1 || raw.id.length > 64 || !SLUG_RE.test(raw.id)) {
    throw new PackAppError('invalid_manifest', `app.json id '${String(raw.id)}' must match lowercase slug pattern (1..64 chars)`);
  }
  if (raw.id !== expectedId) {
    throw new PackAppError('id_mismatch', `app.json id '${raw.id}' does not match expected app id '${expectedId}'`);
  }

  if (typeof raw.pack !== 'string' || !PACK_NAME_RE.test(raw.pack)) {
    throw new PackAppError('invalid_pack_name', `app.json pack '${String(raw.pack)}' must be a single valid pack name`);
  }
  if (raw.pack !== expectedPack) {
    throw new PackAppError('pack_mismatch', `app.json pack '${raw.pack}' does not match owning pack '${expectedPack}'`);
  }

  const name = assertSingleLineString(raw.name, 'app.json name', 1, 80);
  const category = assertSingleLineString(raw.category, 'app.json category', 1, 40);

  if (typeof raw.icon !== 'string' || !PACK_APP_ICONS.includes(raw.icon)) {
    throw new PackAppError('invalid_manifest', `app.json icon '${String(raw.icon)}' is not in the allowed icon enum`);
  }
  const icon = raw.icon;

  const description = assertSingleLineString(raw.description, 'app.json description', 1, 280);

  if (!Array.isArray(raw.keywords) || raw.keywords.length > 20) {
    throw new PackAppError('invalid_manifest', 'app.json keywords must be an array of 0..20 strings');
  }
  /** @type {string[]} */
  const keywords = [];
  const seenKeywords = new Set();
  for (let i = 0; i < raw.keywords.length; i += 1) {
    const kw = assertSingleLineString(raw.keywords[i], `app.json keywords[${i}]`, 1, 40);
    if (seenKeywords.has(kw)) {
      throw new PackAppError('invalid_manifest', `app.json keywords contains duplicate '${kw}'`);
    }
    seenKeywords.add(kw);
    keywords.push(kw);
  }

  /** @type {'iframe' | 'declarative'} */
  let kind = 'iframe';
  if (Object.hasOwn(raw, 'kind')) {
    if (typeof raw.kind !== 'string' || !PACK_APP_KINDS.includes(raw.kind)) {
      throw new PackAppError('invalid_manifest', `app.json kind '${String(raw.kind)}' must be 'iframe' or 'declarative'`);
    }
    kind = /** @type {'iframe' | 'declarative'} */ (raw.kind);
  }

  const accepts = assertSingleLineString(raw.accepts, 'app.json accepts', 1, 160);

  /** @type {string | undefined} */
  let entry;
  /** @type {string | undefined} */
  let surface;
  if (kind === 'iframe') {
    if (Object.hasOwn(raw, 'surface')) {
      throw new PackAppError('invalid_manifest', "app.json kind 'iframe' must not declare 'surface'");
    }
    if (!Object.hasOwn(raw, 'entry')) {
      throw new PackAppError('invalid_manifest', "app.json is missing required field 'entry'");
    }
    entry = validateEntryPath(raw.entry);
  } else {
    if (Object.hasOwn(raw, 'entry')) {
      throw new PackAppError('invalid_manifest', "app.json kind 'declarative' must not declare 'entry'");
    }
    if (!Object.hasOwn(raw, 'surface')) {
      throw new PackAppError('invalid_manifest', "app.json kind 'declarative' is missing required field 'surface'");
    }
    surface = validateSurfacePath(raw.surface);
  }

  if (!Array.isArray(raw.routes) || raw.routes.length < 1 || raw.routes.length > 8) {
    throw new PackAppError('invalid_manifest', 'app.json routes must be a non-empty array of 1..8 entries');
  }
  /** @type {PackAppRoute[]} */
  const routes = [];
  const seenRoutes = new Set();
  for (const rawRoute of raw.routes) {
    const validRoute = validatePackAppRoute(rawRoute, raw.pack);
    const routeKey = `${validRoute.kind}:${validRoute.name}`;
    if (seenRoutes.has(routeKey)) {
      throw new PackAppError('invalid_manifest', `app.json routes contains duplicate route '${routeKey}'`);
    }
    seenRoutes.add(routeKey);
    routes.push(validRoute);
  }

  const rawCaps = assertPlainObject(raw.capabilities, 'app.json capabilities');
  assertClosedKeys(rawCaps, CAPABILITIES_REQUIRED_KEYS, CAPABILITIES_ALLOWED_KEYS, 'app.json capabilities');
  if (typeof rawCaps.invokeRoutes !== 'boolean') {
    throw new PackAppError('invalid_manifest', 'app.json capabilities.invokeRoutes must be a boolean');
  }
  if (!Array.isArray(rawCaps.output)) {
    throw new PackAppError('invalid_manifest', 'app.json capabilities.output must be an array');
  }
  /** @type {('copy' | 'diff' | 'download')[]} */
  const output = [];
  const seenOutput = new Set();
  for (const item of rawCaps.output) {
    if (typeof item !== 'string' || !PACK_APP_OUTPUTS.includes(item)) {
      throw new PackAppError('invalid_manifest', `app.json capabilities.output contains unsupported output '${String(item)}'`);
    }
    if (seenOutput.has(item)) {
      throw new PackAppError('invalid_manifest', `app.json capabilities.output contains duplicate '${item}'`);
    }
    seenOutput.add(item);
    output.push(/** @type {'copy' | 'diff' | 'download'} */ (item));
  }

  /** @type {{ invokeRoutes: boolean, output: ('copy' | 'diff' | 'download')[], fileDrop?: PackAppFileDropCapability }} */
  const capabilities = {
    invokeRoutes: rawCaps.invokeRoutes,
    output,
  };
  if (Object.hasOwn(rawCaps, 'fileDrop')) {
    capabilities.fileDrop = validateFileDropCapability(rawCaps.fileDrop);
  }

  /** @type {PackAppMode[] | undefined} */
  let modes;
  if (Object.hasOwn(raw, 'modes')) {
    if (!Array.isArray(raw.modes) || raw.modes.length < 1 || raw.modes.length > 8) {
      throw new PackAppError('invalid_manifest', 'app.json modes must be a non-empty array of 1..8 entries');
    }
    modes = [];
    const seenModeIds = new Set();
    for (let i = 0; i < raw.modes.length; i += 1) {
      const modeObj = assertPlainObject(raw.modes[i], `app.json modes[${i}]`);
      assertClosedKeys(modeObj, MODE_KEYS, MODE_KEYS, `app.json modes[${i}]`);
      if (typeof modeObj.id !== 'string' || modeObj.id.length < 1 || modeObj.id.length > 64 || !SLUG_RE.test(modeObj.id)) {
        throw new PackAppError('invalid_manifest', `app.json modes[${i}].id must match lowercase slug pattern (1..64 chars)`);
      }
      if (seenModeIds.has(modeObj.id)) {
        throw new PackAppError('invalid_manifest', `app.json modes contains duplicate mode id '${modeObj.id}'`);
      }
      seenModeIds.add(modeObj.id);
      const label = assertSingleLineString(modeObj.label, `app.json modes[${i}].label`, 1, 60);
      const modeDesc = assertSingleLineString(modeObj.description, `app.json modes[${i}].description`, 1, 200);
      modes.push({ id: modeObj.id, label, description: modeDesc });
    }
  }

  /** @type {PackAppManifest} */
  const manifest = kind === 'declarative'
    ? {
      schemaVersion: 1,
      kind: 'declarative',
      id: raw.id,
      pack: raw.pack,
      name,
      category,
      icon,
      description,
      keywords,
      accepts,
      surface: /** @type {string} */ (surface),
      routes,
      capabilities,
      ...(modes ? { modes } : {}),
    }
    : {
      schemaVersion: 1,
      kind: 'iframe',
      id: raw.id,
      pack: raw.pack,
      name,
      category,
      icon,
      description,
      keywords,
      accepts,
      entry: /** @type {string} */ (entry),
      routes,
      capabilities,
      ...(modes ? { modes } : {}),
    };
  return deepFreeze(manifest);
}

/**
 * Read a regular non-symlink file safely with bounded size checking.
 * @param {string} absPath
 * @param {string} relPath
 * @param {number} maxFileBytes
 * @param {number} remainingTotalBytes
 * @returns {Buffer}
 */
function readRegularFileNoFollow(absPath, relPath, maxFileBytes, remainingTotalBytes) {
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = fs.openSync(absPath, flags);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && (error.code === 'ELOOP' || error.code === 'EMLINK')) {
      throw new PackAppError('symlink_rejected', `pack app entry '${relPath}' must not be a symbolic link`);
    }
    throw error;
  }
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) {
      throw new PackAppError('unsupported_entry_type', `pack app entry '${relPath}' must be a regular file`);
    }
    if (stat.size > maxFileBytes) {
      const code = relPath === 'app.json' ? 'manifest_too_large' : 'asset_too_large';
      throw new PackAppError(code, `pack app file '${relPath}' exceeds maximum size of ${maxFileBytes} bytes`);
    }
    if (stat.size > remainingTotalBytes) {
      throw new PackAppError(
        'app_too_large',
        `pack app directory exceeds maximum total size of ${PACK_APP_LIMITS.maxAppTotalBytes} bytes`,
      );
    }
    const bytes = fs.readFileSync(fd);
    if (bytes.byteLength > maxFileBytes) {
      const code = relPath === 'app.json' ? 'manifest_too_large' : 'asset_too_large';
      throw new PackAppError(code, `pack app file '${relPath}' exceeds maximum size of ${maxFileBytes} bytes`);
    }
    if (bytes.byteLength > remainingTotalBytes) {
      throw new PackAppError(
        'app_too_large',
        `pack app directory exceeds maximum total size of ${PACK_APP_LIMITS.maxAppTotalBytes} bytes`,
      );
    }
    return bytes;
  } finally {
    fs.closeSync(fd);
  }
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

/**
 * Parse and statically validate a declarative mini-app's A2UI v1.0 `surface` JSON
 * file against the Basic Catalog + `dude:mini-app` catalog, offline exclusions,
 * and manifest capability alignment.
 * @param {Buffer} surfaceBytes
 * @param {DeclarativePackAppManifest} manifest
 * @returns {readonly unknown[]}
 */
function validateDeclarativeSurfaceBytes(surfaceBytes, manifest) {
  if (!surfaceValidators) {
    throw new PackAppError(
      'surface_validator_unavailable',
      `pack app surface '${manifest.surface}' cannot be validated without extensions/dude/lib/a2ui.mjs and extensions/dude/lib/mini-app-catalog.mjs`,
    );
  }
  if (surfaceBytes.byteLength > MAX_DECLARATIVE_SURFACE_BYTES) {
    throw new PackAppError(
      'surface_too_large',
      `pack app surface '${manifest.surface}' exceeds maximum size of ${MAX_DECLARATIVE_SURFACE_BYTES} bytes`,
    );
  }
  let text;
  try {
    text = UTF8_FATAL_DECODER.decode(surfaceBytes);
  } catch {
    throw new PackAppError('invalid_utf8', `pack app surface '${manifest.surface}' must be valid UTF-8`);
  }
  let parsed;
  try {
    parsed = JSON.parse(text, (key, value) => {
      if (FORBIDDEN_JSON_KEYS.has(key)) {
        throw new PackAppError('forbidden_key', `pack app surface '${manifest.surface}' must not contain forbidden key '${key}'`);
      }
      return value;
    });
  } catch (error) {
    if (error instanceof PackAppError) throw error;
    throw new PackAppError(
      'invalid_surface',
      `pack app surface '${manifest.surface}' is malformed JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const registry = surfaceValidators.createMiniAppA2uiRegistry();
  let parsedMessages;
  try {
    parsedMessages = surfaceValidators.parseA2uiMessages(parsed, {
      registry,
      allowPartialDegradation: false,
      allowIncomplete: false,
      maxPayloadBytes: MAX_DECLARATIVE_SURFACE_BYTES,
      maxStringBytes: MAX_DECLARATIVE_SURFACE_BYTES,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const code = error instanceof surfaceValidators.A2uiError && error.code === 'unsafe_key'
      ? 'forbidden_key'
      : error instanceof surfaceValidators.A2uiError && error.code === 'payload_too_large'
        ? 'surface_too_large'
        : 'invalid_surface';
    throw new PackAppError(code, `pack app surface '${manifest.surface}' is invalid: ${detail}`);
  }

  const expectedSurfaceId = `${manifest.pack}:${manifest.id}`;
  const surfaceIds = Object.keys(parsedMessages.surfacesById);
  if (
    parsedMessages.deletedSurfaceIds.length > 0
    || parsedMessages.pendingSurfaceIds.length > 0
    || surfaceIds.length !== 1
    || surfaceIds[0] !== expectedSurfaceId
  ) {
    throw new PackAppError(
      'invalid_surface',
      `pack app surface '${manifest.surface}' must define exactly one active surface '${expectedSurfaceId}' with a root component`,
    );
  }

  const surfaceObj = parsedMessages.surfacesById[expectedSurfaceId];
  if (!surfaceObj || surfaceObj.rootId !== 'root' || !Object.hasOwn(surfaceObj.componentsById, 'root')) {
    throw new PackAppError(
      'invalid_surface',
      `pack app surface '${manifest.surface}' must contain a canonical 'root' component`,
    );
  }

  try {
    surfaceValidators.validateMiniAppSurfaceCapabilities(surfaceObj, manifest.capabilities);
  } catch (error) {
    throw new PackAppError(
      'invalid_surface',
      `pack app surface '${manifest.surface}' failed capability validation: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const messagesArray = Array.isArray(parsed)
    ? parsed
    : /** @type {{ messages: unknown[] }} */ (parsed).messages;
  return deepFreeze(messagesArray);
}

/**
 * Walk and validate a pack mini-app directory without following symlinks.
 * Parses `app.json`, verifies `entry` (for `kind: "iframe"`) or `surface` (for
 * `kind: "declarative"`, rejecting `.html`/`.htm`/`.js`/`.mjs`/`.css` assets
 * and statically validating A2UI 1.0 + `dude:mini-app` capabilities), enforces
 * file/depth/size/extension hygiene, and computes a deterministic SHA-256
 * revision over all sorted relative paths and bytes.
 * @param {string} appDirAbs
 * @param {string} expectedPack
 * @param {string} expectedDirName
 * @returns {Readonly<{
 *   manifest: PackAppManifest,
 *   revision: string,
 *   files: readonly string[],
 *   totalBytes: number,
 *   initialSurface: readonly unknown[] | null,
 * }>}
 */
export function validatePackAppDirectory(appDirAbs, expectedPack, expectedDirName) {
  if (typeof appDirAbs !== 'string' || !appDirAbs) {
    throw new PackAppError('invalid_app_dir', 'appDirAbs must be a non-empty path');
  }
  if (typeof expectedPack !== 'string' || !PACK_NAME_RE.test(expectedPack)) {
    throw new PackAppError('invalid_pack_name', `invalid expectedPack '${String(expectedPack)}'`);
  }
  const expectedPrefix = `dude-pack-${expectedPack}-`;
  if (typeof expectedDirName !== 'string' || !expectedDirName.startsWith(expectedPrefix)) {
    throw new PackAppError(
      'invalid_dir_name',
      `pack app directory name '${String(expectedDirName)}' must start with '${expectedPrefix}'`,
    );
  }
  const expectedId = expectedDirName.slice(expectedPrefix.length);
  if (expectedId.length < 1 || expectedId.length > 64 || !SLUG_RE.test(expectedId)) {
    throw new PackAppError(
      'invalid_dir_name',
      `pack app directory name '${expectedDirName}' has an invalid app id slug '${expectedId}'`,
    );
  }

  let rootStat;
  try {
    rootStat = fs.lstatSync(appDirAbs);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      throw new PackAppError('app_dir_missing', `pack app directory does not exist: ${appDirAbs}`);
    }
    throw error;
  }
  if (rootStat.isSymbolicLink()) {
    throw new PackAppError('symlink_rejected', `pack app directory '${expectedDirName}' must not be a symbolic link`);
  }
  if (!rootStat.isDirectory()) {
    throw new PackAppError('invalid_app_dir', `pack app path '${expectedDirName}' must be a directory`);
  }

  /** @type {Map<string, Buffer>} */
  const fileMap = new Map();
  let totalBytes = 0;

  /**
   * @param {string} dirAbs
   * @param {string} relPrefix
   * @param {number} depth
   */
  const walk = (dirAbs, relPrefix, depth) => {
    const names = fs.readdirSync(dirAbs).sort(compareCodePoints);
    for (const name of names) {
      if (name.startsWith('.')) {
        throw new PackAppError(
          'hidden_entry_rejected',
          `pack app directory '${expectedDirName}' must not contain hidden entry '${relPrefix ? `${relPrefix}/${name}` : name}'`,
        );
      }
      if (name.includes('/') || name.includes('\\') || CONTROL_CHAR_RE.test(name)) {
        throw new PackAppError(
          'invalid_entry_name',
          `pack app directory '${expectedDirName}' contains unsafe entry name '${name}'`,
        );
      }

      const relPath = relPrefix ? `${relPrefix}/${name}` : name;
      const nextDepth = depth + 1;
      const entryAbs = path.join(dirAbs, name);
      const stat = fs.lstatSync(entryAbs);

      if (stat.isSymbolicLink()) {
        throw new PackAppError('symlink_rejected', `pack app entry '${relPath}' must not be a symbolic link`);
      }
      if (nextDepth > PACK_APP_LIMITS.maxAppDepth) {
        throw new PackAppError(
          'app_depth_exceeded',
          `pack app entry '${relPath}' exceeds maximum directory depth of ${PACK_APP_LIMITS.maxAppDepth}`,
        );
      }

      if (stat.isDirectory()) {
        walk(entryAbs, relPath, nextDepth);
        continue;
      }

      if (!stat.isFile()) {
        throw new PackAppError(
          'unsupported_entry_type',
          `pack app entry '${relPath}' must be a regular file or directory`,
        );
      }

      if (fileMap.size + 1 > PACK_APP_LIMITS.maxAppFiles) {
        throw new PackAppError(
          'app_file_count_exceeded',
          `pack app directory '${expectedDirName}' exceeds maximum of ${PACK_APP_LIMITS.maxAppFiles} files`,
        );
      }

      const ext = path.posix.extname(name).toLowerCase();
      if (!ext || !Object.hasOwn(PACK_APP_STATIC_MIME, ext)) {
        throw new PackAppError(
          'disallowed_asset_type',
          `pack app file '${relPath}' has unallowlisted extension '${ext || '(none)'}'`,
        );
      }

      const perFileLimit = relPath === 'app.json'
        ? PACK_APP_LIMITS.maxManifestBytes
        : PACK_APP_LIMITS.maxAssetBytes;
      if (stat.size > perFileLimit) {
        const code = relPath === 'app.json' ? 'manifest_too_large' : 'asset_too_large';
        throw new PackAppError(code, `pack app file '${relPath}' exceeds maximum size of ${perFileLimit} bytes`);
      }
      const remainingTotal = PACK_APP_LIMITS.maxAppTotalBytes - totalBytes;
      if (stat.size > remainingTotal) {
        throw new PackAppError(
          'app_too_large',
          `pack app directory '${expectedDirName}' exceeds maximum total size of ${PACK_APP_LIMITS.maxAppTotalBytes} bytes`,
        );
      }

      const bytes = readRegularFileNoFollow(entryAbs, relPath, perFileLimit, remainingTotal);
      totalBytes += bytes.byteLength;
      fileMap.set(relPath, bytes);
    }
  };

  walk(appDirAbs, '', 0);

  const manifestBytes = fileMap.get('app.json');
  if (!manifestBytes) {
    throw new PackAppError('missing_manifest', `pack app directory '${expectedDirName}' is missing app.json`);
  }

  const manifest = parsePackAppManifest(manifestBytes, { expectedPack, expectedId });
  const sortedFiles = [...fileMap.keys()].sort(compareCodePoints);

  /** @type {readonly unknown[] | null} */
  let initialSurface = null;
  if (manifest.kind === 'declarative') {
    for (const relPath of sortedFiles) {
      const ext = path.posix.extname(relPath).toLowerCase();
      if (DECLARATIVE_DISALLOWED_EXTENSIONS.has(ext)) {
        throw new PackAppError(
          'disallowed_asset_type',
          `declarative pack app '${expectedDirName}' must not contain '${relPath}' (${ext} files are forbidden in declarative mini-apps)`,
        );
      }
    }
    const surfaceBytes = fileMap.get(manifest.surface);
    if (!surfaceBytes) {
      throw new PackAppError(
        'missing_surface',
        `pack app surface '${manifest.surface}' does not exist as a regular file inside '${expectedDirName}'`,
      );
    }
    initialSurface = validateDeclarativeSurfaceBytes(surfaceBytes, manifest);
  } else if (!fileMap.has(manifest.entry)) {
    throw new PackAppError(
      'missing_entry',
      `pack app entry '${manifest.entry}' does not exist as a regular file inside '${expectedDirName}'`,
    );
  }

  const hash = crypto.createHash('sha256');
  for (const relPath of sortedFiles) {
    const pathBytes = Buffer.from(relPath, 'utf8');
    const contentBytes = /** @type {Buffer} */ (fileMap.get(relPath));
    hash.update(String(pathBytes.byteLength));
    hash.update(':');
    hash.update(pathBytes);
    hash.update('\0');
    hash.update(String(contentBytes.byteLength));
    hash.update(':');
    hash.update(contentBytes);
    hash.update('\0');
  }
  const revision = `sha256:${hash.digest('hex')}`;

  return Object.freeze({
    manifest,
    revision,
    files: Object.freeze(sortedFiles),
    totalBytes,
    initialSurface,
  });
}

/**
 * Normalize a dropped-file MIME type, accepting only an optional `charset=utf-8`
 * parameter and returning the canonical lowercase base media type.
 * @param {string} rawMime
 * @returns {string | null}
 */
function normalizeDroppedMimeType(rawMime) {
  const parts = rawMime.split(';').map((part) => part.trim());
  const base = (parts[0] || '').toLowerCase();
  if (!base) return null;
  for (let i = 1; i < parts.length; i += 1) {
    if (!/^charset\s*=\s*"?utf-8"?$/i.test(parts[i])) return null;
  }
  return base;
}

/**
 * Server-side validation for plain-text dropped files. Enforces both hard
 * non-overridable runtime ceilings and the mini-app's declared `fileDrop`
 * capability limits, returning deeply frozen read-only copies with SHA-256
 * digests and zero host path references.
 * @param {unknown} files
 * @param {PackAppFileDropCapability | null | undefined} fileDropCapability
 * @returns {readonly ValidatedDroppedFile[]}
 */
export function validateDroppedFiles(files, fileDropCapability) {
  if (files === undefined) return Object.freeze([]);
  if (!Array.isArray(files)) {
    throw new PackAppError('invalid_input', 'dropped files must be an array');
  }
  if (files.length === 0) return Object.freeze([]);

  if (!fileDropCapability) {
    throw new PackAppError('file_drop_disabled', 'this mini-app does not declare fileDrop capability');
  }

  // Defensively validate and clamp capability ceilings so callers cannot bypass
  // hard runtime limits even if passing a hand-constructed capability object.
  const capObj = assertPlainObject(fileDropCapability, 'fileDropCapability', 'invalid_input');
  if (!Array.isArray(capObj.extensions) || capObj.extensions.length === 0
    || !Array.isArray(capObj.mimeTypes) || capObj.mimeTypes.length === 0) {
    throw new PackAppError('invalid_input', 'invalid fileDrop capability configuration');
  }

  const declaredExtensions = new Set();
  for (const ext of capObj.extensions) {
    if (typeof ext === 'string' && Object.hasOwn(PACK_APP_FILE_DROP_ALLOWLIST, ext)) {
      declaredExtensions.add(ext);
    }
  }
  const declaredMimes = new Set();
  for (const mime of capObj.mimeTypes) {
    if (typeof mime === 'string') declaredMimes.add(mime.toLowerCase());
  }

  let requestedMaxFiles = 1;
  if (capObj.maxFiles !== undefined) {
    if (typeof capObj.maxFiles !== 'number' || !Number.isInteger(capObj.maxFiles) || capObj.maxFiles < 1) {
      throw new PackAppError('invalid_input', 'invalid fileDrop.maxFiles configuration');
    }
    requestedMaxFiles = capObj.maxFiles;
  }
  const effectiveMaxFiles = Math.min(requestedMaxFiles, PACK_APP_LIMITS.maxDropFiles);

  let requestedMaxBytes = PACK_APP_LIMITS.maxDropFileBytes;
  if (capObj.maxBytes !== undefined) {
    if (typeof capObj.maxBytes !== 'number' || !Number.isInteger(capObj.maxBytes) || capObj.maxBytes < 1) {
      throw new PackAppError('invalid_input', 'invalid fileDrop.maxBytes configuration');
    }
    requestedMaxBytes = capObj.maxBytes;
  }
  const effectiveMaxBytes = Math.min(requestedMaxBytes, PACK_APP_LIMITS.maxDropFileBytes);

  if (files.length > effectiveMaxFiles) {
    throw new PackAppError(
      'too_many_files',
      `at most ${effectiveMaxFiles} dropped file(s) allowed (received ${files.length})`,
    );
  }

  /** @type {ValidatedDroppedFile[]} */
  const result = [];
  let totalBytes = 0;

  for (let i = 0; i < files.length; i += 1) {
    const rawFile = files[i];
    if (!rawFile || typeof rawFile !== 'object' || Array.isArray(rawFile)) {
      throw new PackAppError('invalid_input', `dropped file at index ${i} must be a plain object`);
    }
    const proto = Object.getPrototypeOf(rawFile);
    if (proto !== Object.prototype && proto !== null) {
      throw new PackAppError('invalid_input', `dropped file at index ${i} must be a plain object`);
    }

    const ownKeys = Object.getOwnPropertyNames(rawFile);
    for (const key of ownKeys) {
      if (FORBIDDEN_JSON_KEYS.has(key)) {
        throw new PackAppError('invalid_input', `dropped file must not contain forbidden key '${key}'`);
      }
      if (FORBIDDEN_DROP_PATH_KEYS.has(key)) {
        throw new PackAppError('external_path_rejected', `dropped file must not supply path field '${key}'`);
      }
    }
    for (const key of ownKeys) {
      if (!DROPPED_FILE_ALLOWED_KEYS.has(key)) {
        throw new PackAppError('invalid_input', `dropped file contains unexpected field '${key}'`);
      }
    }

    const item = /** @type {Record<string, unknown>} */ (rawFile);

    // Basename validation: reject path separators, traversal, drive colons,
    // NUL/control characters, leading dots, whitespace-padded names, and >128 chars.
    if (typeof item.name !== 'string' || item.name.length === 0) {
      throw new PackAppError('invalid_input', 'dropped file name must be a non-empty string');
    }
    const name = item.name;
    if (name.includes('/') || name.includes('\\') || name.includes('..') || name.includes(':')) {
      throw new PackAppError('external_path_rejected', `dropped file name '${name}' must be a plain basename without paths`);
    }
    if (name.length > 128 || name.startsWith('.') || CONTROL_CHAR_RE.test(name) || name.trim() !== name || name.trim().length === 0) {
      throw new PackAppError('invalid_input', 'dropped file name is invalid');
    }

    const extension = path.posix.extname(name).toLowerCase();
    if (!extension || !Object.hasOwn(PACK_APP_FILE_DROP_ALLOWLIST, extension) || !declaredExtensions.has(extension)) {
      throw new PackAppError('unsupported_file_type', `file extension '${extension || '(none)'}' is not allowed`);
    }

    if (typeof item.mimeType !== 'string') {
      throw new PackAppError('invalid_input', 'dropped file mimeType must be a string');
    }
    const normalizedMime = normalizeDroppedMimeType(item.mimeType);
    const allowlistedMimes = PACK_APP_FILE_DROP_ALLOWLIST[/** @type {keyof typeof PACK_APP_FILE_DROP_ALLOWLIST} */ (extension)];
    if (!normalizedMime || !allowlistedMimes.includes(normalizedMime) || !declaredMimes.has(normalizedMime)) {
      throw new PackAppError('unsupported_file_type', `media type '${item.mimeType}' is not allowed for '${extension}'`);
    }

    const rawContent = item.content;
    /** @type {Buffer} */
    let bytes;
    /** @type {string} */
    let text;
    if (Buffer.isBuffer(rawContent) || rawContent instanceof Uint8Array) {
      if (rawContent.byteLength > effectiveMaxBytes || totalBytes + rawContent.byteLength > effectiveMaxBytes) {
        throw new PackAppError(
          'file_too_large',
          `dropped file content exceeds maximum size of ${effectiveMaxBytes} bytes`,
        );
      }
      try {
        text = UTF8_FATAL_DECODER.decode(rawContent);
      } catch {
        throw new PackAppError('invalid_utf8', `dropped file '${name}' is not valid UTF-8`);
      }
      bytes = Buffer.from(rawContent);
    } else if (typeof rawContent === 'string') {
      if (rawContent.length > effectiveMaxBytes) {
        throw new PackAppError(
          'file_too_large',
          `dropped file '${name}' exceeds maximum size of ${effectiveMaxBytes} bytes`,
        );
      }
      if (hasLoneSurrogate(rawContent)) {
        throw new PackAppError('invalid_utf8', `dropped file '${name}' is not valid UTF-8`);
      }
      bytes = Buffer.from(rawContent, 'utf8');
      if (bytes.byteLength > effectiveMaxBytes || totalBytes + bytes.byteLength > effectiveMaxBytes) {
        throw new PackAppError(
          'file_too_large',
          `dropped file content exceeds maximum size of ${effectiveMaxBytes} bytes`,
        );
      }
      text = rawContent;
    } else {
      throw new PackAppError('invalid_input', 'dropped file content must be a UTF-8 string or byte buffer');
    }

    if (BINARY_CONTROL_RE.test(text)) {
      throw new PackAppError('binary_content_rejected', `dropped file '${name}' contains NUL or binary control bytes`);
    }

    totalBytes += bytes.byteLength;
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');

    result.push(Object.freeze({
      name,
      extension,
      mimeType: normalizedMime,
      byteLength: bytes.byteLength,
      sha256,
      content: text,
    }));
  }

  return Object.freeze(result);
}
