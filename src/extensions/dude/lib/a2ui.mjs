// @ts-check
/**
 * Pure, zero-dependency internal A2UI v1.0 protocol core for Dude.
 *
 * Intentionally contains ZERO `node:*` imports and ZERO `Buffer` calls so the
 * exact same module runs on the Node provider (`needs-you.mjs`) and inside the
 * esbuild browser bundle (`frontend/a2ui/*`) without polyfills.
 */

export const DEFAULT_A2UI_CATALOG_ID =
  'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';

export const A2UI_LIMITS = Object.freeze({
  maxPayloadBytes: 64 * 1024,
  maxComponents: 64,
  maxShownComponents: 256,
  maxDepth: 8,
  maxListItems: 50,
  maxChecksPerComponent: 8,
  maxRegexPatternLength: 160,
  maxRegexInputLength: 4096,
  maxStringLength: 4096,
  maxMiniAppStringLength: 262_144,
  maxDataModelDepth: 8,
  maxDataModelKeys: 128,
});

export const A2UI_EXCLUDED_COMPONENTS = Object.freeze({
  Image: Object.freeze({
    excluded: true,
    reason: 'External image omitted under Canvas offline policy.',
  }),
  Video: Object.freeze({
    excluded: true,
    reason: 'External video omitted under Canvas offline policy.',
  }),
  AudioPlayer: Object.freeze({
    excluded: true,
    reason: 'External audio player omitted under Canvas offline policy.',
  }),
});

export const A2UI_EXCLUDED_FUNCTIONS = Object.freeze({
  openUrl: Object.freeze({
    excluded: true,
    reason: 'External URL action (openUrl) omitted under Canvas offline policy.',
  }),
});

/**
 * @typedef {'invalid_envelope'|'unsupported_version'|'payload_too_large'|'unsafe_key'|
 * 'invalid_pointer'|'invalid_component'|'duplicate_component'|'missing_root'|
 * 'missing_component'|'cycle_detected'|'max_depth_exceeded'|'max_components_exceeded'|
 * 'max_list_items_exceeded'|'max_checks_exceeded'|'surface_deleted'|'multiple_surfaces'|
 * 'invalid_data_model'|'unsafe_regex'|'invalid_submission'|'excluded_component'|
 * 'excluded_action'} A2uiErrorCode
 */

export class A2uiError extends Error {
  /**
   * @param {A2uiErrorCode} code
   * @param {string} [message]
   */
  constructor(code, message = code) {
    super(message);
    this.name = 'A2uiError';
    this.code = code;
  }
}

const UTF8_ENCODER = new TextEncoder();
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:/@-]*$/;
const ARRAY_IDX_RE = /^(?:0|[1-9]\d*)$/;

const CHOICE_PICKER_VARIANTS = new Set(['radio', 'checkboxes', 'select', 'chips']);
const TEXT_FIELD_VARIANTS = new Set(['shortText', 'longText', 'number', 'email', 'obscured']);
const BUTTON_VARIANTS = new Set(['primary', 'secondary', 'borderless', 'default', 'danger', 'quiet']);
const TEXT_VARIANTS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'caption', 'body']);
const DIVIDER_AXES = new Set(['horizontal', 'vertical']);
const LIST_DIRECTIONS = new Set(['vertical', 'horizontal']);
const ALIGN_VALUES = new Set(['start', 'center', 'end', 'stretch']);
const JUSTIFY_VALUES = new Set([...ALIGN_VALUES, 'spaceBetween', 'spaceAround', 'spaceEvenly']);
const LIVE_VALUES = new Set(['off', 'polite', 'assertive']);
const DISPLAY_STYLES = new Set(['checkbox', 'chips']);

/** @param {string} value */
function utf8Bytes(value) {
  return UTF8_ENCODER.encode(value).length;
}

/**
 * Detect lone UTF-16 surrogates that cannot be encoded as valid UTF-8.
 * Accepts valid UTF-8 strings starting with a BOM (`\uFEFF`) without allocation.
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

/** @param {string} value */
function isValidUtf8String(value) {
  return !hasLoneSurrogate(value);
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

/**
 * Recursively reject prototype-pollution keys and non-plain objects in untrusted input.
 * @param {unknown} value
 * @param {{ maxDepth?: number, seen?: Set<object>, depth?: number }} [opts]
 */
function assertSafeInput(value, opts = {}) {
  const maxDepth = opts.maxDepth ?? 32;
  const depth = opts.depth ?? 0;
  const seen = opts.seen ?? new Set();
  if (value === null || value === undefined) return;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return;
  if (t === 'number') {
    if (!Number.isFinite(value)) {
      throw new A2uiError('invalid_envelope', 'Non-finite numbers are not allowed in A2UI payloads.');
    }
    return;
  }
  if (t !== 'object') {
    throw new A2uiError('invalid_envelope', `Unsupported value type "${t}" in A2UI payload.`);
  }
  if (depth > maxDepth) {
    throw new A2uiError('max_depth_exceeded', 'A2UI payload nesting exceeds safe depth.');
  }
  const obj = /** @type {object} */ (value);
  if (seen.has(obj)) {
    throw new A2uiError('cycle_detected', 'Circular reference detected in A2UI payload.');
  }
  seen.add(obj);
  if (Array.isArray(obj)) {
    for (const item of obj) assertSafeInput(item, { maxDepth, seen, depth: depth + 1 });
  } else {
    if (!isPlainObject(obj)) {
      throw new A2uiError('invalid_envelope', 'Only plain JSON objects are allowed in A2UI payloads.');
    }
    for (const key of Object.getOwnPropertyNames(obj)) {
      assertSafeKey(key);
      assertSafeInput(obj[key], { maxDepth, seen, depth: depth + 1 });
    }
  }
  seen.delete(obj);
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
 * Resolve and validate an optional per-call string byte ceiling (`1..maxMiniAppStringLength`),
 * defaulting to `A2UI_LIMITS.maxStringLength` (`4,096`) for Inbox and regex checks.
 * @param {unknown} value
 * @returns {number}
 */
function resolveMaxStringBytes(value) {
  if (value === undefined) return A2UI_LIMITS.maxStringLength;
  if (typeof value !== 'number' || !Number.isInteger(value)
    || value < 1 || value > A2UI_LIMITS.maxMiniAppStringLength) {
    throw new A2uiError(
      'invalid_envelope',
      `maxStringBytes must be an integer in 1..${A2UI_LIMITS.maxMiniAppStringLength}.`,
    );
  }
  return value;
}

/**
 * Deeply validate and clone a plain data-model JSON value within strict bounds.
 * @param {unknown} value
 * @param {{ depth?: number, state?: { keys: number }, maxStringBytes?: number }} [ctx]
 * @returns {unknown}
 */
function cloneDataModelValue(value, ctx = {}) {
  const depth = ctx.depth ?? 0;
  const state = ctx.state ?? { keys: 0 };
  const maxStringBytes = ctx.maxStringBytes === undefined
    ? A2UI_LIMITS.maxStringLength
    : resolveMaxStringBytes(ctx.maxStringBytes);
  if (value === null) return null;
  const t = typeof value;
  if (t === 'boolean') return value;
  if (t === 'number') {
    if (!Number.isFinite(value)) {
      throw new A2uiError('invalid_data_model', 'Data model numbers must be finite.');
    }
    return value;
  }
  if (t === 'string') {
    if (utf8Bytes(value) > maxStringBytes || CONTROL_CHAR_RE.test(value) || !isValidUtf8String(value)) {
      throw new A2uiError('invalid_data_model', 'Data model string exceeds bounds or contains invalid characters.');
    }
    return value;
  }
  if (t !== 'object') {
    throw new A2uiError('invalid_data_model', `Unsupported data model value type "${t}".`);
  }
  if (depth >= A2UI_LIMITS.maxDataModelDepth) {
    throw new A2uiError('invalid_data_model', `Data model exceeds maximum depth (${A2UI_LIMITS.maxDataModelDepth}).`);
  }
  if (Array.isArray(value)) {
    if (value.length > A2UI_LIMITS.maxListItems) {
      throw new A2uiError('invalid_data_model', `Data model array exceeds maximum items (${A2UI_LIMITS.maxListItems}).`);
    }
    return value.map((item) => cloneDataModelValue(item, { depth: depth + 1, state, maxStringBytes }));
  }
  if (!isPlainObject(value)) {
    throw new A2uiError('invalid_data_model', 'Data model must contain plain objects only.');
  }
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    assertSafeKey(key);
    state.keys += 1;
    if (state.keys > A2UI_LIMITS.maxDataModelKeys) {
      throw new A2uiError('invalid_data_model', `Data model exceeds maximum keys (${A2UI_LIMITS.maxDataModelKeys}).`);
    }
    const entry = value[key];
    if (entry !== undefined) {
      out[key] = cloneDataModelValue(entry, { depth: depth + 1, state, maxStringBytes });
    }
  }
  return out;
}

/**
 * Validate and clone a top-level dataModel object.
 * @param {unknown} value
 * @param {{ maxStringBytes?: number }} [opts]
 * @returns {Record<string, unknown>}
 */
function cloneDataModelObject(value, opts = {}) {
  const maxStringBytes = resolveMaxStringBytes(opts.maxStringBytes);
  if (value === undefined) return {};
  if (!isPlainObject(value)) {
    throw new A2uiError('invalid_data_model', 'Data model root must be a plain object.');
  }
  return /** @type {Record<string, unknown>} */ (cloneDataModelValue(value, {
    depth: 0,
    state: { keys: 0 },
    maxStringBytes,
  }));
}

/**
 * Validate a bounded string field in component metadata. `name` tells the author which field is wrong.
 * @param {unknown} value
 * @param {{ allowEmpty?: boolean, maxBytes?: number, code?: A2uiErrorCode, name?: string }} [opts]
 * @returns {string}
 */
function checkString(value, opts = {}) {
  const code = opts.code ?? 'invalid_component';
  const maxBytes = opts.maxBytes ?? A2UI_LIMITS.maxStringLength;
  const field = opts.name ? `"${opts.name}"` : 'Value';
  if (typeof value !== 'string') {
    throw new A2uiError(code, `${field} must be text.`);
  }
  if (!opts.allowEmpty && value.trim().length === 0) {
    throw new A2uiError(code, `${field} must not be empty.`);
  }
  if (utf8Bytes(value) > maxBytes || CONTROL_CHAR_RE.test(value) || !isValidUtf8String(value)) {
    throw new A2uiError(code, `${field} is longer than ${maxBytes} bytes or contains invalid characters.`);
  }
  return value;
}

/**
 * Validate a component, surface, or action identifier.
 * @param {unknown} value
 * @param {A2uiErrorCode} [code]
 * @param {string} [name]
 * @returns {string}
 */
function checkId(value, code = 'invalid_component', name = undefined) {
  const str = checkString(value, { maxBytes: 160, code, name });
  assertSafeKey(str);
  if (!ID_RE.test(str)) {
    throw new A2uiError(code, `Invalid identifier "${str}". Start with a letter or digit, then use letters, digits, or _ . : / @ -`);
  }
  return str;
}

/**
 * Parse an RFC 6901 JSON Pointer into safe path segments.
 * Empty string `""` and `"/"` denote the root data-model object (`[]`).
 * Rejects malformed escapes (`~2`, trailing `~`), non-leading-slash pointers,
 * excessive depth, and prototype-pollution segments (`__proto__`, `constructor`, `prototype`).
 * @param {string} pointer
 * @returns {string[]}
 */
export function parsePointer(pointer) {
  if (typeof pointer !== 'string' || utf8Bytes(pointer) > 512) {
    throw new A2uiError('invalid_pointer', 'JSON Pointer must be a bounded string.');
  }
  if (pointer === '' || pointer === '/') return [];
  if (!pointer.startsWith('/')) {
    throw new A2uiError('invalid_pointer', `JSON Pointer "${pointer}" must start with "/".`);
  }
  const rawSegments = pointer.slice(1).split('/');
  if (rawSegments.length > A2UI_LIMITS.maxDataModelDepth) {
    throw new A2uiError('invalid_pointer', `JSON Pointer exceeds max depth (${A2UI_LIMITS.maxDataModelDepth}).`);
  }
  /** @type {string[]} */
  const segments = [];
  for (const raw of rawSegments) {
    if (/~(?![01])/.test(raw)) {
      throw new A2uiError('invalid_pointer', `Malformed RFC 6901 escape in "${pointer}".`);
    }
    const decoded = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    assertSafeKey(decoded);
    segments.push(decoded);
  }
  return segments;
}

/**
 * Make a binding path absolute. A path without a leading `/` belongs to `scope`: a list entry, or the
 * root of the data when `scope` is empty.
 * @param {string} path
 * @param {string} [scope]
 */
function absolutePath(path, scope = '') {
  if (path.startsWith('/')) return path;
  const relative = path.replace(/^\.(?:\/|$)/, '');
  return relative ? `${scope}/${relative}` : scope || '/';
}

/**
 * Read a value from `dataModel` by RFC 6901 JSON Pointer without prototype lookup.
 * @param {unknown} dataModel
 * @param {string} pointer
 * @returns {unknown}
 */
export function getPointer(dataModel, pointer) {
  const segments = parsePointer(pointer);
  if (segments.length === 0) return dataModel;
  /** @type {unknown} */
  let current = dataModel;
  for (const segment of segments) {
    if (current === null || current === undefined || typeof current !== 'object') return undefined;
    if (Array.isArray(current)) {
      if (!ARRAY_IDX_RE.test(segment)) return undefined;
      const idx = Number(segment);
      if (idx >= current.length) return undefined;
      current = current[idx];
    } else {
      if (!isPlainObject(current) || !Object.hasOwn(current, segment)) return undefined;
      current = current[segment];
    }
  }
  return current;
}

/**
 * Immutably write `value` into a cloned copy of `dataModel` at RFC 6901 `pointer`.
 * Never mutates the caller's `dataModel`.
 * @param {unknown} dataModel
 * @param {string} pointer
 * @param {unknown} value
 * @param {{ maxStringBytes?: number }} [opts]
 * @returns {Record<string, unknown>}
 */
export function setPointer(dataModel, pointer, value, opts) {
  if (opts !== undefined && !isPlainObject(opts)) {
    throw new A2uiError('invalid_envelope', 'setPointer options must be a plain object.');
  }
  const maxStringBytes = resolveMaxStringBytes(opts?.maxStringBytes);
  const segments = parsePointer(pointer);
  if (segments.length === 0) {
    return cloneDataModelObject(value, { maxStringBytes });
  }
  const root = cloneDataModelObject(dataModel ?? {}, { maxStringBytes });
  const nextVal = value === undefined
    ? undefined
    : cloneDataModelValue(value, { depth: segments.length, state: { keys: 0 }, maxStringBytes });
  /** @type {any} */
  let current = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    if (Array.isArray(current)) {
      if (!ARRAY_IDX_RE.test(seg)) {
        throw new A2uiError('invalid_pointer', `Invalid array index "${seg}" in pointer "${pointer}".`);
      }
      const idx = Number(seg);
      if (idx >= A2UI_LIMITS.maxListItems) {
        throw new A2uiError('invalid_data_model', 'Array index exceeds list limit.');
      }
      const next = current[idx];
      if (!isPlainObject(next) && !Array.isArray(next)) current[idx] = {};
      current = current[idx];
    } else {
      const existing = Object.hasOwn(current, seg) ? current[seg] : undefined;
      if (!isPlainObject(existing) && !Array.isArray(existing)) {
        current[seg] = {};
      }
      current = current[seg];
    }
  }
  const last = segments[segments.length - 1];
  if (Array.isArray(current)) {
    if (!ARRAY_IDX_RE.test(last)) {
      throw new A2uiError('invalid_pointer', `Invalid array index "${last}" in pointer "${pointer}".`);
    }
    const idx = Number(last);
    if (idx >= A2UI_LIMITS.maxListItems) {
      throw new A2uiError('invalid_data_model', 'Array index exceeds list limit.');
    }
    current[idx] = nextVal;
  } else if (nextVal === undefined) {
    delete current[last];
  } else {
    current[last] = nextVal;
  }
  // Re-verify aggregate key/depth bounds on the updated model.
  return cloneDataModelObject(root, { maxStringBytes });
}

/**
 * Immutably delete the value at RFC 6901 `pointer` from a cloned copy of `dataModel`.
 * Deleting the root pointer (`""` or `"/"`) resets the model to `{}`.
 * Never mutates the caller's `dataModel`.
 * @param {unknown} dataModel
 * @param {string} pointer
 * @param {{ maxStringBytes?: number }} [opts]
 * @returns {Record<string, unknown>}
 */
export function deletePointer(dataModel, pointer, opts) {
  if (opts !== undefined && !isPlainObject(opts)) {
    throw new A2uiError('invalid_envelope', 'deletePointer options must be a plain object.');
  }
  const maxStringBytes = resolveMaxStringBytes(opts?.maxStringBytes);
  const segments = parsePointer(pointer);
  if (segments.length === 0) return {};
  const root = cloneDataModelObject(dataModel ?? {}, { maxStringBytes });
  /** @type {any} */
  let current = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    if (!current || typeof current !== 'object') return root;
    if (Array.isArray(current)) {
      const idx = ARRAY_IDX_RE.test(seg) ? Number(seg) : -1;
      if (idx < 0 || idx >= current.length) return root;
      current = current[idx];
    } else if (isPlainObject(current) && Object.hasOwn(current, seg)) {
      current = current[seg];
    } else {
      return root;
    }
  }
  const last = segments[segments.length - 1];
  if (Array.isArray(current)) {
    const idx = ARRAY_IDX_RE.test(last) ? Number(last) : -1;
    if (idx >= 0 && idx < current.length) current.splice(idx, 1);
  } else if (isPlainObject(current) && Object.hasOwn(current, last)) {
    delete current[last];
  }
  return root;
}

const MAX_REGEX_QUANTIFIER_BOUND = 64;
const MAX_REGEX_NFA_STATES = 512;
const MAX_REGEX_COMPILE_STEPS = MAX_REGEX_NFA_STATES * 4;
const MAX_REGEX_GROUP_DEPTH = 8;

const REGEX_SIMPLE_ESCAPES = Object.freeze({
  t: 9,
  n: 10,
  r: 13,
  f: 12,
  v: 11,
  0: 0,
});

/** @param {number} code */
function isWordCharCode(code) {
  return (code >= 48 && code <= 57)
    || (code >= 65 && code <= 90)
    || (code >= 97 && code <= 122)
    || code === 95;
}

/** @param {number} code */
function isSpaceCharCode(code) {
  return code === 32 || (code >= 9 && code <= 13)
    || code === 0x00a0 || code === 0x1680
    || (code >= 0x2000 && code <= 0x200a)
    || code === 0x2028 || code === 0x2029
    || code === 0x202f || code === 0x205f
    || code === 0x3000 || code === 0xfeff;
}

/** @param {number} code */
function isLineTerminatorCode(code) {
  return code === 10 || code === 13 || code === 0x2028 || code === 0x2029;
}

/** @param {string} kind @param {number} code */
function matchesShorthandCode(kind, code) {
  switch (kind) {
    case 'd': return code >= 48 && code <= 57;
    case 'D': return !(code >= 48 && code <= 57);
    case 'w': return isWordCharCode(code);
    case 'W': return !isWordCharCode(code);
    case 's': return isSpaceCharCode(code);
    case 'S': return !isSpaceCharCode(code);
    default: return false;
  }
}

/**
 * Parse a regex escape sequence starting at `pattern[index] === '\\'`.
 * Rejects backreferences (`\1`-`\9`, `\k`), control escapes (`\c`), Unicode
 * property escapes (`\p`, `\P`), code-point escapes (`\u{...}`), and Annex B
 * octal escapes (`\07`).
 * @param {string} pattern
 * @param {number} index
 * @param {boolean} inCharClass
 * @returns {{ kind: 'char', code: number, next: number }
 *   | { kind: 'shorthand', code: string, next: number }
 *   | { kind: 'anchor', code: 'b' | 'B', next: number }
 *   | null}
 */
function parseRegexEscape(pattern, index, inCharClass) {
  if (index + 1 >= pattern.length) return null;
  const esc = pattern[index + 1];
  if ((esc >= '1' && esc <= '9') || esc === 'k' || esc === 'p' || esc === 'P' || esc === 'c') {
    return null;
  }
  if (esc === 'b') {
    return inCharClass
      ? { kind: 'char', code: 8, next: index + 2 }
      : { kind: 'anchor', code: 'b', next: index + 2 };
  }
  if (esc === 'B') {
    return inCharClass
      ? { kind: 'char', code: 66, next: index + 2 }
      : { kind: 'anchor', code: 'B', next: index + 2 };
  }
  if (esc === 'x') {
    const hex = pattern.slice(index + 2, index + 4);
    if (!/^[0-9a-fA-F]{2}$/.test(hex)) return null;
    return { kind: 'char', code: parseInt(hex, 16), next: index + 4 };
  }
  if (esc === 'u') {
    if (pattern[index + 2] === '{') return null;
    const hex = pattern.slice(index + 2, index + 6);
    if (!/^[0-9a-fA-F]{4}$/.test(hex)) return null;
    return { kind: 'char', code: parseInt(hex, 16), next: index + 6 };
  }
  if (esc === '0') {
    if (index + 2 < pattern.length && pattern[index + 2] >= '0' && pattern[index + 2] <= '9') {
      return null;
    }
    return { kind: 'char', code: 0, next: index + 2 };
  }
  if (esc === 'd' || esc === 'D' || esc === 'w' || esc === 'W' || esc === 's' || esc === 'S') {
    return { kind: 'shorthand', code: esc, next: index + 2 };
  }
  if (Object.hasOwn(REGEX_SIMPLE_ESCAPES, esc)) {
    return {
      kind: 'char',
      code: REGEX_SIMPLE_ESCAPES[/** @type {keyof typeof REGEX_SIMPLE_ESCAPES} */ (esc)],
      next: index + 2,
    };
  }
  return { kind: 'char', code: esc.charCodeAt(0), next: index + 2 };
}

/**
 * @typedef {{ negated: boolean, ranges: Array<[number, number]>, shorthands: string[] }} ParsedCharClass
 */

/**
 * Parse an ECMAScript character class starting at `pattern[startIndex] === '['`.
 * Handles negation (`[^...]`), empty classes (`[]`, `[^]`), escapes (`\d`, `\w`,
 * `\s`, `\b`, `\xHH`, `\uHHHH`, etc.), character ranges (`a-z`), literal `-`, and
 * rejects out-of-order ranges (`[z-a]`) or unclosed classes.
 * @param {string} pattern
 * @param {number} startIndex
 * @returns {{ cls: ParsedCharClass, next: number } | null}
 */
function parseCharClass(pattern, startIndex) {
  let i = startIndex + 1;
  let negated = false;
  if (pattern[i] === '^') {
    negated = true;
    i += 1;
  }
  /** @type {Array<[number, number]>} */
  const ranges = [];
  /** @type {string[]} */
  const shorthands = [];

  /** @param {number} pos */
  const readItem = (pos) => {
    if (pattern[pos] === '\\') {
      const esc = parseRegexEscape(pattern, pos, true);
      if (!esc || esc.kind === 'anchor') return null;
      return esc;
    }
    return { kind: /** @type {'char'} */ ('char'), code: pattern.charCodeAt(pos), next: pos + 1 };
  };

  while (i < pattern.length) {
    if (pattern[i] === ']') {
      return { cls: { negated, ranges, shorthands }, next: i + 1 };
    }
    const first = readItem(i);
    if (!first) return null;
    i = first.next;
    if (i + 1 < pattern.length && pattern[i] === '-' && pattern[i + 1] !== ']') {
      const second = readItem(i + 1);
      if (!second) return null;
      if (first.kind === 'char' && second.kind === 'char') {
        if (first.code > second.code) return null;
        ranges.push([first.code, second.code]);
        i = second.next;
        continue;
      }
      // ECMAScript Annex B: `[\d-a]` / `[a-\d]` treats `-` as literal hyphen.
      if (first.kind === 'char') ranges.push([first.code, first.code]);
      else shorthands.push(first.code);
      ranges.push([45, 45]);
      if (second.kind === 'char') ranges.push([second.code, second.code]);
      else shorthands.push(second.code);
      i = second.next;
      continue;
    }
    if (first.kind === 'char') ranges.push([first.code, first.code]);
    else shorthands.push(first.code);
  }
  return null;
}

