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
  maxDepth: 8,
  maxListItems: 50,
  maxChecksPerComponent: 8,
  maxRegexPatternLength: 160,
  maxRegexInputLength: 4096,
  maxStringLength: 4096,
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
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: false });
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:/@-]*$/;

const CHOICE_PICKER_VARIANTS = new Set(['radio', 'checkboxes', 'select', 'chips']);
const TEXT_FIELD_VARIANTS = new Set(['shortText', 'longText', 'number', 'email', 'obscured']);
const BUTTON_VARIANTS = new Set(['primary', 'secondary', 'borderless', 'default', 'danger', 'quiet']);
const TEXT_VARIANTS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'caption', 'body']);
const DIVIDER_AXES = new Set(['horizontal', 'vertical']);
const LIST_DIRECTIONS = new Set(['vertical', 'horizontal']);
const ALIGN_VALUES = new Set(['start', 'center', 'end', 'stretch']);

/** @param {string} value */
function utf8Bytes(value) {
  return UTF8_ENCODER.encode(value).length;
}

/** @param {string} value */
function isValidUtf8String(value) {
  return UTF8_DECODER.decode(UTF8_ENCODER.encode(value)) === value;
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
 * Deeply validate and clone a plain data-model JSON value within strict bounds.
 * @param {unknown} value
 * @param {{ depth?: number, state?: { keys: number } }} [ctx]
 * @returns {unknown}
 */
function cloneDataModelValue(value, ctx = {}) {
  const depth = ctx.depth ?? 0;
  const state = ctx.state ?? { keys: 0 };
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
    if (utf8Bytes(value) > A2UI_LIMITS.maxStringLength || CONTROL_CHAR_RE.test(value) || !isValidUtf8String(value)) {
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
    return value.map((item) => cloneDataModelValue(item, { depth: depth + 1, state }));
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
      out[key] = cloneDataModelValue(entry, { depth: depth + 1, state });
    }
  }
  return out;
}

/**
 * Validate and clone a top-level dataModel object.
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
function cloneDataModelObject(value) {
  if (value === undefined) return {};
  if (!isPlainObject(value)) {
    throw new A2uiError('invalid_data_model', 'Data model root must be a plain object.');
  }
  return /** @type {Record<string, unknown>} */ (cloneDataModelValue(value, { depth: 0, state: { keys: 0 } }));
}

/**
 * Validate a bounded string field in component metadata.
 * @param {unknown} value
 * @param {{ allowEmpty?: boolean, maxBytes?: number, code?: A2uiErrorCode }} [opts]
 * @returns {string}
 */
function checkString(value, opts = {}) {
  const code = opts.code ?? 'invalid_component';
  const maxBytes = opts.maxBytes ?? A2UI_LIMITS.maxStringLength;
  if (typeof value !== 'string') {
    throw new A2uiError(code, 'Expected string value.');
  }
  if (!opts.allowEmpty && value.trim().length === 0) {
    throw new A2uiError(code, 'String value must not be empty.');
  }
  if (utf8Bytes(value) > maxBytes || CONTROL_CHAR_RE.test(value) || !isValidUtf8String(value)) {
    throw new A2uiError(code, 'String value exceeds byte limit or contains invalid characters.');
  }
  return value;
}

/**
 * Validate a component, surface, or action identifier.
 * @param {unknown} value
 * @param {A2uiErrorCode} [code]
 * @returns {string}
 */
