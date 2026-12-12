import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button, Field, Input, Spinner, Text, Textarea } from '@fluentui/react-components';
import { ArrowLeftRegular, SearchRegular } from '@fluentui/react-icons';
import { useCanvasStyles } from './styles.js';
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
  const s = useCanvasStyles(), id = useId(), root = useRef(null), focusTo = useRef(null);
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
  return <div ref={root} className={s.stack} data-catalog={kind}>
    {item ? <Detail kind={kind} item={item} data={data} memo={memo} onMemo={onMemo} onInbox={onInbox}
      onBack={() => { focusTo.current = item.key; onReveal(null); }} /> : <>
      <p className={s.overviewIntro}>{CATALOG_SOURCES[kind][1]}</p>
      {loading && <Spinner size="tiny" label={`Reading ${title}`} />}
      {error && <Notice intent="warning" title={`Could not read ${title}`}>
        {error}{items ? ' The last read stays below for inspection.' : ' This is not a confirmed empty list.'}</Notice>}
      {partial && <Notice intent="warning" title={`Some ${title} could not be read`}>
        {coverage.message || 'Counts below are known counts, not totals.'}</Notice>}
      {items && <div className={s.row}>
        <Field className={s.searchField} label={{ children: `Search ${title}`, className: s.visuallyHidden }}>
          <Input type="search" value={query} contentBefore={<SearchRegular />} placeholder={`Search ${title}`}
            onChange={(_, input) => setQuery(input.value)} />
        </Field>
        {kind !== 'memory' && <Segmented label="Tier" value={tier} options={tiers} onChange={setTier} />}
      </div>}
      {kind === 'specialists' && items?.length > 0 && <TeamCoordinationMap items={items} onPick={pick => open(pick.key)} />}
      {items && <section className={s.stack} aria-labelledby={id}>
        <div className={s.between}><h2 id={id} className={s.subheading}>All {title}</h2>
          <Text className={s.eyebrow} role="status">{visible.length} of {items.length}{partial ? ' known' : ''}</Text></div>
        {!items.length ? <p className={s.quiet}>{coverage?.state === 'empty' ? 'None are installed in this project.'
          : 'Nothing could be read, so this is not a confirmed empty list.'}</p>
          : !visible.length ? <p className={s.quiet}>Nothing matches this search.{' '}
            <Button size="small" onClick={() => { setQuery(''); setTier('all'); }}>Clear filters</Button></p>
            : <ul className={s.catalogList}>{visible.map(candidate => <li key={candidate.key}>
              <button type="button" className={s.catalogRow} data-catalog-item={candidate.key} onClick={() => open(candidate.key)}>
                <b>{catalogName(candidate)}</b>
                <span className={s.meta}><span>{kind === 'memory' ? entries(candidate) : tierWord(candidate.tier)}</span>
                  <span className={s.code}>{candidate.path}</span></span>
                {readText(candidate.description) && <span>{readText(candidate.description)}</span>}
              </button></li>)}</ul>}
      </section>}
    </>}
  </div>;
}

function Files({ files, notRead }) {
  const s = useCanvasStyles();
  return <>
    {files && <details className={s.disclosure}><summary>Files ({files.count ?? 'not listed'})</summary>
      {files.paths?.length ? <ul>{files.paths.map(path => <li key={path} className={s.code}>{path}</li>)}</ul>
        : <p className={s.quiet}>{files.message || 'No files were listed.'}</p>}</details>}
    {notRead?.length > 0 && <Notice intent="warning" title={`${plural(notRead.length, 'path')} not read`}>
      <ul>{notRead.map(skip => <li key={skip.path}><code className={s.code}>{skip.path}</code>: {skip.message}</li>)}</ul></Notice>}
  </>;
}

