// @ts-check
/**
 * Shared, pure browser+Node `dude:mini-app` A2UI v1.0 domain catalog protocol
 * for Dude.
 *
 * Intentionally imports ONLY `./a2ui.mjs` with zero host built-ins, zero
 * dynamic regex compilation, zero host-runtime SDKs, and zero app-specific
 * logic so the exact same module runs on the server and inside the esbuild
 * Canvas browser bundle without schema drift or polyfills.
 */

import {
  A2UI_EXCLUDED_COMPONENTS,
  A2UI_EXCLUDED_FUNCTIONS,
  A2UI_LIMITS,
  A2uiError,
  createA2uiRegistry,
  getA2uiPath,
  isA2uiFunctionCall,
  isA2uiPathBinding,
  parsePointer,
} from './a2ui.mjs';

export const DUDE_MINI_APP_CATALOG_ID = 'dude:mini-app';

/**
 * Frozen 10-entry plain-text MIME allowlist for non-destructive mini-app
 * output exports, matching `pack-app-bridge.mjs`.
 */
export const DUDE_MINI_APP_OUTPUT_MIMES = Object.freeze([
  'text/plain',
  'text/markdown',
  'application/json',
  'text/yaml',
  'application/x-yaml',
  'text/csv',
  'text/css',
  'text/html',
  'application/xml',
  'text/xml',
]);

/**
 * Frozen global plain UTF-8 file-drop extension and MIME allowlist matching
 * `PACK_APP_FILE_DROP_ALLOWLIST` in `pack-app.mjs`.
 */
export const DUDE_MINI_APP_FILE_DROP_ALLOWLIST = Object.freeze({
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

const UTF8_ENCODER = new TextEncoder();
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const OUTPUT_MIME_SET = new Set(DUDE_MINI_APP_OUTPUT_MIMES);
const BUTTON_VARIANTS = new Set(['primary', 'secondary', 'borderless', 'default', 'danger', 'quiet']);

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
const BINARY_CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const SAMPLE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

const MAX_DROP_FILES = 4;
const MAX_DROP_BYTES = 262_144;
const MAX_SAMPLES = 8;
const MAX_FILENAME_LENGTH = 128;
const MAX_SET_PATHS_ENTRIES = 32;

const FILE_DROP_ZONE_ALLOWED_KEYS = new Set([
  'id',
  'component',
  '@catalogId',
  'value',
  'label',
  'hint',
  'accept',
  'maxFiles',
  'maxBytes',
  'samples',
  'checks',
]);
const FILE_DROP_SAMPLE_ALLOWED_KEYS = new Set(['id', 'label', 'name', 'mimeType', 'content']);
const DIFF_VIEWER_ALLOWED_KEYS = new Set([
  'id',
  'component',
  '@catalogId',
  'before',
  'after',
  'beforeLabel',
  'afterLabel',
  'emptyText',
]);
const COPY_ACTION_ALLOWED_KEYS = new Set([
  'id',
  'component',
  '@catalogId',
  'label',
  'content',
  'variant',
]);
const DOWNLOAD_ACTION_ALLOWED_KEYS = new Set([
  'id',
  'component',
  '@catalogId',
  'label',
  'content',
  'filename',
  'mimeType',
  'variant',
]);
const MARKDOWN_PREVIEW_ALLOWED_KEYS = new Set([
  'id',
  'component',
  '@catalogId',
  'content',
  'label',
  'emptyText',
]);
const SET_PATHS_ALLOWED_KEYS = new Set(['updates', 'clearPaths', 'resetUserEdits', 'when']);

/** @param {string} value */
function utf8Bytes(value) {
  return UTF8_ENCODER.encode(value).length;
}

/**
 * Detect lone UTF-16 surrogates that cannot be encoded as valid UTF-8.
 * Accepts UTF-8 BOM (`\uFEFF`) without allocation.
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

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** @param {string} key */
function assertSafeKey(key) {
  if (typeof key !== 'string' || UNSAFE_KEYS.has(key)) {
    throw new A2uiError('unsafe_key', `Forbidden property key "${String(key)}".`);
  }
}

/** @template T @param {T} value @returns {T} */
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    if (Array.isArray(value)) {
      for (const item of value) deepFreeze(item);
    } else {
      for (const key of Object.keys(value)) {
        deepFreeze(/** @type {Record<string, unknown>} */ (value)[key]);
      }
    }
    Object.freeze(value);
  }
  return value;
}

/**
 * Validate plain basename characters with an explicit maximum length.
 * @param {unknown} value
 * @param {number} [maxLength]
 * @returns {value is string}
 */
function isValidPlainBasename(value, maxLength = MAX_FILENAME_LENGTH) {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) {
    return false;
  }
  if (value.includes('/') || value.includes('\\') || value.includes('..') || value.includes(':')) {
    return false;
  }
  if (value.startsWith('.') || CONTROL_CHAR_RE.test(value) || hasLoneSurrogate(value)) {
    return false;
  }
  if (value.trim() !== value || value.trim().length === 0) {
    return false;
  }
  return true;
}

