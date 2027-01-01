import React, { StrictMode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, BookOpen, ChevronDown, Inbox, LayoutGrid, Menu, NotebookText, PanelLeft, PanelRight, Plus, Puzzle, RefreshCw, Search,
  Settings as SettingsIcon, Users, X,
} from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { Input } from './components/ui/input.jsx';
import { LiveAnnouncerProvider } from './components/ui/live-announcer.jsx';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from './components/ui/popover.jsx';
import { Tabs, TabsList, TabsTrigger } from './components/ui/tabs.jsx';
import { Toolbar, ToolbarButton } from './components/ui/toolbar.jsx';
import { cn } from './lib/utils.js';
import { useCanvasTheme } from './theme.js';
import { matchesRequestScope, messageKey, messagesOf, NeedsYou, Notice, openStep, previewEligibility, stepKey } from './needs-you.jsx';
import { kindWord, NextCard, plain, requestCard, stepCard } from './next-card.jsx';
import { DEFAULT_NEW_WORK_DRAFT, NewWork, NewWorkContext, newWorkContextTitle } from './new-work.jsx';
import { AttachmentEditor } from './attachment-editor.jsx';
import { loadReviewEngine, ReviewHistory, ReviewWorkspace } from './review.jsx';
import { authorityKey, CATALOG_KINDS, importPermission, requestKey, useCanvasData } from './use-canvas-data.js';
import { AppearanceLivePreview, PackActionDialog, Settings } from './settings.jsx';
import { catalogCoverageText } from './pack-sources.jsx';
import { githubSessionSaid } from './accounts.jsx';
import { aboutFooter } from './about.jsx';
import { Handoff, NeedsUpdates, UpdateDialog } from './bundle-upgrade.jsx';
import { DEFAULT_WORKBENCH, rowsFor, Workbench } from './workbench.jsx';
import { canShip, DEFAULT_ITEM_VIEW, FeatureDetails, FeatureView, nextStages } from './feature-view.jsx';
import { AUTHORITY, DiagramDefs, LANE, linkIndex, plural, When } from './diagrams.jsx';
import { CatalogPane, catalogName, readText, TeamCatalog } from './team-catalog.jsx';
import { AppIcon, AppsInspector, AppsLauncher, matchesAppQuery, normalizePackApps, PackAppHost } from './apps.jsx';

// The shipped view keys stay (overview is Workbench, context the selected work
// item, needs the Inbox, new the capture), so every existing focus and return
// rule keeps working; 089 adds the read-only Team & knowledge views; 104 adds Apps.
const VIEWS = ['overview', 'context', 'needs', 'new', 'apps', 'specialists', 'skills', 'memory', 'settings'];
const TITLES = { overview: 'Workbench', context: 'Work item', needs: 'Inbox', new: 'New work', apps: 'Apps', specialists: 'Specialists',
  skills: 'Skills', packs: 'Packs', memory: 'Memory', settings: 'Settings' };
const DEFAULT_APPS_VIEW = Object.freeze({ sel: null, open: null, q: '', st: 'installed' });
// Views whose own content carries the page heading (Inbox's is for assistive technology only, under the
// top bar's visible word); the top bar's h1 names every other view.
const OWN_HEADING = new Set(['context', 'needs']);
const CATALOG_VIEWS = new Set(CATALOG_KINDS);
const DOCKED = '(min-width: 1080px)';

function contextTitle(context) { return context.title || 'Title unavailable'; }
// The Packs footer names the project agent and skill read only while that read
// is not current, so the default footer is unchanged. As the approved footer
// says it: reading while a read is pending, otherwise unavailable.
function projectStatus(packs) {
  const coverage = packs?.project?.coverage;
  if (!coverage || ['current', 'empty'].includes(coverage.state)) return '';
  return ` · Project agents and skills: ${coverage.reason === 'read_pending' ? 'reading' : 'unavailable'}`;
}
// Contexts have already passed inventory admission. The number is presentation
// of that exact path, never a substitute for the idea/spec binding.
function captureNumber(context) { return context.ideaPath?.match(/^\.dude\/ideas\/(\d{3})-/)?.[1] || ''; }
function sameContext(left, right) {
  return Boolean(left && right && left.ideaPath === right.ideaPath && left.specPath === right.specPath);
}
function scopeTitle(scope, rows) {
  const context = rows.find(row => matchesRequestScope(row.context, scope))?.context;
  return context?.title ? `${captureNumber(context)} · ${context.title}` : null;
}
function currentOrientation(data, context) {
  const projection = data.projection;
  if (!sameContext(projection?.selected, context) || !projection.complete || data.selecting
    || data.issues.orientation || data.freshness?.state !== 'current') return null;
  // Never combine an old selected instruction with a newer counted task file.
  const row = data.index?.items.find(item => sameContext(item, context));
  if (data.issues.index || (row && row.availability.state !== 'current')) return null;
  if (row?.sources.some(source => !projection.sources.some(candidate => candidate.path === source.path
    && candidate.contentIdentity === source.contentIdentity))) return null;
  if (row?.lane === 'tracked' && !projection.sources.some(source => source.kind === 'tracked'
    && row.sources.some(candidate => candidate.command === source.command && candidate.contentIdentity === source.contentIdentity))) return null;
  // Both readers count canonical visible tasks. Compare when both expose counts;
  // an unavailable count is not a competing zero or a reason to hide definitions.
  if (row?.taskCounts && projection.tasks && ['total', 'open', 'inProgress', 'blocked', 'done']
    .some(key => row.taskCounts[key] !== projection.tasks[key])) return null;
  return projection;
}
/**
 * The Inbox as the shell reports it: open, unread, and blocking requests, only while the live feed can
 * confirm them. Read state is this tab's: a request is unread until opened or marked read.
 */
function inboxStats(data, read) {
  const feed = data.needs;
  const known = Boolean(feed && !data.issues.needs && feed.coverage.state !== 'unavailable');
  const open = known ? messagesOf(feed).filter(message => message.phase === 'pending') : [];
  const blocking = open.filter(message => message.request.blocking).length;
  const unread = open.filter(message => !read.has(messageKey(feed, message))).length;
  const partial = known && feed.coverage.state !== 'current';
  const name = !known ? "Inbox, can't confirm open requests"
    : `Inbox, ${unread ? `${unread} unread of ` : ''}${plural(open.length, 'open request')}, ${blocking} blocking${partial ? ', others may be waiting' : ''}`;
  const coverage = !known ? "Can't confirm" : partial ? `Can't confirm all: ${open.length} open known, others may be waiting`
    : `Confirmed: ${open.length} open${unread ? ` · ${unread} unread` : ''}${blocking ? ` · ${blocking} blocking` : ''}`;
  return { known, open: open.length, unread, blocking, partial, name, coverage };
}

/**
 * Find work (FR-004): one search across work records and the loaded
 * specialists, skills, packs, and memory. It opens from its own button, never
 * from a single-key shortcut (WCAG 2.1.4); arrow keys move through results and
 * Enter opens the destination.
 */
function findResults(query, rows, data) {
  const q = query.trim().toLocaleLowerCase();
  const has = (...values) => values.some(value => typeof value === 'string' && value.toLocaleLowerCase().includes(q));
  const work = (q ? rows.filter(row => has(row.number, row.title, row.context.slug, row.ideaPath, row.context.specPath))
    : rows.filter(row => row.open !== false)).slice(0, q ? 8 : 12)
    .map(row => ({ kind: 'work', key: row.ideaPath, prefix: row.number || 'Work', label: row.title, meta: row.stage || 'Stage unavailable', row }));
  if (!q) return work;
  const pick = (items, kind, prefix, label, fields, meta) => (items ?? []).filter(item => has(...fields(item))).slice(0, 3)
    .map(item => ({ kind, key: item.key ?? `pack:${item.name}`, prefix, label: label(item), meta: meta(item) }));
  const { specialists, skills, memory } = data.catalog;
  const { all: packApps } = normalizePackApps(data.packApps);
  return [...work,
    ...pick(packApps, 'apps', 'App', item => item.name,
      item => [item.name, item.pack, item.category, item.description, ...(item.keywords ?? []), ...(item.routes ?? []).map(route => route.name)],
      item => `${item.status === 'installed' ? 'Installed' : 'Available'} · ${item.pack}`),
    ...pick(specialists?.items, 'specialists', 'Specialist', catalogName,
      item => [item.name, readText(item.declaredName), readText(item.description)], item => item.tier || 'Specialist'),
    ...pick(skills?.items, 'skills', 'Skill', item => item.name,
      item => [item.name, readText(item.declaredName), readText(item.description)], item => item.tier || 'Skill'),
    ...pick(data.packs?.items, 'packs', 'Pack', item => item.name, item => [item.name, item.description],
      item => (item.installed ? 'Installed' : 'Available')),
    ...pick(memory?.items, 'memory', 'Memory', item => item.fileName, item => [item.fileName, item.body?.text],
      item => (typeof item.entryCount === 'number' ? plural(item.entryCount, 'entry', 'entries') : 'Memory')),
  ];
}
function FindWork({ open, onOpenChange, rows, data, selection, onPick, onClear }) {
  const id = useId(), inputRef = useRef(null);
  const [query, setQuery] = useState(''), [active, setActive] = useState(0), [returnFocus, setReturnFocus] = useState(true);
  useEffect(() => { if (open) setReturnFocus(true); }, [open]);
  const results = findResults(query, rows, data);
  const at = Math.min(active, Math.max(0, results.length - 1));
  const row = selection && rows.find(row => sameContext(row.context, selection));
  const working = selection ? `${captureNumber(selection)} ${row?.title || contextTitle(selection)}` : null;
  const unread = CATALOG_KINDS.filter(kind => !data.catalog[kind]);
  const choose = result => { setReturnFocus(false); setQuery(''); setActive(0); onPick(result); };
  return <Popover open={open} modal="trap-focus" onOpenChange={nextOpen => {
    if (nextOpen) setReturnFocus(true);
    onOpenChange(nextOpen);
  }}>
    <PopoverTrigger render={<ToolbarButton className="dude-top-button" aria-haspopup="dialog"
      aria-label={working ? `Find work, working on ${working}` : 'Find work'} />}>
      <Search data-icon="inline-start" aria-hidden="true" />
      <span className="dude-find-label">{working ?? 'Find work'}</span>
    </PopoverTrigger>
    <PopoverContent side="bottom" align="end" initialFocus={inputRef}
      finalFocus={returnFocus}
      aria-label="Find work"
      className="dude-finder flex flex-col gap-2 w-[min(440px,calc(100vw-16px))] p-2">
      <div className="flex items-start justify-between gap-2 min-w-0">
        <span className="dude-eyebrow min-w-0 flex-1">{working ? <>Working on <b>{working}</b></> : 'Browsing all work. Pick a work item or catalog entry to open it.'}</span>
        <PopoverClose render={<Button variant="subtle" size="icon-xs" aria-label="Close Find work" title="Close Find work" />}>
          <X aria-hidden="true" />
        </PopoverClose>
      </div>
      <Input ref={inputRef} type="search" role="combobox" aria-expanded="true" aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={results.length ? `${id}-${at}` : undefined} aria-label="Find work, apps, specialists, skills, packs, or memory"
        placeholder="Number, title, or catalog name" autoComplete="off" value={query}
        onChange={event => { setQuery(event.target.value); setActive(0); }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setActive(Math.max(0, Math.min(results.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1))));
          } else if (event.key === 'Enter' && results[at]) { event.preventDefault(); choose(results[at]); }
        }} />
      <ul id={`${id}-list`} role="listbox" aria-label="Matching work and catalogs" className="dude-finder-list">
        {results.map((result, index) => <li key={`${result.kind}:${result.key}`} id={`${id}-${index}`} role="option"
          aria-selected={index === at} className="dude-finder-option" onMouseMove={() => setActive(index)} onClick={() => choose(result)}>
          <span><span className="dude-finder-kind">{result.prefix}</span>{result.label}</span>
          <span className="dude-eyebrow">{result.meta}</span>
        </li>)}
        {!results.length && <li role="presentation" className="dude-eyebrow">No matches.</li>}
      </ul>
      {query.trim() && unread.length > 0 && <span className="dude-eyebrow">
        {unread.some(kind => data.catalog.loading[kind]) ? 'Reading catalogs… ' : ''}Not searched yet: {unread.map(kind => TITLES[kind]).join(', ')}.
      </span>}
      {query.trim() && !data.packs && <span className="dude-eyebrow">Packs are searched once Settings &gt; Packs has read them.</span>}
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <Button disabled={!selection} onClick={() => { setReturnFocus(false); onClear(); }} aria-describedby={`${id}-clear`}>Clear selection</Button>
        <span id={`${id}-clear`} className="dude-eyebrow">Returns to all work. Inbox answers, drafts, and Review markup stay.</span>
      </div>
    </PopoverContent>
  </Popover>;
}

