import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import { Badge } from './components/ui/badge.jsx';
import { Button } from './components/ui/button.jsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './components/ui/dialog.jsx';
import { Field, FieldDescription, FieldError, FieldLabel } from './components/ui/field.jsx';
import { Input } from './components/ui/input.jsx';
import { Popover, PopoverContent, PopoverTrigger } from './components/ui/popover.jsx';
import { Textarea } from './components/ui/textarea.jsx';
import { useAnnounce } from './components/ui/live-announcer.jsx';
import { countCharacters, MAX_TEXT, MAX_TITLE, slugOf } from '../../../skills/dude-engine/lib/epic-links.mjs';
import { cn } from './lib/utils.js';
import { EpicFlow, Ico, kindIcon, kindName, KindPill, StagePill, STAGE_K } from './diagrams.jsx';

/*
 * 107: plan an Epic in New work, and edit the links of an item on its page. All places share one search, whose list stays open while the
 * user picks several, and the chosen features are rows. Canvas only offers what works: no closed items, and no links that would make items
 * wait for each other.
 */
export const EMPTY_EPIC = Object.freeze({ name: '', goal: '', scenarios: '', features: [], attempt: null });
const FIRST = 'What has to be done first? Select all that apply.';

/** What the user types into a field for a name or a title. A tab from a table, for example, becomes a space, because Dude only takes plain text there. */
const oneLine = event => event.target.value.replace(/[\p{Cc}\u2028\u2029]/gu, ' ');
/** A chosen feature has a `key`: the path of an item, or this for a new title. `edits` has what the user changed in its `Waits for`. */
const keyOf = title => `new:${slugOf(title)}`, isNew = ({ key }) => key.startsWith('new:');
/** A new title that has become an item by now is that item, above all once Dude has saved it. */
function known(features, rows) {
  const paths = new Map(rows.map(row => [`new:${row.slug}`, row.ideaPath])), now = key => paths.get(key) ?? key;
  return features.map(item => ({ ...item, key: now(item.key), edits: Object.fromEntries(Object.entries(item.edits ?? {}).map(([key, on]) => [now(key), on])) }));
}
/** What Canvas shows of an item or a new title. `said` also names its kind, which has an icon beside `name`. */
const show = (row, title = 'Title unavailable') => {
  const { number = 'New', stage, epic = false, slug = slugOf(title) } = row ?? {}, name = row ? `${number} ${row.title}` : title;
  return { row, title: row?.title ?? title, number, stage, epic, slug, name, said: `${kindName(epic)} ${name}` };
};
/** All items, newest first. Several can have the same number. */
const itemsOf = rows => [...rows].sort((a, b) => b.number - a.number).map(row => ({ key: row.ideaPath, ...show(row) }));
const DONE = row => row.stage === 'Completed';

/**
 * What the features wait for: their recorded links, and what the user changed. `waits` has it for each feature, first what belongs to this Epic, and
 * `others` is what doesn't. A completed feature and another Epic keep their links. `behind` is everything that waits for an item, also through others.
 */
export function planOf(features, rows, links) {
  const byPath = new Map(rows.map(row => [row.ideaPath, row])), list = known(features, rows).map(feature => ({ ...feature, ...show(byPath.get(feature.key), feature.title) }));
  const at = new Map(list.map(item => [item.key, item])), recorded = key => (byPath.has(key) ? links.prereqs(byPath.get(key)).map(row => row.ideaPath) : []);
  const keeps = item => item.epic || item.stage === 'Completed';
  const waits = new Map(list.map(item => {
    const all = new Set(recorded(item.key));
    if (!keeps(item)) for (const [other, on] of Object.entries(item.edits)) { if (on) all.add(other); else all.delete(other); }
    return [item.key, [...list.map(other => other.key).filter(other => all.has(other)), ...[...all].filter(other => !at.has(other))]];
  }));
  const others = [...new Set(list.filter(item => !keeps(item)).flatMap(item => waits.get(item.key)))].filter(key => !at.has(key)).map(key => ({ key, ...show(byPath.get(key)) }));
  const back = new Map();
  for (const one of new Set([...byPath.keys(), ...at.keys()])) for (const other of waits.get(one) ?? recorded(one)) back.set(other, [...back.get(other) ?? [], one]);
  const behind = key => {
    const all = new Set([key]);
    for (const one of all) for (const other of back.get(one) ?? []) all.add(other);
    return all;
  };
  return { list, at, keeps, waits, others, recorded, behind, item: key => at.get(key) ?? show(byPath.get(key)) };
}