function checkId(value, code = 'invalid_component') {
  const str = checkString(value, { maxBytes: 160, code });
  assertSafeKey(str);
  if (!ID_RE.test(str)) {
    throw new A2uiError(code, `Invalid identifier "${str}".`);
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
      if (!/^(?:0|[1-9]\d*)$/.test(segment)) return undefined;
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
 * @returns {Record<string, unknown>}
 */
export function setPointer(dataModel, pointer, value) {
  const segments = parsePointer(pointer);
  if (segments.length === 0) {
    return cloneDataModelObject(value);
  }
  const root = cloneDataModelObject(dataModel ?? {});
  const nextVal = value === undefined ? undefined : cloneDataModelValue(value, { depth: segments.length, state: { keys: 0 } });
  /** @type {any} */
  let current = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const seg = segments[i];
    if (Array.isArray(current)) {
      if (!/^(?:0|[1-9]\d*)$/.test(seg)) {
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
    if (!/^(?:0|[1-9]\d*)$/.test(last)) {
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
  return cloneDataModelObject(root);
}

const MAX_REGEX_QUANTIFIER_BOUND = 64;
const MAX_REGEX_NFA_STATES = 512;
const MAX_REGEX_COMPILE_STEPS = MAX_REGEX_NFA_STATES * 4;
const MAX_REGEX_ALTERNATION_PATHS = 64;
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
 * @returns {{ kind: 'repeat' | 'optional', unbounded: boolean, variable: boolean, min: number, max: number, next: number } | 'invalid' | null}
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
    return { kind: 'repeat', unbounded: true, variable: true, min: ch === '+' ? 1 : 0, max: Infinity, next };
  }
  if (ch === '?') {
    let next = index + 1;
    if (pattern[next] === '?') next += 1;
    if (hasStackedQuantifier(next)) return 'invalid';
    return { kind: 'optional', unbounded: false, variable: true, min: 0, max: 1, next };
  }
  if (ch === '{') {
    const m = /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(index));
    if (!m) return null;
    const min = Number(m[1]);
    const hasComma = m[0].includes(',');
    const maxStr = m[2];
    const unbounded = hasComma && maxStr === '';
    const max = hasComma ? (unbounded ? Infinity : Number(maxStr)) : min;
    if (!Number.isSafeInteger(min) || min > maxBound) return 'invalid';
    if (!unbounded && (!Number.isSafeInteger(max) || max > maxBound || max < min)) return 'invalid';
    let next = index + m[0].length;
    if (pattern[next] === '?') next += 1;
    if (hasStackedQuantifier(next)) return 'invalid';
    const variable = unbounded || max > min;
    const kind = unbounded || max > 1 ? 'repeat' : 'optional';
    return { kind, unbounded, variable, min, max, next };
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
 * matcher `(input: string) => boolean`, or `null` if the pattern uses unsupported
 * syntax (lookarounds, backreferences, Unicode properties) or exceeds state,
 * compile-step, or quantifier budgets (`maxStates <= 512`, `maxCompileSteps <= 2048`,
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
  if (typeof pattern !== 'string' || pattern.length > A2UI_LIMITS.maxRegexPatternLength) {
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
 * Static safety checker for user/agent-supplied regular expression patterns.
 * Rejects oversized patterns, backreferences, lookarounds, excessive repetition
 * counts, multiplicative alternation paths, nested quantifiers / catastrophic
 * backtracking shapes such as `(a+)+`, `(.*a){20}`, `([a-z]+)*`, `(a|aa)+`,
 * overlapping separators/groups, and nullable repeat prefixes before admitting
 * a pattern for linear-time Thompson NFA execution.
 * @param {string} pattern
 * @returns {boolean}
 */
export function isSafeRegexPattern(pattern) {
  if (typeof pattern !== 'string' || pattern.length === 0 || pattern.length > A2UI_LIMITS.maxRegexPatternLength) {
    return false;
  }
  if (CONTROL_CHAR_RE.test(pattern) || !isValidUtf8String(pattern)) return false;

  /**
   * @typedef {{ kind: 'literal', code: number }
   *   | { kind: 'dot' }
   *   | { kind: 'shorthand', code: string }
   *   | { kind: 'class', cls: ParsedCharClass }
   *   | { kind: 'group' }} RegexAtom
   */
  /** @typedef {{ atom: RegexAtom } | { branches: RequiredItem[][] }} RequiredItem */
  /** @typedef {{ prefix: RequiredItem[], atom: RegexAtom }} LeadingRepeat */
  /**
   * @typedef {{
   *   hasQuantifier: boolean,
   *   hasOptional: boolean,
   *   hasAlternation: boolean,
   *   lastAtom: RegexAtom | null,
   *   lastAtomQuantified: boolean,
   *   branchHasRequired: boolean,
   *   branchRequired: RequiredItem[],
   *   groupBranches: RequiredItem[][],
   *   leadingRepeats: LeadingRepeat[],
   *   branchPaths: number,
   *   altPaths: number,
   *   nullable: boolean,
   *   startsWithRepeat: boolean,
   *   endsWithRepeat: boolean,
   * }} GroupFrame
   */
  const MAX_VARIABLE_REPEATS = 6;
  const MAX_VARIABLE_OPTIONALS = 8;
  const MAX_LEADING_REPEATS = 64;
  let variableRepeatCount = 0;
  let variableOptionalCount = 0;

  /** @returns {GroupFrame} */
  const createFrame = () => ({
    hasQuantifier: false,
    hasOptional: false,
    hasAlternation: false,
    lastAtom: null,
    lastAtomQuantified: false,
    branchHasRequired: false,
    branchRequired: [],
    groupBranches: [],
    leadingRepeats: [],
    branchPaths: 1,
    altPaths: 0,
    nullable: false,
    startsWithRepeat: false,
    endsWithRepeat: false,
  });

  /** @type {GroupFrame[]} */
  const stack = [createFrame()];

  /**
   * Return `true` when two atoms could match a common character.
   * Proves disjointness for literal-vs-literal, literal-vs-dot, literal-vs-shorthand,
   * and literal-vs-class; conservatively returns `true` for class/shorthand/dot/group pairs.
   * @param {RegexAtom | null} prev
   * @param {RegexAtom} curr
   * @returns {boolean}
   */
  function atomsMayOverlap(prev, curr) {
    if (!prev) return true;
    if (prev.kind === 'literal' && curr.kind === 'literal') {
      return prev.code === curr.code;
    }
    if (prev.kind === 'literal' || curr.kind === 'literal') {
      const litCode = prev.kind === 'literal'
        ? prev.code
        : /** @type {{ kind: 'literal', code: number }} */ (curr).code;
      const other = prev.kind === 'literal' ? curr : prev;
      if (other.kind === 'dot') return !isLineTerminatorCode(litCode);
      if (other.kind === 'shorthand') return matchesShorthandCode(other.code, litCode);
      if (other.kind === 'class') return matchesCharClassCode(other.cls, litCode);
      return true;
    }
    return true;
  }

  /**
   * Return `true` when `item` guarantees matching an atom provably disjoint from `target`.
   * @param {RequiredItem} item
   * @param {RegexAtom | null} target
   * @returns {boolean}
   */
  function isDisjointFromAll(item, target) {
    if ('atom' in item) {
      return !atomsMayOverlap(target, item.atom);
    }
    return item.branches.length > 0
      && item.branches.every((branch) => branch.some((sub) => isDisjointFromAll(sub, target)));
  }

  /**
   * Return `true` if any leading repeat inside a closed group can collide with `target`
   * across an unguarded or overlapping required prefix.
   * @param {LeadingRepeat[]} leadingRepeats
   * @param {RegexAtom | null} target
   * @returns {boolean}
   */
  function hasOverlappingLeadingRepeat(leadingRepeats, target) {
    for (const lr of leadingRepeats) {
      const disjointPrefix = lr.prefix.some((item) => isDisjointFromAll(item, target));
      if (!disjointPrefix && atomsMayOverlap(target, lr.atom)) return true;
    }
    return false;
  }

  /**
   * Propagate child group `leadingRepeats` into `parent` prefixed with `parent.branchRequired`.
   * @param {GroupFrame} parent
   * @param {LeadingRepeat[]} childRepeats
   * @returns {boolean}
   */
  function propagateLeadingRepeats(parent, childRepeats) {
    for (const lr of childRepeats) {
      if (parent.leadingRepeats.length >= MAX_LEADING_REPEATS) return false;
      parent.leadingRepeats.push({
        prefix: parent.branchRequired.length > 0 ? [...parent.branchRequired, ...lr.prefix] : lr.prefix,
        atom: lr.atom,
      });
    }
    return true;
  }

  /**
   * Record one parsed atom and its optional trailing quantifier on `frame`.
   * Returns `-1` if overlapping adjacent repeating quantifiers or excessive
   * variable-length quantifiers are detected.
   * @param {GroupFrame} frame
   * @param {RegexAtom} atom
   * @param {{ kind: 'repeat' | 'optional', unbounded: boolean, variable: boolean, min: number, max: number, next: number } | 'invalid' | null} quant
   * @param {number} fallbackNext
   * @returns {number}
   */
  function applyAtom(frame, atom, quant, fallbackNext) {
    if (quant === 'invalid') return -1;
    if (quant && quant.kind === 'repeat') {
      if (quant.variable) {
        variableRepeatCount += 1;
        if (variableRepeatCount > MAX_VARIABLE_REPEATS) return -1;
      }
      if (frame.lastAtomQuantified && atomsMayOverlap(frame.lastAtom, atom)) {
        return -1;
      }
      const prevQuantified = frame.lastAtomQuantified;
      if (!frame.branchHasRequired) frame.startsWithRepeat = true;
      if (frame.leadingRepeats.length >= MAX_LEADING_REPEATS) return -1;
      frame.leadingRepeats.push({ prefix: frame.branchRequired.slice(), atom });
      if (quant.min > 0) {
        frame.branchHasRequired = true;
        frame.branchRequired.push({ atom });
      }
      frame.hasQuantifier = true;
      // A zero-min repeat (`b*`) after an earlier repeat (`a+`) can match empty, so
      // conservatively widen `lastAtom` so `a+b*a+` is still caught as overlapping.
      frame.lastAtom = prevQuantified && quant.min === 0 ? { kind: 'group' } : atom;
      frame.lastAtomQuantified = true;
      return quant.next;
    }
    if (quant && quant.kind === 'optional') {
      if (quant.variable) {
        variableOptionalCount += 1;
        if (variableOptionalCount > MAX_VARIABLE_OPTIONALS) return -1;
      }
      if (quant.min > 0) {
        frame.branchHasRequired = true;
        frame.branchRequired.push({ atom });
      }
      frame.hasOptional = true;
      // Preserve lastAtomQuantified across nullable optional atoms so `a+b?a+`
      // cannot disguise adjacent overlapping repeats when the optional matches empty.
      if (!frame.lastAtomQuantified) frame.lastAtom = atom;
      return quant.next;
    }
    frame.branchHasRequired = true;
    frame.branchRequired.push({ atom });
    // Preserve lastAtomQuantified and lastAtom across overlapping unquantified
    // separators (`.*b.*`, `a+aa+`, `\w+a\w+`) so they cannot disguise backtracking chains.
    if (!(frame.lastAtomQuantified && atomsMayOverlap(frame.lastAtom, atom))) {
      frame.lastAtom = atom;
      frame.lastAtomQuantified = false;
    }
    return fallbackNext;
  }

  let i = 0;
  while (i < pattern.length) {
    const frame = stack[stack.length - 1];
    const ch = pattern[i];

    if (ch === '\\') {
      const esc = parseRegexEscape(pattern, i, false);
      if (!esc) return false;
      if (esc.kind === 'anchor') {
        if (readRegexQuantifier(pattern, esc.next, MAX_REGEX_QUANTIFIER_BOUND) !== null) return false;
        i = esc.next;
        continue;
      }
      /** @type {RegexAtom} */
      const atom = esc.kind === 'char'
        ? { kind: 'literal', code: esc.code }
        : { kind: 'shorthand', code: esc.code };
      const advance = applyAtom(frame, atom, readRegexQuantifier(pattern, esc.next, MAX_REGEX_QUANTIFIER_BOUND), esc.next);
      if (advance < 0) return false;
      i = advance;
      continue;
    }

    if (ch === '[') {
      const parsed = parseCharClass(pattern, i);
      if (!parsed) return false;
      const advance = applyAtom(
        frame,
        { kind: 'class', cls: parsed.cls },
        readRegexQuantifier(pattern, parsed.next, MAX_REGEX_QUANTIFIER_BOUND),
        parsed.next,
      );
      if (advance < 0) return false;
      i = advance;
      continue;
    }

    if (ch === '(') {
      if (stack.length > MAX_REGEX_GROUP_DEPTH) return false;
      let next = i + 1;
      if (pattern[next] === '?') {
        const after = pattern.slice(next + 1);
        // Reject all lookarounds (`(?=`, `(?!`, `(?<=`, `(?<!`).
        if (after.startsWith('=') || after.startsWith('!')
          || after.startsWith('<=') || after.startsWith('<!')) {
          return false;
        }
        if (after.startsWith(':')) {
          next += 2;
        } else if (after.startsWith('<')) {
          const endName = pattern.indexOf('>', next + 2);
          if (endName === -1) return false;
          const groupName = pattern.slice(next + 2, endName);
          if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(groupName)) return false;
          next = endName + 1;
        } else {
          return false;
        }
      }
      stack.push(createFrame());
      i = next;
      continue;
    }

    if (ch === ')') {
      if (stack.length <= 1) return false;
      const closed = /** @type {GroupFrame} */ (stack.pop());
      closed.endsWithRepeat = closed.endsWithRepeat || closed.lastAtomQuantified;
      if (!closed.branchHasRequired) closed.nullable = true;
      closed.groupBranches.push(closed.branchRequired);
      closed.altPaths += closed.branchPaths;
      if (closed.altPaths > MAX_REGEX_ALTERNATION_PATHS) return false;

      const parent = stack[stack.length - 1];
      const quant = readRegexQuantifier(pattern, i + 1, MAX_REGEX_QUANTIFIER_BOUND);
      if (quant === 'invalid') return false;
      const groupPaths = closed.altPaths + (quant && quant.kind === 'optional' ? 1 : 0);
      parent.branchPaths *= groupPaths;
      if (parent.branchPaths > MAX_REGEX_ALTERNATION_PATHS) return false;

      const groupAtom = /** @type {RegexAtom} */ ({ kind: 'group' });
      if (quant && quant.kind === 'repeat') {
        if (closed.hasQuantifier || closed.hasOptional || closed.hasAlternation || closed.nullable) {
          return false;
        }
        const advance = applyAtom(parent, groupAtom, quant, quant.next);
        if (advance < 0) return false;
        i = advance;
      } else if (quant && quant.kind === 'optional') {
        if (parent.lastAtomQuantified && closed.startsWithRepeat) return false;
        if (parent.lastAtomQuantified && hasOverlappingLeadingRepeat(closed.leadingRepeats, parent.lastAtom)) {
          return false;
        }
        if (closed.hasQuantifier) parent.hasQuantifier = true;
        if (closed.hasAlternation) parent.hasAlternation = true;
        if (!parent.branchHasRequired && closed.startsWithRepeat) parent.startsWithRepeat = true;
        if (!propagateLeadingRepeats(parent, closed.leadingRepeats)) return false;
        const effectiveQuant = closed.nullable ? { ...quant, min: 0 } : quant;
        const advance = applyAtom(parent, groupAtom, effectiveQuant, quant.next);
        if (advance < 0) return false;
        if (closed.endsWithRepeat) {
          parent.lastAtom = groupAtom;
          parent.lastAtomQuantified = true;
        }
        i = advance;
      } else {
        if (parent.lastAtomQuantified && closed.startsWithRepeat) return false;
        if (parent.lastAtomQuantified && hasOverlappingLeadingRepeat(closed.leadingRepeats, parent.lastAtom)) {
          return false;
        }
        if (closed.hasQuantifier) parent.hasQuantifier = true;
        if (closed.hasOptional) parent.hasOptional = true;
        if (closed.hasAlternation) parent.hasAlternation = true;
        if (!parent.branchHasRequired && closed.startsWithRepeat) parent.startsWithRepeat = true;
        if (!propagateLeadingRepeats(parent, closed.leadingRepeats)) return false;
        if (closed.nullable) {
          // Nullable unquantified groups (`(?:)`, `(?:b*)`) cannot break adjacency.
          if (closed.endsWithRepeat) {
            parent.lastAtom = groupAtom;
            parent.lastAtomQuantified = true;
          }
        } else {
          const groupReq = /** @type {RequiredItem} */ ({ branches: closed.groupBranches });
          const disjointFromParent = parent.lastAtomQuantified
            && isDisjointFromAll(groupReq, parent.lastAtom);
          parent.branchHasRequired = true;
          parent.branchRequired.push(groupReq);
          if (closed.endsWithRepeat) {
            parent.lastAtom = !closed.hasAlternation && closed.lastAtom ? closed.lastAtom : groupAtom;
            parent.lastAtomQuantified = true;
          } else if (!parent.lastAtomQuantified || disjointFromParent) {
            parent.lastAtom = groupAtom;
            parent.lastAtomQuantified = false;
          }
        }
        i += 1;
      }
      continue;
    }

    if (ch === '|') {
      frame.endsWithRepeat = frame.endsWithRepeat || frame.lastAtomQuantified;
      if (!frame.branchHasRequired) frame.nullable = true;
      frame.groupBranches.push(frame.branchRequired);
      frame.altPaths += frame.branchPaths;
      if (frame.altPaths > MAX_REGEX_ALTERNATION_PATHS) return false;
      frame.branchPaths = 1;
      frame.hasAlternation = true;
      frame.lastAtom = null;
      frame.lastAtomQuantified = false;
      frame.branchHasRequired = false;
      frame.branchRequired = [];
      i += 1;
      continue;
    }
    if (ch === '^' || ch === '$') {
      if (readRegexQuantifier(pattern, i + 1, MAX_REGEX_QUANTIFIER_BOUND) !== null) return false;
      frame.lastAtom = null;
      frame.lastAtomQuantified = false;
      i += 1;
      continue;
    }
    if (ch === '*' || ch === '+' || ch === '?') return false;
    if (ch === '{' && readRegexQuantifier(pattern, i, MAX_REGEX_QUANTIFIER_BOUND) !== null) return false;

    /** @type {RegexAtom} */
    const atom = ch === '.' ? { kind: 'dot' } : { kind: 'literal', code: ch.charCodeAt(0) };
    const advance = applyAtom(frame, atom, readRegexQuantifier(pattern, i + 1, MAX_REGEX_QUANTIFIER_BOUND), i + 1);
    if (advance < 0) return false;
    i = advance;
  }

  if (stack.length !== 1) return false;
  const root = stack[0];
  root.altPaths += root.branchPaths;
  if (root.altPaths > MAX_REGEX_ALTERNATION_PATHS) return false;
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
 * Parse a strict ISO datetime `YYYY-MM-DDTHH:MM(:SS)?(Z|[+-]HH:MM)?` into UTC ms or `null`.
 * @param {string} str
 * @returns {number | null}
 */
function parseIsoDateTime(str) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2})?)(Z|[+-]\d{2}:\d{2})?$/.exec(str);
  if (!m) return null;
  const dateMs = parseIsoDate(m[1]);
  const timeSec = parseIsoTime(m[2]);
  if (dateMs === null || timeSec === null) return null;
  let offsetMin = 0;
  if (m[3] && m[3] !== 'Z') {
    const sign = m[3][0] === '+' ? 1 : -1;
    const oh = Number(m[3].slice(1, 3));
    const om = Number(m[3].slice(4, 6));
    if (oh > 23 || om > 59) return null;
    offsetMin = sign * (oh * 60 + om);
  }
  return dateMs + timeSec * 1000 - offsetMin * 60 * 1000;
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
    const value = args?.value;
    const pattern = args?.pattern;
    if (typeof value !== 'string' || value.length > A2UI_LIMITS.maxRegexInputLength) return false;
    if (typeof pattern !== 'string' || !isSafeRegexPattern(pattern)) return false;
    const matcher = compileLinearRegex(pattern);
    return matcher !== null ? matcher(value) : false;
  },
  length(args) {
    const value = args?.value;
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
    const value = args?.value;
    if (value === undefined || value === null || typeof value === 'boolean') return false;
    if (typeof value === 'string' && value.trim() === '') return false;
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return false;
    if (typeof args?.min === 'number' && Number.isFinite(args.min) && n < args.min) return false;
    if (typeof args?.max === 'number' && Number.isFinite(args.max) && n > args.max) return false;
    return true;
  },
  email(args) {
    return isValidEmail(/** @type {string} */ (args?.value));
  },

  // Formatting (5)
  formatString(args, ctx) {
    const raw = typeof args?.value === 'string'
      ? args.value
      : typeof args?.template === 'string'
        ? args.template
        : '';
    const values = args?.values && isPlainObject(args.values) ? args.values : null;
    const dm = ctx?.dataModel ?? null;
    if (!values && !dm) return raw;
    // Single-pass expansion prevents `{key}` values from being re-interpolated as
    // `${/ptr}` pointers and prevents `${/ptr}` values from re-expanding `{key}`.
    return raw.replace(/\$\{(\/[^}]*)\}|\{([A-Za-z0-9_.-]+)\}/g, (match, ptr, key) => {
      if (ptr !== undefined) {
        if (!dm) return match;
        try {
          const resolved = getPointer(dm, ptr.trim());
          return resolved == null ? '' : String(resolved);
        } catch {
          return '';
        }
      }
      if (key !== undefined) {
        if (!values) return match;
        return Object.hasOwn(values, key) && values[key] != null ? String(values[key]) : '';
      }
      return match;
    });
  },
  formatNumber(args) {
    const raw = args?.value;
    if (raw === undefined || raw === null || typeof raw === 'boolean' || raw === '') return '';
    const n = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(n)) return '';
    const locale = typeof args?.locale === 'string' && args.locale.trim() ? args.locale.trim() : 'en-US';
    /** @type {Intl.NumberFormatOptions} */
    const opts = { useGrouping: args?.grouping !== false };
    if (typeof args?.decimals === 'number' && Number.isInteger(args.decimals) && args.decimals >= 0 && args.decimals <= 20) {
      opts.minimumFractionDigits = args.decimals;
      opts.maximumFractionDigits = args.decimals;
    }
    try {
      return new Intl.NumberFormat(locale, opts).format(n);
    } catch {
      return new Intl.NumberFormat('en-US', opts).format(n);
    }
  },
  formatCurrency(args) {
    const raw = args?.value;
    if (raw === undefined || raw === null || typeof raw === 'boolean' || raw === '') return '';
    const n = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(n)) return '';
    const currency = typeof args?.currency === 'string' && /^[A-Z]{3}$/.test(args.currency)
      ? args.currency
      : 'USD';
    const locale = typeof args?.locale === 'string' && args.locale.trim() ? args.locale.trim() : 'en-US';
    /** @type {Intl.NumberFormatOptions} */
    const opts = { style: 'currency', currency, useGrouping: args?.grouping !== false };
    if (typeof args?.decimals === 'number' && Number.isInteger(args.decimals) && args.decimals >= 0 && args.decimals <= 20) {
      opts.minimumFractionDigits = args.decimals;
      opts.maximumFractionDigits = args.decimals;
    }
    try {
      return new Intl.NumberFormat(locale, opts).format(n);
    } catch {
      return new Intl.NumberFormat('en-US', opts).format(n);
    }
  },
  formatDate(args) {
    const raw = args?.value;
    if (raw === undefined || raw === null || raw === '') return '';
    /** @type {Date | null} */
    let date = null;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      date = new Date(raw);
    } else if (typeof raw === 'string') {
      const trimmed = raw.trim();
      const dateMs = parseIsoDate(trimmed);
      if (dateMs !== null) {
        date = new Date(dateMs);
      } else {
        const dtMs = parseIsoDateTime(trimmed);
        if (dtMs !== null) date = new Date(dtMs);
      }
    }
    if (!date || Number.isNaN(date.getTime())) return '';
    const format = typeof args?.format === 'string' ? args.format : 'medium';
    if (format === 'iso') return date.toISOString().slice(0, 10);
    const locale = typeof args?.locale === 'string' && args.locale.trim() ? args.locale.trim() : 'en-US';
    /** @type {Record<string, Intl.DateTimeFormatOptions>} */
    const presets = {
      short: { timeZone: 'UTC', month: 'numeric', day: 'numeric', year: '2-digit' },
      medium: { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' },
      long: { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' },
      full: { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' },
    };
    const options = Object.hasOwn(presets, format) ? presets[format] : presets.medium;
    try {
      return new Intl.DateTimeFormat(locale, options).format(date);
    } catch {
      return new Intl.DateTimeFormat('en-US', options).format(date);
    }
  },
  pluralize(args) {
    const raw = args?.value !== undefined ? args.value : args?.count;
    const n = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(n)) return String(args?.other ?? '');
    if (n === 0 && typeof args?.zero === 'string') return args.zero;
    const locale = typeof args?.locale === 'string' && args.locale.trim() ? args.locale.trim() : 'en-US';
    let category = 'other';
    try {
      category = new Intl.PluralRules(locale).select(n);
    } catch {
      category = new Intl.PluralRules('en-US').select(n);
    }
    const chosen = args && Object.hasOwn(args, category) ? args[category] : undefined;
    if (typeof chosen === 'string') return chosen;
    return typeof args?.other === 'string' ? args.other : '';
  },

  // Boolean logic (3)
  and(args) {
    const values = args?.values;
    if (!Array.isArray(values)) return false;
    return values.every(Boolean);
  },
  or(args) {
    const values = args?.values;
    if (!Array.isArray(values)) return false;
    return values.some(Boolean);
  },
  not(args) {
    return !Boolean(args?.value);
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
 * @typedef {object} A2uiRegistry
 * @property {string} catalogId
 * @property {Readonly<Record<string, Readonly<A2uiComponentDescriptor>>>} components
 * @property {Readonly<Record<string, (args: Record<string, unknown>, ctx?: { dataModel?: Record<string, unknown> }) => unknown>>} functions
 * @property {typeof A2UI_EXCLUDED_COMPONENTS} excludedComponents
 * @property {typeof A2UI_EXCLUDED_FUNCTIONS} excludedFunctions
 */

/**
 * Create a surface-agnostic internal A2UI v1.0 component & function registry.
 * Accepts optional internal overrides/extensions on top of the frozen Basic Catalog defaults.
 * Excluded offline-policy capabilities (`Image`, `Video`, `AudioPlayer`, `openUrl`) cannot be re-enabled.
 * @param {{
 *   catalogId?: string,
 *   components?: Record<string, A2uiComponentDescriptor>,
 *   functions?: Record<string, (args: Record<string, unknown>, ctx?: { dataModel?: Record<string, unknown> }) => unknown>,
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
    if (!isPlainObject(extensions.components)) {
      throw new A2uiError('invalid_envelope', 'Registry component extensions must be a plain object.');
    }
    for (const key of Object.getOwnPropertyNames(extensions.components)) {
      assertSafeKey(key);
      if (Object.hasOwn(A2UI_EXCLUDED_COMPONENTS, key)) {
        throw new A2uiError('excluded_component', `Component "${key}" is excluded under Canvas offline policy.`);
      }
      const desc = extensions.components[key];
      if (!isPlainObject(desc)) {
        throw new A2uiError('invalid_component', `Component descriptor for "${key}" must be an object.`);
      }
      components[key] = Object.freeze({ kind: 'interactive', ...desc });
    }
  }

  /** @type {Record<string, (args: Record<string, unknown>, ctx?: { dataModel?: Record<string, unknown> }) => unknown>} */
  const functions = { ...DEFAULT_FUNCTIONS };
  if (extensions.functions !== undefined) {
    if (!isPlainObject(extensions.functions)) {
      throw new A2uiError('invalid_envelope', 'Registry function extensions must be a plain object.');
    }
    for (const key of Object.getOwnPropertyNames(extensions.functions)) {
      assertSafeKey(key);
      if (Object.hasOwn(A2UI_EXCLUDED_FUNCTIONS, key)) {
        throw new A2uiError('excluded_action', `Function "${key}" is excluded under Canvas offline policy.`);
      }
      const fn = extensions.functions[key];
      if (typeof fn !== 'function') {
        throw new A2uiError('invalid_envelope', `Registry function "${key}" must be callable.`);
      }
      functions[key] = fn;
    }
  }

  return Object.freeze({
    catalogId,
    components: Object.freeze(components),
    functions: Object.freeze(functions),
    excludedComponents: A2UI_EXCLUDED_COMPONENTS,
    excludedFunctions: A2UI_EXCLUDED_FUNCTIONS,
  });
}

const DEFAULT_REGISTRY = createA2uiRegistry();

/** @param {unknown} value @returns {value is { path: string }} */
function isPathBinding(value) {
  return isPlainObject(value) && typeof value.path === 'string' && Object.keys(value).length === 1;
}

/** @param {unknown} value @returns {value is { call: string, args?: Record<string, unknown>, returnType?: string }} */
function isFunctionCallExpr(value) {
  if (!isPlainObject(value) || typeof value.call !== 'string') return false;
  return Object.keys(value).every((k) => k === 'call' || k === 'args' || k === 'returnType');
}

/**
 * Resolve a dynamic A2UI v1.0 value: literal, `{ path }` pointer, or `{ call, args }` expression.
 * @param {unknown} expr
 * @param {Record<string, unknown>} dataModel
 * @param {Readonly<A2uiRegistry>} [registry]
 * @param {number} [depth]
 * @returns {unknown}
 */
export function resolveDynamic(expr, dataModel, registry = DEFAULT_REGISTRY, depth = 0) {
  if (depth > A2UI_LIMITS.maxDepth * 2) {
    throw new A2uiError('max_depth_exceeded', 'Dynamic expression nesting exceeded safe bound.');
  }
  if (expr === null || expr === undefined || typeof expr !== 'object') return expr;
  if (Array.isArray(expr)) {
    return expr.map((item) => resolveDynamic(item, dataModel, registry, depth + 1));
  }
  if (isPathBinding(expr)) {
    return getPointer(dataModel, expr.path);
  }
  if (isFunctionCallExpr(expr)) {
    const callName = expr.call;
    assertSafeKey(callName);
    if (Object.hasOwn(registry.excludedFunctions, callName)) {
      throw new A2uiError('excluded_action', registry.excludedFunctions[/** @type {'openUrl'} */ (callName)].reason);
    }
    if (!Object.hasOwn(registry.functions, callName)) return undefined;
    const rawArgs = expr.args ?? {};
    if (!isPlainObject(rawArgs)) {
      throw new A2uiError('invalid_component', `Arguments for function "${callName}" must be a plain object.`);
    }
    /** @type {Record<string, unknown>} */
    const resolvedArgs = {};
    for (const key of Object.getOwnPropertyNames(rawArgs)) {
      assertSafeKey(key);
      resolvedArgs[key] = resolveDynamic(rawArgs[key], dataModel, registry, depth + 1);
    }
    return registry.functions[callName](resolvedArgs, { dataModel });
  }
  if (isPlainObject(expr)) {
    /** @type {Record<string, unknown>} */
    const resolvedObj = {};
    for (const key of Object.getOwnPropertyNames(expr)) {
      assertSafeKey(key);
      resolvedObj[key] = resolveDynamic(expr[key], dataModel, registry, depth + 1);
    }
    return resolvedObj;
  }
  return expr;
}

/**
 * Validate a dynamic expression statically during surface parsing (pointers, safe regexes, no `openUrl`).
 * @param {unknown} expr
 * @param {Readonly<A2uiRegistry>} registry
 * @param {number} [depth]
 */
function validateDynamicExpr(expr, registry, depth = 0) {
  if (depth > A2UI_LIMITS.maxDepth * 2) {
    throw new A2uiError('max_depth_exceeded', 'Dynamic expression exceeds maximum nesting depth.');
  }
  if (expr === null || expr === undefined) return;
  if (typeof expr === 'string') {
    checkString(expr, { allowEmpty: true });
    return;
  }
  if (typeof expr === 'boolean') return;
  if (typeof expr === 'number') {
    if (!Number.isFinite(expr)) throw new A2uiError('invalid_component', 'Non-finite literal in expression.');
    return;
  }
  if (Array.isArray(expr)) {
    if (expr.length > A2UI_LIMITS.maxListItems) {
      throw new A2uiError('max_list_items_exceeded', 'Expression array exceeds maxListItems.');
    }
    for (const item of expr) validateDynamicExpr(item, registry, depth + 1);
    return;
  }
  if (isPathBinding(expr)) {
    parsePointer(expr.path);
    return;
  }
  if (isFunctionCallExpr(expr)) {
    assertSafeKey(expr.call);
    if (Object.hasOwn(registry.excludedFunctions, expr.call)) {
      throw new A2uiError('excluded_action', registry.excludedFunctions[/** @type {'openUrl'} */ (expr.call)].reason);
    }
    if (expr.args !== undefined && !isPlainObject(expr.args)) {
      throw new A2uiError('invalid_component', `Function "${expr.call}" args must be an object.`);
    }
    const args = expr.args ?? {};
    if (expr.call === 'regex' && typeof args.pattern === 'string') {
      if (!isSafeRegexPattern(args.pattern)) {
        throw new A2uiError('unsafe_regex', 'Unsafe or oversized regular expression rejected.');
      }
    }
    for (const key of Object.getOwnPropertyNames(args)) {
      assertSafeKey(key);
      validateDynamicExpr(args[key], registry, depth + 1);
    }
    return;
  }
  if (isPlainObject(expr)) {
    const keys = Object.getOwnPropertyNames(expr);
    if (keys.length > A2UI_LIMITS.maxDataModelKeys) {
      throw new A2uiError('invalid_component', 'Expression object exceeds maxDataModelKeys.');
    }
    for (const key of keys) {
      assertSafeKey(key);
      validateDynamicExpr(expr[key], registry, depth + 1);
    }
    return;
  }
  throw new A2uiError('invalid_component', 'Invalid dynamic expression object.');
}

/**
 * Validate optional dynamic string (literal string, `{ path }`, or `{ call, args }`).
 * @param {unknown} value
 * @param {Readonly<A2uiRegistry>} registry
 * @param {{ required?: boolean, allowEmpty?: boolean }} [opts]
 */
function normalizeDynamicString(value, registry, opts = {}) {
  if (value === undefined) {
    if (opts.required) throw new A2uiError('invalid_component', 'Missing required text/label field.');
    return undefined;
  }
  if (typeof value === 'string') {
    return checkString(value, { allowEmpty: opts.allowEmpty === true });
  }
  if (isPathBinding(value) || isFunctionCallExpr(value)) {
    validateDynamicExpr(value, registry);
    return cloneExpr(value);
  }
  throw new A2uiError('invalid_component', 'Expected string or dynamic expression.');
}

/**
 * Safely clone a validated dynamic expression or literal.
 * @param {unknown} value
 * @returns {unknown}
 */
function cloneExpr(value) {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cloneExpr);
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    assertSafeKey(key);
    out[key] = cloneExpr(/** @type {Record<string, unknown>} */ (value)[key]);
  }
  return out;
}

