/* =====================================================================
   Apps: LaunchOS-inspired Pack Extensions Launcher + Prose Polisher mini-app
   Flat Clearline surfaces, roving keyboard grid, real installed packs only.
   ===================================================================== */
const APP_CATS = [
  ['all', 'All'],
  ['Writing', 'Writing'],
  ['Design', 'Design'],
  ['Build', 'Build'],
  ['Release', 'Release'],
  ['Collaboration', 'Collaboration'],
];

const PACK_APPS = [
  {
    id: 'prose-polisher', name: 'Prose Polisher', cat: 'Writing', icon: 'pen',
    pack: 'writing', packLink: 'writing',
    routes: 'dude-pack-writing-style, dude-pack-writing-avoid-ai-tropes',
    accepts: 'Drag & drop .md, .txt, .docx',
    desc: 'Drop Markdown or text files to tighten prose and remove AI writing tells.',
    keywords: 'writing edit markdown tropes ai slop rewrite polish plain language',
  },
  {
    id: 'design-previewer', name: 'Design Previewer', cat: 'Design', icon: 'eye',
    pack: 'design', packLink: 'design',
    routes: 'dude-pack-design-workflow, dude-pack-design-frontend-aesthetics',
    accepts: 'Canonical HTML mockups and preserved variants',
    desc: 'Compare canonical HTML mockups and jump straight into Review.',
    keywords: 'design mockup html review variants preview',
  },
  {
    id: 'token-studio', name: 'Token Studio', cat: 'Design', icon: 'palette',
    pack: 'clearline & strata', packLink: 'clearline',
    routes: 'Clearline Stylist, Strata Stylist (dude-pack-clearline-visual, dude-pack-strata-visual)',
    accepts: 'Theme JSON tokens and CSS custom properties',
    desc: 'Inspect Clearline and Strata palettes and check WCAG AA contrast pairs.',
    keywords: 'clearline strata palette colors tokens contrast wcag theme',
  },
  {
    id: 'pack-builder', name: 'Pack Builder', cat: 'Build', icon: 'pack',
    pack: 'authoring', packLink: 'authoring',
    routes: 'Pack Smith, Skill Smith, Agent Smith, Instruction Smith, Prompt Smith',
    accepts: 'Pack manifests, SKILL.md, and .agent.md files',
    desc: 'Scaffold and lint new agents, skills, instructions, and packs.',
    keywords: 'authoring scaffold smith agent skill pack prompt instruction lint',
  },
  {
    id: 'release-parity', name: 'Release Parity', cat: 'Release', icon: 'tag',
    pack: 'release', packLink: 'release',
    routes: 'Release Manager (dude-pack-release-tag-driven-versioning, dude-pack-release-pipeline-parity)',
    accepts: 'Workflow YAML (.github/workflows, azure-pipelines.yml)',
    desc: 'Check tag-driven versioning and GitHub Actions / Azure Pipelines parity.',
    keywords: 'release versioning tags github actions azure pipelines parity',
  },
  {
    id: 'a2a-console', name: 'A2A Console', cat: 'Collaboration', icon: 'link',
    pack: 'a2a', packLink: 'a2a',
    routes: 'A2A JavaScript Specialist (dude-pack-a2a-protocol, dude-pack-a2a-javascript)',
    accepts: 'Peer pairings, number advice, and A2A transcripts',
    desc: 'Inspect active peer pairings, number advice, and collaboration transcripts.',
    keywords: 'a2a peer pairing agent collaboration transcript protocol',
  },
  {
    id: 'retro-digest', name: 'Retrospective Digest', cat: 'Collaboration', icon: 'book',
    pack: 'rubber-duck', packLink: 'rubber-duck',
    routes: 'Rubber Duck Retrospective (dude-pack-rubber-duck-retrospective.agent.md)',
    accepts: 'Completed feature retrospectives (.dude/specs/*/retrospective.md)',
    desc: 'Browse advisory retrospective notes across completed features.',
    keywords: 'retrospective rubber duck learning completed features notes',
  },
];

