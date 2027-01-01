import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Check, CircleDot, FileText, MessageSquare, PanelRight, Pencil, Plus, RefreshCw, Save, User, X,
} from 'lucide-react';
import { Badge } from './components/ui/badge.jsx';
import { Button } from './components/ui/button.jsx';
import { Field, FieldDescription, FieldError, FieldLabel } from './components/ui/field.jsx';
import { Input } from './components/ui/input.jsx';
import { Notice } from './components/ui/notice.jsx';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from './components/ui/select.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui/tabs.jsx';
import { Textarea } from './components/ui/textarea.jsx';
import { cn } from './lib/utils.js';
import { GitHubLink } from './accounts.jsx';
import { EMPTY_EPIC, EpicFields, EpicOrder, featuresFor, nameProblem, ORDER_TITLE, planOf, planProblem, textProblem } from './epic-builder.jsx';
import { Markdown } from './markdown.jsx';
import { Ico, plural, When } from './diagrams.jsx';
import { authorityKey, LIFECYCLE_REASONS, lifecycleBlocker } from './use-canvas-data.js';

const MAX_ATT = 5, MAX_UP = 10 * 1024 * 1024, ATT_DIR = '.dude/attachments/<NNN>-<slug>/';
const EMPTY_SCOPE = { text: '', att: [], err: [], pick: false, pq: '', up: false, attempt: null, savedNotice: '' };
const attPath = f => (f ? `.dude/attachments/${f}/` : ATT_DIR);

export const DEFAULT_NEW_WORK_DRAFT = Object.freeze({
  mode: 'describe',
  describe: { ...EMPTY_SCOPE },
  github: { q: '', sel: null, manual: '', attempt: null, gh: null, cm: {}, seq: 0 },
  problem: { ...EMPTY_SCOPE, targetKey: 'standalone' },
  epic: EMPTY_EPIC,
});

export const newWorkContextTitle = m => ({ describe: 'About New work', github: 'Issue preview', problem: 'Problem routing', epic: ORDER_TITLE }[m] || 'About New work');

const REF_HINT = 'Use #123, owner/repo#123, or https://github.com/owner/repo/issues/123.';
const STANDALONE_NOTE = <><b>Submit to Dude</b> triages now (session-temp uploads delete on session end). <b>Save for later</b> captures an idea (uploads in <code>{ATT_DIR}</code>).</>;
const FLAG_NOTE = folder => <>Routes via <code>@dude flag</code> (no file writes). Uploads: <code>{attPath(folder)}</code>.</>;

export const fmtBytes = n => (n < 1024 ? `${n || 0} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KiB` : `${(n / 1048576).toFixed(1)} MiB`);
const ghUrl = (o, r, n) => (/^[a-z\d][\w.-]{0,99}$/i.test(o) && /^[\w.-]{1,100}$/.test(r) && r !== '.' && r !== '..' && n > 0
  ? `https://github.com/${o}/${r}/issues/${n}` : null);

