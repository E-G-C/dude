import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@fluentui/react-components';
import { Person20Regular } from '@fluentui/react-icons';
import { mergeClasses, useCanvasStyles } from './styles.js';


/*
 * 089: shared work vocabulary and the six accessible visual elements (FR-018).
 * Every diagram is inline SVG or semantic HTML coloured only through tokens,
 * pairs colour with a shape, line style, or hatch, and carries a text
 * equivalent. Nothing here reads data; callers pass recorded facts only.
 */

// 16px line icons: one stroked path, and an optional filled part.
const ICONS = {
  captured: ['M6 11.25c-1.3-.85-2.1-2.25-2.1-3.8a4.1 4.1 0 0 1 8.2 0c0 1.55-.8 2.95-2.1 3.8v1.25H6zM6.5 14.5h3'],
  defined: ['M4 1.75h5l3 3v9.5H4zM9 1.75v3h3M6 8.25h4M6 10.75h4'],
  progress: ['M2.25 8a5.75 5.75 0 1 0 11.5 0a5.75 5.75 0 1 0-11.5 0', 'M8 2.25a5.75 5.75 0 0 1 0 11.5z'],
  blocked: ['M2.25 8a5.75 5.75 0 1 0 11.5 0a5.75 5.75 0 1 0-11.5 0M4 12 12 4'],
  done: ['M3.5 8.5l3 3 6-7'],
  closed: ['M3.25 2.75h9.5v3h-9.5zM3.25 5.75v7.5h9.5v-7.5M6.5 8.5h3'],
  open: ['M2.75 8a5.25 5.25 0 1 0 10.5 0a5.25 5.25 0 1 0-10.5 0'],
  warn: ['M8 2.25 14.25 13H1.75zM8 6.5v3', 'M7.25 11.1a.75.75 0 1 0 1.5 0a.75.75 0 1 0-1.5 0'],
  play: ['M5 3.25v9.5L12.5 8z'],
  flag: ['M3.5 14V2.5M3.5 3h8l-1.75 2.75L11.5 8.5h-8'],
  restore: ['M3.5 6.5A5 5 0 1 1 3 9M3.25 3v3.5h3.5'],
  epic: ['M8 2.25 13.75 5.25 8 8.25 2.25 5.25zM2.25 8.25 8 11.25l5.75-3M2.25 11 8 14l5.75-3'],
};
export function Ico({ n }) {
  const s = useCanvasStyles(), [d, f] = ICONS[n];
  return <svg className={s.ico} viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d={d} />{f && <path d={f} data-f="" />}</svg>;
}

/** A state as an icon and a word, never colour alone. */
export function Pill({ n, word }) {
  return <span className={useCanvasStyles().stagePill} data-stage={n}><Ico n={n} />{word}</span>;
}
const STAGE_ICON = { Captured: 'captured', Defined: 'defined', 'In progress': 'progress', Blocked: 'blocked', Completed: 'done', Closed: 'closed' };
/** The shared 067 stage; null is unavailable. */
export const StagePill = ({ stage }) => <Pill n={STAGE_ICON[stage] || 'warn'} word={stage || 'Stage unavailable'} />;
/** A group of pressed-state buttons choosing one value: [key, word, icon, count]. */
export function Segmented({ label, value, options, onChange }) {
  const s = useCanvasStyles();
  return <div role="group" aria-label={label} className={s.seg}>{options.map(([key, word, icon, count]) => <Button key={key} size="small"
    appearance="subtle" aria-pressed={value === key} icon={icon} onClick={() => onChange(key)}>{word}{count !== undefined
      && <span className={s.count}>{count}</span>}</Button>)}</div>;
}
/** Quiet recorded classification beside a title (FR-011): plain words, or nothing at all. */
export function Words({ row }) {
  const s = useCanvasStyles();
  return row.words?.length ? <span className={s.words} data-work-intent={row.intent || undefined}
    data-work-domain={row.domain || undefined}>{row.words.join(' · ')}</span> : null;
}
export const LANE = { tracked: 'Tracked · Beads (live)', lightweight: 'Lightweight · tasks.md', definition: 'Definition only' };
export const AUTHORITY = { tracked: 'Beads is the live board; tasks.md is a one-way mirror',
  lightweight: 'tasks.md is the live task source', definition: 'No execution lane yet' };