/**
 * Normalize a component's `checks` array. Supports both canonical A2UI v1.0
 * `{ condition, message }` and shorthand `{ call, args?, message }`.
 * @param {unknown} rawChecks
 * @param {string | null} boundPath
 * @param {Readonly<A2uiRegistry>} registry
 */
function normalizeChecks(rawChecks, boundPath, registry) {
  if (rawChecks === undefined) return [];
  if (!Array.isArray(rawChecks)) {
    throw new A2uiError('invalid_component', 'Component checks must be an array.');
  }
  if (rawChecks.length > A2UI_LIMITS.maxChecksPerComponent) {
    throw new A2uiError('max_checks_exceeded', `Component exceeds maxChecksPerComponent (${A2UI_LIMITS.maxChecksPerComponent}).`);
  }
  return rawChecks.map((entry) => {
    if (!isPlainObject(entry)) {
      throw new A2uiError('invalid_component', 'Check entry must be a plain object.');
    }
    const message = checkString(entry.message, { maxBytes: 512 });
    /** @type {unknown} */
    let condition;
    if (Object.hasOwn(entry, 'condition')) {
      condition = cloneExpr(entry.condition);
    } else if (typeof entry.call === 'string') {
      const rawArgs = entry.args === undefined ? {} : entry.args;
      if (!isPlainObject(rawArgs)) {
        throw new A2uiError('invalid_component', 'Check args must be a plain object.');
      }
      const clonedArgs = /** @type {Record<string, unknown>} */ (cloneExpr(rawArgs));
      if (!Object.hasOwn(clonedArgs, 'value') && boundPath !== null) {
        clonedArgs.value = { path: boundPath };
      }
      condition = { call: entry.call, args: clonedArgs };
    } else {
      throw new A2uiError('invalid_component', 'Check must specify a condition or call.');
    }
    validateDynamicExpr(condition, registry);
    return { condition, message };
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
    throw new A2uiError('invalid_component', 'Container children must be a non-empty array of component IDs.');
  }
  if (arr.length > A2UI_LIMITS.maxListItems) {
    throw new A2uiError('max_list_items_exceeded', `Children list exceeds maxListItems (${A2UI_LIMITS.maxListItems}).`);
  }
  return arr.map((id) => checkId(id));
}

/**
 * Extract the bound RFC 6901 pointer from a component's `value` (or `bind` alias).
 * @param {Record<string, unknown>} raw
 * @returns {{ value: unknown, boundPath: string | null }}
 */
function extractValueBinding(raw) {
  if (Object.hasOwn(raw, 'value') && raw.value !== undefined) {
    if (isPathBinding(raw.value)) {
      parsePointer(raw.value.path);
      return { value: { path: raw.value.path }, boundPath: raw.value.path };
    }
    return { value: cloneExpr(raw.value), boundPath: null };
  }
  if (typeof raw.bind === 'string') {
    parsePointer(raw.bind);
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
 * Validate an optional enum property against `allowed`.
 * @param {unknown} raw
 * @param {Set<string>} allowed
 * @param {string | undefined} fallback
 * @returns {string | undefined}
 */
function checkEnum(raw, allowed, fallback) {
  const val = raw === undefined ? fallback : checkString(raw, { maxBytes: 32 });
  if (val !== undefined && !allowed.has(val)) {
    throw new A2uiError('invalid_component', `Invalid option "${val}".`);
  }
  return val;
}

/**
 * Extract common interactive fields (`label`, `hint`, `placeholder`, `value`, `checks`).
 * @param {Record<string, unknown>} raw
 * @param {Readonly<A2uiRegistry>} registry
 * @param {{ requireLabel?: boolean, withPlaceholder?: boolean }} [opts]
 */
function normalizeInteractive(raw, registry, opts = {}) {
  const label = normalizeDynamicString(raw.label, registry, { required: opts.requireLabel });
  const hint = normalizeDynamicString(raw.hint, registry);
  const placeholder = opts.withPlaceholder ? normalizeDynamicString(raw.placeholder, registry) : undefined;
  const { value, boundPath } = extractValueBinding(raw);
  if (value !== undefined && boundPath === null) validateDynamicExpr(value, registry);
  const checks = normalizeChecks(raw.checks, boundPath, registry);
  return { label, hint, placeholder, value, checks: checks.length ? checks : undefined };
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

/**
 * Validate and normalize one component definition against the active registry.
 * @param {Record<string, unknown>} raw
 * @param {Readonly<A2uiRegistry>} registry
 * @param {boolean} allowPartialDegradation
 * @param {boolean} isRoot
 */
function normalizeComponent(raw, registry, allowPartialDegradation, isRoot) {
  const id = checkId(raw.id);
  const component = checkString(raw.component, { maxBytes: 120 });
  assertSafeKey(component);

  // Explicit offline-policy excluded component (`Image`, `Video`, `AudioPlayer`).
  if (Object.hasOwn(registry.excludedComponents, component)) {
    const info = registry.excludedComponents[/** @type {keyof typeof A2UI_EXCLUDED_COMPONENTS} */ (component)];
    if (!allowPartialDegradation || isRoot) throw new A2uiError('excluded_component', info.reason);
    const detail = typeof raw.alt === 'string' && raw.alt.trim()
      ? checkString(raw.alt, { maxBytes: 512 })
      : typeof raw.title === 'string' && raw.title.trim()
        ? checkString(raw.title, { maxBytes: 512 })
        : typeof raw.detail === 'string' && raw.detail.trim()
          ? checkString(raw.detail, { maxBytes: 512 })
          : undefined;
    return componentOutcome(
      compact({ id, component, degraded: true, excluded: true, reason: info.reason, detail }),
      [],
      { id, component, excluded: true, reason: info.reason },
    );
  }

  // Unknown component type not present in the active registry.
  if (!Object.hasOwn(registry.components, component)) {
    const reason = `Unsupported component "${component}" omitted.`;
    if (!allowPartialDegradation || isRoot) throw new A2uiError('invalid_component', reason);
    return componentOutcome(
      { id, component, degraded: true, excluded: false, reason },
      [],
      { id, component, excluded: false, reason },
    );
  }

  switch (component) {
    case 'Column': {
      const children = normalizeChildIds(raw.children, true);
      return componentOutcome({ id, component, children }, children);
    }
    case 'Row': {
      const children = normalizeChildIds(raw.children, true);
      const align = checkEnum(raw.align, ALIGN_VALUES, undefined);
      return componentOutcome(compact({ id, component, children, align }), children);
    }
    case 'List': {
      const children = normalizeChildIds(raw.children, true);
      const direction = checkEnum(raw.direction, LIST_DIRECTIONS, 'vertical');
      const align = checkEnum(raw.align, ALIGN_VALUES, undefined);
      return componentOutcome(compact({ id, component, children, direction, align }), children);
    }
    case 'Card': {
      const child = checkId(raw.child);
      const title = normalizeDynamicString(raw.title, registry);
      return componentOutcome(compact({ id, component, child, title }), [child]);
    }
    case 'Divider': {
      const axis = checkEnum(raw.axis, DIVIDER_AXES, 'horizontal');
      return componentOutcome({ id, component, axis });
    }
    case 'Text': {
      const text = normalizeDynamicString(raw.text, registry, { required: true, allowEmpty: true });
      const variant = checkEnum(raw.variant, TEXT_VARIANTS, 'body');
      return componentOutcome({ id, component, text, variant });
    }
    case 'Icon': {
      const name = normalizeDynamicString(raw.name, registry, { required: true });
      return componentOutcome({ id, component, name });
    }
    case 'Modal': {
      const trigger = checkId(raw.trigger !== undefined ? raw.trigger : raw.entryPointChild);
      const content = checkId(raw.content !== undefined ? raw.content : raw.contentChild);
      const title = normalizeDynamicString(raw.title, registry);
      return componentOutcome(compact({ id, component, trigger, content, title }), [trigger, content]);
    }
    case 'Tabs': {
      if (!Array.isArray(raw.tabItems) || raw.tabItems.length === 0) {
        throw new A2uiError('invalid_component', 'Tabs requires non-empty tabItems.');
      }
      if (raw.tabItems.length > A2UI_LIMITS.maxListItems) {
        throw new A2uiError('max_list_items_exceeded', 'Tabs exceeds maxListItems.');
      }
      const tabItems = raw.tabItems.map((item) => {
        if (!isPlainObject(item)) throw new A2uiError('invalid_component', 'Invalid tabItem.');
        return {
          title: normalizeDynamicString(item.title, registry, { required: true }),
          child: checkId(item.child),
        };
      });
      return componentOutcome({ id, component, tabItems }, tabItems.map((t) => t.child));
    }
    case 'Button': {
      const label = normalizeDynamicString(raw.label, registry);
      // Idempotent re-parse of a previously degraded openUrl button.
      if (raw.degraded === true && raw.excluded === true && raw.action === undefined) {
        const info = registry.excludedFunctions.openUrl;
        if (!allowPartialDegradation || isRoot) throw new A2uiError('excluded_action', info.reason);
        return componentOutcome(
          compact({ id, component, degraded: true, excluded: true, reason: info.reason, label }),
          [],
          { id, component: 'Button:openUrl', excluded: true, reason: info.reason },
        );
      }
      const child = raw.child === undefined ? undefined : checkId(raw.child);
      if (child === undefined && label === undefined) {
        throw new A2uiError('invalid_component', 'Button requires child or label.');
      }
      const variant = checkEnum(raw.variant, BUTTON_VARIANTS, 'default');
      if (!isPlainObject(raw.action)) {
        throw new A2uiError('invalid_component', 'Button requires action.');
      }
      if (isPlainObject(raw.action.functionCall)) {
        const call = checkString(raw.action.functionCall.call, { maxBytes: 120 });
        assertSafeKey(call);
        if (Object.hasOwn(registry.excludedFunctions, call)) {
          const info = registry.excludedFunctions[/** @type {'openUrl'} */ (call)];
          if (!allowPartialDegradation || isRoot) throw new A2uiError('excluded_action', info.reason);
          return componentOutcome(
            compact({ id, component, degraded: true, excluded: true, reason: info.reason, label }),
            [],
            { id, component: 'Button:openUrl', excluded: true, reason: info.reason },
          );
        }
        validateDynamicExpr(raw.action.functionCall, registry);
        return componentOutcome(
          compact({ id, component, variant, child, label, action: { functionCall: cloneExpr(raw.action.functionCall) } }),
          child !== undefined ? [child] : [],
        );
      }
      if (!isPlainObject(raw.action.event)) {
        throw new A2uiError('invalid_component', 'Button action requires event or functionCall.');
      }
      const name = checkId(raw.action.event.name);
      if (Object.hasOwn(registry.excludedFunctions, name)) {
        const info = registry.excludedFunctions[/** @type {'openUrl'} */ (name)];
        if (!allowPartialDegradation || isRoot) throw new A2uiError('excluded_action', info.reason);
        return componentOutcome(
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
        for (const k of Object.getOwnPropertyNames(raw.action.event.context)) {
          assertSafeKey(k);
          validateDynamicExpr(raw.action.event.context[k], registry);
        }
        context = /** @type {Record<string, unknown>} */ (cloneExpr(raw.action.event.context));
      }
      return componentOutcome(
        compact({ id, component, variant, child, label, action: { event: compact({ name, context }) } }),
        child !== undefined ? [child] : [],
        null,
        name,
      );
    }
    case 'ChoicePicker': {
      let variantRaw = raw.variant === undefined ? 'radio' : checkString(raw.variant, { maxBytes: 32 });
      if (variantRaw === 'mutuallyExclusive') variantRaw = 'radio';
      else if (variantRaw === 'multipleSelection') variantRaw = 'checkboxes';
      const variant = checkEnum(variantRaw, CHOICE_PICKER_VARIANTS, 'radio');
      if (!Array.isArray(raw.options) || raw.options.length === 0) {
        throw new A2uiError('invalid_component', 'ChoicePicker requires non-empty options.');
      }
      if (raw.options.length > A2UI_LIMITS.maxListItems) {
        throw new A2uiError('max_list_items_exceeded', 'ChoicePicker options exceed maxListItems.');
      }
      const seenValues = new Set();
      const options = raw.options.map((entry) => {
        if (!isPlainObject(entry)) throw new A2uiError('invalid_component', 'Invalid ChoicePicker option.');
        const optValue = checkString(entry.value, { maxBytes: 256 });
        if (seenValues.has(optValue)) throw new A2uiError('invalid_component', `Duplicate option "${optValue}".`);
        seenValues.add(optValue);
        return compact({
          value: optValue,
          label: normalizeDynamicString(entry.label, registry, { required: true }),
          description: normalizeDynamicString(entry.description, registry),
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
      const base = normalizeInteractive(raw, registry, { withPlaceholder: true });
      return componentOutcome(compact({
        id, component, variant, options, filterable: raw.filterable, maxAllowedSelections, ...base,
      }));
    }
    case 'CheckBox': {
      const base = normalizeInteractive(raw, registry, { requireLabel: true });
      return componentOutcome(compact({ id, component, ...base }));
    }
    case 'TextField': {
      const variant = checkEnum(raw.variant, TEXT_FIELD_VARIANTS, 'shortText');
      const base = normalizeInteractive(raw, registry, { withPlaceholder: true });
      return componentOutcome(compact({ id, component, variant, ...base }));
    }
    case 'Slider': {
      const min = raw.min === undefined ? 0 : raw.min;
      const max = raw.max;
      if (typeof min !== 'number' || !Number.isFinite(min)
        || typeof max !== 'number' || !Number.isFinite(max) || max <= min) {
        throw new A2uiError('invalid_component', 'Slider requires finite min < max.');
      }
      let step;
      if (raw.step !== undefined) {
        if (typeof raw.step !== 'number' || !Number.isFinite(raw.step) || raw.step <= 0) {
          throw new A2uiError('invalid_component', 'Slider step must be positive.');
        }
        step = raw.step;
      }
      const unit = raw.unit === undefined ? undefined : checkString(raw.unit, { maxBytes: 64 });
      const base = normalizeInteractive(raw, registry);
      return componentOutcome(compact({ id, component, min, max, step, unit, ...base }));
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
      const min = raw.min === undefined ? undefined : checkString(raw.min, { maxBytes: 64 });
      const max = raw.max === undefined ? undefined : checkString(raw.max, { maxBytes: 64 });
      const minVal = min !== undefined ? parseDateTimeValue(min, enableDate, enableTime) : null;
      const maxVal = max !== undefined ? parseDateTimeValue(max, enableDate, enableTime) : null;
      if ((min !== undefined && minVal === null) || (max !== undefined && maxVal === null)
        || (minVal !== null && maxVal !== null && minVal > maxVal)) {
        throw new A2uiError('invalid_component', 'Invalid DateTimeInput min/max bounds.');
      }
      const base = normalizeInteractive(raw, registry);
      return componentOutcome(compact({ id, component, enableDate, enableTime, min, max, ...base }));
    }
    default: {
      const desc = registry.components[component];
      const cloned = /** @type {Record<string, unknown>} */ (cloneExpr(raw));
      cloned.id = id;
      cloned.component = component;
      const { value, boundPath } = extractValueBinding(raw);
      if (value !== undefined) cloned.value = value;
      if (raw.checks !== undefined) cloned.checks = normalizeChecks(raw.checks, boundPath, registry);
      let childIds = /** @type {string[]} */ ([]);
      if (typeof desc.getChildren === 'function') {
        childIds = desc.getChildren(cloned).map((c) => checkId(c));
      } else if (Array.isArray(raw.children)) {
        childIds = normalizeChildIds(raw.children);
        cloned.children = childIds;
      } else if (typeof raw.child === 'string') {
        childIds = [checkId(raw.child)];
        cloned.child = childIds[0];
      }
      return componentOutcome(cloned, childIds);
    }
  }
}

/**
 * Unpack either a single-surface v1.0 envelope, a v1.0 message-array envelope,
 * or a previously normalized surface into raw surface parts.
 * @param {unknown} input
 * @param {Readonly<A2uiRegistry>} registry
 * @returns {{ surfaceId: string, catalogId: string, rawComponents: Map<string, Record<string, unknown>>, dataModel: Record<string, unknown> }}
 */
function unpackEnvelope(input, registry) {
  /** @type {unknown[] | null} */
  let messages = null;
  if (Array.isArray(input)) {
    messages = input;
  } else if (isPlainObject(input) && Object.hasOwn(input, 'messages')) {
    if (input.version !== '1.0') throw new A2uiError('unsupported_version', 'Expected A2UI version "1.0".');
    assertKeys(input, ['version', 'messages']);
    if (!Array.isArray(input.messages)) throw new A2uiError('invalid_envelope', 'Envelope messages must be an array.');
    messages = input.messages;
  }

  if (messages !== null) {
    if (messages.length === 0) throw new A2uiError('invalid_envelope', 'A2UI message sequence is empty.');
    if (messages.length > A2UI_LIMITS.maxComponents * 2) {
      throw new A2uiError('max_components_exceeded', 'Too many A2UI messages.');
    }
    /** @type {string | null} */
    let activeSurfaceId = null;
    /** @type {string | null} */
    let seenSurfaceId = null;
    let deleted = false;
    let catalogId = registry.catalogId;
    /** @type {Map<string, Record<string, unknown>>} */
    const rawComponents = new Map();
    /** @type {Record<string, unknown>} */
    let dataModel = {};

    for (const msg of messages) {
      if (!isPlainObject(msg)) throw new A2uiError('invalid_envelope', 'A2UI message must be an object.');
      if (msg.version !== '1.0') throw new A2uiError('unsupported_version', 'Expected A2UI message version "1.0".');
      const actionKeys = Object.keys(msg).filter((k) => k !== 'version');
      if (actionKeys.length !== 1) throw new A2uiError('invalid_envelope', 'A2UI message needs one operation.');
      const op = actionKeys[0];
      const payload = msg[op];
      if (!isPlainObject(payload)) throw new A2uiError('invalid_envelope', `Invalid "${op}" payload.`);
      const sid = checkId(payload.surfaceId, 'invalid_envelope');
      if (seenSurfaceId !== null && seenSurfaceId !== sid) {
        throw new A2uiError('multiple_surfaces', 'Only one active surfaceId is permitted.');
      }
      seenSurfaceId = sid;

      if (op === 'createSurface') {
        assertKeys(payload, ['surfaceId', 'catalogId', 'sendDataModel', 'theme']);
        activeSurfaceId = sid;
        deleted = false;
        rawComponents.clear();
        dataModel = {};
        if (payload.catalogId !== undefined) {
          catalogId = checkString(payload.catalogId, { maxBytes: 512, code: 'invalid_envelope' });
        }
      } else if (op === 'updateComponents') {
        assertKeys(payload, ['surfaceId', 'components']);
        if (activeSurfaceId !== sid || !Array.isArray(payload.components)) {
          throw new A2uiError('invalid_envelope', 'Invalid updateComponents message.');
        }
        const batchIds = new Set();
        for (const comp of payload.components) {
          if (!isPlainObject(comp)) throw new A2uiError('invalid_component', 'Component must be an object.');
          const cid = checkId(comp.id);
          if (batchIds.has(cid)) throw new A2uiError('duplicate_component', `Duplicate component "${cid}".`);
          batchIds.add(cid);
          rawComponents.set(cid, comp);
          if (rawComponents.size > A2UI_LIMITS.maxComponents) {
            throw new A2uiError('max_components_exceeded', 'Surface exceeds maxComponents.');
          }
        }
      } else if (op === 'updateDataModel') {
        assertKeys(payload, ['surfaceId', 'path', 'value']);
        if (activeSurfaceId !== sid) throw new A2uiError('invalid_envelope', 'Surface not active.');
        const ptr = payload.path === undefined
          ? '/'
          : checkString(payload.path, { allowEmpty: true, maxBytes: 512, code: 'invalid_pointer' });
        dataModel = setPointer(dataModel, ptr, payload.value);
      } else if (op === 'deleteSurface') {
        assertKeys(payload, ['surfaceId']);
        if (activeSurfaceId !== sid) throw new A2uiError('surface_deleted', 'Surface is not active.');
        activeSurfaceId = null;
        deleted = true;
        rawComponents.clear();
        dataModel = {};
      } else {
        throw new A2uiError('invalid_envelope', `Unknown A2UI message "${op}".`);
      }
    }

    if (deleted || activeSurfaceId === null) {
      throw new A2uiError('surface_deleted', 'A2UI surface was deleted or never created.');
    }
    return { surfaceId: activeSurfaceId, catalogId, rawComponents, dataModel };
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
      if (rawComponents.size > A2UI_LIMITS.maxComponents) throw new A2uiError('max_components_exceeded', 'Surface exceeds maxComponents.');
    }
    return { surfaceId, catalogId, rawComponents, dataModel: cloneDataModelObject(input.initialDataModel) };
  }

  assertKeys(input, ['version', 'surfaceId', 'catalogId', 'components', 'dataModel', 'initialDataModel']);
  if (Object.hasOwn(input, 'dataModel') && Object.hasOwn(input, 'initialDataModel')) {
    throw new A2uiError('invalid_envelope', 'Specify dataModel or initialDataModel, not both.');
  }
  if (!Array.isArray(input.components) || input.components.length === 0) {
    throw new A2uiError('invalid_envelope', 'Surface requires non-empty components.');
  }
  if (input.components.length > A2UI_LIMITS.maxComponents) {
    throw new A2uiError('max_components_exceeded', 'Surface exceeds maxComponents.');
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
  return { surfaceId, catalogId, rawComponents, dataModel: cloneDataModelObject(rawDm) };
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
 * Parse, strictly validate, and deeply freeze an A2UI v1.0 surface.
 *
 * Accepts either a single-surface v1.0 envelope (`{ version: '1.0', surfaceId, components, dataModel? }`),
 * a message-array envelope (`{ version: '1.0', messages: [...] }` or `[...]`), or an already-normalized surface.
 *
 * @param {unknown} input
 * @param {{ registry?: Readonly<A2uiRegistry>, allowPartialDegradation?: boolean } | Readonly<A2uiRegistry>} [options]
 * @returns {Readonly<A2uiSurface>}
 */
export function parseA2uiSurface(input, options) {
  /** @type {Readonly<A2uiRegistry>} */
  let registry = DEFAULT_REGISTRY;
  let allowPartialDegradation = true;
  if (options && typeof options === 'object') {
    if ('components' in options && 'functions' in options && 'catalogId' in options) {
      registry = /** @type {Readonly<A2uiRegistry>} */ (options);
    } else {
      const opts = /** @type {{ registry?: Readonly<A2uiRegistry>, allowPartialDegradation?: boolean }} */ (options);
      if (opts.registry) registry = opts.registry;
      if (opts.allowPartialDegradation === false) allowPartialDegradation = false;
    }
  }

  // Verify safe plain keys and non-circular structure before serializing.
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
  if (utf8Bytes(serialized) > A2UI_LIMITS.maxPayloadBytes) {
    throw new A2uiError('payload_too_large', `A2UI payload exceeds ${A2UI_LIMITS.maxPayloadBytes} bytes.`);
  }

  const { surfaceId, catalogId, rawComponents, dataModel } = unpackEnvelope(input, registry);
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
  /** @type {Set<string>} */
  const prunedIds = new Set();

  /** @param {Record<string, unknown>} rawNode */
  function markPruned(rawNode) {
    const stack = collectChildIds(rawNode, registry);
    while (stack.length > 0) {
      const cid = /** @type {string} */ (stack.pop());
      if (prunedIds.has(cid)) continue;
      const childRaw = rawComponents.get(cid);
      if (!childRaw) continue;
      prunedIds.add(cid);
      for (const next of collectChildIds(childRaw, registry)) {
        if (!prunedIds.has(next)) stack.push(next);
      }
    }
  }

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
    const raw = rawComponents.get(id);
    if (!raw) {
      throw new A2uiError('missing_component', `Referenced component "${id}" does not exist.`);
    }
    let normalized = normalizedCache.get(id);
    if (!normalized) {
      normalized = normalizeComponent(raw, registry, allowPartialDegradation, id === 'root');
      normalizedCache.set(id, normalized);
      componentsById[id] = normalized.node;
      if (normalized.node.degraded === true) markPruned(raw);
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
      const childHeight = walk(childId, depth + 1);
      if (childHeight > maxChildHeight) maxChildHeight = childHeight;
    }
    visiting.delete(id);
    const height = maxChildHeight + 1;
    completedHeight.set(id, height);
    return height;
  }

  walk('root', 0);

  for (const id of rawComponents.keys()) {
    if (!Object.hasOwn(componentsById, id) && !prunedIds.has(id)) {
      throw new A2uiError('invalid_component', `Unreachable component "${id}".`);
    }
  }

  return deepFreeze(/** @type {A2uiSurface} */ ({
    version: '1.0',
    surfaceId,
    catalogId,
    rootId: 'root',
    componentsById,
    initialDataModel: dataModel,
    degradedNodes,
    submitActions,
  }));
}

/**
 * Extract referenced child IDs from a raw or normalized component node.
 * @param {Readonly<Record<string, unknown>>} node
 * @param {Readonly<A2uiRegistry>} registry
 * @returns {string[]}
 */
function collectChildIds(node, registry) {
  const comp = typeof node.component === 'string' && Object.hasOwn(registry.components, node.component)
    ? registry.components[node.component]
    : undefined;
  if (comp && typeof comp.getChildren === 'function') {
    return comp.getChildren(/** @type {Record<string, unknown>} */ (node)).filter((c) => typeof c === 'string');
  }
  /** @type {string[]} */
  const out = [];
  const list = isPlainObject(node.children) && Array.isArray(node.children.explicitList)
    ? node.children.explicitList
    : node.children;
  if (Array.isArray(list)) for (const cid of list) if (typeof cid === 'string') out.push(cid);
  for (const key of ['child', 'trigger', 'content', 'entryPointChild', 'contentChild']) {
    if (typeof node[key] === 'string') out.push(/** @type {string} */ (node[key]));
  }
  if (Array.isArray(node.tabItems)) {
    for (const tab of node.tabItems) if (isPlainObject(tab) && typeof tab.child === 'string') out.push(tab.child);
  }
  return out;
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
    for (const cid of collectChildIds(node, registry)) visit(cid);
  }
  visit(surface.rootId);
}

const BUILTIN_INPUT_COMPONENTS = new Set(['ChoicePicker', 'CheckBox', 'TextField', 'Slider', 'DateTimeInput']);

/**
 * Return `true` when `node` is an active (non-degraded) interactive control with a path binding.
 * @param {Readonly<Record<string, unknown>>} node
 * @param {Readonly<A2uiRegistry>} registry
 * @returns {boolean}
 */
function isWritableInputNode(node, registry) {
  if (node.degraded === true || !isPathBinding(node.value)) return false;
  const comp = /** @type {string} */ (node.component);
  if (BUILTIN_INPUT_COMPONENTS.has(comp)) return true;
  if (comp === 'Tabs' || comp === 'Button') return false;
  return Object.hasOwn(registry.components, comp) && registry.components[comp].kind === 'interactive';
}

/**
 * Return `true` iff `surface` has at least one reachable non-degraded writable control or submit action.
 * @param {Readonly<A2uiSurface>} surface
 * @param {Readonly<A2uiRegistry>} [registry]
 * @returns {boolean}
 */
export function hasInteractiveA2uiControls(surface, registry = DEFAULT_REGISTRY) {
  if (!surface || !surface.componentsById) return false;
  if (Array.isArray(surface.submitActions) && surface.submitActions.length > 0) return true;
  let found = false;
  traverseSurface(surface, (node) => {
    if (!found && isWritableInputNode(node, registry)) found = true;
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
    if (!isWritableInputNode(node, registry)) return;
    const segments = parsePointer(/** @type {{ path: string }} */ (node.value).path);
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
 * @returns {Record<string, unknown>}
 */
function reconcileDataModel(submitted, initial, trieRoot, addError) {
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
      return { include: true, value: cloneDataModelValue(initVal) };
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
        return { include: true, value: cloneDataModelValue(initVal) };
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
        return { include: true, value: cloneDataModelValue(initVal) };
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
 * Resolve a component's human-readable label string.
 * @param {Readonly<Record<string, unknown>>} node
 * @param {Record<string, unknown>} dataModel
 * @param {Readonly<A2uiRegistry>} registry
 * @returns {string}
 */
function resolveLabel(node, dataModel, registry) {
  if (node.label !== undefined) {
    const resolved = resolveDynamic(node.label, dataModel, registry);
    if (typeof resolved === 'string' && resolved.trim()) return resolved.trim();
  }
  return String(node.id);
}

/**
 * Evaluate all declared `checks` on reachable non-degraded components of `surface`.
 * @param {Readonly<A2uiSurface>} surface
 * @param {Record<string, unknown>} dataModel
 * @param {Readonly<A2uiRegistry>} [registry]
 * @returns {{
 *   valid: boolean,
 *   errorsByComponentId: Record<string, string[]>,
 *   errors: Array<{ componentId: string, label: string, message: string }>,
 * }}
 */
export function evaluateA2uiChecks(surface, dataModel, registry = DEFAULT_REGISTRY) {
  const model = cloneDataModelObject(dataModel ?? {});
  /** @type {Record<string, string[]>} */
  const errorsByComponentId = {};
  /** @type {Array<{ componentId: string, label: string, message: string }>} */
  const errors = [];

  traverseSurface(surface, (node) => {
    if (node.degraded === true || !Array.isArray(node.checks) || node.checks.length === 0) return;
    const id = /** @type {string} */ (node.id);
    const label = resolveLabel(node, model, registry);
    for (const check of node.checks) {
      let passed = false;
      try {
        passed = Boolean(resolveDynamic(check.condition, model, registry));
      } catch {
        passed = false;
      }
      if (!passed) {
        const message = typeof check.message === 'string' && check.message ? check.message : 'Invalid value.';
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
    if (!isWritableInputNode(node, registry)) return;
    const comp = /** @type {string} */ (node.component);
    interactiveCount += 1;
    const val = getPointer(dataModel, /** @type {{ path: string }} */ (node.value).path);
    const initial = getPointer(surface.initialDataModel, /** @type {{ path: string }} */ (node.value).path);
    const changed = !deepEqual(val, initial);

    let nonEmpty = false;
    if (comp === 'ChoicePicker') {
      nonEmpty = (typeof val === 'string' && val.length > 0) || (Array.isArray(val) && val.length > 0);
    } else if (comp === 'CheckBox') {
      nonEmpty = val === true || (val === false && initial === true) || (val === false && initial === undefined);
    } else if (comp === 'TextField') {
      nonEmpty = (typeof val === 'string' && val.trim().length > 0) || (typeof val === 'number' && Number.isFinite(val));
    } else if (comp === 'Slider') {
      nonEmpty = typeof val === 'number' && Number.isFinite(val);
    } else if (comp === 'DateTimeInput') {
      nonEmpty = typeof val === 'string' && val.trim().length > 0;
    } else {
      nonEmpty = val !== undefined && val !== null && val !== '' && !(Array.isArray(val) && val.length === 0);
    }

    if (nonEmpty) hasAnyValue = true;
    if (changed && nonEmpty) hasStructuredChanges = true;
    if (changed && comp === 'CheckBox' && typeof val === 'boolean') hasStructuredChanges = true;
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
 * @param {Readonly<A2uiSurface>} surface
 * @param {unknown} dataModel
 * @param {unknown} [text]
 * @param {{ allowNoteOnly?: boolean, registry?: Readonly<A2uiRegistry> }} [options]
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
    cloned = cloneDataModelObject(dataModel);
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
  const writableTrie = buildWritableTrie(surface, registry);
  let authoritativeModel = reconcileDataModel(cloned, surface.initialDataModel ?? {}, writableTrie, addError);
  try {
    authoritativeModel = cloneDataModelObject(authoritativeModel);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid dataModel.';
    addError('root', 'Submission', msg);
    return { ok: false, dataModel: {}, errors, errorsByComponentId };
  }

  // Validate types, declared option membership, and domain bounds on every active control.
  traverseSurface(surface, (node) => {
    if (!isWritableInputNode(node, registry)) return;
    const id = /** @type {string} */ (node.id);
    const comp = /** @type {string} */ (node.component);
    const label = resolveLabel(node, authoritativeModel, registry);
    const val = getPointer(authoritativeModel, /** @type {{ path: string }} */ (node.value).path);

    if (comp === 'ChoicePicker') {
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

    if (comp === 'CheckBox') {
      if (val !== undefined && val !== null && typeof val !== 'boolean') {
        addError(id, label, 'CheckBox value must be a boolean.');
      }
      return;
    }

    if (comp === 'TextField') {
      if (val === undefined || val === null) return;
      if (node.variant === 'number') {
        if (typeof val === 'number') {
          if (!Number.isFinite(val)) addError(id, label, 'Enter a valid number.');
        } else if (typeof val === 'string') {
          if (utf8Bytes(val) > A2UI_LIMITS.maxStringLength) {
            addError(id, label, 'Input exceeds maximum length.');
          } else if (val.trim().length > 0 && !Number.isFinite(Number(val.trim()))) {
            addError(id, label, 'Enter a valid number.');
          }
        } else {
          addError(id, label, 'Number field value must be a number or numeric string.');
        }
        return;
      }
      if (typeof val !== 'string') {
        addError(id, label, 'TextField value must be a string.');
        return;
      }
      if (utf8Bytes(val) > A2UI_LIMITS.maxStringLength || CONTROL_CHAR_RE.test(val) || !isValidUtf8String(val)) {
        addError(id, label, 'TextField value exceeds bounds or contains invalid characters.');
        return;
      }
      if (node.variant === 'email' && val.trim().length > 0 && !isValidEmail(val)) {
        addError(id, label, 'Enter a valid email address.');
      }
      return;
    }

    if (comp === 'Slider') {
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
      if (typeof node.step === 'number') {
        const steps = (val - min) / node.step;
        if (Math.abs(Math.round(steps) - steps) > 1e-9) {
          addError(id, label, `Value must align with step ${node.step}.`);
        }
      }
      return;
    }

    if (comp === 'DateTimeInput') {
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

    // Custom registered component validator hook.
    const desc = Object.hasOwn(registry.components, comp) ? registry.components[comp] : undefined;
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

  const state = inspectStructuredState(surface, authoritativeModel, registry);

  // Note-only bypass for `fact` requests when user supplies a non-empty note and no structured edits.
  if (allowNoteOnly && hasNote && !state.hasStructuredChanges) {
    return { ok: true, dataModel: authoritativeModel, errors: [], errorsByComponentId: {} };
  }

  // Evaluate declared component checks against authoritative model (with read-only server values).
  const checkResult = evaluateA2uiChecks(surface, authoritativeModel, registry);
  if (!checkResult.valid) {
    return {
      ok: false,
      dataModel: authoritativeModel,
      errors: checkResult.errors,
      errorsByComponentId: checkResult.errorsByComponentId,
    };
  }

  // Reject completely blank submission unless the surface declares a submit action without inputs.
  if (!state.hasAnyValue && !hasNote && (state.interactiveCount > 0 || !surface.submitActions?.length)) {
    addError('root', 'Submission', 'Provide at least one structured answer or a note.');
    return { ok: false, dataModel: authoritativeModel, errors, errorsByComponentId };
  }

  return { ok: true, dataModel: authoritativeModel, errors: [], errorsByComponentId: {} };
}

/**
 * Deterministically build human-readable `{ label, value }` summary rows from `'root'`
 * for every answered input control, appending `{ label: 'Note', value: text }` verbatim
 * when a non-empty note is supplied.
 *
 * @param {Readonly<A2uiSurface>} surface
 * @param {Record<string, unknown>} dataModel
 * @param {string} [text]
 * @param {Readonly<A2uiRegistry>} [registry]
 * @returns {Array<{ label: string, value: string }>}
 */
export function buildA2uiSummary(surface, dataModel, text, registry = DEFAULT_REGISTRY) {
  const model = cloneDataModelObject(dataModel ?? {});
  /** @type {Array<{ label: string, value: string }>} */
  const rows = [];
  const state = inspectStructuredState(surface, model, registry);
  const noteOnlyFallback = typeof text === 'string' && text.trim().length > 0
    && !state.hasStructuredChanges
    && !evaluateA2uiChecks(surface, model, registry).valid;

  traverseSurface(surface, (node) => {
    if (!isWritableInputNode(node, registry)) return;
    const comp = /** @type {string} */ (node.component);
    const label = resolveLabel(node, model, registry);
    const val = getPointer(model, /** @type {{ path: string }} */ (node.value).path);
    const initial = getPointer(surface.initialDataModel, /** @type {{ path: string }} */ (node.value).path);
    if (noteOnlyFallback && deepEqual(val, initial)) return;

    if (comp === 'ChoicePicker') {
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
          const resolved = resolveDynamic(match.label, model, registry);
          return typeof resolved === 'string' && resolved.trim() ? resolved.trim() : v;
        })
        .filter((v) => v !== null);
      if (labels.length > 0) {
        rows.push({ label, value: labels.join('; ') });
      }
      return;
    }

    if (comp === 'CheckBox') {
      if (val === true) {
        rows.push({ label, value: 'Yes' });
      } else if (val === false && (initial === true || initial === undefined)) {
        rows.push({ label, value: 'No' });
      }
      return;
    }

    if (comp === 'TextField') {
      if (typeof val === 'number' && Number.isFinite(val)) {
        rows.push({ label, value: String(val) });
      } else if (typeof val === 'string' && val.trim().length > 0) {
        rows.push({ label, value: node.variant === 'obscured' ? '••••••••' : val });
      }
      return;
    }

    if (comp === 'Slider') {
      if (typeof val === 'number' && Number.isFinite(val)) {
        const formatted = String(DEFAULT_FUNCTIONS.formatNumber({ value: val }));
        const suffix = typeof node.unit === 'string' && node.unit ? ` ${node.unit}` : '';
        rows.push({ label, value: `${formatted}${suffix}` });
      }
      return;
    }

    if (comp === 'DateTimeInput') {
      if (typeof val === 'string' && val.trim().length > 0) {
        const enableDate = Boolean(node.enableDate);
        const enableTime = Boolean(node.enableTime);
        if (enableDate && !enableTime) {
          const formatted = String(DEFAULT_FUNCTIONS.formatDate({ value: val }));
          rows.push({ label, value: formatted || val });
        } else if (enableDate && enableTime) {
          const parts = val.split('T');
          const formattedDate = String(DEFAULT_FUNCTIONS.formatDate({ value: parts[0] }));
          rows.push({ label, value: formattedDate ? `${formattedDate} · ${parts[1]}` : val });
        } else {
          rows.push({ label, value: val });
        }
      }
      return;
    }

    const desc = Object.hasOwn(registry.components, comp) ? registry.components[comp] : undefined;
    if (desc && typeof desc.summarize === 'function') {
      const custom = desc.summarize(/** @type {Record<string, unknown>} */ (node), val, model);
      if (custom) rows.push(custom);
    }
  }, registry);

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
    const node = Object.hasOwn(surface.componentsById, id) ? surface.componentsById[id] : undefined;
    if (!node) return;
    const comp = /** @type {string} */ (node.component);

    if (node.degraded === true) {
      const detail = typeof node.detail === 'string' && node.detail ? `: ${clean(node.detail)}` : '';
      lines.push(`[Omitted ${clean(comp).toLowerCase()}${detail}]`);
      return;
    }

    if (comp === 'Text') {
      const resolved = resolveDynamic(node.text, model, registry);
      if (typeof resolved === 'string' && resolved.trim()) {
        lines.push(clean(resolved));
      }
      return;
    }

    if (comp === 'ChoicePicker') {
      itemNum += 1;
      const label = clean(resolveLabel(node, model, registry));
      const multi = isMultiChoicePicker(node);
      const modeHint = !multi
        ? 'choose one'
        : typeof node.maxAllowedSelections === 'number'
          ? `choose up to ${node.maxAllowedSelections}`
          : 'choose any';
      lines.push(`${itemNum}. ${label} (${modeHint})`);
      if (node.hint !== undefined) {
        const hint = resolveDynamic(node.hint, model, registry);
        if (typeof hint === 'string' && hint.trim()) lines.push(`   ${clean(hint)}`);
      }
      const options = /** @type {Array<{ label: unknown, description?: unknown }>} */ (node.options);
      options.forEach((opt, idx) => {
        const optLabel = resolveDynamic(opt.label, model, registry);
        const optDesc = opt.description !== undefined ? resolveDynamic(opt.description, model, registry) : '';
        const descSuffix = typeof optDesc === 'string' && optDesc.trim() ? ` — ${clean(optDesc)}` : '';
        lines.push(`   ${idx + 1}) ${clean(String(optLabel ?? ''))}${descSuffix}`);
      });
      lines.push('');
      return;
    }

    if (comp === 'CheckBox') {
      itemNum += 1;
      const label = clean(resolveLabel(node, model, registry));
      lines.push(`${itemNum}. ${label} [Yes/No]`);
      lines.push('');
      return;
    }

    if (comp === 'TextField') {
      itemNum += 1;
      const label = clean(resolveLabel(node, model, registry));
      const hint = node.hint !== undefined ? resolveDynamic(node.hint, model, registry) : '';
      const hintSuffix = typeof hint === 'string' && hint.trim() ? ` (${clean(hint)})` : '';
      lines.push(`${itemNum}. ${label}${hintSuffix}`);
      lines.push('');
      return;
    }

    if (comp === 'Slider') {
      itemNum += 1;
      const label = clean(resolveLabel(node, model, registry));
      const stepPart = typeof node.step === 'number' ? `, step ${node.step}` : '';
      const unitPart = typeof node.unit === 'string' && node.unit ? ` ${clean(node.unit)}` : '';
      lines.push(`${itemNum}. ${label} (range ${node.min}-${node.max}${unitPart}${stepPart})`);
      lines.push('');
      return;
    }

    if (comp === 'DateTimeInput') {
      itemNum += 1;
      const label = clean(resolveLabel(node, model, registry));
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
        const title = resolveDynamic(tab.title, model, registry);
        if (typeof title === 'string' && title.trim()) {
          lines.push(`[${clean(title)}]`);
        }
        walk(tab.child);
      }
      return;
    }

    if (comp === 'Card') {
      if (node.title !== undefined) {
        const title = resolveDynamic(node.title, model, registry);
        if (typeof title === 'string' && title.trim()) lines.push(clean(title));
      }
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

    const desc = Object.hasOwn(registry.components, comp) ? registry.components[comp] : undefined;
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
