// Screenshot set for round 5. Usage: node shots.mjs [outDir] [nameFilter]
// Each spec: [name, query, width, height, dpr, setup-js (runs in page, may await), opts]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, MOCK, sleep } from './cdp.mjs';

const SOURCE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] || path.resolve(SOURCE, '../screenshots');
const FILTER = process.argv[3] || '';
const W = (ms) => `await new Promise(r=>setTimeout(r,${ms}));`;
const click = (sel) => `{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) throw new Error('missing ${sel.replace(/'/g, '')}'); e.scrollIntoView({block:'center'}); e.click();} ${W(250)}`;
const scrollTo = (sel) => `{const e=document.querySelector(${JSON.stringify(sel)}); if(e) e.scrollIntoView({block:'start'});} ${W(150)}`;
export const SPECS = [
  // Scenario 1
  ['s1-welcome-dude-light-1440', 'scenario=1&step=welcome', 1440, 900],
  ['s1-onboarding-dude-light-1440', 'scenario=1&step=onboarding', 1440, 900],
  ['s1-onboarding-answered-760', 'scenario=1&step=onboarding', 760, 900, 1, `${click('[data-fkey="onb:count:one"]')}${click('[data-fkey="onb:depth:define"]')}${click('[data-fkey="rq-send"]')}${W(900)}`],
  ['s1-capture-saved-dude-light-1440', 'scenario=1&step=capture-saved', 1440, 900],
  ['s1-capture-disconnected-760', 'scenario=1&step=capture-saved&state=disconnected', 760, 900],
  // Scenario 2
  ['s2-idea-089-dude-light-1440', 'scenario=2&step=idea', 1440, 900],
  ['s2-idea-089-questions-1440', 'scenario=2&step=idea', 1440, 900, 1, scrollTo('#s-q')],
  ['s2-define-action-1440', 'scenario=2&step=define-action', 1440, 900, 1, W(1200)],
  ['s2-guardrails-1440', 'scenario=2&step=guardrails', 1440, 900],
  ['s2-redefine-1440', 'scenario=2&step=redefine', 1440, 900],
  ['s2-resolved-046-1440', 'scenario=2&step=resolved', 1440, 900],
  // Scenario 3
  ['s3-workstreams-dude-light-1440', 'scenario=3&step=workbench', 1440, 900],
  ['s3-workstreams-dude-dark-1440', 'scenario=3&step=workbench&mode=dark', 1440, 900],
  ['s3-workstreams-gray-1440', 'scenario=3&step=workbench&gray=1', 1440, 900],
  ['s3-workbench-drawer-760', 'scenario=3&step=workbench', 760, 900],
  ['s3-workbench-docked-760', 'scenario=3&step=workbench&nav=docked', 760, 900],
  ['s3-map-view-1440', 'scenario=3&step=workbench', 1440, 900, 1, `${click('[data-fkey="wbv:map"]')}`],
  ['s3-board-view-1440', 'scenario=3&step=workbench', 1440, 900, 1, `${click('[data-fkey="wbv:board"]')}`],
  ['s3-group-domain-1280x800', 'scenario=3&step=workbench', 1280, 800, 1, `{const s=document.querySelector('[data-fkey="wb-group"]'); s.value='domain'; s.dispatchEvent(new Event('change',{bubbles:true}));} ${W(200)}`],
  ['s3-ship-plan-1440', 'scenario=3&step=ship-plan', 1440, 900],
  ['s3-work-active-dag-1440', 'scenario=3&step=work-active', 1440, 900, 1, scrollTo('#s-t')],
  ['s3-work-active-timeline-1440', 'scenario=3&step=work-active', 1440, 900],
  ['s3-blocked-rejection-loop-1440', 'scenario=3&step=blocked-rejection', 1440, 900, 1, scrollTo('#s-ex')],
  ['s3-tracked-beads-1440', 'scenario=3&step=tracked-beads', 1440, 900],
  ['s3-inbox-open-1440', 'scenario=3&step=inbox', 1440, 900],
  ['s3-inbox-item-receipt-1440', 'scenario=3&step=inbox', 1440, 900, 1, `${click('[data-fkey="ir:scope"]')}`],
  ['s3-inbox-history-760', 'scenario=3&step=inbox', 760, 900, 1, `${click('[data-fkey="itab:history"]')}`],
  ['s3-design-section-1440', 'scenario=3&step=design-review', 1440, 900, 1, scrollTo('#s-d')],
  ['s3-review-resized-1440', 'scenario=3&step=review', 1440, 900, 1, `const dragEl=(sel,dx,dy)=>{const e=document.querySelector(sel); const r=e.getBoundingClientRect(); const x=r.left+r.width/2, y=r.top+r.height/2; e.dispatchEvent(new PointerEvent('pointerdown',{clientX:x,clientY:y,button:0,bubbles:true})); for(let i=1;i<=5;i++) window.dispatchEvent(new PointerEvent('pointermove',{clientX:x+dx*i/5,clientY:y+dy*i/5,bubbles:true})); window.dispatchEvent(new PointerEvent('pointerup',{clientX:x+dx,clientY:y+dy,bubbles:true}));}; dragEl('.boxhit[data-i="0"]',30,40); ${W(150)} dragEl('.hnd.se',90,50); ${W(150)} document.querySelector('[data-fkey="ann:0"]').focus(); ${W(100)}`],
  ['s3-review-saved-menu-1440', 'scenario=3&step=review', 1440, 900, 1, `${click('[data-fkey="rv-more"]')}`],
  ['s3-review-420', 'scenario=3&step=review', 420, 800],
  // Scenario 4
  ['s4-closeout-097-1440', 'scenario=4&step=closeout', 1440, 900, 1, scrollTo('#s-c')],
  ['s4-closeout-097-timeline-1440', 'scenario=4&step=closeout', 1440, 900],
  // Scenario 5
  ['s5-specialists-teammap-1440', 'scenario=5&step=specialists', 1440, 900],
  ['s5-packs-1440', 'scenario=5&step=packs', 1440, 900],
  ['s5-pack-dialog-1440', 'scenario=5&step=packs', 1440, 900, 1, `${click('[data-fkey="pk:beads"]')}${click('[data-fkey="pack-install"]')}`],
  ['s5-memory-entry-1440', 'scenario=5&step=memory', 1440, 900],
  ['s5-maintenance-1440', 'scenario=5&step=maintenance', 1440, 900],
  // Scenario 6
  ['s6-appearance-dude-light-1440', 'scenario=6&step=appearance', 1440, 900],
  ['s6-appearance-strata-dark-1440', 'scenario=6&step=appearance&theme=strata&mode=dark', 1440, 900],
  ['s6-appearance-app-dark-760', 'scenario=6&step=appearance&colors=app&mode=dark', 760, 900],
  ['s6-compare-1440', 'scenario=6&step=compare', 1440, 900],
  // Scenario 7
  ['s7-compare-v2-1440', 'scenario=7&step=compare-v2', 1440, 900],
  ['s7-compare-v2-420', 'scenario=7&step=compare-v2', 420, 800],
  // Narrow and forced colors
  ['n-item-089-280x450-dpr2', 'scenario=3&step=design-review&strip=closed', 280, 450, 2],
  ['n-inbox-420', 'scenario=3&step=inbox&strip=closed', 420, 800],
  ['fc-workstreams-forced-1440', 'scenario=3&step=workbench', 1440, 900, 1, '', { forced: true }],
  ['fc-item-097-forced-1440', 'scenario=3&step=work-active', 1440, 900, 1, scrollTo('#s-t'), { forced: true }],
  ['notes-design-notes-1440', 'scenario=3&step=workbench&notes=1', 1440, 900, 1, '', { full: true }],
];
/* Revision 1: affected states and post-action captures for review findings F1-F10. Run: node shots.mjs <dir> rev1 */
const input = (sel, v) => `{const e=document.querySelector(${JSON.stringify(sel)}); e.value=${JSON.stringify(v)}; e.dispatchEvent(new Event('input',{bubbles:true}));} ${W(150)}`;
const pick = (fk) => `{const e=document.querySelector('[data-fkey="${fk}"]'); e.checked=true; e.dispatchEvent(new Event('change',{bubbles:true}));} ${W(150)}`;
const scrollIn = (sel) => `{const e=document.querySelector(${JSON.stringify(sel)}); if(e) e.scrollIntoView({block:'start'});} ${W(200)}`;
const doImport = `${click('[data-fkey="import-open"]')}${click('[data-fkey="imp-next"]')}${click('[data-fkey="imp-send"]')}${W(200)}`;
export const REV1 = [
  // F1: snapshots never claim a confirmed-empty Inbox; partial never says nothing is waiting
  ['f1-s2-idea-snapshot-1440', 'scenario=2&step=idea', 1440, 900],
  ['f1-s4-inbox-snapshot-1440', 'scenario=4&step=closeout', 1440, 900, 1, click('[data-fkey="chip-inbox"]')],
  ['f1-s4-partial-empty-1440', 'scenario=4&step=closeout&state=partial', 1440, 900, 1, click('[data-fkey="chip-inbox"]')],
  ['f1-s5-packs-snapshot-420', 'scenario=5&step=packs&strip=closed', 420, 800],
  ['f1-s2-after-define-1440', 'scenario=2&step=define-action', 1440, 900, 1, W(1200)],
  // F2: illustrative cut
  ['f2-s3-097-t002-1440', 'scenario=3&step=work-active', 1440, 900, 1, scrollIn('.tdetail')],
  ['f2-s3-097-t002-forced-1440', 'scenario=3&step=work-active', 1440, 900, 1, scrollIn('#s-t'), { forced: true }],
  ['f2-s3-097-activity-1440', 'scenario=3&step=work-active', 1440, 900, 1, scrollIn('#s-a')],
  ['f2-s3-094-t002-1440', 'scenario=3&step=blocked-rejection', 1440, 900, 1, `${click('[data-fkey="tr:T002@r8m3v6k1"]')}${scrollIn('.tdetail')}`],
  // F3: candidate guardrail and the four consequences
  ['f3-s2-guardrails-1440', 'scenario=2&step=guardrails', 1440, 900],
  ['f3-s2-guardrail-accepted-1440', 'scenario=2&step=guardrails', 1440, 900, 1, `${pick('gr:accept')}${click('[data-fkey="rq-send"]')}${W(600)}${scrollIn('.rq-result')}`],
  ['f3-s2-guardrail-edited-1440', 'scenario=2&step=guardrails', 1440, 900, 1, `${pick('gr:edit')}${input('[data-fkey="gr-edit"]', 'Keep Canvas theme choices in user settings, never in the repository.')}${click('[data-fkey="rq-send"]')}${W(600)}${scrollIn('.rq-result')}`],
  ['f3-s2-guardrail-rejected-1440', 'scenario=2&step=guardrails', 1440, 900, 1, `${pick('gr:reject')}${click('[data-fkey="rq-send"]')}${W(600)}${scrollIn('.rq-result')}`],
  ['f3-s2-guardrail-skipped-1440', 'scenario=2&step=guardrails', 1440, 900, 1, `${pick('gr:skip')}${click('[data-fkey="rq-send"]')}${W(600)}${scrollIn('.rq-result')}`],
  ['f3-s2-guardrail-in-memory-1440', 'scenario=2&step=guardrails', 1440, 900, 1, `${pick('gr:accept')}${click('[data-fkey="rq-send"]')}${W(600)}${click('[data-fkey="gr-mem"]')}`],
  // F4: sealed history, preserved variants, Overall notes in Save/Restore
  ['f4-s3-design-section-1440', 'scenario=3&step=design-review', 1440, 900, 1, scrollIn('#s-d')],
  ['f4-s3-sealed-r2-1440', 'scenario=3&step=design-review', 1440, 900, 1, click('[data-fkey="sealed:r2"]')],
  ['f4-s3-sealed-r3-1440', 'scenario=3&step=design-review', 1440, 900, 1, click('[data-fkey="sealed:r3"]')],
  ['f4-s3-variant-r1-420', 'scenario=3&step=design-review&strip=closed', 420, 800, 1, click('[data-fkey="variant:r1"]')],
  ['f4-s3-review-notes-restored-1440', 'scenario=3&step=review', 1440, 900, 1, `${input('[data-fkey="rv-notes"]', 'Overall: calmer rows please')}__r5.ACT['rv-save'](); ${W(150)}${input('[data-fkey="rv-notes"]', 'Changed later')}__r5.ACT['rv-restore'](); ${W(200)}`],
  ['f4-s3-sealed-r4-sent-1440', 'scenario=3&step=review', 1440, 900, 1, `${input('[data-fkey="rv-notes"]', 'Overall: calmer rows please')}${click('[data-fkey="rv-send"]')}${W(400)}${click('[data-fkey="rv-back"]')}${click('[data-fkey="sealed:r4"]')}`],
  // F5: workspace agrees with success messages
  ['f5-s3-089-approved-1440', 'scenario=3&step=design-review', 1440, 900, 1, `__r5.S.rq.preview={choice:'approve'}; sendReq('preview','send'); ${W(700)}{const s=document.querySelector('#cscroll'); s.scrollTop=0;} ${W(150)}`],
  ['f5-s3-089-approved-design-1440', 'scenario=3&step=design-review', 1440, 900, 1, `__r5.S.rq.preview={choice:'approve'}; sendReq('preview','send'); ${W(700)}${scrollIn('#s-d')}`],
  ['f5-s3-097-continued-1440', 'scenario=3&step=work-active', 1440, 900, 1, `${click('[data-fkey="act:work"]')}${W(700)}${scrollIn('.nab')}`],
  ['f5-s5-memory-updated-1440', 'scenario=5&step=memory', 1440, 900, 1, `${input('[data-fkey="mem-x"]', 'Make this optional for docs-only changes')}${click('[data-fkey="mem-send"]')}${W(700)}`],
  // F6: delivery uncertain on every send
  ['f6-s3-ship-uncertain-1440', 'scenario=3&step=ship-plan&state=uncertain', 1440, 900, 1, `${click('[data-fkey="ship-approve"]')}${W(400)}${scrollIn('.astat')}`],
  ['f6-s3-review-uncertain-1440', 'scenario=3&step=review&state=uncertain', 1440, 900, 1, `${input('[data-fkey="rv-notes"]', 'Keep these notes')}${click('[data-fkey="rv-send"]')}${W(400)}`],
  ['f6-s1-save-idea-uncertain-1440', 'scenario=1&step=onboarding&state=uncertain', 1440, 900, 1, `${click('[data-fkey="rq-save"]')}${click('[data-fkey="dlg-go"]')}${W(400)}`],
  ['f6-s2-redefine-uncertain-760', 'scenario=2&step=redefine&state=uncertain', 760, 900, 1, `${click('[data-fkey="rd-drop"]')}${W(400)}`],
  ['f6-s5-import-uncertain-1440', 'scenario=5&step=specialists&state=uncertain', 1440, 900, 1, doImport],
  // F7: complete file previews, source packs in Available, imported specialist selected
  ['f7-s5-coding-refresh-preview-1440', 'scenario=5&step=packs', 1440, 900, 1, `${click('[data-fkey="pk:coding"]')}${click('[data-fkey="pack-refresh"]')}`],
  ['f7-s5-strata-remove-preview-1440', 'scenario=5&step=packs', 1440, 900, 1, `${click('[data-fkey="pk:strata"]')}${click('[data-fkey="pack-remove"]')}`],
  ['f7-s5-source-added-1440', 'scenario=5&step=maintenance', 1440, 900, 1, `${input('[data-fkey="src-url"]', 'https://github.com/example/packs')}${click('[data-fkey="src-add"]')}${W(300)}`],
  ['f7-s5-available-simulated-1440', 'scenario=5&step=maintenance', 1440, 900, 1, `${input('[data-fkey="src-url"]', 'https://github.com/example/packs')}${click('[data-fkey="src-add"]')}${W(300)}${click('[data-fkey="src-found"]')}`],
  ['f7-s5-imported-selected-1440', 'scenario=5&step=specialists', 1440, 900, 1, `${doImport}${click('[data-fkey="imp-open-req"]')}${input('[data-fkey="rq-conf"]', 'IMPORT release-manager')}${click('[data-fkey="rq-send"]')}${W(600)}${click('[data-fkey="imp-receipt"]')}${click('[data-fkey="imp-done"]')}${W(200)}`],
  // F8: intent provenance, quotes, Dude's note; closeout excerpts
  ['f8-s2-intent-1440', 'scenario=2&step=idea', 1440, 900, 1, scrollIn('#s-ask')],
  ['f8-s4-closeout-excerpts-1440', 'scenario=4&step=closeout', 1440, 900, 1, scrollIn('#s-c')],
  ['f8-s4-closeout-094-1440', 'scenario=4&step=closeout-094', 1440, 900, 1, scrollIn('#s-c')],
  ['f8-n-intent-280x450-dpr2', 'scenario=2&step=idea&strip=closed', 280, 450, 2, scrollIn('#s-ask')],
  // F9: filters drive the Flow diagram
  ['f9-s3-flow-done-1440', 'scenario=3&step=work-active', 1440, 900, 1, `${click('[data-fkey="tf:d"]')}${scrollIn('#s-t')}`],
  ['f9-s3-flow-progress-760', 'scenario=3&step=work-active', 760, 900, 1, `${click('[data-fkey="tf:p"]')}${scrollIn('#s-t')}`],
  // F10: symmetric parent-to-band connectors
  ['f10-s5-teammap-1440', 'scenario=5&step=specialists', 1440, 900],
  ['f10-s5-teammap-dark-1440', 'scenario=5&step=specialists&mode=dark', 1440, 900],
  ['f10-s5-teammap-forced-1440', 'scenario=5&step=specialists', 1440, 900, 1, '', { forced: true }],
];
/* Revision 2: Inbox structured input (A2UI surface reserved) and the guardrail badge after Accept. Run: node shots.mjs <dir> rev2 */
export const REV2 = [
  ['r5-inbox-a2ui-1440', 'scenario=3&step=inbox', 1440, 900, 1, click('[data-fkey="ir:fact"]')],
  ['r5-inbox-a2ui-760', 'scenario=3&step=inbox', 760, 900, 1, `${click('[data-fkey="ir:fact"]')}${scrollIn('#rq-h')}`],
  ['r5-guardrail-accepted-badge-1440', 'scenario=2&step=guardrails', 1440, 900, 1, `${pick('gr:accept')}${click('[data-fkey="rq-send"]')}${W(600)}{const s=document.querySelector('#cscroll'); s.scrollTop=0;} ${W(150)}`],
];
/* Revision 3: five user decisions (Clearline light default, System/host fonts, lane-agnostic Epics, Inbox without 4-box stepper). Run: node shots.mjs <dir> rev3 */
export const REV3 = [
  ['r5v3-epics-lightweight-clearline-1440', 'scenario=3&step=workbench', 1440, 900],
  ['r5v3-epics-beads-clearline-1440', 'scenario=3&step=tracked-beads', 1440, 900],
  ['r5v3-inbox-no-stepper-clearline-1440', 'scenario=3&step=inbox', 1440, 900, 1, click('[data-fkey="ir:fact"]')],
  ['r5v3-appearance-clearline-1440', 'scenario=6&step=appearance', 1440, 900],
];
/* Revision 4: five user-directed updates (Follows + Pele Mermaid source, clean Inbox, 4-mode New work + attachments/issues/epic builder, LaunchOS Apps + Prose Polisher). Run: node shots.mjs <dir> rev4 */
export const REV4 = [
  ['r5v4-epics-follows-1440', 'scenario=3&step=workbench', 1440, 900, 1, `${click('[data-fkey^="mmd:ship:"]')}{const s=document.querySelector('#cscroll'); if(s) s.scrollTop=0;} ${W(120)}`],
  ['r5v4-inbox-clean-1440', 'scenario=3&step=inbox', 1440, 900, 1, click('[data-fkey="ir:fact"]')],
  ['r5v4-newwork-idea-attachments-1440', 'scenario=3&step=new-work-idea', 1440, 900, 1, `${input('[data-fkey="cap"]', 'Add keyboard shortcut palette for quick navigation across Workbench, Inbox, and Pack Apps.')}${click('[data-fkey="att-add:idea:notes"]')}${click('[data-fkey="att-add:idea:shot"]')}${click('[data-fkey="dep-add:085"]')}{const s=document.querySelector('#cscroll'); if(s) s.scrollTop=0; document.activeElement && document.activeElement.blur();} ${W(120)}`],
  ['r5v4-newwork-github-issues-1440', 'scenario=3&step=new-work-issues', 1440, 900, 1, `${click('[data-fkey="gh:142"]')}{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['r5v4-newwork-epic-builder-1440', 'scenario=3&step=new-work-epic', 1440, 900, 1, `${input('[data-fkey="nw-ep-title"]', 'Canvas Diagrams & Pack Apps')}${input('[data-fkey="nw-ep-desc"]', 'Unify Mermaid rendering with Pele and add a flat Pack Apps launcher.')}${click('[data-fkey="ep-m:085"]')}${click('[data-fkey="ep-m:089"]')}${input('[data-fkey="nw-ep-draft-in"]', 'Pele SVG renderer')}${click('[data-fkey="nw-ep-draft-add"]')}{const d=__r5.S.nw.epic.drafts[0].id; __r5.S.nw.epic.links.push(['.dude/ideas/089-dude-canvas-redesign.md','.dude/ideas/085-dude-canvas-app-theme.md'],[d,'.dude/ideas/089-dude-canvas-redesign.md']); __r5.S.nw.epic.check='Run verify.mjs contrast and SVG checks on every diagram'; __r5.render();} ${W(200)}${scrollIn('.dg-box')}{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['r5v4-apps-launcher-1440', 'scenario=5&step=apps', 1440, 900],
  ['r5v4-apps-prose-polisher-1440', 'scenario=5&step=apps-prose', 1440, 900, 1, `${click('[data-fkey="prose-sample:release"]')}${click('[data-fkey="prose-run"]')}{const s=document.querySelector('#cscroll'); if(s) s.scrollTop=0; document.activeElement && document.activeElement.blur();} ${W(120)}`],
];
/* Revision 5: collapsible nav sections (Work, Apps with 7 installed apps, Team & knowledge) and email-client Inbox. Run: node shots.mjs <dir> rev5 */
export const REV5 = [
  ['r5v5-nav-sections-apps-1440', 'scenario=5&step=apps', 1440, 900],
  ['r5v5-nav-collapsed-1440', 'scenario=3&step=workbench', 1440, 900, 1, `${click('[data-fkey="nav-g:team"]')}${click('[data-fkey="nav:app:prose-polisher"]')}{document.activeElement && document.activeElement.blur();} ${W(120)}`],
  ['r5v5-inbox-email-list-1440', 'scenario=3&step=inbox', 1440, 900],
  ['r5v5-inbox-email-open-1440', 'scenario=3&step=inbox', 1440, 900, 1, `${click('[data-fkey="ir:fact"]')}{document.activeElement && document.activeElement.blur();} ${W(120)}`],
];
/* Revision 6: feature logical sub-tabs, in-feature Kanban board, and preserved shipped Review floating toolbar. Run: node shots.mjs <dir> rev6 */
export const REV6 = [
  ['r5v6-feature-089-overview-1440', 'scenario=3&step=item-089', 1440, 900, 1, `{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['r5v6-feature-089-kanban-1440', 'scenario=3&step=tasks-kanban', 1440, 900, 1, `{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['r5v6-feature-097-kanban-760', 'scenario=3&step=work-active', 760, 900, 1, `${click('[data-fkey="tv:board"]')}{document.activeElement && document.activeElement.blur();} ${W(120)}`],
  ['r5v6-feature-089-design-tab-1440', 'scenario=3&step=design-review', 1440, 900, 1, `{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['r5v6-review-floating-toolbar-1440', 'scenario=3&step=review', 1440, 900, 1, `{__r5.S.rv.anns.push({tool:'circle',x:320,y:285,w:170,h:110,comment:'Check row spacing here'},{tool:'arrow',x:520,y:320,w:190,h:85,flipX:false,flipY:false,comment:'Point to the progress bar'}); __r5.render();} ${W(120)}{document.activeElement && document.activeElement.blur();} ${W(80)}`],
  ['r5v6-review-comments-drawer-1440', 'scenario=3&step=review', 1440, 900, 1, `{__r5.S.rv.anns.push({tool:'circle',x:320,y:285,w:170,h:110,comment:'Check row spacing here'}); __r5.S.rv.toolsOffset={x:0,y:96}; __r5.S.rv.side=true; __r5.S.rv.sel=2; __r5.render();} ${W(120)}{document.activeElement && document.activeElement.blur();} ${W(80)}`],
];
/* Revision 7: Interactive Play/Pause + Multi-Snapshot Review (separate future feature preview). Run: node shots.mjs <dir> rev7 */
export const REV7 = [
  ['r5v7-review-play-live-1440', 'scenario=3&step=review', 1440, 900, 1, `${click('#artwrap [data-art-nav="needs-you"]')}${click('#artwrap [data-art-row="1"]')}{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['r5v7-review-paused-multi-snap-1440', 'scenario=3&step=review', 1440, 900, 1, `${click('#artwrap [data-art-nav="needs-you"]')}${click('[data-fkey="rv-mode"]')}{__r5.S.rv.snapshots[1].anns.push({tool:'box',x:232,y:96,w:554,h:144,comment:'Make blocking badges calmer in Needs you.'}); __r5.S.rv.sel=0; __r5.S.rv.tool='box'; __r5.render();} ${W(120)}{document.activeElement && document.activeElement.blur();} ${W(80)}`],
  ['r5v7-review-multi-snap-drawer-1440', 'scenario=3&step=review', 1440, 900, 1, `${click('#artwrap [data-art-nav="needs-you"]')}${click('[data-fkey="rv-mode"]')}{__r5.S.rv.snapshots[1].anns.push({tool:'box',x:232,y:96,w:554,h:144,comment:'Make blocking badges calmer in Needs you.'}); __r5.S.rv.sel=0; __r5.S.rv.notes='Keep Workbench row height calm and tone down Needs you blocking pills.'; __r5.S.rv.side=true; __r5.render();} ${W(120)}{document.activeElement && document.activeElement.blur();} ${W(80)}`],
];
/* Revision 8: Peers (Agent-to-Agent collaboration) rail section, overview, pair wizard, and detail + transcripts. Run: node shots.mjs <dir> rev8 */
export const REV8 = [
  ['r5v8-peers-overview-1440', 'scenario=3&step=peers', 1440, 900, 1, `${click('[data-fkey="nav-g:apps"]')}{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['r5v8-peers-pair-wizard-1440', 'scenario=3&step=peers-pair', 1440, 900, 1, `${click('[data-fkey="nav-g:apps"]')}${click('[data-fkey="pair-role:serve"]')}${click('[data-fkey="pair-sample-pin"]')}${click('[data-fkey="pair-prepare"]')}{document.activeElement && document.activeElement.blur();} ${W(120)}`, { full: true }],
  ['r5v8-peers-detail-transcript-1440', 'scenario=3&step=peers', 1440, 900, 1, `${click('[data-fkey="nav-g:apps"]')}${click('[data-fkey="peer-row:mac-studio-lan"]')}${click('[data-fkey="pd-ask-send"]')}{const s=document.querySelector('#cscroll'); if(s) s.scrollTop=0; document.activeElement && document.activeElement.blur();} ${W(120)}`],
];
export const CANONICAL = [
  ['01-workbench-1440-light', 'scenario=3&step=workbench&strip=closed', 1440, 900, 1, `{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['02-workbench-768-drawer', 'scenario=3&step=workbench&strip=closed', 768, 900, 1, `${click('[data-fkey="nav-toggle"]')}{document.activeElement && document.activeElement.blur();} ${W(120)}`],
  ['03-feature-089-overview-1440', 'scenario=3&step=item-089&strip=closed', 1440, 900, 1, `{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['04-feature-089-kanban-1440', 'scenario=3&step=tasks-kanban&strip=closed', 1440, 900, 1, `{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['05-inbox-email-client-1440', 'scenario=3&step=inbox&strip=closed', 1440, 900, 1, `{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['06-new-work-base-capture-1440', 'scenario=1&step=capture&strip=closed', 1440, 900, 1, `{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['07-settings-appearance-github-dark-1440', 'scenario=6&step=appearance&colors=app&mode=dark&strip=closed', 1440, 900, 1, `{document.activeElement && document.activeElement.blur();} ${W(100)}`],
  ['08-review-floating-toolbar-1440', 'scenario=3&step=review&strip=closed', 1440, 900, 1, `{document.activeElement && document.activeElement.blur();} ${W(100)}`],
];
if (import.meta.url === `file://${process.argv[1]}`) {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await launch();
  const errs = [];
  const list = FILTER === 'canonical' ? CANONICAL : FILTER === 'rev1' ? REV1 : FILTER === 'rev2' ? REV2 : FILTER === 'rev3' ? REV3 : FILTER === 'rev4' ? REV4 : FILTER === 'rev5' ? REV5 : FILTER === 'rev6' ? REV6 : FILTER === 'rev7' ? REV7 : FILTER === 'rev8' ? REV8 : SPECS.filter(([name]) => !FILTER || name.includes(FILTER));
  try {
    for (const [name, q, w, h, dpr = 1, js = '', o = {}] of list) {
      const p = await b.newPage();
      await p.viewport(w, h, dpr);
      if (o.forced) await p.media([{ name: 'forced-colors', value: 'active' }, { name: 'prefers-color-scheme', value: 'dark' }]);
      await p.goto(`${MOCK}?${q}&fast=1`, 500);
      await sleep(200);
      if (js) await p.eval(`(async()=>{${js}})()`);
      await sleep(250);
      if (o.full) {
        // grow the viewport so the center pane shows its whole content in one capture
        const extra = await p.eval(`(()=>{const s=document.querySelector('#cscroll'); return s.scrollHeight - s.clientHeight;})()`);
        await p.viewport(w, h + extra + 8, dpr); await sleep(500);
      }
      await p.shot(`${OUT}/${name}.png`);
      if (p.logs.length) errs.push([name, p.logs]);
      await b.send('Target.closeTarget', { targetId: p.targetId }).catch(() => {});
      process.stdout.write(`${name} `);
    }
  } finally { await b.close(); }
  console.log(`\nconsole errors: ${JSON.stringify(errs)}`);
}
