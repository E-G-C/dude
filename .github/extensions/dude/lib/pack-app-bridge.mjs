// @ts-check
/**
 * Pure, dependency-free browser + Node ESM typed postMessage bridge contract
 * for sandboxed Dude pack mini-apps.
 *
 * Intentionally contains ZERO `node:*` imports and ZERO `Buffer` calls so the
 * exact same module runs inside Node tests, the Canvas host, and sandboxed
 * mini-app iframes served from `GET /pack-app-bridge/bridge.mjs`.
 */

export const BRIDGE_PROTOCOL = 'dude-pack-app';
export const BRIDGE_PROTOCOL_VERSION = 1;

export const BRIDGE_LIMITS = Object.freeze({
  maxEnvelopeBytes: 327_680,
  maxOutputBytes: 262_144,
  maxInputTextBytes: 8_192,
  maxDropFileBytes: 262_144,
  maxDropFiles: 4,
  maxResultBytes: 262_144,
  maxErrorMessageLength: 512,
  maxFilenameLength: 128,
  maxThemeTokens: 64,
  maxDepth: 12,
});

const UTF8_ENCODER = new TextEncoder();

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const REQUEST_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const SLUG_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const PACK_NAME_RE = /^[a-z][a-z0-9-]*[a-z0-9]$/;
const ROUTE_NAME_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const SHA256_REVISION_RE = /^sha256:[a-f0-9]{64}$/;
const ERROR_CODE_RE = /^[a-z][a-z0-9_.-]{0,63}$/;
const HTTP_ORIGIN_RE = /^https?:\/\/(?:\[[0-9a-fA-F:]+\]|[A-Za-z0-9.-]+)(?::\d{1,5})?$/;
const CSS_VAR_RE = /^--[a-z][a-z0-9-]{0,63}$/;
const UNSAFE_CSS_VALUE_RE = /url\s*\(|expression\s*\(|javascript:|[;{}<>]/i;
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const BINARY_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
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
const FORBIDDEN_COMMAND_KEYS = new Set([
  'command',
  'shell',
  'prompt',
  'exec',
  'cwd',
  'env',
  'argv',
  'args',
]);

const APP_TO_HOST_TYPES = new Set(['ready', 'invoke', 'output']);
const HOST_TO_APP_TYPES = new Set(['init', 'result', 'error', 'theme']);
const OUTPUT_INTENTS = new Set(['copy', 'download']);
const OUTPUT_MIME_ALLOWLIST = new Set([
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
const CAPABILITY_OUTPUT_ALLOWLIST = new Set(['copy', 'diff', 'download']);
const APPEARANCE_VALUES = new Set(['light', 'dark', 'system']);
const RESULT_STATUS_VALUES = new Set([
  'sent',
  'blocked_by_pending',
  'busy',
  'unavailable',
  'uncertain',
  'ok',
]);

const READY_KEYS = new Set(['protocol', 'version', 'channel', 'type']);
const INVOKE_ENVELOPE_KEYS = new Set(['protocol', 'version', 'channel', 'type', 'requestId', 'payload']);
const INVOKE_PAYLOAD_KEYS = new Set(['route', 'mode', 'input', 'files']);
const DROPPED_FILE_KEYS = new Set(['name', 'mimeType', 'content']);
const ROUTE_KEYS = new Set(['kind', 'name']);

const OUTPUT_ENVELOPE_REQUIRED = new Set(['protocol', 'version', 'channel', 'type', 'payload']);
const OUTPUT_ENVELOPE_ALLOWED = new Set(['protocol', 'version', 'channel', 'type', 'requestId', 'payload']);
const OUTPUT_COPY_KEYS = new Set(['intent', 'content', 'mimeType']);
const OUTPUT_DOWNLOAD_REQUIRED = new Set(['intent', 'content', 'filename']);
const OUTPUT_DOWNLOAD_ALLOWED = new Set(['intent', 'content', 'filename', 'mimeType']);

const INIT_ENVELOPE_KEYS = new Set(['protocol', 'version', 'channel', 'type', 'payload']);
const INIT_PAYLOAD_REQUIRED = new Set(['app']);
const INIT_PAYLOAD_ALLOWED = new Set(['app', 'theme']);
const INIT_APP_REQUIRED = new Set(['id', 'pack', 'name', 'revision', 'routes', 'capabilities']);
const INIT_APP_ALLOWED = new Set(['id', 'pack', 'name', 'revision', 'routes', 'capabilities', 'modes']);
const INIT_CAPABILITIES_REQUIRED = new Set(['invokeRoutes', 'output']);
const INIT_CAPABILITIES_ALLOWED = new Set(['invokeRoutes', 'output', 'fileDrop']);
const INIT_FILE_DROP_REQUIRED = new Set(['extensions', 'mimeTypes']);
const INIT_FILE_DROP_ALLOWED = new Set(['extensions', 'mimeTypes', 'maxBytes', 'maxFiles']);
const INIT_MODE_KEYS = new Set(['id', 'label', 'description']);

const THEME_ENVELOPE_KEYS = new Set(['protocol', 'version', 'channel', 'type', 'payload']);
const THEME_PAYLOAD_REQUIRED = new Set(['appearance']);
const THEME_PAYLOAD_ALLOWED = new Set(['appearance', 'theme', 'tokens']);

const RESULT_ENVELOPE_KEYS = new Set(['protocol', 'version', 'channel', 'type', 'requestId', 'payload']);
const RESULT_PAYLOAD_REQUIRED = new Set(['status']);
const RESULT_PAYLOAD_ALLOWED = new Set(['status', 'receiptId', 'applied', 'message', 'data']);

const ERROR_ENVELOPE_REQUIRED = new Set(['protocol', 'version', 'channel', 'type', 'payload']);
const ERROR_ENVELOPE_ALLOWED = new Set(['protocol', 'version', 'channel', 'type', 'requestId', 'payload']);
const ERROR_PAYLOAD_KEYS = new Set(['code', 'message']);

/**
 * Typed bridge error carrying a machine-readable `.code`.
 */
export class PackAppBridgeError extends Error {
  /**
   * @param {string} code
   * @param {string} [message]
   */
  constructor(code, message = code) {
    super(message);
    this.name = 'PackAppBridgeError';
    this.code = code;
  }
}

/**
 * @typedef {{ ok: true, message: Record<string, any> } | { ok: false, code: string, error: string }} BridgeValidationResult
 */

/**
 * @param {string} code
 * @param {string} error
 * @returns {{ ok: false, code: string, error: string }}
 */
function fail(code, error) {
  return { ok: false, code, error };
}

/**
 * @param {string} value
 * @returns {number}
 */
function utf8ByteLength(value) {
  return UTF8_ENCODER.encode(value).length;
}

/**
 * Detect lone UTF-16 surrogates that cannot encode as valid UTF-8.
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
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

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
 * @param {unknown} value
 * @returns {boolean}
 */
function isUuidV4(value) {
  return typeof value === 'string' && UUID_V4_RE.test(value);
}

/**
 * Recursively verify an untrusted value contains only JSON-safe plain data,
 * zero prototype-pollution keys, zero forbidden path/command keys, valid UTF-8
 * strings, bounded nesting depth, and a bounded rough character budget before
 * running `JSON.stringify`.
 * @param {unknown} value
 * @param {{ depth: number, chars: number, seen: Set<object> }} state
 * @returns {{ ok: true } | { ok: false, code: string, error: string }}
 */
function inspectSafeTree(value, state) {
  if (value === null || value === undefined) {
    state.chars += 1;
    if (state.chars > BRIDGE_LIMITS.maxEnvelopeBytes) {
      return fail('payload_too_large', `bridge envelope exceeds ${BRIDGE_LIMITS.maxEnvelopeBytes} bytes`);
    }
    return { ok: true };
  }
  const t = typeof value;
  if (t === 'boolean') {
    state.chars += 4;
    if (state.chars > BRIDGE_LIMITS.maxEnvelopeBytes) {
      return fail('payload_too_large', `bridge envelope exceeds ${BRIDGE_LIMITS.maxEnvelopeBytes} bytes`);
    }
    return { ok: true };
  }
  if (t === 'number') {
    if (!Number.isFinite(value)) return fail('invalid_payload', 'numeric fields must be finite');
    state.chars += 1;
    if (state.chars > BRIDGE_LIMITS.maxEnvelopeBytes) {
      return fail('payload_too_large', `bridge envelope exceeds ${BRIDGE_LIMITS.maxEnvelopeBytes} bytes`);
    }
    return { ok: true };
  }
  if (t === 'string') {
    if (hasLoneSurrogate(value)) return fail('invalid_utf8', 'strings must be valid UTF-8');
    state.chars += value.length;
    if (state.chars > BRIDGE_LIMITS.maxEnvelopeBytes) {
      return fail('payload_too_large', `bridge envelope exceeds ${BRIDGE_LIMITS.maxEnvelopeBytes} bytes`);
    }
    return { ok: true };
  }
  if (t !== 'object') {
    return fail('invalid_payload', `unsupported value type '${t}' in bridge message`);
  }
  if (state.depth > BRIDGE_LIMITS.maxDepth) {
    return fail('invalid_payload', `bridge message exceeds max nesting depth of ${BRIDGE_LIMITS.maxDepth}`);
  }
  const obj = /** @type {object} */ (value);
  if (state.seen.has(obj)) {
    return fail('invalid_payload', 'bridge message must not contain circular references');
  }
  state.seen.add(obj);
  try {
    if (Array.isArray(value)) {
      state.chars += 2;
      if (state.chars > BRIDGE_LIMITS.maxEnvelopeBytes) {
        return fail('payload_too_large', `bridge envelope exceeds ${BRIDGE_LIMITS.maxEnvelopeBytes} bytes`);
      }
      state.depth += 1;
      for (let i = 0; i < value.length; i += 1) {
        const res = inspectSafeTree(value[i], state);
        if (!res.ok) return res;
      }
      state.depth -= 1;
      return { ok: true };
    }
    if (!isPlainObject(value)) {
      return fail('invalid_payload', 'bridge message objects must be plain objects');
    }
    const keys = Object.getOwnPropertyNames(value);
    for (const key of keys) {
      if (FORBIDDEN_PROTO_KEYS.has(key)) {
        return fail('forbidden_key', `bridge message must not contain forbidden key '${key}'`);
      }
      if (FORBIDDEN_PATH_KEYS.has(key)) {
        return fail('external_path_rejected', `bridge message must not supply path field '${key}'`);
      }
      if (FORBIDDEN_COMMAND_KEYS.has(key)) {
        return fail('forbidden_field', `bridge message must not supply forbidden field '${key}'`);
      }
    }
    state.chars += 2;
    state.depth += 1;
    for (const key of keys) {
      state.chars += key.length + 2;
      if (state.chars > BRIDGE_LIMITS.maxEnvelopeBytes) {
        return fail('payload_too_large', `bridge envelope exceeds ${BRIDGE_LIMITS.maxEnvelopeBytes} bytes`);
      }
      const res = inspectSafeTree(value[key], state);
      if (!res.ok) return res;
    }
    state.depth -= 1;
    return { ok: true };
  } finally {
    state.seen.delete(obj);
  }
}

/**
 * Enforce closed object keys (required + allowed).
 * @param {Record<string, unknown>} obj
 * @param {ReadonlySet<string>} required
 * @param {ReadonlySet<string>} allowed
 * @param {string} label
 * @returns {{ ok: true } | { ok: false, code: string, error: string }}
 */
function checkClosedKeys(obj, required, allowed, label) {
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (!allowed.has(key)) {
      return fail('unknown_key', `${label} contains unexpected key '${key}'`);
    }
  }
  for (const key of required) {
    if (!Object.hasOwn(obj, key) || obj[key] === undefined) {
      return fail('invalid_payload', `${label} is missing required key '${key}'`);
    }
  }
  return { ok: true };
}

/**
 * Validate a plain basename without directory separators, traversal, drive
 * letters, leading dots, or control characters.
 * @param {unknown} value
 * @param {string} label
 * @returns {{ ok: true, value: string } | { ok: false, code: string, error: string }}
 */
function validatePlainBasename(value, label) {
  if (typeof value !== 'string' || value.length === 0) {
    return fail('invalid_payload', `${label} must be a non-empty string`);
  }
  if (value.includes('/') || value.includes('\\') || value.includes('..') || value.includes(':')) {
    return fail('external_path_rejected', `${label} must be a plain basename without paths`);
  }
  if (value.length > BRIDGE_LIMITS.maxFilenameLength
    || value.startsWith('.')
    || CONTROL_CHAR_RE.test(value)
    || value.trim() !== value
    || value.trim().length === 0) {
    return fail('invalid_payload', `${label} is not a valid filename`);
  }
  return { ok: true, value };
}

/**
 * Validate a single route object `{ kind: 'skill' | 'agent', name: string }`.
 * @param {unknown} raw
 * @param {string} label
 * @returns {{ ok: true, route: { kind: 'skill' | 'agent', name: string } } | { ok: false, code: string, error: string }}
 */
function validateBridgeRoute(raw, label) {
  if (!isPlainObject(raw)) {
    return fail('invalid_payload', `${label} must be a plain object`);
  }
  const keyCheck = checkClosedKeys(raw, ROUTE_KEYS, ROUTE_KEYS, label);
  if (!keyCheck.ok) return keyCheck;
  if (raw.kind !== 'skill' && raw.kind !== 'agent') {
    return fail('invalid_payload', `${label}.kind must be 'skill' or 'agent'`);
  }
  if (typeof raw.name !== 'string' || raw.name.length < 1 || raw.name.length > 128 || !ROUTE_NAME_RE.test(raw.name)) {
    return fail('invalid_payload', `${label}.name is invalid`);
  }
  return { ok: true, route: { kind: raw.kind, name: raw.name } };
}

/**
 * Validate a theme payload `{ appearance, theme?, tokens? }`.
 * @param {unknown} raw
 * @param {string} label
 * @returns {{ ok: true, theme: Record<string, unknown> } | { ok: false, code: string, error: string }}
 */
function validateThemePayload(raw, label) {
  if (!isPlainObject(raw)) {
    return fail('invalid_payload', `${label} must be a plain object`);
  }
  const keyCheck = checkClosedKeys(raw, THEME_PAYLOAD_REQUIRED, THEME_PAYLOAD_ALLOWED, label);
  if (!keyCheck.ok) return keyCheck;
  if (typeof raw.appearance !== 'string' || !APPEARANCE_VALUES.has(raw.appearance)) {
    return fail('invalid_payload', `${label}.appearance must be 'light', 'dark', or 'system'`);
  }
  /** @type {Record<string, unknown>} */
  const normalized = { appearance: raw.appearance };
  if (Object.hasOwn(raw, 'theme') && raw.theme !== undefined) {
    if (typeof raw.theme !== 'string' || raw.theme.length < 1 || raw.theme.length > 40
      || CONTROL_CHAR_RE.test(raw.theme) || raw.theme.trim().length === 0) {
      return fail('invalid_payload', `${label}.theme must be a non-empty single-line string`);
    }
    normalized.theme = raw.theme;
  }
  if (Object.hasOwn(raw, 'tokens') && raw.tokens !== undefined) {
    if (!isPlainObject(raw.tokens)) {
      return fail('invalid_payload', `${label}.tokens must be a plain object`);
    }
    const tokenKeys = Object.getOwnPropertyNames(raw.tokens);
    if (tokenKeys.length > BRIDGE_LIMITS.maxThemeTokens) {
      return fail('invalid_payload', `${label}.tokens exceeds maximum of ${BRIDGE_LIMITS.maxThemeTokens} entries`);
    }
    /** @type {Record<string, string>} */
    const tokens = {};
    for (const k of tokenKeys) {
      if (!CSS_VAR_RE.test(k)) {
        return fail('invalid_payload', `${label}.tokens contains invalid CSS variable name '${k}'`);
      }
      const v = raw.tokens[k];
      if (typeof v !== 'string' || v.length < 1 || v.length > 128
        || CONTROL_CHAR_RE.test(v) || UNSAFE_CSS_VALUE_RE.test(v)) {
        return fail('invalid_payload', `${label}.tokens['${k}'] contains an unsafe CSS value`);
      }
      tokens[k] = v;
    }
    normalized.tokens = tokens;
  }
  return { ok: true, theme: normalized };
}

/**
 * Shared envelope verification for both directions.
 * @param {unknown} data
 * @param {string | null | undefined} expectedChannel
 * @param {ReadonlySet<string>} allowedTypes
 * @returns {{ ok: true, envelope: Record<string, unknown> } | { ok: false, code: string, error: string }}
 */
function validateEnvelopeBase(data, expectedChannel, allowedTypes) {
  if (!isPlainObject(data)) {
    return fail('invalid_envelope', 'bridge message must be a plain object');
  }
  const treeCheck = inspectSafeTree(data, { depth: 0, chars: 0, seen: new Set() });
  if (!treeCheck.ok) return treeCheck;

  let serialized;
  try {
    serialized = JSON.stringify(data);
  } catch {
    return fail('invalid_envelope', 'bridge message is not JSON-serializable');
  }
  if (utf8ByteLength(serialized) > BRIDGE_LIMITS.maxEnvelopeBytes) {
    return fail('payload_too_large', `bridge envelope exceeds ${BRIDGE_LIMITS.maxEnvelopeBytes} bytes`);
  }

  if (data.protocol !== BRIDGE_PROTOCOL) {
    return fail('invalid_protocol', `bridge protocol must be '${BRIDGE_PROTOCOL}'`);
  }
  if (data.version !== BRIDGE_PROTOCOL_VERSION) {
    return fail('unsupported_version', `bridge version must be ${BRIDGE_PROTOCOL_VERSION}`);
  }
  if (!isUuidV4(data.channel)) {
    return fail('invalid_channel', 'bridge channel must be a valid UUID v4');
  }
  if (expectedChannel !== undefined && expectedChannel !== null) {
    if (!isUuidV4(expectedChannel) || data.channel !== expectedChannel) {
      return fail('channel_mismatch', 'bridge message channel does not match expected launch channel');
    }
  }
  if (typeof data.type !== 'string' || !allowedTypes.has(data.type)) {
    return fail('unknown_type', `unsupported bridge message type '${String(data.type)}'`);
  }
  return { ok: true, envelope: data };
}

/**
 * Validate a sandboxed App -> Canvas Host postMessage envelope.
 * Closed message types: `ready`, `invoke`, `output`.
 * @param {unknown} data
 * @param {string | null | undefined} [expectedChannel]
 * @returns {BridgeValidationResult}
 */
export function validateAppToHostMessage(data, expectedChannel) {
  const base = validateEnvelopeBase(data, expectedChannel, APP_TO_HOST_TYPES);
  if (!base.ok) return base;
  const env = base.envelope;
  const channel = /** @type {string} */ (env.channel);

  if (env.type === 'ready') {
    const keyCheck = checkClosedKeys(env, READY_KEYS, READY_KEYS, 'ready message');
    if (!keyCheck.ok) return keyCheck;
    return {
      ok: true,
      message: deepFreeze({
        protocol: BRIDGE_PROTOCOL,
        version: BRIDGE_PROTOCOL_VERSION,
        channel,
        type: 'ready',
      }),
    };
  }

  if (env.type === 'invoke') {
    const keyCheck = checkClosedKeys(env, INVOKE_ENVELOPE_KEYS, INVOKE_ENVELOPE_KEYS, 'invoke message');
    if (!keyCheck.ok) return keyCheck;
    if (typeof env.requestId !== 'string' || !REQUEST_ID_RE.test(env.requestId)) {
      return fail('invalid_payload', 'invoke requestId must be a valid identifier (1..64 chars)');
    }
    if (!isPlainObject(env.payload)) {
      return fail('invalid_payload', 'invoke payload must be a plain object');
    }
    const payload = env.payload;
    for (const k of Object.getOwnPropertyNames(payload)) {
      if (!INVOKE_PAYLOAD_KEYS.has(k)) {
        return fail('unknown_key', `invoke payload contains unexpected key '${k}'`);
      }
    }

    /** @type {Record<string, unknown>} */
    const normalizedPayload = {};
    if (Object.hasOwn(payload, 'route') && payload.route !== undefined) {
      const routeRes = validateBridgeRoute(payload.route, 'invoke payload.route');
      if (!routeRes.ok) return routeRes;
      normalizedPayload.route = routeRes.route;
    }
    if (Object.hasOwn(payload, 'mode') && payload.mode !== undefined) {
      if (typeof payload.mode !== 'string' || payload.mode.length < 1 || payload.mode.length > 64 || !SLUG_RE.test(payload.mode)) {
        return fail('invalid_payload', 'invoke payload.mode must be a valid mode slug');
      }
      normalizedPayload.mode = payload.mode;
    }
    if (Object.hasOwn(payload, 'input') && payload.input !== undefined) {
      if (typeof payload.input !== 'string') {
        return fail('invalid_payload', 'invoke payload.input must be a string');
      }
      if (BINARY_CONTROL_RE.test(payload.input)) {
        return fail('invalid_payload', 'invoke payload.input must not contain NUL or binary control bytes');
      }
      if (utf8ByteLength(payload.input) > BRIDGE_LIMITS.maxInputTextBytes) {
        return fail('payload_too_large', `invoke payload.input exceeds ${BRIDGE_LIMITS.maxInputTextBytes} bytes`);
      }
      normalizedPayload.input = payload.input;
    }
    if (Object.hasOwn(payload, 'files') && payload.files !== undefined) {
      if (!Array.isArray(payload.files)) {
        return fail('invalid_payload', 'invoke payload.files must be an array');
      }
      if (payload.files.length > BRIDGE_LIMITS.maxDropFiles) {
        return fail('too_many_files', `at most ${BRIDGE_LIMITS.maxDropFiles} dropped files are permitted`);
      }
      /** @type {Array<{ name: string, mimeType: string, content: string }>} */
      const files = [];
      let totalFileBytes = 0;
      for (let i = 0; i < payload.files.length; i += 1) {
        const rawFile = payload.files[i];
        if (!isPlainObject(rawFile)) {
          return fail('invalid_payload', `invoke payload.files[${i}] must be a plain object`);
        }
        const fKeyCheck = checkClosedKeys(rawFile, DROPPED_FILE_KEYS, DROPPED_FILE_KEYS, `invoke payload.files[${i}]`);
        if (!fKeyCheck.ok) return fKeyCheck;
        const nameRes = validatePlainBasename(rawFile.name, `invoke payload.files[${i}].name`);
        if (!nameRes.ok) return nameRes;
        if (typeof rawFile.mimeType !== 'string' || rawFile.mimeType.length < 1 || rawFile.mimeType.length > 128
          || CONTROL_CHAR_RE.test(rawFile.mimeType)) {
          return fail('invalid_payload', `invoke payload.files[${i}].mimeType is invalid`);
        }
        if (typeof rawFile.content !== 'string') {
          return fail('invalid_payload', `invoke payload.files[${i}].content must be a UTF-8 string`);
        }
        if (BINARY_CONTROL_RE.test(rawFile.content)) {
          return fail('binary_content_rejected', `invoke payload.files[${i}].content must not contain NUL or binary control bytes`);
        }
        const byteLen = utf8ByteLength(rawFile.content);
        if (byteLen > BRIDGE_LIMITS.maxDropFileBytes || totalFileBytes + byteLen > BRIDGE_LIMITS.maxDropFileBytes) {
          return fail('payload_too_large', `dropped files exceed maximum size of ${BRIDGE_LIMITS.maxDropFileBytes} bytes`);
        }
        totalFileBytes += byteLen;
        files.push({
          name: nameRes.value,
          mimeType: rawFile.mimeType,
          content: rawFile.content,
        });
      }
      normalizedPayload.files = files;
    }

    return {
      ok: true,
      message: deepFreeze({
        protocol: BRIDGE_PROTOCOL,
        version: BRIDGE_PROTOCOL_VERSION,
        channel,
        type: 'invoke',
        requestId: env.requestId,
        payload: normalizedPayload,
      }),
    };
  }

  // type === 'output' (strictly non-destructive: 'copy' or 'download', <= 256 KiB)
  const keyCheck = checkClosedKeys(env, OUTPUT_ENVELOPE_REQUIRED, OUTPUT_ENVELOPE_ALLOWED, 'output message');
  if (!keyCheck.ok) return keyCheck;
  if (Object.hasOwn(env, 'requestId') && env.requestId !== undefined) {
    if (typeof env.requestId !== 'string' || !REQUEST_ID_RE.test(env.requestId)) {
      return fail('invalid_payload', 'output requestId must be a valid identifier (1..64 chars)');
    }
  }
  if (!isPlainObject(env.payload)) {
    return fail('invalid_payload', 'output payload must be a plain object');
  }
  const payload = env.payload;
  if (typeof payload.intent !== 'string' || !OUTPUT_INTENTS.has(payload.intent)) {
    return fail('unsupported_output', `output intent must be 'copy' or 'download'`);
  }
  if (payload.intent === 'copy') {
    const pCheck = checkClosedKeys(payload, new Set(['intent', 'content']), OUTPUT_COPY_KEYS, 'output copy payload');
    if (!pCheck.ok) return pCheck;
  } else {
    const pCheck = checkClosedKeys(payload, OUTPUT_DOWNLOAD_REQUIRED, OUTPUT_DOWNLOAD_ALLOWED, 'output download payload');
    if (!pCheck.ok) return pCheck;
  }
  if (typeof payload.content !== 'string') {
    return fail('invalid_payload', 'output payload.content must be a UTF-8 string');
  }
  if (BINARY_CONTROL_RE.test(payload.content)) {
    return fail('binary_content_rejected', 'output payload.content must not contain NUL or binary control bytes');
  }
  if (utf8ByteLength(payload.content) > BRIDGE_LIMITS.maxOutputBytes) {
    return fail('payload_too_large', `output content exceeds maximum size of ${BRIDGE_LIMITS.maxOutputBytes} bytes`);
  }

  /** @type {Record<string, unknown>} */
  const normalizedPayload = {
    intent: payload.intent,
    content: payload.content,
  };
  if (payload.intent === 'download') {
    const fnRes = validatePlainBasename(payload.filename, 'output payload.filename');
    if (!fnRes.ok) return fnRes;
    normalizedPayload.filename = fnRes.value;
  }
  if (Object.hasOwn(payload, 'mimeType') && payload.mimeType !== undefined) {
    if (typeof payload.mimeType !== 'string' || !OUTPUT_MIME_ALLOWLIST.has(payload.mimeType.toLowerCase())) {
      return fail('unsupported_output', `output mimeType '${String(payload.mimeType)}' is not allowlisted`);
    }
    normalizedPayload.mimeType = payload.mimeType.toLowerCase();
  }

  return {
    ok: true,
    message: deepFreeze({
      protocol: BRIDGE_PROTOCOL,
      version: BRIDGE_PROTOCOL_VERSION,
      channel,
      type: 'output',
      ...(Object.hasOwn(env, 'requestId') && env.requestId !== undefined ? { requestId: env.requestId } : {}),
      payload: normalizedPayload,
    }),
  };
}

/**
 * Validate a Canvas Host -> sandboxed App postMessage envelope.
 * Closed message types: `init`, `result`, `error`, `theme`.
 * @param {unknown} data
 * @param {string | null | undefined} [expectedChannel]
 * @returns {BridgeValidationResult}
 */
export function validateHostToAppMessage(data, expectedChannel) {
  const base = validateEnvelopeBase(data, expectedChannel, HOST_TO_APP_TYPES);
  if (!base.ok) return base;
  const env = base.envelope;
  const channel = /** @type {string} */ (env.channel);

  if (env.type === 'init') {
    const keyCheck = checkClosedKeys(env, INIT_ENVELOPE_KEYS, INIT_ENVELOPE_KEYS, 'init message');
    if (!keyCheck.ok) return keyCheck;
    if (!isPlainObject(env.payload)) {
      return fail('invalid_payload', 'init payload must be a plain object');
    }
    const pCheck = checkClosedKeys(env.payload, INIT_PAYLOAD_REQUIRED, INIT_PAYLOAD_ALLOWED, 'init payload');
    if (!pCheck.ok) return pCheck;
    const rawApp = env.payload.app;
    if (!isPlainObject(rawApp)) {
      return fail('invalid_payload', 'init payload.app must be a plain object');
    }
    const appKeyCheck = checkClosedKeys(rawApp, INIT_APP_REQUIRED, INIT_APP_ALLOWED, 'init payload.app');
    if (!appKeyCheck.ok) return appKeyCheck;

    if (typeof rawApp.id !== 'string' || rawApp.id.length < 1 || rawApp.id.length > 64 || !SLUG_RE.test(rawApp.id)) {
      return fail('invalid_payload', 'init payload.app.id is invalid');
    }
    if (typeof rawApp.pack !== 'string' || !PACK_NAME_RE.test(rawApp.pack)) {
      return fail('invalid_payload', 'init payload.app.pack is invalid');
    }
    if (typeof rawApp.name !== 'string' || rawApp.name.length < 1 || rawApp.name.length > 80
      || CONTROL_CHAR_RE.test(rawApp.name) || rawApp.name.trim().length === 0) {
      return fail('invalid_payload', 'init payload.app.name is invalid');
    }
    if (typeof rawApp.revision !== 'string' || !SHA256_REVISION_RE.test(rawApp.revision)) {
      return fail('invalid_payload', 'init payload.app.revision must be a sha256 revision');
    }
    if (!Array.isArray(rawApp.routes) || rawApp.routes.length < 1 || rawApp.routes.length > 8) {
      return fail('invalid_payload', 'init payload.app.routes must contain 1..8 routes');
    }
    const routes = [];
    for (let i = 0; i < rawApp.routes.length; i += 1) {
      const rRes = validateBridgeRoute(rawApp.routes[i], `init payload.app.routes[${i}]`);
      if (!rRes.ok) return rRes;
      routes.push(rRes.route);
    }

    if (!isPlainObject(rawApp.capabilities)) {
      return fail('invalid_payload', 'init payload.app.capabilities must be a plain object');
    }
    const capCheck = checkClosedKeys(
      rawApp.capabilities,
      INIT_CAPABILITIES_REQUIRED,
      INIT_CAPABILITIES_ALLOWED,
      'init payload.app.capabilities',
    );
    if (!capCheck.ok) return capCheck;
    if (typeof rawApp.capabilities.invokeRoutes !== 'boolean') {
      return fail('invalid_payload', 'init payload.app.capabilities.invokeRoutes must be a boolean');
    }
    if (!Array.isArray(rawApp.capabilities.output)) {
      return fail('invalid_payload', 'init payload.app.capabilities.output must be an array');
    }
    const outputCaps = [];
    for (const item of rawApp.capabilities.output) {
      if (typeof item !== 'string' || !CAPABILITY_OUTPUT_ALLOWLIST.has(item)) {
        return fail('invalid_payload', 'init payload.app.capabilities.output contains unsupported intent');
      }
      outputCaps.push(item);
    }
    /** @type {Record<string, unknown>} */
    const capabilities = {
      invokeRoutes: rawApp.capabilities.invokeRoutes,
      output: outputCaps,
    };
    if (Object.hasOwn(rawApp.capabilities, 'fileDrop') && rawApp.capabilities.fileDrop !== undefined) {
      const fd = rawApp.capabilities.fileDrop;
      if (!isPlainObject(fd)) {
        return fail('invalid_payload', 'init payload.app.capabilities.fileDrop must be a plain object');
      }
      const fdCheck = checkClosedKeys(fd, INIT_FILE_DROP_REQUIRED, INIT_FILE_DROP_ALLOWED, 'init fileDrop');
      if (!fdCheck.ok) return fdCheck;
      if (!Array.isArray(fd.extensions) || fd.extensions.length === 0
        || !fd.extensions.every((e) => typeof e === 'string' && /^\.[a-z0-9]{1,16}$/.test(e))) {
        return fail('invalid_payload', 'init fileDrop.extensions is invalid');
      }
      if (!Array.isArray(fd.mimeTypes) || fd.mimeTypes.length === 0
        || !fd.mimeTypes.every((m) => typeof m === 'string' && m.length > 0 && m.length <= 128 && !CONTROL_CHAR_RE.test(m))) {
        return fail('invalid_payload', 'init fileDrop.mimeTypes is invalid');
      }
      /** @type {Record<string, unknown>} */
      const normFd = { extensions: [...fd.extensions], mimeTypes: [...fd.mimeTypes] };
      if (Object.hasOwn(fd, 'maxBytes') && fd.maxBytes !== undefined) {
        if (typeof fd.maxBytes !== 'number' || !Number.isInteger(fd.maxBytes)
          || fd.maxBytes < 1 || fd.maxBytes > BRIDGE_LIMITS.maxDropFileBytes) {
          return fail('invalid_payload', 'init fileDrop.maxBytes is out of range');
        }
        normFd.maxBytes = fd.maxBytes;
      }
      if (Object.hasOwn(fd, 'maxFiles') && fd.maxFiles !== undefined) {
        if (typeof fd.maxFiles !== 'number' || !Number.isInteger(fd.maxFiles)
          || fd.maxFiles < 1 || fd.maxFiles > BRIDGE_LIMITS.maxDropFiles) {
          return fail('invalid_payload', 'init fileDrop.maxFiles is out of range');
        }
        normFd.maxFiles = fd.maxFiles;
      }
      capabilities.fileDrop = normFd;
    }

    /** @type {Record<string, unknown>} */
    const normalizedApp = {
      id: rawApp.id,
      pack: rawApp.pack,
      name: rawApp.name,
      revision: rawApp.revision,
      routes,
      capabilities,
    };
    if (Object.hasOwn(rawApp, 'modes') && rawApp.modes !== undefined) {
      if (!Array.isArray(rawApp.modes) || rawApp.modes.length > 8) {
        return fail('invalid_payload', 'init payload.app.modes must be an array of at most 8 modes');
      }
      const modes = [];
      for (let i = 0; i < rawApp.modes.length; i += 1) {
        const m = rawApp.modes[i];
        if (!isPlainObject(m)) {
          return fail('invalid_payload', `init payload.app.modes[${i}] must be a plain object`);
        }
        const mCheck = checkClosedKeys(m, INIT_MODE_KEYS, INIT_MODE_KEYS, `init payload.app.modes[${i}]`);
        if (!mCheck.ok) return mCheck;
        if (typeof m.id !== 'string' || m.id.length < 1 || m.id.length > 64 || !SLUG_RE.test(m.id)) {
          return fail('invalid_payload', `init payload.app.modes[${i}].id is invalid`);
        }
        if (typeof m.label !== 'string' || m.label.length < 1 || m.label.length > 60 || CONTROL_CHAR_RE.test(m.label)) {
          return fail('invalid_payload', `init payload.app.modes[${i}].label is invalid`);
        }
        if (typeof m.description !== 'string' || m.description.length < 1 || m.description.length > 200 || CONTROL_CHAR_RE.test(m.description)) {
          return fail('invalid_payload', `init payload.app.modes[${i}].description is invalid`);
        }
        modes.push({ id: m.id, label: m.label, description: m.description });
      }
      normalizedApp.modes = modes;
    }

    /** @type {Record<string, unknown>} */
    const normalizedPayload = { app: normalizedApp };
    if (Object.hasOwn(env.payload, 'theme') && env.payload.theme !== undefined) {
      const themeRes = validateThemePayload(env.payload.theme, 'init payload.theme');
      if (!themeRes.ok) return themeRes;
      normalizedPayload.theme = themeRes.theme;
    }

    return {
      ok: true,
      message: deepFreeze({
        protocol: BRIDGE_PROTOCOL,
        version: BRIDGE_PROTOCOL_VERSION,
        channel,
        type: 'init',
        payload: normalizedPayload,
      }),
    };
  }

  if (env.type === 'theme') {
    const keyCheck = checkClosedKeys(env, THEME_ENVELOPE_KEYS, THEME_ENVELOPE_KEYS, 'theme message');
    if (!keyCheck.ok) return keyCheck;
    const themeRes = validateThemePayload(env.payload, 'theme payload');
    if (!themeRes.ok) return themeRes;
    return {
      ok: true,
      message: deepFreeze({
        protocol: BRIDGE_PROTOCOL,
        version: BRIDGE_PROTOCOL_VERSION,
        channel,
        type: 'theme',
        payload: themeRes.theme,
      }),
    };
  }

  if (env.type === 'result') {
    const keyCheck = checkClosedKeys(env, RESULT_ENVELOPE_KEYS, RESULT_ENVELOPE_KEYS, 'result message');
    if (!keyCheck.ok) return keyCheck;
    if (typeof env.requestId !== 'string' || !REQUEST_ID_RE.test(env.requestId)) {
      return fail('invalid_payload', 'result requestId must be a valid identifier (1..64 chars)');
    }
    if (!isPlainObject(env.payload)) {
      return fail('invalid_payload', 'result payload must be a plain object');
    }
    const pCheck = checkClosedKeys(env.payload, RESULT_PAYLOAD_REQUIRED, RESULT_PAYLOAD_ALLOWED, 'result payload');
    if (!pCheck.ok) return pCheck;
    const p = env.payload;
    if (typeof p.status !== 'string' || !RESULT_STATUS_VALUES.has(p.status)) {
      return fail('invalid_payload', `result payload.status '${String(p.status)}' is not supported`);
    }
    /** @type {Record<string, unknown>} */
    const normalizedPayload = { status: p.status };
    if (Object.hasOwn(p, 'receiptId') && p.receiptId !== undefined) {
      if (p.receiptId !== null && (typeof p.receiptId !== 'string' || p.receiptId.length < 1 || p.receiptId.length > 128 || CONTROL_CHAR_RE.test(p.receiptId))) {
        return fail('invalid_payload', 'result payload.receiptId must be null or a valid string');
      }
      normalizedPayload.receiptId = p.receiptId;
    }
    if (Object.hasOwn(p, 'applied') && p.applied !== undefined) {
      if (typeof p.applied !== 'boolean') {
        return fail('invalid_payload', 'result payload.applied must be a boolean');
      }
      normalizedPayload.applied = p.applied;
    }
    if (Object.hasOwn(p, 'message') && p.message !== undefined) {
      if (p.message !== null && (typeof p.message !== 'string' || p.message.length > 1024 || BINARY_CONTROL_RE.test(p.message))) {
        return fail('invalid_payload', 'result payload.message must be null or a bounded string');
      }
      normalizedPayload.message = p.message;
    }
    if (Object.hasOwn(p, 'data') && p.data !== undefined) {
      const dataBytes = utf8ByteLength(JSON.stringify(p.data));
      if (dataBytes > BRIDGE_LIMITS.maxResultBytes) {
        return fail('payload_too_large', `result payload.data exceeds ${BRIDGE_LIMITS.maxResultBytes} bytes`);
      }
      normalizedPayload.data = structuredClone(p.data);
    }

    return {
      ok: true,
      message: deepFreeze({
        protocol: BRIDGE_PROTOCOL,
        version: BRIDGE_PROTOCOL_VERSION,
        channel,
        type: 'result',
        requestId: env.requestId,
        payload: normalizedPayload,
      }),
    };
  }

  // type === 'error'
  const keyCheck = checkClosedKeys(env, ERROR_ENVELOPE_REQUIRED, ERROR_ENVELOPE_ALLOWED, 'error message');
  if (!keyCheck.ok) return keyCheck;
  if (Object.hasOwn(env, 'requestId') && env.requestId !== undefined && env.requestId !== null) {
    if (typeof env.requestId !== 'string' || !REQUEST_ID_RE.test(env.requestId)) {
      return fail('invalid_payload', 'error requestId must be null or a valid identifier');
    }
  }
  if (!isPlainObject(env.payload)) {
    return fail('invalid_payload', 'error payload must be a plain object');
  }
  const pCheck = checkClosedKeys(env.payload, ERROR_PAYLOAD_KEYS, ERROR_PAYLOAD_KEYS, 'error payload');
  if (!pCheck.ok) return pCheck;
  const p = env.payload;
  if (typeof p.code !== 'string' || !ERROR_CODE_RE.test(p.code)) {
    return fail('invalid_payload', 'error payload.code must be a valid error code');
  }
  if (typeof p.message !== 'string' || p.message.length < 1
    || p.message.length > BRIDGE_LIMITS.maxErrorMessageLength
    || BINARY_CONTROL_RE.test(p.message)) {
    return fail('invalid_payload', 'error payload.message must be a bounded non-empty string');
  }

  return {
    ok: true,
    message: deepFreeze({
      protocol: BRIDGE_PROTOCOL,
      version: BRIDGE_PROTOCOL_VERSION,
      channel,
      type: 'error',
      ...(Object.hasOwn(env, 'requestId') && env.requestId !== undefined ? { requestId: env.requestId } : {}),
      payload: {
        code: p.code,
        message: p.message,
      },
    }),
  };
}

/**
 * Create a channel-bound mini-app bridge client running inside an opaque
 * sandboxed iframe. Binds strictly to the first valid `init` message from
 * `parentWindow` with a verified non-null HTTP(S) origin, rejects every
 * subsequent message from another source, origin, or channel, and validates
 * every outbound message before posting to `parentOrigin`.
 *
 * @param {{
 *   targetWindow?: {
 *     addEventListener: (type: string, listener: (event: any) => void) => void,
 *     removeEventListener: (type: string, listener: (event: any) => void) => void,
 *     parent?: { postMessage: (message: unknown, targetOrigin: string) => void },
 *   },
 *   parentWindow?: { postMessage: (message: unknown, targetOrigin: string) => void },
 * }} [options]
 */
export function createPackAppClient(options = {}) {
  const targetWindow = options.targetWindow ?? /** @type {any} */ (globalThis).window;
  const parentWindow = options.parentWindow ?? targetWindow?.parent;

  if (!targetWindow || typeof targetWindow.addEventListener !== 'function' || typeof targetWindow.removeEventListener !== 'function') {
    throw new TypeError('createPackAppClient requires targetWindow with addEventListener/removeEventListener');
  }
  if (!parentWindow || typeof parentWindow.postMessage !== 'function') {
    throw new TypeError('createPackAppClient requires parentWindow with postMessage');
  }

  /** @type {string | null} */
  let boundChannel = null;
  /** @type {string | null} */
  let boundOrigin = null;
  /** @type {Record<string, any> | null} */
  let lastInitMessage = null;
  let disposed = false;
  let nextSeq = 1;

  /** @type {Set<(payload: Record<string, any>, message: Record<string, any>) => void>} */
  const initListeners = new Set();
  /** @type {Set<(payload: Record<string, any>, message: Record<string, any>) => void>} */
  const themeListeners = new Set();
  /** @type {Set<(message: Record<string, any>) => void>} */
  const resultListeners = new Set();
  /** @type {Set<(message: Record<string, any>) => void>} */
  const errorListeners = new Set();
  /** @type {Map<string, { resolve: (value: any) => void, reject: (error: Error) => void }>} */
  const pendingInvokes = new Map();

  /** @param {Record<string, any>} message */
  function postToParent(message) {
    if (disposed || !boundChannel || !boundOrigin) {
      throw new PackAppBridgeError('not_initialized', 'bridge client is not initialized with a verified host channel');
    }
    const checked = validateAppToHostMessage(message, boundChannel);
    if (!checked.ok) {
      throw new PackAppBridgeError(checked.code, checked.error);
    }
    parentWindow.postMessage(checked.message, boundOrigin);
    return checked.message;
  }

  /** @param {{ source?: unknown, origin?: unknown, data?: unknown }} event */
  function onMessage(event) {
    if (disposed || !event) return;
    if (event.source !== parentWindow) return;
    if (typeof event.origin !== 'string' || event.origin === '' || event.origin === 'null' || !HTTP_ORIGIN_RE.test(event.origin)) {
      return;
    }

    if (boundChannel === null) {
      const checked = validateHostToAppMessage(event.data, null);
      if (!checked.ok || checked.message.type !== 'init') return;
      boundChannel = checked.message.channel;
      boundOrigin = event.origin;
      lastInitMessage = checked.message;
      postToParent({
        protocol: BRIDGE_PROTOCOL,
        version: BRIDGE_PROTOCOL_VERSION,
        channel: boundChannel,
        type: 'ready',
      });
      for (const listener of initListeners) listener(checked.message.payload, checked.message);
      return;
    }

    if (event.origin !== boundOrigin) return;
    const checked = validateHostToAppMessage(event.data, boundChannel);
    if (!checked.ok) return;

    const msg = checked.message;
    if (msg.type === 'init') {
      // Launch channel and parent origin are immutable once bound.
      return;
    }
    if (msg.type === 'theme') {
      for (const listener of themeListeners) listener(msg.payload, msg);
      return;
    }
    if (msg.type === 'result') {
      const pending = pendingInvokes.get(msg.requestId);
      if (pending) {
        pendingInvokes.delete(msg.requestId);
        pending.resolve(msg.payload);
      }
      for (const listener of resultListeners) listener(msg);
      return;
    }
    if (msg.type === 'error') {
      if (typeof msg.requestId === 'string') {
        const pending = pendingInvokes.get(msg.requestId);
        if (pending) {
          pendingInvokes.delete(msg.requestId);
          pending.reject(new PackAppBridgeError(msg.payload.code, msg.payload.message));
        }
      }
      for (const listener of errorListeners) listener(msg);
    }
  }

  targetWindow.addEventListener('message', onMessage);

  return Object.freeze({
    /** @returns {boolean} */
    isReady() {
      return !disposed && boundChannel !== null && boundOrigin !== null;
    },
    /** @returns {string | null} */
    getChannel() {
      return boundChannel;
    },
    /** @returns {string | null} */
    getParentOrigin() {
      return boundOrigin;
    },
    /** Explicitly send a `ready` message on the bound channel. */
    ready() {
      return postToParent({
        protocol: BRIDGE_PROTOCOL,
        version: BRIDGE_PROTOCOL_VERSION,
        channel: boundChannel,
        type: 'ready',
      });
    },
    /**
     * Send a validated `invoke` request to the Canvas host and await its
     * correlated `result` or `error` envelope.
     * @param {Record<string, unknown>} payload
     * @param {{ requestId?: string }} [invokeOptions]
     * @returns {Promise<Record<string, any>>}
     */
    invoke(payload, invokeOptions = {}) {
      if (disposed || !boundChannel || !boundOrigin) {
        return Promise.reject(new PackAppBridgeError('not_initialized', 'bridge client is not initialized with a verified host channel'));
      }
      const requestId = invokeOptions.requestId ?? `req-${nextSeq++}`;
      if (typeof requestId !== 'string' || !REQUEST_ID_RE.test(requestId)) {
        return Promise.reject(new PackAppBridgeError('invalid_payload', 'invoke requestId must be a valid identifier (1..64 chars)'));
      }
      if (pendingInvokes.has(requestId)) {
        return Promise.reject(new PackAppBridgeError('duplicate_request_id', `requestId '${requestId}' is already pending`));
      }
      return new Promise((resolve, reject) => {
        pendingInvokes.set(requestId, { resolve, reject });
        try {
          postToParent({
            protocol: BRIDGE_PROTOCOL,
            version: BRIDGE_PROTOCOL_VERSION,
            channel: boundChannel,
            type: 'invoke',
            requestId,
            payload,
          });
        } catch (error) {
          pendingInvokes.delete(requestId);
          reject(error);
        }
      });
    },
    /**
     * Send a validated non-destructive `output` intent (`copy` or `download`)
     * to the Canvas host.
     * @param {Record<string, unknown>} payload
     * @param {{ requestId?: string }} [outputOptions]
     */
    output(payload, outputOptions = {}) {
      return postToParent({
        protocol: BRIDGE_PROTOCOL,
        version: BRIDGE_PROTOCOL_VERSION,
        channel: boundChannel,
        type: 'output',
        ...(outputOptions.requestId !== undefined ? { requestId: outputOptions.requestId } : {}),
        payload,
      });
    },
    /**
     * @param {(payload: Record<string, any>, message: Record<string, any>) => void} listener
     * @returns {() => void}
     */
    onInit(listener) {
      initListeners.add(listener);
      if (lastInitMessage !== null && !disposed) {
        listener(lastInitMessage.payload, lastInitMessage);
      }
      return () => { initListeners.delete(listener); };
    },
    /**
     * @param {(payload: Record<string, any>, message: Record<string, any>) => void} listener
     * @returns {() => void}
     */
    onTheme(listener) {
      themeListeners.add(listener);
      return () => { themeListeners.delete(listener); };
    },
    /**
     * @param {(message: Record<string, any>) => void} listener
     * @returns {() => void}
     */
    onResult(listener) {
      resultListeners.add(listener);
      return () => { resultListeners.delete(listener); };
    },
    /**
     * @param {(message: Record<string, any>) => void} listener
     * @returns {() => void}
     */
    onError(listener) {
      errorListeners.add(listener);
      return () => { errorListeners.delete(listener); };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      lastInitMessage = null;
      targetWindow.removeEventListener('message', onMessage);
      initListeners.clear();
      themeListeners.clear();
      resultListeners.clear();
      errorListeners.clear();
      for (const [, pending] of pendingInvokes) {
        pending.reject(new PackAppBridgeError('bridge_disposed', 'bridge client was disposed'));
      }
      pendingInvokes.clear();
    },
  });
}
