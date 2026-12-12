import React, { StrictMode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AriaLiveAnnouncer, Button, FluentProvider, Input, Popover, PopoverSurface, PopoverTrigger, Tab, TabList, Text, Toolbar,
  ToolbarButton,
} from '@fluentui/react-components';
import {
  AddRegular, ArrowClockwiseRegular, ArrowLeftRegular, ChevronDownRegular, DismissRegular, GridRegular, LibraryRegular, MailInboxRegular,
  NavigationRegular, NotebookRegular, PanelLeftRegular, PanelRightRegular, PeopleRegular, PuzzlePieceRegular, SearchRegular, SettingsRegular,
} from '@fluentui/react-icons';
import { mergeClasses, useCanvasStyles } from './styles.js';
import { useCanvasTheme } from './theme.js';
import { currentRequests, matchesRequestScope, NeedsYou, NewIdea, Notice } from './needs-you.jsx';
import { loadReviewEngine, ReviewHistory, ReviewWorkspace } from './review.jsx';
import { CATALOG_KINDS, importPermission, requestKey, useCanvasData } from './use-canvas-data.js';
import { AppearanceLivePreview, Settings } from './settings.jsx';
import { catalogCoverageText } from './pack-sources.jsx';
import { githubSessionSaid } from './accounts.jsx';
import { aboutFooter } from './about.jsx';
import { Handoff, NeedsUpdates, UpdateDialog } from './bundle-upgrade.jsx';
import { DEFAULT_WORKBENCH, rowsFor, Workbench } from './workbench.jsx';
import { DEFAULT_ITEM_VIEW, FeatureDetails, FeatureView } from './feature-view.jsx';
import { AUTHORITY, DiagramDefs, LANE, linkIndex, plural, When } from './diagrams.jsx';
import { CatalogPane, catalogName, readText, TeamCatalog } from './team-catalog.jsx';

// The shipped view keys stay (overview is Workbench, context the selected work
// item, needs the Inbox, new the capture), so every existing focus and return
// rule keeps working; 089 adds the read-only Team & knowledge views.
const VIEWS = ['overview', 'context', 'needs', 'new', 'specialists', 'skills', 'memory', 'settings'];
const TITLES = { overview: 'Workbench', context: 'Work item', needs: 'Inbox', new: 'New work', specialists: 'Specialists',
  skills: 'Skills', packs: 'Packs', memory: 'Memory', settings: 'Settings' };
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
  const open = known ? feed.requests.filter(record => record.phase === 'pending') : [];
  const blocking = open.filter(record => record.request.blocking).length;
  const unread = open.filter(record => !read.has(requestKey(feed, record))).length;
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
  return [...work,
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
  const s = useCanvasStyles(), id = useId();
  const [query, setQuery] = useState(''), [active, setActive] = useState(0);
  const results = findResults(query, rows, data);
  const at = Math.min(active, Math.max(0, results.length - 1));
  const row = selection && rows.find(row => sameContext(row.context, selection));
  const working = selection ? `${captureNumber(selection)} ${row?.title || contextTitle(selection)}` : null;
  const unread = CATALOG_KINDS.filter(kind => !data.catalog[kind]);
  const choose = result => { setQuery(''); setActive(0); onPick(result); };
  return <Popover open={open} trapFocus positioning="below-end" onOpenChange={(_, input) => onOpenChange(input.open)}>
    <PopoverTrigger disableButtonEnhancement>
      <ToolbarButton className={s.topButton} icon={<SearchRegular />} aria-haspopup="dialog"
        aria-label={working ? `Find work, working on ${working}` : 'Find work'}>
        <span className={s.findLabel}>{working ?? 'Find work'}</span>
      </ToolbarButton>
    </PopoverTrigger>
    <PopoverSurface className={s.finder} aria-label="Find work">
      <Text className={s.eyebrow}>{working ? <>Working on <b>{working}</b></> : 'Browsing all work. Pick a work item or catalog entry to open it.'}</Text>
      <Input type="search" role="combobox" aria-expanded="true" aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={results.length ? `${id}-${at}` : undefined} aria-label="Find work, specialists, skills, packs, or memory"
        placeholder="Number, title, or catalog name" autoComplete="off" value={query}
        onChange={(_, input) => { setQuery(input.value); setActive(0); }}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setActive(Math.max(0, Math.min(results.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1))));
          } else if (event.key === 'Enter' && results[at]) { event.preventDefault(); choose(results[at]); }
        }} />
      <ul id={`${id}-list`} role="listbox" aria-label="Matching work and catalogs" className={s.finderList}>
        {results.map((result, index) => <li key={`${result.kind}:${result.key}`} id={`${id}-${index}`} role="option"
          aria-selected={index === at} className={s.finderOption} onMouseMove={() => setActive(index)} onClick={() => choose(result)}>
          <span><span className={s.finderKind}>{result.prefix}</span>{result.label}</span>
          <span className={s.eyebrow}>{result.meta}</span>
        </li>)}
        {!results.length && <li role="presentation" className={s.eyebrow}>No matches.</li>}
      </ul>
      {query.trim() && unread.length > 0 && <Text className={s.eyebrow}>
        {unread.some(kind => data.catalog.loading[kind]) ? 'Reading catalogs… ' : ''}Not searched yet: {unread.map(kind => TITLES[kind]).join(', ')}.
      </Text>}
      {query.trim() && !data.packs && <Text className={s.eyebrow}>Packs are searched once Settings &gt; Packs has read them.</Text>}
      <div className={s.row}>
        <Button disabled={!selection} onClick={onClear} aria-describedby={`${id}-clear`}>Clear selection</Button>
        <Text id={`${id}-clear`} className={s.eyebrow}>Returns to all work. Inbox answers, drafts, and Review markup stay.</Text>
      </div>
    </PopoverSurface>
  </Popover>;
}

