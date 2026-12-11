/* =====================================================================
   Mock-only: scenarios and steps, the mock strip, re-definition preview, Design notes
   ===================================================================== */
const SCENARIOS = [
  [1, '1. First run (empty repo)', [['welcome', 'Welcome'], ['onboarding', 'Three-question onboarding'], ['capture-saved', 'Capture and read-back']]],
  [2, '2. Thinking & definition (real 089)', [['idea', '089 idea and questions'], ['define-action', 'Define feature (direct send)'], ['guardrails', 'Guardrail checkpoint'], ['redefine', 'Re-definition preview'], ['resolved', 'Resolved 046 and Reopen']]],
  [3, '3. Active workspace', [['workbench', 'Workbench by Epics (Lightweight)'], ['item-089', '089 Overview (status & tabs)'], ['tasks-kanban', '089 Tasks Kanban board'], ['design-review', '089 Design tab'], ['review', 'Review (floating toolbar)'], ['work-active', '097 task flow'], ['blocked-rejection', '094 blocked, rejection loop'], ['ship-plan', 'Ship plan approval'], ['tracked-beads', 'Tracked · Epics in Beads'], ['inbox', 'Inbox, all six classes'], ['new-work-idea', 'New work · Idea & attachments'], ['new-work-issues', 'New work · GitHub issues'], ['new-work-epic', 'New work · New Epic builder'], ['new-work-problem', 'New work · Report a problem'], ['peers', 'Peers (A2A collaboration)'], ['peers-pair', 'Pair with a Dude']]],
  [4, '4. Completed & closeout (real 097, 094)', [['closeout', '097 closeout'], ['closeout-094', '094 closeout']]],
  [5, '5. Team, Memory & maintenance', [['specialists', 'Specialists and team map'], ['packs', 'Packs'], ['apps', 'Apps launcher (Pack apps)'], ['apps-prose', 'Apps · Prose Polisher'], ['memory', 'Memory entry'], ['maintenance', 'Pack sources, accounts, updates']]],
  [6, '6. Appearance & host themes', [['appearance', 'Appearance with live preview'], ['compare', 'Theme comparison']]],
  [7, '7. Workbench v2 comparison', [['compare-v2', 'Current Dude vs v2']]],
];
const stepsOf = (n) => (SCENARIOS.find((s) => s[0] === n) || SCENARIOS[2])[2];
function pushHistory() {
  const sc = $('#cscroll'); if (sc) S.scrollMem[sc.dataset.scroll] = sc.scrollTop;
  const ae = document.activeElement;
  S.history.push({ dest: S.dest, view: { ...S.view }, focus: ae && ae.dataset ? ae.dataset.fkey : null, tab: S.settingsTab });
}
function goBack() {
  const h = S.history.pop();
  if (!h) { S.view = { kind: 'list' }; S.focusKey = 'dest-h'; render(); return; }
  S.dest = h.dest; S.view = h.view; S.settingsTab = h.tab || S.settingsTab; S.focusKey = h.focus || 'dest-h'; render();
}
function openItem(key, task) {
  pushHistory();
  S.view = { kind: 'item', key }; S.sel = key; if (S.dest !== 'workbench' && !['inbox'].includes(S.dest)) S.dest = 'workbench';
  if (task) { const u = iu(key); u.tab = 'tasks'; u.task = task; S.focusKey = 'td-h'; } else S.focusKey = 'item-h';
  render();
}
function navTo(dest) {
  S.dest = dest; S.view = { kind: 'list' }; S.history = []; S.drawer = null; S.menu = null; S.finder.open = false;
  if (dest === 'inbox' && S.inbox.tab === 'history' && openRequests().length) S.inbox.tab = 'all';
  if (dest === 'apps') S.apps.open = null;
  S.focusKey = 'dest-h'; render();
}
function applyStep() {
  const keepLayout = S.layout;
  S = fresh(); S.layout = keepLayout; bumpWorld();
  const st = M.step, sc = M.scenario;
  const item = (key, task) => { S.dest = 'workbench'; S.history = [{ dest: 'workbench', view: { kind: 'list' }, focus: `row:i:${key}` }]; S.view = { kind: 'item', key }; S.sel = key; if (task) iu(key).task = task; };
  if (sc === 1) {
    if (st === 'onboarding') { S.onbOn = true; S.dest = 'inbox'; S.history = [{ dest: 'inbox', view: { kind: 'list' } }]; S.view = { kind: 'req', id: 'onb3' }; }
    if (st === 'capture-saved') {
      S.dest = 'new'; S.cap.text = 'Let people sign in with an emailed one-time link instead of a password. See E-G-C/dude#123 for the request.';
      if (M.state === 'healthy') { S.created.push({ key: '.dude/ideas/001-email-sign-in.md', n: '001', title: 'Email sign-in', slug: 'email-sign-in', text: S.cap.text }); S.cap.phase = 'done'; S.cap.saved = { key: '.dude/ideas/001-email-sign-in.md', n: '001', title: 'Email sign-in', mode: 'brainstorm' }; }
      if (M.state === 'uncertain') S.cap.phase = 'uncertain';
    }
  } else if (sc === 2) {
    if (st === 'idea') item(K['089']);
    if (st === 'define-action') { item(K['089']); setTimeout(() => runAction(K['089'], 'define'), 50); }
    if (st === 'guardrails') { S.defining = 'checkpoint'; S.act[K['089']] = { a: 'define', phase: 'done', prompt: '@dude define dude-canvas-redesign', msg: 'Dude started defining 089 and paused at a guardrail checkpoint. This is a normal checkpoint, not an error.' }; S.dest = 'inbox'; S.history = [{ dest: 'workbench', view: { kind: 'item', key: K['089'] } }]; S.view = { kind: 'req', id: 'guard' }; }
    if (st === 'redefine') { item(K['097']); S.history.push({ dest: 'workbench', view: { kind: 'item', key: K['097'] } }); S.view = { kind: 'redefine', key: K['097'] }; }
    if (st === 'resolved') item(K['046']);
  } else if (sc === 3) {
    if (st === 'workbench') S.wb.group = 'epics';
    if (st === 'item-089') { item(K['089']); iu(K['089']).tab = 'overview'; }
    if (st === 'tasks-kanban') { item(K['089'], 'T002@h7r3k9d2'); iu(K['089']).tab = 'tasks'; iu(K['089']).tv = 'board'; }
    if (st === 'ship-plan') { S.wb.group = 'workstreams'; item(K['087']); S.history.push({ dest: 'workbench', view: { kind: 'item', key: K['087'] } }); S.view = { kind: 'ship', key: K['087'] }; S.ship = { phase: null }; }
    if (st === 'work-active') { item(K['097'], 'T002@g7p3m9s1'); iu(K['097']).tab = 'tasks'; iu(K['097']).tv = 'flow'; }
    if (st === 'blocked-rejection') { item(K['094']); iu(K['094']).tab = 'overview'; }
    if (st === 'tracked-beads') { S.tracked = true; S.wb.group = 'epics'; S.wb.exp.add(`i:${K['089']}`); S.wb.exp.add(`p:${K['089']}:1`); }
    if (st === 'inbox') S.dest = 'inbox';
    if (st === 'new-work-idea') { S.dest = 'new'; S.nw.mode = 'idea'; }
    if (st === 'new-work-issues') { S.dest = 'new'; S.nw.mode = 'issue'; }
    if (st === 'new-work-epic') { S.dest = 'new'; S.nw.mode = 'epic'; }
    if (st === 'new-work-problem') { S.dest = 'new'; S.nw.mode = 'problem'; }
    if (st === 'peers') { S.dest = 'peers'; S.view = { kind: 'list' }; }
    if (st === 'peers-pair') { S.dest = 'peers'; S.history = [{ dest: 'peers', view: { kind: 'list' }, focus: 'nav:peers' }]; S.view = { kind: 'peers-pair' }; }
    if (st === 'design-review') { item(K['089']); iu(K['089']).tab = 'design'; S.focusKey = 'design-review'; }
    if (st === 'review') { item(K['089']); iu(K['089']).tab = 'design'; S.rv = rvFresh(); S.rv.origin = { ret: 'design-review' }; S.review = true; }
  } else if (sc === 4) {
    item(st === 'closeout-094' ? K['094'] : K['097']);
  } else if (sc === 5) {
    if (st === 'specialists') S.dest = 'specialists';
    if (st === 'packs') S.dest = 'packs';
    if (st === 'apps') { S.dest = 'apps'; S.apps.open = null; }
    if (st === 'apps-prose') { S.dest = 'apps'; S.apps.sel = 'prose-polisher'; S.apps.open = 'prose-polisher'; }
    if (st === 'memory') { S.dest = 'memory'; S.history = [{ dest: 'memory', view: { kind: 'list' }, focus: 'me:guardrails:12' }]; S.view = { kind: 'mem', cat: 'guardrails', i: 12 }; }
    if (st === 'maintenance') { S.dest = 'settings'; S.settingsTab = 'sources'; }
  } else if (sc === 6) {
    S.dest = 'settings'; S.settingsTab = 'appearance';
    if (st === 'compare') { S.history = [{ dest: 'settings', view: { kind: 'list' }, tab: 'appearance' }]; S.view = { kind: 'compare' }; }
  } else if (sc === 7) { S.history = [{ dest: 'workbench', view: { kind: 'list' } }]; S.view = { kind: 'v2' }; }
  if (M.notes) { S.history.push({ dest: S.dest, view: { ...S.view } }); S.view = { kind: 'notes' }; }
}

