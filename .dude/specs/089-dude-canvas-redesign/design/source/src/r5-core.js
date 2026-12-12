/* =====================================================================
   1. Utilities
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (id, cls = '') => `<svg class="ic${cls ? ` ${cls}` : ''}" aria-hidden="true" focusable="false"><use href="#i-${id}"></use></svg>`;
const plural = (n, w, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;
const TZ = 'America/New_York';
const fmtDT = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const fmtD = (iso) => new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });
const fmtT = (iso) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const codeSpans = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const firstSentence = (s) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); const m = /^(.{20,260}?[.!?])(\s|$)/.exec(t); return m ? m[1] : t.slice(0, 240); };
const announce = (msg) => { const l = $('#live'); l.textContent = ''; setTimeout(() => { l.textContent = msg; }, 30); };
const DATA = JSON.parse($('#mock-data').textContent);
const READ_AT = DATA.readAt; // 2026-12-07T02:09:59Z = Dec 6, 9:09 PM local
const LATER_READ = 'Dec 8';
const MOCK_NOW = '2026-12-09T17:00:00Z'; // the mock's fixed "now": Dec 9, 12:00 PM local
const hl = (text, q) => { const t = esc(text); if (!q) return t; const i = String(text).toLowerCase().indexOf(q.toLowerCase()); if (i < 0) return t; return `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`; };
const matchQ = (q, ...fields) => !q || fields.some((f) => String(f || '').toLowerCase().includes(q.toLowerCase()));

/* =====================================================================
   2. Vocabulary
   ===================================================================== */
const STAGE_WORD = { captured: 'Captured', defined: 'Defined', progress: 'In progress', blocked: 'Blocked', done: 'Completed', resolved: 'Closed', unavailable: 'Unavailable' };
const STAGE_IC = { captured: 'st-captured', defined: 'st-defined', progress: 'st-progress', blocked: 'st-blocked', done: 'check', resolved: 'st-closed', unavailable: 'warn' };
const OPEN_STAGES = ['progress', 'blocked', 'defined', 'captured'];
const TASK_WORD = { o: 'Open', p: 'In progress', b: 'Blocked', d: 'Done' };
const TASK_IC = { o: 'st-open', p: 'st-progress', b: 'st-blocked', d: 'check' };
const TASK_TONE = { o: 'muted', p: 'progress', b: 'blocked', d: 'done' };
const INTENT_WORDS = { fix: 'Fix', create: 'New', maintain: 'Maintenance', explore: 'Exploration' };
const DOMAIN_WORDS = { code: 'Code', design: 'Design', writing: 'Writing', video: 'Video' };
const LANE = { lightweight: 'Lightweight · tasks.md', tracked: 'Tracked · Beads (live)', definition: 'Definition only' };
const CLASSES = { onboarding: 'Getting started', fact: 'Clarification', preview: 'Design review', manual_observation: 'Host observation', permission: 'Permission', scope_choice: 'Scope choice' };
const CLASS_IC = { onboarding: 'flag', fact: 'wait', preview: 'pen', manual_observation: 'eye', permission: 'lock', scope_choice: 'branch' };
const OUTCOME = {
  pending: 'Current request', sending: 'Sending', sent: 'Sent — waiting for owner', accepted: 'Accepted', applied: 'Applied', permission_ack: 'Permission acknowledged',
  declined: 'Declined', deferred: 'Deferred', stale: 'Stale context', outside: 'Outside input received', cancelled: 'Cancelled', unavailable: 'Unavailable', uncertain: 'Delivery uncertain',
};
const stHtml = (stage) => `<span class="st tone-${stage}">${ic(STAGE_IC[stage])}<span>${STAGE_WORD[stage]}</span></span>`;
const taskSt = (st) => `<span class="st tone-${TASK_TONE[st]}">${ic(TASK_IC[st])}<span>${TASK_WORD[st]}</span></span>`;

/* =====================================================================
   3. Records: real rows, plus labelled illustrative overlays per scenario
   ===================================================================== */
const K = {
  '089': '.dude/ideas/089-dude-canvas-redesign.md', '087': '.dude/ideas/087-dude-canvas-routing-map.md', '097': '.dude/ideas/097-raise-node-minimum.md',
  '094': '.dude/ideas/094-epic-continuity.md', '067': '.dude/ideas/067-work-type-presentation.md', '085': '.dude/ideas/085-dude-canvas-app-theme.md',
  '088': '.dude/ideas/088-multi-feature-ship.md', '046': '.dude/ideas/046-good-enough-delivery.md', '095': '.dude/ideas/095-trusted-agent-pairing.md', '096': '.dude/ideas/096-configurable-pack-catalog.md',
};
const T097 = Object.fromEntries(DATA.r5.tasks097.units.map((u) => [u.key, u]));
const FIX = { [K['097']]: { 'T001@n4c8r2v6': 'd', 'T002@g7p3m9s1': 'p', 'T003@k6t2w8d4': 'o' }, [K['094']]: { 'T001@e4c7n2p9': 'd', 'T002@r8m3v6k1': 'b' } };
const BLOCKER_094 = { task: 'T002@r8m3v6k1', type: 'spec-gap', owner: 'Spec Lead', text: 'docs/commands.md describes Ship in two places; the plan names only one. Confirm which section T002 updates.' };
const ILL089 = [
  { name: 'Phase 1: Theme and shell', tasks: [{ key: 'T001@q2m8c4v1', st: 'd', title: 'Add the theme tokens and the three-pane shell with the persistent top bar and status bar.', deps: [] }] },
  { name: 'Phase 2: Work surfaces', tasks: [
    { key: 'T002@h7r3k9d2', st: 'p', title: 'Build Workbench grouping (Stage, Epics, Workstreams, Domain & Kind, Lane) with List, Board, and Map views.', deps: ['T001@q2m8c4v1'], par: true },
    { key: 'T003@w5n1p6t8', st: 'o', title: 'Build Inbox with All, Unread, Blocking, and History tabs, compact receipt status, and Save as work item.', deps: ['T001@q2m8c4v1'], par: true }] },
  { name: 'Phase 3: Acceptance', tasks: [{ key: 'T004@b9x4f2s7', st: 'o', title: 'Verify contrast, reflow, target size, and every shipped Canvas capability at 760 and 1440 pixels.', deps: ['T002@h7r3k9d2', 'T003@w5n1p6t8'] }] },
];
const BEADS = { epic: { id: 'bd-7qk2', title: 'Canvas redesign & reliability' }, map: { [K['089']]: 'bd-7qk2.1', [K['087']]: 'bd-7qk2.2' } };
/* Scenario 3 replays 097 and 094 at an earlier point in their real logs. Later events (task closes, the feature
   close) would contradict the illustrated task states, so the cut stops at the claim of the illustrated task.
   Scenario 4 shows the complete record. */
