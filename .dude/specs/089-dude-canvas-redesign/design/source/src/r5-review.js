/* =====================================================================
   Review focus mode: preserves shipped review.jsx behavior inside Clearline,
   plus prototype preview of Interactive Play / Pause & Multi-Snapshot Review
   (tracked as a separate future feature from 089).
   Top bar (Back, identity, mode badge, status badge, Source popover),
   Action bar (Save markup, Comments (n) overlay drawer toggle, Notes and more
   popover, Send annotations, separate Approve revision r4), slim Snapshot
   Strip, floating draggable toolbar with Play/Pause + 7 drawing tools over
   the full-width stage, and bottom status strip with Restore.
   ===================================================================== */
const ART_W = 1100, ART_H = 640, ART_SCROLL_MAX = 240;
const ART_EL = [
  ['top', 'Top bar', 0, 0, 1100, 48],
  ['nav', 'Navigator', 0, 48, 220, 592],
  ['rows', 'Workbench rows', 220, 48, 580, 592],
  ['insp', 'Inspector', 800, 48, 300, 592],
];
const RV_TOOLS = [
  ['select', 'Select', 'cursor', 'V'],
  ['comment', 'Comment', 'comment', 'C'],
  ['box', 'Box', 'box', 'B'],
  ['circle', 'Circle', 'circle', 'O'],
  ['arrow', 'Arrow', 'arrow', 'A'],
  ['line', 'Line', 'line', 'L'],
  ['highlight', 'Highlight', 'highlight', 'H'],
];
const RV_TOOL_LABEL = Object.fromEntries(RV_TOOLS.map(([k, l]) => [k, l]));
const RV_DRAW_TOOLS = ['box', 'circle', 'arrow', 'line', 'highlight'];
const RV_SHORTCUTS = Object.fromEntries(RV_TOOLS.map(([k, , , s]) => [s.toLowerCase(), k]));
const RV_CORNERS = [
  ['Top left', 'minX', 'minY'],
  ['Top right', 'maxX', 'minY'],
  ['Bottom left', 'minX', 'maxY'],
  ['Bottom right', 'maxX', 'maxY'],
];
const RV_TOOLS_STEP = 16;
const RV_TOOLS_HOME_SPOT = 'Tools at the default spot.';

/* Live interactive round 4 mockup screens rendered inside #artwrap */
const ART_SCREENS = {
  workbench: { id: 'workbench', label: 'Workbench' },
  'needs-you': { id: 'needs-you', label: 'Needs you' },
  'new-idea': { id: 'new-idea', label: 'New idea' },
  team: { id: 'team', label: 'Team 19' },
  settings: { id: 'settings', label: 'Settings' },
};
const ART_NAV_ORDER = ['workbench', 'needs-you', 'new-idea', 'team', 'settings'];
const ART_WB_ROWS = [
  { id: '089', title: '089 Dude Canvas Redesign', stage: 'Captured', state: 'open', lane: 'Idea · 11 questions', summary: 'Redesign the Canvas workspace for clarity, calmer status, and direct handoffs.' },
  { id: '087', title: '087 Dude Canvas Routing Map', stage: 'Captured', state: 'open', lane: 'Idea · waits on 089', summary: 'Show declared depends-on links across active work items.' },
  { id: '093', title: '093 Durable agent supervision', stage: 'Captured', state: 'open', lane: 'Idea · unscheduled', summary: 'Track long-running agent tasks across reconnects without losing progress.' },
  { id: '092', title: '092 Nonblocking agent conversations', stage: 'Captured', state: 'open', lane: 'Idea · unscheduled', summary: 'Keep workspace navigation open while a session turn is queued.' },
  { id: '097', title: '097 Raise the Node.js minimum to 24', stage: '3 of 3', state: 'done', lane: 'Lightweight · tasks.md', summary: 'Update engines, CI matrix, and pack templates to Node 24.' },
  { id: '096', title: '096 Configurable pack catalog', stage: '5 of 5', state: 'done', lane: 'Lightweight · tasks.md', summary: 'Add remote pack sources and per-pack preview before install.' },
  { id: '095', title: '095 Trusted agent pairing', stage: '3 of 3', state: 'done', lane: 'Lightweight · tasks.md', summary: 'Confirm agent file provenance before adding to .github/agents/.' },
  { id: '094', title: '094 Epic continuity', stage: '2 of 2', state: 'done', lane: 'Lightweight · tasks.md', summary: 'Preserve epic links across Lightweight and Tracked executions.' },
  { id: '088', title: '088 Multi-feature ship', stage: '4 of 4', state: 'done', lane: 'Lightweight · tasks.md', summary: 'Order prerequisites into one reviewable Ship plan.' },
  { id: '085', title: '085 Dude Canvas app theme', stage: '3 of 3', state: 'done', lane: 'Lightweight · tasks.md', summary: 'Follow host app light and dark tokens cleanly.' },
  { id: '067', title: '067 Work type presentation', stage: '2 of 2', state: 'done', lane: 'Lightweight · tasks.md', summary: 'Show human labels for work intent and work domain.' },
  { id: '052', title: '052 Desktop workspace baseline', stage: '6 of 6', state: 'done', lane: 'Lightweight · tasks.md', summary: 'Three-pane layout baseline with Refresh, Finder, and Review.' },
];
const ART_NY_ROWS = [
  { id: 'fact', cls: 'Clarification', blocking: true, scope: '089', title: 'Which screens feel hardest to scan today?', body: 'Choose the areas that need the most work before round 5 locks the layout.', choices: ['Workbench rows', 'Needs you list', 'Inspector density'] },
  { id: 'scope', cls: 'Scope choice', blocking: true, scope: '089', title: 'Keep 052 baseline or adopt Clearline?', body: 'Decide whether round 5 keeps the round 4 styling or defaults to Clearline light.', choices: ['Adopt Clearline light', 'Keep 052 baseline'] },
  { id: 'preview', cls: 'Design review', blocking: true, scope: '089', title: 'Review round 4 Workbench mockup', body: 'Inspect dude-canvas-r4.html, annotate layout issues, or approve revision r4.', choices: ['Send annotations', 'Approve revision r4'] },
  { id: 'obs', cls: 'Host observation', blocking: false, scope: '085', title: 'Check light and dark themes in GitHub app', body: 'Confirm host tokens pass contrast inside the embedded desktop panel.', choices: ['Looks clear', 'Contrast issue found'] },
];
const ART_NI_TEMPLATES = {
  'ni:email': { label: 'Email sign-in', file: '.dude/ideas/098-email-sign-in.md', body: 'Let users sign in with a one-time emailed link instead of a password.' },
  'ni:shortcuts': { label: 'Shortcut palette', file: '.dude/ideas/098-shortcut-palette.md', body: 'Add a keyboard palette to jump between Workbench, Inbox, and Pack Apps.' },
  'ni:theme': { label: 'Theme sync', file: '.dude/ideas/098-theme-sync.md', body: 'Mirror GitHub desktop light and dark polarity automatically.' },
};
const ART_TEAM_ROWS = [
  { name: 'Dude', role: 'Coordinator', group: 'core', pack: 'core', desc: 'Routes requests, owns workflow state, and keeps user checkpoints visible.' },
  { name: 'Architect', role: 'System architect', group: 'coding', pack: 'coding', desc: 'Evaluates architecture tradeoffs, invariants, and cross-module boundaries.' },
  { name: 'Coder', role: 'Software engineer', group: 'coding', pack: 'coding', desc: 'Implements scoped vertical slices, debugging, and unit or integration tests.' },
  { name: 'Tester', role: 'Software tester', group: 'coding', pack: 'coding', desc: 'Runs acceptance verification, regression probes, and edge-case checks.' },
  { name: 'Reviewer', role: 'Code reviewer', group: 'coding', pack: 'coding', desc: 'Assesses diffs read-only for regressions, safety gaps, and missed edges.' },
  { name: 'Design Lead', role: 'UX & visual design', group: 'design', pack: 'design', desc: 'Builds interactive mockups and verifies contrast, reflow, and hierarchy.' },
  { name: 'Technical Writer', role: 'Docs & prose', group: 'writing', pack: 'writing', desc: 'Drafts clear documentation, release notes, and interface copy.' },
  { name: 'Editor', role: 'Style & clarity', group: 'writing', pack: 'writing', desc: 'Tightens prose and removes filler or ambiguous phrasing.' },
];
const ART_ST_THEMES = [
  { id: 'dude', name: 'Dude Light', bg: '#f9fbfa', fg: '#17211e', acc: '#0d7a6c', desc: 'Round 4 neutral canvas with jade accent.' },
  { id: 'strata', name: 'Strata Dark', bg: '#161b22', fg: '#e6edf3', acc: '#58a6ff', desc: 'High-contrast dark surface with monospace metadata.' },
  { id: 'app', name: 'Follow GitHub app', bg: '#ffffff', fg: '#1f2328', acc: '#0969da', desc: 'Adopts host desktop colors, typography, and polarity.' },
];