/** What's wrong with the Epic's name, or nothing. */
export function nameProblem({ name, features }, rows) {
  const text = name.trim(), slug = slugOf(text);
  if (!text) return '';
  if (countCharacters(text) > MAX_TITLE) return `This name has ${countCharacters(text)} characters. The limit is ${MAX_TITLE}.`;
  if (!slug) return 'A name needs a letter from A to Z or a digit.';
  const same = rows.find(row => row.slug === slug);
  return same ? `${same.number} already has this name.` : features.some(({ key }) => key === keyOf(text)) ? 'One of the new features already has this name.' : '';
}
export const textProblem = text => (countCharacters(text) > MAX_TEXT
  ? `This text has ${countCharacters(text).toLocaleString('en-US')} characters. The limit is ${MAX_TEXT.toLocaleString('en-US')}.` : '');

/** Canvas doesn't know the links of an item that the index doesn't have or couldn't read. Sending would remove them. */
export const UNREAD = 'Canvas can’t read all links right now. Nothing is sent until it can.';
export const isUnread = row => row?.reason === undefined || row.context.coverage?.state === 'unavailable';
/**
 * Why a plan can't be sent, or nothing. In the dialog, the list belongs to the item `self` instead of a new Epic. As in the script, only links from before
 * may lead to closed items, and only changed links are checked for a loop.
 */
export function planProblem({ list, at, others, waits, recorded, behind, item }, self) {
  if ([...list, ...others].some(one => !isNew(one) && isUnread(one.row))) return UNREAD;
  let closed, loop;
  for (const key of [self, ...at.keys()]) {
    const now = waits.get(key) ?? [...at.keys()], before = recorded(key), ticked = now.filter(other => !before.includes(other)), after = behind(key);
    closed ??= ticked.map(item).find(other => other.stage === 'Closed');
    if ((ticked.length || now.length < before.length) && now.some(other => after.has(other))) loop ??= item(key);
  }
  return closed ? `${closed.name} is closed. Remove it first.` : loop ? `${loop.name} would wait for itself. Change what it waits for.` : '';
}
const sent = item => (isNew(item) ? { title: item.title } : { ideaPath: item.key });
/** What Canvas sends for the features: the item or its new title, and what each one waits for that doesn't keep its links. */
export const featuresFor = plan => plan.list.map(item => ({ ...sent(item), ...(!plan.keeps(item) && { waitsFor: plan.waits.get(item.key).map(key => plan.item(key).slug) }) }));

/* ---------------------------------------------------------------- The list below a search field */

/** The box of an entry that can be chosen together with others, in the look of `Checkbox`. */
function Box({ on, off }) {
  return <span aria-hidden="true" className={cn('inline-flex size-4 shrink-0 items-center justify-center rounded-sm border', off ? 'border-dashed border-border-disabled bg-disabled-surface'
    : ['in-data-active:border-border-control-hover', on ? 'border-brand-emphasis bg-brand-emphasis text-primary-foreground' : 'border-input bg-raised'])}>{on && <Check className="size-3 stroke-[2.5]" />}</span>;
}
/**
 * Whether something fits what the user types: "102", "Epic 102", "Epic", or a part of its title. The same title in another spelling fits, too.
 * "Feature" alone only looks in the titles, because nearly everything is one.
 */