const ILLUS_CUT = { [K['097']]: 'T002@g7p3m9s1', [K['094']]: 'T002@r8m3v6k1' };
function eventsOf(r) {
  const ev = DATA.events[r.key] || [], cut = r.illus && ILLUS_CUT[r.key];
  if (!cut) return ev;
  const i = ev.findIndex(([, kind, text]) => kind === 'work' && text.startsWith(`Claimed ${cut}`));
  return i < 0 ? ev : ev.slice(0, i + 1);
}
/* A task this page's simulated run settled (Continue work); it has no recorded evidence. */
const simSettled = (r, tkey) => Boolean(r.illus && S.taskOver && S.taskOver[r.key] && S.taskOver[r.key][tkey] === 'd');
/* One wording for every send whose delivery Canvas can't confirm: keep the input, never resend. */
const uncertainNote = (what, kept) => `<div class="note err" role="status">${ic('warn')}<span><b>Delivery uncertain.</b> Canvas couldn't confirm Dude received ${what}. It will not resend. ${kept} Ask Dude in chat whether it arrived.</span></div>`;
const uncertainNow = () => M.state === 'uncertain';

function baseRecs() {
  return DATA.rows.map(([key, n, title, slug, k, st, lane, specPath]) => ({
    key, n, title, slug, kind: k === 'f' ? 'feature' : 'idea', status: st === 'r' ? 'resolved' : st === 'd' ? 'draft' : 'defined',
    lane: lane === 'l' ? 'lightweight' : lane === 't' ? 'tracked' : 'definition', specPath,
    phases: (DATA.tasks[key] || []).map(([name, list]) => ({ name, tasks: list.map(([tk, s, t, d]) => ({ key: tk, st: s, title: t, deps: d || [] })) })),
    cls: DATA.classified[key] || null, deps: [], illus: false, real: true,
  }));
}
const counts = (r) => { const c = { total: 0, o: 0, p: 0, b: 0, d: 0 }; r.phases.forEach((p) => p.tasks.forEach((t) => { c.total += 1; c[t.st] += 1; })); return c; };
function stageOf(r) {
  if (r.unreadable) return 'unavailable';
  if (r.status === 'resolved') return 'resolved';
  if (!r.phases.length) return r.kind === 'idea' ? 'captured' : 'defined';
  const c = counts(r); if (c.b) return 'blocked'; if (c.d === c.total) return 'done'; if (c.p || c.d) return 'progress'; return 'defined';
}
let WC = null, WV = 0;
const bumpWorld = () => { WV += 1; WC = null; };
function world() {
  const sig = `${M.scenario}|${WV}|${S.tracked}|${S.reopened}|${S.created.length}|${S.designApproved}`;
  if (WC && WC.sig === sig) return WC;
  let recs = M.scenario === 1 ? [] : baseRecs();
  const by = new Map(recs.map((r) => [r.key, r]));
  if (M.scenario === 3) {
    const r89 = by.get(K['089']);
    Object.assign(r89, { kind: 'feature', status: 'defined', lane: 'lightweight', specPath: '.dude/specs/089-dude-canvas-redesign/spec.md', phases: JSON.parse(JSON.stringify(ILL089)), deps: [K['067'], K['085']], illus: true, design: S.designApproved ? 'approved' : 'proposed', cls: DATA.classified[K['089']] });
    by.get(K['087']).deps = [K['089']]; by.get(K['087']).illus = true;
    for (const k of [K['097'], K['094']]) { const r = by.get(k); r.illus = true; r.phases.forEach((p) => p.tasks.forEach((t) => { if (FIX[k][t.key]) t.st = FIX[k][t.key]; })); }
    by.get(K['094']).deps = [K['088']];
    if (S.tracked) { for (const k of [K['089'], K['087']]) { const r = by.get(k); r.lane = 'tracked'; r.beads = BEADS.map[k]; } }
  }
  if (M.scenario === 2 && S.reopened) { const r = by.get(K['046']); r.status = 'draft'; r.illus = true; }
  for (const [k, m] of Object.entries(S.taskOver || {})) { const r = by.get(k); if (r) r.phases.forEach((p) => p.tasks.forEach((t) => { if (m[t.key]) t.st = m[t.key]; })); }
  for (const c of S.created) { const r = { key: c.key, n: c.n, title: c.title, slug: c.slug, kind: 'idea', status: 'draft', lane: 'definition', specPath: null, phases: [], cls: null, deps: [], illus: true, created: true, intent: c.text }; recs.push(r); by.set(r.key, r); }
  recs.forEach((r) => { r.stage = stageOf(r); r.c = counts(r); });
  recs.sort((a, b) => (a.n === b.n ? a.key.localeCompare(b.key) : a.n.localeCompare(b.n)));
  WC = { sig, recs, by };
  return WC;
}
const rec = (key) => world().by.get(key) || null;
const recByN = (n) => world().recs.filter((r) => r.n === n);
const openRecs = () => world().recs.filter((r) => OPEN_STAGES.includes(r.stage));
function clsParts(r) {
  if (!r || r.unreadable || !Array.isArray(r.cls)) return null;
  const [intent, domain] = r.cls;
  const iw = INTENT_WORDS[intent] || '', dw = DOMAIN_WORDS[domain] || '';
  if (!iw && !dw) return null;
  return { intent: iw ? intent : '', domain: dw ? domain : '', words: [iw, dw].filter(Boolean).join(' · ') };
}
const clsWords = (r) => { const p = clsParts(r); return p ? p.words : ''; };
const clsHtml = (r) => {
  const p = clsParts(r);
  if (!p) return '';
  return `<span class="cls"${p.intent ? ` data-work-intent="${esc(p.intent)}"` : ''}${p.domain ? ` data-work-domain="${esc(p.domain)}"` : ''}>${esc(p.words)}</span>`;
};
const depsOf = (r) => r.deps.map(rec).filter(Boolean);
const dependents = (r) => world().recs.filter((x) => x.deps.includes(r.key));
const waitingOn = (r) => depsOf(r).filter((d) => d.stage !== 'done');
function taskOf(r, tkey) { for (const p of r.phases) for (const t of p.tasks) if (t.key === tkey) return { ...t, phase: p.name }; return null; }
const intentOf = (r) => (r.created ? [r.intent, 0] : DATA.intents[r.key] || null);
const progText = (c) => (c.total ? `${c.d} of ${c.total}${c.b ? ` · ${c.b} blocked` : ''}${c.p ? ` · ${c.p} in progress` : ''}` : 'No tasks yet');

/* =====================================================================
   4. Themes
   ===================================================================== */
