import { useCallback, useEffect, useRef, useState } from 'react';
import { parseAguiSseChunk } from '../lib/ag-ui.mjs';
import { createMiniAppA2uiRegistry } from '../lib/mini-app-catalog.mjs';

const AGUI_MINI_APP_REGISTRY = createMiniAppA2uiRegistry();

// All state is tab-local. These keys separate browsing from current authority;
// a successor request never inherits a response, consent, or reviewed revision.
export function authorityKey(feed) {
  return feed ? [feed.workspaceId, feed.providerGeneration, feed.sessionId].join('|') : '';
}
export function requestKey(feed, record) {
  return `${authorityKey(feed)}|${record.requestHandle}|${record.request.revision}`;
}

// Add/import wording. Every refusal before a send says so ("not sent"); only an
// uncertain delivery is ever described as possibly sent.
const IMPORT_MESSAGES = {
  idle_required: 'The joined agent must be idle, with no waiting request or queued input. This request was not sent.',
  import_unreconciled: 'Another artifact import needs owner reconciliation. Nothing will be resent.',
  capture_unreconciled: 'A capture needs owner reconciliation before an import can be requested.',
  lifecycle_unreconciled: 'An earlier action needs owner reconciliation before an import can be requested. This request was not sent.',
  import_send_uncertain: 'Delivery could not be confirmed. Wait for Dude to reconcile this request, and do not repeat it.',
  identity_mismatch: 'The workspace or joined provider changed. This request will not be sent again.',
  already_consumed: 'This receipt has already been used. It will not be sent again.',
  not_sent: 'The connection failed before this request was submitted. Nothing was sent; you can request it again.',
  import_receipt_expired: 'This prepared request was never submitted and has expired. Nothing was sent.',
  invalid_input: 'The provider did not accept this source. Nothing was sent.',
};
export const IMPORT_REASONS = {
  unavailable: 'The current workspace and joined provider must be available before requesting an import.',
  disconnected: 'Canvas is reconnecting to the joined session. Nothing is sent until the connection is current.',
  open: 'This import request is still open. Wait for its result; nothing will be resent.',
  permission: 'This import request is waiting for your permission response in Inbox.',
  uncertain: 'Delivery of this import request is uncertain. Wait for Dude to reconcile it; nothing will be resent.',
  capture: 'A capture needs owner reconciliation before an import can be requested.',
  lifecycle: 'An earlier action needs owner reconciliation before an import can be requested.',
  waiter: 'A request is waiting in Inbox. Respond to it before requesting an import.',
  busy: 'The joined agent is busy. Request import becomes available when the session is idle.',
};
// The New work reason, and the refusal of a capture sent while an import is open.
export const IMPORT_IN_PROGRESS = 'An artifact import is in progress or needs owner reconciliation. Your draft stays here.';

const feedDown = data => !data.needs || data.issues.needs || data.needs.coverage.state === 'unavailable';
const findImport = (feed, id) => feed?.importRequests?.find(item => item.importReceipt === id) ?? null;

export function packActionReason(data, operation) {
  if (feedDown(data)) return 'The current workspace must be available to change packs. Nothing is sent.';
  if (!data.connected) return 'Canvas is reconnecting to the workspace. Nothing changes until the connection is current.';
  if ((operation === 'refresh' || operation === 'add-app') && data.packs?.sources?.state === 'unavailable') {
    return 'The saved source list is unreadable, so Refresh cannot choose a source. Remove does not need it.';
  }
  return null;
}

function captureUnreconciled(data) {
  const feed = data.needs;
  return Boolean(feed?.captures.some(record => !record.receipt.acknowledgment && record.phase !== 'unavailable')
    || Object.entries(data.attempts).some(([key, attempt]) => key.startsWith(`${authorityKey(feed)}|capture|`)
      && attempt.phase === 'responding'));
}

function lifecycleUnreconciled(data) {
  const live = item => item.phase === 'sending' || item.phase === 'uncertain';
  return Boolean(
    data.needs?.lifecycleActions?.some(live)
    || data.needs?.packAppActions?.some(live)
    || data.needs?.newWorkSubmissions?.some(live),
  );
}

const importBindingMatches = (record, feed) => Boolean(record?.importReceipt
  && record.receipt?.receiptId === record.importReceipt && record.receipt.owner === 'dude'
  && record.importSource === record.receipt.importSource
  && authorityKey(record.receipt) === authorityKey(feed));

export function importRequestPending(data) {
  const attempt = data.importAttempt, feed = data.needs;
  const own = findImport(feed, attempt?.importReceipt);
  const unsent = attempt?.phase === 'uncertain' && importBindingMatches(own, feed)
    && own.importSource === attempt.source && own.sendStarted === false && ['stale', 'unavailable'].includes(own.phase);
  return Boolean((attempt && !own?.receipt.acknowledgment && !unsent
    && ['preparing', 'submitting', 'admitted', 'delivered', 'uncertain'].includes(attempt.phase)
    && attempt.authority === authorityKey(feed))
    || feed?.importRequests?.some(record => !record.receipt.acknowledgment
      && !['prepared', 'unavailable', 'stale'].includes(record.phase)));
}

/**
 * The reason Request import is unavailable, in the order a person can act on
 * it, or null. Queued input is deliberately absent: only the provider can see
 * it, so a request it refuses for that is reported after the click, not sent.
 */
export function importActionReason(data) {
  if (feedDown(data)) return IMPORT_REASONS.unavailable;
  if (!data.connected) return IMPORT_REASONS.disconnected;
  if (importRequestPending(data)) {
    const phase = importRequestStatus(data)?.phase;
    return phase === 'waiting_permission' ? IMPORT_REASONS.permission
      : phase === 'uncertain' ? IMPORT_REASONS.uncertain : IMPORT_REASONS.open;
  }
  if (captureUnreconciled(data)) return IMPORT_REASONS.capture;
  if (lifecycleUnreconciled(data)) return IMPORT_REASONS.lifecycle;
  if (data.needs.capture.waitingRequests.length) return IMPORT_REASONS.waiter;
  if (!data.needs.capture.idle) return IMPORT_REASONS.busy;
  return null;
}

/**
 * The one import status Add/import shows: this tab's attempt, joined to the
 * provider's record only by the exact receipt, never by source text; or, with no
 * attempt, the provider's latest record. A result is frozen evidence. It stays
 * visible through a reconnect, but the provider replacing or ending its
 * authority leaves no Applied claim behind.
 */