function parseRef(raw, repo = null) {
  const s = (raw || '').trim(), bad = { err: REF_HINT };
  if (/[\s,;]/.test(s)) return { err: 'One issue only.' };
  if (/^https?:\/\/.*\/pull\/\d+/i.test(s)) return { err: "Pull requests aren't accepted." };
  let m = /^#([1-9]\d{0,9})$/.exec(s);
  if (m) return { raw: s, ref: repo ? `${repo.fullName}#${+m[1]}` : s, url: repo ? ghUrl(repo.owner, repo.repo, +m[1]) : null };
  let h = 'github.com';
  if ((m = /^https:\/\/([a-z\d-]+(?:\.[a-z\d-]+)+)\/([^/]+)\/([^/]+)\/issues\/([1-9]\d{0,9})$/i.exec(s))) {
    h = m[1].toLowerCase(); m = m.slice(1); if (/^-|-$|\.-|-\./.test(h)) return bad;
  } else m = /^([^/]+)\/([^#]+)#([1-9]\d{0,9})$/.exec(s);
  const url = m && ghUrl(m[1], m[2], +m[3]);
  return url ? { raw: s, ref: `${m[1]}/${m[2]}#${+m[3]}`, url: h === 'github.com' ? url : null } : bad;
}

function fbMeta(res, signedIn) {
  const st = res?.state;
  return {
    title: {
      private_or_not_found: `Can't list issues${signedIn ? '' : ' while signed out'}`,
      rate_limited: signedIn ? 'GitHub allowance reached' : 'Anonymous limit reached',
      credential_rejected: 'GitHub rejected access',
      non_github_host: 'Remote not on github.com',
      no_github_remote: 'No Git remote',
      restart_required: 'Extension restart required',
    }[st] || "Couldn't reach github.com",
    text: res?.message || 'Refresh or enter one issue reference below.',
    signInHelps: st !== 'restart_required' && (st === 'credential_rejected' || Boolean(res?.signInHelps)),
  };
}

function targetsFor(rows) {
  const out = [{ value: 'standalone', label: 'Standalone problem (not in GitHub)', folder: '', target: null }];
  for (const r of rows || []) {
    const m = typeof r.ideaPath === 'string' && /^\.dude\/ideas\/(\d{3}-[a-z0-9-]+)\.md$/.exec(r.ideaPath);
    if (m) out.push({
      value: r.ideaPath, folder: m[1],
      label: `${r.number ? `${r.number} · ` : ''}${r.title}${r.stage ? ` (${r.stage})` : ''}`,
      target: { kind: r.specPath ? 'feature' : 'idea', ideaPath: r.ideaPath, ...(r.specPath ? { specPath: r.specPath } : {}) },
    });
  }
  return out;
}

function filterIssues(g) {
  const res = g.gh?.data;
  if (!res || res.state !== 'ok' || !Array.isArray(res.issues)) return { all: [], list: [], selected: null };
  const all = res.issues.filter(i => i && !Object.hasOwn(i, 'pull_request'));
  const q = g.q.trim().toLowerCase();
  const list = !q ? all : all.filter(i => [`#${i.number}`, i.title, i.author, ...(i.labels || []).map(l => l.name)].join(' ').toLowerCase().includes(q));
  return { all, list, selected: list.find(i => i.number === g.sel) || list[0] || null };
}

const LIVE_ST = ['sending', 'sent', 'uncertain'];
const clearRef = a => (a && !LIVE_ST.includes(a.status) ? null : a);
const capFor = (a, f) => (a?.receiptId && a.ack ? f?.captures?.find(c => c.captureReceipt === a.receiptId) : null);
const subFor = (a, f) => (a?.receiptId && !a.ack ? f?.newWorkSubmissions?.find(s => s.receiptId === a.receiptId) : null);
const capUnc = c => !c || (!c.receipt?.acknowledgment && c.phase !== 'unavailable') || c.phase === 'uncertain';
const subUnc = s => !s || s.phase === 'sending' || s.phase === 'uncertain';

const isUnconfirmed = (a, f) => Boolean(a && a.auth === authorityKey(f) && LIVE_ST.includes(a.status))
  && (a.status === 'sending' || (a.ack ? capUnc(capFor(a, f)) : a.status === 'uncertain' || subUnc(subFor(a, f))));

function hasUnconfirmed(data, draft) {
  const f = data.needs;
  return ['describe', 'github', 'problem', 'epic'].some(k => isUnconfirmed(draft[k]?.attempt, f))
    || Boolean(f?.lifecycleActions?.some(subUnc) || f?.newWorkSubmissions?.some(subUnc) || f?.captures?.some(capUnc));
}

async function uploadFiles(st, locked, data, onPatch, list) {
  if (locked || st.up || st.attempt?.status === 'sending' || !list?.length) return;
  onPatch(p => ({ ...p, up: true, err: [], savedNotice: '' }));
  let cnt = st.att.length, bytes = st.att.reduce((s, a) => s + (a.bytes || 0), 0);
  const added = [], err = [];
  for (const f of list) {
    const name = f?.name || 'file';
    if (cnt >= MAX_ATT) { err.push([name, '5 attachments max.']); continue; }
    if (f?.size && bytes + f.size > MAX_UP) { err.push([name, `Exceeds 10 MiB (${fmtBytes(bytes + f.size)}).`]); continue; }
    const r = await data.uploadNewWorkAttachment(f);
    if (r.aborted) break;
    if (r.ok && r.body?.attachmentId) {
      const b = r.body;
      added.push({ id: b.attachmentId, kind: 'upload', name: b.name, fk: b.kind, bytes: b.bytes, rev: 0 });
      cnt += 1; bytes += b.bytes || 0;
    } else err.push([name, r.body?.message || 'Not attached.']);
  }
  onPatch(p => ({ ...p, up: false, att: added.length ? [...p.att, ...added] : p.att, err }));
}

function pasteImages(e, st, locked, data, onPatch) {
  const cd = e.clipboardData, img = t => t?.toLowerCase().startsWith('image/'), fs = [];
  for (const i of cd?.items || []) {
    const f = i.kind === 'file' && img(i.type) && i.getAsFile?.();
    if (f) fs.push(f);
  }
  if (!fs.length) for (const f of cd?.files || []) if (img(f?.type)) fs.push(f);
  if (!fs.length || locked || st.up || st.attempt?.status === 'sending') return;
  e.preventDefault();
  void uploadFiles(st, locked, data, onPatch, fs.map(f => (/[a-z0-9].*\.[a-z0-9]+$/i.test((f.name || '').trim()) ? f
    : new File([f], `pasted-screenshot.${(f.type || '').split(';')[0].toLowerCase().slice(6).replace(/^jpeg$/, 'jpg') || 'png'}`, { type: f.type }))));
}

const Eye = ({ children, ...p }) => <p className="dude-eyebrow" {...p}>{children}</p>;
const Pane = ({ h, children }) => <section className="dude-pane-section">{h && <h3>{h}</h3>}{children}</section>;
const ActBtn = ({ why, whyId, I, ico, children, ...p }) => (
  <Button disabled={Boolean(why)} focusableWhenDisabled aria-describedby={why ? whyId : undefined} {...p}>
    {I && <I data-icon="inline-start" aria-hidden="true" />}{ico && <Ico n={ico} data-icon="inline-start" />}{children}
  </Button>
);

function Attachments({ scope, st, locked, capStore, data, onPatch, onAnnotate }) {
  const id = useId(), fileRef = useRef(null), [over, setOver] = useState(false);
  const [pk, setPk] = useState({ load: false, files: [], trunc: false, err: null });
  const n = st.att.length, full = n >= MAX_ATT, drag = e => { e.preventDefault(); setOver(true); };
  const addFiles = list => uploadFiles(st, locked, data, onPatch, list);

  useEffect(() => {
    if (!st.pick || locked) return undefined;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setPk(p => ({ ...p, load: true, err: null }));
      data.readNewWorkFiles(st.pq, ctrl.signal).then(r => {
        if (!ctrl.signal.aborted && !r.aborted) {
          setPk(r.ok && Array.isArray(r.body?.files)
            ? { load: false, files: r.body.files, trunc: Boolean(r.body.truncated), err: null }
            : p => ({ ...p, load: false, err: r.body?.message || 'Unavailable.' }));
        }
      });
    }, st.pq ? 120 : 0);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [st.pick, st.pq, locked, data.readNewWorkFiles]);

  const addRepo = path => onPatch(p => (p.att.length >= MAX_ATT || p.att.some(a => a.path === path)
    ? p : { ...p, savedNotice: '', att: [...p.att, { id: `repo:${path}`, kind: 'repo_path', path, name: path }] }));

  const rm = async item => {
    if (locked) return;
    if (item.kind === 'upload') await data.removeNewWorkAttachment(item.id);
    onPatch(p => ({ ...p, savedNotice: '', att: p.att.filter(e => e.id !== item.id) }));
  };

  const anyImage = st.att.some(a => a.kind === 'upload' && a.fk === 'image');

  return <div className="flex flex-col gap-2 min-w-0" role="group" aria-labelledby={`${id}-h`}>
    <div className="flex flex-wrap items-center gap-2">
      <span id={`${id}-h`} className="font-semibold">Context &amp; attachments (optional)</span>
      <Badge variant="secondary"><span className="dude-visually-hidden">Attachments: </span>{n} / {MAX_ATT}</Badge>
    </div>
    {!locked && <>
      <Eye id={`${id}-c`}>Up to 5 files · text/logs &lt;= 256 KiB · PNG/JPEG/WebP &lt;= 4 MiB · 10 MiB total · {capStore}</Eye>
      <div className={cn('dude-nw-dropzone', over && 'dude-nw-dropzone-over')} data-nw-dropzone={scope}
        onDragEnter={drag} onDragOver={drag}
        onDragLeave={e => !e.currentTarget.contains(e.relatedTarget) && setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files); }}>
        <span className="break-words">Drop, paste, or choose files or screenshots here{full ? ' (5 of 5)' : ''}.</span>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={st.up} aria-describedby={`${id}-c`} onClick={() => fileRef.current?.click()}>
            {st.up ? <Spinner size="xs" data-icon="inline-start" /> : <Plus data-icon="inline-start" aria-hidden="true" />}
            {st.up ? 'Uploading…' : 'Choose file'}
          </Button>
          <input ref={fileRef} type="file" multiple className="dude-visually-hidden" tabIndex={-1} aria-hidden="true"
            data-nw-file-input={scope} onChange={e => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) addFiles(f); }} />
          <Button aria-expanded={st.pick} aria-controls={st.pick ? `${id}-rp` : undefined} onClick={() => onPatch(p => ({ ...p, pick: !p.pick }))}>
            <Plus data-icon="inline-start" aria-hidden="true" />Reference repo file
          </Button>
        </div>
      </div>
      {st.pick && <div id={`${id}-rp`} className="dude-nw-picker" role="group" aria-labelledby={`${id}-rph`}>
        <span id={`${id}-rph`} className="font-semibold">Reference repo file</span>
        <Input type="search" value={st.pq} autoComplete="off" spellCheck={false}
          placeholder="Filter repository files" aria-label="Filter repository files" aria-describedby={`${id}-rpc`}
          onChange={e => onPatch(p => ({ ...p, pq: e.target.value }))} />
        <Eye id={`${id}-rpc`} role="status">
          {pk.load ? 'Loading…' : pk.err || (pk.files.length ? `${plural(pk.files.length, 'file')}${pk.trunc ? ' (more)' : ''}` : 'No matching files.')}
        </Eye>
        {pk.files.length > 0 && <ul className="dude-nw-list dude-nw-picker-list">
          {pk.files.map(e => {
            const has = st.att.some(a => a.path === e.path), off = has || full;
            return <li key={e.path}>
              <button type="button" className="dude-nw-picker-row" disabled={off} onClick={() => addRepo(e.path)}>
                <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="dude-code min-w-0 break-words">{e.path}</span>
                <span className="dude-nw-picker-st">{has ? 'Attached' : full ? 'Max 5' : 'Add'}</span>
              </button>
            </li>;
          })}
        </ul>}
        <div><Button size="sm" onClick={() => onPatch(p => ({ ...p, pick: false }))}>Done</Button></div>
      </div>}
      {st.err.length > 0 && <Notice role="alert" intent="error"
        title={st.err.length > 1 ? `${st.err.length} files not attached` : 'Not attached'}
        actions={<Button variant="ghost" size="sm" onClick={() => onPatch(p => ({ ...p, err: [] }))}>Dismiss</Button>}>
        <div className="flex flex-col gap-1 min-w-0">
          {st.err.map(([nm, msg], i) => <span key={i}><code className="dude-code">{nm}</code>: {msg}</span>)}
          <span className="dude-eyebrow">Your draft stays here.</span>
        </div>
      </Notice>}
    </>}
    {n > 0 ? <ul className="dude-nw-list dude-nw-att-list" aria-label={`Attached, ${n} of ${MAX_ATT}`}>
      {st.att.map(item => {
        const isImg = item.kind === 'upload' && item.fk === 'image';
        const canAnnotate = isImg && !locked && Boolean(onAnnotate);
        const annotated = isImg && (item.rev || 0) > 0;
        return <li key={item.id}
          className={cn('dude-nw-att-row', isImg && 'dude-nw-att-image')}
          data-nw-attachment={item.name}
          data-nw-annotatable={canAnnotate ? scope : undefined}
          onDoubleClick={canAnnotate ? event => {
            if (event.target?.closest?.('button')) return;
            onAnnotate(scope, item);
          } : undefined}>
          <span className="dude-nw-att-lead">
            {isImg
              ? <img className="dude-nw-att-thumb" src={data.attachmentContentUrl(item.id, item.rev || 0)} alt="" width={44} height={32} draggable={false} />
              : <FileText className="size-4 text-muted-foreground" aria-hidden="true" />}
          </span>
          <span className="dude-nw-att-main">
            <span className={cn('min-w-0 break-words', item.kind === 'repo_path' && 'dude-code')}>{item.name}</span>
            {annotated && <Badge variant="secondary" className="dude-nw-att-annotated" data-nw-annotated="">
              <Check aria-hidden="true" />Annotated
            </Badge>}
          </span>
          <span className="dude-nw-att-meta">{item.kind === 'repo_path' ? 'Repo path · not copied' : `${fmtBytes(item.bytes)} · ${isImg ? 'Image' : 'Text'}`}</span>
          {!locked && <span className="dude-nw-att-actions">
            {canAnnotate && <Button variant="outline" size="xs" className="dude-nw-att-btn"
              data-nw-annotate={item.id} aria-label={`Annotate ${item.name}`}
              onClick={() => onAnnotate(scope, item)}>
              <Pencil data-icon="inline-start" aria-hidden="true" /><span className="dude-nw-rm-label">Annotate</span>
            </Button>}
            <Button variant="ghost" size="xs" className="dude-nw-att-rm" aria-label={`Remove ${item.name}`} onClick={() => rm(item)}>
              <X data-icon="inline-start" aria-hidden="true" /><span className="dude-nw-rm-label">Remove</span>
            </Button>
          </span>}
        </li>;
      })}
    </ul> : <Eye>No attachments.</Eye>}
    {!locked && anyImage && <Eye>Double-click a screenshot, or choose Annotate, to mark it up or redact it before you send.</Eye>}
    {st.savedNotice && <p className="dude-eyebrow dude-nw-save-ok" role="status" data-nw-annotation-saved="">
      <Check className="size-3.5 shrink-0" aria-hidden="true" /><span>{st.savedNotice}</span>
    </p>}
  </div>;
}

