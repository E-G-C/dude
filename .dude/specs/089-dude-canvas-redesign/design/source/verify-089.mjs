// Feature 089 Phase 1 canonical mock verification suite.
// Verifies T001 acceptance criteria against .dude/specs/089-dude-canvas-redesign/design/dude-canvas-redesign.html.
// Usage: node .dude/specs/089-dude-canvas-redesign/design/source/verify-089.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, MOCK, sleep } from './cdp.mjs';
import { HELPERS } from './vlib.mjs';

const SOURCE = path.dirname(fileURLToPath(import.meta.url));
const DESIGN = path.resolve(SOURCE, '..');
const MOCK_FILE = path.join(DESIGN, 'dude-canvas-redesign.html');

let B, P;
const checks = [];
const consoleErrs = [];

const ok = (group, name, cond, detail = '') => {
  checks.push({ group, name, pass: Boolean(cond), detail: cond ? '' : String(detail).slice(0, 320) });
};
const run = async (group, name, fn) => {
  try {
    await fn();
  } catch (e) {
    checks.push({ group, name: `${name}: threw`, pass: false, detail: String(e && e.stack ? e.message : e).slice(0, 320) });
  }
  if (P && P.logs.length) {
    consoleErrs.push({ where: `${group}/${name}`, logs: [...P.logs] });
    P.logs.length = 0;
  }
};

async function page() {
  if (!P) P = await B.newPage();
  return P;
}
async function load(q, w = 1440, h = 900, o = {}) {
  const p = await page();
  await p.viewport(w, h, o.dpr || 1);
  await p.media(o.forced
    ? [{ name: 'forced-colors', value: 'active' }, { name: 'prefers-color-scheme', value: o.dark ? 'dark' : 'light' }]
    : [{ name: 'forced-colors', value: 'none' }, { name: 'prefers-color-scheme', value: o.dark ? 'dark' : 'light' }]);
  p.logs.length = 0;
  await p.goto(`${MOCK}?${q}&fast=1`, 320);
  await p.eval(HELPERS);
  if (o.js) {
    await p.eval(`(async()=>{${o.js}})()`);
    await sleep(160);
  }
  return p;
}
const ev = (expr) => P.eval(expr);
const W = (ms = 260) => sleep(ms);
const txt = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); return e ? e.innerText : null})()`);
const has = (sel) => ev(`Boolean(document.querySelector(${JSON.stringify(sel)}))`);
const attr = (sel, a) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); return e ? e.getAttribute(${JSON.stringify(a)}) : null})()`);
const fkey = () => ev('(document.activeElement && document.activeElement.dataset && document.activeElement.dataset.fkey) || (document.activeElement||{}).id || ""');
async function clickSel(sel) { await P.clickSel(sel); await W(100); }
async function setVal(sel, val) {
  await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) throw new Error('missing ${sel}'); e.focus(); e.value=${JSON.stringify(val)}; e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
  await W(120);
}
/* Simulates the user answering every open Inbox request, which clears the pending-request precondition (FR-022). */
const CLEAR_INBOX = `openRequests().forEach((q) => { rqs(q.id).phase = 'applied'; }); render();`;
/* The eight direct lifecycle actions: seven item actions plus Save memory update. */
const ITEM_ACTS = ['define', 'ship', 'work', 'flag', 'reopen', 'brainstorm', 'track'];
const MEM_KEY = 'guardrails:12';
const QUEUE_COPY = /actions queue|action is queued|Queued: session busy|queued and starts/i;

/* =====================================================================
   1. Static & DOM Negative Audit (Zero split-out or dead controls)
   ===================================================================== */