const rvActiveSnap = (R) => (R && R.snapshots && R.snapshots[R.activeSnap]) || null;
const rvTotalAnns = (R) => (R && R.snapshots ? R.snapshots.reduce((n, s) => n + s.anns.length, 0) : 0);
const rvAnnotatedSnaps = (R) => (R && R.snapshots ? R.snapshots.filter((s) => s.anns.length > 0) : []);

function rvActionable(R = S.rv) {
  if (!R) return false;
  const st = rqs('preview');
  const sentDone = st.outcome === 'accepted' || Boolean(S.rvSent);
  return connected() && !sentDone && !R.phase && !R.unc && !S.designApproved;
}

const ART_SUB_QUAL = {
  'wb:open': 'Open',
  'wb:done': 'Done',
  'wb:detail': 'Detail',
  'ny:blocking': 'Blocking',
  'ny:advisory': 'Advisory',
  'ny:modal': 'Modal',
  'ni:email': 'Email sign-in',
  'ni:shortcuts': 'Shortcuts',
  'ni:theme': 'Theme sync',
  'tm:coding': 'Coding',
  'tm:design': 'Design',
  'tm:writing': 'Writing',
  'st:sources': 'Sources',
  'st:modal': 'Modal',
};

function rvSnapLabel(screen, sel, sub, existing = []) {
  const base = (ART_SCREENS[screen] && ART_SCREENS[screen].label) || 'Workbench';
  const qual = ART_SUB_QUAL[sub];
  if (qual) return `${base} · ${qual}`;
  if (existing.some((s) => s.label === base)) {
    if (screen === 'workbench' && ART_WB_ROWS[sel]) return `${base} · ${ART_WB_ROWS[sel].id}`;
    if (screen === 'needs-you' && ART_NY_ROWS[sel]) return `${base} · ${ART_NY_ROWS[sel].cls}`;
    if (screen === 'team' && ART_TEAM_ROWS[sel]) return `${base} · ${ART_TEAM_ROWS[sel].name}`;
    if (screen === 'settings' && ART_ST_THEMES[sel]) return `${base} · ${ART_ST_THEMES[sel].name}`;
  }
  return base;
}

const rvFresh = () => {
  const r = {
    mode: 'play',
    liveScreen: 'workbench',
    liveSel: 0,
    liveSub: '',
    liveScrollY: 0,
    snapshots: [
      {
        id: 'snap-1',
        screen: 'workbench',
        sel: 0,
        sub: '',
        label: 'Workbench',
        scrollY: 0,
        anns: [
          { tool: 'box', x: 236, y: 120, w: 540, h: 132, comment: 'Rows feel dense at 14px; try 34px rows.' },
          { tool: 'comment', x: 940, y: 210, comment: 'The inspector repeats the title.' },
        ],
        undo: [],
        redo: [],
      },
    ],
    activeSnap: 0,
    nextSnapId: 2,
    tool: 'select',
    sel: 0,
    saved: null,
    savedSnaps: null,
    savedActiveSnap: 0,
    savedLive: null,
    savedNotes: null,
    savedK: false,
    notes: '',
    targetEl: '',
    actual: false,
    side: false,
    pop: null,
    toolsVertical: true,
    toolsOffset: { x: 0, y: 0 },
    toolsSpot: RV_TOOLS_HOME_SPOT,
    toolsDragged: false,
    phase: null,
    unc: null,
    origin: null,
  };
  Object.defineProperties(r, {
    anns: {
      enumerable: true,
      get() { const s = this.snapshots[this.activeSnap]; return s ? s.anns : []; },
      set(v) { const s = this.snapshots[this.activeSnap]; if (s) s.anns = v; },
    },
    undo: {
      enumerable: true,
      get() { const s = this.snapshots[this.activeSnap]; return s ? s.undo : []; },
      set(v) { const s = this.snapshots[this.activeSnap]; if (s) s.undo = v; },
    },
    redo: {
      enumerable: true,
      get() { const s = this.snapshots[this.activeSnap]; return s ? s.redo : []; },
      set(v) { const s = this.snapshots[this.activeSnap]; if (s) s.redo = v; },
    },
    scrollY: {
      enumerable: true,
      get() {
        if (this.mode === 'play') return this.liveScrollY || 0;
        const s = this.snapshots[this.activeSnap];
        return s ? (s.scrollY || 0) : 0;
      },
      set(v) {
        if (this.mode === 'play') { this.liveScrollY = v; return; }
        const s = this.snapshots[this.activeSnap];
        if (s) s.scrollY = v;
      },
    },
  });
  return r;
};

function rvPauseCapture(R) {
  const idx = R.snapshots.findIndex((s) => s.screen === R.liveScreen && s.sel === R.liveSel && s.sub === R.liveSub);
  R.pop = null;
  R.drag = null;
  if (idx >= 0) {
    R.activeSnap = idx;
    R.mode = 'pause';
    R.sel = R.snapshots[idx].anns.length ? 0 : -1;
    return { created: false, idx, snap: R.snapshots[idx] };
  }
  const label = rvSnapLabel(R.liveScreen, R.liveSel, R.liveSub, R.snapshots);
  const s = {
    id: `snap-${R.nextSnapId++}`,
    screen: R.liveScreen,
    sel: R.liveSel,
    sub: R.liveSub,
    label,
    scrollY: R.liveScrollY || 0,
    anns: [],
    undo: [],
    redo: [],
  };
  R.snapshots.push(s);
  R.activeSnap = R.snapshots.length - 1;
  R.mode = 'pause';
  R.sel = -1;
  return { created: true, idx: R.activeSnap, snap: s };
}

function rvResumePlay(R) {
  const cur = rvActiveSnap(R);
  if (cur) {
    R.liveScreen = cur.screen;
    R.liveSel = cur.sel;
    R.liveSub = cur.sub;
    R.liveScrollY = cur.scrollY || 0;
  }
  R.mode = 'play';
  R.drag = null;
  R.pop = null;
}

function rvSelectSnap(R, idx, annIdx = null) {
  if (!R || !R.snapshots.length) return;
  const clamped = Math.max(0, Math.min(R.snapshots.length - 1, idx));
  R.activeSnap = clamped;
  R.mode = 'pause';
  R.drag = null;
  R.pop = null;
  const cur = R.snapshots[clamped];
  if (annIdx !== null && annIdx >= 0 && annIdx < cur.anns.length) R.sel = annIdx;
  else R.sel = cur.anns.length ? 0 : -1;
}

function rvArtClick(el) {
  const R = S.rv;
  if (!R || R.mode !== 'play') return;
  if (el.dataset.artNav) {
    const next = el.dataset.artNav;
    if (ART_SCREENS[next]) {
      R.liveScreen = next;
      R.liveSel = 0;
      R.liveSub = '';
      R.liveScrollY = 0;
      S.focusKey = `art-nav:${next}`;
      render();
      announce(`Live mockup: ${ART_SCREENS[next].label}`);
    }
    return;
  }
  if (el.dataset.artRow !== undefined) {
    const idx = Number(el.dataset.artRow);
    if (!Number.isNaN(idx)) {
      R.liveSel = idx;
      S.focusKey = `art-row:${idx}`;
      render();
    }
    return;
  }
  if (el.dataset.artToggle) {
    const val = el.dataset.artToggle;
    if (val === 'ny:close') {
      R.liveSub = '';
      S.focusKey = 'art-tog:ny:modal';
    } else if (val === 'st:close') {
      R.liveSub = '';
      S.focusKey = 'art-tog:st:modal';
    } else {
      R.liveSub = val;
      if (val.startsWith('wb:') || val.startsWith('ny:') || val.startsWith('tm:')) R.liveSel = 0;
      S.focusKey = `art-tog:${val}`;
    }
    render();
  }
}

function openReview() {
  const ret = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fkey : null;
  if (!S.rv) S.rv = rvFresh();
  S.rv.origin = { ret };
  S.rv.pop = null;
  S.review = true; S.focusKey = 'rv-title'; render(); announce('Review opened in Play mode: revision r4');
}
function closeReview() {
  if (S.rv) { S.rv.pop = null; S.rv.side = false; }
  S.review = false;
  S.focusKey = (S.rv && S.rv.origin && S.rv.origin.ret) || 'item-h';
  render();
}
function rvScale() {
  if (S.rv && S.rv.actual) return 1;
  const avail = Math.max(240, CW - 36);
  return Math.max(0.2, Math.min(1, Math.floor((avail / ART_W) * 1000) / 1000));
}
const snap = () => {
  const cur = S.rv && rvActiveSnap(S.rv);
  if (!cur) return;
  cur.undo.push(JSON.stringify(cur.anns));
  if (cur.undo.length > 50) cur.undo.shift();
  cur.redo = [];
};

