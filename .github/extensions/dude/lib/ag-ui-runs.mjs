// @ts-check
/**
 * Host-agnostic AG-UI 1.0 pack mini-app run coordinator and single flat-schema
 * run-bound coordinator tool (`dude_mini_app_run`).
 *
 * Strictly decoupled from any specific host SDK or transport adapter: operates
 * exclusively over the narrow `HostSessionAdapter` / `HostSessionEvent`
 * contract, works both shared with `needsYou` (via `acquireHostSendSlot`) and
 * standalone with any custom host backend, never embeds raw user prose or
 * dropped-file contents in the dispatched pointer prompt, and guarantees
 * immediate `RUN_ERROR` termination whenever a host session becomes idle
 * without a terminal result or aborts, errors, changes workspace, or shuts down.
 */

import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { resolveMutationPath } from '../../../skills/dude-engine/lib/workspace-paths.mjs';
import {
  A2UI_LIMITS,
  deletePointer,
  expandA2uiSurface,
  getPointer,
  listUsedComponents,
  parseA2uiMessages,
  parsePointer,
  resolveDynamic,
  setPointer,
} from './a2ui.mjs';
import {
  AGUI_EVENT_TYPES,
  AGUI_LIMITS,
  AguiError,
  createA2uiActivitySnapshotEvent,
  createRunErrorEvent,
  createRunFinishedEvent,
  createRunStartedEvent,
  createSurfaceRunStore,
  validateRunAgentInput,
} from './ag-ui.mjs';
import {
  PackAppsRuntimeError,
  readInstalledPackApps,
  verifyPackAppInvocation,
} from './pack-apps.mjs';
import { createMiniAppA2uiRegistry } from './mini-app-catalog.mjs';

const DEFAULT_DISPATCH_TIMEOUT_MS = 5_000;
const MAX_DISPATCH_TIMEOUT_MS = 60_000;
const MAX_SEEN_RUN_IDS = 1_024;
const MAX_TOOL_CALL_IDS_PER_RUN = 512;
const MAX_OPERATIONS_PER_CALL = 128;
const MAX_SUMMARY_BYTES = 512;
const MAX_ERROR_MESSAGE_BYTES = 2_048;
const MAX_ERROR_CODE_BYTES = 64;

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:/@-]*$/;
const BINARY_CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const SINGLE_LINE_CONTROL_RE = /[\u0000-\u001f\u007f]/u;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SIMPLE_HOST_EVENTS = new Set(['shutdown', 'abort', 'error', 'turn_start', 'pending_modified']);

const TOOL_NAME = 'dude_mini_app_run';
const TOOL_ALLOWED_KEYS = Object.freeze([
  'op',
  'runId',
  'operations',
  'summary',
  'errorMessage',
  'errorCode',
]);

/**
 * Typed runtime error carrying a closed `.code` and HTTP `.status` for
 * host-admission and workspace-identity refusals before streaming begins.
 */
export class AguiRunError extends Error {
  /**
   * @param {'blocked_by_pending'|'busy'|'unavailable'|'identity_mismatch'|'invalid_input'} code
   * @param {number} status
   * @param {string} [message]
   * @param {string} [reason]
   */
  constructor(code, status, message = code, reason = code) {
    super(message);
    this.name = 'AguiRunError';
    this.code = code;
    this.status = status;
    this.reason = reason;
  }
}

/**
 * @typedef {object} HostPendingQueue
 * @property {unknown[]} items
 * @property {unknown[]} steeringMessages
 * @property {number} [inFlightSteeringCount]
 * @property {string} [withdrawableTurnMessageId]
 */

/**
 * @typedef {object} HostSessionAdapter
 * @property {string} hostKind
 * @property {string} sessionId
 * @property {(prompt: string) => Promise<string>} sendImmediate
 * @property {() => Promise<HostPendingQueue>} readPendingQueue
 * @property {{ activity?: () => Promise<unknown>, isProcessing?: () => Promise<unknown> }} [probeIdleMetadata]
 * @property {(message: string) => Promise<void>} [log]
 */

/**
 * @typedef {(
 *   { readonly type: 'context_changed', readonly cwd: string } |
 *   { readonly type: 'shutdown' } |
 *   { readonly type: 'abort' } |
 *   { readonly type: 'error' } |
 *   { readonly type: 'turn_start' } |
 *   { readonly type: 'assistant_idle' } |
 *   { readonly type: 'notification' } |
 *   { readonly type: 'user_message', readonly content: string, readonly messageId: string | null, readonly delivery: string } |
 *   { readonly type: 'pending_modified' } |
 *   { readonly type: 'idle', readonly id: string | null, readonly aborted: boolean }
 * )} HostSessionEvent
 */

/**
 * @typedef {object} ToolInvocation
 * @property {string} sessionId
 * @property {string} toolCallId
 * @property {string} toolName
 * @property {AbortSignal} [signal]
 */

/**
 * @typedef {object} ToolResult
 * @property {'success'|'failure'|'rejected'} resultType
 * @property {string} textResultForLlm
 */

/**
 * @typedef {object} NeedsYouSendSlotHost
 * @property {(options?: { signal?: AbortSignal }) => Promise<
 *   { ok: true, host: HostSessionAdapter, sessionId: string, release: () => void } |
 *   { ok: false, status: 'blocked_by_pending' | 'busy' | 'unavailable', reason: string }
 * >} acquireHostSendSlot
 * @property {(candidate: string) => boolean} [matchesRoot]
 */

/**
 * @template T
 * @param {T} value
 * @returns {T}
 */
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

/** @param {Record<string, unknown>} properties @param {string[]} [required] */
function schemaObject(properties, required = Object.keys(properties)) {
  return { type: 'object', additionalProperties: false, properties, required };
}

/** @param {unknown} items @param {number} maxItems @param {number} [minItems] */
function arraySchema(items, maxItems, minItems = 0) {
  return { type: 'array', items, minItems, maxItems };
}

const shortIdSchema = { type: 'string', minLength: 1, maxLength: AGUI_LIMITS.maxIdBytes };
const catalogIdSchema = { type: 'string', minLength: 1, maxLength: 512 };
const a2uiComponentSchema = {
  type: 'object',
  additionalProperties: true,
  description: 'A2UI v1.0 component object (id, component, optional @catalogId, and component-specific properties; validated at runtime).',
};
const a2uiDataModelSchema = {
  type: 'object',
  additionalProperties: true,
  description: 'A2UI v1.0 data model object (validated at runtime).',
};
const a2uiMessageSchema = schemaObject({
  version: { type: 'string', enum: ['1.0'] },
  createSurface: schemaObject({
    surfaceId: shortIdSchema,
    catalogId: catalogIdSchema,
    sendDataModel: { type: 'boolean' },
    theme: { type: 'object', additionalProperties: true },
    components: arraySchema(a2uiComponentSchema, A2UI_LIMITS.maxComponents, 1),
    dataModel: a2uiDataModelSchema,
  }, ['surfaceId']),
  updateComponents: schemaObject({
    surfaceId: shortIdSchema,
    components: arraySchema(a2uiComponentSchema, A2UI_LIMITS.maxComponents, 1),
  }, ['surfaceId', 'components']),
  updateDataModel: {
    type: 'object',
    additionalProperties: true,
    description: 'A2UI v1.0 updateDataModel payload (surfaceId, optional JSON Pointer target, and explicit value; validated at runtime).',
  },
  deleteSurface: schemaObject({
    surfaceId: shortIdSchema,
  }, ['surfaceId']),
}, ['version']);

/**
 * Deeply frozen flat JSON Schema for `dude_mini_app_run`.
 * Uses explicit `type: 'object'` trees with zero `oneOf`, `anyOf`, or `not`
 * combinators and zero filesystem path or shell/command keys so every host
 * model runtime preserves nested properties cleanly while runtime validators
 * remain authoritative.
 */
export const AGUI_RUN_TOOL_PARAMETERS = deepFreeze({
  type: 'object',
  additionalProperties: false,
  required: ['op', 'runId'],
  properties: {
    op: { type: 'string', enum: ['read', 'emit', 'finish', 'fail'] },
    runId: shortIdSchema,
    operations: arraySchema(a2uiMessageSchema, MAX_OPERATIONS_PER_CALL, 1),
    summary: { type: 'string', minLength: 1, maxLength: MAX_SUMMARY_BYTES },
    errorMessage: { type: 'string', minLength: 1, maxLength: MAX_ERROR_MESSAGE_BYTES },
    errorCode: { type: 'string', minLength: 1, maxLength: MAX_ERROR_CODE_BYTES },
  },
});

