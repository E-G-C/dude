import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, BookOpen, Check, CircleDot, ExternalLink, FileText, Highlighter, LayoutGrid,
  NotebookText, Palette, Plus, Puzzle, RefreshCw, Search, Shield, SlidersHorizontal,
} from 'lucide-react';
import { Badge } from './components/ui/badge.jsx';
import { Button } from './components/ui/button.jsx';
import { Input } from './components/ui/input.jsx';
import { Notice } from './components/ui/notice.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { Segmented } from './diagrams.jsx';
import { cn } from './lib/utils.js';
import { authorityKey, packActionReason } from './use-canvas-data.js';
import {
  A2UI_LIMITS,
  applyA2uiOperations,
  createA2uiAction,
  deletePointer,
  evaluateA2uiChecks,
  expandA2uiSurface,
  getA2uiPath,
  getPointer,
  parseA2uiMessages,
  parsePointer,
  setPointer,
} from '../lib/a2ui.mjs';
import { AGUI_LIMITS } from '../lib/ag-ui.mjs';
import { DUDE_MINI_APP_CATALOG_ID } from '../lib/mini-app-catalog.mjs';
import { A2uiSurface } from './a2ui/surface.jsx';
import { MINI_APP_PROTOCOL_REGISTRY, MINI_APP_RENDERER_REGISTRY } from './a2ui/mini-app-catalog.jsx';

const MINI_APP_THREAD_ID = 'dude-canvas';
const MAX_MINI_APP_STRING_BYTES = A2UI_LIMITS.maxMiniAppStringLength;
const UTF8_ENCODER = new TextEncoder();

