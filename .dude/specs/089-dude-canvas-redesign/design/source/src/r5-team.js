/* =====================================================================
   Team & knowledge: Specialists (with Team Coordination Map), Skills, Packs, Memory
   ===================================================================== */
const PACK_NAMES = DATA.packs.map((p) => p.name).sort((a, b) => b.length - a.length);
const packOf = (file) => { if (!file.startsWith('dude-pack-')) return null; const rest = file.slice(10); return PACK_NAMES.find((p) => rest.startsWith(`${p}-`) || rest === p) || null; };
const AG = (f) => (S.imported && f === S.imported.file ? S.imported : DATA.team.agents.find((a) => a.file === f));
const SMITHS = ['agent', 'instruction', 'pack', 'prompt', 'skill'].map((s) => `dude-pack-authoring-${s}-smith.agent.md`);
const ROLE_BANDS = [
  ['def', 'Definition', ['dude-spec-lead.agent.md']],
  ['build', 'Build & Design', ['dude-pack-coding-architect.agent.md', 'dude-pack-coding-coder.agent.md', 'dude-pack-fluent-ui-specialist.agent.md', 'dude-pack-clearline-stylist.agent.md', 'dude-pack-strata-stylist.agent.md', 'dude-pack-shadcn-specialist.agent.md', ...SMITHS, 'dude-pack-release-manager.agent.md', 'dude-pack-a2a-javascript-specialist.agent.md']],
  ['ver', 'Verification', ['dude-pack-coding-tester.agent.md']],
  ['rev', 'Independent Review & Learning', ['dude-reviewer.agent.md', 'dude-pack-coding-reviewer.agent.md', 'dude-pack-rubber-duck-retrospective.agent.md']],
];
/* The simulated import (073) joins the band of the agent it was imported from. */
const roleBands = () => ROLE_BANDS.map(([id, l, files]) => [id, l, id === 'build' && S.imported ? [...files, S.imported.file] : files]);
const bandOf = (f) => (f === 'dude.agent.md' ? 'Coordinator' : (roleBands().find(([, , l]) => l.includes(f)) || [, ''])[1]);
const isImported = (f) => Boolean(S.imported && f === S.imported.file);
const originOf = (f) => (isImported(f) ? 'Simulated import' : packOf(f) ? `${packOf(f)} pack` : 'Core');
const SCEN1_AGENTS = ['dude.agent.md', 'dude-spec-lead.agent.md', 'dude-reviewer.agent.md'];
const agentsList = () => [...(M.scenario === 1 ? DATA.team.agents.filter((a) => SCEN1_AGENTS.includes(a.file)) : DATA.team.agents), ...(S.imported ? [S.imported] : [])];
const skillsList = () => (M.scenario === 1 ? DATA.team.skills.filter((s) => !s.dir.startsWith('dude-pack-')) : DATA.team.skills);
const shortName = (a) => a.name.replace(' Specialist', '').replace(' Stylist', '').replace('Rubber Duck Retrospective', 'Rubber Duck').replace('shadcn UI', 'shadcn');

