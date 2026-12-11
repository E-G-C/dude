/* =====================================================================
   Visual elements: glyphs, segmented bars, lifecycle timeline, diagram edges
   Every shape is geometry plus a word; colors come from --d-* tokens.
   ===================================================================== */
const NS = 'http://www.w3.org/2000/svg';
const GLYPH = {
  done: '<circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-7"/>',
  cur: '<circle class="o" cx="12" cy="12" r="10"/><circle class="i" cx="12" cy="12" r="5"/>',
  blk: '<path class="o" d="M8.3 2.5h7.4l5.3 5.3v7.4l-5.3 5.3H8.3L3 15.2V7.8z"/><path class="x" d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>',
  gate: '<path class="o" d="M12 1.8 22.2 12 12 22.2 1.8 12z"/><path class="i" d="M12 7.5v5.5M12 15.8v.4"/>',
  up: '<circle cx="12" cy="12" r="9.5"/>',
  res: '<circle cx="12" cy="12" r="10"/><path d="M7.5 12h9"/>',
  wait: '<circle cx="12" cy="12" r="10"/><path d="M12 6.5V12l3.5 2.25"/>',
  paused: '<circle cx="12" cy="12" r="9.5"/><path d="M9.5 8.25v7.5M14.5 8.25v7.5"/>',
  combo: '<path class="o" d="M12 2 22 12 12 22 2 12z"/><path class="i" d="M8 12.2l2.8 2.8 5-6"/>',
};
const GLYPH_WORD = { done: 'Done', cur: 'Current', blk: 'Blocked', gate: 'Human gate', up: 'Upcoming', res: 'Resolved, not built', wait: 'Waiting', paused: 'Paused', combo: 'Combined check' };
const glyph = (k) => `<svg class="tg-g g-${k}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${GLYPH[k]}</svg>`;

/* Segmented progress bar: Done solid, In progress diagonal hatch, Blocked vertical hatch, Open hollow.
   1px gaps separate segments; always paired with tabular counts in text. */
const patternDefs = (sfx = '') => `<svg class="pdefs" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute"><defs><pattern id="pt-prog${sfx}" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="3" class="pt-bg"/><rect width="1.6" height="3" class="pt-prog"/></pattern><pattern id="pt-blk${sfx}" width="3" height="6" patternUnits="userSpaceOnUse"><rect width="3" height="6" class="pt-blk"/><rect x="2" width="1" height="6" class="pt-bg"/></pattern></defs></svg>`;
function pbar(c, w = 96, sfx = '') {
  if (!c || !c.total) return '';
  const segs = [['s-done', c.d], ['s-prog', c.p], ['s-blk', c.b], ['s-open', c.o]].filter(([, n]) => n);
  const gaps = segs.length - 1, avail = w - gaps;
  let x = 0, out = '';
  segs.forEach(([cls, n], i) => {
    const sw = i === segs.length - 1 ? w - x : Math.max(3, Math.round((n / c.total) * avail));
    const fill = cls === 's-prog' ? ` fill="url(#pt-prog${sfx})"` : cls === 's-blk' ? ` fill="url(#pt-blk${sfx})"` : '';
    out += cls === 's-open' ? `<rect class="${cls}" x="${x + 0.5}" y="0.5" width="${Math.max(1, sw - 1)}" height="5" rx="1"/>` : `<rect class="${cls}"${fill} x="${x}" y="0" width="${sw}" height="6" rx="1"/>`;
    x += sw + 1;
  });
  const label = `${c.d} of ${c.total} done${c.p ? `, ${c.p} in progress` : ''}${c.b ? `, ${c.b} blocked` : ''}${c.o ? `, ${c.o} open` : ''}`;
  return `<svg class="pbar" width="${w}" height="6" viewBox="0 0 ${w} 6" role="img" aria-label="${label}">${out}</svg>`;
}
const progHtml = (c, w = 96, sfx = '') => (c && c.total ? `<span class="prog">${pbar(c, w, sfx)}<span class="pt">${progText(c)}</span></span>` : '');
function legendHtml() {
  const sw = (cls) => `<svg viewBox="0 0 14 8" aria-hidden="true" class="pbar" style="width:14px;height:8px"><rect class="${cls}"${cls === 's-prog' ? ' fill="url(#pt-prog)"' : cls === 's-blk' ? ' fill="url(#pt-blk)"' : ''} x="${cls === 's-open' ? 0.5 : 0}" y="${cls === 's-open' ? 0.5 : 0}" width="${cls === 's-open' ? 13 : 14}" height="${cls === 's-open' ? 7 : 8}" rx="1"/></svg>`;
  return `<p class="legend" aria-label="Progress bar key"><span>${sw('s-done')}Done</span><span>${sw('s-prog')}In progress</span><span>${sw('s-blk')}Blocked</span><span>${sw('s-open')}Open</span></p>`;
}

