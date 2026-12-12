/* =====================================================================
   Review focus mode: exact preserved shipped Review behavior (FR-028).
   Top identity bar with Source popover, Action bar (Save markup, Comments (n),
   Notes and more, Send annotations, separated Approve revision r4), floating
   draggable/repositionable 7-tool toolbar immediately active on open,
   right-side Comments and geometry Overlay Drawer, sealed feedback history,
   truthful host tone independent of selected Canvas theme, and stale-evidence
   / uncertain-delivery preservation.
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

const ART_WB_ROWS = [
  { id: '089', title: '089 Dude Canvas Redesign', stage: 'Captured', lane: '11 questions', summary: 'Redesign the Canvas workspace for clarity, calmer status, and direct handoffs.' },
  { id: '087', title: '087 Dude Canvas Routing Map', stage: 'Captured', lane: 'Waits on 089', summary: 'Show declared depends-on links across active work items.' },
  { id: '093', title: '093 Durable agent supervision', stage: 'Captured', lane: 'Unscheduled', summary: 'Track long-running agent tasks across reconnects without losing progress.' },
  { id: '092', title: '092 Nonblocking agent conversations', stage: 'Captured', lane: 'Unscheduled', summary: 'Keep workspace navigation open while a session turn is queued.' },
  { id: '097', title: '097 Raise the Node.js minimum to 24', stage: '3 of 3', lane: 'Lightweight · tasks.md', summary: 'Update engines, CI matrix, and pack templates to Node 24.' },
  { id: '096', title: '096 Configurable pack catalog', stage: '5 of 5', lane: 'Lightweight · tasks.md', summary: 'Add remote pack sources and per-pack preview before install.' },
  { id: '095', title: '095 Trusted agent pairing', stage: '3 of 3', lane: 'Lightweight · tasks.md', summary: 'Confirm agent file provenance before adding to .github/agents/.' },
  { id: '094', title: '094 Epic continuity', stage: '2 of 2', lane: 'Lightweight · tasks.md', summary: 'Preserve epic links across Lightweight and Tracked executions.' },
  { id: '088', title: '088 Multi-feature ship', stage: '4 of 4', lane: 'Lightweight · tasks.md', summary: 'Order prerequisites into one reviewable Ship plan.' },
  { id: '085', title: '085 Dude Canvas app theme', stage: '3 of 3', lane: 'Lightweight · tasks.md', summary: 'Follow host app light and dark tokens cleanly.' },
  { id: '067', title: '067 Work type presentation', stage: '2 of 2', lane: 'Lightweight · tasks.md', summary: 'Show human labels for work intent and work domain.' },
  { id: '052', title: '052 Desktop workspace baseline', stage: '6 of 6', lane: 'Lightweight · tasks.md', summary: 'Three-pane layout baseline with Refresh, Finder, and Review.' },
];

function rvActionable(R = S.rv) {
  if (!R) return false;
  const st = rqs('preview');
  const sentDone = st.outcome === 'accepted' || Boolean(S.rvSent);
  return connected() && !sentDone && !R.phase && !R.unc && !S.designApproved && !R.stale;
}

const rvFresh = () => ({
  anns: [
    { tool: 'box', x: 236, y: 120, w: 540, h: 132, comment: 'Rows feel dense at 14px; try 36px rows.' },
    { tool: 'comment', x: 940, y: 210, comment: 'The inspector repeats the title.' },
  ],
  undo: [],
  redo: [],
  tool: 'select',
  sel: 0,
  scrollY: 0,
  saved: null,
  savedAnns: null,
  savedScrollY: 0,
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
  stale: false,
  origin: null,
});

function openReview() {
  const ret = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fkey : null;
  if (!S.rv) S.rv = rvFresh();
  S.rv.origin = { ret };
  S.rv.pop = null;
  S.review = true; S.focusKey = 'rv-title'; render(); announce('Review opened: revision r4. Annotation tools ready.');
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
  const R = S.rv;
  if (!R) return;
  R.undo.push(JSON.stringify(R.anns));
  if (R.undo.length > 50) R.undo.shift();
  R.redo = [];
};

/* Reviewed round 4 artifact rendered in truthful host tone (M.appTone), independent of Canvas theme. */
function artHtml(scrollY = 0) {
  const y = Number(scrollY) || 0;
  const darkHost = M.appTone === 'dark';
  const nav = ['Workbench', 'Inbox', 'New work', 'Team', 'Settings'].map((label, i) =>
    `<div class="a-nav-it${i === 0 ? ' on' : ''}" role="presentation"><span>${esc(label)}</span>${i === 1 ? '<span class="a-cnt">4</span>' : ''}</div>`
  ).join('');
  const rows = ART_WB_ROWS.map((r, i) =>
    `<div class="a-row${i === 0 ? ' on' : ''}" role="presentation"><span>${esc(r.title)} · ${esc(r.stage)}</span></div>`
  ).join('');
  const cur = ART_WB_ROWS[0];
  return `<div class="art is-frozen${darkHost ? ' host-dark' : ''}" aria-hidden="true" inert data-host-tone="${darkHost ? 'dark' : 'light'}">
    <div class="a-top" data-el="top">dude · Workbench<span style="margin-left:auto;font-weight:400">Refresh</span></div>
    <div class="a-nav" data-el="nav">${nav}</div>
    <div class="a-list" data-el="rows"><div class="a-list-scroll"><div class="a-list-inner" style="transform:translateY(${-y}px)">${rows}</div></div></div>
    <div class="a-insp" data-el="insp"><b>${esc(cur.title)}</b><div class="a-meta">${esc(cur.stage)} · ${esc(cur.lane)}</div><p class="a-copy">${esc(cur.summary)}</p><i style="width:88%"></i><i style="width:68%"></i><i style="width:76%"></i></div>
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
    const toneLabel = M.appTone === 'dark' ? 'Dark' : 'Light';
    return `<div class="rv-pop-dismiss" data-act="rv-pop-close" aria-hidden="true"></div>
      <div class="rvpop rvpop-source" role="dialog" aria-label="Source" data-for="rv-source" data-trap>
        <div class="rvpop-h"><b>Source</b><button type="button" class="ib" data-act="rv-pop-close" data-fkey="rv-src-x" aria-label="Close source">${ic('close')}</button></div>
        <dl class="kv">
          <dt>Request scope</dt><dd>089 Dude Canvas Redesign</dd>
          <dt>Request</dt><dd><code>${esc(q.ref)}</code> · Revision: <code>${esc(q.rev)}</code></dd>
          <dt>Reviewed source</dt><dd><code>${esc(q.artifact.path)}</code><br><span class="hint">Revision ${esc(q.artifact.revision)} · ${esc(q.source.revision)}</span></dd>
          <dt>Host tone</dt><dd>${esc(toneLabel)} <span class="hint">(truthful host tone, independent of Canvas theme)</span></dd>
        </dl>
      </div>`;
  }
  if (R.pop === 'notes') {
    const canCenter = actionable && RV_DRAW_TOOLS.includes(R.tool);
    return `<div class="rv-pop-dismiss" data-act="rv-pop-close" aria-hidden="true"></div>
      <div class="rvpop rvpop-notes" role="dialog" aria-label="Notes and more" data-for="rv-more" data-trap>
        <div class="rvpop-h"><b>Notes and more</b><button type="button" class="ib" data-act="rv-pop-close" data-fkey="rv-notes-x" aria-label="Close notes and more">${ic('close')}</button></div>
        <div class="rvpop-body">
          <div class="rv-picker">
            <div class="field rv-picker-field">
              <label class="lab" for="rv-tg">Choose an element</label>
              <select class="input" id="rv-tg" data-bind="rv-target-pick" data-fkey="rv-tg"${actionable ? '' : ' disabled'}>
                <option value="">Choose an element</option>
                ${ART_EL.map(([id, l]) => `<option value="${id}"${R.targetEl === id ? ' selected' : ''}>${l}</option>`).join('')}
              </select>
            </div>
            <button type="button" class="btn" data-act="rv-add-target" data-fkey="rv-add-el"${actionable && R.targetEl ? '' : ' aria-disabled="true"'}>${ic('comment')}Add comment</button>
          </div>
          <div class="rv-more-btns">
            <button type="button" class="btn" data-act="rv-add-center" data-fkey="rv-add-center"${canCenter ? '' : ' aria-disabled="true"'}>Add at center</button>
            <button type="button" class="btn" data-act="rv-scroll" data-v="up" data-fkey="rv-scroll-up"${R.scrollY > 0 ? '' : ' aria-disabled="true"'}>Scroll mock up</button>
            <button type="button" class="btn" data-act="rv-scroll" data-v="down" data-fkey="rv-scroll-down"${R.scrollY < ART_SCROLL_MAX ? '' : ' aria-disabled="true"'}>Scroll mock down</button>
            <button type="button" class="btn" data-act="rv-zoom" data-fkey="rv-zoom">${ic('zoom')}${R.actual ? 'Fit to window' : 'Actual size'}</button>
          </div>
          <p class="hint rv-keys">V select · C comment · B box · O circle · A arrow · L line · H highlight · Ctrl/⌘ Z undo</p>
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
  const a = R.anns[R.sel] || null;
  const rows = R.anns.length
    ? `<ul class="alist" aria-label="Annotations on revision r4">${R.anns.map((x, j) => {
      const isSel = j === R.sel;
      return `<li><button type="button" data-act="rv-sel" data-i="${j}" data-fkey="al:${j}"${isSel ? ' aria-current="true"' : ''}><b>${j + 1}. ${esc(RV_TOOL_LABEL[x.tool] || x.tool)}${x.target ? ` · ${esc(x.target)}` : ''}</b><span>${esc(x.comment || 'No comment yet')}</span></button></li>`;
    }).join('')}</ul>`
    : '<p class="hint">No annotations yet. Pick a drawing tool or Comment and mark the screen.</p>';

  return `<div class="rv-drawer-scrim" data-act="rv-side-close" aria-hidden="true"></div>
    <aside class="rv-drawer" role="dialog" aria-modal="false" aria-labelledby="rvside-h" data-review-drawer>
      <div class="rhead"><h2 id="rvside-h">Comments and geometry</h2><button type="button" class="ib" data-act="rv-side-close" data-fkey="rv-side-x" aria-label="Close comments">${ic('close')}</button></div>
      <div class="rbody">
        <p class="hint">Select an annotation to edit its comment or coordinates. Comments stay as you type; sending is separate.</p>
        ${rows}
        ${a ? `<div class="rv-editor">
          <div class="rv-ed-head"><b>${R.sel + 1}. ${esc(RV_TOOL_LABEL[a.tool] || a.tool)}</b>${actionable ? '<span class="pill">Not sent</span>' : ''}</div>
          <div class="field"><label class="lab" for="rv-c">Comment on ${R.sel + 1}</label><textarea class="input" id="rv-c" rows="3" data-bind="rv-comment" data-fkey="rv-c"${actionable ? '' : ' disabled'}>${esc(a.comment)}</textarea></div>
          <div class="geo">${(a.tool === 'comment' ? ['x', 'y'] : ['x', 'y', 'w', 'h']).map((f) => `<label>${{ x: 'X', y: 'Y', w: 'W', h: 'H' }[f]}<input class="input" type="number" min="0" step="4" value="${a[f]}" data-bind="rv-geo" data-f="${f}" data-fkey="rv-${f}"${actionable ? '' : ' disabled'}></label>`).join('')}</div>
          <div class="row-actions" style="margin-top:4px"><button type="button" class="btn" data-act="rv-delete" data-fkey="rv-del"${actionable ? '' : ' aria-disabled="true"'}>${ic('trash')}Delete ${R.sel + 1}</button></div>
        </div>` : ''}
        ${R.pop !== 'notes' ? `<div class="rv-editor">
          <div class="field"><label class="lab" for="rv-drawer-notes">Overall review notes</label><textarea class="input" id="rv-drawer-notes" rows="2" data-bind="rv-notes" data-fkey="rv-drawer-notes" placeholder="Notes that apply to the whole review"${actionable ? '' : ' disabled'}>${esc(R.notes)}</textarea></div>
        </div>` : ''}
      </div>
      <div class="rv-drawer-foot">
        <button type="button" class="btn primary" data-act="rv-side-close" data-fkey="rv-comments-done">Done</button>
        <span class="hint">${plural(R.anns.length, 'annotation')}.</span>
      </div>
    </aside>`;
}