/** The left rail's destinations, in two collapsible sections with Settings pinned last (D1). */
function Rail({ current, counts, collapsed, onToggle, onNavigate, onClose, drawer, width, onWidth }) {
  const s = useCanvasStyles();
  const tab = ([key, label, Icon, count, extra = {}]) => <Tab key={key} value={key} id={`dude-tab-${key}`} icon={<Icon />}
    className={s.navTab} aria-current={current === key ? 'page' : undefined}
    aria-controls={`dude-panel-${key === 'packs' ? 'settings' : key}`} {...extra}>
    <span className={s.navLabel}>{label}</span>{count}
  </Tab>;
  const list = (label, items, rest = {}) => <TabList className={s.navList} vertical selectTabOnFocus={false} aria-label={label}
    selectedValue={items.some(([key]) => key === current) ? current : ''} onTabSelect={(_, input) => onNavigate(input.value)} {...rest}>
    {items.map(tab)}
  </TabList>;
  const section = (key, label, items) => {
    const open = !collapsed.has(key);
    return <section className={s.navGroup} aria-labelledby={`dude-nav-${key}`}>
      <Button id={`dude-nav-${key}`} appearance="subtle" size="small" className={s.navToggle} icon={<ChevronDownRegular />}
        iconPosition="after" aria-expanded={open} aria-controls={`dude-nav-${key}-items`} onClick={() => onToggle(key)}>{label}</Button>
      {list(label, items, { id: `dude-nav-${key}-items`, hidden: !open })}
    </section>;
  };
  return <div className={mergeClasses(s.rail, drawer && s.railInDrawer)} style={width && { width }}>
    <div className={s.railHead}><span className={s.brand}>dude</span>
      <Button appearance="subtle" icon={drawer ? <DismissRegular /> : <PanelLeftRegular />} onClick={onClose}
        aria-label={drawer ? 'Close navigation' : 'Hide navigation'} title={drawer ? 'Close navigation' : 'Hide navigation'} /></div>
    <nav className={s.railScroll} aria-label="Canvas">
      {section('work', 'Work', [['overview', 'Workbench', GridRegular, counts.overview],
        ['needs', 'Inbox', MailInboxRegular, counts.needs, { 'aria-label': counts.inboxName }],
        ['new', 'New work', AddRegular]])}
      {section('team', 'Team & knowledge', [['specialists', 'Specialists', PeopleRegular, counts.specialists],
        ['skills', 'Skills', LibraryRegular, counts.skills], ['packs', 'Packs', PuzzlePieceRegular],
        ['memory', 'Memory', NotebookRegular, counts.memory]])}
    </nav>
    <div className={s.railFoot}>{list('Settings', [['settings', 'Settings', SettingsRegular]])}</div>
    {onWidth && <PaneSplitter label="Resize navigation pane" value={width} min={180} max={340} home={224} onChange={onWidth} />}
  </div>;
}

