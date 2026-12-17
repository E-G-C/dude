import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft, CheckCircle2, EyeOff, MessageSquare, Plus, Redo2, RefreshCw, Save, Trash2, Undo2, X,
} from 'lucide-react';
import { Badge } from './components/ui/badge.jsx';
import { Button } from './components/ui/button.jsx';
import {
  Drawer, DrawerBody, DrawerClose, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle,
} from './components/ui/dialog.jsx';
import { Field, FieldLabel } from './components/ui/field.jsx';
import { Input } from './components/ui/input.jsx';
import { Notice } from './components/ui/notice.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { Textarea } from './components/ui/textarea.jsx';
import { cn } from './lib/utils.js';
import { plural } from './diagrams.jsx';
import { fmtBytes } from './new-work.jsx';
import { FloatingPalette, REVIEW_TOOLS, useToolsPalette } from './review.jsx';

const IMAGE_EDITOR_ENTRY = '/review/image-editor.mjs';
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_DRAFT_BYTES = 10 * 1024 * 1024;
const ATT_TOOLS = [REVIEW_TOOLS[0], ['redact', 'Redact', EyeOff, 'R'], ...REVIEW_TOOLS.slice(1)];
const LABELS = Object.fromEntries(ATT_TOOLS.map(([id, label]) => [id, label]));
const HINTS = {
  select: 'Click, drag, resize, or double-click a mark to edit.',
  redact: 'Drag an opaque mask; saving removes pixels underneath.',
  comment: 'Click to place a numbered pin; double-click to edit.',
  box: 'Drag to draw (Shift for square); selected border moves.',
  circle: 'Drag to draw (Shift for circle); selected ring moves.',
  arrow: 'Drag from point to tail; drag ends to adjust.',
  line: 'Drag between endpoints (Shift snaps to 45°).',
  highlight: 'Drag to tint an area.',
};
const SAVE_ERR = {
  file_too_large: ['Too large to save', 'Exceeds the 4 MiB per-image limit.'],
  update_in_progress: ["Can't save during an update", 'Try again when the update finishes.'],
  new_session_required: ['Restart required', 'Start a new session to save changes.'],
  unknown_attachment: ['Attachment no longer staged', 'Return to New work and re-attach this image.'],
  staging_limit_reached: ['Staging limit reached', 'Remove unused uploads in New work and try again.'],
  restart_required: ['Extension restart required', 'Restart the Copilot app or session.'],
  identity_mismatch: ['Workspace changed', 'Return to New work to check your draft.'],
  intake_unavailable: ['Session unavailable', 'Reconnect to Dude and try again.'],
  connection_lost: ['Connection interrupted', 'Try saving again.'],
  export_failed: ["Couldn't create the image", 'Could not encode the annotated image.'],
};
const errFor = (code, msg) => {
  const [title, fallback] = SAVE_ERR[code] || ["Couldn't save image", 'Could not replace this staged image.'];
  return { title, body: msg || fallback };
};
const toolNoun = t => (t === 'redact' ? 'redaction' : t === 'comment' ? 'comment pin' : t);

/**
 * Focused Attachment Image Annotation workspace for Canvas `New work`.
 * Dynamically imports `/review/image-editor.mjs` outside `app.js` and keeps
 * editing strictly on session-staged `New work` image uploads.
 */