export function importRequestStatus(data) {
  const feed = data.needs, attempt = data.importAttempt;
  const record = attempt ? (attempt.importReceipt ? findImport(feed, attempt.importReceipt) : null)
    : feed?.importRequests?.at(-1) ?? null;
  if (!attempt && !record) return null;
  const source = attempt ? attempt.source : record.importSource;
  const result = record && importBindingMatches(record, feed) && record.importSource === source ? record : null;
  const authority = attempt?.authority || authorityKey(result?.receipt);
  const identityChanged = authority !== authorityKey(feed) || Boolean(attempt?.rootKey && attempt.rootKey !== data.rootKey);
  const acknowledgment = !identityChanged ? result?.receipt.acknowledgment ?? null : null;
  let phase = result?.phase || attempt?.phase || 'unavailable';
  if (attempt && (result?.phase === 'prepared' && attempt.phase !== 'preparing'
    || result?.phase === 'admitted' && ['delivered', 'uncertain'].includes(attempt.phase))) phase = attempt.phase;
  let message = result?.reason ? IMPORT_MESSAGES[result.reason] || `The provider refused this request: ${result.reason}.`
    : !result || phase === attempt?.phase ? attempt?.message ?? null : null;
  if (identityChanged || (!acknowledgment && (feedDown(data) || !data.connected))) {
    phase = 'unavailable';
    message = identityChanged ? IMPORT_MESSAGES.identity_mismatch
      : 'Current request authority is unavailable. Nothing will be retried or replayed.';
  } else if (result?.phase === 'applied' && (!result.applied || !result.receipt.current
    || acknowledgment?.outcome !== 'applied' || acknowledgment.mutation !== 'applied' || !acknowledgment.written.length)) {
    phase = 'stale';
    message = 'This receipt no longer establishes a current applied result.';
  }
  return {
    source, phase, message, receipt: result?.importReceipt ?? attempt?.importReceipt ?? null,
    record: identityChanged ? null : result, acknowledgment,
  };
}

export function importPermission(data, importReceipt) {
  if (feedDown(data) || !data.connected) return null;
  const feed = data.needs, record = findImport(feed, importReceipt);
  if (!importBindingMatches(record, feed) || !record.receipt.current || record.phase !== 'waiting_permission') return null;
  return feed.requests.find(({ requestHandle, phase, request: r }) => requestHandle === record.permissionRequest
    && phase === 'pending' && r.owner === 'dude' && r.class === 'permission' && r.scope.kind === 'session'
    && r.requestRef === `import:${importReceipt}` && r.source.kind === 'session'
    && r.source.revision === feed.providerGeneration
    && ['import:file', 'import:directory'].includes(r.fields.operation)) || null;
}

const MESSAGES = {
  idle_required: 'Dude must be idle with no waiting request. Nothing was sent; your draft stays here.',
  capture_unreconciled: 'An earlier capture is not confirmed yet. Nothing was sent.',
  lifecycle_unreconciled: 'An earlier action is not confirmed yet. Nothing was sent.',
  capture_send_uncertain: "Delivery couldn't be confirmed. Your draft stays here; check with Dude in chat and do not send it again.",
  already_consumed: 'This request is no longer waiting. A fresh owner request is needed.',
  source_changed: 'The source changed. Your input is retained; the owner must publish current context.',
  owner_unavailable: 'The exact owner could not be confirmed. Your input is retained.',
  response_in_progress: 'This request already has an operation in progress.',
  provider_unavailable: 'The joined provider is unavailable. Your input stays in this tab.',
  identity_mismatch: 'The workspace or request identity changed. Nothing will be retried automatically.',
  invalid_input: 'The provider did not accept this response. Check the highlighted fields and try again; your draft stays here.',
  next_outdated: 'This question is outdated or already answered. Nothing was sent.',
  next_send_failed: "Canvas couldn't confirm that Dude got your answer. Check the chat before you send it again.",
};

/** 113: why the answer to a next step that is no longer the current one wasn't sent. */
export const OUTDATED = MESSAGES.next_outdated;

async function json(path, { body, signal } = {}) {
  const mkErr = (msg, extra) => Object.assign(new Error(msg), extra);
  let response;
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST', cache: 'no-store', signal,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch (error) {
    throw mkErr('The connection was interrupted. Delivery may be uncertain; nothing will be resent.', { code: 'connection_lost', cause: error });
  }
  let result;
  try { result = await response.json(); }
  catch { throw mkErr('The provider returned an unreadable result. Reconcile before sending again.', { code: 'connection_lost' }); }
  if (!response.ok) {
    throw mkErr(MESSAGES[result.error] || result.message || 'The provider could not complete this operation. Your input is retained.',
      { code: result.error || 'provider_unavailable', details: result });
  }
  return result;
}

/*
 * 089: the three read-only catalog routes. Each read is explicit (opening a
 * catalog view, Find work, or Refresh after one was read), runs once, and is
 * adopted only by the lifetime and workspace root that started it.
 */
export const CATALOG_KINDS = Object.freeze(['specialists', 'skills', 'memory']);
const EMPTY_CATALOG = (() => {
  const m = v => Object.freeze({ specialists: v, skills: v, memory: v });
  return Object.freeze({ ...m(null), loading: m(false), errors: m(null) });
})();
const initial = {
  projection: null, freshness: null, index: null, needs: null,
  packs: null, packApps: null, packsLoading: false, discovering: false, importAttempt: null,
  rootKey: null, loading: true, selecting: false, connected: false,
  issues: {}, attempts: {}, authorityChanged: false,
  // 072: this session's update state as the server last answered it, and the
  // closed code of the last read that failed. Null is unknown, not "no update".
  updates: null, updatesError: null,
  // 089: this session's GitHub sign-in as the server last answered it (null is
  // unknown), and how many of this tab's own sign-in actions have answered.
  githubSession: null, githubActed: 0,
  // 089: the read-only Team and Memory catalogs, each read on demand and never
  // polled. Null is unread or unknown, never an empty catalog.
  catalog: EMPTY_CATALOG,
  // 117: monotonic invalidation counter for live `/events` `ag-ui` notifications.
  aguiSeq: 0,
};

export const LIFECYCLE_REASONS = Object.freeze({
  sent: null,
  blocked_by_pending: 'Finish the request waiting in Inbox, the unfinished import, or the unconfirmed earlier send first. Nothing was sent.',
  busy: 'Dude is busy in the session. Wait until it finishes, then try again. Nothing was sent.',
  unavailable: 'No Dude session is joined to this Canvas right now. Nothing was sent.',
  uncertain: "Canvas couldn't confirm delivery. Ask Dude in chat whether it arrived before sending anything else. Nothing will be resent.",
  refused: 'Canvas refused this action before sending it. Nothing was sent.',
});

export function lifecycleBlocker(data, unconfirmed = captureUnreconciled(data) || lifecycleUnreconciled(data)) {
  if (!data.connected || feedDown(data)) {
    return { text: 'Canvas is not connected to your Dude session. Nothing is sent until it reconnects.', step: 0 };
  }
  const feed = data.needs;
  if (importRequestPending(data)) return { text: 'An artifact import is unfinished. Nothing is sent until it settles.', step: 1 };
  if (feed.capture.waitingRequests.length) {
    return { text: 'A request is waiting for you in Inbox. Finish it first; nothing is sent.', inbox: true, step: 2 };
  }
  if (unconfirmed) return { text: 'An earlier send is not confirmed yet. Check with Dude in chat before sending again.', step: 3 };
  if (!feed.capture.idle) return { text: 'Dude is busy in the session. Try again when it finishes; nothing is sent.', step: 4 };
  return null;
}