/** @param {ParsedCharClass} cls @param {number} code */
function matchesCharClassCode(cls, code) {
  let matched = false;
  for (let i = 0; i < cls.ranges.length; i += 1) {
    const r = cls.ranges[i];
    if (code >= r[0] && code <= r[1]) {
      matched = true;
      break;
    }
  }
  if (!matched) {
    for (let i = 0; i < cls.shorthands.length; i += 1) {
      if (matchesShorthandCode(cls.shorthands[i], code)) {
        matched = true;
        break;
      }
    }
  }
  return cls.negated ? !matched : matched;
}

/**
 * Read an optional quantifier (`?`, `*`, `+`, `{m}`, `{m,}`, `{m,n}` with optional lazy `?`)
 * starting at `pattern[index]`.
 * @param {string} pattern
 * @param {number} index
 * @param {number} maxBound
 * @returns {{ min: number, max: number, next: number } | 'invalid' | null}
 */
function readRegexQuantifier(pattern, index, maxBound) {
  if (index >= pattern.length) return null;
  const ch = pattern[index];
  /** @param {number} after */
  const hasStackedQuantifier = (after) => {
    const c = pattern[after];
    if (c === '+' || c === '*' || c === '?') return true;
    if (c === '{' && /^\{(\d+)(?:,(\d*))?\}/.test(pattern.slice(after))) return true;
    return false;
  };
  if (ch === '*' || ch === '+') {
    let next = index + 1;
    if (pattern[next] === '?') next += 1;
    if (hasStackedQuantifier(next)) return 'invalid';
    return { min: ch === '+' ? 1 : 0, max: Infinity, next };
  }
  if (ch === '?') {
    let next = index + 1;
    if (pattern[next] === '?') next += 1;
    if (hasStackedQuantifier(next)) return 'invalid';
    return { min: 0, max: 1, next };
  }
  if (ch === '{') {
    const m = /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(index));
    if (!m) return null;
    const min = Number(m[1]);
    const hasComma = m[0].includes(',');
    const maxStr = m[2];
    const max = hasComma ? (maxStr === '' ? Infinity : Number(maxStr)) : min;
    if (!Number.isSafeInteger(min) || min > maxBound) return 'invalid';
    if (max !== Infinity && (!Number.isSafeInteger(max) || max > maxBound || max < min)) return 'invalid';
    let next = index + m[0].length;
    if (pattern[next] === '?') next += 1;
    if (hasStackedQuantifier(next)) return 'invalid';
    return { min, max, next };
  }
  return null;
}

const NFA_MATCH = 0;
const NFA_SPLIT = 1;
const NFA_CHAR = 2;
const NFA_DOT = 3;
const NFA_SHORTHAND = 4;
const NFA_CLASS = 5;
const NFA_ASSERT_START = 6;
const NFA_ASSERT_END = 7;
const NFA_ASSERT_WB = 8;
const NFA_ASSERT_NWB = 9;

/**
 * Compile a regular expression pattern into a strictly linear-time Thompson NFA
 * matcher `(input: string) => boolean`, or `null` if the pattern is empty,
 * oversized (`1..A2UI_LIMITS.maxRegexPatternLength`), contains control characters
 * or invalid UTF-8, uses unsupported syntax (lookarounds, backreferences, Unicode
 * properties), or exceeds group-depth, state, compile-step, or quantifier budgets
 * (`maxGroupDepth <= 8`, `maxStates <= 512`, `maxCompileSteps <= 2048`,
 * `maxQuantifierBound <= 64`).
 *
 * Guarantees O(states * input.length) worst-case execution with zero backtracking:
 * each NFA state is evaluated at most once per character position via Int32Array
 * generation deduplication.
 *
 * @param {string} pattern
 * @returns {((input: string) => boolean) | null}
 */
export function compileLinearRegex(pattern) {
  if (typeof pattern !== 'string' || pattern.length === 0 || pattern.length > A2UI_LIMITS.maxRegexPatternLength) {
    return null;
  }
  if (CONTROL_CHAR_RE.test(pattern) || !isValidUtf8String(pattern)) return null;

  /**
   * @typedef {{ type: 'empty' }
   *   | { type: 'char', code: number }
   *   | { type: 'dot' }
   *   | { type: 'shorthand', code: string }
   *   | { type: 'class', cls: ParsedCharClass }
   *   | { type: 'anchor', kind: '^' | '$' | 'b' | 'B' }
   *   | { type: 'seq', parts: RegexAst[] }
   *   | { type: 'alt', branches: RegexAst[] }
   *   | { type: 'quant', child: RegexAst, min: number, max: number }} RegexAst
   */

  let pos = 0;
  let depth = 0;
  const seenGroupNames = new Set();

  /** @returns {RegexAst | null} */
  function parseAlt() {
    const first = parseSeq();
    if (!first) return null;
    if (pos >= pattern.length || pattern[pos] !== '|') return first;
    /** @type {RegexAst[]} */
    const branches = [first];
    while (pos < pattern.length && pattern[pos] === '|') {
      pos += 1;
      const branch = parseSeq();
      if (!branch) return null;
      branches.push(branch);
    }
    return { type: 'alt', branches };
  }

  /** @returns {RegexAst | null} */
  function parseSeq() {
    /** @type {RegexAst[]} */
    const parts = [];
    while (pos < pattern.length) {
      const ch = pattern[pos];
      if (ch === '|' || ch === ')') break;

      if (ch === '^' || ch === '$') {
        pos += 1;
        if (readRegexQuantifier(pattern, pos, MAX_REGEX_QUANTIFIER_BOUND) !== null) return null;
        parts.push({ type: 'anchor', kind: ch });
        continue;
      }

      /** @type {RegexAst} */
      let atom;
      if (ch === '\\') {
        const esc = parseRegexEscape(pattern, pos, false);
        if (!esc) return null;
        pos = esc.next;
        if (esc.kind === 'anchor') {
          if (readRegexQuantifier(pattern, pos, MAX_REGEX_QUANTIFIER_BOUND) !== null) return null;
          parts.push({ type: 'anchor', kind: esc.code });
          continue;
        }
        atom = esc.kind === 'char'
          ? { type: 'char', code: esc.code }
          : { type: 'shorthand', code: esc.code };
      } else if (ch === '[') {
        const parsed = parseCharClass(pattern, pos);
        if (!parsed) return null;
        pos = parsed.next;
        atom = { type: 'class', cls: parsed.cls };
      } else if (ch === '(') {
        if (depth >= MAX_REGEX_GROUP_DEPTH) return null;
        pos += 1;
        if (pattern[pos] === '?') {
          const after = pattern.slice(pos + 1);
          if (after.startsWith(':')) {
            pos += 2;
          } else if (after.startsWith('<') && !after.startsWith('<=') && !after.startsWith('<!')) {
            const endName = pattern.indexOf('>', pos + 2);
            if (endName === -1) return null;
            const groupName = pattern.slice(pos + 2, endName);
            if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(groupName) || seenGroupNames.has(groupName)) {
              return null;
            }
            seenGroupNames.add(groupName);
            pos = endName + 1;
          } else {
            return null;
          }
        }
        depth += 1;
        const inner = parseAlt();
        depth -= 1;
        if (!inner || pattern[pos] !== ')') return null;
        pos += 1;
        atom = inner;
      } else if (ch === '.') {
        pos += 1;
        atom = { type: 'dot' };
      } else if (ch === '*' || ch === '+' || ch === '?') {
        return null;
      } else if (ch === '{' && readRegexQuantifier(pattern, pos, MAX_REGEX_QUANTIFIER_BOUND) !== null) {
        return null;
      } else {
        atom = { type: 'char', code: pattern.charCodeAt(pos) };
        pos += 1;
      }

      const quant = readRegexQuantifier(pattern, pos, MAX_REGEX_QUANTIFIER_BOUND);
      if (quant === 'invalid') return null;
      if (quant !== null) {
        pos = quant.next;
        parts.push({ type: 'quant', child: atom, min: quant.min, max: quant.max });
      } else {
        parts.push(atom);
      }
    }
    if (parts.length === 0) return { type: 'empty' };
    return parts.length === 1 ? parts[0] : { type: 'seq', parts };
  }

  const ast = parseAlt();
  if (!ast || pos !== pattern.length) return null;

  /** @param {RegexAst} node @returns {boolean} */
  function isStartAnchored(node) {
    if (node.type === 'anchor') return node.kind === '^';
    if (node.type === 'seq') return node.parts.length > 0 && isStartAnchored(node.parts[0]);
    if (node.type === 'alt') return node.branches.length > 0 && node.branches.every(isStartAnchored);
    if (node.type === 'quant') return node.min >= 1 && isStartAnchored(node.child);
    return false;
  }

  /** @type {Array<{ op: number, out1: number, out2: number, code: number, sh: string, cls: ParsedCharClass | null }>} */
  const states = [{ op: NFA_MATCH, out1: -1, out2: -1, code: 0, sh: '', cls: null }];
  let compileSteps = 0;
  let overflow = false;

  /** @type {Map<RegexAst, boolean>} */
  const zeroStateCache = new Map();

  /**
   * Return `true` when `node` unconditionally matches the empty string without
   * consuming characters or checking assertions, so compiling it emits zero NFA
   * states and repeating it under any quantifier is equivalent to `empty`.
   * Bounded by AST size (`<= maxRegexPatternLength`) via memoization.
   * @param {RegexAst} node
   * @returns {boolean}
   */
  function isZeroStateAst(node) {
    const cached = zeroStateCache.get(node);
    if (cached !== undefined) return cached;
    let result = false;
    switch (node.type) {
      case 'empty':
        result = true;
        break;
      case 'quant':
        result = node.max === 0 || isZeroStateAst(node.child);
        break;
      case 'seq':
        result = node.parts.every(isZeroStateAst);
        break;
      case 'alt':
        result = node.branches.length > 0 && node.branches.every(isZeroStateAst);
        break;
      default:
        result = false;
        break;
    }
    zeroStateCache.set(node, result);
    return result;
  }

  /**
   * @param {number} op
   * @param {number} out1
   * @param {number} out2
   * @param {number} code
   * @param {string} sh
   * @param {ParsedCharClass | null} cls
   */
  function addState(op, out1, out2, code = 0, sh = '', cls = null) {
    if (states.length >= MAX_REGEX_NFA_STATES) {
      overflow = true;
      return -1;
    }
    const id = states.length;
    states.push({ op, out1, out2, code, sh, cls });
    return id;
  }

  /**
   * Continuation-passing Thompson NFA construction returning the entry state index.
   * @param {RegexAst} node
   * @param {number} nextState
   * @returns {number}
   */
  function compileNode(node, nextState) {
    if (overflow || ++compileSteps > MAX_REGEX_COMPILE_STEPS) {
      overflow = true;
      return -1;
    }
    switch (node.type) {
      case 'empty':
        return nextState;
      case 'char':
        return addState(NFA_CHAR, nextState, -1, node.code);
      case 'dot':
        return addState(NFA_DOT, nextState, -1);
      case 'shorthand':
        return addState(NFA_SHORTHAND, nextState, -1, 0, node.code);
      case 'class':
        return addState(NFA_CLASS, nextState, -1, 0, '', node.cls);
      case 'anchor': {
        const op = node.kind === '^'
          ? NFA_ASSERT_START
          : node.kind === '$'
            ? NFA_ASSERT_END
            : node.kind === 'b'
              ? NFA_ASSERT_WB
              : NFA_ASSERT_NWB;
        return addState(op, nextState, -1);
      }
      case 'seq': {
        let cur = nextState;
        for (let idx = node.parts.length - 1; idx >= 0; idx -= 1) {
          cur = compileNode(node.parts[idx], cur);
          if (cur < 0) return -1;
        }
        return cur;
      }
      case 'alt': {
        let cur = compileNode(node.branches[node.branches.length - 1], nextState);
        if (cur < 0) return -1;
        for (let idx = node.branches.length - 2; idx >= 0; idx -= 1) {
          const left = compileNode(node.branches[idx], nextState);
          if (left < 0) return -1;
          cur = addState(NFA_SPLIT, left, cur);
          if (cur < 0) return -1;
        }
        return cur;
      }
      case 'quant': {
        if (node.max === 0 || isZeroStateAst(node.child)) return nextState;
        let cur = nextState;
        if (node.max === Infinity) {
          const split = addState(NFA_SPLIT, -1, nextState);
          if (split < 0) return -1;
          const body = compileNode(node.child, split);
          if (body < 0) return -1;
          states[split].out1 = body;
          cur = node.min === 0 ? split : body;
          const mandatory = node.min > 1 ? node.min - 1 : 0;
          for (let k = 0; k < mandatory; k += 1) {
            cur = compileNode(node.child, cur);
            if (cur < 0) return -1;
          }
          return cur;
        }
        const optCount = node.max - node.min;
        for (let k = 0; k < optCount; k += 1) {
          const copy = compileNode(node.child, cur);
          if (copy < 0) return -1;
          cur = addState(NFA_SPLIT, copy, nextState);
          if (cur < 0) return -1;
        }
        for (let k = 0; k < node.min; k += 1) {
          cur = compileNode(node.child, cur);
          if (cur < 0) return -1;
        }
        return cur;
      }
      default:
        return -1;
    }
  }

  const startState = compileNode(ast, 0);
  if (overflow || startState < 0) return null;

  const anchoredStart = isStartAnchored(ast);
  const stateCount = states.length;
  const visitedGen = new Int32Array(stateCount);
  const epsStack = new Int32Array(stateCount);
  let currBuf = new Int32Array(stateCount);
  let nextBuf = new Int32Array(stateCount);
  let gen = 0;

  /**
   * Expand zero-width epsilon/assertion transitions from `entry` at string offset `offset`.
   * Marks `visitedGen[s] = gen` on push so every state is visited at most once per step
   * (preventing stack overflow and terminating zero-width loops in O(states)).
   * Returns `-1` immediately if `NFA_MATCH` is reached.
   * @param {number} entry
   * @param {number} offset
   * @param {number} len
   * @param {string} input
   * @param {Int32Array} outList
   * @param {number} outCount
   * @returns {number}
   */
  function addClosure(entry, offset, len, input, outList, outCount) {
    if (visitedGen[entry] === gen) return outCount;
    visitedGen[entry] = gen;
    let top = 0;
    epsStack[top++] = entry;
    while (top > 0) {
      const s = epsStack[--top];
      const st = states[s];
      switch (st.op) {
        case NFA_MATCH:
          return -1;
        case NFA_SPLIT:
          if (st.out2 >= 0 && visitedGen[st.out2] !== gen) {
            visitedGen[st.out2] = gen;
            epsStack[top++] = st.out2;
          }
          if (st.out1 >= 0 && visitedGen[st.out1] !== gen) {
            visitedGen[st.out1] = gen;
            epsStack[top++] = st.out1;
          }
          break;
        case NFA_ASSERT_START:
          if (offset === 0 && visitedGen[st.out1] !== gen) {
            visitedGen[st.out1] = gen;
            epsStack[top++] = st.out1;
          }
          break;
        case NFA_ASSERT_END:
          if (offset === len && visitedGen[st.out1] !== gen) {
            visitedGen[st.out1] = gen;
            epsStack[top++] = st.out1;
          }
          break;
        case NFA_ASSERT_WB: {
          const prevW = offset > 0 && isWordCharCode(input.charCodeAt(offset - 1));
          const nextW = offset < len && isWordCharCode(input.charCodeAt(offset));
          if (prevW !== nextW && visitedGen[st.out1] !== gen) {
            visitedGen[st.out1] = gen;
            epsStack[top++] = st.out1;
          }
          break;
        }
        case NFA_ASSERT_NWB: {
          const prevW = offset > 0 && isWordCharCode(input.charCodeAt(offset - 1));
          const nextW = offset < len && isWordCharCode(input.charCodeAt(offset));
          if (prevW === nextW && visitedGen[st.out1] !== gen) {
            visitedGen[st.out1] = gen;
            epsStack[top++] = st.out1;
          }
          break;
        }
        default:
          outList[outCount++] = s;
          break;
      }
    }
    return outCount;
  }

  /** @param {string} input @returns {boolean} */
  return function testLinearRegex(input) {
    if (typeof input !== 'string') return false;
    const len = input.length;
    gen += 1;
    if (gen >= 0x7fffffff) {
      visitedGen.fill(0);
      gen = 1;
    }
    let currLen = addClosure(startState, 0, len, input, currBuf, 0);
    if (currLen < 0) return true;

    for (let offset = 0; offset < len; offset += 1) {
      if (currLen === 0 && anchoredStart) return false;
      const chCode = input.charCodeAt(offset);
      const nextOffset = offset + 1;
      gen += 1;
      if (gen >= 0x7fffffff) {
        visitedGen.fill(0);
        gen = 1;
      }
      let nextLen = 0;

      for (let j = 0; j < currLen; j += 1) {
        const st = states[currBuf[j]];
        let matched = false;
        if (st.op === NFA_CHAR) {
          matched = chCode === st.code;
        } else if (st.op === NFA_DOT) {
          matched = !isLineTerminatorCode(chCode);
        } else if (st.op === NFA_SHORTHAND) {
          matched = matchesShorthandCode(st.sh, chCode);
        } else if (st.op === NFA_CLASS && st.cls !== null) {
          matched = matchesCharClassCode(st.cls, chCode);
        }
        if (matched) {
          nextLen = addClosure(st.out1, nextOffset, len, input, nextBuf, nextLen);
          if (nextLen < 0) return true;
        }
      }

      if (!anchoredStart) {
        nextLen = addClosure(startState, nextOffset, len, input, nextBuf, nextLen);
        if (nextLen < 0) return true;
      }

      const tmp = currBuf;
      currBuf = nextBuf;
      nextBuf = tmp;
      currLen = nextLen;
    }

    return false;
  };
}

/**
 * Return `true` when `pattern` compiles under the bounded linear-time Thompson NFA.
 * @param {string} pattern
 * @returns {boolean}
 */
export function isSafeRegexPattern(pattern) {
  return compileLinearRegex(pattern) !== null;
}

/** @param {string} value */
function isValidEmail(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 320) return false;
  if (trimmed.includes('..')) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

/**
 * Parse a strict ISO calendar date `YYYY-MM-DD` and return UTC ms or `null`.
 * @param {string} str
 * @returns {number | null}
 */
function parseIsoDate(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return ms;
}

/**
 * Parse a strict ISO time `HH:MM` or `HH:MM:SS` and return total seconds or `null`.
 * @param {string} str
 * @returns {number | null}
 */
function parseIsoTime(str) {
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(str);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  const second = m[3] !== undefined ? Number(m[3]) : 0;
  if (hour > 23 || minute > 59 || second > 59) return null;
  return hour * 3600 + minute * 60 + second;
}

/**
 * Parse a strict ISO datetime `YYYY-MM-DDTHH:MM(:SS(.frac)?)?(Z|[+-]HH:MM)?` into UTC ms or `null`.
 * With `asWritten`, the offset is ignored, so UTC accessors return the date and time as written.
 * @param {string} str
 * @param {boolean} [asWritten]
 * @returns {number | null}
 */
function parseIsoDateTime(str, asWritten = false) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2})?)(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(str);
  if (!m) return null;
  const dateMs = parseIsoDate(m[1]);
  const timeSec = parseIsoTime(m[2]);
  if (dateMs === null || timeSec === null) return null;
  let offsetMin = 0;
  if (m[4] && m[4] !== 'Z') {
    const sign = m[4][0] === '+' ? 1 : -1;
    const oh = Number(m[4].slice(1, 3));
    const om = Number(m[4].slice(-2));
    if (oh > 23 || om > 59) return null;
    offsetMin = sign * (oh * 60 + om);
  }
  const ms = dateMs + timeSec * 1000 + Math.floor(Number(m[3] ?? 0) * 1000);
  return asWritten ? ms : ms - offsetMin * 60 * 1000;
}

/**
 * Validate a strict ISO-8601 / RFC 3339 timestamp (`YYYY-MM-DDTHH:MM:SS(.frac)?(Z|[+-]HH:MM)`).
 * @param {string} str
 * @returns {boolean}
 */
function isValidIsoTimestamp(str) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/.exec(str);
  if (!m) return false;
  if (parseIsoDate(m[1]) === null || parseIsoTime(m[2]) === null) return false;
  if (m[3] !== 'Z') {
    const oh = Number(m[3].slice(1, 3));
    const om = Number(m[3].slice(4, 6));
    if (oh > 23 || om > 59) return false;
  }
  return true;
}

/**
 * Parse a DateTimeInput value according to `enableDate` / `enableTime`.
 * @param {string} str
 * @param {boolean} enableDate
 * @param {boolean} enableTime
 * @returns {number | null}
 */
function parseDateTimeValue(str, enableDate, enableTime) {
  if (typeof str !== 'string') return null;
  if (enableDate && enableTime) return parseIsoDateTime(str);
  if (enableDate) return parseIsoDate(str);
  if (enableTime) return parseIsoTime(str);
  return null;
}

/**
 * Show a value as text the way A2UI does: nothing for `null`, and JSON for objects and lists.
 * @param {unknown} value
 * @returns {string}
 */