/**
 * Extract lowercase extension including leading dot (e.g., `'.md'`), or `''`.
 * @param {string} filename
 * @returns {string}
 */
function getLowercaseExtension(filename) {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0 || dot === filename.length - 1) return '';
  return filename.slice(dot).toLowerCase();
}

/**
 * Normalize an optional `; charset=utf-8` media type parameter to its lowercase base MIME.
 * @param {string} rawMime
 * @returns {string | null}
 */
function normalizeBaseMime(rawMime) {
  const parts = rawMime.split(';').map((part) => part.trim());
  const base = (parts[0] || '').toLowerCase();
  if (!base) return null;
  for (let i = 1; i < parts.length; i += 1) {
    if (!/^charset\s*=\s*"?utf-8"?$/i.test(parts[i])) return null;
  }
  return base;
}

/**
 * Canonicalize an RFC 6901 JSON Pointer requiring a leading `'/'`.
 * Rejects missing `'/'`, malformed `~` escapes, unsafe segments, and excess depth.
 * @param {unknown} rawPointer
 * @returns {string}
 */
function canonicalizeStrictPointer(rawPointer) {
  if (typeof rawPointer !== 'string' || !rawPointer.startsWith('/')) {
    throw new A2uiError('invalid_pointer', `Pointer "${String(rawPointer)}" must be a string starting with "/".`);
  }
  const segments = parsePointer(rawPointer);
  if (segments.length === 0) return '/';
  return `/${segments.map((seg) => seg.replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}`;
}

/**
 * Deeply validate and clone a plain JSON value for `setPaths` updates within
 * bounded depth, key count, array length, and `maxMiniAppStringLength`.
 * @param {unknown} value
 * @param {{ depth: number, state: { keys: number }, seen: Set<object> }} ctx
 * @returns {unknown}
 */
function clonePatchValue(value, ctx) {
  if (value === null) return null;
  const t = typeof value;
  if (t === 'boolean') return value;
  if (t === 'number') {
    if (!Number.isFinite(value)) {
      throw new A2uiError('invalid_data_model', 'setPaths update values must be finite numbers.');
    }
    return value;
  }
  if (t === 'string') {
    if (utf8Bytes(value) > A2UI_LIMITS.maxMiniAppStringLength || BINARY_CONTROL_RE.test(value) || hasLoneSurrogate(value)) {
      throw new A2uiError('invalid_data_model', 'setPaths update string exceeds bounds or contains invalid characters.');
    }
    return value;
  }
  if (t !== 'object') {
    throw new A2uiError('invalid_data_model', `Unsupported setPaths value type "${t}".`);
  }
  if (ctx.depth >= A2UI_LIMITS.maxDataModelDepth) {
    throw new A2uiError('invalid_data_model', `setPaths value exceeds maximum depth (${A2UI_LIMITS.maxDataModelDepth}).`);
  }
  const obj = /** @type {object} */ (value);
  if (ctx.seen.has(obj)) {
    throw new A2uiError('cycle_detected', 'Circular reference detected in setPaths update value.');
  }
  ctx.seen.add(obj);
  try {
    if (Array.isArray(obj)) {
      if (obj.length > A2UI_LIMITS.maxListItems) {
        throw new A2uiError('invalid_data_model', `setPaths array exceeds maximum items (${A2UI_LIMITS.maxListItems}).`);
      }
      return obj.map((item) => clonePatchValue(item, { depth: ctx.depth + 1, state: ctx.state, seen: ctx.seen }));
    }
    if (!isPlainObject(obj)) {
      throw new A2uiError('invalid_data_model', 'setPaths update values must contain plain JSON objects only.');
    }
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const key of Object.getOwnPropertyNames(obj)) {
      assertSafeKey(key);
      ctx.state.keys += 1;
      if (ctx.state.keys > A2UI_LIMITS.maxDataModelKeys) {
        throw new A2uiError('invalid_data_model', `setPaths value exceeds maximum keys (${A2UI_LIMITS.maxDataModelKeys}).`);
      }
      const entry = obj[key];
      if (entry !== undefined) {
        out[key] = clonePatchValue(entry, { depth: ctx.depth + 1, state: ctx.state, seen: ctx.seen });
      }
    }
    return out;
  } finally {
    ctx.seen.delete(obj);
  }
}

/**
 * Pure basename sanitizer producing `<stem><suffix><ext>` bounded to `<= 128`
 * chars with zero path separators, traversal sequences, colons, leading dots,
 * or control characters. Falls back cleanly to a sanitized `fallback` (or
 * `'output.txt'`) whenever `name` or `suffix` is absent or unsafe.
 *
 * @param {Record<string, unknown>} [args]
 * @returns {string}
 */