const THEMES = DATA.themes;
const SIG = {
  clearline: { meta: 'ui', metaCase: 'none', track: '0px', pill: '999px', wMed: 600, halo: { light: '#FFFFFF', dark: '#1B1A19' } },
  dude: { meta: 'ui', metaCase: 'none', track: '0px', pill: '999px', wMed: 500 },
  strata: { meta: 'mono', metaCase: 'none', track: '0px', pill: 'var(--d-r-sm)', wMed: 500 },
  'github-app-observed': { meta: 'ui', metaCase: 'none', track: '0px', pill: '999px', wMed: 500 },
};
const THEME_NAME = { clearline: 'Clearline', dude: 'Dude', strata: 'Strata', 'github-app-observed': 'GitHub app (observed)' };
const SYSTEM_FONTS = { ui: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif', mono: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace' };
const hex2rgb = (h) => { let m = h.replace('#', ''); if (m.length === 3) m = [...m].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16)); };
function parseColor(s) { s = String(s).trim(); if (s.startsWith('#')) return [...hex2rgb(s), 1]; const p = s.slice(s.indexOf('(') + 1, s.indexOf(')')).split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; }
const overC = (top, under) => (top[3] >= 1 ? top.slice(0, 3) : top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3])));
const mixC = (a, b, t) => a.slice(0, 3).map((v, i) => v + (b[i] - v) * t);
const toHex = (c) => `#${c.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
function themeVars(id, mode, fonts = 'system') {
  const t = THEMES[id], m = t.modes[mode], s = SIG[id] || SIG.dude, v = {}, W = [255, 255, 255];
  for (const [k, val] of Object.entries(m)) v[`--d-${k.replace(/\./g, '-')}`] = val;
  const surface = overC(parseColor(m['bg.surface']), W), hv = parseColor(m['bg.hover']);
  const press = (base) => (hv[3] < 1 ? overC([hv[0], hv[1], hv[2], Math.min(1, hv[3] * 1.8)], base) : mixC(overC(hv, base), overC(parseColor(m['fg.default']), W), 0.06));
  const emph = overC(parseColor(m['accent.emphasis']), W), ink = overC(parseColor(m['fg.default']), W);
  v['--d-bg-hover-solid'] = toHex(overC(hv, surface));
  v['--d-bg-pressed'] = toHex(press(surface));
  v['--d-accent-emphasis-hover'] = toHex(mixC(emph, ink, 0.12));
  v['--d-r-sm'] = t.shape.radiusSm; v['--d-r-ctl'] = t.shape.radiusMd; v['--d-r-menu'] = t.shape.radiusLg; v['--d-r-dlg'] = t.shape.radiusXl; v['--d-bw'] = t.shape.borderWidth;
  v['--d-font-ui'] = fonts === 'system' ? SYSTEM_FONTS.ui : t.fonts.ui; v['--d-font-mono'] = fonts === 'system' ? SYSTEM_FONTS.mono : t.fonts.mono;
  v['--d-meta-font'] = s.meta === 'mono' ? 'var(--d-font-mono)' : 'var(--d-font-ui)';
  v['--d-meta-case'] = s.metaCase; v['--d-meta-track'] = s.track; v['--d-pill-r'] = s.pill; v['--d-w-med'] = String(s.wMed);
  v['--d-focus-halo'] = s.halo ? s.halo[mode] : 'transparent';
  v['--d-divider'] = m['border.default'];
  return v;
}
const styleOf = (vars) => Object.entries(vars).map(([k, val]) => `${k}:${val}`).join(';');

/* =====================================================================
   5. Mock controls (M) and UI state (S)
   ===================================================================== */
const M = { scenario: 3, step: 'workbench', state: 'healthy', theme: 'clearline', colors: 'canvas', mode: 'light', appTone: 'light', fonts: 'system', text: 14, density: 'comfortable', w: 'fill', nav: 'drawer', gray: false, host: false, notes: false, strip: 'open', fast: false };
function look() {
  const app = M.colors === 'app';
  const theme = app ? 'github-app-observed' : M.theme;
  let mode = M.mode;
  if (mode === 'system') mode = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  if (app) mode = (M.mode === 'light' || M.mode === 'dark') ? M.mode : M.appTone;
  else if (mode !== 'dark') mode = 'light';
  return { theme, mode, fonts: app ? 'theme' : M.fonts, text: app ? 14 : M.text };
}
const connected = () => M.state !== 'disconnected';
const fresh = () => ({
  dest: 'workbench', view: { kind: 'list' }, settingsTab: 'appearance',
  navCollapsed: new Set(),
  wb: { group: 'stage', view: 'list', q: '', exp: new Set(), collapsed: new Set(['g:done', 'g:resolved']), scope: 'open', focus: null, mapKey: null, boardMore: false },
  sel: null, finder: { open: false, q: '', active: 0 },
  inbox: { tab: 'all', q: '', read: new Set(['obs', 'onb']) }, rq: {}, receipts: [], act: {}, actDraft: {}, refresh: null,
  cap: { text: '', phase: null, saved: null }, created: [],
  item: {}, team: { q: '', map: true, flash: null }, skills: { q: '' }, packs: { q: '', inst: 'all', use: '', src: '', reloaded: null, changed: {} }, mem: { q: '', cat: 'all', drafts: {}, sent: {}, updated: {}, added: [] },
  dlg: null, menu: null, drawer: null, drawerRet: null, drawerView: null, focusKey: null, scrollMem: {}, history: [],
  layout: { navW: 224, rightW: 300, navOpen: true, rightOpen: true },
  rv: null, tracked: false, reopened: false, defining: null, onb: {}, review: false, designApproved: false, runs: {},
  sources: [{ repo: 'https://github.com/E-G-C/dude', ref: 'main', path: 'packs', builtin: true }], extraPacks: [], account: null, update: null, imp: null, imported: null,
});
let S = fresh();
const rqs = (id) => (S.rq[id] ||= {});
const go = (fn) => setTimeout(fn, M.fast ? 40 : 650);

/* =====================================================================
   6. Geometry: docked three panes at >= 1080; drawer Navigator below
   ===================================================================== */
const BREAK = 1080, DOCK_MIN = 720;
let CW = 1280;
function layoutMode() { if (CW >= BREAK) return 'docked'; if (M.nav === 'docked' && CW >= DOCK_MIN) return 'docknav'; return 'compact'; }
function hasRight() {
  const v = S.view;
  if (S.review || v.kind === 'notes' || v.kind === 'compare') return false;
  if (S.dest === 'settings') return S.settingsTab === 'appearance';
  return true;
}
const rightDocked = () => layoutMode() === 'docked' && hasRight() && S.layout.rightOpen;
/* Below 1080px the context pane is never appended inline; it opens as a right-side modal drawer (FR-002, D3). */
function geom() {
  const mode = layoutMode();
  if (mode === 'compact') return { mode, nav: 0, right: 0, center: CW };
  const nav = mode === 'docknav' ? 200 : (S.layout.navOpen ? Math.max(200, Math.min(320, S.layout.navW)) : 0);
  const wantR = S.dest === 'settings' ? Math.max(S.layout.rightW, 360) : S.layout.rightW;
  let right = rightDocked() ? Math.max(260, Math.min(480, wantR)) : 0;
  let center = CW - nav - right - (nav ? 1 : 0) - (right ? 1 : 0);
  if (center < 480 && right) { right = Math.max(260, right - (480 - center)); center = CW - nav - right - 2; }
  return { mode, nav, right, center };
}
const centerW = () => geom().center;

/* =====================================================================
   7. Render loop: rebuild, then restore scroll and focus by key
   ===================================================================== */
const VIEWS = {}; // filled by the view modules: VIEWS[kind] = { center(), right(), title(), back() }
function viewId() { const v = S.view; return `${S.dest}:${v.kind}:${v.key || v.id || v.file || v.name || ''}:${S.dest === 'settings' ? S.settingsTab : ''}`; }
function render() {
  const ae = document.activeElement;
  const prevKey = ae && ae.dataset ? ae.dataset.fkey : null;
  const selRange = ae && typeof ae.selectionStart === 'number' ? [ae.selectionStart, ae.selectionEnd] : null;
  $$('[data-scroll]').forEach((e) => { S.scrollMem[e.dataset.scroll] = e.scrollTop; });
  applyLook();
  $('#strip-root').innerHTML = stripHtml();
  const app = $('#app');
  const aw = Math.round(app.clientWidth); if (aw && aw !== CW) { const before = layoutMode(); CW = aw; if (layoutMode() !== before) S.drawer = null; }
  app.dataset.density = M.density;
  app.innerHTML = appHtml();
  $$('[data-scroll]').forEach((e) => { const t = S.scrollMem[e.dataset.scroll]; if (t) e.scrollTop = t; });
  drawDiagrams(app);
  afterRender();
  const want = S.focusKey || prevKey;
  S.focusKey = null;
  if (want) {
    const el = $(`[data-fkey="${CSS.escape(want)}"]`);
    if (el) {
      el.focus({ preventScroll: false });
      if (selRange && want === prevKey && typeof el.selectionStart === 'number') { try { el.setSelectionRange(selRange[0], selRange[1]); } catch { /* not text */ } }
      else if (want !== prevKey && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && el.type === 'text'))) { try { const n = el.value.length; el.setSelectionRange(n, n); } catch { /* not text */ } }
      if (el.closest('[data-scroll]')) ensureVisible(el);
    }
  }
}
function ensureVisible(el) {
  const sc = el.closest('[data-scroll]'); if (!sc) return;
  const r = el.getBoundingClientRect(), b = sc.getBoundingClientRect();
  const stick = sc.querySelector('.grp') ? 40 : 0;
  if (r.top < b.top + stick) sc.scrollTop -= (b.top + stick - r.top) + 8;
  else if (r.bottom > b.bottom) sc.scrollTop += (r.bottom - b.bottom) + 8;
}
function applyLook() {
  const L = look();
  document.body.dataset.mode = L.mode;
  document.documentElement.classList.toggle('gray', M.gray);
  const app = $('#app');
  app.setAttribute('style', `${styleOf(themeVars(L.theme, L.mode, L.fonts))};--fs:${L.text}px`);
  app.dataset.theme = L.theme; app.dataset.mode = L.mode;
  const stage = $('#stage'), hw = $('#hostwrap');
  const W = { '1440': [1440, 900], '1280x800': [1280, 800], '760': [760, 900], '420': [420, 800], '280x450': [280, 450] }[M.w];
  stage.classList.toggle('fill', !W);
  hw.style.width = W ? `${W[0]}px` : ''; hw.style.height = W ? `${W[1]}px` : '';
  stage.classList.toggle('framed', Boolean(W));
  hw.classList.toggle('hosted', M.host);
  if (M.host) { const h = THEMES['github-app-observed'].modes[L.mode]; hw.setAttribute('style', `${hw.getAttribute('style') || ''};--host-bg:${h['bg.canvas']};--host-text:${h['fg.default']};--host-muted:${h['fg.muted']};--host-border:${h['border.default']};--host-soft:${h['bg.surface']};--host-skel:${h['border.default']};--host-font:${THEMES['github-app-observed'].fonts.ui}`); }
}
function afterRender() {
  // menus and Review popovers are positioned against their triggers, clamped inside #app
  const app = $('#app');
  const ar = app.getBoundingClientRect();
  for (const m of $$('.menu[data-for], .rvpop[data-for]', app)) {
    const t = $(`[data-fkey="${CSS.escape(m.dataset.for)}"]`, app);
    if (!t) continue;
    const tr = t.getBoundingClientRect();
    const w = m.offsetWidth, h = m.offsetHeight;
    if (m.classList.contains('rv-tools-menu')) {
      const band = $('#rvband');
      const br = band ? band.getBoundingClientRect() : ar;
      let left = tr.right - br.left + 6;
      if (left + w > br.width - 8) left = tr.left - br.left - w - 6;
      left = Math.max(8, Math.min(br.width - w - 8, left));
      let top = tr.top - br.top;
      if (top + h > br.height - 8) top = br.height - h - 8;
      top = Math.max(8, top);
      m.style.left = `${Math.round(left)}px`;
      m.style.top = `${Math.round(top)}px`;
    } else if (m.classList.contains('rvpop')) {
      let left = m.classList.contains('rvpop-source') ? tr.right - ar.left - w : tr.left - ar.left;
      left = Math.max(8, Math.min(ar.width - w - 8, left));
      const top = Math.max(8, tr.bottom - ar.top + 4);
      const maxH = Math.max(160, Math.floor(ar.height - top - 12));
      m.style.left = `${Math.round(left)}px`;
      m.style.top = `${Math.round(top)}px`;
      m.style.maxHeight = `${maxH}px`;
    } else {
      let left = tr.right - ar.left - w;
      if (left < 8) left = Math.min(tr.left - ar.left, ar.width - w - 8);
      let top = tr.bottom - ar.top + 4;
      if (top + h > ar.height - 8) top = Math.max(8, tr.top - ar.top - h - 4);
      m.style.left = `${Math.max(8, Math.round(left))}px`;
      m.style.top = `${Math.round(top)}px`;
    }
  }
  if (S.review && typeof rvClampToolsAfterRender === 'function') rvClampToolsAfterRender();
  const tg = $('[role="treegrid"]');
  if (tg && !tg.querySelector('[role="row"][tabindex="0"]')) { const first = tg.querySelector('[role="row"]'); if (first) first.tabIndex = 0; }
}

/* =====================================================================
   8. App shell: top bar, Navigator, center, right, status bar
   ===================================================================== */
const isReqRead = (id) => Boolean(S.inbox && S.inbox.read && S.inbox.read.has(id));
const isReqUnread = (id) => !isReqRead(id);
function inboxStats() {
  const cov = coverage();
  const open = openRequests();
  const blk = open.filter((q) => q.blocking).length;
  const unread = open.filter((q) => isReqUnread(q.id)).length;
  return { cov, n: open.length, blk, adv: open.length - blk, unread };
}
function inboxName(st = inboxStats()) {
  if (st.cov === 'unavailable') return "Inbox, can't confirm open items while disconnected";
  if (st.cov === 'unconfirmed') return snapshotOnly() ? "Inbox, can't confirm open items: this snapshot has no live request feed" : "Inbox, can't confirm open items";
  if (!st.n) return `Inbox, 0 items${st.cov === 'partial' ? ', others may be waiting' : ''}`;
  if (st.unread > 0) return `Inbox, ${st.unread} unread of ${st.n} open ${st.n === 1 ? 'item' : 'items'}, ${st.blk} blocking${st.cov === 'partial' ? ', others may be waiting' : ''}`;
  return `Inbox, ${plural(st.n, 'item')}: ${st.blk} blocking, ${st.adv} advisory${st.cov === 'partial' ? ', others may be waiting' : ''}`;
}
function navHtml(drawer) {
  const st = inboxStats(), wbOpen = openRecs().length;
  const row = (dest, icon, label, count, extra = '', countCls = '') => `<button type="button" class="nav-row" data-act="nav" data-v="${dest}" data-fkey="nav:${dest}"${S.dest === dest && !S.view.mock ? ' aria-current="page"' : ''}${extra}>${ic(icon)}<span class="nl">${label}</span>${count !== '' ? `<span class="nc${countCls ? ` ${countCls}` : ''}">${count}</span>` : ''}</button>`;
  const group = (id, label, body) => {
    const exp = !S.navCollapsed.has(id);
    const secId = `nav-sec-${id}`;
    return `<section class="nav-group" aria-labelledby="ng-${id}">
      <div class="nav-group__header">
        <button type="button" class="nav-group__toggle" id="ng-${id}" aria-expanded="${exp}" aria-controls="${secId}" data-act="nav-group-toggle" data-g="${id}" data-fkey="nav-g:${id}"><span>${label}</span>${ic('chev-down', 'nav-group__chevron')}</button>
      </div>
      <div id="${secId}" class="nav-group__body"${exp ? '' : ' hidden'}>${body}</div>
    </section>`;
  };
  const T = DATA.team, mem = Object.values(T.memory).reduce((a, l) => a + l.length, 0);
  const inHasUnread = knownCoverage(st.cov) && st.unread > 0;
  const inC = !knownCoverage(st.cov) ? "Can't confirm" : inHasUnread ? `${st.unread}${st.cov === 'partial' ? ' · partial' : ''}` : `${st.n}${st.cov === 'partial' ? ' · partial' : ''}`;
  return `<div class="nav-head"><span class="ws-name" title="${esc(wsPath())}">${esc(wsName())}</span>
    <button type="button" class="ib" data-act="${drawer ? 'drawer-close' : 'nav-hide'}" data-fkey="nav-hide" aria-label="${drawer ? 'Close navigation' : 'Hide navigation'}" data-tip="${drawer ? 'Close navigation' : 'Hide navigation'}">${ic(drawer ? 'close' : 'panel-left')}</button></div>
    <nav class="nav-scroll" aria-label="Canvas">
      ${group('work', 'Work', `
        ${row('workbench', 'workbench', 'Workbench', M.scenario === 1 && !S.created.length ? '0' : `${wbOpen} open`)}
        ${row('inbox', 'inbox', 'Inbox', inC, ` aria-label="${esc(inboxName(st))}"`, inHasUnread ? 'unread' : '')}
        ${row('new', 'plus', 'New work', '')}`)}
      ${group('team', 'Team &amp; knowledge', `
        ${row('specialists', 'agent', 'Specialists', agentsList().length)}
        ${row('skills', 'skill', 'Skills', M.scenario === 1 ? 24 : T.skills.length)}
        ${row('packs', 'pack', 'Packs', allPacks().length)}
        ${row('memory', 'book', 'Memory', M.scenario === 1 ? 3 : mem + S.mem.added.length)}`)}
    </nav>
    <div class="nav-foot">${row('settings', 'gear', 'Settings', '')}</div>`;
}
const wsName = () => (M.scenario === 1 ? 'new-project' : 'dude');
const wsPath = () => (M.scenario === 1 ? 'Illustrative empty repository' : 'dude (repository workspace)');
function topHtml(hasCtx = false) {
  const mode = layoutMode(), V = VIEWS[S.view.kind] || VIEWS.list, st = inboxStats();
  const narrow = CW < 600, mid = CW < 1080;
  const navBtn = mode === 'compact' || (mode === 'docked' && !S.layout.navOpen)
    ? `<button type="button" class="ib" data-act="${mode === 'compact' ? 'drawer-open' : 'nav-show'}" data-fkey="nav-toggle"${mode === 'compact' ? ` aria-haspopup="dialog" aria-controls="nav-drawer"` : ''} aria-label="${mode === 'compact' ? 'Open navigation' : 'Show navigation'}" aria-expanded="${mode === 'compact' ? S.drawer === 'nav' : false}" data-tip="${mode === 'compact' ? 'Open navigation' : 'Show navigation'}">${ic('menu')}</button>` : '';
  /* One Context pane button at every width: it shows or hides the docked pane at 1080px and wider, and opens the
     right-side modal drawer below that. */
  const ctxBtn = !hasCtx ? ''
    : mode === 'docked'
      ? `<button type="button" class="ib" data-act="right-toggle" data-fkey="tb-right" aria-controls="right" aria-expanded="${S.layout.rightOpen}" aria-label="Context pane" data-tip="${S.layout.rightOpen ? 'Hide context pane' : 'Show context pane'}">${ic('panel-right')}</button>`
      : `<button type="button" class="ib" data-act="drawer-right" data-fkey="tb-right" aria-haspopup="dialog" aria-controls="right-drawer" aria-expanded="${S.drawer === 'right'}" aria-label="Context pane" data-tip="${S.drawer === 'right' ? 'Close context pane' : 'Open context pane'}">${ic('panel-right')}</button>`;
  const back = V.back ? V.back() : null;
  const title = V.title ? V.title() : 'Workbench';
  const badge = ctxBadge();
  const left = `<div class="tb-left">${navBtn}${back ? `<button type="button" class="btn quiet" data-act="back" data-fkey="back" aria-label="Back to ${esc(back)}">${ic('back')}<span>${esc(back)}</span></button>` : `<h1 class="tb-title" id="dest-h" tabindex="-1" data-fkey="dest-h">${esc(title)}</h1>`}${badge}</div>`;
  let inC;
  if (!knownCoverage(st.cov)) {
    inC = `<span>${narrow ? '' : '· '}Can't confirm</span>`;
  } else if (narrow) {
    inC = `<span class="cnt">${st.unread > 0 ? st.unread : st.n}</span>`;
  } else if (st.unread > 0) {
    inC = `<span class="cnt">· ${st.unread} unread</span>${st.blk ? `<span class="blk">· ${st.blk} blocking</span>` : ''}${st.cov === 'partial' ? '<span>· partial</span>' : ''}`;
  } else {
    inC = `<span class="cnt">${st.n}</span>${st.blk ? `<span class="blk">· ${st.blk} blocking</span>` : ''}${st.cov === 'partial' ? '<span>· partial</span>' : ''}`;
  }
  const right = `<div class="tb-right" role="toolbar" aria-label="Workspace">
    <button type="button" class="ib lab" data-act="finder" data-fkey="finder" aria-haspopup="dialog" aria-expanded="${S.finder.open}" aria-label="Find work${S.sel ? `, working on ${esc(selLabel())}` : ''}">${ic('search')}${narrow ? '' : `<span>${S.sel ? esc(selLabel(true)) : 'Find work'}</span>`}</button>
    <button type="button" class="inchip" data-act="nav" data-v="inbox" data-fkey="chip-inbox" aria-label="${esc(inboxName(st))}"${S.dest === 'inbox' ? ' aria-current="page"' : ''}>${ic('inbox')}${narrow ? '' : '<span>Inbox</span>'}${inC}</button>
    <button type="button" class="ib${mid ? '' : ' lab'}" data-act="nav" data-v="new" data-fkey="tb-new" aria-label="New work" data-tip="New work">${ic('plus')}${mid ? '' : '<span>New work</span>'}</button>
    <button type="button" class="ib${mid ? '' : ' lab'}" data-act="refresh" data-fkey="tb-refresh" aria-label="Refresh: reread work and Inbox" data-tip="Refresh: reread work and Inbox"${S.refresh && S.refresh.busy ? ' aria-disabled="true"' : ''}>${ic('refresh')}${mid ? '' : `<span>${S.refresh && S.refresh.busy ? 'Reading…' : 'Refresh'}</span>`}</button>
    ${ctxBtn}
  </div>`;
  return `<header class="topbar">${left}${right}</header>`;
}
function ctxBadge() {
  if (S.view.kind === 'compare' || S.view.kind === 'notes') return '<span class="ctxbadge">Mock only</span>';
  if (M.scenario === 1) return '<span class="ctxbadge">Illustrative repository</span>';
  if (M.scenario === 3) return `<span class="ctxbadge">${CW < 420 ? 'Illustrative' : 'Illustrative scenario'}</span>`;
  if (CW < 600) return '';
  return '<span class="ctxbadge">Repository snapshot</span>';
}
function selLabel(short) { const r = S.sel && rec(S.sel); if (!r) return ''; return short ? `${r.n} ${r.title.length > 22 ? `${r.title.slice(0, 21)}…` : r.title}` : `${r.n} ${r.title}`; }
function statusHtml() {
  const st = inboxStats(), conn = connected();
  const read = S.refresh && S.refresh.at ? `Work read ${fmtT(S.refresh.at)} (simulated reread)` : M.scenario === 1 ? 'Work read just now' : `Work read ${fmtDT(READ_AT)} · tasks ${LATER_READ}`;
  const cov = st.cov === 'unavailable' ? "Can't confirm (disconnected)" : st.cov === 'unconfirmed' ? "Can't confirm" : st.cov === 'partial' ? `${st.n} open · partial` : `${st.n} open${st.n ? ` · ${st.blk} blocking` : ''}`;
  const sess = M.state === 'busy' ? 'Session busy' : conn ? 'Connected' : 'Reconnecting…';
  const n = CW < 600;
  const readShort = S.refresh && S.refresh.at ? `Read ${fmtT(S.refresh.at)}` : M.scenario === 1 ? 'Read just now' : `Read ${fmtDT(READ_AT)}`;
  return `<footer class="statusbar" aria-label="Status"><span class="sb"><span class="dot ${conn ? (M.state === 'busy' ? 'warn' : 'ok') : 'off'}" aria-hidden="true"></span><span>${n ? '' : 'Connection: '}<b>${sess}</b></span></span>
    <span class="sb">${ic('clock')}<span${n ? ` aria-label="${esc(read)}"` : ''}>${esc(n ? readShort : read)}</span></span>
    <span class="sb">${ic('inbox')}<span>${n ? 'Inbox: ' : 'Inbox coverage: '}<b>${esc(cov)}</b></span></span></footer>`;
}
function appHtml() {
  if (S.review) return patternDefs() + reviewHtml() + layerHtml();
  const g = geom(), V = VIEWS[S.view.kind] || VIEWS.list;
  const navPane = g.nav ? `<div class="pane nav" id="nav">${navHtml(false)}</div><div class="sep" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Resize navigation" aria-valuemin="200" aria-valuemax="320" aria-valuenow="${g.nav}" data-sep="nav" data-fkey="sep-nav"></div>` : '';
  const rightHtml = hasRight() && V.right ? V.right() : '';
  /* The context drawer belongs to the view it was opened from; moving to another view closes it. */
  if (S.drawer === 'right' && (g.mode === 'docked' || !rightHtml || S.drawerView !== viewId())) { S.drawer = null; S.drawerRet = null; }
  const navDrawer = g.mode === 'compact' && S.drawer === 'nav';
  const rightDrawer = g.mode !== 'docked' && S.drawer === 'right';
  const rightPane = g.right && rightHtml ? `<div class="sep" role="separator" tabindex="0" aria-orientation="vertical" aria-label="Resize context pane" aria-valuemin="260" aria-valuemax="480" aria-valuenow="${g.right}" data-sep="right" data-fkey="sep-right"></div><aside class="pane right" id="right" aria-label="Context">${rightHtml}</aside>` : '';
  const cols = [g.nav ? `${g.nav}px 1px` : '', 'minmax(0,1fr)', g.right && rightHtml ? `1px ${g.right}px` : ''].filter(Boolean).join(' ');
  const center = `<main class="pane center" id="center"><div class="scroll" data-scroll="c:${esc(viewId())}" id="cscroll">${V.center()}</div></main>`;
  /* Below 1080px each side pane is a modal drawer, and S.drawer holds at most one of them at a time. */
  const rightClose = `<button type="button" class="ib" data-act="drawer-close" data-fkey="right-close" aria-label="Close context pane" data-tip="Close context pane">${ic('close')}</button>`;
  const drawer = navDrawer
    ? `<div class="drawer-layer" id="nav-drawer"><div class="backdrop" data-act="drawer-close"></div><div class="pane nav drawer" id="nav" role="dialog" aria-modal="true" aria-label="Navigation" style="--drawer-w:${Math.min(280, CW - 40)}px">${navHtml(true)}</div></div>`
    : rightDrawer
      ? `<div class="drawer-layer" id="right-drawer"><div class="backdrop" data-act="drawer-close"></div><aside class="pane right drawer drawer-r" id="right" role="dialog" aria-modal="true" aria-label="Context pane" style="--drawer-w:${Math.min(S.dest === 'settings' ? 400 : 340, CW - 40)}px">${rightHtml.includes('</h2>') ? rightHtml.replace('</h2>', `</h2>${rightClose}`) : rightClose + rightHtml}</aside></div>`
      : '';
  return `${patternDefs()}<a class="skip" href="#cscroll" data-act="skip">Skip to main content</a>${topHtml(Boolean(rightHtml))}<div class="shell" style="grid-template-columns:${cols}">${navPane}${center}${rightPane}${drawer}</div>${statusHtml()}${layerHtml()}`;
}
function layerHtml() {
  let h = '';
  if (S.finder.open) h += finderHtml();
  if (S.menu) h += menuHtml();
  if (S.dlg) h += dialogHtml();
  return h;
}

