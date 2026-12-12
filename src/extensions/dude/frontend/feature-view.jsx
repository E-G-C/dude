import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  Button, Field, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Spinner, Tab, TabList, Text, Textarea,
} from '@fluentui/react-components';
import { ChevronDownRegular, CommentRegular, DismissRegular, MailInboxRegular } from '@fluentui/react-icons';
import { useCanvasStyles } from './styles.js';
import { currentRequests, Notice, previewEligibility } from './needs-you.jsx';
import { lifecycleBlocker } from './use-canvas-data.js';
import { Markdown } from './markdown.jsx';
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
const REQUEST_CLASS = { onboarding: 'Getting started', fact: 'Clarification', preview: 'Design review',
  manual_observation: 'Host observation', permission: 'Permission', scope_choice: 'Scope choice' };
const designWord = status => `${status[0].toUpperCase()}${status.slice(1)}`;
const oxford = words => (words.length < 3 ? words.join(' or ') : `${words.slice(0, -1).join(', ')}, or ${words.at(-1)}`);

// The seven item-level actions. Ship, Reopen, and Track in Beads need explicit confirmation; Flag and Keep brainstorming take an optional note.
const ACTIONS = { define: 'Define', ship: 'Ship', work: 'Start work', flag: 'Flag', reopen: 'Reopen', brainstorm: 'Keep brainstorming',
  track: 'Track in Beads' };
const ICON = { define: 'defined', ship: 'play', work: 'play', flag: 'flag', reopen: 'restore', track: 'epic' };
const CONFIRM = {
  ship: 'Dude runs the remaining work up to the next gate or stop.',
  reopen: 'It returns to Captured so it can be defined or shipped again.',
  track: 'Beads becomes the live task authority and tasks.md becomes a one-way mirror.',
};
const NOTE = new Set(['flag', 'brainstorm']);
const targetFor = (action, row) => (action === 'reopen' || !row.specPath ? { kind: 'idea', ideaPath: row.ideaPath }
  : { kind: 'feature', ideaPath: row.ideaPath, specPath: row.specPath });
// The exact closed request body Canvas sends; a user note travels inside it as data, never as a command.
const bodyFor = (action, row, note) => ({ action, target: targetFor(action, row), ...(CONFIRM[action] && { confirmed: true }),
  ...(NOTE.has(action) && note?.trim() && { note }) });
function actionsFor(stage, row) {
  const feature = Boolean(row.specPath), work = feature ? ['work'] : [], track = feature && row.lane !== 'tracked' ? ['track'] : [];
  if (stage === 'Closed') return ['reopen'];
  if (stage === 'Captured') return ['define', 'brainstorm', 'ship', 'flag'];
  if (stage === 'Completed') return ['flag', 'brainstorm'];
  if (stage === 'Blocked') return ['flag', ...work, 'ship', 'brainstorm', ...track];
  if (!stage) return ['brainstorm', 'flag'];
  return [...work, 'ship', 'flag', 'brainstorm', ...track];
}
const hasDesignGate = p => Boolean(p?.progress?.gates?.some(g => g.kind === 'design-approval'));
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
    p.design?.status ?? null, countTuple(p.tasks), sourceIdentities(p.sources), sourceIdentities(rowSources)]);
}