export function deriveFilename(args) {
  const safeArgs = isPlainObject(args) ? args : {};
  const rawFallback = typeof safeArgs.fallback === 'string' ? safeArgs.fallback.trim() : '';
  const safeFallback = isValidPlainBasename(rawFallback) ? rawFallback : 'output.txt';

  if (typeof safeArgs.name !== 'string') return safeFallback;
  const trimmedName = safeArgs.name.trim();
  if (!isValidPlainBasename(trimmedName, MAX_FILENAME_LENGTH * 2)) return safeFallback;

  let cleanSuffix = '';
  if (safeArgs.suffix !== undefined && safeArgs.suffix !== null && safeArgs.suffix !== '') {
    if (typeof safeArgs.suffix !== 'string') return safeFallback;
    const rawSuffix = safeArgs.suffix;
    if (
      rawSuffix.includes('/')
      || rawSuffix.includes('\\')
      || rawSuffix.includes('..')
      || rawSuffix.includes(':')
      || CONTROL_CHAR_RE.test(rawSuffix)
      || hasLoneSurrogate(rawSuffix)
    ) {
      return safeFallback;
    }
    cleanSuffix = rawSuffix;
  }

  const lastDot = trimmedName.lastIndexOf('.');
  let stem = trimmedName;
  let ext = '';
  if (lastDot > 0 && lastDot < trimmedName.length - 1) {
    stem = trimmedName.slice(0, lastDot);
    ext = trimmedName.slice(lastDot);
  }

  let candidate = `${stem}${cleanSuffix}${ext}`;
  if (candidate.length > MAX_FILENAME_LENGTH) {
    const maxStemLen = MAX_FILENAME_LENGTH - cleanSuffix.length - ext.length;
    if (maxStemLen < 1) return safeFallback;
    let truncated = stem.slice(0, maxStemLen);
    if (truncated.length > 0) {
      const lastCode = truncated.charCodeAt(truncated.length - 1);
      if (lastCode >= 0xD800 && lastCode <= 0xDBFF) {
        truncated = truncated.slice(0, -1);
      }
    }
    truncated = truncated.replace(/[\s.]+$/u, '');
    if (truncated.length === 0) return safeFallback;
    candidate = `${truncated}${cleanSuffix}${ext}`;
  }

  return isValidPlainBasename(candidate) ? candidate : safeFallback;
}

/**
 * Pure local data-model patch descriptor builder (`{ kind: 'dude:setPaths',
 * applied, updates, clearPaths, resetUserEdits }`) validated for safe RFC 6901
 * pointers and bounded plain JSON values. Accepts an optional boolean `when`
 * guard returning a frozen no-op descriptor (`applied: false`) when `false`.
 * Intended to be applied by the Canvas declarative host ONLY in direct
 * response to a user-activated Button click.
 *
 * @param {Record<string, unknown>} args
 * @returns {Readonly<{
 *   kind: 'dude:setPaths',
 *   applied: boolean,
 *   updates: Readonly<Record<string, unknown>>,
 *   clearPaths: readonly string[],
 *   resetUserEdits: boolean,
 * }>}
 */
export function setPaths(args) {
  if (!isPlainObject(args)) {
    throw new A2uiError('invalid_component', 'setPaths arguments must be a plain object.');
  }
  for (const key of Object.getOwnPropertyNames(args)) {
    assertSafeKey(key);
    if (!SET_PATHS_ALLOWED_KEYS.has(key)) {
      throw new A2uiError('invalid_component', `setPaths contains unexpected argument "${key}".`);
    }
  }
  if (Object.hasOwn(args, 'when')) {
    if (typeof args.when !== 'boolean') {
      throw new A2uiError('invalid_component', 'setPaths.when must be a boolean.');
    }
    if (args.when === false) {
      return deepFreeze({
        kind: 'dude:setPaths',
        applied: false,
        updates: {},
        clearPaths: [],
        resetUserEdits: false,
      });
    }
  }

  /** @type {Record<string, unknown>} */
  const updates = {};
  if (args.updates !== undefined) {
    if (!isPlainObject(args.updates)) {
      throw new A2uiError('invalid_component', 'setPaths.updates must be a plain object.');
    }
    const rawKeys = Object.getOwnPropertyNames(args.updates);
    if (rawKeys.length > MAX_SET_PATHS_ENTRIES) {
      throw new A2uiError('invalid_component', `setPaths.updates exceeds limit of ${MAX_SET_PATHS_ENTRIES} entries.`);
    }
    const keyState = { keys: 0 };
    for (const rawPtr of rawKeys) {
      assertSafeKey(rawPtr);
      const pointer = canonicalizeStrictPointer(rawPtr);
      const rawValue = args.updates[rawPtr];
      if (rawValue === undefined) continue;
      updates[pointer] = clonePatchValue(rawValue, { depth: 0, state: keyState, seen: new Set() });
    }
  }

  /** @type {string[]} */
  const clearPaths = [];
  if (args.clearPaths !== undefined) {
    if (!Array.isArray(args.clearPaths)) {
      throw new A2uiError('invalid_component', 'setPaths.clearPaths must be an array.');
    }
    if (args.clearPaths.length > MAX_SET_PATHS_ENTRIES) {
      throw new A2uiError('invalid_component', `setPaths.clearPaths exceeds limit of ${MAX_SET_PATHS_ENTRIES} entries.`);
    }
    const seen = new Set();
    for (const rawPtr of args.clearPaths) {
      const pointer = canonicalizeStrictPointer(rawPtr);
      if (!seen.has(pointer)) {
        seen.add(pointer);
        clearPaths.push(pointer);
      }
    }
  }

  let resetUserEdits = false;
  if (args.resetUserEdits !== undefined) {
    if (typeof args.resetUserEdits !== 'boolean') {
      throw new A2uiError('invalid_component', 'setPaths.resetUserEdits must be a boolean.');
    }
    resetUserEdits = args.resetUserEdits;
  }

  return deepFreeze({
    kind: 'dude:setPaths',
    applied: true,
    updates,
    clearPaths,
    resetUserEdits,
  });
}

