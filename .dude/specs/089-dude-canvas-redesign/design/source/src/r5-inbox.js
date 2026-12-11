/* =====================================================================
   Inbox: email-client list with bold unread vs regular read items, filter tabs,
   search, Mark all read, per-row toggle, and Previous/Next inside opened items.
   ===================================================================== */
const HISTORY_SEED = [
  { id: 'h1', cls: 'fact', owner: 'Spec Lead', prompt: 'Which density should the redesign target by default?', outcome: 'applied', at: '2026-12-08T13:02:00Z', scope: '089', note: 'Spec Lead recorded your answer as Q6 in 089 and reported the change.' },
  { id: 'h2', cls: 'preview', owner: 'Dude', prompt: 'Review the round 3 Canvas mock', outcome: 'accepted', at: '2026-12-08T15:31:00Z', scope: '089', note: 'Dude recognized your feedback; the revision is pending.' },
  { id: 'h3', cls: 'permission', owner: 'Dude', prompt: 'Install the beads pack from packs/beads?', outcome: 'permission_ack', at: '2026-12-07T18:12:00Z', note: 'Permission recorded. Applied comes only when Dude reports the install.' },
  { id: 'h4', cls: 'scope_choice', owner: 'Spec Lead', prompt: 'Split 067 into concepts now and UI later?', outcome: 'applied', at: '2026-10-29T12:56:40Z', scope: '067', note: 'You replied “split 067”; Dude captured 089 as the later UI feature.' },
  { id: 'h5', cls: 'permission', owner: 'Dude', prompt: 'Remove the docsy pack?', outcome: 'declined', at: '2026-12-06T16:40:00Z', note: 'You declined. Nothing was removed.' },
  { id: 'h6', cls: 'onboarding', owner: 'Dude', prompt: 'Do you want a pack for writing docs?', outcome: 'deferred', at: '2026-12-06T16:20:00Z', note: 'Deferral asked Dude to wait. It did not save anything as an idea.' },
  { id: 'h7', cls: 'fact', owner: 'Spec Lead', prompt: 'Which section of docs/commands.md should T002 update?', outcome: 'stale', at: '2026-12-05T21:05:00Z', scope: '094', note: 'The source changed after you opened it. Canvas kept your draft and asked you to reread.' },
  { id: 'h8', cls: 'manual_observation', owner: 'Dude', prompt: 'Does the update helper start on Node 24?', outcome: 'outside', at: '2026-11-30T19:30:00Z', scope: '097', note: 'You answered in chat; Canvas shows the outside input instead of a second answer.' },
  { id: 'h9', cls: 'scope_choice', owner: 'Dude', prompt: 'Keep Owner and Priority columns at 760px?', outcome: 'cancelled', at: '2026-12-08T11:00:00Z', scope: '089', note: 'Dude withdrew the question after you chose drawer navigation.' },
  { id: 'h10', cls: 'fact', owner: 'Dude', prompt: 'Which GitHub account reads private pack sources?', outcome: 'unavailable', at: '2026-12-04T10:15:00Z', note: 'The request could not be read when you opened it.' },
  { id: 'h11', cls: 'fact', owner: 'Spec Lead', prompt: 'Name the screens where the current Canvas fails you', outcome: 'uncertain', at: '2026-12-08T12:40:00Z', scope: '089', note: "Canvas couldn't confirm delivery and did not resend. You confirmed in chat instead." },
];
const historyList = () => [...S.receipts.slice().reverse(), ...(M.scenario === 3 ? HISTORY_SEED : [])];
const hasDraft = (st) => Boolean(st.draft || st.choice || st.select || (st.checks && st.checks.length));
function reqScopeName(q) { if (!q.scope || q.scope.kind === 'session') return 'This chat session'; const r = rec(q.scope.ideaPath); return r ? `${r.n} ${r.title}` : q.scope.ideaPath; }
function inboxCenter() {
  const cov = coverage(), open = openRequests(), hist = historyList();
  const tab = ['all', 'unread', 'blocking', 'history'].includes(S.inbox.tab) ? S.inbox.tab : 'all';
  const q = (S.inbox.q || '').trim();
  const unreadCount = open.filter((r) => isReqUnread(r.id)).length;
  const blkCount = open.filter((r) => r.blocking).length;
  const tabDefs = [
    ['all', `All${knownCoverage(cov) ? ` ${open.length}` : ''}`],
    ['unread', `Unread${knownCoverage(cov) && unreadCount ? ` ${unreadCount}` : ''}`],
    ['blocking', `Blocking${knownCoverage(cov) && blkCount ? ` ${blkCount}` : ''}`],
    ['history', `History ${hist.length}`],
  ];
  const tabs = `<div class="tabs" role="tablist" aria-label="Inbox">${tabDefs.map(([v, l]) => `<button type="button" role="tab" id="itab-${v}" aria-controls="ipanel" aria-selected="${tab === v}" tabindex="${tab === v ? 0 : -1}" data-act="inbox-tab" data-v="${v}" data-fkey="itab:${v}">${esc(l.trim())}</button>`).join('')}</div>`;
  const tools = `<div class="ctl-row inbox-tools">
    <input class="input search" type="search" placeholder="Filter inbox…" aria-label="Filter inbox" value="${esc(S.inbox.q || '')}" data-bind="inbox-q" data-fkey="inbox-q">
    <span class="sp"></span>
    <button type="button" class="btn" data-act="inbox-mark-all-read" data-fkey="inbox-mark-all"${unreadCount > 0 && knownCoverage(cov) ? '' : ' disabled'}>${ic('check')}<span>Mark all read</span></button>
  </div>`;
  let body;
  if (tab !== 'history') {
    if (cov === 'unavailable') body = `<div class="note err">${ic('plug')}<span>Reconnecting to your Dude session. Canvas can't confirm open items until it's back; an empty list would not mean nothing is waiting.</span></div>`;
    else if (cov === 'unconfirmed' && snapshotOnly()) body = `<div class="note warn">${ic('warn')}<span><b>Can't confirm open items.</b> This is a repository snapshot with no live request feed, so an empty list here doesn't mean nothing is waiting. Requests appear when Canvas is connected to your Dude session.${M.scenario === 2 ? ' Define 089 to start a session request and see its guardrail checkpoint arrive here.' : ''}</span></div>`;
    else if (cov === 'unconfirmed') body = `<div class="note warn">${ic('warn')}<span><b>Can't confirm open items.</b> Canvas couldn't read Dude's current requests, so an empty list here doesn't mean nothing is waiting. Refresh to try again.</span></div>`;
    else if (!open.length && cov === 'partial') body = `<div class="note warn">${ic('warn')}<span><b>No requests could be confirmed.</b> Part of the request feed could not be read, so Canvas can't confirm whether other requests are waiting. Refresh to try again.</span></div>`;
    else if (!open.length) body = '<p class="empty">Nothing is waiting on you.</p>';
    else {
      let list = open;
      if (tab === 'unread') list = list.filter((r) => isReqUnread(r.id));
      if (tab === 'blocking') list = list.filter((r) => r.blocking);
      if (q) list = list.filter((r) => matchQ(q, r.owner, r.prompt, r.preview, CLASSES[r.cls], reqScopeName(r)));
      const mailRow = (r) => {
        const unread = isReqUnread(r.id);
        const clsLabel = r.kind === 'guardrail' ? 'Guardrail checkpoint' : CLASSES[r.cls];
        const scope = reqScopeName(r);
        const draft = hasDraft(rqs(r.id));
        const toggleLabel = unread ? 'Mark as read' : 'Mark as unread';
        return `<div class="mail-row ${unread ? 'is-unread' : 'is-read'}" data-req-id="${r.id}">
          <button type="button" class="mail-open" data-act="open-req" data-id="${r.id}" data-fkey="ir:${r.id}">
            <span class="mail-dotcol">${unread ? '<span class="mail-dot" aria-hidden="true"></span><span class="vh">Unread. </span>' : ''}</span>
            <span class="mail-body">
              <span class="mail-l1">
                <span class="mail-from">${hl(r.owner, q)}</span>
                <span class="mail-subj">${hl(r.prompt, q)}</span>
                <span class="mail-time">${esc(r.at || '')}</span>
              </span>
              <span class="mail-l2">
                <span class="mail-cls">${ic(CLASS_IC[r.cls])}<span>${esc(clsLabel)}</span></span>
                <span class="mail-scope">${hl(scope, q)}</span>
                ${r.blocking ? '<span class="mail-blk tone-wait">Blocking</span>' : ''}
                ${draft ? '<span class="mail-draft">Draft kept</span>' : ''}
                ${r.preview ? `<span class="mail-prev">${hl(r.preview, q)}</span>` : ''}
              </span>
            </span>
          </button>
          <button type="button" class="ib mail-toggle" data-act="inbox-toggle-read" data-id="${r.id}" data-fkey="ir-read:${r.id}" aria-label="${esc(`${toggleLabel}: ${r.prompt}`)}" data-tip="${toggleLabel}">${ic(unread ? 'mail-open' : 'mail')}</button>
        </div>`;
      };
      const emptyMsg = q
        ? `<p class="empty">No Inbox items match “${esc(q)}”. <button type="button" class="link" data-act="inbox-clear-q">Clear filter</button></p>`
        : tab === 'unread'
          ? `<p class="empty">All open items are read. <button type="button" class="link" data-act="inbox-tab" data-v="all">Show all ${open.length}</button></p>`
          : `<p class="empty">No blocking items waiting. <button type="button" class="link" data-act="inbox-tab" data-v="all">Show all ${open.length}</button></p>`;
      body = `${cov === 'partial' ? `<div class="note warn" style="margin-bottom:10px">${ic('warn')}<span>Part of the request feed could not be read. The items below are current; others may be waiting.</span></div>` : ''}
        ${list.length ? `<div class="mail-list" role="region" aria-label="Inbox messages">${list.map(mailRow).join('')}</div>` : emptyMsg}`;
    }
  } else {
    const hlist = q ? hist.filter((h) => matchQ(q, h.owner || 'Dude', h.prompt, h.note, CLASSES[h.cls], OUTCOME[h.outcome], h.scope)) : hist;
    const histRow = (h) => `<div class="mail-row is-read is-hist" data-receipt-id="${h.id}">
      <button type="button" class="mail-open" data-act="open-receipt" data-id="${h.id}" data-fkey="ih:${h.id}">
        <span class="mail-dotcol" aria-hidden="true"></span>
        <span class="mail-body">
          <span class="mail-l1">
            <span class="mail-from">${hl(h.owner || 'Dude', q)}</span>
            <span class="mail-subj">${hl(h.prompt, q)}</span>
            <span class="mail-hist-r"><span class="mail-out">${esc(OUTCOME[h.outcome])}</span><span class="mail-time">${fmtDT(h.at)}</span></span>
          </span>
          <span class="mail-l2">
            <span class="mail-cls">${ic(CLASS_IC[h.cls] || 'info')}<span>${esc(CLASSES[h.cls] || '')}</span></span>
            ${h.scope ? `<span class="mail-scope">${esc(h.scope)}</span>` : ''}
            <span>${h.local ? 'This session' : 'Illustrative'}</span>
            ${h.note ? `<span class="mail-prev">${hl(h.note, q)}</span>` : ''}
          </span>
        </span>
      </button>
    </div>`;
    body = hlist.length
      ? `<div class="mail-list" role="region" aria-label="Receipt history">${hlist.map(histRow).join('')}</div>`
      : q
        ? `<p class="empty">No receipts match “${esc(q)}”. <button type="button" class="link" data-act="inbox-clear-q">Clear filter</button></p>`
        : '<p class="empty">No receipts yet. Answers you send appear here with what happened to them.</p>';
  }
  return `<div class="cv">${tabs}${tools}<div id="ipanel" role="tabpanel" aria-labelledby="itab-${tab}">${body}</div></div>`;
}
/* One coverage sentence for every pane that reports Inbox state (Inbox, Workbench, item context). */
function coverageLine(st = inboxStats()) {
  if (st.cov === 'confirmed') return `Confirmed: ${plural(st.n, 'open item')}${st.unread ? `, ${st.unread} unread` : ''}${st.blk ? `, ${st.blk} blocking,` : ''} from Dude's current requests.`;
  if (st.cov === 'partial') return `Partial: ${plural(st.n, 'open item')} read; part of the feed could not be read, so others may be waiting.`;
  if (st.cov === 'unavailable') return "Can't confirm: reconnecting to your Dude session.";
  return snapshotOnly() ? "Can't confirm: this is a repository snapshot with no live request feed." : "Can't confirm: Canvas could not read Dude's current requests.";
}
function inboxRight() {
  return `<div class="rhead"><h2>About Inbox</h2></div><div class="rbody"><div class="rsec"><h3>Coverage</h3><p class="hint">${esc(coverageLine())}</p></div>
    <div class="rsec"><h3>Unread and read</h3><p class="hint">Unread items appear in bold with an accent dot. Opening a message marks it read; use the envelope icon or Mark as unread to revisit it later.</p></div>
    <div class="rsec"><h3>What arrives here</h3><p class="hint">Only owner-issued requests: Getting started, Clarification, Scope choice, Design review, Permission, and Host observation. Recorded open questions stay on their work item until Dude asks.</p></div>
    <div class="rsec"><h3>Receipts</h3><p class="hint">Sent means delivered. Accepted means the owner recognized it. Applied appears only when the owner reports the change.</p></div></div>`;
}