const finder = text => {
  const q = text.toLocaleLowerCase(), slug = slugOf(text);
  return item => !q || item.name.toLocaleLowerCase().includes(q) || ((item.epic || q.length > 8) && item.said.toLocaleLowerCase().startsWith(q)) || Boolean(slug && item.slug === slug);
};
/** Entries for a list: `on` if it's chosen, and a `note` why it can't be, because it would close a loop. */
const choices = (items, on, behind) => items.map(item => ({ ...item, on: on(item.key), note: !on(item.key) && behind?.has(item.key) ? 'waits for this one' : '' }));

/**
 * A search field and its list, the same in all places (FR-003, FR-006). Each entry has a box, so that everyone sees that several can be chosen.
 * `find` gives the entries for a text: `groups` as `[heading, entries]`, `add` for the last one, and `why` there is none. `onChoose` returns the key that is
 * active then, and what a screen reader says.
 */
function useEntries(label, find, onChoose) {
  const id = useId(), list = useRef(null), follow = useRef(false), { announce } = useAnnounce(), [query, setQuery] = useState(''), [active, setActive] = useState(null);
  const text = query.trim(), { groups, add, why } = find(text), shown = groups.filter(([, items]) => items.length), entries = [...shown.flatMap(([, items]) => items), ...(add ? [add] : [])];
  // Without a text, no entry is active until the user goes to one, so that Enter alone changes nothing.
  const marked = entries.findIndex(item => item.key === active), at = marked < 0 && text ? entries.findIndex(item => !item.note) : marked, current = entries[at];
  const go = key => { setActive(key); follow.current = true; };
  const choose = item => {
    if (!item || item.note) return;
    const [key, words] = onChoose(item, text);
    announce(words);
    setQuery('');
    go(key);
  };
  // The list scrolls along with the keys and after a pick, but never under the pointer.
  useLayoutEffect(() => {
    if (!list.current || !follow.current) return;
    follow.current = false;
    (list.current.querySelector('[data-active]') ?? list.current.querySelector('[role="option"]'))?.scrollIntoView({ block: 'nearest' });
  });
  const option = item => <div key={item.key} id={`${id}-${item.key}`} role="option" aria-selected={Boolean(item.on)} aria-disabled={item.note ? true : undefined} data-active={item === current || undefined}
    className={cn('dude-pick-option', item === add && 'dude-pick-add')} onMouseMove={() => setActive(item.key)} onClick={() => choose(item)}>
    {item === add ? <><Plus aria-hidden="true" /><span>Add “{text}” as a new feature</span></>
      : <><Box on={item.on} off={item.note} /><span className="dude-quiet">{item.number}</span><KindPill epic={item.epic} />
        <span>{item.title}{item.note && <span className="dude-pick-note">{item.note}</span>}</span>
        {item.stage !== undefined && <span className="dude-pick-stage"><StagePill stage={item.stage} /></span>}</>}
  </div>;
  return {
    go,
    field: { role: 'combobox', type: 'search', autoComplete: 'off', spellCheck: false, 'aria-autocomplete': 'list', value: query, onChange: event => { setQuery(oneLine(event)); go(null); } },
    /** For the field, too, as long as its list is open. */
    keys: { 'aria-controls': `${id}-list`, 'aria-activedescendant': current ? `${id}-${current.key}` : undefined, onKeyDown(event) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step && event.key !== 'Enter') return;
      event.preventDefault();
      if (!step) choose(current);
      else if (entries.length) go(entries[at < 0 && step < 0 ? entries.length - 1 : Math.max(0, Math.min(entries.length - 1, at + step))].key);
    } },
    list: <>
      <div ref={list} id={`${id}-list`} role="listbox" aria-label={label} aria-multiselectable="true">
        {shown.length > 0 && <div tabIndex={-1} className="dude-pick-list">
          {shown.map(([name, items], i) => <div key={name} role={name ? 'group' : 'presentation'} aria-labelledby={name ? `${id}-group${i}` : undefined}>
            {name && <p id={`${id}-group${i}`} role="presentation">{name}</p>}
            {items.map(option)}
          </div>)}
        </div>}
        {add && option(add)}
      </div>
      <p role="status" className="dude-pick-why">{!entries.length && why}</p>
    </>,
  };
}

