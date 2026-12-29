// @ts-check
/**
 * Thin swappable Copilot host session adapter.
 *
 * Isolates all Copilot-specific session transport (`session.send` with
 * immediate mode, `rpc.queue.pendingItems`, optional `rpc.metadata`, and
 * Copilot event-name normalization) behind a narrow host-agnostic
 * `HostSessionAdapter` / `HostSessionEvent` contract so core runtime modules
 * (`needs-you.mjs`, `ag-ui-runs.mjs`, `canvas-server.mjs`) remain completely
 * decoupled from `@github/copilot-sdk`.
 */

/**
 * @typedef {object} HostPendingQueue
 * @property {unknown[]} items
 * @property {unknown[]} steeringMessages
 * @property {number} [inFlightSteeringCount]
 * @property {string} [withdrawableTurnMessageId]
 */

/**
 * @typedef {object} HostIdleMetadataProbe
 * @property {() => Promise<unknown>} [activity]
 * @property {() => Promise<unknown>} [isProcessing]
 */

/**
 * Narrow host-agnostic session transport contract implemented by Copilot
 * (`createCopilotHostAdapter`) or any standalone non-Copilot host backend.
 *
 * @typedef {object} HostSessionAdapter
 * @property {string} hostKind
 * @property {string} sessionId
 * @property {(prompt: string, displayPrompt?: string) => Promise<string>} sendImmediate Chat shows
 *   `displayPrompt` instead of the prompt, and the `user_message` event has it as its content.
 * @property {() => Promise<HostPendingQueue>} readPendingQueue
 * @property {HostIdleMetadataProbe} [probeIdleMetadata]
 * @property {(message: string) => Promise<void>} [log]
 */

/**
 * Narrow host-agnostic lifecycle event union consumed by core runtime modules.
 *
 * `assistant_idle` is the end of a reply, and `idle` comes only once background work has ended, too. A
 * `notification` usually says that a background agent or command has finished. With
 * `isAutopilotContinuation`, the runtime sent the message itself, not the user.
 *
 * @typedef {(
 *   { readonly type: 'context_changed', readonly cwd: string } |
 *   { readonly type: 'shutdown' } |
 *   { readonly type: 'abort' } |
 *   { readonly type: 'error' } |
 *   { readonly type: 'turn_start' } |
 *   { readonly type: 'assistant_idle' } |
 *   { readonly type: 'notification' } |
 *   { readonly type: 'user_message', readonly content: string, readonly messageId: string | null, readonly delivery: string, readonly isAutopilotContinuation?: boolean } |
 *   { readonly type: 'pending_modified' } |
 *   { readonly type: 'idle', readonly id: string | null, readonly aborted: boolean }
 * )} HostSessionEvent
 */

const SIMPLE_HOST_EVENT_TYPES = new Set([
  'shutdown',
  'abort',
  'error',
  'turn_start',
  'assistant_idle',
  'notification',
  'pending_modified',
]);

/**
 * Runtime type guard for a valid narrow `HostSessionAdapter`.
 * @param {unknown} value
 * @returns {value is HostSessionAdapter}
 */