export function a2uiText(value) {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/**
 * Turn a number into the text that a text field shows for it, and leave other values as they are.
 * @param {unknown} value
 */
function numberAsText(value) {
  return typeof value === 'number' ? String(value) : value;
}

/**
 * Read a number, or text in decimal notation. Everything else, such as `""`, `"0x10"`, or `true`, is `NaN`.
 * @param {unknown} value
 * @returns {number}
 */
function toNumber(value) {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && /^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?\s*$/i.test(value)
    ? Number(value)
    : NaN;
}

/**
 * Create an `Intl` formatter. A missing or invalid locale falls back to US English.
 * @template F, O
 * @param {new (locale: string, options?: O) => F} Formatter
 * @param {unknown} locale
 * @param {O} [options]
 * @returns {F}
 */
function intl(Formatter, locale, options) {
  try {
    return new Formatter(/** @type {string} */ (locale) || 'en-US', options);
  } catch {
    return new Formatter('en-US', options);
  }
}

/**
 * Format `args.value` as a number or, with `style`, as an amount of money.
 * @param {Record<string, unknown>} args
 * @param {Intl.NumberFormatOptions} [style]
 */
function formatAmount(args, style) {
  const n = toNumber(args?.value);
  if (!Number.isFinite(n)) return '';
  const decimals = /** @type {number} */ (args.decimals);
  const digits = Number.isInteger(decimals) && decimals >= 0 && decimals <= 20 ? decimals : undefined;
  return intl(Intl.NumberFormat, args.locale, {
    ...style,
    useGrouping: args.grouping !== false,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

/** Canvas's own names for date formats, next to the official patterns. */
const DATE_PRESETS = Object.freeze({
  short: { month: 'numeric', day: 'numeric', year: '2-digit' },
  medium: { month: 'short', day: 'numeric', year: 'numeric' },
  long: { month: 'long', day: 'numeric', year: 'numeric' },
  full: { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' },
});

/** Numbers that the letters of a Unicode date pattern stand for. */
const DATE_FIELDS = Object.freeze({
  y: (/** @type {Date} */ date) => date.getUTCFullYear(),
  M: (/** @type {Date} */ date) => date.getUTCMonth() + 1,
  d: (/** @type {Date} */ date) => date.getUTCDate(),
  H: (/** @type {Date} */ date) => date.getUTCHours(),
  h: (/** @type {Date} */ date) => date.getUTCHours() % 12 || 12,
  m: (/** @type {Date} */ date) => date.getUTCMinutes(),
  s: (/** @type {Date} */ date) => date.getUTCSeconds(),
});

/**
 * Format a date with a Unicode pattern such as `EEEE, MMM d 'at' h:mm a`, or return `null` when the
 * pattern has a letter that A2UI doesn't define.
 * @param {Date} date
 * @param {string} pattern
 * @param {unknown} locale
 * @returns {string | null}
 */
function formatDatePattern(date, pattern, locale) {
  let known = true;
  const text = pattern.replace(/'((?:[^']|'')*)'|([A-Za-z])\2*/g, (letters, quoted, letter) => {
    if (letter === undefined) return quoted.replace(/''/g, "'") || "'";
    if (letter === 'a') return date.getUTCHours() < 12 ? 'AM' : 'PM';
    if (letter === 'E' || letters.startsWith('MMM')) {
      const name = letters.length > 3 ? 'long' : 'short';
      return intl(Intl.DateTimeFormat, locale, { timeZone: 'UTC', [letter === 'E' ? 'weekday' : 'month']: name }).format(date);
    }
    if (!Object.hasOwn(DATE_FIELDS, letter)) {
      known = false;
      return '';
    }
    const digits = String(DATE_FIELDS[/** @type {keyof typeof DATE_FIELDS} */ (letter)](date));
    return letters === 'yy' ? digits.slice(-2) : digits.padStart(letters.length, '0');
  });
  return known ? text : null;
}

/**
 * Read a boolean the way A2UI rules do: an object with `valid` counts by that field.
 * @param {unknown} value
 */
function isValid(value) {
  return isPlainObject(value) && Object.hasOwn(value, 'valid') ? value.valid === true : Boolean(value);
}

/**
 * Default 13 A2UI v1.0 Basic Catalog client-side functions.
 * @type {Readonly<Record<string, (args: Record<string, unknown>, ctx?: { dataModel?: Record<string, unknown> }) => unknown>>}
 */
const DEFAULT_FUNCTIONS = Object.freeze({
  // Validation (5)
  required(args) {
    const value = args?.value;
    if (value === undefined || value === null) return false;
    if (typeof value === 'string') return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'boolean') return value === true;
    if (typeof value === 'number') return Number.isFinite(value);
    if (isPlainObject(value)) return Object.keys(value).length > 0;
    return false;
  },
  regex(args) {
    const value = numberAsText(args?.value);
    const pattern = args?.pattern;
    if (typeof value !== 'string' || value.length > A2UI_LIMITS.maxRegexInputLength) return false;
    if (typeof pattern !== 'string') return false;
    const matcher = compileLinearRegex(pattern);
    return matcher !== null ? matcher(value) : false;
  },
  length(args) {
    const value = numberAsText(args?.value);
    let len = 0;
    if (typeof value === 'string' || Array.isArray(value)) {
      len = value.length;
    } else if (value === undefined || value === null) {
      len = 0;
    } else {
      return false;
    }
    if (typeof args?.min === 'number' && Number.isFinite(args.min) && len < args.min) return false;
    if (typeof args?.max === 'number' && Number.isFinite(args.max) && len > args.max) return false;
    return true;
  },
  numeric(args) {
    const n = toNumber(args?.value);
    if (!Number.isFinite(n)) return false;
    if (typeof args?.min === 'number' && Number.isFinite(args.min) && n < args.min) return false;
    if (typeof args?.max === 'number' && Number.isFinite(args.max) && n > args.max) return false;
    return true;
  },
  email(args) {
    return isValidEmail(/** @type {string} */ (args?.value));
  },

  // Formatting (5)
  // `resolveDynamic` has already split a literal template into parts and resolved each of them.
  formatString(args) {
    return [args?.value ?? args?.template].flat().map(a2uiText).join('');
  },
  formatNumber(args) {
    return formatAmount(args);
  },
  formatCurrency(args) {
    const currency = String(args?.currency ?? 'USD').toUpperCase();
    if (/^[A-Z]{3}$/.test(currency)) return formatAmount(args, { style: 'currency', currency });
    // Not a currency code: show what the author wrote, never another currency's symbol.
    return formatAmount(args, { style: 'currency', currency: 'USD', currencyDisplay: 'code' }).replace('USD', () => currency);
  },
  formatDate(args) {
    const value = typeof args?.value === 'string' ? args.value.trim() : args?.value;
    const read = (/** @type {boolean} */ asWritten) => new Date(typeof value === 'string'
      ? parseIsoDate(value) ?? parseIsoDateTime(value, asWritten) ?? NaN
      : typeof value === 'number' ? value : NaN);
    const date = read(true);
    if (Number.isNaN(date.getTime())) return '';
    const format = typeof args.format === 'string' && args.format ? args.format : 'medium';
    if (format === 'ISO') return read(false).toISOString();
    if (format === 'iso') return date.toISOString().slice(0, 10);
    const preset = Object.hasOwn(DATE_PRESETS, format);
    return (preset ? null : formatDatePattern(date, format, args.locale))
      ?? intl(Intl.DateTimeFormat, args.locale, {
        timeZone: 'UTC',
        .../** @type {Intl.DateTimeFormatOptions} */ (
          DATE_PRESETS[/** @type {keyof typeof DATE_PRESETS} */ (preset ? format : 'medium')]
        ),
      }).format(date);
  },
  pluralize(args) {
    const n = toNumber(args?.value ?? args?.count);
    const exact = ['zero', 'one', 'two'][n];
    const form = exact && args[exact] !== undefined ? exact
      : Number.isFinite(n) ? intl(Intl.PluralRules, args.locale).select(n) : 'other';
    return a2uiText(args[form] ?? args.other);
  },

  // Boolean logic (3)
  and(args) {
    const values = args?.values;
    if (!Array.isArray(values)) return false;
    return values.every(isValid);
  },
  or(args) {
    const values = args?.values;
    if (!Array.isArray(values)) return false;
    return values.some(isValid);
  },
  not(args) {
    return !isValid(args?.value);
  },
});

/**
 * Default 15 supported A2UI v1.0 Basic Catalog component descriptors.
 * @type {Readonly<Record<string, { kind: 'interactive' | 'layout' | 'display', excluded?: false }>>}
 */
const DEFAULT_COMPONENTS = Object.freeze({
  // Interactive (7)
  ChoicePicker: Object.freeze({ kind: 'interactive' }),
  CheckBox: Object.freeze({ kind: 'interactive' }),
  TextField: Object.freeze({ kind: 'interactive' }),
  Slider: Object.freeze({ kind: 'interactive' }),
  DateTimeInput: Object.freeze({ kind: 'interactive' }),
  Tabs: Object.freeze({ kind: 'interactive' }),
  Button: Object.freeze({ kind: 'interactive' }),
  // Layout & Display (8)
  Column: Object.freeze({ kind: 'layout' }),
  Row: Object.freeze({ kind: 'layout' }),
  List: Object.freeze({ kind: 'layout' }),
  Card: Object.freeze({ kind: 'layout' }),
  Divider: Object.freeze({ kind: 'display' }),
  Text: Object.freeze({ kind: 'display' }),
  Icon: Object.freeze({ kind: 'display' }),
  Modal: Object.freeze({ kind: 'layout' }),
});

/**
 * @typedef {object} A2uiComponentDescriptor
 * @property {'interactive'|'layout'|'display'} [kind]
 * @property {boolean} [excluded]
 * @property {string} [reason]
 * @property {(component: Record<string, unknown>) => string[]} [getChildren]
 * @property {(component: Record<string, unknown>, value: unknown, dataModel: Record<string, unknown>) => string | null} [validate]
 * @property {(component: Record<string, unknown>, value: unknown, dataModel: Record<string, unknown>) => { label: string, value: string } | null} [summarize]
 */

/**
 * @typedef {(args: Record<string, unknown>, ctx?: { dataModel?: Record<string, unknown> }) => unknown} A2uiFunction
 */

/**
 * @typedef {object} A2uiCatalogEntry
 * @property {string} catalogId
 * @property {Readonly<Record<string, Readonly<A2uiComponentDescriptor>>>} components
 * @property {Readonly<Record<string, A2uiFunction>>} functions
 */

/**
 * @typedef {object} A2uiRegistry
 * @property {string} catalogId
 * @property {readonly string[]} supportedCatalogIds
 * @property {Readonly<Record<string, Readonly<A2uiComponentDescriptor>>>} components
 * @property {Readonly<Record<string, A2uiFunction>>} functions
 * @property {Readonly<Record<string, Readonly<A2uiCatalogEntry>>>} catalogs
 * @property {typeof A2UI_EXCLUDED_COMPONENTS} excludedComponents
 * @property {typeof A2UI_EXCLUDED_FUNCTIONS} excludedFunctions
 */

/**
 * Validate and copy component descriptors into `target`, rejecting excluded offline capabilities.
 * @param {unknown} rawComponents
 * @param {Record<string, Readonly<A2uiComponentDescriptor>>} target
 */
function mergeRegistryComponents(rawComponents, target) {
  if (!isPlainObject(rawComponents)) {
    throw new A2uiError('invalid_envelope', 'Registry component extensions must be a plain object.');
  }
  for (const key of Object.getOwnPropertyNames(rawComponents)) {
    assertSafeKey(key);
    if (Object.hasOwn(A2UI_EXCLUDED_COMPONENTS, key)) {
      throw new A2uiError('excluded_component', `Component "${key}" is excluded under Canvas offline policy.`);
    }
    const desc = rawComponents[key];
    if (!isPlainObject(desc)) {
      throw new A2uiError('invalid_component', `Component descriptor for "${key}" must be an object.`);
    }
    target[key] = Object.freeze({ kind: 'interactive', ...desc });
  }
}

/**
 * Validate and copy function entries into `target`, rejecting excluded offline capabilities.
 * @param {unknown} rawFunctions
 * @param {Record<string, A2uiFunction>} target
 */
function mergeRegistryFunctions(rawFunctions, target) {
  if (!isPlainObject(rawFunctions)) {
    throw new A2uiError('invalid_envelope', 'Registry function extensions must be a plain object.');
  }
  for (const key of Object.getOwnPropertyNames(rawFunctions)) {
    assertSafeKey(key);
    if (Object.hasOwn(A2UI_EXCLUDED_FUNCTIONS, key)) {
      throw new A2uiError('excluded_action', `Function "${key}" is excluded under Canvas offline policy.`);
    }
    const fn = rawFunctions[key];
    if (typeof fn !== 'function') {
      throw new A2uiError('invalid_envelope', `Registry function "${key}" must be callable.`);
    }
    target[key] = /** @type {A2uiFunction} */ (fn);
  }
}

/**
 * Create a surface-agnostic internal A2UI v1.0 component & function registry.
 * Accepts optional internal overrides/extensions and named custom `catalogs` on top of
 * the frozen Basic Catalog defaults. Excluded offline-policy capabilities (`Image`,
 * `Video`, `AudioPlayer`, `openUrl`) cannot be re-enabled in any catalog.
 * @param {{
 *   catalogId?: string,
 *   components?: Record<string, A2uiComponentDescriptor>,
 *   functions?: Record<string, A2uiFunction>,
 *   catalogs?: Record<string, { components?: Record<string, A2uiComponentDescriptor>, functions?: Record<string, A2uiFunction> }>,
 * }} [extensions]
 * @returns {Readonly<A2uiRegistry>}
 */
export function createA2uiRegistry(extensions = {}) {
  if (!isPlainObject(extensions)) {
    throw new A2uiError('invalid_envelope', 'Registry extensions must be a plain object.');
  }
  const catalogId = extensions.catalogId === undefined
    ? DEFAULT_A2UI_CATALOG_ID
    : checkString(extensions.catalogId, { maxBytes: 512, code: 'invalid_envelope' });

  /** @type {Record<string, Readonly<A2uiComponentDescriptor>>} */
  const components = { ...DEFAULT_COMPONENTS };
  if (extensions.components !== undefined) {
    mergeRegistryComponents(extensions.components, components);
  }

  /** @type {Record<string, A2uiFunction>} */
  const functions = { ...DEFAULT_FUNCTIONS };
  if (extensions.functions !== undefined) {
    mergeRegistryFunctions(extensions.functions, functions);
  }

  /** @type {Record<string, Readonly<A2uiCatalogEntry>>} */
  const catalogs = {};
  /** @type {string[]} */
  const supportedCatalogIds = [catalogId];

  if (extensions.catalogs !== undefined) {
    if (!isPlainObject(extensions.catalogs)) {
      throw new A2uiError('invalid_envelope', 'Registry catalogs must be a plain object.');
    }
    for (const cid of Object.getOwnPropertyNames(extensions.catalogs)) {
      assertSafeKey(cid);
      checkString(cid, { maxBytes: 512, code: 'invalid_envelope' });
      const rawCat = extensions.catalogs[cid];
      if (!isPlainObject(rawCat)) {
        throw new A2uiError('invalid_envelope', `Catalog "${cid}" definition must be a plain object.`);
      }
      assertKeys(rawCat, ['components', 'functions']);
      /** @type {Record<string, Readonly<A2uiComponentDescriptor>>} */
      const catComponents = {};
      if (rawCat.components !== undefined) {
        mergeRegistryComponents(rawCat.components, catComponents);
        if (cid === catalogId) Object.assign(components, catComponents);
      }
      /** @type {Record<string, A2uiFunction>} */
      const catFunctions = {};
      if (rawCat.functions !== undefined) {
        mergeRegistryFunctions(rawCat.functions, catFunctions);
        if (cid === catalogId) Object.assign(functions, catFunctions);
      }
      catalogs[cid] = Object.freeze({
        catalogId: cid,
        components: Object.freeze(catComponents),
        functions: Object.freeze(catFunctions),
      });
      if (!supportedCatalogIds.includes(cid)) supportedCatalogIds.push(cid);
    }
  }

  return Object.freeze({
    catalogId,
    supportedCatalogIds: Object.freeze(supportedCatalogIds),
    components: Object.freeze(components),
    functions: Object.freeze(functions),
    catalogs: Object.freeze(catalogs),
    excludedComponents: A2UI_EXCLUDED_COMPONENTS,
    excludedFunctions: A2UI_EXCLUDED_FUNCTIONS,
  });
}

const DEFAULT_REGISTRY = createA2uiRegistry();

/** @param {string | undefined} cid @param {Readonly<A2uiRegistry>} registry */
function isCustomCatalogId(cid, registry) {
  return cid !== undefined && cid !== registry.catalogId && cid !== DEFAULT_A2UI_CATALOG_ID;
}

/**
 * Return `true` when `node` resolves to a custom (non-Basic) catalog component,
 * matching `normalizeComponent`'s exact catalog resolution rules.
 * @param {Readonly<Record<string, unknown>>} node
 * @param {Readonly<A2uiRegistry>} registry
 * @param {string} [surfaceCatalogId]
 * @returns {boolean}
 */
function isCustomCatalogNode(node, registry, surfaceCatalogId) {
  const cid = typeof node['@catalogId'] === 'string' ? node['@catalogId'] : undefined;
  if (isCustomCatalogId(cid, registry)) return true;
  const comp = typeof node.component === 'string' ? node.component : '';
  return (
    cid === undefined
    && Boolean(comp)
    && isCustomCatalogId(surfaceCatalogId, registry)
    && Boolean(registry.catalogs)
    && Object.hasOwn(registry.catalogs, /** @type {string} */ (surfaceCatalogId))
    && Object.hasOwn(registry.catalogs[/** @type {string} */ (surfaceCatalogId)].components, comp)
  );
}

/**
 * Look up a component descriptor honoring per-component `@catalogId` and surface `catalogId`.
 * @param {Readonly<Record<string, unknown>>} node
 * @param {Readonly<A2uiRegistry>} registry
 * @param {string} [surfaceCatalogId]
 * @returns {Readonly<A2uiComponentDescriptor> | undefined}
 */
function lookupComponentDescriptor(node, registry, surfaceCatalogId) {
  const comp = typeof node.component === 'string' ? node.component : '';
  if (!comp) return undefined;
  const cid = typeof node['@catalogId'] === 'string' ? node['@catalogId'] : undefined;
  if (cid !== undefined) {
    if (!isCustomCatalogId(cid, registry)) {
      return Object.hasOwn(registry.components, comp) ? registry.components[comp] : undefined;
    }
    const cat = registry.catalogs && Object.hasOwn(registry.catalogs, cid) ? registry.catalogs[cid] : undefined;
    return cat && Object.hasOwn(cat.components, comp) ? cat.components[comp] : undefined;
  }
  if (surfaceCatalogId && registry.catalogs && Object.hasOwn(registry.catalogs, surfaceCatalogId)) {
    const cat = registry.catalogs[surfaceCatalogId];
    if (Object.hasOwn(cat.components, comp)) return cat.components[comp];
  }
  return Object.hasOwn(registry.components, comp) ? registry.components[comp] : undefined;
}

/**
 * Look up a client-side function honoring optional active `catalogId` before default catalog.
 * @param {string} callName
 * @param {Readonly<A2uiRegistry>} registry
 * @param {string} [catalogId]
 * @returns {A2uiFunction | undefined}
 */
function lookupFunction(callName, registry, catalogId) {
  if (catalogId && registry.catalogs && Object.hasOwn(registry.catalogs, catalogId)) {
    const catFns = registry.catalogs[catalogId].functions;
    if (Object.hasOwn(catFns, callName)) return catFns[callName];
  }
  if (Object.hasOwn(registry.functions, callName)) return registry.functions[callName];
  return undefined;
}

/**
 * Return `true` when `value` is an A2UI path binding: official v1.0 `{ "@path": string }`
 * or legacy `{ "path": string }` with a single own key.
 * @param {unknown} value
 * @returns {value is ({ '@path': string } | { path: string })}
 */
export function isA2uiPathBinding(value) {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== 1) return false;
  const key = keys[0];
  return (key === '@path' || key === 'path') && typeof value[key] === 'string';
}

/**
 * Extract the RFC 6901 pointer from an official `{ "@path": ... }` or legacy `{ "path": ... }` binding.
 * @param {unknown} value
 * @returns {string | null}
 */
export function getA2uiPath(value) {
  if (!isA2uiPathBinding(value)) return null;
  return typeof value['@path'] === 'string'
    ? value['@path']
    : /** @type {{ path: string }} */ (value).path;
}

/**
 * Return `true` when `value` is an A2UI function call expression: official v1.0
 * `{ "@call": string, args?, returnType? }` or legacy `{ "call": string, args?, returnType? }`.
 * Rejects objects mixing `"@call"` and `"call"`.
 * @param {unknown} value
 * @returns {value is ({ '@call': string, args?: Record<string, unknown>, returnType?: string }
 *   | { call: string, args?: Record<string, unknown>, returnType?: string })}
 */
export function isA2uiFunctionCall(value) {
  if (!isPlainObject(value)) return false;
  const hasAt = Object.hasOwn(value, '@call');
  const hasLegacy = Object.hasOwn(value, 'call');
  if (hasAt === hasLegacy) return false;
  const callKey = hasAt ? '@call' : 'call';
  if (typeof value[callKey] !== 'string') return false;
  return Object.keys(value).every((k) => k === callKey || k === 'args' || k === 'returnType');
}

/** @param {Record<string, unknown>} value @returns {string} */
function getA2uiCallName(value) {
  return typeof value['@call'] === 'string'
    ? value['@call']
    : /** @type {string} */ (value.call);
}

/**
 * Reject objects that mix `@path`+`path`, mix `@call`+`call`, or misuse reserved `@path`/`@call` keys.
 * @param {Record<string, unknown>} value
 */
function assertNoMixedExprKeys(value) {
  if (Object.hasOwn(value, '@path') && Object.hasOwn(value, 'path')) {
    throw new A2uiError('invalid_component', 'Expression cannot mix "@path" and "path".');
  }
  if (Object.hasOwn(value, '@call') && Object.hasOwn(value, 'call')) {
    throw new A2uiError('invalid_component', 'Expression cannot mix "@call" and "call".');
  }
  if (Object.hasOwn(value, '@path') && !isA2uiPathBinding(value)) {
    throw new A2uiError('invalid_component', 'Invalid "@path" binding object.');
  }
  if (Object.hasOwn(value, '@call') && !isA2uiFunctionCall(value)) {
    throw new A2uiError('invalid_component', 'Invalid "@call" function expression.');
  }
}

const MAX_EXPRESSION_DEPTH = A2UI_LIMITS.maxDepth * 2;

/**
 * Split a `formatString` template into literal text and expressions. `${...}` holds a path, a function
 * call, a literal, or another `${...}`, and `\\${` stays text. With `values`, `{key}` is Canvas's own
 * shorthand for one of them.
 * @param {string} template
 * @param {unknown} [values]
 * @returns {unknown[]}
 */