export const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const shortKey = key => key.split('@')[0];

/**
 * Declared `depends-on:` links among rows (094), resolved by exact slug. An
 * ambiguous slug links nothing; links are never inferred from numbers or names.
 */
export function linkIndex(rows) {
  const bySlug = new Map();
  for (const row of rows) bySlug.set(row.slug, bySlug.has(row.slug) ? null : row);
  const prereqs = row => (row.dependsOn || []).map(slug => bySlug.get(slug)).filter(Boolean);
  const dependents = row => rows.filter(other => other.dependsOn?.includes(row.slug) && bySlug.get(row.slug) === row);
  return { prereqs, dependents };
}
/** Connected groups of linked rows, each in prerequisite-first levels. */
export function workstreams(rows, links) {
  const seen = new Set(), out = [];
  for (const start of rows) {
    if (seen.has(start) || !(links.prereqs(start).length || links.dependents(start).length)) continue;
    const group = [], stack = [start];
    while (stack.length) {
      const row = stack.pop();
      if (seen.has(row)) continue;
      seen.add(row); group.push(row);
      stack.push(...links.prereqs(row), ...links.dependents(row));
    }
    out.push(group);
  }
  return out;
}

const C10 = 'M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0z', C9 = 'M2.5 12a9.5 9.5 0 1 0 19 0a9.5 9.5 0 1 0-19 0z';
// Each part is [path, mode]: s outline on the surface, f filled, k knocked out, l line, d dashed outline.
const GLYPHS = {
  done: [[C10, 'f'], ['M7.5 12.5l3 3 6-7', 'k']],
  cur: [[C10, 's'], ['M7 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0z', 'f']],
  blk: [['M8.3 2.5h7.4l5.3 5.3v7.4l-5.3 5.3H8.3L3 15.2V7.8z', 's'], ['M8.5 8.5l7 7M15.5 8.5l-7 7', 'l']],
  gate: [['M12 1.8 22.2 12 12 22.2 1.8 12z', 's'], ['M12 7.5v5.5M12 15.8v.4', 'l']],
  up: [[C9, 'd']],
  res: [[C10, 's'], ['M7.5 12h9', 'l']],
  paused: [[C9, 's'], ['M9.5 8.25v7.5M14.5 8.25v7.5', 'l']],
};
const GLYPH_WORD = { done: 'Done', cur: 'Current', blk: 'Blocked', gate: 'Waiting on you', up: 'Upcoming', res: 'Closed', paused: 'Paused' };
export function Glyph({ k }) {
  const s = useCanvasStyles();
  return <svg className={s.glyph} data-k={k} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {GLYPHS[k].map(([d, m]) => <path key={d} d={d} data-m={m} />)}</svg>;
}

/** The two hatches, defined once per page so every bar shares them. */
export function DiagramDefs() {
  const s = useCanvasStyles();
  return <svg className={s.defs} width="0" height="0" aria-hidden="true" focusable="false"><defs>
    <pattern id="dude-pt-prog" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="3" height="3" data-p="bg" /><rect width="1.6" height="3" data-p="prog" /></pattern>
    <pattern id="dude-pt-blk" width="3" height="6" patternUnits="userSpaceOnUse">
      <rect width="3" height="6" data-p="blk" /><rect x="2" width="1" height="6" data-p="bg" /></pattern>
  </defs></svg>;
}

const progressText = c => (c?.total ? `${c.done} of ${c.total} done${c.inProgress ? ` · ${c.inProgress} in progress` : ''}`
  + `${c.blocked ? ` · ${c.blocked} blocked` : ''}${c.open ? ` · ${c.open} open` : ''}` : 'No tasks yet');
const SEGMENTS = [['done', 'done'], ['inProgress', 'prog'], ['blocked', 'blk'], ['open', 'open']];
function Segments({ c, w, h = 6 }) {
  const parts = SEGMENTS.filter(([key]) => c[key]);
  let x = 0;
  return parts.map(([key, k], i) => {
    const width = i === parts.length - 1 ? w - x : Math.max(3, Math.round((c[key] / c.total) * (w - parts.length + 1)));
    const rect = <rect key={k} data-s={k} x={x + (k === 'open' ? 0.5 : 0)} y={k === 'open' ? 0.5 : 0} rx="1" height={k === 'open' ? h - 1 : h}
      width={Math.max(1, width - (k === 'open' ? 1 : 0))} fill={k === 'prog' || k === 'blk' ? `url(#dude-pt-${k})` : undefined} />;
    x += width + 1;
    return rect;
  });
}
/**
 * Hatched segmented progress (Done solid, In progress diagonal hatch, Blocked
 * vertical hatch, Open hollow). Its counts in words beside it are its text equivalent.
 */
