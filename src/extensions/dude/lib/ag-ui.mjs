// @ts-check
/**
 * Pure, zero-dependency internal AG-UI 1.0 protocol core, SSE framing, and
 * in-memory `(threadId, surfaceId)` surface run store for Dude.
 *
 * Intentionally imports only `./a2ui.mjs` with zero Node built-ins and zero
 * host-runtime dependencies so the exact same module runs identically in
 * Node.js and browser bundles without polyfills.
 */

import {
  A2UI_LIMITS,
  A2uiError,
  applyA2uiOperations,
  deletePointer,
  getPointer,
  parseA2uiMessages,
  parsePointer,
  setPointer,
  validateA2uiAction,
} from './a2ui.mjs';

export const AGUI_PROTOCOL_VERSION = '1.0';

export const AGUI_EVENT_TYPES = Object.freeze({
  RUN_STARTED: 'RUN_STARTED',
  RUN_FINISHED: 'RUN_FINISHED',
  RUN_ERROR: 'RUN_ERROR',
  ACTIVITY_SNAPSHOT: 'ACTIVITY_SNAPSHOT',
});

export const AGUI_A2UI_ACTIVITY_TYPE = 'a2ui-surface';

export const AGUI_LIMITS = Object.freeze({
  maxPayloadBytes: 256 * 1024,
  maxRunBodyBytes: 320 * 1024,
  maxOperationsPerSurface: 256,
  maxSurfacesPerStore: 32,
  maxEventsPerRun: 64,
  maxIdBytes: 160,
  maxStringBytes: 4096,
  maxUserEditedPaths: 128,
});

/**
 * @typedef {'invalid_input'|'unsupported_event'|'payload_too_large'|'unsafe_key'|
 * 'external_path_rejected'|'run_busy'|'unknown_run'|'run_not_active'|'stale_revision'|
 * 'surface_not_found'|'invalid_a2ui_operation'|'no_operations_emitted'|'session_idle_without_result'|
 * 'host_unavailable'|'identity_mismatch'|'capacity'} AguiErrorCode
 */

export class AguiError extends Error {
  /**
   * @param {AguiErrorCode} code
   * @param {string} [message]
   * @param {string | null} [detailCode]
   */
  constructor(code, message = code, detailCode = null) {
    super(message);
    this.name = 'AguiError';
    this.code = code;
    this.detailCode = typeof detailCode === 'string' && detailCode.length > 0 ? detailCode : null;
  }
}

const UTF8_ENCODER = new TextEncoder();

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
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

const RUN_AGENT_INPUT_REQUIRED_KEYS = Object.freeze([
  'threadId',
  'runId',
  'messages',
  'state',
  'tools',
  'context',
  'forwardedProps',
]);
const RUN_AGENT_INPUT_ALLOWED_KEYS = Object.freeze([
  ...RUN_AGENT_INPUT_REQUIRED_KEYS,
  'parentRunId',
]);
const FORWARDED_PROPS_ALLOWED_KEYS = Object.freeze([
  'a2uiAction',
  'dudeApp',
  'a2uiRendererCapabilities',
]);
const DUDE_APP_REQUIRED_KEYS = Object.freeze(['pack', 'appId', 'appRevision']);
const DUDE_APP_ALLOWED_KEYS = Object.freeze([
  'pack',
  'appId',
  'appRevision',
  'surfaceId',
  'route',
  'mode',
  'input',
  'files',
  'userEditedPaths',
]);
const DUDE_APP_FILE_ALLOWED_KEYS = Object.freeze(['name', 'mimeType', 'content']);
const DUDE_APP_ROUTE_ALLOWED_KEYS = Object.freeze(['kind', 'name']);

const AGUI_MESSAGE_ROLES = new Set([
  'developer',
  'system',
  'assistant',
  'user',
  'tool',
  'activity',
  'reasoning',
]);
const AGUI_MESSAGE_ALLOWED_KEYS = Object.freeze([
  'id',
  'role',
  'content',
  'name',
  'toolCalls',
  'toolCallId',
  'error',
  'activityType',
  'encryptedValue',
]);
const ROUTE_KINDS = new Set(['skill', 'agent']);

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:/@-]*$/;
const BINARY_CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const SINGLE_LINE_CONTROL_RE = /[\u0000-\u001f\u007f]/u;

const MAX_JSON_DEPTH = 32;
const MAX_ARRAY_ITEMS = 64;
const MAX_DROPPED_FILES = 16;
const MAX_CATALOG_IDS = 32;
const USER_DELETED_SENTINEL = Symbol('agui.userDeleted');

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
    throw new AguiError('unsafe_key', `Forbidden property key "${String(key)}".`);
  }
}

/**
 * Reject prototype-pollution keys, non-plain objects, non-finite numbers,
 * lone UTF-16 surrogates, cycles, and excessive nesting in untrusted JSON data.
 * @param {unknown} value
 * @param {{ maxDepth?: number, seen?: Set<object>, depth?: number }} [opts]
 */
function assertSafeJsonValue(value, opts = {}) {
  const maxDepth = opts.maxDepth ?? MAX_JSON_DEPTH;
  const depth = opts.depth ?? 0;
  const seen = opts.seen ?? new Set();
  if (value === null || value === undefined) return;
  const t = typeof value;
  if (t === 'boolean') return;
  if (t === 'string') {
    if (!isValidUtf8String(value)) {
      throw new AguiError('invalid_input', 'String value must be valid UTF-8.');
    }
    return;
  }
  if (t === 'number') {
    if (!Number.isFinite(value)) {
      throw new AguiError('invalid_input', 'Non-finite numbers are not allowed in AG-UI payloads.');
    }
    return;
  }
  if (t !== 'object') {
    throw new AguiError('invalid_input', `Unsupported value type "${t}" in AG-UI payload.`);
  }
  if (depth > maxDepth) {
    throw new AguiError('invalid_input', 'AG-UI payload nesting exceeds safe depth.');
  }
  const obj = /** @type {object} */ (value);
  if (seen.has(obj)) {
    throw new AguiError('invalid_input', 'Circular reference detected in AG-UI payload.');
  }
  seen.add(obj);
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (item === undefined) {
        throw new AguiError('invalid_input', 'Undefined array entries are not allowed in AG-UI payloads.');
      }
      assertSafeJsonValue(item, { maxDepth, seen, depth: depth + 1 });
    }
  } else {
    if (!isPlainObject(obj)) {
      throw new AguiError('invalid_input', 'Only plain JSON objects are allowed in AG-UI payloads.');
    }
    for (const key of Object.getOwnPropertyNames(obj)) {
      assertSafeKey(key);
      assertSafeJsonValue(obj[key], { maxDepth, seen, depth: depth + 1 });
    }
  }
  seen.delete(obj);
}

/**
 * Validate JSON safety and enforce a UTF-8 byte ceiling on the serialized payload.
 * @param {unknown} value
 * @param {number} maxBytes
 * @param {string} label
 */
function assertWithinBytes(value, maxBytes, label) {
  assertSafeJsonValue(value);
  let serialized;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new AguiError('invalid_input', `${label} must be JSON-serializable.`);
  }
  if (serialized === undefined) {
    throw new AguiError('invalid_input', `${label} must be a valid JSON value.`);
  }
  if (utf8Bytes(serialized) > maxBytes) {
    throw new AguiError('payload_too_large', `${label} exceeds maximum size of ${maxBytes} bytes.`);
  }
}

/**
 * Deeply clone a previously validated plain JSON value, omitting `undefined` own keys.
 * @param {unknown} value
 * @returns {unknown}
 */
function cloneSafeJson(value) {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cloneSafeJson);
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    assertSafeKey(key);
    const entry = /** @type {Record<string, unknown>} */ (value)[key];
    if (entry !== undefined) out[key] = cloneSafeJson(entry);
  }
  return out;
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
 * Deterministic code-point comparator independent of system locale.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareCodePoints(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Deep structural equality over validated plain JSON values.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
function deepEqualJson(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const arrB = /** @type {unknown[]} */ (b);
    if (a.length !== arrB.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqualJson(a[i], arrB[i])) return false;
    }
    return true;
  }
  const objA = /** @type {Record<string, unknown>} */ (a);
  const objB = /** @type {Record<string, unknown>} */ (b);
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.hasOwn(objB, key) || !deepEqualJson(objA[key], objB[key])) return false;
  }
  return true;
}

/**
 * Assert that `obj` has no unsafe keys, optional no forbidden path keys, and
 * only own keys present in `allowed`.
 * @param {Record<string, unknown>} obj
 * @param {readonly string[]} allowed
 * @param {{ rejectPathKeys?: boolean, label?: string }} [opts]
 */
function assertClosedKeys(obj, allowed, opts = {}) {
  const label = opts.label ?? 'Object';
  const ownKeys = Object.getOwnPropertyNames(obj);
  for (const key of ownKeys) {
    assertSafeKey(key);
    if (opts.rejectPathKeys && FORBIDDEN_PATH_KEYS.has(key)) {
      throw new AguiError('external_path_rejected', `${label} must not supply filesystem path field "${key}".`);
    }
  }
  for (const key of ownKeys) {
    if (!allowed.includes(key)) {
      throw new AguiError('invalid_input', `${label} contains unexpected field "${key}".`);
    }
  }
}

/**
 * Validate a bounded safe identifier (`threadId`, `runId`, `surfaceId`, `messageId`, etc.).
 * @param {unknown} value
 * @param {string} fieldName
 * @param {number} [maxBytes]
 * @returns {string}
 */
function checkId(value, fieldName, maxBytes = AGUI_LIMITS.maxIdBytes) {
  if (typeof value !== 'string') {
    throw new AguiError('invalid_input', `${fieldName} must be a non-empty string.`);
  }
  assertSafeKey(value);
  if (value.length === 0 || utf8Bytes(value) > maxBytes || SINGLE_LINE_CONTROL_RE.test(value) || !isValidUtf8String(value)) {
    throw new AguiError('invalid_input', `${fieldName} exceeds bounds or contains invalid characters.`);
  }
  if (!ID_RE.test(value)) {
    throw new AguiError('invalid_input', `${fieldName} "${value}" is not a valid identifier.`);
  }
  return value;
}

/**
 * Validate a bounded plain UTF-8 string value.
 * @param {unknown} value
 * @param {string} fieldName
 * @param {{ allowEmpty?: boolean, allowMultiline?: boolean, maxBytes?: number }} [opts]
 * @returns {string}
 */
function checkText(value, fieldName, opts = {}) {
  const maxBytes = opts.maxBytes ?? AGUI_LIMITS.maxStringBytes;
  if (typeof value !== 'string') {
    throw new AguiError('invalid_input', `${fieldName} must be a string.`);
  }
  if (!isValidUtf8String(value)) {
    throw new AguiError('invalid_input', `${fieldName} must be valid UTF-8.`);
  }
  const controlRe = opts.allowMultiline ? BINARY_CONTROL_RE : SINGLE_LINE_CONTROL_RE;
  if (controlRe.test(value)) {
    throw new AguiError('invalid_input', `${fieldName} must not contain control characters.`);
  }
  if (utf8Bytes(value) > maxBytes) {
    throw new AguiError('payload_too_large', `${fieldName} exceeds maximum size of ${maxBytes} bytes.`);
  }
  if (!opts.allowEmpty && value.trim().length === 0) {
    throw new AguiError('invalid_input', `${fieldName} must not be empty.`);
  }
  return value;
}

