// Builds F5/dude-canvas-r5.html from harness/src/* plus the real reads.
// Data: round 4's embedded block (already derived from dude-data/), minus theme contrast tables,
// plus r5-extras.json and the real 097 tasks.md (read-only, parsed for full canonical task units).
// Usage: node build.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';

const FILES = '/Users/eg/.copilot/session-state/087656e2-75a1-404f-9968-2ce1c1b57c00/files';
const F4 = `${FILES}/dude-canvas-r4`, F5 = `${FILES}/dude-canvas-r5`, D = `${FILES}/dude-data`;
const R = '/Users/eg/work/AI/ghc-app/copilot-worktrees/dude/e-g-c-urban-telegram';
const SRC = `${F5}/harness/src`;
const fail = (m) => { console.error(`build: ${m}`); process.exit(1); };
const read = (p) => fs.readFileSync(p, 'utf8');

// ---- round 4 data block and icon sprite
const r4 = read(`${F4}/dude-canvas-r4.html`);
const open = '<script id="mock-data" type="application/json">';
const a = r4.indexOf(open) + open.length, b = r4.indexOf('</script>', a);
const DATA = JSON.parse(r4.slice(a, b));
const sa = r4.indexOf('<svg width="0" height="0"'), sb = r4.indexOf('</svg>', sa) + 6;
let sprite = r4.slice(sa, sb);
if (!sprite.includes('i-check')) fail('sprite not found');

// ---- themes: six presets, no contrast tables (the harness measures rendered contrast instead)
const themes = {};
for (const id of ['dude', 'strata', 'clearline', 'github-app-observed', 'paper', 'fluent-classic']) {
  const t = JSON.parse(read(`${F4}/themes/${id}.json`));
  themes[id] = { id: t.id, name: t.name, description: t.description, fonts: t.fonts, shape: t.shape, modes: t.modes };
}
DATA.themes = themes;
delete DATA.v2;

// ---- r5 extras (real reads)
const x = JSON.parse(read(`${D}/r5-extras.json`));
if (x.openQuestions089.length !== 11) fail('expected 11 open questions for 089');