/**
 * Five core-owned trusted `dude:mini-app` domain component descriptors.
 */
export const DUDE_MINI_APP_COMPONENTS = Object.freeze({
  FileDropZone: Object.freeze({
    kind: /** @type {'interactive'} */ ('interactive'),
    requiredCapabilities: Object.freeze(['fileDrop']),
  }),
  DiffViewer: Object.freeze({
    kind: /** @type {'display'} */ ('display'),
    requiredCapabilities: Object.freeze(['output:diff']),
  }),
  CopyAction: Object.freeze({
    kind: /** @type {'interactive'} */ ('interactive'),
    requiredCapabilities: Object.freeze(['output:copy']),
  }),
  DownloadAction: Object.freeze({
    kind: /** @type {'interactive'} */ ('interactive'),
    requiredCapabilities: Object.freeze(['output:download']),
  }),
  MarkdownPreview: Object.freeze({
    kind: /** @type {'display'} */ ('display'),
    requiredCapabilities: Object.freeze([]),
  }),
});

/**
 * Generic pure client-side functions registered in the `dude:mini-app` catalog.
 */
export const DUDE_MINI_APP_FUNCTIONS = Object.freeze({
  deriveFilename,
  setPaths,
});

/**
 * Create the A2UI v1.0 registry combining the Basic Catalog with the core-owned
 * `dude:mini-app` domain catalog and its pure helper functions.
 */
export function createMiniAppA2uiRegistry() {
  return createA2uiRegistry({
    functions: DUDE_MINI_APP_FUNCTIONS,
    catalogs: {
      [DUDE_MINI_APP_CATALOG_ID]: {
        components: DUDE_MINI_APP_COMPONENTS,
        functions: DUDE_MINI_APP_FUNCTIONS,
      },
    },
  });
}

/**
 * Verify a property is a valid dynamic string (literal, path binding, or function call).
 * @param {unknown} value
 * @param {string} fieldLabel
 * @param {boolean} required
 */
function assertDynamicStringProp(value, fieldLabel, required) {
  if (value === undefined) {
    if (required) {
      throw new A2uiError('invalid_component', `${fieldLabel} is required.`);
    }
    return;
  }
  if (typeof value === 'string') {
    if (BINARY_CONTROL_RE.test(value) || hasLoneSurrogate(value) || utf8Bytes(value) > A2UI_LIMITS.maxMiniAppStringLength) {
      throw new A2uiError('invalid_component', `${fieldLabel} contains invalid characters or exceeds size bounds.`);
    }
    return;
  }
  const ptr = getA2uiPath(value);
  if (ptr !== null) {
    parsePointer(ptr);
    return;
  }
  if (isA2uiFunctionCall(value)) {
    return;
  }
  throw new A2uiError('invalid_component', `${fieldLabel} must be a string or dynamic expression.`);
}

/**
 * Reject any offline-excluded function call (`openUrl`) anywhere inside `expr`.
 * @param {unknown} expr
 * @param {number} [depth]
 */
function assertNoExcludedFunctions(expr, depth = 0) {
  if (depth > A2UI_LIMITS.maxDepth * 2 || expr === null || expr === undefined || typeof expr !== 'object') {
    return;
  }
  if (Array.isArray(expr)) {
    for (const item of expr) assertNoExcludedFunctions(item, depth + 1);
    return;
  }
  if (!isPlainObject(expr)) return;
  if (isA2uiFunctionCall(expr)) {
    const callName = typeof expr['@call'] === 'string' ? expr['@call'] : /** @type {string} */ (expr.call);
    if (Object.hasOwn(A2UI_EXCLUDED_FUNCTIONS, callName)) {
      const info = A2UI_EXCLUDED_FUNCTIONS[/** @type {keyof typeof A2UI_EXCLUDED_FUNCTIONS} */ (callName)];
      throw new A2uiError('excluded_action', info.reason);
    }
  }
  for (const key of Object.getOwnPropertyNames(expr)) {
    assertSafeKey(key);
    assertNoExcludedFunctions(expr[key], depth + 1);
  }
}

/**
 * Assert `node` only contains own keys listed in `allowed`.
 * @param {Record<string, unknown>} node
 * @param {ReadonlySet<string>} allowed
 * @param {string} label
 */
function assertAllowedNodeKeys(node, allowed, label) {
  for (const key of Object.getOwnPropertyNames(node)) {
    assertSafeKey(key);
    if (!allowed.has(key)) {
      throw new A2uiError('invalid_component', `${label} contains unexpected property "${key}".`);
    }
  }
}