function teamMapHtml() {
  const narrow = centerW() < 820;
  const all = agentsList().map((a) => a.file);
  const node = (f) => { const a = AG(f); if (!a || !all.includes(f)) return ''; const sel = (S.view.kind === 'agent' && S.view.file === f) || S.team.flash === f; return dnode(`ag:${f}`, { label: shortName(a), sub: originOf(f), state: 'up', glyph: '', icon: 'agent', act: 'open-agent', attrs: ` data-file="${esc(f)}"`, fkey: `tm:${f}`, sel, name: `${a.name}, ${bandOf(f)}, ${originOf(f).toLowerCase()}. Open details.`, cls: 'you' }); };
  const bands = roleBands().map(([id, label, files]) => { const inner = files.map(node).join(''); return inner ? `<div class="band b-${id}" role="group" aria-label="${esc(label)}" data-n="band:${id}"><p class="band-h">${esc(label)}</p>${inner}</div>` : ''; }).join('');
  const present = roleBands().filter(([, , files]) => files.some((f) => all.includes(f))).map(([id]) => id);
  const edges = [['you', 'ag:dude.agent.md', 'strong both']].concat((narrow ? present.slice(0, 1) : present).map((id) => ['ag:dude.agent.md', `band:${id}`, 'down']));
  const dude = AG('dude.agent.md');
  const mmdLines = ['flowchart TD', '  YOU["You"] <--> DUDE["Dude (Coordinator)"]'];
  roleBands().forEach(([id, label, files]) => {
    const presentFiles = files.filter((f) => all.includes(f));
    if (!presentFiles.length) return;
    mmdLines.push(`  subgraph ${id}["${mmdLabel(label)}"]`);
    presentFiles.forEach((f, i) => mmdLines.push(`    ${id}_${i}["${mmdLabel(shortName(AG(f)))}"]`));
    mmdLines.push('  end');
    mmdLines.push(`  DUDE --> ${id}`);
  });
  return `<figure class="dg-box teammap${narrow ? '' : ' wide'}" aria-labelledby="tm-cap"><div class="dg" role="group" aria-label="Team coordination map"${edgesAttr(edges)}>
      <div class="tm-top">${dnode('you', { label: 'You', sub: 'Ask in chat or act in Canvas', state: 'you', glyph: '', icon: 'person', cls: 'you' })}${dnode('ag:dude.agent.md', { label: 'Dude', sub: 'Coordinator · routes, remembers, closes', state: 'cur', glyph: 'cur', act: 'open-agent', attrs: ' data-file="dude.agent.md"', fkey: 'tm:dude.agent.md', name: `${dude.name}, coordinator. Open details.` })}</div>
      <div class="tm-bands">${bands}</div></div>
    <figcaption class="dg-cap" id="tm-cap">Installed roles and coordination boundaries; does not show live assignment. ${plural(agentsList().length, 'specialist')} from <code>.github/agents/*.agent.md</code>, grouped by role. Dude dispatches each specialist; specialists do not hand work to each other directly.${narrow ? ' At this width, the arrows to the later role groups are left out; the order still reads top to bottom.' : ''}</figcaption>
    ${diagramDisclosures(['You talk to Dude, the coordinator.', ...roleBands().map(([, l, f]) => `${l}: ${f.filter((x) => all.includes(x)).map((x) => AG(x).name).join(', ') || 'none installed'}`)], mmdLines.join('\n'), 'mmd:team-map')}</figure>`;
}
function importBtn() { return `<button type="button" class="btn" data-act="import-open" data-fkey="import-open">${ic('import')}Import an agent or skill</button>`; }
function specialistsCenter() {
  const q = S.team.q, list = agentsList().filter((a) => matchQ(q, a.name, a.file, a.description));
  return `<div class="cv"><div class="ctl-row"><input class="input search" type="search" placeholder="Search specialists" aria-label="Search specialists" value="${esc(q)}" data-bind="team-q" data-fkey="team-q"><span class="hint">${list.length} of ${agentsList().length}</span><span class="sp"></span>${importBtn()}</div>
    <section class="sec" style="margin-top:4px" aria-labelledby="tm-h"><div class="sec-h"><h2 id="tm-h">Team map</h2><span class="sp"></span><button type="button" class="btn quiet" data-act="team-map" aria-expanded="${S.team.map}" aria-controls="tm-body" data-fkey="team-map">${ic('chev-right', 'chev')}${S.team.map ? 'Hide map' : 'Show map'}</button></div><div id="tm-body"${S.team.map ? '' : ' hidden'}>${S.team.map ? teamMapHtml() : ''}</div></section>
    <section class="sec" aria-labelledby="sl-h"><div class="sec-h"><h2 id="sl-h">All specialists</h2></div><div class="list">${list.map((a) => `<button type="button" class="lrow" data-act="open-agent" data-file="${esc(a.file)}" data-fkey="ag:${esc(a.file)}"${S.team.flash === a.file ? ' aria-current="true"' : ''}><span class="lt">${ic('agent')}<span>${hl(a.name, q)}</span>${isImported(a.file) ? '<span class="tag">Simulated import</span>' : ''}</span><span class="lm">${esc(bandOf(a.file))}</span><span class="ld">${hl(firstSentence(a.description), q)} · ${isImported(a.file) ? `<code>.github/agents/${esc(a.file)}</code>` : esc(originOf(a.file).replace(/^Core$/, 'core'))}</span></button>`).join('') || '<p class="empty">No specialist matches.</p>'}</div></section></div>`;
}
function skillsCenter() {
  const q = S.skills.q, list = skillsList().filter((s) => matchQ(q, s.name, s.dir, s.description));
  return `<div class="cv"><div class="ctl-row"><input class="input search" type="search" placeholder="Search skills" aria-label="Search skills" value="${esc(q)}" data-bind="skills-q" data-fkey="skills-q"><span class="hint">${list.length} of ${skillsList().length}</span><span class="sp"></span>${importBtn()}</div>
    <div class="list">${list.map((s) => `<button type="button" class="lrow" data-act="open-skill" data-dir="${esc(s.dir)}" data-fkey="sk:${esc(s.dir)}"><span class="lt">${ic('skill')}<span class="mono" style="font-size:var(--t-sm)">${hl(s.dir, q)}</span></span><span class="lm">${packOf(s.dir) ? `${esc(packOf(s.dir))} pack` : 'core'}</span><span class="ld">${hl(firstSentence(s.description), q)}</span></button>`).join('') || '<p class="empty">No skill matches.</p>'}</div></div>`;
}
VIEWS.agent = {
  back: () => backLabel() || 'Specialists', title: () => 'Specialist',
  center() {
    const a = AG(S.view.file); if (!a) return '';
    return `<div class="cv cat-detail"><h2 class="h1" id="cat-h" tabindex="-1" data-fkey="cat-h">${esc(a.name)}</h2><p class="sub"><span>${esc(bandOf(a.file))}</span><span>${esc(originOf(a.file))}</span>${isImported(a.file) ? '<span class="tag">Written in this page only</span>' : ''}</p>
      <section class="sec"><div class="sec-h"><h3>What it does</h3></div><p class="prose">${codeSpans(a.description)}</p>${isImported(a.file) ? '<p class="hint" style="margin-top:6px">Description read from the source agent this import copied.</p>' : ''}</section>
      <section class="sec"><div class="sec-h"><h3>How it is used</h3></div><p class="prose hint">Dude dispatches this specialist when work matches its description and announces the hand-off in chat. Canvas shows installed roles only; it does not show live assignment and does not edit agents. To change a role, ask Dude in chat (<code>@dude modify ${esc(shortName(a).toLowerCase())}</code>).</p></section>
      <div class="row-actions">${importBtn()}</div></div>`;
  },
  right() { const a = AG(S.view.file); return a ? `<div class="rhead"><h2>Source</h2></div><div class="rbody"><div class="rsec"><dl class="kv"><dt>File</dt><dd><code>.github/agents/${esc(a.file)}</code></dd>${isImported(a.file) ? `<dt>Imported from</dt><dd><code>${esc(a.from)}</code></dd><dt>Written</dt><dd>Simulated import receipt in this page; nothing was written to disk</dd>` : `<dt>Pack</dt><dd>${packOf(a.file) ? `${esc(packOf(a.file))} (installed)` : 'Core bundle'}</dd><dt>Read</dt><dd>${LATER_READ}</dd>`}</dl></div></div>` : ''; },
};
VIEWS.skill = {
  back: () => backLabel() || 'Skills', title: () => 'Skill',
  center() { const s = DATA.team.skills.find((x) => x.dir === S.view.dir); if (!s) return ''; return `<div class="cv cat-detail"><h2 class="h1 mono" id="cat-h" tabindex="-1" data-fkey="cat-h" style="font-size:var(--t-h2)">${esc(s.dir)}</h2><p class="sub"><span>${packOf(s.dir) ? `${esc(packOf(s.dir))} pack` : 'Core'}</span></p><section class="sec"><div class="sec-h"><h3>When Dude loads it</h3></div><p class="prose">${codeSpans(s.description)}</p></section><div class="row-actions">${importBtn()}</div></div>`; },
  right() { const s = DATA.team.skills.find((x) => x.dir === S.view.dir); return s ? `<div class="rhead"><h2>Source</h2></div><div class="rbody"><div class="rsec"><dl class="kv"><dt>Folder</dt><dd><code>.github/skills/${esc(s.dir)}/SKILL.md</code></dd><dt>Pack</dt><dd>${packOf(s.dir) ? esc(packOf(s.dir)) : 'Core bundle'}</dd><dt>Read</dt><dd>${LATER_READ}</dd></dl></div></div>` : ''; },
};
function teamRight() {
  const isSk = S.dest === 'skills';
  return `<div class="rhead"><h2>${isSk ? 'About skills' : 'About specialists'}</h2></div><div class="rbody"><div class="rsec"><p class="hint">${isSk ? 'Skills are instructions Dude and its specialists load when a request matches. Core skills ship with Dude; pack skills come from installed packs.' : 'Specialists are installed agents. The map groups them by the role Dude gives them; it is not a live assignment view.'}</p></div>
    <div class="rsec"><h3>Read</h3><p class="hint">${isSk ? `${skillsList().length} skills` : `${agentsList().length - (S.imported ? 1 : 0)} agents`} read ${LATER_READ}${M.scenario === 1 ? ' (illustrative empty repository: core only)' : ''}${!isSk && S.imported ? ', plus 1 simulated import from this page' : ''}.</p></div>
    <div class="rsec"><h3>Import</h3><p class="hint">Import one agent or skill from a GitHub repository or a local folder. Dude asks permission before writing and shows exactly what was written.</p></div></div>`;
}