/* =====================================================================
   9. Find work (global lookup across work records and catalogs) and Clear selection
   ===================================================================== */
function finderMatches() {
  const q = S.finder.q.trim();
  const all = world().recs;
  const work = (q ? all.filter((r) => matchQ(q, r.n, r.title, r.slug)) : [...openRecs(), ...all.filter((r) => !OPEN_STAGES.includes(r.stage)).slice(-6).reverse()])
    .map((r) => ({ kind: 'work', key: r.key, prefix: r.n, label: r.title, meta: STAGE_WORD[r.stage] }));
  if (!q) return work.slice(0, 12);
  const catalogs = [
    ...agentsList().filter((a) => matchQ(q, a.name, a.file, a.description)).slice(0, 3).map((a) => ({ kind: 'agent', file: a.file, prefix: 'Specialist', label: a.name, meta: originOf(a.file) })),
    ...skillsList().filter((s) => matchQ(q, s.name, s.dir, s.description)).slice(0, 3).map((s) => ({ kind: 'skill', dir: s.dir, prefix: 'Skill', label: s.dir, meta: packOf(s.dir) ? `${packOf(s.dir)} pack` : 'Core' })),
    ...allPacks().filter((p) => matchQ(q, p.name, p.description)).slice(0, 3).map((p) => ({ kind: 'pack', name: p.name, prefix: 'Pack', label: p.name, meta: packState(p) ? 'Installed' : 'Available' })),
    ...memEntries().filter((e) => matchQ(q, e.label, memText(e))).slice(0, 3).map((e) => ({ kind: 'mem', cat: e.cat, i: e.i, prefix: 'Memory', label: e.label, meta: e.cat })),
  ];
  return [...work.slice(0, 8), ...catalogs].slice(0, 12);
}
function finderHtml() {
  const list = finderMatches(), a = Math.min(S.finder.active, Math.max(0, list.length - 1));
  const cur = S.sel && rec(S.sel);
  const attrs = (m) => (m.kind === 'work' ? `data-kind="work" data-key="${esc(m.key)}"`
    : m.kind === 'agent' ? `data-kind="agent" data-file="${esc(m.file)}"`
    : m.kind === 'skill' ? `data-kind="skill" data-dir="${esc(m.dir)}"`
    : m.kind === 'pack' ? `data-kind="pack" data-name="${esc(m.name)}"`
    : `data-kind="mem" data-cat="${esc(m.cat)}" data-i="${m.i}"`);
  return `<div class="backdrop" data-act="finder-close" style="z-index:65;background:transparent"></div>
  <div class="menu finder" role="dialog" aria-label="Find work" style="z-index:70;right:8px;top:${$('.topbar') ? $('.topbar').offsetHeight + 4 : 52}px;width:min(420px, calc(100% - 16px));padding:8px" data-trap>
    <p class="hint" style="margin:0 0 6px">${cur ? `Working on <b>${esc(`${cur.n} ${cur.title}`)}</b>` : 'Browsing all work. Pick an item or catalog entry to open it.'}</p>
    <input class="input" type="text" role="combobox" aria-expanded="true" aria-controls="finder-list" aria-autocomplete="list" aria-activedescendant="${list.length ? `fo-${a}` : ''}" aria-label="Find work, specialists, skills, packs, or memory" placeholder="Number, title, or catalog name" value="${esc(S.finder.q)}" data-bind="finder-q" data-fkey="finder-q">
    <ul class="plain" id="finder-list" role="listbox" aria-label="Matching work and catalogs" style="margin-top:6px;max-height:280px;overflow-y:auto">
      ${list.length ? list.map((m, i) => `<li role="option" id="fo-${i}" aria-selected="${i === a}" class="lrow" data-act="finder-pick" ${attrs(m)} style="cursor:pointer;${i === a ? 'background:var(--d-bg-selected)' : ''}"><span class="lt"><span class="muted">${esc(m.prefix)}</span><span>${hl(m.label, S.finder.q)}</span></span><span class="lm">${esc(m.meta)}</span></li>`).join('') : '<li class="empty" role="presentation">No matches.</li>'}
    </ul>
    <div class="row-actions" style="margin-top:8px"><button type="button" class="btn" data-act="finder-clear" data-fkey="finder-clear"${cur ? '' : ' disabled'} aria-describedby="fc-h">Clear selection</button><span class="hint" id="fc-h">Returns to all work. Inbox answers, drafts, and Review markup stay.</span></div>
  </div>`;
}

