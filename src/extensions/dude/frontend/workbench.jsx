import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Inbox, Search } from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { Input } from './components/ui/input.jsx';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from './components/ui/select.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { currentRequests, Notice } from './needs-you.jsx';
import { Expand, loadDrawing } from './markdown.jsx';
import {
  ARROWS, BoardColumn, Ico, LANE, plural, Segmented, SegmentedProgressBar, StagePill, Words, workBox, workstreams,
} from './diagrams.jsx';

/*
 * 089 Workbench (US1): every work record in capture order, keyed by its exact
 * idea path, grouped only from recorded evidence, in List, Board, or Map view.
 * Lifecycle numbers show capture chronology, never priority or order of work.
 */
export const DEFAULT_WORKBENCH = { query: '', scope: 'open', group: 'stage', view: 'list', open: {} };
const SCOPES = [['open', 'Open'], ['closed', 'Closed'], ['all', 'All']];
const GROUP_BY = [['stage', 'Stage'], ['workstreams', 'Workstreams (dependencies)'], ['domain', 'Domain & Kind'],
  ['lane', 'Lane & Authority'], ['epics', 'Epics']];
const GROUP_BY_ITEMS = GROUP_BY.map(([value, label]) => ({ value, label }));
const STAGES = ['In progress', 'Blocked', 'Defined', 'Captured', 'Completed', 'Closed', null];
const DOMAINS = [['code', 'Code'], ['design', 'Design'], ['writing', 'Writing'], ['video', 'Video'], [null, 'No recorded domain']];
const LANES = [['tracked', 'tasks.md mirrors Beads'], ['lightweight', 'tasks.md is live'], ['definition', 'no execution lane yet'], [null]];
const DONE = new Set(['Completed', 'Closed']);

/** Work rows joined from the index: identity, 067 stage and classification, counts, lane, and declared links. */
export function rowsFor(data) {
  const contexts = data.index?.contexts || data.projection?.contexts || [];
  const items = !data.issues.index && data.index ? new Map(data.index.items.map(item => [item.ideaPath, item])) : new Map();
  return contexts.map(context => {
    const candidate = items.get(context.ideaPath);
    const item = candidate?.specPath === context.specPath ? candidate : null, stage = item?.stage ?? null;
    return { context, ideaPath: context.ideaPath, specPath: context.specPath, slug: context.slug,
      number: context.ideaPath.match(/^\.dude\/ideas\/(\d{3})-/)?.[1] || '', title: context.title || 'Title unavailable',
      stage, open: stage ? !DONE.has(stage) : null, counts: item?.availability.state === 'current' ? item.taskCounts : null,
      questionCounts: item?.availability.state === 'current' ? (item.questionCounts ?? null) : null,
      questionState: item?.availability.state === 'current' ? (item.questionState ?? 'unavailable') : 'unavailable',
      lane: item?.lane ?? null, words: item?.classificationWords || [], intent: item?.workIntent, domain: item?.workDomain,
      dependsOn: item?.dependsOn || [], epic: item?.epic || null, design: item?.design ?? null, reason: candidate?.availability.reason };
  }).sort((a, b) => (a.number ? Number(a.number) : Infinity) - (b.number ? Number(b.number) : Infinity)
    || a.ideaPath.localeCompare(b.ideaPath));
}
// Item-level progress for a group: Completed, In progress, Blocked, and Captured or Defined as open.
const itemCounts = list => {
  const n = stage => list.filter(row => row.stage === stage).length;
  const c = { done: n('Completed'), inProgress: n('In progress'), blocked: n('Blocked'), open: n('Captured') + n('Defined') };
  return { ...c, total: c.done + c.inProgress + c.blocked + c.open };
};

/** A group of linked work, named after its earliest item. */
const streamTitle = members => {
  const first = [...members].sort((a, b) => a.ideaPath.localeCompare(b.ideaPath))[0];
  return `${first.number} ${first.title} and ${plural(members.length - 1, 'linked item')}`;
};