function invalidatePacks(snapshot, state, message = null) {
  const value = snapshot || { workspaceId: null, rootIdentity: null, profileRevision: null,
    readAt: null, installed: null, catalog: null, items: null, project: null };
  const reason = state === 'loading' ? 'read_pending' : 'read_unavailable';
  const retained = value.project?.items ?? null;
  const cov = ok => ({ state: ok ? 'stale' : state, reason, message });
  return { ...value,
    coverage: { installed: cov(value.installed), catalog: cov(value.catalog) },
    project: { coverage: cov(retained), items: retained } };
}

/**
 * An automatic read describes installed packs, project rows and the saved
 * sources, and reads no catalog. After a discovery this tab keeps what that read
 * found, so an event, a focus change or a permission reply does not undo it: the
 * Available rows, each source's status and count, and the metadata of installed
 * packs. It keeps only what the fresh read can still stand behind. A source that
 * is no longer saved keeps no row, a pack that is now installed leaves Available,
 * and an installed pack keeps its description only while it still matches the
 * same source, with the pack.md Details that came with that description. Its
 * member READMEs are the fresh read's own. Nothing here reads or stores a
 * catalog; the next Reload replaces it.
 */
function retainCatalog(fresh, discovery) {
  if (!discovery?.sources || !fresh.sources || !fresh.installed || !fresh.items
    || fresh.coverage.catalog?.state !== 'not_read'
    || discovery.workspaceId !== fresh.workspaceId || discovery.rootIdentity !== fresh.rootIdentity) return fresh;
  const saved = new Set(fresh.sources.items.map(item => item.key));
  const installed = new Set(Object.keys(fresh.installed.installed));
  const available = discovery.items.filter(row => !row.installed && saved.has(row.sourceKey) && !installed.has(row.name));
  const metadata = row => {
    const known = discovery.items.find(old => old.name === row.name && old.sourceKey === row.sourceKey
      && (old.installed ? old.provenance === row.provenance : row.provenance === 'source'));
    return { description: known?.description ?? null, use_cases: known?.use_cases ?? null,
      documents: [...(known?.documents ?? []).filter(entry => entry.path === 'pack.md'), ...row.documents] };
  };
  const sources = { ...fresh.sources, items: fresh.sources.items.map(item => {
    const read = discovery.sources.items.find(old => old.key === item.key);
    if (!read || read.status === 'not_read') return item;
    const { status, reason, message, count } = read;
    return { ...item, status, reason, message, count,
      uninstalled: status === 'read' ? available.filter(row => row.sourceKey === item.key).length : null };
  }) };
  return { ...fresh, sources, catalog: discovery.catalog, discovery,
    coverage: { ...fresh.coverage, catalog: discovery.coverage.catalog },
    items: [...fresh.items.map(row => row.installed ? { ...row, ...metadata(row) } : row), ...available] };
}

/**
 * Adopt one finished pack read. The workspace and provider checks are the same
 * for the automatic read and the explicit one; only an explicit discovery
 * replaces the retained catalog, and an automatic read that lands while one is
 * still running stays pending, since that discovery is about to replace it.
 */
function adoptPacks(next, result, authority, explicit) {
  if (result.error) {
    const message = result.error.code === 'connection_lost'
      ? 'Pack information could not be read. No pack change was requested. Reload to try again.'
      : result.error.message;
    next.issues.packs = message;
    next.packs = invalidatePacks(next.packs, 'unavailable', message);
    return;
  }
  const value = result.value;
  const wrongWorkspace = [next.index?.workspaceId, next.needs?.workspaceId].some(id => id && id !== value.workspaceId);
  const wrongRoot = next.index?.rootIdentity && value.rootIdentity && next.index.rootIdentity !== value.rootIdentity;
  if (wrongWorkspace || wrongRoot || (authority && authority !== authorityKey(next.needs))) {
    const message = 'The workspace or joined provider changed during the pack read. Reload to read current packs.';
    next.packs = invalidatePacks(null, 'unavailable', message);
    next.issues.packs = message;
    return;
  }
  const adopted = explicit ? { ...value, discovery: value } : retainCatalog(value, next.packs?.discovery ?? null);
  next.packs = !explicit && next.discovering ? invalidatePacks(adopted, 'loading') : adopted;
  delete next.issues.packs;
}

/**
 * Closed API ownership for the one Canvas. A serial, coalesced read loop adopts
 * complete snapshots, not tool prose. Epochs fence old GETs across selection,
 * mutation, reconnect and lifetime changes. No polling or persisted send queue.
 * Settings opts in with { packsActive: true }; ordinary work views acquire no
 * catalog. packs retains the complete read and independent coverage, while
 * packsLoading and issues.packs describe acquisition/transport, not pack changes.
 */