/**
 * A docked pane's width for this session (the window splitter pattern): drag the seam, or focus it and
 * press Left or Right to move it 16px; Home restores the default. Below 1080px panes are drawers, not resized.
 */
function PaneSplitter({ label, value, min, max, home, end, onChange }) {
  const s = useCanvasStyles(), [drag, setDrag] = useState(null);
  const to = next => onChange(Math.min(max, Math.max(min, Math.round(next))));
  const release = event => {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    setDrag(current => (current && current.id !== event.pointerId ? current : null));
  };
  return <div role="separator" aria-orientation="vertical" tabIndex={0} aria-label={label} aria-valuenow={value}
    aria-valuemin={min} aria-valuemax={max} data-dragging={Boolean(drag)} className={mergeClasses(s.paneSplitter, end && s.paneSplitterEnd)}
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
 * everything else inert, including Fluent portals. The shell shows at most one.
 */
function ModalDrawer({ label, end = false, wide = false, onDismiss, children }) {
  const s = useCanvasStyles(), layer = useRef(null), panel = useRef(null);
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
  return <div ref={layer} className={s.modalLayer} onKeyDownCapture={event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onDismiss(); }
    else if (event.key === 'Tab') {
      const stops = [...panel.current.querySelectorAll('button:not(:disabled):not([tabindex="-1"]), [href], input:not(:disabled), summary, [tabindex="0"]')]
        .filter(node => node.getClientRects().length && !node.closest('[inert]'));
      event.preventDefault(); event.stopPropagation();
      if (!stops.length) return;
      const index = stops.indexOf(document.activeElement);
      const next = index < 0 ? (event.shiftKey ? stops.length - 1 : 0)
        : (index + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
      stops[next].focus({ preventScroll: true });
    }
  }}>
    <div className={s.modalScrim} aria-hidden="true" onClick={onDismiss} />
    <div ref={panel} role="dialog" aria-modal="true" aria-label={label}
      className={mergeClasses(s.modalPanel, end && s.modalEnd, wide && s.modalWide)}>{children}</div>
  </div>;
}