/* =====================================================================
   10. Menus and dialogs (floating layers)
   ===================================================================== */
const MENUS = {};
function menuHtml() { const m = MENUS[S.menu.id]; return m ? `<div class="backdrop" data-act="menu-close" style="z-index:65;background:transparent"></div><div class="menu" role="menu" aria-label="${esc(m.label)}" data-for="${esc(S.menu.for)}" style="z-index:70">${m.items().join('')}</div>` : ''; }
const mi = (act, label, extra = '', icon = '') => `<button type="button" class="mi" role="menuitem" data-act="${act}" ${extra} tabindex="-1">${icon ? ic(icon) : ''}<span>${label}</span></button>`;
const DIALOGS = {};
function dialogHtml() {
  const d = DIALOGS[S.dlg.kind]; if (!d) return '';
  const body = d(S.dlg);
  return `<div class="dlg-wrap"><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-h" data-trap><div class="dlg-h"><h2 id="dlg-h" tabindex="-1" data-fkey="dlg-h">${body.title}</h2><button type="button" class="ib" data-act="dlg-close" data-fkey="dlg-x" aria-label="Close" data-tip="Close">${ic('close')}</button></div>
    <div class="dlg-b">${body.steps ? `<ol class="steps plain" aria-label="Steps">${body.steps.map((s, i) => `<li${i === body.at ? ' aria-current="step"' : ''}>${i + 1}. ${s}</li>`).join('')}</ol>` : ''}${body.body}</div><div class="dlg-f">${body.foot}</div></div></div>`;
}
function openDialog(kind, data = {}) { S.dlg = { kind, ret: document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fkey : null, ...data }; S.focusKey = 'dlg-h'; render(); }
function closeDialog() { const ret = S.dlg && S.dlg.ret; S.dlg = null; S.focusKey = ret; render(); }