/**
 * Statically validate a `Button` calling `setPaths` so bad pointers or unsafe
 * keys fail at surface validation time rather than on click.
 * @param {Record<string, unknown>} fnCall
 * @param {string} buttonId
 */
function validateStaticSetPathsCall(fnCall, buttonId) {
  const rawArgs = fnCall.args;
  if (!isPlainObject(rawArgs)) {
    throw new A2uiError('invalid_component', `Button "${buttonId}" setPaths requires an args object.`);
  }
  for (const key of Object.getOwnPropertyNames(rawArgs)) {
    assertSafeKey(key);
    if (!SET_PATHS_ALLOWED_KEYS.has(key)) {
      throw new A2uiError('invalid_component', `Button "${buttonId}" setPaths contains unexpected arg "${key}".`);
    }
  }
  if (rawArgs.updates !== undefined) {
    if (!isPlainObject(rawArgs.updates)) {
      throw new A2uiError('invalid_component', `Button "${buttonId}" setPaths.updates must be a plain object.`);
    }
    const keys = Object.getOwnPropertyNames(rawArgs.updates);
    if (keys.length > MAX_SET_PATHS_ENTRIES) {
      throw new A2uiError('invalid_component', `Button "${buttonId}" setPaths.updates exceeds ${MAX_SET_PATHS_ENTRIES} entries.`);
    }
    for (const ptr of keys) {
      assertSafeKey(ptr);
      canonicalizeStrictPointer(ptr);
    }
  }
  if (rawArgs.clearPaths !== undefined) {
    if (!Array.isArray(rawArgs.clearPaths) || rawArgs.clearPaths.length > MAX_SET_PATHS_ENTRIES) {
      throw new A2uiError('invalid_component', `Button "${buttonId}" setPaths.clearPaths must be an array of at most ${MAX_SET_PATHS_ENTRIES} pointers.`);
    }
    for (const item of rawArgs.clearPaths) {
      if (typeof item === 'string') {
        canonicalizeStrictPointer(item);
      } else if (!isA2uiPathBinding(item) && !isA2uiFunctionCall(item)) {
        throw new A2uiError('invalid_pointer', `Button "${buttonId}" setPaths.clearPaths entry must be a JSON Pointer string.`);
      }
    }
  }
  if (rawArgs.resetUserEdits !== undefined && typeof rawArgs.resetUserEdits !== 'boolean') {
    throw new A2uiError('invalid_component', `Button "${buttonId}" setPaths.resetUserEdits must be a boolean.`);
  }
  if (Object.hasOwn(rawArgs, 'when')) {
    const rawWhen = rawArgs.when;
    if (typeof rawWhen !== 'boolean' && !isA2uiPathBinding(rawWhen) && !isA2uiFunctionCall(rawWhen)) {
      throw new A2uiError(
        'invalid_component',
        `Button "${buttonId}" setPaths.when must be a boolean or dynamic expression.`,
      );
    }
    const whenPtr = getA2uiPath(rawWhen);
    if (whenPtr !== null) {
      parsePointer(whenPtr);
    }
  }
}

/**
 * Validate a `FileDropZone` widget node against `capabilities.fileDrop`.
 * @param {Record<string, unknown>} node
 * @param {Record<string, unknown> | undefined} fileDropCap
 */