function artHtml(screenId = 'workbench', state = {}) {
  if (typeof screenId === 'number') {
    state = { scrollY: screenId, interactive: false };
    screenId = 'workbench';
  }
  const sid = ART_SCREENS[screenId] ? screenId : 'workbench';
  const sel = Number.isInteger(state.sel) ? state.sel : 0;
  const sub = typeof state.sub === 'string' ? state.sub : '';
  const scrollY = Number(state.scrollY) || 0;
  const interactive = Boolean(state.interactive);

  const ctl = (cls, attrs, label) => (interactive
    ? `<button type="button" class="${cls}" ${attrs}>${label}</button>`
    : `<div class="${cls}" role="presentation">${label}</div>`);

  const navHtml = ART_NAV_ORDER.map((id) => {
    const label = ART_SCREENS[id].label;
    const on = id === sid;
    const badge = id === 'needs-you' ? '<span class="a-cnt">4</span>' : '';
    return ctl(`a-nav-it${on ? ' on' : ''}`, `data-art-nav="${id}" data-fkey="art-nav:${id}"${on ? ' aria-current="page"' : ''}`, `<span>${esc(label)}</span>${badge}`);
  }).join('');

  let listHtml = '';
  let inspHtml = '';
  let modalHtml = '';

  if (sid === 'workbench') {
    const flt = sub === 'wb:open' || sub === 'wb:done' ? sub : 'wb:all';
    const visible = ART_WB_ROWS.filter((r) => flt === 'wb:all' || (flt === 'wb:open' ? r.state === 'open' : r.state === 'done'));
    const cur = visible[Math.min(sel, Math.max(0, visible.length - 1))] || ART_WB_ROWS[0];
    const bar = [['wb:all', 'All (12)'], ['wb:open', 'Open (4)'], ['wb:done', 'Done (8)']]
      .map(([v, l]) => ctl(`a-chip${flt === v ? ' on' : ''}`, `data-art-toggle="${v}" data-fkey="art-tog:${v}" aria-pressed="${flt === v}"`, esc(l))).join('');
    const rows = visible.map((r, i) => {
      const isOn = r.id === cur.id;
      return ctl(`a-row${isOn ? ' on' : ''}`, `data-art-row="${i}" data-fkey="art-row:${i}" aria-pressed="${isOn}"`, `<span>${esc(r.title)} · ${esc(r.stage)}</span>`);
    }).join('');
    listHtml = `<div class="a-bar">${bar}</div><div class="a-list-scroll"><div class="a-list-inner" style="transform:translateY(${-scrollY}px)">${rows}</div></div>`;
    inspHtml = `<b>${esc(cur.title)}</b>
      <div class="a-meta">${esc(cur.stage)} · ${esc(cur.lane)}</div>
      <p class="a-copy">${esc(cur.summary)}</p>
      <div class="a-insp-acts">${ctl(`a-btn${sub === 'wb:detail' ? ' on' : ''}`, `data-art-toggle="${sub === 'wb:detail' ? 'wb:all' : 'wb:detail'}" data-fkey="art-tog:wb:detail"`, sub === 'wb:detail' ? 'Hide ledger note' : 'Inspect ledger')}</div>
      ${sub === 'wb:detail' ? `<div class="a-card"><b>Recorded ledger</b><span>.dude/ideas/${esc(cur.id)}-….md</span></div>` : '<i style="width:88%"></i><i style="width:68%"></i><i style="width:76%"></i>'}`;
  } else if (sid === 'needs-you') {
    const flt = sub === 'ny:blocking' || sub === 'ny:advisory' ? sub : 'ny:all';
    const visible = ART_NY_ROWS.filter((r) => flt === 'ny:all' || (flt === 'ny:blocking' ? r.blocking : !r.blocking));
    const cur = visible[Math.min(sel, Math.max(0, visible.length - 1))] || ART_NY_ROWS[0];
    const bar = [['ny:all', 'All (4)'], ['ny:blocking', 'Blocking (3)'], ['ny:advisory', 'Advisory (1)']]
      .map(([v, l]) => ctl(`a-chip${flt === v ? ' on' : ''}`, `data-art-toggle="${v}" data-fkey="art-tog:${v}" aria-pressed="${flt === v}"`, esc(l))).join('');
    const rows = visible.map((r, i) => {
      const isOn = r.id === cur.id;
      return ctl(`a-row${isOn ? ' on' : ''}`, `data-art-row="${i}" data-fkey="art-row:${i}" aria-pressed="${isOn}"`, `<b>${esc(r.cls)} · ${esc(r.scope)}</b><small>${esc(r.title)}</small>`);
    }).join('');
    listHtml = `<div class="a-bar">${bar}</div><div class="a-list-scroll"><div class="a-list-inner">${rows}</div></div>`;
    inspHtml = `<b>${esc(cur.title)}</b>
      <div class="a-meta">${esc(cur.cls)} · ${cur.blocking ? 'Blocking' : 'Advisory'} · Feature ${esc(cur.scope)}</div>
      <p class="a-copy">${esc(cur.body)}</p>
      <div class="a-choices">${cur.choices.map((c) => `<span class="a-choice">${esc(c)}</span>`).join('')}</div>
      <div class="a-insp-acts">${ctl('a-btn', 'data-art-toggle="ny:modal" data-fkey="art-tog:ny:modal"', 'Preview response modal')}</div>`;
    if (sub === 'ny:modal') {
      modalHtml = `<div class="a-modal-back"><div class="a-modal"><b>Respond to ${esc(cur.cls)}</b><p class="a-copy">${esc(cur.title)}</p><div class="a-choices">${cur.choices.map((c) => `<span class="a-choice">${esc(c)}</span>`).join('')}</div><div class="a-insp-acts">${ctl('a-btn on', 'data-art-toggle="ny:close" data-fkey="art-tog:ny:close"', 'Close preview modal')}</div></div></div>`;
    }
  } else if (sid === 'new-idea') {
    const tKey = ART_NI_TEMPLATES[sub] ? sub : 'ni:email';
    const tpl = ART_NI_TEMPLATES[tKey];
    const modeIdx = sel === 1 ? 1 : 0;
    const bar = Object.entries(ART_NI_TEMPLATES)
      .map(([v, t]) => ctl(`a-chip${tKey === v ? ' on' : ''}`, `data-art-toggle="${v}" data-fkey="art-tog:${v}" aria-pressed="${tKey === v}"`, esc(t.label))).join('');
    const modes = ['Brainstorm with Dude', 'Save for later']
      .map((m, i) => ctl(`a-row${modeIdx === i ? ' on' : ''}`, `data-art-row="${i}" data-fkey="art-row:${i}" aria-pressed="${modeIdx === i}"`, `<span>${esc(m)}</span>`)).join('');
    listHtml = `<div class="a-bar">${bar}</div><div class="a-card"><b>Draft idea</b><p class="a-copy">${esc(tpl.body)}</p></div><div class="a-list-inner">${modes}</div>`;
    inspHtml = `<b>Capture preview</b>
      <div class="a-meta">Mode: ${modeIdx === 0 ? 'Brainstorm with Dude' : 'Save for later'}</div>
      <div class="a-card"><b>Target ledger</b><span>${esc(tpl.file)}</span></div>
      <p class="a-copy">Dude records the idea text first and asks clarifying questions before creating a spec.</p>`;
  } else if (sid === 'team') {
    const grp = ['tm:coding', 'tm:design', 'tm:writing'].includes(sub) ? sub.slice(3) : 'all';
    const visible = ART_TEAM_ROWS.filter((a) => grp === 'all' || a.group === grp);
    const cur = visible[Math.min(sel, Math.max(0, visible.length - 1))] || ART_TEAM_ROWS[0];
    const bar = [['tm:all', 'All (19)'], ['tm:coding', 'Coding'], ['tm:design', 'Design'], ['tm:writing', 'Writing']]
      .map(([v, l]) => ctl(`a-chip${(grp === 'all' ? 'tm:all' : `tm:${grp}`) === v ? ' on' : ''}`, `data-art-toggle="${v}" data-fkey="art-tog:${v}" aria-pressed="${(grp === 'all' ? 'tm:all' : `tm:${grp}`) === v}"`, esc(l))).join('');
    const rows = visible.map((a, i) => {
      const isOn = a.name === cur.name;
      return ctl(`a-row${isOn ? ' on' : ''}`, `data-art-row="${i}" data-fkey="art-row:${i}" aria-pressed="${isOn}"`, `<b>${esc(a.name)}</b><small>${esc(a.role)} · ${esc(a.pack)}</small>`);
    }).join('');
    listHtml = `<div class="a-bar">${bar}</div><div class="a-list-scroll"><div class="a-list-inner">${rows}</div></div>`;
    inspHtml = `<b>${esc(cur.name)}</b>
      <div class="a-meta">${esc(cur.role)} · ${esc(cur.pack)} pack</div>
      <p class="a-copy">${esc(cur.desc)}</p>
      <div class="a-card"><b>Installed files</b><span>.github/agents/dude-pack-${esc(cur.pack)}-${esc(cur.name.toLowerCase().replace(/\s+/g, '-'))}.agent.md</span></div>`;
  } else {
    const tab = sub === 'st:sources' ? 'st:sources' : 'st:appearance';
    const cur = ART_ST_THEMES[Math.min(sel, ART_ST_THEMES.length - 1)] || ART_ST_THEMES[0];
    const bar = [['st:appearance', 'Appearance'], ['st:sources', 'Pack sources']]
      .map(([v, l]) => ctl(`a-chip${tab === v ? ' on' : ''}`, `data-art-toggle="${v}" data-fkey="art-tog:${v}" aria-pressed="${tab === v}"`, esc(l))).join('');
    const rows = tab === 'st:sources'
      ? [
        { name: 'Official Dude catalog', meta: '20 packs · synced Dec 8' },
        { name: 'Local workspace profile', meta: '.dude/metadata/profile.md · 11 installed' },
      ].map((s, i) => ctl(`a-row${sel === i ? ' on' : ''}`, `data-art-row="${i}" data-fkey="art-row:${i}" aria-pressed="${sel === i}"`, `<b>${esc(s.name)}</b><small>${esc(s.meta)}</small>`)).join('')
      : ART_ST_THEMES.map((t, i) => ctl(`a-row${sel === i ? ' on' : ''}`, `data-art-row="${i}" data-fkey="art-row:${i}" aria-pressed="${sel === i}"`, `<b>${esc(t.name)}</b><small>${esc(t.desc)}</small>`)).join('');
    listHtml = `<div class="a-bar">${bar}</div><div class="a-list-scroll"><div class="a-list-inner">${rows}</div></div>`;
    inspHtml = `<b>${tab === 'st:sources' ? 'Pack source details' : esc(cur.name)}</b>
      <div class="a-meta">${tab === 'st:sources' ? 'Read-only preview' : 'Live swatch preview'}</div>
      <div class="a-swatch" style="background:${cur.bg};color:${cur.fg};border-color:${cur.acc}"><b>${esc(cur.name)}</b><span>${esc(cur.desc)}</span></div>
      <div class="a-insp-acts">${ctl('a-btn', 'data-art-toggle="st:modal" data-fkey="art-tog:st:modal"', 'Open reset preview modal')}</div>`;
    if (sub === 'st:modal') {
      modalHtml = `<div class="a-modal-back"><div class="a-modal"><b>Reset appearance defaults?</b><p class="a-copy">Restores theme, polarity, and text size to the workspace default.</p><div class="a-insp-acts">${ctl('a-btn on', 'data-art-toggle="st:close" data-fkey="art-tog:st:close"', 'Close preview modal')}</div></div></div>`;
    }
  }

  return `<div class="art${interactive ? ' is-live' : ' is-frozen'}"${interactive ? '' : ' aria-hidden="true" inert'} data-art-screen="${sid}">
    <div class="a-top" data-el="top">dude · ${esc(ART_SCREENS[sid].label)}<span style="margin-left:auto;font-weight:400">Refresh</span></div>
    <div class="a-nav" data-el="nav">${navHtml}</div>
    <div class="a-list" data-el="rows">${listHtml}</div>
    <div class="a-insp" data-el="insp">${inspHtml}</div>
    ${modalHtml}
  </div>`;
}