const FRIENDLY_RUN_ERRORS = Object.freeze({
  blocked_by_pending: 'Another request is waiting in Inbox or an earlier action is still settling. Finish it first, then try again. Your draft is preserved.',
  busy: 'Dude is busy in the session right now. Wait for it to finish, then try again. Your draft is preserved.',
  run_busy: 'A run is already in progress for this app. Wait for it to finish.',
  unavailable: 'No Dude session is connected right now. Reconnect and try again. Your draft is preserved.',
  identity_mismatch: 'The workspace or joined session changed. Reload the app before running again.',
  stale_revision: 'This app was refreshed in its pack. Reload the app to use the updated version.',
  app_changed: 'This app was refreshed in its pack. Reload the app to use the updated version.',
  app_not_found: 'This app is no longer installed.',
  invalid_input: 'The app input could not be accepted. Check your draft and try again. Your draft is preserved.',
  unsupported_event: 'Received an unsupported live update from the session. Your draft is preserved.',
  invalid_a2ui_operation: 'The app update could not be applied cleanly. Your draft is preserved.',
  payload_too_large: 'The draft or attached files exceed the 256 KiB limit. Shorten the input and try again.',
  connection_lost: 'The connection was interrupted before the run finished. Your draft is preserved.',
  stream_interrupted: 'The live update stream ended unexpectedly. Your draft is preserved.',
  session_idle_without_result: 'Dude finished without returning a result for this app. Your draft is preserved.',
  host_idle_without_result: 'Dude finished without returning a result for this app. Your draft is preserved.',
  run_aborted: 'The run was cancelled before it finished. Your draft is preserved.',
  session_error: 'The session encountered an error before the run finished. Your draft is preserved.',
});

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function formatFriendlyRunError(code, rawMessage) {
  if (typeof code === 'string' && Object.hasOwn(FRIENDLY_RUN_ERRORS, code)) {
    return FRIENDLY_RUN_ERRORS[code];
  }
  if (
    typeof rawMessage === 'string'
    && rawMessage.trim().length > 0
    && !/\b(?:RUN_STARTED|RUN_FINISHED|RUN_ERROR|ACTIVITY_SNAPSHOT|AG-UI)\b/i.test(rawMessage)
  ) {
    return rawMessage.trim();
  }
  return 'The run did not complete. Your draft is preserved.';
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function mergeDataModels(base, overlay, depth = 0) {
  if (!isPlainObject(overlay)) return isPlainObject(base) ? base : {};
  if (depth > A2UI_LIMITS.maxDataModelDepth) return overlay;
  const out = {};
  if (isPlainObject(base)) {
    for (const key of Object.getOwnPropertyNames(base)) {
      if (UNSAFE_KEYS.has(key)) continue;
      if (base[key] !== undefined) out[key] = base[key];
    }
  }
  for (const key of Object.getOwnPropertyNames(overlay)) {
    if (UNSAFE_KEYS.has(key)) continue;
    const nextVal = overlay[key];
    if (nextVal === undefined) continue;
    const prevVal = Object.hasOwn(out, key) ? out[key] : undefined;
    out[key] = isPlainObject(prevVal) && isPlainObject(nextVal)
      ? mergeDataModels(prevVal, nextVal, depth + 1)
      : nextVal;
  }
  return out;
}

function prepareParentsForProtectedPointer(model, segments) {
  let out = model;
  for (let i = 0; i < segments.length; i += 1) {
    const parentPtr = i === 0
      ? '/'
      : `/${segments.slice(0, i).map(seg => seg.replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}`;
    const parentVal = getPointer(out, parentPtr);
    const seg = segments[i];
    if (Array.isArray(parentVal)) {
      if (/^(?:0|[1-9]\d*)$/.test(seg) && Number(seg) < A2UI_LIMITS.maxListItems) {
        const idx = Number(seg);
        if (idx > parentVal.length) {
          const padded = parentVal.slice();
          while (padded.length < idx) padded.push(null);
          out = setPointer(out, parentPtr, padded, { maxStringBytes: MAX_MINI_APP_STRING_BYTES });
        }
      } else {
        out = setPointer(out, parentPtr, {}, { maxStringBytes: MAX_MINI_APP_STRING_BYTES });
      }
    }
  }
  return out;
}

function applyProtectedPointer(model, ptr, val) {
  if (val === undefined) {
    return deletePointer(model, ptr, { maxStringBytes: MAX_MINI_APP_STRING_BYTES });
  }
  const segments = parsePointer(ptr);
  const prepared = prepareParentsForProtectedPointer(model, segments);
  return setPointer(prepared, ptr, val, { maxStringBytes: MAX_MINI_APP_STRING_BYTES });
}

function applyProtectedEdits(model, paths, values) {
  if (!Array.isArray(paths) || paths.length === 0) return model;
  const safeValues = isPlainObject(values) ? values : {};
  const ordered = [...paths].sort((a, b) => {
    try { return parsePointer(a).length - parsePointer(b).length; }
    catch { return 0; }
  });
  let out = model;
  for (const ptr of ordered) {
    let canonical;
    try { canonical = canonicalPointer(ptr); } catch { continue; }
    const val = Object.hasOwn(safeValues, canonical)
      ? safeValues[canonical]
      : (Object.hasOwn(safeValues, ptr) ? safeValues[ptr] : undefined);
    try {
      out = applyProtectedPointer(out, canonical, val);
    } catch { /* ignore */ }
  }
  return out;
}

function snapshotProtectedValues(model, pointers) {
  const out = {};
  for (const rawPtr of pointers) {
    let ptr;
    try { ptr = canonicalPointer(rawPtr); } catch { continue; }
    let val;
    try { val = getPointer(model, ptr); } catch { val = undefined; }
    if (val !== undefined) out[ptr] = val;
  }
  return out;
}

function canonicalPointer(rawPtr) {
  const segments = parsePointer(rawPtr);
  return segments.length === 0
    ? '/'
    : `/${segments.map(seg => seg.replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}`;
}

function isDescendantPointer(ancestorPtr, candidatePtr) {
  if (ancestorPtr === candidatePtr) return false;
  if (ancestorPtr === '/') return true;
  return candidatePtr.startsWith(`${ancestorPtr}/`);
}

function addEditedPointer(list, rawPtr) {
  const ptr = canonicalPointer(rawPtr);
  const next = list.filter(existing => existing !== ptr && !isDescendantPointer(ptr, existing));
  next.push(ptr);
  return next;
}

function findFileDropZonePointers(surface) {
  const pointers = [];
  if (!surface?.componentsById) return pointers;
  for (const id of Object.getOwnPropertyNames(surface.componentsById)) {
    const node = surface.componentsById[id];
    if (!node || node.degraded === true || node.component !== 'FileDropZone') continue;
    const cid = typeof node['@catalogId'] === 'string' ? node['@catalogId'] : surface.catalogId;
    if (cid !== DUDE_MINI_APP_CATALOG_ID) continue;
    const ptr = getA2uiPath(node.value);
    if (ptr) {
      try { pointers.push(canonicalPointer(ptr)); } catch { /* ignore */ }
    }
  }
  return pointers;
}

function collectBoundFiles(surface, model) {
  const collected = [];
  for (const ptr of findFileDropZonePointers(surface)) {
    let val;
    try { val = getPointer(model, ptr); } catch { val = undefined; }
    if (!Array.isArray(val)) continue;
    for (const item of val) {
      if (
        item && typeof item === 'object' && !Array.isArray(item)
        && typeof item.name === 'string'
        && typeof item.mimeType === 'string'
        && typeof item.content === 'string'
      ) {
        collected.push({ name: item.name, mimeType: item.mimeType, content: item.content });
        if (collected.length >= 4) return collected;
      }
    }
  }
  return collected;
}

function buildStateFromPointers(model, pointers) {
  let out = {};
  const ordered = [...pointers].sort((a, b) => parsePointer(a).length - parsePointer(b).length);
  for (const ptr of ordered) {
    let val;
    try { val = getPointer(model, ptr); } catch { val = undefined; }
    if (val === undefined) continue;
    try {
      out = setPointer(out, ptr, val, { maxStringBytes: MAX_MINI_APP_STRING_BYTES });
    } catch { /* ignore */ }
  }
  return out;
}

function buildStateBanner(launched, isRemoved, packStill, isDrifted, reloadBtn, onBack, onInstallApp) {
  if (isRemoved) {
    return [
      packStill ? `${launched.name} was removed from the ${launched.pack} pack` : `The ${launched.pack} pack was removed while ${launched.name} was open`,
      packStill ? `Existing ${launched.pack} skills, agents, instructions, and prompts remain installed.` : 'Invocations are stopped because the owning pack is no longer installed.',
      <>
        {packStill && <Btn variant="default" size="sm" icon={Plus} onClick={e => onInstallApp(launched, e.currentTarget)}>Install app</Btn>}
        <Btn size="sm" icon={ArrowLeft} onClick={onBack}>Back to Apps</Btn>
      </>,
      packStill ? 'app-only' : 'pack',
    ];
  }
  if (isDrifted) {
    return [`Pack refreshed while ${launched.name} was open`, 'Reload the app to use the updated revision.', reloadBtn, undefined];
  }
  return null;
}

export function loadPackAppBridge() {
  const entry = '/pack-app-bridge/bridge.mjs';
  return import(entry);
}

const APP_ICONS = Object.freeze({
  pen: Highlighter, eye: Search, palette: Palette, pack: Puzzle, tag: CircleDot,
  link: ExternalLink, book: BookOpen, file: FileText, code: NotebookText,
  wrench: SlidersHorizontal, sparkles: Shield,
});

// Curated 31-key subset of --dude-* tokens for sandboxed mini-apps (<= 64 bridge limit).
const BRIDGE_GROUPS = [
  ['bg-', 'surface,sunken,raised,selected,hover,disabled'],
  ['fg-', 'default,muted,disabled,on-accent'],
  ['border-', 'default,muted,control,control-hover'],
  ['accent-', 'emphasis,emphasis-hover,subtle'], ['', 'focus-ring'],
  ['success-', 'fg,subtle'], ['attention-', 'fg,subtle'], ['danger-', 'fg,subtle'],
  ['radius-', 'sm,md,lg'], ['font-', 'ui,mono'], ['text-', '200,300'],
];
const CTRL_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const UNSAFE_RE = /url\s*\(|expression\s*\(|javascript:|[;{}<>]/i;

export function buildBridgeTheme(t) {
  const raw = t?.followed ? 'host' : (document.documentElement.getAttribute('data-dude-theme') || 'clearline');
  const vars = t?.variables ?? {}, cs = document.body ? getComputedStyle(document.body) : null, tokens = {};
  for (const [p, list] of BRIDGE_GROUPS) {
    for (const k of list.split(',')) {
      const name = `--dude-${p}${k}`;
      let v = typeof vars[name] === 'string' ? vars[name] : '';
      if ((!v || v.includes('var(')) && cs) v = cs.getPropertyValue(name);
      v = String(v || '').trim();
      if (v && v.length <= 128 && !v.includes('var(') && !CTRL_RE.test(v) && !UNSAFE_RE.test(v)) tokens[name] = v;
    }
  }
  return {
    appearance: t?.tone === 'dark' ? 'dark' : 'light',
    theme: raw && raw.length <= 40 && !CTRL_RE.test(raw) ? raw : 'clearline',
    tokens,
  };
}

export function normalizePackApps(p) {
  const installed = (p?.items ?? []).map(a => ({ ...a, status: 'installed', packInstalled: true }));
  const available = (p?.available ?? []).map(a => ({ ...a, status: 'available' }));
  return { installed, available, all: [...installed, ...available] };
}

export function matchesAppQuery(app, query) {
  const q = String(query || '').trim().toLocaleLowerCase();
  return !q || [app.name, app.pack, app.category, app.status, app.description, ...(app.keywords ?? []), ...(app.routes ?? []).map(r => r.name)]
    .some(v => typeof v === 'string' && v.toLocaleLowerCase().includes(q));
}

export function formatTopics(app) {
  const cat = String(app?.category || '').trim(), seen = new Set(cat ? [cat.toLowerCase()] : []), extra = [];
  for (const raw of app?.keywords ?? []) {
    const kw = String(raw || '').trim(), low = kw.toLowerCase();
    if (kw && !seen.has(low)) { seen.add(low); extra.push(kw); }
  }
  return !cat ? extra.join(', ') : extra.length ? `${cat} · ${extra.join(', ')}` : cat;
}

export function AppIcon({ icon, className }) {
  const Icon = APP_ICONS[icon] ?? Puzzle;
  return <Icon className={className} aria-hidden="true" />;
}

function Btn({ icon: Icon, children, ...props }) {
  return <Button {...props}>{Icon && <Icon data-icon="inline-start" aria-hidden="true" />}{children}</Button>;
}

function StatusBadge({ installed }) {
  const Icon = installed ? Check : Plus;
  return <span className={cn('dude-app-badge', installed ? 'dude-app-badge-installed' : 'dude-app-badge-available')}
    data-app-badge={installed ? 'installed' : 'available'}>
    <Icon aria-hidden="true" /><span>{installed ? 'Installed' : 'Available'}</span>
  </span>;
}

/** The first click of a double-click opens the app under the pointer. For half a second, the second one presses nothing in it and leaves the focus alone. */
function ignoreSecondClick(panel) {
  const keepFocus = e => e.preventDefault();
  panel.style.pointerEvents = 'none';
  window.addEventListener('mousedown', keepFocus);
  setTimeout(() => {
    panel.style.pointerEvents = '';
    window.removeEventListener('mousedown', keepFocus);
  }, 500);
}

export function AppsLauncher({ ctl }) {
  const { data, view, setView, installed, available, visible, selected, dialogOpen, open, openPacks, requestAction } = ctl;
  const gridRef = useRef(null), searchRef = useRef(null);
  const { packApps } = data, invalid = packApps?.invalid ?? [], cov = packApps?.coverage, catCov = packApps?.catalogCoverage;
  const status = view.st === 'available' ? 'available' : 'installed';
  const patch = next => setView(p => ({ ...p, ...next }));

  const q = view.q.trim(), none = !installed.length && !available.length;
  const packAppsBad = Boolean(data.issues.packApps || cov?.state === 'unavailable');
  const catBad = catCov?.state === 'unavailable' || catCov?.state === 'partial';
  const confirmedEmpty = none && !data.issues.packApps && cov?.state === 'empty' && catCov?.state !== 'unavailable';
  const openPacksAct = <Btn variant="default" size="sm" icon={Puzzle} onClick={openPacks}>Open Packs</Btn>;

  const banners = [
    packAppsBad && ['Pack apps unavailable', data.issues.packApps || cov?.message || 'Installed pack apps could not be read.', none ? openPacksAct : null],
    invalid.length > 0 && [cov?.state === 'partial' ? `Partial app coverage (${invalid.length} invalid)` : `Withheld invalid apps (${invalid.length})`,
      invalid.map(d => <span key={d.key} className="block"><code className="dude-code">{d.key}</code> ({d.reason}): {d.message}</span>), null],
    catBad && ['Local catalog unavailable', catCov.message || 'Local pack catalog could not be read.', none && !packAppsBad ? openPacksAct : null],
  ].filter(Boolean).map(([title, body, actions]) => <Notice key={title} intent="warning" title={title} actions={actions}>{body}</Notice>);

  const activate = (app, trigger, fromClick = false) => {
    if (app.status === 'installed') {
      if (fromClick) ignoreSecondClick(trigger.closest('[role="tabpanel"]'));
      open(app.key);
      return;
    }
    patch({ sel: app.key });
    if (!dialogOpen && (!fromClick || fromClick < 2)) requestAction(app.packInstalled ? 'add-app' : 'install', app, trigger);
  };

  const onTileKey = (app, e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(app, e.currentTarget); return; }
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2, Home: -3, End: 3 }[e.key];
    if (!move) return;
    e.preventDefault();
    const tiles = [...(gridRef.current?.querySelectorAll('[data-app-tile]') ?? [])], i = tiles.indexOf(e.currentTarget);
    if (i < 0) return;
    const top0 = Math.round(tiles[0].getBoundingClientRect().top);
    let cols = 0;
    for (const n of tiles) { if (Math.abs(Math.round(n.getBoundingClientRect().top) - top0) <= 4) cols += 1; else break; }
    const step = Math.abs(move) === 2 ? (move > 0 ? Math.max(1, cols) : -Math.max(1, cols)) : move;
    const j = move === -3 ? 0 : move === 3 ? tiles.length - 1 : Math.max(0, Math.min(tiles.length - 1, i + step));
    const key = tiles[j]?.getAttribute('data-app-tile');
    if (key) { patch({ sel: key }); tiles[j].focus({ preventScroll: true }); }
  };

  const empty = !visible.length && !data.loading && (
    confirmedEmpty ? ['No pack apps available', 'Pack mini-apps appear here when installed or available locally.', <Btn key="p" variant="default" icon={Puzzle} onClick={openPacks}>Open Packs</Btn>]
      : none ? null
      : q ? [null, `No apps match "${q}".`, <Btn key="c" onClick={() => { patch({ q: '' }); searchRef.current?.focus({ preventScroll: true }); }}>Clear search</Btn>]
        : status === 'installed' && available.length
          ? [null, `${!data.issues.packApps && cov?.state === 'empty' ? 'No pack apps installed yet. ' : ''}${available.length} ${available.length === 1 ? 'app is' : 'apps are'} available locally.`, <>
            <Btn variant="default" onClick={() => patch({ st: 'available' })}>Show available apps</Btn>
            <Btn icon={Puzzle} onClick={openPacks}>Open Packs</Btn>
          </>]
          : status === 'available' && installed.length
            ? [null, 'All locally discoverable pack apps are installed.', <Btn key="i" onClick={() => patch({ st: 'installed' })}>Show installed apps</Btn>]
            : null
  );

  return <div className="dude-apps-wrap">
    {banners}
    {!none && <div className="dude-apps-bar">
      <Input ref={searchRef} type="search" className="dude-apps-search" data-apps-search="" autoComplete="off"
        placeholder="Search apps by name, pack, topic, or route" aria-label="Search pack apps"
        value={view.q} onChange={e => patch({ q: e.target.value })}
        onKeyDown={e => {
          if (e.key === 'Enter' && selected) { e.preventDefault(); activate(selected, e.currentTarget); }
          else if (e.key === 'ArrowDown' && selected) {
            e.preventDefault();
            gridRef.current?.querySelector(`[data-app-tile="${CSS.escape(selected.key)}"]`)?.focus({ preventScroll: true });
          }
        }} />
      <Segmented label="Filter by installation status" value={status}
        options={[['installed', 'Installed', null, installed.length], ['available', 'Available', null, available.length]]}
        onChange={st => patch({ st })} />
    </div>}
    {visible.length > 0 ? <div ref={gridRef} className="dude-app-grid" role="listbox" aria-label="Pack apps">
      {visible.map(app => {
        const on = selected?.key === app.key;
        return <button key={app.key} type="button" role="option" className="dude-app-tile"
          data-app-tile={app.key} data-app-status={app.status} aria-selected={on} tabIndex={on ? 0 : -1}
          onClick={e => activate(app, e.currentTarget, e.detail)} onKeyDown={e => onTileKey(app, e)}>
          <span className="dude-app-ico" aria-hidden="true"><AppIcon icon={app.icon} /></span>
          <span className="font-semibold break-words">{app.name}</span>
          <span className="dude-eyebrow">{app.pack}</span>
          <StatusBadge installed={app.status === 'installed'} />
        </button>;
      })}
    </div> : empty && <section className="dude-apps-empty" role={empty[0] ? undefined : 'status'}>
      {empty[0] && <><span className="dude-app-ico" aria-hidden="true"><LayoutGrid aria-hidden="true" /></span><h2 className="dude-subheading">{empty[0]}</h2></>}
      <p className="dude-prose m-0">{empty[1]}</p>
      <div className="flex flex-wrap items-center gap-2">{empty[2]}</div>
    </section>}
  </div>;
}

export function AppsInspector({ ctl }) {
  const { data, view, setView, installed, available, inspectorApp: app, open, close, openPacks, viewPack, requestAction } = ctl;
  const reasonId = useId(), isOpen = Boolean(view.open && app && view.open === app.key);
  const status = view.st === 'available' ? 'available' : 'installed';
  if (!app) {
    const [head, btn, act, primary] = !(installed.length + available.length) ? ['Pack mini-apps', 'Open Packs', openPacks, true]
      : view.q.trim() ? ['No matching apps', 'Clear search', () => setView(p => ({ ...p, q: '' })), false]
      : status === 'installed' && available.length
        ? [!data.issues.packApps && data.packApps?.coverage?.state === 'empty' ? 'No installed apps' : 'Pack mini-apps', 'Show available apps', () => setView(p => ({ ...p, st: 'available', open: null })), true]
      : ['All apps installed', 'Show installed apps', () => setView(p => ({ ...p, st: 'installed', open: null })), false];
    return <section className="dude-pane-section"><h3>{head}</h3>
      <Button variant={primary ? 'default' : undefined} className="w-full" onClick={act}>{btn}</Button></section>;
  }

  const isInstalled = (data.packApps?.items ?? []).some(a => a.key === app.key);
  const liveAvail = (data.packApps?.available ?? []).find(a => a.key === app.key);
  const packRec = (data.packs?.items ?? []).find(p => p.installed && p.name === app.pack);
  const packInstalled = isInstalled || Boolean(liveAvail?.packInstalled || packRec || (app.packInstalled && !isOpen));
  const packState = isInstalled ? 'installed' : packInstalled ? 'installed · app not installed' : isOpen ? 'removed' : 'not installed';
  const hasNonApp = packRec && Array.isArray(packRec.files) ? packRec.files.some(f => !f.startsWith('.github/apps/')) : app.hasNonAppFiles !== false;
  const topics = formatTopics(app), outputs = app.capabilities?.output ?? [];
  const why = packActionReason(data, isInstalled ? 'remove-app' : packInstalled ? 'add-app' : 'install');
  const facts = [
    ['Status', isInstalled ? 'Installed' : 'Available'],
    ['Provided by pack', <><code className="dude-code">{app.pack}</code> ({packState})</>],
    ['Kind', app.kind === 'declarative' ? 'Declarative (A2UI 1.0)' : 'Sandboxed iframe'],
    topics && ['Topics', topics],
    ['Routes through', (app.routes ?? []).map(r => <div key={`${r.kind}:${r.name}`}><code className="dude-code">{r.kind}: {r.name}</code></div>)],
    ['Accepts', app.accepts],
    app.modes?.length > 0 && ['Modes', app.modes.map(m => <div key={m.id}>{m.label}</div>)],
    ['Output', outputs.length ? <><code className="dude-code">{outputs.join(', ')}</code> (non-destructive)</> : 'None'],
  ].filter(Boolean);
  const btns = (isOpen
    ? [['All apps', close, 0, ArrowLeft], isInstalled && hasNonApp && ['Remove app', 'remove-app'], !isInstalled && packInstalled && ['Install app', 'add-app', 1, Plus]]
    : isInstalled
      ? [['Open app', () => open(app.key), 1], hasNonApp && ['Remove app', 'remove-app']]
      : [packInstalled ? ['Install app', 'add-app', 1, Plus] : ['Install pack', 'install', 1, Plus]]
  ).concat([['View pack', () => viewPack(app.pack, packInstalled), 0, Puzzle]]).filter(Boolean);

  return <>
    <section className="dude-pane-section">
      <div className="flex items-start gap-3 min-w-0">
        <span className="dude-app-ico" aria-hidden="true"><AppIcon icon={app.icon} /></span>
        <div className="grid gap-1.5 min-w-0 justify-items-start"><StatusBadge installed={isInstalled} /><p className="dude-prose m-0">{app.description}</p></div>
      </div>
    </section>
    <section className="dude-pane-section">
      <dl className="dude-kv">{facts.map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>
    </section>
    <section className="dude-pane-section" data-inspector-actions={isInstalled ? 'installed' : packInstalled ? 'available-pack-installed' : 'available-pack-uninstalled'}>
      {btns.map(([label, act, primary, icon]) => {
        const isDlg = typeof act === 'string';
        return <Btn key={label} variant={primary ? 'default' : undefined} icon={icon} className="w-full"
          aria-haspopup={isDlg ? 'dialog' : undefined} disabled={isDlg && Boolean(why)}
          aria-describedby={isDlg && why ? reasonId : undefined}
          onClick={e => (isDlg ? requestAction(act, app, e.currentTarget) : act())}>{label}</Btn>;
      })}
      {why && <span id={reasonId} className="dude-eyebrow">{why}</span>}
    </section>
  </>;
}

function DeclarativeAppHost({ launched, data, draft, onDraftChange, onBack, onReload, onInstallApp }) {
  const threadId = MINI_APP_THREAD_ID;
  const surfaceId = `${launched.pack}:${launched.id}`;
  const appKey = launched.key;

  const initialParsed = useMemo(() => {
    try {
      const state = parseA2uiMessages(launched.initialSurface, {
        registry: MINI_APP_PROTOCOL_REGISTRY,
        allowPartialDegradation: true,
        allowIncomplete: false,
        maxPayloadBytes: AGUI_LIMITS.maxRunBodyBytes,
        maxStringBytes: MAX_MINI_APP_STRING_BYTES,
      });
      const surface = state.surfacesById?.[surfaceId]
        ?? Object.values(state.surfacesById ?? {})[0]
        ?? null;
      return { ok: Boolean(surface), state, surface, error: surface ? null : 'Initial surface is missing.' };
    } catch (error) {
      return { ok: false, state: null, surface: null, error: error?.message || 'Could not parse initial app surface.' };
    }
  }, [launched.initialSurface, surfaceId]);

  const baseSurface = initialParsed.surface;
  const baseDataModel = useMemo(() => baseSurface?.initialDataModel ?? {}, [baseSurface]);

  const [serverRecord, setServerRecord] = useState(null);
  const [localStreaming, setLocalStreaming] = useState(false);
  const [runError, setRunError] = useState(null);
  const [wasRestored, setWasRestored] = useState(false);
  const [showValidation, setShowValidation] = useState(false);
  const [validationErrors, setValidationErrors] = useState(null);

  const mountedRef = useRef(true);
  const localStreamingRef = useRef(false);
  const initialHydratedRef = useRef(false);
  const streamAbortRef = useRef(null);
  const rawStateRef = useRef(initialParsed.state);

  const live = (data.packApps?.items ?? []).find(a => a.key === launched.key);
  const liveAvail = (data.packApps?.available ?? []).find(a => a.key === launched.key);
  const isRemoved = Boolean(data.packApps && !data.issues.packApps && data.packApps.coverage?.state !== 'unavailable' && !live);
  const packStill = Boolean(liveAvail?.packInstalled || (data.packs?.items ?? []).some(p => p.installed && p.name === launched.pack));
  const isDrifted = Boolean(live && live.revision !== launched.revision);

  const busy = localStreaming || Boolean(serverRecord?.activeRun);
  const activeRunId = serverRecord?.activeRun?.runId ?? null;
  const activeRunIdRef = useRef(activeRunId);
  activeRunIdRef.current = activeRunId;
  const lastAuthorityRef = useRef(authorityKey(data.needs));
  const lastCoverageRef = useRef(data.needs?.coverage?.state ?? '');
  const activeSurface = serverRecord?.surface ?? baseSurface;
  const activeSnapshotId = serverRecord?.latestSnapshotId ?? null;
  const activeDraft = draft && draft.appRevision === launched.revision && !isRemoved ? draft : null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      streamAbortRef.current?.abort();
    };
  }, []);

  const adoptRehydratedEntry = useCallback((entry, isInitialMount) => {
    if (!entry) {
      setServerRecord(null);
      setRunError(null);
      setWasRestored(false);
      rawStateRef.current = initialParsed.state;
      return;
    }
    if (entry.appRevision && entry.appRevision !== launched.revision) {
      setServerRecord(null);
      return;
    }
    const nextSnapshotId = entry.latestSnapshot?.messageId ?? null;
    const hasResult = Boolean(entry.latestSnapshot || entry.surface || entry.lastRun?.status === 'finished');
    if (entry.latestSnapshot?.content?.a2ui_operations) {
      try {
        rawStateRef.current = parseA2uiMessages(entry.latestSnapshot.content.a2ui_operations, {
          registry: MINI_APP_PROTOCOL_REGISTRY,
          allowPartialDegradation: true,
          allowIncomplete: true,
          maxPayloadBytes: AGUI_LIMITS.maxRunBodyBytes,
          maxStringBytes: MAX_MINI_APP_STRING_BYTES,
        });
      } catch { /* keep prior rawStateRef */ }
    }
    setServerRecord({
      surface: entry.surface ?? null,
      dataModel: entry.dataModel ?? {},
      activeRun: entry.activeRun ?? null,
      lastRun: entry.lastRun ?? null,
      latestSnapshotId: nextSnapshotId,
      userEditedPaths: Array.isArray(entry.userEditedPaths) ? entry.userEditedPaths : [],
      userEditedValues: entry.userEditedValues ?? {},
      hasResult,
    });
    if (entry.activeRun) {
      setRunError(null);
      setWasRestored(false);
    } else if (entry.lastRun?.status === 'error') {
      setRunError(formatFriendlyRunError(
        entry.lastRun.error?.code ?? entry.lastRun.code,
        entry.lastRun.error?.message ?? entry.lastRun.message,
      ));
      setWasRestored(false);
    } else {
      setRunError(null);
      if (isInitialMount && hasResult) setWasRestored(true);
    }
  }, [initialParsed.state, launched.revision]);

  useEffect(() => {
    if (localStreamingRef.current) return undefined;
    const controller = new AbortController();
    const isInitial = !initialHydratedRef.current;
    void data.readAguiSurface(threadId, surfaceId, controller.signal).then(res => {
      if (!mountedRef.current || controller.signal.aborted || localStreamingRef.current) return;
      initialHydratedRef.current = true;
      if (res.ok) {
        adoptRehydratedEntry(res.found ? res.entry : null, isInitial);
      }
    });
    return () => controller.abort();
  }, [threadId, surfaceId, launched.revision, data.aguiSeq, data.connected, data.readAguiSurface, adoptRehydratedEntry]);

  useEffect(() => {
    const sessionAuthority = authorityKey(data.needs);
    const nextCoverage = data.needs?.coverage?.state ?? '';
    const authorityReset = Boolean(
      sessionAuthority && lastAuthorityRef.current && lastAuthorityRef.current !== sessionAuthority,
    );
    const coverageEnded = Boolean(
      lastCoverageRef.current && lastCoverageRef.current !== 'unavailable' && nextCoverage === 'unavailable',
    );
    if (sessionAuthority) lastAuthorityRef.current = sessionAuthority;
    if (nextCoverage) lastCoverageRef.current = nextCoverage;
    const sessionReset = authorityReset || coverageEnded;
    if (!sessionReset && (!activeRunIdRef.current || localStreamingRef.current)) return undefined;
    if (sessionReset) {
      streamAbortRef.current?.abort();
      localStreamingRef.current = false;
      setLocalStreaming(false);
      adoptRehydratedEntry(null, false);
    }
    const controller = new AbortController();
    void data.readAguiSurface(threadId, surfaceId, controller.signal).then(res => {
      if (!mountedRef.current || controller.signal.aborted || localStreamingRef.current) return;
      if (res.ok) adoptRehydratedEntry(res.found ? res.entry : null, false);
    });
    return () => controller.abort();
  }, [data.needs, threadId, surfaceId, data.readAguiSurface, adoptRehydratedEntry]);

  const effectiveModel = useMemo(() => {
    let merged;
    if (serverRecord?.surface) {
      merged = serverRecord.dataModel ?? {};
    } else {
      merged = serverRecord?.hasResult && serverRecord?.dataModel
        ? mergeDataModels(baseDataModel, serverRecord.dataModel)
        : baseDataModel;
    }
    if (serverRecord?.userEditedPaths?.length) {
      merged = applyProtectedEdits(merged, serverRecord.userEditedPaths, serverRecord.userEditedValues);
    }

    if (activeDraft?.localPatch && activeDraft.localPatch.forSnapshotId === activeSnapshotId) {
      if (activeDraft.localPatch.model && typeof activeDraft.localPatch.model === 'object') {
        merged = activeDraft.localPatch.model;
      } else {
        const { updates = {}, clearPaths = [] } = activeDraft.localPatch;
        const updatePtrs = Object.keys(updates).sort((a, b) => parsePointer(a).length - parsePointer(b).length);
        for (const ptr of updatePtrs) {
          try {
            merged = setPointer(merged, ptr, updates[ptr], { maxStringBytes: MAX_MINI_APP_STRING_BYTES });
          } catch { /* ignore */ }
        }
        for (const ptr of clearPaths) {
          try {
            merged = deletePointer(merged, ptr, { maxStringBytes: MAX_MINI_APP_STRING_BYTES });
          } catch { /* ignore */ }
        }
      }
    }

    if (activeDraft && Array.isArray(activeDraft.userEditedPaths) && activeDraft.userEditedPaths.length > 0) {
      const ordered = [...activeDraft.userEditedPaths].sort(
        (a, b) => parsePointer(a).length - parsePointer(b).length,
      );
      for (const ptr of ordered) {
        let val;
        try { val = getPointer(activeDraft.dataModel, ptr); } catch { val = undefined; }
        try {
          merged = applyProtectedPointer(merged, ptr, val);
        } catch { /* ignore */ }
      }
    }
    return merged;
  }, [serverRecord, baseDataModel, activeDraft, activeSnapshotId]);

  const handleModelChange = useCallback((nextModel, pointer) => {
    if (busy || isRemoved) return;
    if (typeof pointer !== 'string' || !pointer.startsWith('/')) return;
    let nextPaths;
    try {
      nextPaths = addEditedPointer(activeDraft?.userEditedPaths ?? [], pointer);
    } catch {
      return;
    }
    onDraftChange?.(appKey, {
      appRevision: launched.revision,
      dataModel: nextModel,
      userEditedPaths: nextPaths,
      locksReset: Boolean(activeDraft?.locksReset),
      clearedLocks: activeDraft?.clearedLocks ?? [],
      localPatch: activeDraft?.localPatch ?? null,
    });
    if (showValidation) {
      setValidationErrors(null);
    }
  }, [busy, isRemoved, activeDraft, onDraftChange, appKey, launched.revision, showValidation]);

  const handleAction = useCallback(async (actionName, context, sourceComponentId, meta) => {
    if (busy || isRemoved || isDrifted || !activeSurface) return;

    if (meta?.kind === 'functionCall') {
      if (actionName !== 'setPaths') return;
      if (!meta.isTrusted) return;
      const patch = context?.result;
      if (!patch || typeof patch !== 'object' || patch.kind !== 'dude:setPaths') return;
      if (patch.applied === false) return;
      let nextModel = effectiveModel;
      const updates = patch.updates && typeof patch.updates === 'object' ? patch.updates : {};
      const clearPaths = Array.isArray(patch.clearPaths) ? patch.clearPaths : [];
      const updatePtrs = Object.keys(updates).sort((a, b) => parsePointer(a).length - parsePointer(b).length);
      for (const ptr of updatePtrs) {
        try {
          nextModel = setPointer(nextModel, ptr, updates[ptr], { maxStringBytes: MAX_MINI_APP_STRING_BYTES });
        } catch { /* ignore */ }
      }
      for (const ptr of clearPaths) {
        try {
          nextModel = deletePointer(nextModel, ptr, { maxStringBytes: MAX_MINI_APP_STRING_BYTES });
        } catch { /* ignore */ }
      }

      const resetUserEdits = Boolean(patch.resetUserEdits);
      const nextUserEditedPaths = resetUserEdits
        ? []
        : (activeDraft?.userEditedPaths ?? []).filter(
          existing => !clearPaths.some(cleared => cleared === existing || isDescendantPointer(cleared, existing)),
        );
      const nextClearedLocks = resetUserEdits
        ? []
        : [...new Set([...(activeDraft?.clearedLocks ?? []), ...clearPaths])];

      onDraftChange?.(appKey, {
        appRevision: launched.revision,
        dataModel: nextModel,
        userEditedPaths: nextUserEditedPaths,
        locksReset: resetUserEdits || Boolean(activeDraft?.locksReset),
        clearedLocks: nextClearedLocks,
        localPatch: {
          forSnapshotId: activeSnapshotId,
          model: nextModel,
          updates,
          clearPaths,
        },
      });
      setRunError(null);
      setWasRestored(false);
      setShowValidation(false);
      setValidationErrors(null);
      return;
    }

    // Agent event action: validate A2UI checks before opening an AG-UI run. Another button's own checks don't count.
    let shown;
    let checkResult;
    try {
      shown = expandA2uiSurface(activeSurface, effectiveModel, MINI_APP_PROTOCOL_REGISTRY);
      checkResult = evaluateA2uiChecks(
        shown,
        effectiveModel,
        MINI_APP_PROTOCOL_REGISTRY,
        { maxStringBytes: MAX_MINI_APP_STRING_BYTES, componentId: sourceComponentId },
      );
    } catch {
      setRunError('Could not validate form input before starting the run.');
      return;
    }
    if (!checkResult.valid) {
      setShowValidation(true);
      setValidationErrors(checkResult.errorsByComponentId);
      return;
    }
    setShowValidation(false);
    setValidationErrors(null);

    const actionContext = context && typeof context === 'object' && !Array.isArray(context) ? context : {};
    const files = collectBoundFiles(shown, effectiveModel);

    const declaredModeIds = new Set((launched.modes ?? []).map(m => m.id));
    const mode = typeof actionContext.mode === 'string' && declaredModeIds.has(actionContext.mode)
      ? actionContext.mode
      : undefined;

    let route;
    if (
      actionContext.route
      && typeof actionContext.route === 'object'
      && typeof actionContext.route.kind === 'string'
      && typeof actionContext.route.name === 'string'
      && (launched.routes ?? []).some(r => r.kind === actionContext.route.kind && r.name === actionContext.route.name)
    ) {
      route = { kind: actionContext.route.kind, name: actionContext.route.name };
    }

    const input = typeof actionContext.input === 'string' ? actionContext.input : undefined;

    let a2uiAction;
    try {
      a2uiAction = createA2uiAction(
        {
          name: actionName,
          surfaceId,
          sourceComponentId: sourceComponentId || 'root',
          context: actionContext,
        },
        {
          surface: shown,
          requireDeclaredAction: true,
          registry: MINI_APP_PROTOCOL_REGISTRY,
          maxPayloadBytes: AGUI_LIMITS.maxPayloadBytes,
          maxStringBytes: MAX_MINI_APP_STRING_BYTES,
        },
      );
    } catch {
      setRunError('Could not prepare this action payload. Check your input and try again.');
      return;
    }

    const serverLocks = activeDraft?.locksReset
      ? []
      : (serverRecord?.userEditedPaths ?? []).filter(ptr => {
        const cleared = activeDraft?.clearedLocks ?? [];
        return !cleared.some(c => c === ptr || isDescendantPointer(c, ptr));
      });
    const localLocks = activeDraft?.userEditedPaths ?? [];
    let sendExplicitLocks = activeDraft !== null;
    let combinedLocks = [...new Set([...serverLocks, ...localLocks])];

    const runId = `run-${crypto.randomUUID()}`;
    const buildPayload = (locks, includeLocks) => ({
      threadId,
      runId,
      messages: [],
      state: locks.length > 0 ? buildStateFromPointers(effectiveModel, locks) : {},
      tools: [],
      context: [],
      forwardedProps: {
        a2uiAction,
        a2uiRendererCapabilities: {
          '1.0': {
            supportedCatalogIds: [...MINI_APP_PROTOCOL_REGISTRY.supportedCatalogIds],
          },
        },
        dudeApp: {
          pack: launched.pack,
          appId: launched.id,
          appRevision: launched.revision,
          surfaceId,
          ...(route ? { route } : {}),
          ...(mode ? { mode } : {}),
          ...(input !== undefined ? { input } : {}),
          ...(files.length > 0 ? { files } : {}),
          ...(includeLocks ? { userEditedPaths: locks } : {}),
        },
      },
    });

    let runAgentInput = buildPayload(combinedLocks, sendExplicitLocks);
    if (UTF8_ENCODER.encode(JSON.stringify(runAgentInput)).length > AGUI_LIMITS.maxRunBodyBytes && files.length > 0) {
      const dropPtrs = findFileDropZonePointers(shown);
      const trimmedLocks = combinedLocks.filter(
        ptr => !dropPtrs.some(dp => ptr === dp || isDescendantPointer(dp, ptr)),
      );
      combinedLocks = trimmedLocks;
      sendExplicitLocks = true;
      runAgentInput = buildPayload(combinedLocks, sendExplicitLocks);
    }
    if (UTF8_ENCODER.encode(JSON.stringify(runAgentInput)).length > AGUI_LIMITS.maxRunBodyBytes) {
      setRunError(FRIENDLY_RUN_ERRORS.payload_too_large);
      return;
    }

    localStreamingRef.current = true;
    setLocalStreaming(true);
    setRunError(null);
    setWasRestored(false);

    const streamController = new AbortController();
    streamAbortRef.current?.abort();
    streamAbortRef.current = streamController;

    const nextProtectedValues = sendExplicitLocks
      ? snapshotProtectedValues(effectiveModel, combinedLocks)
      : null;

    const result = await data.startAguiRun(runAgentInput, {
      signal: streamController.signal,
      onEvent(ev) {
        if (!mountedRef.current) return;
        if (ev.type === 'RUN_STARTED') {
          setServerRecord(prev => ({
            surface: prev?.surface ?? null,
            dataModel: prev?.dataModel ?? baseDataModel,
            activeRun: { runId: ev.runId, status: 'running' },
            lastRun: prev?.lastRun ?? null,
            latestSnapshotId: prev?.latestSnapshotId ?? null,
            userEditedPaths: sendExplicitLocks ? combinedLocks : (prev?.userEditedPaths ?? []),
            userEditedValues: sendExplicitLocks ? nextProtectedValues : (prev?.userEditedValues ?? {}),
            hasResult: Boolean(prev?.hasResult),
          }));
          return;
        }
        if (ev.type === 'ACTIVITY_SNAPSHOT') {
          const ops = ev.content?.a2ui_operations;
          if (!Array.isArray(ops)) return;
          try {
            const parseOpts = {
              registry: MINI_APP_PROTOCOL_REGISTRY,
              allowPartialDegradation: true,
              allowIncomplete: true,
              maxPayloadBytes: AGUI_LIMITS.maxRunBodyBytes,
              maxStringBytes: MAX_MINI_APP_STRING_BYTES,
            };
            const parsed = ev.replace === false && rawStateRef.current
              ? applyA2uiOperations(rawStateRef.current, ops, parseOpts)
              : parseA2uiMessages(ops, parseOpts);
            rawStateRef.current = parsed;
            const wasDeleted = Array.isArray(parsed.deletedSurfaceIds) && parsed.deletedSurfaceIds.includes(surfaceId);
            const nextSurface = parsed.surfacesById?.[surfaceId] ?? null;
            const nextModel = parsed.rawSurfacesById?.[surfaceId]?.dataModel
              ?? nextSurface?.initialDataModel
              ?? {};
            setServerRecord(prev => {
              const prevPaths = prev?.userEditedPaths ?? [];
              const prevValues = prev?.userEditedValues ?? {};
              const resolvedSurface = wasDeleted ? null : (nextSurface ?? prev?.surface ?? null);
              const rawAgentModel = !nextSurface && !wasDeleted && prev?.surface
                ? mergeDataModels(prev.dataModel, nextModel)
                : nextModel;
              const protectedModel = applyProtectedEdits(rawAgentModel, prevPaths, prevValues);
              return {
                surface: resolvedSurface,
                dataModel: protectedModel,
                activeRun: prev?.activeRun ?? { runId, status: 'running' },
                lastRun: prev?.lastRun ?? null,
                latestSnapshotId: ev.messageId,
                userEditedPaths: prevPaths,
                userEditedValues: prevValues,
                hasResult: true,
              };
            });
          } catch {
            // Keep existing surface intact if an incremental snapshot cannot be applied.
          }
          return;
        }
        if (ev.type === 'RUN_FINISHED') {
          localStreamingRef.current = false;
          setLocalStreaming(false);
          setRunError(null);
          setServerRecord(prev => (prev ? {
            ...prev,
            activeRun: null,
            lastRun: { runId: ev.runId, status: 'finished' },
            hasResult: true,
          } : prev));
          return;
        }
        if (ev.type === 'RUN_ERROR') {
          localStreamingRef.current = false;
          setLocalStreaming(false);
          setRunError(formatFriendlyRunError(ev.code, ev.message));
          setServerRecord(prev => (prev ? {
            ...prev,
            activeRun: null,
            lastRun: { runId, status: 'error', error: { code: ev.code, message: ev.message } },
          } : prev));
          if (ev.code === 'stale_revision' || ev.code === 'app_changed' || ev.code === 'app_not_found') {
            data.refresh();
          }
        }
      },
    });

    if (!mountedRef.current || result.aborted) return;
    localStreamingRef.current = false;
    setLocalStreaming(false);

    if (!result.ok) {
      setRunError(formatFriendlyRunError(result.code, result.message));
      setServerRecord(prev => (prev ? { ...prev, activeRun: null } : prev));
      if (result.code === 'stale_revision' || result.code === 'app_changed' || result.code === 'app_not_found') {
        data.refresh();
      }
      return;
    }

    if (!result.terminalEvent) {
      const sync = await data.readAguiSurface(threadId, surfaceId);
      if (mountedRef.current && sync.ok) {
        adoptRehydratedEntry(sync.found ? sync.entry : null, false);
      }
    }
  }, [
    busy, isRemoved, isDrifted, activeSurface, effectiveModel, activeDraft, activeSnapshotId,
    onDraftChange, appKey, launched, surfaceId, serverRecord, threadId, data, baseDataModel,
    adoptRehydratedEntry,
  ]);

  const surfaceContext = useMemo(() => ({
    appCapabilities: launched.capabilities ?? { output: [] },
    busy,
    stale: isDrifted,
    removed: isRemoved,
    protectedPaths: activeDraft?.userEditedPaths ?? [],
  }), [launched.capabilities, busy, isDrifted, isRemoved, activeDraft?.userEditedPaths]);

  const reloadBtn = <Btn variant="default" size="sm" icon={RefreshCw} onClick={onReload}>Reload app</Btn>;
  const stateBanner = buildStateBanner(launched, isRemoved, packStill, isDrifted, reloadBtn, onBack, onInstallApp);

  const hasResult = Boolean(serverRecord?.hasResult);
  const hasProtectedEdits = Boolean(activeDraft?.userEditedPaths?.length);
  const statusMeta = isDrifted || isRemoved
    ? { key: 'stale', label: 'Stale', variant: 'warning' }
    : busy
      ? { key: 'running', label: 'Running', variant: 'info' }
      : runError
        ? { key: 'error', label: 'Error', variant: 'destructive' }
        : wasRestored && hasResult
          ? { key: 'restored', label: 'Restored', variant: 'info' }
          : hasResult
            ? { key: 'updated', label: 'Updated', variant: 'success' }
            : { key: 'ready', label: 'Ready', variant: 'default' };

  return (
    <div
      className="dude-app-workspace dude-miniapp-workspace"
      data-app-host={launched.key}
      data-app-kind="declarative"
    >
      <header className="dude-app-open-head">
        <Btn variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack}>Apps</Btn>
        <span className="dude-app-ico dude-app-ico-sm" aria-hidden="true"><AppIcon icon={launched.icon} /></span>
        <div className="flex-1 min-w-0">
          <h2 className="dude-subheading break-words" data-app-heading="" tabIndex={-1}>{launched.name}</h2>
          <p className="dude-eyebrow m-0"><code className="dude-code">{launched.pack}</code> pack · {launched.category}</p>
        </div>
        <Badge variant={statusMeta.variant} data-app-status-badge={statusMeta.key}>{statusMeta.label}</Badge>
        {isDrifted && reloadBtn}
      </header>
      {stateBanner && (
        <Notice intent="warning" data-app-removed={stateBanner[3]} title={stateBanner[0]} actions={stateBanner[2]}>
          {stateBanner[1]}
        </Notice>
      )}
      {!stateBanner && busy && (
        <Notice
          intent="info"
          icon={<Spinner size="sm" aria-hidden="true" />}
          data-app-run-notice="running"
          title="Waiting for Dude…"
        >
          Submit stays disabled while Dude works. Switching tabs keeps this run active.
        </Notice>
      )}
      {!stateBanner && !busy && runError && (
        <Notice intent="error" role="alert" data-app-run-notice="error" title="Could not complete run">
          {runError}
        </Notice>
      )}
      {!stateBanner && !busy && !runError && wasRestored && hasResult && (
        <Notice intent="info" data-app-run-notice="restored" title="Session restored">
          {hasProtectedEdits
            ? 'Restored from session memory. Your unsent local edits stayed protected.'
            : 'Restored latest results from session memory.'}
        </Notice>
      )}
      <div className="dude-miniapp-body">
        {activeSurface ? (
          <A2uiSurface
            surface={activeSurface}
            dataModel={effectiveModel}
            onChange={handleModelChange}
            onAction={handleAction}
            registry={MINI_APP_RENDERER_REGISTRY}
            disabled={busy || isRemoved}
            showValidation={showValidation}
            errorsByComponentId={validationErrors}
            maxStringBytes={MAX_MINI_APP_STRING_BYTES}
            maxPayloadBytes={AGUI_LIMITS.maxRunBodyBytes}
            surfaceContext={surfaceContext}
            className="dude-miniapp-surface"
            fallback={(
              <Notice intent="error" title="Could not display app surface">
                {initialParsed.error || 'This declarative mini-app surface could not be rendered.'}
              </Notice>
            )}
          />
        ) : (
          <Notice intent="error" title="Could not display app surface">
            {initialParsed.error || 'This declarative mini-app surface could not be rendered.'}
          </Notice>
        )}
      </div>
    </div>
  );
}