/* =====================================================================
   11. Inbox model (shared by top bar, Navigator, status bar)
   ===================================================================== */
const IDEA089 = { kind: 'idea', ideaPath: K['089'] };
const SRC089 = { path: K['089'], revision: 'sha256:21eba93f27167c85f561c1dfd5de926e385137e2d4ed8823ea661ab292f995f4' };
const REQUESTS = [
  { id: 'fact', cls: 'fact', owner: 'Spec Lead', ref: 'open-question-1', rev: 'r1', blocking: true, at: '3:34 PM',
    preview: 'Describe what does not work in the current Canvas UI and which screens are affected.',
    scope: IDEA089, source: SRC089,
    prompt: 'What about the current Canvas UI does not work for you, and on which screens?' },
  { id: 'scope', cls: 'scope_choice', owner: 'Spec Lead', ref: 'open-question-2', rev: 'r1', blocking: true, at: '3:22 PM',
    preview: 'Keep 052 as the baseline or start from a new direction.',
    scope: IDEA089, source: SRC089,
    prompt: "Should the redesign keep 052's approved desktop workspace as its baseline and change parts of it, or start from a new direction?",
    options: [
      { id: 'keep-052', label: 'Keep 052 as the baseline', consequence: "The redesign changes parts of 052's approved desktop workspace. Each layout or navigation departure is shown to you for approval." },
      { id: 'new-direction', label: 'Start from a new direction', consequence: 'The redesign starts from a new direction. The Canvas continuity guardrail still requires showing every departure from 052 and getting your approval.' }] },
  { id: 'preview', cls: 'preview', owner: 'Dude', ref: 'design-review-1', rev: 'r4', blocking: true, at: '2:48 PM',
    preview: 'Annotate dude-canvas-r4.html in Review or approve revision r4.',
    scope: { kind: 'feature', ideaPath: K['089'] },
    source: { path: '.dude/specs/089-dude-canvas-redesign/spec.md', revision: 'illustrative-r4' },
    prompt: 'Review the round 4 Canvas mock',
    artifact: { path: '.dude/specs/089-dude-canvas-redesign/design/dude-canvas-r4.html', revision: 'r4' } },
  { id: 'perm', cls: 'permission', owner: 'Dude', ref: 'refresh-pack-design', rev: 'r1', blocking: true, at: '2:10 PM',
    preview: 'Replaces 4 installed design pack files with copies from packs/design.',
    scope: { kind: 'session' }, source: { path: 'session', revision: 'session-r1' },
    prompt: 'Refresh the installed design pack from packs/design?', operation: 'compose refresh design',
    targets: ['.github/skills/dude-pack-design-frontend-aesthetics/LICENSE', '.github/skills/dude-pack-design-frontend-aesthetics/SKILL.md', '.github/skills/dude-pack-design-workflow/SKILL.md', '.github/skills/dude-pack-design-workflow/design-workflow.test.mjs'],
    consequences: "Refresh replaces these files with the source's copies. Keep lasting changes in dude-local-* files.", confirmation: 'REFRESH PACK design' },
  { id: 'obs', cls: 'manual_observation', owner: 'Dude', ref: 'host-theme-check', rev: 'r1', blocking: false, at: '11:15 AM',
    preview: 'Check whether Canvas follows light and dark themes inside the GitHub app.',
    scope: { kind: 'feature', ideaPath: K['085'] },
    source: { path: '.dude/specs/085-dude-canvas-app-theme/spec.md', revision: 'sha256:344926895c36904f12fb294a0ecccf4a9905d9da1783a31245da3cdb154eef0a' },
    prompt: 'Does Canvas follow the GitHub app theme inside the GitHub app?',
    steps: ['Open Dude Canvas inside the GitHub app.', 'In Settings > Appearance, choose Follow GitHub app.', 'Switch the GitHub app between its light and dark themes and watch Canvas.'] },
  { id: 'onb', cls: 'onboarding', owner: 'Dude', ref: 'onboarding-lane', rev: 'r1', blocking: false, at: 'Yesterday',
    preview: 'Choose whether to implement now or define the work first.',
    scope: { kind: 'session' }, source: { path: 'session', revision: 'session-r1' }, saveable: true,
    prompt: 'Do you want to implement now, or only define the work first?', choices: [{ id: 'implement', label: 'Implement now' }, { id: 'define', label: 'Define only' }] },
];
/* Illustrative definition checkpoint (dude-feature-definition, Guardrail And Spec Gates): definition inferred a
   project rule that .dude/memory/guardrails.md does not have yet. Only a ratified rule is saved. */