function ModeFooter({ whyId, done, why, blocker, actions, attempt, data, rows, resetLabel, onReset, onInbox, onCancel, onOpenItem, payload }) {
  const stepIndex = blocker?.step ?? -1, feed = data.needs, cur = !attempt?.auth || attempt.auth === authorityKey(feed);
  const cap = cur ? capFor(attempt, feed) : null, sub = cur ? subFor(attempt, feed) : null;
  const ack = cap?.receipt?.acknowledgment ?? null, rst = <Button size="sm" onClick={onReset}>{resetLabel}</Button>;
  let fb = null;
  if (attempt) {
    if (attempt.status === 'sending' || (attempt.status === 'sent' && !attempt.ack && cur && (!sub || sub.phase === 'sending'))) {
      fb = <Spinner size="xs" label="Sending to Dude…" />;
    } else if (ack?.outcome === 'applied') {
      const p = cap.receipt?.reread?.canonicalIdeaPath || ack.source?.path || cap.receipt?.source?.path || '';
      const row = p && rows?.find(r => r.ideaPath === p);
      fb = <Notice intent="success" title="Saved"><div className="flex flex-col gap-1 min-w-0">
        {p && <span className="dude-code">{p}</span>}
        {!cap.saved && <span className="dude-eyebrow">Updated since capture.</span>}
        {ack.note && <p className="dude-prose">{ack.note}</p>}
        <div className="flex flex-wrap items-center gap-2 pt-2">{rst}
          {p && onOpenItem && <Button size="sm" variant="ghost" onClick={() => onOpenItem(row?.context || { ideaPath: p, specPath: null, title: p })}>Open saved work</Button>}
        </div>
      </div></Notice>;
    } else if (ack || cap?.phase === 'unavailable') {
      const o = ack?.outcome || 'unavailable';
      fb = <Notice intent={o === 'accepted' || o === 'deferred' ? 'info' : 'warning'} title={o[0].toUpperCase() + o.slice(1)}>
        <div className="flex flex-col gap-1 min-w-0"><span>{ack?.note || 'Not saved. Your draft stays here.'}</span>{done && <div>{rst}</div>}</div>
      </Notice>;
    } else if ([attempt.status, cap?.phase, sub?.phase].includes('uncertain')) {
      fb = <Notice intent="warning" title="Delivery uncertain">{LIFECYCLE_REASONS.uncertain} Your draft stays here.</Notice>;
    } else if (attempt.status === 'sent' && cur) {
      fb = attempt.ack
        ? <Notice intent="info" title="Sent to Dude">Saved appears only after Dude confirms it and Canvas reads it back.</Notice>
        : sub?.phase === 'sent' || sub?.phase === 'settled'
          ? <Notice intent="info" title={sub.phase === 'settled' ? 'Handed off to Dude' : 'Sent to Dude'}><div className="flex flex-col gap-1 min-w-0">
            <span>{attempt.mode === 'problem_flag' ? 'Routed via @dude flag.' : 'Handed off to Dude.'} Follow in chat.</span>
            <div>{rst}</div>
          </div></Notice>
          : <Notice intent="warning" title="Unavailable">Your draft stays here.</Notice>;
    } else if (attempt.status !== 'sent') {
      fb = <Notice intent="warning" title="Not sent">{attempt.message || attempt.reason || 'Nothing was sent. Your draft stays here.'}</Notice>;
    }
  }

  // The notice comes into view when it appears or changes, but not when someone comes back to it.
  const box = useRef(null), title = fb?.props.title, seen = useRef(title);
  useEffect(() => {
    if (seen.current !== title) box.current?.scrollIntoView({ block: 'nearest' });
    seen.current = title;
  }, [title]);

  return <>
    {!done && <div className="flex flex-wrap items-center gap-2 pt-2">{actions}<Button variant="ghost" onClick={onCancel}>Cancel</Button></div>}
    {!done && why && <div className="flex flex-col gap-1 min-w-0">
      <p id={whyId} className="dude-why" role="status">
        {stepIndex >= 0 && <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />}
        <span>{why}</span>
        {blocker?.inbox && <Button size="sm" variant="ghost" onClick={onInbox}>Open Inbox</Button>}
      </p>
      {stepIndex >= 0 && <ol className="dude-nw-list dude-nw-checks" aria-label="Send checks, in order">
        {['Connection', 'Import', 'Inbox', 'Earlier send', 'Session'].map((name, i) => {
          const I = i < stepIndex ? Check : i === stepIndex ? AlertTriangle : CircleDot;
          return <li key={name} className={i < stepIndex ? 'dude-nw-chk-ok' : i === stepIndex ? 'dude-nw-chk-bad' : undefined}>
            <I className="size-3.5" aria-hidden="true" />
            <span>{name}{i < stepIndex ? ': ok' : i === stepIndex ? ': blocking' : ''}</span>
          </li>;
        })}
      </ol>}
    </div>}
    {fb && <div ref={box}>{fb}</div>}
    <details className="dude-disclosure">
      <summary>Session prompt</summary>
      <pre className="dude-markdown-code">{JSON.stringify(payload, null, 2)}</pre>
    </details>
  </>;
}