function Detail({ kind, item, data, memo, onMemo, onInbox, onBack }) {
  const s = useCanvasStyles(), description = readText(item.description);
  const text = (heading, value, none) => <><h3>{heading}</h3>{value ? <Markdown text={value} /> : <p className={s.quiet}>{none}</p>}</>;
  return <article className={s.section}>
    <Button className={s.back} icon={<ArrowLeftRegular />} onClick={onBack}>All {TITLES[kind]}</Button>
    <h2 className={s.title} tabIndex={-1} data-catalog-item={item.key}>{catalogName(item)}</h2>
    <p className={s.meta}>{kind === 'memory' ? <span>{entries(item)}</span> : <><span>{tierWord(item.tier)}</span>
      <span>{item.namespace}</span></>}<span className={s.code}>{item.path}</span></p>
    {kind !== 'memory' && (description ? <p>{description}</p>
      : <p className={s.quiet}>{item.description?.message || 'No description was read.'}</p>)}
    {kind === 'specialists' && <>
      {text('Scope', item.scopeSummary, 'No scope section was found.')}
      {text('Coordination boundaries', item.coordinationBoundaries, 'No boundaries section was found.')}
      <p className={s.quiet}>Installed role only. Dude dispatches specialists; Canvas never shows live assignment and edits nothing.
        To change a role, ask Dude in chat.</p>
    </>}
    {kind === 'skills' && <>
      <h3>Documents</h3>
      {item.documents ? item.documents.map((doc, index) => <details key={doc.path} className={s.disclosure} open={!index}>
        <summary>{doc.path}</summary>{doc.tooLarge ? <p className={s.quiet}>Too large to preview
          ({doc.byteLength?.toLocaleString() ?? 'unknown'} bytes). Nothing was cut short.</p> : <Markdown text={doc.text} />}</details>)
        : <p className={s.quiet}>{item.files?.message || 'No document could be read.'}</p>}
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
  const s = useCanvasStyles(), id = useId(), dialog = useRef(null);
  const [confirm, setConfirm] = useState(false);
  const path = item.path, { note = '', act } = memo[path] ?? {};
  // A native modal dialog: the page behind is inert, Escape cancels, and focus returns to the action.
  useEffect(() => {
    const box = dialog.current;
    if (confirm && box && !box.open) box.showModal();
    if (!confirm && box?.open) box.close();
  }, [confirm]);
  if (!UPDATABLE.includes(path)) {
    return <p className={s.quiet}>Save memory update covers guardrails.md, decisions.md, lessons.md, and context.md only.</p>;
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
  return <section className={s.scope} aria-labelledby={`${id}-h`}>
    <h3 id={`${id}-h`}>Save memory update</h3>
    <Field label={`Change to ${item.fileName}`} hint="Canvas never edits memory files. Dude makes the change in your session.">
      <Textarea value={note} rows={3} resize="vertical" onChange={(_, input) => onMemo(path, { note: input.value })} />
    </Field>
    <div className={s.actions}><Button appearance="primary" disabledFocusable={Boolean(why)} aria-describedby={why ? `${id}-why` : undefined}
      onClick={() => !why && setConfirm(true)}>Save memory update</Button></div>
    {why && <p id={`${id}-why`} className={s.why}><Ico n="warn" />{why}{blocker?.inbox
      && <Button size="small" appearance="transparent" onClick={onInbox}>Open Inbox</Button>}</p>}
    <div role="status" aria-live="polite">{act && (sending ? <Spinner size="tiny" label="Sending Save memory update to your Dude session…" />
      : act.phase === 'sent' ? <Notice intent={applied ? 'success' : 'info'} title={applied ? 'Recorded update read back' : 'Sent to Dude'}>
        {applied ? `Canvas reread ${path} and found it changed.`
          : `Not applied yet. Canvas shows it as applied only after it rereads ${path} and finds a change. `}
        {!applied && <Button size="small" onClick={() => data.readCatalog(['memory'])}>Reread memory</Button>}</Notice>
        : <Notice intent="warning" title={act.phase === 'uncertain' ? 'Delivery uncertain' : 'Save memory update was not sent'}>
          {act.reason}</Notice>)}</div>
    <details className={s.disclosure}><summary>Session prompt</summary>
      <pre className={s.markdownCode}>{JSON.stringify(body, null, 1)}</pre></details>
    <dialog ref={dialog} aria-labelledby={`${id}-c`} className={s.confirm} onClose={() => setConfirm(false)}>
      {confirm && <>
        <h2 id={`${id}-c`}>Confirm: Save memory update</h2>
        <p>Dude updates <b>{path}</b> with your note:</p><p className={s.prose}>{note}</p>
        <p className={s.quiet}>Cancel leaves your session and memory unchanged.</p>
        {why && <p className={s.why}><Ico n="warn" />{why}</p>}
        <div className={s.actions}><Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button appearance="primary" disabledFocusable={Boolean(why)} onClick={() => !why && void send()}>Save memory update</Button></div>
      </>}
    </dialog>
  </section>;
}

/** The context pane beside a catalog: its folder, honest coverage, and the open entry's facts. */
export function CatalogPane({ kind, data, reveal }) {
  const s = useCanvasStyles();
  const entry = data.catalog[kind], items = entry?.items, coverage = entry?.coverage;
  const item = items?.find(candidate => candidate.key === reveal);
  return <>
    {item && <section className={s.paneSection}><h3>Open entry</h3><p>{catalogName(item)}</p>
      <dl className={s.fontReport}>
        <dt>{kind === 'memory' ? 'Entries' : 'Tier'}</dt><dd>{kind === 'memory' ? entries(item) : `${tierWord(item.tier)} · ${item.namespace}`}</dd>
        <dt>Path</dt><dd className={s.code}>{item.path}</dd>
        {item.files && <><dt>Files</dt><dd>{item.files.count ?? 'Not listed'}</dd></>}
        <dt>Content</dt><dd className={s.code}>{item.contentIdentity ? `${item.contentIdentity.slice(0, 19)}…` : 'Not read'}</dd>
      </dl></section>}
    <section className={s.paneSection}><h3>Folder</h3><Text className={s.code}>{CATALOG_SOURCES[kind][0]}</Text></section>
    <section className={s.paneSection}><h3>Coverage</h3>
      <p>{coverage ? `${coverage.state[0].toUpperCase()}${coverage.state.slice(1)}${items ? ` · ${items.length} read` : ''}`
        : data.catalog.loading[kind] ? 'Reading' : 'Not read'}</p>
      {coverage?.message && <p className={s.eyebrow}>{coverage.message}</p>}
      <p className={s.eyebrow}>Read only. Canvas reads these files and changes none of them.{kind === 'memory'
        ? ' Save memory update asks Dude in your session.' : ''}</p></section>
  </>;
}