function validateFileDropZoneNode(node, fileDropCap) {
  const id = String(node.id);
  if (!isPlainObject(fileDropCap) || !Array.isArray(fileDropCap.extensions) || fileDropCap.extensions.length === 0
    || !Array.isArray(fileDropCap.mimeTypes) || fileDropCap.mimeTypes.length === 0) {
    throw new A2uiError(
      'invalid_component',
      `FileDropZone "${id}" requires manifest capabilities.fileDrop.`,
    );
  }
  assertAllowedNodeKeys(node, FILE_DROP_ZONE_ALLOWED_KEYS, `FileDropZone "${id}"`);

  const boundPtr = getA2uiPath(node.value);
  if (boundPtr === null) {
    throw new A2uiError('invalid_component', `FileDropZone "${id}" requires a path-bound "value".`);
  }
  parsePointer(boundPtr);

  assertDynamicStringProp(node.label, `FileDropZone "${id}".label`, false);
  assertDynamicStringProp(node.hint, `FileDropZone "${id}".hint`, false);

  const manifestExtensions = new Set();
  for (const ext of fileDropCap.extensions) {
    if (typeof ext === 'string' && Object.hasOwn(DUDE_MINI_APP_FILE_DROP_ALLOWLIST, ext)) {
      manifestExtensions.add(ext);
    }
  }
  const manifestMimes = new Set();
  for (const mime of fileDropCap.mimeTypes) {
    if (typeof mime === 'string') manifestMimes.add(mime.toLowerCase());
  }

  const manifestMaxFiles = Math.min(
    typeof fileDropCap.maxFiles === 'number' && Number.isInteger(fileDropCap.maxFiles) && fileDropCap.maxFiles >= 1
      ? fileDropCap.maxFiles
      : 1,
    MAX_DROP_FILES,
  );
  const manifestMaxBytes = Math.min(
    typeof fileDropCap.maxBytes === 'number' && Number.isInteger(fileDropCap.maxBytes) && fileDropCap.maxBytes >= 1
      ? fileDropCap.maxBytes
      : MAX_DROP_BYTES,
    MAX_DROP_BYTES,
  );

  let effectiveExtensions = manifestExtensions;
  if (node.accept !== undefined) {
    if (!Array.isArray(node.accept) || node.accept.length === 0) {
      throw new A2uiError('invalid_component', `FileDropZone "${id}".accept must be a non-empty array of extensions.`);
    }
    const subset = new Set();
    for (const ext of node.accept) {
      if (typeof ext !== 'string' || !Object.hasOwn(DUDE_MINI_APP_FILE_DROP_ALLOWLIST, ext) || !manifestExtensions.has(ext)) {
        throw new A2uiError(
          'invalid_component',
          `FileDropZone "${id}".accept extension "${String(ext)}" is not permitted by manifest capabilities.fileDrop.`,
        );
      }
      if (subset.has(ext)) {
        throw new A2uiError('invalid_component', `FileDropZone "${id}".accept contains duplicate extension "${ext}".`);
      }
      subset.add(ext);
    }
    effectiveExtensions = subset;
  }

  if (node.maxFiles !== undefined) {
    if (typeof node.maxFiles !== 'number' || !Number.isInteger(node.maxFiles)
      || node.maxFiles < 1 || node.maxFiles > MAX_DROP_FILES) {
      throw new A2uiError('invalid_component', `FileDropZone "${id}".maxFiles must be an integer in 1..${MAX_DROP_FILES}.`);
    }
    if (node.maxFiles > manifestMaxFiles) {
      throw new A2uiError(
        'invalid_component',
        `FileDropZone "${id}".maxFiles (${node.maxFiles}) exceeds manifest capabilities.fileDrop.maxFiles (${manifestMaxFiles}).`,
      );
    }
  }

  let effectiveMaxBytes = manifestMaxBytes;
  if (node.maxBytes !== undefined) {
    if (typeof node.maxBytes !== 'number' || !Number.isInteger(node.maxBytes)
      || node.maxBytes < 1 || node.maxBytes > MAX_DROP_BYTES) {
      throw new A2uiError('invalid_component', `FileDropZone "${id}".maxBytes must be an integer in 1..${MAX_DROP_BYTES}.`);
    }
    if (node.maxBytes > manifestMaxBytes) {
      throw new A2uiError(
        'invalid_component',
        `FileDropZone "${id}".maxBytes (${node.maxBytes}) exceeds manifest capabilities.fileDrop.maxBytes (${manifestMaxBytes}).`,
      );
    }
    effectiveMaxBytes = node.maxBytes;
  }

  if (node.samples !== undefined) {
    if (!Array.isArray(node.samples) || node.samples.length > MAX_SAMPLES) {
      throw new A2uiError('invalid_component', `FileDropZone "${id}".samples must be an array of at most ${MAX_SAMPLES} items.`);
    }
    const seenSampleIds = new Set();
    for (let i = 0; i < node.samples.length; i += 1) {
      const sample = node.samples[i];
      if (!isPlainObject(sample)) {
        throw new A2uiError('invalid_component', `FileDropZone "${id}".samples[${i}] must be a plain object.`);
      }
      assertAllowedNodeKeys(sample, FILE_DROP_SAMPLE_ALLOWED_KEYS, `FileDropZone "${id}".samples[${i}]`);
      if (typeof sample.id !== 'string' || !SAMPLE_ID_RE.test(sample.id)) {
        throw new A2uiError('invalid_component', `FileDropZone "${id}".samples[${i}].id is invalid.`);
      }
      if (seenSampleIds.has(sample.id)) {
        throw new A2uiError('invalid_component', `FileDropZone "${id}".samples contains duplicate id "${sample.id}".`);
      }
      seenSampleIds.add(sample.id);

      if (typeof sample.label !== 'string' || sample.label.trim().length === 0 || sample.label.length > 80
        || CONTROL_CHAR_RE.test(sample.label) || hasLoneSurrogate(sample.label)) {
        throw new A2uiError('invalid_component', `FileDropZone "${id}".samples[${i}].label is invalid.`);
      }
      if (!isValidPlainBasename(sample.name)) {
        throw new A2uiError('invalid_component', `FileDropZone "${id}".samples[${i}].name must be a valid plain basename.`);
      }
      const ext = getLowercaseExtension(sample.name);
      if (!ext || !effectiveExtensions.has(ext)) {
        throw new A2uiError(
          'invalid_component',
          `FileDropZone "${id}".samples[${i}].name extension "${ext || '(none)'}" is not allowed by FileDropZone accept/manifest.`,
        );
      }
      if (typeof sample.mimeType !== 'string') {
        throw new A2uiError('invalid_component', `FileDropZone "${id}".samples[${i}].mimeType must be a string.`);
      }
      const baseMime = normalizeBaseMime(sample.mimeType);
      const extMimes = DUDE_MINI_APP_FILE_DROP_ALLOWLIST[/** @type {keyof typeof DUDE_MINI_APP_FILE_DROP_ALLOWLIST} */ (ext)];
      if (!baseMime || !extMimes.includes(baseMime) || !manifestMimes.has(baseMime)) {
        throw new A2uiError(
          'invalid_component',
          `FileDropZone "${id}".samples[${i}].mimeType "${sample.mimeType}" is not permitted for "${ext}".`,
        );
      }
      if (typeof sample.content !== 'string' || hasLoneSurrogate(sample.content) || BINARY_CONTROL_RE.test(sample.content)) {
        throw new A2uiError('invalid_component', `FileDropZone "${id}".samples[${i}].content must be valid plain UTF-8 text.`);
      }
      if (utf8Bytes(sample.content) > effectiveMaxBytes) {
        throw new A2uiError(
          'invalid_component',
          `FileDropZone "${id}".samples[${i}].content exceeds maxBytes (${effectiveMaxBytes}).`,
        );
      }
    }
  }
}