function IframePackAppHost({ launched, data, theme, onBack, onReload, onInstallApp }) {
  const [channel] = useState(() => crypto.randomUUID()), [notice, setNotice] = useState(null);
  const frameRef = useRef(null), bridgeRef = useRef(null), flagsRef = useRef({ loaded: false, init: false }), liveRef = useRef({});
  const live = (data.packApps?.items ?? []).find(a => a.key === launched.key);
  const liveAvail = (data.packApps?.available ?? []).find(a => a.key === launched.key);
  const isRemoved = Boolean(data.packApps && !data.issues.packApps && data.packApps.coverage?.state !== 'unavailable' && !live);
  const packStill = Boolean(liveAvail?.packInstalled || (data.packs?.items ?? []).some(p => p.installed && p.name === launched.pack));
  const isDrifted = Boolean(live && live.revision !== launched.revision);
  liveRef.current = { data, theme, removed: isRemoved, drifted: isDrifted };

  const post = (type, payload, requestId) => {
    const b = bridgeRef.current, win = frameRef.current?.contentWindow;
    if (!b || !win) return false;
    const checked = b.validateHostToAppMessage({
      protocol: b.BRIDGE_PROTOCOL, version: b.BRIDGE_PROTOCOL_VERSION, channel, type,
      ...(requestId ? { requestId } : {}), payload,
    }, channel);
    if (!checked.ok) return false;
    win.postMessage(checked.message, '*');
    return true;
  };
  const postErr = (code, message, requestId) => post('error', { code, message: String(message).slice(0, 512) }, requestId);
  const sendTheme = () => { if (flagsRef.current.init) post('theme', buildBridgeTheme(liveRef.current.theme)); };
  const sendInit = () => {
    if (!bridgeRef.current || !flagsRef.current.loaded || flagsRef.current.init) return;
    const { id, pack, name, revision, routes, capabilities, modes } = launched;
    if (post('init', { app: { id, pack, name, revision, routes, capabilities, ...(modes?.length ? { modes } : {}) },
      theme: buildBridgeTheme(liveRef.current.theme) })) flagsRef.current.init = true;
  };

  useEffect(() => {
    let active = true;
    void loadPackAppBridge().then(mod => { if (active) { bridgeRef.current = mod; sendInit(); } },
      () => { if (active) setNotice(['error', 'Bridge unavailable', 'Could not load the pack app bridge.']); });
    const onMessage = event => {
      const b = bridgeRef.current, win = frameRef.current?.contentWindow;
      if (!b || !win || event.source !== win) return;
      const parsed = b.validateAppToHostMessage(event.data, channel);
      if (!parsed.ok) return;
      const { type, requestId, payload } = parsed.message;
      if (type === 'ready') { sendTheme(); return; }
      if (type === 'invoke') {
        if (liveRef.current.removed) { postErr('app_removed', 'This mini-app is no longer installed.', requestId); return; }
        if (liveRef.current.drifted) { postErr('app_changed', 'Pack refreshed. Reload app first.', requestId); return; }
        void liveRef.current.data.invokePackApp({ pack: launched.pack, appId: launched.id, appRevision: launched.revision, ...payload }).then(res => {
          if (!active) return;
          if (res.status === 'refused') postErr(res.code || 'invalid_input', res.reason || 'Request refused.', requestId);
          else post('result', { status: res.status, ...(res.receiptId ? { receiptId: res.receiptId } : {}), applied: false,
            ...(res.reason ? { message: res.reason } : {}) }, requestId);
        });
        return;
      }
      const okOut = m => { setNotice(null); if (requestId) post('result', { status: 'ok', message: m }, requestId); };
      const failOut = (t, c, m) => { setNotice(['warning', t, m]); if (requestId) postErr(c, m, requestId); };
      if (!launched.capabilities?.output?.includes(payload.intent)) {
        if (requestId) postErr('unsupported_output', 'Output intent not permitted.', requestId);
        return;
      }
      if (payload.intent === 'copy') {
        const denied = () => failOut('Clipboard unavailable', 'clipboard_unavailable', 'Clipboard access was denied or unavailable.');
        try {
          const p = navigator.clipboard?.writeText?.(payload.content);
          if (!p?.then) denied();
          else void p.then(() => { if (active) okOut('Copied to clipboard.'); }, () => { if (active) denied(); });
        } catch { denied(); }
        return;
      }
      let url = null;
      try {
        url = URL.createObjectURL(new Blob([payload.content], { type: payload.mimeType || 'text/plain;charset=utf-8' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: payload.filename });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        okOut(`Download started: ${payload.filename}`);
      } catch {
        if (url) try { URL.revokeObjectURL(url); } catch {}
        failOut('Download unavailable', 'download_unavailable', 'Host download could not start.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => { active = false; window.removeEventListener('message', onMessage); };
  }, [channel, launched]);

  useEffect(() => { sendTheme(); }, [theme.variables, theme.tone, theme.followed, theme.density]);

  const reloadBtn = <Btn variant="default" size="sm" icon={RefreshCw} onClick={onReload}>Reload app</Btn>;
  const stateBanner = buildStateBanner(launched, isRemoved, packStill, isDrifted, reloadBtn, onBack, onInstallApp);

  return <div className="dude-app-workspace" data-app-host={launched.key}>
    <header className="dude-app-open-head">
      <Btn variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack}>Apps</Btn>
      <span className="dude-app-ico dude-app-ico-sm" aria-hidden="true"><AppIcon icon={launched.icon} /></span>
      <div className="flex-1 min-w-0">
        <h2 className="dude-subheading break-words" data-app-heading="" tabIndex={-1}>{launched.name}</h2>
        <p className="dude-eyebrow m-0"><code className="dude-code">{launched.pack}</code> pack · {launched.category}</p>
      </div>
      {isDrifted && reloadBtn}
    </header>
    {stateBanner && <Notice intent="warning" data-app-removed={stateBanner[3]} title={stateBanner[0]} actions={stateBanner[2]}>{stateBanner[1]}</Notice>}
    {notice && <Notice intent={notice[0]} title={notice[1]}>{notice[2]}</Notice>}
    <iframe ref={frameRef} className="dude-app-frame" sandbox="allow-scripts" src={launched.framePath}
      title={launched.name} data-app-frame={launched.key} onLoad={() => { flagsRef.current.loaded = true; sendInit(); }} />
  </div>;
}

export function PackAppHost({ app, data, theme, draft, onDraftChange, onBack, onReload, onInstallApp }) {
  const [launched] = useState(() => app);
  if (launched?.kind === 'declarative') {
    return (
      <DeclarativeAppHost
        launched={launched}
        data={data}
        draft={draft}
        onDraftChange={onDraftChange}
        onBack={onBack}
        onReload={onReload}
        onInstallApp={onInstallApp}
      />
    );
  }
  return (
    <IframePackAppHost
      launched={launched}
      data={data}
      theme={theme}
      onBack={onBack}
      onReload={onReload}
      onInstallApp={onInstallApp}
    />
  );
}