/**
 * Validate an optional AG-UI 1.0 Unix epoch millisecond timestamp.
 * @param {unknown} value
 * @returns {number | undefined}
 */
function checkOptionalTimestamp(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new AguiError('invalid_input', 'AG-UI event timestamp must be a finite non-negative number.');
  }
  return value;
}

/**
 * Translate an `A2uiError` into a matching `AguiError`.
 * @param {unknown} err
 * @param {'invalid_input'|'invalid_a2ui_operation'} fallbackCode
 * @returns {AguiError}
 */
function mapA2uiError(err, fallbackCode) {
  if (err instanceof AguiError) return err;
  if (err instanceof A2uiError) {
    if (err.code === 'unsafe_key') return new AguiError('unsafe_key', err.message, err.code);
    if (err.code === 'payload_too_large') return new AguiError('payload_too_large', err.message, err.code);
    return new AguiError(fallbackCode, err.message, err.code);
  }
  return new AguiError(fallbackCode, err instanceof Error ? err.message : String(err));
}

/**
 * Parse and canonicalize an RFC 6901 JSON Pointer (`""` and `"/"` both map to `"/"`).
 * @param {unknown} pointer
 * @returns {{ pointer: string, segments: string[] }}
 */
function normalizePointer(pointer) {
  if (typeof pointer !== 'string') {
    throw new AguiError('invalid_input', 'JSON Pointer must be a string.');
  }
  /** @type {string[]} */
  let segments;
  try {
    segments = parsePointer(pointer);
  } catch (err) {
    throw mapA2uiError(err, 'invalid_input');
  }
  const canonical = segments.length === 0
    ? '/'
    : `/${segments.map((seg) => seg.replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}`;
  return { pointer: canonical, segments };
}

/**
 * Return `true` when `ancestor` is a strict prefix of `descendant`.
 * @param {readonly string[]} ancestor
 * @param {readonly string[]} descendant
 * @returns {boolean}
 */
function isStrictAncestorSegments(ancestor, descendant) {
  if (ancestor.length >= descendant.length) return false;
  for (let i = 0; i < ancestor.length; i += 1) {
    if (ancestor[i] !== descendant[i]) return false;
  }
  return true;
}

/**
 * Validate `forwardedProps.a2uiAction`, accepting both `@ag-ui/a2ui-middleware`
 * `{ userAction: { name, surfaceId, sourceComponentId, timestamp, context? } }`
 * and official A2UI 1.0 `{ version: '1.0', action: { ... } }` envelopes.
 * Returns a canonical frozen A2UI 1.0 action envelope.
 * @param {unknown} rawAction
 */
function validateForwardedA2uiAction(rawAction) {
  if (!isPlainObject(rawAction)) {
    throw new AguiError('invalid_input', 'forwardedProps.a2uiAction must be a plain object.');
  }
  const hasUserAction = Object.hasOwn(rawAction, 'userAction');
  const hasV1 = Object.hasOwn(rawAction, 'version') || Object.hasOwn(rawAction, 'action');
  if (hasUserAction && hasV1) {
    throw new AguiError('invalid_input', 'forwardedProps.a2uiAction cannot mix userAction with version/action.');
  }
  /** @type {unknown} */
  let envelope;
  if (hasUserAction) {
    assertClosedKeys(rawAction, ['userAction'], { label: 'forwardedProps.a2uiAction' });
    if (!isPlainObject(rawAction.userAction)) {
      throw new AguiError('invalid_input', 'forwardedProps.a2uiAction.userAction must be a plain object.');
    }
    envelope = { version: '1.0', action: rawAction.userAction };
  } else if (hasV1) {
    envelope = rawAction;
  } else {
    throw new AguiError('invalid_input', 'forwardedProps.a2uiAction must contain userAction or a v1.0 action envelope.');
  }
  try {
    return validateA2uiAction(envelope, {
      maxPayloadBytes: AGUI_LIMITS.maxPayloadBytes,
      maxStringBytes: AGUI_LIMITS.maxPayloadBytes,
    });
  } catch (err) {
    throw mapA2uiError(err, 'invalid_input');
  }
}

/**
 * Validate `forwardedProps.dudeApp` metadata and plain UTF-8 payloads.
 * @param {unknown} rawApp
 */
function validateForwardedDudeApp(rawApp) {
  if (!isPlainObject(rawApp)) {
    throw new AguiError('invalid_input', 'forwardedProps.dudeApp must be a plain object.');
  }
  assertClosedKeys(rawApp, DUDE_APP_ALLOWED_KEYS, {
    rejectPathKeys: true,
    label: 'forwardedProps.dudeApp',
  });
  for (const key of DUDE_APP_REQUIRED_KEYS) {
    if (!Object.hasOwn(rawApp, key) || rawApp[key] === undefined) {
      throw new AguiError('invalid_input', `forwardedProps.dudeApp is missing required field "${key}".`);
    }
  }

  /** @type {Record<string, unknown>} */
  const out = {
    pack: checkId(rawApp.pack, 'forwardedProps.dudeApp.pack'),
    appId: checkId(rawApp.appId, 'forwardedProps.dudeApp.appId'),
    appRevision: checkId(rawApp.appRevision, 'forwardedProps.dudeApp.appRevision'),
  };

  if (rawApp.surfaceId !== undefined) {
    out.surfaceId = checkId(rawApp.surfaceId, 'forwardedProps.dudeApp.surfaceId');
  }

  if (rawApp.route !== undefined) {
    if (!isPlainObject(rawApp.route)) {
      throw new AguiError('invalid_input', 'forwardedProps.dudeApp.route must be a plain object.');
    }
    assertClosedKeys(rawApp.route, DUDE_APP_ROUTE_ALLOWED_KEYS, {
      rejectPathKeys: true,
      label: 'forwardedProps.dudeApp.route',
    });
    if (typeof rawApp.route.kind !== 'string' || !ROUTE_KINDS.has(rawApp.route.kind)) {
      throw new AguiError('invalid_input', 'forwardedProps.dudeApp.route.kind must be "skill" or "agent".');
    }
    out.route = {
      kind: rawApp.route.kind,
      name: checkId(rawApp.route.name, 'forwardedProps.dudeApp.route.name'),
    };
  }

  if (rawApp.mode !== undefined) {
    out.mode = checkId(rawApp.mode, 'forwardedProps.dudeApp.mode');
  }

  if (rawApp.input !== undefined) {
    out.input = checkText(rawApp.input, 'forwardedProps.dudeApp.input', {
      allowEmpty: true,
      allowMultiline: true,
      maxBytes: AGUI_LIMITS.maxPayloadBytes,
    });
  }

  if (rawApp.files !== undefined) {
    if (!Array.isArray(rawApp.files)) {
      throw new AguiError('invalid_input', 'forwardedProps.dudeApp.files must be an array.');
    }
    if (rawApp.files.length > MAX_DROPPED_FILES) {
      throw new AguiError('invalid_input', `forwardedProps.dudeApp.files exceeds limit of ${MAX_DROPPED_FILES} items.`);
    }
    let totalFileBytes = 0;
    /** @type {Array<{ name: string, mimeType: string, content: string }>} */
    const files = [];
    for (let i = 0; i < rawApp.files.length; i += 1) {
      const item = rawApp.files[i];
      if (!isPlainObject(item)) {
        throw new AguiError('invalid_input', `forwardedProps.dudeApp.files[${i}] must be a plain object.`);
      }
      assertClosedKeys(item, DUDE_APP_FILE_ALLOWED_KEYS, {
        rejectPathKeys: true,
        label: `forwardedProps.dudeApp.files[${i}]`,
      });
      const name = checkText(item.name, `forwardedProps.dudeApp.files[${i}].name`, {
        allowEmpty: false,
        allowMultiline: false,
        maxBytes: 128,
      });
      if (name.includes('/') || name.includes('\\') || name.includes('..') || name.includes(':')) {
        throw new AguiError('external_path_rejected', `Dropped file name "${name}" must be a plain basename without paths.`);
      }
      if (name.startsWith('.') || name.trim() !== name) {
        throw new AguiError('invalid_input', `Dropped file name "${name}" is invalid.`);
      }
      const mimeType = checkText(item.mimeType, `forwardedProps.dudeApp.files[${i}].mimeType`, {
        allowEmpty: false,
        allowMultiline: false,
        maxBytes: 128,
      });
      const content = checkText(item.content, `forwardedProps.dudeApp.files[${i}].content`, {
        allowEmpty: true,
        allowMultiline: true,
        maxBytes: AGUI_LIMITS.maxPayloadBytes,
      });
      totalFileBytes += utf8Bytes(content);
      if (totalFileBytes > AGUI_LIMITS.maxPayloadBytes) {
        throw new AguiError(
          'payload_too_large',
          `forwardedProps.dudeApp.files content exceeds ${AGUI_LIMITS.maxPayloadBytes} bytes.`,
        );
      }
      files.push({ name, mimeType, content });
    }
    out.files = files;
  }

  if (rawApp.userEditedPaths !== undefined) {
    if (!Array.isArray(rawApp.userEditedPaths)) {
      throw new AguiError('invalid_input', 'forwardedProps.dudeApp.userEditedPaths must be an array.');
    }
    if (rawApp.userEditedPaths.length > AGUI_LIMITS.maxUserEditedPaths) {
      throw new AguiError(
        'invalid_input',
        `forwardedProps.dudeApp.userEditedPaths exceeds limit of ${AGUI_LIMITS.maxUserEditedPaths}.`,
      );
    }
    /** @type {string[]} */
    const normalizedPaths = [];
    const seenPaths = new Set();
    for (const rawPtr of rawApp.userEditedPaths) {
      const { pointer } = normalizePointer(rawPtr);
      if (!seenPaths.has(pointer)) {
        seenPaths.add(pointer);
        normalizedPaths.push(pointer);
      }
    }
    out.userEditedPaths = normalizedPaths;
  }

  return out;
}

/**
 * Validate optional `forwardedProps.a2uiRendererCapabilities`.
 * @param {unknown} rawCaps
 */
function validateRendererCapabilities(rawCaps) {
  if (!isPlainObject(rawCaps)) {
    throw new AguiError('invalid_input', 'forwardedProps.a2uiRendererCapabilities must be a plain object.');
  }
  assertClosedKeys(rawCaps, ['1.0'], { label: 'forwardedProps.a2uiRendererCapabilities' });
  /** @type {Record<string, unknown>} */
  const out = {};
  if (rawCaps['1.0'] !== undefined) {
    if (!isPlainObject(rawCaps['1.0'])) {
      throw new AguiError('invalid_input', 'a2uiRendererCapabilities["1.0"] must be a plain object.');
    }
    assertClosedKeys(rawCaps['1.0'], ['supportedCatalogIds'], { label: 'a2uiRendererCapabilities["1.0"]' });
    const rawIds = rawCaps['1.0'].supportedCatalogIds;
    if (!Array.isArray(rawIds) || rawIds.length > MAX_CATALOG_IDS) {
      throw new AguiError('invalid_input', 'supportedCatalogIds must be a bounded array of catalog IDs.');
    }
    const ids = rawIds.map((cid, idx) => checkText(cid, `supportedCatalogIds[${idx}]`, {
      allowEmpty: false,
      allowMultiline: false,
      maxBytes: 512,
    }));
    out['1.0'] = { supportedCatalogIds: ids };
  }
  return out;
}