function rvShapeSvg(a, selCls = '') {
  if (a.tool === 'box') return `<rect class="${a.target ? 'tgt' : 'shape'}${selCls}" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}"/>`;
  if (a.tool === 'circle') return `<ellipse class="shape${selCls}" cx="${a.x + a.w / 2}" cy="${a.y + a.h / 2}" rx="${Math.max(2, a.w / 2)}" ry="${Math.max(2, a.h / 2)}"/>`;
  if (a.tool === 'highlight') return `<rect class="hl${selCls}" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" rx="3"/>`;
  if (a.tool === 'line' || a.tool === 'arrow') {
    const x1 = a.flipX ? a.x + a.w : a.x, y1 = a.flipY ? a.y + a.h : a.y;
    const x2 = a.flipX ? a.x : a.x + a.w, y2 = a.flipY ? a.y : a.y + a.h;
    return `<line class="shape${selCls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${a.tool === 'arrow' ? ' marker-end="url(#rv-arrowhead)"' : ''}/>`;
  }
  return '';
}

/* Floating toolbar geometry & clamping (mirrors review.jsx toolsLimits/clampToolsOffset) */
function rvToolsLimits(palette, band) {
  if (!palette || !band) return null;
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = palette;
  const rw = band.clientWidth, rh = band.clientHeight;
  if (!offsetWidth || !offsetHeight || !rw || !rh) return null;
  return {
    minX: Math.ceil(Math.min(-offsetLeft + 4, 0)),
    maxX: Math.floor(Math.max(rw - offsetLeft - offsetWidth - 4, 0)),
    minY: Math.ceil(Math.min(-offsetTop + 4, 0)),
    maxY: Math.floor(Math.max(rh - offsetTop - offsetHeight - 4, 0)),
  };
}
function rvClampTools(offset, limits) {
  if (!limits) return { x: Math.round(offset.x), y: Math.round(offset.y), limits: null };
  return {
    x: Math.min(Math.max(Math.round(offset.x), limits.minX), limits.maxX),
    y: Math.min(Math.max(Math.round(offset.y), limits.minY), limits.maxY),
    limits,
  };
}
function rvDescribeSpot({ x, y, limits }) {
  const dist = [];
  if (x) dist.push(`${Math.abs(x)} px ${x > 0 ? 'right' : 'left'}`);
  if (y) dist.push(`${Math.abs(y)} px ${y > 0 ? 'down' : 'up'}`);
  const edges = [];
  if (limits) {
    if (y === limits.minY) edges.push('top');
    if (x === limits.maxX) edges.push('right');
    if (y === limits.maxY) edges.push('bottom');
    if (x === limits.minX) edges.push('left');
  }
  const spot = dist.length ? `Tools ${dist.join(' and ')} from the default spot.` : RV_TOOLS_HOME_SPOT;
  return edges.length ? `${spot} At the ${edges.join(' and ')} edge${edges.length > 1 ? 's' : ''}.` : spot;
}
function rvPaintTools(next) {
  const palette = $('[data-review-tools]');
  if (!palette) return;
  palette.style.transform = `translate(${next.x}px, ${next.y}px)`;
  palette.dataset.reviewToolsOffset = `${next.x},${next.y}`;
}
function rvCommitTools(desired, doAnnounce = true) {
  const R = S.rv; if (!R) return;
  const palette = $('[data-review-tools]'), band = $('#rvband');
  const clamped = rvClampTools(desired, rvToolsLimits(palette, band));
  R.toolsOffset = { x: clamped.x, y: clamped.y };
  R.toolsSpot = rvDescribeSpot(clamped);
  rvPaintTools(R.toolsOffset);
  const spotEl = $('[data-review-tools-spot]');
  if (spotEl) spotEl.textContent = R.toolsSpot;
  if (doAnnounce) announce(R.toolsSpot);
}
function rvParkCorner(cx, cy) {
  const palette = $('[data-review-tools]'), band = $('#rvband');
  const lim = rvToolsLimits(palette, band);
  if (lim) rvCommitTools({ x: lim[cx], y: lim[cy] });
}
function rvClampToolsAfterRender() {
  const R = S.rv; if (!S.review || !R) return;
  const palette = $('[data-review-tools]'), band = $('#rvband');
  const lim = rvToolsLimits(palette, band);
  if (!lim) return;
  const clamped = rvClampTools(R.toolsOffset, lim);
  if (clamped.x !== R.toolsOffset.x || clamped.y !== R.toolsOffset.y) {
    R.toolsOffset = { x: clamped.x, y: clamped.y };
    R.toolsSpot = rvDescribeSpot(clamped);
  }
  rvPaintTools(R.toolsOffset);
}

