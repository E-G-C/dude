import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { Field, FieldDescription, FieldLabel } from './components/ui/field.jsx';
import { Input } from './components/ui/input.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { Textarea } from './components/ui/textarea.jsx';
import { Notice } from './needs-you.jsx';
import { lifecycleBlocker } from './use-canvas-data.js';
import { Markdown } from './markdown.jsx';
import { Ico, plural, Segmented, TeamCoordinationMap } from './diagrams.jsx';

/*
 * 089 Team & knowledge (FR-027, D8): searchable read-only Specialists, Skills,
 * and Memory, read once on entry and again on Refresh. A failed or partial
 * read says so and is never shown as an empty catalog. Canvas edits nothing
 * here; Save memory update is the one bounded request to Dude (FR-020).
 */
export const CATALOG_SOURCES = {
  specialists: ['.github/agents', 'Installed specialists for this project. Read only: Canvas shows installed roles, never live assignment, and edits nothing.'],
  skills: ['.github/skills', 'Installed skills for this project. Read only: Canvas edits nothing.'],
  memory: ['.dude/memory', 'Project memory: guardrails, decisions, lessons, and context. Read only; Save memory update asks Dude to change a file.'],
};
const TITLES = { specialists: 'specialists', skills: 'skills', memory: 'memory files' };
const TIERS = [['all', 'All'], ['core', 'Core'], ['pack', 'Pack'], ['local', 'Local'], ['project', 'Project']];
// The four memory files the session action accepts (contracts/api.md).
const UPDATABLE = ['guardrails', 'decisions', 'lessons', 'context'].map(name => `.dude/memory/${name}.md`);

// A catalog field read from a file is `{ state: 'read', value }`; anything else shows nothing.
export const readText = field => (typeof field === 'string' ? field : field?.state === 'read' ? field.value : null);
export const catalogName = item => readText(item.declaredName) || item.name || item.fileName;
const tierWord = tier => TIERS.find(([key]) => key === tier)?.[1] || tier || 'Unknown';
const entries = item => (typeof item.entryCount === 'number' ? plural(item.entryCount, 'entry', 'entries') : 'Entry count not read');