const PROSE_SAMPLES = {
  release: {
    id: 'release', name: 'release-notes-draft.md', meta: '1.4 KB', kind: 'note', sample: 'release',
    raw: "In today's fast-paced developer ecosystem, we are excited to unveil Dude Canvas v0.9 -- a game-changing, pivotal leap forward that empowers teams to seamlessly leverage structured workflows. It isn't just a UI update; it's a new way to collaborate with agents. To be clear, chat still has its place. We have carefully upgraded Node.js to 24 and added Clearline light as the default theme. That makes all the difference.",
    rewrites: {
      full: {
        after: 'Dude Canvas v0.9 raises the supported runtime to Node.js 24 and sets Clearline light as the default theme. Chat remains available alongside direct actions in Canvas.',
        edits: [
          'Removed brochure framing and inflated words ("fast-paced", "unveil", "game-changing", "pivotal", "empowers", "seamlessly", "leverage").',
          'Cut contrast formula ("It isn\'t just X; it\'s Y") and empty closer ("That makes all the difference.").',
          'Kept both concrete changes: Node.js 24 and Clearline light default.',
        ],
      },
      plain: {
        after: 'Dude Canvas v0.9 updates the Node.js runtime to 24 and makes Clearline light the default theme. Teams can keep using chat alongside Canvas workflows.',
        edits: [
          'Shortened long opening clauses into two direct sentences.',
          'Replaced vague capability phrasing with concrete changes.',
        ],
      },
      tropes: {
        after: 'Dude Canvas v0.9 raises the Node.js runtime to 24 and makes Clearline light the default theme. Chat remains available for direct commands.',
        edits: [
          'Removed AI writing tells: scene-setting opener, "not X; it\'s Y" reframe, unprompted "To be clear" rebuttal, and closing one-liner.',
          'Preserved version number and technical facts verbatim.',
        ],
      },
    },
  },
  pr: {
    id: 'pr', name: 'pr-summary.md', meta: '1.1 KB', kind: 'note', sample: 'pr',
    raw: 'This PR delves into the Inbox component to fundamentally enhance clarity and foster a more streamlined user experience. Moreover, it is worth noting that we thoughtfully removed redundant explanation cards, underscoring our commitment to clean design. All 42 verification checks pass with zero console errors.',
    rewrites: {
      full: {
        after: 'Removed the "Why your input is needed" and "What this unblocks" cards from Inbox requests so questions go directly to options and actions. All 42 verification checks pass with 0 console errors.',
        edits: [
          'Replaced filler verbs ("delves into", "fundamentally enhance", "foster") with the exact UI change.',
          'Removed scaffolding ("Moreover, it is worth noting") and trailing praise ("underscoring our commitment").',
          'Kept the observed test count (42 checks, 0 console errors).',
        ],
      },
      plain: {
        after: 'This pull request removes two redundant cards from Inbox requests to shorten the path from question to action. All 42 verification checks pass with 0 console errors.',
        edits: [
          'Moved the concrete change to the first clause.',
          'Trimmed abstract nouns and filler modifiers.',
        ],
      },
      tropes: {
        after: 'This PR removes redundant explanation cards from the Inbox component. All 42 verification checks pass with 0 console errors.',
        edits: [
          'Stripped "delves", "fundamentally", "foster", "Moreover", "it is worth noting", and "underscoring our commitment".',
          'Preserved the verification numbers.',
        ],
      },
    },
  },
};

function filteredApps() {
  const A = S.apps, q = A.q.trim().toLowerCase();
  return PACK_APPS.filter((a) => (A.cat === 'all' || a.cat === A.cat) && (!q || matchQ(q, a.name, a.pack, a.cat, a.desc, a.routes, a.keywords)));
}
function selectedApp() {
  const list = filteredApps();
  return list.find((a) => a.id === S.apps.sel) || list[0] || PACK_APPS[0];
}
const appById = (id) => PACK_APPS.find((a) => a.id === id) || null;