async function checkNegativeScope() {
  await run('scope', 'bundle static scan', async () => {
    const html = fs.readFileSync(MOCK_FILE, 'utf8');
    const jsStart = html.indexOf('/* ---- r5-core.js ---- */');
    const mockStart = html.indexOf('/* ---- r5-mock.js ---- */');
    const productJs = html.slice(jsStart, mockStart);
    const allJs = html.slice(jsStart);
    const cssStart = html.indexOf('<style>');
    const cssEnd = html.indexOf('</style>');
    const css = html.slice(cssStart, cssEnd);
    const scriptsText = ['build.mjs', 'cdp.mjs', 'shots.mjs', 'verify.mjs'].map((f) => fs.readFileSync(path.join(SOURCE, f), 'utf8')).join('\n');
    ok('scope', 'zero /Users/eg or session-state paths in source scripts, CSS, and bundled JS', !/\/Users\/eg|session-state/.test(scriptsText + css + allJs));
    ok('scope', 'r5-apps.js and r5-peers.js excluded from bundle', !html.includes('r5-apps.js') && !html.includes('r5-peers.js'));
    ok('scope', 'zero A2UI mentions in product JS', !/\ba2ui\b/i.test(productJs));
    ok('scope', 'zero Pele / Mermaid source disclosures in product JS/CSS', !/obsidianmd\/pele|Mermaid source|\bmmd-src\b/i.test(productJs + css));
    ok('scope', 'zero Prose Polisher / PACK_APPS in product JS', !/Prose Polisher|PACK_APPS/i.test(productJs));
    ok('scope', 'zero Peers / Pair with a Dude in product JS', !/Pair with a Dude|peersState/i.test(productJs));
    ok('scope', 'zero Play/Pause or Snapshots strip in product JS', !/Play \/ Pause|Play mode|Snapshots \(/i.test(productJs));
    ok('scope', 'zero 4-mode New Epic / GitHub issues intake in product JS', !/New Epic|GitHub issue|nw-switch/i.test(productJs));
    ok('scope', 'zero Workbench v2 comparison in product JS', !/Workbench v2|VIEWS\.v2/i.test(productJs));
    ok('scope', 'zero Paper / Fluent Classic theme presets in data/JS', !/Fluent Classic|"paper"|"fluent-classic"/i.test(html));
    // Phase 1 Reviewer rejection fixes, static half
    ok('scope', 'B1: lifecycle never derives Design approval from work_domain classification', !/cls\[1\]\s*===\s*'design'/.test(productJs));
    ok('scope', 'B2: zero "actions queue" copy and zero queued dispatch path in product JS', !/actions queue|'queued'|Queued: session busy|queued and starts/i.test(productJs));
    ok('scope', 'B3: zero inline context pane (.inline-ctx / rightInline) in product JS and CSS', !/inline-ctx|rightInline/.test(productJs + css));
    ok('scope', 'B4: zero .ctx2 Why/What narration blocks in product JS and CSS', !/ctx2|Why your approval is needed|What it unblocks/.test(productJs + css));
    ok('scope', 'NB1: neutral work-item wording (no feature/idea labels in the reviewed strings)',
      !/More feature actions|the idea was saved|in the idea file|unfinished feature|each idea ledger|"Feature views"|aria-label="Feature views"/.test(productJs));
  });

  await run('scope', 'left rail & mock strip structure', async () => {
    await load('scenario=3&step=workbench', 1440, 900);
    const groups = await ev(`[...document.querySelectorAll('#nav .nav-group__toggle')].map(b=>b.innerText.trim())`);
    const rows = await ev(`[...document.querySelectorAll('#nav .nav-row .nl')].map(s=>s.innerText.trim())`);
    ok('scope', 'left rail has ONLY Work and Team & knowledge collapsible groups', JSON.stringify(groups) === JSON.stringify(['Work', 'Team & knowledge']), JSON.stringify(groups));
    ok('scope', 'left rail items match 089 exact set + Settings footer', JSON.stringify(rows) === JSON.stringify(['Workbench', 'Inbox', 'New work', 'Specialists', 'Skills', 'Packs', 'Memory', 'Settings']), JSON.stringify(rows));
    ok('scope', 'no Apps or Peers controls in DOM', !(await has('[data-fkey="nav-g:apps"]')) && !(await has('[data-fkey="nav-g:peers"]')) && !(await has('[data-fkey="nav:peers-pair"]')));
    const scens = await ev(`[...document.querySelectorAll('[data-mk="scenario"] option')].map(o=>o.value)`);
    ok('scope', 'mock strip offers Scenarios 1-6 only (no Scenario 7 v2)', JSON.stringify(scens) === JSON.stringify(['1', '2', '3', '4', '5', '6']), JSON.stringify(scens));

    // Check Design notes covers Surfaces 1-8, Departures D1-D9, and Follow-Up Ideas 098-109
    await clickSel('[data-mk-act="notes"]');
    const nt = await txt('#cscroll');
    ok('scope', 'Design notes documents Surfaces 1-8, Departures D1-D9, and Follow-Up Ideas 098-109',
      /In-Scope Surfaces \(1–8\)/.test(nt) && /D1/.test(nt) && /D9/.test(nt) && /098/.test(nt) && /109/.test(nt) && /Out of 089 Scope/i.test(nt));
  });
}

/* =====================================================================
   2. All Eight In-Scope Surfaces Functional Verification
   ===================================================================== */
async function checkSurfaces() {
  // Surface 1: Shell, <1080px drawer, Find work across work + catalogs
  await run('surface-1', 'three-pane shell, drawer, and Find work', async () => {
    await load('scenario=3&step=workbench&strip=closed', 1440, 900);
    const rects = await ev('__v.paneRects()');
    ok('surface-1', '1440px renders docked nav, center, right panes', Boolean(rects.nav && rects.center && rects.right), JSON.stringify(rects));
    await clickSel('[data-fkey="nav-g:team"]');
    ok('surface-1', 'collapsible Team & knowledge section toggles cleanly', (await attr('[data-fkey="nav-g:team"]', 'aria-expanded')) === 'false');
    await clickSel('[data-fkey="nav-g:team"]');

    // Find work across records and catalogs
    await clickSel('[data-fkey="finder"]');
    await setVal('[data-fkey="finder-q"]', 'beads');
    const opts = await ev(`[...document.querySelectorAll('#finder-list [role="option"]')].map(x=>x.innerText.trim())`);
    ok('surface-1', 'Find work searches catalogs (e.g. Packs) as well as work records', opts.some((t) => /Pack/.test(t) && /beads/i.test(t)), JSON.stringify(opts));
    await P.key('Escape'); await W(100);
    ok('surface-1', 'Escape closes Find work and restores focus', !(await has('#finder-list')) && (await fkey()) === 'finder');

    // <1080px drawer
    await load('scenario=3&step=workbench&strip=closed', 768, 900);
    ok('surface-1', '768px hides docked rail and shows menu button', !(await has('#nav')) && (await has('[data-fkey="nav-toggle"]')));
    await clickSel('[data-fkey="nav-toggle"]');
    ok('surface-1', '768px opens modal drawer', (await has('#nav.drawer[role="dialog"][aria-modal="true"]')));
    await P.key('Escape'); await W(100);
    ok('surface-1', 'Escape closes drawer and returns focus to nav-toggle', !(await has('#nav.drawer')) && (await fkey()) === 'nav-toggle');

    // Contextual right pane never shows stale Recent activity beside New work or Settings
    await load('scenario=1&step=capture&strip=closed', 1440, 900);
    ok('surface-1', 'New work right pane shows About New work (never Recent activity)', /About New work/.test(await txt('#right')) && !/Recent activity/.test(await txt('#right')));
    await load('scenario=6&step=appearance&strip=closed', 1440, 900);
    ok('surface-1', 'Settings Appearance right pane shows actual-size Live preview (never Recent activity)', /Live preview at actual size/.test(await txt('#right')) && !/Recent activity/.test(await txt('#right')));
  });

  // Surface 2: Themes & Appearance
  await run('surface-2', 'themes, modes, fonts, density, and Follow GitHub app theme', async () => {
    await load('scenario=6&step=appearance', 1440, 900);
    const def = await ev(`({theme:document.querySelector('#app').dataset.theme, mode:document.querySelector('#app').dataset.mode, density:document.querySelector('#app').dataset.density, fs:getComputedStyle(document.querySelector('#app')).fontSize})`);
    ok('surface-2', 'defaults to Clearline light, Comfortable density, 14px text', def.theme === 'clearline' && def.mode === 'light' && def.density === 'comfortable' && def.fs === '14px', JSON.stringify(def));
    const themeRadios = await ev(`[...document.querySelectorAll('input[name="theme"]')].map(i=>i.value)`);
    ok('surface-2', 'Theme options are strictly clearline, dude, strata', JSON.stringify(themeRadios) === JSON.stringify(['clearline', 'dude', 'strata']), JSON.stringify(themeRadios));
    const textRadios = await ev(`[...document.querySelectorAll('input[name="text"]')].map(i=>i.value)`);
    ok('surface-2', 'Text size offers 13, 14, 15, 16', JSON.stringify(textRadios) === JSON.stringify(['13', '14', '15', '16']), JSON.stringify(textRadios));
    await clickSel('[data-fkey="src:app"]');
    const appFollow = await ev(`({theme:document.querySelector('#app').dataset.theme, themeDis:document.querySelector('input[name="theme"]').disabled, pv:document.querySelector('#preview').innerText})`);
    ok('surface-2', 'Follow GitHub app theme applies host theme and disables Canvas theme overrides', appFollow.theme === 'github-app-observed' && appFollow.themeDis && /GitHub app/.test(appFollow.pv), JSON.stringify(appFollow));
    await load('scenario=6&step=compare', 1440, 900);
    const cmpCells = await ev(`[...document.querySelectorAll('.cmpcell > h3')].map(h=>h.innerText.trim())`);
    ok('surface-2', 'Theme comparison shows strictly the 4 in-scope presets light & dark (8 cells)', cmpCells.length === 8 && !cmpCells.some((c) => /Paper|Fluent Classic/.test(c)), JSON.stringify(cmpCells));
  });

  // Surface 3: 067 obligations (quiet classification, shared stage, progress report, base capture)
  await run('surface-3', '067 classification, stage, progress report, and base capture', async () => {
    await load('scenario=3&step=workbench', 1440, 900);
    const clsCheck = await ev(`(()=>{
      const rows = [...document.querySelectorAll('[role="row"][aria-level="1"]')];
      const withCls = rows.filter(r => r.querySelector('.cls'));
      const tokensOk = withCls.every(r => { const c = r.querySelector('.cls'); return Boolean(c.dataset.workIntent || c.dataset.workDomain); });
      const withoutCls = rows.filter(r => !r.querySelector('.cls'));
      const noPlaceholders = withoutCls.every(r => !/Not set|Unclassified|Unrecognized/i.test(r.innerText));
      return { total: rows.length, withCls: withCls.length, withoutCls: withoutCls.length, tokensOk, noPlaceholders };
    })()`);
    ok('surface-3', 'quiet classification renders with normalized data tokens and zero placeholders on unclassified items', clsCheck.withCls > 0 && clsCheck.withoutCls > 0 && clsCheck.tokensOk && clsCheck.noPlaceholders, JSON.stringify(clsCheck));

    // Closed item (046) uses shared stage "Closed"
    await load('scenario=2&step=resolved', 1440, 900);
    const t046 = await txt('#cscroll');
    ok('surface-3', '046 Closed item shows stage Closed, does not claim implementation, and has Progress report', /Closed/.test(t046) && /does not mean the work was implemented/i.test(t046) && (await has('[data-progress-report]')));

    // Tracked Beads work shows phases as "Not exposed" without Markdown backfill
    await load('scenario=3&step=tracked-beads', 1440, 900);
    await clickSel('[data-fkey="row:i:.dude/ideas/089-dude-canvas-redesign.md"]');
    const prTracked = await txt('[data-progress-report]');
    ok('surface-3', 'tracked Beads progress report shows Current phases: Not exposed', /Not exposed/.test(prTracked), prTracked);

    // 089 Overview progress report shows Design approval as sole required gate & Waiting for you
    await load('scenario=3&step=item-089', 1440, 900);
    const pr089 = await txt('[data-progress-report]');
    const app089 = await txt('#app');
    ok('surface-3', '089 progress report lists stage, current phase, Proposed design status, sole Design approval gate, and Waiting for you',
      /In progress/.test(pr089) && /Phase 2/.test(pr089) && /Proposed/.test(pr089) && /Design approval \(sole required gate\)/.test(pr089) && /Waiting for you/.test(pr089), pr089);
    ok('surface-3', '089 details never show legacy pre-067 "This feature is still an idea" wording', !/This feature is still an idea/i.test(app089));

    // 089 Scenario 2 blank open questions NEVER trigger Waiting for you
    await load('scenario=2&step=idea', 1440, 900);
    const prS2 = await txt('[data-progress-report]');
    ok('surface-3', '089 Scenario 2 snapshot reports unconfirmed request coverage and blank Q&A never claims Waiting for you',
      /unconfirmed/i.test(prS2) && !/Clarification \(Spec Lead/.test(prS2), prS2);

    // Base New work capture (FR-015): single textarea, Submit / Save / Cancel, zero classification controls
    await load('scenario=1&step=capture', 1440, 900);
    const nwCheck = await ev(`({
      base: Boolean(document.querySelector('[data-base-capture]')),
      selects: document.querySelectorAll('#cscroll select').length,
      radios: document.querySelectorAll('#cscroll input[type="radio"]').length,
      checks: document.querySelectorAll('#cscroll input[type="checkbox"]').length,
      btns: [...document.querySelectorAll('#cscroll .row-actions button')].map(b=>b.innerText.trim()),
      hasClsWord: /work_intent|work_domain|classification/i.test(document.querySelector('#cscroll').innerText),
    })`);
    ok('surface-3', 'New work base capture has ONLY description textarea + Submit/Save/Cancel and zero classification controls',
      nwCheck.base && nwCheck.selects === 0 && nwCheck.radios === 0 && nwCheck.checks === 0
      && JSON.stringify(nwCheck.btns) === JSON.stringify(['Submit', 'Save', 'Cancel']) && !nwCheck.hasClsWord, JSON.stringify(nwCheck));

    // Test Submit read-back
    await clickSel('[data-fkey="cap-submit"]');
    await W(320);
    ok('surface-3', 'Submit confirms and reads back Saved: 001 with literal text preserved',
      /Saved: 001/.test(await txt('#cscroll')) && /brainstorming continues/i.test(await txt('#cscroll')));

    // Test Cancel keeps draft
    await load('scenario=1&step=capture', 1440, 900);
    await setVal('[data-fkey="cap"]', 'Keep this exact draft on cancel');
    await clickSel('[data-fkey="cap-cancel"]');
    await clickSel('[data-fkey="nav:new"]');
    ok('surface-3', 'Cancel returns to Inbox and preserves draft in New work', (await ev(`document.querySelector('#cap').value`)) === 'Keep this exact draft on cancel');

    // Test deterministic 5-priority disabling order linked via aria-describedby="cap-why"
    await load('scenario=1&step=capture&state=disconnected', 1440, 900);
    ok('surface-3', 'blocker priority 1 (disconnected) disables Submit/Save via aria-describedby',
      (await attr('[data-fkey="cap-submit"]', 'aria-describedby')) === 'cap-why' && /Reconnecting/i.test(await txt('#cap-why')));

    await load('scenario=3&step=new-work', 1440, 900);
    await setVal('[data-fkey="cap"]', 'Draft while Inbox request pending');
    ok('surface-3', 'blocker priority 3 (pending Inbox request) disables Submit/Save with plain reason',
      (await attr('[data-fkey="cap-submit"]', 'aria-disabled')) === 'true' && /pending request in Inbox/i.test(await txt('#cap-why')));
    // Priority 2 (unfinished import) outranks priority 3 (pending Inbox request)
    await ev(`__r5.S.imp = { step: 2, reqOn: true, done: false }; __r5.render();`);
    await W(80);
    ok('surface-3', 'blocker priority 2 (unfinished import) outranks pending Inbox request',
      /active artifact import/i.test(await txt('#cap-why')));

    await load('scenario=1&step=capture&state=uncertain', 1440, 900);
    await clickSel('[data-fkey="cap-submit"]');
    await W(250);
    ok('surface-3', 'blocker priority 4 (uncertain earlier capture) keeps draft and never resends',
      /Delivery uncertain/i.test(await txt('#cscroll')) && /earlier capture could not be confirmed/i.test(await txt('#cap-why')) && (await ev(`document.querySelector('#cap').value`)).length > 10);

    await load('scenario=1&step=capture&state=busy', 1440, 900);
    ok('surface-3', 'blocker priority 5 (busy session) disables Submit/Save with plain reason',
      (await attr('[data-fkey="cap-submit"]', 'aria-disabled')) === 'true' && /busy finishing another turn/i.test(await txt('#cap-why')));
  });

  // Surface 4: Workbench grouping + List/Board/Map + 6 SVG visuals + <620px compact rows
  await run('surface-4', 'Workbench grouping, views, compact rows, and 6 SVG visuals', async () => {
    await load('scenario=3&step=workbench', 1440, 900);
    for (const grp of ['stage', 'epics', 'workstreams', 'domain', 'lane']) {
      await setVal('[data-fkey="wb-group"]', grp);
      ok('surface-4', `Workbench Group by ${grp} renders groups without errors`, (await ev(`document.querySelectorAll('.wgrp').length`)) > 0);
    }
    await setVal('[data-fkey="wb-group"]', 'epics');
    ok('surface-4', 'Epics grouping is read-only with zero create-epic button', !/Create.*Epic/i.test(await txt('#cscroll')) && (await has('.dg-cols')));
    ok('surface-4', 'Hatched segmented progress bars use SVG patterns pt-prog and pt-blk', (await has('#pt-prog')) && (await has('#pt-blk')) && (await has('.pbar')));
    await clickSel('[data-fkey="wbv:board"]');
    ok('surface-4', 'Workbench Board renders 4 columns', (await ev(`document.querySelectorAll('.bcol').length`)) === 4);
    await clickSel('[data-fkey="wbv:map"]');
    ok('surface-4', 'Workbench Map renders Prerequisite Graph and Task Flow DAG with Text versions',
      (await ev(`document.querySelectorAll('.dg-cols').length`)) >= 2 && (await ev(`document.querySelectorAll('.dg-discs details').length`)) >= 2);

    // <620px list width compact rows preserve number, title, classification words, stage, progress
    await load('scenario=3&step=workbench&strip=closed', 600, 900);
    const compactRow = await ev(`(()=>{
      const row = document.querySelector('[data-fkey="row:i:.dude/ideas/089-dude-canvas-redesign.md"]');
      if (!row) return null;
      const cell = row.querySelector('[role="gridcell"]');
      return { cols: getComputedStyle(cell).gridTemplateColumns.split(' ').length, text: row.innerText, hasCls: Boolean(row.querySelector('.cls')), hasBar: Boolean(row.querySelector('.pbar')) };
    })()`);
    ok('surface-4', '<620px compact row stacks metadata and preserves number, title, classification, stage, progress',
      compactRow && compactRow.cols === 2 && /089/.test(compactRow.text) && /Dude Canvas Redesign/.test(compactRow.text) && compactRow.hasCls && /In progress/.test(compactRow.text) && compactRow.hasBar, JSON.stringify(compactRow));
  });

  // Surface 5: 8 Direct lifecycle actions + confirmation dialogs + collapsed prompt
  await run('surface-5', '8 direct lifecycle actions, confirmations, and collapsed prompt', async () => {
    // Reopen on 046 requires confirmation; Cancel leaves state unchanged; Confirm reopens
    await load('scenario=2&step=resolved', 1440, 900);
    ok('surface-5', 'collapsed Session prompt disclosure present on item', (await has('details.sprompt:not([open])')));
    await clickSel('[data-fkey="act:reopen"]');
    ok('surface-5', 'Reopen opens confirmation dialog before sending', (await has('.dlg')) && /Confirm: Reopen/.test(await txt('.dlg')));
    await clickSel('[data-fkey="cfm-cancel"]');
    ok('surface-5', 'cancelling Reopen confirmation leaves stage Closed', /Closed/.test(await txt('.sub')));
    await clickSel('[data-fkey="act:reopen"]');
    await clickSel('[data-fkey="cfm-go"]');
    await W(350);
    ok('surface-5', 'confirming Reopen updates stage to Captured after read-back', /Captured/.test(await txt('.sub')));

    // Define on 089 S2 -> guardrail checkpoint
    await load('scenario=2&step=idea', 1440, 900);
    await clickSel('[data-fkey="act:define"]');
    await W(350);
    ok('surface-5', 'Define sends directly and reaches guardrail checkpoint', /guardrail checkpoint/i.test(await txt('.astat')));

    // Continue work on 097 S3: blocked while the six S3 Inbox requests are pending (FR-022), runs once they are answered
    await load('scenario=3&step=work-active', 1440, 900);
    await clickSel('[data-fkey="ftab:overview"]');
    const workBlk = await ev(`(()=>{const b=document.querySelector('[data-fkey="act:work"]'); const d=b && document.getElementById(b.getAttribute('aria-describedby')||''); return { dis: b && b.getAttribute('aria-disabled'), why: d ? d.innerText : '' };})()`);
    ok('surface-5', 'Continue work is blocked before dispatch while Inbox requests are pending', workBlk.dis === 'true' && /pending requests in Inbox first/.test(workBlk.why), JSON.stringify(workBlk));
    await clickSel('[data-fkey="act:work"]');
    await W(300);
    ok('surface-5', 'clicking blocked Continue work sends nothing and queues nothing', !(await has('.astat')) && (await ev('Object.keys(__r5.S.act).length')) === 0);
    await ev(CLEAR_INBOX); await W(80);
    await clickSel('[data-fkey="act:work"]');
    await W(350);
    ok('surface-5', 'Continue work runs and settles T002 in simulated read-back', /settled to Done/i.test(await txt('.astat')));

    // Ship on 087 S3 opens Ship plan approval
    await load('scenario=3&step=ship-plan', 1440, 900);
    await clickSel('[data-fkey="ship-approve"]');
    await W(250);
    ok('surface-5', 'Ship plan approval confirms and starts ordered plan', /Confirmed & read back/i.test(await txt('.astat')));

    // Track in Beads on 089 S3 (via More actions menu): blocked while Inbox requests are pending, then confirmation-gated
    await load('scenario=3&step=item-089', 1440, 900);
    await clickSel('[data-fkey="item-more"]');
    const trackBlk = await ev(`(()=>{const b=document.querySelector('[data-fkey="im:track"]'); const d=b && document.getElementById(b.getAttribute('aria-describedby')||''); return { dis: b && b.getAttribute('aria-disabled'), why: d ? d.innerText : '', label: document.querySelector('.menu[role="menu"]').getAttribute('aria-label') };})()`);
    ok('surface-5', 'Track in Beads menu item is blocked with a plain reason while Inbox requests are pending; menu is "More work actions"',
      trackBlk.dis === 'true' && /pending requests in Inbox first/.test(trackBlk.why) && trackBlk.label === 'More work actions', JSON.stringify(trackBlk));
    await clickSel('[data-fkey="im:track"]');
    ok('surface-5', 'clicking blocked Track in Beads opens no dialog and leaves the lane unchanged', !(await has('.dlg')) && (await ev('__r5.S.tracked')) === false);
    await P.key('Escape'); await W(80);
    await ev(CLEAR_INBOX); await W(80);
    await clickSel('[data-fkey="item-more"]');
    await clickSel('[data-fkey="im:track"]');
    ok('surface-5', 'Track in Beads opens confirmation dialog', (await has('.dlg')) && /Confirm: Track in Beads/.test(await txt('.dlg')));
    await clickSel('[data-fkey="cfm-go"]');
    await W(350);
    ok('surface-5', 'confirming Track in Beads activates Beads lane', (await ev('__r5.S.tracked')) === true);
  });

  // Surface 6: Email-client Inbox (6 classes, 10 outcomes, reserved response space, optional note, Save as work item)
  await run('surface-6', 'email-client Inbox, 6 classes, 10 outcomes, reserved response space', async () => {
    await load('scenario=3&step=inbox', 1440, 900);
    const listInfo = await ev(`({
      rows: document.querySelectorAll('.mail-row').length,
      unread: document.querySelectorAll('.mail-row.is-unread').length,
      read: document.querySelectorAll('.mail-row.is-read').length,
      tabs: [...document.querySelectorAll('.tabs [role="tab"]')].map(t=>t.id),
      unreadWeight: Number(getComputedStyle(document.querySelector('.mail-row.is-unread .mail-subj')).fontWeight),
      readWeight: Number(getComputedStyle(document.querySelector('.mail-row.is-read .mail-subj')).fontWeight),
    })`);
    ok('surface-6', 'Inbox lists 6 open requests with bold unread vs regular read distinction and 4 tabs',
      listInfo.rows === 6 && listInfo.unread === 4 && listInfo.read === 2
      && listInfo.unreadWeight > listInfo.readWeight
      && JSON.stringify(listInfo.tabs) === JSON.stringify(['itab-all', 'itab-unread', 'itab-blocking', 'itab-history']), JSON.stringify(listInfo));

    // Inline read/unread toggle and Mark all read
    await clickSel('[data-fkey="ir-read:fact"]');
    ok('surface-6', 'inline toggle marks fact read', (await ev('__r5.S.inbox.read.has("fact")')) === true);
    await clickSel('[data-fkey="inbox-mark-all"]');
    ok('surface-6', 'Mark all read clears unread count', (await ev('document.querySelectorAll(".mail-row.is-unread").length')) === 0);

    // History tab has all 10 receipt outcomes
    await clickSel('[data-fkey="itab:history"]');
    const outcomes = await ev(`[...document.querySelectorAll('.mail-out')].map(e=>e.innerText.trim())`);
    const needed = ['Accepted', 'Applied', 'Permission acknowledged', 'Declined', 'Deferred', 'Stale context', 'Outside input received', 'Cancelled', 'Unavailable', 'Delivery uncertain'];
    ok('surface-6', 'History displays all 10 receipt outcomes', needed.every((o) => outcomes.includes(o)), JSON.stringify(outcomes));

    // Open fact request: reserved response layout space, NO A2UI, NO Why/What, NO 4-box stepper, optional note expands & preserves draft
    await clickSel('[data-fkey="itab:all"]');
    await clickSel('[data-fkey="ir:fact"]');
    const factInfo = await ev(`({
      reserved: Boolean(document.querySelector('.sinput.sinput-reserved')),
      noteClosed: !document.querySelector('details.sinote').open,
      noSlop: !/Why your input is needed|What this unblocks|A2UI/i.test(document.querySelector('#cscroll').innerText),
      noCtx2: !document.querySelector('.ctx2'),
      sendDis: document.querySelector('[data-fkey="rq-send"]').getAttribute('aria-disabled') === 'true',
    })`);
    ok('surface-6', 'Clarification (fact) shows reserved response space, collapsed note disclosure, zero A2UI/Why-What',
      factInfo.reserved && factInfo.noteClosed && factInfo.noSlop && factInfo.noCtx2 && factInfo.sendDis, JSON.stringify(factInfo));
    await clickSel('[data-fkey="rq-note"]');
    await setVal('[data-fkey="rq-a"]', 'Workbench rows need logical grouping and calmer status pills.');
    ok('surface-6', 'expanding optional note and typing enables Send', (await attr('[data-fkey="rq-send"]', 'aria-disabled')) === null);
    // Navigate away and back -> draft preserved
    await clickSel('[data-fkey="rq-next"]');
    await clickSel('[data-fkey="rq-prev"]');
    ok('surface-6', 'per-request draft preserved when navigating Previous/Next',
      /Workbench rows need logical grouping/.test(await ev('document.querySelector("#rq-a").value')));
    await clickSel('[data-fkey="rq-send"]');
    await W(350);
    ok('surface-6', 'sending reply via collapsed note reaches Applied', /Applied/i.test(await txt('.rq-result')));

    // Save as work item disclaimer on onboarding request
    await load('scenario=3&step=inbox', 1440, 900);
    await clickSel('[data-fkey="ir:onb"]');
    ok('surface-6', 'Save as work item button and disclaimer appear without calling it an idea',
      /Save as work item/.test(await txt('[data-fkey="rq-save"]')) && /does not answer the request or grant permission/i.test(await txt('#cscroll')));

    // Partial and unavailable coverage explicit
    await load('scenario=3&step=inbox&state=partial', 1440, 900);
    ok('surface-6', 'partial coverage notice shown explicitly in Inbox', /Part of the request feed could not be read/i.test(await txt('#cscroll')));
    await load('scenario=3&step=inbox&state=disconnected', 1440, 900);
    ok('surface-6', 'unavailable coverage shown explicitly (never empty None)', /Reconnecting to your Dude session/i.test(await txt('#cscroll')));
  });

  // Surface 7: Five-tab Feature workspace + clickable timeline + 4-column read-only Kanban
  await run('surface-7', '5-tab Feature workspace, clickable timeline, and Kanban board', async () => {
    await load('scenario=3&step=item-089', 1440, 900);
    const tabs = await ev(`[...document.querySelectorAll('.ftabs [role="tab"]')].map(t=>t.id)`);
    ok('surface-7', 'Feature 089 displays all 5 sub-tabs', JSON.stringify(tabs) === JSON.stringify(['ftab-overview', 'ftab-tasks', 'ftab-spec', 'ftab-design', 'ftab-activity']), JSON.stringify(tabs));
    const singleActive = await ev(`document.querySelectorAll('.tl li.cur, .tl li.gate, .tl li.blk').length`);
    ok('surface-7', 'Lifecycle Timeline has single active milestone (Design gate while Execution is paused)', singleActive === 1 && (await has('.tl li.paused')));
    await clickSel('[data-fkey="tl:exec"]');
    ok('surface-7', 'clicking Execution milestone jumps directly to Tasks tab Kanban Board', (await attr('#ftab-tasks', 'aria-selected')) === 'true' && (await ev(`document.querySelectorAll('.fkcol').length`)) === 4);
    await clickSel('[data-fkey="kb:T002@h7r3k9d2"]');
    ok('surface-7', 'selecting Kanban card opens task detail', (await has('.tdetail')) && /T002@h7r3k9d2/.test(await txt('.tdetail')));
    await clickSel('[data-fkey="tv:checklist"]');
    ok('surface-7', 'Tasks switches cleanly to Checklist', (await has('.tlist')));
    await clickSel('[data-fkey="tv:flow"]');
    ok('surface-7', 'Tasks switches cleanly to Flow DAG with Text version', (await has('.dg-cols')) && (await has('.dg-discs details')));
  });

  // Surface 8: Specialists/Skills/Memory/Packs/Sources/Accounts/Updates/Artifact Import + Preserved Review
  await run('surface-8', 'Team, Memory, Packs, Import, and preserved floating-toolbar Review', async () => {
    await load('scenario=5&step=specialists', 1440, 900);
    ok('surface-8', 'Specialists displays collapsible Team Coordination Map', (await has('.teammap')) && /Installed roles and coordination boundaries/.test(await txt('.teammap')));
    await clickSel('[data-fkey="team-map"]');
    ok('surface-8', 'Team Coordination Map collapses and expands', (await attr('[data-fkey="team-map"]', 'aria-expanded')) === 'false');

    // Memory confirmation-gated Save memory update
    await load('scenario=5&step=memory', 1440, 900);
    await setVal('[data-fkey="mem-x"]', 'Allow docs-only changes to skip browser harness.');
    await clickSel('[data-fkey="mem-send"]');
    ok('surface-8', 'Save memory update opens confirmation dialog', (await has('.dlg')) && /Confirm memory update/.test(await txt('.dlg')));
    await clickSel('[data-fkey="cfm-go"]');
    await W(350);
    ok('surface-8', 'confirming Save memory update shows read-back wording', /Confirmed & read back/i.test(await txt('.astat')));

    // Packs preview + install
    await load('scenario=5&step=packs', 1440, 900);
    await clickSel('[data-fkey="pk:beads"]');
    await clickSel('[data-fkey="pack-install"]');
    ok('surface-8', 'Pack install previews exact projected files', (await ev(`document.querySelectorAll('.dlg .filelist li').length`)) > 0);
    await clickSel('[data-fkey="pk-next"]');
    await clickSel('[data-fkey="pk-ok"]');
    await clickSel('[data-fkey="pk-go"]');
    await W(250);
    ok('surface-8', 'Pack install completes cleanly', /Installed beads/i.test(await txt('.dlg')));

    // Artifact Import (073)
    await load('scenario=5&step=specialists', 1440, 900);
    await clickSel('[data-fkey="import-open"]');
    await clickSel('[data-fkey="imp-next"]');
    await clickSel('[data-fkey="imp-send"]');
    await W(250);
    await clickSel('[data-fkey="imp-open-req"]');
    await setVal('[data-fkey="rq-conf"]', 'IMPORT release-manager');
    await clickSel('[data-fkey="rq-send"]');
    await W(450);
    await clickSel('[data-fkey="imp-receipt"]');
    ok('surface-8', 'Artifact Import completes with receipt', /release-manager\.agent\.md/.test(await txt('.dlg')));

    // Preserved Review (FR-028): immediately active 7 tools, draggable grip, corner menu, keyboard nudge, overlay drawer, Source & Notes popovers, Save/Restore, truthful host tone, no Play/Pause or Snapshots
    await load('scenario=3&step=review', 1440, 900);
    const rvInit = await ev(`({
      tools: [...document.querySelectorAll('.rv-tools-list [data-act="rv-tool"]')].map(b=>b.dataset.v),
      allEnabled: [...document.querySelectorAll('.rv-tools-list [data-act="rv-tool"]')].every(b=>b.getAttribute('aria-disabled')!=='true'),
      drawerClosed: !document.querySelector('[data-review-drawer]'),
      noPlayPause: !document.querySelector('[data-fkey="rv-mode"]') && !document.querySelector('[data-review-snapshots]'),
      hasGrip: Boolean(document.querySelector('[data-review-tools-grip]')),
      hasOrient: Boolean(document.querySelector('[data-fkey="rv-orient"]')),
      hasSave: Boolean(document.querySelector('[data-fkey="rv-save"]')),
      hasSend: Boolean(document.querySelector('[data-fkey="rv-send"]')),
      hasApprove: Boolean(document.querySelector('[data-fkey="rv-approve"]')),
    })`);
    ok('surface-8', 'Review opens immediately with all 7 drawing tools active, floating grip/orient, drawer closed, and zero Play/Pause or Snapshots',
      JSON.stringify(rvInit.tools) === JSON.stringify(['select', 'comment', 'box', 'circle', 'arrow', 'line', 'highlight'])
      && rvInit.allEnabled && rvInit.drawerClosed && rvInit.noPlayPause && rvInit.hasGrip && rvInit.hasOrient
      && rvInit.hasSave && rvInit.hasSend && rvInit.hasApprove, JSON.stringify(rvInit));

    // Keyboard nudging on Move tools grip
    await ev(`document.querySelector('[data-review-tools-grip]').focus()`);
    await P.key('ArrowRight'); await P.key('ArrowDown'); await W(100);
    const off1 = await attr('[data-review-tools]', 'data-review-tools-offset');
    ok('surface-8', 'Move tools grip nudges 16px on ArrowRight/ArrowDown', off1 === '16,16', off1);
    await P.key('Home'); await W(100);
    ok('surface-8', 'Home resets floating toolbar to default spot', (await attr('[data-review-tools]', 'data-review-tools-offset')) === '0,0');

    // Orientation toggle & corner menu
    await clickSel('[data-fkey="rv-orient"]');
    ok('surface-8', 'floating toolbar toggles horizontal/vertical', (await has('.rv-float-tools.is-horiz')));
    await clickSel('[data-fkey="rv-orient"]');
    await clickSel('[data-fkey="rv-grip"]');
    ok('surface-8', 'clicking Move tools grip opens corner menu', (await has('[data-review-tools-menu]')));
    await clickSel('[data-fkey="rv-corner:1"]');
    ok('surface-8', 'selecting Top right parks floating toolbar cleanly', (await attr('[data-review-tools]', 'data-review-tools-offset')) !== '0,0');

    // Source popover reports truthful host tone independent of selected Canvas theme
    await ev(`__r5.M.mode='dark'; __r5.M.appTone='light'; __r5.render();`);
    await W(80);
    await clickSel('[data-fkey="rv-source"]');
    ok('surface-8', 'Review Source popover reports truthful host tone independent of dark Canvas theme',
      /Host tone/.test(await txt('.rvpop-source')) && /Light/.test(await txt('.rvpop-source')) && (await attr('.art', 'data-host-tone')) === 'light');
    await P.key('Escape'); await W(80);

    // Comments and geometry overlay drawer + Save markup & Restore
    await clickSel('[data-fkey="rv-comments"]');
    ok('surface-8', 'Comments (n) opens right-side Comments and geometry Overlay Drawer', (await has('[data-review-drawer]')));
    await setVal('[data-fkey="rv-c"]', 'Updated review comment');
    await clickSel('[data-fkey="rv-side-x"]');
    await clickSel('[data-fkey="rv-save"]');
    ok('surface-8', 'Save markup enables Restore recorded view', (await attr('[data-fkey="rv-restore"]', 'aria-disabled')) === null);
    await clickSel('[data-fkey="rv-send"]');
    await W(300);
    ok('surface-8', 'Send annotations records sealed feedback without approving', /Sent and accepted/i.test(await txt('.rvstatus')) && (await ev('__r5.S.designApproved')) === false);
  });
}

/* =====================================================================
   2b. Phase 1 Reviewer rejection fixes (B1-B4, NB1-NB3)
   ===================================================================== */
/* Runs every direct lifecycle action through its real entry points and reports each reason plus whether
   any workspace state changed. Blocked actions must change nothing: no send, no queue, no composer, no dialog. */
const PROBE = `(async () => {
  const r = rec(K['089']);
  S.mem.drafts[${JSON.stringify(MEM_KEY)}] = 'Allow docs-only changes to skip the browser harness.';
  const snap = () => JSON.stringify({ act: S.act, actOpen: S.actOpen || null, dlg: S.dlg, tracked: S.tracked, reopened: S.reopened, defining: S.defining, sent: S.mem.sent, updated: S.mem.updated, view: S.view, dest: S.dest, runs: S.runs, taskOver: S.taskOver || null, created: S.created.length, receipts: S.receipts.length });
  const whys = {};
  for (const a of ${JSON.stringify(ITEM_ACTS)}) whys[a] = disabledWhy(a, r);
  whys.memory = memWhy(${JSON.stringify(MEM_KEY)});
  const before = snap();
  for (const a of ${JSON.stringify(ITEM_ACTS)}) { runAction(r.key, a); runAction(r.key, a, true); }
  sendMemoryUpdate(${JSON.stringify(MEM_KEY)});
  ACT['mem-send']({ dataset: { k: ${JSON.stringify(MEM_KEY)} } });
  await new Promise((res) => setTimeout(res, 450));
  const after = snap();
  return { whys, session: sessionWhy(), unchanged: after === before, before: before.slice(0, 160), after: after.slice(0, 160) };
})()`;
const DRAWERS = `(()=>{
  const tb = document.querySelector('[data-fkey="tb-right"]'), nt = document.querySelector('[data-fkey="nav-toggle"]'), rd = document.querySelector('#right.drawer');
  const app = document.querySelector('#app').getBoundingClientRect(), rr = rd ? rd.getBoundingClientRect() : null;
  return {
    nav: Boolean(document.querySelector('#nav-drawer > #nav.drawer[role="dialog"][aria-modal="true"]')),
    right: Boolean(document.querySelector('#right-drawer > #right.drawer[role="dialog"][aria-modal="true"][aria-label="Context pane"]')),
    count: document.querySelectorAll('.pane.drawer').length,
    backdrop: document.querySelectorAll('.drawer-layer > .backdrop').length,
    close: Boolean(document.querySelector('#right.drawer [data-fkey="right-close"][aria-label="Close context pane"]')),
    rightSide: rr ? Math.abs(rr.right - app.right) < 2 && rr.left > app.left + 20 : null,
    tbExp: tb ? tb.getAttribute('aria-expanded') : null, navExp: nt ? nt.getAttribute('aria-expanded') : null,
  };
})()`;
async function checkReviewFixes() {
  // Blocking 1 (FR-010): internal work_domain classification never injects a Design approval milestone
  await run('fix-b1', 'Design approval only from the design workflow or a live preview request', async () => {
    await load('scenario=2&step=idea', 1440, 900);
    const s2 = await ev(`({ domain: (rec(K['089']).cls || [])[1] || '', stage: rec(K['089']).stage, preview: openRequests().filter((q) => q.cls === 'preview').length, tl: document.querySelector('.tl-wrap').innerText, ids: [...document.querySelectorAll('.tl [data-fkey^="tl:"]')].map((b) => b.dataset.fkey) })`);
    ok('fix-b1', 'Scenario 2 089 is Captured, classified work_domain=design, with no live preview request', s2.stage === 'captured' && s2.domain === 'design' && s2.preview === 0, JSON.stringify(s2));
    ok('fix-b1', 'Scenario 2 089 Lifecycle Timeline renders no "Design approval" / "Design workflow applies" milestone',
      !/Design approval|Design workflow applies/.test(s2.tl) && !s2.ids.includes('tl:design'), JSON.stringify(s2));
    await load('scenario=3&step=item-089', 1440, 900);
    const s3 = await txt('.tl-wrap');
    ok('fix-b1', 'Scenario 3 089 (design workflow recorded) still shows the Design approval gate', /Design approval/.test(s3) && /Proposed · revision r4/.test(s3), s3);
  });

  // Blocking 2 (FR-022): session preconditions block all eight direct lifecycle actions before dispatch
  const ALL8 = [...ITEM_ACTS, 'memory'];
  const CONDS = [
    ['busy session', 'scenario=2&step=idea&state=busy', '', /^Dude is busy in chat\. Wait until it finishes, then try again\.$/, 'scenario=5&step=memory&state=busy'],
    ['offline', 'scenario=2&step=idea&state=disconnected', '', /^Reconnecting to your Dude session\. Nothing is sent until it's back/, 'scenario=5&step=memory&state=disconnected'],
    ['active import', 'scenario=2&step=idea', 'S.imp = { step: 2, reqOn: true, done: false }; render();', /^Finish the artifact import waiting in Inbox first\./, 'scenario=5&step=memory'],
    ['open Inbox request', 'scenario=3&step=work-active', "iu(K['097']).tab = 'overview'; render();", /^Finish the \d+ pending requests? in Inbox first\./, 'scenario=3&step=workbench'],
    ['uncertain earlier send', 'scenario=2&step=idea', "S.cap.phase = 'uncertain'; render();", /^Canvas couldn't confirm an earlier send\. Ask Dude in chat/, 'scenario=5&step=memory'],
  ];
  for (const [name, q, js, re, memQ] of CONDS) {
    await run('fix-b2', `${name}: entry points`, async () => {
      await load(`${q}&strip=closed`, 1440, 900, { js });
      const m = await ev(PROBE);
      const bad = ALL8.filter((a) => !re.test(m.whys[a] || ''));
      ok('fix-b2', `${name}: all 8 direct lifecycle actions (${ALL8.join(', ')}) are blocked with the plain-language reason`, bad.length === 0, JSON.stringify({ bad, whys: m.whys }));
      ok('fix-b2', `${name}: runAction, sendMemoryUpdate, and mem-send leave workspace state unchanged (no send, no queue, no composer, no dialog)`, m.unchanged, `${m.before} => ${m.after}`);
    });
    await run('fix-b2', `${name}: visible controls`, async () => {
      await load(`${q}&strip=closed`, 1440, 900, { js });
      const dom = await ev(`[...document.querySelectorAll('#cscroll [data-fkey^="act:"]')].map((b) => ({ k: b.dataset.fkey, dis: b.getAttribute('aria-disabled'), why: ((document.getElementById(b.getAttribute('aria-describedby') || '') || {}).innerText || '').trim() }))`);
      ok('fix-b2', `${name}: every visible action button is aria-disabled and described by the reason`, dom.length > 0 && dom.every((d) => d.dis === 'true' && re.test(d.why)), JSON.stringify(dom));
      for (const d of dom) await clickSel(`[data-fkey="${d.k}"]`);
      await W(300);
      const after = await ev(`({ dlg: Boolean(document.querySelector('.dlg')), astat: Boolean(document.querySelector('.astat')), composer: Boolean(document.querySelector('#actx')), acts: Object.keys(S.act).length, text: document.querySelector('#app').innerText })`);
      ok('fix-b2', `${name}: clicking each blocked button opens nothing, sends nothing, and shows zero "actions queue" copy`,
        !after.dlg && !after.astat && !after.composer && after.acts === 0 && !QUEUE_COPY.test(after.text), JSON.stringify({ ...after, text: (after.text.match(QUEUE_COPY) || [''])[0] }));
    });
    await run('fix-b2', `${name}: Save memory update`, async () => {
      const memJs = `${memQ.startsWith('scenario=3') ? "S.dest = 'memory'; S.view = { kind: 'mem', cat: 'guardrails', i: 12 }; render();" : ''}${js}`;
      await load(`${memQ}&strip=closed`, 1440, 900, { js: memJs });
      await setVal('[data-fkey="mem-x"]', 'Allow docs-only changes to skip the browser harness.');
      const md = await ev(`({ dis: document.querySelector('[data-fkey="mem-send"]').getAttribute('aria-disabled'), by: document.querySelector('[data-fkey="mem-send"]').getAttribute('aria-describedby'), why: ((document.getElementById('mem-why') || {}).innerText || '').trim() })`);
      ok('fix-b2', `${name}: Save memory update is aria-disabled with the plain-language reason`, md.dis === 'true' && md.by === 'mem-why' && re.test(md.why), JSON.stringify(md));
      await clickSel('[data-fkey="mem-send"]');
      await W(300);
      ok('fix-b2', `${name}: clicking blocked Save memory update opens no confirmation and sends nothing`,
        !(await has('.dlg')) && (await ev('Object.keys(S.mem.sent).length')) === 0 && !QUEUE_COPY.test(await txt('#app')));
    });
  }

  await run('fix-b2', 'fixed priority order and enabled Inbox/Review navigation', async () => {
    const order = [
      ['1 offline outranks import, Inbox, and busy', 'scenario=3&step=item-089&state=disconnected', 'S.imp = { step: 2, reqOn: true, done: false }; render();', /^Reconnecting/],
      ['2 import outranks Inbox and busy', 'scenario=3&step=item-089&state=busy', 'S.imp = { step: 2, reqOn: true, done: false }; render();', /^Finish the artifact import/],
      ['3 Inbox outranks an uncertain send and busy', 'scenario=3&step=item-089&state=busy', "S.cap.phase = 'uncertain'; render();", /^Finish the \d+ pending requests/],
      ['4 uncertain send outranks busy', 'scenario=2&step=idea&state=busy', "S.cap.phase = 'uncertain'; render();", /^Canvas couldn't confirm an earlier send/],
    ];
    for (const [label, q, js, re] of order) {
      await load(q, 1440, 900, { js });
      const w = await ev('sessionWhy()');
      ok('fix-b2', `priority ${label}`, re.test(w), w);
    }
    await load('scenario=3&step=item-089&state=busy&strip=closed', 1440, 900);
    const navBtns = await ev(`['sc-review', 'sc-inbox', 'chip-inbox'].map((k) => { const e = document.querySelector('[data-fkey="' + k + '"]'); return [k, e ? (e.getAttribute('aria-disabled') || 'enabled') : 'missing']; })`);
    ok('fix-b2', 'Review revision r4, Open Inbox, and the Inbox chip stay enabled while lifecycle actions are blocked', navBtns.every(([, s]) => s === 'enabled'), JSON.stringify(navBtns));
    await clickSel('[data-fkey="sc-review"]');
    ok('fix-b2', 'Review revision r4 opens Review while the session is busy', (await ev('__r5.S.review')) === true);
    await load('scenario=3&step=work-active&strip=closed', 1440, 900);
    await clickSel('[data-fkey="ftab:overview"]');
    const wl = await ev(`(()=>{ const e = document.querySelector('#why-session [data-fkey="why-inbox"]'); return { link: Boolean(e), dis: e ? e.getAttribute('aria-disabled') : null, shared: document.querySelectorAll('[aria-describedby="why-session"]').length }; })()`);
    ok('fix-b2', 'the shared pending-request reason appears once, with an enabled Open Inbox link', wl.link && wl.dis === null && wl.shared >= 2, JSON.stringify(wl));
    await clickSel('[data-fkey="why-inbox"]');
    ok('fix-b2', 'Open Inbox from the reason navigates to Inbox', (await ev('__r5.S.dest')) === 'inbox');
  });

  await run('fix-b2', 'a precondition that appears while a confirmation is open disables Confirm', async () => {
    await load('scenario=2&step=resolved&strip=closed', 1440, 900);
    await clickSel('[data-fkey="act:reopen"]');
    await ev(`M.state = 'busy'; render();`);
    await W(80);
    const c = await ev(`({ dis: document.querySelector('[data-fkey="cfm-go"]').getAttribute('aria-disabled'), why: ((document.getElementById('cfm-why') || {}).innerText || '').trim() })`);
    ok('fix-b2', 'Confirm: Reopen turns aria-disabled with the busy reason when the session becomes busy', c.dis === 'true' && /^Dude is busy in chat/.test(c.why), JSON.stringify(c));
    await clickSel('[data-fkey="cfm-go"]');
    await W(300);
    ok('fix-b2', 'clicking the disabled Confirm sends nothing and 046 stays Closed', (await has('.dlg')) && /Closed/.test(await txt('.sub')) && (await ev('Object.keys(S.act).length')) === 0 && (await ev('S.reopened')) === false);
  });

  // Blocking 3 (FR-002, D3, VSC-003): one right-side modal context drawer at a time below 1080px
  await run('fix-b3', '1440 docked Context pane toggle', async () => {
    await load('scenario=3&step=item-089&strip=closed', 1440, 900);
    const d = await ev(`({ ctl: document.querySelector('[data-fkey="tb-right"]').getAttribute('aria-controls'), exp: document.querySelector('[data-fkey="tb-right"]').getAttribute('aria-expanded'), right: Boolean(document.querySelector('aside#right.pane.right:not(.drawer)')) })`);
    ok('fix-b3', '1440: Context pane button controls the docked #right pane (aria-controls=right, aria-expanded=true)', d.ctl === 'right' && d.exp === 'true' && d.right, JSON.stringify(d));
    const sc = await ev(`(()=>{ const p = document.querySelector('#right'), b = p && p.querySelector(':scope > .rbody'); if (!b) return null; const r = { oy: getComputedStyle(b).overflowY, sh: b.scrollHeight, ch: b.clientHeight }; b.scrollTop = b.scrollHeight; r.top = Math.round(b.scrollTop); r.below = Math.round(b.getBoundingClientRect().bottom - p.getBoundingClientRect().bottom); b.scrollTop = 0; return r; })()`);
    ok('fix-b3', '1440x900 item-089: docked #right .rbody has overflow-y:auto, content exceeds its height, it scrolls to the end, and nothing hangs below the pane',
      sc && sc.oy === 'auto' && sc.sh > sc.ch + 1 && sc.top > 0 && sc.top >= sc.sh - sc.ch - 1 && sc.below <= 1, JSON.stringify(sc));
    await clickSel('[data-fkey="tb-right"]');
    ok('fix-b3', '1440: Context pane button hides the docked pane and reports aria-expanded=false', !(await has('#right')) && (await attr('[data-fkey="tb-right"]', 'aria-expanded')) === 'false' && (await fkey()) === 'tb-right');
  });
  for (const [vname, w, h] of [['768x900', 768, 900], ['420x800', 420, 800]]) {
    await run('fix-b3', `${vname} item context drawer`, async () => {
      await load('scenario=3&step=item-089&strip=closed', w, h);
      const base = await ev(`(()=>{ const b = document.querySelector('[data-fkey="tb-right"]'); const r = b && b.getBoundingClientRect(); return { mode: layoutMode(), inline: document.querySelectorAll('.inline-ctx').length, rhead: document.querySelectorAll('#cscroll .rhead').length, tb: b ? { w: Math.round(r.width), h: Math.round(r.height), top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b || b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)), ctl: b.getAttribute('aria-controls'), exp: b.getAttribute('aria-expanded'), pop: b.getAttribute('aria-haspopup') } : null }; })()`);
      ok('fix-b3', `${vname}: compact layout with zero .inline-ctx and no context pane appended inside the center`, base.mode === 'compact' && base.inline === 0 && base.rhead === 0, JSON.stringify(base));
      ok('fix-b3', `${vname}: Context pane button is visible, unobscured, >=24x24, aria-controls=right-drawer, aria-expanded=false`,
        base.tb && base.tb.top && base.tb.w >= 24 && base.tb.h >= 24 && base.tb.ctl === 'right-drawer' && base.tb.exp === 'false' && base.tb.pop === 'dialog', JSON.stringify(base.tb));

      await clickSel('[data-fkey="nav-toggle"]');
      const d1 = await ev(DRAWERS);
      ok('fix-b3', `${vname}: navigation opens as the only modal drawer`, d1.nav && !d1.right && d1.count === 1 && d1.backdrop === 1 && d1.navExp === 'true', JSON.stringify(d1));
      await clickSel('[data-fkey="tb-right"]');
      const d2 = await ev(DRAWERS);
      ok('fix-b3', `${vname}: opening the context drawer closes navigation (one drawer at a time)`, d2.right && !d2.nav && d2.count === 1 && d2.backdrop === 1, JSON.stringify(d2));
      ok('fix-b3', `${vname}: context drawer is a right-side modal dialog with a close button; focus moves to it`, d2.rightSide && d2.close && d2.tbExp === 'true' && (await fkey()) === 'right-close', JSON.stringify(d2));
      const m = await ev(`({ c: __v.contrast(), cl: __v.clipping(['.rvstage']), tg: __v.targets(), nm: __v.names() })`);
      ok('fix-b3', `${vname}: context drawer open: 0 contrast, overflow, clipping, target, or name failures`,
        m.c.fails.length === 0 && m.c.nonText.fails.length === 0 && m.cl.docOver <= 0 && m.cl.offenders.length === 0 && m.tg.short.length === 0 && m.tg.narrow.length === 0 && m.nm.unnamed.length === 0,
        JSON.stringify({ t: m.c.fails.slice(0, 3), nt: m.c.nonText.fails.slice(0, 3), doc: m.cl.docOver, off: m.cl.offenders.slice(0, 3), short: m.tg.short.slice(0, 3), narrow: m.tg.narrow.slice(0, 3), un: m.nm.unnamed.slice(0, 3) }));
      await P.key('Tab'); await P.key('Tab'); await P.key('Tab');
      ok('fix-b3', `${vname}: Tab stays inside the context drawer`, await ev(`Boolean(document.activeElement && document.activeElement.closest('#right.drawer'))`));
      await P.key('Escape'); await W(120);
      const d3 = await ev(DRAWERS);
      ok('fix-b3', `${vname}: Escape closes the context drawer and returns focus to the Context pane button`, d3.count === 0 && d3.tbExp === 'false' && (await fkey()) === 'tb-right', JSON.stringify({ d3, f: await fkey() }));

      await clickSel('[data-fkey="tb-right"]');
      await clickSel('[data-fkey="nav-toggle"]');
      const d4 = await ev(DRAWERS);
      ok('fix-b3', `${vname}: opening navigation closes the context drawer`, d4.nav && !d4.right && d4.count === 1, JSON.stringify(d4));
      await P.key('Escape'); await W(120);
      ok('fix-b3', `${vname}: Escape closes navigation and returns focus to its menu button`, (await ev(DRAWERS)).count === 0 && (await fkey()) === 'nav-toggle');
      await clickSel('[data-fkey="tb-right"]');
      await clickSel('[data-fkey="right-close"]');
      ok('fix-b3', `${vname}: the drawer close button returns focus to the Context pane button`, (await ev(DRAWERS)).count === 0 && (await fkey()) === 'tb-right');
    });
    await run('fix-b3', `${vname} Appearance Jump to preview`, async () => {
      await load('scenario=6&step=appearance&strip=closed', w, h);
      const a0 = await ev(`({ inline: document.querySelectorAll('.inline-ctx').length, pvInCenter: Boolean(document.querySelector('#cscroll #preview')), jp: (() => { const b = document.querySelector('[data-fkey="jump-preview"]'); return b ? [b.getAttribute('aria-controls'), b.getAttribute('aria-expanded')] : null; })(), tb: Boolean(document.querySelector('[data-fkey="tb-right"]')) })`);
      ok('fix-b3', `${vname}: Appearance keeps the preview out of the center and offers Jump to preview and the Context pane button`,
        a0.inline === 0 && !a0.pvInCenter && a0.tb && JSON.stringify(a0.jp) === JSON.stringify(['right-drawer', 'false']), JSON.stringify(a0));
      await clickSel('[data-fkey="jump-preview"]');
      const d = await ev(DRAWERS);
      const pv = await ev(`({ inDrawer: Boolean(document.querySelector('#right.drawer #preview')), text: (document.querySelector('#right.drawer #preview') || {}).innerText || '' })`);
      ok('fix-b3', `${vname}: Jump to preview opens the right context drawer with the actual-size live preview focused`,
        d.right && !d.nav && d.count === 1 && pv.inDrawer && /Live preview at actual size/.test(pv.text) && (await fkey()) === 'preview', JSON.stringify({ d, pv: pv.text.slice(0, 80), f: await fkey() }));
      const m = await ev(`({ c: __v.contrast(), svg: __v.svgChecks(), cl: __v.clipping(['.rvstage']), tg: __v.targets() })`);
      ok('fix-b3', `${vname}: preview drawer open: 0 contrast, overflow, clipping, or target failures`,
        m.c.fails.length === 0 && m.c.nonText.fails.length === 0 && m.svg.text.fails.length === 0 && m.svg.gfx.fails.length === 0 && m.cl.docOver <= 0 && m.cl.offenders.length === 0 && m.tg.short.length === 0 && m.tg.narrow.length === 0,
        JSON.stringify({ t: m.c.fails.slice(0, 3), nt: m.c.nonText.fails.slice(0, 3), st: m.svg.text.fails.slice(0, 2), sg: m.svg.gfx.fails.slice(0, 2), doc: m.cl.docOver, off: m.cl.offenders.slice(0, 3), short: m.tg.short.slice(0, 3), narrow: m.tg.narrow.slice(0, 3) }));
      await P.key('Escape'); await W(120);
      ok('fix-b3', `${vname}: Escape closes the preview drawer and returns focus to Jump to preview`, (await ev(DRAWERS)).count === 0 && (await fkey()) === 'jump-preview');
      await clickSel('[data-fkey="jump-preview"]');
      await clickSel('[data-fkey="back-controls"]');
      ok('fix-b3', `${vname}: Back to controls closes the drawer and returns focus to Jump to preview`, (await ev(DRAWERS)).count === 0 && (await fkey()) === 'jump-preview');
    });
  }

  // Blocking 4 (FR-019): no Why/What narration block on the Ship plan (or Inbox)
  await run('fix-b4', 'Ship plan and Inbox carry no .ctx2 narration block', async () => {
    await load('scenario=3&step=ship-plan&strip=closed', 1440, 900);
    const s = await ev(`({ ctx2: Boolean(document.querySelector('.ctx2')), slop: /Why your approval is needed|What it unblocks/.test(document.querySelector('#cscroll').innerText), lead: [...document.querySelectorAll('#cscroll .decide > p')].map((p) => p.innerText) })`);
    ok('fix-b4', 'step=ship-plan: zero .ctx2, zero Why/What cards, one plain lead sentence in neutral wording',
      !s.ctx2 && !s.slop && s.lead.length === 1 && /unfinished work item/.test(s.lead[0]) && !/feature/i.test(s.lead[0]), JSON.stringify(s));
    await load('scenario=3&step=inbox&strip=closed', 1440, 900);
    ok('fix-b4', 'step=inbox: zero .ctx2', !(await has('.ctx2')));
  });

  // Nonblocking 1-3
  await run('fix-nb', 'neutral wording, Oxford comma, and capture guard parity', async () => {
    await load('scenario=2&step=idea&strip=closed', 1440, 900);
    ok('fix-nb', 'NB1: item tab list is labelled "Work item views"', (await attr('.ftabs', 'aria-label')) === 'Work item views');
    ok('fix-nb', 'NB2: Progress report uses an Oxford comma for three missing parts',
      /No active phase, design checkpoint, or required gate is recorded yet\./.test(await txt('[data-progress-report]')), await txt('[data-progress-report]'));
    await load('scenario=3&step=inbox&state=uncertain&strip=closed', 1440, 900);
    await clickSel('[data-fkey="ir:onb"]');
    await clickSel('[data-fkey="rq-save"]');
    await clickSel('[data-fkey="dlg-go"]');
    await W(300);
    ok('fix-nb', 'NB1: uncertain Save as work item announces "the work item was saved"', /the work item was saved/.test(await ev(`document.querySelector('#live').textContent`)), await ev(`document.querySelector('#live').textContent`));
    await load('scenario=3&step=new-work&strip=closed', 1440, 900);
    await setVal('[data-fkey="cap"]', 'Draft while only advisory requests are open');
    await ev(`['fact', 'scope', 'preview', 'perm'].forEach((id) => { rqs(id).phase = 'applied'; }); render();`);
    await W(80);
    const adv = await ev(`openRequests().map((q) => q.blocking)`);
    ok('fix-nb', 'NB3: capture is blocked while only advisory Inbox requests are open (matches waiters().length > 0)',
      JSON.stringify(adv) === JSON.stringify([false, false]) && (await attr('[data-fkey="cap-submit"]', 'aria-disabled')) === 'true' && /pending request in Inbox/i.test(await txt('#cap-why')), JSON.stringify(adv));
  });
}

/* =====================================================================
   3. Full Responsive, Theme, Contrast, Anti-Vibe, Keyboard, Forced-Colors Matrix
   ===================================================================== */
async function checkMatrix() {
  const looks = [
    ['clearline-light', 'theme=clearline&colors=canvas&mode=light', false],
    ['clearline-dark', 'theme=clearline&colors=canvas&mode=dark', true],
    ['dude-light', 'theme=dude&colors=canvas&mode=light', false],
    ['dude-dark', 'theme=dude&colors=canvas&mode=dark', true],
    ['strata-light', 'theme=strata&colors=canvas&mode=light', false],
    ['strata-dark', 'theme=strata&colors=canvas&mode=dark', true],
    ['github-app-light', 'colors=app&mode=light', false],
    ['github-app-dark', 'colors=app&mode=dark', true],
  ];

  // Contrast, SVG contrast, targets, anti-vibe, accessible names across ALL 8 theme/mode pairs
  const themeSurfaces = [
    ['workbench', 'scenario=3&step=workbench&strip=closed'],
    ['item-089', 'scenario=3&step=item-089&strip=closed'],
    ['kanban', 'scenario=3&step=tasks-kanban&strip=closed'],
    ['inbox', 'scenario=3&step=inbox&strip=closed'],
    ['new-work', 'scenario=1&step=capture&strip=closed'],
    ['settings', 'scenario=6&step=appearance&strip=closed'],
    ['review', 'scenario=3&step=review&strip=closed'],
  ];

  for (const [lid, lq, dark] of looks) {
    for (const [sid, sq] of themeSurfaces) {
      await run('themes', `${lid} ${sid}`, async () => {
        await load(`${sq}&${lq}`, 1440, 900, { dark });
        const m = await ev(`({
          c: __v.contrast(),
          svg: __v.svgChecks(),
          cl: __v.clipping(['.rvstage']),
          tg: __v.targets(),
          av: __v.antivibe(),
          nm: __v.names(),
        })`);
        ok('themes', `${lid} ${sid}: 0 WCAG contrast failures (text=${m.c.fails.length}, border=${m.c.nonText.fails.length}, svgT=${m.svg.text.fails.length}, svgG=${m.svg.gfx.fails.length})`,
          m.c.fails.length === 0 && m.c.nonText.fails.length === 0 && m.svg.text.fails.length === 0 && m.svg.gfx.fails.length === 0,
          JSON.stringify({ t: m.c.fails.slice(0, 3), nt: m.c.nonText.fails.slice(0, 3), st: m.svg.text.fails.slice(0, 3), sg: m.svg.gfx.fails.slice(0, 3) }));
        ok('themes', `${lid} ${sid}: 0 overflow, 0 clipping, 0 targets <24px, 0 unnamed`,
          m.cl.docOver <= 0 && m.cl.offenders.length === 0 && m.tg.small.length === 0 && m.tg.short.length === 0 && m.tg.narrow.length === 0 && m.nm.unnamed.length === 0,
          JSON.stringify({ docOver: m.cl.docOver, off: m.cl.offenders.slice(0, 3), short: m.tg.short.slice(0, 3), narrow: m.tg.narrow.slice(0, 3), unnamed: m.nm.unnamed.slice(0, 3) }));
        ok('themes', `${lid} ${sid}: 0 anti-vibe violations`,
          m.av.gradient.length === 0 && m.av.backdrop.length === 0 && m.av.upper.length === 0 && m.av.shadowRowsPanes.length === 0 && m.av.transitionAll.length === 0 && m.av.emoji.length === 0,
          JSON.stringify({ grad: m.av.gradient, blur: m.av.backdrop, upper: m.av.upper, shad: m.av.shadowRowsPanes, tr: m.av.transitionAll, emo: m.av.emoji }));
      });
    }
  }

  // Responsive & 200% zoom matrix
  const viewports = [
    ['1440x900', 1440, 900, 1],
    ['768x900', 768, 900, 1],
    ['420x800', 420, 800, 1],
    ['600x900-list<620', 600, 900, 1],
    ['720x450-zoom200', 720, 450, 2],
    ['280x450-zoom200', 280, 450, 2],
  ];
  const respSurfaces = [
    ['workbench', 'scenario=3&step=workbench&strip=closed'],
    ['item-089', 'scenario=3&step=item-089&strip=closed'],
    ['kanban', 'scenario=3&step=tasks-kanban&strip=closed'],
    ['inbox', 'scenario=3&step=inbox&strip=closed'],
    ['new-work', 'scenario=1&step=capture&strip=closed'],
    ['settings', 'scenario=6&step=appearance&strip=closed'],
    ['review', 'scenario=3&step=review&strip=closed'],
  ];

  for (const [vname, w, h, dpr] of viewports) {
    for (const [sid, sq] of respSurfaces) {
      await run('responsive', `${vname} ${sid}`, async () => {
        await load(sq, w, h, { dpr });
        const m = await ev(`({ cl: __v.clipping(['.rvstage']), tg: __v.targets() })`);
        ok('responsive', `${vname} ${sid}: 0 overflow, 0 clipping, 0 targets <24px`,
          m.cl.docOver <= 0 && m.cl.offenders.length === 0 && m.tg.small.length === 0 && m.tg.short.length === 0 && m.tg.narrow.length === 0,
          JSON.stringify({ docOver: m.cl.docOver, off: m.cl.offenders.slice(0, 3), short: m.tg.short.slice(0, 3), narrow: m.tg.narrow.slice(0, 3) }));
      });
    }
  }

  // Forced-colors: active checks
  for (const [sid, sq] of [['workbench', 'scenario=3&step=workbench&strip=closed'], ['item-089', 'scenario=3&step=item-089&strip=closed'], ['kanban', 'scenario=3&step=tasks-kanban&strip=closed'], ['inbox', 'scenario=3&step=inbox&strip=closed'], ['new-work', 'scenario=1&step=capture&strip=closed'], ['review', 'scenario=3&step=review&strip=closed']]) {
    await run('forced-colors', `${sid} forced-colors`, async () => {
      await load(sq, 1440, 900, { forced: true, dark: true });
      const fc = await ev(`({ matched: matchMedia('(forced-colors: active)').matches, cl: __v.clipping(['.rvstage']), tg: __v.targets() })`);
      ok('forced-colors', `${sid}: forced-colors active with 0 overflow/clipping/small targets`,
        fc.matched && fc.cl.docOver <= 0 && fc.cl.offenders.length === 0 && fc.tg.short.length === 0 && fc.tg.narrow.length === 0,
        JSON.stringify(fc));
    });
  }

  // Keyboard Tab traversal: zero focus traps across Workbench and Review
  await run('keyboard', 'Tab walk without focus traps', async () => {
    await load('scenario=3&step=workbench&strip=closed', 1440, 900);
    const seen = [];
    for (let i = 0; i < 25; i += 1) {
      await P.key('Tab');
      const f = await ev('__v.focusOk()');
      seen.push(f);
      if (f.end) break;
    }
    const bad = seen.filter((x) => !x.ok);
    const unique = new Set(seen.map((x) => x.el)).size;
    ok('keyboard', 'Workbench Tab walk visits distinct visible controls with zero traps', bad.length === 0 && unique >= 10, JSON.stringify({ unique, bad: bad.slice(0, 3) }));

    await load('scenario=3&step=review&strip=closed', 1440, 900);
    const rvSeen = [];
    for (let i = 0; i < 20; i += 1) {
      await P.key('Tab');
      const f = await ev('__v.focusOk()');
      rvSeen.push(f);
      if (f.end) break;
    }
    const rvBad = rvSeen.filter((x) => !x.ok);
    const rvUnique = new Set(rvSeen.map((x) => x.el)).size;
    ok('keyboard', 'Review Tab walk visits distinct visible controls with zero traps', rvBad.length === 0 && rvUnique >= 10, JSON.stringify({ rvUnique, rvBad: rvBad.slice(0, 3) }));
  });
}

/* =====================================================================
   Runner
   ===================================================================== */
B = await launch();
try {
  await checkNegativeScope();
  await checkSurfaces();
  await checkReviewFixes();
  await checkMatrix();
} finally {
  await B.close();
}

ok('console', 'zero console errors or uncaught exceptions across entire run', consoleErrs.length === 0, JSON.stringify(consoleErrs.slice(0, 5)));

const passed = checks.filter((c) => c.pass).length;
const failed = checks.filter((c) => !c.pass);
console.log(JSON.stringify({
  mock: MOCK,
  total: checks.length,
  passed,
  failed: failed.length,
  failures: failed,
}, null, 2));
if (failed.length > 0) process.exit(1);
