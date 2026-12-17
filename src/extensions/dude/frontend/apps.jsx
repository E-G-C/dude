import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft, BookOpen, Check, CircleDot, ExternalLink, FileText, Highlighter, LayoutGrid,
  NotebookText, Palette, Plus, Puzzle, RefreshCw, Search, Shield, SlidersHorizontal,
} from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { Input } from './components/ui/input.jsx';
import { Notice } from './components/ui/notice.jsx';
import { Segmented } from './diagrams.jsx';
import { cn } from './lib/utils.js';
import { packActionReason } from './use-canvas-data.js';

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
    if (app.status === 'installed') { open(app.key); return; }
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
          onClick={e => app.status !== 'installed' ? activate(app, e.currentTarget, e.detail) : e.detail >= 2 ? open(app.key) : patch({ sel: app.key })}
          onDoubleClick={() => { if (!dialogOpen && app.status === 'installed') open(app.key); }}
          onKeyDown={e => onTileKey(app, e)}>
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

export function PackAppHost({ app, data, theme, onBack, onReload, onInstallApp }) {
  const [launched] = useState(() => app), [channel] = useState(() => crypto.randomUUID()), [notice, setNotice] = useState(null);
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
  const stateBanner = isRemoved
    ? [packStill ? `${launched.name} was removed from the ${launched.pack} pack` : `The ${launched.pack} pack was removed while ${launched.name} was open`,
      packStill ? `Existing ${launched.pack} skills, agents, instructions, and prompts remain installed.` : 'Invocations are stopped because the owning pack is no longer installed.',
      <>{packStill && <Btn variant="default" size="sm" icon={Plus} onClick={e => onInstallApp(launched, e.currentTarget)}>Install app</Btn>}
        <Btn size="sm" icon={ArrowLeft} onClick={onBack}>Back to Apps</Btn></>,
      packStill ? 'app-only' : 'pack']
    : isDrifted ? [`Pack refreshed while ${launched.name} was open`, 'Reload the app to use the updated revision.', reloadBtn, undefined] : null;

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
