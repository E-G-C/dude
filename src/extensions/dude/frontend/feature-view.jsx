import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Inbox, MessageSquare, PanelsTopLeft, X } from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { Checkbox } from './components/ui/checkbox.jsx';
import { Field, FieldLabel, FieldLegend, FieldSet } from './components/ui/field.jsx';
import { Menu, MenuContent, MenuGroup, MenuItem, MenuLabel, MenuTrigger } from './components/ui/menu.jsx';
import { RadioGroup, RadioGroupItem } from './components/ui/radio-group.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { Tabs, TabsList, TabsTrigger } from './components/ui/tabs.jsx';
import { Textarea } from './components/ui/textarea.jsx';
import { currentRequests, matchesRequestScope, messagesOf, Notice, previewEligibility } from './needs-you.jsx';
import { kindWord, requestCard } from './next-card.jsx';
import { lifecycleBlocker } from './use-canvas-data.js';
import { Markdown } from './markdown.jsx';
import { BrainstormQuestions, EMPTY_BQ } from './brainstorm-questions.jsx';
import { EditLinks, isUnread, UNREAD } from './epic-builder.jsx';
import {
  BoardColumn, Glyph, Ico, LANE, LifecycleTimeline, phaseGroups, Pill, plural, PrerequisiteGraph, ProcessLoopDiagram, Segmented, SegmentedProgressBar,
  shortKey, StagePill, TASK_WORD, taskCounts, TaskFlowDiagram, When, Words,
} from './diagrams.jsx';

/*
 * 089: one selected work item in five views (FR-025, FR-026), the unified
 * Status & Next step card with direct lifecycle actions (FR-020 to FR-022),
 * and the assembled read-only 067 progress report (FR-013, FR-014).
 */
export const DEFAULT_ITEM_VIEW = { tab: 'overview', tv: 'board', tf: 'all', task: null };
const designWord = status => `${status[0].toUpperCase()}${status.slice(1)}`;
const oxford = words => (words.length < 3 ? words.join(' or ') : `${words.slice(0, -1).join(', ')}, or ${words.at(-1)}`);

// The eight item-level actions. Ship, Reopen, and Track in Beads need explicit confirmation; Flag and Keep brainstorming take an optional note.
const ACTIONS = { define: 'Define', ship: 'Ship', work: 'Start work', flag: 'Flag', reopen: 'Reopen', brainstorm: 'Keep brainstorming',
  track: 'Track in Beads', mockup: 'Ask for mockup' };
const ICON = { define: 'defined', ship: 'play', work: 'play', flag: 'flag', reopen: 'restore', track: 'epic', brainstorm: MessageSquare, mockup: PanelsTopLeft };
const actionIcon = (action, at) => {
  const Icon = ICON[action];
  return typeof Icon === 'string' ? <Ico n={Icon} data-icon={at} /> : <Icon data-icon={at} aria-hidden="true" />;
};
const CONFIRM = {
  ship: true,
  reopen: 'It returns to Captured so it can be defined or shipped again.',
  track: 'Beads becomes the live task authority and tasks.md becomes a one-way mirror.',
};
// 121: the two ways in the Ship dialog, and what the user can allow in express shipping. The server knows the same three values.
const WAYS = { full: ['Full path', 'Dude stops when it needs your decision.'],
  express: ['Express shipping', 'Done in one go. The Reviewer decides in your place, and you see its decisions with the result.'] };
const ALLOW = { look: 'change how something looks', screens: 'add or rearrange a screen',
  architecture: 'change the architecture, a public interface, or stored data' };
// The dialog starts with the full path, and express shipping starts with everything allowed.
const SHIP = { way: 'full', look: true, screens: true, architecture: true };
const NOTE = new Set(['flag', 'brainstorm']);
const targetFor = (action, row) => (action === 'reopen' || !row.specPath ? { kind: 'idea', ideaPath: row.ideaPath }
  : { kind: 'feature', ideaPath: row.ideaPath, specPath: row.specPath });
// The exact closed request body Canvas sends; a user note travels inside it as data, never as a command.
const bodyFor = (action, row, note, express) => ({ action, target: targetFor(action, row), ...(CONFIRM[action] && { confirmed: true }),
  ...(NOTE.has(action) && note?.trim() && { note }), ...(express && { express }) });
function actionsFor(stage, row) {
  const feature = Boolean(row.specPath), work = feature ? ['work'] : [], track = feature && row.lane !== 'tracked' ? ['track'] : [];
  if (stage === 'Closed') return ['reopen'];
  if (stage === 'Captured') return ['define', 'brainstorm', 'ship', 'flag'];
  if (stage === 'Completed') return ['flag', 'brainstorm'];
  if (stage === 'Blocked') return ['flag', ...work, 'ship', 'brainstorm', ...track];
  if (!stage) return ['brainstorm', 'flag'];
  return [...work, 'ship', 'flag', 'brainstorm', ...track];
}
/** 113: the card of a next stage offers `Ship` only if the item's own page does. */
export const canShip = row => actionsFor(row.stage, row).includes('ship');
// 113: where a mockup stands, for the status card, the timeline, and the Design tab: the sign, a headline, who acts, a sentence, and the timeline's words.
// `unknown` means that Canvas can't read the requests now, and `previewEligibility` gives the reason for the sentence.
const MOCKUP = {
  none: ['cur', 'No mockup yet', 'You', 'The pages wait for a mockup that you approve.', 'No mockup yet'],
  away: ['cur', "The mockup isn't up for review", 'You', 'Dude can send it to you again.', 'Not up for review'],
  unknown: ['cur', "The mockup isn't approved yet", 'You', '', 'Not approved yet'],
  review: ['gate', 'Waiting on you: approve the design', 'You', "The mockup isn't approved yet.", 'Up for review'],
  sent: ['cur', 'Dude got your answer', 'Dude', 'Next, Dude records it or sends you a new version.', 'Dude got your answer'],
};
/** Null means that no approval is open: the design is approved, or the item has none. */
function mockupState(row, design, preview, data) {
  if (preview.records.length) return 'review';
  if (!design || design.status === 'approved') return null;
  const newest = data.needs?.requests.findLast(({ request }) => request.class === 'preview' && matchesRequestScope(row.context, request.scope));
  if (newest?.receipt?.recognizes === 'canvas_response') return 'sent';
  return !design.mockup ? 'none' : preview.reason ? 'unknown' : 'away';
}
const indexItemFor = (data, row) => data.index?.items?.find(item => item.ideaPath === row.ideaPath && item.specPath === row.specPath) ?? null;
const isHealthyRead = (data, row, p) => Boolean(p && p.complete !== false && !data.selecting
  && !data.issues.index && !data.issues.orientation && data.freshness?.state === 'current'
  && (row.availability?.state ?? indexItemFor(data, row)?.availability?.state) === 'current');