/** @param {string | Buffer} value */
function digest(value) {
  return `sha256:${createHash('sha256').update(value).digest('hex')}`;
}

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Detect lone UTF-16 surrogates that cannot be encoded as valid UTF-8.
 * @param {string} value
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

/** @param {unknown} value @returns {value is HostSessionAdapter} */
function isValidHostAdapter(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = /** @type {Record<string, unknown>} */ (value);
  if (typeof candidate.hostKind !== 'string' || candidate.hostKind.length === 0) return false;
  if (typeof candidate.sessionId !== 'string' || candidate.sessionId.length === 0) return false;
  if (typeof candidate.sendImmediate !== 'function') return false;
  if (typeof candidate.readPendingQueue !== 'function') return false;
  if (candidate.probeIdleMetadata !== undefined) {
    if (!candidate.probeIdleMetadata || typeof candidate.probeIdleMetadata !== 'object'
      || Array.isArray(candidate.probeIdleMetadata)) {
      return false;
    }
    const probe = /** @type {Record<string, unknown>} */ (candidate.probeIdleMetadata);
    if (probe.activity !== undefined && typeof probe.activity !== 'function') return false;
    if (probe.isProcessing !== undefined && typeof probe.isProcessing !== 'function') return false;
  }
  if (candidate.log !== undefined && typeof candidate.log !== 'function') return false;
  return true;
}

/** @param {unknown} value @returns {value is HostSessionEvent} */
function isValidHostEvent(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(candidate);
  const type = candidate.type;
  if (typeof type !== 'string') return false;
  if (SIMPLE_HOST_EVENTS.has(type)) return keys.length === 1;
  if (type === 'context_changed') {
    return keys.length === 2 && Object.hasOwn(candidate, 'cwd') && typeof candidate.cwd === 'string';
  }
  if (type === 'user_message') {
    return keys.length === 4
      && typeof candidate.content === 'string'
      && (candidate.messageId === null || typeof candidate.messageId === 'string')
      && typeof candidate.delivery === 'string';
  }
  if (type === 'idle') {
    return keys.length === 3
      && (candidate.id === null || typeof candidate.id === 'string')
      && typeof candidate.aborted === 'boolean';
  }
  return false;
}

/**
 * Validate a bounded safe identifier.
 * @param {unknown} value
 * @param {string} field
 * @param {number} [maxBytes]
 * @returns {string}
 */
function checkId(value, field, maxBytes = AGUI_LIMITS.maxIdBytes) {
  if (typeof value !== 'string' || value.length === 0 || UNSAFE_KEYS.has(value)
    || Buffer.byteLength(value, 'utf8') > maxBytes
    || SINGLE_LINE_CONTROL_RE.test(value) || hasLoneSurrogate(value) || !ID_RE.test(value)) {
    throw new AguiError('invalid_input', `${field} must be a valid bounded identifier.`);
  }
  return value;
}

/**
 * Validate a bounded non-empty plain UTF-8 text string.
 * @param {unknown} value
 * @param {string} field
 * @param {number} maxBytes
 * @returns {string}
 */
function checkText(value, field, maxBytes) {
  if (typeof value !== 'string' || hasLoneSurrogate(value) || BINARY_CONTROL_RE.test(value)) {
    throw new AguiError('invalid_input', `${field} must be a valid UTF-8 string.`);
  }
  if (Buffer.byteLength(value, 'utf8') > maxBytes) {
    throw new AguiError('payload_too_large', `${field} exceeds maximum size of ${maxBytes} bytes.`);
  }
  if (value.trim().length === 0) {
    throw new AguiError('invalid_input', `${field} must not be empty.`);
  }
  return value;
}

/**
 * Recursively reject unsafe prototype keys inside untrusted tool arguments.
 * @param {unknown} value
 * @param {number} [depth]
 */
function assertNoUnsafeKeys(value, depth = 0) {
  if (value === null || value === undefined || typeof value !== 'object') return;
  if (depth > 32) {
    throw new AguiError('invalid_input', 'Tool arguments exceed safe nesting depth.');
  }
  if (Array.isArray(value)) {
    for (const item of value) assertNoUnsafeKeys(item, depth + 1);
    return;
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (UNSAFE_KEYS.has(key)) {
      throw new AguiError('unsafe_key', `Forbidden property key "${key}".`);
    }
    assertNoUnsafeKeys(/** @type {Record<string, unknown>} */ (value)[key], depth + 1);
  }
}

/**
 * Verify every operation in `operations` targets `expectedSurfaceId`.
 * @param {unknown[]} operations
 * @param {string} expectedSurfaceId
 */
function assertOperationsTargetSurface(operations, expectedSurfaceId) {
  for (const op of operations) {
    if (!isPlainObject(op)) {
      throw new AguiError('invalid_a2ui_operation', 'Each A2UI operation must be a plain object.');
    }
    let foundSurfaceId = null;
    for (const key of Object.keys(op)) {
      if (key === 'version') continue;
      const payload = op[key];
      if (isPlainObject(payload) && typeof payload.surfaceId === 'string') {
        foundSurfaceId = payload.surfaceId;
      }
    }
    if (foundSurfaceId !== expectedSurfaceId) {
      throw new AguiError(
        'invalid_a2ui_operation',
        `A2UI operation targets surfaceId "${String(foundSurfaceId)}" instead of active surface "${expectedSurfaceId}".`,
      );
    }
  }
}

/** @param {unknown} op */
function isCreateSurfaceOperation(op) {
  return isPlainObject(op) && Object.hasOwn(op, 'createSurface');
}

/**
 * Clone `baseModel` (or `{}`) and overlay pointer entries sorted by RFC 6901
 * segment depth ascending so ancestor edits precede descendant edits.
 * `undefined` deletes the pointer; any other value prepares array ancestors
 * (padding out-of-length canonical indices with `null` to prevent sparse holes
 * and replacing array parents with `{}` for non-index or out-of-bounds segments)
 * before writing via `setPointer`.
 *
 * @param {Readonly<Record<string, unknown>> | null | undefined} baseModel
 * @param {Record<string, unknown> | null | undefined} valuesByPointer
 * @returns {Record<string, unknown>}
 */
function overlayPointerValues(baseModel, valuesByPointer) {
  /** @type {Record<string, unknown>} */
  let out = isPlainObject(baseModel) ? structuredClone(baseModel) : {};
  if (!isPlainObject(valuesByPointer)) return out;
  const pointers = Object.getOwnPropertyNames(valuesByPointer)
    .map((ptr) => ({ ptr, segments: parsePointer(ptr) }))
    .sort((a, b) => a.segments.length - b.segments.length);
  const pointerOpts = { maxStringBytes: AGUI_LIMITS.maxPayloadBytes };
  for (const { ptr, segments } of pointers) {
    const value = valuesByPointer[ptr];
    if (value === undefined) {
      out = deletePointer(out, ptr, pointerOpts);
    } else {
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
              out = setPointer(out, parentPtr, padded, pointerOpts);
            }
          } else {
            out = setPointer(out, parentPtr, {}, pointerOpts);
          }
        }
      }
      out = setPointer(out, ptr, value, pointerOpts);
    }
  }
  return out;
}

/**
 * Keep free sliders free in the baseline of a first run. The baseline takes over the user's values as if
 * the agent had sent them, so a slider that the user moved to a whole number would change to whole steps.
 * The entries of a list share one component, so all of their sliders move freely then.
 * @param {ReadonlyArray<Readonly<Record<string, unknown>>>} components
 * @param {Readonly<import('./a2ui.mjs').A2uiSurface>} surface With the data that the app declares.
 * @param {Record<string, unknown>} dataModel With the user's values.
 * @param {Readonly<import('./a2ui.mjs').A2uiRegistry>} registry
 * @returns {Array<Readonly<Record<string, unknown>>>}
 */
function keepFreeSliders(components, surface, dataModel, registry) {
  const free = new Set(Object.values(expandA2uiSurface(surface, dataModel, registry).componentsById)
    .filter(({ step, value }) => step === 'any' && Number.isInteger(resolveDynamic(value, dataModel, registry)))
    .map(({ id, sourceId }) => sourceId ?? id));
  return components.map((component) => (free.has(component.id) ? { ...component, step: 'any' } : component));
}