/* Import an agent or skill (073) ------------------------------------------------- */
DIALOGS.imp = () => {
  const I = S.imp;
  if (I.step === 0) return { title: 'Import an agent or skill', steps: ['Source', 'Review', 'Permission in Inbox', 'Receipt'], at: 0,
    body: `<div class="field"><label class="lab" for="imp-src">Source</label><input class="input" id="imp-src" type="text" value="${esc(I.src)}" data-bind="imp-src" data-fkey="imp-src"><span class="hint">A GitHub URL or <code>owner/repo/path</code>, or a local folder. One agent or skill.</span></div>`,
    foot: `<button type="button" class="btn" data-act="dlg-close" data-fkey="imp-cancel">Cancel</button><button type="button" class="btn primary" data-act="imp-next" data-fkey="imp-next"${I.src.trim() ? '' : ' aria-disabled="true"'}>Review</button>` };
  if (I.step === 1) return { title: I.unc ? 'Review the import: delivery uncertain' : 'Review the import', steps: ['Source', 'Review', 'Permission in Inbox', 'Receipt'], at: 1,
    body: `<dl class="kv"><dt>Source</dt><dd><code>${esc(I.src)}</code></dd><dt>Kind</dt><dd>Agent</dd><dt>Dude will</dt><dd>Read the source, check its frontmatter and risk, then ask your permission in Inbox before writing <code>.github/agents/release-manager.agent.md</code>.</dd></dl>${I.sending ? '<p role="status">Sending to Dude…</p>' : ''}${I.unc ? uncertainNote('this import request', 'No permission request arrived and nothing was written, as far as Canvas knows. The source stays above.') : ''}`,
    foot: `<button type="button" class="btn" data-act="${I.unc ? 'dlg-close' : 'imp-back'}" data-fkey="imp-back">${I.unc ? 'Close' : 'Back'}</button><button type="button" class="btn primary" data-act="imp-send" data-fkey="imp-send"${!connected() || I.sending || I.unc ? ' aria-disabled="true" aria-describedby="imp-why"' : ''}>${ic('send')}Send to Dude</button><span class="vh" id="imp-why">${!connected() ? "Reconnecting to your Dude session. Nothing is sent until it's back." : I.unc ? "Delivery couldn't be confirmed. Canvas won't resend; ask Dude in chat." : 'Sending.'}</span>` };
  if (I.step === 2) return { title: 'Permission requested', steps: ['Source', 'Review', 'Permission in Inbox', 'Receipt'], at: 2,
    body: `<p>Dude checked the source and asks your permission in Inbox before writing anything.</p><p class="hint">The import waits there. New work and other imports stay paused until it finishes.</p>`,
    foot: `<button type="button" class="btn" data-act="dlg-close">Close</button><button type="button" class="btn primary" data-act="open-req" data-id="imp" data-fkey="imp-open-req">${ic('inbox')}Open in Inbox</button>` };
  const unc = M.state === 'uncertain' || !S.imported;
  return { title: unc ? 'Import receipt: write uncertain' : 'Import receipt', steps: ['Source', 'Review', 'Permission in Inbox', 'Receipt'], at: 3,
    body: unc ? `<div class="note err">${ic('warn')}<span>Dude could not confirm the file write. Canvas will not retry. Check <code>.github/agents/release-manager.agent.md</code> with Dude in chat.</span></div>` : `<p><b>Written:</b></p><ul class="filelist"><li>.github/agents/release-manager.agent.md</li></ul><p class="hint">Dude reported the write and its file hash. Nothing else changed. <span class="tag">Simulated import</span></p>`,
    foot: unc ? '<button type="button" class="btn primary" data-act="dlg-close" data-fkey="imp-done">Close</button>' : `<button type="button" class="btn" data-act="dlg-close" data-fkey="imp-close">Close</button><button type="button" class="btn primary" data-act="imp-done" data-fkey="imp-done">Show in Specialists</button>` };
};