function App() {
  // The confirmed appearance and the host's tone live outside Settings'
  // workspace-keyed lifetime; Review receives only the truthful host tone.
  const s = useCanvasStyles(), { theme, hostTone, density } = useCanvasTheme();
  const [tab, setTab] = useState('overview'), [selection, setSelection] = useState(null);
  const [selectedRequest, setSelectedRequest] = useState(null), [wb, setWb] = useState(DEFAULT_WORKBENCH);
  const [idea, setIdea] = useState(''), [drafts, setDrafts] = useState({});
  const [review, setReview] = useState(null), [reviewActive, setReviewActive] = useState(false);
  const [reviewed, setReviewed] = useState(null), [history, setHistory] = useState(null), [message, setMessage] = useState('');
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
  const settingsActive = tab === 'settings' && !reviewActive && !history;
  const aboutActive = settingsActive && settingsSection === 'about';
  const appearanceActive = settingsActive && settingsSection === 'appearance';
  const accountsActive = settingsActive && settingsSection === 'accounts';
  const importActive = settingsActive && settingsSection === 'packs' && packsSub === 'import';
  const data = useCanvasData(selection, { packsActive: settingsActive || Boolean(settingsReturn) });
  const root = useRef(null), scroll = useRef(0), main = useRef(null), focusNext = useRef(null), opening = useRef(null);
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
  const selectedRow = rows.find(row => sameContext(row.context, selection));
  const displayedRequest = tab === 'needs' && !reviewActive && !history
    ? data.needs?.requests.find(record => requestKey(data.needs, record) === selectedRequest) : null;
  const displayedScope = history?.record.scope || (reviewActive ? review?.record.request.scope : displayedRequest?.request.scope);
  const browsing = Boolean(selection && displayedScope && !matchesRequestScope(selection, displayedScope));
  const browsingLabel = browsing ? `${captureNumber(selection)} · ${selectedRow?.context.title
    || selection.title || selection.specPath || selection.ideaPath}` : null;
  const itemScope = selection ? JSON.stringify([data.rootKey, selection.ideaPath, selection.specPath]) : null;
  const rootChanged = root.current && data.rootKey && root.current !== data.rootKey;
  const orientation = rootChanged ? null : currentOrientation(data, selectedRow?.context);
  const itemView = { ...DEFAULT_ITEM_VIEW, ...itemViews[itemScope] };
  const onItemView = patch => setItemViews(previous => ({ ...previous, [itemScope]: { ...previous[itemScope], ...patch } }));
  const cancelHistory = useCallback(() => {
    historyRead.current?.abort();
    historyRead.current = null;
  }, []);
  useEffect(() => {
    if (root.current && data.rootKey && root.current !== data.rootKey) {
      cancelHistory();
      opening.current = null;
      setTab('overview'); setSelection(null); setSelectedRequest(null); setWb(DEFAULT_WORKBENCH); setItemViews({});
      setIdea(''); setDrafts({}); setReview(null); setReviewActive(false); setReviewed(null); setHistory(null);
      setMessage(''); setReadKeys(new Set()); setMemo({});
      setSettingsReturn(null);
      setSettingsSection('appearance'); setPacksSub('installed');
      reviewReturn.current = null;
      setFindOpen(false); setReveal(null); setDrawer(null); position.current = null;
      scroll.current = 0; focusNext.current = 'heading';
    }
    if (data.rootKey) root.current = data.rootKey;
  }, [data.rootKey, cancelHistory]);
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
  const rememberReturn = () => {
    const element = document.activeElement;
    return { tab, element, selector: element?.getAttribute('data-review-entry'),
      history: element?.getAttribute('data-history-entry'),
      scroll: main.current?.querySelector('[role="tabpanel"]:not([hidden])')?.scrollTop || 0 };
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
    if (panel && !returning?.fromReview) panel.scrollTop = returning?.scroll || 0;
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
    if (reviewActive) return;
    focusNext.current = null;
    const panel = main.current?.querySelector('[role="tabpanel"]:not([hidden])');
    const returnRow = selection || position.current;
    const node = destination === 'search' ? search.current || pageHeading(panel) : destination === 'idea' ? panel?.querySelector('textarea')
      : destination === 'row' && returnRow ? panel?.querySelector(`[data-work-path="${CSS.escape(returnRow.ideaPath)}"]`) || pageHeading(panel)
        : destination === 'reveal' && reveal ? panel?.querySelector(`[data-catalog-item="${CSS.escape(reveal)}"]`) || pageHeading(panel)
        : destination === 'request-row' ? panel?.querySelector(`[data-request-key="${CSS.escape(requestRow.current)}"]`) || pageHeading(panel)
        : destination === 'import-status' ? panel?.querySelector('[data-import-status]') || pageHeading(panel)
          : pageHeading(panel);
    if (node) {
      if (node.tagName === 'H1') node.tabIndex = -1;
      node.focus({ preventScroll: true });
      // The status can sit below the first screenful of a short panel.
      if (destination === 'import-status') node.scrollIntoView({ block: 'nearest' });
    }
  }, [tab, selection, selectedRequest, reviewActive, history, restoreReturnFocus, reveal]);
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
    setHistory(null); setReviewActive(false); setFindOpen(false); setMessage(''); setLaterSaid('');
    focusNext.current = focus; setTab(destination);
  }, [cancelHistory]);
  const railNavigate = value => {
    if (value === 'packs') { navigate('settings'); setSettingsSection('packs'); setPacksSub('installed'); return; }
    if (value === 'new') { newIdea(); return; }
    setReveal(null);
    if (value === 'settings' && tab === 'settings' && settingsSection === 'packs') setSettingsSection('appearance');
    navigate(value, value === 'overview' && (selection || position.current) ? 'row' : undefined);
  };
  const openWork = context => {
    setSelection({ ideaPath: context.ideaPath, specPath: context.specPath, title: context.title });
    position.current = context;
    navigate('context');
  };
  const backToWorkbench = () => navigate('overview', 'row');
  const clearWork = () => {
    setSelection(null); setWb(previous => ({ ...previous, query: '', scope: 'all' }));
    scroll.current = 0; position.current = null;
    navigate('overview', 'search');
  };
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
  // A Find work result opens its destination: a work item, a catalog entry, or Settings > Packs.
  const pickFound = result => {
    setFindOpen(false);
    if (result.kind === 'work') { openWork(result.row.context); return; }
    if (result.kind === 'packs') { railNavigate('packs'); return; }
    setReveal(result.key);
    navigate(result.kind, 'reveal');
  };
  const changeFind = open => {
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
  const requestEntry = context => {
    const records = currentRequests(context, latestData.current);
    if (records.length) selectRequest(records.length === 1 ? requestKey(latestData.current.needs, records[0]) : null);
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
      setReviewed(null); setHistory(null); setDrawer(null); setFindOpen(false); setReviewActive(true);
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
  const returnReview = () => {
    cancelHistory();
    opening.current = null;
    const returning = reviewReturn.current;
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
  const updatesListed = tab === 'needs' && !reviewActive && !history && !displayedRequest;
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
  const counted = kind => (data.catalog[kind]?.items ? <span className={s.navCount}>{data.catalog[kind].items.length}</span> : null);
  const counts = {
    overview: rows.length ? <span className={s.navCount}>{openCount} open</span> : null,
    needs: <span className={inbox.known && inbox.unread ? s.navUnread : s.navCount}>{inbox.known
      ? `${inbox.unread || inbox.open}${inbox.partial ? ' · partial' : ''}` : "Can't confirm"}</span>,
    inboxName: inbox.name, specialists: counted('specialists'), skills: counted('skills'), memory: counted('memory'),
  };
  const railCurrent = reviewActive || history ? 'needs' : tab === 'settings' && settingsSection === 'packs' ? 'packs' : tab;
  // The context pane belongs to the view: provenance and links beside work, the Appearance live preview
  // beside Settings > Appearance, and nothing beside New work or other Settings sections (FR-001).
  const rightKind = reviewActive || history ? null : tab === 'settings' ? (settingsSection === 'appearance' ? 'preview' : null)
    : tab === 'new' ? null : tab;
  const rightTitle = { overview: 'Workspace', needs: 'About Inbox', preview: 'Preview' }[rightKind] ?? 'Details';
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
  const refreshPacks = packsListed;
  const refresh = () => (refreshPacks ? data.reloadPacks() : data.refresh());
  const refreshLabel = refreshPacks ? 'Reload packs' : 'Refresh';
  const toggleSection = key => setCollapsed(previous => {
    const next = new Set(previous);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const lanes = Object.keys(LANE).map(lane => [lane, rows.filter(row => row.lane === lane).length]).filter(([, count]) => count);
  const paneBody = rightKind === 'overview' ? <>
    <section className={s.paneSection}><h3>Lanes and authority</h3>
      {data.loading ? <p>Reading recorded work…</p> : <dl className={s.fontReport}>{lanes.map(([lane, count]) => <React.Fragment key={lane}>
        <dt>{LANE[lane]}</dt><dd>{plural(count, 'item')} · {AUTHORITY[lane]}</dd></React.Fragment>)}</dl>}
      <p className={s.eyebrow}>{openCount} open · {rows.filter(row => row.open === false).length} closed. Numbers show capture order only.</p></section>
    <section className={s.paneSection}><h3>Working on</h3>
      {selection ? <><p>{captureNumber(selection)} · {selectedRow?.title || contextTitle(selection)}</p>
        <Text className={s.code}>{selection.ideaPath}</Text>
        <Button className={s.back} size="small" onClick={() => openWork(selectedRow?.context ?? selection)}>Open work item</Button></>
        : <p className={s.eyebrow}>Nothing is selected. Choose a row or use Find work.</p>}</section>
    <section className={s.paneSection}><h3>Inbox</h3><p>{inbox.coverage}</p>
      <Button className={s.back} size="small" appearance="subtle" onClick={() => navigate('needs')}>Open Inbox</Button></section>
    <section className={s.paneSection}><h3>Reads</h3>
      <p className={s.eyebrow}>{readAt ? <>Last complete read <When at={readAt} />.</> : 'No complete read yet.'} Connected does not
        mean freshly read; use Refresh after Dude finishes in chat.</p></section>
  </> : rightKind === 'needs' ? <>
    <section className={s.paneSection}><h3>Coverage</h3><p>{inbox.coverage}</p></section>
    <section className={s.paneSection}><h3>Unread and read</h3><p className={s.eyebrow}>Unread items are bold with a dot.
      Opening a message marks it read; use its envelope button or Mark as unread to revisit it. Read state stays in this tab.</p></section>
    <section className={s.paneSection}><h3>What arrives here</h3><p className={s.eyebrow}>Only owner-issued requests: Getting
      started, Clarification, Scope choice, Design review, Permission, and Host observation.</p></section>
    <section className={s.paneSection}><h3>Receipts</h3><p className={s.eyebrow}>Sent means delivered. Accepted means the owner
      recognized it. Applied appears only when the owner reports the change.</p></section>
  </> : rightKind === 'preview' ? <AppearanceLivePreview onBack={drawer === 'right' ? closeDrawer : null} />
    : rightKind === 'context' ? (selectedRow ? <FeatureDetails data={data} row={selectedRow} p={orientation} links={links} view={itemView}
      onOpen={openWork} onSelectRequest={record => selectRequest(requestKey(data.needs, record))} />
      : <p className={s.eyebrow}>Details of the selected work item appear here.</p>)
      : rightKind ? <CatalogPane kind={rightKind} data={data} reveal={reveal} /> : null;
  // Below 1080px the context pane lives in its drawer; the selected record's details move with it.
  const paneContent = <div ref={paneBodyRef} className={s.paneBody}
    data-drawer-start={drawer === 'right' ? '' : undefined} tabIndex={-1}>{paneBody}</div>;
  const rail = props => <Rail current={railCurrent} counts={counts} collapsed={collapsed} onToggle={toggleSection} {...props} />;
  // Fluent forwards provider classes to portals. Keep viewport layout on the
  // child so dropdowns/drawers do not inherit a page-sized background or height.
  return <FluentProvider theme={theme}>
    <AriaLiveAnnouncer><div className={mergeClasses(s.page, s.app, handoff && s.hidden)} data-density={density}>
      <a className={s.skip} href="#dude-main">Skip to main content</a>
      <DiagramDefs />
      {!reviewActive && <header className={s.topbar}>
        <div className={s.topLeft}>
          {(!docked || !navOpen) && <Button appearance="subtle" className={s.topButton} icon={<NavigationRegular />}
            aria-label={docked ? 'Show navigation' : 'Open navigation'} title={docked ? 'Show navigation' : 'Open navigation'}
            aria-haspopup={docked ? undefined : 'dialog'} aria-expanded={docked ? false : drawer === 'nav'}
            onClick={event => (docked ? setNavOpen(true) : openDrawer('nav', event.currentTarget))} />}
          {tab === 'context' && !history ? <Button appearance="subtle" className={s.topButton} icon={<ArrowLeftRegular />}
            onClick={backToWorkbench} aria-label="Back to Workbench">Workbench</Button>
            : OWN_HEADING.has(tab) || history ? <span className={s.topTitle} aria-hidden="true">{history ? 'Review history' : TITLES[tab]}</span>
              : <h1 ref={titleRef} className={mergeClasses(s.title, s.topTitle)} tabIndex={-1}>{TITLES[tab]}</h1>}
        </div>
        <Toolbar className={s.topRight} aria-label="Workspace">
          <FindWork open={findOpen} onOpenChange={changeFind} rows={rows} data={data} selection={selection}
            onPick={pickFound} onClear={() => { setFindOpen(false); clearWork(); }} />
          <ToolbarButton className={mergeClasses(s.topButton, s.inboxChip, tab === 'needs' && s.inboxChipCurrent)}
            icon={<MailInboxRegular />} aria-label={inbox.name} aria-current={tab === 'needs' ? 'page' : undefined}
            onClick={() => navigate('needs')}>
            <span className={s.chipDetail}>Inbox</span>
            <span className={s.updateTo}>{inbox.known ? inbox.unread || inbox.open : "Can't confirm"}</span>
            {inbox.unread > 0 && <span className={s.chipDetail}>unread</span>}
            {inbox.blocking > 0 && <span className={mergeClasses(s.sourceGlyphWarn, s.chipDetail)}>· {inbox.blocking} blocking</span>}
            {inbox.partial && <span className={s.chipDetail}>· partial</span>}
          </ToolbarButton>
          <ToolbarButton className={s.topButton} icon={<AddRegular />} aria-label="New work" title="New work" onClick={newIdea}>
            <span className={s.wideLabel}>New work</span></ToolbarButton>
          <ToolbarButton className={s.topButton} icon={<ArrowClockwiseRegular />} title={refreshPacks ? 'Reload pack information'
            : 'Refresh: reread work and Inbox'} aria-label={refreshLabel}
            aria-busy={refreshPacks ? data.packsLoading : data.loading || data.selecting} onClick={refresh}>
            <span className={s.wideLabel}>{refreshLabel}</span></ToolbarButton>
          {rightKind && <ToolbarButton className={s.topButton} icon={<PanelRightRegular />} aria-label="Context pane"
            title={(docked ? rightOpen : drawer === 'right') ? 'Hide context pane' : 'Show context pane'}
            aria-controls={docked ? 'dude-context-pane' : undefined} aria-haspopup={docked ? undefined : 'dialog'}
            aria-expanded={docked ? rightOpen : drawer === 'right'}
            onClick={event => (docked ? setRightOpen(open => !open) : openDrawer('right', event.currentTarget))} />}
        </Toolbar>
      </header>}
      <div className={s.shellBody}>
        {docked && navOpen && !reviewActive && rail({ onNavigate: railNavigate, onClose: () => setNavOpen(false),
          width: navWidth, onWidth: setNavWidth })}
        <main ref={main} id="dude-main" tabIndex={-1} className={s.product} aria-label="Workspace">
          {message && <Notice intent="warning" title="Action unavailable">{message}</Notice>}
          {data.authorityChanged && <Notice title="The joined provider changed">
            Earlier session receipts no longer establish current authority. Nothing was resent. Saved work items and sealed feedback remain in their canonical sources.
          </Notice>}
          {VIEWS.map(value => <div key={value} id={`dude-panel-${value}`} role="tabpanel"
            aria-label={TITLES[value]} hidden={reviewActive || Boolean(history) || value !== tab}
            ref={value === 'needs' ? needsPanel : undefined}
            className={mergeClasses(s.detail, value === 'settings' && s.settingsPanel,
              value === 'needs' && s.needsPanel)}>
            {value === 'settings' ? (settingsActive || settingsReturn) && <Settings key={data.rootKey} data={data}
              active={settingsActive} section={settingsSection} onSection={setSettingsSection}
              sub={packsSub} onSub={setPacksSub} onPermission={openPermission} onAboutRead={setAboutRead}
              updates={{ updates: data.updates, updatesError: data.updatesError, onAction: data.updateAction, onUpdate: openUpdate }}
              onPreview={openPreview} previewShown={rightDocked} previewAsDialog={!docked} heading={titleRef} />
              : reviewActive || history || value !== tab ? null : value === 'overview' ? <Workbench data={data} rows={rows} links={links}
                selection={selection} wb={wb} onWb={next => {
                  // A new scope, filter, grouping, or view starts the list from its top; folding a group keeps the place.
                  if (['query', 'scope', 'group', 'view'].some(key => next[key] !== wb[key])) { scroll.current = 0; position.current = null; }
                  setWb(next);
                }} scroll={scroll} position={position} onOpen={openWork} onNew={newIdea} resultsId={resultsId} search={search} />
              : value === 'context' ? (selectedRow ? <FeatureView key={data.rootKey} data={data} row={selectedRow} links={links} p={orientation}
                view={itemView} onView={onItemView} onOpen={openWork} onInbox={() => navigate('needs')} onRequest={requestEntry}
                onReview={reviewEntry} onHistory={openHistory} onHistoryReady={restoreReturnFocus} />
                : <div className={s.stack}><h1 className={s.title} tabIndex={-1}>{selection ? `${captureNumber(selection)} ${contextTitle(selection)}`
                  : 'No work item is selected'}</h1>{selection ? <Notice intent="warning" title="The selected source is unavailable">
                    Its exact identity, <code>{selection.ideaPath}</code>, is retained. No other record has been selected.</Notice>
                    : <p>Use Find work in the top bar or choose a row in Workbench to open it here.</p>}</div>)
              : CATALOG_VIEWS.has(value) ? <TeamCatalog kind={value} data={data} reveal={reveal} onReveal={setReveal}
                memo={memo} onMemo={memoChange} onInbox={() => navigate('needs')} />
              : value === 'needs' ? <><p className={s.visuallyHidden} role="status" aria-live="polite" aria-atomic="true"
                data-update-later-status>{laterSaid}</p>
                <NeedsYou data={data} selected={selectedRequest} drafts={drafts}
                  onDraft={(key, value) => setDrafts(previous => ({ ...previous, [key]: value }))}
                  onSelect={selectRequest} scopeTitle={scopeTitle(displayedRequest?.request.scope, rows)} browsingLabel={browsingLabel}
                  scopeName={scope => scopeTitle(scope, rows)} read={readKeys} onRead={markRead}
                  onReview={openReview} reviewedKey={reviewed}
                  onReturn={settingsReturn ? returnToSettings : null}
                  returnLabel="Back to Add/import" />
                {(notice || kept.length > 0) && <NeedsUpdates panel={needsPanel} notice={notice} kept={kept} onReview={openUpdate}
                  onLater={() => void later()} />}</>
                : <NewIdea value={idea} onChange={setIdea} data={data} onInbox={() => navigate('needs')}
                  onCancel={() => navigate(beforeNew.current, beforeNew.current === 'overview' ? 'row' : undefined)} />}
          </div>)}
          {review && <ReviewWorkspace key={review.review.submissionId} entry={review} active={reviewActive && !history}
            scopeTitle={scopeTitle(review.record.request.scope, rows)} browsingLabel={browsingLabel}
            theme={hostTone} data={data} onReturn={returnReview} onReviewed={onReviewed} onHistory={openHistory}
            onRestore={record => openReview(record, true)} />}
          {history && <ReviewHistory record={history.record} scopeTitle={scopeTitle(history.record.scope, rows)}
            browsingLabel={browsingLabel} onReturn={returnHistory} />}
          <p className={s.visuallyHidden} role="status" aria-live="polite" aria-atomic="true" data-github-session-status>{githubSaid.status}</p>
          <p className={s.visuallyHidden} role="alert" aria-atomic="true" data-github-session-alert>{githubSaid.alert}</p>
        </main>
        {rightDocked && <aside id="dude-context-pane" className={mergeClasses(s.side, rightKind === 'preview' && s.sideWide)}
          aria-labelledby="dude-context-title" style={rightWidth && { width: rightWidth }}>
          <PaneSplitter end label="Resize context pane" value={rightWidth ?? (rightKind === 'preview' ? 380 : 320)} min={240} max={480}
            home={null} onChange={setRightWidth} />
          <div className={s.paneHead}><h2 id="dude-context-title">{rightTitle}</h2>
            <Button appearance="subtle" icon={<DismissRegular />} aria-label="Hide context pane" title="Hide context pane"
              onClick={() => setRightOpen(false)} /></div>
          {paneContent}
        </aside>}
      </div>
      <footer className={mergeClasses(s.statusbar, reviewActive && s.focusedFooter, settingsActive && s.settingsFooter)}
        aria-label="Workspace status" tabIndex={reviewActive || settingsActive ? 0 : undefined}>
        <span className={s.statusItem}><span className={mergeClasses(s.statusDot, !data.connected && s.statusOff)} aria-hidden="true" />
          <span>Connection: <b>{data.connected ? 'Connected' : 'Reconnecting; no automatic resend'}</b></span></span>
        <span className={s.statusItem}>{data.loading ? 'Reading workspace…' : readAt ? <>Work read <When at={readAt} /></> : 'No complete read'}{' · '}Freshness: {data.selecting ? 'reading selected work'
          : data.issues.orientation ? 'unavailable' : data.freshness?.state || 'unavailable'}</span>
        <span className={s.statusItem}>Inbox coverage: <b>{inbox.coverage}</b></span>
        {settingsActive && <span className={s.statusItem}>{settingsStatus}</span>}
      </footer>
      {drawer === 'nav' && <ModalDrawer label="Navigation" onDismiss={closeDrawer}>
        {rail({ drawer: true, onNavigate: railNavigate, onClose: closeDrawer })}</ModalDrawer>}
      {drawer === 'right' && rightKind && <ModalDrawer label="Context pane" end wide={rightKind === 'preview'} onDismiss={closeDrawer}>
        <div className={s.paneHead}><h2>{rightTitle}</h2>
          <Button appearance="subtle" icon={<DismissRegular />} aria-label="Close context pane" title="Close context pane"
            onClick={closeDrawer} /></div>
        {paneContent}
      </ModalDrawer>}
    </div>
    <UpdateDialog request={updateRequest} updates={data.updates} onAction={data.updateAction} onReread={data.rereadUpdates}
      onClose={() => setUpdateRequest(null)} />
    {handoff && <Handoff updates={data.updates} />}
    </AriaLiveAnnouncer>
  </FluentProvider>;
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