/** Where a list opens: below its field or button if about five entries fit there, or else where there's more room. It stays there while the list changes. */
function useSide(anchor) {
  const [side, setSide] = useState('bottom');
  const choose = () => {
    const { top, bottom } = anchor.current.getBoundingClientRect(), room = window.innerHeight - bottom;
    setSide(room < 260 && top > room ? 'top' : 'bottom');
  };
  return [choose, { side, collisionAvoidance: { side: 'none', align: 'shift' }, sideOffset: 4 }];
}

/** The search for features and prerequisites (FR-003 to FR-005, FR-010, FR-011), with new titles. `self` is the item itself, and `behind` what waits for it. */
function FeatureSearch({ rows, chosen, onAdd, onRemove, self, behind, reserved = '', inputRef, ...input }) {
  const field = useRef(null), [open, setOpen] = useState(false), [chooseSide, side] = useSide(field), picked = key => chosen.some(item => item.key === key);
  const { go, field: search, keys, list } = useEntries('Features', text => {
    const slug = slugOf(text), fits = finder(text), found = choices(itemsOf(rows).filter(item => item.stage !== 'Closed' && item.row !== self && fits(item)), picked, behind);
    const same = text && (rows.find(row => row.number === text || row.slug === slug || row.title.toLocaleLowerCase() === text.toLocaleLowerCase()) ?? chosen.find(item => item.key === keyOf(text)));
    return {
      groups: [['Open', [...choices(chosen.filter(item => !item.row && fits(item)).reverse(), picked), ...found.filter(item => !DONE(item))]], ['Completed', found.filter(DONE)]],
      add: text && !same && slug && slug !== reserved && countCharacters(text) <= MAX_TITLE ? { key: 'add' } : null,
      why: !text ? 'Nothing to choose from yet. Type a title to add a new feature.'
        : same?.stage === 'Closed' ? `${same.number} ${same.title} is closed, so it can’t be added.`
          : (self && same === self) || (slug && slug === reserved) ? (self ? 'This is the item itself.' : 'The Epic itself has this name.')
            : !slug ? 'A new title needs a letter from A to Z or a digit.' : `A title can have up to ${MAX_TITLE} characters. This one has ${countCharacters(text)}.`,
    };
  }, ({ key: chose, name }, text) => {
    const isAdd = chose === 'add', key = isAdd ? keyOf(text) : chose, off = picked(key);
    if (off) onRemove(key); else onAdd(isAdd ? { key, title: text } : { key });
    return [key, `${off ? 'Removed' : 'Added'} ${name ?? text}.`];
  });
  const turn = next => { if (next && !open) chooseSide(); setOpen(next); if (!next) go(null); };
  return <div ref={field} className="dude-pick-field">
    <Search aria-hidden="true" />
    <ChevronDown aria-hidden="true" />
    <Input ref={inputRef} {...search} {...(open && keys)} className="ps-8 pe-8" aria-expanded={open} placeholder="Find a feature, or type a new title" {...input}
      onClick={() => turn(true)} onBlur={() => turn(false)} onChange={event => { search.onChange(event); turn(true); }}
      onKeyDown={event => {
        if (open) keys.onKeyDown(event); else if (['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) { event.preventDefault(); turn(true); }
        // Only the list closes, not the dialog around it.
        if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); turn(false); }
        // The list has to be gone before the focus moves on, or it takes the focus with it.
        if (event.key === 'Tab') turn(false);
      }} />
    <Popover open={open} onOpenChange={(next, { event }) => { if (next || !field.current?.contains(event?.target)) turn(next); }}>
      <PopoverContent {...side} anchor={field} initialFocus={false} finalFocus={false} role="presentation" className="dude-pick" onMouseDown={event => event.preventDefault()}>
        {list}
      </PopoverContent>
    </Popover>
  </div>;
}