export function useCanvasData(selection, { packsActive = false } = {}) {
  const newLoop = () => ({ epoch: 0, running: false, workspace: false, needs: false, packs: false, packController: null, timer: null, discoverController: null, discoverWaiters: [] });
  const newTurn = () => ({ started: 0, adopted: 0, reading: false, again: false });
  const str = v => (typeof v === 'string' ? v : null);
  const NW_RESTART = 'Restart the Copilot app or session to load the updated Dude Canvas extension routes.';
  const [data, setData] = useState(initial);
  const current = useRef(data);
  const lifetime = useRef(null);
  const target = useRef(selection?.ideaPath);
  const packsWanted = useRef(false);
  const work = useRef(newLoop());
  const locks = useRef(new Set());
  const importSequence = useRef(0);
  const update = useCallback(change => {
    const previous = current.current;
    const next = typeof change === 'function' ? change(previous) : { ...previous, ...change };
    current.current = next;
    setData(next);
  }, []);

  const serial = (ref, fn) => {
    const owner = lifetime.current, w = ref.current;
    if (!owner || owner.signal.aborted) return;
    if (w.reading) { w.again = true; return; }
    w.reading = true;
    void fn(owner, w).finally(() => {
      w.reading = false;
      if (w.again && lifetime.current === owner) { w.again = false; serial(ref, fn); }
    });
  };
  const turnAction = async (ref, call, adopt, reread) => {
    const owner = lifetime.current;
    if (!owner || owner.signal.aborted) return { ok: false, code: 'connection_lost' };
    const turn = ++ref.current.started;
    try {
      const value = await call(owner.signal);
      adopt(owner, turn, value);
      return { ok: true, value };
    } catch (error) {
      reread();
      return { ok: false, code: error.code || 'connection_lost' };
    }
  };

  // 072: the session's update state, outside the coalesced refresh loop.
  const updatesWork = useRef(newTurn());
  const adoptUpdates = (owner, turn, change) => {
    const w = updatesWork.current;
    if (lifetime.current !== owner || owner.signal.aborted || turn < w.adopted) return;
    w.adopted = turn;
    update(change);
  };
  const fetchUpdates = owner => {
    const turn = ++updatesWork.current.started;
    return json('/api/updates', { signal: owner.signal }).then(value => {
      adoptUpdates(owner, turn, { updates: value, updatesError: null });
      return { ok: true, value };
    }, error => {
      const code = error.code || 'connection_lost';
      adoptUpdates(owner, turn, { updatesError: code });
      return { ok: false, code };
    });
  };
  const readUpdates = useCallback(() => serial(updatesWork, fetchUpdates), [update]);
  const rereadUpdates = async () => {
    const owner = lifetime.current;
    return !owner || owner.signal.aborted ? { ok: false, code: 'connection_lost' } : fetchUpdates(owner);
  };
  const updateAction = body => turnAction(
    updatesWork, signal => json('/api/updates/action', { body, signal }),
    (o, t, v) => adoptUpdates(o, t, { updates: v, updatesError: null }), readUpdates,
  );

  // 089: this session's GitHub sign-in, beside the update state and read the same way.
  const githubWork = useRef(newTurn());
  const adoptGitHub = (owner, turn, value, acted = false) => {
    const w = githubWork.current;
    if (lifetime.current !== owner || owner.signal.aborted) return;
    const fresh = turn >= w.adopted;
    if (fresh) w.adopted = turn;
    if (fresh || acted) {
      update(previous => ({ ...previous, ...(fresh ? { githubSession: value } : {}),
        ...(acted ? { githubActed: previous.githubActed + 1 } : {}) }));
    }
  };
  const readGitHub = useCallback(() => serial(githubWork, (owner, w) => {
    const turn = ++w.started;
    return json('/api/github-session', { signal: owner.signal }).then(value => adoptGitHub(owner, turn, value), () => {});
  }), [update]);
  const githubAction = op => turnAction(
    githubWork, signal => json('/api/github-session', { body: { op }, signal }),
    (o, t, v) => adoptGitHub(o, t, v, true), readGitHub,
  );

  const queue = useCallback((workspace = false, packs = packsWanted.current) => {
    const owner = lifetime.current;
    if (!owner || owner.signal.aborted) return;
    const pending = work.current;
    pending.epoch += 1;
    pending.workspace ||= workspace;
    pending.needs = true;
    pending.packs ||= packs && packsWanted.current;
    pending.packController?.abort();
    if (packs && packsWanted.current) update(previous => ({ ...previous, packsLoading: true,
      packs: invalidatePacks(previous.packs, 'loading') }));
    if (pending.running || pending.timer) return;
    pending.timer = setTimeout(async () => {
      pending.timer = null;
      pending.running = true;
      try {
        while ((pending.workspace || pending.needs || pending.packs) && !owner.signal.aborted) {
          const full = pending.workspace, epoch = pending.epoch, selected = target.current;
          const includePacks = pending.packs && packsWanted.current;
          const refreshProjection = !full && Boolean(current.current.projection);
          const packAuthority = authorityKey(current.current.needs);
          const packController = includePacks ? new AbortController() : null;
          pending.packController = packController;
          pending.workspace = false; pending.needs = false; pending.packs = false;
          const needsRequest = json('/api/needs-you', { signal: owner.signal });
          const requests = {
            needs: needsRequest,
            ...(full ? {
              orientation: json('/api/refresh', { body: selected === undefined ? {} : { target: selected }, signal: owner.signal }),
              index: json('/api/work-index', { signal: owner.signal }),
              packApps: json('/api/pack-apps', { signal: owner.signal }),
            } : refreshProjection ? {
              projection: needsRequest.then(
                () => (owner.signal.aborted || pending.epoch !== epoch ? null : json('/api/projection', { signal: owner.signal })),
                () => null,
              ),
            } : {}),
            ...(includePacks ? { packs: json('/api/packs', { signal: packController.signal }) } : {}),
          };
          const entries = await Promise.all(Object.entries(requests).map(([key, p]) => p.then(
            value => [key, { value }], error => [key, { error }],
          )));
          if (pending.packController === packController) pending.packController = null;
          if (owner.signal.aborted || lifetime.current !== owner) return;
          if (pending.epoch !== epoch) {
            pending.workspace ||= full;
            pending.packs ||= includePacks && packsWanted.current;
            continue;
          }
          update(previous => {
            const next = { ...previous, issues: { ...previous.issues }, loading: false, selecting: false };
            let workspaceReset = false;
            const resetWs = () => {
              workspaceReset = true;
              delete next.issues.projection;
              next.projection = null; next.attempts = {}; next.packs = null; next.packApps = null; next.importAttempt = null; next.catalog = EMPTY_CATALOG;
            };
            for (const [key, result] of entries) {
              if (key === 'packs') continue;
              if (result.error) { next.issues[key] = result.error.message; continue; }
              if (!result.value) continue;
              delete next.issues[key];
              const value = result.value;
              if (key === 'orientation' || key === 'projection') {
                delete next.issues.projection;
                if (key === 'orientation' || !workspaceReset) {
                  next.projection = value.projection;
                  next.freshness = value.freshness;
                }
              } else if (key === 'packApps') {
                next.packApps = value;
              } else if (key === 'index') {
                const rootChanged = previous.index && (previous.index.workspaceId !== value.workspaceId
                  || (previous.index.rootIdentity && value.rootIdentity && previous.index.rootIdentity !== value.rootIdentity));
                const rootKey = rootChanged ? value.rootIdentity || value.workspaceId
                  : previous.rootKey || value.rootIdentity || value.workspaceId;
                if (rootChanged) { resetWs(); next.needs = null; next.authorityChanged = false; }
                if (['current', 'partial'].includes(value.coverage?.inventory?.state)
                  || !previous.index || rootKey !== previous.rootKey) {
                  next.index = value; next.rootKey = rootKey;
                } else {
                  next.issues.index = 'The inventory changed or became unavailable. The last readable records are retained, without current work claims.';
                }
              } else {
                const changed = previous.needs && authorityKey(previous.needs) !== authorityKey(value);
                if (changed) next.authorityChanged = true;
                if (changed || (previous.needs?.coverage.state !== 'unavailable' && value.coverage.state === 'unavailable')) {
                  next.packs = next.packs ? invalidatePacks(next.packs, 'unavailable') : null;
                  next.packsLoading = packsWanted.current;
                  pending.workspace ||= changed || value.coverage.reason === 'workspace_changed';
                  pending.needs ||= pending.workspace || packsWanted.current;
                  pending.packs ||= packsWanted.current;
                }
                if (previous.needs?.workspaceId && previous.needs.workspaceId !== value.workspaceId) {
                  resetWs(); next.index = null; next.rootKey = value.workspaceId;
                }
                next.needs = value;
              }
            }
            const packResult = entries.find(([key]) => key === 'packs')?.[1];
            if (packResult && packsWanted.current) {
              next.packsLoading = false;
              adoptPacks(next, packResult, packAuthority, false);
            }
            return next;
          });
        }
      } finally {
        pending.running = false;
      }
    }, 40);
  }, [update]);

  const stopPacks = () => {
    const p = work.current;
    p.packController?.abort();
    p.discoverController?.abort();
    p.discoverController = null;
    p.discoverWaiters.splice(0).forEach(resolve => resolve(null));
  };

  useEffect(() => {
    const owner = new AbortController();
    lifetime.current = owner;
    work.current = newLoop();
    updatesWork.current = newTurn();
    githubWork.current = newTurn();
    const events = new EventSource('/events');
    const reread = () => { readUpdates(); readGitHub(); };
    events.addEventListener('open', () => { update({ connected: true }); queue(true); reread(); });
    events.addEventListener('workspace', () => queue(true));
    events.addEventListener('needs-you', () => queue(false, false));
    events.addEventListener('updates', readUpdates);
    events.addEventListener('github-session', readGitHub);
    events.addEventListener('ag-ui', () => update(previous => ({ ...previous, aguiSeq: previous.aguiSeq + 1 })));
    events.addEventListener('error', () => update({ connected: false }));
    const focus = async () => {
      if (document.visibilityState === 'hidden') return;
      reread();
      const epoch = work.current.epoch;
      try {
        const value = await json('/api/freshness', { signal: owner.signal });
        if (owner.signal.aborted || epoch !== work.current.epoch) return;
        update({ freshness: value.freshness });
        queue(value.freshness?.state !== 'current');
      } catch {
        if (!owner.signal.aborted) queue(true);
      }
    };
    const close = () => events.close();
    const bind = [[window, 'focus', focus], [document, 'visibilitychange', focus], [window, 'pagehide', close]];
    bind.forEach(([t, ev, fn]) => t.addEventListener(ev, fn));
    queue(true);
    reread();
    return () => {
      owner.abort();
      stopPacks();
      clearTimeout(work.current.timer);
      events.close();
      bind.forEach(([t, ev, fn]) => t.removeEventListener(ev, fn));
    };
  }, [queue, update, readUpdates, readGitHub]);

  const discover = () => {
    const owner = lifetime.current, pending = work.current;
    if (!owner || owner.signal.aborted || !packsWanted.current) return Promise.resolve(null);
    pending.discoverController?.abort();
    const controller = new AbortController();
    pending.discoverController = controller;
    const stop = () => controller.abort();
    owner.signal.addEventListener('abort', stop, { once: true });
    const authority = authorityKey(current.current.needs);
    const settled = new Promise(resolve => pending.discoverWaiters.push(resolve));
    update(previous => ({ ...previous, discovering: true, packs: invalidatePacks(previous.packs, 'loading') }));
    void (async () => {
      const result = await json('/api/packs?discover=1', { signal: controller.signal })
        .then(value => ({ value }), error => ({ error }));
      owner.signal.removeEventListener('abort', stop);
      if (owner.signal.aborted || lifetime.current !== owner || pending.discoverController !== controller) return;
      pending.discoverController = null;
      let committed = null;
      update(previous => {
        const next = { ...previous, issues: { ...previous.issues }, discovering: false };
        if (packsWanted.current) {
          adoptPacks(next, result, authority, true);
          committed = next.issues.packs ? null : next.packs;
        }
        return next;
      });
      pending.discoverWaiters.splice(0).forEach(resolve => resolve(committed));
    })();
    return settled;
  };

  useEffect(() => {
    if (packsWanted.current === packsActive) return;
    packsWanted.current = packsActive;
    if (packsActive) queue(true);
    else {
      work.current.epoch += 1;
      work.current.packs = false;
      stopPacks();
      update(previous => ({ ...previous, packsLoading: false, discovering: false,
        packs: previous.packs ? invalidatePacks(previous.packs, 'unavailable') : null }));
    }
  }, [packsActive, queue, update]);

  useEffect(() => {
    if (target.current === selection?.ideaPath) return;
    target.current = selection?.ideaPath;
    update({ selecting: Boolean(selection) });
    queue(true);
  }, [selection?.ideaPath, selection?.specPath, queue, update]);

  const markAttempt = (key, value) => update(previous => ({ ...previous, attempts: { ...previous.attempts, [key]: value } }));

  const respond = async (record, response) => {
    const cur = current.current, feed = cur.needs, key = requestKey(feed, record);
    const live = feed?.requests.find(item => item.requestHandle === record.requestHandle
      && item.request.revision === record.request.revision);
    if (!live || live.phase !== 'pending' || feedDown(cur) || locks.current.has(key)
      || (cur.attempts[key] && !cur.attempts[key].retryable)) return null;
    locks.current.add(key); // Synchronous guard before fetch or React's next render.
    work.current.epoch += 1;
    markAttempt(key, { phase: 'responding' });
    try {
      const result = await json('/api/needs-you/respond', {
        body: { requestHandle: record.requestHandle, revision: record.request.revision, response },
        signal: lifetime.current.signal,
      });
      markAttempt(key, { phase: 'awaiting_acknowledgment', receipt: result.receipt });
      return result;
    } catch (error) {
      markAttempt(key, {
        phase: error.code === 'connection_lost' ? 'uncertain'
          : error.code === 'invalid_input' ? 'invalid_input' : 'unavailable',
        message: error.message,
        retryable: error.code === 'invalid_input',
      });
      return null;
    } finally {
      locks.current.delete(key);
      // An import permission reply changes no workspace fact. Only the
      // provider's own result hint rereads packs, never a catalog acquisition here.
      queue(false, !/^import:/.test(record.request.requestRef));
    }
  };

  /**
   * 113: answer Dude's next step, or close a note. Unlike all other sends, it doesn't wait until Dude is idle.
   * Returns why nothing was sent, or null. A second click while the first one is on its way returns undefined.
   */
  const answerNext = async body => {
    if (locks.current.has('next')) return undefined;
    locks.current.add('next');
    const { signal } = lifetime.current;
    let problem = null;
    try { await json('/api/needs-you/next', { body, signal }); }
    catch (error) { problem = error.code === 'next_outdated' ? error.message : MESSAGES.next_send_failed; }
    // The event rereads the whole workspace. The card shouldn't wait for that.
    try {
      const { next } = await json('/api/needs-you', { signal });
      update(previous => ({ ...previous, needs: { ...previous.needs, next } }));
    } catch { /* The next read gets it. */ }
    locks.current.delete('next');
    return problem;
  };

  const capture = async (intent, continuation, record = null) => {
    const cur = current.current, feed = cur.needs;
    const key = `${authorityKey(feed)}|capture|${record?.requestHandle || 'new'}`;
    if (!intent.trim() || locks.current.has('capture') || !feed || cur.issues.needs) return;
    if (locks.current.has('import') || importRequestPending(cur)) {
      markAttempt(key, { phase: 'unavailable', intent, continuation,
        message: IMPORT_IN_PROGRESS, retryable: true });
      return;
    }
    const previous = cur.attempts[key];
    const priorReceipt = feed.captures.find(item => item.captureReceipt === previous?.captureReceipt);
    const differentCapture = priorReceipt && (priorReceipt.intent !== previous?.intent || priorReceipt.continuation !== previous?.continuation);
    const refusedBeforeSend = priorReceipt?.phase === 'unavailable' && priorReceipt.reason === 'idle_required';
    if (previous && !previous.retryable && !refusedBeforeSend
      && !(differentCapture && priorReceipt.receipt.acknowledgment)
      && (!priorReceipt?.saved || previous.intent === intent)) return;
    locks.current.add('capture');
    work.current.epoch += 1;
    markAttempt(key, { phase: 'responding', intent, continuation });
    let captureReceipt = null;
    try {
      const intended = record?.requestHandle ?? null;
      const prepared = await json('/api/needs-you/capture-receipt', {
        body: { requestHandle: intended }, signal: lifetime.current.signal,
      });
      captureReceipt = prepared.captureReceipt;
      if (prepared.throughRequest !== intended) throw new Error('Capture context did not match the explicit selection. Nothing was sent.');
      const result = await json('/api/needs-you/capture', {
        body: { captureReceipt, intent, continuation }, signal: lifetime.current.signal,
      });
      markAttempt(key, { phase: result.status === 'delivered' ? 'awaiting_acknowledgment' : 'uncertain',
        intent, continuation, captureReceipt, receipt: result.receipt });
    } catch (error) {
      markAttempt(key, { phase: error.code === 'connection_lost' || error.code === 'capture_send_uncertain'
        ? 'uncertain' : 'unavailable', intent, continuation, captureReceipt, message: error.message,
        retryable: error.code === 'invalid_input' || (captureReceipt === null && error.code !== 'connection_lost') });
    } finally {
      locks.current.delete('capture');
      queue(true);
    }
  };

  const linkSig = (owner, extra) => {
    const ctrl = new AbortController(), abort = () => ctrl.abort(), sigs = extra ? [owner.signal, extra] : [owner.signal];
    for (const s of sigs) { if (s.aborted) abort(); else s.addEventListener('abort', abort, { once: true }); }
    return { signal: ctrl.signal, off: () => sigs.forEach(s => s.removeEventListener('abort', abort)) };
  };

  const packAction = async (body, signal = null) => {
    const owner = lifetime.current, link = linkSig(owner, signal);
    try { return { ok: true, value: await json('/api/packs/action', { body, signal: link.signal }) }; }
    catch (error) { return { ok: false, code: error.code || 'connection_lost' }; }
    finally { link.off(); if (body.op === 'apply' && lifetime.current === owner) queue(true); }
  };

  const requestImport = source => {
    if (locks.current.has('import')) return null;
    const before = current.current, owner = lifetime.current;
    const attempt = { attemptId: ++importSequence.current, source,
      authority: authorityKey(before.needs), rootKey: before.rootKey, importReceipt: null, phase: 'preparing' };
    const reason = locks.current.has('capture') ? IMPORT_MESSAGES.capture_unreconciled
      : locks.current.has('lifecycle') || locks.current.has('pack-app') ? IMPORT_MESSAGES.lifecycle_unreconciled
      : importActionReason(before);
    update({ importAttempt: reason ? { ...attempt, phase: 'unavailable', message: reason } : attempt });
    if (reason) return attempt;
    locks.current.add('import');
    work.current.epoch += 1;
    const mark = change => update(previous => previous.importAttempt?.attemptId === attempt.attemptId
      ? { ...previous, importAttempt: { ...previous.importAttempt, ...change } } : previous);
    let submitted = false;
    void (async () => {
      try {
        const prepared = await json('/api/imports/request', {
          body: { op: 'prepare', importSource: source }, signal: owner.signal,
        });
        const cur = current.current, fail = (m, code) => Object.assign(new Error(m), { code });
        if (lifetime.current !== owner || before.rootKey !== cur.rootKey
          || attempt.authority !== authorityKey(cur.needs) || feedDown(cur)
          || !importBindingMatches(prepared, before.needs) || prepared.phase !== 'prepared'
          || prepared.importSource !== source) {
          throw fail(IMPORT_MESSAGES.identity_mismatch, 'identity_mismatch');
        }
        mark({ importReceipt: prepared.importReceipt, phase: 'submitting' });
        submitted = true;
        const result = await json('/api/imports/request', {
          body: { op: 'submit', importSource: source, importReceipt: prepared.importReceipt }, signal: owner.signal,
        });
        if (!importBindingMatches(result, before.needs) || result.importReceipt !== prepared.importReceipt
          || result.importSource !== source) {
          throw fail(IMPORT_MESSAGES.import_send_uncertain, 'import_send_uncertain');
        }
        mark({ phase: result.phase });
      } catch (error) {
        const unsent = error.code === 'connection_lost' && !submitted;
        const uncertain = ['connection_lost', 'import_send_uncertain'].includes(error.code);
        mark({ phase: unsent ? 'unavailable' : uncertain ? 'uncertain'
          : error.code === 'identity_mismatch' ? 'stale' : 'unavailable',
        message: unsent ? IMPORT_MESSAGES.not_sent : IMPORT_MESSAGES[error.code] || error.message });
      } finally {
        locks.current.delete('import');
        queue(false, false);
      }
    })();
    return attempt;
  };

  /**
   * Save or remove one pack source: the one direct configuration write. The body
   * is closed (the route refuses every other field) and carries the revision of
   * the saved list this tab last read, so a list changed elsewhere is refused
   * rather than overwritten. Nothing is retried or replayed. A refusal says why
   * nothing was saved; a lost response (`connection_lost`) is unconfirmed until a
   * fresh read. A saved change is followed by exactly one explicit discovery, and
   * `read` settles with the snapshot that read committed, or null.
   */
  const writeSource = async fields => {
    if (locks.current.has('sources')) {
      return { ok: false, code: 'source_busy', message: 'Another source change is still in progress. Nothing was changed.' };
    }
    const sources = current.current.packs?.sources;
    if (sources?.state !== 'current' || !sources.sourcesRevision) {
      return { ok: false, code: 'sources_unavailable',
        message: 'The saved source list could not be read, so it cannot be changed here. Nothing was reset.' };
    }
    locks.current.add('sources');
    try {
      const saved = await json('/api/packs/sources', {
        body: { ...fields, sourcesRevision: sources.sourcesRevision }, signal: lifetime.current.signal,
      });
      work.current.epoch += 1;
      work.current.packController?.abort();
      return { ok: true, ...saved, read: discover() };
    } catch (error) {
      const d = error.details;
      return { ok: false, code: error.code, message: error.message,
        ...(typeof d?.key === 'string' ? { key: d.key } : {}),
        ...(Array.isArray(d?.blockers) ? { blockers: d.blockers } : {}),
        ...(d?.githubLogin !== undefined ? { githubLogin: d.githubLogin } : {}) };
    } finally {
      locks.current.delete('sources');
    }
  };
  const addSource = ({ location, ref }) => writeSource({ op: 'add', location, ...(ref ? { ref } : {}) });
  const removeSource = key => writeSource({ op: 'remove', key });

  const openReview = record => json('/api/needs-you/review/open', {
    body: { requestHandle: record.requestHandle, revision: record.request.revision },
    signal: lifetime.current.signal,
  });
  const readHistory = useCallback((scope, submissionId, signal) => {
    const query = new URLSearchParams({ ideaPath: scope.ideaPath, specPath: scope.specPath });
    if (submissionId) query.set('submissionId', submissionId);
    return json(`/api/needs-you/review/history?${query}`, { signal });
  }, []);
  const readAbout = useCallback(({ signal }) => {
    const link = linkSig(lifetime.current, signal);
    return json('/api/about', { signal: link.signal }).finally(link.off);
  }, []);

  /**
   * 089: read one or more read-only catalogs (`specialists`, `skills`,
   * `memory`) once. Each kind's latest read owns its answer; one that started
   * under another workspace root, or another lifetime, is discarded. A failed
   * read keeps the last read for inspection and says why, never an empty list.
   * Settles with the adopted answers (null where none was adopted).
   */
  const catalogTurns = useRef({});
  const readCatalog = (kinds = CATALOG_KINDS) => {
    const owner = lifetime.current;
    const list = [].concat(kinds).filter(kind => CATALOG_KINDS.includes(kind));
    if (!owner || owner.signal.aborted || !list.length) return Promise.resolve([]);
    const rootKey = current.current.rootKey;
    const catMsg = {
      catalog_unavailable: 'This catalog could not be read right now. Nothing was changed.',
      identity_mismatch: 'The workspace changed while this catalog was read. Refresh to read it again.',
      connection_lost: 'The connection was interrupted while reading this catalog. Refresh to read it again.',
    };
    update(previous => ({ ...previous, catalog: { ...previous.catalog,
      loading: { ...previous.catalog.loading, ...Object.fromEntries(list.map(kind => [kind, true])) } } }));
    return Promise.all(list.map(async kind => {
      const turn = (catalogTurns.current[kind] ?? 0) + 1;
      catalogTurns.current[kind] = turn;
      const { value = null, error = null } = await json(`/api/catalog/${kind}`, { signal: owner.signal })
        .then(v => ({ value: v }), e => ({ error: e }));
      if (owner.signal.aborted || lifetime.current !== owner || catalogTurns.current[kind] !== turn) return null;
      let adopted = null;
      update(previous => {
        const changed = Boolean(rootKey && previous.rootKey !== rootKey);
        const err = changed ? catMsg.identity_mismatch : error ? catMsg[error.code] || error.message : null;
        if (!err) adopted = value;
        return { ...previous, catalog: { ...previous.catalog,
          ...(changed || !err ? { [kind]: changed ? null : value } : {}),
          loading: { ...previous.catalog.loading, [kind]: false },
          errors: { ...previous.catalog.errors, [kind]: err } } };
      });
      return adopted;
    }));
  };

  const classifyPost = (st, b, make) => {
    if (b && b.status !== 'refused' && Object.hasOwn(LIFECYCLE_REASONS, b.status)) return make(b.status, st, b);
    if (b?.error && st >= 400 && st < 500) return make('refused', st, b, b.error, b.message || MESSAGES[b.error] || LIFECYCLE_REASONS.refused);
    if (b?.error && st === 503) return make('unavailable', st, b, b.error, b.message || LIFECYCLE_REASONS.unavailable);
    return make('uncertain', st || null, b, st ? 'uncertain' : 'connection_lost', LIFECYCLE_REASONS.uncertain);
  };
  const postJson = b => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });

  const lifecycleAction = async ({ action, target, confirmed, note, brainstorm, express, prerequisites } = {}) => {
    const out = (status, httpStatus, body = null, code = null, reason = null) => ({ status, httpStatus,
      receiptId: str(body?.receiptId), action: body?.action ?? action ?? null, target: body?.target ?? target ?? null,
      promptSummary: str(body?.promptSummary), applied: false,
      reason: reason ?? LIFECYCLE_REASONS[status], code: code ?? str(body?.reason) });
    const owner = lifetime.current;
    if (!owner || owner.signal.aborted) return out('unavailable', null);
    if (locks.current.has('lifecycle')) return out('busy', null);
    locks.current.add('lifecycle');
    work.current.epoch += 1;
    try {
      const r = await nwFetch('/api/actions/lifecycle', postJson({ action, target, confirmed, note, brainstorm, express, prerequisites }));
      return classifyPost(r.status, r.body, (st, hs, b, err, msg) => out(st, hs, b, err === 'uncertain' || err === 'connection_lost' ? null : err, msg));
    } finally { locks.current.delete('lifecycle'); queue(true); }
  };

  const invokePackApp = async (payload = {}) => {
    const out = (status, httpStatus, body = null, code = null, reason = null) => ({ status, httpStatus,
      receiptId: str(body?.receiptId),
      pack: body?.pack ?? payload.pack ?? null, appId: body?.appId ?? payload.appId ?? null,
      appRevision: body?.appRevision ?? payload.appRevision ?? null,
      routes: Array.isArray(body?.routes) ? body.routes : [],
      mode: body?.mode ?? payload.mode ?? null,
      promptSummary: str(body?.promptSummary), applied: false,
      reason: reason ?? LIFECYCLE_REASONS[status], code: code ?? str(body?.reason) });
    const owner = lifetime.current;
    if (!owner || owner.signal.aborted) return out('unavailable', null);
    if (locks.current.has('pack-app')) return out('busy', null);
    locks.current.add('pack-app');
    work.current.epoch += 1;
    try {
      const r = await nwFetch('/api/pack-apps/invoke', postJson(payload));
      return classifyPost(r.status, r.body, (st, hs, b, err, msg) => out(st, hs, b, err === 'uncertain' || err === 'connection_lost' ? null : err, msg));
    } finally { locks.current.delete('pack-app'); queue(true); }
  };

  const nwFetch = async (url, init = {}, extra = null, key404 = null) => {
    const owner = lifetime.current;
    if (!owner || owner.signal.aborted) return { ok: false, status: 503, body: { error: 'intake_unavailable' } };
    // 107: the server ends the connection at a request above its limit, and then Canvas couldn't tell whether it has arrived.
    if (/lifecycle|submit/.test(url) && new TextEncoder().encode(init.body).length > current.current.needs?.limits?.bodyBytes) {
      return { ok: false, status: 413, body: { error: 'invalid_input', message: 'This is too much for one request. Remove something, and try again. Nothing was sent.' } };
    }
    const link = linkSig(owner, extra);
    try {
      const res = await fetch(url, { cache: 'no-store', ...init, signal: link.signal });
      const body = await res.json().catch(() => null);
      if (key404 && res.status === 404 && (!body?.error || body.error === 'Not found.')) {
        return { ok: false, status: 404, body: { [key404]: 'restart_required', message: NW_RESTART } };
      }
      if (res.status === 404 && body?.error === 'unknown_attachment') {
        return {
          ok: false, status: 404,
          body: { ...body, error: 'unknown_attachment', message: body.message || 'This image is no longer staged. Return to New work and re-attach it.' },
        };
      }
      return { ok: res.ok && body !== null, status: res.status, body };
    } catch {
      return link.signal.aborted
        ? { ok: false, status: 0, body: { error: 'cancelled' }, aborted: true }
        : { ok: false, status: 0, body: { error: 'connection_lost', message: 'Connection interrupted.' } };
    } finally { link.off(); }
  };

  const readNewWorkIssues = useCallback((n = null, signal = null) => nwFetch(
    `/api/new-work/issues${Number.isInteger(n) && n >= 1 ? `?number=${n}` : ''}`, {}, signal, 'state',
  ), []);

  const readNewWorkFiles = useCallback((q = '', signal = null) => nwFetch(
    `/api/new-work/files${typeof q === 'string' && q.length ? `?q=${encodeURIComponent(q)}` : ''}`, {}, signal, 'error',
  ), []);

  const attachmentContentUrl = useCallback(
    (attachmentId, rev = 0) => `/api/new-work/attachments/content?attachmentId=${encodeURIComponent(attachmentId)}&v=${rev}`,
    [],
  );

  const uploadNewWorkAttachment = async (file, signal = null) => {
    let body;
    try { body = await file.arrayBuffer(); }
    catch { return { ok: false, status: 400, body: { error: 'invalid_input', message: "Couldn't read file." } }; }
    const name = file?.name || '', dot = name.lastIndexOf('.'), ext = dot >= 0 ? name.slice(dot).toLowerCase() : '';
    const img = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp' }[ext];
    return nwFetch('/api/new-work/attachments', {
      method: 'POST', body,
      headers: { 'Content-Type': img ? `image/${img}` : 'text/plain', 'X-Dude-Filename': encodeURIComponent(name) },
    }, signal, 'error');
  };

  const replaceNewWorkAttachment = async (attachmentId, blob, mime, signal = null) => {
    let body;
    try { body = await blob.arrayBuffer(); }
    catch {
      const err = { error: 'invalid_input', message: "Couldn't read image." };
      return { ok: false, status: 400, body: err, data: null, error: err.error, message: err.message };
    }
    const r = await nwFetch('/api/new-work/attachments/replace', {
      method: 'POST', body,
      headers: { 'Content-Type': mime, 'X-Dude-Attachment-Id': attachmentId },
    }, signal, 'error');
    return {
      ...r,
      data: r.ok ? r.body : null,
      error: r.ok ? null : r.body?.error || 'unavailable',
      message: r.ok ? null : r.body?.message || null,
    };
  };

  const removeNewWorkAttachment = attachmentId => nwFetch('/api/new-work/attachments/remove', postJson({ attachmentId }));

  const submitNewWork = async payload => {
    const out = (status, httpStatus, r = null, error = null, message = null) => ({
      status, httpStatus, receiptId: str(r?.receiptId),
      mode: r?.mode ?? payload?.mode ?? null, action: r?.action ?? payload?.action ?? null,
      applied: false, saved: false, reason: str(r?.reason),
      error: error === 'uncertain' ? 'new_work_send_uncertain' : error ?? str(r?.error),
      message: message ?? (str(r?.message) ?? LIFECYCLE_REASONS[status] ?? null),
    });
    const owner = lifetime.current;
    if (!owner || owner.signal.aborted) return out('unavailable', null);
    if (locks.current.has('new_work')) return out('busy', null);
    locks.current.add('new_work');
    work.current.epoch += 1;
    try {
      const r = await nwFetch('/api/new-work/submit', postJson(payload));
      if (r.status === 404) {
        const msg = `${NW_RESTART} Nothing was sent.`;
        return out('refused', 404, { reason: msg }, 'restart_required', msg);
      }
      return classifyPost(r.status, r.body, out);
    } finally { locks.current.delete('new_work'); queue(true); }
  };

  const readAguiSurface = useCallback(async (threadId, surfaceId, signal = null) => {
    const owner = lifetime.current;
    if (!owner || owner.signal.aborted) {
      return { ok: false, status: 503, code: 'unavailable', message: 'AG-UI runtime is unavailable.' };
    }
    const query = new URLSearchParams({ threadId, surfaceId });
    const r = await nwFetch(`/api/ag-ui/surfaces?${query}`, {}, signal);
    if (!r.ok) {
      return {
        ok: false,
        status: r.status,
        code: r.body?.error || (r.aborted ? 'cancelled' : 'unavailable'),
        message: r.body?.message || 'Could not restore app state.',
        aborted: Boolean(r.aborted),
      };
    }
    return {
      ok: true,
      status: r.status,
      found: Boolean(r.body?.found),
      entry: r.body?.entry ?? null,
    };
  }, []);

  const startAguiRun = useCallback(async (runAgentInput, { onEvent, signal } = {}) => {
    const owner = lifetime.current;
    if (!owner || owner.signal.aborted) {
      return { ok: false, status: 503, code: 'unavailable', message: 'AG-UI runtime is unavailable.' };
    }
    const link = linkSig(owner, signal);
    let reader = null;
    try {
      const response = await fetch('/api/ag-ui/runs', {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(runAgentInput),
        signal: link.signal,
      });
      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        return {
          ok: false,
          status: response.status,
          code: errBody?.error || 'unavailable',
          message: errBody?.message || 'Could not start app run.',
        };
      }
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('text/event-stream') || !response.body?.getReader) {
        return {
          ok: false,
          status: response.status,
          code: 'stream_interrupted',
          message: 'Server did not return a valid live event stream.',
        };
      }

      reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      const parseOpts = {
        registry: AGUI_MINI_APP_REGISTRY,
        allowPartialDegradation: true,
        allowIncomplete: true,
      };
      const events = [];
      let terminalEvent = null;
      let buffer = '';

      const emitEvent = (ev) => {
        events.push(ev);
        if (ev.type === 'RUN_FINISHED' || ev.type === 'RUN_ERROR') {
          terminalEvent = ev;
        }
        onEvent?.(ev);
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = parseAguiSseChunk(buffer, emitEvent, parseOpts);
      }
      buffer += decoder.decode();
      if (buffer.trim().length > 0) {
        const trailing = buffer.endsWith('\n\n') ? buffer : `${buffer}\n\n`;
        parseAguiSseChunk(trailing, emitEvent, parseOpts);
      }

      return { ok: true, status: 200, terminalEvent, events };
    } catch (error) {
      if (link.signal.aborted) {
        return { ok: false, status: 0, code: 'detached', aborted: true };
      }
      return {
        ok: false,
        status: 0,
        code: error?.code || 'stream_interrupted',
        message: error?.message || 'The live update stream ended unexpectedly.',
      };
    } finally {
      if (reader) {
        try { await reader.cancel(); } catch { /* noop */ }
      }
      link.off();
      if (!owner.signal.aborted && lifetime.current === owner) {
        queue(false, false);
      }
    }
  }, [queue]);

  // A newly selected item is read right after this render, so what is known about it by now is already old.
  return { ...data, packsLoading: data.packsLoading || data.discovering, selecting: data.selecting || Boolean(selection && target.current !== selection.ideaPath),
    refresh: () => {
      queue(true);
      // A catalog already read (or tried) is read again with the work; an unread one waits for its view.
      const catalog = current.current.catalog;
      const read = CATALOG_KINDS.filter(kind => catalog[kind] || catalog.errors[kind]);
      if (read.length) void readCatalog(read);
    },
    reconcile: () => queue(),
    // Reload packs is the existing full workspace refresh plus the one explicit catalog discovery.
    reloadPacks: () => { if (!packsWanted.current) return Promise.resolve(null); queue(true, false); return discover(); }, addSource, removeSource,
    rereadUpdates, updateAction, githubAction, answerNext, respond, capture, packAction, requestImport, openReview, readHistory, readAbout,
    readCatalog, lifecycleAction, invokePackApp, readAguiSurface, startAguiRun, readNewWorkIssues, readNewWorkFiles, attachmentContentUrl,
    uploadNewWorkAttachment, replaceNewWorkAttachment, removeNewWorkAttachment, submitNewWork };
}