function groupsFor(mode, visible, rows, links) {
  const group = (id, title, sub, list, closed = false, bar = null) => list.length > 0 && { id, title, sub: sub ?? String(list.length), rows: list, closed, bar };
  let out;
  if (mode === 'workstreams') {
    const linked = new Set();
    out = workstreams(rows, links).map(members => {
      members.forEach(row => linked.add(row));
      const first = [...members].sort((a, b) => a.ideaPath.localeCompare(b.ideaPath))[0];
      return group(`ws:${first.ideaPath}`, streamTitle(members),
        `${plural(members.length, 'item')} linked by depends-on`, visible.filter(row => members.includes(row)), false, itemCounts(members));
    });
    out.push(group('ws:none', 'Standalone', 'no declared prerequisites', visible.filter(row => !linked.has(row)), true));
  } else if (mode === 'domain') {
    out = DOMAINS.map(([key, word]) => group(`dom:${key}`, word, null, visible.filter(row => (row.domain || null) === key), !key));
  } else if (mode === 'lane') {
    out = LANES.map(([key, sub]) => group(`lane:${key}`, LANE[key] || 'Lane unavailable', sub, visible.filter(row => row.lane === key)));
  } else if (mode === 'epics') {
    const epics = new Map(), inEpic = new Set();
    for (const row of rows) if (row.epic && !epics.has(row.epic.key)) epics.set(row.epic.key, row.epic);
    out = [...epics.values()].map(epic => {
      const members = rows.filter(row => row.epic?.key === epic.key || epic.members?.includes(row.slug));
      members.forEach(row => inEpic.add(row));
      return group(`epic:${epic.key}`, `Epic · ${epic.title || epic.key}`, `${plural(members.length, 'item')} · ${epic.kind === 'tracked-epic'
        ? 'Tracked in Beads' : 'Lightweight shared outcome (094)'}`, visible.filter(row => members.includes(row)), false, itemCounts(members));
    });
    out.push(group('epic:none', 'Not in an epic', null, visible.filter(row => !inEpic.has(row)), true));
  } else {
    out = STAGES.map(stage => group(`stage:${stage}`, stage || 'Stage unavailable', null, visible.filter(row => row.stage === stage)));
  }
  return out.filter(Boolean);
}

const LOADING = 'Loading the map';
/** Pele and the viewer, once the map has loaded them. */
let loaded = null;
/**
 * All linked work in one drawing that zooms and moves. The viewer keeps the
 * drawing with its place while someone reads a work item.
 */
function WorkMap({ groups, onOpen }) {
  const place = useRef(null), drawing = useRef(null), [status, setStatus] = useState(loaded ? null : LOADING);
  useLayoutEffect(() => {
    if (!loaded) return;
    // Without this, an error in the drawing would leave all of Canvas blank.
    try { drawing.current = loaded[1].showMap(loaded[0].render, place.current, groups, onOpen); } catch { setStatus('Can’t draw the map.'); }
  });
  useEffect(() => {
    if (!loaded) loadDrawing().then(files => { loaded = files; setStatus(null); }, () => setStatus('Can’t draw the map: the files that draw it did not load.'));
  }, []);
  return <figure ref={place} className="dude-figure dude-map">
    {status === LOADING ? <Spinner label={LOADING} /> : status ? <p className="dude-mermaid-error">{status}</p>
      : <Expand draw={() => drawing.current} onProblem={setStatus} />}
  </figure>;
}

