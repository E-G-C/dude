import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { User } from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { cn } from './lib/utils.js';
import { Expand } from './markdown.jsx';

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
  // One layer of the stack above, a bit higher, because the flat one looks like the sign for code.
  feature: ['M8 4 13.75 8 8 12 2.25 8z'],
};
export function Ico({ n, 'data-icon': dataIcon }) {
  const [d, f] = ICONS[n];
  return <svg className="dude-ico" data-icon={dataIcon} viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d={d} />{f && <path d={f} data-f="" />}</svg>;
}

/** A state as an icon and a word, never colour alone. */
export function Pill({ n, word }) {
  return <span className="dude-stage-pill" data-stage={n}><Ico n={n} />{word}</span>;
}
const STAGE_ICON = { Captured: 'captured', Defined: 'defined', 'In progress': 'progress', Blocked: 'blocked', Completed: 'done', Closed: 'closed' };
/** The shared 067 stage; null is unavailable. */
export const StagePill = ({ stage }) => <Pill n={STAGE_ICON[stage] || 'warn'} word={stage || 'Stage unavailable'} />;
/** 107: what an item is, in the style of its stage: one layer is a feature, and a stack of layers is an Epic. */
export const kindIcon = epic => (epic ? 'epic' : 'feature'), kindName = epic => (epic ? 'Epic' : 'Feature');
export const KindPill = ({ epic }) => <span className="dude-stage-pill dude-kind"><Ico n={kindIcon(epic)} /><span>{kindName(epic)}</span></span>;
/** A group of pressed-state buttons choosing one value: [key, word, icon, count]. */
export function Segmented({ label, value, options, onChange }) {
  return <div role="group" aria-label={label} className="dude-seg">{options.map(([key, word, icon, count]) => <Button key={key} size="sm"
    variant="ghost" aria-pressed={value === key}
    className={cn('min-h-6 px-2.5 py-0.5', value === key && 'bg-selected text-foreground font-semibold')}
    onClick={() => onChange(key)}>{icon}{word}{count !== undefined
      && <span className="dude-count">{count}</span>}</Button>)}</div>;
}
/** Quiet recorded classification beside a title (FR-011): plain words, or nothing at all. */
export function Words({ row }) {
  return row.words?.length ? <span className="dude-words" data-work-intent={row.intent || undefined}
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
  return <svg className="dude-glyph" data-k={k} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {GLYPHS[k].map(([d, m]) => <path key={d} d={d} data-m={m} />)}</svg>;
}

/** The two hatches, defined once per page so every bar shares them. */
export function DiagramDefs() {
  return <svg className="dude-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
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
  return c?.total ? <span className="dude-prog"><svg className="dude-pbar" width={w} height="6" viewBox={`0 0 ${w} 6`} aria-hidden="true">
    <Segments c={c} w={w} /></svg>{progressText(c)}</span> : null;
}
/** The key to the four segment styles. */
function ProgressKey() {
  return <p className="dude-legend" aria-label="Progress bar key">{[['done', 'Done'], ['inProgress', 'In progress'], ['blocked', 'Blocked'],
    ['open', 'Open']].map(([key, word]) => <span key={key}><svg className="dude-pbar" width="14" height="8" viewBox="0 0 14 8" aria-hidden="true">
    <Segments c={{ total: 1, [key]: 1 }} w={14} h={8} /></svg>{word}</span>)}</p>;
}

/** One read-only board column: a heading with its count, then its cards (or None). */
export function BoardColumn({ title, icon, items }) {
  return <section className="dude-kanban-col" aria-label={`${title}, ${items.length}`}><h3>{icon}{title}<span className="dude-pill">{items.length}</span></h3>
    <ul>{items.length ? items : <li className="dude-quiet">None</li>}</ul></section>;
}
/** A recorded date as the reader's local date and time; text that is not a date stays as written. */
export const When = ({ at }) => <time dateTime={at}>{Number.isNaN(Date.parse(at)) ? at
  : new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: at.length > 10 ? 'short' : undefined })}</time>;

/** A collapsed list that says in words what a diagram draws. */
function TextVersion({ lines }) {
  return <details className="dude-disclosure"><summary>Text version</summary><ul>{lines.map((line, i) => <li key={i}>{line}</li>)}</ul></details>;
}