/* Packs ------------------------------------------------------------------------- */
/* Packs found by a source added in this page come first and stay labelled as simulated. */
const allPacks = () => [...S.extraPacks, ...DATA.packs];
const packState = (p) => { const c = S.packs.changed[p.name]; return c === 'installed' || c === 'refreshed' ? true : c === 'removed' ? false : p.installed; };
const packUses = () => [...new Set(allPacks().flatMap((p) => p.useCases.replace(/[[\]]/g, '').split(',').map((s) => s.trim()).filter(Boolean)))].sort();
const provides = (p) => Object.entries(p.provides).filter(([, n]) => n).map(([k, n]) => `${n} ${n === 1 ? k.replace(/s$/, '') : k}`).join(', ');
function packsCenter() {
  const P = S.packs, q = P.q, packs = allPacks();
  const list = packs.filter((p) => matchQ(q, p.name, p.description) && (P.inst === 'all' || (P.inst === 'installed') === packState(p)) && (!P.use || p.useCases.includes(P.use)) && (!P.src || (P.src === 'local' ? packState(p) : !packState(p))));
  const nInst = packs.filter(packState).length;
  return `<div class="cv"><div class="ctl-row"><input class="input search" type="search" placeholder="Search packs" aria-label="Search packs" value="${esc(q)}" data-bind="packs-q" data-fkey="packs-q">
      <div class="seg" role="group" aria-label="Show">${[['all', `All ${packs.length}`], ['installed', `Installed ${nInst}`], ['available', `Available ${packs.length - nInst}`]].map(([v, l]) => `<button type="button" aria-pressed="${P.inst === v}" data-act="packs-inst" data-v="${v}" data-fkey="pi:${v}">${l}</button>`).join('')}</div>
      <label class="inl" style="display:inline-flex;gap:6px;align-items:center;font-size:var(--t-sm)"><span class="muted">Use case</span><select class="input" data-bind="packs-use" data-fkey="packs-use"><option value="">Any</option>${packUses().map((u) => `<option value="${esc(u)}"${P.use === u ? ' selected' : ''}>${esc(u)}</option>`).join('')}</select></label>
      <label class="inl" style="display:inline-flex;gap:6px;align-items:center;font-size:var(--t-sm)"><span class="muted">Source</span><select class="input" data-bind="packs-src" data-fkey="packs-src"><option value="">Any</option><option value="local"${P.src === 'local' ? ' selected' : ''}>Installed copy (local)</option><option value="catalog"${P.src === 'catalog' ? ' selected' : ''}>Catalog only</option></select></label>
      <button type="button" class="btn quiet" data-act="packs-clear" data-fkey="packs-clear">Clear</button><button type="button" class="btn" data-act="packs-reload" data-fkey="packs-reload">${ic('refresh')}Reload packs</button></div>
    ${P.reloaded ? `<p class="hint" role="status" style="margin-bottom:8px">Reloaded the catalog from E-G-C/dude (main) at ${esc(P.reloaded)}: ${DATA.packs.length} packs, no changes (simulated).</p>` : ''}
    <div class="list">${list.map((p) => `<button type="button" class="lrow" data-act="open-pack" data-name="${esc(p.name)}" data-fkey="pk:${esc(p.name)}"${S.packs.flash === p.name ? ' aria-current="true"' : ''}><span class="lt">${ic('pack')}<span>${hl(p.name, q)}</span>${p.sim ? '<span class="tag">Simulated source</span>' : ''}</span><span class="lm">${packState(p) ? `Installed${S.packs.changed[p.name] ? ` · ${S.packs.changed[p.name]} just now` : ''}` : 'Available'}</span><span class="ld">${hl(p.description, q)} · ${esc(provides(p))}${p.sim ? ` · from ${esc(p.source)}` : ''}</span></button>`).join('') || '<p class="empty">No pack matches these filters. <button type="button" class="link" data-act="packs-clear">Clear filters</button></p>'}</div>
    <p class="hint" style="margin-top:8px">Catalog: ${esc(DATA.manifest.source_repo)} · <code>${esc(DATA.manifest.packs_path)}</code> · read ${fmtD(READ_AT)}.${S.extraPacks.length ? ` Plus ${plural(S.extraPacks.length, 'pack')} from sources added in this page (simulated).` : ''}</p></div>`;
}
/* Exact files for a pack operation. Installed: .dude/metadata/profile.md entries with skill folders expanded.
   Available: the same projection from packs/<name>/. Simulated-source packs only have illustrative names. */