/* Decision workspace ------------------------------------------------------------ */
/* Structured input: the options an owner sends with a request, answered by pointing and clicking. The surface
   reserves room for agent-built A2UI controls (a2ui-project/a2ui), split into its own later feature. A typed
   note stays optional and collapsed below the options. */
const takesNote = (q) => ['fact', 'scope_choice', 'onboarding', 'manual_observation'].includes(q.cls) && q.kind !== 'guardrail' && q.id !== 'onb3';
const OBS_CHOICES = [['yes', 'Canvas followed both themes'], ['partly', 'It followed one theme only'], ['no', 'It did not follow']];
const FLAT = 'style="border:0;padding:0;margin:0"';
function structured(q, st, inner, dis) {
  const open = st.noteOpen ?? Boolean((st.draft || '').trim());
  return `<section class="sinput" aria-labelledby="si-h"><div class="sinput-h"><h3 class="lab" id="si-h">Options from ${esc(q.owner)}</h3><span class="tag">Structured input · A2UI (separate future feature)</span></div>${inner}</section>
    <details class="disc sinote" data-note="${q.id}"${open ? ' open' : ''}><summary id="rq-note-s" data-fkey="rq-note">${ic('chev-right', 'chev')}Add a note or custom answer (optional)</summary><div class="dbody"><textarea class="input" id="rq-a" rows="3" aria-labelledby="rq-note-s" aria-describedby="rq-note-h" data-bind="rq-draft" data-id="${q.id}" data-fkey="rq-a"${dis}>${esc(st.draft || '')}</textarea><span class="hint" id="rq-note-h">${q.cls === 'fact' ? 'Kept in this tab until you send it. A note on its own also answers the request.' : 'Kept in this tab and sent with your choice.'}</span></div></details>`;
}
function reqControls(q, st, live) {
  const dis = live ? '' : ' disabled';
  if (q.id === 'onb3') {
    const o = S.onb;
    const radio = (name, v, l, d) => `<label class="opt"><input type="radio" name="${name}" value="${v}"${o[name] === v ? ' checked' : ''} data-bind="onb" data-k="${name}" data-fkey="onb:${name}:${v}"${dis}><span>${l}${d ? `<span class="od">${d}</span>` : ''}</span></label>`;
    return `<fieldset class="ansf" style="border:0;padding:0;margin:0"><legend class="lab">1. One feature, or several?</legend><div class="opts">${radio('count', 'one', 'One feature', 'Dude keeps the first step small.')}${radio('count', 'several', 'Several features', 'Dude captures each, then asks which comes first.')}</div></fieldset>
      <fieldset class="ansf" style="border:0;padding:0;margin:0"><legend class="lab">2. Define only, or implement now?</legend><div class="opts">${radio('depth', 'define', 'Define only', 'Spec, plan, and tasks; no code changes.')}${radio('depth', 'implement', 'Implement now', 'Lightweight execution from tasks.md unless you ask for tracking.')}</div></fieldset>
      <div class="field"><label class="lab" for="onb-c">3. Hard constraints (optional)</label><textarea class="input" id="onb-c" rows="2" data-bind="onb" data-k="constraints" data-fkey="onb-c" placeholder="For example: no new dependencies; keep the existing sign-in page"${dis}>${esc(o.constraints || '')}</textarea></div>`;
  }
  if (q.kind === 'guardrail') {
    const badge = st.saved ? 'Saved to guardrails.md' : st.phase === 'applied' ? 'Not saved' : 'Proposed, not saved';
    return `<div class="note">${ic('shield')}<span>This is a normal checkpoint, not an error.</span></div>
      <div><p class="lab">Candidate guardrail inferred from 089 <span class="tag gr-badge">${badge}</span></p><blockquote class="quote" style="margin:4px 0 0">${esc(q.candidate)}</blockquote></div>
      <fieldset class="ansf" style="border:0;padding:0;margin:0"><legend class="lab">Your decision</legend><div class="opts">${GUARD_CHOICES.map(([v, l, d]) => `<label class="opt"><input type="radio" name="gr" value="${v}"${st.choice === v ? ' checked' : ''} data-bind="rq-choice" data-id="${q.id}" data-fkey="gr:${v}"${dis}><span>${l}<span class="od">${esc(d)}</span></span></label>`).join('')}</div></fieldset>
      ${st.choice === 'edit' ? `<div class="field"><label class="lab" for="gr-edit">Your wording for the guardrail</label><textarea class="input" id="gr-edit" rows="3" data-bind="rq-draft" data-id="${q.id}" data-fkey="gr-edit"${dis}>${esc(st.draft ?? q.candidate)}</textarea><span class="hint">Only this wording is saved.</span></div>` : ''}`;
  }
  if (q.cls === 'fact') {
    const c = q.checks, s = q.select, picked = st.checks || [];
    return structured(q, st, `${c ? `<fieldset class="ansf" ${FLAT}><legend class="lab">${esc(c.label)} <span class="hint">${esc(c.hint)}</span></legend><div class="opts cols">${c.options.map(([v, l]) => `<label class="opt"><input type="checkbox" value="${v}"${picked.includes(v) ? ' checked' : ''} data-bind="rq-check" data-id="${q.id}" data-fkey="rq-ck:${v}"${dis}><span>${esc(l)}</span></label>`).join('')}</div></fieldset>` : ''}
      ${s ? `<div class="field"><label class="lab" for="rq-sel">${esc(s.label)}</label><select class="input" id="rq-sel" data-bind="rq-select" data-id="${q.id}" data-fkey="rq-sel"${dis}><option value="">${esc(s.placeholder)}</option>${s.options.map(([v, l]) => `<option value="${v}"${st.select === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>` : ''}`, dis);
  }
  if (q.cls === 'scope_choice') return structured(q, st, `<fieldset class="ansf" ${FLAT}><legend class="lab">Choose one</legend><div class="opts">${q.options.map((o) => `<label class="opt"><input type="radio" name="sc" value="${o.id}"${st.choice === o.id ? ' checked' : ''} data-bind="rq-choice" data-id="${q.id}" data-fkey="sc:${o.id}"${dis}><span>${esc(o.label)}<span class="od">${esc(o.consequence)}</span></span></label>`).join('')}</div></fieldset>`, dis);
  if (q.cls === 'onboarding') return structured(q, st, `<fieldset class="ansf" ${FLAT}><legend class="lab">Choose one</legend><div class="opts">${q.choices.map((o) => `<label class="opt"><input type="radio" name="ob" value="${o.id}"${st.choice === o.id ? ' checked' : ''} data-bind="rq-choice" data-id="${q.id}" data-fkey="ob:${o.id}"${dis}><span>${esc(o.label)}</span></label>`).join('')}</div></fieldset>`, dis);
  if (q.cls === 'manual_observation') return `<div><p class="lab">Steps</p><ol style="padding-left:20px">${q.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p class="hint">The test harness cannot drive the GitHub app's theme, so this needs a person at the host.</p></div>
    ${structured(q, st, `<fieldset class="ansf" ${FLAT}><legend class="lab">What did you see?</legend><div class="opts">${OBS_CHOICES.map(([v, l]) => `<label class="opt"><input type="radio" name="ob2" value="${v}"${st.choice === v ? ' checked' : ''} data-bind="rq-choice" data-id="${q.id}" data-fkey="mo:${v}"${dis}><span>${l}</span></label>`).join('')}</div></fieldset>`, dis)}`;
  if (q.cls === 'permission') return `<dl class="kv"><dt>Operation</dt><dd><code>${esc(q.operation)}</code></dd><dt>Consequence</dt><dd>${esc(q.consequences)}</dd></dl><div><p class="lab">Files affected (${q.targets.length})</p><ul class="targets">${q.targets.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
    <div class="field"><label class="lab" for="rq-conf">Type <code>${esc(q.confirmation)}</code> to allow</label><input class="input" id="rq-conf" type="text" autocomplete="off" value="${esc(st.draft || '')}" data-bind="rq-draft" data-id="${q.id}" data-fkey="rq-conf"${dis}></div>`;
  if (q.cls === 'preview') return `<dl class="kv"><dt>Artifact</dt><dd><code>${esc(q.artifact.path)}</code></dd><dt>Revision</dt><dd>${esc(q.artifact.revision)}</dd><dt>Annotations</dt><dd>${S.rv ? `${S.rv.anns.length} in this tab${S.rv.saved ? ` · markup saved ${esc(S.rv.saved)}` : ''}` : 'None yet'}</dd></dl>
    <div class="row-actions" style="margin-top:0"><button type="button" class="btn primary" data-act="review-open" data-fkey="rq-review">${ic('pen')}Open Review</button><span class="hint">Annotate, then Send annotations from Review. Approval is separate.</span></div>
    <label class="check"><input type="checkbox" data-bind="rq-choice" data-id="${q.id}" data-v="approve" data-fkey="rq-approve-ck"${st.choice === 'approve' ? ' checked' : ''}${dis}><span>I approve exactly revision ${esc(q.artifact.revision)} of this artifact, not any later change.</span></label>`;
  return '';
}
/* The four checkpoint replies and what each persists (dude-feature-definition, Guardrail And Spec Gates). */
const GUARD_CHOICES = [
  ['accept', 'Accept', 'Saves the proposed rule to .dude/memory/guardrails.md, then resumes definition.', 'Accept guardrail'],
  ['edit', 'Edit', 'Lets you edit the proposed wording. Saves only your edited rule to .dude/memory/guardrails.md, then resumes definition.', 'Save edited guardrail'],
  ['reject', 'Reject', 'Saves nothing. Definition continues with the existing project and bundle guardrails.', 'Reject guardrail'],
  ['skip', 'Skip', 'Saves nothing. Definition continues with bundle defaults only.', 'Skip guardrails'],
];
const guardText = (q, st) => (st.choice === 'edit' ? (st.draft ?? q.candidate) : q.candidate).trim();
function guardResult(q, st) {
  if (st.choice === 'accept') return "The Spec Lead saved the candidate guardrail to .dude/memory/guardrails.md and resumed 089's definition.";
  if (st.choice === 'edit') return "The Spec Lead saved your edited guardrail to .dude/memory/guardrails.md and resumed 089's definition.";
  if (st.choice === 'reject') return "Nothing was saved to .dude/memory/guardrails.md. 089's definition resumed with the existing project and bundle guardrails.";
  return "Nothing was saved to .dude/memory/guardrails.md. 089's definition resumed with bundle defaults only.";
}
function canSend(q, st) {
  if (q.id === 'onb3') return Boolean(S.onb.count && S.onb.depth);
  if (q.kind === 'guardrail') return Boolean(st.choice) && Boolean(guardText(q, st));
  if (q.cls === 'fact') return Boolean((st.checks && st.checks.length) || st.select || (st.draft || '').trim());
  if (q.cls === 'permission') return (st.draft || '').trim() === q.confirmation;
  if (q.cls === 'preview') return st.choice === 'approve';
  return Boolean(st.choice);
}
/* What the answer said, frozen at send time for the workspace and the History receipt. */
function sentSummary(q, st) {
  if (!takesNote(q)) return null;
  const rows = [];
  if (q.cls === 'fact') {
    const picked = q.checks ? q.checks.options.filter(([v]) => (st.checks || []).includes(v)).map(([, l]) => l) : [];
    const screen = q.select ? (q.select.options.find(([v]) => v === st.select) || [])[1] : '';
    if (picked.length) rows.push([q.checks.label.replace(/\?$/, ''), picked.join('; ')]);
    if (screen) rows.push([q.select.label, screen]);
  } else {
    const list = q.cls === 'scope_choice' ? q.options.map((o) => [o.id, o.label]) : q.cls === 'onboarding' ? q.choices.map((o) => [o.id, o.label]) : OBS_CHOICES;
    const label = (list.find(([v]) => v === st.choice) || [])[1];
    if (label) rows.push(['Your choice', label]);
  }
  const note = (st.draft || '').trim();
  if (note) rows.push(['Your note', note]);
  return rows;
}
const sentHtml = (rows) => (rows && rows.length ? `<div class="rq-sent"><h3 class="lab">You sent</h3><dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>` : '');
function statusTone(key) {
  if (key === 'uncertain') return { cls: ' err', icon: 'warn' };
  if (['stale', 'declined', 'deferred', 'cancelled', 'unavailable'].includes(key)) return { cls: ' warn', icon: 'warn' };
  if (key === 'sending' || key === 'sent') return { cls: '', icon: 'clock' };
  return { cls: '', icon: 'check' };
}
function reqStatusHtml(st) {
  if (!st.phase || st.phase === 'pending') return '';
  const { cls, icon } = statusTone(st.outcome || st.phase);
  if (st.result) return `<div class="note rq-status rq-result${cls}" role="status">${ic(icon)}<span>${st.result}</span></div>`;
  const msg = st.phase === 'sending' ? '<b>Sending…</b> Sending to your Dude session.' : st.phase === 'sent' ? '<b>Sent — waiting for owner.</b> Delivered; waiting for the owner to recognize it.' : '<b>Accepted.</b> The owner recognized your answer.';
  return `<div class="note rq-status${cls}" role="status">${ic(icon)}<span>${msg}</span></div>`;
}
VIEWS.req = {
  back: () => backLabel() || 'Inbox',
  title: () => 'Inbox item',
  center() {
    const q = reqById(S.view.id); if (!q) return '<div class="cv"><p class="empty">This request is no longer current.</p></div>';
    const st = rqs(q.id), live = connected() && (!st.phase || st.phase === 'pending');
    const open = openRequests(), idx = open.findIndex((x) => x.id === q.id), isOpen = idx >= 0;
    const prev = isOpen && idx > 0 ? open[idx - 1] : null;
    const next = isOpen ? (idx < open.length - 1 ? open[idx + 1] : null) : (open[0] || null);
    const pos = isOpen ? `${idx + 1} of ${open.length}` : (open.length ? `${open.length} open remaining` : '');
    const util = `<div class="req-util" role="toolbar" aria-label="Message actions">
      <button type="button" class="btn quiet" data-act="rq-mark-unread" data-id="${q.id}" data-fkey="rq-unread"${isOpen ? '' : ' disabled'}>${ic('mail')}<span>Mark as unread</span></button>
      <span class="sp"></span>
      ${pos ? `<span class="hint">${esc(pos)}</span>` : ''}
      <div class="req-pager">
        <button type="button" class="btn" data-act="rq-nav" data-id="${prev ? prev.id : ''}" data-fkey="rq-prev" aria-label="Previous message"${prev ? '' : ' disabled'}>${ic('chev-left')}<span>Previous</span></button>
        <button type="button" class="btn" data-act="rq-nav" data-id="${next ? next.id : ''}" data-fkey="rq-next" aria-label="Next message"${next ? '' : ' disabled'}><span>Next</span>${ic('chev-right')}</button>
      </div>
    </div>`;
    const why = !connected() ? "Reconnecting to your Dude session. Nothing is sent until it's back; your answer stays here." : st.phase && st.phase !== 'pending' ? (st.outcome === 'uncertain' ? "Delivery couldn't be confirmed. Canvas won't resend; ask Dude in chat." : st.phase === 'sending' ? 'Sending to your Dude session.' : st.phase === 'sent' && !st.outcome ? 'Sent — waiting for owner.' : 'Answered. The status below shows what happened.') : canSend(q, st) ? '' : q.cls === 'permission' ? 'Type the confirmation text exactly to allow.' : q.cls === 'preview' ? 'Tick the approval box to approve this exact revision, or send annotations from Review.' : q.kind === 'guardrail' && st.choice === 'edit' ? 'Write the guardrail wording first.' : q.cls === 'fact' ? 'Choose an option or add a note first.' : takesNote(q) ? 'Choose an option first. Your note is sent with it.' : 'Answer the question first.';
    const sendLabel = q.cls === 'permission' ? 'Allow' : q.cls === 'preview' ? `Approve revision ${q.artifact.revision}` : q.kind === 'guardrail' ? ((GUARD_CHOICES.find((c) => c[0] === st.choice) || [])[3] || 'Send decision') : 'Send';
    return `<div class="cv"><div class="decide">
      ${util}
      <div><p class="sub" style="margin:0 0 4px">${ic(CLASS_IC[q.cls])}<span>${q.kind === 'guardrail' ? 'Scope choice · Guardrail checkpoint' : CLASSES[q.cls]}</span><span>${q.blocking ? 'Blocking' : 'Advisory'}</span><span>${esc(reqScopeName(q))}</span><span>From ${esc(q.owner)}</span>${q.at ? `<span>${esc(q.at)}</span>` : ''}${q.kind === 'guardrail' ? '<span class="tag">Illustrative checkpoint</span>' : ''}</p><h2 class="dq" id="rq-h" tabindex="-1" data-fkey="rq-h">${esc(q.prompt)}</h2></div>
      ${reqControls(q, st, live)}
      <div class="row-actions"><button type="button" class="btn primary" data-act="rq-send" data-id="${q.id}" data-fkey="rq-send"${why ? ` aria-disabled="true" aria-describedby="rq-why"` : ''}>${ic(q.cls === 'permission' ? 'lock' : 'send')}${sendLabel}</button>
        ${q.cls === 'permission' ? `<button type="button" class="btn" data-act="rq-decline" data-id="${q.id}" data-fkey="rq-decline"${live ? '' : ' aria-disabled="true"'}>Decline</button>` : ''}
        <button type="button" class="btn" data-act="rq-defer" data-id="${q.id}" data-fkey="rq-defer"${live ? '' : ' aria-disabled="true"'}>Defer</button>
        ${q.saveable ? `<button type="button" class="btn quiet" data-act="rq-save-idea" data-id="${q.id}" data-fkey="rq-save"${connected() ? '' : ' aria-disabled="true"'}>${ic('st-captured')}Save as idea</button>` : ''}</div>
      ${why ? `<p class="why-dis" id="rq-why">${esc(why)}</p>` : ''}${q.saveable ? '<p class="hint">Save as idea keeps this as new work. It does not answer the request or grant anything.</p>' : ''}
      ${reqStatusHtml(st)}${sentHtml(st.sent)}${q.kind === 'guardrail' && st.saved ? `<div class="row-actions" style="margin-top:0"><button type="button" class="btn" data-act="open-mem" data-cat="guardrails" data-i="${st.saved.i}" data-fkey="gr-mem">${ic('book')}Show in Memory</button><span class="hint">Opens the saved guardrail.</span></div>` : ''}${st.onbDone ? onbResult() : ''}${q.id === 'imp' && S.imp && S.imp.done ? `<div class="row-actions"><button type="button" class="btn primary" data-act="imp-receipt" data-fkey="imp-receipt">${ic('check')}Open import receipt</button></div>` : ''}
    </div></div>`;
  },
  right() {
    const q = reqById(S.view.id); if (!q) return '';
    const r = q.scope && q.scope.ideaPath ? rec(q.scope.ideaPath) : null;
    return `<div class="rhead"><h2>Request details</h2></div><div class="rbody"><div class="rsec"><dl class="kv"><dt>From</dt><dd>${esc(q.owner)}</dd><dt>Scope</dt><dd>${r ? `<button type="button" class="link tl" data-act="row-open" data-key="${esc(r.key)}">${esc(`${r.n} ${r.title}`)}</button>` : 'This chat session'}</dd><dt>Request</dt><dd><code>${esc(q.ref)}</code> · revision ${esc(q.rev)}</dd><dt>Source</dt><dd><code>${esc(q.source.path)}</code><br><span class="hint">${esc(String(q.source.revision).slice(0, 26))}${String(q.source.revision).length > 26 ? '…' : ''}</span></dd></dl></div>
      <div class="rsec"><h3>Coverage</h3><p class="hint">${coverage() === 'confirmed' ? "Current: read from Dude's live requests." : coverage() === 'partial' ? 'Read from a partial feed; this request is current, others may be waiting.' : "Can't confirm this request is still current."} If its source changes, Canvas asks you to reread before sending.</p></div>
      ${r ? `<div class="rsec"><button type="button" class="btn" data-act="row-open" data-key="${esc(r.key)}">${ic('back')}Return to ${esc(r.n)}</button></div>` : ''}</div>`;
  },
};
function onbResult() {
  const o = S.onb;
  return `<div class="note">${ic('check')}<span><b>Recommended first step:</b> ${o.count === 'several' ? 'capture each feature, then define the first one' : 'describe one small feature'}${o.depth === 'implement' ? ' and run it in Lightweight execution' : ' and define it (Definition only)'}.${o.constraints ? ` Dude keeps your constraint: “${esc(o.constraints)}”.` : ''}
    <span class="row-actions" style="margin-top:6px"><button type="button" class="btn primary" data-act="nav" data-v="new" data-fkey="onb-next">${ic('plus')}Describe the feature</button><button type="button" class="btn" data-act="pack-op" data-name="coding" data-op="install" data-fkey="onb-pack">${ic('pack')}Optional: preview the coding pack</button></span></span></div>`;
}
function sendReq(id, kind = 'send') {
  const q = reqById(id), st = rqs(id);
  if (kind === 'send' && !canSend(q, st)) return;
  st.sent = kind === 'send' ? sentSummary(q, st) : null;
  st.phase = 'sending'; render(); announce('Sending');
  const fin = (outcome, note) => {
    st.outcome = outcome; st.phase = ['accepted', 'applied', 'permission_ack'].includes(outcome) ? outcome : st.phase;
    S.receipts.push({ id: `r${S.receipts.length + 1}`, cls: q.cls, owner: q.owner, prompt: q.prompt, outcome, at: new Date(Date.parse(MOCK_NOW) + 60000 * (S.receipts.length + 3)).toISOString(), scope: q.scope && q.scope.ideaPath ? (rec(q.scope.ideaPath) || {}).n : '', note, answer: st.sent, local: true, phase: st.phase, reqId: id });
    render(); announce(OUTCOME[outcome]);
  };
  go(() => {
    if (M.state === 'uncertain') { if (q.id === 'preview' && S.rv) S.rv.unc = 'approval'; st.phase = 'sent'; st.result = "<b>Delivery uncertain.</b> Canvas couldn't confirm Dude received this and will not resend it. Your answer stays here. Ask Dude in chat."; fin('uncertain', "Canvas couldn't confirm delivery and will not resend. Check with Dude in chat."); return; }
    if (kind === 'defer') { st.phase = 'sent'; st.result = '<b>Deferred.</b> Dude decides when to ask again; nothing was saved as an idea.'; fin('deferred', 'Deferral asks Dude to wait. Nothing was saved as an idea.'); return; }
    if (kind === 'decline') { st.phase = 'sent'; st.result = '<b>Declined.</b> Nothing was changed.'; fin('declined', 'You declined. Nothing changed.'); return; }
    st.phase = 'sent'; render(); announce('Sent — waiting for owner');
    go(() => {
      st.phase = 'accepted'; render(); announce('Accepted');
      if (q.cls === 'permission') { st.outcome = 'permission_ack'; st.phase = 'accepted'; }
      go(() => {
        if (q.id === 'guard') {
          S.defining = 'writing';
          if (['accept', 'edit'].includes(st.choice)) { S.mem.added.push({ cat: 'guardrails', text: guardText(q, st), at: fmtT(nowLocal(5)) }); st.saved = { i: (DATA.team.memory.guardrails || []).length + S.mem.added.filter((x) => x.cat === 'guardrails').length - 1 }; }
          bumpWorld();
        }
        if (q.id === 'onb3') st.onbDone = true;
        if (q.id === 'imp') { S.imp.done = true; const src = AG('dude-pack-release-manager.agent.md'); S.imported = { file: 'release-manager.agent.md', name: src ? src.name : 'Release Manager', description: src ? src.description : '', from: S.imp.src }; }
        if (q.id === 'preview') { S.designApproved = true; bumpWorld(); }
        const notes = { guard: guardResult(q, st), onb3: 'Dude recorded your answers for this session.', preview: 'Dude recorded your approval of exactly revision r4 in the spec.', imp: 'Dude wrote .github/agents/release-manager.agent.md; see the import receipt.' };
        const outcome = q.cls === 'permission' ? 'permission_ack' : 'applied';
        st.phase = outcome === 'permission_ack' ? 'accepted' : 'applied';
        st.result = `<b>${OUTCOME[outcome]}.</b> ${esc(notes[q.id] || 'The owner reported the change.')}`;
        fin(outcome, notes[q.id] || 'The owner reported the change.');
      });
    });
  });
}
VIEWS.receipt = {
  back: () => backLabel() || 'Inbox',
  title: () => 'Receipt',
  center() {
    const h = historyList().find((x) => x.id === S.view.id); if (!h) return '<div class="cv"><p class="empty">Receipt not found.</p></div>';
    const { cls, icon } = statusTone(h.outcome);
    return `<div class="cv"><div class="decide">
      <div><p class="sub" style="margin:0 0 4px">${ic(CLASS_IC[h.cls] || 'info')}<span>${CLASSES[h.cls] || ''}</span>${h.scope ? `<span>${esc(h.scope)}</span>` : ''}<span>${fmtDT(h.at)}</span><span class="tag">${h.local ? 'This session' : 'Illustrative'}</span></p><h2 class="dq" id="rc-h" tabindex="-1" data-fkey="rc-h">${esc(h.prompt)}</h2></div>
      <div class="note rq-status${cls}" role="status">${ic(icon)}<span><span class="pill rq-pill">${esc(OUTCOME[h.outcome])}</span> ${esc(h.note || '')}</span></div>
      ${sentHtml(h.answer)}
      ${h.outcome === 'uncertain' ? `<div class="note warn">${ic('warn')}<span>Canvas never replays an uncertain delivery. If Dude did not get it, answer again from the current request.</span></div>` : ''}
      ${h.outcome === 'stale' ? `<div class="note warn">${ic('warn')}<span>Stale context: the source changed after you opened the request. Your draft was kept; the current request asks again.</span></div>` : ''}</div></div>`;
  },
  right() { return inboxRight(); },
};

/* Save as idea dialog --------------------------------------------------------- */
DIALOGS.saveIdea = (d) => {
  const q = reqById(d.id), text = d.text;
  if (d.done) return { title: 'Saved as idea', body: `<p><b>Saved: ${esc(d.saved.n)} — ${esc(d.saved.title)}</b></p><p class="hint">Dude's note: captured from the ${esc(CLASSES[q.cls])} request. The request is still open; this did not answer it or grant anything.</p>`, foot: `<button type="button" class="btn" data-act="dlg-close">Close</button><button type="button" class="btn primary" data-act="open-created" data-key="${esc(d.saved.key)}" data-fkey="dlg-open">Open saved work</button>` };
  if (d.uncertain) return { title: 'Save as idea: delivery uncertain', steps: ['Check the text', 'Save', 'Read back'], at: 1,
    body: `${uncertainNote('this text to save as an idea', 'Nothing was read back as saved, and the text stays below.')}<div class="quote">${esc(text)}</div><p class="hint">The request is still open; this did not answer it or grant anything.</p>`,
    foot: `<button type="button" class="btn" data-act="dlg-close" data-fkey="dlg-cancel">Close</button><button type="button" class="btn primary" data-act="save-idea-go" data-fkey="dlg-go" aria-disabled="true" aria-describedby="si-why">${ic('st-captured')}Save as idea</button><span class="vh" id="si-why">Delivery couldn't be confirmed. Canvas won't resend; ask Dude in chat.</span>` };
  return { title: 'Save as idea', steps: ['Check the text', 'Save', 'Read back'], at: d.sending ? 1 : 0,
    body: `<p>Dude will save exactly this as new captured work:</p><div class="quote">${esc(text)}</div><p class="hint">This does not answer the request, defer it, or grant permission.</p>${d.sending ? '<p role="status">Saving…</p>' : ''}`,
    foot: `<button type="button" class="btn" data-act="dlg-close" data-fkey="dlg-cancel">Cancel</button><button type="button" class="btn primary" data-act="save-idea-go" data-fkey="dlg-go"${d.sending ? ' aria-disabled="true"' : ''}>${ic('st-captured')}Save as idea</button>` };
};