/** One catalog: the list with search and tier filter, or one entry's read-only detail. */
export function TeamCatalog({ kind, data, reveal, onReveal, memo, onMemo, onInbox }) {
  const id = useId(), root = useRef(null), focusTo = useRef(null);
  const [query, setQuery] = useState(''), [tier, setTier] = useState('all');
  const entry = data.catalog[kind], loading = data.catalog.loading[kind], error = data.catalog.errors[kind];
  const items = entry?.items ?? null, coverage = entry?.coverage, title = TITLES[kind];
  const item = items?.find(candidate => candidate.key === reveal);
  const q = query.trim().toLocaleLowerCase();
  const visible = (items ?? []).filter(candidate => (tier === 'all' || candidate.tier === tier) && (!q
    || [catalogName(candidate), readText(candidate.description), candidate.path, candidate.namespace, candidate.tier,
      candidate.body?.state === 'read' ? candidate.body.text : null, readText(candidate.scopeSummary),
      readText(candidate.coordinationBoundaries)]
      .some(value => typeof value === 'string' && value.toLocaleLowerCase().includes(q))));
  // Opening an entry focuses its heading; Back focuses its row again.
  const open = key => { focusTo.current = key; onReveal(key); };
  useLayoutEffect(() => {
    const key = focusTo.current;
    focusTo.current = null;
    if (key) root.current?.querySelector(`[data-catalog-item="${CSS.escape(key)}"]`)?.focus();
  }, [reveal]);
  const partial = coverage && !['current', 'empty'].includes(coverage.state);
  const tiers = TIERS.filter(([key]) => key === 'all' || items?.some(candidate => candidate.tier === key))
    .map(([key, word]) => [key, word, undefined, key === 'all' ? items?.length : items?.filter(candidate => candidate.tier === key).length]);
  return <div ref={root} className="flex flex-col gap-3 min-w-0" data-catalog={kind}>
    {item ? <Detail kind={kind} item={item} data={data} memo={memo} onMemo={onMemo} onInbox={onInbox}
      onBack={() => { focusTo.current = item.key; onReveal(null); }} /> : <>
      <p className="m-0 max-w-[85ch] text-muted-foreground break-words">{CATALOG_SOURCES[kind][1]}</p>
      {loading && <Spinner size="xs" label={`Reading ${title}`} />}
      {error && <Notice intent="warning" title={`Could not read ${title}`}>
        {error}{items ? ' The last read stays below for inspection.' : ' This is not a confirmed empty list.'}</Notice>}
      {partial && <Notice intent="warning" title={`Some ${title} could not be read`}>
        {coverage.message || 'Counts below are known counts, not totals.'}</Notice>}
      {items && <div className="flex flex-wrap items-center gap-2 min-w-0">
        <Field className="flex-1 min-w-0">
          <FieldLabel htmlFor={`${id}-search`} className="sr-only">Search {title}</FieldLabel>
          <div className="relative flex items-center min-w-0">
            <Search aria-hidden="true" className="pointer-events-none absolute start-2.5 size-4 text-muted-foreground" />
            <Input id={`${id}-search`} className="ps-8" type="search" value={query} placeholder={`Search ${title}`}
              onChange={event => setQuery(event.target.value)} />
          </div>
        </Field>
        {kind !== 'memory' && <Segmented label="Tier" value={tier} options={tiers} onChange={setTier} />}
      </div>}
      {kind === 'specialists' && items?.length > 0 && <TeamCoordinationMap items={items} onPick={pick => open(pick.key)} />}
      {items && <section className="flex flex-col gap-3 min-w-0" aria-labelledby={id}>
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 id={id} className="dude-subheading">All {title}</h2>
          <span className="dude-eyebrow" role="status">{visible.length} of {items.length}{partial ? ' known' : ''}</span></div>
        {!items.length ? <p className="dude-quiet">{coverage?.state === 'empty' ? 'None are installed in this project.'
          : 'Nothing could be read, so this is not a confirmed empty list.'}</p>
          : !visible.length ? <p className="dude-quiet">Nothing matches this search.{' '}
            <Button size="sm" onClick={() => { setQuery(''); setTier('all'); }}>Clear filters</Button></p>
            : <ul className="dude-catalog-list">{visible.map(candidate => <li key={candidate.key}>
              <button type="button" className="dude-catalog-row" data-catalog-item={candidate.key} onClick={() => open(candidate.key)}>
                <b>{catalogName(candidate)}</b>
                <span className="dude-meta"><span>{kind === 'memory' ? entries(candidate) : tierWord(candidate.tier)}</span>
                  <span className="dude-code">{candidate.path}</span></span>
                {readText(candidate.description) && <span>{readText(candidate.description)}</span>}
              </button></li>)}</ul>}
      </section>}
    </>}
  </div>;
}

function Files({ files, notRead }) {
  return <>
    {files && <details className="dude-disclosure"><summary>Files ({files.count ?? 'not listed'})</summary>
      {files.paths?.length ? <ul>{files.paths.map(path => <li key={path} className="dude-code">{path}</li>)}</ul>
        : <p className="dude-quiet">{files.message || 'No files were listed.'}</p>}</details>}
    {notRead?.length > 0 && <Notice intent="warning" title={`${plural(notRead.length, 'path')} not read`}>
      <ul className="dude-bullet-list">{notRead.map(skip => <li key={skip.path}><code className="dude-code">{skip.path}</code>: {skip.message}</li>)}</ul></Notice>}
  </>;
}

