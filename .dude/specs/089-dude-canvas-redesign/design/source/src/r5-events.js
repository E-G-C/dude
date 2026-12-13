/* =====================================================================
   Events: clicks (data-act), inputs (data-bind), keyboard, pointer, resize, init
   ===================================================================== */
const nowLocal = (mins = 0) => new Date(Date.parse(MOCK_NOW) + mins * 60000).toISOString();
let TICK = 0;
const ACT = {
  nav: (el) => navTo(el.dataset.v),
  'nav-group-toggle': (el) => { const g = el.dataset.g; if (S.navCollapsed.has(g)) S.navCollapsed.delete(g); else S.navCollapsed.add(g); S.focusKey = `nav-g:${g}`; render(); },
  /* Drawers below 1080px: S.drawer is 'nav', 'right', or null, so opening one closes the other. Closing returns
     focus to whichever control opened it. */
  'drawer-open': () => {
    S.drawer = 'nav'; S.drawerRet = 'nav-toggle';
    S.focusKey = `nav:${S.dest}`;
    render();
  },
  'drawer-right': () => {
    if (S.drawer === 'right') { ACT['drawer-close'](); return; }
    S.drawer = 'right'; S.drawerRet = 'tb-right'; S.drawerView = viewId();
    S.focusKey = 'right-close';
    render();
  },
  'drawer-close': () => { const ret = S.drawerRet || (S.drawer === 'right' ? 'tb-right' : 'nav-toggle'); S.drawer = null; S.drawerRet = null; S.focusKey = ret; render(); },
  'nav-hide': () => { S.layout.navOpen = false; S.focusKey = 'nav-toggle'; render(); },
  'nav-show': () => { S.layout.navOpen = true; S.focusKey = 'nav-hide'; render(); },
  'right-toggle': () => { S.layout.rightOpen = !S.layout.rightOpen; S.focusKey = 'tb-right'; render(); },
  skip: (el, e) => { e.preventDefault(); const h = $('#cscroll h2[tabindex="-1"], #cscroll [tabindex="-1"]') || $('#cscroll'); if (h) { if (!h.hasAttribute('tabindex')) h.tabIndex = -1; h.focus(); } },
  finder: () => { S.finder.open = !S.finder.open; S.finder.q = ''; S.finder.active = 0; S.focusKey = S.finder.open ? 'finder-q' : 'finder'; render(); },
  'finder-close': () => { S.finder.open = false; S.focusKey = 'finder'; render(); },
  'finder-pick': (el) => pickFinder(el.dataset),
  'finder-clear': () => { S.sel = null; S.finder.open = false; S.dest = 'workbench'; S.view = { kind: 'list' }; S.history = []; S.focusKey = 'dest-h'; render(); announce('Selection cleared. Showing all work; Inbox answers, drafts, and Review markup are kept.'); },
  refresh: (el) => { if (S.refresh && S.refresh.busy) return; S.refresh = { busy: true }; render(); announce('Rereading work and Inbox'); go(() => { TICK += 1; S.refresh = { busy: false, at: nowLocal(4 + TICK) }; bumpWorld(); render(); announce('Reread finished. Nothing changed since the last read (simulated).'); }); },
  back: () => goBack(),
  'grp-toggle': (el) => { const g = el.dataset.g, G = groupsFor(S.wb.group).find((x) => x.id === g); const col = isCollapsed(G); S.wb.collapsed.delete(g); S.wb.collapsed.delete(`open:${g}`); if (!col) S.wb.collapsed.add(g); else S.wb.collapsed.add(`open:${g}`); S.focusKey = `grp:${g}`; render(); },
  'wb-view': (el) => { S.wb.view = el.dataset.v; S.focusKey = `wbv:${el.dataset.v}`; render(); },
  'wb-clear-q': () => { S.wb.q = ''; S.focusKey = 'wb-q'; render(); },
  'board-scope': (el) => { S.wb.scope = el.dataset.v; S.focusKey = `bs:${el.dataset.v}`; render(); },
  'board-more': () => { S.wb.boardMore = true; render(); },
  'row-open': (el, e) => { if (e.target.closest('.tw') && el.hasAttribute('aria-expanded')) { toggleRow(el); return; } openItem(el.dataset.key); },
  'row-toggle': (el) => toggleRow(el),
  'row-task': (el) => openItem(el.dataset.key, el.dataset.t),
  'item-tab': (el) => { const u = iu(el.dataset.key); u.tab = el.dataset.tab; S.focusKey = `ftab:${el.dataset.tab}`; render(); },
  'item-menu-action': (el) => { S.menu = null; runAction(el.dataset.key, el.dataset.a); },
  'task-pick': (el) => { const u = iu(el.dataset.key); u.task = u.task === el.dataset.t ? null : el.dataset.t; S.focusKey = u.task ? 'td-h' : el.dataset.fkey; render(); },
  'task-close': (el) => { const u = iu(el.dataset.key); const prev = u.task; u.task = null; S.focusKey = prev ? (u.tv === 'board' ? `kb:${prev}` : u.tv === 'flow' ? `dag:${el.dataset.key}:${prev}` : `tr:${prev}`) : 'ftab:tasks'; render(); },
  'scroll-to': (el) => { const target = document.getElementById(el.dataset.target); if (target) target.scrollIntoView({ block: 'start' }); },
  tf: (el) => { iu(el.dataset.key).tf = el.dataset.v; S.focusKey = `tf:${el.dataset.v}`; render(); },
  tv: (el) => { iu(el.dataset.key).tv = el.dataset.v; S.focusKey = `tv:${el.dataset.v}`; render(); },
  action: (el) => runAction(el.dataset.key, el.dataset.a),
  'act-cancel': () => { const k = S.actOpen; S.actOpen = null; S.focusKey = k ? `act:${k.split(':').pop()}` : null; render(); },
  'intent-full': (el) => { S.intentFull = S.intentFull === el.dataset.key ? null : el.dataset.key; render(); },
  'answer-q': (el) => { const k = `${K['089']}:brainstorm`; S.actOpen = k; if (!S.actDraft[k]) S.actDraft[k] = `Q${el.dataset.n}: `; S.focusKey = `actx:${K['089']}:brainstorm`; render(); },
  'open-req': (el) => { closeLayers(); S.dlg = null; S.inbox.read.add(el.dataset.id); pushHistory(); S.dest = 'inbox'; S.view = { kind: 'req', id: el.dataset.id }; S.focusKey = 'rq-h'; render(); },
  'open-receipt': (el) => { pushHistory(); S.view = { kind: 'receipt', id: el.dataset.id }; S.focusKey = 'rc-h'; render(); },
  'inbox-tab': (el) => { S.inbox.tab = el.dataset.v; S.focusKey = `itab:${el.dataset.v}`; render(); },
  'inbox-clear-q': () => { S.inbox.q = ''; S.focusKey = 'inbox-q'; render(); },
  'inbox-toggle-read': (el) => {
    const id = el.dataset.id;
    const wasRead = S.inbox.read.has(id);
    if (wasRead) S.inbox.read.delete(id); else S.inbox.read.add(id);
    S.focusKey = S.inbox.tab === 'unread' && !wasRead ? 'itab:unread' : `ir-read:${id}`;
    render();
    announce(wasRead ? 'Marked as unread' : 'Marked as read');
  },
  'inbox-mark-all-read': () => {
    openRequests().forEach((q) => S.inbox.read.add(q.id));
    S.focusKey = 'itab:all';
    render();
    announce('Marked all open items as read');
  },
  'rq-mark-unread': (el) => {
    const id = el.dataset.id; if (!id) return;
    S.inbox.read.delete(id);
    if (S.inbox.tab === 'history') S.inbox.tab = 'all';
    S.dest = 'inbox'; S.view = { kind: 'list' }; S.history = [];
    S.focusKey = `ir:${id}`;
    render();
    announce('Marked as unread');
  },
  'rq-nav': (el) => {
    const id = el.dataset.id; if (!id) return;
    S.inbox.read.add(id);
    S.view = { kind: 'req', id };
    S.focusKey = 'rq-h';
    render();
    const q = reqById(id);
    if (q) announce(`Opened ${q.prompt}`);
  },
  'rq-send': (el) => sendReq(el.dataset.id, 'send'),
  'rq-defer': (el) => sendReq(el.dataset.id, 'defer'),
  'rq-decline': (el) => sendReq(el.dataset.id, 'decline'),
  'rq-save-idea': (el) => { const q = reqById(el.dataset.id), st = rqs(q.id); const extra = q.id === 'onb3' ? [S.onb.count && `One or several: ${S.onb.count}`, S.onb.depth && `Depth: ${S.onb.depth}`, S.onb.constraints && `Constraints: ${S.onb.constraints}`].filter(Boolean).join('. ') : (st.choice ? `Leaning: ${q.choices.find((c) => c.id === st.choice).label}` : ''); openDialog('saveIdea', { id: q.id, text: `${q.prompt}${extra ? ` — ${extra}` : ''}` }); },
  'save-idea-go': () => { const d = S.dlg; if (d.sending || d.uncertain) return; d.sending = true; render(); go(() => { if (uncertainNow()) { d.sending = false; d.uncertain = true; S.focusKey = 'dlg-h'; render(); announce("Delivery uncertain. Canvas couldn't confirm the work item was saved and will not resend."); return; } const n = nextNumber(), title = q2title(reqById(d.id)), slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), key = `.dude/ideas/${n}-${slug}.md`; S.created.push({ key, n, title, slug, text: d.text }); bumpWorld(); d.sending = false; d.done = true; d.saved = { key, n, title }; S.focusKey = 'dlg-open'; render(); announce(`Saved: ${n} — ${title}`); }); },
  'open-created': (el) => { S.dlg = null; S.dest = 'workbench'; S.history = [{ dest: 'workbench', view: { kind: 'list' } }]; S.view = { kind: 'item', key: el.dataset.key }; S.sel = el.dataset.key; S.focusKey = 'item-h'; render(); },
  'cap-send': (el) => { if (el.getAttribute('aria-disabled') === 'true') return; sendCapture(el.dataset.v); },
  'cap-cancel': () => { if (S.history.length) goBack(); else navTo('inbox'); announce('Cancelled. Your draft stays in New work.'); },
  'cap-another': () => { S.cap = { text: '', phase: null, saved: null }; S.focusKey = 'cap'; render(); },
  'confirm-action-go': () => {
    const d = S.dlg; if (!d) return;
    const why = d.mode === 'memory' ? memWhy(d.k) : disabledWhy(d.a, rec(d.key));
    if (why) { announce(why); return; }
    S.dlg = null;
    if (d.mode === 'memory') { sendMemoryUpdate(d.k); return; }
    runAction(d.key, d.a, true);
  },
  'open-agent': (el) => { pushHistory(); S.dest = 'specialists'; S.view = { kind: 'agent', file: el.dataset.file }; S.focusKey = 'cat-h'; render(); },
  'open-skill': (el) => { pushHistory(); S.view = { kind: 'skill', dir: el.dataset.dir }; S.focusKey = 'cat-h'; render(); },
  'open-pack': (el) => { pushHistory(); S.dest = 'packs'; S.view = { kind: 'pack', name: el.dataset.name }; S.focusKey = 'cat-h'; render(); },
  'open-mem': (el) => { closeLayers(); pushHistory(); S.dest = 'memory'; S.view = { kind: 'mem', cat: el.dataset.cat, i: Number(el.dataset.i) }; S.focusKey = 'cat-h'; render(); },
  'team-map': () => { S.team.map = !S.team.map; S.focusKey = 'team-map'; render(); },
  'import-open': () => { S.imp = { step: 0, src: 'https://github.com/E-G-C/dude/blob/main/.github/agents/dude-pack-release-manager.agent.md' }; openDialog('imp'); },
  'imp-next': () => { if (!S.imp.src.trim()) return; S.imp.step = 1; S.focusKey = 'dlg-h'; render(); },
  'imp-back': () => { S.imp.step = 0; S.focusKey = 'dlg-h'; render(); },
  'imp-send': () => { if (S.imp.sending || S.imp.unc) return; S.imp.sending = true; render(); go(() => { S.imp.sending = false; if (uncertainNow()) { S.imp.unc = true; S.focusKey = 'dlg-h'; render(); announce("Delivery uncertain. Canvas couldn't confirm Dude received the import request and will not resend."); return; } S.imp.step = 2; S.imp.reqOn = true; S.focusKey = 'dlg-h'; render(); announce('Permission requested in Inbox'); }); },
  'imp-receipt': () => { S.imp.step = 3; openDialog('imp'); },
  /* The receipt's destination shows the written artifact: Specialists lists it, selected and focused. */
  'imp-done': () => { const f = S.imported && S.imported.file; S.dlg = null; navTo('specialists'); if (f) { S.team.q = ''; S.team.flash = f; S.focusKey = `ag:${f}`; render(); announce(`${S.imported.name} (simulated import) is selected in Specialists`); } },
  'packs-inst': (el) => { S.packs.inst = el.dataset.v; S.focusKey = `pi:${el.dataset.v}`; render(); },
  'packs-clear': () => { Object.assign(S.packs, { q: '', inst: 'all', use: '', src: '' }); S.focusKey = 'packs-q'; render(); },
  'packs-reload': (el) => { const f = el.dataset.fkey; S.packs.reloaded = 'reading'; render(); go(() => { TICK += 1; S.packs.reloaded = fmtT(nowLocal(6 + TICK)); S.focusKey = f; render(); announce(`Reloaded ${DATA.packs.length} catalog packs; no changes (simulated).`); }); },
  'pack-op': (el) => openDialog('pack', { name: el.dataset.name, op: el.dataset.op, step: 0, ok: false }),
  'pack-step': () => { S.dlg.step = 1; S.focusKey = 'dlg-h'; render(); },
  'pack-back': () => { S.dlg.step = 0; S.focusKey = 'dlg-h'; render(); },
  'pack-go': () => { const d = S.dlg; if (!d.ok) return; d.sending = true; render(); go(() => { d.sending = false; d.step = 2; S.packs.changed[d.name] = { install: 'installed', refresh: 'refreshed', remove: 'removed' }[d.op]; S.focusKey = 'dlg-h'; render(); announce(`${d.name}: done`); }); },
  'pack-show': (el) => { S.dlg = null; S.dest = 'packs'; S.history = []; S.view = { kind: 'list' }; Object.assign(S.packs, { q: '', inst: 'installed', use: '', src: '', flash: el.dataset.name }); S.focusKey = `pk:${el.dataset.name}`; render(); },
  'mem-cat': (el) => { S.mem.cat = el.dataset.v; S.focusKey = `mc:${el.dataset.v}`; render(); },
  'mem-send': (el) => {
    const k = el.dataset.k, why = memWhy(k);
    if (why) { announce(why); return; }
    openDialog('confirmAction', { mode: 'memory', k });
  },
  'settings-tab': (el) => { if (S.dest !== 'settings') { S.dest = 'settings'; S.history = []; } S.view = { kind: 'list' }; S.settingsTab = el.dataset.v; S.focusKey = `st:${el.dataset.v}`; render(); },
  /* Below 1080px the actual-size preview opens in the context drawer; Back to controls or Escape returns here. */
  'jump-preview': () => {
    if (layoutMode() === 'docked') { S.focusKey = 'preview'; render(); return; }
    S.drawer = 'right'; S.drawerRet = 'jump-preview'; S.drawerView = viewId(); S.focusKey = 'preview'; render();
  },
  'back-controls': () => { const ret = S.drawerRet || 'jump-preview'; S.drawer = null; S.drawerRet = null; S.focusKey = ret; render(); },
  'src-add': () => {
    const f = S.srcForm; if (!f || !f.url.trim()) return; f.phase = 'reading'; render();
    go(() => {
      /* The added source "finds" two labelled example packs; they join Available until the source is removed. */
      const repo = f.url.trim(), slug = (/github\.com\/([^/]+)/.exec(repo) || [, repo.split(/[\\/]/).filter(Boolean).pop() || 'source'])[1].toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const found = [
        { name: `${slug}-changelog`, description: 'Example pack from the added source: a skill that drafts release notes from merged work.', useCases: '[writing]', provides: { skills: 1, prompts: 1 } },
        { name: `${slug}-api-docs`, description: 'Example pack from the added source: an agent and a skill for reference documentation.', useCases: '[writing, software-development]', provides: { agents: 1, skills: 1 } },
      ].filter((p) => !allPacks().some((x) => x.name === p.name)).map((p) => ({ ...p, installed: false, installedFiles: 0, sourceType: 'remote', sim: true, source: repo }));
      S.extraPacks.unshift(...found);
      S.sources.push({ repo, ref: f.ref || 'main', path: 'packs', found: found.map((p) => p.name) });
      S.srcForm = { url: '', ref: 'main', phase: 'done', found: found.map((p) => p.name) }; S.focusKey = 'src-found'; render(); announce(`Source added; found ${found.length} packs (simulated source)`);
    });
  },
  'src-remove': (el) => { const x = S.sources.splice(Number(el.dataset.i), 1)[0]; if (x) S.extraPacks = S.extraPacks.filter((p) => p.source !== x.repo); S.srcForm = null; S.focusKey = 'src-url'; render(); announce('Source removed with its packs'); },
  'src-show': (el) => { const first = el.dataset.v || (S.extraPacks[0] && S.extraPacks[0].name) || null; S.dest = 'packs'; S.view = { kind: 'list' }; S.history = []; Object.assign(S.packs, { q: '', inst: 'available', use: '', src: '', flash: first }); S.focusKey = first ? `pk:${first}` : 'pi:available'; render(); },
  'acct-in': () => { if (!connected()) return; S.account = 'waiting'; render(); go(() => { S.account = 'signed'; S.focusKey = 'acct-out'; render(); announce('Signed in'); }); },
  'acct-out': () => { S.account = null; S.focusKey = 'acct-in'; render(); },
  'upd-check': () => { S.update = 'checking'; render(); go(() => { S.update = 'found'; S.focusKey = 'upd-preview'; render(); announce('Update available'); }); },
  'upd-preview': () => openDialog('update', { step: 0, packs: false }),
  'upd-step': () => { S.dlg.step = 1; S.focusKey = 'dlg-h'; render(); },
  'upd-back': () => { S.dlg.step = 0; S.focusKey = 'dlg-h'; render(); },
  'upd-go': () => { const d = S.dlg; d.sending = true; render(); go(() => { d.sending = false; d.step = 2; S.update = 'applied'; S.focusKey = 'dlg-h'; render(); }); },
  redef: (el) => { if (S.redef && (S.redef.done || S.redef.unc)) return; const v = el.dataset.v; S.redef = { done: 'sending' }; render(); go(() => { S.redef = uncertainNow() ? { unc: v } : { done: v }; render(); announce(uncertainNow() ? 'Delivery uncertain. Canvas will not resend.' : 'Confirmed and read back'); }); },
  'ship-approve': () => { if (S.ship.phase || !connected()) return; S.ship.phase = 'sending'; render(); announce('Sending your approval to Dude'); go(() => { if (uncertainNow()) { S.ship.phase = 'uncertain'; S.focusKey = 'ship-h'; render(); announce("Delivery uncertain. Canvas couldn't confirm Dude received your approval and will not resend."); return; } S.ship.phase = 'approved'; bumpWorld(); render(); announce('Plan approved; Dude started 089'); }); },
  'ship-decline': () => { S.ship.phase = 'declined'; render(); },
  'review-open': () => openReview(),
  'rv-back': () => closeReview(),
  'rv-pop': (el) => {
    const v = el.dataset.v;
    S.rv.pop = S.rv.pop === v ? null : v;
    S.focusKey = S.rv.pop === 'source' ? 'rv-src-x' : S.rv.pop === 'notes' ? 'rv-tg' : el.dataset.fkey;
    render();
  },
  'rv-pop-close': () => {
    const prev = S.rv.pop;
    S.rv.pop = null;
    S.focusKey = prev === 'source' ? 'rv-source' : prev === 'notes' ? 'rv-more' : prev === 'toolsMenu' ? 'rv-grip' : 'rv-title';
    render();
  },
  'rv-side': () => {
    const R = S.rv;
    R.pop = null;
    R.side = !R.side;
    S.focusKey = R.side ? (R.anns[R.sel] ? 'rv-c' : 'rv-side-x') : 'rv-comments';
    render();
  },
  'rv-side-close': () => { S.rv.side = false; S.focusKey = 'rv-comments'; render(); },
  'rv-grip-click': () => {
    if (S.rv.toolsDragged) { S.rv.toolsDragged = false; return; }
    S.rv.pop = S.rv.pop === 'toolsMenu' ? null : 'toolsMenu';
    render();
    if (S.rv.pop === 'toolsMenu') { const first = $('.rv-tools-menu .mi'); if (first) first.focus(); }
  },
  'rv-corner': (el) => {
    S.rv.pop = null;
    rvParkCorner(el.dataset.cx, el.dataset.cy);
    S.focusKey = 'rv-grip';
    render();
  },
  'rv-tools-reset': () => {
    S.rv.pop = null;
    rvCommitTools({ x: 0, y: 0 });
    S.focusKey = 'rv-grip';
    render();
  },
  'rv-orient': () => {
    S.rv.pop = null;
    S.rv.toolsVertical = !S.rv.toolsVertical;
    S.rv.toolsOffset = { x: 0, y: 0 };
    S.rv.toolsSpot = RV_TOOLS_HOME_SPOT;
    S.focusKey = 'rv-orient';
    render();
    announce(S.rv.toolsVertical ? 'Tools switched to vertical' : 'Tools switched to horizontal');
  },
  'rv-tool': (el) => {
    if (!rvActionable(S.rv)) return;
    S.rv.tool = el.dataset.v; S.rv.pop = null; S.focusKey = `tool:${el.dataset.v}`; render();
  },
  'rv-add-target': () => { if (S.rv.targetEl) addTarget(S.rv.targetEl, true); },
  'rv-add-center': () => rvAddAtCenter(),
  'rv-scroll': (el) => {
    const dir = el.dataset.v === 'up' ? -120 : 120;
    S.rv.scrollY = Math.max(0, Math.min(ART_SCROLL_MAX, S.rv.scrollY + dir));
    S.focusKey = el.dataset.fkey;
    render();
    announce(`Mock scrolled ${el.dataset.v}`);
  },
  'rv-view-sealed': () => { S.rv.pop = null; openDialog('sealed', { id: 'r4' }); },
  'rv-undo': () => {
    const R = S.rv;
    if (!rvActionable(R) || !R.undo.length) return;
    R.redo.push(JSON.stringify(R.anns));
    R.anns = JSON.parse(R.undo.pop());
    R.sel = Math.min(R.sel, R.anns.length - 1);
    render(); announce('Undone');
  },
  'rv-redo': () => {
    const R = S.rv;
    if (!rvActionable(R) || !R.redo.length) return;
    R.undo.push(JSON.stringify(R.anns));
    R.anns = JSON.parse(R.redo.pop());
    R.sel = Math.min(R.sel, R.anns.length - 1);
    render(); announce('Redone');
  },
  'rv-sel': (el) => {
    S.rv.sel = Number(el.dataset.i);
    S.focusKey = el.dataset.fkey;
    render();
  },
  'rv-delete': () => {
    const R = S.rv;
    if (!rvActionable(R) || R.sel < 0 || R.sel >= R.anns.length) return;
    snap();
    R.anns.splice(R.sel, 1);
    R.sel = Math.min(R.sel, R.anns.length - 1);
    S.focusKey = R.side ? (R.anns.length ? 'al:0' : 'rv-side-x') : 'rv-title';
    render(); announce('Annotation deleted');
  },
  'rv-send': () => {
    const R = S.rv;
    if (R.phase || R.unc || R.stale || !R.anns.length) return;
    R.pop = null; R.phase = 'sending'; render();
    go(() => {
      R.phase = null;
      const total = R.anns.length;
      if (uncertainNow()) {
        R.unc = 'annotations'; const st = rqs('preview'); st.phase = 'sent'; st.outcome = 'uncertain'; st.result = "<b>Delivery uncertain.</b> Canvas couldn't confirm Dude received your annotations and will not resend them. Your markup stays in Review. Ask Dude in chat.";
        S.receipts.push({ id: `r${S.receipts.length + 1}`, cls: 'preview', owner: 'Dude', prompt: 'Review the round 4 Canvas mock', outcome: 'uncertain', at: nowLocal(10), scope: '089', note: `Canvas couldn't confirm delivery of your ${plural(total, 'annotation')}${R.notes ? ' and overall notes' : ''} and will not resend. Your markup stays in Review.`, local: true });
        render(); announce('Delivery uncertain. Your annotations stay here; Canvas will not resend.'); return;
      }
      S.rvSent = total;
      S.rvSentSnap = { anns: JSON.parse(JSON.stringify(R.anns)), scrollY: R.scrollY || 0, notes: R.notes, at: fmtT(nowLocal(10)) };
      const st = rqs('preview'); st.phase = 'accepted'; st.outcome = 'accepted';
      S.receipts.push({ id: `r${S.receipts.length + 1}`, cls: 'preview', owner: 'Dude', prompt: 'Review the round 4 Canvas mock', outcome: 'accepted', at: nowLocal(10), scope: '089', note: `Dude recognized your ${plural(total, 'annotation')}${R.notes ? ' and overall notes' : ''} on r4. A revised revision comes back for review.`, local: true });
      render(); announce('Annotations sent and accepted');
    });
  },
  'rv-approve': () => { S.rv.pop = null; openDialog('approve'); },
  'rv-approve-go': () => { S.dlg = null; render(); const st = rqs('preview'); st.choice = 'approve'; sendReq('preview', 'send'); },
  /* Save markup keeps annotations, scroll position, zoom, and Overall notes together; Restore brings them all back. */
  'rv-save': () => {
    const R = S.rv; R.pop = null;
    R.savedAnns = JSON.stringify(R.anns);
    R.savedScrollY = R.scrollY || 0;
    R.savedK = R.actual; R.savedNotes = R.notes;
    TICK += 1; R.saved = fmtT(nowLocal(9 + TICK)); S.focusKey = 'rv-save'; render();
    announce(`Markup saved: ${plural(R.anns.length, 'annotation')}${R.notes ? ' and overall notes' : ''}`);
  },
  'rv-restore': () => {
    const R = S.rv; R.pop = null;
    if (!R.savedAnns) return;
    R.anns = JSON.parse(R.savedAnns);
    R.undo = []; R.redo = [];
    R.scrollY = R.savedScrollY || 0;
    R.actual = R.savedK;
    R.notes = R.savedNotes || '';
    R.sel = R.anns.length ? Math.min(Math.max(0, R.sel), R.anns.length - 1) : -1;
    S.focusKey = 'rv-restore'; render();
    announce('Saved markup and overall notes restored');
  },
  'sealed-open': (el) => openDialog('sealed', { id: el.dataset.id }),
  'sealed-review': () => { const ret = S.dlg && S.dlg.ret; S.dlg = null; openReview(); S.rv.origin = { ret: ret || 'design-review' }; },
  'rv-zoom': () => { S.rv.actual = !S.rv.actual; S.focusKey = 'rv-zoom'; render(); },
  menu: (el) => { S.menu = S.menu && S.menu.id === el.dataset.v ? null : { id: el.dataset.v, for: el.dataset.fkey }; render(); const first = $('.menu .mi:not([aria-disabled="true"])'); if (first) first.focus(); },
  'menu-close': () => { const f = S.menu && S.menu.for; S.menu = null; S.focusKey = f; render(); },
  'dlg-close': () => closeDialog(),
  'goto-step': (el) => { M.step = el.dataset.v; applyStep(); render(); syncUrl(); },
  noop: () => {},
};
function sendMemoryUpdate(k) {
  const text = (S.mem.drafts[k] || '').trim();
  const why = memWhy(k);
  if (why) { announce(why); return; }
  S.mem.sent[k] = { phase: 'sending', text }; render();
  go(() => {
    if (uncertainNow()) { S.mem.sent[k].phase = 'uncertain'; render(); announce('Delivery uncertain. Canvas will not resend.'); return; }
    S.mem.sent[k].phase = 'working'; render();
    go(() => {
      const at = fmtT(nowLocal(8));
      S.mem.sent[k] = { phase: 'done', at, text };
      S.mem.updated[k] = { at, text };
      S.mem.drafts[k] = '';
      render();
      announce('Memory update confirmed and read back; the entry shows the new wording (simulated)');
    });
  });
}
const q2title = (q) => (q.id === 'onb3' ? 'First work item setup' : q.id === 'onb' ? 'Implement or define first' : deriveTitle(q.prompt));
function pickWork(key) { S.finder.open = false; S.dest = 'workbench'; S.history = [{ dest: 'workbench', view: { kind: 'list' }, focus: `row:i:${key}` }]; S.view = { kind: 'item', key }; S.sel = key; S.focusKey = 'item-h'; render(); }
function pickFinder(m) {
  S.finder.open = false;
  if (!m || m.kind === 'work' || m.key) { pickWork(m.key); return; }
  if (m.kind === 'agent') { S.dest = 'specialists'; S.history = [{ dest: 'specialists', view: { kind: 'list' } }]; S.view = { kind: 'agent', file: m.file }; S.focusKey = 'cat-h'; render(); return; }
  if (m.kind === 'skill') { S.dest = 'skills'; S.history = [{ dest: 'skills', view: { kind: 'list' } }]; S.view = { kind: 'skill', dir: m.dir }; S.focusKey = 'cat-h'; render(); return; }
  if (m.kind === 'pack') { S.dest = 'packs'; S.history = [{ dest: 'packs', view: { kind: 'list' } }]; S.view = { kind: 'pack', name: m.name }; S.focusKey = 'cat-h'; render(); return; }
  if (m.kind === 'mem') { S.dest = 'memory'; S.history = [{ dest: 'memory', view: { kind: 'list' } }]; S.view = { kind: 'mem', cat: m.cat, i: Number(m.i) }; S.focusKey = 'cat-h'; render(); }
}
function toggleRow(el) { const k = el.dataset.rk; if (S.wb.exp.has(k)) S.wb.exp.delete(k); else S.wb.exp.add(k); S.focusKey = `row:${k}`; render(); }
function closeLayers() { S.menu = null; S.finder.open = false; S.drawer = null; }