/* Lifecycle timeline: Captured -> Defined -> (Design gate) -> Execution -> Verify & Review -> Completed, or a Resolved branch.
   Single active milestone rule: at most one step is active (cur, gate, or blk) at any time. */
function lifecycle(r) {
  const ms = DATA.milestones[r.key] || [], d = (i) => (ms[i] ? fmtD(ms[i]) : '');
  const c = r.c, st = r.stage, L = [];
  const qs = r.key === K['089'] ? oqStats() : null;
  if (st === 'resolved') {
    L.push({ id: 'cap', l: 'Captured', k: 'done', s: d(0) || 'Date not in log', tab: 'overview' });
    L.push({ id: 'res', l: 'Resolved — not built', k: 'res', s: 'Closed without implementation', tab: 'overview' });
    return L;
  }
  if (st === 'captured') {
    const def = M.scenario === 2 && r.key === K['089'] ? S.defining : null;
    if (def) {
      L.push({ id: 'cap', l: 'Captured', k: 'done', s: d(0) || 'Recorded', tab: 'overview' });
      if (def === 'checkpoint') L.push({ id: 'guard', l: 'Guardrail checkpoint', k: 'gate', s: 'Waiting: your decision in Inbox', tab: 'overview' });
      L.push({ id: 'def', l: 'Defined', k: def === 'checkpoint' ? 'up' : 'cur', s: def === 'checkpoint' ? 'Paused at checkpoint' : def === 'working' ? 'Dude is defining' : 'Spec Lead writing spec.md', tab: 'spec' });
    } else {
      const wait = waitingOn(r);
      L.push({ id: 'cap', l: 'Captured', k: wait.length ? 'wait' : 'cur', s: wait.length ? `Waiting on ${wait.map((x) => x.n).join(', ')}` : qs ? `Brainstorming · ${qs.un} of ${qs.n} questions open` : r.created ? 'Saved just now' : 'Waiting to be defined', tab: 'overview' });
      L.push({ id: 'def', l: 'Defined', k: 'up', s: 'Not started', tab: 'spec' });
    }
    if (r.cls && r.cls[1] === 'design') L.push({ id: 'design', l: 'Design approval', k: 'up', s: 'Design workflow applies', tab: 'design' });
    L.push({ id: 'exec', l: 'Execution', k: 'up', s: 'No tasks yet', tab: 'tasks' });
    L.push({ id: 'ver', l: 'Verify & Review', k: 'up', s: '', tab: 'overview' });
    L.push({ id: 'done', l: 'Completed', k: 'up', s: '', tab: 'activity' });
    return L;
  }
  L.push({ id: 'cap', l: 'Captured', k: 'done', s: d(0) || 'Recorded', tab: 'overview' });
  L.push({ id: 'def', l: 'Defined', k: 'done', s: d(1) || (r.illus ? 'Illustrative' : 'Date not in log'), tab: 'spec' });
  const designGate = Boolean(r.design && r.design !== 'approved');
  if (r.design) L.push({ id: 'design', l: 'Design approval', k: r.design === 'approved' ? 'done' : 'gate', s: r.design === 'approved' ? 'Approved (r4)' : 'Proposed · revision r4', tab: 'design' });
  const active = r.phases.flatMap((p) => p.tasks).find((t) => t.st === 'p'), blk = r.phases.flatMap((p) => p.tasks).find((t) => t.st === 'b');
  if (st === 'done') {
    /* An illustrative item reaches Done only through this page's simulated runs, which record no dates. */
    L.push({ id: 'exec', l: `Execution ${c.d}/${c.total}`, k: 'done', s: r.illus ? 'Simulated run' : d(2) ? `Started ${d(2)}` : 'Tasks done', tab: 'tasks' });
    L.push({ id: 'ver', l: 'Verify & Review', k: r.illus ? 'up' : 'done', s: r.illus ? 'Not simulated' : d(3) ? `Last task ${d(3)}` : 'Recorded', tab: 'overview' });
    L.push({ id: 'done', l: 'Completed', k: r.illus ? 'up' : 'done', s: r.illus ? 'See Scenario 4' : d(4) || d(3) || 'Date not in log', tab: 'overview' });
  } else if (st === 'blocked') {
    L.push({ id: 'exec', l: `Execution ${c.d}/${c.total}`, k: 'blk', s: r.key === K['094'] ? `${BLOCKER_094.type} · ${BLOCKER_094.owner}` : `${blk.key.slice(0, 4)} blocked`, tab: 'tasks' });
    L.push({ id: 'ver', l: 'Verify & Review', k: 'up', s: '', tab: 'overview' });
    L.push({ id: 'done', l: 'Completed', k: 'up', s: '', tab: 'activity' });
  } else if (designGate) {
    /* Design approval is the single active gate; Execution shows as paused rather than a competing active step. */
    L.push({ id: 'exec', l: `Execution ${c.d}/${c.total}`, k: 'paused', s: 'Paused · design gate', tab: 'tasks' });
    L.push({ id: 'ver', l: 'Verify & Review', k: 'up', s: '', tab: 'overview' });
    L.push({ id: 'done', l: 'Completed', k: 'up', s: '', tab: 'activity' });
  } else {
    const run = S.runs[r.key];
    L.push({ id: 'exec', l: `Execution ${c.d}/${c.total}`, k: st === 'progress' ? 'cur' : 'up', s: active ? `${active.key.slice(0, 4)} in progress` : run ? 'Run ended at the iteration cap' : 'Ready to start', tab: 'tasks' });
    L.push({ id: 'ver', l: 'Verify & Review', k: 'up', s: '', tab: 'overview' });
    L.push({ id: 'done', l: 'Completed', k: 'up', s: '', tab: 'activity' });
  }
  return L;
}
function timelineHtml(r) {
  const L = lifecycle(r);
  const text = L.map((n) => `${GLYPH_WORD[n.k]}: ${n.l}${n.s ? `, ${n.s}` : ''}`).join('. ');
  const cls = { done: 'done', cur: 'cur', blk: 'blk', gate: 'gate', up: 'up', res: 'res', wait: 'gate', paused: 'paused' };
  const avail = new Set(['overview', 'activity']);
  if (r.phases.length) avail.add('tasks');
  if (r.kind === 'feature') avail.add('spec');
  if ((M.scenario === 3 && r.key === K['089']) || r.design) avail.add('design');
  const tabName = { overview: 'Overview', tasks: 'Tasks', spec: 'Spec & Plan', design: 'Design', activity: 'Activity' };
  const items = L.map((n, i) => {
    const next = L[i + 1];
    const conn = next ? `<svg class="tl-c${n.k === 'done' && next.k !== 'up' && next.k !== 'paused' ? ' done' : next.k === 'up' || next.k === 'paused' ? ' dash' : ''}" aria-hidden="true" preserveAspectRatio="none"><line x1="0" y1="1" x2="100%" y2="1"/><line x1="1" y1="0" x2="1" y2="100%"/></svg>` : '';
    const targetTab = avail.has(n.tab) ? n.tab : 'overview';
    const aria = `${n.l}, ${GLYPH_WORD[n.k]}${n.s ? `, ${n.s}` : ''}. Open ${tabName[targetTab]} tab.`;
    return `<li class="${cls[n.k]}">${conn}<button type="button" class="tl-btn" data-act="item-tab" data-key="${esc(r.key)}" data-tab="${targetTab}" data-fkey="tl:${n.id}" aria-label="${esc(aria)}">${glyph(n.k)}<span class="tl-t"><span class="tl-l">${esc(n.l)}</span>${n.s ? `<br><span class="tl-s">${esc(n.s)}</span>` : ''}</span></button><span class="vh">${GLYPH_WORD[n.k]}.</span></li>`;
  }).join('');
  return `<figure class="tl-wrap" aria-labelledby="tl-cap-${esc(r.n)}"><ol class="tl" aria-label="Lifecycle of ${esc(`${r.n} ${r.title}`)}">${items}</ol>
    <figcaption class="tl-cap" id="tl-cap-${esc(r.n)}"><span>Lifecycle · select any step to jump to its view</span><span>${r.illus ? 'Illustrative state for this scenario' : 'Dates only where the item log records them'}</span><span class="vh">${esc(text)}</span></figcaption></figure>`;
}

