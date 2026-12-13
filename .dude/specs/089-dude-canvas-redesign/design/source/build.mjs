// Builds .dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html from design/source/src/*
// plus preserved Round 4 base data/sprite, in-scope theme JSONs, r5-extras.json, and real repo reads.
// Usage: node build.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SOURCE = path.dirname(fileURLToPath(import.meta.url));
const DESIGN = path.resolve(SOURCE, '..');
const REPO = path.resolve(DESIGN, '../../../..');
const SRC = path.join(SOURCE, 'src');
const fail = (m) => { console.error(`build: ${m}`); process.exit(1); };
const read = (p) => fs.readFileSync(p, 'utf8');

// ---- round 4 data block and icon sprite
const r4 = read(path.join(DESIGN, 'variants/round-4-three-pane/dude-canvas-r4.html'));
const open = '<script id="mock-data" type="application/json">';
const a = r4.indexOf(open) + open.length, b = r4.indexOf('</script>', a);
const DATA = JSON.parse(r4.slice(a, b));
const sa = r4.indexOf('<svg width="0" height="0"'), sb = r4.indexOf('</svg>', sa) + 6;
let sprite = r4.slice(sa, sb);
if (!sprite.includes('i-check')) fail('sprite not found');

// ---- themes: strictly the 089 in-scope themes (Clearline, Dude, Strata, and GitHub app host follow)
const themes = {};
for (const id of ['clearline', 'dude', 'strata', 'github-app-observed']) {
  const t = JSON.parse(read(path.join(DESIGN, 'themes', `${id}.json`)));
  themes[id] = { id: t.id, name: t.name, description: t.description, fonts: t.fonts, shape: t.shape, modes: t.modes };
}
DATA.themes = themes;
delete DATA.v2;

// ---- r5 extras (real reads)
const x = JSON.parse(read(path.join(DESIGN, 'data/r5-extras.json')));
if (x.openQuestions089.length !== 11) fail('expected 11 open questions for 089');

// ---- 097 tasks.md: full canonical task units (the extras copy stops at 6,000 characters)
const tmd = read(path.join(REPO, '.dude/specs/097-raise-node-minimum/tasks.md'));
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

// ---- pack file lists. Installed packs: every entry in .dude/metadata/profile.md, with skill
// folders expanded to their files. Available packs: the same projection rule applied to packs/<name>/ in this
// repository (agents, skills, instructions, prompts -> .github/). The rule reproduces all installed lists exactly.
const walk = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).sort().flatMap((f) => walk(path.join(p, f))) : [p]);
const profileMd = read(path.join(REPO, '.dude/metadata/profile.md'));
const profile = JSON.parse(/```json\n([\s\S]*?)```/.exec(profileMd)[1]).installed;
const KINDS = ['agents', 'skills', 'instructions', 'prompts'];
const projected = (name) => {
  const dir = path.join(REPO, 'packs', name);
  return fs.existsSync(dir)
    ? KINDS.filter((k) => fs.existsSync(path.join(dir, k))).flatMap((k) => walk(path.join(dir, k)).map((f) => `.github/${path.relative(dir, f).split(path.sep).join('/')}`)).sort()
    : null;
};
const packFiles = {};
for (const p of DATA.packs) {
  if (p.installed) {
    const v = profile[p.name]; if (!v) fail(`profile.md has no entry for installed pack ${p.name}`);
    if (v.files.length !== p.installedFiles) fail(`${p.name}: ${v.files.length} profile entries, data says ${p.installedFiles}`);
    const files = v.files.flatMap((f) => walk(path.join(REPO, f)).map((fp) => path.relative(REPO, fp).split(path.sep).join('/'))).sort();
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

// ---- extra icons for Feature 089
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
  mail: '<rect x="2" y="3.5" width="12" height="9" rx="1.25"/><path d="M2.5 4.25 8 8.5l5.5-4.25"/>',
  'mail-open': '<path d="M2 6.25 8 2.5l6 3.75v6a1.25 1.25 0 0 1-1.25 1.25h-9.5A1.25 1.25 0 0 1 2 12.25z"/><path d="M2.5 6.5 8 10l5.5-3.5"/>',
  'chev-left': '<path d="M10 3.5 5.5 8 10 12.5"/>',
  doc: '<path d="M4 2.25h5.5L13 5.75v8H4z"/><path d="M9.5 2.25v3.5H13"/>',
  'grip-h': '<circle class="f" cx="4.5" cy="6" r="1"/><circle class="f" cx="8" cy="6" r="1"/><circle class="f" cx="11.5" cy="6" r="1"/><circle class="f" cx="4.5" cy="10" r="1"/><circle class="f" cx="8" cy="10" r="1"/><circle class="f" cx="11.5" cy="10" r="1"/>',
  'grip-v': '<circle class="f" cx="6" cy="4.5" r="1"/><circle class="f" cx="10" cy="4.5" r="1"/><circle class="f" cx="6" cy="8" r="1"/><circle class="f" cx="10" cy="8" r="1"/><circle class="f" cx="6" cy="11.5" r="1"/><circle class="f" cx="10" cy="11.5" r="1"/>',
  'panel-bottom': '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 10h12"/>',
  play: '<path d="M5 3.25v9.5L12.5 8z"/>',
};
sprite = sprite.replace(/<symbol id="i-play"[\s\S]*?<\/symbol>\n?/, '');
const extra = Object.entries(ICONS).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 16 16">${v}</symbol>`).join('\n');
sprite = sprite.replace('</defs>', `${extra}\n</defs>`);

// ---- assemble (strictly 089 in-scope modules; r5-apps.js and r5-peers.js excluded)
let html = read(path.join(SRC, 'shell.html'));
const css = read(path.join(SRC, 'r5.css'));
const JS_FILES = ['r5-core.js', 'r5-diagrams.js', 'r5-work.js', 'r5-item.js', 'r5-inbox.js', 'r5-newwork.js', 'r5-team.js', 'r5-settings.js', 'r5-review.js', 'r5-mock.js', 'r5-events.js'];
const js = JS_FILES.map((f) => `/* ---- ${f} ---- */\n${read(path.join(SRC, f))}`).join('\n');
const json = JSON.stringify(DATA).replace(/</g, '\\u003c');
html = html.replace('/*CSS*/', () => css).replace('<!--SPRITE-->', () => sprite).replace('<!--DATA-->', () => json).replace('/*JS*/', () => js);
const out = path.join(DESIGN, 'dude-canvas-redesign.html');
fs.writeFileSync(out, html);
const buf = fs.readFileSync(out);
const sizes = Object.fromEntries(Object.entries(DATA).map(([k, v]) => [k, JSON.stringify(v).length]));
console.log(JSON.stringify({ out, bytes: buf.length, lines: buf.toString('utf8').split('\n').length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), data: json.length, css: css.length, js: js.length, sizes }));