function rvPopoverHtml(R, q, sentDone, actionable) {
  if (R.pop === 'source') {
    return `<div class="rv-pop-dismiss" data-act="rv-pop-close" aria-hidden="true"></div>
      <div class="rvpop rvpop-source" role="dialog" aria-label="Source" data-for="rv-source" data-trap>
        <div class="rvpop-h"><b>Source</b><button type="button" class="ib" data-act="rv-pop-close" data-fkey="rv-src-x" aria-label="Close source">${ic('close')}</button></div>
        <dl class="kv">
          <dt>Request scope</dt><dd>089 Dude Canvas Redesign · feature</dd>
          <dt>Request</dt><dd><code>${esc(q.ref)}</code> · Revision: <code>${esc(q.rev)}</code></dd>
          <dt>Reviewed source</dt><dd><code>${esc(q.artifact.path)}</code><br><span class="hint">Revision ${esc(q.artifact.revision)} · ${esc(q.source.revision)}</span></dd>
        </dl>
      </div>`;
  }
  if (R.pop === 'notes') {
    const canDraw = actionable && R.mode === 'pause';
    const canCenter = canDraw && RV_DRAW_TOOLS.includes(R.tool);
    return `<div class="rv-pop-dismiss" data-act="rv-pop-close" aria-hidden="true"></div>
      <div class="rvpop rvpop-notes" role="dialog" aria-label="Notes and more" data-for="rv-more" data-trap>
        <div class="rvpop-h"><b>Notes and more</b><button type="button" class="ib" data-act="rv-pop-close" data-fkey="rv-notes-x" aria-label="Close notes and more">${ic('close')}</button></div>
        <div class="rvpop-body">
          <div class="rv-picker">
            <div class="field rv-picker-field">
              <label class="lab" for="rv-tg">Choose an element</label>
              <select class="input" id="rv-tg" data-bind="rv-target-pick" data-fkey="rv-tg"${canDraw ? '' : ' disabled'}>
                <option value="">Choose an element</option>
                ${ART_EL.map(([id, l]) => `<option value="${id}"${R.targetEl === id ? ' selected' : ''}>${l}</option>`).join('')}
              </select>
            </div>
            <button type="button" class="btn" data-act="rv-add-target" data-fkey="rv-add-el"${canDraw && R.targetEl ? '' : ' aria-disabled="true"'}>${ic('comment')}Add comment</button>
          </div>
          <div class="rv-more-btns">
            <button type="button" class="btn" data-act="rv-add-center" data-fkey="rv-add-center"${canCenter ? '' : ' aria-disabled="true"'}>Add at center</button>
            <button type="button" class="btn" data-act="rv-scroll" data-v="up" data-fkey="rv-scroll-up"${R.scrollY > 0 ? '' : ' aria-disabled="true"'}>Scroll mock up</button>
            <button type="button" class="btn" data-act="rv-scroll" data-v="down" data-fkey="rv-scroll-down"${R.scrollY < ART_SCROLL_MAX ? '' : ' aria-disabled="true"'}>Scroll mock down</button>
            <button type="button" class="btn" data-act="rv-zoom" data-fkey="rv-zoom">${ic('zoom')}${R.actual ? 'Fit to window' : 'Actual size'}</button>
          </div>
          <p class="hint rv-keys">P play/pause · V select · C comment · B box · O circle · A arrow · L line · H highlight · Ctrl/⌘ Z undo</p>
          <p class="hint">Drag the Move tools grip, click it for a corner, or focus it and use arrow keys. Double-click an annotation to open Comments.</p>
          <div class="field">
            <label class="lab" for="rv-notes">Overall review notes</label>
            <textarea class="input" id="rv-notes" rows="3" data-bind="rv-notes" data-fkey="rv-notes" placeholder="Notes that apply to the whole review"${actionable ? '' : ' disabled'}>${esc(R.notes)}</textarea>
          </div>
          ${sentDone ? `<div class="note">${ic('lock')}<span><b>Sealed feedback evidence.</b> Sending feedback did not approve the design. <button type="button" class="link" data-act="rv-view-sealed" data-fkey="rv-view-sealed">View sealed feedback</button></span></div>` : ''}
        </div>
      </div>`;
  }
  return '';
}

function rvToolsMenuHtml() {
  return `<div class="rv-tools-dismiss" data-act="rv-pop-close" aria-hidden="true"></div>
    <div class="menu rv-tools-menu" role="menu" aria-label="Tool positions" data-review-tools-menu data-for="rv-grip">
      ${RV_CORNERS.map(([l, x, y], idx) => `<button type="button" class="mi" role="menuitem" data-act="rv-corner" data-cx="${x}" data-cy="${y}" data-fkey="rv-corner:${idx}" tabindex="-1">${esc(l)}</button>`).join('')}
      <div class="msep" role="separator"></div>
      <button type="button" class="mi" role="menuitem" data-act="rv-tools-reset" data-fkey="rv-corner:reset" tabindex="-1">Reset to default spot</button>
    </div>`;
}

function rvDrawerHtml(R, actionable) {
  const curSnap = rvActiveSnap(R);
  const a = R.mode === 'pause' && curSnap ? curSnap.anns[R.sel] : null;
  const total = rvTotalAnns(R);
  const groups = R.snapshots.map((s, si) => {
    const isCurSnap = R.mode === 'pause' && R.activeSnap === si;
    const rows = s.anns.length
      ? `<ul class="alist" aria-label="${esc(`Annotations on Snapshot ${si + 1} ${s.label}`)}">${s.anns.map((x, j) => {
        const isSel = isCurSnap && j === R.sel;
        return `<li><button type="button" data-act="rv-sel" data-si="${si}" data-i="${j}" data-fkey="al:${si}:${j}"${isSel ? ' aria-current="true"' : ''}><b>${j + 1}. ${esc(RV_TOOL_LABEL[x.tool] || x.tool)}${x.target ? ` · ${esc(x.target)}` : ''}</b><span>${esc(x.comment || 'No comment yet')}</span></button></li>`;
      }).join('')}</ul>`
      : '<p class="hint rv-dg-empty">No annotations on this snapshot yet.</p>';
    return `<section class="rv-dg" data-snap-group="${si}">
      <div class="rv-dg-head">
        <button type="button" class="rv-dg-pick${isCurSnap ? ' is-cur' : ''}" data-act="rv-snap-select" data-si="${si}" data-fkey="rv-dg:${si}" aria-pressed="${isCurSnap}">Snapshot ${si + 1} · ${esc(s.label)} (${s.anns.length})</button>
      </div>
      ${rows}
    </section>`;
  }).join('');

  return `<div class="rv-drawer-scrim" data-act="rv-side-close" aria-hidden="true"></div>
    <aside class="rv-drawer" role="dialog" aria-modal="false" aria-labelledby="rvside-h" data-review-drawer>
      <div class="rhead"><h2 id="rvside-h">Comments and geometry</h2><button type="button" class="ib" data-act="rv-side-close" data-fkey="rv-side-x" aria-label="Close comments">${ic('close')}</button></div>
      <div class="rbody">
        <p class="hint">Select any annotation to open its snapshot and edit comments or coordinates. Comments stay as you type; sending is separate.</p>
        ${R.snapshots.length ? `<div class="rv-dg-list">${groups}</div>` : '<p class="hint">No snapshots yet. Pause the mockup, pick a drawing tool or Comment, and mark the screen.</p>'}
        ${a ? `<div class="rv-editor">
          <div class="rv-ed-head"><b>Snapshot ${R.activeSnap + 1} · ${esc(curSnap.label)}</b>${actionable ? '<span class="pill">Not sent</span>' : ''}</div>
          <div class="field"><label class="lab" for="rv-c">Comment on ${R.sel + 1}</label><textarea class="input" id="rv-c" rows="3" data-bind="rv-comment" data-fkey="rv-c"${actionable ? '' : ' disabled'}>${esc(a.comment)}</textarea></div>
          <div class="geo">${(a.tool === 'comment' ? ['x', 'y'] : ['x', 'y', 'w', 'h']).map((f) => `<label>${{ x: 'X', y: 'Y', w: 'W', h: 'H' }[f]}<input class="input" type="number" min="0" step="4" value="${a[f]}" data-bind="rv-geo" data-f="${f}" data-fkey="rv-${f}"${actionable ? '' : ' disabled'}></label>`).join('')}</div>
          <div class="row-actions" style="margin-top:4px"><button type="button" class="btn" data-act="rv-delete" data-fkey="rv-del"${actionable ? '' : ' aria-disabled="true"'}>${ic('trash')}Delete ${R.sel + 1}</button></div>
        </div>` : (total > 0 ? '<p class="hint">Select an annotation above to pause on its snapshot and edit comments or geometry.</p>' : '')}
        ${R.pop !== 'notes' ? `<div class="rv-editor">
          <div class="field"><label class="lab" for="rv-drawer-notes">Overall review notes</label><textarea class="input" id="rv-drawer-notes" rows="2" data-bind="rv-notes" data-fkey="rv-drawer-notes" placeholder="Notes that apply to the whole review"${actionable ? '' : ' disabled'}>${esc(R.notes)}</textarea></div>
        </div>` : ''}
      </div>
      <div class="rv-drawer-foot">
        <button type="button" class="btn primary" data-act="rv-side-close" data-fkey="rv-comments-done">Done</button>
        <span class="hint">${plural(total, 'annotation')} across ${plural(R.snapshots.length, 'snapshot')}.</span>
      </div>
    </aside>`;
}