// ---- 097 tasks.md: full canonical task units (the extras copy stops at 6,000 characters)
const tmd = read(`${R}/.dude/specs/097-raise-node-minimum/tasks.md`);
const canon = tmd.slice(tmd.indexOf('<!-- canonical task units'), tmd.indexOf('## Lightweight Execution History'));
const units = [];
let cur = null, inWriters = false, phase = '';
for (const line of canon.split('\n')) {
  let m;
  if ((m = /^## (Phase .*)$/.exec(line))) { phase = m[1]; continue; }
  if ((m = /^- \[(.)\] (T\d{3}@[a-z0-9]{8}) (\[[^\]]+\]) (.*)$/.exec(line))) { cur = { key: m[2], glyph: m[1], tag: m[3], instr: m[4], phase, deps: [], writers: [], verification: '', covers: '', scope: '' }; units.push(cur); inWriters = false; continue; }
  if (!cur) continue;
  if ((m = /^\s{4}deps:\s*(.*)$/.exec(line))) { cur.deps = m[1].trim() ? m[1].trim().split(/[\s,]+/) : []; inWriters = false; continue; }
  if (/^\s{4}Writers:\s*$/.test(line)) { inWriters = true; continue; }
  if (inWriters && (m = /^\s{8}- `([^`]+)`/.exec(line))) { cur.writers.push(m[1]); continue; }
  if ((m = /^\s{4}Verification:\s*(.*)$/.exec(line))) { cur.verification = m[1]; inWriters = false; continue; }
  if ((m = /^\s{4}Covers:\s*(.*)$/.exec(line))) { cur.covers = m[1]; inWriters = false; continue; }
  if ((m = /^\s{4}Scope notes:\s*(.*)$/.exec(line))) { cur.scope = m[1]; inWriters = false; continue; }
}
if (units.length !== 3) fail(`expected 3 task units in 097, got ${units.length}`);
const intro = canon.split('\n').find((l) => l.startsWith('Three sequential units'));
const sha097 = crypto.createHash('sha256').update(tmd).digest('hex');

// ---- pack file lists (revision 1, F7). Installed packs: every entry in .dude/metadata/profile.md, with skill
// folders expanded to their files. Available packs: the same projection rule applied to packs/<name>/ in this
// repository (agents, skills, instructions, prompts -> .github/). The rule reproduces all installed lists exactly.
const walk = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).sort().flatMap((f) => walk(`${p}/${f}`)) : [p]);
const profileMd = read(`${R}/.dude/metadata/profile.md`);
const profile = JSON.parse(/```json\n([\s\S]*?)```/.exec(profileMd)[1]).installed;
const KINDS = ['agents', 'skills', 'instructions', 'prompts'];
const projected = (name) => { const dir = `${R}/packs/${name}`; return fs.existsSync(dir) ? KINDS.filter((k) => fs.existsSync(`${dir}/${k}`)).flatMap((k) => walk(`${dir}/${k}`).map((f) => `.github/${f.slice(dir.length + 1)}`)).sort() : null; };
const packFiles = {};
for (const p of DATA.packs) {
  if (p.installed) {
    const v = profile[p.name]; if (!v) fail(`profile.md has no entry for installed pack ${p.name}`);
    if (v.files.length !== p.installedFiles) fail(`${p.name}: ${v.files.length} profile entries, data says ${p.installedFiles}`);
    const files = v.files.flatMap((f) => walk(`${R}/${f}`).map((x) => x.slice(R.length + 1))).sort();
    const proj = projected(p.name);
    if (proj && JSON.stringify(proj) !== JSON.stringify(files)) fail(`${p.name}: packs/ projection differs from the installed files`);
    packFiles[p.name] = { from: 'profile', entries: v.files, files };
  } else {
    const files = projected(p.name);
    if (files) packFiles[p.name] = { from: 'packs', entries: [], files };
  }
}
if (Object.keys(profile).length !== DATA.packs.filter((p) => p.installed).length) fail('profile.md and the pack data disagree on installed packs');

DATA.r5 = {
  note: x.note,
  oq089: x.openQuestions089, assumptions089: x.assumptions089,
  resolved: x.resolvedIdeas,
  retros: Object.fromEntries(x.retros.map((r) => [r.spec, r.text])),
  tasks097: { path: '.dude/specs/097-raise-node-minimum/tasks.md', sha: `sha256:${sha097}`, intro, units },
  packFiles, profileSha: `sha256:${crypto.createHash('sha256').update(profileMd).digest('hex')}`,
};

// ---- extra icons for round 5
const ICONS = {
  inbox: '<path d="M2.25 9.25 4 3.25h8l1.75 6v3.5a1 1 0 0 1-1 1h-9.5a1 1 0 0 1-1-1z"/><path d="M2.25 9.25H5.5l.75 1.5h3.5l.75-1.5h3.25"/>',
  map: '<rect x="1.75" y="2.25" width="4" height="3.5" rx="1"/><rect x="10.25" y="2.25" width="4" height="3.5" rx="1"/><rect x="6" y="10.25" width="4" height="3.5" rx="1"/><path d="M5.75 4h4.5M3.75 5.75v2.5h4.25v2M12.25 5.75v2.5H8"/>',
  board: '<rect x="1.75" y="2.25" width="3.5" height="11.5" rx="1"/><rect x="6.25" y="2.25" width="3.5" height="8" rx="1"/><rect x="10.75" y="2.25" width="3.5" height="5.5" rx="1"/>',
  list: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><circle class="f" cx="2.75" cy="4" r=".9"/><circle class="f" cx="2.75" cy="8" r=".9"/><circle class="f" cx="2.75" cy="12" r=".9"/>',
  menu: '<path d="M2.5 4h11M2.5 8h11M2.5 12h11"/>',
  person: '<circle cx="8" cy="5.25" r="2.5"/><path d="M3 13.75c.6-2.6 2.6-4 5-4s4.4 1.4 5 4"/>',
  history: '<path d="M2.75 8a5.25 5.25 0 1 0 1.55-3.7M2.5 2.5v2.75h2.75"/><path d="M8 5.25V8l2 1.25"/>',
  save: '<path d="M3 2.5h8l2.5 2.5v8.5H3z"/><path d="M5.5 2.5v3h4.5v-3M5 13.5v-4h6v4"/>',
  restore: '<path d="M3.5 6.5A5 5 0 1 1 3 9"/><path d="M3.25 3v3.5h3.5"/>',
  target: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2"/>',
  note: '<path d="M3 2.5h10v8l-3 3H3z"/><path d="M10 13.5v-3h3M5.5 5.5h5M5.5 8h5"/>',
  filter: '<path d="M2.5 3h11L9.25 8.25V13l-2.5-1.25v-3.5z"/>',
  move: '<path d="M8 2v12M2 8h12M8 2 6.5 3.5M8 2l1.5 1.5M8 14l-1.5-1.5M8 14l1.5-1.5M2 8l1.5-1.5M2 8l1.5 1.5M14 8l-1.5-1.5M14 8l-1.5 1.5"/>',
  approve: '<circle cx="8" cy="8" r="5.75"/><path d="M5.25 8.25 7.25 10.25 10.75 6"/>',
  import: '<path d="M8 2.5v7.5M5 7l3 3 3-3"/><path d="M2.75 10.5v2a1 1 0 0 0 1 1h8.5a1 1 0 0 0 1-1v-2"/>',
  link: '<path d="M6.75 9.25a2.5 2.5 0 0 0 3.5 0l2.25-2.25a2.5 2.5 0 0 0-3.5-3.5l-.75.75"/><path d="M9.25 6.75a2.5 2.5 0 0 0-3.5 0L3.5 9a2.5 2.5 0 0 0 3.5 3.5l.75-.75"/>',
  account: '<circle cx="8" cy="8" r="5.75"/><circle cx="8" cy="6.5" r="2"/><path d="M4.25 12.25c.8-1.4 2.2-2.1 3.75-2.1s2.95.7 3.75 2.1"/>',
  palette: '<path d="M8 2a6 6 0 1 0 0 12c.9 0 1.25-.6 1.25-1.2 0-.8-.6-1.05-.6-1.8 0-.6.45-1 1.1-1H11a3 3 0 0 0 3-3C14 4.4 11.3 2 8 2z"/><circle class="f" cx="5" cy="7.25" r=".9"/><circle class="f" cx="7.25" cy="4.75" r=".9"/><circle class="f" cx="10.5" cy="5.5" r=".9"/>',
  source: '<path d="M2.5 4.5h11v8h-11z"/><path d="M2.5 4.5 4 2.5h8l1.5 2M6 8.5h4"/>',
  diagram: '<rect x="1.75" y="6" width="3.5" height="4" rx="1"/><rect x="10.75" y="2.25" width="3.5" height="4" rx="1"/><rect x="10.75" y="9.75" width="3.5" height="4" rx="1"/><path d="M5.25 8h2.5V4.25h3M7.75 8v3.75h3"/>',
  apps: '<rect x="2.25" y="2.25" width="4.75" height="4.75" rx="1"/><rect x="9" y="2.25" width="4.75" height="4.75" rx="1"/><rect x="2.25" y="9" width="4.75" height="4.75" rx="1"/><rect x="9" y="9" width="4.75" height="4.75" rx="1"/>',
  issue: '<circle cx="8" cy="8" r="5.75"/><circle class="f" cx="8" cy="8" r="1.5"/>',
  clip: '<path d="M10.75 4.5 5.75 9.5a1.6 1.6 0 0 0 2.25 2.25l5.25-5.25a2.75 2.75 0 0 0-3.9-3.9L3.85 8.1a3.9 3.9 0 0 0 5.5 5.5l4.4-4.4"/>',
  image: '<rect x="2.25" y="3" width="11.5" height="10" rx="1.5"/><circle class="f" cx="5.75" cy="6.25" r="1"/><path d="M2.75 11.25 6 8.25l2.5 2.25 2-1.75 2.75 2.5"/>',
  code: '<path d="M5.5 5 2.5 8l3 3M10.5 5l3 3-3 3M9 3.5l-2 9"/>',
  upload: '<path d="M8 10.5V3M5 6l3-3 3 3"/><path d="M2.75 10.5v2a1 1 0 0 0 1 1h8.5a1 1 0 0 0 1-1v-2"/>',
  tag: '<path d="M2.5 8.25V3a.5.5 0 0 1 .5-.5h5.25l5.25 5.25-5.75 5.75z"/><circle class="f" cx="5.75" cy="5.75" r=".9"/>',
  mail: '<rect x="2" y="3.5" width="12" height="9" rx="1.25"/><path d="M2.5 4.25 8 8.5l5.5-4.25"/>',
  'mail-open': '<path d="M2 6.25 8 2.5l6 3.75v6a1.25 1.25 0 0 1-1.25 1.25h-9.5A1.25 1.25 0 0 1 2 12.25z"/><path d="M2.5 6.5 8 10l5.5-3.5"/>',
  'chev-left': '<path d="M10 3.5 5.5 8 10 12.5"/>',
  doc: '<path d="M4 2.25h5.5L13 5.75v8H4z"/><path d="M9.5 2.25v3.5H13"/>',
  'grip-h': '<circle class="f" cx="4.5" cy="6" r="1"/><circle class="f" cx="8" cy="6" r="1"/><circle class="f" cx="11.5" cy="6" r="1"/><circle class="f" cx="4.5" cy="10" r="1"/><circle class="f" cx="8" cy="10" r="1"/><circle class="f" cx="11.5" cy="10" r="1"/>',
  'grip-v': '<circle class="f" cx="6" cy="4.5" r="1"/><circle class="f" cx="10" cy="4.5" r="1"/><circle class="f" cx="6" cy="8" r="1"/><circle class="f" cx="10" cy="8" r="1"/><circle class="f" cx="6" cy="11.5" r="1"/><circle class="f" cx="10" cy="11.5" r="1"/>',
  'panel-bottom': '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 10h12"/>',
  play: '<path d="M5 3.25v9.5L12.5 8z"/>',
  pause: '<rect x="4" y="3.25" width="2.75" height="9.5" rx=".75"/><rect x="9.25" y="3.25" width="2.75" height="9.5" rx=".75"/>',
  peer: '<circle cx="4" cy="8" r="2.25"/><circle cx="12" cy="4.25" r="2"/><circle cx="12" cy="11.75" r="2"/><path d="M6.1 7l3.9-1.9M6.1 9l3.9 1.9"/>',
  laptop: '<rect x="2.75" y="3" width="10.5" height="7" rx="1.25"/><path d="M1.5 12.25h13M6.25 10v2.25M9.75 10v2.25"/>',
  terminal: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M4.5 6.5 6.75 8.25 4.5 10M8.25 10h3"/>',
};
sprite = sprite.replace(/<symbol id="i-play"[\s\S]*?<\/symbol>\n?/, '');
const extra = Object.entries(ICONS).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 16 16">${v}</symbol>`).join('\n');
// Shared fill patterns for the segmented progress bar (texture survives grayscale; forced colors restyle the classes)
const PATTERNS = `<pattern id="pt-prog" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="3" class="pt-bg"/><rect width="1.6" height="3" class="pt-prog"/></pattern>
<pattern id="pt-blk" width="3" height="6" patternUnits="userSpaceOnUse"><rect width="3" height="6" class="pt-blk"/><rect x="2" width="1" height="6" class="pt-bg"/></pattern>`;
sprite = sprite.replace('</defs>', `${extra}\n</defs>`);

// ---- assemble
let html = read(`${SRC}/shell.html`);
const css = read(`${SRC}/r5.css`);
const js = ['r5-core.js', 'r5-diagrams.js', 'r5-work.js', 'r5-item.js', 'r5-inbox.js', 'r5-newwork.js', 'r5-apps.js', 'r5-team.js', 'r5-peers.js', 'r5-settings.js', 'r5-review.js', 'r5-mock.js', 'r5-events.js'].map((f) => `/* ---- ${f} ---- */\n${read(`${SRC}/${f}`)}`).join('\n');
const json = JSON.stringify(DATA).replace(/</g, '\\u003c');
html = html.replace('/*CSS*/', () => css).replace('<!--SPRITE-->', () => sprite).replace('<!--DATA-->', () => json).replace('/*JS*/', () => js);
const out = `${F5}/dude-canvas-r5.html`;
fs.writeFileSync(out, html);
const buf = fs.readFileSync(out);
const sizes = Object.fromEntries(Object.entries(DATA).map(([k, v]) => [k, JSON.stringify(v).length]));
console.log(JSON.stringify({ bytes: buf.length, lines: buf.toString('utf8').split('\n').length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), data: json.length, css: css.length, js: js.length, sizes }));