/** The left rail's destinations, in collapsible Work, Apps, and Team & knowledge sections with Settings pinned last (D1). */
function Rail({ current, counts, collapsed, installedApps, openAppKey, onToggle, onNavigate, onOpenApp, onClose, drawer, width, onWidth }) {
  const tab = ([key, label, Icon, count, extra = {}]) => <TabsTrigger key={key} value={key} id={`dude-tab-${key}`}
    aria-current={current === key ? 'page' : undefined}
    aria-controls={`dude-panel-${key === 'packs' ? 'settings' : key}`}
    onClick={() => { if (current === key) onNavigate(key); }}
    {...extra}>
    <Icon aria-hidden="true" />
    <span className="dude-nav-label">{label}</span>
    {count}
  </TabsTrigger>;
  const list = (label, items, rest = {}) => <Tabs orientation="vertical" className="block w-full min-w-0"
    value={items.some(([key]) => key === current) ? current : null}
    onValueChange={value => value != null && onNavigate(value)}>
    <TabsList variant="nav" activateOnFocus={false} aria-label={label} {...rest}>
      {items.map(tab)}
    </TabsList>
  </Tabs>;
  const section = (key, label, items, headExtra = null, body = null) => {
    const open = !collapsed.has(key);
    const toggle = <Button id={`dude-nav-${key}`} variant="ghost" size="xs"
      className={cn('dude-nav-toggle justify-start min-h-[26px] min-w-6 px-2 text-muted-foreground font-semibold hover:text-foreground', headExtra && 'flex-1')}
      aria-expanded={open} aria-controls={`dude-nav-${key}-items`} onClick={() => onToggle(key)}>
      {label}
      <ChevronDown data-icon="inline-end" aria-hidden="true" />
    </Button>;
    return <section className="dude-nav-group" aria-labelledby={`dude-nav-${key}`}>
      {headExtra ? <div className="dude-nav-group-head">{toggle}{headExtra}</div> : toggle}
      {body ? body(open) : list(label, items, { id: `dude-nav-${key}-items`, hidden: !open })}
    </section>;
  };
  return <div className={cn('dude-rail', drawer && 'dude-rail-in-drawer')} style={width ? { width } : undefined}>
    <div className="dude-rail-head"><span className="dude-brand">dude</span>
      <Button variant="ghost" size="icon" onClick={onClose}
        aria-label={drawer ? 'Close navigation' : 'Hide navigation'} title={drawer ? 'Close navigation' : 'Hide navigation'}>
        {drawer ? <X aria-hidden="true" /> : <PanelLeft aria-hidden="true" />}
      </Button></div>
    <nav className="dude-rail-scroll" aria-label="Canvas">
      {section('work', 'Work', [['overview', 'Workbench', LayoutGrid, counts.overview],
        ['needs', 'Inbox', Inbox, counts.needs, { 'aria-label': counts.inboxName }],
        ['new', 'New work', Plus]])}
      {section('apps', 'Apps', null,
        <Button id="dude-tab-apps" variant="ghost" size="icon-xs"
          className={cn('dude-nav-group-act text-muted-foreground hover:text-foreground',
            current === 'apps' && !openAppKey && 'bg-selected text-foreground')}
          aria-label="Open all apps" title="All apps" aria-controls="dude-panel-apps"
          aria-current={current === 'apps' && !openAppKey ? 'page' : undefined}
          onClick={() => onNavigate('apps')}>
          <LayoutGrid aria-hidden="true" /><span className="dude-visually-hidden">Apps</span>
        </Button>,
        open => <div id="dude-nav-apps-items" className="dude-nav-list" hidden={!open}>
          {installedApps.map(item => <button key={item.key} type="button" className="dude-nav-row dude-nav-app-row"
            data-app-nav={item.key} aria-current={current === 'apps' && openAppKey === item.key ? 'page' : undefined}
            onClick={() => onOpenApp(item.key)}>
            <AppIcon icon={item.icon} className="size-4 shrink-0" />
            <span className="dude-nav-label">{item.name}</span>
            <span className="dude-nav-count">{item.pack}</span>
          </button>)}
        </div>)}
      {section('team', 'Team & knowledge', [['specialists', 'Specialists', Users, counts.specialists],
        ['skills', 'Skills', BookOpen, counts.skills], ['packs', 'Packs', Puzzle],
        ['memory', 'Memory', NotebookText, counts.memory]])}
    </nav>
    <div className="dude-rail-foot">{list('Settings', [['settings', 'Settings', SettingsIcon]])}</div>
    {onWidth && <PaneSplitter label="Resize navigation pane" value={width} min={180} max={340} home={224} onChange={onWidth} />}
  </div>;
}

/**
 * A docked pane's width for this session (the window splitter pattern): drag the seam, or focus it and
 * press Left or Right to move it 16px; Home restores the default. Below 1080px panes are drawers, not resized.
 */
function PaneSplitter({ label, value, min, max, home, end, onChange }) {
  const [drag, setDrag] = useState(null);
  const to = next => onChange(Math.min(max, Math.max(min, Math.round(next))));
  const release = event => {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    setDrag(current => (current && current.id !== event.pointerId ? current : null));
  };
  return <div role="separator" aria-orientation="vertical" tabIndex={0} aria-label={label} aria-valuenow={value}
    aria-valuemin={min} aria-valuemax={max} data-dragging={Boolean(drag)} className={cn('dude-pane-splitter', end && 'dude-pane-splitter-end')}
    onKeyDown={event => {
      const step = { ArrowLeft: -16, ArrowRight: 16, Home: 0 }[event.key];
      if (step === undefined) return;
      event.preventDefault();
      if (step) to(value + (end ? -step : step)); else onChange(home);
    }}
    onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch {}
      setDrag({ id: event.pointerId, x: event.clientX, start: value });
    }}
    onPointerMove={event => drag && drag.id === event.pointerId && to(drag.start + (end ? drag.x - event.clientX : event.clientX - drag.x))}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} />;
}

/**
 * One modal side drawer below 1080px (D3, FR-002): a scrim, the panel as a
 * labelled modal dialog, Escape and scrim dismissal, Tab kept inside, and
 * everything else inert, including portaled overlays. The shell shows at most one.
 */
function ModalDrawer({ label, end = false, wide = false, onDismiss, children }) {
  const layer = useRef(null), panel = useRef(null);
  useLayoutEffect(() => {
    const previous = new Map();
    const cover = () => {
      for (let node = layer.current; node && node !== document.body; node = node.parentElement) {
        for (const sibling of node.parentElement.children) {
          if (sibling !== node && !previous.has(sibling)) { previous.set(sibling, sibling.inert); sibling.inert = true; }
        }
      }
    };
    cover();
    const observer = new MutationObserver(cover);
    observer.observe(document.body, { childList: true, subtree: true });
    // The current destination, else the pane's content, else its first button.
    const shown = selector => [...panel.current.querySelectorAll(selector)].find(node => node.getClientRects().length);
    (shown('[aria-current="page"]') ?? shown('[data-drawer-start]') ?? shown('button'))?.focus({ preventScroll: true });
    return () => {
      observer.disconnect();
      for (const [node, inert] of previous) node.inert = inert;
    };
  }, []);
  return <div ref={layer} className="dude-modal-layer" onKeyDownCapture={event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onDismiss(); }
    else if (event.key === 'Tab') {
      const stops = [...panel.current.querySelectorAll('button:not(:disabled):not([tabindex="-1"]):not([aria-disabled="true"]):not([data-disabled]), [href], input:not(:disabled), summary, [tabindex="0"]:not([aria-disabled="true"]):not([data-disabled])')]
        .filter(node => node.getClientRects().length && !node.closest('[inert]'));
      event.preventDefault(); event.stopPropagation();
      if (!stops.length) return;
      const index = stops.indexOf(document.activeElement);
      const next = index < 0 ? (event.shiftKey ? stops.length - 1 : 0)
        : (index + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
      stops[next].focus({ preventScroll: true });
    }
  }}>
    <div className="dude-modal-scrim" aria-hidden="true" onClick={onDismiss} />
    <div ref={panel} role="dialog" aria-modal="true" aria-label={label}
      className={cn('dude-modal-panel', end && 'dude-modal-end', wide && 'dude-modal-wide')}>{children}</div>
  </div>;
}