/**
 * Lifecycle Timeline: one clickable step per milestone, at most one active
 * (current, waiting on you, or blocked). Each step opens its matching view.
 */
export function LifecycleTimeline({ title, steps, onPick, caption }) {
  const id = useId();
  return <figure className="dude-timeline" aria-labelledby={id}>
    <ol aria-label={`Lifecycle of ${title}`}>{steps.map((step, i) => <li key={step.id} data-k={step.k} data-next={steps[i + 1]?.k}>
      <button type="button" aria-current={['cur', 'gate', 'blk'].includes(step.k) ? 'step' : undefined}
        aria-label={`${step.label}, ${GLYPH_WORD[step.k]}${step.sub ? `, ${step.sub}` : ''}. Open the ${step.tabLabel} view.`}
        onClick={() => onPick(step.tab)}><Glyph k={step.k} /><span><b>{step.label}</b>{step.sub && <span>{step.sub}</span>}</span></button>
    </li>)}</ol>
    <figcaption id={id}>Lifecycle · select a step to open its view · {caption}</figcaption>
  </figure>;
}

/**
 * 113: where something stands, on the card of Dude's next step: the timeline's list without its buttons.
 * The active step has a `word`, such as "Now". A screen reader hears the state of the others.
 */
export function Track({ label, steps }) {
  return <ol className="dude-track" aria-label={label}>{steps.map(({ k, label: text, word }, i) => <li key={i} data-k={k} data-next={steps[i + 1]?.k}
    aria-current={word ? 'step' : undefined}>
    <Glyph k={k} /><div>{text}{word ? <span>{word}</span> : <span className="dude-visually-hidden">, {GLYPH_WORD[k]}</span>}</div>
  </li>)}</ol>;
}

/** A diagram node: HTML, so text reflows and keeps contrast; arrows are drawn between nodes. */
export function DagNode({ id, k, label, sub, name, spoken, onClick, selected, icon }) {
  const Tag = onClick ? 'button' : 'div';
  return <Tag type={onClick ? 'button' : undefined} data-n={id} data-k={k} className="dude-dag-node" onClick={onClick}
    aria-label={onClick ? name : undefined} aria-current={selected ? 'true' : undefined}>
    {icon || <Glyph k={k} />}<span className="dude-dag-label">{label}</span>{sub && <span className="dude-dag-sub">{sub}</span>}
    {spoken && <span className="dude-visually-hidden">{spoken}</span>}</Tag>;
}
/**
 * A directed diagram: HTML nodes laid out by CSS, and one SVG of arrows
 * measured from them after layout and again whenever the box resizes. Each
 * edge is [from, to, classes, label]; `loop` runs under, `down` leaves the bottom, and
 * `fork0`, `fork1`, and so on run on the left of a column of boxes, `join0` and so on on its right (`EpicFlow`).
 * Its corner button draws the same in the whole window, `down` from top to bottom.
 */
