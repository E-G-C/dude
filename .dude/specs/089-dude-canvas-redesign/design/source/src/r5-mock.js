/* =====================================================================
   Mock-only: scenarios and steps (Scenarios 1-6), the mock strip,
   re-definition preview, and Design notes aligned to Feature 089
   ===================================================================== */
const SCENARIOS = [
  [1, '1. First run', [['welcome', 'Welcome'], ['onboarding', 'Three-question onboarding'], ['capture', 'New work capture'], ['capture-saved', 'Capture read-back']]],
  [2, '2. Thinking and definition', [['idea', '089 record and questions'], ['define-action', 'Define (direct send)'], ['guardrails', 'Guardrail checkpoint'], ['redefine', 'Re-definition preview'], ['resolved', 'Closed 046 and Reopen']]],
  [3, '3. Active workspace', [['workbench', 'Workbench (Stage & Epics)'], ['item-089', '089 Overview (status & progress report)'], ['tasks-kanban', '089 Tasks Kanban board'], ['design-review', '089 Design tab'], ['review', 'Review (floating 7-tool toolbar)'], ['work-active', '097 task flow'], ['blocked-rejection', '094 blocked, rejection loop'], ['ship-plan', 'Ship plan approval'], ['tracked-beads', 'Tracked · Epics in Beads'], ['inbox', 'Inbox, all six classes'], ['new-work', 'New work (base capture)']]],
  [4, '4. Completed and closeout', [['closeout', '097 closeout'], ['closeout-094', '094 closeout']]],
  [5, '5. Team, Memory, and maintenance', [['specialists', 'Specialists and team map'], ['skills', 'Skills'], ['packs', 'Packs'], ['memory', 'Memory entry'], ['maintenance', 'Pack sources, accounts, updates']]],
  [6, '6. Appearance and host themes', [['appearance', 'Appearance with live preview'], ['compare', 'Theme comparison']]],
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
  S.focusKey = 'dest-h'; render();
}
function applyStep() {
  const keepLayout = S.layout;
  S = fresh(); S.layout = keepLayout; bumpWorld();
  const st = M.step, sc = M.scenario;
  const item = (key, task) => { S.dest = 'workbench'; S.history = [{ dest: 'workbench', view: { kind: 'list' }, focus: `row:i:${key}` }]; S.view = { kind: 'item', key }; S.sel = key; if (task) iu(key).task = task; };
  if (sc === 1) {
    if (st === 'onboarding') { S.onbOn = true; S.dest = 'inbox'; S.history = [{ dest: 'inbox', view: { kind: 'list' } }]; S.view = { kind: 'req', id: 'onb3' }; }
    if (st === 'capture') { S.dest = 'new'; S.cap.text = 'Sign-in fails after the laptop wakes from sleep and needs a manual reload.'; }
    if (st === 'capture-saved') {
      S.dest = 'new'; S.cap.text = 'Let people sign in with an emailed one-time link instead of a password. See E-G-C/dude#123 for the request.';
      if (M.state === 'healthy') { S.created.push({ key: '.dude/ideas/001-email-sign-in.md', n: '001', title: 'Email sign-in', slug: 'email-sign-in', text: S.cap.text }); S.cap.phase = 'done'; S.cap.saved = { key: '.dude/ideas/001-email-sign-in.md', n: '001', title: 'Email sign-in', mode: 'submit' }; }
      if (M.state === 'uncertain') S.cap.phase = 'uncertain';
    }
  } else if (sc === 2) {
    if (st === 'idea') item(K['089']);
    if (st === 'define-action') { item(K['089']); setTimeout(() => runAction(K['089'], 'define'), 50); }
    if (st === 'guardrails') { S.defining = 'checkpoint'; S.act[K['089']] = { a: 'define', phase: 'done', prompt: '@dude define dude-canvas-redesign', msg: 'Dude started defining 089 and paused at a guardrail checkpoint. This is a normal checkpoint, not an error.' }; S.dest = 'inbox'; S.history = [{ dest: 'workbench', view: { kind: 'item', key: K['089'] } }]; S.view = { kind: 'req', id: 'guard' }; }
    if (st === 'redefine') { item(K['097']); S.history.push({ dest: 'workbench', view: { kind: 'item', key: K['097'] } }); S.view = { kind: 'redefine', key: K['097'] }; }
    if (st === 'resolved') item(K['046']);
  } else if (sc === 3) {
    if (st === 'workbench') S.wb.group = 'stage';
    if (st === 'item-089') { item(K['089']); iu(K['089']).tab = 'overview'; }
    if (st === 'tasks-kanban') { item(K['089'], 'T002@h7r3k9d2'); iu(K['089']).tab = 'tasks'; iu(K['089']).tv = 'board'; }
    if (st === 'ship-plan') { S.wb.group = 'workstreams'; item(K['087']); S.history.push({ dest: 'workbench', view: { kind: 'item', key: K['087'] } }); S.view = { kind: 'ship', key: K['087'] }; S.ship = { phase: null }; }
    if (st === 'work-active') { item(K['097'], 'T002@g7p3m9s1'); iu(K['097']).tab = 'tasks'; iu(K['097']).tv = 'flow'; }
    if (st === 'blocked-rejection') { item(K['094']); iu(K['094']).tab = 'overview'; }
    if (st === 'tracked-beads') { S.tracked = true; S.wb.group = 'epics'; S.wb.exp.add(`i:${K['089']}`); S.wb.exp.add(`p:${K['089']}:1`); }
    if (st === 'inbox') S.dest = 'inbox';
    if (st === 'new-work') S.dest = 'new';
    if (st === 'design-review') { item(K['089']); iu(K['089']).tab = 'design'; S.focusKey = 'design-review'; }
    if (st === 'review') { item(K['089']); iu(K['089']).tab = 'design'; S.rv = rvFresh(); S.rv.origin = { ret: 'design-review' }; S.review = true; }
  } else if (sc === 4) {
    item(st === 'closeout-094' ? K['094'] : K['097']);
  } else if (sc === 5) {
    if (st === 'specialists') S.dest = 'specialists';
    if (st === 'skills') S.dest = 'skills';
    if (st === 'packs') S.dest = 'packs';
    if (st === 'memory') { S.dest = 'memory'; S.history = [{ dest: 'memory', view: { kind: 'list' }, focus: 'me:guardrails:12' }]; S.view = { kind: 'mem', cat: 'guardrails', i: 12 }; }
    if (st === 'maintenance') { S.dest = 'settings'; S.settingsTab = 'sources'; }
  } else if (sc === 6) {
    S.dest = 'settings'; S.settingsTab = 'appearance';
    if (st === 'compare') { S.history = [{ dest: 'settings', view: { kind: 'list' }, tab: 'appearance' }]; S.view = { kind: 'compare' }; }
  }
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
    ${sel('density', [['comfortable', 'Comfortable'], ['compact', 'Compact']], M.density, 'Density')}${sel('text', [['13', '13'], ['14', '14'], ['15', '15'], ['16', '16']], M.text, 'Text')}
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
  const n = Number(p.get('scenario')); if (n >= 1 && n <= 6) M.scenario = n;
  const steps = stepsOf(M.scenario).map((s) => s[0]);
  M.step = steps.includes(p.get('step')) ? p.get('step') : steps[0];
  for (const k of ['state', 'theme', 'colors', 'mode', 'fonts', 'density', 'w', 'nav', 'strip']) if (p.get(k)) M[k] = p.get(k);
  if (M.mode === 'app') M.mode = 'light';
  if (!['clearline', 'dude', 'strata'].includes(M.theme)) M.theme = 'clearline';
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

/* Design notes (mock only, aligned strictly to Feature 089 spec.md) ----------------- */
const SURFACES_089 = [
  ['1. Three-pane shell and navigation', 'Collapsible Work (Workbench, Inbox, New work) and Team & knowledge (Specialists, Skills, Packs, Memory) rail with footer Settings, center workspace, contextual right pane, navigation and context pane as modal side drawers below 1080px (one at a time), persistent top bar (Find work, Inbox, New work, Refresh), and one active record (Working on).'],
  ['2. Themes and Appearance (extending 085)', 'Clearline light default with system/host fonts and Comfortable density; baked Clearline, Dude, and Strata light/dark/system themes with zero runtime pack reads; Follow GitHub app theme for full host colors, tone, fonts, and sizes; Compact density; 13-16px text size; per-user storage across projects with zero repo files.'],
  ['3. Transferred 067 obligations', 'Neutral work-item wording, quiet plain-word classification near titles with underlying normalized tokens retained (nothing shown when unrecorded or unrecognized), one shared stage rule (Captured, Defined, In progress, Blocked, Completed, Closed, or Unavailable), exact assembled read-only progress report, live Waiting for you detail with explicit partial/unavailable coverage, and single-field base capture (Submit, Save, Cancel) with deterministic blocker priority.'],
  ['4. Workbench grouping and visuals', 'Chronological capture numbering keyed by exact record identity; read-only logical grouping by Stage, Workstreams / Dependencies (depends-on:), Domain & Kind, Lane & Authority, and Epics (094 shared outcomes and Beads epics); List, Board, and Map views; compact rows below 620px; six accessible inline-SVG visual elements with text equivalents and non-color shape/hatch cues.'],
  ['5. Direct session actions', 'Bounded Canvas controls for eight routine actions (Define, Ship, Start/Continue work, Flag, Reopen, Keep brainstorming, Track in Beads, Save memory update), collapsed session-prompt disclosure, confirmation before consequential actions, canonical read-back before claiming applied state, and zero automatic resend after uncertain delivery.'],
  ['6. Email-client Inbox', 'Replaces Needs you with bold unread vs regular read rows, All/Unread/Blocking/History tabs, inline read/unread toggle, Mark all read, all 6 request classes and 10 receipt outcomes, explicit partial/unavailable coverage, Why/What and 4-box stepper removed, reserved response layout space with collapsed optional note disclosure, and Save as work item disclaimer.'],
  ['7. Five-tab Feature workspace', 'Single-active clickable Lifecycle Timeline, unified Status & Next step card paired with the assembled 067 progress report, and five sub-tabs (Overview, Tasks with 4-column read-only Kanban Board + Checklist + Flow, Spec & Plan, Design, Activity).'],
  ['8. Team, Memory, Maintenance, and Review', 'Searchable read-only Specialists (with collapsible Team Coordination Map), Skills, and Memory (bounded Save memory update); full shipped Packs, Sources, Accounts, Updates, and Artifact Import (073); and exact preserved floating-toolbar Review with Comments and geometry overlay drawer and sealed feedback history.'],
];
const DEPARTURES_052 = [
  ['D1', 'Single vertical-left rail and two-pane Overview/Now flow', 'Three-pane flat ruled shell with collapsible Work and Team & knowledge rail sections, center workspace, and contextual right pane'],
  ['D2', 'Single locked light/dark baseline with one host-theme switch (085)', 'Clearline light default with system/host fonts, Clearline/Dude/Strata light and dark themes, density/text-size controls, and full GitHub-app theme follow'],
  ['D3', 'Expandable left rail with docked task detail at 1080px+', 'Modal side drawers below 1080px (shown one at a time) plus persistent top bar (Find work, Inbox, New work, Refresh)'],
  ['D4', 'Needs you with expanded response boxes and 4-box receipt stepper', 'Email-client Inbox with bold unread vs regular read rows, All/Unread/Blocking/History filters, Why/What and 4-box stepper removed, and reserved response space'],
  ['D5', 'Read-only lifecycle displays or Copy-command fallback', 'Eight direct bounded lifecycle actions over the active session with confirmation dialogs and collapsed session-prompt disclosure'],
  ['D6', 'Single-scroll Now item detail view', 'Five-tab Feature workspace (Overview, Tasks with 4-column read-only Kanban Board, Spec & Plan, Design, Activity), clickable Lifecycle Timeline, and unified Status & Next step card'],
  ['D7', 'Flat chronological Overview work table', 'Workbench logical grouping (Stage, Workstreams, Domain & Kind, Lane & Authority, Epics), List/Board/Map views, and six accessible inline-SVG visual elements'],
  ['D8', 'Settings-only Packs/About maintenance', 'Searchable read-only Specialists, Skills, and Memory catalogs alongside shipped Packs, Sources, Accounts, Updates, and Artifact Import'],
  ['D9', 'Preserved floating-toolbar Review inside legacy shell', 'Exact preserved floating draggable 7-tool Review chrome, action bar, Comments and geometry overlay drawer, and sealed history hosted in the redesigned shell'],
];
const FOLLOW_UP_IDEAS = [
  ['098', 'Canvas Inbox Structured Input (A2UI)', '.dude/ideas/098-canvas-inbox-a2ui-input.md'],
  ['099', 'Canvas Rich New Work Intake', '.dude/ideas/099-canvas-rich-new-work-intake.md'],
  ['100', 'Canvas Interactive Play / Pause & Multi-Snapshot Review', '.dude/ideas/100-canvas-interactive-review.md'],
  ['101', 'Canvas Pele Mermaid Diagram Engine', '.dude/ideas/101-canvas-pele-diagrams.md'],
  ['102', 'Canvas Interactive Workflows', '.dude/ideas/102-canvas-interactive-workflows.md'],
  ['103', 'Pack Mini-App Contract', '.dude/ideas/103-pack-mini-app-contract.md'],
  ['104', 'Canvas Pack Apps Launcher', '.dude/ideas/104-canvas-pack-apps-launcher.md'],
  ['105', 'Pack Mini-Apps', '.dude/ideas/105-pack-mini-apps.md'],
  ['106', 'Lightweight Epic Authoring', '.dude/ideas/106-lightweight-epic-authoring.md'],
  ['107', 'Canvas Visual Epic Builder', '.dude/ideas/107-canvas-visual-epic-builder.md'],
  ['108', 'Lane-Agnostic Epic Planning', '.dude/ideas/108-lane-agnostic-epic-planning.md'],
  ['109', 'Canvas Peers A2A UI', '.dude/ideas/109-canvas-peers-a2a-ui.md'],
];
const WIRED = [
  ['New work: Submit, Save, Cancel', 'Wired in shipped Canvas', 'POST /api/needs-you/capture via session.send'],
  ['Inbox responses, Defer, Decline, Save as work item', 'Wired in shipped Canvas', 'dude_needs_you receipts'],
  ['Review: Save markup, Send annotations, Approve revision', 'Wired in shipped Canvas', 'ReviewWorkspace feedback and approval responses'],
  ['Packs: Install, Refresh, Remove, Reload; Sources; Accounts; Updates', 'Wired in shipped Canvas', 'Pack and bundle maintenance endpoints'],
  ['Import an agent or skill (073)', 'Wired in shipped Canvas', 'Artifact import handoff via session.send'],
  ['Direct lifecycle actions (Define, Ship, Start/Continue work, Flag, Reopen, Keep brainstorming, Track in Beads, Save memory update)', 'Phase 2 server contract (T004)', 'Closed validated POST /api/actions/lifecycle endpoint reusing session.send guards'],
];
VIEWS.notes = {
  back: () => backLabel() || 'Workbench', title: () => 'Design notes',
  center() {
    const t = (rows, head) => `<div class="tblwrap"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<div class="notes"><h2 class="h1" id="notes-h" tabindex="-1" data-fkey="notes-h" style="margin-top:0">Feature 089 Design Notes (Canonical Phase 1 Mock)</h2>
      <p><b>Status:</b> <code>design_status: proposed</code>. This canonical mock is aligned strictly to Feature 089's eight in-scope surfaces. Earlier brainstorm variants (Rounds 1–4 and Round 5 rev0–rev8) remain preserved read-only under <code>design/variants/</code>. No product UI source code changes until independent review and explicit user approval of both this mock and departures <code>D1</code>–<code>D9</code>.</p>
      <h2>1. In-Scope Surfaces (1–8)</h2>${t(SURFACES_089, ['Surface', 'Scope in Feature 089'])}
      <h2>2. Departures from 052 Baseline (D1–D9)</h2><p>Explicit approval is required for each layout and navigation departure from 052's baseline:</p>${t(DEPARTURES_052, ['ID', '052 / Shipped Baseline', 'Feature 089 Departure'])}
      <h2>3. Captured Follow-Up Ideas (098–109 — Out of 089 Scope)</h2><p>All seven brainstorm-prototyped future capabilities and Workbench v2's separate product model are excluded from this canonical mock and from Feature 089 implementation:</p>${t(FOLLOW_UP_IDEAS, ['Idea', 'Follow-Up Capability', 'Record'])}
      <h2>4. Real vs. Illustrative Data</h2>
      <p><b>Real reads</b> (Dec 6–9 repository reads): 104 work records, 443 canonical tasks, full logs for 089, 094, 095, 096, and 097, the 60 latest log events, 19 agents, 38 skills, 20 packs with exact projected file lists from <code>.dude/metadata/profile.md</code> and <code>packs/&lt;name&gt;/</code>, 69 memory entries, 089's 11 recorded questions, 097's canonical task units, and 097's retrospective.</p>
      <p><b>Illustrative overlays</b> (labelled where shown): Scenario 1's empty repo and saved 001; Scenario 3's active states (089 in progress with proposed revision r4, 087 waiting on 089, 097 with T002 in progress, 094 blocked by a spec-gap, 094 shared-outcome groups and <code>depends-on:</code> links, Beads epic <code>bd-7qk2</code>); Inbox requests and History receipts; guardrail checkpoint candidate rule; simulated action results; Review annotations; and simulated added pack sources / imported specialist.</p>
      <h2>5. Honesty Boundary</h2>${t(WIRED, ['Capability', 'Status', 'Basis'])}
      <h2>6. Scenarios (1–6)</h2><div class="tblwrap"><table><thead><tr><th>Scenario</th><th>Steps (<code>&amp;step=</code>)</th></tr></thead><tbody>${SCENARIOS.map(([n, l, s]) => `<tr><td>${esc(l)}<br><code>?scenario=${n}</code></td><td>${s.map(([id, x]) => `${esc(x)} (<code>${esc(id)}</code>)`).join('; ')}</td></tr>`).join('')}</tbody></table></div></div>`;
  },
};
