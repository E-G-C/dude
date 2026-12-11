/* =====================================================================
   Workbench: Group by (Stage, Epics, Workstreams, Domain & Kind, Lane & Authority)
   and views (List tree grid, Board, Map). Plus the empty-repository welcome.
   ===================================================================== */
const GROUPS = [['stage', 'Stage'], ['epics', 'Epics'], ['workstreams', 'Workstreams (dependencies)'], ['domain', 'Domain & Kind'], ['lane', 'Lane & Authority']];
const LIGHTWEIGHT_EPICS = [
  { id: 'ep:canvas', title: 'Epic · Canvas Redesign', keys: [K['067'], K['085'], K['089'], K['087']], compKey: K['089'] },
  { id: 'ep:ship', title: 'Epic · Ship Continuity', keys: [K['088'], K['094']], compKey: K['094'] },
];
const WS_NAME = { [K['089']]: 'Canvas Redesign & Delivery', [K['094']]: 'Ship continuity' };
function components() {
  const recs = world().recs, linked = recs.filter((r) => r.deps.length || dependents(r).length);
  const seen = new Set(), comps = [];
  for (const r of linked) {
    if (seen.has(r.key)) continue;
    const comp = [], stack = [r];
    while (stack.length) { const x = stack.pop(); if (seen.has(x.key)) continue; seen.add(x.key); comp.push(x); [...depsOf(x), ...dependents(x)].forEach((y) => { if (!seen.has(y.key)) stack.push(y); }); }
    const lvl = new Map(); const L = (x) => { if (lvl.has(x.key)) return lvl.get(x.key); const v = x.deps.length ? 1 + Math.max(...depsOf(x).map(L)) : 0; lvl.set(x.key, v); return v; };
    comp.forEach(L);
    comp.sort((a, b) => L(a) - L(b) || a.n.localeCompare(b.n));
    const named = comp.find((x) => WS_NAME[x.key]);
    comps.push({ id: `ws:${comp[comp.length - 1].key}`, name: named ? WS_NAME[named.key] : `Ending at ${comp[comp.length - 1].n} ${comp[comp.length - 1].title}`, recs: comp, lvl });
  }
  return comps;
}
const itemCounts = (recs) => ({ total: recs.length, d: recs.filter((r) => r.stage === 'done').length, p: recs.filter((r) => r.stage === 'progress').length, b: recs.filter((r) => r.stage === 'blocked').length, o: recs.filter((r) => ['captured', 'defined'].includes(r.stage)).length });
function groupsFor(mode) {
  const recs = world().recs, G = [];
  if (mode === 'stage') {
    for (const st of ['progress', 'blocked', 'defined', 'captured', 'done', 'resolved']) {
      const l = recs.filter((r) => r.stage === st); if (!l.length) continue;
      G.push({ id: `g:${st}`, title: STAGE_WORD[st], sub: st === 'captured' ? `${l.length} · No tasks yet` : String(l.length), recs: l, hideStage: true, noProg: st === 'captured' || st === 'resolved' });
    }
  } else if (mode === 'workstreams') {
    for (const c of components()) G.push({ id: c.id, title: c.name, sub: `${plural(c.recs.length, 'item')} linked by depends-on`, recs: c.recs, ws: c, bar: itemCounts(c.recs) });
    const alone = recs.filter((r) => !r.deps.length && !dependents(r).length);
    G.push({ id: 'g:standalone', title: 'Standalone', sub: `${alone.length} · no declared prerequisites`, recs: alone, collapsedDefault: true });
  } else if (mode === 'domain') {
    for (const [dk, dw] of [...Object.entries(DOMAIN_WORDS), ['', 'Unclassified']]) {
      const l = recs.filter((r) => (r.cls ? r.cls[1] : '') === dk); if (!l.length) continue;
      G.push({ id: `g:dom:${dk || 'none'}`, title: dw, sub: String(l.length), recs: l, showCls: dk !== '', collapsedDefault: !dk });
    }
  } else if (mode === 'lane') {
    for (const ln of ['tracked', 'lightweight', 'definition']) {
      const l = recs.filter((r) => r.lane === ln); if (!l.length) continue;
      G.push({ id: `g:lane:${ln}`, title: LANE[ln], sub: ln === 'tracked' ? `${l.length} · tasks.md is a one-way mirror` : ln === 'lightweight' ? `${l.length} · tasks.md is the live task source` : `${l.length} · no execution lane yet`, recs: l, hideLane: true, collapsedDefault: ln === 'lightweight' && !S.tracked && M.scenario !== 3 });
    }
  } else if (mode === 'epics') {
    const custom = S.customEpics || [];
    const customComp = (ep) => {
      const er = ep.keys.map((k) => recs.find((r) => r.key === k)).filter(Boolean);
      if (!er.length) return null;
      const lvl = new Map();
      const L = (x, seen = new Set()) => {
        if (lvl.has(x.key)) return lvl.get(x.key);
        if (seen.has(x.key)) return 0;
        seen.add(x.key);
        const ds = depsOf(x).filter((d) => ep.keys.includes(d.key));
        const v = ds.length ? 1 + Math.max(...ds.map((d) => L(d, seen))) : 0;
        lvl.set(x.key, v);
        return v;
      };
      er.forEach((x) => L(x));
      er.sort((a, b) => L(a) - L(b) || a.n.localeCompare(b.n));
      return { id: ep.id, name: ep.title, recs: er, lvl };
    };
    if (S.tracked) {
      const kids = recs.filter((r) => r.beads);
      const inEpic = new Set(kids.map((r) => r.key));
      G.push({ id: 'g:bd', title: `Epic ${BEADS.epic.id} · ${BEADS.epic.title}`, sub: `${plural(kids.length, 'feature')} · Tracked in Beads`, recs: kids, epicKind: 'beads', bar: itemCounts(kids) });
      for (const ep of custom) {
        const er = ep.keys.map((k) => recs.find((r) => r.key === k)).filter(Boolean);
        er.forEach((r) => inEpic.add(r.key));
        G.push({ id: ep.id, title: `Epic · ${ep.title}`, sub: `${plural(er.length, 'feature')} · ${ep.lane === 'tracked' ? 'Tracked in Beads (created)' : 'Lightweight (Markdown · created)'}`, recs: er, epicKind: ep.lane, ws: er.some((r) => r.deps.some((d) => ep.keys.includes(d))) ? customComp(ep) : null, bar: itemCounts(er) });
      }
      G.push({ id: 'g:noepic', title: 'Not in an epic', sub: `${recs.length - inEpic.size} · Lightweight or definition only`, recs: recs.filter((r) => !inEpic.has(r.key)), collapsedDefault: true });
    } else if (M.scenario === 3 || custom.length) {
      const comps = components(), inEpic = new Set();
      for (const ep of custom) {
        const er = ep.keys.map((k) => recs.find((r) => r.key === k)).filter(Boolean);
        er.forEach((r) => inEpic.add(r.key));
        G.push({ id: ep.id, title: `Epic · ${ep.title}`, sub: `${plural(er.length, 'feature')} · ${ep.lane === 'tracked' ? 'Tracked (Beads · created)' : 'Lightweight (Markdown · created)'}`, recs: er, epicKind: ep.lane, ws: er.some((r) => r.deps.some((d) => ep.keys.includes(d))) ? customComp(ep) : null, bar: itemCounts(er) });
      }
      if (M.scenario === 3) {
        for (const ep of LIGHTWEIGHT_EPICS) {
          const er = ep.keys.map((k) => recs.find((r) => r.key === k)).filter(Boolean);
          er.forEach((r) => inEpic.add(r.key));
          const ws = comps.find((c) => c.recs.some((r) => r.key === ep.compKey));
          G.push({ id: ep.id, title: ep.title, sub: `${plural(er.length, 'feature')} · Lightweight (Markdown)`, recs: er, epicKind: 'lightweight', ws, bar: itemCounts(er) });
        }
      }
      const alone = recs.filter((r) => !inEpic.has(r.key));
      G.push({ id: 'g:standalone', title: 'Standalone', sub: `${alone.length} · not in an epic`, recs: alone, collapsedDefault: true });
    } else {
      G.push({ id: 'g:standalone', title: 'Standalone', sub: `${recs.length} · no epics declared in this snapshot`, recs, collapsedDefault: false });
    }
  }
  return G;
}
const isCollapsed = (g) => (S.wb.collapsed.has(g.id) ? true : S.wb.collapsed.has(`open:${g.id}`) ? false : Boolean(g.collapsedDefault));