function StatusCard({ data, row, p, design, requests, preview, view, onView, onInbox, onRequest, onReview }) {
  const s = useCanvasStyles(), id = useId(), dialog = useRef(null);
  const stage = p?.stage ?? row.stage, c = p?.tasks || row.counts, act = view.act;
  // The confirmation is a native modal dialog: the page behind is inert, Escape cancels, and focus returns to the action.
  useEffect(() => {
    const box = dialog.current;
    if (view.confirm && !box.open) box.showModal();
    if (!view.confirm && box.open) box.close();
  }, [view.confirm]);
  const gate = hasDesignGate(p);
  const blocker = lifecycleBlocker(data), sending = act?.phase === 'sending';
  const why = sending ? 'Sending…' : blocker?.text;
  const label = action => (action === 'work' && (c?.done || c?.inProgress) ? 'Continue work' : ACTIONS[action]);
  const send = async (action, note) => {
    const before = fingerprint(data, row, p);
    const sentNote = NOTE.has(action) && note?.trim() ? note : '';
    onView({ act: { action, phase: 'sending', note: sentNote }, compose: null, confirm: null, note: '' });
    const result = await data.lifecycleAction(bodyFor(action, row, sentNote));
    onView({ act: { action, phase: result.status, reason: result.reason, before, note: sentNote } });
  };
  const start = action => {
    if (why) return;
    if (NOTE.has(action)) onView({ compose: action, confirm: null, note: view.compose === action ? view.note : '' });
    else if (CONFIRM[action]) onView({ confirm: action, compose: null, note: '' });
    else void send(action);
  };
  // While design approval is open, execution is paused, so Work is not offered.
  const list = actionsFor(stage, row).filter(action => !gate || action !== 'work');
  const shown = list.slice(0, gate || requests.length ? 1 : 3), more = list.slice(shown.length);
  const icon = action => (action === 'brainstorm' ? <CommentRegular /> : <Ico n={ICON[action]} />);
  const [glyph, headline, who, note] = gate ? ['gate', 'Waiting on you: approve the design', 'You',
    design?.status ? `Design status is ${design.status}; execution waits for design approval, the only required gate.`
      : 'Execution waits for design approval, the only required gate.']
    : STATUS[stage] || ['up', 'Stage unavailable', 'Unknown', p?.progress?.stage.reason || row.reason || ''];
  const context = `${c?.total ? `${c.done} of ${plural(c.total, 'task')} done. ` : ''}${stage === 'Blocked' ? p?.blockers?.[0]?.reason || '' : note}`;
  const currentFp = fingerprint(data, row, p);
  const applied = Boolean(act?.phase === 'sent' && act.before !== null && act.before !== undefined && currentFp !== null && currentFp !== act.before);
  const previewAction = view.compose || view.confirm || act?.action || list[0];
  const previewNote = view.compose ? view.note : (!view.confirm && act?.action === previewAction ? act?.note : '');
  return <section className={s.statusCard} aria-labelledby={`${id}-h`}>
    <div className={s.row}><Glyph k={glyph} /><h2 id={`${id}-h`}>{headline}</h2><span className={s.quiet}>Who acts: {who}</span></div>
    <p>{context}</p>
    {requests.length > 0 && <p className={s.quiet}>{plural(requests.length, 'open Inbox request')} for this work item.</p>}
    <div className={s.actions}>
      {gate && preview.records.length > 0 && <Button appearance="primary" icon={<CommentRegular />} data-review-entry={preview.records.length === 1
        ? preview.records[0].requestHandle : 'choices'} onClick={() => onReview(preview.records)}>Open in Review</Button>}
      {requests.length > 0 && <Button icon={<MailInboxRegular />} data-request-entry={requests.length === 1 ? requests[0].requestHandle : 'choices'}
        onClick={onRequest}>Open Inbox ({requests.length})</Button>}
      {shown.map((action, i) => <Button key={action} appearance={i || gate || requests.length ? 'secondary' : 'primary'} icon={icon(action)}
        disabledFocusable={Boolean(why)} aria-describedby={why ? `${id}-why` : undefined} onClick={() => start(action)}>{label(action)}</Button>)}
      {more.length > 0 && <Menu><MenuTrigger disableButtonEnhancement>
        <Button icon={<ChevronDownRegular />} iconPosition="after">More work actions</Button></MenuTrigger>
        <MenuPopover><MenuList>{more.map(action => <MenuItem key={action} icon={icon(action)} disabled={Boolean(why)}
          onClick={() => start(action)}>{label(action)}</MenuItem>)}</MenuList></MenuPopover></Menu>}
    </div>
    {why && <p id={`${id}-why`} className={s.why}><Ico n="warn" />{why}{blocker?.inbox
      && <Button size="small" appearance="transparent" onClick={onInbox}>Open Inbox</Button>}</p>}
    {view.compose && <div className={s.measure}>
      <Field label={`${ACTIONS[view.compose]}: note for Dude (optional)`}>
        <Textarea value={view.note || ''} rows={3} resize="vertical" onChange={(_, input) => onView({ note: input.value })} />
      </Field>
      <div className={s.actions}><Button appearance="primary" disabledFocusable={Boolean(why)} aria-describedby={why ? `${id}-why` : undefined}
        onClick={() => !why && void send(view.compose, view.note)}>Send {ACTIONS[view.compose]}</Button>
        <Button onClick={() => onView({ compose: null, note: '' })}>Cancel</Button>
        <Text className={s.quiet}>Sent once, as data, to your active Copilot session.</Text></div>
    </div>}
    <div role="status" aria-live="polite">{act && (act.phase === 'sending' ? <Spinner size="tiny" label={`Sending ${ACTIONS[act.action]} to your Dude session…`} />
      : act.phase === 'sent' ? <Notice intent={applied ? 'success' : 'info'} title={applied ? `${ACTIONS[act.action]}: recorded update read back`
        : `${ACTIONS[act.action]}: sent to Dude`}>{applied ? 'Canvas reread this work item and found a recorded change.'
          : 'Sent to Dude. Waiting for recorded workspace update...'}</Notice>
        : <Notice intent="warning" title={act.phase === 'uncertain' ? 'Delivery uncertain' : `${ACTIONS[act.action]} was not sent`}>{act.reason}</Notice>)}</div>
    <details className={s.disclosure}><summary>Session prompt</summary>
      <pre className={s.markdownCode}>{JSON.stringify(bodyFor(previewAction, row, previewNote), null, 1)}</pre></details>
    <dialog ref={dialog} aria-labelledby={`${id}-c`} aria-describedby={`${id}-d`} className={s.confirm} onClose={() => onView({ confirm: null })}>
        {view.confirm && <>
          <h2 id={`${id}-c`}>Confirm: {ACTIONS[view.confirm]}</h2>
          <div id={`${id}-d`}><p>{ACTIONS[view.confirm]} <b>{row.number} {row.title}</b>. {CONFIRM[view.confirm]}</p>
            <p className={s.quiet}>Cancel leaves your session and workspace unchanged.</p>
            {why && <p className={s.why}><Ico n="warn" />{why}</p>}</div>
          <div className={s.actions}><Button onClick={() => onView({ confirm: null })}>Cancel</Button>
            <Button appearance="primary" disabledFocusable={Boolean(why)} onClick={() => !why && void send(view.confirm)}>{ACTIONS[view.confirm]}</Button></div>
        </>}
    </dialog>
  </section>;
}
const STATUS = {
  Captured: ['cur', 'Captured · ready to define or brainstorm', 'You', ''],
  Defined: ['cur', 'Defined · ready to start work', 'You', ''],
  'In progress': ['cur', 'In progress', 'You, to continue work', 'In progress is recorded state, not proof that an agent is working now.'],
  Blocked: ['blk', 'Blocked', 'The blocked task’s owner'],
  Completed: ['done', 'Completed', 'No one', 'Completed claims no verification or release.'],
  Closed: ['res', 'Closed', 'No one', 'Closed without a definition package; it was not necessarily implemented. Reopen returns it to Captured.'],
};

