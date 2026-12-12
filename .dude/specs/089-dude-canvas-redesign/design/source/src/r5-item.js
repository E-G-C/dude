/* =====================================================================
   Work item workspace (center) and its provenance (right)
   ===================================================================== */
function oqStats() {
  const l = DATA.r5.oq089.map((q) => ({ ...q, a: q.a || (S.oqAns && S.oqAns[q.n]) || '' , local: !q.a && S.oqAns && S.oqAns[q.n] }));
  return { list: l, n: l.length, ans: l.filter((q) => q.a).length, un: l.filter((q) => !q.a).length };
}
const backLabel = () => { const h = S.history[S.history.length - 1]; if (!h) return null; if (h.view.kind === 'item') { const r = rec(h.view.key); return r ? `${r.n} ${r.title}` : 'Back'; } return { workbench: 'Workbench', inbox: 'Inbox', new: 'New work', specialists: 'Specialists', skills: 'Skills', packs: 'Packs', memory: 'Memory', settings: 'Settings' }[h.dest] || 'Back'; };
const iu = (key) => (S.item[key] ||= { tab: 'overview', tf: 'all', tv: 'board', task: null });

/* Recorded prose (round 4's treatment, restored). What you asked for: lines starting with ">" are the user's words;
   a one-sentence line with a timestamp that ends in ":" and introduces them is provenance; the other paragraphs are
   Dude's notes when the text quotes the user, and plain paragraphs when it doesn't. Hard-wrapped lines join into one
   paragraph; list items and headings keep their own lines. No word is changed. */
const ISO_RE = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})/;
const outsideCode = (s) => String(s).replace(/`[^`]*`/g, ' ');
/* Sentences of a recorded note: split after ".", "!", or "?" followed by a space, keeping abbreviations such as "e.g." whole. */
function sentencesOf(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim(), out = [], re = /[.!?](?=\s)/g;
  let start = 0, m;
  while ((m = re.exec(t))) { const s = t.slice(start, m.index + 1); if (/\b(e\.g|i\.e|etc|vs|cf)\.$/i.test(s)) continue; out.push(s.trim()); start = m.index + 2; }
  if (start < t.length) out.push(t.slice(start).trim());
  return out.filter(Boolean);
}
function intentBlocks(text) {
  const blocks = []; let cur = null;
  for (const line of String(text).split('\n')) {
    if (!line.trim()) { cur = null; continue; }
    const quote = /^>\s?/.test(line), own = /^\s*([-*]\s|\d+\.\s|#{1,6}\s|```)/.test(line);
    const kind = quote ? 'quote' : 'p';
    if (!cur || cur.kind !== kind || own || cur.own) { cur = { kind, own, lines: [] }; blocks.push(cur); }
    cur.lines.push(quote ? line.replace(/^>\s?/, '') : line);
  }
  const quoted = blocks.some((b) => b.kind === 'quote');
  blocks.forEach((b, i) => {
    b.text = b.lines.join(' ').replace(/\s+/g, ' ').trim();
    if (b.kind === 'p' && quoted) b.kind = blocks[i + 1] && blocks[i + 1].kind === 'quote' && /:$/.test(b.text) && ISO_RE.test(outsideCode(b.text)) && sentencesOf(b.text).length === 1 ? 'prov' : 'note';
  });
  return blocks;
}
const timeHtml = (iso) => `<time datetime="${esc(iso)}">${esc(fmtDT(iso))}</time>`;
/* "At <time>, the user wrote:" reads as "You wrote on <date>"; other forms keep every word and only show the
   timestamp as a date. The raw timestamp stays in <time datetime>. */