export function SegmentedProgressBar({ c, w = 96 }) {
  const s = useCanvasStyles();
  return c?.total ? <span className={s.prog}><svg className={s.pbar} width={w} height="6" viewBox={`0 0 ${w} 6`} aria-hidden="true">
    <Segments c={c} w={w} /></svg>{progressText(c)}</span> : null;
}
/** The key to the four segment styles. */
function ProgressKey() {
  const s = useCanvasStyles();
  return <p className={s.legend} aria-label="Progress bar key">{[['done', 'Done'], ['inProgress', 'In progress'], ['blocked', 'Blocked'],
    ['open', 'Open']].map(([key, word]) => <span key={key}><svg className={s.pbar} width="14" height="8" viewBox="0 0 14 8" aria-hidden="true">
    <Segments c={{ total: 1, [key]: 1 }} w={14} h={8} /></svg>{word}</span>)}</p>;
}

/** One read-only board column: a heading with its count, then its cards (or None). */
export function BoardColumn({ title, icon, items }) {
  const s = useCanvasStyles();
  return <section className={s.column} aria-label={`${title}, ${items.length}`}><h3>{icon}{title}<span className={s.pill}>{items.length}</span></h3>
    <ul>{items.length ? items : <li className={s.quiet}>None</li>}</ul></section>;
}
/** A recorded date as the reader's local date and time; text that is not a date stays as written. */
export const When = ({ at }) => <time dateTime={at}>{Number.isNaN(Date.parse(at)) ? at
  : new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: at.length > 10 ? 'short' : undefined })}</time>;

/** A collapsed list that says in words what a diagram draws. */
function TextVersion({ lines }) {
  const s = useCanvasStyles();
  return <details className={s.disclosure}><summary>Text version</summary><ul>{lines.map((line, i) => <li key={i}>{line}</li>)}</ul></details>;
}

/**
 * Lifecycle Timeline: one clickable step per milestone, at most one active
 * (current, waiting on you, or blocked). Each step opens its matching view.
 */
export function LifecycleTimeline({ title, steps, onPick, caption }) {
  const s = useCanvasStyles(), id = useId();
  return <figure className={s.timeline} aria-labelledby={id}>
    <ol aria-label={`Lifecycle of ${title}`}>{steps.map((step, i) => <li key={step.id} data-k={step.k} data-next={steps[i + 1]?.k}>
      <button type="button" aria-current={['cur', 'gate', 'blk'].includes(step.k) ? 'step' : undefined}
        aria-label={`${step.label}, ${GLYPH_WORD[step.k]}${step.sub ? `, ${step.sub}` : ''}. Open the ${step.tabLabel} view.`}
        onClick={() => onPick(step.tab)}><Glyph k={step.k} /><span><b>{step.label}</b>{step.sub && <span>{step.sub}</span>}</span></button>
    </li>)}</ol>
    <figcaption id={id}>Lifecycle · select a step to open its view · {caption}</figcaption>
  </figure>;
}

/** A diagram node: HTML, so text reflows and keeps contrast; arrows are drawn between nodes. */
export function DagNode({ id, k, label, sub, name, onClick, selected, icon }) {
  const s = useCanvasStyles(), Tag = onClick ? 'button' : 'div';
  return <Tag type={onClick ? 'button' : undefined} data-n={id} data-k={k} className={s.dagNode} onClick={onClick}
    aria-label={onClick ? name : undefined} aria-current={selected ? 'true' : undefined}>
    {icon || <Glyph k={k} />}<span className={s.dagLabel}>{label}</span>{sub && <span className={s.dagSub}>{sub}</span>}</Tag>;
}
/**
 * A directed diagram: HTML nodes laid out by CSS, and one SVG of arrows
 * measured from them after layout and again whenever the box resizes. Each
 * edge is [from, to, classes, label]; `loop` runs under, `down` leaves the bottom.
 */