function App() {
  // The confirmed appearance and the host's tone live outside Settings'
  // workspace-keyed lifetime; Review receives only the truthful host tone.
  const themeState = useCanvasTheme();
  const { hostTone, tone, density } = themeState;
  const [tab, setTab] = useState('overview'), [selection, setSelection] = useState(null);
  const [selectedRequest, setSelectedRequest] = useState(null), [wb, setWb] = useState(DEFAULT_WORKBENCH);
  const [newWork, setNewWork] = useState(DEFAULT_NEW_WORK_DRAFT), [drafts, setDrafts] = useState({});
  const [editingAttachment, setEditingAttachment] = useState(null);
  const [review, setReview] = useState(null), [reviewActive, setReviewActive] = useState(false);
  const [reviewed, setReviewed] = useState(null), [history, setHistory] = useState(null), [message, setMessage] = useState('');
  // 104: Pack Apps launcher state (strictly two-option Installed | Available defaulting to Installed) and shared action dialog.
  const [appsView, setAppsView] = useState(DEFAULT_APPS_VIEW);
  // 117: Above-tab in-memory unsent-edit buffer for declarative mini-apps (zero disk or localStorage persistence).
  const [declarativeDrafts, setDeclarativeDrafts] = useState({});
  const [appReloadSeq, setAppReloadSeq] = useState(0);
  const [pendingAppReload, setPendingAppReload] = useState(null);
  const [appAction, setAppAction] = useState(null);
  const [packTarget, setPackTarget] = useState(null);
  const appActionSeq = useRef(0), appActionReturn = useRef(null), openedAppSnapshot = useRef(null);
  // 089: each work item's open view, task view, status filter, selected task, and last direct action, kept per exact record.
  const [itemViews, setItemViews] = useState({});
  // 089 shell state: the docked layout from 1080px, the docked rail and context pane, the one modal drawer
  // below 1080px, the collapsed rail sections, Find work, and a catalog entry Find work revealed.
  const [docked, setDocked] = useState(() => window.matchMedia(DOCKED).matches);
  const [navOpen, setNavOpen] = useState(true), [rightOpen, setRightOpen] = useState(true);
  const [drawer, setDrawer] = useState(null), [collapsed, setCollapsed] = useState(() => new Set());
  const [findOpen, setFindOpen] = useState(false), [reveal, setReveal] = useState(null);
  // Docked pane widths for this session: the rail's (224px default) and the context pane's (null keeps the CSS width).
  const [navWidth, setNavWidth] = useState(224), [rightWidth, setRightWidth] = useState(null);
  // 113: the user's answer to Dude's next step before it is sent: `{ step, at, text }`.
  const [unsent, setWriting] = useState(null);
  // 089: which Inbox requests this tab has read (by exact request key), and Save memory update's note and last send per memory file.
  const [readKeys, setReadKeys] = useState(() => new Set()), [memo, setMemo] = useState({});
  // Where "Back" from an open Inbox permission returns to: the exact import
  // request's key and its Add/import status. While it is set, Settings stays
  // mounted, so its local state survives the round trip.
  const [settingsReturn, setSettingsReturn] = useState(null);
  // Settings' local section is shell state, separate from rail navigation: it
  // resets to Appearance whenever Settings is left, not when Settings is
  // reselected; the rail's Packs opens Packs. The Packs view (Installed,
  // Available, or Add/import) follows the same rule, here and not in Settings
  // because the status bar and the top bar's Reload packs name it.
  const [settingsSection, setSettingsSection] = useState('appearance');
  const [packsSub, setPacksSub] = useState('installed');
  // 072: the one update dialog, opened by Review update or Update to <tag> with the control that opened it;
  // About's installation read for the Settings status; and Later's announcement in Inbox.
  const [updateRequest, setUpdateRequest] = useState(null), [aboutRead, setAboutRead] = useState(null);
  const [laterSaid, setLaterSaid] = useState('');
  // 089: what happens to the session's GitHub sign-in, announced here, outside
  // Settings > Accounts, so it is heard from any view, Accounts hidden or not: a
  // polite status, or an alert for an outcome that needs attention. It never moves focus.
  const [githubSaid, setGithubSaid] = useState({ status: '', alert: '' });
  const githubSeen = useRef({ view: null, acted: 0 }), githubTimer = useRef(null);
  const needsPanel = useRef(null), updateRequests = useRef(0), titleRef = useRef(null), drawerReturn = useRef(null);
  const paneBodyRef = useRef(null), focusPreview = useRef(false), requestRow = useRef(null), beforeNew = useRef('needs');
  const editing = Boolean(editingAttachment);
  const focusedWorkspace = reviewActive || editing, covered = focusedWorkspace || Boolean(history);
  const settingsActive = tab === 'settings' && !covered;
  const aboutActive = settingsActive && settingsSection === 'about';
  const appearanceActive = settingsActive && settingsSection === 'appearance';
  const accountsActive = settingsActive && settingsSection === 'accounts';
  const importActive = settingsActive && settingsSection === 'packs' && packsSub === 'import';
  const data = useCanvasData(selection, { packsActive: settingsActive || Boolean(settingsReturn) });
  // A choice alone gives way to a newer next step. With a text, its card stays, and says that it's outdated.
  const writing = unsent && (unsent.text.trim() || unsent.step.id === data.needs?.next?.id) ? unsent : null;
  const root = useRef(null), authority = useRef(''), needsCoverage = useRef(''), scroll = useRef(0), main = useRef(null), focusNext = useRef(null), opening = useRef(null);
  const cardSpace = useRef({});
  const reviewReturn = useRef(null), historyRead = useRef(null), latestData = useRef(data);
  const search = useRef(null), position = useRef(null), resultsId = useId();
  latestData.current = data;
  useEffect(() => {
    const seen = githubSeen.current;
    githubSeen.current = { view: data.githubSession ?? seen.view, acted: data.githubActed };
    const said = githubSessionSaid(seen.view, data.githubSession, seen.acted !== data.githubActed);
    if (!said) return;
    // Only the latest words stay in either region, so a stale one is never read again.
    clearTimeout(githubTimer.current);
    setGithubSaid({ status: '', alert: '' });
    githubTimer.current = setTimeout(() => setGithubSaid(said.alert ? { status: '', alert: said.text } : { status: said.text, alert: '' }), 30);
  }, [data.githubSession, data.githubActed]);
  useEffect(() => () => clearTimeout(githubTimer.current), []);
  useEffect(() => {
    const media = window.matchMedia(DOCKED);
    const change = () => { setDocked(media.matches); setDrawer(null); };
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  const rows = rowsFor(data), links = linkIndex(rows);
  const rootChanged = root.current && data.rootKey && root.current !== data.rootKey;
  const exactRow = rows.find(row => sameContext(row.context, selection));
  const promotedMatches = !rootChanged && selection && selection.specPath === null && !exactRow
    ? rows.filter(row => row.context.ideaPath === selection.ideaPath && row.context.specPath)
    : [];
  const promotedRow = promotedMatches.length === 1 ? promotedMatches[0] : null;
  const promotedContext = promotedRow?.context ?? null;
  const selectedRow = exactRow ?? promotedRow;
  const displayedRequest = tab === 'needs' && !reviewActive && !history
    ? data.needs?.requests.find(record => requestKey(data.needs, record) === selectedRequest) : null;
  const displayedScope = history?.record.scope || (reviewActive ? review?.record.request.scope : displayedRequest?.request.scope);
  const browsing = Boolean(selection && displayedScope && !matchesRequestScope(selection, displayedScope));
  const browsingLabel = browsing ? `${captureNumber(selection)} · ${selectedRow?.context.title
    || selection.title || selection.specPath || selection.ideaPath}` : null;
  const scopeKey = ({ ideaPath, specPath }) => JSON.stringify([data.rootKey, ideaPath, specPath]);
  const itemScope = selection ? scopeKey(selection) : null;
  const orientation = rootChanged ? null : currentOrientation(data, selectedRow?.context);
  const itemView = { ...DEFAULT_ITEM_VIEW, ...itemViews[itemScope] };
  const viewItem = (scope, patch) => setItemViews(previous => ({ ...previous, [scope]: { ...previous[scope], ...patch } }));
  const onItemView = patch => viewItem(itemScope, patch);
  const cancelHistory = useCallback(() => {
    historyRead.current?.abort();
    historyRead.current = null;
  }, []);
  useEffect(() => {
    if (root.current && data.rootKey && root.current !== data.rootKey) {
      cancelHistory();
      opening.current = null;
      setTab('overview'); setSelection(null); setSelectedRequest(null); setWb(DEFAULT_WORKBENCH); setItemViews({});
      setNewWork(DEFAULT_NEW_WORK_DRAFT); setEditingAttachment(null); setDrafts({}); setReview(null); setReviewActive(false); setReviewed(null); setHistory(null);
      setMessage(''); setReadKeys(new Set()); setMemo({}); setWriting(null);
      setSettingsReturn(null);
      setSettingsSection('appearance'); setPacksSub('installed');
      setAppsView(DEFAULT_APPS_VIEW); setDeclarativeDrafts({}); setPendingAppReload(null); setAppAction(null); setPackTarget(null); openedAppSnapshot.current = null;
      authority.current = ''; needsCoverage.current = '';
      reviewReturn.current = null;
      setFindOpen(false); setReveal(null); setDrawer(null); position.current = null;
      scroll.current = 0; focusNext.current = 'heading';
    }
    if (data.rootKey) root.current = data.rootKey;
  }, [data.rootKey, cancelHistory]);
  const currentAuthority = authorityKey(data.needs);
  const currentCoverage = data.needs?.coverage?.state ?? '';
  useEffect(() => {
    const authorityChanged = Boolean(authority.current && currentAuthority && authority.current !== currentAuthority);
    const coverageEnded = Boolean(
      needsCoverage.current && needsCoverage.current !== 'unavailable' && currentCoverage === 'unavailable',
    );
    if (authorityChanged || coverageEnded) {
      setDeclarativeDrafts({});
    }
    if (currentAuthority) authority.current = currentAuthority;
    if (currentCoverage) needsCoverage.current = currentCoverage;
  }, [currentAuthority, currentCoverage]);
  useEffect(() => {
    if (!promotedContext || !selection || selection.specPath !== null) return;
    const oldScope = scopeKey(selection), nextScope = scopeKey(promotedContext);
    if (position.current && sameContext(position.current, selection)) position.current = promotedContext;
    setSelection({ ideaPath: promotedContext.ideaPath, specPath: promotedContext.specPath, title: promotedContext.title });
    setItemViews(previous => {
      if (!Object.hasOwn(previous, oldScope)) return previous;
      const next = { ...previous, [nextScope]: previous[oldScope] };
      delete next[oldScope];
      return next;
    });
  }, [promotedContext, selection, data.rootKey]);
  useEffect(() => {
    const cancel = () => { opening.current = null; cancelHistory(); };
    window.addEventListener('pagehide', cancel);
    return () => {
      cancel();
      window.removeEventListener('pagehide', cancel);
    };
  }, [cancelHistory]);
  // Team & knowledge reads its catalog when its view opens, once; Refresh reads it again.
  const catalogTab = CATALOG_VIEWS.has(tab) ? tab : null;
  useEffect(() => {
    const catalog = latestData.current.catalog;
    if (catalogTab && !catalog[catalogTab] && !catalog.loading[catalogTab] && !catalog.errors[catalogTab]) {
      void latestData.current.readCatalog([catalogTab]);
    }
  }, [catalogTab, data.rootKey]);
  // The page heading: the view's own h1 where its content carries one, else the top bar's.
  const pageHeading = panel => panel?.querySelector('h1') || titleRef.current;
  const shownPanel = () => main.current?.querySelector('[role="tabpanel"]:not([hidden])');
  const heading = () => pageHeading(shownPanel());
  // 113: the space that the card takes at the top of a page.
  const cardSpaceIn = panel => {
    const card = panel?.querySelector(':scope > .dude-next'), style = card && getComputedStyle(card);
    return card ? card.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom) : 0;
  };
  const rememberReturn = () => {
    const element = document.activeElement;
    return { tab, element, selector: element?.getAttribute('data-review-entry'),
      history: element?.getAttribute('data-history-entry'),
      scroll: shownPanel()?.scrollTop || 0, space: cardSpaceIn(shownPanel()) };
  };
  const restoreReturnFocus = useCallback(() => {
    const destination = focusNext.current;
    if (destination?.kind !== 'review-return') return;
    const returning = destination.returning;
    const panel = main.current?.querySelector(returning?.fromReview
      ? '[data-review-workspace]' : '[role="tabpanel"]:not([hidden])');
    const usable = node => node?.isConnected && !node.disabled && node.getClientRects().length && !node.closest('[inert]');
    const selector = returning?.selector ? `[data-review-entry="${CSS.escape(returning.selector)}"]`
      : returning?.history ? `[data-history-entry="${CSS.escape(returning.history)}"]` : null;
    const node = usable(returning?.element) ? returning.element
      : selector ? [...document.querySelectorAll(selector)].find(usable) : null;
    const heading = returning?.fromReview ? panel?.querySelector('h1') : pageHeading(panel);
    // Context's history list is reread after remount. Wait only for that read;
    // a new focus or navigation intent owns the foreground instead.
    if (destination.waiting && document.activeElement !== destination.waiting) {
      focusNext.current = null; return;
    }
    if (!node && returning?.history && panel?.querySelector('[data-history-loading]')) {
      if (heading && !destination.waiting) {
        heading.tabIndex = -1; heading.focus({ preventScroll: true }); destination.waiting = heading;
      }
      return;
    }
    focusNext.current = null;
    // The card above may have changed meanwhile.
    if (panel && !returning?.fromReview) panel.scrollTop = returning?.scroll ? returning.scroll + cardSpace.current.space - returning.space : 0;
    if (node) node.focus({ preventScroll: true });
    else if (heading) { heading.tabIndex = -1; heading.focus(); }
    else document.getElementById(`dude-tab-${returning?.tab || 'needs'}`)?.focus();
  }, []);
  useLayoutEffect(() => {
    const destination = focusNext.current;
    if (!destination || history) return;
    if (destination.kind === 'review-return') {
      const frame = requestAnimationFrame(() => {
        if (focusNext.current === destination) restoreReturnFocus();
      });
      return () => cancelAnimationFrame(frame);
    }
    if (reviewActive || editing) return;
    focusNext.current = null;
    // The open questions come with the read of their item. Until then, its heading has the focus, and the user may move on from there.
    const { waiting } = destination, questions = waiting || destination === 'questions';
    if (waiting && document.activeElement !== waiting) return;
    const panel = shownPanel();
    const returnRow = selection || position.current;
    const node = destination === 'search' ? search.current || pageHeading(panel)
      : destination === 'idea' ? panel?.querySelector(':is(textarea, input:not([type="file"])):not(.dude-next *)') || pageHeading(panel)
      : questions ? panel?.querySelector('[data-bq-question]:not([data-bq-state="answered"])') || pageHeading(panel)
      : destination === 'app-heading' ? panel?.querySelector('[data-app-heading]') || pageHeading(panel)
      : destination === 'app-tile' && appsView.sel ? panel?.querySelector(`[data-app-tile="${CSS.escape(appsView.sel)}"]`) || pageHeading(panel)
      : destination === 'app-search' ? panel?.querySelector('[data-apps-search]') || pageHeading(panel)
      : destination === 'row' && returnRow ? panel?.querySelector(`[data-work-path="${CSS.escape(returnRow.ideaPath)}"]`) || pageHeading(panel)
        : destination === 'reveal' && reveal ? panel?.querySelector(`[data-catalog-item="${CSS.escape(reveal)}"]`) || pageHeading(panel)
        : destination === 'request-row' ? panel?.querySelector(`[data-request-key="${CSS.escape(requestRow.current)}"]`) || pageHeading(panel)
        : destination === 'import-status' ? panel?.querySelector('[data-import-status]') || pageHeading(panel)
          : pageHeading(panel);
    if (node) {
      const heading = node.tagName === 'H1';
      if (heading || questions) node.tabIndex = -1;
      node.focus({ preventScroll: true });
      // The status can sit below the first screenful of a short panel.
      if (destination === 'import-status') node.scrollIntoView({ block: 'nearest' });
      if (questions && !heading) node.scrollIntoView();
      if (questions && heading && !orientation) focusNext.current = { waiting: node };
    }
  }, [tab, selection, selectedRequest, reviewActive, editing, history, restoreReturnFocus, reveal, appsView, orientation]);
  // A drawer dismissed in place returns focus to the control that opened it.
  useLayoutEffect(() => {
    const trigger = drawerReturn.current;
    if (drawer || !trigger) return;
    drawerReturn.current = null;
    if (trigger.isConnected && trigger.getClientRects().length && !trigger.closest('[inert]')) trigger.focus({ preventScroll: true });
  }, [drawer]);
  const openDrawer = (kind, trigger) => {
    setFindOpen(false);
    drawerReturn.current = trigger ?? document.activeElement;
    setDrawer(kind);
  };
  const closeDrawer = () => setDrawer(null);
  const navigate = useCallback((destination, focus = destination === 'new' ? 'idea' : 'heading') => {
    cancelHistory();
    opening.current = null;
    setSettingsReturn(null);
    if (destination !== 'settings') { setSettingsSection('appearance'); setPacksSub('installed'); }
    // Moving to another view closes its drawer; focus goes to the new view, not back to the trigger.
    drawerReturn.current = null; setDrawer(null);
    setHistory(null); setReviewActive(false); setFindOpen(false); setEditingAttachment(null); setMessage(''); setLaterSaid('');
    focusNext.current = focus; setTab(destination);
  }, [cancelHistory]);
  const railNavigate = value => {
    if (value === 'packs') { setPackTarget(null); navigate('settings'); setSettingsSection('packs'); setPacksSub('installed'); return; }
    if (value === 'new') { newIdea(); return; }
    if (value === 'apps') {
      openedAppSnapshot.current = null;
      setPendingAppReload(null);
      setAppsView(p => ({ ...p, open: null }));
      navigate('apps');
      return;
    }
    setReveal(null);
    if (value === 'settings' && tab === 'settings' && settingsSection === 'packs') setSettingsSection('appearance');
    navigate(value, value === 'overview' && (selection || position.current) ? 'row' : undefined);
  };
  const openPackApp = key => {
    const found = latestData.current.packApps?.items?.find(a => a.key === key);
    if (!found) return;
    openedAppSnapshot.current = { ...found, status: 'installed', packInstalled: true };
    setPendingAppReload(null);
    setAppsView(p => ({ ...p, st: 'installed', sel: key, open: key }));
    navigate('apps', 'app-heading');
  };
  const closePackApp = () => {
    const prev = appsView.open;
    openedAppSnapshot.current = null;
    setPendingAppReload(null);
    setAppsView(p => ({ ...p, open: null, ...(prev ? { sel: prev } : {}) }));
    focusNext.current = prev ? 'app-tile' : 'heading';
  };
  const viewPackInSettings = (name, installed = true) => {
    setPackTarget({ name, installed: Boolean(installed), seq: ++appActionSeq.current });
    navigate('settings'); setSettingsSection('packs'); setPacksSub(installed ? 'installed' : 'available');
  };
  const requestPackAppAction = (operation, app, trigger) => {
    if (appAction || !app) return;
    const fromDrawer = drawer === 'right';
    appActionReturn.current = fromDrawer ? { trigger: drawerReturn.current, tileKey: null } : { trigger: trigger ?? document.activeElement, tileKey: app.key };
    if (fromDrawer) { drawerReturn.current = null; setDrawer(null); }
    setAppAction({
      id: ++appActionSeq.current, operation, name: app.pack, appKey: app.key, trigger: trigger ?? document.activeElement,
      source: null, checking: operation === 'remove-app' ? 'Checking installed app files...' : 'Checking pack source...',
      label: 'Default catalog', changes: null, resolves: null,
    });
  };
  const closeAppAction = () => {
    const ret = appActionReturn.current;
    appActionReturn.current = null;
    setAppAction(null);
    requestAnimationFrame(() => {
      const ok = n => Boolean(n?.isConnected && !n.disabled && n.getAttribute('aria-disabled') !== 'true' && n.getClientRects().length && !n.closest('[inert]'));
      const tile = ret?.tileKey && main.current?.querySelector(`[data-app-tile="${CSS.escape(ret.tileKey)}"]`);
      const target = ok(ret?.trigger) ? ret.trigger : ok(tile) ? tile : pageHeading(main.current?.querySelector('#dude-panel-apps'));
      if (target) { if (target.tagName === 'H1') target.tabIndex = -1; target.focus({ preventScroll: true }); }
    });
  };
  const handleAppActionApplied = (op, name, _res, inc) => {
    const key = appAction?.appKey ?? null;
    if (op === 'add-app' || (op === 'install' && inc !== false)) {
      if (appsView.open && (appsView.open === key || openedAppSnapshot.current?.pack === name)) setPendingAppReload(appsView.open);
      setAppsView(p => ({ ...p, st: 'installed', ...(key ? { sel: key } : {}) }));
      if (key && !appsView.open) appActionReturn.current = { trigger: null, tileKey: key };
    }
  };
  useEffect(() => {
    if (tab !== 'apps' || reviewActive || history || drawer || findOpen || appAction || updateRequest) return undefined;
    const onKey = e => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (appsView.open) { e.preventDefault(); closePackApp(); }
      else if (appsView.q) { e.preventDefault(); setAppsView(p => ({ ...p, q: '' })); focusNext.current = 'app-search'; }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, reviewActive, history, drawer, findOpen, appAction, updateRequest, appsView.open, appsView.q]);
  const openWork = (context, focus) => {
    setSelection({ ideaPath: context.ideaPath, specPath: context.specPath, title: context.title });
    position.current = context;
    navigate('context', focus);
  };
  const backToWorkbench = () => navigate('overview', 'row');
  const clearWork = () => {
    setSelection(null); setWb(previous => ({ ...previous, query: '', scope: 'all' }));
    scroll.current = 0; position.current = null;
    navigate('overview', 'search');
  };
  const openAttachmentEditor = useCallback((scope, item) => {
    if (!item || item.kind !== 'upload' || item.fk !== 'image') return;
    setEditingAttachment(current => {
      if (current) return current;
      const list = newWork[scope]?.att || [];
      const otherBytes = list.reduce(
        (sum, entry) => sum + (entry.kind === 'upload' && entry.id !== item.id ? (entry.bytes || 0) : 0),
        0,
      );
      return { scope, item: { ...item }, otherBytes };
    });
    setDrawer(null);
    setFindOpen(false);
    setMessage('');
  }, [newWork]);
  const restoreAnnotateFocus = useCallback(attachmentId => {
    requestAnimationFrame(() => {
      const target = attachmentId
        ? main.current?.querySelector(`[data-nw-annotate="${CSS.escape(attachmentId)}"]`)
        : null;
      if (target && !target.disabled && target.getClientRects().length) target.focus({ preventScroll: true });
      else titleRef.current?.focus({ preventScroll: true });
    });
  }, []);
  const handleAttachmentSaved = useCallback((updated, meta = {}) => {
    const active = editingAttachment;
    if (!active || !updated?.attachmentId) return;
    const { scope } = active;
    const count = meta.count || 0;
    const suffix = meta.hasComments ? ' and a comment legend' : '';
    const notice = `Updated ${updated.name} with ${plural(count, 'annotation')}${suffix}.`;
    setNewWork(previous => ({
      ...previous,
      [scope]: {
        ...previous[scope],
        savedNotice: notice,
        att: previous[scope].att.map(entry => (entry.id === updated.attachmentId
          ? {
            ...entry,
            name: updated.name,
            bytes: updated.bytes,
            mime: updated.mime,
            sha256: updated.sha256,
            rev: (entry.rev || 0) + 1,
          }
          : entry)),
      },
    }));
    setEditingAttachment(null);
    restoreAnnotateFocus(updated.attachmentId);
  }, [editingAttachment, restoreAnnotateFocus]);
  const handleAttachmentCancel = useCallback(() => {
    const id = editingAttachment?.item?.id ?? null;
    setEditingAttachment(null);
    restoreAnnotateFocus(id);
  }, [editingAttachment, restoreAnnotateFocus]);
  // New work's Cancel returns to the view it was opened from.
  const newIdea = () => {
    if (tab !== 'new') beforeNew.current = tab;
    navigate('new', 'idea');
  };
  // Back to the Inbox list from a message focuses that message's row.
  const selectRequest = (key, row = null) => {
    setSelectedRequest(key);
    requestRow.current = row;
    navigate('needs', row ? 'request-row' : undefined);
  };
  const markRead = useCallback((keys, value) => setReadKeys(previous => {
    const next = new Set(previous);
    for (const key of keys) { if (value) next.add(key); else next.delete(key); }
    return next;
  }), []);
  const memoChange = (path, change) => setMemo(previous => ({ ...previous, [path]: { ...previous[path], ...change } }));
  // A Find work result opens its destination: a work item, a pack app, a catalog entry, or Settings > Packs.
  const pickFound = result => {
    setFindOpen(false);
    if (result.kind === 'work') { openWork(result.row.context); return; }
    if (result.kind === 'packs') { railNavigate('packs'); return; }
    if (result.kind === 'apps') {
      if (latestData.current.packApps?.items?.some(a => a.key === result.key)) openPackApp(result.key);
      else {
        openedAppSnapshot.current = null;
        setAppsView(p => ({ ...p, st: 'available', sel: result.key, open: null, q: '' }));
        navigate('apps', 'app-tile');
      }
      return;
    }
    setReveal(result.key);
    navigate(result.kind, 'reveal');
  };
  const changeFind = open => {
    if (open) setDrawer(null);
    setFindOpen(open);
    if (!open) return;
    const catalog = latestData.current.catalog;
    const unread = CATALOG_KINDS.filter(kind => !catalog[kind] && !catalog.loading[kind]);
    if (unread.length) void latestData.current.readCatalog(unread);
  };
  // An import permission opens in Inbox. Settings stays mounted and
  // remembers that it was on Add/import. The other Settings state is cleared by
  // navigating away, so the view is set again after it.
  const openPermission = receipt => {
    const record = importPermission(latestData.current, receipt);
    if (!record) {
      setMessage('This import permission is no longer current. Nothing was sent. Read the current request before responding.');
      data.reconcile();
      return;
    }
    const key = requestKey(latestData.current.needs, record);
    navigate('needs');
    setSelectedRequest(key);
    setSettingsReturn({ key, section: 'packs', sub: 'import' });
    setSettingsSection('packs'); setPacksSub('import');
  };
  // Back to the exact request: focus its status in Add/import.
  const returnToSettings = () => {
    const returning = settingsReturn;
    navigate('settings', 'import-status');
    if (returning) { setSettingsSection(returning.section); setPacksSub(returning.sub); }
  };
  const openReview = async (record, restore = false) => {
    cancelHistory();
    if (opening.current) {
      if (restore) throw new Error('A review is already opening. Your markup is retained.');
      return;
    }
    const key = requestKey(data.needs, record);
    const returning = restore ? reviewReturn.current : rememberReturn();
    const intent = {};
    opening.current = intent;
    if (!restore) setMessage('');
    const rootKey = data.rootKey;
    const ownsIntent = () => opening.current === intent && rootKey === latestData.current.rootKey;
    const isCurrent = () => ownsIntent() && !latestData.current.issues.needs
      && latestData.current.needs?.coverage.state !== 'unavailable'
      && latestData.current.needs?.requests.some(item =>
        requestKey(latestData.current.needs, item) === key && item.phase === 'pending');
    try {
      if (!isCurrent()) throw new Error('The request is no longer current. Your markup is retained.');
      if (!restore && review?.key === key) { reviewReturn.current = returning; setHistory(null); setReviewActive(true); return; }
      const [opened, module] = await Promise.all([data.openReview(record), loadReviewEngine()]);
      if (!ownsIntent()) return;
      if (!isCurrent()) {
        throw new Error('The request changed before Review could open. Return to the current owner context.');
      }
      if (restore && opened.submissionId !== review?.review.submissionId) {
        throw new Error('The saved submission did not match. Your original markup is retained.');
      }
      reviewReturn.current = returning;
      setSelectedRequest(key);
      setReview({ key, record, review: opened, module, restoreRequested: restore });
      setReviewed(null); setHistory(null); setEditingAttachment(null); setDrawer(null); setFindOpen(false); setReviewActive(true);
    } catch (error) {
      // Recovery errors belong to the existing Review notice, not a new row
      // above the frame. The old engine stays mounted if opening fails.
      if (!ownsIntent()) return;
      if (restore) throw error;
      setMessage(error.message);
    }
    finally {
      if (opening.current === intent) opening.current = null;
      data.reconcile();
    }
  };
  const reviewEntry = records => {
    cancelHistory();
    if (records.length === 1) void openReview(records[0]);
    else selectRequest(null);
  };
  // 113: what a card needs to show Dude's next step, here and on the page of its message in Inbox.
  const stepProps = step => {
    const row = rows.find(row => row.ideaPath === step.ideaPath);
    const openItem = (patch, focus) => {
      const context = row?.context ?? { ideaPath: step.ideaPath, specPath: null }, scope = scopeKey(context);
      viewItem(scope, { tab: 'overview', ...patch(itemViews[scope]) });
      openWork(context, focus);
    };
    return {
      card: stepCard(step, row && nextStages(row), row && canShip(row)), row, onItem: openWork, heading, outdated: step.id !== data.needs?.next?.id,
      writing: writing?.step.id === step.id ? writing : null, onWriting: field => setWriting(field && { ...field, step }),
      onAnswer: async body => {
        const problem = await data.answerNext({ id: step.id, ...body });
        if (problem === null) { setWriting(null); setDrafts(previous => ({ ...previous, [stepKey(step)]: undefined })); }
        return problem;
      },
      onGo: place => {
        if (place === 'form') selectRequest(stepKey(step));
        else if (place === 'questions') openItem(view => ({ bq: { ...view?.bq, disclosureOpen: true } }), 'questions');
        else if (place === 'ship') openItem(() => ({ confirm: 'ship' }));
        else { setNewWork(previous => ({ ...previous, mode: place })); newIdea(); }
      },
    };
  };
  const reviewable = (context, record) => previewEligibility(context, data).records.includes(record);
  const requestProps = record => {
    const { scope, requestRef } = record.request, key = requestKey(data.needs, record);
    return {
      card: requestCard(record, reviewable({ kind: 'feature', status: 'defined', ...scope }, record), reviewed === key),
      row: rows.find(row => matchesRequestScope(row.context, scope)), onItem: openWork,
      onGo: place => {
        if (place === 'review') void openReview(record);
        // From Add/import, there is a way back.
        else if (importActive && requestRef.startsWith('import:')) openPermission(requestRef.slice(7));
        else selectRequest(key);
      },
    };
  };
  // A finished Send takes the button that opened Review away, so Back during a Send goes to the heading, which stays.
  const returnReview = sending => {
    cancelHistory();
    opening.current = null;
    const returning = sending ? { ...reviewReturn.current, element: null, selector: null } : reviewReturn.current;
    focusNext.current = { kind: 'review-return', returning };
    setReviewActive(false); setTab(returning?.tab || 'needs');
  };
  const onReviewed = useCallback((key, valid) => {
    setReviewed(previous => valid ? key : previous === key ? null : previous);
    if (!valid) setDrafts(previous => previous[key]?.approval
      ? { ...previous, [key]: { ...previous[key], approval: false } } : previous);
  }, []);
  const openHistory = async (scope, submissionId) => {
    cancelHistory();
    opening.current = null;
    setMessage('');
    const controller = new AbortController();
    historyRead.current = controller;
    const rootKey = data.rootKey;
    const returning = { ...rememberReturn(), fromReview: reviewActive };
    const current = () => historyRead.current === controller && !controller.signal.aborted
      && rootKey === latestData.current.rootKey;
    try {
      const record = await data.readHistory(scope, submissionId, controller.signal);
      if (!current()) return;
      focusNext.current = null;
      setDrawer(null);
      setHistory({ record, returning });
      setReviewActive(false);
    } catch (error) {
      if (current()) setMessage(error.message);
    } finally {
      if (historyRead.current === controller) historyRead.current = null;
    }
  };
  const returnHistory = () => {
    cancelHistory();
    opening.current = null;
    const returning = history.returning;
    focusNext.current = { kind: 'review-return', returning };
    setHistory(null); setReviewActive(returning.fromReview);
  };
  // 072: Review update and Update to <tag> open the one update dialog, which prepares at once.
  const openUpdate = trigger => {
    cancelHistory(); opening.current = null;
    setUpdateRequest({ id: ++updateRequests.current, trigger });
  };
  // Later hides the notice for this session only. Focus moves to the page title, which stays.
  const later = async () => {
    const answer = await data.updateAction({ op: 'later' });
    if (!answer.ok) return;
    const heading = needsPanel.current?.querySelector('h1');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    setLaterSaid('');
    setTimeout(() => setLaterSaid('Hidden for this session. About in Settings still shows the update.'), 30);
  };
  // After an update starts writing, this Canvas is finished: once no dialog shows its outcome, only
  // the old-session page remains, with the words a reload gets from the server.
  const handoff = Boolean(data.updates && data.updates.gate !== 'open' && !updateRequest);
  // Inbox's list shows the notice while the server has one, and the temporary folders this session kept, after Later too.
  const updatesListed = tab === 'needs' && !reviewActive && !history && !displayedRequest && !openStep(data.needs, writing, drafts, selectedRequest);
  const notice = updatesListed ? data.updates?.notice ?? null : null;
  const kept = updatesListed ? data.updates?.kept ?? [] : [];
  const unavailable = data.issues.needs || data.needs?.coverage.state === 'unavailable';
  const readAt = data.projection?.complete ? data.projection.readAt : null;
  const sourcesActive = settingsActive && settingsSection === 'packs' && packsSub === 'sources';
  const packsListed = settingsActive && settingsSection === 'packs' && !importActive;
  // The Catalog word is honest about a read that was partial or never made.
  const catalogWord = catalogCoverageText(data.packs);
  // Add/import reads no pack, so its status makes no installed or catalog claim.
  // Appearance is the choices for this user on this computer, never a pack or project fact;
  // Accounts is the session's GitHub sign-in (089), never a pack or project fact either.
  const settingsStatus = aboutActive ? aboutFooter(aboutRead) : appearanceActive ? 'Appearance · This computer, all projects'
    : accountsActive ? 'Accounts · This session'
    : importActive
    ? `Add/import · ${unavailable || !data.needs ? 'Current request coverage unavailable'
      : data.connected ? 'Connected' : 'Reconnecting; no automatic resend'}`
    : data.packsLoading ? 'Reading packs…'
      : sourcesActive ? `Sources · Catalog: ${catalogWord}`
        : `Installed: ${data.packs?.coverage.installed.state || 'unavailable'} · Catalog: ${catalogWord}${projectStatus(data.packs)}`;
  const inbox = inboxStats(data, readKeys);
  const openCount = rows.filter(row => row.open === true).length;
  const counted = kind => (data.catalog[kind]?.items ? <span className="dude-nav-count">{data.catalog[kind].items.length}</span> : null);
  const counts = {
    overview: rows.length ? <span className="dude-nav-count">{openCount} open</span> : null,
    needs: <span className={inbox.known && inbox.unread ? 'dude-nav-unread' : 'dude-nav-count'}>{inbox.known
      ? `${inbox.unread || inbox.open}${inbox.partial ? ' · partial' : ''}` : "Can't confirm"}</span>,
    inboxName: inbox.name, specialists: counted('specialists'), skills: counted('skills'), memory: counted('memory'),
  };
  const { installed: installedApps, available: availableApps } = normalizePackApps(data.packApps);
  const visibleApps = (appsView.st === 'available' ? availableApps : installedApps)
    .filter(item => matchesAppQuery(item, appsView.q));
  const openedApp = appsView.open
    ? (installedApps.find(a => a.key === appsView.open) ?? openedAppSnapshot.current)
    : null;
  const handleDeclarativeDraftChange = useCallback((key, nextDraft) => {
    setDeclarativeDrafts(previous => {
      if (nextDraft == null) {
        if (!Object.hasOwn(previous, key)) return previous;
        const next = { ...previous };
        delete next[key];
        return next;
      }
      return { ...previous, [key]: nextDraft };
    });
  }, []);
  useEffect(() => {
    if (!data.packApps || data.issues.packApps || data.packApps.coverage?.state === 'unavailable') return;
    const liveRevs = new Map((data.packApps.items ?? []).map(item => [item.key, item.revision]));
    setDeclarativeDrafts(previous => {
      const keys = Object.keys(previous);
      if (keys.length === 0) return previous;
      let changed = false;
      const next = {};
      for (const key of keys) {
        const entry = previous[key];
        const liveRev = liveRevs.get(key);
        if (liveRev && entry && entry.appRevision === liveRev) next[key] = entry;
        else changed = true;
      }
      return changed ? next : previous;
    });
  }, [data.packApps, data.issues.packApps]);
  useEffect(() => {
    if (!pendingAppReload) return;
    if (appsView.open !== pendingAppReload) { setPendingAppReload(null); return; }
    const live = installedApps.find(a => a.key === pendingAppReload && (a.framePath || a.initialSurface));
    if (!live) return;
    openedAppSnapshot.current = live;
    setPendingAppReload(null);
    setAppReloadSeq(s => s + 1);
  }, [pendingAppReload, appsView.open, data.packApps]);
  const selectedGridApp = visibleApps.find(a => a.key === appsView.sel) ?? visibleApps[0] ?? null;
  const inspectorApp = appsView.open ? openedApp : selectedGridApp;
  const railCurrent = reviewActive || history ? 'needs' : tab === 'settings' && settingsSection === 'packs' ? 'packs' : tab;
  // The context pane belongs to the view: provenance and links beside work, mode-specific
  // guidance/preview beside New work, AppsInspector beside Apps, the Appearance live preview
  // beside Settings > Appearance, and nothing beside Settings > Accounts or other Settings sections.
  const rightKind = covered ? null : tab === 'settings' ? (settingsSection === 'appearance' ? 'preview' : null)
    : tab;
  const rightTitle = rightKind === 'new' ? newWorkContextTitle(newWork.mode)
    : rightKind === 'apps' ? (inspectorApp?.name ?? 'Apps')
    : ({ overview: 'Workspace', needs: 'About Inbox', preview: 'Preview' }[rightKind] ?? 'Details');
  const rightDocked = Boolean(docked && rightKind && rightOpen);
  if (drawer === 'right' && (docked || !rightKind)) setDrawer(null);
  if (drawer === 'nav' && docked) setDrawer(null);
  // Revealing the docked preview unmounts Jump to preview, so focus moves to the pane body instead of dropping to body.
  useLayoutEffect(() => {
    if (!focusPreview.current) return;
    focusPreview.current = false;
    if (rightDocked && rightKind === 'preview') paneBodyRef.current?.focus({ preventScroll: true });
  }, [rightDocked, rightKind, docked]);
  const openPreview = trigger => {
    if (!docked) { openDrawer('right', trigger); return; }
    if (rightDocked) { paneBodyRef.current?.focus({ preventScroll: true }); return; }
    focusPreview.current = true;
    setRightOpen(true);
  };
  const openAccounts = useCallback(() => {
    navigate('settings');
    setSettingsSection('accounts');
  }, [navigate]);
  const openNewWorkContext = event => {
    if (!docked) { openDrawer('right', event?.currentTarget); return; }
    setRightOpen(true);
  };
  const refreshPacks = packsListed;
  const refresh = () => (refreshPacks ? data.reloadPacks() : data.refresh());
  const refreshLabel = refreshPacks ? 'Reload packs' : 'Refresh';
  const toggleSection = key => setCollapsed(previous => {
    const next = new Set(previous);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  // 113: Dude's current next step, or else the newest request that Dude waits for. While the user writes an answer, its card stays, even if Dude has a
  // newer one by now. An item's own page already has `Open in Review`, so it needs no card for its mockup (FR-005).
  const current = data.needs?.next, nextStep = writing && writing.step.id !== current?.id ? writing.step : current;
  const waiting = !nextStep && data.needs?.requests.findLast(record => record.phase === 'pending');
  const ownMockup = waiting && tab === 'context' && ['overview', 'design'].includes(itemView.tab)
    && reviewable(selectedRow?.context, waiting);
  const next = nextStep ? stepProps(nextStep) : waiting && !ownMockup ? requestProps(waiting) : null;
  // WebKit lets a page jump when something above the user's place appears or goes. So the page moves along with the card.
  // Review, its history, and the image editor cover all pages, and the page loses its place. So it gets that back afterwards.
  useLayoutEffect(() => {
    const panel = shownPanel(), before = cardSpace.current, space = cardSpaceIn(panel);
    if (!panel) { before.covered = true; return; }
    if (before.tab === tab && before.scrolled && (before.covered || space !== before.space)) panel.scrollTop = before.scrolled + space - before.space;
    cardSpace.current = { tab, space, scrolled: panel.scrollTop };
  }, [next?.card.id, next?.card.sent, tab, covered]);
  const lanes = Object.keys(LANE).map(lane => [lane, rows.filter(row => row.lane === lane).length]).filter(([, count]) => count);
  const appsCtl = {
    data, view: appsView, setView: setAppsView, installed: installedApps, available: availableApps,
    visible: visibleApps, selected: selectedGridApp, inspectorApp, dialogOpen: Boolean(appAction),
    open: openPackApp, close: closePackApp, openPacks: () => railNavigate('packs'),
    viewPack: viewPackInSettings, requestAction: requestPackAppAction,
  };
  const paneBody = rightKind === 'overview' ? <>
    <section className="dude-pane-section"><h3>Lanes and authority</h3>
      {data.loading ? <p>Reading recorded work…</p> : <dl className="dude-font-report">{lanes.map(([lane, count]) => <React.Fragment key={lane}>
        <dt>{LANE[lane]}</dt><dd>{plural(count, 'item')} · {AUTHORITY[lane]}</dd></React.Fragment>)}</dl>}
      <p className="dude-eyebrow">{openCount} open · {rows.filter(row => row.open === false).length} closed. Numbers show capture order only.</p></section>
    <section className="dude-pane-section"><h3>Working on</h3>
      {selection ? <><p>{captureNumber(selection)} · {selectedRow?.title || contextTitle(selection)}</p>
        <span className="dude-code">{selection.ideaPath}</span>
        <Button className="self-start shrink-0" size="sm" onClick={() => openWork(selectedRow?.context ?? selection)}>Open work item</Button></>
        : <p className="dude-eyebrow">Nothing is selected. Choose a row or use Find work.</p>}</section>
    <section className="dude-pane-section"><h3>Inbox</h3><p>{inbox.coverage}</p>
      <Button className="self-start shrink-0" size="sm" variant="ghost" onClick={() => navigate('needs')}>Open Inbox</Button></section>
    <section className="dude-pane-section"><h3>Reads</h3>
      <p className="dude-eyebrow">{readAt ? <>Last complete read <When at={readAt} />.</> : 'No complete read yet.'} Connected does not
        mean freshly read; use Refresh after Dude finishes in chat.</p></section>
  </> : rightKind === 'needs' ? <>
    <section className="dude-pane-section"><h3>Coverage</h3><p>{inbox.coverage}</p></section>
    <section className="dude-pane-section"><h3>Unread and read</h3><p className="dude-eyebrow">Unread items are bold with a dot.
      Opening a message marks it read; use its envelope button or Mark as unread to revisit it. Read state stays in this tab.</p></section>
    <section className="dude-pane-section"><h3>What arrives here</h3><p className="dude-eyebrow">What you have to do for Dude's current <code>Next:</code>,
      and everything that Dude is waiting for.</p></section>
    <section className="dude-pane-section"><h3>Receipts</h3><p className="dude-eyebrow">Sent means delivered. Accepted means the owner
      recognized it. Applied appears only when the owner reports the change.</p></section>
  </> : rightKind === 'new' ? <NewWorkContext draft={newWork} rows={rows} links={links} data={data} onAccounts={openAccounts} />
    : rightKind === 'preview' ? <AppearanceLivePreview onBack={drawer === 'right' ? closeDrawer : null} />
    : rightKind === 'apps' ? <AppsInspector ctl={appsCtl} />
    : rightKind === 'context' ? (selectedRow ? <FeatureDetails data={data} row={selectedRow} p={orientation} links={links} view={itemView}
      onOpen={openWork} onSelectRequest={record => selectRequest(messageKey(data.needs, record))} />
      : <p className="dude-eyebrow">Details of the selected work item appear here.</p>)
      : rightKind ? <CatalogPane kind={rightKind} data={data} reveal={reveal} /> : null;
  // Below 1080px the context pane lives in its drawer; the selected record's details move with it.
  const paneContent = <div ref={paneBodyRef} className="dude-pane-body"
    data-drawer-start={drawer === 'right' ? '' : undefined} tabIndex={-1}>{paneBody}</div>;
  const rail = props => <Rail current={railCurrent} counts={counts} collapsed={collapsed}
    installedApps={installedApps} openAppKey={appsView.open} onToggle={toggleSection} onOpenApp={openPackApp} {...props} />;
  return <LiveAnnouncerProvider>
    <div data-dude-canvas-root="" data-density={density} className={cn('dude-page dude-app', handoff && 'hidden')}>
      <a className="dude-skip" href="#dude-main">Skip to main content</a>
      <DiagramDefs />
      {!focusedWorkspace && <header className="dude-topbar">
        <div className="dude-top-left">
          {(!docked || !navOpen) && <Button variant="ghost" size="icon" className="dude-top-button"
            aria-label={docked ? 'Show navigation' : 'Open navigation'} title={docked ? 'Show navigation' : 'Open navigation'}
            aria-haspopup={docked ? undefined : 'dialog'} aria-expanded={docked ? false : drawer === 'nav'}
            onClick={event => (docked ? setNavOpen(true) : openDrawer('nav', event.currentTarget))}>
            <Menu aria-hidden="true" />
          </Button>}
          {tab === 'context' && !history ? <Button variant="ghost" className="dude-top-button"
            onClick={backToWorkbench} aria-label="Back to Workbench">
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            Workbench
          </Button>
            : OWN_HEADING.has(tab) || history ? <span className="dude-top-title" aria-hidden="true">{history ? 'Review history' : TITLES[tab]}</span>
              : <h1 ref={titleRef} className="dude-title dude-top-title" tabIndex={-1}>{TITLES[tab]}</h1>}
        </div>
        <Toolbar className="dude-top-right" aria-label="Workspace">
          <FindWork open={findOpen} onOpenChange={changeFind} rows={rows} data={data} selection={selection}
            onPick={pickFound} onClear={() => { setFindOpen(false); clearWork(); }} />
          <ToolbarButton
            className={cn(
              'dude-top-button dude-inbox-chip gap-1.5 whitespace-nowrap border border-border bg-raised',
              'hover:not-disabled:border-border active:not-disabled:border-border',
              tab === 'needs' && 'dude-inbox-chip-current bg-selected',
            )}
            aria-label={inbox.name} aria-current={tab === 'needs' ? 'page' : undefined}
            onClick={() => navigate('needs')}>
            <Inbox data-icon="inline-start" aria-hidden="true" />
            <span className="dude-chip-detail">Inbox</span>
            <span className="font-semibold">{inbox.known ? inbox.unread || inbox.open : "Can't confirm"}</span>
            {inbox.unread > 0 && <span className="dude-chip-detail">unread</span>}
            {inbox.blocking > 0 && <span className="text-attention dude-chip-detail">· {inbox.blocking} blocking</span>}
            {inbox.partial && <span className="dude-chip-detail">· partial</span>}
          </ToolbarButton>
          <ToolbarButton className="dude-top-button" aria-label="New work" title="New work" onClick={newIdea}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            <span className="dude-wide-label">New work</span>
          </ToolbarButton>
          <ToolbarButton className="dude-top-button" title={refreshPacks ? 'Reload pack information'
            : 'Refresh: reread work and Inbox'} aria-label={refreshLabel}
            aria-busy={refreshPacks ? data.packsLoading : data.loading || data.selecting} onClick={refresh}>
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
            <span className="dude-wide-label">{refreshLabel}</span>
          </ToolbarButton>
          {rightKind && <ToolbarButton size="icon" className="dude-top-button" aria-label="Context pane"
            title={(docked ? rightOpen : drawer === 'right') ? 'Hide context pane' : 'Show context pane'}
            aria-controls={docked ? 'dude-context-pane' : undefined} aria-haspopup={docked ? undefined : 'dialog'}
            aria-expanded={docked ? rightOpen : drawer === 'right'}
            onClick={event => (docked ? setRightOpen(open => !open) : openDrawer('right', event.currentTarget))}>
            <PanelRight aria-hidden="true" />
          </ToolbarButton>}
        </Toolbar>
      </header>}
      <div className="dude-shell-body">
        {docked && navOpen && !focusedWorkspace && rail({ onNavigate: railNavigate, onClose: () => setNavOpen(false),
          width: navWidth, onWidth: setNavWidth })}
        <main ref={main} id="dude-main" tabIndex={-1} className="dude-product" aria-label="Workspace">
          {message && <Notice intent="warning" title="Action unavailable">{message}</Notice>}
          {data.authorityChanged && <Notice title="The joined provider changed">
            Earlier session receipts no longer establish current authority. Nothing was resent. Saved work items and sealed feedback remain in their canonical sources.
          </Notice>}
          {VIEWS.map(value => <div key={value} id={`dude-panel-${value}`} role="tabpanel"
            aria-label={TITLES[value]} hidden={covered || value !== tab}
            ref={value === 'needs' ? needsPanel : undefined}
            onScroll={event => { if (value === tab && !covered) cardSpace.current.scrolled = event.currentTarget.scrollTop; }}
            className={cn('dude-detail', value === 'settings' && 'dude-settings-panel',
              value === 'needs' && 'dude-needs-panel', value === 'apps' && 'dude-apps-panel')}>
            {value === tab && value !== 'needs' && !covered && <NextCard heading={heading} {...next} />}
            {value === 'settings' ? (settingsActive || settingsReturn) && <Settings key={data.rootKey} data={data}
              active={settingsActive} section={settingsSection} onSection={setSettingsSection}
              sub={packsSub} onSub={setPacksSub} onPermission={openPermission} onAboutRead={setAboutRead}
              updates={{ updates: data.updates, updatesError: data.updatesError, onAction: data.updateAction, onUpdate: openUpdate }}
              onPreview={openPreview} previewShown={rightDocked} previewAsDialog={!docked} heading={titleRef}
              onOpenApp={openPackApp} targetPack={packTarget} />
              : covered || value !== tab ? null : value === 'overview' ? <Workbench data={data} rows={rows} links={links}
                selection={selection} wb={wb} onWb={next => {
                  // A new scope, filter, grouping, or view starts the list from its top; folding a group keeps the place.
                  if (['query', 'scope', 'group', 'view'].some(key => next[key] !== wb[key])) { scroll.current = 0; position.current = null; }
                  setWb(next);
                }} scroll={scroll} position={position} onOpen={openWork} onNew={newIdea} resultsId={resultsId} search={search} />
              : value === 'apps' ? <>
                {openedApp ? <PackAppHost key={`${openedApp.key}:${appReloadSeq}`} app={openedApp} data={data} theme={themeState}
                  draft={declarativeDrafts[openedApp.key] ?? null} onDraftChange={handleDeclarativeDraftChange}
                  onBack={closePackApp} onReload={() => {
                    const live = installedApps.find(a => a.key === appsView.open);
                    if (live) openedAppSnapshot.current = live;
                    if (appsView.open) handleDeclarativeDraftChange(appsView.open, null);
                    setAppReloadSeq(s => s + 1);
                  }}
                  onInstallApp={(app, trigger) => requestPackAppAction('add-app', app, trigger)} />
                  : <AppsLauncher ctl={appsCtl} />}
                <PackActionDialog action={appAction} shown={tab === 'apps' && !reviewActive && !history}
                  data={data} onClose={closeAppAction} onApplied={handleAppActionApplied} />
              </>
              : value === 'context' ? (selectedRow ? <FeatureView key={data.rootKey} data={data} row={selectedRow} rows={rows} links={links} p={orientation}
                view={itemView} onView={onItemView} onOpen={openWork} onInbox={() => navigate('needs')}
                isReviewed={record => requestKey(data.needs, record) === reviewed} onSelectRequest={record => selectRequest(record && requestKey(data.needs, record))}
                onReview={reviewEntry} onHistory={openHistory} onHistoryReady={restoreReturnFocus} />
                : <div className="flex flex-col gap-3 min-w-0"><h1 className="dude-title" tabIndex={-1}>{selection ? `${captureNumber(selection)} ${contextTitle(selection)}`
                  : 'No work item is selected'}</h1>{selection ? <Notice intent="warning" title="The selected source is unavailable">
                    Its exact identity, <code>{selection.ideaPath}</code>, is retained. No other record has been selected.</Notice>
                    : <p>Use Find work in the top bar or choose a row in Workbench to open it here.</p>}</div>)
              : CATALOG_VIEWS.has(value) ? <TeamCatalog kind={value} data={data} reveal={reveal} onReveal={setReveal}
                memo={memo} onMemo={memoChange} onInbox={() => navigate('needs')} />
              : value === 'needs' ? <><p className="dude-visually-hidden" role="status" aria-live="polite" aria-atomic="true"
                data-update-later-status="">{laterSaid}</p>
                <NeedsYou data={data} selected={selectedRequest} drafts={drafts}
                  onDraft={(key, value) => setDrafts(previous => ({ ...previous, [key]: value }))}
                  onSelect={selectRequest} scopeTitle={scopeTitle(displayedRequest?.request.scope, rows)} browsingLabel={browsingLabel}
                  scopeName={scope => scopeTitle(scope, rows)} read={readKeys} onRead={markRead}
                  onReview={openReview} reviewedKey={reviewed}
                  onReturn={settingsReturn ? returnToSettings : null} rows={rows} onItem={openWork} writing={writing} stepProps={stepProps}
                  returnLabel="Back to Add/import" />
                {(notice || kept.length > 0) && <NeedsUpdates panel={needsPanel} notice={notice} kept={kept} onReview={openUpdate}
                  onLater={() => void later()} />}</>
                : <NewWork draft={newWork} onChange={setNewWork} rows={rows} links={links} data={data} docked={docked} contextShown={rightDocked}
                  onAccounts={openAccounts} onInbox={() => navigate('needs')} onOpenContext={openNewWorkContext}
                  onOpenItem={openWork} onAnnotate={openAttachmentEditor}
                  onCancel={() => navigate(beforeNew.current, beforeNew.current === 'overview' ? 'row' : undefined)} />}
          </div>)}
          {editingAttachment && !reviewActive && !history && <AttachmentEditor
            key={`${editingAttachment.scope}:${editingAttachment.item.id}:${editingAttachment.item.rev || 0}`}
            scope={editingAttachment.scope} item={editingAttachment.item} otherBytes={editingAttachment.otherBytes}
            theme={tone} data={data} onSaved={handleAttachmentSaved} onCancel={handleAttachmentCancel} />}
          {review && <ReviewWorkspace key={review.review.submissionId} entry={review} active={reviewActive && !history}
            scopeTitle={scopeTitle(review.record.request.scope, rows)} browsingLabel={browsingLabel}
            theme={hostTone} data={data} onReturn={returnReview} onReviewed={onReviewed} onHistory={openHistory}
            onRestore={record => openReview(record, true)} />}
          {history && <ReviewHistory record={history.record} scopeTitle={scopeTitle(history.record.scope, rows)}
            browsingLabel={browsingLabel} onReturn={returnHistory} />}
          {/* A new card says what it is, and the focus stays where it is. */}
          <p className="dude-visually-hidden" role="status" data-next-status="">{next && <span key={next.card.id}>{kindWord(next.card.kind)}: {plain(next.card.title)}</span>}</p>
          <p className="dude-visually-hidden" role="status" aria-live="polite" aria-atomic="true" data-github-session-status="">{githubSaid.status}</p>
          <p className="dude-visually-hidden" role="alert" aria-atomic="true" data-github-session-alert="">{githubSaid.alert}</p>
        </main>
        {rightDocked && <aside id="dude-context-pane" className={cn('dude-side', rightKind === 'preview' && 'dude-side-wide')}
          aria-labelledby="dude-context-title" style={rightWidth ? { width: rightWidth } : undefined}>
          <PaneSplitter end label="Resize context pane" value={rightWidth ?? (rightKind === 'preview' ? 380 : 320)} min={240} max={480}
            home={null} onChange={setRightWidth} />
          <div className="dude-pane-head"><h2 id="dude-context-title">{rightTitle}</h2>
            <Button variant="ghost" size="icon" aria-label="Hide context pane" title="Hide context pane"
              onClick={() => setRightOpen(false)}>
              <X aria-hidden="true" />
            </Button></div>
          {paneContent}
        </aside>}
      </div>
      <footer className={cn('dude-statusbar', reviewActive && 'dude-focused-footer', editing && 'dude-focused-footer', settingsActive && 'max-h-[20dvh] overflow-y-auto break-words')}
        aria-label="Workspace status" tabIndex={focusedWorkspace || settingsActive ? 0 : undefined}>
        <span className="dude-status-item"><span className={cn('dude-status-dot', !data.connected && 'dude-status-off')} aria-hidden="true" />
          <span>Connection: <b>{data.connected ? 'Connected' : 'Reconnecting; no automatic resend'}</b></span></span>
        <span className="dude-status-item">{data.loading ? 'Reading workspace…' : readAt ? <>Work read <When at={readAt} /></> : 'No complete read'}{' · '}Freshness: {data.selecting ? 'reading selected work'
          : data.issues.orientation ? 'unavailable' : data.freshness?.state || 'unavailable'}</span>
        <span className="dude-status-item">Inbox coverage: <b>{inbox.coverage}</b></span>
        {settingsActive && <span className="dude-status-item">{settingsStatus}</span>}
      </footer>
      {drawer === 'nav' && <ModalDrawer label="Navigation" onDismiss={closeDrawer}>
        {rail({ drawer: true, onNavigate: railNavigate, onClose: closeDrawer })}</ModalDrawer>}
      {drawer === 'right' && rightKind && <ModalDrawer label="Context pane" end wide={rightKind === 'preview'} onDismiss={closeDrawer}>
        <div className="dude-pane-head"><h2>{rightTitle}</h2>
          <Button variant="ghost" size="icon" aria-label="Close context pane" title="Close context pane"
            onClick={closeDrawer}>
            <X aria-hidden="true" />
          </Button></div>
        {paneContent}
      </ModalDrawer>}
    </div>
    <UpdateDialog request={updateRequest} updates={data.updates} onAction={data.updateAction} onReread={data.rereadUpdates}
      onClose={() => setUpdateRequest(null)} />
    {handoff && <Handoff updates={data.updates} />}
  </LiveAnnouncerProvider>;
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