export function isHostSessionAdapter(value) {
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

/**
 * Runtime type guard for a normalized `HostSessionEvent`.
 * Uses exact closed-key checks so raw Copilot SDK events (such as subagent
 * `{ type: 'abort', agentId, data }` events) are never mistaken for normalized
 * root `HostSessionEvent` objects.
 * @param {unknown} value
 * @returns {value is HostSessionEvent}
 */
export function isHostSessionEvent(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = /** @type {Record<string, unknown>} */ (value);
  const keys = Object.keys(candidate);
  const type = candidate.type;
  if (typeof type !== 'string') return false;
  if (SIMPLE_HOST_EVENT_TYPES.has(type)) {
    return keys.length === 1;
  }
  if (type === 'context_changed') {
    return keys.length === 2
      && Object.hasOwn(candidate, 'cwd')
      && typeof candidate.cwd === 'string';
  }
  if (type === 'user_message') {
    return keys.length === (candidate.isAutopilotContinuation === true ? 5 : 4)
      && Object.hasOwn(candidate, 'content')
      && Object.hasOwn(candidate, 'messageId')
      && Object.hasOwn(candidate, 'delivery')
      && typeof candidate.content === 'string'
      && (candidate.messageId === null || typeof candidate.messageId === 'string')
      && typeof candidate.delivery === 'string';
  }
  if (type === 'idle') {
    return keys.length === 3
      && Object.hasOwn(candidate, 'id')
      && Object.hasOwn(candidate, 'aborted')
      && (candidate.id === null || typeof candidate.id === 'string')
      && typeof candidate.aborted === 'boolean';
  }
  return false;
}

/**
 * Wrap a joined Copilot SDK session in the narrow `HostSessionAdapter` contract.
 * Returns `null` when the session lacks required identity, send, or queue
 * inspection capabilities so callers can fall back to read-only mode cleanly.
 *
 * @param {unknown} copilotSession
 * @returns {HostSessionAdapter | null}
 */
export function createCopilotHostAdapter(copilotSession) {
  if (!copilotSession || typeof copilotSession !== 'object' || Array.isArray(copilotSession)) {
    return null;
  }
  const session = /** @type {{
    sessionId?: unknown,
    send?: unknown,
    log?: unknown,
    rpc?: {
      queue?: { pendingItems?: unknown },
      metadata?: { activity?: unknown, isProcessing?: unknown },
    },
  }} */ (copilotSession);

  if (typeof session.sessionId !== 'string' || session.sessionId.length === 0
    || typeof session.send !== 'function'
    || typeof session.rpc?.queue?.pendingItems !== 'function') {
    return null;
  }

  /** @type {HostSessionAdapter} */
  const adapter = {
    hostKind: 'copilot',
    get sessionId() {
      return typeof session.sessionId === 'string' ? session.sessionId : '';
    },
    /** @param {string} prompt @param {string} [displayPrompt] */
    async sendImmediate(prompt, displayPrompt) {
      const send = session.send;
      if (typeof send !== 'function') {
        throw new TypeError('Copilot session.send is not a function.');
      }
      return /** @type {(input: { prompt: string, mode: 'immediate', displayPrompt?: string }) => Promise<string>} */ (send)
        .call(session, { prompt, mode: 'immediate', ...(displayPrompt === undefined ? {} : { displayPrompt }) });
    },
    async readPendingQueue() {
      const queue = session.rpc?.queue;
      if (!queue || typeof queue !== 'object') {
        throw new TypeError('Copilot session.rpc.queue.pendingItems is not a function.');
      }
      const pendingItems = queue.pendingItems;
      if (typeof pendingItems !== 'function') {
        throw new TypeError('Copilot session.rpc.queue.pendingItems is not a function.');
      }
      return /** @type {() => Promise<HostPendingQueue>} */ (pendingItems).call(queue);
    },
    get probeIdleMetadata() {
      const metadata = session.rpc?.metadata;
      if (!metadata || typeof metadata !== 'object') return undefined;
      const hasActivity = typeof metadata.activity === 'function';
      const hasProcessing = typeof metadata.isProcessing === 'function';
      if (!hasActivity && !hasProcessing) return undefined;
      const activityFn = hasActivity ? /** @type {() => unknown} */ (metadata.activity) : null;
      const processingFn = hasProcessing ? /** @type {() => unknown} */ (metadata.isProcessing) : null;
      return Object.freeze({
        ...(activityFn ? { activity: async () => activityFn.call(metadata) } : {}),
        ...(processingFn ? { isProcessing: async () => processingFn.call(metadata) } : {}),
      });
    },
    get log() {
      if (typeof session.log !== 'function') return undefined;
      /** @param {string} message */
      return async (message) => {
        const log = session.log;
        if (typeof log !== 'function') return;
        await /** @type {(msg: string) => Promise<void>} */ (log).call(session, message);
      };
    },
  };

  return Object.freeze(adapter);
}

/**
 * Translate a raw Copilot SDK `SessionEvent` into a host-agnostic
 * `HostSessionEvent`. Subagent events (`Boolean(event.agentId)`) and unrelated
 * event types return `null`.
 *
 * @param {unknown} event
 * @returns {HostSessionEvent | null}
 */
export function normalizeCopilotEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return null;
  const raw = /** @type {{
    id?: unknown,
    type?: unknown,
    agentId?: unknown,
    data?: Record<string, unknown>,
  }} */ (event);
  if (raw.agentId) return null;
  if (typeof raw.type !== 'string') return null;

  switch (raw.type) {
    case 'session.context_changed': {
      const cwd = raw.data?.cwd;
      if (typeof cwd !== 'string') {
        throw new TypeError('session.context_changed requires string data.cwd');
      }
      return Object.freeze({ type: 'context_changed', cwd });
    }
    case 'session.shutdown':
      return Object.freeze({ type: 'shutdown' });
    case 'abort':
      return Object.freeze({ type: 'abort' });
    case 'session.error':
      return Object.freeze({ type: 'error' });
    case 'assistant.turn_start':
      return Object.freeze({ type: 'turn_start' });
    case 'assistant.idle':
      return Object.freeze({ type: 'assistant_idle' });
    case 'system.notification':
      return Object.freeze({ type: 'notification' });
    case 'user.message': {
      const content = typeof raw.data?.content === 'string' ? raw.data.content : '';
      const messageId = typeof raw.data?.messageId === 'string' && raw.data.messageId.length > 0
        ? raw.data.messageId
        : null;
      const delivery = typeof raw.data?.delivery === 'string' ? raw.data.delivery : 'unknown';
      return Object.freeze({ type: 'user_message', content, messageId, delivery,
        ...(raw.data?.isAutopilotContinuation === true ? { isAutopilotContinuation: true } : {}) });
    }
    case 'pending_messages.modified':
      return Object.freeze({ type: 'pending_modified' });
    case 'session.idle': {
      const id = typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : null;
      const aborted = Boolean(raw.data?.aborted);
      return Object.freeze({ type: 'idle', id, aborted });
    }
    default:
      return null;
  }
}