function provHtml(text) {
  const t = text.replace(/:$/, ''), iso = ISO_RE.source;
  let m = new RegExp(`^(?:At )?(${iso})$`).exec(t);
  if (m) return `You wrote on ${timeHtml(m[1])}`;
  m = new RegExp(`^At (${iso}), (?:(.+?), )?the user (wrote|replied|asked|said|added)(.*)$`).exec(t);
  if (m) return `You ${m[3]}${codeSpans(m[4])} on ${timeHtml(m[1])}${m[2] ? `, ${codeSpans(m[2])}` : ''}`;
  return text.split(/(`[^`]+`)/).map((part) => (/^`[^`]+`$/.test(part) ? `<code>${esc(part.slice(1, -1))}</code>` : esc(part).replace(new RegExp(iso, 'g'), (x) => timeHtml(x)))).join('');
}
function intentHtml(blocks) {
  let out = '', inNote = false;
  for (const b of blocks) {
    if (b.kind === 'quote') { out += `<blockquote>${codeSpans(b.text)}</blockquote>`; inNote = false; }
    else if (b.kind === 'prov') { out += `<p class="ask-prov" data-src="${esc(b.text)}">${provHtml(b.text)}</p>`; inNote = false; }
    else if (b.kind === 'note') { out += `<p class="ask-note">${inNote ? '' : '<span class="ask-nl">Dude\'s note:</span> '}${codeSpans(b.text)}</p>`; inNote = true; }
    else out += `<p>${codeSpans(b.text)}</p>`;
  }
  return out;
}
/* Cut at a word boundary without leaving a code span open. */
function cutText(s, n) {
  let c = s.slice(0, Math.max(1, s.lastIndexOf(' ', n)));
  if ((c.match(/`/g) || []).length % 2) c = c.slice(0, c.lastIndexOf('`'));
  return `${c.replace(/[\s,;:]+$/, '')}…`;
}
/* A completion note's excerpt, verbatim: the last two recorded sentences that name the tester or the reviewer, in
   recorded order ("…" marks a gap). Without them, the first sentence after the settlement line. Never a verdict. */
function noteExcerpt(text) {
  const ss = sentencesOf(text), named = ss.map((s, i) => (/\b(tester|reviewer)s?\b/i.test(s) ? i : -1)).filter((i) => i >= 0);
  if (named.length) { const pick = named.slice(-2); return pick.map((n, j) => (j && n !== pick[j - 1] + 1 ? `… ${ss[n]}` : ss[n])).join(' '); }
  return ss.find((s) => !/^T\d{3}@[a-z0-9]{8} settled\b/.test(s)) || ss[0] || '';
}
const taskKeyIn = (text) => { const m = /\b(T\d{3}@[a-z0-9]{8})\b/.exec(text || ''); return m ? m[1] : ''; };
const evLabel = (kind, text) => (/close/.test(kind) ? (kind === 'close' && /^Feature \d/.test(text) ? 'Feature closed' : 'Task settled') : kind.charAt(0).toUpperCase() + kind.slice(1));
const fmtEvent = (text) => codeSpans(text).replace(/\b(T\d{3}@[a-z0-9]{8})\b/g, '<code>$1</code>');
/* One recorded close event: who and when, the verbatim excerpt, then the full raw text on request. */
function closeNoteHtml([at, kind, text]) {
  const tk = taskKeyIn(text);
  return `<li><div class="nh"><b>${esc(evLabel(kind, text))}${tk && text.startsWith(tk) ? ` <code>${esc(tk.split('@')[0])}</code>` : ''}</b><span>recorded <time datetime="${esc(at)}">${esc(fmtDT(at))}</time> by Dude</span></div>
    <p class="nx"><span class="muted">Excerpt:</span> ${fmtEvent(noteExcerpt(text))}</p>
    <details class="disc"><summary>${ic('chev-right', 'chev')}Full text</summary><div class="dbody"><div class="full">${fmtEvent(text)}</div><p class="hint" style="margin-top:4px">Full text of the ${esc(kind)} event, recorded by Dude</p></div></details></li>`;
}

/* Direct actions over the active Copilot session ----------------------------- */
const ACTIONS = {
  define: { label: 'Define', icon: 'st-defined', prompt: (r) => `@dude define ${r.slug}` },
  ship: { label: 'Ship', icon: 'play', confirm: true, prompt: (r) => `@dude ship ${r.slug}` },
  brainstorm: { label: 'Keep brainstorming', icon: 'comment', text: true, prompt: (r, t) => `@dude brainstorm ${r.slug}: ${t || '<your note>'}` },
  work: { label: (r) => (r.c.d || r.c.p ? 'Continue work' : 'Start work'), icon: 'play', prompt: (r) => `@dude work ${r.slug}` },
  flag: { label: 'Flag', icon: 'flag', text: true, prompt: (r, t) => `@dude flag ${r.slug}${iu(r.key).task ? ` ${iu(r.key).task}` : ''}: ${t || '<what is wrong>'}` },
  reopen: { label: 'Reopen', icon: 'restore', confirm: true, prompt: (r) => `@dude brainstorm ${r.slug}` },
  track: { label: 'Track in Beads', icon: 'epic', confirm: true, prompt: () => '@dude track' },
};
const actLabel = (a, r) => (typeof ACTIONS[a].label === 'function' ? ACTIONS[a].label(r) : ACTIONS[a].label);
function actionsFor(r) {
  if (r.stage === 'resolved') return ['reopen'];
  if (r.stage === 'captured') return ['define', 'ship', 'brainstorm'];
  if (r.stage === 'done') return ['flag'];
  const l = ['work', 'ship', 'flag'];
  if (M.scenario === 3 && r.lane === 'lightweight' && !S.tracked && r.key === K['089']) l.splice(2, 0, 'track');
  return l;
}
/* Session preconditions (sessionWhy, FR-022) come first and apply to every action; item-specific reasons follow. */
function disabledWhy(a, r) {
  const session = sessionWhy();
  if (session) return session;
  if (a === 'work' && r.design && r.design !== 'approved') return 'Waiting on design approval (revision r4) before T002 resumes.';
  if (a === 'work' && r.stage === 'blocked') return r.key === K['094'] ? 'Blocked: T002 waits on the Spec Lead to resolve the spec-gap. Continue work returns when that is settled.' : 'Blocked: a task is waiting on its owner.';
  if (a === 'work' && waitingOn(r).length) return `Waiting on ${waitingOn(r).map((x) => x.n).join(', ')}. Ship ${r.n} to run its prerequisites first.`;
  if (a === 'ship' && r.stage === 'blocked') return 'Ship stops at the same blocker; flag the problem or wait for the owner.';
  return '';
}
/* A blocked action returns before touching any state: no composer, no dialog, no send, nothing queued for later. */
function runAction(key, a, confirmed = false) {
  const r = rec(key), A = ACTIONS[a];
  if (!r || !A) return;
  const why = disabledWhy(a, r);
  if (why) { announce(why); return; }
  const text = (S.actDraft[`${key}:${a}`] || '').trim();
  if (A.text && !text) { S.actOpen = `${key}:${a}`; S.focusKey = `actx:${key}:${a}`; render(); return; }
  if (a === 'ship' && M.scenario === 3 && key === K['087']) { openShipPlan(key); return; }
  if (A.confirm && !confirmed) {
    openDialog('confirmAction', { mode: 'lifecycle', key, a });
    return;
  }
  S.act[key] = { a, phase: 'sending', prompt: A.prompt(r, text) };
  S.actOpen = null;
  render(); announce(`${actLabel(a, r)}: sending to Dude session`);
  go(() => {
    if (M.state === 'uncertain') { S.act[key].phase = 'uncertain'; render(); announce("Delivery couldn't be confirmed. Nothing will be resent."); return; }
    S.act[key].phase = 'working'; render();
    go(() => { const res = actionResult(r, a, text); S.act[key].phase = 'done'; S.act[key].msg = res; S.actDraft[`${key}:${a}`] = ''; bumpWorld(); render(); announce(res.replace(/<[^>]+>/g, '')); });
  });
}
DIALOGS.confirmAction = (d) => {
  /* A precondition can appear while the dialog is open; Confirm then stays disabled with the reason beside it. */
  const blockedFoot = (why, label, icon) => `${why ? `<p class="why-dis" id="cfm-why" role="status">${esc(why)}</p>` : ''}<button type="button" class="btn" data-act="dlg-close" data-fkey="cfm-cancel">Cancel</button><button type="button" class="btn primary" data-act="confirm-action-go" data-fkey="cfm-go"${why ? ' aria-disabled="true" aria-describedby="cfm-why"' : ''}>${ic(icon)}${label}</button>`;
  if (d.mode === 'memory') {
    const [cat, idx] = d.k.split(':');
    const e = memEntries().find((x) => x.cat === cat && x.i === Number(idx));
    const draft = (S.mem.drafts[d.k] || '').trim();
    return {
      title: `Confirm memory update for ${e ? e.label : 'entry'}?`,
      body: `<p>Canvas will send this bounded update request to your Dude session for <code>.dude/memory/${esc(cat)}.md</code>:</p><div class="quote">${esc(draft)}</div><p class="hint">Canvas does not edit memory files directly. The change is reported as applied only after canonical read-back.</p>`,
      foot: blockedFoot(memWhy(d.k), 'Save memory update', 'send'),
    };
  }
  const r = rec(d.key), label = actLabel(d.a, r);
  const desc = {
    ship: `Send a bounded Ship request for <b>${esc(`${r.n} ${r.title}`)}</b> to your Dude session. Dude runs remaining work up to the next gate or stop.`,
    reopen: `Reopen <b>${esc(`${r.n} ${r.title}`)}</b> so it returns to Captured and can be defined or shipped.`,
    track: `Switch <b>${esc(`${r.n} ${r.title}`)}</b> to Tracked execution in Beads. Beads becomes the live task authority and <code>tasks.md</code> becomes a one-way mirror.`,
  }[d.a] || `Send ${esc(label)} for <b>${esc(`${r.n} ${r.title}`)}</b> to your Dude session.`;
  return {
    title: `Confirm: ${esc(label)}`,
    body: `<p>${desc}</p><p class="hint">Cancelling leaves your session and workspace unchanged. Applied state appears only after canonical read-back.</p>`,
    foot: blockedFoot(disabledWhy(d.a, r), esc(label), ACTIONS[d.a].icon),
  };
};
function actionResult(r, a, text) {
  const t = fmtT(new Date(Date.parse(MOCK_NOW) + 60000 * (Object.keys(S.act).length + 2)).toISOString());
  if (a === 'define') {
    if (M.scenario === 2 && r.key === K['089']) { S.defining = 'checkpoint'; return `Dude started defining 089 and paused at a guardrail checkpoint. This is a normal checkpoint, not an error. <button type="button" class="link" data-act="open-req" data-id="guard">Open the checkpoint in Inbox</button>`; }
    return `Dude confirmed: definition of ${esc(r.n)} started at ${t}. Spec, plan, and tasks appear here after Dude writes them; anything it needs from you arrives in Inbox.`;
  }
  if (a === 'ship') return r.stage === 'captured' ? `Dude confirmed Ship for ${esc(r.n)} at ${t}: it defines the item first, then asks you to approve the task plan in Inbox before any work starts.` : `Dude confirmed Ship for ${esc(r.n)} at ${t}: no unrequested prerequisites; remaining tasks run until done or a stop fires.`;
  if (a === 'brainstorm') { const m = /^q(\d+)\s*[:.]/i.exec(text); if (r.key === K['089'] && m) { (S.oqAns ||= {})[m[1]] = text; } return `Dude recorded your note in ${esc(r.n)}'s <code>## Idea</code> at ${t}. Read back from the ledger${r.key === K['089'] && m ? `: question ${m[1]} now shows your answer` : ''}.`; }
  if (a === 'work') {
    if (r.key === K['097']) {
      /* One task per run in this illustration: the run settles the next unsettled task, then stops at the cap. */
      const tasks = r.phases.flatMap((p) => p.tasks), cur = tasks.find((x) => x.st === 'p') || tasks.find((x) => x.st === 'o');
      if (!cur) return `No ready work at ${t}: every task is settled. “No ready work” is not a completion verdict; closeout is a separate step.`;
      (S.taskOver ||= {})[r.key] = { ...(S.taskOver[r.key] || {}), [cur.key]: 'd' };
      S.runs[r.key] = { at: t, cap: 1, settled: cur.key };
      const next = tasks.find((x) => x.key !== cur.key && x.st === 'o');
      return `Run ended at the iteration cap (1 task per run) at ${t}. ${esc(cur.key.slice(0, 4))} settled to Done in this simulated run${next ? `; ${esc(next.key.slice(0, 4))} is open and starts on the next run` : '; every task is now settled'}. A cap stop ends the run, not the feature.`;
    }
    if (r.key === K['089']) return r.design === 'approved' ? `Dude confirmed Work for 089 at ${t}: your approval of r4 is recorded, so T002 continues. Results appear after the run; Refresh rereads them.` : `Run stopped at ${t}: T002 needs design approval first (human gate). Review revision r4 to continue.`;
    return `Dude confirmed Work for ${esc(r.n)} at ${t}. Results appear after the run; Refresh rereads them.`;
  }
  if (a === 'flag') return `Dude routed your report at ${t} as <b>plan-gap</b> to the Spec Lead. Read back: ${esc(r.n)}'s log shows the flag. Flag changes no definition by itself.`;
  if (a === 'reopen') { S.reopened = true; return `Reopened at ${t}: ${esc(r.n)} is captured again. Define and Ship are available.`; }
  if (a === 'track') { S.tracked = true; S.wb.group = 'epics'; return `Tracked execution is on (${t}). Beads is now the live authority for 089 and 087 under epic ${BEADS.epic.id}; their tasks.md files become one-way mirrors.`; }
  return 'Done.';
}
/* Feature sub-tabs (persisted per item in iu(r.key).tab) ---------------------- */
function itemTabs(r) {
  const tabs = [{ id: 'overview', label: 'Overview', badge: '' }];
  if (r.phases.length) tabs.push({ id: 'tasks', label: 'Tasks', badge: `${r.c.d}/${r.c.total}` });
  if (r.kind === 'feature') tabs.push({ id: 'spec', label: 'Spec & Plan', badge: '' });
  if ((M.scenario === 3 && r.key === K['089']) || r.design) {
    tabs.push({ id: 'design', label: 'Design', badge: S.designApproved ? 'Approved' : 'Proposed' });
  }
  const ev = eventsOf(r);
  tabs.push({ id: 'activity', label: 'Activity', badge: ev.length ? String(ev.length) : '' });
  return tabs;
}
function activeItemTab(r) {
  const u = iu(r.key), tabs = itemTabs(r);
  if (!tabs.some((t) => t.id === u.tab)) u.tab = 'overview';
  return { cur: u.tab, tabs };
}

/* Overflow menu for secondary feature actions (keeps the status card uncluttered) */
MENUS.itemMore = {
  label: 'More work actions',
  items: () => {
    const r = S.view.kind === 'item' ? rec(S.view.key) : null;
    if (!r) return [];
    const list = [];
    const add = (a) => {
      const why = disabledWhy(a, r);
      const label = actLabel(a, r);
      list.push(`<button type="button" class="mi${why ? ' is-dis' : ''}" role="menuitem" data-act="item-menu-action" data-a="${a}" data-key="${esc(r.key)}" data-fkey="im:${a}"${why ? ` aria-disabled="true" aria-describedby="im-why-${a}"` : ''} tabindex="-1">${ic(ACTIONS[a].icon)}<span class="mi-col"><span>${esc(label)}</span>${why ? `<span class="mi-sub" id="im-why-${a}">${esc(why)}</span>` : ''}</span></button>`);
    };
    if (r.phases.length && r.stage !== 'done') add('work');
    if (r.stage !== 'done' && r.stage !== 'resolved') add('ship');
    if (M.scenario === 3 && r.lane === 'lightweight' && !S.tracked && r.key === K['089']) add('track');
    if (list.length) list.push('<div class="msep" role="separator"></div>');
    add('flag');
    return list;
  },
};

/* Unified "Current status & next step" hero card (replaces both old Next bar and redundant Execution table) */
function statusCardHtml(r) {
  const st = S.act[r.key];
  const allTasks = r.phases.flatMap((p) => p.tasks);
  const activeTask = allTasks.find((t) => t.st === 'p');
  const nextOpen = allTasks.find((t) => t.st === 'o');
  const run = S.runs[r.key];
  const wait = waitingOn(r);
  const allInbox = reqsFor(r.key);
  const otherInbox = allInbox.filter((q) => q.id !== 'preview');
  const blkInbox = allInbox.filter((q) => q.blocking);
  const designGate = Boolean(r.design && r.design !== 'approved');
  const designApproved = Boolean(r.design === 'approved');
  const def = M.scenario === 2 && r.key === K['089'] ? S.defining : null;
  const laneText = r.lane === 'tracked' ? `${LANE.tracked} (tasks.md is a one-way mirror)` : LANE[r.lane];
  const ms = DATA.milestones[r.key] || [];
  const closeDate = ms[4] ? fmtD(ms[4]) : ms[3] ? fmtD(ms[3]) : '';

  let glyphKind = 'cur', headline = '', whoActs = '', contextHtml = '', inboxLine = '', primaryBtns = '', extraWhys = '', promptAct = 'work';
  /* A session-level reason is shared by every blocked button, so it appears once; item-specific reasons stay per button. */
  const sessWhy = sessionWhy();
  let sessUsed = false;
  const actBtn = (a, isPrimary = false) => {
    const why = disabledWhy(a, r);
    let id = '';
    if (why && why === sessWhy) { id = 'why-session'; sessUsed = true; }
    else if (why) { id = `why-${a}`; extraWhys += `<p class="why-dis" id="${id}">${ic('info')} <b>${esc(actLabel(a, r))}:</b> ${esc(why)}</p>`; }
    return `<button type="button" class="btn${isPrimary && !why ? ' primary' : ''}" data-act="action" data-a="${a}" data-key="${esc(r.key)}" data-fkey="act:${a}"${why ? ` aria-disabled="true" aria-describedby="${id}"` : ''}>${ic(ACTIONS[a].icon)}${esc(actLabel(a, r))}</button>`;
  };
  const moreBtn = () => `<button type="button" class="btn" data-act="menu" data-v="itemMore" data-fkey="item-more" aria-haspopup="menu" aria-expanded="${Boolean(S.menu && S.menu.id === 'itemMore')}"><span>More actions</span>${ic('chev-down')}</button>`;
  const tasksBtn = () => `<button type="button" class="btn" data-act="item-tab" data-key="${esc(r.key)}" data-tab="tasks" data-fkey="sc-tasks">${ic('board')}Open Tasks board</button>`;

  if (designGate) {
    glyphKind = 'gate';
    headline = 'Waiting on you: review & approve design (r4)';
    whoActs = 'You';
    contextHtml = `Execution paused at ${activeTask ? esc(activeTask.key.slice(0, 4)) : 'T002'} until revision r4 is approved. Lane: ${esc(laneText)}.`;
    if (otherInbox.length) inboxLine = `<p class="sc-inbox">${ic('inbox')}<span>Plus ${plural(otherInbox.length, 'open item')} in Inbox for ${esc(r.n)}.</span></p>`;
    primaryBtns = `<button type="button" class="btn primary" data-act="review-open" data-fkey="sc-review">${ic('pen')}Review revision r4</button>`
      + (otherInbox.length ? `<button type="button" class="btn" data-act="open-req" data-id="${otherInbox[0].id}" data-fkey="sc-inbox">${ic('inbox')}Open Inbox (${otherInbox.length})</button>` : '')
      + moreBtn();
    promptAct = 'work';
  } else if (designApproved && r.stage === 'progress') {
    if (blkInbox.length) {
      glyphKind = 'gate';
      headline = 'Next: answer Inbox or continue T002';
      whoActs = 'You';
      contextHtml = `Your approval of revision r4 is recorded. Answer ${plural(blkInbox.length, 'open Inbox item')} before ${activeTask ? esc(activeTask.key.slice(0, 4)) : 'T002'} resumes. Lane: ${esc(laneText)}.`;
      primaryBtns = `<button type="button" class="btn primary" data-act="open-req" data-id="${blkInbox[0].id}" data-fkey="sc-inbox">${ic('inbox')}Open Inbox (${blkInbox.length})</button>${tasksBtn()}${moreBtn()}`;
    } else {
      glyphKind = 'cur';
      headline = `Next: continue ${activeTask ? activeTask.key.slice(0, 4) : 'T002'}`;
      whoActs = 'You';
      contextHtml = `Your approval of revision r4 is recorded and the design gate is clear. ${r.c.d} of ${r.c.total} tasks done · ${esc(laneText)}.`;
      primaryBtns = `${actBtn('work', true)}${tasksBtn()}${moreBtn()}`;
    }
    promptAct = 'work';
  } else if (r.stage === 'blocked') {
    glyphKind = 'blk';
    const is94 = r.key === K['094'];
    headline = is94 ? 'Blocked on Spec Lead (spec-gap on T002)' : 'Blocked on task owner';
    whoActs = is94 ? BLOCKER_094.owner : 'Task owner';
    contextHtml = `${is94 ? codeSpans(BLOCKER_094.text) : 'A task is waiting on its owner.'} Lane: ${esc(laneText)}.`;
    primaryBtns = `${actBtn('flag', true)}${tasksBtn()}${actBtn('work', false)}`;
    promptAct = 'flag';
  } else if (r.stage === 'progress') {
    glyphKind = 'cur';
    if (run) {
      headline = `Paused at iteration cap (${run.cap} task per run) · ${run.settled.slice(0, 4)} settled`;
      whoActs = 'You';
      contextHtml = `Ended at ${esc(run.at)} (simulated). ${r.c.d} of ${r.c.total} tasks done${nextOpen ? `; ${esc(nextOpen.key.slice(0, 4))} is open for the next run` : ''}. Lane: ${esc(laneText)}.`;
    } else {
      headline = `In progress: ${activeTask ? activeTask.key.slice(0, 4) : 'Execution'}`;
      whoActs = 'Coder, then Tester and Reviewer';
      contextHtml = `${r.c.d} of ${r.c.total} tasks done · ${esc(laneText)}.`;
    }
    primaryBtns = `${actBtn('work', true)}${tasksBtn()}${actBtn('flag', false)}`;
    promptAct = 'work';
  } else if (r.stage === 'captured') {
    if (def === 'checkpoint') {
      glyphKind = 'gate';
      headline = 'Waiting on you: guardrail checkpoint in Inbox';
      whoActs = 'You';
      contextHtml = `Definition paused at a normal guardrail checkpoint. Lane: ${esc(laneText)}.`;
      primaryBtns = `<button type="button" class="btn primary" data-act="open-req" data-id="guard" data-fkey="sc-inbox">${ic('inbox')}Open checkpoint in Inbox</button>${actBtn('define', false)}${actBtn('ship', false)}${actBtn('brainstorm', false)}`;
    } else if (wait.length) {
      glyphKind = 'wait';
      headline = `Captured · waiting on ${wait.map((x) => x.n).join(', ')}`;
      whoActs = 'You';
      contextHtml = `Declared prerequisite must finish first. Ship ${esc(r.n)} to review the ordered plan. Lane: ${esc(laneText)}.`;
      primaryBtns = `${actBtn('ship', true)}${actBtn('define', false)}${actBtn('brainstorm', false)}`;
    } else {
      glyphKind = 'cur';
      headline = 'Captured · ready to define or brainstorm';
      whoActs = 'You';
      contextHtml = `${r.key === K['089'] ? `${oqStats().ans} of ${oqStats().n} recorded questions answered · ` : ''}${esc(laneText)}.`;
      primaryBtns = `${actBtn('define', true)}${actBtn('ship', false)}${actBtn('brainstorm', false)}`;
    }
    promptAct = 'define';
  } else if (r.stage === 'defined') {
    glyphKind = 'cur';
    headline = 'Defined · ready to start work';
    whoActs = 'You';
    contextHtml = `0 of ${r.c.total} tasks done · ${esc(laneText)}.`;
    primaryBtns = `${actBtn('work', true)}${tasksBtn()}${actBtn('ship', false)}${actBtn('flag', false)}`;
    promptAct = 'work';
  } else if (r.stage === 'done') {
    glyphKind = 'done';
    headline = `Completed · ${r.c.d} of ${r.c.total} tasks done`;
    whoActs = 'Closed';
    contextHtml = `${r.illus ? 'Settled in simulated runs; Scenario 4 shows the real closeout record.' : `${closeDate ? `Closed ${esc(closeDate)} · ` : ''}${esc(laneText)}.`} <button type="button" class="link" data-act="scroll-to" data-target="s-c" data-fkey="sc-closeout">Closeout &amp; Retrospective</button>`;
    primaryBtns = `${r.phases.length ? tasksBtn() : ''}${actBtn('flag', false)}`;
    promptAct = 'flag';
  } else {
    glyphKind = 'res';
    headline = 'Closed';
    whoActs = 'Closed';
    contextHtml = 'Closed without a definition package. Closing does not mean the work was implemented. Reopening returns it to Captured.';
    primaryBtns = actBtn('reopen', true);
    promptAct = 'reopen';
  }

  const open = S.actOpen && S.actOpen.startsWith(`${r.key}:`) ? S.actOpen.split(':').pop() : null;
  const openWhy = open ? disabledWhy(open, r) : '';
  const composer = open ? `<div class="field" style="margin-top:10px"><label class="lab" for="actx">${open === 'flag' ? `Describe the problem${iu(r.key).task ? ` (task ${iu(r.key).task.slice(0, 4)} included)` : ''}` : 'Your note for Dude'}</label>
    <textarea class="input" id="actx" rows="3" data-bind="act-draft" data-k="${esc(`${r.key}:${open}`)}" data-fkey="actx:${esc(r.key)}:${open}" placeholder="${open === 'flag' ? 'Plain words are fine; Dude classifies it' : 'For example: Q3: yes, show kind and stage now'}">${esc(S.actDraft[`${r.key}:${open}`] || '')}</textarea>
    <div class="row-actions" style="margin-top:4px"><button type="button" class="btn primary" data-act="action" data-a="${open}" data-key="${esc(r.key)}" data-fkey="act-send"${openWhy ? ' aria-disabled="true" aria-describedby="actx-why"' : ''}>${ic('send')}Send to Dude</button><button type="button" class="btn quiet" data-act="act-cancel" data-fkey="act-cancel">Cancel</button><span class="hint"${openWhy ? ' id="actx-why"' : ''}>${openWhy ? `${esc(openWhy)} Your text stays here.` : 'Sends once to your active Copilot session.'}</span></div></div>` : '';
  const prompt = st ? st.prompt : ACTIONS[open || promptAct].prompt(r, S.actDraft[`${r.key}:${open || promptAct}`]);
  let status = '';
  if (st) {
    const msg = st.phase === 'uncertain' ? `<div class="note err">${ic('warn')}<span><b>Delivery uncertain.</b> Canvas couldn't confirm Dude received “${esc(actLabel(st.a, r))}”. It will not resend. Ask Dude in chat whether it arrived before trying again.</span></div>`
      : st.phase === 'done' ? `<div class="note">${ic('check')}<span><b>Confirmed &amp; read back.</b> ${st.msg}</span></div>`
      : `<p class="astat-msg">${st.phase === 'sending' ? 'Sending to your Dude session…' : 'Dude is working in your chat session. You can keep using Canvas.'}</p>`;
    status = `<div class="astat" role="status" aria-live="polite">${handoffStepper(st.phase)}${msg}</div>`;
  }
  if (sessUsed) extraWhys = `<p class="why-dis" id="why-session">${ic('info')} ${esc(sessWhy)}${sessionWhyInInbox() ? ' <button type="button" class="link" data-act="nav" data-v="inbox" data-fkey="why-inbox">Open Inbox</button>' : ''}</p>${extraWhys}`;

  return `<section class="nab status-card" aria-labelledby="nab-h">
    <div class="sc-head">
      <div class="sc-title-row">${glyph(glyphKind)}<h3 class="sc-title" id="nab-h">${esc(headline)}</h3></div>
      <span class="sc-who">Who acts: ${esc(whoActs)}</span>
    </div>
    <p class="sc-ctx">${contextHtml}</p>
    ${inboxLine}
    <div class="nab-btns">${primaryBtns}</div>
    ${extraWhys}${composer}${status}
    <details class="disc sprompt"><summary>${ic('chev-right', 'chev')}Session prompt</summary><div class="dbody" style="margin-left:0"><p class="hint">Canvas sends this to your active Copilot session; it never hides what it sends.${connected() ? '' : ' While disconnected you can run it in chat yourself.'}</p><pre>${esc(prompt)}</pre></div></details>
  </section>`;
}

function stopWaysHtml() {
  return `<details class="disc" style="margin-top:12px"><summary>${ic('chev-right', 'chev')}Other ways a run stops</summary><div class="dbody"><dl class="kv">
    <dt>Iteration cap</dt><dd>The run did its budgeted tasks and ended. Continue work starts a new run.</dd>
    <dt>No ready work</dt><dd>Nothing is ready (for example, everything waits on a prerequisite). This is not a completion verdict.</dd>
    <dt>Terminal stop</dt><dd><b>Run ended; task remains in progress.</b> The owner settles the task. A new Work or Ship request needs fresh admission; there is no Resume for the old run.</dd>
    <dt><code>test-failure</code></dt><dd>Verification failed; the Coder revises, the Tester reruns.</dd>
    <dt><code>external-dependency</code></dt><dd>Waiting on something outside Dude (a release, an account). It reaches Inbox only if a current request asks you.</dd></dl></div></details>`;
}

/* Sections -------------------------------------------------------------------- */
function intentSec(r) {
  const it = intentOf(r);
  if (!it || !it[0]) return `<section class="sec" aria-labelledby="s-ask"><div class="sec-h"><h2 id="s-ask">What you asked for</h2></div><p class="hint">No <code>## Idea</code> text in this read.</p></section>`;
  const [text, trunc] = it, full = S.intentFull === r.key, lim = centerW() < 420 ? 260 : 900, long = text.length > lim + 40;
  let blocks = intentBlocks(text);
  if (long && !full) {
    /* The opening blocks up to about lim characters; a provenance line only appears with its quote. */
    const shown = []; let budget = lim;
    for (const b of blocks) {
      if (budget <= 0) break;
      if (b.kind === 'prov') { shown.push(b); continue; }
      if (b.text.length <= budget) { shown.push(b); budget -= b.text.length; continue; }
      if (budget >= 40 || !shown.some((x) => x.kind !== 'prov')) shown.push({ ...b, text: cutText(b.text, budget) });
      budget = 0;
    }
    while (shown.length && shown[shown.length - 1].kind === 'prov') shown.pop();
    blocks = shown;
  }
  return `<section class="sec" aria-labelledby="s-ask"><div class="sec-h"><h2 id="s-ask">What you asked for</h2><span class="hint">From <code>## Idea</code> in ${esc(r.key)} · read ${fmtD(READ_AT)}</span></div>
    <div class="ask-t" id="ask-${esc(r.n)}">${intentHtml(blocks)}</div>${long ? `<button type="button" class="link tl" data-act="intent-full" data-key="${esc(r.key)}" aria-expanded="${full}" aria-controls="ask-${esc(r.n)}" data-fkey="intent-full">${full ? 'Show less' : 'Show all'}</button>` : ''}${trunc && (full || !long) ? '<p class="hint">The read shortened this text; the rest is in the work record.</p>' : ''}</section>`;
}
function questionsSec(r, compact = false) {
  if (r.key !== K['089']) return r.stage === 'captured' ? `<section class="sec" aria-labelledby="s-q"><div class="sec-h"><h2 id="s-q">Recorded questions</h2></div><p class="hint">None recorded in this read.</p></section>` : '';
  const s = oqStats();
  const inner = `<p class="qual" style="margin-bottom:8px">${ic('info')}<span>Recorded in 089's ledger. These are not Inbox items: nothing waits on you until Dude asks. Answer any of them with Keep brainstorming.</span></p>
    <ol class="plain qa">${s.list.map((q) => `<li><span class="qn">Q${q.n}</span><span class="qq">${esc(q.q)}</span>${q.a ? `<span class="qs ans">${q.local ? '<b>Your note, read back:</b> ' : '<b>Answered:</b> '}${esc(q.a)}</span>` : `<span class="qs un">${glyph('up').replace('tg-g', 'tg-g ic')}Unanswered <button type="button" class="link tl" data-act="answer-q" data-n="${q.n}" data-fkey="ansq:${q.n}">Answer in a note</button></span>`}</li>`).join('')}</ol>
    <h3 class="lab" style="margin-top:12px">Assumptions</h3><p class="hint">${esc(DATA.r5.assumptions089)}</p>`;
  if (compact) {
    return `<section class="sec" aria-labelledby="s-q"><details class="disc"><summary id="s-q" data-fkey="q-disc">${ic('chev-right', 'chev')}Recorded questions and assumptions (${s.ans} answered · ${s.un} unanswered)</summary><div class="dbody" style="margin-left:0">${inner}</div></details></section>`;
  }
  return `<section class="sec" aria-labelledby="s-q"><div class="sec-h"><h2 id="s-q">Recorded questions and assumptions</h2><span class="hint">${s.ans} answered · ${s.un} unanswered</span></div>${inner}</section>`;
}

/* Tasks tab: 3-way View Switcher (Board Kanban default, Checklist, Flow DAG) + canonical task detail */
const phaseShort = (name) => { const m = /^(Phase\s+\d+)/i.exec(name || ''); return m ? m[1] : name; };
function featureKanbanHtml(r, u) {
  const cols = { o: [], p: [], b: [], d: [] };
  r.phases.forEach((p) => p.tasks.forEach((t) => cols[t.st].push({ ...t, phase: p.name })));
  const colDefs = [['o', 'Open', 'st-open'], ['p', 'In progress', 'st-progress'], ['b', 'Blocked', 'st-blocked'], ['d', 'Done', 'check']];
  const card = (t) => {
    const sel = u.task === t.key;
    const dep = t.deps.length ? `After ${t.deps.map((d) => d.slice(0, 4)).join(', ')}` : '';
    const blk = t.st === 'b' ? (r.key === K['094'] && t.key === BLOCKER_094.task ? BLOCKER_094.type : 'Blocked') : '';
    const aria = `${t.key.slice(0, 4)}, ${TASK_WORD[t.st]}, ${phaseShort(t.phase)}${dep ? `, ${dep}` : ''}${blk ? `, ${blk}` : ''}: ${t.title}. Open task detail.`;
    return `<li><button type="button" class="fkcard${sel ? ' is-sel' : ''}" data-act="task-pick" data-key="${esc(r.key)}" data-t="${esc(t.key)}" data-fkey="kb:${esc(t.key)}"${sel ? ' aria-current="true"' : ''} aria-label="${esc(aria)}">
      <span class="fkcard-h"><span class="mono fkcard-k">${esc(t.key.slice(0, 4))}</span><span class="fkcard-ph">${esc(phaseShort(t.phase))}</span>${t.par ? '<span class="fkcard-par">[P]</span>' : ''}</span>
      <span class="fkcard-t">${codeSpans(t.title)}</span>
      ${dep || blk ? `<span class="fkcard-m">${dep ? `<span class="fkcard-dep">${esc(dep)}</span>` : ''}${blk ? `<span class="fkcard-blk tone-blocked">${esc(blk)}</span>` : ''}</span>` : ''}
    </button></li>`;
  };
  return `<div class="fkanban" role="region" aria-label="Task Kanban board for ${esc(`${r.n} ${r.title}`)}">
    ${colDefs.map(([k, l, i]) => `<section class="fkcol" data-col="${k}" aria-labelledby="fkc-${k}"><h3 id="fkc-${k}">${ic(i)}<span>${l}</span><span class="pill" style="margin-left:auto">${cols[k].length}</span></h3><ul>${cols[k].length ? cols[k].map(card).join('') : '<li class="fkempty">No tasks</li>'}</ul></section>`).join('')}
  </div>
  <p class="hint" style="margin-top:8px">Select a card to inspect its instruction, writers, and verification. Task states come from ${r.lane === 'tracked' ? 'Beads (tasks.md is a one-way mirror)' : 'tasks.md'}; Dude updates them.</p>`;
}

function tasksSec(r) {
  if (!r.phases.length) return '';
  const u = iu(r.key), c = r.c;
  const view = ['board', 'checklist', 'flow'].includes(u.tv) ? u.tv : 'board';
  const F = [['all', 'All', c.total], ['o', 'Open', c.o], ['p', 'In progress', c.p], ['b', 'Blocked', c.b], ['d', 'Done', c.d]];
  const list = r.phases.map((p) => ({ ...p, tasks: p.tasks.filter((t) => u.tf === 'all' || t.st === u.tf) })).filter((p) => p.tasks.length);
  const shownN = list.reduce((a, p) => a + p.tasks.length, 0), fName = (F.find((f) => f[0] === u.tf) || [])[1];
  const viewSwitch = `<div class="seg" role="group" aria-label="Task view">
    <button type="button" aria-pressed="${view === 'board'}" data-act="tv" data-v="board" data-key="${esc(r.key)}" data-fkey="tv:board">${ic('board')}Board</button>
    <button type="button" aria-pressed="${view === 'checklist'}" data-act="tv" data-v="checklist" data-key="${esc(r.key)}" data-fkey="tv:checklist">${ic('list')}Checklist</button>
    <button type="button" aria-pressed="${view === 'flow'}" data-act="tv" data-v="flow" data-key="${esc(r.key)}" data-fkey="tv:flow">${ic('diagram')}Flow</button>
  </div>`;
  const filterBar = view === 'board' ? '' : `<div class="seg" role="group" aria-label="Filter tasks">${F.map(([v, l, n]) => `<button type="button" aria-pressed="${u.tf === v}" data-act="tf" data-v="${v}" data-key="${esc(r.key)}" data-fkey="tf:${v}">${l} <span class="cnt">${n}</span></button>`).join('')}</div>`;
  const ctl = `<div class="tasks-ctl">${viewSwitch}${filterBar}</div>
    ${view !== 'board' && u.tf !== 'all' ? `<p class="flt-cap" role="status">${ic('filter')}<span>Showing ${shownN} of ${plural(c.total, 'task')} matching ${esc(fName)}, in ${view === 'flow' ? 'the flow diagram' : 'the checklist'}.</span> <button type="button" class="link tl" data-act="tf" data-v="all" data-key="${esc(r.key)}" data-fkey="tf-clear">Show all tasks</button></p>` : ''}`;
  let body;
  if (view === 'board') body = featureKanbanHtml(r, u);
  else if (view === 'flow') body = shownN ? taskDag(r, { sel: u.task, only: u.tf }) : `<p class="empty">No tasks are ${esc(fName.toLowerCase())}.</p>`;
  else body = `<div class="tlist">${list.map((p) => `<div class="phase-h"><span>${esc(p.name)}</span>${progHtml(counts({ phases: [r.phases.find((x) => x.name === p.name)] }), 80)}</div>${p.tasks.map((t) => `<button type="button" class="trow" data-act="task-pick" data-key="${esc(r.key)}" data-t="${esc(t.key)}" data-fkey="tr:${esc(t.key)}"${u.task === t.key ? ' aria-current="true"' : ''}><span class="tk">${esc(t.key.slice(0, 4))}</span><span class="tt">${codeSpans(t.title)}</span><span class="ts">${taskSt(t.st)}<span>${t.deps.length ? `After ${t.deps.map((d) => d.slice(0, 4)).join(', ')}` : 'No dependencies'}</span>${t.par ? '<span>[P] parallel</span>' : ''}</span></button>`).join('')}`).join('') || `<p class="empty">No tasks are ${esc((fName || '').toLowerCase())}.</p>`}</div>`;
  return `<section class="sec tab-sec" aria-labelledby="s-t"><div class="sec-h"><h2 id="s-t">Tasks</h2><span class="hint">${progText(c)} · ${r.illus && r.key === K['089'] ? 'illustrative tasks' : `tasks.md read ${LATER_READ}`}${r.lane === 'tracked' ? ' · mirror of Beads' : ''}</span></div>${ctl}${body}${u.task ? taskDetail(r, u.task) : ''}</section>`;
}
const GLYPH_OF = { d: 'x', p: '~', b: '!', o: ' ' }; // tasks.md state glyphs (dude-lightweight-execution)
function taskDetail(r, tkey) {
  const t = taskOf(r, tkey); if (!t) return '';
  const real = T097[tkey], sim = simSettled(r, tkey);
  /* Evidence belongs to a task only when it is Done here and its close is inside the events this view shows. */
  const ev = t.st === 'd' && !sim ? eventsOf(r).filter(([, kind, text]) => text.includes(tkey) && /close/.test(kind)) : [];
  const shown = r.illus ? GLYPH_OF[t.st] : real && real.glyph, cutNote = r.illus && real && (t.st !== 'd' || sim);
  const canon = real ? `- [${shown}] ${real.key} ${real.tag} ${real.instr}\n    deps: ${real.deps.join(' ')}\n    Writers:\n${real.writers.map((w) => `        - \`${w}\``).join('\n')}\n    Verification: ${real.verification}\n    Covers: ${real.covers}${real.scope ? `\n    Scope notes: ${real.scope}` : ''}` : '';
  const noEv = sim ? `<p class="hint" style="margin-top:6px">Settled by this page's simulated run at ${esc(S.runs[r.key] ? S.runs[r.key].at : '')}. A simulated run records no tester or reviewer evidence; Scenario 4 shows ${esc(r.n)}'s real completion record.</p>`
    : r.illus && t.st !== 'd' ? `<p class="hint" style="margin-top:6px">Not settled at this illustrative cut, so no completion evidence is shown. Scenario 4 shows the real record.</p>`
    : t.st === 'd' ? '<p class="hint" style="margin-top:6px">No close event for this task in the log read.</p>' : '';
  return `<div class="tdetail" role="region" aria-labelledby="td-h">
    <div class="td-top"><h3 id="td-h" tabindex="-1" data-fkey="td-h"><span class="mono">${esc(tkey)}</span> · ${esc(TASK_WORD[t.st])}</h3><button type="button" class="btn quiet" data-act="task-close" data-key="${esc(r.key)}" data-fkey="td-close">${ic('close')}Close task detail</button></div>
    <p class="hint" style="margin-bottom:6px">${esc(t.phase)} · ${t.deps.length ? `Depends on ${t.deps.join(', ')}` : 'No dependencies'}</p>
    <p class="prose">${codeSpans(real ? real.instr : t.title)}</p>
    ${real ? `<dl class="kv" style="margin-top:10px"><dt>Verification</dt><dd>${codeSpans(real.verification)}</dd><dt>Covers</dt><dd>${esc(real.covers)}</dd>${real.scope ? `<dt>Scope notes</dt><dd>${esc(real.scope)}</dd>` : ''}</dl>
      <details class="disc" style="margin-top:8px"><summary>${ic('chev-right', 'chev')}Writers (${real.writers.length} exact files)</summary><div class="dbody"><ul class="writers">${real.writers.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div></details>
      <details class="disc"${cutNote ? ' open' : ''}><summary>${ic('chev-right', 'chev')}Canonical unit (read-only)</summary><div class="dbody" style="margin-left:0">${cutNote ? `<p class="qual" style="margin:4px 0">${ic('info')}<span>Illustrative active cut of 097's canonical unit; real repo tasks are complete. The glyph shows this scenario's state, <code>[${shown}]</code>; every other word is the file's.</span></p>` : ''}<pre class="quote" style="font:var(--t-xs)/1.5 var(--d-font-mono);margin:4px 0">${esc(canon)}</pre><p class="hint">From ${esc(DATA.r5.tasks097.path)} · ${esc(DATA.r5.tasks097.sha.slice(0, 19))}… · read Dec 9. Dude changes state glyphs; edit descriptions only in the file.</p></div></details>`
    : `<p class="hint" style="margin-top:6px">${r.illus && r.key === K['089'] ? 'Illustrative task.' : 'Title from the tasks.md read, truncated to 160 characters; the full unit lives in the file.'}</p>`}
    ${ev.length ? `<h4 class="lab" style="margin-top:10px">Completion evidence</h4><ul class="notes-l">${ev.map(closeNoteHtml).join('')}</ul><p class="hint" style="margin-top:6px">Attributed to autonomous Work in the item log; the excerpt quotes the record and is not a verdict.</p>` : noEv}
  </div>`;
}
function packageSec(r) {
  if (!r.specPath) return '';
  const dir = r.specPath.replace('/spec.md', '/');
  const ex = r.key === K['097'] ? DATA.excerpt097 : null;
  const specFiles = [
    ['spec.md', `${dir}spec.md`, 'User outcome, requirements, and acceptance criteria'],
    ['plan.md', `${dir}plan.md`, 'Architecture, file boundaries, and execution phases'],
    ['tasks.md', `${dir}tasks.md`, `${r.c.total} canonical executable units`],
  ];
  return `<section class="sec tab-sec" aria-labelledby="s-p"><div class="sec-h"><h2 id="s-p">Spec &amp; Plan</h2><span class="hint"><code>${esc(dir)}</code></span></div>
    ${ex ? ['spec', 'plan'].map((k) => {
      const lines = ex[k].text.split('\n').length;
      return `<details class="disc" open style="margin-bottom:10px"><summary>${ic('chev-right', 'chev')}${k === 'spec' ? 'Spec' : 'Plan'} excerpt · <code>${esc(ex[k].path)}</code> <span class="hint">(${lines} lines)</span></summary><div class="dbody"><div class="quote" style="font-size:var(--t-sm)">${esc(ex[k].text)}</div><p class="hint" style="margin-top:4px">${esc(ex[k].sha.slice(0, 19))}… · bounded excerpt, read Dec 8</p></div></details>`;
    }).join('')
      : `<dl class="kv" style="margin-bottom:10px">${specFiles.map(([name, path, desc]) => `<dt><code>${esc(name)}</code></dt><dd><code>${esc(path)}</code><br><span class="hint">${esc(desc)}</span></dd>`).join('')}</dl><p class="hint">spec.md, plan.md, and tasks.md exist${r.illus ? ' (illustrative)' : ''}. This mock reads full spec and plan text only for 097.</p>`}</section>`;
}
/* Design rounds and their sealed feedback. Round 3's record is the real 089 log line; round 2's markup is
   illustrative; round 4's appears once you send annotations in this page. */
const ROUNDS = [
  { id: 'r4', n: 4, label: 'Round 4 (canonical)', path: '.dude/specs/089-dude-canvas-redesign/design/dude-canvas-r4.html', state: 'r4 · current' },
  { id: 'r3', n: 3, label: 'Round 3', path: 'design/variants/dude-canvas-fresh-v3.html', state: 'Preserved' },
  { id: 'r2', n: 2, label: 'Round 2', path: 'design/variants/dude-canvas-r2.html', state: 'Preserved' },
  { id: 'r1', n: 1, label: 'Round 1', path: 'design/variants/dude-canvas-r1.html', state: 'Preserved' },
];
const SEALED_R2 = { at: '2026-12-08T14:05:00Z', submission: 'sub-089-r2-01', anns: [
  { tool: 'box', x: 236, y: 96, w: 548, h: 150, target: 'Workbench rows', comment: 'Rows run together. Group them so captured ideas and active work read apart.' },
  { tool: 'comment', x: 150, y: 104, comment: '“Needs you” reads like an error. Use a calmer one-word label.' },
  { tool: 'comment', x: 1040, y: 24, comment: 'Keep Refresh visible at every width.' },
  { tool: 'box', x: 816, y: 64, w: 268, h: 120, target: 'Inspector', comment: 'The inspector repeats the row title; show what changed instead.' },
  { tool: 'comment', x: 700, y: 262, comment: 'Show progress as a bar, not only a count.' },
  { tool: 'comment', x: 150, y: 176, comment: '“Team 19” is unclear; say what the number counts.' }] };
const r3Record = () => (DATA.events[K['089']] || []).find(([, , text]) => /rejection of round 2 and round 3/.test(text)) || null;
function sealedOf(id) {
  if (id === 'r3') { const e = r3Record(); return e ? { kind: 'chat', at: e[0], text: e[2], real: true } : null; }
  if (id === 'r2') return { kind: 'markup', ...SEALED_R2, notes: '', real: false };
  if (id === 'r4' && S.rvSentSnap) return { kind: 'markup', ...S.rvSentSnap, real: false, session: true };
  return null;
}
function designSec(r) {
  const on = (M.scenario === 3 && r.key === K['089']) || r.design;
  if (!on) return '';
  const status = S.designApproved ? 'approved' : S.rvSent ? 'review' : 'proposed';
  const r3 = r3Record();
  const row = (act, id, label, hint, extra = '') => `<li><button type="button" class="vbtn" data-act="sealed-open" data-id="${id}" data-from="${act}" data-fkey="${act}:${id}"><span>${esc(label)}</span><span class="hint">${esc(hint)}</span>${extra}</button></li>`;
  return `<section class="sec tab-sec" aria-labelledby="s-d"><div class="sec-h"><h2 id="s-d">Design</h2><span class="hint">Illustrative package for this scenario</span></div>
    <dl class="kv"><dt>Status</dt><dd><code>design_status: ${status === 'review' ? 'proposed' : status}</code>${status === 'approved' ? ' · Approved (r4)' : status === 'review' ? ' · your annotations sent' : ''}</dd><dt>Canonical mock</dt><dd><code>${esc(ROUNDS[0].path)}</code> · revision r4</dd><dt>Approval</dt><dd>${S.designApproved ? 'You approved exactly revision r4. A later revision needs its own approval.' : 'Not approved. Approval is a separate step from sending feedback.'}</dd></dl>
    <div class="row-actions"><button type="button" class="btn primary" data-act="review-open" data-fkey="design-review">${ic('pen')}Review revision r4</button><button type="button" class="btn" data-act="open-req" data-id="preview" data-fkey="design-req">${ic('inbox')}Design request in Inbox</button></div>
    <h3 class="lab" style="margin-top:14px">Preserved variants</h3><p class="hint">Open a round to see its exact revision and any feedback sealed with it. Read-only.</p><ul class="plain variants">${ROUNDS.map((v) => row('variant', v.id, v.label, v.id === 'r4' && S.designApproved ? 'r4 · approved' : v.state, `<span class="vp">${esc(v.path)}</span>`)).join('')}</ul>
    <h3 class="lab" style="margin-top:14px">Sealed feedback history</h3><ul class="plain variants">${r3 ? row('sealed', 'r3', `Round 3 · rejected in chat, recorded ${fmtDT(r3[0])}`, 'Read-only') : ''}${row('sealed', 'r2', 'Round 2 · 6 annotations sealed Dec 8 (illustrative)', 'Read-only')}${S.rvSent ? row('sealed', 'r4', `Round 4 · ${plural(S.rvSent, 'annotation')} sent today`, 'Awaiting owner · read-only') : ''}</ul>
    <div style="margin-top:14px">${designLoopDiagram(status)}</div></section>`;
}
/* Read-only viewer for one round: exact revision, recorded image with numbered markers, and the numbered report. */
DIALOGS.sealed = (d) => {
  const v = ROUNDS.find((x) => x.id === d.id), rec = sealedOf(d.id);
  const inner = Math.max(200, Math.min(588, CW - 56)), k = Math.floor((inner / ART_W) * 1000) / 1000;
  const renderFig = (scrollY, anns, capNote, ariaPrefix) => {
    const boxes = anns.map((a) => rvShapeSvg(a, '')).join('');
    const pins = anns.map((a, i) => `<span class="pin sealed-pin" aria-hidden="true" style="left:${Math.max(0, Math.round(a.x * k - 10))}px;top:${Math.max(0, Math.round(a.y * k - 10))}px">${i + 1}</span>`).join('');
    return `<figure class="sealed-fig"><div class="sealed-art" role="img" aria-label="${esc(`${ariaPrefix}${anns.length ? ` with ${plural(anns.length, 'numbered marker')}; the report below lists each` : ', no markup recorded'}`)}" style="width:${Math.round(ART_W * k)}px;height:${Math.round(ART_H * k)}px"><div class="artscale" style="transform:scale(${k});width:${ART_W}px;height:${ART_H}px" aria-hidden="true">${artHtml(scrollY)}</div><svg class="annsvg" viewBox="0 0 ${ART_W} ${ART_H}" preserveAspectRatio="none" aria-hidden="true"><defs><marker id="rv-arrowhead" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="rv-mk"/></marker></defs>${boxes}</svg>${pins}</div>
      <figcaption class="dg-cap">${esc(capNote)}</figcaption></figure>`;
  };
  let meta = `<dt>Artifact</dt><dd><code>${esc(v.path)}</code></dd><dt>Revision</dt><dd>r${v.n} · ${esc(v.id === 'r4' && S.designApproved ? 'r4 · approved' : v.state)}</dd>`;
  let bodyMid = '';
  if (!rec) {
    const fig = renderFig(0, [], `Schematic stand-in drawn by this mock at ${Math.round(k * 100)}% scale. No feedback is sealed with this round; the preserved file is the artifact.`, `Recorded image of round ${v.n}`);
    bodyMid = `${fig}<h3 class="lab">Recorded report</h3><p class="hint">No feedback was sealed with round ${v.n} in this read.${v.id === 'r4' ? ' Review revision r4 to annotate it.' : ''}</p>`;
  } else if (rec.kind === 'chat') {
    meta += `<dt>Recorded</dt><dd><time datetime="${esc(rec.at)}">${esc(fmtDT(rec.at))}</time> · given in chat, recorded by Dude</dd><dt>Source</dt><dd>089's log, brainstorm event (real)</dd>`;
    const fig = renderFig(0, [], `Schematic stand-in drawn by this mock at ${Math.round(k * 100)}% scale. This feedback was given in chat, so no annotated image was recorded.`, `Recorded image of round ${v.n}`);
    bodyMid = `${fig}<h3 class="lab">Recorded report</h3><blockquote class="quote">${esc(rec.text)}</blockquote><p class="hint">The rejection itself is recorded in 089's work record; this read holds only the log summary above. No markup was recorded, so the image has no numbered markers.</p>`;
  } else {
    const anns = rec.anns || [];
    meta += `<dt>Recorded request</dt><dd><code>design-review-1</code> · revision r${v.n}</dd><dt>Submission</dt><dd>${rec.session ? 'This session (simulated)' : `<code>${esc(rec.submission)}</code> (illustrative)`}</dd><dt>Sealed</dt><dd>${rec.session ? esc(rec.at) : `<time datetime="${esc(rec.at)}">${esc(fmtDT(rec.at))}</time>`}</dd>`;
    const fig = renderFig(rec.scrollY || 0, anns, `Schematic stand-in drawn by this mock at ${Math.round(k * 100)}% scale. The sealed record stores the annotated image itself.`, `Recorded image of round ${v.n}`);
    const list = `<ol class="sealed-rep">${anns.map((a) => `<li><b>${esc(RV_TOOL_LABEL[a.tool] || a.tool)}${a.target ? ` on ${esc(a.target)}` : ''}:</b> ${esc(a.comment || 'No comment')}</li>`).join('')}</ol>`;
    bodyMid = `${fig}<h3 class="lab">Recorded report</h3>${list}${rec.notes ? `<p class="lab">Overall notes</p><blockquote class="quote">${esc(rec.notes)}</blockquote>` : ''}`;
  }
  return { title: `Round ${v.n}, revision r${v.n}`,
    body: `<div class="note">${ic('lock')}<span><b>Recorded feedback only; read-only.</b> This report and image belong to the recorded revision. They do not show the current mock, restore a waiting request, or grant permission to send or approve.${rec && !rec.real ? ` <span class="tag">${rec.session ? 'Simulated in this page' : 'Illustrative submission'}</span>` : ''}</span></div>
      <dl class="kv">${meta}</dl>${bodyMid}`,
    foot: `${v.id === 'r4' ? `<button type="button" class="btn" data-act="sealed-review" data-fkey="sealed-review">${ic('pen')}Review revision r4</button>` : ''}<button type="button" class="btn" data-act="dlg-close" data-fkey="sealed-close">Close</button>` };
};
const mdLite = (t) => { const out = []; let ul = false; for (const line of t.split('\n')) { if (/^- /.test(line)) { if (!ul) { out.push('<ul>'); ul = true; } out.push(`<li>${codeSpans(line.slice(2))}</li>`); continue; } if (ul) { out.push('</ul>'); ul = false; } if (/^## /.test(line)) out.push(`<p class="lab">${codeSpans(line.slice(3))}</p>`); else if (line.trim()) out.push(`<p>${codeSpans(line)}</p>`); } if (ul) out.push('</ul>'); return out.join(''); };
function closeoutSec(r) {
  if (r.stage !== 'done') return '';
  if (r.illus) return `<section class="sec" aria-labelledby="s-c"><div class="sec-h"><h2 id="s-c">Completion and closeout</h2><span class="hint">Illustrative cut</span></div><p class="qual">${ic('info')}<span>Every task here settled in this page's simulated runs, which record no tester or reviewer evidence and no feature close. Scenario 4 (Completed &amp; closeout) shows ${esc(r.n)}'s real completion record.</span></p></section>`;
  const ev = DATA.events[r.key] || [], closes = ev.filter(([, k]) => /close/.test(k)), stop = ev.filter(([, k]) => /stop/.test(k)).pop();
  const retro = DATA.r5.retros[`${r.n}-${r.slug}`];
  const ms = DATA.milestones[r.key] || [];
  return `<section class="sec" aria-labelledby="s-c"><div class="sec-h"><h2 id="s-c">Completion and closeout</h2><span class="hint">Each fact names its source</span></div><div class="close-grid">
    <div class="close-card"><h3>${glyph('done').replace('tg-g', 'tg-g ic')}Task completion <span class="srcmark">tasks.md, read ${LATER_READ}</span></h3><p>${r.c.d} of ${r.c.total} tasks done ${progHtml(r.c, 120)}</p></div>
    <div class="close-card"><h3>Verification and independent review <span class="srcmark">item log, quoted</span></h3>${closes.length ? `<ul class="notes-l">${closes.map(closeNoteHtml).join('')}</ul><p class="hint" style="margin-top:8px">Each excerpt quotes the recorded sentences that name the tester or reviewer. Canvas does not turn them into a verdict.</p>` : '<p class="hint">No close events in this read.</p>'}</div>
    <div class="close-card"><h3>Feature close <span class="srcmark">item log</span></h3><p class="prose">${stop ? `${fmtDT(stop[0])} · <b>${esc(stop[1])}</b>: ${esc(stop[2])}` : ms[4] ? `Closed ${fmtDT(ms[4])}` : 'No feature-close line was parsed (older ledgers use other formats); that does not mean it did not happen.'}</p></div>
    <div class="close-card"><h3>Delivery closeout <span class="srcmark">not in this read</span></h3><dl class="kv"><dt>Branch and worktree</dt><dd>Not observed. Canvas would show a fresh observation, never an old note.</dd><dt>Commit or PR</dt><dd>None recorded in ${esc(r.n)}'s log.</dd><dt>Optional cleanup</dt><dd>Nothing executed. Cleanup stays optional.</dd><dt>Retained learning</dt><dd>${retro ? 'Retrospective below (advisory).' : 'No retrospective file.'}</dd></dl></div>
    ${retro ? `<div class="close-card"><h3>Rubber Duck retrospective <span class="srcmark">.dude/specs/${esc(`${r.n}-${r.slug}`)}/retrospective.md · advisory, never gating</span></h3><div class="retro">${mdLite(retro.replace(/^# .*\n+/, ''))}</div></div>` : ''}
  </div></section>`;
}
function activitySec(r) {
  const all = DATA.events[r.key] || [], ev = eventsOf(r).slice().reverse(), cut = ev.length < all.length;
  if (!ev.length) return `<section class="sec tab-sec" aria-labelledby="s-a"><div class="sec-h"><h2 id="s-a">Activity</h2></div><p class="hint">${r.created ? 'Saved in this session.' : 'This mock reads the full log only for 089, 094, 095, 096, and 097.'}</p></section>`;
  return `<section class="sec tab-sec" aria-labelledby="s-a"><div class="sec-h"><h2 id="s-a">Activity</h2><span class="hint">${cut ? `${ev.length} of ${all.length} events, up to this illustrative cut` : `${ev.length} events from the item log`} · read ${LATER_READ}</span></div>
    ${cut ? `<p class="qual" style="margin-bottom:8px">${ic('info')}<span>This scenario stops ${esc(r.n)}'s real log at the claim of ${esc(ILLUS_CUT[r.key].split('@')[0])}. The ${all.length - ev.length} later events include closes that would contradict the states shown here; Scenario 4 shows them.</span></p>` : ''}
    <ul class="plain ev">${ev.map(([at, kind, text], i) => `<li><span class="et"><time datetime="${esc(at)}">${fmtDT(at)}</time></span><span class="ex"><span class="ek">${esc(kind)}</span>${esc(firstSentence(text))}${text.length > firstSentence(text).length + 2 ? ` <details class="disc"><summary>${ic('chev-right', 'chev')}Full text</summary><div class="dbody">${esc(text)}</div></details>` : ''}</span></li>`).join('')}</ul></section>`;
}
/* Exact assembled read-only 067 progress report (FR-013, FR-014) */
function progressReportSec(r) {
  if (r.unreadable) {
    return `<section class="sec" aria-labelledby="s-pr"><div class="sec-h"><h2 id="s-pr">Progress report</h2><span class="hint">Read-only · unavailable</span></div>
      <div class="note warn">${ic('warn')}<span>Stage and progress are unavailable because this work record could not be read.</span></div></section>`;
  }
  const rows = [];
  const missing = [];
  const stageSrc = r.lane === 'tracked' ? 'Beads (authoritative)' : r.phases.length ? 'tasks.md' : r.key;
  rows.push(['Stage', `${STAGE_WORD[r.stage]}${r.stage === 'resolved' ? ' — resolved without a definition package (does not claim implementation)' : ''}`, stageSrc]);
  if (r.lane === 'tracked') {
    rows.push(['Current phases', 'Not exposed (Beads is authoritative; phases are not backfilled from tasks.md)', 'Beads']);
  } else {
    const curPhases = r.phases.filter((p) => p.tasks.some((t) => t.st === 'p' || t.st === 'b')).map((p) => p.name);
    if (curPhases.length) rows.push(['Current phases', curPhases.join('; '), 'tasks.md']);
    else missing.push('active phase');
  }
  if (r.design) {
    const cp = r.design === 'approved' ? 'Approved (checkpoint recorded)' : 'Proposed (checkpoint recorded)';
    rows.push(['Design status', cp, r.specPath || 'spec.md']);
    if (r.design !== 'approved') rows.push(['Required gate', 'Design approval (sole required gate)', 'Design workflow']);
  } else {
    missing.push('design checkpoint');
    missing.push('required gate');
  }
  const cov = coverage();
  const liveReqs = reqsFor(r.key);
  if (cov === 'unavailable') {
    rows.push(['Waiting for you', 'Request status unavailable while reconnecting to your Dude session.', 'Inbox feed (unavailable)']);
  } else if (cov === 'unconfirmed') {
    rows.push(['Waiting for you', snapshotOnly() ? 'Request coverage unconfirmed in this repository snapshot (no live request feed).' : 'Request coverage unconfirmed; Canvas could not read live requests.', 'Inbox feed (unconfirmed)']);
  } else if (liveReqs.length) {
    const list = liveReqs.map((q) => `${CLASSES[q.cls]} (${q.owner}${q.blocking ? ', blocking' : ', advisory'})`).join('; ');
    rows.push(['Waiting for you', `${list}. Supporting detail only; adds no required gate or blocker.${cov === 'partial' ? ' Request coverage is partial; others may be waiting.' : ''}`, cov === 'partial' ? 'Live Inbox feed (partial)' : 'Live Inbox feed']);
  } else if (cov === 'partial') {
    rows.push(['Waiting for you', 'Partial request coverage; Canvas cannot confirm whether other requests are waiting for this work item.', 'Live Inbox feed (partial)']);
  }
  const unrec = missing.length ? `No ${missing.length > 2 ? `${missing.slice(0, -1).join(', ')}, or ${missing[missing.length - 1]}` : missing.join(' or ')} is recorded yet.` : '';
  return `<section class="sec" aria-labelledby="s-pr" data-progress-report><div class="sec-h"><h2 id="s-pr">Progress report</h2><span class="hint">Assembled read-only view · each part names its source</span></div>
    <dl class="kv pr-kv">${rows.map(([k, v, s]) => `<dt>${esc(k)}</dt><dd><span>${esc(v)}</span> <span class="srcmark">${esc(s)}</span></dd>`).join('')}</dl>
    ${unrec ? `<p class="hint" style="margin-top:6px">${esc(unrec)}</p>` : ''}</section>`;
}
function overviewTabHtml(r) {
  const is94 = r.key === K['094'] && r.stage === 'blocked' && r.illus;
  const showStops = ['progress', 'blocked'].includes(r.stage) && r.illus;
  const qCompact = r.key === K['089'] && r.stage !== 'captured';
  return `${statusCardHtml(r)}
    ${progressReportSec(r)}
    ${is94 ? `<div style="margin-top:14px">${reviewLoopDiagram(2)}</div>` : ''}
    ${showStops ? stopWaysHtml() : ''}
    ${intentSec(r)}
    ${questionsSec(r, qCompact)}
    ${closeoutSec(r)}`;
}
function itemInboxHtml(reqs) {
  const cov = coverage();
  if (cov === 'unavailable') return "<p class=\"hint\">Can't confirm Inbox items while reconnecting.</p>";
  if (cov === 'unconfirmed') return `<p class="hint">${snapshotOnly() ? "Requests can't be confirmed in this snapshot: no live request feed is attached." : "Can't confirm Inbox items right now: Canvas could not read Dude's requests."}</p>`;
  const part = cov === 'partial' ? '<p class="hint">Part of the request feed could not be read, so other requests for this item may be waiting.</p>' : '';
  if (!reqs.length) return part || '<p class="hint">Nothing in Inbox for this item.</p>';
  return `<ul class="plain rlinks">${reqs.map((q) => `<li><button type="button" class="btn quiet wrap" data-act="open-req" data-id="${q.id}" style="width:100%">${ic(CLASS_IC[q.cls])}<span>${esc(q.prompt)}</span></button></li>`).join('')}</ul>${part}`;
}
VIEWS.item = {
  back: () => backLabel() || 'Workbench',
  title: () => { const r = rec(S.view.key); return r ? `${r.n} ${r.title}` : 'Item'; },
  center() {
    const r = rec(S.view.key);
    if (!r) return '<div class="cv"><p class="empty">This item is not in the current read.</p></div>';
    const sub = [stHtml(r.stage), clsHtml(r), `<span>${LANE[r.lane]}</span>`, r.beads ? `<span class="mono">${esc(r.beads)}</span>` : '', r.illus ? '<span class="tag">Illustrative state</span>' : ''].filter(Boolean).join('');
    const wait = waitingOn(r);
    const tracked87 = r.lane === 'tracked' && r.key === K['087'] ? `<div class="note" style="margin-top:12px">${ic('stop')}<span><b>No ready Beads work.</b> ${esc(r.beads)} waits on ${esc(BEADS.map[K['089']])} (089). Work stops here; this is not a completion verdict. Beads is the authority; this view reads its mirror.</span></div>` : '';
    const { cur, tabs } = activeItemTab(r);
    const tabBar = `<div class="tabs ftabs" role="tablist" aria-label="Work item views">${tabs.map((t) => `<button type="button" role="tab" id="ftab-${t.id}" aria-controls="fpanel" aria-selected="${cur === t.id}" tabindex="${cur === t.id ? 0 : -1}" data-act="item-tab" data-key="${esc(r.key)}" data-tab="${t.id}" data-fkey="ftab:${t.id}"><span>${esc(t.label)}</span>${t.badge ? `<span class="ftab-b">${esc(t.badge)}</span>` : ''}</button>`).join('')}</div>`;
    let panel = '';
    if (cur === 'overview') panel = overviewTabHtml(r);
    else if (cur === 'tasks') panel = tasksSec(r);
    else if (cur === 'spec') panel = packageSec(r);
    else if (cur === 'design') panel = designSec(r);
    else if (cur === 'activity') panel = activitySec(r);
    return `<div class="cv"><div class="cv-head"><div class="grow"><h2 class="h1" id="item-h" tabindex="-1" data-fkey="item-h"><span class="num">${esc(r.n)}</span>${esc(r.title)}</h2><p class="sub">${sub}</p></div></div>
      ${timelineHtml(r)}
      ${wait.length && !tracked87 ? `<div class="note warn" style="margin-top:12px">${ic('wait')}<span>Waiting on ${wait.map((x) => `<button type="button" class="link" data-act="row-open" data-key="${esc(x.key)}">${esc(`${x.n} ${x.title}`)}</button>`).join(', ')} (declared <code>depends-on:</code>). Ship ${esc(r.n)} to see the ordered plan.</span></div>` : ''}${tracked87}
      ${tabBar}
      <div id="fpanel" role="tabpanel" aria-labelledby="ftab-${cur}">${panel}</div></div>`;
  },
  right() {
    const r = rec(S.view.key); if (!r) return '';
    const now = DATA.now[r.key], reqs = reqsFor(r.key), deps = depsOf(r), dpt = dependents(r);
    const ms = DATA.milestones[r.key];
    return `<div class="rhead"><h2>Sources and links</h2></div><div class="rbody">
      <div class="rsec"><h3>Sources and freshness</h3><dl class="kv"><dt>Work record</dt><dd><code>${esc(r.key)}</code><br><span class="hint">${r.created ? 'Written just now' : `Read ${fmtDT(READ_AT)}`}</span></dd>
        ${r.specPath ? `<dt>Package</dt><dd><code>${esc(r.specPath.replace('spec.md', ''))}</code><br><span class="hint">${r.illus && r.key === K['089'] ? 'Illustrative' : `tasks.md read ${LATER_READ}`}</span></dd>` : ''}
        ${now ? `<dt>Item read</dt><dd>${fmtDT(now.readAt)}</dd>` : ''}${ms ? `<dt>Log</dt><dd>${ms[6] || 0} parsed events · read ${LATER_READ}</dd>` : ''}</dl></div>
      <div class="rsec"><h3>Inbox</h3>${itemInboxHtml(reqs)}</div>
      <div class="rsec"><h3>Declared prerequisites</h3>${deps.length || dpt.length ? `<ul class="plain rlinks">${deps.map((d) => `<li><button type="button" class="btn quiet wrap" data-act="row-open" data-key="${esc(d.key)}" style="width:100%">${glyph(d.stage === 'done' ? 'done' : 'up').replace('tg-g', 'tg-g ic')}<span>Depends on ${esc(`${d.n} ${d.title}`)} · ${STAGE_WORD[d.stage]}</span></button></li>`).join('')}${dpt.map((d) => `<li><button type="button" class="btn quiet wrap" data-act="row-open" data-key="${esc(d.key)}" style="width:100%">${ic('chev-right')}<span>${esc(`${d.n} ${d.title}`)} depends on this</span></button></li>`).join('')}</ul><p class="hint">Prerequisites, not parentage.</p>` : '<p class="hint">No <code>depends-on:</code> declared.</p>'}</div>
      ${now ? `<div class="rsec"><h3>Recorded next-step reason</h3><p class="hint">“${esc(now.nextReason === 'This feature is still an idea.' ? 'Captured; no definition package recorded yet.' : now.nextReason)}”${r.illus ? ' (from the Dec 6 read; the illustrative state shown differs)' : ''}</p></div>` : ''}
      <details class="disc rsec"><summary>${ic('chev-right', 'chev')}Stored as</summary><div class="dbody" style="margin-left:0"><dl class="kv"><dt>Title</dt><dd>${esc(r.title)}</dd><dt>Description</dt><dd><code>## Idea</code> in <code>${esc(r.key.split('/').pop())}</code> · your request and any brainstorm notes added by Dude</dd><dt>Stage</dt><dd>${STAGE_WORD[r.stage]}</dd></dl></div></details>
      <details class="disc rsec"><summary>${ic('chev-right', 'chev')}Commands in chat</summary><div class="dbody" style="margin-left:0"><p class="hint">Less frequent checks stay in chat.</p><dl class="kv"><dt><code>@dude status</code></dt><dd>Lane, live artifact, next step, blockers</dd>${r.lane === 'tracked' ? '<dt><code>@dude sync Beads to tasks.md</code></dt><dd>Refresh the mirror from Beads</dd>' : ''}<dt><code>@dude diff</code></dt><dd>Coordinator writes since your last message</dd></dl></div></details>
    </div>`;
  },
};

/* Ship plan approval (declared prerequisites; 088 and 094 rules) ------------- */
function openShipPlan(key) { pushHistory(); S.view = { kind: 'ship', key }; S.ship = { phase: null }; S.focusKey = 'ship-h'; render(); }
VIEWS.ship = {
  back: () => backLabel() || 'Workbench',
  title: () => 'Ship plan',
  center() {
    const r = rec(S.view.key), c = components().find((x) => x.recs.some((y) => y.key === r.key));
    const unreq = c.recs.filter((x) => x.key !== r.key && x.stage !== 'done' && c.lvl.get(x.key) < c.lvl.get(r.key)).map((x) => x.key);
    const done = c.recs.filter((x) => x.stage === 'done');
    const order = [...unreq.map(rec), r];
    const ph = S.ship.phase;
    const status = ph === 'approved' ? `<div class="astat" role="status">${handoffStepper('done')}<div class="note">${ic('check')}<span><b>Confirmed &amp; read back.</b> Dude started the approved plan: ${order.map((x) => x.n).join(' then ')}, then the combined check. 089 is first; 087 has not started.</span></div></div>`
      : ph === 'uncertain' ? `<div class="astat">${handoffStepper('uncertain')}${uncertainNote('your approval of this plan', 'As far as Canvas knows, nothing has started; the plan stays here unapproved.')}</div>`
      : ph === 'declined' ? `<div class="note">${ic('info')}<span>Plan declined. Nothing started. Ship ended; 087 stays waiting on 089.</span></div>`
      : ph === 'sending' ? `<div class="astat" role="status">${handoffStepper('sending')}<p class="astat-msg">Sending your approval to Dude…</p></div>` : '';
    const apWhy = !connected() ? "Reconnecting to your Dude session. Nothing is sent until it's back." : ph === 'uncertain' ? "Delivery couldn't be confirmed. Canvas won't resend; ask Dude in chat." : ph === 'sending' ? 'Sending your approval.' : ph ? 'Already answered.' : '';
    return `<div class="cv"><div class="decide">
      <div><h2 class="h1" id="ship-h" tabindex="-1" data-fkey="ship-h">Approve the ship plan for ${esc(`${r.n} ${r.title}`)}</h2><p class="sub"><span class="tag">Illustrative scenario</span><span>Owner-returned plan from <code>backlog.mjs ship-plan</code></span></p></div>
      <p>Shipping ${esc(r.n)} also runs ${unreq.length} unfinished work ${unreq.length === 1 ? 'item' : 'items'} you did not name, so Dude starts nothing until you approve this exact order.</p>
      ${shipGraph(c, { plan: { req: r.key, unreq } })}
      <div><h3 class="lab">Plan, in order</h3><ol style="padding-left:20px;display:grid;gap:4px">${order.map((x) => `<li>${esc(`${x.n} ${x.title}`)} — ${x.key === r.key ? 'requested' : `<b>not requested</b> · ${STAGE_WORD[x.stage]}`}</li>`).join('')}<li>Combined check</li></ol><p class="hint">Skipped (completed): ${done.map((x) => esc(`${x.n} ${x.title}`)).join(', ')}.</p></div>
      <div class="row-actions"><button type="button" class="btn primary" data-act="ship-approve" data-fkey="ship-approve"${apWhy ? ' aria-disabled="true" aria-describedby="ship-why"' : ''}>${ic('approve')}Approve this plan</button><button type="button" class="btn" data-act="ship-decline" data-fkey="ship-decline"${ph ? ' aria-disabled="true" aria-describedby="ship-why"' : ''}>Decline</button><span class="hint">Approval covers this exact order only. Declining ends the request.</span></div>
      ${apWhy ? (!connected() ? `<p class="why-dis" id="ship-why">${esc(apWhy)}</p>` : `<span class="vh" id="ship-why">${esc(apWhy)}</span>`) : ''}
      ${status}
      <details class="disc sprompt"><summary>${ic('chev-right', 'chev')}Session prompt</summary><div class="dbody" style="margin-left:0"><pre>@dude ship ${esc(r.slug)}\n(approve plan: ${order.map((x) => x.n).join(' → ')} → combined check)</pre></div></details>
    </div></div>`;
  },
  right() { return `<div class="rhead"><h2>About this plan</h2></div><div class="rbody"><div class="rsec"><h3>Rules it follows</h3><p class="hint">Ship takes one target. Declared prerequisites (088) run first, in order; completed ones are skipped. When the plan includes work items you did not name, Dude asks once for approval of the exact order (094). No arbitrary multi-select, no inferred epic, no automatic release.</p></div><div class="rsec"><h3>Source</h3><p class="hint"><code>depends-on:</code> lines in each work record (illustrative here; the real repository declares none).</p></div></div>`; },
};