export function Dag({ label, edges, className, children }) {
  const s = useCanvasStyles(), box = useRef(null), marker = useId().replace(/[^\w-]/g, ''), draw = useRef(null);
  const [art, setArt] = useState(null);
  draw.current = () => {
    const el = box.current, b = el?.getBoundingClientRect();
    if (!b?.width) return;
    const at = {};
    for (const node of el.querySelectorAll('[data-n]')) {
      const r = node.getBoundingClientRect();
      at[node.dataset.n] = { l: r.left - b.left, t: r.top - b.top, r: r.right - b.left, b: r.bottom - b.top,
        x: (r.left + r.right) / 2 - b.left, y: (r.top + r.bottom) / 2 - b.top };
    }
    const paths = [];
    for (const [from, to, cls = '', text = ''] of edges) {
      const A = at[from], B = at[to];
      if (!A || !B) continue;
      let d, lx = null, ly = null;
      if (cls.includes('loop')) {
        const y = Math.max(A.b, B.b) + 16;
        d = `M${A.x} ${A.b}V${y}H${B.x}V${B.b + 2}`; lx = (A.x + B.x) / 2; ly = y + 14;
      } else if (!cls.includes('down') && B.l >= A.r - 2) {
        const mx = Math.round((A.r + B.l) / 2);
        d = Math.abs(A.y - B.y) < 3 ? `M${A.r} ${A.y}H${B.l - 2}` : `M${A.r} ${A.y}H${mx}V${B.y}H${B.l - 2}`;
      } else if (cls.includes('down') || B.t >= A.b - 2) {
        const my = Math.round((A.b + B.t) / 2);
        d = Math.abs(A.x - B.x) < 3 ? `M${A.x} ${A.b}V${B.t - 2}` : `M${A.x} ${A.b}V${my}H${B.x}V${B.t - 2}`;
      } else {
        const y = Math.min(A.t, B.t) - 12;
        d = `M${A.x} ${A.t}V${y}H${B.x}V${B.t - 2}`;
      }
      paths.push([d, cls, lx, ly, text]);
    }
    // The arrow layer matches the box, never its own previous size, so it shrinks with the window.
    const next = { w: Math.ceil(b.width), h: Math.ceil(b.height), paths };
    setArt(previous => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
  };
  useLayoutEffect(() => draw.current());
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => draw.current());
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={box} role="group" aria-label={label} className={mergeClasses(s.dag, className)}>
    {art && <svg className={s.dagEdges} width={art.w} height={art.h} aria-hidden="true" focusable="false">
      <defs><marker id={marker} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse"
        orient="auto-start-reverse"><path data-mk="" d="M0 0L10 5L0 10z" /></marker></defs>
      {art.paths.map(([d, cls, lx, ly, text]) => <React.Fragment key={d}>
        <path d={d} data-e={cls} markerEnd={`url(#${marker})`} markerStart={cls.includes('both') ? `url(#${marker})` : undefined} />
        {text && lx !== null && <text x={Math.round(lx)} y={Math.round(ly)} textAnchor="middle">{text}</text>}</React.Fragment>)}
    </svg>}
    {children}
  </div>;
}
function Column({ heading, extra, children }) {
  const s = useCanvasStyles();
  return <div className={s.dagCol}><p className={s.dagHead}><span>{heading}</span>{extra}</p>{children}</div>;
}

export const TASK_WORD = { todo: 'Open', 'in-progress': 'In progress', blocked: 'Blocked', done: 'Done' };
const TASK_K = { todo: 'up', 'in-progress': 'cur', blocked: 'blk', done: 'done' };
export const taskCounts = tasks => ({ total: tasks.length, done: tasks.filter(t => t.state === 'done').length,
  inProgress: tasks.filter(t => t.state === 'in-progress').length, blocked: tasks.filter(t => t.state === 'blocked').length,
  open: tasks.filter(t => t.state === 'todo').length });
/** Tasks grouped by recorded phase heading, in file order; none recorded is one flat group. */
export function phaseGroups(tasks) {
  const groups = new Map();
  for (const task of tasks) {
    const heading = task.phase?.heading || 'Tasks';
    if (!groups.has(heading)) groups.set(heading, []);
    groups.get(heading).push(task);
  }
  return [...groups];
}
/**
 * Task Flow: recorded phases as columns (one flat column when phases are not
 * exposed), tasks as nodes, arrows from recorded `deps`. The status filter
 * removes nodes; an arrow shows only when both ends are shown.
 */