function parseTemplate(template, values) {
  let pos = 0;
  /** @returns {never} */
  const fail = () => {
    const place = pos < template.length ? `at "${template.slice(pos, pos + 20)}"` : 'at its end';
    throw new A2uiError('invalid_component', `"formatString" has a mistake in \${...} ${place}.`);
  };
  /** @param {RegExp} pattern Sticky, so that it matches only at `pos`. */
  const take = (pattern) => {
    pattern.lastIndex = pos;
    const text = pattern.exec(template)?.[0] ?? '';
    pos += text.length;
    return text;
  };

  /** @param {number} depth @returns {unknown} */
  const readExpression = (depth) => {
    if (depth > MAX_EXPRESSION_DEPTH) {
      throw new A2uiError('max_depth_exceeded', '"formatString" nests too many expressions.');
    }
    take(/\s+/y);
    const value = readValue(depth);
    take(/\s+/y);
    return value;
  };
  /** @param {number} depth @returns {unknown} */
  const readValue = (depth) => {
    if (take(/\$\{/y)) return readInterpolation(depth + 1);
    const quoted = take(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/sy);
    if (quoted) {
      return quoted.slice(1, -1)
        .replace(/\\(.)/gs, (_, char) => (char === 'n' ? '\n' : char === 't' ? '\t' : char === 'r' ? '\r' : char));
    }
    const number = take(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iy);
    if (number) return Number(number);
    // Up to the closing brace, an absolute path may contain any key, as in `${/due date}`.
    const start = pos;
    const path = take(/\/[^{}(),'"]*/y);
    if (path && template[pos] === '}') return { path: path.trim() };
    pos = start;
    const name = take(/@?[\p{XID_Continue}/.-]+/uy);
    take(/\s+/y);
    if (!take(/\(/y)) {
      if (name.startsWith('@')) fail();
      return name === 'true' ? true : name === 'false' ? false : name === 'null' ? null : name && { path: name };
    }
    /** @type {Record<string, unknown>} */
    const args = {};
    take(/\s+/y);
    while (!take(/\)/y)) {
      const key = take(/\p{XID_Continue}+/uy);
      take(/\s+/y);
      if (!key || !take(/:/y)) fail();
      assertSafeKey(key);
      args[key] = readExpression(depth + 1);
      take(/,\s*/y);
    }
    return { call: name, args };
  };
  /** @param {number} depth @returns {unknown} */
  const readInterpolation = (depth) => {
    const value = readExpression(depth);
    if (!take(/\}/y)) fail();
    return value;
  };

  /** @param {string} key */
  const readShorthand = (key) => {
    const path = getA2uiPath(values);
    if (path !== null) return { path: `${path.replace(/\/$/, '')}/${key}` };
    return Object.hasOwn(/** @type {object} */ (values), key) ? /** @type {Record<string, unknown>} */ (values)[key] : '';
  };
  const marker = isPlainObject(values)
    ? /\\\$\{|\$\{(?![\w.-]+\})|\{([\w.-]+)\}/g
    : /\\?\$\{/g;
  /** @type {unknown[]} */
  const parts = [];
  for (;;) {
    marker.lastIndex = pos;
    const found = marker.exec(template);
    parts.push(template.slice(pos, found?.index));
    if (!found) return parts;
    pos = marker.lastIndex;
    parts.push(found[1] ? readShorthand(found[1]) : found[0] === '${' ? readInterpolation(0) : '${');
  }
}

/**
 * Split the literal template of a `formatString` call into parts. A template that comes from the data
 * stays as it is, because data is never read as an expression.
 * @param {string} callName
 * @param {Record<string, unknown>} args
 * @returns {Record<string, unknown>}
 */
function splitTemplate(callName, args) {
  const template = args.value ?? args.template;
  return callName === 'formatString' && typeof template === 'string'
    ? { value: parseTemplate(template, args.values) }
    : args;
}

/**
 * Resolve a dynamic A2UI v1.0 value: literal, `{ "@path" | "path" }` pointer, or `{ "@call" | "call", args }` expression.
 * A path without a leading `/` belongs to the root of the data. Inside a list, `expandA2uiSurface` has already made it absolute.
 * @param {unknown} expr
 * @param {Record<string, unknown>} dataModel
 * @param {Readonly<A2uiRegistry>} [registry]
 * @param {number} [depth]
 * @param {string} [catalogId]
 * @returns {unknown}
 */
export function resolveDynamic(expr, dataModel, registry = DEFAULT_REGISTRY, depth = 0, catalogId) {
  if (depth > MAX_EXPRESSION_DEPTH) {
    throw new A2uiError('max_depth_exceeded', 'Dynamic expression nesting exceeded safe bound.');
  }
  if (expr === null || expr === undefined || typeof expr !== 'object') return expr;
  if (Array.isArray(expr)) {
    return expr.map((item) => resolveDynamic(item, dataModel, registry, depth + 1, catalogId));
  }
  if (!isPlainObject(expr)) return expr;
  assertNoMixedExprKeys(expr);
  const ptr = getA2uiPath(expr);
  if (ptr !== null) {
    return getPointer(dataModel, absolutePath(ptr));
  }
  if (isA2uiFunctionCall(expr)) {
    const callName = getA2uiCallName(expr);
    assertSafeKey(callName);
    if (Object.hasOwn(registry.excludedFunctions, callName)) {
      throw new A2uiError('excluded_action', registry.excludedFunctions[/** @type {'openUrl'} */ (callName)].reason);
    }
    const fn = lookupFunction(callName, registry, catalogId);
    if (!fn) return undefined;
    const rawArgs = expr.args ?? {};
    if (!isPlainObject(rawArgs)) {
      throw new A2uiError('invalid_component', `Arguments for function "${callName}" must be a plain object.`);
    }
    const args = splitTemplate(callName, rawArgs);
    /** @type {Record<string, unknown>} */
    const resolvedArgs = {};
    for (const key of Object.getOwnPropertyNames(args)) {
      assertSafeKey(key);
      resolvedArgs[key] = resolveDynamic(args[key], dataModel, registry, depth + 1, catalogId);
    }
    return fn(resolvedArgs, { dataModel });
  }
  /** @type {Record<string, unknown>} */
  const resolvedObj = {};
  for (const key of Object.getOwnPropertyNames(expr)) {
    assertSafeKey(key);
    resolvedObj[key] = resolveDynamic(expr[key], dataModel, registry, depth + 1, catalogId);
  }
  return resolvedObj;
}

/**
 * Validate a dynamic expression statically during surface parsing (pointers, safe regexes, no `openUrl`).
 * @param {unknown} expr
 * @param {Readonly<A2uiRegistry>} registry
 * @param {number} [depth]
 * @param {number} [maxStringBytes]
 * @param {boolean} [knownOnly] Refuse unknown functions: a check with one would always fail, and in
 *   `${...}`, one would leave a silent gap in the text.
 */
function validateDynamicExpr(expr, registry, depth = 0, maxStringBytes = A2UI_LIMITS.maxStringLength, knownOnly = false) {
  if (depth > MAX_EXPRESSION_DEPTH) {
    throw new A2uiError('max_depth_exceeded', 'Dynamic expression exceeds maximum nesting depth.');
  }
  const validate = (/** @type {unknown} */ inner) => validateDynamicExpr(inner, registry, depth + 1, maxStringBytes, knownOnly);
  if (expr === null || expr === undefined) return;
  if (typeof expr === 'string') {
    checkString(expr, { allowEmpty: true, maxBytes: maxStringBytes });
    return;
  }
  if (typeof expr === 'boolean') return;
  if (typeof expr === 'number') {
    if (!Number.isFinite(expr)) throw new A2uiError('invalid_component', 'Non-finite literal in expression.');
    return;
  }
  if (Array.isArray(expr)) {
    if (expr.length > A2UI_LIMITS.maxListItems) {
      throw new A2uiError('max_list_items_exceeded', `Expression array exceeds maxListItems (${A2UI_LIMITS.maxListItems}).`);
    }
    for (const item of expr) validate(item);
    return;
  }
  if (isPlainObject(expr)) {
    assertNoMixedExprKeys(expr);
    const ptr = getA2uiPath(expr);
    if (ptr !== null) {
      parsePointer(absolutePath(ptr));
      return;
    }
    if (isA2uiFunctionCall(expr)) {
      const callName = getA2uiCallName(expr);
      assertSafeKey(callName);
      if (Object.hasOwn(registry.excludedFunctions, callName)) {
        throw new A2uiError('excluded_action', registry.excludedFunctions[/** @type {'openUrl'} */ (callName)].reason);
      }
      if (knownOnly && callName !== '@index'
        && ![registry, ...Object.values(registry.catalogs)].some(({ functions }) => Object.hasOwn(functions, callName))) {
        throw new A2uiError('invalid_component', `Unknown function "${callName}".`);
      }
      if (expr.returnType !== undefined) {
        checkString(expr.returnType, { maxBytes: 64 });
      }
      if (expr.args !== undefined && !isPlainObject(expr.args)) {
        throw new A2uiError('invalid_component', `Function "${callName}" args must be an object.`);
      }
      const args = expr.args ?? {};
      if (callName === 'regex' && typeof args.pattern === 'string') {
        if (compileLinearRegex(args.pattern) === null) {
          throw new A2uiError('unsafe_regex', 'The "pattern" of "regex" is too long or uses something unsupported, such as lookahead or a backreference.');
        }
      }
      for (const key of Object.getOwnPropertyNames(args)) {
        assertSafeKey(key);
        validate(args[key]);
      }
      const split = splitTemplate(callName, args);
      if (split !== args) {
        // `resolveDynamic` finds these parts two levels down, in the list that takes the place of the text.
        for (const part of /** @type {unknown[]} */ (split.value)) {
          validateDynamicExpr(part, registry, depth + 2, maxStringBytes, true);
        }
      }
      return;
    }
    const keys = Object.getOwnPropertyNames(expr);
    if (keys.length > A2UI_LIMITS.maxDataModelKeys) {
      throw new A2uiError('invalid_component', `Expression object exceeds maxDataModelKeys (${A2UI_LIMITS.maxDataModelKeys}).`);
    }
    for (const key of keys) {
      assertSafeKey(key);
      validate(expr[key]);
    }
    return;
  }
  throw new A2uiError('invalid_component', 'Invalid dynamic expression object.');
}

/**
 * Read a field under its official name or under Canvas's older name, but never under both.
 * @param {Record<string, unknown>} raw
 * @param {string} official
 * @param {string} older
 */
function readEither(raw, official, older) {
  const names = [official, older].filter((name) => Object.hasOwn(raw, name));
  if (names.length > 1) {
    throw new A2uiError('invalid_component', `Use either "${official}" or "${older}", not both.`);
  }
  return raw[names[0]];
}

/**
 * Validate the dynamic string `raw[key]` (literal string, `{ "@path" | "path" }`, or `{ "@call" | "call", args }`).
 * @param {Record<string, unknown>} raw
 * @param {string} key
 * @param {Readonly<A2uiRegistry>} registry
 * @param {{ required?: boolean, maxStringBytes?: number }} [opts]
 */
function normalizeDynamicString(raw, key, registry, opts = {}) {
  const maxStringBytes = opts.maxStringBytes ?? A2UI_LIMITS.maxStringLength;
  const value = raw[key];
  if (value === undefined && !opts.required) return undefined;
  if (typeof value === 'string') {
    return checkString(value, { allowEmpty: true, maxBytes: maxStringBytes, name: key });
  }
  if (isPlainObject(value)) assertNoMixedExprKeys(value);
  if (isA2uiPathBinding(value) || isA2uiFunctionCall(value)) {
    validateDynamicExpr(value, registry, 0, maxStringBytes);
    return cloneExpr(value);
  }
  throw new A2uiError('invalid_component', `"${key}" must be text or an expression.`);
}

/**
 * Safely clone a validated dynamic expression or literal, normalizing official v1.0
 * `{ "@path" }` and `{ "@call" }` bindings onto internal `{ path }` / `{ call }` shapes
 * so untouched frontend renderers stay compatible.
 * @param {unknown} value
 * @returns {unknown}
 */
function cloneExpr(value) {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cloneExpr);
  if (isPlainObject(value)) {
    assertNoMixedExprKeys(value);
    const ptr = getA2uiPath(value);
    if (ptr !== null) return { path: ptr };
    if (isA2uiFunctionCall(value)) {
      /** @type {Record<string, unknown>} */
      const out = { call: getA2uiCallName(value) };
      if (value.args !== undefined) out.args = cloneExpr(value.args);
      if (value.returnType !== undefined) out.returnType = cloneExpr(value.returnType);
      return out;
    }
  }
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    assertSafeKey(key);
    out[key] = cloneExpr(/** @type {Record<string, unknown>} */ (value)[key]);
  }
  return out;
}

/**
 * Normalize a component's `@checks` (or older `checks`) array. Supports both canonical A2UI v1.0
 * `{ condition, message? }` and shorthand `{ "@call" | "call", args?, message? }`.
 * @param {Record<string, unknown>} raw
 * @param {string | null} boundPath
 * @param {Readonly<A2uiRegistry>} registry
 */
function normalizeChecks(raw, boundPath, registry) {
  const rawChecks = readEither(raw, '@checks', 'checks');
  if (rawChecks === undefined) return undefined;
  if (!Array.isArray(rawChecks)) {
    throw new A2uiError('invalid_component', '"@checks" must be a list.');
  }
  if (rawChecks.length > A2UI_LIMITS.maxChecksPerComponent) {
    throw new A2uiError('max_checks_exceeded', `Component exceeds maxChecksPerComponent (${A2UI_LIMITS.maxChecksPerComponent}).`);
  }
  const checks = rawChecks.map((entry) => {
    if (!isPlainObject(entry)) {
      throw new A2uiError('invalid_component', 'Check entry must be a plain object.');
    }
    if (Object.hasOwn(entry, '@call') && Object.hasOwn(entry, 'call')) {
      throw new A2uiError('invalid_component', 'Check cannot mix "@call" and "call".');
    }
    const message = entry.message === undefined
      ? undefined
      : checkString(entry.message, { allowEmpty: true, maxBytes: 512, name: 'message' });
    /** @type {unknown} */
    let condition;
    if (Object.hasOwn(entry, 'condition')) {
      assertKeys(entry, ['condition', 'message'], 'invalid_component');
      validateDynamicExpr(entry.condition, registry, 0, undefined, true);
      condition = cloneExpr(entry.condition);
    } else if (Object.hasOwn(entry, '@call') || Object.hasOwn(entry, 'call')) {
      assertKeys(entry, ['@call', 'call', 'args', 'returnType', 'message'], 'invalid_component');
      const callName = Object.hasOwn(entry, '@call') ? entry['@call'] : entry.call;
      if (typeof callName !== 'string') {
        throw new A2uiError('invalid_component', 'Check call name must be a string.');
      }
      const rawArgs = entry.args === undefined ? {} : entry.args;
      if (!isPlainObject(rawArgs)) {
        throw new A2uiError('invalid_component', 'Check args must be a plain object.');
      }
      const clonedArgs = /** @type {Record<string, unknown>} */ (cloneExpr(rawArgs));
      if (!Object.hasOwn(clonedArgs, 'value') && boundPath !== null) {
        clonedArgs.value = { path: boundPath };
      }
      condition = compact({
        call: callName,
        args: clonedArgs,
        returnType: entry.returnType !== undefined ? checkString(entry.returnType, { maxBytes: 64 }) : undefined,
      });
      validateDynamicExpr(condition, registry, 0, undefined, true);
    } else {
      throw new A2uiError('invalid_component', 'A check needs a "condition".');
    }
    return compact({ condition, message });
  });
  return checks.length > 0 ? checks : undefined;
}

/**
 * Normalize the accessibility attributes that every component can have.
 * @param {Record<string, unknown>} raw
 * @param {Readonly<A2uiRegistry>} registry
 */
function normalizeAccessibility(raw, registry) {
  const value = readEither(raw, '@accessibility', 'accessibility');
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) throw new A2uiError('invalid_component', '"@accessibility" must be an object.');
  validateDynamicExpr(value.hidden, registry);
  return compact({
    label: normalizeDynamicString(value, 'label', registry),
    description: normalizeDynamicString(value, 'description', registry),
    live: checkEnum(value, 'live', LIVE_VALUES),
    hidden: cloneExpr(value.hidden),
  });
}

/**
 * Normalize a child-ID list (`string[]` or `{ explicitList: string[] }`).
 * @param {unknown} raw
 * @param {boolean} [requireNonEmpty]
 * @returns {string[]}
 */
function normalizeChildIds(raw, requireNonEmpty = false) {
  const arr = isPlainObject(raw) && Array.isArray(raw.explicitList) ? raw.explicitList : raw;
  if (!Array.isArray(arr) || (requireNonEmpty && arr.length === 0)) {
    throw new A2uiError('invalid_component', '"children" must be a non-empty list of component IDs.');
  }
  if (arr.length > A2UI_LIMITS.maxListItems) {
    throw new A2uiError('max_list_items_exceeded', `Children list exceeds maxListItems (${A2UI_LIMITS.maxListItems}).`);
  }
  return arr.map((id) => checkId(id, undefined, 'children'));
}

/**
 * Normalize the children of a `Row`, `Column`, or `List`: fixed component IDs, or the template of a
 * list, `{ path, componentId }`, which repeats one component for each entry in the data.
 * @param {Record<string, unknown>} raw
 */
function normalizeChildren(raw) {
  const { children } = raw;
  if (!isPlainObject(children) || Array.isArray(children.explicitList)) {
    const ids = normalizeChildIds(children, true);
    return { children: ids, childIds: ids };
  }
  assertKeys(children, ['path', 'componentId'], 'invalid_component');
  const path = checkString(children.path, { allowEmpty: true, maxBytes: 512, name: 'path' });
  parsePointer(absolutePath(path));
  const componentId = checkId(children.componentId, undefined, 'componentId');
  return { children: { path, componentId }, childIds: [componentId] };
}

/**
 * Extract the bound RFC 6901 pointer from a component's `value` (or `bind` alias).
 * @param {Record<string, unknown>} raw
 * @returns {{ value: unknown, boundPath: string | null }}
 */
function extractValueBinding(raw) {
  if (Object.hasOwn(raw, 'value') && raw.value !== undefined) {
    if (isPlainObject(raw.value)) assertNoMixedExprKeys(raw.value);
    const ptr = getA2uiPath(raw.value);
    if (ptr !== null) {
      parsePointer(absolutePath(ptr));
      return { value: { path: ptr }, boundPath: ptr };
    }
    return { value: cloneExpr(raw.value), boundPath: null };
  }
  if (typeof raw.bind === 'string') {
    parsePointer(absolutePath(raw.bind));
    return { value: { path: raw.bind }, boundPath: raw.bind };
  }
  return { value: undefined, boundPath: null };
}

/**
 * Assert that `obj` only has own keys in `allowed`.
 * @param {Record<string, unknown>} obj
 * @param {readonly string[]} allowed
 * @param {A2uiErrorCode} [code]
 */
function assertKeys(obj, allowed, code = 'invalid_envelope') {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      throw new A2uiError(code, `Unexpected field "${key}".`);
    }
  }
}

/**
 * Strip `undefined` entries from an object literal.
 * @param {Record<string, unknown>} obj
 * @returns {Record<string, unknown>}
 */
function compact(obj) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of Object.keys(obj)) {
    if (obj[key] !== undefined) out[key] = obj[key];
  }
  return out;
}

/**
 * Validate the optional enum property `raw[key]` against `allowed`.
 * @param {Record<string, unknown>} raw
 * @param {string} key
 * @param {Set<string>} allowed
 * @param {string} [fallback]
 * @returns {string | undefined}
 */
function checkEnum(raw, key, allowed, fallback) {
  const val = raw[key] === undefined ? fallback : checkString(raw[key], { maxBytes: 32, name: key });
  if (val !== undefined && !allowed.has(val)) {
    throw new A2uiError('invalid_component', `"${key}" can't be "${val}". Use ${[...allowed].join(', ')}.`);
  }
  return val;
}

/**
 * Extract common interactive fields (`label`, `hint`, `placeholder`, `value`, `checks`).
 * @param {Record<string, unknown>} raw
 * @param {Readonly<A2uiRegistry>} registry
 * @param {{ requireLabel?: boolean, withPlaceholder?: boolean, maxStringBytes?: number }} [opts]
 */
function normalizeInteractive(raw, registry, opts = {}) {
  const maxStringBytes = opts.maxStringBytes ?? A2UI_LIMITS.maxStringLength;
  const label = normalizeDynamicString(raw, 'label', registry, { required: opts.requireLabel });
  const hint = normalizeDynamicString(raw, 'hint', registry);
  const placeholder = opts.withPlaceholder ? normalizeDynamicString(raw, 'placeholder', registry) : undefined;
  const { value, boundPath } = extractValueBinding(raw);
  if (value !== undefined && boundPath === null) validateDynamicExpr(value, registry, 0, maxStringBytes);
  return { label, hint, placeholder, value, checks: normalizeChecks(raw, boundPath, registry) };
}

/**
 * @param {Record<string, unknown>} node
 * @param {string[]} [childIds]
 * @param {A2uiDegradedNode | null} [degradedEntry]
 * @param {string | null} [submitAction]
 */
function componentOutcome(node, childIds = [], degradedEntry = null, submitAction = null) {
  return { node, childIds, degradedEntry, submitAction };
}

// Fields that every component shares or that have their own rules.
const CUSTOM_SKIP_KEYS = new Set([
  'id', 'component', '@catalogId', '@metadata', '@accessibility', 'accessibility', 'weight',
  'value', 'bind', '@checks', 'checks', 'children', 'child',
]);

/**
 * Normalize a custom (non-Basic-Catalog) component definition, enforcing safe expressions and offline exclusions.
 * @param {Record<string, unknown>} raw
 * @param {string} id
 * @param {string} component
 * @param {Readonly<A2uiComponentDescriptor>} desc
 * @param {Readonly<A2uiRegistry>} registry
 * @param {number} [maxStringBytes]
 */
function normalizeCustomComponent(raw, id, component, desc, registry, maxStringBytes = A2UI_LIMITS.maxStringLength) {
  /** @type {Record<string, unknown>} */
  const cloned = { id, component };
  for (const key of Object.getOwnPropertyNames(raw)) {
    if (CUSTOM_SKIP_KEYS.has(key)) continue;
    assertSafeKey(key);
    validateDynamicExpr(raw[key], registry, 0, maxStringBytes);
    cloned[key] = cloneExpr(raw[key]);
  }
  const { value, boundPath } = extractValueBinding(raw);
  if (value !== undefined) {
    if (boundPath === null) validateDynamicExpr(value, registry, 0, maxStringBytes);
    cloned.value = value;
  }
  const checks = normalizeChecks(raw, boundPath, registry);
  if (checks) cloned.checks = checks;
  /** @type {string[]} */
  let childIds = [];
  if (typeof desc.getChildren === 'function') {
    if (raw.children !== undefined) {
      validateDynamicExpr(raw.children, registry, 0, maxStringBytes);
      cloned.children = cloneExpr(raw.children);
    }
    if (raw.child !== undefined) {
      validateDynamicExpr(raw.child, registry, 0, maxStringBytes);
      cloned.child = cloneExpr(raw.child);
    }
    const rawChildIds = desc.getChildren(cloned);
    if (!Array.isArray(rawChildIds)) {
      throw new A2uiError('invalid_component', `Custom component "${component}" getChildren must return an array.`);
    }
    if (rawChildIds.length > A2UI_LIMITS.maxListItems) {
      throw new A2uiError('max_list_items_exceeded', `Children list exceeds maxListItems (${A2UI_LIMITS.maxListItems}).`);
    }
    childIds = rawChildIds.map((c) => checkId(c));
  } else if (Array.isArray(raw.children) || (isPlainObject(raw.children) && Array.isArray(raw.children.explicitList))) {
    childIds = normalizeChildIds(raw.children);
    cloned.children = childIds;
  } else if (typeof raw.child === 'string') {
    childIds = [checkId(raw.child)];
    cloned.child = childIds[0];
  }
  return { node: cloned, childIds };
}

/**
 * Validate and normalize one component definition against the active registry.
 * @param {Record<string, unknown>} raw
 * @param {Readonly<A2uiRegistry>} registry
 * @param {boolean} allowPartialDegradation
 * @param {boolean} isRoot
 * @param {string} [surfaceCatalogId]
 * @param {number} [maxStringBytes]
 */