/* ---- Interactive Mini-App: Prose Polisher ----------------------------------- */
function prosePolisherHtml(app) {
  const P = S.apps.prose, f = P.file;
  const modes = [
    ['full', 'Full pass (plain language + remove AI tropes)', 'Applies dude-pack-writing-style and dude-pack-writing-avoid-ai-tropes together.'],
    ['plain', 'Plain language only', 'Shortens sentences, uses active verbs, and leads with concrete facts.'],
    ['tropes', 'Remove AI tropes only', 'Removes contrast formulas, inflated wording, and empty closers while keeping your voice.'],
  ];
  const canRun = Boolean(f);
  const diffHtml = P.result ? `<section class="prose-res" aria-labelledby="pr-res-h">
      <div class="nw-att-h"><h3 class="lab" id="pr-res-h">Rewrite diff · ${esc(P.result.name)}</h3><span class="tag">Simulated pack app</span></div>
      <div class="prose-diff">
        <div class="prose-col"><p class="lab">Before</p><p class="prose-body">${esc(P.result.before)}</p></div>
        <div class="prose-col after"><p class="lab">After (${esc(P.result.modeLabel)})</p><p class="prose-body">${esc(P.result.after)}</p></div>
      </div>
      <div class="field"><p class="lab">What changed</p><ul class="hint" style="padding-left:18px;display:grid;gap:4px">${P.result.edits.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>
      <div class="row-actions" style="margin-top:0"><button type="button" class="btn" data-act="prose-reset" data-fkey="prose-reset">${ic('restore')}Run another file</button></div>
    </section>` : '';

  return `<div class="cv"><div class="decide">
    <div class="app-open-head">
      <button type="button" class="btn quiet" data-act="app-close" data-fkey="app-back">${ic('back')}Apps</button>
      <span class="app-ico sm" aria-hidden="true">${ic(app.icon)}</span>
      <div class="grow"><h2 class="h1" id="app-h" tabindex="-1" data-fkey="app-h" style="font-size:var(--t-h2)">${esc(app.name)}</h2><p class="sub"><span>${esc(app.pack)} pack</span><span class="tag">Simulated pack app</span></p></div>
    </div>
    <p class="prose">${esc(app.desc)}</p>
    <div class="field">
      <span class="lab">Drag &amp; drop files to rewrite or review</span>
      <div class="dropzone" data-dropzone="prose">
        <div class="dz-main">${ic('upload')}<div class="dz-copy"><span>Drop a .md, .txt, or .docx file here</span><span class="hint">Or load a sample draft below to test the pass.</span></div>
          <button type="button" class="btn" data-act="nw-file-pick" data-scope="prose" data-fkey="dz-pick:prose">${ic('clip')}Choose file</button>
          <input type="file" accept=".md,.txt,.docx" class="vh" tabindex="-1" aria-hidden="true" data-file-input="prose">
        </div>
        <div class="dz-quick" role="group" aria-label="Sample draft files">
          <button type="button" class="btn dz-sample" data-act="prose-sample" data-v="release" data-fkey="prose-sample:release">Drop release-notes-draft.md</button>
          <button type="button" class="btn dz-sample" data-act="prose-sample" data-v="pr" data-fkey="prose-sample:pr">Drop pr-summary.md</button>
        </div>
      </div>
      ${f ? `<ul class="plain att-list" aria-label="Loaded file"><li class="att-row">${ic('note')}<span class="att-name">${esc(f.name)}</span><span class="att-meta">${esc(f.meta)}</span><button type="button" class="btn quiet att-rm" data-act="prose-clear" data-fkey="prose-clear" aria-label="Remove ${esc(f.name)}">${ic('close')}<span>Remove</span></button></li></ul>
        ${P.result ? '' : `<blockquote class="quote" style="font-size:var(--t-sm);margin-top:4px">${esc(f.raw)}</blockquote>`}` : ''}
    </div>
    <fieldset class="ansf" style="border:0;padding:0;margin:0"><legend class="lab">Pass mode</legend>
      <div class="radios">${modes.map(([v, l, d]) => `<label class="opt"><input type="radio" name="prose-mode" value="${v}"${P.mode === v ? ' checked' : ''} data-bind="prose-mode" data-fkey="prose-mode:${v}"><span>${esc(l)}<span class="od">${esc(d)}</span></span></label>`).join('')}</div>
    </fieldset>
    <div class="row-actions" style="margin-top:0">
      <button type="button" class="btn primary" data-act="prose-run" data-fkey="prose-run"${canRun ? '' : ' aria-disabled="true" aria-describedby="prose-why"'}>${ic('pen')}Rewrite with Dude</button>
    </div>
    ${canRun ? '' : '<p class="why-dis" id="prose-why">Drop a file or choose one of the sample drafts first.</p>'}
    ${diffHtml}
  </div></div>`;
}

function runProsePolisher() {
  const P = S.apps.prose, f = P.file;
  if (!f) return;
  const sample = PROSE_SAMPLES[f.sample];
  const modeLabels = { full: 'Full pass', plain: 'Plain language', tropes: 'No AI tropes' };
  const out = sample ? sample.rewrites[P.mode] : {
    after: 'Update the CLI to v2.4 and run npm test. This release adds structured workflow tooling without changing existing commands.',
    edits: ['Removed scene-setting intro, "not just X, it is Y" contrast formula, and inflated phrasing.', 'Kept the concrete version (v2.4) and command (npm test).'],
  };
  P.result = { name: f.name, before: f.raw, after: out.after, edits: out.edits, modeLabel: modeLabels[P.mode] || 'Full pass' };
  S.focusKey = 'prose-reset';
  render(); announce(`Rewrote ${f.name}`);
}

