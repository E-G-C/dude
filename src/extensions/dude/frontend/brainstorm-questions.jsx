import React, { useId, useRef } from 'react';
import {
  AlertCircle, AlertTriangle, Check, ChevronRight, Clock, Info, Layers, Pencil, Plus, Send, Sparkles, X,
} from 'lucide-react';
import { Button } from './components/ui/button.jsx';
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from './components/ui/field.jsx';
import { Input } from './components/ui/input.jsx';
import { RadioGroup, RadioGroupItem } from './components/ui/radio-group.jsx';
import { Spinner } from './components/ui/spinner.jsx';
import { Textarea } from './components/ui/textarea.jsx';
import { Notice } from './needs-you.jsx';
import { cn } from './lib/utils.js';
import { lifecycleBlocker } from './use-canvas-data.js';
import { Ico, plural } from './diagrams.jsx';

const UTF8_ENCODER = new TextEncoder();
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;
const CONTROL_GLOBAL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu;

const LIMITS = Object.freeze({
  promptBytes: 2_048,
  answerBytes: 8_192,
  assumptionBytes: 4_096,
  guidanceBytes: 4_096,
  maxItems: 32,
  bodyBytes: 128 * 1024,
});

export const EMPTY_BQ = Object.freeze({
  disclosureOpen: false,
  qExpanded: {},
  qDrafts: {},
  qChoice: {},
  qCustomOpen: {},
  qEditing: {},
  qRecApplied: {},
  qRecOpen: {},
  qRecNote: {},
  qRecErr: {},
  qErr: {},
  recAllOpen: false,
  recAllNote: '',
  recAllErr: '',
  assumpEditing: {},
  assumpErr: {},
  addAssumpOpen: false,
  addAssumpDraft: '',
  addAssumpErr: '',
  batch: [],
  batchExpanded: false,
  batchErr: '',
  nextSeq: 1,
  act: null,
});

const utf8Bytes = value => UTF8_ENCODER.encode(String(value ?? '')).length;

/**
 * Surrogate-safe UTF-8 byte slicer for ledger metadata and defense-in-depth
 * payload construction so multi-byte text never splits a surrogate pair or
 * triggers a 400 validation refusal.
 */
function sliceUtf8Safe(value, maxBytes) {
  const raw = String(value ?? '');
  const wellFormed = typeof raw.toWellFormed === 'function' ? raw.toWellFormed() : raw;
  const clean = wellFormed.replace(CONTROL_GLOBAL_RE, ' ');
  if (utf8Bytes(clean) <= maxBytes) return clean;
  let out = '';
  let bytes = 0;
  for (const ch of clean) {
    const n = utf8Bytes(ch);
    if (bytes + n > maxBytes) break;
    out += ch;
    bytes += n;
  }
  return out;
}

function validateUserText(raw, maxBytes, label, emptyLabel = label) {
  const text = String(raw ?? '');
  if (!text.trim()) return `Enter ${emptyLabel} before continuing.`;
  const subject = `${label[0].toUpperCase()}${label.slice(1)}`;
  if (CONTROL_RE.test(text)) return `${subject} contains unsupported control characters.`;
  const bytes = utf8Bytes(text);
  if (bytes > maxBytes) {
    return `${subject} exceeds the ${maxBytes.toLocaleString('en-US')}-byte limit (${bytes.toLocaleString('en-US')} bytes). Shorten it before sending.`;
  }
  return '';
}