/* ---------------------------------------------------------------- Waits for */

/** `Waits for`, with everything it waits for on the button, so that nobody has to open it to know (FR-006). Once the plan is sent, it's only the text. */
function WaitsFor({ item, plan, rows, locked, onEdit }) {
  const button = useRef(null), field = useRef(null), [open, setOpen] = useState(false), [chooseSide, side] = useSide(button), first = plan.waits.get(item.key).map(key => ({ key, ...plan.item(key) }));
  const many = first.length > 1 ? `${first.length} items: ` : '', said = `${item.name} waits for ${many}${first.map(other => other.said).join(', ') || 'nothing'}`;
  const text = <span aria-hidden={locked || undefined} className={first.length ? undefined : 'dude-quiet'}><span className="dude-quiet">Waits for</span> {many}{first.map(({ key, epic, name }, i) => <React.Fragment key={key}>
    {i > 0 && ', '}<Ico n={kindIcon(epic)} /> {name}</React.Fragment>)}{!first.length && 'nothing'}</span>;
  if (locked) return <span className="dude-pick-text">{text}<span className="dude-visually-hidden">{said}</span></span>;
  // The field is always next to the button, above it, too. So it stays in place while the list changes.
  return <Popover open={open} onOpenChange={next => { if (next) chooseSide(); setOpen(next); }}>
    <PopoverTrigger ref={button} render={<Button size="sm" className="dude-pick-waits" aria-label={said} />}>
      {text}
      <ChevronDown data-icon="inline-end" aria-hidden="true" />
    </PopoverTrigger>
    <PopoverContent {...side} initialFocus={field} aria-label={`What ${item.name} waits for`} className="dude-pick dude-pick-first"
      onKeyDown={event => { if (event.key === 'Tab' && event.shiftKey) { event.preventDefault(); setOpen(false); } }}>
      <WaitsList {...{ item, plan, rows, onEdit, field }} />
    </PopoverContent>
  </Popover>;
}
/** The features of this Epic, and other work as soon as the user types. What this one already waits for is always there. */
function WaitsList({ item, plan, rows, onEdit, field }) {
  const id = useId(), root = useRef(null), waits = plan.waits.get(item.key), behind = plan.behind(item.key), on = key => waits.includes(key);
  // A long list opens where the first ticked entry is.
  useLayoutEffect(() => {
    const box = root.current.querySelector('.dude-pick-list'), first = box?.querySelector('[aria-selected="true"]');
    if (first && first.offsetTop + first.offsetHeight > box.clientHeight) box.scrollTop = first.offsetTop - box.clientHeight / 3;
  }, []);
  const { field: search, keys, list } = useEntries(FIRST, text => {
    const fits = finder(text), closed = text && rows.find(row => row.stage === 'Closed' && (row.number === text || row.slug === slugOf(text)));
    const offer = items => choices(items.filter(other => (on(other.key) || other.stage !== 'Closed') && fits(other)), on, behind);
    const others = offer(itemsOf(rows).filter(other => !plan.at.has(other.key) && (text || on(other.key))));
    return {
      groups: [[others.length ? 'This Epic' : '', offer(plan.list.filter(other => other.key !== item.key))], ['Other work', [...others.filter(other => !DONE(other)), ...others.filter(DONE)]]],
      why: closed ? `${closed.number} ${closed.title} is closed, so nothing can wait for it.` : !text ? 'No other features in this Epic yet. Type to find other work.'
        : fits(item) ? 'This is the feature itself.' : 'Nothing found. New features are added under Features.',
    };
  }, other => {
    onEdit(item.key, other.key, !other.on);
    return [other.key, `${item.name} ${other.on ? 'no longer waits' : 'waits'} for ${other.name}.`];
  });
  return <>
    <p id={`${id}-first`} className="dude-pick-ask">{FIRST}</p>
    <div className="dude-pick-field">
      <Search aria-hidden="true" />
      <Input ref={field} {...search} {...keys} className="ps-8" aria-expanded="true" aria-label="Find other work or an Epic" aria-describedby={`${id}-first`} placeholder="Find other work or an Epic" />
    </div>
    {/* The focus stays in the field, so that keys work after a click, too. */}
    <div ref={root} className="dude-pick-rest" onMouseDown={event => event.preventDefault()}>{list}</div>
  </>;
}

