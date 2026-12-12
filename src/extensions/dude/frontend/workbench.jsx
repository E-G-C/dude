import React, { useId, useLayoutEffect, useRef } from 'react';
import { Button, Dropdown, Input, Option, Spinner, TableCellLayout, Text } from '@fluentui/react-components';
import { ChevronDownRegular, MailInboxRegular, SearchRegular } from '@fluentui/react-icons';
import { useCanvasStyles } from './styles.js';
import { currentRequests, Notice } from './needs-you.jsx';
import {
  BoardColumn, LANE, plural, PrerequisiteGraph, Segmented, SegmentedProgressBar, StagePill, Words, workstreams,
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
      lane: item?.lane ?? null, words: item?.classificationWords || [], intent: item?.workIntent, domain: item?.workDomain,
      dependsOn: item?.dependsOn || [], epic: item?.epic || null, reason: candidate?.availability.reason };
  }).sort((a, b) => (a.number ? Number(a.number) : Infinity) - (b.number ? Number(b.number) : Infinity)
    || a.ideaPath.localeCompare(b.ideaPath));
}
// Item-level progress for a group: Completed, In progress, Blocked, and Captured or Defined as open.
const itemCounts = list => {
  const n = stage => list.filter(row => row.stage === stage).length;
  const c = { done: n('Completed'), inProgress: n('In progress'), blocked: n('Blocked'), open: n('Captured') + n('Defined') };
  return { ...c, total: c.done + c.inProgress + c.blocked + c.open };
};