function reviewHtml() {
  const R = S.rv, k = rvScale(), q = reqById('preview'), st = rqs('preview');
  const narrow = CW < 560, live = connected();
  const isPlaying = R.mode === 'play';
  const isPaused = !isPlaying;
  const curSnap = rvActiveSnap(R);
  const anns = isPaused && curSnap ? curSnap.anns : [];
  const totalAnns = rvTotalAnns(R);
  const annotatedSnaps = rvAnnotatedSnaps(R);
  const annotatedCount = annotatedSnaps.length;

  const sentDone = st.outcome === 'accepted' || Boolean(S.rvSent);
  const actionable = live && !sentDone && !R.phase && !R.unc && !S.designApproved;
  const canDraw = actionable && isPaused && Boolean(curSnap);

  const uncWhy = "Delivery couldn't be confirmed. Canvas won't resend; ask Dude in chat.";
  const sendWhy = !live ? "Reconnecting to your Dude session. Your markup stays here." : R.unc ? uncWhy : sentDone ? 'Annotations already sent for r4.' : R.phase ? 'Sending…' : totalAnns ? '' : 'Add an annotation first.';
  const apWhy = !live ? 'Reconnecting.' : R.unc ? uncWhy : S.designApproved ? 'You approved revision r4.' : sentDone ? 'You sent feedback on r4; approve the revised revision when it arrives.' : '';
  const badgeText = R.stale ? 'Stale source' : sentDone ? 'Sealed evidence' : S.designApproved ? 'Approved (r4)' : 'Review';
  const badgeTone = R.stale ? 'tone-wait' : sentDone || S.designApproved ? 'tone-done' : '';
  const modeBadgeText = isPlaying ? 'Playing · live mockup' : `Paused · annotating Snapshot ${R.activeSnap + 1}`;
  const sendLabel = narrow
    ? (totalAnns && annotatedCount > 1 ? `Send (${totalAnns})` : 'Send')
    : (annotatedCount > 1 ? `Send annotations (${totalAnns} · ${plural(annotatedCount, 'snapshot')})` : 'Send annotations');

  const artScreen = isPlaying ? R.liveScreen : (curSnap ? curSnap.screen : R.liveScreen);
  const artState = isPlaying
    ? { sel: R.liveSel, sub: R.liveSub, scrollY: R.liveScrollY || 0, interactive: true }
    : { sel: curSnap ? curSnap.sel : 0, sub: curSnap ? curSnap.sub : '', scrollY: curSnap ? (curSnap.scrollY || 0) : 0, interactive: false };

  const shapes = isPaused ? anns.map((a, i) => rvShapeSvg(a, i === R.sel ? ' sel' : '')).join('') : '';
  const hits = isPaused ? anns.map((a, i) => {
    const label = RV_TOOL_LABEL[a.tool] || a.tool;
    if (a.tool === 'comment') {
      return `<button type="button" class="pin${i === R.sel ? ' sel' : ''}" style="left:${Math.round(a.x * k - 12)}px;top:${Math.round(a.y * k - 12)}px" data-act="rv-sel" data-si="${R.activeSnap}" data-i="${i}" data-fkey="ann:${i}" aria-label="${esc(`Annotation ${i + 1}, comment at ${a.x}, ${a.y}${a.comment ? `: ${a.comment}` : ''}. Arrow keys move it.`)}"${i === R.sel ? ' aria-current="true"' : ''}>${i + 1}</button>`;
    }
    const bw = Math.max(24, Math.round(a.w * k)), bh = Math.max(24, Math.round(a.h * k));
    const bx = Math.round(a.x * k - (bw - a.w * k) / 2), by = Math.round(a.y * k - (bh - a.h * k) / 2);
    return `<button type="button" class="boxhit" style="left:${bx}px;top:${by}px;width:${bw}px;height:${bh}px" data-act="rv-sel" data-si="${R.activeSnap}" data-i="${i}" data-fkey="ann:${i}" aria-label="${esc(`Annotation ${i + 1}, ${label.toLowerCase()}${a.target ? ` on ${a.target}` : ''} at ${a.x}, ${a.y}, ${a.w} by ${a.h}${a.comment ? `: ${a.comment}` : ''}. Arrow keys move it; Shift with arrows resizes it.`)}"${i === R.sel ? ' aria-current="true"' : ''}></button>${i === R.sel ? ['nw', 'ne', 'sw', 'se'].map((h) => `<div class="hnd ${h}" data-h="${h}" data-i="${i}" aria-hidden="true" style="left:${Math.round((h.includes('w') ? a.x : a.x + a.w) * k - 12)}px;top:${Math.round((h.includes('n') ? a.y : a.y + a.h) * k - 12)}px"></div>`).join('') : ''}<span class="pin" aria-hidden="true" style="pointer-events:none;left:${Math.round(a.x * k - 10)}px;top:${Math.round(a.y * k - 10)}px;width:20px;height:20px;font-size:11px">${i + 1}</span>`;
  }).join('') : '';

  const modeBtnAria = isPlaying ? 'Pause to annotate (P)' : 'Play to interact with mockup (P)';
  const modeBtnTip = isPlaying ? 'Pause to annotate (P)' : 'Resume live mockup to explore other screens';

  const floatTools = `<div class="rv-float-tools ${R.toolsVertical ? 'is-vert' : 'is-horiz'}" data-review-tools data-review-tools-offset="${R.toolsOffset.x},${R.toolsOffset.y}" style="transform:translate(${R.toolsOffset.x}px, ${R.toolsOffset.y}px)">
    <button type="button" class="ib rv-grip ${R.toolsVertical ? 'is-vert' : 'is-horiz'}" data-review-tools-grip data-act="rv-grip-click" data-fkey="rv-grip" aria-label="Move tools" aria-haspopup="menu" aria-expanded="${R.pop === 'toolsMenu'}" data-tip="Move tools: drag, click for corners, or use arrow keys">${ic(R.toolsVertical ? 'grip-h' : 'grip-v')}</button>
    <button type="button" class="ib rv-tool-btn rv-mode-btn ${isPlaying ? 'is-play' : 'is-pause'}" data-act="rv-mode" data-fkey="rv-mode" aria-pressed="${isPaused}" aria-label="${modeBtnAria}" data-tip="${modeBtnTip}"${R.phase ? ' aria-disabled="true"' : ''}>${ic(isPlaying ? 'pause' : 'play')}</button>
    <span class="tsep" aria-hidden="true"></span>
    <div class="rv-tools-list" role="toolbar" aria-label="Annotation tools" aria-orientation="${R.toolsVertical ? 'vertical' : 'horizontal'}">
      ${RV_TOOLS.map(([t, l, icon, sc]) => `<button type="button" class="ib rv-tool-btn" data-act="rv-tool" data-v="${t}" data-fkey="tool:${t}" aria-pressed="${isPaused && R.tool === t}" aria-label="${l} (${sc})" data-tip="${isPlaying ? 'Pause the mockup to annotate' : `${l} (${sc})`}"${canDraw ? '' : ' aria-disabled="true"'}>${ic(icon)}</button>`).join('')}
      <span class="tsep" aria-hidden="true"></span>
      <button type="button" class="ib rv-tool-btn" data-act="rv-undo" data-fkey="rv-undo" aria-label="Undo annotation" data-tip="${isPlaying ? 'Pause the mockup to annotate' : 'Undo (Ctrl/⌘ Z)'}"${canDraw && R.undo.length ? '' : ' aria-disabled="true"'}>${ic('undo')}</button>
      <button type="button" class="ib rv-tool-btn" data-act="rv-redo" data-fkey="rv-redo" aria-label="Redo annotation" data-tip="${isPlaying ? 'Pause the mockup to annotate' : 'Redo'}"${canDraw && R.redo.length ? '' : ' aria-disabled="true"'}>${ic('redo')}</button>
    </div>
    <button type="button" class="ib rv-tool-btn rv-orient" data-act="rv-orient" data-fkey="rv-orient" aria-label="${R.toolsVertical ? 'Switch tools to horizontal' : 'Switch tools to vertical'}" data-tip="${R.toolsVertical ? 'Switch tools to horizontal' : 'Switch tools to vertical'}">${ic(R.toolsVertical ? 'panel-bottom' : 'panel-left')}</button>
    <span class="vh" role="status" data-review-tools-spot>${esc(R.toolsSpot)}</span>
  </div>`;

  const snapStrip = `<div class="rv-snaps" role="region" aria-label="Collected review snapshots" data-review-snapshots>
    <span class="rv-snaps-label">Snapshots (${R.snapshots.length})</span>
    <div class="rv-snap-list" role="group" aria-label="Snapshot list">
      ${R.snapshots.length ? R.snapshots.map((s, idx) => {
        const active = isPaused && R.activeSnap === idx;
        return `<span class="rv-snap-item${active ? ' is-active' : ''}">
          <button type="button" class="rv-snap-pill" data-act="rv-snap-select" data-si="${idx}" data-fkey="rv-snap:${idx}" aria-pressed="${active}">${idx + 1}. ${esc(s.label)} · ${s.anns.length}</button>
          ${actionable ? `<button type="button" class="rv-snap-del" data-act="rv-snap-del" data-si="${idx}" data-fkey="rv-snap-del:${idx}" aria-label="${esc(`Remove Snapshot ${idx + 1} (${s.label})`)}">${ic('close')}</button>` : ''}
        </span>`;
      }).join('') : '<span class="hint">No snapshots collected yet.</span>'}
    </div>
    ${isPlaying
      ? `<button type="button" class="btn rv-snap-capture" data-act="rv-mode" data-fkey="rv-snap-capture"${R.phase ? ' aria-disabled="true"' : ''}>${ic('pause')}<span>Pause &amp; capture this screen</span></button>`
      : `<button type="button" class="btn quiet rv-snap-capture" data-act="rv-mode" data-fkey="rv-snap-play"${R.phase ? ' aria-disabled="true"' : ''}>${ic('play')}<span>Play live mockup</span></button>`}
  </div>`;

  const uncScope = annotatedCount > 1
    ? `${plural(totalAnns, 'annotation')} across ${plural(annotatedCount, 'snapshot')} (${annotatedSnaps.map((s) => s.label).join(', ')})`
    : plural(totalAnns, 'annotation');
  const sentSummary = S.rvSentSnapCount > 1
    ? `<b>Sent and accepted:</b> ${plural(S.rvSent, 'annotation')} across ${plural(S.rvSentSnapCount, 'snapshot')} (${esc(S.rvSentSnapNames)}) on r4. Approval is separate.`
    : `<b>Sent and accepted.</b> Dude recognized ${S.rvSent || totalAnns} annotations on r4. Approval is separate.`;

  const status = R.unc ? `<b>Delivery uncertain.</b> Canvas couldn't confirm Dude received ${R.unc === 'approval' ? 'your approval of r4' : `your ${esc(uncScope)}${R.notes ? ' and overall notes' : ''}`}. It will not resend. Your markup stays here; ask Dude in chat whether it arrived.`
    : R.phase === 'sending' ? 'Sending annotations…'
    : sentDone ? sentSummary
    : S.designApproved ? '<b>Approved (r4).</b> You approved exactly revision r4.'
    : `${plural(totalAnns, 'annotation')}${R.snapshots.length > 1 ? ` across ${plural(R.snapshots.length, 'snapshot')}` : ''} · ${R.saved ? `markup${R.savedNotes ? ' and overall notes' : ''} saved ${esc(R.saved)}` : 'not saved yet'}`;

  return `<section class="rv" aria-label="Review workspace" data-review-workspace data-review-mode="${R.mode}">
    <header class="rvbar">
      <button type="button" class="btn quiet" data-act="rv-back" data-fkey="rv-back">${ic('back')}<span>Back</span></button>
      <div class="rvt">
        <div class="rv-eyebrow-row">
          <span class="rv-eyebrow">Reviewing · 089 Dude Canvas Redesign</span>
          <span class="tag rv-split-tag">Play / Pause &amp; multi-snapshot · separate future feature</span>
        </div>
        <h1 class="rv-prompt" id="rv-title" tabindex="-1" data-fkey="rv-title">${esc(q.prompt)}</h1>
      </div>
      <span class="pill rv-mode-badge ${isPlaying ? 'is-play' : 'is-pause'}" data-review-mode-badge>${esc(modeBadgeText)}</span>
      <span class="pill rv-badge ${badgeTone}">${esc(badgeText)}</span>
      <button type="button" class="btn quiet" data-act="rv-pop" data-v="source" data-fkey="rv-source" aria-haspopup="dialog" aria-expanded="${R.pop === 'source'}">${ic('doc')}<span>Source</span></button>
    </header>
    <div class="rv-actions" role="toolbar" aria-label="Review actions">
      <button type="button" class="btn" data-act="rv-save" data-fkey="rv-save"${actionable ? '' : ' aria-disabled="true"'}>${ic('save')}<span>Save markup</span></button>
      <button type="button" class="btn" data-act="rv-side" data-fkey="rv-comments" aria-expanded="${R.side}">${ic('comment')}<span>Comments (${totalAnns})</span></button>
      <button type="button" class="btn" data-act="rv-pop" data-v="notes" data-fkey="rv-more" aria-haspopup="dialog" aria-expanded="${R.pop === 'notes'}">${ic('note')}<span>Notes and more</span></button>
      <span class="sp"></span>
      <button type="button" class="btn primary" data-act="rv-send" data-fkey="rv-send"${sendWhy ? ' aria-disabled="true" aria-describedby="rv-send-h"' : ''}>${ic('send')}<span>${esc(sendLabel)}</span></button>
      <span class="rv-act-sep" aria-hidden="true"></span>
      <button type="button" class="btn" data-act="rv-approve" data-fkey="rv-approve"${apWhy ? ' aria-disabled="true" aria-describedby="rv-ap-h"' : ''}>${ic('approve')}<span>${narrow ? 'Approve r4' : 'Approve revision r4'}</span></button>
      <span class="vh" id="rv-send-h">${esc(sendWhy)}</span><span class="vh" id="rv-ap-h">${esc(apWhy)}</span>
    </div>
    ${snapStrip}
    <div class="rv-canvas-band" id="rvband">
      <div class="rvstage" id="rvstage" data-scroll="rvstage" tabindex="0" role="region" aria-label="${esc(isPlaying ? `Live mockup: round 4 ${ART_SCREENS[artScreen].label}, revision r4` : `Paused Snapshot ${R.activeSnap + 1}: ${curSnap ? curSnap.label : 'Workbench'}, revision r4, with your annotations`)}">
        <div class="artwrap ${isPlaying ? 'is-play' : 'is-pause'}${isPaused && R.tool !== 'select' ? ' draw' : ''}" id="artwrap" style="width:${Math.round(ART_W * k)}px;height:${Math.round(ART_H * k)}px">
          <div class="artscale" style="transform:scale(${k});width:${ART_W}px;height:${ART_H}px">${artHtml(artScreen, artState)}</div>
          ${isPaused ? `<svg class="annsvg" viewBox="0 0 ${ART_W} ${ART_H}" preserveAspectRatio="none" aria-hidden="true">
            <defs><marker id="rv-arrowhead" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="rv-mk"/></marker></defs>
            ${shapes}
          </svg>
          ${hits}` : ''}
        </div>
      </div>
      ${floatTools}
      ${R.pop === 'toolsMenu' ? rvToolsMenuHtml() : ''}
      ${R.side ? rvDrawerHtml(R, actionable) : ''}
    </div>
    <div class="rvstatus${R.unc ? ' unc' : ''}" role="status">
      <span class="rvstatus-msg">${ic(R.unc ? 'warn' : 'info')}<span>${status}</span></span>
      <button type="button" class="btn quiet rv-restore-btn" data-act="rv-restore" data-fkey="rv-restore"${R.savedSnaps && actionable ? '' : ' aria-disabled="true"'}>${ic('restore')}<span>Restore recorded view</span></button>
    </div>
    ${rvPopoverHtml(R, q, sentDone, actionable)}
  </section>`;
}