const BIND = {
  'finder-q': (el) => { S.finder.q = el.value; S.finder.active = 0; return true; },
  'wb-q': (el) => { S.wb.q = el.value; return true; },
  'wb-group': (el) => { S.wb.group = el.value; return true; },
  'map-key': (el) => { S.wb.mapKey = el.value; return true; },
  'act-draft': (el) => { S.actDraft[el.dataset.k] = el.value; return true; },
  'inbox-q': (el) => { S.inbox.q = el.value; return true; },
  'rq-draft': (el) => { rqs(el.dataset.id).draft = el.value; return true; },
  'rq-choice': (el) => { rqs(el.dataset.id).choice = el.type === 'checkbox' ? (el.checked ? 'approve' : null) : el.value; return true; },
  onb: (el) => { S.onb[el.dataset.k] = el.value; return true; },
  cap: (el) => { S.cap.text = el.value; return true; },
  'team-q': (el) => { S.team.q = el.value; return true; },
  'skills-q': (el) => { S.skills.q = el.value; return true; },
  'packs-q': (el) => { S.packs.q = el.value; S.packs.flash = null; return true; },
  'packs-use': (el) => { S.packs.use = el.value; return true; },
  'packs-src': (el) => { S.packs.src = el.value; return true; },
  'mem-q': (el) => { S.mem.q = el.value; return true; },
  'mem-draft': (el) => { S.mem.drafts[el.dataset.k] = el.value; if (S.mem.sent[el.dataset.k] && S.mem.sent[el.dataset.k].phase === 'done') delete S.mem.sent[el.dataset.k]; return true; },
  'imp-src': (el) => { S.imp.src = el.value; return true; },
  'pack-ok': (el) => { S.dlg.ok = el.checked; return true; },
  'upd-packs': (el) => { S.dlg.packs = el.checked; return true; },
  'src-url': (el) => { (S.srcForm ||= { url: '', ref: 'main' }).url = el.value; S.srcForm.phase = null; return true; },
  'src-ref': (el) => { (S.srcForm ||= { url: '', ref: 'main' }).ref = el.value; return true; },
  'ap-src': (el) => { M.colors = el.value; syncUrl(); return true; },
  'ap-theme': (el) => { M.theme = el.value; syncUrl(); return true; },
  'ap-mode': (el) => { M.mode = el.value; syncUrl(); return true; },
  'ap-fonts': (el) => { M.fonts = el.value; syncUrl(); return true; },
  'ap-text': (el) => { M.text = Number(el.value); syncUrl(); return true; },
  'ap-density': (el) => { M.density = el.value; syncUrl(); return true; },
  'rv-comment': (el) => { const a = S.rv.anns[S.rv.sel]; if (a) a.comment = el.value; return true; },
  'rv-geo': (el) => { const a = S.rv.anns[S.rv.sel]; const v = Number(el.value); if (a && !Number.isNaN(v)) { a[el.dataset.f] = Math.max(el.dataset.f === 'w' || el.dataset.f === 'h' ? 8 : 0, v); } return true; },
  'rv-notes': (el) => { S.rv.notes = el.value; return false; },
  'rv-target-pick': (el) => { S.rv.targetEl = el.value; return true; },
};
const TEXTUAL = (el) => (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['radio', 'checkbox'].includes(el.type)));
function onBind(e) {
  const el = e.target.closest('[data-bind]'); if (!el) return;
  if (e.type === 'input' && !TEXTUAL(el)) return;
  if (e.type === 'change' && TEXTUAL(el)) return;
  const fn = BIND[el.dataset.bind]; if (fn && fn(el)) render();
}