function normalizeComponent(
  raw,
  registry,
  allowPartialDegradation,
  isRoot,
  surfaceCatalogId,
  maxStringBytes = A2UI_LIMITS.maxStringLength,
) {
  const id = checkId(raw.id);
  const component = checkString(raw.component, { maxBytes: 120, name: 'component' });
  assertSafeKey(component);

  /** @type {string | undefined} */
  let componentCatalogId;
  if (raw['@catalogId'] !== undefined) {
    componentCatalogId = checkString(raw['@catalogId'], { maxBytes: 512, name: '@catalogId' });
    assertSafeKey(componentCatalogId);
  }
  if (raw.weight !== undefined && (typeof raw.weight !== 'number' || !Number.isFinite(raw.weight))) {
    throw new A2uiError('invalid_component', '"weight" must be a number.');
  }
  const common = compact({
    '@catalogId': componentCatalogId,
    weight: raw.weight,
    accessibility: normalizeAccessibility(raw, registry),
  });

  /**
   * @param {Record<string, unknown>} node
   * @param {string[]} [childIds]
   * @param {A2uiDegradedNode | null} [degradedEntry]
   * @param {string | null} [submitAction]
   */
  const finish = (node, childIds = [], degradedEntry = null, submitAction = null) => componentOutcome(
    { ...node, ...common },
    childIds,
    degradedEntry,
    submitAction,
  );

  /** @param {string} reason */
  const degradeUnsupported = (reason) => {
    if (!allowPartialDegradation || isRoot) throw new A2uiError('invalid_component', reason);
    return finish({ id, component, degraded: true, excluded: false, reason }, [], { id, component, excluded: false, reason });
  };

  // Explicit offline-policy excluded component (`Image`, `Video`, `AudioPlayer`) in ANY catalog.
  if (Object.hasOwn(registry.excludedComponents, component)) {
    const info = registry.excludedComponents[/** @type {keyof typeof A2UI_EXCLUDED_COMPONENTS} */ (component)];
    if (!allowPartialDegradation || isRoot) throw new A2uiError('excluded_component', info.reason);
    const text = [raw.alt, raw.description, raw.title, raw.detail].find((value) => typeof value === 'string' && value.trim());
    const detail = text && checkString(text, { maxBytes: 512, name: 'description' });
    return finish(
      compact({ id, component, degraded: true, excluded: true, reason: info.reason, detail }),
      [],
      { id, component, excluded: true, reason: info.reason },
    );
  }

  if (isCustomCatalogId(componentCatalogId, registry)) {
    const catId = /** @type {string} */ (componentCatalogId);
    const cat = registry.catalogs && Object.hasOwn(registry.catalogs, catId) ? registry.catalogs[catId] : undefined;
    if (!cat) return degradeUnsupported(`Unsupported catalog "${catId}" for component "${component}" omitted.`);
    if (!Object.hasOwn(cat.components, component)) {
      return degradeUnsupported(`Unsupported component "${component}" in catalog "${catId}" omitted.`);
    }
    const custom = normalizeCustomComponent(raw, id, component, cat.components[component], registry, maxStringBytes);
    return finish(custom.node, custom.childIds);
  }

  if (
    componentCatalogId === undefined
    && isCustomCatalogId(surfaceCatalogId, registry)
    && registry.catalogs
    && Object.hasOwn(registry.catalogs, /** @type {string} */ (surfaceCatalogId))
    && Object.hasOwn(registry.catalogs[/** @type {string} */ (surfaceCatalogId)].components, component)
  ) {
    const custom = normalizeCustomComponent(
      raw,
      id,
      component,
      registry.catalogs[/** @type {string} */ (surfaceCatalogId)].components[component],
      registry,
      maxStringBytes,
    );
    return finish(custom.node, custom.childIds);
  }

  // Unknown component type not present in the active registry.
  if (!Object.hasOwn(registry.components, component)) {
    return degradeUnsupported(`Unsupported component "${component}" omitted.`);
  }

  switch (component) {
    case 'Column':
    case 'Row':
    case 'List': {
      const { children, childIds } = normalizeChildren(raw);
      const layout = component === 'List'
        ? { direction: checkEnum(raw, 'direction', LIST_DIRECTIONS, 'vertical') }
        : { justify: checkEnum(raw, 'justify', JUSTIFY_VALUES) };
      return finish(compact({ id, component, children, ...layout, align: checkEnum(raw, 'align', ALIGN_VALUES) }), childIds);
    }
    case 'Card': {
      const child = checkId(raw.child, undefined, 'child');
      const title = normalizeDynamicString(raw, 'title', registry);
      return finish(compact({ id, component, child, title }), [child]);
    }
    case 'Divider': {
      const axis = checkEnum(raw, 'axis', DIVIDER_AXES, 'horizontal');
      return finish({ id, component, axis });
    }
    case 'Text': {
      const text = normalizeDynamicString(raw, 'text', registry, { required: true, maxStringBytes });
      const variant = checkEnum(raw, 'variant', TEXT_VARIANTS, 'body');
      return finish({ id, component, text, variant });
    }
    case 'Icon': {
      // Canvas draws only its bundled icons. A name that it doesn't know, such as this empty one, shows a dot.
      const name = isPlainObject(raw.name) && Object.hasOwn(raw.name, 'svgPath')
        ? ''
        : normalizeDynamicString(raw, 'name', registry, { required: true });
      return finish({ id, component, name });
    }
    case 'Modal': {
      const trigger = checkId(raw.trigger ?? raw.entryPointChild, undefined, 'trigger');
      const content = checkId(raw.content ?? raw.contentChild, undefined, 'content');
      const title = normalizeDynamicString(raw, 'title', registry);
      return finish(compact({ id, component, trigger, content, title }), [trigger, content]);
    }
    case 'Tabs': {
      const rawTabs = readEither(raw, 'tabs', 'tabItems');
      if (!Array.isArray(rawTabs) || rawTabs.length === 0) {
        throw new A2uiError('invalid_component', '"tabs" must be a list with at least one tab.');
      }
      if (rawTabs.length > A2UI_LIMITS.maxListItems) {
        throw new A2uiError('max_list_items_exceeded', `Tabs exceeds maxListItems (${A2UI_LIMITS.maxListItems}).`);
      }
      const tabItems = rawTabs.map((item) => {
        if (!isPlainObject(item)) throw new A2uiError('invalid_component', 'Each tab must be an object.');
        return {
          title: normalizeDynamicString(item, 'title', registry, { required: true }),
          child: checkId(item.child, undefined, 'child'),
        };
      });
      return finish({ id, component, tabItems }, tabItems.map((t) => t.child));
    }
    case 'Button': {
      const label = normalizeDynamicString(raw, 'label', registry);
      // Idempotent re-parse of a previously degraded openUrl button.
      if (raw.degraded === true && raw.excluded === true && raw.action === undefined) {
        const info = registry.excludedFunctions.openUrl;
        if (!allowPartialDegradation || isRoot) throw new A2uiError('excluded_action', info.reason);
        return finish(
          compact({ id, component, degraded: true, excluded: true, reason: info.reason, label }),
          [],
          { id, component: 'Button:openUrl', excluded: true, reason: info.reason },
        );
      }
      const child = raw.child === undefined ? undefined : checkId(raw.child, undefined, 'child');
      if (child === undefined && label === undefined) {
        throw new A2uiError('invalid_component', 'Button requires child or label.');
      }
      const variant = checkEnum(raw, 'variant', BUTTON_VARIANTS, 'default');
      const checks = normalizeChecks(raw, null, registry);
      if (!isPlainObject(raw.action)) {
        throw new A2uiError('invalid_component', 'Button requires action.');
      }
      if (isPlainObject(raw.action.functionCall)) {
        assertNoMixedExprKeys(raw.action.functionCall);
        if (!isA2uiFunctionCall(raw.action.functionCall)) {
          throw new A2uiError('invalid_component', 'Invalid Button action.functionCall.');
        }
        const call = checkString(getA2uiCallName(raw.action.functionCall), { maxBytes: 120 });
        assertSafeKey(call);
        if (Object.hasOwn(registry.excludedFunctions, call)) {
          const info = registry.excludedFunctions[/** @type {'openUrl'} */ (call)];
          if (!allowPartialDegradation || isRoot) throw new A2uiError('excluded_action', info.reason);
          return finish(
            compact({ id, component, degraded: true, excluded: true, reason: info.reason, label }),
            [],
            { id, component: 'Button:openUrl', excluded: true, reason: info.reason },
          );
        }
        validateDynamicExpr(raw.action.functionCall, registry, 0, maxStringBytes);
        return finish(
          compact({ id, component, variant, child, label, checks, action: { functionCall: cloneExpr(raw.action.functionCall) } }),
          child !== undefined ? [child] : [],
        );
      }
      if (!isPlainObject(raw.action.event)) {
        throw new A2uiError('invalid_component', 'Button action requires event or functionCall.');
      }
      const name = checkId(raw.action.event.name, undefined, 'name');
      if (Object.hasOwn(registry.excludedFunctions, name)) {
        const info = registry.excludedFunctions[/** @type {'openUrl'} */ (name)];
        if (!allowPartialDegradation || isRoot) throw new A2uiError('excluded_action', info.reason);
        return finish(
          compact({ id, component, degraded: true, excluded: true, reason: info.reason, label }),
          [],
          { id, component: 'Button:openUrl', excluded: true, reason: info.reason },
        );
      }
      /** @type {Record<string, unknown> | undefined} */
      let context;
      if (raw.action.event.context !== undefined) {
        if (!isPlainObject(raw.action.event.context)) {
          throw new A2uiError('invalid_component', 'Button event context must be an object.');
        }
        validateDynamicExpr(raw.action.event.context, registry, 0, maxStringBytes);
        context = /** @type {Record<string, unknown>} */ (cloneExpr(raw.action.event.context));
      }
      return finish(
        compact({ id, component, variant, child, label, checks, action: { event: compact({ name, context }) } }),
        child !== undefined ? [child] : [],
        null,
        name,
      );
    }
    case 'ChoicePicker': {
      let variant = raw.variant === undefined || raw.variant === 'mutuallyExclusive' ? 'radio'
        : raw.variant === 'multipleSelection' ? 'checkboxes'
          : checkEnum(raw, 'variant', CHOICE_PICKER_VARIANTS);
      if (!Array.isArray(raw.options) || raw.options.length === 0) {
        throw new A2uiError('invalid_component', 'ChoicePicker requires non-empty options.');
      }
      if (raw.options.length > A2UI_LIMITS.maxListItems) {
        throw new A2uiError('max_list_items_exceeded', `ChoicePicker options exceed maxListItems (${A2UI_LIMITS.maxListItems}).`);
      }
      const seenValues = new Set();
      const options = raw.options.map((entry) => {
        if (!isPlainObject(entry)) throw new A2uiError('invalid_component', 'Invalid ChoicePicker option.');
        const optValue = checkString(entry.value, { maxBytes: 256, name: 'value' });
        if (seenValues.has(optValue)) throw new A2uiError('invalid_component', `Duplicate option "${optValue}".`);
        seenValues.add(optValue);
        return compact({
          value: optValue,
          label: normalizeDynamicString(entry, 'label', registry, { required: true }),
          description: normalizeDynamicString(entry, 'description', registry),
        });
      });
      if (raw.filterable !== undefined && typeof raw.filterable !== 'boolean') {
        throw new A2uiError('invalid_component', 'ChoicePicker filterable must be boolean.');
      }
      /** @type {number | undefined} */
      let maxAllowedSelections;
      if (raw.maxAllowedSelections !== undefined) {
        if (typeof raw.maxAllowedSelections !== 'number' || !Number.isInteger(raw.maxAllowedSelections)
          || raw.maxAllowedSelections < 1 || raw.maxAllowedSelections > A2UI_LIMITS.maxListItems) {
          throw new A2uiError('invalid_component', 'Invalid ChoicePicker maxAllowedSelections.');
        }
        maxAllowedSelections = raw.maxAllowedSelections;
      }
      if (checkEnum(raw, 'displayStyle', DISPLAY_STYLES) === 'chips') {
        // Canvas's own `chips` allow several choices, so a single choice needs the limit.
        if (variant === 'radio' || variant === 'select') maxAllowedSelections ??= 1;
        variant = 'chips';
      }
      const base = normalizeInteractive(raw, registry, { withPlaceholder: true });
      return finish(compact({
        id, component, variant, options, filterable: raw.filterable, maxAllowedSelections, ...base,
      }));
    }
    case 'CheckBox': {
      const base = normalizeInteractive(raw, registry, { requireLabel: true });
      return finish(compact({ id, component, ...base }));
    }
    case 'TextField': {
      const variant = checkEnum(raw, 'variant', TEXT_FIELD_VARIANTS, 'shortText');
      const base = normalizeInteractive(raw, registry, { withPlaceholder: true, maxStringBytes });
      return finish(compact({ id, component, variant, ...base }));
    }
    case 'Slider': {
      const min = raw.min === undefined ? 0 : raw.min;
      const max = raw.max;
      if (typeof min !== 'number' || !Number.isFinite(min)
        || typeof max !== 'number' || !Number.isFinite(max) || max <= min) {
        throw new A2uiError('invalid_component', 'Slider requires finite min < max.');
      }
      // `steps` counts the divisions, `step` is the size of one, and `any` lets the slider move freely.
      // Without both, `chooseStep` decides as soon as the agent's data is known.
      let step = /** @type {number | 'any' | undefined} */ (readEither(raw, 'steps', 'step'));
      if (raw.steps !== undefined) {
        if (typeof step !== 'number' || !Number.isInteger(step) || step < 1) {
          throw new A2uiError('invalid_component', '"steps" must be a whole number of at least 1.');
        }
        step = (max - min) / step;
      } else if (step !== undefined && step !== 'any' && (typeof step !== 'number' || !Number.isFinite(step) || step <= 0)) {
        throw new A2uiError('invalid_component', '"step" must be a positive number.');
      }
      const unit = raw.unit === undefined ? undefined : checkString(raw.unit, { maxBytes: 64, name: 'unit' });
      const base = normalizeInteractive(raw, registry);
      return finish(compact({ id, component, min, max, step, unit, ...base }));
    }
    case 'DateTimeInput': {
      if (raw.enableDate !== undefined && typeof raw.enableDate !== 'boolean') {
        throw new A2uiError('invalid_component', 'DateTimeInput enableDate must be boolean.');
      }
      if (raw.enableTime !== undefined && typeof raw.enableTime !== 'boolean') {
        throw new A2uiError('invalid_component', 'DateTimeInput enableTime must be boolean.');
      }
      const enableDate = raw.enableDate ?? (raw.enableTime === true ? false : true);
      const enableTime = raw.enableTime ?? false;
      if (!enableDate && !enableTime) {
        throw new A2uiError('invalid_component', 'DateTimeInput requires enableDate or enableTime.');
      }
      const min = raw.min === undefined ? undefined : checkString(raw.min, { maxBytes: 64, name: 'min' });
      const max = raw.max === undefined ? undefined : checkString(raw.max, { maxBytes: 64, name: 'max' });
      const minVal = min !== undefined ? parseDateTimeValue(min, enableDate, enableTime) : null;
      const maxVal = max !== undefined ? parseDateTimeValue(max, enableDate, enableTime) : null;
      if ((min !== undefined && minVal === null) || (max !== undefined && maxVal === null)
        || (minVal !== null && maxVal !== null && minVal > maxVal)) {
        throw new A2uiError('invalid_component', 'Invalid DateTimeInput min/max bounds.');
      }
      const base = normalizeInteractive(raw, registry);
      return finish(compact({ id, component, enableDate, enableTime, min, max, ...base }));
    }
    default: {
      const custom = normalizeCustomComponent(raw, id, component, registry.components[component], registry, maxStringBytes);
      return finish(custom.node, custom.childIds);
    }
  }
}

const DEFAULT_MULTI_SURFACE_MAX_PAYLOAD_BYTES = 256 * 1024;
const MAX_MULTI_SURFACE_OPERATIONS = 256;
const MAX_MULTI_SURFACES = 32;

/**
 * Plain prototype-safe deep clone of validated JSON values (preserves raw wire keys).
 * @param {unknown} value
 * @returns {unknown}
 */
function cloneRawJson(value) {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cloneRawJson);
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    assertSafeKey(key);
    out[key] = cloneRawJson(/** @type {Record<string, unknown>} */ (value)[key]);
  }
  return out;
}

/**
 * Assert JSON-serializability and UTF-8 byte ceiling on `input`.
 * @param {unknown} input
 * @param {number} maxBytes
 */
function assertPayloadWithinBytes(input, maxBytes) {
  assertSafeInput(input);
  let serialized;
  try {
    serialized = JSON.stringify(input);
  } catch {
    throw new A2uiError('invalid_envelope', 'A2UI payload must be JSON-serializable.');
  }
  if (serialized === undefined) {
    throw new A2uiError('invalid_envelope', 'A2UI payload must be a JSON object or array.');
  }
  if (utf8Bytes(serialized) > maxBytes) {
    throw new A2uiError('payload_too_large', `A2UI payload exceeds ${maxBytes} bytes.`);
  }
}

/**
 * Validate and apply a batch of raw components onto `surface`, checking duplicate IDs and `maxComponents`.
 * @param {MutableRawSurface} surface
 * @param {unknown[]} components
 * @param {Readonly<A2uiRegistry>} registry
 */
function applyRawComponents({ rawComponents, leftBehind, catalogId }, components, registry) {
  const batchIds = new Set();
  for (const comp of components) {
    if (!isPlainObject(comp)) throw new A2uiError('invalid_component', 'Component must be an object.');
    const cid = checkId(comp.id);
    if (batchIds.has(cid)) throw new A2uiError('duplicate_component', `Duplicate component "${cid}".`);
    batchIds.add(cid);
    const replaced = rawComponents.get(cid);
    if (replaced) for (const child of collectChildIds(replaced, registry, catalogId)) leftBehind?.add(child);
    rawComponents.set(cid, /** @type {Record<string, unknown>} */ (cloneRawJson(comp)));
    if (rawComponents.size > A2UI_LIMITS.maxComponents) {
      throw new A2uiError('max_components_exceeded', `Surface exceeds maxComponents (${A2UI_LIMITS.maxComponents}).`);
    }
  }
}

/**
 * `leftBehind` holds children of components that a later message replaced, such as loading placeholders.
 * Nothing may refer to them anymore, but that is no mistake.
 * @typedef {{ surfaceId: string, catalogId: string, rawComponents: Map<string, Record<string, unknown>>, dataModel: Record<string, unknown>, leftBehind?: Set<string> }} MutableRawSurface
 * @typedef {{ surfaces: Map<string, MutableRawSurface>, deleted: Set<string>, seenSurfaceId: string | null }} MutableMessageState
 */

/**
 * Apply an ordered list of A2UI v1.0 messages onto mutable multi-surface state.
 * @param {MutableMessageState} state
 * @param {unknown[]} messages
 * @param {Readonly<A2uiRegistry>} registry
 * @param {{ singleSurface: boolean, maxStringBytes: number }} opts
 */
function applyMessageList(state, messages, registry, opts) {
  const maxMsgs = opts.singleSurface ? A2UI_LIMITS.maxComponents * 2 : MAX_MULTI_SURFACE_OPERATIONS;
  const maxStringBytes = opts.maxStringBytes;
  if (messages.length > maxMsgs) {
    throw new A2uiError('max_components_exceeded', 'Too many A2UI messages.');
  }

  for (const msg of messages) {
    if (!isPlainObject(msg)) throw new A2uiError('invalid_envelope', 'A2UI message must be an object.');
    if (msg.version !== '1.0') throw new A2uiError('unsupported_version', 'Expected A2UI message version "1.0".');
    const actionKeys = Object.keys(msg).filter((k) => k !== 'version');
    if (actionKeys.length !== 1) throw new A2uiError('invalid_envelope', 'A2UI message needs one operation.');
    const op = actionKeys[0];
    const payload = msg[op];
    if (!isPlainObject(payload)) throw new A2uiError('invalid_envelope', `Invalid "${op}" payload.`);
    const sid = checkId(payload.surfaceId, 'invalid_envelope');
    if (opts.singleSurface && state.seenSurfaceId !== null && state.seenSurfaceId !== sid) {
      throw new A2uiError('multiple_surfaces', 'Only one active surfaceId is permitted.');
    }
    state.seenSurfaceId = sid;

    if (op === 'createSurface') {
      assertKeys(payload, ['surfaceId', 'catalogId', 'sendDataModel', 'theme', 'components', 'dataModel', 'metadata']);
      if (!opts.singleSurface && !state.surfaces.has(sid) && state.surfaces.size >= MAX_MULTI_SURFACES) {
        throw new A2uiError('max_components_exceeded', `Too many active surfaces (max ${MAX_MULTI_SURFACES}).`);
      }
      const catalogId = payload.catalogId === undefined
        ? registry.catalogId
        : checkString(payload.catalogId, { maxBytes: 512, code: 'invalid_envelope' });
      /** @type {MutableRawSurface} */
      const surface = { surfaceId: sid, catalogId, rawComponents: new Map(), dataModel: {}, leftBehind: new Set() };
      if (payload.components !== undefined) {
        if (!Array.isArray(payload.components)) {
          throw new A2uiError('invalid_envelope', 'createSurface.components must be an array.');
        }
        applyRawComponents(surface, payload.components, registry);
      }
      surface.dataModel = cloneDataModelObject(payload.dataModel, { maxStringBytes });
      state.deleted.delete(sid);
      state.surfaces.set(sid, surface);
    } else if (op === 'updateComponents') {
      assertKeys(payload, ['surfaceId', 'components']);
      const entry = state.surfaces.get(sid);
      if (!entry || !Array.isArray(payload.components)) {
        throw new A2uiError('invalid_envelope', 'Invalid updateComponents message.');
      }
      applyRawComponents(entry, payload.components, registry);
    } else if (op === 'updateDataModel') {
      assertKeys(payload, ['surfaceId', 'path', 'value']);
      const entry = state.surfaces.get(sid);
      if (!entry) throw new A2uiError('invalid_envelope', 'Surface not active.');
      if (!Object.hasOwn(payload, 'value') || payload.value === undefined) {
        throw new A2uiError('invalid_envelope', 'updateDataModel requires an explicit "value" field.');
      }
      const ptr = payload.path === undefined
        ? '/'
        : checkString(payload.path, { allowEmpty: true, maxBytes: 512, code: 'invalid_pointer' });
      entry.dataModel = payload.value === null
        ? deletePointer(entry.dataModel, ptr, { maxStringBytes })
        : setPointer(entry.dataModel, ptr, payload.value, { maxStringBytes });
    } else if (op === 'deleteSurface') {
      assertKeys(payload, ['surfaceId']);
      if (!state.surfaces.has(sid)) throw new A2uiError('surface_deleted', 'Surface is not active.');
      state.surfaces.delete(sid);
      state.deleted.add(sid);
    } else {
      throw new A2uiError('invalid_envelope', `Unknown A2UI message "${op}".`);
    }
  }
}

/**
 * Unpack a v1.0 message-array envelope (`A2uiMessage[]` or `{ version: '1.0', messages }`).
 * @param {unknown} input
 * @returns {unknown[] | null}
 */
function extractMessageArray(input) {
  if (Array.isArray(input)) return input;
  if (isPlainObject(input) && Object.hasOwn(input, 'messages')) {
    if (input.version !== '1.0') throw new A2uiError('unsupported_version', 'Expected A2UI version "1.0".');
    assertKeys(input, ['version', 'messages']);
    if (!Array.isArray(input.messages)) throw new A2uiError('invalid_envelope', 'Envelope messages must be an array.');
    return input.messages;
  }
  return null;
}

/**
 * Unpack either a single-surface v1.0 envelope, a v1.0 message-array envelope,
 * or a previously normalized surface into raw surface parts.
 * @param {unknown} input
 * @param {Readonly<A2uiRegistry>} registry
 * @param {number} maxStringBytes
 * @returns {MutableRawSurface}
 */
function unpackEnvelope(input, registry, maxStringBytes) {
  const messages = extractMessageArray(input);
  if (messages !== null) {
    if (messages.length === 0) throw new A2uiError('invalid_envelope', 'A2UI message sequence is empty.');
    /** @type {MutableMessageState} */
    const state = { surfaces: new Map(), deleted: new Set(), seenSurfaceId: null };
    applyMessageList(state, messages, registry, { singleSurface: true, maxStringBytes });
    if (state.deleted.size > 0 || state.surfaces.size !== 1) {
      throw new A2uiError('surface_deleted', 'A2UI surface was deleted or never created.');
    }
    return /** @type {MutableRawSurface} */ (state.surfaces.values().next().value);
  }

  if (!isPlainObject(input)) throw new A2uiError('invalid_envelope', 'A2UI payload must be an object or array.');
  if (input.version !== '1.0') throw new A2uiError('unsupported_version', 'Expected A2UI version "1.0".');
  const surfaceId = checkId(input.surfaceId, 'invalid_envelope');
  const catalogId = input.catalogId === undefined
    ? registry.catalogId
    : checkString(input.catalogId, { maxBytes: 512, code: 'invalid_envelope' });

  if (Object.hasOwn(input, 'componentsById') && !Object.hasOwn(input, 'components')) {
    assertKeys(input, ['version', 'surfaceId', 'catalogId', 'rootId', 'componentsById', 'initialDataModel', 'degradedNodes', 'submitActions']);
    if (input.rootId !== undefined && input.rootId !== 'root') throw new A2uiError('missing_root', 'rootId must be "root".');
    if (!isPlainObject(input.componentsById)) throw new A2uiError('invalid_envelope', 'Invalid componentsById.');
    /** @type {Map<string, Record<string, unknown>>} */
    const rawComponents = new Map();
    for (const key of Object.getOwnPropertyNames(input.componentsById)) {
      assertSafeKey(key);
      const comp = input.componentsById[key];
      if (!isPlainObject(comp) || comp.id !== key) throw new A2uiError('invalid_component', `Component "${key}" mismatch.`);
      rawComponents.set(key, comp);
      if (rawComponents.size > A2UI_LIMITS.maxComponents) throw new A2uiError('max_components_exceeded', `Surface exceeds maxComponents (${A2UI_LIMITS.maxComponents}).`);
    }
    return {
      surfaceId,
      catalogId,
      rawComponents,
      dataModel: cloneDataModelObject(input.initialDataModel, { maxStringBytes }),
    };
  }

  assertKeys(input, ['version', 'surfaceId', 'catalogId', 'components', 'dataModel', 'initialDataModel']);
  if (Object.hasOwn(input, 'dataModel') && Object.hasOwn(input, 'initialDataModel')) {
    throw new A2uiError('invalid_envelope', 'Specify dataModel or initialDataModel, not both.');
  }
  if (!Array.isArray(input.components) || input.components.length === 0) {
    throw new A2uiError('invalid_envelope', 'Surface requires non-empty components.');
  }
  if (input.components.length > A2UI_LIMITS.maxComponents) {
    throw new A2uiError('max_components_exceeded', `Surface exceeds maxComponents (${A2UI_LIMITS.maxComponents}).`);
  }
  /** @type {Map<string, Record<string, unknown>>} */
  const rawComponents = new Map();
  for (const comp of input.components) {
    if (!isPlainObject(comp)) throw new A2uiError('invalid_component', 'Component must be an object.');
    const cid = checkId(comp.id);
    if (rawComponents.has(cid)) throw new A2uiError('duplicate_component', `Duplicate component "${cid}".`);
    rawComponents.set(cid, comp);
  }
  const rawDm = Object.hasOwn(input, 'dataModel') ? input.dataModel : input.initialDataModel;
  return {
    surfaceId,
    catalogId,
    rawComponents,
    dataModel: cloneDataModelObject(rawDm, { maxStringBytes }),
  };
}

/**
 * Validate, normalize, verify DAG invariants, and deeply freeze one raw surface.
 * @param {MutableRawSurface} rawSurface
 * @param {Readonly<A2uiRegistry>} registry
 * @param {boolean} allowPartialDegradation
 * @param {number} maxStringBytes
 * @returns {Readonly<A2uiSurface>}
 */