function Detail({ kind, item, data, memo, onMemo, onInbox, onBack }) {
  const description = readText(item.description);
  const text = (heading, value, none) => <><h3>{heading}</h3>{value ? <Markdown text={value} /> : <p className="dude-quiet">{none}</p>}</>;
  return <article className="dude-section">
    <Button className="self-start shrink-0" onClick={onBack}>
      <ArrowLeft data-icon="inline-start" aria-hidden="true" />
      All {TITLES[kind]}
    </Button>
    <h2 className="dude-title" tabIndex={-1} data-catalog-item={item.key}>{catalogName(item)}</h2>
    <p className="dude-meta">{kind === 'memory' ? <span>{entries(item)}</span> : <><span>{tierWord(item.tier)}</span>
      <span>{item.namespace}</span></>}<span className="dude-code">{item.path}</span></p>
    {kind !== 'memory' && (description ? <p>{description}</p>
      : <p className="dude-quiet">{item.description?.message || 'No description was read.'}</p>)}
    {kind === 'specialists' && <>
      {text('Scope', item.scopeSummary, 'No scope section was found.')}
      {text('Coordination boundaries', item.coordinationBoundaries, 'No boundaries section was found.')}
      <p className="dude-quiet">Installed role only. Dude dispatches specialists; Canvas never shows live assignment and edits nothing.
        To change a role, ask Dude in chat.</p>
    </>}
    {kind === 'skills' && <>
      <h3>Documents</h3>
      {item.documents ? item.documents.map((doc, index) => <details key={doc.path} className="dude-disclosure" open={!index}>
        <summary>{doc.path}</summary>{doc.tooLarge ? <p className="dude-quiet">Too large to preview
          ({doc.byteLength?.toLocaleString() ?? 'unknown'} bytes). Nothing was cut short.</p> : <Markdown text={doc.text} />}</details>)
        : <p className="dude-quiet">{item.files?.message || 'No document could be read.'}</p>}
    </>}
    {kind === 'memory' && <>
      {item.body.state === 'read' ? <Markdown text={item.body.text} />
        : <Notice intent="warning" title={item.body.state === 'too_large' ? 'Too large to show' : 'Not read'}>
          {item.body.state === 'too_large' ? `This file is ${item.body.byteLength.toLocaleString()} bytes, over what Canvas reads. Nothing was cut short.`
            : item.body.message}</Notice>}
      <MemoryUpdate item={item} data={data} memo={memo} onMemo={onMemo} onInbox={onInbox} />
    </>}
    <Files files={item.files} notRead={item.notRead} />
  </article>;
}

/**
 * Save memory update, the eighth direct lifecycle action: a note for one
 * memory file, explicitly confirmed, sent once. Sent is never Applied; only a
 * reread whose content identity changed shows the update read back.
 */