export function TaskFlowDiagram({ tasks, filter, selected, onSelect, title }) {
  const s = useCanvasStyles();
  const shown = tasks.filter(task => filter === 'all' || task.state === filter);
  const keys = new Set(shown.map(task => task.taskKey)), state = new Map(tasks.map(task => [task.taskKey, task.state]));
  const columns = phaseGroups(tasks);
  const edges = shown.flatMap(task => (task.deps || []).filter(key => keys.has(key))
    .map(key => [key, task.taskKey, state.get(key) === 'done' ? 'done' : '']));
  const after = task => (task.deps?.length ? `after ${task.deps.map(shortKey).join(', ')}` : 'no dependencies');
  return <figure className={s.figure} aria-label={`Task flow for ${title}`}>
    <Dag label={`Task flow: ${plural(shown.length, 'task')}${filter === 'all' ? '' : `, ${TASK_WORD[filter]} only`}`} edges={edges} className={s.dagCols}>
      {columns.map(([heading, list], i) => list.some(task => keys.has(task.taskKey)) && <Column key={i} heading={heading}
        extra={<SegmentedProgressBar c={taskCounts(list)} w={80} />}>
        {list.filter(task => keys.has(task.taskKey)).map(task => <DagNode key={task.taskKey} id={task.taskKey} k={TASK_K[task.state]}
          label={`${shortKey(task.taskKey)} · ${TASK_WORD[task.state]}`} selected={selected === task.taskKey}
          sub={`${task.title.length > 72 ? `${task.title.slice(0, 70)}…` : task.title} · ${after(task)}${task.parallel ? ' · [P]' : ''}`}
          name={`${shortKey(task.taskKey)}, ${TASK_WORD[task.state]}, ${after(task)}${task.parallel ? ', can run in parallel' : ''}: ${task.title}. Show task detail.`}
          onClick={() => onSelect(task.taskKey)} />)}
      </Column>)}
    </Dag>
    <ProgressKey />
  </figure>;
}

const STAGE_K = { Completed: 'done', Closed: 'res', 'In progress': 'cur', Blocked: 'blk' };
/**
 * Shared-outcome / Ship prerequisite graph from declared `depends-on:` links
 * only. With a focus row: its prerequisites, the row, and the work that
 * Follows it. Otherwise one whole workstream in prerequisite-first levels.
 */
export function PrerequisiteGraph({ rows, links, focus, onOpen, label }) {
  const s = useCanvasStyles();
  let columns;
  if (focus) {
    columns = [['Prerequisites', links.prereqs(focus)], ['This work item', [focus]], ['Follows', links.dependents(focus)]];
  } else {
    const level = new Map(), of = (row, trail = []) => {
      if (!level.has(row)) {
        const before = links.prereqs(row).filter(other => rows.includes(other) && !trail.includes(other));
        level.set(row, before.length ? 1 + Math.max(...before.map(other => of(other, [...trail, row]))) : 0);
      }
      return level.get(row);
    };
    const max = Math.max(...rows.map(row => of(row)));
    columns = Array.from({ length: max + 1 }, (_, i) => [i === 0 ? 'Prerequisites' : i === max ? 'Follows' : 'Then',
      rows.filter(row => of(row) === i).sort((a, b) => a.ideaPath.localeCompare(b.ideaPath))]);
  }
  const shown = columns.flatMap(([, list]) => list);
  const edges = shown.flatMap(row => links.prereqs(row).filter(other => shown.includes(other))
    .map(other => [other.ideaPath, row.ideaPath, other.stage === 'Completed' ? 'done' : '']));
  const sub = row => `${row.stage || 'Stage unavailable'}${row.counts?.total ? ` · ${row.counts.done}/${row.counts.total}` : ''}`;
  const after = row => links.prereqs(row).map(other => other.number).join(' and ');
  return <figure className={s.figure} aria-label={label}>
    <Dag label={`${label}: prerequisites first, then the work that follows`} edges={edges} className={s.dagCols}>
      {columns.map(([heading, list], i) => list.length > 0 && <Column key={i} heading={heading}>
        {list.map(row => <DagNode key={row.ideaPath} id={row.ideaPath} k={STAGE_K[row.stage] || 'up'} label={`${row.number} ${row.title}`}
          sub={sub(row)} onClick={row === focus ? undefined : () => onOpen(row)}
          name={`${row.number} ${row.title}, ${sub(row)}${after(row) ? `, after ${after(row)}` : ''}. Open work item.`} />)}
      </Column>)}
    </Dag>
    <figcaption className={s.eyebrow}>Arrows mean “is a prerequisite of”: declared <code>depends-on:</code> links, not parentage.</figcaption>
  </figure>;
}