function finalizeSurface(rawSurface, registry, allowPartialDegradation, maxStringBytes) {
  const { surfaceId, catalogId, rawComponents, dataModel } = rawSurface;
  if (!rawComponents.has('root')) {
    throw new A2uiError('missing_root', 'A2UI surface must contain a canonical "root" component.');
  }

  /** @type {Record<string, Record<string, unknown>>} */
  const componentsById = {};
  /** @type {A2uiDegradedNode[]} */
  const degradedNodes = [];
  /** @type {string[]} */
  const submitActions = [];
  const submitActionSet = new Set();
  const degradedSeen = new Set();

  const visiting = new Set();
  const normalizedCache = new Map();
  /** @type {Map<string, number>} */
  const completedHeight = new Map();
  // Components that may be unreachable: those below a degraded one, and those that an update left behind.
  /** @type {Set<string>} */
  const prunedIds = new Set();
  /** @param {Iterable<string>} ids */
  const markPruned = (ids) => collectSubtrees(ids, rawComponents, registry, catalogId, prunedIds);

  /**
   * Memoized O(V + E) DFS verifying acyclicity, reference integrity, and `maxDepth`.
   * @param {string} id
   * @param {number} depth
   * @returns {number}
   */
  function walk(id, depth) {
    if (depth > A2UI_LIMITS.maxDepth) {
      throw new A2uiError('max_depth_exceeded', `Component tree exceeds maxDepth (${A2UI_LIMITS.maxDepth}).`);
    }
    if (visiting.has(id)) {
      throw new A2uiError('cycle_detected', `Cycle detected at component "${id}".`);
    }
    const cachedHeight = completedHeight.get(id);
    if (cachedHeight !== undefined) {
      if (depth + cachedHeight > A2UI_LIMITS.maxDepth) {
        throw new A2uiError('max_depth_exceeded', `Component tree exceeds maxDepth (${A2UI_LIMITS.maxDepth}).`);
      }
      return cachedHeight;
    }
    const raw = /** @type {Record<string, unknown>} */ (rawComponents.get(id));
    let normalized = normalizedCache.get(id);
    if (!normalized) {
      normalized = nameComponent(id, () => (
        normalizeComponent(raw, registry, allowPartialDegradation, id === 'root', catalogId, maxStringBytes)
      ));
      normalizedCache.set(id, normalized);
      componentsById[id] = normalized.node;
      if (normalized.node.degraded === true) markPruned(collectChildIds(raw, registry, catalogId));
      if (normalized.degradedEntry && !degradedSeen.has(id)) {
        degradedSeen.add(id);
        degradedNodes.push(normalized.degradedEntry);
      }
      if (normalized.submitAction && !submitActionSet.has(normalized.submitAction)) {
        submitActionSet.add(normalized.submitAction);
        submitActions.push(normalized.submitAction);
      }
    }
    visiting.add(id);
    let maxChildHeight = -1;
    for (const childId of normalized.childIds) {
      if (!rawComponents.has(childId)) {
        throw new A2uiError('missing_component', `Component "${id}" refers to "${childId}", which doesn't exist.`);
      }
      const childHeight = walk(childId, depth + 1);
      if (childHeight > maxChildHeight) maxChildHeight = childHeight;
    }
    visiting.delete(id);
    const height = maxChildHeight + 1;
    completedHeight.set(id, height);
    return height;
  }

  walk('root', 0);

  markPruned(rawSurface.leftBehind ?? []);
  for (const id of rawComponents.keys()) {
    if (!Object.hasOwn(componentsById, id) && !prunedIds.has(id)) {
      throw new A2uiError('invalid_component', `Unreachable component "${id}".`);
    }
  }

  const surface = /** @type {A2uiSurface} */ ({
    version: '1.0',
    surfaceId,
    catalogId,
    rootId: 'root',
    componentsById,
    initialDataModel: cloneDataModelObject(dataModel, { maxStringBytes }),
    degradedNodes,
    submitActions,
  });
  // Refuses a surface that would show too much. Without lists, its paths are absolute from here on.
  const shown = placeComponents(surface, surface.initialDataModel, registry);
  return deepFreeze(Object.values(componentsById).some(isListContainer) ? surface : shown);
}

/**
 * Run `work` and name the component in its error, so that the author can find the mistake.
 * @template T
 * @param {string} id
 * @param {() => T} work
 * @returns {T}
 */
function nameComponent(id, work) {
  try {
    return work();
  } catch (error) {
    if (error instanceof A2uiError) error.message = `Component "${id}": ${error.message}`;
    throw error;
  }
}

/**
 * Return `true` when `node` repeats one component for each entry in the data.
 * @param {Readonly<Record<string, unknown>>} node
 */
function isListContainer(node) {
  return isPlainObject(node.children) && typeof node.children.componentId === 'string';
}

/**
 * Choose how a slider without `step` and `steps` moves: in steps of 1 if it counts whole things, or else
 * freely. Only the start value that the agent sent counts. With the current value, a free slider would
 * change to whole steps as soon as the user lands on a whole number.
 * @param {Readonly<Record<string, any>>} slider
 * @param {Readonly<A2uiSurface>} surface
 * @param {Readonly<A2uiRegistry>} registry
 * @returns {1 | 'any'}
 */
function chooseStep({ min, max, value }, surface, registry) {
  const start = resolveDynamic(value, surface.initialDataModel, registry) ?? min;
  return max - min > 1 && [min, max, start].every(Number.isInteger) ? 1 : 'any';
}

/**
 * Place every component of `surface` as it appears with `dataModel`; see `expandA2uiSurface`.
 * @param {Readonly<A2uiSurface>} surface
 * @param {Readonly<Record<string, unknown>> | undefined} dataModel
 * @param {Readonly<A2uiRegistry>} registry
 * @returns {A2uiSurface}
 */
function placeComponents(surface, dataModel, registry) {
  const declared = surface.componentsById;
  // No declared ID contains this separator, so that a copy never gets the ID of another component.
  let separator = '/';
  while (Object.keys(declared).some((id) => id.includes(separator))) separator += '/';
  /** @type {Record<string, Record<string, unknown>>} */
  const componentsById = {};
  const actions = new Set();
  let count = 0;

  /** @typedef {{ suffix: string, path: string, position: string, index?: number }} Scope */

  /**
   * Copy an expression, or a whole component, into `scope`.
   * @param {unknown} value
   * @param {Scope} scope
   * @returns {unknown}
   */
  function bind(value, scope) {
    if (Array.isArray(value)) return value.map((item) => bind(item, scope));
    if (!isPlainObject(value)) return value;
    const path = getA2uiPath(value);
    if (path !== null) {
      const absolute = absolutePath(path, scope.path);
      // In nested lists, the path can get too deep only here.
      parsePointer(absolute);
      return { path: absolute };
    }
    if (!isA2uiFunctionCall(value)) return bindFields(value, scope);
    const call = getA2uiCallName(value);
    const args = bindFields(splitTemplate(call, value.args ?? {}), scope);
    if (call === '@index') {
      if (scope.index === undefined) throw new A2uiError('invalid_component', '"@index" works only inside a list.');
      return scope.index + (toNumber(resolveDynamic(args.offset, dataModel ?? {}, registry)) || 0);
    }
    // Outside a list, `resolveDynamic` reads the call as it was written.
    return scope.suffix ? { ...value, args } : value;
  }
  /** @param {Record<string, unknown>} fields @param {Scope} scope */
  function bindFields(fields, scope) {
    return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, bind(value, scope)]));
  }

  /**
   * Place component `id` in `scope`, with everything below it, and return the ID it has there.
   * @param {string} id
   * @param {Scope} scope
   * @returns {string}
   */
  function place(id, scope) {
    if (!Object.hasOwn(declared, id)) return id;
    if (++count > A2UI_LIMITS.maxShownComponents) {
      throw new A2uiError('max_components_exceeded', `The surface shows more than ${A2UI_LIMITS.maxShownComponents} components at once. `
        + 'Shorten its lists, or use fewer components for each entry.');
    }
    const node = declared[id];
    const placedId = id + scope.suffix;
    const copy = nameComponent(id, () => {
      checkId(placedId, undefined, 'id');
      return bindFields(node, scope);
    });
    if (scope.suffix) Object.assign(copy, { id: placedId, sourceId: id, entryPath: scope.path, position: scope.position });
    if (copy.component === 'Slider' && copy.step === undefined && !isCustomCatalogNode(node, registry, surface.catalogId)) {
      copy.step = chooseStep(copy, surface, registry);
    }
    componentsById[placedId] = copy;
    if (isListContainer(node)) {
      const template = /** @type {{ path: string, componentId: string }} */ (node.children);
      const path = absolutePath(template.path, scope.path);
      const entries = nameComponent(id, () => getPointer(dataModel, path));
      copy.children = (Array.isArray(entries) ? entries : []).map((_, index) => place(template.componentId, {
        suffix: `${scope.suffix}${separator}${id}${separator}${index}`,
        path: `${path}/${index}`,
        position: `${scope.position && `${scope.position}.`}${index + 1}`,
        index,
      }));
    } else {
      /** @type {Map<unknown, string>} */
      const placed = new Map();
      for (const child of collectChildIds(node, registry, surface.catalogId)) placed.set(child, place(child, scope));
      const rename = (/** @type {unknown} */ child) => placed.get(child) ?? child;
      if (Array.isArray(copy.children)) copy.children = copy.children.map(rename);
      for (const key of node.component === 'Modal' ? ['trigger', 'content'] : ['child']) {
        if (Object.hasOwn(copy, key)) copy[key] = rename(copy[key]);
      }
      if (Array.isArray(copy.tabItems)) copy.tabItems = copy.tabItems.map((tab) => ({ ...tab, child: rename(tab.child) }));
    }
    const event = isPlainObject(node.action) ? node.action.event : undefined;
    if (isPlainObject(event)) actions.add(event.name);
    return placedId;
  }

  place(surface.rootId, { suffix: '', path: '', position: '' });
  return { ...surface, componentsById, submitActions: surface.submitActions.filter((name) => actions.has(name)) };
}

/**
 * Turn a surface with list templates into an ordinary one for the current data: one copy of the
 * template for each entry, with absolute paths, and with the position in place of `@index`. Checks,
 * summaries, and renderers work on the result and need no list logic of their own. A surface without
 * templates comes back unchanged.
 *
 * Every slider in the result has a `step`. With templates, the parser leaves out a step that depends on
 * the agent's data, because each entry can have its own start value.
 *
 * A copy has its own `id`, which stays the same as long as its entry keeps its position, and three
 * more fields: `sourceId` (the declared component), `entryPath` (its entry in the data), and
 * `position` (`"2"`, or `"1.3"` in a nested list).
 *
 * Throws `max_components_exceeded` when the data makes the surface show more than
 * `A2UI_LIMITS.maxShownComponents` components.
 * @param {Readonly<A2uiSurface>} surface
 * @param {Readonly<Record<string, unknown>>} [dataModel]
 * @param {Readonly<A2uiRegistry>} [registry]
 * @returns {Readonly<A2uiSurface>}
 */
export function expandA2uiSurface(surface, dataModel, registry = DEFAULT_REGISTRY) {
  return Object.values(surface.componentsById).some(isListContainer)
    ? placeComponents(surface, dataModel, registry)
    : surface;
}

/**
 * Resolve shared parser options.
 * @param {unknown} options
 * @param {number} defaultMaxBytes
 */
function resolveParseOptions(options, defaultMaxBytes) {
  /** @type {Readonly<A2uiRegistry>} */
  let registry = DEFAULT_REGISTRY;
  let allowPartialDegradation = true;
  let allowIncomplete = false;
  let maxPayloadBytes = defaultMaxBytes;
  let maxStringBytes = A2UI_LIMITS.maxStringLength;
  if (options && typeof options === 'object') {
    if ('components' in options && 'functions' in options && 'catalogId' in options) {
      registry = /** @type {Readonly<A2uiRegistry>} */ (options);
    } else {
      const opts = /** @type {{
        registry?: Readonly<A2uiRegistry>,
        allowPartialDegradation?: boolean,
        allowIncomplete?: boolean,
        maxPayloadBytes?: number,
        maxStringBytes?: number,
      }} */ (options);
      if (opts.registry) registry = opts.registry;
      if (opts.allowPartialDegradation === false) allowPartialDegradation = false;
      if (opts.allowIncomplete === true) allowIncomplete = true;
      if (opts.maxPayloadBytes !== undefined) {
        if (typeof opts.maxPayloadBytes !== 'number' || !Number.isFinite(opts.maxPayloadBytes) || opts.maxPayloadBytes <= 0) {
          throw new A2uiError('invalid_envelope', 'maxPayloadBytes must be a positive number.');
        }
        maxPayloadBytes = opts.maxPayloadBytes;
      }
      if (opts.maxStringBytes !== undefined) {
        maxStringBytes = resolveMaxStringBytes(opts.maxStringBytes);
      }
    }
  }
  return { registry, allowPartialDegradation, allowIncomplete, maxPayloadBytes, maxStringBytes };
}

/**
 * @typedef {object} A2uiDegradedNode
 * @property {string} id
 * @property {string} component
 * @property {boolean} excluded
 * @property {string} reason
 */

/**
 * @typedef {object} A2uiSurface
 * @property {'1.0'} version
 * @property {string} surfaceId
 * @property {string} catalogId
 * @property {'root'} rootId
 * @property {Readonly<Record<string, Readonly<Record<string, unknown>>>>} componentsById
 * @property {Readonly<Record<string, unknown>>} initialDataModel
 * @property {readonly Readonly<A2uiDegradedNode>[]} degradedNodes
 * @property {readonly string[]} submitActions
 */

/**
 * @typedef {object} A2uiRawSurfaceState
 * @property {string} surfaceId
 * @property {string} catalogId
 * @property {Readonly<Record<string, Readonly<Record<string, unknown>>>>} componentsById
 * @property {Readonly<Record<string, unknown>>} dataModel
 */

/**
 * @typedef {object} A2uiMessageParseResult
 * @property {'1.0'} version
 * @property {Readonly<Record<string, Readonly<A2uiSurface>>>} surfacesById
 * @property {readonly string[]} deletedSurfaceIds
 * @property {readonly string[]} pendingSurfaceIds
 * @property {Readonly<Record<string, Readonly<A2uiRawSurfaceState>>>} rawSurfacesById
 */

/**
 * @typedef {object} A2uiActionEnvelope
 * @property {'1.0'} version
 * @property {{
 *   name: string,
 *   surfaceId: string,
 *   sourceComponentId: string,
 *   timestamp: string,
 *   context: Readonly<Record<string, unknown>>,
 * }} action
 */

/**
 * Parse, strictly validate, and deeply freeze a single A2UI v1.0 surface.
 *
 * Accepts either a single-surface v1.0 envelope (`{ version: '1.0', surfaceId, components, dataModel? }`),
 * a single-surface message-array envelope (`{ version: '1.0', messages: [...] }` or `[...]`),
 * or an already-normalized surface. Strictly rejects multi-surface envelopes (`multiple_surfaces`).
 *
 * @param {unknown} input
 * @param {{ registry?: Readonly<A2uiRegistry>, allowPartialDegradation?: boolean, maxPayloadBytes?: number, maxStringBytes?: number } | Readonly<A2uiRegistry>} [options]
 * @returns {Readonly<A2uiSurface>}
 */
export function parseA2uiSurface(input, options) {
  const { registry, allowPartialDegradation, maxPayloadBytes, maxStringBytes } = resolveParseOptions(
    options,
    A2UI_LIMITS.maxPayloadBytes,
  );
  assertPayloadWithinBytes(input, maxPayloadBytes);
  const rawSurface = unpackEnvelope(input, registry, maxStringBytes);
  return finalizeSurface(rawSurface, registry, allowPartialDegradation, maxStringBytes);
}

/**
 * Freeze working multi-surface state into an immutable `A2uiMessageParseResult`.
 * @param {MutableMessageState} state
 * @param {Readonly<A2uiRegistry>} registry
 * @param {boolean} allowPartialDegradation
 * @param {boolean} allowIncomplete
 * @param {number} maxStringBytes
 * @returns {Readonly<A2uiMessageParseResult>}
 */
function buildMultiSurfaceResult(state, registry, allowPartialDegradation, allowIncomplete, maxStringBytes) {
  /** @type {Record<string, Readonly<A2uiSurface>>} */
  const surfacesById = {};
  /** @type {string[]} */
  const pendingSurfaceIds = [];
  /** @type {Record<string, A2uiRawSurfaceState>} */
  const rawSurfacesById = {};

  for (const [sid, entry] of state.surfaces.entries()) {
    /** @type {Record<string, Record<string, unknown>>} */
    const rawComponentsObj = {};
    for (const [cid, comp] of entry.rawComponents.entries()) {
      rawComponentsObj[cid] = /** @type {Record<string, unknown>} */ (cloneRawJson(comp));
    }
    rawSurfacesById[sid] = {
      surfaceId: sid,
      catalogId: entry.catalogId,
      componentsById: rawComponentsObj,
      dataModel: cloneDataModelObject(entry.dataModel, { maxStringBytes }),
    };
    if (!entry.rawComponents.has('root')) {
      if (allowIncomplete) {
        pendingSurfaceIds.push(sid);
      } else {
        throw new A2uiError('missing_root', `A2UI surface "${sid}" must contain a canonical "root" component.`);
      }
    } else {
      surfacesById[sid] = finalizeSurface(entry, registry, allowPartialDegradation, maxStringBytes);
    }
  }

  return deepFreeze(/** @type {A2uiMessageParseResult} */ ({
    version: '1.0',
    surfacesById,
    deletedSurfaceIds: [...state.deleted],
    pendingSurfaceIds,
    rawSurfacesById,
  }));
}

/**
 * Hydrate mutable multi-surface working state from a previous `A2uiMessageParseResult` (never mutating caller input).
 * @param {unknown} previousState
 * @param {Readonly<A2uiRegistry>} registry
 * @param {number} maxStringBytes
 * @returns {MutableMessageState}
 */
function hydrateMultiSurfaceState(previousState, registry, maxStringBytes) {
  /** @type {MutableMessageState} */
  const state = { surfaces: new Map(), deleted: new Set(), seenSurfaceId: null };
  if (previousState === null || previousState === undefined) return state;
  assertSafeInput(previousState);
  if (!isPlainObject(previousState)) {
    throw new A2uiError('invalid_envelope', 'Previous A2UI state must be a plain object or null.');
  }
  const rawMap = previousState.rawSurfacesById;
  if (rawMap !== undefined) {
    if (!isPlainObject(rawMap)) {
      throw new A2uiError('invalid_envelope', 'Previous state rawSurfacesById must be a plain object.');
    }
    for (const sid of Object.getOwnPropertyNames(rawMap)) {
      checkId(sid, 'invalid_envelope');
      if (state.surfaces.size >= MAX_MULTI_SURFACES) {
        throw new A2uiError('max_components_exceeded', `Too many active surfaces (max ${MAX_MULTI_SURFACES}).`);
      }
      const rawEntry = rawMap[sid];
      if (!isPlainObject(rawEntry) || !isPlainObject(rawEntry.componentsById)) {
        throw new A2uiError('invalid_envelope', `Invalid raw surface state for "${sid}".`);
      }
      const catalogId = rawEntry.catalogId === undefined
        ? registry.catalogId
        : checkString(rawEntry.catalogId, { maxBytes: 512, code: 'invalid_envelope' });
      /** @type {Map<string, Record<string, unknown>>} */
      const rawComponents = new Map();
      for (const cid of Object.getOwnPropertyNames(rawEntry.componentsById)) {
        checkId(cid);
        const comp = rawEntry.componentsById[cid];
        if (!isPlainObject(comp) || comp.id !== cid) {
          throw new A2uiError('invalid_component', `Component "${cid}" mismatch in previous state.`);
        }
        rawComponents.set(cid, /** @type {Record<string, unknown>} */ (cloneRawJson(comp)));
        if (rawComponents.size > A2UI_LIMITS.maxComponents) {
          throw new A2uiError('max_components_exceeded', `Surface exceeds maxComponents (${A2UI_LIMITS.maxComponents}).`);
        }
      }
      state.surfaces.set(sid, {
        surfaceId: sid,
        catalogId,
        rawComponents,
        dataModel: cloneDataModelObject(rawEntry.dataModel, { maxStringBytes }),
        // The earlier messages are checked already, so whatever is unreachable here was left behind.
        leftBehind: new Set(rawComponents.keys()),
      });
    }
  }
  if (Array.isArray(previousState.deletedSurfaceIds)) {
    for (const sid of previousState.deletedSurfaceIds) {
      const validSid = checkId(sid, 'invalid_envelope');
      if (!state.surfaces.has(validSid)) state.deleted.add(validSid);
    }
  }
  return state;
}

/**
 * Parse and validate an A2UI v1.0 multi-surface message stream (`A2uiMessage[]` or `{ version: '1.0', messages }`).
 * Supports independent per-`surfaceId` component graphs and data models, `deleteSurface`, and optional
 * `allowIncomplete` pre-`root` progressive accumulation.
 *
 * @param {unknown} input
 * @param {{
 *   registry?: Readonly<A2uiRegistry>,
 *   allowPartialDegradation?: boolean,
 *   allowIncomplete?: boolean,
 *   maxPayloadBytes?: number,
 *   maxStringBytes?: number,
 * }} [options]
 * @returns {Readonly<A2uiMessageParseResult>}
 */
export function parseA2uiMessages(input, options) {
  const { registry, allowPartialDegradation, allowIncomplete, maxPayloadBytes, maxStringBytes } = resolveParseOptions(
    options,
    DEFAULT_MULTI_SURFACE_MAX_PAYLOAD_BYTES,
  );
  assertPayloadWithinBytes(input, maxPayloadBytes);
  const messages = extractMessageArray(input);
  if (messages === null || messages.length === 0) {
    throw new A2uiError('invalid_envelope', 'A2UI message stream must be a non-empty message list.');
  }
  /** @type {MutableMessageState} */
  const state = { surfaces: new Map(), deleted: new Set(), seenSurfaceId: null };
  applyMessageList(state, messages, registry, { singleSurface: false, maxStringBytes });
  return buildMultiSurfaceResult(state, registry, allowPartialDegradation, allowIncomplete, maxStringBytes);
}

/**
 * Incrementally apply new A2UI v1.0 operations onto prior raw multi-surface state without replaying
 * already-applied operations or mutating `previousState`.
 *
 * @param {Readonly<A2uiMessageParseResult> | null | undefined} previousState
 * @param {unknown} operations
 * @param {{
 *   registry?: Readonly<A2uiRegistry>,
 *   allowPartialDegradation?: boolean,
 *   allowIncomplete?: boolean,
 *   maxPayloadBytes?: number,
 *   maxStringBytes?: number,
 * }} [options]
 * @returns {Readonly<A2uiMessageParseResult>}
 */
export function applyA2uiOperations(previousState, operations, options) {
  const { registry, allowPartialDegradation, allowIncomplete, maxPayloadBytes, maxStringBytes } = resolveParseOptions(
    options,
    DEFAULT_MULTI_SURFACE_MAX_PAYLOAD_BYTES,
  );
  assertPayloadWithinBytes(operations, maxPayloadBytes);
  const opList = extractMessageArray(operations);
  if (opList === null) {
    throw new A2uiError('invalid_envelope', 'A2UI operations must be an array or v1.0 message envelope.');
  }
  const state = hydrateMultiSurfaceState(previousState, registry, maxStringBytes);
  applyMessageList(state, opList, registry, { singleSurface: false, maxStringBytes });
  return buildMultiSurfaceResult(state, registry, allowPartialDegradation, allowIncomplete, maxStringBytes);
}

/**
 * Validate and deeply freeze an official A2UI v1.0 renderer-to-agent `action` envelope:
 * `{ version: '1.0', action: { name, surfaceId, sourceComponentId, timestamp, context } }`.
 *
 * @param {unknown} raw
 * @param {{
 *   surface?: Readonly<A2uiSurface>,
 *   requireDeclaredAction?: boolean,
 *   registry?: Readonly<A2uiRegistry>,
 *   maxPayloadBytes?: number,
 *   maxStringBytes?: number,
 * }} [options]
 * @returns {Readonly<A2uiActionEnvelope>}
 */
