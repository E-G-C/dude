/* =====================================================================
   Settings: Appearance (live preview in the right pane), Pack sources, Accounts, About & updates
   ===================================================================== */
const SET_TABS = [['appearance', 'Appearance', 'palette'], ['sources', 'Pack sources', 'source'], ['accounts', 'Accounts', 'account'], ['about', 'About & updates', 'info']];
function settingsCenter() {
  const t = S.settingsTab;
  const nav = `<div class="tabs setnav" role="tablist" aria-label="Settings">${SET_TABS.map(([v, l]) => `<button type="button" role="tab" id="st-${v}" aria-controls="spanel" aria-selected="${t === v}" tabindex="${t === v ? 0 : -1}" data-act="settings-tab" data-v="${v}" data-fkey="st:${v}">${l}</button>`).join('')}</div>`;
  const body = { appearance: appearanceHtml, sources: sourcesHtml, accounts: accountsHtml, about: aboutHtml }[t]();
  return `<div class="cv">${nav}<div id="spanel" role="tabpanel" aria-labelledby="st-${t}">${body}</div></div>`;
}
const radioGroup = (name, label, opts, cur, bind, extra = '') => `<fieldset class="set-sec" style="border:0;margin:0;padding:12px 0"${extra}><legend class="lab" style="font-size:var(--t-md);padding:0;margin-bottom:6px">${label}</legend><div class="radios">${opts.map(([v, l, d, dis]) => `<label class="opt"><input type="radio" name="${name}" value="${v}"${String(cur) === String(v) ? ' checked' : ''} data-bind="${bind}" data-fkey="${name}:${v}"${dis ? ' disabled' : ''}><span>${l}${d ? `<span class="od">${d}</span>` : ''}</span></label>`).join('')}</div></fieldset>`;
function fontReport() {
  const L = look(), t = THEMES[L.theme], sys = L.fonts === 'system';
  const ui = sys ? SYSTEM_FONTS.ui : t.fonts.ui, mono = sys ? SYSTEM_FONTS.mono : t.fonts.mono;
  const first = (s) => s.split(',')[0].replace(/"/g, '').trim();
  return `<dl class="kv fontrep"><dt>Requested text face</dt><dd>${esc(first(ui))}, then ${esc(ui.split(',').slice(1, 3).map((x) => x.replace(/"/g, '').trim()).join(', '))}…</dd><dt>Requested code face</dt><dd>${esc(first(mono))}, then ${esc(mono.split(',').slice(1, 3).map((x) => x.replace(/"/g, '').trim()).join(', '))}…</dd><dt>Effective</dt><dd>System fallback; exact face not reported. The browser does not tell Canvas which installed face it used, so Canvas does not claim one.</dd></dl>`;
}
function appearanceHtml() {
  const app = M.colors === 'app', inline = layoutMode() !== 'docked';
  return `${inline ? '<p class="row-actions" style="margin-top:0"><button type="button" class="btn" data-act="jump-preview" data-fkey="jump-preview">' + ic('eye') + 'Jump to preview</button><span class="hint">The preview follows these controls.</span></p>' : ''}
    ${radioGroup('src', 'Appearance source', [['canvas', 'Canvas theme', 'Clearline (default), Dude, or Strata with Light, Dark, or Match system.'], ['app', 'Follow GitHub app', 'Full colors, theme, and fonts from the GitHub app, so Canvas feels like a natural extension of the app.']], M.colors, 'ap-src')}
    ${app ? '<p class="hint" style="margin-top:-6px">The GitHub app controls Theme, Mode, Fonts, and Text size while Follow GitHub app is active.</p>' : ''}
    ${radioGroup('theme', 'Theme', [['clearline', 'Clearline', 'Calm neutral surfaces, crisp blue accent', app], ['dude', 'Dude', 'Jade on cool stone', app], ['strata', 'Strata', 'Layered, mono labels', app]], app ? '' : M.theme, 'ap-theme')}
    ${radioGroup('mode', 'Mode', [['light', 'Light', '', app], ['dark', 'Dark', '', app], ['system', 'Match system', '', app]], app ? '' : M.mode, 'ap-mode')}
    <fieldset class="set-sec" style="border:0;margin:0;padding:12px 0"><legend class="lab" style="font-size:var(--t-md);padding:0;margin-bottom:6px">Fonts</legend><div class="radios">${[['system', 'System / host fonts', 'Uses your operating system or host faces; no bundled custom fonts.', app], ['theme', 'Theme fonts', "Requests the theme's named faces when installed.", app]].map(([v, l, d, dis]) => `<label class="opt"><input type="radio" name="fonts" value="${v}"${!dis && M.fonts === v ? ' checked' : ''} data-bind="ap-fonts" data-fkey="fonts:${v}"${dis ? ' disabled' : ''}><span>${l}<span class="od">${d}</span></span></label>`).join('')}</div>
      <details class="disc" open><summary>${ic('chev-right', 'chev')}Effective fonts</summary><div class="dbody">${fontReport()}</div></details></fieldset>
    ${radioGroup('text', 'Text size', [['13', '13 px', '', app], ['14', '14 px', '', app], ['16', '16 px', '', app]], app ? '' : M.text, 'ap-text')}
    ${radioGroup('density', 'Density', [['comfortable', 'Comfortable', '28 px controls'], ['compact', 'Compact', '24 px controls; targets stay 24 px']], M.density, 'ap-density')}
    <div class="set-sec"><h3>High contrast</h3><p class="hint">Windows contrast themes and forced colors replace these colors; shapes and words keep every state readable.</p></div>`;
}
function previewHtml() {
  const L = look(), c = { total: 3, d: 1, p: 1, b: 0, o: 1 };
  const mini = [{ l: 'Captured', k: 'done', s: 'Nov 30' }, { l: 'Execution 1/3', k: 'cur', s: 'T002 in progress' }, { l: 'Completed', k: 'up', s: '' }];
  const fontWord = M.colors === 'app' ? 'GitHub app' : L.fonts === 'system' ? 'system / host' : 'theme';
  return `<div class="pv-sticky" id="preview" tabindex="-1" data-fkey="preview" aria-label="Live preview">
    <p class="hint">Live preview at actual size · ${esc(THEME_NAME[L.theme])}, ${L.mode}, ${fontWord} fonts, ${L.text} px, ${M.density}</p>
    <div class="pv-card"><h3>Work row</h3><div class="pv-row"><span class="rn">097</span><span>Raise the Node.js minimum to 24</span><span class="pr">${stHtml('progress')}${progHtml(c, 96)}</span></div></div>
    <div class="pv-card"><h3>Timeline</h3><ol class="tl" aria-label="Sample lifecycle">${mini.map((n, i) => `<li class="${n.k}">${glyph(n.k)}${i < 2 ? `<svg class="tl-c${i === 0 ? ' done' : ' dash'}" aria-hidden="true" preserveAspectRatio="none"><line x1="0" y1="1" x2="100%" y2="1"/><line x1="1" y1="0" x2="1" y2="100%"/></svg>` : ''}<span class="tl-t"><span class="tl-l">${n.l}</span>${n.s ? `<br><span class="tl-s">${n.s}</span>` : ''}</span></li>`).join('')}</ol></div>
    <div class="pv-card"><h3>Inbox question</h3><p style="font-weight:600">Should the redesign keep 052's workspace as its baseline?</p><div class="opts"><label class="opt"><input type="radio" name="pvq" checked data-fkey="pvq1"><span>Keep 052</span></label><label class="opt"><input type="radio" name="pvq" data-fkey="pvq2"><span>Start fresh</span></label></div><div class="row-actions" style="margin-top:2px"><button type="button" class="btn primary" data-act="noop" data-fkey="pv-send">${ic('send')}Send</button><button type="button" class="btn" data-act="noop" data-fkey="pv-defer">Defer</button></div></div>
    <div class="pv-card"><h3>Prose</h3><p class="prose">Dude saves your words as numbered work, asks only what it needs, and shows each step here. Run <code>@dude define dude-canvas-redesign</code> in chat, or press Define feature.</p></div>
    ${layoutMode() !== 'docked' ? '<p><button type="button" class="btn quiet" data-act="back-controls" data-fkey="back-controls">' + ic('back') + 'Back to controls</button></p>' : ''}
  </div>`;
}
function settingsRight() { if (S.settingsTab !== 'appearance') return ''; return `<div class="rhead"><h2>Preview</h2></div><div class="rbody" style="display:block">${previewHtml()}</div>`; }
function sourcesHtml() {
  const s = S.srcForm || { url: '', ref: 'main', phase: null };
  return `<div class="set-sec"><h3>Catalog sources</h3><div class="list">${S.sources.map((x, i) => `<div class="lrow" style="cursor:default"><span class="lt">${ic('source')}<span style="overflow-wrap:anywhere">${esc(x.repo)}</span></span><span class="lm">${x.builtin ? 'From bundle manifest' : 'Added'}</span><span class="ld"><code>${esc(x.ref)}</code> · <code>${esc(x.path)}</code>${x.found ? ` · ${plural(x.found.length, 'pack')} found (simulated source)` : ''}${x.builtin ? '' : ` · <button type="button" class="link" data-act="src-remove" data-i="${i}" data-fkey="src-rm:${i}">Remove</button>`}</span></div>`).join('')}</div>
      <div class="row-actions"><button type="button" class="btn" data-act="packs-reload" data-fkey="src-reload">${ic('refresh')}Reload catalogs</button><button type="button" class="btn quiet" data-act="src-show" data-fkey="src-show">Show packs in Available</button>${S.packs.reloaded ? `<span class="hint" role="status">Reloaded at ${esc(S.packs.reloaded)} (simulated).</span>` : ''}</div></div>
    <div class="set-sec"><h3>Add a source</h3><div class="field"><label class="lab" for="src-url">Repository URL or local folder</label><input class="input" id="src-url" type="text" value="${esc(s.url)}" data-bind="src-url" data-fkey="src-url" placeholder="https://github.com/owner/repo"></div>
      <div class="field"><label class="lab" for="src-ref">Branch or tag</label><input class="input" id="src-ref" type="text" value="${esc(s.ref)}" data-bind="src-ref" data-fkey="src-ref" style="max-width:220px"></div>
      <div class="row-actions"><button type="button" class="btn primary" data-act="src-add" data-fkey="src-add"${s.url.trim() && s.phase !== 'reading' ? '' : ' aria-disabled="true"'}>${ic('plus')}Add source</button>${s.phase === 'reading' ? '<span class="hint" role="status">Reading the catalog…</span>' : s.phase === 'done' && s.found ? `<span class="hint" role="status">Added. Found ${plural(s.found.length, 'pack')} not in your catalog: ${s.found.map((n) => `<code>${esc(n)}</code>`).join(' and ')} <span class="tag">Simulated source</span> <button type="button" class="link tl" data-act="src-show" data-v="${esc(s.found[0])}" data-fkey="src-found">Show packs in Available</button></span>` : ''}</div>
      <p class="hint">HTTPS sources may need your GitHub sign-in (Accounts). Sources only supply packs; installing is a separate, previewed step.</p></div>`;
}
function accountsHtml() {
  const a = S.account;
  return `<div class="set-sec"><h3>GitHub</h3><p>${a === 'signed' ? 'Signed in as <b>@you</b> (illustrative).' : a === 'waiting' ? '<span role="status">Waiting for GitHub in your browser…</span>' : 'Not signed in.'}</p>
      <div class="row-actions">${a === 'signed' ? `<button type="button" class="btn" data-act="acct-out" data-fkey="acct-out">Sign out</button>` : `<button type="button" class="btn primary" data-act="acct-in" data-fkey="acct-in"${a === 'waiting' || !connected() ? ' aria-disabled="true"' : ''}>${ic('account')}Sign in with GitHub</button>`}</div>
      <p class="hint">Used only to read pack sources over HTTPS. Canvas does not use it for issues, pull requests, or anything else.</p></div>`;
}
function aboutHtml() {
  const u = S.update;
  return `<div class="set-sec"><h3>Dude</h3><dl class="kv"><dt>Installed</dt><dd><code>main</code> from ${esc(DATA.manifest.source_repo)}</dd><dt>Channel</dt><dd>Development (branch-tracking). Released bundles use <code>latest</code>.</dd><dt>Pack catalog</dt><dd><code>${esc(DATA.manifest.packs_path)}</code></dd></dl>
      <div class="row-actions"><button type="button" class="btn" data-act="upd-check" data-fkey="upd-check"${u === 'checking' ? ' aria-disabled="true"' : ''}>${ic('refresh')}Check for updates</button>${u === 'checking' ? '<span class="hint" role="status">Checking…</span>' : u === 'found' ? '<span class="hint" role="status">Newer commits on main (illustrative).</span>' : u === 'applied' ? '<span class="hint" role="status">Updated (simulated).</span>' : ''}${u === 'found' ? `<button type="button" class="btn primary" data-act="upd-preview" data-fkey="upd-preview">Preview update</button>` : ''}</div></div>
    <div class="set-sec"><h3>Commands in chat</h3><p class="hint">Less frequent checks stay in chat; type them in your Copilot session.</p><dl class="kv"><dt><code>@dude status</code></dt><dd>Lane, live artifact, next step, blockers</dd><dt><code>@dude sync Beads to tasks.md</code></dt><dd>Refresh the markdown mirror from Beads</dd><dt><code>@dude diff</code></dt><dd>Coordinator writes since your last message</dd><dt><code>@dude self-check</code></dt><dd>Did Dude follow its own rules</dd><dt>Lint</dt><dd>Bundle hygiene checks (see docs/commands.md)</dd><dt>A2A</dt><dd>Agent pairing and transport setup</dd></dl></div>`;
}
const UPD_FILES = ['.github/agents/dude.agent.md', '.github/skills/dude-engine/lib/tasks.mjs', '.github/skills/dude-work/SKILL.md', '.github/extensions/dude/canvas/app.js', '.dude/metadata/bundle-manifest.md'];
DIALOGS.update = (d) => {
  const steps = ['Preview', 'Confirm', 'Result'];
  if (d.step === 0) return { title: 'Update Dude: preview', steps, at: 0, body: `<p>These files change (illustrative list):</p><ul class="filelist">${UPD_FILES.map((f) => `<li>${esc(f)}</li>`).join('')}</ul><label class="check"><input type="checkbox" data-bind="upd-packs" data-fkey="upd-packs"${d.packs ? ' checked' : ''}><span>Also update installed packs (${DATA.packs.filter(packState).length})</span></label><p class="hint">Optional. Without it, only the core bundle changes.</p>`, foot: `<button type="button" class="btn" data-act="dlg-close" data-fkey="upd-cancel">Cancel</button><button type="button" class="btn primary" data-act="upd-step" data-fkey="upd-next">Continue</button>` };
  if (d.step === 1) return { title: 'Update Dude: confirm', steps, at: 1, body: `<p>Update the core bundle${d.packs ? ' and installed packs' : ''} from <code>main</code>. Local <code>dude-local-*</code> files are kept.</p>${d.sending ? '<p role="status">Updating…</p>' : ''}`, foot: `<button type="button" class="btn" data-act="upd-back" data-fkey="upd-back">Back</button><button type="button" class="btn primary" data-act="upd-go" data-fkey="upd-go"${d.sending ? ' aria-disabled="true"' : ''}>Update</button>` };
  return { title: 'Update Dude: done', steps, at: 2, body: `<p><b>Updated.</b> ${UPD_FILES.length} core files changed${d.packs ? `; ${DATA.packs.filter(packState).length} packs refreshed` : '; packs unchanged'} (simulated).</p>`, foot: `<button type="button" class="btn primary" data-act="dlg-close" data-fkey="upd-close">Close</button>` };
};

/* Theme comparison (mock only) ------------------------------------------------------- */
function sampleHtml(themeId, mode) {
  const c = { total: 4, d: 1, p: 1, b: 1, o: 1 }, sfx = `-${themeId}-${mode}`;
  return `<div class="pv-root" style="${esc(styleOf(themeVars(themeId, mode, themeId === 'github-app-observed' ? 'theme' : M.fonts)))};--fs:14px" aria-hidden="true" inert>${patternDefs(sfx)}
    <div class="pv-row"><span class="rn">097</span><span>Raise the Node.js minimum to 24</span><span class="pr">${stHtml('progress')}${progHtml(c, 80, sfx)}</span></div>
    <ol class="tl">${[['Captured', 'done', 'Nov 30'], ['Execution 1/3', 'cur', 'T002'], ['Blocked', 'blk', 'spec-gap'], ['Approve', 'gate', 'Design']].map(([l, k, s], i) => `<li class="${k}">${glyph(k)}${i < 3 ? '<svg class="tl-c dash" preserveAspectRatio="none"><line x1="0" y1="1" x2="100%" y2="1"/><line x1="1" y1="0" x2="1" y2="100%"/></svg>' : ''}<span class="tl-t"><span class="tl-l">${l}</span><br><span class="tl-s">${s}</span></span></li>`).join('')}</ol>
    <p style="font-weight:600">Keep 052 as the baseline?</p>
    <p><span class="btn primary">Send</span> <span class="btn">Defer</span> <a class="link" href="#x" tabindex="-1">Open 089</a></p></div>`;
}
VIEWS.compare = {
  back: () => backLabel() || 'Settings', title: () => 'Theme comparison',
  center() {
    const ids = ['clearline', 'dude', 'strata', 'github-app-observed', 'paper', 'fluent-classic'];
    return `<div class="cv"><h2 class="h1" id="cmp-h" tabindex="-1" data-fkey="cmp-h" style="font-size:var(--t-h2)">Theme comparison</h2><p class="hint" style="margin:4px 0 12px">Mock only. The same sample in six presets, light and dark. Canvas defaults to Clearline light, with Dude and Strata also selectable plus Follow GitHub app; Paper and Fluent Classic are round 3 references.</p>
      <div class="cmpgrid">${ids.flatMap((id) => ['light', 'dark'].map((m) => `<section class="cmpcell" aria-label="${esc(`${THEME_NAME[id]}, ${m}`)}"><h3>${esc(THEME_NAME[id])} · ${m}</h3>${sampleHtml(id, m)}</section>`)).join('')}</div></div>`;
  },
};

/* Workbench v2 comparison (mock only) ------------------------------------------------- */
const V2STEPS = ['Intake', 'Planning', 'Execution', 'Evidence'];
const V2ROUTE = { current: ['New work', 'Define: package', 'Work: tasks', 'Close events'], v2: ['Bug + Triage', 'Feature under epic', 'Child tasks + rollup', 'Evidence on bug'] };
const V2 = {
  current: [
    { nodes: [['c1', 'New work', 'Your words', 'done'], ['c2', '098 Session drops on wake', 'Captured idea', 'cur']], text: 'You describe the defect in New work. Dude saves it as captured work. A small, bounded fix can instead go straight into an existing feature’s tasks.' },
    { nodes: [['c1', '098 idea', 'Captured', 'done'], ['c2', 'Define', 'spec, plan, tasks', 'done'], ['c3', 'T001 → T002', 'Phases and tasks', 'cur']], text: 'Define writes a package. If the fix needs another feature first, 098 declares depends-on: — a prerequisite, not a parent. Ship runs the prerequisite plan after your approval.' },
    { nodes: [['c1', 'T001', 'Done', 'done'], ['c2', 'T002', 'Blocked: test-failure', 'blk'], ['c3', 'Tester', 'Reruns after fix', 'up']], text: 'Work runs ready tasks in the Lightweight lane (Beads when tracked). A blocked task gets a typed blocker and an owner. Only Dude changes task state.' },
    { nodes: [['c1', 'Close events', 'Tester and Reviewer', 'done'], ['c2', '098 Completed', 'All tasks done', 'done']], text: 'Each task closes with attributed verification and independent review in the item log. The feature completes when its tasks do.' },
  ],
  v2: [
    { nodes: [['v1', 'Bug bd-9x1', 'Session drops on wake', 'cur'], ['v2', 'Untriaged', 'Severity, owner unset', 'gate']], text: 'You file a bug. It waits in a Triage queue until someone sets severity and an owner. This is a different intake from New work; nothing here routes into capture.' },
    { nodes: [['v1', 'Triage checklist', 'Reproduce, severity S2', 'done'], ['v2', 'Feature: Session reliability', 'Linked', 'cur'], ['v3', 'Epic bd-7qk2', 'Improve sign-in reliability', 'up']], text: 'Triage links the bug to a feature under Epic bd-7qk2. Here the epic is a parent with rollups, unlike depends-on prerequisites.' },
    { nodes: [['v1', 'Task: fix resume', 'In progress', 'cur'], ['v2', 'Task: add test', 'Blocked', 'blk'], ['v3', 'Feature rollup', 'Open, one child blocked', 'gate']], text: 'Under this proposal’s rule the parent stays Open while one child is blocked. People could edit tracked fields directly: a proposed editing authority Dude does not have today.' },
    { nodes: [['v1', 'Evidence on bug', 'Attached by people', 'done'], ['v2', 'Bug closed', 'Owner decides', 'done']], text: 'Evidence attaches to the bug and its owner closes it. Today, Dude closes work from attributed task evidence instead.' },
  ],
};
VIEWS.v2 = {
  back: () => backLabel() || 'Workbench', title: () => 'Workbench v2 comparison',
  center() {
    const i = S.v2step, narrow = centerW() < 700;
    const col = (k, title, badge) => { const st = V2[k][i]; return `<section class="v2col" aria-labelledby="v2-${k}"${narrow && S.v2side !== k ? ' data-hide="true"' : ''}><h3 id="v2-${k}">${title}<span class="tag">${badge}</span></h3>
      <div class="dg dg-flow" role="img" aria-label="${esc(`${title} route: ${V2ROUTE[k].join(', then ')}; current step ${V2STEPS[i]}`)}"${edgesAttr(V2ROUTE[k].slice(1).map((_, j) => [`${k}-r${j}`, `${k}-r${j + 1}`, j < i ? 'done' : '']))}>${V2ROUTE[k].map((l, j) => dnode(`${k}-r${j}`, { label: `${j + 1}. ${l}`, state: j < i ? 'done' : j === i ? 'cur' : 'up' })).join('')}</div><p class="lab">${V2STEPS[i]}</p>
      <div class="dg dg-flow" role="group" aria-label="${esc(`${title}, ${V2STEPS[i]}`)}"${edgesAttr(st.nodes.slice(1).map((n, j) => [`${k}-${st.nodes[j][0]}`, `${k}-${n[0]}`, st.nodes[j][3] === 'done' ? 'done' : '']))}>${st.nodes.map(([id, l, s, state]) => dnode(`${k}-${id}`, { label: l, sub: s, state })).join('')}</div><p class="prose" style="font-size:var(--t-sm)">${esc(st.text)}</p></section>`; };
    return `<div class="cv"><h2 class="h1" id="v2-h" tabindex="-1" data-fkey="v2-h" style="font-size:var(--t-h2)">One defect, two models</h2><p class="hint" style="margin:4px 0 10px">“Session drops on wake” is illustrative. The right column is the Workbench v2 proposal; nothing in it ships or edits work.</p>
      <div class="ctl-row"><div class="seg" role="group" aria-label="Step">${V2STEPS.map((s, j) => `<button type="button" aria-pressed="${i === j}" data-act="v2-step" data-v="${j}" data-fkey="v2s:${j}">${j + 1}. ${s}</button>`).join('')}</div>
        <button type="button" class="btn" data-act="v2-step" data-v="${Math.min(3, i + 1)}" data-fkey="v2-next"${i === 3 ? ' aria-disabled="true"' : ''}>Next example step ${ic('chev-right')}</button>
        <div class="seg v2swap" role="group" aria-label="Show">${[['current', 'Current Dude'], ['v2', 'v2 proposal']].map(([v, l]) => `<button type="button" aria-pressed="${S.v2side === v}" data-act="v2-side" data-v="${v}" data-fkey="v2side:${v}">${l}</button>`).join('')}</div></div>
      <div class="v2cmp${narrow ? ' one' : ''}">${col('current', 'Current Dude', 'Shipped model')}${col('v2', 'Workbench v2 proposal', 'Proposal · mock only')}</div></div>`;
  },
  right() {
    return `<div class="rhead"><h2>What adopting v2 would change</h2></div><div class="rbody"><div class="rsec"><dl class="kv"><dt>Intake</dt><dd>A separate bug path and Triage authority</dd><dt>Structure</dt><dd>Epics as parents with rollups, beside depends-on prerequisites</dd><dt>Status</dt><dd>Parent rollups: Open while a child is blocked</dd><dt>Editing</dt><dd>People edit tracked fields; today only Dude changes work state</dd></dl></div><div class="rsec"><p class="hint">Open decision Q11: presentation inspiration, or a new product model? This comparison takes no position.</p></div></div>`;
  },
};