const GUARDRAIL_REQ = { id: 'guard', cls: 'scope_choice', kind: 'guardrail', owner: 'Spec Lead', ref: 'guardrail-checkpoint-1', rev: 'r1', blocking: true, at: 'Just now',
  preview: 'Candidate rule inferred from 089: keep appearance preferences outside git.',
  scope: IDEA089, source: SRC089,
  prompt: 'Guardrail checkpoint: save a candidate guardrail inferred from 089?',
  candidate: 'Keep Canvas appearance preferences outside the repository so local theme choices never dirty git status.' };
const ONB_REQ = { id: 'onb3', cls: 'onboarding', owner: 'Dude', ref: 'onboarding-1', rev: 'r1', blocking: false, at: 'Just now',
  preview: 'Answer three setup questions before your first piece of work.',
  scope: { kind: 'session' }, source: { path: 'session', revision: 'session-r1' }, saveable: true,
  prompt: 'Getting started: three questions before your first piece of work' };
const IMPORT_REQ = { id: 'imp', cls: 'permission', owner: 'Dude', ref: 'import-artifact-1', rev: 'r1', blocking: true, at: 'Just now',
  preview: 'Write one new agent file (.github/agents/release-manager.agent.md).',
  scope: { kind: 'session' }, source: { path: 'session', revision: 'session-r1' },
  prompt: 'Import the agent dude-pack-release-manager.agent.md from E-G-C/dude?', operation: 'bundle-import agent',
  targets: ['.github/agents/release-manager.agent.md'], consequences: 'Dude writes one new file. Nothing existing is overwritten; if the file exists, the import stops.', confirmation: 'IMPORT release-manager' };