/**
 * Sanitize an owned runtime error message for inclusion in tool refusal diagnostics.
 * Collapses control characters and newlines to spaces, trims, and slices to 512 chars.
 * @param {unknown} rawMessage
 * @returns {string}
 */
function sanitizeRefusalMessage(rawMessage) {
  if (typeof rawMessage !== 'string') return '';
  return rawMessage
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, ' ')
    .trim()
    .slice(0, 512);
}

/**
 * Build the minimal pointer-only run prompt dispatched to the host session.
 * Names ONLY `runId`, `threadId`, `surfaceId`, and `pack/appId` — never
 * embeds raw user prose, dropped-file contents, or action context.
 *
 * @param {{ runId: string, threadId: string, surfaceId: string, pack: string, appId: string }} run
 * @returns {string}
 */
function buildPointerPrompt(run) {
  return [
    `Dude Canvas mini-app run: runId=${run.runId}, threadId=${run.threadId}, surfaceId=${run.surfaceId}, app=${run.pack}/${run.appId}.`,
    `Call dude_mini_app_run(op="read", runId="${run.runId}") to read verified routes and literal user input, route strictly through the declared targets, send A2UI 1.0 updates via dude_mini_app_run(op="emit"|"finish"|"fail"), and reply in chat with one concise status line.`,
  ].join('\n');
}

/**
 * @param {unknown} details
 * @param {ToolResult['resultType']} [resultType]
 * @returns {ToolResult}
 */
function toolResult(details, resultType = 'success') {
  return { resultType, textResultForLlm: JSON.stringify(details) };
}

/**
 * Race `work` against `signal` cleanly without leaving dangling abort listeners.
 * @template T
 * @param {Promise<T>} work
 * @param {AbortSignal} signal
 * @returns {Promise<T>}
 */