/* ---------------------------------------------------------------- The rows */

/** From about this height on, the rows scroll by themselves. */
const MOST = 392;
/**
 * The chosen features (FR-005), one line each, in a box that scrolls from about six rows on. With a `plan`, unfinished ones have `Waits for` on a second
 * line. Another Epic has none, because its list holds its own features.
 */
function FeatureRows({ list, plan, rows, locked, onRemove, onEdit, label, from, search }) {
  const root = useRef(null), focus = useRef(null), length = useRef(list.length);
  // The box ends in the middle of a row, so that everyone sees that there's more.
  const cut = () => {
    const box = root.current, items = [...box?.children ?? []], last = items.at(-1);
    if (!last) return;
    const row = last.offsetTop + last.offsetHeight > MOST && items.findLast(item => item.offsetTop + item.offsetHeight / 2 <= MOST);
    box.style.maxHeight = row ? `${Math.round(row.offsetTop + row.offsetHeight / 2) + 2}px` : '';
    // Without a button in it, the keyboard couldn't scroll it.
    if (row && locked) box.tabIndex = 0; else box.removeAttribute('tabindex');
  };
  useLayoutEffect(cut);
  useEffect(() => {
    if (!root.current) return undefined;
    const observer = new ResizeObserver(() => requestAnimationFrame(cut));
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [!list.length]);
  useLayoutEffect(() => {
    // A new row is at the end. Only the box scrolls there, and the page stays where it is.
    if (list.length > length.current && root.current) root.current.scrollTop = root.current.scrollHeight;
    length.current = list.length;
    // The focus stays in the list after a removal: on the next row, or else on the one before.
    if (focus.current === null) return;
    const buttons = root.current?.querySelectorAll('[data-remove]') ?? [];
    (buttons[Math.min(focus.current, buttons.length - 1)] ?? search.current)?.focus();
    focus.current = null;
  }, [list.length]);
  return list.length > 0 && <ul ref={root} className="dude-pick-rows dude-pick-scroll" aria-label={label}>
    {list.map((item, i) => {
      const second = plan && item.stage !== 'Completed';
      return <li key={item.key} data-waits={second || undefined}>
        <span className="dude-num">{item.number}</span>
        <KindPill epic={item.epic} />
        <span className="dude-pick-title">{item.title}</span>
        <span className="dude-pick-meta">
          {item.row && <span className="dude-pick-stage"><StagePill stage={item.stage} /></span>}
          {second && (item.epic ? <span className="dude-pick-stage">Waits for its own features</span> : <WaitsFor {...{ item, plan, rows, locked, onEdit }} />)}
        </span>
        {!locked && <span className="dude-pick-remove"><Button variant="ghost" size="icon-sm" data-remove="" aria-label={`Remove ${item.name}`} title={`Remove from ${from}`}
          onClick={() => { focus.current = i; onRemove(item.key); }}><X aria-hidden="true" /></Button></span>}
      </li>;
    })}
  </ul>;
}

/* ---------------------------------------------------------------- Plan an Epic */

export const ORDER_TITLE = 'Order of the features';
/** The order of the features, in the pane beside New work or, `boxed`, below the rows. */
export function EpicOrder({ epic, rows, links, boxed }) {
  const plan = planOf(epic.features, rows, links), all = [...plan.list, ...plan.others], shown = new Set(all.map(item => item.key));
  if (!plan.list.length) return <p className="dude-eyebrow">Once you add features, you see here what can start first and what comes next.</p>;
  const box = ({ key, row, name, stage, epic: other }) => {
    const outside = !plan.at.has(key);
    return { id: key, k: STAGE_K[stage] || 'up', epic: other, label: name, other: outside, after: (plan.waits.get(key) ?? plan.recorded(key)).filter(one => shown.has(one)),
      sub: <>{kindName(other)} · {row ? <StagePill stage={stage} /> : 'New'}{outside && <> · <span className="inline-block">Not in this Epic</span></>}</> };
  };
  return <>
    <figure className={cn('dude-figure dude-pick-flow', boxed && 'dude-pick-scroll')} aria-label={ORDER_TITLE}>
      <EpicFlow epic={epic.name.trim()} tests={Boolean(epic.scenarios.trim())} boxes={all.map(box)} />
    </figure>
    <p className="dude-eyebrow">Arrows lead to what has to wait.</p>
  </>;
}

/** The fields of `Plan an Epic`. `shown` says that the pane on the right has the order already, and `locked` that the plan is sent, so it only shows it. */
export function EpicFields({ epic, onChange, rows, links, locked, shown }) {
  const id = useId(), search = useRef(null), plan = planOf(epic.features, rows, links);
  // Once Dude has saved the Epic, its name exists.
  const wrong = !locked && nameProblem(epic, rows), set = change => onChange(previous => ({ ...previous, ...change }));
  const features = make => onChange(previous => ({ ...previous, features: make(known(previous.features, rows)) }));
  // Without a new title, nothing waits for it. An item stays what the others wait for, only outside this Epic.
  const remove = key => features(list => list.filter(item => item.key !== key).map(item => {
    const { [key]: edit, ...edits } = item.edits;
    return isNew({ key }) ? { ...item, edits } : item;
  }));
  const area = (name, label, help) => {
    const problem = textProblem(epic[name]);
    return <Field invalid={Boolean(problem)}>
      <FieldLabel htmlFor={`${id}-${name}`}>{label}</FieldLabel>
      <FieldDescription>{help}</FieldDescription>
      <Textarea id={`${id}-${name}`} rows={3} value={epic[name]} readOnly={locked} aria-invalid={problem ? 'true' : undefined}
        onChange={event => set({ [name]: event.target.value })} />
      {problem && <FieldError>{problem}</FieldError>}
    </Field>;
  };
  return <>
    <Field invalid={Boolean(wrong)}>
      <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
      <Input id={`${id}-name`} value={epic.name} readOnly={locked} autoComplete="off" aria-invalid={wrong ? 'true' : undefined}
        onChange={event => set({ name: oneLine(event) })} />
      {wrong && <FieldError>{wrong}</FieldError>}
    </Field>
    {area('goal', 'Goal (optional)', 'What the features should achieve together.')}
    <div className="flex flex-col gap-1.5 min-w-0" role="group" aria-labelledby={`${id}-features`}>
      <div className="flex flex-wrap items-center gap-2">
        <span id={`${id}-features`} className="font-semibold">Features</span>
        {plan.list.length > 0 && <Badge variant="secondary">{plan.list.length}</Badge>}
      </div>
      {!locked && <FeatureSearch rows={rows} chosen={plan.list} reserved={slugOf(epic.name)} inputRef={search} aria-labelledby={`${id}-features`}
        onAdd={feature => features(list => [...list, feature])} onRemove={remove} />}
      <FeatureRows list={plan.list} plan={plan} rows={rows} locked={locked} label="Chosen features" from="this Epic" search={search} onRemove={remove}
        onEdit={(key, other, on) => features(list => list.map(item => (item.key === key ? { ...item, edits: { ...item.edits, [other]: on } } : item)))} />
      {!shown && <div className="dude-pick-order">
        {plan.list.length > 0 && <h2>{ORDER_TITLE}</h2>}
        <EpicOrder epic={epic} rows={rows} links={links} boxed />
      </div>}
    </div>
    {area('scenarios', 'Test scenarios (optional)', 'What Dude should test once all features are done, to see that they work together.')}
  </>;
}

/* ---------------------------------------------------------------- The dialog on an item's page */

/** The button at the links of an item, and its dialog (FR-008). `told` says what became of a request that isn't sent, so that nothing in the dialog is lost. */
export function EditLinks({ word, open, onOpen, ...rest }) {
  const button = useRef(null);
  // The page can have moved below the dialog, and the notice about the request is right below the button.
  const back = () => { button.current?.scrollIntoView({ block: 'nearest' }); return button.current; };
  return <>
    <Button ref={button} size="sm" className="dude-edit-links" onClick={() => onOpen(true)}>{word}</Button>
    {/* As in the Ship dialog, a click beside it keeps the edits. */}
    <Dialog open={open} onOpenChange={onOpen} disablePointerDismissal>
      <DialogContent className="dude-pick-dialog" viewportClassName="items-start" finalFocus={back}>
        {open && <LinksForm {...rest} word={word} onClose={() => onOpen(false)} />}
      </DialogContent>
    </Dialog>
  </>;
}

/** `edits` only has what the user changed (FR-009). So a link that Dude saves in the meantime stays, and no change is sent twice. */
function LinksForm({ word, row, rows, links, edits = { added: [], gone: [] }, why, busy, inbox, told, onEdits, onInbox, onSave, onClose }) {
  const id = useId(), search = useRef(null), recorded = links.prereqs(row).map(other => other.ideaPath);
  const added = known(edits.added, rows).filter(({ key }) => !recorded.includes(key)), kept = recorded.filter(key => !edits.gone.includes(key));
  const plan = planOf([...kept.map(key => ({ key })), ...added], rows, links), { list } = plan, stop = why || planProblem(plan, row.ideaPath), changed = added.length > 0 || kept.length < recorded.length, thing = row.epic ? 'Features' : 'Prerequisites';
  const change = (key, ...more) => onEdits({ added: [...known(edits.added, rows).filter(item => item.key !== key), ...more], gone: more.length ? edits.gone.filter(other => other !== key) : [...edits.gone, key] });
  return <>
    <DialogHeader>
      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><DialogTitle className="flex-none">{word}</DialogTitle>{list.length > 0 && <Badge variant="secondary">{list.length}</Badge>}</div>
        <DialogDescription>{row.number} {row.title}</DialogDescription></div>
    </DialogHeader>
    <div className="dude-pick-dialog-search">
      <p id={`${id}-what`}>{row.epic ? 'What belongs to this Epic? Select all that apply.' : FIRST}</p>
      <FeatureSearch rows={rows} chosen={list} self={row} behind={plan.behind(row.ideaPath)} reserved={row.slug} inputRef={search} aria-label={thing} aria-describedby={`${id}-what`}
        onAdd={feature => change(feature.key, feature)} onRemove={change} />
    </div>
    <div className="dude-pick-dialog-list">
      <FeatureRows list={list} label={thing} from={row.epic ? 'this Epic' : 'the prerequisites'} search={search} onRemove={change} />
      {!list.length && !isUnread(row) && <p className="dude-quiet">{row.epic ? 'This Epic has no features.' : 'This item waits for nothing.'}</p>}
    </div>
    {(told || stop) && <div className="flex flex-col gap-2 px-4 pb-3">
      {told}
      {stop && !busy && <p id={`${id}-why`} className="dude-why"><Ico n="warn" />{stop}{inbox && <Button size="sm" variant="ghost" onClick={onInbox}>Open Inbox</Button>}</p>}
    </div>}
    <DialogFooter>
      <Button onClick={onClose}>Cancel</Button>
      <Button variant="default" disabled={!changed || Boolean(stop)} focusableWhenDisabled aria-describedby={stop ? `${id}-why` : undefined}
        onClick={() => changed && !stop && onSave(list.map(sent), list.map(item => item.slug))}>Save</Button>
    </DialogFooter>
  </>;
}