/* Mock strip --------------------------------------------------------------------------- */
function stripHtml() {
  const sel = (k, opts, cur, label) => `<label>${label} <select data-mk="${k}">${opts.map(([v, l]) => `<option value="${v}"${String(cur) === String(v) ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const closed = M.strip === 'closed';
  return `<div class="mockstrip${closed ? ' closed' : ''}" role="region" aria-label="Mock controls, not part of Canvas"><span class="mk-title">Mock</span>
    ${sel('scenario', SCENARIOS.map(([n, l]) => [n, l]), M.scenario, 'Scenario')}${sel('step', stepsOf(M.scenario), M.step, 'Step')}
    <span class="mk-note mk-sim">${closed ? 'Simulated' : 'Simulated: actions run in this page; nothing is sent'}</span>
    <span class="mk-more">
    ${sel('state', [['healthy', 'Healthy'], ['busy', 'Session busy'], ['disconnected', 'Disconnected'], ['uncertain', 'Delivery uncertain'], ['unconfirmed', "Inbox can't confirm"], ['partial', 'Inbox partial']], M.state, 'State')}
    ${sel('colors', [['canvas', 'Canvas theme'], ['app', 'GitHub app (observed)']], M.colors, 'Look')}${sel('theme', [['clearline', 'Clearline'], ['dude', 'Dude'], ['strata', 'Strata']], M.theme, 'Theme')}${sel('mode', [['light', 'Light'], ['dark', 'Dark'], ['system', 'System']], M.mode, 'Mode')}
    ${sel('w', [['fill', 'Fill'], ['1440', '1440×900'], ['1280x800', '1280×800'], ['760', '760×900'], ['420', '420×800'], ['280x450', '280×450']], M.w, 'Frame')}${sel('nav', [['drawer', 'Drawer (default)'], ['docked', 'Docked']], M.nav, 'Nav 720–1079')}
    ${sel('density', [['comfortable', 'Comfortable'], ['compact', 'Compact']], M.density, 'Density')}${sel('text', [['13', '13'], ['14', '14'], ['16', '16']], M.text, 'Text')}
    <label><input type="checkbox" data-mk="gray"${M.gray ? ' checked' : ''}> Grayscale</label><label><input type="checkbox" data-mk="host"${M.host ? ' checked' : ''}> Host frame</label>
    <button type="button" class="mk" data-mk-act="notes">${S.view.kind === 'notes' ? 'Close design notes' : 'Design notes'}</button><button type="button" class="mk" data-mk-act="restart">Restart step</button></span>
    <button type="button" class="mk" data-mk-act="strip" aria-expanded="${!closed}">${closed ? 'More controls' : 'Fewer controls'}</button></div>`;
}
function syncUrl() {
  const p = new URLSearchParams();
  p.set('scenario', M.scenario); p.set('step', M.step);
  for (const [k, d] of [['state', 'healthy'], ['theme', 'clearline'], ['colors', 'canvas'], ['mode', 'light'], ['fonts', 'system'], ['text', 14], ['density', 'comfortable'], ['w', 'fill'], ['nav', 'drawer'], ['strip', 'open']]) if (String(M[k]) !== String(d)) p.set(k, M[k]);
  if (M.gray) p.set('gray', '1'); if (M.host) p.set('host', 'on');
  try { history.replaceState(null, '', `?${p}`); } catch { /* file: URLs may refuse */ }
}
function readUrl() {
  const p = new URLSearchParams(location.search);
  const n = Number(p.get('scenario')); if (n >= 1 && n <= 7) M.scenario = n;
  const steps = stepsOf(M.scenario).map((s) => s[0]);
  M.step = steps.includes(p.get('step')) ? p.get('step') : steps[0];
  for (const k of ['state', 'theme', 'colors', 'mode', 'fonts', 'density', 'w', 'nav', 'strip']) if (p.get(k)) M[k] = p.get(k);
  if (M.mode === 'app') M.mode = 'light';
  if (p.get('text')) M.text = Number(p.get('text'));
  M.gray = p.get('gray') === '1'; M.host = p.get('host') === 'on'; M.notes = p.get('notes') === '1'; M.fast = p.get('fast') === '1';
}

/* Re-definition preview (scenario 2) ------------------------------------------------ */
VIEWS.redefine = {
  back: () => backLabel() || 'Workbench', title: () => 'Re-definition preview',
  center() {
    const R = S.redef || {};
    const rows = [['kept', 'T001@n4c8r2v6', 'Raise the supported runtime to Node 24 …', 'Done; unchanged'], ['changed', 'T002@g7p3m9s1', 'Regenerate core and refresh the shadcn pack …', 'Done; instruction now also names the docsy pack'], ['dropped', 'T003@k6t2w8d4', 'Run read-only Node 24 acceptance …', 'Done; the new plan drops it'], ['new', 'T004@m3v8c1q5', 'Add a Node 26 smoke check to CI', 'New; open']];
    return `<div class="cv"><div class="decide"><div><h2 class="h1" id="rd-h" tabindex="-1" data-fkey="rd-h">Re-define 097: what changes</h2><p class="sub"><span class="tag">Illustrative re-definition</span><span>Compared by durable task key</span></p></div>
      <ul class="plain diff">${rows.map(([k, key, t, s]) => `<li class="${k === 'dropped' ? 'drop' : ''}"><span class="dk">${{ kept: 'Kept', changed: 'Changed', dropped: 'Dropped', new: 'New' }[k]}</span><span><span class="mono" style="font-size:var(--t-xs)">${key}</span> ${esc(t)}<br><span class="hint">${esc(s)}</span></span></li>`).join('')}</ul>
      <div class="note warn">${ic('stop')}<span><b>Hard pause.</b> T003 is already done. Dropping a task that is not open needs your explicit confirmation; its history stays in the log either way.</span></div>
      <div class="row-actions"><button type="button" class="btn primary" data-act="redef" data-v="keep" data-fkey="rd-keep"${R.done || R.unc ? ' aria-disabled="true"' : ''}>Keep T003</button><button type="button" class="btn" data-act="redef" data-v="drop" data-fkey="rd-drop"${R.done || R.unc ? ' aria-disabled="true"' : ''}>Drop T003, keep its history</button></div>
      ${R.done === 'sending' ? `<div class="astat" role="status">${handoffStepper('sending')}</div>` : R.done ? `<div class="note">${ic('check')}<span><b>Confirmed &amp; read back.</b> ${R.done === 'keep' ? 'Dude kept T003; the new definition has 4 tasks.' : 'Dude dropped T003 from the plan; its log entries and evidence remain.'} (simulated)</span></div>` : ''}
      ${R.unc ? `<div class="astat">${handoffStepper('uncertain')}${uncertainNote(`your choice to ${R.unc === 'keep' ? 'keep' : 'drop'} T003`, 'The definition is unchanged as far as Canvas knows.')}</div>` : ''}</div></div>`;
  },
  right() { return '<div class="rhead"><h2>About re-definition</h2></div><div class="rbody"><div class="rsec"><p class="hint">Re-defining compares old and new tasks by durable key (T002@g7p3m9s1), not by title. Kept and changed tasks keep their state. Dropping a non-open task pauses for you. Canvas never edits definitions; Dude does, through the definition path.</p></div></div>'; },
};

/* Design notes (mock only) ----------------------------------------------------------- */
const DEPARTURES = [
  'Active work opens in the wide center pane. The right pane holds sources, links, freshness, and prerequisites, and collapses when it has nothing to show. In round 4, details sat in the right inspector.',
  '“Needs you” is renamed Inbox and structured as a two-line email client. Unread items appear in bold with an accent dot and screen-reader label; read items use regular weight. Filter tabs (All, Unread, Blocking, History), search, Mark all read, per-row read/unread toggles, and Previous/Next navigation inside an opened message replace the earlier static list. The redundant 4-box receipt pipeline and “Why your input is needed” / “What this unblocks” blocks are removed so questions go directly to options and actions.',
  'Lifecycle commands are direct buttons that hand off to the active Copilot session. The Copy command bar is gone; the exact prompt stays visible in a collapsed Session prompt disclosure.',
  'The Navigator uses four collapsible sections with visible chevrons: Work (Workbench, Inbox, New work), Apps (with a header grid button for the launcher and all 7 installed pack apps listed underneath; naming alternatives: Apps / Extensions / Companions), Team & knowledge (Specialists, Skills, Packs, Memory), and Peers (with a header + button to pair with another Dude, an Overview link, and configured A2A peers underneath), with Settings in the footer. “Team 19” and the ordinary Triage entry are removed.',
  'New work covers all four Dude intake paths without asking users to pick internal work_intent, work_domain, or blocker codes: Idea / Feature (with drag-and-drop context attachments, Epic link, and depends-on picker), visual GitHub issue search with right-pane preview, New Epic builder (Lightweight Markdown or Tracked Beads) with a live dependency diagram, and Report a problem (standalone or @dude flag).',
  'Find work, Inbox, New work, and Refresh stay in a top bar at every width. A status bar separates Connection, Work read time, and Inbox coverage.',
  'Workbench gains Group by (Stage, Epics, Workstreams, Domain & Kind, Lane & Authority) and List, Board, and Map views. Epics are lane-agnostic and work in both Lightweight execution (Markdown, no Beads) and Tracked execution (Beads). Dependency columns read Prerequisites → Then → Follows → Combined check (accurate horizontally and when stacked). Captured rows drop the repeated stage cell and the empty Tasks column; the group header says “No tasks yet”.',
  'Six diagrams are added where they carry state or process: lifecycle timeline, task flow, prerequisite graph, process loops (review rejection and design loop), segmented progress bars, and team map. Main diagrams include a collapsed Mermaid source (Pele) disclosure alongside Text version.',
  'Q10 settled: below 1080 pixels the Navigator folds into a drawer and context moves inline below the main content.',
  'Canvas defaults to Clearline light with System / host fonts (no bundled custom fonts). Follow GitHub app adopts the host app’s full colors, theme, mode, fonts, and text size, and disables those Canvas overrides. Settings › Appearance uses the right pane for an actual-size live preview and reports effective fonts honestly.',
  'Workbench v2 appears only in its own comparison scenario, never in ordinary navigation.',
  'Inbox answers start from options the owner sends: checkboxes, a select, or radio choices in a Structured input surface, with an optional note collapsed below. A Clarification no longer opens on a large empty text box.',
  'Feature detail pages break the long vertical stack into sub-tabs (Overview, Tasks, Spec & Plan, Design, Activity) below a single-active clickable lifecycle timeline. Overview replaces the competing Next bar and Execution table with one Status & next step card. Tasks adds a 4-column in-feature Kanban board (Board, Checklist, Flow) that opens the full canonical task detail on selection.',
  'Review preserves shipped review.jsx behavior inside Clearline: top bar with Source popover, action bar with Save markup, Comments (n) Overlay Drawer toggle (closed by default so the mock gets full width), Notes and more popover (element chooser, Add at center, scroll controls, shortcuts, Overall review notes), separate Send annotations and Approve revision r4 actions, and a floating draggable 7-tool toolbar (Select, Comment, Box, Circle, Arrow, Line, Highlight, Undo, Redo, horizontal/vertical switch, and Move grip with corner menu and arrow-key nudging). Round 5 rev 7 adds a prototype preview of Play / Pause & multi-snapshot review (opens in Play mode so reviewers can click through an interactive HTML mockup, pause to capture multiple screen snapshots, and submit every snapshot in one combined review report), tracked separately from 089.',
];
const WIRED = [
  ['New work: Brainstorm with Dude, Save for later', 'Already wired today', 'capture via session.send (needs-you.mjs:1660)'],
  ['Inbox responses, Defer, Decline, Save as idea', 'Already wired today', 'dude_needs_you receipts'],
  ['Review: Send annotations, Approve revision', 'Already wired today', 'review feedback and approval responses'],
  ['Packs: Install, Refresh, Remove; Reload packs', 'Already wired today', 'pack operations with preview and confirmation'],
  ['Import an agent or skill (073)', 'Already wired today', 'import via session.send (needs-you.mjs:1508)'],
  ['About: Preview update', 'Already wired today', 'bundle upgrade preview and confirm'],
  ['Define feature, Ship feature, Approve plan', 'Extends the session.send handoff', 'needs the Canvas owner’s bounded endpoint'],
  ['Start / Continue work', 'Extends the session.send handoff', 'same'],
  ['Report a problem (Flag)', 'Extends the session.send handoff', 'same'],
  ['Keep brainstorming, Reopen idea', 'Extends the session.send handoff', 'same'],
  ['Save memory update', 'Extends the session.send handoff', 'same'],
  ['Track in Beads', 'Extends the session.send handoff', 'same; requires the beads pack'],
];
const CAPS = [
  ['Empty-repository welcome and capture entry', 'Workbench empty state → Describe work; Getting started in Inbox', '1 welcome, onboarding'],
  ['Refresh; Reload packs', 'Top bar Refresh at every width; Packs and Pack sources Reload', 'every scenario; 5 packs'],
  ['Global finder and Clear selection', 'Top bar Find work; Clear selection keeps drafts, Inbox, Review', 'every scenario'],
  ['Full task instruction, canonical unit, status filters', 'Item › Tasks: filters with counts, Checklist or Flow, full unit', '3 work-active; 4 closeout'],
  ['Questions, dispositions, source freshness', 'Item › Recorded questions; right pane sources and next-step reason', '2 idea'],
  ['Identified capture read-back; Cancel to Inbox', 'New work: Saved: NNN — title, owner note, Open saved work', '1 capture-saved'],
  ['Save as idea', 'Inbox item action with literal preview and read-back', '1 onboarding; 3 inbox'],
  ['Full request receipts', 'Inbox › History; compact receipt status once an action runs', '3 inbox'],
  ['Item-to-Review and sealed history', 'Item › Design: Review revision r4; preserved variants and sealed feedback open read-only with the recorded image and numbered report', '3 design-review'],
  ['Complete Review tools', 'Review focus: floating draggable 7-tool toolbar (Select, Comment, Box, Circle, Arrow, Line, Highlight, Undo/Redo, horizontal/vertical switch), Source and Notes and more popovers, Save markup, Restore recorded view, Comments & geometry Overlay Drawer, separate Send and Approve', '3 review'],
  ['Complete pack management', 'Packs filters → detail → Preview with every file → Confirm → Result → Show in Installed', '5 packs'],
  ['Sources, accounts, updates', 'Settings › Pack sources (added source packs appear in Available), Accounts, About & updates', '5 maintenance'],
  ['Artifact Import (073)', 'Specialists and Skills › Import → permission in Inbox → receipt → imported agent selected in Specialists', '5 specialists'],
];
const SPLIT_FEATURES = [
  ['1. Inbox Structured Input (a2ui-project/a2ui)', 'Agent-authored options (checkboxes, selects, radios) rendered in Inbox with a collapsed custom note', 'Split out from 089'],
  ['2. Pack Apps / Extensions Launcher (Apps / Extensions / Companions)', 'LaunchOS-inspired keyboard-first launcher grid for tools provided by installed packs (for example Prose Polisher)', 'Split out from 089'],
  ['3. Lightweight Epics & Visual Dependency Authoring', 'Declare Lightweight Markdown or Tracked Beads epics and wire depends-on links with a live flow preview', 'Split out from 089'],
  ['4. Rich New Work Intake', 'Visual GitHub issue picker (gh issue list), drag-and-drop context attachments, and non-GitHub problem flagging', 'Split out from 089'],
  ['5. Pele Diagram Rendering (obsidianmd/pele)', 'Native Mermaid-to-SVG rendering for task flowcharts, kanban boards, prerequisite graphs, process loops, and team maps', 'Split out from 089'],
  ['6. Interactive Play / Pause & Multi-Snapshot Review', 'Review opens in Play mode so reviewers can click through an interactive HTML mockup, pause to capture and annotate multiple screen snapshots, and send every snapshot together in one combined review report. Capture strategy: URL-state capture or action replay in headless Chromium.', 'Split out from 089'],
  ['7. Peers — Agent-to-Agent Collaboration UI', 'Collapsible Peers rail section, paired-peer overview, guided mTLS pairing flow with live 4,490-byte native proposal preview, nonblocking conversation simulator, and bounded transcript viewer (.dude/state/a2a/). Builds on shipped 068, 089-feature-number-reservations, and 095, and draft 090 and 092.', 'Split out from 089'],
];
VIEWS.notes = {
  back: () => backLabel() || 'Workbench', title: () => 'Design notes',
  center() {
    const t = (rows, head) => `<div class="tblwrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<div class="notes"><h2 class="h1" id="notes-h" tabindex="-1" data-fkey="notes-h" style="margin-top:0">Design notes, round 5</h2><p>Brainstorm-stage exploration for idea 089. Not approved and not product source. Rounds 1 to 4 are unchanged.</p>
      <h2>A. How round 5 answers the four directives</h2><ol>
        <li><b>Abstraction, not commands.</b> Every lifecycle step is a button. Canvas hands it to the active Copilot session through the same <code>session.send({ prompt, mode: 'immediate' })</code> call that capture and import already use (<code>src/extensions/dude/lib/needs-you.mjs</code>, lines 1508 and 1660). Each action shows Ready, Sending, Working (or Queued when the session is busy), then Confirmed &amp; read back. Disconnected disables the button with its reason and keeps your text; a pending Inbox item is explained inline; delivery uncertain never resends. Chat stays available but secondary: the exact prompt is in a collapsed Session prompt disclosure.</li>
        <li><b>New label: Inbox.</b> One word, like Workbench and Settings, styled like an email client with bold unread rows vs regular read rows, filter tabs (All, Unread, Blocking, History), search, Mark all read, and Previous/Next navigation inside a message. The Navigator shows a bold unread badge when items are unread (regular open count when all are read), and the top bar shows “Inbox · 4 unread · 4 blocking” (or “Inbox 6 · 4 blocking” when 0 unread, and “Inbox · Can't confirm” when unknown). Repository snapshots (scenarios 2, 4, 5, 6, and scenario 1 before Getting started) have no live request feed, so they always say Can't confirm; partial coverage never claims that nothing is waiting.</li>
        <li><b>Grouping.</b> Workbench Group by: Stage, Epics (available in both Lightweight execution without Beads and Tracked execution with Beads), Workstreams built from <code>depends-on:</code> (088, 094), Domain &amp; Kind (067), and Lane &amp; Authority. Views: List (tree grid), Board, Map.</li>
        <li><b>Visuals that carry information.</b> Lifecycle timeline on every item; task flow from real <code>deps:</code>; prerequisite graph; process loops (review rejection, design loop); segmented progress bars; team map from the 19 installed agents. Each uses shape and words, not color alone, and has a text version. Inbox omits the redundant 4-box receipt stepper in favor of a compact outcome banner once an action runs or on History receipts.</li>
        <li><b>Settled defaults (rev 3).</b> Clearline light is the default Canvas theme (with Dude and Strata selectable), using System / host fonts with no bundled custom fonts. Follow GitHub app adopts the host app's full colors, theme, mode, fonts, and text size (the tone-only mode option is removed). Q10 is settled: below 1080 pixels the Navigator folds into a drawer.</li></ol>
      <h2>B. Real and illustrative content</h2>
      <p><b>Real reads</b> (local time; records Dec 6, 9:09 PM; tasks, logs, and team Dec 8; extras Dec 9): 104 records (87 completed features, 11 captured ideas, 6 resolved without implementation), 443 canonical tasks, full logs for 089, 094, 095, 096, and 097, the 60 latest log events, 19 agents, 38 skills, 20 packs, 69 memory entries, 089's 11 recorded questions (2 answered), 097's full canonical task units, and 097's retrospective. The extras copy of 097's tasks.md stops at 6,000 characters, so the build reads the repository file directly (read-only).</p>
      <p><b>Illustrative</b>, and labelled where shown: scenario 1's empty repository and its saved 001; scenario 3's states (089 in progress with four tasks and a proposed design, 087 waiting on 089, 097 with T002 in progress, 094 blocked by a spec-gap, Lightweight Epics for Canvas Redesign and Ship Continuity, the <code>depends-on:</code> links, Beads epic bd-7qk2); every Inbox request and History receipt; the guardrail checkpoint's candidate rule; action results; review annotations and round 2's sealed submission; packs found by an added source; the imported specialist; the update file list; the GitHub account. The real repository declares no epics or <code>depends-on:</code> links and has no tracked work.</p>
      <p><b>Illustrative cuts.</b> Scenario 3 stops 097's and 094's real logs at the claim of their illustrated T002. Later events, including task closes and 094's feature close, would contradict the states shown, so they appear only in scenario 4. Canonical units of unsettled 097 tasks show this scenario's glyph (<code>[~]</code> or <code>[ ]</code>) with a label; every other word is the file's.</p>
      <p><b>Pack files.</b> Install, Refresh, and Remove previews list every file: installed packs from <code>.dude/metadata/profile.md</code> with skill folders expanded, available packs projected from <code>packs/&lt;name&gt;/</code>. The projection rule reproduces all 11 installed lists exactly.</p>
      <h2>C. Departures from 052's approved workspace and from round 4</h2><p>The Canvas continuity guardrail asks for each departure to be shown and approved:</p><ol>${DEPARTURES.map((d) => `<li>${esc(d)}</li>`).join('')}</ol>
      <h2>D. Honesty boundary</h2>${t(WIRED, ['Action', 'Status', 'Basis'])}
      <h2>E. Other one-word labels &amp; Apps naming</h2><p><b>Inbox alternatives:</b> <b>Requests</b> (literal; matches the product's request model), <b>Decisions</b> (fits choices and approvals, less so permissions or observations), <b>Checkpoints</b> (fits guardrails and gates, less so onboarding). Inbox is used here.</p><p><b>Pack launcher alternatives:</b> <b>Apps</b> (used in the rail here), <b>Extensions</b>, or <b>Companions</b>. Interaction model adapted from LaunchOS: live search, responsive flat tile grid, roving arrow keys, Enter to open, layered Escape, right-pane metadata.</p>
      <h2>F. Diagram engine (<code>obsidianmd/pele</code>)</h2><p>Verified against <code>pele</code> v1.13.0 (<code>npm install pele</code>, MIT license, pure TypeScript, zero runtime dependencies, no WASM). Themes live via CSS custom properties (<code>--pele-bg</code>, <code>--pele-fg</code>, <code>--pele-muted</code>, <code>--pele-line</code>, <code>--pele-surface</code>, <code>--pele-border</code>, <code>--pele-accent</code>) without re-rendering. Strict-CSP safe with Canvas's existing <code>style-src 'unsafe-inline'</code> when invoked with <code>{ images: false, links: false }</code>. Renders Dude's existing <code>backlog.mjs flowchart</code> and <code>backlog.mjs kanban</code> Mermaid output directly.</p>
      <h2>G. Features to split out from 089</h2><p>Items prototyped in round 5 that should be tracked as separate follow-up features rather than bundled into 089:</p>${t(SPLIT_FEATURES, ['Feature', 'Scope', 'Tracking'])}
      <h2>H. The 13 shipped capabilities</h2>${t(CAPS, ['Capability', 'Where in round 5', 'Scenario'])}
      <h2>I. Scenarios</h2><div class="tblwrap"><table><thead><tr><th>Scenario</th><th>Steps (<code>&amp;step=</code>)</th></tr></thead><tbody>${SCENARIOS.map(([n, l, s]) => `<tr><td>${esc(l)}<br><code>?scenario=${n}</code></td><td>${s.map(([id, x]) => `${esc(x)} (<code>${esc(id)}</code>)`).join('; ')}</td></tr>`).join('')}</tbody></table></div>
      <h2>J. Known gaps</h2><ul><li>Structured input: Inbox reserves a surface for controls the agent provides with a request, to be built with A2UI (<code>a2ui-project/a2ui</code>). A2UI support is tracked to be split into its own feature later; this mock hard-codes the options for 089's Clarification request.</li><li>Pack apps (such as Prose Polisher) and Lightweight Epic authoring are prototype previews split into follow-up features above.</li><li>Lifecycle sends beyond capture and import need the Canvas owner's endpoint; the mock simulates their results.</li><li>Workstream names are labels for this mock; Dude stores <code>depends-on:</code> lines, not workstream names.</li><li>No screen reader was run; accessibility was checked through Chromium's tree and computed styles.</li><li>Fonts: the browser does not report the face it used, so Canvas says so rather than naming one.</li></ul></div>`;
  },
};