export function validateA2uiAction(raw, options = {}) {
  if (!isPlainObject(options)) {
    throw new A2uiError('invalid_envelope', 'Action validation options must be a plain object.');
  }
  const maxBytes = options.maxPayloadBytes === undefined
    ? A2UI_LIMITS.maxPayloadBytes
    : options.maxPayloadBytes;
  if (typeof maxBytes !== 'number' || !Number.isFinite(maxBytes) || maxBytes <= 0) {
    throw new A2uiError('invalid_envelope', 'maxPayloadBytes must be a positive number.');
  }
  const maxStringBytes = resolveMaxStringBytes(options.maxStringBytes);
  assertPayloadWithinBytes(raw, maxBytes);
  if (!isPlainObject(raw)) {
    throw new A2uiError('invalid_envelope', 'A2UI action envelope must be a plain object.');
  }
  if (raw.version !== '1.0') {
    throw new A2uiError('unsupported_version', 'Expected A2UI action version "1.0".');
  }
  assertKeys(raw, ['version', 'action']);
  if (!isPlainObject(raw.action)) {
    throw new A2uiError('invalid_envelope', 'A2UI action payload must be a plain object.');
  }
  assertKeys(raw.action, ['name', 'surfaceId', 'sourceComponentId', 'timestamp', 'context']);

  const name = checkId(raw.action.name, 'invalid_envelope');
  const excludedFns = options.registry?.excludedFunctions ?? A2UI_EXCLUDED_FUNCTIONS;
  if (Object.hasOwn(A2UI_EXCLUDED_FUNCTIONS, name) || Object.hasOwn(excludedFns, name)) {
    const info = A2UI_EXCLUDED_FUNCTIONS[/** @type {'openUrl'} */ (name)]
      ?? excludedFns[/** @type {'openUrl'} */ (name)];
    throw new A2uiError('excluded_action', info.reason);
  }
  const surfaceId = checkId(raw.action.surfaceId, 'invalid_envelope');
  let sourceComponentId = checkId(raw.action.sourceComponentId, 'invalid_envelope');
  const timestamp = checkString(raw.action.timestamp, { maxBytes: 64, code: 'invalid_envelope' });
  if (!isValidIsoTimestamp(timestamp)) {
    throw new A2uiError('invalid_envelope', 'Action timestamp must be a valid ISO-8601 date-time string.');
  }
  const context = cloneDataModelObject(raw.action.context, { maxStringBytes });

  if (options.surface !== undefined) {
    const surface = options.surface;
    if (!isPlainObject(surface) || typeof surface.surfaceId !== 'string' || !isPlainObject(surface.componentsById)) {
      throw new A2uiError('invalid_envelope', 'Invalid surface supplied to validateA2uiAction.');
    }
    if (surface.surfaceId !== surfaceId) {
      throw new A2uiError('invalid_envelope', `Action surfaceId "${surfaceId}" does not match surface "${surface.surfaceId}".`);
    }
    if (!Object.hasOwn(surface.componentsById, sourceComponentId)) {
      throw new A2uiError('missing_component', `Action sourceComponentId "${sourceComponentId}" does not exist on surface "${surfaceId}".`);
    }
    const sourceNode = surface.componentsById[sourceComponentId];
    if (isPlainObject(sourceNode) && sourceNode.degraded === true) {
      throw new A2uiError('excluded_component', `Action source component "${sourceComponentId}" is degraded.`);
    }
    if (options.requireDeclaredAction !== false) {
      const declared = Array.isArray(surface.submitActions) && surface.submitActions.includes(name);
      if (!declared) {
        throw new A2uiError('invalid_envelope', `Action "${name}" is not declared on surface "${surfaceId}".`);
      }
      const registry = options.registry ?? DEFAULT_REGISTRY;
      if (
        isPlainObject(sourceNode)
        && sourceNode.component === 'Button'
        && !isCustomCatalogNode(sourceNode, registry, surface.catalogId)
        && !(
          isPlainObject(sourceNode.action)
          && isPlainObject(sourceNode.action.event)
          && sourceNode.action.event.name === name
        )
      ) {
        throw new A2uiError('invalid_envelope', `Action "${name}" does not match Button "${sourceComponentId}".`);
      }
    }
    // The agent knows the declared component, not its copies in a list. The entry is in `context`.
    if (typeof sourceNode.sourceId === 'string') sourceComponentId = sourceNode.sourceId;
  }

  return deepFreeze(/** @type {A2uiActionEnvelope} */ ({
    version: '1.0',
    action: { name, surfaceId, sourceComponentId, timestamp, context },
  }));
}

/**
 * Construct and validate an official A2UI v1.0 renderer-to-agent `action` envelope.
 * @param {{
 *   name: string,
 *   surfaceId: string,
 *   sourceComponentId: string,
 *   context?: Record<string, unknown>,
 *   timestamp?: string,
 * }} params
 * @param {{
 *   surface?: Readonly<A2uiSurface>,
 *   requireDeclaredAction?: boolean,
 *   registry?: Readonly<A2uiRegistry>,
 *   maxPayloadBytes?: number,
 *   maxStringBytes?: number,
 * }} [options]
 * @returns {Readonly<A2uiActionEnvelope>}
 */
export function createA2uiAction(params, options = {}) {
  if (!isPlainObject(params)) {
    throw new A2uiError('invalid_envelope', 'Action parameters must be a plain object.');
  }
  assertKeys(params, ['name', 'surfaceId', 'sourceComponentId', 'context', 'timestamp']);
  return validateA2uiAction({
    version: '1.0',
    action: {
      name: params.name,
      surfaceId: params.surfaceId,
      sourceComponentId: params.sourceComponentId,
      timestamp: params.timestamp === undefined ? new Date().toISOString() : params.timestamp,
      context: params.context === undefined ? {} : params.context,
    },
  }, options);
}

/**
 * Extract referenced child IDs from a raw or normalized component node.
 * @param {Readonly<Record<string, unknown>>} node
 * @param {Readonly<A2uiRegistry>} registry
 * @param {string} [surfaceCatalogId]
 * @returns {string[]}
 */
function collectChildIds(node, registry, surfaceCatalogId) {
  const comp = lookupComponentDescriptor(node, registry, surfaceCatalogId);
  if (comp && typeof comp.getChildren === 'function') {
    return comp.getChildren(/** @type {Record<string, unknown>} */ (node)).filter((c) => typeof c === 'string');
  }
  /** @type {string[]} */
  const out = [];
  const list = isPlainObject(node.children)
    ? node.children.explicitList ?? [node.children.componentId]
    : node.children;
  if (Array.isArray(list)) for (const cid of list) if (typeof cid === 'string') out.push(cid);
  // In a component other than `Modal`, `content` is text. An unsupported one may hold IDs anywhere.
  const keys = comp && node.component !== 'Modal' ? ['child'] : ['child', 'trigger', 'content', 'entryPointChild', 'contentChild'];
  for (const key of keys) {
    if (typeof node[key] === 'string') out.push(/** @type {string} */ (node[key]));
  }
  const tabs = node.tabItems ?? node.tabs;
  if (Array.isArray(tabs)) {
    for (const tab of tabs) if (isPlainObject(tab) && typeof tab.child === 'string') out.push(tab.child);
  }
  return out;
}

/**
 * Collect the raw components `ids` and everything below them.
 * @param {Iterable<string>} ids
 * @param {ReadonlyMap<string, Readonly<Record<string, unknown>>>} components
 * @param {Readonly<A2uiRegistry>} registry
 * @param {string} catalogId
 * @param {Set<string>} [found]
 * @returns {Set<string>}
 */
function collectSubtrees(ids, components, registry, catalogId, found = new Set()) {
  const stack = [...ids];
  while (stack.length > 0) {
    const id = /** @type {string} */ (stack.pop());
    const component = components.get(id);
    if (!component || found.has(id)) continue;
    found.add(id);
    stack.push(...collectChildIds(component, registry, catalogId));
  }
  return found;
}

/**
 * List the raw components of a surface without those that earlier updates left behind, such as loading
 * placeholders. One `createSurface` message can't contain those, because nothing refers to them.
 * @param {Readonly<A2uiRawSurfaceState>} raw
 * @param {Readonly<A2uiRegistry>} [registry]
 * @returns {Array<Readonly<Record<string, unknown>>>}
 */
export function listUsedComponents(raw, registry = DEFAULT_REGISTRY) {
  const components = new Map(Object.entries(raw.componentsById));
  // Without a root, the surface is still incomplete, and every component may be needed.
  const used = collectSubtrees(components.has('root') ? ['root'] : components.keys(), components, registry, raw.catalogId);
  return [...components.values()].filter(({ id }) => used.has(/** @type {string} */ (id)));
}

/**
 * Deterministically visit reachable components from `'root'` in pre-order.
 * Honors custom registered container `desc.getChildren` when provided.
 * @param {Readonly<A2uiSurface>} surface
 * @param {(node: Readonly<Record<string, unknown>>) => void} visitor
 * @param {Readonly<A2uiRegistry>} [registry]
 */
function traverseSurface(surface, visitor, registry = DEFAULT_REGISTRY) {
  const visited = new Set();
  /** @param {string} id */
  function visit(id) {
    if (visited.has(id)) return;
    visited.add(id);
    const node = Object.hasOwn(surface.componentsById, id) ? surface.componentsById[id] : undefined;
    if (!node) return;
    visitor(node);
    if (node.degraded === true) return;
    for (const cid of collectChildIds(node, registry, surface.catalogId)) visit(cid);
  }
  visit(surface.rootId);
}

const BUILTIN_INPUT_COMPONENTS = new Set(['ChoicePicker', 'CheckBox', 'TextField', 'Slider', 'DateTimeInput']);

/**
 * Return `true` when `node` is an active (non-degraded) interactive control with a path binding.
 * @param {Readonly<Record<string, unknown>>} node
 * @param {Readonly<A2uiRegistry>} registry
 * @param {string} [surfaceCatalogId]
 * @returns {boolean}
 */
function isWritableInputNode(node, registry, surfaceCatalogId) {
  if (node.degraded === true || !isA2uiPathBinding(node.value)) return false;
  const comp = /** @type {string} */ (node.component);
  const custom = isCustomCatalogNode(node, registry, surfaceCatalogId);
  if (!custom && BUILTIN_INPUT_COMPONENTS.has(comp)) return true;
  if (!custom && (comp === 'Tabs' || comp === 'Button')) return false;
  const desc = lookupComponentDescriptor(node, registry, surfaceCatalogId);
  return Boolean(desc && desc.kind === 'interactive');
}

/**
 * Return `true` iff `surface` shows at least one non-degraded writable control or submit action with its initial data.
 * @param {Readonly<A2uiSurface>} surface
 * @param {Readonly<A2uiRegistry>} [registry]
 * @returns {boolean}
 */
export function hasInteractiveA2uiControls(surface, registry = DEFAULT_REGISTRY) {
  if (!surface || !surface.componentsById) return false;
  const shown = expandA2uiSurface(surface, surface.initialDataModel, registry);
  if (Array.isArray(shown.submitActions) && shown.submitActions.length > 0) return true;
  let found = false;
  traverseSurface(shown, (node) => {
    if (!found && isWritableInputNode(node, registry, surface.catalogId)) found = true;
  }, registry);
  return found;
}

/**
 * Strict structural equality for JSON data-model values (prototype-safe).
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a === 0 && b === 0) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  const objA = /** @type {Record<string, unknown>} */ (a);
  const objB = /** @type {Record<string, unknown>} */ (b);
  for (const key of keysA) {
    if (!Object.hasOwn(objB, key) || !deepEqual(objA[key], objB[key])) return false;
  }
  return true;
}

/**
 * @typedef {{ writable: boolean, children: Map<string, WritableTrieNode> }} WritableTrieNode
 */

/**
 * Collect the exact trie of writable bound JSON pointers from active, reachable
 * interactive controls on `surface`.
 * @param {Readonly<A2uiSurface>} surface
 * @param {Readonly<A2uiRegistry>} registry
 * @returns {WritableTrieNode}
 */
function buildWritableTrie(surface, registry) {
  /** @type {WritableTrieNode} */
  const root = { writable: false, children: new Map() };
  traverseSurface(surface, (node) => {
    if (!isWritableInputNode(node, registry, surface.catalogId)) return;
    const ptr = getA2uiPath(node.value);
    if (ptr === null) return;
    const segments = parsePointer(ptr);
    if (segments.length === 0) return;
    let cur = root;
    for (const seg of segments) {
      let next = cur.children.get(seg);
      if (!next) {
        next = { writable: false, children: new Map() };
        cur.children.set(seg, next);
      }
      cur = next;
    }
    cur.writable = true;
  }, registry);
  return root;
}

/**
 * Reconcile a submitted `dataModel` against the surface's writable bound paths
 * and immutable `initialDataModel`:
 * - Reject any undeclared key/path outside active writable bindings and `initialDataModel`.
 * - Reject any client mutation of a read-only `initialDataModel` path.
 * - Restore omitted read-only `initialDataModel` paths from the server's authoritative copy
 *   so omitting bounds/labels cannot weaken checks or corrupt dynamic summaries.
 *
 * @param {Record<string, unknown>} submitted
 * @param {Readonly<Record<string, unknown>>} initial
 * @param {WritableTrieNode} trieRoot
 * @param {(componentId: string, label: string, message: string) => void} addError
 * @param {number} [maxStringBytes]
 * @returns {Record<string, unknown>}
 */