async function bounded(work, signal) {
  let onAbort = () => {};
  const cancelled = new Promise((/** @type {(value: never) => void} */ _, reject) => {
    onAbort = () => reject(new Error('dispatch_aborted'));
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([work, cancelled]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

/**
 * Map a runtime error thrown during pre-stream `startRun` admission into a
 * closed HTTP status code and error code for loopback server callers.
 * @param {unknown} error
 * @returns {{ status: number, code: string, message: string }}
 */
export function classifyAguiRunError(error) {
  if (error instanceof AguiRunError) {
    return { status: error.status, code: error.code, message: error.message };
  }
  if (error instanceof PackAppsRuntimeError) {
    return { status: error.status, code: error.code, message: error.message };
  }
  if (error instanceof AguiError) {
    switch (error.code) {
      case 'payload_too_large':
        return { status: 413, code: error.code, message: error.message };
      case 'run_busy':
      case 'stale_revision':
      case 'identity_mismatch':
        return { status: 409, code: error.code, message: error.message };
      case 'surface_not_found':
      case 'unknown_run':
        return { status: 404, code: error.code, message: error.message };
      case 'host_unavailable':
      case 'capacity':
        return { status: 503, code: error.code, message: error.message };
      default:
        return { status: 400, code: error.code, message: error.message };
    }
  }
  if (error && typeof error === 'object' && 'code' in error && error.code === 'identity_mismatch') {
    return { status: 409, code: 'identity_mismatch', message: 'Workspace root identity changed.' };
  }
  return { status: 503, code: 'unavailable', message: 'AG-UI run coordinator is unavailable.' };
}

/**
 * @typedef {object} RunSubscriber
 * @property {((event: ReturnType<typeof createRunStartedEvent | typeof createRunFinishedEvent | typeof createRunErrorEvent | typeof createA2uiActivitySnapshotEvent>) => void) | null} onEvent
 * @property {(() => void) | null} onClose
 * @property {boolean} closed
 */

/**
 * @typedef {object} ActiveRunRecord
 * @property {string} runId
 * @property {string} threadId
 * @property {string} surfaceId
 * @property {string} sessionId
 * @property {string} workspaceId
 * @property {string} providerGeneration
 * @property {string} pack
 * @property {string} appId
 * @property {'iframe' | 'declarative'} appKind
 * @property {string} appName
 * @property {string} appRevision
 * @property {readonly unknown[] | null} initialSurface
 * @property {Readonly<Record<string, unknown>> | null} initialDataModel
 * @property {readonly import('../../../skills/dude-engine/lib/pack-app.mjs').PackAppRoute[]} routes
 * @property {string | null} mode
 * @property {string | null} modeLabel
 * @property {string} inputText
 * @property {readonly import('../../../skills/dude-engine/lib/pack-app.mjs').ValidatedDroppedFile[]} files
 * @property {ReturnType<typeof import('./a2ui.mjs').validateA2uiAction> | null} a2uiAction
 * @property {Readonly<{ '1.0'?: { supportedCatalogIds: readonly string[] } }> | null} a2uiRendererCapabilities
 * @property {string[]} userEditedPaths
 * @property {string} snapshotMessageId
 * @property {unknown[]} operations
 * @property {number} emittedCount
 * @property {number} refusedEmitCount
 * @property {number} eventCount
 * @property {Set<string>} usedToolCallIds
 * @property {boolean} dispatchStarted
 * @property {boolean} terminated
 * @property {Set<RunSubscriber>} subscribers
 * @property {() => void} releaseSlot
 * @property {Promise<ReturnType<typeof createRunFinishedEvent | typeof createRunErrorEvent>>} donePromise
 * @property {(event: ReturnType<typeof createRunFinishedEvent | typeof createRunErrorEvent>) => void} resolveDone
 */

/**
 * Create the host-agnostic AG-UI 1.0 pack mini-app run coordinator.
 *
 * Works in two modes through the same code path:
 * - **Shared-session mode** (`needsYou` provided): acquires and releases the
 *   session send slot via `needsYou.acquireHostSendSlot` so AG-UI runs respect
 *   all pending-waiter, idle-boundary, queued-input, and send-exclusion guards.
 * - **Standalone mode** (`needsYou` omitted): binds any `HostSessionAdapter`
 *   via `bindHost(adapter)` and dispatches directly without `needs-you.mjs`.
 *
 * @param {{
 *   root: string,
 *   needsYou?: NeedsYouSendSlotHost | null,
 *   registry?: import('./a2ui.mjs').A2uiRegistry,
 *   dispatchTimeoutMs?: number,
 *   now?: () => number,
 * }} options
 */
export function createAguiRuns({
  root,
  needsYou = null,
  registry = createMiniAppA2uiRegistry(),
  dispatchTimeoutMs = DEFAULT_DISPATCH_TIMEOUT_MS,
  now = () => Date.now(),
}) {
  if (typeof dispatchTimeoutMs !== 'number' || !Number.isFinite(dispatchTimeoutMs)
    || dispatchTimeoutMs < 1 || dispatchTimeoutMs > MAX_DISPATCH_TIMEOUT_MS) {
    throw new AguiRunError(
      'invalid_input',
      400,
      `dispatchTimeoutMs must be a finite number in 1..${MAX_DISPATCH_TIMEOUT_MS}.`,
    );
  }

  const workspaceRoot = path.resolve(root);
  const providerGeneration = randomUUID();
  const workspaceId = digest(workspaceRoot);
  const rootStat = fs.lstatSync(workspaceRoot);
  const realRoot = fs.realpathSync(workspaceRoot);

  const store = createSurfaceRunStore({ now });
  const lifetime = new AbortController();

  /** @type {HostSessionAdapter | null} */
  let host = null;
  let closed = false;
  let unavailable = 'session_not_joined';

  /** @type {Map<string, ActiveRunRecord>} */
  const activeRuns = new Map();
  /** @type {Set<string>} */
  const seenRunIds = new Set();
  /** @type {Set<() => void>} */
  const listeners = new Set();

  function checkRoot() {
    let current;
    try {
      current = fs.lstatSync(workspaceRoot);
    } catch {
      throw new AguiRunError('identity_mismatch', 409, 'Workspace root is no longer accessible.');
    }
    if (!current.isDirectory() || current.isSymbolicLink()
      || current.dev !== rootStat.dev || current.ino !== rootStat.ino
      || fs.realpathSync(workspaceRoot) !== realRoot) {
      throw new AguiRunError('identity_mismatch', 409, 'Workspace root identity changed.');
    }
    try {
      resolveMutationPath(workspaceRoot, '.dude/metadata');
      resolveMutationPath(workspaceRoot, '.github/apps');
    } catch {
      throw new AguiRunError('identity_mismatch', 409, 'Workspace paths are unsafe.');
    }
  }

  function publish() {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // Notification listeners must never disrupt run lifecycle transitions.
      }
    }
  }

  /** @param {string} runId */
  function rememberRunId(runId) {
    seenRunIds.add(runId);
    if (seenRunIds.size > MAX_SEEN_RUN_IDS) {
      const oldest = seenRunIds.values().next().value;
      if (oldest !== undefined) seenRunIds.delete(oldest);
    }
  }

  /**
   * @param {ActiveRunRecord} activeRun
   * @param {ReturnType<typeof createRunStartedEvent | typeof createRunFinishedEvent | typeof createRunErrorEvent | typeof createA2uiActivitySnapshotEvent>} event
   */
  function broadcastEvent(activeRun, event) {
    for (const sub of [...activeRun.subscribers]) {
      if (sub.closed) continue;
      if (sub.onEvent) {
        try {
          sub.onEvent(event);
        } catch {
          sub.closed = true;
          activeRun.subscribers.delete(sub);
        }
      }
    }
  }

  /** @param {ActiveRunRecord} activeRun */
  function closeSubscribers(activeRun) {
    const subs = [...activeRun.subscribers];
    activeRun.subscribers.clear();
    for (const sub of subs) {
      if (sub.closed) continue;
      sub.closed = true;
      if (sub.onClose) {
        try {
          sub.onClose();
        } catch {
          // Ignore closing callback errors.
        }
      }
    }
  }

  /**
   * Immediately terminate an active run with `RUN_ERROR`, close all SSE
   * subscribers, release any shared host send slot, and notify `/events`
   * listeners. Retains prior valid surface snapshots in the store unless
   * the caller clears the store afterward.
   *
   * @param {ActiveRunRecord} activeRun
   * @param {string} code
   * @param {string} message
   * @param {{ skipStoreFail?: boolean }} [opts]
   */
  function terminateRunWithError(activeRun, code, message, opts = {}) {
    if (activeRun.terminated) return null;
    activeRun.terminated = true;
    activeRuns.delete(activeRun.runId);
    if (!opts.skipStoreFail) {
      try {
        store.failRun({
          threadId: activeRun.threadId,
          surfaceId: activeRun.surfaceId,
          runId: activeRun.runId,
          code,
          message,
        });
      } catch {
        // Entry may already have been cleared by app eviction or session end.
      }
    }
    const errorEvent = createRunErrorEvent({
      threadId: activeRun.threadId,
      runId: activeRun.runId,
      code,
      message,
      timestamp: now(),
    });
    broadcastEvent(activeRun, errorEvent);
    closeSubscribers(activeRun);
    try {
      activeRun.releaseSlot();
    } catch {
      // Slot release is best-effort during cleanup.
    }
    activeRun.resolveDone(errorEvent);
    publish();
    return errorEvent;
  }

  /**
   * Reject cross-app takeover of an existing `(threadId, surfaceId)` entry.
   * Allows pre-run `markUserEdited` entries (`pack === null && appId === null`)
   * and entries already owned by `(pack, appId)`.
   *
   * @param {ReturnType<typeof store.getEntry>} entry
   * @param {string} pack
   * @param {string} appId
   * @param {string} threadId
   * @param {string} surfaceId
   */
  function assertSurfaceOwnership(entry, pack, appId, threadId, surfaceId) {
    if (!entry) return;
    if ((entry.pack !== null || entry.appId !== null)
      && (entry.pack !== pack || entry.appId !== appId)) {
      throw new AguiError(
        'identity_mismatch',
        `Surface "${surfaceId}" in thread "${threadId}" is owned by "${entry.pack}/${entry.appId}", not "${pack}/${appId}".`,
      );
    }
  }

  /**
   * Evict all stored entries for `(pack, appId)` and terminate every active
   * run belonging to that app. Clears store state before firing subscriber
   * callbacks so `onEvent(RUN_ERROR)`, `onClose()`, and `subscribe()` observe
   * the evicted state immediately.
   * @param {string} pack
   * @param {string} appId
   */
  function evictApp(pack, appId) {
    const evicted = store.clearByApp({ pack, appId });
    let terminated = 0;
    for (const activeRun of [...activeRuns.values()]) {
      if (activeRun.pack === pack && activeRun.appId === appId) {
        if (terminateRunWithError(
          activeRun,
          'app_changed',
          'Installed mini-app changed or was removed.',
          { skipStoreFail: true },
        )) {
          terminated += 1;
        }
      }
    }
    if (evicted > 0 && terminated === 0) publish();
    return evicted;
  }

  /**
   * Evict stale stored entries and terminate stale active runs for
   * `(pack, appId)` whose revision differs from `currentRevision`, leaving
   * entries and active runs on `currentRevision` intact. Clears store state
   * before firing termination callbacks.
   *
   * @param {string} pack
   * @param {string} appId
   * @param {string} currentRevision
   * @param {string} [message]
   */
  function evictStaleAppRevision(
    pack,
    appId,
    currentRevision,
    message = 'Installed mini-app revision changed.',
  ) {
    const evicted = store.clearStaleAppRevision({ pack, appId, currentRevision });
    let terminated = 0;
    for (const activeRun of [...activeRuns.values()]) {
      if (activeRun.pack === pack && activeRun.appId === appId
        && activeRun.appRevision !== currentRevision) {
        if (terminateRunWithError(
          activeRun,
          'app_changed',
          message,
          { skipStoreFail: true },
        )) {
          terminated += 1;
        }
      }
    }
    if (evicted > 0 && terminated === 0) publish();
    return { evicted, terminated };
  }

  /**
   * Reconcile in-memory state after `verifyPackAppInvocation` rejects with
   * `not_found` or `app_changed`.
   * - `not_found`: unconditionally evicts `(pack, appId)`.
   * - `app_changed`: checks live disk state via `readInstalledPackApps` so a
   *   stale client request evicts only stale revisions (or the whole app if
   *   absent on disk) without harming valid live-revision runs or surfaces.
   *
   * @param {string} pack
   * @param {string} appId
   * @param {unknown} error
   */
  function reconcileAfterVerifyError(pack, appId, error) {
    if (!(error instanceof PackAppsRuntimeError)) return;
    if (error.code === 'not_found') {
      evictApp(pack, appId);
      return;
    }
    if (error.code === 'app_changed') {
      const installed = readInstalledPackApps(workspaceRoot);
      const live = installed.items.find((item) => item.pack === pack && item.id === appId);
      if (!live) {
        evictApp(pack, appId);
      } else {
        evictStaleAppRevision(
          pack,
          appId,
          live.revision,
          'Installed mini-app changed or was removed.',
        );
      }
    }
  }

  /**
   * Re-verify that an active run's installed pack mini-app still exists at the
   * exact verified revision and declares all active routes. Terminates the run
   * with `RUN_ERROR (app_changed)` and clears stale app entries from memory on
   * drift.
   *
   * @param {ActiveRunRecord} activeRun
   * @returns {boolean}
   */
  function verifyLiveAppRevision(activeRun) {
    const installed = readInstalledPackApps(workspaceRoot);
    const live = installed.items.find(
      (item) => item.pack === activeRun.pack && item.id === activeRun.appId,
    );
    const routesStillDeclared = Boolean(live) && activeRun.routes.every((route) =>
      live.routes.some((candidate) => candidate.kind === route.kind && candidate.name === route.name),
    );
    if (!live || !routesStillDeclared) {
      evictApp(activeRun.pack, activeRun.appId);
      return false;
    }
    if (live.revision !== activeRun.appRevision) {
      evictStaleAppRevision(
        activeRun.pack,
        activeRun.appId,
        live.revision,
        'Installed mini-app changed or was removed.',
      );
      return false;
    }
    return true;
  }

  /**
   * Reconcile all stored surfaces and active runs against live installed pack
   * mini-apps in `.dude/metadata/profile.md`, terminating any active run and
   * evicting any stored surface whose app was refreshed or removed.
   *
   * @returns {{ evicted: number, terminated: number }}
   */
  function reconcileInstalledApps() {
    if (closed) return { evicted: 0, terminated: 0 };
    try {
      checkRoot();
    } catch {
      const terminated = activeRuns.size;
      const evicted = store.listEntries().length;
      dispose('workspace_changed');
      return { evicted, terminated };
    }

    const installed = readInstalledPackApps(workspaceRoot);
    /** @type {Map<string, string>} */
    const liveRevisions = new Map();
    for (const item of installed.items) {
      liveRevisions.set(`${item.pack}/${item.id}`, item.revision);
    }

    /** @type {Map<string, { pack: string, appId: string }>} */
    const storedApps = new Map();
    for (const entry of store.listEntries()) {
      if (entry.pack && entry.appId) {
        storedApps.set(`${entry.pack}/${entry.appId}`, { pack: entry.pack, appId: entry.appId });
      }
    }

    let evicted = 0;
    for (const [key, { pack, appId }] of storedApps.entries()) {
      const liveRev = liveRevisions.get(key);
      if (!liveRev) {
        evicted += store.clearByApp({ pack, appId });
      } else {
        evicted += store.clearStaleAppRevision({ pack, appId, currentRevision: liveRev });
      }
    }

    let terminated = 0;
    for (const activeRun of [...activeRuns.values()]) {
      const key = `${activeRun.pack}/${activeRun.appId}`;
      const liveRev = liveRevisions.get(key);
      if (liveRev !== activeRun.appRevision) {
        if (terminateRunWithError(
          activeRun,
          'app_changed',
          'Installed mini-app changed or was removed.',
          { skipStoreFail: true },
        )) {
          terminated += 1;
        }
      }
    }

    if (evicted > 0 && terminated === 0) publish();
    return { evicted, terminated };
  }

  /**
   * Bind the single host session adapter. Re-binding disposes this provider
   * generation (`session_changed`); binding an invalid/null adapter leaves the
   * coordinator cleanly unavailable without throwing.
   * @param {HostSessionAdapter | null} adapter
   */
  function bindHost(adapter) {
    if (host || closed) {
      dispose('session_changed');
      return;
    }
    if (!isValidHostAdapter(adapter)) {
      unavailable = 'session_capability_unavailable';
      return;
    }
    host = adapter;
    unavailable = '';
    publish();
  }

  /**
   * Start a verified pack mini-app AG-UI 1.0 run.
   *
   * All admission checks (input validation, live pack authority & revision,
   * route/mode/file verification, surface busy lock, and host send slot) run
   * BEFORE emitting `RUN_STARTED`, so pre-stream callers receive clean typed
   * errors without opening an SSE stream.
   *
   * Once admitted, streams `RUN_STARTED`, dispatches the minimal pointer-only
   * prompt through `host.sendImmediate(prompt)`, and guarantees terminal
   * `RUN_ERROR` emission if dispatch fails or times out.
   *
   * @param {unknown} rawInput
   * @param {{
   *   signal?: AbortSignal,
   *   onEvent?: (event: ReturnType<typeof createRunStartedEvent | typeof createRunFinishedEvent | typeof createRunErrorEvent | typeof createA2uiActivitySnapshotEvent>) => void,
   *   onClose?: () => void,
   * }} [options]
   */
  async function startRun(rawInput, options = {}) {
    const { signal, onEvent, onClose } = options;
    if (closed || !host || unavailable) {
      throw new AguiRunError('unavailable', 503, 'Host session is unavailable.', unavailable || 'provider_unavailable');
    }
    checkRoot();
    if (signal?.aborted) {
      throw new AguiRunError('unavailable', 503, 'Run request was cancelled.', 'cancelled');
    }

    const input = validateRunAgentInput(rawInput);
    const forwardedProps = /** @type {{
      dudeApp?: {
        pack: string,
        appId: string,
        appRevision: string,
        surfaceId?: string,
        route?: { kind: 'skill' | 'agent', name: string },
        mode?: string,
        input?: string,
        files?: Array<{ name: string, mimeType: string, content: string }>,
        userEditedPaths?: string[],
      },
      a2uiAction?: ReturnType<typeof import('./a2ui.mjs').validateA2uiAction>,
      a2uiRendererCapabilities?: Readonly<{ '1.0'?: { supportedCatalogIds: readonly string[] } }>,
    }} */ (input.forwardedProps);

    if (!forwardedProps.dudeApp) {
      throw new AguiError('invalid_input', 'RunAgentInput.forwardedProps.dudeApp is required for mini-app runs.');
    }
    const dudeApp = forwardedProps.dudeApp;
    const a2uiAction = forwardedProps.a2uiAction ?? null;
    const a2uiRendererCapabilities = forwardedProps.a2uiRendererCapabilities ?? null;

    /** @type {Record<string, unknown>} */
    const appInvocation = {
      pack: dudeApp.pack,
      appId: dudeApp.appId,
      appRevision: dudeApp.appRevision,
      ...(dudeApp.route !== undefined ? { route: dudeApp.route } : {}),
      ...(dudeApp.mode !== undefined ? { mode: dudeApp.mode } : {}),
      ...(dudeApp.input !== undefined ? { input: dudeApp.input } : {}),
      ...(dudeApp.files !== undefined ? { files: dudeApp.files } : {}),
    };

    /** @type {import('./pack-apps.mjs').VerifiedPackAppInvocation} */
    let verified;
    try {
      verified = verifyPackAppInvocation(workspaceRoot, appInvocation);
    } catch (error) {
      reconcileAfterVerifyError(dudeApp.pack, dudeApp.appId, error);
      throw error;
    }

    const surfaceId = dudeApp.surfaceId ?? a2uiAction?.action.surfaceId ?? `${verified.pack}:${verified.appId}`;

    // Evict any stale entries or active runs for this app before checking ownership/busy status.
    evictStaleAppRevision(verified.pack, verified.appId, verified.appRevision);

    if (activeRuns.has(input.runId)) {
      throw new AguiError('run_busy', `Run "${input.runId}" is already active.`);
    }
    const priorEntry = store.getEntry(input.threadId, surfaceId);
    assertSurfaceOwnership(priorEntry, verified.pack, verified.appId, input.threadId, surfaceId);
    if (priorEntry?.activeRun !== null && priorEntry?.activeRun !== undefined) {
      throw new AguiError(
        'run_busy',
        `Surface "${surfaceId}" in thread "${input.threadId}" already has active run "${priorEntry.activeRun.runId}".`,
      );
    }

    /** @type {() => void} */
    let releaseSlot = () => {};
    /** @type {HostSessionAdapter} */
    let activeHost;

    if (needsYou) {
      /** @type {Awaited<ReturnType<NeedsYouSendSlotHost['acquireHostSendSlot']>>} */
      let slot;
      try {
        slot = await needsYou.acquireHostSendSlot({ signal });
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'identity_mismatch') {
          throw new AguiRunError('identity_mismatch', 409, 'Workspace root identity changed.');
        }
        throw new AguiRunError('unavailable', 503, 'Host session is unavailable.');
      }
      if (!slot.ok) {
        if (slot.status === 'blocked_by_pending') {
          throw new AguiRunError('blocked_by_pending', 409, 'Session is waiting on a pending human or handoff action.', slot.reason);
        }
        if (slot.status === 'busy') {
          throw new AguiRunError('busy', 409, 'Host session is currently busy.', slot.reason);
        }
        throw new AguiRunError('unavailable', 503, 'Host session is unavailable.', slot.reason);
      }
      releaseSlot = slot.release;
      try {
        if (closed || !host || unavailable) {
          throw new AguiRunError('unavailable', 503, 'Host session is unavailable.', unavailable || 'provider_unavailable');
        }
        checkRoot();
        if (signal?.aborted) {
          throw new AguiRunError('unavailable', 503, 'Run request was cancelled.', 'cancelled');
        }
        if (host.sessionId !== slot.sessionId) {
          throw new AguiRunError('identity_mismatch', 409, 'Host session identity mismatch.');
        }
        // Re-verify live app authority after async queue check.
        try {
          verified = verifyPackAppInvocation(workspaceRoot, appInvocation);
        } catch (error) {
          reconcileAfterVerifyError(dudeApp.pack, dudeApp.appId, error);
          throw error;
        }
        activeHost = slot.host;
      } catch (error) {
        releaseSlot();
        throw error;
      }
    } else {
      if (closed || !host || unavailable) {
        throw new AguiRunError('unavailable', 503, 'Host session is unavailable.', unavailable || 'provider_unavailable');
      }
      checkRoot();
      activeHost = host;
    }

    // Extract any client-supplied user-edited values (including explicit deletions
    // where the pointer resolves to `undefined` in `input.state`) matching `userEditedPaths`.
    /** @type {Record<string, unknown> | undefined} */
    let userEditedValues;
    if (dudeApp.userEditedPaths !== undefined && dudeApp.userEditedPaths.length > 0 && isPlainObject(input.state)) {
      /** @type {Record<string, unknown>} */
      const extracted = {};
      for (const ptr of dudeApp.userEditedPaths) {
        extracted[ptr] = getPointer(input.state, ptr);
      }
      userEditedValues = extracted;
    }

    const snapshotMessageId = `a2ui-${randomUUID()}`;
    /** @type {unknown[]} */
    let priorOperations = [];
    const isDeclarativeSeed = verified.kind === 'declarative'
      && Array.isArray(verified.initialSurface)
      && verified.initialSurface.length > 0
      && surfaceId === `${verified.pack}:${verified.appId}`;
    /** @type {Readonly<Record<string, unknown>> | null} */
    let initialDataModel = null;

    try {
      if (activeRuns.has(input.runId)) {
        throw new AguiError('run_busy', `Run "${input.runId}" is already active.`);
      }
      const latestBeforeStart = store.getEntry(input.threadId, surfaceId);
      assertSurfaceOwnership(latestBeforeStart, verified.pack, verified.appId, input.threadId, surfaceId);
      // Turn-boundary compaction: collapse prior completed surface history into one
      // materialized `createSurface` baseline so multi-turn iteration never hits the
      // 256-operation or 256 KiB payload ceiling while still preserving `userEditedPaths`.
      const rawBeforeStart = store.getRawSurface(input.threadId, surfaceId);
      /** @type {Readonly<import('./a2ui.mjs').A2uiRawSurfaceState> | null} */
      let seededRaw = null;
      /** @type {Readonly<import('./a2ui.mjs').A2uiSurface> | undefined} */
      let seededSurface;
      if (isDeclarativeSeed && verified.initialSurface) {
        const parsedInitial = parseA2uiMessages(verified.initialSurface, {
          registry,
          allowPartialDegradation: true,
          allowIncomplete: false,
          maxPayloadBytes: AGUI_LIMITS.maxPayloadBytes,
          maxStringBytes: AGUI_LIMITS.maxPayloadBytes,
        });
        seededRaw = Object.hasOwn(parsedInitial.rawSurfacesById, surfaceId)
          ? parsedInitial.rawSurfacesById[surfaceId]
          : null;
        seededSurface = parsedInitial.surfacesById[surfaceId];
        initialDataModel = seededRaw ? seededRaw.dataModel : null;
      }
      if (rawBeforeStart) {
        const components = listUsedComponents(rawBeforeStart, registry);
        /** @type {Record<string, unknown>} */
        const createPayload = {
          surfaceId,
          catalogId: rawBeforeStart.catalogId,
          ...(components.length > 0 ? { components } : {}),
          dataModel: rawBeforeStart.dataModel,
        };
        priorOperations = [{ version: '1.0', createSurface: createPayload }];
      } else if (seededRaw) {
        let components = listUsedComponents(seededRaw, registry);
        let seededDataModel = seededRaw.dataModel;
        if (userEditedValues) {
          try {
            const editedDataModel = overlayPointerValues(seededRaw.dataModel, userEditedValues);
            if (seededSurface) components = keepFreeSliders(components, seededSurface, editedDataModel, registry);
            seededDataModel = editedDataModel;
          } catch {
            // Defer authoritative userEditedValues validation to store.startRun below;
            // if valid on its own, fall back to the declared baseline and let applySnapshot overlay edits.
            seededDataModel = seededRaw.dataModel;
          }
        }
        /** @type {Record<string, unknown>} */
        let seededCreateOp = {
          version: '1.0',
          createSurface: {
            surfaceId,
            catalogId: seededRaw.catalogId,
            ...(components.length > 0 ? { components } : {}),
            dataModel: seededDataModel,
          },
        };
        if (Buffer.byteLength(JSON.stringify(seededCreateOp), 'utf8') > Math.floor(AGUI_LIMITS.maxPayloadBytes / 2)) {
          seededCreateOp = {
            version: '1.0',
            createSurface: {
              surfaceId,
              catalogId: seededRaw.catalogId,
              ...(components.length > 0 ? { components } : {}),
              dataModel: seededRaw.dataModel,
            },
          };
        }
        priorOperations = [seededCreateOp];
      } else {
        priorOperations = [];
      }
      store.startRun({
        threadId: input.threadId,
        surfaceId,
        runId: input.runId,
        messageId: snapshotMessageId,
        pack: verified.pack,
        appId: verified.appId,
        appRevision: verified.appRevision,
        ...(userEditedValues !== undefined ? { userEditedValues } : {}),
        ...(dudeApp.userEditedPaths !== undefined ? { userEditedPaths: dudeApp.userEditedPaths } : {}),
      });
    } catch (error) {
      releaseSlot();
      throw error;
    }

    /** @type {(event: ReturnType<typeof createRunFinishedEvent | typeof createRunErrorEvent>) => void} */
    let resolveDone = () => {};
    const donePromise = new Promise((resolve) => {
      resolveDone = resolve;
    });

    /** @type {RunSubscriber} */
    const initialSubscriber = {
      onEvent: typeof onEvent === 'function' ? onEvent : null,
      onClose: typeof onClose === 'function' ? onClose : null,
      closed: false,
    };

    /** @type {ActiveRunRecord} */
    const activeRun = {
      runId: input.runId,
      threadId: input.threadId,
      surfaceId,
      sessionId: activeHost.sessionId,
      workspaceId,
      providerGeneration,
      pack: verified.pack,
      appId: verified.appId,
      appKind: verified.kind,
      appName: verified.name,
      appRevision: verified.appRevision,
      initialSurface: isDeclarativeSeed ? verified.initialSurface : null,
      initialDataModel,
      routes: verified.routes,
      mode: verified.mode,
      modeLabel: verified.modeLabel,
      inputText: verified.input,
      files: verified.files,
      a2uiAction,
      a2uiRendererCapabilities,
      userEditedPaths: dudeApp.userEditedPaths ? [...dudeApp.userEditedPaths] : [],
      snapshotMessageId,
      operations: priorOperations,
      emittedCount: 0,
      refusedEmitCount: 0,
      eventCount: 1,
      usedToolCallIds: new Set(),
      dispatchStarted: false,
      terminated: false,
      subscribers: new Set([initialSubscriber]),
      releaseSlot,
      donePromise,
      resolveDone,
    };

    rememberRunId(activeRun.runId);
    activeRuns.set(activeRun.runId, activeRun);

    const startedEvent = createRunStartedEvent({
      threadId: activeRun.threadId,
      runId: activeRun.runId,
      ...(input.parentRunId !== undefined ? { parentRunId: /** @type {string} */ (input.parentRunId) } : {}),
      timestamp: now(),
    });
    broadcastEvent(activeRun, startedEvent);
    publish();

    if (!activeRun.terminated) {
      const prompt = buildPointerPrompt({
        runId: activeRun.runId,
        threadId: activeRun.threadId,
        surfaceId: activeRun.surfaceId,
        pack: activeRun.pack,
        appId: activeRun.appId,
      });

      // Dispatch is bounded by provider lifetime + dispatchTimeoutMs, NOT by the
      // HTTP client's disconnect signal so tab switches never cancel an active run.
      activeRun.dispatchStarted = true;
      const dispatchSignal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(dispatchTimeoutMs)]);
      try {
        await bounded(activeHost.sendImmediate(prompt), dispatchSignal);
      } catch {
        if (!activeRun.terminated) {
          // Host transport exceptions can echo prompts; expose only an owned message.
          terminateRunWithError(
            activeRun,
            'dispatch_failed',
            'Failed to dispatch mini-app run to host session.',
          );
        }
      }
    }

    return Object.freeze({
      runId: activeRun.runId,
      threadId: activeRun.threadId,
      surfaceId: activeRun.surfaceId,
      detach() {
        initialSubscriber.closed = true;
        activeRun.subscribers.delete(initialSubscriber);
      },
      done: activeRun.donePromise,
    });
  }

  /**
   * Apply and broadcast validated A2UI 1.0 operations for `emit` or `finish`.
   * @param {ActiveRunRecord} activeRun
   * @param {unknown[]} operations
   */
  function applyAndBroadcastOperations(activeRun, operations) {
    if (!Array.isArray(operations) || operations.length === 0 || operations.length > MAX_OPERATIONS_PER_CALL) {
      throw new AguiError(
        'invalid_input',
        `operations must be a non-empty array of at most ${MAX_OPERATIONS_PER_CALL} A2UI operations.`,
      );
    }
    // Always keep one event slot reserved for the terminal RUN_FINISHED/RUN_ERROR event.
    if (activeRun.eventCount + 1 >= AGUI_LIMITS.maxEventsPerRun) {
      throw new AguiError('capacity', `Run "${activeRun.runId}" exceeded maxEventsPerRun (${AGUI_LIMITS.maxEventsPerRun}).`);
    }

    assertOperationsTargetSurface(operations, activeRun.surfaceId);

    const isReset = isCreateSurfaceOperation(operations[0]) && activeRun.operations.length > 0;
    const nextOperations = isCreateSurfaceOperation(operations[0])
      ? operations.slice()
      : [...activeRun.operations, ...operations];
    if (nextOperations.length > AGUI_LIMITS.maxOperationsPerSurface) {
      throw new AguiError(
        'invalid_a2ui_operation',
        `Surface "${activeRun.surfaceId}" exceeds maxOperationsPerSurface (${AGUI_LIMITS.maxOperationsPerSurface}).`,
      );
    }

    const nextMessageId = isReset ? `a2ui-${randomUUID()}` : activeRun.snapshotMessageId;

    const snapshot = createA2uiActivitySnapshotEvent(
      {
        messageId: nextMessageId,
        operations: nextOperations,
        replace: true,
        timestamp: now(),
      },
      {
        registry,
        allowPartialDegradation: true,
        allowIncomplete: true,
      },
    );

    const applied = store.applySnapshot({
      threadId: activeRun.threadId,
      surfaceId: activeRun.surfaceId,
      runId: activeRun.runId,
      snapshot,
      registry,
      allowPartialDegradation: true,
      allowIncomplete: true,
    });

    activeRun.snapshotMessageId = nextMessageId;
    activeRun.operations = nextOperations;
    activeRun.emittedCount += 1;
    activeRun.eventCount += 1;
    broadcastEvent(activeRun, snapshot);
    publish();
    return applied;
  }

  /**
   * Run-bound `dude_mini_app_run` tool handler. Never throws unhandled
   * exceptions; every refusal returns `{ resultType: 'failure', ... }`.
   *
   * @param {unknown} args
   * @param {ToolInvocation} invocation
   * @returns {Promise<ToolResult>}
   */
  async function invokeTool(args, invocation) {
    try {
      if (closed || !host || unavailable) {
        return toolResult({ status: 'refused', reason: 'host_unavailable' }, 'failure');
      }
      checkRoot();

      if (!invocation || typeof invocation !== 'object'
        || typeof host.sessionId !== 'string'
        || host.sessionId.length === 0
        || invocation.sessionId !== host.sessionId
        || invocation.toolName !== TOOL_NAME
        || typeof invocation.toolCallId !== 'string'
        || invocation.toolCallId.length === 0
        || invocation.toolCallId.length > 256
        || !invocation.signal) {
        return toolResult({ status: 'refused', reason: 'identity_mismatch' }, 'failure');
      }
      if (invocation.signal.aborted) {
        return toolResult({ status: 'refused', reason: 'cancelled' }, 'failure');
      }

      if (!isPlainObject(args)) {
        throw new AguiError('invalid_input', 'Tool arguments must be a plain object.');
      }
      assertNoUnsafeKeys(args);

      let serialized;
      try {
        serialized = JSON.stringify(args);
      } catch {
        throw new AguiError('invalid_input', 'Tool arguments must be JSON-serializable.');
      }
      if (serialized === undefined || Buffer.byteLength(serialized, 'utf8') > AGUI_LIMITS.maxPayloadBytes) {
        throw new AguiError('payload_too_large', `Tool arguments exceed maximum size of ${AGUI_LIMITS.maxPayloadBytes} bytes.`);
      }

      const ownKeys = Object.getOwnPropertyNames(args);
      for (const key of ownKeys) {
        if (!TOOL_ALLOWED_KEYS.includes(key)) {
          throw new AguiError('invalid_input', `Unexpected tool argument "${key}".`);
        }
      }

      const op = args.op;
      if (op !== 'read' && op !== 'emit' && op !== 'finish' && op !== 'fail') {
        throw new AguiError('invalid_input', 'op must be one of "read", "emit", "finish", or "fail".');
      }
      const runId = checkId(args.runId, 'runId');

      const activeRun = activeRuns.get(runId);
      if (!activeRun || activeRun.terminated) {
        const reason = seenRunIds.has(runId) ? 'run_not_active' : 'unknown_run';
        return toolResult({ status: 'refused', reason }, 'failure');
      }

      if (activeRun.sessionId !== invocation.sessionId
        || activeRun.workspaceId !== workspaceId
        || activeRun.providerGeneration !== providerGeneration) {
        return toolResult({ status: 'refused', reason: 'identity_mismatch' }, 'failure');
      }

      if (activeRun.usedToolCallIds.has(invocation.toolCallId)) {
        return toolResult({ status: 'refused', reason: 'duplicate_tool_call' }, 'failure');
      }
      if (activeRun.usedToolCallIds.size >= MAX_TOOL_CALL_IDS_PER_RUN) {
        return toolResult({ status: 'refused', reason: 'capacity' }, 'failure');
      }

      const liveEntry = store.getEntry(activeRun.threadId, activeRun.surfaceId);
      if (!liveEntry || liveEntry.activeRun?.runId !== runId) {
        return toolResult({ status: 'refused', reason: 'run_not_active' }, 'failure');
      }

      if (!verifyLiveAppRevision(activeRun)) {
        return toolResult({ status: 'refused', reason: 'app_changed' }, 'failure');
      }

      if (op === 'read') {
        if (ownKeys.some((key) => key !== 'op' && key !== 'runId')) {
          throw new AguiError('invalid_input', 'op="read" accepts only "op" and "runId".');
        }
        activeRun.usedToolCallIds.add(invocation.toolCallId);
        const registryCatalogIds = registry.supportedCatalogIds;
        const rendererCatalogIds = activeRun.a2uiRendererCapabilities?.['1.0']?.supportedCatalogIds;
        const supportedCatalogIds = Array.isArray(rendererCatalogIds)
          ? registryCatalogIds.filter((cid) => rendererCatalogIds.includes(cid))
          : [...registryCatalogIds];
        let readDataModel = liveEntry.dataModel;
        if (liveEntry.latestSnapshot === null && activeRun.initialDataModel !== null) {
          /** @type {Record<string, unknown>} */
          const editedOverlay = {};
          for (const ptr of liveEntry.userEditedPaths) {
            editedOverlay[ptr] = Object.hasOwn(liveEntry.userEditedValues, ptr)
              ? liveEntry.userEditedValues[ptr]
              : undefined;
          }
          try {
            readDataModel = overlayPointerValues(activeRun.initialDataModel, editedOverlay);
          } catch {
            readDataModel = liveEntry.dataModel;
          }
        }
        return toolResult({
          status: 'ok',
          runId: activeRun.runId,
          threadId: activeRun.threadId,
          surfaceId: activeRun.surfaceId,
          workspaceId: activeRun.workspaceId,
          sessionId: activeRun.sessionId,
          providerGeneration: activeRun.providerGeneration,
          pack: activeRun.pack,
          appId: activeRun.appId,
          appKind: activeRun.appKind,
          name: activeRun.appName,
          appRevision: activeRun.appRevision,
          routes: activeRun.routes,
          mode: activeRun.mode,
          modeLabel: activeRun.modeLabel,
          input: activeRun.inputText,
          files: activeRun.files,
          a2uiAction: activeRun.a2uiAction,
          a2uiRendererCapabilities: activeRun.a2uiRendererCapabilities,
          supportedCatalogIds,
          surfaceSeeded: activeRun.operations.length > 0,
          initialSurface: activeRun.initialSurface,
          userEditedPaths: liveEntry.userEditedPaths,
          latestSnapshot: liveEntry.latestSnapshot,
          dataModel: readDataModel,
        });
      }

      if (op === 'emit') {
        let applied;
        try {
          if (ownKeys.some((key) => key !== 'op' && key !== 'runId' && key !== 'operations')) {
            throw new AguiError('invalid_input', 'op="emit" accepts only "op", "runId", and "operations".');
          }
          if (!Object.hasOwn(args, 'operations')) {
            throw new AguiError('invalid_input', 'op="emit" requires "operations".');
          }
          applied = applyAndBroadcastOperations(activeRun, /** @type {unknown[]} */ (args.operations));
        } catch (error) {
          activeRun.refusedEmitCount += 1;
          throw error;
        }
        activeRun.usedToolCallIds.add(invocation.toolCallId);
        return toolResult({
          status: 'emitted',
          runId: activeRun.runId,
          surfaceId: activeRun.surfaceId,
          appliedOperationCount: applied.entry.appliedOperationCount,
          newOperationCount: applied.appliedCount,
        });
      }

      if (op === 'finish') {
        if (ownKeys.some((key) => key !== 'op' && key !== 'runId' && key !== 'operations' && key !== 'summary')) {
          throw new AguiError('invalid_input', 'op="finish" accepts only "op", "runId", optional "operations", and optional "summary".');
        }
        const summary = args.summary === undefined
          ? undefined
          : checkText(args.summary, 'summary', MAX_SUMMARY_BYTES);

        if (args.operations !== undefined) {
          try {
            applyAndBroadcastOperations(activeRun, /** @type {unknown[]} */ (args.operations));
          } catch (error) {
            activeRun.refusedEmitCount += 1;
            throw error;
          }
        } else if (activeRun.emittedCount === 0 && (activeRun.a2uiAction !== null || activeRun.refusedEmitCount > 0)) {
          throw new AguiError(
            'no_operations_emitted',
            'Cannot finish this mini-app run before at least one A2UI operation has been applied. Pass operations to op="emit" or op="finish", or call op="fail" if the run cannot complete.',
          );
        }

        const resultPayload = summary !== undefined ? { summary } : undefined;
        store.finishRun({
          threadId: activeRun.threadId,
          surfaceId: activeRun.surfaceId,
          runId: activeRun.runId,
          ...(resultPayload !== undefined ? { result: resultPayload } : {}),
        });

        const finishedEvent = createRunFinishedEvent({
          threadId: activeRun.threadId,
          runId: activeRun.runId,
          ...(resultPayload !== undefined ? { result: resultPayload } : {}),
          timestamp: now(),
        });

        activeRun.usedToolCallIds.add(invocation.toolCallId);
        activeRun.terminated = true;
        activeRuns.delete(activeRun.runId);
        broadcastEvent(activeRun, finishedEvent);
        closeSubscribers(activeRun);
        try {
          activeRun.releaseSlot();
        } catch {
          // Best-effort release.
        }
        activeRun.resolveDone(finishedEvent);
        publish();

        return toolResult({
          status: 'finished',
          runId: activeRun.runId,
          surfaceId: activeRun.surfaceId,
          ...(summary !== undefined ? { summary } : {}),
        });
      }

      // op === 'fail'
      if (ownKeys.some((key) => key !== 'op' && key !== 'runId' && key !== 'errorMessage' && key !== 'errorCode')) {
        throw new AguiError('invalid_input', 'op="fail" accepts only "op", "runId", "errorMessage", and optional "errorCode".');
      }
      if (!Object.hasOwn(args, 'errorMessage')) {
        throw new AguiError('invalid_input', 'op="fail" requires "errorMessage".');
      }
      const errorMessage = checkText(args.errorMessage, 'errorMessage', MAX_ERROR_MESSAGE_BYTES);
      const errorCode = args.errorCode === undefined
        ? 'run_failed'
        : checkId(args.errorCode, 'errorCode', MAX_ERROR_CODE_BYTES);

      activeRun.usedToolCallIds.add(invocation.toolCallId);
      terminateRunWithError(activeRun, errorCode, errorMessage);
      return toolResult({
        status: 'failed',
        runId: activeRun.runId,
        surfaceId: activeRun.surfaceId,
        code: errorCode,
      });
    } catch (error) {
      const isOwnedError = error instanceof AguiError
        || error instanceof AguiRunError
        || error instanceof PackAppsRuntimeError;
      const reason = error instanceof AguiError
        ? error.code
        : error instanceof AguiRunError
          ? error.code
          : error instanceof PackAppsRuntimeError
            ? error.code
            : 'invalid_input';
      /** @type {Record<string, unknown>} */
      const payload = { status: 'refused', reason };
      if (isOwnedError) {
        if (error instanceof AguiError && error.detailCode) {
          payload.a2uiCode = error.detailCode;
        }
        const message = sanitizeRefusalMessage(error.message);
        if (message.length > 0) {
          payload.message = message;
        }
      }
      return toolResult(payload, 'failure');
    }
  }

  /**
   * Observe host-agnostic lifecycle events and guarantee immediate `RUN_ERROR`
   * termination so an active run can never hang.
   * @param {HostSessionEvent | null | undefined} hostEvent
   */
  function onHostEvent(hostEvent) {
    if (closed || !hostEvent || !isValidHostEvent(hostEvent)) return;

    if (hostEvent.type === 'context_changed') {
      if (path.resolve(hostEvent.cwd) !== workspaceRoot) {
        dispose('workspace_changed');
      }
      return;
    }

    if (hostEvent.type === 'shutdown') {
      dispose('session_ended');
      return;
    }

    if (hostEvent.type === 'abort') {
      for (const activeRun of [...activeRuns.values()]) {
        terminateRunWithError(
          activeRun,
          'run_aborted',
          'Host session aborted before the mini-app run finished.',
        );
      }
      return;
    }

    if (hostEvent.type === 'error') {
      for (const activeRun of [...activeRuns.values()]) {
        terminateRunWithError(
          activeRun,
          'session_error',
          'Host session encountered an error before the mini-app run finished.',
        );
      }
      return;
    }

    if (hostEvent.type === 'idle') {
      for (const activeRun of [...activeRuns.values()]) {
        if (activeRun.dispatchStarted) {
          terminateRunWithError(
            activeRun,
            'session_idle_without_result',
            'Host session became idle before the mini-app run called finish or fail.',
          );
        }
      }
    }
  }

  /**
   * Dispose the coordinator: fail every active run with `RUN_ERROR`, close SSE
   * streams, release host send slots, and clear all in-memory surface state.
   * @param {string} [reason]
   */
  function dispose(reason = 'provider_ended') {
    if (closed) return;
    closed = true;
    unavailable = reason;
    lifetime.abort();
    const safeCode = ID_RE.test(reason) && Buffer.byteLength(reason, 'utf8') <= MAX_ERROR_CODE_BYTES
      ? reason
      : 'provider_ended';
    store.clearAll();
    let terminated = 0;
    for (const activeRun of [...activeRuns.values()]) {
      if (terminateRunWithError(
        activeRun,
        safeCode,
        `Mini-app run terminated because the session ended (${safeCode}).`,
        { skipStoreFail: true },
      )) {
        terminated += 1;
      }
    }
    if (terminated === 0) publish();
  }

  return Object.freeze({
    registry,
    tool: {
      name: TOOL_NAME,
      description: 'Read verified routes, literal user input, read-only dropped file copies, and current surface state for an active Dude Canvas pack mini-app AG-UI run; emit validated A2UI 1.0 surface operations; and finish or fail the run. Pass final operations directly in finish, or wait for emit to return status="emitted" before calling finish (never in parallel). Strictly bound to the exact active runId, session, workspace, surfaceId, and installed app revision.',
      parameters: AGUI_RUN_TOOL_PARAMETERS,
      handler: invokeTool,
    },
    bindHost,
    onHostEvent,
    startRun,
    reconcileInstalledApps,
    /** @param {string} threadId @param {string} surfaceId */
    getSurface(threadId, surfaceId) {
      return store.getEntry(threadId, surfaceId);
    },
    /** @param {{ threadId?: string, pack?: string, appId?: string }} [filter] */
    listSurfaces(filter) {
      return store.listEntries(filter);
    },
    /** @param {{ threadId: string, surfaceId: string, pointer: string, value: unknown }} params */
    markUserEdited(params) {
      const entry = store.markUserEdited(params);
      publish();
      return entry;
    },
    /** @param {{ threadId: string, surfaceId: string, pointers?: readonly string[] }} params */
    clearUserEdited(params) {
      const entry = store.clearUserEdited(params);
      if (entry) publish();
      return entry;
    },
    /** @param {string} candidate */
    matchesRoot(candidate) {
      return path.resolve(candidate) === workspaceRoot;
    },
    /** @param {() => void} listener */
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    read() {
      return deepFreeze({
        workspaceId,
        sessionId: host?.sessionId ?? null,
        providerGeneration,
        available: !closed && Boolean(host) && !unavailable,
        unavailable: unavailable || null,
        activeRunIds: [...activeRuns.keys()],
      });
    },
    dispose,
  });
}