DIALOGS.approve = () => ({
  title: 'Approve exactly revision r4?',
  body: `<p>You approve <code>.dude/specs/089-dude-canvas-redesign/design/dude-canvas-r4.html</code> at revision <b>r4</b>. A later change needs its own approval.</p><p class="hint">This sends a separate approval response. It does not send your annotations.</p>`,
  foot: `<button type="button" class="btn" data-act="dlg-close" data-fkey="ap-cancel">Cancel</button><button type="button" class="btn primary" data-act="rv-approve-go" data-fkey="ap-go">${ic('approve')}Approve r4</button>`,
});

function artPoint(e) {
  const w = $('#artwrap').getBoundingClientRect(), k = rvScale();
  return { x: Math.max(0, Math.min(ART_W, Math.round((e.clientX - w.left) / k))), y: Math.max(0, Math.min(ART_H, Math.round((e.clientY - w.top) / k))) };
}

let TOOLS_DRAG = null;
function rvPointerDown(e) {
  const R = S.rv; if (!R || e.button !== 0) return;
  const grip = e.target.closest('[data-review-tools-grip]');
  if (grip) {
    const palette = $('[data-review-tools]'), band = $('#rvband');
    if (palette && band) {
      TOOLS_DRAG = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, origin: { ...R.toolsOffset }, desired: { ...R.toolsOffset }, limits: rvToolsLimits(palette, band), moved: false };
      if (grip.setPointerCapture) { try { grip.setPointerCapture(e.pointerId); } catch { /* synthetic */ } }
    }
    return;
  }
  if (R.mode !== 'pause' || !rvActionable(R)) return;
  const curSnap = rvActiveSnap(R); if (!curSnap) return;
  const wrap = e.target.closest('#artwrap'); if (!wrap) return;
  if (R.pop) { R.pop = null; render(); }
  const p = artPoint(e);
  const h = e.target.closest('.hnd');
  if (h) { const i = Number(h.dataset.i); snap(); R.drag = { mode: 'resize', i, h: h.dataset.h, p, o: { ...curSnap.anns[i] } }; e.preventDefault(); return; }
  const hit = e.target.closest('.boxhit, .pin');
  if (hit && (R.tool === 'select' || (R.tool === 'comment' && hit.classList.contains('pin')))) {
    const i = Number(hit.dataset.i); R.sel = i; snap();
    R.drag = { mode: 'move', i, p, o: { ...curSnap.anns[i] }, moved: false };
    e.preventDefault(); render(); return;
  }
  if (R.tool === 'comment') {
    snap(); curSnap.anns.push({ tool: 'comment', x: p.x, y: p.y, comment: '' });
    R.sel = curSnap.anns.length - 1; S.focusKey = `ann:${R.sel}`; render();
    announce(`Comment ${curSnap.anns.length} added`); e.preventDefault(); return;
  }
  if (RV_DRAW_TOOLS.includes(R.tool)) {
    snap();
    curSnap.anns.push({ tool: R.tool, x: p.x, y: p.y, w: 0, h: 0, flipX: false, flipY: false, comment: '' });
    R.sel = curSnap.anns.length - 1;
    R.drag = { mode: 'draw', i: R.sel, p };
    e.preventDefault(); render();
  }
}
function rvPointerMove(e) {
  const R = S.rv; if (!R) return;
  if (TOOLS_DRAG) {
    const dx = e.clientX - TOOLS_DRAG.x, dy = e.clientY - TOOLS_DRAG.y;
    if (!TOOLS_DRAG.moved && Math.hypot(dx, dy) < 3) return;
    if (!TOOLS_DRAG.moved && R.pop === 'toolsMenu') { R.pop = null; render(); }
    TOOLS_DRAG.moved = true;
    TOOLS_DRAG.desired = { x: TOOLS_DRAG.origin.x + dx, y: TOOLS_DRAG.origin.y + dy };
    rvPaintTools(rvClampTools(TOOLS_DRAG.desired, TOOLS_DRAG.limits));
    return;
  }
  if (!R.drag) return;
  const curSnap = rvActiveSnap(R); if (!curSnap) return;
  const d = R.drag, p = artPoint(e), a = curSnap.anns[d.i], dx = p.x - d.p.x, dy = p.y - d.p.y;
  if (!a) return;
  if (d.mode === 'move') {
    a.x = Math.max(0, Math.min(ART_W - (a.w || 0), d.o.x + dx));
    a.y = Math.max(0, Math.min(ART_H - (a.h || 0), d.o.y + dy));
    d.moved = d.moved || Math.abs(dx) + Math.abs(dy) > 2;
  } else if (d.mode === 'draw') {
    a.x = Math.min(d.p.x, p.x); a.y = Math.min(d.p.y, p.y);
    a.w = Math.abs(dx); a.h = Math.abs(dy);
    a.flipX = p.x < d.p.x; a.flipY = p.y < d.p.y;
  } else if (d.mode === 'resize') {
    const o = d.o; let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
    if (d.h.includes('w')) x1 = o.x + dx; if (d.h.includes('e')) x2 = o.x + o.w + dx;
    if (d.h.includes('n')) y1 = o.y + dy; if (d.h.includes('s')) y2 = o.y + o.h + dy;
    a.x = Math.max(0, Math.min(x1, x2)); a.y = Math.max(0, Math.min(y1, y2));
    a.w = Math.max(8, Math.abs(x2 - x1)); a.h = Math.max(8, Math.abs(y2 - y1));
  }
  render();
}
function rvPointerUp() {
  const R = S.rv; if (!R) return;
  if (TOOLS_DRAG) {
    const d = TOOLS_DRAG; TOOLS_DRAG = null;
    if (d.moved) {
      R.toolsDragged = true;
      rvCommitTools(d.desired, true);
    }
    return;
  }
  if (!R.drag) return;
  const curSnap = rvActiveSnap(R);
  const d = R.drag; R.drag = null;
  if (!curSnap) return;
  const a = curSnap.anns[d.i];
  if (!a) return;
  const tooSmall = (a.tool === 'line' || a.tool === 'arrow') ? Math.hypot(a.w, a.h) < 8 : (a.w < 8 || a.h < 8);
  if (d.mode === 'draw' && tooSmall) { curSnap.anns.splice(d.i, 1); curSnap.undo.pop(); R.sel = curSnap.anns.length - 1; render(); return; }
  if (d.mode === 'move' && !d.moved) curSnap.undo.pop();
  if (d.mode === 'draw') { S.focusKey = `ann:${d.i}`; announce(`${RV_TOOL_LABEL[a.tool] || a.tool} ${d.i + 1} added`); }
  if (d.mode === 'resize') announce(`${RV_TOOL_LABEL[a.tool] || a.tool} ${d.i + 1} resized to ${a.w} by ${a.h}`);
  if (d.mode === 'move' && d.moved) announce(`Annotation ${d.i + 1} moved to ${a.x}, ${a.y}`);
  render();
}