/* Rows ---------------------------------------------------------------------- */
function rowMeta(r, g) {
  const out = [];
  if (!g.hideStage || S.wb.q) out.push(stHtml(r.stage));
  const w = waitingOn(r); if (w.length) out.push(`<span class="st tone-wait">${ic('wait')}<span>Waiting on ${w.map((x) => x.n).join(', ')}</span></span>`);
  const q = reqsFor(r.key); if (q.length) out.push(`<span class="st">${ic('inbox')}<span>${q.length} in Inbox</span></span>`);
  if (r.key === K['089'] && r.stage === 'captured') { const s = oqStats(); out.push(`<span>${s.un} open questions</span>`); }
  if (r.beads) out.push(`<span class="mono">${esc(r.beads)}</span>`);
  if (r.c.total) out.push(progHtml(r.c));
  else if (S.wb.q && r.stage === 'captured') out.push('<span>No tasks yet</span>');
  return out.join('');
}
function rowLabel(r) { return `${r.n} ${r.title}, ${STAGE_WORD[r.stage]}, ${r.c.total ? progText(r.c) : 'no tasks yet'}${clsWords(r) ? `, ${clsWords(r)}` : ''}${waitingOn(r).length ? `, waiting on ${waitingOn(r).map((x) => x.n).join(' and ')}` : ''}`; }
function treeRows(g, recs) {
  const rows = [];
  recs.forEach((r, i) => {
    const ek = `i:${r.key}`, open = S.wb.exp.has(ek), has = r.phases.length > 0;
    rows.push(`<div role="row" aria-level="1" aria-posinset="${i + 1}" aria-setsize="${recs.length}"${has ? ` aria-expanded="${open}"` : ''} tabindex="-1" data-rk="${esc(ek)}" data-fkey="row:${esc(ek)}" data-act="row-open" data-key="${esc(r.key)}"${S.sel === r.key ? ' aria-selected="true"' : ''} aria-label="${esc(rowLabel(r))}"><div role="gridcell" style="--lvl:0">
      <span class="tw" data-act="row-tw" aria-hidden="true">${has ? ic('chev-right') : ''}</span>
      <span class="rt"><span class="rn">${esc(r.n)}</span><span>${hl(r.title, S.wb.q)}</span>${(g.showCls || g.id.startsWith('g:captured') || S.wb.group === 'stage') && clsWords(r) ? `<span class="cls">${clsWords(r)}</span>` : ''}${r.illus ? '<span class="tag">Illustrative</span>' : ''}</span>
      <span class="rm">${rowMeta(r, g)}</span></div></div>`);
    if (has && open) {
      r.phases.forEach((p, pi) => {
        const pk = `p:${r.key}:${pi}`, po = S.wb.exp.has(pk), pc = counts({ phases: [p] });
        rows.push(`<div role="row" aria-level="2" aria-posinset="${pi + 1}" aria-setsize="${r.phases.length}" aria-expanded="${po}" tabindex="-1" class="lv2" data-rk="${esc(pk)}" data-fkey="row:${esc(pk)}" data-act="row-toggle" aria-label="${esc(`${p.name}, ${progText(pc)}`)}"><div role="gridcell" style="--lvl:1"><span class="tw" aria-hidden="true">${ic('chev-right')}</span><span class="rt">${esc(p.name)}</span><span class="rm">${progHtml(pc, 64)}</span></div></div>`);
        if (po) p.tasks.forEach((t, ti) => rows.push(`<div role="row" aria-level="3" aria-posinset="${ti + 1}" aria-setsize="${p.tasks.length}" tabindex="-1" class="lv3" data-rk="${esc(`t:${r.key}:${t.key}`)}" data-fkey="row:${esc(`t:${r.key}:${t.key}`)}" data-act="row-task" data-key="${esc(r.key)}" data-t="${esc(t.key)}" aria-label="${esc(`${t.key.slice(0, 4)} ${t.title}, ${TASK_WORD[t.st]}`)}"><div role="gridcell" style="--lvl:2"><span class="tw" aria-hidden="true"></span><span class="rt"><span class="tkey">${r.beads ? `${esc(r.beads)}.${pi + 1}${ti + 1} · ` : ''}${esc(t.key.slice(0, 4))}</span><span>${codeSpans(t.title)}</span></span><span class="rm">${taskSt(t.st)}</span></div></div>`));
      });
    }
  });
  return rows.join('');
}
const TG_HELP = '<p class="vh" id="tg-help">Up and Down move between rows. Right expands and Left collapses. Home and End jump to the first and last row. Enter opens the item or task.</p>';