/**
 * Validate an official AG-UI 1.0 `RunAgentInput` request payload.
 *
 * Enforces official AG-UI 1.0 top-level keys (`threadId`, `runId`, `messages`,
 * `state`, `tools`, `context`, `forwardedProps`, optional `parentRunId`),
 * validates `forwardedProps.a2uiAction` (`userAction` and v1.0 `action` shapes)
 * and `forwardedProps.dudeApp`, and rejects unsafe keys, forbidden filesystem
 * path keys on app/file payloads, and oversized bodies (`> 320 KiB` total,
 * `> 256 KiB` payloads).
 *
 * @param {unknown} raw
 */
export function validateRunAgentInput(raw) {
  if (!isPlainObject(raw)) {
    throw new AguiError('invalid_input', 'RunAgentInput must be a plain object.');
  }
  assertWithinBytes(raw, AGUI_LIMITS.maxRunBodyBytes, 'RunAgentInput');
  assertClosedKeys(raw, RUN_AGENT_INPUT_ALLOWED_KEYS, { label: 'RunAgentInput' });

  for (const key of RUN_AGENT_INPUT_REQUIRED_KEYS) {
    if (!Object.hasOwn(raw, key) || raw[key] === undefined) {
      throw new AguiError('invalid_input', `RunAgentInput is missing required field "${key}".`);
    }
  }

  const threadId = checkId(raw.threadId, 'threadId');
  const runId = checkId(raw.runId, 'runId');
  const parentRunId = raw.parentRunId === undefined ? undefined : checkId(raw.parentRunId, 'parentRunId');

  if (!Array.isArray(raw.messages)) {
    throw new AguiError('invalid_input', 'RunAgentInput.messages must be an array.');
  }
  if (raw.messages.length > MAX_ARRAY_ITEMS) {
    throw new AguiError('invalid_input', `RunAgentInput.messages exceeds limit of ${MAX_ARRAY_ITEMS} items.`);
  }
  assertWithinBytes(raw.messages, AGUI_LIMITS.maxPayloadBytes, 'RunAgentInput.messages');
  for (let i = 0; i < raw.messages.length; i += 1) {
    const msg = raw.messages[i];
    if (!isPlainObject(msg)) {
      throw new AguiError('invalid_input', `RunAgentInput.messages[${i}] must be a plain object.`);
    }
    assertClosedKeys(msg, AGUI_MESSAGE_ALLOWED_KEYS, { label: `RunAgentInput.messages[${i}]` });
    checkId(msg.id, `messages[${i}].id`);
    if (typeof msg.role !== 'string' || !AGUI_MESSAGE_ROLES.has(msg.role)) {
      throw new AguiError('invalid_input', `RunAgentInput.messages[${i}].role is invalid.`);
    }
    if (msg.role === 'tool') {
      checkId(msg.toolCallId, `messages[${i}].toolCallId`);
    }
    if (msg.role === 'activity') {
      checkId(msg.activityType, `messages[${i}].activityType`);
    }
    if (msg.name !== undefined) {
      checkText(msg.name, `messages[${i}].name`, {
        allowEmpty: false,
        allowMultiline: false,
        maxBytes: AGUI_LIMITS.maxIdBytes,
      });
    }
    if (msg.error !== undefined) {
      checkText(msg.error, `messages[${i}].error`, {
        allowEmpty: true,
        allowMultiline: true,
        maxBytes: AGUI_LIMITS.maxStringBytes,
      });
    }
    if (msg.encryptedValue !== undefined) {
      checkText(msg.encryptedValue, `messages[${i}].encryptedValue`, {
        allowEmpty: false,
        allowMultiline: false,
        maxBytes: AGUI_LIMITS.maxPayloadBytes,
      });
    }
    if (msg.toolCalls !== undefined) {
      if (!Array.isArray(msg.toolCalls) || msg.toolCalls.length > MAX_ARRAY_ITEMS) {
        throw new AguiError('invalid_input', `RunAgentInput.messages[${i}].toolCalls must be a bounded array.`);
      }
      for (let j = 0; j < msg.toolCalls.length; j += 1) {
        const tc = msg.toolCalls[j];
        if (!isPlainObject(tc)) {
          throw new AguiError('invalid_input', `RunAgentInput.messages[${i}].toolCalls[${j}] must be a plain object.`);
        }
        assertClosedKeys(tc, ['id', 'type', 'function'], {
          label: `RunAgentInput.messages[${i}].toolCalls[${j}]`,
        });
        checkId(tc.id, `messages[${i}].toolCalls[${j}].id`);
        if (tc.type !== 'function' || !isPlainObject(tc.function)) {
          throw new AguiError('invalid_input', `RunAgentInput.messages[${i}].toolCalls[${j}] must be a function tool call.`);
        }
        assertClosedKeys(tc.function, ['name', 'arguments'], {
          label: `RunAgentInput.messages[${i}].toolCalls[${j}].function`,
        });
        checkId(tc.function.name, `messages[${i}].toolCalls[${j}].function.name`);
        checkText(tc.function.arguments, `messages[${i}].toolCalls[${j}].function.arguments`, {
          allowEmpty: true,
          allowMultiline: true,
          maxBytes: AGUI_LIMITS.maxPayloadBytes,
        });
      }
    }
    if (msg.role === 'activity') {
      if (!isPlainObject(msg.content)) {
        throw new AguiError('invalid_input', `RunAgentInput.messages[${i}].content must be a plain object for activity role.`);
      }
    } else if (msg.content !== undefined && msg.content !== null) {
      if (typeof msg.content === 'string') {
        checkText(msg.content, `messages[${i}].content`, {
          allowEmpty: true,
          allowMultiline: true,
          maxBytes: AGUI_LIMITS.maxPayloadBytes,
        });
      } else if (Array.isArray(msg.content)) {
        if (msg.content.length > MAX_ARRAY_ITEMS) {
          throw new AguiError('invalid_input', `RunAgentInput.messages[${i}].content exceeds limit of ${MAX_ARRAY_ITEMS} parts.`);
        }
        for (let j = 0; j < msg.content.length; j += 1) {
          const part = msg.content[j];
          if (!isPlainObject(part) || typeof part.type !== 'string' || part.type.length === 0) {
            throw new AguiError('invalid_input', `RunAgentInput.messages[${i}].content[${j}] must be a typed content part object.`);
          }
          if (part.text !== undefined) {
            checkText(part.text, `messages[${i}].content[${j}].text`, {
              allowEmpty: true,
              allowMultiline: true,
              maxBytes: AGUI_LIMITS.maxPayloadBytes,
            });
          }
        }
      } else {
        throw new AguiError('invalid_input', `RunAgentInput.messages[${i}].content has unsupported type.`);
      }
    }
  }

  assertWithinBytes(raw.state, AGUI_LIMITS.maxPayloadBytes, 'RunAgentInput.state');

  if (!Array.isArray(raw.tools)) {
    throw new AguiError('invalid_input', 'RunAgentInput.tools must be an array.');
  }
  if (raw.tools.length > MAX_ARRAY_ITEMS) {
    throw new AguiError('invalid_input', `RunAgentInput.tools exceeds limit of ${MAX_ARRAY_ITEMS} items.`);
  }
  assertWithinBytes(raw.tools, AGUI_LIMITS.maxPayloadBytes, 'RunAgentInput.tools');
  for (let i = 0; i < raw.tools.length; i += 1) {
    const tool = raw.tools[i];
    if (!isPlainObject(tool)) {
      throw new AguiError('invalid_input', `RunAgentInput.tools[${i}] must be a plain object.`);
    }
    assertClosedKeys(tool, ['name', 'description', 'parameters'], { label: `RunAgentInput.tools[${i}]` });
    checkId(tool.name, `tools[${i}].name`);
    checkText(tool.description, `tools[${i}].description`, {
      allowEmpty: true,
      allowMultiline: true,
      maxBytes: AGUI_LIMITS.maxStringBytes,
    });
    if (tool.parameters !== undefined && !isPlainObject(tool.parameters)) {
      throw new AguiError('invalid_input', `RunAgentInput.tools[${i}].parameters must be a plain object.`);
    }
  }

  if (!Array.isArray(raw.context)) {
    throw new AguiError('invalid_input', 'RunAgentInput.context must be an array.');
  }
  if (raw.context.length > MAX_ARRAY_ITEMS) {
    throw new AguiError('invalid_input', `RunAgentInput.context exceeds limit of ${MAX_ARRAY_ITEMS} items.`);
  }
  assertWithinBytes(raw.context, AGUI_LIMITS.maxPayloadBytes, 'RunAgentInput.context');
  for (let i = 0; i < raw.context.length; i += 1) {
    const item = raw.context[i];
    if (!isPlainObject(item)) {
      throw new AguiError('invalid_input', `RunAgentInput.context[${i}] must be a plain object.`);
    }
    assertClosedKeys(item, ['description', 'value'], { label: `RunAgentInput.context[${i}]` });
    checkText(item.description, `context[${i}].description`, {
      allowEmpty: true,
      allowMultiline: true,
      maxBytes: AGUI_LIMITS.maxStringBytes,
    });
    checkText(item.value, `context[${i}].value`, {
      allowEmpty: true,
      allowMultiline: true,
      maxBytes: AGUI_LIMITS.maxPayloadBytes,
    });
  }

  if (!isPlainObject(raw.forwardedProps)) {
    throw new AguiError('invalid_input', 'RunAgentInput.forwardedProps must be a plain object.');
  }
  assertClosedKeys(raw.forwardedProps, FORWARDED_PROPS_ALLOWED_KEYS, {
    rejectPathKeys: true,
    label: 'RunAgentInput.forwardedProps',
  });

  /** @type {Record<string, unknown>} */
  const forwardedProps = {};
  /** @type {ReturnType<typeof validateA2uiAction> | undefined} */
  let a2uiAction;
  /** @type {Record<string, unknown> | undefined} */
  let dudeApp;
  if (raw.forwardedProps.a2uiAction !== undefined) {
    a2uiAction = validateForwardedA2uiAction(raw.forwardedProps.a2uiAction);
    forwardedProps.a2uiAction = a2uiAction;
  }
  if (raw.forwardedProps.dudeApp !== undefined) {
    dudeApp = validateForwardedDudeApp(raw.forwardedProps.dudeApp);
    forwardedProps.dudeApp = dudeApp;
  }
  if (raw.forwardedProps.a2uiRendererCapabilities !== undefined) {
    forwardedProps.a2uiRendererCapabilities = validateRendererCapabilities(
      raw.forwardedProps.a2uiRendererCapabilities,
    );
  }
  if (
    dudeApp !== undefined
    && typeof dudeApp.surfaceId === 'string'
    && a2uiAction !== undefined
    && dudeApp.surfaceId !== a2uiAction.action.surfaceId
  ) {
    throw new AguiError(
      'invalid_input',
      `forwardedProps.dudeApp.surfaceId "${dudeApp.surfaceId}" must match a2uiAction surfaceId "${a2uiAction.action.surfaceId}".`,
    );
  }

  /** @type {Record<string, unknown>} */
  const normalized = {
    threadId,
    runId,
    ...(parentRunId !== undefined ? { parentRunId } : {}),
    messages: cloneSafeJson(raw.messages),
    state: cloneSafeJson(raw.state),
    tools: cloneSafeJson(raw.tools),
    context: cloneSafeJson(raw.context),
    forwardedProps,
  };

  return deepFreeze(normalized);
}