function reconcileDataModel(submitted, initial, trieRoot, addError, maxStringBytes = A2UI_LIMITS.maxStringLength) {
  /** @param {string} seg */
  const encodeSeg = (seg) => seg.replace(/~/g, '~0').replace(/\//g, '~1');

  /**
   * @param {unknown} subVal
   * @param {boolean} hasSub
   * @param {unknown} initVal
   * @param {boolean} hasInit
   * @param {WritableTrieNode | undefined} trieNode
   * @param {string} ptrTrail
   * @returns {{ include: boolean, value: unknown }}
   */
  function visit(subVal, hasSub, initVal, hasInit, trieNode, ptrTrail) {
    // Leaf writable bound path: client value is authorized (control validators check domain/type).
    if (trieNode && trieNode.writable && trieNode.children.size === 0) {
      return hasSub ? { include: true, value: subVal } : { include: false, value: undefined };
    }

    // Disjoint from all writable bindings: either read-only initialDataModel or undeclared.
    if (!trieNode) {
      if (!hasInit) {
        if (hasSub) addError('root', 'Submission', `Unexpected dataModel field "${ptrTrail}".`);
        return { include: false, value: undefined };
      }
      if (hasSub && !deepEqual(subVal, initVal)) {
        addError('root', 'Submission', `Read-only dataModel field "${ptrTrail}" cannot be modified.`);
      }
      return { include: true, value: cloneDataModelValue(initVal, { maxStringBytes }) };
    }

    // Intermediate container along one or more writable paths.
    if (!hasSub) {
      if (!hasInit) return { include: false, value: undefined };
      if (Array.isArray(initVal)) {
        /** @type {unknown[]} */
        const arrOut = [];
        let lastIncluded = -1;
        for (let idx = 0; idx < initVal.length; idx += 1) {
          const key = String(idx);
          const childRes = visit(undefined, false, initVal[idx], true, trieNode.children.get(key), `${ptrTrail}/${key}`);
          if (childRes.include) {
            while (arrOut.length < idx) arrOut.push(null);
            arrOut.push(childRes.value);
            lastIncluded = idx;
          }
        }
        return lastIncluded >= 0 ? { include: true, value: arrOut } : { include: false, value: undefined };
      }
      if (isPlainObject(initVal)) {
        /** @type {Record<string, unknown>} */
        const objOut = {};
        let anyIncluded = false;
        for (const key of Object.keys(initVal)) {
          const childRes = visit(undefined, false, initVal[key], true, trieNode.children.get(key), `${ptrTrail}/${encodeSeg(key)}`);
          if (childRes.include) {
            objOut[key] = childRes.value;
            anyIncluded = true;
          }
        }
        return anyIncluded ? { include: true, value: objOut } : { include: false, value: undefined };
      }
      return { include: false, value: undefined };
    }

    if (Array.isArray(subVal)) {
      if (hasInit && !Array.isArray(initVal)) {
        addError('root', 'Submission', `Unexpected array for dataModel field "${ptrTrail}".`);
        return { include: true, value: cloneDataModelValue(initVal, { maxStringBytes }) };
      }
      const initArr = hasInit && Array.isArray(initVal) ? initVal : null;
      const maxLen = Math.max(subVal.length, initArr ? initArr.length : 0);
      /** @type {unknown[]} */
      const arrOut = [];
      for (let idx = 0; idx < maxLen; idx += 1) {
        const key = String(idx);
        const childHasSub = idx < subVal.length;
        const childHasInit = initArr !== null && idx < initArr.length;
        const childRes = visit(
          childHasSub ? subVal[idx] : undefined,
          childHasSub,
          childHasInit ? initArr[idx] : undefined,
          childHasInit,
          trieNode.children.get(key),
          `${ptrTrail}/${key}`,
        );
        if (childRes.include) {
          while (arrOut.length < idx) arrOut.push(null);
          arrOut.push(childRes.value);
        }
      }
      return { include: true, value: arrOut };
    }

    if (isPlainObject(subVal)) {
      if (hasInit && !isPlainObject(initVal)) {
        addError('root', 'Submission', `Unexpected object for dataModel field "${ptrTrail}".`);
        return { include: true, value: cloneDataModelValue(initVal, { maxStringBytes }) };
      }
      const initObj = hasInit && isPlainObject(initVal) ? initVal : null;
      const keys = new Set(Object.keys(subVal));
      if (initObj) {
        for (const key of Object.keys(initObj)) keys.add(key);
      }
      /** @type {Record<string, unknown>} */
      const objOut = {};
      for (const key of keys) {
        const childHasSub = Object.hasOwn(subVal, key);
        const childHasInit = initObj !== null && Object.hasOwn(initObj, key);
        const childRes = visit(
          childHasSub ? subVal[key] : undefined,
          childHasSub,
          childHasInit ? initObj[key] : undefined,
          childHasInit,
          trieNode.children.get(key),
          `${ptrTrail}/${encodeSeg(key)}`,
        );
        if (childRes.include) objOut[key] = childRes.value;
      }
      return { include: true, value: objOut };
    }

    if (trieNode.writable) {
      return { include: true, value: subVal };
    }
    addError('root', 'Submission', `Expected object for dataModel container "${ptrTrail}".`);
    return { include: false, value: undefined };
  }

  // Always reconcile root as a plain object (even when a surface has zero interactive controls).
  const rootKeys = new Set(Object.keys(submitted));
  if (isPlainObject(initial)) {
    for (const key of Object.keys(initial)) rootKeys.add(key);
  }
  /** @type {Record<string, unknown>} */
  const merged = {};
  for (const key of rootKeys) {
    const childHasSub = Object.hasOwn(submitted, key);
    const childHasInit = isPlainObject(initial) && Object.hasOwn(initial, key);
    const res = visit(
      childHasSub ? submitted[key] : undefined,
      childHasSub,
      childHasInit ? initial[key] : undefined,
      childHasInit,
      trieRoot.children.get(key),
      `/${encodeSeg(key)}`,
    );
    if (res.include) merged[key] = res.value;
  }
  return merged;
}

/**
 * Determine the effective catalogId for resolving functions on `node`.
 * @param {Readonly<Record<string, unknown>>} node
 * @param {string} [surfaceCatalogId]
 * @returns {string | undefined}
 */
function nodeCatalogId(node, surfaceCatalogId) {
  return typeof node['@catalogId'] === 'string' ? node['@catalogId'] : surfaceCatalogId;
}

/**
 * Resolve a component's human-readable label string. Without a visible label, it is the one for
 * screen readers, or else the component's ID.
 * @param {Readonly<Record<string, unknown>>} node
 * @param {Record<string, unknown>} dataModel
 * @param {Readonly<A2uiRegistry>} registry
 * @param {string} [surfaceCatalogId]
 * @returns {string}
 */
export function resolveLabel(node, dataModel, registry, surfaceCatalogId) {
  // A fixed label is the same for every entry of a list, so the position tells the entries apart.
  const position = node.position ? ` (${node.position})` : '';
  const spoken = isPlainObject(node.accessibility) ? node.accessibility.label : undefined;
  for (const expr of [node.label, spoken]) {
    const label = a2uiText(resolveDynamic(expr, dataModel, registry, 0, nodeCatalogId(node, surfaceCatalogId))).trim();
    if (label) return typeof expr === 'string' ? label + position : label;
  }
  return `${node.sourceId ?? node.id}${position}`;
}

/**
 * Return the message of a failing check, or `null` when it passes or only warns.
 * @param {{ condition: unknown, message?: unknown }} check
 * @param {unknown} result
 * @param {boolean} onButton
 * @returns {string | null}
 */
function failedCheckMessage(check, result, onButton) {
  if (isValid(result)) return null;
  const detail = isPlainObject(result) ? result : {};
  if (detail.severity === 'warning' || detail.severity === 'info') return null;
  // A result in the data brings its own finding, but a function's message is only the default.
  const messages = isA2uiPathBinding(check.condition) ? [detail.message, check.message] : [check.message, detail.message];
  const found = messages.find((message) => typeof message === 'string' && message);
  if (found) return /** @type {string} */ (found);
  if (onButton) return 'Complete the form first.';
  const call = isA2uiFunctionCall(check.condition) ? getA2uiCallName(check.condition) : '';
  return call === 'required' ? 'This field is required.'
    : call === 'email' ? 'Enter a valid email address.' : 'Check this value.';
}

/**
 * Evaluate the declared `checks` on shown non-degraded components of `surface`.
 *
 * A button's checks belong to that button alone. With `componentId`, the ID of the clicked button as
 * `expandA2uiSurface` returns it, the checks of all other buttons are left out. Without it, all count.
 * @param {Readonly<A2uiSurface>} surface
 * @param {Record<string, unknown>} dataModel
 * @param {Readonly<A2uiRegistry>} [registry]
 * @param {{ maxStringBytes?: number, componentId?: string }} [options]
 * @returns {{
 *   valid: boolean,
 *   errorsByComponentId: Record<string, string[]>,
 *   errors: Array<{ componentId: string, label: string, message: string }>,
 * }}
 */
export function evaluateA2uiChecks(surface, dataModel, registry = DEFAULT_REGISTRY, options = {}) {
  const maxStringBytes = resolveMaxStringBytes(options?.maxStringBytes);
  const { componentId } = options ?? {};
  const model = cloneDataModelObject(dataModel ?? {}, { maxStringBytes });
  /** @type {Record<string, string[]>} */
  const errorsByComponentId = {};
  /** @type {Array<{ componentId: string, label: string, message: string }>} */
  const errors = [];

  traverseSurface(expandA2uiSurface(surface, model, registry), (node) => {
    if (node.degraded === true || !Array.isArray(node.checks) || node.checks.length === 0) return;
    const id = /** @type {string} */ (node.id);
    const onButton = node.component === 'Button';
    if (onButton && componentId !== undefined && componentId !== id) return;
    const catId = nodeCatalogId(node, surface.catalogId);
    const label = resolveLabel(node, model, registry, surface.catalogId);
    for (const check of node.checks) {
      /** @type {unknown} */
      let result = false;
      try {
        result = resolveDynamic(check.condition, model, registry, 0, catId);
      } catch {
        // A check that can't be evaluated fails.
      }
      const message = failedCheckMessage(check, result, onButton);
      if (message !== null) {
        if (!Object.hasOwn(errorsByComponentId, id)) errorsByComponentId[id] = [];
        errorsByComponentId[id].push(message);
        errors.push({ componentId: id, label, message });
      }
    }
  }, registry);

  return { valid: errors.length === 0, errorsByComponentId, errors };
}

/**
 * Determine whether a ChoicePicker allows multiple selections.
 * @param {Readonly<Record<string, unknown>>} node
 */
function isMultiChoicePicker(node) {
  if (typeof node.maxAllowedSelections === 'number') {
    return node.maxAllowedSelections > 1;
  }
  return node.variant === 'checkboxes' || node.variant === 'chips';
}

/**
 * Check whether a bound control has a non-empty value or differs from `initialDataModel`.
 * @param {Readonly<A2uiSurface>} surface
 * @param {Record<string, unknown>} dataModel
 * @param {Readonly<A2uiRegistry>} [registry]
 * @returns {{ hasAnyValue: boolean, hasStructuredChanges: boolean, interactiveCount: number }}
 */
function inspectStructuredState(surface, dataModel, registry = DEFAULT_REGISTRY) {
  let hasAnyValue = false;
  let hasStructuredChanges = false;
  let interactiveCount = 0;

  traverseSurface(surface, (node) => {
    if (!isWritableInputNode(node, registry, surface.catalogId)) return;
    const ptr = getA2uiPath(node.value);
    if (ptr === null) return;
    const comp = /** @type {string} */ (node.component);
    const isCustomCatalog = isCustomCatalogNode(node, registry, surface.catalogId);
    interactiveCount += 1;
    const val = getPointer(dataModel, ptr);
    const initial = getPointer(surface.initialDataModel, ptr);
    const changed = !deepEqual(val, initial);

    let nonEmpty = false;
    if (!isCustomCatalog && comp === 'ChoicePicker') {
      nonEmpty = (typeof val === 'string' && val.length > 0) || (Array.isArray(val) && val.length > 0);
    } else if (!isCustomCatalog && comp === 'CheckBox') {
      nonEmpty = val === true || (val === false && initial === true) || (val === false && initial === undefined);
    } else if (!isCustomCatalog && comp === 'TextField') {
      nonEmpty = (typeof val === 'string' && val.trim().length > 0) || (typeof val === 'number' && Number.isFinite(val));
    } else if (!isCustomCatalog && comp === 'Slider') {
      nonEmpty = typeof val === 'number' && Number.isFinite(val);
    } else if (!isCustomCatalog && comp === 'DateTimeInput') {
      nonEmpty = typeof val === 'string' && val.trim().length > 0;
    } else {
      nonEmpty = val !== undefined && val !== null && val !== '' && !(Array.isArray(val) && val.length === 0);
    }

    if (nonEmpty) hasAnyValue = true;
    if (changed && nonEmpty) hasStructuredChanges = true;
    if (changed && !isCustomCatalog && comp === 'CheckBox' && typeof val === 'boolean') hasStructuredChanges = true;
    // Also detect non-empty tampered/invalid values even when they match non-standard types.
    if (changed && val !== undefined && val !== null && val !== '' && !(Array.isArray(val) && val.length === 0)) {
      hasStructuredChanges = true;
    }
  }, registry);

  return { hasAnyValue, hasStructuredChanges, interactiveCount };
}

/**
 * Authoritatively validate a submitted `dataModel` and optional verbatim `text` note
 * against a normalized A2UI v1.0 surface. Never mutates caller input.
 *
 * `componentId` names the clicked button as `expandA2uiSurface` returns it. Then only that button's
 * checks and the checks on fields count, and the click is an answer even when every field is empty.
 *
 * @param {Readonly<A2uiSurface>} surface
 * @param {unknown} dataModel
 * @param {unknown} [text]
 * @param {{ allowNoteOnly?: boolean, registry?: Readonly<A2uiRegistry>, maxStringBytes?: number, componentId?: string }} [options]
 * @returns {{
 *   ok: boolean,
 *   dataModel: Record<string, unknown>,
 *   errors: Array<{ componentId: string, label: string, message: string }>,
 *   errorsByComponentId: Record<string, string[]>,
 * }}
 */
export function validateA2uiSubmission(surface, dataModel, text, options = {}) {
  const registry = options.registry ?? DEFAULT_REGISTRY;
  const allowNoteOnly = options.allowNoteOnly === true;
  const maxStringBytes = resolveMaxStringBytes(options.maxStringBytes);
  const { componentId: clickedId } = options;

  /** @type {Record<string, string[]>} */
  const errorsByComponentId = {};
  /** @type {Array<{ componentId: string, label: string, message: string }>} */
  const errors = [];
  /** @param {string} componentId @param {string} label @param {string} message */
  const addError = (componentId, label, message) => {
    if (!Object.hasOwn(errorsByComponentId, componentId)) errorsByComponentId[componentId] = [];
    errorsByComponentId[componentId].push(message);
    errors.push({ componentId, label, message });
  };

  /** @type {Record<string, unknown>} */
  let cloned;
  try {
    assertSafeInput(dataModel);
    cloned = cloneDataModelObject(dataModel, { maxStringBytes });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid dataModel.';
    addError('root', 'Submission', msg);
    return { ok: false, dataModel: {}, errors, errorsByComponentId };
  }

  let hasNote = false;
  if (text !== undefined) {
    if (typeof text !== 'string' || CONTROL_CHAR_RE.test(text) || !isValidUtf8String(text)
      || utf8Bytes(text) > 32 * 1024) {
      addError('root', 'Note', 'Note must be a valid UTF-8 string within bounds.');
      return { ok: false, dataModel: cloned, errors, errorsByComponentId };
    }
    hasNote = text.trim().length > 0;
  }

  // Reconcile submitted keys against writable bound pointers and immutable server initialDataModel.
  // In a list, that means the inputs of the entries that the agent sent.
  const writableTrie = buildWritableTrie(expandA2uiSurface(surface, surface.initialDataModel, registry), registry);
  let authoritativeModel = reconcileDataModel(cloned, surface.initialDataModel ?? {}, writableTrie, addError, maxStringBytes);
  try {
    authoritativeModel = cloneDataModelObject(authoritativeModel, { maxStringBytes });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid dataModel.';
    addError('root', 'Submission', msg);
    return { ok: false, dataModel: {}, errors, errorsByComponentId };
  }

  // Validate types, declared option membership, and domain bounds on every active control.
  const shown = expandA2uiSurface(surface, authoritativeModel, registry);
  traverseSurface(shown, (node) => {
    if (!isWritableInputNode(node, registry, surface.catalogId)) return;
    const ptr = getA2uiPath(node.value);
    if (ptr === null) return;
    const id = /** @type {string} */ (node.id);
    const comp = /** @type {string} */ (node.component);
    const isCustomCatalog = isCustomCatalogNode(node, registry, surface.catalogId);
    const label = resolveLabel(node, authoritativeModel, registry, surface.catalogId);
    const val = getPointer(authoritativeModel, ptr);
    // The user didn't choose a value that the agent sent, so it may be one that this input can't produce.
    const unchanged = val === getPointer(surface.initialDataModel, ptr);

    if (!isCustomCatalog && comp === 'ChoicePicker') {
      const allowed = new Set(
        /** @type {Array<{ value: string }>} */ (node.options).map((o) => o.value),
      );
      if (val === undefined || val === null || val === '' || (Array.isArray(val) && val.length === 0)) {
        return;
      }
      const multi = isMultiChoicePicker(node);
      if (!multi) {
        if (typeof val === 'string') {
          if (!allowed.has(val)) addError(id, label, `Invalid choice "${val}".`);
        } else if (Array.isArray(val)) {
          if (val.length > 1) {
            addError(id, label, 'Only one option may be selected.');
          } else if (typeof val[0] !== 'string' || !allowed.has(val[0])) {
            addError(id, label, 'Selected option is not allowed.');
          }
        } else {
          addError(id, label, 'ChoicePicker value must be a string or single-item array.');
        }
      } else {
        if (!Array.isArray(val)) {
          addError(id, label, 'Multi-select ChoicePicker value must be an array.');
          return;
        }
        const seen = new Set();
        for (const item of val) {
          if (typeof item !== 'string' || !allowed.has(item)) {
            addError(id, label, 'Selected option is not in declared options.');
            return;
          }
          if (seen.has(item)) {
            addError(id, label, 'Duplicate selection is not allowed.');
            return;
          }
          seen.add(item);
        }
        if (typeof node.maxAllowedSelections === 'number' && val.length > node.maxAllowedSelections) {
          addError(id, label, `Select at most ${node.maxAllowedSelections} options.`);
        }
      }
      return;
    }

    if (!isCustomCatalog && comp === 'CheckBox') {
      if (val !== undefined && val !== null && typeof val !== 'boolean') {
        addError(id, label, 'CheckBox value must be a boolean.');
      }
      return;
    }

    if (!isCustomCatalog && comp === 'TextField') {
      if (val === undefined || val === null) return;
      if (node.variant === 'number') {
        if (typeof val === 'number') {
          if (!Number.isFinite(val)) addError(id, label, 'Enter a valid number.');
        } else if (typeof val === 'string') {
          if (utf8Bytes(val) > maxStringBytes) {
            addError(id, label, 'Input exceeds maximum length.');
          } else if (val.trim().length > 0 && !Number.isFinite(Number(val.trim()))) {
            addError(id, label, 'Enter a valid number.');
          }
        } else {
          addError(id, label, 'Number field value must be a number or numeric string.');
        }
        return;
      }
      const content = unchanged ? numberAsText(val) : val;
      if (typeof content !== 'string') {
        addError(id, label, 'TextField value must be a string.');
        return;
      }
      if (utf8Bytes(content) > maxStringBytes || CONTROL_CHAR_RE.test(content) || !isValidUtf8String(content)) {
        addError(id, label, 'TextField value exceeds bounds or contains invalid characters.');
        return;
      }
      if (node.variant === 'email' && content.trim().length > 0 && !isValidEmail(content)) {
        addError(id, label, 'Enter a valid email address.');
      }
      return;
    }

    if (!isCustomCatalog && comp === 'Slider') {
      if (val === undefined || val === null) return;
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        addError(id, label, 'Slider value must be a finite number.');
        return;
      }
      const min = /** @type {number} */ (node.min);
      const max = /** @type {number} */ (node.max);
      if (val < min || val > max) {
        addError(id, label, `Value must be between ${min} and ${max}.`);
        return;
      }
      if (typeof node.step === 'number' && !unchanged) {
        const steps = (val - min) / node.step;
        if (Math.abs(Math.round(steps) - steps) > 1e-9) {
          addError(id, label, `Value must align with step ${node.step}.`);
        }
      }
      return;
    }

    if (!isCustomCatalog && comp === 'DateTimeInput') {
      if (val === undefined || val === null || val === '') return;
      if (typeof val !== 'string') {
        addError(id, label, 'DateTimeInput value must be an ISO string.');
        return;
      }
      const enableDate = Boolean(node.enableDate);
      const enableTime = Boolean(node.enableTime);
      const parsed = parseDateTimeValue(val, enableDate, enableTime);
      if (parsed === null) {
        addError(id, label, 'Enter a valid ISO date/time value.');
        return;
      }
      if (typeof node.min === 'string') {
        const minVal = /** @type {number} */ (parseDateTimeValue(node.min, enableDate, enableTime));
        if (parsed < minVal) addError(id, label, `Value must be on or after ${node.min}.`);
      }
      if (typeof node.max === 'string') {
        const maxVal = /** @type {number} */ (parseDateTimeValue(node.max, enableDate, enableTime));
        if (parsed > maxVal) addError(id, label, `Value must be on or before ${node.max}.`);
      }
      return;
    }

    // Custom registered component validator hook (including `@catalogId` catalogs).
    const desc = lookupComponentDescriptor(node, registry, surface.catalogId);
    if (desc && typeof desc.validate === 'function') {
      const errMsg = desc.validate(/** @type {Record<string, unknown>} */ (node), val, authoritativeModel);
      if (typeof errMsg === 'string' && errMsg) {
        addError(id, label, errMsg);
      }
    }
  }, registry);

  if (errors.length > 0) {
    return { ok: false, dataModel: authoritativeModel, errors, errorsByComponentId };
  }

  const state = inspectStructuredState(shown, authoritativeModel, registry);

  // Note-only bypass for `fact` requests when user supplies a non-empty note and no structured edits.
  // A clicked button still needs its own checks.
  const noteOnly = allowNoteOnly && hasNote && !state.hasStructuredChanges;

  // Evaluate declared component checks against authoritative model (with read-only server values).
  const checkResult = evaluateA2uiChecks(shown, authoritativeModel, registry, { maxStringBytes, componentId: clickedId });
  for (const { componentId, label, message } of checkResult.errors) {
    if (!noteOnly || componentId === clickedId) addError(componentId, label, message);
  }
  if (errors.length > 0) {
    return { ok: false, dataModel: authoritativeModel, errors, errorsByComponentId };
  }

  // Without a click, a value, or a note, nobody could tell what the user decided.
  if (clickedId === undefined && !state.hasAnyValue && !hasNote) {
    const message = !shown.submitActions?.length ? 'Provide at least one structured answer or a note.'
      : state.interactiveCount > 0 ? 'Click a button in the form, fill in a field, or add a note.'
        : 'Click a button in the form, or add a note.';
    addError('root', 'Submission', message);
    return { ok: false, dataModel: authoritativeModel, errors, errorsByComponentId };
  }

  return { ok: true, dataModel: authoritativeModel, errors: [], errorsByComponentId: {} };
}

/**
 * Name a button by its visible text, or else by what a screen reader says, or else by its ID.
 * @param {Readonly<Record<string, any>>} button
 * @param {Readonly<A2uiSurface>} shown The surface as `expandA2uiSurface` returns it.
 * @param {Record<string, unknown>} model
 * @param {Readonly<A2uiRegistry>} registry
 * @returns {string}
 */
function nameButton(button, shown, model, registry) {
  /**
   * Read the text of a component, or else the texts of everything below it.
   * @param {Readonly<Record<string, any>>} node
   * @param {(node: Readonly<Record<string, any>>) => unknown} pick
   * @returns {string}
   */
  const read = (node, pick) => a2uiText(resolveDynamic(pick(node), model, registry, 0, nodeCatalogId(node, shown.catalogId))).trim()
    || collectChildIds(node, registry, shown.catalogId).map((id) => read(shown.componentsById[id], pick)).filter(Boolean).join(' ');
  // A button with a `child` shows that instead of its label. Left-out media shows its description.
  return read(button, (node) => node.text ?? node.detail ?? (node.child ? undefined : node.label))
    || read(button, (node) => node.accessibility?.label)
    || (button.sourceId ?? button.id);
}

/**
 * Deterministically build human-readable `{ label, value }` summary rows from `'root'`
 * for every answered input control, followed by one for the clicked button, and by
 * `{ label: 'Note', value: text }` verbatim when a non-empty note is supplied.
 *
 * `componentId` names the clicked button as `expandA2uiSurface` returns it.
 *
 * @param {Readonly<A2uiSurface>} surface
 * @param {Record<string, unknown>} dataModel
 * @param {string} [text]
 * @param {Readonly<A2uiRegistry>} [registry]
 * @param {{ maxStringBytes?: number, componentId?: string }} [options]
 * @returns {Array<{ label: string, value: string }>}
 */
export function buildA2uiSummary(surface, dataModel, text, registry = DEFAULT_REGISTRY, options = {}) {
  const maxStringBytes = resolveMaxStringBytes(options?.maxStringBytes);
  const model = cloneDataModelObject(dataModel ?? {}, { maxStringBytes });
  /** @type {Array<{ label: string, value: string }>} */
  const rows = [];
  const shown = expandA2uiSurface(surface, model, registry);
  const state = inspectStructuredState(shown, model, registry);
  // A note was the whole answer when the checks on fields fail. No button has an empty ID, so buttons don't count.
  const noteOnlyFallback = typeof text === 'string' && text.trim().length > 0
    && !state.hasStructuredChanges
    && !evaluateA2uiChecks(shown, model, registry, { maxStringBytes, componentId: '' }).valid;

  traverseSurface(shown, (node) => {
    if (!isWritableInputNode(node, registry, surface.catalogId)) return;
    const ptr = getA2uiPath(node.value);
    if (ptr === null) return;
    const comp = /** @type {string} */ (node.component);
    const isCustomCatalog = isCustomCatalogNode(node, registry, surface.catalogId);
    const catId = nodeCatalogId(node, surface.catalogId);
    const label = resolveLabel(node, model, registry, surface.catalogId);
    const val = getPointer(model, ptr);
    const initial = getPointer(surface.initialDataModel, ptr);
    if (noteOnlyFallback && deepEqual(val, initial)) return;

    if (!isCustomCatalog && comp === 'ChoicePicker') {
      const options = /** @type {Array<{ value: string, label: unknown }>} */ (node.options);
      const selectedValues = Array.isArray(val)
        ? val.filter((v) => typeof v === 'string')
        : typeof val === 'string' && val.length > 0
          ? [val]
          : [];
      if (selectedValues.length === 0) return;
      const labels = selectedValues
        .map((v) => {
          const match = options.find((o) => o.value === v);
          if (!match) return null;
          return a2uiText(resolveDynamic(match.label, model, registry, 0, catId)).trim() || v;
        })
        .filter((v) => v !== null);
      if (labels.length > 0) {
        rows.push({ label, value: labels.join('; ') });
      }
      return;
    }

    if (!isCustomCatalog && comp === 'CheckBox') {
      if (val === true) {
        rows.push({ label, value: 'Yes' });
      } else if (val === false && (initial === true || initial === undefined)) {
        rows.push({ label, value: 'No' });
      }
      return;
    }

    if (!isCustomCatalog && comp === 'TextField') {
      if (typeof val === 'number' && Number.isFinite(val)) {
        rows.push({ label, value: String(val) });
      } else if (typeof val === 'string' && val.trim().length > 0) {
        rows.push({ label, value: node.variant === 'obscured' ? '••••••••' : val });
      }
      return;
    }

    if (!isCustomCatalog && comp === 'Slider') {
      if (typeof val === 'number' && Number.isFinite(val)) {
        const formatted = String(DEFAULT_FUNCTIONS.formatNumber({ value: val }));
        const suffix = typeof node.unit === 'string' && node.unit ? ` ${node.unit}` : '';
        rows.push({ label, value: `${formatted}${suffix}` });
      }
      return;
    }

    if (!isCustomCatalog && comp === 'DateTimeInput') {
      if (typeof val === 'string' && val.trim().length > 0) {
        const enableDate = Boolean(node.enableDate);
        const enableTime = Boolean(node.enableTime);
        if (enableDate && !enableTime) {
          const formatted = String(DEFAULT_FUNCTIONS.formatDate({ value: val }));
          rows.push({ label, value: formatted || val });
        } else if (enableDate && enableTime) {
          const [date, time] = val.split('T');
          const formattedDate = String(DEFAULT_FUNCTIONS.formatDate({ value: date }));
          // The input shows hours and minutes, also when the agent sent seconds or a time zone.
          rows.push({ label, value: formattedDate && time ? `${formattedDate} · ${time.slice(0, 5)}` : val });
        } else {
          rows.push({ label, value: val });
        }
      }
      return;
    }

    const desc = lookupComponentDescriptor(node, registry, surface.catalogId);
    if (desc && typeof desc.summarize === 'function') {
      const custom = desc.summarize(/** @type {Record<string, unknown>} */ (node), val, model);
      if (custom) rows.push(custom);
    }
  }, registry);

  const button = shown.componentsById[options?.componentId ?? ''];
  if (button?.component === 'Button') {
    const entry = button.position ? ` (entry ${button.position})` : '';
    rows.push({ label: 'Button', value: nameButton(button, shown, model, registry) + entry });
  }

  if (typeof text === 'string' && text.trim().length > 0) {
    rows.push({ label: 'Note', value: text });
  }

  return rows;
}

/**
 * Deterministic plain-text fallback formatter for chat-only sessions (FR-008).
 * Emits concise numbered options, descriptions, and field prompts with ZERO raw A2UI JSON syntax.
 *
 * @param {Readonly<A2uiSurface>} surface
 * @param {Readonly<A2uiRegistry>} [registry]
 * @returns {string}
 */
export function renderA2uiTextFallback(surface, registry = DEFAULT_REGISTRY) {
  const model = /** @type {Record<string, unknown>} */ (surface.initialDataModel ?? {});
  const shown = expandA2uiSurface(surface, model, registry);
  /** @type {string[]} */
  const lines = [];
  let itemNum = 0;

  /** @param {string} str */
  const clean = (str) => str.replace(/[{}]/g, '').trim();

  const visited = new Set();
  /** @param {string} id */
  function walk(id) {
    if (visited.has(id)) return;
    visited.add(id);
    const node = Object.hasOwn(shown.componentsById, id) ? shown.componentsById[id] : undefined;
    if (!node) return;
    const comp = /** @type {string} */ (node.component);
    const isCustomCatalog = isCustomCatalogNode(node, registry, surface.catalogId);
    /** @param {unknown} expr */
    const read = (expr) => clean(a2uiText(resolveDynamic(expr, model, registry, 0, nodeCatalogId(node, surface.catalogId))));

    if (node.degraded === true) {
      const detail = typeof node.detail === 'string' && node.detail ? `: ${clean(node.detail)}` : '';
      lines.push(`[Omitted ${clean(comp).toLowerCase()}${detail}]`);
      return;
    }

    if (!isCustomCatalog) {
      if (comp === 'Text') {
        const text = read(node.text);
        if (text) lines.push(text);
        return;
      }

      if (comp === 'ChoicePicker') {
        itemNum += 1;
        const label = clean(resolveLabel(node, model, registry, surface.catalogId));
        const multi = isMultiChoicePicker(node);
        const modeHint = !multi
          ? 'choose one'
          : typeof node.maxAllowedSelections === 'number'
            ? `choose up to ${node.maxAllowedSelections}`
            : 'choose any';
        lines.push(`${itemNum}. ${label} (${modeHint})`);
        const hint = read(node.hint);
        if (hint) lines.push(`   ${hint}`);
        const options = /** @type {Array<{ label: unknown, description?: unknown }>} */ (node.options);
        options.forEach((opt, idx) => {
          const description = read(opt.description);
          lines.push(`   ${idx + 1}) ${read(opt.label)}${description && ` — ${description}`}`);
        });
        lines.push('');
        return;
      }

      if (comp === 'CheckBox') {
        itemNum += 1;
        const label = clean(resolveLabel(node, model, registry, surface.catalogId));
        lines.push(`${itemNum}. ${label} [Yes/No]`);
        lines.push('');
        return;
      }

      if (comp === 'TextField') {
        itemNum += 1;
        const label = clean(resolveLabel(node, model, registry, surface.catalogId));
        const hint = read(node.hint);
        lines.push(`${itemNum}. ${label}${hint && ` (${hint})`}`);
        lines.push('');
        return;
      }

      if (comp === 'Slider') {
        itemNum += 1;
        const label = clean(resolveLabel(node, model, registry, surface.catalogId));
        const stepPart = typeof node.step === 'number' ? `, step ${node.step}` : '';
        const unitPart = typeof node.unit === 'string' && node.unit ? ` ${clean(node.unit)}` : '';
        lines.push(`${itemNum}. ${label} (range ${node.min}-${node.max}${unitPart}${stepPart})`);
        lines.push('');
        return;
      }

      if (comp === 'DateTimeInput') {
        itemNum += 1;
        const label = clean(resolveLabel(node, model, registry, surface.catalogId));
        const fmt = node.enableDate && node.enableTime
          ? 'YYYY-MM-DDTHH:MM'
          : node.enableDate
            ? 'YYYY-MM-DD'
            : 'HH:MM';
        const bounds = [];
        if (typeof node.min === 'string') bounds.push(`min ${node.min}`);
        if (typeof node.max === 'string') bounds.push(`max ${node.max}`);
        const boundPart = bounds.length ? `, ${bounds.join(', ')}` : '';
        lines.push(`${itemNum}. ${label} (${fmt}${boundPart})`);
        lines.push('');
        return;
      }

      if (comp === 'Tabs' && Array.isArray(node.tabItems)) {
        for (const tab of node.tabItems) {
          const title = read(tab.title);
          if (title) lines.push(`[${title}]`);
          walk(tab.child);
        }
        return;
      }

      if (comp === 'Card') {
        const title = read(node.title);
        if (title) lines.push(title);
        if (typeof node.child === 'string') walk(node.child);
        return;
      }

      if (comp === 'Modal') {
        if (typeof node.trigger === 'string') walk(node.trigger);
        if (typeof node.content === 'string') walk(node.content);
        return;
      }

      if (comp === 'Divider') {
        if (lines.length && lines[lines.length - 1] !== '') lines.push('');
        return;
      }
    }

    const desc = lookupComponentDescriptor(node, registry, surface.catalogId);
    if (desc && typeof desc.getChildren === 'function') {
      for (const cid of desc.getChildren(/** @type {Record<string, unknown>} */ (node))) {
        if (typeof cid === 'string') walk(cid);
      }
    } else if (Array.isArray(node.children)) {
      for (const cid of node.children) walk(/** @type {string} */ (cid));
    } else if (typeof node.child === 'string') {
      walk(node.child);
    }
  }

  walk(surface.rootId);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