/* Mock strip */
function onStrip(e) {
  const el = e.target.closest('[data-mk]'); if (!el) return;
  const k = el.dataset.mk, v = el.type === 'checkbox' ? el.checked : el.value;
  if (k === 'scenario') { M.scenario = Number(v); M.step = stepsOf(M.scenario)[0][0]; applyStep(); }
  else if (k === 'step') { M.step = v; applyStep(); }
  else if (k === 'state') { M.state = v; if (M.scenario === 1 && M.step === 'capture-saved') applyStep(); bumpWorld(); }
  else if (k === 'text') M.text = Number(v);
  else M[k] = v;
  syncUrl(); render();
  const again = $(`[data-mk="${k}"]`); if (again) again.focus();
}
function onStripClick(e) {
  const b = e.target.closest('[data-mk-act]'); if (!b) return false;
  const a = b.dataset.mkAct;
  if (a === 'strip') M.strip = M.strip === 'closed' ? 'open' : 'closed';
  if (a === 'restart') applyStep();
  if (a === 'notes') { if (S.view.kind === 'notes') goBack(); else { pushHistory(); S.view = { kind: 'notes' }; S.focusKey = 'notes-h'; } }
  syncUrl(); render();
  if (a !== 'notes') { const again = $(`[data-mk-act="${a}"]`); if (again) again.focus(); }
  return true;
}