/* Diagram node (HTML, so text reflows and meets contrast; edges are SVG drawn after layout) */
function dnode(id, o) {
  const tag = o.act ? 'button' : 'div';
  const state = o.state || 'up';
  const g = o.glyph !== undefined ? o.glyph : { done: 'done', cur: 'cur', blk: 'blk', gate: 'gate', up: 'up', unreq: 'wait', you: '', res: 'res' }[state];
  const name = o.name || `${o.label}${o.sub ? `, ${o.sub}` : ''}`;
  return `<${tag}${tag === 'button' ? ' type="button"' : ''} class="dg-n ${state}${o.sel ? ' sel' : ''}${o.cls ? ` ${o.cls}` : ''}" data-n="${esc(id)}"${o.act ? ` data-act="${o.act}"` : ''}${o.attrs || ''}${o.fkey ? ` data-fkey="${esc(o.fkey)}"` : ''}${tag === 'button' ? ` aria-label="${esc(name)}"` : ''}${o.sel && tag === 'button' ? ' aria-current="true"' : ''}>${g ? glyph(g) : ic(o.icon || 'person')}<span class="nk">${esc(o.label)}</span>${o.sub ? `<span class="ns">${esc(o.sub)}</span>` : ''}</${tag}>`;
}
const edgesAttr = (edges) => ` data-edges="${esc(JSON.stringify(edges))}"`;
let DGID = 0;
function drawDiagrams(root = document) {
  for (const dg of $$('.dg[data-edges]', root)) {
    const box = dg.getBoundingClientRect(); if (!box.width) continue;
    const edges = JSON.parse(dg.dataset.edges), nodes = {};
    for (const n of $$('[data-n]', dg)) { if (n.closest('.dg') !== dg) continue; const r = n.getBoundingClientRect(); nodes[n.dataset.n] = { l: r.left - box.left, t: r.top - box.top, r: r.right - box.left, b: r.bottom - box.top, cx: (r.left + r.right) / 2 - box.left, cy: (r.top + r.bottom) / 2 - box.top }; }
    const id = `dg${(DGID += 1)}`;
    const marks = ['', 'done', 'strong', 'warn'].map((k) => `<marker id="${id}-m${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path class="mk ${k}" d="M0 0L10 5L0 10z"/></marker>`).join('');
    let out = '';
    for (const [a, b, cls = '', label = ''] of edges) {
      const A = nodes[a], B = nodes[b]; if (!A || !B) continue;
      const mk = cls.includes('done') ? 'done' : cls.includes('strong') ? 'strong' : cls.includes('warn') ? 'warn' : '';
      let d, lx = null, ly = null;
      if (cls.includes('loop')) {
        const y = Math.max(A.b, B.b) + 16;
        d = `M${A.cx} ${A.b}V${y}H${B.cx}V${B.b + 2}`; lx = (A.cx + B.cx) / 2; ly = y + 15;
      } else if (cls.includes('down')) {
        /* Parent to child band: always leave the parent's bottom center and enter the child's top center. */
        const sx = A.cx, sy = A.b, ex = B.cx, ey = B.t - 2, my = Math.round((sy + ey) / 2);
        d = Math.abs(sx - ex) < 3 ? `M${sx} ${sy}V${ey}` : `M${sx} ${sy}V${my}H${ex}V${ey}`;
      } else if (B.l >= A.r - 2) {
        const sx = A.r, sy = A.cy, ex = B.l - 2, ey = B.cy;
        if (Math.abs(sy - ey) < 3) d = `M${sx} ${sy}H${ex}`; else { const mx = Math.round((sx + ex) / 2); d = `M${sx} ${sy}H${mx}V${ey}H${ex}`; }
        lx = (sx + ex) / 2; ly = Math.min(sy, ey) - 6;
      } else if (B.t >= A.b - 2) {
        const sx = A.cx, sy = A.b, ex = B.cx, ey = B.t - 2;
        if (Math.abs(sx - ex) < 3) d = `M${sx} ${sy}V${ey}`; else { const my = Math.round((sy + ey) / 2); d = `M${sx} ${sy}V${my}H${ex}V${ey}`; }
      } else if (B.r <= A.l + 2) {
        const sx = A.l, sy = A.cy, ex = B.r + 2, ey = B.cy; const mx = Math.round((sx + ex) / 2); d = `M${sx} ${sy}H${mx}V${ey}H${ex}`;
      } else {
        const y = Math.min(A.t, B.t) - 12; d = `M${A.cx} ${A.t}V${y}H${B.cx}V${B.t - 2}`;
      }
      out += `<path class="${cls.replace('loop', 'dash').replace('both', '').replace('down', '').trim()}" d="${d}" marker-end="url(#${id}-m${mk})"${cls.includes('both') ? ` marker-start="url(#${id}-m${mk})"` : ''}/>`;
      if (label && lx !== null) out += `<text x="${Math.round(lx)}" y="${Math.round(ly)}" text-anchor="middle">${esc(label)}</text>`;
    }
    let svg = [...dg.children].find((c) => c.classList && c.classList.contains('dg-edges'));
    if (!svg) { svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'dg-edges'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false'); dg.prepend(svg); }
    svg.setAttribute('width', Math.ceil(dg.scrollWidth)); svg.setAttribute('height', Math.ceil(dg.scrollHeight));
    svg.innerHTML = `<defs>${marks}</defs>${out}`;
  }
}
const textVersion = (items, label = 'Text version') => `<details class="disc"><summary>${ic('chev-right', 'chev')}${label}</summary><div class="dbody"><ul class="hint" style="padding-left:18px;margin:0">${items.map((t) => `<li>${t}</li>`).join('')}</ul></div></details>`;
const mermaidSource = (src, fkey = '') => `<details class="disc mmd-disc"><summary${fkey ? ` data-fkey="${esc(fkey)}"` : ''}>${ic('chev-right', 'chev')}Mermaid source (Pele)</summary><div class="dbody" style="margin-left:0"><pre class="mmd-src"><code>${esc(src)}</code></pre><p class="hint" style="margin-top:4px">Renders natively with <code>obsidianmd/pele</code> (MIT, zero runtime dependencies, strict-CSP safe with <code>{ images: false, links: false }</code>).</p></div></details>`;
const diagramDisclosures = (items, mermaid, fkey = '') => `<div class="dg-discs">${items ? textVersion(items) : ''}${mermaid ? mermaidSource(mermaid, fkey) : ''}</div>`;
const mmdLabel = (s) => String(s || '').replace(/"/g, "'").replace(/\s+/g, ' ').trim();

/* Process diagrams ---------------------------------------------------------- */
function lifecycleIntroDiagram() {
  const n = [['cap', 'Capture', 'Describe work in your words'], ['def', 'Define', 'Spec, plan, and tasks'], ['bld', 'Build & Verify', 'Tasks run; tests and review check them'], ['done', 'Done', 'Closed with evidence']];
  return `<figure class="dg-box" aria-labelledby="lcd-h"><p class="lab" id="lcd-h" style="margin-bottom:8px">How Dude moves work</p>
    <div class="dg dg-flow" role="group" aria-label="Capture, then Define, then Build and Verify, then Done"${edgesAttr(n.slice(1).map((x, i) => [n[i][0], x[0]]))}>${n.map(([id, l, s], i) => dnode(id, { label: l, sub: s, state: i === 0 ? 'cur' : 'up' })).join('')}</div>
    <figcaption class="dg-cap">You choose where to stop: capture only, define only, or build. Human gates (questions, design approval, plan approval) appear in Inbox.</figcaption></figure>`;
}
function reviewLoopDiagram(activeIdx) {
  const n = [['impl', 'Implement', 'Coder'], ['rej', 'Reject', 'Reviewer: finding'], ['rev', 'Revise', 'Coder'], ['ver', 'Re-verify', 'Tester'], ['rr', 'Re-review', 'Reviewer'], ['cl', 'Close', 'Dude']];
  const edges = n.slice(1).map((x, i) => [n[i][0], x[0], i < activeIdx ? 'done' : '']);
  edges.push(['rr', 'rev', 'loop warn', 'rejected again']);
  const st = (i) => (i < activeIdx ? 'done' : i === activeIdx ? 'blk' : 'up');
  const mmd = [
    'flowchart LR',
    '  impl["Implement (Coder)"] --> rej["Reject (Reviewer)"]',
    '  rej --> rev["Revise (Coder · paused: spec-gap)"]',
    '  rev --> ver["Re-verify (Tester)"]',
    '  ver --> rr["Re-review (Reviewer)"]',
    '  rr --> cl["Close (Dude)"]',
    '  rr -. "rejected again" .-> rev',
  ].join('\n');
  return `<figure class="dg-box" aria-labelledby="rl-h"><p class="lab" id="rl-h" style="margin-bottom:8px">Review rejection and revision loop</p>
    <div class="dg dg-flow dg-loop" role="group" aria-label="Review rejection loop; active step: ${esc(n[activeIdx][1])}"${edgesAttr(edges)}>${n.map(([id, l, s], i) => dnode(id, { label: l, sub: i === activeIdx ? `${s} · paused: spec-gap` : s, state: st(i) })).join('')}</div>
    <figcaption class="dg-cap">Active step is outlined as blocked. A second rejection loops back to Revise. Each pass needs fresh verification and an independent re-review before Dude closes the task.</figcaption>
    ${diagramDisclosures(n.map(([, l, s], i) => `${l} (${s}): ${i < activeIdx ? 'done' : i === activeIdx ? 'active, paused by spec-gap' : 'not yet'}`), mmd, 'mmd:review-loop')}</figure>`;
}
function designLoopDiagram(status) {
  const order = ['exploring', 'proposed', 'review', 'approved'];
  const at = order.indexOf(status), ok = status === 'approved';
  const n = [['ex', 'Exploring', 'Mock loop, ungated'], ['pr', 'Proposed', 'Direction settled'], ['rv', 'Review & annotations', 'You comment in Review'], ['ap', 'Approved (exact revision)', ok ? 'Approved (r4) by you' : 'Separate approval']];
  const edges = n.slice(1).map((x, i) => [n[i][0], x[0], i < at ? 'done' : '']);
  edges.push(['ap', 'pr', 'loop warn', 'design-gap reopens']);
  edges.push(['rv', 'pr', 'loop', 'revise']);
  const mmd = [
    'flowchart LR',
    '  ex["Exploring (Mock loop)"] --> pr["Proposed (Direction settled)"]',
    '  pr --> rv["Review & annotations"]',
    `  rv --> ap["${ok ? 'Approved (r4) by you' : 'Approved (exact revision)'}"]`,
    '  rv -. "revise" .-> pr',
    '  ap -. "design-gap reopens" .-> pr',
  ].join('\n');
  return `<figure class="dg-box" aria-labelledby="dl-h"><p class="lab" id="dl-h" style="margin-bottom:8px">Design loop</p>
    <div class="dg dg-flow dg-loop" style="padding-bottom:52px" role="group" aria-label="Design loop; current status: ${esc(ok ? 'Approved (r4)' : n[Math.max(0, at)][1])}"${edgesAttr(edges)}>${n.map(([id, l, s], i) => dnode(id, { label: l, sub: s, state: i < at || (ok && i === at) ? 'done' : i === at ? (i === 1 ? 'gate' : 'cur') : 'up' })).join('')}</div>
    <figcaption class="dg-cap">A later <code>design-gap</code> blocker returns the design to Proposed and pauses execution until you approve the revised revision. Design status stays exploring, proposed, or approved; design-gap is a blocker, not a fourth status.</figcaption>
    ${diagramDisclosures(n.map(([, l, s], i) => `${l}: ${s} (${i < at || (ok && i === at) ? 'done' : i === at ? 'current' : 'upcoming'})`), mmd, 'mmd:design-loop')}</figure>`;
}
/* Action handoff stepper shown under the Next action bar */
function handoffStepper(phase) {
  const n = [['h1', 'Ready', 'In Canvas'], ['h2', 'Sending to Dude session', 'session.send, immediate'], ['h3', phase === 'queued' ? 'Queued: session busy' : 'Dude is working', phase === 'queued' ? 'Starts after the current turn' : 'In your chat session'], ['h4', 'Confirmed & read back', 'Canvas reread the result']];
  const at = { sending: 1, working: 2, queued: 2, done: 3, uncertain: 1 }[phase] ?? 0;
  const st = (i) => (phase === 'uncertain' && i === 1 ? 'blk' : i < at ? 'done' : i === at ? (phase === 'done' ? 'done' : 'cur') : 'up');
  return `<div class="dg dg-flow" role="img" aria-label="${esc(`Handoff: ${n.map(([, l], i) => `${l} ${st(i) === 'done' ? 'done' : st(i) === 'cur' ? 'current' : st(i) === 'blk' ? 'uncertain' : 'not reached'}`).join(', ')}`)}"${edgesAttr(n.slice(1).map((x, i) => [n[i][0], x[0], i < at ? 'done' : '']))}>${n.map(([id, l, s], i) => dnode(id, { label: l, sub: s, state: st(i) })).join('')}</div>`;
}