/**
 * Validate a parsed A2UI v1.0 surface against a mini-app manifest's declared
 * `capabilities` and Dude's offline security exclusions.
 *
 * Enforces:
 * - Zero degraded or offline-excluded components (`Image`, `Video`, `AudioPlayer`)
 *   and zero offline-excluded functions (`openUrl`).
 * - `FileDropZone` -> `capabilities.fileDrop` (and `accept`/`maxFiles`/`maxBytes`/`samples` within bounds)
 * - `DiffViewer` -> `'diff'` in `capabilities.output`
 * - `CopyAction` -> `'copy'` in `capabilities.output`
 * - `DownloadAction` -> `'download'` in `capabilities.output` (safe basename & allowlisted MIME)
 * - `MarkdownPreview` -> valid dynamic `content` string
 * - Static `setPaths` pointer hygiene on any `Button` calling `setPaths`.
 *
 * @param {Readonly<import('./a2ui.mjs').A2uiSurface>} surface
 * @param {{
 *   invokeRoutes?: boolean,
 *   output?: readonly string[],
 *   fileDrop?: Record<string, unknown>,
 * }} capabilities
 * @returns {Readonly<{ ok: true, usedComponents: readonly string[] }>}
 */
export function validateMiniAppSurfaceCapabilities(surface, capabilities) {
  if (!isPlainObject(surface) || !isPlainObject(surface.componentsById)
    || surface.rootId !== 'root' || !Object.hasOwn(surface.componentsById, 'root')) {
    throw new A2uiError('invalid_envelope', 'validateMiniAppSurfaceCapabilities requires a parsed A2UI surface with a "root" component.');
  }
  if (!isPlainObject(capabilities) || !Array.isArray(capabilities.output)) {
    throw new A2uiError('invalid_envelope', 'validateMiniAppSurfaceCapabilities requires manifest capabilities with an "output" array.');
  }

  if (Array.isArray(surface.degradedNodes) && surface.degradedNodes.length > 0) {
    const first = surface.degradedNodes[0];
    if (first && first.excluded === true) {
      const code = typeof first.component === 'string' && first.component.includes('openUrl')
        ? 'excluded_action'
        : 'excluded_component';
      throw new A2uiError(code, first.reason || 'Offline-excluded capability is not allowed in declarative mini-app surfaces.');
    }
    throw new A2uiError('invalid_component', first?.reason || 'Degraded component is not allowed in declarative mini-app surfaces.');
  }

  const outputSet = new Set(capabilities.output.filter((entry) => typeof entry === 'string'));
  const usedComponents = new Set();

  for (const id of Object.getOwnPropertyNames(surface.componentsById)) {
    assertSafeKey(id);
    const node = surface.componentsById[id];
    if (!isPlainObject(node)) {
      throw new A2uiError('invalid_component', `Component "${id}" must be a plain object.`);
    }
    const comp = typeof node.component === 'string' ? node.component : '';
    if (Object.hasOwn(A2UI_EXCLUDED_COMPONENTS, comp)) {
      const info = A2UI_EXCLUDED_COMPONENTS[/** @type {keyof typeof A2UI_EXCLUDED_COMPONENTS} */ (comp)];
      throw new A2uiError('excluded_component', info.reason);
    }
    if (node.degraded === true) {
      throw new A2uiError(
        node.excluded === true ? 'excluded_component' : 'invalid_component',
        typeof node.reason === 'string' ? node.reason : `Component "${id}" is degraded.`,
      );
    }

    assertNoExcludedFunctions(node);

    if (comp === 'Button' && isPlainObject(node.action)) {
      if (isPlainObject(node.action.event) && typeof node.action.event.name === 'string'
        && Object.hasOwn(A2UI_EXCLUDED_FUNCTIONS, node.action.event.name)) {
        throw new A2uiError(
          'excluded_action',
          A2UI_EXCLUDED_FUNCTIONS[/** @type {keyof typeof A2UI_EXCLUDED_FUNCTIONS} */ (node.action.event.name)].reason,
        );
      }
      if (isPlainObject(node.action.functionCall) && isA2uiFunctionCall(node.action.functionCall)) {
        const callName = typeof node.action.functionCall['@call'] === 'string'
          ? node.action.functionCall['@call']
          : /** @type {string} */ (node.action.functionCall.call);
        if (callName === 'setPaths') {
          validateStaticSetPathsCall(node.action.functionCall, id);
        }
      }
    }

    const explicitCatalogId = typeof node['@catalogId'] === 'string' ? node['@catalogId'] : undefined;
    const isMiniAppNode = explicitCatalogId === DUDE_MINI_APP_CATALOG_ID
      || (explicitCatalogId === undefined && surface.catalogId === DUDE_MINI_APP_CATALOG_ID
        && Object.hasOwn(DUDE_MINI_APP_COMPONENTS, comp));

    if (!isMiniAppNode) continue;

    if (!Object.hasOwn(DUDE_MINI_APP_COMPONENTS, comp)) {
      throw new A2uiError(
        'invalid_component',
        `Unknown component "${comp}" in catalog "${DUDE_MINI_APP_CATALOG_ID}".`,
      );
    }
    usedComponents.add(comp);

    if (comp === 'FileDropZone') {
      validateFileDropZoneNode(node, capabilities.fileDrop);
    } else if (comp === 'DiffViewer') {
      if (!outputSet.has('diff')) {
        throw new A2uiError('invalid_component', `DiffViewer "${id}" requires "diff" in manifest capabilities.output.`);
      }
      assertAllowedNodeKeys(node, DIFF_VIEWER_ALLOWED_KEYS, `DiffViewer "${id}"`);
      assertDynamicStringProp(node.before, `DiffViewer "${id}".before`, true);
      assertDynamicStringProp(node.after, `DiffViewer "${id}".after`, true);
      assertDynamicStringProp(node.beforeLabel, `DiffViewer "${id}".beforeLabel`, false);
      assertDynamicStringProp(node.afterLabel, `DiffViewer "${id}".afterLabel`, false);
      assertDynamicStringProp(node.emptyText, `DiffViewer "${id}".emptyText`, false);
    } else if (comp === 'CopyAction') {
      if (!outputSet.has('copy')) {
        throw new A2uiError('invalid_component', `CopyAction "${id}" requires "copy" in manifest capabilities.output.`);
      }
      assertAllowedNodeKeys(node, COPY_ACTION_ALLOWED_KEYS, `CopyAction "${id}"`);
      assertDynamicStringProp(node.label, `CopyAction "${id}".label`, true);
      assertDynamicStringProp(node.content, `CopyAction "${id}".content`, true);
      if (node.variant !== undefined && (typeof node.variant !== 'string' || !BUTTON_VARIANTS.has(node.variant))) {
        throw new A2uiError('invalid_component', `CopyAction "${id}".variant "${String(node.variant)}" is invalid.`);
      }
    } else if (comp === 'DownloadAction') {
      if (!outputSet.has('download')) {
        throw new A2uiError('invalid_component', `DownloadAction "${id}" requires "download" in manifest capabilities.output.`);
      }
      assertAllowedNodeKeys(node, DOWNLOAD_ACTION_ALLOWED_KEYS, `DownloadAction "${id}"`);
      assertDynamicStringProp(node.label, `DownloadAction "${id}".label`, true);
      assertDynamicStringProp(node.content, `DownloadAction "${id}".content`, true);
      assertDynamicStringProp(node.filename, `DownloadAction "${id}".filename`, true);
      if (typeof node.filename === 'string' && !isValidPlainBasename(node.filename)) {
        throw new A2uiError('invalid_component', `DownloadAction "${id}".filename "${node.filename}" must be a valid plain basename.`);
      }
      if (node.mimeType !== undefined) {
        assertDynamicStringProp(node.mimeType, `DownloadAction "${id}".mimeType`, false);
        if (typeof node.mimeType === 'string' && !OUTPUT_MIME_SET.has(node.mimeType.toLowerCase())) {
          throw new A2uiError(
            'invalid_component',
            `DownloadAction "${id}".mimeType "${node.mimeType}" is not in DUDE_MINI_APP_OUTPUT_MIMES.`,
          );
        }
      }
      if (node.variant !== undefined && (typeof node.variant !== 'string' || !BUTTON_VARIANTS.has(node.variant))) {
        throw new A2uiError('invalid_component', `DownloadAction "${id}".variant "${String(node.variant)}" is invalid.`);
      }
    } else if (comp === 'MarkdownPreview') {
      assertAllowedNodeKeys(node, MARKDOWN_PREVIEW_ALLOWED_KEYS, `MarkdownPreview "${id}"`);
      assertDynamicStringProp(node.content, `MarkdownPreview "${id}".content`, true);
      assertDynamicStringProp(node.label, `MarkdownPreview "${id}".label`, false);
      assertDynamicStringProp(node.emptyText, `MarkdownPreview "${id}".emptyText`, false);
    }
  }

  return deepFreeze({
    ok: true,
    usedComponents: [...usedComponents].sort(),
  });
}
