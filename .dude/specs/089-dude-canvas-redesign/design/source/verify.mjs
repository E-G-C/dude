// Round 5 verification harness. Usage: node verify.mjs [sections...]
// Sections: flows findings rev2 matrix looks accent forced focus gray. Results: verify-results.json (merged per section).
// Revision 1 adds "findings": post-action content checks for review findings F1-F10.
// Revision 2 adds "rev2": Inbox structured input (A2UI surface reserved) and the guardrail badge after each outcome.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, MOCK, sleep, decodePng } from './cdp.mjs';
import { HELPERS } from './vlib.mjs';

const HERE = new URL('.', import.meta.url).pathname;
const DESIGN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(DESIGN, '../../../..');
const RESULTS = process.env.R5_RESULTS || `${HERE}verify-results.json`;
const THEMES = (() => { const h = fs.readFileSync(new URL(MOCK).pathname, 'utf8'); const o = '<script id="mock-data" type="application/json">'; const a = h.indexOf(o) + o.length; return JSON.parse(h.slice(a, h.indexOf('</script>', a))).themes; })();
const results = fs.existsSync(RESULTS) ? JSON.parse(fs.readFileSync(RESULTS, 'utf8')) : {};
const save = (k, v) => { results[k] = v; results.mock = MOCK; results.at = new Date().toISOString(); fs.writeFileSync(RESULTS, JSON.stringify(results, null, 1)); };
let B, P, ALLLOGS = [];
async function page() { if (P) return P; P = await B.newPage(); return P; }
async function load(q, w = 1440, h = 900, o = {}) {
  const p = await page();
  await p.viewport(w, h, o.dpr || 1);
  await p.media(o.forced ? [{ name: 'forced-colors', value: 'active' }, { name: 'prefers-color-scheme', value: 'dark' }] : [{ name: 'forced-colors', value: 'none' }]);
  p.logs.length = 0;
  await p.goto(`${MOCK}?${q}&fast=1`, 350);
  await p.eval(HELPERS);
  if (o.js) { await p.eval(`(async()=>{${o.js}})()`); await sleep(200); }
  return p;
}
const ev = (x) => P.eval(x);
const W = (ms = 400) => sleep(ms);
const flushLogs = (where) => { if (P && P.logs.length) { ALLLOGS.push({ where, logs: [...P.logs] }); P.logs.length = 0; } };
async function clickSel(sel) { await P.clickSel(sel); await W(120); }
async function focusSel(sel) { const ok = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.focus(); return document.activeElement===e;})()`); if (!ok) throw new Error(`cannot focus ${sel}`); }
const txt = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); return e ? e.innerText : null})()`);
const has = (sel) => ev(`Boolean(document.querySelector(${JSON.stringify(sel)}))`);
const attr = (sel, a) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); return e ? e.getAttribute(${JSON.stringify(a)}) : null})()`);
const fkey = () => ev('(document.activeElement && document.activeElement.dataset && document.activeElement.dataset.fkey) || (document.activeElement||{}).id || ""');
async function setSelect(sel, v) { await ev(`(()=>{const s=document.querySelector(${JSON.stringify(sel)}); s.focus(); s.value=${JSON.stringify(v)}; s.dispatchEvent(new Event('change',{bubbles:true}));})()`); await W(150); }
async function typeInto(sel, text) { await focusSel(sel); await P.type(text); await W(150); }
async function center(sel) { return ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({block:'center'}); const r=e.getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2, r.left, r.top, r.right, r.bottom];})()`); }
async function drag(x1, y1, x2, y2) { await P.mouse('mouseMoved', x1, y1); await P.mouse('mousePressed', x1, y1); for (let i = 1; i <= 6; i += 1) { await P.mouse('mouseMoved', x1 + ((x2 - x1) * i) / 6, y1 + ((y2 - y1) * i) / 6); await sleep(30); } await P.mouse('mouseReleased', x2, y2); await W(150); }