function reviewHtml() {
  const R = S.rv, k = rvScale(), q = reqById('preview'), st = rqs('preview');
  const narrow = CW < 560, live = connected();
  const anns = R.anns;
  const sentDone = st.outcome === 'accepted' || Boolean(S.rvSent);
  const actionable = rvActionable(R);

  const uncWhy = "Delivery couldn't be confirmed. Canvas won't resend; ask Dude in chat.";
  const sendWhy = !live ? "Reconnecting to your Dude session. Your markup stays here." : R.stale ? 'Reviewed source changed; reload the latest revision before sending.' : R.unc ? uncWhy : sentDone ? 'Annotations already sent for r4.' : R.phase ? 'Sending…' : anns.length ? '' : 'Add an annotation first.';
  const apWhy = !live ? 'Reconnecting.' : R.stale ? 'Reviewed source changed; reload the latest revision before approving.' : R.unc ? uncWhy : S.designApproved ? 'You approved revision r4.' : sentDone ? 'You sent feedback on r4; approve the revised revision when it arrives.' : '';
  const badgeText = R.stale ? 'Stale source' : sentDone ? 'Sealed evidence' : S.designApproved ? 'Approved (r4)' : 'Review';
  const badgeTone = R.stale ? 'tone-wait' : sentDone || S.designApproved ? 'tone-done' : '';

  const shapes = anns.map((a, i) => rvShapeSvg(a, i === R.sel ? ' sel' : '')).join('');
  const hits = anns.map((a, i) => {
    const label = RV_TOOL_LABEL[a.tool] || a.tool;
    if (a.tool === 'comment') {
      return `<button type="button" class="pin${i === R.sel ? ' sel' : ''}" style="left:${Math.round(a.x * k - 12)}px;top:${Math.round(a.y * k - 12)}px" data-act="rv-sel" data-i="${i}" data-fkey="ann:${i}" aria-label="${esc(`Annotation ${i + 1}, comment at ${a.x}, ${a.y}${a.comment ? `: ${a.comment}` : ''}. Arrow keys move it.`)}"${i === R.sel ? ' aria-current="true"' : ''}>${i + 1}</button>`;
    }
    const bw = Math.max(24, Math.round(a.w * k)), bh = Math.max(24, Math.round(a.h * k));
    const bx = Math.round(a.x * k - (bw - a.w * k) / 2), by = Math.round(a.y * k - (bh - a.h * k) / 2);
    return `<button type="button" class="boxhit" style="left:${bx}px;top:${by}px;width:${bw}px;height:${bh}px" data-act="rv-sel" data-i="${i}" data-fkey="ann:${i}" aria-label="${esc(`Annotation ${i + 1}, ${label.toLowerCase()}${a.target ? ` on ${a.target}` : ''} at ${a.x}, ${a.y}, ${a.w} by ${a.h}${a.comment ? `: ${a.comment}` : ''}. Arrow keys move it; Shift with arrows resizes it.`)}"${i === R.sel ? ' aria-current="true"' : ''}></button>${i === R.sel ? ['nw', 'ne', 'sw', 'se'].map((h) => `<div class="hnd ${h}" data-h="${h}" data-i="${i}" aria-hidden="true" style="left:${Math.round((h.includes('w') ? a.x : a.x + a.w) * k - 12)}px;top:${Math.round((h.includes('n') ? a.y : a.y + a.h) * k - 12)}px"></div>`).join('') : ''}<span class="pin" aria-hidden="true" style="pointer-events:none;left:${Math.round(a.x * k - 10)}px;top:${Math.round(a.y * k - 10)}px;width:20px;height:20px;font-size:11px">${i + 1}</span>`;
  }).join('');

  const floatTools = `<div class="rv-float-tools ${R.toolsVertical ? 'is-vert' : 'is-horiz'}" data-review-tools data-review-tools-offset="${R.toolsOffset.x},${R.toolsOffset.y}" style="transform:translate(${R.toolsOffset.x}px, ${R.toolsOffset.y}px)">
    <button type="button" class="ib rv-grip ${R.toolsVertical ? 'is-vert' : 'is-horiz'}" data-review-tools-grip data-act="rv-grip-click" data-fkey="rv-grip" aria-label="Move tools" aria-haspopup="menu" aria-expanded="${R.pop === 'toolsMenu'}" data-tip="Move tools: drag, click for corners, or use arrow keys">${ic(R.toolsVertical ? 'grip-h' : 'grip-v')}</button>
    <span class="tsep" aria-hidden="true"></span>
    <div class="rv-tools-list" role="toolbar" aria-label="Annotation tools" aria-orientation="${R.toolsVertical ? 'vertical' : 'horizontal'}">
      ${RV_TOOLS.map(([t, l, icon, sc]) => `<button type="button" class="ib rv-tool-btn" data-act="rv-tool" data-v="${t}" data-fkey="tool:${t}" aria-pressed="${R.tool === t}" aria-label="${l} (${sc})" data-tip="${l} (${sc})"${actionable ? '' : ' aria-disabled="true"'}>${ic(icon)}</button>`).join('')}
      <span class="tsep" aria-hidden="true"></span>
      <button type="button" class="ib rv-tool-btn" data-act="rv-undo" data-fkey="rv-undo" aria-label="Undo annotation" data-tip="Undo (Ctrl/⌘ Z)"${actionable && R.undo.length ? '' : ' aria-disabled="true"'}>${ic('undo')}</button>
      <button type="button" class="ib rv-tool-btn" data-act="rv-redo" data-fkey="rv-redo" aria-label="Redo annotation" data-tip="Redo"${actionable && R.redo.length ? '' : ' aria-disabled="true"'}>${ic('redo')}</button>
    </div>
    <button type="button" class="ib rv-tool-btn rv-orient" data-act="rv-orient" data-fkey="rv-orient" aria-label="${R.toolsVertical ? 'Switch tools to horizontal' : 'Switch tools to vertical'}" data-tip="${R.toolsVertical ? 'Switch tools to horizontal' : 'Switch tools to vertical'}">${ic(R.toolsVertical ? 'panel-bottom' : 'panel-left')}</button>
    <span class="vh" role="status" data-review-tools-spot>${esc(R.toolsSpot)}</span>
  </div>`;

  const status = R.stale ? '<b>Stale source.</b> The reviewed file changed since this review opened. Existing annotations stay bound to revision r4 without retargeting.'
    : R.unc ? `<b>Delivery uncertain.</b> Canvas couldn't confirm Dude received ${R.unc === 'approval' ? 'your approval of r4' : `your ${plural(anns.length, 'annotation')}${R.notes ? ' and overall notes' : ''}`}. It will not resend. Your markup stays here; ask Dude in chat whether it arrived.`
    : R.phase === 'sending' ? 'Sending annotations…'
    : sentDone ? `<b>Sent and accepted.</b> Dude recognized ${S.rvSent || anns.length} annotations on r4. Approval is separate.`
    : S.designApproved ? '<b>Approved (r4).</b> You approved exactly revision r4.'
    : `${plural(anns.length, 'annotation')} · ${R.saved ? `markup${R.savedNotes ? ' and overall notes' : ''} saved ${esc(R.saved)}` : 'not saved yet'}`;

  return `<section class="rv" aria-label="Review workspace" data-review-workspace>
    <header class="rvbar">
      <button type="button" class="btn quiet" data-act="rv-back" data-fkey="rv-back">${ic('back')}<span>Back</span></button>
      <div class="rvt">
        <span class="rv-eyebrow">Reviewing · 089 Dude Canvas Redesign</span>
        <h1 class="rv-prompt" id="rv-title" tabindex="-1" data-fkey="rv-title">${esc(q.prompt)}</h1>
      </div>
      <span class="pill rv-badge ${badgeTone}">${esc(badgeText)}</span>
      <button type="button" class="btn quiet" data-act="rv-pop" data-v="source" data-fkey="rv-source" aria-haspopup="dialog" aria-expanded="${R.pop === 'source'}">${ic('doc')}<span>Source</span></button>
    </header>
    <div class="rv-actions" role="toolbar" aria-label="Review actions">
      <button type="button" class="btn" data-act="rv-save" data-fkey="rv-save"${actionable ? '' : ' aria-disabled="true"'}>${ic('save')}<span>Save markup</span></button>
      <button type="button" class="btn" data-act="rv-side" data-fkey="rv-comments" aria-expanded="${R.side}">${ic('comment')}<span>Comments (${anns.length})</span></button>
      <button type="button" class="btn" data-act="rv-pop" data-v="notes" data-fkey="rv-more" aria-haspopup="dialog" aria-expanded="${R.pop === 'notes'}">${ic('note')}<span>Notes and more</span></button>
      <span class="sp"></span>
      <button type="button" class="btn primary" data-act="rv-send" data-fkey="rv-send"${sendWhy ? ' aria-disabled="true" aria-describedby="rv-send-h"' : ''}>${ic('send')}<span>${narrow ? 'Send' : 'Send annotations'}</span></button>
      <span class="rv-act-sep" aria-hidden="true"></span>
      <button type="button" class="btn" data-act="rv-approve" data-fkey="rv-approve"${apWhy ? ' aria-disabled="true" aria-describedby="rv-ap-h"' : ''}>${ic('approve')}<span>${narrow ? 'Approve r4' : 'Approve revision r4'}</span></button>
      <span class="vh" id="rv-send-h">${esc(sendWhy)}</span><span class="vh" id="rv-ap-h">${esc(apWhy)}</span>
    </div>
    <div class="rv-canvas-band" id="rvband">
      <div class="rvstage" id="rvstage" data-scroll="rvstage" tabindex="0" role="region" aria-label="Reviewed artifact: round 4 Workbench, revision r4, with your annotations">
        <div class="artwrap is-pause${R.tool !== 'select' ? ' draw' : ''}" id="artwrap" style="width:${Math.round(ART_W * k)}px;height:${Math.round(ART_H * k)}px">
          <div class="artscale" style="transform:scale(${k});width:${ART_W}px;height:${ART_H}px">${artHtml(R.scrollY)}</div>
          <svg class="annsvg" viewBox="0 0 ${ART_W} ${ART_H}" preserveAspectRatio="none" aria-hidden="true">
            <defs><marker id="rv-arrowhead" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="rv-mk"/></marker></defs>
            ${shapes}
          </svg>
          ${hits}
        </div>
      </div>
      ${floatTools}
      ${R.pop === 'toolsMenu' ? rvToolsMenuHtml() : ''}
      ${R.side ? rvDrawerHtml(R, actionable) : ''}
    </div>
    <div class="rvstatus${R.unc ? ' unc' : ''}" role="status">
      <span class="rvstatus-msg">${ic(R.unc || R.stale ? 'warn' : 'info')}<span>${status}</span></span>
      <button type="button" class="btn quiet rv-restore-btn" data-act="rv-restore" data-fkey="rv-restore"${R.savedAnns && actionable ? '' : ' aria-disabled="true"'}>${ic('restore')}<span>Restore recorded view</span></button>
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
  if (!rvActionable(R)) return;
  const wrap = e.target.closest('#artwrap'); if (!wrap) return;
  if (R.pop) { R.pop = null; render(); }
  const p = artPoint(e);
  const h = e.target.closest('.hnd');
  if (h) { const i = Number(h.dataset.i); snap(); R.drag = { mode: 'resize', i, h: h.dataset.h, p, o: { ...R.anns[i] } }; e.preventDefault(); return; }
  const hit = e.target.closest('.boxhit, .pin');
  if (hit && (R.tool === 'select' || (R.tool === 'comment' && hit.classList.contains('pin')))) {
    const i = Number(hit.dataset.i); R.sel = i; snap();
    R.drag = { mode: 'move', i, p, o: { ...R.anns[i] }, moved: false };
    e.preventDefault(); render(); return;
  }
  if (R.tool === 'comment') {
    snap(); R.anns.push({ tool: 'comment', x: p.x, y: p.y, comment: '' });
    R.sel = R.anns.length - 1; S.focusKey = `ann:${R.sel}`; render();
    announce(`Comment ${R.anns.length} added`); e.preventDefault(); return;
  }
  if (RV_DRAW_TOOLS.includes(R.tool)) {
    snap();
    R.anns.push({ tool: R.tool, x: p.x, y: p.y, w: 0, h: 0, flipX: false, flipY: false, comment: '' });
    R.sel = R.anns.length - 1;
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
  const d = R.drag, p = artPoint(e), a = R.anns[d.i], dx = p.x - d.p.x, dy = p.y - d.p.y;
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
  const d = R.drag; R.drag = null;
  const a = R.anns[d.i];
  if (!a) return;
  const tooSmall = (a.tool === 'line' || a.tool === 'arrow') ? Math.hypot(a.w, a.h) < 8 : (a.w < 8 || a.h < 8);
  if (d.mode === 'draw' && tooSmall) { R.anns.splice(d.i, 1); R.undo.pop(); R.sel = R.anns.length - 1; render(); return; }
  if (d.mode === 'move' && !d.moved) R.undo.pop();
  if (d.mode === 'draw') { S.focusKey = `ann:${d.i}`; announce(`${RV_TOOL_LABEL[a.tool] || a.tool} ${d.i + 1} added`); }
  if (d.mode === 'resize') announce(`${RV_TOOL_LABEL[a.tool] || a.tool} ${d.i + 1} resized to ${a.w} by ${a.h}`);
  if (d.mode === 'move' && d.moved) announce(`Annotation ${d.i + 1} moved to ${a.x}, ${a.y}`);
  render();
}

function addTarget(id, openComments = true) {
  const R = S.rv; if (!R || !rvActionable(R)) return;
  const el = ART_EL.find((x) => x[0] === id); if (!el) return;
  snap();
  R.anns.push({ tool: 'box', x: el[2] + 4, y: el[3] + 4, w: el[4] - 8, h: el[5] - 8, comment: '', target: el[1] });
  R.sel = R.anns.length - 1;
  R.pop = null;
  if (openComments) { R.side = true; S.focusKey = 'rv-c'; } else { S.focusKey = `ann:${R.sel}`; }
  render();
  announce(`Targeted ${el[1]}; annotation ${R.anns.length} added`);
}

function rvAddAtCenter() {
  const R = S.rv; if (!R || !rvActionable(R) || !RV_DRAW_TOOLS.includes(R.tool)) return;
  snap();
  const w = 180, h = R.tool === 'line' || R.tool === 'arrow' ? 80 : 100;
  const x = Math.round((ART_W - w) / 2), y = Math.round((ART_H - h) / 2);
  R.anns.push({ tool: R.tool, x, y, w, h, flipX: false, flipY: false, comment: '' });
  R.sel = R.anns.length - 1;
  R.pop = null;
  S.focusKey = `ann:${R.sel}`;
  render();
  announce(`${RV_TOOL_LABEL[R.tool]} ${R.anns.length} added at center`);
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

  // Review focus shortcuts when not typing in a field or dialog (V/C/B/O/A/L/H, Ctrl/Cmd+Z/Y)
  if (!TEXTUAL(t) && t.tagName !== 'SELECT' && !S.dlg) {
    const lk = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && lk === 'z') {
      if (rvActionable(R)) {
        if (e.shiftKey) ACT['rv-redo'](); else ACT['rv-undo']();
      }
      return true;
    }
    if ((e.ctrlKey || e.metaKey) && lk === 'y') {
      if (rvActionable(R)) ACT['rv-redo']();
      return true;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && RV_SHORTCUTS[lk]) {
      if (!rvActionable(R)) return true;
      R.tool = RV_SHORTCUTS[lk]; S.focusKey = `tool:${R.tool}`; render();
      announce(`${RV_TOOL_LABEL[R.tool]} tool`);
      return true;
    }
  }

  // Selected annotation keyboard nudge, resize, Enter to comment, Delete
  const hit = t.closest && t.closest('.boxhit, .pin'); if (!hit) return false;
  const i = Number(hit.dataset.i), a = R.anns[i]; if (!a) return false;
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
    snap(); R.anns.splice(i, 1); R.sel = Math.min(i, R.anns.length - 1);
    S.focusKey = R.anns.length ? `ann:${R.sel}` : 'rv-title';
    render(); announce(`Annotation ${i + 1} deleted`); return true;
  }
  return false;
}