/**
 * Validate an AG-UI 1.0 event within the closed four-event Dude subset:
 * `RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`, and `ACTIVITY_SNAPSHOT`
 * (`activityType === 'a2ui-surface'`).
 *
 * Explicitly rejects deferred or unknown AG-UI event types (`STATE_*`,
 * `ACTIVITY_DELTA`, `TEXT_MESSAGE_*`, `TOOL_CALL_*`, `STEP_*`, `CUSTOM`, `RAW`, etc.)
 * with `AguiError('unsupported_event', ...)`.
 *
 * @param {unknown} raw
 * @param {{
 *   registry?: import('./a2ui.mjs').A2uiRegistry,
 *   allowPartialDegradation?: boolean,
 *   allowIncomplete?: boolean,
 * }} [options]
 */
export function validateAguiEvent(raw, options = {}) {
  if (!isPlainObject(options)) {
    throw new AguiError('invalid_input', 'validateAguiEvent options must be a plain object.');
  }
  assertClosedKeys(options, ['registry', 'allowPartialDegradation', 'allowIncomplete'], {
    label: 'validateAguiEvent options',
  });
  if (options.allowPartialDegradation !== undefined && typeof options.allowPartialDegradation !== 'boolean') {
    throw new AguiError('invalid_input', 'allowPartialDegradation must be a boolean.');
  }
  if (options.allowIncomplete !== undefined && typeof options.allowIncomplete !== 'boolean') {
    throw new AguiError('invalid_input', 'allowIncomplete must be a boolean.');
  }
  if (!isPlainObject(raw)) {
    throw new AguiError('invalid_input', 'AG-UI event must be a plain object.');
  }
  assertWithinBytes(raw, AGUI_LIMITS.maxPayloadBytes, 'AG-UI event');

  if (typeof raw.type !== 'string' || raw.type.length === 0) {
    throw new AguiError('invalid_input', 'AG-UI event requires a non-empty string "type".');
  }

  const timestamp = checkOptionalTimestamp(raw.timestamp);

  switch (raw.type) {
    case AGUI_EVENT_TYPES.RUN_STARTED: {
      assertClosedKeys(raw, ['type', 'threadId', 'runId', 'parentRunId', 'timestamp'], {
        label: 'RUN_STARTED event',
      });
      const threadId = checkId(raw.threadId, 'threadId');
      const runId = checkId(raw.runId, 'runId');
      const parentRunId = raw.parentRunId === undefined ? undefined : checkId(raw.parentRunId, 'parentRunId');
      return deepFreeze({
        type: AGUI_EVENT_TYPES.RUN_STARTED,
        threadId,
        runId,
        ...(parentRunId !== undefined ? { parentRunId } : {}),
        ...(timestamp !== undefined ? { timestamp } : {}),
      });
    }
    case AGUI_EVENT_TYPES.RUN_FINISHED: {
      assertClosedKeys(raw, ['type', 'threadId', 'runId', 'result', 'timestamp'], {
        label: 'RUN_FINISHED event',
      });
      const threadId = checkId(raw.threadId, 'threadId');
      const runId = checkId(raw.runId, 'runId');
      return deepFreeze({
        type: AGUI_EVENT_TYPES.RUN_FINISHED,
        threadId,
        runId,
        ...(raw.result !== undefined ? { result: cloneSafeJson(raw.result) } : {}),
        ...(timestamp !== undefined ? { timestamp } : {}),
      });
    }
    case AGUI_EVENT_TYPES.RUN_ERROR: {
      assertClosedKeys(raw, ['type', 'message', 'code', 'threadId', 'runId', 'timestamp'], {
        label: 'RUN_ERROR event',
      });
      const message = checkText(raw.message, 'message', {
        allowEmpty: false,
        allowMultiline: true,
        maxBytes: AGUI_LIMITS.maxStringBytes,
      });
      const code = raw.code === undefined ? undefined : checkId(raw.code, 'code', 64);
      const threadId = raw.threadId === undefined ? undefined : checkId(raw.threadId, 'threadId');
      const runId = raw.runId === undefined ? undefined : checkId(raw.runId, 'runId');
      return deepFreeze({
        type: AGUI_EVENT_TYPES.RUN_ERROR,
        message,
        ...(code !== undefined ? { code } : {}),
        ...(threadId !== undefined ? { threadId } : {}),
        ...(runId !== undefined ? { runId } : {}),
        ...(timestamp !== undefined ? { timestamp } : {}),
      });
    }
    case AGUI_EVENT_TYPES.ACTIVITY_SNAPSHOT: {
      assertClosedKeys(raw, ['type', 'messageId', 'activityType', 'content', 'replace', 'timestamp'], {
        label: 'ACTIVITY_SNAPSHOT event',
      });
      const messageId = checkId(raw.messageId, 'messageId');
      if (typeof raw.activityType !== 'string' || raw.activityType.length === 0) {
        throw new AguiError('invalid_input', 'ACTIVITY_SNAPSHOT requires a non-empty string "activityType".');
      }
      if (raw.activityType !== AGUI_A2UI_ACTIVITY_TYPE) {
        throw new AguiError(
          'unsupported_event',
          `Unsupported ACTIVITY_SNAPSHOT activityType "${raw.activityType}"; expected "${AGUI_A2UI_ACTIVITY_TYPE}".`,
        );
      }
      if (raw.replace !== undefined && raw.replace !== true) {
        throw new AguiError('invalid_input', 'ACTIVITY_SNAPSHOT for a2ui-surface requires replace: true.');
      }
      if (!isPlainObject(raw.content)) {
        throw new AguiError('invalid_input', 'ACTIVITY_SNAPSHOT.content must be a plain object.');
      }
      assertClosedKeys(raw.content, ['a2ui_operations'], { label: 'ACTIVITY_SNAPSHOT.content' });
      const ops = raw.content.a2ui_operations;
      if (!Array.isArray(ops) || ops.length === 0) {
        throw new AguiError('invalid_a2ui_operation', 'ACTIVITY_SNAPSHOT.content.a2ui_operations must be a non-empty array.');
      }
      if (ops.length > AGUI_LIMITS.maxOperationsPerSurface) {
        throw new AguiError(
          'invalid_a2ui_operation',
          `ACTIVITY_SNAPSHOT exceeds maxOperationsPerSurface (${AGUI_LIMITS.maxOperationsPerSurface}).`,
        );
      }
      try {
        parseA2uiMessages(ops, {
          registry: options.registry,
          allowPartialDegradation: options.allowPartialDegradation ?? true,
          allowIncomplete: options.allowIncomplete ?? true,
          maxPayloadBytes: AGUI_LIMITS.maxPayloadBytes,
          maxStringBytes: AGUI_LIMITS.maxPayloadBytes,
        });
      } catch (err) {
        throw mapA2uiError(err, 'invalid_a2ui_operation');
      }
      return deepFreeze({
        type: AGUI_EVENT_TYPES.ACTIVITY_SNAPSHOT,
        messageId,
        activityType: AGUI_A2UI_ACTIVITY_TYPE,
        content: {
          a2ui_operations: /** @type {unknown[]} */ (cloneSafeJson(ops)),
        },
        replace: true,
        ...(timestamp !== undefined ? { timestamp } : {}),
      });
    }
    default:
      throw new AguiError('unsupported_event', `Unsupported AG-UI event type "${raw.type}".`);
  }
}

/**
 * Construct and validate a `RUN_STARTED` AG-UI 1.0 event.
 * @param {{ threadId: string, runId: string, parentRunId?: string, timestamp?: number }} params
 */
export function createRunStartedEvent(params) {
  if (!isPlainObject(params)) {
    throw new AguiError('invalid_input', 'createRunStartedEvent params must be a plain object.');
  }
  assertClosedKeys(params, ['threadId', 'runId', 'parentRunId', 'timestamp'], {
    label: 'createRunStartedEvent params',
  });
  return validateAguiEvent({
    type: AGUI_EVENT_TYPES.RUN_STARTED,
    threadId: params.threadId,
    runId: params.runId,
    ...(params.parentRunId !== undefined ? { parentRunId: params.parentRunId } : {}),
    timestamp: params.timestamp === undefined ? Date.now() : params.timestamp,
  });
}

/**
 * Construct and validate a `RUN_FINISHED` AG-UI 1.0 event.
 * @param {{ threadId: string, runId: string, result?: unknown, timestamp?: number }} params
 */
export function createRunFinishedEvent(params) {
  if (!isPlainObject(params)) {
    throw new AguiError('invalid_input', 'createRunFinishedEvent params must be a plain object.');
  }
  assertClosedKeys(params, ['threadId', 'runId', 'result', 'timestamp'], {
    label: 'createRunFinishedEvent params',
  });
  return validateAguiEvent({
    type: AGUI_EVENT_TYPES.RUN_FINISHED,
    threadId: params.threadId,
    runId: params.runId,
    ...(params.result !== undefined ? { result: params.result } : {}),
    timestamp: params.timestamp === undefined ? Date.now() : params.timestamp,
  });
}

/**
 * Construct and validate a `RUN_ERROR` AG-UI 1.0 event.
 * @param {{ message: string, code?: string, threadId?: string, runId?: string, timestamp?: number }} params
 */
export function createRunErrorEvent(params) {
  if (!isPlainObject(params)) {
    throw new AguiError('invalid_input', 'createRunErrorEvent params must be a plain object.');
  }
  assertClosedKeys(params, ['message', 'code', 'threadId', 'runId', 'timestamp'], {
    label: 'createRunErrorEvent params',
  });
  return validateAguiEvent({
    type: AGUI_EVENT_TYPES.RUN_ERROR,
    message: params.message,
    ...(params.code !== undefined ? { code: params.code } : {}),
    ...(params.threadId !== undefined ? { threadId: params.threadId } : {}),
    ...(params.runId !== undefined ? { runId: params.runId } : {}),
    timestamp: params.timestamp === undefined ? Date.now() : params.timestamp,
  });
}

/**
 * Construct and validate an `ACTIVITY_SNAPSHOT` (`activityType: 'a2ui-surface'`) AG-UI 1.0 event.
 * @param {{ messageId: string, operations: unknown[], replace?: boolean, timestamp?: number }} params
 * @param {{
 *   registry?: import('./a2ui.mjs').A2uiRegistry,
 *   allowPartialDegradation?: boolean,
 *   allowIncomplete?: boolean,
 * }} [options]
 */