/* ---- Honest preview workspaces for the other 6 Pack Apps -------------------- */
function genericAppHtml(app) {
  let body = '';
  if (app.id === 'design-previewer') {
    body = `<div class="nw-sec"><p class="lab">Active mockups in 089</p><ul class="plain variants">
      <li><span>Round 4 (canonical) · <code>dude-canvas-r4.html</code></span><span class="hint">Proposed</span></li>
      <li><span>Round 3 · <code>dude-canvas-fresh-v3.html</code></span><span class="hint">Preserved</span></li>
      <li><span>Round 2 · <code>dude-canvas-r2.html</code></span><span class="hint">6 sealed annotations</span></li>
    </ul><div class="row-actions"><button type="button" class="btn primary" data-act="review-open" data-fkey="app-open-review">${ic('pen')}Open Review on r4</button></div></div>`;
  } else if (app.id === 'token-studio') {
    const cl = THEMES.clearline.modes.light, st = THEMES.strata.modes.light;
    const rows = [
      ['Clearline light · primary text on surface', cl['fg.default'], cl['bg.surface'], 'AA pass'],
      ['Clearline light · accent emphasis', cl['accent.emphasis'], cl['bg.surface'], 'AA pass'],
      ['Strata light · primary text on surface', st['fg.default'], st['bg.surface'], 'AA pass'],
      ['Strata light · muted text on surface', st['fg.muted'], st['bg.surface'], 'AA pass'],
    ];
    body = `<div class="nw-sec"><p class="lab">Installed theme tokens</p><dl class="kv">${rows.map(([l, fg, bg, s]) => `<dt>${esc(l)}</dt><dd><code>${esc(fg)}</code> on <code>${esc(bg)}</code> · ${esc(s)}</dd>`).join('')}</dl>
      <div class="row-actions"><button type="button" class="btn" data-act="settings-tab" data-v="appearance" data-fkey="app-open-ap">${ic('palette')}Open Appearance settings</button></div></div>`;
  } else if (app.id === 'pack-builder') {
    body = `<div class="nw-sec"><p class="lab">Installed authoring specialists</p><ul class="hint" style="padding-left:18px;display:grid;gap:4px"><li><b>Pack Smith</b> — scaffolds pack manifests and directory layout</li><li><b>Skill Smith</b> — creates and lints SKILL.md bundles</li><li><b>Agent Smith</b> — creates specialist .agent.md definitions</li><li><b>Instruction Smith</b> &amp; <b>Prompt Smith</b> — maintain conventions</li></ul>
      <div class="row-actions"><button type="button" class="btn" data-act="nav" data-v="packs" data-fkey="app-open-packs">${ic('pack')}Browse installed packs</button></div></div>`;
  } else if (app.id === 'release-parity') {
    body = `<div class="nw-sec"><p class="lab">Release checks in this repository</p><dl class="kv"><dt>Workflows</dt><dd><code>.github/workflows/ci.yml</code>, <code>.github/workflows/release.yml</code></dd><dt>Versioning skill</dt><dd><code>dude-pack-release-tag-driven-versioning</code></dd><dt>Parity skill</dt><dd><code>dude-pack-release-pipeline-parity</code></dd></dl></div>`;
  } else if (app.id === 'a2a-console') {
    body = `<div class="nw-sec"><p class="lab">A2A runtime surfaces</p><dl class="kv"><dt>Pairing &amp; verification</dt><dd><code>a2a-pairing.mjs</code>, <code>a2a-verify.mjs</code></dd><dt>Transcripts</dt><dd><code>a2a-transcript.mjs</code> (read-only audit)</dd><dt>Specialist</dt><dd>A2A JavaScript Specialist</dd></dl>
      <div class="row-actions"><button type="button" class="btn primary" data-act="nav" data-v="peers" data-fkey="app-open-peers">${ic('peer')}Open Peers</button></div></div>`;
  } else if (app.id === 'retro-digest') {
    const r97 = DATA.r5.retros['097-raise-node-minimum'] || '';
    body = `<div class="nw-sec"><p class="lab">Latest advisory retrospective · 097 Raise Node minimum</p><p class="prose" style="font-size:var(--t-sm)">${esc(firstSentence(r97.replace(/^# .*\n+/, '')))}</p>
      <div class="row-actions"><button type="button" class="btn" data-act="row-open" data-key="${esc(K['097'])}" data-fkey="app-open-097">${ic('book')}Open 097 closeout</button></div></div>`;
  }
  return `<div class="cv"><div class="decide">
    <div class="app-open-head">
      <button type="button" class="btn quiet" data-act="app-close" data-fkey="app-back">${ic('back')}Apps</button>
      <span class="app-ico sm" aria-hidden="true">${ic(app.icon)}</span>
      <div class="grow"><h2 class="h1" id="app-h" tabindex="-1" data-fkey="app-h" style="font-size:var(--t-h2)">${esc(app.name)}</h2><p class="sub"><span>${esc(app.pack)} pack</span><span class="tag">Simulated pack app</span></p></div>
    </div>
    <p class="prose">${esc(app.desc)}</p>
    <div class="note">${ic('info')}<span>Preview workspace for this pack app. Interactive execution is prototyped in <b>Prose Polisher</b>; live pack apps will route through <code>${esc(app.routes)}</code>.</span></div>
    ${body}
  </div></div>`;
}