export function Workbench({ data, rows, links, selection, wb, onWb, scroll, position, onOpen, onNew, search, resultsId }) {
  const id = useId(), root = useRef(null);
  const inventory = data.index?.coverage.inventory || data.projection?.coverage.inventory;
  const blank = data.index?.workspace === 'blank' && inventory?.state === 'current' && !rows.length;
  const q = wb.query.trim().toLocaleLowerCase();
  const visible = rows.filter(row => (row.open === null || wb.scope === 'all' || row.open === (wb.scope === 'open'))
    && (!q || [row.number, row.title, row.slug, row.ideaPath].some(value => value?.toLocaleLowerCase().includes(q))));
  const groups = groupsFor(wb.group, visible, rows, links), streams = wb.view === 'map' ? workstreams(rows, links) : null;
  // Returning from a work item restores this list's scroll position (FR-003); the focused row is restored by the shell.
  useLayoutEffect(() => {
    const panel = root.current?.closest('[role="tabpanel"]');
    if (!panel) return undefined;
    panel.scrollTop = scroll.current;
    const keep = () => { scroll.current = panel.scrollTop; };
    panel.addEventListener('scroll', keep);
    return () => panel.removeEventListener('scroll', keep);
  }, [wb.group, wb.view, wb.scope, wb.query, rows.length, data.loading, scroll]);
  const set = change => onWb({ ...wb, ...change });
  // A row's name is its visible text; Working on is aria-current, and dependency notes sit beside the stage without changing it.
  const rowProps = row => ({ type: 'button', 'data-work-path': row.ideaPath, onClick: () => onOpen(row.context),
    'aria-current': selection?.ideaPath === row.ideaPath && selection.specPath === row.specPath ? 'true' : undefined });
  const meta = row => {
    const before = links.prereqs(row).filter(other => !DONE.has(other.stage)).map(other => other.number);
    const qc = row.stage === 'Captured' ? (row.questionState === 'fallback'
      ? <span className="dude-rqa-wb-tag dude-rqa-wb-warn"><Ico n="warn" />Format fallback</span>
      : row.questionState === 'parsed' && row.questionCounts && row.questionCounts.total > 0
        ? (row.questionCounts.unanswered > 0
          ? <span className="dude-rqa-wb-tag dude-rqa-wb-open">{plural(row.questionCounts.unanswered, 'open question')}</span>
          : <span className="dude-rqa-wb-tag dude-rqa-wb-ok"><Ico n="done" />0 open questions</span>)
        : null) : null;
    return <span className="dude-meta"><StagePill stage={row.stage} />
      {qc}
      {currentRequests(row.context, data).length > 0 && <span className="dude-wait-flag"><Inbox aria-hidden="true" className="size-3.5 shrink-0" />Waiting for you</span>}
      {before.length > 0 && <span>Waiting on {before.join(', ')}</span>}
      <SegmentedProgressBar c={row.counts} /></span>;
  };
  if (data.loading) return <Spinner label="Reading repository state" />;
  if (blank) {
    return <section className="dude-section"><h2>No work yet in this repository</h2>
      <p>Describe something to build, fix, or explore. Dude saves it as numbered work.</p>
      <Button variant="default" className="self-start" onClick={onNew}>Describe new work</Button></section>;
  }
  if (!rows.length) {
    return <Notice intent="warning" title="Workspace inventory is unavailable">This is not a confirmed blank workspace.</Notice>;
  }
  const unknown = visible.filter(row => row.open === null).length;
  const note = `${wb.view === 'map' ? '' : wb.group === 'epics' ? 'Read-only 094 shared outcomes and Beads epics from recorded links. '
    : wb.group === 'workstreams' ? 'Linked only by declared depends-on, never by numbers or names. ' : ''}${unknown && wb.scope !== 'all'
    ? `${plural(unknown, 'record')} with an unavailable stage appear in every scope.` : ''}`;
  return <div ref={root} className="dude-workbench flex-1" data-workbench="" onFocusCapture={event => {
    const path = event.target.closest('[data-work-path]')?.getAttribute('data-work-path');
    if (path) position.current = rows.find(row => row.ideaPath === path)?.context || null;
  }}>
    <div className="flex flex-wrap items-center gap-2 pt-2">
      <Segmented label="Scope" value={wb.scope} options={SCOPES} onChange={scope => set({ scope })} />
      <div className="dude-filter relative flex items-center">
        <Search aria-hidden="true" className="pointer-events-none absolute start-2.5 size-4 text-muted-foreground" />
        <Input ref={search} className="ps-8" type="search" value={wb.query} autoComplete="off"
          placeholder="Filter by number or title" aria-label="Filter work by number or title" aria-controls={resultsId}
          onChange={event => set({ query: event.target.value })} />
      </div>
      <span className="flex flex-wrap items-center gap-2 min-w-0">
        <span id={`${id}-group`} className="dude-quiet">Group by</span>
        <Select items={GROUP_BY_ITEMS} value={wb.group} onValueChange={next => next && set({ group: next })}>
          <SelectTrigger aria-labelledby={`${id}-group`} className="w-auto min-w-[12rem]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent container={root}>
            <SelectGroup>
              {GROUP_BY.map(([key, word]) => <SelectItem key={key} value={key} label={word} data-option-value={key}>{word}</SelectItem>)}
            </SelectGroup>
          </SelectContent>
        </Select>
      </span>
      <Segmented label="View" value={wb.view} options={[['list', 'List'], ['board', 'Board'], ['map', 'Map']]} onChange={view => set({ view })} />
    </div>
    {(data.issues.index || inventory?.state !== 'current' || data.index?.coverage.work.state !== 'current')
      && <Notice intent="warning" title="Some recorded work could not be confirmed">{data.issues.index
        || 'Unreadable sources show no invented stage or progress.'}</Notice>}
    {note && <p className="dude-quiet">{note}</p>}
    <div id={resultsId} role="region" aria-label="Recorded work" className="flex flex-1 flex-col gap-3 min-w-0">
      {wb.view === 'map' ? (streams.length ? <>
        <WorkMap groups={streams.map(members => ({ heading: streamTitle(members), boxes: members.map(row => workBox(row, links)) }))}
          onOpen={path => onOpen(rows.find(row => row.ideaPath === path).context)} />
        <p className="dude-eyebrow">{ARROWS}</p>
      </> : <Notice title="No declared prerequisites">No <code>depends-on:</code> links are declared, so every work item ships on its own.</Notice>)
        : !groups.length ? <p className="dude-section">No work matches. <Button variant="ghost" size="sm" className="self-start" onClick={() => set({ query: '', scope: 'all' })}>
          Clear filter</Button></p>
          : wb.view === 'board' ? <div className="dude-board">{groups.map(g => <BoardColumn key={g.id} title={g.title}
            items={g.rows.map(row => <li key={row.ideaPath}><button {...rowProps(row)} className="dude-kanban-card">
              <div className="flex items-start gap-2 min-w-0">
                <b className="dude-num shrink-0">{row.number}</b>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="break-words">{row.title}</span>
                  {row.words.length > 0 && <Words row={row} />}
                </div>
              </div>{meta(row)}</button></li>)} />)}</div>
            : groups.map(g => {
              const closed = !q && (g.id in wb.open ? !wb.open[g.id] : g.closed);
              return <section key={g.id} className="dude-section" aria-labelledby={`${id}-${g.id}`}>
                <h3 id={`${id}-${g.id}`}><button type="button" className="dude-group-head" aria-expanded={!closed}
                  onClick={() => set({ open: { ...wb.open, [g.id]: closed } })}>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform" />
                  <span>{g.title}</span>
                  <span className="dude-quiet">{q ? `${g.rows.length} matching` : g.sub}</span>
                  {g.bar && <SegmentedProgressBar c={g.bar} w={120} />}</button></h3>
                {!closed && <ul className="list-none m-0 p-0 min-w-0">{g.rows.map(row => <li key={row.ideaPath}><button {...rowProps(row)} className="dude-work-row">
                  <span className="dude-num">{row.number}</span><span className="flex flex-wrap items-center gap-2 min-w-0"><span>{row.title}</span><Words row={row} /></span>{meta(row)}
                </button></li>)}</ul>}
              </section>;
            })}
    </div>
    <p className="dude-quiet">{plural(rows.length, 'record')} · numbers show capture order only, never priority, dependencies,
      or execution order</p>
  </div>;
}