function packFiles(p) {
  const f = !p.sim && DATA.r5.packFiles[p.name];
  if (f) return { files: f.files, entries: f.entries, real: true, from: f.from };
  const out = [], pv = p.provides;
  for (let i = 0; i < (pv.agents || 0); i += 1) out.push(`.github/agents/${p.name}-agent-${i + 1}.agent.md`);
  for (let i = 0; i < (pv.skills || 0); i += 1) out.push(`.github/skills/${p.name}-skill-${i + 1}/SKILL.md`);
  for (let i = 0; i < (pv.instructions || 0); i += 1) out.push(`.github/instructions/${p.name}-${i + 1}.instructions.md`);
  for (let i = 0; i < (pv.prompts || 0); i += 1) out.push(`.github/prompts/${p.name}-${i + 1}.prompt.md`);
  return { files: out, entries: [], real: false, from: 'sim' };
}
const packFilesNote = (p, f) => (!f.real ? 'Illustrative names: this pack comes from a simulated source.'
  : f.from === 'profile' ? `Complete list: the ${plural(f.entries.length, 'entry', 'entries')} recorded for ${p.name} in .dude/metadata/profile.md, with each skill folder expanded to its files.`
  : `Complete list projected from packs/${p.name}/ in this repository: agents, skills, instructions, and prompts map to .github/.`);