export function createA2uiActivitySnapshotEvent(params, options) {
  if (!isPlainObject(params)) {
    throw new AguiError('invalid_input', 'createA2uiActivitySnapshotEvent params must be a plain object.');
  }
  assertClosedKeys(params, ['messageId', 'operations', 'replace', 'timestamp'], {
    label: 'createA2uiActivitySnapshotEvent params',
  });
  return validateAguiEvent({
    type: AGUI_EVENT_TYPES.ACTIVITY_SNAPSHOT,
    messageId: params.messageId,
    activityType: AGUI_A2UI_ACTIVITY_TYPE,
    content: { a2ui_operations: params.operations },
    replace: params.replace === undefined ? true : params.replace,
    timestamp: params.timestamp === undefined ? Date.now() : params.timestamp,
  }, options);
}

/**
 * Validate and encode one AG-UI 1.0 event as a single Server-Sent Events frame:
 * `data: <json>\n\n`.
 * @param {unknown} event
 * @param {{
 *   registry?: import('./a2ui.mjs').A2uiRegistry,
 *   allowPartialDegradation?: boolean,
 *   allowIncomplete?: boolean,
 * }} [options]
 * @returns {string}
 */
export function encodeAguiSseEvent(event, options) {
  const validated = validateAguiEvent(event, options);
  return `data: ${JSON.stringify(validated)}\n\n`;
}

/**
 * Parse JSON with immediate prototype-pollution key rejection.
 * @param {string} jsonText
 * @returns {unknown}
 */
function safeJsonParse(jsonText) {
  try {
    return JSON.parse(jsonText, (key, value) => {
      if (UNSAFE_KEYS.has(key)) {
        throw new AguiError('unsafe_key', `Forbidden property key "${key}".`);
      }
      return value;
    });
  } catch (err) {
    if (err instanceof AguiError) throw err;
    throw new AguiError('invalid_input', 'Malformed JSON in AG-UI SSE frame.');
  }
}

/**
 * Incrementally parse AG-UI 1.0 Server-Sent Events from `buffer`, invoking
 * `onEvent(validatedEvent)` for each complete validated frame and returning
 * any trailing incomplete partial frame to prepend to the next chunk.
 *
 * Safe across arbitrary chunk boundaries (including split `\r\n`), multi-line
 * `data:` frames, CRLF/LF separators, SSE `:` comments, and oversize frame limits.
 *
 * @param {string} buffer
 * @param {(event: ReturnType<typeof validateAguiEvent>) => void} onEvent
 * @param {{
 *   maxFrameBytes?: number,
 *   registry?: import('./a2ui.mjs').A2uiRegistry,
 *   allowPartialDegradation?: boolean,
 *   allowIncomplete?: boolean,
 * }} [options]
 * @returns {string}
 */
export function parseAguiSseChunk(buffer, onEvent, options = {}) {
  if (typeof buffer !== 'string') {
    throw new AguiError('invalid_input', 'SSE buffer must be a string.');
  }
  if (typeof onEvent !== 'function') {
    throw new AguiError('invalid_input', 'parseAguiSseChunk requires an onEvent callback.');
  }
  if (!isPlainObject(options)) {
    throw new AguiError('invalid_input', 'parseAguiSseChunk options must be a plain object.');
  }
  assertClosedKeys(options, ['maxFrameBytes', 'registry', 'allowPartialDegradation', 'allowIncomplete'], {
    label: 'parseAguiSseChunk options',
  });
  const maxFrameBytes = options.maxFrameBytes === undefined
    ? AGUI_LIMITS.maxRunBodyBytes
    : options.maxFrameBytes;
  if (typeof maxFrameBytes !== 'number' || !Number.isFinite(maxFrameBytes) || maxFrameBytes <= 0) {
    throw new AguiError('invalid_input', 'maxFrameBytes must be a positive finite number.');
  }
  if (buffer.length === 0) return '';

  const validateOpts = {
    registry: options.registry,
    allowPartialDegradation: options.allowPartialDegradation,
    allowIncomplete: options.allowIncomplete,
  };

  let frameStart = 0;
  let frameBytes = 0;
  let lineStart = 0;
  /** @type {string[]} */
  let dataLines = [];

  for (let i = 0; i < buffer.length; i += 1) {
    const ch = buffer[i];
    if (ch !== '\n' && ch !== '\r') continue;

    // A trailing '\r' may be the first byte of a split '\r\n' across chunks; wait for next chunk.
    if (ch === '\r' && i + 1 === buffer.length) {
      break;
    }

    const line = buffer.slice(lineStart, i);
    const eolLen = ch === '\r' && buffer[i + 1] === '\n' ? 2 : 1;
    const nextLineStart = i + eolLen;
    if (eolLen === 2) i += 1;
    lineStart = nextLineStart;

    frameBytes += utf8Bytes(line) + eolLen;
    if (frameBytes > maxFrameBytes) {
      throw new AguiError('payload_too_large', `SSE frame exceeds maximum size of ${maxFrameBytes} bytes.`);
    }

    if (line.length === 0) {
      if (dataLines.length > 0) {
        const payload = dataLines.join('\n');
        if (utf8Bytes(payload) > AGUI_LIMITS.maxPayloadBytes) {
          throw new AguiError(
            'payload_too_large',
            `SSE event payload exceeds maximum size of ${AGUI_LIMITS.maxPayloadBytes} bytes.`,
          );
        }
        const parsed = safeJsonParse(payload);
        const validated = validateAguiEvent(parsed, validateOpts);
        onEvent(validated);
        dataLines = [];
      }
      frameStart = nextLineStart;
      frameBytes = 0;
      continue;
    }

    if (line.startsWith(':')) {
      // Ignore SSE comment lines (e.g., ":keepalive"). When outside an active
      // data block, discard immediately so periodic keepalives never grow the remainder.
      if (dataLines.length === 0) {
        frameStart = nextLineStart;
        frameBytes = 0;
      }
      continue;
    }

    const colonIdx = line.indexOf(':');
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    const rawValue = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
    const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;

    if (field === 'data') {
      dataLines.push(value);
    }
    // Other standard SSE metadata fields (`event`, `id`, `retry`) or unknown fields
    // are ignored per WHATWG SSE framing rules; if outside an active data block, keep
    // tracking frameStart so the block stays bounded until its blank-line terminator.
  }

  const remainder = buffer.slice(frameStart);
  if (frameBytes + utf8Bytes(buffer.slice(lineStart)) > maxFrameBytes) {
    throw new AguiError('payload_too_large', `Incomplete SSE frame exceeds maximum size of ${maxFrameBytes} bytes.`);
  }
  return remainder;
}

/**
 * Extract the target `surfaceId` from a validated A2UI v1.0 message object.
 * @param {unknown} op
 * @returns {string | null}
 */
function extractA2uiOperationSurfaceId(op) {
  if (!isPlainObject(op)) return null;
  for (const key of Object.keys(op)) {
    if (key === 'version') continue;
    const payload = op[key];
    if (isPlainObject(payload) && typeof payload.surfaceId === 'string') {
      return payload.surfaceId;
    }
  }
  return null;
}

/**
 * Return `true` when `op` is an A2UI v1.0 `createSurface` operation.
 * @param {unknown} op
 * @returns {boolean}
 */
function isCreateSurfaceOp(op) {
  return isPlainObject(op) && Object.hasOwn(op, 'createSurface');
}

/**
 * Validate and clone a user-edited value at `canonicalPointer` using A2UI data-model rules.
 * `undefined` encodes an explicit protected deletion (`USER_DELETED_SENTINEL`).
 * @param {string} canonicalPointer
 * @param {unknown} value
 * @returns {unknown}
 */
function validateUserEditedValue(canonicalPointer, value) {
  if (value === undefined) return USER_DELETED_SENTINEL;
  try {
    const probe = setPointer({}, canonicalPointer, value, {
      maxStringBytes: AGUI_LIMITS.maxPayloadBytes,
    });
    return cloneSafeJson(getPointer(probe, canonicalPointer));
  } catch (err) {
    throw mapA2uiError(err, 'invalid_input');
  }
}

/**
 * Prepare parent containers along `segments` so re-applying a protected user pointer
 * handles both bounded agent array truncation (padding with `null` to prevent sparse
 * holes for indices below `A2UI_LIMITS.maxListItems`) and agent ancestor type
 * replacement (replacing an array ancestor with `{}` when the user owns a non-index
 * or out-of-bounds property beneath it).
 * @param {Record<string, unknown>} model
 * @param {string[]} segments
 * @returns {Record<string, unknown>}
 */
function prepareParentsForProtectedPointer(model, segments) {
  let out = model;
  for (let i = 0; i < segments.length; i += 1) {
    const parentPtr = i === 0
      ? '/'
      : `/${segments.slice(0, i).map((s) => s.replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}`;
    const parentVal = getPointer(out, parentPtr);
    const seg = segments[i];
    if (Array.isArray(parentVal)) {
      if (/^(?:0|[1-9]\d*)$/.test(seg) && Number(seg) < A2UI_LIMITS.maxListItems) {
        const idx = Number(seg);
        if (idx > parentVal.length) {
          const padded = parentVal.slice();
          while (padded.length < idx) padded.push(null);
          out = setPointer(out, parentPtr, padded, {
            maxStringBytes: AGUI_LIMITS.maxPayloadBytes,
          });
        }
      } else {
        out = setPointer(out, parentPtr, {}, {
          maxStringBytes: AGUI_LIMITS.maxPayloadBytes,
        });
      }
    }
  }
  return out;
}

/**
 * Merge pure agent `agentDataModel` with all protected `userEditedPaths` entries.
 * Preserves user-owned pointers across direct collisions, ancestor overwrites/deletions,
 * and descendant overwrites without mutating `agentDataModel`.
 * @param {Record<string, unknown>} agentDataModel
 * @param {Map<string, unknown>} userEditedPaths
 * @returns {Record<string, unknown>}
 */
function mergeAgentAndUserEdits(agentDataModel, userEditedPaths) {
  let merged = /** @type {Record<string, unknown>} */ (cloneSafeJson(agentDataModel));
  for (const [ptr, userValue] of userEditedPaths.entries()) {
    try {
      if (userValue === USER_DELETED_SENTINEL) {
        merged = deletePointer(merged, ptr, {
          maxStringBytes: AGUI_LIMITS.maxPayloadBytes,
        });
      } else {
        const segments = parsePointer(ptr);
        merged = prepareParentsForProtectedPointer(merged, segments);
        merged = setPointer(merged, ptr, userValue, {
          maxStringBytes: AGUI_LIMITS.maxPayloadBytes,
        });
      }
    } catch (err) {
      throw mapA2uiError(err, 'invalid_input');
    }
  }
  return merged;
}

/**
 * Record one protected pointer/value in `targetMap`, removing any strict descendant
 * pointers superseded by a newer ancestor edit and preserving recency order.
 * @param {Map<string, unknown>} targetMap
 * @param {string} rawPointer
 * @param {unknown} rawValue
 * @param {number} maxUserEditedPaths
 * @returns {string} Canonical RFC 6901 pointer recorded in `targetMap`.
 */
