/* =====================================================================
   New work: all four Dude intake paths + context attachments
   Modes: Idea / Feature, GitHub issue, New Epic, Report a problem
   ===================================================================== */
const NW_MODES = [
  ['idea', 'Idea / Feature', 'st-captured'],
  ['issue', 'GitHub issue', 'issue'],
  ['epic', 'New Epic', 'epic'],
  ['problem', 'Report a problem', 'flag'],
];

const ATT_PRESETS = {
  idea: [
    { id: 'notes', name: 'notes.md', meta: '4.2 KB', kind: 'note', btn: '+ Attach notes.md' },
    { id: 'shot', name: 'ui-issue.png', meta: 'screenshot', kind: 'image', btn: '+ Attach screenshot.png' },
    { id: 'repo', name: 'src/extensions/dude/frontend/app.jsx', meta: 'repo file', kind: 'code', btn: '+ Reference repo file' },
  ],
  epic: [
    { id: 'brief', name: 'epic-outline.md', meta: '3.1 KB', kind: 'note', btn: '+ Attach notes.md' },
    { id: 'shot', name: 'flow-sketch.png', meta: 'screenshot', kind: 'image', btn: '+ Attach screenshot.png' },
    { id: 'repo', name: 'docs/commands.md', meta: 'repo file', kind: 'code', btn: '+ Reference repo file' },
  ],
  problem: [
    { id: 'log', name: 'error.log', meta: '6.8 KB', kind: 'code', btn: '+ Attach error.log' },
    { id: 'shot', name: 'screenshot.png', meta: 'screenshot', kind: 'image', btn: '+ Attach screenshot.png' },
  ],
};

const GH_ISSUES = [
  {
    num: 142, title: 'Canvas theme flickers on window wake', labels: ['bug', 'canvas'], author: '@eg-c', age: '2d ago', comments: 3,
    body: 'When macOS wakes from sleep while Canvas is set to Match system, the surface briefly paints light tokens before settling on dark mode. Moving theme resolution before the first render frame prevents the flash.',
    latestComment: { author: '@m-patel', age: '1d ago', text: 'Reproduced on macOS 15 with Chromium headless and the GitHub app host frame. Applying data-mode synchronously on script load fixes the initial frame.' },
  },
  {
    num: 138, title: 'Support multi-select options in Inbox', labels: ['enhancement', 'inbox'], author: '@m-patel', age: '4d ago', comments: 5,
    body: 'Several Spec Lead clarification prompts ask for multiple affected screens or constraints. Inbox should let an owner send checkbox options alongside a single dropdown instead of forcing free text.',
    latestComment: { author: '@eg-c', age: '2d ago', text: 'Prototyped in Round 5 rev 2. Full agent-authored controls belong in the follow-up A2UI feature.' },
  },
  {
    num: 131, title: 'Add keyboard shortcut to focus Find work', labels: ['accessibility', 'canvas'], author: '@j-lin', age: '6d ago', comments: 2,
    body: 'Keyboard users need a single shortcut (for example Cmd/Ctrl+K or /) to open Find work from Workbench or an open work item without tabbing back to the top bar.',
    latestComment: { author: '@j-lin', age: '5d ago', text: 'Make sure the shortcut ignores presses while focus is inside an input, textarea, or select.' },
  },
  {
    num: 127, title: 'Export retrospective summary to markdown', labels: ['enhancement', 'rubber-duck'], author: '@s-ortiz', age: '9d ago', comments: 1,
    body: 'After closing a feature with a Rubber Duck retrospective, add an action to copy or save a clean Markdown summary of lessons and open follow-ups.',
    latestComment: { author: '@s-ortiz', age: '8d ago', text: 'Keep retrospectives advisory only; exporting should not mutate .dude/memory/ automatically.' },
  },
  {
    num: 119, title: 'Document Pele diagram theming tokens', labels: ['docs', 'diagrams'], author: '@eg-c', age: '12d ago', comments: 4,
    body: 'Document how Canvas maps Clearline, Dude, and Strata surface and border variables onto --pele-bg, --pele-fg, --pele-line, and --pele-accent without breaking strict CSP.',
    latestComment: { author: '@m-patel', age: '3d ago', text: 'Verified Pele v1.13.0 works with { images: false, links: false } and existing style-src unsafe-inline.' },
  },
];

const PROBLEM_TARGETS = [
  ['', 'Standalone problem (not in GitHub)', ''],
  [K['089'], '089 Dude Canvas Redesign', '089-dude-canvas-redesign'],
  [`${K['094']}::T002@r8m3v6k1`, '094 Epic Continuity · T002', '094-epic-continuity T002@r8m3v6k1'],
  [`${K['097']}::T002@g7p3m9s1`, '097 Raise Node minimum · T002', '097-raise-node-minimum T002@g7p3m9s1'],
];

const DEP_DEFAULTS = [K['067'], K['085'], K['089'], K['087'], K['094'], K['097']];