VIEWS.pack = {
  back: () => backLabel() || 'Packs', title: () => 'Pack',
  center() {
    const p = allPacks().find((x) => x.name === S.view.name); if (!p) return '';
    const inst = packState(p), f = packFiles(p);
    return `<div class="cv cat-detail"><h2 class="h1" id="cat-h" tabindex="-1" data-fkey="cat-h">${esc(p.name)}</h2><p class="sub"><span>${inst ? 'Installed' : 'Available'}</span><span>${esc(p.useCases.replace(/[[\]]/g, ''))}</span>${p.sim ? '<span class="tag">Simulated source</span>' : ''}</p>
      <p class="prose" style="margin-top:10px">${esc(p.description)}</p>
      <dl class="kv" style="margin-top:12px"><dt>Provides</dt><dd>${esc(provides(p))}</dd><dt>Installed files</dt><dd>${inst ? `${f.files.length}${f.entries.length ? ` (${plural(f.entries.length, 'profile entry', 'profile entries')})` : ''}` : 0}</dd><dt>Source</dt><dd>${esc(p.sim ? p.source : DATA.manifest.source_repo)} · <code>packs/${esc(p.name)}</code></dd></dl>
      <div class="row-actions">${inst ? `<button type="button" class="btn" data-act="pack-op" data-name="${esc(p.name)}" data-op="refresh" data-fkey="pack-refresh">${ic('refresh')}Refresh</button><button type="button" class="btn danger" data-act="pack-op" data-name="${esc(p.name)}" data-op="remove" data-fkey="pack-remove">${ic('trash')}Remove</button>` : `<button type="button" class="btn primary" data-act="pack-op" data-name="${esc(p.name)}" data-op="install" data-fkey="pack-install">${ic('import')}Install</button>`}</div>
      <section class="sec"><div class="sec-h"><h3>Files (${f.files.length})</h3></div><p class="hint" style="margin-bottom:6px">${esc(packFilesNote(p, f))}</p><ul class="filelist" style="max-height:none">${f.files.map((x) => `<li>${esc(x)}</li>`).join('') || '<li>None</li>'}</ul></section></div>`;
  },
  right() { return packsRight(); },
};
function packsRight() {
  const p = S.view.kind === 'pack' ? allPacks().find((x) => x.name === S.view.name) : null;
  return `<div class="rhead"><h2>${p ? 'Pack source' : 'About packs'}</h2></div><div class="rbody">${p ? `<div class="rsec"><dl class="kv"><dt>Catalog</dt><dd>${esc(DATA.manifest.source_repo)}</dd><dt>Ref</dt><dd><code>${esc(DATA.manifest.source_ref)}</code></dd><dt>Scope</dt><dd>This repository's <code>.github/</code></dd></dl></div>` : ''}
    <div class="rsec"><h3>Every change is previewed</h3><p class="hint">Install, Refresh, and Remove show the exact files first, then ask you to confirm, then show what happened. Refresh replaces installed files; keep lasting changes in <code>dude-local-*</code> files.</p></div>
    <div class="rsec"><h3>Sources</h3><p class="hint">Manage catalogs in <button type="button" class="link" data-act="settings-tab" data-v="sources">Settings › Pack sources</button>.</p></div></div>`;
}
DIALOGS.pack = (d) => {
  const p = allPacks().find((x) => x.name === d.name), f = packFiles(p);
  const verb = { install: 'Install', refresh: 'Refresh', remove: 'Remove' }[d.op];
  const steps = ['Preview', 'Confirm', 'Result'];
  if (d.step === 0) return { title: `${verb} ${p.name}: preview`, steps, at: 0,
    body: `<p>${d.op === 'remove' ? `These ${plural(f.files.length, 'file')} will be deleted:` : d.op === 'refresh' ? `These ${plural(f.files.length, 'file')} will be replaced with the source's copies:` : `These ${plural(f.files.length, 'file')} will be written:`}</p><ul class="filelist">${f.files.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="hint">${esc(packFilesNote(p, f))}</p>`,
    foot: `<button type="button" class="btn" data-act="dlg-close" data-fkey="pk-cancel">Cancel</button><button type="button" class="btn primary" data-act="pack-step" data-fkey="pk-next">Continue</button>` };
  if (d.step === 1) return { title: `${verb} ${p.name}: confirm`, steps, at: 1,
    body: `<label class="check"><input type="checkbox" data-bind="pack-ok" data-fkey="pk-ok"${d.ok ? ' checked' : ''}><span>${d.op === 'remove' ? `Delete ${f.files.length} files from this repository.` : d.op === 'refresh' ? `Replace ${f.files.length} installed files. Local edits to them are lost.` : `Write ${f.files.length} new files into .github/.`}</span></label>${d.sending ? '<p role="status">Working…</p>' : ''}`,
    foot: `<button type="button" class="btn" data-act="pack-back" data-fkey="pk-back">Back</button><button type="button" class="btn ${d.op === 'remove' ? 'danger' : 'primary'}" data-act="pack-go" data-fkey="pk-go"${d.ok && !d.sending ? '' : ' aria-disabled="true"'}>${verb}</button>` };
  return { title: `${verb} ${p.name}: done`, steps, at: 2,
    body: `<p><b>${d.op === 'remove' ? 'Removed' : d.op === 'refresh' ? 'Refreshed' : 'Installed'} ${esc(p.name)}.</b> ${f.files.length} files ${d.op === 'remove' ? 'deleted' : 'written'} (simulated).</p>`,
    foot: `<button type="button" class="btn" data-act="dlg-close" data-fkey="pk-close">Close</button>${d.op === 'remove' ? '' : `<button type="button" class="btn primary" data-act="pack-show" data-name="${esc(p.name)}" data-fkey="pk-show">Show in Installed</button>`}` };
};

/* Memory -------------------------------------------------------------------------- */
const MEM = [['guardrails', 'Guardrails', 'Guardrail', 'shield'], ['decisions', 'Decisions', 'Decision', 'sign'], ['lessons', 'Lessons', 'Lesson', 'book'], ['context', 'Context', 'Context', 'info']];
const memEntries = () => {
  const out = [];
  for (const [cat, , one, icon] of MEM) {
    (DATA.team.memory[cat] || []).forEach((t, i) => { if (M.scenario === 1 && i > 0) return; out.push({ cat, i, label: `${one} ${i + 1}`, text: t, icon }); });
    /* Rules ratified at a checkpoint in this page (simulated writes), numbered after the real entries. */
    const base = (DATA.team.memory[cat] || []).length;
    S.mem.added.filter((x) => x.cat === cat).forEach((x, j) => out.push({ cat, i: base + j, label: `${one} ${base + j + 1}`, text: x.text, icon, added: x }));
  }
  return out;
};
const memText = (e) => { const u = S.mem.updated[`${e.cat}:${e.i}`]; return u ? `${e.text}\n\nChanged ${u.at} at your request: ${u.text}` : e.text; };
function memoryCenter() {
  const Q = S.mem, all = memEntries();
  const list = all.filter((e) => (Q.cat === 'all' || e.cat === Q.cat) && matchQ(Q.q, memText(e), e.label));
  return `<div class="cv"><div class="ctl-row"><input class="input search" type="search" placeholder="Search memory" aria-label="Search memory" value="${esc(Q.q)}" data-bind="mem-q" data-fkey="mem-q">
      <div class="seg" role="group" aria-label="Category">${[['all', 'All', all.length], ...MEM.map(([c, l]) => [c, l, all.filter((e) => e.cat === c).length])].map(([v, l, n]) => `<button type="button" aria-pressed="${Q.cat === v}" data-act="mem-cat" data-v="${v}" data-fkey="mc:${v}">${l} <span class="cnt">${n}</span></button>`).join('')}</div></div>
    <div class="list">${list.map((e) => { const k = `${e.cat}:${e.i}`; return `<button type="button" class="lrow" data-act="open-mem" data-cat="${e.cat}" data-i="${e.i}" data-fkey="me:${k}"><span class="lt">${ic(e.icon)}<span>${esc(e.label)}</span>${e.added ? '<span class="tag">Saved in this page (simulated)</span>' : ''}</span><span class="lm">${Q.drafts[k] ? 'Draft kept' : S.mem.updated[k] ? 'Updated (simulated)' : S.mem.sent[k] ? 'Change sent' : ''}</span><span class="ld">${hl(firstSentence(e.text.replace(/`/g, '')), Q.q)}</span></button>`; }).join('') || '<p class="empty">No entry matches.</p>'}</div>
    <p class="hint" style="margin-top:8px">From <code>.dude/memory/*.md</code> · read ${LATER_READ}.</p></div>`;
}
VIEWS.mem = {
  back: () => backLabel() || 'Memory', title: () => 'Memory entry',
  center() {
    const { cat, i } = S.view, e = memEntries().find((x) => x.cat === cat && x.i === i); if (!e) return '';
    const k = `${cat}:${i}`, draft = S.mem.drafts[k] || '', st = S.mem.sent[k], upd = S.mem.updated[k];
    const why = !connected() ? "Reconnecting to your Dude session. Your text stays with this entry; nothing is sent until it's back." : st && st.phase !== 'done' && st.phase !== 'uncertain' ? 'Already sent.' : st && st.phase === 'uncertain' ? "Delivery couldn't be confirmed. Canvas won't resend; ask Dude in chat." : !draft.trim() ? 'Describe the change first.' : '';
    const prompt = `@dude remember: change ${e.label} in .dude/memory/${cat}.md (“${e.text.replace(/\s+/g, ' ').slice(0, 80)}…”) — ${draft || (st && st.text) || '<your change>'}`;
    const entry = upd ? `<p class="lab" style="margin-top:10px">Entry after reread <span class="tag">Simulated read-back update</span></p><div class="quote" style="margin-top:4px">${codeSpans(memText(e))}</div><p class="hint" style="margin-top:4px">This mock adds your words to the entry. In Canvas, the reread shows the wording Dude wrote.</p><details class="disc"><summary>${ic('chev-right', 'chev')}Previous wording</summary><div class="dbody"><div class="quote">${codeSpans(e.text)}</div></div></details>`
      : `<div class="quote" style="margin-top:10px">${codeSpans(e.text)}</div>${e.added ? `<p class="hint" style="margin-top:4px">Saved at ${esc(e.added.at)} by the guardrail checkpoint in this page (simulated write).</p>` : ''}`;
    return `<div class="cv cat-detail"><h2 class="h1" id="cat-h" tabindex="-1" data-fkey="cat-h">${esc(e.label)}</h2><p class="sub"><span><code>.dude/memory/${esc(cat)}.md</code></span><span>Entry ${i + 1}</span></p>
      ${entry}
      <section class="sec"><div class="field"><label class="lab" for="mem-x">Change ${esc(e.label)} in .dude/memory/${esc(cat)}.md</label><textarea class="input" id="mem-x" rows="3" data-bind="mem-draft" data-k="${esc(k)}" data-fkey="mem-x" placeholder="For example: make this optional for documentation-only changes">${esc(draft)}</textarea><span class="hint">Your text stays with this entry if you open another one.</span></div>
        <div class="row-actions"><button type="button" class="btn primary" data-act="mem-send" data-k="${esc(k)}" data-fkey="mem-send"${why ? ' aria-disabled="true" aria-describedby="mem-why"' : ''}>${ic('send')}Save memory update</button></div>${why ? `<p class="why-dis" id="mem-why">${esc(why)}</p>` : ''}
        ${st ? `<div class="astat" role="status">${handoffStepper(st.phase)}${st.phase === 'done' ? `<div class="note">${ic('check')}<span><b>Confirmed &amp; read back.</b> Dude recorded the change to ${esc(e.label)} at ${esc(st.at)}; the reread entry above shows the new wording (simulated read-back update).</span></div>` : st.phase === 'uncertain' ? uncertainNote(`your change to ${esc(e.label)}`, 'The entry is unchanged as far as Canvas knows, and your text stays in the box.') : ''}</div>` : ''}
        <details class="disc sprompt"><summary>${ic('chev-right', 'chev')}Session prompt</summary><div class="dbody" style="margin-left:0"><pre>${esc(prompt)}</pre></div></details></section></div>`;
  },
  right() { return memRight(); },
};
function memRight() {
  return `<div class="rhead"><h2>About memory</h2></div><div class="rbody"><div class="rsec"><h3>Four ledgers</h3><dl class="kv"><dt>Guardrails</dt><dd>Rules Dude must follow</dd><dt>Decisions</dt><dd>Choices already made</dd><dt>Lessons</dt><dd>What went wrong and how to avoid it</dd><dt>Context</dt><dd>Facts about this repository</dd></dl></div>
    <div class="rsec"><h3>Changes go through Dude</h3><p class="hint">Canvas never edits memory files. Save memory update sends your change, scoped to the exact entry, to your Dude session.</p></div></div>`;
}