function upsertUserEditedEntry(targetMap, rawPointer, rawValue, maxUserEditedPaths) {
  const { pointer, segments } = normalizePointer(rawPointer);
  const validatedValue = validateUserEditedValue(pointer, rawValue);

  for (const existingPtr of [...targetMap.keys()]) {
    if (existingPtr === pointer) continue;
    const existingSegs = parsePointer(existingPtr);
    if (isStrictAncestorSegments(segments, existingSegs)) {
      targetMap.delete(existingPtr);
    }
  }
  targetMap.delete(pointer);
  targetMap.set(pointer, validatedValue);
  if (targetMap.size > maxUserEditedPaths) {
    throw new AguiError('capacity', `Surface exceeds maxUserEditedPaths (${maxUserEditedPaths}).`);
  }
  return pointer;
}

/**
 * @typedef {object} MutableSurfaceEntry
 * @property {string} threadId
 * @property {string} surfaceId
 * @property {string | null} pack
 * @property {string | null} appId
 * @property {string | null} appRevision
 * @property {{ runId: string, status: 'running', startedAt: number, messageId?: string } | null} activeRun
 * @property {{
 *   runId: string,
 *   status: 'finished' | 'error',
 *   startedAt: number,
 *   endedAt: number,
 *   result?: unknown,
 *   error?: { code?: string, message: string },
 * } | null} lastRun
 * @property {ReturnType<typeof validateAguiEvent> | null} latestSnapshot
 * @property {number} appliedOperationCount
 * @property {import('./a2ui.mjs').A2uiMessageParseResult | null} rawState
 * @property {Readonly<import('./a2ui.mjs').A2uiSurface> | null} surface
 * @property {Record<string, unknown>} agentDataModel
 * @property {Record<string, unknown>} dataModel
 * @property {Map<string, unknown>} userEditedPaths
 * @property {number} lastTouchedSeq
 */

/**
 * Create a pure in-memory AG-UI / A2UI surface run store keyed strictly by
 * `(threadId, surfaceId)`. Performs zero disk writes and returns deep-frozen
 * read-only views from every read and mutation method.
 *
 * @param {{
 *   maxSurfacesPerStore?: number,
 *   maxOperationsPerSurface?: number,
 *   maxUserEditedPaths?: number,
 *   now?: () => number,
 * }} [options]
 */