const clip = (value, max = 92) => {
  const clean = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.55 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, '')}…`;
};

const normOption = value => String(value ?? '').trim().replace(/\.$/, '').toLowerCase();

function matchedOptionIndex(question) {
  if (!question?.options?.length || !question.recommendation?.text) return -1;
  const rec = normOption(question.recommendation.text);
  return question.options.findIndex(opt => {
    const label = normOption(opt.label);
    return rec === label || (opt.detail && rec === normOption(`${opt.label}: ${opt.detail}`));
  });
}

const targetFor = row => (!row.specPath
  ? { kind: 'idea', ideaPath: row.ideaPath }
  : { kind: 'feature', ideaPath: row.ideaPath, specPath: row.specPath });

const withoutKey = (obj, key) => {
  if (!obj || !Object.hasOwn(obj, key)) return obj || {};
  const next = { ...obj };
  delete next[key];
  return next;
};

/**
 * 119: Recorded questions and assumptions section on work item Overview.
 * Matches the approved Round 2 decluttered hairline mockup: expanded in
 * Captured, collapsed disclosure in Defined+, progressive disclosure on open
 * questions, in-place recommended option highlight, inline edit, pending batch
 * bar, Assumptions add/edit, and canonical read-back confirmation.
 */
export function BrainstormQuestions({
  data,
  row,
  p,
  view,
  onView,
  itemKey,
  onPatchBq,
  onInbox,
  onKeepBrainstorming,
  readFingerprint,
}) {
  const id = useId();
  const rootRef = useRef(null);
  const bq = view.bq ? { ...EMPTY_BQ, ...view.bq } : EMPTY_BQ;

  const patchBq = updater => onPatchBq(itemKey, onView, updater);

  const focusControl = selector => {
    requestAnimationFrame(() => {
      const target = rootRef.current?.querySelector(selector);
      if (target && !target.disabled) target.focus({ preventScroll: true });
    });
  };

  const stage = p?.stage ?? row.stage;
  const isCaptured = stage === 'Captured';
  const brainstorm = p?.brainstorm ?? null;
  const qSection = brainstorm?.questions ?? null;
  const aSection = brainstorm?.assumptions ?? null;
  const qState = qSection?.state ?? 'unavailable';
  const aState = aSection?.state ?? 'unavailable';
  const questions = qSection?.items ?? [];
  const assumptions = aSection?.items ?? [];
  const counts = qState === 'parsed' ? qSection?.counts ?? null : null;
  const hasOpen = Boolean(counts && counts.unanswered > 0);
  const firstOpenNum = questions.find(q => !q.answer)?.number ?? null;

  const blocker = lifecycleBlocker(data);
  const sending = bq.act?.phase === 'sending' || view.act?.phase === 'sending';
  const why = sending ? 'Sending…' : blocker?.text;
  const whyId = `${id}-why`;

  const act = bq.act;
  const applied = Boolean(
    act?.phase === 'sent'
    && act.before !== null
    && act.before !== undefined
    && readFingerprint !== null
    && readFingerprint !== act.before,
  );
  const waitingReadback = act?.phase === 'sent' && !applied;

  const pendingQuestionOp = num => {
    if (!waitingReadback || !Array.isArray(act?.ops)) return null;
    return act.ops.find(op => (op.kind === 'q' && op.num === num)
      || (op.kind === 'recommend' && (op.scope === 'all_open' || op.num === num))) ?? null;
  };

  const sendBrainstorm = async ({ payload, label, ops, onSentClear, errorKey }) => {
    if (why) return;
    const sendItemKey = itemKey;
    const sendOnView = onView;
    const sendPatchBq = updater => onPatchBq(sendItemKey, sendOnView, updater);
    const body = { action: 'brainstorm', target: targetFor(row), brainstorm: payload };
    if (utf8Bytes(JSON.stringify(body)) > LIMITS.bodyBytes) {
      sendPatchBq(s => ({
        ...s,
        ...(errorKey === 'batch' ? { batchErr: 'This batch exceeds the 128 KiB session handoff limit. Remove some items or shorten answers before sending.' } : {}),
      }));
      return;
    }
    const before = readFingerprint;
    sendPatchBq(s => ({
      ...s,
      batchErr: '',
      act: { phase: 'sending', label, ops, before, reason: null },
    }));
    const result = await data.lifecycleAction(body);
    sendPatchBq(s => {
      const next = result.status === 'sent' && onSentClear ? onSentClear(s) : s;
      return {
        ...next,
        act: {
          phase: result.status,
          label,
          ops,
          before,
          reason: result.reason,
        },
      };
    });
  };

  const stageBatchItem = entry => {
    patchBq(s => {
      const idx = s.batch.findIndex(item => item.key === entry.key);
      const batch = idx >= 0
        ? s.batch.map((item, i) => (i === idx ? entry : item))
        : [...s.batch, entry];
      return { ...s, batch, batchErr: '' };
    });
  };

  const questionDraftValue = q => {
    if (Object.hasOwn(bq.qDrafts, q.number)) return bq.qDrafts[q.number];
    return bq.qEditing[q.number] ? (q.answer || '') : '';
  };

  const sendSingleQuestion = q => {
    const editing = Boolean(bq.qEditing[q.number]);
    const raw = questionDraftValue(q);
    const hasOptions = !q.answer && q.options?.length > 0;
    const err = !String(raw ?? '').trim()
      ? (hasOptions && !editing
        ? `Select an option or enter an answer for Q${q.number} before sending.`
        : `Enter an answer for Q${q.number} before sending.`)
      : validateUserText(raw, LIMITS.answerBytes, `answer for Q${q.number}`);
    if (err) {
      patchBq(s => ({ ...s, qErr: { ...s.qErr, [q.number]: err } }));
      focusControl(hasOptions && !editing && !bq.qCustomOpen[q.number] && bq.qChoice[q.number] !== '__custom__'
        ? `[data-bq-opt="${q.number}:0"]`
        : `[data-bq-qinput="${q.number}"]`);
      return;
    }
    const text = sliceUtf8Safe(raw.trim(), LIMITS.answerBytes);
    const prompt = sliceUtf8Safe(q.prompt, LIMITS.promptBytes).trim() || `Q${q.number}`;
    const action = editing || Boolean(q.answer) ? 'edit' : 'answer';
    patchBq(s => ({ ...s, qErr: withoutKey(s.qErr, q.number), qRecApplied: withoutKey(s.qRecApplied, q.number) }));
    void sendBrainstorm({
      payload: { mode: 'update', answers: [{ number: q.number, prompt, text, action }] },
      label: action === 'edit' ? `Q${q.number} answer revision` : `Answer for Q${q.number}`,
      ops: [{ kind: 'q', num: q.number, text }],
      onSentClear: s => ({
        ...s,
        qDrafts: s.qDrafts[q.number] === raw ? withoutKey(s.qDrafts, q.number) : s.qDrafts,
        qEditing: withoutKey(s.qEditing, q.number),
        qChoice: withoutKey(s.qChoice, q.number),
        qCustomOpen: withoutKey(s.qCustomOpen, q.number),
        qRecApplied: withoutKey(s.qRecApplied, q.number),
        qErr: withoutKey(s.qErr, q.number),
        batch: s.batch.filter(item => !(item.key === `q:${q.number}` && item.text === text)),
      }),
    });
  };

  const stageQuestionBatch = q => {
    const editing = Boolean(bq.qEditing[q.number]);
    const raw = questionDraftValue(q);
    const hasOptions = !q.answer && q.options?.length > 0;
    const err = !String(raw ?? '').trim()
      ? (hasOptions && !editing
        ? `Select an option or enter an answer for Q${q.number} before adding to batch.`
        : `Enter an answer for Q${q.number} before adding to batch.`)
      : validateUserText(raw, LIMITS.answerBytes, `answer for Q${q.number}`);
    if (err) {
      patchBq(s => ({ ...s, qErr: { ...s.qErr, [q.number]: err } }));
      focusControl(hasOptions && !editing && !bq.qCustomOpen[q.number] && bq.qChoice[q.number] !== '__custom__'
        ? `[data-bq-opt="${q.number}:0"]`
        : `[data-bq-qinput="${q.number}"]`);
      return;
    }
    const existingCount = bq.batch.filter(item => item.kind === 'q' && item.key !== `q:${q.number}`).length;
    if (existingCount >= LIMITS.maxItems) {
      patchBq(s => ({ ...s, qErr: { ...s.qErr, [q.number]: `At most ${LIMITS.maxItems} question answers can be staged in one batch.` } }));
      return;
    }
    const text = sliceUtf8Safe(raw.trim(), LIMITS.answerBytes);
    patchBq(s => ({ ...s, qErr: withoutKey(s.qErr, q.number), qRecApplied: withoutKey(s.qRecApplied, q.number) }));
    stageBatchItem({
      key: `q:${q.number}`,
      kind: 'q',
      num: q.number,
      prompt: q.prompt,
      action: editing || Boolean(q.answer) ? 'edit' : 'answer',
      label: `Q${q.number} ${editing || q.answer ? 'answer revision' : 'answer'}`,
      shortLabel: `Q${q.number}`,
      text,
    });
  };

  const sendQuestionRecommend = q => {
    const rawGuidance = bq.qRecNote[q.number] || '';
    const trimmed = rawGuidance.trim();
    if (trimmed) {
      const err = validateUserText(trimmed, LIMITS.guidanceBytes, 'guiding note');
      if (err) {
        patchBq(s => ({ ...s, qRecErr: { ...s.qRecErr, [q.number]: err } }));
        focusControl(`[data-bq-qrec-input="${q.number}"]`);
        return;
      }
    }
    const prompt = sliceUtf8Safe(q.prompt, LIMITS.promptBytes).trim() || `Q${q.number}`;
    const guidance = trimmed ? sliceUtf8Safe(trimmed, LIMITS.guidanceBytes) : '';
    patchBq(s => ({ ...s, qRecErr: withoutKey(s.qRecErr, q.number) }));
    void sendBrainstorm({
      payload: {
        mode: 'recommend',
        scope: 'question',
        number: q.number,
        prompt,
        ...(guidance ? { guidance } : {}),
      },
      label: `Recommendation request for Q${q.number}`,
      ops: [{ kind: 'recommend', scope: 'question', num: q.number }],
      onSentClear: s => ({
        ...s,
        qRecOpen: withoutKey(s.qRecOpen, q.number),
        qRecNote: withoutKey(s.qRecNote, q.number),
        qRecErr: withoutKey(s.qRecErr, q.number),
      }),
    });
  };

  const sendAllRecommend = () => {
    const trimmed = (bq.recAllNote || '').trim();
    if (trimmed) {
      const err = validateUserText(trimmed, LIMITS.guidanceBytes, 'guiding note');
      if (err) {
        patchBq(s => ({ ...s, recAllErr: err }));
        focusControl('[data-bq-rec-all-input]');
        return;
      }
    }
    const guidance = trimmed ? sliceUtf8Safe(trimmed, LIMITS.guidanceBytes) : '';
    patchBq(s => ({ ...s, recAllErr: '' }));
    void sendBrainstorm({
      payload: {
        mode: 'recommend',
        scope: 'all_open',
        ...(guidance ? { guidance } : {}),
      },
      label: 'Recommendation request for all open questions',
      ops: [{ kind: 'recommend', scope: 'all_open' }],
      onSentClear: s => ({ ...s, recAllOpen: false, recAllNote: '', recAllErr: '' }),
    });
  };

  const sendAssumptionEdit = item => {
    const raw = bq.assumpEditing[item.index] ?? '';
    const err = validateUserText(raw, LIMITS.assumptionBytes, `assumption A${item.index}`);
    if (err) {
      patchBq(s => ({ ...s, assumpErr: { ...s.assumpErr, [item.index]: err } }));
      focusControl(`[data-bq-aedit="${item.index}"]`);
      return;
    }
    const text = sliceUtf8Safe(raw.trim(), LIMITS.assumptionBytes);
    const previousText = sliceUtf8Safe(item.text, LIMITS.assumptionBytes).trim() || `Assumption ${item.index}`;
    patchBq(s => ({ ...s, assumpErr: withoutKey(s.assumpErr, item.index) }));
    void sendBrainstorm({
      payload: { mode: 'update', assumptions: [{ action: 'edit', index: item.index, previousText, text }] },
      label: `Assumption A${item.index} edit`,
      ops: [{ kind: 'assump-edit', index: item.index, text }],
      onSentClear: s => ({
        ...s,
        assumpEditing: withoutKey(s.assumpEditing, item.index),
        assumpErr: withoutKey(s.assumpErr, item.index),
        batch: s.batch.filter(entry => !(entry.key === `assump-edit:${item.index}` && entry.text === text)),
      }),
    });
  };

  const stageAssumptionEdit = item => {
    const raw = bq.assumpEditing[item.index] ?? '';
    const err = validateUserText(raw, LIMITS.assumptionBytes, `assumption A${item.index}`);
    if (err) {
      patchBq(s => ({ ...s, assumpErr: { ...s.assumpErr, [item.index]: err } }));
      focusControl(`[data-bq-aedit="${item.index}"]`);
      return;
    }
    const existingCount = bq.batch.filter(entry => entry.kind !== 'q' && entry.key !== `assump-edit:${item.index}`).length;
    if (existingCount >= LIMITS.maxItems) {
      patchBq(s => ({ ...s, assumpErr: { ...s.assumpErr, [item.index]: `At most ${LIMITS.maxItems} assumption updates can be staged in one batch.` } }));
      return;
    }
    const text = sliceUtf8Safe(raw.trim(), LIMITS.assumptionBytes);
    patchBq(s => ({
      ...s,
      assumpEditing: withoutKey(s.assumpEditing, item.index),
      assumpErr: withoutKey(s.assumpErr, item.index),
    }));
    stageBatchItem({
      key: `assump-edit:${item.index}`,
      kind: 'assump-edit',
      index: item.index,
      previousText: item.text,
      label: `A${item.index} assumption edit`,
      shortLabel: `A${item.index}`,
      text,
    });
  };

  const sendAssumptionAdd = () => {
    const raw = bq.addAssumpDraft || '';
    const err = validateUserText(raw, LIMITS.assumptionBytes, 'assumption', 'an assumption');
    if (err) {
      patchBq(s => ({ ...s, addAssumpErr: err }));
      focusControl('[data-bq-anew]');
      return;
    }
    const text = sliceUtf8Safe(raw.trim(), LIMITS.assumptionBytes);
    patchBq(s => ({ ...s, addAssumpErr: '' }));
    void sendBrainstorm({
      payload: { mode: 'update', assumptions: [{ action: 'add', text }] },
      label: 'New assumption',
      ops: [{ kind: 'assump-add', text }],
      onSentClear: s => ({ ...s, addAssumpOpen: false, addAssumpDraft: '', addAssumpErr: '' }),
    });
  };

  const stageAssumptionAdd = () => {
    const raw = bq.addAssumpDraft || '';
    const err = validateUserText(raw, LIMITS.assumptionBytes, 'assumption', 'an assumption');
    if (err) {
      patchBq(s => ({ ...s, addAssumpErr: err }));
      focusControl('[data-bq-anew]');
      return;
    }
    const existingCount = bq.batch.filter(entry => entry.kind !== 'q').length;
    if (existingCount >= LIMITS.maxItems) {
      patchBq(s => ({ ...s, addAssumpErr: `At most ${LIMITS.maxItems} assumption updates can be staged in one batch.` }));
      return;
    }
    const text = sliceUtf8Safe(raw.trim(), LIMITS.assumptionBytes);
    patchBq(s => {
      const seq = s.nextSeq;
      const entry = {
        key: `assump-add:${seq}`,
        kind: 'assump-add',
        label: `New assumption #${seq}`,
        shortLabel: `+A#${seq}`,
        text,
      };
      return {
        ...s,
        addAssumpOpen: false,
        addAssumpDraft: '',
        addAssumpErr: '',
        nextSeq: seq + 1,
        batch: [...s.batch, entry],
        batchErr: '',
      };
    });
  };

  const sendBatch = () => {
    const staged = bq.batch;
    if (!staged.length) return;
    const qItems = staged.filter(item => item.kind === 'q');
    const aItems = staged.filter(item => item.kind !== 'q');
    if (qItems.length > LIMITS.maxItems || aItems.length > LIMITS.maxItems) {
      patchBq(s => ({
        ...s,
        batchErr: `Each batch supports up to ${LIMITS.maxItems} answers and ${LIMITS.maxItems} assumption updates.`,
      }));
      return;
    }
    const answers = qItems.map(item => {
      const liveQ = questions.find(q => q.number === item.num);
      const prompt = sliceUtf8Safe(liveQ?.prompt ?? item.prompt, LIMITS.promptBytes).trim() || `Q${item.num}`;
      const text = sliceUtf8Safe(item.text, LIMITS.answerBytes);
      const action = liveQ?.answer ? 'edit' : (item.action || 'answer');
      return { number: item.num, prompt, text, action };
    });
    const assumpUpdates = aItems.map(item => {
      const text = sliceUtf8Safe(item.text, LIMITS.assumptionBytes);
      if (item.kind === 'assump-add') return { action: 'add', text };
      const liveA = assumptions.find(a => a.index === item.index);
      const previousText = sliceUtf8Safe(liveA?.text ?? item.previousText, LIMITS.assumptionBytes).trim()
        || `Assumption ${item.index}`;
      return { action: 'edit', index: item.index, previousText, text };
    });
    const payload = {
      mode: 'update',
      ...(answers.length > 0 ? { answers } : {}),
      ...(assumpUpdates.length > 0 ? { assumptions: assumpUpdates } : {}),
    };
    const submittedKeys = new Set(staged.map(item => item.key));
    const submittedByNum = new Map(qItems.map(item => [item.num, item.text]));
    const ops = staged.map(item => (item.kind === 'q'
      ? { kind: 'q', num: item.num, text: item.text }
      : { kind: item.kind, index: item.index, text: item.text }));
    const label = `Batch submission (${staged.map(item => item.label).join(', ')})`;
    void sendBrainstorm({
      payload,
      label,
      ops,
      errorKey: 'batch',
      onSentClear: s => {
        const nextDrafts = { ...s.qDrafts };
        const nextEditing = { ...s.qEditing };
        const nextChoice = { ...s.qChoice };
        const nextCustom = { ...s.qCustomOpen };
        const nextRecApplied = { ...s.qRecApplied };
        for (const [num, sentText] of submittedByNum) {
          if ((nextDrafts[num] || '').trim() === sentText.trim()) delete nextDrafts[num];
          delete nextEditing[num];
          delete nextChoice[num];
          delete nextCustom[num];
          delete nextRecApplied[num];
        }
        const remaining = s.batch.filter(item => !submittedKeys.has(item.key));
        return {
          ...s,
          qDrafts: nextDrafts,
          qEditing: nextEditing,
          qChoice: nextChoice,
          qCustomOpen: nextCustom,
          qRecApplied: nextRecApplied,
          batch: remaining,
          batchExpanded: remaining.length > 0 ? s.batchExpanded : false,
          batchErr: '',
        };
      },
    });
  };

  const applyRecommendation = (q, mode) => {
    const recText = q.recommendation?.text || '';
    if (!recText) return;
    const matchIdx = matchedOptionIndex(q);
    patchBq(s => {
      const next = {
        ...s,
        qExpanded: { ...s.qExpanded, [q.number]: true },
        qErr: withoutKey(s.qErr, q.number),
      };
      if (mode === 'own') {
        next.qDrafts = { ...s.qDrafts, [q.number]: '' };
        next.qRecApplied = withoutKey(s.qRecApplied, q.number);
        if (q.options?.length) {
          next.qChoice = { ...s.qChoice, [q.number]: '__custom__' };
          next.qCustomOpen = { ...s.qCustomOpen, [q.number]: true };
        }
      } else {
        const textValue = matchIdx >= 0 && mode !== 'edit' ? q.options[matchIdx].label : recText;
        next.qDrafts = { ...s.qDrafts, [q.number]: textValue };
        next.qRecApplied = mode === 'use'
          ? { ...s.qRecApplied, [q.number]: true }
          : withoutKey(s.qRecApplied, q.number);
        if (q.options?.length) {
          next.qChoice = { ...s.qChoice, [q.number]: matchIdx >= 0 ? `opt:${matchIdx}` : '__custom__' };
          if (mode === 'edit') next.qCustomOpen = { ...s.qCustomOpen, [q.number]: true };
        }
      }
      return next;
    });
    focusControl(mode === 'use' ? `[data-bq-send="${q.number}"]` : `[data-bq-qinput="${q.number}"]`);
  };

  const summaryText = qState === 'fallback'
    ? 'format fallback'
    : counts
      ? `${counts.answered} answered · ${counts.unanswered} open`
      : 'unavailable';

  const renderQuestionRow = q => {
    const answered = Boolean(q.answer && q.answer.trim());
    const staged = bq.batch.find(item => item.key === `q:${q.number}`) ?? null;
    const pendingOp = pendingQuestionOp(q.number);
    const waitingRb = Boolean(pendingOp);
    const editing = Boolean(bq.qEditing[q.number]);
    const draft = questionDraftValue(q);
    const hasDraft = Boolean((bq.qDrafts[q.number] || '').trim());
    const err = bq.qErr[q.number] || '';
    const recOpen = Boolean(bq.qRecOpen[q.number]);
    const recNote = bq.qRecNote[q.number] || '';
    const recErr = bq.qRecErr[q.number] || '';
    const recApplied = Boolean(bq.qRecApplied[q.number]);
    const explicitlyToggled = Object.hasOwn(bq.qExpanded, q.number);
    const expanded = !answered && (
      (explicitlyToggled ? Boolean(bq.qExpanded[q.number]) : q.number === firstOpenNum)
      || waitingRb
      || recOpen
      || Boolean(err)
    );

    const statusTags = <>
      {answered
        ? <span className="dude-rqa-tag dude-rqa-tag-ok"><Check aria-hidden="true" className="size-3.5 shrink-0" />Answered</span>
        : <span className="dude-rqa-tag"><span className="dude-rqa-dot-open" aria-hidden="true" />Open</span>}
      {staged && <span className="dude-rqa-tag dude-rqa-tag-accent"><Layers aria-hidden="true" className="size-3.5 shrink-0" />In batch</span>}
      {waitingRb && <span className="dude-rqa-tag dude-rqa-tag-info"><Clock aria-hidden="true" className="size-3.5 shrink-0" />Waiting</span>}
      {!answered && !expanded && hasDraft && !staged && <span className="dude-rqa-tag">Draft</span>}
    </>;

    // Case 1: Answered & read-by-default
    if (answered && !editing) {
      return <li key={q.number} className="dude-rqa-qrow" data-bq-question={q.number} data-bq-state="answered">
        <div className="dude-rqa-qmeta">
          <div className="dude-rqa-qmeta-left">
            <span className="dude-rqa-qnum">Q{q.number}</span>
            {statusTags}
          </div>
          <div className="dude-rqa-qmeta-acts">
            <Button variant="ghost" size="sm" data-bq-edit={q.number} onClick={() => {
              patchBq(s => ({
                ...s,
                qEditing: { ...s.qEditing, [q.number]: true },
                qDrafts: { ...s.qDrafts, [q.number]: staged ? staged.text : (q.answer || '') },
                qErr: withoutKey(s.qErr, q.number),
              }));
              focusControl(`[data-bq-qinput="${q.number}"]`);
            }}>
              <Pencil data-icon="inline-start" aria-hidden="true" />Edit
            </Button>
          </div>
        </div>
        <p className="dude-rqa-prompt">{q.prompt}</p>
        <div className="dude-rqa-answer">{q.answer}</div>
        {q.recommendation && <details className="dude-rqa-superseded">
          <summary><ChevronRight aria-hidden="true" className="dude-rqa-chev" />Earlier recommendation (superseded by your answer)</summary>
          <div className="dude-rqa-superseded-body">
            <div><strong>Suggested earlier:</strong> {q.recommendation.text}</div>
            {q.recommendation.rationale && <div>{q.recommendation.rationale}</div>}
            <div>Superseded when your answer was recorded.</div>
          </div>
        </details>}
      </li>;
    }

    // Case 2: Unanswered & collapsed (scannable hairline row)
    if (!answered && !expanded) {
      const expandRow = () => {
        patchBq(s => ({ ...s, qExpanded: { ...s.qExpanded, [q.number]: true } }));
        focusControl(q.options?.length ? `[data-bq-opt="${q.number}:0"]` : `[data-bq-qinput="${q.number}"]`);
      };
      return <li key={q.number} className="dude-rqa-qrow dude-rqa-qrow-collapsed" data-bq-question={q.number} data-bq-state="collapsed">
        <div className="dude-rqa-qmeta">
          <div className="dude-rqa-qmeta-left">
            <span className="dude-rqa-qnum">Q{q.number}</span>
            {statusTags}
          </div>
          <div className="dude-rqa-qmeta-acts">
            {q.recommendation ? <>
              <Button variant="ghost" size="sm" className="text-brand" data-bq-use-collapsed={q.number}
                onClick={() => applyRecommendation(q, 'use')}>Use</Button>
              <Button variant="ghost" size="sm" aria-expanded="false" data-bq-expand={q.number}
                onClick={expandRow}>Answer</Button>
            </> : <>
              <Button variant="ghost" size="sm" aria-expanded="false" data-bq-expand={q.number}
                onClick={expandRow}>Answer</Button>
              <Button variant="ghost" size="sm" aria-expanded="false" data-bq-ask={q.number} onClick={() => {
                patchBq(s => ({
                  ...s,
                  qExpanded: { ...s.qExpanded, [q.number]: true },
                  qRecOpen: { ...s.qRecOpen, [q.number]: true },
                }));
                focusControl(`[data-bq-qrec-input="${q.number}"]`);
              }}>
                <Sparkles data-icon="inline-start" aria-hidden="true" />Ask Dude
              </Button>
            </>}
          </div>
        </div>
        <div className="dude-rqa-click-area" onClick={expandRow}>
          <p className="dude-rqa-prompt">{q.prompt}</p>
          {q.recommendation && <div className="dude-rqa-adv-preview">
            <Sparkles aria-hidden="true" className="size-3.5 shrink-0 text-brand mt-0.5" />
            <span><strong>Suggested by Dude:</strong> {clip(q.recommendation.text, 92)} <span className="dude-quiet">(not saved)</span></span>
          </div>}
        </div>
      </li>;
    }

    // Case 3: Active expanded open question OR inline editing recorded answer
    const hasOptions = !answered && q.options?.length > 0;
    const matchIdx = hasOptions ? matchedOptionIndex(q) : -1;
    const sel = bq.qChoice[q.number] || '';
    const showTextarea = editing || !hasOptions || sel === '__custom__' || Boolean(bq.qCustomOpen[q.number]);
    const inputId = `${id}-q-${q.number}`;

    const handleChoiceChange = next => {
      patchBq(s => {
        const update = {
          ...s,
          qChoice: { ...s.qChoice, [q.number]: next },
          qErr: withoutKey(s.qErr, q.number),
          qRecApplied: withoutKey(s.qRecApplied, q.number),
        };
        if (next === '__custom__') {
          update.qCustomOpen = { ...s.qCustomOpen, [q.number]: true };
          const curDraft = (s.qDrafts[q.number] || '').trim();
          if (q.options.some(o => o.label === curDraft)) {
            update.qDrafts = { ...s.qDrafts, [q.number]: '' };
          }
        } else if (next.startsWith('opt:')) {
          const idx = Number(next.slice(4));
          const opt = q.options[idx];
          update.qCustomOpen = { ...s.qCustomOpen, [q.number]: false };
          if (opt) update.qDrafts = { ...s.qDrafts, [q.number]: opt.label };
        }
        return update;
      });
      if (next === '__custom__') focusControl(`[data-bq-qinput="${q.number}"]`);
    };

    const handleDraftChange = value => {
      patchBq(s => {
        const update = {
          ...s,
          qDrafts: { ...s.qDrafts, [q.number]: value },
          qErr: withoutKey(s.qErr, q.number),
          qRecApplied: withoutKey(s.qRecApplied, q.number),
        };
        if (hasOptions) {
          const trimmed = value.trim();
          const idx = q.options.findIndex(o => o.label === trimmed);
          const nextChoice = idx >= 0 ? `opt:${idx}` : (trimmed ? '__custom__' : (s.qChoice[q.number] || ''));
          if (s.qChoice[q.number] !== nextChoice) {
            update.qChoice = { ...s.qChoice, [q.number]: nextChoice };
          }
        }
        return update;
      });
    };

    return <li key={q.number} className="dude-rqa-qrow" data-bq-question={q.number} data-bq-state={editing ? 'editing' : 'expanded'}>
      <div className="dude-rqa-qmeta">
        <div className="dude-rqa-qmeta-left">
          <span className="dude-rqa-qnum">Q{q.number}</span>
          {statusTags}
        </div>
        {!answered && !waitingRb && <div className="dude-rqa-qmeta-acts">
          <Button variant="ghost" size="sm" aria-expanded="true" data-bq-collapse={q.number} onClick={() => {
            patchBq(s => ({
              ...s,
              qExpanded: { ...s.qExpanded, [q.number]: false },
              qRecOpen: withoutKey(s.qRecOpen, q.number),
            }));
          }}>Collapse</Button>
        </div>}
      </div>
      <p className="dude-rqa-prompt">{q.prompt}</p>
      {pendingOp && <div className="dude-rqa-rb-preview" role="status">
        <span className="dude-rqa-rb-lbl">
          <Clock aria-hidden="true" className="size-3.5 shrink-0" />
          {pendingOp.kind === 'recommend'
            ? 'Recommendation request sent to Dude · waiting for canonical read-back'
            : 'Submitted to Dude · waiting for canonical read-back (not marked answered yet)'}
        </span>
        {pendingOp.kind === 'q'
          ? <span><strong>Submitted text:</strong> {pendingOp.text}</span>
          : <span>Dude will add an advisory recommendation only and leave Answer: blank.</span>}
      </div>}
      {!answered && q.recommendation && matchIdx < 0 && <div className="dude-rqa-advisory" role="note"
        aria-label={`Advisory recommendation for Q${q.number}`} data-bq-advisory={q.number}>
        <div className="dude-rqa-adv-head">
          <Sparkles aria-hidden="true" className="size-3.5 shrink-0" />
          <span>Suggested by Dude (advisory · not saved)</span>
        </div>
        <p className="dude-rqa-adv-text">{q.recommendation.text}</p>
        {q.recommendation.rationale && <p className="dude-rqa-adv-why">{q.recommendation.rationale}</p>}
        <div className="dude-rqa-adv-acts">
          <Button variant="ghost" size="sm" className="text-brand" data-bq-rec-use={q.number}
            onClick={() => applyRecommendation(q, 'use')}>Use recommendation</Button>
          <Button variant="ghost" size="sm" data-bq-rec-edit={q.number}
            onClick={() => applyRecommendation(q, 'edit')}>Edit</Button>
          <Button variant="ghost" size="sm" data-bq-rec-own={q.number}
            onClick={() => applyRecommendation(q, 'own')}>Write my own</Button>
        </div>
      </div>}
      {hasOptions && <>
        <FieldSet className="dude-rqa-choices-fs">
          <FieldLegend variant="label" className="dude-rqa-choices-legend">Select an option or choose Custom answer</FieldLegend>
          <RadioGroup value={sel} onValueChange={handleChoiceChange} className="dude-rqa-choices" aria-label={`Choices for Q${q.number}`}>
            {q.options.map((opt, idx) => {
              const value = `opt:${idx}`;
              const checked = sel === value;
              const isRec = matchIdx === idx;
              const optId = `${inputId}-opt-${idx}`;
              return <label key={value} htmlFor={optId}
                className={cn('dude-rqa-choice', isRec && 'dude-rqa-choice-rec', checked && 'dude-rqa-choice-sel')}
                data-bq-choice-rec={isRec ? 'true' : undefined}>
                <RadioGroupItem id={optId} value={value} data-bq-opt={`${q.number}:${idx}`} />
                <span className="dude-rqa-choice-copy">
                  <span className="dude-rqa-choice-lbl-row">
                    <span className="dude-rqa-choice-lbl">{opt.label}</span>
                    {isRec && <span className="dude-rqa-rec-tag">
                      <Sparkles aria-hidden="true" className="size-3.5 shrink-0" />Suggested by Dude · not saved
                    </span>}
                  </span>
                  {opt.detail && <span className="dude-rqa-choice-desc">{opt.detail}</span>}
                  {isRec && q.recommendation?.rationale && <span className="dude-rqa-choice-why">Why: {q.recommendation.rationale}</span>}
                </span>
              </label>;
            })}
            <label htmlFor={`${inputId}-opt-custom`}
              className={cn('dude-rqa-choice', sel === '__custom__' && 'dude-rqa-choice-sel')}>
              <RadioGroupItem id={`${inputId}-opt-custom`} value="__custom__" data-bq-opt={`${q.number}:custom`} />
              <span className="dude-rqa-choice-copy">
                <span className="dude-rqa-choice-lbl">Custom answer</span>
                <span className="dude-rqa-choice-desc">Write your own answer.</span>
              </span>
            </label>
          </RadioGroup>
        </FieldSet>
        {!showTextarea && sel && sel !== '__custom__' && <div className="dude-rqa-customize-row">
          <Button variant="ghost" size="sm" data-bq-customize={q.number} onClick={() => {
            patchBq(s => ({ ...s, qCustomOpen: { ...s.qCustomOpen, [q.number]: true } }));
            focusControl(`[data-bq-qinput="${q.number}"]`);
          }}>
            <Pencil data-icon="inline-start" aria-hidden="true" />Customize wording
          </Button>
        </div>}
      </>}
      {showTextarea ? <Field invalid={Boolean(err) || undefined} data-invalid={err ? '' : undefined}>
        <FieldLabel htmlFor={inputId} className="dude-rqa-field-lbl">
          {editing ? `Edit recorded answer for Q${q.number}` : `Your answer for Q${q.number}`}
        </FieldLabel>
        <Textarea id={inputId} rows={3} value={draft} aria-invalid={err ? 'true' : undefined}
          data-bq-qinput={q.number} placeholder={`Type your answer for Q${q.number}...`}
          onChange={e => handleDraftChange(e.target.value)} />
        {err && <FieldError className="dude-rqa-err"><AlertCircle aria-hidden="true" className="size-3.5 shrink-0 mt-0.5" />{err}</FieldError>}
      </Field> : err && <p className="dude-rqa-err" role="alert">
        <AlertCircle aria-hidden="true" className="size-3.5 shrink-0 mt-0.5" />{err}
      </p>}
      {recApplied && <p className="dude-rqa-rec-hint" role="status">
        <Info aria-hidden="true" className="size-3.5 shrink-0 mt-0.5" />
        Recommendation loaded into your draft. Select Send answer or Add to batch to record it as your answer.
      </p>}
      <div className="dude-rqa-qfooter">
        <Button variant="default" size="sm" data-bq-send={q.number} disabled={Boolean(why)} focusableWhenDisabled
          aria-describedby={why ? whyId : undefined} onClick={() => !why && sendSingleQuestion(q)}>
          <Send data-icon="inline-start" aria-hidden="true" />{editing ? 'Save edit' : 'Send answer'}
        </Button>
        <Button variant="secondary" size="sm" data-bq-batch={q.number} onClick={() => stageQuestionBatch(q)}>
          <Layers data-icon="inline-start" aria-hidden="true" />{staged ? 'Update batch item' : 'Add to batch'}
        </Button>
        {editing ? <Button variant="ghost" size="sm" onClick={() => {
          patchBq(s => ({
            ...s,
            qEditing: withoutKey(s.qEditing, q.number),
            qDrafts: withoutKey(s.qDrafts, q.number),
            qErr: withoutKey(s.qErr, q.number),
          }));
        }}>Cancel</Button> : <Button variant="ghost" size="sm" aria-expanded={recOpen} data-bq-qrec-toggle={q.number}
          onClick={() => {
            const opening = !recOpen;
            patchBq(s => ({ ...s, qRecOpen: { ...s.qRecOpen, [q.number]: opening }, qRecErr: withoutKey(s.qRecErr, q.number) }));
            if (opening) focusControl(`[data-bq-qrec-input="${q.number}"]`);
          }}>
          <Sparkles data-icon="inline-start" aria-hidden="true" />{q.recommendation ? 'Refresh suggestion' : 'Ask Dude to recommend'}
        </Button>}
      </div>
      {!answered && recOpen && <div className="dude-rqa-rec-bar">
        <Field className="flex-1 min-w-[180px]" invalid={Boolean(recErr) || undefined} data-invalid={recErr ? '' : undefined}>
          <FieldLabel htmlFor={`${inputId}-rec`} className="sr-only">Optional guiding note for Q{q.number} recommendation</FieldLabel>
          <Input id={`${inputId}-rec`} type="text" value={recNote} data-bq-qrec-input={q.number}
            aria-invalid={recErr ? 'true' : undefined}
            placeholder="Optional guiding note (e.g., optimize for low risk)"
            onChange={e => patchBq(s => ({ ...s, qRecNote: { ...s.qRecNote, [q.number]: e.target.value }, qRecErr: withoutKey(s.qRecErr, q.number) }))} />
          {recErr && <FieldError className="dude-rqa-err"><AlertCircle aria-hidden="true" className="size-3.5 shrink-0 mt-0.5" />{recErr}</FieldError>}
        </Field>
        <div className="dude-rqa-actions">
          <Button variant="default" size="sm" data-bq-qrec-send={q.number} disabled={Boolean(why)} focusableWhenDisabled
            aria-describedby={why ? whyId : undefined} onClick={() => !why && sendQuestionRecommend(q)}>
            <Sparkles data-icon="inline-start" aria-hidden="true" />Request
          </Button>
          <Button variant="ghost" size="sm" onClick={() => {
            patchBq(s => ({ ...s, qRecOpen: withoutKey(s.qRecOpen, q.number), qRecErr: withoutKey(s.qRecErr, q.number) }));
          }}>Cancel</Button>
        </div>
      </div>}
    </li>;
  };

  const renderInner = showHeading => <>
    <div className="dude-rqa-head-wrap">
      <div className="dude-rqa-head">
        <div className="dude-rqa-head-left">
          {showHeading && <h2 id={`${id}-h`}>Recorded questions and assumptions</h2>}
          {qState === 'fallback'
            ? <span className="dude-rqa-tag dude-rqa-tag-warn"><AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />Format fallback</span>
            : counts
              ? <span className="dude-rqa-count">{counts.answered} answered · {counts.unanswered} open</span>
              : <span className="dude-rqa-count">Unavailable</span>}
        </div>
        {hasOpen && <div className="dude-rqa-actions">
          <Button variant="secondary" size="sm" aria-expanded={bq.recAllOpen} data-bq-rec-all-toggle="" onClick={() => {
            const opening = !bq.recAllOpen;
            patchBq(s => ({ ...s, recAllOpen: opening, recAllErr: '' }));
            if (opening) focusControl('[data-bq-rec-all-input]');
          }}>
            <Sparkles data-icon="inline-start" aria-hidden="true" />Recommend for all open
          </Button>
        </div>}
      </div>
      <p className="dude-rqa-sub">Recorded in this ledger, not Inbox requests.</p>
    </div>

    {hasOpen && bq.recAllOpen && <div className="dude-rqa-subcomposer">
      <Field invalid={Boolean(bq.recAllErr) || undefined} data-invalid={bq.recAllErr ? '' : undefined}>
        <FieldLabel htmlFor={`${id}-rec-all`} className="dude-rqa-field-lbl">
          Optional guiding note for all {plural(counts.unanswered, 'open question')}
        </FieldLabel>
        <Input id={`${id}-rec-all`} type="text" value={bq.recAllNote} data-bq-rec-all-input=""
          aria-invalid={bq.recAllErr ? 'true' : undefined}
          placeholder="Optional priorities or constraints for Dude's recommendations"
          onChange={e => patchBq(s => ({ ...s, recAllNote: e.target.value, recAllErr: '' }))} />
        {bq.recAllErr && <FieldError className="dude-rqa-err"><AlertCircle aria-hidden="true" className="size-3.5 shrink-0 mt-0.5" />{bq.recAllErr}</FieldError>}
      </Field>
      <p className="dude-rqa-sub">Dude writes advisory recommendations only and leaves every user <code>Answer:</code> line blank.</p>
      <div className="dude-rqa-actions">
        <Button variant="default" size="sm" data-bq-rec-all-send="" disabled={Boolean(why)} focusableWhenDisabled
          aria-describedby={why ? whyId : undefined} onClick={() => !why && sendAllRecommend()}>
          <Sparkles data-icon="inline-start" aria-hidden="true" />Send recommendation request
        </Button>
        <Button variant="ghost" size="sm" onClick={() => patchBq(s => ({ ...s, recAllOpen: false, recAllErr: '' }))}>Cancel</Button>
      </div>
    </div>}

    {why && <p id={whyId} className="dude-why" role="status">
      <Ico n="warn" />{why}
      {blocker?.inbox && onInbox && <Button size="sm" variant="ghost" onClick={onInbox}>Open Inbox</Button>}
    </p>}

    <div role="status" aria-live="polite">
      {act && (act.phase === 'sending'
        ? <Spinner size="xs" label={`Sending ${act.label} to your Dude session…`} />
        : act.phase === 'sent'
          ? <Notice intent={applied ? 'success' : 'info'}
            title={applied ? 'Recorded update read back from ledger' : 'Sent to Dude · waiting for canonical read-back'}>
            {applied
              ? <>Canvas reread <code>{row.ideaPath}</code> and confirmed the recorded update for {act.label}.</>
              : <>Waiting for recorded workspace update for <strong>{act.label}</strong>. Changes are not marked saved until Canvas rereads <code>{row.ideaPath}</code>.</>}
          </Notice>
          : <Notice intent="warning"
            title={act.phase === 'uncertain' ? 'Delivery uncertain — drafts retained without automatic resend' : `${act.label} was not sent`}>
            {act.reason}
          </Notice>)}
    </div>

    {bq.batch.length > 0 && <section className="dude-rqa-batch" aria-label="Pending batch" data-bq-batch-bar="">
      <div className="dude-rqa-batch-row">
        <div className="dude-rqa-batch-left">
          <span className="dude-rqa-batch-title">
            <Layers aria-hidden="true" className="size-3.5 shrink-0" />
            {bq.batch.length} staged for brainstorm
          </span>
          <span className="dude-rqa-batch-chips">
            {bq.batch.map(item => <span key={item.key} className="dude-rqa-chip">
              <span>{item.shortLabel || item.label}</span>
              <button type="button" className="dude-rqa-chip-rm" data-bq-chip-rm={item.key}
                aria-label={`Remove ${item.label} from batch`}
                onClick={() => patchBq(s => {
                  const batch = s.batch.filter(entry => entry.key !== item.key);
                  return { ...s, batch, batchExpanded: batch.length > 0 ? s.batchExpanded : false, batchErr: '' };
                })}>
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </span>)}
          </span>
          <Button variant="ghost" size="xs" className="text-brand" aria-expanded={bq.batchExpanded}
            data-bq-batch-toggle=""
            onClick={() => patchBq(s => ({ ...s, batchExpanded: !s.batchExpanded }))}>
            {bq.batchExpanded ? 'Hide staged' : 'View staged'}
          </Button>
        </div>
        <div className="dude-rqa-actions">
          <Button variant="ghost" size="sm" data-bq-batch-clear=""
            onClick={() => patchBq(s => ({ ...s, batch: [], batchExpanded: false, batchErr: '' }))}>Clear</Button>
          <Button variant="default" size="sm" data-bq-batch-send="" disabled={Boolean(why)} focusableWhenDisabled
            aria-describedby={why ? whyId : undefined} onClick={() => !why && sendBatch()}>
            <Send data-icon="inline-start" aria-hidden="true" />Send all ({bq.batch.length})
          </Button>
        </div>
      </div>
      {bq.batchErr && <p className="dude-rqa-err" role="alert"><AlertCircle aria-hidden="true" className="size-3.5 shrink-0 mt-0.5" />{bq.batchErr}</p>}
      {bq.batchExpanded && <ul className="dude-rqa-batch-details">
        {bq.batch.map(item => <li key={item.key} className="dude-rqa-batch-detail">
          <span className="dude-rqa-batch-detail-txt"><strong>{item.label}:</strong> {clip(item.text, 110)}</span>
          <Button variant="ghost" size="xs" onClick={() => patchBq(s => {
            const batch = s.batch.filter(entry => entry.key !== item.key);
            return { ...s, batch, batchExpanded: batch.length > 0 ? s.batchExpanded : false, batchErr: '' };
          })}>Remove</Button>
        </li>)}
      </ul>}
    </section>}

    {!brainstorm ? <p className="dude-rqa-muted">Recorded questions and assumptions are not exposed by this read.</p>
      : qState === 'fallback' ? <>
        <Notice intent="warning" title="Unrecognized Open Questions format" actions={onKeepBrainstorming
          ? <Button size="sm" variant="secondary" disabled={Boolean(why)} focusableWhenDisabled
            aria-describedby={why ? whyId : undefined} onClick={() => !why && onKeepBrainstorming()}>Keep brainstorming</Button> : undefined}>
          Structured question controls and open-question counts are withheld rather than showing an invented zero. Use Keep brainstorming to continue with Dude.
        </Notice>
        {qSection?.rawExcerpt?.text && <div className="flex flex-col gap-1 min-w-0">
          <span className="dude-rqa-field-lbl">Bounded read-only excerpt from <code>{row.ideaPath}</code>{qSection.rawExcerpt.truncated ? ' (truncated)' : ''}</span>
          <pre className="dude-rqa-raw">{qSection.rawExcerpt.text}</pre>
        </div>}
      </> : qState === 'unavailable' ? <p className="dude-rqa-muted">
        No <code>## Open Questions</code> section is recorded in <code>{row.ideaPath}</code>.
      </p> : questions.length === 0 ? <div className="dude-rqa-empty">
        <p className="dude-rqa-muted">No open questions recorded.</p>
      </div> : <>
        <ol className="dude-rqa-qlist" data-bq-list="">
          {questions.map(renderQuestionRow)}
        </ol>
        {qSection?.truncated && <p className="dude-rqa-sub">Showing the first {questions.length} recorded questions. Additional questions remain in <code>{row.ideaPath}</code>.</p>}
      </>}

    {brainstorm && <section className="dude-rqa-assumptions" aria-label="Assumptions" data-bq-assumptions="">
      <div className="dude-rqa-head">
        <div className="dude-rqa-head-left">
          <h3>Assumptions</h3>
          {aState === 'fallback'
            ? <span className="dude-rqa-tag dude-rqa-tag-warn"><AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />Format fallback</span>
            : aState === 'parsed'
              ? <span className="dude-rqa-count">{assumptions.length ? assumptions.length : 'None'}</span>
              : <span className="dude-rqa-count">Unavailable</span>}
        </div>
        <div className="dude-rqa-actions">
          <Button variant="ghost" size="sm" aria-expanded={bq.addAssumpOpen} data-bq-add-assump-toggle="" onClick={() => {
            const opening = !bq.addAssumpOpen;
            patchBq(s => ({ ...s, addAssumpOpen: opening, addAssumpErr: '' }));
            if (opening) focusControl('[data-bq-anew]');
          }}>
            <Plus data-icon="inline-start" aria-hidden="true" />Add assumption
          </Button>
        </div>
      </div>

      {aState === 'fallback' ? <>
        <p className="dude-rqa-sub">Recorded prose under <code>## Assumptions</code> (read-only excerpt{aSection?.rawExcerpt?.truncated ? ', truncated' : ''}). You can still add a new assumption below.</p>
        {aSection?.rawExcerpt?.text && <pre className="dude-rqa-raw">{aSection.rawExcerpt.text}</pre>}
      </> : aState === 'unavailable' ? <p className="dude-rqa-muted">
        No <code>## Assumptions</code> section is recorded in <code>{row.ideaPath}</code>.
      </p> : assumptions.length === 0 ? <p className="dude-rqa-muted">No user-supplied assumptions recorded.</p>
        : <>
          <ul className="dude-rqa-assump-list">
            {assumptions.map(item => {
              const isEditing = Object.hasOwn(bq.assumpEditing, item.index);
              const staged = bq.batch.find(entry => entry.key === `assump-edit:${item.index}`) ?? null;
              const err = bq.assumpErr[item.index] || '';
              if (isEditing) {
                const aId = `${id}-a-${item.index}`;
                return <li key={item.index} className="dude-rqa-subcomposer">
                  <Field invalid={Boolean(err) || undefined} data-invalid={err ? '' : undefined}>
                    <FieldLabel htmlFor={aId} className="dude-rqa-field-lbl">Edit assumption A{item.index}</FieldLabel>
                    <Textarea id={aId} rows={2} value={bq.assumpEditing[item.index]} aria-invalid={err ? 'true' : undefined}
                      data-bq-aedit={item.index}
                      onChange={e => patchBq(s => ({
                        ...s,
                        assumpEditing: { ...s.assumpEditing, [item.index]: e.target.value },
                        assumpErr: withoutKey(s.assumpErr, item.index),
                      }))} />
                    {err && <FieldError className="dude-rqa-err"><AlertCircle aria-hidden="true" className="size-3.5 shrink-0 mt-0.5" />{err}</FieldError>}
                  </Field>
                  <div className="dude-rqa-actions">
                    <Button variant="default" size="sm" data-bq-asave={item.index} disabled={Boolean(why)} focusableWhenDisabled
                      aria-describedby={why ? whyId : undefined} onClick={() => !why && sendAssumptionEdit(item)}>
                      <Send data-icon="inline-start" aria-hidden="true" />Save
                    </Button>
                    <Button variant="secondary" size="sm" data-bq-abatch={item.index} onClick={() => stageAssumptionEdit(item)}>
                      <Layers data-icon="inline-start" aria-hidden="true" />{staged ? 'Update batch item' : 'Add to batch'}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => patchBq(s => ({
                      ...s,
                      assumpEditing: withoutKey(s.assumpEditing, item.index),
                      assumpErr: withoutKey(s.assumpErr, item.index),
                    }))}>Cancel</Button>
                  </div>
                </li>;
              }
              return <li key={item.index} className="dude-rqa-assump-row" data-bq-assumption={item.index}>
                <div className="dude-rqa-assump-txt">
                  <span className="dude-rqa-assump-id">A{item.index}</span>
                  <span>{item.text}</span>
                  {staged && <> <span className="dude-rqa-tag dude-rqa-tag-accent"><Layers aria-hidden="true" className="size-3.5 shrink-0" />In batch</span></>}
                </div>
                <Button variant="ghost" size="sm" data-bq-aedit-btn={item.index} onClick={() => {
                  patchBq(s => ({
                    ...s,
                    assumpEditing: { ...s.assumpEditing, [item.index]: staged ? staged.text : item.text },
                    assumpErr: withoutKey(s.assumpErr, item.index),
                  }));
                  focusControl(`[data-bq-aedit="${item.index}"]`);
                }}>
                  <Pencil data-icon="inline-start" aria-hidden="true" />Edit
                </Button>
              </li>;
            })}
          </ul>
          {aSection?.truncated && <p className="dude-rqa-sub">Showing the first {assumptions.length} assumptions. Additional entries remain in <code>{row.ideaPath}</code>.</p>}
        </>}

      {bq.addAssumpOpen && <div className="dude-rqa-subcomposer">
        <Field invalid={Boolean(bq.addAssumpErr) || undefined} data-invalid={bq.addAssumpErr ? '' : undefined}>
          <FieldLabel htmlFor={`${id}-anew`} className="dude-rqa-field-lbl">New assumption</FieldLabel>
          <Textarea id={`${id}-anew`} rows={2} value={bq.addAssumpDraft} aria-invalid={bq.addAssumpErr ? 'true' : undefined}
            data-bq-anew="" placeholder="Record an explicit assumption for this work item..."
            onChange={e => patchBq(s => ({ ...s, addAssumpDraft: e.target.value, addAssumpErr: '' }))} />
          {bq.addAssumpErr && <FieldError className="dude-rqa-err"><AlertCircle aria-hidden="true" className="size-3.5 shrink-0 mt-0.5" />{bq.addAssumpErr}</FieldError>}
        </Field>
        <div className="dude-rqa-actions">
          <Button variant="default" size="sm" data-bq-anew-send="" disabled={Boolean(why)} focusableWhenDisabled
            aria-describedby={why ? whyId : undefined} onClick={() => !why && sendAssumptionAdd()}>
            <Send data-icon="inline-start" aria-hidden="true" />Add assumption
          </Button>
          <Button variant="secondary" size="sm" data-bq-anew-batch="" onClick={stageAssumptionAdd}>
            <Layers data-icon="inline-start" aria-hidden="true" />Add to batch
          </Button>
          <Button variant="ghost" size="sm" onClick={() => patchBq(s => ({ ...s, addAssumpOpen: false, addAssumpErr: '' }))}>Cancel</Button>
        </div>
      </div>}
    </section>}
  </>;

  if (isCaptured) {
    return <section ref={rootRef} className="dude-section dude-rqa" aria-labelledby={`${id}-h`} data-brainstorm-questions="">
      {renderInner(true)}
    </section>;
  }

  return <details ref={rootRef} className="dude-disclosure dude-rqa-disclosure" open={Boolean(bq.disclosureOpen)}
    onToggle={e => {
      const nextOpen = e.currentTarget.open;
      patchBq(s => (Boolean(s.disclosureOpen) === nextOpen ? s : { ...s, disclosureOpen: nextOpen }));
    }}
    data-brainstorm-questions="">
    <summary className="dude-rqa-summary">
      <span className="dude-rqa-summary-left">
        <ChevronRight aria-hidden="true" className="dude-rqa-chev" />
        <span>Recorded questions and assumptions</span>
      </span>
      <span className="dude-rqa-summary-meta">{summaryText}</span>
    </summary>
    <div className="dude-rqa-disclosure-body">
      {renderInner(false)}
    </div>
  </details>;
}