function groupsFor(mode, visible, rows, links) {
  const group = (id, title, sub, list, closed = false, bar = null) => list.length > 0 && { id, title, sub: sub ?? String(list.length), rows: list, closed, bar };
  let out;
  if (mode === 'workstreams') {
    const linked = new Set();
    out = workstreams(rows, links).map(members => {
      members.forEach(row => linked.add(row));
      const first = [...members].sort((a, b) => a.ideaPath.localeCompare(b.ideaPath))[0];
      return group(`ws:${first.ideaPath}`, `${first.number} ${first.title} and ${plural(members.length - 1, 'linked item')}`,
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

export function Workbench({ data, rows, links, selection, wb, onWb, scroll, position, onOpen, onNew, search, resultsId }) {
  const s = useCanvasStyles(), id = useId(), root = useRef(null);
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
    return <span className={s.meta}><StagePill stage={row.stage} />
      {currentRequests(row.context, data).length > 0 && <span className={s.waitFlag}><MailInboxRegular />Waiting for you</span>}
      {before.length > 0 && <span>Waiting on {before.join(', ')}</span>}
      <SegmentedProgressBar c={row.counts} /></span>;
  };
  if (data.loading) return <Spinner label="Reading repository state" />;
  if (blank) {
    return <section className={s.section}><h2>No work yet in this repository</h2>
      <p>Describe something to build, fix, or explore. Dude saves it as numbered work.</p>
      <Button appearance="primary" onClick={onNew}>Describe new work</Button></section>;
  }
  if (!rows.length) {
    return <Notice intent="warning" title="Workspace inventory is unavailable">This is not a confirmed blank workspace.</Notice>;
  }
  const unknown = visible.filter(row => row.open === null).length;
  const note = `${wb.view === 'map' ? '' : wb.group === 'epics' ? 'Read-only 094 shared outcomes and Beads epics from recorded links. '
    : wb.group === 'workstreams' ? 'Linked only by declared depends-on, never by numbers or names. ' : ''}${unknown && wb.scope !== 'all'
    ? `${plural(unknown, 'record')} with an unavailable stage appear in every scope.` : ''}`;
  return <div ref={root} className={s.workbench} data-workbench="" onFocusCapture={event => {
    const path = event.target.closest('[data-work-path]')?.getAttribute('data-work-path');
    if (path) position.current = rows.find(row => row.ideaPath === path)?.context || null;
  }}>
    <div className={s.actions}>
      <Segmented label="Scope" value={wb.scope} options={SCOPES} onChange={scope => set({ scope })} />
      <Input ref={search} className={s.filter} type="search" value={wb.query} contentBefore={<SearchRegular />} autoComplete="off"
        placeholder="Filter by number or title" aria-label="Filter work by number or title" aria-controls={resultsId}
        onChange={(_, input) => set({ query: input.value })} />
      <span className={s.row}><Text id={`${id}-group`} className={s.quiet}>Group by</Text>
        <Dropdown inlinePopup aria-labelledby={`${id}-group`} value={GROUP_BY.find(([key]) => key === wb.group)[1]}
          selectedOptions={[wb.group]} onOptionSelect={(_, input) => set({ group: input.optionValue })}>
          {GROUP_BY.map(([key, word]) => <Option key={key} value={key}>{word}</Option>)}</Dropdown></span>
      <Segmented label="View" value={wb.view} options={[['list', 'List'], ['board', 'Board'], ['map', 'Map']]} onChange={view => set({ view })} />
    </div>
    {(data.issues.index || inventory?.state !== 'current' || data.index?.coverage.work.state !== 'current')
      && <Notice intent="warning" title="Some recorded work could not be confirmed">{data.issues.index
        || 'Unreadable sources show no invented stage or progress.'}</Notice>}
    {note && <p className={s.quiet}>{note}</p>}
    <div id={resultsId} role="region" aria-label="Recorded work" className={s.stack}>
      {wb.view === 'map' ? (streams.length ? streams.map(members => {
        const first = [...members].sort((a, b) => a.ideaPath.localeCompare(b.ideaPath))[0];
        const title = `${first.number} ${first.title} and ${plural(members.length - 1, 'linked item')}`;
        return <section key={first.ideaPath} className={s.section}><h3>{title}</h3>
          <PrerequisiteGraph rows={members} links={links} onOpen={row => onOpen(row.context)} label={`Prerequisite graph: ${title}`} /></section>;
      }) : <Notice title="No declared prerequisites">No <code>depends-on:</code> links are declared, so every work item ships on its own.</Notice>)
        : !groups.length ? <p className={s.section}>No work matches. <Button appearance="transparent" onClick={() => set({ query: '', scope: 'all' })}>
          Clear filter</Button></p>
          : wb.view === 'board' ? <div className={s.board}>{groups.map(g => <BoardColumn key={g.id} title={g.title}
            items={g.rows.map(row => <li key={row.ideaPath}><button {...rowProps(row)} className={s.card}>
              <TableCellLayout media={<b className={s.num}>{row.number}</b>} description={row.words.length ? <Words row={row} /> : undefined}>
                {row.title}</TableCellLayout>{meta(row)}</button></li>)} />)}</div>
            : groups.map(g => {
              const closed = !q && (g.id in wb.open ? !wb.open[g.id] : g.closed);
              return <section key={g.id} className={s.section} aria-labelledby={`${id}-${g.id}`}>
                <h3 id={`${id}-${g.id}`}><button type="button" className={s.groupHead} aria-expanded={!closed}
                  onClick={() => set({ open: { ...wb.open, [g.id]: closed } })}><ChevronDownRegular /><span>{g.title}</span>
                  <span className={s.quiet}>{q ? `${g.rows.length} matching` : g.sub}</span>
                  {g.bar && <SegmentedProgressBar c={g.bar} w={120} />}</button></h3>
                {!closed && <ul className={s.plain}>{g.rows.map(row => <li key={row.ideaPath}><button {...rowProps(row)} className={s.workRow}>
                  <span className={s.num}>{row.number}</span><span className={s.row}><span>{row.title}</span><Words row={row} /></span>{meta(row)}
                </button></li>)}</ul>}
              </section>;
            })}
    </div>
    <p className={s.quiet}>{plural(rows.length, 'record')} · numbers show capture order only, never priority, dependencies,
      or execution order</p>
  </div>;
}