function MemoryUpdate({ item, data, memo, onMemo, onInbox }) {
  const id = useId(), dialog = useRef(null);
  const [confirm, setConfirm] = useState(false);
  const path = item.path, { note = '', act } = memo[path] ?? {};
  // A native modal dialog: the page behind is inert, Escape cancels, and focus returns to the action.
  useEffect(() => {
    const box = dialog.current;
    if (confirm && box && !box.open) box.showModal();
    if (!confirm && box?.open) box.close();
  }, [confirm]);
  if (!UPDATABLE.includes(path)) {
    return <p className="dude-quiet">Save memory update covers guardrails.md, decisions.md, lessons.md, and context.md only.</p>;
  }
  const blocker = lifecycleBlocker(data), sending = act?.phase === 'sending';
  const why = sending ? 'Sending…' : blocker?.text || (note.trim() ? null : 'Describe the change first.');
  const body = { action: 'memory-update', target: { kind: 'memory', memoryPath: path }, confirmed: true, note: note || act?.note || '' };
  const applied = act?.phase === 'sent' && Boolean(act.before && item.contentIdentity) && act.before !== item.contentIdentity;
  const send = async () => {
    setConfirm(false);
    const before = item.contentIdentity, sent = note;
    onMemo(path, { act: { phase: 'sending', note: sent } });
    const result = await data.lifecycleAction({ ...body, note: sent });
    onMemo(path, { act: { phase: result.status, reason: result.reason, note: sent, before }, ...(result.status === 'sent' && { note: '' }) });
  };
  return <section className="dude-scope" aria-labelledby={`${id}-h`}>
    <h3 id={`${id}-h`}>Save memory update</h3>
    <Field>
      <FieldLabel htmlFor={`${id}-note`}>Change to {item.fileName}</FieldLabel>
      <Textarea id={`${id}-note`} value={note} rows={3} onChange={event => onMemo(path, { note: event.target.value })} />
      <FieldDescription>Canvas never edits memory files. Dude makes the change in your session.</FieldDescription>
    </Field>
    <div className="flex flex-wrap items-center gap-2 pt-2"><Button variant="default" disabled={Boolean(why)} focusableWhenDisabled
      aria-describedby={why ? `${id}-why` : undefined}
      onClick={() => !why && setConfirm(true)}>Save memory update</Button></div>
    {why && <p id={`${id}-why`} className="dude-why"><Ico n="warn" />{why}{blocker?.inbox
      && <Button size="sm" variant="ghost" onClick={onInbox}>Open Inbox</Button>}</p>}
    <div role="status" aria-live="polite">{act && (sending ? <Spinner size="xs" label="Sending Save memory update to your Dude session…" />
      : act.phase === 'sent' ? <Notice intent={applied ? 'success' : 'info'} title={applied ? 'Recorded update read back' : 'Sent to Dude'}>
        {applied ? `Canvas reread ${path} and found it changed.`
          : `Not applied yet. Canvas shows it as applied only after it rereads ${path} and finds a change. `}
        {!applied && <Button size="sm" onClick={() => data.readCatalog(['memory'])}>Reread memory</Button>}</Notice>
        : <Notice intent="warning" title={act.phase === 'uncertain' ? 'Delivery uncertain' : 'Save memory update was not sent'}>
          {act.reason}</Notice>)}</div>
    <details className="dude-disclosure"><summary>Session prompt</summary>
      <pre className="dude-markdown-code">{JSON.stringify(body, null, 1)}</pre></details>
    <dialog ref={dialog} aria-labelledby={`${id}-c`} className="dude-confirm" onClose={() => setConfirm(false)}>
      {confirm && <>
        <h2 id={`${id}-c`}>Confirm: Save memory update</h2>
        <p>Dude updates <b>{path}</b> with your note:</p><p className="dude-prose">{note}</p>
        <p className="dude-quiet">Cancel leaves your session and memory unchanged.</p>
        {why && <p className="dude-why"><Ico n="warn" />{why}</p>}
        <div className="flex flex-wrap items-center gap-2 pt-2"><Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant="default" disabled={Boolean(why)} focusableWhenDisabled onClick={() => !why && void send()}>Save memory update</Button></div>
      </>}
    </dialog>
  </section>;
}

/** The context pane beside a catalog: its folder, honest coverage, and the open entry's facts. */
export function CatalogPane({ kind, data, reveal }) {
  const entry = data.catalog[kind], items = entry?.items, coverage = entry?.coverage;
  const item = items?.find(candidate => candidate.key === reveal);
  return <>
    {item && <section className="dude-pane-section"><h3>Open entry</h3><p>{catalogName(item)}</p>
      <dl className="dude-font-report">
        <dt>{kind === 'memory' ? 'Entries' : 'Tier'}</dt><dd>{kind === 'memory' ? entries(item) : `${tierWord(item.tier)} · ${item.namespace}`}</dd>
        <dt>Path</dt><dd className="dude-code">{item.path}</dd>
        {item.files && <><dt>Files</dt><dd>{item.files.count ?? 'Not listed'}</dd></>}
        <dt>Content</dt><dd className="dude-code">{item.contentIdentity ? `${item.contentIdentity.slice(0, 19)}…` : 'Not read'}</dd>
      </dl></section>}
    <section className="dude-pane-section"><h3>Folder</h3><span className="dude-code">{CATALOG_SOURCES[kind][0]}</span></section>
    <section className="dude-pane-section"><h3>Coverage</h3>
      <p>{coverage ? `${coverage.state[0].toUpperCase()}${coverage.state.slice(1)}${items ? ` · ${items.length} read` : ''}`
        : data.catalog.loading[kind] ? 'Reading' : 'Not read'}</p>
      {coverage?.message && <p className="dude-eyebrow">{coverage.message}</p>}
      <p className="dude-eyebrow">Read only. Canvas reads these files and changes none of them.{kind === 'memory'
        ? ' Save memory update asks Dude in your session.' : ''}</p></section>
  </>;
}