function addTarget(id, openComments = true) {
  const R = S.rv; if (!R || R.mode !== 'pause' || !rvActionable(R)) return;
  const curSnap = rvActiveSnap(R); if (!curSnap) return;
  const el = ART_EL.find((x) => x[0] === id); if (!el) return;
  snap();
  curSnap.anns.push({ tool: 'box', x: el[2] + 4, y: el[3] + 4, w: el[4] - 8, h: el[5] - 8, comment: '', target: el[1] });
  R.sel = curSnap.anns.length - 1;
  R.pop = null;
  if (openComments) { R.side = true; S.focusKey = 'rv-c'; } else { S.focusKey = `ann:${R.sel}`; }
  render();
  announce(`Targeted ${el[1]}; annotation ${curSnap.anns.length} added`);
}

function rvAddAtCenter() {
  const R = S.rv; if (!R || R.mode !== 'pause' || !rvActionable(R) || !RV_DRAW_TOOLS.includes(R.tool)) return;
  const curSnap = rvActiveSnap(R); if (!curSnap) return;
  snap();
  const w = 180, h = R.tool === 'line' || R.tool === 'arrow' ? 80 : 100;
  const x = Math.round((ART_W - w) / 2), y = Math.round((ART_H - h) / 2);
  curSnap.anns.push({ tool: R.tool, x, y, w, h, flipX: false, flipY: false, comment: '' });
  R.sel = curSnap.anns.length - 1;
  R.pop = null;
  S.focusKey = `ann:${R.sel}`;
  render();
  announce(`${RV_TOOL_LABEL[R.tool]} ${curSnap.anns.length} added at center`);
}

function rvKey(e) {
  const R = S.rv; if (!R) return false;
  const t = e.target;

  // Move tools grip keyboard controls: Arrow nudges 16px (Shift 48px); Home/Enter/Space resets to default spot
  if (t.closest && t.closest('[data-review-tools-grip]')) {
    const map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const step = map[e.key];
    const reset = ['Home', 'Enter', ' '].includes(e.key);
    if (step || reset) {
      e.stopPropagation();
      const scale = e.shiftKey ? RV_TOOLS_STEP * 3 : RV_TOOLS_STEP;
      if (reset) { R.pop = null; rvCommitTools({ x: 0, y: 0 }); }
      else rvCommitTools({ x: R.toolsOffset.x + step[0] * scale, y: R.toolsOffset.y + step[1] * scale });
      return true;
    }
  }

  // Global Review shortcuts when not typing in a field or dialog
  if (!TEXTUAL(t) && t.tagName !== 'SELECT' && !S.dlg) {
    const lk = e.key.toLowerCase();
    if (!e.ctrlKey && !e.metaKey && !e.altKey && lk === 'p') {
      if (!R.phase) ACT['rv-mode']();
      return true;
    }
    if ((e.ctrlKey || e.metaKey) && lk === 'z') {
      if (R.mode === 'pause' && rvActionable(R)) {
        if (e.shiftKey) ACT['rv-redo'](); else ACT['rv-undo']();
      }
      return true;
    }
    if ((e.ctrlKey || e.metaKey) && lk === 'y') {
      if (R.mode === 'pause' && rvActionable(R)) ACT['rv-redo']();
      return true;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && RV_SHORTCUTS[lk]) {
      if (R.mode !== 'pause') {
        announce('Pause the mockup to annotate');
        return true;
      }
      if (!rvActionable(R)) return true;
      R.tool = RV_SHORTCUTS[lk]; S.focusKey = `tool:${R.tool}`; render();
      announce(`${RV_TOOL_LABEL[R.tool]} tool`);
      return true;
    }
  }

  // Selected annotation keyboard nudge, resize, Enter to comment, Delete (Pause mode only)
  if (R.mode !== 'pause') return false;
  const curSnap = rvActiveSnap(R); if (!curSnap) return false;
  const hit = t.closest && t.closest('.boxhit, .pin'); if (!hit) return false;
  const i = Number(hit.dataset.i), a = curSnap.anns[i]; if (!a) return false;
  if (e.key === 'Enter') { R.sel = i; R.side = true; S.focusKey = 'rv-c'; render(); return true; }
  if (!rvActionable(R)) return false;
  const step = 4, map = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (map[e.key]) {
    snap(); const [dx, dy] = map[e.key];
    if (e.shiftKey && a.tool !== 'comment') { a.w = Math.max(8, a.w + dx); a.h = Math.max(8, a.h + dy); announce(`Size ${a.w} by ${a.h}`); }
    else { a.x = Math.max(0, Math.min(ART_W, a.x + dx)); a.y = Math.max(0, Math.min(ART_H, a.y + dy)); announce(`Position ${a.x}, ${a.y}`); }
    R.sel = i; S.focusKey = `ann:${i}`; render(); return true;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    snap(); curSnap.anns.splice(i, 1); R.sel = Math.min(i, curSnap.anns.length - 1);
    S.focusKey = curSnap.anns.length ? `ann:${R.sel}` : 'rv-title';
    render(); announce(`Annotation ${i + 1} deleted`); return true;
  }
  return false;
}