export function NewWork({ draft, onChange, rows, links, data, docked, contextShown, onAccounts, onInbox, onCancel, onOpenContext, onOpenItem, onAnnotate }) {
  const ids = useId(), dlgRef = useRef(null), listRef = useRef(null), seqRef = useRef(draft.github.seq || 0);
  const ghCtrl = useRef(null), cmCtrl = useRef(null);
  const [shipDlg, setShipDlg] = useState(false), [txErr, setTxErr] = useState('');

  const patch = useCallback((k, u) => onChange(p => ({ ...p, [k]: typeof u === 'function' ? u(p[k]) : { ...p[k], ...u } })), [onChange]);
  const g = draft.github, { epic } = draft, signedIn = data.githubSession?.state === 'signed_in';
  const login = signedIn ? data.githubSession?.login || null : null, authSig = signedIn ? `in:${login || ''}` : 'out';

  useEffect(() => () => {
    if (ghCtrl.current) {
      ghCtrl.current.abort(); ghCtrl.current = null;
      patch('github', p => (p.gh?.loading ? { ...p, gh: p.gh.data ? { ...p.gh, loading: false } : null } : p));
    }
    cmCtrl.current?.abort(); cmCtrl.current = null;
  }, [patch]);

  const loadIssues = useCallback(() => {
    ghCtrl.current?.abort();
    cmCtrl.current?.abort(); cmCtrl.current = null;
    const ctrl = new AbortController(), seq = ++seqRef.current, reqAuth = authSig;
    ghCtrl.current = ctrl;
    patch('github', p => ({ ...p, seq, cm: {}, gh: { ...(p.gh || {}), loading: true } }));
    data.readNewWorkIssues(null, ctrl.signal).then(r => {
      if (ghCtrl.current === ctrl) ghCtrl.current = null;
      if (ctrl.signal.aborted || r.aborted || seqRef.current !== seq) return;
      const err = r.ok ? null : r.body?.error || null;
      patch('github', p => ({ ...p, gh: { loading: false, auth: reqAuth, error: err,
        data: r.ok ? r.body : { state: r.body?.state || 'unreachable', repo: p.gh?.data?.repo ?? null, signInHelps: err === 'cancelled', message: r.body?.message || null } } }));
    });
  }, [data.readNewWorkIssues, authSig, patch]);

  useEffect(() => {
    if (draft.mode !== 'github' || data.githubSession === null || g.gh?.loading) return;
    if (g.gh?.data?.state === 'credential_rejected' || g.gh?.error === 'cancelled') return;
    if (!g.gh || (authSig.startsWith('in:') && g.gh.auth !== authSig)) loadIssues();
  }, [draft.mode, data.githubSession, authSig, g.gh, loadIssues]);

  const { all: allIssues, list: visIssues, selected: selIssue } = filterIssues(g);

  useEffect(() => {
    const num = selIssue?.number;
    if (draft.mode !== 'github' || g.gh?.loading || !num) return;
    const cur = g.cm?.[num];
    if (cur && cur.seq === g.seq && !cur.loading) return;
    cmCtrl.current?.abort();
    const ctrl = new AbortController(), seq = g.seq;
    cmCtrl.current = ctrl;
    patch('github', p => ({ ...p, cm: { ...p.cm, [num]: { seq, loading: true } } }));
    data.readNewWorkIssues(num, ctrl.signal).then(r => {
      if (cmCtrl.current === ctrl) cmCtrl.current = null;
      if (ctrl.signal.aborted || r.aborted) return;
      patch('github', p => (p.seq !== seq ? p : {
        ...p, cm: { ...p.cm, [num]: { seq, loading: false, ...(r.ok ? { data: r.body } : { err: r.body?.message || 'Unavailable.' }) } },
      }));
    });
  }, [draft.mode, g.gh?.loading, selIssue?.number, g.seq, data.readNewWorkIssues, patch]);

  useEffect(() => {
    const b = dlgRef.current;
    if (b) { if (shipDlg && !b.open) b.showModal(); if (!shipDlg && b.open) b.close(); }
  }, [shipDlg]);

  const targets = useMemo(() => targetsFor(rows), [rows]);
  const chosen = targets.find(t => t.value === draft.problem.targetKey) || targets[0], isFlag = Boolean(chosen.target);
  const blocker = lifecycleBlocker(data, hasUnconfirmed(data, draft));
  const isDone = k => {
    const f = data.needs, a = draft[k].attempt;
    if (!a || a.auth !== authorityKey(f)) return false;
    // Dude's answer ends a draft. An Epic that Dude couldn't save stays open, so that the user can change it.
    if (a.ack) return k === 'epic' ? capFor(a, f)?.receipt?.acknowledgment?.outcome === 'applied' : !capUnc(capFor(a, f));
    const s = a.status === 'sent' ? subFor(a, f) : null;
    return s?.phase === 'sent' || s?.phase === 'settled';
  };

  const res = g.gh?.data ?? null, loading = Boolean(g.gh?.loading), live = res?.state === 'ok';
  const man = g.manual.trim() ? parseRef(g.manual, res?.repo ?? null) : null;
  const issueRef = live ? (selIssue && res?.repo ? `${res.repo.fullName}#${selIssue.number}` : null) : (man && !man.err ? man.raw : null);

  const whyFor = k => {
    const s = draft[k];
    if (s.attempt?.status === 'sending') return 'Sending…';
    if (blocker) return `${blocker.text} Your draft stays here.`;
    if (k === 'epic') {
      return !s.name.trim() ? 'Name the Epic first.' : nameProblem(s, rows) ? 'Fix the name first.' : textProblem(s.goal) || textProblem(s.scenarios) ? 'Shorten the text first.'
        : planProblem(planOf(s.features, rows, links));
    }
    if (k !== 'github' && s.up) return 'Uploading…';
    if (k === 'describe') return s.text.trim() ? '' : 'Describe the work first.';
    if (k === 'problem') return s.text.trim() ? '' : 'Describe the problem first.';
    if (loading || !res) return 'Loading open issues…';
    if (live) return selIssue ? '' : 'Choose an issue first.';
    return !g.manual.trim() ? 'Enter one issue reference first.' : man?.err ? 'Fix the issue reference first.' : '';
  };
  const dwWhy = whyFor('describe'), ghWhy = whyFor('github'), prWhy = whyFor('problem'), epWhy = whyFor('epic');

  const payloadFor = (k, action) => {
    if (k === 'github') return { mode: 'github_issue', action: action || g.attempt?.action || 'brainstorm', issueRef };
    if (k === 'epic') {
      const { name, goal, scenarios, features } = epic;
      return { mode: 'plan_epic', action: 'save', name: name.trim(), features: featuresFor(planOf(features, rows, links)),
        ...(goal.trim() ? { goal } : {}), ...(scenarios.trim() ? { testScenarios: scenarios } : {}) };
    }
    const s = draft[k], a = action || (s.attempt?.action === 'save' ? 'save' : null);
    const atts = s.att.map(x => (x.kind === 'upload' ? { kind: 'upload', attachmentId: x.id } : { kind: 'repo_path', path: x.path }));
    return {
      ...(k === 'describe' ? { mode: 'describe_work', action: a || 'brainstorm' }
        : isFlag ? { mode: 'problem_flag', action: 'flag', target: chosen.target }
          : { mode: 'problem_standalone', action: a || 'submit' }),
      text: s.text, ...(atts.length ? { attachments: atts } : {}),
    };
  };

  const send = async (k, action) => {
    if (whyFor(k) || (k === 'github' && !issueRef)) return;
    if (k === 'github') setShipDlg(false);
    const body = payloadFor(k, action), maxBytes = data.needs?.limits?.textBytes ?? 32768;
    if (body.text && new TextEncoder().encode(body.text).length > maxBytes) {
      setTxErr(`Exceeds ${maxBytes}-byte limit.`);
      return;
    }
    setTxErr('');
    const ack = body.mode === 'describe_work' || body.action === 'save', sendAuth = authorityKey(data.needs);
    patch(k, p => ({ ...p, attempt: { auth: sendAuth, status: 'sending', mode: body.mode, action: body.action, receiptId: null, ack } }));
    const r = await data.submitNewWork(body);
    patch(k, p => ({ ...p, attempt: { ...r, auth: sendAuth, mode: r.mode || body.mode, action: r.action || body.action, ack, body } }));
  };

  const reset = k => patch(k, k === 'github' ? p => ({ ...p, manual: '', attempt: null })
    : k === 'problem' ? { ...EMPTY_SCOPE, targetKey: 'standalone' } : k === 'epic' ? EMPTY_EPIC : { ...EMPTY_SCOPE });

  const onOptKey = (e, idx) => {
    const last = visIssues.length - 1;
    if (last < 0) return;
    const next = { Enter: idx, ' ': idx, ArrowDown: Math.min(last, idx + 1), ArrowUp: Math.max(0, idx - 1), Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const num = visIssues[next].number;
    patch('github', p => ({ ...p, sel: num }));
    if (next !== idx) requestAnimationFrame(() => listRef.current?.querySelector(`[data-gh-option="${num}"]`)?.focus());
  };

  const fb = !live && res ? fbMeta(res, signedIn) : null;
  const ftr = { blocker, data, rows, onInbox, onCancel, onOpenItem };
  const dwDone = isDone('describe'), ghDone = isDone('github'), prDone = isDone('problem'), epDone = isDone('epic');
  // What Dude has got, or may have got, stays as it was sent.
  const epSent = epDone || (epic.attempt?.status !== 'sending' && isUnconfirmed(epic.attempt, data.needs));
  const paste = (k, done) => e => pasteImages(e, draft[k], done, data, u => patch(k, u));

  const textMode = (k, done, why, label, rowN, ph, hint, capStore, resetLabel, actions) => {
    const err = draft.mode === k ? txErr : '', tid = `${ids}-${k}`;
    return <>
      <Field invalid={Boolean(err)}>
        <FieldLabel htmlFor={tid} className="dude-subheading">{label}</FieldLabel>
        <Textarea id={tid} rows={rowN} value={draft[k].text} readOnly={done} aria-invalid={err ? 'true' : undefined}
          placeholder={ph} onChange={e => { setTxErr(''); patch(k, p => ({ ...p, text: e.target.value, savedNotice: '', attempt: clearRef(p.attempt) })); }} />
        <FieldDescription>{hint}</FieldDescription>
        {err && <FieldError>{err}</FieldError>}
      </Field>
      <Attachments scope={k} st={draft[k]} locked={done} data={data} capStore={capStore} onPatch={u => patch(k, u)} onAnnotate={onAnnotate} />
      <ModeFooter {...ftr} whyId={`${tid}w`} done={done} why={why} attempt={draft[k].attempt} resetLabel={resetLabel}
        onReset={() => reset(k)} payload={payloadFor(k)} actions={actions} />
    </>;
  };

  return <div className="dude-nw" data-new-work="" data-new-work-mode={draft.mode}>
    <Tabs value={draft.mode} onValueChange={v => {
      if (v) {
        setTxErr('');
        onChange(p => ({ ...p, mode: v, describe: { ...p.describe, savedNotice: '' }, problem: { ...p.problem, savedNotice: '' } }));
      }
    }}>
      <TabsList variant="segmented" aria-label="New work type" className="dude-nw-seg">
        <TabsTrigger value="describe"><Ico n="defined" data-icon="inline-start" />Describe work</TabsTrigger>
        <TabsTrigger value="github"><CircleDot data-icon="inline-start" aria-hidden="true" />GitHub issue</TabsTrigger>
        <TabsTrigger value="problem"><Ico n="flag" data-icon="inline-start" />Report a problem</TabsTrigger>
        <TabsTrigger value="epic"><Ico n="epic" data-icon="inline-start" />Plan an Epic</TabsTrigger>
      </TabsList>

      <TabsContent value="describe" className="flex flex-col gap-4 min-w-0 pt-1" data-base-capture="" onPaste={paste('describe', dwDone)}>
        {textMode('describe', dwDone, dwWhy, 'Describe the work', 6,
          'Describe what you want to build, fix, or change in your own words.',
          'Your exact text is carried unchanged to Dude.',
          <>stored in <code>{ATT_DIR}</code></>, 'Describe more work', <>
            <ActBtn variant="default" why={dwWhy} whyId={`${ids}-describew`} I={MessageSquare} onClick={() => send('describe', 'brainstorm')}>Brainstorm with Dude</ActBtn>
            <ActBtn why={dwWhy} whyId={`${ids}-describew`} I={Save} onClick={() => send('describe', 'save')}>Save for later</ActBtn>
          </>)}
      </TabsContent>

      <TabsContent value="github" className="flex flex-col gap-4 min-w-0 pt-1" data-new-work-github="">
        <div className="dude-nw-gh-bar">
          <span className="inline-flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="dude-quiet">{res?.state === 'non_github_host' ? 'Remote' : 'Repository'}</span>
            {res?.repo?.fullName ? <code className="dude-code font-semibold">{res.repo.fullName}</code>
              : res?.state === 'non_github_host' ? <><code className="dude-code font-semibold">{res.host}</code><Badge variant="secondary">Not github.com</Badge></>
                : res?.state === 'no_github_remote' ? <span>No Git remote</span>
                  : <span className="dude-quiet">{loading || !res ? 'Loading…' : 'Unavailable'}</span>}
          </span>
          <Badge variant={signedIn ? 'outline' : 'secondary'} className={cn('dude-nw-gh-badge', !signedIn && 'border-dashed')}>
            {signedIn ? <><Check aria-hidden="true" />Signed in as @{login} (repo scope)</> : 'Anonymous public read (60 req/hr)'}
          </Badge>
          <span className="dude-nw-gh-bar-actions">
            {!signedIn && (live || fb?.signInHelps) && <Button size="sm" onClick={onAccounts}><User data-icon="inline-start" aria-hidden="true" />Settings &gt; Accounts</Button>}
            <Button size="sm" disabled={loading} onClick={loadIssues}><RefreshCw data-icon="inline-start" aria-hidden="true" />Refresh</Button>
          </span>
        </div>

        {(loading || !res) && <Spinner size="xs" label="Loading open issues…" />}

        {!loading && live && <>
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Input type="search" className="dude-nw-gh-filter" value={g.q} autoComplete="off" spellCheck={false}
              placeholder="Filter by #number, title, label, or author"
              aria-label="Filter by #number, title, label, or author"
              aria-controls={`${ids}-ghl`} aria-describedby={`${ids}-ghc`}
              onChange={e => patch('github', p => ({ ...p, q: e.target.value }))} />
            <span id={`${ids}-ghc`} className="dude-eyebrow" role="status">
              {g.q.trim() ? `${visIssues.length} of ${plural(allIssues.length, 'open issue')} match` : plural(allIssues.length, 'open issue')}
            </span>
            {!docked && <Button size="sm" disabled={!selIssue} onClick={onOpenContext}><PanelRight data-icon="inline-start" aria-hidden="true" />Preview issue</Button>}
          </div>
          {visIssues.length > 0 ? <div ref={listRef} id={`${ids}-ghl`} role="listbox" className="dude-nw-gh-list" aria-label={`Open issues in ${res.repo.fullName}`}>
            {visIssues.map((it, idx) => {
              const sel = selIssue?.number === it.number;
              return <div key={it.number} role="option" data-gh-option={it.number} className="dude-nw-gh-opt"
                aria-selected={sel} tabIndex={sel ? 0 : -1}
                onClick={() => patch('github', p => ({ ...p, sel: it.number, attempt: clearRef(p.attempt) }))}
                onKeyDown={e => onOptKey(e, idx)}>
                <span className="inline-flex mt-0.5 text-success" aria-hidden="true"><CircleDot className="size-4" /></span>
                <span className="flex flex-col gap-1 min-w-0">
                  <span className="break-words"><span className="dude-num">#{it.number}</span> {it.title}</span>
                  <span className="dude-meta">
                    {(it.labels || []).map(l => <Badge key={l.name} variant="secondary">{l.name}</Badge>)}
                    {it.author && <span>@{it.author}</span>}
                    {it.createdAt && <span>opened <When at={it.createdAt} /></span>}
                    <span className="inline-flex items-center gap-1"><MessageSquare className="size-3.5" aria-hidden="true" />{it.comments}<span className="dude-visually-hidden"> comments</span></span>
                  </span>
                </span>
                {sel && <Badge variant="brand" className="dude-nw-gh-sel"><Check aria-hidden="true" />Selected</Badge>}
              </div>;
            })}
          </div> : <div className="flex flex-wrap items-center gap-2">
            <span className="dude-eyebrow">{allIssues.length ? `No open issues match "${g.q.trim()}".` : `No open issues in ${res.repo.fullName}.`}</span>
            {g.q.trim() && <Button size="sm" onClick={() => patch('github', p => ({ ...p, q: '' }))}>Clear filter</Button>}
          </div>}
          <Eye>PRs aren&apos;t listed. Selecting an issue doesn&apos;t start work.</Eye>
          {selIssue && <Eye>Selected: <b>#{selIssue.number}</b> {selIssue.title}</Eye>}
        </>}

        {!loading && fb && <>
          <Notice intent="warning" title={fb.title}>
            <div className="flex flex-col gap-1 min-w-0">
              <span>{fb.text}</span>
              {fb.signInHelps && <div><Button size="sm" onClick={onAccounts}><User data-icon="inline-start" aria-hidden="true" />Open Settings &gt; Accounts</Button></div>}
              <span className="dude-eyebrow">Read-only until GitHub responds.</span>
            </div>
          </Notice>
          <Field invalid={Boolean(man?.err)}>
            <FieldLabel htmlFor={`${ids}-ghm`}>Issue reference</FieldLabel>
            <Input id={`${ids}-ghm`} type="text" autoComplete="off" spellCheck={false} readOnly={ghDone}
              value={g.manual} aria-invalid={man?.err ? 'true' : undefined}
              placeholder={`${res?.repo?.fullName ? '#123, ' : ''}owner/repo#123, or issue URL`}
              onChange={e => patch('github', p => ({ ...p, manual: e.target.value, attempt: clearRef(p.attempt) }))} />
            <FieldDescription>One issue only. {REF_HINT}</FieldDescription>
            {man?.err && <FieldError>{man.err}</FieldError>}
            {man && !man.err && <Eye role="status">Ready: <code className="dude-code">{man.ref}</code></Eye>}
          </Field>
        </>}

        <ModeFooter {...ftr} whyId={`${ids}-ghw`} done={ghDone} why={ghWhy} attempt={g.attempt}
          resetLabel="Pick another issue" onReset={() => reset('github')} payload={payloadFor('github')}
          actions={<>
            <ActBtn variant="default" why={ghWhy} whyId={`${ids}-ghw`} I={MessageSquare} onClick={() => send('github', 'brainstorm')}>Brainstorm this issue</ActBtn>
            <ActBtn why={ghWhy} whyId={`${ids}-ghw`} aria-haspopup="dialog" ico="play" onClick={() => !ghWhy && setShipDlg(true)}>Fix / Ship issue</ActBtn>
            <ActBtn why={ghWhy} whyId={`${ids}-ghw`} I={Save} onClick={() => send('github', 'save')}>Save for later</ActBtn>
          </>} />

        <dialog ref={dlgRef} aria-labelledby={`${ids}-shh`} aria-describedby={`${ids}-shd`} className="dude-confirm" onClose={() => setShipDlg(false)}>
          {shipDlg && <>
            <h2 id={`${ids}-shh`}>Confirm: Fix / Ship issue</h2>
            <div id={`${ids}-shd`} className="flex flex-col gap-2 min-w-0">
              <p><code className="dude-code">{issueRef}</code> goes to Dude with Fix / Ship and may start right away.</p>
              <p className="dude-quiet">Cancel changes nothing.</p>
              {ghWhy && <p className="dude-why"><AlertTriangle className="size-4 shrink-0" aria-hidden="true" />{ghWhy}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button onClick={() => setShipDlg(false)}>Cancel</Button>
              <ActBtn variant="default" why={ghWhy} onClick={() => send('github', 'ship')}>Fix / Ship issue</ActBtn>
            </div>
          </>}
        </dialog>
      </TabsContent>

      <TabsContent value="problem" className="flex flex-col gap-4 min-w-0 pt-1" data-new-work-problem="" onPaste={paste('problem', prDone)}>
        <Field disabled={prDone}>
          <FieldLabel id={`${ids}-prl`} htmlFor={`${ids}-prt`}>Affects existing work?</FieldLabel>
          <Select items={targets} value={chosen.value} disabled={prDone}
            onValueChange={v => v != null && patch('problem', p => ({ ...p, targetKey: v, attempt: clearRef(p.attempt) }))}>
            <SelectTrigger id={`${ids}-prt`} aria-labelledby={`${ids}-prl`}><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              {targets.map(t => <SelectItem key={t.value} value={t.value} label={t.label}>{t.label}</SelectItem>)}
            </SelectGroup></SelectContent>
          </Select>
        </Field>
        <Notice intent="info" title={isFlag ? `Flags ${chosen.label}` : 'Standalone problem'}>
          {isFlag ? FLAG_NOTE(chosen.folder) : STANDALONE_NOTE}
        </Notice>
        {textMode('problem', prDone, prWhy, "What's broken or blocked?", 5,
          'What happened, what you expected, and where.',
          'Plain words are enough; no need to classify.',
          isFlag ? <>stored in <code>{attPath(chosen.folder)}</code></> : <>session-temp or <code>{ATT_DIR}</code> when saved</>,
          'Report another problem',
          isFlag
            ? <ActBtn variant="default" why={prWhy} whyId={`${ids}-problemw`} ico="flag" onClick={() => send('problem', 'flag')}>Flag problem</ActBtn>
            : <>
              <ActBtn variant="default" why={prWhy} whyId={`${ids}-problemw`} I={MessageSquare} onClick={() => send('problem', 'submit')}>Submit to Dude</ActBtn>
              <ActBtn why={prWhy} whyId={`${ids}-problemw`} I={Save} onClick={() => send('problem', 'save')}>Save for later</ActBtn>
            </>)}
      </TabsContent>

      <TabsContent value="epic" className="flex flex-col gap-4 min-w-0 pt-1" data-new-work-epic="">
        <EpicFields epic={epic} rows={rows} links={links} locked={epSent} shown={contextShown}
          onChange={u => patch('epic', p => { const next = u(p); return { ...next, attempt: clearRef(next.attempt) }; })} />
        {/* In the other tabs, the pane on the right says this. Here, it has the diagram. */}
        {!epDone && <Eye>Dude saves the Epic and its new features under Captured, and no work starts yet.</Eye>}
        <ModeFooter {...ftr} whyId={`${ids}-epicw`} done={epDone} why={epWhy} attempt={epic.attempt} resetLabel="Plan another Epic"
          onReset={() => reset('epic')} payload={epSent ? epic.attempt.body : payloadFor('epic')}
          actions={<ActBtn variant="default" why={epWhy} whyId={`${ids}-epicw`} ico="epic" onClick={() => send('epic', 'save')}>Create Epic</ActBtn>} />
      </TabsContent>
    </Tabs>
  </div>;
}

export function NewWorkContext({ draft, rows, links, data, onAccounts }) {
  if (draft.mode === 'epic') return <EpicOrder epic={draft.epic} rows={rows} links={links} />;
  if (draft.mode === 'github') {
    const g = draft.github, res = g.gh?.data ?? null;
    if (g.gh?.loading || !res) return <Pane><Spinner size="xs" label="Loading preview…" /></Pane>;
    if (res.state === 'ok') {
      const { selected } = filterIssues(g);
      if (!selected) return <Pane><Eye>No issue selected.</Eye></Pane>;
      const repo = res.repo, url = repo ? ghUrl(repo.owner, repo.repo, selected.number) : null;
      const cm = g.cm?.[selected.number], comments = cm?.data?.state === 'ok' && Array.isArray(cm.data.comments) ? cm.data.comments : [];
      const cmErr = cm?.err || (cm?.data && cm.data.state !== 'ok' ? cm.data.message : '');
      return <>
        <Pane>
          <div className="flex flex-wrap items-center gap-2"><span className="dude-code font-semibold">#{selected.number}</span><Badge variant="success">Open</Badge></div>
          <h3 className="m-0 font-semibold break-words">{selected.title}</h3>
          <Eye>{repo?.fullName}{selected.author ? ` · @${selected.author}` : ''}{selected.createdAt && <> · <When at={selected.createdAt} /></>} · {plural(selected.comments, 'comment')}</Eye>
          {selected.labels?.length > 0 && <div className="flex flex-wrap gap-1.5">{selected.labels.map(l => <Badge key={l.name} variant="secondary">{l.name}</Badge>)}</div>}
        </Pane>
        <Pane h="Description">
          {selected.body.trim() ? <Markdown text={selected.body} allowLinks={false} /> : <Eye>No description.</Eye>}
          <Eye>Links/images stay plain text.</Eye>
        </Pane>
        <Pane h={`Latest comments${comments.length ? ` (${comments.length} of ${selected.comments})` : ''}`}>
          {cm?.loading ? <Spinner size="xs" label="Loading comments…" />
            : cmErr ? <Eye>{cmErr}</Eye>
              : comments.length ? <ul className="dude-nw-list dude-nw-comments">
                {comments.map(c => <li key={c.id}>
                  <Eye><b>{c.author ? `@${c.author}` : 'GitHub user'}</b>{c.createdAt && <> · <When at={c.createdAt} /></>}</Eye>
                  <Markdown text={c.body || ''} allowLinks={false} />
                </li>)}
              </ul> : <Eye>No comments yet.</Eye>}
        </Pane>
        {url && <Pane h="On GitHub"><p><GitHubLink url={url} className="dude-nw-ext-link" /></p></Pane>}
      </>;
    }
    const fb = fbMeta(res, data.githubSession?.state === 'signed_in');
    const man = g.manual.trim() ? parseRef(g.manual, res.repo ?? null) : null;
    return <>
      <Pane h={fb.title}>
        <Eye>Preview unavailable.</Eye>
        {fb.signInHelps && <Button size="sm" className="self-start shrink-0" onClick={onAccounts}><User data-icon="inline-start" aria-hidden="true" />Open Settings &gt; Accounts</Button>}
      </Pane>
      <Pane h="Manual reference">
        {!man ? <Eye>None.</Eye> : man.err ? <Eye>{man.err}</Eye>
          : <><span className="dude-code">{man.ref}</span>{man.url && <p><GitHubLink url={man.url} className="dude-nw-ext-link" /></p>}</>}
      </Pane>
    </>;
  }
  const annotateNote = <>Double-click a screenshot or choose <b>Annotate</b> to mark up or redact it before sending. Saving replaces the staged image in place. Text files and repo paths aren&apos;t annotated.</>;
  if (draft.mode === 'problem') {
    const t = targetsFor(rows), chosen = t.find(x => x.value === draft.problem.targetKey) || t[0], flag = Boolean(chosen.target);
    return <>
      {[['Standalone problem', STANDALONE_NOTE],
        [<>Existing work item (<code>@dude flag</code>)</>, FLAG_NOTE('')],
        ['Annotate screenshots', annotateNote],
        ['Plain words', 'Plain words are enough; no need to classify.'],
      ].map(([h, b], i) => <Pane key={i} h={h}><Eye>{b}</Eye></Pane>)}
      <Pane h="Current choice">
        <dl className="dude-font-report">
          <dt>Affects</dt><dd>{chosen.label}</dd>
          <dt>Route</dt><dd>{flag ? <><code>@dude flag</code> (diagnosis only)</> : 'Standalone or Save for later'}</dd>
          <dt>Uploads</dt><dd>{flag ? <code>{attPath(chosen.folder)}</code> : <>Session-temp; <code>{ATT_DIR}</code> if saved</>}</dd>
        </dl>
      </Pane>
    </>;
  }
  return [
    ['Actions', <><b>Brainstorm with Dude</b> continues in chat; <b>Save for later</b> keeps it under Captured.</>],
    ['Cancel', 'Your draft stays here.'],
    ['Attachments', <>Uploads commit to <code>{ATT_DIR}</code>; repo files are not copied.</>],
    ['Annotate screenshots', annotateNote],
    ['After you send', 'Saved appears only after Dude confirms it and Canvas reads it back.'],
  ].map(([h, b], i) => <Pane key={i} h={h}><Eye>{b}</Eye></Pane>);
}