/* Click delegation */
document.addEventListener('click', (e) => {
  if (onStripClick(e)) return;
  const el = e.target.closest('[data-act]');
  if (!el || !$('#app').contains(el)) return;
  if (el.getAttribute('aria-disabled') === 'true') {
    const d = el.getAttribute('aria-describedby'); const why = d && $(`#${d}`); announce(why ? why.textContent : 'Not available right now.'); e.preventDefault(); return;
  }
  if (el.tagName === 'A') e.preventDefault();
  const fn = ACT[el.dataset.act]; if (fn) fn(el, e);
});
document.addEventListener('input', onBind);
document.addEventListener('change', (e) => {
  if (e.target.closest('[data-mk]')) onStrip(e); else onBind(e);
});
document.addEventListener('dblclick', (e) => {
  const hit = S.review && S.rv && e.target.closest && e.target.closest('.boxhit, .pin');
  if (hit && $('#app').contains(hit)) { S.rv.sel = Number(hit.dataset.i); S.rv.side = true; S.focusKey = 'rv-c'; render(); }
});
// Every input re-renders, so collapsible disclosures record their open state; toggle does not bubble.
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (d.dataset && d.dataset.note) rqs(d.dataset.note).noteOpen = d.open;
}, true);

/* Keyboard */
function trap(e) {
  const box = $('[data-trap]') || (S.drawer && $('.pane.drawer')); if (!box) return false;
  const f = $$('button:not([disabled]), input:not([disabled]), select, textarea, summary, [tabindex="0"], a[href]', box).filter((x) => x.getClientRects().length);
  if (!f.length) return false;
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && (i <= 0)) { f[f.length - 1].focus(); return true; }
  if (!e.shiftKey && i === f.length - 1) { f[0].focus(); return true; }
  if (i < 0) { f[0].focus(); return true; }
  return false;
}
function gridKey(e, row) {
  const grid = row.closest('[role="treegrid"]'), rows = $$('[role="row"]', grid), i = rows.indexOf(row);
  const move = (j) => { const t = rows[Math.max(0, Math.min(rows.length - 1, j))]; rows.forEach((r) => { r.tabIndex = -1; }); t.tabIndex = 0; t.focus(); ensureVisible(t); };
  const lvl = Number(row.getAttribute('aria-level'));
  switch (e.key) {
    case 'ArrowDown': move(i + 1); return true;
    case 'ArrowUp': move(i - 1); return true;
    case 'Home': move(0); return true;
    case 'End': move(rows.length - 1); return true;
    case 'ArrowRight': if (row.getAttribute('aria-expanded') === 'false') { toggleRow(row); } else if (row.getAttribute('aria-expanded') === 'true') move(i + 1); return true;
    case 'ArrowLeft': if (row.getAttribute('aria-expanded') === 'true') { toggleRow(row); } else if (lvl > 1) { for (let j = i - 1; j >= 0; j -= 1) if (Number(rows[j].getAttribute('aria-level')) < lvl) { move(j); break; } } return true;
    case 'Enter': case ' ': row.click(); return true;
    default: return false;
  }
}
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (e.key === 'Escape') {
    $('#tip').hidden = true;
    if (S.menu) { ACT['menu-close'](); e.preventDefault(); return; }
    if (S.dlg) { closeDialog(); e.preventDefault(); return; }
    if (S.finder.open) { ACT['finder-close'](); e.preventDefault(); return; }
    if (S.drawer) { ACT['drawer-close'](); e.preventDefault(); return; }
    if (S.review && S.rv.pop) { ACT['rv-pop-close'](); e.preventDefault(); return; }
    if (S.review && S.rv.side) { ACT['rv-side-close'](); e.preventDefault(); return; }
    if (S.review && !TEXTUAL(t)) { closeReview(); e.preventDefault(); return; }
    return;
  }
  if (e.key === 'Tab' && ($('[data-trap]') || S.drawer)) { if (trap(e)) e.preventDefault(); return; }
  if (S.review && rvKey(e)) { e.preventDefault(); return; }
  const row = t.closest && t.closest('[role="treegrid"] [role="row"]');
  if (row && t === row && gridKey(e, row)) { e.preventDefault(); return; }
  if (t.matches && t.matches('[role="tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
    const tabs = $$('[role="tab"]', t.closest('[role="tablist"]')), i = tabs.indexOf(t);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[j].click(); e.preventDefault(); return;
  }
  if (t.closest && t.closest('.menu[role="menu"]') && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
    const items = $$('.menu .mi'), i = items.indexOf(t);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[j].focus(); e.preventDefault(); return;
  }
  if (t.dataset && t.dataset.fkey === 'finder-q') {
    const list = finderMatches();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { S.finder.active = Math.max(0, Math.min(list.length - 1, S.finder.active + (e.key === 'ArrowDown' ? 1 : -1))); render(); e.preventDefault(); return; }
    if (e.key === 'Enter' && list[S.finder.active]) { pickFinder(list[S.finder.active]); e.preventDefault(); return; }
  }
  if (t.dataset && t.dataset.sep && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
    const w = t.dataset.sep === 'nav' ? 'navW' : 'rightW', dir = t.dataset.sep === 'nav' ? 1 : -1;
    const lim = t.dataset.sep === 'nav' ? [200, 320] : [260, 480];
    let v = S.layout[w]; if (e.key === 'Home') v = lim[0]; else if (e.key === 'End') v = lim[1]; else v += (e.key === 'ArrowRight' ? 16 : -16) * dir;
    S.layout[w] = Math.max(lim[0], Math.min(lim[1], v)); S.focusKey = t.dataset.fkey; render(); e.preventDefault();
  }
});