const countTuple = c => (c ? [c.total, c.open, c.inProgress, c.blocked, c.done] : null);
const sourceIdentities = list => (list || []).filter(source => source.role !== 'discovery')
  .map(source => [source.kind ?? null, source.role ?? null, source.path ?? source.command ?? null, source.contentIdentity ?? null]);
// What a healthy canonical read must show differently before a sent action counts as read back.
function fingerprint(data, row, p) {
  if (!isHealthyRead(data, row, p)) return null;
  const rowSources = row.sources ?? indexItemFor(data, row)?.sources ?? [];
  return JSON.stringify([row.stage ?? null, row.lane ?? null, countTuple(row.counts), p.stage ?? null, p.authority ?? null,
    p.design?.status ?? null, countTuple(p.tasks), p.brainstorm ?? null, sourceIdentities(p.sources), sourceIdentities(rowSources)]);
}

function statusQuestionSummary(stage, p) {
  const q = p?.brainstorm?.questions;
  if (!q) return '';
  if (stage === 'Captured') {
    if (q.state === 'fallback') return 'Question count unavailable (unrecognized Open Questions format).';
    if (q.state === 'parsed' && q.counts) {
      if (q.counts.total === 0) return 'No open questions recorded.';
      if (q.counts.unanswered === 0) return `All ${plural(q.counts.total, 'recorded question')} answered · 0 open.`;
      return `${q.counts.answered} of ${plural(q.counts.total, 'recorded question')} answered · ${q.counts.unanswered} open.`;
    }
  } else if (stage === 'Defined' && q.state === 'parsed' && q.counts?.total > 0) {
    return `${q.counts.answered} of ${plural(q.counts.total, 'recorded question')} answered${q.counts.unanswered > 0 ? ` · ${q.counts.unanswered} open` : ''}.`;
  }
  return '';
}

function capturedStepSub(p) {
  const q = p?.brainstorm?.questions;
  if (q?.state === 'fallback') return 'Brainstorming · count unavailable';
  if (q?.state === 'parsed' && q.counts) {
    return q.counts.unanswered > 0
      ? `Brainstorming · ${q.counts.unanswered} of ${plural(q.counts.total, 'question')} open`
      : 'Waiting to be defined';
  }
  return p?.unansweredQuestions > 0 ? `${plural(p.unansweredQuestions, 'question')} open` : 'Waiting to be defined';
}

/** The choice in the Ship dialog: Dude stops for the user, or ships in one go within the selected limits. */
function ShipChoice({ id, ship, onShip }) {
  return <>
    <RadioGroup aria-labelledby={`${id}-c`} value={ship.way} onValueChange={way => onShip({ ...ship, way })}>
      {Object.entries(WAYS).map(([way, [text, hint]]) => <div key={way} className="inline-flex items-start gap-2 max-w-full min-w-0">
        <RadioGroupItem id={`${id}-${way}`} value={way} aria-labelledby={`${id}-${way}-label`} />
        <label id={`${id}-${way}-label`} htmlFor={`${id}-${way}`} className="min-w-0 min-h-6 flex-1 break-words pt-0.5 cursor-pointer text-foreground">
          {text}<span className="dude-option-hint">{hint}</span></label>
      </div>)}
    </RadioGroup>
    {ship.way === 'express' && <FieldSet className="gap-1.5 ps-8">
      <FieldLegend variant="label">Allow Dude to</FieldLegend>
      <div className="grid gap-2 min-w-0">
        {Object.entries(ALLOW).map(([change, text]) => <div key={change} className="inline-flex items-start gap-2 max-w-full">
          <Checkbox id={`${id}-${change}`} checked={ship[change]} onCheckedChange={on => onShip({ ...ship, [change]: on })} />
          <label htmlFor={`${id}-${change}`} className="min-w-0 break-words pt-0.5 cursor-pointer text-foreground">{text}</label>
        </div>)}
      </div>
    </FieldSet>}
  </>;
}

/** Sends the item's actions, for the status card and the Design tab: why Canvas can't send one now, and whether the last one was read back. */
function actingOn({ data, row, p, mockup, view: { act, linked }, onView }) {
  const blocker = lifecycleBlocker(data), now = fingerprint(data, row, p);
  const applied = Boolean(act?.phase === 'sent' && act.before && now && now !== act.before);
  return {
    why: [act, linked].some(one => one?.phase === 'sending') ? 'Sending…' : blocker?.text, inbox: blocker?.inbox, applied,
    // What already says that Dude is busy with something from the user: the notice about the last action, or the headline.
    told: blocker?.step === 4 && (act?.phase === 'sent' && !applied ? 'told' : mockup === 'sent' && 'h'),
    send: async (action, note, express) => {
      const sent = { action, note: NOTE.has(action) && note?.trim() ? note : '', express };
      onView({ act: { ...sent, phase: 'sending' }, compose: null, confirm: null, note: '' });
      const result = await data.lifecycleAction(bodyFor(action, row, sent.note, express));
      onView({ act: { ...sent, phase: result.status, reason: result.reason, before: now } });
    },
    // 107: all links of the item, from its dialog, which stays open if they weren't sent. `slugs` are the ones that a reread item has then.
    saveLinks: async (prerequisites, slugs) => {
      onView({ linked: { phase: 'sending' } });
      const { status, reason } = await data.lifecycleAction({ ...bodyFor('set-dependencies', row), prerequisites });
      onView({ linked: { phase: status, reason, slugs }, ...(status === 'sent' && { editing: false, edits: undefined }) });
    },
    // Read back even if the delivery was uncertain.
    linksSaved: Boolean(linked?.slugs && !isUnread(row) && String([...linked.slugs].sort()) === String([...row.dependsOn].sort())),
  };
}

/** What became of an action. In the Design tab, it's `brief`. */
function Outcome({ id, act, name = ACTIONS[act?.action], applied, brief }) {
  return <div id={id} role="status" aria-live="polite">{act && (act.phase === 'sending' ? <Spinner size="xs" label={`Sending ${name} to your Dude session…`} />
    : act.phase !== 'sent' ? <Notice intent="warning" title={act.phase === 'uncertain' ? 'Delivery uncertain' : `${name} was not sent`}>{act.reason}</Notice>
      : brief ? <span className="dude-quiet">Sent to Dude.</span>
        : <Notice intent={applied ? 'success' : 'info'} title={applied ? `${name}: recorded update read back` : `${name}: sent to Dude`}>{applied
          ? 'Canvas reread this work item and found a recorded change.' : 'Sent to Dude. Waiting for recorded workspace update...'}</Notice>)}</div>;
}