/* Views --------------------------------------------------------------------- */
function wbControls() {
  return `<div class="wb-ctl">
    <label class="inl" for="wb-group" style="display:inline-flex;align-items:center;gap:6px;font-size:var(--t-sm)"><span class="muted">Group by</span>
      <select class="input" id="wb-group" data-bind="wb-group" data-fkey="wb-group">${GROUPS.map(([id, l]) => `<option value="${id}"${S.wb.group === id ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="seg" role="group" aria-label="View">${[['list', 'List', 'list'], ['board', 'Board', 'board'], ['map', 'Map', 'map']].map(([v, l, i]) => `<button type="button" aria-pressed="${S.wb.view === v}" data-act="wb-view" data-v="${v}" data-fkey="wbv:${v}">${ic(i)}${l}</button>`).join('')}</div>
    ${S.wb.view === 'list' ? `<input class="input search" type="search" placeholder="Filter by number or title" aria-label="Filter work by number or title" value="${esc(S.wb.q)}" data-bind="wb-q" data-fkey="wb-q">` : ''}
  </div>`;
}
function listHtml() {
  const G = groupsFor(S.wb.group);
  const q = S.wb.q.trim();
  const body = G.map((g) => {
    const recs = q ? g.recs.filter((r) => matchQ(q, r.n, r.title)) : g.recs;
    if (q && !recs.length) return '';
    const col = !q && isCollapsed(g);
    const fig = g.ws && !col ? `<div class="gfig">${shipGraph(g.ws, { compact: true })}</div>` : '';
    return `<section class="wgrp" aria-labelledby="gh-${esc(g.id)}"><h3 id="gh-${esc(g.id)}"><button type="button" aria-expanded="${!col}" data-act="grp-toggle" data-g="${esc(g.id)}" data-fkey="grp:${esc(g.id)}">${ic('chev-right', 'chev')}<span>${esc(g.title)}</span><span class="gsub">${esc(q ? `${recs.length} of ${g.recs.length} match` : g.sub)}</span>${g.bar ? `<span class="prog">${pbar(g.bar, 120)}<span class="vh">${progText(g.bar)} items</span></span>` : ''}</button></h3>
      ${col ? '' : `<div class="gbody">${fig}${g.epicKind === 'beads' ? '<p class="hint" style="margin:0 0 6px">Parent epic and child features come from Beads. <code>depends-on:</code> prerequisites are a separate relationship and do not create parents.</p>' : ''}<div role="treegrid" aria-label="${esc(g.title)}" aria-describedby="tg-help" class="tg">${treeRows(g, recs)}</div></div>`}</section>`;
  }).join('');
  const total = world().recs.length;
  const epicNote = S.wb.group === 'epics'
    ? S.tracked
      ? `<div class="note" style="margin-bottom:10px">${ic('info')}<span><b>Tracked execution:</b> Beads is the live authority; <code>tasks.md</code> is a one-way mirror.</span></div>`
      : M.scenario === 3
        ? `<div class="note" style="margin-bottom:10px">${ic('info')}<span><b>Lightweight execution (no Beads):</b> Epics group related features in Markdown without Beads. Today's 094 models shared outcomes via <code>depends-on</code> prerequisites; optional Lightweight Epic grouping extends that model.</span></div>`
        : `<div class="note" style="margin-bottom:10px">${ic('info')}<span><b>Lightweight execution (no Beads):</b> Epics group related features in Markdown without Beads. No epics are declared in this repository snapshot, so every item is listed under Standalone. Switch to Scenario 3 to see example Lightweight Epics.</span></div>`
    : '';
  const noDeps = S.wb.group === 'workstreams' && !components().length ? `<div class="note" style="margin-bottom:10px">${ic('info')}<span>No <code>depends-on:</code> prerequisites are declared in this repository read, so every item is standalone. Scenario 3 shows a workstream built from declared prerequisites.</span></div>` : '';
  const dom = S.wb.group === 'domain' ? `<p class="hint" style="margin:0 0 8px">Classification words come from the recorded <code>work_intent</code> and <code>work_domain</code> keys (067). Nothing asks you to classify work. No Writing or Video work is recorded.</p>` : '';
  return `${epicNote}${noDeps}${dom}${TG_HELP}${body || `<p class="empty">No work matches “${esc(q)}”. <button type="button" class="link" data-act="wb-clear-q">Clear filter</button></p>`}<p class="hint" style="margin-top:10px">${total} records · ${READS_LINE()}</p>`;
}
const READS_LINE = () => (M.scenario === 1 ? 'Read just now' : `Records read ${fmtDT(READ_AT)} · tasks read ${LATER_READ}`);
function boardScopeRecs() {
  if (S.wb.scope === 'selected') return S.sel && rec(S.sel) ? [rec(S.sel)] : [];
  if (S.wb.scope === 'workstream') { const c = components().find((x) => x.recs.some((r) => r.key === S.sel)) || components()[0]; return c ? c.recs : []; }
  return openRecs();
}
function boardHtml() {
  const recs = boardScopeRecs();
  const cols = { o: [], p: [], b: [], d: [] };
  recs.forEach((r) => { if (!r.phases.length) cols.o.push({ item: r }); r.phases.forEach((p) => p.tasks.forEach((t) => cols[t.st].push({ item: r, t }))); });
  const card = (x) => (x.t
    ? `<li><button type="button" class="bcard" data-act="row-task" data-key="${esc(x.item.key)}" data-t="${esc(x.t.key)}" data-fkey="bc:${esc(x.item.key)}:${esc(x.t.key)}"><span class="bk"><span class="mono">${esc(x.t.key.slice(0, 4))}</span> · ${esc(x.item.n)} ${esc(x.item.title)}</span><span class="bt">${codeSpans(x.t.title)}</span></button></li>`
    : `<li><button type="button" class="bcard" data-act="row-open" data-key="${esc(x.item.key)}" data-fkey="bc:${esc(x.item.key)}"><span class="bk">${esc(x.item.n)} · ${STAGE_WORD[x.item.stage]} · no tasks yet</span><span class="bt">${esc(x.item.title)}</span></button></li>`);
  const lim = (l, k) => (k === 'd' && !S.wb.boardMore && l.length > 6 ? `${l.slice(0, 6).map(card).join('')}<li><button type="button" class="btn quiet" data-act="board-more" data-fkey="board-more">Show all ${l.length}</button></li>` : l.map(card).join(''));
  const scopeName = { open: 'Open work', selected: 'Selected item', workstream: 'Workstream' };
  const scopeNote = S.wb.scope === 'selected' && !recs.length ? '<p class="note">' + ic('info') + '<span>No item selected. Use Find work or open an item, then come back.</span></p>' : '';
  return `<div class="ctl-row"><span class="muted" id="bscope-l" style="font-size:var(--t-sm)">Scope</span><div class="seg" role="group" aria-labelledby="bscope-l">${Object.entries(scopeName).map(([v, l]) => `<button type="button" aria-pressed="${S.wb.scope === v}" data-act="board-scope" data-v="${v}" data-fkey="bs:${v}">${l}</button>`).join('')}</div><span class="hint">${S.wb.scope === 'open' ? `${recs.length} open items; captured ideas appear in Open with no tasks yet` : S.wb.scope === 'selected' ? (recs[0] ? `${recs[0].n} ${esc(recs[0].title)}` : '') : recs.length ? `${recs.length} items linked by depends-on` : 'No workstream in this read'}</span></div>${scopeNote}
    <div class="board">${[['o', 'Open', 'st-open'], ['p', 'In progress', 'st-progress'], ['b', 'Blocked', 'st-blocked'], ['d', 'Done', 'check']].map(([k, l, i]) => `<section class="bcol" aria-labelledby="bc-${k}"><h3 id="bc-${k}">${ic(i)}${l}<span class="pill" style="margin-left:auto">${cols[k].length}</span></h3><ul>${cols[k].length ? lim(cols[k], k) : '<li class="hint" style="padding:4px 6px">None</li>'}</ul></section>`).join('')}</div>
    <p class="hint" style="margin-top:8px">Read-only. Task states come from each item's tasks.md${S.tracked ? ' (tracked items: Beads is the live authority, tasks.md a mirror)' : ''}; Dude changes them, not this board.</p>`;
}
function mapHtml() {
  const comps = components();
  const withTasks = world().recs.filter((r) => r.phases.length);
  const focusKey = S.wb.mapKey && rec(S.wb.mapKey) && rec(S.wb.mapKey).phases.length ? S.wb.mapKey : (S.sel && rec(S.sel) && rec(S.sel).phases.length ? S.sel : (withTasks.find((r) => OPEN_STAGES.includes(r.stage)) || rec(K['097']) || withTasks[0] || {}).key);
  const f = focusKey && rec(focusKey);
  const opts = [...withTasks.filter((r) => OPEN_STAGES.includes(r.stage)), ...withTasks.filter((r) => !OPEN_STAGES.includes(r.stage)).reverse()];
  return `<section class="sec" style="margin-top:4px" aria-labelledby="map-ws"><div class="sec-h"><h2 id="map-ws">Declared prerequisites</h2><span class="hint">What <code>backlog.mjs ship-plan</code> would order. Select a feature to open it.</span></div>
      ${comps.length ? comps.map((c) => `<h3 class="lab" style="margin:6px 0">${esc(c.name)}</h3>${shipGraph(c, {})}`).join('') : `<div class="note">${ic('info')}<span>No <code>depends-on:</code> prerequisites are declared in this read. Every item ships on its own.</span></div>`}</section>
    <section class="sec" aria-labelledby="map-tf"><div class="sec-h"><h2 id="map-tf">Task flow</h2><span class="sp"></span><label class="inl" style="display:inline-flex;gap:6px;align-items:center;font-size:var(--t-sm)"><span class="muted">Feature</span><select class="input" data-bind="map-key" data-fkey="map-key">${opts.map((r) => `<option value="${esc(r.key)}"${r.key === focusKey ? ' selected' : ''}>${esc(`${r.n} ${r.title}`)} · ${STAGE_WORD[r.stage]}</option>`).join('')}</select></label></div>
      ${f ? `<p class="hint" style="margin-bottom:8px">What <code>backlog.mjs flowchart ${esc(f.slug)}</code> draws: phases as columns, tasks as nodes, arrows from <code>deps:</code>. Select a task to read its full instruction.</p>${taskDag(f, { act: 'row-task' })}` : '<p class="empty">No defined feature has tasks in this read.</p>'}</section>`;
}
/* Ship prerequisite graph: prerequisites -> target -> dependents -> combined check */
function shipGraph(c, o) {
  const plan = o.plan || null;
  const maxL = Math.max(...c.recs.map((r) => c.lvl.get(r.key)));
  const cols = [];
  for (let l = 0; l <= maxL; l += 1) cols.push(c.recs.filter((r) => c.lvl.get(r.key) === l));
  const state = (r) => {
    if (plan) { if (r.stage === 'done') return 'done'; if (plan.unreq.includes(r.key)) return 'unreq'; if (plan.req === r.key) return 'cur'; }
    return { done: 'done', progress: 'cur', blocked: 'blk', defined: 'up', captured: 'up' }[r.stage] || 'up';
  };
  const sub = (r) => {
    if (plan) { if (r.stage === 'done') return 'Completed · skipped'; if (plan.unreq.includes(r.key)) return `Not requested · ${STAGE_WORD[r.stage]} · needs approval`; if (plan.req === r.key) return 'You asked to ship this'; }
    const w = waitingOn(r); return w.length ? `Waiting on ${w.map((x) => x.n).join(', ')}` : `${STAGE_WORD[r.stage]}${r.c.total ? ` · ${r.c.d}/${r.c.total}` : ''}`;
  };
  const head = (l) => (l === 0 ? 'Prerequisites' : l === maxL ? 'Follows' : 'Then');
  const edges = [];
  const inSet = new Set(c.recs.map((r) => r.key));
  c.recs.forEach((r) => r.deps.filter((d) => inSet.has(d) && rec(d)).forEach((d) => edges.push([d, r.key, rec(d).stage === 'done' ? 'done' : ''])));
  cols[maxL].forEach((r) => edges.push([r.key, `combo:${c.id}`, plan ? 'dash' : 'dash']));
  const html = cols.map((l, i) => `<div class="dg-col"><p class="dg-ch">${head(i)}</p>${l.map((r) => dnode(r.key, { label: `${r.n} ${r.title}`, sub: sub(r), state: state(r), act: 'row-open', attrs: ` data-key="${esc(r.key)}"`, fkey: `sg:${c.id}:${r.key}`, name: `${r.n} ${r.title}, ${sub(r)}. Open item.` })).join('')}</div>`).join('')
    + `<div class="dg-col"><p class="dg-ch">Combined check</p>${dnode(`combo:${c.id}`, { label: 'Combined check', sub: plan ? 'Runs after the last feature' : 'After every feature closes', state: 'up', glyph: 'combo' })}</div>`;
  const txt = c.recs.map((r) => `${r.n} ${esc(r.title)}: ${esc(sub(r))}${r.deps.filter((d) => inSet.has(d)).length ? `; depends on ${r.deps.filter((d) => inSet.has(d)).map((d) => rec(d).n).join(' and ')}` : ''}`).concat(['Combined check after the last feature']);
  const nid = (r) => `F${String(r.n).replace(/[^a-zA-Z0-9]/g, '')}`;
  const mmdLines = ['flowchart LR'];
  c.recs.forEach((r) => mmdLines.push(`  ${nid(r)}["${mmdLabel(`${r.n} ${r.title}`)}"]`));
  mmdLines.push('  COMBO{{"Combined check"}}');
  c.recs.forEach((r) => r.deps.filter((d) => inSet.has(d) && rec(d)).forEach((d) => mmdLines.push(`  ${nid(rec(d))} --> ${nid(r)}`)));
  cols[maxL].forEach((r) => mmdLines.push(`  ${nid(r)} -.-> COMBO`));
  const discs = o.compact ? diagramDisclosures(null, mmdLines.join('\n'), `mmd:ship:${c.id}`) : diagramDisclosures(txt, mmdLines.join('\n'), `mmd:ship:${c.id}`);
  return `<figure class="${o.compact ? '' : 'dg-box'}" aria-label="${esc(`Prerequisite graph: ${c.name}`)}"><div class="dg dg-cols" role="group" aria-label="${esc(`${c.name}: prerequisites, then dependents, then a combined check`)}"${edgesAttr(edges)}>${html}</div>
    <figcaption class="dg-cap">Arrows mean “is a prerequisite of”; <code>depends-on:</code> is not parentage. ${plan ? 'Dashed amber outline: a feature you did not name.' : ''}</figcaption>${discs}</figure>`;
}
/* Task & phase flow (DAG) from real deps:. o.only filters to one task state: phases without a match are left out,
   and an arrow is drawn only when both of its tasks are shown. */
function taskDag(r, o = {}) {
  const sel = o.sel || null, edges = [], only = o.only && o.only !== 'all' ? o.only : null;
  const phases = r.phases.map((p) => ({ ...p, tasks: only ? p.tasks.filter((t) => t.st === only) : p.tasks })).filter((p) => p.tasks.length);
  const shown = new Set(phases.flatMap((p) => p.tasks.map((t) => t.key)));
  const html = phases.map((p) => {
    const pc = counts({ phases: [r.phases.find((x) => x.name === p.name)] });
    return `<div class="dg-col"><p class="dg-ch"><span>${esc(p.name)}</span><span class="prog">${pbar(pc, 80)}<span class="hint">${pc.d}/${pc.total}</span></span></p>${p.tasks.map((t) => {
      t.deps.filter((d) => shown.has(d)).forEach((d) => edges.push([d, t.key, r.phases.some((pp) => pp.tasks.some((x) => x.key === d && x.st === 'd')) ? 'done' : '']));
      const st = { d: 'done', p: 'cur', b: 'blk', o: 'up' }[t.st];
      const dep = t.deps.length ? `after ${t.deps.map((d) => d.slice(0, 4)).join(', ')}` : 'no deps';
      const name = `${t.key.slice(0, 4)}, ${TASK_WORD[t.st]}, ${dep}${t.par ? ', can run in parallel' : ''}: ${t.title}. Show full instruction.`;
      return dnode(t.key, { label: `${t.key.slice(0, 4)} · ${TASK_WORD[t.st]}`, sub: `${(() => { const tt = t.title.replace(/`/g, ''); return tt.length > 70 ? `${tt.slice(0, 68)}…` : tt; })()} · ${dep}${t.par ? ' · [P]' : ''}`, state: st, act: o.act || 'task-pick', attrs: ` data-key="${esc(r.key)}" data-t="${esc(t.key)}"`, fkey: `dag:${r.key}:${t.key}`, sel: sel === t.key, name });
    }).join('')}</div>`;
  }).join('');
  const txt = phases.flatMap((p) => p.tasks.map((t) => `${esc(t.key.slice(0, 4))} (${esc(p.name)}): ${TASK_WORD[t.st]}${t.deps.length ? `; depends on ${t.deps.map((d) => d.slice(0, 4)).join(', ')}` : '; no dependencies'}`));
  const mmdLines = ['flowchart LR'];
  phases.forEach((p, pi) => {
    mmdLines.push(`  subgraph P${pi + 1}["${mmdLabel(p.name)}"]`);
    p.tasks.forEach((t) => mmdLines.push(`    ${t.key.slice(0, 4)}["${mmdLabel(`${t.key.slice(0, 4)} · ${TASK_WORD[t.st]}: ${t.title.replace(/`/g, '').slice(0, 48)}`)}"]`));
    mmdLines.push('  end');
  });
  phases.forEach((p) => p.tasks.forEach((t) => t.deps.filter((d) => shown.has(d)).forEach((d) => mmdLines.push(`  ${d.slice(0, 4)} --> ${t.key.slice(0, 4)}`))));
  return `<figure class="dg-box" aria-label="${esc(`Task flow for ${r.n} ${r.title}${only ? `, ${TASK_WORD[only]} tasks only` : ''}`)}"><div class="dg dg-cols" role="group" aria-label="${esc(`Task flow: ${phases.length} ${phases.length === 1 ? 'phase' : 'phases'}${only ? ` with ${TASK_WORD[only]} tasks` : ''}`)}"${edgesAttr(edges)}>${html}</div>
    <div style="margin-top:10px">${legendHtml()}</div>${diagramDisclosures(txt, mmdLines.join('\n'), `mmd:dag:${r.n}`)}</figure>`;
}

/* Welcome (empty repository) ------------------------------------------------- */
function welcomeHtml() {
  return `<div class="cv"><div class="decide" style="max-width:760px">
    <p class="h1" style="font-size:var(--t-h2)">No work yet in this repository</p>
    <p class="prose">Describe something you want to build, fix, or explore. Dude saves it as numbered work, asks only what it needs, and shows you each step here.</p>
    <div class="row-actions" style="margin-top:0"><button type="button" class="btn primary" data-act="nav" data-v="new" data-fkey="welcome-describe">${ic('plus')}Describe work</button><button type="button" class="btn" data-act="goto-step" data-v="onboarding" data-fkey="welcome-onb">${ic('flag')}Answer three setup questions</button></div>
    ${lifecycleIntroDiagram()}
  </div></div>`;
}

VIEWS.list = {
  title: () => ({ workbench: 'Workbench', inbox: 'Inbox', new: 'New work', apps: 'Apps', specialists: 'Specialists', skills: 'Skills', packs: 'Packs', memory: 'Memory', peers: 'Peers', settings: 'Settings' }[S.dest] || 'Workbench'),
  center() {
    const C = { workbench: wbCenter, inbox: inboxCenter, new: newWorkCenter, apps: appsCenter, specialists: specialistsCenter, skills: skillsCenter, packs: packsCenter, memory: memoryCenter, peers: peersCenter, settings: settingsCenter }[S.dest];
    return C();
  },
  right() {
    const R = { workbench: wbRight, inbox: inboxRight, new: newWorkRight, apps: appsRight, specialists: teamRight, skills: teamRight, packs: packsRight, memory: memRight, peers: peersRight, settings: settingsRight }[S.dest];
    return R ? R() : '';
  },
};
function wbCenter() {
  if (M.scenario === 1 && !world().recs.length) return welcomeHtml();
  const body = S.wb.view === 'board' ? boardHtml() : S.wb.view === 'map' ? mapHtml() : listHtml();
  const qual = M.scenario === 3 ? `<p class="qual" style="margin-bottom:10px">${ic('info')}<span>Illustrative scenario: 089, 087, 094, and 097 carry made-up states, Lightweight Epics, and <code>depends-on:</code> links so the busy views have content. Everything else is the Dec 6 repository read.</span></p>` : '';
  return `<div class="cv">${qual}${wbControls()}${body}</div>`;
}
function wbRight() {
  if (M.scenario === 1 && !world().recs.length) return `<div class="rhead"><h2>First step</h2></div><div class="rbody"><div class="rsec"><h3>What happens when you describe work</h3><ol class="hint" style="padding-left:18px;display:grid;gap:4px"><li>Dude saves it as <code>.dude/ideas/001-&lt;name&gt;.md</code>.</li><li>Dude asks up to three setup questions in Inbox.</li><li>You choose: brainstorm more, define it, or build it.</li></ol></div><div class="rsec"><h3>Nothing is installed for you</h3><p class="hint">Packs (coding, design, writing) are optional. Dude suggests one only when your first piece of work needs it, and shows the files before anything is written.</p></div></div>`;
  const recs = world().recs, st = inboxStats();
  const lanes = ['tracked', 'lightweight', 'definition'].map((l) => [l, recs.filter((r) => r.lane === l).length]).filter(([, n]) => n);
  const recent = (DATA.recent || []).slice(0, 8);
  return `<div class="rhead"><h2>Workspace</h2></div><div class="rbody">
    <div class="rsec"><h3>Lanes and authority</h3><dl class="kv">${lanes.map(([l, n]) => `<dt>${LANE[l]}</dt><dd>${n} ${n === 1 ? 'item' : 'items'}${l === 'tracked' ? ' · Beads is the live board; tasks.md is a one-way mirror' : l === 'lightweight' ? ' · tasks.md is the live task source' : ''}</dd>`).join('')}</dl>
      <p class="hint">${S.tracked ? 'Tracked execution is on for 089 and 087 (illustrative); Epics read from Beads.' : 'Tracked execution is off; tasks.md is the live source and Epics work in Markdown without Beads. Track in Beads from an item to turn Beads on.'}</p></div>
    <div class="rsec"><h3>Inbox</h3><p class="hint">${esc(coverageLine(st))} <button type="button" class="link" data-act="nav" data-v="inbox">Open Inbox</button></p></div>
    <div class="rsec"><h3>Reads</h3><p class="hint">${esc(READS_LINE())}. Connected does not mean freshly read; use Refresh after Dude finishes in chat.</p></div>
    <details class="disc rsec"><summary>${ic('chev-right', 'chev')}Recent activity (${recent.length} latest)</summary><div class="dbody" style="margin-left:0"><ul class="plain rlinks">${recent.map(([at, kind, key, text]) => { const r = rec(key); return `<li><button type="button" class="btn quiet wrap" data-act="row-open" data-key="${esc(key)}" style="width:100%;min-height:24px;padding:4px 6px"><span><b>${esc(r ? r.n : '')}</b> ${esc(kind)} · <span class="muted">${fmtDT(at)}</span><br><span class="muted">${esc(firstSentence(text).slice(0, 120))}</span></span></button></li>`; }).join('')}</ul></div></details>
  </div>`;
}