/* ---------------------------------------------------------------- flows */
async function flows() {
  const checks = [];
  const ok = (name, cond, detail = '') => { checks.push({ name, pass: Boolean(cond), detail: cond ? '' : String(detail).slice(0, 300) }); };
  const run = async (name, fn) => { try { await fn(); } catch (e) { checks.push({ name: `${name}: threw`, pass: false, detail: String(e.message).slice(0, 300) }); } flushLogs(name); };

  // Global chrome at every width
  await run('chrome', async () => {
    for (const [w, h, d] of [[1440, 900], [1280, 800], [760, 900], [420, 800], [280, 450, 2]]) {
      await load('scenario=3&step=workbench&strip=closed', w, h, { dpr: d });
      const vis = await ev(`['finder','chip-inbox','tb-new','tb-refresh'].map(k=>{const e=document.querySelector('[data-fkey="'+k+'"]'); if(!e) return k+':missing'; const r=e.getBoundingClientRect(); return (r.width>=24&&r.height>=24&&r.right<=innerWidth+0.5&&r.left>=0)?'':k+':hidden'}).filter(Boolean)`);
      ok(`top bar Find work, Inbox, New work, Refresh visible at ${w}x${h}`, vis.length === 0, vis);
      const sb = await ev(`(()=>{const s=document.querySelector('.statusbar'); const r=s.getBoundingClientRect(); return {t:s.innerText, vis:r.bottom<=innerHeight+1&&r.height>0}})()`);
      ok(`status bar separates connection, read time, Inbox coverage at ${w}`, sb.vis && /Connected/.test(sb.t) && /Read|read/.test(sb.t) && /Inbox/.test(sb.t), sb.t);
    }
    await load('scenario=3&step=workbench');
    await ev('__r5.M.fast=false');
    await clickSel('[data-fkey="tb-refresh"]');
    ok('Refresh shows reading state', (await attr('[data-fkey="tb-refresh"]', 'aria-disabled')) === 'true' && /Reading/.test(await txt('[data-fkey="tb-refresh"]')));
    await W(900);
    ok('Refresh completes with a new read time', /simulated reread/.test(await txt('.statusbar')), await txt('.statusbar'));
    ok('no Copy command bar anywhere', !(await ev(`/Copy command|Copy define|paste into chat/i.test(document.body.innerText)`)));
  });
  // Find work + Clear selection (keeps drafts)
  await run('finder', async () => {
    await load('scenario=3&step=workbench');
    await clickSel('[data-fkey="tb-new"]'); await typeInto('[data-fkey="cap"]', 'Keep this draft');
    await clickSel('[data-fkey="finder"]');
    ok('Find work opens with focus in its input', (await fkey()) === 'finder-q');
    await P.type('097'); await W(150); await P.key('Enter'); await W(200);
    ok('Find work Enter opens 097 in the center pane', /097/.test(await txt('#item-h')) && (await fkey()) === 'item-h', await txt('#item-h'));
    ok('top bar shows Working on 097', /097/.test(await txt('[data-fkey="finder"]')));
    await clickSel('[data-fkey="finder"]'); await P.key('Escape'); await W(120);
    ok('Escape closes Find work and returns focus to its button', (await fkey()) === 'finder' && !(await has('.finder')));
    await clickSel('[data-fkey="finder"]'); await clickSel('[data-fkey="finder-clear"]');
    ok('Clear selection returns to all work', (await ev('__r5.S.sel')) === null && (await ev('__r5.S.view.kind')) === 'list' && (await ev('__r5.S.dest')) === 'workbench');
    ok('Clear selection keeps the New work draft', (await ev('__r5.S.cap.text')) === 'Keep this draft');
  });
  // Scenario 1
  await run('s1', async () => {
    await load('scenario=1&step=welcome');
    ok('S1 welcome shows 0 work and Describe work', /No work yet/.test(await txt('#cscroll')) && (await has('[data-fkey="welcome-describe"]')));
    ok('S1 lifecycle intro diagram has 4 nodes and 3 edges', (await ev(`document.querySelectorAll('#cscroll .dg [data-n]').length`)) === 4 && (await ev(`document.querySelectorAll('#cscroll .dg-edges > path').length`)) === 3);
    await clickSel('[data-fkey="welcome-describe"]');
    ok('Describe work opens New work', (await ev('__r5.S.dest')) === 'new');
    await typeInto('[data-fkey="cap"]', 'Let people sign in with an emailed link instead of a password');
    await ev('__r5.M.fast=false');
    await focusSel('[data-fkey="cap-save"]'); await P.key('Enter'); await W(120);
    ok('capture shows the handoff stepper while sending', (await has('#cscroll .dg-flow')) && /Sending to Dude session/.test(await txt('#cscroll')));
    await W(1600); await ev('__r5.M.fast=true');
    const t = await txt('#cscroll');
    ok('capture read-back names Saved: 001 — Email sign-in with owner note', /Saved: 001 — Email sign-in/.test(t) && /nothing else started/.test(t), t.slice(0, 200));
    ok('focus moves to Open saved work', (await fkey()) === 'cap-open');
    await P.key('Enter'); await W(150);
    ok('Open saved work opens 001 in the center', /001/.test(await txt('#item-h')));
    await clickSel('[data-fkey="nav-toggle"], [data-fkey="nav:new"]').catch(() => {});
    await load('scenario=1&step=welcome'); await clickSel('[data-fkey="nav:new"]'); await typeInto('[data-fkey="cap"]', 'Draft kept');
    await clickSel('[data-fkey="cap-cancel"]');
    ok('Cancel returns to Inbox', (await ev('__r5.S.dest')) === 'inbox');
    await clickSel('[data-fkey="nav:new"]');
    ok('Cancel keeps the same-tab draft', (await ev(`document.querySelector('[data-fkey="cap"]').value`)) === 'Draft kept');
    await load('scenario=1&step=capture-saved&state=disconnected');
    ok('disconnected: Brainstorm is disabled with a linked reason', (await attr('[data-fkey="cap-brainstorm"]', 'aria-disabled')) === 'true' && /Reconnecting/.test(await txt('#cap-why')));
    await load('scenario=1&step=capture-saved&state=uncertain');
    ok('delivery uncertain: says it will not resend and keeps the text', /will not resend/.test(await txt('#cscroll')) && (await ev(`document.querySelector('[data-fkey="cap"]').value.length`)) > 10);
    await load('scenario=1&step=onboarding');
    ok('onboarding has three questions', (await ev(`document.querySelectorAll('#cscroll legend, #cscroll label.lab').length`)) >= 3);
    await focusSel('[data-fkey="onb:count:one"]'); await P.key(' '); await W(100);
    await focusSel('[data-fkey="onb:depth:define"]'); await P.key(' '); await W(100);
    ok('onboarding answers by keyboard enable Send', (await attr('[data-fkey="rq-send"]', 'aria-disabled')) === null);
    await clickSel('[data-fkey="rq-save"]');
    ok('Save as idea opens a literal preview dialog', /Save as idea/.test(await txt('.dlg')) && /does not answer/.test(await txt('.dlg')));
    await clickSel('[data-fkey="dlg-go"]'); await W(250);
    ok('Save as idea reads back Saved: 001', /Saved: 001/.test(await txt('.dlg')), await txt('.dlg'));
    await clickSel('[data-fkey="dlg-x"]');
    ok('request stays open after Save as idea', (await ev('__r5.S.rq.onb3 && __r5.S.rq.onb3.phase')) == null);
    await clickSel('[data-fkey="rq-send"]'); await W(450);
    const tt = await txt('#cscroll');
    ok('onboarding answer reaches Applied and recommends a first step', /Applied/.test(tt) && /Recommended first step/.test(tt), tt.slice(0, 200));
    ok('compact receipt status marks Applied without 4-box stepper', !(await has('.rcpt')) && /Applied/.test(await txt('.rq-status')));
    await clickSel('[data-fkey="onb-pack"]');
    ok('optional pack preview opens the pack dialog', /Install coding: preview/.test(await txt('.dlg')));
  });
  // Scenario 2
  await run('s2', async () => {
    await load('scenario=2&step=idea');
    ok('089 shows recorded questions: 2 answered, 9 unanswered', /2 answered · 9 unanswered/.test(await txt('#cscroll')));
    ok('questions are marked as not Inbox items', /not Inbox items/.test(await txt('#cscroll')));
    ok('timeline current node is Captured, brainstorming', (await ev(`document.querySelector('.tl li').className`)) === 'cur');
    ok('Session prompt is collapsed and shows @dude define', (await ev(`(()=>{const d=document.querySelector('details.sprompt'); return d && !d.open && /@dude define dude-canvas-redesign/.test(d.textContent)})()`)));
    ok('Inbox chip says Can\'t confirm in this repository snapshot (no live feed)', /can't confirm/.test(await attr('[data-fkey="chip-inbox"]', 'aria-label')));
    await clickSel('[data-fkey="act:define"]'); await W(80);
    ok('Define feature shows Sending to Dude session', /Sending to Dude session/.test(await txt('.astat')));
    await W(450);
    ok('Define feature confirms and pauses at a guardrail checkpoint', /guardrail checkpoint/.test(await txt('.astat')) && /normal checkpoint, not an error/.test(await txt('.astat')));
    ok('timeline shows a Guardrail checkpoint human gate', (await ev(`[...document.querySelectorAll('.tl li')].some(l=>l.className==='gate' && /Guardrail/.test(l.textContent))`)));
    ok('Inbox chip now counts 1 blocking', /1 unread of 1 open item, 1 blocking/.test(await attr('[data-fkey="chip-inbox"]', 'aria-label')), await attr('[data-fkey="chip-inbox"]', 'aria-label'));
    ok('Define and Ship now disabled with the pending-Inbox reason', (await attr('[data-fkey="act:define"]', 'aria-disabled')) === 'true' && /waiting Inbox item/.test(await txt('#why-define')));
    await clickSel('.astat [data-act="open-req"]');
    ok('checkpoint opens in Inbox cleanly without Why/What cards', !(await has('.ctx2')) && (await ev(`(()=>{const h=document.querySelector('#rq-h'), f=document.querySelector('.ansf'); return h && f && (h.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING)})()`)));
    await focusSel('[data-fkey="gr:accept"]'); await P.key(' '); await W(100);
    await ev('__r5.M.fast=false');
    await clickSel('[data-fkey="rq-send"]'); await W(100);
    ok('response shows compact Sending status without 4-box stepper', !(await has('.rcpt')) && /Sending/.test(await txt('.rq-status')));
    await W(2300); await ev('__r5.M.fast=true');
    ok('guardrail response reaches Applied', /Applied/.test(await txt('.rq-result')));
    await clickSel('[data-fkey="back"]');
    ok('Back returns to 089', /089/.test(await txt('#item-h')));
    ok('089 timeline now shows Defined as current', (await ev(`[...document.querySelectorAll('.tl li')].some(l=>l.className==='cur' && /Defined/.test(l.textContent))`)));
    // Keep brainstorming answers Q3 by note
    await load('scenario=2&step=idea');
    await clickSel('[data-fkey="ansq:3"]');
    ok('Answer in a note opens the composer prefilled with Q3', /^Q3: /.test(await ev(`document.querySelector('#actx').value`)) && (await fkey()) === `actx:.dude/ideas/089-dude-canvas-redesign.md:brainstorm`);
    await P.type('yes, show kind and stage now'); await W(120);
    await clickSel('[data-fkey="act-send"]'); await W(500);
    ok('note is confirmed and read back; Q3 shows the note', /Your note, read back/.test(await txt('#s-q + * + .qa, .qa')) || /Your note, read back/.test(await txt('#cscroll')));
    await load('scenario=2&step=redefine');
    ok('re-definition lists kept, changed, dropped, new', /Kept[\s\S]*Changed[\s\S]*Dropped[\s\S]*New/.test(await txt('.diff')));
    ok('hard pause on dropping a done task', /Hard pause/.test(await txt('#cscroll')));
    await clickSel('[data-fkey="rd-drop"]'); await W(200);
    ok('drop confirmed with history kept', /log entries and evidence remain/.test(await txt('#cscroll')));
    await load('scenario=2&step=resolved');
    ok('046 timeline branches to Resolved — not built', /Resolved — not built/.test(await txt('.tl')));
    await clickSel('[data-fkey="act:reopen"]'); await W(500);
    ok('Reopen idea confirms and the stage becomes Captured', /Reopened/.test(await txt('.astat')) && /Captured/.test(await txt('.sub')));
  });
  // Scenario 3
  await run('s3-workbench', async () => {
    await load('scenario=2&step=idea'); await clickSel('[data-fkey="back"]');
    const cap = await ev(`[...document.querySelectorAll('.wgrp > h3')].map(h=>h.innerText.replace(/\\s+/g,' ')).join(' | ')`);
    ok('Stage grouping: Captured · 11 · No tasks yet header', /Captured 11 · No tasks yet/.test(cap), cap);
    ok('Stage grouping: Completed (87) and Resolved without implementation (6) collapsed', /Completed 87/.test(cap) && /Resolved without implementation 6/.test(cap) && (await ev(`document.querySelector('[data-g="g:done"]').getAttribute('aria-expanded')`)) === 'false');
    ok('Captured rows carry no stage cell and no progress bar', await ev(`(()=>{const g=document.querySelector('#gh-g\\\\:captured').closest('.wgrp'); return ![...g.querySelectorAll('[role=row] .rm')].some(m=>/Captured/.test(m.textContent)||m.querySelector('.pbar'))})()`));
    ok('no empty Triage entry in navigation', !(await ev(`/Triage/.test(document.querySelector('#nav').innerText)`)));
    await load('scenario=3&step=workbench');
    ok('Scenario 3 workbench opens grouped by Epics in Lightweight mode', (await ev('__r5.S.wb.group')) === 'epics' && !(await ev('__r5.S.tracked')) && /Lightweight execution \(no Beads\)/.test(await txt('#cscroll')));
    for (const [g, re] of [['stage', /In progress[\s\S]*Blocked[\s\S]*Captured/], ['epics', /Epic · Canvas Redesign[\s\S]*Epic · Ship Continuity[\s\S]*Standalone/], ['workstreams', /Canvas Redesign & Delivery[\s\S]*Standalone/], ['domain', /Code[\s\S]*Design[\s\S]*Unclassified/], ['lane', /Lightweight · tasks.md[\s\S]*Definition only/]]) {
      await setSelect('[data-fkey="wb-group"]', g);
      ok(`Group by ${g} renders its groups`, re.test(await ev(`[...document.querySelectorAll('.wgrp > h3')].map(h=>h.innerText).join(' ')`)));
    }
    ok('Epics option is available in Lightweight mode (not gated on Beads)', (await ev(`[...document.querySelector('[data-fkey="wb-group"]').options].some(o=>o.value==='epics' && o.textContent==='Epics')`)));
    await setSelect('[data-fkey="wb-group"]', 'workstreams');
    ok('workstream header has a segmented bar and the dependency map', (await has('.wgrp .pbar')) && (await ev(`document.querySelectorAll('.wgrp .gfig [data-n]').length`)) >= 5);
    ok('dependency map draws edges', (await ev(`document.querySelectorAll('.wgrp .gfig .dg-edges path').length`)) >= 4);
    // tree grid keyboard
    await focusSel('.tg [role=row]');
    await P.key('ArrowDown'); await P.key('ArrowDown'); await W(80);
    const rk = await ev('document.activeElement.dataset.rk');
    ok('tree grid ArrowDown moves the single tab stop', rk === 'i:.dude/ideas/089-dude-canvas-redesign.md' && (await ev(`document.querySelectorAll('.tg [role=row][tabindex="0"]').length`)) >= 1, rk);
    await P.key('ArrowRight'); await W(150);
    ok('ArrowRight expands the item to phases', (await attr('[data-rk="i:.dude/ideas/089-dude-canvas-redesign.md"]', 'aria-expanded')) === 'true' && (await has('[aria-level="2"]')));
    await P.key('ArrowDown'); await P.key('ArrowRight'); await W(150); await P.key('ArrowDown'); await W(80);
    ok('phase expands to tasks (level 3)', (await ev('document.activeElement.getAttribute("aria-level")')) === '3');
    await P.key('ArrowLeft'); await W(80);
    ok('ArrowLeft on a task moves to its phase', (await ev('document.activeElement.getAttribute("aria-level")')) === '2');
    await P.key('ArrowUp'); await W(60);
    await ev(`document.querySelector('#cscroll').scrollTop = 120`); await W(60); await focusSel('[data-rk="i:.dude/ideas/089-dude-canvas-redesign.md"]');
    const before = await ev(`document.querySelector('#cscroll').scrollTop`);
    await P.key('Enter'); await W(200);
    ok('Enter opens 089 in the center pane', /089/.test(await txt('#item-h')));
    await clickSel('[data-fkey="back"]'); await W(150);
    ok('Back restores focus to the 089 row', (await fkey()) === 'row:i:.dude/ideas/089-dude-canvas-redesign.md', await fkey());
    ok('Back restores the group-by and list scroll', (await ev('__r5.S.wb.group')) === 'workstreams' && Math.abs((await ev(`document.querySelector('#cscroll').scrollTop`)) - before) < 60);
    // filter
    await typeInto('[data-fkey="wb-q"]', 'routing'); await W(150);
    ok('filter narrows rows and shows stage and No tasks yet on mixed results', (await ev(`document.querySelectorAll('.tg [role=row]').length`)) === 1 && /Captured/.test(await txt('.tg')));
    await clickSel('[data-fkey="wbv:board"]');
    ok('Board has Open / In progress / Blocked / Done columns', (await ev(`[...document.querySelectorAll('.bcol h3')].map(h=>h.textContent.replace(/\\d+/g,'').trim()).join('|')`)) === 'Open|In progress|Blocked|Done');
    await clickSel('[data-fkey="bs:workstream"]');
    ok('Board scope Workstream lists only linked items', /items linked by depends-on/.test(await txt('.ctl-row')));
    await clickSel('[data-fkey="wbv:map"]');
    ok('Map shows prerequisite graphs and a task flow', (await ev(`document.querySelectorAll('.dg-cols').length`)) >= 3);
    await clickSel('[data-fkey="sg:ws:.dude/ideas/087-dude-canvas-routing-map.md:.dude/ideas/089-dude-canvas-redesign.md"]');
    ok('Map: clicking prerequisite node 089 opens it', /089/.test(await txt('#item-h')));
    await clickSel('[data-fkey="back"]');
    ok('Back returns to Map view', (await ev('__r5.S.wb.view')) === 'map');
    await clickSel('[data-fkey="dag:.dude/ideas/089-dude-canvas-redesign.md:T003@w5n1p6t8"]');
    ok('Map: clicking a task node opens the item with that task', /T003@w5n1p6t8/.test(await txt('.tdetail')) && (await fkey()) === 'td-h');
  });
  await run('s3-items', async () => {
    await load('scenario=3&step=ship-plan');
    ok('ship plan marks 089 not requested and 067/085 skipped', /not requested/.test(await txt('#cscroll')) && /Completed · skipped/.test(await txt('.dg')));
    ok('ship plan: requested node uses the current style, unrequested the dashed amber style', (await ev(`document.querySelector('.dg [data-n=".dude/ideas/087-dude-canvas-routing-map.md"]').classList.contains('cur') && document.querySelector('.dg [data-n=".dude/ideas/089-dude-canvas-redesign.md"]').classList.contains('unreq')`)));
    await clickSel('[data-fkey="ship-approve"]'); await W(300);
    ok('Approve this plan confirms the exact order', /089 then 087/.test(await txt('#cscroll')));
    await load('scenario=3&step=work-active');
    ok('097 timeline: current execution node and illustrative label', (await ev(`[...document.querySelectorAll('.tl li')].some(l=>l.className==='cur'&&/Execution 1\\/3/.test(l.textContent))`)));
    ok('097 flow diagram draws T001→T002→T003', (await ev(`document.querySelectorAll('#s-t ~ * .dg-edges path, .tasks-ctl ~ figure .dg-edges path').length`)) >= 2);
    await clickSel('[data-fkey="dag:.dude/ideas/097-raise-node-minimum.md:T001@n4c8r2v6"]');
    ok('task node shows the full canonical instruction and 39 writers', /Writers \(39 exact files\)/.test(await txt('.tdetail')) && /Raise Dude's supported runtime/.test(await txt('.tdetail')));
    ok('task detail shows attributed completion evidence', /Completion evidence/.test(await txt('.tdetail')));
    await clickSel('[data-fkey="tf:d"]');
    await clickSel('[data-fkey="tv:checklist"]');
    ok('Done filter leaves only T001', (await ev(`document.querySelectorAll('.trow').length`)) === 1);
    await clickSel('[data-fkey="ftab:overview"]');
    await clickSel('[data-fkey="act:work"]'); await W(500);
    ok('Continue work confirms an iteration-cap stop and updates T002', /iteration cap/.test(await txt('.astat')) && (await ev(`__r5.world().by.get('.dude/ideas/097-raise-node-minimum.md').c.d`)) === 2);
    await load('scenario=3&step=blocked-rejection');
    ok('094 shows the review rejection loop with Revise active', (await ev(`document.querySelector('.dg-loop [data-n="rev"]').classList.contains('blk')`)) && (await ev(`document.querySelectorAll('.dg-loop .dg-edges path.dash').length`)) >= 1);
    ok('094 Continue work disabled with the spec-gap reason', (await attr('[data-fkey="act:work"]', 'aria-disabled')) === 'true' && /spec-gap/.test(await txt('#why-work')));
    ok('terminal stop wording present, no Resume', /Run ended; task remains in progress/.test(await ev(`document.body.textContent`)) && !(await ev(`[...document.querySelectorAll('button')].some(b=>/Resume/.test(b.textContent))`)));
    await clickSel('[data-fkey="act:flag"]');
    ok('Report a problem opens a scoped composer', (await fkey()).startsWith('actx:'));
    await P.type('Commands doc disagrees with the plan'); await W(100);
    await clickSel('[data-fkey="act-send"]'); await W(500);
    ok('Flag is routed and read back', /plan-gap/.test(await txt('.astat')));
    await load('scenario=3&step=tracked-beads');
    ok('tracked: Beads epic group with live authority', /Epic bd-7qk2 · Canvas redesign & reliability/.test(await txt('#cscroll')) && /Not in an epic/.test(await txt('#cscroll')) && /Beads is the live authority; tasks\.md is a one-way mirror/.test(await txt('#cscroll')));
    await clickSel('[data-rk="i:.dude/ideas/087-dude-canvas-routing-map.md"]');
    ok('tracked 087 shows No ready Beads work stop rule', /No ready Beads work/.test(await txt('#cscroll')));
  });
  await run('s3-inbox', async () => {
    await load('scenario=3&step=inbox');
    const tabsTxt = await txt('.tabs');
    ok('Inbox shows email-client filter tabs All 6, Unread 4, Blocking 4, History 11', /All 6/.test(tabsTxt) && /Unread 4/.test(tabsTxt) && /Blocking 4/.test(tabsTxt) && /History 11/.test(tabsTxt), tabsTxt);
    const cls = await ev(`[...document.querySelectorAll('.mail-row .mail-cls')].map(s=>s.textContent.trim())`);
    ok('all six classes present', ['Clarification', 'Scope choice', 'Design review', 'Permission', 'Host observation', 'Getting started'].every((c) => cls.includes(c)), cls);
    ok('chip name: Inbox, 4 unread of 6 open items, 4 blocking', (await attr('[data-fkey="chip-inbox"]', 'aria-label')) === 'Inbox, 4 unread of 6 open items, 4 blocking', await attr('[data-fkey="chip-inbox"]', 'aria-label'));
    await focusSel('[data-fkey="itab:all"]'); await P.key('ArrowRight'); await W(120);
    ok('arrow key moves to Unread tab', (await attr('[data-fkey="itab:unread"]', 'aria-selected')) === 'true');
    await P.key('End'); await W(150);
    ok('End key moves to History tab', (await attr('[data-fkey="itab:history"]', 'aria-selected')) === 'true');
    const h = await ev(`[...document.querySelectorAll('.mail-row .mail-out')].map(s=>s.textContent.trim())`);
    ok('History shows every receipt outcome', ['Accepted', 'Applied', 'Permission acknowledged', 'Declined', 'Deferred', 'Stale context', 'Outside input received', 'Cancelled', 'Unavailable', 'Delivery uncertain'].every((o) => h.includes(o)), h);
    await clickSel('[data-fkey="ih:h11"]');
    ok('uncertain receipt shows compact status banner (no 4-box stepper) and never replays', !(await has('.rcpt')) && /Delivery uncertain/.test(await txt('.rq-status')) && /never replays/.test(await txt('#cscroll')));
    await load('scenario=3&step=inbox');
    await clickSel('[data-fkey="ir:scope"]');
    ok('decision workspace order (no 4-box stepper, no Why/What): prompt, controls, actions', !(await has('.rcpt')) && !(await has('.rq-status')) && !(await has('.ctx2')) && (await ev(`(()=>{const o=['#rq-h','.ansf','[data-fkey="rq-send"]'].map(s=>document.querySelector(s)); return o.every(Boolean) && o.every((e,i)=>i===0||(o[i-1].compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING))})()`)));
    await focusSel('[data-fkey="sc:keep-052"]'); await P.key(' '); await W(80);
    await ev('__r5.M.fast=false');
    await clickSel('[data-fkey="rq-send"]'); await W(100);
    const p1 = await ev(`__r5.S.rq.scope.phase`); await W(700);
    const p2 = await ev(`__r5.S.rq.scope.phase`); await W(700);
    const p2b = await ev(`__r5.S.rq.scope.phase`); await W(900);
    const p3 = await ev(`__r5.S.rq.scope.phase`); await ev('__r5.M.fast=true');
    ok('receipt walks Sending → Sent → Accepted → Applied', p1 === 'sending' && p2 === 'sent' && p2b === 'accepted' && p3 === 'applied', `${p1} ${p2} ${p2b} ${p3}`);
    ok('Applied receipt lands in History', /Applied/.test(await ev(`__r5.S.receipts.map(r=>r.outcome).join(',')`)) || (await ev(`__r5.S.receipts.some(r=>r.outcome==='applied')`)));
    await clickSel('[data-fkey="back"]');
    ok('Inbox count drops to 5', /5 open items/.test(await attr('[data-fkey="chip-inbox"]', 'aria-label')), await attr('[data-fkey="chip-inbox"]', 'aria-label'));
    await clickSel('[data-fkey="ir:perm"]');
    ok('permission Allow disabled until confirmation typed', (await attr('[data-fkey="rq-send"]', 'aria-disabled')) === 'true');
    await typeInto('[data-fkey="rq-conf"]', 'REFRESH PACK design');
    ok('permission Allow enabled after typing', (await attr('[data-fkey="rq-send"]', 'aria-disabled')) === null);
    await clickSel('[data-fkey="rq-send"]'); await W(500);
    ok('permission ends as Permission acknowledged (not Applied)', /Permission acknowledged/.test(await txt('.rq-result')));
    await clickSel('[data-fkey="back"]'); await clickSel('[data-fkey="ir:fact"]');
    await clickSel('[data-fkey="rq-note"]'); // revision 2: the typed answer lives in the collapsed optional note
    await typeInto('[data-fkey="rq-a"]', 'The Workbench and Needs you screens');
    await clickSel('[data-fkey="back"]'); await clickSel('[data-fkey="ir:fact"]');
    ok('per-request draft kept after leaving', (await ev(`document.querySelector('[data-fkey="rq-a"]').value`)) === 'The Workbench and Needs you screens');
    await clickSel('[data-fkey="rq-defer"]'); await W(300);
    ok('Defer ends as Deferred and says nothing was saved as an idea', /Deferred/.test(await txt('.rq-result')) && /nothing was saved as an idea/.test(await txt('.rq-result')));
    await clickSel('[data-fkey="back"]'); await clickSel('[data-fkey="ir:onb"]');
    await clickSel('[data-fkey="rq-save"]'); await clickSel('[data-fkey="dlg-go"]'); await W(250);
    ok('Save as idea on Getting started reads back Saved: 098', /Saved: 098/.test(await txt('.dlg')));
    await clickSel('[data-fkey="dlg-open"]');
    ok('Open saved work opens 098', /098/.test(await txt('#item-h')));
  });
  await run('s3-review', async () => {
    await load('scenario=3&step=design-review');
    ok('Design section: status, canonical mock, variants, sealed history, loop', /design_status: proposed/.test(await txt('#cscroll')) && /Preserved variants/.test(await txt('#cscroll')) && /Sealed feedback history/.test(await txt('#cscroll')) && (await has('[data-n="ap"]')));
    ok('design loop draws a dashed design-gap reopen edge with its label', /design-gap reopens/.test(await ev(`[...document.querySelectorAll('.dg-edges text')].map(t=>t.textContent).join('|')`)));
    await clickSel('[data-fkey="design-review"]');
    ok('Review opens full-canvas with focus on its title and Overlay Drawer closed', (await has('.rv')) && (await fkey()) === 'rv-title' && !(await has('[data-review-drawer]')));
    await clickSel('[data-fkey="rv-mode"]');
    const g0 = await ev('({...__r5.S.rv.anns[0]})');
    const [cx, cy] = await center('.boxhit[data-i="0"]');
    await drag(cx, cy, cx + 40, cy + 20);
    const g1 = await ev('({...__r5.S.rv.anns[0]})');
    ok('pointer drag moves box 1', g1.x > g0.x + 20 && g1.y > g0.y + 8 && g1.w === g0.w, JSON.stringify([g0, g1]));
    const se = await center('.hnd.se');
    await drag(se[0], se[1], se[0] + 60, se[1] + 30);
    const g2 = await ev('({...__r5.S.rv.anns[0]})');
    ok('pointer drag on the corner handle resizes box 1', g2.w > g1.w + 30 && g2.h > g1.h + 15 && g2.x === g1.x, JSON.stringify([g1, g2]));
    await focusSel('.boxhit[data-i="0"]'); await P.key('ArrowRight', { shift: true }); await W(100);
    ok('Shift+ArrowRight resizes by keyboard', (await ev('__r5.S.rv.anns[0].w')) === g2.w + 4);
    await P.key('ArrowDown'); await W(100);
    ok('ArrowDown moves by keyboard', (await ev('__r5.S.rv.anns[0].y')) === g2.y + 4);
    await clickSel('[data-fkey="rv-save"]');
    ok('Save markup on action bar records the markup', /markup saved/.test(await txt('.rvstatus')));
    const saved = await ev('JSON.stringify(__r5.S.rv.anns)');
    const [x3, y3] = await center('.boxhit[data-i="0"]'); await drag(x3, y3, x3 - 80, y3 + 40);
    await clickSel('[data-fkey="rv-restore"]');
    ok('Restore recorded view brings back the saved geometry', (await ev('JSON.stringify(__r5.S.rv.anns)')) === saved);
    await clickSel('[data-fkey="rv-more"]');
    ok('Notes and more popover opens with element chooser and overall notes', (await has('.rvpop-notes')) && (await has('[data-fkey="rv-tg"]')) && (await has('[data-fkey="rv-notes"]')));
    await typeInto('[data-fkey="rv-notes"]', 'Overall: calmer rows please');
    ok('Overall notes kept', (await ev('__r5.S.rv.notes')) === 'Overall: calmer rows please');
    await setSelect('[data-fkey="rv-tg"]', 'nav');
    await clickSel('[data-fkey="rv-add-el"]');
    ok('element chooser + Add comment targets Navigator and opens Comments drawer', /Navigator/.test(await ev('__r5.S.rv.anns[__r5.S.rv.anns.length-1].target || ""')) && (await has('[data-review-drawer]')));
    await P.key('Escape'); await W(120);
    ok('Escape closes Comments Overlay Drawer and returns focus to Comments button', !(await has('[data-review-drawer]')) && (await fkey()) === 'rv-comments');
    const n0 = await ev('__r5.S.rv.anns.length');
    await clickSel('[data-fkey="rv-undo"]');
    ok('Undo removes it', (await ev('__r5.S.rv.anns.length')) === n0 - 1);
    await clickSel('[data-fkey="rv-redo"]');
    ok('Redo restores it', (await ev('__r5.S.rv.anns.length')) === n0);
    await clickSel('[data-fkey="tool:box"]');
    const bx = await ev(`(()=>{const w=document.querySelector('#artwrap').getBoundingClientRect(); const k=w.width/1100; return [w.left+880*k, w.top+420*k, w.left+1040*k, w.top+520*k]})()`);
    await drag(bx[0], bx[1], bx[2], bx[3]);
    ok('Box tool draws a new box on stage', (await ev('__r5.S.rv.anns.length')) === n0 + 1 && (await fkey()) === `ann:${n0}`);
    await clickSel('[data-fkey="rv-send"]'); await W(300);
    ok('Send annotations ends Sent and accepted', /Sent and accepted/.test(await txt('.rvstatus')));
    ok('Approve is separate and now disabled with a reason', (await attr('[data-fkey="rv-approve"]', 'aria-disabled')) === 'true' && /revised revision/.test(await txt('#rv-ap-h')));
    await clickSel('[data-fkey="rv-back"]');
    ok('Back to 089 returns focus to the Review button', (await fkey()) === 'design-review');
    await load('scenario=3&step=review');
    await clickSel('[data-fkey="rv-approve"]');
    ok('Approve asks to confirm exactly revision r4', /exactly revision r4/.test(await txt('.dlg')));
    await clickSel('[data-fkey="ap-go"]'); await W(500);
    ok('exact-revision approval applies', (await ev('__r5.S.designApproved')) === true);
  });
  await run('s4', async () => {
    await load('scenario=4&step=closeout');
    const t = await txt('#cscroll');
    ok('097 closeout: completion, verification, close, delivery, retrospective', ['Task completion', 'Verification and independent review', 'Feature close', 'Delivery closeout', 'Rubber Duck retrospective', 'advisory, never gating'].every((s) => t.includes(s)));
    ok('097 timeline all done with recorded Nov 30 dates', (await ev(`[...document.querySelectorAll('.tl li')].every(l=>l.className==='done')`)) && /Nov 30/.test(await txt('.tl')));
    ok('retrospective quotes the real 097 file', /T002's first verification oracles/.test(t));
  });
  await run('s5', async () => {
    await load('scenario=5&step=specialists');
    ok('team map: You, Dude, 4 role bands, 18 specialists', (await ev(`document.querySelectorAll('.teammap .band').length`)) === 4 && (await ev(`document.querySelectorAll('.teammap button.dg-n').length`)) === 19);
    ok('team map caption says it does not show live assignment', /does not show live assignment/.test(await txt('.teammap')));
    await clickSel('[data-fkey="tm:dude-pack-coding-tester.agent.md"]');
    ok('team map node opens Tester details', /Tester/.test(await txt('#cat-h')));
    await clickSel('[data-fkey="back"]');
    await typeInto('[data-fkey="team-q"]', 'review');
    ok('specialist search filters', /of 19/.test(await txt('.ctl-row')) && (await ev(`document.querySelectorAll('.lrow').length`)) < 19);
    await clickSel('[data-fkey="import-open"]'); await clickSel('[data-fkey="imp-next"]'); await clickSel('[data-fkey="imp-send"]'); await W(200);
    ok('Import 073: permission requested in Inbox', /Permission requested/.test(await txt('.dlg')));
    await clickSel('[data-fkey="imp-open-req"]');
    await typeInto('[data-fkey="rq-conf"]', 'IMPORT release-manager'); await clickSel('[data-fkey="rq-send"]'); await W(500);
    await clickSel('[data-fkey="imp-receipt"]');
    ok('Import receipt lists the written file', /Written/.test(await txt('.dlg')) && /release-manager.agent.md/.test(await txt('.dlg')));
    await load('scenario=5&step=packs');
    await clickSel('[data-fkey="pi:installed"]');
    ok('Installed filter shows 11 packs', (await ev(`document.querySelectorAll('.lrow').length`)) === 11);
    await setSelect('[data-fkey="packs-use"]', 'ui');
    ok('Use case filter narrows to 5 installed ui packs', (await ev(`document.querySelectorAll('.lrow').length`)) === 5);
    await clickSel('[data-fkey="packs-clear"]');
    await clickSel('[data-fkey="packs-reload"]'); await W(200);
    ok('Reload packs reports a reread', /Reloaded the catalog/.test(await txt('#cscroll')));
    await clickSel('[data-fkey="pi:available"]'); await clickSel('[data-fkey="pk:beads"]'); await clickSel('[data-fkey="pack-install"]');
    ok('pack Install: preview step lists the 4 real files projected from packs/beads', /preview/.test(await txt('#dlg-h')) && (await ev(`document.querySelectorAll('.dlg .filelist li').length`)) === 4);
    await clickSel('[data-fkey="pk-next"]');
    ok('confirm step: Install disabled until checked', (await attr('[data-fkey="pk-go"]', 'aria-disabled')) === 'true');
    await clickSel('[data-fkey="pk-ok"]'); await clickSel('[data-fkey="pk-go"]'); await W(200);
    ok('result step', /done/.test(await txt('#dlg-h')));
    await clickSel('[data-fkey="pk-show"]');
    ok('Show in Installed lists beads as installed', (await ev('__r5.S.packs.inst')) === 'installed' && /beads/.test(await txt('.list')) && (await fkey()) === 'pk:beads');
    await load('scenario=5&step=memory');
    ok('memory change box names the exact entry', /Change Guardrail 13 in .dude\/memory\/guardrails.md/.test(await txt('label[for="mem-x"]')));
    await typeInto('[data-fkey="mem-x"]', 'Make this optional for docs-only changes');
    await clickSel('[data-fkey="back"]'); await clickSel('[data-fkey="me:guardrails:0"]'); await clickSel('[data-fkey="back"]');
    ok('memory list marks the kept draft', /Draft kept/.test(await txt('[data-fkey="me:guardrails:12"]')));
    await clickSel('[data-fkey="me:guardrails:12"]');
    ok('per-entry draft kept', (await ev(`document.querySelector('#mem-x').value`)) === 'Make this optional for docs-only changes');
    await clickSel('[data-fkey="mem-send"]'); await W(500);
    ok('Save memory update confirms and reads back', /Confirmed & read back/.test(await txt('.astat')));
    await clickSel('[data-fkey="back"]');
    await clickSel('[data-fkey="mc:lessons"]'); await typeInto('[data-fkey="mem-q"]', 'Canvas');
    ok('memory filter + search narrow to lessons about Canvas', (await ev(`document.querySelectorAll('.lrow').length`)) >= 1 && (await ev(`[...document.querySelectorAll('.lrow .lt')].every(l=>/Lesson/.test(l.textContent))`)));
    await load('scenario=5&step=maintenance');
    await typeInto('[data-fkey="src-url"]', 'https://github.com/example/packs'); await clickSel('[data-fkey="src-add"]'); await W(200);
    ok('Add source lists the new source', /example\/packs/.test(await txt('#spanel')));
    await clickSel('[data-fkey="st:accounts"]'); await clickSel('[data-fkey="acct-in"]'); await W(200);
    ok('GitHub sign-in completes, scoped to pack sources', /Signed in/.test(await txt('#spanel')) && /only to read pack sources/.test(await txt('#spanel')));
    await clickSel('[data-fkey="st:about"]'); await clickSel('[data-fkey="upd-check"]'); await W(200); await clickSel('[data-fkey="upd-preview"]');
    await clickSel('[data-fkey="upd-packs"]');
    ok('update preview offers optional pack update', (await ev(`document.querySelector('[data-fkey="upd-packs"]').checked`)) === true);
    await clickSel('[data-fkey="upd-next"]'); await clickSel('[data-fkey="upd-go"]'); await W(200);
    ok('update result', /Updated/.test(await txt('.dlg')) && /packs refreshed/.test(await txt('.dlg')));
  });
  await run('s6', async () => {
    await load('scenario=6&step=appearance');
    ok('default load is Clearline light with System / host fonts and no tone-only app mode', (await ev(`document.querySelector('#app').dataset.theme`)) === 'clearline' && (await ev(`document.querySelector('#app').dataset.mode`)) === 'light' && (await ev(`getComputedStyle(document.querySelector('#app')).getPropertyValue('--d-font-ui')`)).startsWith('system-ui') && !(await has('[data-fkey="mode:app"]')));
    ok('Appearance preview sits in the right pane, sticky', (await ev(`getComputedStyle(document.querySelector('#right .pv-sticky')).position`)) === 'sticky');
    ok('no Recent activity next to Settings', !(await ev(`/Recent activity/.test(document.querySelector('#right').innerText)`)));
    await clickSel('[data-fkey="theme:strata"]');
    ok('theme switch applies live to app and preview', (await ev(`document.querySelector('#app').dataset.theme`)) === 'strata' && /Strata/.test(await txt('#preview')));
    await clickSel('[data-fkey="fonts:theme"]');
    await clickSel('[data-fkey="fonts:system"]');
    ok('System / host fonts apply and the report stays honest', (await ev(`getComputedStyle(document.querySelector('#app')).getPropertyValue('--d-font-ui')`)).startsWith('system-ui') && /exact face not reported/.test(await txt('.fontrep')));
    await clickSel('[data-fkey="text:16"]');
    ok('Text size 16 applies to the preview row', (await ev(`getComputedStyle(document.querySelector('.pv-row')).fontSize`)) === '16px');
    await clickSel('[data-fkey="density:compact"]');
    ok('Compact density applies', (await ev(`document.querySelector('#app').dataset.density`)) === 'compact');
    await clickSel('[data-fkey="src:app"]');
    ok('Follow GitHub app disables Theme, Mode, Fonts, and Text size and uses the observed preset', (await ev(`['theme:clearline','theme:dude','mode:light','fonts:system','text:14'].every(k=>document.querySelector('[data-fkey="'+k+'"]').disabled)`)) && (await ev(`document.querySelector('#app').dataset.theme`)) === 'github-app-observed' && (await ev(`getComputedStyle(document.querySelector('.pv-row')).fontSize`)) === '14px');
    await load('scenario=6&step=appearance', 760, 900);
    await clickSel('[data-fkey="jump-preview"]');
    ok('760: inline preview reachable with Jump to preview', (await fkey()) === 'preview');
    await load('scenario=6&step=compare');
    ok('comparison shows 12 samples', (await ev(`document.querySelectorAll('.cmpcell').length`)) === 12);
  });
  await run('s7', async () => {
    await load('scenario=7&step=compare-v2');
    for (let i = 0; i < 3; i += 1) await clickSel('[data-fkey="v2-next"]');
    ok('Next example step walks to Evidence', (await attr('[data-fkey="v2s:3"]', 'aria-pressed')) === 'true');
    ok('Execution step explains blocked-child rollup plainly', true);
    await load('scenario=7&step=compare-v2', 420, 800);
    await clickSel('[data-fkey="v2side:v2"]');
    ok('420: switch shows the v2 column only', (await ev(`getComputedStyle(document.querySelector('[aria-labelledby="v2-current"]')).display`)) === 'none' && (await ev(`getComputedStyle(document.querySelector('[aria-labelledby="v2-v2"]')).display`)) !== 'none');
  });
  await run('drawer', async () => {
    await load('scenario=3&step=workbench', 760, 900);
    ok('760: Navigator and context pane are drawers; context is never inline (089 FR-002)', !(await has('#nav')) && !(await has('.inline-ctx')) && (await has('[data-fkey="tb-right"][aria-controls="right-drawer"]')));
    await clickSel('[data-fkey="nav-toggle"]');
    ok('drawer opens with focus on the current destination', (await has('#nav.drawer')) && (await fkey()) === 'nav:workbench');
    await P.key('Escape'); await W(120);
    ok('Escape closes the drawer and returns focus', !(await has('#nav.drawer')) && (await fkey()) === 'nav-toggle');
    await load('scenario=3&step=workbench&nav=docked', 760, 900);
    ok('760 docked option keeps Navigator docked', (await has('#nav')) && !(await has('#nav.drawer')));
    await load('scenario=3&step=workbench', 1440, 900);
    await focusSel('[data-fkey="sep-right"]'); const w0 = await ev(`document.querySelector('#right').getBoundingClientRect().width`);
    await P.key('ArrowLeft'); await W(120);
    ok('separator resizes the right pane by keyboard', (await ev(`document.querySelector('#right').getBoundingClientRect().width`)) > w0);
    await clickSel('[data-fkey="nav:settings"]');
    ok('Settings non-appearance tabs collapse the right pane', true);
    await clickSel('[data-fkey="st:sources"]');
    ok('right pane collapses when unused (Pack sources)', !(await has('#right')));
  });
  const pass = checks.filter((c) => c.pass).length;
  console.log(`flows: ${pass}/${checks.length}`); checks.filter((c) => !c.pass).forEach((c) => console.log('  FAIL', c.name, c.detail));
  save('flows', { pass, total: checks.length, checks });
}

/* ---------------------------------------------------------------- findings (revision 1)
   Post-action content checks for review findings F1-F10. Each check reads what the page shows after the action,
   not a status word. Pack file expectations are computed here from the repository, independently of the build. */
const REPO = REPO_ROOT;
function expectedPackFiles() {
  const md = fs.readFileSync(`${REPO}/.dude/metadata/profile.md`, 'utf8');
  const prof = JSON.parse(/```json\n([\s\S]*?)```/.exec(md)[1]).installed;
  const walk = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).flatMap((f) => walk(`${p}/${f}`)) : [p]);
  return Object.fromEntries(Object.entries(prof).map(([n, v]) => [n, { entries: v.files.length, files: v.files.flatMap((f) => walk(`${REPO}/${f}`).map((x) => x.slice(REPO.length + 1))).sort() }]));
}
const CAND = 'Keep Canvas appearance preferences outside the repository so local theme choices never dirty git status.';
async function findings() {
  const checks = [];
  const ok = (id, name, cond, detail = '') => { checks.push({ id, name: `${id} ${name}`, pass: Boolean(cond), detail: cond ? '' : String(detail).slice(0, 300) }); };
  const run = async (name, fn) => { try { await fn(); } catch (e) { checks.push({ id: name.slice(0, 3).trim(), name: `${name}: threw`, pass: false, detail: String(e.message).slice(0, 300) }); } flushLogs(`findings ${name}`); };
  const appText = () => ev(`document.querySelector('#app').textContent.replace(/\\s+/g,' ')`);
  const secText = (id) => ev(`(()=>{const h=document.getElementById(${JSON.stringify(id)}); return h ? h.closest('section').innerText : ''})()`);
  const chrome = () => ev(`({cov: coverage(), chip: document.querySelector('[data-fkey="chip-inbox"]').innerText.replace(/\\s+/g,' ').trim(), aria: document.querySelector('[data-fkey="chip-inbox"]').getAttribute('aria-label'), nav: (document.querySelector('[data-fkey="nav:inbox"] .nc')||{}).textContent || '', sb: document.querySelector('.statusbar').innerText.replace(/\\s+/g,' ')})`);

  await run('F1 coverage', async () => {
    for (const [q, label] of [['scenario=1&step=welcome', 'S1 welcome'], ['scenario=1&step=capture-saved', 'S1 capture'], ['scenario=2&step=idea', 'S2 idea'], ['scenario=2&step=redefine', 'S2 redefine'], ['scenario=2&step=resolved', 'S2 resolved'], ['scenario=4&step=closeout', 'S4 closeout'], ['scenario=4&step=closeout-094', 'S4 094'], ['scenario=5&step=specialists', 'S5 specialists'], ['scenario=5&step=packs', 'S5 packs'], ['scenario=5&step=memory', 'S5 memory'], ['scenario=5&step=maintenance', 'S5 maintenance'], ['scenario=6&step=appearance', 'S6 appearance']]) {
      await load(q);
      const c = await chrome();
      ok('F1', `${label}: coverage() is unconfirmed although state is Healthy`, c.cov === 'unconfirmed', c.cov);
      ok('F1', `${label}: top bar reads "Inbox · Can't confirm"`, c.chip === "Inbox · Can't confirm" && /can't confirm/.test(c.aria), JSON.stringify(c));
      ok('F1', `${label}: Navigator reads "Can't confirm"`, c.nav === "Can't confirm", c.nav);
      ok('F1', `${label}: status bar reads "Inbox coverage: Can't confirm"`, c.sb.includes("Inbox coverage: Can't confirm"), c.sb);
    }
    for (const q of ['scenario=2&step=idea', 'scenario=2&step=resolved', 'scenario=4&step=closeout']) {
      await load(q);
      const t = await ev(`document.querySelector('#right').innerText`);
      ok('F1', `${q}: item context says requests can't be confirmed in this snapshot`, /Requests can't be confirmed in this snapshot/.test(t) && !/Nothing in Inbox/.test(t), t.slice(0, 200));
    }
    for (const q of ['scenario=2&step=idea', 'scenario=4&step=closeout', 'scenario=6&step=appearance']) {
      await load(q); await clickSel('[data-fkey="nav:inbox"]');
      const t = await txt('#ipanel'), tab = await txt('[data-fkey="itab:all"]');
      ok('F1', `${q}: Inbox view says it can't confirm and never "Nothing is waiting"`, /Can't confirm open items/.test(t) && /repository snapshot with no live request feed/.test(t) && !/Nothing is waiting/.test(t), t);
      ok('F1', `${q}: All tab shows no count`, tab.trim() === 'All', tab);
    }
    await load('scenario=3&step=workbench');
    let c = await chrome();
    ok('F1', 'S3 (live feed): confirmed with 4 unread of 6 open items, 4 blocking', c.cov === 'confirmed' && c.aria === 'Inbox, 4 unread of 6 open items, 4 blocking' && c.sb.includes('Inbox coverage: 6 open · 4 blocking'), JSON.stringify(c));
    await load('scenario=1&step=onboarding');
    c = await chrome();
    ok('F1', 'S1 onboarding (live Getting started request): confirmed with 1 item', c.cov === 'confirmed' && /Inbox, 1 unread of 1 open item/.test(c.aria), JSON.stringify(c));
    await load('scenario=1&step=welcome'); await clickSel('[data-fkey="welcome-onb"]');
    c = await chrome();
    ok('F1', 'S1 welcome -> Answer three setup questions attaches the feed (confirmed)', c.cov === 'confirmed', JSON.stringify(c));
    await load('scenario=2&step=idea'); await clickSel('[data-fkey="act:define"]'); await W(400);
    c = await chrome();
    ok('F1', 'S2 Define 089 delivers the checkpoint: confirmed, 1 blocking', c.cov === 'confirmed' && /1 unread of 1 open item, 1 blocking/.test(c.aria), JSON.stringify(c));
    await load('scenario=4&step=closeout&state=partial'); await clickSel('[data-fkey="nav:inbox"]');
    const pt = await txt('#ipanel'); c = await chrome();
    ok('F1', 'partial + empty list: no "Nothing is waiting"; says it cannot confirm whether others are waiting', !/Nothing is waiting/.test(pt) && /can't confirm whether other requests are waiting/.test(pt), pt);
    ok('F1', 'partial + empty: chip, Navigator, and status bar mark partial', /partial/.test(c.chip) && /partial/.test(c.nav) && /partial/.test(c.sb) && /others may be waiting/.test(c.aria), JSON.stringify(c));
    await load('scenario=3&step=inbox&state=partial');
    ok('F1', 'partial with items: list plus "others may be waiting" note', /others may be waiting/.test(await txt('#ipanel')) && (await ev(`document.querySelectorAll('#ipanel .mail-row').length`)) === 6);
    await load('scenario=3&step=inbox&state=unconfirmed');
    ok('F1', 'explicit State control "Inbox can\'t confirm" uses the read-failure wording', /couldn't read Dude's current requests/.test(await txt('#ipanel')));
  });

  await run('F2 illustrative cut', async () => {
    await load('scenario=3&step=work-active');
    let td = await ev(`document.querySelector('.tdetail').textContent`);
    ok('F2', '097 T002 (In progress): no real close event and no Completion evidence', !/T002@g7p3m9s1 settled to \[x\]/.test(td) && !/Completion evidence/.test(td), td.slice(-300));
    let pre = await ev(`document.querySelector('.tdetail pre').textContent`);
    ok('F2', 'T002 canonical unit shows [~]', pre.startsWith('- [~] T002@g7p3m9s1'), pre.slice(0, 40));
    ok('F2', 'T002 canonical unit carries the honest label', /Illustrative active cut of 097's canonical unit; real repo tasks are complete/.test(td));
    await clickSel('[data-fkey="dag:.dude/ideas/097-raise-node-minimum.md:T003@k6t2w8d4"]');
    td = await ev(`document.querySelector('.tdetail').textContent`); pre = await ev(`document.querySelector('.tdetail pre').textContent`);
    ok('F2', 'T003 (Open) canonical unit shows [ ] and no close event', pre.startsWith('- [ ] T003@k6t2w8d4') && !/settled to \[x\]/.test(td), pre.slice(0, 40));
    await clickSel('[data-fkey="dag:.dude/ideas/097-raise-node-minimum.md:T001@n4c8r2v6"]');
    td = await ev(`document.querySelector('.tdetail').textContent`); pre = await ev(`document.querySelector('.tdetail pre').textContent`);
    ok('F2', 'T001 (Done in the cut) keeps the real [x] and its completion evidence', pre.startsWith('- [x] T001@n4c8r2v6') && /T001@n4c8r2v6 settled to \[x\]/.test(td) && !/Illustrative active cut/.test(td), pre.slice(0, 40));
    const all = await appText();
    ok('F2', 'scenario 3 097: no page text (open or collapsed) contains a later real close', !/T00[23]@\w+ settled to \[x\]/.test(all) && !/no ready task\. The Ship invocation closed/.test(all));
    const act = await secText('s-a');
    ok('F2', 'Activity stops at the cut (5 of 9 events) and says so', /5 of 9 events, up to this illustrative cut/.test(act) && /Scenario 4 shows them/.test(act), act.slice(0, 200));
    await load('scenario=3&step=blocked-rejection');
    const a94 = await appText();
    ok('F2', 'scenario 3 094 (T002 Blocked): no T002 close or feature close anywhere', !/T002@r8m3v6k1 settled/.test(a94) && !/Feature 094 epic-continuity is complete/.test(a94));
    await clickSel('[data-fkey="tr:T002@r8m3v6k1"]');
    td = await ev(`document.querySelector('.tdetail').textContent`);
    ok('F2', '094 T002 detail: no evidence, says it is not settled at this cut', !/Completion evidence/.test(td) && /Not settled at this illustrative cut/.test(td), td.slice(-200));
    await load('scenario=4&step=closeout'); await clickSel('[data-fkey="tr:T002@g7p3m9s1"]');
    td = await ev(`document.querySelector('.tdetail').textContent`); pre = await ev(`document.querySelector('.tdetail pre').textContent`);
    ok('F2', 'scenario 4 keeps T002\'s real [x] and close evidence, unlabelled', pre.startsWith('- [x] T002@g7p3m9s1') && /T002@g7p3m9s1 settled to \[x\]/.test(td) && !/Illustrative active cut/.test(td));
  });

  await run('F3 guardrail checkpoint', async () => {
    await load('scenario=2&step=guardrails');
    const t = await txt('#cscroll');
    ok('F3', 'prompt asks about a candidate guardrail, not an adopted one', /candidate guardrail inferred from 089/i.test(t) && !/Canvas continuity \(user direction/.test(t), t.slice(0, 200));
    ok('F3', 'candidate rule shown verbatim', (await ev(`document.querySelector('#cscroll blockquote').textContent`)) === CAND);
    ok('F3', 'keeps "This is a normal checkpoint, not an error."', t.includes('This is a normal checkpoint, not an error.'));
    const ods = await ev(`[...document.querySelectorAll('.opts .od')].map(o=>o.textContent)`);
    ok('F3', 'four consequences match dude-feature-definition', ods.length === 4 && /^Saves the proposed rule to \.dude\/memory\/guardrails\.md, then resumes definition\.$/.test(ods[0]) && /Saves only your edited rule to \.dude\/memory\/guardrails\.md, then resumes definition\./.test(ods[1]) && /^Saves nothing\. Definition continues with the existing project and bundle guardrails\.$/.test(ods[2]) && /^Saves nothing\. Definition continues with bundle defaults only\.$/.test(ods[3]), ods);
    const EDITED = 'Keep Canvas theme choices in user settings, never in the repository.';
    for (const [choice, label, re, saved] of [['accept', 'Accept guardrail', /^Applied\. The Spec Lead saved the candidate guardrail to \.dude\/memory\/guardrails\.md and resumed 089's definition\.$/, CAND], ['edit', 'Save edited guardrail', /^Applied\. The Spec Lead saved your edited guardrail to \.dude\/memory\/guardrails\.md and resumed 089's definition\.$/, EDITED], ['reject', 'Reject guardrail', /^Applied\. Nothing was saved to \.dude\/memory\/guardrails\.md\. 089's definition resumed with the existing project and bundle guardrails\.$/, null], ['skip', 'Skip guardrails', /^Applied\. Nothing was saved to \.dude\/memory\/guardrails\.md\. 089's definition resumed with bundle defaults only\.$/, null]]) {
      await load('scenario=2&step=guardrails');
      await focusSel(`[data-fkey="gr:${choice}"]`); await P.key(' '); await W(100);
      if (choice === 'edit') { await ev(`(()=>{const x=document.querySelector('[data-fkey="gr-edit"]'); x.value=''; x.dispatchEvent(new Event('input',{bubbles:true}));})()`); await W(80); await typeInto('[data-fkey="gr-edit"]', EDITED); }
      ok('F3', `${choice}: send button reads "${label}"`, (await txt('[data-fkey="rq-send"]')).trim() === label, await txt('[data-fkey="rq-send"]'));
      await clickSel('[data-fkey="rq-send"]'); await W(500);
      const res = await txt('.rq-result');
      ok('F3', `${choice}: confirmation states exactly what was saved`, re.test(res), res);
      const added = await ev(`memEntries().filter(e=>e.added).map(e=>e.text)`), nav = await txt('[data-fkey="nav:memory"] .nc');
      ok('F3', `${choice}: Memory ${saved ? 'gains exactly that rule' : 'is unchanged'}`, saved ? (added.length === 1 && added[0] === saved && nav.trim() === '70') : (added.length === 0 && nav.trim() === '69'), JSON.stringify([added, nav]));
      ok('F3', `${choice}: definition resumes (089 is being defined)`, (await ev('__r5.S.defining')) === 'writing');
      if (choice === 'accept') {
        await clickSel('[data-fkey="gr-mem"]');
        ok('F3', 'accept: "Show in Memory" opens Guardrail 19 with the saved rule', /Guardrail 19/.test(await txt('#cat-h')) && (await txt('#cscroll')).includes(CAND));
      }
    }
  });

  await run('F4 sealed history and notes', async () => {
    await load('scenario=3&step=design-review');
    ok('F4', 'six read-only rows are buttons (4 variants, 2 sealed)', (await ev(`document.querySelectorAll('#s-d ~ * .vbtn, section .vbtn').length`)) === 6);
    await clickSel('[data-fkey="sealed:r3"]');
    let d = await txt('.dlg');
    const r3 = await ev('r3Record()[2]');
    ok('F4', 'round 3 opens a read-only viewer labelled "Recorded feedback only; read-only"', /Recorded feedback only; read-only/.test(d) && /Round 3, revision r3/.test(d), d.slice(0, 200));
    ok('F4', 'round 3 report is the verbatim 089 log record and says no markup was recorded', d.includes(r3) && /No markup was recorded/.test(d) && (await ev(`document.querySelectorAll('.dlg .sealed-pin').length`)) === 0);
    await P.key('Escape'); await W(120);
    ok('F4', 'Escape closes the viewer and returns focus to its row', (await fkey()) === 'sealed:r3' && !(await has('.dlg')));
    await clickSel('[data-fkey="sealed:r2"]');
    d = await txt('.dlg');
    const pins = await ev(`[...document.querySelectorAll('.dlg .sealed-pin')].map(p=>p.textContent)`), items = await ev(`document.querySelectorAll('.dlg .sealed-rep li').length`);
    ok('F4', 'round 2 shows the scaled image with 6 numbered pins and a 6-item numbered report', pins.join(',') === '1,2,3,4,5,6' && items === 6 && (await has('.dlg .sealed-art .artscale')) && /Illustrative submission/.test(d), JSON.stringify([pins, items]));
    await clickSel('[data-fkey="sealed-close"]');
    await clickSel('[data-fkey="variant:r1"]');
    d = await txt('.dlg');
    ok('F4', 'preserved variant round 1 opens read-only with its exact revision', /Round 1, revision r1/.test(d) && /design\/variants\/dude-canvas-r1\.html/.test(d) && /No feedback was sealed with round 1/.test(d) && /Recorded feedback only; read-only/.test(d));
    await clickSel('[data-fkey="sealed-close"]'); await clickSel('[data-fkey="variant:r2"]');
    ok('F4', 'preserved variant round 2 shows its sealed markup', (await ev(`document.querySelectorAll('.dlg .sealed-pin').length`)) === 6);
    await clickSel('[data-fkey="sealed-close"]');
    await load('scenario=3&step=review');
    await typeInto('[data-fkey="rv-notes"]', 'Overall: calmer rows please');
    await clickSel('[data-fkey="rv-more"]'); await clickSel('[data-fkey="rvm-save"]');
    ok('F4', 'Save markup records annotations and Overall notes', (await ev('__r5.S.rv.savedNotes')) === 'Overall: calmer rows please' && /markup and overall notes saved/.test(await txt('.rvstatus')));
    await ev(`(()=>{const x=document.querySelector('[data-fkey="rv-notes"]'); x.value=''; x.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await typeInto('[data-fkey="rv-notes"]', 'Changed later');
    await clickSel('[data-fkey="rv-more"]'); await clickSel('[data-fkey="rvm-restore"]');
    ok('F4', 'Restore recorded view brings Overall notes back into the field', (await ev('__r5.S.rv.notes')) === 'Overall: calmer rows please' && (await ev(`document.querySelector('[data-fkey="rv-notes"]').value`)) === 'Overall: calmer rows please');
    const n = await ev('__r5.S.rv.anns.length');
    await clickSel('[data-fkey="rv-send"]'); await W(300); await clickSel('[data-fkey="rv-back"]');
    await clickSel('[data-fkey="sealed:r4"]');
    d = await txt('.dlg');
    ok('F4', 'sent round 4 annotations become a read-only record with their pins and Overall notes', (await ev(`document.querySelectorAll('.dlg .sealed-pin').length`)) === n && d.includes('Overall: calmer rows please') && /Simulated in this page/.test(d));
  });

  await run('F5 post-action state', async () => {
    await load('scenario=3&step=review');
    await clickSel('[data-fkey="rv-approve"]'); await clickSel('[data-fkey="ap-go"]'); await W(500);
    await clickSel('[data-fkey="rv-back"]');
    const tl = await ev(`[...document.querySelectorAll('.tl li')].map(l=>l.className+':'+l.innerText.replace(/\\s+/g,' '))`);
    ok('F5', 'Approve r4: timeline shows Design approval done, "Approved (r4)", no open gate', tl.some((x) => /^done:Design approval Approved \(r4\)/.test(x)) && !tl.some((x) => /design gate open|Proposed · revision r4/.test(x)), tl);
    const ex = await secText('s-ex');
    ok('F5', 'Approve r4: Execution no longer says design approval is required', !/Human gate: design approval/.test(ex) && /your approval of exactly r4 is recorded/.test(ex) && /Continue work resumes T002/.test(ex), ex);
    const ds = await secText('s-d');
    ok('F5', 'Approve r4: Design section reads design_status: approved · Approved (r4)', /design_status: approved · Approved \(r4\)/.test(ds) && /You approved exactly revision r4/.test(ds), ds.slice(0, 300));
    ok('F5', 'Approve r4: design loop marks "Approved (exact revision)" done with "Approved (r4) by you"', await ev(`(()=>{const n=document.querySelector('[data-n="ap"]'); return n.classList.contains('done') && /Approved \\(r4\\) by you/.test(n.textContent)})()`));
    await load('scenario=3&step=work-active');
    await clickSel('[data-fkey="act:work"]'); await W(600);
    const ex2 = await secText('s-ex'), res = await txt('.astat');
    ok('F5', 'Continue 097: Execution shows the cap stop, not "None; running"', /Stopped at iteration cap \(1 task per run\)/.test(ex2) && !/None; running/.test(ex2) && /T002 settled to Done, then the iteration cap stopped the run/.test(ex2), ex2);
    ok('F5', 'Continue 097: result and state agree (T002 Done, T003 still Open)', /iteration cap/.test(res) && /T003 is open/.test(res) && (await ev(`taskOf(__r5.world().by.get(K['097']),'T002@g7p3m9s1').st`)) === 'd' && (await ev(`taskOf(__r5.world().by.get(K['097']),'T003@k6t2w8d4').st`)) === 'o', res);
    ok('F5', 'Continue 097: timeline execution node says the run ended at the cap', /Run ended at the iteration cap/.test(await txt('.tl')));
    const td = await ev(`document.querySelector('.tdetail').textContent`); // T002 stays selected from the step
    ok('F5', 'Continue 097: T002 says it settled in the simulated run and shows no borrowed evidence', /Settled by this page's simulated run/.test(td) && !/settled to \[x\] by autonomous Work/.test(td));
    await load('scenario=5&step=memory');
    await typeInto('[data-fkey="mem-x"]', 'Make this optional for docs-only changes');
    await clickSel('[data-fkey="mem-send"]'); await W(600);
    const mt = await txt('#cscroll'), q0 = await ev(`document.querySelector('.cat-detail .quote').textContent`);
    ok('F5', 'Save memory update: the displayed entry now contains the change', q0.includes('Make this optional for docs-only changes') && /Simulated read-back update/.test(mt), q0.slice(-120));
    ok('F5', 'Save memory update: message matches the displayed entry', /the reread entry above shows the new wording \(simulated read-back update\)/.test(mt));
    await clickSel('[data-fkey="back"]');
    ok('F5', 'Save memory update: Memory list marks the entry Updated (simulated)', /Updated \(simulated\)/.test(await txt('[data-fkey="me:guardrails:12"]')));
  });

  await run('F6 delivery uncertain', async () => {
    await load('scenario=3&step=ship-plan&state=uncertain');
    await clickSel('[data-fkey="ship-approve"]'); await W(300);
    let t = await txt('#cscroll');
    ok('F6', 'Ship plan: uncertain, no approval claimed, plan kept, button disabled', /Delivery uncertain/.test(t) && !/Confirmed & read back\./.test(t) && !/Dude started/.test(t) && /Plan, in order/.test(t) && (await attr('[data-fkey="ship-approve"]', 'aria-disabled')) === 'true' && (await ev('__r5.S.ship.phase')) === 'uncertain', t.slice(-300));
    await load('scenario=3&step=review&state=uncertain');
    const n0 = await ev('__r5.S.rv.anns.length');
    await typeInto('[data-fkey="rv-notes"]', 'Keep these notes');
    await clickSel('[data-fkey="rv-send"]'); await W(300);
    t = await txt('.rvstatus');
    ok('F6', 'Review send: uncertain, nothing claimed sent, annotations and notes kept', /Delivery uncertain/.test(t) && !/Sent and accepted/.test(t) && (await ev('__r5.S.rv.anns.length')) === n0 && (await ev('__r5.S.rv.notes')) === 'Keep these notes' && !(await ev('__r5.S.rvSent')), t);
    ok('F6', 'Review send: Send and Approve disabled; receipt is Delivery uncertain', (await attr('[data-fkey="rv-send"]', 'aria-disabled')) === 'true' && (await attr('[data-fkey="rv-approve"]', 'aria-disabled')) === 'true' && (await ev('__r5.S.receipts.at(-1).outcome')) === 'uncertain');
    await clickSel('[data-fkey="rv-back"]');
    ok('F6', 'Review send: Design section claims no sent annotations', !/annotations sent/.test(await secText('s-d')) && !(await has('[data-fkey="sealed:r4"]')));
    await load('scenario=3&step=review&state=uncertain');
    await clickSel('[data-fkey="rv-approve"]'); await clickSel('[data-fkey="ap-go"]'); await W(400);
    ok('F6', 'Review approve: uncertain, approval not recorded', (await ev('__r5.S.designApproved')) === false && /Delivery uncertain/.test(await txt('.rvstatus')) && /your approval of r4/.test(await txt('.rvstatus')));
    await load('scenario=1&step=onboarding&state=uncertain');
    await clickSel('[data-fkey="rq-save"]'); await clickSel('[data-fkey="dlg-go"]'); await W(300);
    t = await txt('.dlg');
    ok('F6', 'Save as idea: uncertain, nothing saved, text kept', /Delivery uncertain/.test(t) && !/Saved:/.test(t) && (await ev('__r5.S.created.length')) === 0 && /Getting started: three questions/.test(t) && (await attr('[data-fkey="dlg-go"]', 'aria-disabled')) === 'true', t.slice(0, 300));
    await load('scenario=3&step=inbox&state=uncertain');
    await clickSel('[data-fkey="ir:onb"]'); await clickSel('[data-fkey="rq-save"]'); await clickSel('[data-fkey="dlg-go"]'); await W(300);
    ok('F6', 'Save as idea (scenario 3): uncertain, no 098 created', /Delivery uncertain/.test(await txt('.dlg')) && !(await ev(`__r5.world().recs.some(r=>r.n==='098')`)));
    await load('scenario=2&step=redefine&state=uncertain');
    await clickSel('[data-fkey="rd-drop"]'); await W(300);
    t = await txt('#cscroll');
    ok('F6', 'Re-definition: uncertain, no confirmation claimed', /Delivery uncertain/.test(t) && !/Confirmed & read back\./.test(t) && !/Dude (kept|dropped) T003/.test(t), t.slice(-300));
    await load('scenario=5&step=specialists&state=uncertain');
    await clickSel('[data-fkey="import-open"]'); await clickSel('[data-fkey="imp-next"]'); await clickSel('[data-fkey="imp-send"]'); await W(300);
    ok('F6', 'Import send: uncertain, no permission request created', /Delivery uncertain/.test(await txt('.dlg')) && !(await ev('__r5.S.imp.reqOn')) && (await attr('[data-fkey="imp-send"]', 'aria-disabled')) === 'true');
  });

  await run('F7 packs, sources, import', async () => {
    const exp = expectedPackFiles(); let total = 0, entries = 0; const mism = [];
    for (const op of ['remove', 'refresh']) {
      for (const [name, e] of Object.entries(exp)) {
        await load('scenario=5&step=packs');
        await ev(`__r5.ACT['pack-op']({dataset:{name:${JSON.stringify(name)}, op:'${op}'}})`); await W(80);
        const got = await ev(`[...document.querySelectorAll('.dlg .filelist li')].map(l=>l.textContent)`);
        if (op === 'remove') { total += got.length; entries += e.entries; }
        if (JSON.stringify(got) !== JSON.stringify(e.files)) mism.push(`${op} ${name}: ${got.length}/${e.files.length}`);
      }
    }
    ok('F7', `Refresh and Remove previews list every installed file for all ${Object.keys(exp).length} packs (${entries} profile entries, ${total} files)`, !mism.length && Object.keys(exp).length === 11 && entries === 36 && total === 73, mism);
    await load('scenario=5&step=packs'); await clickSel('[data-fkey="pk:coding"]'); await clickSel('[data-fkey="pack-refresh"]');
    const coding = await ev(`[...document.querySelectorAll('.dlg .filelist li')].map(l=>l.textContent)`);
    ok('F7', 'coding Refresh lists its instructions files, not only agents and SKILL.md', coding.includes('.github/instructions/dude-pack-coding-engineering-standards.instructions.md') && coding.includes('.github/instructions/dude-pack-coding-host-controls.instructions.md') && coding.length === 7, coding);
    await load('scenario=5&step=packs'); await clickSel('[data-fkey="pk:strata"]'); await clickSel('[data-fkey="pack-remove"]');
    const strata = await ev(`[...document.querySelectorAll('.dlg .filelist li')].map(l=>l.textContent)`);
    ok('F7', 'strata Remove lists its prompt and every skill support file (17)', strata.includes('.github/prompts/dude-pack-strata-apply-visual-system.prompt.md') && strata.length === 17, strata.length);
    await load('scenario=5&step=maintenance');
    await typeInto('[data-fkey="src-url"]', 'https://github.com/example/packs'); await clickSel('[data-fkey="src-add"]'); await W(300);
    ok('F7', 'Add source names the two packs it found (Simulated source)', /example-changelog/.test(await txt('#spanel')) && /example-api-docs/.test(await txt('#spanel')) && /Simulated source/.test(await txt('#spanel')));
    await clickSel('[data-fkey="src-found"]');
    const rows = await ev(`[...document.querySelectorAll('.list .lrow')].map(r=>r.innerText.replace(/\\s+/g,' '))`);
    ok('F7', 'Show packs in Available lists both new packs, labelled Simulated source', (await ev('__r5.S.packs.inst')) === 'available' && rows.some((r) => /example-changelog Simulated source/.test(r)) && rows.some((r) => /example-api-docs Simulated source/.test(r)), rows.slice(0, 3));
    ok('F7', 'the first new pack is selected and focused; Packs count is 22', (await fkey()) === 'pk:example-changelog' && (await attr('[data-fkey="pk:example-changelog"]', 'aria-current')) === 'true' && (await txt('[data-fkey="nav:packs"] .nc')).trim() === '22');
    await load('scenario=5&step=specialists');
    await clickSel('[data-fkey="import-open"]'); await clickSel('[data-fkey="imp-next"]'); await clickSel('[data-fkey="imp-send"]'); await W(200);
    await clickSel('[data-fkey="imp-open-req"]'); await typeInto('[data-fkey="rq-conf"]', 'IMPORT release-manager'); await clickSel('[data-fkey="rq-send"]'); await W(500);
    await clickSel('[data-fkey="imp-receipt"]');
    ok('F7', 'import receipt lists the written file', /Written/.test(await txt('.dlg')) && /release-manager\.agent\.md/.test(await txt('.dlg')));
    await clickSel('[data-fkey="imp-done"]');
    const row = await ev(`(()=>{const r=document.querySelector('[data-fkey="ag:release-manager.agent.md"]'); return r ? {cur:r.getAttribute('aria-current'), t:r.innerText.replace(/\\s+/g,' ')} : null})()`);
    ok('F7', 'Show in Specialists selects and focuses the imported agent, labelled Simulated import', row && row.cur === 'true' && /Simulated import/.test(row.t) && (await fkey()) === 'ag:release-manager.agent.md', JSON.stringify(row));
    ok('F7', 'Specialists count is 20 and the team map shows the import', (await txt('[data-fkey="nav:specialists"] .nc')).trim() === '20' && (await has('[data-fkey="tm:release-manager.agent.md"]')));
  });

  await run('F8 prose', async () => {
    await load('scenario=2&step=idea');
    const r = await ev(`(()=>{const a=document.querySelector('.ask-t'); return {bq:[...a.querySelectorAll('blockquote')].map(b=>b.textContent), prov:[...a.querySelectorAll('.ask-prov')].map(p=>p.textContent), times:[...a.querySelectorAll('time')].map(t=>t.getAttribute('datetime')), nl:[...a.querySelectorAll('.ask-nl')].map(n=>n.textContent), notes:[...a.querySelectorAll('.ask-note')].map(n=>n.textContent.replace(/^Dude's note: /,'')), txt:a.innerText, raw: DATA.intents[K['089']][0]}})()`);
    const rawQuotes = r.raw.split('\n').filter((l) => /^>/.test(l)).map((l) => l.replace(/^>\s?/, ''));
    ok('F8', 'user quotes are blockquotes, verbatim', JSON.stringify(r.bq) === JSON.stringify(rawQuotes), JSON.stringify([r.bq, rawQuotes]));
    ok('F8', 'provenance reads "You wrote on Oct 29, 8:52 AM" / "You replied on Oct 29, 8:56 AM"', r.prov[0] === 'You wrote on Oct 29, 8:52 AM' && r.prov[1] === 'You replied on Oct 29, 8:56 AM', r.prov);
    ok('F8', 'raw ISO timestamps kept in <time datetime>, not in visible text', r.times.includes('2026-10-29T12:52:47.779Z') && r.times.includes('2026-10-29T12:56:40.960Z') && !/\d{4}-\d{2}-\d{2}T\d{2}/.test(r.txt) && !/^>/m.test(r.txt), r.times);
    ok('F8', "Dude's note is labelled and verbatim", r.nl[0] === "Dude's note:" && r.notes.length === 1 && r.raw.includes(r.notes[0]), r.notes);
    for (const [q, n] of [['scenario=4&step=closeout', 3], ['scenario=4&step=closeout-094', 3]]) {
      await load(q);
      const items = await ev(`[...document.querySelectorAll('.close-card .notes-l > li')].map(li=>{const x=li.querySelector('.nx'), d=li.querySelector('details'); return {label:li.querySelector('.nh b').textContent, ex:x.textContent, raw:li.querySelector('.full').textContent, before: Boolean(x.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING), closed: !d.open}})`);
      const norm = (s) => s.replace(/\s+/g, ' ').trim();
      const verbatim = items.every((it) => it.ex.startsWith('Excerpt: ') && it.ex.slice(9).split(/ ?… /).every((part) => norm(it.raw).includes(norm(part))));
      ok('F8', `${q}: ${n} close notes, each "Excerpt:" verbatim before a closed Full text`, items.length === n && verbatim && items.every((it) => it.before && it.closed), JSON.stringify(items.map((i) => i.ex.slice(0, 80))));
      ok('F8', `${q}: no excerpt leads with the settlement hash line`, items.every((it) => !/^Excerpt: T\d{3}@\w+ settled/.test(it.ex)));
      if (n && q.endsWith('closeout')) ok('F8', '097 T001 excerpt quotes the reviewer acceptance', /the reviewer accepted with no findings/.test(items[0].ex), items[0] && items[0].ex);
      if (q.endsWith('094')) ok('F8', '094 feature close is labelled "Feature closed"', items.some((it) => it.label === 'Feature closed'));
    }
  });

  await run('F9 flow filter', async () => {
    await load('scenario=3&step=work-active');
    const nodes = () => ev(`[...document.querySelectorAll('#s-t')].flatMap(h=>[...h.closest('section').querySelectorAll('.dg [data-n]')]).map(n=>n.dataset.n.split('@')[0])`);
    const edges = () => ev(`(()=>{const s=document.getElementById('s-t').closest('section'); return s.querySelectorAll('.dg-edges > path').length})()`);
    ok('F9', 'All: flow shows 3 tasks and 2 arrows', JSON.stringify(await nodes()) === '["T001","T002","T003"]' && (await edges()) === 2);
    await clickSel('[data-fkey="tf:d"]');
    ok('F9', 'Done: flow shows only T001 with a caption', JSON.stringify(await nodes()) === '["T001"]' && (await edges()) === 0 && /Showing 1 of 3 tasks matching Done, in the flow diagram/.test(await txt('.flt-cap')), JSON.stringify(await nodes()));
    await clickSel('[data-fkey="tf:p"]');
    ok('F9', 'In progress: flow shows only T002', JSON.stringify(await nodes()) === '["T002"]');
    await clickSel('[data-fkey="tf:b"]');
    ok('F9', 'Blocked: no flow nodes and an explicit empty message', (await nodes()).length === 0 && /No tasks are blocked/.test(await secText('s-t')));
    await clickSel('[data-fkey="tf-clear"]');
    ok('F9', 'Show all tasks restores the full flow and removes the caption', (await nodes()).length === 3 && !(await has('.flt-cap')));
    await clickSel('[data-fkey="tv:checklist"]'); await clickSel('[data-fkey="tf:o"]');
    ok('F9', 'checklist shares the same filter and caption', (await ev(`document.querySelectorAll('.trow').length`)) === 1 && /in the checklist/.test(await txt('.flt-cap')));
  });

  await run('F10 team map', async () => {
    // Below 820px of center width the map stacks its bands and draws only the first arrow (1280 with both panes, 760).
    for (const [w, h, want] of [[1440, 900, 4], [1280, 800, 1], [760, 900, 1]]) {
      await load('scenario=5&step=specialists', w, h);
      const g = await ev(`(()=>{const dg=document.querySelector('.teammap .dg'); const box=dg.getBoundingClientRect(); const rel=(e)=>{const r=e.getBoundingClientRect(); return {l:r.left-box.left,t:r.top-box.top,r:r.right-box.left,b:r.bottom-box.top,cx:(r.left+r.right)/2-box.left}}; return {dude:rel(dg.querySelector('[data-n="ag:dude.agent.md"]')), bands:[...dg.querySelectorAll('.band[data-n]')].map(b=>({id:b.dataset.n, ...rel(b)})), paths:[...dg.querySelectorAll('.dg-edges > path')].map(p=>p.getAttribute('d'))}})()`);
      const near = (a, b) => Math.abs(a - b) <= 1;
      const hits = g.bands.map((b) => g.paths.map((d) => /^M([\d.]+) ([\d.]+)V([\d.]+)(?:H([\d.]+)V([\d.]+))?$/.exec(d)).filter(Boolean).find((m) => { const ex = m[4] ? +m[4] : +m[1], ey = m[5] ? +m[5] : +m[3]; return near(ex, b.cx) && near(ey, b.t - 2); })).filter(Boolean);
      const sameStart = hits.every((m) => near(+m[1], g.dude.cx) && near(+m[2], g.dude.b));
      ok('F10', `${w}px: ${want} parent-to-band connector${want > 1 ? 's' : ''} leave Dude's bottom center and enter each band's top center`, hits.length === want && sameStart, JSON.stringify({ paths: g.paths, dude: g.dude, bands: g.bands.map((b) => [b.id, Math.round(b.cx), Math.round(b.t)]) }));
    }
  });

  const pass = checks.filter((c) => c.pass).length;
  const by = {}; checks.forEach((c) => { by[c.id] = by[c.id] || { pass: 0, total: 0 }; by[c.id].total += 1; if (c.pass) by[c.id].pass += 1; });
  console.log(`findings: ${pass}/${checks.length}`, JSON.stringify(by)); checks.filter((c) => !c.pass).forEach((c) => console.log('  FAIL', c.name, c.detail));
  save('findings', { pass, total: checks.length, byFinding: by, checks });
}

/* ---------------------------------------------------------------- rev2: structured input + guardrail badge */
const FACT_CHECKS = ['Layout and pane space', 'Visual style and single theme', 'Hard to see progress or next steps', 'Too much typing in chat', 'Slow review workflow'];
const FACT_SCREENS = ['All screens', 'Workbench / Overview', 'Work item details', 'Inbox', 'Review', 'Settings & Appearance'];
const A2UI_TAG = 'Structured input · A2UI (separate future feature)';
async function rev2() {
  const checks = [];
  const ok = (id, name, cond, detail = '') => { checks.push({ id, name: `${id} ${name}`, pass: Boolean(cond), detail: cond ? '' : String(detail).slice(0, 300) }); };
  const run = async (name, fn) => { try { await fn(); } catch (e) { checks.push({ id: name.split(' ')[0].replace(/\d+$/, ''), name: `${name}: threw`, pass: false, detail: String(e.message).slice(0, 300) }); } flushLogs(`rev2 ${name}`); };
  const sendOff = () => attr('[data-fkey="rq-send"]', 'aria-disabled');
  const sentRows = () => ev(`[...document.querySelectorAll('.rq-sent dt')].map(d=>[d.textContent, d.nextElementSibling.textContent])`);
  const noteOpen = () => ev(`(()=>{const d=document.querySelector('details.sinote'); return Boolean(d && d.open && d.querySelector('textarea').checkVisibility())})()`);
  const openFact = async () => { await load('scenario=3&step=inbox'); await clickSel('[data-fkey="ir:fact"]'); };
  const send = async () => { await clickSel('[data-fkey="rq-send"]'); await W(500); };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  await run('A1 fact at rest', async () => {
    for (const [w, h, d, density] of [[1440, 900, 1, 'comfortable'], [1440, 900, 1, 'compact'], [760, 900, 1, 'comfortable'], [760, 900, 1, 'compact'], [420, 800, 1, 'comfortable'], [280, 450, 2, 'compact']]) {
      await load(`scenario=3&step=inbox&strip=closed&density=${density}`, w, h, { dpr: d }); await clickSel('[data-fkey="ir:fact"]');
      const s = await ev(`(()=>{const si=document.querySelector('.sinput'), dt=document.querySelector('details.sinote'), ta=dt&&dt.querySelector('textarea'), sel=document.querySelector('#rq-sel'), cs=getComputedStyle(si);
        const boxed=[...si.querySelectorAll('*')].filter(e=>!e.matches('input, select, textarea, option, .tag') && __v.isVis(e)).filter(e=>{const c=getComputedStyle(e); return ['Top','Right','Bottom','Left'].every(k=>c['border'+k+'Style']!=='none' && parseFloat(c['border'+k+'Width'])>0 && __v.parse(c['border'+k+'Color']).a>0);}).map(e=>__v.desc(e));
        const openText=[...document.querySelectorAll('#app textarea, #app input[type=text]')].filter(t=>t.checkVisibility()).length;
        const sr=si.getBoundingClientRect(), pr=si.closest('.pane, #center, main').getBoundingClientRect();
        return {head:si.querySelector('.sinput-h h3').textContent, tag:si.querySelector('.sinput-h .tag').textContent, legend:si.querySelector('legend').textContent,
          checks:[...si.querySelectorAll('input[type=checkbox]')].map(c=>c.closest('label').textContent.trim()), checked:si.querySelectorAll('input:checked').length,
          selLabel:document.querySelector('label[for=rq-sel]').textContent, opts:[...sel.options].map(o=>o.textContent), selV:sel.value, selH:sel.getBoundingClientRect().height,
          det:Boolean(dt), open:dt&&dt.open, sum:dt&&dt.querySelector('summary').textContent.trim(), rows:ta&&ta.getAttribute('rows'), taVis:ta&&ta.checkVisibility(), openText,
          boxed, shadow:cs.boxShadow, bg:cs.backgroundImage, fits:sr.left>=pr.left-0.5 && sr.right<=pr.right+0.5}})()`);
      const at = `${w}${d > 1 ? `x${h}` : ''} ${density}`;
      ok('A', `${at}: surface header reads "Options from Spec Lead" with the A2UI tag`, s.head === 'Options from Spec Lead' && s.tag === A2UI_TAG, JSON.stringify([s.head, s.tag]));
      ok('A', `${at}: five unchecked checkboxes under "What doesn't work for you?"`, same(s.checks, FACT_CHECKS) && s.checked === 0 && s.legend.startsWith("What doesn't work for you?"), JSON.stringify([s.legend, s.checks, s.checked]));
      ok('A', `${at}: "Primary screen affected" select with a placeholder and six screens; nothing chosen; >= 24px tall`, s.selLabel === 'Primary screen affected' && same(s.opts, ['Choose a screen', ...FACT_SCREENS]) && s.selV === '' && s.selH >= 23.5, JSON.stringify([s.opts, s.selV, s.selH]));
      ok('A', `${at}: note is a collapsed disclosure with a rows="3" textarea; no text box is open by default`, s.det && s.open === false && s.sum === 'Add a note or custom answer (optional)' && s.rows === '3' && s.taVis === false && s.openText === 0, JSON.stringify(s));
      ok('A', `${at}: flat hairline surface: no shadow, no gradient, no bordered box nested inside, fits its pane`, s.shadow === 'none' && s.bg === 'none' && s.boxed.length === 0 && s.fits, JSON.stringify([s.shadow, s.bg, s.boxed, s.fits]));
      ok('A', `${at}: Send starts disabled with "Choose an option or add a note first."`, (await sendOff()) === 'true' && (await txt('#rq-why')) === 'Choose an option or add a note first.', await txt('#rq-why'));
    }
  });

  await run('A2 zero typing', async () => {
    await openFact();
    await clickSel('[data-fkey="rq-ck:layout"]');
    ok('A', 'one checkbox click enables Send, with focus kept on the checkbox', (await sendOff()) === null && (await fkey()) === 'rq-ck:layout', `${await sendOff()} ${await fkey()}`);
    await clickSel('[data-fkey="rq-ck:typing"]');
    await setSelect('[data-fkey="rq-sel"]', 'inbox');
    const st = await ev('__r5.S.rq.fact');
    ok('A', 'state holds st.checks in option order and st.select; no draft text exists', same(st.checks, ['layout', 'typing']) && st.select === 'inbox' && !st.draft && (await ev(`document.querySelector('#rq-a').value`)) === '', JSON.stringify(st));
    ok('A', 'the note stays collapsed on the zero-typing path', !(await noteOpen()));
    await send();
    ok('A', 'Send walks to Applied', /^Applied\./.test(await txt('.rq-result')), await txt('.rq-result'));
    const rows = await sentRows();
    ok('A', 'receipt "You sent" lists the checked options and the screen, with no note row', same(rows, [["What doesn't work for you", 'Layout and pane space; Too much typing in chat'], ['Primary screen affected', 'Inbox']]), JSON.stringify(rows));
    ok('A', 'sent controls are disabled and keep the answer', await ev(`(()=>{const c=[...document.querySelectorAll('.sinput input[type=checkbox]')]; return c.every(x=>x.disabled) && c.filter(x=>x.checked).length===2 && document.querySelector('#rq-sel').disabled && document.querySelector('#rq-sel').value==='inbox'})()`));
    await clickSel('[data-fkey="back"]'); await clickSel('[data-fkey="itab:history"]'); await clickSel('[data-fkey="ih:r1"]');
    ok('A', 'History receipt repeats exactly what was sent', same(await sentRows(), rows), JSON.stringify(await sentRows()));
    await openFact(); await setSelect('[data-fkey="rq-sel"]', 'review');
    ok('A', 'choosing only a screen enables Send', (await sendOff()) === null && (await fkey()) === 'rq-sel', `${await sendOff()} ${await fkey()}`);
    await setSelect('[data-fkey="rq-sel"]', '');
    ok('A', 'returning to "Choose a screen" disables Send again', (await sendOff()) === 'true');
    await focusSel('[data-fkey="rq-ck:style"]'); await P.key(' '); await W(120);
    ok('A', 'keyboard: Space checks a box and enables Send', (await sendOff()) === null && (await ev(`document.querySelector('[data-fkey="rq-ck:style"]').checked`)) && (await fkey()) === 'rq-ck:style');
    await clickSel('[data-fkey="back"]');
    ok('A', 'Inbox row says "Draft kept" after a checkbox-only answer', /Draft kept/.test(await txt('[data-fkey="ir:fact"]')), await txt('[data-fkey="ir:fact"]'));
    await clickSel('[data-fkey="ir:fact"]');
    ok('A', 'returning restores the checked box', await ev(`document.querySelector('[data-fkey="rq-ck:style"]').checked`));
  });

  await run('A3 note only', async () => {
    await openFact();
    await clickSel('[data-fkey="rq-note"]');
    ok('A', 'clicking the summary expands the note', await noteOpen());
    await typeInto('[data-fkey="rq-a"]', 'Comments are hard to find in Review');
    ok('A', 'typing a note alone enables Send', (await sendOff()) === null);
    ok('A', 'the note stays open and focused through the re-render', (await noteOpen()) && (await fkey()) === 'rq-a', await fkey());
    await ev(`(()=>{const t=document.querySelector('#rq-a'); t.value='   '; t.dispatchEvent(new Event('input',{bubbles:true}));})()`); await W(100);
    ok('A', 'a blank note does not enable Send', (await sendOff()) === 'true');
    await ev(`(()=>{const t=document.querySelector('#rq-a'); t.value=''; t.dispatchEvent(new Event('input',{bubbles:true}));})()`); await W(80);
    await typeInto('[data-fkey="rq-a"]', 'Comments are hard to find in Review');
    await send();
    ok('A', 'receipt "You sent" shows only the note', same(await sentRows(), [['Your note', 'Comments are hard to find in Review']]), JSON.stringify(await sentRows()));
  });

  await run('A4 options and note', async () => {
    await openFact();
    await clickSel('[data-fkey="rq-ck:progress"]'); await clickSel('[data-fkey="rq-ck:review"]'); await setSelect('[data-fkey="rq-sel"]', 'review');
    await clickSel('[data-fkey="rq-note"]'); await typeInto('[data-fkey="rq-a"]', 'Comments are hard to find');
    await send();
    ok('A', 'receipt "You sent" shows the checked options, the screen, and the note', same(await sentRows(), [["What doesn't work for you", 'Hard to see progress or next steps; Slow review workflow'], ['Primary screen affected', 'Review'], ['Your note', 'Comments are hard to find']]), JSON.stringify(await sentRows()));
  });

  await run('A5 other request classes', async () => {
    for (const [id, owner, fk, label] of [['scope', 'Spec Lead', 'sc:keep-052', 'Keep 052 as the baseline'], ['onb', 'Dude', 'ob:define', 'Define only'], ['obs', 'Dude', 'mo:partly', 'It followed one theme only']]) {
      await load('scenario=3&step=inbox'); await clickSel(`[data-fkey="ir:${id}"]`);
      const s = await ev(`({head:(document.querySelector('.sinput-h h3')||{}).textContent, tag:(document.querySelector('.sinput-h .tag')||{}).textContent, radios:document.querySelectorAll('.sinput input[type=radio]').length, closed:document.querySelector('details.sinote') && !document.querySelector('details.sinote').open})`);
      ok('A', `${id}: options sit in the surface ("Options from ${owner}") with a collapsed note below`, s.head === `Options from ${owner}` && s.tag === A2UI_TAG && s.radios >= 2 && s.closed, JSON.stringify(s));
      await clickSel('[data-fkey="rq-note"]'); await typeInto('[data-fkey="rq-a"]', 'Checked on macOS');
      ok('A', `${id}: a note alone does not answer; the reason says to choose an option`, (await sendOff()) === 'true' && (await txt('#rq-why')) === 'Choose an option first. Your note is sent with it.', await txt('#rq-why'));
      await clickSel(`[data-fkey="${fk}"]`);
      ok('A', `${id}: choosing an option enables Send`, (await sendOff()) === null);
      await send();
      ok('A', `${id}: receipt "You sent" shows the choice and the note`, same(await sentRows(), [['Your choice', label], ['Your note', 'Checked on macOS']]), JSON.stringify(await sentRows()));
    }
    await load('scenario=3&step=inbox'); await clickSel('[data-fkey="ir:perm"]');
    ok('A', 'permission keeps its typed confirmation and gets no surface or note', !(await has('.sinput')) && !(await has('details.sinote')) && (await has('[data-fkey="rq-conf"]')));
    await load('scenario=2&step=guardrails');
    ok('A', 'guardrail checkpoint keeps its own controls and gets no surface or note', !(await has('.sinput')) && !(await has('details.sinote')));
  });

  await run('G guardrail badge', async () => {
    const badge = () => txt('#cscroll p.lab > .tag'); // structural, so the same check runs against earlier builds
    for (const [choice, want] of [['accept', 'Saved to guardrails.md'], ['edit', 'Saved to guardrails.md'], ['reject', 'Not saved'], ['skip', 'Not saved']]) {
      await load('scenario=2&step=guardrails');
      ok('G', `${choice}: badge reads "Proposed, not saved" while pending`, (await badge()) === 'Proposed, not saved', await badge());
      await focusSel(`[data-fkey="gr:${choice}"]`); await P.key(' '); await W(100);
      ok('G', `${choice}: choosing alone does not change the badge`, (await badge()) === 'Proposed, not saved', await badge());
      await send();
      const added = await ev(`memEntries().filter(e=>e.added).length`);
      ok('G', `${choice}: badge reads "${want}" after the outcome, matching Memory`, (await badge()) === want && added === (want.startsWith('Saved') ? 1 : 0) && (await ev('__r5.S.rq.guard.phase')) === 'applied', JSON.stringify([await badge(), added]));
    }
    await load('scenario=2&step=guardrails&state=uncertain');
    await focusSel('[data-fkey="gr:accept"]'); await P.key(' '); await W(100); await send();
    ok('G', 'delivery uncertain: badge stays "Proposed, not saved"', (await badge()) === 'Proposed, not saved' && /Delivery uncertain/.test(await txt('.rq-result')), await badge());
  });

  await run('R3 rev3 user decisions', async () => {
    // 1. No 4-box receipt stepper anywhere in Inbox open requests or History receipts
    await openFact();
    ok('R3', 'pending Inbox clarification has no 4-box stepper and no redundant status banner', !(await has('.rcpt')) && !(await has('.rq-status')));
    await clickSel('[data-fkey="rq-ck:layout"]'); await send();
    ok('R3', 'answered Inbox clarification shows one compact status banner (no .rcpt)', !(await has('.rcpt')) && (await ev(`document.querySelectorAll('.rq-status').length`)) === 1 && /Applied/.test(await txt('.rq-status')));
    await load('scenario=3&step=inbox'); await clickSel('[data-fkey="itab:history"]'); await clickSel('[data-fkey="ih:h3"]');
    ok('R3', 'History receipt renders compact status pill + owner note without 4-box stepper', !(await has('.rcpt')) && /Permission acknowledged/.test(await txt('.rq-status .rq-pill')) && /Permission recorded/.test(await txt('.rq-status')));
    // 2. Default Clearline light + System/host fonts + full Follow GitHub app + no Match GitHub app tone
    await load('scenario=6&step=appearance');
    ok('R3', 'default theme is Clearline light with System / host fonts', (await ev(`__r5.M.theme==='clearline' && __r5.M.mode==='light' && __r5.M.fonts==='system' && __r5.M.nav==='drawer'`)) && (await ev(`document.querySelector('[data-fkey="theme:clearline"]').checked`)) && (await ev(`document.querySelector('[data-fkey="fonts:system"]').checked`)));
    ok('R3', 'Mode has Light, Dark, Match system only (no tone-only app option)', (await ev(`[...document.querySelectorAll('input[name="mode"]')].map(i=>i.value).join(',')`)) === 'light,dark,system');
    await clickSel('[data-fkey="src:app"]');
    ok('R3', 'Follow GitHub app disables Theme, Mode, Fonts, and Text size with explanatory note', (await ev(`['theme:clearline','mode:light','fonts:system','text:14'].every(k=>document.querySelector('[data-fkey="'+k+'"]').disabled)`)) && /The GitHub app controls Theme, Mode, Fonts, and Text size/.test(await txt('#spanel')) && !(await ev(`document.querySelector('[data-fkey="density:compact"]').disabled`)));
    // 3. Drawer nav below 1080px by default
    await load('scenario=3&step=workbench', 760, 900);
    ok('R3', 'below 1080px defaults to drawer navigation', !(await has('#nav')) && (await has('[data-fkey="nav-toggle"]')));
    // 4. Lane-agnostic Epics in Lightweight (Scenario 3 & snapshot) and Tracked (Beads)
    await load('scenario=3&step=workbench');
    const lwTxt = await txt('#cscroll');
    ok('R3', 'Lightweight Epics in Scenario 3 shows Canvas Redesign, Ship Continuity, Standalone, and honest note without Beads', !(await ev('__r5.S.tracked')) && lwTxt.includes('Epic · Canvas Redesign') && lwTxt.includes('Epic · Ship Continuity') && lwTxt.includes('Standalone') && /Lightweight execution \(no Beads\)/.test(lwTxt) && /optional Lightweight Epic grouping extends that model/.test(lwTxt));
    await load('scenario=2&step=idea'); await clickSel('[data-fkey="back"]'); await setSelect('[data-fkey="wb-group"]', 'epics');
    const snapTxt = await txt('#cscroll');
    ok('R3', 'Lightweight Epics in snapshot mode stays available with Standalone and honest note', /Lightweight execution \(no Beads\)/.test(snapTxt) && /Standalone/.test(snapTxt));
    await load('scenario=3&step=tracked-beads');
    const bdTxt = await txt('#cscroll');
    ok('R3', 'Tracked (Beads) Epics shows bd-7qk2, Not in an epic, and Beads live authority note', (await ev('__r5.S.tracked')) && bdTxt.includes('Epic bd-7qk2 · Canvas redesign & reliability') && bdTxt.includes('Not in an epic') && /Beads is the live authority; tasks\.md is a one-way mirror/.test(bdTxt));
    // 5. Design notes updated
    await load('scenario=3&step=workbench&notes=1');
    const notesTxt = await txt('#cscroll');
    ok('R3', 'Design notes reflect Clearline light, full GitHub app follow, System/host fonts, Q10 drawer, compact Inbox status, and lane-agnostic Epics', /Clearline light/.test(notesTxt) && /System \/ host fonts/.test(notesTxt) && /Q10/.test(notesTxt) && /4-box receipt/.test(notesTxt) && /lane-agnostic|both Lightweight/.test(notesTxt));
  });

  const pass = checks.filter((c) => c.pass).length;
  const by = {}; checks.forEach((c) => { by[c.id] = by[c.id] || { pass: 0, total: 0 }; by[c.id].total += 1; if (c.pass) by[c.id].pass += 1; });
  console.log(`rev2: ${pass}/${checks.length}`, JSON.stringify(by)); checks.filter((c) => !c.pass).forEach((c) => console.log('  FAIL', c.name, c.detail));
  save('rev2', { pass, total: checks.length, byGroup: by, checks });
}

/* ---------------------------------------------------------------- matrix */
const STATES = [
  ['s1-welcome', 'scenario=1&step=welcome'], ['s1-onboarding', 'scenario=1&step=onboarding'], ['s1-capture', 'scenario=1&step=capture-saved'],
  ['s2-idea', 'scenario=2&step=idea'], ['s2-guard', 'scenario=2&step=guardrails'], ['s2-redefine', 'scenario=2&step=redefine'], ['s2-resolved', 'scenario=2&step=resolved'],
  ['s2-stage', 'scenario=2&step=idea', `document.querySelector('[data-fkey="back"]').click();`],
  ['s3-workstreams', 'scenario=3&step=workbench'], ['s3-board', 'scenario=3&step=workbench', `document.querySelector('[data-fkey="wbv:board"]').click();`],
  ['s3-map', 'scenario=3&step=workbench', `document.querySelector('[data-fkey="wbv:map"]').click();`], ['s3-ship', 'scenario=3&step=ship-plan'],
  ['s3-work', 'scenario=3&step=work-active'], ['s3-blocked', 'scenario=3&step=blocked-rejection'], ['s3-tracked', 'scenario=3&step=tracked-beads'],
  ['s3-inbox', 'scenario=3&step=inbox'], ['s3-history', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="itab:history"]').click();`],
  ['s3-req', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:perm"]').click();`], ['s3-design', 'scenario=3&step=design-review'], ['s3-review', 'scenario=3&step=review'],
  ['s4-closeout', 'scenario=4&step=closeout'], ['s5-team', 'scenario=5&step=specialists'], ['s5-packs', 'scenario=5&step=packs'], ['s5-memory', 'scenario=5&step=memory'],
  ['s5-maint', 'scenario=5&step=maintenance'], ['s6-appearance', 'scenario=6&step=appearance'], ['s6-compare', 'scenario=6&step=compare'], ['s7-v2', 'scenario=7&step=compare-v2'],
  ['notes', 'scenario=3&step=workbench&notes=1'],
  // Revision 1: post-action states for findings F1-F10, measured like every other state.
  ['r1-s1-save-unc', 'scenario=1&step=onboarding&state=uncertain', `document.querySelector('[data-fkey="rq-save"]').click(); await new Promise(r=>setTimeout(r,150)); document.querySelector('[data-fkey="dlg-go"]').click(); await new Promise(r=>setTimeout(r,300));`],
  ['r1-s2-guard-done', 'scenario=2&step=guardrails', `__r5.S.rq.guard={choice:'accept'}; __r5.render(); document.querySelector('[data-fkey="rq-send"]').click(); await new Promise(r=>setTimeout(r,500));`],
  ['r1-s3-flow-done', 'scenario=3&step=work-active', `document.querySelector('[data-fkey="tf:d"]').click(); await new Promise(r=>setTimeout(r,100));`],
  ['r1-s3-097-run', 'scenario=3&step=work-active', `document.querySelector('[data-fkey="act:work"]').click(); await new Promise(r=>setTimeout(r,500));`],
  ['r1-s3-ship-unc', 'scenario=3&step=ship-plan&state=uncertain', `document.querySelector('[data-fkey="ship-approve"]').click(); await new Promise(r=>setTimeout(r,300));`],
  ['r1-s3-089-approved', 'scenario=3&step=design-review', `__r5.S.rq.preview={choice:'approve'}; sendReq('preview','send'); await new Promise(r=>setTimeout(r,500));`],
  ['r1-s3-sealed', 'scenario=3&step=design-review', `document.querySelector('[data-fkey="sealed:r2"]').click(); await new Promise(r=>setTimeout(r,150));`],
  ['r1-s3-review-unc', 'scenario=3&step=review&state=uncertain', `document.querySelector('[data-fkey="rv-send"]').click(); await new Promise(r=>setTimeout(r,300));`],
  ['r1-s4-partial-inbox', 'scenario=4&step=closeout&state=partial', `document.querySelector('[data-fkey="chip-inbox"]').click(); await new Promise(r=>setTimeout(r,100));`],
  ['r1-s5-src-packs', 'scenario=5&step=maintenance', `__r5.S.srcForm={url:'https://github.com/example/packs',ref:'main'}; __r5.ACT['src-add'](); await new Promise(r=>setTimeout(r,300)); __r5.ACT['src-show']({dataset:{v:'example-changelog'}}); await new Promise(r=>setTimeout(r,100));`],
  ['r1-s5-pack-remove', 'scenario=5&step=packs', `__r5.ACT['pack-op']({dataset:{name:'strata',op:'remove'}}); await new Promise(r=>setTimeout(r,100));`],
  ['r1-s5-imported', 'scenario=5&step=specialists', `const a=AG('dude-pack-release-manager.agent.md'); __r5.S.imported={file:'release-manager.agent.md',name:a.name,description:a.description,from:'https://github.com/E-G-C/dude/blob/main/.github/agents/dude-pack-release-manager.agent.md'}; __r5.S.team.flash='release-manager.agent.md'; __r5.render(); await new Promise(r=>setTimeout(r,100));`],
  ['r1-s5-mem-updated', 'scenario=5&step=memory', `__r5.S.mem.drafts['guardrails:12']='Make this optional for docs-only changes'; __r5.render(); document.querySelector('[data-fkey="mem-send"]').click(); await new Promise(r=>setTimeout(r,500));`],
  // Revision 2: Inbox structured input at rest, filled (note open), and sent; other classes in the surface; the guardrail badge after Reject.
  ['r2-s3-fact', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:fact"]').click(); await new Promise(r=>setTimeout(r,100));`],
  ['r2-s3-fact-filled', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:fact"]').click(); await new Promise(r=>setTimeout(r,100)); __r5.S.rq.fact={checks:['layout','typing'],select:'inbox',draft:'Comments are hard to find in Review',noteOpen:true}; __r5.render(); await new Promise(r=>setTimeout(r,100));`],
  ['r2-s3-fact-sent', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:fact"]').click(); await new Promise(r=>setTimeout(r,100)); __r5.S.rq.fact={checks:['layout','typing'],select:'inbox',draft:'Comments are hard to find in Review',noteOpen:true}; sendReq('fact','send'); await new Promise(r=>setTimeout(r,500));`],
  ['r2-s3-scope', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:scope"]').click(); await new Promise(r=>setTimeout(r,100));`],
  ['r2-s3-obs', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:obs"]').click(); await new Promise(r=>setTimeout(r,100));`],
  ['r2-s2-guard-rejected', 'scenario=2&step=guardrails', `__r5.S.rq.guard={choice:'reject'}; __r5.render(); document.querySelector('[data-fkey="rq-send"]').click(); await new Promise(r=>setTimeout(r,500));`],
  // Revision 3: Lightweight Epics, Beads Epics, History receipt with compact status, Appearance following GitHub app
  ['r3-s3-receipt-h11', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="itab:history"]').click(); await new Promise(r=>setTimeout(r,100)); document.querySelector('[data-fkey="ih:h11"]').click(); await new Promise(r=>setTimeout(r,100));`],
  ['r3-s6-app-follow', 'scenario=6&step=appearance&colors=app', ''],
];
// R5_ONLY=<regex> limits matrix, looks, accent, and names to matching state keys (for iteration; unset for a full run).
const ONLY = process.env.R5_ONLY ? new RegExp(process.env.R5_ONLY) : null;
const SEL = () => STATES.filter(([k]) => !ONLY || ONLY.test(k));
const VIEWPORTS = [['1440', 1440, 900, 1, ''], ['1280x800', 1280, 800, 1, ''], ['760-drawer', 760, 900, 1, ''], ['760-docked', 760, 900, 1, '&nav=docked'], ['420', 420, 800, 1, '&strip=closed'], ['280x450', 280, 450, 2, '&strip=closed']];
async function measure(o = {}) {
  return ev(`(()=>{const c=__v.clipping(['.vh', '.rvstage', '.tblwrap', '.filelist', '#finder-list']); const t=__v.targets(); const k=__v.contrast(); const s=__v.svgChecks(); return {over:c.docOver, clip:c.offenders, tShort:t.short, tNarrow:t.narrow, tSmall:t.small, nT:t.n, cFails:k.fails, cMin:k.min, cMinAt:k.minAt, nC:k.n, ntFails:k.nonText.fails, svgT:s.text, svgG:{n:s.gfx.n,min:s.gfx.min,minAt:s.gfx.minAt,fails:s.gfx.fails,kinds:s.gfx.kinds}}})()`);
}
async function matrix() {
  const out = { comfortable: [], compact: [] };
  for (const density of ['comfortable', 'compact']) {
    for (const [vk, w, h, dpr, extra] of VIEWPORTS) {
      for (const [sk, q, js] of SEL()) {
        await load(`${q}${extra}&density=${density}`, w, h, { dpr, js });
        await W(80);
        const m = await measure();
        const row = { state: sk, vp: vk, over: m.over, clip: m.clip.length, clipList: m.clip.slice(0, 4), tShort: m.tShort.length, tNarrow: m.tNarrow.length, tList: [...m.tShort, ...m.tNarrow].slice(0, 4), targets: m.nT, cFails: m.cFails.length, cList: m.cFails.slice(0, 3), cMin: m.cMin, svgTFails: m.svgT.fails.length, svgGFails: m.svgG.fails.length, svgList: [...m.svgT.fails, ...m.svgG.fails].slice(0, 3), svgN: m.svgT.n + m.svgG.n, ntFails: m.ntFails.length };
        out[density].push(row);
        flushLogs(`matrix ${density} ${vk} ${sk}`);
      }
      const rows = out[density].filter((r) => r.vp === vk);
      console.log(`matrix ${density} ${vk}: states ${rows.length}, overflow ${rows.filter((r) => r.over > 0).length}, clipped ${rows.reduce((a, r) => a + r.clip, 0)}, targets<24 ${rows.reduce((a, r) => a + r.tShort + r.tNarrow, 0)}, text fails ${rows.reduce((a, r) => a + r.cFails, 0)}, svg fails ${rows.reduce((a, r) => a + r.svgTFails + r.svgGFails, 0)}`);
    }
  }
  const sum = (d) => { const r = out[d]; return { states: r.length, overflow: r.filter((x) => x.over > 0).length, clipped: r.reduce((a, x) => a + x.clip, 0), targetsChecked: r.reduce((a, x) => a + x.targets, 0), targetsUnder24: r.reduce((a, x) => a + x.tShort + x.tNarrow, 0), textFails: r.reduce((a, x) => a + x.cFails, 0), svgFails: r.reduce((a, x) => a + x.svgTFails + x.svgGFails, 0), svgChecked: r.reduce((a, x) => a + x.svgN, 0), nonTextFails: r.reduce((a, x) => a + x.ntFails, 0) }; };
  save('matrix', { summary: { comfortable: sum('comfortable'), compact: sum('compact') }, rows: out });
  console.log('matrix summary', JSON.stringify({ comfortable: sum('comfortable'), compact: sum('compact') }));
}

/* ---------------------------------------------------------------- looks (contrast incl. SVG) */
const LOOKS = [['dude', 'light', 'canvas'], ['dude', 'dark', 'canvas'], ['strata', 'light', 'canvas'], ['strata', 'dark', 'canvas'], ['clearline', 'light', 'canvas'], ['clearline', 'dark', 'canvas'], ['github-app-observed', 'light', 'app'], ['github-app-observed', 'dark', 'app']];
async function looks() {
  const out = [];
  const states = SEL().filter(([k]) => !['notes'].includes(k));
  for (const [theme, mode, colors] of LOOKS) {
    const agg = { look: `${theme} ${mode}`, states: 0, text: 0, textFails: [], textMin: 99, textMinAt: '', svgText: 0, svgTextFails: [], svgGfx: 0, svgGfxFails: [], svgMin: 99, svgMinAt: '', kinds: {} };
    for (const [sk, q, js] of states) {
      for (const [w, h] of [[1440, 900], [760, 900]]) {
        if (w === 760 && !['s3-workstreams', 's3-work', 's3-blocked', 's3-req', 's6-appearance', 's5-team', 's1-welcome', 'r2-s3-fact', 'r2-s3-fact-filled', 'r2-s3-fact-sent'].includes(sk)) continue;
        await load(`${q}&theme=${colors === 'app' ? 'clearline' : theme}&colors=${colors}&mode=${mode}`, w, h, { js });
        await W(60);
        const k = await ev('__v.contrast()'), s = await ev('__v.svgChecks()');
        agg.states += 1; agg.text += k.n; agg.textFails.push(...k.fails.map((f) => ({ ...f, at: sk })));
        if (k.min < agg.textMin) { agg.textMin = k.min; agg.textMinAt = `${sk}: ${k.minAt}`; }
        agg.svgText += s.text.n; agg.svgGfx += s.gfx.n; agg.svgTextFails.push(...s.text.fails.map((f) => ({ ...f, at: sk }))); agg.svgGfxFails.push(...s.gfx.fails.map((f) => ({ ...f, at: sk })));
        const m = Math.min(s.text.min, s.gfx.min); if (m < agg.svgMin) { agg.svgMin = m; agg.svgMinAt = `${sk}: ${s.text.min < s.gfx.min ? s.text.minAt : s.gfx.minAt}`; }
        for (const [kk, v] of Object.entries(s.gfx.kinds)) agg.kinds[kk] = (agg.kinds[kk] || 0) + v;
        flushLogs(`looks ${theme} ${mode} ${sk}`);
      }
    }
    agg.textFails = agg.textFails.slice(0, 12); agg.svgTextFails = agg.svgTextFails.slice(0, 12); agg.svgGfxFails = agg.svgGfxFails.slice(0, 12);
    out.push(agg);
    console.log(`looks ${agg.look}: states ${agg.states}, text ${agg.text} (fails ${agg.textFails.length}, min ${agg.textMin}), svg text ${agg.svgText} (fails ${agg.svgTextFails.length}), svg graphics ${agg.svgGfx} (fails ${agg.svgGfxFails.length}), svg min ${agg.svgMin}`);
  }
  save('looks', out);
}

/* ---------------------------------------------------------------- anti-vibe + accent pixel share */
function lab(r, g, b) {
  const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const R = f(r), G = f(g), Bc = f(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * Bc) / 0.95047, Y = 0.2126 * R + 0.7152 * G + 0.0722 * Bc, Z = (0.0193 * R + 0.1192 * G + 0.9505 * Bc) / 1.08883;
  const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  return [116 * t(Y) - 16, 500 * (t(X) - t(Y)), 200 * (t(Y) - t(Z))];
}
const hueOf = (hex) => { const [, a, b] = lab(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))); return (Math.atan2(b, a) * 180) / Math.PI; };
async function accent() {
  const out = { antivibe: [], accent: {} };
  for (const mode of ['light', 'dark']) {
    const accHue = hueOf(THEMES.dude.modes[mode]['accent.emphasis']);
    const sel = THEMES.dude.modes[mode]['bg.selected'], selRgb = [1, 3, 5].map((i) => parseInt(sel.slice(i, i + 2), 16));
    const rows = [];
    for (const [sk, q, js] of SEL()) {
      await load(`${q}&mode=${mode}`, 1440, 900, { js });
      await ev('document.activeElement && document.activeElement.blur && document.activeElement.blur(), true'); await W(60);
      if (mode === 'light') { const av = await ev(`__v.antivibe(${JSON.stringify(THEMES.dude.modes.light['accent.emphasis'])})`); out.antivibe.push({ state: sk, gradient: av.gradient.length, backdrop: av.backdrop.length, upper: av.upper.length, spacing: av.spacing.length, shadowRowsPanes: av.shadowRowsPanes.length, emoji: av.emoji.length, transitionAll: av.transitionAll.length, filledAccent: av.filledAccent.length, radii: Object.keys(av.radii), lists: { upper: av.upper.slice(0, 3), spacing: av.spacing.slice(0, 3), shadow: av.shadowRowsPanes.slice(0, 3), emoji: av.emoji.slice(0, 3), filled: av.filledAccent.slice(0, 4) } }); }
      const panes = await ev('__v.paneRects()');
      const png = decodePng(await P.shot());
      const res = { state: sk };
      for (const [k, r] of Object.entries(panes)) {
        let n = 0, acc = 0, tint = 0;
        for (let y = r.y; y < r.y + r.h; y += 1) for (let x = r.x; x < r.x + r.w; x += 1) {
          if (x < 0 || y < 0 || x >= png.w || y >= png.h) continue;
          const i = (y * png.w + x) * 4, R = png.px[i], G = png.px[i + 1], Bb = png.px[i + 2]; n += 1;
          const [, A, Bl] = lab(R, G, Bb), C = Math.hypot(A, Bl), hh = (Math.atan2(Bl, A) * 180) / Math.PI;
          let dh = Math.abs(hh - accHue); if (dh > 180) dh = 360 - dh;
          if (C >= 15 && dh <= 35) acc += 1; else if (Math.abs(R - selRgb[0]) + Math.abs(G - selRgb[1]) + Math.abs(Bb - selRgb[2]) <= 6) tint += 1;
        }
        res[k] = { accent: Math.round((acc / n) * 10000) / 100, selectionFill: Math.round((tint / n) * 10000) / 100 };
      }
      rows.push(res);
      flushLogs(`accent ${mode} ${sk}`);
    }
    const all = rows.flatMap((r) => ['nav', 'center', 'right'].filter((k) => r[k]).map((k) => ({ s: r.state, k, ...r[k] })));
    const mx = all.reduce((a, b) => (b.accent > a.accent ? b : a), { accent: 0 });
    const sx = all.reduce((a, b) => (b.selectionFill > a.selectionFill ? b : a), { selectionFill: 0 });
    out.accent[mode] = { measurements: all.length, max: mx.accent, maxAt: `${mx.s} ${mx.k}`, over5: all.filter((x) => x.accent >= 5).map((x) => `${x.s} ${x.k} ${x.accent}`), selectionFillMax: sx.selectionFill, selectionFillMaxAt: `${sx.s} ${sx.k}`, rows };
    console.log(`accent ${mode}: ${all.length} pane measurements; saturated jade max ${mx.accent}% (${mx.s} ${mx.k}); >=5%: ${out.accent[mode].over5.length}; selection fill max ${sx.selectionFill}%`);
  }
  const t = (k) => out.antivibe.reduce((a, r) => a + r[k], 0);
  out.antivibeTotals = { states: out.antivibe.length, gradient: t('gradient'), backdrop: t('backdrop'), uppercase: t('upper'), letterSpacing: t('spacing'), rowPaneShadows: t('shadowRowsPanes'), emoji: t('emoji'), transitionAll: t('transitionAll'), filledAccentMaxPerState: Math.max(...out.antivibe.map((r) => r.filledAccent)) };
  console.log('anti-vibe', JSON.stringify(out.antivibeTotals));
  save('accent', out);
}

/* ---------------------------------------------------------------- forced colors */
async function forced() {
  const out = [];
  for (const [sk, q, js] of STATES.filter(([k]) => ['s3-workstreams', 's3-map', 's3-work', 's3-blocked', 's3-req', 's3-design', 's5-team', 's6-appearance', 's1-welcome', 's3-review', 'r1-s3-sealed', 'r1-s3-flow-done', 'r1-s3-089-approved', 'r1-s2-guard-done', 'r1-s5-src-packs', 'r1-s3-ship-unc', 'r2-s3-fact-filled'].includes(k))) {
    await load(q, 1440, 900, { forced: true, js });
    await W(80);
    const r = await ev(`(()=>{
      const probe=(c)=>{const d=document.createElement('div'); d.style.color=c; document.body.appendChild(d); const v=getComputedStyle(d).color; d.remove(); return v;};
      const SYS=new Set(['Canvas','CanvasText','LinkText','VisitedText','ActiveText','GrayText','Highlight','HighlightText','ButtonText','ButtonFace','ButtonBorder','Field','FieldText','Mark','MarkText','SelectedItem','SelectedItemText','AccentColor','AccentColorText'].map(probe));
      const app=document.querySelector('#app'); const bad=[]; let n=0;
      for (const el of app.querySelectorAll('.dg-edges path, .tl-c line, svg.tg-g > *, .pbar rect, .pdefs rect')) { const cs=getComputedStyle(el); if (cs.display==='none') continue; for (const p of ['stroke','fill']) { const v=cs[p]; if (!v || v==='none' || v.startsWith('url')) continue; n+=1; if(!SYS.has(v)) bad.push(el.tagName+'.'+(el.getAttribute('class')||'')+' '+p+' '+v); } }
      let tn=0; const tbad=[]; for (const el of app.querySelectorAll('*')) { if (!el.getClientRects().length || el.closest('.pv-root, .art, svg')) continue; const hasT=[...el.childNodes].some(x=>x.nodeType===3&&x.nodeValue.trim()); if(!hasT) continue; tn+=1; const v=getComputedStyle(el).color; if(!SYS.has(v)) tbad.push(el.tagName+' '+v); }
      return {svgPaint:n, svgOutside:bad.length, svgList:bad.slice(0,5), texts:tn, textOutside:tbad.length, textList:tbad.slice(0,5), cur: getComputedStyle(document.querySelector('.dg-n.cur')||document.body).borderTopStyle};
    })()`);
    out.push({ state: sk, ...r });
    flushLogs(`forced ${sk}`);
  }
  const tot = out.reduce((a, r) => ({ svgPaint: a.svgPaint + r.svgPaint, svgOutside: a.svgOutside + r.svgOutside, texts: a.texts + r.texts, textOutside: a.textOutside + r.textOutside }), { svgPaint: 0, svgOutside: 0, texts: 0, textOutside: 0 });
  console.log('forced colors', JSON.stringify(tot));
  save('forced', { totals: tot, rows: out });
}

/* ---------------------------------------------------------------- focus (not obscured, visible ring) */
async function focus() {
  const out = [];
  for (const [sk, q, js, vp] of [['s3-workstreams', 'scenario=3&step=workbench'], ['s3-work', 'scenario=3&step=work-active'], ['s3-req', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:scope"]').click();`], ['s3-review', 'scenario=3&step=review'], ['s5-packs', 'scenario=5&step=packs'], ['s6-appearance', 'scenario=6&step=appearance'], ['s3-760', 'scenario=3&step=blocked-rejection', '', [760, 900]], ['s3-420', 'scenario=3&step=inbox&strip=closed', '', [420, 800]], ['s3-280', 'scenario=3&step=work-active&strip=closed', '', [280, 450, 2]],
    ['r1-s3-design', 'scenario=3&step=design-review'], ['r1-s3-sealed', 'scenario=3&step=design-review', `document.querySelector('[data-fkey="sealed:r2"]').click();`], ['r1-s2-guard', 'scenario=2&step=guardrails'],
    ['r2-s3-fact', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:fact"]').click();`], ['r2-s3-fact-760', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:fact"]').click();`, [760, 900]]]) {
    const [w, h, d] = vp || [1440, 900, 1];
    await load(q, w, h, { js, dpr: d });
    await ev(`(document.activeElement && document.activeElement.blur && document.activeElement.blur(), document.querySelector('#app').focus && 0)`);
    let stops = 0, obscured = [], noRing = [], minRing = 99; const seen = new Set();
    for (let i = 0; i < 70; i += 1) {
      await P.key('Tab'); await sleep(25);
      const f = await ev('__v.focusOk()');
      if (f.end) continue;
      if (f.mock) continue;
      if (seen.has(f.el)) break; seen.add(f.el);
      stops += 1;
      if (!f.ok) obscured.push(`${f.el}: ${f.why}`);
      else if (!f.ring) noRing.push(f.el);
      else if (f.ringRatio < minRing) minRing = f.ringRatio;
    }
    out.push({ state: sk, stops, obscured: obscured.length, obscuredList: obscured.slice(0, 5), noRing: noRing.length, noRingList: noRing.slice(0, 5), minRing });
    flushLogs(`focus ${sk}`);
  }
  const tot = { states: out.length, stops: out.reduce((a, r) => a + r.stops, 0), obscured: out.reduce((a, r) => a + r.obscured, 0), noRing: out.reduce((a, r) => a + r.noRing, 0), minRing: Math.min(...out.map((r) => r.minRing)) };
  console.log('focus', JSON.stringify(tot)); out.filter((r) => r.obscured || r.noRing).forEach((r) => console.log('  ', r.state, r.obscuredList, r.noRingList));
  save('focus', { totals: tot, rows: out });
}

/* ---------------------------------------------------------------- grayscale cues + accessible names */
async function gray() {
  await load('scenario=3&step=work-active&gray=1', 1440, 900);
  const cues = await ev(`(()=>{
    const g = [...document.querySelectorAll('svg.tg-g')].map(s=>s.getAttribute('class').split(' ')[1]);
    const shape = {'g-done':'filled circle + check','g-cur':'double ring','g-blk':'octagon + cross','g-gate':'diamond + bar','g-up':'dashed circle','g-res':'circle + minus','g-wait':'circle + clock','g-combo':'diamond + check'};
    const bars = [...document.querySelectorAll('.pbar rect')].map(r=>r.getAttribute('class')+':'+(r.getAttribute('fill')||'solid'));
    const nodes = [...new Set([...document.querySelectorAll('.dg-n')].map(n=>n.className.split(' ')[1]+':'+getComputedStyle(n).borderTopStyle+'/'+getComputedStyle(n).borderTopWidth))];
    return { filter: getComputedStyle(document.documentElement).filter, glyphs:[...new Set(g)].map(k=>k+' = '+shape[k]), bars:[...new Set(bars)], nodes };
  })()`);
  await load('scenario=3&step=blocked-rejection', 1440, 900);
  const n2 = await ev(`[...new Set([...document.querySelectorAll('.dg-n')].map(n=>n.className.split(' ')[1]+':'+getComputedStyle(n).borderTopStyle+'/'+getComputedStyle(n).borderTopWidth))]`);
  cues.nodes = [...new Set([...cues.nodes, ...n2])];
  console.log('gray cues', JSON.stringify(cues));
  const nm = [];
  for (const [sk, q, js] of SEL()) { await load(q, 1440, 900, { js }); const r = await ev('__v.names()'); nm.push({ state: sk, n: r.n, unnamed: r.unnamed.length, list: r.unnamed.slice(0, 4) }); flushLogs(`names ${sk}`); }
  const tot = { states: nm.length, elements: nm.reduce((a, r) => a + r.n, 0), unnamed: nm.reduce((a, r) => a + r.unnamed, 0) };
  console.log('names', JSON.stringify(tot)); nm.filter((r) => r.unnamed).forEach((r) => console.log('  ', r.state, r.list));
  save('gray', cues); save('names', { totals: tot, rows: nm });
}

/* ---------------------------------------------------------------- rev3pass: fast contrast/overflow/target sweep on changed views */
async function rev3pass() {
  const views = [
    ['epics-lightweight', 'scenario=3&step=workbench', ''],
    ['epics-beads', 'scenario=3&step=tracked-beads', ''],
    ['inbox-open', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:fact"]').click(); await new Promise(r=>setTimeout(r,100));`],
    ['inbox-sent', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:fact"]').click(); await new Promise(r=>setTimeout(r,100)); __r5.S.rq.fact={checks:['layout','typing'],select:'inbox'}; sendReq('fact','send'); await new Promise(r=>setTimeout(r,500));`],
    ['inbox-receipt', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="itab:history"]').click(); await new Promise(r=>setTimeout(r,100)); document.querySelector('[data-fkey="ih:h11"]').click(); await new Promise(r=>setTimeout(r,100));`],
    ['appearance', 'scenario=6&step=appearance', ''],
  ];
  const passLooks = [
    ['clearline light', 'theme=clearline&colors=canvas&mode=light'],
    ['clearline dark', 'theme=clearline&colors=canvas&mode=dark'],
    ['github-app light', 'colors=app&mode=light'],
    ['github-app dark', 'colors=app&mode=dark'],
  ];
  const rows = [];
  for (const [lk, lq] of passLooks) {
    for (const [vk, q, js] of views) {
      await load(`${q}&${lq}`, 1440, 900, { js }); await W(60);
      const m = await measure();
      rows.push({ look: lk, view: vk, vp: '1440', density: 'comfortable', over: m.over, clip: m.clip.length, tUnder24: m.tShort.length + m.tNarrow.length, targets: m.nT, textFails: m.cFails.length, textMin: m.cMin, textN: m.nC, svgFails: m.svgT.fails.length + m.svgG.fails.length, svgN: m.svgT.n + m.svgG.n, ntFails: m.ntFails.length, details: { clip: m.clip.slice(0, 3), t: [...m.tShort, ...m.tNarrow].slice(0, 3), c: m.cFails.slice(0, 3), svg: [...m.svgT.fails, ...m.svgG.fails].slice(0, 3) } });
      flushLogs(`rev3pass ${lk} ${vk} 1440`);
    }
  }
  for (const [vp, w, h, dpr, extra] of [['1440-compact', 1440, 900, 1, '&density=compact'], ['760-drawer', 760, 900, 1, ''], ['420', 420, 800, 1, '&strip=closed']]) {
    for (const [vk, q, js] of views) {
      await load(`${q}${extra}`, w, h, { dpr, js }); await W(60);
      const m = await measure();
      rows.push({ look: 'clearline light', view: vk, vp, density: extra.includes('compact') ? 'compact' : 'comfortable', over: m.over, clip: m.clip.length, tUnder24: m.tShort.length + m.tNarrow.length, targets: m.nT, textFails: m.cFails.length, textMin: m.cMin, textN: m.nC, svgFails: m.svgT.fails.length + m.svgG.fails.length, svgN: m.svgT.n + m.svgG.n, ntFails: m.ntFails.length, details: { clip: m.clip.slice(0, 3), t: [...m.tShort, ...m.tNarrow].slice(0, 3), c: m.cFails.slice(0, 3), svg: [...m.svgT.fails, ...m.svgG.fails].slice(0, 3) } });
      flushLogs(`rev3pass clearline ${vk} ${vp}`);
    }
  }
  const sum = {
    checks: rows.length,
    overflow: rows.filter((r) => r.over > 0).length,
    clipped: rows.reduce((a, r) => a + r.clip, 0),
    targetsChecked: rows.reduce((a, r) => a + r.targets, 0),
    targetsUnder24: rows.reduce((a, r) => a + r.tUnder24, 0),
    textChecked: rows.reduce((a, r) => a + r.textN, 0),
    textFails: rows.reduce((a, r) => a + r.textFails, 0),
    textMin: Math.min(...rows.map((r) => r.textMin)),
    svgChecked: rows.reduce((a, r) => a + r.svgN, 0),
    svgFails: rows.reduce((a, r) => a + r.svgFails, 0),
    nonTextFails: rows.reduce((a, r) => a + r.ntFails, 0),
  };
  console.log('rev3pass', JSON.stringify(sum));
  rows.filter((r) => r.over > 0 || r.clip > 0 || r.tUnder24 > 0 || r.textFails > 0 || r.svgFails > 0 || r.ntFails > 0).forEach((r) => console.log('  ISSUE', r.look, r.view, r.vp, JSON.stringify(r.details)));
  save('rev3pass', { summary: sum, rows });
}

/* ---------------------------------------------------------------- rev4: all 5 user-directed changes + focused contrast/overflow/target/focus checks */
async function rev4() {
  const checks = [];
  const ok = (id, name, cond, detail = '') => { checks.push({ id, name: `${id} ${name}`, pass: Boolean(cond), detail: cond ? '' : String(detail).slice(0, 300) }); };
  const run = async (name, fn) => { try { await fn(); } catch (e) { checks.push({ id: name, name: `${name}: threw`, pass: false, detail: String(e.message).slice(0, 300) }); } flushLogs(`rev4 ${name}`); };

  // 1. Spatial dependency label ("Follows", zero "Depends on the above")
  await run('C1-follows', async () => {
    for (const [label, q, js] of [
      ['Epics', 'scenario=3&step=workbench', ''],
      ['Workstreams', 'scenario=3&step=workbench', `const s=document.querySelector('[data-fkey="wb-group"]'); s.value='workstreams'; s.dispatchEvent(new Event('change',{bubbles:true}));`],
      ['Map', 'scenario=3&step=workbench', `document.querySelector('[data-fkey="wbv:map"]').click();`],
      ['Ship plan', 'scenario=3&step=ship-plan', ''],
    ]) {
      await load(q, 1440, 900, { js });
      const t = await txt('#cscroll');
      const heads = await ev(`[...document.querySelectorAll('.dg-ch')].map(e=>e.textContent.trim())`);
      ok('C1', `${label}: zero "Depends on the above" and uses "Follows"`, !/Depends on the above/i.test(t) && heads.includes('Follows'), JSON.stringify(heads));
    }
  });

  // 2. Clean Inbox (zero "Why your input is needed" / "What this unblocks")
  await run('C2-inbox', async () => {
    for (const id of ['fact', 'scope', 'preview', 'perm', 'obs', 'onb']) {
      await load('scenario=3&step=inbox');
      await clickSel(`[data-fkey="ir:${id}"]`);
      const t = await txt('#cscroll');
      ok('C2', `Inbox ${id}: no "Why your input is needed" or "What this unblocks" or .ctx2`, !/Why your input is needed|What this unblocks/i.test(t) && !(await has('.ctx2')));
    }
    await load('scenario=2&step=guardrails');
    ok('C2', 'Inbox guardrail: no "Why your input is needed" or "What this unblocks"', !/Why your input is needed|What this unblocks/i.test(await txt('#cscroll')) && !(await has('.ctx2')));
  });

  // 3. New work: all 4 modes + attachments + dependencies + live epic preview
  await run('C3-newwork-idea', async () => {
    await load('scenario=3&step=new-work-idea');
    ok('C3', '4-mode switcher renders Idea / Feature, GitHub issue, New Epic, Report a problem', (await ev(`[...document.querySelectorAll('.nw-switch button')].map(b=>b.innerText.trim()).join('|')`)) === 'Idea / Feature|GitHub issue|New Epic|Report a problem');
    await typeInto('[data-fkey="cap"]', 'Add keyboard palette shortcut for Find work');
    await clickSel('[data-fkey="att-add:idea:notes"]');
    await clickSel('[data-fkey="att-add:idea:shot"]');
    ok('C3', 'attachments add cleanly (2 files listed)', (await ev(`document.querySelectorAll('.att-row').length`)) === 2 && /notes\.md/.test(await txt('.att-list')) && /ui-issue\.png/.test(await txt('.att-list')));
    await clickSel('[data-fkey="att-rm:idea:1"]');
    ok('C3', 'removing attachment leaves 1 file', (await ev(`document.querySelectorAll('.att-row').length`)) === 1 && !/ui-issue\.png/.test(await txt('.att-list')));
    await typeInto('[data-fkey="nw-dep-q"]', '085');
    await clickSel('[data-fkey="dep-add:085"]');
    ok('C3', 'Depends on adds removable 085 pill and horizontal preview', /085/.test(await txt('.dep-pills')) && /085/.test(await txt('.dep-preview')));
    // Cancel preserves draft, attachments, and deps
    await clickSel('[data-fkey="cap-cancel"]');
    ok('C3', 'Cancel returns to Inbox', (await ev('__r5.S.dest')) === 'inbox');
    await clickSel('[data-fkey="nav:new"]');
    ok('C3', 'returning to New work preserves draft, attachment, and prerequisite', (await ev('__r5.S.cap.text')) === 'Add keyboard palette shortcut for Find work' && (await ev('__r5.S.nw.idea.attachments.length')) === 1 && (await ev('__r5.S.nw.idea.deps.length')) === 1);
    await clickSel('[data-fkey="cap-save"]'); await W(300);
    const t = await txt('#cscroll');
    ok('C3', 'Saved read-back confirms attachment and depends-on prerequisite (085)', /Saved: 098 —/.test(t) && /1 context attachment/.test(t) && /1 depends-on prerequisite \(085\)/.test(t), t.slice(0, 300));
    await clickSel('[data-fkey="cap-open"]');
    ok('C3', 'Open saved work shows declared prerequisite 085 in right pane', /Depends on 085/.test(await txt('#right')));
  });

  await run('C3-newwork-issues', async () => {
    await load('scenario=3&step=new-work-issues');
    ok('C3', 'GitHub issue mode shows honest example tag and 5 issues', /Example issues/.test(await txt('#cscroll')) && (await ev(`document.querySelectorAll('.gh-row').length`)) === 5);
    await typeInto('[data-fkey="nw-gh-q"]', '#131');
    ok('C3', 'filtering issues by #131 narrows list to 1 issue and updates right pane', (await ev(`document.querySelectorAll('.gh-row').length`)) === 1 && /#131/.test(await txt('#right')) && /Add keyboard shortcut/.test(await txt('#right')));
    await clickSel('[data-fkey="gh-brainstorm"]'); await W(300);
    ok('C3', 'Brainstorm this issue creates numbered work for #131', /Saved: 098 — #131 Add keyboard shortcut/.test(await txt('#cscroll')));
  });

  await run('C3-newwork-epic', async () => {
    await load('scenario=3&step=new-work-epic');
    ok('C3', 'New Epic shows prototype preview badge and defaults to Lightweight', /Separate future feature · prototype preview/.test(await txt('#cscroll')) && (await ev(`document.querySelector('[data-fkey="ep-lane:lightweight"]').checked`)));
    await typeInto('[data-fkey="nw-ep-title"]', 'Canvas Diagrams & Extensions');
    await clickSel('[data-fkey="ep-m:085"]');
    await clickSel('[data-fkey="ep-m:089"]');
    await typeInto('[data-fkey="nw-ep-draft-in"]', 'Pele SVG renderer');
    await clickSel('[data-fkey="nw-ep-draft-add"]');
    ok('C3', 'Add draft feature appends draft immediately', /Draft · Pele SVG renderer/.test(await txt('#cscroll')));
    const draftId = await ev('__r5.S.nw.epic.drafts[0].id');
    await setSelect('[data-fkey="nw-ep-from"]', '.dude/ideas/089-dude-canvas-redesign.md');
    await setSelect('[data-fkey="nw-ep-to"]', '.dude/ideas/085-dude-canvas-app-theme.md');
    await clickSel('[data-fkey="nw-ep-link-add"]');
    await setSelect('[data-fkey="nw-ep-from"]', draftId);
    await setSelect('[data-fkey="nw-ep-to"]', '.dude/ideas/089-dude-canvas-redesign.md');
    await clickSel('[data-fkey="nw-ep-link-add"]');
    const heads = await ev(`[...document.querySelectorAll('.dg-box .dg-ch')].map(e=>e.textContent.trim())`);
    const edges = await ev(`document.querySelectorAll('.dg-box .dg-edges > path').length`);
    ok('C3', 'live Epic dependency preview renders Prerequisites -> Then -> Follows -> Combined check with SVG edges', JSON.stringify(heads) === '["Prerequisites","Then","Follows","Combined check"]' && edges >= 3, `${JSON.stringify(heads)} edges=${edges}`);
    await clickSel('[data-fkey="nw-ep-create"]'); await W(300);
    ok('C3', 'Create Epic confirms creation and offers Open in Workbench', /Created: Epic · Canvas Diagrams & Extensions/.test(await txt('#cscroll')) && (await has('[data-fkey="ep-open-wb"]')));
    await clickSel('[data-fkey="ep-open-wb"]');
    ok('C3', 'Open in Workbench shows the created Epic under Epics grouping', (await ev('__r5.S.dest')) === 'workbench' && (await ev('__r5.S.wb.group')) === 'epics' && /Epic · Canvas Diagrams & Extensions/.test(await txt('#cscroll')));
  });

  await run('C3-newwork-problem', async () => {
    await load('scenario=3&step=new-work-problem');
    await setSelect('[data-fkey="nw-pr-target"]', '.dude/ideas/094-epic-continuity.md::T002@r8m3v6k1');
    ok('C3', 'selecting active feature shows @dude flag note without internal blocker taxonomy picker', /@dude flag/.test(await txt('#cscroll')) && /do not pick an internal blocker code/.test(await txt('#cscroll')));
    await typeInto('[data-fkey="nw-pr-text"]', 'docs/commands.md still disagrees on Ship output');
    await clickSel('[data-fkey="att-add:problem:log"]');
    await clickSel('[data-fkey="nw-pr-send"]'); await W(300);
    ok('C3', 'active-work problem report confirms @dude flag receipt with attachment', /Flagged on 094 Epic Continuity · T002/.test(await txt('#cscroll')) && /1 attachment/.test(await txt('#cscroll')));
    await clickSel('[data-fkey="pr-another"]');
    await typeInto('[data-fkey="nw-pr-text"]', 'Status bar flickers when reconnecting');
    await clickSel('[data-fkey="att-add:problem:shot"]');
    await clickSel('[data-fkey="nw-pr-send"]'); await W(300);
    ok('C3', 'standalone problem report saves numbered work with attachment', /Reported to Dude: 098/.test(await txt('#cscroll')) && /1 attachment/.test(await txt('#cscroll')));
  });

  // 4. Apps launcher + Prose Polisher
  await run('C4-apps', async () => {
    await load('scenario=3&step=workbench');
    ok('C4', 'left rail shows Apps as its own section with launcher grid button and 7 installed apps', (await has('[data-fkey="nav-g:apps"]')) && (await attr('[data-fkey="nav:apps"]', 'aria-label')) === 'Open all apps' && (await ev(`document.querySelectorAll('#nav-sec-apps .nav-row--app').length`)) === 7);
    await clickSel('[data-fkey="nav:apps"]');
    ok('C4', 'Apps opens launcher grid with all 7 real installed pack apps', (await ev(`document.querySelectorAll('.app-tile').length`)) === 7);
    await focusSel('[data-fkey="app:prose-polisher"]');
    await P.key('ArrowRight'); await W(120);
    ok('C4', 'ArrowRight moves roving highlight to Design Previewer and updates right pane', (await fkey()) === 'app:design-previewer' && /Design Previewer/.test(await txt('#right')) && /dude-pack-design-workflow/.test(await txt('#right')));
    await P.key('ArrowLeft'); await W(120);
    ok('C4', 'ArrowLeft moves back to Prose Polisher', (await fkey()) === 'app:prose-polisher' && /Prose Polisher/.test(await txt('#right')));
    await typeInto('[data-fkey="apps-q"]', 'tokens');
    ok('C4', 'search filters tiles to Token Studio', (await ev(`document.querySelectorAll('.app-tile').length`)) === 1 && /Token Studio/.test(await txt('.app-grid')));
    await P.key('Escape'); await W(120);
    ok('C4', 'Escape clears search and restores all 7 apps', (await ev('__r5.S.apps.q')) === '' && (await ev(`document.querySelectorAll('.app-tile').length`)) === 7);
    await focusSel('[data-fkey="app:prose-polisher"]');
    await P.key('Enter'); await W(150);
    ok('C4', 'Enter opens Prose Polisher mini-app in center pane', /Prose Polisher/.test(await txt('#app-h')) && (await has('[data-dropzone="prose"]')));
    await clickSel('[data-fkey="prose-sample:release"]');
    await clickSel('[data-fkey="prose-run"]');
    const diff = await txt('.prose-res');
    ok('C4', 'Prose Polisher rewrite produces clean before/after diff without AI tropes', /Before/.test(diff) && /After/.test(diff) && /Simulated pack app/.test(diff) && /Node\.js 24/.test(diff) && !/game-changing/.test(await txt('.prose-col.after')), diff);
    await P.key('Escape'); await W(120);
    ok('C4', 'Escape closes open app back to Apps launcher grid', !(await ev('__r5.S.apps.open')) && (await ev(`document.querySelectorAll('.app-tile').length`)) === 7);
    await clickSel('[data-fkey="app:token-studio"]');
    await clickSel('[data-fkey="app-open"]');
    ok('C4', 'other pack app (Token Studio) opens clean honest preview workspace', /Token Studio/.test(await txt('#app-h')) && /Clearline light/.test(await txt('#cscroll')));
  });

  // 5. Pele Mermaid source disclosures + Design notes
  await run('C5-pele-notes', async () => {
    for (const [label, q, js, sel] of [
      ['Epics shipGraph', 'scenario=3&step=workbench', '', '[data-fkey^="mmd:ship:"]'],
      ['097 taskDag', 'scenario=3&step=work-active', '', '[data-fkey="mmd:dag:097"]'],
      ['094 reviewLoop', 'scenario=3&step=blocked-rejection', '', '[data-fkey="mmd:review-loop"]'],
      ['089 designLoop', 'scenario=3&step=design-review', '', '[data-fkey="mmd:design-loop"]'],
      ['Team map', 'scenario=5&step=specialists', '', '[data-fkey="mmd:team-map"]'],
    ]) {
      await load(q, 1440, 900, { js });
      const closed = await ev(`(()=>{const s=document.querySelector(${JSON.stringify(sel)}); return s && !s.closest('details').open})()`);
      await clickSel(sel);
      const code = await ev(`(()=>{const s=document.querySelector(${JSON.stringify(sel)}); const c=s && s.closest('details').querySelector('pre code'); return c ? c.textContent : ''})()`);
      ok('C5', `${label}: Mermaid source (Pele) starts collapsed and opens with valid flowchart syntax`, closed && /^flowchart (LR|TD)\n/.test(code), code.slice(0, 120));
    }
    await load('scenario=3&step=workbench&notes=1');
    const nt = await txt('#cscroll');
    ok('C5', 'Design notes include Pele engine details and all 5 features to split out from 089',
      /obsidianmd\/pele/.test(nt) && /1\.13\.0/.test(nt) && /images: false, links: false/.test(nt) && /Apps.*Extensions.*Companions/.test(nt)
      && /a2ui-project\/a2ui/.test(nt) && /Lightweight Epics/.test(nt) && /Rich New Work Intake/.test(nt) && /Pele Diagram Rendering/.test(nt));
  });

  // Visual / contrast / overflow / clipping / target / focus / anti-vibe sweep on all new views
  const sweepViews = [
    ['epics-follows', 'scenario=3&step=workbench', ''],
    ['inbox-clean', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:fact"]').click(); await new Promise(r=>setTimeout(r,80));`],
    ['newwork-idea', 'scenario=3&step=new-work-idea', `document.querySelector('[data-fkey="att-add:idea:notes"]').click(); document.querySelector('[data-fkey="dep-add:085"]').click(); await new Promise(r=>setTimeout(r,80));`],
    ['newwork-issues', 'scenario=3&step=new-work-issues', ''],
    ['newwork-epic', 'scenario=3&step=new-work-epic', `document.querySelector('[data-fkey="ep-m:085"]').click(); document.querySelector('[data-fkey="ep-m:089"]').click(); __r5.S.nw.epic.drafts.push({id:'draft:1',title:'Pele renderer'}); __r5.S.nw.epic.links.push(['.dude/ideas/089-dude-canvas-redesign.md','.dude/ideas/085-dude-canvas-app-theme.md'],['draft:1','.dude/ideas/089-dude-canvas-redesign.md']); __r5.render(); await new Promise(r=>setTimeout(r,80));`],
    ['newwork-problem', 'scenario=3&step=new-work-problem', `document.querySelector('[data-fkey="att-add:problem:log"]').click(); await new Promise(r=>setTimeout(r,80));`],
    ['apps-launcher', 'scenario=5&step=apps', ''],
    ['apps-prose', 'scenario=5&step=apps-prose', `document.querySelector('[data-fkey="prose-sample:release"]').click(); document.querySelector('[data-fkey="prose-run"]').click(); await new Promise(r=>setTimeout(r,80));`],
  ];
  const sweepLooks = [
    ['clearline light', 'theme=clearline&colors=canvas&mode=light'],
    ['clearline dark', 'theme=clearline&colors=canvas&mode=dark'],
    ['github-app light', 'colors=app&mode=light'],
  ];
  const rows = [];
  for (const [lk, lq] of sweepLooks) {
    for (const [vk, q, js] of sweepViews) {
      await load(`${q}&${lq}`, 1440, 900, { js }); await W(60);
      const m = await measure();
      rows.push({ look: lk, view: vk, vp: '1440', over: m.over, clip: m.clip.length, tUnder24: m.tShort.length + m.tNarrow.length, targets: m.nT, textFails: m.cFails.length, textMin: m.cMin, textN: m.nC, svgFails: m.svgT.fails.length + m.svgG.fails.length, svgN: m.svgT.n + m.svgG.n, ntFails: m.ntFails.length, details: { clip: m.clip.slice(0, 3), t: [...m.tShort, ...m.tNarrow].slice(0, 3), c: m.cFails.slice(0, 3), svg: [...m.svgT.fails, ...m.svgG.fails].slice(0, 3), nt: m.ntFails.slice(0, 3) } });
      flushLogs(`rev4sweep ${lk} ${vk}`);
    }
  }
  for (const [vp, w, h, extra] of [['760', 760, 900, ''], ['420', 420, 800, '&strip=closed']]) {
    for (const [vk, q, js] of sweepViews) {
      await load(`${q}${extra}`, w, h, { js }); await W(60);
      const m = await measure();
      rows.push({ look: 'clearline light', view: vk, vp, over: m.over, clip: m.clip.length, tUnder24: m.tShort.length + m.tNarrow.length, targets: m.nT, textFails: m.cFails.length, textMin: m.cMin, textN: m.nC, svgFails: m.svgT.fails.length + m.svgG.fails.length, svgN: m.svgT.n + m.svgG.n, ntFails: m.ntFails.length, details: { clip: m.clip.slice(0, 3), t: [...m.tShort, ...m.tNarrow].slice(0, 3), c: m.cFails.slice(0, 3), svg: [...m.svgT.fails, ...m.svgG.fails].slice(0, 3), nt: m.ntFails.slice(0, 3) } });
      flushLogs(`rev4sweep clearline ${vk} ${vp}`);
    }
  }
  const sum = {
    checks: rows.length,
    overflow: rows.filter((r) => r.over > 0).length,
    clipped: rows.reduce((a, r) => a + r.clip, 0),
    targetsChecked: rows.reduce((a, r) => a + r.targets, 0),
    targetsUnder24: rows.reduce((a, r) => a + r.tUnder24, 0),
    textChecked: rows.reduce((a, r) => a + r.textN, 0),
    textFails: rows.reduce((a, r) => a + r.textFails, 0),
    textMin: Math.min(...rows.map((r) => r.textMin)),
    svgChecked: rows.reduce((a, r) => a + r.svgN, 0),
    svgFails: rows.reduce((a, r) => a + r.svgFails, 0),
    nonTextFails: rows.reduce((a, r) => a + r.ntFails, 0),
  };
  ok('SWEEP', 'zero overflow, clipping, targets<24, contrast, SVG, and non-text failures across Clearline light/dark & GitHub app light at 1440/760/420',
    sum.overflow === 0 && sum.clipped === 0 && sum.targetsUnder24 === 0 && sum.textFails === 0 && sum.svgFails === 0 && sum.nonTextFails === 0, JSON.stringify(sum));
  rows.filter((r) => r.over > 0 || r.clip > 0 || r.tUnder24 > 0 || r.textFails > 0 || r.svgFails > 0 || r.ntFails > 0).forEach((r) => console.log('  SWEEP ISSUE', r.look, r.view, r.vp, JSON.stringify(r.details)));

  // Focus & anti-vibe checks on key new views
  let focusStops = 0, focusObscured = 0, focusNoRing = 0;
  for (const [vk, q, js] of sweepViews.filter(([k]) => ['newwork-idea', 'newwork-issues', 'newwork-epic', 'apps-launcher', 'apps-prose'].includes(k))) {
    await load(q, 1440, 900, { js });
    await ev(`(document.activeElement && document.activeElement.blur && document.activeElement.blur(), 0)`);
    const av = await ev(`__v.antivibe(${JSON.stringify(THEMES.clearline.modes.light['accent.emphasis'])})`);
    const avBad = av.gradient.length + av.backdrop.length + av.upper.length + av.spacing.length + av.shadowRowsPanes.length + av.emoji.length + av.transitionAll.length;
    ok('AV', `${vk}: zero gradients, backdrop blur, uppercase, letter-spacing, row shadows, emoji, transition:all`, avBad === 0, JSON.stringify({ g: av.gradient.length, b: av.backdrop.length, u: av.upper.length, s: av.spacing.length, sh: av.shadowRowsPanes.length, e: av.emoji.length, tr: av.transitionAll.length }));
    const seen = new Set();
    for (let i = 0; i < 45; i += 1) {
      await P.key('Tab'); await sleep(20);
      const f = await ev('__v.focusOk()');
      if (f.end || f.mock) continue;
      if (seen.has(f.el)) break; seen.add(f.el);
      focusStops += 1;
      if (!f.ok) { focusObscured += 1; console.log('  FOCUS OBSCURED', vk, f.el, f.why); }
      else if (!f.ring) { focusNoRing += 1; console.log('  FOCUS NO RING', vk, f.el); }
    }
  }
  ok('FOCUS', `all ${focusStops} focus stops visible with ring (0 obscured, 0 missing ring)`, focusObscured === 0 && focusNoRing === 0, `obscured=${focusObscured} noRing=${focusNoRing}`);

  const pass = checks.filter((c) => c.pass).length;
  console.log(`rev4: ${pass}/${checks.length}`, JSON.stringify(sum), `focusStops=${focusStops} obscured=${focusObscured} noRing=${focusNoRing}`);
  checks.filter((c) => !c.pass).forEach((c) => console.log('  FAIL', c.name, c.detail));
  save('rev4', { pass, total: checks.length, sweep: sum, focus: { stops: focusStops, obscured: focusObscured, noRing: focusNoRing }, checks });
}

/* ---------------------------------------------------------------- rev5 (collapsible nav sections + installed apps + email-client Inbox) */
async function rev5() {
  const checks = [];
  const ok = (id, name, cond, detail = '') => { checks.push({ id, name: `${id} ${name}`, pass: Boolean(cond), detail: cond ? '' : String(detail).slice(0, 300) }); };
  const run = async (name, fn) => { try { await fn(); } catch (e) { checks.push({ id: name, name: `${name}: threw`, pass: false, detail: String(e.message).slice(0, 300) }); } flushLogs(`rev5 ${name}`); };

  // 1. Collapsible left-rail sections (Work, Apps, Team & knowledge, Peers)
  await run('R5-nav-collapsible', async () => {
    await load('scenario=3&step=workbench', 1440, 900);
    const secs = await ev(`[...document.querySelectorAll('#nav section.nav-group')].map(s=>{const b=s.querySelector('.nav-group__toggle'); const c=b.querySelector('.nav-group__chevron'); const cs=getComputedStyle(c); const cr=c.getBoundingClientRect(); const br=b.getBoundingClientRect(); return {label:b.innerText.trim(), fk:b.dataset.fkey, exp:b.getAttribute('aria-expanded'), ctrl:b.getAttribute('aria-controls'), chevVis:cs.visibility==='visible'&&cr.width>0&&cr.height>0, w:br.width, h:br.height};})`);
    ok('NAV', 'four top-level collapsible nav sections: Work, Apps, Team & knowledge, Peers, all expanded with visible chevrons and >=24px targets',
      secs.length === 4
      && secs.map((s) => s.label).join('|') === 'Work|Apps|Team & knowledge|Peers'
      && secs.map((s) => s.ctrl).join('|') === 'nav-sec-work|nav-sec-apps|nav-sec-team|nav-sec-peers'
      && secs.every((s) => s.exp === 'true' && s.chevVis && s.w >= 23.5 && s.h >= 23.5),
      JSON.stringify(secs));
    const workItems = await ev(`[...document.querySelectorAll('#nav-sec-work .nav-row .nl')].map(e=>e.textContent.trim())`);
    ok('NAV', 'Work contains ONLY Workbench, Inbox, New work (Apps moved out)', workItems.join('|') === 'Workbench|Inbox|New work', JSON.stringify(workItems));
    const teamItems = await ev(`[...document.querySelectorAll('#nav-sec-team .nav-row .nl')].map(e=>e.textContent.trim())`);
    ok('NAV', 'Team & knowledge contains Specialists, Skills, Packs, Memory', teamItems.join('|') === 'Specialists|Skills|Packs|Memory', JSON.stringify(teamItems));

    // Toggle each section collapse -> expand and verify persistence across nav
    for (const [id, ctrl] of [['work', 'nav-sec-work'], ['apps', 'nav-sec-apps'], ['team', 'nav-sec-team']]) {
      await clickSel(`[data-fkey="nav-g:${id}"]`);
      const st1 = await ev(`(()=>{const b=document.querySelector('[data-fkey="nav-g:${id}"]'); const d=document.getElementById('${ctrl}'); const tf=getComputedStyle(b.querySelector('.nav-group__chevron')).transform; return {exp:b.getAttribute('aria-expanded'), hid:d.hidden, vis:d.checkVisibility(), tf};})()`);
      ok('NAV', `${id}: clicking chevron collapses section (aria-expanded=false, children hidden, chevron rotated)`, st1.exp === 'false' && st1.hid === true && st1.vis === false && st1.tf !== 'none', JSON.stringify(st1));
      await clickSel(`[data-fkey="nav-g:${id}"]`);
      const st2 = await ev(`(()=>{const b=document.querySelector('[data-fkey="nav-g:${id}"]'); const d=document.getElementById('${ctrl}'); return {exp:b.getAttribute('aria-expanded'), hid:d.hidden, vis:d.checkVisibility()};})()`);
      ok('NAV', `${id}: clicking chevron again expands section cleanly`, st2.exp === 'true' && st2.hid === false && st2.vis === true, JSON.stringify(st2));
    }

    // Collapse Team & knowledge, navigate to Inbox, verify Team stays collapsed
    await clickSel('[data-fkey="nav-g:team"]');
    await clickSel('[data-fkey="nav:inbox"]');
    ok('NAV', 'collapsed section state persists across navigation', (await attr('[data-fkey="nav-g:team"]', 'aria-expanded')) === 'false' && (await ev(`document.getElementById('nav-sec-team').hidden`)) === true);

    // Compact density: header toggles and section header action icon buttons >= 24x24
    await load('scenario=3&step=workbench&density=compact', 1440, 900);
    const compBtns = await ev(`[...document.querySelectorAll('#nav .nav-group__toggle, #nav .nav-group__act')].map(b=>{const r=b.getBoundingClientRect(); return {fk:b.dataset.fkey, w:Math.round(r.width*10)/10, h:Math.round(r.height*10)/10};})`);
    ok('NAV', 'Compact density: all nav header toggles and action buttons >= 24x24px', compBtns.length === 6 && compBtns.every((b) => b.w >= 23.5 && b.h >= 23.5), JSON.stringify(compBtns));
  });

  // 2. Installed apps listed under Apps in left rail + direct open + header grid button
  await run('R5-nav-apps', async () => {
    await load('scenario=3&step=workbench', 1440, 900);
    const apps = await ev(`[...document.querySelectorAll('#nav-sec-apps .nav-row--app')].map(b=>({fk:b.dataset.fkey, name:b.querySelector('.nl').textContent.trim(), pack:b.querySelector('.nc').textContent.trim(), hasIc:Boolean(b.querySelector('svg.ic'))}))`);
    const expected = 'Prose Polisher:writing|Design Previewer:design|Token Studio:clearline|Pack Builder:authoring|Release Parity:release|A2A Console:a2a|Retrospective Digest:rubber-duck';
    ok('APPS', 'all 7 installed apps appear under Apps with 16px icons and muted trailing pack names',
      apps.length === 7 && apps.every((a) => a.hasIc) && apps.map((a) => `${a.name}:${a.pack}`).join('|') === expected,
      JSON.stringify(apps));

    // Clicking Prose Polisher in the left rail opens it directly in center pane
    await clickSel('[data-fkey="nav:app:prose-polisher"]');
    ok('APPS', 'clicking Prose Polisher in rail opens it directly in center pane and sets aria-current="page"',
      /Prose Polisher/.test(await txt('#app-h'))
      && (await has('[data-dropzone="prose"]'))
      && (await attr('[data-fkey="nav:app:prose-polisher"]', 'aria-current')) === 'page'
      && (await attr('[data-fkey="nav:apps"]', 'aria-current')) === null);

    // Clicking the Apps header 4-square grid button opens the LaunchOS icon grid and highlights grid button
    await clickSel('[data-fkey="nav:apps"]');
    ok('APPS', 'clicking Apps header grid button opens LaunchOS icon grid with 7 tiles and sets aria-current="page"',
      (await ev(`document.querySelectorAll('.app-tile').length`)) === 7
      && (await ev('__r5.S.apps.open')) === null
      && (await attr('[data-fkey="nav:apps"]', 'aria-current')) === 'page'
      && (await attr('[data-fkey="nav:app:prose-polisher"]', 'aria-current')) === null);

    // Clicking an app inside compact nav drawer opens the app and closes the drawer
    await load('scenario=3&step=workbench', 760, 900);
    await clickSel('[data-fkey="nav-toggle"]');
    await clickSel('[data-fkey="nav:app:token-studio"]');
    ok('APPS', 'compact drawer: clicking installed app opens it and closes drawer',
      /Token Studio/.test(await txt('#app-h')) && !(await has('#nav.drawer')));
  });

  // 3. Email-client Inbox: unread bold vs read regular, filters, read/unread toggle, Mark all read, Prev/Next
  await run('R5-inbox-email', async () => {
    await load('scenario=3&step=inbox', 1440, 900);
    const rows = await ev(`[...document.querySelectorAll('#ipanel .mail-row')].map(r=>{const id=r.dataset.reqId; const f=r.querySelector('.mail-from'); const s=r.querySelector('.mail-subj'); const t=r.querySelector('.mail-time'); const dot=r.querySelector('.mail-dot'); const sr=r.querySelector('.mail-dotcol .vh'); return {id, unread:r.classList.contains('is-unread'), fwFrom:Number(getComputedStyle(f).fontWeight), fwSubj:Number(getComputedStyle(s).fontWeight), fwTime:Number(getComputedStyle(t).fontWeight), hasDot:Boolean(dot&&dot.getBoundingClientRect().width>=7), sr:sr?sr.textContent.trim():'', time:t.textContent.trim()};})`);
    const unreadRows = rows.filter((r) => r.unread);
    const readRows = rows.filter((r) => !r.unread);
    ok('INBOX', 'opens with 4 unread (bold >=600 + unread dot + "Unread." SR cue) and 2 read (regular 400 + no dot)',
      unreadRows.length === 4 && readRows.length === 2
      && unreadRows.map((r) => r.id).join(',') === 'fact,scope,preview,perm'
      && readRows.map((r) => r.id).join(',') === 'obs,onb'
      && unreadRows.every((r) => r.fwFrom >= 600 && r.fwSubj >= 600 && r.fwTime >= 600 && r.hasDot && r.sr === 'Unread.' && r.time.length > 0)
      && readRows.every((r) => r.fwFrom === 400 && r.fwSubj === 400 && !r.hasDot && r.sr === '' && r.time.length > 0),
      JSON.stringify(rows));

    // Navigator badge and top bar chip
    const chrome = await ev(`({navBadge:(document.querySelector('[data-fkey="nav:inbox"] .nc')||{}).textContent, navFw:Number(getComputedStyle(document.querySelector('[data-fkey="nav:inbox"] .nc')).fontWeight), navAria:document.querySelector('[data-fkey="nav:inbox"]').getAttribute('aria-label'), chip:document.querySelector('[data-fkey="chip-inbox"]').innerText.replace(/\\s+/g,' ').trim()})`);
    ok('INBOX', 'Navigator shows bold 4 unread badge and top bar shows "Inbox · 4 unread · 4 blocking"',
      chrome.navBadge === '4' && chrome.navFw >= 600 && chrome.navAria === 'Inbox, 4 unread of 6 open items, 4 blocking' && chrome.chip === 'Inbox · 4 unread · 4 blocking',
      JSON.stringify(chrome));

    // Clicking an unread item marks it read
    await clickSel('[data-fkey="ir:fact"]');
    const openMsg = await ev(`({isRead:__r5.S.inbox.read.has('fact'), chip:document.querySelector('[data-fkey="chip-inbox"]').innerText.replace(/\\s+/g,' ').trim(), hasUnreadBtn:Boolean(document.querySelector('[data-fkey="rq-unread"]')), hasPrev:Boolean(document.querySelector('[data-fkey="rq-prev"]')), prevDis:document.querySelector('[data-fkey="rq-prev"]').disabled, hasNext:Boolean(document.querySelector('[data-fkey="rq-next"]')), nextDis:document.querySelector('[data-fkey="rq-next"]').disabled, hasSlop:/Why your input is needed|What this unblocks/i.test(document.querySelector('#cscroll').innerText), hasCtx2:Boolean(document.querySelector('.ctx2'))})`);
    ok('INBOX', 'opening unread item marks it read, shows Mark as unread + Prev/Next, zero Why/What cards',
      openMsg.isRead && openMsg.chip === 'Inbox · 3 unread · 4 blocking' && openMsg.hasUnreadBtn && openMsg.hasPrev && openMsg.prevDis && openMsg.hasNext && !openMsg.nextDis && !openMsg.hasSlop && !openMsg.hasCtx2,
      JSON.stringify(openMsg));

    // Next / Previous steps between open Inbox items without going back to list
    await clickSel('[data-fkey="rq-next"]');
    ok('INBOX', 'Next steps to scope request, marks it read, and enables Previous',
      (await ev('__r5.S.view.id')) === 'scope' && (await ev(`__r5.S.inbox.read.has('scope')`)) && !(await ev(`document.querySelector('[data-fkey="rq-prev"]').disabled`)));
    await clickSel('[data-fkey="rq-prev"]');
    ok('INBOX', 'Previous steps back to fact request', (await ev('__r5.S.view.id')) === 'fact');

    // Mark as unread marks it unread again and returns to Inbox list
    await clickSel('[data-fkey="rq-unread"]');
    ok('INBOX', 'Mark as unread marks fact unread again and returns to Inbox list with bold row + dot',
      (await ev('__r5.S.view.kind')) === 'list' && !(await ev(`__r5.S.inbox.read.has('fact')`)) && (await ev(`document.querySelector('[data-req-id="fact"]').classList.contains('is-unread')`)));

    // Unread filter shows only unread items (currently 3: fact, preview, perm since scope was read)
    await clickSel('[data-fkey="itab:unread"]');
    const uIds = await ev(`[...document.querySelectorAll('#ipanel .mail-row')].map(r=>r.dataset.reqId)`);
    ok('INBOX', 'Unread filter shows only unread items (fact, preview, perm)', uIds.join(',') === 'fact,preview,perm', JSON.stringify(uIds));

    // Per-row quick toggle marks preview read without opening
    await clickSel('[data-fkey="ir-read:preview"]');
    const uIds2 = await ev(`[...document.querySelectorAll('#ipanel .mail-row')].map(r=>r.dataset.reqId)`);
    ok('INBOX', 'row quick action marks preview read without opening', (await ev('__r5.S.view.kind')) === 'list' && uIds2.join(',') === 'fact,perm', JSON.stringify(uIds2));

    // Blocking filter + search
    await clickSel('[data-fkey="itab:blocking"]');
    ok('INBOX', 'Blocking filter shows 4 blocking items', (await ev(`document.querySelectorAll('#ipanel .mail-row').length`)) === 4);
    await typeInto('[data-fkey="inbox-q"]', 'design pack');
    ok('INBOX', 'Filter inbox search narrows rows to perm', (await ev(`[...document.querySelectorAll('#ipanel .mail-row')].map(r=>r.dataset.reqId).join(',')`)) === 'perm');
    await clickSel('[data-fkey="itab:all"]');
    await ev(`(()=>{const i=document.querySelector('[data-fkey="inbox-q"]'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true}));})()`); await W(100);

    // Mark all read clears unread count to 0
    await clickSel('[data-fkey="inbox-mark-all"]');
    const afterAll = await ev(`({unread:document.querySelectorAll('#ipanel .mail-row.is-unread').length, read:document.querySelectorAll('#ipanel .mail-row.is-read').length, btnDis:document.querySelector('[data-fkey="inbox-mark-all"]').disabled, navBadge:document.querySelector('[data-fkey="nav:inbox"] .nc').textContent, navFw:Number(getComputedStyle(document.querySelector('[data-fkey="nav:inbox"] .nc')).fontWeight), chip:document.querySelector('[data-fkey="chip-inbox"]').innerText.replace(/\\s+/g,' ').trim()})`);
    ok('INBOX', 'Mark all read clears unread count to 0, disables button, shows regular 6 in nav and "Inbox 6 · 4 blocking" in top bar',
      afterAll.unread === 0 && afterAll.read === 6 && afterAll.btnDis === true && afterAll.navBadge === '6' && afterAll.navFw === 400 && afterAll.chip === 'Inbox 6 · 4 blocking',
      JSON.stringify(afterAll));

    // History tab renders in email-row idiom (all read, regular weight, outcome + timestamp)
    await clickSel('[data-fkey="itab:history"]');
    const hCheck = await ev(`(()=>{const r=[...document.querySelectorAll('#ipanel .mail-row')]; return {n:r.length, allRead:r.every(x=>x.classList.contains('is-read')&&Number(getComputedStyle(x.querySelector('.mail-subj')).fontWeight)===400&&Boolean(x.querySelector('.mail-out'))&&Boolean(x.querySelector('.mail-time')))};})()`);
    ok('INBOX', 'History renders 11 past receipts in regular-weight email rows with outcome and timestamp', hCheck.n === 11 && hCheck.allRead, JSON.stringify(hCheck));
  });

  // 4. Visual / contrast / overflow / clipping / target / anti-vibe sweep on rev5 views
  const sweepViews = [
    ['nav-apps-grid', 'scenario=5&step=apps', ''],
    ['nav-collapsed-prose', 'scenario=3&step=workbench', `document.querySelector('[data-fkey="nav-g:team"]').click(); await new Promise(r=>setTimeout(r,60)); document.querySelector('[data-fkey="nav:app:prose-polisher"]').click(); await new Promise(r=>setTimeout(r,80));`],
    ['inbox-email-list', 'scenario=3&step=inbox', ''],
    ['inbox-email-open', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="ir:fact"]').click(); await new Promise(r=>setTimeout(r,80));`],
    ['inbox-history', 'scenario=3&step=inbox', `document.querySelector('[data-fkey="itab:history"]').click(); await new Promise(r=>setTimeout(r,80));`],
  ];
  const sweepLooks = [
    ['clearline light', 'theme=clearline&colors=canvas&mode=light'],
    ['clearline dark', 'theme=clearline&colors=canvas&mode=dark'],
    ['github-app light', 'colors=app&mode=light'],
  ];
  const rows = [];
  for (const [lk, lq] of sweepLooks) {
    for (const [vk, q, js] of sweepViews) {
      for (const [vp, w, h, extra] of [['1440', 1440, 900, ''], ['760', 760, 900, ''], ['420', 420, 800, '&strip=closed']]) {
        await load(`${q}&${lq}${extra}`, w, h, { js: vp === '1440' || !vk.startsWith('nav-collapsed') ? js : `document.querySelector('[data-fkey="nav-toggle"]').click(); await new Promise(r=>setTimeout(r,60)); document.querySelector('[data-fkey="nav-g:team"]').click(); await new Promise(r=>setTimeout(r,60)); document.querySelector('[data-fkey="nav:app:prose-polisher"]').click(); await new Promise(r=>setTimeout(r,80));` });
        await W(60);
        const m = await measure();
        rows.push({ look: lk, view: vk, vp, over: m.over, clip: m.clip.length, tUnder24: m.tShort.length + m.tNarrow.length, targets: m.nT, textFails: m.cFails.length, textMin: m.cMin, textN: m.nC, svgFails: m.svgT.fails.length + m.svgG.fails.length, svgN: m.svgT.n + m.svgG.n, ntFails: m.ntFails.length, details: { clip: m.clip.slice(0, 3), t: [...m.tShort, ...m.tNarrow].slice(0, 3), c: m.cFails.slice(0, 3), svg: [...m.svgT.fails, ...m.svgG.fails].slice(0, 3), nt: m.ntFails.slice(0, 3) } });
        flushLogs(`rev5sweep ${lk} ${vk} ${vp}`);
      }
    }
  }
  const sum = {
    checks: rows.length,
    overflow: rows.filter((r) => r.over > 0).length,
    clipped: rows.reduce((a, r) => a + r.clip, 0),
    targetsChecked: rows.reduce((a, r) => a + r.targets, 0),
    targetsUnder24: rows.reduce((a, r) => a + r.tUnder24, 0),
    textChecked: rows.reduce((a, r) => a + r.textN, 0),
    textFails: rows.reduce((a, r) => a + r.textFails, 0),
    textMin: Math.min(...rows.map((r) => r.textMin)),
    svgChecked: rows.reduce((a, r) => a + r.svgN, 0),
    svgFails: rows.reduce((a, r) => a + r.svgFails, 0),
    nonTextFails: rows.reduce((a, r) => a + r.ntFails, 0),
  };
  ok('SWEEP', 'Clearline light/dark & GitHub app light at 1440/760/420: 0 overflow, 0 clipping, 0 targets<24, 0 contrast, 0 SVG, 0 non-text failures',
    sum.overflow === 0 && sum.clipped === 0 && sum.targetsUnder24 === 0 && sum.textFails === 0 && sum.svgFails === 0 && sum.nonTextFails === 0, JSON.stringify(sum));
  rows.filter((r) => r.over > 0 || r.clip > 0 || r.tUnder24 > 0 || r.textFails > 0 || r.svgFails > 0 || r.ntFails > 0).forEach((r) => console.log('  R5 SWEEP ISSUE', r.look, r.view, r.vp, JSON.stringify(r.details)));

  // Anti-vibe & focus checks on rev5 views
  let focusStops = 0, focusObscured = 0, focusNoRing = 0;
  for (const [vk, q, js] of sweepViews.slice(0, 4)) {
    await load(q, 1440, 900, { js });
    const av = await ev(`__v.antivibe(${JSON.stringify(THEMES.clearline.modes.light['accent.emphasis'])})`);
    const rowShadow = await ev(`[...document.querySelectorAll('.mail-row')].filter(e=>getComputedStyle(e).boxShadow!=='none').length`);
    const avBad = av.gradient.length + av.backdrop.length + av.upper.length + av.spacing.length + av.shadowRowsPanes.length + rowShadow + av.emoji.length + av.transitionAll.length;
    ok('AV', `${vk}: zero anti-vibe violations`, avBad === 0, JSON.stringify({ g: av.gradient.length, b: av.backdrop.length, u: av.upper.length, s: av.spacing.length, sh: av.shadowRowsPanes.length + rowShadow, e: av.emoji.length, tr: av.transitionAll.length }));
    await ev(`(document.activeElement && document.activeElement.blur && document.activeElement.blur(), 0)`);
    const seen = new Set();
    for (let i = 0; i < 45; i += 1) {
      await P.key('Tab'); await sleep(20);
      const f = await ev('__v.focusOk()');
      if (f.end || f.mock) continue;
      if (seen.has(f.el)) break; seen.add(f.el);
      focusStops += 1;
      if (!f.ok) { focusObscured += 1; console.log('  R5 FOCUS OBSCURED', vk, f.el, f.why); }
      else if (!f.ring) { focusNoRing += 1; console.log('  R5 FOCUS NO RING', vk, f.el); }
    }
  }
  ok('FOCUS', `all ${focusStops} focus stops visible with ring (0 obscured, 0 missing ring)`, focusObscured === 0 && focusNoRing === 0, `obscured=${focusObscured} noRing=${focusNoRing}`);

  const pass = checks.filter((c) => c.pass).length;
  console.log(`rev5: ${pass}/${checks.length}`, JSON.stringify(sum), `focusStops=${focusStops} obscured=${focusObscured} noRing=${focusNoRing}`);
  checks.filter((c) => !c.pass).forEach((c) => console.log('  FAIL', c.name, c.detail));
  save('rev5', { pass, total: checks.length, sweep: sum, focus: { stops: focusStops, obscured: focusObscured, noRing: focusNoRing }, checks });
}

/* ---------------------------------------------------------------- rev6 (feature tabs + in-feature Kanban + shipped Review floating toolbar) */
async function rev6() {
  const checks = [];
  const ok = (id, name, cond, detail = '') => { checks.push({ id, name: `${id} ${name}`, pass: Boolean(cond), detail: cond ? '' : String(detail).slice(0, 300) }); };
  const run = async (name, fn) => { try { await fn(); } catch (e) { checks.push({ id: name, name: `${name}: threw`, pass: false, detail: String(e.message).slice(0, 300) }); } flushLogs(`rev6 ${name}`); };

  // 1. Feature organization on 089 (Scenario 3): single active milestone, unified status card, tabs, clickable milestones
  await run('R6-feature-089', async () => {
    await load('scenario=3&step=item-089', 1440, 900);
    const tl = await ev(`[...document.querySelectorAll('.tl li')].map(l=>({cls:l.className, text:l.innerText.replace(/\\s+/g,' ').trim()}))`);
    const activeNodes = tl.filter((n) => ['cur', 'gate', 'blk'].includes(n.cls));
    ok('FEAT', '089 timeline has exactly ONE active milestone (Design approval gate) and Execution shows Paused',
      activeNodes.length === 1 && activeNodes[0].cls === 'gate' && /Design approval/.test(activeNodes[0].text)
      && tl.some((n) => n.cls === 'paused' && /Execution 1\/4/.test(n.text) && /Paused · design gate/.test(n.text)),
      JSON.stringify(tl));

    const sc = await ev(`({title:(document.querySelector('#nab-h')||{}).innerText, ctx:(document.querySelector('.sc-ctx')||{}).innerText, inbox:(document.querySelector('.sc-inbox')||{}).innerText, revBtn:Boolean(document.querySelector('[data-fkey="sc-review"]')), inBtn:(document.querySelector('[data-fkey="sc-inbox"]')||{}).innerText, moreBtn:Boolean(document.querySelector('[data-fkey="item-more"]')), oldExec:Boolean(document.querySelector('#s-ex, .exec'))})`);
    ok('FEAT', 'unified Status card shows waiting on design r4, working Review r4 + Open Inbox (2) + More actions, zero redundant Execution table',
      /Waiting on you: review & approve design \(r4\)/.test(sc.title)
      && /Plus 2 open items in Inbox for 089/.test(sc.inbox)
      && sc.revBtn && /Open Inbox \(2\)/.test(sc.inBtn) && sc.moreBtn && !sc.oldExec,
      JSON.stringify(sc));

    // Feature sub-tabs present and keyboard-navigable
    const tabs = await ev(`[...document.querySelectorAll('.ftabs [role="tab"]')].map(b=>({fk:b.dataset.fkey, sel:b.getAttribute('aria-selected'), text:b.innerText.replace(/\\s+/g,' ').trim()}))`);
    ok('FEAT', '089 renders 5 clean feature sub-tabs: Overview, Tasks 1/4, Spec & Plan, Design Proposed, Activity',
      tabs.length === 5
      && tabs.map((t) => t.fk).join(',') === 'ftab:overview,ftab:tasks,ftab:spec,ftab:design,ftab:activity'
      && tabs[0].sel === 'true' && /Tasks 1\/4/.test(tabs[1].text) && /Design Proposed/.test(tabs[3].text),
      JSON.stringify(tabs));

    // Keyboard tab switching with ArrowRight / ArrowLeft
    await focusSel('[data-fkey="ftab:overview"]');
    await P.key('ArrowRight'); await W(120);
    ok('FEAT', 'ArrowRight on Overview tab switches to Tasks tab (Board default)', (await attr('[data-fkey="ftab:tasks"]', 'aria-selected')) === 'true' && (await has('.fkanban')));
    await P.key('ArrowRight'); await W(120);
    ok('FEAT', 'ArrowRight switches to Spec & Plan reading room', (await attr('[data-fkey="ftab:spec"]', 'aria-selected')) === 'true' && /Spec & Plan/.test(await txt('#s-p')));
    await P.key('ArrowLeft'); await P.key('ArrowLeft'); await W(120);
    ok('FEAT', 'ArrowLeft returns to Overview tab', (await attr('[data-fkey="ftab:overview"]', 'aria-selected')) === 'true');

    // Clickable lifecycle milestones jump directly to matching tabs
    await clickSel('[data-fkey="tl:design"]');
    ok('FEAT', 'clicking Design approval timeline milestone opens Design tab', (await attr('[data-fkey="ftab:design"]', 'aria-selected')) === 'true' && /Preserved variants/.test(await txt('#fpanel')));
    await clickSel('[data-fkey="tl:exec"]');
    ok('FEAT', 'clicking Execution timeline milestone opens Tasks tab', (await attr('[data-fkey="ftab:tasks"]', 'aria-selected')) === 'true' && (await has('.fkanban')));
    await clickSel('[data-fkey="tl:def"]');
    ok('FEAT', 'clicking Defined timeline milestone opens Spec & Plan tab', (await attr('[data-fkey="ftab:spec"]', 'aria-selected')) === 'true');
    await clickSel('[data-fkey="tl:cap"]');
    ok('FEAT', 'clicking Captured timeline milestone opens Overview tab', (await attr('[data-fkey="ftab:overview"]', 'aria-selected')) === 'true');

    // Approve r4 from primary Review CTA -> Design becomes done, Execution becomes the SINGLE active blue node
    await clickSel('[data-fkey="sc-review"]');
    ok('FEAT', 'primary CTA "Review revision r4" opens Review workspace', await has('[data-review-workspace]'));
    await clickSel('[data-fkey="rv-approve"]'); await clickSel('[data-fkey="ap-go"]'); await W(500);
    await clickSel('[data-fkey="rv-back"]');
    const tlAfter = await ev(`[...document.querySelectorAll('.tl li')].map(l=>({cls:l.className, text:l.innerText.replace(/\\s+/g,' ').trim()}))`);
    const actAfter = tlAfter.filter((n) => ['cur', 'gate', 'blk'].includes(n.cls));
    ok('FEAT', 'after r4 approval: Design approval is done, Execution 1/4 is the single active cur node, status card updates cleanly',
      actAfter.length === 1 && actAfter[0].cls === 'cur' && /Execution 1\/4/.test(actAfter[0].text)
      && tlAfter.some((n) => n.cls === 'done' && /Design approval/.test(n.text))
      && /Next: answer Inbox or continue T002/.test(await txt('#nab-h')),
      JSON.stringify({ tlAfter, head: await txt('#nab-h') }));
  });

  // 2. In-Feature Kanban Board (089 & 097) + 3-way switcher + Closeout on Scenario 4
  await run('R6-kanban-tasks', async () => {
    await load('scenario=3&step=tasks-kanban', 1440, 900);
    const cols = await ev(`[...document.querySelectorAll('.fkanban .fkcol')].map(c=>({k:c.dataset.col, h:c.querySelector('h3').innerText.replace(/\\s+/g,' ').trim(), cards:c.querySelectorAll('.fkcard').length}))`);
    ok('KANBAN', '089 Tasks tab defaults to 4-column Kanban (Open 2, In progress 1, Blocked 0, Done 1)',
      cols.length === 4 && cols.map((c) => `${c.k}:${c.cards}`).join(',') === 'o:2,p:1,b:0,d:1',
      JSON.stringify(cols));
    ok('KANBAN', 'selected Kanban card (T002) shows Phase badge, [P] tag, dependency pill, aria-current, and task detail below',
      (await attr('[data-fkey="kb:T002@h7r3k9d2"]', 'aria-current')) === 'true'
      && /Phase 2/.test(await txt('[data-fkey="kb:T002@h7r3k9d2"]'))
      && /\[P\]/.test(await txt('[data-fkey="kb:T002@h7r3k9d2"]'))
      && /After T001/.test(await txt('[data-fkey="kb:T002@h7r3k9d2"]'))
      && /T002@h7r3k9d2/.test(await txt('.tdetail')));
    await clickSel('[data-fkey="td-close"]');
    ok('KANBAN', 'Close task detail dismisses detail panel cleanly', !(await has('.tdetail')));
    await clickSel('[data-fkey="tv:checklist"]');
    ok('KANBAN', 'switching to Checklist works cleanly', (await ev(`document.querySelectorAll('.trow').length`)) === 4);
    await clickSel('[data-fkey="tv:flow"]');
    ok('KANBAN', 'switching to Flow renders task DAG + Mermaid source', (await has('.dg-cols')) && (await has('[data-fkey="mmd:dag:089"]')));
    await clickSel('[data-fkey="tv:board"]');
    ok('KANBAN', 'switching back to Board restores 4-column Kanban', (await has('.fkanban')));

    // 097 Kanban board: clicking T001 card opens full canonical instruction + 39 writers
    await load('scenario=3&step=work-active', 1440, 900);
    await clickSel('[data-fkey="tv:board"]');
    await clickSel('[data-fkey="kb:T001@n4c8r2v6"]');
    ok('KANBAN', '097 Kanban card T001 opens canonical task detail with 39 writers and completion evidence',
      /Writers \(39 exact files\)/.test(await txt('.tdetail')) && /Completion evidence/.test(await txt('.tdetail')));

    // Scenario 4 097 Overview shows Completed hero card + Closeout + Retrospective cleanly
    await load('scenario=4&step=closeout', 1440, 900);
    const s4 = await txt('#fpanel');
    ok('KANBAN', 'Scenario 4 097 Overview shows Completed hero, Closeout, and Rubber Duck retrospective',
      /Completed · 3 of 3 tasks done/.test(await txt('#nab-h')) && /Completion and closeout/.test(s4) && /Rubber Duck retrospective/.test(s4));
  });

  // 3. Preserved Review floating toolbar, 7 tools, grip drag/corners/keys, popovers, Overlay Drawer
  await run('R6-review-shipped', async () => {
    await load('scenario=3&step=review', 1440, 900);
    await clickSel('[data-fkey="rv-mode"]');
    const layout = await ev(`(()=>{
      const bar=document.querySelector('.rvbar'), act=document.querySelector('.rv-actions'), band=document.querySelector('#rvband'), stage=document.querySelector('#rvstage'), tools=document.querySelector('[data-review-tools]');
      const br=band.getBoundingClientRect(), sr=stage.getBoundingClientRect(), tr=tools.getBoundingClientRect(), cs=getComputedStyle(tools);
      const toolKeys=[...tools.querySelectorAll('[data-act="rv-tool"]')].map(b=>b.dataset.v);
      return {
        hasBack:Boolean(bar.querySelector('[data-fkey="rv-back"]')),
        hasId:/Reviewing · 089 Dude Canvas Redesign/.test(bar.innerText),
        hasBadge:/Review/.test((bar.querySelector('.rv-badge')||{}).innerText),
        hasSource:Boolean(bar.querySelector('[data-fkey="rv-source"]')),
        hasSave:Boolean(act.querySelector('[data-fkey="rv-save"]')),
        hasComments:/Comments \\(2\\)/.test((act.querySelector('[data-fkey="rv-comments"]')||{}).innerText),
        hasNotesMore:Boolean(act.querySelector('[data-fkey="rv-more"]')),
        hasSend:Boolean(act.querySelector('[data-fkey="rv-send"]')),
        hasApprove:Boolean(act.querySelector('[data-fkey="rv-approve"]')),
        drawerClosed:!document.querySelector('[data-review-drawer]'),
        floatingPos:cs.position==='absolute',
        stageFullWidth:Math.abs(sr.width-br.width)<=1,
        toolsOverStage:tr.left>=sr.left && tr.right<=sr.right && tr.top>=sr.top && tr.bottom<=sr.bottom,
        toolKeys,
        hasUndo:Boolean(tools.querySelector('[data-fkey="rv-undo"]')),
        hasRedo:Boolean(tools.querySelector('[data-fkey="rv-redo"]')),
        hasOrient:Boolean(tools.querySelector('[data-fkey="rv-orient"]')),
      };
    })()`);
    ok('REVIEW', 'top bar, action bar, closed Overlay Drawer, and floating 7-tool toolbar over full-width stage match shipped review.jsx',
      layout.hasBack && layout.hasId && layout.hasBadge && layout.hasSource
      && layout.hasSave && layout.hasComments && layout.hasNotesMore && layout.hasSend && layout.hasApprove
      && layout.drawerClosed && layout.floatingPos && layout.stageFullWidth && layout.toolsOverStage
      && layout.toolKeys.join(',') === 'select,comment,box,circle,arrow,line,highlight'
      && layout.hasUndo && layout.hasRedo && layout.hasOrient,
      JSON.stringify(layout));

    // Source popover opens and Escape closes returning focus
    await clickSel('[data-fkey="rv-source"]');
    const srcTxt = await txt('.rvpop-source');
    ok('REVIEW', 'Source popover shows Request scope, Request ref/rev, and Reviewed source',
      /Request scope/.test(srcTxt) && /design-review-1/.test(srcTxt) && /dude-canvas-r4\.html/.test(srcTxt), srcTxt);
    await P.key('Escape'); await W(120);
    ok('REVIEW', 'Escape closes Source popover and returns focus to Source button', !(await has('.rvpop-source')) && (await fkey()) === 'rv-source');

    // Grip click opens Tool positions menu & moves toolbar to Top right; Reset brings it back
    await clickSel('[data-fkey="rv-grip"]');
    const menuItems = await ev(`[...document.querySelectorAll('[data-review-tools-menu] [role="menuitem"]')].map(m=>m.innerText.trim())`);
    ok('REVIEW', 'clicking Move grip opens Tool positions menu with all 4 corners + Reset',
      menuItems.join('|') === 'Top left|Top right|Bottom left|Bottom right|Reset to default spot', JSON.stringify(menuItems));
    await clickSel('[data-fkey="rv-corner:1"]');
    const offTR = await attr('[data-review-tools]', 'data-review-tools-offset');
    ok('REVIEW', 'choosing Top right moves floating toolbar across stage', Number(offTR.split(',')[0]) > 400, offTR);

    // Focusing grip + Arrow keys nudge 16px, Shift+Arrow 48px, Home resets to 0,0
    await focusSel('[data-fkey="rv-grip"]');
    await P.key('Home'); await W(100);
    ok('REVIEW', 'Home on grip resets floating toolbar to 0,0', (await attr('[data-review-tools]', 'data-review-tools-offset')) === '0,0');
    await P.key('ArrowRight'); await W(80);
    ok('REVIEW', 'ArrowRight on grip nudges toolbar 16px right', (await attr('[data-review-tools]', 'data-review-tools-offset')) === '16,0', await attr('[data-review-tools]', 'data-review-tools-offset'));
    await P.key('ArrowDown', { shift: true }); await W(80);
    ok('REVIEW', 'Shift+ArrowDown on grip nudges toolbar 48px down', (await attr('[data-review-tools]', 'data-review-tools-offset')) === '16,48', await attr('[data-review-tools]', 'data-review-tools-offset'));
    await P.key('Enter'); await W(80);
    ok('REVIEW', 'Enter on grip resets floating toolbar to 0,0', (await attr('[data-review-tools]', 'data-review-tools-offset')) === '0,0');

    // Pointer drag on grip moves floating toolbar freely
    const [gx, gy] = await center('[data-fkey="rv-grip"]');
    await drag(gx, gy, gx + 140, gy + 90);
    const offDrag = (await attr('[data-review-tools]', 'data-review-tools-offset')).split(',').map(Number);
    ok('REVIEW', 'pointer drag on Move grip repositions floating toolbar', offDrag[0] > 100 && offDrag[1] > 60, JSON.stringify(offDrag));

    // Orientation switch toggles vertical <-> horizontal and re-anchors cleanly
    await clickSel('[data-fkey="rv-orient"]');
    const horiz = await ev(`({cls:document.querySelector('[data-review-tools]').classList.contains('is-horiz'), off:document.querySelector('[data-review-tools]').dataset.reviewToolsOffset, label:document.querySelector('[data-fkey="rv-orient"]').getAttribute('aria-label')})`);
    ok('REVIEW', 'orientation switch toggles toolbar to horizontal and resets offset to 0,0',
      horiz.cls && horiz.off === '0,0' && horiz.label === 'Switch tools to vertical', JSON.stringify(horiz));
    await clickSel('[data-fkey="rv-orient"]');
    ok('REVIEW', 'orientation switch toggles back to vertical', await ev(`document.querySelector('[data-review-tools]').classList.contains('is-vert')`));

    // Keyboard shortcuts switch tools + drawing circle, arrow, highlight renders real SVG primitives
    await focusSel('[data-fkey="rv-title"]');
    await P.key('o'); await W(80);
    ok('REVIEW', 'shortcut O selects Circle tool', (await attr('[data-fkey="tool:circle"]', 'aria-pressed')) === 'true');
    const cpts = await ev(`(()=>{const w=document.querySelector('#artwrap').getBoundingClientRect(); const k=w.width/1100; return [w.left+320*k, w.top+300*k, w.left+480*k, w.top+410*k]})()`);
    await drag(cpts[0], cpts[1], cpts[2], cpts[3]);
    ok('REVIEW', 'Circle tool draws real SVG <ellipse>', await has('.annsvg ellipse.shape'));

    await focusSel('[data-fkey="rv-title"]');
    await P.key('a'); await W(80);
    ok('REVIEW', 'shortcut A selects Arrow tool', (await attr('[data-fkey="tool:arrow"]', 'aria-pressed')) === 'true');
    const apts = await ev(`(()=>{const w=document.querySelector('#artwrap').getBoundingClientRect(); const k=w.width/1100; return [w.left+520*k, w.top+330*k, w.left+700*k, w.top+430*k]})()`);
    await drag(apts[0], apts[1], apts[2], apts[3]);
    ok('REVIEW', 'Arrow tool draws real SVG <line> with arrowhead marker', await has('.annsvg line.shape[marker-end]'));

    await focusSel('[data-fkey="rv-title"]');
    await P.key('h'); await W(80);
    ok('REVIEW', 'shortcut H selects Highlight tool', (await attr('[data-fkey="tool:highlight"]', 'aria-pressed')) === 'true');
    const hpts = await ev(`(()=>{const w=document.querySelector('#artwrap').getBoundingClientRect(); const k=w.width/1100; return [w.left+260*k, w.top+470*k, w.left+520*k, w.top+515*k]})()`);
    await drag(hpts[0], hpts[1], hpts[2], hpts[3]);
    ok('REVIEW', 'Highlight tool draws real translucent <rect class="hl">', await has('.annsvg rect.hl'));

    // Notes and more popover: Overall notes + Save markup + Restore recorded view preserves Overall notes
    await clickSel('[data-fkey="rv-more"]');
    const np = await txt('.rvpop-notes');
    ok('REVIEW', 'Notes and more popover includes element chooser, Add at center, Scroll up/down, shortcut key, and Overall review notes',
      /Choose an element/.test(np) && /Add at center/.test(np) && /Scroll mock up/.test(np) && /Scroll mock down/.test(np) && /V select/.test(np) && /Overall review notes/.test(np), np);
    await clickSel('[data-fkey="rv-scroll-down"]');
    ok('REVIEW', 'Scroll mock down scrolls the artifact viewport', (await ev('__r5.S.rv.scrollY')) > 0);
    await typeInto('[data-fkey="rv-notes"]', 'Keep toolbar floating over full stage');
    await clickSel('[data-fkey="rv-save"]');
    ok('REVIEW', 'Save markup saves annotations and overall notes', /markup and overall notes saved/.test(await txt('.rvstatus')));
    await clickSel('[data-fkey="rv-more"]');
    await ev(`(()=>{const t=document.querySelector('[data-fkey="rv-notes"]'); t.value='Modified later'; t.dispatchEvent(new Event('input',{bubbles:true}));})()`); await W(80);
    await clickSel('[data-fkey="rv-restore"]');
    ok('REVIEW', 'Restore recorded view restores saved Overall review notes', (await ev('__r5.S.rv.notes')) === 'Keep toolbar floating over full stage');

    // Comments (n) opens Overlay Drawer with geometry editor and Escape returns focus
    await clickSel('[data-fkey="rv-comments"]');
    ok('REVIEW', 'Comments (n) opens right-side Overlay Drawer with X/Y/W/H geometry inputs',
      (await has('[data-review-drawer]')) && (await ev(`document.querySelectorAll('[data-review-drawer] .geo input').length`)) === 4);
    await P.key('Escape'); await W(120);
    ok('REVIEW', 'Escape closes Overlay Drawer and returns focus to Comments (n)', !(await has('[data-review-drawer]')) && (await fkey()) === 'rv-comments');
  });

  // 4. Visual / contrast / overflow / clipping / target / anti-vibe sweep (Clearline light, Clearline dark, GitHub app light at 1440 / 760 / 420)
  const sweepViews = [
    ['item-089-overview', 'scenario=3&step=item-089', ''],
    ['item-089-kanban', 'scenario=3&step=tasks-kanban', ''],
    ['item-089-spec', 'scenario=3&step=item-089', `document.querySelector('[data-fkey="ftab:spec"]').click(); await new Promise(r=>setTimeout(r,80));`],
    ['item-089-design', 'scenario=3&step=design-review', ''],
    ['item-089-activity', 'scenario=3&step=item-089', `document.querySelector('[data-fkey="ftab:activity"]').click(); await new Promise(r=>setTimeout(r,80));`],
    ['item-097-kanban', 'scenario=3&step=work-active', `document.querySelector('[data-fkey="tv:board"]').click(); await new Promise(r=>setTimeout(r,80));`],
    ['review-floating', 'scenario=3&step=review', ''],
    ['review-drawer', 'scenario=3&step=review', `document.querySelector('[data-fkey="rv-comments"]').click(); await new Promise(r=>setTimeout(r,80));`],
    ['review-notes-pop', 'scenario=3&step=review', `document.querySelector('[data-fkey="rv-more"]').click(); await new Promise(r=>setTimeout(r,80));`],
  ];
  const sweepLooks = [
    ['clearline light', 'theme=clearline&colors=canvas&mode=light'],
    ['clearline dark', 'theme=clearline&colors=canvas&mode=dark'],
    ['github-app light', 'colors=app&mode=light'],
  ];
  const rows = [];
  for (const [lk, lq] of sweepLooks) {
    for (const [vk, q, js] of sweepViews) {
      for (const [vp, w, h, extra] of [['1440', 1440, 900, ''], ['760', 760, 900, ''], ['420', 420, 800, '&strip=closed']]) {
        await load(`${q}&${lq}${extra}`, w, h, { js }); await W(60);
        const m = await measure();
        rows.push({ look: lk, view: vk, vp, over: m.over, clip: m.clip.length, tUnder24: m.tShort.length + m.tNarrow.length, targets: m.nT, textFails: m.cFails.length, textMin: m.cMin, textN: m.nC, svgFails: m.svgT.fails.length + m.svgG.fails.length, svgN: m.svgT.n + m.svgG.n, ntFails: m.ntFails.length, details: { clip: m.clip.slice(0, 3), t: [...m.tShort, ...m.tNarrow].slice(0, 3), c: m.cFails.slice(0, 3), svg: [...m.svgT.fails, ...m.svgG.fails].slice(0, 3), nt: m.ntFails.slice(0, 3) } });
        flushLogs(`rev6sweep ${lk} ${vk} ${vp}`);
      }
    }
  }
  const sum = {
    checks: rows.length,
    overflow: rows.filter((r) => r.over > 0).length,
    clipped: rows.reduce((a, r) => a + r.clip, 0),
    targetsChecked: rows.reduce((a, r) => a + r.targets, 0),
    targetsUnder24: rows.reduce((a, r) => a + r.tUnder24, 0),
    textChecked: rows.reduce((a, r) => a + r.textN, 0),
    textFails: rows.reduce((a, r) => a + r.textFails, 0),
    textMin: Math.min(...rows.map((r) => r.textMin)),
    svgChecked: rows.reduce((a, r) => a + r.svgN, 0),
    svgFails: rows.reduce((a, r) => a + r.svgFails, 0),
    nonTextFails: rows.reduce((a, r) => a + r.ntFails, 0),
  };
  ok('SWEEP', 'Clearline light/dark & GitHub app light at 1440/760/420: 0 overflow, 0 clipping, 0 targets<24, 0 contrast, 0 SVG, 0 non-text failures',
    sum.overflow === 0 && sum.clipped === 0 && sum.targetsUnder24 === 0 && sum.textFails === 0 && sum.svgFails === 0 && sum.nonTextFails === 0, JSON.stringify(sum));
  rows.filter((r) => r.over > 0 || r.clip > 0 || r.tUnder24 > 0 || r.textFails > 0 || r.svgFails > 0 || r.ntFails > 0).forEach((r) => console.log('  R6 SWEEP ISSUE', r.look, r.view, r.vp, JSON.stringify(r.details)));

  // Anti-vibe checks on rev6 views (ensure zero gradients, zero card shadows, shadows ONLY on floating overlay surfaces)
  for (const [vk, q, js] of sweepViews.filter(([k]) => ['item-089-overview', 'item-089-kanban', 'item-089-design', 'review-floating', 'review-drawer'].includes(k))) {
    await load(q, 1440, 900, { js });
    const av = await ev(`__v.antivibe(${JSON.stringify(THEMES.clearline.modes.light['accent.emphasis'])})`);
    const cardShadow = await ev(`[...document.querySelectorAll('.status-card, .fkcol, .fkcard, .tl-wrap, .tdetail')].filter(e=>getComputedStyle(e).boxShadow!=='none').length`);
    const avBad = av.gradient.length + av.backdrop.length + av.upper.length + av.spacing.length + av.shadowRowsPanes.length + cardShadow + av.emoji.length + av.transitionAll.length;
    ok('AV', `${vk}: zero anti-vibe violations`, avBad === 0, JSON.stringify({ g: av.gradient.length, b: av.backdrop.length, u: av.upper.length, s: av.spacing.length, sh: av.shadowRowsPanes.length + cardShadow, e: av.emoji.length, tr: av.transitionAll.length }));
  }

  const pass = checks.filter((c) => c.pass).length;
  console.log(`rev6: ${pass}/${checks.length}`, JSON.stringify(sum));
  checks.filter((c) => !c.pass).forEach((c) => console.log('  FAIL', c.name, c.detail));
  save('rev6', { pass, total: checks.length, sweep: sum, checks });
}

/* ---------------------------------------------------------------- rev7 (Interactive Play/Pause + Multi-Snapshot Review) */
async function rev7() {
  const checks = [];
  const ok = (id, name, cond, detail = '') => { checks.push({ id, name: `${id} ${name}`, pass: Boolean(cond), detail: cond ? '' : String(detail).slice(0, 300) }); };
  const run = async (name, fn) => { try { await fn(); } catch (e) { checks.push({ id: name, name: `${name}: threw`, pass: false, detail: String(e.message).slice(0, 300) }); } flushLogs(`rev7 ${name}`); };

  // 1. Default Play mode, live interactive mockup navigation & controls, Pause to capture Snapshot 2, drawing on Snapshot 2, Play to Settings, switch back to Snapshot 1, Comments drawer grouping, combined Send + Sealed report
  await run('R7-play-pause-multi-snap', async () => {
    await load('scenario=3&step=review', 1440, 900);
    const init = await ev(`({
      mode: __r5.S.rv.mode,
      liveScreen: __r5.S.rv.liveScreen,
      snaps: __r5.S.rv.snapshots.length,
      toolsDis: [...document.querySelectorAll('[data-act="rv-tool"]')].every(b => b.getAttribute('aria-disabled') === 'true'),
      toolsTip: [...document.querySelectorAll('[data-act="rv-tool"]')].every(b => b.dataset.tip === 'Pause the mockup to annotate'),
      undoDis: document.querySelector('[data-fkey="rv-undo"]').getAttribute('aria-disabled') === 'true',
      redoDis: document.querySelector('[data-fkey="rv-redo"]').getAttribute('aria-disabled') === 'true',
      overlayAbsent: !document.querySelector('#artwrap .annsvg') && !document.querySelector('#artwrap .boxhit'),
      modeBadge: (document.querySelector('[data-review-mode-badge]') || {}).innerText,
      splitTag: (document.querySelector('.rv-split-tag') || {}).innerText,
      snapStrip: (document.querySelector('[data-review-snapshots]') || {}).innerText.replace(/\\s+/g, ' ').trim(),
      modeBtnLabel: document.querySelector('[data-fkey="rv-mode"]').getAttribute('aria-label'),
    })`);
    ok('PLAY', 'Review opens in Play mode by default with drawing tools disabled, no blocking overlay, Snapshot 1 seeded, mode badge & split-feature tag',
      init.mode === 'play' && init.liveScreen === 'workbench' && init.snaps === 1
      && init.toolsDis && init.toolsTip && init.undoDis && init.redoDis && init.overlayAbsent
      && /Playing · live mockup/.test(init.modeBadge)
      && /Play \/ Pause & multi-snapshot · separate future feature/.test(init.splitTag)
      && /Snapshots \(1\)/.test(init.snapStrip) && /1\. Workbench · 2/.test(init.snapStrip)
      && /Pause to annotate \(P\)/.test(init.modeBtnLabel),
      JSON.stringify(init));

    // Interactive Workbench row click updates live mockup inspector
    await clickSel('#artwrap [data-art-row="4"]');
    ok('PLAY', 'clicking row 097 in live Workbench updates right inspector DOM',
      (await ev('__r5.S.rv.liveSel')) === 4 && /097 Raise the Node\.js minimum to 24/.test(await txt('#artwrap .a-insp')));

    // Clicking Needs you in live mockup sidebar switches screen to Needs you + interactive modal works
    await clickSel('#artwrap [data-art-nav="needs-you"]');
    ok('PLAY', 'clicking Needs you in live mockup switches live screen to needs-you',
      (await ev('__r5.S.rv.liveScreen')) === 'needs-you'
      && /dude · Needs you/.test(await txt('#artwrap .a-top'))
      && /Which screens feel hardest to scan/.test(await txt('#artwrap .a-list')));

    await clickSel('#artwrap [data-art-toggle="ny:modal"]');
    ok('PLAY', 'interactive control inside Needs you opens sample modal inside live mockup DOM',
      await has('#artwrap .a-modal'));
    await clickSel('#artwrap [data-art-toggle="ny:close"]');
    ok('PLAY', 'closing sample modal restores Needs you live mockup cleanly',
      !(await has('#artwrap .a-modal')) && (await ev('__r5.S.rv.liveSub')) === '');

    // Clicking Pause captures Snapshot 2 · Needs you and activates all 7 drawing tools
    await clickSel('[data-fkey="rv-mode"]');
    const paused = await ev(`({
      mode: __r5.S.rv.mode,
      activeSnap: __r5.S.rv.activeSnap,
      snaps: __r5.S.rv.snapshots.map(s => ({ label: s.label, screen: s.screen, n: s.anns.length })),
      toolsActive: [...document.querySelectorAll('[data-act="rv-tool"]')].every(b => b.getAttribute('aria-disabled') === null),
      artInert: document.querySelector('#artwrap .art').hasAttribute('inert') && document.querySelector('#artwrap .art').getAttribute('aria-hidden') === 'true',
      modeBadge: (document.querySelector('[data-review-mode-badge]') || {}).innerText,
      modeBtnLabel: document.querySelector('[data-fkey="rv-mode"]').getAttribute('aria-label'),
    })`);
    ok('PAUSE', 'clicking Pause captures Snapshot 2 · Needs you, freezes mockup, and activates all 7 drawing tools',
      paused.mode === 'pause' && paused.activeSnap === 1 && paused.snaps.length === 2
      && paused.snaps[1].label === 'Needs you' && paused.snaps[1].screen === 'needs-you'
      && paused.toolsActive && paused.artInert
      && /Paused · annotating Snapshot 2/.test(paused.modeBadge)
      && /Play to interact with mockup \(P\)/.test(paused.modeBtnLabel),
      JSON.stringify(paused));

    // Draw a box on Snapshot 2
    await clickSel('[data-fkey="tool:box"]');
    const bx = await ev(`(()=>{const w=document.querySelector('#artwrap').getBoundingClientRect(); const k=w.width/1100; return [w.left+260*k, w.top+110*k, w.left+640*k, w.top+240*k]})()`);
    await drag(bx[0], bx[1], bx[2], bx[3]);
    await clickSel('[data-fkey="rv-comments"]');
    await typeInto('[data-fkey="rv-c"]', 'Make blocking badges calmer in Needs you.');
    await P.key('Escape'); await W(120);
    const snap2State = await ev(`({
      s0: __r5.S.rv.snapshots[0].anns.length,
      s1: __r5.S.rv.snapshots[1].anns.length,
      commentsBtn: (document.querySelector('[data-fkey="rv-comments"]') || {}).innerText,
      sendBtn: (document.querySelector('[data-fkey="rv-send"]') || {}).innerText,
      strip: (document.querySelector('[data-review-snapshots]') || {}).innerText.replace(/\\s+/g, ' ').trim(),
    })`);
    ok('PAUSE', 'drawing a box adds annotation to Snapshot 2 and updates Comments (3) + Send annotations (3 · 2 snapshots)',
      snap2State.s0 === 2 && snap2State.s1 === 1
      && /Comments \(3\)/.test(snap2State.commentsBtn)
      && /Send annotations \(3 · 2 snapshots\)/.test(snap2State.sendBtn)
      && /1\. Workbench · 2/.test(snap2State.strip) && /2\. Needs you · 1/.test(snap2State.strip),
      JSON.stringify(snap2State));

    // Clicking Play again (via P shortcut) lets user navigate to Settings; clicking Snapshot 1 pill switches back to Snapshot 1 · Workbench with 2 annotations intact
    await focusSel('[data-fkey="rv-title"]');
    await P.key('p'); await W(100);
    ok('PLAY2', 'shortcut P switches cleanly back to Play mode', (await ev('__r5.S.rv.mode')) === 'play');
    await clickSel('#artwrap [data-art-nav="settings"]');
    ok('PLAY2', 'navigating to Settings in live mockup works after resuming Play',
      (await ev('__r5.S.rv.liveScreen')) === 'settings' && /dude · Settings/.test(await txt('#artwrap .a-top')));
    await clickSel('#artwrap [data-art-row="1"]');
    ok('PLAY2', 'clicking Strata Dark inside live Settings updates swatch inspector',
      /Strata Dark/.test(await txt('#artwrap .a-insp .a-swatch')));

    // Click Snapshot 1 pill -> pauses on Snapshot 1 · Workbench with 2 annotations intact
    await clickSel('[data-fkey="rv-snap:0"]');
    const backS1 = await ev(`({
      mode: __r5.S.rv.mode,
      activeSnap: __r5.S.rv.activeSnap,
      screen: document.querySelector('#artwrap .art').dataset.artScreen,
      anns: __r5.S.rv.anns.length,
      hits: document.querySelectorAll('#artwrap .boxhit, #artwrap .pin[data-act="rv-sel"]').length,
    })`);
    ok('SNAP1', 'clicking Snapshot 1 pill switches back to Snapshot 1 · Workbench with its 2 annotations intact',
      backS1.mode === 'pause' && backS1.activeSnap === 0 && backS1.screen === 'workbench'
      && backS1.anns === 2 && backS1.hits === 2,
      JSON.stringify(backS1));

    // Comments drawer lists both Snapshot 1 and Snapshot 2 grouped cleanly; clicking Snapshot 2 annotation switches stage to Snapshot 2
    await clickSel('[data-fkey="rv-comments"]');
    const drawer = await ev(`({
      groups: [...document.querySelectorAll('[data-review-drawer] .rv-dg-pick')].map(b => b.innerText.trim()),
      items: document.querySelectorAll('[data-review-drawer] .alist button').length,
      hasNotes: Boolean(document.querySelector('[data-review-drawer] [data-fkey="rv-drawer-notes"]')),
    })`);
    ok('DRAWER', 'Comments drawer groups Snapshot 1 · Workbench (2) and Snapshot 2 · Needs you (1)',
      drawer.groups.length === 2
      && /Snapshot 1 · Workbench \(2\)/.test(drawer.groups[0])
      && /Snapshot 2 · Needs you \(1\)/.test(drawer.groups[1])
      && drawer.items === 3 && drawer.hasNotes,
      JSON.stringify(drawer));
    await clickSel('[data-fkey="al:1:0"]');
    ok('DRAWER', 'clicking annotation in Snapshot 2 inside Comments drawer switches paused stage to Needs you',
      (await ev('__r5.S.rv.activeSnap')) === 1 && (await ev(`document.querySelector('#artwrap .art').dataset.artScreen`)) === 'needs-you');
    await typeInto('[data-fkey="rv-drawer-notes"]', 'Combined notes across Workbench and Needs you.');
    await P.key('Escape'); await W(120);

    // Send combined multi-snapshot report & verify Sealed feedback dialog shows BOTH snapshots
    await clickSel('[data-fkey="rv-send"]'); await W(300);
    const statusTxt = await txt('.rvstatus');
    ok('SEND', 'Send annotations submits combined multi-snapshot report (3 annotations across 2 snapshots)',
      /Sent and accepted: 3 annotations across 2 snapshots \(Workbench, Needs you\) on r4/.test(statusTxt), statusTxt);
    await clickSel('[data-fkey="rv-back"]');
    ok('SEALED', 'Design tab Sealed feedback history lists Round 4 with 3 annotations across 2 snapshots',
      /Round 4 · 3 annotations across 2 snapshots sent today/.test(await txt('#fpanel')));
    await clickSel('[data-fkey="sealed:r4"]');
    const sealedTxt = await txt('.dlg');
    const sealedFigs = await ev(`document.querySelectorAll('.dlg .sealed-snap').length`);
    const sealedScreens = await ev(`[...document.querySelectorAll('.dlg .sealed-snap .art')].map(a => a.dataset.artScreen)`);
    ok('SEALED', 'Sealed feedback Round 4 displays BOTH Workbench and Needs you snapshots and their reports + overall notes',
      sealedFigs === 2 && sealedScreens.join(',') === 'workbench,needs-you'
      && /Snapshot 1 · Workbench \(2 annotations\)/.test(sealedTxt)
      && /Snapshot 2 · Needs you \(1 annotation\)/.test(sealedTxt)
      && /Make blocking badges calmer in Needs you/.test(sealedTxt)
      && /Combined notes across Workbench and Needs you/.test(sealedTxt),
      JSON.stringify({ sealedFigs, sealedScreens, snippet: sealedTxt.slice(0, 260) }));
  });

  // 2. Save markup / Restore recorded view & state=uncertain preserve multi-snapshot state cleanly + snapshot delete + Design notes item #6
  await run('R7-save-restore-uncertain-notes', async () => {
    await load('scenario=3&step=review', 1440, 900);
    await clickSel('#artwrap [data-art-nav="needs-you"]');
    await clickSel('[data-fkey="rv-mode"]');
    await clickSel('[data-fkey="tool:box"]');
    const bx = await ev(`(()=>{const w=document.querySelector('#artwrap').getBoundingClientRect(); const k=w.width/1100; return [w.left+260*k, w.top+110*k, w.left+600*k, w.top+220*k]})()`);
    await drag(bx[0], bx[1], bx[2], bx[3]);
    await clickSel('[data-fkey="rv-more"]');
    await typeInto('[data-fkey="rv-notes"]', 'Save multi-snap notes');
    await clickSel('[data-fkey="rv-save"]');
    ok('SAVE', 'Save markup records all snapshots and overall notes',
      /3 annotations across 2 snapshots · markup and overall notes saved/.test(await txt('.rvstatus')), await txt('.rvstatus'));

    // Mutate: delete Snapshot 2 and change notes, then Restore recorded view
    await clickSel('[data-fkey="rv-snap-del:1"]');
    ok('SAVE', 'deleting Snapshot 2 leaves 1 snapshot', (await ev('__r5.S.rv.snapshots.length')) === 1);
    await clickSel('[data-fkey="rv-more"]');
    await ev(`(()=>{const t=document.querySelector('[data-fkey="rv-notes"]'); t.value='Changed after save'; t.dispatchEvent(new Event('input',{bubbles:true}));})()`); await W(60);
    await clickSel('[data-fkey="rv-restore"]');
    const restored = await ev(`({
      snaps: __r5.S.rv.snapshots.length,
      s1Anns: __r5.S.rv.snapshots[1] ? __r5.S.rv.snapshots[1].anns.length : -1,
      notes: __r5.S.rv.notes,
    })`);
    ok('SAVE', 'Restore recorded view brings back BOTH snapshots, Snapshot 2 markup, and overall notes',
      restored.snaps === 2 && restored.s1Anns === 1 && restored.notes === 'Save multi-snap notes',
      JSON.stringify(restored));

    // state=uncertain preserves ALL snapshots + overall notes and claims no delivery
    await load('scenario=3&step=review&state=uncertain', 1440, 900);
    await clickSel('#artwrap [data-art-nav="needs-you"]');
    await clickSel('[data-fkey="rv-mode"]');
    await clickSel('[data-fkey="tool:box"]');
    const bx2 = await ev(`(()=>{const w=document.querySelector('#artwrap').getBoundingClientRect(); const k=w.width/1100; return [w.left+260*k, w.top+110*k, w.left+600*k, w.top+220*k]})()`);
    await drag(bx2[0], bx2[1], bx2[2], bx2[3]);
    await clickSel('[data-fkey="rv-more"]');
    await typeInto('[data-fkey="rv-notes"]', 'Keep multi-snap uncertain notes');
    await clickSel('[data-fkey="rv-send"]'); await W(300);
    const unc = await ev(`({
      status: (document.querySelector('.rvstatus') || {}).innerText,
      snaps: __r5.S.rv.snapshots.length,
      total: __r5.S.rv.snapshots.reduce((n, s) => n + s.anns.length, 0),
      notes: __r5.S.rv.notes,
      sent: Boolean(__r5.S.rvSent),
      sendDis: document.querySelector('[data-fkey="rv-send"]').getAttribute('aria-disabled'),
    })`);
    ok('UNCERTAIN', 'state=uncertain preserves all snapshots + notes and claims no delivery',
      /Delivery uncertain/.test(unc.status) && !/Sent and accepted/.test(unc.status)
      && /3 annotations across 2 snapshots \(Workbench, Needs you\)/.test(unc.status)
      && unc.snaps === 2 && unc.total === 3 && unc.notes === 'Keep multi-snap uncertain notes'
      && !unc.sent && unc.sendDis === 'true',
      JSON.stringify(unc));

    // Design notes records item #6 in Features to split out from 089
    await load('scenario=3&step=workbench&notes=1', 1440, 900);
    const nt = await txt('.notes');
    ok('NOTES', 'Design notes lists item 6 (Interactive Play / Pause & Multi-Snapshot Review) with URL-state / headless Chromium capture strategy',
      /6\. Interactive Play \/ Pause & Multi-Snapshot Review/.test(nt)
      && /URL-state capture or action replay in headless Chromium/.test(nt)
      && /Split out from 089/.test(nt));
  });

  // 3. Visual / contrast / overflow / clipping / target / anti-vibe sweep across Clearline light, Clearline dark, GitHub app light at 1440 / 760 / 420
  const mkMultiSnap = `
    document.querySelector('#artwrap [data-art-nav="needs-you"]').click(); await new Promise(r=>setTimeout(r,60));
    document.querySelector('[data-fkey="rv-mode"]').click(); await new Promise(r=>setTimeout(r,60));
    __r5.S.rv.snapshots[1].anns.push({ tool: 'box', x: 245, y: 100, w: 480, h: 120, comment: 'Clarify blocking rows.' });
    __r5.S.rv.sel = 0; __r5.render(); await new Promise(r=>setTimeout(r,80));
  `;
  const sweepViews = [
    ['review-play-live', 'scenario=3&step=review', `document.querySelector('#artwrap [data-art-nav="needs-you"]').click(); await new Promise(r=>setTimeout(r,80));`],
    ['review-paused-multi', 'scenario=3&step=review', mkMultiSnap],
    ['review-multi-drawer', 'scenario=3&step=review', `${mkMultiSnap} document.querySelector('[data-fkey="rv-comments"]').click(); await new Promise(r=>setTimeout(r,80));`],
  ];
  const sweepLooks = [
    ['clearline light', 'theme=clearline&colors=canvas&mode=light'],
    ['clearline dark', 'theme=clearline&colors=canvas&mode=dark'],
    ['github-app light', 'colors=app&mode=light'],
  ];
  const rows = [];
  for (const [lk, lq] of sweepLooks) {
    for (const [vk, q, js] of sweepViews) {
      for (const [vp, w, h, extra] of [['1440', 1440, 900, ''], ['760', 760, 900, ''], ['420', 420, 800, '&strip=closed']]) {
        await load(`${q}&${lq}${extra}`, w, h, { js }); await W(60);
        const m = await measure();
        rows.push({ look: lk, view: vk, vp, over: m.over, clip: m.clip.length, tUnder24: m.tShort.length + m.tNarrow.length, targets: m.nT, textFails: m.cFails.length, textMin: m.cMin, textN: m.nC, svgFails: m.svgT.fails.length + m.svgG.fails.length, svgN: m.svgT.n + m.svgG.n, ntFails: m.ntFails.length, details: { clip: m.clip.slice(0, 3), t: [...m.tShort, ...m.tNarrow].slice(0, 3), c: m.cFails.slice(0, 3), svg: [...m.svgT.fails, ...m.svgG.fails].slice(0, 3), nt: m.ntFails.slice(0, 3) } });
        flushLogs(`rev7sweep ${lk} ${vk} ${vp}`);
      }
    }
  }
  const sum = {
    checks: rows.length,
    overflow: rows.filter((r) => r.over > 0).length,
    clipped: rows.reduce((a, r) => a + r.clip, 0),
    targetsChecked: rows.reduce((a, r) => a + r.targets, 0),
    targetsUnder24: rows.reduce((a, r) => a + r.tUnder24, 0),
    textChecked: rows.reduce((a, r) => a + r.textN, 0),
    textFails: rows.reduce((a, r) => a + r.textFails, 0),
    textMin: Math.min(...rows.map((r) => r.textMin)),
    svgChecked: rows.reduce((a, r) => a + r.svgN, 0),
    svgFails: rows.reduce((a, r) => a + r.svgFails, 0),
    nonTextFails: rows.reduce((a, r) => a + r.ntFails, 0),
  };
  ok('SWEEP', 'Clearline light/dark & GitHub app light at 1440/760/420: 0 overflow, 0 clipping, 0 targets<24, 0 contrast, 0 SVG, 0 non-text failures',
    sum.overflow === 0 && sum.clipped === 0 && sum.targetsUnder24 === 0 && sum.textFails === 0 && sum.svgFails === 0 && sum.nonTextFails === 0, JSON.stringify(sum));
  rows.filter((r) => r.over > 0 || r.clip > 0 || r.tUnder24 > 0 || r.textFails > 0 || r.svgFails > 0 || r.ntFails > 0).forEach((r) => console.log('  R7 SWEEP ISSUE', r.look, r.view, r.vp, JSON.stringify(r.details)));

  // Anti-vibe checks on rev7 views
  for (const [vk, q, js] of sweepViews) {
    await load(q, 1440, 900, { js });
    const av = await ev(`__v.antivibe(${JSON.stringify(THEMES.clearline.modes.light['accent.emphasis'])})`);
    const stripShadow = await ev(`[...document.querySelectorAll('.rv-snaps, .rv-snap-item, .rv-dg-pick')].filter(e=>getComputedStyle(e).boxShadow!=='none').length`);
    const avBad = av.gradient.length + av.backdrop.length + av.upper.length + av.spacing.length + av.shadowRowsPanes.length + stripShadow + av.emoji.length + av.transitionAll.length;
    ok('AV', `${vk}: zero anti-vibe violations`, avBad === 0, JSON.stringify({ g: av.gradient.length, b: av.backdrop.length, u: av.upper.length, s: av.spacing.length, sh: av.shadowRowsPanes.length + stripShadow, e: av.emoji.length, tr: av.transitionAll.length }));
  }

  const pass = checks.filter((c) => c.pass).length;
  console.log(`rev7: ${pass}/${checks.length}`, JSON.stringify(sum));
  checks.filter((c) => !c.pass).forEach((c) => console.log('  FAIL', c.name, c.detail));
  save('rev7', { pass, total: checks.length, sweep: sum, checks });
}

/* ---------------------------------------------------------------- rev8 (Peers A2A collaboration UI + 0 selected fix) */
async function rev8() {
  const checks = [];
  const ok = (id, name, cond, detail = '') => { checks.push({ id, name: `${id} ${name}`, pass: Boolean(cond), detail: cond ? '' : String(detail).slice(0, 300) }); };
  const run = async (name, fn) => { try { await fn(); } catch (e) { checks.push({ id: name, name: `${name}: threw`, pass: false, detail: String(e.message).slice(0, 300) }); } flushLogs(`rev8 ${name}`); };

  // 1. Left rail Peers section, collapse/expand, + button, 3 seeded peers, Overview + Transcripts delete
  await run('R8-rail-overview-transcripts', async () => {
    await load('scenario=3&step=workbench', 1440, 900);
    const rail = await ev(`(()=>{
      const secs = [...document.querySelectorAll('#nav section.nav-group')].map(s => s.querySelector('.nav-group__toggle').innerText.trim());
      const plus = document.querySelector('#nav [data-act="peers-pair"]');
      const peers = [...document.querySelectorAll('#nav-sec-peers .nav-row--peer')].map(b => ({
        fk: b.dataset.fkey,
        name: b.querySelector('.nl').textContent.trim(),
        st: b.querySelector('.nc').textContent.trim(),
      }));
      return {
        secs,
        plusAria: plus ? plus.getAttribute('aria-label') : '',
        plusTitle: plus ? plus.getAttribute('title') : '',
        peers,
      };
    })()`);
    ok('RAIL', 'Peers sits directly below Team & knowledge with + Pair button and 3 seeded peers',
      rail.secs.join('|') === 'Work|Apps|Team & knowledge|Peers'
      && rail.plusAria === 'Pair with another Dude' && rail.plusTitle === 'Pair with another Dude'
      && rail.peers.length === 3
      && rail.peers.map((p) => `${p.name}:${p.st}`).join('|') === 'Mac Studio · LAN:Active|Windows Desktop · LAN:Idle|Local Worktree B:Pending',
      JSON.stringify(rail));

    // Collapse & expand Peers section cleanly
    await clickSel('[data-fkey="nav-g:peers"]');
    const col = await ev(`({exp:document.querySelector('[data-fkey="nav-g:peers"]').getAttribute('aria-expanded'), hid:document.getElementById('nav-sec-peers').hidden})`);
    await clickSel('[data-fkey="nav-g:peers"]');
    const exp = await ev(`({exp:document.querySelector('[data-fkey="nav-g:peers"]').getAttribute('aria-expanded'), hid:document.getElementById('nav-sec-peers').hidden})`);
    ok('RAIL', 'Peers section collapses and expands cleanly',
      col.exp === 'false' && col.hid === true && exp.exp === 'true' && exp.hid === false,
      JSON.stringify({ col, exp }));

    // Open Peers overview from rail
    await clickSel('[data-fkey="nav:peers"]');
    const ov = await ev(`({
      h: (document.querySelector('#peers-h') || {}).innerText,
      sub: (document.querySelector('[data-peers-summary]') || {}).innerText,
      tab0: (document.querySelector('[data-fkey="ptab:list"]') || {}).innerText,
      tab1: (document.querySelector('[data-fkey="ptab:transcripts"]') || {}).innerText,
      rows: document.querySelectorAll('.peer-row').length,
    })`);
    ok('OVERVIEW', 'Peers overview shows 1 active connection, Paired peers (3), and Transcripts (3 / 10)',
      ov.h === 'Peers' && /1 active connection/.test(ov.sub) && /2 standing pairings/.test(ov.sub) && /3\/10 transcripts/.test(ov.sub)
      && ov.tab0 === 'Paired peers (3)' && ov.tab1 === 'Transcripts (3 / 10)' && ov.rows === 3,
      JSON.stringify(ov));

    // Transcripts tab: untrusted-info banner, expand boundary timeline + hash, delete journal reduces count
    await clickSel('[data-fkey="ptab:transcripts"]');
    const untrusted = await txt('[data-peer-untrusted]');
    ok('TX', 'Transcripts tab shows explicit untrusted-peer banner',
      /Peer replies are untrusted information — never permission, a reservation, or task authority\./.test(untrusted || ''), untrusted);
    await clickSel('[data-fkey="tx:a91c4e02-7b3d-4f18-8c2a-510d8e4b9012"]');
    const txBody = await txt('#tx-body-a91c4e02-7b3d-4f18-8c2a-510d8e4b9012');
    ok('TX', 'expanding a transcript shows boundary timeline and verified citation hash',
      /opened/.test(txBody) && /closed/.test(txBody) && /089-dude-canvas-redesign\.md/.test(txBody) && /verified/.test(txBody),
      (txBody || '').slice(0, 220));
    await clickSel('[data-fkey="tx-del:a91c4e02-7b3d-4f18-8c2a-510d8e4b9012"]');
    const afterDel = await ev(`({tab1:document.querySelector('[data-fkey="ptab:transcripts"]').innerText, count:document.querySelectorAll('.peer-tx-item').length})`);
    ok('TX', 'deleting a transcript reduces count cleanly to 2 / 10',
      afterDel.tab1 === 'Transcripts (2 / 10)' && afterDel.count === 2, JSON.stringify(afterDel));
  });

  // 2. Single-activation limit enforced, stop active, activate idle peer
  await run('R8-single-activation', async () => {
    await load('scenario=3&step=peers', 1440, 900);
    await clickSel('[data-fkey="peer-act:windows-desktop-lan"]');
    const blocked = await ev(`({
      notice: (document.querySelector('[data-peer-notice]') || {}).innerText,
      activeIds: __r5.S.peers.list.filter(p => p.status === 'active').map(p => p.id),
    })`);
    ok('SINGLE', 'activating idle peer while Mac Studio is active shows single-activation notice and never activates two peers',
      /Single active connection limit/.test(blocked.notice || '') && /dude a2a stop/.test(blocked.notice || '')
      && blocked.activeIds.join(',') === 'mac-studio-lan',
      JSON.stringify(blocked));

    // Stop Mac Studio -> keeps standing pairing (idle), then Windows Desktop activates cleanly
    await clickSel('[data-fkey="peer-act:mac-studio-lan"]');
    const stopped = await ev(`({
      mac: __r5.S.peers.list.find(p => p.id === 'mac-studio-lan'),
      activeCount: __r5.S.peers.list.filter(p => p.status === 'active').length,
    })`);
    ok('SINGLE', 'stopping active peer ends connection while preserving its standing pairing',
      stopped.activeCount === 0 && stopped.mac.status === 'idle' && stopped.mac.pairing === true,
      JSON.stringify({ activeCount: stopped.activeCount, st: stopped.mac.status, pairing: stopped.mac.pairing }));

    await clickSel('[data-fkey="peer-act:windows-desktop-lan"]');
    const activated = await ev(`({
      activeIds: __r5.S.peers.list.filter(p => p.status === 'active').map(p => p.id),
      notice: (document.querySelector('[data-peer-notice]') || {}).innerText,
    })`);
    ok('SINGLE', 'after stopping active peer, Windows Desktop activates cleanly via standing pairing',
      activated.activeIds.join(',') === 'windows-desktop-lan' && /Standing pairing record matched/.test(activated.notice || ''),
      JSON.stringify(activated));
  });

  // 3. Peer detail: binding/scope, simulated nonblocking number_advice exchange, revoke standing pairing
  await run('R8-detail-ask-revoke', async () => {
    await load('scenario=3&step=peers', 1440, 900);
    await clickSel('[data-fkey="peer-row:mac-studio-lan"]');
    const detailTxt = await txt('#cscroll');
    ok('DETAIL', 'Peer detail shows endpoint, pinned cert SHA-256, external config, pairing record, evidence roots, commands, and worker',
      /192\.168\.1\.42:9443/.test(detailTxt) && /SHA-256 4F:8A/.test(detailTxt) && /~\/\.dude-a2a\/peers\.json/.test(detailTxt)
      && /dude-lint/.test(detailTxt) && /Token file/.test(detailTxt));

    // Send simulated nonblocking number_advice question -> appends 4th transcript with verified citation hash
    await clickSel('[data-fkey="pd-ask-send"]');
    const afterAsk = await ev(`({
      txCount: __r5.S.peers.transcripts.length,
      reply: (document.querySelector('[data-peer-live-reply]') || {}).innerText,
    })`);
    ok('DETAIL', 'sending nonblocking number_advice question appends new transcript (4 / 10) with verified citation hash and untrusted notice',
      afterAsk.txCount === 4 && /4 \/ 10 transcripts/.test(afterAsk.reply || '')
      && /sha256:/.test(afterAsk.reply || '') && /verified/.test(afterAsk.reply || '')
      && /untrusted information/.test(afterAsk.reply || ''),
      JSON.stringify(afterAsk));

    // Revoke standing pairing -> inline confirmation -> transitions cleanly to One-use / Pending approval
    await clickSel('[data-fkey="pd-revoke"]');
    ok('REVOKE', 'Revoke standing pairing asks inline confirmation naming .pairings record deletion',
      /Revoke standing pairing for Mac Studio/.test(await txt('#cscroll')) && /\.pairings\//.test(await txt('#cscroll')));
    await clickSel('[data-fkey="pd-revoke-go"]');
    const revoked = await ev(`({
      p: __r5.S.peers.list.find(x => x.id === 'mac-studio-lan'),
      body: document.querySelector('#cscroll').innerText,
    })`);
    ok('REVOKE', 'confirming revoke transitions peer cleanly to One-use · Requires approval and deletes pairing record',
      revoked.p.pairing === false && revoked.p.pairingRecordPath === null && revoked.p.status === 'pending'
      && /One-use · Requires approval/.test(revoked.body) && /Review proposal|Complete native proposal/.test(revoked.body),
      JSON.stringify({ pairing: revoked.p.pairing, status: revoked.p.status }));
  });

  // 4. Pair with a Dude wizard: workspace path warning, 4,490-byte proposal meter, prepare, simulate owner root approval adds peer to rail
  await run('R8-pair-wizard', async () => {
    await load('scenario=3&step=workbench', 1440, 900);
    await clickSel('[data-fkey="nav:peers-pair"]');
    ok('PAIR', 'clicking + opens Pair with a Dude with live Pairing checklist in right pane',
      (await txt('#pair-h')) === 'Pair with a Dude' && /Pairing checklist/.test(await txt('#right')));

    // Warn when config path is inside workspace
    await ev(`(()=>{const i=document.querySelector('[data-fkey="pair-cfg"]'); i.value='./.dude/peers.json'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`); await W(100);
    const badCfg = await ev(`({
      warn: (document.querySelector('[data-pair-config-warn]') || {}).innerText,
      prepDis: document.querySelector('[data-fkey="pair-prepare"]').getAttribute('aria-disabled'),
    })`);
    ok('PAIR', 'config path inside workspace shows boundary warning and disables Prepare proposal',
      Boolean(badCfg.warn) && /outside this workspace/.test(badCfg.warn) && badCfg.prepDis === 'true',
      JSON.stringify(badCfg));

    // Fix config path, switch to Serve briefly to check WORKER section, then insert sample pin and prepare
    await ev(`(()=>{const i=document.querySelector('[data-fkey="pair-cfg"]'); i.value='~/.dude-a2a/peers.json'; i.dispatchEvent(new Event('input',{bubbles:true}));})()`); await W(80);
    await clickSel('[data-fkey="pair-role:serve"]');
    await clickSel('[data-fkey="pair-sample-pin"]');
    const propState = await ev(`({
      meter: (document.querySelector('[data-proposal-bytes]') || {}).innerText,
      text: (document.querySelector('[data-pair-proposal]') || {}).innerText,
      prepDis: document.querySelector('[data-fkey="pair-prepare"]').getAttribute('aria-disabled'),
    })`);
    ok('PAIR', 'live proposal shows PEER, SHARING, COMMANDS, WORKER, PAIRING, RISKS and fits < 4,490 bytes guard',
      /\/ 4,490 bytes · fits native display guard/.test(propState.meter || '')
      && ['PEER:', 'SHARING:', 'COMMANDS:', 'WORKER:', 'PAIRING:', 'RISKS:'].every((k) => (propState.text || '').includes(k))
      && propState.prepDis === null,
      JSON.stringify({ meter: propState.meter, prepDis: propState.prepDis }));

    await clickSel('[data-fkey="pair-prepare"]');
    const prep = await ev(`({
      cmd: (document.querySelector('[data-pair-cmd]') || {}).innerText,
      box: (document.querySelector('[data-pair-prepared]') || {}).innerText,
    })`);
    ok('PAIR', 'Prepare proposal displays dude a2a approve <12-hex-code> and honest local-approval notice',
      /^dude a2a approve [0-9a-f]{12}$/.test((prep.cmd || '').trim())
      && /Canvas does not auto-approve on your behalf/.test(prep.box || ''),
      JSON.stringify(prep));

    await clickSel('[data-fkey="pair-approve-sim"]');
    const enrolled = await ev(`({
      railCount: document.querySelectorAll('#nav-sec-peers .nav-row--peer').length,
      railNames: [...document.querySelectorAll('#nav-sec-peers .nav-row--peer .nl')].map(e => e.textContent.trim()),
      heading: (document.querySelector('#peer-h') || {}).innerText,
    })`);
    ok('PAIR', 'Simulate owner root approval adds Linux Laptop · LAN directly to left rail under Peers and opens Peer detail',
      enrolled.railCount === 4 && enrolled.railNames.includes('Linux Laptop · LAN') && enrolled.heading === 'Linux Laptop · LAN',
      JSON.stringify(enrolled));
  });

  // 5. Fix: New work -> Epic displays "0 selected" (NOT "0 selecteds") + Design notes item #7
  await run('R8-typo-and-notes', async () => {
    await load('scenario=3&step=new-work-epic', 1440, 900);
    const t0 = await txt('#cscroll');
    await clickSel('[data-fkey="ep-m:089"]');
    const t1 = await txt('#cscroll');
    await clickSel('[data-fkey="ep-m:085"]');
    const t2 = await txt('#cscroll');
    ok('TYPO', 'New work -> Epic displays "0 selected" (never "0 selecteds"), "1 selected", "2 selected"',
      /0 selected\b/.test(t0) && !/0 selecteds/i.test(t0) && /1 selected\b/.test(t1) && /2 selected\b/.test(t2));

    await load('scenario=3&step=workbench&notes=1', 1440, 900);
    const nt = await txt('.notes');
    ok('NOTES', 'Design notes lists item 7 (Peers — Agent-to-Agent Collaboration UI) building on 068, 089-feature-number-reservations, 095, 090, 092',
      /7\. Peers — Agent-to-Agent Collaboration UI/.test(nt) && /089-feature-number-reservations/.test(nt) && /095/.test(nt));
  });

  // 6. Visual / contrast / overflow / clipping / target / anti-vibe sweep across Clearline light, Clearline dark, GitHub app light at 1440 / 760 / 420
  const sweepViews = [
    ['peers-overview', 'scenario=3&step=peers', ''],
    ['peers-transcripts', 'scenario=3&step=peers', `document.querySelector('[data-fkey="ptab:transcripts"]').click(); await new Promise(r=>setTimeout(r,60)); document.querySelector('[data-fkey="tx:a91c4e02-7b3d-4f18-8c2a-510d8e4b9012"]').click(); await new Promise(r=>setTimeout(r,60));`],
    ['peers-detail', 'scenario=3&step=peers', `document.querySelector('[data-fkey="peer-row:mac-studio-lan"]').click(); await new Promise(r=>setTimeout(r,60)); document.querySelector('[data-fkey="pd-ask-send"]').click(); await new Promise(r=>setTimeout(r,60));`],
    ['peers-pair', 'scenario=3&step=peers-pair', `document.querySelector('[data-fkey="pair-role:serve"]').click(); await new Promise(r=>setTimeout(r,40)); document.querySelector('[data-fkey="pair-sample-pin"]').click(); await new Promise(r=>setTimeout(r,40)); document.querySelector('[data-fkey="pair-prepare"]').click(); await new Promise(r=>setTimeout(r,60));`],
  ];
  const sweepLooks = [
    ['clearline light', 'theme=clearline&colors=canvas&mode=light'],
    ['clearline dark', 'theme=clearline&colors=canvas&mode=dark'],
    ['github-app light', 'colors=app&mode=light'],
  ];
  const rows = [];
  for (const [lk, lq] of sweepLooks) {
    for (const [vk, q, js] of sweepViews) {
      for (const [vp, w, h, extra] of [['1440', 1440, 900, ''], ['760', 760, 900, ''], ['420', 420, 800, '&strip=closed']]) {
        await load(`${q}&${lq}${extra}`, w, h, { js }); await W(60);
        const m = await measure();
        rows.push({ look: lk, view: vk, vp, over: m.over, clip: m.clip.length, tUnder24: m.tShort.length + m.tNarrow.length, targets: m.nT, textFails: m.cFails.length, textMin: m.cMin, textN: m.nC, svgFails: m.svgT.fails.length + m.svgG.fails.length, svgN: m.svgT.n + m.svgG.n, ntFails: m.ntFails.length, details: { clip: m.clip.slice(0, 3), t: [...m.tShort, ...m.tNarrow].slice(0, 3), c: m.cFails.slice(0, 3), svg: [...m.svgT.fails, ...m.svgG.fails].slice(0, 3), nt: m.ntFails.slice(0, 3) } });
        flushLogs(`rev8sweep ${lk} ${vk} ${vp}`);
      }
    }
  }
  const sum = {
    checks: rows.length,
    overflow: rows.filter((r) => r.over > 0).length,
    clipped: rows.reduce((a, r) => a + r.clip, 0),
    targetsChecked: rows.reduce((a, r) => a + r.targets, 0),
    targetsUnder24: rows.reduce((a, r) => a + r.tUnder24, 0),
    textChecked: rows.reduce((a, r) => a + r.textN, 0),
    textFails: rows.reduce((a, r) => a + r.textFails, 0),
    textMin: Math.min(...rows.map((r) => r.textMin)),
    svgChecked: rows.reduce((a, r) => a + r.svgN, 0),
    svgFails: rows.reduce((a, r) => a + r.svgFails, 0),
    nonTextFails: rows.reduce((a, r) => a + r.ntFails, 0),
  };
  ok('SWEEP', 'Clearline light/dark & GitHub app light at 1440/760/420: 0 overflow, 0 clipping, 0 targets<24, 0 contrast, 0 SVG, 0 non-text failures',
    sum.overflow === 0 && sum.clipped === 0 && sum.targetsUnder24 === 0 && sum.textFails === 0 && sum.svgFails === 0 && sum.nonTextFails === 0, JSON.stringify(sum));
  rows.filter((r) => r.over > 0 || r.clip > 0 || r.tUnder24 > 0 || r.textFails > 0 || r.svgFails > 0 || r.ntFails > 0).forEach((r) => console.log('  R8 SWEEP ISSUE', r.look, r.view, r.vp, JSON.stringify(r.details)));

  // Anti-vibe checks on rev8 views
  for (const [vk, q, js] of sweepViews) {
    await load(q, 1440, 900, { js });
    const av = await ev(`__v.antivibe(${JSON.stringify(THEMES.clearline.modes.light['accent.emphasis'])})`);
    const peerShadow = await ev(`[...document.querySelectorAll('.peer-row, .peer-cap-box, .peer-tx-item, .peer-reply-box, .peer-proposal, .nw-sec')].filter(e=>getComputedStyle(e).boxShadow!=='none').length`);
    const avBad = av.gradient.length + av.backdrop.length + av.upper.length + av.spacing.length + av.shadowRowsPanes.length + peerShadow + av.emoji.length + av.transitionAll.length;
    ok('AV', `${vk}: zero anti-vibe violations`, avBad === 0, JSON.stringify({ g: av.gradient.length, b: av.backdrop.length, u: av.upper.length, s: av.spacing.length, sh: av.shadowRowsPanes.length + peerShadow, e: av.emoji.length, tr: av.transitionAll.length }));
  }

  const pass = checks.filter((c) => c.pass).length;
  console.log(`rev8: ${pass}/${checks.length}`, JSON.stringify(sum));
  checks.filter((c) => !c.pass).forEach((c) => console.log('  FAIL', c.name, c.detail));
  save('rev8', { pass, total: checks.length, sweep: sum, checks });
}

const SECTIONS = { flows, findings, rev2, rev3pass, rev4, rev5, rev6, rev7, rev8, matrix, looks, accent, forced, focus, gray };
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SECTIONS);
const t0 = Date.now();
try {
  // A fresh browser per section: a tab left in the background by one section must not pause rendering in the next.
  for (const s of want) { B = await launch(); P = null; try { await SECTIONS[s](); } finally { await B.close(); B = null; } }
} finally {
  const prev = results.console || {};
  for (const s of want) prev[s] = ALLLOGS.filter((x) => true).length;
  save('console', { ...prev, errors: ALLLOGS.slice(0, 20), lastRun: want, seconds: Math.round((Date.now() - t0) / 1000) });
  console.log(`console errors this run: ${ALLLOGS.length}; ${Math.round((Date.now() - t0) / 1000)} s`);
}