/* ---- Main Apps Launcher Center & Right -------------------------------------- */
function appsCenter() {
  if (S.apps.open) {
    const app = appById(S.apps.open);
    if (app) return app.id === 'prose-polisher' ? prosePolisherHtml(app) : genericAppHtml(app);
  }
  const A = S.apps, list = filteredApps(), sel = selectedApp();
  const selId = sel ? sel.id : null;
  return `<div class="cv">
    <div class="apps-head">
      <span class="tag">Pack apps · separate future feature</span>
      <span class="hint">Launch tools supplied by your installed packs. Arrow keys move selection; Enter opens.</span>
    </div>
    <div class="ctl-row">
      <input class="input search" type="search" placeholder="Search apps by name, pack, or task" aria-label="Search pack apps" value="${esc(A.q)}" data-bind="apps-q" data-fkey="apps-q">
      <div class="seg" role="group" aria-label="Filter by pack category">${APP_CATS.map(([v, l]) => `<button type="button" aria-pressed="${A.cat === v}" data-act="apps-cat" data-v="${v}" data-fkey="apps-cat:${v}">${esc(l)}</button>`).join('')}</div>
    </div>
    ${list.length ? `<div class="app-grid" role="listbox" aria-label="Installed pack apps" data-app-grid="1">${list.map((a) => {
      const on = a.id === selId;
      return `<button type="button" role="option" class="app-tile" aria-selected="${on}" tabindex="${on ? 0 : -1}" data-act="app-select" data-id="${a.id}" data-fkey="app:${a.id}">
        <span class="app-ico" aria-hidden="true">${ic(a.icon)}</span>
        <span class="app-name">${hl(a.name, A.q)}</span>
        <span class="app-pack">${esc(a.pack)}</span>
      </button>`;
    }).join('')}</div>` : `<p class="empty">No pack apps match “${esc(A.q)}”. <button type="button" class="link" data-act="apps-clear">Clear search</button></p>`}
  </div>`;
}

function appsRight() {
  const app = S.apps.open ? appById(S.apps.open) : selectedApp();
  if (!app) return '<div class="rhead"><h2>Pack app</h2></div><div class="rbody"><p class="hint">Select an app to read its details.</p></div>';
  const isOpen = S.apps.open === app.id;
  return `<div class="rhead"><h2>${esc(app.name)}</h2></div><div class="rbody">
    <div class="rsec app-r-hero">
      <span class="app-ico" aria-hidden="true">${ic(app.icon)}</span>
      <div style="display:grid;gap:4px">
        <span class="tag" style="justify-self:start">Pack app · separate future feature</span>
        <p class="prose" style="font-size:var(--t-sm)">${esc(app.desc)}</p>
      </div>
    </div>
    <div class="rsec"><dl class="kv">
      <dt>Provided by pack</dt><dd><code>${esc(app.pack)}</code> (installed)</dd>
      <dt>Routes through</dt><dd>${esc(app.routes)}</dd>
      <dt>Accepts</dt><dd>${esc(app.accepts)}</dd>
    </dl></div>
    <div class="rsec">
      ${isOpen
        ? `<div class="row-actions" style="margin-top:0"><button type="button" class="btn" data-act="app-close" data-fkey="app-r-back">${ic('back')}All apps</button><button type="button" class="btn quiet" data-act="open-pack" data-name="${esc(app.packLink)}" data-fkey="app-r-pack">View pack</button></div>`
        : `<button type="button" class="btn primary" data-act="app-open" data-id="${app.id}" data-fkey="app-open" style="width:100%">${ic('play')}Open app</button>`}
    </div>
  </div>`;
}