const DESIGN_STEPS = [['ex', 'Exploring', 'Mock loop, no gate'], ['pr', 'Proposed', 'Direction settled; approval needed'],
  ['rv', 'Review & revision', 'Annotate in Review, then revise'], ['ap', 'Approved', 'Exact revision approved']];
/** The design process loop, with its one recorded status marked. */
export function ProcessLoopDiagram({ status }) {
  const s = useCanvasStyles();
  const at = ['exploring', 'proposed'].indexOf(status), ok = status === 'approved';
  const k = i => (ok || i < at ? 'done' : i === at ? (at ? 'gate' : 'cur') : 'up');
  return <figure className={s.figure} aria-label="Design loop">
    <Dag label={`Design loop; recorded status: ${status}`} className={s.dagFlow} edges={[['ex', 'pr', at > 0 || ok ? 'done' : ''],
      ['pr', 'rv', ok ? 'done' : ''], ['rv', 'ap', ok ? 'done' : ''], ['rv', 'pr', 'loop', 'revise'], ['ap', 'pr', 'loop warn', 'design-gap reopens']]}>
      {DESIGN_STEPS.map(([id, word, sub], i) => <DagNode key={id} id={id} k={k(i)} label={word} sub={sub} />)}
    </Dag>
    <figcaption className={s.eyebrow}>A later <code>design-gap</code> blocker returns the design to Proposed until the revision is approved.</figcaption>
    <TextVersion lines={DESIGN_STEPS.map(([, word, sub], i) => `${word}: ${sub} (${GLYPH_WORD[k(i)].toLowerCase()})`)} />
  </figure>;
}

const tierWord = tier => `${tier[0].toUpperCase()}${tier.slice(1)} specialists`;
/**
 * Team Coordination Map: you, Dude as coordinator, and the installed
 * specialists grouped by tier. It shows installed roles only, never who is
 * working on what. Selecting a node opens that specialist.
 */
export function TeamCoordinationMap({ items, onPick }) {
  const s = useCanvasStyles();
  const name = item => (item.declaredName?.state === 'read' ? item.declaredName.value : item.name);
  const dude = items.find(item => item.name === 'dude');
  const bands = [...new Set(items.filter(item => item !== dude).map(item => item.tier || 'other'))]
    .map(tier => [tier, items.filter(item => item !== dude && (item.tier || 'other') === tier)]);
  const node = (item, k, sub) => <DagNode key={item.key} id={item.key} k={k} label={name(item)} sub={sub}
    icon={k ? undefined : <Person20Regular />} onClick={() => onPick(item)} name={`${name(item)}, ${sub || tierWord(item.tier || 'other')}. Open specialist.`} />;
  return <details className={s.disclosure} open>
    <summary>Team coordination map</summary>
    <figure className={s.figure} aria-label="Team coordination map">
      <Dag label="Team coordination map" edges={[...(dude ? [['you', dude.key, 'strong both']] : []),
        ...(dude ? bands.map(([tier]) => [dude.key, `band:${tier}`, 'down']) : [])]}>
        <div className={s.teamTop}><DagNode id="you" k="up" label="You" sub="Ask in chat or act in Canvas" icon={<Person20Regular />} />
          {dude && node(dude, 'cur', 'Coordinator')}</div>
        <div className={s.teamBands}>{bands.map(([tier, list]) => <div key={tier} data-n={`band:${tier}`} role="group"
          aria-label={tierWord(tier)} className={s.band}><p>{tierWord(tier)}</p>
          {list.map(item => node(item, '', ''))}</div>)}</div>
      </Dag>
      <figcaption className={s.eyebrow}>Installed roles in <code>.github/agents</code>, which Dude dispatches; never live assignment.</figcaption>
    </figure>
  </details>;
}