/* A repository snapshot has no live request feed, so an empty list there proves nothing. Scenario 3 stands in for
   a live session; elsewhere a feed is attached only once this page's simulated session has delivered a request
   (Getting started, a guardrail checkpoint after Define, or an import permission). */
const feedAttached = () => M.scenario === 3 || Boolean(S.onbOn || S.defining || (S.imp && S.imp.reqOn));
function coverage() {
  if (M.state === 'disconnected') return 'unavailable';
  if (M.state === 'unconfirmed') return 'unconfirmed';
  if (M.state === 'partial') return 'partial';
  return feedAttached() ? 'confirmed' : 'unconfirmed';
}
const snapshotOnly = () => coverage() === 'unconfirmed' && M.state !== 'unconfirmed';
const knownCoverage = (cov = coverage()) => cov === 'confirmed' || cov === 'partial';
function allRequests() {
  const l = [];
  if (M.scenario === 3) l.push(...REQUESTS);
  if (M.scenario === 2 && S.defining) l.push(GUARDRAIL_REQ);
  if (M.scenario === 1 && S.onbOn) l.push(ONB_REQ);
  if (S.imp && S.imp.reqOn) l.push(IMPORT_REQ);
  return l;
}
const reqById = (id) => allRequests().find((q) => q.id === id) || [...REQUESTS, GUARDRAIL_REQ, ONB_REQ, IMPORT_REQ].find((q) => q.id === id) || null;
function openRequests() { if (!knownCoverage()) return []; return allRequests().filter((q) => { const p = rqs(q.id).phase; return !p || p === 'pending' || p === 'sending'; }); }
const reqsFor = (key) => openRequests().filter((q) => q.scope && q.scope.ideaPath === key);

/* =====================================================================
   12. Session preconditions for the eight direct lifecycle actions (FR-022)
   Define, Ship, Start/Continue work, Flag, Reopen, Keep brainstorming, Track in Beads, and Save memory update
   check these in one fixed order before anything is sent. A blocked action changes nothing and is never queued.
   Opening Inbox or Review stays available so the user can clear the blocker.
   ===================================================================== */
/* A send this page made whose delivery Canvas could not confirm. Nothing else goes out until the user reconciles it in chat. */
function unconfirmedSend() {
  return (S.cap && S.cap.phase === 'uncertain')
    || Object.values(S.act).some((x) => x && x.phase === 'uncertain')
    || Object.values(S.mem.sent).some((x) => x && x.phase === 'uncertain')
    || Boolean(S.ship && S.ship.phase === 'uncertain')
    || Boolean(S.imp && S.imp.unc)
    || S.receipts.some((x) => x.local && x.outcome === 'uncertain');
}
/* A send this page made that is still running; the session is busy with it until it finishes. */
function sendInFlight() {
  const running = (x) => Boolean(x && ['sending', 'working'].includes(x.phase));
  return Object.values(S.act).some(running) || Object.values(S.mem.sent).some(running) || running(S.cap) || Boolean(S.ship && S.ship.phase === 'sending');
}
function sessionWhy() {
  if (!connected()) return "Reconnecting to your Dude session. Nothing is sent until it's back; anything you typed stays here.";
  if (S.imp && S.imp.reqOn && !S.imp.done) return 'Finish the artifact import waiting in Inbox first. Nothing else is sent until the import is done.';
  const open = openRequests().length;
  if (open) return `Finish the ${open === 1 ? 'pending request' : `${open} pending requests`} in Inbox first. Dude can't take a new action while a request is waiting on you.`;
  if (unconfirmedSend()) return "Canvas couldn't confirm an earlier send. Ask Dude in chat whether it arrived before sending anything else.";
  if (M.state === 'busy' || sendInFlight()) return 'Dude is busy in chat. Wait until it finishes, then try again.';
  return '';
}
/* The reasons the user clears in Inbox (an import or a pending request) get an Open Inbox link beside them. */
const sessionWhyInInbox = () => connected() && Boolean((S.imp && S.imp.reqOn && !S.imp.done) || openRequests().length);