/** The same buttons for a mockup as on its card (FR-026). */
function ReviewButtons({ records, isReviewed, onReview, onSelectRequest }) {
  const record = records.find(isReviewed) ?? records[0];
  return requestCard(record, true, isReviewed(record)).answers.map(({ label, icon: Icon, go, main }) => <Button key={go} variant={main ? 'default' : 'secondary'}
    data-review-entry={go === 'review' ? records.length === 1 ? record.requestHandle : 'choices' : undefined}
    onClick={() => (go === 'review' ? onReview(records) : onSelectRequest(record))}>
    <Icon data-icon="inline-start" aria-hidden="true" />
    {label}
  </Button>);
}

function StatusCard({ data, row, p, mockup, requests, preview, reviewButtons, acting: { why, inbox, told, applied, send }, view, onView, onInbox, onRequest }) {
  const id = useId(), dialog = useRef(null), [ship, setShip] = useState(SHIP);
  const stage = p?.stage ?? row.stage, c = p?.tasks || row.counts, act = view.act;
  // The confirmation is a native modal dialog: the page behind is inert, Escape cancels, and focus returns to the action.
  useEffect(() => {
    const box = dialog.current;
    // 121: not right now, because the first radio button gets the focus, and its group is complete only after this effect.
    if (view.confirm && !box.open) queueMicrotask(() => box.showModal());
    if (!view.confirm && box.open) box.close();
  }, [view.confirm]);
  const label = action => (action === 'work' && (c?.done || c?.inProgress) ? 'Continue work' : ACTIONS[action]);
  const express = view.confirm === 'ship' && ship.way === 'express' ? { allow: Object.keys(ALLOW).filter(change => ship[change]) } : undefined;
  const start = action => {
    if (why) return;
    if (NOTE.has(action)) onView({ compose: action, confirm: null, note: view.compose === action ? view.note : '' });
    else if (CONFIRM[action]) onView({ confirm: action, compose: null, note: '' });
    else void send(action);
  };
  // While the design approval is open, execution is paused, so Work is not offered. While a mockup is up for review, all actions wait in the menu.
  const review = mockup === 'review';
  const list = [...(mockup && !review ? ['mockup'] : []), ...actionsFor(stage, row).filter(action => !mockup || action !== 'work')];
  const shown = list.slice(0, review ? 0 : mockup || requests.length ? 1 : 3), more = list.slice(shown.length);
  const [glyph, headline, who, note] = MOCKUP[mockup] || STATUS[stage] || ['up', 'Stage unavailable', 'Unknown', p?.progress?.stage.reason || row.reason || ''];
  const tasksDone = c?.total ? `${c.done} of ${plural(c.total, 'task')} done. ` : '', questionContext = statusQuestionSummary(stage, p);
  const context = review ? tasksDone + note : mockup ? note || preview.reason
    : `${tasksDone}${questionContext ? `${questionContext} ` : ''}${stage === 'Blocked' ? p?.blockers?.[0]?.reason || '' : note}`.trim();
  const open = p?.progress && openRequests(p.progress, data), acts = who ? `Who acts: ${who}` : open?.state === 'current' && !open.items.length && NO_REQUESTS;
  // While a mockup is up for review, only the menu says why its actions wait.
  const line = why && !told && (!review || view.compose), reason = why ? `${id}-${told || 'why'}` : undefined;
  const previewAction = view.compose || view.confirm || act?.action || list[0];
  const last = !view.confirm && act?.action === previewAction ? act : null;
  const payload = bodyFor(previewAction, row, view.compose ? view.note : last?.note, express ?? last?.express);
  return <section className="dude-status-card" data-waits={review ? '' : undefined} aria-labelledby={`${id}-h`}>
    <div className="flex flex-wrap items-center gap-2 min-w-0"><Glyph k={glyph} /><h2 id={`${id}-h`}>{headline}</h2>{acts && <span className="dude-quiet">{acts}</span>}</div>
    <p>{context}</p>
    {requests.length > 0 && <p className="dude-quiet">{plural(requests.length, 'open Inbox request')} for this work item.</p>}
    <div className="flex flex-wrap items-center gap-2 pt-2">
      {reviewButtons}
      {requests.length > 0 && <Button data-request-entry={requests.length === 1 ? requests[0].requestHandle : 'choices'}
        onClick={onRequest}>
        <Inbox data-icon="inline-start" aria-hidden="true" />
        Open Inbox ({requests.length})
      </Button>}
      {shown.map((action, i) => <Button key={action} variant={i || requests.length || mockup === 'sent' ? 'secondary' : 'default'}
        disabled={Boolean(why)} focusableWhenDisabled aria-describedby={reason} onClick={() => start(action)}>
        {actionIcon(action, 'inline-start')}{label(action)}
      </Button>)}
      {more.length > 0 && <Menu>
        <MenuTrigger render={<Button />}>
          More work actions
          <ChevronDown data-icon="inline-end" aria-hidden="true" />
        </MenuTrigger>
        <MenuContent>
          <MenuGroup>
            {review && why && <MenuLabel className="max-w-[34ch] pb-1.5 font-normal">{why}</MenuLabel>}
            {more.map(action => <MenuItem key={action} disabled={Boolean(why)} onClick={() => start(action)}>
              {actionIcon(action)}
              <span>{label(action)}</span>
            </MenuItem>)}
          </MenuGroup>
        </MenuContent>
      </Menu>}
    </div>
    {line && <p id={`${id}-why`} className="dude-why"><Ico n="warn" />{why}{inbox && !review
      && <Button size="sm" variant="ghost" onClick={onInbox}>Open Inbox</Button>}</p>}
    {view.compose && <div className="dude-measure">
      <Field>
        <FieldLabel htmlFor={`${id}-note`}>{ACTIONS[view.compose]}: note for Dude (optional)</FieldLabel>
        <Textarea id={`${id}-note`} value={view.note || ''} rows={3} onChange={event => onView({ note: event.target.value })} />
      </Field>
      <div className="flex flex-wrap items-center gap-2 pt-2">
        <Button variant="default" disabled={Boolean(why)} focusableWhenDisabled aria-describedby={reason}
          onClick={() => !why && void send(view.compose, view.note)}>Send {ACTIONS[view.compose]}</Button>
        <Button onClick={() => onView({ compose: null, note: '' })}>Cancel</Button>
        <span className="dude-quiet">Sent once, as data, to your active Copilot session.</span>
      </div>
    </div>}
    <Outcome id={`${id}-told`} act={act} applied={applied} />
    <details className="dude-disclosure"><summary>Session prompt</summary>
      <pre className="dude-markdown-code">{JSON.stringify(payload, null, 1)}</pre></details>
    <dialog ref={dialog} aria-labelledby={`${id}-c`} aria-describedby={`${id}-d`} className="dude-confirm"
      onClose={() => { onView({ confirm: null }); setShip(SHIP); }}>
      {view.confirm && <>
        <h2 id={`${id}-c`}>{view.confirm !== 'ship' && 'Confirm: '}{ACTIONS[view.confirm]}</h2>
        {view.confirm === 'ship' ? <>
          <p id={`${id}-d`}><b>{row.number} {row.title}</b></p>
          <ShipChoice id={id} ship={ship} onShip={setShip} />
        </> : <div id={`${id}-d`}><p>{ACTIONS[view.confirm]} <b>{row.number} {row.title}</b>. {CONFIRM[view.confirm]}</p>
          <p className="dude-quiet">Cancel leaves your session and workspace unchanged.</p></div>}
        {why && <p id={`${id}-stop`} className="dude-why"><Ico n="warn" />{why}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2"><Button onClick={() => onView({ confirm: null })}>Cancel</Button>
          <Button variant="default" disabled={Boolean(why)} focusableWhenDisabled aria-describedby={why ? `${id}-stop` : undefined}
            onClick={() => !why && void send(view.confirm, '', express)}>{ACTIONS[view.confirm]}</Button></div>
      </>}
    </dialog>
  </section>;
}
const STATUS = {
  Captured: ['cur', 'Captured · ready to define or brainstorm', 'You', ''],
  Defined: ['cur', 'Defined · ready to start work', 'You', ''],
  'In progress': ['cur', 'In progress', 'You, to continue work', 'In progress is recorded state, not proof that an agent is working now.'],
  Blocked: ['blk', 'Blocked', 'The blocked task’s owner'],
  Completed: ['done', 'Completed', '', 'Completed claims no verification or release.'],
  Closed: ['res', 'Closed', '', 'Closed without a definition package. Activity shows how it ended. Reopen returns it to Captured.'],
};

const UNKNOWN = { phases: 'current phase', design: 'design status', gates: 'required gate' };
const NO_REQUESTS = 'No open requests';
/** What Canvas knows about the item's open requests. */
function openRequests(pr, data) {
  const feed = data?.needs;
  const needsUnavailable = Boolean(data?.issues?.needs || data?.issues?.projection
    || feed?.coverage?.state === 'unavailable'
    || (data?.index && feed && data.index.workspaceId !== feed.workspaceId));
  return pr.requests.state === 'unavailable' ? pr.requests : needsUnavailable
    ? {
      state: 'unavailable',
      reason: data?.issues?.needs || data?.issues?.projection || feed?.coverage?.reason
        || 'Live request coverage is unavailable for the current workspace.',
      source: pr.requests.source,
      items: [],
    } : pr.requests;
}
/** The assembled read-only progress report: every part names its source; what is unrecorded is one plain sentence. */
function ProgressReport({ progress: pr, data }) {
  if (!pr) return <section className="dude-section"><h2>Progress report</h2><p>Not available in this read.</p></section>;
  const rq = openRequests(pr, data);
  const rows = [['Stage', pr.stage.value || `Unavailable: ${pr.stage.reason}`, pr.stage.source]];
  if (pr.phases.state === 'current') rows.push(['Current phases', pr.phases.items.join('; '), pr.phases.source]);
  if (pr.phases.state === 'not-exposed') rows.push(['Current phases', 'Not exposed: tracked work is authoritative (no Markdown backfill)', 'Tracked board']);
  if (pr.phases.state === 'unavailable') rows.push(['Current phases', `Unavailable: ${pr.phases.reason}`]);
  if (pr.design) {
    rows.push(['Design status', pr.design.status === 'unavailable' ? `Unavailable: ${pr.design.reason}` : `${designWord(pr.design.status)}${pr.checkpoints
      .length ? ` · recorded checkpoint: ${pr.checkpoints.map(point => designWord(point.kind.slice(7))).join(', ')}` : ''}`, pr.design.source]);
  }
  if (pr.gates.length) rows.push(['Required gate', 'Design approval, the only required gate', pr.gates[0].source]);
  rows.push(['Waiting for you', rq.state === 'unavailable' ? `Unavailable: ${rq.reason}` : `${rq.items.length
    ? `${rq.items.map(item => `${kindWord(item.class)} (${item.owner}${item.blocking ? ', blocking' : ''})`).join('; ')}. `
      + 'Supporting detail only; it adds no gate and leaves the stage unchanged.'
    : rq.state === 'partial' ? 'Can’t confirm whether anything is waiting.' : NO_REQUESTS}${rq.state === 'partial'
      ? ` Partial coverage: ${rq.reason}` : ''}`,
  rq.source === 'needs-you' ? 'Live Inbox feed' : rq.source]);
  const unknown = pr.unknown.map(part => UNKNOWN[part]).filter(Boolean);
  return <section className="dude-section" data-progress-report=""><h2>Progress report</h2>
    <dl className="dude-font-report">{rows.map(([term, value, source]) => <React.Fragment key={term}><dt>{term}</dt>
      <dd>{value}{source && <> <code className="dude-code">{source}</code></>}</dd></React.Fragment>)}</dl>
    {unknown.length > 0 && <p className="dude-quiet">No {oxford(unknown)} is recorded.</p>}
  </section>;
}

const COLUMNS = [['todo', 'Open', 'open'], ['in-progress', 'In progress', 'progress'], ['blocked', 'Blocked', 'blocked'], ['done', 'Done', 'done']];
const FILTERS = [['all', 'All'], ...COLUMNS];
const after = task => (task.deps?.length ? `After ${task.deps.map(shortKey).join(', ')}` : '');
/** Read-only Tasks: a four-column Board, a Checklist, and the Flow diagram, one status filter for all three. */
function Tasks({ p, row, view, onView }) {
  const trigger = useRef(null), focus = useRef(false);
  const tasks = p?.taskDetails?.coverage.state === 'available' ? p.taskDetails.items : null;
  if (!tasks) return <p>{p?.taskDetails?.coverage.reason || 'Task detail is unavailable in this read.'}</p>;
  const counts = taskCounts(tasks), shown = tasks.filter(task => view.tf === 'all' || task.state === view.tf);
  const selected = shown.find(task => task.taskKey === view.task);
  const pick = key => { trigger.current = document.activeElement; focus.current = true; onView({ task: key }); };
  // One read-only task button for the board (a card with its phase) and the checklist (a row with its state).
  const task = (item, board) => <button type="button" className={board ? 'dude-kanban-card' : 'dude-task-row'} data-task-key={item.taskKey}
    aria-current={view.task === item.taskKey ? 'true' : undefined} onClick={() => pick(item.taskKey)}>
    <span className="flex flex-wrap items-center gap-2 min-w-0"><b>{shortKey(item.taskKey)}</b>{board && <span className="dude-pill">{item.phase?.heading.match(/^Phase\s+\d+/i)?.[0]
      || item.phase?.heading || 'Phase not exposed'}</span>}{item.parallel && '[P]'}</span><span>{item.title}</span>
    <span className="dude-meta">{!board && <Pill n={COLUMNS.find(([key]) => key === item.state)[2]} word={TASK_WORD[item.state]} />}{after(item)}
      {item.state === 'blocked' && item.blockedBy && `Blocked: ${item.blockedBy}`}</span>
  </button>;
  return <section className="dude-section" aria-label="Tasks">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2>Tasks</h2><span className="dude-quiet">{`${counts.done} of ${counts.total} done · read only; ${row.lane === 'tracked'
      ? 'Beads' : 'tasks.md'} holds task state`}</span></div>
    <div className="flex flex-wrap items-center gap-2 pt-2">
      <Segmented label="Task view" value={view.tv} onChange={tv => onView({ tv })} options={[['board', 'Board'], ['checklist', 'Checklist'], ['flow', 'Flow']]} />
      <Segmented label="Filter tasks by status" value={view.tf} onChange={tf => onView({ tf })}
        options={FILTERS.map(([key, word]) => [key, word, undefined, key === 'all' ? counts.total : tasks.filter(task => task.state === key).length])} />
    </div>
    {view.tf !== 'all' && <p className="dude-quiet" role="status">Showing {shown.length} of {plural(counts.total, 'task')}: {TASK_WORD[view.tf]}.{' '}
      <Button size="sm" variant="ghost" onClick={() => onView({ tf: 'all' })}>Show all tasks</Button></p>}
    {view.tv === 'flow' ? (shown.length ? <TaskFlowDiagram tasks={tasks} filter={view.tf} selected={view.task} onSelect={pick} title={`${row.number} ${row.title}`} />
      : <p>No tasks match this filter.</p>)
      : view.tv === 'checklist' ? <div className="flex flex-col gap-3 min-w-0">{phaseGroups(shown).map(([heading, list]) => <section key={heading} aria-label={heading}>
        <div className="flex flex-wrap items-center justify-between gap-3"><h3>{heading}</h3><SegmentedProgressBar c={taskCounts(tasks.filter(task => (task.phase?.heading || 'Tasks') === heading))} w={80} /></div>
        <ul className="list-none m-0 p-0 min-w-0">{list.map(item => <li key={item.taskKey}>{task(item)}</li>)}</ul></section>)}{!shown.length && <p>No tasks match this filter.</p>}</div>
        : <div className="dude-kanban" role="region" aria-label={`Task board for ${row.number} ${row.title}`}>{COLUMNS.map(([key, word, icon]) => <BoardColumn
          key={key} title={word} icon={<Ico n={icon} />} items={shown.filter(item => item.state === key).map(item => <li key={item.taskKey}>{task(item, true)}</li>)} />)}</div>}
    {selected && <TaskDetail task={selected} tasks={tasks} focus={focus} onClose={() => {
      onView({ task: null });
      if (trigger.current?.isConnected) trigger.current.focus();
    }} />}
  </section>;
}
function TaskDetail({ task, tasks, focus, onClose }) {
  const id = useId(), ref = useRef(null);
  useLayoutEffect(() => {
    if (!focus.current) return;
    focus.current = false;
    ref.current.focus({ preventScroll: true });
    ref.current.scrollIntoView({ block: 'nearest' });
  });
  const tracked = task.source.kind === 'tracked';
  return <section ref={ref} tabIndex={-1} className="dude-task-detail" aria-labelledby={id} data-task-detail={task.taskKey}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 id={id}><code>{task.taskKey}</code> · {TASK_WORD[task.state]}</h3>
      <Button variant="ghost" onClick={onClose}>
        <X data-icon="inline-start" aria-hidden="true" />
        Close task detail
      </Button></div>
    <dl className="dude-font-report">
      <dt>Phase</dt><dd>{task.phase?.heading || 'Not exposed'}</dd>
      <dt>Parallel</dt><dd>{task.parallel ? '[P] can run in parallel' : 'Not marked [P]'}</dd>
      <dt>Depends on</dt><dd>{task.deps?.length ? task.deps.map(key => `${key} (${TASK_WORD[tasks.find(other => other.taskKey === key)?.state]
        || 'state not exposed'})`).join(', ') : tracked && task.deps === null ? 'Not exposed by this source' : 'No dependencies recorded'}</dd>
      <dt>Blocked by</dt><dd>{task.blockedBy || (task.state === 'blocked' ? 'Blocked; no reason is recorded' : 'Nothing recorded')}</dd>
      <dt>Evidence</dt><dd>{task.evidenceNotes?.length ? <ul className="list-none m-0 p-0 min-w-0">{task.evidenceNotes.map((note, i) => <li key={i}>{note}</li>)}</ul>
        : 'None recorded'}</dd>
      <dt>Source</dt><dd><code>{task.source.path || task.source.command}</code></dd>
    </dl>
    <h4>{task.instruction.coverage === 'full-unit' ? 'Canonical unit, read only' : 'Imported description only, read only'}</h4>
    <pre className="dude-markdown-code" data-task-instruction={task.taskKey}>{task.instruction.text}</pre>
    {Object.entries(task.instruction.extraText || {}).map(([field, text]) => <React.Fragment key={field}>
      <h4>{field === 'acceptance_criteria' ? 'Acceptance criteria' : field === 'design' ? 'Design' : 'Notes'}</h4><pre className="dude-markdown-code">{text}</pre>
    </React.Fragment>)}
  </section>;
}

function Doc({ title, excerpt }) {
  return excerpt?.state === 'read' ? <details className="dude-disclosure" open><summary>{title} · <code>{excerpt.path}</code></summary>
    {excerpt.truncated && <Notice title="Excerpt only">Canvas read the first 64 KiB. The rest is in the file.</Notice>}
    <Markdown text={excerpt.text} /></details>
    : <section className="dude-section"><h3>{title}</h3><p>{excerpt?.state === 'absent' ? 'Not defined' : 'Unavailable'}: {excerpt?.reason
      || 'Not in this read.'}{excerpt?.path && <> <code>{excerpt.path}</code></>}</p></section>;
}

function Design({ data, row, design, mockup, preview, reviewButtons, acting: { why, inbox, told, send }, act, onInbox, onHistory, onHistoryReady }) {
  const id = useId(), context = row.context, asked = act?.action === 'mockup' && act, said = told === 'told' ? asked && told : told;
  const [glyph, headline, , note] = MOCKUP[mockup] || ['done', 'The design is approved'];
  const [result, setResult] = useState(null);
  const canRead = Boolean(context.specPath && context.coverage.state !== 'unavailable');
  const history = canRead && result?.scope.ideaPath === context.ideaPath && result.scope.specPath === context.specPath ? result : null;
  useLayoutEffect(() => { if (!canRead || history) onHistoryReady(); }, [canRead, history, onHistoryReady]);
  useEffect(() => {
    if (!canRead) return undefined;
    const controller = new AbortController(), scope = { kind: 'feature', ideaPath: context.ideaPath, specPath: context.specPath };
    data.readHistory(scope, null, controller.signal).then(value => !controller.signal.aborted && setResult(value))
      .catch(error => !controller.signal.aborted && setResult({ scope, error: error.message }));
    return () => controller.abort();
  }, [context.ideaPath, context.specPath, canRead, data.index?.readAt, data.readHistory]);
  return <section className="dude-section" aria-label="Design" data-history-loading={canRead && !history ? '' : undefined}>
    <h2>Design</h2>
    <dl className="dude-font-report"><dt>Status</dt><dd>{design ? <code>design_status: {design.status}</code> : 'No design status is recorded.'}</dd>
      {design?.source && <><dt>Source</dt><dd><code>{design.source}</code></dd></>}</dl>
    <p id={`${id}-h`} className="flex items-center gap-2 pt-2 text-[length:var(--dude-text-400,16px)] leading-[var(--dude-leading-400,22px)]"><Glyph k={glyph} /><b>{headline}</b></p>
    {mockup && !reviewButtons && <p className="-mt-1">{note || preview.reason}</p>}
    {mockup && <div className="flex flex-wrap items-center gap-2 py-1">
      {reviewButtons || <Button variant={mockup === 'sent' ? 'secondary' : 'default'} disabled={Boolean(why)} focusableWhenDisabled
        aria-describedby={why ? `${id}-${said || 'why'}` : undefined} onClick={() => !why && void send('mockup')}>
        {actionIcon('mockup', 'inline-start')}{ACTIONS.mockup}
      </Button>}
      {!reviewButtons && <Outcome id={`${id}-told`} act={asked} brief />}
    </div>}
    {why && !said && mockup && !reviewButtons && <p id={`${id}-why`} className="dude-why"><Ico n="warn" />{why}{inbox
      && <Button size="sm" variant="ghost" onClick={onInbox}>Open Inbox</Button>}</p>}
    {design && <ProcessLoopDiagram status={design.status} mockup={mockup} />}
    <h3>Sealed feedback history</h3>
    {history?.error ? <Notice intent="warning" title="Review history unavailable">{history.error}</Notice>
      : !history ? <span className="dude-quiet">{canRead ? 'Reading…' : 'None.'}</span>
        : history.items?.length ? <ul className="list-none m-0 p-0 min-w-0">{history.items.map(item => <li key={item.submissionId}>
          <Button variant="ghost" className="justify-start text-start max-w-full whitespace-normal h-auto"
            data-history-entry={item.submissionId} onClick={() => onHistory(history.scope, item.submissionId)}>
            Open sealed feedback · {item.submissionId} · {item.preview.artifact.revision}</Button></li>)}</ul>
          : <span className="dude-quiet">None.</span>}
    {history?.coverage?.state === 'partial' && <Notice intent="warning" title="Review history is partial">{history.coverage.reason}</Notice>}
  </section>;
}

/**
 * Captured intent as recorded: lines starting with ">" are the user's words (only that marker and one space
 * become the quote), a one-line dated paragraph ending in ":" just before them says when, and the rest are
 * Dude's paragraphs. Every other character stays as written.
 */
function IntentBlocks({ text }) {
  const blocks = [];
  let block = null;
  for (const line of text.split('\n')) {
    const quote = line[0] === '>';
    if (!line.trim()) block = null;
    else if (block?.quote === quote) block.lines.push(line);
    else blocks.push(block = { quote, lines: [line] });
  }
  return <div className="dude-intent-blocks">{blocks.map(({ quote, lines }, i) => (quote
    ? <blockquote key={i} className="dude-intent-quote">{lines.map(line => line.replace(/^> ?/, '')).join('\n')}</blockquote>
    : <p key={i} className={!lines[1] && blocks[i + 1]?.quote && /\d\dT\d\d:\d\d.*:\s*$/.test(lines[0]) ? 'dude-intent-prov' : 'dude-prose'}>
      {lines.join('\n')}</p>))}</div>;
}

/** A long event's first sentence, verbatim, cut at a word near 160 characters. */
function firstSentence(text) {
  const first = /^[\s\S]*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text, cut = first.lastIndexOf(' ', 160);
  return first.length > 160 ? `${first.slice(0, cut > 0 ? cut : 160)}…` : first;
}

/**
 * The work record's Coordinator Log, newest first, with recorded dates only. A leading "kind: " becomes the
 * event's label; an event over 240 characters shows its first sentence with the full text one disclosure away.
 */
function Activity({ p, row }) {
  const log = p?.activity;
  return <section className="dude-section" aria-label="Activity"><h2>Activity</h2>
    <span className="dude-quiet">{log ? `${log.recent.length < log.total ? `Latest ${log.recent.length} of ` : ''}${plural(log.total, 'event')} in the Coordinator Log of `
      : 'No dated Coordinator Log events in '}<code>{row.ideaPath}</code></span>
    {log && <ol className="dude-events">{log.recent.map((event, i) => {
      const [, kind, text = event.text] = /^([a-z][a-z-]*): ([\s\S]+)/.exec(event.text) ?? [];
      return <li key={i}><span className="flex flex-wrap items-center gap-2 min-w-0">{kind && <b>{kind}</b>}<When at={event.date} /></span>
        {event.text.length > 240 ? <>{firstSentence(text)}<details className="dude-disclosure"><summary>Full text</summary>
          <p className="dude-prose">{event.text}</p></details></> : text}</li>;
    })}</ol>}
  </section>;
}

/** The Lifecycle Timeline steps for one record: recorded states only, at most one active step. */
function lifecycleSteps(row, p, design, mockup, has) {
  const stage = p?.stage ?? row.stage, c = p?.tasks || row.counts, captured = stage === 'Captured';
  const current = p?.taskDetails?.items?.find(task => task.state === 'in-progress');
  const step = (id, label, k, sub, tab) => ({ id, label, k, sub, tab: has[tab] ? tab : 'overview', tabLabel: has[tab] || 'Overview' });
  if (stage === 'Closed') return [step('cap', 'Captured', 'done', '', 'overview'), step('closed', 'Closed', 'res', 'Closed without a definition package', 'overview')];
  // Design approval pauses execution, so only one step is ever active.
  const [k, sub] = stage === 'Completed' ? ['done', 'All tasks done'] : !stage || captured ? ['up', captured ? 'No tasks yet' : '']
    : mockup ? ['paused', 'Paused · design gate'] : stage === 'Blocked' ? ['blk', `${plural(c?.blocked ?? 0, 'task')} blocked`]
      : stage === 'In progress' ? ['cur', current ? `${shortKey(current.taskKey)} in progress` : 'In progress'] : ['up', 'Ready to start'];
  return [
    step('cap', 'Captured', captured ? 'cur' : 'done', captured ? capturedStepSub(p) : '', 'overview'),
    step('def', 'Defined', stage && !captured ? 'done' : 'up', captured ? 'Not started' : stage ? '' : 'Stage unavailable', 'spec'),
    ...(design || mockup ? [step('design', 'Design approval', MOCKUP[mockup]?.[0] ?? (design.status === 'approved' ? 'done' : 'up'),
      MOCKUP[mockup]?.[4] ?? designWord(design.status), 'design')] : []),
    step('exec', c?.total ? `Execution ${c.done}/${c.total}` : 'Execution', k, sub, 'tasks'),
    step('done', 'Completed', stage === 'Completed' ? 'done' : 'up', '', 'activity'),
  ];
}
/**
 * 113: the same steps on the card of a next stage, from the item's row alone. The recorded stage counts as done, and the one after it is next.
 * Work with open tasks is still going on: it is now, and nothing is next.
 */
export function nextStages(row) {
  const steps = lifecycleSteps(row, null, row.design, null, {}), next = steps.findIndex(({ k }) => k === 'up');
  const now = steps[next - 1]?.k === 'cur' && row.counts?.done < row.counts?.total, at = now ? next - 1 : next;
  return steps.map(({ label }, i) => ({ label, ...(i !== at ? { k: at < 0 || i < at ? 'done' : 'up' } : now ? { k: 'cur', word: 'Now' } : { k: 'gate', word: 'Next' }) }));
}

/** The selected work item: header, Lifecycle Timeline, and five views. */
export function FeatureView({ data, row, rows, links, p, view, isReviewed, onView, onOpen, onInbox, onSelectRequest, onReview, onHistory, onHistoryReady }) {
  const id = useId();
  const itemKey = `${row.ideaPath}\0${row.specPath ?? ''}`;
  const bqByItemRef = useRef(new Map());
  bqByItemRef.current.set(itemKey, view.bq ? { ...EMPTY_BQ, ...view.bq } : EMPTY_BQ);
  const patchBqFor = (targetItemKey, targetOnView, updater) => {
    const prev = bqByItemRef.current.get(targetItemKey) ?? EMPTY_BQ;
    const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
    if (next === prev) return;
    bqByItemRef.current.set(targetItemKey, next);
    targetOnView({ bq: next });
  };
  const stage = p?.stage ?? row.stage, c = p?.tasks || row.counts;
  const recorded = p ? p.design : row.design, design = recorded && recorded.status !== 'unavailable' ? recorded : null;
  const preview = previewEligibility(row.context, data), mockup = mockupState(row, design, preview, data), acting = actingOn({ data, row, p, mockup, view, onView });
  // `Open Inbox` is for the item's other requests, because a mockup has its own buttons.
  const requests = currentRequests(row.context, data).filter(record => !preview.records.includes(record));
  const reviewButtons = mockup === 'review' && <ReviewButtons records={preview.records} isReviewed={isReviewed} onReview={onReview} onSelectRequest={onSelectRequest} />;
  // The mockup that the user asked for is here.
  useEffect(() => { if (mockup === 'review' && view.act?.action === 'mockup') onView({ act: null }); }, [mockup, view.act]);
  const has = { overview: 'Overview', ...((p?.taskDetails?.items?.length || c?.total) && { tasks: 'Tasks' }),
    ...(row.specPath && { spec: 'Spec & Plan' }), ...((design || mockup) && { design: 'Design' }), activity: 'Activity' };
  const tab = has[view.tab] ? view.tab : 'overview', events = p?.activity?.total;
  const badge = { tasks: c?.total ? `${c.done}/${c.total}` : '', design: design ? designWord(design.status) : 'Requested', activity: events || '' };
  const onTab = next => onView({ tab: next });
  // 107: the links have a notice of their own, where the user edits them. As long as they aren't sent, it's in the dialog.
  const { editing = false, edits, linked } = view, linkWord = row.epic ? 'Edit features' : 'Edit prerequisites', inside = editing && linked?.phase !== 'sent';
  const told = linked && <Outcome act={acting.linksSaved ? { phase: 'sent' } : linked} name={linkWord} applied={acting.linksSaved} />;
  return <article className="flex flex-col gap-3 min-w-0">
    <header className="dude-section">
      <h1 className="dude-title" tabIndex={-1}><span className="dude-num">{row.number}</span> {row.title}</h1>
      <p className="dude-meta"><Words row={row} /><StagePill stage={stage} />{row.lane && <span className="dude-pill">{LANE[row.lane]}</span>}</p>
    </header>
    <LifecycleTimeline title={`${row.number} ${row.title}`} steps={lifecycleSteps(row, p, design, mockup, has)} onPick={onTab}
      caption={p?.latestEvent ? <>Latest recorded event <When at={p.latestEvent.date} /></> : 'Dates appear only where the record shows them'} />
    <Tabs value={tab} onValueChange={next => next && onTab(next)} className="gap-0">
      <TabsList aria-label="Work item views">
        {Object.entries(has).map(([key, word]) => <TabsTrigger key={key} value={key} id={`${id}-${key}`} aria-controls={`${id}-panel`}>{word}
          {badge[key] ? <span className="dude-count">{badge[key]}</span> : null}</TabsTrigger>)}
      </TabsList>
    </Tabs>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className="flex flex-col gap-3 min-w-0">
      {data.selecting && <Spinner size="xs" label="Reading this exact work item" />}
      {!p && !data.selecting && <Notice intent="warning" title="Current details unavailable">{data.issues.orientation
        || 'The selected read and the work index do not agree yet. Refresh to read again.'}</Notice>}
      {tab === 'overview' ? <>
        <StatusCard data={data} row={row} p={p} mockup={mockup} requests={requests} preview={preview} reviewButtons={reviewButtons} acting={acting}
          view={view} onView={onView} onInbox={onInbox}
          onRequest={() => onSelectRequest(requests.length === 1 ? requests[0] : null)} />
        <BrainstormQuestions key={itemKey} data={data} row={row} p={p} view={view} onView={onView}
          itemKey={itemKey} onPatchBq={patchBqFor} onInbox={onInbox}
          readFingerprint={fingerprint(data, row, p)}
          onKeepBrainstorming={() => onView({ compose: 'brainstorm', confirm: null, note: view.compose === 'brainstorm' ? view.note : '' })} />
        {p && <ProgressReport progress={p.progress} data={data} />}
        <section className="dude-section"><h2>Captured intent</h2>
          <IntentBlocks text={row.context.intent?.text || 'The captured intent could not be read.'} />
          {row.context.intent?.truncated && <span className="dude-quiet">Excerpt only. The work record holds the full text.</span>}</section>
        <section className="dude-section">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2>Declared prerequisites</h2>
            {stage !== 'Closed' && <EditLinks word={linkWord} row={row} rows={rows} links={links} open={editing} edits={edits} onEdits={next => onView({ edits: next })}
              onOpen={open => onView({ editing: open, edits: undefined, ...(!['sending', 'sent', 'uncertain'].includes(linked?.phase) && { linked: null }) })}
              why={acting.why || (isUnread(row) && UNREAD)} busy={linked?.phase === 'sending'} inbox={acting.inbox} told={inside && told} onInbox={onInbox} onSave={acting.saveLinks} />}</div>
          {!inside && told}
          {links.prereqs(row).length || links.dependents(row).length
            ? <PrerequisiteGraph focus={row} links={links} onOpen={other => onOpen(other.context)} label={`Prerequisite graph for ${row.number} ${row.title}`} />
            : <p className="dude-quiet">No <code>depends-on:</code> prerequisites are declared for this work item.</p>}
        </section>
      </> : tab === 'tasks' ? <Tasks p={p} row={row} view={view} onView={onView} />
        : tab === 'spec' ? <><Doc title="Spec" excerpt={p?.specExcerpt} /><Doc title="Plan" excerpt={p?.planExcerpt} /></>
          : tab === 'design' ? <Design data={data} row={row} design={design} mockup={mockup} preview={preview} reviewButtons={reviewButtons}
            acting={acting} act={view.act} onInbox={onInbox} onHistory={onHistory} onHistoryReady={onHistoryReady} />
            : <Activity p={p} row={row} />}
    </div>
  </article>;
}

/** The context pane beside a selected work item: sources, its exact Inbox items, declared prerequisites, and the selected task. */
export function FeatureDetails({ data, row, p, links, view, onOpen, onSelectRequest }) {
  const feed = data.needs;
  const requests = currentRequests(row.context, data, messagesOf), task = view.tab === 'tasks' && p?.taskDetails?.items?.find(item => item.taskKey === view.task);
  const before = links.prereqs(row), next = links.dependents(row);
  const inboxUnavailable = !feed || data.issues.needs || feed.coverage.state === 'unavailable'
    || ['stale', 'unavailable'].includes(row.context.coverage?.state)
    || Boolean(data.index && data.index.workspaceId !== feed.workspaceId);
  return <>
    {task && <section className="dude-pane-section"><h3>Selected task</h3><p><code>{task.taskKey}</code> · {TASK_WORD[task.state]}</p>
      <p className="dude-quiet">{task.phase?.heading || 'Phase not exposed'}{task.deps?.length ? ` · after ${task.deps.map(shortKey).join(', ')}` : ''}</p></section>}
    <section className="dude-pane-section"><h3>Sources and freshness</h3>
      {(p?.sources || []).filter(source => source.role !== 'discovery').map((source, i) => <p key={i}>{source.label}<br />
        <code className="dude-code">{source.path || source.command || source.paths?.join(', ')}</code></p>)}
      <p className="dude-quiet">{p?.readAt ? <>Selected read <When at={p.readAt} /></> : 'No agreeing selected read.'} · Freshness: {data.selecting
        ? 'reading selected work' : data.freshness?.state || 'unavailable'}</p></section>
    <section className="dude-pane-section"><h3>Inbox</h3>
      {inboxUnavailable ? <p className="dude-quiet">Can’t confirm Inbox requests right now.</p> : <>
        {requests.map(record => <Button key={record.requestHandle ?? record.step.id} variant="ghost"
          className="justify-start text-start max-w-full whitespace-normal h-auto" onClick={() => onSelectRequest(record)}>
          <Inbox data-icon="inline-start" aria-hidden="true" />
          {kindWord(record.request.class)}{record.request.blocking && ' · blocking'}
        </Button>)}
        {!requests.length && feed.coverage.state === 'partial'
          ? <p className="dude-quiet">No matching request was read; part of the request feed could not be read, so others may be waiting.</p>
          : <>
            {!requests.length && <p className="dude-quiet">Nothing in Inbox for this work item.</p>}
            {feed.coverage.state === 'partial' && <p className="dude-quiet">Part of the request feed could not be read; others may be waiting.</p>}
          </>}
      </>}
    </section>
    <section className="dude-pane-section"><h3>Follows</h3>
      {before.length || next.length ? <>{before.map(other => <Button key={other.ideaPath} variant="ghost"
        className="justify-start text-start max-w-full whitespace-normal h-auto" onClick={() => onOpen(other.context)}>
        Depends on {other.number} {other.title} · {other.stage || 'Stage unavailable'}</Button>)}
        {next.map(other => <Button key={other.ideaPath} variant="ghost"
          className="justify-start text-start max-w-full whitespace-normal h-auto" onClick={() => onOpen(other.context)}>{other.number} {other.title} follows this</Button>)}
        <p className="dude-quiet">Declared prerequisites, not parentage.</p></> : <p className="dude-quiet">No <code>depends-on:</code> declared.</p>}
    </section>
  </>;
}