const UNKNOWN = { phases: 'current phase', design: 'design status', gates: 'required gate' };
/** The assembled read-only progress report: every part names its source; what is unrecorded is one plain sentence. */
function ProgressReport({ progress: pr, data }) {
  const s = useCanvasStyles();
  if (!pr) return <section className={s.section}><h2>Progress report</h2><p>Not available in this read.</p></section>;
  const feed = data?.needs;
  const needsUnavailable = Boolean(data?.issues?.needs || data?.issues?.projection
    || feed?.coverage?.state === 'unavailable'
    || (data?.index && feed && data.index.workspaceId !== feed.workspaceId));
  const rq = pr.requests.state === 'unavailable' ? pr.requests : needsUnavailable
    ? {
      state: 'unavailable',
      reason: data?.issues?.needs || data?.issues?.projection || feed?.coverage?.reason
        || 'Live request coverage is unavailable for the current workspace.',
      source: pr.requests.source,
      items: [],
    } : pr.requests;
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
    ? `${rq.items.map(item => `${REQUEST_CLASS[item.class] || item.class} (${item.owner}, ${item.blocking ? 'blocking' : 'advisory'})`).join('; ')}. `
      + 'Supporting detail only; it adds no gate and leaves the stage unchanged.'
    : rq.state === 'partial' ? 'Can’t confirm whether anything is waiting.' : 'Nothing is waiting for you on this work item.'}${rq.state === 'partial'
      ? ` Partial coverage: ${rq.reason}` : ''}`,
  rq.source === 'needs-you' ? 'Live Inbox feed' : rq.source]);
  const unknown = pr.unknown.map(part => UNKNOWN[part]).filter(Boolean);
  return <section className={s.section} data-progress-report><h2>Progress report</h2>
    <dl className={s.fontReport}>{rows.map(([term, value, source]) => <React.Fragment key={term}><dt>{term}</dt>
      <dd>{value}{source && <> <code className={s.code}>{source}</code></>}</dd></React.Fragment>)}</dl>
    {unknown.length > 0 && <p className={s.quiet}>No {oxford(unknown)} is recorded.</p>}
  </section>;
}

const COLUMNS = [['todo', 'Open', 'open'], ['in-progress', 'In progress', 'progress'], ['blocked', 'Blocked', 'blocked'], ['done', 'Done', 'done']];
const FILTERS = [['all', 'All'], ...COLUMNS];
const after = task => (task.deps?.length ? `After ${task.deps.map(shortKey).join(', ')}` : '');
/** Read-only Tasks: a four-column Board, a Checklist, and the Flow diagram, one status filter for all three. */
function Tasks({ p, row, view, onView }) {
  const s = useCanvasStyles(), trigger = useRef(null), focus = useRef(false);
  const tasks = p?.taskDetails?.coverage.state === 'available' ? p.taskDetails.items : null;
  if (!tasks) return <p>{p?.taskDetails?.coverage.reason || 'Task detail is unavailable in this read.'}</p>;
  const counts = taskCounts(tasks), shown = tasks.filter(task => view.tf === 'all' || task.state === view.tf);
  const selected = shown.find(task => task.taskKey === view.task);
  const pick = key => { trigger.current = document.activeElement; focus.current = true; onView({ task: key }); };
  // One read-only task button for the board (a card with its phase) and the checklist (a row with its state).
  const task = (item, board) => <button type="button" className={board ? s.card : s.taskRow} data-task-key={item.taskKey}
    aria-current={view.task === item.taskKey ? 'true' : undefined} onClick={() => pick(item.taskKey)}>
    <span className={s.row}><b>{shortKey(item.taskKey)}</b>{board && <span className={s.pill}>{item.phase?.heading.match(/^Phase\s+\d+/i)?.[0]
      || item.phase?.heading || 'Phase not exposed'}</span>}{item.parallel && '[P]'}</span><span>{item.title}</span>
    <span className={s.meta}>{!board && <Pill n={COLUMNS.find(([key]) => key === item.state)[2]} word={TASK_WORD[item.state]} />}{after(item)}
      {item.state === 'blocked' && item.blockedBy && `Blocked: ${item.blockedBy}`}</span>
  </button>;
  return <section className={s.section} aria-label="Tasks">
    <div className={s.between}><h2>Tasks</h2><Text className={s.quiet}>{`${counts.done} of ${counts.total} done · read only; ${row.lane === 'tracked'
      ? 'Beads' : 'tasks.md'} holds task state`}</Text></div>
    <div className={s.actions}>
      <Segmented label="Task view" value={view.tv} onChange={tv => onView({ tv })} options={[['board', 'Board'], ['checklist', 'Checklist'], ['flow', 'Flow']]} />
      <Segmented label="Filter tasks by status" value={view.tf} onChange={tf => onView({ tf })}
        options={FILTERS.map(([key, word]) => [key, word, undefined, key === 'all' ? counts.total : tasks.filter(task => task.state === key).length])} />
    </div>
    {view.tf !== 'all' && <p className={s.quiet} role="status">Showing {shown.length} of {plural(counts.total, 'task')}: {TASK_WORD[view.tf]}.{' '}
      <Button size="small" appearance="transparent" onClick={() => onView({ tf: 'all' })}>Show all tasks</Button></p>}
    {view.tv === 'flow' ? (shown.length ? <TaskFlowDiagram tasks={tasks} filter={view.tf} selected={view.task} onSelect={pick} title={`${row.number} ${row.title}`} />
      : <p>No tasks match this filter.</p>)
      : view.tv === 'checklist' ? <div className={s.stack}>{phaseGroups(shown).map(([heading, list]) => <section key={heading} aria-label={heading}>
        <div className={s.between}><h3>{heading}</h3><SegmentedProgressBar c={taskCounts(tasks.filter(task => (task.phase?.heading || 'Tasks') === heading))} w={80} /></div>
        <ul className={s.plain}>{list.map(item => <li key={item.taskKey}>{task(item)}</li>)}</ul></section>)}{!shown.length && <p>No tasks match this filter.</p>}</div>
        : <div className={s.kanban} role="region" aria-label={`Task board for ${row.number} ${row.title}`}>{COLUMNS.map(([key, word, icon]) => <BoardColumn
          key={key} title={word} icon={<Ico n={icon} />} items={shown.filter(item => item.state === key).map(item => <li key={item.taskKey}>{task(item, true)}</li>)} />)}</div>}
    {selected && <TaskDetail task={selected} tasks={tasks} focus={focus} onClose={() => {
      onView({ task: null });
      if (trigger.current?.isConnected) trigger.current.focus();
    }} />}
  </section>;
}
function TaskDetail({ task, tasks, focus, onClose }) {
  const s = useCanvasStyles(), id = useId(), ref = useRef(null);
  useLayoutEffect(() => {
    if (!focus.current) return;
    focus.current = false;
    ref.current.focus({ preventScroll: true });
    ref.current.scrollIntoView({ block: 'nearest' });
  });
  const tracked = task.source.kind === 'tracked';
  return <section ref={ref} tabIndex={-1} className={s.taskDetail} aria-labelledby={id} data-task-detail={task.taskKey}>
    <div className={s.between}><h3 id={id}><code>{task.taskKey}</code> · {TASK_WORD[task.state]}</h3>
      <Button appearance="subtle" icon={<DismissRegular />} onClick={onClose}>Close task detail</Button></div>
    <dl className={s.fontReport}>
      <dt>Phase</dt><dd>{task.phase?.heading || 'Not exposed'}</dd>
      <dt>Parallel</dt><dd>{task.parallel ? '[P] can run in parallel' : 'Not marked [P]'}</dd>
      <dt>Depends on</dt><dd>{task.deps?.length ? task.deps.map(key => `${key} (${TASK_WORD[tasks.find(other => other.taskKey === key)?.state]
        || 'state not exposed'})`).join(', ') : tracked && task.deps === null ? 'Not exposed by this source' : 'No dependencies recorded'}</dd>
      <dt>Blocked by</dt><dd>{task.blockedBy || (task.state === 'blocked' ? 'Blocked; no reason is recorded' : 'Nothing recorded')}</dd>
      <dt>Evidence</dt><dd>{task.evidenceNotes?.length ? <ul className={s.plain}>{task.evidenceNotes.map((note, i) => <li key={i}>{note}</li>)}</ul>
        : 'None recorded'}</dd>
      <dt>Source</dt><dd><code>{task.source.path || task.source.command}</code></dd>
    </dl>
    <h4>{task.instruction.coverage === 'full-unit' ? 'Canonical unit, read only' : 'Imported description only, read only'}</h4>
    <pre className={s.markdownCode} data-task-instruction={task.taskKey}>{task.instruction.text}</pre>
    {Object.entries(task.instruction.extraText || {}).map(([field, text]) => <React.Fragment key={field}>
      <h4>{field === 'acceptance_criteria' ? 'Acceptance criteria' : field === 'design' ? 'Design' : 'Notes'}</h4><pre className={s.markdownCode}>{text}</pre>
    </React.Fragment>)}
  </section>;
}

function Doc({ title, excerpt }) {
  const s = useCanvasStyles();
  return excerpt?.state === 'read' ? <details className={s.disclosure} open><summary>{title} · <code>{excerpt.path}</code></summary>
    {excerpt.truncated && <Notice title="Excerpt only">Canvas read the first 64 KiB. The rest is in the file.</Notice>}
    <Markdown text={excerpt.text} /></details>
    : <section className={s.section}><h3>{title}</h3><p>{excerpt?.state === 'absent' ? 'Not defined' : 'Unavailable'}: {excerpt?.reason
      || 'Not in this read.'}{excerpt?.path && <> <code>{excerpt.path}</code></>}</p></section>;
}

function Design({ data, row, design, preview, onReview, onHistory, onHistoryReady }) {
  const s = useCanvasStyles(), context = row.context;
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
  return <section className={s.section} aria-label="Design" data-history-loading={canRead && !history ? '' : undefined}>
    <h2>Design</h2>
    <dl className={s.fontReport}><dt>Status</dt><dd>{design ? <code>design_status: {design.status}</code> : 'No design status is recorded.'}</dd>
      {design?.source && <><dt>Source</dt><dd><code>{design.source}</code></dd></>}</dl>
    <div className={s.actions}>{preview.records.length ? <Button appearance="primary" icon={<CommentRegular />} data-review-entry={preview.records.length === 1
      ? preview.records[0].requestHandle : 'choices'} onClick={() => onReview(preview.records)}>Open in Review</Button>
      : <Text className={s.quiet}>{preview.reason}</Text>}</div>
    {design && <ProcessLoopDiagram status={design.status} />}
    <h3>Sealed feedback history</h3>
    {history?.error ? <Notice intent="warning" title="Review history unavailable">{history.error}</Notice>
      : !history ? <Text className={s.quiet}>{canRead ? 'Reading…' : 'None.'}</Text>
        : history.items?.length ? <ul className={s.plain}>{history.items.map(item => <li key={item.submissionId}>
          <Button appearance="subtle" data-history-entry={item.submissionId} onClick={() => onHistory(history.scope, item.submissionId)}>
            Open sealed feedback · {item.submissionId} · {item.preview.artifact.revision}</Button></li>)}</ul>
          : <Text className={s.quiet}>None.</Text>}
    {history?.coverage?.state === 'partial' && <Notice intent="warning" title="Review history is partial">{history.coverage.reason}</Notice>}
  </section>;
}

/**
 * Captured intent as recorded: lines starting with ">" are the user's words (only that marker and one space
 * become the quote), a one-line dated paragraph ending in ":" just before them says when, and the rest are
 * Dude's paragraphs. Every other character stays as written.
 */
function IntentBlocks({ text }) {
  const s = useCanvasStyles(), blocks = [];
  let block = null;
  for (const line of text.split('\n')) {
    const quote = line[0] === '>';
    if (!line.trim()) block = null;
    else if (block?.quote === quote) block.lines.push(line);
    else blocks.push(block = { quote, lines: [line] });
  }
  return <div className={s.intentBlocks}>{blocks.map(({ quote, lines }, i) => (quote
    ? <blockquote key={i} className={s.intentQuote}>{lines.map(line => line.replace(/^> ?/, '')).join('\n')}</blockquote>
    : <p key={i} className={!lines[1] && blocks[i + 1]?.quote && /\d\dT\d\d:\d\d.*:\s*$/.test(lines[0]) ? s.intentProv : s.prose}>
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
  const s = useCanvasStyles(), log = p?.activity;
  return <section className={s.section} aria-label="Activity"><h2>Activity</h2>
    <Text className={s.quiet}>{log ? `${log.recent.length < log.total ? `Latest ${log.recent.length} of ` : ''}${plural(log.total, 'event')} in the Coordinator Log of `
      : 'No dated Coordinator Log events in '}<code>{row.ideaPath}</code></Text>
    {log && <ol className={s.events}>{log.recent.map((event, i) => {
      const [, kind, text = event.text] = /^([a-z][a-z-]*): ([\s\S]+)/.exec(event.text) ?? [];
      return <li key={i}><span className={s.row}>{kind && <b>{kind}</b>}<When at={event.date} /></span>
        {event.text.length > 240 ? <>{firstSentence(text)}<details className={s.disclosure}><summary>Full text</summary>
          <p className={s.prose}>{event.text}</p></details></> : text}</li>;
    })}</ol>}
  </section>;
}

/** The Lifecycle Timeline steps for one record: recorded states only, at most one active step. */
function lifecycleSteps(row, p, design, preview, has) {
  const stage = p?.stage ?? row.stage, c = p?.tasks || row.counts, captured = stage === 'Captured';
  const gate = hasDesignGate(p), current = p?.taskDetails?.items?.find(task => task.state === 'in-progress');
  const step = (id, label, k, sub, tab) => ({ id, label, k, sub, tab: has[tab] ? tab : 'overview', tabLabel: has[tab] || 'Overview' });
  if (stage === 'Closed') return [step('cap', 'Captured', 'done', '', 'overview'), step('closed', 'Closed', 'res', 'Closed without a definition package', 'overview')];
  // Design approval pauses execution, so only one step is ever active.
  const [k, sub] = stage === 'Completed' ? ['done', 'All tasks done'] : !stage || captured ? ['up', captured ? 'No tasks yet' : '']
    : gate ? ['paused', 'Paused · design gate'] : stage === 'Blocked' ? ['blk', `${plural(c?.blocked ?? 0, 'task')} blocked`]
      : stage === 'In progress' ? ['cur', current ? `${shortKey(current.taskKey)} in progress` : 'In progress'] : ['up', 'Ready to start'];
  return [
    step('cap', 'Captured', captured ? 'cur' : 'done', captured ? (p?.unansweredQuestions ? `${plural(p.unansweredQuestions, 'question')} open` : 'Waiting to be defined') : '', 'overview'),
    step('def', 'Defined', stage && !captured ? 'done' : 'up', captured ? 'Not started' : stage ? '' : 'Stage unavailable', 'spec'),
    ...(design || gate || preview ? [step('design', 'Design approval', design?.status === 'approved' ? 'done' : gate ? 'gate' : 'up',
      design ? designWord(design.status) : gate ? 'Approval required' : 'Design review requested in Inbox', 'design')] : []),
    step('exec', c?.total ? `Execution ${c.done}/${c.total}` : 'Execution', k, sub, 'tasks'),
    step('done', 'Completed', stage === 'Completed' ? 'done' : 'up', '', 'activity'),
  ];
}

/** The selected work item: header, Lifecycle Timeline, and five views. */
export function FeatureView({ data, row, links, p, view, onView, onOpen, onInbox, onRequest, onReview, onHistory, onHistoryReady }) {
  const s = useCanvasStyles(), id = useId();
  const stage = p?.stage ?? row.stage, c = p?.tasks || row.counts;
  const design = p?.design && p.design.status !== 'unavailable' ? p.design : null;
  const preview = previewEligibility(row.context, data), requests = currentRequests(row.context, data);
  const has = { overview: 'Overview', ...((p?.taskDetails?.items?.length || c?.total) && { tasks: 'Tasks' }),
    ...(row.specPath && { spec: 'Spec & Plan' }), ...((design || preview.records.length) && { design: 'Design' }), activity: 'Activity' };
  const tab = has[view.tab] ? view.tab : 'overview', events = p?.activity?.total;
  const badge = { tasks: c?.total ? `${c.done}/${c.total}` : '', design: design ? designWord(design.status) : 'Requested', activity: events || '' };
  const onTab = next => onView({ tab: next });
  return <article className={s.stack}>
    <header className={s.section}>
      <h1 className={s.title} tabIndex={-1}><span className={s.num}>{row.number}</span> {row.title}</h1>
      <p className={s.meta}><Words row={row} /><StagePill stage={stage} />{row.lane && <span className={s.pill}>{LANE[row.lane]}</span>}</p>
    </header>
    <LifecycleTimeline title={`${row.number} ${row.title}`} steps={lifecycleSteps(row, p, design, preview.records.length > 0, has)} onPick={onTab}
      caption={p?.latestEvent ? <>Latest recorded event <When at={p.latestEvent.date} /></> : 'Dates appear only where the record shows them'} />
    <TabList selectedValue={tab} onTabSelect={(_, input) => onTab(input.value)} aria-label="Work item views" className={s.tabs}>
      {Object.entries(has).map(([key, word]) => <Tab key={key} value={key} id={`${id}-${key}`} aria-controls={`${id}-panel`}>{word}
        {badge[key] ? <span className={s.count}>{badge[key]}</span> : null}</Tab>)}
    </TabList>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} className={s.stack}>
      {data.selecting && <Spinner size="tiny" label="Reading this exact work item" />}
      {!p && !data.selecting && <Notice intent="warning" title="Current details unavailable">{data.issues.orientation
        || 'The selected read and the work index do not agree yet. Refresh to read again.'}</Notice>}
      {tab === 'overview' ? <>
        <StatusCard data={data} row={row} p={p} design={design} requests={requests} preview={preview} view={view} onView={onView}
          onInbox={onInbox} onRequest={() => onRequest(row.context)} onReview={onReview} />
        {p && <ProgressReport progress={p.progress} data={data} />}
        <section className={s.section}><h2>Captured intent</h2>
          <IntentBlocks text={row.context.intent?.text || 'The captured intent could not be read.'} />
          {row.context.intent?.truncated && <Text className={s.quiet}>Excerpt only. The work record holds the full text.</Text>}</section>
        <section className={s.section}><h2>Recorded questions</h2><p>{p?.unansweredQuestions == null ? 'Not exposed by this read.'
          : `${plural(p.unansweredQuestions, 'recorded question')} unanswered. These are not Inbox requests; answer with Keep brainstorming.`}</p></section>
        <section className={s.section}><h2>Declared prerequisites</h2>{links.prereqs(row).length || links.dependents(row).length
          ? <PrerequisiteGraph focus={row} links={links} onOpen={other => onOpen(other.context)} label={`Prerequisite graph for ${row.number} ${row.title}`} />
          : <p className={s.quiet}>No <code>depends-on:</code> prerequisites are declared for this work item.</p>}</section>
      </> : tab === 'tasks' ? <Tasks p={p} row={row} view={view} onView={onView} />
        : tab === 'spec' ? <><Doc title="Spec" excerpt={p?.specExcerpt} /><Doc title="Plan" excerpt={p?.planExcerpt} /></>
          : tab === 'design' ? <Design data={data} row={row} design={design} preview={preview} onReview={onReview} onHistory={onHistory}
            onHistoryReady={onHistoryReady} />
            : <Activity p={p} row={row} />}
    </div>
  </article>;
}

/** The context pane beside a selected work item: sources, its exact Inbox items, declared prerequisites, and the selected task. */
export function FeatureDetails({ data, row, p, links, view, onOpen, onSelectRequest }) {
  const s = useCanvasStyles(), feed = data.needs;
  const requests = currentRequests(row.context, data), task = view.tab === 'tasks' && p?.taskDetails?.items?.find(item => item.taskKey === view.task);
  const before = links.prereqs(row), next = links.dependents(row);
  const inboxUnavailable = !feed || data.issues.needs || feed.coverage.state === 'unavailable'
    || ['stale', 'unavailable'].includes(row.context.coverage?.state)
    || Boolean(data.index && data.index.workspaceId !== feed.workspaceId);
  return <>
    {task && <section className={s.paneSection}><h3>Selected task</h3><p><code>{task.taskKey}</code> · {TASK_WORD[task.state]}</p>
      <p className={s.quiet}>{task.phase?.heading || 'Phase not exposed'}{task.deps?.length ? ` · after ${task.deps.map(shortKey).join(', ')}` : ''}</p></section>}
    <section className={s.paneSection}><h3>Sources and freshness</h3>
      {(p?.sources || []).filter(source => source.role !== 'discovery').map((source, i) => <p key={i}>{source.label}<br />
        <code className={s.code}>{source.path || source.command || source.paths?.join(', ')}</code></p>)}
      <p className={s.quiet}>{p?.readAt ? <>Selected read <When at={p.readAt} /></> : 'No agreeing selected read.'} · Freshness: {data.selecting
        ? 'reading selected work' : data.freshness?.state || 'unavailable'}</p></section>
    <section className={s.paneSection}><h3>Inbox</h3>
      {inboxUnavailable ? <p className={s.quiet}>Can’t confirm Inbox requests right now.</p> : <>
        {requests.map(record => <Button key={record.requestHandle} appearance="subtle" icon={<MailInboxRegular />} onClick={() => onSelectRequest(record)}>
          {REQUEST_CLASS[record.request.class] || record.request.class} · {record.request.blocking ? 'blocking' : 'advisory'}</Button>)}
        {!requests.length && feed.coverage.state === 'partial'
          ? <p className={s.quiet}>No matching request was read; part of the request feed could not be read, so others may be waiting.</p>
          : <>
            {!requests.length && <p className={s.quiet}>Nothing in Inbox for this work item.</p>}
            {feed.coverage.state === 'partial' && <p className={s.quiet}>Part of the request feed could not be read; others may be waiting.</p>}
          </>}
      </>}
    </section>
    <section className={s.paneSection}><h3>Follows</h3>
      {before.length || next.length ? <>{before.map(other => <Button key={other.ideaPath} appearance="subtle" onClick={() => onOpen(other.context)}>
        Depends on {other.number} {other.title} · {other.stage || 'Stage unavailable'}</Button>)}
        {next.map(other => <Button key={other.ideaPath} appearance="subtle" onClick={() => onOpen(other.context)}>{other.number} {other.title} follows this</Button>)}
        <p className={s.quiet}>Declared prerequisites, not parentage.</p></> : <p className={s.quiet}>No <code>depends-on:</code> declared.</p>}
    </section>
  </>;
}