function nextNumber() { const ns = world().recs.map((r) => Number(r.n)).filter((n) => !Number.isNaN(n)); return String((ns.length ? Math.max(...ns) : 0) + 1).padStart(3, '0'); }
function deriveTitle(t) {
  if (/sign.?in/i.test(t) && /email|link|password/i.test(t)) return 'Email sign-in';
  const m = /([\w.-]+\/[\w.-]+)#(\d+)/.exec(t); if (m) return `Issue ${m[1]}#${m[2]}`;
  const w = firstSentence(t).replace(/[.!?]$/, '').split(/\s+/).slice(0, 6).join(' ');
  return w.charAt(0).toUpperCase() + w.slice(1);
}
function fmtBytes(n) {
  if (!n || n < 1024) return `${n || 0} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
function attIcon(kind) { return kind === 'image' ? 'image' : kind === 'code' ? 'code' : 'note'; }
function nwAttList(scope) {
  if (scope === 'epic') return S.nw.epic.attachments;
  if (scope === 'problem') return S.nw.problem.attachments;
  return S.nw.idea.attachments;
}
function addNwAttachment(scope, item) {
  const list = nwAttList(scope);
  if (list.some((x) => x.name === item.name)) return false;
  list.push({ id: `${scope}-${Date.now()}-${list.length}`, ...item });
  return true;
}
function addFilesToDropzone(scope, fileList) {
  const files = [...(fileList || [])];
  if (!files.length) return;
  if (scope === 'prose') {
    const f = files[0];
    const kind = /\.(md|txt|docx)$/i.test(f.name) ? 'note' : 'code';
    S.apps.prose.file = { id: `drop-${Date.now()}`, name: f.name, meta: fmtBytes(f.size || 1840), kind, sample: 'custom', raw: 'In today\'s fast-paced development landscape, this release empowers teams to seamlessly leverage new tooling. It is not just an update, it is a game-changing shift that unlocks faster workflows. Update the CLI to v2.4 and run npm test.' };
    S.apps.prose.result = null;
    render(); announce(`Loaded ${f.name} into Prose Polisher`);
    return;
  }
  let added = 0;
  for (const f of files) {
    const kind = /\.(png|jpe?g|gif|webp|svg)$/i.test(f.name) ? 'image' : /\.(js|mjs|ts|tsx|jsx|json|log|css|html|yml|yaml)$/i.test(f.name) ? 'code' : 'note';
    if (addNwAttachment(scope, { name: f.name, meta: fmtBytes(f.size || 2048), kind })) added += 1;
  }
  render();
  if (added) announce(`Attached ${plural(added, 'file')}`);
}

function attachmentControl(scope, label, hint, disabled = false) {
  const list = nwAttList(scope);
  const presets = ATT_PRESETS[scope] || ATT_PRESETS.idea;
  const rows = list.length ? `<ul class="plain att-list" aria-label="Attached files">${list.map((a, i) => `<li class="att-row">${ic(attIcon(a.kind))}<span class="att-name">${esc(a.name)}</span><span class="att-meta">${esc(a.meta)}</span><button type="button" class="btn quiet att-rm" data-act="nw-att-rm" data-scope="${scope}" data-i="${i}" data-fkey="att-rm:${scope}:${i}" aria-label="Remove ${esc(a.name)}"${disabled ? ' disabled' : ''}>${ic('close')}<span>Remove</span></button></li>`).join('')}</ul>` : '';
  return `<div class="field nw-att">
    <div class="nw-att-h"><span class="lab">${esc(label)}</span>${list.length ? `<span class="pill">${plural(list.length, 'file')}</span>` : ''}</div>
    <div class="dropzone" data-dropzone="${scope}">
      <div class="dz-main">${ic('upload')}<div class="dz-copy"><span>Drop screenshots, Markdown notes, or files here</span><span class="hint">${esc(hint)}</span></div>
        <button type="button" class="btn" data-act="nw-file-pick" data-scope="${scope}" data-fkey="dz-pick:${scope}"${disabled ? ' disabled' : ''}>${ic('clip')}Choose file</button>
        <input type="file" multiple class="vh" tabindex="-1" aria-hidden="true" data-file-input="${scope}">
      </div>
      <div class="dz-quick" role="group" aria-label="Quick sample attachments">
        ${presets.map((p) => {
          const already = list.some((x) => x.name === p.name);
          return `<button type="button" class="btn dz-sample" data-act="nw-att-preset" data-scope="${scope}" data-pid="${p.id}" data-fkey="att-add:${scope}:${p.id}"${disabled || already ? ' aria-disabled="true"' : ''}>${esc(already ? `Attached ${p.name}` : p.btn)}</button>`;
        }).join('')}
      </div>
    </div>
    ${rows}
  </div>`;
}

function nwModeSwitcher() {
  return `<div class="nw-switch"><div class="seg" role="group" aria-label="New work type">${NW_MODES.map(([v, l, icon]) => `<button type="button" aria-pressed="${S.nw.mode === v}" data-act="nw-mode" data-v="${v}" data-fkey="nw-mode:${v}">${ic(icon)}${esc(l)}</button>`).join('')}</div></div>`;
}

function availableEpics() {
  const list = [];
  if (M.scenario === 3) LIGHTWEIGHT_EPICS.forEach((e) => list.push({ id: e.id, title: e.title }));
  (S.customEpics || []).forEach((e) => list.push({ id: e.id, title: `Epic · ${e.title}` }));
  return list;
}

function depCandidates(q, exclude = []) {
  const all = world().recs;
  const ex = new Set(exclude);
  if (q.trim()) return all.filter((r) => !ex.has(r.key) && matchQ(q.trim(), r.n, r.title, r.slug)).slice(0, 6);
  const picks = DEP_DEFAULTS.map((k) => rec(k)).filter((r) => r && !ex.has(r.key));
  return picks.length ? picks : all.filter((r) => !ex.has(r.key)).slice(0, 6);
}

/* ---- Mode 1: Idea / Feature ------------------------------------------------- */
function captureWhy() {
  if (!connected()) return "Reconnecting to your Dude session. Your text stays here; nothing is sent until it's back.";
  if (S.imp && S.imp.reqOn && !S.imp.done) return 'An import is still being finished. Your text stays here.';
  if (openRequests().some((q) => q.blocking && !q.saveable) && M.scenario === 2) return 'Answer the waiting Inbox item first. New work will not interrupt it.';
  if (S.cap.phase === 'uncertain') return "Dude hasn't confirmed your last capture. Check in chat before sending again.";
  if (S.cap.phase === 'sending' || S.cap.phase === 'working') return 'Already sending.';
  if (!S.cap.text.trim()) return 'Describe the work first.';
  return '';
}

function ideaModeHtml() {
  const c = S.cap, id = S.nw.idea, why = captureWhy(), done = c.phase === 'done';
  const epics = availableEpics();
  const depRecs = id.deps.map((k) => rec(k)).filter(Boolean);
  const cands = depCandidates(id.depQ, id.deps);
  const depPreview = depRecs.length ? `<div class="dep-preview" aria-label="Dependency preview">${depRecs.map((r) => `<span class="dep-node">${esc(r.n)}</span>`).join('<span class="hint">+</span>')}${ic('chev-right')}<span class="dep-node cur">${esc(c.text.trim() ? deriveTitle(c.text) : 'New work')}</span></div>` : '';
  const extraParts = [];
  if (c.saved && c.saved.attachments) extraParts.push(`${plural(c.saved.attachments, 'context attachment')}`);
  if (c.saved && c.saved.depNums && c.saved.depNums.length) extraParts.push(`${plural(c.saved.depNums.length, 'depends-on prerequisite')} (${c.saved.depNums.join(', ')})`);
  const savedExtra = extraParts.length ? ` Included ${extraParts.join(' and ')}.` : '';
  const result = done ? `<div class="note">${ic('check')}<span><b>Saved: ${esc(c.saved.n)} — ${esc(c.saved.title)}</b><br>Dude's note: ${esc(c.saved.mode === 'save' ? 'saved for later; nothing else started.' : 'saved; brainstorming continues in your chat session.')}${esc(savedExtra)} <span class="row-actions" style="margin-top:6px"><button type="button" class="btn primary" data-act="open-created" data-key="${esc(c.saved.key)}" data-fkey="cap-open">Open saved work</button><button type="button" class="btn" data-act="cap-another" data-fkey="cap-another">Describe more work</button></span></span></div>`
    : c.phase === 'uncertain' ? `<div class="note err">${ic('warn')}<span><b>Delivery uncertain.</b> Canvas couldn't confirm Dude received your text and will not resend it. Your text is still here. Ask Dude in chat whether it was captured.</span></div>`
    : c.phase ? `<div role="status">${handoffStepper(c.phase)}</div>` : '';

  const promptParts = [`@dude brainstorm ${c.text || '<your words>'}`];
  if (id.attachments.length) promptParts.push(`attachments: ${id.attachments.map((a) => a.name).join(', ')}`);
  if (depRecs.length) promptParts.push(`depends-on: ${depRecs.map((r) => r.n).join(', ')}`);
  if (id.epic) { const ep = epics.find((e) => e.id === id.epic); if (ep) promptParts.push(`epic: ${ep.title}`); }

  return `<div class="field"><label class="lab" for="cap" style="font-size:var(--t-h2)">What do you want to build or change?</label><textarea class="input" id="cap" rows="4" data-bind="cap" data-fkey="cap" aria-describedby="cap-ex${why ? ' cap-why' : ''}" placeholder="Describe the feature, change, or problem in plain language"${done ? ' readonly' : ''}>${esc(c.text)}</textarea></div>
    <p id="cap-ex" class="hint" style="margin-top:-8px">Examples: <button type="button" class="link" data-act="cap-ex" data-v="Sign-in fails after the laptop wakes from sleep.">“Sign-in fails after the laptop wakes from sleep.”</button> or <button type="button" class="link" data-act="cap-ex" data-v="Add a compact keyboard shortcut guide in Settings.">“Add a compact keyboard shortcut guide in Settings.”</button>.</p>
    ${attachmentControl('idea', 'Context attachments (optional)', 'Attached notes, screenshots, or repo files go with your brainstorm.', done)}
    <details class="disc nw-sec" data-nw-meta="idea"${id.metaOpen ? ' open' : ''}><summary data-fkey="nw-meta-toggle">${ic('chev-right', 'chev')}Epic &amp; Dependencies (optional)${depRecs.length || id.epic ? ` · <span class="muted">${[id.epic ? 'Epic set' : '', depRecs.length ? `${depRecs.length} prerequisite${depRecs.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ')}</span>` : ''}</summary>
      <div class="dbody nw-sec-b">
        <div class="nw-inline-row">
          <div class="field" style="flex:1 1 220px"><label class="lab" for="nw-epic-sel">Epic</label>
            <select class="input" id="nw-epic-sel" data-bind="nw-idea-epic" data-fkey="nw-idea-epic"${done ? ' disabled' : ''}>
              <option value="">None (standalone)</option>
              ${epics.map((e) => `<option value="${esc(e.id)}"${id.epic === e.id ? ' selected' : ''}>${esc(e.title)}</option>`).join('')}
            </select>
          </div>
          <button type="button" class="btn" data-act="nw-mode" data-v="epic" data-fkey="nw-to-epic" style="align-self:end">${ic('epic')}Create new Epic</button>
        </div>
        <div class="field">
          <label class="lab" for="nw-dep-q">Depends on (<code>depends-on:</code> prerequisites)</label>
          <input class="input" id="nw-dep-q" type="search" placeholder="Search existing features by number or title (for example 085)" value="${esc(id.depQ)}" data-bind="nw-dep-q" data-fkey="nw-dep-q"${done ? ' disabled' : ''}>
          ${depRecs.length ? `<div class="dep-pills" aria-label="Selected prerequisites">${depRecs.map((r) => `<span class="dep-pill"><span><b>${esc(r.n)}</b> ${esc(r.title)}</span><button type="button" class="btn quiet dep-rm" data-act="nw-dep-rm" data-key="${esc(r.key)}" data-fkey="dep-rm:${esc(r.n)}" aria-label="Remove prerequisite ${esc(r.n)}"${done ? ' disabled' : ''}>${ic('close')}</button></span>`).join('')}</div>` : ''}
          ${depPreview}
          ${cands.length && !done ? `<div class="dep-cands" role="group" aria-label="Add prerequisite">${cands.map((r) => `<button type="button" class="btn dep-add" data-act="nw-dep-add" data-key="${esc(r.key)}" data-fkey="dep-add:${esc(r.n)}">${ic('plus')}<span><b>${esc(r.n)}</b> ${esc(r.title)}</span></button>`).join('')}</div>` : ''}
        </div>
      </div>
    </details>
    ${done ? '' : `<div class="row-actions" style="margin-top:0"><button type="button" class="btn primary" data-act="cap-send" data-v="brainstorm" data-fkey="cap-brainstorm"${why ? ' aria-disabled="true" aria-describedby="cap-why"' : ''}>${ic('comment')}Brainstorm with Dude</button><button type="button" class="btn" data-act="cap-send" data-v="save" data-fkey="cap-save"${why ? ' aria-disabled="true" aria-describedby="cap-why"' : ''}>${ic('save')}Save for later</button><button type="button" class="btn quiet" data-act="cap-cancel" data-fkey="cap-cancel">Cancel</button></div>`}
    ${why && !done ? `<p class="why-dis" id="cap-why">${esc(why)}</p>` : ''}
    ${result}
    <details class="disc sprompt"><summary>${ic('chev-right', 'chev')}Session prompt</summary><div class="dbody" style="margin-left:0"><p class="hint">Canvas sends your words and context to the active Copilot session.</p><pre>${esc(promptParts.join('\n'))}</pre></div></details>`;
}

function sendCapture(mode) {
  if (captureWhy()) return;
  S.cap.phase = 'sending'; S.cap.mode = mode; render(); announce('Sending to Dude session');
  go(() => {
    if (M.state === 'uncertain') { S.cap.phase = 'uncertain'; render(); announce('Delivery uncertain'); return; }
    S.cap.phase = 'working'; render();
    go(() => {
      const id = S.nw.idea;
      const n = nextNumber(), title = deriveTitle(S.cap.text), slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const key = `.dude/ideas/${n}-${slug}.md`;
      const depNums = id.deps.map((k) => rec(k)).filter(Boolean).map((r) => r.n);
      S.created.push({ key, n, title, slug, text: S.cap.text, deps: [...id.deps], attachments: [...id.attachments], epic: id.epic || null });
      if (id.epic) {
        const custom = S.customEpics.find((e) => e.id === id.epic);
        if (custom && !custom.keys.includes(key)) custom.keys.push(key);
      }
      S.cap.saved = { key, n, title, mode, attachments: id.attachments.length, depNums };
      S.cap.phase = 'done'; bumpWorld(); S.focusKey = 'cap-open'; render(); announce(`Saved: ${n} — ${title}`);
    });
  });
}

/* ---- Mode 2: GitHub issue picker -------------------------------------------- */
function ghFiltered() {
  const q = S.nw.gh.q.trim().toLowerCase();
  if (!q) return GH_ISSUES;
  return GH_ISSUES.filter((it) => `#${it.num}`.includes(q) || String(it.num).includes(q) || it.title.toLowerCase().includes(q) || it.labels.some((l) => l.toLowerCase().includes(q)) || it.author.toLowerCase().includes(q));
}
function ghSelected() {
  const list = ghFiltered();
  return list.find((it) => it.num === S.nw.gh.sel) || list[0] || GH_ISSUES[0];
}
function ghWhy() {
  if (!connected()) return "Reconnecting to your Dude session. Nothing is sent until it's back.";
  if (S.nw.gh.phase === 'sending' || S.nw.gh.phase === 'working') return 'Already sending.';
  if (!ghFiltered().length) return 'Choose an issue first.';
  return '';
}

function issueModeHtml() {
  const g = S.nw.gh, list = ghFiltered(), sel = ghSelected(), why = ghWhy();
  const signedOutNote = (!connected() || S.account !== 'signed')
    ? `<p class="hint">Live issue reads require your GitHub sign-in and connection. <button type="button" class="link tl" data-act="settings-tab" data-v="accounts" data-fkey="gh-acct-link">Settings &gt; Accounts</button></p>` : '';
  const result = g.phase === 'done' && g.saved
    ? `<div class="note">${ic('check')}<span><b>Saved: ${esc(g.saved.n)} — ${esc(g.saved.title)}</b><br>${esc(g.saved.summary)} <span class="row-actions" style="margin-top:6px"><button type="button" class="btn primary" data-act="open-created" data-key="${esc(g.saved.key)}" data-fkey="gh-open">Open saved work</button><button type="button" class="btn" data-act="nw-gh-reset" data-fkey="gh-another">Pick another issue</button></span></span></div>`
    : g.phase === 'uncertain' ? uncertainNote(`issue #${sel.num}`, 'Your selection stays below.')
    : g.phase ? `<div role="status">${handoffStepper(g.phase)}</div>` : '';

  return `<div class="nw-gh-bar">
      <label class="inl" style="display:inline-flex;align-items:center;gap:6px;font-size:var(--t-sm)"><span class="muted">Repository</span>
        <select class="input" data-bind="nw-gh-repo" data-fkey="nw-gh-repo" aria-label="GitHub repository"><option value="E-G-C/dude"${g.repo === 'E-G-C/dude' ? ' selected' : ''}>E-G-C/dude</option></select>
      </label>
      <input class="input search" type="search" placeholder="Filter issues by #number, title, or label" aria-label="Filter GitHub issues" value="${esc(g.q)}" data-bind="nw-gh-q" data-fkey="nw-gh-q">
    </div>
    <p class="qual" style="margin-top:-6px">${ic('info')}<span><span class="tag" style="margin-right:6px">Example issues</span>This repo has 0 open issues today; live Canvas reads <code>gh issue list</code>.</span></p>
    <div class="list" role="listbox" aria-label="Open GitHub issues in ${esc(g.repo)}">
      ${list.length ? list.map((it) => `<button type="button" role="option" class="gh-row" aria-selected="${sel && sel.num === it.num}" data-act="nw-gh-pick" data-num="${it.num}" data-fkey="gh:${it.num}">
        <span class="gh-ic">${ic('issue')}</span>
        <span class="gh-main"><span class="gh-title"><span class="mono muted">#${it.num}</span> <span>${hl(it.title, g.q)}</span></span>
          <span class="gh-meta">${it.labels.map((l) => `<span class="pill">${esc(l)}</span>`).join('')}<span>${esc(it.author)}</span><span>${esc(it.age)}</span><span class="gh-cm">${ic('comment')}${it.comments}</span></span>
        </span></button>`).join('') : '<p class="empty">No issues match that filter.</p>'}
    </div>
    ${sel ? `<div class="row-actions" style="margin-top:0">
      <button type="button" class="btn primary" data-act="nw-gh-send" data-v="brainstorm" data-fkey="gh-brainstorm"${why ? ' aria-disabled="true" aria-describedby="gh-why"' : ''}>${ic('comment')}Brainstorm this issue</button>
      <button type="button" class="btn" data-act="nw-gh-send" data-v="ship" data-fkey="gh-ship"${why ? ' aria-disabled="true" aria-describedby="gh-why"' : ''}>${ic('play')}Fix / Ship issue</button>
      <button type="button" class="btn" data-act="nw-gh-send" data-v="save" data-fkey="gh-save"${why ? ' aria-disabled="true" aria-describedby="gh-why"' : ''}>${ic('save')}Save for later</button>
    </div>` : ''}
    ${why ? `<p class="why-dis" id="gh-why">${esc(why)}</p>` : ''}
    ${signedOutNote}
    ${result}
    ${sel ? `<details class="disc sprompt"><summary>${ic('chev-right', 'chev')}Session prompt</summary><div class="dbody" style="margin-left:0"><pre>${esc(`@dude brainstorm ${g.repo}#${sel.num}`)}</pre></div></details>` : ''}`;
}

function sendGhIssue(action) {
  if (ghWhy()) return;
  const g = S.nw.gh, sel = ghSelected(); if (!sel) return;
  g.phase = 'sending'; render(); announce(`Sending issue #${sel.num}`);
  go(() => {
    if (uncertainNow()) { g.phase = 'uncertain'; render(); announce('Delivery uncertain'); return; }
    g.phase = 'working'; render();
    go(() => {
      const n = nextNumber(), title = `#${sel.num} ${sel.title}`, slug = sel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const key = `.dude/ideas/${n}-${slug}.md`;
      S.created.push({ key, n, title, slug, text: `From ${g.repo}#${sel.num}: ${sel.body}` });
      const summary = action === 'ship' ? `Imported ${g.repo}#${sel.num} and queued Fix / Ship in your Dude session.` : action === 'save' ? `Saved ${g.repo}#${sel.num} for later under Captured.` : `Imported ${g.repo}#${sel.num}; brainstorming continues in your chat session.`;
      g.saved = { key, n, title, summary }; g.phase = 'done'; bumpWorld(); S.focusKey = 'gh-open'; render(); announce(`Saved: ${n} — ${title}`);
    });
  });
}

/* ---- Mode 3: New Epic + live dependency diagram ----------------------------- */
function epicMemberItems() {
  const ep = S.nw.epic;
  const items = [];
  ep.members.forEach((k) => { const r = rec(k); if (r) items.push({ id: r.key, num: r.n, label: `${r.n} ${r.title}`, stage: r.stage, draft: false }); });
  ep.drafts.forEach((d) => items.push({ id: d.id, num: 'Draft', label: `Draft · ${d.title}`, stage: 'captured', draft: true }));
  return items;
}

function epicPreviewGraph() {
  const ep = S.nw.epic;
  const items = epicMemberItems();
  if (!items.length) return '<p class="hint">Select existing features or add a draft feature to preview the dependency flow.</p>';
  const ids = new Set(items.map((x) => x.id));
  const validLinks = ep.links.filter(([f, p]) => ids.has(f) && ids.has(p) && f !== p);
  const lvl = new Map();
  const calc = (id, seen = new Set()) => {
    if (lvl.has(id)) return lvl.get(id);
    if (seen.has(id)) return 0;
    seen.add(id);
    const prs = validLinks.filter(([f]) => f === id).map(([, p]) => p);
    const v = prs.length ? 1 + Math.max(...prs.map((p) => calc(p, seen))) : 0;
    lvl.set(id, v);
    return v;
  };
  items.forEach((x) => calc(x.id));
  const maxL = Math.max(0, ...items.map((x) => lvl.get(x.id)));
  const cols = [];
  for (let l = 0; l <= maxL; l += 1) cols.push(items.filter((x) => lvl.get(x.id) === l));
  const head = (l) => (maxL === 0 ? 'Features' : l === 0 ? 'Prerequisites' : l === maxL ? 'Follows' : 'Then');
  const edges = validLinks.map(([f, p]) => [p, f, '']);
  cols[maxL].forEach((x) => edges.push([x.id, 'ep:combo', 'dash']));
  const stOf = (x) => ({ done: 'done', progress: 'cur', blocked: 'blk', defined: 'up', captured: 'up' }[x.stage] || 'up');
  const colsHtml = cols.map((col, i) => `<div class="dg-col"><p class="dg-ch">${head(i)}</p>${col.map((x) => dnode(x.id, { label: x.label, sub: x.draft ? 'New draft feature' : STAGE_WORD[x.stage], state: stOf(x) })).join('')}</div>`).join('')
    + `<div class="dg-col"><p class="dg-ch">Combined check</p>${dnode('ep:combo', { label: 'Combined check', sub: ep.check.trim() || 'After all features finish', state: 'up', glyph: 'combo' })}</div>`;
  return `<figure class="dg-box" aria-label="Live Epic dependency preview"><p class="lab" style="margin-bottom:8px">Live dependency preview</p>
    <div class="dg dg-cols" role="group" aria-label="Epic dependency flow preview"${edgesAttr(edges)}>${colsHtml}</div>
    <figcaption class="dg-cap">Updates as you add features and <code>depends-on:</code> links.</figcaption></figure>`;
}

function epicWhy() {
  if (!connected()) return "Reconnecting to your Dude session. Nothing is sent until it's back.";
  if (S.nw.epic.phase === 'sending' || S.nw.epic.phase === 'working') return 'Creating Epic.';
  if (!S.nw.epic.title.trim()) return 'Enter an Epic title first.';
  if (!epicMemberItems().length) return 'Select at least one feature or add a draft feature.';
  return '';
}

function epicModeHtml() {
  const ep = S.nw.epic, why = epicWhy(), items = epicMemberItems();
  const baseKeys = DEP_DEFAULTS.filter((k) => rec(k));
  const q = ep.memberQ.trim();
  const pool = q ? world().recs.filter((r) => matchQ(q, r.n, r.title, r.slug)).slice(0, 8) : baseKeys.map((k) => rec(k)).filter(Boolean);
  const labelOf = (id) => (items.find((x) => x.id === id) || {}).label || id;
  const canLink = items.length >= 2 && ep.linkFrom && ep.linkTo && ep.linkFrom !== ep.linkTo && !ep.links.some(([f, p]) => f === ep.linkFrom && p === ep.linkTo);
  const result = ep.phase === 'done' && ep.saved
    ? `<div class="note">${ic('check')}<span><b>Created: Epic · ${esc(ep.saved.title)}</b><br>${esc(ep.saved.lane === 'tracked' ? 'Tracked (Beads)' : 'Lightweight (Markdown)')} · ${plural(ep.saved.count, 'feature')} · ${plural(ep.saved.links, 'dependency link')}. <span class="row-actions" style="margin-top:6px"><button type="button" class="btn primary" data-act="nw-ep-open" data-fkey="ep-open-wb">Open in Workbench</button><button type="button" class="btn" data-act="nw-ep-reset" data-fkey="ep-another">Create another Epic</button></span></span></div>`
    : ep.phase === 'uncertain' ? uncertainNote(`Epic "${ep.title}"`, 'Your Epic draft stays below.')
    : ep.phase ? `<div role="status">${handoffStepper(ep.phase)}</div>` : '';

  return `<p class="sub" style="margin:0"><span class="tag">Separate future feature · prototype preview</span><span>Lightweight Epic authoring in Markdown or Tracked Beads</span></p>
    <div class="field"><label class="lab" for="ep-title">Epic title</label><input class="input" id="ep-title" type="text" placeholder="For example: Canvas Authoring &amp; Extensions" value="${esc(ep.title)}" data-bind="nw-ep-title" data-fkey="nw-ep-title"></div>
    <div class="field"><label class="lab" for="ep-desc">Shared outcome</label><textarea class="input" id="ep-desc" rows="2" placeholder="What these features accomplish together" data-bind="nw-ep-desc" data-fkey="nw-ep-desc">${esc(ep.desc)}</textarea></div>
    ${attachmentControl('epic', 'Context attachments (optional)', 'Reference specs, sketches, or notes shared across the Epic.')}
    <fieldset class="ansf" style="border:0;padding:0;margin:0"><legend class="lab">Lane</legend>
      <div class="radios">
        <label class="opt"><input type="radio" name="ep-lane" value="lightweight"${ep.lane === 'lightweight' ? ' checked' : ''} data-bind="nw-ep-lane" data-fkey="ep-lane:lightweight"><span>Lightweight (Markdown, no Beads)<span class="od">Declares the Epic and depends-on links directly in Markdown.</span></span></label>
        <label class="opt"><input type="radio" name="ep-lane" value="tracked"${ep.lane === 'tracked' ? ' checked' : ''} data-bind="nw-ep-lane" data-fkey="ep-lane:tracked"><span>Tracked (Beads)<span class="od">Creates a parent Beads epic; tasks.md stays a one-way mirror.</span></span></label>
      </div>
    </fieldset>
    <div class="nw-sec">
      <div class="nw-att-h"><span class="lab">Features in this Epic</span><span class="pill">${items.length} selected</span></div>
      <input class="input" type="search" placeholder="Filter existing features by number or title" aria-label="Filter existing features" value="${esc(ep.memberQ)}" data-bind="nw-ep-mq" data-fkey="nw-ep-mq">
      <div class="opts ep-checks">
        ${pool.map((r) => `<label class="opt"><input type="checkbox" value="${esc(r.key)}"${ep.members.includes(r.key) ? ' checked' : ''} data-bind="nw-ep-member" data-fkey="ep-m:${esc(r.n)}"><span><b>${esc(r.n)}</b> ${esc(r.title)} <span class="hint">· ${STAGE_WORD[r.stage]}</span></span></label>`).join('')}
        ${ep.drafts.map((d, i) => `<div class="ep-draft-row">${ic('st-captured')}<span><b>Draft</b> · ${esc(d.title)}</span><button type="button" class="btn quiet att-rm" data-act="nw-ep-draft-rm" data-i="${i}" data-fkey="ep-drm:${i}" aria-label="Remove draft ${esc(d.title)}">${ic('close')}<span>Remove</span></button></div>`).join('')}
      </div>
      <div class="nw-inline-row">
        <input class="input" type="text" placeholder="Add a new draft feature title" aria-label="New draft feature title" value="${esc(ep.draftInput)}" data-bind="nw-ep-draft-in" data-fkey="nw-ep-draft-in" style="flex:1 1 200px">
        <button type="button" class="btn" data-act="nw-ep-draft-add" data-fkey="nw-ep-draft-add"${ep.draftInput.trim() ? '' : ' aria-disabled="true"'}>${ic('plus')}Add draft feature</button>
      </div>
    </div>
    <div class="nw-sec">
      <div class="nw-att-h"><span class="lab">Dependencies between features (<code>depends-on:</code>)</span><span class="pill">${plural(ep.links.length, 'link')}</span></div>
      ${items.length >= 2 ? `<div class="ep-link-row">
        <select class="input" aria-label="Dependent feature" data-bind="nw-ep-from" data-fkey="nw-ep-from"><option value="">Feature…</option>${items.map((x) => `<option value="${esc(x.id)}"${ep.linkFrom === x.id ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
        <span class="hint">depends on</span>
        <select class="input" aria-label="Prerequisite feature" data-bind="nw-ep-to" data-fkey="nw-ep-to"><option value="">Prerequisite…</option>${items.map((x) => `<option value="${esc(x.id)}"${ep.linkTo === x.id ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
        <button type="button" class="btn" data-act="nw-ep-link-add" data-fkey="nw-ep-link-add"${canLink ? '' : ' aria-disabled="true"'}>${ic('plus')}Add link</button>
      </div>` : '<p class="hint">Select at least two features to wire <code>depends-on:</code> links.</p>'}
      ${ep.linkErr ? `<p class="why-dis">${esc(ep.linkErr)}</p>` : ''}
      ${ep.links.length ? `<div class="dep-pills" aria-label="Wired dependencies">${ep.links.map(([f, p], i) => `<span class="dep-pill"><span>${esc(labelOf(f))} <b>depends on</b> ${esc(labelOf(p))}</span><button type="button" class="btn quiet dep-rm" data-act="nw-ep-link-rm" data-i="${i}" data-fkey="ep-lrm:${i}" aria-label="Remove link">${ic('close')}</button></span>`).join('')}</div>` : ''}
      ${epicPreviewGraph()}
    </div>
    <div class="field"><label class="lab" for="ep-check">Combined check (optional)</label><input class="input" id="ep-check" type="text" placeholder="How Dude verifies all features together when done" value="${esc(ep.check)}" data-bind="nw-ep-check" data-fkey="nw-ep-check"></div>
    <div class="row-actions" style="margin-top:0">
      <button type="button" class="btn primary" data-act="nw-ep-create" data-fkey="nw-ep-create"${why ? ' aria-disabled="true" aria-describedby="ep-why"' : ''}>${ic('epic')}Create Epic</button>
      <button type="button" class="btn quiet" data-act="cap-cancel" data-fkey="ep-cancel">Cancel</button>
    </div>
    ${why ? `<p class="why-dis" id="ep-why">${esc(why)}</p>` : ''}
    ${result}`;
}

function createEpic() {
  if (epicWhy()) return;
  const ep = S.nw.epic;
  ep.phase = 'sending'; render(); announce('Creating Epic');
  go(() => {
    if (uncertainNow()) { ep.phase = 'uncertain'; render(); announce('Delivery uncertain'); return; }
    ep.phase = 'working'; render();
    go(() => {
      const idMap = {};
      ep.members.forEach((k) => { idMap[k] = k; });
      const createdKeys = [];
      ep.drafts.forEach((d) => {
        const n = nextNumber(), slug = d.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `draft-${n}`;
        const key = `.dude/ideas/${n}-${slug}.md`;
        S.created.push({ key, n, title: d.title, slug, text: `Draft feature added with Epic "${ep.title}".${ep.desc ? ` ${ep.desc}` : ''}`, deps: [] });
        idMap[d.id] = key;
        createdKeys.push(key);
        bumpWorld();
      });
      const finalKeys = [...ep.members, ...createdKeys];
      const finalLinks = [];
      ep.links.forEach(([f, p]) => {
        const fk = idMap[f], pk = idMap[p];
        if (fk && pk && fk !== pk) { S.customDepLinks.push([fk, pk]); finalLinks.push([fk, pk]); }
      });
      const epicId = `ep:custom-${S.customEpics.length + 1}`;
      S.customEpics.unshift({ id: epicId, title: ep.title.trim(), desc: ep.desc.trim(), lane: ep.lane, keys: finalKeys, check: ep.check.trim(), attachments: [...ep.attachments] });
      ep.saved = { id: epicId, title: ep.title.trim(), lane: ep.lane, count: finalKeys.length, links: finalLinks.length };
      ep.phase = 'done'; bumpWorld(); S.focusKey = 'ep-open-wb'; render(); announce(`Created Epic ${ep.saved.title}`);
    });
  });
}

/* ---- Mode 4: Report a problem (@dude flag or non-GitHub bug) ---------------- */
function problemWhy() {
  if (!connected()) return "Reconnecting to your Dude session. Your report stays here; nothing is sent until it's back.";
  if (S.nw.problem.phase === 'sending' || S.nw.problem.phase === 'working') return 'Sending report.';
  if (!S.nw.problem.text.trim()) return "Describe what's broken or blocked first.";
  return '';
}

function problemModeHtml() {
  const pr = S.nw.problem, why = problemWhy();
  const picked = PROBLEM_TARGETS.find(([v]) => v === pr.target) || PROBLEM_TARGETS[0];
  const active = Boolean(picked[0]);
  const prompt = active ? `@dude flag ${picked[2]}: ${pr.text || '<what is broken>'}` : `@dude brainstorm Problem: ${pr.text || '<what is broken>'}`;
  const result = pr.phase === 'done' && pr.saved
    ? `<div class="note">${ic('check')}<span><b>${esc(pr.saved.head)}</b><br>${esc(pr.saved.body)} <span class="row-actions" style="margin-top:6px">${pr.saved.key ? `<button type="button" class="btn primary" data-act="open-created" data-key="${esc(pr.saved.key)}" data-fkey="pr-open">Open saved work</button>` : ''}<button type="button" class="btn" data-act="nw-pr-reset" data-fkey="pr-another">Report another problem</button></span></span></div>`
    : pr.phase === 'uncertain' ? uncertainNote('your problem report', 'Your description and attachments stay below.')
    : pr.phase ? `<div role="status">${handoffStepper(pr.phase)}</div>` : '';

  return `<div class="field">
      <label class="lab" for="pr-target">Affects active work?</label>
      <select class="input" id="pr-target" data-bind="nw-pr-target" data-fkey="nw-pr-target">
        ${PROBLEM_TARGETS.map(([v, l]) => `<option value="${esc(v)}"${pr.target === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}
      </select>
      <div class="note" style="margin-top:4px">${ic(active ? 'flag' : 'info')}<span>${active
        ? `Routes via <code>@dude flag</code> on <b>${esc(picked[1])}</b>. Dude classifies the blocker and routes it to the right specialist; you do not pick an internal blocker code.`
        : 'Routes as a standalone problem (not in GitHub). Dude captures it or handles it as a bounded fix.'}</span></div>
    </div>
    <div class="field">
      <label class="lab" for="pr-text">What's broken or blocked?</label>
      <textarea class="input" id="pr-text" rows="4" data-bind="nw-pr-text" data-fkey="nw-pr-text" placeholder="Describe what happened, what you expected, and where you saw it">${esc(pr.text)}</textarea>
    </div>
    ${attachmentControl('problem', 'Attach screenshots or error logs (optional)', 'Logs and screenshots stay with your report.')}
    <div class="row-actions" style="margin-top:0">
      <button type="button" class="btn primary" data-act="nw-pr-send" data-fkey="nw-pr-send"${why ? ' aria-disabled="true" aria-describedby="pr-why"' : ''}>${ic('flag')}Report to Dude</button>
      <button type="button" class="btn quiet" data-act="cap-cancel" data-fkey="pr-cancel">Cancel</button>
    </div>
    ${why ? `<p class="why-dis" id="pr-why">${esc(why)}</p>` : ''}
    ${result}
    <details class="disc sprompt"><summary>${ic('chev-right', 'chev')}Session prompt</summary><div class="dbody" style="margin-left:0"><pre>${esc(prompt)}</pre></div></details>`;
}

function sendProblem() {
  if (problemWhy()) return;
  const pr = S.nw.problem;
  const picked = PROBLEM_TARGETS.find(([v]) => v === pr.target) || PROBLEM_TARGETS[0];
  const active = Boolean(picked[0]);
  pr.phase = 'sending'; render(); announce('Sending report to Dude');
  go(() => {
    if (uncertainNow()) { pr.phase = 'uncertain'; render(); announce('Delivery uncertain'); return; }
    pr.phase = 'working'; render();
    go(() => {
      const attNote = pr.attachments.length ? ` Included ${plural(pr.attachments.length, 'attachment')}.` : '';
      if (active) {
        pr.saved = { head: `Flagged on ${picked[1]}`, body: `Dude routed this report via @dude flag to the owning specialist and logged it on the active item.${attNote}` };
      } else {
        const n = nextNumber(), title = deriveTitle(pr.text), slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `problem-${n}`;
        const key = `.dude/ideas/${n}-${slug}.md`;
        S.created.push({ key, n, title, slug, text: pr.text, attachments: [...pr.attachments] });
        bumpWorld();
        pr.saved = { key, head: `Reported to Dude: ${n} — ${title}`, body: `Captured as standalone work for a bounded fix.${attNote}` };
      }
      pr.phase = 'done'; S.focusKey = pr.saved.key ? 'pr-open' : 'pr-another'; render(); announce(pr.saved.head);
    });
  });
}

/* ---- Main Center & Right Pane exports --------------------------------------- */
function newWorkCenter() {
  const mode = S.nw.mode;
  const inner = mode === 'issue' ? issueModeHtml() : mode === 'epic' ? epicModeHtml() : mode === 'problem' ? problemModeHtml() : ideaModeHtml();
  return `<div class="cv"><div class="decide">${nwModeSwitcher()}${inner}</div></div>`;
}

function newWorkRight() {
  const mode = S.nw.mode;
  if (mode === 'issue') {
    const sel = ghSelected();
    if (!sel) return '<div class="rhead"><h2>Issue preview</h2></div><div class="rbody"><p class="hint">Select an issue from the list to read it here.</p></div>';
    return `<div class="rhead"><h2>#${sel.num}</h2><span class="pill">Open</span></div><div class="rbody">
      <div class="rsec"><h3>${esc(sel.title)}</h3>
        <p class="hint" style="margin-bottom:6px">${esc(S.nw.gh.repo)} · opened by ${esc(sel.author)} · ${esc(sel.age)}</p>
        <div class="dep-pills" style="margin-bottom:8px">${sel.labels.map((l) => `<span class="pill">${esc(l)}</span>`).join('')}</div>
        <p class="prose" style="font-size:var(--t-sm)">${esc(sel.body)}</p>
      </div>
      <div class="rsec"><h3>Latest comment (${sel.comments} total)</h3>
        <p class="hint" style="margin-bottom:4px"><b>${esc(sel.latestComment.author)}</b> · ${esc(sel.latestComment.age)}</p>
        <blockquote class="quote" style="font-size:var(--t-sm)">${esc(sel.latestComment.text)}</blockquote>
      </div>
      <div class="rsec"><h3>GitHub link</h3><p class="hint"><code>${esc(S.nw.gh.repo)}#${sel.num}</code> · Open on GitHub in live Canvas.</p></div>
    </div>`;
  }
  if (mode === 'epic') {
    const ep = S.nw.epic, items = epicMemberItems();
    return `<div class="rhead"><h2>Epic summary</h2></div><div class="rbody">
      <div class="rsec"><dl class="kv">
        <dt>Lane</dt><dd>${ep.lane === 'tracked' ? 'Tracked (Beads)' : 'Lightweight (Markdown, no Beads)'}</dd>
        <dt>Features</dt><dd>${plural(items.length, 'feature')}${ep.drafts.length ? ` (${ep.drafts.length} draft)` : ''}</dd>
        <dt>Dependencies</dt><dd>${plural(ep.links.length, 'depends-on link')}</dd>
        <dt>Combined check</dt><dd>${ep.check.trim() ? esc(ep.check.trim()) : 'Not set'}</dd>
      </dl></div>
      <div class="rsec"><h3>How Dude stores it</h3><p class="hint">Lightweight Epics store feature grouping and <code>depends-on:</code> lines in Markdown without requiring the beads pack. Tracked Epics create a parent Beads epic and mirror tasks to <code>tasks.md</code>.</p></div>
    </div>`;
  }
  if (mode === 'problem') {
    return `<div class="rhead"><h2>Problem routing</h2></div><div class="rbody">
      <div class="rsec"><h3>Standalone problem</h3><p class="hint">Captures issues that do not live in GitHub and routes them for a bounded fix or full definition.</p></div>
      <div class="rsec"><h3>Active work (@dude flag)</h3><p class="hint">Attaches your report to an in-progress feature or task. Dude assigns the right specialist without asking you to pick an internal blocker code.</p></div>
      <div class="rsec"><h3>Attachments</h3><p class="hint">Screenshots and error logs stay attached to the report sent to your Dude session.</p></div>
    </div>`;
  }
  return `<div class="rhead"><h2>About New work</h2></div><div class="rbody">
    <div class="rsec"><h3>Brainstorm vs Save</h3><p class="hint"><b>Brainstorm with Dude</b> saves numbered work and starts discussing questions and options in chat. <b>Save for later</b> records it under Captured without starting anything else.</p></div>
    <div class="rsec"><h3>Context attachments</h3><p class="hint">Drop notes, screenshots, or repo files so Dude reads your existing context during brainstorming.</p></div>
    <div class="rsec"><h3>Epic &amp; Dependencies</h3><p class="hint">Optional. Link new work to an Epic or declare <code>depends-on:</code> prerequisites before defining it. Dude infers internal work types automatically.</p></div>
    <div class="rsec"><h3>Cancel</h3><p class="hint">Returns to Inbox while keeping your draft, attachments, and prerequisites in this tab.</p></div></div>`;
}