export function Dag({ label, edges, className, down, children }) {
  const box = useRef(null), marker = useId().replace(/[^\w-]/g, ''), draw = useRef(null);
  const [art, setArt] = useState(null), [problem, setProblem] = useState(null);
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
      const beside = /(fork|join)(\d+)/.exec(cls), far = beside && 14 + 8 * beside[2];
      if (beside) d = beside[1] === 'fork' ? `M${A.l} ${A.b - 9}H${A.l - far}V${B.t + 15}H${B.l - 2}` : `M${A.r} ${A.b - 9}H${A.r + far}V${B.t + 15}H${B.r + 2}`;
      else if (cls.includes('loop')) {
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
  return <>
    <Expand draw={([{ render }, viewer]) => viewer.drawPage(render, box.current, edges, down)} onProblem={setProblem} />
    {problem && <p className="dude-mermaid-error">{problem}</p>}
    <div ref={box} role="group" aria-label={label} className={cn('dude-dag', className)}>
      {art && <svg className="dude-dag-edges" width={art.w} height={art.h} aria-hidden="true" focusable="false">
        <defs><marker id={marker} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse"
          orient="auto-start-reverse"><path data-mk="" d="M0 0L10 5L0 10z" /></marker></defs>
        {art.paths.map(([d, cls, lx, ly, text]) => <React.Fragment key={d}>
          <path d={d} data-e={cls} markerEnd={`url(#${marker})`} markerStart={cls.includes('both') ? `url(#${marker})` : undefined} />
          {text && lx !== null && <text x={Math.round(lx)} y={Math.round(ly)} textAnchor="middle">{text}</text>}</React.Fragment>)}
      </svg>}
      {children}
    </div>
  </>;
}
function Column({ heading, extra, children }) {
  return <div className="dude-dag-col"><p className="dude-dag-head"><span>{heading}</span>{extra}</p>{children}</div>;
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
  const shown = tasks.filter(task => filter === 'all' || task.state === filter);
  const keys = new Set(shown.map(task => task.taskKey)), state = new Map(tasks.map(task => [task.taskKey, task.state]));
  const columns = phaseGroups(tasks);
  const edges = shown.flatMap(task => (task.deps || []).filter(key => keys.has(key))
    .map(key => [key, task.taskKey, state.get(key) === 'done' ? 'done' : '']));
  const after = task => (task.deps?.length ? `after ${task.deps.map(shortKey).join(', ')}` : 'no dependencies');
  return <figure className="dude-figure" aria-label={`Task flow for ${title}`}>
    <Dag label={`Task flow: ${plural(shown.length, 'task')}${filter === 'all' ? '' : `, ${TASK_WORD[filter]} only`}`} edges={edges} className="dude-dag-cols" down>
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

export const STAGE_K = { Completed: 'done', Closed: 'res', 'In progress': 'cur', Blocked: 'blk' };
/** One work item as a box: its state, its words, its name for a screen reader, and the IDs of its declared prerequisites. */
export function workBox(row, links) {
  const before = links.prereqs(row), label = `${row.number} ${row.title}`,
    sub = `${row.stage || 'Stage unavailable'}${row.counts?.total ? ` · ${row.counts.done}/${row.counts.total}` : ''}`;
  return { id: row.ideaPath, k: STAGE_K[row.stage] || 'up', label, sub, after: before.map(other => other.ideaPath),
    name: `${label}, ${sub}${before.length ? `, after ${before.map(other => other.number).join(' and ')}` : ''}. Open work item.` };
}
export const ARROWS = <>Arrows mean “is a prerequisite of”: declared <code>depends-on:</code> links, not parentage.</>;
/**
 * The work around one row, from declared `depends-on:` links only: its
 * prerequisites, the row, and the work that Follows it.
 */
export function PrerequisiteGraph({ links, focus, onOpen, label }) {
  const columns = [['Prerequisites', links.prereqs(focus)], ['This work item', [focus]], ['Follows', links.dependents(focus)]];
  const shown = columns.flatMap(([, list]) => list);
  const edges = shown.flatMap(row => links.prereqs(row).filter(other => shown.includes(other))
    .map(other => [other.ideaPath, row.ideaPath, other.stage === 'Completed' ? 'done' : '']));
  return <figure className="dude-figure" aria-label={label}>
    <Dag label={`${label}: prerequisites first, then the work that follows`} edges={edges} className="dude-dag-cols">
      {columns.map(([heading, list], i) => list.length > 0 && <Column key={i} heading={heading}>
        {list.map(row => <DagNode key={row.ideaPath} {...workBox(row, links)} onClick={row === focus ? undefined : () => onOpen(row)} />)}
      </Column>)}
    </Dag>
    <figcaption className="dude-eyebrow">{ARROWS}</figcaption>
  </figure>;
}

/**
 * 107: how `EpicFlow` puts its boxes and arrows. The levels say what can start first and what comes then. An arrow is left out if a longer path
 * already shows the same. One to the box right below is short, and the others are lines beside the boxes: `forks` go from a box to all that wait for it,
 * and `joins` from all that a box waits for to that box.
 * @param {{ id: string, after: string[] }[]} boxes `after` has the IDs of what a box waits for
 */
export function arrangeFlow(boxes) {
  const box = new Map(boxes.map(item => [item.id, item])), above = new Map(), depth = new Map(), levels = [];
  /** Everything that a box waits for, also through others. Each box is looked at once, so many links stay quick. */
  const all = id => {
    if (above.has(id)) return above.get(id);
    const found = new Set();
    above.set(id, found);
    for (const one of box.get(id).after) { found.add(one); for (const other of all(one)) found.add(other); }
    return found;
  };
  const before = new Map(boxes.map(({ id, after }) => [id, after.filter(one => !after.some(other => all(other).has(one) && !all(one).has(other)))]));
  // The first value ends a loop. Canvas doesn't offer one, but links can change while someone plans.
  const next = new Map(boxes.map(({ id }) => [id, []])), level = id => { if (!depth.has(id)) { depth.set(id, 0); depth.set(id, Math.max(-1, ...before.get(id).map(level)) + 1); } return depth.get(id); };
  for (const { id } of boxes) { (levels[id === 'epic' ? levels.length : level(id)] ??= []).push(id); for (const one of before.get(id)) next.get(one).push(id); }
  const lines = () => {
    const order = levels.flat(), at = new Map(order.map((id, i) => [id, i])), forks = [], joins = [], short = [];
    for (const id of order) {
      const to = next.get(id), from = before.get(id).filter(one => next.get(one).length === 1), first = Math.min(...from.map(one => at.get(one)));
      if (to.length > 1) forks.push({ from: at.get(id), to: Math.max(...to.map(other => at.get(other))), pairs: to.map(other => [id, other]) });
      if (from.length === 1 && first === at.get(id) - 1) short.push([from[0], id]);
      else if (from.length) (before.get(id).length > 1 ? joins : forks).push({ from: first, to: at.get(id), pairs: from.map(one => [one, id]) });
    }
    return { forks, joins, short, length: [...forks, ...joins].reduce((sum, line) => sum + line.to - line.from, 0) };
  };
  // At first, the boxes of a level stand in the order of the rows. They change places as long as that makes the lines shorter.
  for (let best = lines().length, better = true; better;) {
    better = false;
    // A loop can leave a level without a box.
    for (const list of levels.filter(Boolean)) for (let i = 1; i < list.length; i += 1) {
      [list[i - 1], list[i]] = [list[i], list[i - 1]];
      const { length } = lines();
      if (length < best) { best = length; better = true; } else [list[i - 1], list[i]] = [list[i], list[i - 1]];
    }
  }
  return { levels, ...lines() };
}
/**
 * 107: the features of an Epic from top to bottom, one box per line, with the Epic last. Lines run beside the boxes, so that none crosses one: on the
 * left, they fork, and on the right, they join. Other work that a feature waits for has a box, too, without an arrow to the Epic. The sign on the left
 * of a box says whether it's a feature or an Epic, and its stage is on the second line.
 * @param {{ epic: string, tests: boolean, boxes: { id: string, k: string, label: string, sub: any, epic: boolean, other: boolean, after: string[] }[] }} props
 * `tests` says that there are test scenarios. In `boxes`, `epic` marks another Epic and `other` what doesn't belong to this one.
 */
export function EpicFlow({ epic, tests, boxes }) {
  const all = [...boxes, { id: 'epic', after: boxes.filter(({ other }) => !other).map(({ id }) => id) }], key = JSON.stringify(all.map(({ id, after }) => [id, after]));
  const { levels, forks, joins, short } = useMemo(() => arrangeFlow(all), [key]), box = new Map(boxes.map(item => [item.id, item])), word = id => (box.get(id).k === 'done' ? ' done' : '');
  const edges = short.map(([one, other]) => [one, other, `down${word(one)}`]);
  /** The lines on one side, the shortest closest to the boxes. Returns the space that they need. */
  const lay = (lines, side) => {
    const lanes = [];
    for (const { from, to, pairs } of [...lines].sort((a, b) => (a.to - a.from) - (b.to - b.from))) {
      let lane = 0;
      while (lanes[lane]?.some(other => from < other.to && other.from < to)) lane += 1;
      (lanes[lane] ??= []).push({ from, to });
      edges.push(...pairs.map(([one, other]) => [one, other, `${side}${lane}${word(one)}`]));
    }
    return lanes.length ? 10 + 8 * lanes.length : undefined;
  };
  const style = { paddingInlineStart: lay(forks, 'fork'), paddingInlineEnd: lay(joins, 'join') };
  return <Dag label={`${plural(boxes.filter(({ other }) => !other).length, 'feature')}, then the Epic`} edges={edges} className="dude-flow" down>
    <div className="dude-flow-lines" style={style}>
      {levels.map((list, i) => <div key={i} className="dude-flow-level">{list.map(id => {
        if (id === 'epic') return <DagNode key={id} id={id} k="up" icon={<Ico n="epic" />} label={epic || 'This Epic'} sub={epic ? `Epic${tests ? ', with test scenarios' : ''}` : tests ? 'With test scenarios' : undefined} />;
        const { k, label, sub, after, epic: other } = box.get(id);
        return <DagNode key={id} id={id} k={k} label={label} sub={sub} icon={<Ico n={kindIcon(other)} />}
          spoken={after.length ? `Waits for ${after.map(one => box.get(one).label).join(' and ')}.` : undefined} />;
      })}</div>)}
    </div>
  </Dag>;
}

const DESIGN_STEPS = [['ex', 'Exploring', 'Mock loop, no gate'], ['pr', 'Proposed', 'Direction settled'],
  ['rv', 'Review & revision', 'Annotate in Review, then revise'], ['ap', 'Approved', 'Exact revision approved']];
/** The design process loop, with its one recorded status marked. A mockup that is or was up for review is at the review, which asks for the approval. */
export function ProcessLoopDiagram({ status, mockup }) {
  const review = mockup === 'review', at = review || mockup === 'sent' ? 2 : ['exploring', 'proposed'].indexOf(status), ok = !review && status === 'approved';
  const k = i => (ok || i < at ? 'done' : i === at ? (review ? 'gate' : 'cur') : 'up');
  return <figure className="dude-figure" aria-label="Design loop">
    <Dag label={`Design loop; recorded status: ${status}`} className="dude-dag-flow" edges={[['ex', 'pr', at > 0 || ok ? 'done' : ''],
      ['pr', 'rv', at > 1 || ok ? 'done' : ''], ['rv', 'ap', ok ? 'done' : ''], ['rv', 'pr', 'loop', 'revise'], ['ap', 'pr', 'loop warn', 'design-gap reopens']]}>
      {DESIGN_STEPS.map(([id, word, sub], i) => <DagNode key={id} id={id} k={k(i)} label={word} sub={sub} />)}
    </Dag>
    <figcaption className="dude-eyebrow">A later <code>design-gap</code> blocker returns the design to Proposed until the revision is approved.</figcaption>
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
  const name = item => (item.declaredName?.state === 'read' ? item.declaredName.value : item.name);
  const dude = items.find(item => item.name === 'dude');
  const bands = [...new Set(items.filter(item => item !== dude).map(item => item.tier || 'other'))]
    .map(tier => [tier, items.filter(item => item !== dude && (item.tier || 'other') === tier)]);
  const node = (item, k, sub) => <DagNode key={item.key} id={item.key} k={k} label={name(item)} sub={sub}
    icon={k ? undefined : <User aria-hidden="true" />} onClick={() => onPick(item)} name={`${name(item)}, ${sub || tierWord(item.tier || 'other')}. Open specialist.`} />;
  return <details className="dude-disclosure" open>
    <summary>Team coordination map</summary>
    <figure className="dude-figure" aria-label="Team coordination map">
      <Dag down label="Team coordination map" edges={[...(dude ? [['you', dude.key, 'strong both']] : []),
        ...(dude ? bands.map(([tier]) => [dude.key, `band:${tier}`, 'down']) : [])]}>
        <div className="dude-team-top"><DagNode id="you" k="up" label="You" sub="Ask in chat or act in Canvas" icon={<User aria-hidden="true" />} />
          {dude && node(dude, 'cur', 'Coordinator')}</div>
        <div className="dude-team-bands">{bands.map(([tier, list]) => <div key={tier} data-n={`band:${tier}`} role="group"
          aria-label={tierWord(tier)} className="dude-band"><p>{tierWord(tier)}</p>
          {list.map(item => node(item, '', ''))}</div>)}</div>
      </Dag>
      <figcaption className="dude-eyebrow">Installed roles in <code>.github/agents</code>, which Dude dispatches; never live assignment.</figcaption>
    </figure>
  </details>;
}