/* Pointer: separators and Review */
let SEPDRAG = null;
document.addEventListener('pointerdown', (e) => {
  const sep = e.target.closest('.sep[data-sep]');
  if (sep) { SEPDRAG = { which: sep.dataset.sep, x: e.clientX, w: sep.dataset.sep === 'nav' ? S.layout.navW : S.layout.rightW }; sep.classList.add('dragging'); e.preventDefault(); return; }
  if (S.review) rvPointerDown(e);
});
window.addEventListener('pointermove', (e) => {
  if (SEPDRAG) { const d = e.clientX - SEPDRAG.x; if (SEPDRAG.which === 'nav') S.layout.navW = Math.max(200, Math.min(320, SEPDRAG.w + d)); else S.layout.rightW = Math.max(260, Math.min(480, SEPDRAG.w - d)); render(); return; }
  if (S.review) rvPointerMove(e);
});
window.addEventListener('pointerup', () => { if (SEPDRAG) { SEPDRAG = null; render(); return; } if (S.review) rvPointerUp(); });

/* Tooltips */
function showTip(el) { const tip = $('#tip'), txt = el.dataset.tip; if (!txt) return; tip.textContent = txt; tip.hidden = false; const r = el.getBoundingClientRect(); const w = Math.min(320, tip.offsetWidth); let left = r.left + r.width / 2 - w / 2; left = Math.max(4, Math.min(innerWidth - w - 4, left)); let top = r.bottom + 6; if (top + tip.offsetHeight > innerHeight - 4) top = r.top - tip.offsetHeight - 6; tip.style.left = `${left}px`; tip.style.top = `${top}px`; }
document.addEventListener('mouseover', (e) => { const el = e.target.closest('[data-tip]'); if (el) showTip(el); else $('#tip').hidden = true; });
document.addEventListener('focusin', (e) => { const el = e.target.closest('[data-tip]'); if (el && el.matches(':focus-visible')) showTip(el); else $('#tip').hidden = true; });
document.addEventListener('focusout', () => { $('#tip').hidden = true; });

/* Resize */
const RO = new ResizeObserver(() => {
  const w = Math.round($('#app').clientWidth);
  if (w && w !== CW) { const before = layoutMode(); CW = w; if (layoutMode() !== before) S.drawer = null; render(); }
  else drawDiagrams($('#app'));
});

/* Init */
readUrl();
CW = Math.round($('#app').clientWidth) || 1280;
applyStep();
render();
syncUrl();
RO.observe($('#app'));
window.__r5 = { M, get S() { return S; }, render, applyStep, world, ACT };