export function AttachmentEditor({ scope, item, otherBytes, theme, data, onSaved, onCancel }) {
  const polarity = theme === 'dark' ? 'dark' : 'light';
  const ids = useId(), saveHint = useId();
  const section = useRef(null), host = useRef(null), band = useRef(null), palette = useRef(null);
  const editor = useRef(null), modRef = useRef(null), saveCtrl = useRef(null), savingRef = useRef(false);
  const backBtn = useRef(null), commentsBtn = useRef(null), closeDrawerBtn = useRef(null), listRef = useRef(null);
  const commentEl = useRef(null), x1El = useRef(null), dlgRef = useRef(null), keepBtn = useRef(null);
  const drawerRet = useRef(null), closeRet = useRef(null), pendingCaret = useRef(null), openFocus = useRef(null);
  const polarityRef = useRef(polarity);
  polarityRef.current = polarity;

  const [phase, setPhase] = useState('loading');
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState(null);
  const [loadErr, setLoadErr] = useState(null);
  const [saveErr, setSaveErr] = useState(null);
  const [notice, setNotice] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  const ready = Boolean(state?.ready) && (phase === 'ready' || phase === 'saving');
  const saving = phase === 'saving';
  const busy = !ready || saving;
  const annotations = state?.annotations || [];
  const count = annotations.length;
  const numbered = modRef.current ? modRef.current.numberedAnnotations(annotations) : [];
  const selEntry = numbered.find(e => e.annotation.id === state?.selectedId) || null;
  const sel = selEntry?.annotation || null;
  const paletteState = useToolsPalette(band, palette, ready, 'attToolsOffset');

  const openDrawer = useCallback((kind = null, ret = null) => {
    if (savingRef.current) return;
    paletteState.setToolsMenu(false);
    drawerRet.current = ret || commentsBtn.current;
    openFocus.current = kind;
    setDrawerOpen(true);
  }, [paletteState.setToolsMenu]);

  const requestClose = useCallback(src => {
    if (savingRef.current) return;
    if (editor.current?.getState().dirty) {
      paletteState.setToolsMenu(false);
      closeRet.current = src === 'cancel' ? document.activeElement
        : src === 'escape' ? host.current?.querySelector('.dude-review-overlay') || backBtn.current : backBtn.current;
      setDiscardOpen(true);
      return;
    }
    onCancel();
  }, [onCancel, paletteState.setToolsMenu]);
  const closeReqRef = useRef(requestClose);
  closeReqRef.current = requestClose;

  useEffect(() => {
    backBtn.current?.focus({ preventScroll: true });
    return () => { saveCtrl.current?.abort(); };
  }, []);

  useEffect(() => {
    let off = false, mounted = null;
    setPhase('loading'); setState(null); setLoadErr(null); setSaveErr(null); setNotice(null);
    const url = data.attachmentContentUrl(item.id, item.rev || 0);
    void import(IMAGE_EDITOR_ENTRY).then(mod => {
      if (off || !host.current) return;
      modRef.current = mod;
      mounted = mod.mountImageEditor(host.current, {
        imageUrl: url, imageName: item.name, theme: polarityRef.current,
        onChange: next => {
          if (off) return;
          setState(next);
          if (next.ready) { setPhase(c => (c === 'saving' ? c : 'ready')); setLoadErr(null); }
          else if (next.error?.code === 'image_load_failed') { setPhase('load-error'); setLoadErr(next.error.message); }
        },
        onMessage: msg => {
          if (off || !msg) return;
          if (msg.code === 'image_load_failed') { setPhase('load-error'); setLoadErr(msg.message); return; }
          if (['image_comment_open', 'image_comment_added', 'image_geometry_open'].includes(msg.code)) {
            openDrawer(msg.code === 'image_geometry_open' ? 'x1' : 'comment', host.current?.querySelector('.dude-review-overlay'));
            return;
          }
          setNotice({ error: Boolean(msg.error), message: msg.message });
        },
        onRequestClose: () => { if (!off) closeReqRef.current('escape'); },
      });
      editor.current = mounted;
    }, () => { if (!off) { setPhase('load-error'); setLoadErr('Could not load the image annotation module.'); } });
    return () => { off = true; mounted?.dispose(); if (editor.current === mounted) editor.current = null; };
  }, [item.id, item.name, item.rev, retryKey, data.attachmentContentUrl, openDrawer]);

  useEffect(() => {
    const el = host.current?.querySelector('.dude-review-engine');
    if (el) el.style.colorScheme = polarity;
  }, [polarity]);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (discardOpen && !dlg.open) { dlg.showModal(); keepBtn.current?.focus({ preventScroll: true }); }
    else if (!discardOpen && dlg.open) dlg.close();
  }, [discardOpen]);

  const flushCaret = useCallback(() => {
    const p = pendingCaret.current;
    if (!p || !drawerOpen || !sel || p.id !== sel.id) return;
    if (sel.tool === 'redact') { pendingCaret.current = null; return; }
    const node = commentEl.current;
    if (!node?.isConnected) return;
    modRef.current?.restoreCaret?.(node, p.caret, p.id, 'comment');
    if (!node.disabled) { pendingCaret.current = null; node.focus({ preventScroll: true }); }
  }, [drawerOpen, sel]);

  useEffect(() => {
    if (!drawerOpen) { pendingCaret.current = null; openFocus.current = null; return; }
    const kind = openFocus.current; openFocus.current = null;
    if (sel && sel.tool !== 'redact' && (kind === 'comment' || (!kind && state?.caret?.id === sel.id))) {
      pendingCaret.current = { id: sel.id, caret: state?.caret || null };
    } else if (sel?.tool === 'redact' && (kind === 'x1' || kind === 'comment')) {
      requestAnimationFrame(() => x1El.current?.focus({ preventScroll: true }));
    }
  }, [drawerOpen]);

  useEffect(() => { flushCaret(); }, [drawerOpen, ready, sel?.id, flushCaret]);
  useEffect(() => {
    if (drawerOpen && sel) listRef.current?.querySelector(`[data-annotation-id="${CSS.escape(sel.id)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [drawerOpen, sel?.id]);

  const cmd = action => { try { return editor.current?.command(action) ?? null; } catch { return null; } };
  const remember = (el, id) => {
    if (busy || !modRef.current?.rememberCaret || pendingCaret.current?.id === id) return;
    cmd({ type: 'caret', caret: modRef.current.rememberCaret(el, id, 'comment') });
  };
  const closeDrawer = () => {
    setDrawerOpen(false);
    const t = drawerRet.current || commentsBtn.current;
    requestAnimationFrame(() => t?.focus({ preventScroll: true }));
  };
  const keepEditing = () => {
    setDiscardOpen(false);
    const t = closeRet.current || backBtn.current;
    requestAnimationFrame(() => t?.focus({ preventScroll: true }));
  };
  const commitCoord = (a, field, el) => {
    if (!el || busy) return;
    const raw = el.value;
    const v = raw === '' ? NaN : Number(raw);
    const next = Number.isFinite(v) && v !== a[field]
      ? cmd({ type: 'edit', id: a.id, changes: { [field]: v } })
      : null;
    const current = (next || editor.current?.getState?.())?.annotations?.find(item => item.id === a.id) || a;
    const display = String(Math.round(current[field]));
    if (el.value !== display) el.value = display;
  };

  const saveWhy = phase === 'loading' ? 'Wait for the image to load.'
    : phase === 'load-error' ? "The image didn't load."
      : saving ? 'Saving…' : !state?.dirty ? 'Add a mark or redaction first.' : '';

  const save = async () => {
    if (savingRef.current || saveWhy || !editor.current) return;
    savingRef.current = true; setPhase('saving'); setSaveErr(null); paletteState.setToolsMenu(false);
    const ctrl = new AbortController(); saveCtrl.current = ctrl;
    try {
      const snap = editor.current.getState();
      const { blob, mime } = await editor.current.exportImage({ maxBytes: MAX_IMAGE_BYTES });
      if (ctrl.signal.aborted) return;
      if (otherBytes + blob.size > MAX_DRAFT_BYTES) {
        setSaveErr({ title: 'Over the 10 MiB total',
          body: `Saving would bring draft uploads to ${fmtBytes(otherBytes + blob.size)}, over the 10 MiB per-draft upload limit.` });
        setPhase('ready'); return;
      }
      const res = await data.replaceNewWorkAttachment(item.id, blob, mime, ctrl.signal);
      if (ctrl.signal.aborted || res.aborted) return;
      if (!res.ok || !res.data?.attachmentId) {
        setSaveErr(errFor(res.error || res.body?.error, res.message || res.body?.message));
        setPhase('ready'); return;
      }
      const hasComments = snap.annotations.some(a => a.tool !== 'redact' && a.comment.trim().length > 0);
      onSaved(res.data, { count: snap.annotations.length, hasComments });
    } catch (e) {
      if (!ctrl.signal.aborted) { setSaveErr(errFor(e?.code || 'export_failed', e?.message)); setPhase('ready'); }
    } finally {
      if (saveCtrl.current === ctrl) saveCtrl.current = null;
      savingRef.current = false;
    }
  };

  const labelFor = e => (e.annotation.tool === 'redact' ? 'Redact' : `${e.number}. ${LABELS[e.annotation.tool] || e.annotation.tool}`);
  const activeTool = state?.tool || 'select';
  const noun = count === 1 ? 'annotation' : 'annotations';

  return <section ref={section} className="dude-review dude-att-editor"
    aria-labelledby={`${ids}-name`} data-att-editor="" data-att-tone={polarity}
    onKeyDown={e => {
      if (savingRef.current || e.defaultPrevented || host.current?.contains(e.target)
        || e.target?.closest?.('[data-slot="sheet-content"], [data-slot="menu-content"], [role="dialog"], dialog')) return;
      if (editor.current) editor.current.handleKeyDown(e);
      else if (e.key === 'Escape') { e.preventDefault(); requestClose('escape'); }
    }}>
    <header className="dude-review-bar dude-att-bar">
      <Button ref={backBtn} data-att-back="" className="shrink-0" disabled={saving} onClick={() => requestClose('back')}>
        <ArrowLeft data-icon="inline-start" aria-hidden="true" />Back to New work
      </Button>
      <div className="dude-att-id">
        <span className="dude-eyebrow">Annotate image · {scope === 'problem' ? 'Report a problem' : 'Describe work'} draft</span>
        <h1 id={`${ids}-name`} className="dude-review-prompt" tabIndex={-1}>{item.name}</h1>
        <div className="dude-att-meta">
          {ready && state.naturalWidth > 0 && <span>{state.naturalWidth} × {state.naturalHeight} px</span>}
          <span>{fmtBytes(item.bytes)} · Image</span>
          {count > 0
            ? <Badge variant="warning" className="dude-att-unsaved">Unsaved changes · {count}<span className="dude-visually-hidden"> {noun}</span></Badge>
            : ready ? <Badge variant="secondary">No changes</Badge> : null}
        </div>
      </div>
      <div className="dude-att-acts">
        <Button variant="ghost" size="icon-sm" disabled={busy || !state?.canUndo} focusableWhenDisabled
          aria-label="Undo" title="Undo (Ctrl/⌘ Z)" onClick={() => cmd({ type: 'undo' })}><Undo2 aria-hidden="true" /></Button>
        <Button variant="ghost" size="icon-sm" disabled={busy || !state?.canRedo} focusableWhenDisabled
          aria-label="Redo" title="Redo (Ctrl/⌘ Shift Z)" onClick={() => cmd({ type: 'redo' })}><Redo2 aria-hidden="true" /></Button>
        <Button ref={commentsBtn} size="sm" data-att-comments="" disabled={!ready || saving} focusableWhenDisabled
          aria-haspopup="dialog" aria-expanded={drawerOpen} onClick={() => openDrawer(null, commentsBtn.current)}>
          <MessageSquare data-icon="inline-start" aria-hidden="true" />Comments <span className="dude-count">{count}</span>
          <span className="dude-visually-hidden"> {noun}</span>
        </Button>
        <Button variant="ghost" size="sm" disabled={saving} onClick={() => requestClose('cancel')}>Cancel</Button>
        <Button variant="default" size="sm" data-att-save="" disabled={Boolean(saveWhy)} focusableWhenDisabled
          aria-describedby={saveWhy ? saveHint : undefined} title={saveWhy || 'Replace this staged image in place'}
          onClick={() => void save()}>
          {saving ? <Spinner size="xs" data-icon="inline-start" /> : <Save data-icon="inline-start" aria-hidden="true" />}
          {saving ? 'Saving…' : 'Save annotated image'}
        </Button>
        {saveWhy && <span id={saveHint} className="dude-visually-hidden">{saveWhy}</span>}
      </div>
    </header>

    <div className="dude-review-workspace">
      {saveErr && ready && <Notice role="alert" intent="error" title={saveErr.title}
        actions={<Button variant="ghost" size="xs" onClick={() => setSaveErr(null)}>Dismiss</Button>}>
        <div className="flex flex-col gap-1 min-w-0">
          <span>{saveErr.body}</span>
          <span className="dude-eyebrow">Nothing was replaced; your {plural(count, 'annotation')} stayed intact.</span>
        </div>
      </Notice>}

      <div ref={band} className="dude-canvas-band">
        <div ref={host} className="dude-engine-host" data-att-engine-host="" inert={saving || undefined} />
        {phase === 'loading' && <div className="dude-att-overlay-msg" role="status"><Spinner size="xs" label={`Loading ${item.name}…`} /></div>}
        {phase === 'load-error' && <div className="dude-att-overlay-msg">
          <Notice role="alert" intent="error" title="Couldn't load the image">
            <div className="flex flex-col gap-2 min-w-0">
              <span>{loadErr || `Couldn't read ${item.name} from session uploads. Nothing changed.`}</span>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={() => setRetryKey(k => k + 1)}><RefreshCw data-icon="inline-start" aria-hidden="true" />Try again</Button>
                <Button size="sm" variant="ghost" onClick={onCancel}>Back to New work</Button>
              </div>
            </div>
          </Notice>
        </div>}
        {ready && <FloatingPalette paletteRef={palette} sectionRef={section} active
          paletteState={paletteState} tools={ATT_TOOLS} selectedTool={activeTool}
          busy={busy} focusableWhenDisabled canUndo={Boolean(state?.canUndo)} canRedo={Boolean(state?.canRedo)}
          undoFocusable redoFocusable attrPrefix="att"
          onTool={tool => { setNotice(null); cmd({ type: 'tool', tool }); }}
          onUndo={() => cmd({ type: 'undo' })} onRedo={() => cmd({ type: 'redo' })} />}
      </div>

      {ready && <div className="dude-review-status dude-att-status" role="status">
        <span className="dude-eyebrow">{notice?.message || HINTS[activeTool]}</span>
        <span className="dude-eyebrow shrink-0">{state.naturalWidth} × {state.naturalHeight} px</span>
      </div>}
    </div>

    <Drawer open={drawerOpen && ready} onOpenChange={open => (open ? setDrawerOpen(true) : closeDrawer())}>
      <DrawerContent side="right" size="wide" container={section}
        initialFocus={() => (sel?.tool === 'redact' && x1El.current)
          || (sel?.tool !== 'redact' && commentEl.current) || closeDrawerBtn.current || true}
        finalFocus={false} className="dude-review-drawer" data-att-comments-drawer="">
        <DrawerHeader className="items-center">
          <DrawerTitle>Comments and geometry</DrawerTitle>
          <DrawerClose render={<Button ref={closeDrawerBtn} variant="subtle" size="icon-sm" aria-label="Close comments" />}>
            <X aria-hidden="true" />
          </DrawerClose>
        </DrawerHeader>
        <DrawerBody className="gap-4 pb-6 break-words">
          {numbered.length > 0 && <div role="list" ref={listRef} className="dude-annotation-list" aria-label="Annotations">
            {numbered.map((entry, idx) => {
              const a = entry.annotation, marked = a.id === sel?.id, isRed = a.tool === 'redact';
              const sub = isRed ? 'Opaque mask · no number' : (a.comment.trim() || 'No comment');
              const head = labelFor(entry);
              const pick = () => {
                if (busy) return;
                cmd({ type: 'select', id: a.id });
                if (isRed) requestAnimationFrame(() => x1El.current?.focus({ preventScroll: true }));
              };
              return <div key={a.id} role="listitem" tabIndex={0} data-annotation-id={a.id}
                className={cn('dude-annotation-item', marked && 'dude-annotation-item-selected')}
                aria-current={marked ? 'true' : undefined} aria-label={`${head}. ${sub}`}
                onClick={pick} onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); return; }
                  if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
                    e.preventDefault();
                    const els = [...(listRef.current?.querySelectorAll('[data-annotation-id]') ?? [])];
                    const n = e.key === 'Home' ? 0 : e.key === 'End' ? els.length - 1
                      : Math.max(0, Math.min(els.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1)));
                    els[n]?.focus();
                  }
                }}>
                <span className="flex flex-col gap-1 min-w-0 flex-1">
                  <span className={cn('font-semibold', marked && 'dude-annotation-selected-label')}>{head}</span>
                  <span className="dude-prose dude-eyebrow">{sub}</span>
                </span>
                {marked && <Badge variant="secondary" className="shrink-0">Selected</Badge>}
              </div>;
            })}
          </div>}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Button size="sm" data-att-add-center="" disabled={busy || activeTool === 'select'} focusableWhenDisabled
              aria-describedby={activeTool === 'select' ? `${ids}-aw` : undefined}
              onClick={() => {
                if (busy || activeTool === 'select') return;
                if (cmd({ type: 'addAtCenter' })?.selectedId) {
                  requestAnimationFrame(() => (activeTool === 'redact' ? x1El.current : commentEl.current)?.focus({ preventScroll: true }));
                }
              }}>
              <Plus data-icon="inline-start" aria-hidden="true" />
              {activeTool !== 'select' ? `Add ${toolNoun(activeTool)} at center` : 'Add at center'}
            </Button>
            {activeTool === 'select' && <span id={`${ids}-aw`} className="dude-eyebrow">Choose a drawing tool first (R, C, B, O, A, L, or H).</span>}
          </div>
          {sel ? <div className="flex flex-col gap-3 min-w-0" key={sel.id}>
            <div className="dude-selection-heading">
              <span className="font-semibold">Selected: {labelFor(selEntry)}</span>
              <Badge className="shrink-0" variant="secondary">Not saved yet</Badge>
            </div>
            {sel.tool === 'redact'
              ? <p className="dude-eyebrow">Opaque mask · no number. Redactions carry no comment.</p>
              : <Field disabled={busy || undefined} data-disabled={busy ? '' : undefined}>
                <FieldLabel htmlFor={`${ids}-${sel.id}-c`}>Comment (optional)</FieldLabel>
                <Textarea id={`${ids}-${sel.id}-c`} ref={n => {
                  commentEl.current = n;
                  if (n && pendingCaret.current?.id === sel.id) queueMicrotask(flushCaret);
                }} className="min-w-0 w-full" rows={3} value={sel.comment} disabled={busy}
                  onChange={e => cmd({ type: 'edit', id: sel.id, changes: { comment: e.target.value } })}
                  onSelect={e => remember(e.target, sel.id)} onBlur={e => remember(e.target, sel.id)}
                  onFocus={e => modRef.current?.restoreCaret?.(e.target, state?.caret, sel.id, 'comment')} />
              </Field>}
            <fieldset className="dude-att-geo">
              <legend>Position in image pixels (0–{state.naturalWidth} × 0–{state.naturalHeight})</legend>
              <div className="dude-geometry">
                {['x1', 'y1', ...(sel.tool === 'comment' ? [] : ['x2', 'y2'])].map(f => {
                  const cid = `${ids}-${sel.id}-${f}`;
                  return <Field key={f} disabled={busy || undefined} data-disabled={busy ? '' : undefined}>
                    <FieldLabel htmlFor={cid}>{f.toUpperCase()}</FieldLabel>
                    <Input id={cid} ref={f === 'x1' ? x1El : undefined} className="min-w-0 w-full"
                      key={`${sel.id}-${f}-${sel[f]}`} type="number" inputMode="numeric" min={0}
                      max={f[0] === 'x' ? state.naturalWidth : state.naturalHeight} step={1}
                      defaultValue={String(Math.round(sel[f]))} disabled={busy}
                      onBlur={e => commitCoord(sel, f, e.currentTarget)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commitCoord(sel, f, e.currentTarget); } }} />
                  </Field>;
                })}
              </div>
            </fieldset>
            <div>
              <Button disabled={busy} onClick={() => {
                if (busy || !sel) return;
                cmd({ type: 'delete', id: sel.id });
                requestAnimationFrame(() => (listRef.current?.querySelector('[data-annotation-id]') || closeDrawerBtn.current)?.focus({ preventScroll: true }));
              }}><Trash2 data-icon="inline-start" aria-hidden="true" />Delete annotation</Button>
            </div>
          </div> : <span className="dude-eyebrow">{count ? 'Choose an annotation to edit.' : 'No annotations yet.'}</span>}
        </DrawerBody>
        <DrawerFooter className="justify-start gap-x-2 gap-y-1 pt-2 pb-3">
          <Button variant="default" data-att-comments-done="" onClick={closeDrawer}>Done</Button>
          <div className="dude-comment-status" role="status" data-att-comment-status="">
            {Boolean(sel && sel.tool !== 'redact' && sel.comment.trim()) && <CheckCircle2 className="dude-comment-status-mark" aria-hidden="true" />}
            <span className="dude-eyebrow">Comments are saved into the image legend when you click Save annotated image.</span>
          </div>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>

    <dialog ref={dlgRef} className="dude-confirm" data-att-discard-dialog=""
      aria-labelledby={`${ids}-dh`} aria-describedby={`${ids}-dd`}
      onCancel={e => { e.preventDefault(); keepEditing(); }} onClose={() => setDiscardOpen(false)}>
      {discardOpen && <>
        <h2 id={`${ids}-dh`}>Discard unsaved annotations?</h2>
        <p id={`${ids}-dd`}>Your {plural(count, 'unsaved annotation')} on <code className="dude-code">{item.name}</code> will be lost. The staged image stays unchanged.</p>
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <Button variant="destructive" data-att-discard-confirm="" onClick={() => { setDiscardOpen(false); onCancel(); }}>
            <Trash2 data-icon="inline-start" aria-hidden="true" />Discard changes
          </Button>
          <Button ref={keepBtn} variant="default" data-att-discard-keep="" onClick={keepEditing}>Keep editing</Button>
        </div>
      </>}
    </dialog>
  </section>;
}