export function createSurfaceRunStore(options = {}) {
  if (!isPlainObject(options)) {
    throw new AguiError('invalid_input', 'createSurfaceRunStore options must be a plain object.');
  }
  assertClosedKeys(options, ['maxSurfacesPerStore', 'maxOperationsPerSurface', 'maxUserEditedPaths', 'now'], {
    label: 'createSurfaceRunStore options',
  });

  const maxSurfaces = options.maxSurfacesPerStore === undefined
    ? AGUI_LIMITS.maxSurfacesPerStore
    : options.maxSurfacesPerStore;
  if (typeof maxSurfaces !== 'number' || !Number.isInteger(maxSurfaces) || maxSurfaces < 1 || maxSurfaces > AGUI_LIMITS.maxSurfacesPerStore) {
    throw new AguiError('invalid_input', `maxSurfacesPerStore must be an integer in 1..${AGUI_LIMITS.maxSurfacesPerStore}.`);
  }

  const maxOps = options.maxOperationsPerSurface === undefined
    ? AGUI_LIMITS.maxOperationsPerSurface
    : options.maxOperationsPerSurface;
  if (typeof maxOps !== 'number' || !Number.isInteger(maxOps) || maxOps < 1 || maxOps > AGUI_LIMITS.maxOperationsPerSurface) {
    throw new AguiError('invalid_input', `maxOperationsPerSurface must be an integer in 1..${AGUI_LIMITS.maxOperationsPerSurface}.`);
  }

  const maxUserEdited = options.maxUserEditedPaths === undefined
    ? AGUI_LIMITS.maxUserEditedPaths
    : options.maxUserEditedPaths;
  if (typeof maxUserEdited !== 'number' || !Number.isInteger(maxUserEdited) || maxUserEdited < 1 || maxUserEdited > AGUI_LIMITS.maxUserEditedPaths) {
    throw new AguiError('invalid_input', `maxUserEditedPaths must be an integer in 1..${AGUI_LIMITS.maxUserEditedPaths}.`);
  }

  const now = options.now === undefined ? () => Date.now() : options.now;
  if (typeof now !== 'function') {
    throw new AguiError('invalid_input', 'now option must be a function.');
  }

  /** @type {Map<string, Map<string, MutableSurfaceEntry>>} */
  const threads = new Map();
  let totalEntries = 0;
  let touchSeq = 0;

  /**
   * @param {string} threadId
   * @param {string} surfaceId
   * @returns {MutableSurfaceEntry | null}
   */
  function findEntry(threadId, surfaceId) {
    const bySurface = threads.get(threadId);
    if (!bySurface) return null;
    return bySurface.get(surfaceId) ?? null;
  }

  /**
   * @param {string} threadId
   * @param {string} surfaceId
   * @returns {boolean}
   */
  function deleteEntry(threadId, surfaceId) {
    const bySurface = threads.get(threadId);
    if (!bySurface || !bySurface.delete(surfaceId)) return false;
    totalEntries -= 1;
    if (bySurface.size === 0) threads.delete(threadId);
    return true;
  }

  /**
   * Evict the least-recently-used non-active entry when at capacity.
   * Never evicts an entry with an active run.
   */
  function evictOneIdleEntryOrThrow() {
    /** @type {MutableSurfaceEntry | null} */
    let victim = null;
    for (const bySurface of threads.values()) {
      for (const candidate of bySurface.values()) {
        if (candidate.activeRun !== null) continue;
        if (victim === null || candidate.lastTouchedSeq < victim.lastTouchedSeq) {
          victim = candidate;
        }
      }
    }
    if (victim === null) {
      throw new AguiError(
        'capacity',
        `Surface store reached maxSurfacesPerStore (${maxSurfaces}) with all entries running.`,
      );
    }
    deleteEntry(victim.threadId, victim.surfaceId);
  }

  /**
   * @param {string} threadId
   * @param {string} surfaceId
   * @returns {MutableSurfaceEntry}
   */
  function createFreshEntry(threadId, surfaceId) {
    if (totalEntries >= maxSurfaces) {
      evictOneIdleEntryOrThrow();
    }
    let bySurface = threads.get(threadId);
    if (!bySurface) {
      bySurface = new Map();
      threads.set(threadId, bySurface);
    }
    touchSeq += 1;
    /** @type {MutableSurfaceEntry} */
    const entry = {
      threadId,
      surfaceId,
      pack: null,
      appId: null,
      appRevision: null,
      activeRun: null,
      lastRun: null,
      latestSnapshot: null,
      appliedOperationCount: 0,
      rawState: null,
      surface: null,
      agentDataModel: {},
      dataModel: {},
      userEditedPaths: new Map(),
      lastTouchedSeq: touchSeq,
    };
    bySurface.set(surfaceId, entry);
    totalEntries += 1;
    return entry;
  }

  /**
   * Produce a deeply frozen read-only snapshot of an internal entry.
   * @param {MutableSurfaceEntry} entry
   */
  function freezeView(entry) {
    /** @type {Record<string, unknown>} */
    const userEditedValues = {};
    /** @type {string[]} */
    const userEditedPaths = [];
    for (const [ptr, val] of entry.userEditedPaths.entries()) {
      userEditedPaths.push(ptr);
      if (val !== USER_DELETED_SENTINEL) {
        userEditedValues[ptr] = cloneSafeJson(val);
      }
    }
    return deepFreeze({
      threadId: entry.threadId,
      surfaceId: entry.surfaceId,
      pack: entry.pack,
      appId: entry.appId,
      appRevision: entry.appRevision,
      activeRun: entry.activeRun ? cloneSafeJson(entry.activeRun) : null,
      lastRun: entry.lastRun ? cloneSafeJson(entry.lastRun) : null,
      latestSnapshot: entry.latestSnapshot,
      appliedOperationCount: entry.appliedOperationCount,
      surface: entry.surface,
      dataModel: cloneSafeJson(entry.dataModel),
      userEditedPaths,
      userEditedValues,
    });
  }

  /**
   * Start a new run for `(threadId, surfaceId)`. Refuses with `AguiError('run_busy')`
   * if an active run is already in progress on that surface. Enforces `maxSurfacesPerStore`
   * without evicting any active run.
   * @param {{
   *   threadId: string,
   *   surfaceId: string,
   *   runId: string,
   *   messageId?: string,
   *   pack?: string,
   *   appId?: string,
   *   appRevision?: string,
   *   userEditedValues?: Record<string, unknown> | Map<string, unknown>,
   *   userEditedPaths?: readonly string[],
   * }} params
   */
  function startRun(params) {
    if (!isPlainObject(params)) {
      throw new AguiError('invalid_input', 'startRun params must be a plain object.');
    }
    assertClosedKeys(params, [
      'threadId',
      'surfaceId',
      'runId',
      'messageId',
      'pack',
      'appId',
      'appRevision',
      'userEditedValues',
      'userEditedPaths',
    ], { label: 'startRun params' });

    const threadId = checkId(params.threadId, 'threadId');
    const surfaceId = checkId(params.surfaceId, 'surfaceId');
    const runId = checkId(params.runId, 'runId');
    const messageId = params.messageId === undefined ? undefined : checkId(params.messageId, 'messageId');
    const pack = params.pack === undefined ? undefined : checkId(params.pack, 'pack');
    const appId = params.appId === undefined ? undefined : checkId(params.appId, 'appId');
    const appRevision = params.appRevision === undefined ? undefined : checkId(params.appRevision, 'appRevision');

    const existing = findEntry(threadId, surfaceId);
    if (existing && existing.activeRun !== null) {
      throw new AguiError(
        'run_busy',
        `Surface "${surfaceId}" in thread "${threadId}" already has active run "${existing.activeRun.runId}".`,
      );
    }

    // Prepare candidate user-edited map and merged model BEFORE creating/mutating any entry.
    // When `params.userEditedPaths` is explicitly supplied (including `[]`), reconcile the
    // protected pointer set to that authoritative list (releasing unlisted locks); when
    // omitted (`undefined`), preserve existing protected pointers.
    const reconcileExplicitPaths = params.userEditedPaths !== undefined;
    const nextUserEdited = reconcileExplicitPaths
      ? new Map()
      : new Map(existing ? existing.userEditedPaths : undefined);
    const baseAgentModel = existing ? existing.agentDataModel : {};
    const priorMergedModel = existing ? existing.dataModel : {};
    /** @type {Set<string>} */
    const explicitUserEditedPointers = new Set();

    if (params.userEditedValues !== undefined) {
      if (params.userEditedValues instanceof Map) {
        for (const [ptr, val] of params.userEditedValues.entries()) {
          explicitUserEditedPointers.add(upsertUserEditedEntry(nextUserEdited, ptr, val, maxUserEdited));
        }
      } else if (isPlainObject(params.userEditedValues)) {
        for (const ptr of Object.getOwnPropertyNames(params.userEditedValues)) {
          assertSafeKey(ptr);
          explicitUserEditedPointers.add(
            upsertUserEditedEntry(nextUserEdited, ptr, params.userEditedValues[ptr], maxUserEdited),
          );
        }
      } else {
        throw new AguiError('invalid_input', 'userEditedValues must be a plain object or Map.');
      }
    }

    const snapshotSourceModel = params.userEditedValues !== undefined
      ? mergeAgentAndUserEdits(priorMergedModel, nextUserEdited)
      : priorMergedModel;

    if (reconcileExplicitPaths) {
      if (!Array.isArray(params.userEditedPaths)) {
        throw new AguiError('invalid_input', 'userEditedPaths must be an array.');
      }
      if (params.userEditedPaths.length > maxUserEdited) {
        throw new AguiError('capacity', `userEditedPaths exceeds limit of ${maxUserEdited}.`);
      }
      for (const rawPtr of params.userEditedPaths) {
        const { pointer, segments } = normalizePointer(rawPtr);
        if (nextUserEdited.has(pointer)) continue;
        let coveredByAncestor = false;
        for (const existingPtr of nextUserEdited.keys()) {
          if (isStrictAncestorSegments(parsePointer(existingPtr), segments)) {
            coveredByAncestor = true;
            break;
          }
        }
        if (coveredByAncestor) continue;

        const currentVal = getPointer(snapshotSourceModel, pointer);

        /** @type {Array<[string, unknown]>} */
        const preservedExplicitDescendants = [];
        for (const [existingPtr, existingVal] of nextUserEdited.entries()) {
          if (
            explicitUserEditedPointers.has(existingPtr)
            && isStrictAncestorSegments(segments, parsePointer(existingPtr))
          ) {
            preservedExplicitDescendants.push([existingPtr, existingVal]);
          }
        }

        upsertUserEditedEntry(nextUserEdited, pointer, currentVal, maxUserEdited);
        for (const [descPtr, descVal] of preservedExplicitDescendants) {
          nextUserEdited.set(descPtr, descVal);
        }
        if (nextUserEdited.size > maxUserEdited) {
          throw new AguiError('capacity', `Surface exceeds maxUserEditedPaths (${maxUserEdited}).`);
        }
      }
    }

    const nextDataModel = (reconcileExplicitPaths || params.userEditedValues !== undefined)
      ? mergeAgentAndUserEdits(baseAgentModel, nextUserEdited)
      : priorMergedModel;

    const entry = existing ?? createFreshEntry(threadId, surfaceId);
    if (pack !== undefined) entry.pack = pack;
    if (appId !== undefined) entry.appId = appId;
    if (appRevision !== undefined) entry.appRevision = appRevision;
    entry.userEditedPaths = nextUserEdited;
    entry.dataModel = nextDataModel;
    entry.activeRun = {
      runId,
      status: 'running',
      startedAt: now(),
      ...(messageId !== undefined ? { messageId } : {}),
    };
    touchSeq += 1;
    entry.lastTouchedSeq = touchSeq;
    return freezeView(entry);
  }

  /**
   * Mark a JSON Pointer on `(threadId, surfaceId)` as user-edited and update
   * the effective `dataModel`. Protected values survive future agent snapshots.
   * @param {{ threadId: string, surfaceId: string, pointer: string, value: unknown }} params
   */
  function markUserEdited(params) {
    if (!isPlainObject(params)) {
      throw new AguiError('invalid_input', 'markUserEdited params must be a plain object.');
    }
    assertClosedKeys(params, ['threadId', 'surfaceId', 'pointer', 'value'], {
      label: 'markUserEdited params',
    });
    const threadId = checkId(params.threadId, 'threadId');
    const surfaceId = checkId(params.surfaceId, 'surfaceId');

    const existing = findEntry(threadId, surfaceId);
    const nextUserEdited = new Map(existing ? existing.userEditedPaths : undefined);
    upsertUserEditedEntry(nextUserEdited, params.pointer, params.value, maxUserEdited);
    const nextDataModel = mergeAgentAndUserEdits(existing ? existing.agentDataModel : {}, nextUserEdited);

    const entry = existing ?? createFreshEntry(threadId, surfaceId);
    entry.userEditedPaths = nextUserEdited;
    entry.dataModel = nextDataModel;
    touchSeq += 1;
    entry.lastTouchedSeq = touchSeq;
    return freezeView(entry);
  }

  /**
   * Clear protected user-edited pointers (all pointers when `pointers` is omitted,
   * or only the listed pointers) and recompute the effective `dataModel`.
   * @param {{ threadId: string, surfaceId: string, pointers?: readonly string[] }} params
   */
  function clearUserEdited(params) {
    if (!isPlainObject(params)) {
      throw new AguiError('invalid_input', 'clearUserEdited params must be a plain object.');
    }
    assertClosedKeys(params, ['threadId', 'surfaceId', 'pointers'], {
      label: 'clearUserEdited params',
    });
    const threadId = checkId(params.threadId, 'threadId');
    const surfaceId = checkId(params.surfaceId, 'surfaceId');

    /** @type {string[] | null} */
    let canonicalPointers = null;
    if (params.pointers !== undefined) {
      if (!Array.isArray(params.pointers)) {
        throw new AguiError('invalid_input', 'clearUserEdited.pointers must be an array.');
      }
      canonicalPointers = params.pointers.map((rawPtr) => normalizePointer(rawPtr).pointer);
    }

    const entry = findEntry(threadId, surfaceId);
    if (!entry) return null;

    if (canonicalPointers === null) {
      entry.userEditedPaths.clear();
    } else {
      for (const ptr of canonicalPointers) {
        entry.userEditedPaths.delete(ptr);
      }
    }
    entry.dataModel = mergeAgentAndUserEdits(entry.agentDataModel, entry.userEditedPaths);
    touchSeq += 1;
    entry.lastTouchedSeq = touchSeq;
    return freezeView(entry);
  }

  /**
   * Apply a cumulative `ACTIVITY_SNAPSHOT` (`activityType: 'a2ui-surface'`) onto
   * `(threadId, surfaceId)`. Applies ONLY new operations beyond `appliedOperationCount`
   * (or resets cleanly on a fresh `createSurface` stream) while preserving every
   * protected pointer in `userEditedPaths` across direct, ancestor, and descendant updates.
   *
   * @param {{
   *   threadId: string,
   *   surfaceId: string,
   *   runId?: string,
   *   snapshot: unknown,
   *   registry?: import('./a2ui.mjs').A2uiRegistry,
   *   allowPartialDegradation?: boolean,
   *   allowIncomplete?: boolean,
   * }} params
   */
  function applySnapshot(params) {
    if (!isPlainObject(params)) {
      throw new AguiError('invalid_input', 'applySnapshot params must be a plain object.');
    }
    assertClosedKeys(params, [
      'threadId',
      'surfaceId',
      'runId',
      'snapshot',
      'registry',
      'allowPartialDegradation',
      'allowIncomplete',
    ], { label: 'applySnapshot params' });

    const threadId = checkId(params.threadId, 'threadId');
    const surfaceId = checkId(params.surfaceId, 'surfaceId');
    const runId = params.runId === undefined ? undefined : checkId(params.runId, 'runId');
    const allowPartialDegradation = params.allowPartialDegradation ?? true;
    const allowIncomplete = params.allowIncomplete ?? false;

    const existing = findEntry(threadId, surfaceId);
    if (runId !== undefined) {
      if (!existing || existing.activeRun === null) {
        throw new AguiError('run_not_active', `No active run for surface "${surfaceId}" in thread "${threadId}".`);
      }
      if (existing.activeRun.runId !== runId) {
        throw new AguiError('unknown_run', `Run "${runId}" does not match active run "${existing.activeRun.runId}".`);
      }
    }

    const validated = validateAguiEvent(params.snapshot, {
      registry: params.registry,
      allowPartialDegradation,
      allowIncomplete,
    });
    if (validated.type !== AGUI_EVENT_TYPES.ACTIVITY_SNAPSHOT) {
      throw new AguiError('unsupported_event', `applySnapshot requires ACTIVITY_SNAPSHOT, got "${validated.type}".`);
    }

    const snapshotEvent = /** @type {{
      type: 'ACTIVITY_SNAPSHOT',
      messageId: string,
      activityType: 'a2ui-surface',
      content: { a2ui_operations: readonly unknown[] },
      replace: true,
      timestamp?: number,
    }} */ (validated);
    const operations = snapshotEvent.content.a2ui_operations;
    if (operations.length > maxOps) {
      throw new AguiError('invalid_a2ui_operation', `Snapshot exceeds maxOperationsPerSurface (${maxOps}).`);
    }

    // Enforce strict surface isolation: every operation in this snapshot must target `surfaceId`.
    for (const op of operations) {
      const targetSid = extractA2uiOperationSurfaceId(op);
      if (targetSid !== surfaceId) {
        throw new AguiError(
          'invalid_a2ui_operation',
          `Snapshot operation targets foreign surfaceId "${String(targetSid)}" instead of "${surfaceId}".`,
        );
      }
    }

    const prevCount = existing ? existing.appliedOperationCount : 0;
    const prevSnapshot = existing ? existing.latestSnapshot : null;
    const prevOps = prevSnapshot && prevSnapshot.type === AGUI_EVENT_TYPES.ACTIVITY_SNAPSHOT
      ? /** @type {{ content: { a2ui_operations: readonly unknown[] }, messageId: string }} */ (prevSnapshot).content.a2ui_operations
      : [];
    const prevMessageId = prevSnapshot && prevSnapshot.type === AGUI_EVENT_TYPES.ACTIVITY_SNAPSHOT
      ? /** @type {{ messageId: string }} */ (prevSnapshot).messageId
      : null;

    let prefixMatchesPrev = operations.length >= prevCount;
    if (prefixMatchesPrev) {
      for (let i = 0; i < prevCount; i += 1) {
        if (!deepEqualJson(operations[i], prevOps[i])) {
          prefixMatchesPrev = false;
          break;
        }
      }
    }

    let isStalePrefixReplay = false;
    if (!prefixMatchesPrev && operations.length < prevCount && snapshotEvent.messageId === prevMessageId) {
      isStalePrefixReplay = true;
      for (let i = 0; i < operations.length; i += 1) {
        if (!deepEqualJson(operations[i], prevOps[i])) {
          isStalePrefixReplay = false;
          break;
        }
      }
    }

    if (isStalePrefixReplay) {
      const entry = /** @type {MutableSurfaceEntry} */ (existing);
      touchSeq += 1;
      entry.lastTouchedSeq = touchSeq;
      return Object.freeze({
        newOperations: Object.freeze([]),
        appliedCount: 0,
        entry: freezeView(entry),
      });
    }

    /** @type {readonly unknown[]} */
    let newOperations;
    /** @type {import('./a2ui.mjs').A2uiMessageParseResult | null} */
    let baseRawState;
    if (prefixMatchesPrev) {
      newOperations = operations.slice(prevCount);
      baseRawState = existing ? existing.rawState : null;
    } else if (isCreateSurfaceOp(operations[0])) {
      // Explicit new createSurface reset stream.
      newOperations = operations.slice();
      baseRawState = null;
    } else {
      throw new AguiError(
        'invalid_a2ui_operation',
        'Snapshot operations diverged from previously applied operations without a createSurface reset.',
      );
    }

    // Exact cumulative replay (0 new operations) is strictly idempotent.
    if (newOperations.length === 0 && existing) {
      existing.latestSnapshot = snapshotEvent;
      touchSeq += 1;
      existing.lastTouchedSeq = touchSeq;
      return Object.freeze({
        newOperations: Object.freeze([]),
        appliedCount: 0,
        entry: freezeView(existing),
      });
    }

    /** @type {import('./a2ui.mjs').A2uiMessageParseResult} */
    let nextRawState;
    try {
      nextRawState = applyA2uiOperations(baseRawState, newOperations, {
        registry: params.registry,
        allowPartialDegradation,
        allowIncomplete,
        maxPayloadBytes: AGUI_LIMITS.maxPayloadBytes,
        maxStringBytes: AGUI_LIMITS.maxPayloadBytes,
      });
    } catch (err) {
      throw mapA2uiError(err, 'invalid_a2ui_operation');
    }

    const nextRawEntry = Object.hasOwn(nextRawState.rawSurfacesById, surfaceId)
      ? nextRawState.rawSurfacesById[surfaceId]
      : undefined;
    const nextSurface = Object.hasOwn(nextRawState.surfacesById, surfaceId)
      ? nextRawState.surfacesById[surfaceId]
      : null;
    const nextAgentDataModel = nextRawEntry
      ? /** @type {Record<string, unknown>} */ (cloneSafeJson(nextRawEntry.dataModel))
      : {};
    const nextDataModel = mergeAgentAndUserEdits(
      nextAgentDataModel,
      existing ? existing.userEditedPaths : new Map(),
    );

    const entry = existing ?? createFreshEntry(threadId, surfaceId);
    entry.latestSnapshot = snapshotEvent;
    entry.appliedOperationCount = operations.length;
    entry.rawState = nextRawState;
    entry.surface = nextSurface;
    entry.agentDataModel = nextAgentDataModel;
    entry.dataModel = nextDataModel;
    touchSeq += 1;
    entry.lastTouchedSeq = touchSeq;

    return Object.freeze({
      newOperations: deepFreeze(/** @type {unknown[]} */ (cloneSafeJson(newOperations))),
      appliedCount: newOperations.length,
      entry: freezeView(entry),
    });
  }

  /**
   * Finish the active run on `(threadId, surfaceId)` cleanly, preserving
   * `latestSnapshot`, `surface`, `dataModel`, and `userEditedPaths`.
   * @param {{ threadId: string, surfaceId: string, runId: string, result?: unknown }} params
   */
  function finishRun(params) {
    if (!isPlainObject(params)) {
      throw new AguiError('invalid_input', 'finishRun params must be a plain object.');
    }
    assertClosedKeys(params, ['threadId', 'surfaceId', 'runId', 'result'], {
      label: 'finishRun params',
    });
    const threadId = checkId(params.threadId, 'threadId');
    const surfaceId = checkId(params.surfaceId, 'surfaceId');
    const runId = checkId(params.runId, 'runId');
    let clonedResult;
    if (params.result !== undefined) {
      assertWithinBytes(params.result, AGUI_LIMITS.maxPayloadBytes, 'finishRun.result');
      clonedResult = cloneSafeJson(params.result);
    }

    const entry = findEntry(threadId, surfaceId);
    if (!entry) {
      throw new AguiError('surface_not_found', `Surface "${surfaceId}" in thread "${threadId}" was not found.`);
    }
    if (entry.activeRun === null) {
      throw new AguiError('run_not_active', `No active run for surface "${surfaceId}" in thread "${threadId}".`);
    }
    if (entry.activeRun.runId !== runId) {
      throw new AguiError('unknown_run', `Run "${runId}" does not match active run "${entry.activeRun.runId}".`);
    }

    const prev = entry.activeRun;
    entry.activeRun = null;
    entry.lastRun = {
      runId,
      status: 'finished',
      startedAt: prev.startedAt,
      endedAt: now(),
      ...(clonedResult !== undefined ? { result: clonedResult } : {}),
    };
    touchSeq += 1;
    entry.lastTouchedSeq = touchSeq;
    return freezeView(entry);
  }

  /**
   * Terminate the active run on `(threadId, surfaceId)` with an error outcome,
   * preserving any prior valid `latestSnapshot`, `surface`, and `dataModel`.
   * @param {{ threadId: string, surfaceId: string, runId: string, message: string, code?: string }} params
   */
  function failRun(params) {
    if (!isPlainObject(params)) {
      throw new AguiError('invalid_input', 'failRun params must be a plain object.');
    }
    assertClosedKeys(params, ['threadId', 'surfaceId', 'runId', 'message', 'code'], {
      label: 'failRun params',
    });
    const threadId = checkId(params.threadId, 'threadId');
    const surfaceId = checkId(params.surfaceId, 'surfaceId');
    const runId = checkId(params.runId, 'runId');
    const message = checkText(params.message, 'failRun.message', {
      allowEmpty: false,
      allowMultiline: true,
      maxBytes: AGUI_LIMITS.maxStringBytes,
    });
    const code = params.code === undefined ? undefined : checkId(params.code, 'failRun.code', 64);

    const entry = findEntry(threadId, surfaceId);
    if (!entry) {
      throw new AguiError('surface_not_found', `Surface "${surfaceId}" in thread "${threadId}" was not found.`);
    }
    if (entry.activeRun === null) {
      throw new AguiError('run_not_active', `No active run for surface "${surfaceId}" in thread "${threadId}".`);
    }
    if (entry.activeRun.runId !== runId) {
      throw new AguiError('unknown_run', `Run "${runId}" does not match active run "${entry.activeRun.runId}".`);
    }

    const prev = entry.activeRun;
    entry.activeRun = null;
    entry.lastRun = {
      runId,
      status: 'error',
      startedAt: prev.startedAt,
      endedAt: now(),
      error: {
        ...(code !== undefined ? { code } : {}),
        message,
      },
    };
    touchSeq += 1;
    entry.lastTouchedSeq = touchSeq;
    return freezeView(entry);
  }

  /**
   * Read a deeply frozen view of `(threadId, surfaceId)`, or `null` if absent.
   * @param {string} threadId
   * @param {string} surfaceId
   */
  function getEntry(threadId, surfaceId) {
    const validThreadId = checkId(threadId, 'threadId');
    const validSurfaceId = checkId(surfaceId, 'surfaceId');
    const entry = findEntry(validThreadId, validSurfaceId);
    return entry ? freezeView(entry) : null;
  }

  /**
   * Read the deeply frozen materialized raw surface state for `(threadId, surfaceId)`,
   * or `null` if no surface has been materialized yet. Enables turn-boundary
   * `createSurface` compaction without adding internal raw state to public views.
   * @param {string} threadId
   * @param {string} surfaceId
   * @returns {Readonly<import('./a2ui.mjs').A2uiRawSurfaceState> | null}
   */
  function getRawSurface(threadId, surfaceId) {
    const validThreadId = checkId(threadId, 'threadId');
    const validSurfaceId = checkId(surfaceId, 'surfaceId');
    const entry = findEntry(validThreadId, validSurfaceId);
    if (!entry?.rawState || !Object.hasOwn(entry.rawState.rawSurfacesById, validSurfaceId)) {
      return null;
    }
    return entry.rawState.rawSurfacesById[validSurfaceId];
  }

  /**
   * List deeply frozen views of stored entries in deterministic `(threadId, surfaceId)` order.
   * @param {{ threadId?: string, pack?: string, appId?: string }} [filter]
   */
  function listEntries(filter) {
    /** @type {string | undefined} */
    let filterThreadId;
    /** @type {string | undefined} */
    let filterPack;
    /** @type {string | undefined} */
    let filterAppId;
    if (filter !== undefined) {
      if (!isPlainObject(filter)) {
        throw new AguiError('invalid_input', 'listEntries filter must be a plain object.');
      }
      assertClosedKeys(filter, ['threadId', 'pack', 'appId'], { label: 'listEntries filter' });
      if (filter.threadId !== undefined) filterThreadId = checkId(filter.threadId, 'filter.threadId');
      if (filter.pack !== undefined) filterPack = checkId(filter.pack, 'filter.pack');
      if (filter.appId !== undefined) filterAppId = checkId(filter.appId, 'filter.appId');
    }

    /** @type {MutableSurfaceEntry[]} */
    const matched = [];
    for (const [tid, bySurface] of threads.entries()) {
      if (filterThreadId !== undefined && tid !== filterThreadId) continue;
      for (const entry of bySurface.values()) {
        if (filterPack !== undefined && entry.pack !== filterPack) continue;
        if (filterAppId !== undefined && entry.appId !== filterAppId) continue;
        matched.push(entry);
      }
    }
    matched.sort((a, b) => compareCodePoints(a.threadId, b.threadId) || compareCodePoints(a.surfaceId, b.surfaceId));
    return Object.freeze(matched.map(freezeView));
  }

  /**
   * Evict every `(threadId, surfaceId)` entry associated with `(pack, appId)`.
   * @param {{ pack: string, appId: string }} params
   * @returns {number}
   */
  function clearByApp(params) {
    if (!isPlainObject(params)) {
      throw new AguiError('invalid_input', 'clearByApp params must be a plain object.');
    }
    assertClosedKeys(params, ['pack', 'appId'], { label: 'clearByApp params' });
    const pack = checkId(params.pack, 'pack');
    const appId = checkId(params.appId, 'appId');
    let removed = 0;
    for (const [tid, bySurface] of [...threads.entries()]) {
      for (const [sid, entry] of [...bySurface.entries()]) {
        if (entry.pack === pack && entry.appId === appId) {
          if (deleteEntry(tid, sid)) removed += 1;
        }
      }
    }
    return removed;
  }

  /**
   * Evict entries for `(pack, appId)` whose stored `appRevision` differs from `currentRevision`.
   * @param {{ pack: string, appId: string, currentRevision: string }} params
   * @returns {number}
   */
  function clearStaleAppRevision(params) {
    if (!isPlainObject(params)) {
      throw new AguiError('invalid_input', 'clearStaleAppRevision params must be a plain object.');
    }
    assertClosedKeys(params, ['pack', 'appId', 'currentRevision'], { label: 'clearStaleAppRevision params' });
    const pack = checkId(params.pack, 'pack');
    const appId = checkId(params.appId, 'appId');
    const currentRevision = checkId(params.currentRevision, 'currentRevision');
    let removed = 0;
    for (const [tid, bySurface] of [...threads.entries()]) {
      for (const [sid, entry] of [...bySurface.entries()]) {
        if (entry.pack === pack && entry.appId === appId && entry.appRevision !== currentRevision) {
          if (deleteEntry(tid, sid)) removed += 1;
        }
      }
    }
    return removed;
  }

  /**
   * Evict every entry in the store (on session end, workspace change, or dispose).
   * @returns {number}
   */
  function clearAll() {
    const removed = totalEntries;
    threads.clear();
    totalEntries = 0;
    return removed;
  }

  return Object.freeze({
    startRun,
    markUserEdited,
    clearUserEdited,
    applySnapshot,
    finishRun,
    failRun,
    getEntry,
    getRawSurface,
    listEntries,
    clearByApp,
    clearStaleAppRevision,
    clearAll,
  });
}
